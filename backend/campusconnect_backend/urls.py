from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    # JWT Authentication Endpoints
    path('api/auth/token/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/auth/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    # Application APIs
    path('api/accounts/', include('accounts.urls')),
    path('api/ai/', include('ai_guidance.urls')),
    path('api/ai-guidance/', include('ai_guidance.urls')),
    path('api/calendar/', include('calendar_sync.urls')),
    path('api/lost-found/', include('lost_found.urls')),
    path('api/item-details/', include('item_details.urls')),
    path('api/pabx/', include('pabx_directory.urls')),
    path('api/community/', include('community.urls')),
    path('api/notifications/', include('notifications.urls')),
    path('api/faculty-hours/', include('faculty_hours.urls')),
    path('api/cgpa/', include('cgpa.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
