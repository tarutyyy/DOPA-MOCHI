#!/usr/bin/env bash
# m720q での更新。運用ユーザー(serveradmin)で実行する(最後の再起動だけ sudo のパスワードを聞かれる):
#   bash /srv/dopa-mochi/app/deploy/update-m720q.sh
set -euo pipefail
BASE=/srv/dopa-mochi
APP="$BASE/app"
VENV="$BASE/venv"
HOST="${HOST:-dopa-mochi-mock.tarutyyy.boo}"

git -C "$APP" fetch --quiet origin
echo "入る変更:"
git -C "$APP" log --oneline HEAD..origin/main || true
git -C "$APP" pull --ff-only
"$VENV/bin/pip" install --quiet -r "$APP/requirements.txt"
cd "$APP"
DJANGO_DEBUG=0 DJANGO_SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(50))')" DJANGO_ALLOWED_HOSTS="$HOST" \
  "$VENV/bin/python" manage.py collectstatic --noinput --clear -v0
sudo systemctl restart dopa-mochi
sleep 1
echo "確認: $(curl -s -o /dev/null -w '%{http_code}' -H "Host: $HOST" http://127.0.0.1:8000/healthz)(200 なら成功)"
