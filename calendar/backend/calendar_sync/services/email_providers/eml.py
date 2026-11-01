"""
Safe .eml (email file) parsing.

Safe means: strict size/type checks, standard-library parser only, no attachments opened,
HTML turned into plain text WITHOUT running scripts or fetching anything, and the result
length-limited.
"""
from datetime import timezone as dt_timezone
import re
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import parseaddr, parsedate_to_datetime
from html.parser import HTMLParser

from django.conf import settings
from django.utils import timezone

from ..types import AnnouncementInput


class EmlError(Exception):
    """Invalid upload (wrong type, not an email, empty)."""


class EmlTooLarge(EmlError):
    pass


_BLOCK_TAGS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol"}


class _HtmlToText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head", "title"):
            self._skip += 1
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head", "title") and self._skip:
            self._skip -= 1
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    parser = _HtmlToText()
    parser.feed(html)
    parser.close()
    return re.sub(r"\n\s*\n+", "\n\n", "".join(parser.parts)).strip()


def _clean_header(value: str, limit: int) -> str:
    return "".join(ch for ch in str(value or "") if ch >= " ").strip()[:limit]


def parse_eml_bytes(raw: bytes) -> AnnouncementInput:
    if len(raw) > settings.EML_MAX_BYTES:
        raise EmlTooLarge(f"The file is too large (maximum {settings.EML_MAX_BYTES // 1000} KB).")
    if not raw.strip():
        raise EmlError("The file is empty.")

    try:
        message: EmailMessage = BytesParser(policy=policy.default).parsebytes(raw)
    except Exception as exc:  # the parser is lenient, but never let it crash the request
        raise EmlError("Could not read this file as an email.") from exc

    if not (message["From"] or message["Subject"]):
        raise EmlError("This does not look like an email (no From or Subject header).")

    body_part = message.get_body(preferencelist=("plain", "html"))
    body = ""
    if body_part is not None:
        try:
            content = body_part.get_content()
        except Exception as exc:
            raise EmlError("Could not decode the email body.") from exc
        body = html_to_text(content) if body_part.get_content_type() == "text/html" else str(content)
    body = body.strip()
    if not body:
        raise EmlError("The email has no readable text body.")

    name, address = parseaddr(str(message["From"] or ""))
    received_at = None
    if message["Date"]:
        try:
            received_at = parsedate_to_datetime(str(message["Date"]))
            if received_at.tzinfo is None:
                received_at = timezone.make_aware(received_at, dt_timezone.utc)
        except (TypeError, ValueError):
            received_at = None  # unknown is better than a wrong guess

    return AnnouncementInput(
        body=body[: settings.ANNOUNCEMENT_MAX_CHARS],
        subject=_clean_header(message["Subject"], 255),
        sender_name=_clean_header(name, 255),
        sender_email=_clean_header(address, 254),
        received_at=received_at,
        source_type="eml_upload",
        external_message_id=_clean_header(message["Message-ID"], 255) or None,
    )
