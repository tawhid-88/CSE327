from django.urls import path

from . import views

urlpatterns = [
    path("login/", views.LoginView.as_view()),
    path("logout/", views.LogoutView.as_view()),
    path("me/", views.MeView.as_view()),
    path("google/", views.GoogleAuthView.as_view()),
    path("signup/google-config/", views.SignupGoogleConfigView.as_view()),
    path("signup/state/", views.SignupStateView.as_view()),
    path("signup/username-check/", views.UsernameCheckView.as_view()),
    path("signup/complete/", views.SignupCompleteView.as_view()),
    path("set-new-password/", views.SetNewPasswordView.as_view()),
]