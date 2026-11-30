import time

SIGNUP_KEY = "signup"
SIGNUP_MAX_AGE = 30 * 60  # 30 minutes, in seconds


def signupStart(request, **data):
    """Save what Google told us (email, name, picture) for a new signup."""
    request.session[SIGNUP_KEY] = {**data, "started": time.time()}


def signupRead(request):
    """Return the signup data, or None if there is none or it is older than 30 minutes."""
    data = request.session.get(SIGNUP_KEY)
    if not data or time.time() - data["started"] > SIGNUP_MAX_AGE:
        request.session.pop(SIGNUP_KEY, None)
        return None
    return data


def signupClear(request):
    request.session.pop(SIGNUP_KEY, None)