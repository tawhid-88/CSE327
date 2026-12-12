from decimal import Decimal, InvalidOperation

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAdminRole, IsAuthenticatedAndPasswordSet

from .curriculum_fetch import CurriculumFetchError, fetch_curriculum_json
from .curriculum_import import (
    CurriculumImportError,
    apply_curriculum,
    parse_curriculum_text,
    validate_curriculum,
)
from .curriculum_text import CurriculumTextError, extract_curriculum
from .models import (
    Course,
    DegreeProgram,
    GradeScaleEntry,
    PlannedCourse,
    StudentAcademicBaseline,
    StudentCourseRecord,
    StudentProgram,
)
from .serializers import (
    AcademicBaselineSerializer,
    CourseSerializer,
    CurriculumImportSerializer,
    DegreeProgramSerializer,
    DegreeProgramWriteSerializer,
    GradeScaleEntrySerializer,
    PlanEntryWriteSerializer,
    ProgramProfileSerializer,
    ProgramProfileWriteSerializer,
    StudentCourseRecordSerializer,
    StudentCourseRecordWriteSerializer,
    WhatIfRequestSerializer,
)
from .services import (
    DEFAULT_TOTAL_CREDITS,
    compute_cgpa,
    course_eligibility,
    curriculum_progress,
    effective_program,
    max_grade_point,
    next_semester_plan,
    prerequisite_chain,
    simulate_term,
    target_gpa,
    term_plan,
)

SHARED_AUTH_CLASSES = [SessionAuthNoCsrf, JWTAuthentication]


def _first_serializer_error(errors) -> str:
    if isinstance(errors, list) and errors:
        return str(errors[0])
    if isinstance(errors, dict):
        for key, value in errors.items():
            msg = _first_serializer_error(value)
            if key in ("non_field_errors", "detail"):
                return msg
            return f"{key.replace('_', ' ')}: {msg}"
    return str(errors)


def _error_response(message: str, http_status: int, errors=None):
    payload = {"detail": message, "error": message}
    if errors is not None:
        payload["errors"] = errors
    return Response(payload, status=http_status)


def _decimal_or_none(raw):
    if raw in (None, ""):
        return None
    try:
        return Decimal(str(raw))
    except (InvalidOperation, TypeError, ValueError):
        return None


def _resolve_total_credits(request, default=DEFAULT_TOTAL_CREDITS):
    """Total credits: query param, else the student's program, else the default.

    The student's program is the one they declared, or—when they have not
    declared one—the program inferred from their NSU student ID.
    """
    override = _decimal_or_none(request.query_params.get("total_credits"))
    if override is not None:
        return override
    program, _, _ = effective_program(request.user)
    if program is not None and program.total_credits:
        return Decimal(program.total_credits)
    return Decimal(default)


def _program_brief(program):
    if program is None:
        return None
    return {
        "id": program.id,
        "code": program.code,
        "name": program.name,
        "total_credits": program.total_credits,
    }


class CgpaSummaryView(APIView):
    """GET: the student's CGPA summary plus the grading scale."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        total_credits = _resolve_total_credits(request)

        summary = compute_cgpa(request.user)
        remaining = max(Decimal("0"), total_credits - summary["credits_completed"])
        progress = curriculum_progress(request.user)
        baseline = StudentAcademicBaseline.objects.filter(user=request.user).first()

        payload = {
            "cgpa": summary["cgpa"],
            "credits_completed": summary["credits_completed"],
            "credits_in_progress": summary["credits_in_progress"],
            "credits_planned": summary["credits_planned"],
            "quality_points": summary["quality_points"],
            "total_credits_required": total_credits,
            "credits_remaining": remaining,
            "max_grade_point": max_grade_point(),
            "program": progress["program"],
            "credits_counted": progress["credits_counted"],
            "extra_credits": progress["extra_credits"],
            "prior_credits": Decimal(baseline.credits_completed) if baseline else Decimal("0"),
            "grade_scale": GradeScaleEntrySerializer(
                GradeScaleEntry.objects.all(), many=True
            ).data,
        }
        return Response(payload)


class DegreeProgramListView(APIView):
    """GET: active degree programs, searchable by code or name."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        include_inactive = (
            request.query_params.get("include_inactive") in ("1", "true", "yes")
            and request.user.is_staff
        )
        queryset = DegreeProgram.objects.all()
        if not include_inactive:
            queryset = queryset.filter(is_active=True)
        queryset = (
            queryset.select_related("department")
            .annotate(curriculum_course_count=Count("curriculum_courses"))
            .order_by("name")
        )
        search = (request.query_params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(code__icontains=search) | Q(name__icontains=search)
            )
        data = DegreeProgramSerializer(queryset, many=True).data
        return Response({"results": data, "count": len(data)})


class DegreeProgramDetailView(APIView):
    """GET: one program with its requirement buckets and mapped courses (admins too)."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request, code):
        program = (
            DegreeProgram.objects.filter(code__iexact=code)
            .select_related("department")
            .first()
        )
        if program is None:
            return _error_response("Degree program not found.", status.HTTP_404_NOT_FOUND)

        requirements = []
        for requirement in program.requirements.all():
            requirements.append(
                {
                    "id": requirement.id,
                    "name": requirement.name,
                    "kind": requirement.kind,
                    "required_credits": requirement.required_credits,
                    "sort_order": requirement.sort_order,
                    "course_count": len(requirement.courses.all()),
                }
            )
        courses = [
            {
                "code": entry.course.code,
                "title": entry.course.title,
                "credits": entry.course.credits,
                "requirement": entry.requirement.name,
                "is_required": entry.is_required,
            }
            for entry in program.curriculum_courses.select_related("course", "requirement")
        ]
        return Response(
            {
                **DegreeProgramSerializer(program).data,
                "notes": program.notes,
                "requirements": requirements,
                "courses": courses,
            }
        )


class DegreeProgramCurriculumView(APIView):
    """GET: a program's curriculum as an importable payload, for editing in the admin panel."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAdminRole]

    def get(self, request, code):
        program = (
            DegreeProgram.objects.filter(code__iexact=code)
            .select_related("department")
            .first()
        )
        if program is None:
            return _error_response("Degree program not found.", status.HTTP_404_NOT_FOUND)

        return Response(
            {
                "source_url": program.source_url,
                "program": {
                    "code": program.code,
                    "name": program.name,
                    "id_prefix": program.id_prefix,
                    "degree_type": program.degree_type,
                    "department": program.department.name if program.department else "",
                    "total_credits": program.total_credits,
                    "catalog_year": program.catalog_year,
                    "notes": program.notes,
                    "is_active": program.is_active,
                },
                "requirements": [
                    {
                        "name": requirement.name,
                        "kind": requirement.kind,
                        "required_credits": requirement.required_credits,
                        "sort_order": requirement.sort_order,
                    }
                    for requirement in program.requirements.all()
                ],
                "courses": [
                    {
                        "code": entry.course.code,
                        "requirement": entry.requirement.name,
                        "is_required": entry.is_required,
                        "note": entry.note,
                    }
                    for entry in program.curriculum_courses.select_related(
                        "course", "requirement"
                    )
                ],
            }
        )


class DegreeProgramManageView(APIView):
    """PATCH / DELETE a degree program (admins only).

    PATCH edits the program's own details without touching its curriculum.
    DELETE removes the program and its curriculum, but refuses while any
    student has declared it — deactivating keeps their progress intact.
    """

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAdminRole]

    def _get(self, code):
        return (
            DegreeProgram.objects.filter(code__iexact=code)
            .select_related("department")
            .first()
        )

    def patch(self, request, code):
        program = self._get(code)
        if program is None:
            return _error_response("Degree program not found.", status.HTTP_404_NOT_FOUND)

        serializer = DegreeProgramWriteSerializer(
            program, data=request.data, partial=True
        )
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        program = serializer.save()
        program.refresh_from_db()
        return Response(DegreeProgramSerializer(program).data)

    def delete(self, request, code):
        program = self._get(code)
        if program is None:
            return _error_response("Degree program not found.", status.HTTP_404_NOT_FOUND)

        declared = StudentProgram.objects.filter(program=program).count()
        if declared:
            return _error_response(
                f"{declared} student{'s have' if declared != 1 else ' has'} declared "
                f"{program.code}. Deactivate it instead so their progress is kept.",
                status.HTTP_409_CONFLICT,
                {"declared_by": declared},
            )
        label = program.code
        program.delete()
        return Response({"detail": f"{label} deleted."})


class CurriculumImportView(APIView):
    """POST: an admin creates or replaces a degree program's curriculum.

    Body: ``{source_url?, text?, curriculum?, dry_run?}``. ``text`` is plain
    text copied from a curriculum sheet and is read into a payload on the
    server; ``curriculum`` is the JSON object (or a JSON string) described in
    ``cgpa/data/programs/README.md``; when neither is given the server fetches
    the JSON served at ``source_url``. ``dry_run`` defaults to true, so the
    first call validates and reports without writing.
    """

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAdminRole]

    def post(self, request):
        serializer = CurriculumImportSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        data = serializer.validated_data
        source_url = data.get("source_url") or ""
        raw = data.get("curriculum")
        text = (data.get("text") or "").strip()

        warnings = []
        try:
            if text:
                payload, warnings = extract_curriculum(text)
            elif raw:
                payload = parse_curriculum_text(raw)
            else:
                payload = fetch_curriculum_json(source_url)
        except (CurriculumFetchError, CurriculumImportError, CurriculumTextError) as exc:
            return _error_response(str(exc), status.HTTP_400_BAD_REQUEST)

        # A link supplied in the form is the provenance of this import, even if
        # the JSON itself carries no source_url.
        if source_url and not payload.get("source_url"):
            payload = {**payload, "source_url": source_url}

        try:
            validated = validate_curriculum(payload)
        except CurriculumImportError as exc:
            errors = list(exc.errors)
            if warnings:
                errors = errors + warnings
            return _error_response(
                "The curriculum did not validate.",
                status.HTTP_400_BAD_REQUEST,
                {"curriculum": errors},
            )

        summary = validated.summary()
        summary["fetched_from_link"] = bool(source_url and not raw and not text)
        summary["parsed_from_text"] = bool(text)
        summary["warnings"] = warnings
        summary["existing_program"] = DegreeProgram.objects.filter(
            code=validated.program["code"]
        ).exists()

        if data.get("dry_run", True):
            return Response(
                {
                    "detail": "Curriculum is valid. Review the summary, then import it.",
                    "valid": True,
                    "imported": False,
                    "summary": summary,
                }
            )

        report = apply_curriculum(validated)
        program = report["program"]
        summary["existing_program"] = not report["program_created"]
        return Response(
            {
                "detail": (
                    f"{program.code} curriculum saved: "
                    f"{report['requirements_created'] + report['requirements_updated']} "
                    "requirements, "
                    f"{report['courses_created'] + report['courses_updated']} courses."
                ),
                "valid": True,
                "imported": True,
                "program": DegreeProgramSerializer(program).data,
                "summary": summary,
                "report": {
                    "program_created": report["program_created"],
                    "requirements_created": report["requirements_created"],
                    "requirements_updated": report["requirements_updated"],
                    "courses_created": report["courses_created"],
                    "courses_updated": report["courses_updated"],
                    "catalog_courses_created": report["catalog_courses_created"],
                },
            },
            status=status.HTTP_201_CREATED if report["program_created"] else status.HTTP_200_OK,
        )


class ProgramProfileView(APIView):
    """GET / PUT / DELETE the caller's degree program.

    A student does not have to declare a program: their NSU student ID ends in
    two digits that identify it (42 = CSE), so the program inferred from the ID
    is used until they explicitly choose a different one. ``program_source``
    says which of the two applies. Deleting the declaration falls back to the
    ID-derived program rather than to nothing.
    """

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def _payload(self, user):
        program, declaration, source = effective_program(user)
        return ProgramProfileSerializer(
            {
                "program": program,
                "program_source": source,
                "declared_at": declaration.declared_at if declaration else None,
            }
        ).data

    def get(self, request):
        return Response(self._payload(request.user))

    def put(self, request):
        serializer = ProgramProfileWriteSerializer(data=request.data)
        if not serializer.is_valid():
            errors = serializer.errors
            if "program_code" in errors:
                return _error_response(
                    "Choose an active degree program.", status.HTTP_404_NOT_FOUND, errors
                )
            return _error_response(
                _first_serializer_error(errors), status.HTTP_400_BAD_REQUEST, errors
            )

        program = serializer.validated_data["program_code"]
        StudentProgram.objects.update_or_create(
            user=request.user,
            defaults={"program": program},
        )
        return Response(self._payload(request.user))

    def delete(self, request):
        StudentProgram.objects.filter(user=request.user).delete()
        payload = self._payload(request.user)
        if payload.get("program") is not None:
            payload["detail"] = (
                "Your chosen program was cleared. Your ID's program is used again."
            )
        else:
            payload["detail"] = "Degree program cleared."
        return Response(payload)


class CurriculumProgressView(APIView):
    """GET: progress through the caller's declared curriculum."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        return Response(curriculum_progress(request.user))


class TermPlanView(APIView):
    """GET the saved term plan, POST/PUT one entry, DELETE one entry.

    POST/PUT body is ``{course_code, term}``. Because a student plans a course
    in one term only, putting the same course in another term moves it. DELETE
    takes ``?course_code=`` or ``?id=``.
    """

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        return Response(term_plan(request.user))

    def post(self, request):
        return self._upsert(request)

    def put(self, request):
        return self._upsert(request)

    def _upsert(self, request):
        serializer = PlanEntryWriteSerializer(
            data=request.data, context={"request": request}
        )
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        data = serializer.validated_data
        entry, created = PlannedCourse.objects.update_or_create(
            user=request.user,
            course=data["course_code"],
            defaults={"term": data["term"]},
        )
        payload = term_plan(request.user)
        payload["entry"] = {
            "id": entry.pk,
            "code": entry.course.code,
            "term": entry.term,
        }
        payload["created"] = created
        return Response(
            payload, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )

    def delete(self, request):
        queryset = PlannedCourse.objects.filter(user=request.user)
        entry_id = request.query_params.get("id")
        code = "".join((request.query_params.get("course_code") or "").split()).upper()
        if entry_id:
            queryset = queryset.filter(pk=entry_id)
        elif code:
            queryset = queryset.filter(course__code=code)
        else:
            return _error_response(
                "Give the planned course to remove (id or course_code).",
                status.HTTP_400_BAD_REQUEST,
            )
        removed, _ = queryset.delete()
        if not removed:
            return _error_response(
                "That course is not in your plan.", status.HTTP_404_NOT_FOUND
            )
        return Response(term_plan(request.user))


class WhatIfView(APIView):
    """POST a hypothetical course set and see the result before committing."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def post(self, request):
        serializer = WhatIfRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        courses = serializer.validated_data["courses"]
        return Response(simulate_term(request.user, courses))


class AcademicBaselineView(APIView):
    """GET / PUT / DELETE prior credits entered as a total instead of per course."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def _payload(self, user):
        baseline = StudentAcademicBaseline.objects.filter(user=user).first()
        return {
            "credits_completed": baseline.credits_completed if baseline else 0,
            "cgpa": baseline.cgpa if baseline else None,
            "updated_at": baseline.updated_at if baseline else None,
        }

    def get(self, request):
        return Response(self._payload(request.user))

    def put(self, request):
        serializer = AcademicBaselineSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        data = serializer.validated_data
        StudentAcademicBaseline.objects.update_or_create(
            user=request.user,
            defaults={
                "credits_completed": data["credits_completed"],
                "cgpa": data["cgpa"],
            },
        )
        return Response(self._payload(request.user))

    def delete(self, request):
        StudentAcademicBaseline.objects.filter(user=request.user).delete()
        return Response({"detail": "Prior credits cleared."})

class CourseListView(APIView):
    """GET: the course catalog, searchable by code or title."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        queryset = Course.objects.filter(is_active=True).select_related("department")
        search = (request.query_params.get("search") or request.query_params.get("q") or "").strip()
        if search:
            queryset = queryset.filter(Q(code__icontains=search) | Q(title__icontains=search))
        queryset = queryset.order_by("code")
        data = CourseSerializer(queryset, many=True).data
        return Response({"results": data, "count": len(data)})


class CourseDetailView(APIView):
    """GET: one course with the prerequisite chain annotated by the student's status."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request, pk):
        course = Course.objects.filter(pk=pk, is_active=True).select_related("department").first()
        if course is None:
            return _error_response("Course not found.", status.HTTP_404_NOT_FOUND)
        payload = CourseSerializer(course).data
        payload["prerequisite_chain"] = prerequisite_chain(request.user, course)
        return Response(payload)


class EligibilityView(APIView):
    """GET: every active course not yet completed, with its eligibility label."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        rows = next_semester_plan(request.user)
        return Response({"results": rows, "count": len(rows)})


class TargetGpaView(APIView):
    """GET: required average GPA over remaining credits to hit a target CGPA."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        summary = compute_cgpa(request.user)

        current_cgpa = _decimal_or_none(request.query_params.get("current_cgpa"))
        if current_cgpa is None:
            current_cgpa = summary["cgpa"] if summary["cgpa"] is not None else Decimal("0")

        total_credits = _resolve_total_credits(request)

        target = _decimal_or_none(request.query_params.get("target"))
        if target is None:
            return _error_response("A target CGPA is required.", status.HTTP_400_BAD_REQUEST)

        result = target_gpa(current_cgpa, summary["credits_completed"], total_credits, target)
        return Response(
            {
                "target": target,
                "current_cgpa": current_cgpa,
                "credits_completed": summary["credits_completed"],
                "total_credits_required": total_credits,
                "credits_remaining": max(Decimal("0"), total_credits - summary["credits_completed"]),
                "max_grade_point": max_grade_point(),
                **result,
            }
        )


class MyCourseRecordListCreateView(APIView):
    """GET: list my records. POST: add one."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        queryset = (
            StudentCourseRecord.objects.filter(user=request.user)
            .select_related("course")
            .order_by("-term", "course__code")
        )
        data = StudentCourseRecordSerializer(queryset, many=True).data
        return Response({"results": data, "count": len(data)})

    def post(self, request):
        serializer = StudentCourseRecordWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        data = serializer.validated_data
        try:
            with transaction.atomic():
                record = StudentCourseRecord.objects.create(
                    user=request.user,
                    course=data["course_code"],
                    status=data["status"],
                    grade=data.get("grade", ""),
                    term=data.get("term", ""),
                )
        except IntegrityError:
            return _error_response(
                "You already have a record for this course in that term.",
                status.HTTP_400_BAD_REQUEST,
            )
        return Response(StudentCourseRecordSerializer(record).data, status=status.HTTP_201_CREATED)


class MyCourseRecordDetailView(APIView):
    """PATCH/DELETE one of my records (ownership enforced by the queryset filter)."""

    authentication_classes = SHARED_AUTH_CLASSES
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def _get_object(self, request, pk):
        return StudentCourseRecord.objects.filter(pk=pk, user=request.user).select_related("course").first()

    def patch(self, request, pk):
        record = self._get_object(request, pk)
        if record is None:
            return _error_response("Course record not found.", status.HTTP_404_NOT_FOUND)

        payload = dict(request.data)
        payload.setdefault("course_code", record.course.code)
        payload.setdefault("status", record.status)
        serializer = StudentCourseRecordWriteSerializer(data=payload)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                serializer.errors,
            )
        data = serializer.validated_data
        try:
            with transaction.atomic():
                record.course = data["course_code"]
                record.status = data["status"]
                record.grade = data.get("grade", "")
                record.term = data.get("term", record.term)
                record.save()
        except IntegrityError:
            return _error_response(
                "You already have a record for this course in that term.",
                status.HTTP_400_BAD_REQUEST,
            )
        return Response(StudentCourseRecordSerializer(record).data)

    def put(self, request, pk):
        return self.patch(request, pk)

    def delete(self, request, pk):
        record = self._get_object(request, pk)
        if record is None:
            return _error_response("Course record not found.", status.HTTP_404_NOT_FOUND)
        record.delete()
        return Response({"detail": "Course record removed."})
