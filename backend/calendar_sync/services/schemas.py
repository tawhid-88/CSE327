"""
The normalized event-candidate shape produced by local extraction.

Every field is required but may be null: the model must *state* that something is
unknown instead of silently leaving it out. Categories are a fixed list.
"""
from typing import Literal, Optional

from pydantic import BaseModel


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
    confidence: float  # 0..1, the model's own certainty


class RawExtraction(BaseModel):
    events: list[RawEvent]
    no_event_reason: Optional[str]  # why events is empty, else null
