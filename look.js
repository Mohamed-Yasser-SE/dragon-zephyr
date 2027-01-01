/* Last Dragon — free aim: the mouse or a finger turns the head and the view; the aim stays in the middle.
 * The stick and the keys alone decide where the dragon walks or flies.
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wait = setInterval(() => { const g = window.__g; if (g && g.root) { clearInterval(wait); start(g); } }, 100);

function start(g) {
  const Q = g.root.quaternion.constructor;
  let ry = 0, rp = 0;                       /* where I look, measured from the body */
  let hy = 0, hp = 0, lastMode = '', returning = false;
  let saved = [], chains = new WeakMap();

  const bodyPitch = () => g.S.mode === 'fly' ? g.S.pitch : 0;
  const viewPitch = () => clamp(bodyPitch() + rp, -1.45, 1.2);
  const viewYaw = () => g.S.yaw + ry;
  const viewDir = () => { const y = viewYaw(), p = viewPitch(); return g.Vec3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)); };

  /* mouse or finger */
  function move(dx, dy) {
    const fly = g.S.mode === 'fly';
    ry = clamp(ry - dx * .0030, -1.9, 1.9);
    rp = clamp(rp - dy * .0028, fly ? -1.2 : -.6, fly ? 1.0 : 1.1);
  }

  /* called by the game every frame with the stick / keys; returns what the body should do */
  function input(dt, turn, pitch) {
    const S = g.S, mode = S.mode;
    if (mode !== lastMode) { lastMode = mode; rp = 0; if (mode === 'climb') ry = 0; }
    const k = 1 - Math.exp(-dt * 12);
    if (returning) {                                   /* the finger is off: glide back to straight ahead */
      const back = Math.exp(-dt * 7); ry *= back; rp *= back;
      if (Math.abs(ry) + Math.abs(rp) < .002) { ry = rp = 0; returning = false; }
    }
    hy += (clamp(ry + turn * .3, -1.2, 1.2) - hy) * k;
    hp += (clamp(mode === 'climb' ? 0 : rp, -.65, .85) - hp) * k;
    /* in flight, pushing up climbs and pulling down dives */
    return [turn, mode === 'fly' ? -pitch : pitch];
  }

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
  /* which way the head itself faces */
  const headDir = () => g.Vec3(0, 0, -1).applyAxisAngle(g.Vec3(1, 0, 0), hp).applyAxisAngle(g.Vec3(0, 1, 0), hy).applyQuaternion(g.root.quaternion);

  /* ---------- the camera: behind the dragon along the line of sight ---------- */
  const pivot = g.Vec3(0, 0, 0);
  let fresh = true;
  function camera(cam, target, kind) {
    const S = g.S, dir = viewDir();
    if (kind === 0 || kind === 1 || kind === 4) {
      const tight = window.__world?.inside(S.p) ? .72 : 1;
      const far = ([25, 15, 0, 0, 48][kind] + (S.mode === 'fly' ? S.speed * .06 : 0)) * tight;
      pivot.set(S.p.x, S.p.y + [6.5, 4.8, 0, 0, 10][kind], S.p.z);
      cam.position.copy(pivot).addScaledVector(dir, -far);
      cam.position.y = Math.max(cam.position.y, Math.max(g.ground(cam.position.x, cam.position.z), 0) + 2);
      if (S.shake > 0) { cam.position.x += (Math.random() - .5) * S.shake * 2; cam.position.y += (Math.random() - .5) * S.shake * 2; }
    }
    window.__world?.camera(cam);
    if (kind !== 3) target.copy(cam.position).addScaledVector(dir, 100);       /* the middle of the screen is the aim */
  }

  /* what is under the middle of the screen */
  let seen = null, seenAt = 0;
  function aimPoint() {                       /* asked for several times in a frame: worked out once */
    const now = performance.now();
    if (!seen || now - seenAt > 12) { seen = findAim(); seenAt = now; }
    return { point: seen.point.clone(), hit: seen.hit };
  }
  function findAim() {
    const S = g.S, cam = g.cam, d = viewDir(), p = cam.position.clone();
    const skip = Math.max(0, (S.p.x - p.x) * d.x + (S.p.y - p.y) * d.y + (S.p.z - p.z) * d.z) + 6;
    const reach = skip + (105 + S.speed) * 3, mp = window.__mp;
    const beside = (x, z) => Math.abs((x - p.x) * d.z - (z - p.z) * d.x) / (Math.hypot(d.x, d.z) || 1);
    const trees = g.trees.filter(t => beside(t.x, t.z) < 6 * t.s);
    const balls = [];
    for (const a of window.__farm?.herd || []) if (!a.dead && a.root.visible) balls.push([a.root.position.x, a.root.position.y + 1.5, a.root.position.z, 2.6]);
    for (const w of window.__world?.dragons || []) if (w.state !== 'dead' && !w.crew && w.root.visible) balls.push([w.root.position.x, w.root.position.y + 1.5, w.root.position.z, 4 * w.def.size]);
    if (mp?.active) for (const r of mp.remotes.values()) if (r.root) balls.push([r.root.position.x, r.root.position.y, r.root.position.z, 8]);
    let hit = false;
    p.addScaledVector(d, skip);
    for (let t = skip; t < reach; t += 1.5) {
      p.addScaledVector(d, 1.5);
      if (balls.some(b => (p.x - b[0]) ** 2 + (p.y - b[1]) ** 2 + (p.z - b[2]) ** 2 < b[3] * b[3])) { hit = true; break; }
      if (p.y < Math.max(g.ground(p.x, p.z), 0) ||
          g.giants.some(G => p.y < G.y + 30 * G.s && Math.hypot(p.x - G.x, p.z - G.z) < G.r + 1) ||
          trees.some(q => Math.abs(q.x - p.x) < 3 * q.s && Math.abs(q.z - p.z) < 3 * q.s && p.y > q.y && p.y < q.y + 15 * q.s)) break;
    }
    return { point: p, hit };
  }

  window.__look = {
    input, move, restore, pose, camera, aimPoint, headDir,
    /* shots and breath leave the mouth towards whatever is in the middle of the screen */
    dir() { const from = g.mouth(); return aimPoint().point.sub(from).normalize(); },
    release() { ry = 0; rp = 0; },
    get yaw() { return ry; }, get pitch() { return rp; }
  };

  /* ---------- phone: drag a finger on the picture to look around ---------- */
  const canvas = g.renderer.domElement;
  let finger = null, x = 0, y = 0;
  addEventListener('pointerdown', e => {
    if (!g.mobile() || e.target !== canvas || finger !== null || document.getElementById('home')) return;
    e.stopImmediatePropagation(); e.preventDefault();
    finger = e.pointerId; returning = false; x = e.clientX; y = e.clientY;
    try { canvas.setPointerCapture(finger); } catch {}
  }, true);
  addEventListener('pointermove', e => {
    if (e.pointerId !== finger) return;
    e.stopImmediatePropagation();
    move((e.clientX - x) * 2, (e.clientY - y) * 2); x = e.clientX; y = e.clientY;
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (e.pointerId === finger) { finger = null; returning = true; } }, true);
}
})();
