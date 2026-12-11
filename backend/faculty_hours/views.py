from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAdminRole, IsAuthenticatedAndPasswordSet
from pabx_directory.models import Department

from .models import FacultyProfile
from .permissions import IsFacultyMember, resolve_user_role
from .serializers import (
    AdminFacultyWriteSerializer,
    FacultyDepartmentSerializer,
    FacultyProfileSerializer,
    FacultySelfUpdateSerializer,
    department_short_name,
    replace_office_hours,
)

User = get_user_model()

SHARED_AUTH_CLASSES = [SessionAuthNoCsrf, JWTAuthentication]

FORBIDDEN_FACULTY_FIELDS = {
    "id",
    "user",
    "user_id",
    "department",
    "department_id",
    "email",
    "name",
    "is_active",
    "is_staff",
    "is_admin",
    "role",
}


def _first_serializer_error(errors) -> str:
    if isinstance(errors, list) and errors:
        return str(errors[0])
    if isinstance(errors, dict):
        for key, value in errors.items():
            msg = _first_serializer_error(value)
            if key in ("non_field_errors", "detail"):
                return msg
            return f"{key.replace('_', ' ')}: {msg}"
    return str(errors)


def _error_response(message: str, http_status: int, errors=None):
    payload = {"detail": message, "error": message}
    if errors is not None:
        payload["errors"] = errors
    return Response(payload, status=http_status)


def _fresh_profile_queryset():
    return FacultyProfile.objects.select_related("department", "user").prefetch_related("office_hours")


class FacultyMeView(APIView):
    """Return the authenticated user's role in Faculty Office Hours and linked profile if any."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        role, profile = resolve_user_role(request.user)
        return Response(
            {
                "role": role,
                "is_admin": request.user.is_staff,
                "is_faculty": profile is not None,
                "faculty_profile": FacultyProfileSerializer(profile).data if profile else None,
            }
        )


class FacultyDepartmentListView(APIView):
    """List departments dynamically from pabx_directory.Department."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        include_all_academic = request.query_params.get("include_all_academic") == "1"

        departments = (
            Department.objects.annotate(
                faculty_count=Count(
                    "faculty_profiles",
                    filter=Q(faculty_profiles__is_active=True),
                    distinct=True,
                )
            )
            .filter(Q(faculty_profiles__is_active=True) | Q(category=Department.Category.ACADEMIC))
            .distinct()
            .order_by("name")
        )

        rows = []
        for dept in departments:
            if not include_all_academic and dept.faculty_count == 0 and (
                dept.name.startswith("Dean Office,") or dept.name == "Office of the Graduate Studies"
            ):
                continue
            rows.append(dept)

        return Response(FacultyDepartmentSerializer(rows, many=True).data)


class FacultyListCreateView(APIView):
    """GET: searchable/filterable directory. POST: admin adds a faculty directory entry."""

    authentication_classes = SHARED_AUTH_CLASSES

    def get_permissions(self):
        if self.request.method == "GET":
            return [IsAuthenticatedAndPasswordSet()]
        return [IsAdminRole()]

    def get(self, request):
        queryset = _fresh_profile_queryset()
        include_inactive = request.query_params.get("include_inactive") == "1" and request.user.is_staff
        if not include_inactive:
            queryset = queryset.filter(is_active=True)

        search = (request.query_params.get("search") or request.query_params.get("q") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(initial__icontains=search)
                | Q(room_number__icontains=search)
                | Q(department__name__icontains=search)
            )

        department_param = (request.query_params.get("department") or "").strip()
        if department_param and department_param.lower() != "all":
            if department_param.isdigit():
                queryset = queryset.filter(department_id=int(department_param))
            else:
                matching_ids = [
                    d.id
                    for d in Department.objects.all()
                    if d.name.lower() == department_param.lower()
                    or department_short_name(d).lower() == department_param.lower()
                ]
                if matching_ids:
                    queryset = queryset.filter(department_id__in=matching_ids)
                else:
                    queryset = queryset.filter(department__name__icontains=department_param)

        queryset = queryset.order_by("name", "id")
        serializer = FacultyProfileSerializer(queryset, many=True)
        return Response({"results": serializer.data, "count": len(serializer.data)})

    def post(self, request):
        serializer = AdminFacultyWriteSerializer(data=request.data, context={"instance": None})
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )

        data = serializer.validated_data
        sessions = data.pop("office_hours", None)
        user_id = data.pop("user_id", None)

        try:
            with transaction.atomic():
                profile = FacultyProfile.objects.create(user_id=user_id, **data)
                if sessions is not None:
                    replace_office_hours(profile, sessions)
        except IntegrityError:
            return _error_response(
                "Could not save faculty entry due to a duplicate email or linked account.",
                status.HTTP_400_BAD_REQUEST,
            )

        fresh = _fresh_profile_queryset().get(pk=profile.pk)
        return Response(FacultyProfileSerializer(fresh).data, status=status.HTTP_201_CREATED)


class FacultyDetailView(APIView):
    """GET: retrieve one entry. PATCH/DELETE: admin updates or deactivates an entry."""

    authentication_classes = SHARED_AUTH_CLASSES

    def get_permissions(self):
        if self.request.method == "GET":
            return [IsAuthenticatedAndPasswordSet()]
        return [IsAdminRole()]

    def _get_object(self, request, pk):
        qs = _fresh_profile_queryset()
        if not request.user.is_staff:
            qs = qs.filter(is_active=True)
        return qs.filter(pk=pk).first()

    def get(self, request, pk):
        profile = self._get_object(request, pk)
        if profile is None:
            return _error_response("Faculty record not found.", status.HTTP_404_NOT_FOUND)
        return Response(FacultyProfileSerializer(profile).data)

    def patch(self, request, pk):
        profile = self._get_object(request, pk)
        if profile is None:
            return _error_response("Faculty record not found.", status.HTTP_404_NOT_FOUND)

        serializer = AdminFacultyWriteSerializer(data=request.data, context={"instance": profile})
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )

        data = serializer.validated_data
        sessions = data.pop("office_hours", None)
        has_user_id = "user_id" in data
        user_id = data.pop("user_id", None)

        try:
            with transaction.atomic():
                for field, value in data.items():
                    setattr(profile, field, value)
                if has_user_id:
                    profile.user_id = user_id
                profile.save()
                if sessions is not None:
                    replace_office_hours(profile, sessions)
        except IntegrityError:
            return _error_response(
                "Could not update faculty entry due to a duplicate email or linked account.",
                status.HTTP_400_BAD_REQUEST,
            )

        fresh = _fresh_profile_queryset().get(pk=profile.pk)
        return Response(FacultyProfileSerializer(fresh).data)

    def put(self, request, pk):
        return self.patch(request, pk)

    def delete(self, request, pk):
        profile = self._get_object(request, pk)
        if profile is None:
            return _error_response("Faculty record not found.", status.HTTP_404_NOT_FOUND)

        # Safe soft deactivation; never deletes the underlying accounts.User record.
        profile.is_active = False
        profile.save(update_fields=["is_active", "updated_at"])
        fresh = _fresh_profile_queryset().get(pk=profile.pk)
        return Response(FacultyProfileSerializer(fresh).data)


class MyOfficeInfoView(APIView):
    """GET/PATCH/PUT: authenticated faculty manages ONLY their own room, availability, and office hours."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsFacultyMember]

    def get(self, request):
        return Response(FacultyProfileSerializer(request.faculty_profile).data)

    def patch(self, request):
        if isinstance(request.data, dict):
            forbidden = sorted(FORBIDDEN_FACULTY_FIELDS.intersection(request.data.keys()))
            if forbidden:
                return _error_response(
                    f"Faculty members cannot modify restricted field(s): {', '.join(forbidden)}.",
                    status.HTTP_403_FORBIDDEN,
                )

        serializer = FacultySelfUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )

        profile = request.faculty_profile
        data = serializer.validated_data
        sessions = data.pop("office_hours", None)

        with transaction.atomic():
            updated_fields = []
            if "room_number" in data:
                profile.room_number = data["room_number"]
                updated_fields.append("room_number")
            if "is_available" in data:
                profile.is_available = data["is_available"]
                updated_fields.append("is_available")
            if updated_fields:
                updated_fields.append("updated_at")
                profile.save(update_fields=updated_fields)
            if sessions is not None:
                replace_office_hours(profile, sessions)

        fresh = _fresh_profile_queryset().get(pk=profile.pk)
        return Response(FacultyProfileSerializer(fresh).data)

    def put(self, request):
        return self.patch(request)


class AdminLinkableUserListView(APIView):
    """Admin helper endpoint listing existing accounts.User rows that can be linked to faculty profiles."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAdminRole]

    def get(self, request):
        search = (request.query_params.get("search") or "").strip()
        qs = User.objects.select_related("faculty_profile").order_by("name", "username")
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(username__icontains=search)
                | Q(email__icontains=search)
                | Q(student_id__icontains=search)
            )
        rows = []
        for u in qs[:50]:
            linked = getattr(u, "faculty_profile", None)
            rows.append(
                {
                    "id": u.id,
                    "username": u.username,
                    "name": u.name or u.username,
                    "email": u.email or "",
                    "student_id": u.student_id or "",
                    "linked_faculty_id": linked.id if linked else None,
                }
            )
        return Response(rows)
