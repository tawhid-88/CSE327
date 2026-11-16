from getpass import getpass

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Quickly create a user or an admin (demo backdoor: only a free username is checked)"

    def handle(self, *args, **options):
        User = get_user_model()
        self.stdout.write("1. User\n2. Admin")
        choice = input("Choose: ").strip()
        if choice not in ("1", "2"):
            self.stderr.write("Please choose 1 or 2.")
            return

        username = input("Username: ").strip()
        if not username:
            self.stderr.write("Username cannot be empty.")
            return
        if User.objects.filter(username__iexact=username).exists():
            self.stderr.write(f'"{username}" is already taken.')
            return

        password = getpass("Password: ")
        if not password:
            self.stderr.write("Password cannot be empty.")
            return

        User.objects.create_user(username=username, password=password, is_staff=(choice == "2"))
        role = "admin" if choice == "2" else "user"
        self.stdout.write(self.style.SUCCESS(f'Created {role} "{username}".'))
