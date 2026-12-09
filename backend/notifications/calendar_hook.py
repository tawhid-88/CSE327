import logging
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models.signals import post_save, pre_save
from django.utils import timezone

from .models import Notification
from .services import notify_many

logger = logging.getLogger(__name__)

SOURCE = 'calendar'
LINK = '/calendar'
SINGLE_TITLE = 'New university event'
MERGED_TITLE = 'University calendar updated'
MERGED_TEXT = 'New events were added to the university calendar.'
MERGE_WINDOW = timedelta(minutes=5)


def _is_public(event, model):
    return event.visibility == model.Visibility.UNIVERSITY and event.status == model.Status.CONFIRMED


def _event_text(event):
    text = event.title or ''
    if event.start_at:
        try:
            local = timezone.localtime(event.start_at, ZoneInfo(settings.CALENDAR_TIME_ZONE))
            text = f"{text} - {local.strftime('%d %b %Y')}"
        except Exception:
            pass
    return text


def remember_old_state(sender, instance, raw=False, **kwargs):
    instance._notif_was_public = False
    if raw or not instance.pk:
        return
    try:
        old = sender.objects.filter(pk=instance.pk).values('visibility', 'status').first()
        if old:
            instance._notif_was_public = (
                old['visibility'] == sender.Visibility.UNIVERSITY
                and old['status'] == sender.Status.CONFIRMED
            )
    except Exception as exc:
        logger.warning('calendar notification state check failed: %s', exc)


def announce_university_event(sender, instance, raw=False, **kwargs):
    """Tell everyone when an event becomes university-wide and confirmed. Never breaks the save."""
    try:
        if raw or getattr(instance, '_notif_was_public', False) or not _is_public(instance, sender):
            return
        recent = Notification.objects.filter(
            source=SOURCE, link=LINK, title__in=[SINGLE_TITLE, MERGED_TITLE],
            created_at__gte=timezone.now() - MERGE_WINDOW,
        )
        if recent.exists():
            recent.update(title=MERGED_TITLE, text=MERGED_TEXT, is_read=False, created_at=timezone.now())
        else:
            users = get_user_model().objects.filter(is_active=True).exclude(pk=instance.owner_id)
            notify_many(users, SINGLE_TITLE, _event_text(instance), LINK, source=SOURCE)
    except Exception as exc:
        logger.warning('calendar notification failed: %s', exc)


def connect():
    model = apps.get_model('calendar_sync', 'CalendarEvent')
    pre_save.connect(remember_old_state, sender=model, dispatch_uid='notifications_calendar_pre_save')
    post_save.connect(announce_university_event, sender=model, dispatch_uid='notifications_calendar_post_save')
