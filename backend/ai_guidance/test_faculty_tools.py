from datetime import datetime, time
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from django.contrib.auth import get_user_model

from ai_guidance import faculty_tools, gemini, progress
from ai_guidance import groq_fallback as gf
from faculty_hours.models import FacultyOfficeHour, FacultyProfile
from faculty_hours.serializers import department_short_name
from pabx_directory.models import Department

pytestmark = pytest.mark.django_db

DHAKA = ZoneInfo("Asia/Dhaka")
MONDAY_11AM = datetime(2026, 12, 14, 11, 0, tzinfo=DHAKA)  # 14 Dec 2026 is a Monday
MONDAY_1PM = datetime(2026, 12, 14, 13, 0, tzinfo=DHAKA)


def make_department(name, short_name):
    values = {}
    for field in Department._meta.get_fields():
        if not getattr(field, "concrete", False) or field.primary_key or getattr(field, "auto_created", False):
            continue
        if field.name == "name":
            values["name"] = name
        elif field.name == "short_name":
            values["short_name"] = short_name
        elif field.name == "category":
            values["category"] = Department.Category.ACADEMIC
        elif field.has_default() or field.null or field.blank:
            continue
        elif field.choices:
            values[field.name] = field.choices[0][0]
        elif field.get_internal_type() in ("CharField", "TextField"):
            values[field.name] = "x"
        elif field.get_internal_type().endswith("IntegerField"):
            values[field.name] = 0
        elif field.get_internal_type() == "BooleanField":
            values[field.name] = False
    return Department.objects.create(**values)


def make_faculty(name, department, email=None, room="", hours=(), active=True, available=True, initial="", designation=""):
    profile = FacultyProfile.objects.create(
        name=name, department=department, email=email, room_number=room,
        is_active=active, is_available=available, initial=initial, designation=designation,
    )
    for weekday, start, end in hours:
        FacultyOfficeHour.objects.create(
            faculty=profile, weekday=weekday,
            start_time=time(*map(int, start.split(":"))), end_time=time(*map(int, end.split(":"))),
        )
    return profile


@pytest.fixture
def cse():
    return make_department("Electrical and Computer Engineering", "ECE")


@pytest.fixture
def ayesha(cse):
    return make_faculty("Dr. Ayesha Rahman", cse, email="ayesha@campus.example", room="NAC 501",
                        hours=[(1, "10:00", "12:00"), (3, "14:00", "15:30")], initial="ARH",
                        designation="Associate Professor")


def search(**args):
    return faculty_tools.run_faculty_tool(None, "searchFacultyOfficeHours", args)


def test_search_by_name_returns_the_profile_with_its_hours(ayesha):
    result = search(keyword="ayesha")
    assert result["searched"] is True and result["count"] == 1
    person = result["faculty"][0]
    assert person["name"] == "Dr. Ayesha Rahman"
    assert person["room"] == "NAC 501" and person["email"] == "ayesha@campus.example"
    assert person["office_hours"] == [
        {"day": "Monday", "from": "10:00", "to": "12:00"},
        {"day": "Wednesday", "from": "14:00", "to": "15:30"},
    ]
    assert search(keyword="arh")["count"] == 1
    assert search(keyword="501")["count"] == 1
    assert search(keyword="ayesha rahman")["count"] == 1


def test_inactive_faculty_is_never_listed(cse):
    make_faculty("Dr. Hidden Person", cse, active=False, hours=[(1, "10:00", "11:00")])
    assert search(keyword="hidden")["count"] == 0
    assert search(weekday="monday")["count"] == 0


def test_only_student_visible_fields_are_returned(ayesha):
    person = search(keyword="ayesha")["faculty"][0]
    assert set(person) == {"name", "initial", "designation", "department", "email", "room",
                           "marked_available", "office_hours"}


def test_department_by_short_name_and_by_name_words(ayesha, cse):
    other = make_department("Law", "LAW")
    make_faculty("Dr. Law Person", other, email="law@campus.example")
    short = department_short_name(cse)
    assert short
    assert search(department=short.lower())["count"] == 1
    assert search(department="Computer Engineering")["count"] == 1
    assert search(department=other.name)["count"] == 1
    assert search(department="Biology")["count"] == 0


def test_weekday_by_name(ayesha):
    assert search(weekday="Monday")["count"] == 1
    assert search(weekday="wed")["count"] == 1
    assert search(weekday="Mondays")["count"] == 1
    assert search(weekday="friday")["count"] == 0
    assert search(weekday="Monday")["weekday"] == "Monday"


def test_today_and_tomorrow(ayesha, monkeypatch):
    monkeypatch.setattr(faculty_tools, "_now", lambda: MONDAY_11AM)
    assert search(weekday="today")["count"] == 1
    assert search(weekday="tomorrow")["count"] == 0  # Tuesday


def test_open_now_inside_and_outside_the_hours(ayesha, monkeypatch):
    monkeypatch.setattr(faculty_tools, "_now", lambda: MONDAY_11AM)
    inside = search(open_now=True)
    assert inside["count"] == 1 and inside["time_now"] == "11:00" and inside["open_now"] is True
    monkeypatch.setattr(faculty_tools, "_now", lambda: MONDAY_1PM)
    assert search(open_now="true")["count"] == 0


def test_bad_weekday_is_refused(ayesha):
    assert search(weekday="someday")["searched"] is False


def test_a_search_needs_a_filter(ayesha):
    assert search()["searched"] is False
    assert search(keyword="", department="")["searched"] is False


def test_paging(cse):
    for i in range(12):
        make_faculty("Dr. Page %02d" % i, cse, email="p%d@campus.example" % i)
    first = search(keyword="page")
    assert first["count"] == 12 and len(first["faculty"]) == 10
    assert first["more_not_listed"] == 2 and first["listed_to"] == 10
    second = search(keyword="page", skip=10)
    assert len(second["faculty"]) == 2 and second["listed_from"] == 11 and second["more_not_listed"] == 0
    assert search(keyword="page", skip="abc")["searched"] is False


def test_no_match_gives_count_zero(ayesha):
    result = search(keyword="nobody")
    assert result["searched"] is True and result["count"] == 0 and result["faculty"] == []


def test_unknown_tool_name():
    assert faculty_tools.run_faculty_tool(None, "other", {}) == {"error": "unknown tool"}


def test_wired_into_the_chat_and_progress():
    assert gemini.FACULTY_TOOL_NAMES == ("searchFacultyOfficeHours",)
    assert gemini.run_faculty_tool is faculty_tools.run_faculty_tool
    assert faculty_tools.FACULTY_DECLARATIONS[0].name == "searchFacultyOfficeHours"
    assert progress.TOOL_LABELS["searchFacultyOfficeHours"] == "Searching faculty office hours..."
    user = get_user_model().objects.create_user(username="fac-wire", password="x12345678", student_id="20269998")
    config = gemini.build_config(SimpleNamespace(user=user, pending_action=None))
    names = [f.name for tool in config.tools for f in tool.function_declarations]
    assert "searchFacultyOfficeHours" in names
    assert "Faculty office hours (tool searchFacultyOfficeHours)" in config.system_instruction


def test_groq_routes_the_tool(ayesha):
    chat = SimpleNamespace(user=None, pending_action=None)
    result = gf.run_one_tool(chat, "searchFacultyOfficeHours", {"keyword": "ayesha"}, {"searchFacultyOfficeHours"})
    assert result["count"] == 1
    refused = gf.run_one_tool(chat, "searchFacultyOfficeHours", {"keyword": "ayesha"}, set())
    assert refused == {"error": "unknown tool"}


def test_groq_prompt_mentions_the_tool():
    assert "searchFacultyOfficeHours" in gf.SHORT_PROMPT
