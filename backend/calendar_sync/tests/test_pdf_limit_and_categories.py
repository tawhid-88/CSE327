from calendar_sync.services.pdf_extraction import _events_from_table
from calendar_sync.services.validation import MAX_EVENTS_PER_ANNOUNCEMENT


def _text(n):
    rows = ["Date", "Day", "Event"]
    for i in range(n):
        rows += [f"{(i % 27) + 1}-Oct-26", "Monday", f"Row {i}"]
    return "\n".join(rows)


def test_a_34_row_calendar_is_accepted():
    assert len(_events_from_table(_text(34))) == 34


def test_limit_is_now_60():
    assert MAX_EVENTS_PER_ANNOUNCEMENT == 60


def test_table_categories():
    by = {e.title: e.category for e in _events_from_table(
        "10-Sep-26\nThursday\nLast day of grade submission\nHoliday- Victory Day\nNo Classes\nFinal Exam: BEGINS\n"
        "Payment of tuition fee : BEGINS\n12-Sep-26\nSaturday\nOrientation program\n")}
    assert by["Last day of grade submission"] == "deadline"
    assert by["Holiday- Victory Day"] == "other"
    assert by["No Classes"] == "other"
    assert by["Final Exam: BEGINS"] == "exam"
    assert by["Payment of tuition fee : BEGINS"] == "deadline"
    assert by["Orientation program"] == "other"
