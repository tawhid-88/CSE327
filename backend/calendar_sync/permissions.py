"""
Who may see / change which events. Keep ALL access rules in this one file.

  Private event       : visible + editable by its owner only.
  University event    : (published by staff) visible to every signed-in user once CONFIRMED;
                        editable only by staff.
  Rejected events     : visible to the owner on the detail page only, never in lists.
  Other users' data   : answered with 404 (not 403) so its existence is not revealed.
"""
from django.db.models import Q

from .models import Announcement, CalendarEvent


def visible_events(user):
    allowed = Q(owner=user) | Q(
        visibility=CalendarEvent.Visibility.UNIVERSITY, status=CalendarEvent.Status.CONFIRMED
    )
    if getattr(user, "is_staff", False):
        allowed |= Q(visibility=CalendarEvent.Visibility.UNIVERSITY)  # admins also see pending university events
    return CalendarEvent.objects.filter(allowed).select_related("announcement")


def can_edit_event(user, event: CalendarEvent) -> bool:
    if event.owner_id == user.id:
        return True
    return event.visibility == CalendarEvent.Visibility.UNIVERSITY and bool(user.is_staff)


def can_view_source(user, announcement: Announcement) -> bool:
    if announcement.owner_id == user.id:
        return True
    if getattr(user, "is_staff", False) and announcement.events.filter(
        visibility=CalendarEvent.Visibility.UNIVERSITY
    ).exists():
        return True
    return announcement.events.filter(
        visibility=CalendarEvent.Visibility.UNIVERSITY, status=CalendarEvent.Status.CONFIRMED
    ).exists()
