from rest_framework.permissions import IsAuthenticated

from .forgot_session import forgotPasswordNeeded
from .wait_for_id import waitForIdNeeded


class IsAuthenticatedAndPasswordSet(IsAuthenticated):
    """Logged in, not waiting to set a new password, and (for students) has an ID."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if forgotPasswordNeeded(request):
            self.message = "You must set a new password first."
            return False
        if waitForIdNeeded(request.user):
            self.message = "Your student ID has not been added yet. Please wait for an admin."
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