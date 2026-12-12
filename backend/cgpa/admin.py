from django.contrib import admin

from .models import (
    Course,
    CoursePrerequisite,
    CurriculumCourse,
    DegreeProgram,
    GradeScaleEntry,
    PlannedCourse,
    ProgramRequirement,
    StudentAcademicBaseline,
    StudentCourseRecord,
    StudentProgram,
)


class CoursePrerequisiteInline(admin.TabularInline):
    model = CoursePrerequisite
    fk_name = "course"
    extra = 1


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("code", "title", "credits", "department", "is_active")
    list_filter = ("is_active", "department")
    search_fields = ("code", "title")
    inlines = [CoursePrerequisiteInline]


@admin.register(CoursePrerequisite)
class CoursePrerequisiteAdmin(admin.ModelAdmin):
    list_display = ("course", "prerequisite")
    search_fields = ("course__code", "prerequisite__code")
    list_select_related = ("course", "prerequisite")


@admin.register(GradeScaleEntry)
class GradeScaleEntryAdmin(admin.ModelAdmin):
    list_display = ("grade", "grade_point", "is_passing", "sort_order")
    list_filter = ("is_passing",)
    search_fields = ("grade",)


@admin.register(StudentCourseRecord)
class StudentCourseRecordAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "status", "grade", "term")
    list_filter = ("status", "term")
    search_fields = ("user__username", "user__student_id", "course__code")
    list_select_related = ("user", "course")


class ProgramRequirementInline(admin.TabularInline):
    model = ProgramRequirement
    extra = 1


class CurriculumCourseInline(admin.TabularInline):
    model = CurriculumCourse
    extra = 1
    autocomplete_fields = ("course",)


@admin.register(DegreeProgram)
class DegreeProgramAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name",
        "id_prefix",
        "degree_type",
        "total_credits",
        "catalog_year",
        "is_active",
        "curriculum_course_count",
    )
    list_filter = ("is_active", "degree_type", "catalog_year")
    search_fields = ("code", "name", "id_prefix")
    inlines = [ProgramRequirementInline, CurriculumCourseInline]

    @admin.display(description="Curriculum courses")
    def curriculum_course_count(self, obj):
        return obj.curriculum_courses.count()


@admin.register(StudentProgram)
class StudentProgramAdmin(admin.ModelAdmin):
    list_display = ("user", "program", "declared_at", "updated_at")
    list_filter = ("program",)
    search_fields = ("user__username", "user__student_id", "program__code")
    list_select_related = ("user", "program")

@admin.register(PlannedCourse)
class PlannedCourseAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "term", "updated_at")
    list_filter = ("term",)
    search_fields = ("user__username", "user__student_id", "course__code")
    list_select_related = ("user", "course")


@admin.register(StudentAcademicBaseline)
class StudentAcademicBaselineAdmin(admin.ModelAdmin):
    list_display = ("user", "credits_completed", "cgpa", "updated_at")
    search_fields = ("user__username", "user__student_id")
    list_select_related = ("user",)
