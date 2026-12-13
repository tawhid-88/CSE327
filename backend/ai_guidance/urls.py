from django.urls import path

from . import calendar_import_views, views

urlpatterns = [
    path("chats/", views.ChatListCreate.as_view()),
    path("chats/delete-many/", views.ChatDeleteMany.as_view()),
    path("chats/<int:pk>/", views.ChatDetail.as_view()),
    path("chats/<int:chat_id>/messages/", views.ChatMessages.as_view()),
    path("chats/<int:chat_id>/send/", views.ChatSend.as_view()),
    path("chats/<int:chat_id>/send-stream/", views.ChatSendStream.as_view()),
    path("chats/<int:chat_id>/progress/", views.ChatProgress.as_view()),
    path("chats/<int:chat_id>/messages/<int:message_id>/edit/", views.MessageEdit.as_view()),
    path("folders/", views.FolderListCreate.as_view()),
    path("folders/<int:pk>/", views.FolderDetail.as_view()),
    path("memory/", views.MemoryList.as_view()),
    path("memory/setting/", views.MemorySettingView.as_view()),
    path("memory/delete-many/", views.MemoryDeleteMany.as_view()),
    path("memory/<int:pk>/", views.MemoryDetail.as_view()),
    path("calendar-import/read/", calendar_import_views.CalendarImportRead.as_view()),
    path("calendar-import/save/", calendar_import_views.CalendarImportSave.as_view()),
]