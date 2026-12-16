import json
from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from .models import (
    Course,
    CoursePrerequisite,
    DegreeProgram,
    GradeScaleEntry,
    StudentCourseRecord,
)
from .services import would_create_cycle


class GradeScaleEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = GradeScaleEntry
        fields = ["grade", "grade_point", "is_passing", "sort_order"]


class DegreeProgramSerializer(serializers.ModelSerializer):
    degree_type_label = serializers.CharField(source="get_degree_type_display", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True, default="")
    has_curriculum = serializers.SerializerMethodField()
    curriculum_course_count = serializers.SerializerMethodField()

    class Meta:
        model = DegreeProgram
        fields = [
            "id",
            "code",
            "name",
            "id_prefix",
            "degree_type",
            "degree_type_label",
            "department_name",
            "total_credits",
            "catalog_year",
            "source_url",
            "is_active",
            "has_curriculum",
            "curriculum_course_count",
        ]

    def get_has_curriculum(self, obj):
        return bool(self.get_curriculum_course_count(obj))

    def get_curriculum_course_count(self, obj):
        # List endpoints annotate the count; a single program falls back to a query.
        annotated = getattr(obj, "curriculum_course_count", None)
        if annotated is not None:
            return annotated
        return obj.curriculum_courses.count()


class DegreeProgramWriteSerializer(serializers.Serializer):
    """Edit a program's own details without re-importing its curriculum."""

    code = serializers.CharField(max_length=20, required=False)
    name = serializers.CharField(max_length=200, required=False)
    id_prefix = serializers.CharField(
        max_length=10, required=False, allow_blank=True
    )
    degree_type = serializers.ChoiceField(
        choices=DegreeProgram.DegreeType.choices, required=False
    )
    total_credits = serializers.IntegerField(min_value=0, max_value=400, required=False)
    catalog_year = serializers.CharField(
        max_length=20, required=False, allow_blank=True
    )
    source_url = serializers.URLField(
        max_length=500, required=False, allow_blank=True
    )
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True)
    department = serializers.CharField(
        max_length=200, required=False, allow_blank=True
    )
    is_active = serializers.BooleanField(required=False)

    def validate_code(self, value):
        code = "".join((value or "").split()).upper()
        if not code:
            raise serializers.ValidationError("Enter a program code.")
        clash = DegreeProgram.objects.filter(code__iexact=code)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("Another program already uses that code.")
        return code

    def validate_id_prefix(self, value):
        prefix = "".join((value or "").split())
        if not prefix:
            return ""
        if not prefix.isdigit():
            raise serializers.ValidationError(
                "Use digits only — the last two digits of an NSU student ID."
            )
        if len(prefix) != 2:
            raise serializers.ValidationError(
                "Use exactly two digits — the last two digits of an NSU student ID, e.g. 42."
            )
        # One code can only select one program, otherwise the ID match is
        # ambiguous. Inactive programs are ignored so a code can be moved.
        clash = DegreeProgram.objects.filter(id_prefix=prefix, is_active=True)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        other = clash.first()
        if other is not None:
            raise serializers.ValidationError(
                f"Code {prefix} already selects {other.code}. Clear it there first."
            )
        return prefix

    def validate_department(self, value):
        name = " ".join((value or "").split())
        if not name:
            return None
        from pabx_directory.models import Department

        department = Department.objects.filter(name__iexact=name).first()
        if department is None:
            raise serializers.ValidationError("No department with that name.")
        return department

    def validate(self, attrs):
        if "total_credits" in attrs and self.instance is not None:
            bucket_total = sum(
                row.required_credits for row in self.instance.requirements.all()
            )
            if bucket_total and attrs["total_credits"] != bucket_total:
                raise serializers.ValidationError(
                    {
                        "total_credits": (
                            f"The requirement buckets add up to {bucket_total} credits. "
                            "Change the buckets in the curriculum form to change the total."
                        )
                    }
                )
        return attrs

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        return instance


class ProgramProfileSerializer(serializers.Serializer):
    program = DegreeProgramSerializer(allow_null=True)
    program_source = serializers.CharField(allow_null=True, allow_blank=True)
    declared_at = serializers.DateTimeField(allow_null=True)


class ProgramProfileWriteSerializer(serializers.Serializer):
    """``{program_code}`` — the code is matched the way it is stored (upper-case)."""

    program_code = serializers.CharField(max_length=20, trim_whitespace=True)

    def validate_program_code(self, value):
        code = "".join((value or "").split()).upper()
        program = DegreeProgram.objects.filter(code=code, is_active=True).first()
        if program is None:
            raise serializers.ValidationError("No active degree program with that code.")
        return program


class PlanEntryWriteSerializer(serializers.Serializer):
    """Add or move one planned course: body ``{course_code, term}``."""

    course_code = serializers.CharField(max_length=20)
    term = serializers.CharField(max_length=30)

    def validate_course_code(self, value):
        code = "".join((value or "").split()).upper()
        course = Course.objects.filter(code=code, is_active=True).first()
        if course is None:
            raise serializers.ValidationError(f"No active course with code {code}.")
        return course

    def validate_term(self, value):
        term = " ".join((value or "").split())
        if not term:
            raise serializers.ValidationError("Choose the term you plan to take it in.")
        return term

    def validate(self, attrs):
        course = attrs["course_code"]
        for record in StudentCourseRecord.objects.filter(
            user=self.context["request"].user, course=course
        ):
            if record.status == StudentCourseRecord.Status.COMPLETED:
                raise serializers.ValidationError(
                    {"course_code": f"You have already completed {course.code}."}
                )
        return attrs


class WhatIfCourseSerializer(serializers.Serializer):
    course_code = serializers.CharField(max_length=20)
    grade = serializers.CharField(
        max_length=5, required=False, allow_blank=True, default=""
    )


class WhatIfRequestSerializer(serializers.Serializer):
    """What-if request: ``{courses: [{course_code, grade?}], term?}``."""

    courses = WhatIfCourseSerializer(many=True, allow_empty=False)
    term = serializers.CharField(max_length=30, required=False, allow_blank=True)

    def validate_courses(self, value):
        if len(value) > 12:
            raise serializers.ValidationError("Simulate at most 12 courses at once.")
        resolved = []
        for row in value:
            code = "".join((row["course_code"] or "").split()).upper()
            course = Course.objects.filter(code=code, is_active=True).first()
            if course is None:
                raise serializers.ValidationError(f"No active course with code {code}.")
            grade = (row.get("grade") or "").strip().upper()
            if grade and not GradeScaleEntry.objects.filter(grade=grade).exists():
                raise serializers.ValidationError(
                    {"grade": f"Unknown grade {grade} for {code}."}
                )
            resolved.append({"course": course, "grade": grade})
        return resolved


class AcademicBaselineSerializer(serializers.Serializer):
    """Read/write the prior-credits baseline (completed credits + CGPA)."""

    credits_completed = serializers.IntegerField(min_value=0, max_value=300, required=False, default=0)
    cgpa = serializers.DecimalField(
        max_digits=3,
        decimal_places=2,
        min_value=Decimal("0.00"),
        max_value=Decimal("4.00"),
        required=False,
        allow_null=True,
        default=None,
    )

    def validate(self, attrs):
        credits = attrs.get("credits_completed") or 0
        cgpa = attrs.get("cgpa")
        if credits and cgpa is None:
            raise serializers.ValidationError(
                {"cgpa": "Enter the CGPA that goes with your completed credits."}
            )
        if not credits:
            attrs["cgpa"] = None
        return attrs


class CourseSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True, default="")
    prerequisites = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = [
            "id",
            "code",
            "title",
            "credits",
            "department",
            "department_name",
            "description",
            "is_active",
            "prerequisites",
        ]

    def get_prerequisites(self, obj):
        return sorted(
            edge.prerequisite.code
            for edge in obj.prerequisite_links.select_related("prerequisite")
        )


class StudentCourseRecordSerializer(serializers.ModelSerializer):
    course_code = serializers.CharField(source="course.code", read_only=True)
    course_title = serializers.CharField(source="course.title", read_only=True)
    credits = serializers.IntegerField(source="course.credits", read_only=True)
    grade_point = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = StudentCourseRecord
        fields = [
            "id",
            "course",
            "course_code",
            "course_title",
            "credits",
            "status",
            "status_label",
            "grade",
            "grade_point",
            "term",
            "created_at",
            "updated_at",
        ]

    def get_grade_point(self, obj):
        if not obj.grade:
            return None
        entry = GradeScaleEntry.objects.filter(grade=obj.grade).first()
        return entry.grade_point if entry else None


class StudentCourseRecordWriteSerializer(serializers.Serializer):
    """Create/update a student's own course record."""

    course_code = serializers.CharField(max_length=20)
    status = serializers.ChoiceField(choices=StudentCourseRecord.Status.choices)
    grade = serializers.CharField(required=False, allow_blank=True, max_length=5)
    term = serializers.CharField(required=False, allow_blank=True, max_length=30)

    def validate_course_code(self, value):
        code = "".join((value or "").split()).upper()
        course = Course.objects.filter(code=code, is_active=True).first()
        if course is None:
            raise serializers.ValidationError(f"No active course with code {code}.")
        return course

    def validate(self, attrs):
        status = attrs["status"]
        grade = (attrs.get("grade") or "").strip().upper()
        if status == StudentCourseRecord.Status.COMPLETED:
            if not grade:
                raise serializers.ValidationError({"grade": "A completed course needs a grade."})
            if not GradeScaleEntry.objects.filter(grade=grade).exists():
                raise serializers.ValidationError({"grade": f"Unknown grade {grade}."})
            attrs["grade"] = grade
        else:
            attrs["grade"] = ""
        return attrs


class CourseWriteSerializer(serializers.Serializer):
    """Admin-only catalog write with prerequisite cycle protection."""

    code = serializers.CharField(max_length=20)
    title = serializers.CharField(max_length=200)
    credits = serializers.IntegerField(min_value=0, max_value=12, required=False, default=3)
    description = serializers.CharField(required=False, allow_blank=True, max_length=500)
    is_active = serializers.BooleanField(required=False, default=True)
    prerequisite_codes = serializers.ListField(
        child=serializers.CharField(max_length=20),
        required=False,
        allow_empty=True,
    )

    def validate_code(self, value):
        return "".join((value or "").split()).upper()

    def validate(self, attrs):
        codes = ["".join((c or "").split()).upper() for c in attrs.get("prerequisite_codes") or []]
        attrs["prerequisite_codes"] = sorted(set(codes))
        return attrs

    def save(self, **kwargs):
        instance = self.context.get("instance")
        data = dict(self.validated_data)
        codes = data.pop("prerequisite_codes", [])
        with transaction.atomic():
            if instance is None:
                course = Course.objects.create(**data)
            else:
                course = instance
                for field, value in data.items():
                    setattr(course, field, value)
                course.save()

            CoursePrerequisite.objects.filter(course=course).delete()
            for code in codes:
                prerequisite = Course.objects.filter(code=code).first()
                if prerequisite is None:
                    raise serializers.ValidationError(
                        {"prerequisite_codes": f"Unknown course {code}."}
                    )
                if would_create_cycle(course, prerequisite):
                    raise serializers.ValidationError(
                        {"prerequisite_codes": f"{code} would create a prerequisite cycle."}
                    )
                CoursePrerequisite.objects.create(course=course, prerequisite=prerequisite)
        return course


class CurriculumImportSerializer(serializers.Serializer):
    """Admin input for importing a curriculum: pasted text, JSON, a link, or a mix.

    ``text`` is plain text copied from a curriculum sheet; the server reads it
    into a payload (see :mod:`cgpa.curriculum_text`). ``curriculum`` is the
    pasted JSON. It may arrive as text (a textarea) or as an already-parsed
    object; both are normalized to the raw text, which
    :func:`cgpa.curriculum_import.parse_curriculum_text` then validates so the
    administrator gets a specific message instead of a generic field error.
    ``source_url`` is recorded as the curriculum's provenance and, when neither
    text nor JSON is pasted, is fetched for the JSON it serves. ``dry_run``
    defaults to true: validate and report, write nothing.
    """

    source_url = serializers.CharField(required=False, allow_blank=True, max_length=500)
    curriculum = serializers.JSONField(required=False, allow_null=True)
    text = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    dry_run = serializers.BooleanField(required=False, default=True)

    def validate_source_url(self, value):
        url = (value or "").strip()
        if url and not url.lower().startswith(("http://", "https://")):
            raise serializers.ValidationError(
                "Paste a full link starting with http:// or https://."
            )
        return url

    def validate_curriculum(self, value):
        # A JSONField hands back a parsed object; keep the text form so the
        # importer can report line/column on bad JSON.
        if value is None:
            return ""
        if isinstance(value, str):
            return value
        return json.dumps(value)

    def validate(self, attrs):
        if (
            not (attrs.get("text") or "").strip()
            and not (attrs.get("curriculum") or "").strip()
            and not attrs.get("source_url")
        ):
            raise serializers.ValidationError(
                {
                    "detail": "Paste the curriculum text or JSON, "
                    "or a link to a file that serves it."
                }
            )
        return attrs
