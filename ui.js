/* Last Dragon — menu artwork and layout
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  world: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  create: svg('<path d="M12 3l8 4v5c0 5-3.500 8-8 9-4.500-1-8-4-8-9V7z"/><path d="M12 9v6M9 12h6"/>'),
  join: svg('<path d="M14 4h5v16h-5"/><path d="M4 12h11M11 8l4 4-4 4"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .9-1 1.700M12 17h.01"/>'),
  phone: svg('<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M11 18.500h2"/>'),
  pc: svg('<rect x="2.500" y="4" width="19" height="12.500" rx="1.500"/><path d="M8 20.500h8M12 16.500v4"/>')
};
const card = (icon, title, sub) => `${icon}<span><b>${title}</b><small>${sub}</small></span>`;
const COLOR = { fire: '#ff6a2a', eastern: '#e8b53a', shadow: '#9a5cff', ice: '#59bfff', venom: '#59d637', bone: '#19c96a' };

function stats(el, i) {
  const d = window.__g?.ur?.[i]; if (!d || el.querySelector('.dz-stats')) return;
  el.style.setProperty('--c', COLOR[d.key] || '#ffb13b');
  const bar = (name, v, lo, hi) => `<i><span>${name}</span><u style="--v:${Math.round(35 + 65 * (v - lo) / (hi - lo))}%"></u></i>`;
  el.insertAdjacentHTML('beforeend', `<span class="dz-stats">${bar('سرعة', d.speed, 1, 1.3)}${bar('مناورة', d.turn, 1, 1.45)}${bar('قوة', d.power, 1, 1.25)}</span>`);
}

function grid(cards) {
  if (!cards.length || cards[0].parentElement.classList.contains('dz-grid')) return;
  const box = document.createElement('div'); box.className = 'dz-grid';
  cards[0].before(box); box.append(...cards);
  cards.forEach((el, i) => stats(el, el.dataset.i !== undefined ? +el.dataset.i : i));
  const acc = window.__acc; if (!acc?.me) return;
  cards.forEach((el, i) => {
    const key = window.__g?.ur?.[el.dataset.i !== undefined ? +el.dataset.i : i]?.key; if (!key) return;
    el.dataset.key = key;
    if (!acc.owns(key)) { el.classList.add('locked'); el.insertAdjacentHTML('beforeend', `<span class="price">🔒 هاته بـ ${acc.price(key)} 💰</span>`); }
  });
  /* start on the dragon I rode last */
  const last = cards.find(el => el.dataset.key === acc.me.selected);
  if (last && !last.classList.contains('locked') && !last.classList.contains('on')) queueMicrotask(() => last.click());
}

function home(h) {
  const q = s => h.querySelector(s), page = h.firstElementChild; if (!page) return;
  h.classList.toggle('dz-main', !!q('#ow'));
  if (q('#ow') && !q('.dz-menu')) {
    const ow = q('#ow'), cr = q('#cr'), jn = q('#jn'), hw = q('#hw');
    const box = document.createElement('div'); box.className = 'dz-menu';
    ow.parentElement.before(box);
    const rows = [ow.parentElement, cr.parentElement];
    box.append(ow, cr, jn, hw); rows.forEach(r => r.remove());
    ow.innerHTML = card(ICON.world, 'العالم المفتوح', 'طير وصيد واستكشف براحتك');
    cr.innerHTML = card(ICON.create, 'إنشاء غرفة', 'اعزم صحابك');
    jn.innerHTML = card(ICON.join, 'دخول غرفة', 'معاك كود؟');
    hw.innerHTML = ICON.help + '<b>تتلعب إزاي</b>';
    const tag = box.previousElementSibling; if (tag?.tagName === 'P') { tag.className = 'dz-tag'; tag.textContent = 'اختار تنينك، ولّع السما، واحكم الغابة'; }
    page.lastElementChild?.classList.add('dz-foot');
  }
  const m = q('#m'), c = q('#c');
  if (m && c && !q('.dz-dev')) {
    const box = document.createElement('div'); box.className = 'dz-dev';
    m.before(box); box.append(m, c);
    m.innerHTML = ICON.phone + '<span>موبايل</span>'; c.innerHTML = ICON.pc + '<span>كمبيوتر</span>';
  }
  grid([...h.querySelectorAll('button.dg')]);
  const title = q('h2');
  if (title && title.textContent.includes('تتلعب') && !q('.dz-help')) {
    const p = title.nextElementSibling, list = document.createElement('ul'); list.className = 'dz-help dz-panel';
    const lines = [p, p.nextElementSibling].flatMap(x => x && !x.querySelector('button') ? x.innerHTML.split('<br>') : []);
    list.innerHTML = lines.map(l => `<li>${l}</li>`).join('');
    const extra = p.nextElementSibling; if (extra && !extra.querySelector('button')) extra.remove();
    p.replaceWith(list);
  }
}

/* sparks drifting up over the menus */
const cv = document.createElement('canvas'); cv.id = 'dz-embers'; document.body.appendChild(cv);
const ctx = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sparks = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: .6 + Math.random() * 1.8, v: .02 + Math.random() * .06, p: Math.random() * 6.28 }));
let last = 0, timer = 0;
function embers(t) {
  timer = requestAnimationFrame(embers);
  const dt = Math.min((t - last) / 1000, .05); last = t;
  if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; }
  ctx.clearRect(0, 0, cv.width, cv.height); ctx.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    s.y -= s.v * dt; s.p += dt * 2; if (s.y < -.02) { s.y = 1.02; s.x = Math.random(); }
    const x = (s.x + Math.sin(s.p * .6) * .012) * cv.width, a = .25 + .35 * (1 + Math.sin(s.p * 2.3)) / 2;
    ctx.fillStyle = `rgba(255,${120 + s.r * 45 | 0},40,${a * .25})`; ctx.beginPath(); ctx.arc(x, s.y * cv.height, s.r * 3.2, 0, 6.3); ctx.fill();
    ctx.fillStyle = `rgba(255,210,130,${a})`; ctx.beginPath(); ctx.arc(x, s.y * cv.height, s.r, 0, 6.3); ctx.fill();
  }
}

let queued = false;
function refresh() {
  queued = false;
  const h = document.getElementById('home'), m = document.getElementById('mp-modal');
  if (h) home(h);
  if (m) grid([...m.querySelectorAll('button.dg')]);
  const menus = !!h || !!(m && getComputedStyle(m).display !== 'none');
  if (menus && !still && !timer) { cv.style.display = 'block'; last = performance.now(); timer = requestAnimationFrame(embers); }
  else if (!menus && timer) { cancelAnimationFrame(timer); timer = 0; cv.style.display = 'none'; }
}
new MutationObserver(() => { if (!queued) { queued = true; queueMicrotask(refresh); } })
  .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
refresh();
})();
