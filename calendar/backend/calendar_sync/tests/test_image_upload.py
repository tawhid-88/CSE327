from io import BytesIO

import pytest
from django.test import override_settings
from PIL import Image

from calendar_sync.services.image_upload import ImageTooLarge, ImageUploadError, parse_image_bytes


def image_bytes(image_format):
    output = BytesIO()
    Image.new("RGB", (2, 2), "white").save(output, format=image_format)
    return output.getvalue()


@pytest.mark.parametrize(
    ("filename", "image_format", "mime_type"),
    [
        ("poster.png", "PNG", "image/png"),
        ("poster.jpg", "JPEG", "image/jpeg"),
        ("poster.jpeg", "JPEG", "image/jpeg"),
    ],
)
def test_accepts_supported_images_and_reports_mime_type(filename, image_format, mime_type):
    data, result_mime_type = parse_image_bytes(image_bytes(image_format), filename)

    assert data == image_bytes(image_format)
    assert result_mime_type == mime_type


def test_rejects_unsupported_extensions():
    with pytest.raises(ImageUploadError, match="Only PNG and JPEG"):
        parse_image_bytes(image_bytes("PNG"), "poster.gif")


def test_rejects_content_that_does_not_match_extension():
    with pytest.raises(ImageUploadError, match="does not match"):
        parse_image_bytes(image_bytes("PNG"), "poster.jpg")


def test_rejects_invalid_image_data():
    with pytest.raises(ImageUploadError, match="not a valid"):
        parse_image_bytes(b"not an image", "poster.png")


@override_settings(ANNOUNCEMENT_IMAGE_MAX_BYTES=4)
def test_rejects_oversized_images():
    with pytest.raises(ImageTooLarge, match="too large"):
        parse_image_bytes(image_bytes("PNG"), "poster.png")
