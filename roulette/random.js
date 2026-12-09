// ランダムモードの候補づくり：「何のルーレットか」だけから、中身を知らせずに候補を集める
// 1. 自分で作ったルーレットに同じ名前のものがあれば、その中身
// 2. よくあるお題（ごはん・おやつ・遊び・行き先 など）は、このファイルの単語集
// 3. それ以外は Wikipedia 日本語版の「〜一覧」の記事から、箇条書きの項目を拾う（ブラウザから直接読んでよい API）

const BANK = [
  { re: /ごはん|ご飯|飯|ランチ|昼|夜|晩|朝|ディナー|食べ|料理|メニュー|献立|食事/, items: [
    'カレー', 'ハンバーグ', 'オムライス', 'パスタ', 'ピザ', 'ラーメン', 'チャーハン', '餃子', '麻婆豆腐', '回鍋肉', '焼き魚', '生姜焼き',
    '唐揚げ', '親子丼', '牛丼', 'うどん', 'そば', 'お寿司', '鍋', '焼肉', 'とんかつ', 'お好み焼き', 'ハンバーガー', 'グラタン', 'シチュー',
    '天ぷら', 'カツ丼', '海鮮丼', '焼きそば', 'たこ焼き', 'ビビンバ', 'タコライス', 'ロコモコ', 'ナポリタン', 'ドリア', 'すき焼き', 'しゃぶしゃぶ',
    '冷やし中華', 'つけ麺', 'エビチリ', '酢豚', '肉じゃが', 'さばの味噌煮', 'ちゃんぽん', 'フォー', 'ガパオライス', 'サンドイッチ', 'おでん'] },
  { re: /おやつ|スイーツ|デザート|お菓子|甘い/, items: [
    'ケーキ', 'プリン', 'アイス', 'ドーナツ', 'クッキー', 'チョコ', 'たい焼き', 'どら焼き', '大福', 'パフェ', 'クレープ', 'ポテトチップス',
    'シュークリーム', 'わらび餅', 'ホットケーキ', 'マカロン', 'せんべい', 'ゼリー', 'かき氷', 'タルト', 'みたらし団子', 'チーズケーキ'] },
  { re: /飲み物|ドリンク|のみもの/, items: [
    'お茶', '紅茶', 'コーヒー', 'カフェラテ', 'オレンジジュース', 'りんごジュース', 'コーラ', 'サイダー', '牛乳', 'ココア', 'ほうじ茶', '抹茶ラテ',
    'レモネード', 'スポーツドリンク', '炭酸水', 'タピオカミルクティー'] },
  { re: /遊び|休み|暇|ひま|週末|休日|何する|なにする|過ごし/, items: [
    '映画を見る', 'ゲーム', '買い物', '散歩', 'カフェ', '部屋の片づけ', 'おもちゃで遊ぶ', '昼寝', '読書', 'カラオケ', 'ボウリング', '料理する',
    '公園に行く', '動画を見る', '絵をかく', 'プラモデルを作る', '温泉', '美術館', '水族館', 'サイクリング', '筋トレ', 'ドライブ', '古本屋めぐり'] },
  { re: /旅行|観光|都道府県|県/, items: [
    '北海道', '青森', '岩手', '宮城', '秋田', '山形', '福島', '茨城', '栃木', '群馬', '埼玉', '千葉', '東京', '神奈川', '新潟', '富山', '石川',
    '福井', '山梨', '長野', '岐阜', '静岡', '愛知', '三重', '滋賀', '京都', '大阪', '兵庫', '奈良', '和歌山', '鳥取', '島根', '岡山', '広島',
    '山口', '徳島', '香川', '愛媛', '高知', '福岡', '佐賀', '長崎', '熊本', '大分', '宮崎', '鹿児島', '沖縄'] },
  { re: /行き先|出かけ|場所|どこ/, items: [
    '公園', '海', '山', '川', 'ショッピングモール', '本屋', '映画館', '動物園', '水族館', '遊園地', '美術館', '博物館', '温泉', 'カフェ',
    'ゲームセンター', 'おもちゃ屋', '図書館', '神社', '商店街', '展望台'] },
  { re: /色|カラー/, items: ['赤', '青', '黄色', '緑', 'オレンジ', '紫', 'ピンク', '水色', '白', '黒', '茶色', '金', '銀', '灰色', '黄緑', '紺'] },
  { re: /動物/, items: ['犬', '猫', 'うさぎ', 'パンダ', 'ライオン', 'ぞう', 'きりん', 'ペンギン', 'いるか', 'くま', 'さる', 'きつね', 'たぬき', 'ハムスター', 'こあら', 'かば'] },
  { re: /数字|番号|サイコロ/, items: Array.from({ length: 10 }, (_, i) => String(i + 1)) },
];

const norm = (s) => String(s || '').toLowerCase().replace(/ルーレット/g, '').replace(/[\s・？?！!]/g, '');

// 候補を集める。{ items, from } を返す（from は出どころの説明。結果を見せたあとに出す）
export async function gatherCandidates(theme, lists = []) {
  const t = norm(theme);
  const mine = lists.find((l) => t && (norm(l.name) === t || norm(l.name).includes(t) || t.includes(norm(l.name))) && l.items.length >= 2);
  if (mine) return { items: mine.items.map((i) => i.name), from: `自分のルーレット「${mine.name}」から` };
  const bank = BANK.find((b) => b.re.test(theme));
  if (bank) return { items: bank.items, from: 'アプリの単語集から' };
  const wiki = await fromWikipedia(theme);
  if (wiki) return wiki;
  return null;
}

const API = 'https://ja.wikipedia.org/w/api.php';
async function api(params) {
  const res = await fetch(API + '?' + new URLSearchParams({ format: 'json', origin: '*', ...params }));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
async function fromWikipedia(theme) {
  const word = theme.replace(/ルーレット|[?？!！]/g, '').trim(); if (!word) return null;
  const s = await api({ action: 'query', list: 'search', srsearch: `intitle:一覧 ${word}`, srlimit: 5, srnamespace: 0 });
  for (const hit of s.query?.search || []) {
    const p = await api({ action: 'parse', page: hit.title, prop: 'text', redirects: 1, disableeditsection: 1 });
    const items = listItems(p.parse?.text?.['*'] || '');
    if (items.length >= 6) return { items, from: `Wikipedia「${hit.title}」から`, url: `https://ja.wikipedia.org/wiki/${encodeURIComponent(hit.title)}` };
  }
  return null;
}
// 記事の箇条書き・表の先頭のリンクを項目として拾う（ナビ・脚注・目次は除く）
function listItems(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('.navbox, .reflist, .references, .toc, .mw-references-wrap, .hatnote, .metadata, .sistersitebox, .noprint').forEach((e) => e.remove());
  const out = new Set();
  doc.querySelectorAll('li, td:first-child, th[scope="row"]').forEach((el) => {
    const a = el.querySelector('a[href^="/wiki/"]:not([href*=":"])'); if (!a) return;
    const name = a.textContent.trim().replace(/\s*[（(][^）)]*[）)]$/, '');   // 「松平乗次 (滝脇松平家)」の区別用のかっこは外す
    if (!name || name.length > 24 || /一覧|^\d+年|^\d+月|^\[/.test(name)) return;
    out.add(name);
  });
  return [...out];
}

// n 個をかたよりなく選ぶ（全部が n 個以下ならそのまま混ぜる）
export function pickSome(items, n) {
  const a = [...new Set(items)];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
