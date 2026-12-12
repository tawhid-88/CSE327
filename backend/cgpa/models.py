from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models


class GradeScaleEntry(models.Model):
    """One row of the university grade-point table (A = 4.00, A- = 3.70, ...)."""

    grade = models.CharField(max_length=5, unique=True)
    grade_point = models.DecimalField(max_digits=3, decimal_places=2)
    is_passing = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["sort_order", "grade"]

    def save(self, *args, **kwargs):
        self.grade = (self.grade or "").strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.grade} ({self.grade_point})"


class Course(models.Model):
    """A catalog course: code, title, credit hours and optional department link."""

    code = models.CharField(max_length=20, unique=True, db_index=True)
    title = models.CharField(max_length=200)
    credits = models.PositiveSmallIntegerField(
        default=3,
        validators=[MinValueValidator(0)],
    )
    department = models.ForeignKey(
        "pabx_directory.Department",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="courses",
    )
    description = models.CharField(max_length=500, blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["code"]
        indexes = [
            models.Index(fields=["is_active", "code"], name="cgpa_active_code_idx"),
        ]

    def save(self, *args, **kwargs):
        self.code = "".join((self.code or "").split()).upper()
        self.title = " ".join((self.title or "").split())
        self.description = " ".join((self.description or "").split())
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.code} - {self.title}"


class CoursePrerequisite(models.Model):
    """Directed edge: `course` requires `prerequisite` to be completed first."""

    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name="prerequisite_links",
    )
    prerequisite = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name="required_by_links",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["course__code", "prerequisite__code"]
        constraints = [
            models.UniqueConstraint(
                fields=["course", "prerequisite"],
                name="cgpa_unique_prerequisite",
            ),
            models.CheckConstraint(
                condition=~models.Q(course=models.F("prerequisite")),
                name="cgpa_no_self_prerequisite",
            ),
        ]

    def clean(self):
        if self.course_id and self.course_id == self.prerequisite_id:
            raise ValidationError("A course cannot be its own prerequisite.")

    def __str__(self):
        return f"{self.course.code} requires {self.prerequisite.code}"


class StudentCourseRecord(models.Model):
    """A course a student has completed, is taking, or plans to take."""

    class Status(models.TextChoices):
        COMPLETED = "completed", "Completed"
        IN_PROGRESS = "in_progress", "In progress"
        PLANNED = "planned", "Planned"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="course_records",
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name="student_records",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PLANNED,
        db_index=True,
    )
    grade = models.CharField(max_length=5, blank=True, default="")
    term = models.CharField(max_length=30, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-term", "course__code"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "course", "term"],
                name="cgpa_unique_record",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "status"], name="cgpa_user_status_idx"),
        ]

    def save(self, *args, **kwargs):
        self.grade = (self.grade or "").strip().upper()
        self.term = " ".join((self.term or "").split())
        super().save(*args, **kwargs)

    def clean(self):
        if self.status == self.Status.COMPLETED and not self.grade:
            raise ValidationError("A completed course needs a grade.")
        if self.status != self.Status.COMPLETED and self.grade:
            raise ValidationError("Only completed courses can have a grade.")

    def __str__(self):
        return f"{self.user} - {self.course.code} ({self.get_status_display()})"


class DegreeProgram(models.Model):
    """An undergraduate degree program and its graduation credit requirement."""

    class DegreeType(models.TextChoices):
        BSC = "bsc", "B.Sc."
        BBA = "bba", "B.B.A."
        BA = "ba", "B.A."
        BSS = "bss", "B.S.S."
        PHARMD = "pharmd", "Pharm.D."
        OTHER = "other", "Other"

    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=200)
    id_prefix = models.CharField(
        max_length=10,
        blank=True,
        default="",
        help_text=(
            "The last two digits of an NSU student ID that belong to this program, "
            'e.g. "42" for CSE. Students are matched automatically from their ID.'
        ),
    )
    degree_type = models.CharField(
        max_length=20,
        choices=DegreeType.choices,
        default=DegreeType.OTHER,
    )
    department = models.ForeignKey(
        "pabx_directory.Department",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="degree_programs",
    )
    total_credits = models.PositiveSmallIntegerField(default=0)
    catalog_year = models.CharField(max_length=20, blank=True, default="")
    source_url = models.URLField(blank=True, default="")
    notes = models.CharField(max_length=500, blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        indexes = [
            models.Index(fields=["is_active", "code"], name="cgpa_program_active_idx"),
        ]

    def save(self, *args, **kwargs):
        self.code = "".join((self.code or "").split()).upper()
        self.name = " ".join((self.name or "").split())
        self.id_prefix = "".join((self.id_prefix or "").split())
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.code} - {self.name}"


class ProgramRequirement(models.Model):
    """One credit bucket of a curriculum ("Core Courses", "GED", "Open Credit")."""

    class Kind(models.TextChoices):
        CORE = "core", "Core"
        GED = "ged", "GED"
        MATH_SCIENCE = "math_science", "Mathematics & Basic Science"
        MAJOR_ELECTIVE = "major_elective", "Major Elective"
        CAPSTONE = "capstone", "Capstone"
        OPEN_CREDIT = "open_credit", "Open Credit"
        OTHER = "other", "Other"

    program = models.ForeignKey(
        DegreeProgram,
        on_delete=models.CASCADE,
        related_name="requirements",
    )
    name = models.CharField(max_length=120)
    kind = models.CharField(
        max_length=20,
        choices=Kind.choices,
        default=Kind.OTHER,
    )
    required_credits = models.PositiveSmallIntegerField(default=0)
    sort_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["sort_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["program", "name"],
                name="cgpa_unique_requirement",
            ),
        ]

    def save(self, *args, **kwargs):
        self.name = " ".join((self.name or "").split())
        super().save(*args, **kwargs)

    def clean(self):
        if not self.program_id or self.kind != self.Kind.OPEN_CREDIT:
            return
        # Partial unique constraints are not supported on MySQL, so the
        # "at most one Open Credit bucket per program" rule lives here.
        duplicates = ProgramRequirement.objects.filter(
            program_id=self.program_id,
            kind=self.Kind.OPEN_CREDIT,
        )
        if self.pk:
            duplicates = duplicates.exclude(pk=self.pk)
        if duplicates.exists():
            raise ValidationError(
                "A program can have only one Open Credit requirement."
            )

    def __str__(self):
        return f"{self.program.code} / {self.name}"


class CurriculumCourse(models.Model):
    """Maps a catalog course into one requirement bucket of one program."""

    program = models.ForeignKey(
        DegreeProgram,
        on_delete=models.CASCADE,
        related_name="curriculum_courses",
    )
    requirement = models.ForeignKey(
        ProgramRequirement,
        on_delete=models.CASCADE,
        related_name="courses",
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name="curriculum_entries",
    )
    is_required = models.BooleanField(default=True)
    note = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["requirement__sort_order", "course__code"]
        constraints = [
            models.UniqueConstraint(
                fields=["program", "course"],
                name="cgpa_unique_curriculum_course",
            ),
        ]
        indexes = [
            models.Index(
                fields=["program", "requirement"],
                name="cgpa_curriculum_lookup_idx",
            ),
        ]

    def clean(self):
        if (
            self.requirement_id
            and self.program_id
            and self.requirement.program_id != self.program_id
        ):
            raise ValidationError(
                "The requirement must belong to the same degree program."
            )

    def __str__(self):
        return f"{self.program.code} / {self.course.code}"


class StudentProgram(models.Model):
    """The degree program a student has declared. One row per user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="cgpa_program",
    )
    program = models.ForeignKey(
        DegreeProgram,
        on_delete=models.PROTECT,
        related_name="students",
    )
    declared_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.user} - {self.program.code}"


class PlannedCourse(models.Model):
    """A course a student intends to take in a specific term.

    This is the student's own term-by-term plan, separate from course records:
    a planned course is not a record until it is taken. One row per course, so
    moving a course to another term is an update, not a delete-and-add.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="planned_courses",
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name="planned_entries",
    )
    term = models.CharField(max_length=30)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["term", "course__code"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "course"],
                name="cgpa_unique_planned_course",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "term"], name="cgpa_plan_user_term_idx"),
        ]

    def save(self, *args, **kwargs):
        self.term = " ".join((self.term or "").split())
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user} - {self.course.code} ({self.term})"


class StudentAcademicBaseline(models.Model):
    """A student's prior record entered as totals instead of per course.

    New students can either add each past course or, if that is too much, enter
    just how many credits they have completed and their CGPA. The baseline is
    folded into the CGPA and the degree total; it is not mapped to requirement
    buckets, because the individual courses are unknown.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="cgpa_baseline",
    )
    credits_completed = models.PositiveSmallIntegerField(default=0)
    cgpa = models.DecimalField(max_digits=3, decimal_places=2, null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    @property
    def quality_points(self):
        if self.cgpa is None:
            return Decimal("0")
        return Decimal(self.credits_completed) * Decimal(self.cgpa)

    def clean(self):
        if self.credits_completed and self.cgpa is None:
            raise ValidationError("Enter the CGPA that goes with your completed credits.")
        if self.cgpa is not None and not (Decimal("0") <= Decimal(self.cgpa) <= Decimal("4.00")):
            raise ValidationError("CGPA must be between 0.00 and 4.00.")

    def __str__(self):
        return f"{self.user} - {self.credits_completed} cr @ {self.cgpa}"
