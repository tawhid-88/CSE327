"""Single source of truth for event categories (the React side mirrors this in categoryConfig.js)."""
from django.db import models


class EventCategory(models.TextChoices):
    DEADLINE = "deadline", "Deadline"
    EXAM = "exam", "Exam"
    CLUB_EVENT = "club_event", "Club event"
    ADVISING = "advising", "Advising"
    OTHER = "other", "Other"
