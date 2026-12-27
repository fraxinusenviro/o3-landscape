/* OZONE Terrain & Vegetation Engine — sound (classic script, after drive.js; shares the explorer's globals).
 *
 * Exploration WAVs load on demand. The procedural graph covers missing samples and supplies
 * weather, impacts and game cues. Wildlife sounds are stylized approximations.
 *
 * AMBIENCE   Wind (stronger with the sky's wind, with height above the ground and with speed), leaves in the wind where
 *            there are trees, birdsong by day (most at dawn, little at midday, none at night), crickets on summer and
 *            autumn nights, frogs on spring evenings near wet ground, running water near a wet channel, lapping near still
 *            water, and thunder a few seconds after a lightning flash. Ground sounds fade as you fly up.
 * WALKING    A footstep on each stride of the walk, by what is underfoot: grass, forest litter, gravel, pavement, rock,
 *            sand, mud, or a splash in water. Faster and firmer when running.
 * DRIVING    An engine for each vehicle (cylinders, idle and top revs, tone, roughness), running through gears with the
 *            speed and working harder as it accelerates; tyre noise by speed and surface; a thump on landing or hitting
 *            something. In the cab the engine is muffled.
 *
 * The model — what is heard for a given place, hour, season and motion — is pure and tested (test/audio.test.js). The rest
 * needs a browser. Sound starts on the first click or key press (browsers do not let a page make sound before one). */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneSound = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* Engines. cyl cylinders · idle, red (rpm) · lp: how bright the exhaust is (Hz) · rough: unevenness 0..1 · lumpy: how much the
   * idle lopes · sub: weight of the octave below · gain. A four-stroke fires cyl / 2 times a turn. */
  const ENGINES = {
    pickup: { cyl: 8, idle: 650, red: 4200, lp: 900, rough: 0.15, lumpy: 0.1, sub: 0.6, gain: 0.5 },
    jeep: { cyl: 6, idle: 750, red: 4800, lp: 1250, rough: 0.25, lumpy: 0.12, sub: 0.45, gain: 0.5 },
    atv: { cyl: 1, idle: 1500, red: 7800, lp: 2600, rough: 0.4, lumpy: 0.05, sub: 0.2, gain: 0.42 },
    monster: { cyl: 8, idle: 900, red: 6200, lp: 1700, rough: 0.45, lumpy: 0.3, sub: 0.9, gain: 0.7 },
    classic: { cyl: 6, idle: 560, red: 3600, lp: 720, rough: 0.3, lumpy: 0.35, sub: 0.55, gain: 0.5 },
  };
  const GEARS = [0, 0.16, 0.34, 0.56, 0.78, 1.02]; // the share of top speed at which each gear ends
  /**
   * The engine at a speed. speedFrac: |speed| / top speed · load 0..1 (how hard it is working) · air: wheels off the ground
   * (it revs freely). Returns { rpm, gear (1..5), fire (Hz, the firing frequency), frac (0 idle .. 1 red line) }.
   */
  function engine(id, speedFrac, load, air) {
    const E = ENGINES[id] || ENGINES.pickup, s = clamp(speedFrac, 0, 1.02); let g = 1; while (g < GEARS.length - 1 && s > GEARS[g]) g++;
    const lo = GEARS[g - 1], hi = GEARS[g], t = clamp((s - lo) / (hi - lo), 0, 1);
    let frac = g === 1 ? t * 0.85 : 0.38 + t * 0.55; frac = clamp(frac + 0.12 * clamp(load, 0, 1) * (1 - frac), 0, 1); if (air) frac = Math.max(frac, 0.55 + 0.4 * clamp(load, 0, 1));
    const rpm = E.idle + (E.red - E.idle) * frac; return { rpm, gear: g, fire: rpm / 60 * E.cyl / 2, frac };
  }
  /* Footsteps. band (Hz) and q of the noise · dur (s) · grains: how many separate crunches · thud: weight of the low thump ·
   * gain. `kind` picks the envelope: 'noise' a brushed burst, 'click' a short tap, 'squelch' a falling tone, 'splash'. */
  const SURFACES = {
    grass: { kind: 'noise', band: 2300, q: 0.7, dur: 0.12, grains: 1, thud: 0.5, gain: 0.22 },
    litter: { kind: 'noise', band: 3400, q: 0.5, dur: 0.15, grains: 3, thud: 0.35, gain: 0.3 },
    gravel: { kind: 'noise', band: 1700, q: 1.1, dur: 0.17, grains: 4, thud: 0.3, gain: 0.42 },
    hard: { kind: 'click', band: 1500, q: 1.5, dur: 0.05, grains: 1, thud: 0.8, gain: 0.3 },
    rock: { kind: 'click', band: 2600, q: 2, dur: 0.04, grains: 1, thud: 0.4, gain: 0.3 },
    sand: { kind: 'noise', band: 900, q: 0.5, dur: 0.17, grains: 1, thud: 0.25, gain: 0.2 },
    mud: { kind: 'squelch', band: 520, q: 1.2, dur: 0.2, grains: 1, thud: 0.6, gain: 0.34 },
    water: { kind: 'splash', band: 1300, q: 0.6, dur: 0.32, grains: 2, thud: 0.3, gain: 0.45 },
  };
  const GRASSY = ['meadow', 'pasture', 'wildflower'], MUDDY = ['swamp', 'bog', 'marsh', 'thicket', 'saltmarsh', 'mudflat', 'shallows', 'fen', 'sedgemeadow'];
  /**
   * What is underfoot. o: { depth (m of still water, ≤ 0 none), chan (true in a channel's water), road, hard, built (0..1),
   * wet (0..1), biome, cls (the land model's stand), ny (the ground normal's y), trees (true where there is forest) }.
   */
  function footSurface(o) {
    if (o.depth > 0.03 || o.chan) return 'water';
    if (o.built > 0.3 || o.hard > 0.3) return 'hard';
    if (o.road > 0.3) return 'gravel';
    const b = o.biome, c = o.cls;
    if (b === 'sandbeach' || b === 'dune') return 'sand'; if (b === 'gravelbeach' || b === 'cobblebeach' || b === 'bare') return 'gravel'; if (b === 'outcrop' || b === 'wavecut') return 'rock';
    if (MUDDY.includes(b) || c === 'bog' || o.wet > 0.5) return 'mud';
    if (o.ny != null && o.ny < 0.74) return 'rock';
    if (GRASSY.includes(b) || c === 'agri' || c === 'oldfield' || c === 'meadow' || c === 'utility') return 'grass';
    if (c === 'urban') return 'hard'; if (c === 'coastal') return 'gravel'; if (c === 'barren') return 'rock';
    if (c === 'forest' || c === 'treated' || c === 'dead' || c === 'harvest' || c === 'brush') return 'litter';
    return o.trees ? 'litter' : 'grass';
  }
  /**
   * How loud each part of the ambience is, 0..1. e: { hour 0..24 · season 'spring' | 'summer' | 'autumn' · wind 0..1 (the sky's) ·
   * cover 0..1 (cloud) · alt (m above the ground) · speed (m/s of the listener) · trees (true where there is forest) ·
   * stream, lake (0..1: how close running and still water are) · wet (0..1: wet ground near) }.
   */
  function ambience(e) {
    const h = ((e.hour % 24) + 24) % 24, day = ss(4.6, 5.8, h) * (1 - ss(19.6, 21, h)), night = 1 - ss(4.2, 5.4, h) + ss(20.2, 21.4, h);
    const ground = 1 - ss(12, 90, e.alt || 0), w = clamp(e.wind == null ? 0.35 : e.wind, 0, 1), rush = clamp((e.speed || 0) / 30, 0, 1), high = ss(8, 150, e.alt || 0);
    const dawn = Math.exp(-Math.pow((h - 6) / 1.3, 2)), dusk = Math.exp(-Math.pow((h - 19.2) / 1.2, 2)), midday = Math.exp(-Math.pow((h - 13.5) / 2.5, 2));
    const season = e.season || 'summer';
    return {
      wind: clamp(0.12 + 0.55 * w + 0.3 * high + 0.5 * rush, 0, 1),
      leaves: (e.trees ? 1 : 0.25) * clamp(0.08 + 0.75 * w, 0, 1) * ground,
      birds: day * clamp(0.3 + 0.9 * dawn + 0.35 * dusk - 0.22 * midday, 0, 1) * (season === 'autumn' ? 0.5 : 1) * (1 - 0.5 * w) * (1 - 0.45 * (e.cover || 0)) * ground * (e.trees ? 1 : 0.55),
      crickets: clamp(night, 0, 1) * (season === 'spring' ? 0 : season === 'autumn' ? 0.6 : 1) * (1 - 0.6 * w) * ground,
      frogs: clamp(night + dusk, 0, 1) * (season === 'spring' ? 1 : season === 'summer' ? 0.25 : 0) * clamp(Math.max(e.wet || 0, e.lake || 0, 0.6 * (e.stream || 0)), 0, 1) * ground,
      owl: clamp(night, 0, 1) * (e.trees ? 1 : 0.2) * ground,
      stream: clamp(e.stream || 0, 0, 1) * ground,
      lake: clamp(e.lake || 0, 0, 1) * (0.5 + 0.5 * w) * ground,
    };
  }
  /** How close something is, from the distances (m) at which it was found round the listener: 1 at hand, 0 beyond `far`. */
  function nearness(dist, far) { return dist == null ? 0 : Math.pow(1 - clamp(dist / far, 0, 1), 1.6); }
  return { ENGINES, GEARS, SURFACES, engine, footSurface, ambience, nearness };
});

/* ---------------------------------------------------------------------------------------------------- the browser half */
// Keep a single kill switch for builds that deliberately omit audio.
const OZONE_AUDIO_OFF = false;
if (typeof window !== 'undefined' && OZONE_AUDIO_OFF) {
  window.OzoneAudio = { state: { disabled: true, muted: true, on: false, started: false }, start() {}, chime() {}, effect() {}, mute: () => true, level: () => 0, footstep() {}, call() {} };
} else if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSound && typeof S !== 'undefined') (function () {
  'use strict';
  const M = window.OzoneSound, AC = window.AudioContext || window.webkitAudioContext, $a = (id) => document.getElementById(id);
  const SND = { muted: (() => { try { return localStorage.getItem('ozone.audio.muted') === '1'; } catch (e) { return false; } })(), on: true, volume: 0.6, ambient: true, steps: true, vehicle: true, ctx: null, started: false, lv: {}, surface: '', note: '' };
  try { const o = JSON.parse(localStorage.getItem('ozone.audio') || '{}'); for (const k of ['on', 'volume', 'ambient', 'steps', 'vehicle']) if (o[k] != null) SND[k] = o[k]; } catch (e) { /* first visit */ }
  const keep = () => { try { localStorage.setItem('ozone.audio', JSON.stringify({ on: SND.on, volume: SND.volume, ambient: SND.ambient, steps: SND.steps, vehicle: SND.vehicle })); } catch (e) { /* not kept */ } };
  const cl = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a);
  let ctx = null, N = {}, noiseBuf = null;

  // The two travel renderers publish a small snapshot at their normal readout cadence.
  // Only the active renderer owns the listener. Never poll the hidden Studio terrain.
  const views = {}, loops = new Map(), retry = new Map(), variants = new Map();
  let samples, owner = '', epoch = 0, nextStep = 0, nextPass = 0, nextVoice = 0, nextHit = 0, gear = 0;
  const enabled = () => SND.on && !SND.muted && !document.hidden;
  function travel(state) { views[state.env] = state; }
  function resetMix() {
    epoch++; samples?.stopShots();
    for (const [id, item] of loops) { item.node?.stop(); samples?.forget(id); }
    loops.clear();
    for (const k of ['wind','leaves','stream','lake','crick','eng','tyre','rough']) set(N[k].gain, 0, .045);
    prev = stepIx = null; vfPrev = load = gear = nextStep = nextVoice = nextPass = nextCall = nextFrog = 0;
    airPrev = false; wnAt = -Infinity;
  }
  // Keep active loops only. A decode that finishes after a mode change must stay silent.
  function layer(id, volume, rate = 1) {
    if (!samples || !(volume > .003) || retry.get(id) > ctx.currentTime) return false;
    let item = loops.get(id);
    if (!item) {
      item = {}; loops.set(id, item);
      samples.play(id, { loop:true, gain:0, valid:()=>loops.get(id) === item && enabled() }).then(node => {
        if (node && loops.get(id) === item) item.node = node;
        else { node?.stop(); if (loops.get(id) === item) loops.delete(id); }
      }).catch(() => { if (loops.get(id) === item) loops.delete(id); retry.set(id, ctx.currentTime + 30); });
    }
    item.used = true;
    item.node?.set(volume, rate);
    return !!item.node;
  }
  function sweep() {
    for (const [id, item] of loops) {
      if (item.used) item.used = false;
      else { item.node?.stop(); loops.delete(id); samples.forget(id); }
    }
  }
  function variant(prefix, n, pad = 1) {
    let i = 1 + Math.floor(Math.random() * n);
    if (i === variants.get(prefix)) i = i % n + 1;
    variants.set(prefix, i);
    return prefix + String(i).padStart(pad, '0');
  }
  function shot(id, gain, pan = 0, delay = 0, rate = 1, fallback) {
    if (!samples || retry.get(id) > ctx.currentTime) { fallback?.(); return; }
    const generation = epoch, start = ctx.currentTime;
    const valid = () => epoch === generation && enabled() && ctx.currentTime - start < .45;
    samples.play(id, { gain, pan:cl(pan,-1,1), delay, rate, valid }).catch(() => {
      retry.set(id, ctx.currentTime + 30); if (valid()) fallback?.();
    });
  }
  function impact(person, strength) {
    if (!ctx || !enabled() || !SND.vehicle || ctx.currentTime < nextHit) return;
    nextHit = ctx.currentTime + (person ? 1.8 : .3);
    if (!person) { thump(cl(strength, .3, 1)); return; }
    shot(variant('npc/bump',3), .6);
    nextVoice = ctx.currentTime + 4;
    shot(Math.random() < .25 ? variant('npc/startled',8,2) : variant('npc/angry',12,2), .85, 0, .16);
  }
  function surfaceOf(q) {
    const b = q.biome || '';
    if (q.water) return 'water';
    if (q.hard) return 'hard';
    if (q.gravel || /gravel|cobble/i.test(b)) return 'gravel';
    if (q.snow || /ice|snow|glacier/i.test(b)) return 'snow';
    if (/beach|dune|sand|shore|desert/i.test(b)) return 'sand';
    if (/bog|marsh|swamp|wetland|mud|fen/i.test(b)) return 'mud';
    if (/rock|cliff|scree|bare|barren|outcrop|wavecut/i.test(b)) return 'rock';
    return /wood|forest|taiga|spruce|jungle|pine|hemlock|birch|krummholz/i.test(b) ? 'litter' : 'grass';
  }
  function sampleStep(surface, run, strength) {
    shot(variant('steps/' + surface + (run ? '/run' : '/walk'),5), run ? .66 : .48, rnd(-.09,.09), 0, rnd(.96,1.04), () => footstep(surface,strength));
  }
  function streets(q, t, level) {
    if (!q || !level) return;
    const cars = q.traffic || 0, crowd = q.people || 0;
    layer('city/traffic', level * cars * .28);
    layer('city/crowd', level * Math.min(crowd / 4,1) * (q.talking ? .09 : .26));
    if (cars > .55 && t >= nextPass) {
      shot(variant(Math.random() < .12 ? 'city/horn' : 'city/pass',3), level * cars * .24, q.sideOfCar);
      nextPass = t + rnd(6,14);
    }
    if (crowd > .45 && !q.talking && t >= nextVoice) {
      shot(variant('npc/chat',12,2), level * .31, rnd(-.7,.7));
      nextVoice = t + rnd(7,16);
    }
  }

  /* ---- the graph */
  function noise() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.loopStart = Math.random() * 1.5; s.start(0, Math.random() * 2); return s; }
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; if (to) b.connect(to); return b; };
  const pan = (p, to) => { if (!ctx.createStereoPanner) return to; const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(to); return n; };
  const set = (param, v, tc) => param.setTargetAtTime(v, ctx.currentTime, tc == null ? 0.25 : tc);
  function start() {
    if (ctx || !AC || !SND.on) return; try { ctx = new AC(); } catch (e) { SND.note = 'This browser cannot make sound.'; syncUI(); return; }
    SND.ctx = ctx; const len = ctx.sampleRate * 2.5; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    N.master = gain(0, ctx.destination); N.meter = ctx.createAnalyser(); N.meter.fftSize = 2048; N.master.connect(N.meter); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(N.master); N.bus = comp;
    N.amb = gain(3, N.bus); N.fx = gain(3, N.bus); N.car = gain(2.4, N.bus);
    // wind: a low roar whose pitch wanders, and the air itself higher up
    N.windF = filt('bandpass', 380, 0.6); N.wind = gain(0, N.amb); noise().connect(filt('lowpass', 900, 0.5, N.windF)); N.windF.connect(N.wind);
    N.leafF = filt('bandpass', 5200, 0.5); N.leaves = gain(0, N.amb); noise().connect(filt('highpass', 2400, 0.5, N.leafF)); N.leafF.connect(N.leaves);
    // running water: three bands of noise, each swelling on its own
    N.stream = gain(0, N.amb); N.streamB = [420, 980, 2100].map((f) => { const g = gain(0.5, N.stream); noise().connect(filt('bandpass', f, 1.3, g)); return g; });
    N.lake = gain(0, N.amb); N.lakeSw = gain(0.5, N.lake); noise().connect(filt('lowpass', 420, 0.4, N.lakeSw));
    // crickets: a high tone chopped fast, in bursts
    N.crick = gain(0, N.amb); { const o = ctx.createOscillator(); o.frequency.value = 4350; const a = gain(0), b = gain(0, N.crick), l1 = ctx.createOscillator(), l2 = ctx.createOscillator(), d1 = gain(0.5), d2 = gain(0.5);
      l1.type = 'square'; l1.frequency.value = 31; l2.type = 'square'; l2.frequency.value = 1.35; o.connect(a); a.connect(b); l1.connect(d1); d1.connect(a.gain); a.gain.value = 0.5; l2.connect(d2); d2.connect(b.gain); b.gain.value = 0.5; o.start(); l1.start(); l2.start();
      const o2 = ctx.createOscillator(); o2.frequency.value = 3780; const a2 = gain(0.35, N.crick), l3 = ctx.createOscillator(), d3 = gain(0.35); l3.type = 'square'; l3.frequency.value = 23; l3.connect(d3); d3.connect(a2.gain); o2.connect(a2); o2.start(); l3.start(); }
    // the engine: two saws and the octave below, driven into a soft clip, then the exhaust's low-pass
    N.eng = gain(0, N.car); N.engLP = filt('lowpass', 700, 0.9, N.eng); N.engLope = gain(1, N.engLP); const shape = ctx.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.6); shape.curve = cv; shape.connect(N.engLope);
    N.o1 = ctx.createOscillator(); N.o1.type = 'sawtooth'; N.o2 = ctx.createOscillator(); N.o2.type = 'sawtooth'; N.o3 = ctx.createOscillator(); N.o3.type = 'square';
    N.g1 = gain(0.5, shape); N.g2 = gain(0.3, shape); N.g3 = gain(0.4, shape); N.o1.connect(N.g1); N.o2.connect(N.g2); N.o3.connect(N.g3);
    N.rough = gain(0, shape); N.roughF = filt('bandpass', 300, 1.5, N.rough); noise().connect(N.roughF);
    N.lope = ctx.createOscillator(); N.lope.frequency.value = 5; N.lopeD = gain(0); N.lope.connect(N.lopeD); N.lopeD.connect(N.engLope.gain);
    for (const o of [N.o1, N.o2, N.o3, N.lope]) { o.frequency.value = 30; o.start(); }
    N.tyre = gain(0, N.car); N.tyreF = filt('bandpass', 900, 0.8, N.tyre); noise().connect(N.tyreF);
    import('./assets/exploration-audio/bank.mjs').then(({bank}) => {
      samples = bank(ctx, N.bus);
    }).catch(() => { SND.note = 'Using synthesized sound.'; syncUI(); });
    SND.started = true; SND.note = ''; syncUI();
  }
  function resume() { if (!enabled()) return; if (!ctx) start(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, resume, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) { resetMix(); ctx.suspend(); } else resume(); });

  /* ---- one-shot sounds */
  function tone(f0, f1, t0, dur, vol, out, type, vib) {
    const o = ctx.createOscillator(), g = gain(0, out); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    if (vib) { const l = ctx.createOscillator(), d = gain(vib[1]); l.frequency.value = vib[0]; l.connect(d); d.connect(o.frequency); l.start(t0); l.stop(t0 + dur + 0.05); }
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.25)); g.gain.setValueAtTime(vol, t0 + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function burst(t0, dur, vol, type, f0, f1, q, out, attack) {
    const s = ctx.createBufferSource(), f = filt(type, f0, q), g = gain(0, out); s.buffer = noiseBuf; s.connect(f); f.connect(g); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + (attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur); s.start(t0, Math.random() * 2, dur + 0.05);
  }
  // A place for a call: somewhere to one side, at a distance (quieter and duller further off).
  function spot(level) { const far = Math.random(), g = gain(level * (1 - 0.75 * far), N.amb), f = filt('lowpass', 9000 - 5500 * far, 0.5, pan(rnd(-0.9, 0.9), g)); return f; }
  const CALLS = {
    whistle(t, o) { const f = rnd(3500, 4100); tone(f, f * 0.99, t, 0.36, 0.2, o); tone(f * 0.86, f * 0.855, t + 0.46, 0.4, 0.2, o); return 1.1; },
    song(t, o) { const f = rnd(2800, 3300); tone(f, f, t, 0.55, 0.18, o); let x = t + 0.68; for (let k = 0; k < 3; k++) { for (let j = 0; j < 3; j++) tone(f * 1.26, f * 1.25, x + j * 0.13, 0.11, 0.16, o); x += 0.5; } return 2.4; },
    trill(t, o) { const n = 7 + Math.floor(Math.random() * 7), f = rnd(4300, 5600), up = Math.random() < 0.6; for (let k = 0; k < n; k++) tone(f * (up ? 1 + k * 0.02 : 1), f * (up ? 1.18 + k * 0.02 : 0.84), t + k * 0.085, 0.06, 0.13, o); return n * 0.085 + 0.2; },
    flute(t, o) { const f = rnd(2100, 2700); tone(f, f, t, 0.42, 0.17, o); const st = [1.5, 1.26, 1.68, 1.33, 1.88, 1.5]; for (let k = 0; k < st.length; k++) tone(f * st[k], f * st[k] * 0.97, t + 0.5 + k * 0.1, 0.13, 0.12, o, 'sine', [38, 60]); return 1.4; },
    chips(t, o) { const n = 2 + Math.floor(Math.random() * 4), f = rnd(5200, 6800); for (let k = 0; k < n; k++) tone(f, f * 0.6, t + k * rnd(0.16, 0.3), 0.035, 0.13, o); return 1; },
    drum(t, o) { const n = 10 + Math.floor(Math.random() * 10), r = rnd(0.045, 0.06); for (let k = 0; k < n; k++) burst(t + k * r, 0.03, 0.5 * (1 - k / n * 0.5), 'bandpass', 1100, 0, 4, o, 0.001); return n * r + 0.3; },
    caw(t, o) { const n = 2 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) { const f = filt('bandpass', 1300, 1.2, o); tone(rnd(480, 560), 400, t + k * 0.42, 0.26, 0.3, f, 'sawtooth', [70, 40]); } return n * 0.42 + 0.3; },
    hoot(t, o) { const f = rnd(330, 380), pat = [0, 0.32, 0.56, 0.95, 1.6, 1.92, 2.16, 2.55]; for (let k = 0; k < pat.length; k++) tone(f, f * (k === pat.length - 1 ? 0.7 : 0.97), t + pat[k], k === pat.length - 1 ? 0.6 : 0.2, 0.3, o); return 3.4; },
    peep(t, o) { const f = rnd(2750, 3100); tone(f, f * 1.07, t, 0.11, 0.16, o); return 0.2; },
    plop(t, o) { const f = rnd(500, 1300); tone(f, f * 1.7, t, 0.05, 0.1, o); return 0.1; },
  };
  const DAY = ['whistle', 'song', 'trill', 'trill', 'flute', 'chips', 'chips', 'drum', 'caw'];
  function footstep(surface, strength) {
    const F = M.SURFACES[surface] || M.SURFACES.grass, t = ctx.currentTime + 0.005, v = F.gain * strength, out = pan(rnd(-0.12, 0.12), N.fx);
    if (F.thud) tone(rnd(85, 110), 48, t, 0.09, v * F.thud * 0.9, out);
    if (F.kind === 'click') burst(t, F.dur, v, 'bandpass', F.band * rnd(0.9, 1.15), 0, F.q, out, 0.001);
    else if (F.kind === 'squelch') { burst(t, F.dur, v, 'lowpass', F.band * 1.6, F.band * 0.5, F.q, out, 0.02); tone(rnd(170, 230), 70, t + 0.02, F.dur, v * 0.5, out); }
    else if (F.kind === 'splash') { burst(t, F.dur, v, 'bandpass', F.band * 0.7, F.band * 2.2, F.q, out, 0.015); burst(t + 0.09, F.dur * 0.8, v * 0.6, 'highpass', 2600, 0, 0.5, out, 0.03); CALLS.plop(t + rnd(0.1, 0.25), gain(1.5, out)); }
    else for (let k = 0; k < F.grains; k++) burst(t + k * rnd(0.022, 0.05), F.dur * rnd(0.5, 1), v * rnd(0.6, 1), 'bandpass', F.band * rnd(0.75, 1.3), 0, F.q, out, 0.003);
  }
  function thump(strength) { const t = ctx.currentTime + 0.005; tone(95, 34, t, 0.3, 0.7 * strength, N.car); burst(t, 0.22, 0.5 * strength, 'lowpass', 900, 200, 0.7, N.car, 0.002); }
  function thunder() { const t = ctx.currentTime + rnd(1.2, 5), o = pan(rnd(-0.6, 0.6), gain(1, N.amb)); burst(t, 0.5, 0.5, 'lowpass', 1400, 200, 0.5, o, 0.01);
    for (let k = 0; k < 5; k++) burst(t + 0.15 + k * rnd(0.35, 0.8), rnd(1.4, 2.6), rnd(0.35, 0.8), 'lowpass', rnd(90, 170), 55, 0.6, o, 0.15); }

  /* ---- what the scene says each tick */
  const ground = (x, z) => (typeof heightAt === 'function' ? heightAt(x, z) : 0);
  const inSquare = (x, z) => Math.abs(x) < S.width / 2 && Math.abs(z) < S.depth / 2;
  const stillDepth = (x, z) => (typeof waterDepthAt === 'function' && typeof WATER !== 'undefined' && WATER.level ? waterDepthAt(x, z) : -1);
  const chanWet = (x, z) => { if (typeof CHAN === 'undefined' || !CHAN.field || typeof gridIndex !== 'function') return false; const zn = CHAN.field.zone[gridIndex(x, z)]; return zn === 1; };
  const RINGS = [2, 5, 10, 18, 30, 46];
  // The nearest running water, still water and wet ground, looked for on a few rings round the listener.
  function waterNear(x, z) {
    let stream = null, lake = null, wet = null; const land = typeof landAt === 'function' ? landAt : null, H = S.hydro;
    for (const r of RINGS) { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + r, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!inSquare(px, pz)) continue;
      if (stream == null && (chanWet(px, pz) || (S.source === 'demo' && typeof riverZ === 'function' && Math.abs(pz - riverZ(px)) < 3))) stream = r;
      if (lake == null && (stillDepth(px, pz) > 0.03 || (H && H.water && typeof gridIndex === 'function' && H.water[gridIndex(px, pz)] && !chanWet(px, pz) && stream == null))) lake = r;
      if (wet == null && land) { const L = land(px, pz); if (L && (L.wet > 0.5 || (L.stand && L.stand.wet))) wet = r; } }
      if (stream != null && lake != null && wet != null) break; }
    return { stream: M.nearness(stream, 50), lake: M.nearness(lake, 50), wet: M.nearness(wet, 50) };
  }
  function listener() {
    if (S.mode === 'drive' && typeof DRIVE !== 'undefined' && DRIVE.spawned) return [DRIVE.x, DRIVE.y + 1.5, DRIVE.z];
    const c = S.camera; return [c.x, c.y, c.z];
  }
  let last = performance.now(), prev = null, stepIx = null, vfPrev = 0, load = 0, airPrev = false, flashPrev = 0, nextCall = 0, nextFrog = 0, nextOwl = 0, nextPlop = 0, wn = { stream: 0, lake: 0, wet: 0 }, wnAt = 0, gust = 0.5, gustTo = 0.5;
  function tick() {
    if (!ctx || ctx.state !== 'running') { last = performance.now(); return; }
    const now = performance.now(), dt = cl((now - last) / 1000, 0.001, 0.5), T = ctx.currentTime; last = now;
    const env = window.IslandFlight?.active ? 'island' : window.OzonePlanetView?.active ? 'planet' : 'studio';
    const q = env === 'studio' ? null : views[env];
    const active = enabled() && !window.OzoneShell?.isHome?.() && (q ? q.mode !== 'orbit' && (q.alt || 0) < 4000 : env === 'studio' && S.camera);
    const key = active ? env : '';
    if (key !== owner) { resetMix(); owner = key; }
    set(N.master.gain, active ? SND.volume : 0, .025);
    if (!active) return;
    const [x,y,z] = q ? [0,0,0] : listener(), inside = !q && inSquare(x,z);
    const gy = q ? 0 : inside ? ground(x,z) : (typeof surroundGround === 'function' ? surroundGround(x,z) ?? y : y);
    const alt = q ? Math.max(0,q.alt || 0) : Math.max(0,y-gy-2);
    const speed = q ? Math.abs(q.speed || 0) : prev ? Math.hypot(x-prev[0],y-prev[1],z-prev[2])/dt : 0;
    prev = [x,y,z];
    if (q) wn = { stream:q.stream, lake:q.lake, wet:surfaceOf(q)==='mud' ? 1 : 0 };
    else if (now - wnAt > 400) { wnAt = now; wn = inside ? waterNear(x,z) : {stream:0,lake:0,wet:0}; }
    const AS = window.AtmosphereStudio, ap = AS && AS.params ? (() => { try { return AS.params(); } catch (e) { return null; } })() : null, at = AS && AS.state;
    const windOn = !(window.VegApp && VegApp.state && VegApp.state.settings && VegApp.state.settings.wind === false), season = (window.VegApp && VegApp.state && VegApp.state.settings && VegApp.state.settings.season) || 'summer';
    const wind = windOn ? cl(ap && ap.cloudSpeed != null ? ap.cloudSpeed / 18 : 0.35, 0.05, 1) : 0.05, trees = q ? surfaceOf(q) === 'litter' : (S.trees || 0) > 50;
    const A = M.ambience({ hour: q ? q.hour ?? 12 : S.hour ?? 12, season, wind, cover: ap ? ap.cover : 0, alt, speed: Math.min(speed, 60), trees, stream: wn.stream, lake: wn.lake, wet: wn.wet }), amb = SND.ambient ? cl(1-alt/4000,0,1) : 0;
    SND.lv = A;
    // gusts: the wind's own slow rise and fall
    if (Math.random() < dt * 0.35) gustTo = Math.random(); gust += (gustTo - gust) * Math.min(1, dt * 0.6); const gk = 0.55 + 0.9 * gust * (0.3 + 0.7 * wind);
    const mode = q ? q.mode : S.mode, near = amb * cl(1-alt/60,0,1);
    streets(q,T,near);
    layer('nature/surf', near * (q?.surf || 0) * .42);
    layer('nature/rain', q?.rain ? amb * .3 : 0);
    const windId = mode === 'fly' && speed > 10 ? 'flight' : alt > 25 || wind > .65 ? 'ridge_gusts' : 'breeze';
    const windSample = layer('wind/'+windId, amb*A.wind*gk*.46);
    set(N.wind.gain, windSample ? 0 : amb * A.wind * 0.3 * gk, 0.4); set(N.windF.frequency, 260 + 420 * gust + 500 * cl(speed / 30, 0, 1), 0.8);
    set(N.leaves.gain, layer('wind/canopy', amb*A.leaves*.32) ? 0 : amb * A.leaves * 0.16 * gk * gk, 0.35); set(N.leafF.frequency, 4200 + 2600 * gust, 0.6);
    set(N.stream.gain, layer('nature/stream', amb*A.stream*.46) ? 0 : amb * A.stream * 0.34, 0.5); for (const b of N.streamB) if (Math.random() < dt * 5) set(b.gain, rnd(0.25, 1), 0.12);
    set(N.lake.gain, layer('nature/lake', amb*A.lake*.43) ? 0 : amb * A.lake * 0.2, 0.6); if (Math.random() < dt * 0.8) set(N.lakeSw.gain, rnd(0.15, 1), 0.7);
    set(N.crick.gain, layer('nature/crickets', amb*A.crickets*.16) ? 0 : amb * A.crickets * 0.035, 0.8);
    if (amb) {
      if (A.birds > .03 && T >= nextCall && !q?.people) {
        const name = q?.surf ? 'gull' : q?.lake ? 'loon' : ['warbler','drumming','crow','warbler'][Math.floor(rnd(0,4))];
        shot(variant('calls/'+name,3), .12+.22*A.birds, rnd(-.85,.85), 0, 1, () => CALLS[DAY[Math.floor(Math.random()*DAY.length)]](ctx.currentTime+.05,spot(.35)));
        nextCall = T + rnd(4,9)/Math.max(.35,A.birds);
      }
      if (A.frogs > .05 && T >= nextFrog) {
        shot(variant('calls/peeper',3), .23*A.frogs, rnd(-.7,.7), 0, 1, () => CALLS.peep(ctx.currentTime+.03,spot(.3)));
        nextFrog = T + rnd(1,4);
      }
      if (A.owl > 0.5 && T >= nextOwl) { if (nextOwl) CALLS.hoot(T + 0.1, spot(0.5)); nextOwl = T + rnd(35, 110); }
      if (A.stream > 0.35 && T >= nextPlop) { CALLS.plop(T + 0.02, spot(0.25 * A.stream)); nextPlop = T + rnd(0.08, 0.7); }
      const fl = at && at.flash ? at.flash.v || 0 : 0; if (fl > 0.3 && flashPrev <= 0.3) thunder(); flashPrev = fl;
    }
    // footsteps: one on each half stride of the walk
    if (q) {
      SND.surface = surfaceOf(q);
      if (mode === 'walk' && !q.swim && speed > .22 && speed < 15 && SND.steps) {
        if (T >= nextStep) { sampleStep(SND.surface,q.run,q.run ? 1.35 : 1); nextStep = T + (q.run ? .31 : .52); }
      } else nextStep = 0;
    } else if (S.mode === 'walk' && S.stride != null && !(S.tour && S.tour.playing)) {
      const ix = Math.floor(S.stride * 2 / Math.PI);
      if (stepIx != null && ix !== stepIx && SND.steps && inside) {
        const L = typeof landAt === 'function' ? landAt(x, z) : null, st = L && L.stand;
        const surface = M.footSurface({ depth: stillDepth(x, z), chan: chanWet(x, z), road: L ? L.road : 0, hard: L ? L.hard : 0, built: L ? L.built : 0, wet: L ? L.wet : 0, biome: st && st.biome, cls: st && st.cls, ny: typeof normalAt === 'function' ? normalAt(x, z)[1] : 1, trees });
        SND.surface = surface; sampleStep(surface, speed > 4.5, cl(0.75 + (S.speed || 2) / 9, 0.7, 1.5));
      }
      stepIx = ix;
    } else stepIx = null;
    // the vehicle
    const D = q ? {spawned:true,vehicle:q.vehicle,top:(q.top||26)*3.6,vf:speed,air:q.air,surface:SND.surface} :
      typeof DRIVE !== 'undefined' ? DRIVE : null, driving = !!(D && mode === 'drive' && D.spawned && SND.vehicle);
    if (driving) {
      const E = M.ENGINES[D.vehicle] || M.ENGINES.pickup, top = Math.max(5, (D.top || 50) / 3.6), v = Math.abs(D.vf), acc = (v - vfPrev) / dt; vfPrev = v;
      load += (cl(acc / 2.5, 0, 1) - load) * Math.min(1, dt * 5); const e = M.engine(D.vehicle, v / top, load, D.air), f = e.fire, cab = D.cab ? 0.45 : 1;
      if (!gear && v < 1) shot('drive/start',.37);
      else if (gear && gear !== e.gear) shot(variant('drive/shift',3),.23);
      gear = e.gear;
      const rpm = cl(e.rpm,560,6800), lo = rpm < 1500 ? 780 : rpm < 2600 ? 1500 : 2600;
      const hi = lo === 780 ? 1500 : lo === 1500 ? 2600 : 4200;
      const blend = cl((rpm-lo)/(hi-lo),0,1)*Math.PI/2, volume = (.32+.23*load+.15*e.frac)*(D.cab ? .7 : 1);
      const low = layer('drive/engine'+lo,volume*Math.cos(blend),rpm/lo);
      const high = layer('drive/engine'+hi,volume*Math.sin(blend),rpm/hi);
      if (D.cab) layer('wind/cabin_air',cl(v/40,0,1)*.15);
      set(N.o1.frequency, f, 0.07); set(N.o2.frequency, f * 2.01, 0.07); set(N.o3.frequency, f / 2, 0.07); set(N.g3.gain, 0.4 * E.sub, 0.2);
      set(N.engLP.frequency, (E.lp * (0.55 + 0.9 * load + 0.7 * e.frac) + f * 2) * cab, 0.1); set(N.eng.gain, low || high ? 0 : E.gain * (0.3 + 0.3 * e.frac + 0.4 * load) * (D.cab ? 0.75 : 1), 0.1);
      set(N.roughF.frequency, f * 3, 0.1); set(N.rough.gain, E.rough * (0.25 + 0.75 * load), 0.1);
      set(N.lope.frequency, Math.max(2, e.rpm / 60 / 2), 0.2); set(N.lopeD.gain, E.lumpy * (1 - e.frac), 0.2);
      const sf = String(D.surface || ''), loose = /gravel|track|off|trail|sand|mud/i.test(sf), wetS = /water|ford|wet/i.test(sf);
      const tyre = wetS ? 'wet' : /gravel/i.test(sf) ? 'gravel' : loose || /grass|litter|snow|rock/.test(sf) ? 'dirt' : 'asphalt';
      const rolling = layer('drive/tyres_'+tyre,D.air ? 0 : cl(v/22,0,1)*.36,.72+cl(v/40,0,1));
      set(N.tyreF.frequency, wetS ? 2400 : loose ? 1500 : 700, 0.3); set(N.tyre.gain, rolling || D.air ? 0 : cl(v / 22, 0, 1) * (wetS ? 0.3 : loose ? 0.22 : 0.1), 0.15);
      if (airPrev && !D.air) thump(cl(0.3 + (D.hit || 0), 0.3, 1)); else if ((D.hit || 0) > 0.5 && !SND.hitHeld) thump(cl(D.hit, 0.3, 1)); SND.hitHeld = (D.hit || 0) > 0.3; airPrev = !!D.air;
    } else { gear = 0; set(N.eng.gain, 0, 0.3); set(N.tyre.gain, 0, 0.3); set(N.rough.gain, 0, 0.3); vfPrev = 0; load = 0; airPrev = false; }
    sweep();
  }
  setInterval(tick, 50);

  /* ---- the controls (Move tab ▸ Sound) */
  function syncUI() {
    const t = $a('soundToggle'); if (!t) return; t.checked = SND.on; const v = $a('soundVolume'); v.value = Math.round(SND.volume * 100); $a('soundVolumeValue').textContent = Math.round(SND.volume * 100) + '%'; if (typeof setRangeBackground === 'function') setRangeBackground(v);
    $a('soundAmbient').checked = SND.ambient; $a('soundSteps').checked = SND.steps; $a('soundVehicle').checked = SND.vehicle;
    const n = $a('soundNote'); if (n) n.textContent = !AC ? 'This browser cannot make sound.' : SND.note || (SND.on && !SND.started ? 'Sound starts on your first click or key press.' : '');
  }
  function wire() {
    const t = $a('soundToggle'); if (!t) return;
    t.addEventListener('change', () => { SND.on = t.checked; keep(); if (SND.on) window.OzoneAudio.mute(false); else window.dispatchEvent(new Event('ozone-audio')); syncUI(); });
    $a('soundVolume').addEventListener('input', (e) => { SND.volume = cl(Number(e.target.value) / 100, 0, 1); keep(); syncUI(); });
    for (const [id, k] of [['soundAmbient', 'ambient'], ['soundSteps', 'steps'], ['soundVehicle', 'vehicle']]) $a(id).addEventListener('change', (e) => { SND[k] = e.target.checked; keep(); });
    syncUI();
  }
  wire();
  // A find in Botany Blast: a repeat (0), a new species (1), a rare one or the end of the game (2). Three low ones that do not agree (3): something is not right (Pigeon City).
  function chime(kind) { if (!ctx || !SND.on || SND.muted) return; if (kind === 3) { [98, 104, 147].forEach((f, k) => tone(f, f * .97, ctx.currentTime + .01 + k * .35, 3.2, .16, N.fx, 'sine')); return; } const t = ctx.currentTime + 0.01, notes = kind === 2 ? [784, 988, 1175, 1568] : kind === 1 ? [880, 1319] : [660]; notes.forEach((f, k) => tone(f, f, t + k * 0.09, kind === 2 ? 0.5 : 0.28, 0.22, N.fx, 'sine')); }
  /** Single noises of a game's own (Pigeon City's mayhem and pets, 3.0). */
  const EFFECT = {
    swing: (t, o) => burst(t, .16, .22, 'bandpass', 500, 1700, 1.2, o), blow: (t, o) => { burst(t, .12, .6, 'lowpass', 900, 160, .7, o); tone(150, 52, t, .16, .5, o, 'sine'); },
    boom: (t, o) => { burst(t, 1.5, .8, 'lowpass', 700, 60, .6, o); tone(72, 26, t, 1.2, .8, o, 'sine'); }, fall: (t, o) => tone(1500, 260, t, 2, .1, o, 'sine'),
    portal: (t, o) => { for (const [f, d] of [[110, 0], [165, .06], [233, .14]]) tone(f, f * 2.02, t + d, 1.7, .13, o, 'sawtooth'); burst(t, 1.6, .2, 'bandpass', 260, 2600, 2, o); },
    wind: (t, o) => burst(t, 2.6, .34, 'bandpass', 220, 640, .8, o, .6), moon: (t, o) => [330, 494, 740, 988].forEach((f, k) => tone(f, f * 1.03, t + k * .16, 1.4, .1, o, 'sine')), hooves: (t, o) => { for (let k = 0; k < 16; k++) burst(t + k * .085 + Math.random() * .04, .07, .3, 'lowpass', 420, 120, .8, o); },
    coo: (t, o) => { for (const k of [0, .42, .95]) tone(88, 66, t + k, k ? .5 : .3, .5, o, 'triangle', [9, 7]); }, honk: (t, o) => { for (const k of [0, .19]) { tone(430, 330, t + k, .15, .3, o, 'sawtooth'); tone(610, 480, t + k, .15, .14, o, 'square'); } }, spit: (t, o) => burst(t, .12, .3, 'highpass', 1800, 3800, .8, o), hiss: (t, o) => burst(t, .9, .3, 'highpass', 2600, 1600, .6, o), pet: (t, o) => [523, 659, 880].forEach((f, k) => tone(f, f * 1.02, t + k * .08, .24, .16, o, 'triangle')),
  };
  function effect(name) { if (ctx && enabled() && EFFECT[name]) EFFECT[name](ctx.currentTime + .01, N.fx); }
  window.OzoneAudio = { state: SND, travel, impact, effect, start: resume, chime, mute: (on) => { SND.muted = !!on; try { localStorage.setItem('ozone.audio.muted', SND.muted ? '1' : ''); } catch (e) { /* not kept */ } if (!SND.muted) { if (!SND.on) { SND.on = true; keep(); syncUI(); } resume(); }
    else if (ctx) set(N.master.gain,0,.008);
    window.dispatchEvent(new Event('ozone-audio')); return SND.muted; }, level: () => { if (!ctx) return 0; const d = new Float32Array(2048); N.meter.getFloatTimeDomainData(d); let q = 0; for (const v of d) q += v * v; return Math.sqrt(q / d.length); }, footstep: (s) => { if (ctx) footstep(s || 'grass', 1); }, call: (n) => { if (ctx && CALLS[n]) CALLS[n](ctx.currentTime + 0.05, spot(0.6)); } };
})();
