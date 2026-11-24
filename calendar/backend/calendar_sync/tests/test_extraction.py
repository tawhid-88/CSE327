"""Local PaddleOCR extraction and server-side event validation."""
import sys
from types import SimpleNamespace

import pytest

from calendar_sync.services import extraction
from calendar_sync.services.extraction import ExtractionError, FixtureExtractor, LocalExtractor
from calendar_sync.services.paddle_ocr import (
    PaddleOCRDependencyError,
    PaddleOCRProcessingError,
    PaddleOCRReader,
)
from calendar_sync.services.schemas import RawEvent, RawExtraction
from calendar_sync.services.types import AnnouncementInput
from calendar_sync.services.validation import validate_event

from .conftest import dhaka, raw_event


def announcement(body="Submit your report by 20 October 2026, 5 PM.", **kw):
    fields = {
        "body": body,
        "subject": "Report deadline",
        "sender_email": "dept@x.example",
        "received_at": dhaka(2026, 10, 13, 10),
    }
    fields.update(kw)
    return AnnouncementInput(**fields)


def test_local_parser_extracts_explicit_date_and_time_for_review():
    outcome = LocalExtractor().extract(announcement())
    assert len(outcome.events) == 1
    event = outcome.events[0]
    assert (event.title, event.category, event.all_day) == ("Report deadline", "deadline", False)
    assert event.start_at == dhaka(2026, 10, 20, 17)
    assert event.needs_review and "low_confidence" in event.review_reasons


@pytest.mark.parametrize(
    "body, expected",
    [
        ("Workshop on 2026-10-20", "2026-10-20"),
        ("Workshop on October 20, 2026", "2026-10-20"),
        ("Workshop on 20 Oct 2026", "2026-10-20"),
        ("Workshop on 2026-02-31", None),
        ("Workshop on 10/20/2026", None),
    ],
)
def test_only_valid_unambiguous_explicit_dates_are_parsed(body, expected):
    outcome = LocalExtractor().extract(announcement(body=body, subject=""))
    assert (outcome.events[0].start_at.date().isoformat() if outcome.events else None) == expected


def test_relative_dates_are_not_inferred_without_language_model():
    outcome = LocalExtractor().extract(announcement(body="Workshop next Friday"))
    assert outcome.events == []
    assert "relative or incomplete dates are not inferred" in outcome.no_event_reason


def test_event_line_title_is_used_when_no_subject_is_provided():
    outcome = LocalExtractor().extract(
        AnnouncementInput(body="Computer Science Club Orientation on October 20, 2026")
    )
    assert [event.title for event in outcome.events] == ["Computer Science Club Orientation"]
    assert outcome.events[0].category == "club_event"


def test_image_extraction_uses_ocr_text_and_not_the_image_as_an_llm_input(monkeypatch):
    image = b"\x89PNG\r\n\x1a\nimage"
    data = AnnouncementInput(body="", image_bytes=image, image_mime_type="image/png")
    monkeypatch.setattr(
        extraction,
        "read_image_text",
        lambda image_bytes, mime_type: "Career Fair on October 20, 2026",
    )

    outcome = LocalExtractor().extract(data)

    assert [event.title for event in outcome.events] == ["Career Fair"]
    assert outcome.events[0].start_at.date().isoformat() == "2026-10-20"


def test_paddleocr_reader_reads_text_from_result_and_uses_temporary_image():
    image = b"\x89PNG\r\n\x1a\nlocal-image"

    class FakePredictor:
        def predict(self, *, input):
            from pathlib import Path

            assert Path(input).read_bytes() == image
            return [SimpleNamespace(json={"res": {"rec_texts": ["Career Fair", "October 20, 2026"]}})]

    assert PaddleOCRReader(FakePredictor()).read(image, "image/png") == "Career Fair\nOctober 20, 2026"


def test_paddleocr_reader_disables_onednn_for_cpu_compatibility(monkeypatch):
    options = {}

    class FakePaddleOCR:
        def __init__(self, **kwargs):
            options.update(kwargs)

    monkeypatch.setitem(sys.modules, "paddleocr", SimpleNamespace(PaddleOCR=FakePaddleOCR))

    PaddleOCRReader()._get_predictor()

    assert options["engine"] == "paddle" and options["enable_mkldnn"] is False


def test_paddleocr_dependency_error_is_reported_without_exposing_exception(monkeypatch):
    def missing_dependency(*_):
        raise PaddleOCRDependencyError("private detail")

    monkeypatch.setattr(extraction, "read_image_text", missing_dependency)
    data = AnnouncementInput(body="", image_bytes=b"image", image_mime_type="image/png")

    with pytest.raises(ExtractionError) as exc:
        LocalExtractor().extract(data)

    assert exc.value.code == "not_configured"
    assert "PaddleOCR is not installed" in exc.value.message
    assert "private detail" not in exc.value.message


def test_paddleocr_processing_error_is_reported_safely(monkeypatch):
    def failed_processing(*_):
        raise PaddleOCRProcessingError("private detail")

    monkeypatch.setattr(extraction, "read_image_text", failed_processing)
    data = AnnouncementInput(body="", image_bytes=b"image", image_mime_type="image/png")

    with pytest.raises(ExtractionError) as exc:
        LocalExtractor().extract(data)

    assert exc.value.code == "ocr_failed" and exc.value.http_status == 502
    assert "private detail" not in exc.value.message


def test_demo_extractor_reports_unknown_fixture_without_external_service():
    with pytest.raises(ExtractionError) as exc:
        FixtureExtractor({}).extract(AnnouncementInput(body="any announcement"))

    assert exc.value.code == "not_configured"
    assert "built-in sample announcements" in exc.value.message


# Validation rules ------------------------------------------------------------
def ev(**kw):
    return validate_event(RawEvent(**raw_event(title="T", **kw)), dhaka(2026, 10, 13))


def test_no_explicit_time_means_all_day_never_an_invented_time():
    event = ev(start_date="2026-10-20", all_day=False)
    assert event.all_day is True and event.start_at == dhaka(2026, 10, 20) and not event.needs_review


def test_multi_day_all_day_event_keeps_last_day():
    event = ev(start_date="2026-10-26", end_date="2026-10-30")
    assert event.start_at == dhaka(2026, 10, 26) and event.end_at == dhaka(2026, 10, 30)


@pytest.mark.parametrize(
    "kw,reason",
    [
        (dict(start_date="2026-10-20", start_time="25:99"), "invalid_time"),
        (dict(start_date="2026-10-20", start_time="10:00", end_date="2026-10-19", end_time="09:00", all_day=False), "end_before_start"),
        (dict(start_date="2031-10-20"), "implausible_date"),
        (dict(start_date="2026-10-20", confidence=0.3), "low_confidence"),
        (dict(start_date="2026-02-31"), "missing_or_invalid_date"),
    ],
)
def test_doubtful_values_are_flagged(kw, reason):
    event = ev(**kw)
    assert event.needs_review and reason in event.review_reasons


def test_unknown_category_falls_back_to_other_and_titles_are_required():
    event = validate_event(
        RawEvent.model_construct(**raw_event(title="X", category="party", start_date="2026-10-20")),
        None,
    )
    assert event.category == "other" and event.needs_review
    assert validate_event(RawEvent(**raw_event(title="   ")), None) is None


def test_confidence_is_clamped_and_text_is_cleaned():
    event = ev(start_date="2026-10-20", confidence=7, description="a\x00b\x07c")
    assert event.confidence == 1.0 and event.description == "abc"


def test_event_count_per_announcement_is_capped():
    from calendar_sync.services.validation import validate_extraction

    raw = RawExtraction(
        events=[RawEvent(**raw_event(title=f"E{i}", start_date="2026-10-20")) for i in range(50)],
        no_event_reason=None,
    )
    assert len(validate_extraction(raw, announcement()).events) == 20
