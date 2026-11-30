"""Validate announcement images before local OCR processing."""
from django.conf import settings


class ImageUploadError(Exception):
    """Invalid image upload."""


class ImageTooLarge(ImageUploadError):
    pass


def parse_image_bytes(raw: bytes, filename: str) -> tuple[bytes, str]:
    if len(raw) > settings.ANNOUNCEMENT_IMAGE_MAX_BYTES:
        limit_mb = settings.ANNOUNCEMENT_IMAGE_MAX_BYTES / 1_000_000
        raise ImageTooLarge(f"The image is too large (maximum {limit_mb:g} MB).")
    if not raw:
        raise ImageUploadError("The image file is empty.")

    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension == "png" and raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return raw, "image/png"
    if extension in {"jpg", "jpeg"} and raw.startswith(b"\xff\xd8\xff"):
        return raw, "image/jpeg"
    raise ImageUploadError("Upload a valid .png, .jpg, or .jpeg image.")
