"""What the AI is doing right now, per chat, so the page can show a real step.

Kept in this process's memory only (nothing goes to the database). It works with
the single Django runserver process; with several worker processes each one would
have its own list and the page would then show the normal "thinking" line.
Every function is safe: it never raises, so it can never break a chat answer.
"""
import threading
import time

STEP_LIFETIME_SECONDS = 120  # an older step is treated as gone
WRITING_LABEL = "Writing the answer..."
SWITCH_LABEL = "Switching to the backup assistant..."
TOOL_LABELS = {
    "countCalendarEvents": "Checking your calendar...",
    "create_calendar_event": "Adding the event to your calendar...",
    "openCalendarImport": "Opening the calendar import...",
    "searchPabxDirectory": "Searching the phone directory...",
    "searchFacultyOfficeHours": "Searching faculty office hours...",
    "searchLostFound": "Searching lost and found...",
    "searchCommunityPosts": "Searching community posts...",
    "readCommunityPost": "Reading the community post...",
    "read_memory": "Checking your saved notes...",
    "save_memory": "Saving a note...",
    "delete_memory": "Removing a note...",
}

_lock = threading.Lock()
_steps = {}  # chat id -> (label, time)


def _now():
    return time.monotonic()


def _chat_id(chat):
    value = getattr(chat, "id", None)
    return value if isinstance(value, int) else None


def set_step(chat, label):
    chat_id = _chat_id(chat)
    if chat_id is None or not label:
        return
    try:
        now = _now()
        with _lock:
            for key in [k for k, (_, t) in _steps.items() if now - t > STEP_LIFETIME_SECONDS]:
                del _steps[key]
            _steps[chat_id] = (label, now)
    except Exception:
        pass


def get_step(chat_id):
    try:
        with _lock:
            entry = _steps.get(chat_id)
            if entry is None:
                return None
            if _now() - entry[1] > STEP_LIFETIME_SECONDS:
                del _steps[chat_id]
                return None
            return entry[0]
    except Exception:
        return None


def clear(chat_id):
    try:
        with _lock:
            _steps.pop(chat_id, None)
    except Exception:
        pass


def tool_started(chat, tool_name):
    """Show the step for this tool. A tool without a label changes nothing."""
    set_step(chat, TOOL_LABELS.get(tool_name))


def writing(chat):
    set_step(chat, WRITING_LABEL)


def run_and_clear(chat, function):
    """Run function(chat) and always clear the step afterwards, even after an error."""
    try:
        return function(chat)
    finally:
        clear(getattr(chat, "id", None))
