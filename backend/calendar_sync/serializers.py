"""
Serializers convert between database objects and JSON, and validate incoming JSON.

Dates leave the API as plain strings in the calendar time zone:
  start_date "2026-10-17", start_time "15:00" (or null for all-day events)
so the React app never converts timezones (that is how off-by-one-day bugs happen).
"""
import hashlib
import uuid

from django.conf import settings
from rest_framework import serializers

from .categories import EventCategory
from .models import Announcement, CalendarEvent
from .permissions import can_edit_event
from .services.dates import (
    calendar_tz, combine_local, last_local_date_str, local_date_str, local_midnight, local_time_str, to_local,
)

MAX_RANGE_DAYS = 100


def source_payload(announcement: Announcement | None, user, *, shared: bool) -> dict | None:
    """
    Source info shown next to an event. The owner sees everything. Other users only see it
    when staff published the event university-wide (`shared`), and never get the mailbox link.
    """
    if announcement is None:
        return None
    is_owner = announcement.owner_id == user.id
    if not (is_owner or shared):
        return None
    return {
        "id": announcement.id,
        "source_type": announcement.source_type,
        "source_type_label": announcement.get_source_type_display(),
        "is_demo": announcement.source_type == Announcement.SourceType.SAMPLE,
        "subject": announcement.subject,
        "sender_name": announcement.sender_name,
        "sender_email": announcement.sender_email if is_owner else "",
        "received_at": announcement.received_at,
        "original_link": announcement.original_link if is_owner else "",
    }


class CalendarEventSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    start_date = serializers.SerializerMethodField()
    start_time = serializers.SerializerMethodField()
    end_date = serializers.SerializerMethodField()
    end_time = serializers.SerializerMethodField()
    synced_from_email = serializers.SerializerMethodField()
    source = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    is_owner = serializers.SerializerMethodField()

    class Meta:
        model = CalendarEvent
        fields = [
            "id", "title", "description", "category", "category_label",
            "start_at", "end_at", "start_date", "start_time", "end_date", "end_time", "all_day",
            "location", "status", "needs_review", "review_reasons", "confidence", "visibility",
            "synced_from_email", "source", "can_edit", "is_owner", "created_at", "updated_at",
        ]
        read_only_fields = fields

    def _user(self):
        return self.context["request"].user

    def get_start_date(self, obj):
        return local_date_str(obj.start_at)

    def get_start_time(self, obj):
        return None if obj.all_day else local_time_str(obj.start_at)

    def get_end_date(self, obj):
        return last_local_date_str(obj.start_at, obj.end_at, obj.all_day)

    def get_end_time(self, obj):
        return local_time_str(obj.end_at) if (obj.end_at and not obj.all_day) else None

    def get_synced_from_email(self, obj):
        return obj.announcement_id is not None

    def get_source(self, obj):
        shared = obj.visibility == CalendarEvent.Visibility.UNIVERSITY
        return source_payload(obj.announcement, self._user(), shared=shared)

    def get_can_edit(self, obj):
        return can_edit_event(self._user(), obj)

    def get_is_owner(self, obj):
        return obj.owner_id == self._user().id


class DateRangeQuerySerializer(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()
    category = serializers.ChoiceField(choices=EventCategory.choices, required=False)

    def validate(self, attrs):
        if attrs["end"] < attrs["start"]:
            raise serializers.ValidationError({"end": "end must not be before start."})
        if (attrs["end"] - attrs["start"]).days + 1 > MAX_RANGE_DAYS:
            raise serializers.ValidationError({"end": f"The range may cover at most {MAX_RANGE_DAYS} days."})
        return attrs


class EventUpdateSerializer(serializers.Serializer):
    """PATCH body. Only the fields that are sent are changed."""

    title = serializers.CharField(max_length=255, required=False)
    description = serializers.CharField(max_length=5000, required=False, allow_blank=True)
    category = serializers.ChoiceField(choices=EventCategory.choices, required=False)
    location = serializers.CharField(max_length=255, required=False, allow_blank=True)
    start_date = serializers.DateField(required=False, allow_null=True)
    start_time = serializers.TimeField(required=False, allow_null=True, input_formats=["%H:%M", "%H:%M:%S"])
    end_date = serializers.DateField(required=False, allow_null=True)
    end_time = serializers.TimeField(required=False, allow_null=True, input_formats=["%H:%M", "%H:%M:%S"])

    visibility = serializers.ChoiceField(choices=CalendarEvent.Visibility.choices, required=False)

    DATE_KEYS = ("start_date", "start_time", "end_date", "end_time")

    def validate_title(self, value):
        if not value.strip():
            raise serializers.ValidationError("Title cannot be blank.")
        return value.strip()

    def validate(self, attrs):
        event: CalendarEvent = self.context["event"]
        if not any(key in attrs for key in self.DATE_KEYS):
            return attrs  # no date change: leave stored datetimes untouched

        cur_start = to_local(event.start_at) if event.start_at else None
        cur_end = to_local(event.end_at) if event.end_at else None
        start_date = attrs["start_date"] if "start_date" in attrs else (cur_start.date() if cur_start else None)
        start_time = attrs["start_time"] if "start_time" in attrs else (
            None if (event.all_day or not cur_start) else cur_start.time()
        )
        end_date = attrs["end_date"] if "end_date" in attrs else (cur_end.date() if cur_end else None)
        end_time = attrs["end_time"] if "end_time" in attrs else (
            None if (event.all_day or not cur_end) else cur_end.time()
        )

        if start_date is None:
            if event.status == CalendarEvent.Status.CONFIRMED:
                raise serializers.ValidationError({"start_date": "A confirmed event needs a date."})
            attrs.update(start_at=None, end_at=None, all_day=True)
            return self._drop_date_keys(attrs)

        all_day = start_time is None
        start_at = combine_local(start_date, start_time)
        end_at = None
        if all_day:
            if end_time is not None:
                raise serializers.ValidationError({"end_time": "Set a start time before an end time."})
            if end_date is not None:
                if end_date < start_date:
                    raise serializers.ValidationError({"end_date": "End date is before the start date."})
                end_at = local_midnight(end_date) if end_date > start_date else None
        elif end_date is not None or end_time is not None:
            if end_time is None:
                raise serializers.ValidationError({"end_time": "Provide an end time when setting an end date."})
            end_at = combine_local(end_date or start_date, end_time)
            if end_at < start_at:
                raise serializers.ValidationError({"end_time": "The event cannot end before it starts."})
        attrs.update(start_at=start_at, end_at=end_at, all_day=all_day)
        return self._drop_date_keys(attrs)

    def _drop_date_keys(self, attrs):
        for key in self.DATE_KEYS:
            attrs.pop(key, None)
        return attrs


class EventCreateSerializer(serializers.Serializer):
    """Create a confirmed event owned by the signed-in user (private, unless an admin chooses university)."""

    visibility = serializers.ChoiceField(choices=CalendarEvent.Visibility.choices, required=False, default="private")

    title = serializers.CharField(max_length=255)
    description = serializers.CharField(max_length=5000, required=False, allow_blank=True, default="")
    category = serializers.ChoiceField(choices=EventCategory.choices, required=False, default=EventCategory.OTHER)
    location = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    start_date = serializers.DateField()
    start_time = serializers.TimeField(required=False, allow_null=True, input_formats=["%H:%M", "%H:%M:%S"])
    end_date = serializers.DateField(required=False, allow_null=True)
    end_time = serializers.TimeField(required=False, allow_null=True, input_formats=["%H:%M", "%H:%M:%S"])

    def validate_title(self, value):
        if not value.strip():
            raise serializers.ValidationError("Title cannot be blank.")
        return value.strip()

    def validate(self, attrs):
        if attrs.get("visibility") == "university" and not getattr(self.context["request"].user, "is_staff", False):
            raise serializers.ValidationError({"visibility": "Only admins can publish university-wide events."})
        start_date = attrs["start_date"]
        start_time = attrs.get("start_time")
        end_date = attrs.get("end_date")
        end_time = attrs.get("end_time")
        all_day = start_time is None

        if all_day:
            if end_time is not None:
                raise serializers.ValidationError({"end_time": "Set a start time before an end time."})
            if end_date is not None and end_date < start_date:
                raise serializers.ValidationError({"end_date": "End date is before the start date."})
            start_at = combine_local(start_date, None)
            end_at = local_midnight(end_date) if end_date and end_date > start_date else None
        else:
            if end_time is not None or end_date is not None:
                if end_time is None:
                    raise serializers.ValidationError({"end_time": "Provide an end time when setting an end date."})
                end_at = combine_local(end_date or start_date, end_time)
                start_at = combine_local(start_date, start_time)
                if end_at < start_at:
                    raise serializers.ValidationError({"end_time": "The event cannot end before it starts."})
            else:
                start_at = combine_local(start_date, start_time)
                end_at = None

        attrs["start_at"] = start_at
        attrs["end_at"] = end_at
        attrs["all_day"] = all_day
        return attrs

    def create(self, validated_data):
        validated_data.pop("start_date")
        validated_data.pop("start_time", None)
        validated_data.pop("end_date", None)
        validated_data.pop("end_time", None)
        validated_data["owner"] = self.context["request"].user
        validated_data["dedup_key"] = hashlib.sha256(uuid.uuid4().bytes).hexdigest()
        return CalendarEvent.objects.create(**validated_data)


class AnnouncementInputSerializer(serializers.Serializer):
    """Preview/import input: pasted text, an .eml file, or a PDF/image (exactly one)."""

    subject = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    sender_name = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    sender_email = serializers.EmailField(required=False, allow_blank=True, default="")
    # Naive datetimes are interpreted in the calendar zone (Asia/Dhaka) by DRF.
    received_at = serializers.DateTimeField(
        required=False, allow_null=True, default=None, default_timezone=calendar_tz()
    )
    body = serializers.CharField(
        max_length=settings.ANNOUNCEMENT_MAX_CHARS, required=False, allow_blank=True, default=""
    )
    eml_file = serializers.FileField(required=False, allow_empty_file=True)  # emptiness is reported by our own parser
    image_file = serializers.FileField(required=False, allow_empty_file=True)
    confirmed = serializers.BooleanField(required=False, default=False)
    extracted_events = serializers.JSONField(required=False)
    visibility = serializers.ChoiceField(choices=CalendarEvent.Visibility.choices, required=False, default="private")

    def validate(self, attrs):
        has_eml = "eml_file" in attrs
        has_image = "image_file" in attrs
        has_text = bool(attrs.get("body", "").strip())
        if sum((has_text, has_eml, has_image)) != 1:
            raise serializers.ValidationError("Provide announcement text, one .eml file, or one PDF/image file.")
        return attrs
