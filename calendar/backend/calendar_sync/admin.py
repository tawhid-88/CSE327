from django.contrib import admin

from .models import Announcement, CalendarEvent


@admin.register(Announcement)
class AnnouncementAdmin(admin.ModelAdmin):
    list_display = ("subject", "sender_email", "source_type", "status", "owner", "created_at")
    list_filter = ("source_type", "status")


@admin.register(CalendarEvent)
class CalendarEventAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "start_at", "status", "visibility", "owner")
    list_filter = ("category", "status", "visibility")
