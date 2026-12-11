from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class FacultyProfile(models.Model):
    """Directory entry and office contact information for a university faculty member."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="faculty_profile",
    )
    department = models.ForeignKey(
        "pabx_directory.Department",
        on_delete=models.PROTECT,
        related_name="faculty_profiles",
    )
    name = models.CharField(max_length=200, db_index=True)
    initial = models.CharField(max_length=20, blank=True, default="", db_index=True)
    designation = models.CharField(max_length=200, blank=True, default="")
    email = models.EmailField(max_length=254, unique=True, null=True, blank=True)
    room_number = models.CharField(max_length=50, blank=True, default="")
    phone_ext = models.CharField(max_length=50, blank=True, default="")
    is_available = models.BooleanField(default=True, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    notes = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        indexes = [
            models.Index(fields=["is_active", "department"], name="foh_active_dept_idx"),
        ]

    def save(self, *args, **kwargs):
        self.name = " ".join((self.name or "").split())
        self.initial = (self.initial or "").strip()
        self.designation = " ".join((self.designation or "").split())
        self.room_number = " ".join((self.room_number or "").split())
        self.phone_ext = " ".join((self.phone_ext or "").split())
        if self.email:
            self.email = self.email.strip().lower()
        else:
            self.email = None
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.department.name})"


class FacultyOfficeHour(models.Model):
    """Single weekly consultation slot for a faculty member (24-hour times)."""

    class Weekday(models.IntegerChoices):
        SUNDAY = 0, "Sunday"
        MONDAY = 1, "Monday"
        TUESDAY = 2, "Tuesday"
        WEDNESDAY = 3, "Wednesday"
        THURSDAY = 4, "Thursday"
        FRIDAY = 5, "Friday"
        SATURDAY = 6, "Saturday"

    faculty = models.ForeignKey(
        FacultyProfile,
        on_delete=models.CASCADE,
        related_name="office_hours",
    )
    weekday = models.SmallIntegerField(choices=Weekday.choices, db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["weekday", "start_time", "end_time", "id"]
        indexes = [
            models.Index(fields=["faculty", "weekday"], name="foh_faculty_day_idx"),
        ]

    def clean(self):
        super().clean()
        if self.weekday is None or self.weekday not in {c[0] for c in self.Weekday.choices}:
            raise ValidationError({"weekday": "Weekday must be between 0 (Sunday) and 6 (Saturday)."})
        if self.start_time is None or self.end_time is None:
            raise ValidationError("Both start_time and end_time are required.")
        if self.end_time <= self.start_time:
            raise ValidationError({"end_time": "End time must be later than start time."})

        if self.faculty_id:
            overlapping = FacultyOfficeHour.objects.filter(
                faculty_id=self.faculty_id,
                weekday=self.weekday,
                start_time__lt=self.end_time,
                end_time__gt=self.start_time,
            )
            if self.pk:
                overlapping = overlapping.exclude(pk=self.pk)
            if overlapping.exists():
                day_label = self.Weekday(self.weekday).label
                raise ValidationError(
                    f"Office hour session overlaps with an existing {day_label} session."
                )

    def __str__(self):
        day_label = self.Weekday(self.weekday).label
        return f"{self.faculty.name}: {day_label} {self.start_time:%H:%M}-{self.end_time:%H:%M}"
