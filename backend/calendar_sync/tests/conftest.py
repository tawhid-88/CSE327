import json
from datetime import datetime
from types import SimpleNamespace

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient

from calendar_sync.models import CalendarEvent
from calendar_sync.services import extraction
from calendar_sync.services.dates import calendar_tz, combine_local
from calendar_sync.services.validation import validate_extraction
from calendar_sync.services.schemas import RawExtraction

User = get_user_model()


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    cache.clear()


@pytest.fixture
def user(db):
    return User.objects.create_user("alice", password="pw")


@pytest.fixture
def other(db):
    return User.objects.create_user("bob", password="pw")


@pytest.fixture
def staff(db):
    return User.objects.create_user("registrar", password="pw", is_staff=True)


def client_for(u=None):
    c = APIClient()
    if u:
        c.force_authenticate(u)
    return c


@pytest.fixture
def api(user):
    return client_for(user)


@pytest.fixture
def anon():
    return client_for(None)


def dhaka(year, month, day, hour=0, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=calendar_tz())


_counter = iter(range(10_000))


@pytest.fixture
def make_event():
    def _make(owner, title="Event", start=None, end=None, all_day=True, category="other",
              status="confirmed", visibility="private", announcement=None, **kw):
        n = next(_counter)
        return CalendarEvent.objects.create(
            owner=owner, title=title, start_at=start, end_at=end, all_day=all_day, category=category,
            status=status, visibility=visibility, announcement=announcement, dedup_key=f"k{n}", **kw,
        )
    return _make


def raw_event(**kw):
    base = dict(title="Event", description=None, category="other", start_date=None, start_time=None,
                end_date=None, end_time=None, all_day=True, location=None, date_ambiguous=False,
                ambiguity_note=None, confidence=0.95)
    base.update(kw)
    return base


def raw_json(events=(), no_event_reason=None):
    return json.dumps({"events": list(events), "no_event_reason": no_event_reason})


class FakeGeminiClient:
    def __init__(self, text=None, exc=None):
        self.text, self.exc, self.calls = text, exc, []
        self.models = self

    def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        if self.exc:
            raise self.exc
        return SimpleNamespace(text=self.text)


class StubExtractor:
    """Returns a fixed answer (as validated events) and counts calls."""

    def __init__(self, events=(), no_event_reason=None, error=None):
        self.payload = json.loads(raw_json(events, no_event_reason))
        self.error = error
        self.calls = 0
        self.inputs = []

    def extract(self, data):
        self.calls += 1
        self.inputs.append(data)
        if self.error:
            raise self.error
        return validate_extraction(RawExtraction.model_validate(self.payload), data)


@pytest.fixture
def use_extractor(monkeypatch):
    def _use(stub):
        monkeypatch.setattr(extraction, "get_extractor", lambda: stub)
        return stub
    return _use


import pytest as _pytest_keys


@_pytest_keys.fixture(autouse=True)
def block_real_gemini_key(settings):
    """Tests must never use the real Gemini key from backend/.env (a test that needs one sets its own)."""
    settings.GEMINI_API_KEY = ''
