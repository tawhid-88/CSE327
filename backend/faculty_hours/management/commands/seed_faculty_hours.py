import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from faculty_hours.models import FacultyOfficeHour, FacultyProfile
from faculty_hours.serializers import parse_time_value
from pabx_directory.models import Department

DEFAULT_ECE_FILE = Path(__file__).resolve().parents[2] / "data" / "nsu_ece_faculty.json"
PABX_DATA_FILE = (
    Path(settings.BASE_DIR) / "pabx_directory" / "data" / "nsu_pabx_directory.json"
)

NSU_ACADEMIC_DEPARTMENTS = [
    "Department of Electrical & Computer Engineering (ECE)",
    "Department of Civil & Environmental Engineering (DCEE)",
    "Department of Accounting & Finance",
    "Department of Management",
    "Department of Marketing & Int'l Business",
    "Department of Economics",
    "Department of Law",
    "Department of Pharmaceutical Sciences",
    "Department of Biochemistry and Biotechnology (BBT)",
    "Department of Environmental Science & Management (DESM)",
    "Department of English and Modern Languages",
    "Department of Architecture",
    "Department of Mathematics & Physics",
    "Department of Microbiology (MIC)",
    "Department of Public Health",
    "Department of Political Science & Sociology (PSS)",
    "Department of Media, Communication and Journalism (DMCJ)",
    "Department of History & Philosophy",
]


class Command(BaseCommand):
    help = (
        "Seed NSU academic departments (reusing pabx_directory.Department) and "
        "faculty directory records from one or more departments."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            type=str,
            default=str(DEFAULT_ECE_FILE),
            help="Path to the faculty JSON file.",
        )
        parser.add_argument(
            "--with-demo-accounts",
            action="store_true",
            help="Development only: create/update demo_student, demo_faculty, and demo_admin accounts.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        json_path = Path(options["file"])
        if not json_path.exists():
            raise CommandError(f"Faculty JSON file not found: {json_path}")

        try:
            payload = json.loads(json_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise CommandError(f"Invalid JSON in {json_path}: {exc}") from exc

        dept_names = list(NSU_ACADEMIC_DEPARTMENTS)
        if PABX_DATA_FILE.exists():
            try:
                pabx_payload = json.loads(PABX_DATA_FILE.read_text(encoding="utf-8"))
                for dept in pabx_payload.get("departments", []):
                    if dept.get("category") == Department.Category.ACADEMIC and dept.get("name"):
                        if dept["name"] not in dept_names:
                            dept_names.append(dept["name"])
            except json.JSONDecodeError:
                pass

        depts_created = 0
        for name in dept_names:
            _, created = Department.objects.get_or_create(
                name=name,
                defaults={"category": Department.Category.ACADEMIC},
            )
            if created:
                depts_created += 1

        department_payloads = payload.get("departments")
        if department_payloads is None:
            department_payloads = [
                {
                    "department": payload.get("department") or NSU_ACADEMIC_DEPARTMENTS[0],
                    "faculty": payload.get("faculty", []),
                }
            ]
        if not isinstance(department_payloads, list):
            raise CommandError("Faculty JSON 'departments' must be a list.")

        target_dept_name = payload.get("department") or NSU_ACADEMIC_DEPARTMENTS[0]
        target_dept, _ = Department.objects.get_or_create(
            name=target_dept_name,
            defaults={"category": Department.Category.ACADEMIC},
        )

        created_count = 0
        updated_count = 0
        for department_payload in department_payloads:
            if not isinstance(department_payload, dict):
                raise CommandError("Each faculty JSON department entry must be an object.")

            department_name = (department_payload.get("department") or "").strip()
            faculty_entries = department_payload.get("faculty", [])
            if not department_name:
                raise CommandError("Each faculty JSON department entry requires a department name.")
            if not isinstance(faculty_entries, list):
                raise CommandError(f"Faculty entries for {department_name} must be a list.")

            department, _ = Department.objects.get_or_create(
                name=department_name,
                defaults={"category": Department.Category.ACADEMIC},
            )

            for entry in faculty_entries:
                if not isinstance(entry, dict):
                    raise CommandError(f"Faculty entries for {department_name} must be objects.")

                email = (entry.get("email") or "").strip().lower() or None
                name = " ".join((entry.get("name") or "").split())
                if not name:
                    continue

                if email:
                    profile = FacultyProfile.objects.filter(email__iexact=email).first()
                else:
                    profile = FacultyProfile.objects.filter(
                        department=department,
                        name=name,
                        initial=(entry.get("initial") or "").strip(),
                    ).first()

                defaults = {
                    "department": department,
                    "name": name,
                    "initial": (entry.get("initial") or "").strip(),
                    "designation": (entry.get("designation") or "").strip(),
                    "email": email,
                    "room_number": (entry.get("room_number") or "").strip(),
                    "phone_ext": (entry.get("phone_ext") or "").strip(),
                    "is_available": bool(entry.get("is_available", True)),
                    "is_active": True,
                    "notes": (entry.get("notes") or "").strip(),
                }

                if profile is None:
                    profile = FacultyProfile.objects.create(**defaults)
                    created_count += 1
                else:
                    for field, value in defaults.items():
                        setattr(profile, field, value)
                    profile.save()
                    updated_count += 1

                # Seed schedules only when a record has none, preserving manual edits.
                if not profile.office_hours.exists() and entry.get("office_hours"):
                    FacultyOfficeHour.objects.bulk_create(
                        [
                            FacultyOfficeHour(
                                faculty=profile,
                                weekday=slot["weekday"],
                                start_time=parse_time_value(slot["start_time"], "start_time"),
                                end_time=parse_time_value(slot["end_time"], "end_time"),
                            )
                            for slot in entry["office_hours"]
                        ]
                    )

        if options["with_demo_accounts"]:
            self._ensure_demo_accounts(target_dept)

        self.stdout.write(
            self.style.SUCCESS(
                f"Faculty seeding complete: {depts_created} departments created, "
                f"{created_count} faculty created, {updated_count} faculty updated."
            )
        )

    def _ensure_demo_accounts(self, ece_dept):
        if not settings.DEBUG:
            raise CommandError("--with-demo-accounts is only permitted when DEBUG=True.")

        User = get_user_model()
        student, _ = User.objects.get_or_create(
            username="demo_student",
            defaults={"name": "Demo Student", "email": "demo.student@northsouth.edu", "student_id": "2410001042"},
        )
        if not student.student_id:
            student.student_id = "2410001042"
        student.is_staff = False
        student.set_password("demo1234")
        student.save()

        admin, _ = User.objects.get_or_create(
            username="demo_admin",
            defaults={"name": "Demo Admin", "email": "demo.admin@northsouth.edu", "is_staff": True},
        )
        admin.is_staff = True
        admin.set_password("demo1234")
        admin.save()

        faculty_user, _ = User.objects.get_or_create(
            username="demo_faculty",
            defaults={
                "name": "Dr. ASM Jahid Hasan",
                "email": "jahid.hasan12@northsouth.edu",
                "student_id": "FAC-1001",
            },
        )
        faculty_user.name = "Dr. ASM Jahid Hasan"
        faculty_user.student_id = "FAC-1001"
        faculty_user.is_staff = False
        faculty_user.set_password("demo1234")
        faculty_user.save()

        profile = FacultyProfile.objects.filter(email__iexact="jahid.hasan12@northsouth.edu").first()
        if profile is None:
            profile = FacultyProfile.objects.create(
                user=faculty_user,
                department=ece_dept,
                name="Dr. ASM Jahid Hasan",
                initial="AJH",
                designation="Assistant Professor",
                email="jahid.hasan12@northsouth.edu",
                room_number="SAC 1046A",
            )
        elif profile.user_id is None:
            profile.user = faculty_user
            profile.save(update_fields=["user"])

        self.stdout.write(
            self.style.WARNING(
                "Development demo accounts ready (password: demo1234): "
                "demo_student, demo_faculty (linked to Dr. ASM Jahid Hasan), demo_admin"
            )
        )
