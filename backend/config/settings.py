from pathlib import Path
import os
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / '.env')

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY', 'django-insecure-demo-key-change-later')

DEBUG = os.getenv('DEBUG', 'True') == 'True'

ALLOWED_HOSTS = []

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'accounts',
    'ai_guidance',
    'calendar_sync',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

AUTH_USER_MODEL = 'accounts.User'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': ['accounts.authentication.SessionAuthNoCsrf'],
    'DEFAULT_PERMISSION_CLASSES': ['accounts.permissions.IsAuthenticatedAndPasswordSet'],
    'DEFAULT_THROTTLE_RATES': {'ai_extraction': os.getenv('AI_RATE_LIMIT', '30/hour')},
}

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR.parent / 'frontend' / 'dist'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Dhaka'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATICFILES_DIRS = [BASE_DIR.parent / 'frontend' / 'dist']
# Google sign-in for signup (set GOOGLE_CLIENT_ID empty to switch Google signup off)
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '')
# Only emails ending in this domain may sign up.
# Empty value in .env = any verified Google email (for testing only).
SIGNUP_EMAIL_DOMAIN = os.getenv('SIGNUP_EMAIL_DOMAIN', 'northsouth.edu').strip().lower()

# Lets Google's sign-in popup send its result back to our page
SECURE_CROSS_ORIGIN_OPENER_POLICY = 'same-origin-allow-popups'
# ---------------- Calendar module ----------------
CALENDAR_TIME_ZONE = os.getenv('CALENDAR_TIME_ZONE', 'Asia/Dhaka')
CALENDAR_DEMO_MODE = os.getenv('CALENDAR_DEMO_MODE', 'False').strip().lower() in ('1', 'true', 'yes', 'on')
EML_MAX_BYTES = int(os.getenv('EML_MAX_BYTES', '1000000'))
ANNOUNCEMENT_IMAGE_MAX_BYTES = int(os.getenv('ANNOUNCEMENT_IMAGE_MAX_BYTES', '10000000'))
ANNOUNCEMENT_MAX_CHARS = 20_000
GEMINI_API_KEY = os.getenv('GEMINI_API_KEY', '')
GEMINI_MODEL = os.getenv('GEMINI_MODEL', '')
GEMINI_TIMEOUT_SECONDS = int(os.getenv('GEMINI_TIMEOUT_SECONDS', '30'))
REVIEW_CONFIDENCE_THRESHOLD = 0.6

GOOGLE_OAUTH_CLIENT_ID = os.getenv('GOOGLE_OAUTH_CLIENT_ID', '')
GOOGLE_OAUTH_CLIENT_SECRET = os.getenv('GOOGLE_OAUTH_CLIENT_SECRET', '')
GOOGLE_OAUTH_REDIRECT_URI = os.getenv(
    'GOOGLE_OAUTH_REDIRECT_URI', 'http://localhost:8000/api/calendar/gmail/callback/'
)
GOOGLE_TOKEN_ENCRYPTION_KEY = os.getenv('GOOGLE_TOKEN_ENCRYPTION_KEY', '')

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'loggers': {'calendar_sync': {'handlers': ['console'], 'level': 'INFO'}},
}
