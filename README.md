# お助けアプリズ

毎日のちょっとした「困った」を助けるアプリを集めたポータルサイトです。

公開ページ: https://taku3482yasu-web.github.io/otasuke-apps/

## 入っているアプリ
| アプリ | 場所 | ひとこと |
| --- | --- | --- |
| ライダーおもちゃ図鑑 | 別リポジトリ（rider-toy） | おもちゃ情報を毎日自動更新 |
| おもちゃ 買ったあと帳 | `toybox/` | 届いた日・置き場所・箱・写真・支払い。図鑑の「持ってる」を読む |
| アークナイツ編成ヘルパー | 別リポジトリ（ark-helper） | 手持ち・編成・ステージ分析 |
| ガチャ・課金 記録帳 | `gacha/` | 天井カウンター・月の予算・グラフ |
| デイリー・イベント帳 | `daily/` | 毎日・毎週のチェック（リセット時刻で自動で外れる）とイベントの残り時間 |
| 楽しみカレンダー | `calendar/` | 楽しみな日まであと何日。図鑑・デイリー帳の予定も自動で出る・.ics 書き出し |
| 今日なに食べる？ルーレット | `roulette/` | タグでしぼる・最近のものは出にくく |

## しくみ
- どれも素の HTML/JS。データは端末のブラウザ（localStorage、買ったあと帳の写真は IndexedDB）に保存
- 保存のキーは `otasuke.<アプリ>.〜`。各アプリの設定から書き出し・読み込みができる
- ライダー図鑑とは同じ github.io のアドレスなので、図鑑の `riderToy.own` / `riderToy.wish` / `riderToy.buys` と `/rider-toy/data/list.json` を読める（読むだけで書きかえない）
- 共通の見た目と道具は `common/common.css` と `common/common.js`

## アプリとして使う（PWA）
- トップの「アプリとして追加」（Android・パソコンの Chrome / Edge）か、iPhone の Safari で「ホーム画面に追加」
- ポータル全体が 1 つのアプリになる（中の5アプリはその中で開く）。Android はアイコン長押しで各アプリへのショートカット
- `sw.js`（スコープ /otasuke-apps/）が画面の部品をキャッシュするので、一度開けばオフラインでも動く。
  画面の部品はネット優先（更新はすぐ反映）、図鑑の list.json はキャッシュを先に返して裏で更新
- アプリを足したり、キャッシュするファイルを変えたりしたら、`sw.js` の `APPS`・`SHELL_FILES` を直して `VERSION` を上げる

## アプリを足すとき
1. フォルダを作る（`index.html`・`app.js`・`manifest.webmanifest`・`icon.svg` と PNG アイコン）
2. トップの `index.html` の `APPS` に1つ足す（group・名前・ジャンル・アイコン・URL・説明・できること）
3. `sw.js` の `APPS` に足して `VERSION` を上げる（オフライン用）

## 手元で動かすとき
ES モジュールを使っているので、ファイルをダブルクリックでは動きません。`my-project` で `python -m http.server` を動かし、`http://localhost:8000/otasuke-apps/` を開きます（図鑑のデータも読めます）。

## ファイル
- `tools/make-icons.mjs` … サイトのアイコン（浮き輪）を作る: `node tools/make-icons.mjs`
