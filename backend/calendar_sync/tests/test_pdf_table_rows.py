from calendar_sync.services.pdf_extraction import _events_from_table

SAMPLE = """Academic Calendar
16 Sep 2026
Date
Day
Event
10-Sep-26
Thursday
Last day of grade submission Summer 2026
12-Sep-26
Saturday
Tentative Orientation program
On-campus course registration
6-Oct-26
Tuesday
Last day of online drop of courses with 50% refund
"""


def test_each_table_line_becomes_an_event_on_its_row_date():
    events = _events_from_table(SAMPLE)
    assert [(e.start_date, e.title) for e in events] == [
        ("2026-09-10", "Last day of grade submission Summer 2026"),
        ("2026-09-12", "Tentative Orientation program"),
        ("2026-09-12", "On-campus course registration"),
        ("2026-10-06", "Last day of online drop of courses with 50% refund"),
    ]
    assert all(e.all_day and e.start_time is None and e.confidence == 0.8 for e in events)


def test_header_and_weekday_lines_are_not_events():
    titles = [e.title for e in _events_from_table(SAMPLE)]
    assert not any(t in titles for t in ("Date", "Day", "Event", "Thursday", "Academic Calendar"))


def test_text_without_table_rows_is_left_to_the_old_reader():
    assert _events_from_table("Midterm exam on 2026-10-17 at 10:00") == []
