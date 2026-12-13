"""Tests for the streaming send endpoint (text/event-stream).

The plain endpoint (ChatSend) is covered in test_progress.py; these tests make
sure the streamed one keeps the same guarantees: the message is saved once, the
student sees the text as it is written, and a failure is reported without
leaving half an answer in the chat.
"""

import json

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from ai_guidance import progress, views
from ai_guidance.models import Chat, Message

BASE = "/api/ai/"


@pytest.fixture(autouse=True)
def clean():
    progress._steps.clear()
    yield
    progress._steps.clear()


def make_user(name):
    return get_user_model().objects.create_user(
        username=name, password="x12345678", student_id="2026111" + str(abs(hash(name)) % 1000)
    )


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def read_events(response):
    """Turn the response body into [(event, data), ...]."""
    body = b"".join(response.streaming_content).decode()
    events = []
    for frame in body.split("\n\n"):
        if not frame.strip():
            continue
        name = "message"
        data_lines = []
        for line in frame.split("\n"):
            if line.startswith("event:"):
                name = line[len("event:"):].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:"):].strip())
        events.append((name, json.loads("\n".join(data_lines))))
    return events


def send(chat, client, text="registrar ext"):
    return client.post(f"{BASE}chats/{chat.id}/send-stream/", {"text": text}, format="multipart")


@pytest.mark.django_db
def test_the_answer_is_streamed_in_order_and_saved_once(monkeypatch):
    owner = make_user("stream-owner")
    chat = Chat.objects.create(user=owner)

    def fake_stream(c):
        yield "Ext "
        yield "1161"

    monkeypatch.setattr(views, "generate_reply_stream", fake_stream)
    response = send(chat, client_for(owner))

    assert response.status_code == 200
    assert response["Content-Type"] == "text/event-stream"
    assert response["X-Accel-Buffering"] == "no"

    events = read_events(response)
    assert [name for name, _ in events] == ["start", "delta", "delta", "done"]
    assert events[0][1]["user_message"]["text"] == "registrar ext"
    assert [data["text"] for name, data in events if name == "delta"] == ["Ext ", "1161"]
    assert events[-1][1]["reply"]["text"] == "Ext 1161"

    assert Message.objects.filter(chat=chat, role="user").count() == 1
    assert Message.objects.filter(chat=chat, role="model").count() == 1
    assert Message.objects.get(chat=chat, role="model").text == "Ext 1161"


@pytest.mark.django_db
def test_done_carries_the_saved_user_message(monkeypatch):
    """The page appends `user_message` from `done`, so it must be there.

    Without it the chat rendered an undefined message and crashed to a blank
    page right after the answer arrived.
    """
    owner = make_user("stream-done-user")
    chat = Chat.objects.create(user=owner)
    monkeypatch.setattr(views, "generate_reply_stream", lambda c: iter(["ok"]))

    events = read_events(send(chat, client_for(owner), text="where is the library"))
    done = dict(events)["done"]
    assert done["user_message"]["text"] == "where is the library"
    assert done["reply"]["text"] == "ok"


@pytest.mark.django_db
def test_the_first_message_names_the_chat(monkeypatch):
    owner = make_user("stream-title")
    chat = Chat.objects.create(user=owner)
    monkeypatch.setattr(views, "generate_reply_stream", lambda c: iter(["ok"]))

    events = read_events(send(chat, client_for(owner), text="library hours"))
    assert events[0][1]["chat"]["title"] == "library hours"


@pytest.mark.django_db
def test_a_failed_answer_is_reported_and_not_saved(monkeypatch):
    owner = make_user("stream-crash")
    chat = Chat.objects.create(user=owner)

    def broken(c):
        progress.set_step(c, "Checking your calendar...")
        raise RuntimeError("boom")
        yield  # pragma: no cover - keeps this a generator

    monkeypatch.setattr(views, "generate_reply_stream", broken)
    events = read_events(send(chat, client_for(owner)))

    assert [name for name, _ in events] == ["start", "error"]
    assert "could not answer" in events[-1][1]["detail"]
    # the student's own message stays, but no half answer is saved
    assert Message.objects.filter(chat=chat, role="user").count() == 1
    assert not Message.objects.filter(chat=chat, role="model").exists()
    assert progress.get_step(chat.id) is None


@pytest.mark.django_db
def test_text_after_the_failure_keeps_what_was_already_written(monkeypatch):
    """A model that dies mid-answer must not lose the text already sent."""
    owner = make_user("stream-partial")
    chat = Chat.objects.create(user=owner)

    def half(c):
        yield "The office "
        raise RuntimeError("dropped")

    monkeypatch.setattr(views, "generate_reply_stream", half)
    events = read_events(send(chat, client_for(owner)))

    assert [name for name, _ in events] == ["start", "delta", "error"]
    assert events[1][1]["text"] == "The office "


@pytest.mark.django_db
def test_empty_text_is_rejected_before_the_stream_starts(monkeypatch):
    owner = make_user("stream-empty")
    chat = Chat.objects.create(user=owner)
    monkeypatch.setattr(views, "generate_reply_stream", lambda c: iter(["should not run"]))

    response = send(chat, client_for(owner), text="   ")
    assert response.status_code == 400
    assert not Message.objects.filter(chat=chat).exists()


@pytest.mark.django_db
def test_another_students_chat_is_not_reachable():
    owner = make_user("stream-owner2")
    other = make_user("stream-other")
    chat = Chat.objects.create(user=owner)
    assert send(chat, client_for(other)).status_code == 404


@pytest.mark.django_db
def test_streaming_needs_a_login():
    owner = make_user("stream-owner3")
    chat = Chat.objects.create(user=owner)
    response = APIClient().post(
        f"{BASE}chats/{chat.id}/send-stream/", {"text": "hi"}, format="multipart"
    )
    assert response.status_code in (401, 403)
