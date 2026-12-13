from django.urls import path

from .views import (
    AcademicBaselineView,
    CgpaSummaryView,
    CourseDetailView,
    CourseListView,
    CurriculumImportView,
    CurriculumProgressView,
    DegreeProgramCurriculumView,
    DegreeProgramDetailView,
    DegreeProgramListView,
    DegreeProgramManageView,
    EligibilityView,
    MyCourseRecordDetailView,
    MyCourseRecordListCreateView,
    ProgramProfileView,
    TargetGpaView,
    TermPlanView,
    WhatIfView,
)

urlpatterns = [
    path("me/", CgpaSummaryView.as_view(), name="cgpa-me"),
    path("records/", MyCourseRecordListCreateView.as_view(), name="cgpa-records"),
    path("records/<int:pk>/", MyCourseRecordDetailView.as_view(), name="cgpa-record-detail"),
    path("courses/", CourseListView.as_view(), name="cgpa-courses"),
    path("courses/<int:pk>/", CourseDetailView.as_view(), name="cgpa-course-detail"),
    path("eligibility/", EligibilityView.as_view(), name="cgpa-eligibility"),
    path("target/", TargetGpaView.as_view(), name="cgpa-target"),
    path("programs/", DegreeProgramListView.as_view(), name="cgpa-programs"),
    path(
        "programs/<str:code>/",
        DegreeProgramDetailView.as_view(),
        name="cgpa-program-detail",
    ),
    path(
        "programs/<str:code>/manage/",
        DegreeProgramManageView.as_view(),
        name="cgpa-program-manage",
    ),
    path(
        "programs/<str:code>/curriculum/",
        DegreeProgramCurriculumView.as_view(),
        name="cgpa-program-curriculum",
    ),
    path(
        "curriculum/import/",
        CurriculumImportView.as_view(),
        name="cgpa-curriculum-import",
    ),
    path("profile/", ProgramProfileView.as_view(), name="cgpa-profile"),
    path("progress/", CurriculumProgressView.as_view(), name="cgpa-progress"),
    path("baseline/", AcademicBaselineView.as_view(), name="cgpa-baseline"),
    path("plan/", TermPlanView.as_view(), name="cgpa-plan"),
    path("simulate/", WhatIfView.as_view(), name="cgpa-simulate"),
]
