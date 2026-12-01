from io import BytesIO
import math
from pathlib import Path
import warnings

from django.conf import settings
from PIL import Image, UnidentifiedImageError

MAX_PDF_PAGES = 20
MAX_PDF_PAGE_PIXELS = 10_000_000
MAX_PDF_TOTAL_PIXELS = 40_000_000
PDF_RENDER_SCALE = 1.5


class ImageUploadError(ValueError):
    pass


class ImageTooLarge(ImageUploadError):
    pass


class PDFExtractionUnavailable(Exception):
    pass


def parse_image_bytes(data: bytes, filename: str) -> tuple[bytes, str]:
    if len(data) > settings.ANNOUNCEMENT_IMAGE_MAX_BYTES:
        limit_mb = settings.ANNOUNCEMENT_IMAGE_MAX_BYTES / 1_000_000
        raise ImageTooLarge(f"The image is too large (maximum {limit_mb:g} MB).")

    extension_types = {
        ".jpg": ("JPEG", "image/jpeg"),
        ".jpeg": ("JPEG", "image/jpeg"),
        ".png": ("PNG", "image/png"),
    }
    image_type = extension_types.get(Path(filename).suffix.lower())
    if image_type is None:
        raise ImageUploadError("Only PDF, PNG, and JPEG files are accepted.")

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


def parse_pdf_bytes(data: bytes) -> tuple[list[bytes], list[str]]:
    if len(data) > settings.ANNOUNCEMENT_IMAGE_MAX_BYTES:
        limit_mb = settings.ANNOUNCEMENT_IMAGE_MAX_BYTES / 1_000_000
        raise ImageTooLarge(f"The file is too large (maximum {limit_mb:g} MB).")
    try:
        import pymupdf as fitz
    except ImportError as exc:
        raise PDFExtractionUnavailable(
            "PDF extraction is unavailable because the backend PDF dependency is missing. "
            "Install the backend requirements and restart the server."
        ) from exc
    try:
        with fitz.open(stream=data, filetype="pdf") as document:
            if document.needs_pass:
                raise ImageUploadError("Password-protected PDFs are not supported.")
            if not document.page_count:
                raise ImageUploadError("The PDF does not contain any pages.")
            if document.page_count > MAX_PDF_PAGES:
                raise ImageUploadError(f"PDFs may contain at most {MAX_PDF_PAGES} pages.")
            scale = fitz.Matrix(PDF_RENDER_SCALE, PDF_RENDER_SCALE)
            pages = []
            page_text = []
            total_pixels = 0
            for page in document:
                page_pixels = (
                    math.ceil(page.rect.width * PDF_RENDER_SCALE)
                    * math.ceil(page.rect.height * PDF_RENDER_SCALE)
                )
                total_pixels += page_pixels
                if page_pixels > MAX_PDF_PAGE_PIXELS or total_pixels > MAX_PDF_TOTAL_PIXELS:
                    raise ImageUploadError("The PDF pages are too large to process. Resize or split the PDF and retry.")
                pages.append(page.get_pixmap(matrix=scale, alpha=False).tobytes("png"))
                page_text.append(page.get_text("text").strip())
            return pages, page_text
    except ImageUploadError:
        raise
    except (fitz.FileDataError, RuntimeError, TypeError, ValueError) as exc:
        raise ImageUploadError("The uploaded file is not a valid, readable PDF.") from exc


def parse_visual_upload(data: bytes, filename: str) -> tuple[bytes, str, list[bytes], list[str]]:
    extension = Path(filename).suffix.lower()
    if extension == ".pdf":
        pages, page_text = parse_pdf_bytes(data)
        return data, "application/pdf", pages, page_text
    image_bytes, mime_type = parse_image_bytes(data, filename)
    return image_bytes, mime_type, [image_bytes], []
