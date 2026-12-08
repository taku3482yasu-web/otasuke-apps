import { $, $$, esc, uid, store, ymd, WEEK, toast, openSheet, closeSheet, setupTabs, backupHtml, bindBackup } from '../common/common.js';

// ===== 保存 =====
// games:  [{id, name, reset:'HH:MM', color}]
// tasks:  [{id, game, name, kind:'daily'|'weekly', weekday}]  weekday: 週の切りかえ曜日 (0=日〜6=土)
// done:   { taskId: 期間のキー }  … 今の期間のキーと同じならチェック済み（期間が変われば自然に外れる）
// events: [{id, game, name, end:'YYYY-MM-DDTHH:MM', memo, cleared}]
const db = store('daily');
const COLORS = ['#2a62c4', '#c2410c', '#15803d', '#9333ea', '#be185d', '#0e7490', '#a16207'];
let games = db.get('games', null);
let tasks = db.get('tasks', []);
let done = db.get('done', {});
let events = db.get('events', []);
if (!games) {
  // はじめて開いたとき：アークナイツを例として入れておく（設定から直せる）
  const g = { id: uid(), name: 'アークナイツ', reset: '04:00', color: COLORS[0] };
  games = [g];
  tasks = [
    ['デイリー任務', 'daily'], ['理性を使い切る', 'daily'], ['基地の回収', 'daily'], ['公開求人', 'daily'],
    ['ウィークリー任務', 'weekly'], ['殲滅作戦', 'weekly'],
  ].map(([name, kind]) => ({ id: uid(), game: g.id, name, kind, weekday: 1 }));
  db.set('games', games); db.set('tasks', tasks);
}
const save = () => { db.set('games', games); db.set('tasks', tasks); db.set('done', done); db.set('events', events); };
const gameOf = (id) => games.find((g) => g.id === id);

// ===== 期間の計算 =====
const resetMin = (g) => { const [h, m] = (g?.reset || '04:00').split(':').map(Number); return h * 60 + m; };
// 今の期間がはじまった日（リセット時刻より前なら前日あつかい）
function periodStart(task, now = new Date()) {
  const g = gameOf(task.game);
  const shifted = new Date(now.getTime() - resetMin(g) * 60e3);
  const d = new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate());
  if (task.kind === 'weekly') d.setDate(d.getDate() - ((d.getDay() - (task.weekday ?? 1) + 7) % 7));
  return d;
}
const periodKey = (task) => ymd(periodStart(task));
const isDone = (t) => done[t.id] === periodKey(t);
// 次にリセットされる時刻
function nextReset(task) {
  const s = periodStart(task);
  const n = new Date(s); n.setDate(n.getDate() + (task.kind === 'weekly' ? 7 : 1));
  n.setMinutes(resetMin(gameOf(task.game)));
  return n;
}
function leftLabel(ms) {
  if (ms <= 0) return '終了';
  const m = Math.floor(ms / 60e3); const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60);
  if (d >= 1) return `あと${d}日${h ? h + '時間' : ''}`;
  if (h >= 1) return `あと${h}時間${m % 60}分`;
  return `あと${m % 60}分`;
}
const endTime = (e) => new Date(e.end);
const fmtEnd = (e) => { const d = endTime(e); return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const evClass = (ms) => (ms <= 24 * 3600e3 ? 'soon' : ms <= 3 * 24 * 3600e3 ? 'near' : '');

// ===== 今日 =====
function renderToday() {
  const v = $('#view-today');
  const now = Date.now();
  const soon = events.filter((e) => !e.cleared && endTime(e) > now && endTime(e) - now <= 3 * 24 * 3600e3).sort((a, b) => endTime(a) - endTime(b));
  let html = '';
  if (soon.length) {
    html += `<div class="card"><h3>⏳ もうすぐ終わるイベント</h3>${soon.map((e) => {
      const ms = endTime(e) - now;
      return `<div class="ev ${evClass(ms)} tap" data-ev="${e.id}" style="margin-top:8px"><div class="row"><b class="grow">${esc(e.name)}</b><span class="left ${ms <= 24 * 3600e3 ? 'ng-text' : 'warn-text'}">${leftLabel(ms)}</span></div>
        <div class="tiny muted">${esc(gameOf(e.game)?.name || '')}・${fmtEnd(e)}まで</div></div>`;
    }).join('')}</div>`;
  }
  if (!games.length) html += '<div class="empty">「ゲームと設定」からゲームを追加してください</div>';
  let allDone = true; let any = false;
  games.forEach((g) => {
    const ts = tasks.filter((t) => t.game === g.id);
    if (!ts.length) { html += `<div class="card"><div class="game-head"><span class="dot" style="background:${g.color}"></span><b>${esc(g.name)}</b></div><p class="small muted">やることがまだありません。「ゲームと設定」から足せます。</p></div>`; return; }
    any = true;
    const daily = ts.filter((t) => t.kind === 'daily'); const weekly = ts.filter((t) => t.kind === 'weekly');
    const n = ts.filter(isDone).length; if (n < ts.length) allDone = false;
    const sec = (title, list) => list.length ? `<div class="tiny muted" style="margin-top:8px">${title}・${leftLabel(nextReset(list[0]) - now).replace('あと', 'リセットまで ')}</div>
      ${list.map((t) => `<label class="task ${isDone(t) ? 'done' : ''}"><input type="checkbox" data-task="${t.id}" ${isDone(t) ? 'checked' : ''}><span class="tname">${esc(t.name)}</span></label>`).join('')}` : '';
    html += `<div class="card"><div class="game-head"><span class="dot" style="background:${g.color}"></span><b class="grow">${esc(g.name)}</b><span class="small ${n === ts.length ? 'ok-text' : 'muted'}">${n}/${ts.length}</span></div>
      <div class="progress"><i style="width:${n / ts.length * 100}%"></i></div>
      ${sec('毎日', daily)}${sec(`毎週（${WEEK[weekly[0]?.weekday ?? 1]}曜に切りかえ）`, weekly)}</div>`;
  });
  if (any && allDone) html = '<div class="card allclear">🎉 今日のやることは全部おわり！おつかれさま</div>' + html;
  v.innerHTML = html;
  $$('[data-task]', v).forEach((c) => (c.onchange = () => {
    const t = tasks.find((x) => x.id === c.dataset.task);
    if (c.checked) done[t.id] = periodKey(t); else delete done[t.id];
    db.set('done', done); renderToday();
  }));
  $$('[data-ev]', v).forEach((el) => (el.onclick = () => openEventEditor(el.dataset.ev)));
}

// ===== イベント =====
function renderEvents() {
  const v = $('#view-events');
  const now = Date.now();
  const live = events.filter((e) => endTime(e) > now && !e.cleared).sort((a, b) => endTime(a) - endTime(b));
  const cleared = events.filter((e) => endTime(e) > now && e.cleared).sort((a, b) => endTime(a) - endTime(b));
  const past = events.filter((e) => endTime(e) <= now).sort((a, b) => endTime(b) - endTime(a));
  const card = (e) => {
    const ms = endTime(e) - now;
    return `<li class="tap" data-ev="${e.id}"><div class="main ev ${ms > 0 && !e.cleared ? evClass(ms) : ''}">
      <div class="row"><span class="title grow">${esc(e.name)}</span><span class="left ${ms > 0 && ms <= 24 * 3600e3 && !e.cleared ? 'ng-text' : ms > 0 && ms <= 3 * 24 * 3600e3 && !e.cleared ? 'warn-text' : 'muted'}">${e.cleared ? '完了' : leftLabel(ms)}</span></div>
      <div class="tiny muted"><span style="color:${gameOf(e.game)?.color || 'inherit'}">●</span> ${esc(gameOf(e.game)?.name || '')}・${fmtEnd(e)}まで${e.memo ? '・' + esc(e.memo) : ''}</div></div></li>`;
  };
  let html = `<p class="small muted" style="margin:0 4px 10px">終わる日時を入れておくと、近い順に並びます。残り3日でオレンジ、1日で赤。終わったら「完了」にできます。</p>`;
  html += live.length ? `<div class="card"><ul class="list">${live.map(card).join('')}</ul></div>` : '<div class="empty">開催中のイベントはありません。右上の「＋イベント」から足せます。</div>';
  if (cleared.length) html += `<h2>完了したもの</h2><div class="card"><ul class="list">${cleared.map(card).join('')}</ul></div>`;
  if (past.length) html += `<details class="card"><summary class="tap"><b>終わったイベント（${past.length}）</b></summary><ul class="list" style="margin-top:8px">${past.slice(0, 30).map(card).join('')}</ul>
    <button class="btn small danger" id="clearPast" style="margin-top:8px">終わったイベントを全部消す</button></details>`;
  v.innerHTML = html;
  $$('[data-ev]', v).forEach((el) => (el.onclick = () => openEventEditor(el.dataset.ev)));
  const cp = $('#clearPast');
  if (cp) cp.onclick = () => { if (!confirm('終わったイベントを全部消しますか？')) return; events = events.filter((e) => endTime(e) > Date.now()); save(); renderEvents(); };
}

function openEventEditor(id) {
  if (!games.length) return toast('先に「ゲームと設定」でゲームを追加してください');
  const e = id ? events.find((x) => x.id === id) : null;
  const def = new Date(Date.now() + 7 * 864e5); const g0 = games[0];
  const defEnd = `${ymd(def)}T${g0.reset || '04:00'}`;
  const box = openSheet(e ? 'イベントを直す' : 'イベントを追加', `
    <div class="field"><label>イベントの名前</label><input type="text" id="evName" value="${esc(e?.name || '')}" placeholder="例：〇〇イベント・限定ガチャ"></div>
    <div class="field"><label>ゲーム</label><select id="evGame">${games.map((g) => `<option value="${g.id}" ${g.id === e?.game ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
    <div class="field"><label>終わる日時</label><input type="datetime-local" id="evEnd" value="${esc(e?.end || defEnd)}"></div>
    <div class="field"><label>メモ</label><input type="text" id="evMemo" value="${esc(e?.memo || '')}" placeholder="ショップで交換するもの など"></div>
    ${e ? `<div class="field"><label><input type="checkbox" id="evCleared" ${e.cleared ? 'checked' : ''}> やることは全部すんだ（完了）</label></div>` : ''}
    <div class="row"><button class="btn" id="evSave">保存</button>${e ? '<button class="btn danger right" id="evDel">削除</button>' : ''}</div>
    <p class="tiny muted">入れたイベントは「楽しみカレンダー」にも出ます。</p>`);
  $('#evSave', box).onclick = () => {
    const name = $('#evName').value.trim(); const end = $('#evEnd').value;
    if (!name || !end) return toast('名前と終わる日時を入れてください');
    const vals = { name, game: $('#evGame').value, end, memo: $('#evMemo').value.trim(), cleared: e ? $('#evCleared').checked : false };
    if (e) Object.assign(e, vals); else events.push({ id: uid(), ...vals });
    save(); closeSheet(); renderCurrent(); toast('保存しました');
  };
  const del = $('#evDel', box);
  if (del) del.onclick = () => { if (!confirm('このイベントを削除しますか？')) return; events = events.filter((x) => x !== e); save(); closeSheet(); renderCurrent(); };
}
$('#addEvent').onclick = () => openEventEditor(null);

// ===== ゲームと設定 =====
const TEMPLATE = [['ログインボーナス', 'daily'], ['デイリー任務', 'daily'], ['スタミナを使い切る', 'daily'], ['施設・拠点の回収', 'daily'], ['ウィークリー任務', 'weekly'], ['週ごとのボス・高難度', 'weekly']];
function renderSettings() {
  const v = $('#view-settings');
  v.innerHTML = games.map((g) => {
    const ts = tasks.filter((t) => t.game === g.id);
    return `<div class="card"><div class="game-head"><span class="dot" style="background:${g.color}"></span><b class="grow">${esc(g.name)}</b>
        <button class="btn small ghost" data-editgame="${g.id}">ゲームを直す</button></div>
      <div class="tiny muted">毎日 ${esc(g.reset)} にリセット</div>
      <ul class="list" style="margin-top:6px">${ts.map((t) => `<li><div class="main">${esc(t.name)} <span class="badge">${t.kind === 'weekly' ? `毎週・${WEEK[t.weekday ?? 1]}曜` : '毎日'}</span></div>
        <button class="btn small ghost" data-edittask="${t.id}">直す</button></li>`).join('') || '<li class="small muted">やることがありません</li>'}</ul>
      <button class="btn small" data-addtask="${g.id}" style="margin-top:6px">＋やることを追加</button></div>`;
  }).join('') + `<button class="btn block ghost" id="addGame">＋ゲームを追加</button>
    <div class="card" style="margin-top:12px">${backupHtml()}</div>`;
  $$('[data-editgame]', v).forEach((b) => (b.onclick = () => openGameEditor(b.dataset.editgame)));
  $$('[data-edittask]', v).forEach((b) => (b.onclick = () => openTaskEditor(b.dataset.edittask)));
  $$('[data-addtask]', v).forEach((b) => (b.onclick = () => openTaskEditor(null, b.dataset.addtask)));
  $('#addGame').onclick = () => openGameEditor(null);
  bindBackup(v, 'daily', 'デイリー・イベント帳', () => location.reload());
}

function openGameEditor(id) {
  const g = id ? gameOf(id) : { name: '', reset: '04:00', color: COLORS[games.length % COLORS.length] };
  const box = openSheet(id ? 'ゲームを直す' : 'ゲームを追加', `
    <div class="field"><label>ゲームの名前</label><input type="text" id="gName" value="${esc(g.name)}"></div>
    <div class="field"><label>毎日リセットされる時刻</label><input type="time" id="gReset" value="${esc(g.reset)}"></div>
    <div class="field"><span class="label">色</span><div class="chips">${COLORS.map((c) => `<button class="chip ${c === g.color ? 'on' : ''}" data-color="${c}" style="background:${c};border-color:${c};width:34px;height:30px;${c === g.color ? 'outline:3px solid var(--ink)' : ''}" aria-label="色"></button>`).join('')}</div></div>
    ${!id ? `<div class="field"><span class="label">よくあるやることを入れる</span>${TEMPLATE.map(([n, k], i) => `<label class="task" style="border:0;padding:4px 0"><input type="checkbox" data-tpl="${i}" checked><span class="tname">${n}<span class="tiny muted">（${k === 'weekly' ? '毎週' : '毎日'}）</span></span></label>`).join('')}</div>` : ''}
    <div class="row"><button class="btn" id="gSave">保存</button>${id ? '<button class="btn danger right" id="gDel">削除</button>' : ''}</div>`);
  let color = g.color;
  $$('[data-color]', box).forEach((b) => (b.onclick = () => { color = b.dataset.color; $$('[data-color]', box).forEach((y) => { y.classList.toggle('on', y === b); y.style.outline = y === b ? '3px solid var(--ink)' : ''; }); }));
  $('#gSave', box).onclick = () => {
    const name = $('#gName').value.trim(); if (!name) return toast('名前を入れてください');
    const vals = { name, reset: $('#gReset').value || '04:00', color };
    if (id) Object.assign(g, vals);
    else {
      const n = { id: uid(), ...vals }; games.push(n);
      $$('[data-tpl]', box).filter((c) => c.checked).forEach((c) => { const [tn, k] = TEMPLATE[Number(c.dataset.tpl)]; tasks.push({ id: uid(), game: n.id, name: tn, kind: k, weekday: 1 }); });
    }
    save(); closeSheet(); renderCurrent(); toast('保存しました');
  };
  const del = $('#gDel', box);
  if (del) del.onclick = () => {
    if (!confirm(`「${g.name}」を削除しますか？\nやることとイベントも消えます。`)) return;
    games = games.filter((x) => x !== g); tasks = tasks.filter((t) => t.game !== id); events = events.filter((e) => e.game !== id);
    save(); closeSheet(); renderCurrent();
  };
}

function openTaskEditor(id, gameId) {
  const t = id ? tasks.find((x) => x.id === id) : { name: '', kind: 'daily', weekday: 1, game: gameId };
  const box = openSheet(id ? 'やることを直す' : 'やることを追加', `
    <div class="field"><label>やること</label><input type="text" id="tName" value="${esc(t.name)}"></div>
    <div class="field"><span class="label">くり返し</span><div class="chips"><button class="chip ${t.kind === 'daily' ? 'on' : ''}" data-kind="daily">毎日</button><button class="chip ${t.kind === 'weekly' ? 'on' : ''}" data-kind="weekly">毎週</button></div></div>
    <div class="field" id="wdField" ${t.kind === 'weekly' ? '' : 'hidden'}><label>週が切りかわる曜日</label><select id="tWd">${WEEK.map((w, i) => `<option value="${i}" ${i === (t.weekday ?? 1) ? 'selected' : ''}>${w}曜日</option>`).join('')}</select>
      <p class="tiny muted">その曜日の、ゲームのリセット時刻にチェックが外れます。</p></div>
    <div class="row"><button class="btn" id="tSave">保存</button>${id ? '<button class="btn danger right" id="tDel">削除</button>' : ''}</div>`);
  let kind = t.kind;
  $$('[data-kind]', box).forEach((b) => (b.onclick = () => { kind = b.dataset.kind; $$('[data-kind]', box).forEach((y) => y.classList.toggle('on', y === b)); $('#wdField').hidden = kind !== 'weekly'; }));
  $('#tSave', box).onclick = () => {
    const name = $('#tName').value.trim(); if (!name) return toast('名前を入れてください');
    const vals = { name, kind, weekday: Number($('#tWd').value) };
    if (id) { Object.assign(t, vals); delete done[t.id]; } else tasks.push({ id: uid(), game: t.game, ...vals });
    save(); closeSheet(); renderCurrent();
  };
  const del = $('#tDel', box);
  if (del) del.onclick = () => { tasks = tasks.filter((x) => x !== t); delete done[t.id]; save(); closeSheet(); renderCurrent(); };
}

// ===== 起動 =====
let current = 'today';
const renderCurrent = () => ({ today: renderToday, events: renderEvents, settings: renderSettings })[current]();
setupTabs((name) => { current = name; renderCurrent(); });
renderToday();
// 残り時間とリセットを1分ごとに更新（入力中のシートが開いているときは邪魔しない）
setInterval(() => { if (current !== 'settings' && $('#sheet')?.hidden !== false) renderCurrent(); }, 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && current !== 'settings') renderCurrent(); });
