import re

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from google.auth.exceptions import TransportError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from .signup_session import signupClear, signupRead, signupStart
from .forgot_session import forgotPasswordClear, forgotPasswordNeeded, forgotPasswordStart
from .google_name import splitGoogleName
from .wait_for_id import waitForIdNeeded

User = get_user_model()

from .profile_picture import profilePictureAddress

LOGIN_ERROR = "Wrong username/email or password."
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_.]{3,30}$")


def userInfo(user):
    """The user data the frontend is allowed to see."""
    student_id = getattr(user, "student_id", "") or ""
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "name": user.name or user.username,
        "picture": profilePictureAddress(user),
        "student_id": student_id,
        "student_employee_id": student_id,
        "is_admin": user.is_staff,
        "must_wait_for_id": waitForIdNeeded(user),
        "pending_username": user.pending_username,
    }


def signupError(message):
    return Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)


class LoginView(APIView):
    permission_classes = [AllowAny]  # open on purpose: you can't be logged in before you log in

    def post(self, request):
        identifier = (request.data.get("username") or "").strip()
        password = request.data.get("password") or ""

        # a value with "@" is an email (ignore upper/lower case), otherwise a username
        if "@" in identifier:
            found = User.objects.filter(email__iexact=identifier).first()
        else:
            found = User.objects.filter(username__iexact=identifier).first()
        username = found.username if found else None

        user = authenticate(request, username=username, password=password) if username else None
        if user is None:
            return Response({"error": LOGIN_ERROR}, status=status.HTTP_400_BAD_REQUEST)

        login(request, user)
        return Response(userInfo(user))


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]  # works even while a new password is still required

    def post(self, request):
        logout(request)
        return Response({"ok": True})


class MeView(APIView):
    permission_classes = [IsAuthenticated]  # works even while a new password is still required

    def get(self, request):
        return Response(
            {**userInfo(request.user), "must_set_new_password": forgotPasswordNeeded(request)}
        )



class GoogleAuthView(APIView):
    """One Google route for login and signup: existing account -> logged in, new email -> setup needed."""

    permission_classes = [AllowAny]

    def post(self, request):
        # empty GOOGLE_CLIENT_ID = Google is switched off
        if not settings.GOOGLE_CLIENT_ID:
            return Response(
                {"error": "Google sign-in is turned off."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        credential = request.data.get("credential") or ""
        try:
            # checks the signature, the expiry time and that it was made for OUR Client ID
            info = google_id_token.verify_oauth2_token(
                credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID
            )
        except ValueError:
            return signupError("Google sign-in could not be verified. Please try again.")
        except TransportError:
            return Response(
                {"error": "Could not reach Google. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        email = (info.get("email") or "").strip().lower()
        domain = email.rpartition("@")[2]
        allowed = settings.SIGNUP_EMAIL_DOMAIN  # empty means any verified Google email
        if not info.get("email_verified"):
            return signupError("Your Google email is not verified.")
        if allowed and domain != allowed:
            return signupError(f"Please sign in with your @{allowed} account.")

        existing = User.objects.filter(email__iexact=email).first()
        forgot = request.data.get("purpose") == "forgot"

        if request.data.get("purpose") == "change_password":
            # a logged-in student proves the Google account is their own, then sets a new password
            if not request.user.is_authenticated or existing is None or existing.pk != request.user.pk:
                return signupError("Please verify with your own university account.")
            forgotPasswordStart(request)
            return Response(
                {
                    "status": "must_set_new_password",
                    "user": {**userInfo(existing), "must_set_new_password": True},
                }
            )

        if forgot and existing is None:
            return Response({"status": "no_account"})  # nothing is saved or created

        if existing:
            if not existing.is_active:
                return signupError("This account is turned off.")
            signupClear(request)
            login(request, existing)
            if forgot:
                # set the note AFTER login, because login can reset the session
                forgotPasswordStart(request)
                return Response(
                    {
                        "status": "must_set_new_password",
                        "user": {**userInfo(existing), "must_set_new_password": True},
                    }
                )
            return Response({"status": "logged_in", "user": userInfo(existing)})

        # Google gives "Name 2412236642": split it into the real name and the ID
        name, student_id = splitGoogleName(info.get("name") or "")
        picture = info.get("picture") or ""
        signupStart(request, email=email, name=name, student_id=student_id, picture=picture)
        return Response(
            {
                "status": "setup_needed",
                "email": email,
                "name": name,
                "student_id": student_id,
                "picture": picture,
            }
        )


class SignupGoogleConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(
            {
                "client_id": settings.GOOGLE_CLIENT_ID,
                "email_domain": settings.SIGNUP_EMAIL_DOMAIN,
            }
        )


class SignupStateView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        data = signupRead(request)
        if data is None:
            return Response(
                {"error": "No signup in progress."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(
            {
                "email": data["email"],
                "name": data.get("name", ""),
                "student_id": data.get("student_id", ""),
                "picture": data.get("picture", ""),
            }
        )

class UsernameCheckView(APIView):
    """Live check while the student types a username. Works only while a Google signup is in progress."""

    permission_classes = [AllowAny]

    def get(self, request):
        if signupRead(request) is None:
            return Response({"error": "No signup in progress."}, status=status.HTTP_404_NOT_FOUND)
        username = (request.query_params.get("username") or "").strip()
        if not USERNAME_PATTERN.match(username):
            return Response({"available": False, "reason": "format"})
        if User.objects.filter(username__iexact=username).exists():
            return Response({"available": False, "reason": "taken"})
        return Response({"available": True})

class SignupCompleteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        data = signupRead(request)
        if data is None:
            return signupError("Your signup time ran out. Please start again.")

        # name and ID come ONLY from Google (saved in the session), never from the browser.
        # Only if Google gave no name at all may the student type it.
        name = data.get("name") or (request.data.get("name") or "").strip()
        student_id = data.get("student_id", "")
        username = (request.data.get("username") or "").strip().lower()
        password = request.data.get("password") or ""
        confirm = request.data.get("confirm_password") or ""

        if not name:
            return signupError("Please enter your name.")
        if len(name) > 200:
            return signupError("That name is too long.")
        if not USERNAME_PATTERN.match(username):
            return signupError("Username must be 3 to 30 letters, numbers, dots or underscores.")
        if User.objects.filter(username__iexact=username).exists():
            return signupError("That username is already taken.")
        if password != confirm:
            return signupError("The two passwords do not match.")
        try:
            # Django's own password rules (length, too common, all numbers, too like the username)
            validate_password(password, user=User(username=username, email=data["email"]))
        except ValidationError as e:
            return signupError(" ".join(e.messages))

        # check again: someone may have taken this email while the student was on the page
        if User.objects.filter(email__iexact=data["email"]).exists():
            signupClear(request)
            return signupError("You already have an account. Please log in.")

        if student_id and User.objects.filter(student_id=student_id).exists():
            return signupError("This ID is already linked to another account. Please contact an admin.")

        try:
            # create_user hashes the password for us (this is the only place it is hashed)
            user = User.objects.create_user(
                username=username,
                email=data["email"],
                name=name,
                student_id=student_id,
                picture=data.get("picture", ""),
                password=password,
            )
        except IntegrityError:
            return signupError("Could not create the account. Please try again.")

        signupClear(request)
        login(request, user)
        return Response(userInfo(user), status=status.HTTP_201_CREATED)

class SetNewPasswordView(APIView):
    permission_classes = [IsAuthenticated]  # works only while the note exists (checked below)

    def post(self, request):
        if not forgotPasswordNeeded(request):
            return signupError("No password change was requested.")

        password = request.data.get("password") or ""
        confirm = request.data.get("confirm_password") or ""
        if password != confirm:
            return signupError("The two passwords do not match.")
        try:
            validate_password(password, user=request.user)
        except ValidationError as e:
            return signupError(" ".join(e.messages))

        request.user.set_password(password)
        request.user.save()
        update_session_auth_hash(request, request.user)  # without this Django logs them out
        forgotPasswordClear(request)
        return Response(userInfo(request.user))