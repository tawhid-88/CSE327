"""Backup models for the pasted-text reader and the picture reader, and the shared skip list."""
import time
from types import SimpleNamespace

import pytest
from google.genai import errors

from ai_guidance import model_health
from calendar_sync.services import extraction, image_gemini
from calendar_sync.services.extraction import ExtractionError, GeminiExtractor
from calendar_sync.services.types import AnnouncementInput


class FakeAPIError(errors.APIError):
    def __init__(self, code, text):
        Exception.__init__(self, text)
        self.code = code
        self.text = text
        self.message = text
        self.status = ""
        self.details = text

    def __str__(self):
        return self.text


class FakeModels:
    def __init__(self, script):
        self.script = list(script)
        self.called = []

    def generate_content(self, model, contents, config):
        self.called.append(model)
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return SimpleNamespace(text=step)


class FakeClient:
    def __init__(self, script):
        self.models = FakeModels(script)


@pytest.fixture(autouse=True)
def fake_validation(monkeypatch):
    """The answer check is not what these tests are about, so it is faked."""
    monkeypatch.setattr(extraction.RawExtraction, "model_validate_json", staticmethod(lambda text: "RAW"))
    monkeypatch.setattr(extraction, "validate_extraction", lambda raw, data: ("outcome", raw))


def announcement():
    return AnnouncementInput(body="Exam on 20 Dec", subject="Exam", sender_name="", sender_email="d@x.example",
                             received_at=None, source_type="pasted")


def make(script, *backups):
    client = FakeClient(script)
    return GeminiExtractor("key", "m1", client=client, fallback_models=list(backups)), client


def test_backup_model_answers_when_the_first_fails():
    extractor, client = make([FakeAPIError(503, "overloaded"), "{}"], "m2")
    assert extractor.extract(announcement()) == ("outcome", "RAW")
    assert client.models.called == ["m1", "m2"]
    assert "m1" in model_health.cooldown_until


def test_failed_model_is_skipped_by_the_next_request():
    extractor, client = make([FakeAPIError(503, "overloaded"), "{}", "{}"], "m2")
    extractor.extract(announcement())
    extractor.extract(announcement())
    assert client.models.called == ["m1", "m2", "m2"]


def test_all_models_failing_raises_the_last_error():
    extractor, client = make([FakeAPIError(429, "quota exceeded"), FakeAPIError(500, "broken")], "m2")
    with pytest.raises(ExtractionError) as info:
        extractor.extract(announcement())
    assert info.value.code == "service_error"
    assert client.models.called == ["m1", "m2"]


def test_single_model_keeps_the_old_error_codes():
    cases = [
        (FakeAPIError(404, "not found"), "service_error"),
        (FakeAPIError(429, "quota exceeded"), "quota_exhausted"),
        (FakeAPIError(429, "slow down"), "rate_limited"),
        (FakeAPIError(504, "late"), "timeout"),
    ]
    for error, code in cases:
        model_health.cooldown_until.clear()
        extractor, client = make([error])
        with pytest.raises(ExtractionError) as info:
            extractor.extract(announcement())
        assert info.value.code == code


def test_bad_request_does_not_pause_a_model():
    extractor, client = make([FakeAPIError(400, "bad request")])
    with pytest.raises(ExtractionError):
        extractor.extract(announcement())
    assert "m1" not in model_health.cooldown_until


def test_no_new_backup_is_started_after_the_total_time():
    extractor, client = make([FakeAPIError(503, "overloaded"), "{}"], "m2")
    extractor.total_seconds = -1
    with pytest.raises(ExtractionError):
        extractor.extract(announcement())
    assert client.models.called == ["m1"]


def test_a_model_that_is_waiting_is_skipped():
    model_health.cooldown_until["m1"] = time.monotonic() + 100
    extractor, client = make(["{}"], "m2")
    extractor.extract(announcement())
    assert client.models.called == ["m2"]


def test_get_extractor_passes_the_backup_models(settings):
    settings.GEMINI_API_KEY = "k"
    settings.GEMINI_MODEL = "m0"
    result = extraction.get_extractor()
    assert result.structured_extractor.models == ["m0"] + [m for m in image_gemini.IMAGE_MODELS if m != "m0"]


def image_data():
    return SimpleNamespace(image_bytes=b"x", image_mime_type="image/png")


def test_picture_reading_skips_a_model_that_just_failed():
    model_health.mark_failed(image_gemini.IMAGE_MODELS[0], Exception("429 quota"))
    client = FakeClient(['{"events": []}'])
    assert image_gemini._read_rows(image_data(), client) == []
    assert client.models.called == [image_gemini.IMAGE_MODELS[1]]


def test_picture_reading_marks_a_failing_model():
    client = FakeClient([RuntimeError("boom"), '{"events": []}'])
    assert image_gemini._read_rows(image_data(), client) == []
    assert client.models.called == image_gemini.IMAGE_MODELS[:2]
    assert image_gemini.IMAGE_MODELS[0] in model_health.cooldown_until


def test_no_backup_is_started_when_it_could_not_finish_in_time():
    extractor, client = make([FakeAPIError(503, "overloaded"), "{}"], "m2")
    extractor.timeout_seconds = extractor.total_seconds + 1  # a second call could run past the whole budget
    with pytest.raises(ExtractionError):
        extractor.extract(announcement())
    assert client.models.called == ["m1"]


def test_backup_still_starts_after_a_fast_failure_with_a_long_call_limit():
    extractor, client = make([FakeAPIError(404, "not found"), "{}"], "m2")
    extractor.timeout_seconds = 90  # the limit in the project's .env
    assert extractor.extract(announcement()) == ("outcome", "RAW")
    assert client.models.called == ["m1", "m2"]
