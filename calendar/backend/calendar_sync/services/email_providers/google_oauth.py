
import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from google_auth_oauthlib.flow import Flow

from ...models import GmailOAuthState

GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"


def _client_config():
    client_id = settings.GOOGLE_OAUTH_CLIENT_ID
    client_secret = settings.GOOGLE_OAUTH_CLIENT_SECRET

    if not client_id or not client_secret:
        raise ValueError("Google OAuth client credentials are not configured.")

    return {
        "web": {
            "client_id": client_id,
            "client_secret": client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [settings.GOOGLE_OAUTH_REDIRECT_URI],
        }
    }


def create_authorization(user):
    raw_state = secrets.token_urlsafe(32)
    state_hash = hashlib.sha256(raw_state.encode()).hexdigest()

    GmailOAuthState.objects.create(
        user=user,
        state_hash=state_hash,
        expires_at=timezone.now() + timedelta(minutes=10),
    )

    flow = Flow.from_client_config(
        _client_config(),
        scopes=[GMAIL_READONLY_SCOPE],
        redirect_uri=settings.GOOGLE_OAUTH_REDIRECT_URI,
        state=raw_state,
    )
    url, _ = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
    )
    return url


def exchange_callback(code, raw_state):
    state_hash = hashlib.sha256(raw_state.encode()).hexdigest()

    with transaction.atomic():
        oauth_state = (
            GmailOAuthState.objects.select_for_update()
            .filter(
                state_hash=state_hash,
                used_at__isnull=True,
                expires_at__gt=timezone.now(),
            )
            .first()
        )

        if oauth_state is None:
            raise ValueError("OAuth state is invalid, expired, or already used.")

        oauth_state.used_at = timezone.now()
        oauth_state.save(update_fields=["used_at"])

        user = oauth_state.user

    flow = Flow.from_client_config(
        _client_config(),
        scopes=[GMAIL_READONLY_SCOPE],
        redirect_uri=settings.GOOGLE_OAUTH_REDIRECT_URI,
        state=raw_state,
    )
    flow.fetch_token(code=code)

    credentials = flow.credentials
    if not credentials.refresh_token:
        raise ValueError(
            "Google did not return a refresh token. Please reconnect and grant consent."
        )

    granted_scopes = list(credentials.scopes or [GMAIL_READONLY_SCOPE])
    if GMAIL_READONLY_SCOPE not in granted_scopes:
        raise ValueError("Required Gmail read-only permission was not granted.")

    return user, credentials.refresh_token, granted_scopes
