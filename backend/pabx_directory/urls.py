from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import ContactViewSet, DepartmentViewSet

router = DefaultRouter()
router.register(r"departments", DepartmentViewSet, basename="pabx-department")
router.register(r"contacts", ContactViewSet, basename="pabx-contact")

urlpatterns = [
    path("", include(router.urls)),
]
