"""
HTTP layer: receives requests, checks permissions, calls services, returns JSON.
Business logic lives in services/, not here.
"""
import logging
import json

import hashlib

from django.db import transaction, IntegrityError
from django.shortcuts import redirect
from django.utils import timezone
from rest_framework.permissions import AllowAny, IsAuthenticated

from .models import GmailConnection, GmailOAuthState
from .services.email_providers.google_oauth import (
    create_authorization,
    exchange_callback,
)
from .services.email_providers.token_crypto import encrypt_refresh_token


from django.conf import settings
from django.db import DatabaseError
from django.db.models import Count, Q
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .categories import EventCategory
from .models import Announcement, CalendarEvent
from .pagination import SmallPagination
from .permissions import can_edit_event, can_view_source, visible_events
from .serializers import (
    AnnouncementInputSerializer, CalendarEventSerializer, DateRangeQuerySerializer, EventCreateSerializer,
    EventUpdateSerializer,
    source_payload,
)
from .services import extraction
from .services.dates import day_range_bounds, last_local_date_str, local_date_str, local_time_str
from .services.email_providers.eml import EmlError, EmlTooLarge, parse_eml_bytes
from .services.image_upload import (
    ImageTooLarge, ImageUploadError, PDFExtractionUnavailable, parse_visual_upload,
)
from .services.email_providers.sample import SampleProvider
from .services.extraction import ExtractionError
from .services.importer import (
    ImportConflict, ImportResult, compute_fingerprint, event_dedup_key,
    find_existing_announcement, import_announcement,
)
from .services.types import AnnouncementInput
from .services.dates import combine_local, local_midnight, parse_date, parse_time
from .services.types import ValidatedEvent
from .services.validation import MAX_EVENTS_PER_ANNOUNCEMENT, _clean

logger = logging.getLogger("calendar_sync")
MAX_EVENTS_PER_RANGE = 1000


def error(detail: str, code: str, http_status: int) -> Response:
    return Response({"detail": detail, "code": code}, status=http_status)


def _event_or_404(user, pk) -> CalendarEvent:
    # Own events (any status) + published university events. Everything else is a 404.
    event = visible_events(user).filter(pk=pk).first()
    if event is None:
        raise Http404
    return event


# --------------------------------------------------------------------- events
class EventListView(APIView):
    """GET/POST /api/calendar/events/"""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = EventCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        event = serializer.save()
        return Response(
            CalendarEventSerializer(event, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    def get(self, request):
        query = DateRangeQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        start, end = query.validated_data["start"], query.validated_data["end"]
        range_start, range_end = day_range_bounds(start, end)

        # An event overlaps the range if it starts before the range ends AND ends after it starts.
        overlaps = (
            Q(end_at__isnull=True, start_at__gte=range_start)
            | Q(all_day=True, end_at__gte=range_start)    # all-day end_at is the (inclusive) last day
            | Q(all_day=False, end_at__gt=range_start)    # timed end_at is exclusive
        )
        qs = (
            visible_events(request.user)
            .exclude(status=CalendarEvent.Status.REJECTED)
            .filter(start_at__isnull=False, start_at__lt=range_end)
            .filter(overlaps)
        )
        if "category" in query.validated_data:
            qs = qs.filter(category=query.validated_data["category"])
        events = list(qs[:MAX_EVENTS_PER_RANGE])
        data = CalendarEventSerializer(events, many=True, context={"request": request}).data
        return Response({"start": start.isoformat(), "end": end.isoformat(), "count": len(events), "results": data})


class SyncedEventsView(ListAPIView):
    """GET /api/calendar/events/synced/ : recent events that came from announcements (paginated)."""

    permission_classes = [IsAuthenticated]
    serializer_class = CalendarEventSerializer
    pagination_class = SmallPagination

    def get_queryset(self):
        qs = visible_events(self.request.user).filter(announcement__isnull=False).exclude(
            status=CalendarEvent.Status.REJECTED
        )
        wanted = self.request.query_params.get("status")
        if wanted in CalendarEvent.Status.values:
            qs = qs.filter(status=wanted)
        return qs.order_by("-created_at", "-id")


class EventDetailView(APIView):
    """GET / PATCH /api/calendar/events/<id>/"""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        event = _event_or_404(request.user, pk)
        return Response(CalendarEventSerializer(event, context={"request": request}).data)

    def patch(self, request, pk):
        event = _event_or_404(request.user, pk)
        if not can_edit_event(request.user, event):
            raise PermissionDenied("You cannot edit this event.")
        serializer = EventUpdateSerializer(data=request.data, partial=True, context={"event": event})
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data.get("visibility", event.visibility) != event.visibility and not request.user.is_staff:
            raise PermissionDenied("Only admins can change who sees an event.")
        for field, value in serializer.validated_data.items():
            setattr(event, field, value)
        event.save()
        return Response(CalendarEventSerializer(event, context={"request": request}).data)

    def delete(self, request, pk):
        event = _event_or_404(request.user, pk)
        if not can_edit_event(request.user, event):
            raise PermissionDenied("You cannot delete this event.")
        event.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class EventDecisionView(APIView):
    """POST /api/calendar/events/<id>/confirm/  or  /reject/  : the review workflow."""

    permission_classes = [IsAuthenticated]
    decision = None  # "confirm" | "reject"

    def post(self, request, pk):
        event = _event_or_404(request.user, pk)
        if not can_edit_event(request.user, event):
            raise PermissionDenied("You cannot review this event.")
        if self.decision == "confirm":
            if event.start_at is None:
                return error("Set a date for this event before confirming it.", "date_required", 400)
            event.status = CalendarEvent.Status.CONFIRMED
            event.needs_review = False
            event.review_reasons = []
        else:
            event.status = CalendarEvent.Status.REJECTED
        event.save()
        return Response(CalendarEventSerializer(event, context={"request": request}).data)


class SourceDetailView(APIView):
    """GET /api/calendar/sources/<announcement id>/"""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        announcement = Announcement.objects.filter(pk=pk).first()
        if announcement is None or not can_view_source(request.user, announcement):
            raise Http404
        shared = announcement.owner_id != request.user.id
        return Response(source_payload(announcement, request.user, shared=shared))


# ------------------------------------------------------- announcements: input
def _preview_dict(ev) -> dict:
    return {
        "title": ev.title,
        "description": ev.description,
        "category": ev.category,
        "category_label": EventCategory(ev.category).label,
        "start_date": local_date_str(ev.start_at),
        "start_time": None if ev.all_day else local_time_str(ev.start_at),
        "end_date": last_local_date_str(ev.start_at, ev.end_at, ev.all_day),
        "end_time": local_time_str(ev.end_at) if (ev.end_at and not ev.all_day) else None,
        "all_day": ev.all_day,
        "location": ev.location,
        "confidence": ev.confidence,
        "needs_review": ev.needs_review or ev.start_at is None,
        "review_reasons": ev.review_reasons,
        "undated": ev.start_at is None,
    }


def _read_announcement(request) -> tuple[AnnouncementInput, str]:
    """Validate the request body and turn it into an AnnouncementInput (+ chosen visibility)."""
    serializer = AnnouncementInputSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    d = serializer.validated_data

    visibility = d["visibility"]
    if visibility == CalendarEvent.Visibility.UNIVERSITY and not request.user.is_staff:
        raise PermissionDenied("Only staff can publish university-wide events.")

    upload = d.get("eml_file")
    image_upload = d.get("image_file")
    if upload is not None:
        if not upload.name.lower().endswith(".eml"):
            raise EmlError("Only .eml files are accepted.")
        if upload.size > settings.EML_MAX_BYTES:
            raise EmlTooLarge(f"The file is too large (maximum {settings.EML_MAX_BYTES // 1000} KB).")
        data = parse_eml_bytes(upload.read(settings.EML_MAX_BYTES + 1))
    elif image_upload is not None:
        image_bytes, mime_type, image_pages, pdf_page_text = parse_visual_upload(
            image_upload.read(settings.ANNOUNCEMENT_IMAGE_MAX_BYTES + 1), image_upload.name
        )
        data = AnnouncementInput(
            body="", source_type="image_upload", image_bytes=image_bytes, image_mime_type=mime_type,
            image_pages=image_pages, pdf_page_text=pdf_page_text,
        )
    else:
        data = AnnouncementInput(
            body=d["body"].strip(), subject=d["subject"].strip(), sender_name=d["sender_name"].strip(),
            sender_email=d["sender_email"].strip(), received_at=d["received_at"], source_type="pasted",
        )
    return data, visibility


class _AIView(APIView):
    """Shared behaviour for endpoints that may call the AI: rate limit + uniform error mapping."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "ai_extraction"

    def handle_exception(self, exc):
        if isinstance(exc, ImageTooLarge):
            return error(str(exc), "file_too_large", status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
        if isinstance(exc, ImageUploadError):
            return error(str(exc), "invalid_image_file", status.HTTP_400_BAD_REQUEST)
        if isinstance(exc, PDFExtractionUnavailable):
            return error(str(exc), "pdf_extraction_unavailable", status.HTTP_503_SERVICE_UNAVAILABLE)
        if isinstance(exc, EmlTooLarge):
            return error(str(exc), "file_too_large", status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
        if isinstance(exc, EmlError):
            return error(str(exc), "invalid_email_file", status.HTTP_400_BAD_REQUEST)
        if isinstance(exc, ExtractionError):
            return error(exc.message, exc.code, exc.http_status)
        if isinstance(exc, ImportConflict):
            return error(str(exc), "conflict", status.HTTP_409_CONFLICT)
        if isinstance(exc, DatabaseError):
            logger.exception("database error during calendar import")
            return error("A database error occurred. Nothing was saved.", "database_error", 503)
        return super().handle_exception(exc)


class AnnouncementPreviewView(_AIView):
    """POST /api/calendar/announcements/preview/ : extract only. NOTHING is saved."""

    def post(self, request):
        data, _ = _read_announcement(request)
        existing = find_existing_announcement(request.user, data, compute_fingerprint(data))
        if existing:
            return Response({"already_imported": True, "events": [], "no_event_reason": "", "announcement_id": existing.id})
        outcome = extraction.get_extractor().extract(data)
        return Response({
            "already_imported": False,
            "events": [_preview_dict(e) for e in outcome.events],
            "no_event_reason": outcome.no_event_reason,
            "subject": data.subject,
            "sender_email": data.sender_email,
        })


def _import_response(result) -> Response:
    if result.duplicate_announcement:
        state = "duplicate"
    elif result.imported == 0 and not result.skipped_duplicates:
        state = "no_events"
    else:
        state = "imported"
    return Response({
        "status": state,
        "announcement_id": result.announcement.id,
        "imported": result.imported,
        "skipped_duplicates": result.skipped_duplicates,
        "needs_review": result.needs_review,
        "duplicate_announcement": result.duplicate_announcement,
        "no_event_reason": result.no_event_reason,
    }, status=201 if result.imported else 200)


class AnnouncementImportView(_AIView):
    """POST /api/calendar/announcements/import/ : save only an explicit confirmed review."""

    def _save_reviewed_image(self, request, data, visibility, fingerprint, payload_events):
        if len(payload_events) > MAX_EVENTS_PER_ANNOUNCEMENT:
            return error(
                f"Review at most {MAX_EVENTS_PER_ANNOUNCEMENT} events at a time.",
                "review_required",
                400,
            )
        items = []
        for index, payload in enumerate(payload_events):
            event_number = index + 1
            if not isinstance(payload, dict):
                return error(f"Event {event_number} is invalid.", "review_required", 400)
            title = _clean(str(payload.get("title") or ""), 255)
            if not title:
                return error(f"Event {event_number} needs a title.", "review_required", 400)
            start_day = parse_date(payload.get("start_date"))
            if start_day is None:
                return error(f"Event {event_number} needs a valid date.", "review_required", 400)
            raw_start_time = payload.get("start_time")
            start_time = parse_time(raw_start_time) if raw_start_time not in (None, "") else None
            if raw_start_time not in (None, "") and start_time is None:
                return error(f"Event {event_number} needs a valid start time.", "review_required", 400)
            raw_end_date = payload.get("end_date")
            end_day = parse_date(raw_end_date) if raw_end_date not in (None, "") else None
            if raw_end_date not in (None, "") and end_day is None:
                return error(f"Event {event_number} needs a valid end date.", "review_required", 400)
            if end_day and end_day < start_day:
                return error(f"Event {event_number} ends before it starts.", "review_required", 400)
            raw_end_time = payload.get("end_time")
            end_time = parse_time(raw_end_time) if raw_end_time not in (None, "") else None
            if raw_end_time not in (None, "") and end_time is None:
                return error(f"Event {event_number} needs a valid end time.", "review_required", 400)
            if payload.get("time_ambiguous"):
                return error(
                    f"Event {event_number} has an uncertain time; review and confirm its start and end times.",
                    "review_required",
                    400,
                )
            if end_time and start_time is None:
                return error(f"Event {event_number} needs a start time before its end time.", "review_required", 400)

            all_day = start_time is None
            start_at = combine_local(start_day, start_time)
            end_at = None
            if all_day:
                if end_day is not None:
                    if end_day > start_day:
                        end_at = local_midnight(end_day)
            elif end_time is not None:
                end_at = combine_local(end_day or start_day, end_time)
                if end_at < start_at:
                    return error(f"Event {event_number} ends before it starts.", "review_required", 400)
            items.append(ValidatedEvent(
                title=title[:255],
                category=payload.get("category") if payload.get("category") in EventCategory.values else EventCategory.OTHER,
                description=_clean(str(payload.get("description") or ""), 5000),
                start_at=start_at,
                end_at=end_at,
                all_day=all_day,
                location=_clean(str(payload.get("location") or ""), 255),
                confidence=None,
                needs_review=False,
                review_reasons=[],
            ))
        if not items:
            return error("A reviewed event needs a title and valid date.", "review_required", 400)

        try:
            with transaction.atomic():
                announcement = Announcement.objects.create(
                    owner=request.user,
                    source_type=data.source_type,
                    sender_name=data.sender_name[:255],
                    sender_email=data.sender_email[:254],
                    subject=data.subject[:255],
                    received_at=data.received_at,
                    content_fingerprint=fingerprint,
                    status=Announcement.Status.PROCESSED,
                )
                result = ImportResult(announcement=announcement)
                for item in items:
                    key = event_dedup_key(item, fingerprint)
                    if CalendarEvent.objects.filter(owner=request.user, dedup_key=key).exists():
                        result.skipped_duplicates += 1
                        continue
                    result.created_events.append(CalendarEvent.objects.create(
                        owner=request.user,
                        visibility=visibility,
                        announcement=announcement,
                        title=item.title,
                        description=item.description,
                        category=item.category,
                        start_at=item.start_at,
                        end_at=item.end_at,
                        all_day=item.all_day,
                        location=item.location,
                        confidence=None,
                        needs_review=False,
                        review_reasons=[],
                        status=CalendarEvent.Status.CONFIRMED,
                        dedup_key=key,
                    ))
        except IntegrityError:
            existing = find_existing_announcement(request.user, data, fingerprint)
            if existing:
                duplicate = ImportResult(announcement=existing, skipped_duplicates=existing.events.count(), duplicate_announcement=True)
                return _import_response(duplicate)
            raise ImportConflict("Could not save the announcement; please try again.")

        response = _import_response(result)
        response.data["events"] = CalendarEventSerializer(
            result.created_events, many=True, context={"request": request}
        ).data
        return response

    def post(self, request):
        data, visibility = _read_announcement(request)
        confirmed = request.data.get("confirmed") is True or request.data.get("confirmed") == "true"
        if data.image_bytes is not None and not confirmed:
            return error(
                "Review the extracted event and confirm it before it is saved.",
                "confirmation_required",
                status.HTTP_400_BAD_REQUEST,
            )
        if data.image_bytes is not None or (confirmed and request.data.get("extracted_events") is not None):
            payload_events = request.data.get("extracted_events")
            if isinstance(payload_events, str):
                try:
                    payload_events = json.loads(payload_events)
                except json.JSONDecodeError:
                    payload_events = None
            if not isinstance(payload_events, list) or not payload_events:
                return error("Provide at least one reviewed event.", "review_required", 400)
            fingerprint = compute_fingerprint(data)
            existing = find_existing_announcement(request.user, data, fingerprint)
            if existing:
                duplicate = ImportResult(announcement=existing, skipped_duplicates=existing.events.count(), duplicate_announcement=True)
                return _import_response(duplicate)
            return self._save_reviewed_image(request, data, visibility, fingerprint, payload_events)
        result = import_announcement(
            user=request.user, data=data, extractor=extraction.get_extractor(), visibility=visibility
        )
        response = _import_response(result)
        response.data["events"] = CalendarEventSerializer(
            result.created_events, many=True, context={"request": request}
        ).data
        return response


# ------------------------------------------------------------- sync / demo
class SyncStatusView(APIView):
    """GET /api/calendar/sync/status/ : what is configured, and what happened recently."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        recent = (
            Announcement.objects.filter(owner=request.user)
            .annotate(event_count=Count("events"))
            .order_by("-created_at")[:10]
        )
        return Response({
            "extraction_backend": extraction.extraction_backend_name(),  # "gemini" | "demo-fixtures" | "none"
            "image_vision_backend": f"Ollama/{settings.OLLAMA_MODEL}",
            "demo_mode": settings.CALENDAR_DEMO_MODE,
            "live_mailbox_sync": False,  # no real mailbox provider is implemented in this build
            "gmail": {"available": False, "connected": False, "detail": "Gmail sync is not implemented in this build."},
            "recent": [
                {
                    "announcement_id": a.id, "subject": a.subject, "source_type": a.source_type,
                    "status": a.status, "event_count": a.event_count, "created_at": a.created_at,
                }
                for a in recent
            ],
        })


class _DemoOnly(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not settings.CALENDAR_DEMO_MODE:
            raise Http404


class DemoSamplesView(_DemoOnly):
    """GET /api/calendar/sync/samples/ : sample emails the UI can load into the import form."""

    def get(self, request):
        return Response([
            {"subject": m.subject, "sender_name": m.sender_name, "sender_email": m.sender_email, "body": m.body}
            for m in SampleProvider().fetch_messages(request.user)
        ])


class DemoSyncView(_DemoOnly):
    """POST /api/calendar/sync/demo/ : SIMULATED sync of the built-in sample emails (not a real mailbox)."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "ai_extraction"

    def post(self, request):
        visibility = "university" if request.user.is_staff else "private"
        extractor = extraction.get_extractor()
        results, totals = [], {"imported": 0, "skipped_duplicates": 0, "needs_review": 0, "failed": 0}
        for message in SampleProvider().fetch_messages(request.user):
            try:
                outcome = import_announcement(user=request.user, data=message, extractor=extractor, visibility=visibility)
            except ExtractionError as exc:
                totals["failed"] += 1
                results.append({"subject": message.subject, "status": "failed", "error": exc.code})
                if exc.code in ("not_configured", "rate_limited", "quota_exhausted"):
                    break  # no point hammering the service
                continue
            except (ImportConflict, DatabaseError):
                totals["failed"] += 1
                results.append({"subject": message.subject, "status": "failed", "error": "save_failed"})
                continue
            totals["imported"] += outcome.imported
            totals["skipped_duplicates"] += outcome.skipped_duplicates
            totals["needs_review"] += outcome.needs_review
            results.append({
                "subject": message.subject,
                "status": "duplicate" if outcome.duplicate_announcement else ("imported" if outcome.imported else "no_events"),
                "imported": outcome.imported,
            })
        overall = "failed" if totals["failed"] and not totals["imported"] and not totals["skipped_duplicates"] else (
            "partial" if totals["failed"] else "completed"
        )
        return Response({"mode": "demo", "simulated": True, "status": overall, "totals": totals, "results": results})

class GmailConnectView(APIView):
    """Start Gmail OAuth for the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            url = create_authorization(request.user)
        except ValueError as exc:
            return error(str(exc), "gmail_oauth_not_configured", 503)

        return Response({"authorization_url": url})


class GmailCallbackView(APIView):
    """Handle Google's OAuth redirect."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        if request.query_params.get("error"):
            return Response(
                {"detail": "Google authorization was cancelled or denied."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        code = request.query_params.get("code")
        raw_state = request.query_params.get("state")

        if not code or not raw_state:
            return error("Missing OAuth code or state.", "invalid_oauth_callback", 400)

        try:
            user, refresh_token, scopes = exchange_callback(code, raw_state)
            encrypted_token = encrypt_refresh_token(refresh_token)
        except ValueError as exc:
            return error(str(exc), "gmail_oauth_failed", 400)
        except Exception:
            logger.exception("Gmail OAuth callback failed.")
            return error("Gmail authorization failed. Please try again.", "gmail_oauth_failed", 400)

        GmailConnection.objects.update_or_create(
            user=user,
            defaults={
                "encrypted_refresh_token": encrypted_token,
                "scopes": scopes,
            },
        )

        return Response({
            "connected": True,
            "detail": "Gmail authorization succeeded. You may close this page.",
        })


class GmailStatusView(APIView):
    """Return connection status without exposing tokens."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        connection = GmailConnection.objects.filter(user=request.user).first()
        return Response({
            "connected": connection is not None,
            "gmail_email": connection.gmail_email if connection else None,
            "last_sync_at": connection.last_sync_at if connection else None,
        })