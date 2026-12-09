from types import SimpleNamespace

import pytest

from ai_guidance import gemini

MODELS = list(gemini.MODELS)


@pytest.fixture(autouse=True)
def fg(monkeypatch):
    """Fake models: no Gemini call, no database."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    gemini.model_cooldown_until.clear()
    tried = []
    behaviour = {}

    def fake_reply(client, model, chat, config):
        tried.append(model)
        b = behaviour.get(model, "ok")
        if b == "ok":
            return "answer from " + model
        if b == "empty":
            return ""
        raise Exception(b)

    monkeypatch.setattr(gemini, "reply_with_model", fake_reply)
    monkeypatch.setattr(gemini, "build_config", lambda chat: None)
    yield SimpleNamespace(tried=tried, behaviour=behaviour)
    gemini.model_cooldown_until.clear()


def test_next_model_answers_after_429(fg):
    fg.behaviour[MODELS[0]] = "429 RESOURCE_EXHAUSTED quota"
    assert gemini.generate_reply(None) == "answer from " + MODELS[1]
    assert fg.tried == [MODELS[0], MODELS[1]]


def test_model_with_429_is_skipped_next_time(fg):
    fg.behaviour[MODELS[0]] = "429 RESOURCE_EXHAUSTED quota"
    gemini.generate_reply(None)
    fg.tried.clear()
    gemini.generate_reply(None)
    assert fg.tried == [MODELS[1]]


def test_cooldown_lengths():
    assert gemini.cooldown_for(Exception("429 quota")) == gemini.COOLDOWN_QUOTA_SECONDS
    assert gemini.cooldown_for(Exception("RESOURCE_EXHAUSTED")) == gemini.COOLDOWN_QUOTA_SECONDS
    assert gemini.cooldown_for(Exception("timed out")) == gemini.COOLDOWN_OTHER_SECONDS
    assert gemini.COOLDOWN_QUOTA_SECONDS > gemini.COOLDOWN_OTHER_SECONDS


def test_other_error_skip_time_is_set(fg):
    import time
    fg.behaviour[MODELS[0]] = "timed out"
    gemini.generate_reply(None)
    wait = gemini.model_cooldown_until[MODELS[0]] - time.monotonic()
    assert 0 < wait <= gemini.COOLDOWN_OTHER_SECONDS


def test_all_models_fail_gives_busy_message(fg):
    for m in MODELS:
        fg.behaviour[m] = "429 quota"
    assert gemini.generate_reply(None) == gemini.BUSY_MESSAGE
    assert fg.tried == MODELS


def test_when_all_are_skipped_all_are_tried_again(fg):
    for m in MODELS:
        fg.behaviour[m] = "429 quota"
    gemini.generate_reply(None)
    fg.tried.clear()
    fg.behaviour.clear()
    assert gemini.generate_reply(None) == "answer from " + MODELS[0]


def test_empty_reply_moves_on_without_skipping(fg):
    fg.behaviour[MODELS[0]] = "empty"
    assert gemini.generate_reply(None) == "answer from " + MODELS[1]
    assert MODELS[0] not in gemini.model_cooldown_until


def test_expired_skip_is_tried_again(fg):
    import time
    gemini.model_cooldown_until[MODELS[0]] = time.monotonic() - 1
    assert gemini.generate_reply(None) == "answer from " + MODELS[0]


def test_timeout_is_passed_to_the_client(monkeypatch):
    seen = {}

    def fake_client(**kwargs):
        seen.update(kwargs)
        return object()

    monkeypatch.setattr(gemini.genai, "Client", fake_client)
    monkeypatch.setattr(gemini, "reply_with_model", lambda *a, **k: "ok")
    monkeypatch.setattr(gemini, "build_config", lambda chat: None)
    gemini.generate_reply(None)
    assert seen["http_options"].timeout == gemini.REQUEST_TIMEOUT_SECONDS * 1000
