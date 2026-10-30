from django.urls import path
from .views import (
    ItemDetailsAPIView,
    GenerateOwnershipQuestionsAPIView,
    VerifyOwnershipClaimAPIView
)

app_name = 'item_details'

urlpatterns = [
    # Pull details directly from database for a specific item
    path('<int:item_id>/', ItemDetailsAPIView.as_view(), name='item-details'),
    
    # AI generates probing ownership challenge questions for claiming
    path('<int:item_id>/questions/', GenerateOwnershipQuestionsAPIView.as_view(), name='item-questions'),
    
    # Claimant submits answers; AI evaluates and returns verdict message
    path('<int:item_id>/verify/', VerifyOwnershipClaimAPIView.as_view(), name='item-verify-claim'),
]
