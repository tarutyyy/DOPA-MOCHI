"""ASGI エントリーポイント。HTTP は通常の Django、WebSocket(/ws/play/)は Channels で受ける。

部屋はプロセス内メモリで管理するので、daphne を 1 プロセスで動かすこと(docs/DEPLOY.md)。
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402  (Django の初期化後に読む)
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402

from game.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        # Origin が ALLOWED_HOSTS に含まれない接続は拒否する(他サイトからの WebSocket 乗っ取り対策)
        "websocket": AllowedHostsOriginValidator(URLRouter(websocket_urlpatterns)),
    }
)
