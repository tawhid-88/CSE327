from accounts.permissions import IsAuthenticatedAndPasswordSet

from .models import FacultyProfile


def get_active_faculty_profile(user):
    """Return the active FacultyProfile linked to an authenticated user, or None."""
    if not user or not user.is_authenticated:
        return None
    return (
        FacultyProfile.objects.select_related("department", "user")
        .prefetch_related("office_hours")
        .filter(user=user, is_active=True)
        .first()
    )


def resolve_user_role(user):
    """Derive the user's effective role strictly from server-side state."""
    if not user or not user.is_authenticated:
        return "anonymous", None
    profile = get_active_faculty_profile(user)
    if user.is_staff:
        return "admin", profile
    if profile is not None:
        return "faculty", profile
    return "student", None


class IsFacultyMember(IsAuthenticatedAndPasswordSet):
    """Allows authenticated faculty users who have an active linked FacultyProfile."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        profile = get_active_faculty_profile(request.user)
        if profile is None:
            self.message = "Only faculty members with an active directory profile can edit their office hours."
            return False
        request.faculty_profile = profile
        return True
