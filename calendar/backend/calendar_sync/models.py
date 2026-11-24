"""
Database tables for the calendar module.

Announcement   = one email/notice we processed (provenance: who sent it, when, from where).
CalendarEvent  = one event extracted from an announcement (or created some other way).

Relationship: one Announcement  ->  many CalendarEvents   (ForeignKey on CalendarEvent).
"""
from django.conf import settings
from django.db import models
from django.db.models import F, Q

from .categories import EventCategory


class Announcement(models.Model):
    class SourceType(models.TextChoices):
        SAMPLE = "sample", "Demo sample"
        PASTED = "pasted", "Pasted text"
        EML_UPLOAD = "eml_upload", "Uploaded .eml file"
        IMAGE_UPLOAD = "image_upload", "Uploaded image"
        GMAIL = "gmail", "Gmail"  # reserved for the future live provider

    class Status(models.TextChoices):
        PROCESSED = "processed", "Processed"
        NO_EVENTS = "no_events", "No events found"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="announcements")
    source_type = models.CharField(max_length=20, choices=SourceType.choices)
    # NULL (not "") when unknown: unique indexes allow many NULLs on SQLite *and* MySQL.
    external_message_id = models.CharField(max_length=255, null=True, blank=True)
    sender_name = models.CharField(max_length=255, blank=True)
    sender_email = models.EmailField(blank=True)
    subject = models.CharField(max_length=255, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    # Only ever set by a trusted provider on the server, never from user input or extracted content.
    original_link = models.URLField(max_length=500, blank=True)
    # SHA-256 of normalised text metadata/body (or image bytes). Source content is not stored.
    content_fingerprint = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PROCESSED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["owner", "content_fingerprint"], name="uniq_announcement_owner_fingerprint"),
            models.UniqueConstraint(fields=["owner", "external_message_id"], name="uniq_announcement_owner_message_id"),
        ]
        indexes = [models.Index(fields=["owner", "-created_at"], name="ann_owner_created_idx")]

    def __str__(self):
        return f"{self.subject or '(no subject)'} <{self.sender_email}>"


class CalendarEvent(models.Model):
    class Visibility(models.TextChoices):
        PRIVATE = "private", "Private (owner only)"
        UNIVERSITY = "university", "University-wide"

    class Status(models.TextChoices):
        PENDING_REVIEW = "pending_review", "Pending review"
        CONFIRMED = "confirmed", "Confirmed"
        REJECTED = "rejected", "Rejected"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="calendar_events")
    visibility = models.CharField(max_length=12, choices=Visibility.choices, default=Visibility.PRIVATE)
    announcement = models.ForeignKey(
        Announcement, null=True, blank=True, on_delete=models.SET_NULL, related_name="events"
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=20, choices=EventCategory.choices, default=EventCategory.OTHER)

    # start_at is NULL only for events whose date the announcement did not clearly give.
    # Such events can never be "confirmed" (see constraint below) and never appear on the grid.
    start_at = models.DateTimeField(null=True, blank=True)
    # All-day events: start_at = local midnight of the first day, end_at = local midnight of the LAST day.
    end_at = models.DateTimeField(null=True, blank=True)
    all_day = models.BooleanField(default=True)
    location = models.CharField(max_length=255, blank=True)

    confidence = models.FloatField(null=True, blank=True)  # 0..1 from the extractor; NULL for manual events
    needs_review = models.BooleanField(default=False)
    review_reasons = models.JSONField(default=list, blank=True)  # e.g. ["ambiguous_date"]
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.CONFIRMED)

    dedup_key = models.CharField(max_length=64)  # sha256(title + start) -> blocks reminder-email duplicates
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["start_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["owner", "dedup_key"], name="uniq_event_owner_dedup"),
            models.CheckConstraint(
                condition=~Q(status="confirmed") | Q(start_at__isnull=False), name="confirmed_event_has_start"
            ),
            models.CheckConstraint(
                condition=Q(end_at__isnull=True) | Q(start_at__isnull=True) | Q(end_at__gte=F("start_at")),
                name="event_end_not_before_start",
            ),
        ]
        indexes = [
            models.Index(fields=["start_at"], name="event_start_idx"),
            models.Index(fields=["owner", "start_at"], name="event_owner_start_idx"),
            models.Index(fields=["visibility", "status", "start_at"], name="event_vis_status_start_idx"),
            models.Index(fields=["category"], name="event_category_idx"),
        ]

    def __str__(self):
        return self.title
class GmailConnection(models.Model):
    """A user's Gmail connection. Refresh tokens are stored encrypted."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="gmail_connection",
    )
    gmail_email = models.EmailField(blank=True)
    encrypted_refresh_token = models.TextField()
    scopes = models.JSONField(default=list, blank=True)
    connected_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_sync_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Gmail connection for user {self.user_id}"


#import_placeholder = False 

class GmailOAuthState(models.Model):
    """Short-lived, single-use state linking an OAuth callback to its user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="gmail_oauth_states",
    )
    state_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Gmail OAuth state for user {self.user_id}"
