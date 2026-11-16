"""
Creates demo users and imports the built-in SAMPLE announcements through the real import
pipeline. Dates are relative to today. Safe to run repeatedly (imports are idempotent).

    python manage.py seed_calendar_demo            # add sample data
    python manage.py seed_calendar_demo --reset    # wipe the demo users' data first
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from calendar_sync.models import Announcement, CalendarEvent
from calendar_sync.services.email_providers.sample import SampleProvider
from calendar_sync.services.extraction import FixtureExtractor
from calendar_sync.services.importer import import_announcement

DEMO_PASSWORD = "demo12345"  # demo accounts only: never reuse this anywhere real


class Command(BaseCommand):
    help = "Seed SAMPLE (demo) announcements and events."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete the demo users' calendar data first.")

    def handle(self, *args, **options):
        User = get_user_model()
        student, _ = User.objects.get_or_create(username="demo_student")
        admin, _ = User.objects.get_or_create(username="demo_admin", defaults={"is_staff": True})
        for user in (student, admin):
            user.set_password(DEMO_PASSWORD)
            user.is_staff = user.username == "demo_admin"
            user.save()

        if options["reset"]:
            CalendarEvent.objects.filter(owner__in=[student, admin]).delete()
            Announcement.objects.filter(owner__in=[student, admin]).delete()

        provider = SampleProvider()
        extractor = FixtureExtractor(provider.fixtures())  # always offline: never calls Gemini
        for user, visibility in ((admin, "university"), (student, "private")):
            for message in provider.fetch_messages(user):
                try:
                    result = import_announcement(user=user, data=message, extractor=extractor, visibility=visibility)
                except Exception as exc:  # noqa: BLE001
                    raise CommandError(f"Seeding failed for '{message.subject}': {exc}") from exc
                label = "duplicate (skipped)" if result.duplicate_announcement else f"{result.imported} event(s)"
                self.stdout.write(f"  [{user.username}] {message.subject}: {label}")

        self.stdout.write(self.style.SUCCESS(
            f"Done. SAMPLE data only. Log in as demo_student or demo_admin, password: {DEMO_PASSWORD}"
        ))
