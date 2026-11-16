from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny

from lost_found.models import Item, Claim
from .serializers import SafeItemDetailSerializer, OwnershipClaimVerifySerializer
from .verification_engine import get_founder_verification_question, evaluate_ownership_claim

class ItemDetailsAPIView(APIView):
    """
    GET /api/item-details/<int:item_id>/
    Pulls complete item details directly from the database for the Details section.
    Hides confidential verifying answers for anti-fraud protection.
    """
    permission_classes = [AllowAny]

    def get(self, request, item_id):
        try:
            item = Item.objects.get(pk=item_id)
        except Item.DoesNotExist:
            return Response(
                {"error": f"Item with ID {item_id} not found in the campus database."},
                status=status.HTTP_404_NOT_FOUND
            )

        serializer = SafeItemDetailSerializer(item, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class GenerateOwnershipQuestionsAPIView(APIView):
    """
    GET/POST /api/item-details/<int:item_id>/questions/
    Returns the founder's secret verification question if provided.
    If no secret question exists, returns has_secret_question: False.
    """
    permission_classes = [AllowAny]

    def get_or_post(self, request, item_id):
        try:
            item = Item.objects.get(pk=item_id)
        except Item.DoesNotExist:
            return Response(
                {"error": f"Item with ID {item_id} not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        secret_question = get_founder_verification_question(item)
        has_secret_question = bool(secret_question)

        return Response({
            "item_id": item.id,
            "title": item.title,
            "category": item.category,
            "item_type": item.item_type,
            "has_secret_question": has_secret_question,
            "secret_question": secret_question or "",
            "questions": [secret_question] if has_secret_question else [],
        }, status=status.HTTP_200_OK)

    def post(self, request, item_id):
        return self.get_or_post(request, item_id)

    def get(self, request, item_id):
        return self.get_or_post(request, item_id)


class VerifyOwnershipClaimAPIView(APIView):
    """
    POST /api/item-details/<int:item_id>/verify/
    Receives claimant's answer to the founder's secret verification question.
    Verifies whether the answer is correct (or near the expected secret answer).
    If correct, notifies user to collect the item from lost & found.
    """
    permission_classes = [AllowAny]

    def post(self, request, item_id):
        try:
            item = Item.objects.get(pk=item_id)
        except Item.DoesNotExist:
            return Response(
                {"error": f"Item with ID {item_id} not found in database."},
                status=status.HTTP_404_NOT_FOUND
            )

        # If there is no secret question on this item, claims cannot be submitted
        if not item.secret_verification_question or not item.secret_verification_question.strip():
            return Response(
                {"error": "This item does not have a secret verification question."},
                status=status.HTTP_400_BAD_REQUEST
            )

        serializer = OwnershipClaimVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated_data = serializer.validated_data
        claimant_name = validated_data['claimant_name']
        claimant_email = validated_data['claimant_email']
        claimant_id = validated_data.get('claimant_id', '')

        # Extract answer from either single 'answer' or 'answers' dict
        submitted_answer = validated_data.get('answer', '')
        if not submitted_answer and 'answers' in validated_data:
            answers_dict = validated_data['answers']
            if isinstance(answers_dict, dict) and answers_dict:
                submitted_answer = list(answers_dict.values())[0]

        submitted_answer = str(submitted_answer or '').strip()

        # Evaluate answer against secret answer (answers near the secret are also considered correct)
        evaluation = evaluate_ownership_claim(
            item=item,
            submitted_answer=submitted_answer,
            claimant_info={"name": claimant_name, "email": claimant_email, "id": claimant_id}
        )

        is_correct = evaluation['is_correct']
        confidence_score = evaluation['confidence_score']
        verdict_status = evaluation['verdict_status']
        verdict_message = evaluation['verdict_message']

        formatted_answers = f"Q: {item.secret_verification_question}\nA: {submitted_answer}"

        claim_status = 'PENDING' if is_correct else 'REJECTED'

        claim = Claim.objects.create(
            item=item,
            claimant_name=claimant_name,
            claimant_email=claimant_email,
            claimant_id=claimant_id,
            submitted_answer=formatted_answers,
            match_score=confidence_score,
            status=claim_status,
            admin_notes=f"Verification: {verdict_status} ({confidence_score}% match). Result: {evaluation.get('reason', '')}"
        )

        # Update item status to CLAIM_PENDING if answer is correct
        if is_correct:
            item.status = 'CLAIM_PENDING'
            item.save(update_fields=['status'])

        return Response({
            "success": True,
            "claim_id": claim.id,
            "item_id": item.id,
            "item_title": item.title,
            "is_correct": is_correct,
            "confidence_score": confidence_score,
            "verdict_status": verdict_status,
            "verdict_message": verdict_message,
            "new_item_status": item.status
        }, status=status.HTTP_200_OK)
