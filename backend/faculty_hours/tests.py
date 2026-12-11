import json
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from pabx_directory.models import Department

from .models import FacultyOfficeHour, FacultyProfile

User = get_user_model()


class FacultyOfficeHoursApiTests(TestCase):
    def setUp(self):
        self.dept_ece = Department.objects.create(
            name="Department of Electrical & Computer Engineering (ECE)",
            category=Department.Category.ACADEMIC,
        )
        self.dept_law = Department.objects.create(
            name="Department of Law",
            category=Department.Category.ACADEMIC,
        )

        self.student = User.objects.create_user(
            username="student_user",
            email="student@northsouth.edu",
            name="Student One",
            password="StrongPassword123!",
            student_id="2410001042",
        )
        self.student_no_id = User.objects.create_user(
            username="waiting_student",
            email="waiting@northsouth.edu",
            name="Waiting Student",
            password="StrongPassword123!",
            student_id="",
        )
        self.faculty_user = User.objects.create_user(
            username="faculty_user",
            email="jahid.hasan@northsouth.edu",
            name="Dr. ASM Jahid Hasan",
            password="StrongPassword123!",
            student_id="FAC-1001",
        )
        self.other_faculty_user = User.objects.create_user(
            username="other_faculty",
            email="ishtiaque@northsouth.edu",
            name="Dr. Ishtiaque Ahmed",
            password="StrongPassword123!",
            student_id="FAC-1002",
        )
        self.admin = User.objects.create_user(
            username="admin_user",
            email="admin@northsouth.edu",
            name="Admin User",
            password="StrongPassword123!",
            is_staff=True,
        )

        self.faculty_ece = FacultyProfile.objects.create(
            user=self.faculty_user,
            department=self.dept_ece,
            name="Dr. ASM Jahid Hasan",
            initial="AJH",
            designation="Assistant Professor",
            email="jahid.hasan@northsouth.edu",
            room_number="SAC 1046A",
            is_available=True,
            is_active=True,
        )
        FacultyOfficeHour.objects.create(
            faculty=self.faculty_ece,
            weekday=FacultyOfficeHour.Weekday.SUNDAY,
            start_time="11:00",
            end_time="13:00",
        )
        FacultyOfficeHour.objects.create(
            faculty=self.faculty_ece,
            weekday=FacultyOfficeHour.Weekday.TUESDAY,
            start_time="11:00",
            end_time="13:00",
        )

        self.faculty_law = FacultyProfile.objects.create(
            user=self.other_faculty_user,
            department=self.dept_law,
            name="Dr. Ishtiaque Ahmed",
            initial="IA",
            designation="Professor & Chair",
            email="ishtiaque@northsouth.edu",
            room_number="NAC 801",
            is_available=True,
            is_active=True,
        )

        self.inactive_faculty = FacultyProfile.objects.create(
            department=self.dept_ece,
            name="Dr. Former Instructor",
            email="former@northsouth.edu",
            room_number="SAC 999",
            is_active=False,
        )

    def _client(self, user=None):
        client = APIClient()
        if user is not None:
            client.force_authenticate(user=user)
        return client

    def test_requires_authenticated_user_with_id(self):
        anon = self._client()
        self.assertIn(anon.get("/api/faculty-hours/faculty/").status_code, (401, 403))

        waiting = self._client(self.student_no_id)
        self.assertEqual(waiting.get("/api/faculty-hours/faculty/").status_code, 403)

    def test_directory_listing_and_individual_record_for_student(self):
        client = self._client(self.student)
        res = client.get("/api/faculty-hours/faculty/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 2)
        names = [row["name"] for row in res.data["results"]]
        self.assertIn("Dr. ASM Jahid Hasan", names)
        self.assertNotIn("Dr. Former Instructor", names)

        detail = client.get(f"/api/faculty-hours/faculty/{self.faculty_ece.id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(len(detail.data["office_hours"]), 2)

        # Inactive entry hidden as 404 from non-admin
        missing = client.get(f"/api/faculty-hours/faculty/{self.inactive_faculty.id}/")
        self.assertEqual(missing.status_code, 404)

    def test_search_and_department_filtering_combined(self):
        client = self._client(self.student)

        by_name = client.get("/api/faculty-hours/faculty/?search=jahid")
        self.assertEqual(by_name.status_code, 200)
        self.assertEqual(by_name.data["count"], 1)

        by_email = client.get("/api/faculty-hours/faculty/?search=ISHTIAQUE@NORTHSOUTH.EDU")
        self.assertEqual(by_email.status_code, 200)
        self.assertEqual(by_email.data["count"], 1)
        self.assertEqual(by_email.data["results"][0]["department_short"], "LAW")

        by_dept = client.get(f"/api/faculty-hours/faculty/?department={self.dept_ece.id}")
        self.assertEqual(by_dept.status_code, 200)
        self.assertEqual(by_dept.data["count"], 1)
        self.assertEqual(by_dept.data["results"][0]["id"], self.faculty_ece.id)

        combined_miss = client.get(f"/api/faculty-hours/faculty/?department={self.dept_law.id}&search=jahid")
        self.assertEqual(combined_miss.status_code, 200)
        self.assertEqual(combined_miss.data["count"], 0)

    def test_dynamic_departments_list_reuses_pabx_departments(self):
        client = self._client(self.student)
        res = client.get("/api/faculty-hours/departments/")
        self.assertEqual(res.status_code, 200)
        by_id = {d["id"]: d for d in res.data}
        self.assertEqual(by_id[self.dept_ece.id]["faculty_count"], 1)
        self.assertEqual(by_id[self.dept_ece.id]["short_name"], "ECE")
        self.assertEqual(by_id[self.dept_law.id]["short_name"], "LAW")

    def test_student_cannot_access_management_endpoints(self):
        client = self._client(self.student)

        self.assertEqual(
            client.patch("/api/faculty-hours/me/office/", {"room_number": "SAC 101"}, format="json").status_code,
            403,
        )
        self.assertEqual(
            client.post(
                "/api/faculty-hours/faculty/",
                {"name": "Fake Prof", "department": self.dept_ece.id},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            client.patch(
                f"/api/faculty-hours/faculty/{self.faculty_ece.id}/",
                {"room_number": "SAC 101"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            client.delete(f"/api/faculty-hours/faculty/{self.faculty_ece.id}/").status_code,
            403,
        )
        self.assertEqual(client.get("/api/faculty-hours/admin/users/").status_code, 403)

    def test_faculty_can_update_own_room_and_office_hours_and_clear_schedule(self):
        client = self._client(self.faculty_user)

        me = client.get("/api/faculty-hours/me/")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["role"], "faculty")
        self.assertEqual(me.data["faculty_profile"]["id"], self.faculty_ece.id)

        update_res = client.patch(
            "/api/faculty-hours/me/office/",
            {
                "room_number": "SAC 1099",
                "is_available": False,
                "office_hours": [
                    {"weekday": 1, "start_time": "10:00", "end_time": "11:30"},
                    {"weekday": 3, "start_time": "14:00", "end_time": "15:30"},
                ],
            },
            format="json",
        )
        self.assertEqual(update_res.status_code, 200)
        self.assertEqual(update_res.data["room_number"], "SAC 1099")
        self.assertFalse(update_res.data["is_available"])
        self.assertEqual(len(update_res.data["office_hours"]), 2)

        # Empty schedule is allowed
        clear_res = client.patch(
            "/api/faculty-hours/me/office/",
            {"office_hours": []},
            format="json",
        )
        self.assertEqual(clear_res.status_code, 200)
        self.assertEqual(clear_res.data["office_hours"], [])

    def test_faculty_cannot_edit_other_faculty_or_restricted_identity_fields(self):
        client = self._client(self.faculty_user)

        # Cannot edit another faculty member
        other_res = client.patch(
            f"/api/faculty-hours/faculty/{self.faculty_law.id}/",
            {"room_number": "HACKED"},
            format="json",
        )
        self.assertEqual(other_res.status_code, 403)

        # Cannot change own department, email, name, or role via /me/office/
        for restricted in (
            {"department": self.dept_law.id},
            {"email": "new@northsouth.edu"},
            {"name": "Someone Else"},
            {"is_staff": True},
            {"user_id": self.other_faculty_user.id},
        ):
            res = client.patch("/api/faculty-hours/me/office/", restricted, format="json")
            self.assertEqual(res.status_code, 403)

        self.faculty_ece.refresh_from_db()
        self.assertEqual(self.faculty_ece.department_id, self.dept_ece.id)

    def test_invalid_and_overlapping_office_hours_and_invalid_room_rejected(self):
        client = self._client(self.faculty_user)

        # End time <= start time
        bad_order = client.patch(
            "/api/faculty-hours/me/office/",
            {"office_hours": [{"weekday": 0, "start_time": "14:00", "end_time": "13:00"}]},
            format="json",
        )
        self.assertEqual(bad_order.status_code, 400)

        # Invalid time format
        bad_fmt = client.patch(
            "/api/faculty-hours/me/office/",
            {"office_hours": [{"weekday": 0, "start_time": "25:99", "end_time": "26:00"}]},
            format="json",
        )
        self.assertEqual(bad_fmt.status_code, 400)

        # Duplicate session on same day
        dup = client.patch(
            "/api/faculty-hours/me/office/",
            {
                "office_hours": [
                    {"weekday": 2, "start_time": "11:00", "end_time": "12:00"},
                    {"weekday": 2, "start_time": "11:00", "end_time": "12:00"},
                ]
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 400)

        # Overlapping session on same day
        overlap = client.patch(
            "/api/faculty-hours/me/office/",
            {
                "office_hours": [
                    {"weekday": 2, "start_time": "11:00", "end_time": "12:30"},
                    {"weekday": 2, "start_time": "12:00", "end_time": "13:00"},
                ]
            },
            format="json",
        )
        self.assertEqual(overlap.status_code, 400)

        # Invalid room number
        bad_room = client.patch(
            "/api/faculty-hours/me/office/",
            {"room_number": "<script>"},
            format="json",
        )
        self.assertEqual(bad_room.status_code, 400)

    def test_admin_can_create_edit_deactivate_and_preserve_user_account(self):
        client = self._client(self.admin)

        unlinked_user = User.objects.create_user(
            username="new_faculty_acc",
            email="new.prof@northsouth.edu",
            name="Dr. New Prof",
            password="StrongPassword123!",
            student_id="FAC-2001",
        )

        create_res = client.post(
            "/api/faculty-hours/faculty/",
            {
                "name": "Dr. New Prof",
                "initial": "NP",
                "designation": "Assistant Professor",
                "email": "new.prof@northsouth.edu",
                "department": self.dept_law.id,
                "room_number": "NAC 505",
                "user_id": unlinked_user.id,
                "office_hours": [{"weekday": 0, "start_time": "09:30", "end_time": "11:00"}],
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        new_id = create_res.data["id"]
        self.assertEqual(create_res.data["user_id"], unlinked_user.id)

        # Duplicate user link rejected
        dup_user = client.post(
            "/api/faculty-hours/faculty/",
            {
                "name": "Duplicate Link",
                "department": self.dept_ece.id,
                "user_id": unlinked_user.id,
            },
            format="json",
        )
        self.assertEqual(dup_user.status_code, 400)

        # Admin edits another faculty's room and hours across departments
        edit_res = client.patch(
            f"/api/faculty-hours/faculty/{self.faculty_ece.id}/",
            {
                "room_number": "SAC 1100",
                "department": self.dept_law.id,
                "office_hours": [{"weekday": 4, "start_time": "15:00", "end_time": "16:30"}],
            },
            format="json",
        )
        self.assertEqual(edit_res.status_code, 200)
        self.assertEqual(edit_res.data["room_number"], "SAC 1100")
        self.assertEqual(edit_res.data["department"], self.dept_law.id)

        # Admin deactivates entry without deleting linked User
        del_res = client.delete(f"/api/faculty-hours/faculty/{new_id}/")
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse(del_res.data["is_active"])
        self.assertTrue(User.objects.filter(pk=unlinked_user.id).exists())

        # Admin can still see inactive when include_inactive=1 and reactivate
        list_inactive = client.get("/api/faculty-hours/faculty/?include_inactive=1")
        self.assertEqual(list_inactive.status_code, 200)
        self.assertTrue(any(r["id"] == new_id and not r["is_active"] for r in list_inactive.data["results"]))

        reactivate = client.patch(
            f"/api/faculty-hours/faculty/{new_id}/",
            {"is_active": True},
            format="json",
        )
        self.assertEqual(reactivate.status_code, 200)
        self.assertTrue(reactivate.data["is_active"])

    def test_missing_record_returns_404(self):
        client = self._client(self.admin)
        self.assertEqual(client.get("/api/faculty-hours/faculty/999999/").status_code, 404)
        self.assertEqual(client.patch("/api/faculty-hours/faculty/999999/", {"room_number": "A1"}, format="json").status_code, 404)
        self.assertEqual(client.delete("/api/faculty-hours/faculty/999999/").status_code, 404)

    def test_seed_faculty_hours_command_reuses_departments(self):
        out = StringIO()
        call_command("seed_faculty_hours", stdout=out)
        self.assertEqual(
            Department.objects.filter(name="Department of Electrical & Computer Engineering (ECE)").count(),
            1,
        )
        self.assertGreaterEqual(FacultyProfile.objects.filter(department=self.dept_ece).count(), 50)

    def test_seed_faculty_hours_command_imports_multiple_departments(self):
        payload = {
            "departments": [
                {
                    "department": "Department of Management",
                    "faculty": [
                        {
                            "name": "Dr. Example Professor",
                            "initial": "EXP",
                            "email": "example.professor@northsouth.edu",
                            "room_number": "NAC 988",
                            "office_hours": [],
                        }
                    ],
                },
                {
                    "department": "Department of Architecture",
                    "faculty": [
                        {
                            "name": "Ar. Example Architect",
                            "initial": "EXA",
                            "email": "example.architect@northsouth.edu",
                            "room_number": "SAC 909",
                            "office_hours": [],
                        }
                    ],
                },
            ]
        }

        with TemporaryDirectory() as temp_dir:
            json_path = Path(temp_dir) / "faculty.json"
            json_path.write_text(json.dumps(payload), encoding="utf-8")
            call_command("seed_faculty_hours", file=str(json_path), stdout=StringIO())

        management = Department.objects.get(name="Department of Management")
        architecture = Department.objects.get(name="Department of Architecture")
        self.assertTrue(
            FacultyProfile.objects.filter(
                department=management,
                email="example.professor@northsouth.edu",
                room_number="NAC 988",
            ).exists()
        )
        self.assertTrue(
            FacultyProfile.objects.filter(
                department=architecture,
                email="example.architect@northsouth.edu",
                room_number="SAC 909",
            ).exists()
        )
