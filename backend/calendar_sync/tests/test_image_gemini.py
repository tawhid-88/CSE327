import json
from types import SimpleNamespace

import pytest

from calendar_sync.services import extraction, image_gemini
from calendar_sync.services.extraction import ExtractionError, ImageAwareExtractor
from calendar_sync.services.image_gemini import ImageGeminiError, extract_image_events
from calendar_sync.services.types import AnnouncementInput
from calendar_sync.services.validation import MAX_EVENTS_PER_ANNOUNCEMENT


def _data():
    return AnnouncementInput(body="", source_type="image_upload", image_bytes=b"x",
                             image_mime_type="image/png", image_pages=[b"x"])


class FakeModels:
    def __init__(self, answers):
        self.answers = list(answers)
        self.models_called = []

    def generate_content(self, model, contents, config):
        self.models_called.append(model)
        a = self.answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return SimpleNamespace(text=json.dumps({"events": a}))


class FakeClient:
    def __init__(self, answers):
        self.models = FakeModels(answers)


def _row(**kw):
    base = {"title": "Final Exam: BEGINS", "category": "exam", "start_date": "2026-12-22",
            "printed_date": "22-Dec-26", "printed_day": "Tuesday", "year_printed": True, "unsure": False}
    base.update(kw)
    return base


def test_rows_become_validated_events():
    out = extract_image_events(_data(), FakeClient([[_row(), _row(title="Holiday", category="bogus", start_date="2026-12-16", printed_day="Wednesday")]]))
    assert [(e.title, e.category) for e in out.events] == [("Final Exam: BEGINS", "exam"), ("Holiday", "other")]
    assert all(e.all_day and e.start_at is not None and not e.needs_review for e in out.events)


def test_unsure_and_guessed_year_are_flagged_for_review():
    out = extract_image_events(_data(), FakeClient([[_row(unsure=True, unsure_reason="blurry"), _row(title="B", year_printed=False)]]))
    assert out.events[0].needs_review and "low_confidence" in out.events[0].review_reasons
    assert out.events[1].needs_review and "ambiguous_date" in out.events[1].review_reasons


def test_wrong_printed_weekday_is_flagged():
    out = extract_image_events(_data(), FakeClient([[_row(printed_day="Friday")]]))  # 2026-12-22 is a Tuesday
    assert "ambiguous_date" in out.events[0].review_reasons


def test_next_model_is_tried_when_one_fails():
    client = FakeClient([RuntimeError("quota"), [_row()]])
    out = extract_image_events(_data(), client)
    assert len(out.events) == 1
    assert client.models.models_called == image_gemini.IMAGE_MODELS[:2]


def test_all_models_failing_gives_busy_error():
    client = FakeClient([RuntimeError("x")] * len(image_gemini.IMAGE_MODELS))
    with pytest.raises(ImageGeminiError) as exc:
        extract_image_events(_data(), client)
    assert exc.value.code == "rate_limited"


def test_too_many_rows_is_refused():
    with pytest.raises(ImageGeminiError) as exc:
        extract_image_events(_data(), FakeClient([[_row()] * (MAX_EVENTS_PER_ANNOUNCEMENT + 1)]))
    assert exc.value.code == "too_many_events"


def test_picture_goes_to_gemini_not_ollama_when_a_key_is_set(settings, monkeypatch):
    settings.GEMINI_API_KEY = "test-key"
    monkeypatch.setattr(image_gemini.genai, "Client", lambda **kw: FakeClient([[_row()]]))
    def boom(data):
        raise AssertionError("Ollama must not be called")
    monkeypatch.setattr(extraction, "extract_poster_event", boom)
    out = ImageAwareExtractor(None).extract(_data())
    assert len(out.events) == 1
    # and a Gemini failure is shown as a normal ExtractionError
    monkeypatch.setattr(image_gemini.genai, "Client", lambda **kw: FakeClient([RuntimeError("x")] * 4))
    with pytest.raises(ExtractionError) as exc:
        ImageAwareExtractor(None).extract(_data())
    assert exc.value.code == "rate_limited"
