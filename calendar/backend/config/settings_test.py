"""Settings used by pytest: in-memory database, no real AI, fast hashing."""
import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret")

from .settings import *  # noqa: E402,F401,F403

DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
GEMINI_API_KEY = ""
GEMINI_MODEL = ""
CALENDAR_DEMO_MODE = True
EML_MAX_BYTES = 50_000  # small so tests can exercise "too large" cheaply
ANNOUNCEMENT_IMAGE_MAX_BYTES = 100_000
REST_FRAMEWORK = {**REST_FRAMEWORK, "DEFAULT_THROTTLE_RATES": {"ai_extraction": "1000/hour"}}  # noqa: F405
MIDDLEWARE = [
    item for item in MIDDLEWARE if item != "whitenoise.middleware.WhiteNoiseMiddleware"
]  # noqa: F405
