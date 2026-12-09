import logging

from .models import Notification
from django.db import transaction

logger = logging.getLogger(__name__)

TITLE_MAX = 120
TEXT_MAX = 300
LINK_MAX = 300
SOURCE_MAX = 40
BATCH_SIZE = 500


def _clip(value, size):
    return str(value or '').strip()[:size]


def _clip_source(value):
    return _clip(value, SOURCE_MAX).lower()


def notify(user, title, text='', link='', source=''):
    """Save one notification for one user. Never raises. Returns the row or None."""
    title = _clip(title, TITLE_MAX)
    user_id = getattr(user, 'pk', user)
    if not title or user_id is None:
        return None
    try:
        with transaction.atomic():
            return Notification.objects.create(
                user_id=user_id,
                title=title,
                text=_clip(text, TEXT_MAX),
                link=_clip(link, LINK_MAX),
                source=_clip_source(source),
            )
    except Exception as exc:
        logger.warning('notify failed: %s', exc)
        return None


def notify_many(users, title, text='', link='', source=''):
    """Save one notification per user in one batch. Never raises. Returns how many were saved."""
    title = _clip(title, TITLE_MAX)
    if not title or users is None:
        return 0
    try:
        if hasattr(users, 'values_list'):
            ids = list(users.values_list('pk', flat=True))
        else:
            ids = [getattr(u, 'pk', u) for u in users]
        ids = list(dict.fromkeys(i for i in ids if i is not None))
        if not ids:
            return 0
        text = _clip(text, TEXT_MAX)
        link = _clip(link, LINK_MAX)
        source = _clip_source(source)
        rows = [
            Notification(user_id=i, title=title, text=text, link=link, source=source)
            for i in ids
        ]
        with transaction.atomic():
            created = Notification.objects.bulk_create(rows, batch_size=BATCH_SIZE)
        return len(created)
    except Exception as exc:
        logger.warning('notify_many failed: %s', exc)
        return 0
