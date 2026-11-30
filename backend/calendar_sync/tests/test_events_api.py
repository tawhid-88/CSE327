"""Phase 3 tests: reading, filtering, permissions, dates and editing events."""
from datetime import timezone

import pytest

from .conftest import client_for, dhaka

LIST = "/api/calendar/events/"


def titles(resp):
    return [e["title"] for e in resp.data["results"]]


# 1 --------------------------------------------------------------------------
def test_authenticated_user_gets_events_in_range(api, user, make_event):
    make_event(user, "Inside", dhaka(2026, 10, 14, 15), all_day=False)
    make_event(user, "Before", dhaka(2026, 9, 30))
    make_event(user, "After", dhaka(2026, 11, 2))
    resp = api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31"})
    assert resp.status_code == 200
    assert titles(resp) == ["Inside"]
    assert resp.data["results"][0]["start_date"] == "2026-10-14"


# 2 --------------------------------------------------------------------------
def test_category_filter(api, user, make_event):
    make_event(user, "Midterm", dhaka(2026, 10, 26), category="exam")
    make_event(user, "Showcase", dhaka(2026, 10, 14), category="club_event")
    resp = api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31", "category": "exam"})
    assert titles(resp) == ["Midterm"]
    assert api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31", "category": "nope"}).status_code == 400


# 3 --------------------------------------------------------------------------
@pytest.mark.parametrize("method,url", [
    ("get", LIST), ("post", LIST), ("get", "/api/calendar/events/1/"), ("patch", "/api/calendar/events/1/"),
    ("get", "/api/calendar/events/synced/"), ("get", "/api/calendar/sources/1/"),
    ("post", "/api/calendar/announcements/preview/"), ("post", "/api/calendar/announcements/import/"),
    ("get", "/api/calendar/sync/status/"), ("post", "/api/calendar/sync/demo/"),
    ("get", "/api/calendar/gmail/connect/"), ("get", "/api/calendar/gmail/status/"),
])
def test_unauthenticated_requests_are_rejected(anon, method, url):
    assert getattr(anon, method)(url).status_code in (401, 403)


def test_create_event(api, user):
    response = api.post(LIST, {
        "title": "Quiz",
        "category": "exam",
        "start_date": "2026-10-24",
        "start_time": "10:00",
        "end_time": "11:00",
    }, format="json")

    assert response.status_code == 201
    assert response.data["title"] == "Quiz"
    assert response.data["start_date"] == "2026-10-24"
    assert response.data["start_time"] == "10:00"
    assert response.data["end_date"] == "2026-10-24"
    assert response.data["end_time"] == "11:00"
    assert response.data["category"] == "exam"
    assert response.data["is_owner"] is True
    assert response.data["synced_from_email"] is False
    assert response.data["visibility"] == "private"
    assert response.data["status"] == "confirmed"
    assert titles(api.get(LIST, {"start": "2026-10-24", "end": "2026-10-24"})) == ["Quiz"]
    assert user.calendar_events.get().owner_id == user.id


def test_create_event_rejects_invalid_end_time(api):
    response = api.post(LIST, {
        "title": "Quiz",
        "start_date": "2026-10-24",
        "start_time": "11:00",
        "end_time": "10:00",
    }, format="json")

    assert response.status_code == 400
    assert "end_time" in response.data


# 4 --------------------------------------------------------------------------
def test_user_cannot_access_another_users_private_data(api, other, user, make_event):
    from calendar_sync.models import Announcement
    ann = Announcement.objects.create(owner=other, source_type="pasted", subject="Private", content_fingerprint="x")
    ev = make_event(other, "Secret", dhaka(2026, 10, 14), announcement=ann)
    assert api.get(f"/api/calendar/events/{ev.id}/").status_code == 404
    assert api.patch(f"/api/calendar/events/{ev.id}/", {"title": "Hacked"}, format="json").status_code == 404
    assert api.post(f"/api/calendar/events/{ev.id}/confirm/").status_code == 404
    assert api.get(f"/api/calendar/sources/{ann.id}/").status_code == 404
    assert titles(api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31"})) == []
    assert api.get("/api/calendar/events/synced/").data["count"] == 0


def test_university_events_visibility_and_edit_rules(api, staff, user, make_event):
    from calendar_sync.models import Announcement
    ann = Announcement.objects.create(owner=staff, source_type="pasted", subject="Registrar notice",
                                      sender_email="reg@x.example", original_link="https://mail.google.com/x",
                                      content_fingerprint="y")
    pub = make_event(staff, "Add/drop closes", dhaka(2026, 10, 16, 17), all_day=False, visibility="university",
                     announcement=ann)
    pending = make_event(staff, "Draft", dhaka(2026, 10, 17), visibility="university", status="pending_review")
    resp = api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31"})
    assert titles(resp) == ["Add/drop closes"]                        # pending university event stays hidden
    assert api.get(f"/api/calendar/events/{pending.id}/").status_code == 404
    detail = api.get(f"/api/calendar/events/{pub.id}/").data
    assert detail["source"]["subject"] == "Registrar notice"          # staff-published source is shared...
    assert detail["source"]["original_link"] == ""                    # ...but never the mailbox link
    assert detail["can_edit"] is False
    assert api.patch(f"/api/calendar/events/{pub.id}/", {"title": "x"}, format="json").status_code == 403
    assert client_for(staff).patch(f"/api/calendar/events/{pub.id}/", {"title": "Renamed"}, format="json").status_code == 200
    assert api.get(f"/api/calendar/sources/{ann.id}/").data["original_link"] == ""


# 11 -------------------------------------------------------------------------
def test_all_day_event_is_on_the_correct_day(api, user, make_event):
    ev = make_event(user, "Deadline", dhaka(2026, 10, 17), all_day=True)   # stored as 2026-10-16T18:00Z
    ev.refresh_from_db()
    assert ev.start_at.astimezone(timezone.utc).date().isoformat() == "2026-10-16"  # UTC value is the 16th...
    data = api.get(f"/api/calendar/events/{ev.id}/").data
    assert data["start_date"] == "2026-10-17" and data["start_time"] is None  # ...but the API says the 17th
    assert titles(api.get(LIST, {"start": "2026-10-17", "end": "2026-10-17"})) == ["Deadline"]
    assert titles(api.get(LIST, {"start": "2026-10-16", "end": "2026-10-16"})) == []
    assert titles(api.get(LIST, {"start": "2026-10-18", "end": "2026-10-18"})) == []


def test_multi_day_all_day_event_spans_each_day(api, user, make_event):
    make_event(user, "Midterms", dhaka(2026, 10, 26), end=dhaka(2026, 10, 30), category="exam")
    for day in ("2026-10-26", "2026-10-28", "2026-10-30"):
        assert titles(api.get(LIST, {"start": day, "end": day})) == ["Midterms"]
    for day in ("2026-10-25", "2026-10-31"):
        assert titles(api.get(LIST, {"start": day, "end": day})) == []
    # an event that STARTS before the visible month but runs into it still appears
    assert titles(api.get(LIST, {"start": "2026-10-29", "end": "2026-11-05"})) == ["Midterms"]


# 12 -------------------------------------------------------------------------
def test_range_filter_across_timezone_boundaries(api, user, make_event):
    late = make_event(user, "Late 17th", dhaka(2026, 10, 17, 23, 30), all_day=False)   # 17:30Z, same UTC day
    early = make_event(user, "Early 18th", dhaka(2026, 10, 18, 0, 30), all_day=False)  # 18:30Z on the 17th (UTC)!
    early.refresh_from_db()
    assert early.start_at.astimezone(timezone.utc).date().isoformat() == "2026-10-17"  # in UTC it is still the 17th
    on_17 = titles(api.get(LIST, {"start": "2026-10-17", "end": "2026-10-17"}))
    on_18 = titles(api.get(LIST, {"start": "2026-10-18", "end": "2026-10-18"}))
    assert on_17 == ["Late 17th"] and on_18 == ["Early 18th"]
    assert api.get(f"/api/calendar/events/{early.id}/").data["start_date"] == "2026-10-18"
    assert late.id


def test_timed_event_ending_at_midnight_does_not_leak_into_next_day(api, user, make_event):
    ev = make_event(user, "Party", dhaka(2026, 10, 17, 20), end=dhaka(2026, 10, 18, 0), all_day=False)
    assert titles(api.get(LIST, {"start": "2026-10-18", "end": "2026-10-18"})) == []
    assert api.get(f"/api/calendar/events/{ev.id}/").data["end_date"] == "2026-10-17"


@pytest.mark.parametrize("params", [
    {}, {"start": "2026-10-01"}, {"start": "bad", "end": "2026-10-02"},
    {"start": "2026-10-05", "end": "2026-10-01"}, {"start": "2026-01-01", "end": "2026-12-31"},
])
def test_invalid_range_is_rejected(api, params):
    assert api.get(LIST, params).status_code == 400


# 14 -------------------------------------------------------------------------
def test_patch_updates_allowed_fields_and_recomputes_dates(api, user, make_event):
    ev = make_event(user, "Old", dhaka(2026, 10, 14, 15), end=dhaka(2026, 10, 14, 17), all_day=False)
    url = f"/api/calendar/events/{ev.id}/"
    resp = api.patch(url, {"title": " New title ", "category": "exam", "start_date": "2026-10-20",
                           "start_time": "09:00", "end_date": "2026-10-20", "end_time": "11:30"}, format="json")
    assert resp.status_code == 200
    assert resp.data["title"] == "New title" and resp.data["category"] == "exam"
    assert (resp.data["start_date"], resp.data["start_time"], resp.data["end_time"]) == ("2026-10-20", "09:00", "11:30")
    # becoming all-day
    resp = api.patch(url, {"start_time": None, "end_time": None, "end_date": None}, format="json")
    assert resp.data["all_day"] is True and resp.data["start_time"] is None


@pytest.mark.parametrize("payload", [
    {"title": "   "}, {"category": "party"}, {"start_date": "2026-13-45"},
    {"start_time": "9am"}, {"start_date": "2026-10-20", "start_time": "10:00", "end_date": "2026-10-20", "end_time": "09:00"},
    {"start_date": "2026-10-20", "start_time": None, "end_time": "10:00"},
    {"start_date": None},                                            # confirmed event cannot lose its date
])
def test_patch_validation(api, user, make_event, payload):
    ev = make_event(user, "E", dhaka(2026, 10, 14, 15), all_day=False)
    assert api.patch(f"/api/calendar/events/{ev.id}/", payload, format="json").status_code == 400


def test_patch_cannot_change_protected_fields(api, user, other, make_event):
    ev = make_event(user, "E", dhaka(2026, 10, 14))
    api.patch(f"/api/calendar/events/{ev.id}/", {"owner": other.id, "status": "rejected", "visibility": "university"}, format="json")
    ev.refresh_from_db()
    assert ev.owner_id == user.id and ev.status == "confirmed" and ev.visibility == "private"


def test_review_workflow_undated_event(api, user, make_event):
    from calendar_sync.models import Announcement
    ann = Announcement.objects.create(owner=user, source_type="pasted", subject="TBA", content_fingerprint="z")
    ev = make_event(user, "Workshop", None, status="pending_review", needs_review=True,
                    review_reasons=["ambiguous_date"], announcement=ann)
    rng = {"start": "2026-10-01", "end": "2026-10-31"}
    assert titles(api.get(LIST, rng)) == []                               # undated: never on the grid
    assert api.get("/api/calendar/events/synced/", {"status": "pending_review"}).data["count"] == 1
    assert api.post(f"/api/calendar/events/{ev.id}/confirm/").status_code == 400  # needs a date first
    api.patch(f"/api/calendar/events/{ev.id}/", {"start_date": "2026-10-22"}, format="json")
    resp = api.post(f"/api/calendar/events/{ev.id}/confirm/")
    assert resp.status_code == 200 and resp.data["status"] == "confirmed" and resp.data["needs_review"] is False
    assert titles(api.get(LIST, rng)) == ["Workshop"]


def test_rejected_events_leave_the_calendar(api, user, make_event):
    ev = make_event(user, "Nope", dhaka(2026, 10, 14))
    assert api.post(f"/api/calendar/events/{ev.id}/reject/").data["status"] == "rejected"
    assert titles(api.get(LIST, {"start": "2026-10-01", "end": "2026-10-31"})) == []
