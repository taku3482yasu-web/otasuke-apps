import {
  $, $$, esc, uid, store, readRaw, ymd, ym, parseYmd, fmtDate, fmtMonth, WEEK, daysUntil, untilLabel, toast,
  openSheet, closeSheet, setupTabs, backupHtml, bindBackup, loadRiderToys, RIDER_TOY_URL,
} from '../common/common.js';

// ===== 保存 =====
// items: 自分で入れた予定 [{id, date:'YYYY-MM-DD', title, cat, memo, url}]
// src:   ほかのアプリから取りこむか { rider: true, daily: true }
const db = store('calendar');
let items = db.get('items', []);
let src = db.get('src', { rider: true, daily: true });
const saveItems = () => db.set('items', items);

const CATS = {
  game: { label: 'ゲーム', color: '#2a62c4' },
  toy: { label: 'おもちゃ', color: '#c2410c' },
  movie: { label: '映画・番組', color: '#9333ea' },
  event: { label: 'おでかけ・イベント', color: '#15803d' },
  other: { label: 'その他', color: '#6b7280' },
};

// ===== ほかのアプリから =====
let riderToys = null;
// 1件 = {key, date?:'YYYY-MM-DD', month?:'YYYY-MM', title, cat, note, from, url, id?}
function allEntries() {
  const out = items.map((x) => ({ key: 'c:' + x.id, id: x.id, date: x.date, title: x.title, cat: x.cat, note: x.memo, url: x.url, from: 'mine' }));
  if (src.rider && riderToys) {
    const wish = new Set(readRaw('riderToy.wish', []).map(String));
    const own = new Set(readRaw('riderToy.own', []).map(String));
    for (const t of riderToys) {
      const id = String(t.id);
      if (!wish.has(id) && !own.has(id)) continue;
      const tag = own.has(id) ? '予約・持ってる' : 'ほしいもの';
      if (t.releaseMonth) out.push({ key: 'rr:' + id, month: t.releaseMonth, title: `${t.name} 発売`, cat: 'toy', note: tag, url: t.url, from: 'rider' });
      // 予約締切は、まだ持っていない「ほしいもの」で受付中のものだけ（締切なしの商品は 2999-01-01 などになっているので2年より先は出さない）
      if (!own.has(id) && t.preorderEnd && t.status !== '予約終了' && daysUntil(t.preorderEnd) < 730) out.push({ key: 'rp:' + id, date: t.preorderEnd, title: `${t.name} 予約締切`, cat: 'toy', note: 'ほしいもの', url: t.url, from: 'rider', deadline: true });
    }
  }
  if (src.daily) {
    const games = readRaw('otasuke.daily.games', []);
    const gname = (id) => games.find((g) => g.id === id)?.name || '';
    for (const e of readRaw('otasuke.daily.events', [])) {
      if (!e.end) continue;
      out.push({ key: 'd:' + e.id, date: e.end.slice(0, 10), time: e.end.slice(11, 16), title: `${e.name} 終了`, cat: 'game', note: gname(e.game) + (e.cleared ? '・完了' : ''), from: 'daily', deadline: !e.cleared });
    }
  }
  return out;
}

// ===== これから =====
function renderList() {
  const v = $('#view-list');
  const today = ymd(); const thisMonth = ym();
  const all = allEntries();
  const dated = all.filter((x) => x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  const monthly = all.filter((x) => x.month && x.month >= thisMonth);
  const months = [...new Set([...dated.map((x) => x.date.slice(0, 7)), ...monthly.map((x) => x.month)])].sort();

  let html = '';
  const next = dated[0];
  if (next) {
    const n = daysUntil(next.date);
    html += `<div class="card" style="text-align:center"><div class="small muted">次の楽しみ</div>
      <div style="font-size:18px;font-weight:800;margin:4px 0">${esc(next.title)}</div>
      <div><span class="big-num" style="color:var(--brand)">${n === 0 ? '今日！' : n === 1 ? '明日！' : `あと ${n} 日`}</span></div>
      <div class="small muted">${fmtDate(next.date)}${next.time ? ' ' + next.time : ''}</div></div>`;
  }
  if (!months.length) html += `<div class="card empty">これからの予定はまだありません。<br>右上の「＋予定」から、楽しみな日を入れてください。<br><br>
    <a href="${RIDER_TOY_URL}">ライダーおもちゃ図鑑</a>の「ほしいもの」「持ってる」や、デイリー・イベント帳のイベントも自動で出ます。</div>`;
  months.forEach((m) => {
    const md = monthly.filter((x) => x.month === m);
    const dd = dated.filter((x) => x.date.startsWith(m));
    html += `<h2>${fmtMonth(m)}</h2>`;
    if (md.length) html += `<div class="month-items"><b>この月のどこかで発売</b>${md.map((x) => `<div class="tap" data-key="${esc(x.key)}">・${esc(x.title.replace(/ 発売$/, ''))} <span class="tiny muted">${esc(x.note)}</span></div>`).join('')}</div>`;
    if (dd.length) html += `<div class="card"><ul class="list">${dd.map(row).join('')}</ul></div>`;
  });
  v.innerHTML = html;
  bindRows(v);
}
function row(x) {
  const d = parseYmd(x.date); const n = daysUntil(x.date);
  return `<li class="tap" data-key="${esc(x.key)}">
    <div class="when"><div class="d">${d.getMonth() + 1}/${d.getDate()}</div><div class="w">${WEEK[d.getDay()]}曜${x.time ? ' ' + x.time : ''}</div></div>
    <span class="cat" style="background:${CATS[x.cat]?.color || '#888'}"></span>
    <div class="main"><div class="title">${esc(x.title)}</div><div class="tiny muted">${esc(CATS[x.cat]?.label || '')}${x.note ? '・' + esc(x.note) : ''}${x.from !== 'mine' ? `・${x.from === 'rider' ? 'ライダー図鑑' : 'デイリー帳'}から` : ''}</div></div>
    <span class="cnt ${x.deadline && n <= 3 ? 'ng-text' : n <= 7 ? 'warn-text' : 'muted'}">${untilLabel(n)}</span></li>`;
}
function bindRows(root) { $$('[data-key]', root).forEach((el) => (el.onclick = () => openEntry(el.dataset.key))); }

function openEntry(key) {
  const x = allEntries().find((y) => y.key === key); if (!x) return;
  if (x.from === 'mine') return openEditor(x.id);
  openSheet(x.title, `<p>${x.date ? fmtDate(x.date, { year: true }) + (x.time ? ' ' + x.time : '') + `（${untilLabel(daysUntil(x.date))}）` : fmtMonth(x.month) + '発売'}</p>
    <p class="small muted">${esc(x.note)}<br>${x.from === 'rider' ? 'ライダーおもちゃ図鑑の「ほしいもの」「持ってる」から自動で出しています。' : 'デイリー・イベント帳のイベントから自動で出しています。'}</p>
    <div class="row">${x.url ? `<a class="btn small" href="${esc(x.url)}" target="_blank" rel="noopener">商品ページ</a>` : ''}
      <a class="btn small ghost" href="${x.from === 'rider' ? RIDER_TOY_URL : '../daily/'}">${x.from === 'rider' ? 'ライダー図鑑を開く' : 'デイリー帳を開く'}</a></div>`);
}

// ===== カレンダー =====
let calMonth = ym(); let selDay = ymd();
function renderCal() {
  const v = $('#view-cal');
  const all = allEntries();
  const [y, m] = calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1); const start = new Date(first); start.setDate(1 - first.getDay());
  const byDay = {};
  all.filter((x) => x.date).forEach((x) => (byDay[x.date] = byDay[x.date] || []).push(x));
  const today = ymd();
  let cells = WEEK.map((w, i) => `<div class="hd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = ymd(d); const list = byDay[k] || [];
    if (i >= 35 && d.getMonth() !== m - 1) break;
    cells += `<button class="day ${d.getMonth() !== m - 1 ? 'other' : ''} ${k === today ? 'today' : ''} ${k === selDay ? 'sel' : ''}" data-day="${k}">
      <span class="${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''}">${d.getDate()}</span>
      <span class="dots">${list.slice(0, 6).map((x) => `<i style="background:${CATS[x.cat]?.color || '#888'}"></i>`).join('')}</span></button>`;
  }
  const md = all.filter((x) => x.month === calMonth);
  const sel = (byDay[selDay] || []).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  v.innerHTML = `<div class="card"><div class="cal-head"><button class="btn small ghost" data-mv="-1" aria-label="前の月">‹</button><b>${fmtMonth(calMonth)}</b>
      <button class="btn small ghost" data-mv="1" aria-label="次の月">›</button><button class="btn small ghost" data-mv="0">今月</button></div>
      <div class="grid">${cells}</div>
      <div class="legend">${Object.values(CATS).map((c) => `<span><span class="cat" style="background:${c.color}"></span> ${c.label}</span>`).join('')}</div></div>
    ${md.length ? `<div class="month-items"><b>${Number(calMonth.slice(5))}月のどこかで発売</b>${md.map((x) => `<div class="tap" data-key="${esc(x.key)}">・${esc(x.title.replace(/ 発売$/, ''))}</div>`).join('')}</div>` : ''}
    <h2>${fmtDate(selDay)}</h2>
    <div class="card">${sel.length ? `<ul class="list">${sel.map(row).join('')}</ul>` : '<p class="small muted">予定はありません</p>'}
      <button class="btn small ghost" id="addOnDay" style="margin-top:6px">＋この日に予定を入れる</button></div>`;
  $$('[data-mv]', v).forEach((b) => (b.onclick = () => {
    const n = Number(b.dataset.mv);
    calMonth = n === 0 ? ym() : ym(new Date(y, m - 1 + n, 1));
    if (n === 0) selDay = ymd(); renderCal();
  }));
  $$('[data-day]', v).forEach((b) => (b.onclick = () => { selDay = b.dataset.day; if (!selDay.startsWith(calMonth)) calMonth = selDay.slice(0, 7); renderCal(); }));
  $('#addOnDay').onclick = () => openEditor(null, selDay);
  bindRows(v);
}

// ===== 予定の追加・編集 =====
function openEditor(id, date) {
  const x = id ? items.find((y) => y.id === id) : { date: date || ymd(), title: '', cat: 'game', memo: '', url: '' };
  const box = openSheet(id ? '予定を直す' : '楽しみな予定を追加', `
    <div class="field"><label>なにがある？</label><input type="text" id="iTitle" value="${esc(x.title)}" placeholder="例：新作ゲーム発売・映画公開"></div>
    <div class="field"><label>日付</label><input type="date" id="iDate" value="${esc(x.date)}"></div>
    <div class="field"><span class="label">種類</span><div class="chips">${Object.entries(CATS).map(([k, c]) => `<button class="chip ${k === x.cat ? 'on' : ''}" data-cat="${k}"><span class="cat" style="background:${c.color}"></span> ${c.label}</button>`).join('')}</div></div>
    <div class="field"><label>メモ</label><input type="text" id="iMemo" value="${esc(x.memo)}"></div>
    <div class="field"><label>リンク（あれば）</label><input type="url" id="iUrl" value="${esc(x.url)}" placeholder="https://"></div>
    <div class="row"><button class="btn" id="iSave">保存</button>${id ? '<button class="btn danger right" id="iDel">削除</button>' : ''}</div>`);
  let cat = x.cat;
  $$('[data-cat]', box).forEach((b) => (b.onclick = () => { cat = b.dataset.cat; $$('[data-cat]', box).forEach((y) => y.classList.toggle('on', y === b)); }));
  $('#iSave', box).onclick = () => {
    const title = $('#iTitle').value.trim(); const d = $('#iDate').value;
    if (!title || !d) return toast('なにがあるかと日付を入れてください');
    const url = $('#iUrl').value.trim();
    if (url && !/^https?:\/\//.test(url)) return toast('リンクは https:// から入れてください');
    const vals = { title, date: d, cat, memo: $('#iMemo').value.trim(), url };
    if (id) Object.assign(x, vals); else items.push({ id: uid(), ...vals });
    saveItems(); closeSheet(); selDay = d; calMonth = d.slice(0, 7); renderCurrent(); toast('保存しました');
  };
  const del = $('#iDel', box);
  if (del) del.onclick = () => { if (!confirm('この予定を削除しますか？')) return; items = items.filter((y) => y !== x); saveItems(); closeSheet(); renderCurrent(); };
}
$('#addBtn').onclick = () => openEditor(null, current === 'cal' ? selDay : ymd());

// ===== 設定 =====
function renderSettings() {
  const v = $('#view-settings');
  v.innerHTML = `<div class="card"><h3>自動で出すもの</h3>
      <label class="row" style="padding:6px 0"><input type="checkbox" data-src="rider" ${src.rider ? 'checked' : ''}> <span class="grow">ライダーおもちゃ図鑑の「ほしいもの」「持ってる」の発売月・予約締切</span></label>
      <label class="row" style="padding:6px 0"><input type="checkbox" data-src="daily" ${src.daily ? 'checked' : ''}> <span class="grow">デイリー・イベント帳のイベント終了日</span></label>
      <p class="tiny muted">${riderToys ? `図鑑のデータを読みました（${riderToys.length}商品）。` : '図鑑のデータを読めていません（通信を確認してください）。'}同じ端末・同じブラウザで使っているときだけつながります。</p></div>
    <div class="card"><h3>スマホのカレンダーに入れる</h3>
      <p class="small muted">これからの予定（自分で入れたもの・予約締切・イベント終了）を .ics ファイルにします。開くとスマホやGoogleのカレンダーに追加できます。</p>
      <button class="btn small" id="ics">.ics ファイルを作る</button></div>
    <div class="card">${backupHtml()}</div>`;
  $$('[data-src]', v).forEach((c) => (c.onchange = () => { src[c.dataset.src] = c.checked; db.set('src', src); }));
  $('#ics').onclick = exportIcs;
  bindBackup(v, 'calendar', '楽しみカレンダー', () => location.reload());
}
function exportIcs() {
  const today = ymd();
  const list = allEntries().filter((x) => x.date && x.date >= today);
  if (!list.length) return toast('これからの予定がありません');
  const escI = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//otasuke-apps//calendar//JA', 'CALSCALE:GREGORIAN'];
  for (const x of list) {
    const d = x.date.replace(/-/g, '');
    const nd = new Date(parseYmd(x.date)); nd.setDate(nd.getDate() + 1);
    lines.push('BEGIN:VEVENT', `UID:${x.key.replace(/[^a-z0-9]/gi, '')}-${d}@otasuke-apps`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${ymd(nd).replace(/-/g, '')}`, `SUMMARY:${escI(x.title + (x.time ? ' ' + x.time : ''))}`);
    if (x.note) lines.push(`DESCRIPTION:${escI(x.note)}`);
    if (x.url) lines.push(`URL:${x.url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = `楽しみカレンダー-${today}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`${list.length}件を書き出しました`);
}

// ===== 起動 =====
let current = 'list';
const renderCurrent = () => ({ list: renderList, cal: renderCal, settings: renderSettings })[current]();
setupTabs((name) => { current = name; renderCurrent(); });
renderList();
loadRiderToys().then((l) => { riderToys = Array.isArray(l) ? l : null; renderCurrent(); });
