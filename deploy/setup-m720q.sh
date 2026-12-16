#!/usr/bin/env bash
# m720q(Ubuntu)の初回構築。運用ユーザー(serveradmin)が sudo で実行する:
#   sudo bash ~/setup-m720q.sh
#
# 何をするか(何度実行しても同じ結果になる):
#   1. python3-venv を apt で入れる(venv の作成に必要)
#   2. サービス用のシステムユーザー dopamochi を作る(ログイン不可)
#   3. /srv/dopa-mochi を作り、コードを GitHub(public)から取得
#   4. venv を作って requirements.txt を入れる
#   5. /etc/dopa-mochi/dopa-mochi.env を作る(SECRET_KEY はここで生成。画面には出さない)
#   6. check --deploy と collectstatic
#   7. systemd ユニット dopa-mochi を登録して起動(127.0.0.1:8000 のみで待ち受け、外部ポートは開けない)
# 変更しないもの: ファイアウォール、ほかのサービス、cloudflared(Tunnel は別の手順)
set -euo pipefail

OPERATOR="${SUDO_USER:?sudo から実行してください(例: sudo bash setup-m720q.sh)}"
BASE=/srv/dopa-mochi
APP="$BASE/app"
VENV="$BASE/venv"
ENV_DIR=/etc/dopa-mochi
ENV_FILE="$ENV_DIR/dopa-mochi.env"
REPO="${REPO:-https://github.com/tarutyyy/DOPA-MOCHI.git}"
HOST="${HOST:-dopa-mochi-mock.tarutyyy.boo}"
as_op() { sudo -u "$OPERATOR" -H "$@"; }
throwaway_key() { python3 -c 'import secrets; print(secrets.token_urlsafe(50))'; }

echo "== 1. パッケージ"
apt-get update -qq
apt-get install -y -qq python3-venv git curl >/dev/null

echo "== 2. サービス用ユーザー"
if ! id dopamochi >/dev/null 2>&1; then
  useradd --system --home-dir "$BASE" --no-create-home --shell /usr/sbin/nologin dopamochi
fi

echo "== 3. コード(所有者: $OPERATOR、サービスは読むだけ)"
install -d -o "$OPERATOR" -g dopamochi -m 750 "$BASE"
if [ -d "$APP/.git" ]; then
  as_op git -C "$APP" pull --ff-only
else
  as_op git clone --quiet "$REPO" "$APP"
fi
as_op git -C "$APP" log --oneline -1

echo "== 4. venv"
[ -x "$VENV/bin/python" ] || as_op python3 -m venv "$VENV"
as_op "$VENV/bin/pip" install --quiet --upgrade pip
as_op "$VENV/bin/pip" install --quiet -r "$APP/requirements.txt"

echo "== 5. 環境ファイル"
install -d -o root -g root -m 755 "$ENV_DIR"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  key="$(throwaway_key)"
  sed "s|^DJANGO_SECRET_KEY=.*|DJANGO_SECRET_KEY=${key}|" "$APP/deploy/dopa-mochi.env.example" > "$ENV_FILE"
  unset key
  umask 022
  echo "作成しました: $ENV_FILE(SECRET_KEY は生成済み。表示しません)"
else
  echo "既存のものを使います: $ENV_FILE"
fi
chown root:root "$ENV_FILE"
chmod 600 "$ENV_FILE"

echo "== 6. 設定チェックと静的ファイル"
# collectstatic と check に本物の SECRET_KEY は不要なので、使い捨てのキーで実行する
as_op env DJANGO_DEBUG=0 DJANGO_SECRET_KEY="$(throwaway_key)" DJANGO_ALLOWED_HOSTS="$HOST" \
  bash -c "cd '$APP' && '$VENV/bin/python' manage.py check --deploy && '$VENV/bin/python' manage.py collectstatic --noinput --clear -v0"

echo "== 7. systemd"
install -m 644 "$APP/deploy/dopa-mochi.service" /etc/systemd/system/dopa-mochi.service
systemctl daemon-reload
systemctl enable dopa-mochi >/dev/null 2>&1
systemctl restart dopa-mochi
for _ in $(seq 1 20); do
  curl -fsS -o /dev/null -H "Host: $HOST" http://127.0.0.1:8000/healthz && break
  sleep 0.5
done
systemctl --no-pager --lines=0 status dopa-mochi | head -3
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $HOST" http://127.0.0.1:8000/)
echo "ローカル確認: http://127.0.0.1:8000/ -> $code(200 なら成功)"
