from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _fernet():
    key = settings.GOOGLE_TOKEN_ENCRYPTION_KEY

    if not key:
        raise ImproperlyConfigured(
            "GOOGLE_TOKEN_ENCRYPTION_KEY must be configured before using Gmail."
        )

    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, TypeError, UnicodeEncodeError) as exc:
        raise ImproperlyConfigured(
            "GOOGLE_TOKEN_ENCRYPTION_KEY is invalid. Generate a Fernet key."
        ) from exc


def encrypt_refresh_token(token: str) -> str:
    if not token:
        raise ValueError("Cannot encrypt an empty refresh token.")

    return _fernet().encrypt(token.encode("utf-8")).decode("ascii")


def decrypt_refresh_token(encrypted_token: str) -> str:
    try:
        return _fernet().decrypt(encrypted_token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, TypeError, UnicodeEncodeError) as exc:
        raise ValueError(
            "Could not decrypt the Gmail refresh token. Check the encryption key."
        ) from exc
    