from types import SimpleNamespace

import pytest
from django.contrib.auth import get_user_model
from google.genai import types
from rest_framework.test import APIClient

from ai_guidance import gemini, progress, views
from ai_guidance import groq_fallback as gf
from ai_guidance.models import Chat, Message

BASE = "/api/ai/"


@pytest.fixture(autouse=True)
def clean():
    progress._steps.clear()
    yield
    progress._steps.clear()


def fake_chat(chat_id=4242):
    return SimpleNamespace(id=chat_id, user=None, pending_action=None)


def make_user(name):
    return get_user_model().objects.create_user(username=name, password="x12345678", student_id="2026000" + str(abs(hash(name)) % 1000))


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def user_content(text):
    return [types.Content(role="user", parts=[types.Part.from_text(text=text)])]


def test_step_is_stored_and_read():
    progress.set_step(fake_chat(), "Checking your calendar...")
    assert progress.get_step(4242) == "Checking your calendar..."


def test_clear_removes_the_step():
    progress.set_step(fake_chat(), "Checking your calendar...")
    progress.clear(4242)
    assert progress.get_step(4242) is None


def test_known_tool_gets_its_label_and_unknown_tool_changes_nothing():
    chat = fake_chat()
    progress.tool_started(chat, "searchPabxDirectory")
    assert progress.get_step(4242) == "Searching the phone directory..."
    progress.tool_started(chat, "some_new_tool")
    assert progress.get_step(4242) == "Searching the phone directory..."


def test_every_declared_tool_has_a_label():
    names = {
        "countCalendarEvents", "create_calendar_event", "openCalendarImport", "searchPabxDirectory",
        "searchLostFound", "searchCommunityPosts", "readCommunityPost", "read_memory", "save_memory",
        "delete_memory",
    }
    assert names <= set(progress.TOOL_LABELS)


def test_writing_label():
    progress.writing(fake_chat())
    assert progress.get_step(4242) == "Writing the answer..."


def test_chat_without_an_id_is_ignored():
    progress.set_step(SimpleNamespace(user=None), "Checking your calendar...")
    assert progress._steps == {}


def test_old_steps_expire(monkeypatch):
    progress.set_step(fake_chat(), "Checking your calendar...")
    real = progress._now()
    monkeypatch.setattr(progress, "_now", lambda: real + progress.STEP_LIFETIME_SECONDS + 1)
    assert progress.get_step(4242) is None
    assert 4242 not in progress._steps


def test_run_and_clear_returns_the_result_and_clears():
    progress.set_step(fake_chat(), "x")
    assert progress.run_and_clear(fake_chat(), lambda chat: "answer") == "answer"
    assert progress.get_step(4242) is None


def test_run_and_clear_clears_even_when_the_function_fails():
    progress.set_step(fake_chat(), "x")

    def boom(chat):
        raise RuntimeError("no")

    with pytest.raises(RuntimeError):
        progress.run_and_clear(fake_chat(), boom)
    assert progress.get_step(4242) is None


@pytest.mark.django_db
def test_progress_endpoint_shows_the_step_to_the_owner_only():
    owner = make_user("prog-owner")
    other = make_user("prog-other")
    chat = Chat.objects.create(user=owner)
    url = f"{BASE}chats/{chat.id}/progress/"
    assert client_for(owner).get(url).data == {"step": None}
    progress.set_step(chat, "Checking your calendar...")
    assert client_for(owner).get(url).data == {"step": "Checking your calendar..."}
    assert client_for(other).get(url).status_code == 404


@pytest.mark.django_db
def test_progress_endpoint_needs_a_login():
    owner = make_user("prog-owner2")
    chat = Chat.objects.create(user=owner)
    assert APIClient().get(f"{BASE}chats/{chat.id}/progress/").status_code in (401, 403)


@pytest.mark.django_db
def test_send_shows_a_step_while_working_and_clears_it_after(monkeypatch):
    owner = make_user("prog-send")
    chat = Chat.objects.create(user=owner)
    client = client_for(owner)
    seen = []

    def fake_reply(c):
        progress.set_step(c, "Searching the phone directory...")
        seen.append(client.get(f"{BASE}chats/{chat.id}/progress/").data["step"])
        return "the answer"

    monkeypatch.setattr(views, "generate_reply", fake_reply)
    resp = client.post(f"{BASE}chats/{chat.id}/send/", {"text": "registrar ext"}, format="multipart")
    assert resp.status_code == 201, resp.data
    assert seen == ["Searching the phone directory..."]
    assert Message.objects.filter(chat=chat, role="model").first().text == "the answer"
    assert progress.get_step(chat.id) is None


@pytest.mark.django_db
def test_send_clears_the_step_when_the_ai_code_crashes(monkeypatch):
    owner = make_user("prog-crash")
    chat = Chat.objects.create(user=owner)

    def fake_reply(c):
        progress.set_step(c, "Checking your calendar...")
        raise RuntimeError("boom")

    monkeypatch.setattr(views, "generate_reply", fake_reply)
    with pytest.raises(RuntimeError):
        client_for(owner).post(f"{BASE}chats/{chat.id}/send/", {"text": "hi"}, format="multipart")
    assert progress.get_step(chat.id) is None


@pytest.mark.django_db
def test_edit_shows_a_step_and_clears_it(monkeypatch):
    owner = make_user("prog-edit")
    chat = Chat.objects.create(user=owner)
    message = Message.objects.create(chat=chat, role="user", text="old")
    client = client_for(owner)
    seen = []

    def fake_reply(c):
        progress.set_step(c, "Searching lost and found...")
        seen.append(client.get(f"{BASE}chats/{chat.id}/progress/").data["step"])
        return "new answer"

    monkeypatch.setattr(views, "generate_reply", fake_reply)
    resp = client.post(f"{BASE}chats/{chat.id}/messages/{message.id}/edit/", {"text": "new"}, format="json")
    assert resp.status_code == 200, resp.data
    assert seen == ["Searching lost and found..."]
    assert progress.get_step(chat.id) is None


def test_gemini_tool_round_sets_the_steps(monkeypatch):
    chat = fake_chat(555)
    steps = []
    call = types.Content(role="model", parts=[types.Part(
        function_call=types.FunctionCall(name="searchPabxDirectory", args={"keyword": "x"}))])
    done = types.Content(role="model", parts=[types.Part.from_text(text="Ext 1")])
    answers = [
        SimpleNamespace(candidates=[SimpleNamespace(content=call)]),
        SimpleNamespace(candidates=[SimpleNamespace(content=done)]),
    ]

    class FakeModels:
        def generate_content(self, model, contents, config):
            steps.append(("before model call", progress.get_step(555)))
            return answers.pop(0)

    def fake_pabx(user, name, args):
        steps.append(("during tool", progress.get_step(555)))
        return {"count": 1}

    monkeypatch.setattr(gemini, "build_contents", lambda c: user_content("hi"))
    monkeypatch.setattr(gemini, "run_pabx_tool", fake_pabx)
    assert gemini.reply_with_model(SimpleNamespace(models=FakeModels()), "m", chat, None) == "Ext 1"
    assert steps == [
        ("before model call", None),
        ("during tool", "Searching the phone directory..."),
        ("before model call", "Writing the answer..."),
    ]


class FakeResp:
    def __init__(self, data):
        self.status_code = 200
        self._data = data
        self.headers = {}
        self.text = ""

    def json(self):
        return self._data


def test_groq_sets_the_steps(monkeypatch):
    chat = fake_chat(556)
    steps = []
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    monkeypatch.setattr(gf, "groq_cooldown_until", 0.0)
    declaration = types.FunctionDeclaration(
        name="searchPabxDirectory", description="d",
        parameters=types.Schema(type=types.Type.OBJECT,
                                properties={"keyword": types.Schema(type=types.Type.STRING)}))
    cfg = types.GenerateContentConfig(tools=[types.Tool(function_declarations=[declaration])])
    monkeypatch.setattr(gemini, "build_config", lambda c: cfg)
    monkeypatch.setattr(gemini, "build_contents", lambda c: user_content("hi"))

    def fake_pabx(user, name, args):
        steps.append(("during tool", progress.get_step(556)))
        return {"count": 1}

    monkeypatch.setattr(gemini, "run_pabx_tool", fake_pabx)
    replies = [
        FakeResp({"choices": [{"message": {"role": "assistant", "content": None, "tool_calls": [{
            "id": "c1", "type": "function",
            "function": {"name": "searchPabxDirectory", "arguments": "{\"keyword\": \"x\"}"}}]}}]}),
        FakeResp({"choices": [{"message": {"role": "assistant", "content": "Ext 1"}}]}),
    ]

    def fake_post(url, headers=None, json=None, timeout=None):
        steps.append(("before http", progress.get_step(556)))
        return replies.pop(0)

    monkeypatch.setattr(gf.httpx, "post", fake_post)
    assert gf.groq_reply(chat) == "Ext 1"
    assert steps == [
        ("before http", "Switching to the backup assistant..."),
        ("during tool", "Searching the phone directory..."),
        ("before http", "Writing the answer..."),
    ]


def test_groq_not_configured_sets_no_step(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    assert gf.groq_reply(fake_chat(557)) == ""
    assert progress.get_step(557) is None
