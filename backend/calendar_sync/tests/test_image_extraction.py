from calendar_sync.services.validation import MAX_EVENTS_PER_ANNOUNCEMENT
from io import BytesIO
import json

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services import image_ollama
from calendar_sync.services.image_ollama import ImageExtractionError, extract_poster_event
from calendar_sync.services.extraction import ImageAwareExtractor
from calendar_sync.services.pdf_extraction import extract_pdf_events
from calendar_sync.services.types import AnnouncementInput
from calendar_sync.services.image_upload import parse_visual_upload


def image_bytes():
    output = BytesIO()
    Image.new("RGB", (20, 20), "white").save(output, format="PNG")
    return output.getvalue()


def test_ollama_extracts_and_validates_poster_json(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            assert kwargs["model"] == "qwen3-vl:2b-instruct"
            assert kwargs["format"] == "json"
            assert kwargs["think"] is False
            assert kwargs["options"]["num_predict"] == 1200
            assert len(kwargs["messages"][0]["images"]) == 2
            class Message:
                content = (
                    '{"title":"Campus Research Fair","date":"2027-03-25",'
                    '"start_time":"09:30","end_time":"16:00","venue":"Main Auditorium",'
                    '"organizer":"Research Department","description":"Annual research showcase",'
                    '"timezone":"Asia/Dhaka"}'
                )
            class Response:
                message = Message()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    outcome = extract_poster_event(AnnouncementInput(
        body="",
        image_bytes=image_bytes(),
        image_mime_type="image/png",
        image_pages=[image_bytes(), image_bytes()],
    ))

    assert len(outcome.events) == 1
    event = outcome.events[0]
    assert event.title == "Campus Research Fair"
    assert event.location == "Main Auditorium"
    assert event.start_at.strftime("%Y-%m-%d %H:%M") == "2027-03-25 09:30"


def test_ollama_extracts_each_exam_from_a_timetable(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    events = [
        {
            "title": "CSE327 Software Engineering",
            "description": None,
            "category": "exam",
            "start_date": "2027-12-10",
            "start_time": "09:00",
            "end_date": "2027-12-10",
            "end_time": "12:00",
            "all_day": False,
            "location": "Room 501",
            "date_ambiguous": False,
            "ambiguity_note": None,
            "confidence": 0.95,
        },
        {
            "title": "CSE332 Computer Networks",
            "description": None,
            "category": "exam",
            "start_date": "2027-12-12",
            "start_time": "14:00",
            "end_date": "2027-12-12",
            "end_time": "17:00",
            "all_day": False,
            "location": "Room 502",
            "date_ambiguous": False,
            "ambiguity_note": None,
            "confidence": 0.4,
        },
        {
            "title": "Final exam - R classes",
            "description": "Possible class slots: 08:00-09:30 or 11:20-12:50",
            "category": "exam",
            "start_date": "2027-12-16",
            "start_time": None,
            "end_date": "2027-12-14",
            "end_time": None,
            "all_day": True,
            "location": None,
            "date_ambiguous": False,
            "ambiguity_note": None,
            "time_ambiguous": True,
            "confidence": 0.4,
        },
    ]

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            assert kwargs["format"] == "json"
            class Response:
                message = type(
                    "Message",
                    (),
                    {"content": json.dumps({"events": events, "no_event_reason": None})},
                )()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    outcome = extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))

    assert [event.title for event in outcome.events] == [
        "CSE327 Software Engineering",
        "CSE332 Computer Networks",
        "Final exam - Thursday classes (R)",
    ]
    assert [event.start_at.strftime("%Y-%m-%d") for event in outcome.events] == [
        "2027-12-10",
        "2027-12-12",
        "2027-12-16",
    ]
    assert all(event.category == "exam" for event in outcome.events)
    assert "ambiguous_time" in outcome.events[1].review_reasons
    assert all(event.all_day for event in outcome.events)
    assert outcome.events[2].all_day is True
    assert outcome.events[2].start_at.strftime("%H:%M") == "00:00"
    assert "ambiguous_time" in outcome.events[2].review_reasons


def test_ollama_rejects_more_events_than_review_flow_supports(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"
    event = {
        "title": "Exam",
        "description": None,
        "category": "exam",
        "start_date": "2027-12-10",
        "start_time": None,
        "end_date": "2027-12-10",
        "end_time": None,
        "all_day": True,
        "location": None,
        "date_ambiguous": False,
        "ambiguity_note": None,
        "time_ambiguous": False,
        "confidence": 0.9,
    }

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            class Response:
                message = type(
                    "Message",
                    (),
                    {"content": json.dumps({"events": [event] * (MAX_EVENTS_PER_ANNOUNCEMENT + 1), "no_event_reason": None})},
                )()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    with pytest.raises(ImageExtractionError) as exc:
        extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))
    assert exc.value.code == "too_many_events"


def test_ollama_missing_fields_are_null(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            class Response:
                message = type("Message", (), {"content": '{"title":"Founders Day","date":null,"start_time":null,"end_time":null,"venue":null,"organizer":null,"description":null,"timezone":"Asia/Dhaka"}'})()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    outcome = extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))

    assert len(outcome.events) == 1
    assert outcome.events[0].start_at is None
    assert outcome.events[0].needs_review is True


def test_ollama_malformed_json_returns_safe_error(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            class Response:
                message = type("Message", (), {"content": "not json"})()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    with pytest.raises(ImageExtractionError) as exc:
        extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))
    assert exc.value.code == "malformed_response"


def test_ollama_missing_required_fields_returns_safe_error(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            class Response:
                message = type("Message", (), {"content": '{"title":"Partial event"}'})()
            return Response()

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    with pytest.raises(ImageExtractionError) as exc:
        extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))
    assert exc.value.code == "malformed_response"


def test_ollama_unavailable_returns_meaningful_error(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            raise ConnectionError("refused")

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    with pytest.raises(ImageExtractionError) as exc:
        extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))
    assert exc.value.code == "ollama_unavailable"


def test_ollama_timeout_is_reported_as_timeout(monkeypatch, settings):
    settings.OLLAMA_BASE_URL = "http://localhost:11434"
    settings.OLLAMA_MODEL = "qwen3-vl:2b-instruct"

    class ReadTimeout(Exception):
        pass

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def chat(self, **kwargs):
            raise ReadTimeout("request timed out")

    monkeypatch.setitem(__import__("sys").modules, "ollama", type("OllamaModule", (), {"Client": FakeClient}))
    with pytest.raises(ImageExtractionError) as exc:
        extract_poster_event(AnnouncementInput(body="", image_bytes=image_bytes()))
    assert exc.value.code == "ollama_timeout"


def test_image_preview_does_not_save(api, user, monkeypatch):
    upload = SimpleUploadedFile("poster.png", image_bytes(), content_type="image/png")
    monkeypatch.setattr(
        "calendar_sync.services.extraction.extract_poster_event",
        lambda data: __import__(
            "calendar_sync.services.types", fromlist=["ExtractionOutcome"]
        ).ExtractionOutcome(events=[]),
    )
    response = api.post("/api/calendar/announcements/preview/", {"image_file": upload}, format="multipart")
    assert response.status_code == 200
    assert CalendarEvent.objects.filter(owner=user).count() == 0
    assert Announcement.objects.filter(owner=user).count() == 0


def test_pdf_preview_renders_pages_without_saving(api, user, monkeypatch):
    import pymupdf as fitz

    document = fitz.open()
    document.new_page()
    document.new_page()
    pdf = SimpleUploadedFile("schedule.pdf", document.tobytes(), content_type="application/pdf")
    document.close()

    monkeypatch.setattr("calendar_sync.services.pdf_extraction._ocr_page", lambda image: "")
    response = api.post("/api/calendar/announcements/preview/", {"image_file": pdf}, format="multipart")

    assert response.status_code == 200
    assert CalendarEvent.objects.filter(owner=user).count() == 0
    assert Announcement.objects.filter(owner=user).count() == 0


def test_searchable_pdf_extracts_events_without_ollama(monkeypatch):
    import pymupdf as fitz

    document = fitz.open()
    page = document.new_page()
    page.insert_text(
        (50, 60),
        "Final Exam Schedule\n"
        "CSE327 Software Engineering Final Exam on 22 December 2026 from 09:00 to 12:00\n"
        "Please verify the date and time before confirming this calendar event.",
        fontsize=12,
    )
    pdf = document.tobytes()
    document.close()
    raw_pdf, mime_type, images, page_text = parse_visual_upload(pdf, "schedule.pdf")

    def unexpected_ai_call(data):
        raise AssertionError("PDF extraction must not call Ollama.")

    monkeypatch.setattr("calendar_sync.services.extraction.extract_poster_event", unexpected_ai_call)
    outcome = ImageAwareExtractor(structured_extractor=object()).extract(AnnouncementInput(
        body="",
        image_bytes=raw_pdf,
        image_mime_type=mime_type,
        image_pages=images,
        pdf_page_text=page_text,
    ))

    assert len(outcome.events) == 1
    event = outcome.events[0]
    assert event.title == "CSE327 Software Engineering Final Exam"
    assert event.category == "exam"
    assert event.start_at.strftime("%Y-%m-%d %H:%M") == "2026-12-22 09:00"
    assert event.end_at.strftime("%H:%M") == "12:00"
    assert event.needs_review is True


def test_scanned_pdf_uses_ocr_without_ollama(monkeypatch):
    import pymupdf as fitz

    document = fitz.open()
    document.new_page()
    pdf = document.tobytes()
    document.close()
    raw_pdf, mime_type, images, page_text = parse_visual_upload(pdf, "scan.pdf")
    ocr_calls = []

    def fake_ocr(image):
        ocr_calls.append(image)
        return "CSE332 Midterm Exam 23 December 2026"

    monkeypatch.setattr("calendar_sync.services.pdf_extraction._ocr_page", fake_ocr)
    outcome = extract_pdf_events(AnnouncementInput(
        body="",
        image_bytes=raw_pdf,
        image_mime_type=mime_type,
        image_pages=images,
        pdf_page_text=page_text,
    ))

    assert len(ocr_calls) == 1
    assert len(outcome.events) == 1
    assert outcome.events[0].title == "CSE332 Midterm Exam"
    assert outcome.events[0].start_at.strftime("%Y-%m-%d") == "2026-12-23"


def test_pdf_numeric_date_ambiguity_is_flagged_for_review():
    outcome = extract_pdf_events(AnnouncementInput(
        body="",
        image_bytes=b"%PDF",
        image_mime_type="application/pdf",
        pdf_page_text=["Exam Schedule 2026\nCSE327 Final Exam 04/05/2026"],
    ))

    assert len(outcome.events) == 1
    assert outcome.events[0].start_at is None
    assert "ambiguous_date" in outcome.events[0].review_reasons


def test_pdf_extracts_multiple_rows_and_flags_multiple_time_slots():
    outcome = extract_pdf_events(AnnouncementInput(
        body="",
        image_bytes=b"%PDF",
        image_mime_type="application/pdf",
        pdf_page_text=[
            "Final Exam Routine 2026\n"
            "CSE327 Software Engineering Final Exam 22 December 2026 09:00-12:00\n"
            "CSE332 Computer Networks Final Exam 23 December 2026 08:00-09:30 or 11:00-12:30"
        ],
    ))

    assert [event.title for event in outcome.events] == [
        "CSE327 Software Engineering Final Exam",
        "CSE332 Computer Networks Final Exam",
    ]
    assert [event.start_at.strftime("%Y-%m-%d") for event in outcome.events] == [
        "2026-12-22",
        "2026-12-23",
    ]
    assert outcome.events[0].start_at.strftime("%H:%M") == "09:00"
    assert "low_confidence" in outcome.events[0].review_reasons
    assert "ambiguous_time" not in outcome.events[0].review_reasons
    assert "ambiguous_time" in outcome.events[1].review_reasons
    assert outcome.events[1].start_at.strftime("%H:%M") == "00:00"


def test_scanned_pdf_without_tesseract_returns_setup_instructions(api, monkeypatch):
    from calendar_sync.services.pdf_extraction import PDFExtractionError
    import pymupdf as fitz

    document = fitz.open()
    document.new_page()
    pdf_data = document.tobytes()
    document.close()

    def unavailable(image):
        raise PDFExtractionError("pdf_ocr_unavailable", "Install Tesseract OCR to read scanned PDFs.")

    monkeypatch.setattr("calendar_sync.services.pdf_extraction._ocr_page", unavailable)
    upload = SimpleUploadedFile("scan.pdf", pdf_data, content_type="application/pdf")

    response = api.post("/api/calendar/announcements/preview/", {"image_file": upload}, format="multipart")

    assert response.status_code == 503
    assert response.data["code"] == "pdf_ocr_unavailable"
    assert "Install Tesseract OCR" in response.data["detail"]


def test_missing_pdf_dependency_returns_clear_service_error(api, monkeypatch):
    from calendar_sync.services.image_upload import PDFExtractionUnavailable

    def unavailable(data):
        raise PDFExtractionUnavailable("PDF extraction is unavailable because the backend PDF dependency is missing.")

    monkeypatch.setattr("calendar_sync.services.image_upload.parse_pdf_bytes", unavailable)
    pdf = SimpleUploadedFile("schedule.pdf", b"%PDF-1.7", content_type="application/pdf")

    response = api.post("/api/calendar/announcements/preview/", {"image_file": pdf}, format="multipart")

    assert response.status_code == 503
    assert response.data["code"] == "pdf_extraction_unavailable"
    assert "backend PDF dependency is missing" in response.data["detail"]


def test_image_import_requires_confirmation(api, user):
    upload = SimpleUploadedFile("poster.png", image_bytes(), content_type="image/png")
    response = api.post("/api/calendar/announcements/import/", {"image_file": upload}, format="multipart")
    assert response.status_code == 400
    assert response.data["code"] == "confirmation_required"
    assert CalendarEvent.objects.filter(owner=user).count() == 0

    upload = SimpleUploadedFile("poster.png", image_bytes(), content_type="image/png")
    response = api.post(
        "/api/calendar/announcements/import/",
        {"image_file": upload, "confirmed": "false"},
        format="multipart",
    )
    assert response.status_code == 400
    assert response.data["code"] == "confirmation_required"


def test_image_import_saves_all_reviewed_timetable_events(api, user):
    reviewed = [
        {
            "title": "CSE327 Software Engineering",
            "category": "exam",
            "start_date": "2027-12-10",
            "start_time": "09:00",
            "end_date": "2027-12-10",
            "end_time": "12:00",
            "location": "Room 501",
            "description": "",
        },
        {
            "title": "CSE332 Computer Networks",
            "category": "exam",
            "start_date": "2027-12-12",
            "start_time": "14:00",
            "end_date": "2027-12-12",
            "end_time": "17:00",
            "location": "Room 502",
            "description": "",
        },
    ]
    upload = SimpleUploadedFile("routine.png", image_bytes(), content_type="image/png")
    response = api.post(
        "/api/calendar/announcements/import/",
        {
            "image_file": upload,
            "confirmed": "true",
            "extracted_events": json.dumps(reviewed),
        },
        format="multipart",
    )

    assert response.status_code == 201
    assert response.data["imported"] == 2
    assert CalendarEvent.objects.filter(owner=user, category="exam").count() == 2
    assert list(CalendarEvent.objects.order_by("start_at").values_list("title", flat=True)) == [
        "CSE327 Software Engineering",
        "CSE332 Computer Networks",
    ]


def test_image_import_rejects_incomplete_review_without_saving_any_events(api):
    reviewed = [
        {"title": "First exam", "start_date": "2027-12-10", "start_time": "09:00"},
        {"title": "Second exam", "start_date": ""},
    ]
    upload = SimpleUploadedFile("routine.png", image_bytes(), content_type="image/png")
    response = api.post(
        "/api/calendar/announcements/import/",
        {
            "image_file": upload,
            "confirmed": "true",
            "extracted_events": json.dumps(reviewed),
        },
        format="multipart",
    )

    assert response.status_code == 400
    assert response.data["code"] == "review_required"
    assert "Event 2 needs a valid date" in response.data["detail"]
    assert Announcement.objects.count() == 0
    assert CalendarEvent.objects.count() == 0


def test_image_import_requires_review_of_ambiguous_class_time_slots(api):
    reviewed = [{
        "title": "Final exam - Tuesday classes",
        "category": "exam",
        "start_date": "2027-12-10",
        "start_time": "",
        "end_date": "2027-12-10",
        "end_time": "",
        "time_ambiguous": True,
        "description": "Possible slots: 08:00-09:30 or 11:20-12:50",
    }]
    upload = SimpleUploadedFile("routine.png", image_bytes(), content_type="image/png")
    response = api.post(
        "/api/calendar/announcements/import/",
        {
            "image_file": upload,
            "confirmed": "true",
            "extracted_events": json.dumps(reviewed),
        },
        format="multipart",
    )

    assert response.status_code == 400
    assert response.data["code"] == "review_required"
    assert "review and confirm its start and end times" in response.data["detail"]
    assert Announcement.objects.count() == 0
    assert CalendarEvent.objects.count() == 0
