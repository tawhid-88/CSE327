from calendar_sync.services.schemas import RawEvent
from calendar_sync.services.validation import validate_event


def _raw(**kw):
    base = dict(
        title="Test event", description=None, category="other",
        start_date="2026-12-10", start_time=None, end_date=None, end_time=None,
        all_day=True, location=None, date_ambiguous=False, ambiguity_note=None,
        time_ambiguous=False, confidence=0.95,
    )
    base.update(kw)
    return RawEvent(**base)


def test_all_day_end_before_start_is_flagged():
    ev = validate_event(_raw(start_date="2026-12-10", end_date="2026-12-08"), None)
    assert ev.end_at is None
    assert "end_before_start" in ev.review_reasons
    assert ev.needs_review is True


def test_all_day_multi_day_event_is_not_flagged():
    ev = validate_event(_raw(start_date="2026-12-10", end_date="2026-12-12"), None)
    assert ev.end_at is not None
    assert "end_before_start" not in ev.review_reasons
    assert ev.needs_review is False
