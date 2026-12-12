"""Pure domain logic for the CGPA & course guide feature.

Nothing here touches HTTP. Views, serializers and the AI Guidance tools all call
these functions so there is exactly one implementation of each rule.
"""

from decimal import Decimal, ROUND_HALF_UP

from .models import (
    Course,
    CoursePrerequisite,
    CurriculumCourse,
    DegreeProgram,
    GradeScaleEntry,
    PlannedCourse,
    ProgramRequirement,
    StudentAcademicBaseline,
    StudentCourseRecord,
    StudentProgram,
)

DEFAULT_TOTAL_CREDITS = 130
TWO_PLACES = Decimal("0.01")
MAX_PLAN_CREDITS = 18

BUCKET_LABELS = {
    ProgramRequirement.Kind.CORE: "Core",
    ProgramRequirement.Kind.GED: "GED",
    ProgramRequirement.Kind.MATH_SCIENCE: "Math & Science",
    ProgramRequirement.Kind.MAJOR_ELECTIVE: "Major Elective",
    ProgramRequirement.Kind.CAPSTONE: "Capstone",
    ProgramRequirement.Kind.OPEN_CREDIT: "Open Credit",
    ProgramRequirement.Kind.OTHER: "Requirement",
}
EXTRA_LABEL = "Doesn't count"
_SEASON_ORDER = {"spring": 0, "summer": 1, "fall": 2}


def _round(value):
    return Decimal(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def grade_point_map():
    """Return {grade: Decimal(grade_point)} for the whole scale."""
    return {entry.grade: entry.grade_point for entry in GradeScaleEntry.objects.all()}


def max_grade_point():
    entries = list(GradeScaleEntry.objects.values_list("grade_point", flat=True))
    return max(entries) if entries else Decimal("4.00")


def _term_sort_key(term):
    """Chronological key for a term string like "Spring 2025".

    Unknown or blank terms sort after every recognised term so a record with a
    missing term never jumps ahead of one that has a real one.
    """
    parts = (term or "").split()
    if len(parts) != 2:
        return (9999, 0)
    season, year = parts[0].lower(), parts[1]
    if season not in _SEASON_ORDER or not year.isdigit():
        return (9999, 0)
    return (int(year), _SEASON_ORDER[season])


def _best_completed_by_course(records, points=None):
    """One completed attempt per course: best passing grade, else best attempt.

    The registrar counts a retake once, at the better grade, so CGPA and the
    curriculum audit must agree on a single attempt per course.
    """
    if points is None:
        points = grade_point_map()
    best = {}
    for record in records:
        if record.status != StudentCourseRecord.Status.COMPLETED:
            continue
        key = record.course_id
        score = (
            points.get(record.grade, Decimal("0")),
            _term_sort_key(record.term),
            record.pk or 0,
        )
        current = best.get(key)
        if current is None or score > current[0]:
            best[key] = (score, record)
    return {course_id: entry[1] for course_id, entry in best.items()}


def compute_cgpa(user):
    """Compute the student's CGPA from completed records.

    Returns credits_completed, quality_points, cgpa (None when nothing is
    completed), plus the in-progress and planned credit totals. A retaken
    course counts once, at the better grade. A prior-credits baseline (entered
    as a total instead of per course) is folded into the completed credits and
    quality points so the CGPA reflects the whole transcript.
    """
    points = grade_point_map()
    records = list(
        StudentCourseRecord.objects.select_related("course").filter(user=user)
    )

    credits_completed = Decimal("0")
    quality_points = Decimal("0")
    credits_in_progress = Decimal("0")
    credits_planned = Decimal("0")

    for record in _best_completed_by_course(records, points).values():
        credits = Decimal(record.course.credits)
        credits_completed += credits
        quality_points += credits * points.get(record.grade, Decimal("0"))

    for record in records:
        credits = Decimal(record.course.credits)
        if record.status == StudentCourseRecord.Status.IN_PROGRESS:
            credits_in_progress += credits
        elif record.status == StudentCourseRecord.Status.PLANNED:
            credits_planned += credits

    baseline = student_baseline(user)
    prior_credits = Decimal(baseline.credits_completed) if baseline else Decimal("0")
    prior_quality_points = Decimal(baseline.quality_points) if baseline else Decimal("0")
    credits_completed += prior_credits
    quality_points += prior_quality_points

    cgpa = (quality_points / credits_completed) if credits_completed else None
    return {
        "credits_completed": credits_completed,
        "quality_points": quality_points,
        "cgpa": _round(cgpa) if cgpa is not None else None,
        "credits_in_progress": credits_in_progress,
        "credits_planned": credits_planned,
        "prior_credits": prior_credits,
        "prior_quality_points": prior_quality_points,
    }


def would_create_cycle(course, prerequisite):
    """True if adding `course requires prerequisite` would close a loop."""
    if course.pk == prerequisite.pk:
        return True

    # Walk upstream from the prerequisite; if we reach the course, the edge loops.
    seen = set()
    stack = [prerequisite.pk]
    while stack:
        current_pk = stack.pop()
        if current_pk in seen:
            continue
        seen.add(current_pk)
        if current_pk == course.pk:
            return True
        upstream = CoursePrerequisite.objects.filter(course_id=current_pk).values_list(
            "prerequisite_id", flat=True
        )
        stack.extend(upstream)
    return False


def _student_status_by_course(user):
    """Latest record status per course code: completed / in_progress / planned."""
    status = {}
    records = StudentCourseRecord.objects.select_related("course").filter(user=user)
    # Ordering puts the newest term first, so the first record seen for a course wins.
    for record in records.order_by("-term", "-id"):
        status.setdefault(record.course.code, record.status)
    return status


def prerequisite_chain(user, course):
    """Every course reachable upstream from `course`, with the student's status.

    Each node is labelled completed / in_progress / next_semester / not_taken.
    Cycle-safe: a visited set guarantees termination.
    """
    status_by_code = _student_status_by_course(user)
    nodes = {}
    stack = [course]
    while stack:
        current = stack.pop()
        if current.code in nodes:
            continue
        raw = status_by_code.get(current.code)
        if raw == StudentCourseRecord.Status.COMPLETED:
            label = "completed"
        elif raw == StudentCourseRecord.Status.IN_PROGRESS:
            label = "in_progress"
        elif raw == StudentCourseRecord.Status.PLANNED:
            label = "next_semester"
        else:
            label = "not_taken"
        nodes[current.code] = {
            "code": current.code,
            "title": current.title,
            "credits": current.credits,
            "status": label,
        }
        for edge in CoursePrerequisite.objects.filter(course=current).select_related("prerequisite"):
            stack.append(edge.prerequisite)
    return sorted(nodes.values(), key=lambda node: node["code"])


def course_eligibility(user, course, status_by_code=None, points=None):
    """Return (label, missing) for one course.

    Labels: completed, enrolled, available, needs_prerequisite.
    `missing` lists the prerequisite codes that are not yet completed.
    """
    if status_by_code is None:
        status_by_code = _student_status_by_course(user)
    if points is None:
        points = grade_point_map()

    own = status_by_code.get(course.code)
    if own == StudentCourseRecord.Status.COMPLETED:
        return "completed", []
    if own == StudentCourseRecord.Status.IN_PROGRESS:
        return "enrolled", []

    missing = []
    for edge in CoursePrerequisite.objects.filter(course=course).select_related("prerequisite"):
        prereq = edge.prerequisite
        prereq_status = status_by_code.get(prereq.code)
        if prereq_status != StudentCourseRecord.Status.COMPLETED:
            missing.append(prereq.code)
    if missing:
        return "needs_prerequisite", sorted(missing)
    return "available", []


def next_semester_plan(user):
    """Every active course the student has not completed, with its eligibility."""
    status_by_code = _student_status_by_course(user)
    points = grade_point_map()
    program = effective_program(user)[0]
    labels = {}
    open_remaining = None
    if program is not None:
        records = _progress_records(user, points)
        allocation = allocate_records(user, program, records, points)
        labels = curriculum_label_map(user, program, allocation, records)
        open_remaining = _open_credit_remaining(program, records, allocation)
    results = []
    for course in Course.objects.filter(is_active=True).order_by("code"):
        if status_by_code.get(course.code) == StudentCourseRecord.Status.COMPLETED:
            continue
        label, missing = course_eligibility(user, course, status_by_code, points)
        curriculum = course_curriculum_label(
            user, course, program, labels, open_remaining
        )
        results.append(
            {
                "id": course.id,
                "code": course.code,
                "title": course.title,
                "credits": course.credits,
                "eligibility": label,
                "missing_prerequisites": missing,
                "curriculum_label": curriculum,
                "counts_toward_degree": (
                    curriculum["counts"] if curriculum is not None else None
                ),
            }
        )
    order = {"available": 0, "enrolled": 1, "needs_prerequisite": 2}
    results.sort(key=lambda row: (order.get(row["eligibility"], 3), row["code"]))
    return results


def id_prefix_for_user(user):
    """The last two digits of the student's NSU ID, or "" when there are none.

    At NSU the trailing digits of a student ID identify the degree program
    (42 = CSE). The ID is read from the authenticated user, never from input.
    """
    digits = "".join(
        ch for ch in str(getattr(user, "student_id", "") or "") if ch.isdigit()
    )
    return digits[-2:] if len(digits) >= 2 else ""


def program_from_student_id(user):
    """The active program whose `id_prefix` matches the user's ID, or None."""
    prefix = id_prefix_for_user(user)
    if not prefix:
        return None
    return (
        DegreeProgram.objects.filter(id_prefix=prefix, is_active=True)
        .order_by("code")
        .first()
    )


def student_program(user):
    """The program the student declared, or None."""
    return (
        StudentProgram.objects.select_related("program").filter(user=user).first()
    )


def effective_program(user):
    """Return (program, declaration, source).

    A declaration always wins, so a student can override the ID-derived
    default. Without one the program is inferred from the student ID.
    `source` is "declared", "student_id" or None.
    """
    declaration = student_program(user)
    if declaration is not None:
        return declaration.program, declaration, "declared"
    inferred = program_from_student_id(user)
    if inferred is not None:
        return inferred, None, "student_id"
    return None, None, None


def student_baseline(user):
    """The student's prior-credits entry (completed credits + CGPA), or None."""
    return StudentAcademicBaseline.objects.filter(user=user).first()


def _progress_records(user, points=None):
    """One record per course, in the state that should count toward the degree.

    Completed courses use the best attempt (a retake is not double-counted);
    in-progress and planned records are kept once each, and a course that is
    already completed or in progress is not also counted as planned.
    """
    records = list(
        StudentCourseRecord.objects.select_related("course").filter(user=user)
    )
    chosen = list(_best_completed_by_course(records, points).values())
    seen = {record.course_id for record in chosen}

    for status in (
        StudentCourseRecord.Status.IN_PROGRESS,
        StudentCourseRecord.Status.PLANNED,
    ):
        current = {}
        for record in records:
            if record.status != status or record.course_id in seen:
                continue
            key = record.course_id
            score = (_term_sort_key(record.term), record.pk or 0)
            if key not in current or score > current[key][0]:
                current[key] = (score, record)
        for _, record in current.values():
            chosen.append(record)
            seen.add(record.course_id)
    return chosen


def allocate_records(user, program, records=None, points=None):
    """Decide which bucket every record fills for `program`.

    Returns {record_id: {"bucket", "requirement_id", "counts"}} where bucket is
    "curriculum", "open_credit" or "extra".

    Order matters: curriculum courses always count, then completed outside
    courses fill the Open Credit bucket chronologically, then in-progress, then
    planned. Chronological allocation mirrors how a registrar applies credits
    and keeps the answer stable: a course that counted once keeps counting.
    """
    if program is None:
        return {}
    if records is None:
        records = _progress_records(user, points)

    requirement_by_course = {
        entry.course_id: entry
        for entry in CurriculumCourse.objects.filter(program=program).select_related(
            "requirement"
        )
    }
    open_bucket = ProgramRequirement.objects.filter(
        program=program, kind=ProgramRequirement.Kind.OPEN_CREDIT
    ).first()
    capacity = Decimal(open_bucket.required_credits) if open_bucket else Decimal("0")

    allocation = {}
    outside = []

    for record in records:
        entry = requirement_by_course.get(record.course_id)
        if entry is not None:
            allocation[record.pk] = {
                "bucket": "curriculum",
                "requirement_id": entry.requirement_id,
                "counts": True,
            }
        else:
            outside.append(record)

    status_rank = {
        StudentCourseRecord.Status.COMPLETED: 0,
        StudentCourseRecord.Status.IN_PROGRESS: 1,
        StudentCourseRecord.Status.PLANNED: 2,
    }
    outside.sort(
        key=lambda record: (
            status_rank.get(record.status, 3),
            _term_sort_key(record.term),
            record.course.code,
        )
    )

    used = Decimal("0")
    for record in outside:
        credits = Decimal(record.course.credits)
        if open_bucket and used + credits <= capacity:
            used += credits
            allocation[record.pk] = {
                "bucket": "open_credit",
                "requirement_id": open_bucket.pk,
                "counts": True,
            }
        else:
            allocation[record.pk] = {
                "bucket": "extra",
                "requirement_id": None,
                "counts": False,
            }
    return allocation


def _requirement_status(completed, in_progress, planned, required):
    if completed >= required:
        return "complete"
    if completed + in_progress + planned > 0:
        return "in_progress"
    return "remaining"


def _percent(credits, total):
    """Whole-number percentage of `total`, clamped to 0..100."""
    total = Decimal(total or 0)
    if total <= 0:
        return 0
    value = int((Decimal(credits) / total * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return max(0, min(100, value))


def _in_progress_totals(records):
    """(in_progress credits, planned credits) from the chosen record per course."""
    in_progress = Decimal("0")
    planned = Decimal("0")
    for record in records:
        credits = Decimal(record.course.credits)
        if record.status == StudentCourseRecord.Status.IN_PROGRESS:
            in_progress += credits
        elif record.status == StudentCourseRecord.Status.PLANNED:
            planned += credits
    return in_progress, planned


def curriculum_progress(user):
    """Per-requirement and overall progress against the student's curriculum.

    A student reports their standing one of two ways. With course records
    ("detailed" mode) every credit is mapped to a requirement bucket. With a
    prior-credits baseline ("summary" mode: completed credits + CGPA entered as
    totals) the overall numbers are known but the individual courses are not,
    so requirement buckets are omitted and the UI explains why.
    """
    program, declaration, source = effective_program(user)
    baseline = student_baseline(user)
    empty = {
        "program": None,
        "program_source": None,
        "declared_at": None,
        "mode": "summary" if baseline is not None else "detailed",
        "total_credits_required": DEFAULT_TOTAL_CREDITS,
        "credits_counted": Decimal("0"),
        "credits_in_progress": Decimal("0"),
        "credits_planned": Decimal("0"),
        "credits_remaining": Decimal(DEFAULT_TOTAL_CREDITS),
        "prior_credits": Decimal(baseline.credits_completed) if baseline else Decimal("0"),
        "percent": 0,
        "extra_credits": Decimal("0"),
        "requirements": [],
        "extra_courses": [],
        "unmapped_courses": [],
    }
    if program is None:
        return empty

    points = grade_point_map()
    records = _progress_records(user, points)

    if baseline is not None:
        prior_credits = Decimal(baseline.credits_completed)
        total = program.total_credits or DEFAULT_TOTAL_CREDITS
        in_progress, planned = _in_progress_totals(records)
        return {
            "program": {
                "id": program.id,
                "code": program.code,
                "name": program.name,
                "degree_type": program.degree_type,
                "total_credits": program.total_credits,
                "catalog_year": program.catalog_year,
            },
            "program_source": source,
            "declared_at": declaration.declared_at if declaration else None,
            "mode": "summary",
            "total_credits_required": total,
            "credits_counted": prior_credits,
            "credits_in_progress": in_progress,
            "credits_planned": planned,
            "credits_remaining": max(Decimal(total) - prior_credits, Decimal("0")),
            "prior_credits": prior_credits,
            "percent": _percent(prior_credits, total),
            "extra_credits": Decimal("0"),
            "requirements": [],
            "extra_courses": [],
            "unmapped_courses": [],
        }

    allocation = allocate_records(user, program, records, points)
    record_by_id = {record.pk: record for record in records}

    requirements = {
        requirement.pk: {
            "id": requirement.pk,
            "name": requirement.name,
            "kind": requirement.kind,
            "required_credits": requirement.required_credits,
            "completed_credits": Decimal("0"),
            "in_progress_credits": Decimal("0"),
            "planned_credits": Decimal("0"),
            "courses": [],
        }
        for requirement in program.requirements.all()
    }

    credits_counted = Decimal("0")
    credits_in_progress = Decimal("0")
    credits_planned = Decimal("0")
    extra_credits = Decimal("0")
    extra_courses = []

    for record_id, slot in allocation.items():
        record = record_by_id[record_id]
        credits = Decimal(record.course.credits)
        if slot["bucket"] == "extra":
            if record.status == StudentCourseRecord.Status.COMPLETED:
                extra_credits += credits
            extra_courses.append(
                {
                    "code": record.course.code,
                    "title": record.course.title,
                    "credits": record.course.credits,
                    "status": record.status,
                    "term": record.term,
                }
            )
            continue

        bucket = requirements.get(slot["requirement_id"])
        if bucket is None:
            continue
        if record.status == StudentCourseRecord.Status.COMPLETED:
            bucket["completed_credits"] += credits
            credits_counted += credits
        elif record.status == StudentCourseRecord.Status.IN_PROGRESS:
            bucket["in_progress_credits"] += credits
            credits_in_progress += credits
        else:
            bucket["planned_credits"] += credits
            credits_planned += credits

        bucket["courses"].append(
            {
                "id": record.course_id,
                "code": record.course.code,
                "title": record.course.title,
                "credits": record.course.credits,
                "status": record.status,
                "grade": record.grade,
                "is_required": True,
                "counts": slot["counts"],
            }
        )

    requirement_rows = []
    for requirement in program.requirements.all():
        row = requirements[requirement.pk]
        required = Decimal(requirement.required_credits)
        row["remaining_credits"] = max(required - row["completed_credits"], Decimal("0"))
        row["status"] = _requirement_status(
            row["completed_credits"],
            row["in_progress_credits"],
            row["planned_credits"],
            required,
        )
        row["courses"].sort(key=lambda course: course["code"])
        requirement_rows.append(row)

    covered = {course["id"] for row in requirement_rows for course in row["courses"]}
    unmapped_courses = [
        {
            "id": entry.course.id,
            "code": entry.course.code,
            "title": entry.course.title,
            "credits": entry.course.credits,
            "is_required": entry.is_required,
            "requirement_id": entry.requirement_id,
        }
        for entry in CurriculumCourse.objects.filter(program=program)
        .select_related("course")
        .order_by("course__code")
        if entry.course_id not in covered
    ]
    by_requirement = {row["id"]: row for row in requirement_rows}
    for course in unmapped_courses:
        bucket = by_requirement.get(course["requirement_id"])
        if bucket is not None:
            bucket.setdefault("pending_courses", []).append(
                {
                    "id": course["id"],
                    "code": course["code"],
                    "title": course["title"],
                    "credits": course["credits"],
                    "is_required": course["is_required"],
                }
            )

    total = program.total_credits or 0

    return {
        "program": {
            "id": program.id,
            "code": program.code,
            "name": program.name,
            "degree_type": program.degree_type,
            "total_credits": program.total_credits,
            "catalog_year": program.catalog_year,
        },
        "program_source": source,
        "declared_at": declaration.declared_at if declaration else None,
        "mode": "detailed",
        "total_credits_required": program.total_credits or DEFAULT_TOTAL_CREDITS,
        "credits_counted": credits_counted,
        "credits_in_progress": credits_in_progress,
        "credits_planned": credits_planned,
        "credits_remaining": max(Decimal(total) - credits_counted, Decimal("0")),
        "prior_credits": Decimal("0"),
        "percent": _percent(credits_counted, total),
        "extra_credits": extra_credits,
        "requirements": requirement_rows,
        "extra_courses": sorted(extra_courses, key=lambda course: course["code"]),
        "unmapped_courses": unmapped_courses,
    }


def curriculum_label_map(user, program=None, allocation=None, records=None):
    """{course_id: label payload} for every course the student has a record for.

    Building the map once and reusing it keeps the course-guide annotation from
    re-running the allocation per row.
    """
    if program is None:
        program = effective_program(user)[0]
    if program is None:
        return {}

    if records is None:
        records = _progress_records(user, grade_point_map())
    if allocation is None:
        allocation = allocate_records(user, program, records)

    entries = {
        entry.course_id: entry
        for entry in CurriculumCourse.objects.filter(program=program).select_related(
            "requirement"
        )
    }
    labels = {}
    for record in records:
        slot = allocation.get(record.pk)
        if slot is None:
            continue
        entry = entries.get(record.course_id)
        if entry is not None:
            labels[record.course_id] = {
                "kind": entry.requirement.kind,
                "label": BUCKET_LABELS.get(entry.requirement.kind, "Requirement"),
                "requirement_name": entry.requirement.name,
                "counts": True,
            }
        elif slot["bucket"] == "open_credit":
            labels[record.course_id] = {
                "kind": ProgramRequirement.Kind.OPEN_CREDIT,
                "label": BUCKET_LABELS[ProgramRequirement.Kind.OPEN_CREDIT],
                "requirement_name": "Open Credit",
                "counts": True,
            }
        else:
            labels[record.course_id] = {
                "kind": None,
                "label": EXTRA_LABEL,
                "requirement_name": None,
                "counts": False,
            }
    return labels


def _open_credit_remaining(program, records, allocation):
    """Unused Open Credit capacity for the program, or None without a bucket."""
    open_bucket = ProgramRequirement.objects.filter(
        program=program, kind=ProgramRequirement.Kind.OPEN_CREDIT
    ).first()
    if open_bucket is None:
        return None
    used = sum(
        (
            Decimal(record.course.credits)
            for record in records
            if allocation.get(record.pk, {}).get("bucket") == "open_credit"
        ),
        Decimal("0"),
    )
    return max(Decimal(open_bucket.required_credits) - used, Decimal("0"))


def course_curriculum_label(user, course, program=None, labels=None, open_remaining=None):
    """How `course` relates to the student's curriculum, for one course.

    Returns {kind, label, requirement_name, counts} or None when the student
    has not declared a program. A course with no record of its own fills Open
    Credit while that bucket still has room; past that it does not count.
    """
    if program is None:
        program = effective_program(user)[0]
    if program is None:
        return None

    entry = (
        CurriculumCourse.objects.filter(program=program, course=course)
        .select_related("requirement")
        .first()
    )
    if entry is not None:
        return {
            "kind": entry.requirement.kind,
            "label": BUCKET_LABELS.get(entry.requirement.kind, "Requirement"),
            "requirement_name": entry.requirement.name,
            "counts": True,
        }

    if labels is None:
        labels = curriculum_label_map(user, program)
    if course.pk in labels:
        return labels[course.pk]

    if open_remaining is None:
        records = _progress_records(user, grade_point_map())
        allocation = allocate_records(user, program, records)
        open_remaining = _open_credit_remaining(program, records, allocation)
    if open_remaining and open_remaining > 0:
        return {
            "kind": ProgramRequirement.Kind.OPEN_CREDIT,
            "label": BUCKET_LABELS[ProgramRequirement.Kind.OPEN_CREDIT],
            "requirement_name": "Open Credit",
            "counts": True,
        }
    return {
        "kind": None,
        "label": EXTRA_LABEL,
        "requirement_name": None,
        "counts": False,
    }


def target_gpa(current_cgpa, credits_completed, total_credits, target_cgpa):
    """Average GPA required over the remaining credits to reach `target_cgpa`."""
    ceiling = max_grade_point()
    current = Decimal(str(current_cgpa)) if current_cgpa is not None else Decimal("0")
    completed = Decimal(str(credits_completed or 0))
    total = Decimal(str(total_credits or 0))
    target = Decimal(str(target_cgpa))

    if total <= 0:
        return {
            "required_gpa": None,
            "possible": False,
            "difficulty": "invalid",
            "message": "Enter the total credits required for the degree.",
        }
    if target > ceiling:
        return {
            "required_gpa": None,
            "possible": False,
            "difficulty": "impossible",
            "message": f"The highest grade point available is {ceiling}.",
        }

    remaining = total - completed
    if remaining <= 0:
        achieved = current >= target
        return {
            "required_gpa": None,
            "possible": achieved,
            "difficulty": "done",
            "message": "You have no credits left to change your CGPA.",
        }

    required = (target * total - current * completed) / remaining
    if required <= 0:
        required_display = Decimal("0.00")
        possible = True
        difficulty = "comfortable"
        message = "You are already on track for this target."
    elif required > ceiling:
        required_display = _round(required)
        possible = False
        difficulty = "impossible"
        message = "This target is not reachable with the credits you have left."
    else:
        required_display = _round(required)
        possible = True
        if required > Decimal("3.70"):
            difficulty = "very_hard"
            message = "You would need near-perfect grades in every remaining course."
        elif required > Decimal("3.30"):
            difficulty = "challenging"
            message = "Challenging but possible with consistent effort."
        elif required > Decimal("2.50"):
            difficulty = "achievable"
            message = "Achievable with steady effort."
        else:
            difficulty = "comfortable"
            message = "Comfortably within reach."

    return {
        "required_gpa": required_display,
        "possible": possible,
        "difficulty": difficulty,
        "message": message,
    }


# --- Term planner ---------------------------------------------------------


def _planned_entries(user):
    return list(
        PlannedCourse.objects.filter(user=user)
        .select_related("course")
        .order_by("term", "course__code")
    )


def _planned_by_code(entries):
    """{course_code: term} for the student's saved plan."""
    return {entry.course.code: entry.term for entry in entries}


def _earlier_term(first, second):
    """True when `first` is a recognised term that comes before `second`."""
    key_first = _term_sort_key(first)
    key_second = _term_sort_key(second)
    if key_first[0] == 9999 or key_second[0] == 9999:
        return False
    return key_first < key_second


def _plan_course_row(
    user, entry, program, status_by_code, plan_by_code, labels, open_remaining
):
    """Annotate one planned course with eligibility and curriculum info."""
    course = entry.course
    satisfied = []
    missing = []
    for edge in CoursePrerequisite.objects.filter(course=course).select_related(
        "prerequisite"
    ):
        prereq = edge.prerequisite
        prereq_status = status_by_code.get(prereq.code)
        if prereq_status in (
            StudentCourseRecord.Status.COMPLETED,
            StudentCourseRecord.Status.IN_PROGRESS,
        ):
            continue
        scheduled = plan_by_code.get(prereq.code)
        if scheduled and _earlier_term(scheduled, entry.term):
            satisfied.append({"code": prereq.code, "term": scheduled})
            continue
        missing.append(prereq.code)

    curriculum = course_curriculum_label(user, course, program, labels, open_remaining)
    return {
        "id": entry.pk,
        "course_id": course.pk,
        "code": course.code,
        "title": course.title,
        "credits": course.credits,
        "term": entry.term,
        "eligible": not missing,
        "missing_prerequisites": sorted(missing),
        "satisfied_by_plan": sorted(satisfied, key=lambda row: row["code"]),
        "curriculum_label": curriculum,
        "counts_toward_degree": (
            curriculum["counts"] if curriculum is not None else None
        ),
    }


def term_plan(user):
    """The student's saved term-by-term plan, with sequencing checks.

    A prerequisite counts as satisfied when it is completed, in progress, or
    scheduled in an *earlier* term of the same plan. Scheduling it in the same
    or a later term does not unlock the course, so the UI can explain the
    ordering problem instead of silently letting it through.
    """
    program, _, _ = effective_program(user)
    points = grade_point_map()
    status_by_code = _student_status_by_course(user)
    entries = _planned_entries(user)
    labels = {}
    open_remaining = None
    if program is not None:
        records = _progress_records(user, points)
        allocation = allocate_records(user, program, records, points)
        labels = curriculum_label_map(user, program, allocation, records)
        open_remaining = _open_credit_remaining(program, records, allocation)

    plan_by_code = _planned_by_code(entries)
    rows = [
        _plan_course_row(
            user, entry, program, status_by_code, plan_by_code, labels, open_remaining
        )
        for entry in entries
    ]

    groups = {}
    for row in rows:
        groups.setdefault(row["term"], []).append(row)

    warnings = []
    terms = []
    for term in sorted(groups, key=_term_sort_key):
        courses = sorted(groups[term], key=lambda row: row["code"])
        credits = sum(Decimal(course["credits"]) for course in courses)
        over_limit = credits > MAX_PLAN_CREDITS
        if over_limit:
            warnings.append(
                f"{term or 'Unassigned'} has {credits} credits; "
                f"the usual load is {MAX_PLAN_CREDITS}."
            )
        for course in courses:
            if course["missing_prerequisites"]:
                warnings.append(
                    f"{course['code']} in {term or 'Unassigned'} still needs "
                    f"{', '.join(course['missing_prerequisites'])}."
                )
        terms.append(
            {
                "term": term,
                "credits": credits,
                "over_limit": over_limit,
                "courses": courses,
            }
        )

    return {
        "program": (
            {
                "id": program.id,
                "code": program.code,
                "name": program.name,
                "total_credits": program.total_credits,
            }
            if program is not None
            else None
        ),
        "terms": terms,
        "total_credits": sum((row["credits"] for row in rows), Decimal("0")),
        "credit_limit": MAX_PLAN_CREDITS,
        "warnings": warnings,
    }


# --- What-if simulation ---------------------------------------------------


def _grade_point_for(grade, points):
    return points.get((grade or "").strip().upper(), None)


def simulate_term(user, entries):
    """Estimate the result of taking a set of courses, without saving anything.

    `entries` is a list of ``{"course": Course, "grade": str}``. A grade turns
    the course into a completed one for the estimate; without a grade it is
    counted as in progress and only affects the credit totals. Courses the
    student has already completed are skipped, so the estimate never
    double-counts a retake.
    """
    points = grade_point_map()
    base = compute_cgpa(user)
    progress = curriculum_progress(user)
    program, _, _ = effective_program(user)

    all_records = list(
        StudentCourseRecord.objects.select_related("course").filter(user=user)
    )
    best_completed = _best_completed_by_course(all_records, points)
    completed_ids = {record.course_id for record in best_completed.values()}

    records = _progress_records(user, points)
    allocation = allocate_records(user, program, records, points) if program else {}
    open_remaining = (
        _open_credit_remaining(program, records, allocation)
        if program is not None
        else None
    )
    curriculum_course_ids = set()
    if program is not None:
        curriculum_course_ids = set(
            CurriculumCourse.objects.filter(program=program).values_list(
                "course_id", flat=True
            )
        )

    sim_credits = Decimal("0")
    sim_quality_points = Decimal("0")
    sim_counted = Decimal("0")
    sim_extra = Decimal("0")
    rows = []
    skipped = []
    for entry in entries:
        course = entry["course"]
        if course.pk in completed_ids:
            skipped.append(course.code)
            continue
        credits = Decimal(course.credits)
        grade = (entry.get("grade") or "").strip().upper()
        grade_point = _grade_point_for(grade, points) if grade else None
        if grade and grade_point is not None:
            sim_credits += credits
            sim_quality_points += credits * grade_point
        else:
            grade_point = None

        if program is None:
            counts = None
            label = None
        elif course.pk in curriculum_course_ids:
            counts = True
            row = course_curriculum_label(user, course, program)
            label = row["label"] if row else None
        elif open_remaining is not None and credits <= open_remaining:
            counts, label = True, BUCKET_LABELS[ProgramRequirement.Kind.OPEN_CREDIT]
            open_remaining -= credits
        else:
            counts, label = False, EXTRA_LABEL
            if grade:
                sim_extra += credits
        if counts:
            sim_counted += credits

        rows.append(
            {
                "code": course.code,
                "title": course.title,
                "credits": course.credits,
                "grade": grade or None,
                "grade_point": grade_point,
                "counts_toward_degree": counts,
                "curriculum_label": label,
            }
        )

    total_credits = Decimal(progress["total_credits_required"] or 0)
    new_completed = base["credits_completed"] + sim_credits
    new_quality_points = base["quality_points"] + sim_quality_points
    new_cgpa = (
        _round(new_quality_points / new_completed) if new_completed else None
    )
    counted_after = Decimal(progress["credits_counted"]) + sim_counted
    percent_before = progress["percent"]
    percent_after = _percent(counted_after, total_credits) if total_credits else 0

    return {
        "courses": rows,
        "skipped": skipped,
        "hypothetical_credits": sim_credits,
        "credits_counted_added": sim_counted,
        "extra_credits_added": sim_extra,
        "cgpa_before": base["cgpa"],
        "cgpa_after": new_cgpa,
        "credits_completed_after": new_completed,
        "credits_counted_after": counted_after,
        "credits_remaining_after": max(total_credits - counted_after, Decimal("0")),
        "percent_before": percent_before,
        "percent_after": percent_after,
        "total_credits_required": total_credits,
        "open_credit_remaining_after": open_remaining,
    }
