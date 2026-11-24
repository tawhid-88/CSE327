"""Create the local demo accounts used by the standalone calendar module."""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

DEMO_PASSWORD = "demo12345"


class Command(BaseCommand):
    help = "Create or refresh the local calendar demo accounts."

    def handle(self, *args, **options):
        User = get_user_model()
        student, _ = User.objects.get_or_create(username="demo_student")
        admin, _ = User.objects.get_or_create(username="demo_admin", defaults={"is_staff": True})
        for user in (student, admin):
            user.set_password(DEMO_PASSWORD)
            user.is_staff = user.username == "demo_admin"
            user.save()

        self.stdout.write(self.style.SUCCESS(
            f"Demo accounts ready. Log in as demo_student or demo_admin, password: {DEMO_PASSWORD}"
        ))
