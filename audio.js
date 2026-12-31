/* OZONE Landscape — sound (classic script, after drive.js; shares the explorer's globals).
 *
 * Recordings (assets/sound, all CC0; how they are made: tools/pack-sounds.py), each fetched when it is first wanted, and what is
 * heard of them, how loud and from where, as numbers worked out here from the place, the hour and the motion.
 *
 * NATURE     Wind (stronger with the sky's wind, with height above the ground and with speed), leaves where there are trees, birdsong by
 *            day (most at dawn, little at midday, none at night), crickets and an owl at night, frogs near water on spring evenings,
 *            running water, lapping, surf, rain, and thunder after a lightning flash. What is on the ground fades as you fly up.
 * TOWN       The far hum, the traffic of the streets, people, the freeway, sparrows, by how built up it is and how much is about; and out
 *            of these the nearest cars, buses and trams, sirens, horns, pigeons, gulls, crows and beasts, each from where it is.
 * WALKING    A footstep on each stride, by what is underfoot. Faster and firmer when running.
 * DRIVING    An engine recorded at several speeds, faded from one to the next as it revs through its gears and duller off the throttle;
 *            tyres by speed and surface, their squeal, the wind, and a knock for whatever is hit.
 *
 * The model — what is heard for a given place, hour, season and motion — is pure and tested (test/audio.test.js); the rest needs a
 * browser (test/exploration-audio.test.js plays it to a make-believe one). Sound starts on the first click or key press (browsers do
 * not let a page make sound before one). */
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
    raptor: { cyl: 8, idle: 700, red: 5000, lp: 1100, rough: 0.2, lumpy: 0.12, sub: 0.6, gain: 0.5 },
    wrx: { cyl: 4, idle: 850, red: 6700, lp: 1900, rough: 0.2, lumpy: 0.15, sub: 0.4, gain: 0.48 },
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
    if (e.indoors) return { wind: 0.5 * w, leaves: 0, birds: 0, crickets: 0, frogs: 0, owl: 0, stream: clamp(e.stream || 0, 0, 1), lake: clamp(e.lake || 0, 0, 1) }; // (3.5) under a roof: what runs, and a draught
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
  /* WHAT IS HEARD OF A TOWN (3.3). All of it is numbers in and numbers out; the browser half below only turns them up and down. */
  /** How loud something is at d metres that is at full loudness at `near`: as sound falls off in the open, and nothing at all from `far` on. */
  function falloff(d, near, far) { return d >= far ? 0 : near / Math.max(near, d) * (1 - ss(far * 0.55, far, d)); }
  /** The pitch of what comes nearer (vr < 0) or goes away (vr > 0) at vr m/s. */
  function doppler(vr) { return clamp(343 / (343 + clamp(vr, -90, 90)), 0.75, 1.35); }
  /** The beds of a town, 0..1. e: { urban 0..1 (how built up it is here) · hour · alt · cars, people (how many are near, weighed by distance) ·
   *  freeway (m to the middle of one; none: null) · on (true up on its deck) · park (0..1) }. */
  function cityscape(e) {
    const h = ((e.hour ?? 12) % 24 + 24) % 24, day = ss(5, 8.5, h) * (1 - ss(20, 23.5, h)), u = clamp(e.urban || 0, 0, 1), alt = Math.max(0, e.alt || 0), low = 1 - ss(18, 110, alt), high = 1 - ss(350, 1500, alt);
    const road = e.freeway == null ? 0 : Math.max(e.on ? 1 : 0, 0.85 * falloff(Math.hypot(e.freeway, alt * 0.7), 24, 420));
    return {
      hum: u * (0.8 + 0.2 * day) * high * (1 - 0.35 * clamp(e.cars || 0, 0, 1)),          // the whole town, far off
      street: u * clamp((e.cars || 0) * 0.55, 0, 1) * (0.5 + 0.5 * day) * low,                // the traffic of the streets round here
      walla: clamp((e.people || 0) / 5, 0, 1) * (0.4 + 0.6 * day) * low,                      // people talking
      freeway: road * (0.55 + 0.45 * day),
      birds: u * day * (0.35 + 0.65 * clamp(e.park || 0, 0, 1)) * low * (1 - 0.5 * clamp(e.cars || 0, 0, 1)), // sparrows and starlings, whatever the hour
      night: u * (1 - ss(5, 7, h) + ss(20.5, 22.5, h)) * (0.4 + 0.6 * clamp(e.park || 0, 0, 1)) * low,
    };
  }
  /** Where things are to one's ears. me: { x, z, yaw, vx, vz }; things: [{ key, x, z, vx, vz, … }] → those within reach, the nearest
   *  first and `most` at most, each with d (m), pan (−1 left .. 1 right), front (−1 .. 1) and vr (how fast it goes away, m/s). */
  function around(me, things, reach, most) {
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw), out = [];
    for (const q of things) {
      const dx = q.x - me.x, dz = q.z - me.z, d = Math.hypot(dx, dz); if (d > reach) continue; const l = Math.max(d, 0.5), wide = Math.min(1, d / 4);
      out.push({ ...q, d, pan: clamp((dx * c + dz * s) / l * 0.9 * wide, -1, 1), front: (dx * s - dz * c) / l, vr: (((q.vx || 0) - (me.vx || 0)) * dx + ((q.vz || 0) - (me.vz || 0)) * dz) / l });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, most);
  }
  /** Which recordings of an engine are heard at these revs: the one below and the one above, at equal power → [[index, gain, rate]]. */
  function stems(rpm, at) {
    let i = 0; while (i < at.length - 1 && rpm > at[i + 1]) i++; const j = Math.min(i + 1, at.length - 1), k = i === j ? 0 : clamp((rpm - at[i]) / (at[j] - at[i]), 0, 1), e = ss(0.1, 0.9, k) * Math.PI / 2, r = (n) => clamp(rpm / at[n], 0.5, 2);
    return i === j || k <= 0.1 ? [[i, 1, r(i)]] : k >= 0.9 ? [[j, 1, r(j)]] : [[i, Math.cos(e), r(i)], [j, Math.sin(e), r(j)]];
  }
  /** What something sounds like when it is struck. hit: { kind, name, speed } as cityphysics.js gives them → [[sound, gain 0..1, delay s]]. */
  const MADE = [[/shelter|lightbox|poster|menu/, 'glass'], [/bench|pallet|picnic|crate|table/, 'wood'], [/barrier|cone|wheelie|garbage bag|card|tent|junk|planter|painting/, 'plastic'], [/(?:)/, 'metal']];
  function struck(hit) {
    const v = clamp((hit.speed || 0) / 16, 0, 1), k = hit.kind;
    if (k === 'person') return [['hit/body', 0.45 + 0.5 * v, 0]];
    if (k === 'car' || k === 'parked' || k === 'wreck' || k === 'bus' || k === 'tram') return v < 0.2 ? [['hit/dent', 0.35 + v, 0]] : v < 0.5 ? [['hit/car', 0.4 + 0.6 * v, 0]] : [['hit/car', 0.6 + 0.4 * v, 0], ['hit/glass', 0.25 + 0.4 * v, 0.06]];
    if (k === 'rail') return [['hit/car', 0.5 + 0.4 * v, 0], ['hit/metal', 0.6, 0.1]];
    if (k === 'tree') return [['hit/wood', 0.5 + 0.5 * v, 0]];
    if (k === 'lamp') return [['hit/metal', 0.4 + 0.6 * v, 0]];
    if (k === 'landed') return [['hit/dent', 0.3 + 0.5 * v, 0]];
    if (k !== 'prop') return [];
    const m = MADE.find((q) => q[0].test(hit.name || ''))[1]; return [['hit/' + m, (m === 'plastic' ? 0.3 : 0.35) + 0.5 * v, 0]];
  }
  return { ENGINES, GEARS, SURFACES, engine, footSurface, ambience, nearness, falloff, doppler, cityscape, around, stems, struck };
});

/* ---------------------------------------------------------------------------------------------------- the browser half */
// Keep a single kill switch for builds that deliberately omit audio.
const OZONE_AUDIO_OFF = false;
if (typeof window !== 'undefined' && OZONE_AUDIO_OFF) {
  window.OzoneAudio = { state: { disabled: true, muted: true, on: false, started: false }, start() {}, chime() {}, effect() {}, travel() {}, impact() {}, pause() {}, mute: () => true, on: () => false, level: () => 0, footstep() {}, call() {} };
} else if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSound && typeof S !== 'undefined') (function () {
  'use strict';
  const M = window.OzoneSound, AC = window.AudioContext || window.webkitAudioContext, $a = (id) => document.getElementById(id);
  const SND = { muted: (() => { try { return localStorage.getItem('ozone.audio.muted') === '1'; } catch (e) { return false; } })(), on: true, volume: 0.75, ambient: true, steps: true, vehicle: true, ctx: null, started: false, lv: {}, surface: '', note: '' };
  try { const o = JSON.parse(localStorage.getItem('ozone.audio') || '{}'); for (const k of ['on', 'volume', 'ambient', 'steps', 'vehicle']) if (o[k] != null) SND[k] = o[k]; } catch (e) { /* first visit */ }
  const keep = () => { try { localStorage.setItem('ozone.audio', JSON.stringify({ on: SND.on, volume: SND.volume, ambient: SND.ambient, steps: SND.steps, vehicle: SND.vehicle })); } catch (e) { /* not kept */ } };
  const cl = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a);
  // How many vehicles are heard one by one; the rest are in the bed of traffic. Each is a loop or two, always playing.
  const VOICES = window.matchMedia && matchMedia('(pointer:coarse)').matches ? 3 : 5;
  let ctx = null, N = {}, noiseBuf = null, B = null;

  /* ---- the graph:   amb, city, car, fx → (room) → mix → shut (the menu is open) → limit → master → out */
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; if (to) b.connect(to); return b; };
  const set = (param, v, tc) => param.setTargetAtTime(v, ctx.currentTime, tc == null ? 0.25 : tc);
  /** A street's own echo: a few early ones off the fronts across the way, and what is left dying in about a second. */
  function street() {
    const n = Math.floor(ctx.sampleRate * 1.1), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { const t = i / n, k = 0.5 - 0.42 * t; low += ((Math.random() * 2 - 1) - low) * k; d[i] = i < 500 ? 0 : low * Math.exp(-6.5 * t) * 0.5; }
      for (const ms of c ? [19, 37, 61, 88] : [23, 31, 53, 97]) d[Math.floor(ms / 1000 * ctx.sampleRate)] += 0.5 * Math.exp(-ms / 60);
    }
    return b;
  }
  /* GETTING IT GOING (3.5). A phone or a tablet gives a page no sound before it has been touched, and counts the end of a touch, not its beginning. Its
   * silent switch silences a page's own mixer, though not a film: a page says it is something one listens to (audioSession), or, where it cannot, plays
   * a silent recording along with it. And a call or another app can stop the sound card for good: then it is given up and another is asked for. */
  let hush = null, before = null, lost = 0;
  function session(on) {
    const V = window.navigator, A = V && V.audioSession; if (A) { try { A.type = on ? 'playback' : 'auto'; } catch (e) { /* as it is, then */ } return; }
    if (!on) { if (hush) hush.pause(); return; } if (!V || !(V.maxTouchPoints > 1) || typeof Audio === 'undefined') return;
    if (!hush) { const n = 4410, b = new DataView(new ArrayBuffer(44 + n)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); b.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8820, true); b.setUint32(28, 8820, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); w(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); hush = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); hush.loop = true; hush.setAttribute('playsinline', ''); }
    if (hush.paused) { const p = hush.play(); if (p && p.catch) p.catch(() => {}); }
  }
  const tell = () => window.dispatchEvent(new Event('ozone-audio'));
  /** The sound card is given up, with all that hung on it. */
  function drop() { if (!ctx) return; const old = ctx; reset(); old.onstatechange = null; ctx = SND.ctx = null; N = {}; B = null; retry.clear(); owner = ''; SND.started = false; if (old.close) { const p = old.close(); if (p && p.catch) p.catch(() => {}); } }
  /** Touched, clicked or a key pressed. */
  function touched() {
    if (!enabled()) return; session(true); if (ctx) { const t = performance.now(); if (!before) before = { at: ctx.currentTime, t }; else if (ctx.currentTime !== before.at) before = { at: ctx.currentTime, t }, lost = 0; else if (t - before.t > 1500) { before = null; if (lost < 5) { lost++; drop(); } } if (ctx && !B && SND.failed) fetchBank(); }
    resume(); if (ctx && ctx.state !== 'running') { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); b.connect(ctx.destination); b.start(0); }
  }
  function fetchBank() {
    const mine = ctx; SND.failed = false; Promise.all([import('./assets/sound/bank.mjs'), fetch('./assets/sound/manifest.json').then((r) => { if (!r.ok) throw Error('no sounds: ' + r.status); return r.json(); })]).then(([m, list]) => {
      if (ctx !== mine) return; B = m.bank(ctx, list); SND.note = ''; tell(); for (const id of ['step/hard', 'hit/dent', 'fight/swing', 'fight/punch', 'ui/mallet']) if (B.has(id)) B.load(id).catch(() => {}); // what must not come late
    }).catch(() => { SND.failed = true; SND.note = 'The sounds could not be loaded.'; syncUI(); });
  }
  function start() {
    if (ctx || !AC || !SND.on) return; session(true); try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { SND.note = 'This browser cannot make sound.'; syncUI(); return; }
    SND.ctx = ctx; const len = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    N.master = gain(0, ctx.destination); N.meter = ctx.createAnalyser(); N.meter.fftSize = 2048; N.master.connect(N.meter);
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -7; limit.knee.value = 5; limit.ratio.value = 14; limit.attack.value = 0.002; limit.release.value = 0.16; limit.connect(N.master);
    N.shut = filt('lowpass', 20000, 0.3, limit); N.mix = gain(1.5, N.shut); N.amb = gain(1.7, N.mix); N.city = gain(1.7, N.mix); /* they were half as loud, and lost on a tablet's own speakers */ N.car = gain(1, N.mix); N.fx = gain(1, N.mix); N.music = gain(1, N.shut); // (4.7) the soundtrack (music.js) comes in here: beside the mix, under the same lid
    if (ctx.createConvolver) { const room = ctx.createConvolver(); room.buffer = street(); N.wet = gain(0, N.mix); room.connect(N.wet); for (const [k, v] of [['city', 0.5], ['fx', 0.7], ['car', 0.22]]) N[k].connect(gain(v, room)); }
    fetchBank(); ctx.onstatechange = tell;
    SND.started = true; SND.note = ''; syncUI();
  }
  const enabled = () => SND.on && !SND.muted && !document.hidden;
  function resume() { if (!enabled()) return; if (!ctx) start(); if (ctx && ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, touched, { passive: true, capture: true }); // before anything on the page can keep it to itself
  document.addEventListener('visibilitychange', () => { if (!ctx) return; before = null; if (document.hidden) { reset(); ctx.suspend(); if (hush) hush.pause(); } else resume(); });

  /* ---- what plays: loops, each asked for again at every tick or it ends; and single events */
  const loops = new Map(), retry = new Map(), timers = new Map(); let epoch = 0;
  function layer(key, id, o) {
    if (!B || !B.has(id) || !(o.gain > 0.002) || retry.get(id) > ctx.currentTime) return false;
    let it = loops.get(key); if (it && it.id !== id) { if (it.node) it.node.stop(o.tc || 0.3); loops.delete(key); it = null; }
    if (!it) {
      it = { id, node: null }; loops.set(key, it); const mine = it;
      B.loop(id, { out: o.out || N.amb, wide: o.wide, valid: () => loops.get(key) === mine && enabled() }).then((n) => { if (n && loops.get(key) === mine) { mine.node = n; mine.fresh = true; } else if (n) n.stop(); else if (loops.get(key) === mine) loops.delete(key); })
        .catch(() => { if (loops.get(key) === mine) loops.delete(key); retry.set(id, ctx.currentTime + 30); });
    }
    it.used = true; if (it.node) { it.node.set(o, it.fresh ? Math.max(0.25, o.tc || 0) : o.tc); it.fresh = false; } return !!it.node;
  }
  function sweep() { for (const [key, it] of loops) if (it.used) it.used = false; else { if (it.node) it.node.stop(0.18); loops.delete(key); } }
  let trimmed = 0; function forget() { if (B && ctx.currentTime - trimmed > 20) { trimmed = ctx.currentTime; B.trim(new Set([...loops.values()].flatMap((it) => { const n = B.info(it.id).n; return n ? Array.from({ length: n }, (_, i) => it.id + (i + 1)) : [it.id]; }))); } }
  /** One event. o: { pan, rate, delay, tone, out, d (m away: quieter and duller), near } */
  function shot(id, vol, o = {}) {
    if (!B || !B.has(id) || !enabled() || retry.get(id) > ctx.currentTime) return; const born = epoch, t0 = ctx.currentTime; let tone = o.tone || 0; if (o.d) { vol *= M.falloff(o.d, o.near || 6, o.far || 160); tone = Math.min(tone || 2e4, 19000 / (1 + o.d / 28)); } if (vol < 0.004) return;
    B.play(id, { out: o.out || N.fx, gain: vol, pan: cl(o.pan || 0, -1, 1), rate: o.rate || rnd(0.96, 1.04), delay: o.delay || 0, tone, valid: () => epoch === born && enabled() && ctx.currentTime - t0 < 0.6 }).catch(() => retry.set(id, ctx.currentTime + 30));
  }
  /** Now and then: true at random moments, lo to hi seconds apart. */
  function every(name, lo, hi) { const t = ctx.currentTime, n = timers.get(name); if (n === undefined) { timers.set(name, t + rnd(lo * 0.25, hi * 0.6)); return false; } if (t < n) return false; timers.set(name, t + rnd(lo, hi)); return true; }
  /** Not again within s seconds. */
  function once(name, s) { const t = ctx.currentTime; if (timers.get(name) > t) return false; timers.set(name, t + s); return true; }
  function reset() { epoch++; if (B) B.hush(); for (const it of loops.values()) if (it.node) it.node.stop(0.05); loops.clear(); timers.clear(); seen.clear(); prev = stepIx = null; G = { v: 0, rpm: 0, gear: 0, load: 0, cut: 0, air: false, far: 0 }; wnAt = -Infinity; }

  function tone(f0, f1, t0, dur, vol, out, type) {
    const o = ctx.createOscillator(), g = gain(0, out); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.25)); g.gain.setValueAtTime(vol, t0 + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur); o.connect(g); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  /** The weight of something heavy, under the recording of it. */
  const thud = (k, out) => tone(86, 34, ctx.currentTime + 0.004, 0.18 + 0.22 * k, 0.6 * k, out || N.fx);

  /* ---- what the game says is there. The island, the city and the planet each send a state a few times a second:
   * { env, mode: 'walk' | 'drive' | 'fly' | 'orbit', speed, alt, hour, biome, hard, gravel, water, stream, lake, surf, rain, snow, run, vehicle, top, air } and, in
   * a city, { me: { x, z, yaw, vx, vz }, urban, park, people, freeway, onFreeway, under, cars, flocks, beasts (all in the world, with a key each), site, works,
   * sky, wind, cover, slip, throttle, brake, inRoad, talking, paused }. Only the one on show is heard. */
  let shut = false; const views = {}, seen = new Map(), HEARD = { goat: 'goat', goose: 'goose', dog: 'dog', moose: 'moose', cat: 'cat' };
  function travel(q) {
    if (window.OzoneMusic && window.OzoneMusic.feel) window.OzoneMusic.feel(q); // (4.7) what is played goes by what is being done
    if (q.me) { q.traffic = 0; q.near = M.around(q.me, q.cars || [], 75, 40); for (const c of q.near) q.traffic += Math.max(0, 1 - c.d / 60) * (Math.abs(c.vx) + Math.abs(c.vz) > 1 ? 1 : 0.35); q.birds = M.around(q.me, q.flocks || [], 260, 12); q.fauna = M.around(q.me, q.beasts || [], 26, 6); }
    views[q.env] = q;
  }
  // Pigeon City before a city is chosen: a square in the morning.
  const LOBBY = { env: 'lobby', mode: 'walk', speed: 0, alt: 2, hour: 10, urban: 0.8, park: 0.8, people: 1.6, traffic: 0.5, wind: 0.2, near: [], fauna: [], birds: [{ kind: 'pigeon', key: 'lobby', d: 9, pan: -0.4, up: 0 }] };

  const STILL = { paused: true, speed: 0, throttle: 0, brake: 0, slip: 0, near: [], birds: [], fauna: [], inRoad: false }; // the menu is open: the engine idles, the town goes on behind a door

  /* ---- on foot */
  function surfaceOf(q) {
    const b = q.biome || ''; if (q.water) return 'water'; if (q.hard) return 'hard'; if (q.gravel || /gravel|cobble/i.test(b)) return 'gravel'; if (q.snow || /ice|snow|glacier/i.test(b)) return 'snow'; if (/beach|dune|sand|shore|desert/i.test(b)) return 'sand'; if (/bog|marsh|swamp|wetland|mud|fen/i.test(b)) return 'mud'; if (/rock|cliff|scree|bare|barren|outcrop|wavecut/i.test(b)) return 'rock';
    return /wood|forest|taiga|spruce|jungle|pine|hemlock|birch|krummholz/i.test(b) ? 'litter' : 'grass';
  }
  const STEP = { hard: 0.34, grass: 0.3, litter: 0.36, gravel: 0.36, rock: 0.34, sand: 0.3, mud: 0.36, water: 0.42, snow: 0.36, wood: 0.36 };
  function footstep(surface, k = 1) { shot('step/' + (surface === 'rock' ? 'hard' : surface), (STEP[surface] || 0.3) * k * rnd(0.85, 1.1), { pan: rnd(-0.12, 0.12), rate: rnd(0.94, 1.06) * (surface === 'rock' ? 1.12 : 1) }); }

  /* ---- at the wheel */
  const SET = { wrx: 'car', atv: 'atv' }, STEMS = {}; let G = { v: 0, rpm: 0, gear: 0, load: 0, cut: 0, air: false, far: 0 };
  const stemsOf = (name) => { if (STEMS[name]) return STEMS[name]; const L = Object.keys(B.list).filter((k) => k.startsWith('engine/' + name + '-')).map((id) => ({ id, rpm: B.list[id].rpm })).sort((a, b) => a.rpm - b.rpm); return (STEMS[name] = L); };
  const LOOSE = { gravel: 'drive/gravel', mud: 'drive/dirt', grass: 'drive/dirt', litter: 'drive/dirt', sand: 'drive/dirt', snow: 'drive/dirt', rock: 'drive/gravel', water: 'drive/wet' };
  function wheel(D, dt) {
    const v0 = Math.abs(D.speed), was = G.v; G.v += (v0 - G.v) * Math.min(1, dt * 9); const v = G.v, acc = (v - was) / dt, top = Math.max(5, D.top), out = N.car, cab = D.cab ? 0.75 : 1;
    const ask = D.throttle == null ? cl(acc / 2.5, 0, 1) : D.throttle; G.load += (ask - G.load) * Math.min(1, dt * (ask > G.load ? 9 : 6)); const legs = D.vehicle === 'atst', loose = LOOSE[D.surface], slip = Math.abs(D.slip || 0);
    if (legs) { // it walks: two feet to a turn of its stride, and what moves them
      G.far += v * dt; if (G.far > 8.3) { G.far -= 8.3; thud(1, out); shot('hit/dent', 0.55, { rate: rnd(0.42, 0.5), out }); shot('step/gravel', 0.4, { rate: 0.6, out }); } layer('legs', 'place/hum', { gain: 0.12 + 0.2 * cl(v / 8, 0, 1), rate: 0.7 + 0.5 * cl(v / 8, 0, 1), out });
    } else if (B) {
      const e = M.engine(D.vehicle, v / top, G.load, D.air), L = stemsOf(SET[D.vehicle] || 'truck'), E = M.ENGINES[D.vehicle] || M.ENGINES.pickup; let to = e.rpm; if (v < 1.5 && G.load > 0.3) to = Math.max(to, E.idle + (E.red - E.idle) * 0.4 * G.load);
      if (!G.rpm) { G.rpm = E.idle; if (v < 2) shot('drive/start-' + (SET[D.vehicle] || 'truck'), 0.5, { rate: 1, out }); } if (e.gear > G.gear && G.gear) G.cut = 0.16; G.gear = e.gear; G.cut = Math.max(0, G.cut - dt);
      G.rpm += (to - G.rpm) * Math.min(1, dt * (to > G.rpm ? 8 : 11)); G.sway = (G.sway || 0) * (1 - dt * 3) + rnd(-1, 1) * Math.sqrt(dt) * 0.02; const push = G.cut ? 0.25 : G.load, frac = (G.rpm - E.idle) / (E.red - E.idle), loud = (0.26 + 0.34 * push + 0.2 * frac) * cab, open = (900 + 2600 * frac + 9000 * push * (0.35 + 0.65 * frac)) * (D.cab ? 0.45 : 1);
      if (L.length) for (const [i, g, r] of M.stems(G.rpm * (1 + G.sway), L.map((q) => q.rpm))) layer('engine' + i, L[i].id, { gain: loud * g, rate: r, tone: open, out, tc: 0.05 });
      const roll = D.air ? 0 : cl(v / 24, 0, 1); layer('tyres', loose || 'drive/asphalt', { gain: Math.pow(roll, 0.8) * (loose ? 0.62 : 0.4) * cab * (1 + (loose ? cl(slip / 6, 0, 0.6) : 0)), rate: 0.72 + 0.5 * roll, tone: 1500 + 14000 * roll, out });
      const squeal = D.air || loose ? 0 : Math.max(cl((slip - 1.1) / 4.5, 0, 1), D.brake > 0.75 && v > 7 ? 0.45 * cl(v / 20, 0, 1) : 0); layer('skid', 'drive/skid', { gain: squeal * 0.4, rate: 0.9 + 0.2 * cl(v / 25, 0, 1), out, tc: 0.06 });
    }
    layer('rush', 'wind/gale', { gain: Math.pow(cl(v / 42, 0, 1), 1.8) * 0.55 * cab, rate: 0.95 + 0.35 * cl(v / 40, 0, 1), out, wide: true });
    if (G.air && !D.air && D.env !== 'island') { thud(0.6, out); shot('hit/dent', 0.35, { rate: 0.8, out }); } G.air = !!D.air; return cl(0.35 + 0.5 * G.load + v / 60, 0, 1);
  }
  /** Something is struck. hits: as cityphysics.js gives them; without them, somebody (person) or something, this hard (0..1). */
  function impact(person, k, hits) {
    if (!ctx || !enabled() || hits && !hits.length) return; const L = (hits && hits.length ? hits.slice().sort((a, b) => (b.speed || 0) - (a.speed || 0)) : [{ kind: person ? 'person' : k > 0.3 ? 'car' : 'landed', speed: k * 26 }]).slice(0, 4), done = new Set();
    for (const h of L) for (const [id, vol, delay] of M.struck(h)) { if (done.has(id) || !once(id, 0.22)) continue; done.add(id); shot(id, vol, { delay, pan: rnd(-0.25, 0.25) }); if (vol > 0.55 && !delay) thud(cl(vol, 0.3, 1)); }
    const beast = L.find((h) => HEARD[h.name]); if (beast && once('cry', 1.2)) shot('call/' + HEARD[beast.name], 0.6);
    if (person && once('cry', 0.7)) { const hard = Math.max(k || 0, (L[0].speed || 0) / 26), q = views.island; shot(hard < 0.14 ? 'voice/hey' : 'voice/ow', 0.55, { delay: 0.05, pan: rnd(-0.3, 0.3) }); if (hard > 0.3 && q && q.people > 0.8 && once('crowd', 6)) shot(Math.random() < 0.5 ? 'voice/gasp' : 'voice/scream', 0.3, { delay: rnd(0.35, 0.8), pan: rnd(-0.8, 0.8), tone: 7000 }); }
    if (L.some((h) => h.kind === 'car' || h.kind === 'parked') && Math.random() < 0.4 && once('cross', 5)) shot('city/horn', 0.3, { delay: rnd(0.5, 1.1), pan: rnd(-0.6, 0.6), tone: 6000 });
  }

  /* ---- the streets: what drives by, each heard from where it is */
  function streets(q, v) {
    const near = (q.near || []).filter((c) => c.kind !== 'parked').slice(0, VOICES + 2), t = ctx.currentTime; let used = 0;
    for (const c of near) {
      const go = Math.hypot(c.vx || 0, c.vz || 0), big = c.kind === 'bus' || c.big, near_ = big ? 7 : 5, loud = M.falloff(c.d, near_, 75) * v, was = seen.get(c.key), tone = 15000 / (1 + c.d / 14) * (c.front < 0 ? 0.75 : 1) * (q.under ? 0.7 : 1), rate = M.doppler(c.vr); seen.set(c.key, { go, t });
      if (loud < 0.02 || used >= VOICES) continue; used++;
      if (c.kind === 'tram') { layer('tram' + c.key, 'traffic/tram', { gain: loud * (0.12 + 0.6 * cl(go / 9, 0, 1)), rate: rate * (0.85 + 0.2 * cl(go / 10, 0, 1)), pan: c.pan, tone, out: N.city }); if (c.d < 40 && go > 1 && every('trambell', 9, 24)) shot('city/trambell', 0.5, { pan: c.pan, d: c.d, near: 10, out: N.city }); continue; }
      const roll = cl(go / 13, 0, 1); layer('roll' + c.key, 'traffic/roll', { gain: loud * Math.pow(roll, 0.7) * (big ? 0.9 : 0.75), rate: rate * (big ? 0.8 : 1) * (0.8 + 0.25 * roll), pan: c.pan, tone, out: N.city });
      layer('idle' + c.key, big ? 'traffic/bus' : 'traffic/idle', { gain: loud * (big ? 0.5 : 0.3) * (1 - 0.45 * roll), rate: rate * (0.95 + 0.5 * roll) * (1 + (c.key % 7 - 3) * 0.025), pan: c.pan, tone: tone * 0.7, out: N.city });
      if (big && was && was.go > 0.8 && go <= 0.8) shot('city/airbrake', 0.4, { pan: c.pan, d: c.d, near: 8, out: N.city });
      if (c.siren && c.d < 70 && every('siren', 25, 70)) shot('city/siren', 0.5, { pan: c.pan, d: c.d, near: 14, far: 240, out: N.city });
    }
    if (seen.size > 80) for (const [k, s] of seen) if (t - s.t > 5) seen.delete(k);
    const by = near.find((c) => c.d < 16 && c.kind !== 'tram'); if (q.inRoad && by && by.vr < 1 && every('honk', 3, 8)) shot('city/horn', 0.6, { pan: by.pan, d: by.d, near: 8, out: N.city });
    else if (q.traffic > 1.5 && near.length && every('horn', 22, 70)) { const c = near[near.length - 1]; shot('city/horn', 0.5, { pan: c.pan, d: c.d + 12, near: 9, out: N.city }); }
  }
  /** The birds of the town where they are: cooing on the ground, going up all at once, gulls over the water, crows on the wires. */
  function wings(q, v) {
    for (const f of q.birds || []) {
      if (f.kind === 'wild') { const was = seen.get(f.key), up = f.up > 0; seen.set(f.key, { up, t: ctx.currentTime }); if (was && up && !was.up && f.d < 60) shot('call/wings', (f.loud || 0.4) * v, { pan: f.pan, d: f.d, near: 6, rate: f.rate || 1.3 }); if (f.drum && f.d < 70 && every('drum', 3, 9)) shot('call/woodpecker', 0.4 * v, { pan: f.pan, d: f.d, near: 8, far: 90 }); continue; } // the small wild birds (4.7, wildlife.js): their wings as they go up, a woodpecker at its trunk
      const was = seen.get(f.key), up = f.up > 0; seen.set(f.key, { up, t: ctx.currentTime }); if (f.kind === 'pigeon') { if (was && up && !was.up && f.d < 70) shot('call/wings', 0.85 * v, { pan: f.pan, d: f.d, near: 7 }); else if (!up && f.d < 40 && every('coo', 2.2, 6.5)) shot('call/coo', 0.34 * v, { pan: f.pan, d: f.d, near: 6, far: 60 }); }
      else if (f.kind === 'crow') { if (was && up && !was.up && f.d < 45) shot('call/wings', 0.35 * v, { pan: f.pan, d: f.d, near: 6, rate: 0.8 }); if (every('crow', 9, 26)) shot('call/crow', 0.5 * v, { pan: f.pan, d: f.d, near: 14 }); } else if (every('gull', 5, 16)) shot('call/gull', 0.5 * v, { pan: f.pan, d: f.d, near: 28, far: 320 });
    }
    const b = (q.fauna || []).find((k) => HEARD[k.kind]); if (b && every('beast', 5, 15)) shot('call/' + HEARD[b.kind], 0.42 * v, { pan: b.pan, d: b.d, near: 5, far: 40 });
  }

  /* ---- the Studio's own ground: what the scene says each tick */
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
  let last = performance.now(), prev = null, stepIx = null, flashPrev = 0, wn = { stream: 0, lake: 0, wet: 0 }, wnAt = 0, gust = 0.5, gustTo = 0.5, owner = '';
  function studio(now, dt) {
    if (!S.camera) return null; const DV = S.mode === 'drive' && typeof DRIVE !== 'undefined' && DRIVE.spawned ? DRIVE : null, [x, y, z] = DV ? [DV.x, DV.y + 1.5, DV.z] : [S.camera.x, S.camera.y, S.camera.z], inside = inSquare(x, z), gy = inside ? ground(x, z) : (typeof surroundGround === 'function' ? surroundGround(x, z) ?? y : y);
    const speed = prev ? Math.hypot(x - prev[0], y - prev[1], z - prev[2]) / dt : 0; prev = [x, y, z]; if (now - wnAt > 400) { wnAt = now; wn = inside ? waterNear(x, z) : { stream: 0, lake: 0, wet: 0 }; }
    const AS = window.AtmosphereStudio, ap = AS && AS.params ? (() => { try { return AS.params(); } catch (e) { return null; } })() : null, vs = (window.VegApp && VegApp.state && VegApp.state.settings) || {}, trees = (S.trees || 0) > 50;
    const q = { env: 'studio', mode: S.mode, speed: Math.min(speed, 60), alt: Math.max(0, y - gy - 2), hour: S.hour ?? 12, season: vs.season || 'summer', trees, ...wn, wind: vs.wind === false ? 0.05 : cl(ap && ap.cloudSpeed != null ? ap.cloudSpeed / 18 : 0.35, 0.05, 1), cover: ap ? ap.cover : 0, flash: AS && AS.state && AS.state.flash ? AS.state.flash.v || 0 : 0 };
    if (S.mode === 'walk' && S.stride != null && !(S.tour && S.tour.playing)) { // a footstep on each half stride of the walk
      const ix = Math.floor(S.stride * 2 / Math.PI); if (stepIx != null && ix !== stepIx && inside) {
        const L = typeof landAt === 'function' ? landAt(x, z) : null, st = L && L.stand; q.step = M.footSurface({ depth: stillDepth(x, z), chan: chanWet(x, z), road: L ? L.road : 0, hard: L ? L.hard : 0, built: L ? L.built : 0, wet: L ? L.wet : 0, biome: st && st.biome, cls: st && st.cls, ny: typeof normalAt === 'function' ? normalAt(x, z)[1] : 1, trees }); q.stepK = cl(0.75 + (S.speed || 2) / 9, 0.7, 1.5); } stepIx = ix;
    } else stepIx = null;
    if (DV) { const sf = String(DV.surface || ''); q.car = { vehicle: DV.vehicle, speed: DV.vf, top: (DV.top || 50) / 3.6, air: DV.air, cab: DV.cab, surface: /water|ford|wet/i.test(sf) ? 'water' : /gravel/i.test(sf) ? 'gravel' : /track|off|trail|sand|mud|grass|litter|snow|rock/i.test(sf) ? 'grass' : 'hard' }; if ((DV.hit || 0) > 0.5 && !SND.hitHeld) impact(false, cl(DV.hit, 0.3, 1)); SND.hitHeld = (DV.hit || 0) > 0.3; }
    return q;
  }

  function tick() {
    if (!ctx || ctx.state !== 'running') { last = performance.now(); return; }
    const now = performance.now(), dt = cl((now - last) / 1000, 0.001, 0.5), T = ctx.currentTime; last = now; const at = window.IslandFlight?.active ? 'island' : window.OzonePlanetView?.active ? 'planet' : window.OZONE_GAME === 'pigeoncity' ? 'lobby' : 'studio';
    const home = !!window.OzoneShell?.isHome?.(), q = !enabled() || home ? null : at === 'lobby' ? LOBBY : at === 'studio' ? studio(now, dt) : shut && views[at] ? { ...views[at], ...STILL } : views[at], active = !!q && q.mode !== 'orbit' && (q.alt || 0) < 4000, key = active ? at : '';
    if (key !== owner) { reset(); owner = key; } set(N.master.gain, active ? SND.volume : 0, active ? 0.12 : 0.025); if (!active) return;
    const alt = Math.max(0, q.alt || 0), speed = Math.abs(q.speed || 0), surface = q.step || surfaceOf(q), u = cl(q.urban || 0, 0, 1), wild = 1 - 0.85 * u, wind = q.wind ?? 0.35, near = 1 - cl(alt / 90, 0, 1), driving = q.mode === 'drive' && SND.vehicle; if (q.step || at !== 'studio') SND.surface = surface;
    const A = M.ambience({ hour: q.hour ?? 12, season: q.season || 'summer', wind, cover: q.cover || 0, alt, speed: q.mode === 'drive' ? 0 : Math.min(speed, 60), trees: q.trees ?? surface === 'litter', indoors: !!q.indoors, stream: q.stream, lake: q.lake, wet: q.wet ?? (surface === 'mud' ? 1 : 0) }), C = M.cityscape({ urban: u, hour: q.hour, alt, cars: q.traffic, people: q.people, freeway: q.freeway, on: q.onFreeway, park: q.park }); SND.lv = { ...A, city: C };
    // Through the menu the town is heard from another room. Behind an engine, or while somebody speaks, it steps back.
    set(N.shut.frequency, q.paused ? 750 : 20000, 0.12); set(N.mix.gain, q.paused ? 0.75 : 1.5, 0.15); let busy = 0; if (driving) busy = wheel(q.car || { env: q.env, vehicle: q.vehicle, speed, top: q.top || 26, air: q.air, surface, slip: q.slip, throttle: q.throttle, brake: q.brake }, dt); else G.v = G.rpm = G.gear = G.load = G.far = 0;
    const back = (1 - 0.45 * busy) * (q.talking ? 0.6 : 1), on = SND.ambient ? 1 : 0; set(N.amb.gain, on * back, 0.3); set(N.city.gain, on * (1 - 0.3 * busy) * (q.talking ? 0.6 : 1), 0.3); if (N.wet) set(N.wet.gain, q.under ? 0.9 : 0.34 * u * near, 0.3);
    if (on) {
      // gusts: the wind's own slow rise and fall
      if (Math.random() < dt * 0.35) gustTo = Math.random(); gust += (gustTo - gust) * Math.min(1, dt * 0.6); const gk = 0.6 + 0.8 * gust * (0.3 + 0.7 * wind), bed = (id, g, o) => layer(id, id, { gain: g, wide: true, tc: 0.5, ...o }), strong = wind > 0.6 || alt > 45 || (q.mode === 'fly' && speed > 12);
      bed('wind/gale', strong ? A.wind * gk * 0.5 : 0); bed('wind/breeze', strong ? 0 : A.wind * gk * 0.34 * (1 - 0.6 * u)); bed('wind/leaves', A.leaves * gk * 0.42 * (1 - 0.7 * u) + 0.12 * u * (q.park || 0) * wind * near);
      bed('nature/forest', A.birds * wild * 0.42); bed('nature/crickets', Math.max(A.crickets * wild, C.night) * 0.3); bed('nature/frogs', A.frogs * wild * 0.34); bed('nature/stream', A.stream * 0.5); bed('nature/lake', A.lake * 0.42); bed('nature/surf', (q.surf || 0) * near * 0.5); bed('nature/rain', q.rain ? 0.42 * (q.rain === true ? 1 : Math.min(1.3, q.rain)) : 0);
      bed('city/hum', C.hum * 0.36); bed('city/street', C.street * 0.42); bed('city/walla', (q.indoors ? cl(q.indoors.people || 0, 0, 1) * 0.4 : C.walla) * (q.talking ? 0.2 : 0.42), { out: N.city }); bed('city/freeway', C.freeway * (q.onFreeway ? 0.5 : 0.7)); bed('city/birds', C.birds * 0.3);
      bed('place/strange', cl(q.site || 0, 0, 1) * near * 0.4); bed('place/hum', cl(q.works || 0, 0, 1) * near * 0.35);
      streets(q, near); wings(q, near);
      // one voice at a time, out of the bed
      if (A.birds * wild > 0.05 && every('song', 4, 13)) shot(Math.random() < 0.12 ? 'call/woodpecker' : 'call/song', 0.12 + 0.24 * A.birds * wild, { pan: rnd(-0.9, 0.9), tone: rnd(5000, 14000), out: N.amb }); if (A.birds * wild > 0.05 && every('caw', 22, 60)) shot(q.surf || q.lake ? 'call/gull' : 'call/crow', 0.16, { pan: rnd(-0.9, 0.9), tone: 5000, out: N.amb });
      if (A.owl * wild > 0.4 && every('owl', 25, 80)) shot('call/owl', 0.26, { pan: rnd(-0.9, 0.9), tone: 6000, out: N.amb });
      if (u > 0.35 && near > 0.2) { const day = C.hum > 0.4 * u; if (day && every('bell', 100, 260)) shot('city/bell', 0.16, { pan: rnd(-0.8, 0.8), tone: 2600, rate: 1, out: N.amb }); if (every('fardog', 30, 110)) shot('call/dog', 0.12, { pan: rnd(-0.9, 0.9), tone: 2200, out: N.city }); if (every('farsiren', 90, 260)) shot('city/siren', 0.11, { pan: rnd(-0.8, 0.8), tone: 1700, rate: rnd(0.96, 1.02), out: N.city }); if (day && (q.people || 0) > 0.4 && every('bikebell', 28, 90)) shot('city/bikebell', 0.22, { pan: rnd(-0.8, 0.8), tone: 9000, out: N.city }); }
      const fl = q.flash || 0; if (fl > 0.3 && flashPrev <= 0.3) shot('sky/thunder', 0.8, { delay: rnd(1.2, 5), pan: rnd(-0.6, 0.6), out: N.amb }); flashPrev = fl; if (/storm|squall/.test(q.sky || '') && every('thunder', 25, 75)) shot('sky/thunder', rnd(0.3, 0.6), { pan: rnd(-0.6, 0.6), tone: rnd(900, 5000), out: N.amb });
    }
    // On foot: a step for every stride, longer when one runs.
    if (q.step) { if (SND.steps) footstep(q.step, q.stepK); } else if (at !== 'studio' && q.mode === 'walk' && !q.swim && speed > 0.3 && speed < 16 && SND.steps && !q.air) { G.walked = (G.walked || 0) + speed * dt; const stride = q.run ? cl(speed * 0.31, 1, 3) : cl(speed * 0.5, 0.45, 1); if (G.walked >= stride) { G.walked = Math.min(G.walked - stride, stride * 0.5); footstep(surface, q.run ? 1.35 : 1); } } else G.walked = 0.4;
    sweep(); forget();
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
  /** One note of the mallets, at f Hz. */
  function note(f, delay, vol) { if (B && B.has('ui/mallet')) shot('ui/mallet', vol, { rate: f / B.info('ui/mallet').hz, delay }); else tone(f, f, ctx.currentTime + 0.01 + delay, 0.3, vol * 0.4, N.fx); }
  // A find in Botany Blast: a repeat (0), a new species (1), a rare one or the end of the game (2). Three low ones that do not agree (3): something is not right (Pigeon City).
  function chime(kind) { if (!ctx || !enabled()) return; if (kind === 3) { shot('fx/ominous', 0.6, { rate: 1 }); [98, 104, 147].forEach((f, k) => tone(f, f * 0.97, ctx.currentTime + 0.01 + k * 0.35, 3.2, 0.09, N.fx)); return; } (kind === 2 ? [784, 988, 1175, 1568] : kind === 1 ? [880, 1319] : [660]).forEach((f, k) => note(f, k * 0.09, kind === 2 ? 0.42 : 0.36)); }
  /** Single noises of a game's own (Pigeon City's mayhem, fights and pets). */
  const EFFECT = {
    /* the lore radar: q.near 0 .. 1, q.pan −1 .. 1 */ lore: (q) => { const f = 440 * 2 ** (q.near * 1.25); if (B && B.has('ui/mallet')) shot('ui/mallet', 0.16 + 0.16 * q.near, { rate: f / B.info('ui/mallet').hz, pan: q.pan * 0.8 }); },
    swing: () => shot('fight/swing', 0.42), blow: () => { shot('fight/punch', 0.75); thud(0.45); }, boom: () => { shot('fx/boom', 1); thud(1); setTimeout(() => ctx && thud(0.8), 90); }, fall: () => tone(1500, 260, ctx.currentTime + 0.01, 2, 0.07, N.fx),
    portal: () => { shot('fx/portal', 0.7, { rate: 1 }); }, wind: () => shot('wind/gust', 0.8, { rate: 0.9 }), moon: () => [330, 494, 740, 988].forEach((f, k) => note(f, k * 0.16, 0.34)), hooves: () => once('hooves', 2.6) && shot('fx/hooves', 0.7), coo: () => { shot('call/coo', 1, { rate: 0.3 }); thud(0.8); },
    /* the weather and fire (4.7): thunder that comes when the sound has had time to (q: { gain, delay }), a fire's crackle and its roar (k 0–1, how near), what catches, what is put out, who is on the way */
    thunder: (q) => shot('sky/thunder', (q && q.gain) || 0.6, { delay: (q && q.delay) || 0, pan: rnd(-0.6, 0.6), tone: q && q.delay > 6 ? 1400 : 0, out: N.amb }), crackle: (k) => shot('hit/wood', 0.05 + 0.2 * (k || 0.5) * Math.random(), { rate: rnd(1.7, 3.4), pan: rnd(-0.5, 0.5), tone: 7000 }), roar: (k) => { if (once('roar', 2.2)) shot('wind/gust', 0.5 * (k || 0.5), { rate: 0.55, tone: 900 }); },
    whoosh: () => shot('wind/gust', 0.6, { rate: 1.5, tone: 2600 }), sizzle: () => shot('fx/hiss', 0.5, { rate: 0.8 }), brigade: () => { if (once('brigade', 6)) shot('city/siren', 0.5, { tone: 3000 }); }, scream: () => { if (once('scream', 1.5)) shot('voice/scream', 0.4, { pan: rnd(-0.7, 0.7) }); },
    honk: () => shot('call/goose', 0.7), spit: () => shot('fx/spit', 0.6), hiss: () => shot('fx/hiss', 0.6), pet: (kind) => { [523, 659, 880].forEach((f, k) => note(f, k * 0.08, 0.32)); if (HEARD[kind]) shot('call/' + HEARD[kind], 0.5, { delay: 0.3 }); },
  };
  const TROUBLE = { blow: 14, boom: 16 }; // (4.7) a blow landed, or something went up: the music (music.js) takes it up for as many seconds
  function effect(name, kind) { if (TROUBLE[name] && window.OzoneMusic && window.OzoneMusic.tense) window.OzoneMusic.tense(TROUBLE[name]); if (ctx && enabled() && EFFECT[name]) EFFECT[name](kind); }
  /* (4.7) A skateboard (skate.js), made of the noise and the tones here and of no recording. The wheels: a rumble by how fast, lower and
   * coarser off the pavement; along a rail, the hiss of steel. roll(0) stops it, and it stops by itself when it is no longer asked for. */
  let wheels = null;
  function roll(v, kind) {
    if (!ctx || !noiseBuf || !enabled() || shut || !(v > .25)) { if (wheels) wheels.g.gain.setTargetAtTime(0, ctx.currentTime, .05); return; }
    if (!wheels) { const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, N.fx); src.buffer = noiseBuf; src.loop = true; f.type = 'bandpass'; src.connect(f); f.connect(g); src.start(); wheels = { f, g, tick: 0 }; }
    const k = cl(v / 9, 0, 1), grind = kind === 'grind', rough = kind === 'rough', t = ctx.currentTime; wheels.f.Q.value = grind ? 4 : rough ? .5 : .9;
    wheels.f.frequency.setTargetAtTime(grind ? 3400 + 900 * k : (rough ? 240 : 420) + 900 * k, t, .05); wheels.g.gain.setTargetAtTime((grind ? .1 : rough ? .2 : .13) * (.25 + .75 * k), t, .05);
    clearTimeout(wheels.tick); wheels.tick = setTimeout(() => roll(0), 900);
  }
  Object.assign(EFFECT, { // the tail on the ground, the wheels down again, the flick of a foot, steel on steel, and the pavement
    skatepop: (k = 1) => { tone(1300, 240, ctx.currentTime + .004, .07, .2 * k, N.fx, 'square'); thud(.16 * k); }, skateland: (k = 1) => { tone(620, 150, ctx.currentTime + .004, .09, .18 * k, N.fx, 'square'); thud(.3 * k); },
    skateflick: (k = 1) => tone(2100, 900, ctx.currentTime + .004, .05, .09 * k, N.fx, 'triangle'), skategrind: () => tone(2600, 1900, ctx.currentTime + .004, .12, .1, N.fx, 'sawtooth'), skatebail: (k = 1) => { thud(.5 * k); tone(300, 90, ctx.currentTime + .004, .25, .16 * k, N.fx, 'sawtooth'); },
  });
  window.OzoneAudio = { state: SND, /** Where music.js plays into, while there is a sound card. */ bus: () => (ctx && N.music) || null, travel, impact, effect, roll, start: touched, chime, /** Whether it is meant to be heard; heard: whether it is. */ on: () => SND.on && !SND.muted, heard: () => enabled() && !!ctx && ctx.state === 'running' && !!B, mute: (on) => { SND.muted = !!on; try { localStorage.setItem('ozone.audio.muted', SND.muted ? '1' : ''); } catch (e) { /* not kept */ } if (!SND.muted) { if (!SND.on) { SND.on = true; keep(); syncUI(); } touched(); }
    else if (ctx) { set(N.master.gain, 0, .008); reset(); owner = ''; }
    if (SND.muted) session(false);
    window.dispatchEvent(new Event('ozone-audio')); return SND.muted; }, level: () => { if (!ctx) return 0; const d = new Float32Array(2048); N.meter.getFloatTimeDomainData(d); let q = 0; for (const v of d) q += v * v; return Math.sqrt(q / d.length); }, footstep: (s, k) => { if (ctx && SND.steps) footstep(s || SND.surface || 'grass', k || 1); }, pause: (on) => { shut = !!on; }, call: (n) => { if (ctx) shot('call/' + n, 0.5); }, playing: () => [...loops].filter(([, it]) => it.node).map(([k, it]) => [k, it.id]) };
})();
