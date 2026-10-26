from rest_framework import viewsets, status
from rest_framework.decorators import action, api_view
from rest_framework.response import Response
from django.db.models import Q
from datetime import date

from .models import Item, Claim
from .serializers import ItemSerializer, ClaimSerializer
from .ai_matching import compute_match_score

class ItemViewSet(viewsets.ModelViewSet):
    queryset = Item.objects.all()
    serializer_class = ItemSerializer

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
        if status_param:
            queryset = queryset.filter(status=status_param.upper())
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


class ClaimViewSet(viewsets.ModelViewSet):
    queryset = Claim.objects.all()
    serializer_class = ClaimSerializer

    def create(self, request, *args, **kwargs):
        data = request.data.copy()
        item_id = data.get('item')
        try:
            item = Item.objects.get(id=item_id)
        except Item.DoesNotExist:
            return Response({'error': 'Target item not found.'}, status=status.HTTP_404_NOT_FOUND)

        # Update item status to CLAIM_PENDING
        item.status = 'CLAIM_PENDING'
        item.save()

        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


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
