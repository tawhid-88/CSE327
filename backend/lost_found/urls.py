from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    ItemViewSet, 
    ClaimViewSet, 
    featured_match, 
    seed_demo_data,
    generate_photo_description_view
)

router = DefaultRouter()
router.register(r'items', ItemViewSet, basename='items')
router.register(r'claims', ClaimViewSet, basename='claims')

urlpatterns = [
    path('generate-description/', generate_photo_description_view, name='generate-description'),
    path('featured-match/', featured_match, name='featured-match'),
    path('seed-demo-data/', seed_demo_data, name='seed-demo-data'),
    path('', include(router.urls)),
]
