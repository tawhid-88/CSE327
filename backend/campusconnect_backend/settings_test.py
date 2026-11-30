"""Fast settings for the calendar test suite."""

import os

os.environ.setdefault("DJANGO_DEBUG", "true")
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret")

from .settings import *  # noqa: F401,F403

DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CALENDAR_DEMO_MODE = True
EML_MAX_BYTES = 50_000
ANNOUNCEMENT_IMAGE_MAX_BYTES = 100_000
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_RATES": {"ai_extraction": "1000/hour"},
}
