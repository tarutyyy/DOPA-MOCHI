# デプロイ手順(m720q / Ubuntu Server + Cloudflare Tunnel)

公開 URL: `https://dopa-mochi.tarutyyy.boo`

```
ブラウザ ──HTTPS / WSS──▶ Cloudflare ──Tunnel──▶ cloudflared(m720q)──HTTP / WS──▶ daphne 127.0.0.1:8000
                                                                                    ├ WhiteNoise が /static/ を配信
                                                                                    └ /ws/play/ でオンライン協力を中継
```

- サーバーの受信ポートは開けない(cloudflared が外向きに接続する)。nginx は使わない。
- daphne(ASGI サーバー)は `127.0.0.1:8000` だけで待ち受ける。オンライン協力の部屋はプロセス内メモリなので **1 プロセスだけ** で動かす。
- WebSocket(`/ws/play/`)は Cloudflare Tunnel をそのまま通る(追加設定は不要)。接続元の Origin は `ALLOWED_HOSTS` で検証される。
- サービスを再起動すると、遊んでいる途中のオンライン対戦は切れる(各端末では CPU が代わりに続ける)。
- m720q では Nix を使わず、Ubuntu の `python3` + venv + `requirements.txt` で動かす。
- 秘匿値(`DJANGO_SECRET_KEY`、Tunnel の認証情報・トークン)はサーバー上にだけ置き、リポジトリにコミットしない。

> **注意**: この手順の実行(SSH 接続、サーバー設定の変更、Cloudflare 側の設定)は、作業者が実行前にコマンドと影響範囲を提示し、所有者の承認を得てから行う。

## 前提とする配置

| 項目 | 値 |
|---|---|
| 実行ユーザー | `dopamochi`(ログイン不可のシステムユーザー) |
| アプリ | `/srv/dopa-mochi/app`(GitHub から clone) |
| venv | `/srv/dopa-mochi/venv` |
| 環境ファイル | `/etc/dopa-mochi/dopa-mochi.env`(root:root、600) |
| systemd ユニット | `/etc/systemd/system/dopa-mochi.service`(`deploy/dopa-mochi.service`) |

ユーザー名やパスを変える場合は、`deploy/dopa-mochi.service` も合わせて変える。

## 1. 初回構築

```bash
# パッケージ(Ubuntu 24.04 なら python3 は 3.12。Django 5.2 は 3.10 以上で動く)
sudo apt update
sudo apt install -y python3 python3-venv git

# 実行ユーザーと配置先
sudo useradd --system --home /srv/dopa-mochi --shell /usr/sbin/nologin dopamochi
sudo mkdir -p /srv/dopa-mochi
sudo chown dopamochi:dopamochi /srv/dopa-mochi

# コード取得(リポジトリが private の場合は deploy key などを別途用意する)
sudo -u dopamochi git clone https://github.com/tarutyyy/DOPA-MOCHI.git /srv/dopa-mochi/app

# venv と依存
sudo -u dopamochi python3 -m venv /srv/dopa-mochi/venv
sudo -u dopamochi /srv/dopa-mochi/venv/bin/pip install -r /srv/dopa-mochi/app/requirements.txt
```

### 環境ファイル(秘匿値)

```bash
sudo install -d -m 755 /etc/dopa-mochi
sudo install -m 600 /srv/dopa-mochi/app/deploy/dopa-mochi.env.example /etc/dopa-mochi/dopa-mochi.env
# SECRET_KEY を生成して書き込む(画面やログに残さない)
key=$(python3 -c "import secrets; print(secrets.token_urlsafe(50))")
sudo sed -i "s|^DJANGO_SECRET_KEY=.*|DJANGO_SECRET_KEY=${key}|" /etc/dopa-mochi/dopa-mochi.env
unset key
sudo ls -l /etc/dopa-mochi/dopa-mochi.env   # -rw------- root root であること
```

### 静的ファイルと設定チェック

`deploy/manage.sh` は環境ファイルを読み込み、`dopamochi` ユーザーで `manage.py` を実行する補助スクリプト。

```bash
sudo /srv/dopa-mochi/app/deploy/manage.sh check --deploy
sudo /srv/dopa-mochi/app/deploy/manage.sh collectstatic --noinput --clear
```

### daphne を systemd で常駐

```bash
sudo cp /srv/dopa-mochi/app/deploy/dopa-mochi.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dopa-mochi
systemctl status dopa-mochi --no-pager
curl -sI http://127.0.0.1:8000/healthz -H 'Host: dopa-mochi.tarutyyy.boo'   # 200 が返ること
```

## 2. Cloudflare Tunnel

既存の Tunnel があるかどうかで手順が分かれる(未確認事項。`docs/QUESTIONS.md` 参照)。

### A. ダッシュボード管理の Tunnel(トークン方式)を使う場合

1. Cloudflare Zero Trust → Networks → Tunnels で Tunnel を作成(既存があればそれを選ぶ)。
2. 新規の場合、表示される `cloudflared service install <TOKEN>` を m720q で実行する
   (トークンは画面からコピーして直接貼る。ファイル・履歴・チャットに残さない。`HISTCONTROL=ignorespace` で先頭に空白を入れるなど)。
   これで `cloudflared.service` が systemd に登録される。
3. Public Hostname を追加: `dopa-mochi.tarutyyy.boo` → `HTTP` `127.0.0.1:8000`。

### B. ローカル管理の Tunnel(config.yml 方式)を使う場合

```bash
cloudflared tunnel login                          # ブラウザで認証(cert.pem が作られる)
cloudflared tunnel create dopa-mochi              # 新規。既存なら不要
cloudflared tunnel route dns dopa-mochi dopa-mochi.tarutyyy.boo
sudo cp /srv/dopa-mochi/app/deploy/cloudflared-config.example.yml /etc/cloudflared/config.yml
sudoedit /etc/cloudflared/config.yml              # <TUNNEL_UUID> を置き換える
sudo cloudflared service install
sudo systemctl enable --now cloudflared
```

既存の Tunnel にルートを足す場合は、既存の `config.yml` の `ingress` に hostname の 2 行を追加し、
`sudo systemctl restart cloudflared` する(他のサービスへのルートが一瞬切れる点に注意)。

### 確認

```bash
# WebSocket が通るか(101 Switching Protocols が返ればよい)
curl -s -o /dev/null -w '%{http_code}\n' -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  -H 'Origin: https://dopa-mochi.tarutyyy.boo' https://dopa-mochi.tarutyyy.boo/ws/play/
curl -sI https://dopa-mochi.tarutyyy.boo/ | head -5          # 200、X-Robots-Tag: noindex
curl -s https://dopa-mochi.tarutyyy.boo/robots.txt          # Disallow: /
```

HTTPS へのリダイレクトと HSTS は Cloudflare 側(SSL/TLS → Edge Certificates の「Always Use HTTPS」)で行う。
Django 側で行いたい場合は環境ファイルに `DJANGO_SECURE_SSL_REDIRECT=1`、`DJANGO_SECURE_HSTS_SECONDS=3600` などを追加する。

## 3. Cloudflare Access(学内限定にする場合・任意)

公開ドメインのままでも、ダミーデータのみ・個人情報なし・`noindex` なので致命的な問題はないが、
授業関係者だけに見せたい場合は Access でメール認証をかけるのを推奨する。適用するかどうかは所有者が判断する。

1. Zero Trust → Access → Applications → Add an application → **Self-hosted**
2. Application domain: `dopa-mochi.tarutyyy.boo`
3. Policy: Action **Allow**、Include → **Emails ending in** `@<学内ドメイン>`(例。実際のドメインは所有者が決める)
4. Authentication: **One-time PIN**(メールに届くコードでログイン)
5. Session duration は 24 時間程度

適用後、未ログインのブラウザで開くと Cloudflare のログイン画面が出ることを確認する。
`/healthz` を外部監視に使う場合は、その path だけ Bypass ポリシーを作る。
Access を適用しても、ログイン後は同じ Cookie で WebSocket(`/ws/play/`)も通る(2 人ともログインが必要)。

## 4. 更新

```bash
cd /srv/dopa-mochi/app
sudo -u dopamochi git fetch origin
sudo -u dopamochi git log --oneline HEAD..origin/main     # 何が入るか確認
sudo -u dopamochi git pull --ff-only
sudo -u dopamochi /srv/dopa-mochi/venv/bin/pip install -r requirements.txt   # requirements が変わったときだけ
sudo ./deploy/manage.sh collectstatic --noinput --clear
sudo systemctl restart dopa-mochi
curl -sI http://127.0.0.1:8000/healthz -H 'Host: dopa-mochi.tarutyyy.boo'
```

静的ファイルはハッシュ付きファイル名で配信されるので、ブラウザキャッシュの削除は不要。

## 5. ロールバック

```bash
cd /srv/dopa-mochi/app
sudo -u dopamochi git log --oneline -10                    # 戻し先を選ぶ
sudo -u dopamochi git checkout <コミットID>                 # detached HEAD になる
sudo ./deploy/manage.sh collectstatic --noinput --clear
sudo systemctl restart dopa-mochi
```

直ったら原因を修正したコミットを main に積み、`git checkout main && git pull --ff-only` で通常の状態に戻す。

## 6. ログ確認

```bash
journalctl -u dopa-mochi -f              # daphne(アクセスログ・WebSocket の接続・エラー)
journalctl -u dopa-mochi --since "1 hour ago"
journalctl -u cloudflared -f             # Tunnel の接続状況
systemctl status dopa-mochi cloudflared --no-pager
```

## 7. 停止・撤去

```bash
sudo systemctl disable --now dopa-mochi
# Tunnel の Public Hostname(または config.yml の ingress)から dopa-mochi.tarutyyy.boo を削除
```

## ローカルでの本番相当確認(開発機)

```bash
nix develop --command scripts/run-local-prod.sh 8000
```

`DEBUG=False` + `collectstatic` + daphne + WhiteNoise で `http://127.0.0.1:8000/` に起動する。
オンライン協力を 1 台で試すときは、別のターミナルで `node scripts/online-bot.mjs --create` を実行し、表示された部屋コードでブラウザから入る。
`SECRET_KEY` は起動ごとに使い捨てで生成され、保存されない。
