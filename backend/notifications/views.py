from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification
from .serializers import NotificationSerializer

NOTIFICATION_LIST_LIMIT = 50


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = Notification.objects.filter(user=request.user)
        if request.query_params.get('unread') == '1':
            queryset = queryset.filter(is_read=False)
        rows = queryset[:NOTIFICATION_LIST_LIMIT]
        return Response({'results': NotificationSerializer(rows, many=True).data})


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({'count': count})


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        queryset = Notification.objects.filter(pk=pk, user=request.user)
        if not queryset.exists():
            return Response({'detail': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
        queryset.update(is_read=True)
        return Response({'id': pk, 'is_read': True})


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        updated = Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({'updated': updated})


class NotificationClearView(APIView):
    """Delete all notifications of the logged-in user (only their own)."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        deleted, _ = Notification.objects.filter(user=request.user).delete()
        return Response({'deleted': deleted})
