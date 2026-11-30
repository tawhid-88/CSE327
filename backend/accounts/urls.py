from django.urls import path

from . import admin_username_request, admin_users, profile_picture, username_request, views

urlpatterns = [
    path("login/", views.LoginView.as_view()),
    path("logout/", views.LogoutView.as_view()),
    path("me/", views.MeView.as_view()),
    path("google/", views.GoogleAuthView.as_view()),
    path("signup/google-config/", views.SignupGoogleConfigView.as_view()),
    path("signup/state/", views.SignupStateView.as_view()),
    path("signup/username-check/", views.UsernameCheckView.as_view()),
    path("signup/complete/", views.SignupCompleteView.as_view()),
    path("username-request/", username_request.UsernameRequestView.as_view()),
    path("picture/", profile_picture.ProfilePictureView.as_view()),
    path("picture/<int:pk>/", profile_picture.ProfilePictureShowView.as_view()),
    path("set-new-password/", views.SetNewPasswordView.as_view()),
    path("admin/users/", admin_users.AdminUserListView.as_view()),
    path("admin/users/<int:pk>/", admin_users.AdminUserDetailView.as_view()),
    path("admin/users/<int:pk>/username-request/", admin_username_request.AdminUsernameRequestView.as_view()),
]