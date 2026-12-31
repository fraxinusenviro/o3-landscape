/* OZONE — THE WEATHER (4.7). What the sky does over a city as its time goes by, and what that does to the ground: no DOM, no GL, tested
 * (test/weather.test.js). It is the same weather for the same seed and second, however it is asked for, so nothing is kept of it.
 *
 * SPELLS   Time is cut into spells of SPELL seconds. Each is one of a few stories (SCRIPTS), chosen by the seed: a fair spell, cloud that
 *          builds and passes, showers, a front with a thunderstorm in the middle of it, a morning of fog, and snow where it is cold. Every
 *          story begins and ends under a clear sky, so one runs into the next without a jump. The first spell of a city is always fair.
 * STATE    at(seed, t) → { cover, rain, storm, fog, snow (all 0–1), wind: { speed m/s, dir ° it blows from, x, z: where it blows to },
 *          gust 0–1, kind, label, spell, u }. Wind veers a little and gusts; a storm's is strongest.
 * GROUND   soak(G, w, dt, sun) keeps what lies on the ground: wet (seconds of rain to soak it, minutes of sun and wind to dry it), puddle
 *          (fills once the ground is wet through, and is the last to go), snow (settles while it falls, melts after, faster in rain) and run
 *          (what runs down the gutters). grip(G) is what a tyre still holds of a dry road.
 * RAIN     fall(w, v) → how a drop or a flake moves past one who moves at v: it slants with the wind and with the viewer.
 * LIGHTNING strike(seed, t, storm) → the last stroke { t, dist m, bearing, delay s (the thunder's, at the speed of sound) }; flash(seed, t, storm).
 * ALSO     rainbow(w, sunElevation°, since) · sky(w) (which of the atmosphere's looks, and how much of each) · out(w) (who stays out in it) ·
 *          KINDS, of(kind) (a weather held still, for a test or a debug key), mix(a, b, k). */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneWeather = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453; return x - Math.floor(x); };
  const SPELL = 300, SOUND = 343;
  /** What each kind of weather is: cloud cover, rain, storm (how much lightning), fog, snow, and the wind (m/s). */
  const KINDS = {
    clear: { cover: .08, rain: 0, storm: 0, fog: 0, snow: 0, wind: 2, label: 'Clear' },
    fair: { cover: .38, rain: 0, storm: 0, fog: 0, snow: 0, wind: 3.5, label: 'Fair' },
    cloudy: { cover: .72, rain: 0, storm: 0, fog: 0, snow: 0, wind: 5, label: 'Clouding over' },
    overcast: { cover: 1, rain: 0, storm: 0, fog: .06, snow: 0, wind: 4, label: 'Overcast' },
    drizzle: { cover: .95, rain: .22, storm: 0, fog: .12, snow: 0, wind: 4, label: 'Drizzle' },
    rain: { cover: 1, rain: .62, storm: 0, fog: .1, snow: 0, wind: 6.5, label: 'Rain' },
    storm: { cover: 1, rain: 1, storm: 1, fog: .08, snow: 0, wind: 12, label: 'Thunderstorm' },
    fog: { cover: .3, rain: 0, storm: 0, fog: 1, snow: 0, wind: .8, label: 'Fog' },
    snow: { cover: 1, rain: 0, storm: 0, fog: .18, snow: .8, wind: 3, label: 'Snow' },
  }, FIELDS = ['cover', 'rain', 'storm', 'fog', 'snow', 'wind'];
  /** The stories: [how far through the spell, the weather by then]. Each begins and ends clear. */
  const SCRIPTS = {
    fair: [[0, 'clear'], [.45, 'fair'], [.7, 'fair'], [1, 'clear']],
    cloud: [[0, 'clear'], [.25, 'fair'], [.5, 'cloudy'], [.7, 'overcast'], [.85, 'fair'], [1, 'clear']],
    showers: [[0, 'clear'], [.16, 'cloudy'], [.28, 'drizzle'], [.42, 'rain'], [.55, 'rain'], [.66, 'drizzle'], [.78, 'fair'], [1, 'clear']],
    front: [[0, 'clear'], [.12, 'cloudy'], [.22, 'overcast'], [.3, 'rain'], [.4, 'storm'], [.6, 'storm'], [.7, 'rain'], [.8, 'cloudy'], [.9, 'fair'], [1, 'clear']],
    mist: [[0, 'clear'], [.14, 'fog'], [.55, 'fog'], [.75, 'fair'], [1, 'clear']],
    snow: [[0, 'clear'], [.15, 'overcast'], [.28, 'snow'], [.7, 'snow'], [.84, 'cloudy'], [1, 'clear']],
  };
  /** How likely each story is: [warm, cold]. Fog comes in the morning (hour < 9) more than later. */
  const ODDS = { fair: [3, 2.5], cloud: [2, 2], showers: [2.4, .6], front: [1.8, .3], mist: [.8, .8], snow: [0, 3] };
  /** Whether it is a cold city: one in six, by its seed. */
  const cold = (seed) => hash(seed, 77) < 1 / 6;
  /** Which story spell n of a city tells. o: { cold, hour (at its start) }. */
  function story(seed, n, o = {}) {
    if (n <= 0) return 'fair';
    const c = (o.cold ?? cold(seed)) ? 1 : 0, L = Object.keys(SCRIPTS), w = L.map((k) => ODDS[k][c] * (k === 'mist' && o.hour != null ? (o.hour < 9 ? 3 : .4) : 1));
    if (n === 1) w[L.indexOf('fair')] = 0; // weather comes soon: the second spell is never another fair one
    let x = hash(seed, n, 3) * w.reduce((a, b) => a + b, 0), k = 0; while (k < L.length - 1 && x >= w[k]) x -= w[k++]; return L[k];
  }
  const of = (kind) => { const K = KINDS[kind] || KINDS.clear, o = { kind: K === KINDS[kind] ? kind : 'clear', label: K.label }; for (const f of FIELDS) o[f] = K[f]; return o; };
  /** k of the way from a to b (both as of() gives them); the name is the nearer one's. */
  function mix(a, b, k) { k = clamp(k, 0, 1); const o = { kind: k < .5 ? a.kind : b.kind, label: k < .5 ? a.label : b.label }; for (const f of FIELDS) o[f] = lerp(a[f], b[f], k); return o; }
  /** The wind of a moment: from where (°, veering slowly), how hard (with its gusts), and where it carries things (x east, z south). */
  function windAt(seed, t, base, n = 0) {
    const from = hash(seed, n, 9) * 360 + 30 * Math.sin(t / 97 + hash(seed, 5) * TAU) + 12 * Math.sin(t / 23 + 2);
    // Gusts: slow swells, a quicker flutter, and now and then one that comes all at once and dies away.
    const g = Math.floor(t / 11), u = t / 11 - g, hard = hash(seed, g, 41) < .3 ? Math.exp(-u * 4) * Math.min(1, u * 14) : 0;
    const gust = clamp(.5 + .3 * Math.sin(t / 7.3 + hash(seed, 6) * TAU) + .2 * Math.sin(t / 2.9 + 1) + .7 * hard - .15, 0, 1.4), speed = base * (.55 + .75 * gust), a = from * Math.PI / 180;
    return { speed, dir: ((from % 360) + 360) % 360, x: -Math.sin(a) * speed, z: Math.cos(a) * speed, gust: clamp(gust, 0, 1) };
  }
  /** The weather of a city at t seconds of its time. o: { cold, hour, hold: a kind (or what of() gives) to have instead, k: how much of it }. */
  function at(seed, t, o = {}) {
    t = Math.max(0, t); const n = Math.floor(t / SPELL), u = t / SPELL - n, name = story(seed, n, o), S = SCRIPTS[name];
    let i = 1; while (i < S.length - 1 && S[i][0] < u) i++;
    const a = S[i - 1], b = S[i]; let w = mix(of(a[1]), of(b[1]), ease((u - a[0]) / Math.max(1e-6, b[0] - a[0])));
    // Showers come and go within their spell: the rain of a shower is never even.
    if (w.rain > 0) w.rain *= lerp(clamp(.72 + .4 * Math.sin(t / 13 + hash(seed, n, 1) * TAU) + .2 * Math.sin(t / 4.1), .25, 1.25), 1, ease(w.storm * 2));
    if (o.hold) w = mix(w, typeof o.hold === 'string' ? of(o.hold) : o.hold, o.k ?? 1);
    w.rain = clamp(w.rain, 0, 1); w.story = name; w.spell = n; w.u = u; const W = windAt(seed, t, w.wind, n); w.wind = W; w.gust = W.gust;
    if (!o.hold || (o.k ?? 1) < .5) w.label = w.storm > .4 ? 'Thunderstorm' : w.snow > .15 ? 'Snow' : w.rain > .45 ? 'Rain' : w.rain > .04 ? (name === 'showers' ? 'Showers' : 'Drizzle') : w.fog > .45 ? 'Fog' : w.cover > .85 ? 'Overcast' : w.cover > .55 ? (b[1] === 'clear' || b[1] === 'fair' ? 'Clearing' : 'Clouding over') : w.cover > .25 ? 'Fair' : 'Clear';
    return w;
  }

  /* ---------------------------------------------------------------------------------------------------- the ground */
  const ground = () => ({ wet: 0, puddle: 0, snow: 0, run: 0, since: 1e4 });
  /** A step of what lies on the ground under weather w. sun: 0–1, how much of it there is (the day, less the cloud). → G, changed. */
  function soak(G, w, dt, sun = .5) {
    const rain = w.rain, wind = w.wind && w.wind.speed != null ? w.wind.speed : w.wind || 0, dry = (.35 + 1.1 * sun * (1 - .8 * w.cover) + .06 * wind) * (1 - .7 * w.fog);
    if (rain > .02) { G.wet = Math.min(1, G.wet + dt * rain / 7); G.since = 0; } else { G.since += dt; G.wet = Math.max(Math.min(G.puddle > 0 ? .25 : 0, G.wet), G.wet - dt * dry / 110); }
    if (rain > .02 && G.wet > .7) G.puddle = Math.min(1, G.puddle + dt * rain / 55); else if (rain <= .02) G.puddle = Math.max(0, G.puddle - dt * dry / 200);
    // Snow settles while it falls; it goes slowly by itself and quickly in the rain. Melting snow leaves the ground wet.
    if (w.snow > .02) G.snow = Math.min(1, G.snow + dt * w.snow / 70); else if (G.snow > 0) { const m = dt * (dry / 150 + rain / 12); G.snow = Math.max(0, G.snow - m); G.wet = Math.min(1, G.wet + m * 2); }
    G.run += (clamp(rain * 1.2 * G.wet, 0, 1) - G.run) * Math.min(1, dt / 5);
    return G;
  }
  /** What a tyre holds of a dry road's grip on that ground: a wet road two thirds, standing water less, snow half. */
  const grip = (G) => clamp(1 - .26 * ease(G.wet * 1.4) - .12 * G.puddle - .5 * ease(G.snow * 2.5) * (1 - .3 * G.wet), .42, 1);
  /** How far it takes to stop from v (m/s) at a deceleration a (m/s²) on that ground. */
  const stop = (v, a, G) => v * v / (2 * a * grip(G));

  /* ------------------------------------------------------------------------------------------------ what falls */
  /** How a drop (or a flake) moves past a viewer who moves at v [x, y, z] m/s: { v: [x, y, z] in the world, rel: past the viewer, slant: rad from
   *  straight down as the viewer sees it, speed: m/s past the viewer }. Big drops fall faster than drizzle; snow hardly falls at all. */
  function fall(w, v = [0, 0, 0]) {
    const snow = w.snow > w.rain, down = snow ? 1.4 : 5.5 + 3.5 * clamp(w.rain, 0, 1), k = snow ? 1 : .85, W = w.wind, wv = [W.x * k, -down, W.z * k], rel = [wv[0] - v[0], wv[1] - (v[1] || 0), wv[2] - v[2]];
    return { v: wv, rel, slant: Math.atan2(Math.hypot(rel[0], rel[2]), -rel[1]), speed: Math.hypot(...rel), snow };
  }

  /* -------------------------------------------------------------------------------------------------- lightning */
  /** The last stroke before t in a storm of that strength (0–1), or null: one window of 7 s has at most one. */
  function strike(seed, t, storm = 1) {
    if (storm <= .05) return null;
    for (let n = Math.floor(t / 7), k = 0; k < 2 && n >= 0; k++, n--) {
      if (hash(seed, n, 17) > .55 * storm) continue; const t0 = (n + .1 + .8 * hash(seed, n, 18)) * 7; if (t0 > t) continue;
      const dist = 300 + 5200 * hash(seed, n, 19) ** 1.6; return { t: t0, n, dist, bearing: hash(seed, n, 20) * TAU, delay: dist / SOUND, power: 1 - .5 * dist / 5500 };
    }
    return null;
  }
  /** How bright the sky is lit by it at t: two or three flickers within a third of a second, then nothing. 0–1. */
  function flash(seed, t, storm = 1) {
    const s = strike(seed, t, storm); if (!s) return 0; const a = t - s.t; if (a > .7) return 0;
    const p = (at_, k) => (a >= at_ ? k * Math.exp(-(a - at_) * 16) : 0); return clamp((p(0, 1) + p(.09 + .05 * hash(seed, s.n, 21), .7) + p(.26, hash(seed, s.n, 22) < .5 ? .5 : 0)) * s.power, 0, 1);
  }

  /* ---------------------------------------------------------------------------------------------------- the rest */
  /** A rainbow: rain in the air (or just gone: since, seconds), a low sun, and the sun out. → 0–1; it stands opposite the sun, 42° across. */
  const rainbow = (w, elevation, since = 0) => clamp(Math.max(w.rain > .02 ? 1 - Math.abs(w.rain - .3) * 2 : 0, since < 150 ? 1 - since / 150 : 0), 0, 1) * ease((elevation - 1) / 6) * (1 - ease((elevation - 34) / 8)) * ease((.9 - w.cover) / .4) * (1 - w.fog) * (w.snow > .1 ? 0 : 1);
  /** Which of the atmosphere's looks (atmosphere.js) the sky takes, in order, and how much of each over what was there: [[id, k, params]]. */
  function sky(w) {
    const wind = { cloudSpeed: clamp(w.wind.speed * 1.6, 1, 26), windDir: w.wind.dir }, L = [];
    const grey = ease((w.cover - .3) / .6) * (1 - w.fog * .8); if (grey > .01) L.push([w.cover > .62 ? 'overcast' : 'cumulus', grey, { ...wind, cover: clamp(w.cover, 0, 1), haze: clamp(.25 + .4 * w.rain + .3 * w.snow, 0, .8) }]);
    if (w.storm > .01) L.push(['storm', ease(w.storm), { ...wind, lightning: 0 }]);
    if (w.fog > .12) L.push(['fog', ease((w.fog - .12) / .7), { ...wind, haze: clamp(.45 + .5 * w.fog, 0, .95) }]);
    return L;
  }
  /** Who stays out in it: { people: the share of those on foot who are still about, umbrellas: the share of them under one, hurry: how much faster they walk }. */
  const out = (w) => { const r = Math.max(w.rain, w.snow * .5); return { people: clamp(1 - .7 * ease(r * 1.3) - .2 * w.storm, .12, 1), umbrellas: w.storm > .7 && w.wind.speed > 11 ? .15 : clamp(ease(r * 4) * .7, 0, .7), hurry: 1 + .5 * ease(r * 1.5) }; };
  return { SPELL, SOUND, KINDS, SCRIPTS, FIELDS, at, of, mix, story, cold, windAt, ground, soak, grip, stop, fall, strike, flash, rainbow, sky, out, hash };
});
