"""
Server-side validation of extracted events.

We NEVER trust the AI output. Everything it returns is re-checked here before any
database write. Unknown or doubtful things become "needs review", never guesses.
"""

from django.conf import settings

from ..categories import EventCategory
from .dates import combine_local, local_midnight, parse_date, parse_time, to_local
from .schemas import RawEvent, RawExtraction
from .types import AnnouncementInput, ExtractionOutcome, ValidatedEvent

MAX_EVENTS_PER_ANNOUNCEMENT = 60
MAX_PLAUSIBLE_GAP_DAYS = 366  # an event > 1 year from the email date is suspicious


def _clean(text, limit: int) -> str:
    if not isinstance(text, str):
        return ""
    cleaned = "".join(ch for ch in text if ch == "\n" or ch >= " ")  # drop control characters
    return cleaned.strip()[:limit]


def validate_event(raw: RawEvent, received_at) -> ValidatedEvent | None:
    reasons: list[str] = []

    title = _clean(raw.title, 255)
    if not title:
        return None  # an event without a title is useless; drop it

    category = raw.category if raw.category in EventCategory.values else EventCategory.OTHER
    if category != raw.category:
        reasons.append("unknown_category")

    start_day = parse_date(raw.start_date)
    start_time = parse_time(raw.start_time) if raw.start_time else None
    if raw.start_time and start_time is None:
        reasons.append("invalid_time")
    if start_day is None:
        reasons.append("missing_or_invalid_date")
        start_time = None  # a time without a date is meaningless

    if raw.date_ambiguous:
        reasons.append("ambiguous_date")
    if raw.time_ambiguous:
        reasons.append("ambiguous_time")

    confidence = None
    if isinstance(raw.confidence, (int, float)):
        confidence = max(0.0, min(1.0, float(raw.confidence)))
        if confidence < settings.REVIEW_CONFIDENCE_THRESHOLD:
            reasons.append("low_confidence")

    # Plausibility: far-away dates are usually a misread year.
    if start_day and received_at is not None:
        gap = abs((start_day - to_local(received_at).date()).days)
        if gap > MAX_PLAUSIBLE_GAP_DAYS:
            reasons.append("implausible_date")

    all_day = start_time is None  # never invent a time: no explicit time => all-day
    start_at = end_at = None
    if start_day:
        start_at = combine_local(start_day, start_time)
        end_day = parse_date(raw.end_date) or (start_day if raw.end_time else None)
        end_time = parse_time(raw.end_time) if raw.end_time else None
        if end_day:
            if all_day:
                if end_day < start_day:
                    reasons.append("end_before_start")
                    candidate = None
                else:
                    candidate = local_midnight(end_day) if end_day > start_day else None
            elif end_time is not None:
                candidate = combine_local(end_day, end_time)
            else:
                candidate = None  # timed start, unknown end time: leave the end unknown
            if candidate is not None and candidate < start_at:
                reasons.append("end_before_start")
                candidate = None
            end_at = candidate

    needs_review = bool(reasons)
    return ValidatedEvent(
        title=title,
        category=category,
        description=_clean(raw.description, 5000),
        start_at=start_at,
        end_at=end_at,
        all_day=all_day,
        location=_clean(raw.location, 255),
        confidence=confidence,
        needs_review=needs_review,
        review_reasons=list(dict.fromkeys(reasons)),  # unique, keeps order
    )


def validate_extraction(raw: RawExtraction, data: AnnouncementInput) -> ExtractionOutcome:
    events = []
    for raw_event in raw.events[:MAX_EVENTS_PER_ANNOUNCEMENT]:
        validated = validate_event(raw_event, data.received_at)
        if validated:
            events.append(validated)
    reason = _clean(raw.no_event_reason, 500) if not events else ""
    return ExtractionOutcome(events=events, no_event_reason=reason or ("" if events else "No event found."))


