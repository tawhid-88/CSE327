import io
import pytest
from django.contrib.auth import get_user_model
from PIL import Image
from rest_framework.test import APIClient

from calendar_sync.models import CalendarEvent

IMPORT = "/api/calendar/announcements/import/"


@pytest.mark.django_db
def test_reviewed_image_event_text_is_cleaned():
    user = get_user_model().objects.create_user(username="aig-clean-user", password="x12345678")
    client = APIClient()
    client.force_authenticate(user)

    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(buf, format="PNG")
    buf.seek(0)
    buf.name = "poster.png"

    events = [{
        "title": "Clean\x00 title\x07",
        "start_date": "2026-12-20",
        "description": "Desc\x00ription",
        "location": "Room\x07 5",
    }]
    import json
    resp = client.post(
        IMPORT,
        {"image_file": buf, "confirmed": "true", "extracted_events": json.dumps(events)},
        format="multipart",
    )
    assert resp.status_code == 201, resp.data
    ev = CalendarEvent.objects.get(owner=user)
    assert ev.title == "Clean title"
    assert ev.description == "Description"
    assert ev.location == "Room 5"
