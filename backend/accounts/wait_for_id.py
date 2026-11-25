def waitForIdNeeded(user):
    """True for a student (not an admin) who has no ID yet. An admin must add it."""
    if user.is_staff:
        return False
    return not (getattr(user, "student_id", "") or "").strip()