from django.urls import path

from . import views

urlpatterns = [
    path("events/", views.EventListView.as_view()),
    path("events/synced/", views.SyncedEventsView.as_view()),
    path("events/<int:pk>/", views.EventDetailView.as_view()),
    path("events/<int:pk>/confirm/", views.EventDecisionView.as_view(decision="confirm")),
    path("events/<int:pk>/reject/", views.EventDecisionView.as_view(decision="reject")),
    path("sources/<int:pk>/", views.SourceDetailView.as_view()),
    path("announcements/preview/", views.AnnouncementPreviewView.as_view()),
    path("announcements/import/", views.AnnouncementImportView.as_view()),
    path("sync/status/", views.SyncStatusView.as_view()),
    path("sync/demo/", views.DemoSyncView.as_view()),
    path("sync/samples/", views.DemoSamplesView.as_view()),
    path("gmail/connect/", views.GmailConnectView.as_view()),
    path("gmail/callback/", views.GmailCallbackView.as_view()),
    path("gmail/status/", views.GmailStatusView.as_view()),
]
