from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

DEMO_USERS = [
    ("demo1", "demo1234", "demo1@demo.local", "Demo One"),
    ("demo2", "demo1234", "demo2@demo.local", "Demo Two"),
]


class Command(BaseCommand):
    help = "Create the two demo users for the AI Guidance chat"

    def handle(self, *args, **options):
        User = get_user_model()
        for username, password, email, name in DEMO_USERS:
            user, created = User.objects.get_or_create(username=username)
            user.email = email
            user.name = name
            user.set_password(password)
            user.save()
            state = "created" if created else "password reset"
            self.stdout.write(f"{username}: {state}")