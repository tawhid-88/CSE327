import time

from ai_guidance import calendar_import, gemini, model_health


class CodeError(Exception):
    def __init__(self, code, text=""):
        super().__init__(text)
        self.code = code


class FakeModels:
    def __init__(self, script):
        self.script = list(script)
        self.called = []

    def generate_content(self, model, contents, config):
        self.called.append(model)
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return type("Response", (), {"text": step})()


class FakeClient:
    def __init__(self, script):
        self.models = FakeModels(script)


def patch_import(monkeypatch, script):
    client = FakeClient(script)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(calendar_import.genai, "Client", lambda **kw: client)
    return client


def test_cooldown_by_kind_of_error():
    assert model_health.cooldown_for(Exception("429 quota")) == model_health.COOLDOWN_QUOTA_SECONDS
    assert model_health.cooldown_for(CodeError(429, "slow")) == model_health.COOLDOWN_QUOTA_SECONDS
    assert model_health.cooldown_for(CodeError(404, "not found")) == model_health.COOLDOWN_NOT_FOUND_SECONDS
    assert model_health.cooldown_for(CodeError(400, "bad request")) == 0
    assert model_health.cooldown_for(Exception("timed out")) == model_health.COOLDOWN_OTHER_SECONDS
    assert model_health.cooldown_for(CodeError(503, "overloaded")) == model_health.COOLDOWN_OTHER_SECONDS


def test_mark_failed_sets_the_wait_and_ignores_bad_requests():
    assert model_health.mark_failed("m", CodeError(503)) == model_health.COOLDOWN_OTHER_SECONDS
    wait = model_health.cooldown_until["m"] - time.monotonic()
    assert 0 < wait <= model_health.COOLDOWN_OTHER_SECONDS
    model_health.cooldown_until.clear()
    assert model_health.mark_failed("m", CodeError(400)) == 0
    assert "m" not in model_health.cooldown_until


def test_order_skips_cooling_models_and_keeps_the_order():
    model_health.cooldown_until["b"] = time.monotonic() + 100
    assert model_health.order(["a", "b", "c"]) == ["a", "c"]


def test_order_returns_all_models_when_all_are_cooling():
    for name in ("a", "b"):
        model_health.cooldown_until[name] = time.monotonic() + 100
    assert model_health.order(["a", "b"]) == ["a", "b"]


def test_a_model_is_tried_again_after_its_time():
    model_health.cooldown_until["a"] = time.monotonic() - 1
    assert model_health.order(["a", "b"]) == ["a", "b"]


def test_chat_and_import_share_one_list():
    assert gemini.model_cooldown_until is model_health.cooldown_until
    model_health.mark_failed(gemini.MODELS[0], Exception("429 quota"))
    assert gemini.models_to_try() == gemini.MODELS[1:]


def test_calendar_import_skips_a_model_that_just_failed(monkeypatch):
    client = patch_import(monkeypatch, ['{"events": []}'])
    model_health.mark_failed(gemini.MODELS[0], Exception("429 quota"))
    assert calendar_import.calendarImportRead(b"Exam on 20 Dec", "text/plain") == []
    assert client.models.called == [gemini.MODELS[1]]


def test_calendar_import_marks_a_failing_model(monkeypatch):
    client = patch_import(monkeypatch, [Exception("429 quota"), '{"events": []}'])
    assert calendar_import.calendarImportRead(b"Exam on 20 Dec", "text/plain") == []
    assert client.models.called == gemini.MODELS[:2]
    assert gemini.MODELS[0] in model_health.cooldown_until


def test_calendar_import_bad_request_does_not_pause_a_model(monkeypatch):
    client = patch_import(monkeypatch, [CodeError(400), CodeError(400), '{"events": []}'])
    assert calendar_import.calendarImportRead(b"Exam on 20 Dec", "text/plain") == []
    assert client.models.called == [gemini.MODELS[0], gemini.MODELS[0], gemini.MODELS[1]]
    assert gemini.MODELS[0] not in model_health.cooldown_until


def test_record_keeps_a_weighted_average():
    model_health.record("m", 10)
    assert model_health.average_seconds("m") == 10
    model_health.record("m", 20)
    expected = model_health._LATENCY_WEIGHT * 20 + (1 - model_health._LATENCY_WEIGHT) * 10
    assert abs(model_health.average_seconds("m") - expected) < 1e-9


def test_record_ignores_values_that_are_not_seconds():
    model_health.record("m", "not a number")
    model_health.record("m", None)
    assert model_health.average_seconds("m") is None


def test_order_puts_the_fastest_model_first():
    model_health.record("slow", 8)
    model_health.record("quick", 1)
    assert model_health.order(["slow", "quick"]) == ["quick", "slow"]


def test_an_unmeasured_model_is_treated_as_average():
    model_health.record("fast", 1)
    model_health.record("slow", 9)
    # the average is 5, so the new model sits between the two
    assert model_health.order(["slow", "new", "fast"]) == ["fast", "new", "slow"]


def test_a_cooling_model_is_skipped_even_if_it_is_the_fastest():
    model_health.record("fast", 1)
    model_health.record("slow", 9)
    model_health.cooldown_until["fast"] = time.monotonic() + 100
    assert model_health.order(["fast", "slow"]) == ["slow"]


def test_generate_reply_remembers_how_long_a_model_took(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini.genai, "Client", lambda **kw: object())
    monkeypatch.setattr(gemini, "build_config", lambda chat: None)
    monkeypatch.setattr(gemini, "reply_with_model", lambda *a: "hello")
    assert gemini.generate_reply(type("Chat", (), {})()) == "hello"
    assert model_health.average_seconds(gemini.MODELS[0]) is not None
