from django.db.models import Count, Q
from rest_framework import permissions, viewsets

from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAdminRole, IsAuthenticatedAndPasswordSet

from .models import Contact, Department
from .serializers import ContactSerializer, DepartmentSerializer


class DirectoryAccessMixin:
    """Allows authenticated campus users to read directory entries and admins to manage them."""

    authentication_classes = [SessionAuthNoCsrf]

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [IsAuthenticatedAndPasswordSet()]
        return [IsAdminRole()]


class DepartmentViewSet(DirectoryAccessMixin, viewsets.ModelViewSet):
    """API endpoint for listing and filtering campus departments."""

    serializer_class = DepartmentSerializer

    def get_queryset(self):
        queryset = Department.objects.annotate(contact_count=Count("contacts"))
        category = (self.request.query_params.get("category") or "").strip()
        search = (self.request.query_params.get("search") or "").strip()

        if category:
            queryset = queryset.filter(category__iexact=category)
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(category__icontains=search)
            )
        return queryset.order_by("category", "name")


class ContactViewSet(DirectoryAccessMixin, viewsets.ModelViewSet):
    """API endpoint for PABX contacts supporting global search and department/category filtering."""

    serializer_class = ContactSerializer

    def get_queryset(self):
        queryset = Contact.objects.select_related("department").all()
        search = (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip()
        department = (self.request.query_params.get("department") or "").strip()
        category = (self.request.query_params.get("category") or "").strip()

        if department:
            if department.isdigit():
                queryset = queryset.filter(department_id=int(department))
            else:
                queryset = queryset.filter(department__name__iexact=department)

        if category:
            queryset = queryset.filter(department__category__iexact=category)

        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(designation__icontains=search)
                | Q(extension_number__icontains=search)
                | Q(department__name__icontains=search)
            )

        return queryset.order_by("department__name", "id")
