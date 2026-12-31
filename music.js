/* OZONE — THE SOUNDTRACK (4.7): music that is made as it is played, so there is no file to fetch and no two cities with the same tune.
 *
 * A piece is a key, a mode and four chords, chosen from a number (the city's); it is written a bar at a time: the chords on an electric
 * piano, a bass, a kit, and now and then a tune over them, each bar its own but always the same for the same city, mood and bar.
 * What is played goes by what one is doing (audio.js tells it, as it is told: travel): on foot by day a slow, swung thing; at night a
 * slower, darker one; at the wheel something quicker; on the wing no kit at all, long chords and bells; with trouble about, a pulse.
 * It changes at the bar line. It is heard through audio.js's own sound card (OzoneAudio.bus), so it is muted, paused and unlocked with the rest.
 *
 *   OzoneMusic.bar(mood, seed, n)  → { bpm, bright, events: [{ t (beats, 0 … 4), d (beats), n (MIDI note), v 0–1, voice }] }   pure, tested
 *   OzoneMusic.MOODS · mood({ mode, hour, indoors, tense }) → which
 *   in a browser: OzoneMusic.feel(q) (from audio.js travel) · seed(n) · tense(seconds) · on() · set(on) · volume(v 0–1) · now() → what is playing
 * Tested in test/music.test.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneMusic = Object.assign(api, api.player(root)); })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const SCALES = { dorian: [0, 2, 3, 5, 7, 9, 10], minor: [0, 2, 3, 5, 7, 8, 10], mixo: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11] };
  /* bpm · scale · progs: four chords, as steps of the scale · swing: how late the off-beats come · kit · bright: where the top is cut (Hz) · tune: how often there is one */
  const MOODS = {
    menu: { bpm: 90, scale: 'dorian', progs: [[0, 3, 4, 3], [0, 5, 3, 4]], swing: .14, kit: 'lofi', bright: 5200, tune: .6 },
    walk: { bpm: 84, scale: 'dorian', progs: [[0, 3, 6, 4], [0, 2, 3, 4], [0, 5, 1, 4]], swing: .18, kit: 'lofi', bright: 4600, tune: .5 },
    night: { bpm: 72, scale: 'minor', progs: [[0, 5, 3, 4], [0, 3, 5, 6]], swing: .14, kit: 'sparse', bright: 3200, tune: .35 },
    drive: { bpm: 112, scale: 'mixo', progs: [[0, 6, 3, 0], [0, 3, 0, 4]], swing: .03, kit: 'funk', bright: 9000, tune: .5 },
    fly: { bpm: 66, scale: 'lydian', progs: [[0, 4, 1, 5], [0, 2, 4, 1]], swing: 0, kit: 'none', bright: 7000, tune: 1 },
    tense: { bpm: 138, scale: 'minor', progs: [[0, 0, 5, 6], [0, 3, 0, 4]], swing: 0, kit: 'four', bright: 6000, tune: .25 },
  }, NAMES = Object.keys(MOODS);
  /** Which of them, for what is being done. */
  const mood = (q = {}) => (q.tense ? 'tense' : q.mode === 'fly' ? 'fly' : q.mode === 'drive' ? 'drive' : q.indoors || (q.hour != null && (q.hour < 5.5 || q.hour > 19.5)) ? 'night' : q.mode ? 'walk' : 'menu');

  function bar(name, seed, n) {
    const m = MOODS[name] || MOODS.walk, k = NAMES.indexOf(name) + 1, S0 = rng((seed | 0) * 31 + k * 7919), key = 45 + Math.floor(S0() * 8), prog = m.progs[Math.floor(S0() * m.progs.length)], habit = S0();
    const R = rng(((seed | 0) * 2654435761 + k * 97 + n * 40503) >>> 0), sc = SCALES[m.scale], part = Math.floor(n / 8) % 2, deg = (part && n % 8 >= 4 ? prog[(n + 2) % 4] : prog[n % 4]), next = prog[(n + 1) % 4];
    const note = (d, oct = 0) => key + sc[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct), ev = [], put = (t, d, nn, v, voice) => { if (t < 4 && t >= 0) ev.push({ t: Math.round(t * 1000) / 1000, d, n: nn, v: Math.min(1, v), voice }); };
    const late = (t) => (Math.abs((t * 2) % 2 - 1) < .01 ? t + m.swing * .5 : t), chord = [0, 2, 4, 6].map((i) => note(deg + i, 1)), last = n % 8 === 7;
    // the chords
    const strum = (t, d, v, voice = 'keys') => chord.forEach((c, i) => put(late(t) + i * .018, d, c, v * (i ? .85 : 1), voice));
    if (m.kit === 'lofi') { strum(0, 1.6, .5); if (R() < .7) strum(1.5, .9, .36); if (R() < .6) strum(habit < .5 ? 2.5 : 3, 1, .42); }
    else if (m.kit === 'sparse') { strum(0, 3.2, .42); if (R() < .4) strum(2.5, 1.2, .28); }
    else if (m.kit === 'funk') for (const t of [0, .75, 1.5, 2.5, 3.25]) { if (t && R() < .3) continue; strum(t, .22, t ? .4 : .5); }
    else if (m.kit === 'none') { strum(0, 4, .3); chord.forEach((c) => put(0, 4, c - 12, .3, 'pad')); }
    else for (let i = 0; i < 8; i++) { put(i * .5, .3, note(deg, 0), i % 2 ? .32 : .46, 'keys'); put(i * .5, .3, note(deg + 4, 0), .3, 'keys'); }
    if (name === 'night') chord.forEach((c) => put(0, 4, c - 12, .22, 'pad'));
    // the bass
    const low = note(deg, -1), fifth = note(deg + 4, -1), lead = note(next, -1) - (R() < .5 ? 1 : 2);
    if (m.kit === 'lofi') { put(0, 1.4, low, .8, 'bass'); put(late(2.5), .5, R() < .5 ? fifth : low + 12, .6, 'bass'); if (R() < .7) put(late(3.5), .45, lead, .55, 'bass'); }
    else if (m.kit === 'sparse') { put(0, 2.2, low, .75, 'bass'); if (R() < .6) put(late(2.5), 1.2, fifth, .5, 'bass'); }
    else if (m.kit === 'funk') for (const [t, o] of [[0, 0], [.75, 0], [1.5, 12], [2, 0], [2.75, 7], [3.5, 12]]) { if (t && R() < .22) continue; put(t, .28, low + o, t ? .62 : .85, 'bass'); }
    else if (m.kit === 'none') put(0, 4, low, .5, 'bass');
    else for (let i = 0; i < 8; i++) put(i * .5, .4, i === 7 && R() < .5 ? lead : low, i % 2 ? .6 : .8, 'bass');
    // the kit
    const hit = (t, v, voice) => put(late(t), .1, 0, v, voice);
    if (m.kit === 'lofi') { hit(0, .9, 'kick'); hit(2.5, .75, 'kick'); if (R() < .3) hit(3.75, .5, 'kick'); hit(1, .7, 'snare'); hit(3, .75, 'snare'); for (let i = 0; i < 8; i++) hit(i * .5, i % 2 ? .22 : .34, 'hat'); }
    else if (m.kit === 'sparse') { hit(0, .7, 'kick'); hit(2, .45, 'snare'); for (let i = 0; i < 4; i++) hit(i + .5, .2, 'hat'); }
    else if (m.kit === 'funk') { for (const t of [0, .75, 2, 2.5]) hit(t, t ? .7 : .95, 'kick'); hit(1, .8, 'snare'); hit(3, .85, 'snare'); for (const t of [1.75, 3.75]) if (R() < .6) hit(t, .25, 'snare'); for (let i = 0; i < 16; i++) { if (i === 14) hit(3.5, .35, 'open'); else hit(i * .25, i % 4 === 0 ? .36 : i % 2 ? .14 : .26, 'hat'); } }
    else if (m.kit === 'four') { for (let i = 0; i < 4; i++) { hit(i, .9, 'kick'); hit(i + .5, .3, 'hat'); } hit(1, .7, 'snare'); hit(3, .75, 'snare'); }
    if (last && m.kit !== 'none') for (const t of [3, 3.25, 3.5, 3.75]) put(t, .1, 0, .4 + (t - 3) * .5, 'snare');
    // the tune: in the second half of each eight (always, on the wing), a walk about the chord's notes
    if (m.kit === 'none') { const up = habit < .5; for (let i = 0; i < 4; i++) if (R() < .8) put(i + (R() < .25 ? .5 : 0), 1.6, chord[up ? i : 3 - i] + 12, .34, 'bell'); }
    else if (m.kit === 'funk') { if (n % 4 >= 2 && habit < m.tune + .3) for (let i = 0; i < 16; i++) if (R() < .62) put(i * .25, .2, chord[(i * 3 + (n % 3)) % 4] + 12, .26 + .1 * (i % 4 === 0), 'pluck'); }
    else if (n % 8 >= 4 && R() < m.tune + .25) { let d = deg + 7 + 2 * Math.floor(R() * 3), t = R() < .5 ? 0 : .5; while (t < 3.75) { const len = R() < .3 ? 1.5 : R() < .6 ? 1 : .5; if (R() > .3) put(late(t), len * .9, note(d, 1), .42, 'lead'); t += len; d += [-2, -1, -1, 1, 1, 2][Math.floor(R() * 6)]; if (d > deg + 13) d -= 3; if (d < deg + 5) d += 3; } }
    return { bpm: m.bpm, bright: m.bright, key, chord: deg, events: ev.sort((a, b) => a.t - b.t) };
  }

  /* ------------------------------------------------------------------------------------------ played (a browser) */
  function player(win) {
    if (!win || !win.document) return {};
    const store = (() => { try { return JSON.parse(win.localStorage.getItem('ozone.music') || '{}'); } catch (e) { return {}; } })(), S = { on: store.on !== false, vol: store.vol == null ? .7 : store.vol, seed: 1, want: 'menu', mood: '', n: 0, at: 0, tense: 0, ctx: null, out: null, tone: null, echo: null, noise: null };
    const keep = () => { try { win.localStorage.setItem('ozone.music', JSON.stringify({ on: S.on, vol: S.vol })); } catch (e) { /* not kept */ } win.dispatchEvent(new Event('ozone-music')); };
    const f = (m) => 440 * 2 ** ((m - 69) / 12);
    /** The sound card audio.js has now (it can be given up and another had), and what hangs on it for the music. */
    function card() {
      const A = win.OzoneAudio, ctx = A && A.state.ctx, bus = A && A.bus && A.bus(); if (!ctx || !bus) return null;
      if (S.ctx !== ctx) { S.ctx = ctx; S.out = ctx.createGain(); S.out.gain.value = 0; S.tone = ctx.createBiquadFilter(); S.tone.type = 'lowpass'; S.tone.frequency.value = 5000; S.tone.Q.value = .4; S.tone.connect(S.out); S.out.connect(bus);
        S.echo = ctx.createDelay(1); S.echo.delayTime.value = .36; const back = ctx.createGain(); back.gain.value = .32; const dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 2200; S.echo.connect(dull); dull.connect(back); back.connect(S.echo); dull.connect(S.tone);
        const len = ctx.sampleRate; S.noise = ctx.createBuffer(1, len, ctx.sampleRate); const d = S.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; S.at = 0; S.mood = ''; }
      return ctx;
    }
    const env = (ctx, t, a, peak, d, to) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, d / 3.2); g.connect(to); return g; };
    const osc = (ctx, type, hz, t, end, to, cents = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(hz, t); if (cents) o.detune.value = cents; o.connect(to); o.start(t); o.stop(end); return o; };
    const hiss = (ctx, t, len, to) => { const b = ctx.createBufferSource(); b.buffer = S.noise; b.connect(to); b.start(t, Math.random() * .7, len + .05); return b; };
    const pass = (ctx, type, hz, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = hz; b.Q.value = q; b.connect(to); return b; };
    function play(ctx, e, t, beat) {
      const d = e.d * beat, v = e.v, hz = f(e.n), T = S.tone;
      switch (e.voice) {
        case 'keys': { const g = env(ctx, t, .008, v * .16, Math.max(.35, d * 1.25), pass(ctx, 'lowpass', 1500 + 1400 * v, .5, T)), end = t + d * 1.6 + .6; osc(ctx, 'triangle', hz, t, end, g); osc(ctx, 'sine', hz * 2, t, end, g, 6); const bite = env(ctx, t, .003, v * .03, .09, g); osc(ctx, 'sine', hz * 4, t, t + .3, bite); break; }
        case 'pad': { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .07, t + d * .3); g.gain.setTargetAtTime(0, t + d * .85, d * .2); g.connect(pass(ctx, 'lowpass', 900, .4, T)); const end = t + d * 1.8; osc(ctx, 'sawtooth', hz, t, end, g, -7); osc(ctx, 'sawtooth', hz, t, end, g, 8); break; }
        case 'bass': { const lp = pass(ctx, 'lowpass', 520, 1.2, T); lp.frequency.setValueAtTime(900, t); lp.frequency.setTargetAtTime(260, t, .12); const g = env(ctx, t, .01, v * .3, Math.max(.25, d), lp), end = t + d + .5; osc(ctx, 'sawtooth', hz, t, end, g); const sub = env(ctx, t, .01, v * .34, Math.max(.25, d), T); osc(ctx, 'sine', hz, t, end, sub); break; }
        case 'lead': { const g = env(ctx, t, .02, v * .13, Math.max(.3, d * 1.1), pass(ctx, 'lowpass', 2100, 1, T)), end = t + d + .7, o = osc(ctx, 'square', hz, t, end, g), wob = ctx.createOscillator(), depth = ctx.createGain(); wob.frequency.value = 5.2; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(hz * .008, t + .3); wob.connect(depth); depth.connect(o.frequency); wob.start(t); wob.stop(end); g.connect(S.echo); break; }
        case 'bell': { const g = env(ctx, t, .004, v * .12, 1.6, T), end = t + 3; osc(ctx, 'sine', hz, t, end, g); const h = env(ctx, t, .004, v * .04, .5, g); osc(ctx, 'sine', hz * 3.01, t, t + 1.2, h); g.connect(S.echo); break; }
        case 'pluck': { const lp = pass(ctx, 'lowpass', 3200, 2, T); lp.frequency.setValueAtTime(4200, t); lp.frequency.setTargetAtTime(700, t, .06); const g = env(ctx, t, .004, v * .13, .16, lp); osc(ctx, 'sawtooth', hz, t, t + .5, g); g.connect(S.echo); break; }
        case 'kick': { const g = env(ctx, t, .002, v * .7, .22, T), o = osc(ctx, 'sine', 150, t, t + .5, g); o.frequency.exponentialRampToValueAtTime(44, t + .11); break; }
        case 'snare': { hiss(ctx, t, .25, pass(ctx, 'bandpass', 1900, .8, env(ctx, t, .002, v * .34, .14, T))); osc(ctx, 'triangle', 190, t, t + .2, env(ctx, t, .002, v * .16, .07, T)); break; }
        case 'hat': case 'open': { const long = e.voice === 'open'; hiss(ctx, t, long ? .35 : .08, pass(ctx, 'highpass', 7200, .7, env(ctx, t, .002, v * .2, long ? .2 : .035, T))); break; }
      }
    }
    /** A bar at a time, a little before it is due. */
    function tick() {
      const A = win.OzoneAudio, ctx = card(); if (!ctx) return; const heard = S.on && A.on() && ctx.state === 'running' && !win.document.hidden, now = ctx.currentTime;
      S.out.gain.setTargetAtTime(heard ? .62 * S.vol : 0, now, heard ? .6 : .08); if (!heard) { S.at = 0; return; }
      if (S.tense && win.performance.now() > S.tense) S.tense = 0;
      if (!S.at || S.at < now - .4) S.at = now + .12;
      while (S.at < now + .45) {
        const want = S.tense ? 'tense' : S.want; if (want !== S.mood) { S.mood = want; S.n = 0; win.dispatchEvent(new Event('ozone-music')); }
        const B = bar(S.mood, S.seed, S.n++), beat = 60 / B.bpm; S.tone.frequency.setTargetAtTime(B.bright, S.at, .8); S.echo.delayTime.setTargetAtTime(beat * .75, S.at, .05);
        for (const e of B.events) play(ctx, e, S.at + e.t * beat, beat); S.at += 4 * beat;
      }
    }
    win.setInterval(tick, 110);
    return {
      /** From audio.js, as often as it is told where one is. */
      feel(q) { if (q && q.env !== 'planet') S.want = mood(q); },
      seed(n) { S.seed = (n | 0) || 1; }, tense(seconds = 20) { S.tense = seconds > 0 ? win.performance.now() + seconds * 1000 : 0; },
      on: () => S.on, set(on) { S.on = !!on; keep(); if (S.on && win.OzoneAudio) win.OzoneAudio.start(); return S.on; }, volume(v) { if (v != null) { S.vol = Math.min(1, Math.max(0, +v)); keep(); } return S.vol; },
      now: () => ({ mood: S.mood, bar: S.n, playing: !!S.at }), state: S,
    };
  }
  return { MOODS, SCALES, bar, mood, player };
});
