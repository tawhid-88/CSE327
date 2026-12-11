"""One shared "skip this model for a while" list.

The AI Guidance chat, the calendar import (pictures and PDFs), the picture reader
and the pasted-text reader all use it, because Google counts the limit per model for
the whole project: a model that is out of quota in one place is out everywhere.
Kept in memory only, so it starts empty after a server restart.
"""
import time

COOLDOWN_QUOTA_SECONDS = 600      # limit reached (429)
COOLDOWN_NOT_FOUND_SECONDS = 600  # the model name does not exist (404)
COOLDOWN_OTHER_SECONDS = 60       # timeout, overloaded, other errors

cooldown_until = {}  # model name -> time.monotonic() when it may be tried again


def cooldown_for(error):
    """How long to skip a model after this error. 0 means do not skip it."""
    code = getattr(error, "code", None)
    text = str(error).lower()
    if code == 429 or "429" in text or "resource_exhausted" in text or "quota" in text:
        return COOLDOWN_QUOTA_SECONDS
    if code == 404:
        return COOLDOWN_NOT_FOUND_SECONDS
    if code == 400:
        return 0  # a bad request is about the request (for example a strange file), not the model
    return COOLDOWN_OTHER_SECONDS


def mark_failed(model, error):
    """Skip this model for a while. Returns the number of seconds (0 = nothing was set)."""
    seconds = cooldown_for(error)
    if seconds > 0:
        cooldown_until[model] = time.monotonic() + seconds
    return seconds


def order(models):
    """The models that may be tried now, in the same order. If all are skipped, all are returned."""
    now = time.monotonic()
    ready = [m for m in models if cooldown_until.get(m, 0) <= now]
    return ready or list(models)
