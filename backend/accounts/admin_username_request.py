from rest_framework.response import Response
from rest_framework.views import APIView

from .admin_users import adminUserError, adminUserRow
from .models import User
from .permissions import IsAdminRole


class AdminUsernameRequestView(APIView):
    """POST /api/accounts/admin/users/<id>/username-request/ with {"action": "approve"} or {"action": "reject"}."""

    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        target = User.objects.filter(pk=pk).first()
        if target is None:
            return adminUserError("User not found.", 404)
        action = str(request.data.get("action") or "").strip().lower()
        if action not in ("approve", "reject"):
            return adminUserError("Action must be approve or reject.")
        if not target.pending_username:
            return adminUserError("This user has no username request.")

        if action == "approve":
            newUsername = target.pending_username
            # check again: someone may have taken the name since the request
            if User.objects.filter(username__iexact=newUsername).exclude(pk=target.pk).exists():
                return adminUserError("That username is already taken now. Reject this request.")
            target.username = newUsername
        target.pending_username = ""
        target.save(update_fields=["username", "pending_username"])
        return Response(adminUserRow(target))