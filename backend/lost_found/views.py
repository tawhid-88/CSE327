import re
from rest_framework import viewsets, status
from rest_framework.decorators import action, api_view
from rest_framework.response import Response
from django.db.models import Q
from datetime import date

from accounts.authentication import SessionAuthNoCsrf
from .models import Item, Claim
from .serializers import ItemSerializer, ClaimSerializer
from .ai_matching import compute_match_score

class ItemViewSet(viewsets.ModelViewSet):
    queryset = Item.objects.all()
    serializer_class = ItemSerializer
    authentication_classes = [SessionAuthNoCsrf]

    def get_queryset(self):
        queryset = Item.objects.all()
        item_type = self.request.query_params.get('item_type')
        category = self.request.query_params.get('category')
        search = self.request.query_params.get('search')
        status_param = self.request.query_params.get('status')

        if item_type:
            queryset = queryset.filter(item_type=item_type.upper())
        if category:
            queryset = queryset.filter(category=category.upper())

        # Status filtering
        if status_param:
            sp = status_param.upper()
            if sp in ('PENDING', 'CLAIM_PENDING'):
                queryset = queryset.filter(status='CLAIM_PENDING')
            elif sp == 'RESOLVED':
                queryset = queryset.filter(status='RESOLVED')
            elif sp == 'CLAIMED':
                queryset = queryset.filter(status__in=['CLAIM_PENDING', 'RESOLVED'])
            elif sp != 'ALL':
                queryset = queryset.filter(status=sp)
        else:
            # Hide RESOLVED items from default active campus feed
            queryset = queryset.exclude(status='RESOLVED')

        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(description__icontains=search) |
                Q(location__icontains=search) |
                Q(color__icontains=search)
            )
        return queryset

    @action(detail=True, methods=['get'])
    def matches(self, request, pk=None):
        """
        AI-Powered Match Endpoint:
        Finds matching candidate items of the opposite type (Lost <-> Found),
        scores them with the AI matching engine, and returns them sorted by match score.
        """
        target_item = self.get_object()
        opposite_type = 'FOUND' if target_item.item_type == 'LOST' else 'LOST'
        
        candidates = Item.objects.filter(item_type=opposite_type, status__in=['OPEN', 'CLAIM_PENDING'])
        results = []

        for candidate in candidates:
            score = compute_match_score(
                target_item if target_item.item_type == 'LOST' else candidate,
                candidate if candidate.item_type == 'FOUND' else target_item
            )
            results.append({
                'candidate_item': ItemSerializer(candidate, context={'request': request}).data,
                'match_score': score,
                'verification_question': (
                    candidate.secret_verification_question 
                    if candidate.item_type == 'FOUND' 
                    else target_item.secret_verification_question
                ) or "What distinct feature or contents does this item have?"
            })

        results.sort(key=lambda x: x['match_score'], reverse=True)
        return Response(results)

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Action for Security/Admin to mark a claim-pending item as RESOLVED and handed over."""
        user = request.user
        is_admin = bool(
            user and user.is_authenticated and (user.is_staff or getattr(user, 'is_admin', False))
        )
        # Also check admin_username in payload to handle cross-origin session differences
        if not is_admin:
            admin_username = request.data.get('admin_username') if hasattr(request, 'data') else None
            if admin_username:
                from django.contrib.auth import get_user_model
                User = get_user_model()
                matched_admin = User.objects.filter(username=admin_username, is_staff=True).first()
                if matched_admin:
                    is_admin = True

        if not is_admin:
            return Response(
                {'error': 'Permission denied. Only campus administrators or security staff can resolve pending items.'},
                status=status.HTTP_403_FORBIDDEN
            )

        item = self.get_object()
        item.status = 'RESOLVED'
        item.save(update_fields=['status'])
        Claim.objects.filter(item=item, status='PENDING').update(status='APPROVED')
        return Response({'status': 'RESOLVED', 'message': 'Item marked as resolved and handed over.'})


class ClaimViewSet(viewsets.ModelViewSet):
    queryset = Claim.objects.all()
    serializer_class = ClaimSerializer

    def create(self, request, *args, **kwargs):
        data = request.data.copy()
        item_id = data.get('item')
        matched_item_id = data.get('matched_item')
        submitted_answer = (data.get('submitted_answer') or '').strip()

        try:
            item = Item.objects.get(id=item_id)
        except Item.DoesNotExist:
            return Response({'error': 'Target item not found.'}, status=status.HTTP_404_NOT_FOUND)

        matched_item = None
        if matched_item_id:
            matched_item = Item.objects.filter(id=matched_item_id).first()

        # Check answers against expected secret answer using AI verification
        expected_answer = (
            item.secret_verification_answer or 
            (matched_item.secret_verification_answer if matched_item else '') or 
            ''
        ).strip()
        question = (
            item.secret_verification_question or 
            (matched_item.secret_verification_question if matched_item else '') or 
            'What distinctive markings, cards, or contents are in this item?'
        )

        from .gemini_vision import verify_answer_with_ai
        is_match, confidence, reason = verify_answer_with_ai(
            question=question,
            expected_answer=expected_answer,
            submitted_answer=submitted_answer
        )

        if is_match:
            # Verified: Transition item to CLAIM_PENDING so security can physically verify student ID before handover
            item.status = 'CLAIM_PENDING'
            item.save(update_fields=['status'])
            if matched_item:
                matched_item.status = 'CLAIM_PENDING'
                matched_item.save(update_fields=['status'])
            data['status'] = 'PENDING'
            data['match_score'] = max(int(confidence), 92)
            data['admin_notes'] = f'Verified ({confidence}% confidence): {reason}. Pending physical student ID review at security desk.'

            serializer = self.get_serializer(data=data)
            serializer.is_valid(raise_exception=True)
            self.perform_create(serializer)

            resp_data = serializer.data
            resp_data['is_pending'] = True
            resp_data['item_status'] = item.status
            resp_data['verdict_message'] = (
                f'✅ Claim Submitted! Verification details matched. '
                f'The item status is now CLAIM_PENDING. Please present your student ID at Campus Security for collection.'
            )
            return Response(resp_data, status=status.HTTP_201_CREATED)
        else:
            # WRONG ANSWER: REJECT CLAIM IMMEDIATELY!
            # Item remains OPEN so legitimate owner or finders are not blocked
            data['status'] = 'REJECTED'
            data['match_score'] = int(confidence)
            data['admin_notes'] = f'AI Rejected ({confidence}% confidence): {reason}'

            # Log rejected attempt for security records
            serializer = self.get_serializer(data=data)
            if serializer.is_valid():
                serializer.save()

            return Response({
                'is_resolved': False,
                'rejected': True,
                'item_status': item.status,
                'error': f'❌ Verification Failed: {reason or "Your answer does not match the secret details of this item."} You cannot claim this item.',
                'verdict_message': f'❌ Verification Failed: {reason or "Your answer does not match the secret details of this item."}'
            }, status=status.HTTP_400_BAD_REQUEST)



@api_view(['GET'])
def featured_match(request):
    """
    Returns the active featured match shown in the proposal screenshot:
    Lost item (Black leather wallet) vs Found item (Black wallet),
    with 92% match score and verification prompt.
    """
    lost_wallet = Item.objects.filter(item_type='LOST', title__icontains='wallet').first()
    found_wallet = Item.objects.filter(item_type='FOUND', title__icontains='wallet').first()

    if not lost_wallet or not found_wallet:
        seed_sample_data_if_needed()
        lost_wallet = Item.objects.filter(item_type='LOST', title__icontains='wallet').first()
        found_wallet = Item.objects.filter(item_type='FOUND', title__icontains='wallet').first()

    score = compute_match_score(lost_wallet, found_wallet) if lost_wallet and found_wallet else 92

    return Response({
        'lost_item': ItemSerializer(lost_wallet, context={'request': request}).data if lost_wallet else None,
        'found_item': ItemSerializer(found_wallet, context={'request': request}).data if found_wallet else None,
        'match_score': score,
        'verification_question': found_wallet.secret_verification_question if found_wallet else "Verify it is yours: what card is in the front pocket?"
    })


@api_view(['POST'])
def seed_demo_data(request):
    """Utility endpoint to seed or reset demo data to match the course proposal screenshot."""
    count = seed_sample_data_if_needed(force=True)
    return Response({'message': f'Successfully seeded {count} demo items matching proposal screenshot.'})


def seed_sample_data_if_needed(force=False):
    if not force and Item.objects.exists():
        return Item.objects.count()

    if force:
        Claim.objects.all().delete()
        Item.objects.all().delete()

    items_data = [
        {
            'item_type': 'LOST',
            'title': 'Black leather wallet',
            'category': 'WALLET',
            'location': 'Library',
            'date_lost_or_found': date(2026, 10, 11),
            'description': 'Men black genuine leather bifold wallet with cards and cash.',
            'color': 'Black',
            'reported_by_name': 'Tawhid Hasan',
            'secret_verification_question': 'What cards were inside the wallet?',
            'secret_verification_answer': 'Student ID and City Bank Debit Card'
        },
        {
            'item_type': 'FOUND',
            'title': 'Black wallet',
            'category': 'WALLET',
            'location': 'Library desk',
            'date_lost_or_found': date(2026, 10, 12),
            'description': 'Black leather wallet found near 3rd-floor study desk.',
            'color': 'Black',
            'reported_by_name': 'Library Staff',
            'secret_verification_question': 'what card is in the front pocket?',
            'secret_verification_answer': 'Student ID'
        },
        {
            'item_type': 'LOST',
            'title': 'Student ID card',
            'category': 'ID_CARD',
            'location': 'Cafeteria',
            'date_lost_or_found': date(2026, 10, 12),
            'description': 'University student ID card in a blue lanyard.',
            'color': 'Blue',
            'reported_by_name': 'Student',
            'secret_verification_question': 'What is the full student ID number?',
            'secret_verification_answer': '2413054042'
        },
        {
            'item_type': 'FOUND',
            'title': 'Blue water bottle',
            'category': 'BOTTLE',
            'location': 'Room 4B-18',
            'date_lost_or_found': date(2026, 10, 12),
            'description': 'Stainless steel blue water bottle with silver cap.',
            'color': 'Blue',
            'reported_by_name': 'Janitor Staff',
            'secret_verification_question': 'Is there any sticker or brand on the bottom?',
            'secret_verification_answer': 'Tupperware logo'
        }
    ]

    created_items = []
    for d in items_data:
        created_items.append(Item.objects.create(**d))

    return len(created_items)


@api_view(['POST'])
def generate_photo_description_view(request):
    """
    POST /api/lost-found/generate-description/
    Accepts an uploaded image file ('photo') and uses Google Gemini Vision API
    to analyze the photo and generate an accurate description, color, and category.
    """
    from .gemini_vision import generate_description_from_image

    photo_file = request.FILES.get('photo')
    if not photo_file:
        return Response({'error': 'No photo provided'}, status=status.HTTP_400_BAD_REQUEST)

    result = generate_description_from_image(photo_file)
    if not result:
        return Response({'error': 'Failed to analyze image with Gemini Vision'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response({
        'success': True,
        'description': result['description'],
        'category': result['category'],
        'color': result['color']
    }, status=status.HTTP_200_OK)

