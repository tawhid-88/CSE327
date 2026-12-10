"""Pasted text can be saved from a reviewed list, without asking the AI again."""
import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient

from calendar_sync import views as calendar_views
from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services import extraction

IMPORT = "/api/calendar/announcements/import/"


def make_client(username="rt-user", staff=False):
    user = get_user_model().objects.create_user(username=username, password="x12345678", is_staff=staff)
    client = APIClient()
    client.force_authenticate(user)
    return user, client


def body(**extra):
    data = {
        "subject": "Report deadline",
        "sender_email": "dept@x.example",
        "body": "Submit by 20 Oct 5pm.",
        "received_at": "2026-10-13T10:00",
        "visibility": "private",
    }
    data.update(extra)
    return data


def reviewed(events=None, **extra):
    if events is None:
        events = [{"title": "Report deadline", "category": "deadline", "start_date": "2026-10-20", "start_time": "17:00"}]
    return body(confirmed=True, extracted_events=events, **extra)


@pytest.fixture(autouse=True)
def no_ai(monkeypatch):
    """The AI must never run in these tests, unless a test replaces this on purpose."""
    cache.clear()
    assert calendar_views.extraction is extraction  # the patch below must reach the view
    calls = []

    def boom():
        calls.append("called")
        raise AssertionError("the AI must not be asked when a reviewed list is sent")

    monkeypatch.setattr(extraction, "get_extractor", boom)
    return calls


@pytest.mark.django_db
def test_reviewed_text_is_saved_without_asking_the_ai(no_ai):
    user, client = make_client()
    resp = client.post(IMPORT, reviewed(), format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["imported"] == 1
    assert no_ai == []
    event = CalendarEvent.objects.get(owner=user)
    assert event.title == "Report deadline"
    assert event.category == "deadline"
    assert event.status == CalendarEvent.Status.CONFIRMED
    assert Announcement.objects.get(owner=user).source_type == "pasted"


@pytest.mark.django_db
def test_same_text_again_is_a_duplicate_and_does_not_ask_the_ai(no_ai):
    user, client = make_client()
    assert client.post(IMPORT, reviewed(), format="json").status_code == 201
    again = client.post(IMPORT, reviewed(), format="json")
    assert again.status_code == 200
    assert again.data["status"] == "duplicate"
    assert CalendarEvent.objects.filter(owner=user).count() == 1
    assert no_ai == []


@pytest.mark.django_db
def test_reviewed_text_is_cleaned():
    user, client = make_client()
    events = [{
        "title": "Clean\x00 title\x07",
        "start_date": "2026-12-20",
        "description": "Desc\x00ription",
        "location": "Room\x07 5",
    }]
    resp = client.post(IMPORT, reviewed(events), format="json")
    assert resp.status_code == 201, resp.data
    event = CalendarEvent.objects.get(owner=user)
    assert event.title == "Clean title"
    assert event.description == "Description"
    assert event.location == "Room 5"


@pytest.mark.django_db
@pytest.mark.parametrize("events", [
    [{"title": "", "start_date": "2026-10-20"}],
    [{"title": "No date"}],
    [],
])
def test_bad_reviewed_events_are_refused_and_nothing_is_saved(events):
    user, client = make_client()
    resp = client.post(IMPORT, reviewed(events), format="json")
    assert resp.status_code == 400
    assert CalendarEvent.objects.filter(owner=user).count() == 0
    assert Announcement.objects.filter(owner=user).count() == 0


@pytest.mark.django_db
def test_normal_user_cannot_save_reviewed_text_as_university():
    user, client = make_client()
    resp = client.post(IMPORT, reviewed(visibility="university"), format="json")
    assert resp.status_code == 403
    assert CalendarEvent.objects.filter(owner=user).count() == 0


@pytest.mark.django_db
def test_staff_can_save_reviewed_text_as_university_event():
    user, client = make_client("rt-staff", staff=True)
    resp = client.post(IMPORT, reviewed(visibility="university"), format="json")
    assert resp.status_code == 201, resp.data
    assert CalendarEvent.objects.get(owner=user).visibility == CalendarEvent.Visibility.UNIVERSITY


@pytest.mark.django_db
@pytest.mark.parametrize("payload", [body(), body(confirmed=True)])
def test_without_a_reviewed_list_the_old_path_still_asks_the_ai(monkeypatch, payload):
    calls = []

    class Asked(Exception):
        pass

    class FakeExtractor:
        def extract(self, data):
            calls.append(data.body)
            raise Asked()

    monkeypatch.setattr(extraction, "get_extractor", lambda: FakeExtractor())
    user, client = make_client()
    with pytest.raises(Asked):
        client.post(IMPORT, payload, format="json")
    assert calls == ["Submit by 20 Oct 5pm."]
