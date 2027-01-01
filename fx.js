/* Last Dragon — body effects, every dragon's breath, and what it does to the world
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
const wait = setInterval(() => { const g = window.__g; if (g && g.getD && g.getM) { clearInterval(wait); start(g); } }, 100);

function start(g) {
  const V = (x = 0, y = 0, z = 0) => g.Vec3(x, y, z), rnd = () => Math.random() - .5;
  /* take the engine's classes from objects that already exist in the scene */
  let Geo, Attr, Points, ShaderMat, Instanced;
  g.scene.traverse(o => {
    if (o.isPoints && !Points) { Points = o.constructor; Geo = o.geometry.constructor; Attr = o.geometry.attributes.position.constructor; }
    if (o.isInstancedMesh) Instanced = o.constructor;
    if (o.material && o.material.isShaderMaterial) ShaderMat = o.material.constructor;
  });
  const mobile = () => g.mobile();

  /* ---------- soft noisy sprites: flames (additive) and smoke / mist ---------- */
  const uniforms = { uT: { value: 0 }, uS: { value: 1 } };
  const vert = `attribute vec3 aCol; attribute vec4 aDat; uniform float uS; varying vec3 vCol; varying vec3 vDat;
    void main(){ vCol=aCol; vDat=aDat.yzw; vec4 mv=modelViewMatrix*vec4(position,1.);
      gl_PointSize=min(aDat.x*uS/max(-mv.z,1.),512.); gl_Position=projectionMatrix*mv; }`;
  const noise = `uniform float uT; varying vec3 vCol; varying vec3 vDat;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){return n(p)*.55+n(p*2.13)*.3+n(p*4.37)*.15;}`;
  const flameFrag = noise + `void main(){ vec2 uv=gl_PointCoord-.5; uv.y=-uv.y; float age=vDat.x, s=vDat.y*37.;
      float k=fbm(uv*4.+vec2(s,-uT*5.));
      float d=length(uv*vec2(1.3,1.-.35*step(0.,uv.y)))+(k-.5)*.6;
      float a=smoothstep(.46,.08,d)*(1.-smoothstep(.55,1.,age))*smoothstep(0.,.03,age);
      float heat=clamp(1.15-d*2.4-age*1.1+(k-.5)*.5,0.,1.);
      vec3 c=mix(vCol*.35,vCol*.8,smoothstep(0.,.5,heat));
      c=mix(c,vCol.b>vCol.r?vec3(.55,.6,1.3):vCol.g>vCol.r?vec3(.08,.6,.2):vec3(1.25,.65,.16)*(.4+vCol*.6),smoothstep(.55,1.,heat));
      gl_FragColor=vec4(c,a*.6); if(a<.01) discard; }`;
  const smokeFrag = noise + `void main(){ vec2 uv=gl_PointCoord-.5; uv.y=-uv.y; float age=vDat.x, s=vDat.y*53.;
      float k=fbm(uv*3.5+vec2(s+uT*.35,-uT*.6)), k2=fbm(uv*7.-vec2(uT*.5,s));
      float d=length(uv)+(k-.5)*.55+(k2-.5)*.18;
      float a=smoothstep(.48,.12,d)*(1.-age)*smoothstep(0.,.12,age)*vDat.z;
      vec3 c=vCol*(.55+k*.7+uv.y*.8+(k2-.5)*.35);
      gl_FragColor=vec4(c,a); if(a<.01) discard; }`;

  /* black fire: a dark body with a phosphor-green rim that licks and flickers */
  const darkFrag = noise + `void main(){ vec2 uv=gl_PointCoord-.5; uv.y=-uv.y; float age=vDat.x, s=vDat.y*41.;
      float k=fbm(uv*4.+vec2(s,-uT*5.)), k2=fbm(uv*9.+vec2(-uT*3.,s));
      float d=length(uv*vec2(1.2,1.-.3*step(0.,uv.y)))+(k-.5)*.65;
      float a=smoothstep(.47,.2,d)*(1.-smoothstep(.6,1.,age))*smoothstep(0.,.03,age);
      float rim=smoothstep(.25,.43,d+(k2-.5)*.22);
      vec3 c=mix(vec3(.001,.004,.002),vCol*(.6+k2*1.6),rim);
      gl_FragColor=vec4(c,a*.92); if(a<.01) discard; }`;

  function system(max, frag, blending) {
    const list = [];
    const geo = new Geo();
    geo.setAttribute('position', new Attr(new Float32Array(max * 3), 3)); geo.setAttribute('aCol', new Attr(new Float32Array(max * 3), 3)); geo.setAttribute('aDat', new Attr(new Float32Array(max * 4), 4));
    /* the attribute may copy the array it is given, so write into its own */
    const pos = geo.attributes.position.array, col = geo.attributes.aCol.array, dat = geo.attributes.aDat.array;
    const mat = new ShaderMat({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending });
    const pts = new Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 3; g.scene.add(pts);
    return {
      add(p, v, size, life, c, o = {}) {
        if (list.length >= max) list.shift();
        list.push({ p: p.clone(), v: v.clone(), size, life, t: 0, c, seed: Math.random(), grow: o.grow ?? 1, drag: o.drag ?? 1, up: o.up ?? 0, a: o.a ?? 1 });
      },
      update(dt) {
        let n = 0;
        for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; q.t += dt; if (q.t >= q.life) list.splice(i, 1); }
        for (const q of list) {
          q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.v.y += q.up * dt; q.p.addScaledVector(q.v, dt);
          const age = q.t / q.life;
          pos[n * 3] = q.p.x; pos[n * 3 + 1] = q.p.y; pos[n * 3 + 2] = q.p.z;
          col[n * 3] = q.c[0]; col[n * 3 + 1] = q.c[1]; col[n * 3 + 2] = q.c[2];
          dat[n * 4] = q.size * (1 + q.grow * age); dat[n * 4 + 1] = age; dat[n * 4 + 2] = q.seed; dat[n * 4 + 3] = q.a;
          n++;
        }
        geo.setDrawRange(0, n);
        for (const k in geo.attributes) geo.attributes[k].needsUpdate = true;
      }
    };
  }
  const dark = system(900, darkFrag, 1), flames = system(1400, flameFrag, g.AdditiveBlending), smoke = system(700, smokeFrag, 1);

  /* ---------- points on the dragon's own skin, so effects sit on the body ---------- */
  const samples = new Map();
  function skinSamples(M) {
    if (samples.has(M)) return samples.get(M);
    const meshes = []; let total = 0;
    M.root.traverse(o => { if (o.isSkinnedMesh) { meshes.push(o); total += o.geometry.attributes.position.count; } });
    const list = [];
    for (const m of meshes) {
      const c = m.geometry.attributes.position.count, k = Math.max(4, Math.round(170 * c / total));
      for (let i = 0; i < k; i++) list.push({ m, i: (Math.random() * c) | 0, r: Math.random() });
    }
    list.sort((a, b) => a.r - b.r); samples.set(M, list); return list;
  }
  const P = V(), Q = V(), N = V(), UP = V(0, 1, 0);
  function surface(s) {                       /* world position in P, outward direction in N */
    const a = s.m.geometry.attributes;
    P.fromBufferAttribute(a.position, s.i); Q.fromBufferAttribute(a.normal, s.i);
    Q.add(P);
    s.m.applyBoneTransform(s.i, P); s.m.applyBoneTransform(s.i, Q);
    P.applyMatrix4(s.m.matrixWorld); Q.applyMatrix4(s.m.matrixWorld);
    N.copy(Q).sub(P).normalize();
  }

  /* ---------- ice crystals ---------- */
  const ICE_N = 150;
  const shard = new Geo();
  { const v = [], ring = 5, R = .16, top = [0, 1, 0], bot = [0, -.12, 0];
    for (let i = 0; i < ring; i++) {
      const a = i / ring * 6.283, b = (i + 1) / ring * 6.283, A = [Math.cos(a) * R, .22, Math.sin(a) * R], B = [Math.cos(b) * R, .22, Math.sin(b) * R];
      v.push(...A, ...top, ...B, ...B, ...bot, ...A);
    }
    shard.setAttribute('position', new Attr(new Float32Array(v), 3)); shard.computeVertexNormals(); }
  let StdMat; g.getM().root.traverse(o => { if (o.isMesh && !StdMat) StdMat = [].concat(o.material)[0].constructor; });
  const iceMat = new StdMat({ color: 0xbfe6ff, roughness: .06, metalness: .25, transparent: true, opacity: .82, emissive: 0x2a6fb0, emissiveIntensity: .55, flatShading: true });
  const ice = new Instanced(shard, iceMat, ICE_N); ice.frustumCulled = false; ice.count = 0; g.scene.add(ice);
  const dummy = new g.Group();

  /* ---------- glow of the bone dragon ---------- */
  const glowSaved = new Map();
  let boneModel = null;
  function glow(M, k) {
    for (const x of M.mats) {
      const m = x.m; if (!m.emissive) continue;
      if (!glowSaved.has(m)) glowSaved.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity, green: M === boneModel });
      const o = glowSaved.get(m), isGlow = m.name === 'Glow';
      if (o.green) {
        /* green eyes and core at rest; while breathing the bones turn black and the edges burn green */
        if (isGlow) { m.emissive.setRGB(.03, 1, .16); m.emissiveIntensity = o.i * (1 + k * 4); continue; }
        if (k <= .001) { m.emissive.copy(o.c); m.emissiveIntensity = o.i; continue; }
        m.color.multiplyScalar(1 - .92 * Math.min(k, 1));
        const s = m.name === 'Membrane_Torn' ? .05 : m.name === 'Bone' ? .006 : .003;
        m.emissive.setRGB(.02, 1, .2); m.emissiveIntensity = s * k;
        continue;
      }
      if (k <= .001) { m.emissive.copy(o.c); m.emissiveIntensity = o.i; continue; }
      if (isGlow) { m.emissive.copy(o.c); m.emissiveIntensity = o.i * (1 + k * 6); }
      else {
        const s = m.name === 'Membrane_Torn' ? .9 : m.name === 'Bone' ? .16 : .08;
        m.emissive.setRGB(1, .16, .01); m.emissiveIntensity = s * k;
      }
    }
  }

  /* ---------- breath ---------- */
  const FIRE = [1, .2, .015], FIRE2 = [1, .42, .04];            /* the fire dragon's body */
  const GREEN = [.004, .2, .045], PHOS = [.02, .45, .12];          /* the bone dragon's black fire */
  let throat; g.scene.traverse(o => { if (o.isPointLight && o.color.getHex() === 0xff7a20) throat = o; });
  let fuel = 1, tired = false, netT = 0, hitT = new Map();
  const col = c => new g.Color(c[0], c[1], c[2]);
  const ELEMENT = { fire: 'fire', eastern: 'orb', shadow: 'bolt', ice: 'ice', venom: 'venom', bone: 'black' };
  const GOLD = [.9, .5, .05], TEAL = [.02, .55, .4], PURPLE = [.18, .03, .8], VIOLET = [.45, .14, 1];
  const FROST = [.68, .82, .98], GAS = [.17, .36, .07], GAS2 = [.38, .62, .1];
  const TINT = { fire: [.25, .12, .08], orb: [.45, .3, .12], bolt: [.2, .16, .34], ice: [3.2, 4.4, 6], venom: [.45, .65, .12], black: [.015, .09, .035] };
  const pick = (a, b) => Math.random() < .35 ? b : a;

  /* one puff of an element standing on something: ground, a tree crown, a trunk */
  function puff(el, p, k) {
    const up = (s, u) => V(rnd() * s, u * (.5 + Math.random()), rnd() * s);
    const at = p.clone().add(V(rnd() * 3 * k, rnd() * 2, rnd() * 3 * k));
    if (el === 'fire') flames.add(at, up(2, 4), (1.6 + Math.random() * 2) * k, .7, pick(FIRE, FIRE2), { grow: .8, drag: .5, up: 3 });
    else if (el === 'orb') flames.add(at, up(2, 4), (1.6 + Math.random() * 2) * k, .7, pick(GOLD, TEAL), { grow: .8, drag: .5, up: 3 });
    else if (el === 'bolt') {
      flames.add(at, up(3, 2), .9 * k, .35, pick(PURPLE, VIOLET), { grow: 1 });
      if (Math.random() < .25) g.bolt(at, at.clone().add(V(rnd() * 9 * k, rnd() * 7, rnd() * 9 * k)), .08, .08, col(VIOLET), 1, .3);
    } else if (el === 'ice') {
      smoke.add(at, up(1.5, .6), (2 + Math.random() * 2) * k, 1.4, FROST, { grow: 1.6, drag: .8, a: .4 });
      if (Math.random() < .35) flames.add(at, V(0, 0, 0), .4, .4, [.35, .6, 1], { grow: 0 });
    } else if (el === 'venom') smoke.add(at, up(2, 2), (2 + Math.random() * 2) * k, 1.5, pick(GAS, GAS2), { grow: 2, drag: .9, a: .55, up: .6 });
    else dark.add(at, up(2, 3), (1.8 + Math.random() * 2) * k, .8, pick(GREEN, PHOS), { grow: .8, drag: .5, up: 2 });
  }

  /* marks left on the ground: draped over the terrain, fading with time */
  const decals = [], DSEG = 22, DRING = 4;
  const DCOL = { fire: [[.012, .007, .004], [.9, .2, .01]], orb: [[.02, .015, .008], [.5, .4, .04]], bolt: [[.01, .006, .022], [.25, .08, .9]],
    ice: [[.45, .6, .75], [.85, .95, 1.1]], venom: [[.012, .025, .004], [.12, .4, .03]], black: [[.001, .002, .001], [.01, .35, .09]] };
  const decalVert = `attribute vec2 aUv; varying vec2 vU; void main(){ vU=aUv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
  const decalFrag = `uniform float uT,uA,uS; uniform vec3 uC,uR; varying vec2 vU;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ float k=n(vU*4.+uS)*.6+n(vU*11.+uS)*.4; float d=length(vU)+(k-.5)*.6;
      float a=smoothstep(.95,.45,d)*uA; if(a<.01) discard;
      float rim=smoothstep(.72,.93,n(vU*9.+uS*3.+uT*.25))*(1.-smoothstep(.4,.9,d));
      gl_FragColor=vec4(mix(uC*(.6+k),uR,rim),a*.85); }`;
  function decal(el, x, z, r) {
    for (const d of decals) if (d.el === el && Math.hypot(d.x - x, d.z - z) < d.r * .6) { d.t = Math.min(d.t, 2); return; }
    const pos = [0, 0, 0], uv = [0, 0], idx = [];
    for (let i = 1; i <= DRING; i++) for (let j = 0; j < DSEG; j++) {
      const a = j / DSEG * 6.2832, q = i / DRING; pos.push(Math.cos(a) * r * q, 0, Math.sin(a) * r * q); uv.push(Math.cos(a) * q, Math.sin(a) * q);
    }
    for (let v = 0; v < pos.length; v += 3) pos[v + 1] = Math.max(g.ground(x + pos[v], z + pos[v + 2]), 0) + .25;
    const id = (i, j) => 1 + (i - 1) * DSEG + j % DSEG;
    for (let j = 0; j < DSEG; j++) {
      idx.push(0, id(1, j + 1), id(1, j));
      for (let i = 1; i < DRING; i++) idx.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1));
    }
    const geo = new Geo();
    geo.setAttribute('position', new Attr(new Float32Array(pos), 3)); geo.setAttribute('aUv', new Attr(new Float32Array(uv), 2)); geo.setIndex(idx);
    const mat = new ShaderMat({ uniforms: { uT: uniforms.uT, uA: { value: 0 }, uS: { value: Math.random() * 40 }, uC: { value: col(DCOL[el][0]) }, uR: { value: col(DCOL[el][1]) } },
      vertexShader: decalVert, fragmentShader: decalFrag, transparent: true, depthWrite: false, side: 2, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new g.Mesh(geo, mat); m.position.set(x, 0, z); m.renderOrder = 1; g.scene.add(m);
    decals.push({ el, x, z, r, m, t: 0 });
    if (decals.length > (mobile() ? 30 : 56)) drop(0);
  }
  function drop(i) { const d = decals[i]; g.scene.remove(d.m); d.m.geometry.dispose(); d.m.material.dispose(); decals.splice(i, 1); }

  /* things still burning / freezing / smoking after the hit */
  const lingering = [];
  function lingerAt(el, p, k, life) {
    for (const l of lingering) if (l.p.distanceTo(p) < 4) { l.el = el; l.t = 0; return; }
    lingering.push({ el, p, k, life, t: 0 }); if (lingering.length > (mobile() ? 14 : 30)) lingering.shift();
  }
  function hitTree(el, t) {
    if (t.hit === el && t.burn) return;
    const burning = el === 'fire' || el === 'orb' || el === 'bolt';
    if (burning && !(t.burn > 0)) g.fires.push(t);
    t.burn = burning ? 9 : (t.burn > 0 ? t.burn : -1); t.hit = el; t.col = col(TINT[el]);
    g.forest.setColorAt(t.i, t.col); g.forest.instanceColor.needsUpdate = true;
    lingerAt(el, V(t.x, t.y + 8 * t.s, t.z), t.s, burning ? 3 : 7);
  }
  function around(el, p, radius) {
    if (radius > 7) window.__farm?.blast(p, radius, el);
    for (const t of g.trees) if (Math.hypot(t.x - p.x, t.z - p.z) < radius && Math.abs(t.y + 9 - p.y) < radius + 10) hitTree(el, t);
    for (const G of g.giants) if (Math.hypot(G.x - p.x, G.z - p.z) < radius + G.r && p.y < G.top + radius) {
      const d = Math.atan2(p.z - G.z, p.x - G.x);
      lingerAt(el, V(G.x + Math.cos(d) * (G.r + 1), Math.min(p.y, G.top), G.z + Math.sin(d) * (G.r + 1)), 1.4, 6);
    }
    const floor = Math.max(g.ground(p.x, p.z), 0);
    if (p.y < floor + Math.max(5, radius * .5)) { decal(el, p.x, p.z, Math.min(3 + radius * .45, 17)); lingerAt(el, V(p.x, floor + 1, p.z), 1.2, 4); }
  }
  function elementOfShot(b) { return b.shot === 'venom' && b.hot.r < .5 ? 'black' : b.shot === 'orb' || b.shot === 'bolt' || b.shot === 'ice' || b.shot === 'venom' ? b.shot : 'fire'; }

  /* the stream touches trees along its way, and the ground where it lands */
  const touchT = new Map();
  /* the flame is a cone: thin at the mouth, wider farther out. Everything inside it, all the way along, is hit */
  const reachOf = speed => 36 + speed * .4;
  function touch(el, from, dir, speed, dt, who) {
    let t = (touchT.get(who) || 0) - dt; if (t > 0) { touchT.set(who, t); return; } touchT.set(who, .25);
    const reach = reachOf(speed), samples = [];
    for (let d = 1; d <= reach; d += 4) samples.push({ p: from.clone().addScaledVector(dir, d), r: 2.5 + d * .17 });
    for (const q of g.trees) {
      if (Math.abs(q.x - from.x) > reach + 12 || Math.abs(q.z - from.z) > reach + 12) continue;
      if (samples.some(({ p, r }) => p.y > q.y - 2 - r && p.y < q.y + 17 * q.s + r && Math.hypot(p.x - q.x, p.z - q.z) < r + 4 * q.s)) hitTree(el, q);
    }
    for (const G of g.giants) {
      const s = samples.find(({ p, r }) => p.y < G.top + r && Math.hypot(p.x - G.x, p.z - G.z) < G.r + r);
      if (s) { const a = Math.atan2(s.p.z - G.z, s.p.x - G.x); lingerAt(el, V(G.x + Math.cos(a) * (G.r + 1), s.p.y, G.z + Math.sin(a) * (G.r + 1)), 1.4, 6); }
    }
    /* the ground underneath, wherever the flame comes close enough to lick it */
    for (const { p, r } of samples) {
      const floor = Math.max(g.ground(p.x, p.z), 0);
      if (p.y - floor > r + 4) continue;
      decal(el, p.x, p.z, Math.min(2.5 + r * .8, 9));
      if (Math.random() < .3) lingerAt(el, V(p.x, floor + .8, p.z), 1, 3);
      if (p.y < floor) break;                       /* the flame stops at the ground */
    }
  }

  function breathe(el, from, dir, speed, dt, own, who) {
    const n = Math.round((mobile() ? 120 : 200) * dt * (own ? 1 : .6) + Math.random());
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(68 + speed + Math.random() * 22).add(V(rnd(), rnd(), rnd()).multiplyScalar(13));
      /* spread along the frame's travel, so the stream has no gaps */
      const p = from.clone().addScaledVector(v, -Math.random() * dt), size = 1.5 + Math.random(), life = .45 + Math.random() * .3;
      const o = { grow: 4.5, drag: 1.5, up: 7 };
      if (el === 'fire') flames.add(p, v, size, life, pick(FIRE, FIRE2), o);
      else if (el === 'orb') flames.add(p, v, size, life, pick(GOLD, TEAL), o);
      else if (el === 'bolt') flames.add(p, v, size * .8, life * .8, pick(PURPLE, VIOLET), o);
      else if (el === 'ice') { if (i % 2) smoke.add(p, v, size * 1.2, life * 1.5, FROST, { grow: 4.5, drag: 1.5, a: .6 }); else if (Math.random() < .4) flames.add(p, v, .5, life, [.3, .55, 1], { grow: .5, drag: 1.4, up: -6 }); }
      else if (el === 'venom') { if (i % 2) smoke.add(p, v.multiplyScalar(.8), size * 1.2, life * 1.8, pick(GAS, GAS2), { grow: 4.5, drag: 1.4, a: .7, up: 4 }); else if (Math.random() < .12) flames.add(p, v, .35, life, PHOS, { grow: 0, drag: 1.5 }); }
      else {
        dark.add(p, v, size, life, pick(GREEN, PHOS), o);
        if (Math.random() < .16) flames.add(p.clone(), v.clone().add(V(rnd(), rnd(), rnd()).multiplyScalar(9)), size * .7, life * .75, GREEN, { grow: 3.5, drag: 1.5, up: 6 });
      }
    }
    if (el === 'bolt' && Math.random() < dt * 28) g.bolt(from, from.clone().addScaledVector(dir, 14 + Math.random() * 24).add(V(rnd() * 8, rnd() * 8, rnd() * 8)), .1 + Math.random() * .12, .08, col(VIOLET), 2, .18);
    if ((el === 'fire' || el === 'orb' || el === 'black') && Math.random() < dt * 14) smoke.add(from.clone().addScaledVector(dir, 26 + Math.random() * 14), dir.clone().multiplyScalar(14).add(V(rnd() * 8, 4, rnd() * 8)), 3, 1.3, el === 'black' ? [.006, .014, .009] : [.09, .07, .06], { grow: 3, a: el === 'black' ? .7 : .45, up: 4 });
    if ((el === 'fire' || el === 'orb' || el === 'black') && Math.random() < dt * 30) flames.add(from.clone(), dir.clone().multiplyScalar(45 + speed).add(V(rnd(), rnd(), rnd()).multiplyScalar(34)), .22, .9, el === 'black' ? PHOS : el === 'orb' ? GOLD : FIRE2, { grow: 0, drag: 1, up: -12 });
    touch(el, from, dir, speed, dt, who);
    if (own) { window.__farm?.stream(from, dir, el, dt, reachOf(speed)); window.__world?.stream(from, dir, el, dt, reachOf(speed)); }
  }

  /* ---------- the sound of a breath: one continuous voice built from layers ---------- */
  let voice = null, white = null;
  function startVoice(el) {
    const A = g.audio(); if (!A) return null;
    const c = A.ctx, t = c.currentTime, nodes = [];
    if (!white || white.sampleRate !== c.sampleRate) {
      white = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const main = c.createGain(); main.gain.setValueAtTime(1e-4, t); main.gain.exponentialRampToValueAtTime(.6, t + .12);
    main.connect(A.out); const wet = c.createGain(); wet.gain.value = .25; main.connect(wet).connect(A.verb);
    const filter = (type, freq, q = .7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = freq; x.Q.value = q; return x; };
    /* a looping layer: source -> filters -> volume. flutter makes it churn like real gas */
    function layer(buffer, vol, { rate = 1, fx = [], flutter = 0, speed = 11 } = {}) {
      if (!buffer) return;
      const src = c.createBufferSource(), gain = c.createGain();
      src.buffer = buffer; src.loop = true; src.playbackRate.value = rate;
      src.loopStart = Math.min(.1, buffer.duration * .1); src.loopEnd = buffer.duration - Math.min(.15, buffer.duration * .1);
      gain.gain.value = vol;
      let n = src; for (const x of fx) n = n.connect(x);
      n.connect(gain).connect(main); src.start(t, Math.random() * buffer.duration * .5); nodes.push(src);
      if (flutter) for (const [hz, amt] of [[speed, .6], [speed * 2.37, .4]]) {
        const o = c.createOscillator(), depth = c.createGain(); o.frequency.value = hz * (.85 + Math.random() * .3); depth.gain.value = vol * flutter * amt;
        o.connect(depth).connect(gain.gain); o.start(t); nodes.push(o);
      }
    }
    function drone(freq, vol, cut) {
      const o = c.createOscillator(), gain = c.createGain(); o.type = 'sawtooth'; o.frequency.value = freq; gain.gain.value = vol;
      o.connect(filter('lowpass', cut)).connect(gain).connect(main); o.start(t); nodes.push(o);
    }
    const B = A.buf, N = A.noise;
    if (el === 'fire' || el === 'orb') {
      const k = el === 'orb' ? 1.35 : 1;
      layer(N, 1.1, { rate: .8 * k, fx: [filter('lowpass', 520 * k)], flutter: .55 });           /* roar of the jet */
      layer(white, .2, { fx: [filter('bandpass', 1300 * k, .6)], flutter: .7, speed: 17 });      /* rushing air */
      layer(B.fire, 1, { rate: .9 * k }); layer(B.crackle, .8, { rate: .95 * k });
    } else if (el === 'black') {
      layer(N, 1.3, { rate: .5, fx: [filter('lowpass', 300)], flutter: .65, speed: 8 });
      layer(white, .13, { fx: [filter('bandpass', 700, 2.5)], flutter: .9, speed: 5 });
      layer(B.fire, .9, { rate: .6 }); layer(B.crackle, .45, { rate: .55 });
      drone(46, .16, 170); drone(48.7, .13, 170);
    } else if (el === 'bolt') {
      layer(B.electric, 1.3, { rate: .95 }); layer(B.electric, .8, { rate: 1.63 });
      layer(white, .22, { fx: [filter('highpass', 3200)], flutter: .95, speed: 31 });
      layer(N, .5, { fx: [filter('lowpass', 260)], flutter: .7, speed: 23 });
    } else if (el === 'ice') {
      layer(white, .34, { fx: [filter('bandpass', 3800, .8)], flutter: .35, speed: 9 });         /* freezing jet */
      layer(white, .12, { fx: [filter('highpass', 7500)], flutter: .5, speed: 19 });
      layer(B.wind, 1.1, { rate: 1.45, fx: [filter('highpass', 500)] });
      layer(N, .45, { fx: [filter('lowpass', 400)], flutter: .4 });
    } else {
      layer(white, .26, { fx: [filter('bandpass', 2400, 1.1)], flutter: .45, speed: 13 });       /* pressurised gas */
      layer(B.hiss1, .9, { rate: .85 }); layer(B.spray, .7, { rate: .7 }); layer(B.bubbles, .8, { rate: .8 });
      layer(N, .45, { fx: [filter('lowpass', 350)], flutter: .5, speed: 7 });
    }
    /* the ignition */
    g.play('whoosh', { v: 1, r: el === 'black' ? .5 : el === 'ice' ? 1.2 : .75 });
    if (el === 'fire' || el === 'orb' || el === 'black') g.play('boom2', { v: .7, r: el === 'black' ? .45 : .7, lp: 500 });
    if (el === 'bolt') g.play('thunder', { off: .55, v: 1, r: 1.3 });
    return {
      el, extra: 0,
      tick(dt) {                                   /* small random events on top of the loops */
        this.extra -= dt; if (this.extra > 0) return;
        const r = Math.random();
        if (el === 'ice') { this.extra = .12 + r * .25; g.play(['ice1', 'ice2', 'ice3', 'ice4', 'glass'][(Math.random() * 5) | 0], { v: .25 + r * .3, r: .9 + Math.random() * .7 }); }
        else if (el === 'bolt') { this.extra = .08 + r * .22; g.play('electric', { off: Math.random() * 3, dur: .06 + r * .1, v: 1.4, r: 1.4 + Math.random() }); }
        else if (el === 'venom') { this.extra = .3 + r * .4; g.play('bubbles', { dur: .35, v: .5, r: .7 + r }); }
        else { this.extra = .25 + r * .5; g.play('crackle', { off: Math.random() * 2.5, dur: .2, v: .6 + r * .6, r: (el === 'black' ? .5 : .8) + Math.random() * .5 }); }
      },
      stop() {
        const now = c.currentTime;
        main.gain.cancelScheduledValues(now); main.gain.setValueAtTime(Math.max(main.gain.value, 1e-4), now); main.gain.exponentialRampToValueAtTime(1e-4, now + .4);
        for (const n of nodes) n.stop(now + .45);
        setTimeout(() => { main.disconnect(); wet.disconnect(); }, 700);
      }
    };
  }

  function world(dt) {
    for (let i = lingering.length - 1; i >= 0; i--) {
      const l = lingering[i]; l.t += dt; if (l.t > l.life) { lingering.splice(i, 1); continue; }
      if (Math.random() < dt * 9 * (1 - l.t / l.life * .6)) puff(l.el, l.p, l.k);
    }
    for (let i = decals.length - 1; i >= 0; i--) {
      const d = decals[i]; d.t += dt; if (d.t > 30) { drop(i); continue; }
      d.m.material.uniforms.uA.value = Math.min(1, d.t * 3) * Math.min(1, (30 - d.t) / 8);
    }
    for (const b of g.projectiles) if (b.shot === 'venom' && b.hot.r < .5)
      dark.add(b.p, V(rnd() * 5, rnd() * 5, rnd() * 5), 2 + b.power * 3, .35, pick(GREEN, PHOS), { grow: 1.2 });
  }

  const remoteUntil = new Map();
  window.__fx = { linger: lingerAt, tick, emit(el, from, dir, speed, dt, who) { breathe(el, from, dir, speed, dt, false, who); }, remoteBreath(id) { remoteUntil.set(id, performance.now() + 420); }, impact(b) { around(elementOfShot(b), b.p.clone(), 5 + b.power * 16); } };

  let e = 0, linger = 0, last = null, T = 0;
  function tick(dt) {
    T += dt; uniforms.uT.value = T;
    uniforms.uS.value = innerHeight * g.renderer.getPixelRatio() / (2 * Math.tan(31 * Math.PI / 180));
    const S = g.S, D = g.getD(), M = g.getM(), mp = window.__mp, dead = mp && mp.dead;
    if (last !== M) { if (last) glow(last, 0); last = M; e = 0; linger = 0; }
    const charging = S.charging && !dead;
    const isBone = D.key === 'bone';

    /* the breath: hold G (or the breath button). Every dragon has one */
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    const held = !!g.K.KeyG && !dead && !typing && !document.getElementById('home');
    if (!held) { tired = false; fuel = Math.min(1, fuel + dt / 4); }
    const on = held && !tired && fuel > 0, el = ELEMENT[D.key] || 'fire';
    if (on) {
      fuel -= dt / 3.5; if (fuel <= 0) { fuel = 0; tired = true; }
      M.root.updateMatrixWorld(true);
      const from = g.mouth(), dir = window.__look ? window.__look.dir(S.mode === 'fly' ? -.02 : -.05) : V(0, S.mode === 'fly' ? -.02 : -.05, -1).applyQuaternion(g.root.quaternion).normalize();
      breathe(el, from, dir, S.speed, dt, true, 'me');
      g.VOICE.atk = true; g.VOICE.at = M.atkH.peak;            /* mouth wide open */
      S.shake = Math.max(S.shake, .12);
      if (mp && mp.playing && !mp.ended) {
        window.__modes?.breath(from, dir, reachOf(S.speed), dt);
        netT -= dt; if (netT <= 0) { netT = .2; mp.onLocalFire && mp.onLocalFire(from, dir, 0, 'breath', g.HOT, g.RED, 1); }
        /* one quarter of health for every 0.6 s an enemy stays in the stream */
        for (const [id, r] of mp.remotes) {
          const pl = mp.players.get(id); if (!pl || pl.dead || !r.root) continue;
          const to = r.root.position.clone().sub(from), along = to.dot(dir);
          if (along < -2 || along > reachOf(S.speed) || to.addScaledVector(dir, -along).length() > 6 + along * .18) continue;
          const t = (hitT.get(id) || .25) + dt;
          if (t >= .6) { hitT.set(id, 0); mp.hit && mp.hit(id); } else hitT.set(id, t);
        }
      }
    }
    if (voice && (!on || voice.el !== el)) { voice.stop(); voice = null; }
    if (on) { if (!voice) voice = startVoice(el); if (voice) voice.tick(dt); }
    if (isBone) {
      boneModel = M;
      const shining = on || charging;
      if (shining) linger = .7; else linger = Math.max(0, linger - dt);
      glow(M, shining ? .75 + Math.sin(T * 23) * .12 + Math.sin(T * 7) * .13 : linger);
    }
    if (!charging && (held || fuel < 1)) { const bar = document.getElementById('ch'); if (bar) bar.style.width = fuel * 100 + '%'; }

    /* effects on the body of the fire, ice and venom dragons while a shot is charging */
    const kind = /^(fire|ice|venom)$/.test(D.key) ? D.key : null;
    if (kind && on) { e = Math.min(1, e + dt * 2.5); linger = 1; }
    else if (kind && charging && S.charge > .12) { e = Math.min(S.charge / 1.6, 1); linger = 1; }
    else linger = Math.max(0, linger - dt / (kind === 'ice' ? 1.3 : .45));
    const k = kind ? e * Math.min(1, linger) : 0;

    if (kind && k > .01) M.root.updateMatrixWorld(true);
    const pts = k > .01 ? skinSamples(M) : null;

    if (pts && kind === 'fire') {
      const n = Math.round((mobile() ? 130 : 230) * k * dt + Math.random());
      for (let i = 0; i < n; i++) {
        surface(pts[(Math.random() * pts.length) | 0]);
        flames.add(P.addScaledVector(N, .15), V(N.x * 1.2 + rnd(), 3.5 + Math.random() * 3, N.z * 1.2 + rnd()).addScaledVector(V(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), S.speed * .82), .55 + Math.random() * .75 * (.4 + k), .28 + Math.random() * .3, Math.random() < .3 ? FIRE2 : FIRE, { grow: .5, drag: .5, up: 6 });
      }
      if (Math.random() < dt * 25 * k) { surface(pts[(Math.random() * pts.length) | 0]); flames.add(P, V(rnd() * 8, 4 + Math.random() * 6, rnd() * 8), .18, 1.1, FIRE2, { grow: 0, up: 2 }); }
    }
    if (pts && kind === 'venom') {
      const fwd = V(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)).multiplyScalar(S.speed * .7);
      const n = Math.round((mobile() ? 45 : 80) * k * dt + Math.random());
      for (let i = 0; i < n; i++) {
        surface(pts[(Math.random() * pts.length) | 0]);
        const tone = Math.random();
        smoke.add(P.addScaledVector(N, .25), N.clone().multiplyScalar(1.5).add(V(rnd() * 2, .8 + Math.random() * 1.6, rnd() * 2)).add(fwd), .9 + Math.random() * 1.1, .9 + Math.random() * .8,
          tone < .5 ? [.09, .15, .08] : tone < .85 ? [.16, .2, .15] : [.28, .42, .1], { grow: 2.4, drag: 1, up: 1.2, a: .4 + k * .35 });
      }
    }
    if (pts && kind === 'ice' && Math.random() < dt * 40 * k) {
      surface(pts[(Math.random() * pts.length) | 0]);
      smoke.add(P, V(rnd() * 1.5, -.8 - Math.random(), rnd() * 1.5).addScaledVector(V(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), S.speed * .65), 1 + Math.random(), 1.1, [.62, .76, .9], { grow: 1.8, drag: .8, a: .3 });
      if (Math.random() < .5) { surface(pts[(Math.random() * pts.length) | 0]); flames.add(P.addScaledVector(N, .5), V(0, 0, 0).addScaledVector(V(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), S.speed), .35, .25, [.35, .6, 1], { grow: 0 }); }
    }
    if (pts && kind === 'ice') {
      const n = Math.min(ICE_N, pts.length);
      for (let i = 0; i < n; i++) {
        const s = pts[i]; surface(s);
        const grow = Math.max(0, Math.min(1, (k * 1.35 - s.r * .35)));
        const r2 = (i * .618) % 1, r3 = (i * .337) % 1;
        dummy.position.copy(P);
        dummy.quaternion.setFromUnitVectors(UP, N.add(Q.set(r2 - .5, r3 - .5, (s.r * 7 % 1) - .5).multiplyScalar(.8)).normalize());
        const big = r2 * r2 * r2;
        dummy.scale.set(.7 + big, (.3 + big * 1.1) * grow, .7 + big).multiplyScalar(grow > 0 ? D.size / 1.75 : 0);
        dummy.updateMatrix(); ice.setMatrixAt(i, dummy.matrix);
      }
      ice.count = n; ice.instanceMatrix.needsUpdate = true;
    } else ice.count = 0;

    /* the storm and eastern dragons light up along the body while breathing, as they do while charging */
    if (on && (el === 'bolt' || el === 'orb')) {
      M.root.updateMatrixWorld(true);
      const pts2 = skinSamples(M), any = () => pts2[(Math.random() * pts2.length) | 0];
      if (el === 'bolt') {
        for (let i = 0; i < (mobile() ? 3 : 6); i++) {
          if (Math.random() > dt * 22) continue;
          surface(any()); const a = P.clone(); surface(any()); g.bolt(a, a.clone().lerp(P, .5).add(V(rnd() * 3, rnd() * 3, rnd() * 3)), .05, .09, col(VIOLET), 1, .35);
        }
      }
      const n = Math.round((mobile() ? 50 : 90) * dt + Math.random());
      for (let i = 0; i < n; i++) {
        surface(any());
        flames.add(P.addScaledVector(N, .2), V(rnd() * 2, 1 + Math.random() * 2, rnd() * 2).addScaledVector(V(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), S.speed * .85),
          .35 + Math.random() * .5, .25 + Math.random() * .2, el === 'bolt' ? pick(PURPLE, VIOLET) : pick(GOLD, TEAL), { grow: .4, up: 3 });
      }
    }

    /* other players' breath */
    if (mp && mp.remotes) for (const [id, r] of mp.remotes) {
      if ((remoteUntil.get(id) || 0) < performance.now() || !r.root) continue;
      const dir = V(0, 0, -1).applyQuaternion(r.root.quaternion).normalize();
      const key = (g.ur[r.dragonIdx] || g.ur[0]).key;
      breathe(ELEMENT[key] || 'fire', r.root.position.clone().addScaledVector(dir, 6).add(V(0, 1.5, 0)), dir, 20, dt, false, id);
    }
    world(dt); window.__farm?.tick(dt); dark.update(dt); flames.update(dt); smoke.update(dt);
    if (throat) {
      throat.color.setHex(on ? { fire: 0xff7a20, orb: 0xffc040, bolt: 0x8a40ff, ice: 0x60b0ff, venom: 0x55cc22, black: 0x0b5c28 }[el] : isBone ? 0x0b5c28 : 0xff7a20);
      if (on) { throat.position.copy(g.mouth()); throat.intensity = 320 + Math.random() * 130; }
    }
  }
}
})();
