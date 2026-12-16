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
| C3 | m720q で初回構築(clone、venv、環境ファイル、collectstatic、gunicorn の systemd ユニット) | 実行コマンド一覧と影響範囲 |
| C4 | cloudflared / Tunnel の設定 | 既存 Tunnel へのルート追加か新規作成か |
| C5 | Cloudflare Access の適用 | 適用するか、許可するメールドメイン |
| C6 | 実機での動作確認 | — |

## 検証方法(工程 9)

- `nix develop` 内で `DEBUG=False` の設定で `collectstatic` → `gunicorn` を起動
- ブラウザペインで実際にプレイ: キーボード操作、クリック/タップ操作、375px 幅と PC 幅
- コンソールエラーの確認、再プレイ 3 回以上でのタイマー重複の確認、連打・不正タイミング入力
