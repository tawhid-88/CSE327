"""Local Qwen3-VL event extraction through Ollama."""
import base64
import json
import logging

from django.conf import settings

from .schemas import PosterExtraction
from .validation import MAX_EVENTS_PER_ANNOUNCEMENT, validate_extraction
from .types import AnnouncementInput, ExtractionOutcome

logger = logging.getLogger("calendar_sync")


class ImageExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def extract_poster_event(data: AnnouncementInput) -> ExtractionOutcome:
    if data.image_bytes is None:
        raise ImageExtractionError("invalid_image_file", "No event poster or timetable was provided.")

    if not settings.OLLAMA_BASE_URL or not settings.OLLAMA_MODEL:
        raise ImageExtractionError("ollama_not_configured", "Ollama image extraction is not configured.")

    prompt = (
        "Extract every distinct calendar event from these university image or PDF pages, not one summary event. "
        "Read PDF pages in order and combine information across pages when needed. For an exam timetable, "
        "return one event per exam row, with a readable title using its course or class-day label. Read dates from the "
        "matching exam-date column; never use a last-class-date column. Do not make one event per possible time slot. "
        "If multiple class slots are listed without mapping a course to one, leave times null and mark time_ambiguous. "
        "For a normal event poster, use only clearly stated event details. Never invent dates or times. Dates must be "
        "YYYY-MM-DD and times HH:MM. Use null for unknown facts; mark unclear dates date_ambiguous. Support English "
        "and Bengali. Return only this compact JSON shape, with an events array (not an object keyed by weekday): "
        '{"events":[{"title":"Final exam - T classes","category":"exam","start_date":"2026-12-22",'
        '"start_time":null,"end_time":null,"time_ambiguous":true,"confidence":0.5}],'
        '"no_event_reason":null}. Include optional description, end_date, location, and date_ambiguous only when useful. '
        f"Return at most {MAX_EVENTS_PER_ANNOUNCEMENT} events in table reading order. "
        "Keep descriptions short and confidence between 0 and 1."
    )

    try:
        from ollama import Client

        client = Client(host=settings.OLLAMA_BASE_URL, timeout=settings.OLLAMA_TIMEOUT_SECONDS)
        response = client.chat(
            model=settings.OLLAMA_MODEL,
            messages=[{
                "role": "user",
                "content": prompt,
                "images": [
                    base64.b64encode(page).decode("ascii")
                    for page in (data.image_pages or [data.image_bytes])
                ],
            }],
            format="json",
            options={"temperature": 0, "num_predict": 1200},
            think=False,
        )
        text = response.message.content if hasattr(response, "message") else response.get("message", {}).get("content")
    except Exception as exc:
        logger.warning("ollama model response error type=%s", type(exc).__name__)
        if "timeout" in type(exc).__name__.lower():
            raise ImageExtractionError(
                "ollama_timeout", "Ollama took too long to analyze this image. Please try again."
            ) from exc
        text = str(exc).lower()
        if "model" in text:
            raise ImageExtractionError(
                "ollama_model_unavailable", f"The {settings.OLLAMA_MODEL} model is unavailable in Ollama."
            ) from exc
        raise ImageExtractionError("ollama_unavailable", "Could not reach Ollama. Start the Ollama service and retry.") from exc

    done_reason = getattr(response, "done_reason", None)
    if done_reason == "length":
        raise ImageExtractionError(
            "malformed_response",
            "Ollama's response was cut off. Try a clearer image or split the timetable into smaller images.",
        )

    if not isinstance(text, str) or not text.strip():
        raise ImageExtractionError("malformed_response", "Ollama returned an empty response.")
    try:
        payload = json.loads(text)
        poster = PosterExtraction.model_validate(payload)
    except Exception as exc:
        logger.warning("ollama response failed JSON/schema validation")
        raise ImageExtractionError("malformed_response", "Ollama returned malformed or invalid event JSON.") from exc

    if len(poster.events) > MAX_EVENTS_PER_ANNOUNCEMENT:
        raise ImageExtractionError(
            "too_many_events",
            f"This image contains more than {MAX_EVENTS_PER_ANNOUNCEMENT} events. Split it into smaller images and retry.",
        )

    return validate_extraction(
        poster.to_raw_extraction(),
        data,
    )
