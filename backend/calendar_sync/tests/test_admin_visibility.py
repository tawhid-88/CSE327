import pytest
from datetime import date
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services.dates import combine_local

User = get_user_model()
EVENTS = "/api/calendar/events/"


def _client(user):
    c = APIClient()
    c.force_authenticate(user)
    return c


def _mk(username, staff=False):
    return User.objects.create_user(username=username, password="x12345678", is_staff=staff)


def _uni_event(owner, status, key, announcement=None):
    return CalendarEvent.objects.create(
        owner=owner, visibility="university", title="Uni event", category="other",
        start_at=combine_local(date(2026, 12, 20), None), all_day=True,
        status=status, dedup_key=key, announcement=announcement,
    )


@pytest.mark.django_db
def test_admin_sees_other_admins_pending_university_event():
    a1, a2 = _mk("aig-vis-a1", True), _mk("aig-vis-a2", True)
    ev = _uni_event(a1, CalendarEvent.Status.PENDING_REVIEW, "vk1")
    assert _client(a2).get(f"{EVENTS}{ev.id}/").status_code == 200
    listing = _client(a2).get(EVENTS + "?start=2026-12-01&end=2026-12-31").data
    assert ev.id in [e["id"] for e in listing["results"]]
    assert _client(a2).post(f"{EVENTS}{ev.id}/confirm/").status_code == 200


@pytest.mark.django_db
def test_student_cannot_see_pending_university_event():
    a1, st = _mk("aig-vis-a3", True), _mk("aig-vis-s1")
    ev = _uni_event(a1, CalendarEvent.Status.PENDING_REVIEW, "vk2")
    assert _client(st).get(f"{EVENTS}{ev.id}/").status_code == 404


@pytest.mark.django_db
def test_sender_email_hidden_from_non_owner_but_name_stays():
    a1, st = _mk("aig-vis-a4", True), _mk("aig-vis-s2")
    ann = Announcement.objects.create(
        owner=a1, source_type="pasted", content_fingerprint="fp-aig-vis", sender_name="Registrar Office",
        sender_email="private@example.com", subject="Add/drop",
    )
    ev = _uni_event(a1, CalendarEvent.Status.CONFIRMED, "vk3", ann)
    student_view = _client(st).get(f"{EVENTS}{ev.id}/").data["source"]
    assert student_view["sender_email"] == ""
    assert student_view["sender_name"] == "Registrar Office"
    owner_view = _client(a1).get(f"{EVENTS}{ev.id}/").data["source"]
    assert owner_view["sender_email"] == "private@example.com"


@pytest.mark.django_db
def test_admin_can_create_university_event():
    a1 = _mk("aig-vis-a5", True)
    resp = _client(a1).post(EVENTS, {"title": "Open day", "start_date": "2026-12-22", "visibility": "university"}, format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["visibility"] == "university"


@pytest.mark.django_db
def test_student_cannot_create_university_event_and_default_is_private():
    st = _mk("aig-vis-s3")
    bad = _client(st).post(EVENTS, {"title": "Fake", "start_date": "2026-12-22", "visibility": "university"}, format="json")
    assert bad.status_code == 400
    ok = _client(st).post(EVENTS, {"title": "Mine", "start_date": "2026-12-22"}, format="json")
    assert ok.status_code == 201 and ok.data["visibility"] == "private"


@pytest.mark.django_db
def test_admin_can_unpublish_by_editing_visibility():
    a1 = _mk("aig-vis-a6", True)
    ev = _uni_event(a1, CalendarEvent.Status.CONFIRMED, "vk4")
    resp = _client(a1).patch(f"{EVENTS}{ev.id}/", {"visibility": "private"}, format="json")
    assert resp.status_code == 200 and resp.data["visibility"] == "private"


@pytest.mark.django_db
def test_student_cannot_publish_by_editing_visibility():
    st = _mk("aig-vis-s4")
    created = _client(st).post(EVENTS, {"title": "Mine", "start_date": "2026-12-22"}, format="json").data
    resp = _client(st).patch(f"{EVENTS}{created['id']}/", {"visibility": "university"}, format="json")
    assert resp.status_code == 403
    assert CalendarEvent.objects.get(pk=created["id"]).visibility == "private"


@pytest.mark.django_db
def test_student_can_still_edit_own_event_without_touching_visibility():
    st = _mk("aig-vis-s5")
    created = _client(st).post(EVENTS, {"title": "Mine", "start_date": "2026-12-22"}, format="json").data
    resp = _client(st).patch(f"{EVENTS}{created['id']}/", {"title": "Renamed", "visibility": "private"}, format="json")
    assert resp.status_code == 200 and resp.data["title"] == "Renamed"
