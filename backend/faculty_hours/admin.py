from django.contrib import admin

from .models import FacultyOfficeHour, FacultyProfile


class FacultyOfficeHourInline(admin.TabularInline):
    model = FacultyOfficeHour
    extra = 1


@admin.register(FacultyProfile)
class FacultyProfileAdmin(admin.ModelAdmin):
    list_display = ("name", "initial", "department", "email", "room_number", "is_available", "is_active")
    list_filter = ("department", "is_available", "is_active")
    search_fields = ("name", "initial", "email", "room_number", "department__name")
    inlines = [FacultyOfficeHourInline]


@admin.register(FacultyOfficeHour)
class FacultyOfficeHourAdmin(admin.ModelAdmin):
    list_display = ("faculty", "weekday", "start_time", "end_time")
    list_filter = ("weekday", "faculty__department")
    search_fields = ("faculty__name", "faculty__email")
