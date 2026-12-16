#!/usr/bin/env bash
# 本番相当(DEBUG=False + collectstatic + daphne(ASGI) + WhiteNoise)でローカル起動する。
# 使い方: nix develop --command scripts/run-local-prod.sh [port]
set -euo pipefail
cd "$(dirname "$0")/.."
port="${1:-8000}"
export DJANGO_DEBUG=0
# ローカル検証用の使い捨てキー(起動ごとに生成。保存もコミットもしない)
export DJANGO_SECRET_KEY="${DJANGO_SECRET_KEY:-$(python -c 'import secrets; print(secrets.token_urlsafe(50))')}"
export DJANGO_ALLOWED_HOSTS="${DJANGO_ALLOWED_HOSTS:-localhost,127.0.0.1,[::1]}"
python manage.py check --deploy
python manage.py collectstatic --noinput --clear -v0
# 部屋はプロセス内メモリなので 1 プロセスで動かす
exec daphne --bind 127.0.0.1 --port "${port}" --access-log - config.asgi:application
