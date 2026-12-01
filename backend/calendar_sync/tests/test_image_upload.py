from io import BytesIO

import pytest
from django.test import override_settings
from PIL import Image

import pymupdf as fitz

from calendar_sync.services.image_upload import (
    MAX_PDF_PAGES,
    ImageTooLarge,
    ImageUploadError,
    parse_image_bytes,
    parse_pdf_bytes,
    parse_visual_upload,
)


def image_bytes(image_format):
    output = BytesIO()
    Image.new("RGB", (2, 2), "white").save(output, format=image_format)
    return output.getvalue()


def pdf_bytes(page_count=1):
    document = fitz.open()
    for _ in range(page_count):
        document.new_page()
    data = document.tobytes()
    document.close()
    return data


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
    with pytest.raises(ImageUploadError, match="Only PDF, PNG, and JPEG"):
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


def test_renders_every_pdf_page_for_extraction():
    original = pdf_bytes(page_count=2)
    uploaded_bytes, mime_type, pages, page_text = parse_visual_upload(original, "schedule.pdf")

    assert uploaded_bytes == original
    assert mime_type == "application/pdf"
    assert len(pages) == 2
    assert page_text == ["", ""]
    assert all(Image.open(BytesIO(page)).format == "PNG" for page in pages)


def test_rejects_invalid_pdf():
    with pytest.raises(ImageUploadError, match="valid, readable PDF"):
        parse_pdf_bytes(b"not a pdf")


def test_rejects_pdfs_over_page_limit():
    with pytest.raises(ImageUploadError, match=f"at most {MAX_PDF_PAGES} pages"):
        parse_pdf_bytes(pdf_bytes(page_count=MAX_PDF_PAGES + 1))


def test_rejects_pdfs_with_oversized_pages():
    document = fitz.open()
    document.new_page(width=10_000, height=10_000)
    data = document.tobytes()
    document.close()

    with pytest.raises(ImageUploadError, match="pages are too large"):
        parse_pdf_bytes(data)


@override_settings(ANNOUNCEMENT_IMAGE_MAX_BYTES=4)
def test_rejects_oversized_pdf():
    with pytest.raises(ImageTooLarge, match="too large"):
        parse_pdf_bytes(pdf_bytes())
