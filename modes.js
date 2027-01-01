/* Last Dragon — room game modes: ring race, boss hunt, egg theft, bomb. The host decides everything.
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const MODES = {
  ffa: ['⚔️ الكل ضد الكل', 'كل واحد لنفسه، وأكتر قتلات يكسب.'],
  rings: ['💍 سباق الحلقات', 'مضمار طويل: عدّي من الحلقة الدهبي بالترتيب. أول واحد يخلص لفتين يكسب، وتقدر تضرب اللي قدامك.'],
  boss: ['🐉 صيد الوحش', 'كلكم ضد تنين عملاق. اللي يموت مبيرجعش وبيتفرج. اقتلوه قبل ما تموتوا كلكم.'],
  eggs: ['🥚 سرقة البيض', 'فريقين: اسرق بيض عش العدو وارجع بيه لعشك، واحرس بيضكم.'],
  bomb: ['💣 القنبلة', 'اللي معاه القنبلة يضرب أو يلمس حد علشان تنتقل له. لو انفجرت فيك تخرج.'],
};
const RINGS = 24, LAPS = 2, RING_R = 20, TRACK_X = 850, TRACK_Z = 430, NEST_X = 210, EGGS = 5, FUSE = 25, BOSS_R = 32;
const TEAM = [['🔴', 'الأحمر', '#ff5a4d', 0xff4433], ['🔵', 'الأزرق', '#4da3ff', 0x3388ff]];
const MP = window.__mp, G = () => window.__g;
const api = () => MP.api;
let S = {}, prev = {}, since = {}, sendAcc = 0, shotAcc = 0, objs = {}, shownOut = {}, boss = null;
const mode = () => MP.mode;
const list = () => [...MP.players.values()];
const teamOf = id => S.teams?.[id];
const ground = (x, z) => Math.max(G().ground(x, z), 0);
const nestPos = t => { const x = t ? NEST_X : -NEST_X; return { x, y: ground(x, 0) + 42, z: 0 }; };          /* on a pillar, above the trees */

/* the same rings for everyone, made from one number */
function rings(seed) {
  let n = seed; const rnd = () => (n = (n * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: RINGS }, (_, i) => {
    const a = i / RINGS * Math.PI * 2, x = Math.cos(a) * TRACK_X + (rnd() - .5) * 60, z = Math.sin(a) * TRACK_Z + (rnd() - .5) * 60;
    const back = a - Math.PI / RINGS;                   /* stay above a hill on the way in */
    const high = Math.max(ground(x, z), ground(Math.cos(back) * TRACK_X, Math.sin(back) * TRACK_Z));
    return { x, y: high + 65 + rnd() * 45, z, yaw: Math.atan2(-Math.sin(a) * TRACK_X, Math.cos(a) * TRACK_Z) };
  });
}
/* how big the play area is in this mode */
const arena = () => mode() === 'rings' ? { r: 1100, top: 520 } : { r: 320, top: 260 };
let track = null, trackSeed = 0;
const getTrack = () => (S.seed && S.seed !== trackSeed ? (trackSeed = S.seed, track = rings(S.seed)) : track);

/* ---------- lobby ---------- */
function assign() {
  if (mode() !== 'eggs') return;
  S.teams ||= {};
  for (const id of Object.keys(S.teams)) if (!MP.players.has(id)) delete S.teams[id];
  for (const p of list()) if (S.teams[p.id] === undefined) {
    const red = Object.values(S.teams).filter(t => t === 0).length, blue = Object.values(S.teams).length - red;
    S.teams[p.id] = red <= blue ? 0 : 1;
  }
}
function push() {
  if (!MP.isHost) return;
  S.sc = Object.fromEntries(list().map(p => [p.id, p.score]));        /* the guests' scoreboards */
  api().broadcast({ t: 'm', mode: mode(), s: S });
}
function setMode(m) {
  if (!MP.isHost || !MODES[m]) return;
  MP.mode = m; S = {}; assign(); push(); api().lobby();
}
function joined() { if (!MP.isHost) return; assign(); if (MP.playing && (mode() === 'bomb' || mode() === 'boss')) { const p = list().at(-1); S.out[p.id] = 1; } push(); }
function left(id) {
  if (!MP.isHost) return;
  if (S.carry && S.carry[id] !== undefined) drop(id);
  if (S.teams) delete S.teams[id];
  delete prev[id];
  if (MP.playing && S.holder === id) newBomb();
  if (MP.playing) check();
  push();
}
function lobbyHtml() {
  const pick = MP.isHost
    ? `<div id="md-pick">${Object.entries(MODES).map(([k, v]) => `<button data-m="${k}" class="${mode() === k ? 'on' : ''}">${v[0]}</button>`).join('')}</div>`
    : `<p><strong>${MODES[mode()][0]}</strong></p>`;
  return `<div class="mp-lobby-env">${pick}<p class="mp-hint">${MODES[mode()][1]}</p>${mode() === 'eggs' ? '<button id="md-team">🔁 بدّل فريقي</button>' : ''}</div>`;
}
function bindLobby(root) {
  root.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => setMode(b.dataset.m); });
  const t = root.querySelector('#md-team');
  if (t) t.onclick = () => MP.isHost ? swap(MP.myId) : api().sendToHost({ t: 'mev', a: 'team' });
}
function swap(id) { if (MP.playing || !S.teams) return; S.teams[id] = S.teams[id] ? 0 : 1; push(); api().list(); }
function event(id, msg) { if (msg.a === 'team') swap(id); }
const tag = p => mode() === 'eggs' && teamOf(p.id) !== undefined ? TEAM[teamOf(p.id)][0] + ' ' : '';
function canStart() {
  assign();
  if (mode() === 'bomb' && MP.players.size < 2) return 'القنبلة محتاجة لاعبين على الأقل';
  if (mode() === 'eggs' && new Set(Object.values(S.teams)).size < 2) return 'لازم يبقى فيه لاعب على الأقل في كل فريق';
  return '';
}

/* ---------- match ---------- */
function hostStart() {
  const teams = S.teams;
  S = {}; prev = {}; since = {}; shotAcc = 0;
  if (mode() === 'eggs') { S = { teams, nest: [EGGS, EGGS], carry: {}, loose: [] }; assign(); }
  if (mode() === 'rings') S = { seed: 1 + (Math.random() * 2147483000 | 0), n: {} };
  if (mode() === 'boss') { const hp = 40 + 30 * MP.players.size; S = { out: {}, hp, max: hp, x: 0, y: 125, z: -110, yaw: 0, a: -Math.PI / 2 }; }
  if (mode() === 'bomb') { S = { out: {}, holder: '', left: FUSE }; newBomb(); }
}
function newBomb(not) {
  const alive = list().filter(p => !S.out[p.id]);
  const pool = alive.length > 1 ? alive.filter(p => p.id !== not) : alive;
  S.holder = pool[Math.random() * pool.length | 0]?.id || ''; S.left = FUSE; S.no = ''; S.noFor = 0;
}
function pass(to) {
  if (to === S.holder || S.out[to] || (to === S.no && S.noFor > 0)) return;
  S.no = S.holder; S.noFor = 2; S.holder = to;
  api().say(`💣 القنبلة راحت لـ ${MP.players.get(to)?.name || 'لاعب'}!`);
}
function drop(id) {
  const p = MP.players.get(id), team = S.carry[id];
  delete S.carry[id];
  const x = p?.x || 0, z = p?.z || 0;
  S.loose.push({ team, x, y: Math.max(ground(x, z) + 2, p?.y || 0), z, t: 20 });
}
function winner() {
  if (mode() === 'boss') return S.hp <= 0 ? '🏆 قتلتوا الوحش!' : '💀 الوحش كسب';
  if (mode() === 'eggs') return S.nest[0] === S.nest[1] ? '🤝 تعادل' : `${TEAM[S.nest[0] > S.nest[1] ? 0 : 1][0]} الفريق ${TEAM[S.nest[0] > S.nest[1] ? 0 : 1][1]} كسب (${S.nest[0]} - ${S.nest[1]})`;
  if (mode() === 'rings') return '🏁 انتهى السباق';
  if (mode() === 'bomb') return '💣 انتهت اللعبة';
  return '';
}
function end() { push(); api().finish(); }
function check() {
  if (!MP.playing) return;
  if (mode() === 'eggs' && (S.nest[0] === 0 && !Object.values(S.carry).includes(0) && !S.loose.some(e => e.team === 0) ||
      S.nest[1] === 0 && !Object.values(S.carry).includes(1) && !S.loose.some(e => e.team === 1))) end();
  if (mode() === 'bomb' && list().filter(p => !S.out[p.id]).length <= 1) end();
  if (mode() === 'boss' && (S.hp <= 0 || list().every(p => S.out[p.id]))) end();
}

/* a hit arrives at the host; true means "handled, no normal damage" */
function damage(victim, attacker) {
  if (mode() === 'boss') {
    if (victim === 'boss') { const a = MP.players.get(attacker); if (a && !a.dead && S.hp > 0) { S.hp--; a.score++; api().board(); check(); } return true; }
    return attacker !== 'boss';                       /* hunters cannot hurt each other */
  }
  if (mode() === 'bomb') { if (attacker === S.holder) { pass(victim); push(); } return true; }
  return mode() === 'eggs' && teamOf(victim) === teamOf(attacker);
}
function killed(victim) {
  if (mode() === 'boss') {                              /* one life: no coming back */
    S.out[victim] = 1; const p = MP.players.get(victim); if (p) p.respEnd = Infinity;
    push(); check(); return;
  }
  if (mode() === 'eggs' && S.carry[victim] !== undefined) { drop(victim); api().say('🥚 البيضة وقعت!'); push(); } }

function hostTick(dt) {
  const now = performance.now();
  for (const p of list()) { if (p.dead) { delete since[p.id]; delete prev[p.id]; } else since[p.id] ||= now; }
  if (mode() === 'rings') {
    const t = getTrack();
    for (const p of list()) {
      const a = prev[p.id]; if (!p.dead) prev[p.id] = { x: p.x, y: p.y, z: p.z };
      if (!a || p.dead) continue;
      const done = S.n[p.id] || 0, c = t[done % RINGS];
      const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, len = dx * dx + dy * dy + dz * dz;
      if (len > 3600) continue;                        /* moved by a respawn, not by flying */
      const k = len ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / len)) : 0;
      if (Math.hypot(a.x + dx * k - c.x, a.y + dy * k - c.y, a.z + dz * k - c.z) < RING_R + 3) {
        S.n[p.id] = done + 1; p.score = done + 1; api().board(); push();
        if (done + 1 >= RINGS * LAPS) { api().say(`🏁 ${p.name} خلّص السباق الأول!`); end(); return; }
      }
    }
  }
  if (mode() === 'boss') {
    S.a += dt * .22;
    const x = Math.cos(S.a) * 110, z = Math.sin(S.a) * 110;
    Object.assign(S, { x, z, y: Math.max(ground(x, z) + 90, 120 + Math.sin(S.a * 2.3) * 30), yaw: Math.atan2(Math.sin(S.a), -Math.cos(S.a)) });
    shotAcc += dt;
    const every = 2.6 / Math.sqrt(Math.min(4, MP.players.size)) * (S.hp < S.max / 3 ? .7 : 1);
    const targets = list().filter(p => !p.dead && now - since[p.id] > 3000);
    if (shotAcc > every && targets.length) {
      shotAcc = 0;
      const p = targets[Math.random() * targets.length | 0], d = Math.hypot(p.x - S.x, p.y - S.y, p.z - S.z) || 1;
      const pkt = { t: 'fire', owner: 'boss', p: [S.x, S.y, S.z], v: [(p.x - S.x) / d * 85, (p.y - S.y) / d * 85, (p.z - S.z) / d * 85], power: 1, shot: 'fire', hot: [1, .45, .1], red: [.8, .1, 0], k: 1 };
      api().broadcast(pkt); api().spawn(pkt);
      (objs.shots ||= []).push({ x: S.x, y: S.y, z: S.z, v: pkt.v, life: 4 });
    }
    objs.shots = (objs.shots || []).filter(s => {
      s.life -= dt; s.x += s.v[0] * dt; s.y += s.v[1] * dt; s.z += s.v[2] * dt;
      const hit = list().find(p => !p.dead && now - since[p.id] > 3000 && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 11);
      if (hit) api().damage(hit.id, 'boss');
      return !hit && s.life > 0 && s.y > ground(s.x, s.z);
    });
  }
  if (mode() === 'eggs') {
    for (const p of list()) {
      if (p.dead) continue;
      const mine = teamOf(p.id), foe = 1 - mine;
      const at = t => { const n = nestPos(t); return Math.hypot(p.x - n.x, p.z - n.z) < 22 && p.y < n.y + 32; };
      if (S.carry[p.id] !== undefined) {
        if (at(mine)) { delete S.carry[p.id]; S.nest[mine]++; p.score++; api().say(`🥚 ${p.name} جاب بيضة للفريق ${TEAM[mine][1]}!`); api().board(); push(); check(); }
        continue;
      }
      if (at(foe) && S.nest[foe] > 0) { S.nest[foe]--; S.carry[p.id] = foe; api().say(`⚠️ ${p.name} سرق بيضة من الفريق ${TEAM[foe][1]}!`); push(); continue; }
      const i = S.loose.findIndex(e => Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) < 16);
      if (i >= 0) {
        const e = S.loose.splice(i, 1)[0];
        if (e.team === mine) { S.nest[mine]++; api().say(`🛡️ ${p.name} رجّع البيضة!`); } else S.carry[p.id] = e.team;
        push(); check();
      }
    }
    for (const e of [...S.loose]) { e.t -= dt; if (e.t <= 0) { S.loose.splice(S.loose.indexOf(e), 1); S.nest[e.team]++; push(); } }
  }
  if (mode() === 'bomb') {
    S.left -= dt; S.noFor = Math.max(0, S.noFor - dt);
    const h = MP.players.get(S.holder);
    if (!h) { newBomb(); return; }
    const near = list().find(p => p.id !== h.id && !S.out[p.id] && Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z) < 14);
    if (near) pass(near.id);
    if (S.left <= 0) {
      const gone = S.holder; S.out[gone] = 1;
      for (const p of list()) if (!S.out[p.id]) p.score++;
      api().say(`💥 القنبلة انفجرت في ${MP.players.get(gone)?.name || 'لاعب'}!`);
      newBomb(); api().board(); push(); check();
    }
  }
}

/* ---------- what everyone sees ---------- */
const css = document.createElement('style');
css.textContent = `#md-hud{position:fixed;top:max(44px,calc(env(safe-area-inset-top) + 40px));left:50%;transform:translateX(-50%);z-index:21;pointer-events:none;display:none;direction:rtl;text-align:center;
  color:#fff;font:700 15px 'DZ Cairo',system-ui,sans-serif;background:#07101ebb;border:1px solid #ffd59055;border-radius:14px;padding:4px 14px;max-width:70vw;white-space:nowrap}
  #md-hud.hot{background:#8a1c1ce0;border-color:#ff8a80;font-size:18px}#md-hud .bar{height:8px;width:min(260px,56vw);background:#0008;border-radius:6px;overflow:hidden;margin-top:3px;direction:ltr}#md-hud .bar i{display:block;height:100%;background:#ef4444}
  #md-spec{position:fixed;bottom:calc(max(26px,env(safe-area-inset-bottom)) + 34px);left:50%;transform:translateX(-50%);z-index:1050;display:none;gap:10px;align-items:center;direction:ltr;color:#fff;font:700 15px 'DZ Cairo',system-ui,sans-serif;background:#07101ee0;border:1px solid #ffd59077;border-radius:30px;padding:6px 10px;white-space:nowrap}
  #md-spec button{font:inherit;font-size:18px;color:#fff;background:#31538c;border:0;border-radius:50%;width:40px;height:40px;cursor:pointer}
  #md-pick button{font-size:13px;padding:6px 10px;margin:3px}`;
document.head.appendChild(css);
const hud = document.createElement('div'); hud.id = 'md-hud'; document.body.appendChild(hud);
let hudText = '';
function say(html, hot) { if (html !== hudText) { hudText = html; hud.innerHTML = html; } hud.style.display = html ? 'block' : 'none'; hud.classList.toggle('hot', !!hot); }

const mat = (color, opacity = 1, glow = false) => new (G().MeshBasicMaterial)({ color: new (G().Color)(color), transparent: opacity < 1 || glow, opacity, side: G().DoubleSide, depthWrite: opacity >= 1, ...(glow ? { blending: G().AdditiveBlending } : {}) });
const tube = (r1, r2, h, color, opacity, glow) => new (G().Mesh)(new (G().Cylinder)(r1, r2, h, 40, 1, true), mat(color, opacity, glow));
const orb = (color, size, opacity, glow) => { const m = new (G().Mesh)(G().makeOrbGeo(), mat(color, opacity, glow)); m.scale.setScalar(size); return m; };
function obj(key, make) { if (!objs[key]) { objs[key] = make(); G().scene.add(objs[key]); } objs[key].visible = true; return objs[key]; }
const spot = id => id === MP.myId ? G().S.p : MP.remotes.get(id)?.curPos;

async function makeBoss() {
  const g = G(), d = g.ur.find(u => u.key === 'bone') || g.ur[g.ur.length - 1];
  const holder = boss = { root: new g.Group(), mixer: null, at: g.Vec3(S.x, S.y, S.z) };
  try {
    const bin = atob(window.MODELS[d.model || d.key]), arr = Uint8Array.from(bin, c => c.charCodeAt(0));
    const gltf = await new g.GLTFLoader().parseAsync(arr.buffer, '');
    if (boss !== holder) return;
    gltf.scene.rotation.y = Math.PI; gltf.scene.scale.setScalar(d.size * 5.2); gltf.scene.position.set(0, -g.yn * 5.2, 4.2);
    gltf.scene.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; if (d.skin) for (const m of [].concat(o.material)) g.skinFn(m, d.skin); } });
    holder.root.add(gltf.scene); g.scene.add(holder.root);
    holder.mixer = new g.Mixer(gltf.scene);
    const clip = gltf.animations.find(a => a.name === 'Fly'); if (clip) holder.mixer.clipAction(clip).play();
  } catch (e) { console.warn('boss', e); }
}

function outMe() {
  const g = G();
  MP.dead = true; MP.respawnEnd = Infinity; MP.myHp = 0; g.root.visible = false; g.S.charging = false;
  MP.ui.respawn.style.display = 'none';
  document.exitPointerLock?.();
}
/* out of the round: follow a player who is still flying, and switch between them */
let watching = '';
const alive = () => list().filter(p => p.id !== MP.myId && !S.out?.[p.id] && MP.remotes.get(p.id)?.root);
function step(n) { const a = alive(); if (a.length) watching = a[(a.findIndex(p => p.id === watching) + n + a.length) % a.length].id; }
function watch(dt) {
  const g = G(), a = alive();
  if (!a.some(p => p.id === watching)) watching = a[0]?.id || '';
  const r = MP.remotes.get(watching); bar.style.display = r ? 'flex' : 'none'; if (!r) return;
  const name = '👁️ ' + (MP.players.get(watching)?.name || ''); if (label.textContent !== name) label.textContent = name;
  const want = g.Vec3(r.curPos.x + Math.sin(r.curYaw) * 26, r.curPos.y + 10, r.curPos.z + Math.cos(r.curYaw) * 26);
  want.y = Math.max(want.y, ground(want.x, want.z) + 3);
  if (g.cam.position.distanceTo(want) > 60) g.cam.position.copy(want); else g.cam.position.lerp(want, 1 - Math.exp(-dt * 6));
  g.cam.lookAt(r.curPos.x, r.curPos.y + 3, r.curPos.z);
  g.S.p.copy(r.curPos);                               /* the map and scenery follow too */
}
const bar = document.createElement('div'); bar.id = 'md-spec'; bar.innerHTML = '<button>◀</button><span></span><button>▶</button>'; document.body.appendChild(bar);
const label = bar.children[1];
bar.children[0].onclick = () => step(-1); bar.children[2].onclick = () => step(1);
addEventListener('keydown', e => { if (bar.style.display !== 'flex') return; if (e.code === 'ArrowLeft') step(-1); if (e.code === 'ArrowRight') step(1); });

function boom(p) {
  const g = G(), c = new g.Color(1, .5, .1), r = new g.Color(.8, .1, 0);
  for (let i = 0; i < 3; i++) try { g.explode({ p: p.clone().add(g.Vec3((Math.random() - .5) * 8, Math.random() * 6, (Math.random() - .5) * 8)), v: g.Vec3(0, 1, 0), power: 1, shot: 'fire', hot: c, red: r, k: 1, mesh: new g.Group() }); } catch {}
}

/* which way to turn to face a place */
function arrow(c) {
  const s = G().S, dx = c.x - s.p.x, dz = c.z - s.p.z, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  const turn = Math.atan2(dx * cos - dz * sin, -dx * sin - dz * cos);
  return ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'][Math.round(turn / (Math.PI / 4)) & 7] + (c.y - s.p.y > 20 ? ' 🔼' : s.p.y - c.y > 20 ? ' 🔽' : '');
}

function draw(dt) {
  const g = G(), T = performance.now() / 1000;
  for (const o of Object.values(objs)) if (o.isObject3D) o.visible = false;
  for (const [id, r] of MP.remotes) if (r.marker) r.marker.firstChild.style.background = mode() === 'eggs' ? TEAM[teamOf(id) || 0][2] : mode() === 'bomb' && S.holder === id ? '#c01818' : '';
  if (mode() === 'rings' && S.seed) {
    const t = getTrack(), done = S.n[MP.myId] || 0;
    for (let i = 0; i < 3 && done + i < RINGS * LAPS; i++) {
      const c = t[(done + i) % RINGS];
      const m = obj('ring' + i, () => { const ring = tube(RING_R, RING_R, 2.6, [0xffd24a, 0x7fd0ff, 0x7fd0ff][i], [.95, .35, .18][i], true); ring.rotation.order = 'YXZ'; if (!i) { } ring.rotation.x = Math.PI / 2; return ring; });
      m.position.set(c.x, c.y, c.z); m.rotation.y = c.yaw;
      if (!i) { m.scale.setScalar(1 + Math.sin(T * 5) * .05); say(`${arrow(c)} 💍 حلقة ${done + 1} من ${RINGS * LAPS} · ${Math.round(Math.hypot(c.x - g.S.p.x, c.y - g.S.p.y, c.z - g.S.p.z))}م`); }
    }
  }
  if (mode() === 'boss') {
    say(`${arrow(S)} 🐉 الوحش ${Math.max(0, S.hp)}/${S.max}<div class="bar"><i style="width:${Math.max(0, S.hp / S.max * 100)}%"></i></div>`);
    if (!boss) makeBoss();
    const k = 1 - Math.exp(-dt * 5);
    boss.at.lerp(g.Vec3(S.x, S.y, S.z), k); boss.root.position.copy(boss.at); boss.root.rotation.y = S.yaw; boss.root.visible = S.hp > 0;
    boss.mixer?.update(dt * .8);
    if (!MP.dead && S.hp > 0) for (const pr of g.projectiles || []) if (!pr._mpHit && pr.p.distanceTo(boss.at) < BOSS_R) {
      pr._mpHit = true; pr.life = -1;
      MP.isHost ? api().damage('boss', MP.myId) : api().sendToHost({ t: 'hit', victim: 'boss', attacker: MP.myId });
    }
  }
  if (mode() === 'eggs' && S.nest) {
    for (const t of [0, 1]) {
      const n = nestPos(t);
      obj('post' + t, () => tube(5, 8, 44, 0x5a4632, 1)).position.set(n.x, n.y - 22, n.z);
      obj('nest' + t, () => tube(17, 13, 5, 0x6b4a24, 1)).position.set(n.x, n.y + 2, n.z);
      obj('beam' + t, () => tube(3, 3, 200, TEAM[t][3], .3, true)).position.set(n.x, n.y + 100, n.z);
      for (let i = 0; i < 10; i++) if (i < S.nest[t]) { const e = obj(`egg${t}_${i}`, () => orb(TEAM[t][3], 2.2)); e.position.set(n.x + Math.cos(i * 1.26) * (i < 5 ? 7 : 11), n.y + 5, n.z + Math.sin(i * 1.26) * (i < 5 ? 7 : 11)); e.scale.y = 3; }
    }
    S.loose.forEach((l, i) => obj(`loose${l.team}_${i}`, () => orb(TEAM[l.team][3], 2.6)).position.set(l.x, l.y + Math.sin(T * 4) * .6, l.z));
    for (const [id, team] of Object.entries(S.carry)) { const p = spot(id); if (p) obj(`carry${team}_${id}`, () => orb(TEAM[team][3], 2)).position.set(p.x, p.y + 7, p.z); }
    const mine = teamOf(MP.myId) || 0;
    say(`🔴 ${S.nest[0]} 🥚 ${S.nest[1]} 🔵<br><small>${arrow(nestPos(S.carry[MP.myId] !== undefined ? mine : 1 - mine))} ${S.carry[MP.myId] !== undefined ? 'معاك بيضة! ارجع لعشك ' + TEAM[mine][0] : 'إنت في الفريق ' + TEAM[mine][1] + ' ' + TEAM[mine][0]}</small>`);
  }
  if (S.out) {
    for (const id of Object.keys(S.out)) {
      const p = MP.players.get(id); if (p) p.dead = true;
      if (!shownOut[id]) { shownOut[id] = 1; const at = spot(id); if (at && mode() === 'bomb') boom(at); }
    }
    if (S.out[MP.myId]) { if (MP.respawnEnd !== Infinity) outMe(); watch(dt); }
  }
  if (mode() === 'bomb' && S.out) {
    const at = spot(S.holder), secs = Math.max(0, Math.ceil(S.left));
    if (at && !S.out[S.holder]) {
      obj('bomb', () => orb(0x111111, 2.2)).position.set(at.x, at.y + 8, at.z);
      const halo = obj('halo', () => orb(0xff2a1a, 3.4, .45, true)); halo.position.set(at.x, at.y + 8, at.z); halo.scale.setScalar(3 + Math.abs(Math.sin(T * (secs < 8 ? 12 : 4))) * 1.6);
    }
    const mine = S.holder === MP.myId;
    say(S.out[MP.myId] ? '💥 خرجت من الجولة' : mine ? `💣 معاك القنبلة! ${secs} · اضرب حد` : `💣 ${api().esc(MP.players.get(S.holder)?.name || '')} · ${secs}`, mine);
  }
}

function tick(dt) {
  if (mode() === 'ffa' || !MP.playing || MP.ended) { say(''); bar.style.display = 'none'; return; }
  if (MP.isHost) {
    hostTick(dt);
    sendAcc += dt; if (sendAcc >= .2 && MP.playing) { sendAcc = 0; push(); }
  }
  if (MP.playing) draw(dt);
}
/* the fire breath burns the boss too */
let breathAcc = 0;
function breath(from, dir, reach, dt) {
  if (mode() !== 'boss' || !boss || S.hp <= 0) return;
  const to = boss.at.clone().sub(from), along = to.dot(dir);
  if (along < -2 || along > reach + BOSS_R || to.addScaledVector(dir, -along).length() > BOSS_R * .7) return;
  if ((breathAcc += dt) >= .6) { breathAcc = 0; MP.isHost ? api().damage('boss', MP.myId) : api().sendToHost({ t: 'hit', victim: 'boss', attacker: MP.myId }); }
}
function spawn() {
  if (mode() === 'rings' && S.seed) {
    const done = S.n[MP.myId] || 0;
    if (!done) {                                       /* the start line, just before the first hoop */
      const c = getTrack()[0], tx = Math.sin(c.yaw), tz = Math.cos(c.yaw), side = (Math.random() - .5) * 30;
      return { x: c.x - tx * 100 + tz * side, y: c.y, z: c.z - tz * 100 - tx * side, yaw: Math.atan2(-tx, -tz) };
    }
    const c = getTrack()[(done - 1) % RINGS], next = getTrack()[done % RINGS];
    return { x: c.x, y: c.y, z: c.z, yaw: Math.atan2(c.x - next.x, c.z - next.z) };
  }
  if (mode() === 'eggs' && S.nest) { const n = nestPos(teamOf(MP.myId) || 0); return { x: n.x, y: n.y + 30, z: (Math.random() - .5) * 40, yaw: Math.atan2(n.x, n.z) }; }
  return null;
}
function reset() {
  for (const o of Object.values(objs)) if (o.isObject3D) G().scene.remove(o);
  objs = {}; shownOut = {}; prev = {}; since = {}; if (boss) G().scene.remove(boss.root); boss = null; say(''); bar.style.display = 'none'; watching = '';
}

/* the game loop stops calling us when a match ends, so the overlays are put away here */
setInterval(() => { if (!MP.playing || MP.ended) { say(''); bar.style.display = 'none'; } }, 300);

window.__modes = {
  get state() { return S; }, set state(v) { S = v || {}; },
  apply(msg) {
    if (msg.mode && msg.mode !== MP.mode) { MP.mode = msg.mode; S = msg.s || {}; api().lobby(); } else { S = msg.s || {}; if (!MP.playing && !MP.ended) api().list(); }
    if (MP.playing && S.sc) { for (const p of list()) p.score = S.sc[p.id] ?? p.score; api().board(); }
  },
  arena, track: () => getTrack(), lobbyHtml, bindLobby, joined, left, event, tag, canStart, hostStart, damage, killed, tick, breath, spawn, reset, winner,
  ownScore: () => mode() !== 'ffa',
  clear() { reset(); S = {}; },
};
})();
