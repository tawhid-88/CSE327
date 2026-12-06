"""Local, rule-based event extraction from searchable or scanned PDF notices."""
from datetime import date
import re
import shutil
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from django.conf import settings

from .schemas import RawEvent, RawExtraction
from .types import AnnouncementInput, ExtractionOutcome
from .validation import MAX_EVENTS_PER_ANNOUNCEMENT, validate_extraction


class PDFExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


_BENGALI_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_MONTHS = {
    "jan": 1, "january": 1, "জানুয়ারি": 1, "জানুয়ারি": 1,
    "feb": 2, "february": 2, "ফেব্রুয়ারি": 2, "ফেব্রুয়ারি": 2,
    "mar": 3, "march": 3, "মার্চ": 3,
    "apr": 4, "april": 4, "এপ্রিল": 4,
    "may": 5, "মে": 5,
    "jun": 6, "june": 6, "জুন": 6,
    "jul": 7, "july": 7, "জুলাই": 7,
    "aug": 8, "august": 8, "আগস্ট": 8,
    "sep": 9, "sept": 9, "september": 9, "সেপ্টেম্বর": 9,
    "oct": 10, "october": 10, "অক্টোবর": 10,
    "nov": 11, "november": 11, "নভেম্বর": 11,
    "dec": 12, "december": 12, "ডিসেম্বর": 12,
}
_MONTH_PATTERN = "|".join(
    re.escape(month) for month in sorted(_MONTHS, key=len, reverse=True)
)
_DATE_PATTERNS = (
    re.compile(r"(?<!\d)(?P<year>20\d{2})[-/.](?P<month>\d{1,2})[-/.](?P<day>\d{1,2})(?!\d)"),
    re.compile(
        rf"(?<!\d)(?P<day>\d{{1,2}})\s+(?P<month>{_MONTH_PATTERN})\.?,?\s*(?P<year>20\d{{2}})?(?!\d)",
        re.IGNORECASE,
    ),
    re.compile(
        rf"(?<!\w)(?P<month>{_MONTH_PATTERN})\s+(?P<day>\d{{1,2}}),?\s*(?P<year>20\d{{2}})?(?!\d)",
        re.IGNORECASE,
    ),
    re.compile(r"(?<!\d)(?P<first>\d{1,2})[./-](?P<second>\d{1,2})[./-](?P<year>20\d{2})(?!\d)"),
)
_TIME_TOKEN = r"(?:[01]?\d|2[0-3])(?:[:.][0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)?"
_TIME_RANGE_RE = re.compile(
    rf"(?P<start>{_TIME_TOKEN})\s*(?:-|–|—|\bto\b)\s*(?P<end>{_TIME_TOKEN})",
    re.IGNORECASE,
)
_TIME_RE = re.compile(
    r"(?<![\d:])(?P<hour>\d{1,2})(?:[:.](?P<minute>[0-5]\d))?\s*"
    r"(?P<period>a\.?m\.?|p\.?m\.?)?"
    r"(?!\d)",
    re.IGNORECASE,
)
_YEAR_RE = re.compile(r"\b20\d{2}\b")
_WORD_RE = re.compile(r"\w+", re.UNICODE)
_EVENT_WORDS = re.compile(
    r"\b(exam(?:ination)?|midterm|final|quiz|test|deadline|workshop|seminar|"
    r"registration|advising|contest|fair|event)\b|পরীক্ষা",
    re.IGNORECASE,
)


def _normalise_text(text: str) -> str:
    return text.translate(_BENGALI_DIGITS).replace("\u200b", "").strip()


def _date_from_match(match: re.Match[str], fallback_year: int | None) -> tuple[date | None, bool]:
    groups = match.groupdict()
    year = int(groups["year"]) if groups.get("year") else fallback_year
    month_value = groups.get("month")
    month_name = month_value.casefold() if month_value else None

    if month_name in _MONTHS:
        month = _MONTHS[month_name]
        day = int(groups["day"])
    elif groups.get("month"):
        year_value = int(groups["year"])
        month = int(groups["month"])
        day = int(groups["day"])
        year = year_value
    elif groups.get("first"):
        first, second = int(groups["first"]), int(groups["second"])
        if first <= 12 and second <= 12:
            return None, True
        month, day = (first, second) if first <= 12 else (second, first)
    else:
        return None, True

    if year is None:
        return None, True
    try:
        return date(year, month, day), False
    except ValueError:
        return None, True


def _date_mentions(text: str, fallback_year: int | None) -> list[tuple[int, int, date | None, bool]]:
    mentions: list[tuple[int, int, date | None, bool]] = []
    occupied: list[tuple[int, int]] = []
    for pattern in _DATE_PATTERNS:
        for match in pattern.finditer(text):
            span = match.span()
            if any(span[0] < end and span[1] > start for start, end in occupied):
                continue
            parsed, ambiguous = _date_from_match(match, fallback_year)
            mentions.append((span[0], span[1], parsed, ambiguous))
            occupied.append(span)
    return sorted(mentions)


def _parse_clock(value: str) -> str | None:
    match = _TIME_RE.fullmatch(value.strip())
    if not match:
        return None
    hour = int(match.group("hour"))
    minute = int(match.group("minute") or "0")
    period = (match.group("period") or "").replace(".", "").casefold()
    if period:
        if hour < 1 or hour > 12:
            return None
        hour = hour % 12 + (12 if period == "pm" else 0)
    elif hour > 23:
        return None
    return f"{hour:02d}:{minute:02d}"


def _line_times(text: str) -> tuple[str | None, str | None, bool, list[tuple[int, int]]]:
    ranges = list(_TIME_RANGE_RE.finditer(text))
    tokens = list(_TIME_RE.finditer(text))
    if len(ranges) == 1 and len(tokens) == 2:
        match = ranges[0]
        start = _parse_clock(match.group("start"))
        end = _parse_clock(match.group("end"))
        if start is not None and end is not None:
            return start, end, False, [match.span()]
    if len(tokens) == 1:
        return _parse_clock(tokens[0].group()), None, False, [tokens[0].span()]
    if tokens:
        return None, None, True, [match.span() for match in tokens]
    return None, None, False, []


def _category(text: str) -> str:
    value = text.casefold()
    if re.search(r"\b(exam(?:ination)?|midterm|final|quiz|test)\b|পরীক্ষা", value):
        return "exam"
    if re.search(r"\b(deadline|due|submit|submission|registration closes)\b", value):
        return "deadline"
    if re.search(r"\b(advising|advisor|office hours)\b", value):
        return "advising"
    if re.search(r"\b(workshop|seminar|contest|fair|club|showcase)\b", value):
        return "club_event"
    return "other"


def _clean_title(text: str) -> str:
    text = re.sub(r"\b(?:exam\s+)?date\b|\btime\b", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\b(?:on|at|from|until|to)\b", " ", text, flags=re.IGNORECASE)
    text = re.sub(
        r"(?:\s*[-–—]\s*)?\b(?:or|and)\b(?:\s*[-–—]\s*)?$",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(r"\s+", " ", text)
    return text.strip(" \t|•-–—:;,.")


def _has_clock_time(text: str, fallback_year: int | None) -> bool:
    without_dates = text
    for start, end, _, _ in reversed(_date_mentions(text, fallback_year)):
        without_dates = without_dates[:start] + " " + without_dates[end:]
    return bool(_TIME_RE.search(without_dates))


_TABLE_DATE_RE = re.compile(r"^(\d{1,2})-([A-Za-z]{3,9})-(\d{2}|\d{4})$")
_WEEKDAYS = {"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}


_TABLE_DEADLINE_RE = re.compile(
    r"\b(last day|ends?|begins?|deadline|payment|tuition|registration|add\s*/\s*drop|drop|withdraw|submission)\b",
    re.IGNORECASE,
)


def _table_category(title: str) -> str:
    category = _category(title)
    if category == "other" and _TABLE_DEADLINE_RE.search(title) and not re.search(r"\b(holiday|no classes)\b", title, re.IGNORECASE):
        return "deadline"
    return category


def _events_from_table(text: str) -> list[RawEvent]:
    """Calendar tables with one row per date: a 'DD-Mon-YY' line, a weekday line, then one event per line."""
    rows = []
    current = None
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        match = _TABLE_DATE_RE.match(line)
        if match:
            month = _MONTHS.get(match.group(2).casefold())
            year = int(match.group(3))
            year = year + 2000 if year < 100 else year
            try:
                day = date(year, month, int(match.group(1))) if month else None
            except ValueError:
                day = None
            current = (day, [])
            rows.append(current)
            continue
        if current is None or line.casefold() in _WEEKDAYS:
            continue
        current[1].append(line)
    if sum(1 for day, _ in rows if day) < 2:
        return []
    events = []
    for day, titles in rows:
        if day is None:
            continue
        for title in titles:
            events.append(RawEvent(
                title=title[:255],
                description="Extracted from a PDF table; verify the details before confirming.",
                category=_table_category(title),
                start_date=day.isoformat(),
                start_time=None,
                end_date=day.isoformat(),
                end_time=None,
                all_day=True,
                location=None,
                date_ambiguous=False,
                ambiguity_note=None,
                time_ambiguous=False,
                confidence=0.8,
            ))
    return events


def _events_from_text(text: str) -> list[RawEvent]:
    text = _normalise_text(text)
    table_events = _events_from_table(text)
    if table_events:
        if len(table_events) > MAX_EVENTS_PER_ANNOUNCEMENT:
            raise PDFExtractionError(
                "too_many_events",
                f"This PDF contains more than {MAX_EVENTS_PER_ANNOUNCEMENT} event rows. Split it into smaller PDFs.",
            )
        return table_events
    years = {int(value) for value in _YEAR_RE.findall(text)}
    fallback_year = next(iter(years)) if len(years) == 1 else None
    document_category = _category(text)
    events: list[RawEvent] = []
    lines = [line.strip() for line in text.splitlines()]
    consumed_lines: set[int] = set()

    for line_index, line in enumerate(lines):
        if not line or line_index in consumed_lines:
            continue
        dates = _date_mentions(line, fallback_year)
        if not dates:
            continue

        if not _has_clock_time(line, fallback_year):
            for next_index in range(line_index + 1, min(line_index + 3, len(lines))):
                next_line = lines[next_index]
                if not next_line or _date_mentions(next_line, fallback_year):
                    break
                if _has_clock_time(next_line, fallback_year):
                    line = f"{line} {next_line}"
                    consumed_lines.add(next_index)
                    break

        dates = _date_mentions(line, fallback_year)
        category = _category(line)
        if category == "other" and document_category == "exam":
            category = "exam"
        if category == "other" and not _EVENT_WORDS.search(line):
            continue

        date_ambiguous = len(dates) != 1 or dates[0][2] is None or dates[0][3]
        start_date = dates[0][2].isoformat() if not date_ambiguous else None
        without_dates = line
        for start, end, _, _ in reversed(dates):
            without_dates = without_dates[:start] + " " + without_dates[end:]

        start_time, end_time, time_ambiguous, time_spans = _line_times(without_dates)
        title_text = without_dates
        for start, end in reversed(time_spans):
            title_text = title_text[:start] + " " + title_text[end:]
        title = _clean_title(title_text) or ("Exam" if category == "exam" else "Calendar event")

        events.append(RawEvent(
            title=title[:255],
            description="Extracted from PDF text; verify the details before confirming.",
            category=category,
            start_date=start_date,
            start_time=start_time,
            end_date=start_date,
            end_time=end_time,
            all_day=start_time is None,
            location=None,
            date_ambiguous=date_ambiguous,
            ambiguity_note="The PDF date could not be determined unambiguously." if date_ambiguous else None,
            time_ambiguous=time_ambiguous,
            confidence=0.5,
        ))
        if len(events) > MAX_EVENTS_PER_ANNOUNCEMENT:
            raise PDFExtractionError(
                "too_many_events",
                f"This PDF contains more than {MAX_EVENTS_PER_ANNOUNCEMENT} event rows. Split it into smaller PDFs.",
            )
    return events


def _ocr_page(image_bytes: bytes) -> str:
    command = settings.TESSERACT_CMD or shutil.which("tesseract")
    if not command and Path("C:/Program Files/Tesseract-OCR/tesseract.exe").is_file():
        command = "C:/Program Files/Tesseract-OCR/tesseract.exe"
    if not command:
        raise PDFExtractionError(
            "pdf_ocr_unavailable",
            "This PDF needs OCR. Install Tesseract OCR or set TESSERACT_CMD in backend/.env.",
        )

    with TemporaryDirectory(prefix="campusconnect-pdf-ocr-") as directory:
        image_path = Path(directory) / "page.png"
        image_path.write_bytes(image_bytes)
        try:
            result = subprocess.run(
                [
                    command, str(image_path), "stdout",
                    "-l", settings.PDF_OCR_LANGUAGES, "--psm", "6",
                ],
                capture_output=True,
                timeout=settings.PDF_OCR_TIMEOUT_SECONDS,
                check=False,
            )
        except FileNotFoundError as exc:
            raise PDFExtractionError(
                "pdf_ocr_unavailable",
                "Tesseract OCR could not be started. Check TESSERACT_CMD in backend/.env.",
            ) from exc
        except subprocess.TimeoutExpired as exc:
            raise PDFExtractionError(
                "pdf_ocr_timeout",
                "Tesseract OCR took too long to read a PDF page. Split the PDF and retry.",
            ) from exc
        if result.returncode != 0:
            raise PDFExtractionError(
                "pdf_ocr_failed",
                "Tesseract could not read this PDF. Check that the configured OCR language data is installed.",
            )
        return result.stdout.decode("utf-8", errors="replace")


def extract_pdf_events(data: AnnouncementInput) -> ExtractionOutcome:
    page_texts = data.pdf_page_text
    text_pages: list[str] = []
    page_count = max(len(data.image_pages), len(page_texts))
    for index in range(page_count):
        image = data.image_pages[index] if index < len(data.image_pages) else None
        text = page_texts[index] if index < len(page_texts) else ""
        if image is not None and len(_WORD_RE.findall(text)) < 10:
            ocr_text = _ocr_page(image)
            if len(ocr_text.strip()) > len(text.strip()):
                text = ocr_text
        text_pages.append(text)

    combined_text = "\n".join(text_pages)
    events = _events_from_text(combined_text)
    reason = "" if events else (
        "No event dates could be read from the PDF. Check that the PDF contains selectable text "
        "or that Tesseract OCR can read its scanned pages."
    )
    return validate_extraction(
        RawExtraction(events=events, no_event_reason=reason),
        data,
    )
