/* Last Dragon — player IDs, friends, invites and join requests (peer to peer, no server of our own)
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const me = window.__acc?.me;
if (!me) return;                                   /* no account yet: choosing one reloads the page */
const MP = () => window.__mp;
const PREFIX = 'ld-u-', CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LIST = 'ld-friends-' + me.id, PENDING = 'ld-join';
const clean = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 18) || 'لاعب';
const tidy = s => String(s || '').toUpperCase().replace(/^\s*LD-?/, '').replace(/[^A-Z0-9]/g, '');
let friends = {};
try { friends = JSON.parse(localStorage.getItem(LIST)) || {}; } catch {}
const save = () => { try { localStorage.setItem(LIST, JSON.stringify(friends)); } catch {} };
const asked = new Set(), invited = new Set();      /* who I asked to be friends / to let me in */
let code = '', peer = null, online = false;
window.__friends = { get code() { return code; }, get online() { return online; }, open };

/* the same account always gets the same ID, and the ID does not give the email away */
async function makeCode() {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('last-dragon:' + me.id)));
  return Array.from(bytes.slice(0, 8), b => CHARS[b % CHARS.length]).join('');
}

/* ---------- connection ---------- */
function listen() {
  peer = new window.Peer(PREFIX + code, { debug: 0, config: window.__ice });
  peer.on('open', () => { online = true; draw(); });
  peer.on('connection', conn => {
    conn.on('data', msg => {
      if (!conn.peer.startsWith(PREFIX)) return;
      const reply = receive(conn.peer.slice(PREFIX.length), msg || {});
      try { conn.send(reply || { t: 'ok' }); } catch {}
    });
  });
  peer.on('disconnected', () => { online = false; setTimeout(() => { if (peer && !peer.destroyed) peer.reconnect(); }, 3000); });
  peer.on('error', err => {
    if (err.type === 'unavailable-id') { online = false; peer.destroy(); setTimeout(listen, 8000); draw(); }   /* open in another tab */
  });
}
/* send one message to a player; resolves with the answer, or null when they are not there */
function send(to, msg) {
  return new Promise(resolve => {
    if (!peer || !online) return resolve(null);
    const conn = peer.connect(PREFIX + to, { reliable: true });
    const done = answer => { clearTimeout(timer); resolve(answer); setTimeout(() => { try { conn.close(); } catch {} }, 500); };
    const timer = setTimeout(() => done(null), 20000);
    conn.on('open', () => conn.send({ ...msg, name: clean(window.__acc.me?.name) }));
    conn.on('data', done);
    conn.on('error', () => done(null));
  });
}

const hosting = () => { const m = MP(); return m?.active && m.isHost && m.roomCode ? m.roomCode : ''; };
function addFriend(id, name) { friends[id] = clean(name); save(); draw(); }

function receive(from, msg) {
  const name = clean(msg.name), friend = from in friends;
  if (friend && friends[from] !== name) { friends[from] = name; save(); }
  if (msg.t === 'ping') return friend ? { t: 'pong', name: clean(window.__acc.me?.name), hosting: !!hosting() } : null;
  if (msg.t === 'friend') {
    if (friend || asked.has(from)) { addFriend(from, name); send(from, { t: 'accept' }); return; }
    ask(`👋 ${name} (LD-${from}) عايز يضيفك صاحبه`, 'f' + from, () => { addFriend(from, name); send(from, { t: 'accept' }); });
  } else if (msg.t === 'accept' && asked.delete(from)) {
    addFriend(from, name); note(`✅ ${name} بقى من أصحابك`);
  } else if (msg.t === 'invite' && friend) {
    ask(`🐉 ${name} بيعزمك على غرفته`, 'i' + from, () => join(String(msg.room)));
  } else if (msg.t === 'request' && friend) {
    if (!hosting()) return { t: 'no', why: 'مش فاتح غرفة دلوقتي' };
    ask(`🚪 ${name} عايز يدخل غرفتك`, 'r' + from, () => {
      const room = hosting(); if (!room) return;
      MP().unban(from); send(from, { t: 'allow', room });
    }, () => send(from, { t: 'deny' }));
  } else if (msg.t === 'allow' && asked.delete('r' + from)) {
    join(String(msg.room));
  } else if (msg.t === 'deny' && asked.delete('r' + from)) {
    note(`${name} مقبلش الطلب دلوقتي`);
  }
}

function join(room) {
  room = tidy(room).slice(0, 10);
  const m = MP(); if (!m || !room) return;
  if (m.active) { if (m.roomCode === room || !confirm('تخرج من الغرفة اللي إنت فيها وتروح للتانية؟')) return; m.leaveRoom(); }
  close();
  if (document.getElementById('home')) return m.joinCode(room);
  sessionStorage.setItem(PENDING, room); location.reload();       /* in the open world: go to the menu first */
}

/* ---------- screens ---------- */
const css = document.createElement('style');
css.textContent = `#fr{position:fixed;inset:0;z-index:1350;display:none;overflow:auto;direction:rtl;text-align:center;color:#fff;background:#070b16f2;padding:16px;font-family:'DZ Cairo',system-ui,sans-serif}
  #fr>div{max-width:440px;margin:auto;display:flex;flex-direction:column;gap:10px}#fr h2{margin:4px 0;color:#ffd27a}#fr p{margin:0;font-size:12.5px;opacity:.8}
  #fr button,#fr input,#fr-btn,#fr-asks button{font:700 14px 'DZ Cairo',system-ui,sans-serif;color:#fff;border:1px solid #ffd68c55;border-radius:12px;padding:8px 14px;background:linear-gradient(#3a4e7c,#18223e);cursor:pointer}
  #fr input{background:#0a0f1e;text-align:center;direction:ltr;text-transform:uppercase;cursor:text}
  #fr .id{direction:ltr;font-size:24px;font-weight:800;letter-spacing:3px;color:#ffe29a;border:2px dashed #ffc24a;border-radius:14px;padding:8px}
  #fr .row{display:flex;align-items:center;gap:8px;background:#0a0f1ecc;border:1px solid #ffd68c33;border-radius:12px;padding:8px;text-align:right}
  #fr .row span{flex:1;min-width:0;overflow:hidden}#fr .row small{display:block;direction:ltr;text-align:right;opacity:.6}
  #fr-btn{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 46px);left:max(10px,env(safe-area-inset-left));z-index:1200;display:none;font-size:13px;padding:6px 14px;direction:rtl}
  #fr-asks{position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:1400;display:flex;flex-direction:column;gap:8px;width:min(360px,94vw);direction:rtl;color:#fff;font:700 14px 'DZ Cairo',system-ui,sans-serif;text-align:center}
  #fr-asks>div{background:#0b1428f5;border:2px solid #ffc24a;border-radius:14px;padding:10px}#fr-asks button{margin:6px 4px 0}#fr-asks .yes{background:linear-gradient(#ffa13a,#b8430f)}`;
document.head.appendChild(css);
const el = (tag, id) => { const e = document.createElement(tag); e.id = id; document.body.appendChild(e); return e; };
const box = el('div', 'fr'), btn = el('button', 'fr-btn'), asks = el('div', 'fr-asks');
btn.textContent = '👥 أصحابي';
btn.onclick = open;
const status = {};                                  /* id -> offline | online | hosting */

function ask(text, key, yes, no) {
  asks.querySelector(`[data-key="${key}"]`)?.remove();
  const card = document.createElement('div'); card.dataset.key = key;
  card.innerHTML = `${text}<br><button class="yes">موافق</button><button>لا</button>`;
  const [ok, cancel] = card.querySelectorAll('button');
  ok.onclick = () => { card.remove(); yes(); };
  cancel.onclick = () => { card.remove(); no?.(); };
  asks.appendChild(card);
  setTimeout(() => card.remove(), 60000);
}
function note(text) {
  const card = document.createElement('div'); card.textContent = text; asks.appendChild(card);
  setTimeout(() => card.remove(), 4500);
}

function draw() {
  if (box.style.display !== 'block') return;
  const typed = box.querySelector('input')?.value || '';
  const room = hosting(), ids = Object.keys(friends);
  const label = { offline: '⚫ مش فاتح اللعبة', online: '🟢 أونلاين', hosting: '🟢 فاتح غرفة' };
  box.innerHTML = `<div><h2>👥 أصحابي</h2><p>الـ ID بتاعك (ابعته لأصحابك):</p>
    <div class="id">LD-${code}</div><button data-do="copy">📋 نسخ</button>
    <p>${online ? 'متصل ✅' : 'بيتصل… (لو اللعبة مفتوحة في تاب تاني اقفله)'}</p>
    <input placeholder="LD-XXXXXXXX" maxlength="12" value="${tidy(typed)}"><button data-do="add">➕ ضيف صاحب</button>
    ${ids.map(id => `<div class="row"><span>${clean(friends[id])} · ${label[status[id]] || '…'}<small>LD-${id}</small></span>
      ${room ? `<button data-do="invite" data-id="${id}">${invited.has(id) ? 'اتبعتت ✓' : 'اعزمه'}</button>` : status[id] === 'hosting' ? `<button data-do="request" data-id="${id}">اطلب تدخل</button>` : ''}
      <button data-do="remove" data-id="${id}">🗑️</button></div>`).join('') || '<p>لسه مضفتش حد.</p>'}
    <p>الدعوة والطلب بيوصلوا لما إنتوا الاتنين تكونوا فاتحين اللعبة.</p>
    <button data-do="back">رجوع</button></div>`;
}
box.onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.id, what = b.dataset.do;
  if (what === 'back') close();
  if (what === 'copy') { try { await navigator.clipboard.writeText('LD-' + code); note('اتنسخ ✅'); } catch { prompt('الـ ID بتاعك:', 'LD-' + code); } }
  if (what === 'add') {
    const to = tidy(box.querySelector('input').value);
    if (to.length !== 8 || to === code) return note('اكتب ID صاحبك صح (8 حروف وأرقام)');
    if (to in friends) return note('ده من أصحابك أصلاً');
    asked.add(to);
    const answer = await send(to, { t: 'friend' });
    note(answer ? 'الطلب وصل، مستني موافقته' : 'مش لاقيه. لازم يكون فاتح اللعبة دلوقتي');
  }
  if (what === 'remove' && confirm(`تمسح ${friends[id]} من أصحابك؟`)) { delete friends[id]; save(); draw(); }
  if (what === 'invite') {
    const room = hosting(); if (!room) return;
    MP().unban(id);
    if (await send(id, { t: 'invite', room })) { invited.add(id); draw(); } else note('مش فاتح اللعبة دلوقتي');
  }
  if (what === 'request') {
    asked.add('r' + id);
    const answer = await send(id, { t: 'request' });
    note(!answer ? 'مش فاتح اللعبة دلوقتي' : answer.t === 'no' ? answer.why : 'الطلب اتبعت، مستني موافقته');
  }
};
async function refresh() {
  await Promise.all(Object.keys(friends).map(async id => {
    const answer = await send(id, { t: 'ping' });
    status[id] = answer?.t === 'pong' ? (answer.hosting ? 'hosting' : 'online') : 'offline';
  }));
  draw();
}
let timer = 0;
function open() { if (!code) return; box.style.display = 'block'; invited.clear(); draw(); refresh(); clearInterval(timer); timer = setInterval(refresh, 10000); }
function close() { box.style.display = 'none'; clearInterval(timer); }

/* the button sits on the menu only; a join waiting from the open world opens the form there */
setInterval(() => {
  const home = document.getElementById('home'), acc = document.getElementById('acc');
  btn.style.display = code && home && acc?.style.display !== 'block' ? 'block' : 'none';
  const room = sessionStorage.getItem(PENDING);
  if (room && home && MP()?.joinCode) { sessionStorage.removeItem(PENDING); MP().joinCode(room); }
}, 300);
addEventListener('pagehide', () => peer?.destroy());

const start = async () => {
  code = await makeCode();
  try { await MP().loadPeer(); listen(); } catch (e) { console.warn(e); }
};
/* mp.js comes after this file, so wait until every script has run */
if (window.__mp) start(); else addEventListener('DOMContentLoaded', start);
})();
