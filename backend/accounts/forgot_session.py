FORGOT_KEY = "must_set_new_password"


def forgotPasswordStart(request):
    """Remember, in this login session, that a new password must be set."""
    request.session[FORGOT_KEY] = True


def forgotPasswordNeeded(request):
    return bool(request.session.get(FORGOT_KEY))


def forgotPasswordClear(request):
    request.session.pop(FORGOT_KEY, None)
