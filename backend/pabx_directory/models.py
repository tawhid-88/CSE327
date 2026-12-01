from django.db import models


class Department(models.Model):
    """University academic department, administrative office, or service unit."""

    class Category(models.TextChoices):
        ACADEMIC = "Academic", "Academic"
        ADMINISTRATIVE = "Administrative", "Administrative"
        STUDENT_SERVICES = "Student Services", "Student Services"
        IT_TECHNICAL = "IT & Technical Services", "IT & Technical Services"
        RESEARCH_CENTERS = "Research & Centers", "Research & Centers"

    name = models.CharField(max_length=255, unique=True, db_index=True)
    category = models.CharField(
        max_length=100,
        choices=Category.choices,
        default=Category.ADMINISTRATIVE,
        db_index=True,
    )

    class Meta:
        ordering = ["category", "name"]

    def __str__(self):
        return f"{self.name} ({self.category})"


class Contact(models.Model):
    """Individual staff member, faculty member, or desk with a PABX extension."""

    name = models.CharField(max_length=255, db_index=True)
    designation = models.CharField(max_length=255, blank=True, default="", db_index=True)
    extension_number = models.CharField(max_length=50, blank=True, default="", db_index=True)
    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="contacts",
    )

    class Meta:
        ordering = ["department__name", "id"]

    def __str__(self):
        ext = self.extension_number or "N/A"
        return f"{self.name} ({ext}) - {self.department.name}"
