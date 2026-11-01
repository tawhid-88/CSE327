"""
Timezone helpers.

The golden rule of this module: *calendar dates are decided in the calendar time zone
(Asia/Dhaka), never in UTC and never in the browser's zone.*

- Datetimes are stored in the database in UTC (Django does this when USE_TZ=True).
- Whenever we need "which day is this on?", we convert to Asia/Dhaka first.
- The API sends plain "YYYY-MM-DD" strings for days, so the browser never has to do
  timezone maths (this is what prevents the classic "event shows on the wrong day" bug).
"""
import re
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def calendar_tz() -> ZoneInfo:
    return ZoneInfo(settings.CALENDAR_TIME_ZONE)


def to_local(dt: datetime) -> datetime:
    return dt.astimezone(calendar_tz())


def parse_date(value) -> date | None:
    """Strict 'YYYY-MM-DD' parser. Returns None for anything else (never guesses)."""
    if not isinstance(value, str) or not _DATE_RE.match(value.strip()):
        return None
    try:
        return date.fromisoformat(value.strip())
    except ValueError:
        return None


def parse_time(value) -> time | None:
    """Strict 24-hour 'HH:MM' parser."""
    if not isinstance(value, str):
        return None
    match = _TIME_RE.match(value.strip())
    return time(int(match.group(1)), int(match.group(2))) if match else None


def local_midnight(day: date) -> datetime:
    """Timezone-aware datetime for 00:00 of `day` in the calendar zone."""
    return datetime.combine(day, time.min, tzinfo=calendar_tz())


def combine_local(day: date, at: time | None) -> datetime:
    """All-day (at=None) -> midnight; otherwise that clock time, both in the calendar zone."""
    return datetime.combine(day, at or time.min, tzinfo=calendar_tz())


def day_range_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    """[start 00:00, day-after-end 00:00) in the calendar zone: the half-open range for an inclusive date range."""
    return local_midnight(start), local_midnight(end + timedelta(days=1))


def local_date_str(dt: datetime | None) -> str | None:
    return to_local(dt).date().isoformat() if dt else None


def local_time_str(dt: datetime | None) -> str | None:
    return to_local(dt).strftime("%H:%M") if dt else None


def last_local_date_str(start_at: datetime | None, end_at: datetime | None, all_day: bool) -> str | None:
    """
    The last calendar day an event touches.
    - All-day events store end_at as midnight of their LAST day (inclusive).
    - Timed events end exactly at midnight belong to the previous day (the end is exclusive).
    """
    if start_at is None:
        return None
    if end_at is None:
        return local_date_str(start_at)
    end_local = to_local(end_at)
    if not all_day and end_local.time() == time.min and end_at > start_at:
        end_local -= timedelta(microseconds=1)
    return end_local.date().isoformat()
