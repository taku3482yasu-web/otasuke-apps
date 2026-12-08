// お助けアプリズ 共通の道具（保存・日付・シート・トースト・バックアップ）

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const yen = (n) => '¥' + Math.round(Number(n) || 0).toLocaleString('ja-JP');
export const num = (n) => Math.round(Number(n) || 0).toLocaleString('ja-JP');

// ---------- 保存（端末のブラウザ） ----------
// アプリごとに 'otasuke.<app>.' を頭につける
export function store(app) {
  const p = `otasuke.${app}.`;
  return {
    prefix: p,
    get(k, d) { try { const v = localStorage.getItem(p + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {
      try { localStorage.setItem(p + k, JSON.stringify(v)); }
      catch { toast('保存できませんでした（容量がいっぱい？）'); }
    },
  };
}
// 他のアプリ（ライダー図鑑など）の保存を読む。同じ github.io のアドレスなので読める
export function readRaw(key, d) { try { const v = localStorage.getItem(key); return v == null ? d : JSON.parse(v); } catch { return d; } }

// ---------- 日付 ----------
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const ym = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
export const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export function fmtDate(s, { week = true, year = false } = {}) {
  if (!s) return '';
  const d = parseYmd(s);
  return `${year ? d.getFullYear() + '年' : ''}${d.getMonth() + 1}月${d.getDate()}日${week ? `（${WEEK[d.getDay()]}）` : ''}`;
}
export function fmtMonth(s) { const [y, m] = s.split('-'); return `${y}年${Number(m)}月`; }
// 今日から何日後か（今日=0・過去は負）
export function daysUntil(s) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((parseYmd(s) - t) / 86400e3);
}
export function untilLabel(n) {
  if (n === 0) return '今日';
  if (n === 1) return '明日';
  if (n > 0) return `あと${n}日`;
  return `${-n}日前`;
}

// ---------- トースト ----------
let toastTimer;
export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.hidden = true; document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2000);
}

// ---------- 下から出るシート ----------
export function openSheet(title, html) {
  let s = $('#sheet');
  if (!s) {
    s = document.createElement('div'); s.id = 'sheet'; s.className = 'sheet'; s.hidden = true;
    s.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet-body" role="dialog" aria-modal="true">
      <div class="sheet-head"><strong id="sheetTitle"></strong><button class="btn small ghost" data-close>閉じる</button></div>
      <div id="sheetContent"></div></div>`;
    s.addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !s.hidden) closeSheet(); });
    document.body.append(s);
  }
  $('#sheetTitle').textContent = title;
  $('#sheetContent').innerHTML = html;
  s.hidden = false;
  return $('#sheetContent');
}
export function closeSheet() { const s = $('#sheet'); if (s) s.hidden = true; }

// ---------- 下のタブ ----------
export function setupTabs(onChange) {
  const btns = $$('.tabs button');
  const show = (name) => {
    btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    $$('.view').forEach((v) => (v.hidden = v.id !== 'view-' + name));
    window.scrollTo(0, 0);
    onChange?.(name);
  };
  btns.forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  return show;
}

// ---------- バックアップ（そのアプリの保存だけ） ----------
export function backupHtml() {
  return `<h3>バックアップ</h3>
    <p class="small muted">データはこの端末のブラウザに保存されています。機種変更や別の端末で使うときは、書き出して読み込んでください。</p>
    <div class="row"><button class="btn small" data-bk="export">ファイルに書き出し</button>
      <label class="btn small ghost">ファイルから読み込み<input type="file" accept="application/json,.json" data-bk="import" hidden></label></div>`;
}
export function bindBackup(root, app, title, after) {
  const p = `otasuke.${app}.`;
  root.querySelector('[data-bk=export]').onclick = () => {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p)) data[k.slice(p.length)] = localStorage.getItem(k); }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'otasuke-' + app, exportedAt: new Date().toISOString(), data })], { type: 'application/json' }));
    a.download = `${title}-${ymd()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  root.querySelector('[data-bk=import]').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'otasuke-' + app || typeof j.data !== 'object') throw new Error();
      if (!confirm('今のデータを消して、ファイルの中身に置きかえます。よろしいですか？')) return;
      Object.keys(localStorage).filter((k) => k.startsWith(p)).forEach((k) => localStorage.removeItem(k));
      Object.entries(j.data).forEach(([k, v]) => localStorage.setItem(p + k, v));
      toast('読み込みました'); after?.();
    } catch { toast('このアプリのバックアップではないようです'); }
  };
}

// ---------- ライダー図鑑のデータ ----------
// 公開ページでは /rider-toy/data/list.json が同じアドレスにある
export const RIDER_TOY_URL = 'https://taku3482yasu-web.github.io/rider-toy/';
export async function loadRiderToys() {
  const urls = location.protocol === 'file:' ? [RIDER_TOY_URL + 'data/list.json'] : ['/rider-toy/data/list.json', RIDER_TOY_URL + 'data/list.json'];
  for (const u of urls) {
    try { const r = await fetch(u); if (r.ok) return await r.json(); } catch { /* 次を試す */ }
  }
  return null;
}
// 一覧用の小さい画像（ライダー図鑑と同じ決め方）
export function riderThumb(t) {
  const u = t?.images?.[0];
  if (!u) return '';
  const PB = 'https://bandai-a.akamaihd.net/bc/img/model/';
  const m = /^https:\/\/bandai-a\.akamaihd\.net\/bc\/img\/model\/(?:xl|b|m)\/(.+)$/.exec(u);
  if (m) return PB + 'm/' + m[1];
  const no = /^\d{10}$/.test(t.pbItem || '') ? t.pbItem : (/\/(\d{10})_\d+\.jpg$/.exec(u) || [])[1];
  return no ? `${PB}m/${no}_1.jpg` : u;
}

// ---------- オフラインでも使えるようにする ----------
// アプリを直接開いたときも、ポータルと同じサービスワーカー（otasuke-apps/sw.js）を登録する
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname })
    .catch((e) => console.warn('サービスワーカー登録失敗', e));
}
