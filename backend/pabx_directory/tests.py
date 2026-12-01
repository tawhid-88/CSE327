from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Contact, Department

User = get_user_model()


class PabxDirectoryApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="student_pabx",
            email="student@northsouth.edu",
            password="StrongPassword123!",
            student_id="2210001042",
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.dept_med = Department.objects.create(
            name="Medical Center and Pathology Lab",
            category=Department.Category.STUDENT_SERVICES,
        )
        self.dept_ece = Department.objects.create(
            name="Department of Electrical & Computer Engineering (ECE)",
            category=Department.Category.ACADEMIC,
        )
        Contact.objects.create(
            name="Dr. Khondoker Rakibul Hoque",
            designation="Medical Officer",
            extension_number="1210",
            department=self.dept_med,
        )
        Contact.objects.create(
            name="Dr. Mohammad Abdul Matin",
            designation="Professor & Chair",
            extension_number="1501/1541",
            department=self.dept_ece,
        )

    def test_requires_authenticated_user(self):
        anon = APIClient()
        res = anon.get("/api/pabx/contacts/")
        self.assertIn(res.status_code, (401, 403))

    def test_list_departments_includes_contact_count(self):
        res = self.client.get("/api/pabx/departments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data), 2)
        self.assertEqual(res.data[0]["contact_count"], 1)

    def test_global_search_matches_name_designation_and_extension(self):
        by_ext = self.client.get("/api/pabx/contacts/?search=1210")
        self.assertEqual(by_ext.status_code, 200)
        self.assertEqual(len(by_ext.data), 1)
        self.assertEqual(by_ext.data[0]["name"], "Dr. Khondoker Rakibul Hoque")

        by_role = self.client.get("/api/pabx/contacts/?search=Chair")
        self.assertEqual(by_role.status_code, 200)
        self.assertEqual(len(by_role.data), 1)
        self.assertEqual(by_role.data[0]["department_name"], self.dept_ece.name)

    def test_filter_by_department_and_category(self):
        res_dept = self.client.get(f"/api/pabx/contacts/?department={self.dept_med.id}")
        self.assertEqual(res_dept.status_code, 200)
        self.assertEqual(len(res_dept.data), 1)

        res_cat = self.client.get("/api/pabx/contacts/?category=Academic")
        self.assertEqual(res_cat.status_code, 200)
        self.assertEqual(len(res_cat.data), 1)
        self.assertEqual(res_cat.data[0]["extension_number"], "1501/1541")
