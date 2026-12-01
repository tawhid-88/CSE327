from django.contrib import admin

from .models import Contact, Department


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ("name", "category")
    list_filter = ("category",)
    search_fields = ("name",)


@admin.register(Contact)
class ContactAdmin(admin.ModelAdmin):
    list_display = ("name", "designation", "extension_number", "department")
    list_filter = ("department__category", "department")
    search_fields = ("name", "designation", "extension_number", "department__name")
