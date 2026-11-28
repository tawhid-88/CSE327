import io

from django.http import HttpResponse
from django.utils import timezone
from PIL import Image, UnidentifiedImageError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .permissions import IsAuthenticatedAndPasswordSet

PICTURE_MAX_UPLOAD_BYTES = 2 * 1024 * 1024
PICTURE_MAX_PIXELS = 25_000_000
PICTURE_SIZE = 256
PICTURE_FORMATS = ("JPEG", "PNG", "WEBP")


def profilePictureMake(uploaded):
    """Return a 256 px square JPEG (bytes) made from the uploaded file, or raise ValueError with a message."""
    if uploaded.size > PICTURE_MAX_UPLOAD_BYTES:
        raise ValueError("The picture is too big. Use one under 2 MB.")
    try:
        image = Image.open(uploaded)
        if image.format not in PICTURE_FORMATS:
            raise ValueError("Use a JPEG, PNG or WEBP picture.")
        if image.width * image.height > PICTURE_MAX_PIXELS:
            raise ValueError("The picture is too big. Use a smaller one.")
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ValueError("That file is not a picture we can read.")

    image = image.convert("RGB")
    side = min(image.width, image.height)
    left = (image.width - side) // 2
    top = (image.height - side) // 2
    image = image.crop((left, top, left + side, top + side))
    image = image.resize((PICTURE_SIZE, PICTURE_SIZE), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=85)  # a fresh JPEG has no hidden data (location, camera)
    return out.getvalue()


class ProfilePictureView(APIView):
    """POST uploads the picture, DELETE removes it (the Google photo shows again)."""
    permission_classes = [IsAuthenticatedAndPasswordSet]
    parser_classes = [MultiPartParser]

    def post(self, request):
        uploaded = request.FILES.get("picture")
        if uploaded is None:
            return Response({"error": "Choose a picture first."}, status=400)
        try:
            data = profilePictureMake(uploaded)
        except ValueError as err:
            return Response({"error": str(err)}, status=400)
        request.user.picture_data = data
        request.user.picture_updated = timezone.now()
        request.user.save(update_fields=["picture_data", "picture_updated"])
        return Response({"picture_updated": request.user.picture_updated})

    def delete(self, request):
        request.user.picture_data = b""
        request.user.picture_updated = None
        request.user.save(update_fields=["picture_data", "picture_updated"])
        return Response({"removed": True})


class ProfilePictureShowView(APIView):
    """GET /api/accounts/picture/<id>/ : the uploaded picture of one user (logged-in users only)."""
    permission_classes = [IsAuthenticatedAndPasswordSet]

    def get(self, request, pk):
        data = User.objects.filter(pk=pk).values_list("picture_data", flat=True).first()
        if not data:
            return HttpResponse(status=404)
        response = HttpResponse(bytes(data), content_type="image/jpeg")
        response["Cache-Control"] = "private, max-age=31536000"  # the address gets a version stamp, so a new picture is fetched
        return response
    
def profilePictureAddress(user):
    """What the app shows as the user's picture: our own uploaded picture if there is one, else the Google link."""
    if user.picture_data and user.picture_updated:
        return f"/api/accounts/picture/{user.pk}/?v={int(user.picture_updated.timestamp())}"
    return user.picture
