/* Dragon Zephyr — body effects (fire / ice / smoke) and the Bone Dragon's fire breath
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
      c=mix(c,vec3(1.25,.65,.16)*(.4+vCol*.6),smoothstep(.55,1.,heat));
      gl_FragColor=vec4(c,a*.6); if(a<.01) discard; }`;
  const smokeFrag = noise + `void main(){ vec2 uv=gl_PointCoord-.5; uv.y=-uv.y; float age=vDat.x, s=vDat.y*53.;
      float k=fbm(uv*3.5+vec2(s+uT*.35,-uT*.6)), k2=fbm(uv*7.-vec2(uT*.5,s));
      float d=length(uv)+(k-.5)*.55+(k2-.5)*.18;
      float a=smoothstep(.48,.12,d)*(1.-age)*smoothstep(0.,.12,age)*vDat.z;
      vec3 c=vCol*(.55+k*.7+uv.y*.8+(k2-.5)*.35);
      gl_FragColor=vec4(c,a); if(a<.01) discard; }`;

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
  const flames = system(1400, flameFrag, g.AdditiveBlending), smoke = system(700, smokeFrag, 1);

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
  function glow(M, k) {
    for (const x of M.mats) {
      const m = x.m; if (!m.emissive) continue;
      if (!glowSaved.has(m)) glowSaved.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity });
      const o = glowSaved.get(m), isGlow = m.name === 'Glow';
      if (k <= .001) { m.emissive.copy(o.c); m.emissiveIntensity = o.i; continue; }
      if (isGlow) { m.emissive.copy(o.c); m.emissiveIntensity = o.i * (1 + k * 6); }
      else {
        const s = m.name === 'Membrane_Torn' ? .9 : m.name === 'Bone' ? .16 : .08;
        m.emissive.setRGB(1, .16, .01); m.emissiveIntensity = s * k;
      }
    }
  }

  /* ---------- breath ---------- */
  const FIRE = [1, .2, .015], FIRE2 = [1, .42, .04];
  let fuel = 1, tired = false, roarT = 0, fireT = 0, netT = 0, hitT = new Map();
  function breathe(from, dir, speed, dt, own) {
    const n = Math.round((mobile() ? 130 : 220) * dt * (own ? 1 : .6) + Math.random());
    for (let i = 0; i < n; i++) {
      const spread = V(rnd(), rnd(), rnd()).multiplyScalar(13), v = dir.clone().multiplyScalar(68 + speed + Math.random() * 22).add(spread);
      /* spread along the frame's travel, so the stream has no gaps */
      flames.add(from.clone().addScaledVector(v, -Math.random() * dt), v, 1.5 + Math.random(), .45 + Math.random() * .3, Math.random() < .35 ? FIRE2 : FIRE, { grow: 4.5, drag: 1.5, up: 7 });
    }
    if (Math.random() < dt * 14) smoke.add(from.clone().addScaledVector(dir, 26 + Math.random() * 14), dir.clone().multiplyScalar(14).add(V(rnd() * 8, 4, rnd() * 8)), 3, 1.3, [.09, .07, .06], { grow: 3, a: .45, up: 4 });
    if (Math.random() < dt * 30) flames.add(from.clone(), dir.clone().multiplyScalar(45 + speed).add(V(rnd(), rnd(), rnd()).multiplyScalar(34)), .22, .9, FIRE2, { grow: 0, drag: 1, up: -12 });
    /* flames where the stream meets the ground */
    const q = from.clone();
    for (let d = 6; d < 48; d += 6) {
      q.copy(from).addScaledVector(dir, d);
      if (q.y <= Math.max(g.ground(q.x, q.z), 0) + .8) {
        if (Math.random() < dt * 30) flames.add(V(q.x + rnd() * 6, Math.max(g.ground(q.x, q.z), 0) + .8, q.z + rnd() * 6), V(rnd() * 2, 4 + Math.random() * 4, rnd() * 2), 2.2 + Math.random() * 2, .7, FIRE, { grow: .8, drag: .5, up: 3 });
        break;
      }
    }
  }
  const remoteUntil = new Map();
  window.__fx = { tick, remoteBreath(id) { remoteUntil.set(id, performance.now() + 420); } };

  let e = 0, linger = 0, last = null, T = 0;
  function tick(dt) {
    T += dt; uniforms.uT.value = T;
    uniforms.uS.value = innerHeight * g.renderer.getPixelRatio() / (2 * Math.tan(31 * Math.PI / 180));
    const S = g.S, D = g.getD(), M = g.getM(), mp = window.__mp, dead = mp && mp.dead;
    if (last !== M) { if (last) glow(last, 0); last = M; e = 0; linger = 0; }
    const charging = S.charging && !dead;
    const isBone = D.key === 'bone';

    if (isBone) {
      if (!charging) { tired = false; fuel = Math.min(1, fuel + dt / 4); }
      const on = charging && !tired && fuel > 0;
      if (on) {
        fuel -= dt / 3.5; if (fuel <= 0) { fuel = 0; tired = true; }
        const from = g.mouth(), dir = V(0, S.mode === 'fly' ? -.02 : .02, -1).applyQuaternion(g.root.quaternion).normalize();
        breathe(from, dir, S.speed, dt, true);
        S.shake = Math.max(S.shake, .12);
        fireT -= dt; if (fireT <= 0) { fireT = .55; g.play('fire', { off: .5, v: 1.3, dur: .8, r: .8 }); g.play('crackle', { v: .8, dur: .8, r: .8 }); }
        roarT -= dt; if (roarT <= 0) { roarT = 3; g.play('boom2', { v: .4, r: .5, lp: 600 }); }
        if (mp && mp.playing && !mp.ended) {
          netT -= dt; if (netT <= 0) { netT = .2; mp.onLocalFire && mp.onLocalFire(from, dir, 0, 'breath', g.HOT, g.RED, 1); }
          /* one quarter of health for every 0.6 s an enemy stays in the flames */
          for (const [id, r] of mp.remotes) {
            const pl = mp.players.get(id); if (!pl || pl.dead || !r.root) continue;
            const to = r.root.position.clone().sub(from), along = to.dot(dir);
            if (along < 0 || along > 48 || to.addScaledVector(dir, -along).length() > 5 + along * .18) continue;
            const t = (hitT.get(id) || .25) + dt;
            if (t >= .6) { hitT.set(id, 0); mp.hit && mp.hit(id); } else hitT.set(id, t);
          }
        }
      } else fireT = 0;
      glow(M, on ? .75 + Math.sin(T * 23) * .12 + Math.sin(T * 7) * .13 : Math.max(0, linger -= dt));
      if (on) linger = .7;
      const bar = document.getElementById('ch'); if (bar) bar.style.width = fuel * 100 + '%';
    }

    /* effects on the body of the fire, ice and venom dragons while a shot is charging */
    const kind = /^(fire|ice|venom)$/.test(D.key) ? D.key : null;
    if (kind && charging && S.charge > .12) { e = Math.min(S.charge / 1.6, 1); linger = 1; }
    else linger = Math.max(0, linger - dt / (kind === 'ice' ? 1.3 : .45));
    const k = kind ? e * Math.min(1, linger) : 0;

    if (kind && k > .01 || isBone && charging) M.root.updateMatrixWorld(true);
    const pts = k > .01 || (isBone && linger > .2 && charging) ? skinSamples(M) : null;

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

    /* other players' breath */
    if (mp && mp.remotes) for (const [id, r] of mp.remotes) {
      if ((remoteUntil.get(id) || 0) < performance.now() || !r.root) continue;
      const dir = V(0, 0, -1).applyQuaternion(r.root.quaternion).normalize();
      breathe(r.root.position.clone().addScaledVector(dir, 6).add(V(0, 1.5, 0)), dir, 20, dt, false);
    }
    flames.update(dt); smoke.update(dt);
  }
}
})();
