from rest_framework import serializers

from .models import Contact, Department


class DepartmentSerializer(serializers.ModelSerializer):
    """Serializes department metadata along with its contact count."""

    contact_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Department
        fields = ["id", "name", "category", "contact_count"]


class ContactSerializer(serializers.ModelSerializer):
    """Serializes PABX contacts with flattened department name and category for quick UI display."""

    department_name = serializers.CharField(source="department.name", read_only=True)
    department_category = serializers.CharField(source="department.category", read_only=True)

    class Meta:
        model = Contact
        fields = [
            "id",
            "name",
            "designation",
            "extension_number",
            "department",
            "department_name",
            "department_category",
        ]
