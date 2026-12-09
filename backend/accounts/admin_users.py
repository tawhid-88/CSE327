import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError
from django.db.models import ProtectedError, Q, RestrictedError
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .permissions import IsAdminRole
from .profile_picture import profilePictureAddress
from .views import USERNAME_PATTERN
from .wait_for_id import waitForIdNeeded

User = get_user_model()

# letters, numbers and hyphens, 3 to 50 characters
STUDENT_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{3,50}$")


def adminUserError(message, http_status=status.HTTP_400_BAD_REQUEST):
    return Response({"error": message}, status=http_status)


def adminUserRow(user):
    """What the admin page may see about one user."""
    return {
        "id": user.id,
        "name": user.name,
        "username": user.username,
        "email": user.email or "",
        "student_id": user.student_id or "",
        "picture": profilePictureAddress(user),
        "is_admin": user.is_staff,
        "is_active": user.is_active,
        "waiting_for_id": waitForIdNeeded(user),
        "pending_username": user.pending_username,
    }


class AdminUserPagination(PageNumberPagination):
    page_size = 15


class AdminUserListView(APIView):
    """GET /api/accounts/admin/users/?search=...&no_id=1&page=2 (admins only)."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        users = User.objects.all().order_by("-date_joined", "-id")
        search = (request.query_params.get("search") or "").strip()
        if search:
            users = users.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(username__icontains=search)
                | Q(student_id__icontains=search)
            )
        if request.query_params.get("no_id") == "1":
            users = users.filter(is_staff=False, student_id="")  # students waiting for an ID
        if request.query_params.get("has_request") == "1":
            users = users.exclude(pending_username="")  # users who asked for a new username

        paginator = AdminUserPagination()
        page = paginator.paginate_queryset(users, request)
        return paginator.get_paginated_response([adminUserRow(u) for u in page])


class AdminUserDetailView(APIView):
    """PATCH /api/accounts/admin/users/<id>/ : an admin changes name, ID, username, email or turns the account on or off.
    DELETE /api/accounts/admin/users/<id>/ : an admin deletes another user (never an admin, never themselves)."""

    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        target = User.objects.filter(pk=pk).first()
        if target is None:
            return adminUserError("User not found.", status.HTTP_404_NOT_FOUND)

        data = request.data
        changes = {}

        if "name" in data:
            name = " ".join(str(data["name"] or "").split())
            if not name:
                return adminUserError("Name cannot be empty.")
            if len(name) > 200:
                return adminUserError("That name is too long.")
            changes["name"] = name

        if "student_id" in data:
            student_id = str(data["student_id"] or "").strip()
            if student_id:  # an empty value clears the ID (the student waits for a new one)
                if not STUDENT_ID_PATTERN.match(student_id):
                    return adminUserError("The ID can only use letters, numbers and hyphens (3 to 50 characters).")
                other = User.objects.filter(student_id__iexact=student_id).exclude(pk=target.pk).first()
                if other:
                    return adminUserError(f"This ID is already used by {other.name or other.username}.")
            changes["student_id"] = student_id

        if "username" in data:
            username = str(data["username"] or "").strip().lower()
            if not USERNAME_PATTERN.match(username):
                return adminUserError("Username must be 3 to 30 letters, numbers, dots or underscores.")
            if User.objects.filter(username__iexact=username).exclude(pk=target.pk).exists():
                return adminUserError("That username is already taken.")
            changes["username"] = username

        if "email" in data:
            email = str(data["email"] or "").strip().lower()
            if not email:
                if not target.is_staff:
                    return adminUserError("Email cannot be empty.")
                changes["email"] = None
            else:
                try:
                    validate_email(email)
                except ValidationError:
                    return adminUserError("That email is not valid.")
                allowed = settings.SIGNUP_EMAIL_DOMAIN  # empty means any domain
                if allowed and email.rpartition("@")[2] != allowed:
                    return adminUserError(f"Please use an @{allowed} email.")
                if User.objects.filter(email__iexact=email).exclude(pk=target.pk).exists():
                    return adminUserError("This email is already used by another account.")
                changes["email"] = email

        if "is_active" in data:
            wanted = data["is_active"]
            if isinstance(wanted, str):
                wanted = {"true": True, "false": False}.get(wanted.strip().lower())
            if not isinstance(wanted, bool):
                return adminUserError("is_active must be true or false.")
            if wanted is False:
                if target.pk == request.user.pk:
                    return adminUserError("You cannot turn off your own account.", status.HTTP_403_FORBIDDEN)
                if target.is_staff or target.is_superuser:
                    return adminUserError("An admin account cannot be turned off here.", status.HTTP_403_FORBIDDEN)
            changes["is_active"] = wanted

        for field, value in changes.items():
            setattr(target, field, value)
        try:
            target.save()
        except IntegrityError:
            return adminUserError("Could not save. Please try again.")
        return Response(adminUserRow(target))

    def delete(self, request, pk):
        target = User.objects.filter(pk=pk).first()
        if target is None:
            return adminUserError("User not found.", status.HTTP_404_NOT_FOUND)
        if target.pk == request.user.pk:
            return adminUserError("You cannot delete your own account.", status.HTTP_403_FORBIDDEN)
        if target.is_staff or target.is_superuser:
            return adminUserError("An admin account cannot be deleted.", status.HTTP_403_FORBIDDEN)
        try:
            target.delete()
        except (ProtectedError, RestrictedError):
            return adminUserError("This account still has data that blocks deletion.", status.HTTP_409_CONFLICT)
        return Response(status=status.HTTP_204_NO_CONTENT)
