from rest_framework import serializers
from .models import Item, Claim

class ItemSerializer(serializers.ModelSerializer):
    # Hide the secret answer from read operations, but allow saving on creation
    secret_verification_answer = serializers.CharField(write_only=True, required=False, allow_blank=True)
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    item_type_display = serializers.CharField(source='get_item_type_display', read_only=True)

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
            'image_hash',
            'status',
            'reported_by_name',
            'reported_by_email',
            'reported_by_id',
            'secret_verification_question',
            'secret_verification_answer',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'image_hash', 'created_at', 'updated_at']


class ClaimSerializer(serializers.ModelSerializer):
    item_title = serializers.ReadOnlyField(source='item.title')
    
    class Meta:
        model = Claim
        fields = [
            'id',
            'item',
            'item_title',
            'matched_item',
            'claimant_name',
            'claimant_email',
            'claimant_id',
            'submitted_answer',
            'match_score',
            'status',
            'admin_notes',
            'created_at',
        ]
        read_only_fields = ['id', 'status', 'created_at']
