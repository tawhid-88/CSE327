"""
Gmail provider: NOT IMPLEMENTED in this build (honest placeholder for the interface).

What a real implementation needs (see README, "Gmail OAuth"):
  - A Google Cloud OAuth client, consent screen, and the minimum scope
    https://www.googleapis.com/auth/gmail.readonly
  - A per-user token table (encrypted refresh token), an OAuth callback view, token
    refresh + revocation handling, and a "Disconnect mailbox" endpoint.
  - fetch_messages() would list recent messages, build AnnouncementInput objects with
    source_type="gmail", external_message_id=<Gmail message id> and original_link set
    server-side. Everything after that (extract, dedupe, save) already works unchanged.
"""
from ..types import AnnouncementInput
from .base import EmailProvider, ProviderNotConfigured


class GmailProvider(EmailProvider):
    name = "gmail"
    is_live = False

    def is_available(self) -> bool:
        return False

    def fetch_messages(self, user) -> list[AnnouncementInput]:
        raise ProviderNotConfigured("Gmail sync is not implemented in this build.")
