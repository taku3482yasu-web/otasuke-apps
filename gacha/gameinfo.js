// ゲームの情報を取ってくる（Wikipedia 日本語版・Wikidata。どちらもブラウザから直接読んでよい API）
// - Wikipedia: 説明の最初の数文・画像・記事の URL
// - Wikidata : 公式サイト（P856）・公式 X（P2002）・開発（P178）・発売元（P123）・リリース日（P577）
// 「直近のイベント」をまとめて配っている、自由に使ってよい情報源はないので、イベントは
// デイリー帳に自分で入れたもの＋公式・X・検索へのリンクで見られるようにしている（gacha/app.js）

const WP = 'https://ja.wikipedia.org/w/api.php';
const WD = 'https://www.wikidata.org/w/api.php';

async function api(base, params) {
  const url = base + '?' + new URLSearchParams({ format: 'json', origin: '*', ...params });
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// 名前で Wikipedia の記事を探す。ぴったりの記事がなければ「名前 ゲーム」で検索した候補（最大 5 件）を返す
export async function findGame(name) {
  const page = await getPage({ titles: name });
  if (page && !page.disambig && looksLikeGame(page)) return { page, cands: [] };
  const s = await api(WP, { action: 'query', list: 'search', srsearch: `${name} ゲーム`, srlimit: 5, srnamespace: 0 });
  const cands = (s.query?.search || []).map((x) => ({ title: x.title, snippet: x.snippet.replace(/<[^>]+>/g, '') }));
  // 検索 1 位がゲームの記事で、名前もふくんでいれば、それに決める
  if (cands[0] && norm(cands[0].title).includes(norm(name))) {
    const p = await getPage({ titles: cands[0].title });
    if (p && looksLikeGame(p)) return { page: p, cands: [] };
  }
  return { page: page && !page.disambig ? page : null, cands };
}

const norm = (s) => s.toLowerCase().replace(/[\s・:：\-ー〜~『』「」]/g, '');
const looksLikeGame = (p) => /ゲーム|アプリ|RPG|ソーシャル|スマートフォン|配信/.test(p.extract || '');

async function getPage(q) {
  const d = await api(WP, {
    action: 'query', prop: 'extracts|pageprops|pageimages|info', inprop: 'url', exintro: 1, explaintext: 1, exsentences: 3,
    piprop: 'thumbnail', pithumbsize: 240, redirects: 1, ...q,
  });
  const p = Object.values(d.query?.pages || {})[0];
  if (!p || p.missing !== undefined) return null;
  return {
    title: p.title, extract: (p.extract || '').trim(), url: p.fullurl, thumb: p.thumbnail?.source || '',
    qid: p.pageprops?.wikibase_item || '', disambig: p.pageprops?.disambiguation !== undefined,
  };
}

// 記事 → 保存する情報
export async function buildInfo(page) {
  const info = { title: page.title, extract: page.extract, url: page.url, thumb: page.thumb, fetchedAt: Date.now() };
  if (!page.qid) return info;
  try {
    const d = await api(WD, { action: 'wbgetentities', ids: page.qid, props: 'claims' });
    const c = d.entities?.[page.qid]?.claims || {};
    const vals = (p) => (c[p] || []).filter((x) => x.rank !== 'deprecated').map((x) => x.mainsnak?.datavalue?.value).filter(Boolean);
    // 日本語のサイトがあれば先に（言語の指定 P407 = 日本語 Q5287）
    const sites = (c.P856 || []).map((x) => ({ url: x.mainsnak?.datavalue?.value, ja: (x.qualifiers?.P407 || []).some((q) => q.datavalue?.value?.id === 'Q5287') }))
      .filter((x) => x.url).sort((a, b) => b.ja - a.ja);
    info.official = sites[0]?.url || '';
    const xs = (c.P2002 || []).map((x) => ({ v: x.mainsnak?.datavalue?.value, ja: (x.qualifiers?.P407 || []).some((q) => q.datavalue?.value?.id === 'Q5287') }))
      .filter((x) => x.v).sort((a, b) => b.ja - a.ja);
    info.x = xs[0]?.v || '';
    const date = vals('P577').map((v) => v.time).filter(Boolean).sort()[0];
    if (date) info.release = date.replace(/^\+/, '').slice(0, 10).replace(/-00/g, '');
    const ids = [...new Set([...vals('P178'), ...vals('P123')].map((v) => v.id))].slice(0, 6);
    if (ids.length) {
      const l = await api(WD, { action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: 'ja|en' });
      const label = (id) => l.entities?.[id]?.labels?.ja?.value || l.entities?.[id]?.labels?.en?.value || '';
      info.dev = vals('P178').map((v) => label(v.id)).filter(Boolean).join('、');
      info.pub = vals('P123').map((v) => label(v.id)).filter(Boolean).filter((x) => !info.dev.includes(x)).join('、');
    }
  } catch { /* Wikidata が読めなくても Wikipedia の分だけで出す */ }
  return info;
}
export const pageByTitle = (title) => getPage({ titles: title });

// よく遊ばれているガチャの目安（ゲームを追加するとき、空の欄にだけ入れる）。
// 仕様は変わることがあるので、画面にも「目安・自分で確かめて」と出している
export const KNOWN = [
  { re: /原神|genshin/i, unit: '原石', perPull: 160, pity: 90 },
  { re: /スターレイル|スタレ|star\s*rail/i, unit: '星玉', perPull: 160, pity: 90 },
  { re: /ゼンレス|zzz|zenless/i, unit: 'ポリクローム', perPull: 160, pity: 90 },
  { re: /鳴潮|wuthering/i, unit: '星声', perPull: 160, pity: 80 },
  { re: /アークナイツ|arknights/i, unit: '合成玉', perPull: 600, pity: 0 },
  { re: /ブルーアーカイブ|ブルアカ|blue\s*archive/i, unit: '青輝石', perPull: 120, pity: 200 },
  { re: /ウマ娘/i, unit: 'ジュエル', perPull: 150, pity: 200 },
  { re: /fate.?grand|fgo/i, unit: '聖晶石', perPull: 3, pity: 330 },
  { re: /グランブルー|グラブル|granblue/i, unit: '宝晶石', perPull: 300, pity: 300 },
  { re: /モンスト|モンスターストライク/i, unit: 'オーブ', perPull: 5, pity: 0 },
  { re: /パズドラ|パズル.?&.?ドラゴンズ/i, unit: '魔法石', perPull: 5, pity: 0 },
];
export const knownOf = (name) => KNOWN.find((k) => k.re.test(name || '')) || null;
