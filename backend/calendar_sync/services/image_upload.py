from io import BytesIO
from pathlib import Path
import warnings

from django.conf import settings
from PIL import Image, UnidentifiedImageError


class ImageUploadError(ValueError):
    pass


class ImageTooLarge(ImageUploadError):
    pass


def parse_image_bytes(data: bytes, filename: str) -> tuple[bytes, str]:
    if len(data) > settings.ANNOUNCEMENT_IMAGE_MAX_BYTES:
        limit_kb = settings.ANNOUNCEMENT_IMAGE_MAX_BYTES // 1000
        raise ImageTooLarge(f"The image is too large (maximum {limit_kb} KB).")

    extension_types = {
        ".jpg": ("JPEG", "image/jpeg"),
        ".jpeg": ("JPEG", "image/jpeg"),
        ".png": ("PNG", "image/png"),
    }
    image_type = extension_types.get(Path(filename).suffix.lower())
    if image_type is None:
        raise ImageUploadError("Only PNG and JPEG images are accepted.")

    expected_format, mime_type = image_type
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(BytesIO(data))
            actual_format = image.format
            image.verify()
    except (Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, UnidentifiedImageError, ValueError) as exc:
        raise ImageUploadError("The uploaded file is not a valid PNG or JPEG image.") from exc

    if actual_format != expected_format:
        raise ImageUploadError("The image content does not match its file extension.")

    return data, mime_type
