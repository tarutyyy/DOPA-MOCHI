"""DOPA-MOCHI mock settings.

Django はゲームのシェル HTML と静的ファイルの配信と、オンライン協力の中継(WebSocket)だけを行う。
DB・認証・REST API は使わない。
秘匿値と環境差分はすべて環境変数から読む(本番では m720q 上の環境ファイル)。
"""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(int(default))).lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [v.strip() for v in os.environ.get(name, default).split(",") if v.strip()]


DEBUG = env_bool("DJANGO_DEBUG", False)

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-only-insecure-key-do-not-use-in-production"
    else:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is off.")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", "")

INSTALLED_APPS = [
    "daphne",  # runserver を ASGI(WebSocket 対応)で動かす
    "django.contrib.staticfiles",
    "channels",
    "game",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "game.middleware.NoIndexMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]

WSGI_APPLICATION = "config.wsgi.application"
# オンライン協力の WebSocket のため ASGI で動かす。部屋はプロセス内メモリ(channel layer は使わない)
ASGI_APPLICATION = "config.asgi.application"

# DB は使わない(models なし)。
DATABASES = {}

LANGUAGE_CODE = "ja"
TIME_ZONE = "Asia/Tokyo"
USE_I18N = False
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "staticfiles": {
        # ファイル名にハッシュを付けて長期キャッシュ可能にする(ES Modules の import も書き換えられる)
        "BACKEND": "game.storage.GameStaticStorage",
    },
}

# Cloudflare Tunnel の背後で動くため、プロキシからの HTTPS 判定を信頼する。
# gunicorn は 127.0.0.1 のみで待ち受けるので、このヘッダーを付けられるのは cloudflared だけ。
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    # HTTPS へのリダイレクトと HSTS は Cloudflare 側で行う(ローカル検証で http が使えなくなるのを避ける)
    SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", False)
    SECURE_HSTS_SECONDS = int(os.environ.get("DJANGO_SECURE_HSTS_SECONDS", "0"))

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "WARNING"},
}

# HTTPS へのリダイレクトと HSTS は Cloudflare(エッジ)で行うため、Django 側の警告は抑止する。
# Django で行いたい場合は環境変数 DJANGO_SECURE_SSL_REDIRECT / DJANGO_SECURE_HSTS_SECONDS を設定する。
SILENCED_SYSTEM_CHECKS = ["security.W004", "security.W008"]
