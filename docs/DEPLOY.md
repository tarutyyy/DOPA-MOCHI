# デプロイ手順(m720q / Ubuntu Server + Cloudflare Tunnel)

公開 URL: `https://dopa-mochi-mock.tarutyyy.boo`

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
| 運用ユーザー | `serveradmin`(コードの持ち主。更新もこのユーザーで行う) |
| サービス用ユーザー | `dopamochi`(ログイン不可のシステムユーザー。コードは **読むだけ**) |
| アプリ | `/srv/dopa-mochi/app`(GitHub の public リポジトリから clone) |
| venv | `/srv/dopa-mochi/venv` |
| 環境ファイル | `/etc/dopa-mochi/dopa-mochi.env`(root:root、600。`SECRET_KEY` を含む) |
| systemd ユニット | `/etc/systemd/system/dopa-mochi.service`(`deploy/dopa-mochi.service`) |

`/srv/dopa-mochi` は `serveradmin:dopamochi` の 750。サービス(daphne)はコードを書き換えられない。

## 1. 初回構築

`deploy/setup-m720q.sh` が以下をまとめて行う(何度実行しても同じ結果)。

1. `python3-venv` を apt で入れる
2. サービス用ユーザー `dopamochi` を作る
3. `/srv/dopa-mochi` を作り、コードを clone(持ち主は実行した運用ユーザー)
4. venv を作り `requirements.txt` を入れる
5. 環境ファイルを作る(`SECRET_KEY` はサーバー上で生成。表示しない)
6. `check --deploy` と `collectstatic`(本物の `SECRET_KEY` は使わない)
7. systemd ユニットを登録して起動、`127.0.0.1:8000` で応答を確認

```bash
# 開発機から
scp deploy/setup-m720q.sh serveradmin@m720q:~/
# m720q で(中身を確認してから)
sudo bash ~/setup-m720q.sh
```

## 2. Cloudflare Tunnel

公開 URL: `https://dopa-mochi-mock.tarutyyy.boo`

### A. ダッシュボード管理の Tunnel(トークン方式)を使う場合 — m720q ではこの方式で構築済み

1. m720q に cloudflared を入れる(Cloudflare 公式の apt リポジトリ。https://pkg.cloudflare.com/ の「Any Debian Based Distribution」)

   ```bash
   sudo mkdir -p --mode=0755 /usr/share/keyrings
   curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
   echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
   sudo apt-get update && sudo apt-get install cloudflared
   ```

2. Cloudflare Zero Trust → Networks → Tunnels で Tunnel を作成(種類 Cloudflared)。
3. 表示される `sudo cloudflared service install <TOKEN>` を m720q で実行する
   (トークンは画面からコピーして直接貼る。ファイル・履歴・チャットに残さない)。
   `cloudflared.service` が systemd に登録され、ダッシュボードで HEALTHY になる。
4. 「Add published application」(Public Hostname / Routes)で次を設定して保存する。DNS の CNAME は自動で作られる。
   - Subdomain: `dopa-mochi-mock` / Domain: `tarutyyy.boo`
   - Service URL: `http://127.0.0.1:8000`(**http**。HTTPS 化は Cloudflare 側で行い、`127.0.0.1` 間の通信は m720q の外に出ない)
   - Path・Additional application settings は空欄・既定のまま
5. SSL/TLS → Edge Certificates → **Always Use HTTPS** をオン(`http://` で来た人を `https://` へ)。

ホスト名を変えるときは、m720q の `/etc/dopa-mochi/dopa-mochi.env` の `DJANGO_ALLOWED_HOSTS` と
`DJANGO_CSRF_TRUSTED_ORIGINS` も同じ名前に変えて `sudo systemctl restart dopa-mochi` する(違うと 400 になり、WebSocket も拒否される)。

### B. ローカル管理の Tunnel(config.yml 方式)を使う場合

```bash
cloudflared tunnel login                          # ブラウザで認証(cert.pem が作られる)
cloudflared tunnel create dopa-mochi              # 新規。既存なら不要
cloudflared tunnel route dns dopa-mochi dopa-mochi-mock.tarutyyy.boo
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
  -H 'Origin: https://dopa-mochi-mock.tarutyyy.boo' https://dopa-mochi-mock.tarutyyy.boo/ws/play/
curl -sI https://dopa-mochi-mock.tarutyyy.boo/ | head -5          # 200、X-Robots-Tag: noindex
curl -s https://dopa-mochi-mock.tarutyyy.boo/robots.txt          # Disallow: /
```

HTTPS へのリダイレクトと HSTS は Cloudflare 側(SSL/TLS → Edge Certificates の「Always Use HTTPS」)で行う。
Django 側で行いたい場合は環境ファイルに `DJANGO_SECURE_SSL_REDIRECT=1`、`DJANGO_SECURE_HSTS_SECONDS=3600` などを追加する。

## 3. Cloudflare Access(学内限定にする場合・任意)

公開ドメインのままでも、ダミーデータのみ・個人情報なし・`noindex` なので致命的な問題はないが、
授業関係者だけに見せたい場合は Access でメール認証をかけるのを推奨する。適用するかどうかは所有者が判断する。

1. Zero Trust → Access → Applications → Add an application → **Self-hosted**
2. Application domain: `dopa-mochi-mock.tarutyyy.boo`
3. Policy: Action **Allow**、Include → **Emails ending in** `@<学内ドメイン>`(例。実際のドメインは所有者が決める)
4. Authentication: **One-time PIN**(メールに届くコードでログイン)
5. Session duration は 24 時間程度

適用後、未ログインのブラウザで開くと Cloudflare のログイン画面が出ることを確認する。
`/healthz` を外部監視に使う場合は、その path だけ Bypass ポリシーを作る。
Access を適用しても、ログイン後は同じ Cookie で WebSocket(`/ws/play/`)も通る(2 人ともログインが必要)。

## 4. 更新

```bash
# m720q の serveradmin で。最後の再起動だけ sudo のパスワードを聞かれる
bash /srv/dopa-mochi/app/deploy/update-m720q.sh
```

中身: `git pull --ff-only` → `pip install -r requirements.txt` → `collectstatic` → `systemctl restart dopa-mochi` → `/healthz` を確認。
静的ファイルはハッシュ付きファイル名で配信されるので、ブラウザキャッシュの削除は不要。
再起動すると、遊んでいる途中のオンライン対戦は切れる(各端末では CPU が代わりに続ける)。

## 5. ロールバック

```bash
cd /srv/dopa-mochi/app
git log --oneline -10                     # 戻し先を選ぶ
git checkout <コミットID>                  # detached HEAD になる
DJANGO_DEBUG=0 DJANGO_SECRET_KEY=rollback-collectstatic-only-0123456789abcdefghijklmnopqrstuvwxyz \
  ../venv/bin/python manage.py collectstatic --noinput --clear -v0
sudo systemctl restart dopa-mochi
```

直ったら原因を修正したコミットを main に積み、`git checkout main` してから更新スクリプトを実行する。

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
sudo rm /etc/systemd/system/dopa-mochi.service && sudo systemctl daemon-reload
sudo rm -rf /srv/dopa-mochi /etc/dopa-mochi
sudo userdel dopamochi
# Tunnel の Public Hostname(または config.yml の ingress)から dopa-mochi-mock.tarutyyy.boo を削除
```

## ローカルでの本番相当確認(開発機)

```bash
nix develop --command scripts/run-local-prod.sh 8000
```

`DEBUG=False` + `collectstatic` + daphne + WhiteNoise で `http://127.0.0.1:8000/` に起動する。
オンライン協力を 1 台で試すときは、別のターミナルで `node scripts/online-bot.mjs --create` を実行し、表示された部屋コードでブラウザから入る。
`SECRET_KEY` は起動ごとに使い捨てで生成され、保存されない。
