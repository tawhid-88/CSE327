import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from pabx_directory.models import Contact, Department

DEFAULT_DATA_FILE = (
    Path(__file__).resolve().parents[2] / "data" / "nsu_pabx_directory.json"
)


class Command(BaseCommand):
    help = "Parse a PABX directory JSON file and seed Department and Contact rows into MySQL."

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            type=str,
            default=str(DEFAULT_DATA_FILE),
            help="Path to the JSON file containing departments and contacts.",
        )
        parser.add_argument(
            "--clear",
            action="store_true",
            help="Delete existing PABX departments and contacts before seeding.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        json_path = Path(options["file"])
        if not json_path.exists():
            raise CommandError(f"JSON data file not found: {json_path}")

        try:
            payload = json.loads(json_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise CommandError(f"Invalid JSON in {json_path}: {exc}") from exc

        if options["clear"]:
            Contact.objects.all().delete()
            Department.objects.all().delete()
            self.stdout.write(self.style.WARNING("Cleared existing PABX directory records."))

        dept_created = 0
        contact_created = 0
        contact_updated = 0

        # Supports both { "departments": [...] } nested format and flat [...] contact list format
        if isinstance(payload, dict) and isinstance(payload.get("departments"), list):
            for dept_entry in payload["departments"]:
                dept_name = (dept_entry.get("name") or "").strip()
                category = (dept_entry.get("category") or Department.Category.ADMINISTRATIVE).strip()
                if not dept_name:
                    continue

                department, created = Department.objects.update_or_create(
                    name=dept_name,
                    defaults={"category": category},
                )
                if created:
                    dept_created += 1

                for item in dept_entry.get("contacts", []):
                    created_flag, updated_flag = self._upsert_contact(department, item)
                    contact_created += int(created_flag)
                    contact_updated += int(updated_flag)

        elif isinstance(payload, list):
            for item in payload:
                dept_name = (item.get("department") or "").strip()
                category = (item.get("category") or Department.Category.ADMINISTRATIVE).strip()
                if not dept_name:
                    continue

                department, created = Department.objects.update_or_create(
                    name=dept_name,
                    defaults={"category": category},
                )
                if created:
                    dept_created += 1

                created_flag, updated_flag = self._upsert_contact(department, item)
                contact_created += int(created_flag)
                contact_updated += int(updated_flag)
        else:
            raise CommandError(
                "Unsupported JSON format. Expected {'departments': [...]} or a list of contact objects."
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"PABX seeding complete: {dept_created} departments created, "
                f"{contact_created} contacts created, {contact_updated} contacts updated."
            )
        )

    def _upsert_contact(self, department, item):
        name = (item.get("name") or "").strip()
        if not name:
            return False, False

        designation = (item.get("designation") or "").strip()
        extension = (item.get("extension_number") or "").strip()

        existing = Contact.objects.filter(
            department=department,
            name=name,
            designation=designation,
            extension_number=extension,
        ).first()

        if existing:
            return False, False

        Contact.objects.create(
            department=department,
            name=name,
            designation=designation,
            extension_number=extension,
        )
        return True, False
