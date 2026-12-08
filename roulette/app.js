import { $, $$, esc, uid, store, ymd, fmtDate, daysUntil, toast, setupTabs, backupHtml, bindBackup } from '../common/common.js';

// ===== 保存 =====
// lists:   [{id, name, items:[{id, name, tags:[]}]}]  ルーレットの種類（晩ごはん・お昼・休みの日 など）
// history: [{id, date, list, name}]  「これにする！」で決めたもの
// opt:     { avoidDays: 最近食べたものを出にくくする日数 }
const db = store('roulette');
const FOOD = [
  ['カレー', '洋', 'ご飯'], ['ハンバーグ', '洋'], ['オムライス', '洋', 'ご飯'], ['パスタ', '洋', '麺'], ['ピザ', '洋', '外食・出前'],
  ['ラーメン', '中', '麺', '外食・出前'], ['チャーハン', '中', 'ご飯'], ['餃子', '中'], ['麻婆豆腐', '中', 'ご飯'], ['回鍋肉', '中', 'ご飯'],
  ['焼き魚', '和', 'ご飯'], ['生姜焼き', '和', 'ご飯'], ['唐揚げ', '和', 'ご飯'], ['親子丼', '和', 'ご飯'], ['牛丼', '和', 'ご飯', '外食・出前'],
  ['うどん', '和', '麺'], ['そば', '和', '麺'], ['お寿司', '和', '外食・出前'], ['鍋', '和'], ['焼肉', '外食・出前'],
  ['とんかつ', '和', 'ご飯'], ['お好み焼き', '和'], ['ハンバーガー', '洋', '外食・出前'], ['サラダとスープ', '軽め'], ['おにぎり', '和', 'ご飯', '軽め'],
];
let lists = db.get('lists', null);
let history = db.get('history', []);
let opt = db.get('opt', { avoidDays: 3 });
let ui = db.get('ui', { list: null, tags: [] });
if (!lists) {
  lists = [
    { id: uid(), name: '晩ごはん', items: FOOD.map(([name, ...tags]) => ({ id: uid(), name, tags })) },
    { id: uid(), name: '休みの日なにする？', items: ['映画を見る', 'ゲーム', '買い物', '散歩', 'カフェ', '部屋の片づけ', 'おもちゃで遊ぶ', '昼寝'].map((name) => ({ id: uid(), name, tags: [] })) },
  ];
  db.set('lists', lists);
}
const save = () => { db.set('lists', lists); db.set('history', history); db.set('opt', opt); db.set('ui', ui); };
const curList = () => lists.find((l) => l.id === ui.list) || lists[0];
const tagsOf = (l) => [...new Set(l.items.flatMap((i) => i.tags))];

// 最近決めたものは出にくくする（重み 1 → 0.25）
function candidates() {
  const l = curList();
  const tags = (ui.tags || []).filter((t) => tagsOf(l).includes(t));
  const items = l.items.filter((i) => !tags.length || tags.some((t) => i.tags.includes(t)));
  return items.map((i) => {
    const last = history.find((h) => h.list === l.id && h.name === i.name);
    const recent = last && -daysUntil(last.date) < opt.avoidDays;
    return { ...i, w: recent ? 0.25 : 1, recent };
  });
}

// ===== ルーレット =====
const PALETTE = ['#f6c453', '#f08a4b', '#e85d75', '#b06fd0', '#5b8def', '#3fb6a8', '#7cc35b', '#f2a65a'];
let angle = 0; let spinning = false; let picked = null; let segs = [];
function drawWheel() {
  const c = $('#wheel'); if (!c) return;
  const size = Math.round(c.clientWidth * devicePixelRatio); if (size < 40) return; // 見えていないときは描かない
  c.width = c.height = size;
  const ctx = c.getContext('2d'); const r = size / 2;
  const total = segs.reduce((s, x) => s + x.w, 0) || 1;
  ctx.clearRect(0, 0, size, size);
  let a = angle - Math.PI / 2;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  if (!segs.length) {
    ctx.fillStyle = dark ? '#2b3633' : '#e6dfd3'; ctx.beginPath(); ctx.arc(r, r, r - 4, 0, Math.PI * 2); ctx.fill(); return;
  }
  segs.forEach((s, i) => {
    const sw = (s.w / total) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(r, r); ctx.arc(r, r, r - 4, a, a + sw); ctx.closePath();
    ctx.fillStyle = PALETTE[i % PALETTE.length]; ctx.globalAlpha = s.recent ? 0.45 : 1; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? '#111716' : '#fff'; ctx.lineWidth = size / 160; ctx.stroke();
    // 文字（細すぎるところは省く）
    if (sw > 0.12) {
      ctx.save(); ctx.translate(r, r); ctx.rotate(a + sw / 2);
      ctx.fillStyle = '#1f1a10'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const fs = Math.min(size / 20, (sw * r) / 2.2);
      ctx.font = `700 ${fs}px system-ui, "Hiragino Sans", "Yu Gothic UI", sans-serif`;
      const txt = s.name.length > 8 ? s.name.slice(0, 7) + '…' : s.name;
      ctx.fillText(txt, r - size / 22, 0); ctx.restore();
    }
    a += sw;
  });
  ctx.beginPath(); ctx.arc(r, r, size / 14, 0, Math.PI * 2); ctx.fillStyle = dark ? '#1a2220' : '#fff'; ctx.fill();
}
// 針（真上）が指している項目
function pointing() {
  const total = segs.reduce((s, x) => s + x.w, 0);
  let t = ((-angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * total;
  for (const s of segs) { if (t < s.w) return s; t -= s.w; }
  return segs[segs.length - 1];
}

function renderSpin() {
  const v = $('#view-spin');
  const l = curList();
  segs = candidates();
  const tags = tagsOf(l);
  v.innerHTML = `<div class="chips" style="margin-bottom:8px">${lists.map((x) => `<button class="chip ${x.id === l.id ? 'on' : ''}" data-list="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    ${tags.length ? `<div class="chips" style="margin-bottom:6px"><span class="small muted" style="align-self:center">しぼる：</span>${tags.map((t) => `<button class="chip ${(ui.tags || []).includes(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="wheel-wrap"><canvas id="wheel" aria-label="ルーレット"></canvas><div class="pointer"></div></div>
    <div class="result" id="result" aria-live="polite">${picked ? resultHtml(picked) : `<p class="small muted">${segs.length}個の候補から選びます${segs.some((s) => s.recent) ? `<br>うすい色は最近（${opt.avoidDays}日以内）食べたもの。出にくくしています` : ''}</p>`}</div>
    <button class="btn block spin" id="spin" ${segs.length < 2 ? 'disabled' : ''}>${segs.length < 2 ? '候補が2つ以上必要です' : 'まわす！'}</button>`;
  drawWheel();
  $$('[data-list]', v).forEach((b) => (b.onclick = () => { if (spinning) return; ui.list = b.dataset.list; ui.tags = []; picked = null; angle = 0; save(); renderSpin(); }));
  $$('[data-tag]', v).forEach((b) => (b.onclick = () => {
    if (spinning) return;
    const t = b.dataset.tag; ui.tags = (ui.tags || []).includes(t) ? ui.tags.filter((x) => x !== t) : [...(ui.tags || []), t];
    picked = null; save(); renderSpin();
  }));
  $('#spin').onclick = spin;
  bindResult();
}
function resultHtml(p) {
  return `<div class="small muted">今日は…</div><div class="name">${esc(p.name)}</div>
    <div class="row" style="justify-content:center;margin-top:8px"><button class="btn" id="decide">これにする！</button></div>`;
}
function bindResult() {
  const d = $('#decide'); if (!d) return;
  d.onclick = () => {
    history.unshift({ id: uid(), date: ymd(), list: curList().id, name: picked.name });
    history = history.slice(0, 500); save();
    toast(`「${picked.name}」に決定！記録しました`);
    picked = null; renderSpin();
  };
}
function spin() {
  if (spinning || segs.length < 2) return;
  spinning = true; picked = null;
  $('#result').innerHTML = '<div class="small muted">まわっています…</div>'; $('#spin').disabled = true;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduce ? 600 : 3800;
  const from = angle; const to = from + (reduce ? 2 : 6 + Math.random() * 3) * Math.PI * 2 + Math.random() * Math.PI * 2;
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    angle = from + (to - from) * (1 - Math.pow(1 - k, 4));
    drawWheel();
    if (k < 1) return requestAnimationFrame(step);
    spinning = false; picked = pointing();
    angle %= Math.PI * 2;
    $('#result').innerHTML = resultHtml(picked); $('#spin').disabled = false; $('#spin').textContent = 'もう一回';
    bindResult();
    navigator.vibrate?.(30);
  };
  requestAnimationFrame(step);
}
addEventListener('resize', () => { if (current === 'spin') drawWheel(); });

// ===== 候補 =====
function renderItems() {
  const v = $('#view-items');
  const l = curList();
  v.innerHTML = `<div class="chips" style="margin-bottom:10px">${lists.map((x) => `<button class="chip ${x.id === l.id ? 'on' : ''}" data-list="${x.id}">${esc(x.name)}</button>`).join('')}
      <button class="chip" id="newList">＋ルーレットを作る</button></div>
    <div class="card"><div class="row"><h3 class="grow">${esc(l.name)}（${l.items.length}）</h3>
      <button class="btn small ghost" id="renList">名前</button>${lists.length > 1 ? '<button class="btn small danger" id="delList">削除</button>' : ''}</div>
      <p class="tiny muted">タグはカンマ（、）で区切って入れます。ルーレット画面でタグごとにしぼれます。</p>
      <ul class="list">${l.items.map((i) => `<li class="item-row"><div class="main"><div class="title">${esc(i.name)}</div>
        <div class="tiny muted">${i.tags.map(esc).join('・') || 'タグなし'}</div></div>
        <button class="btn small ghost" data-edit="${i.id}">直す</button><button class="btn small danger" data-del="${i.id}" aria-label="削除">✕</button></li>`).join('')}</ul>
      <div class="field" style="margin-top:10px"><label>候補を追加</label>
        <div class="row"><input type="text" id="newName" placeholder="名前" style="flex:2;min-width:0"><input type="text" id="newTags" placeholder="タグ（和、麺）" style="flex:1;min-width:0">
        <button class="btn small" id="addItem">追加</button></div></div></div>
    <div class="card"><h3>最近のものを出にくくする</h3>
      <div class="row"><select id="avoid" style="flex:1">${[0, 1, 2, 3, 5, 7].map((n) => `<option value="${n}" ${n === opt.avoidDays ? 'selected' : ''}>${n ? `${n}日以内に決めたもの` : 'しない'}</option>`).join('')}</select></div>
      <p class="tiny muted">「これにする！」で決めたものは、しばらく当たりにくく（4分の1）なります。</p></div>
    <div class="card">${backupHtml()}</div>`;
  $$('[data-list]', v).forEach((b) => (b.onclick = () => { ui.list = b.dataset.list; ui.tags = []; picked = null; save(); renderItems(); }));
  $('#newList').onclick = () => {
    const n = (prompt('新しいルーレットの名前（例：お昼ごはん）') || '').trim(); if (!n) return;
    const x = { id: uid(), name: n, items: [] }; lists.push(x); ui.list = x.id; save(); renderItems();
  };
  $('#renList').onclick = () => { const n = (prompt('名前', l.name) || '').trim(); if (n) { l.name = n; save(); renderItems(); } };
  const dl = $('#delList');
  if (dl) dl.onclick = () => { if (!confirm(`「${l.name}」を削除しますか？`)) return; lists = lists.filter((x) => x !== l); ui.list = lists[0].id; save(); renderItems(); };
  const splitTags = (s) => s.split(/[、,，\s]+/).map((t) => t.trim()).filter(Boolean);
  $('#addItem').onclick = () => {
    const name = $('#newName').value.trim(); if (!name) return toast('名前を入れてください');
    if (l.items.some((i) => i.name === name)) return toast('同じ名前がもうあります');
    l.items.push({ id: uid(), name, tags: splitTags($('#newTags').value) }); save(); renderItems();
    $('#newName').focus();
  };
  $('#newName').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) $('#addItem').click(); };
  $$('[data-edit]', v).forEach((b) => (b.onclick = () => {
    const i = l.items.find((x) => x.id === b.dataset.edit);
    const n = prompt('名前', i.name); if (n == null) return;
    const t = prompt('タグ（、で区切る）', i.tags.join('、')); if (t == null) return;
    i.name = n.trim() || i.name; i.tags = splitTags(t); save(); renderItems();
  }));
  $$('[data-del]', v).forEach((b) => (b.onclick = () => { l.items = l.items.filter((x) => x.id !== b.dataset.del); save(); renderItems(); }));
  $('#avoid').onchange = (e) => { opt.avoidDays = Number(e.target.value); save(); };
  bindBackup(v, 'roulette', 'ルーレット', () => location.reload());
}

// ===== 食べた記録 =====
function renderHistory() {
  const v = $('#view-history');
  const l = curList();
  const hs = history.filter((h) => h.list === l.id);
  const count = {};
  hs.filter((h) => -daysUntil(h.date) < 30).forEach((h) => (count[h.name] = (count[h.name] || 0) + 1));
  const rank = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 10);
  v.innerHTML = `<div class="chips" style="margin-bottom:10px">${lists.map((x) => `<button class="chip ${x.id === l.id ? 'on' : ''}" data-list="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    ${rank.length ? `<div class="card"><h3>この30日でよく決まったもの</h3><div class="rank">${rank.map(([n, c], i) => `<span>${i + 1}. ${esc(n)}</span><b>${c}回</b>`).join('')}</div></div>` : ''}
    <div class="card"><h3>記録</h3>${hs.length ? `<ul class="list">${hs.slice(0, 60).map((h) => `<li><div class="main"><div class="title">${esc(h.name)}</div><div class="tiny muted">${fmtDate(h.date)}</div></div>
      <button class="btn small ghost" data-del="${h.id}" aria-label="削除">✕</button></li>`).join('')}</ul>` : '<p class="small muted">ルーレットで「これにする！」を押すと記録されます</p>'}</div>`;
  $$('[data-list]', v).forEach((b) => (b.onclick = () => { ui.list = b.dataset.list; ui.tags = []; picked = null; save(); renderHistory(); }));
  $$('[data-del]', v).forEach((b) => (b.onclick = () => { history = history.filter((h) => h.id !== b.dataset.del); save(); renderHistory(); }));
}

// ===== 起動 =====
let current = 'spin';
setupTabs((name) => { current = name; ({ spin: renderSpin, items: renderItems, history: renderHistory })[name](); });
renderSpin();
