from django.urls import path

from .views import (
    AdminLinkableUserListView,
    FacultyDepartmentListView,
    FacultyDetailView,
    FacultyListCreateView,
    FacultyMeView,
    MyOfficeInfoView,
)

urlpatterns = [
    path("me/", FacultyMeView.as_view(), name="faculty-hours-me"),
    path("me/office/", MyOfficeInfoView.as_view(), name="faculty-hours-my-office"),
    path("departments/", FacultyDepartmentListView.as_view(), name="faculty-hours-departments"),
    path("faculty/", FacultyListCreateView.as_view(), name="faculty-hours-list-create"),
    path("faculty/<int:pk>/", FacultyDetailView.as_view(), name="faculty-hours-detail"),
    path("admin/users/", AdminLinkableUserListView.as_view(), name="faculty-hours-admin-users"),
]
