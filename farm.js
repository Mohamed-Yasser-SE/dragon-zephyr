/* Last Dragon — farm animals that wander the open world and can be hunted
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const wait = setInterval(() => {
  const g = window.__g;
  if (g && g.getD && !document.getElementById('home') && !window.__mp?.active) { clearInterval(wait); load(g); }
}, 500);

function load(g) {
  const s = document.createElement('script');
  s.src = 'animals.js';
  s.onload = () => start(g).catch(e => console.warn('animals:', e));
  document.body.appendChild(s);
}

const KINDS = {
  cow:   { scale: 2.3, walk: 2.1, run: 9,  call: 'Moo' },
  goat:  { scale: 2.3, walk: 2.3, run: 11, call: 'Bleat' },
  sheep: { scale: 2.4, walk: 1.7, run: 9,  call: 'Baa' }
};

/* a second copy of a rigged model: clone the nodes, then give each skin its own skeleton */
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

async function start(g) {
  const mobile = g.mobile(), per = mobile ? 2 : 3, herd = [];
  const V = (x = 0, y = 0, z = 0) => g.Vec3(x, y, z);
  const free = (x, z) => {
    const y = g.ground(x, z), c = window.__world?.cave;
    if (c && Math.hypot(x - c.x, z - c.z) < c.R + 8) return false;
    return y > 1.2 && y < 70 && Math.abs(g.ground(x + 3, z) - y) < 1.8 && Math.abs(g.ground(x, z + 3) - y) < 1.8 &&
      !g.giants.some(G => Math.hypot(x - G.x, z - G.z) < G.r + 3);
  };
  function spot(cx, cz, spread) {
    for (let i = 0; i < 200; i++) {
      const x = cx + (Math.random() - .5) * spread * (1 + i / 40), z = cz + (Math.random() - .5) * spread * (1 + i / 40);
      if (free(x, z)) return [x, z];
    }
    return [cx, cz];
  }

  for (const [kind, k] of Object.entries(KINDS)) {
    const bin = atob(window.ANIMALS[kind]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gltf = await new g.GLTFLoader().parseAsync(u.buffer, '');
    /* one herd near where you start, and more of them all over the map */
    const at = { cow: .4, goat: 2.5, sheep: 4.6 }[kind];
    const homes = [spot(g.S.p.x + Math.cos(at) * 85, g.S.p.z + Math.sin(at) * 85, 30)];
    for (let h = 0; h < (mobile ? 3 : 5); h++) {
      const angle = at + h * 6.283 / (mobile ? 3 : 5), r = 280 + Math.random() * 900;
      homes.push(spot(Math.cos(angle) * r, Math.sin(angle) * r, 120));
    }
    for (const home of homes) for (let n = 0; n < per; n++) {
      const root = new g.Group(), model = cloneRig(gltf.scene), mats = [];
      model.scale.setScalar(k.scale * (.9 + Math.random() * .2));
      model.traverse(o => {
        if (!o.isMesh) return;
        o.material = o.material.clone(); mats.push({ m: o.material, c: o.material.color.clone() });
        o.castShadow = !mobile; o.receiveShadow = true; o.frustumCulled = false;
      });
      root.add(model); g.scene.add(root);
      const mixer = new g.Mixer(model), act = {};
      for (const clip of gltf.animations) act[clip.name] = mixer.clipAction(clip);
      const [x, z] = spot(home[0], home[1], 26);
      const a = { kind, k, root, mixer, act, mats, home, x, z, yaw: Math.random() * 6.28, state: '', t: 0, hurt: 0, dead: 0 };
      set(a, Math.random() < .5 ? 'Graze' : 'Idle', 1 + Math.random() * 6);
      mixer.update(Math.random() * 3);
      herd.push(a);
    }
  }

  function set(a, state, time, once) {
    if (a.state !== state) {
      const next = a.act[state] || a.act.Idle, prev = a.act[a.state];
      next.reset();
      next.setLoop(once ? 2200 : 2201, once ? 1 : Infinity);          /* once / repeat */
      next.clampWhenFinished = !!once;
      next.play();
      if (prev && prev !== next) prev.crossFadeTo(next, .3, false);
      a.state = state;
    }
    a.t = time;
  }

  const TINT = { fire: [.06, .04, .03], orb: [.1, .07, .04], bolt: [.07, .05, .12], ice: [1.4, 2.1, 2.9], venom: [.25, .5, .1], black: [.02, .09, .04] };
  let count = 0;
  function kill(a, el) {
    if (a.dead) return;
    a.dead = .001; window.__acc?.add('hunted');
    const t = TINT[el] || TINT.fire;
    for (const x of a.mats) x.m.color.setRGB(x.c.r * t[0], x.c.g * t[1], x.c.b * t[2]);
    set(a, 'Death', 1e9, true);
    window.__fx?.linger(el, V(a.x, a.root.position.y + 1.2, a.z), .7, el === 'ice' ? 6 : 3.5);
    g.play('boom2', { v: .25, r: 1.5, lp: 900 });
    g.hc?.(`${{ cow: 'البقرة وقعت', goat: 'المعزة وقعت', sheep: 'الخروف وقع' }[a.kind]} · ${++count}`);
    /* the rest of the herd runs */
    for (const b of herd) if (!b.dead && Math.hypot(b.x - a.x, b.z - a.z) < 45) flee(b, a.x, a.z);
  }
  function flee(a, x, z) {
    a.yaw = Math.atan2(a.x - x, a.z - z) + (Math.random() - .5) * .8;
    set(a, 'Gallop', 3 + Math.random() * 2);
  }

  window.__farm = {
    herd,
    /* a fallen animal close enough to eat */
    food(p, range) { return herd.find(a => a.dead && a.dead < 68 && !a.eaten && Math.hypot(a.x - p.x, a.z - p.z) < range && p.y - a.root.position.y < 9); },
    eat(a) { a.eaten = true; a.dead = 75; a.root.visible = false; },
    /* an explosion */
    blast(p, radius, el) {
      for (const a of herd) if (!a.dead && a.root.visible && Math.hypot(a.x - p.x, a.z - p.z) < radius * .8 + 1.5 && Math.abs(a.root.position.y + 1.5 - p.y) < radius + 3) kill(a, el);
    },
    /* a breath: a third of a second inside it is enough */
    stream(from, dir, el, dt, reach) {
      for (const a of herd) {
        if (a.dead || !a.root.visible) continue;
        const x = a.x - from.x, z = a.z - from.z, flat = Math.hypot(dir.x, dir.z) || 1;
        /* measured along the ground, so an animal just below the mouth is caught too */
        const along = (x * dir.x + z * dir.z) / flat;
        if (along < -3 || along > reach) continue;
        if (Math.abs(x * dir.z - z * dir.x) / flat > 3 + along * .16) continue;
        if (Math.abs(a.root.position.y + 1.5 - (from.y + dir.y / flat * Math.max(along, 0))) > 7 + along * .15) continue;
        a.hurt += dt; if (a.hurt > .3) kill(a, el); else if (a.state !== 'Gallop') flee(a, from.x, from.z);
      }
    },
    tick(dt) {
      const S = g.S, hidden = !!window.__mp?.active, look = g.cam.getWorldDirection(g.Vec3()), eye = g.cam.position;
      const low = S.p.y - Math.max(g.ground(S.p.x, S.p.z), 0) < 14;
      for (const a of herd) {
        const far = Math.hypot(a.x - S.p.x, a.z - S.p.z);
        /* nothing behind the camera is drawn */
        const ex = a.x - eye.x, ez = a.z - eye.z, ahead = ex * look.x + ez * look.z;
        a.root.visible = !hidden && far < (mobile ? 200 : 340) && (far < 30 || ahead > Math.hypot(ex, ez) * .25);
        if (a.dead) {
          a.dead += dt;
          /* after a while the body sinks away; later a new animal appears at home */
          const gone = a.dead - 70;
          if (a.dead > 100 && Math.hypot(a.home[0] - S.p.x, a.home[1] - S.p.z) > 30) {
            [a.x, a.z] = spot(a.home[0], a.home[1], 26); a.dead = 0; a.hurt = 0; a.eaten = false;
            for (const x of a.mats) x.m.color.copy(x.c);
            a.mixer.stopAllAction(); a.state = ''; set(a, 'Idle', 2);
          } else if (gone > 4) a.root.visible = false;
          else if (gone > 0) a.root.position.y = Math.max(g.ground(a.x, a.z), 0) - gone * .6;
          if (a.root.visible) a.mixer.update(dt);
          continue;
        }
        if (!a.root.visible) continue;
        a.t -= dt; a.hurt = Math.max(0, a.hurt - dt * .5);
        /* a dragon close overhead is frightening */
        if (low && far < 16 && (Math.abs(S.speed) > 4 || S.mode === 'fly') && a.state !== 'Gallop') flee(a, S.p.x, S.p.z);
        /* a fireball that touches an animal goes off there */
        for (const b of g.projectiles) if (Math.hypot(b.p.x - a.x, b.p.z - a.z) < 2.6 && Math.abs(b.p.y - a.root.position.y - 1.5) < 3) b.life = 0;
        if (a.t <= 0) {
          const r = Math.random(), strayed = Math.hypot(a.x - a.home[0], a.z - a.home[1]) > 38;
          if (strayed || r < .4) {
            a.yaw = strayed ? Math.atan2(a.home[0] - a.x, a.home[1] - a.z) + (Math.random() - .5) : Math.random() * 6.28;
            set(a, 'Walk', 3 + Math.random() * 5);
          } else if (r < .72) set(a, 'Graze', 4 + Math.random() * 7);
          else if (r < .82) set(a, a.k.call, 2.2);
          else set(a, 'Idle', 2 + Math.random() * 4);
        }
        const speed = a.state === 'Walk' ? a.k.walk : a.state === 'Gallop' ? a.k.run : 0;
        if (speed) {
          const x = a.x + Math.sin(a.yaw) * speed * dt, z = a.z + Math.cos(a.yaw) * speed * dt;
          if (free(x, z)) { a.x = x; a.z = z; } else a.yaw += 1.6 + Math.random();
        }
        a.root.position.set(a.x, g.ground(a.x, a.z), a.z);
        const turn = Math.atan2(Math.sin(a.yaw - a.root.rotation.y), Math.cos(a.yaw - a.root.rotation.y));
        a.root.rotation.y += turn * Math.min(1, dt * 5);
        a.mixer.update(dt);
      }
    }
  };
  for (const a of herd) a.root.position.set(a.x, g.ground(a.x, a.z), a.z);
}
})();
