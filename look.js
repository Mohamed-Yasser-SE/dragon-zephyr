/* Last Dragon — the head leads, the body follows
 * A small movement turns only the head; push further and the body turns after it.
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const past = (v, dead) => Math.sign(v) * Math.max(0, Math.abs(v) - dead);       /* what is left beyond the free zone */
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const wait = setInterval(() => { const g = window.__g; if (g && g.root) { clearInterval(wait); start(g); } }, 100);

function start(g) {
  const Q = g.root.quaternion.constructor, X = g.Vec3(1, 0, 0), Y = g.Vec3(0, 1, 0);
  let aiming = false, aimYaw = 0, aimPitch = 0, hy = 0, hp = 0, lastMode = '';
  let saved = [], chains = new WeakMap();

  /* mouse or finger: move the point the dragon is looking at */
  function move(dx, dy) {
    const S = g.S, fly = S.mode === 'fly';
    if (S.mode === 'climb' || S.mode === 'takeoff') return;
    if (!aiming) { aiming = true; aimYaw = S.yaw + hy; aimPitch = (fly ? S.pitch : 0) + hp; }
    aimYaw -= dx * (fly ? .0036 : .0030);                  /* flight answers a little faster */
    aimPitch = clamp(aimPitch - dy * (fly ? .0032 : .0028), fly ? -1.65 : -.6, .9);
    aimYaw = S.yaw + clamp(wrap(aimYaw - S.yaw), -1.5, 1.5);
  }

  /* called by the game every frame with the stick / keys; returns what the body should do */
  function input(dt, turn, pitch) {
    const S = g.S, mode = S.mode, fly = mode === 'fly';
    if (mode !== lastMode) { lastMode = mode; aimPitch = 0; }
    if (mode === 'climb' || mode === 'takeoff') { aiming = false; ease(0, 0, dt, 8); return [turn, pitch]; }
    const moving = !fly && Math.abs(S.speed) > 1;
    if (Math.abs(turn) > 0 || (fly && Math.abs(pitch) > 0)) aiming = false;     /* stick and keys take over */

    if (aiming) {
      const rel = wrap(aimYaw - S.yaw);
      ease(clamp(rel, -1.15, 1.15), clamp(aimPitch - (fly ? S.pitch : 0), -.65, .85), dt, fly ? 14 : 11);
      const dead = fly ? .15 : moving ? .04 : .55;
      turn = clamp(past(rel, dead) * (fly ? 3.6 : 2.6), -1, 1);
      if (fly) {
        const want = past(aimPitch, .12);                   /* the pitch the body should settle at */
        pitch = -want / (want < 0 ? 1.55 : .75);
        pitch = clamp(pitch, -1, 1);
      }
      return [turn, pitch];
    }

    const max = fly ? .6 : .95, dead = fly ? .16 : moving ? .08 : .45;
    ease(turn * max, fly ? -pitch * (pitch > 0 ? .55 : .5) : 0, dt, fly ? 7 : 4.5);
    const body = clamp(past(hy, dead) / (max - dead), -1, 1);
    /* pitching in flight: the head goes first, the body joins once it has moved far enough */
    const lead = Math.abs(pitch) ? clamp((Math.abs(hp) - .1) / .2, 0, 1) : 0;
    return [body, fly ? pitch * lead : pitch];
  }
  function ease(y, p, dt, rate) { const k = 1 - Math.exp(-dt * rate); hy += (y - hy) * k; hp += (p - hp) * k; }

  /* ---------- bend the neck and head ---------- */
  function chain(model) {
    let c = chains.get(model);
    if (!c) {
      c = [model.head];
      for (let b = model.head.parent; b && b.isBone && c.length < 5 && /neck/i.test(b.name); b = b.parent) c.unshift(b);
      if (c.length === 1) for (let b = model.head.parent; b && b.isBone && c.length < 3; b = b.parent) c.unshift(b);
      chains.set(model, c);
    }
    return c;
  }
  /* put the bones back before the animation runs, so the bend never piles up */
  function restore() { for (const [bone, q] of saved) bone.quaternion.copy(q); saved = []; }
  function pose(model) {
    if (!model?.head || (Math.abs(hy) < .002 && Math.abs(hp) < .002)) return;
    const bones = chain(model), root = g.root.quaternion;
    const up = g.Vec3(0, 1, 0).applyQuaternion(root), side = g.Vec3(1, 0, 0).applyQuaternion(root);
    const bend = new Q().setFromAxisAngle(up, hy / bones.length).multiply(new Q().setFromAxisAngle(side, hp / bones.length));
    g.root.updateMatrixWorld(true);
    for (const bone of bones) {
      saved.push([bone, bone.quaternion.clone()]);
      const parent = bone.parent.getWorldQuaternion(new Q());
      bone.quaternion.premultiply(parent).premultiply(bend).premultiply(parent.invert());
      bone.updateMatrixWorld(true);
    }
  }

  /* where the head points: shots, breath and the aim mark all use this */
  function dir(lift) {
    return g.Vec3(0, lift, -1).normalize().applyAxisAngle(X, hp).applyAxisAngle(Y, hy).applyQuaternion(g.root.quaternion);
  }

  window.__look = {
    input, move, restore, pose, dir,
    release() { aiming = false; },
    get yaw() { return hy; }, get pitch() { return hp; },
    get lift() { return g.S.mode === 'fly' ? Math.sin(hp) * 5 : Math.sin(hp) * 9; }
  };

  /* ---------- phone: drag a finger on the picture to look around ---------- */
  const canvas = g.renderer.domElement;
  let finger = null, x = 0, y = 0;
  addEventListener('pointerdown', e => {
    if (!g.mobile() || e.target !== canvas || finger !== null || document.getElementById('home')) return;
    e.stopImmediatePropagation(); e.preventDefault();
    finger = e.pointerId; x = e.clientX; y = e.clientY;
    try { canvas.setPointerCapture(finger); } catch {}
  }, true);
  addEventListener('pointermove', e => {
    if (e.pointerId !== finger) return;
    e.stopImmediatePropagation();
    move((e.clientX - x) * 2, (e.clientY - y) * 2); x = e.clientX; y = e.clientY;
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (e.pointerId === finger) finger = null; }, true);
}
})();
