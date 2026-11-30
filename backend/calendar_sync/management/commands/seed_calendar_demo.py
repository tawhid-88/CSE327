"""
Creates demo users and imports the built-in SAMPLE announcements through the real import
pipeline. Dates are relative to today. Safe to run repeatedly (imports are idempotent).

    python manage.py seed_calendar_demo            # add sample data
    python manage.py seed_calendar_demo --reset    # wipe the demo users' data first
"""
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError

from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services.email_providers.sample import SampleProvider
from calendar_sync.services.extraction import FixtureExtractor
from calendar_sync.services.importer import import_announcement


class Command(BaseCommand):
    help = "Seed SAMPLE (demo) announcements and events."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete the demo users' calendar data first.")

    def handle(self, *args, **options):
        call_command("seed_calendar_accounts", stdout=self.stdout, stderr=self.stderr)
        User = get_user_model()
        student = User.objects.get(username="demo_student")
        admin = User.objects.get(username="demo_admin")
        if options["reset"]:
            CalendarEvent.objects.filter(owner__in=[student, admin]).delete()
            Announcement.objects.filter(owner__in=[student, admin]).delete()

        provider = SampleProvider()
        extractor = FixtureExtractor(provider.fixtures())  # always offline: uses built-in fixtures
        for user, visibility in ((admin, "university"), (student, "private")):
            for message in provider.fetch_messages(user):
                try:
                    result = import_announcement(user=user, data=message, extractor=extractor, visibility=visibility)
                except Exception as exc:  # noqa: BLE001
                    raise CommandError(f"Seeding failed for '{message.subject}': {exc}") from exc
                label = "duplicate (skipped)" if result.duplicate_announcement else f"{result.imported} event(s)"
                self.stdout.write(f"  [{user.username}] {message.subject}: {label}")

        self.stdout.write(self.style.SUCCESS("Done. SAMPLE data only."))
