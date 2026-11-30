from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Make an existing user an admin (or use --remove to make them a normal user again)"

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--remove", action="store_true", help="Remove admin rights")

    def handle(self, *args, **options):
        User = get_user_model()
        user = User.objects.filter(username__iexact=options["username"]).first()
        if user is None:
            raise CommandError(f'No user named "{options["username"]}".')
        user.is_staff = not options["remove"]
        user.save()
        role = "a normal user" if options["remove"] else "an admin"
        self.stdout.write(self.style.SUCCESS(f'"{user.username}" is now {role}.'))
