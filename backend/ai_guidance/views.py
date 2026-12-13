import json

from django.db import transaction
from django.db.models import Q
from django.http import StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from .file_checks import check_chat_files
from .gemini import BUSY_MESSAGE, generate_reply, generate_reply_stream
from . import progress
from .models import Attachment, Chat, Folder, MemorySetting, Message, UserMemory
from .serializers import ChatSerializer, FolderSerializer, MessageSerializer, UserMemorySerializer
from rest_framework.views import APIView
from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAuthenticatedAndPasswordSet


class BaseAIView:
    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]


class ChatListCreate(BaseAIView, generics.ListCreateAPIView):
    serializer_class = ChatSerializer

    def get_queryset(self):
        return Chat.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class ChatDetail(BaseAIView, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ChatSerializer
    http_method_names = ["get", "patch", "delete"]

    def get_queryset(self):
        return Chat.objects.filter(user=self.request.user)


class ChatMessages(BaseAIView, generics.ListAPIView):
    serializer_class = MessageSerializer

    def get_queryset(self):
        chat = get_object_or_404(Chat, id=self.kwargs["chat_id"], user=self.request.user)
        return chat.messages.prefetch_related("attachments")


class ChatSend(BaseAIView, APIView):
    def post(self, request, chat_id):
        chat = get_object_or_404(Chat, id=chat_id, user=request.user)
        text = (request.data.get("text") or "").strip()
        uploads = request.FILES.getlist("files")

        if not text and not uploads:
            return Response(
                {"error": "Send some text or a file."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        checked_files, file_error = check_chat_files(uploads)
        if file_error:
            return Response({"error": file_error}, status=status.HTTP_400_BAD_REQUEST)

        is_first = not chat.messages.exists()

        user_msg = Message.objects.create(chat=chat, role="user", text=text)
        for upload, data, mime_type in checked_files:
            Attachment.objects.create(
                chat=chat,
                message=user_msg,
                filename=upload.name[:255],
                mime_type=mime_type,
                file_data=data,
            )

        if is_first and chat.title == "New chat":
            chat.title = (text or uploads[0].name)[:50]
            chat.save()

        reply = Message.objects.create(
            chat=chat,
            role="model",
            text=progress.run_and_clear(chat, generate_reply),
        )

        return Response(
            {
                "chat": ChatSerializer(chat).data,
                "user_message": MessageSerializer(user_msg).data,
                "reply": MessageSerializer(reply).data,
                "action": getattr(chat, "pending_action", None),
            },
            status=status.HTTP_201_CREATED,
        )


def _sse(event, data):
    """One server-sent event: `event: <name>` and a JSON line."""
    return "event: %s\ndata: %s\n\n" % (event, json.dumps(data, ensure_ascii=False, default=str))


class ChatSendStream(BaseAIView, APIView):
    """Send a message and receive the answer as it is written (text/event-stream).

    Events, in order:
      start  {user_message, chat}   the student's message is saved
      delta  {text}                 one piece of the answer
      done   {reply, chat, action}  the answer is saved; the page can use these
      error  {detail}               nothing was saved for the answer
    The plain JSON endpoint (ChatSend) is kept for anything that cannot stream.
    """

    def post(self, request, chat_id):
        chat = get_object_or_404(Chat, id=chat_id, user=request.user)
        text = (request.data.get("text") or "").strip()
        uploads = request.FILES.getlist("files")

        if not text and not uploads:
            return Response(
                {"detail": "Send some text or a file.", "error": "Send some text or a file."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        checked_files, file_error = check_chat_files(uploads)
        if file_error:
            return Response({"detail": file_error, "error": file_error}, status=status.HTTP_400_BAD_REQUEST)

        is_first = not chat.messages.exists()

        user_msg = Message.objects.create(chat=chat, role="user", text=text)
        for upload, data, mime_type in checked_files:
            Attachment.objects.create(
                chat=chat,
                message=user_msg,
                filename=upload.name[:255],
                mime_type=mime_type,
                file_data=data,
            )

        if is_first and chat.title == "New chat":
            chat.title = (text or uploads[0].name)[:50]
            chat.save()

        def events():
            yield _sse("start", {
                "user_message": MessageSerializer(user_msg).data,
                "chat": ChatSerializer(chat).data,
            })
            pieces = []
            try:
                for piece in generate_reply_stream(chat):
                    if piece:
                        pieces.append(piece)
                        yield _sse("delta", {"text": piece})
            except Exception as e:
                progress.clear(chat.id)
                print("[ai] the streaming answer failed: %s" % e)
                yield _sse("error", {"detail": "The assistant could not answer. Please try again."})
                return
            finally:
                progress.clear(chat.id)

            reply = Message.objects.create(chat=chat, role="model", text="".join(pieces).strip())
            yield _sse("done", {
                "user_message": MessageSerializer(user_msg).data,
                "reply": MessageSerializer(reply).data,
                "chat": ChatSerializer(chat).data,
                "action": getattr(chat, "pending_action", None),
            })

        response = StreamingHttpResponse(events(), content_type="text/event-stream")
        response["Cache-Control"] = "no-cache"
        response["X-Accel-Buffering"] = "no"  # do not let a proxy hold the stream
        return response


class MemoryList(BaseAIView, APIView):
    def get(self, request):
        notes = UserMemory.objects.filter(user=request.user).order_by("created", "id")
        return Response(UserMemorySerializer(notes, many=True).data)


class MemoryDetail(BaseAIView, APIView):
    def delete(self, request, pk):
        note = get_object_or_404(UserMemory, pk=pk, user=request.user)
        note.delete()
        return Response(status=204)



class FolderListCreate(BaseAIView, generics.ListCreateAPIView):
    serializer_class = FolderSerializer

    def get_queryset(self):
        return Folder.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FolderDetail(BaseAIView, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = FolderSerializer
    http_method_names = ["get", "patch", "delete"]

    def perform_destroy(self, instance):
        # ?delete_chats=1 -> the chats inside are deleted too, otherwise they are kept
        if self.request.query_params.get("delete_chats") == "1":
            Chat.objects.filter(folder=instance, user=self.request.user).delete()
        instance.delete()

    def get_queryset(self):
        return Folder.objects.filter(user=self.request.user)


class ChatDeleteMany(BaseAIView, APIView):
    """Delete chats by kind. A chat is deleted if it matches ANY chosen kind."""

    def post(self, request):
        data = request.data
        pinned = data.get("pinned") is True
        archived = data.get("archived") is True
        folders = data.get("folders") is True
        regular = data.get("regular") is True

        if not (pinned or archived or folders or regular):
            return Response({"error": "Choose what to delete."}, status=status.HTTP_400_BAD_REQUEST)

        match = Q()
        if pinned:
            match |= Q(pinned=True)
        if archived:
            match |= Q(archived=True)
        if folders:
            match |= Q(folder__isnull=False)
        if regular:
            match |= Q(pinned=False, archived=False, folder__isnull=True)

        with transaction.atomic():
            chats = Chat.objects.filter(user=request.user).filter(match)
            chat_count = chats.count()
            chats.delete()
            folder_count = 0
            if folders:
                folder_qs = Folder.objects.filter(user=request.user)
                folder_count = folder_qs.count()
                folder_qs.delete()

        return Response({"chats": chat_count, "folders": folder_count})



class MemorySettingView(BaseAIView, APIView):
    """The memory on/off switch (one per student)."""

    def get(self, request):
        setting, _ = MemorySetting.objects.get_or_create(user=request.user)
        return Response({"enabled": setting.enabled})

    def patch(self, request):
        enabled = request.data.get("enabled")
        if not isinstance(enabled, bool):
            return Response({"error": "enabled must be true or false."}, status=status.HTTP_400_BAD_REQUEST)
        setting, _ = MemorySetting.objects.get_or_create(user=request.user)
        setting.enabled = enabled
        setting.save()
        return Response({"enabled": setting.enabled})


class MemoryDeleteMany(BaseAIView, APIView):
    """Body: {"ids": [1, 2]} deletes those notes, {"all": true} deletes every note."""

    def post(self, request):
        notes = UserMemory.objects.filter(user=request.user)
        if request.data.get("all") is not True:
            ids = request.data.get("ids")
            valid = (
                isinstance(ids, list)
                and len(ids) > 0
                and all(isinstance(i, int) and not isinstance(i, bool) for i in ids)
            )
            if not valid:
                return Response({"error": "Choose which notes to delete."}, status=status.HTTP_400_BAD_REQUEST)
            notes = notes.filter(id__in=ids)
        deleted, _ = notes.delete()
        return Response({"deleted": deleted})



class MessageEdit(BaseAIView, APIView):
    """Change one of the student's messages. Everything after it is replaced by a new AI answer."""

    def post(self, request, chat_id, message_id):
        chat = get_object_or_404(Chat, id=chat_id, user=request.user)
        message = get_object_or_404(Message, id=message_id, chat=chat, role="user")
        text = (request.data.get("text") or "").strip()
        if not text and not message.attachments.exists():
            return Response({"error": "Write something first."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            message.text = text
            message.save()
            chat.messages.filter(id__gt=message.id).delete()
            reply_text = progress.run_and_clear(chat, generate_reply)
            if reply_text == BUSY_MESSAGE:
                # the AI failed: undo the edit and the deletion, nothing is lost
                transaction.set_rollback(True)
                return Response({"error": BUSY_MESSAGE}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
            reply = Message.objects.create(chat=chat, role="model", text=reply_text)

        return Response(
            {
                "user_message": MessageSerializer(message).data,
                "reply": MessageSerializer(reply).data,
                "action": getattr(chat, "pending_action", None),
            }
        )


class ChatProgress(BaseAIView, APIView):
    """What the AI is doing right now for this chat: a real step, or null."""

    def get(self, request, chat_id):
        get_object_or_404(Chat, id=chat_id, user=request.user)
        return Response({"step": progress.get_step(chat_id)})
