import copy
import json
import time
from types import SimpleNamespace

import pytest
from google.genai import types

from ai_guidance import gemini
from ai_guidance import groq_fallback as gf


def _decl(name, description, props):
    return types.FunctionDeclaration(
        name=name,
        description=description,
        parameters=types.Schema(type=types.Type.OBJECT, properties=props),
    )


PABX = _decl("searchPabxDirectory", "Search the directory.", {
    "keyword": types.Schema(type=types.Type.STRING, description="word"),
    "skip": types.Schema(type=types.Type.INTEGER),
})
MEMORY = _decl("save_memory", "Save a note.", {"note": types.Schema(type=types.Type.STRING)})
CONFIG = types.GenerateContentConfig(tools=[types.Tool(function_declarations=[PABX, MEMORY])])
CONFIG_NO_MEMORY = types.GenerateContentConfig(tools=[types.Tool(function_declarations=[PABX])])


class FakeResp:
    def __init__(self, status=200, data=None, headers=None, text=""):
        self.status_code = status
        self._data = data or {}
        self.headers = headers or {}
        self.text = text

    def json(self):
        return self._data


def ok(message):
    return FakeResp(200, {"choices": [{"message": message}]})


def text(t):
    return ok({"role": "assistant", "content": t})


def tool(name, args, call_id="call_1"):
    raw = args if isinstance(args, str) else json.dumps(args)
    return ok({"role": "assistant", "content": None, "tool_calls": [
        {"id": call_id, "type": "function", "function": {"name": name, "arguments": raw}}]})


def chat():
    return SimpleNamespace(user=None, pending_action=None)


def user_content(*parts):
    return [types.Content(role="user", parts=list(parts))]


@pytest.fixture(autouse=True)
def groq(monkeypatch):
    """Fake Groq web calls and fake tools: no network, no database."""
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    monkeypatch.delenv("GROQ_MODEL", raising=False)
    monkeypatch.setattr(gf, "groq_cooldown_until", 0.0)
    state = SimpleNamespace(calls=[], queue=[], ran=[], crash=False)

    def fake_post(url, headers=None, json=None, timeout=None):
        state.calls.append({"url": url, "headers": headers, "json": copy.deepcopy(json), "timeout": timeout})
        return state.queue.pop(0)

    def fake_pabx(user, name, args):
        if state.crash:
            raise RuntimeError("tool broke")
        state.ran.append((name, args))
        return {"count": 1}

    monkeypatch.setattr(gf.httpx, "post", fake_post)
    monkeypatch.setattr(gemini, "build_contents", lambda c: user_content(types.Part.from_text(text="hi")))
    monkeypatch.setattr(gemini, "build_config", lambda c: CONFIG)
    monkeypatch.setattr(gemini, "run_pabx_tool", fake_pabx)
    return state


def test_no_key_means_no_call(groq, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    assert gf.groq_reply(chat()) == ""
    assert groq.calls == []


def test_plain_answer_and_request_shape(groq):
    groq.queue.append(text("Hello there"))
    assert gf.groq_reply(chat()) == "Hello there"
    call = groq.calls[0]
    assert call["url"] == gf.GROQ_URL
    assert call["headers"]["Authorization"] == "Bearer test-key"
    assert call["timeout"] == gf.GROQ_TIMEOUT_SECONDS
    body = call["json"]
    assert body["model"] == gf.DEFAULT_MODEL
    assert body["reasoning_effort"] == "low"
    assert body["messages"][0]["role"] == "system"
    assert "{TODAY}" not in body["messages"][0]["content"]
    assert "{MEMORY}" not in body["messages"][0]["content"]
    assert body["messages"][1] == {"role": "user", "content": "hi"}
    assert [t["function"]["name"] for t in body["tools"]] == ["searchPabxDirectory", "save_memory"]
    params = body["tools"][0]["function"]["parameters"]
    assert params["type"] == "object"
    assert params["properties"]["keyword"]["type"] == "string"
    assert params["properties"]["skip"]["type"] == "integer"


def test_custom_model_from_env(groq, monkeypatch):
    monkeypatch.setenv("GROQ_MODEL", "qwen/qwen3.8-27b")
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    body = groq.calls[0]["json"]
    assert body["model"] == "qwen/qwen3.8-27b"
    assert "reasoning_effort" not in body


def test_tool_round_runs_tool_and_sends_result_back(groq):
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "library"}))
    groq.queue.append(text("Ext 123"))
    assert gf.groq_reply(chat()) == "Ext 123"
    assert len(groq.calls) == 2
    assert groq.ran == [("searchPabxDirectory", {"keyword": "library"})]
    messages = groq.calls[1]["json"]["messages"]
    assert messages[-2]["role"] == "assistant"
    assert messages[-2]["tool_calls"][0]["id"] == "call_1"
    assert messages[-1] == {"role": "tool", "tool_call_id": "call_1", "content": '{"count": 1}'}


def test_bad_json_arguments_become_empty(groq):
    groq.queue.append(tool("searchPabxDirectory", "not json"))
    groq.queue.append(text("done"))
    assert gf.groq_reply(chat()) == "done"
    assert groq.ran == [("searchPabxDirectory", {})]


def test_none_arguments_are_dropped(groq):
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "x", "skip": None}))
    groq.queue.append(text("done"))
    gf.groq_reply(chat())
    assert groq.ran == [("searchPabxDirectory", {"keyword": "x"})]


def test_undeclared_tool_is_refused(groq):
    groq.queue.append(tool("delete_everything", {}))
    groq.queue.append(text("done"))
    assert gf.groq_reply(chat()) == "done"
    assert groq.ran == []
    last = groq.calls[1]["json"]["messages"][-1]
    assert "error" in json.loads(last["content"])


def test_tool_crash_is_reported_to_the_model(groq):
    groq.crash = True
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "x"}))
    groq.queue.append(text("sorry"))
    assert gf.groq_reply(chat()) == "sorry"
    last = groq.calls[1]["json"]["messages"][-1]
    assert "error" in json.loads(last["content"])


def test_too_many_tool_rounds_gives_empty_reply(groq):
    for i in range(gf.GROQ_MAX_TOOL_ROUNDS + 1):
        groq.queue.append(tool("searchPabxDirectory", {"keyword": "x"}, "c%d" % i))
    assert gf.groq_reply(chat()) == ""
    assert len(groq.calls) == gf.GROQ_MAX_TOOL_ROUNDS + 1
    assert gf.groq_cooldown_until == 0.0


def test_429_sets_cooldown_from_retry_after(groq):
    groq.queue.append(FakeResp(429, {}, {"retry-after": "7"}, "limit"))
    assert gf.groq_reply(chat()) == ""
    wait = gf.groq_cooldown_until - time.monotonic()
    assert 0 < wait <= 7


def test_cooldown_blocks_next_call(groq):
    groq.queue.append(FakeResp(429, {}, {"retry-after": "30"}, "limit"))
    gf.groq_reply(chat())
    assert gf.groq_reply(chat()) == ""
    assert len(groq.calls) == 1


def test_other_error_waits_30_seconds(groq):
    groq.queue.append(FakeResp(500, {}, {}, "boom"))
    assert gf.groq_reply(chat()) == ""
    wait = gf.groq_cooldown_until - time.monotonic()
    assert 0 < wait <= gf.COOLDOWN_OTHER_SECONDS


def test_expired_cooldown_allows_a_call(groq):
    gf.groq_cooldown_until = time.monotonic() - 1
    groq.queue.append(text("back again"))
    assert gf.groq_reply(chat()) == "back again"


def test_memory_line_when_memory_tools_are_present(groq):
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    system = groq.calls[0]["json"]["messages"][0]["content"]
    assert "save_memory" in system
    assert gemini.MEMORY_OFF_NOTE not in system


def test_memory_off_note_when_no_memory_tools(groq, monkeypatch):
    monkeypatch.setattr(gemini, "build_config", lambda c: CONFIG_NO_MEMORY)
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    system = groq.calls[0]["json"]["messages"][0]["content"]
    assert gemini.MEMORY_OFF_NOTE in system
    assert "save_memory" not in system


def test_attached_file_becomes_a_note(groq, monkeypatch):
    monkeypatch.setattr(gemini, "build_contents", lambda c: user_content(
        types.Part.from_text(text="add these"),
        types.Part.from_bytes(data=b"x", mime_type="application/pdf")))
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    content = groq.calls[0]["json"]["messages"][1]["content"]
    assert "add these" in content
    assert "attached 1 file" in content


def test_pending_action_is_reset(groq):
    c = chat()
    c.pending_action = "old"
    groq.queue.append(text("ok"))
    gf.groq_reply(c)
    assert c.pending_action is None


def test_types_are_lowercased_but_property_names_are_kept():
    node = {"type": types.Type.OBJECT, "properties": {"type": {"type": "STRING"}}}
    assert gf._lower_types(node) == {"type": "object", "properties": {"type": {"type": "string"}}}


def _gemini_setup(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    gemini.model_cooldown_until.clear()
    monkeypatch.setattr(gemini.genai, "Client", lambda **k: object())
    monkeypatch.setattr(gemini, "build_config", lambda c: None)


def test_generate_reply_uses_groq_when_gemini_fails(groq, monkeypatch):
    _gemini_setup(monkeypatch)

    def boom(*a, **k):
        raise Exception("429 quota")

    monkeypatch.setattr(gemini, "reply_with_model", boom)
    monkeypatch.setattr(gf, "groq_reply", lambda c: "from groq")
    try:
        assert gemini.generate_reply(None) == "from groq"
    finally:
        gemini.model_cooldown_until.clear()


def test_generate_reply_busy_when_groq_is_empty_too(groq, monkeypatch):
    _gemini_setup(monkeypatch)

    def boom(*a, **k):
        raise Exception("429 quota")

    monkeypatch.setattr(gemini, "reply_with_model", boom)
    monkeypatch.setattr(gf, "groq_reply", lambda c: "")
    try:
        assert gemini.generate_reply(None) == gemini.BUSY_MESSAGE
    finally:
        gemini.model_cooldown_until.clear()


def test_gemini_answer_never_calls_groq(groq, monkeypatch):
    _gemini_setup(monkeypatch)
    monkeypatch.setattr(gemini, "reply_with_model", lambda *a, **k: "gemini answer")

    def must_not_run(c):
        raise AssertionError("groq must not be called")

    monkeypatch.setattr(gf, "groq_reply", must_not_run)
    try:
        assert gemini.generate_reply(None) == "gemini answer"
    finally:
        gemini.model_cooldown_until.clear()


def test_odd_characters_are_cleaned(groq):
    groq.queue.append(text("Ext\u202f1161 on 2026\u201112\u201110\u00a0ok"))
    assert gf.groq_reply(chat()) == "Ext 1161 on 2026-12-10 ok"


def test_validation_error_is_retried_once(groq):
    groq.queue.append(FakeResp(400, {}, {}, '{"error":{"message":"Tool call validation failed: skip got null"}}'))
    groq.queue.append(text("fixed"))
    assert gf.groq_reply(chat()) == "fixed"
    assert len(groq.calls) == 2
    assert groq.calls[1]["json"]["messages"][-1]["content"] == gf.TOOL_RETRY_NOTE
    assert groq.calls[0]["json"]["messages"][-1]["content"] != gf.TOOL_RETRY_NOTE
    assert time.monotonic() >= gf.groq_cooldown_until


def test_second_validation_error_gives_empty_without_cooldown(groq):
    bad = '{"error":{"message":"Tool call validation failed"}}'
    groq.queue.append(FakeResp(400, {}, {}, bad))
    groq.queue.append(FakeResp(400, {}, {}, bad))
    assert gf.groq_reply(chat()) == ""
    assert len(groq.calls) == 2
    assert time.monotonic() >= gf.groq_cooldown_until


def test_other_400_is_not_retried(groq):
    groq.queue.append(FakeResp(400, {}, {}, '{"error":{"message":"model not found"}}'))
    assert gf.groq_reply(chat()) == ""
    assert len(groq.calls) == 1
    assert time.monotonic() >= gf.groq_cooldown_until


def test_prompt_has_the_new_rules(groq):
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    system = groq.calls[0]["json"]["messages"][0]["content"]
    assert "never send null" in system
    assert "NEVER set item_type" in system
    assert "including the year" in system


def test_prompt_says_not_to_guess_filters(groq):
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    system = groq.calls[0]["json"]["messages"][0]["content"]
    assert "only when the student names it" in system
    assert "never guess one" in system


def test_unnamed_filters_are_removed():
    args, removed = gf.drop_guessed_filters({"category": "general", "keyword": "bus"}, "any posts about the bus?")
    assert args == {"keyword": "bus"}
    assert removed == ["category"]


def test_named_filters_are_kept():
    cases = (
        ("exam", "show my exams"),
        ("deadline", "any deadlines this week"),
        ("announcements", "any announcements?"),
        ("Academic", "academic offices please"),
    )
    for value, said in cases:
        args, removed = gf.drop_guessed_filters({"category": value}, said)
        assert args == {"category": value}
        assert removed == []


def test_multi_word_filter_needs_all_words():
    assert gf.drop_guessed_filters({"category": "club_event"}, "do i have events this week?")[1] == ["category"]
    assert gf.drop_guessed_filters({"category": "club_event"}, "any club events?")[1] == []


def test_item_type_needs_only_or_a_phrase():
    assert gf.drop_guessed_filters({"item_type": "lost"}, "i lost my blue bottle")[1] == ["item_type"]
    assert gf.drop_guessed_filters({"item_type": "lost"}, "show only lost things")[1] == []
    assert gf.drop_guessed_filters({"item_type": "found"}, "any found reports?")[1] == []
    assert gf.drop_guessed_filters({"item_type": "found"}, "any found bottles?")[1] == ["item_type"]


def test_plural_and_singular_match():
    assert gf.drop_guessed_filters({"category": "books"}, "did anyone find a book?")[1] == []
    assert gf.drop_guessed_filters({"category": "keys"}, "i lost my key")[1] == []


def test_guard_runs_before_the_tool(groq):
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "library", "category": "Academic"}))
    groq.queue.append(text("done"))
    assert gf.groq_reply(chat()) == "done"
    assert groq.ran == [("searchPabxDirectory", {"keyword": "library"})]


def test_guard_keeps_a_named_filter(groq, monkeypatch):
    monkeypatch.setattr(gemini, "build_contents", lambda c: user_content(
        types.Part.from_text(text="academic offices about the library")))
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "library", "category": "Academic"}))
    groq.queue.append(text("done"))
    assert gf.groq_reply(chat()) == "done"
    assert groq.ran == [("searchPabxDirectory", {"keyword": "library", "category": "Academic"})]


def test_guard_reads_the_whole_chat(groq, monkeypatch):
    monkeypatch.setattr(gemini, "build_contents", lambda c: [
        types.Content(role="user", parts=[types.Part.from_text(text="academic offices please")]),
        types.Content(role="model", parts=[types.Part.from_text(text="Here they are")]),
        types.Content(role="user", parts=[types.Part.from_text(text="more")]),
    ])
    groq.queue.append(tool("searchPabxDirectory", {"keyword": "x", "category": "Academic", "skip": 10}))
    groq.queue.append(text("done"))
    assert gf.groq_reply(chat()) == "done"
    assert groq.ran == [("searchPabxDirectory", {"keyword": "x", "category": "Academic", "skip": 10})]


def test_prompt_tells_a_finder_to_hand_the_item_in(groq):
    groq.queue.append(text("ok"))
    gf.groq_reply(chat())
    system = groq.calls[0]["json"]["messages"][0]["content"]
    assert "they are the finder" in system
    assert "hand the item to Campus Security" in system
    assert "never tell them to claim it" in system
