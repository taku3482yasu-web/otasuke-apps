import {
  $, $$, esc, uid, yen, store, readRaw, ymd, ym, fmtDate, fmtMonth, toast, openSheet, closeSheet, setupTabs,
  loadRiderToys, riderThumb, RIDER_TOY_URL,
} from '../common/common.js';

// ===== 保存 =====
// manual: 自分で足したおもちゃ [{id, name, price, date}]
// info:   キーごとの「買ったあと」の記録 { 'r:<図鑑のid>' | 'm:<id>': {arrived, place, box, state, paid, pay, memo, photo} }
// places: 置き場所の名前の一覧
// 写真は IndexedDB（localStorage は 5MB ほどしかないため）
const db = store('toybox');
let manual = db.get('manual', []);
let info = db.get('info', {});
let places = db.get('places', ['リビングの棚', '飾り棚', '押し入れ']);
const saveManual = () => db.set('manual', manual);
const saveInfo = () => db.set('info', info);
const savePlaces = () => db.set('places', places);

const BOX = { keep: '箱あり', none: '箱なし', trash: '箱は処分' };
const STATE = { sealed: '未開封', opened: '開封済み', display: '飾ってる', stored: 'しまってある' };

// ===== 写真（IndexedDB） =====
const idb = new Promise((res, rej) => {
  const r = indexedDB.open('otasuke-toybox', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function photoOp(mode, fn) {
  const d = await idb;
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', mode); const req = fn(tx.objectStore('photos'));
    tx.oncomplete = () => res(req?.result); tx.onerror = () => rej(tx.error);
  });
}
const getPhoto = (k) => photoOp('readonly', (s) => s.get(k)).catch(() => null);
const putPhoto = (k, blob) => photoOp('readwrite', (s) => s.put(blob, k));
const delPhoto = (k) => photoOp('readwrite', (s) => s.delete(k));
const urlCache = new Map();
async function photoUrl(k) {
  if (urlCache.has(k)) return urlCache.get(k);
  const b = await getPhoto(k); const u = b ? URL.createObjectURL(b) : null;
  urlCache.set(k, u); return u;
}
// 長い辺 800px の JPEG に縮める
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('画像を読めませんでした');
  const s = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
}

// ===== 一覧のもと =====
let riderToys = null; // 図鑑の list.json（読めなければ null）
let riderMap = new Map();
function items() {
  const own = readRaw('riderToy.own', []);
  const buys = readRaw('riderToy.buys', {});
  const fromRider = (Array.isArray(own) ? own : []).map(String).map((id) => {
    const t = riderMap.get(id); const b = buys[id] || {};
    return {
      key: 'r:' + id, src: 'rider', name: t?.name || (riderToys ? '（図鑑から消えた商品）' : '読み込み中…'),
      price: b.price ?? t?.price ?? null, date: b.date || '', release: t?.releaseMonth || '', thumb: riderThumb(t), url: t?.url || '',
    };
  });
  const mine = manual.map((m) => ({ key: 'm:' + m.id, src: 'manual', id: m.id, name: m.name, price: m.price ?? null, date: m.date || '', release: '', thumb: '', url: '' }));
  return [...fromRider, ...mine].map((x) => ({ ...x, i: info[x.key] || {} }));
}
// 届いていない：届いた日が空で、発売月がまだ先のもの（または発売月がわからないもの）
const notArrived = (x) => !x.i.arrived;
const isFuture = (x) => x.release && x.release > ym();

// ===== 一覧 =====
let filter = 'all'; let q = '';
const FILTERS = { all: 'すべて', wait: 'まだ届いてない', noplace: '置き場所が未設定', box: '箱あり', display: '飾ってる' };
function renderList() {
  const v = $('#view-list');
  const all = items();
  const list = all.filter((x) => {
    if (q && !(x.name.includes(q) || (x.i.place || '').includes(q) || (x.i.memo || '').includes(q))) return false;
    if (filter === 'wait') return notArrived(x);
    if (filter === 'noplace') return !x.i.arrived ? false : !x.i.place;
    if (filter === 'box') return x.i.box === 'keep';
    if (filter === 'display') return x.i.state === 'display';
    return true;
  }).sort((a, b) => (b.i.arrived || b.date || '').localeCompare(a.i.arrived || a.date || ''));

  let html = `<input type="search" id="q" placeholder="名前・置き場所・メモで探す" value="${esc(q)}" style="margin-bottom:10px">
    <div class="chips" style="margin-bottom:12px">${Object.entries(FILTERS).map(([k, n]) => {
      const c = k === 'all' ? all.length : all.filter((x) => (k === 'wait' ? notArrived(x) : k === 'noplace' ? x.i.arrived && !x.i.place : k === 'box' ? x.i.box === 'keep' : x.i.state === 'display')).length;
      return `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${n} ${c}</button>`;
    }).join('')}</div>`;
  if (!all.length) {
    html += `<div class="card empty">まだ何もありません。<br><br>
      <a href="${RIDER_TOY_URL}">ライダーおもちゃ図鑑</a>で「持ってる」にした商品は、ここに自動で並びます。<br>
      ライダー以外のおもちゃは、右上の「＋追加」から入れられます。</div>`;
  } else if (!list.length) html += '<div class="empty">当てはまるものがありません</div>';
  else html += `<div class="card"><ul class="list">${list.map(row).join('')}</ul></div>`;
  v.innerHTML = html;
  $('#q').oninput = (e) => { q = e.target.value.trim(); renderList(); $('#q').focus(); $('#q').setSelectionRange(q.length, q.length); };
  $$('[data-f]', v).forEach((b) => (b.onclick = () => { filter = b.dataset.f; renderList(); }));
  bindRows(v);
}
function row(x) {
  const tags = [];
  if (!x.i.arrived) tags.push(`<span class="badge warn">${isFuture(x) ? fmtMonth(x.release) + '発売' : 'まだ届いてない'}</span>`);
  if (x.i.place) tags.push(`<span class="badge">⌂ ${esc(x.i.place)}</span>`);
  if (x.i.box) tags.push(`<span class="badge">${BOX[x.i.box]}</span>`);
  if (x.i.state) tags.push(`<span class="badge">${STATE[x.i.state]}</span>`);
  if (x.src === 'manual') tags.push('<span class="badge">自分で追加</span>');
  return `<li class="tap" data-key="${esc(x.key)}">
    <div class="thumb" data-photo="${esc(x.key)}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy">` : '🧸'}</div>
    <div class="main"><div class="title">${esc(x.name)}</div><div class="tags">${tags.join('')}</div></div><span class="muted">›</span></li>`;
}
function bindRows(root) {
  $$('[data-key]', root).forEach((li) => (li.onclick = () => openEditor(li.dataset.key)));
  // 自分で撮った写真があればそちらを出す
  $$('[data-photo]', root).forEach(async (el) => {
    const k = el.dataset.photo; if (!info[k]?.photo) return;
    const u = await photoUrl(k); if (u) el.innerHTML = `<img src="${u}" alt="">`;
  });
}

// ===== 編集 =====
async function openEditor(key) {
  const x = items().find((y) => y.key === key); if (!x) return;
  const i = { ...x.i };
  const m = x.src === 'manual' ? manual.find((y) => y.id === x.id) : null;
  const pu = i.photo ? await photoUrl(key) : null;
  const choose = (name, map, cur) => `<div class="seg">${Object.entries(map).map(([k, n]) =>
    `<button class="chip ${cur === k ? 'on' : ''}" data-${name}="${k}">${n}</button>`).join('')}</div>`;
  const box = openSheet(x.name, `
    ${pu ? `<img class="photo-big" src="${pu}" alt="撮った写真">` : x.thumb ? `<img class="photo-big" src="${esc(x.thumb)}" alt="">` : ''}
    <div class="row" style="margin:8px 0 14px"><label class="btn small ghost">${pu ? '写真を撮り直す' : '写真を追加'}<input type="file" accept="image/*" id="ePhoto" hidden></label>
      ${pu ? '<button class="btn small danger" id="ePhotoDel">写真を消す</button>' : ''}
      ${x.url ? `<a class="btn small ghost right" href="${esc(x.url)}" target="_blank" rel="noopener">商品ページ</a>` : ''}</div>
    ${m ? `<div class="field"><label>名前</label><input type="text" id="mName" value="${esc(m.name)}"></div>
      <div class="grid2"><div class="field"><label>値段（円）</label><input type="number" id="mPrice" min="0" value="${m.price ?? ''}"></div>
      <div class="field"><label>買った日</label><input type="date" id="mDate" value="${esc(m.date)}"></div></div>`
      : `<p class="small muted">${x.price != null ? yen(x.price) : '値段不明'}${x.date ? `・${fmtDate(x.date)}に買った` : ''}${x.release ? `・${fmtMonth(x.release)}発売` : ''}<br>値段と買った日はライダー図鑑の「買った記録」で直せます。</p>`}
    <div class="field"><label>届いた日</label><div class="row"><input type="date" id="eArr" value="${esc(i.arrived || '')}" class="grow" style="flex:1">
      <button class="btn small ghost" id="eToday">今日届いた</button></div></div>
    <div class="field"><label>置き場所</label><select id="ePlace"><option value="">未設定</option>${places.map((p) =>
      `<option ${p === i.place ? 'selected' : ''}>${esc(p)}</option>`).join('')}${i.place && !places.includes(i.place) ? `<option selected>${esc(i.place)}</option>` : ''}
      <option value="__new">＋新しい場所…</option></select></div>
    <div class="field"><span class="label">箱</span>${choose('box', BOX, i.box)}</div>
    <div class="field"><span class="label">状態</span>${choose('state', STATE, i.state)}</div>
    <div class="field"><label><input type="checkbox" id="ePaid" ${i.paid ? 'checked' : ''}> 支払いがすんだ</label>
      <input type="text" id="ePay" value="${esc(i.pay || '')}" placeholder="払い方（クレカ・コンビニ払い など）" style="margin-top:6px"></div>
    <div class="field"><label>メモ</label><textarea id="eMemo" placeholder="付属品・遊んだ感想など">${esc(i.memo || '')}</textarea></div>
    <div class="row"><button class="btn" id="eSave">保存</button>${m ? '<button class="btn danger right" id="eDel">削除</button>' : ''}</div>
    ${!m ? `<p class="tiny muted">一覧から消すときは、ライダー図鑑で「持ってる」を外してください。</p>` : ''}`);

  $$('[data-box]', box).forEach((b) => (b.onclick = () => { i.box = i.box === b.dataset.box ? '' : b.dataset.box; $$('[data-box]', box).forEach((y) => y.classList.toggle('on', y.dataset.box === i.box)); }));
  $$('[data-state]', box).forEach((b) => (b.onclick = () => { i.state = i.state === b.dataset.state ? '' : b.dataset.state; $$('[data-state]', box).forEach((y) => y.classList.toggle('on', y.dataset.state === i.state)); }));
  $('#eToday', box).onclick = () => { $('#eArr').value = ymd(); };
  $('#ePlace', box).onchange = (e) => {
    if (e.target.value !== '__new') return;
    const n = (prompt('新しい置き場所の名前') || '').trim();
    if (n && !places.includes(n)) { places.push(n); savePlaces(); }
    const sel = e.target;
    if (n) { const o = new Option(n, n, true, true); sel.add(o, sel.options.length - 1); } else sel.value = i.place || '';
  };
  const collect = () => {
    Object.assign(i, { arrived: $('#eArr').value, place: $('#ePlace').value === '__new' ? '' : $('#ePlace').value, paid: $('#ePaid').checked, pay: $('#ePay').value.trim(), memo: $('#eMemo').value.trim() });
    if (m) Object.assign(m, { name: $('#mName').value.trim() || m.name, price: $('#mPrice').value === '' ? null : Math.max(0, Math.round(Number($('#mPrice').value))), date: $('#mDate').value });
  };
  $('#ePhoto', box).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      collect(); const b = await shrink(f); await putPhoto(key, b);
      urlCache.delete(key); i.photo = true; info[key] = i; saveInfo(); if (m) saveManual();
      openEditor(key); renderCurrent(); toast('写真を保存しました');
    } catch (err) { toast(err.message || '写真を保存できませんでした'); }
  };
  const pd = $('#ePhotoDel', box);
  if (pd) pd.onclick = async () => {
    collect(); await delPhoto(key); urlCache.delete(key); i.photo = false; info[key] = i; saveInfo(); openEditor(key); renderCurrent();
  };
  $('#eSave', box).onclick = () => { collect(); info[key] = i; saveInfo(); if (m) saveManual(); closeSheet(); renderCurrent(); toast('保存しました'); };
  const del = $('#eDel', box);
  if (del) del.onclick = async () => {
    if (!confirm(`「${m.name}」を削除しますか？`)) return;
    manual = manual.filter((y) => y !== m); delete info[key]; await delPhoto(key).catch(() => {});
    saveManual(); saveInfo(); closeSheet(); renderCurrent();
  };
}

$('#addBtn').onclick = () => {
  const box = openSheet('おもちゃを追加', `
    <p class="small muted">ライダーのおもちゃは、<a href="${RIDER_TOY_URL}">ライダーおもちゃ図鑑</a>で「持ってる」にすると自動で入ります。ここではそれ以外のおもちゃを足せます。</p>
    <div class="field"><label>名前</label><input type="text" id="aName"></div>
    <div class="grid2"><div class="field"><label>値段（円）</label><input type="number" id="aPrice" min="0"></div>
      <div class="field"><label>買った日</label><input type="date" id="aDate" value="${ymd()}"></div></div>
    <button class="btn block" id="aSave">追加</button>`);
  $('#aSave', box).onclick = () => {
    const name = $('#aName').value.trim(); if (!name) return toast('名前を入れてください');
    const m = { id: uid(), name, price: $('#aPrice').value === '' ? null : Math.max(0, Math.round(Number($('#aPrice').value))), date: $('#aDate').value };
    manual.push(m); saveManual(); closeSheet(); renderCurrent(); openEditor('m:' + m.id);
  };
};

// ===== 置き場所 =====
function renderPlace() {
  const v = $('#view-place');
  const all = items().filter((x) => x.i.arrived || x.i.place);
  const groups = [...places, ...new Set(all.map((x) => x.i.place).filter((p) => p && !places.includes(p)))];
  let html = '<p class="small muted" style="margin:0 4px 10px">「あれ、どこにしまったっけ？」を探すときに。届いたものを置き場所ごとに並べます。</p>';
  groups.forEach((p) => {
    const l = all.filter((x) => x.i.place === p);
    html += `<details class="card" ${l.length ? '' : ''}><summary class="row place-row tap"><span class="grow"><b>⌂ ${esc(p)}</b></span><span class="count">${l.length}</span></summary>
      ${l.length ? `<ul class="list" style="margin-top:8px">${l.map(row).join('')}</ul>` : '<p class="small muted">まだ何も置いていません</p>'}</details>`;
  });
  const none = all.filter((x) => !x.i.place);
  if (none.length) html += `<details class="card" open><summary class="row tap"><span class="grow"><b class="warn-text">置き場所が未設定</b></span><span class="count">${none.length}</span></summary>
    <ul class="list" style="margin-top:8px">${none.map(row).join('')}</ul></details>`;
  if (!all.length) html += '<div class="empty">届いたおもちゃに置き場所を入れると、ここに並びます</div>';
  v.innerHTML = html;
  bindRows(v);
}

// ===== 支払い =====
function renderPay() {
  const v = $('#view-pay');
  const all = items();
  const unpaid = all.filter((x) => !x.i.paid);
  const paid = all.filter((x) => x.i.paid);
  const sum = (l) => l.reduce((s, x) => s + (x.price || 0), 0);
  const year = String(new Date().getFullYear());
  const thisYear = all.filter((x) => (x.date || x.i.arrived || '').startsWith(year));
  // 月ごと（買った日）
  const byMonth = {};
  all.forEach((x) => { const d = x.date || x.i.arrived; if (d) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + (x.price || 0); });
  const months = Object.keys(byMonth).sort().reverse().slice(0, 12);
  const max = Math.max(1, ...months.map((m) => byMonth[m]));
  v.innerHTML = `<div class="card"><div class="sum">
      <div><div class="k">まだ払ってない</div><div class="v ${unpaid.length ? 'warn-text' : ''}">${yen(sum(unpaid))}</div></div>
      <div><div class="k">${year}年に買った</div><div class="v">${yen(sum(thisYear))}</div></div>
      <div><div class="k">ぜんぶで</div><div class="v">${all.length}個</div></div></div></div>
    <h2>まだ払っていない（${unpaid.length}）</h2>
    <div class="card">${unpaid.length ? `<ul class="list">${unpaid.map((x) => `<li><div class="main"><div class="title">${esc(x.name)}</div>
      <div class="tiny muted">${x.price != null ? yen(x.price) : '値段不明'}${isFuture(x) ? `・${fmtMonth(x.release)}発売` : ''}${x.i.pay ? '・' + esc(x.i.pay) : ''}</div></div>
      <button class="btn small" data-paid="${esc(x.key)}">払った</button></li>`).join('')}</ul>` : '<p class="small muted">ぜんぶ払い終わっています</p>'}</div>
    ${months.length ? `<h2>月ごとに使ったお金</h2><div class="card"><div class="bars">${months.map((m) => `<div class="bar-row"><span>${m.slice(2).replace('-', '/')}</span>
      <div class="track"><div class="fill" style="width:${byMonth[m] / max * 100}%"></div></div><span>${yen(byMonth[m])}</span></div>`).join('')}</div>
      <p class="tiny muted">買った日（なければ届いた日）で数えています。</p></div>` : ''}
    <details class="card"><summary class="tap"><b>払い終わった（${paid.length}）</b></summary><ul class="list" style="margin-top:8px">${paid.map((x) => `<li><div class="main"><div class="title">${esc(x.name)}</div>
      <div class="tiny muted">${x.price != null ? yen(x.price) : ''}${x.i.pay ? '・' + esc(x.i.pay) : ''}</div></div>
      <button class="btn small ghost" data-unpaid="${esc(x.key)}">戻す</button></li>`).join('')}</ul></details>
    <p class="tiny muted">予約の支払い予定日は<a href="${RIDER_TOY_URL}">ライダー図鑑</a>の「支払い予定」でも見られます。</p>`;
  $$('[data-paid]', v).forEach((b) => (b.onclick = () => { const k = b.dataset.paid; info[k] = { ...(info[k] || {}), paid: true }; saveInfo(); renderPay(); toast('払ったにしました'); }));
  $$('[data-unpaid]', v).forEach((b) => (b.onclick = () => { const k = b.dataset.unpaid; info[k] = { ...(info[k] || {}), paid: false }; saveInfo(); renderPay(); }));
}

// ===== 設定 =====
function renderSettings() {
  const v = $('#view-settings');
  v.innerHTML = `<div class="card"><h3>置き場所</h3><ul class="list">${places.map((p, n) => `<li><div class="main">${esc(p)}</div>
      <button class="btn small ghost" data-up="${n}" ${n ? '' : 'disabled'} aria-label="上へ">↑</button>
      <button class="btn small ghost" data-ren="${n}">名前</button><button class="btn small danger" data-del="${n}">削除</button></li>`).join('')}</ul>
      <div class="row" style="margin-top:8px"><input type="text" id="newPlace" placeholder="新しい置き場所" style="flex:1"><button class="btn small" id="addPlace">追加</button></div></div>
    <div class="card"><h3>ライダーおもちゃ図鑑とのつながり</h3>
      <p class="small">${riderToys ? `図鑑のデータを読みました（${riderToys.length}商品）。` : '<span class="warn-text">図鑑のデータを読めませんでした。通信を確認してください。</span>'}
      図鑑で「持ってる」にした商品が ${readRaw('riderToy.own', []).length} 個あります。</p>
      <p class="tiny muted">図鑑と同じアドレス（github.io）の中なので、同じ端末・同じブラウザで開いたときだけつながります。</p></div>
    <div class="card"><h3>バックアップ</h3>
      <p class="small muted">記録はこの端末のブラウザに保存されています。写真もいっしょにファイルへ書き出せます。図鑑の「持ってる」は図鑑の設定で書き出してください。</p>
      <div class="row"><button class="btn small" id="bkOut">ファイルに書き出し</button>
      <label class="btn small ghost">ファイルから読み込み<input type="file" accept="application/json,.json" id="bkIn" hidden></label></div></div>`;
  $('#addPlace').onclick = () => { const n = $('#newPlace').value.trim(); if (!n || places.includes(n)) return; places.push(n); savePlaces(); renderSettings(); };
  $$('[data-up]', v).forEach((b) => (b.onclick = () => { const n = Number(b.dataset.up); [places[n - 1], places[n]] = [places[n], places[n - 1]]; savePlaces(); renderSettings(); }));
  $$('[data-ren]', v).forEach((b) => (b.onclick = () => {
    const old = places[Number(b.dataset.ren)]; const n = (prompt('新しい名前', old) || '').trim();
    if (!n || n === old) return;
    places[Number(b.dataset.ren)] = n; Object.values(info).forEach((i) => { if (i.place === old) i.place = n; });
    savePlaces(); saveInfo(); renderSettings();
  }));
  $$('[data-del]', v).forEach((b) => (b.onclick = () => {
    const p = places[Number(b.dataset.del)];
    const c = Object.values(info).filter((i) => i.place === p).length;
    if (!confirm(`「${p}」を削除しますか？${c ? `\nここに置いてある ${c} 個は「未設定」になります。` : ''}`)) return;
    places = places.filter((x) => x !== p); Object.values(info).forEach((i) => { if (i.place === p) i.place = ''; });
    savePlaces(); saveInfo(); renderSettings();
  }));
  $('#bkOut').onclick = exportAll;
  $('#bkIn').onchange = importAll;
}

const toDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
async function exportAll() {
  const photos = {};
  for (const k of Object.keys(info).filter((k) => info[k].photo)) { const b = await getPhoto(k); if (b) photos[k] = await toDataUrl(b); }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'otasuke-toybox', exportedAt: new Date().toISOString(), manual, info, places, photos })], { type: 'application/json' }));
  a.download = `おもちゃ買ったあと帳-${ymd()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importAll(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== 'otasuke-toybox') throw new Error();
    if (!confirm('今のデータを消して、ファイルの中身に置きかえます。よろしいですか？')) return;
    manual = j.manual || []; info = j.info || {}; places = j.places || places;
    await photoOp('readwrite', (s) => s.clear());
    for (const [k, d] of Object.entries(j.photos || {})) await putPhoto(k, await (await fetch(d)).blob());
    urlCache.clear(); saveManual(); saveInfo(); savePlaces(); renderCurrent(); toast('読み込みました');
  } catch { toast('このアプリのバックアップではないようです'); }
}

// ===== 起動 =====
let current = 'list';
const renderCurrent = () => ({ list: renderList, place: renderPlace, pay: renderPay, settings: renderSettings })[current]();
setupTabs((name) => { current = name; renderCurrent(); });
renderList();
loadRiderToys().then((l) => {
  riderToys = Array.isArray(l) ? l : null;
  riderMap = new Map((riderToys || []).map((t) => [String(t.id), t]));
  renderCurrent();
});
