# DOPA-MOCHI(モック)

> ついて、返して、もう一個。

2 人協力型の餅つきゲーム「DOPA-MOCHI」のプレイ可能なモックです。
正式な実装の前に、ゲームとしての面白さ・操作感・画面遷移・やり込み要素を検証するためのものです。

- ゲーム本体は **Vanilla JS**(ES Modules、ビルドなし、フレームワークなし、外部 CDN・外部フォントなし)。
- **Django は配信だけ**を担当します(シェル HTML 1 枚 + 静的ファイル)。DB・認証・API・WebSocket は使いません。
- マッチング・ランキング・フレンドは **模擬** で、データはすべて **ダミー** です(画面上にも明示)。
- 公開先: `https://dopa-mochi.tarutyyy.boo`(自宅サーバー + Cloudflare Tunnel。手順は [docs/DEPLOY.md](docs/DEPLOY.md))。検索エンジンには載せません(`robots.txt`、`meta robots`、`X-Robots-Tag`)。

## 起動方法(開発機)

開発環境は Nix flake で用意します。

```bash
nix develop                      # Python 3 + Django + gunicorn + WhiteNoise
python manage.py runserver       # 開発用(DEBUG=True が既定)
```

本番相当(`DEBUG=False` + `collectstatic` + gunicorn + WhiteNoise)で確認する場合:

```bash
nix develop --command scripts/run-local-prod.sh 8000
```

`http://127.0.0.1:8000/` を開きます。`SECRET_KEY` は起動ごとに使い捨てのものを生成します。

### 環境変数

| 変数 | 既定値 | 説明 |
|---|---|---|
| `DJANGO_DEBUG` | `0`(`nix develop` 内では `1`) | `1` で開発モード |
| `DJANGO_SECRET_KEY` | なし | `DEBUG=0` では必須。リポジトリには置かない |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` | カンマ区切り |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | なし | 例: `https://dopa-mochi.tarutyyy.boo` |
| `DJANGO_SECURE_SSL_REDIRECT` / `DJANGO_SECURE_HSTS_SECONDS` | `0` | 通常は Cloudflare 側で行うので不要 |

## あそびかた

### ルール

- 1 プレイ **60 秒**。「**つく**」と「**かえす**」を **交互に** 行い、できるだけ多くの餅を作ります。
- あなたはどちらか一方を担当し、もう一方は CPU(または同じ端末のもう 1 人)が担当します。
- 餅のまわりの **輪が縮んで、点線の輪に重なった瞬間** に操作すると高評価です。
  - 判定: **PERFECT** / **GREAT** / **GOOD** / **MISS**(早すぎ・遅すぎ・押さない)
  - 自分の番でないときに押しても成立しません(「まって!」と出るだけ)。自分の番に早く押しすぎると MISS です。
- 成功が続くと **コンボ**。コンボが伸びるとスコア倍率が上がり(最大 3 倍)、テンポも少しずつ速くなります。MISS で途切れます。
- つく 5 回 + かえす 5 回で **餅が 1 個完成**。そのときの **品質・コンボ・精度** で餅の **レアリティ** が決まります。
- 完成した餅は **餅図鑑** に登録されます。初めての餅は「NEW!」。

### 操作

| | キーボード | タッチ / マウス |
|---|---|---|
| 1 人(CPU と協力) | `Space` / `Enter`(`F`・`J` でも可) | 大きなボタン、または舞台をタップ |
| 2 人(同じ端末) | つく: `F` `D` `A` / かえす: `J` `K` `L` `;` | 左右のボタン |
| 一時停止 | `Esc` / `P` | 右上の Ⅱ ボタン |
| リザルト | `Enter` / `R` でもう一度、`Esc` / `H` でホーム | ボタン |

タブを切り替えると自動で一時停止します。

### レアリティと餅の種類

| レアリティ | 餅 |
|---|---|
| COMMON(コモン) | 白餅、豆餅 |
| UNCOMMON(アンコモン) | 草餅、きなこ餅 |
| RARE(レア) | 桜餅、苺大福 |
| EPIC(エピック) | 黄金餅、雪見餅 |
| LEGENDARY(レジェンド) | 虹色餅、銀河餅 |

「出来ばえ値」= 品質 × 0.55 + コンボ × 0.25 + 精度 × 0.2(それぞれ 0〜100 に換算)で段階が決まり、
10% の確率で 1 段階上がります(運の要素はこれだけ)。

### 設定

音量、ミュート、画面の振動オフ、動きを減らす(`prefers-reduced-motion` に追従 / 常にオン / オフ)、ニックネーム(端末内のみ)、データのリセット。

## ファイル構成

```
.
├── flake.nix / flake.lock        開発環境(Nix)
├── requirements.txt              サーバー(Ubuntu)用の依存
├── manage.py
├── config/                       Django プロジェクト(settings は環境変数から読む)
├── game/                         Django アプリ(配信のみ)
│   ├── views.py                  index / robots.txt / healthz
│   ├── middleware.py             X-Robots-Tag: noindex
│   ├── storage.py                WhiteNoise + ES Modules の import をハッシュ名に書き換え
│   ├── templates/game/index.html シェル HTML(meta robots noindex)
│   └── static/game/
│       ├── css/style.css
│       ├── img/favicon.svg
│       └── js/
│           ├── main.js           組み立て(エントリーポイント)
│           ├── config.js         ゲーム定数(調整はここだけ)
│           ├── state.js          状態遷移 HOME→MATCHING→COUNTDOWN→PLAYING→RESULT
│           ├── rules.js          役割とターン(つく→かえす の順序)
│           ├── timing.js         タイミング判定
│           ├── cpu.js            CPU の相方
│           ├── score.js          スコア・コンボ・品質
│           ├── rewards.js        報酬生成(レアリティ・種類)
│           ├── session.js        1 プレイの進行(ゲーム時計・イベント発行)
│           ├── scene.js          舞台の描画とアニメーション(SVG)
│           ├── fx.js             パーティクル・画面振動・浮かぶ文字
│           ├── audio.js          効果音(Web Audio API で合成)
│           ├── storage.js        永続化(localStorage、バージョン付きキー)
│           ├── api.js            模擬通信層(マッチング・ランキング・フレンド)
│           ├── router.js         画面遷移
│           ├── art.js / dom.js   SVG の絵、DOM ヘルパー
│           └── screens/          各画面
├── deploy/                       systemd ユニット、環境ファイル例、cloudflared 設定例、manage.sh
├── scripts/run-local-prod.sh     本番相当でローカル起動
└── docs/
    ├── PLAN.md                   作業計画(コミット単位)
    ├── DEPLOY.md                 デプロイ手順
    └── QUESTIONS.md              確認事項
```

## アーキテクチャ

```
入力(キー/タッチ) ─▶ screens/play.js ─▶ GameSession.input()
                                           │  rules / timing / cpu / score / rewards
                                           ▼
                                 イベント(action, turn, mochi, finish)
                                           │
              ┌──────────────┬─────────────┼──────────────┐
              ▼              ▼             ▼              ▼
          scene.js        fx.js        audio.js     storage.js / api.js
          (描画)         (演出)        (効果音)      (保存 / 模擬通信)
```

- **ロジックは描画・音に依存しない**: `session.js` はイベントを発行するだけ。Node.js でもそのまま動くので、シミュレーションで難易度・レア出現率を調整した。
- **永続化と通信はインターフェースで分離**: `LocalSaveRepository` と `MockApi` を、将来 Django REST API / WebSocket 版のクラスに差し替える(`main.js` の 1 行)。
- **保存データ**: キー `dopamochi:v1:save` に、自己ベスト・プレイ回数・累計生産数・最大コンボ・獲得餅と数・プレイ履歴(直近 30 件)・設定を保存。スキーマを変えるときはキーの版を上げ、`storage.js` の `MIGRATIONS` に移行関数を足す。
- **二重起動の防止**: 各画面は `AbortController` でリスナーを、`destroy()` でタイマー・`requestAnimationFrame` を解放する。状態遷移は許可表にない遷移を拒否する。

## 仕様の曖昧点と判断

判断基準は「面白さ」「実装の単純さ」「将来の拡張性」。

| 曖昧点 | 判断 | 理由 |
|---|---|---|
| 「正しいタイミング」の基準 | 次の目標時刻 = **直前の相手の操作時刻** + 間隔 | 固定 BPM だと相手(CPU)のズレで理不尽になる。相手に合わせる感覚が「2 人で餅をつく」体験に近い(面白さ) |
| 失敗の種類 | 自分の番に早すぎる/遅すぎる/押さない = MISS。相手の番に押すのは無効(ペナルティなし) | 連打を無意味にしつつ、うっかり押しで状態が壊れない(品質要件)。相手の番の誤入力まで罰すると窮屈 |
| 1 個の餅に必要な操作数 | つく 5 + かえす 5 = 10 回(60 秒で約 8〜10 個) | 完成演出が数秒おきに来て、短いプレイでも報酬が多い(面白さ) |
| テンポ | コンボ 60 で間隔が最大 28% 短くなる(難易度ごとに下限あり) | 上手いほど速くなる高揚感。下限で破綻を防ぐ |
| CPU の振る舞い | 目標時刻のまわりに正規分布で揺らぐ + ときどき大きめにずれる + まれに MISS。コンボが続くと少し前のめり | 「人間っぽい相方」。難易度で揺らぎと判定窓を変える |
| スコア | 判定点(100/70/40/0)× コンボ倍率 + 餅の完成ボーナス(レアリティ × 品質) | レア餅を狙う動機とスコアを結びつける |
| レアリティの決め方 | 出来ばえ値のしきい値で決定 + 10% だけ 1 段階アップ | 「運任せにしない」の要件。上手くなるほど確実に良い餅が出る。少しの運で驚きを残す |
| 同じ段階での種類 | 未獲得の種類が少し出やすい(40%) | 図鑑を埋める動機。強すぎると数回で埋まるので弱めに調整した |
| 2 人ローカル協力 | 同じ端末・キー(F/J)・左右ボタン | 仕様の「可能なら」に対応。追加コストが小さい(ロジックは役割ごとの操作者を切り替えるだけ) |
| マッチング | 1.4〜2.6 秒の検索演出のあと、CPU を相手として返す。「模擬」「CPU」を表示 | 仕様どおり模擬と明示。役割は「おまかせ」ならランダム |
| フレンド招待 | 招待するとそのフレンド名の CPU と協力プレイ | 招待ボタンを押した後に何も起きないより、体験が途切れない |
| ランキング | 日付・週から決まる疑似乱数のダミー 50 人 + 自分の記録を差し込んで順位を出す | 同じ日なら同じ表になり、自分の順位が意味を持つ。自分以外は架空と明示 |
| 精度の定義 | 人間の操作だけの加重平均(PERFECT 1 / GREAT 0.75 / GOOD 0.45 / MISS 0) | CPU の成績で水増ししない |
| 一時停止 | Esc / P / タブ非表示で一時停止。中断した場合は記録しない | 授業中のデモで中断しやすく、不正確な記録を残さない |
| 効果音 | すべて Web Audio API で合成。PERFECT はコンボに応じて音程が上がる | 外部音源ファイルなしの制約。音でもコンボの盛り上がりを感じられる |
| `DATABASES = {}` | DB を使わない | 仕様(models なし)。セッション・認証アプリも入れていない |
| HTTPS リダイレクト・HSTS | Cloudflare 側で行い、Django では既定で無効(環境変数で有効化可) | Tunnel 内部は HTTP。ローカル検証で http が使えなくなるのを避ける |
| JS のキャッシュ | WhiteNoise のマニフェスト + ES Modules の import 書き換えで、全 JS をハッシュ名で配信 | 更新時に古い JS が混ざらない |

## 動作確認

確認した内容と、していない内容は [docs/PLAN.md](docs/PLAN.md) の「検証結果」に記録しています。
