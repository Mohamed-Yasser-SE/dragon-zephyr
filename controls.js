/* Last Dragon — mouse steering on computers, and a way out of every mode
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const wait = setInterval(() => { const g = window.__g; if (g && g.joy) { clearInterval(wait); start(g); } }, 100);

function start(g) {
  const canvas = g.renderer.domElement, $ = id => document.getElementById(id);
  const inGame = () => !$('home') && $('start')?.style.display === 'none';
  const overlayOpen = () => ['mp-modal', 'mp-podium'].some(id => { const el = $(id); return el && getComputedStyle(el).display !== 'none'; });

  const css = document.createElement('style');
  css.textContent = `#exit{position:fixed;top:max(10px,env(safe-area-inset-top));left:calc(clamp(92px,24vmin,200px) + max(10px,env(safe-area-inset-left)) + 10px);
      padding:3px 12px;font-size:13px;z-index:40;display:none}
    .mob #exit{left:calc(clamp(84px,24vmin,150px) + max(10px,env(safe-area-inset-left)) + 8px);font-size:12px;padding:2px 10px}
    #mouse-tag{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#0008;border-radius:20px;padding:3px 14px;font:13px system-ui,sans-serif;
      color:#fff;white-space:nowrap;pointer-events:none;z-index:3;display:none}
    #aim{position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border:2px solid #fffc;border-radius:50%;box-shadow:0 0 4px #000,inset 0 0 4px #000;
      pointer-events:none;z-index:1;display:none;left:0;top:0}
    #aim::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#fff;box-shadow:0 0 3px #000}
    #aim.on{border-color:#ff4a3a;width:34px;height:34px;margin:-17px 0 0 -17px}#aim.on::after{background:#ff4a3a}`;
  document.head.appendChild(css);
  const exit = document.createElement('button'); exit.id = 'exit'; exit.textContent = '✕ خروج'; document.body.appendChild(exit);
  const tag = document.createElement('div'); tag.id = 'mouse-tag'; tag.dir = 'rtl'; document.body.appendChild(tag);

  /* ---------- the aiming mark: exactly where a shot fired now would go off ---------- */
  const mark = document.createElement('div'); mark.id = 'aim'; document.body.appendChild(mark);
  function aim() {
    const S = g.S, mp = window.__mp, L = window.__look;
    if (!L || !inGame() || overlayOpen() || mp?.dead || S.mode === 'climb') { mark.style.display = 'none'; return; }
    const { point, hit } = L.aimPoint();
    point.project(g.cam);
    if (point.z > 1) { mark.style.display = 'none'; return; }
    mark.style.display = 'block';
    mark.style.transform = `translate(${(point.x + 1) / 2 * innerWidth}px,${(1 - point.y) / 2 * innerHeight}px)`;
    mark.classList.toggle('on', hit);
  }

  /* ---------- leaving ---------- */
  let leaving = false;
  exit.onclick = () => {
    const mp = window.__mp;
    const question = mp?.active ? (mp.isHost ? 'إنت صاحب الغرفة، لو خرجت هتتقفل على الكل. تخرج؟' : 'تخرج من الغرفة؟') : 'ترجع للقايمة الرئيسية؟';
    exit.blur();                                  /* so Space does not press it again */
    if (!confirm(question)) return;
    leaving = true;
    try { if (mp?.active) mp.leaveRoom(); } catch (e) { console.warn(e); }
    setTimeout(() => location.reload(), 350);
  };

  /* ---------- mouse steering: Ctrl switches it on and off ---------- */
  const locked = () => document.pointerLockElement === canvas;
  let wantClick = false;
  const say = (text, ms) => { tag.textContent = text; tag.style.display = text ? 'block' : 'none'; clearTimeout(say.t); if (ms) say.t = setTimeout(() => say(''), ms); };
  function refused() { wantClick = true; say('دوس كليك على الشاشة علشان الماوس يشتغل', 4000); }
  function lock() {
    try { const p = canvas.requestPointerLock(); p?.catch?.(refused); } catch { refused(); }
  }
  addEventListener('keydown', e => {
    if (e.key !== 'Control' || e.repeat || g.mobile() || !inGame() || overlayOpen()) return;
    if (locked()) document.exitPointerLock(); else lock();
  });
  document.addEventListener('pointerlockerror', refused);
  document.addEventListener('pointerlockchange', () => {
    if (locked()) { wantClick = false; say('🖱️ الماوس شغال · Ctrl لفصله', 2500); }
    else window.__look?.release(), say('الماوس مفصول · Ctrl لتشغيله', 2000);
  });
  /* while it is switched off the mouse does nothing on the game picture */
  addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.target !== canvas || g.mobile() || locked()) return;
    e.stopImmediatePropagation();
    if (wantClick) lock();
  }, true);
  addEventListener('mousemove', e => { if (locked()) window.__look?.move(e.movementX, e.movementY); });
  /* Ctrl is next to W: do not let a slip close the tab without asking */
  addEventListener('beforeunload', e => { if (locked() && !leaving) { e.preventDefault(); e.returnValue = ''; } });

  (function frame() {
    requestAnimationFrame(frame);
    aim();
    exit.style.display = inGame() && !overlayOpen() ? 'block' : 'none';
    const label = window.__mp?.active ? '✕ خروج من الغرفة' : '✕ خروج';
    if (exit.textContent !== label) exit.textContent = label;
    if (locked() && (overlayOpen() || !inGame())) document.exitPointerLock();
  })();
}
})();
