"""Validate and apply a degree-program curriculum.

One implementation is shared by ``manage.py seed_curriculum`` (JSON files on
disk) and the admin API endpoint (JSON pasted by an administrator), so a
curriculum accepted in the browser is exactly one the seed command would
accept — and vice versa.

A curriculum payload looks like this::

    {
      "source_url": "https://www.northsouth.edu/...",
      "program": {"code": "BSCSE", "name": "...", "total_credits": 130, ...},
      "requirements": [{"name": "Core Courses", "kind": "core", "required_credits": 62}],
      "courses": [{"code": "CSE115", "requirement": "Core Courses"}]
    }

Validation is pure: it never touches the database except to check that the
course codes exist in the catalog.
"""

import json
from dataclasses import dataclass

from django.db import transaction

from cgpa.models import Course, CurriculumCourse, DegreeProgram, ProgramRequirement
from pabx_directory.models import Department

VALID_KINDS = {choice for choice, _ in ProgramRequirement.Kind.choices}
VALID_DEGREE_TYPES = {choice for choice, _ in DegreeProgram.DegreeType.choices}


class CurriculumImportError(ValueError):
    """A curriculum payload that cannot be imported. ``errors`` holds every problem found."""

    def __init__(self, errors, message=None):
        if isinstance(errors, str):
            errors = [errors]
        self.errors = list(errors)
        super().__init__(message or self.errors[0])


def normalize_code(value):
    return "".join(str(value or "").split()).upper()


def normalize_name(value):
    return " ".join(str(value or "").split())


@dataclass
class ValidatedCurriculum:
    """A curriculum payload that passed validation and is ready to write."""

    program: dict
    requirements: list
    courses: list
    source_url: str = ""
    verified: bool = False
    notes: str = ""
    new_courses: list = None

    def summary(self):
        """A JSON-safe description of what would be written, for the admin preview."""
        new_courses = self.new_courses or []
        return {
            "program": {
                "code": self.program["code"],
                "name": self.program["name"],
                "id_prefix": self.program.get("id_prefix", ""),
                "degree_type": self.program["degree_type"],
                "total_credits": self.program["total_credits"],
                "catalog_year": self.program["catalog_year"],
            },
            "source_url": self.source_url,
            "verified": self.verified,
            "requirements": [
                {
                    "name": row["name"],
                    "kind": row["kind"],
                    "required_credits": row["required_credits"],
                    "course_count": sum(
                        1 for course in self.courses
                        if course["requirement_name"] == row["name"]
                    ),
                }
                for row in self.requirements
            ],
            "course_count": len(self.courses),
            # Courses the curriculum lists that the catalog does not have yet.
            # They are created on import, so an administrator never has to add
            # them one by one in Django admin first.
            "new_courses": [row["code"] for row in new_courses],
        }


def parse_curriculum_text(raw, label="curriculum"):
    """Parse pasted JSON text into a dict, raising CurriculumImportError on bad JSON."""
    if isinstance(raw, dict):
        return raw
    if not isinstance(raw, str) or not raw.strip():
        raise CurriculumImportError(f"{label}: paste the curriculum JSON.")
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise CurriculumImportError(
            f"{label}: invalid JSON — {exc.msg} (line {exc.lineno}, column {exc.colno})."
        ) from exc
    if not isinstance(payload, dict):
        raise CurriculumImportError(f"{label}: the JSON must be an object.")
    return payload


def validate_curriculum(payload, label="curriculum"):
    """Validate a parsed curriculum payload and return a ValidatedCurriculum."""
    if not isinstance(payload, dict):
        raise CurriculumImportError(f"{label}: the file must contain a JSON object.")

    program = payload.get("program")
    if not isinstance(program, dict):
        raise CurriculumImportError(f"{label}: missing the 'program' object.")

    code = normalize_code(program.get("code"))
    if not code:
        raise CurriculumImportError(f"{label}: 'program.code' is required.")
    name = normalize_name(program.get("name"))
    if not name:
        raise CurriculumImportError(f"{label}: 'program.name' is required.")

    # The trailing two digits of an NSU student ID identify the program
    # (42 = CSE); optional, but digits only when given.
    id_prefix = "".join(str(program.get("id_prefix") or "").split())
    if id_prefix and not id_prefix.isdigit():
        raise CurriculumImportError(
            f"{label}: 'program.id_prefix' must be digits only."
        )
    if id_prefix and len(id_prefix) != 2:
        raise CurriculumImportError(
            f"{label}: 'program.id_prefix' must be exactly two digits — the last "
            "two digits of the NSU student ID, e.g. \"42\"."
        )
    if id_prefix:
        # One code selects one program, otherwise the ID match is ambiguous.
        clash = DegreeProgram.objects.filter(id_prefix=id_prefix, is_active=True)
        clash = clash.exclude(code__iexact=code)
        other = clash.first()
        if other is not None:
            raise CurriculumImportError(
                f"{label}: department code {id_prefix} already selects {other.code}. "
                "Clear it there first."
            )

    degree_type = str(program.get("degree_type") or "other").strip().lower()
    if degree_type not in VALID_DEGREE_TYPES:
        raise CurriculumImportError(
            f"{label}: unknown degree_type {degree_type!r}; "
            f"expected one of {sorted(VALID_DEGREE_TYPES)}."
        )

    raw_total = program.get("total_credits")
    total_credits = None
    if raw_total not in (None, ""):
        try:
            total_credits = int(raw_total)
        except (TypeError, ValueError):
            raise CurriculumImportError(
                f"{label}: 'program.total_credits' must be a whole number."
            ) from None
        if total_credits <= 0:
            raise CurriculumImportError(f"{label}: 'program.total_credits' must be positive.")

    requirements_raw = payload.get("requirements")
    if not isinstance(requirements_raw, list) or not requirements_raw:
        raise CurriculumImportError(f"{label}: 'requirements' must be a non-empty list.")

    requirements = []
    seen_names = set()
    open_credit_count = 0
    for index, row in enumerate(requirements_raw):
        if not isinstance(row, dict):
            raise CurriculumImportError(
                f"{label}: requirement #{index + 1} must be an object."
            )
        req_name = normalize_name(row.get("name"))
        if not req_name:
            raise CurriculumImportError(
                f"{label}: requirement #{index + 1} is missing a name."
            )
        key = req_name.casefold()
        if key in seen_names:
            raise CurriculumImportError(f"{label}: duplicate requirement name {req_name!r}.")
        seen_names.add(key)

        kind = str(row.get("kind") or "other").strip().lower()
        if kind not in VALID_KINDS:
            raise CurriculumImportError(
                f"{label}: requirement {req_name!r} has unknown kind {kind!r}; "
                f"expected one of {sorted(VALID_KINDS)}."
            )
        open_credit_count += int(kind == ProgramRequirement.Kind.OPEN_CREDIT.value)

        try:
            required_credits = int(row.get("required_credits", 0))
        except (TypeError, ValueError):
            raise CurriculumImportError(
                f"{label}: requirement {req_name!r} has a non-numeric required_credits."
            ) from None
        if required_credits < 0:
            raise CurriculumImportError(
                f"{label}: requirement {req_name!r} has negative credits."
            )
        try:
            sort_order = int(row.get("sort_order", 0))
        except (TypeError, ValueError):
            raise CurriculumImportError(
                f"{label}: requirement {req_name!r} has a non-numeric sort_order."
            ) from None

        requirements.append(
            {
                "name": req_name,
                "kind": kind,
                "required_credits": required_credits,
                "sort_order": sort_order,
            }
        )

    if open_credit_count > 1:
        raise CurriculumImportError(
            f"{label}: a program can have at most one Open Credit requirement "
            f"(found {open_credit_count})."
        )

    bucket_total = sum(req["required_credits"] for req in requirements)
    if total_credits is None:
        # Convenience for the admin form: the bucket credits are the degree total.
        total_credits = bucket_total
        if total_credits <= 0:
            raise CurriculumImportError(
                f"{label}: requirement credits add up to 0; set required_credits "
                "or program.total_credits."
            )
    elif bucket_total != total_credits:
        raise CurriculumImportError(
            f"{label}: requirement credits sum to {bucket_total} "
            f"but program.total_credits is {total_credits}."
        )

    by_name = {req["name"].casefold(): req["name"] for req in requirements}

    raw_courses = payload.get("courses") or []
    if not isinstance(raw_courses, list):
        raise CurriculumImportError(f"{label}: 'courses' must be a list.")
    courses_raw = list(raw_courses)

    # Compact form: a requirement may carry its own course list, which is how
    # the admin form builds a payload (one bucket, then its codes). Expand those
    # into the flat course rows the writer uses.
    for row in requirements_raw:
        bucket_courses = row.get("courses")
        if bucket_courses is None:
            continue
        if not isinstance(bucket_courses, list):
            raise CurriculumImportError(
                f"{label}: requirement {row.get('name')!r} has a non-list 'courses'."
            )
        for entry in bucket_courses:
            if isinstance(entry, str):
                courses_raw.append({"code": entry, "requirement": row.get("name")})
            elif isinstance(entry, dict):
                courses_raw.append({**entry, "requirement": row.get("name")})
            else:
                raise CurriculumImportError(
                    f"{label}: requirement {row.get('name')!r} has a course entry "
                    "that is neither a code nor an object."
                )

    courses = []
    new_courses = []
    seen_course_codes = set()
    known_codes = set(Course.objects.values_list("code", flat=True))
    for index, row in enumerate(courses_raw):
        if not isinstance(row, dict):
            raise CurriculumImportError(f"{label}: course #{index + 1} must be an object.")
        course_code = normalize_code(row.get("code"))
        if not course_code:
            raise CurriculumImportError(f"{label}: course #{index + 1} is missing a code.")
        if course_code in seen_course_codes:
            raise CurriculumImportError(
                f"{label}: course {course_code} appears more than once."
            )
        seen_course_codes.add(course_code)

        bucket = normalize_name(row.get("requirement"))
        if not bucket:
            raise CurriculumImportError(
                f"{label}: course {course_code} is missing its 'requirement' bucket."
            )
        canonical_bucket = by_name.get(bucket.casefold())
        if not canonical_bucket:
            raise CurriculumImportError(
                f"{label}: course {course_code} references unknown requirement {bucket!r}."
            )

        if course_code not in known_codes:
            # A real curriculum lists far more courses than any starter
            # catalog. Rather than make an administrator add each one in
            # Django admin first, create it here from the curriculum row (which
            # may carry a title and credits) and report it in the preview.
            try:
                credits = int(row.get("credits", 3))
            except (TypeError, ValueError):
                credits = 3
            if credits < 0:
                credits = 0
            new_courses.append(
                {
                    "code": course_code,
                    "title": normalize_name(row.get("title"))[:200] or course_code,
                    "credits": credits,
                }
            )
            known_codes.add(course_code)

        courses.append(
            {
                "code": course_code,
                "requirement_name": canonical_bucket,
                "is_required": bool(row.get("is_required", True)),
                "note": str(row.get("note") or "").strip()[:200],
            }
        )

    source_url = str(payload.get("source_url") or program.get("source_url") or "").strip()
    validated = ValidatedCurriculum(
        program={
            "code": code,
            "name": name,
            "id_prefix": id_prefix,
            "degree_type": degree_type,
            "department_name": normalize_name(program.get("department")),
            "total_credits": total_credits,
            "catalog_year": str(program.get("catalog_year") or "").strip()[:20],
            "source_url": source_url,
            "notes": str(program.get("notes") or payload.get("notes") or "").strip()[:500],
            "is_active": bool(program.get("is_active", True)),
        },
        requirements=requirements,
        courses=courses,
        source_url=source_url,
        verified=bool(payload.get("verified", False)),
        notes=str(payload.get("notes") or "").strip()[:500],
        new_courses=new_courses,
    )
    return validated


@transaction.atomic
def apply_curriculum(validated):
    """Write a validated curriculum, replacing that program's old requirements.

    Returns a report dict with ``created``/``updated`` counts for the program,
    its requirements and its curriculum courses.
    """
    program_data = dict(validated.program)
    department_name = program_data.pop("department_name")
    if department_name:
        department, _ = Department.objects.get_or_create(
            name=department_name,
            defaults={"category": Department.Category.ACADEMIC},
        )
        program_data["department"] = department
    else:
        program_data["department"] = None

    program, program_created = DegreeProgram.objects.update_or_create(
        code=program_data.pop("code"),
        defaults=program_data,
    )

    requirements = {}
    req_created = req_updated = 0
    for row in validated.requirements:
        requirement, created = ProgramRequirement.objects.update_or_create(
            program=program,
            name=row["name"],
            defaults={
                "kind": row["kind"],
                "required_credits": row["required_credits"],
                "sort_order": row["sort_order"],
            },
        )
        requirements[row["name"]] = requirement
        req_created += int(created)
        req_updated += int(not created)

    ProgramRequirement.objects.filter(program=program).exclude(
        name__in=requirements.keys()
    ).delete()

    catalog_created = 0
    for row in validated.new_courses or []:
        _, created = Course.objects.get_or_create(
            code=row["code"],
            defaults={"title": row["title"], "credits": row["credits"]},
        )
        catalog_created += int(created)

    course_created = course_updated = 0
    wanted_course_ids = []
    for row in validated.courses:
        course = Course.objects.get(code=row["code"])
        entry, created = CurriculumCourse.objects.update_or_create(
            program=program,
            course=course,
            defaults={
                "requirement": requirements[row["requirement_name"]],
                "is_required": row["is_required"],
                "note": row["note"],
            },
        )
        wanted_course_ids.append(entry.pk)
        course_created += int(created)
        course_updated += int(not created)

    CurriculumCourse.objects.filter(program=program).exclude(
        pk__in=wanted_course_ids
    ).delete()

    return {
        "program": program,
        "program_created": program_created,
        "requirements_created": req_created,
        "requirements_updated": req_updated,
        "courses_created": course_created,
        "courses_updated": course_updated,
        "catalog_courses_created": catalog_created,
    }


def import_curriculum(payload, label="curriculum"):
    """Validate and write a curriculum in one call. Returns ``(validated, report)``."""
    validated = validate_curriculum(payload, label=label)
    return validated, apply_curriculum(validated)
