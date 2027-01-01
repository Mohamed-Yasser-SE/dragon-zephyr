/* Last Dragon — players, saved progress, the dragon shop and settings
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
/* Google sign-in needs a client ID from console.cloud.google.com (OAuth client, type "Web application",
 * authorised origin https://mohamed-yasser-se.github.io). Paste it between the quotes to switch the button on. */
const GOOGLE_CLIENT_ID = '634611466870-5s3ojiv4b6adavi500t5icocg473k6eq.apps.googleusercontent.com';
const PRICES = { fire: 0, eastern: 0, shadow: 0, ice: 0, venom: 0, bone: 0 };      /* coins; free for now */
const KEY = 'ld-accounts', FIRST = 'fire';

let data = { accounts: {}, current: null };
try { data = Object.assign(data, JSON.parse(localStorage.getItem(KEY)) || {}); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
const me = () => data.accounts[data.current] || null;
const clean = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 18);
const reload = () => location.reload();

function create(name, type = 'guest', id) {
  id = id || 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!data.accounts[id]) data.accounts[id] = { id, type, name, coins: 0, owned: [FIRST], selected: FIRST, kills: 0, hunted: 0, created: new Date().toISOString().slice(0, 10) };
  data.current = id; save(); reload();
}

window.__acc = {
  get me() { return me(); },
  price: key => PRICES[key] || 0,
  owns: key => !me() || me().owned.includes(key),
  buy(key) {
    const a = me(), cost = this.price(key);
    if (!a || a.coins < cost) return false;
    a.coins -= cost; if (!a.owned.includes(key)) a.owned.push(key); save(); chip(); return true;
  },
  select(key) { const a = me(); if (a && a.selected !== key) { a.selected = key; save(); } },
  add(field, n = 1) { const a = me(); if (a) { a[field] = (a[field] || 0) + n; save(); chip(); } }
};

/* ---------- screens ---------- */
const css = document.createElement('style');
css.textContent = `#acc{position:fixed;inset:0;z-index:1300;display:none;overflow:auto;direction:rtl;text-align:center;color:#fff;font-family:'DZ Cairo',system-ui,sans-serif;
    background:linear-gradient(rgba(6,9,18,.72),rgba(6,9,18,.94)),url(hero.jpg) 25% center/cover #070b16;padding:16px}
  #acc>div{margin:auto;width:100%;max-width:400px;min-height:100%;display:flex;flex-direction:column;justify-content:center;gap:10px}
  #acc h2{margin:0 0 6px;color:#ffd27a;font-weight:900;font-size:26px}#acc p{margin:0;font-size:12.5px;opacity:.8}
  #acc button,#acc input,#acc-chip{font:700 15px 'DZ Cairo',system-ui,sans-serif;color:#fff;border:1px solid #ffd68c55;border-radius:14px;padding:11px 16px;background:linear-gradient(#3a4e7cdd,#18223ee6);cursor:pointer}
  #acc input{text-align:center;background:#0a0f1ecc;cursor:text}
  #acc .go{background:linear-gradient(#ffa13a,#b8430f);border-color:#ffe0a8}
  #acc .google{background:#fff;color:#222}#acc .bad{background:#5a1620;border-color:#ff8a8a88}
  #acc .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}#acc .stats b{display:block;font-size:22px;color:#ffd27a}
  #acc .stats span{background:#0a0f1ecc;border:1px solid #ffd68c33;border-radius:12px;padding:8px;font-size:11px}
  #acc-chip{position:fixed;top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));z-index:1200;display:none;font-size:13px;padding:6px 14px;direction:rtl}
  button.dg.locked img{filter:grayscale(.45) brightness(.8)}
  button.dg .price{display:block;margin-top:5px;font-size:12px;color:#ffd27a}`;
document.head.appendChild(css);
const box = document.createElement('div'); box.id = 'acc'; document.body.appendChild(box);
const chipBtn = document.createElement('button'); chipBtn.id = 'acc-chip'; document.body.appendChild(chipBtn);
const q = s => box.querySelector(s);
const show = html => { box.innerHTML = `<div>${html}</div>`; box.style.display = 'block'; };
const hide = () => { box.style.display = 'none'; };
function chip() { const a = me(); if (a) chipBtn.textContent = `⚙️ ${a.name} · 💰 ${a.coins}`; }

function welcome(canBack) {
  const others = Object.values(data.accounts).filter(a => a.id !== data.current);
  show(`<h2>${canBack ? 'حساب جديد أو تغيير الحساب' : 'أهلاً بيك في Last Dragon'}</h2>
    <div id="acc-google"><button class="google" id="acc-g">دخول بحساب Google</button></div>
    <p id="acc-note"></p>
    <input id="acc-name" maxlength="18" placeholder="اسم المستخدم" autocomplete="off">
    <button class="go" id="acc-guest">العب كضيف (Guest)</button>
    ${others.length ? '<p>أو ادخل بحساب متسجل على الجهاز ده:</p>' + others.map(a => `<button data-id="${a.id}">👤 ${clean(a.name)} · ${a.kills} قتلة</button>`).join('') : ''}
    ${canBack ? '<button id="acc-back">رجوع</button>' : ''}
    <p>التقدم بيتحفظ على الجهاز والمتصفح ده.</p>`);
  const name = () => clean(q('#acc-name').value);
  q('#acc-guest').onclick = () => { if (!name()) { q('#acc-name').placeholder = 'اكتب اسم الأول'; q('#acc-name').focus(); return; } create(name()); };
  box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { data.current = b.dataset.id; save(); reload(); });
  if (canBack) q('#acc-back').onclick = settings;
  google();
}

function google() {
  const button = q('#acc-g');
  if (!GOOGLE_CLIENT_ID) { button.onclick = () => { q('#acc-note').textContent = 'دخول Google لسه محتاج يتفعّل. ادخل كضيف دلوقتي.'; }; return; }
  const ready = () => {
    google_().initialize({ client_id: GOOGLE_CLIENT_ID, callback: response => {
      const part = response.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const user = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), c => c.charCodeAt(0))));
      const typed = clean(q('#acc-name')?.value);
      create(typed || clean(user.given_name || user.name) || 'لاعب', 'google', 'google-' + user.sub);
    } });
    const slot = q('#acc-google'); if (slot) { slot.innerHTML = ''; google_().renderButton(slot, { theme: 'outline', size: 'large', width: 320 }); }
  };
  const google_ = () => window.google.accounts.id;
  if (window.google?.accounts?.id) return ready();
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ready;
  s.onerror = () => { const n = q('#acc-note'); if (n) n.textContent = 'مفيش اتصال بجوجل دلوقتي.'; };
  document.head.appendChild(s);
}

function settings() {
  const a = me(); if (!a) return welcome(false);
  show(`<h2>⚙️ الإعدادات</h2><p>${a.type === 'google' ? 'حساب Google' : 'حساب ضيف'} · من ${a.created}</p>
    <div class="stats"><span><b>${a.coins}</b>💰 الفلوس</span><span><b>${a.owned.length}</b>🐉 تنانينك</span><span><b>${a.kills}</b>⚔️ تنانين قتلتها</span></div>
    <p>حيوانات اصطدتها: ${a.hunted}</p>
    <input id="acc-name" maxlength="18" value="${clean(a.name)}"><button id="acc-rename">حفظ الاسم</button>
    <button id="acc-switch">تغيير الحساب / حساب جديد</button>
    <button id="acc-out">تسجيل خروج</button>
    <button class="bad" id="acc-del">امسح الحساب نهائي</button>
    <button class="go" id="acc-back">رجوع</button>`);
  q('#acc-rename').onclick = () => { const n = clean(q('#acc-name').value); if (n) { a.name = n; save(); chip(); settings(); } };
  q('#acc-switch').onclick = () => welcome(true);
  q('#acc-out').onclick = () => { data.current = null; save(); reload(); };
  q('#acc-del').onclick = () => {
    if (!confirm(`تمسح حساب "${a.name}" بكل تنانينه وتقدمه؟ مش هتقدر ترجّعه.`)) return;
    delete data.accounts[a.id]; data.current = null; save(); reload();
  };
  q('#acc-back').onclick = hide;
}

chipBtn.onclick = settings;
chip();
if (!me()) welcome(false);
/* the name and coins sit on the menu only; the multiplayer form starts with my name */
setInterval(() => {
  chipBtn.style.display = me() && document.getElementById('home') && box.style.display !== 'block' ? 'block' : 'none';
  const field = document.getElementById('mp-in-name'); if (field && !field.value && me()) field.value = me().name;
}, 300);

/* a dragon I do not own yet: the first tap buys it */
addEventListener('click', e => {
  const card = e.target.closest?.('button.dg.locked'); if (!card) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (window.__acc.buy(card.dataset.key)) { card.classList.remove('locked'); card.querySelector('.price').remove(); card.click(); }
  else alert('الفلوس مش كفاية');
}, true);
})();
