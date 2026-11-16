from rest_framework.permissions import IsAuthenticated

from .forgot_session import forgotPasswordNeeded


class IsAuthenticatedAndPasswordSet(IsAuthenticated):
    """Logged in AND not waiting to set a new password (after Forgot password)."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if forgotPasswordNeeded(request):
            self.message = "You must set a new password first."
            return False
        return True


class IsAdminRole(IsAuthenticatedAndPasswordSet):
    """Logged in, password set, AND an admin. The one shared admin check for every app."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if not request.user.is_staff:
            self.message = "Only admins can do this."
            return False
        return True