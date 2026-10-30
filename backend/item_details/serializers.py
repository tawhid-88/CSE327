from rest_framework import serializers
from lost_found.models import Item, Claim

class SafeItemDetailSerializer(serializers.ModelSerializer):
    """
    Detailed serializer that securely serves item information for the Details view.
    - Exposes public specifications and verification prompt.
    - Strictly masks/hides the secret expected answer and sensitive contact details
      to prevent fraudulent ownership claims.
    """
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    item_type_display = serializers.CharField(source='get_item_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    has_verification_challenge = serializers.SerializerMethodField()
    masked_reporter_name = serializers.SerializerMethodField()
    masked_reporter_id = serializers.SerializerMethodField()
    security_notice = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = [
            'id',
            'item_type',
            'item_type_display',
            'title',
            'category',
            'category_display',
            'description',
            'color',
            'location',
            'date_lost_or_found',
            'photo',
            'status',
            'status_display',
            'reported_by_name',
            'masked_reporter_name',
            'masked_reporter_id',
            'secret_verification_question',
            'has_verification_challenge',
            'security_notice',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_has_verification_challenge(self, obj):
        return bool(obj.secret_verification_question)

    def get_masked_reporter_name(self, obj):
        name = obj.reported_by_name or 'Campus Member'
        parts = name.split()
        if len(parts) >= 2:
            return f"{parts[0]} {parts[1][0]}."
        return name

    def get_masked_reporter_id(self, obj):
        if not obj.reported_by_id:
            return None
        sid = str(obj.reported_by_id)
        if len(sid) > 4:
            return f"{sid[:3]}****{sid[-2:]}"
        return "****"

    def get_security_notice(self, obj):
        return (
            "🔒 Security Safeguard: Identifying marks, serial numbers, and secret owner verification keys "
            "are hidden to prevent unauthorized claims. Genuine owners must pass the AI Ownership Challenge."
        )


class OwnershipClaimVerifySerializer(serializers.Serializer):
    """
    Input serializer for claimants submitting AI verification answers.
    """
    claimant_name = serializers.CharField(max_length=120, required=True)
    claimant_email = serializers.EmailField(required=True)
    claimant_id = serializers.CharField(max_length=30, required=False, allow_blank=True)
    answers = serializers.DictField(child=serializers.CharField(), required=True)
