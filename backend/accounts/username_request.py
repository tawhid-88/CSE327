from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .permissions import IsAuthenticatedAndPasswordSet
from .views import USERNAME_PATTERN


def usernameRequestProblem(user, username):
    """Return a message if this username cannot be requested, otherwise None."""
    if not USERNAME_PATTERN.match(username):
        return "Username must be 3 to 30 letters, numbers, dots or underscores."
    if username == user.username:
        return "That is already your username."
    if User.objects.filter(username__iexact=username).exists():
        return "That username is already taken."
    if User.objects.filter(pending_username__iexact=username).exclude(pk=user.pk).exists():
        return "Someone else has already asked for that username."
    return None


class UsernameRequestView(APIView):
    """GET checks a username live. POST saves it as the student's pending request."""
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request):
        username = str(request.query_params.get("username") or "").strip().lower()
        problem = usernameRequestProblem(request.user, username)
        return Response({"available": problem is None, "message": problem or "This username is free."})

    def post(self, request):
        username = str(request.data.get("username") or "").strip().lower()
        problem = usernameRequestProblem(request.user, username)
        if problem:
            return Response({"error": problem}, status=400)
        request.user.pending_username = username
        request.user.save(update_fields=["pending_username"])
        return Response({"pending_username": username})