"""
Saves announcements and their events. This is the ONLY place that writes extracted data.

Order of work (important):
 1. Fingerprint the message and check for an earlier import  -> skip, no AI call, no new rows.
 2. Call the extractor (slow network call, done OUTSIDE the database transaction).
 3. Open ONE transaction: create the Announcement + all its events, or nothing at all.
"""
import hashlib
import logging
import re
from dataclasses import dataclass, field

from django.db import IntegrityError, transaction

from ..models import Announcement, CalendarEvent
from .types import AnnouncementInput, ValidatedEvent

logger = logging.getLogger("calendar_sync")


class ImportConflict(Exception):
    """Two imports raced and we could not resolve it."""


@dataclass
class ImportResult:
    announcement: Announcement
    created_events: list[CalendarEvent] = field(default_factory=list)
    skipped_duplicates: int = 0
    duplicate_announcement: bool = False
    no_event_reason: str = ""

    @property
    def imported(self) -> int:
        return len(self.created_events)

    @property
    def needs_review(self) -> int:
        return sum(1 for e in self.created_events if e.status == CalendarEvent.Status.PENDING_REVIEW)


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip().casefold()


def compute_fingerprint(data: AnnouncementInput) -> str:
    """Hash announcement content; received time is excluded so re-sent copies match."""
    raw = "\n".join([_norm(data.subject), _norm(data.sender_email), _norm(data.body)])
    if data.image_bytes is not None:
        raw += "\nimage:" + hashlib.sha256(data.image_bytes).hexdigest()
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def event_dedup_key(event: ValidatedEvent, fingerprint: str) -> str:
    start = event.start_at.isoformat() if event.start_at else f"undated:{fingerprint}"
    return hashlib.sha256(f"{event.title.casefold()}|{start}".encode("utf-8")).hexdigest()


def find_existing_announcement(user, data: AnnouncementInput, fingerprint: str) -> Announcement | None:
    qs = Announcement.objects.filter(owner=user)
    existing = qs.filter(content_fingerprint=fingerprint).first()
    if existing is None and data.external_message_id:
        existing = qs.filter(external_message_id=data.external_message_id).first()
    return existing


def _duplicate_result(existing: Announcement) -> ImportResult:
    return ImportResult(
        announcement=existing, skipped_duplicates=existing.events.count(), duplicate_announcement=True
    )


def import_announcement(*, user, data: AnnouncementInput, extractor, visibility: str = "private") -> ImportResult:
    fingerprint = compute_fingerprint(data)

    existing = find_existing_announcement(user, data, fingerprint)
    if existing:
        return _duplicate_result(existing)

    outcome = extractor.extract(data)  # may raise ExtractionError: nothing has been written yet

    try:
        with transaction.atomic():
            announcement = Announcement.objects.create(
                owner=user,
                source_type=data.source_type,
                external_message_id=data.external_message_id or None,
                sender_name=data.sender_name[:255],
                sender_email=data.sender_email[:254],
                subject=data.subject[:255],
                received_at=data.received_at,
                original_link=data.original_link,
                content_fingerprint=fingerprint,
                status=Announcement.Status.PROCESSED if outcome.events else Announcement.Status.NO_EVENTS,
            )
            result = ImportResult(announcement=announcement, no_event_reason=outcome.no_event_reason)
            for item in outcome.events:
                key = event_dedup_key(item, fingerprint)
                if CalendarEvent.objects.filter(owner=user, dedup_key=key).exists():
                    result.skipped_duplicates += 1
                    continue
                result.created_events.append(
                    CalendarEvent.objects.create(
                        owner=user,
                        visibility=visibility,
                        announcement=announcement,
                        title=item.title,
                        description=item.description,
                        category=item.category,
                        start_at=item.start_at,
                        end_at=item.end_at,
                        all_day=item.all_day,
                        location=item.location,
                        confidence=item.confidence,
                        needs_review=item.needs_review,
                        review_reasons=item.review_reasons,
                        status=(
                            CalendarEvent.Status.PENDING_REVIEW
                            if item.needs_review or item.start_at is None
                            else CalendarEvent.Status.CONFIRMED
                        ),
                        dedup_key=key,
                    )
                )
    except IntegrityError:
        # A parallel request imported the same message between our check and our insert.
        existing = find_existing_announcement(user, data, fingerprint)
        if existing:
            return _duplicate_result(existing)
        raise ImportConflict("Could not save the announcement; please try again.")

    logger.info(
        "import done announcement=%s source=%s imported=%d skipped=%d review=%d",
        result.announcement.pk, data.source_type, result.imported, result.skipped_duplicates, result.needs_review,
    )
    return result
