"""The two URLs of the calendar import: send a file to get the rows, and save the reviewed rows."""
from django.core.cache import cache
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .calendar_import import (
    CalendarImportBusy,
    CalendarImportError,
    calendarImportFromFile,
    calendarImportSave,
)
from .file_checks import MAX_FILE_BYTES
from .models import Attachment
from .views import BaseAIView

READS_PER_MINUTE = 5


def calendarImportReadAllowed(user):
    """At most READS_PER_MINUTE file reads per student per minute, so nobody burns the AI quota."""
    key = f"calendar-import-read-{user.id}"
    cache.add(key, 0, timeout=60)
    try:
        return cache.incr(key) <= READS_PER_MINUTE
    except ValueError:
        return True


class CalendarImportRead(BaseAIView, APIView):
    """POST a file. Gives back the rows for the review screen. Saves nothing."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        attachmentId = request.data.get("attachment_id")
        if attachmentId not in (None, ""):
            try:
                attachment = Attachment.objects.filter(id=int(attachmentId), chat__user=request.user).first()
            except (TypeError, ValueError):
                attachment = None
            if attachment is None:
                return Response({"error": "That file was not found."}, status=status.HTTP_404_NOT_FOUND)
            fileBytes = bytes(attachment.file_data)
        else:
            upload = request.FILES.get("file")
            if upload is None:
                return Response({"error": "Choose a file first."}, status=status.HTTP_400_BAD_REQUEST)
            if upload.size > MAX_FILE_BYTES:
                return Response(
                    {"error": f"The file is too large (maximum {MAX_FILE_BYTES // (1024 * 1024)} MB)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            fileBytes = upload.read()
        if not calendarImportReadAllowed(request.user):
            return Response(
                {"error": "Too many uploads. Please wait a minute and try again."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        try:
            result = calendarImportFromFile(request.user, fileBytes)
        except CalendarImportBusy as exc:
            return Response({"error": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except CalendarImportError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(result)


class CalendarImportSave(BaseAIView, APIView):
    """POST {"rows": [...]} from the review screen. Checks everything again, then saves."""

    parser_classes = [JSONParser]

    def post(self, request):
        body = request.data if isinstance(request.data, dict) else {}
        try:
            result = calendarImportSave(request.user, body.get("rows"))
        except CalendarImportError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        if not result["ok"]:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)
        return Response(result, status=status.HTTP_201_CREATED)