"""Load degree-program curricula from JSON files into the database.

Each file under ``cgpa/data/programs/`` describes one program: its credit
requirement, the requirement buckets that make up the degree, and which
catalog courses belong to each bucket.  Run ``seed_cgpa`` first so the course
catalog exists; this command only references course codes.

The command is idempotent: programs are matched by ``code``, requirements by
``(program, name)`` and curriculum entries by ``(program, course)``.  Anything
not present in the JSON file is removed from that program, so the file is the
single source of truth for the curriculum.

Validation and writing live in :mod:`cgpa.curriculum_import`, which the admin
API uses too — a curriculum that imports through the browser imports here, and
vice versa.
"""

import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from cgpa.curriculum_import import (
    CurriculumImportError,
    apply_curriculum,
    validate_curriculum,
)

DEFAULT_DIR = Path(__file__).resolve().parents[2] / "data" / "programs"


def load_curriculum(path):
    """Read one JSON file and return a validated curriculum."""
    if not path.exists():
        raise CommandError(f"Curriculum file not found: {path}")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise CommandError(f"Invalid JSON in {path}: {exc}") from exc
    try:
        return validate_curriculum(payload, label=str(path))
    except CurriculumImportError as exc:
        raise CommandError(str(exc)) from exc


def _resolve_files(options):
    if options.get("file"):
        return [Path(options["file"])]
    if not DEFAULT_DIR.exists():
        raise CommandError(f"Curriculum directory not found: {DEFAULT_DIR}")
    files = sorted(DEFAULT_DIR.glob("*.json"))
    if not files:
        raise CommandError(f"No curriculum JSON files found in {DEFAULT_DIR}")
    return files


class Command(BaseCommand):
    help = "Seed degree programs and their curricula from JSON (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            default=None,
            help=f"Path to one curriculum JSON file (default: every file in {DEFAULT_DIR}).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Validate every file and print a report without writing anything.",
        )

    def handle(self, *args, **options):
        files = _resolve_files(options)
        curricula = [load_curriculum(path) for path in files]

        codes = [item.program["code"] for item in curricula]
        duplicates = sorted({code for code in codes if codes.count(code) > 1})
        if duplicates:
            raise CommandError(
                f"Program code(s) {', '.join(duplicates)} appear in more than one file."
            )

        if options.get("dry_run"):
            for path, item in zip(files, curricula):
                program = item.program
                new_courses = len(item.new_courses or [])
                self.stdout.write(
                    f"[dry-run] {program['code']}: {program['name']} — "
                    f"{program['total_credits']} credits, "
                    f"{len(item.requirements)} requirements, "
                    f"{len(item.courses)} courses "
                    f"({path.name})"
                    + (
                        f" — would add {new_courses} course(s) to the catalog"
                        if new_courses
                        else ""
                    )
                )
            self.stdout.write(
                self.style.WARNING(
                    f"Dry run: validated {len(curricula)} program file(s); nothing written."
                )
            )
            return

        with transaction.atomic():
            report = [apply_curriculum(item) for item in curricula]

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded curriculum data: "
                f"programs {sum(r['program_created'] for r in report)} created / "
                f"{sum(not r['program_created'] for r in report)} updated, "
                f"requirements {sum(r['requirements_created'] for r in report)} created / "
                f"{sum(r['requirements_updated'] for r in report)} updated, "
                f"curriculum courses {sum(r['courses_created'] for r in report)} created / "
                f"{sum(r['courses_updated'] for r in report)} updated, "
                f"catalog courses {sum(r['catalog_courses_created'] for r in report)} created."
            )
        )
