/* Dragon Zephyr — mouse steering on computers, and a way out of every mode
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
      color:#fff;white-space:nowrap;pointer-events:none;z-index:3;display:none}`;
  document.head.appendChild(css);
  const exit = document.createElement('button'); exit.id = 'exit'; exit.textContent = '✕ خروج'; document.body.appendChild(exit);
  const tag = document.createElement('div'); tag.id = 'mouse-tag'; tag.dir = 'rtl'; document.body.appendChild(tag);

  /* ---------- leaving ---------- */
  let leaving = false;
  exit.onclick = () => {
    const mp = window.__mp;
    const question = mp?.active ? (mp.isHost ? 'إنت صاحب الغرفة، لو خرجت هتتقفل على الكل. تخرج؟' : 'تخرج من الغرفة؟') : 'ترجع للقايمة الرئيسية؟';
    exit.blur();                                  /* so Space does not press it again */
    if (!confirm(question)) return;
    leaving = true;
    try { if (mp?.active) mp.leaveRoom(); } catch (e) { console.warn(e); }
    location.reload();
  };

  /* ---------- mouse steering: Ctrl switches it on and off ---------- */
  const locked = () => document.pointerLockElement === canvas;
  let aimYaw = 0, aimPitch = 0, wantClick = false, steering = false;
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
    if (locked()) { wantClick = false; aimYaw = g.S.yaw; aimPitch = g.S.pitch; say('🖱️ الماوس شغال · Ctrl لفصله', 2500); }
    else say('الماوس مفصول · Ctrl لتشغيله', 2000);
  });
  /* while it is switched off the mouse does nothing on the game picture */
  addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.target !== canvas || g.mobile() || locked()) return;
    e.stopImmediatePropagation();
    if (wantClick) lock();
  }, true);
  addEventListener('mousemove', e => {
    if (!locked()) return;
    aimYaw -= e.movementX * .0028;
    aimPitch = Math.max(-1.5, Math.min(.75, aimPitch - e.movementY * .0024));
    /* the aim never runs far ahead of the dragon */
    const d = Math.atan2(Math.sin(aimYaw - g.S.yaw), Math.cos(aimYaw - g.S.yaw));
    aimYaw = g.S.yaw + Math.max(-1.5, Math.min(1.5, d));
  });
  /* Ctrl is next to W: do not let a slip close the tab without asking */
  addEventListener('beforeunload', e => { if (locked() && !leaving) { e.preventDefault(); e.returnValue = ''; } });

  /* steer through the same stick the phone uses, so the flight model is unchanged */
  (function frame() {
    requestAnimationFrame(frame);
    const S = g.S, K = g.K;
    exit.style.display = inGame() && !overlayOpen() ? 'block' : 'none';
    if (locked() && (overlayOpen() || !inGame())) document.exitPointerLock();
    if (!locked()) { if (steering) { g.joy.x = 0; g.joy.y = 0; steering = false; } return; }
    steering = true;
    const keyTurn = K.KeyA || K.KeyD || K.ArrowLeft || K.ArrowRight, keyPitch = K.KeyW || K.KeyS || K.ArrowUp || K.ArrowDown;
    if (keyTurn || S.mode === 'climb') aimYaw = S.yaw;
    const turn = Math.atan2(Math.sin(aimYaw - S.yaw), Math.cos(aimYaw - S.yaw));
    g.joy.x = -Math.max(-1, Math.min(1, turn * 3));
    if (S.mode !== 'fly') { aimPitch = 0; g.joy.y = 0; }
    else if (keyPitch) { aimPitch = Math.max(-1.5, Math.min(.75, S.pitch)); g.joy.y = 0; }
    else g.joy.y = aimPitch < 0 ? aimPitch / 1.55 : aimPitch / .75;   /* the stick value that settles at this pitch */
  })();
}
})();
