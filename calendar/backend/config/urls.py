from django.contrib import admin
from django.urls import include, path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

urlpatterns = [
    path("admin/", admin.site.urls),
    # STANDALONE ONLY: remove these two lines when merging; the team's login provides tokens.
    path("api/auth/token/", TokenObtainPairView.as_view()),
    path("api/auth/token/refresh/", TokenRefreshView.as_view()),
    # CALENDAR MODULE: the only line the main project needs to add.
    path("api/calendar/", include("calendar_sync.urls")),
]
