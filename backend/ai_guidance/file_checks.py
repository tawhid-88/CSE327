"""Checks the files a student attaches to a chat message. The server never trusts the browser."""

MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB per file
MAX_FILES_PER_MESSAGE = 4

SUPPORTED_TEXT = "PDF, text (.txt), PNG, JPEG, WebP or HEIC"


def sniff_mime_type(data):
    """Find the real type from the first bytes of the file. None means not supported."""
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand in (b"heic", b"heix", b"hevc", b"hevx"):
            return "image/heic"
        if brand in (b"mif1", b"msf1", b"heim", b"heis"):
            return "image/heif"
    if b"\x00" not in data:
        try:
            data.decode("utf-8-sig")
            return "text/plain"
        except UnicodeDecodeError:
            pass
    return None


def check_chat_files(uploads):
    """Returns (files, error). files is a list of (upload, data, real_mime_type)."""
    if len(uploads) > MAX_FILES_PER_MESSAGE:
        return None, f"You can attach at most {MAX_FILES_PER_MESSAGE} files to one message."

    checked = []
    for upload in uploads:
        if upload.size == 0:
            return None, f'"{upload.name}" is empty.'
        if upload.size > MAX_FILE_BYTES:
            return None, f'"{upload.name}" is too large (maximum {MAX_FILE_BYTES // (1024 * 1024)} MB per file).'
        data = upload.read()
        mime_type = sniff_mime_type(data)
        if mime_type is None:
            return None, f'"{upload.name}" is not a supported file. Use {SUPPORTED_TEXT}.'
        checked.append((upload, data, mime_type))
    return checked, None