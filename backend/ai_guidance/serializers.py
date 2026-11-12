from rest_framework import serializers

from .models import Chat, Folder, Message, UserMemory


class AttachmentInfoSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    filename = serializers.CharField()
    mime_type = serializers.CharField()


class FolderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Folder
        fields = ["id", "name", "created"]
        read_only_fields = ["id", "created"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Folder name cannot be empty.")
        return value


class ChatSerializer(serializers.ModelSerializer):
    class Meta:
        model = Chat
        fields = ["id", "title", "created", "memory_off", "pinned", "archived", "folder"]
        read_only_fields = ["id", "created"]

    def validate_folder(self, folder):
        # a chat may only go into one of the student's OWN folders
        request = self.context.get("request")
        if folder is not None and request is not None and folder.user_id != request.user.id:
            raise serializers.ValidationError("Folder not found.")
        return folder


class MessageSerializer(serializers.ModelSerializer):
    attachments = AttachmentInfoSerializer(many=True, read_only=True)

    class Meta:
        model = Message
        fields = ["id", "role", "text", "created", "attachments"]


class UserMemorySerializer(serializers.ModelSerializer):
    class Meta:
        model = UserMemory
        fields = ["id", "note", "created"]