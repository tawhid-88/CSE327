"""
The JSON shape we ask Gemini to return ("structured output").

Optional facts may be null: the model must state that something is unknown rather
than silently leaving it out. Categories are a fixed list.
"""
from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, model_validator


class RawEvent(BaseModel):
    title: str
    description: Optional[str]
    category: Literal["deadline", "exam", "club_event", "advising", "other"]
    start_date: Optional[str]  # YYYY-MM-DD or null
    start_time: Optional[str]  # HH:MM (24h) or null (only if explicitly written)
    end_date: Optional[str]
    end_time: Optional[str]
    all_day: bool
    location: Optional[str]
    date_ambiguous: bool
    ambiguity_note: Optional[str]
    time_ambiguous: bool = False
    confidence: float  # 0..1, the model's own certainty


class RawExtraction(BaseModel):
    events: list[RawEvent]
    no_event_reason: Optional[str]  # why events is empty, else null


class PosterEvent(BaseModel):
    title: str
    category: Literal["deadline", "exam", "club_event", "advising", "other"]
    start_date: Optional[str]
    description: Optional[str] = None
    start_time: Optional[str] = None
    end_date: Optional[str] = None
    end_time: Optional[str] = None
    location: Optional[str] = None
    date_ambiguous: bool = False
    time_ambiguous: bool = False
    confidence: float = 0.5

    def to_raw_event(self) -> RawEvent:
        return RawEvent(
            title=self.title,
            description=self.description,
            category=self.category,
            start_date=self.start_date,
            start_time=self.start_time,
            end_date=self.end_date,
            end_time=self.end_time,
            all_day=self.start_time is None,
            location=self.location,
            date_ambiguous=self.date_ambiguous,
            ambiguity_note=None,
            time_ambiguous=self.time_ambiguous,
            confidence=self.confidence,
        )


class PosterExtraction(BaseModel):
    events: list[PosterEvent]
    no_event_reason: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def normalize_single_event_response(cls, value):
        if not isinstance(value, dict) or "events" in value:
            return value
        legacy_fields = {
            "title", "date", "start_time", "end_time", "venue", "organizer", "description", "timezone",
        }
        if not legacy_fields.issubset(value):
            return value
        if not value.get("title") and not value.get("date"):
            return {"events": [], "no_event_reason": "No event found in the poster."}
        start_time = value.get("start_time")
        return {
            "events": [{
                "title": value.get("title") or "Untitled event",
                "description": value.get("description"),
                "category": "other",
                "start_date": value.get("date"),
                "start_time": start_time,
                "end_date": value.get("date"),
                "end_time": value.get("end_time"),
                "location": value.get("venue"),
                "date_ambiguous": False,
                "time_ambiguous": False,
                "confidence": 0.8,
            }],
            "no_event_reason": None,
        }

    def to_raw_extraction(self) -> RawExtraction:
        exam_count = sum(event.category == "exam" for event in self.events)
        multi_exam_schedule = exam_count > 1
        raw_events = []
        for event in self.events:
            raw_event = event.to_raw_event()
            if multi_exam_schedule and event.category == "exam":
                raw_event.start_time = None
                raw_event.end_time = None
                raw_event.time_ambiguous = True
                title_prefix, separator, class_label = event.title.rpartition(" - ")
                if separator and class_label.casefold().endswith(" classes"):
                    row_label = class_label[:-len(" classes")].strip()
                    if len(row_label) == 1 and event.start_date:
                        try:
                            exam_day = date.fromisoformat(event.start_date)
                        except ValueError:
                            pass
                        else:
                            weekday = (
                                "Monday", "Tuesday", "Wednesday", "Thursday",
                                "Friday", "Saturday", "Sunday",
                            )[exam_day.weekday()]
                            raw_event.title = f"{title_prefix} - {weekday} classes ({row_label})"
            raw_events.append(raw_event)
        return RawExtraction(
            events=raw_events,
            no_event_reason=self.no_event_reason,
        )
