from rest_framework.authentication import SessionAuthentication


class SessionAuthNoCsrf(SessionAuthentication):
    """Session login without the CSRF token check (keeps the demo simple)."""

    def enforce_csrf(self, request):
        return