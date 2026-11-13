from django.urls import path, re_path, include
from django.views.generic import TemplateView

urlpatterns = [
    path('api/accounts/', include('accounts.urls')),
    path('api/ai/', include('ai_guidance.urls')),
    path('api/calendar/', include('calendar_sync.urls')),
    # Everything that is not /api/... serves the React app
    re_path(r'^(?!api/).*$', TemplateView.as_view(template_name='index.html')),
]