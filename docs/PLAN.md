# DOPA-MOCHI モック 作業計画書

- 作成日: 2026-12-16
- 対象: `/home/tarutyyyne/Git/DOPA-MOCHI/main/`(`main` ブランチ)
- 仕様: `dopa-mochi-mock-prompt.md`(v2)、起動プロンプト `dopa-mochi-mock-kickoff.md`
- コミット規約: [Conventional Commits 1.0.0](https://www.conventionalcommits.org/ja/v1.0.0/)
  (`<type>(<scope>): <summary>`。type は feat / fix / docs / style / refactor / chore / build / test)

工程は **1 工程 = 1 コミット** を基準に切る。各工程の「完了条件」を満たしてからコミットする。
フェーズ A・B(ローカル実装と git 管理)は承認不要、フェーズ C(外部操作)は操作ごとに承認を得る。

## フェーズ A/B: ローカル実装とコミット

| # | コミットメッセージ(予定) | 内容 | 完了条件 |
|---|---|---|---|
| 1 | `docs: add work plan` | 本計画書 | このファイルがコミットされている |
| 2 | `build(nix): add flake dev shell and gitignore` | `flake.nix` / `flake.lock` / `.envrc` / `.gitignore`。Python + Django + gunicorn + WhiteNoise | `nix develop --command python -c "import django"` が通る |
| 3 | `feat(server): scaffold django project serving the game shell` | `config/`(settings は環境変数から読む)、`game` アプリ、シェルテンプレート、`robots.txt`、`requirements.txt`、`manage.py check --deploy` 対応 | `DEBUG=False` + `collectstatic` で gunicorn から 200 が返る |
| 4 | `feat(game): add config, state machine and core loop` | `config.js`、`state.js`(状態遷移)、`timing.js`、`rules.js`(役割・ターン)、`cpu.js`、`score.js`、`loop.js` | 60 秒プレイが最後まで進み、スコアが出る(最低限の UI で) |
| 5 | `feat(ui): add screens and client-side transitions` | ホーム / マッチング(模擬明示)/ カウントダウン / ゲーム / リザルト、`router.js`、入力(キーボード・タッチ・ローカル 2 人) | `HOME → MATCHING → COUNTDOWN → PLAYING → RESULT` を往復できる |
| 6 | `feat(rewards): add rarity, collection, ranking and friends mocks` | `rewards.js`、`storage.js`(バージョン付き localStorage + 移行)、`api.js`(模擬通信層)、図鑑・ランキング(ダミー明示)・フレンド(模擬)・統計・設定画面 | 獲得餅が図鑑に残り、再読込後も保持される |
| 7 | `feat(fx): add game feel animations and web audio sfx` | 杵の振り下ろし、Squash & Stretch、パーティクル、画面振動、判定・コンボ演出、レア演出、初獲得演出、自己ベスト祝福、Web Audio 効果音、音量・ミュート・振動オフ・動き軽減 | 各演出・効果音が出て、設定で切れる |
| 8 | `style: tune responsive layout for phone and desktop` | スマホ幅(375px)〜PC 幅のレイアウト調整 | 375px と 1280px で崩れない |
| 9 | `fix: ...`(必要な数だけ) | ブラウザ検証で見つかった不具合の修正 | コンソールエラーなし、再プレイでタイマー・リスナーが重複しない |
| 10 | `docs: add readme and deploy guide` | `README.md`(起動・操作・ルール・構成・仕様判断)、`docs/DEPLOY.md`、`deploy/`(systemd ユニット雛形、環境ファイル例) | 秘匿値を含まない |
| 11 | `docs: add open questions` | `docs/QUESTIONS.md`(ユーザーへの確認事項) | — |

> 実装中に工程の粒度が合わないと分かった場合は、この表を更新するコミット(`docs(plan): ...`)を入れてから進める。

## フェーズ C: 外部操作(各操作の前に承認を得る)

| # | 操作 | 事前に確認すること |
|---|---|---|
| C1 | GitHub へ `git push -u origin main` | リポジトリの公開設定(private / public) |
| C2 | m720q へ SSH 接続 | ホスト名・ユーザー・鍵(ユーザーから提供を受ける。推測しない) |
| C3 | m720q で初回構築(clone、venv、環境ファイル、collectstatic、daphne の systemd ユニット。オンライン協力の追加で gunicorn から変更) | 実行コマンド一覧と影響範囲 |
| C4 | cloudflared / Tunnel の設定 | 既存 Tunnel へのルート追加か新規作成か |
| C5 | Cloudflare Access の適用 | 適用するか、許可するメールドメイン |
| C6 | 実機での動作確認 | — |

## 検証方法(工程 9)

- `nix develop` 内で `DEBUG=False` の設定で `collectstatic` → `gunicorn` を起動
- ブラウザペインで実際にプレイ: キーボード操作、クリック/タップ操作、375px 幅と PC 幅
- コンソールエラーの確認、再プレイ 3 回以上でのタイマー重複の確認、連打・不正タイミング入力

## v1 の実績(2026-12-17)

予定の工程 4〜9 は、UI を書き上げてからまとめて検証したため、ブラウザ検証での修正(絵文字アイコンの SVG 化、
二重遷移の防止、完成カードの位置など)は `feat(ui)` コミットに含めた。実際のコミットは `git log` を参照。

検証結果(v1):
- `DEBUG=False` + collectstatic + gunicorn で、HTML・ハッシュ付き静的ファイル・robots.txt・healthz が 200(GET/HEAD)
- ブラウザで 1 人プレイを最後まで実施(キー入力の自動操作 + ユーザーの手動プレイ)。リザルト・自己ベスト・図鑑登録まで確認
- 375px 幅でタッチ相当(`pointerdown`)の操作、横スクロールなし
- 2 人ローカル(F / J)の操作
- 開始 → 中断を 3 回くり返した後も、1 回の入力で判定は 1 つ(リスナー重複なし)、相手の番の連打は無効
- コンソールエラーなし
- 未確認: 実機スマホ、音の聞こえ方

## v2: ユーザー指示による再設計(2026-12-17)

指示: ①「ドパガキ」向けにドーパミンを切らさない工夫 ②見た目を「脳が溶ける」方向へ ③つく側・かえす側で一人称視点を分ける
④かえす側は餅の上の ○(1〜4 個)を、縮む輪に合わせて長押し(ドラッグ)でつなぐ ⑤つく側はかえす側のリズムに倣ってつく ⑥リズムゲーム化し、休符を入れる。

設計の要点:
- **呼びかけと応答**: 1 小節(4 拍・8 分音符グリッド)ごとに「かえす小節」と「つく小節」が交互に来る。
  かえす側が譜面のリズムで ○ をつなぐと、次の小節でつく側が **その実際のタイミングをまねて** つく。
- **休符**: 譜面の空きは休符。自分の小節の休符で押すと「おてつき」でコンボが切れる。数小節ごとに全員休みの小節も入る。
- **視点**: つく側 = 杵を持つ一人称(手前に杵、中央に餅、奥にかえす人)。かえす側 = 手を出す一人称(手前に手、中央に餅、奥に杵を振り上げる人)。
  2 人ローカルは画面を左右(スマホは上下)に分割して両方の視点を出す。
- 描画は SVG から Canvas 2D に変える(背景の回転・色相変化・ゆがみを毎フレーム描くため)。
- 音楽: Web Audio で拍に同期した伴奏(キック・ハット・ベース)を先読みスケジュール。FEVER で層が増える。

| # | コミットメッセージ(予定) | 内容 |
|---|---|---|
| v2-1 | `docs: add dopagaki research and v2 plan` | 調査メモ、本計画 |
| v2-2 | `feat(rhythm): add chart generator and call-and-response session` | `chart.js`(譜面・休符・金の音符・○ の配置)、`session.js` 書き換え(音符単位の判定、つく側の目標をかえす側の実演に追従) |
| v2-3 | `feat(audio): add beat-synced backing track` | 伴奏の先読みスケジューラ、FEVER の層 |
| v2-4 | `feat(scene): add first-person views for pounder and flipper` | Canvas の舞台(2 視点)、リズムレーン |
| v2-5 | `feat(input): add drag-to-connect flip gesture` | ○ を長押しでつなぐ、つくはタップ/キー、キーボード代替、分割画面 |
| v2-6 | `feat(engagement): add fever, golden notes, missions and levels` | FEVER、ミッション、XP/レベル、ニアミス表示、待ち時間短縮、保存データ v1→v2 移行 |
| v2-7 | `style: add brain-melting neon theme` | 配色・文字・背景の全面変更、刺激の強さ設定 |
| v2-8 | `fix: ...` | ブラウザ検証での修正 |
| v2-9 | `docs: update readme and questions for v2` | README・確認事項の更新 |

### v2 の実績(2026-12-17)

予定の v2-2〜v2-7 をそれぞれコミットした。ブラウザ検証での修正は v2-8 の `fix` コミットにまとめた。

検証結果(v2、`DEBUG=False` のローカル本番相当):
- つく側(1 人): ユーザーの手動プレイで複数回、リザルト・レベルアップ・ミッション達成まで確認
- かえす側(1 人): 合成した pointer イベントで ○ を長押しドラッグ。1 プレイ通して PERFECT 33 回・一筆つなぎ 12 回
- 2 人ローカル: PC 幅で左右分割、375px 幅で上下分割(ページのはみ出しなし)
- 刺激の強さ「控えめ」で背景が単色・回転なしになること
- 保存データ v1 → v2 の移行(実ブラウザの既存データで、プレイ回数などが引き継がれた)
- コンソールエラーなし
- `node scripts/simulate.mjs` で難易度・レア出現率を確認
- 未確認: 実機スマホ、音の聞こえ方と音・判定のずれ

## オンライン協力(2026-12-17、ユーザー指示)

指示: 別々の端末から 2 人で協力できるようにする。

設計:
- サーバー: Django Channels の WebSocket(`/ws/play/`)。部屋はプロセス内メモリで管理(DB・Redis なし)。
  そのため ASGI サーバーは **daphne の 1 プロセス** で動かす(gunicorn から置き換え)。Cloudflare Tunnel は WebSocket をそのまま通す。
- 部屋: 4 桁の **部屋コード**(作る / 入る)と **だれかとマッチ**(待ち行列)。2 人そろったらサーバーが乱数シード・難易度・役割を配る。
- 同期: 両端末が同じシードで同じ譜面を作る。各端末は **自分の役割の判定だけ** を送る(音符 id・判定・目標とのずれ ms)。
  つく側の目標は「かえす側のずれ + 1 小節」で決まるので、端末間の時計のずれは判定に影響しない。
  かえす側の長押しの位置も 20 回/秒ほど送り、相手の画面で手が動いて見えるようにする。
- 切断: 相手が抜けたら、その役割を CPU に切り替えて最後まで続ける。届かない判定は一定時間後に MISS。
- 守ること: 入力の検証(型・長さ・送信頻度)、ニックネームは 10 文字まで・表示は textContent、Origin の検証、部屋数の上限。

| # | コミットメッセージ(予定) | 内容 |
|---|---|---|
| o-1 | `docs(plan): add online co-op plan` | 本節 |
| o-2 | `build: serve over asgi with channels and daphne` | flake・requirements・`config/asgi.py`・起動スクリプト |
| o-3 | `feat(online): add room and matchmaking websocket consumer` | `game/consumers.py`・`game/rooms.py`・テスト |
| o-4 | `feat(online): let the session accept a remote partner` | `net.js`(WebSocket クライアント)、`session.js` の remote 操作者 |
| o-5 | `feat(online): add lobby screen and online play` | ロビー画面、プレイ中の送受信、切断時の CPU 代行 |
| o-6 | `chore: add headless partner bot for online testing` | `scripts/online-bot.mjs` |
| o-7 | `docs: describe online co-op and daphne deployment` | README・DEPLOY・systemd ユニット・確認事項 |

### オンライン協力の実績(2026-12-17)

予定の o-1〜o-7 をコミットした(チームの精度と一筆ボーナスの共有は o-4 / o-5 に含めた)。

検証結果:
- `python manage.py test game`: 7 件成功(部屋のロジック、作成→参加→開始で同じシード、判定の中継、切断の通知、不正入力・大きすぎるメッセージ・別 Origin の拒否)
- ボット同士(daphne 経由): 両端末でスコア 18,350・餅 8 個が一致
- ブラウザ(つく)× ボット(かえす): 相方の手の表示、相方の判定に合わせたつく目標、リザルトまで
- ブラウザ(かえす、長押しドラッグ)× ボット(つく)、共有リンク `?room=` で自動参加: 両端末でスコア 32,493・餅 9 個が一致、一筆つなぎ 11 回
- コンソールエラーなし
- 未確認: 実機 2 台、Cloudflare Tunnel 経由

## フェーズ C の実績(2026-12-17)

| # | 操作 | 結果 |
|---|---|---|
| C1 | GitHub へ push | 済み(リポジトリは public に変更。push 前に全履歴の秘匿値・個人情報を確認、作者は noreply) |
| C2 | m720q へ SSH | 済み(`serveradmin@m720q`。読み取りの確認のみ。sudo はユーザーが実行) |
| C3 | 初回構築 | 済み(ユーザーが `sudo bash ~/setup-m720q.sh` を実行。daphne が 127.0.0.1:8000 で稼働、自動起動) |
| C4 | cloudflared / Tunnel | 済み(ダッシュボード管理の Tunnel を新規作成。ホスト名は `dopa-mochi-mock.tarutyyy.boo` に変更し、環境ファイルも合わせた) |
| C5 | Cloudflare Access | 未適用(ユーザーの判断待ち) |
| C6 | 実機での確認 | 公開 URL で HTML・静的ファイル・robots.txt・healthz が 200、`X-Robots-Tag: noindex`、http→https の転送、WebSocket の 101 と、部屋作成→参加→開始→判定の中継→切断通知の往復を確認 |

未確認: 公開 URL をブラウザで開いて遊ぶこと(作業 PC の DNS キャッシュに「存在しない」が残っていたため、IP を直接指定して確認した)。
