'use strict';
// 公開用キー。表には直接触れず、pickle_* の関数だけを呼べる。
const API = 'https://nnuxjjwujahsrghxjvfc.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_e6pyvhbKlH3izzQAHpV5sQ_5wGcknii';
const HOME = location.origin + location.pathname;
const PARTS = ['朝（11時まで）', '昼（11時〜17時）', '夜（17時から）'], SHORT = ['朝', '昼', '夜'], END = [11, 17, 24], WD = '日月火水木金土';
const ERR = {
  nick_taken: 'そのニックネームは使われています。別の名前にしてください。', need_nick: 'ニックネームを入れてください。',
  need_name: 'グループ名を入れてください。', full: 'このグループは満員です（40人まで）。', closed: 'その時間はもう選べません。',
  not_matched: '人数が変わりました。今は重なっていません。', busy: '今日はこれ以上グループを作れません。明日もう一度お試しください。'
};
const app = document.getElementById('app'), toastEl = document.getElementById('toast');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const read = () => { try { return JSON.parse(localStorage.getItem('pickle.groups')) || {}; } catch { return {}; } };
const write = v => { try { localStorage.setItem('pickle.groups', JSON.stringify(v)); return true; } catch { return false; } };
let mem = read(), gid = null, token = null, b = null, mine = new Set(), week = 0, editing = null, pending = 0, chain = Promise.resolve(), tt, visit = 0;

function toast(s) { toastEl.textContent = s; toastEl.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('on'), 3500); }
async function rpc(fn, args) {
  let r;
  try { r = await fetch(API + 'pickle_' + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }); }
  catch { throw new Error('offline'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j && j.message || 'error');
  return j;
}
const say = e => toast(ERR[e.message] || 'つながりませんでした。電波のよい所でもう一度お試しください。');

const num = s => Date.parse(s + 'T00:00:00Z') / 864e5, iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
const dd = s => new Date(s + 'T00:00:00Z'), label = (d, p) => `${dd(d).getUTCMonth() + 1}/${dd(d).getUTCDate()}（${WD[dd(d).getUTCDay()]}）${SHORT[p]}`;
const over = (d, p) => d < b.today || d === b.today && b.hour >= END[p];
// openExternalBrowser=1 はLINEの中ではなく、ふだんのブラウザーで開くための指定
const invite = () => HOME + '?openExternalBrowser=1#g=' + gid;
const lineUrl = t => 'https://line.me/R/share?text=' + encodeURIComponent(t);
const inviteText = () => 'ピックルボールをやりたいとき用のページです。\n行ける時間を入れておくと、2人以上重なった時間だけ出ます。返信はいりません。\n' + invite();

async function copy(t, done) { try { await navigator.clipboard.writeText(t); toast(done); } catch { toast('コピーできませんでした。'); } }
function remember(id, t, name) { mem = Object.assign(read(), { [id]: { t, name } }); if (!write(mem)) toast('この端末に保存できません。「自分用リンク」を控えてください。'); }
function forget(id) { mem = read(); delete mem[id]; write(mem); }

/* 画面 */
function startView() {
  const gs = Object.entries(mem);
  app.innerHTML = `<main><h1>ピックルやりたい</h1><p>仲間で同じページを使います。行ける時間を入れておくと、2人以上重なった時間だけ見えます。</p>
  ${gs.length ? `<div class="groups">${gs.map(([id, g]) => `<a class="btn" href="#g=${esc(id)}">${esc(g.name || 'グループ')}を開く</a>`).join('')}</div>` : ''}</main>
  <section class="panel"><div class="w"><h2>グループを作る</h2><form id="create">
  <label for="gname">グループ名</label><input id="gname" maxlength="24" required placeholder="例：トーランスのピックル仲間" autocomplete="off">
  <label for="nick">自分のニックネーム</label><input id="nick" maxlength="12" required placeholder="例：ナオ" autocomplete="off">
  <p class="small">本名や電話番号は入れないでください。</p><button>作る</button></form></div></section>`;
}
function joinView(name) {
  app.innerHTML = `<main><h1>${esc(name)}</h1><p>ピックルボールをやりたいとき用のページです。行ける時間を入れておくと、2人以上重なった時間だけ見えます。返信はいりません。</p></main>
  <section class="panel"><div class="w"><h2>ニックネームだけで使えます</h2><form id="join"><label for="nick">ニックネーム</label>
  <input id="nick" maxlength="12" required placeholder="例：たか" autocomplete="off">
  <p class="small">登録やパスワードはありません。本名や電話番号は入れないでください。</p><button>使ってみる</button></form></div></section>${how()}`;
}
const how = x => `<footer class="w"><h2>気を使わない仕組み</h2><ul><li>自分だけが選んだ時間は、ほかの人には見えません。</li><li>誰が見たか、誰が入れていないかは表示しません。</li><li>「行ける」は予定の約束ではありません。決めたら「行く」を押します。</li><li>過ぎた時間は表示から消えます。180日使われないグループは、次に誰かがグループを作るときに消えます。</li><li>リンクを知っている人は誰でも参加できます。</li></ul>${x || ''}</footer>`;
function messageView(h, p, retry) { app.innerHTML = `<main><h1>${esc(h)}</h1><p>${esc(p)}</p>${retry ? '<button data-a="retry">もう一度</button>' : '<a class="btn" href="#">最初の画面へ</a>'}</main>`; }

function boardView() {
  app.innerHTML = `<main><h1 id="gn"></h1><div id="list" aria-live="polite"></div><h2>行ける時間にボールを置く</h2>
  <div class="tabs"><button type="button" data-a="week" data-w="0">今日から7日</button><button type="button" data-a="week" data-w="1">その次の7日</button></div>
  <div class="court" id="court"></div><div class="bar"><span id="count"></span><button type="button" class="text" data-a="same" id="same">前の7日と同じ時間を入れる</button></div></main>
  <section class="panel"><div class="w"><h2>仲間を呼ぶ</h2><p>リンクをLINEグループに1回貼るだけです。</p><div class="acts">
  <a class="btn line" target="_blank" rel="noopener" href="${esc(lineUrl(inviteText()))}">LINEで送る</a><button type="button" data-a="invite">文とリンクをコピー</button></div></div></section>
  ${how(`<p class="small" id="menick"></p><div class="acts"><button type="button" class="ghost" data-a="mylink">自分用リンクをコピー</button><p class="small">別の端末で使うときや、ホーム画面に置くときは、自分用リンクを開いてください。あなたとして操作できるので、人には送らないでください。</p>
  <button type="button" class="ghost" data-a="leave">このグループから抜ける</button><a class="btn ghost" href="#">ほかのグループ</a></div>`)}`;
  paint();
}
function paint() {
  if (!b || !document.getElementById('court')) return;
  document.getElementById('gn').textContent = b.name;
  document.getElementById('menick').textContent = 'あなたのニックネーム：' + b.nick;
  document.querySelectorAll('.tabs button').forEach(t => t.setAttribute('aria-pressed', +t.dataset.w === week));
  const s = num(b.today) + week * 7, days = [0, 1, 2, 3, 4, 5, 6].map(i => iso(s + i)), cnt = {};
  b.matches.forEach(m => cnt[m.day + m.part] = m.who.length);
  const act = document.activeElement, fk = act && act.dataset ? act.dataset.k : null;
  document.getElementById('court').innerHTML = `<div class="days">${days.map(d => `<span>${WD[dd(d).getUTCDay()]}<b>${dd(d).getUTCDate()}</b></span>`).join('')}</div>` +
    PARTS.map((n, p) => `<div class="part">${n}</div><div class="row">${days.map(d => { const k = d + p, c = cnt[k];
      return `<button type="button" data-a="slot" data-k="${k}" aria-pressed="${mine.has(k)}" aria-label="${label(d, p)}${c ? '、' + c + '人' : ''}" ${over(d, p) ? 'disabled' : ''}><i></i>${c ? `<em>${c}</em>` : ''}</button>`; }).join('')}</div>`).join('');
  if (fk) { const f = document.querySelector(`[data-k="${fk}"]`); if (f) f.focus({ preventScroll: true }); }
  const n = days.reduce((a, d) => a + [0, 1, 2].filter(p => mine.has(d + p) && !over(d, p)).length, 0);
  document.getElementById('count').textContent = n ? `この7日で${n}つ選んでいます` : 'まだ選んでいません';
  document.getElementById('same').hidden = week === 0 || ![0, 1, 2, 3, 4, 5, 6].some(i => [0, 1, 2].some(p => mine.has(iso(num(b.today) + i) + p)));
  if (!editing) matches();
}
function matches() {
  const el = document.getElementById('list'); if (!el) return;
  const alone = b.mine.filter(x => x.going && !b.matches.some(m => m.day === x.day && m.part === x.part));
  const html = alone.map(x => `<div class="none"><p><b>${label(x.day, x.part)}</b>は、ほかの人の予定が変わって今は1人です。</p></div>`).join('') +
    (b.matches.length ? `<div class="matches">${b.matches.map(card).join('')}</div>` : alone.length ? '' : '<div class="none"><p>まだ重なった時間はありません。2人以上になると、ここに出ます。</p></div>');
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
}
function card(m) {
  const k = m.day + m.part, me = m.who.find(w => w.me), n = m.who.length, g = m.who.filter(w => w.going).length;
  const st = n === 2 ? '2人。シングルスができます' : n === 3 ? '3人。あと1人でダブルス' : n + '人。ダブルスができます';
  const plan = [m.time && m.time + 'から', m.place].filter(Boolean).join('、');
  const news = `ピックルボール、${label(m.day, m.part)}に${n}人重なっています。${plan ? '\n' + plan : ''}\n行ける人は、ページに入れておいてください。返信はいりません。\n${invite()}`;
  let cal = '';
  if (me && m.time) {
    const [h, i] = m.time.split(':').map(Number), a = new Date(num(m.day) * 864e5 + (h * 60 + i) * 6e4), f = x => x.toISOString().slice(0, 19).replace(/[-:]/g, '');
    cal = `<a class="btn ghost" target="_blank" rel="noopener" href="${esc('https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('ピックルボール') + '&dates=' + f(a) + '/' + f(new Date(+a + 72e5)) + '&location=' + encodeURIComponent(m.place))}">Google予定へ</a>`;
  }
  return `<article class="match"><h3>${label(m.day, m.part)}</h3><p>${st}${g ? `（行く ${g}人）` : ''}</p>${plan ? `<p>${esc(plan)}</p>` : ''}
  <ul class="who">${m.who.map(w => `<li class="${w.going ? 'g' : ''}">${esc(w.nick)}${w.going ? ' 行く' : ''}</li>`).join('')}</ul>
  ${editing === k ? `<form data-plan="${k}"><label for="ptime">始まる時間</label><input id="ptime" type="time" value="${esc(m.time)}"><label for="pplace">場所</label><input id="pplace" maxlength="40" value="${esc(m.place)}" placeholder="例：いつものコート" autocomplete="off"><div class="two"><button>みんなに表示</button><button type="button" class="ghost" data-a="cancel">やめる</button></div></form>`
    : `<div class="two">${me ? `<button type="button" data-a="going" data-m="${k}" data-on="${me.going ? '' : 1}">${me.going ? '「行く」を取り消す' : '行く'}</button><button type="button" class="ghost" data-a="edit" data-m="${k}">${plan ? '時間・場所を直す' : '時間・場所'}</button>` : `<button type="button" data-a="slot" data-k="${k}">自分も行ける</button>`}${cal}<a class="btn ghost" target="_blank" rel="noopener" href="${esc(lineUrl(news))}">LINEに貼る</a></div>`}</article>`;
}

/* 通信。操作は順番に送り、最後の返事だけを画面に反映する */
function accept(v, tk) { if (tk !== visit || pending) return; b = v; mine = new Set(v.mine.map(x => x.day + x.part)); if (mem[gid] && mem[gid].name !== v.name) remember(gid, token, v.name); paint(); }
function op(fn, args) {
  const tk = visit, a = Object.assign({ p_group: gid, p_token: token }, args); pending++;
  chain = chain.then(() => rpc(fn, a)).then(v => { pending--; accept(v, tk); }, e => { pending--; if (tk === visit) { say(e); refresh(); } });
  return chain;
}
async function refresh() {
  if (!b || pending || document.hidden) return;
  const tk = visit; try { accept(await rpc('view', { p_group: gid, p_token: token }), tk); } catch { /* 次の更新で取り直す */ }
}
function toggle(k, on) { const d = k.slice(0, 10), p = +k.slice(10); on ? mine.add(k) : mine.delete(k); paint(); return op('slot', { p_day: d, p_part: p, p_on: on }); }

async function route() {
  const tk = ++visit, q = new URLSearchParams(location.hash.slice(1)), id = q.get('g');
  b = null; editing = null; week = 0; gid = token = null; mem = read(); scrollTo(0, 0);
  if (!id) return startView();
  gid = id;
  if (/^[0-9a-f]{36}$/.test(q.get('t') || '')) remember(id, q.get('t'), (mem[id] || {}).name);
  token = mem[id] ? mem[id].t : null;
  try {
    const v = await rpc('view', { p_group: id, p_token: token }); if (tk !== visit) return;
    if (!token) return joinView(v.name);
    b = v; mine = new Set(v.mine.map(x => x.day + x.part)); remember(id, token, v.name); boardView();
  } catch (e) {
    if (tk !== visit) return;
    if (e.message === 'not_member') { forget(id); if (q.get('t')) history.replaceState(null, '', '#g=' + id); return route(); }
    if (e.message === 'no_group') { forget(id); return messageView('グループが見つかりません', 'リンクが途中で切れているか、グループがなくなっています。'); }
    messageView('つながりませんでした', '電波のよい所でもう一度お試しください。', true);
  }
}

app.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, btn = f.querySelector('button'), v = i => document.getElementById(i).value;
  if (f.dataset.plan) { const k = f.dataset.plan, a = { p_day: k.slice(0, 10), p_part: +k.slice(10), p_time: v('ptime'), p_place: v('pplace') }; editing = null; matches(); return op('plan', a); }
  btn.disabled = true;
  try {
    const r = f.id === 'create' ? await rpc('create', { p_name: v('gname'), p_nick: v('nick'), p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) : await rpc('join', { p_group: gid, p_nick: v('nick') });
    remember(r.group, r.token, f.id === 'create' ? v('gname') : ''); 
    if (location.hash === '#g=' + r.group) route(); else location.hash = 'g=' + r.group;
  } catch (x) { say(x); btn.disabled = false; }
});
app.addEventListener('click', async e => {
  const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a, k = t.dataset.m;
  if (a === 'slot') toggle(t.dataset.k, !mine.has(t.dataset.k));
  else if (a === 'week') { week = +t.dataset.w; paint(); }
  else if (a === 'same') { const s = num(b.today); for (let i = 0; i < 7; i++) for (let p = 0; p < 3; p++) if (mine.has(iso(s + i) + p) && !mine.has(iso(s + i + 7) + p)) toggle(iso(s + i + 7) + p, true); }
  else if (a === 'going') { t.disabled = true; op('going', { p_day: k.slice(0, 10), p_part: +k.slice(10), p_on: !!t.dataset.on }); }
  else if (a === 'edit') { editing = k; matches(); const i = document.getElementById('ptime'); if (i) i.focus(); }
  else if (a === 'cancel') { editing = null; matches(); }
  else if (a === 'invite') copy(inviteText(), 'コピーしました。LINEグループに貼ってください。');
  else if (a === 'mylink') copy(HOME + '?openExternalBrowser=1#g=' + gid + '&t=' + token, '自分用リンクをコピーしました。');
  else if (a === 'retry') route();
  else if (a === 'leave') {
    if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = '本当に抜ける（入れた時間も消えます）'; setTimeout(() => { delete t.dataset.sure; t.textContent = 'このグループから抜ける'; }, 5000); return; }
    const id = gid; try { await chain; await rpc('leave', { p_group: id, p_token: token }); forget(id); location.hash = ''; toast('グループから抜けました。'); } catch (x) { say(x); }
  }
});
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 20000);
route();
