#!/usr/bin/env bash
# m720q 用: 環境ファイルを読み込み、実行ユーザー(dopamochi)で manage.py を実行する。
# 使い方: sudo /srv/dopa-mochi/app/deploy/manage.sh collectstatic --noinput --clear
set -euo pipefail
APP_DIR="${APP_DIR:-/srv/dopa-mochi/app}"
VENV="${VENV:-/srv/dopa-mochi/venv}"
ENV_FILE="${ENV_FILE:-/etc/dopa-mochi/dopa-mochi.env}"
RUN_AS="${RUN_AS:-dopamochi}"

if [[ $EUID -ne 0 ]]; then
  echo "root で実行してください(環境ファイルは root のみ読めるため)" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
cd "$APP_DIR"
# runuser は -l を付けなければ環境変数を引き継ぐ
exec runuser -u "$RUN_AS" -- "$VENV/bin/python" manage.py "$@"
