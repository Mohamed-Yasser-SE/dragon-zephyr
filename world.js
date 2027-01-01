/* Last Dragon — the living world: day and night, the cave, health, food, sleep and wild dragons
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const wait = setInterval(() => {
  const g = window.__g;
  if (g && g.getM && g.getM() && !document.getElementById('home') && document.getElementById('start')?.style.display === 'none' && window.__fx && !window.__mp?.active) {
    clearInterval(wait); start(g);
  }
}, 300);

const HOUR = 40;                       /* real seconds in one hour of the game: a day is 16 minutes */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const skyFor = h => h >= 5 && h < 8 ? 0 : h >= 8 && h < 17 ? 1 : h >= 17 && h < 19.5 ? 2 : 3;
const TINTS = { fire: '255,70,0', orb: '255,170,40', bolt: '150,80,255', ice: '90,190,255', venom: '70,220,40', black: '0,200,90' };
const ELEMENT = { fire: 'fire', eastern: 'orb', shadow: 'bolt', ice: 'ice', venom: 'venom', bone: 'black' };

function cloneRig(source) {
  const copy = source.clone(true), map = new Map(), from = [], to = [];
  source.traverse(o => from.push(o)); copy.traverse(o => to.push(o));
  from.forEach((o, i) => map.set(o, to[i]));
  from.forEach((o, i) => {
    if (!o.isSkinnedMesh) return;
    const Skeleton = o.skeleton.constructor;
    to[i].bind(new Skeleton(o.skeleton.bones.map(b => map.get(b)), o.skeleton.boneInverses), o.bindMatrix);
  });
  return copy;
}

function start(g) {
  const S = g.S, mobile = g.mobile(), UP = 2.9, V = (x = 0, y = 0, z = 0) => g.Vec3(x, y, z);
  const floorAt = (x, z) => Math.max(g.ground(x, z), 0);

  /* ================= the cave by the lake ================= */
  const R = 34, H = 27;
  function findSite() {
    let best = null;
    for (let x = -900; x <= 900; x += 30) for (let z = -900; z <= 900; z += 30) {
      const y = g.ground(x, z); if (y < 1.5 || y > 30) continue;
      let lo = y, hi = y;
      for (let a = 0; a < 6.28; a += .785) for (const r of [18, 34]) { const h = g.ground(x + Math.cos(a) * r, z + Math.sin(a) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (hi - lo > 7 || lo < .5) continue;
      let water = null;
      for (let d = 45; d <= 110 && !water; d += 13) for (let a = 0; a < 6.28; a += .392) if (g.ground(x + Math.cos(a) * d, z + Math.sin(a) * d) < -1.5) { water = { a, d }; break; }
      if (!water || g.giants.some(G => Math.hypot(x - G.x, z - G.z) < G.r + R + 25)) continue;
      const score = Math.hypot(x, z) + (hi - lo) * 30 + water.d * 2;
      if (!best || score < best.score) best = { x, z, y, score, ex: Math.cos(water.a), ez: Math.sin(water.a) };
    }
    return best || { x: 0, z: 0, y: floorAt(0, 0), ex: 0, ez: -1 };
  }
  const cave = findSite();
  cave.R = R; cave.door = Math.atan2(cave.ez, cave.ex);
  /* no trees inside or in front of the door */
  for (const t of g.trees) {
    if (Math.hypot(t.x - cave.x, t.z - cave.z) > R + 14 && Math.hypot(t.x - cave.x - cave.ex * (R + 18), t.z - cave.z - cave.ez * (R + 18)) > 18) continue;
    const m = new g.Group(); m.scale.setScalar(0); m.updateMatrix(); g.forest.setMatrixAt(t.i, m.matrix); t.x = t.z = 1e7;
  }
  g.forest.instanceMatrix.needsUpdate = true;

  const Geometry = Object.getPrototypeOf(g.Cylinder), sample = new g.Cylinder(1, 1, 1, 3), Attr = sample.attributes.position.constructor;
  let Standard = null, Light = null;
  g.getM().root.traverse(o => { if (!Standard && o.isMesh && o.material.isMeshStandardMaterial) Standard = o.material.constructor; });
  g.scene.traverse(o => { if (!Light && o.isPointLight) Light = o.constructor; });
  const stone = (color, extra) => new Standard(Object.assign({ color, roughness: 1, metalness: 0, flatShading: true, side: g.DoubleSide }, extra));
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  function mesh(tri, mat) {
    const geo = new Geometry(); geo.setAttribute('position', new Attr(new Float32Array(tri), 3)); geo.computeVertexNormals();
    const m = new g.Mesh(geo, mat); m.castShadow = !mobile; m.receiveShadow = true; g.scene.add(m); return m;
  }
  const rockMats = [0x6d6660, 0x57524f, 0x7a7168].map(c => stone(c));
  /* the dome: a rough shell with an arched door towards the water */
  {
    const NA = 36, NE = 11, tris = [[], [], []];
    const point = (i, j) => {
      const a = cave.door + i % NA / NA * Math.PI * 2, e = Math.min(j / NE, 1) * Math.PI / 2;
      const k = 1 + (hash(i % NA, j) - .4) * .2 * (j < NE ? 1 : .3);
      const x = cave.x + Math.cos(a) * Math.cos(e) * R * k, z = cave.z + Math.sin(a) * Math.cos(e) * R * k;
      return [x, j === 0 ? floorAt(x, z) - 3 : cave.y + Math.sin(e) * H * k, z];
    };
    for (let i = 0; i < NA; i++) for (let j = 0; j < NE; j++) {
      const az = wrap((i + .5) / NA * Math.PI * 2), el = (j + .5) / NE;
      if ((az / .66) ** 2 + (el / .68) ** 2 < 1) continue;
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      tris[Math.floor(hash(i + 3, j) * 3)].push(...a, ...b, ...c);
      tris[Math.floor(hash(i, j + 9) * 3)].push(...a, ...c, ...d);
    }
    tris.forEach((t, i) => mesh(t, rockMats[i]));
  }
  /* loose boulders around the foot and over the door */
  const loose = [[], [], []];
  function boulder(x, y, z, s, seed) {
    const NA = 7, NE = 5, t = loose[seed % 3];
    const p = (i, j) => {
      const a = i % NA / NA * 6.283, e = j / NE * Math.PI - Math.PI / 2, k = s * (.75 + hash(i % NA + seed, j === 0 || j === NE ? 0 : j) * .55);
      return [x + Math.cos(a) * Math.cos(e) * k, y + Math.sin(e) * k * .8, z + Math.sin(a) * Math.cos(e) * k];
    };
    for (let i = 0; i < NA; i++) for (let j = 0; j < NE; j++) t.push(...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
  }
  for (let i = 0; i < 30; i++) {
    const a = cave.door + .85 + i / 29 * (Math.PI * 2 - 1.7), r = R + rand(0, 4), x = cave.x + Math.cos(a) * r, z = cave.z + Math.sin(a) * r;
    boulder(x, floorAt(x, z) + 1, z, rand(3, 7), i);
  }
  for (let i = -4; i <= 4; i++) {
    const az = i / 4 * .72, el = Math.sqrt(Math.max(0, 1 - (az / .78) ** 2)) * .74 * Math.PI / 2 + .06, a = cave.door + az;
    boulder(cave.x + Math.cos(a) * Math.cos(el) * R, cave.y + Math.sin(el) * H, cave.z + Math.sin(a) * Math.cos(el) * R, rand(3.2, 4.6), 40 + i);
  }
  loose.forEach((t, i) => mesh(t, rockMats[i]));
  /* a straw nest, glowing crystals and warm light */
  const nest = V(cave.x - cave.ex * 8, 0, cave.z - cave.ez * 8); nest.y = floorAt(nest.x, nest.z);
  {
    const Instanced = g.forest.constructor, dummy = new g.Group();
    const scatter = (geo, mat, count, place) => {
      const m = new Instanced(geo, mat, count);
      for (let i = 0; i < count; i++) { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); place(i, dummy); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
      g.scene.add(m);
    };
    const stick = new g.Cylinder(.16, .22, 4.5, 5);
    [0x9a7b3c, 0x7d6030, 0xb59550].forEach(color => scatter(stick, stone(color), 44, (i, o) => {
      const a = rand(0, 6.283), r = rand(5, 8), x = nest.x + Math.cos(a) * r, z = nest.z + Math.sin(a) * r;
      o.position.set(x, floorAt(x, z) + rand(.1, 1), z); o.rotation.set(Math.PI / 2 + rand(-.3, .3), -a, 0, 'YXZ');
    }));
    const shard = new g.Cylinder(0, .8, 4.5, 5);
    [0x35d6ff, 0xb46bff].forEach((color, k) => scatter(shard, stone(color, { emissive: new g.Color(color), emissiveIntensity: 1.1 }), 9, (i, o) => {
      const a = cave.door + Math.PI + (k ? 1 : -1) * rand(.35, 1.9), r = R - rand(4, 6.5), x = cave.x + Math.cos(a) * r, z = cave.z + Math.sin(a) * r;
      o.position.set(x, floorAt(x, z) + 1.2, z); o.scale.setScalar(rand(.5, 1.4)); o.rotation.set(rand(-.4, .4), rand(0, 6), rand(-.4, .4));
    }));
    for (const [color, power, back, up] of [[0xffa050, 700, 4, 12], [0x6fb8ff, 320, -20, 8]].slice(0, mobile ? 1 : 2)) {
      const l = new Light(color, power, 90, 1.5); l.position.set(cave.x + cave.ex * back, cave.y + up, cave.z + cave.ez * back); g.scene.add(l);
    }
  }
  const roof = (x, z) => { const d = Math.hypot(x - cave.x, z - cave.z) / R; return d < 1 ? cave.y + Math.sqrt(1 - d * d) * H : -1e9; };
  const inside = p => p.y < roof(p.x, p.z);
  const doorway = (p, slack) => Math.abs(wrap(Math.atan2(p.z - cave.z, p.x - cave.x) - cave.door)) < slack && p.y < cave.y + H * .52;

  /* ================= screen ================= */
  const css = document.createElement('style');
  css.textContent = `#clock{position:fixed;left:max(10px,env(safe-area-inset-left));top:calc(clamp(92px,24vmin,200px) + max(10px,env(safe-area-inset-top)) + 8px);
      background:#0009;border:1px solid #ffd27a55;border-radius:12px;padding:4px 12px;color:#fff;text-align:center;z-index:3;pointer-events:none;direction:rtl;font:12px 'DZ Cairo',system-ui,sans-serif}
    .mob #clock{top:calc(clamp(84px,24vmin,150px) + max(10px,env(safe-area-inset-top)) + 6px);font-size:10px;padding:2px 8px}
    #clock b{display:block;font:700 22px ui-monospace,Consolas,monospace;letter-spacing:2px;color:#ffd27a;direction:ltr}.mob #clock b{font-size:16px}
    #clock i{display:inline-block;font-style:normal}
    #hp{background:#ff4d4d;transition:width .2s}
    #act{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:6;display:none;font:700 16px 'DZ Cairo',system-ui,sans-serif;color:#fff;
      background:linear-gradient(#ffa13a,#b8430f);border:1px solid #ffe0a8;border-radius:30px;padding:8px 22px;box-shadow:0 6px 18px #0009;white-space:nowrap;direction:rtl;cursor:pointer}
    .mob #act{bottom:auto;top:92px;font-size:13px;padding:6px 16px}
    #crew{position:fixed;left:50%;bottom:136px;transform:translateX(-50%);z-index:6;display:none;font:700 15px 'DZ Cairo',system-ui,sans-serif;color:#fff;
      background:#3a2a66ee;border:1px solid #c9a8ff;border-radius:30px;padding:8px 20px;box-shadow:0 6px 18px #0009;white-space:nowrap;direction:rtl;cursor:pointer}
    .mob #crew{bottom:auto;top:132px;font-size:12px;padding:6px 14px}
    #hurt,#fade{position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0}
    #fade{background:#000;z-index:60;display:flex;align-items:center;justify-content:center;color:#ffd9a0;font:900 28px 'DZ Cairo',system-ui,sans-serif;direction:rtl;text-align:center;transition:opacity .8s}
    #foe{position:fixed;transform:translate(-50%,-100%);z-index:2;pointer-events:none;display:none;width:110px;text-align:center;color:#fff;font:700 12px system-ui,sans-serif;text-shadow:0 1px 3px #000}
    #foe u{display:block;height:6px;background:#0009;border-radius:4px;overflow:hidden}#foe u i{display:block;height:100%;background:#ff4a3a}`;
  document.head.appendChild(css);
  const el = (id, html = '', tag = 'div') => { const e = document.createElement(tag); e.id = id; e.innerHTML = html; document.body.appendChild(e); return e; };
  const clockBox = el('clock', '<b></b><span></span><br>🏔️ الكهف <span></span> <i>⬆</i>'), [timeText, clockIcon, caveDist, arrow] = [clockBox.querySelector('b'), ...clockBox.querySelectorAll('span'), clockBox.querySelector('i')];
  const actBtn = el('act', '', 'button'), hurtBox = el('hurt'), fade = el('fade'), foe = el('foe', '<span></span><u><i></i></u>');
  const hud = document.getElementById('hud'), hpRow = document.createElement('div');
  hpRow.innerHTML = '<span></span><div class="bar"><i id="hp" style="width:100%"></i></div>'; hud.prepend(hpRow);
  const hpText = hpRow.firstChild, hpBar = hpRow.querySelector('#hp');

  /* ================= state ================= */
  let hp = 100, clock = 6.5, sky = -1, dead = 0, safe = 3, busy = 0, flash = 0, flashColor = TINTS.fire, wasIn = true, action = null, cool = 0;
  const status = { burn: 0, poison: 0, chill: 0 };

  function toCave() {
    const x = cave.x - cave.ex * 6, z = cave.z - cave.ez * 6;
    S.p.set(x, floorAt(x, z) + UP, z); S.mode = 'ground'; S.speed = 0; S.vy = 0; S.pitch = 0; S.roll = 0; S.charging = false;
    S.yaw = Math.atan2(-cave.ex, -cave.ez); wasIn = true;
    g.cam.position.set(x - cave.ex * 22, cave.y + 11, z - cave.ez * 22);
  }

  function hurt(amount, element, strong, from) {
    if (dead || safe > 0) return;
    hp = Math.max(0, hp - amount);
    flash = Math.max(flash, strong ? .95 : clamp(amount / 22, .12, .45)); flashColor = TINTS[element] || TINTS.fire;
    S.shake = Math.max(S.shake, strong ? 1.3 : .25);
    if (strong) {
      /* a heavy hit throws the dragon back and takes the speed out of it */
      const x = S.p.x - from.x, z = S.p.z - from.z, d = Math.hypot(x, z) || 1;
      S.p.x += x / d * 7; S.p.z += z / d * 7; S.speed *= .45; if (S.mode === 'fly') S.vy -= 9;
      g.play('boom', { v: 1.1, r: .7 }); g.play('roar2', { v: .7, r: 1.25 });
      if (element === 'fire' || element === 'orb' || element === 'black') status.burn = 3;
      if (element === 'venom') status.poison = 5;
      if (element === 'ice') status.chill = 3;
    } else if (amount > 1.5) g.play('boom2', { v: .5, r: 1.4, lp: 900 });
    if (hp <= 0) die();
  }
  function die() {
    dead = 3.5; status.burn = status.poison = status.chill = 0;
    fade.textContent = '💀 التنين بتاعك وقع'; fade.style.opacity = 1; fade.style.pointerEvents = 'auto';
    for (const d of dragons) d.angry = 0;
    for (const k of ['KeyF', 'KeyG']) g.release(k);
  }

  /* ---------- eat, drink, sleep ---------- */
  function choose() {
    if (dead || busy > 0) return null;
    const low = S.mode === 'ground' || S.mode === 'swim';
    if (!low) return null;
    const meal = window.__farm?.food?.(S.p, 11);
    if (meal) return { text: '🍖 كُل', run: () => { window.__farm.eat(meal); heal(35, '🍖 +35 دم'); g.play('roar1', { v: .5, r: 1.3 }); g.play('crackle', { v: .8, r: .5, dur: .5 }); } };
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    const water = S.mode === 'swim' || [6, 11, 16].some(d => g.ground(S.p.x + fx * d, S.p.z + fz * d) < -.6);
    if (water && hp < 100) return { text: '💧 اشرب', run: () => { heal(12, '💧 +12 دم'); g.play('swim', { v: .8, r: .9 }); g.play('bubbles', { v: .4, r: 1.4, dur: .6 }); } };
    if (inside(S.p)) return { text: '😴 نام ٨ ساعات', run: sleep };
    return null;
  }
  function heal(n, text) { hp = Math.min(100, hp + n); busy = 1.4; status.burn = status.poison = 0; g.hc(text); }
  function sleep() {
    busy = 4; fade.textContent = '😴 نايم…'; fade.style.opacity = 1;
    setTimeout(() => { clock = (clock + 8) % 24; hp = 100; status.burn = status.poison = status.chill = 0; sky = -1; window.__world.skyRate = 30; for (const d of dragons) if (!d.hpLeft) d.wait = 0; }, 1000);
    setTimeout(() => { fade.style.opacity = 0; window.__world.skyRate = .12; g.hc('صحيت بعد ٨ ساعات ودمك كامل'); }, 2600);
  }
  const doAction = () => { if (action) { action.run(); action = null; actBtn.style.display = 'none'; } };
  actBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); doAction(); });
  addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat) doAction(); });

  /* ================= wild dragons ================= */
  const dragons = [], shots = [];
  /* a light copy of a dragon's shape: nearby points are merged, the bones stay as they are */
  const lighter = new Map();
  function lite(geo) {
    let out = lighter.get(geo); if (out) return out;
    const pos = geo.attributes.position, joint = geo.attributes.skinIndex, weight = geo.attributes.skinWeight;
    geo.computeBoundingBox();
    const b = geo.boundingBox, cell = Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / (mobile ? 62 : 85);
    const first = new Map(), to = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      let bone = 0;
      if (joint) { let best = weight.getX(i); bone = joint.getX(i); for (const [w, j] of [[weight.getY(i), joint.getY(i)], [weight.getZ(i), joint.getZ(i)], [weight.getW(i), joint.getW(i)]]) if (w > best) { best = w; bone = j; } }
      const key = Math.round(pos.getX(i) / cell) + ',' + Math.round(pos.getY(i) / cell) + ',' + Math.round(pos.getZ(i) / cell) + ',' + bone;
      let v = first.get(key); if (v === undefined) first.set(key, v = i); to[i] = v;
    }
    const src = geo.index, count = src ? src.count : pos.count, index = [];
    const parts = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
    out = new geo.constructor();
    for (const name in geo.attributes) out.setAttribute(name, geo.attributes[name]);
    for (const part of parts) {
      const start = index.length;
      for (let i = part.start; i + 2 < Math.min(part.start + part.count, count); i += 3) {
        const a = to[src ? src.getX(i) : i], c = to[src ? src.getX(i + 1) : i + 1], d = to[src ? src.getX(i + 2) : i + 2];
        if (a !== c && c !== d && a !== d) index.push(a, c, d);
      }
      if (geo.groups.length) out.addGroup(start, index.length - start, part.materialIndex);
    }
    const Typed = pos.count > 65535 ? Uint32Array : Uint16Array;
    out.setIndex(new (Object.getPrototypeOf(Attr))(Typed.from(index), 1));
    lighter.set(geo, out); return out;
  }
  const orb = g.makeOrbGeo(); orb.computeBoundingSphere(); const orbR = orb.boundingSphere.radius || 1;
  const mine = g.getD();
  const kinds = g.ur.filter(d => d.m).sort(() => Math.random() - .5), COUNT = mobile ? 15 : 18;
  Array.from({ length: COUNT }, (_, n) => kinds[n % kinds.length]).forEach((def, n) => {
    const model = cloneRig(def.m.root), root = new g.Group(), mats = [];
    model.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); mats.push({ m: o.material, c: o.material.color.clone() }); o.frustumCulled = false; o.castShadow = false; o.visible = true; o.geometry = lite(o.geometry); } });
    model.visible = true; root.add(model); root.rotation.order = 'YXZ'; g.scene.add(root);
    const mixer = new g.Mixer(model), act = {};
    for (const k of ['Idle', 'Walk', 'Fly']) act[k] = mixer.clipAction(def.m.act[k].getClip());
    /* spread evenly over the whole map, a few close enough to see from the start */
    const a = n * 2.39996 + 1, r = n === 0 ? 190 : 230 + Math.sqrt(n / COUNT) * 1500;
    const home = V(clamp(cave.x + Math.cos(a) * r, -2200, 2200), 0, clamp(cave.z + Math.sin(a) * r, -2200, 2200)); home.y = floorAt(home.x, home.z);
    const d = { id: 'wild' + n, def, element: ELEMENT[def.key] || 'fire', root, model, mixer, act, mats, home, head: model.getObjectByName(def.m.head.name),
      yaw: rand(0, 6.28), state: '', clip: '', t: 0, hpLeft: 100, angry: 0, cool: 2, breath: 0, charge: 0, wait: 0, goal: V(), sleeper: n === 0, seen: 0, radius: rand(70, 160), height: rand(40, 100), turnWay: n % 3 ? 1 : -1, skip: n % 3, lag: 0, near: true };
    if (n % 3 === 2) { d.state = 'ground'; d.t = rand(10, 30); root.position.set(home.x, home.y + UP, home.z); }
    else { d.state = 'fly'; d.t = rand(15, 40); root.position.set(home.x, home.y + 60, home.z); }
    dragons.push(d);
  });
  /* far dragons are animated less often; only close ones cast shadows */
  let tickNo = 0;
  function animate(d, dt, dist) {
    d.lag += dt;
    if (!d.root.visible) { d.lag = 0; return; }
    if (dist > 300 && (tickNo + d.skip) % 3) return;
    d.mixer.update(d.lag); d.lag = 0;
  }
  const view = V(0, 0, -1);
  function clip(d, name) {
    if (d.clip === name) return;
    const next = d.act[name].reset().play(); if (d.clip) d.act[d.clip].crossFadeTo(next, .4, false); d.clip = name;
  }
  const centre = d => V(d.root.position.x, d.root.position.y + 1.5, d.root.position.z);
  const mouthOf = d => { d.root.updateMatrixWorld(true); return d.head.getWorldPosition(V()).addScaledVector(V(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)), 2 * d.def.size); };

  function damage(d, amount) {
    if (d.state === 'dead' || d.crew) return;
    d.hpLeft = Math.max(0, d.hpLeft - amount); d.seen = 4;
    if (!inside(S.p)) d.angry = 45;
    if (d.state === 'ground' && d.angry) { d.t = 0; d.cool = Math.min(d.cool, 1); }
    if (d.hpLeft <= 0) {
      window.__acc?.add('kills');
      d.state = 'dead'; d.t = 45; d.angry = 0; d.breath = d.charge = 0; d.mixer.timeScale = .15;
      for (const x of d.mats) x.m.color.copy(x.c).multiplyScalar(.3);
      g.hc(`وقّعت ${d.def.name} 🔥`); g.play('roar3', { v: 1.3, r: .7, echo: .7 });
    } else if (amount > 15) g.play('roar1', { v: .9, r: .9 + Math.random() * .3 });
  }
  /* my explosions: full harm close by, half at the edge */
  const impact = window.__fx.impact;
  window.__fx.impact = b => {
    impact(b);
    if (window.__mp?.active) return;
    for (const d of dragons) {
      const dist = centre(d).distanceTo(b.p);
      if (dist < 9) damage(d, 8 + b.power * 30); else if (dist < 9 + b.power * 12) damage(d, 4 + b.power * 12);
    }
  };

  function shoot(d, strong) {
    const from = mouthOf(d), lead = from.distanceTo(S.p) / (strong ? 95 : 140);
    const to = V(S.p.x - Math.sin(S.yaw) * S.speed * lead * .6 + rand(-3, 3), S.p.y + rand(-1, 2), S.p.z - Math.cos(S.yaw) * S.speed * lead * .6 + rand(-3, 3));
    const mat = new g.MeshBasicMaterial({ color: new g.Color(`rgb(${TINTS[d.element]})`), transparent: true, depthWrite: false, blending: g.AdditiveBlending });
    const mesh = new g.Mesh(orb, mat); mesh.scale.setScalar((strong ? 3 : 1.1) / orbR); mesh.position.copy(from); g.scene.add(mesh);
    shots.push({ p: from, v: to.sub(from).normalize().multiplyScalar(strong ? 95 : 140), element: d.element, strong, mesh, life: 3.5 });
    g.play(strong ? 'boom' : 'whoosh', { v: strong ? .9 : .5, r: strong ? .6 : 1.2 });
  }
  function moveShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.life -= dt;
      const steps = Math.ceil(s.v.length() * dt / 3) || 1; let end = s.life <= 0, struck = false;
      for (let k = 0; k < steps && !end; k++) {
        s.p.addScaledVector(s.v, dt / steps);
        if (s.p.distanceTo(S.p) < (s.strong ? 7.5 : 5)) struck = end = true;
        else if (s.p.y < floorAt(s.p.x, s.p.z) || (inside(s.p) && !inside(S.p))) end = true;
      }
      s.mesh.position.copy(s.p);
      window.__fx.linger(s.element, s.p.clone(), s.strong ? 2 : .8, s.strong ? .45 : .2);
      if (!end) continue;
      if (struck) hurt(s.strong ? 24 : 7, s.element, s.strong, s.p.clone().sub(s.v));
      else if (s.strong && s.p.distanceTo(S.p) < 13) hurt(10, s.element, false, s.p);
      if (s.strong) { window.__fx.linger(s.element, s.p.clone(), 3.5, 2.5); g.play('boom2', { v: .6, r: .8 }); }
      g.scene.remove(s.mesh); s.mesh.material.dispose(); shots.splice(i, 1);
    }
  }

  function think(d, dt) {
    const p = d.root.position, dist = Math.hypot(p.x - S.p.x, p.z - S.p.z), night = clock >= 20 || clock < 5;
    /* only what the camera can see is drawn */
    const ex = p.x - g.cam.position.x, ey = p.y - g.cam.position.y, ez = p.z - g.cam.position.z;
    d.root.visible = dist < (mobile ? 380 : 750) && (dist < 30 || ex * view.x + ey * view.y + ez * view.z > Math.hypot(ex, ey, ez) * .3);
    d.seen -= dt;
    if (d.state === 'dead') {
      const floor = floorAt(p.x, p.z) + 1;
      p.y = Math.max(floor, p.y - 28 * dt); d.root.rotation.z += (1.35 - d.root.rotation.z) * Math.min(1, dt * 2); d.root.rotation.x = 0;
      d.t -= dt;
      if (d.t <= 0 && dist > 120) {
        d.state = 'fly'; d.t = 30; d.hpLeft = 100; d.mixer.timeScale = 1; d.root.rotation.z = 0; p.set(d.home.x, d.home.y + 60, d.home.z);
        for (const x of d.mats) x.m.color.copy(x.c);
      }
      animate(d, dt, dist);
      return;
    }
    if (d.angry > 0) { d.angry -= dt; if (dist > 450 || dead || inside(S.p)) d.angry = 0; }
    const flyHeight = floorAt(p.x, p.z) + UP;
    let tx = p.x, ty = p.y, tz = p.z, speed = 0, face = null, pitch = 0;
    if (d.crew) { const m = crewMove(d, dt); ({ tx, ty, tz, speed, face } = m); d.gait = m.gait; }
    else if (d.angry > 0) {
      const toFly = S.mode === 'fly' || dist > 70 || S.p.y - flyHeight > 12;
      face = Math.atan2(-(S.p.x - p.x), -(S.p.z - p.z));
      if (toFly) {
        d.state = 'attack-air'; const side = Math.sin(performance.now() / 2600 + d.home.x) * 30;
        const ux = (p.x - S.p.x) / (dist || 1), uz = (p.z - S.p.z) / (dist || 1);
        tx = S.p.x + ux * 38 - uz * side; tz = S.p.z + uz * 38 + ux * side; ty = Math.max(S.p.y + 6, floorAt(tx, tz) + 10);
        speed = dist > 110 ? 75 : 36;
      } else {
        d.state = 'attack-ground'; speed = dist > 30 ? 13 : 0; tx = S.p.x; tz = S.p.z; ty = flyHeight;
        if (p.y > flyHeight + 2) speed = 30;
      }
      /* attacks: a quick shot, a heavy charged one, or a breath when close */
      if (d.breath > 0) {
        d.breath -= dt;
        const from = mouthOf(d), to = S.p.clone().sub(from), far = to.length(); to.normalize();
        window.__fx.emit(d.element, from, to, 12, dt, d.id);
        if (far < 42) { hurt(9 * dt, d.element, false, from); flash = Math.max(flash, .35); if (d.element === 'ice') status.chill = Math.max(status.chill, 1.5); }
      } else if (d.charge > 0) {
        d.charge -= dt; window.__fx.linger(d.element, mouthOf(d), 1.6 - d.charge, .2);
        if (d.charge <= 0) { shoot(d, true); d.cool = rand(2.6, 4); }
      } else if ((d.cool -= dt) <= 0 && dist < 190) {
        const r = Math.random();
        if (dist < 36 && r < .45) { d.breath = 1.7; d.cool = rand(2.5, 4); g.play('roar2', { v: .9, r: 1.1 }); }
        else if (r > .72) { d.charge = 1.2; g.play('roar3', { v: 1, r: .85 }); }
        else { shoot(d, false); d.cool = rand(1.4, 2.6); }
      }
    } else {
      d.breath = d.charge = 0;
      if (d.state.startsWith('attack')) { d.state = p.y > flyHeight + 4 ? 'fly' : 'ground'; d.t = rand(8, 20); }
      if (d.hpLeft < 100) d.hpLeft = Math.min(100, d.hpLeft + dt * 2);
      /* one of them sleeps in the cave at night */
      if (d.sleeper && night && dist > 130 && Math.hypot(S.p.x - cave.x, S.p.z - cave.z) > 90) {
        const x = cave.x - cave.ez * 17, z = cave.z + cave.ex * 17;
        p.set(x, floorAt(x, z) + UP, z); d.state = 'sleep'; d.yaw = Math.atan2(-cave.ex, -cave.ez);
      }
      d.t -= dt;
      if (d.state === 'sleep') {
        ty = flyHeight; d.mixer.timeScale = .3;
        if (!night && dist > 90) { d.state = 'fly'; d.t = 30; d.mixer.timeScale = 1; p.set(cave.x, cave.y + H + 30, cave.z); }
      } else if (d.state === 'fly') {
        const t = performance.now() / 1000, a = t * d.turnWay * 30 / d.radius + d.home.x;
        tx = d.home.x + Math.cos(a) * d.radius; tz = d.home.z + Math.sin(a) * d.radius; ty = floorAt(tx, tz) + d.height + Math.sin(t / 3 + d.home.z) * 12; speed = 32;
        if (d.t <= 0) {
          for (let i = 0; i < 40; i++) { d.goal.set(d.home.x + rand(-90, 90), 0, d.home.z + rand(-90, 90)); if (g.ground(d.goal.x, d.goal.z) > 1.5 && g.ground(d.goal.x, d.goal.z) < 80) break; }
          d.goal.y = floorAt(d.goal.x, d.goal.z) + UP; d.state = 'land';
        }
      } else if (d.state === 'land') {
        tx = d.goal.x; ty = d.goal.y; tz = d.goal.z; speed = clamp(p.distanceTo(d.goal) * .6, 6, 26);
        if (p.distanceTo(d.goal) < 2.5) { d.state = 'ground'; d.t = rand(18, 40); d.wait = 0; }
      } else if (d.state === 'ground') {
        ty = flyHeight;
        if ((d.wait -= dt) <= 0) { d.walking = Math.random() < .55; d.wait = rand(3, 8); d.heading = rand(0, 6.28); if (Math.random() < .2 && dist < 200) g.play('roar1', { v: .3 * (1 - dist / 200), r: 1 }); }
        if (d.walking) {
          const x = p.x - Math.sin(d.heading) * 5, z = p.z - Math.cos(d.heading) * 5;
          if (g.ground(x, z) < 1 || Math.abs(g.ground(x, z) - g.ground(p.x, p.z)) > 3) d.heading += 3;
          tx = x; tz = z; speed = 5;
        }
        if (d.t <= 0) { d.state = 'fly'; d.t = rand(30, 60); }
      }
    }
    const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
    if (speed && len > .4) {
      const step = Math.min(len, speed * dt); p.x += dx / len * step; p.y += dy / len * step; p.z += dz / len * step;
      if (flat > 1) { if (face === null) face = Math.atan2(-dx, -dz); pitch = clamp(Math.atan2(dy, flat), -.6, .5); }
    }
    const floor = floorAt(p.x, p.z) + UP, airborne = p.y > floor + 3;
    if (!airborne) { p.y = floor; pitch = 0; } 
    const before = d.yaw;
    if (face !== null) d.yaw += wrap(face - d.yaw) * Math.min(1, dt * 3);
    d.root.rotation.y = d.yaw; d.root.rotation.x += (pitch - d.root.rotation.x) * Math.min(1, dt * 3); /* lean into the turns */
    const bank = airborne && dt > 0 ? clamp(wrap(d.yaw - before) / dt * .9, -.7, .7) : 0;
    d.root.rotation.z += (bank - d.root.rotation.z) * Math.min(1, dt * 3);
    clip(d, airborne ? 'Fly' : (speed && len > 1) || (d.crew && d.gait && len > 1.5) ? 'Walk' : 'Idle');
    /* wingbeat: hard when climbing or setting off, easier on the way down */
    if (d.state !== 'sleep') d.mixer.timeScale = airborne ? clamp(1.15 + pitch * 1.4 + (speed > 50 ? .4 : 0), .75, 1.9) : d.crew && speed > 8 ? clamp(speed / 9, 1, 2.6) : d.crew && d.nap ? .25 : 1;
    animate(d, dt, dist);
  }

  /* ================= the herd: a roar held for five seconds, and I am their leader ================= */
  const NEED = 5;
  let roared = 0, quiet = 0, crew = false, ready = false, crewTime = 0, form = '';
  const wasAt = V(), moved = V(), anchor = V();
  const living = () => dragons.filter(d => d.crew && d.state !== 'dead');
  const airborneMe = () => (S.mode === 'fly' || S.mode === 'takeoff') && !inside(S.p);

  /* a free place to stand near me, away from the others */
  function place(d, tight) {
    const home = inside(S.p), cx = home ? cave.x : S.p.x, cz = home ? cave.z : S.p.z;
    const near = home ? R + 8 : 15, wide = home ? R + 45 : tight ? 45 : 65;
    let x = cx, z = cz;
    for (let i = 0; i < 30; i++) {
      const a = rand(0, 6.283), r = rand(near, wide);
      x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r;
      if (g.ground(x, z) > .5 && !living().some(o => o !== d && Math.hypot(o.spot.x - x, o.spot.z - z) < 10)) break;
    }
    d.spot.set(x, 0, z);
  }
  function act(d, name, time) { d.doing = name; d.doFor = time; }

  function call() {
    const again = crew;
    crew = true; crewTime = 0; ready = false; roared = 0; wasAt.copy(S.p); anchor.copy(S.p); form = '';
    const all = dragons.filter(d => d.state !== 'dead');
    all.forEach((d, i) => {
      const p = d.root.position, far = Math.hypot(p.x - S.p.x, p.z - S.p.z);
      d.crew = true; d.joined = false; d.angry = 0; d.breath = d.charge = 0; d.state = 'crew'; d.mixer.timeScale = 1; d.nap = false;
      d.slot = i; d.spot = d.spot || V(); act(d, 'come', 20);
      if (far > 420) { p.x = S.p.x + (p.x - S.p.x) / far * 420; p.z = S.p.z + (p.z - S.p.z) / far * 420; p.y = floorAt(p.x, p.z) + 70; }
    });
    all.forEach(d => place(d, true));
    g.hc(again ? '🐉 القطيع جايلك' : '🐉 القطيع سمعك… إنت القائد');
    [0, 600, 1300].forEach((ms, i) => setTimeout(() => g.play('roar' + (i + 1), { v: .8, r: .7 + i * .16, echo: .8 }), 900 + ms));
  }
  function disband(text) {
    for (const d of living()) { d.state = d.root.position.y > floorAt(d.root.position.x, d.root.position.z) + UP + 4 ? 'fly' : 'ground'; d.t = rand(6, 16); d.wait = 0; }
    for (const d of dragons) { d.crew = false; d.nap = false; }
    crew = false; if (text) g.hc(text);
  }

  /* flying: a tidy arrowhead behind the leader */
  function flock(d) {
    const p = d.root.position;
    if (d.joined) { p.x += moved.x; p.y += moved.y; p.z += moved.z; }
    const row = Math.floor(d.slot / 2) + 1, side = d.slot % 2 ? 1 : -1, back = 11 + row * 8.5, out = side * (6 + row * 6.5);
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), x = S.p.x - fx * back - fz * out, z = S.p.z - fz * back + fx * out;
    let y = Math.max(S.p.y + 1 + Math.sin(performance.now() / 800 + d.slot) * 1.4 - Math.sin(S.pitch) * back * .6, floorAt(x, z) + 7);
    const flat = Math.hypot(x - p.x, z - p.z), far = Math.hypot(flat, y - p.y);
    d.joined = far < (d.joined ? 60 : 28);
    const speed = far < .6 ? 0 : clamp(far * 1.1, 0, d.joined ? 55 : 130);
    if (flat > 45) y = Math.max(y, floorAt(p.x, p.z) + 30);
    return { tx: x, ty: y, tz: z, speed, face: flat < 14 ? S.yaw : null, gait: false };
  }

  /* on the ground: they stay around me and live their own lives */
  function roam(d, dt) {
    const p = d.root.position, gap = Math.hypot(p.x - anchor.x, p.z - anchor.z);
    d.nap = false; d.doFor -= dt;
    if (d.doing !== 'come' && d.doing !== 'walk' && gap > (inside(S.p) ? R + 70 : 85)) { place(d); act(d, 'come', 15); }
    const flat = Math.hypot(d.spot.x - p.x, d.spot.z - p.z);
    let x = d.spot.x, z = d.spot.z, y = floorAt(x, z) + UP, speed = 0, face = null;
    if (d.doing === 'come' || d.doing === 'walk') {
      speed = d.doing === 'walk' ? 6 : clamp(flat * .8, 8, 110);
      if (flat > 45) y = Math.max(y, floorAt(p.x, p.z) + 28);
      if (flat < 2.5 || d.doFor <= 0) act(d, 'idle', rand(2, 6));
    } else {
      x = p.x; z = p.z; y = floorAt(x, z) + UP;
      if (d.doing === 'hop') {                                   /* a short turn in the air */
        const a = performance.now() / 1800 + d.slot;
        x = d.spot.x + Math.cos(a) * 12; z = d.spot.z + Math.sin(a) * 12; y = floorAt(x, z) + 16; speed = 16;
      } else {
        if (p.y > y + 1.5) speed = 22;                           /* come down first */
        if (d.doing === 'look') face = Math.atan2(-(S.p.x - p.x), -(S.p.z - p.z));
        if (d.doing === 'turn') face = d.heading;
        d.nap = d.doing === 'nap';
      }
      if (d.doFor <= 0) {
        const r = Math.random();
        if (r < .34) { place(d); act(d, 'walk', 14); }
        else if (r < .5) act(d, 'look', rand(2, 5));
        else if (r < .64) { d.heading = rand(0, 6.283); act(d, 'turn', rand(2, 5)); }
        else if (r < .76) act(d, 'idle', rand(3, 7));
        else if (r < .85) act(d, 'nap', rand(8, 16));
        else if (r < .93 && !inside(S.p)) { d.spot.set(p.x, 0, p.z); act(d, 'hop', rand(6, 10)); }
        else { act(d, 'idle', 3); g.play('roar' + (1 + (Math.random() * 3 | 0)), { v: .25, r: .8 + Math.random() * .4 }); }
      }
    }
    return { tx: x, ty: y, tz: z, speed, face, gait: speed > .5 };
  }
  function crewMove(d, dt) { return airborneMe() ? flock(d) : roam(d, dt); }

  const crewBtn = el('crew', '', 'button');
  const crewPress = () => { if (crew) disband('القطيع رجع لحياته'); };
  crewBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); crewPress(); });
  addEventListener('keydown', e => { if (e.code === 'KeyB' && !e.repeat) crewPress(); });
  function crewStep(dt) {
    let label = '';
    if (g.getRoar() && !dead) { S.shake = Math.max(S.shake, .3); quiet = 0; if (roared >= 0) roared += dt; }
    else if ((quiet += dt) > .5) roared = 0;
    if (roared >= NEED) { call(); roared = -1; }                 /* once per roar, however long it is held */
    if (roared > .8) label = `📣 ${crew ? 'بتنادي القطيع' : 'بتنادي التنانين'}… ${Math.floor(roared)} / ${NEED}`;
    if (crew) {
      crewTime += dt;
      moved.copy(S.p).sub(wasAt); wasAt.copy(S.p);
      if (moved.length() > 25) moved.set(0, 0, 0);
      const now = airborneMe() ? 'air' : 'ground';
      if (now !== form) {                                        /* took off, or came down */
        form = now; anchor.copy(S.p);
        for (const d of living()) { d.joined = false; if (now === 'ground') { place(d, true); act(d, 'come', 20); } }
      } else if (now === 'ground') {
        if (Math.hypot(S.p.x - anchor.x, S.p.z - anchor.z) > 22) anchor.copy(S.p);
      }
      if (dead) disband();
      else if (!label) {
        const all = living().length, here = living().filter(d => Math.hypot(d.root.position.x - S.p.x, d.root.position.z - S.p.z) < 130).length;
        if (!ready && (here >= all || crewTime > 20)) { ready = true; g.hc('القطيع كله معاك 🐉'); }
        label = (ready ? '✋ خليهم يروحوا' : `🐉 جايين… ${here} / ${all}`) + (mobile ? '' : ' (B)');
      }
    }
    crewBtn.style.display = label ? 'block' : 'none';
    crewBtn.style.pointerEvents = crew ? 'auto' : 'none';
    if (crewBtn.textContent !== label) crewBtn.textContent = label;
  }

  /* my breath on them */
  function stream(from, dir, element, dt, reach) {
    for (const d of dragons) {
      const c = centre(d).sub(from), along = c.dot(dir);
      if (along < -2 || along > reach + 5) continue;
      if (c.addScaledVector(dir, -along).length() < 6 + along * .18) damage(d, 16 * dt * g.getD().power);
    }
  }

  /* the roar has its own path: pushed hard, thickened in the low end, then held just under clipping */
  let bus = null;
  window.__roarBus = (ctx, out) => {
    if (bus && bus.context === ctx) return bus;
    bus = ctx.createGain(); bus.gain.value = 2.6;
    const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 180; low.gain.value = 8;
    const grit = ctx.createWaveShaper(); grit.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 511.5 - 1) * 1.8));
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -4; limit.ratio.value = 18; limit.knee.value = 2; limit.attack.value = .003; limit.release.value = .2;
    bus.connect(low).connect(grit).connect(limit).connect(out);
    return bus;
  };

  window.__world = {
    cave, dragons, hurt, stream, skyRate: 30, inside,
    get hp() { return hp; }, get clock() { return clock; },
    /* inside the cave the camera stays inside too */
    camera(cam) {
      if (window.__mp?.active || !inside(S.p)) return;
      const c = cam.position, x = c.x - cave.x, z = c.z - cave.z, d = Math.hypot(x, z), max = R * .84;
      if (d > max && !doorway(c, .6)) { c.x = cave.x + x / d * max; c.z = cave.z + z / d * max; }
      const top = roof(c.x, c.z); if (top > -1e8) c.y = Math.min(c.y, top - 3, cave.y + H * .5);
      c.y = Math.max(c.y, floorAt(c.x, c.z) + 3);
    }
  };

  /* walls: in and out only through the door */
  function walls() {
    const p = S.p, x = p.x - cave.x, z = p.z - cave.z, d = Math.hypot(x, z) || 1;
    if (d > R + 12 || p.y > cave.y + H + 6) { wasIn = false; return; }
    /* leaving by the door: a climbing dragon is held under the arch until it is out */
    if (wasIn && Math.abs(wrap(Math.atan2(z, x) - cave.door)) < .55) {
      p.y = Math.min(p.y, cave.y + (S.mode === 'fly' ? H * .36 : H * .5)); wasIn = inside(p); return;
    }
    if (doorway(p, .55)) { wasIn = inside(p); return; }
    const h = clamp((p.y - cave.y) / H, 0, .98), r = Math.sqrt(1 - h * h) * R;
    if (wasIn) {
      if (d > r - 4) { const k = Math.max(r - 4, 0) / d; p.x = cave.x + x * k; p.z = cave.z + z * k; S.speed *= .9; }
      p.y = Math.min(p.y, cave.y + (S.mode === 'fly' ? H * .4 : H - 7));
      if (S.mode === 'fly') S.vy = Math.min(S.vy, 0);
    } else if (d < r + 4) {
      if (p.y > cave.y + H * .6) { p.y = Math.max(p.y, roof(p.x, p.z) + 4); if (S.mode === 'fly') S.vy = Math.max(S.vy, 0); }
      else { p.x = cave.x + x / d * (r + 4); p.z = cave.z + z / d * (r + 4); S.speed *= .9; }
    }
  }

  let last = performance.now(), shown = true;
  function show(on) {
    if (on === shown) return; shown = on;
    for (const e of [clockBox, hpRow, hurtBox]) e.style.display = on ? '' : 'none';
    if (!on) { if (crew) disband(); crewBtn.style.display = actBtn.style.display = foe.style.display = 'none'; for (const d of dragons) d.root.visible = false; for (const s of shots) g.scene.remove(s.mesh); shots.length = 0; }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, .05); last = now;
    step(dt);
  }
  function step(dt) {
    if (window.__mp?.active || document.getElementById('home')) { show(false); return; }
    show(true);
    const W = window.__world;

    /* time passes; the T key and the time buttons move the clock too */
    const chosen = g.getTime();
    if (sky >= 0 && chosen !== sky) clock = [6, 12, 17.5, 22][chosen];
    else clock = (clock + dt / HOUR) % 24;
    const want = skyFor(clock);
    if (want !== chosen) g.setTime(want, true);
    sky = want;
    if (busy <= 0 && W.skyRate > 1) W.skyRate = .12;
    const hh = Math.floor(clock), mm = Math.floor((clock - hh) * 6) * 10;
    timeText.textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    clockIcon.textContent = ['🌅 الشروق', '☀️ النهار', '🌇 الغروب', '🌙 الليل'][want];
    const cx = cave.x - S.p.x, cz = cave.z - S.p.z;
    caveDist.textContent = inside(S.p) ? 'إنت جواه' : Math.round(Math.hypot(cx, cz)) + 'م';
    arrow.style.transform = `rotate(${-wrap(Math.atan2(-cx, -cz) - S.yaw)}rad)`;
    arrow.style.visibility = inside(S.p) ? 'hidden' : 'visible';

    busy -= dt; safe -= dt; cool -= dt;
    if (dead) {
      dead -= dt; S.speed = 0; S.vy = 0; S.charging = false;
      if (dead <= 0) { dead = 0; hp = 100; safe = 5; toCave(); fade.style.opacity = 0; fade.style.pointerEvents = 'none'; g.hc('رجعت للحياة في الكهف'); }
    } else {
      walls();
      if (status.burn > 0) { status.burn -= dt; hurt(2 * dt, 'fire', false, S.p); flash = Math.max(flash, .18); }
      if (status.poison > 0) { status.poison -= dt; hurt(1.6 * dt, 'venom', false, S.p); flash = Math.max(flash, .2); flashColor = TINTS.venom; }
      if (status.chill > 0) { status.chill -= dt; S.speed *= 1 - dt * .9; flash = Math.max(flash, .2); flashColor = TINTS.ice; }
    }

    tickNo++;
    g.cam.getWorldDirection(view);
    crewStep(dt);
    for (const d of dragons) think(d, dt);
    moveShots(dt);
    /* my shots go off when they reach a wild dragon */
    for (const b of g.projectiles) for (const d of dragons) if (d.state !== 'dead' && !d.crew && centre(d).distanceTo(b.p) < 4.5 * d.def.size) b.life = 0;

    /* the health bar of the dragon being fought */
    let shownFoe = false;
    const f = dragons.filter(d => d.state !== 'dead' && (d.angry > 0 || d.seen > 0) && d.root.visible).sort((a, b) => a.root.position.distanceTo(S.p) - b.root.position.distanceTo(S.p))[0];
    if (f) {
      const s = centre(f); s.y += 7; s.project(g.cam);
      if (s.z < 1 && Math.abs(s.x) < 1 && Math.abs(s.y) < 1) {
        shownFoe = true; foe.style.left = (s.x + 1) / 2 * innerWidth + 'px'; foe.style.top = (1 - s.y) / 2 * innerHeight + 'px';
        foe.firstChild.textContent = f.def.name; foe.querySelector('i').style.width = f.hpLeft + '%';
      }
    }
    foe.style.display = shownFoe ? 'block' : 'none';

    flash = Math.max(0, flash - dt * .9);
    hurtBox.style.opacity = Math.max(flash, hp < 25 && !dead ? .25 + Math.sin(performance.now() / 250) * .1 : 0);
    hurtBox.style.background = `radial-gradient(transparent 35%,rgba(${flash > 0 ? flashColor : '255,0,0'},.85))`;
    hpText.textContent = `الدم ${Math.ceil(hp)}%`; hpBar.style.width = hp + '%';
    action = choose();
    actBtn.style.display = action ? 'block' : 'none';
    if (action) { const t = action.text + (mobile ? '' : ' (V)'); if (actBtn.textContent !== t) actBtn.textContent = t; }
  }
  window.__world.tick = step;
  toCave();
  g.setTime(skyFor(clock), true); sky = skyFor(clock);
  g.hc('صباح الخير 🐉 ده كهفك… اخرج منه واستكشف');
  requestAnimationFrame(frame);
}
})();
