from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from notifications.models import Notification


class Command(BaseCommand):
    help = 'Delete notifications older than a number of days (default 90), read or unread.'

    def add_arguments(self, parser):
        parser.add_argument('--days', type=int, default=90, help='Delete notifications older than this many days.')
        parser.add_argument('--dry-run', action='store_true', help='Only print how many would be deleted.')

    def handle(self, *args, **options):
        days = options['days']
        if days < 1:
            raise CommandError('--days must be 1 or more.')
        cutoff = timezone.now() - timedelta(days=days)
        old = Notification.objects.filter(created_at__lt=cutoff)
        count = old.count()
        if options['dry_run']:
            self.stdout.write(
                f'{count} notification(s) older than {days} days would be deleted (dry run, nothing deleted).'
            )
            return
        old.delete()
        self.stdout.write(f'Deleted {count} notification(s) older than {days} days.')
