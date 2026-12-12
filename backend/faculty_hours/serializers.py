import re
from datetime import time

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from pabx_directory.models import Department

from .models import FacultyOfficeHour, FacultyProfile

User = get_user_model()

ROOM_NUMBER_PATTERN = re.compile(r"^[A-Za-z0-9\s\-./#,()]{2,50}$")
TIME_FORMAT_HINT = "Use 24-hour HH:MM format (e.g. 11:00 or 14:30)."

WEEKDAY_NAME_MAP = {}
for value, label in FacultyOfficeHour.Weekday.choices:
    WEEKDAY_NAME_MAP[str(value)] = value
    WEEKDAY_NAME_MAP[label.lower()] = value
    WEEKDAY_NAME_MAP[label[:3].lower()] = value

SHORT_DEPT_OVERRIDES = {
    "Department of Law": "LAW",
    "Department of Pharmaceutical Sciences": "Pharmacy",
    "Department of English and Modern Languages": "ENG",
    "Department of Civil & Environmental Engineering (DCEE)": "Civil",
    "Department of Environmental Science & Management (DESM)": "ENV",
    "Department of Accounting & Finance": "BBA · ACF",
    "Department of Management": "BBA · MGT",
    "Department of Marketing & Int'l Business": "BBA · MIB",
    "Department of Economics": "Economics",
    "Department of Mathematics & Physics": "Math & Physics",
    "Department of Architecture": "Architecture",
    "Department of Public Health": "Public Health",
    "Department of History & Philosophy": "History & Phil.",
    "MBA & EMBA Programs": "MBA/EMBA",
}

CODE_IN_PARENS = re.compile(r"\(([A-Za-z0-9/&+-]{2,12})\)\s*$")


def department_short_name(department: Department) -> str:
    """Return a concise pill label for a PABX Department record."""
    name = (department.name or "").strip()
    if name in SHORT_DEPT_OVERRIDES:
        return SHORT_DEPT_OVERRIDES[name]
    match = CODE_IN_PARENS.search(name)
    if match:
        return match.group(1)
    if name.lower().startswith("department of "):
        return name[14:].strip()
    return name


def parse_weekday_value(raw) -> int:
    if isinstance(raw, bool):
        raise serializers.ValidationError("Invalid weekday.")
    if isinstance(raw, int):
        if raw in {c[0] for c in FacultyOfficeHour.Weekday.choices}:
            return raw
        raise serializers.ValidationError("Weekday must be between 0 (Sunday) and 6 (Saturday).")
    key = str(raw or "").strip().lower()
    if key in WEEKDAY_NAME_MAP:
        return WEEKDAY_NAME_MAP[key]
    raise serializers.ValidationError("Invalid weekday. Choose Sunday through Saturday.")


def parse_time_value(raw, field_name: str) -> time:
    if isinstance(raw, time):
        return raw.replace(second=0, microsecond=0)
    text = str(raw or "").strip()
    if not text:
        raise serializers.ValidationError(f"{field_name} is required. {TIME_FORMAT_HINT}")
    match = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?$", text)
    if not match:
        raise serializers.ValidationError(f"Invalid {field_name}. {TIME_FORMAT_HINT}")
    hour, minute, second = int(match.group(1)), int(match.group(2)), int(match.group(3) or 0)
    if hour > 23 or minute > 59 or second > 59:
        raise serializers.ValidationError(f"Invalid {field_name}. {TIME_FORMAT_HINT}")
    return time(hour=hour, minute=minute, second=0)


def validate_room_number(raw) -> str:
    cleaned = " ".join(str(raw or "").split())
    if not cleaned:
        return ""
    if not ROOM_NUMBER_PATTERN.match(cleaned):
        raise serializers.ValidationError(
            "Room number must be 2 to 50 characters using letters, numbers, spaces, or - . / #."
        )
    return cleaned


def validate_office_hours_list(items):
    """Validate a full schedule list for valid times and no same-day overlaps."""
    if not isinstance(items, list):
        raise serializers.ValidationError("office_hours must be a list of sessions.")

    normalized = []
    seen_by_day = {}
    for idx, entry in enumerate(items):
        if not isinstance(entry, dict):
            raise serializers.ValidationError(f"Session #{idx + 1} must be an object.")
        weekday = parse_weekday_value(entry.get("weekday"))
        start_time = parse_time_value(entry.get("start_time"), "start_time")
        end_time = parse_time_value(entry.get("end_time"), "end_time")
        if end_time <= start_time:
            day_label = FacultyOfficeHour.Weekday(weekday).label
            raise serializers.ValidationError(
                f"{day_label}: end time ({end_time:%H:%M}) must be later than start time ({start_time:%H:%M})."
            )

        day_slots = seen_by_day.setdefault(weekday, [])
        for prev_start, prev_end in day_slots:
            if start_time == prev_start and end_time == prev_end:
                day_label = FacultyOfficeHour.Weekday(weekday).label
                raise serializers.ValidationError(
                    f"Duplicate office hour session on {day_label} ({start_time:%H:%M}–{end_time:%H:%M})."
                )
            if start_time < prev_end and prev_start < end_time:
                day_label = FacultyOfficeHour.Weekday(weekday).label
                raise serializers.ValidationError(
                    f"Overlapping office hour sessions on {day_label}: "
                    f"{prev_start:%H:%M}–{prev_end:%H:%M} and {start_time:%H:%M}–{end_time:%H:%M}."
                )
        day_slots.append((start_time, end_time))
        normalized.append(
            {
                "weekday": weekday,
                "start_time": start_time,
                "end_time": end_time,
            }
        )

    normalized.sort(key=lambda item: (item["weekday"], item["start_time"], item["end_time"]))
    return normalized


def replace_office_hours(faculty: FacultyProfile, sessions: list[dict]):
    """Atomically replace a faculty member's office-hour schedule."""
    with transaction.atomic():
        faculty.office_hours.all().delete()
        FacultyOfficeHour.objects.bulk_create(
            [
                FacultyOfficeHour(
                    faculty=faculty,
                    weekday=session["weekday"],
                    start_time=session["start_time"],
                    end_time=session["end_time"],
                )
                for session in sessions
            ]
        )


class FacultyDepartmentSerializer(serializers.ModelSerializer):
    """Serializes an existing pabx_directory.Department with faculty counts."""

    short_name = serializers.SerializerMethodField()
    faculty_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Department
        fields = ["id", "name", "short_name", "category", "faculty_count"]

    def get_short_name(self, obj):
        return department_short_name(obj)


class FacultyOfficeHourSerializer(serializers.ModelSerializer):
    """Serializes a single weekly office-hour slot in 24-hour HH:MM format."""

    weekday_label = serializers.CharField(source="get_weekday_display", read_only=True)
    weekday_short = serializers.SerializerMethodField()
    start_time = serializers.SerializerMethodField()
    end_time = serializers.SerializerMethodField()

    class Meta:
        model = FacultyOfficeHour
        fields = ["id", "weekday", "weekday_label", "weekday_short", "start_time", "end_time"]

    def get_weekday_short(self, obj):
        return obj.get_weekday_display()[:3]

    def get_start_time(self, obj):
        return obj.start_time.strftime("%H:%M")

    def get_end_time(self, obj):
        return obj.end_time.strftime("%H:%M")


class FacultyProfileSerializer(serializers.ModelSerializer):
    """Read serializer for faculty directory rows and detail views."""

    department_name = serializers.CharField(source="department.name", read_only=True)
    department_short = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(read_only=True)
    user_username = serializers.CharField(source="user.username", read_only=True, default="")
    office_hours = FacultyOfficeHourSerializer(many=True, read_only=True)

    class Meta:
        model = FacultyProfile
        fields = [
            "id",
            "user_id",
            "user_username",
            "department",
            "department_name",
            "department_short",
            "name",
            "initial",
            "designation",
            "email",
            "room_number",
            "phone_ext",
            "is_available",
            "is_active",
            "notes",
            "office_hours",
            "created_at",
            "updated_at",
        ]

    def get_department_short(self, obj):
        return department_short_name(obj.department)


class FacultySelfUpdateSerializer(serializers.Serializer):
    """Restricted serializer for faculty editing only their own room, availability, and office hours."""

    room_number = serializers.CharField(required=False, allow_blank=True, max_length=50)
    is_available = serializers.BooleanField(required=False)
    office_hours = serializers.ListField(required=False, allow_empty=True)

    def validate_room_number(self, value):
        return validate_room_number(value)

    def validate_office_hours(self, value):
        return validate_office_hours_list(value)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide room_number, is_available, or office_hours to update.")
        return attrs


class AdminFacultyWriteSerializer(serializers.Serializer):
    """Admin serializer for creating or updating faculty directory records."""

    name = serializers.CharField(required=False, max_length=200)
    initial = serializers.CharField(required=False, allow_blank=True, max_length=20)
    designation = serializers.CharField(required=False, allow_blank=True, max_length=200)
    email = serializers.EmailField(required=False, allow_blank=True, allow_null=True)
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all(), required=False)
    room_number = serializers.CharField(required=False, allow_blank=True, max_length=50)
    phone_ext = serializers.CharField(required=False, allow_blank=True, max_length=50)
    is_available = serializers.BooleanField(required=False)
    is_active = serializers.BooleanField(required=False)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=255)
    user_id = serializers.IntegerField(required=False, allow_null=True)
    office_hours = serializers.ListField(required=False, allow_empty=True)

    def validate_name(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("Faculty name cannot be empty.")
        return cleaned

    def validate_room_number(self, value):
        return validate_room_number(value)

    def validate_office_hours(self, value):
        return validate_office_hours_list(value)

    def validate_email(self, value):
        if not value:
            return None
        cleaned = value.strip().lower()
        qs = FacultyProfile.objects.filter(email__iexact=cleaned)
        instance = self.context.get("instance")
        if instance is not None:
            qs = qs.exclude(pk=instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A faculty directory entry with this email already exists.")
        return cleaned

    def validate_user_id(self, value):
        if value is None:
            return None
        user = User.objects.filter(pk=value).first()
        if user is None:
            raise serializers.ValidationError("Selected user account does not exist.")
        qs = FacultyProfile.objects.filter(user=user)
        instance = self.context.get("instance")
        if instance is not None:
            qs = qs.exclude(pk=instance.pk)
        if qs.exists():
            raise serializers.ValidationError("This user account is already linked to another faculty entry.")
        return user.pk

    def validate(self, attrs):
        is_create = self.context.get("instance") is None
        if is_create:
            if not attrs.get("name"):
                raise serializers.ValidationError({"name": "Faculty name is required."})
            if "department" not in attrs:
                raise serializers.ValidationError({"department": "Department is required."})
        return attrs
