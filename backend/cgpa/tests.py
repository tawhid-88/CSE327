import json
import tempfile
from decimal import Decimal
from io import StringIO
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError
from django.test import TestCase
from rest_framework.test import APIClient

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
from .services import (
    allocate_records,
    compute_cgpa,
    course_eligibility,
    curriculum_progress,
    effective_program,
    next_semester_plan,
    prerequisite_chain,
    program_from_student_id,
    simulate_term,
    target_gpa,
    term_plan,
)

User = get_user_model()

SCALE = [
    ("A", "4.00"), ("A-", "3.70"), ("B+", "3.30"), ("B", "3.00"), ("B-", "2.70"),
    ("C+", "2.30"), ("C", "2.00"), ("C-", "1.70"), ("D+", "1.30"), ("D", "1.00"),
    ("F", "0.00"),
]


class CgpaTestBase(TestCase):
    def setUp(self):
        for order, (grade, point) in enumerate(SCALE, start=1):
            GradeScaleEntry.objects.create(
                grade=grade,
                grade_point=Decimal(point),
                is_passing=grade != "F",
                sort_order=order,
            )
        self.student = User.objects.create_user(
            username="cgpa_student", email="s@northsouth.edu",
            password="StrongPassword123!", student_id="2410001042",
        )
        self.other = User.objects.create_user(
            username="cgpa_other", email="o@northsouth.edu",
            password="StrongPassword123!", student_id="2410001043",
        )
        self.admin = User.objects.create_user(
            username="cgpa_admin", email="a@northsouth.edu",
            password="StrongPassword123!", is_staff=True,
        )
        self.cse115 = Course.objects.create(code="CSE115", title="Programming I", credits=3)
        self.cse215 = Course.objects.create(code="CSE215", title="Programming II", credits=3)
        self.cse225 = Course.objects.create(code="CSE225", title="Data Structures", credits=3)
        self.cse311 = Course.objects.create(code="CSE311", title="Databases", credits=3)
        CoursePrerequisite.objects.create(course=self.cse215, prerequisite=self.cse115)
        CoursePrerequisite.objects.create(course=self.cse225, prerequisite=self.cse215)
        CoursePrerequisite.objects.create(course=self.cse311, prerequisite=self.cse225)

    def _client(self, user=None):
        client = APIClient()
        if user is not None:
            client.force_authenticate(user=user)
        return client

    def _complete(self, course, grade="A", user=None, term="Spring 2026"):
        return StudentCourseRecord.objects.create(
            user=user or self.student, course=course,
            status=StudentCourseRecord.Status.COMPLETED, grade=grade, term=term,
        )

    def _curriculum(self, code="BTEST", total_credits=12, open_credits=9):
        """A small program: one core bucket and one Open Credit bucket."""
        program = DegreeProgram.objects.create(
            code=code,
            name=f"Test {code}",
            degree_type=DegreeProgram.DegreeType.BSC,
            total_credits=total_credits,
        )
        core = ProgramRequirement.objects.create(
            program=program, name="Core Courses",
            kind=ProgramRequirement.Kind.CORE, required_credits=total_credits - open_credits,
            sort_order=1,
        )
        open_bucket = ProgramRequirement.objects.create(
            program=program, name="Open Credit",
            kind=ProgramRequirement.Kind.OPEN_CREDIT, required_credits=open_credits,
            sort_order=2,
        )
        return program, core, open_bucket

    def _outside_courses(self, count=4):
        return [
            Course.objects.create(
                code=f"ECO10{index}", title=f"Outside Course {index}", credits=3
            )
            for index in range(1, count + 1)
        ]


class CgpaModelTests(CgpaTestBase):
    def test_course_code_is_normalised(self):
        course = Course.objects.create(code="  cse 499a ", title="Capstone", credits=2)
        self.assertEqual(course.code, "CSE499A")

    def test_self_prerequisite_is_rejected(self):
        edge = CoursePrerequisite(course=self.cse115, prerequisite=self.cse115)
        with self.assertRaises(Exception):
            edge.full_clean()

    def test_completed_record_requires_grade(self):
        record = StudentCourseRecord(
            user=self.student, course=self.cse115,
            status=StudentCourseRecord.Status.COMPLETED,
        )
        with self.assertRaises(Exception):
            record.full_clean()


class CgpaServiceTests(CgpaTestBase):
    def test_empty_records_give_no_cgpa(self):
        summary = compute_cgpa(self.student)
        self.assertIsNone(summary["cgpa"])
        self.assertEqual(summary["credits_completed"], 0)

    def test_weighted_cgpa(self):
        self._complete(self.cse115, "A")    # 3 * 4.00 = 12
        self._complete(self.cse215, "B")    # 3 * 3.00 = 9
        summary = compute_cgpa(self.student)
        self.assertEqual(summary["credits_completed"], 6)
        self.assertEqual(summary["cgpa"], Decimal("3.50"))

    def test_failing_grade_counts_in_denominator(self):
        self._complete(self.cse115, "A")
        self._complete(self.cse215, "F")
        summary = compute_cgpa(self.student)
        self.assertEqual(summary["cgpa"], Decimal("2.00"))

    def test_cycle_detection(self):
        from .services import would_create_cycle
        self.assertTrue(would_create_cycle(self.cse115, self.cse311))
        self.assertFalse(would_create_cycle(self.cse311, self.cse115))

    def test_prerequisite_chain_statuses(self):
        self._complete(self.cse115, "A")
        StudentCourseRecord.objects.create(
            user=self.student, course=self.cse215,
            status=StudentCourseRecord.Status.IN_PROGRESS, term="Spring 2026",
        )
        chain = {node["code"]: node["status"] for node in prerequisite_chain(self.student, self.cse311)}
        self.assertEqual(chain["CSE115"], "completed")
        self.assertEqual(chain["CSE215"], "in_progress")
        self.assertEqual(chain["CSE225"], "not_taken")

    def test_eligibility_labels(self):
        self._complete(self.cse115, "A")
        StudentCourseRecord.objects.create(
            user=self.student, course=self.cse215,
            status=StudentCourseRecord.Status.IN_PROGRESS, term="Spring 2026",
        )
        self.assertEqual(course_eligibility(self.student, self.cse115)[0], "completed")
        self.assertEqual(course_eligibility(self.student, self.cse215)[0], "enrolled")
        label, missing = course_eligibility(self.student, self.cse225)
        self.assertEqual(label, "needs_prerequisite")
        self.assertEqual(missing, ["CSE215"])

    def test_target_gpa_possible(self):
        # (3.50*130 - 3.00*60) / 70 = 275/70 = 3.9285...
        result = target_gpa(Decimal("3.00"), 60, 130, Decimal("3.50"))
        self.assertTrue(result["possible"])
        self.assertEqual(result["required_gpa"], Decimal("3.93"))
        self.assertEqual(result["difficulty"], "very_hard")

    def test_target_gpa_unreachable(self):
        result = target_gpa(Decimal("2.00"), 60, 130, Decimal("4.00"))
        self.assertFalse(result["possible"])
        self.assertEqual(result["difficulty"], "impossible")

    def test_target_gpa_no_credits_left(self):
        result = target_gpa(Decimal("3.50"), 130, 130, Decimal("3.60"))
        self.assertFalse(result["possible"])
        self.assertEqual(result["difficulty"], "done")

    def test_target_above_ceiling(self):
        result = target_gpa(Decimal("3.00"), 60, 130, Decimal("4.50"))
        self.assertFalse(result["possible"])
        self.assertEqual(result["difficulty"], "impossible")


class CgpaApiTests(CgpaTestBase):
    def test_summary_requires_login(self):
        res = self._client().get("/api/cgpa/me/")
        self.assertIn(res.status_code, (401, 403))

    def test_summary_returns_scale(self):
        res = self._client(self.student).get("/api/cgpa/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["grade_scale"]), 11)
        self.assertIsNone(res.data["cgpa"])

    def test_create_and_list_record(self):
        client = self._client(self.student)
        res = client.post(
            "/api/cgpa/records/",
            {"course_code": "CSE115", "status": "completed", "grade": "a-", "term": "Spring 2026"},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["grade"], "A-")
        self.assertEqual(Decimal(str(res.data["grade_point"])), Decimal("3.70"))

        listed = client.get("/api/cgpa/records/")
        self.assertEqual(listed.data["count"], 1)

    def test_record_without_grade_fails(self):
        res = self._client(self.student).post(
            "/api/cgpa/records/", {"course_code": "CSE115", "status": "completed"}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_cannot_edit_another_students_record(self):
        record = self._complete(self.cse115, "A", user=self.other)
        res = self._client(self.student).patch(
            f"/api/cgpa/records/{record.pk}/", {"status": "planned"}, format="json"
        )
        self.assertEqual(res.status_code, 404)

    def test_delete_removes_record(self):
        record = self._complete(self.cse115, "A")
        res = self._client(self.student).delete(f"/api/cgpa/records/{record.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(StudentCourseRecord.objects.filter(pk=record.pk).exists())

    def test_course_detail_includes_chain(self):
        res = self._client(self.student).get(f"/api/cgpa/courses/{self.cse311.pk}/")
        self.assertEqual(res.status_code, 200)
        codes = [node["code"] for node in res.data["prerequisite_chain"]]
        self.assertEqual(codes, ["CSE115", "CSE215", "CSE225", "CSE311"])

    def test_eligibility_endpoint(self):
        self._complete(self.cse115, "A")
        res = self._client(self.student).get("/api/cgpa/eligibility/")
        self.assertEqual(res.status_code, 200)
        rows = {row["code"]: row["eligibility"] for row in res.data["results"]}
        self.assertEqual(rows["CSE215"], "available")
        self.assertEqual(rows["CSE225"], "needs_prerequisite")
        self.assertNotIn("CSE115", rows)

    def test_target_endpoint(self):
        res = self._client(self.student).get("/api/cgpa/target/?target=3.5")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["target"], Decimal("3.5"))
        self.assertIn("required_gpa", res.data)

    def test_target_endpoint_requires_target(self):
        res = self._client(self.student).get("/api/cgpa/target/")
        self.assertEqual(res.status_code, 400)


class SeedCommandTests(CgpaTestBase):
    def test_seed_is_idempotent(self):
        out = StringIO()
        call_command("seed_cgpa", stdout=out)
        first = Course.objects.count()
        call_command("seed_cgpa", stdout=out)
        self.assertEqual(Course.objects.count(), first)
        self.assertEqual(GradeScaleEntry.objects.count(), 11)


class CurriculumModelTests(CgpaTestBase):
    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()

    def test_curriculum_course_rejects_a_requirement_from_another_program(self):
        other, other_core, _ = self._curriculum(code="BOTHER", total_credits=12, open_credits=3)
        entry = CurriculumCourse(
            program=self.program, requirement=other_core, course=self.cse115
        )
        with self.assertRaises(ValidationError):
            entry.full_clean()

    def test_a_course_can_sit_in_only_one_bucket(self):
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )
        with self.assertRaises(IntegrityError):
            CurriculumCourse.objects.create(
                program=self.program, requirement=self.open_bucket, course=self.cse115
            )

    def test_a_program_can_have_only_one_open_credit_bucket(self):
        duplicate = ProgramRequirement(
            program=self.program,
            name="Free Electives",
            kind=ProgramRequirement.Kind.OPEN_CREDIT,
            required_credits=3,
        )
        with self.assertRaises(ValidationError):
            duplicate.full_clean()

    def test_program_code_is_normalised(self):
        program = DegreeProgram.objects.create(
            code="  b test 2 ", name="  Test   Two ", total_credits=12
        )
        self.assertEqual(program.code, "BTEST2")
        self.assertEqual(program.name, "Test Two")


class CurriculumServiceTests(CgpaTestBase):
    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )
        StudentProgram.objects.create(user=self.student, program=self.program)
        self.outside = self._outside_courses(4)

    def _terms(self, courses):
        terms = ["Fall 2025", "Spring 2026", "Fall 2026", "Spring 2027"]
        return [(course, terms[index]) for index, course in enumerate(courses)]

    def test_outside_credits_fill_open_credit_then_overflow_as_extra(self):
        for course, term in self._terms(self.outside):
            self._complete(course, "A", term=term)

        allocation = allocate_records(self.student, self.program)
        buckets = [slot["bucket"] for slot in allocation.values()]
        self.assertEqual(buckets.count("open_credit"), 3)
        self.assertEqual(buckets.count("extra"), 1)

        progress = curriculum_progress(self.student)
        self.assertEqual(progress["extra_credits"], Decimal("3"))
        open_row = next(
            row for row in progress["requirements"] if row["kind"] == "open_credit"
        )
        self.assertEqual(open_row["completed_credits"], Decimal("9"))
        self.assertEqual(len(progress["extra_courses"]), 1)

    def test_a_curriculum_course_counts_even_when_the_open_bucket_is_full(self):
        for course, term in self._terms(self.outside[:3]):
            self._complete(course, "A", term=term)
        self._complete(self.cse115, "A-", term="Fall 2026")

        allocation = allocate_records(self.student, self.program)
        record = StudentCourseRecord.objects.get(user=self.student, course=self.cse115)
        slot = allocation[record.pk]
        self.assertEqual(slot["bucket"], "curriculum")
        self.assertTrue(slot["counts"])

        progress = curriculum_progress(self.student)
        core_row = next(row for row in progress["requirements"] if row["kind"] == "core")
        self.assertEqual(core_row["completed_credits"], Decimal("3"))

    def test_open_credit_is_allocated_in_chronological_order(self):
        # Created out of order: the earliest term must take the open credits.
        plan = [
            (self.outside[0], "Spring 2027"),
            (self.outside[1], "Fall 2025"),
            (self.outside[2], "Spring 2026"),
            (self.outside[3], "Fall 2026"),
        ]
        for course, term in plan:
            self._complete(course, "A", term=term)

        allocation = allocate_records(self.student, self.program)
        by_code = {
            record.course.code: allocation[record.pk]
            for record in StudentCourseRecord.objects.filter(user=self.student)
        }
        self.assertEqual(by_code["ECO102"]["bucket"], "open_credit")
        self.assertEqual(by_code["ECO101"]["bucket"], "extra")

    def test_a_retake_counts_once_with_the_best_grade(self):
        self._complete(self.cse115, "F", term="Fall 2024")
        self._complete(self.cse115, "A", term="Spring 2025")

        summary = compute_cgpa(self.student)
        self.assertEqual(summary["credits_completed"], Decimal("3"))
        self.assertEqual(summary["quality_points"], Decimal("12.00"))

        progress = curriculum_progress(self.student)
        self.assertEqual(progress["credits_counted"], Decimal("3"))

    def test_progress_without_a_program_uses_the_default_total(self):
        StudentProgram.objects.filter(user=self.student).delete()
        self._complete(self.cse115, "A")
        progress = curriculum_progress(self.student)
        self.assertIsNone(progress["program"])
        self.assertEqual(progress["total_credits_required"], 130)
        self.assertEqual(progress["requirements"], [])

    def test_course_guide_rows_carry_a_curriculum_label(self):
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse215
        )
        self._complete(self.cse115, "A")
        rows = {row["code"]: row for row in next_semester_plan(self.student)}
        self.assertEqual(rows["CSE215"]["curriculum_label"]["requirement_name"], "Core Courses")
        self.assertTrue(rows["CSE215"]["counts_toward_degree"])

        # CSE225 is not in this test curriculum, so it fills Open Credit.
        self.assertEqual(rows["CSE225"]["curriculum_label"]["kind"], "open_credit")
        self.assertTrue(rows["CSE225"]["counts_toward_degree"])

    def test_course_guide_labels_outside_courses_as_not_counting_once_open_credit_is_full(self):
        for course, term in self._terms(self.outside[:3]):
            self._complete(course, "A", term=term)

        rows = {row["code"]: row for row in next_semester_plan(self.student)}
        self.assertEqual(rows["CSE225"]["curriculum_label"]["kind"], None)
        self.assertFalse(rows["CSE225"]["counts_toward_degree"])
        self.assertEqual(rows["CSE225"]["curriculum_label"]["label"], "Doesn't count")


class PriorCreditsTests(CgpaTestBase):
    """A student may report prior work as totals instead of per course."""

    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum(total_credits=120, open_credits=9)
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )
        StudentProgram.objects.create(user=self.student, program=self.program)

    def test_baseline_folds_into_the_cgpa(self):
        self._complete(self.cse115, "A", term="Spring 2026")
        StudentAcademicBaseline.objects.create(
            user=self.student, credits_completed=27, cgpa=Decimal("3.00")
        )
        summary = compute_cgpa(self.student)
        # 3 credits at 4.00 plus 27 credits at 3.00 over 30 credits.
        self.assertEqual(summary["credits_completed"], Decimal("30"))
        self.assertEqual(summary["quality_points"], Decimal("93.00"))
        self.assertEqual(summary["cgpa"], Decimal("3.10"))
        self.assertEqual(summary["prior_credits"], Decimal("27"))

    def test_summary_mode_reports_totals_without_buckets(self):
        StudentAcademicBaseline.objects.create(
            user=self.student, credits_completed=60, cgpa=Decimal("3.25")
        )
        progress = curriculum_progress(self.student)
        self.assertEqual(progress["mode"], "summary")
        self.assertEqual(progress["credits_counted"], Decimal("60"))
        self.assertEqual(progress["credits_remaining"], Decimal("60"))
        self.assertEqual(progress["percent"], 50)
        self.assertEqual(progress["requirements"], [])
        self.assertEqual(progress["prior_credits"], Decimal("60"))

    def test_baseline_requires_a_cgpa_when_credits_are_entered(self):
        baseline = StudentAcademicBaseline(user=self.student, credits_completed=30)
        with self.assertRaises(ValidationError):
            baseline.full_clean()

    def test_baseline_rejects_a_cgpa_above_the_ceiling(self):
        baseline = StudentAcademicBaseline(
            user=self.student, credits_completed=30, cgpa=Decimal("4.50")
        )
        with self.assertRaises(ValidationError):
            baseline.full_clean()


class PriorCreditsApiTests(CgpaTestBase):
    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum(total_credits=120, open_credits=9)
        StudentProgram.objects.create(user=self.student, program=self.program)

    def test_every_method_requires_authentication(self):
        client = self._client()
        for method, body in (
            ("get", None),
            ("put", {"credits_completed": 30, "cgpa": "3.50"}),
            ("delete", None),
        ):
            res = getattr(client, method)(
                "/api/cgpa/baseline/", body, format="json"
            ) if body else getattr(client, method)("/api/cgpa/baseline/")
            self.assertIn(res.status_code, (401, 403), method.upper())

    def test_get_returns_zero_until_saved(self):
        res = self._client(self.student).get("/api/cgpa/baseline/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["credits_completed"], 0)
        self.assertIsNone(res.data["cgpa"])

    def test_put_saves_totals_and_updates_summary(self):
        client = self._client(self.student)
        saved = client.put(
            "/api/cgpa/baseline/",
            {"credits_completed": 60, "cgpa": "3.50"},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["credits_completed"], 60)
        self.assertEqual(Decimal(saved.data["cgpa"]), Decimal("3.50"))

        summary = client.get("/api/cgpa/me/").data
        self.assertEqual(Decimal(summary["credits_completed"]), Decimal("60"))
        self.assertEqual(Decimal(summary["cgpa"]), Decimal("3.50"))
        self.assertEqual(Decimal(summary["total_credits_required"]), Decimal("120"))

        progress = client.get("/api/cgpa/progress/").data
        self.assertEqual(progress["mode"], "summary")
        self.assertEqual(progress["requirements"], [])

    def test_put_rejects_credits_without_a_cgpa(self):
        res = self._client(self.student).put(
            "/api/cgpa/baseline/", {"credits_completed": 60}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("error", res.data)

    def test_put_rejects_an_out_of_range_cgpa(self):
        res = self._client(self.student).put(
            "/api/cgpa/baseline/",
            {"credits_completed": 60, "cgpa": "4.50"},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

    def test_put_with_zero_credits_clears_the_cgpa(self):
        client = self._client(self.student)
        client.put(
            "/api/cgpa/baseline/", {"credits_completed": 30, "cgpa": "3.00"}, format="json"
        )
        res = client.put(
            "/api/cgpa/baseline/", {"credits_completed": 0}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["credits_completed"], 0)
        self.assertIsNone(res.data["cgpa"])

    def test_delete_clears_the_baseline(self):
        client = self._client(self.student)
        client.put(
            "/api/cgpa/baseline/", {"credits_completed": 30, "cgpa": "3.00"}, format="json"
        )
        res = client.delete("/api/cgpa/baseline/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(StudentAcademicBaseline.objects.filter(user=self.student).exists())
        self.assertEqual(client.get("/api/cgpa/progress/").data["mode"], "detailed")


class CurriculumApiTests(CgpaTestBase):
    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )

    def test_every_new_view_requires_authentication(self):
        client = self._client()
        for method, path, body in (
            ("get", "/api/cgpa/programs/", None),
            ("get", "/api/cgpa/profile/", None),
            ("put", "/api/cgpa/profile/", {"program_code": "BTEST"}),
            ("delete", "/api/cgpa/profile/", None),
            ("get", "/api/cgpa/progress/", None),
        ):
            res = getattr(client, method)(path, body, format="json") if body else getattr(
                client, method
            )(path)
            self.assertIn(res.status_code, (401, 403), f"{method.upper()} {path}")

    def test_programs_endpoint_lists_active_programs(self):
        DegreeProgram.objects.create(
            code="BHIDDEN", name="Hidden", total_credits=130, is_active=False
        )
        res = self._client(self.student).get("/api/cgpa/programs/")
        self.assertEqual(res.status_code, 200)
        codes = [row["code"] for row in res.data["results"]]
        self.assertEqual(codes, ["BTEST"])
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["curriculum_course_count"], 1)

    def test_programs_endpoint_searches_by_code_or_name(self):
        client = self._client(self.student)
        self.assertEqual(client.get("/api/cgpa/programs/?search=zzz").data["count"], 0)
        self.assertEqual(client.get("/api/cgpa/programs/?search=btest").data["count"], 1)

    def test_profile_is_null_until_declared_then_saves_and_clears(self):
        client = self._client(self.student)

        empty = client.get("/api/cgpa/profile/")
        self.assertEqual(empty.status_code, 200)
        self.assertIsNone(empty.data["program"])

        saved = client.put("/api/cgpa/profile/", {"program_code": "btest"}, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["program"]["code"], "BTEST")
        self.assertTrue(StudentProgram.objects.filter(user=self.student).exists())

        # Re-declaring keeps one row.
        client.put("/api/cgpa/profile/", {"program_code": "BTEST"}, format="json")
        self.assertEqual(StudentProgram.objects.filter(user=self.student).count(), 1)

        cleared = client.delete("/api/cgpa/profile/")
        self.assertEqual(cleared.status_code, 200)
        self.assertFalse(StudentProgram.objects.filter(user=self.student).exists())

    def test_profile_rejects_an_unknown_program_code(self):
        res = self._client(self.student).put(
            "/api/cgpa/profile/", {"program_code": "NOPE"}, format="json"
        )
        self.assertEqual(res.status_code, 404)
        self.assertIn("error", res.data)

    def test_profile_rejects_an_inactive_program(self):
        DegreeProgram.objects.create(
            code="BOLD", name="Old Program", total_credits=130, is_active=False
        )
        res = self._client(self.student).put(
            "/api/cgpa/profile/", {"program_code": "BOLD"}, format="json"
        )
        self.assertEqual(res.status_code, 404)

    def test_progress_reports_buckets_and_extra_credits(self):
        StudentProgram.objects.create(user=self.student, program=self.program)
        for course in self._outside_courses(4):
            self._complete(course, "A", term="Spring 2026")

        res = self._client(self.student).get("/api/cgpa/progress/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["program"]["code"], "BTEST")
        self.assertEqual(res.data["total_credits_required"], 12)
        self.assertEqual(Decimal(str(res.data["extra_credits"])), Decimal("3"))
        open_row = next(
            row for row in res.data["requirements"] if row["kind"] == "open_credit"
        )
        self.assertEqual(Decimal(str(open_row["completed_credits"])), Decimal("9"))
        self.assertEqual(open_row["status"], "complete")

    def test_summary_uses_the_declared_program_total(self):
        big = DegreeProgram.objects.create(code="BBIG", name="Big", total_credits=136)
        ProgramRequirement.objects.create(
            program=big, name="Core", kind=ProgramRequirement.Kind.CORE,
            required_credits=136,
        )
        StudentProgram.objects.create(user=self.student, program=big)

        res = self._client(self.student).get("/api/cgpa/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["total_credits_required"], 136)
        self.assertEqual(res.data["program"]["code"], "BBIG")

    def test_summary_query_param_overrides_the_program(self):
        StudentProgram.objects.create(user=self.student, program=self.program)
        res = self._client(self.student).get("/api/cgpa/me/?total_credits=100")
        self.assertEqual(res.data["total_credits_required"], Decimal("100"))

    def test_target_endpoint_uses_the_program_total(self):
        StudentProgram.objects.create(user=self.student, program=self.program)
        res = self._client(self.student).get("/api/cgpa/target/?target=3.5")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["total_credits_required"], Decimal("12"))


class SeedCurriculumCommandTests(CgpaTestBase):
    def _payload(self, **overrides):
        payload = {
            "source_url": "https://example.edu/curriculum",
            "verified": False,
            "program": {
                "code": "BSEED",
                "name": "Seeded Program",
                "degree_type": "bsc",
                "total_credits": 12,
                "catalog_year": "2024",
            },
            "requirements": [
                {"name": "Core Courses", "kind": "core", "required_credits": 6, "sort_order": 1},
                {"name": "Open Credit", "kind": "open_credit", "required_credits": 6, "sort_order": 2},
            ],
            "courses": [
                {"code": "CSE115", "requirement": "Core Courses"},
                {"code": "CSE215", "requirement": "Core Courses"},
            ],
        }
        payload.update(overrides)
        return payload

    def _write(self, directory, payload, name="program.json"):
        path = Path(directory) / name
        path.write_text(json.dumps(payload), encoding="utf-8")
        return str(path)

    def test_seed_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self._write(directory, self._payload())
            out = StringIO()
            call_command("seed_curriculum", file=path, stdout=out)
            self.assertEqual(DegreeProgram.objects.filter(code="BSEED").count(), 1)
            self.assertEqual(
                CurriculumCourse.objects.filter(program__code="BSEED").count(), 2
            )

            out = StringIO()
            call_command("seed_curriculum", file=path, stdout=out)
            self.assertIn("programs 0 created", out.getvalue())
            self.assertEqual(DegreeProgram.objects.filter(code="BSEED").count(), 1)
            self.assertEqual(
                CurriculumCourse.objects.filter(program__code="BSEED").count(), 2
            )

    def test_seed_removes_stale_entries(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self._write(directory, self._payload())
            call_command("seed_curriculum", file=path, stdout=StringIO())

            trimmed = self._payload()
            trimmed["courses"] = [{"code": "CSE115", "requirement": "Core Courses"}]
            trimmed["requirements"][0]["required_credits"] = 6
            trimmed["program"]["total_credits"] = 12
            path = self._write(directory, trimmed)
            call_command("seed_curriculum", file=path, stdout=StringIO())
            self.assertEqual(
                CurriculumCourse.objects.filter(program__code="BSEED").count(), 1
            )

    def test_dry_run_writes_nothing(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self._write(directory, self._payload())
            out = StringIO()
            call_command("seed_curriculum", file=path, dry_run=True, stdout=out)
            self.assertIn("nothing written", out.getvalue())
            self.assertFalse(DegreeProgram.objects.filter(code="BSEED").exists())

    def test_dry_run_reports_new_catalog_courses(self):
        with tempfile.TemporaryDirectory() as directory:
            payload = self._payload()
            payload["courses"].append(
                {"code": "NOPE101", "requirement": "Core Courses"}
            )
            path = self._write(directory, payload)
            out = StringIO()
            call_command("seed_curriculum", file=path, dry_run=True, stdout=out)
            self.assertIn("would add 1 course(s) to the catalog", out.getvalue())
            self.assertFalse(Course.objects.filter(code="NOPE101").exists())

    def test_seed_reports_catalog_courses_created(self):
        with tempfile.TemporaryDirectory() as directory:
            payload = self._payload()
            payload["courses"].append(
                {"code": "NOPE101", "requirement": "Core Courses"}
            )
            path = self._write(directory, payload)
            out = StringIO()
            call_command("seed_curriculum", file=path, stdout=out)
            self.assertIn("catalog courses 1 created", out.getvalue())

    def test_credit_sum_mismatch_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            payload = self._payload()
            payload["program"]["total_credits"] = 13
            path = self._write(directory, payload)
            with self.assertRaisesMessage(CommandError, "requirement credits sum to 12"):
                call_command("seed_curriculum", file=path, stdout=StringIO())
            self.assertFalse(DegreeProgram.objects.filter(code="BSEED").exists())

    def test_unknown_course_code_is_created_in_the_catalog(self):
        # A real curriculum lists more courses than the starter catalog; the
        # importer creates them instead of refusing the whole file.
        with tempfile.TemporaryDirectory() as directory:
            payload = self._payload()
            payload["courses"].append(
                {"code": "NOPE101", "title": "New Course", "credits": 4, "requirement": "Core Courses"}
            )
            path = self._write(directory, payload)
            call_command("seed_curriculum", file=path, stdout=StringIO())
            course = Course.objects.get(code="NOPE101")
            self.assertEqual(course.title, "New Course")
            self.assertEqual(course.credits, 4)
            self.assertTrue(
                CurriculumCourse.objects.filter(
                    program__code="BSEED", course=course
                ).exists()
            )

    def test_two_open_credit_buckets_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            payload = self._payload()
            payload["requirements"][1] = {
                "name": "Free Electives",
                "kind": "open_credit",
                "required_credits": 6,
                "sort_order": 2,
            }
            payload["requirements"].append(
                {"name": "Open Credit", "kind": "open_credit", "required_credits": 0, "sort_order": 3}
            )
            path = self._write(directory, payload)
            with self.assertRaisesMessage(CommandError, "at most one Open Credit"):
                call_command("seed_curriculum", file=path, stdout=StringIO())


class CurriculumImportApiTests(CgpaTestBase):
    URL = "/api/cgpa/curriculum/import/"

    def _payload(self, **overrides):
        payload = {
            "source_url": "https://example.edu/bscs",
            "program": {
                "code": "BIMPORT",
                "name": "Imported Program",
                "degree_type": "bsc",
                "total_credits": 12,
                "catalog_year": "2025",
            },
            "requirements": [
                {"name": "Core Courses", "kind": "core", "required_credits": 6, "sort_order": 1},
                {"name": "Open Credit", "kind": "open_credit", "required_credits": 6, "sort_order": 2},
            ],
            "courses": [
                {"code": "CSE115", "requirement": "Core Courses"},
                {"code": "CSE215", "requirement": "Core Courses"},
            ],
        }
        payload.update(overrides)
        return payload

    def test_requires_authentication(self):
        res = self._client().post(self.URL, {"curriculum": self._payload()}, format="json")
        self.assertIn(res.status_code, (401, 403))

    def test_students_cannot_import(self):
        res = self._client(self.student).post(
            self.URL, {"curriculum": self._payload()}, format="json"
        )
        self.assertEqual(res.status_code, 403)
        self.assertFalse(DegreeProgram.objects.filter(code="BIMPORT").exists())

    def test_dry_run_validates_without_writing(self):
        res = self._client(self.admin).post(
            self.URL, {"curriculum": self._payload()}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["valid"])
        self.assertFalse(res.data["imported"])
        self.assertEqual(res.data["summary"]["program"]["code"], "BIMPORT")
        self.assertEqual(res.data["summary"]["course_count"], 2)
        self.assertFalse(res.data["summary"]["existing_program"])
        self.assertFalse(DegreeProgram.objects.filter(code="BIMPORT").exists())

    def test_admin_imports_program_with_requirements_and_courses(self):
        res = self._client(self.admin).post(
            self.URL, {"curriculum": self._payload(), "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["imported"])
        program = DegreeProgram.objects.get(code="BIMPORT")
        self.assertEqual(program.total_credits, 12)
        self.assertEqual(program.source_url, "https://example.edu/bscs")
        self.assertEqual(program.requirements.count(), 2)
        self.assertEqual(
            set(program.curriculum_courses.values_list("course__code", flat=True)),
            {"CSE115", "CSE215"},
        )
        self.assertEqual(res.data["program"]["curriculum_course_count"], 2)

    def test_creates_catalog_courses_the_curriculum_lists(self):
        payload = self._payload()
        payload["courses"].append(
            {"code": "MATH999", "title": "Discrete Math II", "credits": 3, "requirement": "Core Courses"}
        )
        client = self._client(self.admin)

        preview = client.post(self.URL, {"curriculum": payload}, format="json")
        self.assertIn("MATH999", preview.data["summary"]["new_courses"])
        self.assertFalse(Course.objects.filter(code="MATH999").exists())

        res = client.post(self.URL, {"curriculum": payload, "dry_run": False}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["report"]["catalog_courses_created"], 1)
        course = Course.objects.get(code="MATH999")
        self.assertEqual(course.title, "Discrete Math II")

    def test_requirement_can_carry_its_own_course_list(self):
        payload = self._payload()
        payload.pop("courses")
        payload["requirements"][0]["courses"] = ["CSE115", "CSE215"]
        res = self._client(self.admin).post(
            self.URL, {"curriculum": payload, "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(
            CurriculumCourse.objects.filter(program__code="BIMPORT").count(), 2
        )

    def test_total_credits_defaults_to_the_bucket_sum(self):
        payload = self._payload()
        payload["program"].pop("total_credits")
        res = self._client(self.admin).post(self.URL, {"curriculum": payload}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["summary"]["program"]["total_credits"], 12)

    def test_reimport_updates_in_place(self):
        client = self._client(self.admin)
        client.post(self.URL, {"curriculum": self._payload(), "dry_run": False}, format="json")

        updated = self._payload()
        updated["courses"] = [{"code": "CSE115", "requirement": "Core Courses"}]
        res = client.post(
            self.URL, {"curriculum": updated, "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(DegreeProgram.objects.filter(code="BIMPORT").count(), 1)
        self.assertEqual(
            CurriculumCourse.objects.filter(program__code="BIMPORT").count(), 1
        )

    def test_accepts_json_pasted_as_a_string(self):
        res = self._client(self.admin).post(
            self.URL, {"curriculum": json.dumps(self._payload())}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["valid"])

    def test_reports_invalid_json(self):
        res = self._client(self.admin).post(
            self.URL, {"curriculum": "{not json"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("invalid JSON", res.data["detail"])

    def test_accepts_a_two_digit_department_code(self):
        payload = self._payload()
        payload["program"]["id_prefix"] = "42"
        res = self._client(self.admin).post(
            self.URL, {"curriculum": payload, "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(DegreeProgram.objects.get(code="BIMPORT").id_prefix, "42")

    def test_rejects_a_department_code_that_is_not_two_digits(self):
        for value in ("4", "421"):
            with self.subTest(value=value):
                payload = self._payload()
                payload["program"]["id_prefix"] = value
                res = self._client(self.admin).post(
                    self.URL, {"curriculum": payload}, format="json"
                )
                self.assertEqual(res.status_code, 400)
                self.assertIn("two digits", " ".join(res.data["errors"]["curriculum"]))

    def test_rejects_a_department_code_another_active_program_uses(self):
        DegreeProgram.objects.create(
            code="BTAKEN", name="Taken", total_credits=130, id_prefix="42"
        )
        payload = self._payload()
        payload["program"]["id_prefix"] = "42"
        res = self._client(self.admin).post(self.URL, {"curriculum": payload}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("BTAKEN", " ".join(res.data["errors"]["curriculum"]))

    def test_reports_validation_errors(self):
        broken = self._payload()
        broken["program"]["total_credits"] = 99
        res = self._client(self.admin).post(
            self.URL, {"curriculum": broken, "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("requirement credits sum to 12", " ".join(res.data["errors"]["curriculum"]))
        self.assertFalse(DegreeProgram.objects.filter(code="BIMPORT").exists())

    def test_requires_a_link_or_curriculum(self):
        res = self._client(self.admin).post(self.URL, {}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self._client(self.admin).post(
            self.URL, {"source_url": "http://127.0.0.1/curriculum.json"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("private or local", res.data["detail"])

    def test_plain_text_is_read_into_a_curriculum(self):
        text = (
            "B.Sc. in Computer Science and Engineering\n"
            "Total Credits: 6\n\n"
            "Core Courses (6 credits)\n"
            "CSE115 Introduction to Programming 3\n"
            "CSE215 Programming Language II 3\n"
        )
        res = self._client(self.admin).post(self.URL, {"text": text}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["valid"])
        self.assertFalse(res.data["imported"])
        summary = res.data["summary"]
        self.assertTrue(summary["parsed_from_text"])
        self.assertEqual(summary["program"]["code"], "BSCSE")
        self.assertEqual(summary["program"]["name"], "B.Sc. in Computer Science and Engineering")
        self.assertEqual(summary["program"]["degree_type"], "bsc")
        self.assertEqual(summary["program"]["total_credits"], 6)
        self.assertEqual(summary["course_count"], 2)
        self.assertEqual(
            res.data["summary"]["requirements"],
            [{"name": "Core Courses", "kind": "core", "required_credits": 6, "course_count": 2}],
        )
        self.assertFalse(DegreeProgram.objects.filter(code="BSCSE").exists())

    def test_plain_text_can_be_saved(self):
        text = (
            "B.Sc. in Computer Science and Engineering\n"
            "Total Credits: 6\n\n"
            "Core Courses (6 credits)\n"
            "CSE115 Introduction to Programming 3\n"
            "CSE215 Programming Language II 3\n"
        )
        res = self._client(self.admin).post(
            self.URL, {"text": text, "dry_run": False}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["imported"])
        program = DegreeProgram.objects.get(code="BSCSE")
        self.assertEqual(
            set(program.curriculum_courses.values_list("course__code", flat=True)),
            {"CSE115", "CSE215"},
        )

    def test_plain_text_reports_sections_that_do_not_match_the_total(self):
        text = (
            "B.Sc. in Computer Science and Engineering\n"
            "Total Credits: 130\n\n"
            "Core Courses (6 credits)\n"
            "CSE115 Introduction to Programming 3\n"
            "CSE215 Programming Language II 3\n"
        )
        res = self._client(self.admin).post(self.URL, {"text": text}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["summary"]["program"]["total_credits"], 6)
        self.assertTrue(
            any("sections add up to 6" in warning for warning in res.data["summary"]["warnings"])
        )

    def test_plain_text_without_courses_is_rejected(self):
        res = self._client(self.admin).post(
            self.URL, {"text": "Nothing to see here."}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("No course codes found", res.data["detail"])

    def test_plain_text_creates_unknown_catalog_courses(self):
        text = (
            "B.Sc. in Computer Science and Engineering\n"
            "Core Courses (3 credits)\n"
            "ZZZ999  Made Up Course  3\n"
        )
        client = self._client(self.admin)
        preview = client.post(self.URL, {"text": text}, format="json")
        self.assertIn("ZZZ999", preview.data["summary"]["new_courses"])
        self.assertFalse(Course.objects.filter(code="ZZZ999").exists())

        res = client.post(self.URL, {"text": text, "dry_run": False}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["report"]["catalog_courses_created"], 1)
        self.assertEqual(Course.objects.get(code="ZZZ999").title, "Made Up Course")

    def test_link_provenance_is_stored_when_json_omits_it(self):
        payload = self._payload()
        payload.pop("source_url")
        res = self._client(self.admin).post(
            self.URL,
            {"curriculum": payload, "source_url": "https://example.edu/x", "dry_run": False},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(
            DegreeProgram.objects.get(code="BIMPORT").source_url, "https://example.edu/x"
        )

    def test_program_detail_lists_requirements_and_courses(self):
        self._client(self.admin).post(
            self.URL, {"curriculum": self._payload(), "dry_run": False}, format="json"
        )
        res = self._client(self.student).get("/api/cgpa/programs/BIMPORT/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["requirements"]), 2)
        self.assertEqual(len(res.data["courses"]), 2)
        self.assertEqual(res.data["courses"][0]["requirement"], "Core Courses")
        self.assertEqual(
            self._client(self.student).get("/api/cgpa/programs/NOPE/").status_code, 404
        )


class ProgramCurriculumAdminApiTests(CurriculumImportApiTests):
    def test_students_cannot_read_curriculum_for_editing(self):
        self._client(self.admin).post(
            self.URL, {"curriculum": self._payload(), "dry_run": False}, format="json"
        )
        res = self._client(self.student).get("/api/cgpa/programs/BIMPORT/curriculum/")
        self.assertEqual(res.status_code, 403)

    def test_admin_gets_an_importable_payload(self):
        self._client(self.admin).post(
            self.URL, {"curriculum": self._payload(), "dry_run": False}, format="json"
        )
        res = self._client(self.admin).get("/api/cgpa/programs/BIMPORT/curriculum/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["program"]["code"], "BIMPORT")
        self.assertEqual(len(res.data["requirements"]), 2)
        self.assertEqual(len(res.data["courses"]), 2)
        self.assertEqual(res.data["source_url"], "https://example.edu/bscs")

        # The payload round-trips through the importer unchanged.
        round_trip = self._client(self.admin).post(
            self.URL, {"curriculum": res.data, "dry_run": True}, format="json"
        )
        self.assertEqual(round_trip.status_code, 200)
        self.assertTrue(round_trip.data["valid"])

    def test_unknown_program_returns_404(self):
        res = self._client(self.admin).get("/api/cgpa/programs/NOPE/curriculum/")
        self.assertEqual(res.status_code, 404)


class ProgramManageApiTests(CgpaTestBase):
    """Admins can edit a program's details and delete it while nobody declared it."""

    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )
        self.url = "/api/cgpa/programs/BTEST/manage/"

    def test_requires_authentication(self):
        client = self._client()
        self.assertIn(client.patch(self.url, {"name": "X"}, format="json").status_code, (401, 403))
        self.assertIn(client.delete(self.url).status_code, (401, 403))

    def test_students_cannot_edit_or_delete(self):
        client = self._client(self.student)
        res = client.patch(self.url, {"name": "Hacked"}, format="json")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(
            client.delete(self.url).status_code, 403
        )
        self.program.refresh_from_db()
        self.assertNotEqual(self.program.name, "Hacked")
        self.assertTrue(DegreeProgram.objects.filter(pk=self.program.pk).exists())

    def test_patch_edits_details(self):
        res = self._client(self.admin).patch(
            self.url,
            {"name": "Renamed Program", "catalog_year": "2026", "is_active": False},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["name"], "Renamed Program")
        self.assertEqual(res.data["catalog_year"], "2026")
        self.assertFalse(res.data["is_active"])
        self.program.refresh_from_db()
        self.assertEqual(self.program.name, "Renamed Program")
        self.assertFalse(self.program.is_active)

    def test_patch_keeps_the_curriculum(self):
        self._client(self.admin).patch(self.url, {"name": "Renamed"}, format="json")
        self.assertEqual(self.program.curriculum_courses.count(), 1)
        self.assertEqual(self.program.requirements.count(), 2)

    def test_patch_unknown_program_returns_404(self):
        res = self._client(self.admin).patch(
            "/api/cgpa/programs/NOPE/manage/", {"name": "X"}, format="json"
        )
        self.assertEqual(res.status_code, 404)

    def test_patch_rejects_a_code_another_program_uses(self):
        DegreeProgram.objects.create(code="BTAKEN", name="Taken", total_credits=130)
        res = self._client(self.admin).patch(self.url, {"code": "BTAKEN"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.program.refresh_from_db()
        self.assertEqual(self.program.code, "BTEST")

    def test_patch_normalizes_the_code(self):
        res = self._client(self.admin).patch(self.url, {"code": " btest2 "}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["code"], "BTEST2")
        self.assertTrue(DegreeProgram.objects.filter(code="BTEST2").exists())

    def test_patch_rejects_a_total_that_does_not_match_the_buckets(self):
        res = self._client(self.admin).patch(self.url, {"total_credits": 130}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("total_credits", res.data["errors"])
        self.program.refresh_from_db()
        self.assertEqual(self.program.total_credits, 12)

    def test_patch_allows_the_matching_total(self):
        res = self._client(self.admin).patch(self.url, {"total_credits": 12}, format="json")
        self.assertEqual(res.status_code, 200)

    def test_patch_sets_the_department_code(self):
        res = self._client(self.admin).patch(self.url, {"id_prefix": "42"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["id_prefix"], "42")
        self.program.refresh_from_db()
        self.assertEqual(self.program.id_prefix, "42")

    def test_patch_clears_the_department_code(self):
        self.program.id_prefix = "42"
        self.program.save(update_fields=["id_prefix"])
        res = self._client(self.admin).patch(self.url, {"id_prefix": ""}, format="json")
        self.assertEqual(res.status_code, 200)
        self.program.refresh_from_db()
        self.assertEqual(self.program.id_prefix, "")

    def test_patch_rejects_a_department_code_that_is_not_digits(self):
        res = self._client(self.admin).patch(self.url, {"id_prefix": "CSE"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("id_prefix", res.data["errors"])

    def test_patch_rejects_a_department_code_that_is_not_two_digits(self):
        for value in ("4", "421"):
            with self.subTest(value=value):
                res = self._client(self.admin).patch(
                    self.url, {"id_prefix": value}, format="json"
                )
                self.assertEqual(res.status_code, 400)
                self.assertIn("id_prefix", res.data["errors"])

    def test_patch_rejects_a_department_code_another_active_program_uses(self):
        DegreeProgram.objects.create(
            code="BTAKEN", name="Taken", total_credits=130, id_prefix="42"
        )
        res = self._client(self.admin).patch(self.url, {"id_prefix": "42"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("BTAKEN", res.data["errors"]["id_prefix"][0])
        self.program.refresh_from_db()
        self.assertEqual(self.program.id_prefix, "")

    def test_patch_allows_a_code_held_by_an_inactive_program(self):
        DegreeProgram.objects.create(
            code="BOLD", name="Old", total_credits=130,
            id_prefix="42", is_active=False,
        )
        res = self._client(self.admin).patch(self.url, {"id_prefix": "42"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.program.refresh_from_db()
        self.assertEqual(self.program.id_prefix, "42")

    def test_patch_rejects_an_unknown_department(self):
        res = self._client(self.admin).patch(
            self.url, {"department": "Department of Nothing"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("department", res.data["errors"])

    def test_delete_removes_an_undeclared_program(self):
        res = self._client(self.admin).delete(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertIn("BTEST", res.data["detail"])
        self.assertFalse(DegreeProgram.objects.filter(code="BTEST").exists())

    def test_delete_refuses_while_a_student_has_declared_it(self):
        StudentProgram.objects.create(user=self.student, program=self.program)
        res = self._client(self.admin).delete(self.url)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["errors"]["declared_by"], 1)
        self.assertIn("Deactivate", res.data["detail"])
        self.assertTrue(DegreeProgram.objects.filter(code="BTEST").exists())

    def test_delete_unknown_program_returns_404(self):
        res = self._client(self.admin).delete("/api/cgpa/programs/NOPE/manage/")
        self.assertEqual(res.status_code, 404)

    def test_staff_can_list_inactive_programs_but_students_cannot(self):
        self.program.is_active = False
        self.program.save(update_fields=["is_active"])

        staff = self._client(self.admin).get("/api/cgpa/programs/?include_inactive=1")
        self.assertEqual(staff.data["count"], 1)
        self.assertFalse(staff.data["results"][0]["is_active"])

        student = self._client(self.student).get("/api/cgpa/programs/?include_inactive=1")
        self.assertEqual(student.data["count"], 0)


class IdPrefixSelectionTests(CgpaTestBase):
    """The trailing two digits of an NSU student ID pick the degree program."""

    def setUp(self):
        super().setUp()
        self.cse = DegreeProgram.objects.create(
            code="BSCSE", name="Computer Science", total_credits=130, id_prefix="42"
        )
        self.bba = DegreeProgram.objects.create(
            code="BBA", name="Business", total_credits=126, id_prefix="11"
        )

    def test_student_id_selects_the_matching_program(self):
        program, declaration, source = effective_program(self.student)
        self.assertEqual(program, self.cse)
        self.assertIsNone(declaration)
        self.assertEqual(source, "student_id")

    def test_other_student_id_selects_its_own_program(self):
        other = User.objects.create_user(
            username="bba_student", email="b@northsouth.edu",
            password="StrongPassword123!", student_id="2310001011",
        )
        program, _, source = effective_program(other)
        self.assertEqual(program, self.bba)
        self.assertEqual(source, "student_id")

    def test_a_declaration_overrides_the_student_id(self):
        StudentProgram.objects.create(user=self.student, program=self.bba)
        program, declaration, source = effective_program(self.student)
        self.assertEqual(program, self.bba)
        self.assertIsNotNone(declaration)
        self.assertEqual(source, "declared")

    def test_an_inactive_program_is_not_inferred(self):
        self.cse.is_active = False
        self.cse.save(update_fields=["is_active"])
        program, _, source = effective_program(self.student)
        self.assertIsNone(program)
        self.assertIsNone(source)

    def test_an_id_without_a_matching_prefix_selects_nothing(self):
        loner = User.objects.create_user(
            username="loner", email="l@northsouth.edu",
            password="StrongPassword123!", student_id="2410001099",
        )
        self.assertIsNone(program_from_student_id(loner))

    def test_profile_reports_the_program_source(self):
        res = self._client(self.student).get("/api/cgpa/profile/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["program"]["code"], "BSCSE")
        self.assertEqual(res.data["program_source"], "student_id")

    def test_profile_switches_to_declared_after_an_override(self):
        client = self._client(self.student)
        saved = client.put(
            "/api/cgpa/profile/", {"program_code": "BBA"}, format="json"
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["program_source"], "declared")

    def test_summary_uses_the_inferred_program_total(self):
        res = self._client(self.student).get("/api/cgpa/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["total_credits_required"], 130)
        self.assertEqual(res.data["program"]["code"], "BSCSE")

    def test_deleting_the_declaration_falls_back_to_the_student_id(self):
        client = self._client(self.student)
        client.put("/api/cgpa/profile/", {"program_code": "BBA"}, format="json")
        cleared = client.delete("/api/cgpa/profile/")
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.data["program"]["code"], "BSCSE")
        self.assertEqual(cleared.data["program_source"], "student_id")

    def test_id_prefix_is_normalized_on_save(self):
        program = DegreeProgram.objects.create(
            code="BSPACED", name="Spaced", total_credits=130, id_prefix=" 4 2 "
        )
        program.refresh_from_db()
        self.assertEqual(program.id_prefix, "42")


class TermPlanTests(CgpaTestBase):
    """Planning courses term by term, with prerequisite sequencing."""

    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()
        StudentProgram.objects.create(user=self.student, program=self.program)
        CurriculumCourse.objects.create(
            program=self.program, requirement=self.core, course=self.cse115
        )

    def test_plan_persists_a_course_and_moves_it(self):
        client = self._client(self.student)
        created = client.post(
            "/api/cgpa/plan/", {"course_code": "CSE215", "term": "Spring 2026"}, format="json"
        )
        self.assertEqual(created.status_code, 201)
        self.assertTrue(created.data["created"])
        self.assertEqual(PlannedCourse.objects.filter(user=self.student).count(), 1)

        moved = client.put(
            "/api/cgpa/plan/", {"course_code": "CSE215", "term": "Fall 2026"}, format="json"
        )
        self.assertEqual(moved.status_code, 200)
        self.assertEqual(PlannedCourse.objects.filter(user=self.student).count(), 1)
        self.assertEqual(
            PlannedCourse.objects.get(user=self.student).term, "Fall 2026"
        )

    def test_plan_groups_courses_by_term(self):
        client = self._client(self.student)
        client.post("/api/cgpa/plan/", {"course_code": "CSE215", "term": "Spring 2026"}, format="json")
        client.post("/api/cgpa/plan/", {"course_code": "CSE311", "term": "Spring 2026"}, format="json")
        res = client.get("/api/cgpa/plan/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["terms"]), 1)
        self.assertEqual(Decimal(res.data["terms"][0]["credits"]), Decimal("6"))

    def test_plan_deletes_an_entry_by_code(self):
        PlannedCourse.objects.create(user=self.student, course=self.cse215, term="Spring 2026")
        res = self._client(self.student).delete("/api/cgpa/plan/?course_code=CSE215")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(PlannedCourse.objects.filter(user=self.student).exists())

    def test_plan_delete_unknown_course_returns_404(self):
        res = self._client(self.student).delete("/api/cgpa/plan/?course_code=CSE999")
        self.assertEqual(res.status_code, 404)

    def test_plan_rejects_a_completed_course(self):
        self._complete(self.cse215, "A")
        res = self._client(self.student).post(
            "/api/cgpa/plan/", {"course_code": "CSE215", "term": "Spring 2026"}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_prerequisite_is_satisfied_by_an_earlier_planned_term(self):
        client = self._client(self.student)
        client.post("/api/cgpa/plan/", {"course_code": "CSE215", "term": "Spring 2026"}, format="json")
        client.post("/api/cgpa/plan/", {"course_code": "CSE225", "term": "Fall 2026"}, format="json")

        plan = term_plan(self.student)
        fall = next(term for term in plan["terms"] if term["term"] == "Fall 2026")
        row = next(course for course in fall["courses"] if course["code"] == "CSE225")
        self.assertTrue(row["eligible"])
        self.assertEqual(row["missing_prerequisites"], [])
        self.assertEqual([item["code"] for item in row["satisfied_by_plan"]], ["CSE215"])

    def test_prerequisite_in_the_same_term_does_not_count(self):
        client = self._client(self.student)
        client.post("/api/cgpa/plan/", {"course_code": "CSE215", "term": "Fall 2026"}, format="json")
        client.post("/api/cgpa/plan/", {"course_code": "CSE225", "term": "Fall 2026"}, format="json")

        plan = term_plan(self.student)
        row = next(
            course
            for term in plan["terms"]
            for course in term["courses"]
            if course["code"] == "CSE225"
        )
        self.assertFalse(row["eligible"])
        self.assertEqual(row["missing_prerequisites"], ["CSE215"])
        self.assertTrue(any("CSE225" in warning for warning in plan["warnings"]))

    def test_a_term_over_the_credit_limit_is_flagged(self):
        for index in range(7):
            course = Course.objects.create(
                code=f"ELE{index}", title=f"Elective {index}", credits=3
            )
            PlannedCourse.objects.create(
                user=self.student, course=course, term="Spring 2026"
            )
        plan = term_plan(self.student)
        self.assertTrue(plan["terms"][0]["over_limit"])
        self.assertEqual(plan["credit_limit"], 18)
        self.assertTrue(any("18" in warning for warning in plan["warnings"]))

    def test_plan_requires_authentication(self):
        client = self._client()
        for method, path, body in (
            ("get", "/api/cgpa/plan/", None),
            ("post", "/api/cgpa/plan/", {"course_code": "CSE215", "term": "Spring 2026"}),
            ("put", "/api/cgpa/plan/", {"course_code": "CSE215", "term": "Fall 2026"}),
            ("delete", "/api/cgpa/plan/?course_code=CSE215", None),
        ):
            res = getattr(client, method)(path, body, format="json") if body else getattr(
                client, method
            )(path)
            self.assertIn(res.status_code, (401, 403), f"{method.upper()} {path}")

    def test_another_students_plan_is_not_visible(self):
        PlannedCourse.objects.create(user=self.other, course=self.cse215, term="Spring 2026")
        res = self._client(self.student).get("/api/cgpa/plan/")
        self.assertEqual(res.data["terms"], [])


class WhatIfTests(CgpaTestBase):
    """Simulating a course set without saving anything."""

    def setUp(self):
        super().setUp()
        self.program, self.core, self.open_bucket = self._curriculum()
        StudentProgram.objects.create(user=self.student, program=self.program)

    def test_simulation_does_not_write_records(self):
        before = StudentCourseRecord.objects.filter(user=self.student).count()
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "CSE215", "grade": "A"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            StudentCourseRecord.objects.filter(user=self.student).count(), before
        )

    def test_simulation_updates_the_cgpa_with_a_grade(self):
        self._complete(self.cse115, "A")
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "CSE215", "grade": "B"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Decimal(str(res.data["cgpa_before"])), Decimal("4.00"))
        self.assertEqual(Decimal(str(res.data["cgpa_after"])), Decimal("3.50"))
        self.assertEqual(Decimal(str(res.data["credits_counted_added"])), Decimal("3"))

    def test_simulation_skips_a_completed_course(self):
        self._complete(self.cse115, "A")
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "CSE115", "grade": "A"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["skipped"], ["CSE115"])

    def test_simulation_reports_extra_credits_past_open_credit(self):
        courses = self._outside_courses(4)
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": c.code, "grade": "A"} for c in courses]},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Decimal(str(res.data["credits_counted_added"])), Decimal("9"))
        self.assertEqual(Decimal(str(res.data["extra_credits_added"])), Decimal("3"))
        extras = [row for row in res.data["courses"] if row["counts_toward_degree"] is False]
        self.assertEqual(len(extras), 1)

    def test_simulation_without_a_grade_counts_only_credits(self):
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "CSE215"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(Decimal(str(res.data["hypothetical_credits"])), Decimal("0"))
        self.assertEqual(Decimal(str(res.data["credits_counted_added"])), Decimal("3"))

    def test_simulation_rejects_an_unknown_course(self):
        res = self._client(self.student).post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "NOPE101"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

    def test_simulation_requires_authentication(self):
        res = self._client().post(
            "/api/cgpa/simulate/",
            {"courses": [{"course_code": "CSE215"}]},
            format="json",
        )
        self.assertIn(res.status_code, (401, 403))
