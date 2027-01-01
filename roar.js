/* Last Dragon — the roar: built once from the game's recordings plus a synthetic growl, at full level
 * © 2026 Mohamed Yasser Ali */
(() => {
'use strict';
let sound = null, building = false, live = [];

const wait = setInterval(() => {
  const A = window.__g?.audio?.();
  if (A && A.buf.roar1 && A.buf.roar2 && A.buf.roar3 && !building) { building = true; clearInterval(wait); build(A.ctx, A.buf); }
}, 300);

async function build(ctx, buf) {
  const rate = ctx.sampleRate, T = 3.4, c = new OfflineAudioContext(1, Math.ceil(rate * T), rate);
  const out = c.createGain(); out.gain.setValueAtTime(.001, 0); out.gain.exponentialRampToValueAtTime(1, .14);
  out.gain.setValueAtTime(1, T - 1.1); out.gain.exponentialRampToValueAtTime(.001, T - .02); out.connect(c.destination);
  const gain = (v, to = out) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, freq, q, to) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
  /* the recorded roars, slowed down and stacked */
  for (const [name, speed, at, v] of [['roar1', .55, 0, 1], ['roar2', .4, .12, 1.1], ['roar3', .8, .28, .8], ['roar1', .34, .05, .8]]) {
    const s = c.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = speed; s.connect(gain(v)); s.start(at);
  }
  /* a throat: a low buzzing tone that rattles, shaped by three resonances */
  const throat = c.createGain(); throat.gain.value = .6;
  for (const [f, q, v] of [[320, 2.5, 1.6], [760, 4, 1.4], [1650, 5, .9]]) throat.connect(filter('bandpass', f, q, gain(v)));
  throat.connect(filter('lowpass', 160, 1, gain(1.2)));
  const rattle = c.createOscillator(), depth = c.createGain(); rattle.type = 'square'; rattle.frequency.setValueAtTime(34, 0); rattle.frequency.linearRampToValueAtTime(21, T);
  depth.gain.value = .45; rattle.connect(depth).connect(throat.gain); rattle.start();
  for (const [type, mul] of [['sawtooth', 1], ['sawtooth', 1.52], ['square', .5]]) {
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(70 * mul, 0); o.frequency.linearRampToValueAtTime(128 * mul, .55);
    for (let t = .6; t < T; t += .09) o.frequency.linearRampToValueAtTime((112 - t * 17 + Math.random() * 16) * mul, t);
    o.connect(throat); o.start();
  }
  /* the rush of breath and the screech on top */
  const noise = c.createBuffer(1, Math.ceil(rate * T), rate), n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  const air = c.createBufferSource(); air.buffer = noise;
  air.connect(filter('bandpass', 900, .8, gain(.35))); air.connect(filter('bandpass', 2600, 2, gain(.22))); air.start();
  const cry = c.createOscillator(), shake = c.createOscillator(), wide = c.createGain(); cry.type = 'sawtooth';
  cry.frequency.setValueAtTime(420, 0); cry.frequency.exponentialRampToValueAtTime(920, .4); cry.frequency.exponentialRampToValueAtTime(300, T);
  shake.frequency.value = 47; wide.gain.value = 60; shake.connect(wide).connect(cry.frequency);
  cry.connect(filter('bandpass', 1400, 1.2, gain(.3))); cry.start(); shake.start();

  const result = await c.startRendering(), d = result.getChannelData(0);
  /* echo off the mountains, then push it hard into soft clipping so it is as loud as the speaker allows */
  for (const [delay, v] of [[.19, .3], [.43, .18]]) { const k = Math.round(delay * rate); for (let i = d.length - 1; i >= k; i--) d[i] += d[i - k] * v; }
  let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
  let top = 0; for (let i = 0; i < d.length; i++) { d[i] = Math.tanh(d[i] / peak * 4.2); top = Math.max(top, Math.abs(d[i])); }
  const fade = Math.round(rate * .25);
  for (let i = 0; i < d.length; i++) d[i] *= .99 / top * Math.min(1, i / 300, (d.length - i) / fade);
  sound = result;
}

/* the game asks once for every roar; it gets back how long to wait before the next */
window.__roarPlay = (now, next) => {
  const A = window.__g?.audio?.(); if (!sound || !A) return false;
  if (!window.__g.muted()) {
    const s = A.ctx.createBufferSource(), v = A.ctx.createGain();
    s.buffer = sound; s.playbackRate.value = .93 + Math.random() * .14; s.connect(v).connect(A.ctx.destination); s.start();
    A.out.master.gain.setTargetAtTime(.3, A.ctx.currentTime, .1);            /* everything else steps back */
    const one = { s, v }; live.push(one);
    s.onended = () => { live = live.filter(x => x !== one); if (!live.length && !window.__g.muted()) A.out.master.gain.setTargetAtTime(.85, A.ctx.currentTime, .4); };
  }
  next(sound.duration - .7);
  return true;
};
window.__roarStop = () => {
  const A = window.__g?.audio?.(); if (!A) return;
  for (const { s, v } of live) { v.gain.setTargetAtTime(.0001, A.ctx.currentTime, .22); s.stop(A.ctx.currentTime + 1); }
};
})();
