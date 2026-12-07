import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from calendar_sync.categories import EventCategory
from calendar_sync.models import CalendarEvent
from calendar_sync.services.dates import combine_local
from datetime import date

User = get_user_model()


def _client(user=None):
    c = APIClient()
    if user is not None:
        c.force_authenticate(user)
    return c


def _event(owner, visibility="private", key="k1"):
    return CalendarEvent.objects.create(
        owner=owner, visibility=visibility, title="Del test", category=EventCategory.OTHER,
        start_at=combine_local(date(2026, 12, 20), None), all_day=True,
        status=CalendarEvent.Status.CONFIRMED, dedup_key=key,
    )


@pytest.mark.django_db
def test_owner_can_delete_own_event():
    u = User.objects.create_user(username="aig-del-owner", password="x12345678")
    ev = _event(u)
    resp = _client(u).delete(f"/api/calendar/events/{ev.id}/")
    assert resp.status_code == 204
    assert not CalendarEvent.objects.filter(pk=ev.id).exists()


@pytest.mark.django_db
def test_other_user_gets_404_and_event_stays():
    a = User.objects.create_user(username="aig-del-a", password="x12345678")
    b = User.objects.create_user(username="aig-del-b", password="x12345678")
    ev = _event(a)
    resp = _client(b).delete(f"/api/calendar/events/{ev.id}/")
    assert resp.status_code == 404
    assert CalendarEvent.objects.filter(pk=ev.id).exists()


@pytest.mark.django_db
def test_student_cannot_delete_university_event():
    staff = User.objects.create_user(username="aig-del-staff", password="x12345678", is_staff=True)
    student = User.objects.create_user(username="aig-del-student", password="x12345678")
    ev = _event(staff, visibility="university")
    resp = _client(student).delete(f"/api/calendar/events/{ev.id}/")
    assert resp.status_code == 403
    assert CalendarEvent.objects.filter(pk=ev.id).exists()


@pytest.mark.django_db
def test_staff_can_delete_university_event():
    staff = User.objects.create_user(username="aig-del-staff2", password="x12345678", is_staff=True)
    other_staff = User.objects.create_user(username="aig-del-staff3", password="x12345678", is_staff=True)
    ev = _event(staff, visibility="university")
    resp = _client(other_staff).delete(f"/api/calendar/events/{ev.id}/")
    assert resp.status_code == 204
    assert not CalendarEvent.objects.filter(pk=ev.id).exists()


@pytest.mark.django_db
def test_delete_needs_login():
    u = User.objects.create_user(username="aig-del-anon", password="x12345678")
    ev = _event(u)
    resp = _client().delete(f"/api/calendar/events/{ev.id}/")
    assert resp.status_code in (401, 403)
    assert CalendarEvent.objects.filter(pk=ev.id).exists()
