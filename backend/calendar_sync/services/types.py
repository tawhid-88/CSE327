"""Plain data containers passed between services (no database, no HTTP in here)."""
from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class AnnouncementInput:
    """One email/notice, whatever provider it came from."""

    body: str
    subject: str = ""
    sender_name: str = ""
    sender_email: str = ""
    received_at: datetime | None = None  # timezone-aware, or None if unknown
    source_type: str = "pasted"
    external_message_id: str | None = None
    original_link: str = ""  # set by trusted providers only
    image_bytes: bytes | None = None
    image_mime_type: str | None = None
    image_pages: list[bytes] = field(default_factory=list)
    pdf_page_text: list[str] = field(default_factory=list)


@dataclass
class ValidatedEvent:
    """An event after server-side validation. Safe to save."""

    title: str
    category: str
    description: str = ""
    start_at: datetime | None = None
    end_at: datetime | None = None
    all_day: bool = True
    location: str = ""
    confidence: float | None = None
    needs_review: bool = False
    review_reasons: list[str] = field(default_factory=list)


@dataclass
class ExtractionOutcome:
    events: list[ValidatedEvent]
    no_event_reason: str = ""
