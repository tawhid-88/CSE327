import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from cgpa.models import Course, CoursePrerequisite, GradeScaleEntry
from cgpa.services import would_create_cycle
from pabx_directory.models import Department

DEFAULT_FILE = Path(__file__).resolve().parents[2] / "data" / "nsu_cse_courses.json"


class Command(BaseCommand):
    help = "Seed the NSU grading scale and course catalog (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(DEFAULT_FILE), help="Path to the catalog JSON file.")

    @transaction.atomic
    def handle(self, *args, **options):
        path = Path(options["file"])
        if not path.exists():
            raise CommandError(f"Catalog file not found: {path}")
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise CommandError(f"Invalid JSON in {path}: {exc}") from exc

        scale_rows = payload.get("grade_scale") or []
        course_rows = payload.get("courses") or []
        if not scale_rows or not course_rows:
            raise CommandError("Catalog JSON must contain both 'grade_scale' and 'courses'.")

        scale_created = scale_updated = 0
        for row in scale_rows:
            _, created = GradeScaleEntry.objects.update_or_create(
                grade=str(row["grade"]).strip().upper(),
                defaults={
                    "grade_point": row["grade_point"],
                    "is_passing": row.get("is_passing", True),
                    "sort_order": row.get("sort_order", 0),
                },
            )
            scale_created += int(created)
            scale_updated += int(not created)

        courses_created = courses_updated = 0
        for row in course_rows:
            code = "".join(str(row["code"]).split()).upper()
            defaults = {
                "title": row["title"],
                "credits": row.get("credits", 3),
                "description": row.get("description", ""),
                "is_active": True,
            }
            dept_name = row.get("department")
            if dept_name:
                department, _ = Department.objects.get_or_create(
                    name=dept_name,
                    defaults={"category": Department.Category.ACADEMIC},
                )
                defaults["department"] = department
            _, created = Course.objects.update_or_create(code=code, defaults=defaults)
            courses_created += int(created)
            courses_updated += int(not created)

        edges_created = edges_updated = 0
        for row in course_rows:
            course = Course.objects.get(code="".join(str(row["code"]).split()).upper())
            wanted = sorted({"".join(str(code).split()).upper() for code in row.get("prerequisites") or []})
            for code in wanted:
                prerequisite = Course.objects.filter(code=code).first()
                if prerequisite is None:
                    raise CommandError(f"{course.code} lists unknown prerequisite {code}.")
                if would_create_cycle(course, prerequisite):
                    raise CommandError(f"Prerequisite cycle detected: {course.code} -> {code}.")
            CoursePrerequisite.objects.filter(course=course).exclude(prerequisite__code__in=wanted).delete()
            for code in wanted:
                _, created = CoursePrerequisite.objects.get_or_create(
                    course=course,
                    prerequisite=Course.objects.get(code=code),
                )
                edges_created += int(created)
                edges_updated += int(not created)

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded CGPA data: "
                f"grade scale {scale_created} created / {scale_updated} updated, "
                f"courses {courses_created} created / {courses_updated} updated, "
                f"prerequisites {edges_created} created / {edges_updated} unchanged."
            )
        )
