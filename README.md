# お助けアプリズ

毎日のちょっとした「困った」を助けるアプリを集めたポータルサイトです。

公開ページ: https://taku3482yasu-web.github.io/otasuke-apps/

## 入っているアプリ
- [ライダーおもちゃ図鑑](https://taku3482yasu-web.github.io/rider-toy/)
- [アークナイツ編成ヘルパー](https://taku3482yasu-web.github.io/ark-helper/)

## アプリを足すとき
1. アイコンを `icons/apps/` に置く
2. `index.html` の `APPS` に1つ足す（名前・ジャンル・アイコン・URL・説明・できること）

## ファイル
- `index.html` … サイト本体（CSS・JS もこの中）
- `manifest.webmanifest` … ホーム画面に追加したときの名前とアイコン
- `tools/make-icons.mjs` … サイトのアイコン（浮き輪）を作る: `node tools/make-icons.mjs`
