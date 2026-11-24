"""Extract calendar event candidates locally from announcement text or images."""
import logging
import re
from datetime import date

from django.conf import settings

from .paddle_ocr import PaddleOCRDependencyError, PaddleOCRProcessingError, read_image_text
from .schemas import RawEvent, RawExtraction
from .types import AnnouncementInput, ExtractionOutcome
from .validation import validate_extraction

logger = logging.getLogger("calendar_sync")

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}
MONTH_NAMES = (
    "January|February|March|April|May|June|July|August|September|October|November|December|"
    "Jan\\.?|Feb\\.?|Mar\\.?|Apr\\.?|Jun\\.?|Jul\\.?|Aug\\.?|Sep\\.?|Sept\\.?|Oct\\.?|Nov\\.?|Dec\\.?"
)
ISO_DATE = re.compile(r"(?<!\d)(?P<year>20\d{2})-(?P<month>\d{1,2})-(?P<day>\d{1,2})(?!\d)")
NAMED_DATE = re.compile(
    rf"(?<!\w)(?:(?P<month_first>{MONTH_NAMES})\s+(?P<day_first>\d{{1,2}})(?:st|nd|rd|th)?"
    rf"(?:,\s*|\s+)(?P<year_first>20\d{{2}})|"
    rf"(?P<day_second>\d{{1,2}})(?:st|nd|rd|th)?\s+(?P<month_second>{MONTH_NAMES})"
    rf"(?:,\s*|\s+)(?P<year_second>20\d{{2}}))(?!\w)",
    re.IGNORECASE,
)
TIME_12_HOUR = re.compile(r"\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?(?!\w)", re.IGNORECASE)
TIME_24_HOUR = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
LOCATION = re.compile(r"^\s*(?:location|venue)\s*[:\-]\s*(.+?)\s*$", re.IGNORECASE | re.MULTILINE)


class ExtractionError(Exception):
    """Extraction failure with a safe user-facing message and API error code."""

    HTTP_STATUS = {
        "not_configured": 503,
        "malformed_response": 502,
        "service_error": 502,
        "ocr_failed": 502,
    }

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message

    @property
    def http_status(self) -> int:
        return self.HTTP_STATUS.get(self.code, 502)


def _month_number(month: str) -> int:
    return MONTHS[month[:3].lower()]


def _explicit_dates(text: str) -> list[tuple[int, int, str]]:
    dates: list[tuple[int, int, str]] = []
    for pattern in (ISO_DATE, NAMED_DATE):
        for match in pattern.finditer(text):
            groups = match.groupdict()
            if groups.get("year"):
                year, month, day = int(groups["year"]), int(groups["month"]), int(groups["day"])
            elif groups.get("month_first"):
                year = int(groups["year_first"])
                month = _month_number(groups["month_first"])
                day = int(groups["day_first"])
            else:
                year = int(groups["year_second"])
                month = _month_number(groups["month_second"])
                day = int(groups["day_second"])
            try:
                parsed = date(year, month, day)
            except ValueError:
                continue
            dates.append((match.start(), match.end(), parsed.isoformat()))
    return sorted(dates)


def _time_for_line(line: str) -> str | None:
    match = TIME_12_HOUR.search(line)
    if match:
        hour = int(match.group(1)) % 12
        if match.group(3).lower() == "p":
            hour += 12
        return f"{hour:02d}:{int(match.group(2) or 0):02d}"
    match = TIME_24_HOUR.search(line)
    return f"{int(match.group(1)):02d}:{int(match.group(2)):02d}" if match else None


def _title_from_line(line: str) -> str:
    title = ISO_DATE.sub("", line)
    title = NAMED_DATE.sub("", title)
    title = TIME_12_HOUR.sub("", title)
    title = TIME_24_HOUR.sub("", title)
    title = re.sub(r"^\s*(?:event|announcement|date|time|location|venue)\s*[:\-]\s*", "", title, flags=re.IGNORECASE)
    title = re.sub(r"^[\s,.:;|/\\-]+|[\s,.:;|/\\-]+$", "", title).strip()
    title = re.sub(r"(?:\s+(?:on|by|at|is|will be held|takes place))+\s*$", "", title, flags=re.IGNORECASE)
    return title.strip()


def _category_for(text: str) -> str:
    lowered = text.lower()
    if re.search(r"\b(deadline|due|submit|submission|register|registration|payment|add/drop)\b", lowered):
        return "deadline"
    if re.search(r"\b(exam|quiz|midterm|final)\b", lowered):
        return "exam"
    if re.search(r"\b(advis(?:e|ing|or)|counsel(?:ing|lor))\b", lowered):
        return "advising"
    if re.search(r"\b(club|workshop|seminar|contest|showcase|festival|fair|event)\b", lowered):
        return "club_event"
    return "other"


def _raw_extraction(text: str, data: AnnouncementInput) -> RawExtraction:
    dates = _explicit_dates(text)
    lines = text.splitlines()
    events: list[RawEvent] = []
    seen: set[tuple[str, str]] = set()
    location_match = LOCATION.search(text)
    location = location_match.group(1).strip() if location_match else None

    for start, _, date_string in dates:
        line_index = text.count("\n", 0, start)
        line = lines[line_index] if line_index < len(lines) else ""
        line_title = _title_from_line(line)
        if not line_title and line_index:
            for previous_line in reversed(lines[:line_index]):
                line_title = _title_from_line(previous_line)
                if line_title:
                    break

        title = data.subject.strip() if len(dates) == 1 and data.subject.strip() else line_title
        if not title:
            continue
        key = (title.casefold(), date_string)
        if key in seen:
            continue
        seen.add(key)

        start_time = _time_for_line(line)
        events.append(
            RawEvent(
                title=title[:255],
                description=line.strip() or None,
                category=_category_for(f"{title} {line}"),
                start_date=date_string,
                start_time=start_time,
                end_date=None,
                end_time=None,
                all_day=start_time is None,
                location=location,
                date_ambiguous=False,
                ambiguity_note=None,
                confidence=0.55,
            )
        )

    if events:
        return RawExtraction(events=events, no_event_reason=None)
    if not text.strip():
        reason = "No readable text was found in the announcement."
    elif not dates:
        reason = "No explicit calendar date was found; relative or incomplete dates are not inferred."
    else:
        reason = "A date was found, but the event title could not be identified."
    return RawExtraction(events=[], no_event_reason=reason)


class LocalExtractor:
    """OCR images locally and extract only explicit, unambiguous date candidates."""

    def extract(self, data: AnnouncementInput) -> ExtractionOutcome:
        if settings.CALENDAR_DEMO_MODE and data.image_bytes is None:
            from .email_providers.sample import SampleProvider
            from .importer import compute_fingerprint

            fixture = SampleProvider().fixtures().get(compute_fingerprint(data))
            if fixture is not None:
                return validate_extraction(fixture, data)

        text = "\n".join(part for part in (data.subject, data.body) if part).strip()
        if data.image_bytes is not None:
            try:
                text = read_image_text(data.image_bytes, data.image_mime_type or "image/png")
            except PaddleOCRDependencyError as exc:
                raise ExtractionError(
                    "not_configured",
                    "PaddleOCR is not installed. Install the backend requirements to process announcement images.",
                ) from exc
            except PaddleOCRProcessingError as exc:
                logger.warning("paddleocr inference failed type=%s", type(exc.__cause__).__name__)
                raise ExtractionError(
                    "ocr_failed",
                    "PaddleOCR could not read this image. Try a clearer PNG or JPEG image.",
                ) from exc

        return validate_extraction(_raw_extraction(text, data), data)


class FixtureExtractor:
    """Demo-only extractor for the built-in sample announcements."""

    def __init__(self, fixtures: dict):
        self.fixtures = fixtures

    def extract(self, data: AnnouncementInput) -> ExtractionOutcome:
        from .importer import compute_fingerprint

        raw = self.fixtures.get(compute_fingerprint(data))
        if raw is None:
            raise ExtractionError(
                "not_configured",
                "Demo fixtures only understand the built-in sample announcements.",
            )
        return validate_extraction(raw, data)


def get_extractor() -> LocalExtractor:
    return LocalExtractor()


def extraction_backend_name() -> str:
    return "paddleocr-local"
