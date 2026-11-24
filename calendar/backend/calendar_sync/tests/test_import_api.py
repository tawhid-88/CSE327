"""Preview/import endpoints: persistence, idempotency, provenance, uploads, demo sync."""
from email.message import EmailMessage
from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from PIL import Image
from rest_framework.throttling import ScopedRateThrottle

from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services import extraction
from calendar_sync.services.extraction import ExtractionError
from calendar_sync.services.email_providers.eml import html_to_text, parse_eml_bytes

from .conftest import StubExtractor, client_for, raw_event

IMPORT = "/api/calendar/announcements/import/"
PREVIEW = "/api/calendar/announcements/preview/"

CLEAR = raw_event(title="Report deadline", category="deadline", start_date="2026-10-20", start_time="17:00", all_day=False)
VAGUE = raw_event(title="Resume workshop", start_date=None, date_ambiguous=True, confidence=0.4)


def payload(**kw):
    base = {"subject": "Report deadline", "sender_email": "dept@x.example", "body": "Submit by 20 Oct 5pm.",
            "received_at": "2026-10-13T10:00"}
    base.update(kw)
    return base


def make_eml(subject="Hello", body="Plain text body", html=None, date="Tue, 13 Oct 2026 10:00:00 +0600", msg_id="<m1@x>"):
    m = EmailMessage()
    m["From"] = "Robotics Club <robotics@x.example>"
    m["To"] = "me@x.example"
    m["Subject"] = subject
    if date:
        m["Date"] = date
    m["Message-ID"] = msg_id
    m.set_content(body)
    if html:
        m.add_alternative(html, subtype="html")
    return m.as_bytes()


def upload(raw, name="mail.eml"):
    return SimpleUploadedFile(name, raw, content_type="message/rfc822")


def image_bytes(image_format):
    output = BytesIO()
    Image.new("RGB", (2, 2), "white").save(output, format=image_format)
    return output.getvalue()


def image_upload(raw=None, name="announcement.png"):
    if raw is None:
        raw = image_bytes("PNG")
    return SimpleUploadedFile(name, raw, content_type="application/octet-stream")


# 10 + persistence -----------------------------------------------------------
def test_import_saves_events_and_keeps_source_metadata(api, user, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    resp = api.post(IMPORT, payload(), format="json")
    assert resp.status_code == 201
    assert (resp.data["status"], resp.data["imported"], resp.data["skipped_duplicates"], resp.data["needs_review"]) == ("imported", 1, 0, 0)
    event = CalendarEvent.objects.get()
    ann = Announcement.objects.get()
    assert event.announcement_id == ann.id and event.owner_id == user.id and event.status == "confirmed"
    assert (ann.subject, ann.sender_email, ann.source_type) == ("Report deadline", "dept@x.example", "pasted")
    assert ann.received_at.isoformat().startswith("2026-10-13T04:00")        # 10:00 Dhaka == 04:00 UTC
    assert len(ann.content_fingerprint) == 64
    detail = api.get(f"/api/calendar/events/{event.id}/").data
    assert detail["synced_from_email"] is True
    assert detail["source"]["subject"] == "Report deadline" and detail["source"]["sender_email"] == "dept@x.example"
    assert api.get(f"/api/calendar/sources/{ann.id}/").data["subject"] == "Report deadline"


def test_email_body_is_not_stored_in_the_database(api, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, payload(body="Very private body text 12345"), format="json")
    ann = Announcement.objects.get()
    assert "Very private" not in " ".join(str(getattr(ann, f.name)) for f in ann._meta.fields)


def test_client_cannot_inject_original_link_or_owner(api, user, other, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, payload(original_link="https://evil.example", owner=other.id, source_type="gmail"), format="json")
    ann = Announcement.objects.get()
    assert ann.original_link == "" and ann.owner_id == user.id and ann.source_type == "pasted"


# preview ---------------------------------------------------------------------
def test_preview_returns_events_without_saving(api, use_extractor):
    use_extractor(StubExtractor([CLEAR, VAGUE]))
    resp = api.post(PREVIEW, payload(), format="json")
    assert resp.status_code == 200 and len(resp.data["events"]) == 2
    first, second = resp.data["events"]
    assert (first["start_date"], first["start_time"], first["needs_review"]) == ("2026-10-20", "17:00", False)
    assert second["undated"] is True and second["needs_review"] is True
    assert Announcement.objects.count() == 0 and CalendarEvent.objects.count() == 0


# 6 (through the API) ----------------------------------------------------------
def test_ambiguous_import_creates_pending_event_not_a_fabricated_date(api, use_extractor):
    use_extractor(StubExtractor([VAGUE]))
    resp = api.post(IMPORT, payload(subject="TBA", body="Workshop sometime next month"), format="json")
    assert resp.data["needs_review"] == 1
    ev = CalendarEvent.objects.get()
    assert ev.start_at is None and ev.status == "pending_review" and "ambiguous_date" in ev.review_reasons


# 7 ----------------------------------------------------------------------------
def test_no_event_message_creates_no_event(api, use_extractor):
    use_extractor(StubExtractor([], "Just news."))
    resp = api.post(IMPORT, payload(body="Library newsletter"), format="json")
    assert resp.status_code == 200 and resp.data["status"] == "no_events" and resp.data["no_event_reason"] == "Just news."
    assert CalendarEvent.objects.count() == 0 and Announcement.objects.get().status == "no_events"


# 8 ----------------------------------------------------------------------------
def test_reprocessing_same_message_creates_no_duplicates_and_skips_the_ai(api, use_extractor):
    stub = use_extractor(StubExtractor([CLEAR]))
    first = api.post(IMPORT, payload(), format="json")
    second = api.post(IMPORT, payload(received_at="2026-10-14T09:00", body="  Submit by 20 Oct   5pm. "), format="json")
    assert first.data["imported"] == 1
    assert (second.data["status"], second.data["duplicate_announcement"], second.data["imported"], second.data["skipped_duplicates"]) == ("duplicate", True, 0, 1)
    assert stub.calls == 1 and Announcement.objects.count() == 1 and CalendarEvent.objects.count() == 1


def test_same_external_message_id_is_not_imported_twice(api, use_extractor):
    stub = use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, {"eml_file": upload(make_eml(body="v1"))}, format="multipart")
    resp = api.post(IMPORT, {"eml_file": upload(make_eml(body="v1, edited later"))}, format="multipart")
    assert resp.data["duplicate_announcement"] is True and stub.calls == 1 and Announcement.objects.count() == 1


def test_reminder_email_for_same_event_is_skipped_as_duplicate_event(api, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, payload(), format="json")
    resp = api.post(IMPORT, payload(subject="REMINDER: Report deadline", body="Reminder! Submit by 20 Oct 5pm."), format="json")
    assert (resp.data["imported"], resp.data["skipped_duplicates"]) == (0, 1)
    assert CalendarEvent.objects.count() == 1 and Announcement.objects.count() == 2


def test_two_users_can_import_the_same_email_independently(api, other, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, payload(), format="json")
    assert client_for(other).post(IMPORT, payload(), format="json").data["imported"] == 1
    assert CalendarEvent.objects.count() == 2


# 9 (through the API) ----------------------------------------------------------
@pytest.mark.parametrize("code,status", [("malformed_response", 502), ("service_error", 502), ("ocr_failed", 502),
                                         ("not_configured", 503)])
def test_extraction_failures_return_clear_errors_and_write_nothing(api, use_extractor, code, status):
    use_extractor(StubExtractor(error=ExtractionError(code, "Readable message.")))
    for url in (IMPORT, PREVIEW):
        resp = api.post(url, payload(), format="json")
        assert resp.status_code == status and resp.data == {"detail": "Readable message.", "code": code}
    assert Announcement.objects.count() == 0 and CalendarEvent.objects.count() == 0


def test_failed_attempt_can_be_retried_successfully(api, use_extractor):
    use_extractor(StubExtractor(error=ExtractionError("ocr_failed", "OCR failed.")))
    assert api.post(IMPORT, payload(), format="json").status_code == 502
    use_extractor(StubExtractor([CLEAR]))
    assert api.post(IMPORT, payload(), format="json").status_code == 201


def test_database_error_during_save_leaves_no_partial_records(api, use_extractor, monkeypatch):
    use_extractor(StubExtractor([CLEAR, raw_event(title="Second", start_date="2026-10-21")]))
    real_create = CalendarEvent.objects.create
    calls = {"n": 0}

    def flaky(**kw):
        calls["n"] += 1
        if calls["n"] == 2:
            from django.db import OperationalError
            raise OperationalError("simulated")
        return real_create(**kw)

    monkeypatch.setattr(CalendarEvent.objects, "create", flaky)
    resp = api.post(IMPORT, payload(), format="json")
    assert resp.status_code == 503 and resp.data["code"] == "database_error"
    assert Announcement.objects.count() == 0 and CalendarEvent.objects.count() == 0   # all-or-nothing


# input validation / permissions ----------------------------------------------
@pytest.mark.parametrize("body", [{}, {"body": "   "}, {"body": "x" * 20_001}, {"body": "ok", "sender_email": "not-an-email"},
                                  {"body": "ok", "received_at": "garbage"}])
def test_invalid_announcement_input_is_rejected(api, body):
    assert api.post(IMPORT, body, format="json").status_code == 400


def test_text_and_file_together_are_rejected(api):
    assert api.post(IMPORT, {"body": "x", "eml_file": upload(make_eml())}, format="multipart").status_code == 400


def test_only_staff_can_publish_university_events(api, staff, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    assert api.post(IMPORT, payload(visibility="university"), format="json").status_code == 403
    resp = client_for(staff).post(IMPORT, payload(visibility="university"), format="json")
    assert resp.status_code == 201 and CalendarEvent.objects.get().visibility == "university"


def test_ai_endpoints_are_rate_limited(api, use_extractor, monkeypatch):
    use_extractor(StubExtractor([], "none"))
    monkeypatch.setattr(ScopedRateThrottle, "THROTTLE_RATES", {"ai_extraction": "2/hour"})
    codes = [api.post(PREVIEW, payload(body=f"text {i}"), format="json").status_code for i in range(3)]
    assert codes == [200, 200, 429]


# 13 ---------------------------------------------------------------------------
def test_valid_eml_upload_is_imported_with_header_metadata(api, user, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    resp = api.post(IMPORT, {"eml_file": upload(make_eml(subject="Showcase", body="Come on 20 Oct"))}, format="multipart")
    assert resp.status_code == 201
    ann = Announcement.objects.get()
    assert (ann.source_type, ann.subject, ann.sender_email, ann.sender_name) == ("eml_upload", "Showcase", "robotics@x.example", "Robotics Club")
    assert ann.external_message_id == "<m1@x>" and ann.received_at.isoformat().startswith("2026-10-13T04:00")


@pytest.mark.parametrize(
    "name,image,mime_type",
    [
        ("announcement.png", image_bytes("PNG"), "image/png"),
        ("announcement.jpg", image_bytes("JPEG"), "image/jpeg"),
        ("announcement.jpeg", image_bytes("JPEG"), "image/jpeg"),
    ],
)
def test_image_upload_preview_and_import_use_calendar_event_flow(api, use_extractor, name, image, mime_type):
    stub = use_extractor(StubExtractor([CLEAR]))

    preview = api.post(PREVIEW, {"image_file": image_upload(image, name)}, format="multipart")
    assert preview.status_code == 200 and len(preview.data["events"]) == 1
    assert stub.inputs[0].image_bytes == image and stub.inputs[0].image_mime_type == mime_type
    assert Announcement.objects.count() == 0

    response = api.post(IMPORT, {"image_file": image_upload(image, name)}, format="multipart")
    assert response.status_code == 201 and response.data["imported"] == 1
    announcement = Announcement.objects.get()
    assert announcement.source_type == "image_upload"
    assert announcement.get_source_type_display() == "Uploaded image"
    assert CalendarEvent.objects.get().announcement_id == announcement.id
    assert "image-content" not in str(announcement.content_fingerprint)

    duplicate = api.post(IMPORT, {"image_file": image_upload(image, name)}, format="multipart")
    assert duplicate.data["duplicate_announcement"] is True
    assert stub.calls == 2 and Announcement.objects.count() == 1


def test_local_paddleocr_image_preview_import_marks_candidate_for_review(api, monkeypatch):
    monkeypatch.setattr(
        extraction,
        "read_image_text",
        lambda _image, _mime_type: "Career Fair on October 20, 2026",
    )
    image = image_upload()

    preview = api.post(PREVIEW, {"image_file": image}, format="multipart")
    assert preview.status_code == 200
    assert preview.data["events"][0]["title"] == "Career Fair"
    assert preview.data["events"][0]["needs_review"] is True

    response = api.post(IMPORT, {"image_file": image_upload()}, format="multipart")
    assert response.status_code == 201 and response.data["needs_review"] == 1
    assert CalendarEvent.objects.get().title == "Career Fair"


@pytest.mark.parametrize(
    "name,content,status,code",
    [
        ("announcement.gif", b"GIF89a", 400, "invalid_image_file"),
        ("announcement.jpg", b"\x89PNG\r\n\x1a\nnot-a-jpeg", 400, "invalid_image_file"),
        ("empty.png", b"", 400, "invalid_image_file"),
        ("oversized.png", b"\x89PNG\r\n\x1a\n" + b"x" * 100_000, 413, "file_too_large"),
    ],
    ids=["gif", "wrong_signature", "empty", "oversized"],
)
def test_invalid_or_oversized_image_uploads_are_rejected(api, use_extractor, name, content, status, code):
    stub = use_extractor(StubExtractor([CLEAR]))
    response = api.post(IMPORT, {"image_file": image_upload(content, name)}, format="multipart")
    assert response.status_code == status and response.data["code"] == code
    assert stub.calls == 0 and Announcement.objects.count() == 0


@pytest.mark.parametrize(
    "name,content,status,code",
    [
        ("notes.txt", make_eml(), 400, "invalid_email_file"),
        ("virus.exe", b"MZ\x90\x00", 400, "invalid_email_file"),
        ("empty.eml", b"", 400, "invalid_email_file"),
        ("random.eml", b"\x00\x01\x02 just binary noise \xff\xfe", 400, "invalid_email_file"),
        ("big.eml", make_eml(body="A" * 60_000), 413, "file_too_large"),
    ],
    ids=["notes_txt", "virus_exe", "empty_eml", "random_eml", "big_eml"],
)
def test_invalid_or_oversized_uploads_are_rejected(api, use_extractor, name, content, status, code):
    stub = use_extractor(StubExtractor([CLEAR]))
    resp = api.post(IMPORT, {"eml_file": upload(content, name)}, format="multipart")
    assert resp.status_code == status and resp.data["code"] == code
    assert stub.calls == 0 and Announcement.objects.count() == 0


def test_eml_html_is_converted_safely_to_text():
    html = "<html><head><title>x</title><style>p{}</style></head><body><script>alert(1)</script><p>Hello &amp; welcome</p><div>Exam on <b>Monday</b></div><img src='http://tracker/p.gif'></body></html>"
    parsed = parse_eml_bytes(make_eml(body="fallback", html=html).replace(b"fallback", b"fallback"))
    # multipart/alternative prefers plain; force html-only message too:
    m = EmailMessage(); m["From"] = "a@x.example"; m["Subject"] = "S"; m.set_content(html, subtype="html")
    only_html = parse_eml_bytes(m.as_bytes())
    assert "alert" not in only_html.body and "tracker" not in only_html.body and "p{}" not in only_html.body
    assert "Hello & welcome" in only_html.body and "Exam on Monday" in only_html.body
    assert parsed.body == "fallback"
    assert "<" not in html_to_text(html)


def test_eml_without_date_has_unknown_received_time_and_long_bodies_are_truncated():
    parsed = parse_eml_bytes(make_eml(date=None, body="B" * 30_000))
    assert parsed.received_at is None and len(parsed.body) == 20_000


# demo sync & status -------------------------------------------------------------
def test_demo_sync_is_simulated_idempotent_and_role_aware(api, staff):
    first = api.post("/api/calendar/sync/demo/").data
    assert first["mode"] == "demo" and first["simulated"] is True and first["status"] == "completed"
    assert first["totals"]["imported"] == 4 and first["totals"]["needs_review"] == 1
    again = api.post("/api/calendar/sync/demo/").data
    assert again["totals"]["imported"] == 0 and {r["status"] for r in again["results"]} == {"duplicate"}
    assert CalendarEvent.objects.filter(visibility="private").count() == 4
    staff_run = client_for(staff).post("/api/calendar/sync/demo/").data
    assert staff_run["totals"]["imported"] == 3
    assert CalendarEvent.objects.filter(visibility="university", owner=staff).count() == 3


def test_demo_endpoints_are_hidden_when_demo_mode_is_off(api, settings):
    settings.CALENDAR_DEMO_MODE = False
    assert api.post("/api/calendar/sync/demo/").status_code == 404
    assert api.get("/api/calendar/sync/samples/").status_code == 404


def test_sample_email_text_can_be_pasted_and_extracted_in_demo_mode(api):
    sample = api.get("/api/calendar/sync/samples/").data[0]
    resp = api.post(IMPORT, {k: sample[k] for k in ("subject", "sender_name", "sender_email", "body")}, format="json")
    assert resp.status_code == 201
    unknown = api.post(IMPORT, payload(body="Some other text"), format="json")
    assert unknown.status_code == 200 and unknown.data["events"] == []
    assert "No explicit calendar date" in unknown.data["no_event_reason"]


def test_sync_status_reports_demo_honestly(api, use_extractor):
    use_extractor(StubExtractor([CLEAR]))
    api.post(IMPORT, payload(), format="json")
    data = api.get("/api/calendar/sync/status/").data
    assert data["live_mailbox_sync"] is False and data["gmail"]["available"] is False
    assert data["extraction_backend"] == "paddleocr-local" and data["demo_mode"] is True
    assert data["recent"][0]["subject"] == "Report deadline" and data["recent"][0]["event_count"] == 1


def test_seed_command_is_idempotent(db):
    call_command("seed_calendar_demo")
    n = (Announcement.objects.count(), CalendarEvent.objects.count())
    call_command("seed_calendar_demo")
    assert (Announcement.objects.count(), CalendarEvent.objects.count()) == n == (8, 7)
    call_command("seed_calendar_demo", "--reset")
    assert (Announcement.objects.count(), CalendarEvent.objects.count()) == n


def test_seed_demo_compatibility_command_is_idempotent(db):
    call_command("seed_demo")
    assert Announcement.objects.count() == 0 and CalendarEvent.objects.count() == 0
    assert {user.username for user in get_user_model().objects.all()} == {"demo_student", "demo_admin"}
    call_command("seed_calendar_demo")
    seeded = (Announcement.objects.count(), CalendarEvent.objects.count())
    assert (Announcement.objects.count(), CalendarEvent.objects.count()) == seeded == (8, 7)
    call_command("seed_demo")
    assert (Announcement.objects.count(), CalendarEvent.objects.count()) == seeded
