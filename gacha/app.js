import { $, $$, esc, uid, yen, num, store, ymd, ym, fmtDate, fmtMonth, toast, openSheet, closeSheet, setupTabs, backupHtml, bindBackup, readRaw } from '../common/common.js';
import { findGame, buildInfo, pageByTitle, knownOf } from './gameinfo.js';

// ===== 保存 =====
// games: [{id, name, unit, perPull, pity, info, cands}]  unit=通貨の名前 perPull=1回に使う量 pity=天井(回・0はなし)
//   info=取ってきたゲームの情報（gameinfo.js の buildInfo）cands=ぴったりの記事がないときの候補
// logs:  [{id, date, game, pulls, hit, hitAt, hitName, yen, note, at}]
//   pulls=回した回数 hit=当たりが出た hitAt=何回目で出たか yen=課金した金額 at=記録した時刻(並び順用)
const db = store('gacha');
let games = db.get('games', null);
let logs = db.get('logs', []);
let budget = db.get('budget', 0);
let ui = db.get('ui', { game: null });
if (!games) {
  games = [{ id: uid(), name: 'アークナイツ', unit: '合成玉', perPull: 600, pity: 0 }];
  db.set('games', games);
}
const saveGames = () => db.set('games', games);
const saveLogs = () => db.set('logs', logs);
const saveUi = () => db.set('ui', ui);
const gameOf = (id) => games.find((g) => g.id === id);
const curGame = () => gameOf(ui.game) || games[0];

// ===== 計算 =====
const sorted = () => [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);

// 天井カウンター：最後に当たってから何回回したか。当たりまでにかかった回数の一覧も出す
function pityOf(gid) {
  let count = 0; const hits = [];
  for (const l of sorted()) {
    if (l.game !== gid || !l.pulls) continue;
    if (l.hit) {
      const at = Math.min(Math.max(1, l.hitAt || l.pulls), l.pulls);
      hits.push({ n: count + at, name: l.hitName, date: l.date });
      count = l.pulls - at;
    } else count += l.pulls;
  }
  return { count, hits };
}
function monthStats(month, gid = null) {
  const list = logs.filter((l) => l.date.startsWith(month) && (!gid || l.game === gid));
  return {
    yen: list.reduce((s, l) => s + (l.yen || 0), 0),
    pulls: list.reduce((s, l) => s + (l.pulls || 0), 0),
    hits: list.filter((l) => l.hit).length,
  };
}

// ===== 記録（ホーム） =====
let draft = null;
function newDraft() { return { pulls: 0, hit: false, hitAt: '', hitName: '', yen: '', date: ymd(), note: '' }; }

function renderHome() {
  const g = curGame();
  draft = draft || newDraft();
  const month = ym();
  const ms = monthStats(month);
  const p = pityOf(g.id);
  const v = $('#view-home');

  let html = `<div class="card"><div class="row"><h3 class="grow">${fmtMonth(month)}のまとめ</h3></div>
    <div class="sum">
      <div><div class="k">課金</div><div class="v">${yen(ms.yen)}</div></div>
      <div><div class="k">回した回数</div><div class="v">${num(ms.pulls)}回</div></div>
      <div><div class="k">当たり</div><div class="v">${ms.hits}回</div></div>
    </div>`;
  if (budget > 0) {
    const r = ms.yen / budget;
    html += `<div class="small" style="margin-top:10px">今月の予算 ${yen(budget)}：${ms.yen > budget
      ? `<span class="ng-text">${yen(ms.yen - budget)} オーバー</span>` : `あと <b>${yen(budget - ms.yen)}</b>`}</div>
      <div class="budget-track ${r > 1 ? 'over' : r >= 0.8 ? 'near' : ''}"><i style="width:${Math.min(100, r * 100)}%"></i></div>`;
  }
  html += '</div>';

  // ゲームの切りかえ
  html += `<div class="chips" style="margin:4px 0 12px">${games.map((x) =>
    `<button class="chip ${x.id === g.id ? 'on' : ''}" data-game="${x.id}">${esc(x.name)}</button>`).join('')}
    <button class="chip" data-addgame>＋ゲーム</button></div>`;

  // 天井カウンター
  html += `<div class="card"><h3>${esc(g.name)} の天井カウンター</h3><div class="pity">
    <div>最後の当たりから <span class="big-num">${num(p.count)}</span> 回</div>
    <div class="small muted">${g.pity ? `天井まであと <b class="${g.pity - p.count <= 10 ? 'warn-text' : ''}">${Math.max(0, g.pity - p.count)}</b> 回` : ''}</div>
    ${g.pity ? `<div class="meter ${g.pity - p.count <= 10 ? 'near' : ''}"><i style="width:${Math.min(100, p.count / g.pity * 100)}%"></i></div>` : ''}
    </div>
    <p class="tiny muted" style="margin:8px 0 0">${p.hits.length
      ? `当たりまで平均 <b>${Math.round(p.hits.reduce((s, h) => s + h.n, 0) / p.hits.length)}</b> 回（${p.hits.length}回の当たりから）`
      : '当たりを記録すると、当たりまでの平均回数が出ます'}${g.pity ? '' : '・天井の回数は設定タブで入れられます'}</p></div>`;

  html += infoCard(g);

  // 入力
  const cost = g.perPull ? draft.pulls * g.perPull : 0;
  html += `<div class="card"><h3>記録する</h3>
    <div class="field"><label>回した回数</label>
      <div class="row"><div class="counter">
        <button class="btn small ghost" data-add="-1" aria-label="1回へらす">−1</button>
        <output id="pullsOut">${draft.pulls}</output>
        <button class="btn small ghost" data-add="1">+1</button>
        <button class="btn small" data-add="10">+10</button></div>
        <button class="btn small ghost right" data-add="reset">0にする</button></div>
      ${cost ? `<div class="tiny muted">${esc(g.unit || '通貨')} ${num(cost)} 使用</div>` : ''}</div>
    <div class="field"><label><input type="checkbox" id="fHit" ${draft.hit ? 'checked' : ''}> 当たりが出た（目当て・最高レア）</label></div>
    ${draft.hit ? `<div class="grid2">
      <div class="field"><label>何回目で出た？</label><input type="number" id="fHitAt" min="1" inputmode="numeric" value="${esc(draft.hitAt)}" placeholder="${draft.pulls || 1}"></div>
      <div class="field"><label>出たキャラ・アイテム</label><input type="text" id="fHitName" value="${esc(draft.hitName)}"></div></div>
      <p class="tiny muted" style="margin:-6px 0 10px">10連の3回目で出たら「3」。空なら最後の回で出たことにします。</p>` : ''}
    <div class="grid2">
      <div class="field"><label>課金した金額（円）</label><input type="number" id="fYen" min="0" inputmode="numeric" value="${esc(draft.yen)}" placeholder="0"></div>
      <div class="field"><label>日付</label><input type="date" id="fDate" value="${esc(draft.date)}"></div></div>
    <div class="field"><label>メモ</label><input type="text" id="fNote" value="${esc(draft.note)}" placeholder="ピックアップ名など"></div>
    <button class="btn block" id="fSave">記録する</button></div>`;

  // 最近の記録
  const recent = sorted().reverse().slice(0, 5);
  if (recent.length) html += `<h2>最近の記録</h2><div class="card"><ul class="list">${recent.map(logRow).join('')}</ul></div>`;
  v.innerHTML = html;

  // 動き
  $$('[data-game]', v).forEach((b) => (b.onclick = () => { ui.game = b.dataset.game; saveUi(); renderHome(); }));
  $('[data-addgame]', v).onclick = () => openGameEditor(null);
  const sync = () => {
    draft.hitAt = $('#fHitAt')?.value ?? draft.hitAt; draft.hitName = $('#fHitName')?.value ?? draft.hitName;
    draft.yen = $('#fYen').value; draft.date = $('#fDate').value; draft.note = $('#fNote').value;
  };
  $$('[data-add]', v).forEach((b) => (b.onclick = () => {
    sync();
    const a = b.dataset.add;
    draft.pulls = a === 'reset' ? 0 : Math.max(0, draft.pulls + Number(a));
    renderHome();
  }));
  $('#fHit').onchange = (e) => { sync(); draft.hit = e.target.checked; renderHome(); };
  $('#fSave').onclick = () => {
    sync();
    const pulls = draft.pulls; const yenV = Math.max(0, Math.round(Number(draft.yen) || 0));
    if (!pulls && !yenV) return toast('回数か課金額を入れてください');
    if (draft.hit && !pulls) return toast('当たりを記録するときは回数も入れてください');
    const hitAt = Number(draft.hitAt);
    if (draft.hit && hitAt && hitAt > pulls) return toast(`何回目は ${pulls} 以下にしてください`);
    logs.push({
      id: uid(), at: Date.now(), game: g.id, date: draft.date || ymd(), pulls, yen: yenV, note: draft.note.trim(),
      hit: draft.hit, hitAt: draft.hit ? (hitAt || pulls) : 0, hitName: draft.hit ? draft.hitName.trim() : '',
    });
    saveLogs(); draft = newDraft(); renderHome();
    toast(yenV && pulls ? '記録しました' : yenV ? '課金を記録しました' : `${pulls}回を記録しました`);
  };
  bindLogRows(v);
  bindInfo(v, g);
  if (!g.info && !g.cands && !g.infoTried && navigator.onLine) fetchInfo(g);   // 前からあるゲームも、はじめて開いたときに取る
}

// ===== ゲームの情報（Wikipedia・Wikidata）とイベント =====
const loading = new Set();
async function fetchInfo(g, title = null) {
  if (loading.has(g.id)) return;
  loading.add(g.id); g.infoTried = true; rerenderHome();
  try {
    if (title) { const p = await pageByTitle(title); g.info = p ? await buildInfo(p) : null; delete g.cands; }
    else {
      const { page, cands } = await findGame(g.name);
      if (page) { g.info = await buildInfo(page); delete g.cands; }
      else { delete g.info; g.cands = cands; }
    }
  } catch { toast('ゲームの情報を取れませんでした（電波を確かめてください）'); }
  loading.delete(g.id); saveGames(); rerenderHome();
}
const rerenderHome = () => { if (current === 'home') renderHome(); };

const normName = (s) => String(s || '').toLowerCase().replace(/[\s・:：\-ー〜~『』「」]/g, '');
// デイリー帳に入れた、このゲームのまだ終わっていないイベント
function dailyEvents(g) {
  const dg = readRaw('otasuke.daily.games', []) || [];
  const names = [g.name, g.info?.title].map(normName).filter(Boolean);
  const ids = new Set(dg.filter((x) => { const n = normName(x.name); return names.some((m) => n && (n === m || n.includes(m) || m.includes(n))); }).map((x) => x.id));
  const now = new Date();
  return (readRaw('otasuke.daily.events', []) || []).filter((e) => ids.has(e.game) && !e.cleared && (!e.end || new Date(e.end) >= now))
    .sort((a, b) => (a.end || '9').localeCompare(b.end || '9'));
}
function leftText(end) {
  if (!end) return '';
  const ms = new Date(end) - new Date(); const d = Math.floor(ms / 86400e3); const h = Math.floor(ms / 3600e3);
  return d >= 1 ? `あと${d}日` : h >= 1 ? `あと${h}時間` : 'まもなく終了';
}

function infoCard(g) {
  const q = encodeURIComponent(g.info?.title || g.name);
  const links = [
    g.info?.official && `<a href="${esc(g.info.official)}" target="_blank" rel="noopener">公式サイト</a>`,
    g.info?.x && `<a href="https://x.com/${esc(encodeURIComponent(g.info.x))}" target="_blank" rel="noopener">公式 X（@${esc(g.info.x)}）</a>`,
    `<a href="https://x.com/search?q=${q}%20%E3%82%A4%E3%83%99%E3%83%B3%E3%83%88&f=live" target="_blank" rel="noopener">X で最新のイベントを探す</a>`,
    `<a href="https://www.google.com/search?q=${q}%20%E3%82%A4%E3%83%99%E3%83%B3%E3%83%88%20%E9%96%8B%E5%82%AC%E4%B8%AD&tbs=qdr:w" target="_blank" rel="noopener">開催中のイベントを検索（この1週間）</a>`,
    `<a href="https://www.youtube.com/results?search_query=${q}%20%E6%96%B0%E3%82%A4%E3%83%99%E3%83%B3%E3%83%88&sp=CAI%253D" target="_blank" rel="noopener">YouTube で新イベントの動画</a>`,
  ].filter(Boolean);
  let h = `<div class="card ginfo"><div class="row"><h3 class="grow">${esc(g.name)} の情報</h3>
    ${loading.has(g.id) ? '<span class="tiny muted">取得中…</span>' : '<button class="btn small ghost" data-info-reload>取り直す</button>'}</div>`;
  if (g.info) {
    const i = g.info;
    const meta = [i.dev && `開発：${esc(i.dev)}`, i.pub && `発売：${esc(i.pub)}`, i.release && `リリース：${esc(i.release.replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, d) => `${y}年${+mo}月${+d}日`).replace(/^(\d+)-(\d+)$/, (m, y, mo) => `${y}年${+mo}月`))}`].filter(Boolean);
    h += `<div class="ginfo-body">${i.thumb ? `<img src="${esc(i.thumb)}" alt="" loading="lazy">` : ''}<div>
      ${i.title !== g.name ? `<div class="tiny muted">Wikipedia「${esc(i.title)}」</div>` : ''}
      ${meta.length ? `<div class="tiny">${meta.join('<br>')}</div>` : ''}
      <p class="small">${esc(i.extract.length > 180 ? i.extract.slice(0, 180) + '…' : i.extract)}</p>
      <a class="tiny" href="${esc(i.url)}" target="_blank" rel="noopener">Wikipedia で続きを読む</a>
      <button class="btn small ghost" data-info-other style="margin-left:6px">違うゲームだった</button></div></div>`;
  } else if (g.cands?.length) {
    h += `<p class="small">ぴったりの記事が見つかりませんでした。この中にありますか？</p><ul class="list">${g.cands.map((c) =>
      `<li class="tap" data-info-pick="${esc(c.title)}"><div class="main"><div class="title">${esc(c.title)}</div><div class="tiny muted">${esc(c.snippet.slice(0, 60))}…</div></div><span class="muted">›</span></li>`).join('')}</ul>`;
  } else if (g.infoTried && !loading.has(g.id)) {
    h += '<p class="small muted">Wikipedia にこのゲームの記事が見つかりませんでした。下のリンクから調べられます。</p>';
  }
  const ev = dailyEvents(g);
  h += `<h3 style="margin-top:12px">直近のイベント</h3>${ev.length
    ? `<ul class="list">${ev.slice(0, 5).map((e) => `<li><div class="main"><div class="title">${esc(e.name)}</div>
        <div class="tiny muted">${e.end ? `${fmtDate(e.end.slice(0, 10))} ${e.end.slice(11, 16)} まで` : '終わりの日なし'}${e.memo ? '・' + esc(e.memo) : ''}</div></div>
        <span class="tiny ${e.end && new Date(e.end) - new Date() < 3 * 86400e3 ? 'warn-text' : 'muted'}">${leftText(e.end)}</span></li>`).join('')}</ul>`
    : '<p class="tiny muted">デイリー帳にこのゲームのイベントを入れると、ここに終わりが近い順に出ます。</p>'}
    <div class="ginfo-links">${links.join('')}<a href="../daily/">デイリー帳でイベントを入れる ›</a></div>
    <p class="tiny muted">ゲームの説明は Wikipedia・Wikidata から（CC BY-SA）。最新のイベントを自動で集めて配っている自由に使える情報源がないため、イベントは公式・X・検索で確かめてデイリー帳に入れる形です。</p></div>`;
  return h;
}
function bindInfo(v, g) {
  const r = $('[data-info-reload]', v); if (r) r.onclick = () => fetchInfo(g, g.info?.title || null);
  const o = $('[data-info-other]', v); if (o) o.onclick = async () => {
    const t = prompt('Wikipedia の記事の名前（空ならゲームの名前で探し直す）', '');
    if (t === null) return;
    if (t.trim()) fetchInfo(g, t.trim()); else { delete g.info; fetchInfo(g); }
  };
  $$('[data-info-pick]', v).forEach((li) => (li.onclick = () => fetchInfo(g, li.dataset.infoPick)));
}

function logRow(l) {
  const g = gameOf(l.game);
  const bits = [];
  if (l.pulls) bits.push(`${l.pulls}回`);
  if (l.yen) bits.push(`<b>${yen(l.yen)}</b>`);
  return `<li class="tap" data-log="${l.id}"><div class="main">
      <div class="title">${l.hit ? '<span class="badge warn">当たり</span> ' : ''}${bits.join('・')}${l.hitName ? `　${esc(l.hitName)}` : ''}</div>
      <div class="tiny muted">${fmtDate(l.date)}・${esc(g?.name || '削除したゲーム')}${l.note ? '・' + esc(l.note) : ''}</div>
    </div><span class="muted">›</span></li>`;
}
function bindLogRows(root) {
  $$('[data-log]', root).forEach((li) => (li.onclick = () => openLogEditor(li.dataset.log)));
}

function openLogEditor(id) {
  const l = logs.find((x) => x.id === id); if (!l) return;
  const box = openSheet('記録を直す', `
    <div class="field"><label>ゲーム</label><select id="eGame">${games.map((g) => `<option value="${g.id}" ${g.id === l.game ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
    <div class="grid2">
      <div class="field"><label>日付</label><input type="date" id="eDate" value="${esc(l.date)}"></div>
      <div class="field"><label>回数</label><input type="number" id="ePulls" min="0" value="${l.pulls}"></div>
      <div class="field"><label>課金（円）</label><input type="number" id="eYen" min="0" value="${l.yen || ''}"></div>
      <div class="field"><label>メモ</label><input type="text" id="eNote" value="${esc(l.note)}"></div></div>
    <div class="field"><label><input type="checkbox" id="eHit" ${l.hit ? 'checked' : ''}> 当たりが出た</label></div>
    <div class="grid2"><div class="field"><label>何回目で</label><input type="number" id="eHitAt" min="1" value="${l.hitAt || ''}"></div>
      <div class="field"><label>出たもの</label><input type="text" id="eHitName" value="${esc(l.hitName)}"></div></div>
    <div class="row"><button class="btn" id="eSave">保存</button><button class="btn danger right" id="eDel">削除</button></div>`);
  $('#eSave', box).onclick = () => {
    const pulls = Math.max(0, Math.round(Number($('#ePulls').value) || 0));
    const hit = $('#eHit').checked;
    Object.assign(l, {
      game: $('#eGame').value, date: $('#eDate').value || l.date, pulls, yen: Math.max(0, Math.round(Number($('#eYen').value) || 0)),
      note: $('#eNote').value.trim(), hit: hit && pulls > 0, hitAt: hit ? Math.min(pulls, Number($('#eHitAt').value) || pulls) : 0,
      hitName: hit ? $('#eHitName').value.trim() : '',
    });
    saveLogs(); closeSheet(); renderAll(); toast('直しました');
  };
  $('#eDel', box).onclick = () => {
    if (!confirm('この記録を削除しますか？')) return;
    logs = logs.filter((x) => x !== l); saveLogs(); closeSheet(); renderAll();
  };
}

// ===== 履歴 =====
let logFilter = '';
function renderLog() {
  const v = $('#view-log');
  const list = sorted().reverse().filter((l) => !logFilter || l.game === logFilter);
  const months = [...new Set(list.map((l) => l.date.slice(0, 7)))];
  let html = `<div class="chips" style="margin-bottom:12px"><button class="chip ${!logFilter ? 'on' : ''}" data-f="">すべて</button>${games.map((g) =>
    `<button class="chip ${logFilter === g.id ? 'on' : ''}" data-f="${g.id}">${esc(g.name)}</button>`).join('')}</div>`;
  if (!list.length) html += '<div class="empty">まだ記録がありません</div>';
  months.forEach((m) => {
    const s = monthStats(m, logFilter || null);
    html += `<h2>${fmtMonth(m)} <span class="small muted">${yen(s.yen)}・${num(s.pulls)}回</span></h2>
      <div class="card"><ul class="list">${list.filter((l) => l.date.startsWith(m)).map(logRow).join('')}</ul></div>`;
  });
  v.innerHTML = html;
  $$('[data-f]', v).forEach((b) => (b.onclick = () => { logFilter = b.dataset.f; renderLog(); }));
  bindLogRows(v);
}

// ===== グラフ =====
function renderGraph() {
  const v = $('#view-graph');
  if (!logs.length) { v.innerHTML = '<div class="empty">記録するとグラフが出ます</div>'; return; }
  const d = new Date(); const months = [];
  for (let i = 11; i >= 0; i--) months.push(ym(new Date(d.getFullYear(), d.getMonth() - i, 1)));
  const st = months.map((m) => ({ m, ...monthStats(m) }));
  const maxY = Math.max(1, ...st.map((s) => s.yen));
  const maxP = Math.max(1, ...st.map((s) => s.pulls));
  const bar = (label, val, max, text) => `<div class="bar-row"><span>${label}</span><div class="track"><div class="fill" style="width:${val / max * 100}%"></div></div><span>${text}</span></div>`;
  const yearAgo = months[0];
  const yearYen = st.reduce((s, x) => s + x.yen, 0);
  const allYen = logs.reduce((s, l) => s + (l.yen || 0), 0);

  let html = `<div class="card"><div class="sum">
      <div><div class="k">この12か月</div><div class="v">${yen(yearYen)}</div></div>
      <div><div class="k">月の平均</div><div class="v">${yen(yearYen / 12)}</div></div>
      <div><div class="k">今までの合計</div><div class="v">${yen(allYen)}</div></div></div></div>
    <div class="card"><h3>月ごとの課金</h3><div class="bars">${st.map((s) => bar(`${Number(s.m.slice(5))}月`, s.yen, maxY, yen(s.yen))).join('')}</div>
      ${budget ? `<p class="tiny muted">予算 ${yen(budget)}／月</p>` : ''}</div>
    <div class="card"><h3>月ごとの回した回数</h3><div class="bars">${st.map((s) => bar(`${Number(s.m.slice(5))}月`, s.pulls, maxP, `${num(s.pulls)}回`)).join('')}</div></div>`;

  // ゲームごと
  const per = games.map((g) => {
    const l = logs.filter((x) => x.game === g.id);
    const p = pityOf(g.id);
    return { g, yen: l.reduce((s, x) => s + (x.yen || 0), 0), pulls: l.reduce((s, x) => s + (x.pulls || 0), 0), p };
  }).filter((x) => x.yen || x.pulls);
  const maxG = Math.max(1, ...per.map((x) => x.yen));
  html += `<div class="card"><h3>ゲームごと（今までの合計）</h3><ul class="list">${per.map((x) => `<li><div class="main">
      <div class="title">${esc(x.g.name)}</div>
      <div class="tiny muted">${num(x.pulls)}回・当たり${x.p.hits.length}回${x.p.hits.length ? `・平均${Math.round(x.p.hits.reduce((s, h) => s + h.n, 0) / x.p.hits.length)}回で当たり` : ''}</div>
      <div class="track" style="margin-top:4px;height:8px;background:var(--surface-2);border-radius:6px;overflow:hidden"><div class="fill" style="width:${x.yen / maxG * 100}%;height:100%;background:var(--brand)"></div></div>
    </div><b>${yen(x.yen)}</b></li>`).join('')}</ul></div>`;

  // 当たりの記録
  const hitList = games.flatMap((g) => pityOf(g.id).hits.map((h) => ({ ...h, g }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  if (hitList.length) html += `<div class="card"><h3>当たりの記録</h3><ul class="list">${hitList.map((h) => `<li><div class="main">
    <div class="title">${esc(h.name || '当たり')}</div><div class="tiny muted">${fmtDate(h.date)}・${esc(h.g.name)}</div></div>
    <span class="${h.g.pity && h.n >= h.g.pity * 0.8 ? 'warn-text' : 'ok-text'}"><b>${h.n}</b>回目</span></li>`).join('')}</ul></div>`;
  html += `<p class="tiny muted">グラフの期間：${fmtMonth(yearAgo)}〜${fmtMonth(months[11])}</p>`;
  v.innerHTML = html;
}

// ===== 設定 =====
function renderSettings() {
  const v = $('#view-settings');
  v.innerHTML = `<div class="card"><h3>ゲーム</h3><ul class="list">${games.map((g) => `<li class="tap" data-edit="${g.id}"><div class="main">
      <div class="title">${esc(g.name)}</div>
      <div class="tiny muted">1回 = ${esc(g.unit || '通貨')} ${num(g.perPull)}${g.pity ? `・天井 ${g.pity}回` : '・天井なし'}</div></div><span class="muted">›</span></li>`).join('')}</ul>
      <button class="btn small ghost" id="sAdd">＋ゲームを追加</button></div>
    <div class="card"><h3>1か月の課金予算</h3>
      <div class="row"><input type="number" id="sBudget" min="0" inputmode="numeric" class="grow" value="${budget || ''}" placeholder="例：5000（空なら使わない）" style="flex:1">
      <button class="btn small" id="sBudgetSave">保存</button></div>
      <p class="tiny muted">予算の8割を超えるとオレンジ、超えると赤で表示します。</p></div>
    <div class="card">${backupHtml()}</div>`;
  $$('[data-edit]', v).forEach((li) => (li.onclick = () => openGameEditor(li.dataset.edit)));
  $('#sAdd').onclick = () => openGameEditor(null);
  $('#sBudgetSave').onclick = () => { budget = Math.max(0, Math.round(Number($('#sBudget').value) || 0)); db.set('budget', budget); toast('保存しました'); };
  bindBackup(v, 'gacha', 'ガチャ記録', () => location.reload());
}

function openGameEditor(id) {
  const g = id ? gameOf(id) : { name: '', unit: '', perPull: '', pity: '' };
  const box = openSheet(id ? 'ゲームを直す' : 'ゲームを追加', `
    <div class="field"><label>ゲームの名前</label><input type="text" id="gName" value="${esc(g.name)}"></div>
    <div class="grid2">
      <div class="field"><label>ガチャに使う通貨の名前</label><input type="text" id="gUnit" value="${esc(g.unit)}" placeholder="石・ジェムなど"></div>
      <div class="field"><label>1回に使う量</label><input type="number" id="gPer" min="0" value="${g.perPull || ''}" placeholder="例：600"></div></div>
    <div class="field"><label>天井の回数（ないなら空）</label><input type="number" id="gPity" min="0" value="${g.pity || ''}" placeholder="例：300"></div>
    <p class="tiny muted">天井はゲームやガチャによって違うので、自分の遊んでいるガチャに合わせて入れてください。</p>
    <p class="tiny ok-text" id="gKnown" hidden></p>
    <div class="row"><button class="btn" id="gSave">保存</button>${id && games.length > 1 ? '<button class="btn danger right" id="gDel">削除</button>' : ''}</div>`);
  // よく遊ばれているゲームなら、空の欄に目安を入れる
  $('#gName', box).onchange = () => {
    const k = knownOf($('#gName').value); if (!k) return;
    const filled = [];
    if (!$('#gUnit').value) { $('#gUnit').value = k.unit; filled.push('通貨'); }
    if (!$('#gPer').value) { $('#gPer').value = k.perPull; filled.push('1回の量'); }
    if (!$('#gPity').value && k.pity) { $('#gPity').value = k.pity; filled.push('天井'); }
    if (filled.length) { const n = $('#gKnown'); n.hidden = false; n.textContent = `${filled.join('・')}に目安を入れました（ガチャの種類で違うことがあるので確かめてください）`; }
  };
  $('#gSave', box).onclick = () => {
    const name = $('#gName').value.trim(); if (!name) return toast('名前を入れてください');
    const renamed = !id || g.name !== name;
    const vals = { name, unit: $('#gUnit').value.trim(), perPull: Math.max(0, Number($('#gPer').value) || 0), pity: Math.max(0, Math.round(Number($('#gPity').value) || 0)) };
    let target = g;
    if (id) Object.assign(g, vals); else { target = { id: uid(), ...vals }; games.push(target); ui.game = target.id; saveUi(); }
    if (renamed) { delete target.info; delete target.cands; delete target.infoTried; }
    saveGames(); closeSheet(); renderAll(); toast('保存しました');
    if (renamed) fetchInfo(target);
  };
  const del = $('#gDel', box);
  if (del) del.onclick = () => {
    const n = logs.filter((l) => l.game === id).length;
    if (!confirm(`「${g.name}」を削除しますか？${n ? `\nこのゲームの記録 ${n}件も消えます。` : ''}`)) return;
    games = games.filter((x) => x.id !== id); logs = logs.filter((l) => l.game !== id);
    saveGames(); saveLogs(); closeSheet(); renderAll();
  };
}

// ===== 起動 =====
let current = 'home';
function renderAll() {
  ({ home: renderHome, log: renderLog, graph: renderGraph, settings: renderSettings })[current]();
}
setupTabs((name) => { current = name; renderAll(); });
renderHome();
