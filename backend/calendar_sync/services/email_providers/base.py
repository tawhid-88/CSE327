"""
The email-provider interface. The calendar code only depends on THIS, never on a specific
mail service, so Gmail / university mail can be added later without touching the rest.
"""
from abc import ABC, abstractmethod

from ..types import AnnouncementInput


class ProviderNotConfigured(Exception):
    pass


class EmailProvider(ABC):
    name: str = "base"
    is_live: bool = False  # True only for providers that really read a real mailbox

    @abstractmethod
    def is_available(self) -> bool: ...

    @abstractmethod
    def fetch_messages(self, user) -> list[AnnouncementInput]:
        """Return announcements for `user`. Must set source_type/external_message_id."""
