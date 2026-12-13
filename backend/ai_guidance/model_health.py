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

# How long each model actually takes, learned from real answers.
# A model that keeps answering slowly is moved to the back of the queue, so the
# student waits for the fast one first. No extra request is made for this: the
# timing of a normal reply is enough.
_latency = {}       # model name -> average seconds for one reply
_LATENCY_WEIGHT = 0.3  # how much the newest reply counts (0 = never update, 1 = only the newest)

def record(model, seconds):
    """Remember how long this model took for a real answer."""
    try:
        seconds = max(0.0, float(seconds))
    except (TypeError, ValueError):
        return
    previous = _latency.get(model)
    if previous is None:
        _latency[model] = seconds
    else:
        _latency[model] = _LATENCY_WEIGHT * seconds + (1 - _LATENCY_WEIGHT) * previous

def average_seconds(model):
    """The learned average, or None when this model has not answered yet."""
    return _latency.get(model)

def reset_latency():
    """Forget every timing (tests, or a manual reset)."""
    _latency.clear()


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
    """The models that may be tried now, fastest first.

    A model with no timing yet is treated as average, so it is neither pushed
    to the front nor buried at the back. If all are skipped, all are returned
    in their declared order (something has to be tried).
    """
    now = time.monotonic()
    ready = [m for m in models if cooldown_until.get(m, 0) <= now]
    if not ready:
        return list(models)
    if not _latency:
        return ready  # nothing measured yet: keep the declared order
    known = list(_latency.values())
    neutral = sum(known) / len(known)
    return sorted(ready, key=lambda m: _latency.get(m, neutral))
