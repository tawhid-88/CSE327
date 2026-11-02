import json
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny

from lost_found.models import Item, Claim
from .serializers import SafeItemDetailSerializer, OwnershipClaimVerifySerializer
from .gemini_ai import generate_ownership_questions, evaluate_ownership_claim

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
    POST /api/item-details/<int:item_id>/questions/
    Uses Gemini AI (with smart heuristics fallback) to dynamically generate
    3-4 probing ownership challenge questions tailored to the specific item.
    """
    permission_classes = [AllowAny]

    def post(self, request, item_id):
        try:
            item = Item.objects.get(pk=item_id)
        except Item.DoesNotExist:
            return Response(
                {"error": f"Item with ID {item_id} not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        questions = generate_ownership_questions(item)
        has_reporter_challenge = bool(item.secret_verification_question)
        reporter_question = item.secret_verification_question or ''

        return Response({
            "item_id": item.id,
            "title": item.title,
            "category": item.category,
            "item_type": item.item_type,
            "questions": questions,
            "has_reporter_challenge": has_reporter_challenge,
            "reporter_question": reporter_question,
            "challenge_intro": (
                "Please answer the following verification questions. "
                "Our AI system will compare your answers with confidential marks recorded when this item was logged."
            )
        }, status=status.HTTP_200_OK)

    # Support GET as well for browser inspection
    def get(self, request, item_id):
        return self.post(request, item_id)


class VerifyOwnershipClaimAPIView(APIView):
    """
    POST /api/item-details/<int:item_id>/verify/
    Receives claimant's answers to the AI questions.
    Analyzes responses against confidential database records using Gemini AI.
    Returns definitive verdict on whether the item belongs to the claimant,
    and logs a Claim in the database.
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

        serializer = OwnershipClaimVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated_data = serializer.validated_data
        claimant_name = validated_data['claimant_name']
        claimant_email = validated_data['claimant_email']
        claimant_id = validated_data.get('claimant_id', '')
        answers = validated_data['answers']

        # Evaluate using Gemini AI engine
        evaluation = evaluate_ownership_claim(
            item=item,
            answers_dict=answers,
            claimant_info={"name": claimant_name, "email": claimant_email, "id": claimant_id}
        )

        confidence_score = evaluation['confidence_score']
        verdict_status = evaluation['verdict_status']
        is_owner = evaluation['is_owner']
        verdict_message = evaluation['verdict_message']
        ai_analysis = evaluation['ai_analysis']

        # Format submitted answers for the database claim record
        formatted_answers = "\n".join([f"Q: {q}\nA: {a}" for q, a in answers.items()])

        # Create or update claim record in the database
        claim_status = 'PENDING'
        if verdict_status == 'REJECTED':
            claim_status = 'REJECTED'

        claim = Claim.objects.create(
            item=item,
            claimant_name=claimant_name,
            claimant_email=claimant_email,
            claimant_id=claimant_id,
            submitted_answer=formatted_answers,
            match_score=confidence_score,
            status=claim_status,
            admin_notes=f"AI Evaluation: {verdict_status} ({confidence_score}%). Analysis: {ai_analysis}"
        )

        # Update item status: if VERIFIED, mark as RESOLVED and hide from active feed
        if verdict_status == 'VERIFIED':
            item.status = 'RESOLVED'
            item.save(update_fields=['status'])
            claim.status = 'APPROVED'
            claim.save(update_fields=['status'])
        elif verdict_status == 'NEEDS_REVIEW':
            item.status = 'CLAIM_PENDING'
            item.save(update_fields=['status'])

        return Response({
            "success": True,
            "claim_id": claim.id,
            "item_id": item.id,
            "item_title": item.title,
            "confidence_score": confidence_score,
            "is_owner": is_owner,
            "verdict_status": verdict_status,
            "verdict_message": verdict_message,
            "ai_analysis": ai_analysis,
            "matched_criteria": evaluation.get('matched_criteria', []),
            "missing_criteria": evaluation.get('missing_criteria', []),
            "new_item_status": item.status
        }, status=status.HTTP_200_OK)
