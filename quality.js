/* OZONE — one adaptive-quality policy for every renderer (OzoneQuality). No DOM, no WebGL: a governor is a plain object
 * fed frame times; what it returns is a resolution scale (and, optionally, a feature tier). Studio (perf.js), Island Travel
 * (islandflight.js) and Planet (planetview.js) each multiply their own pixel ratio by it, so each environment's own setting
 * (Studio's Resolution, Island Travel's Detail and its width cap, the planet's 1.75 cap) stays the ceiling.
 *
 * THE POLICY (it is perf.js's, made reusable):
 *   measure     an exponential average of the frame interval; one long frame (a tile being built, a collection) counts for
 *               at most two average frames, so a hitch does not lower the resolution
 *   lower       when the rate is under 90 % of the target: by `down` (7 %), or by `downHard` (15 %) when under 70 %
 *   raise       when the rate is at the target and nothing has changed for `raiseHold` (3 s): by `up` (5 %)
 *   hysteresis  no change within `hold` (1.5 s) of the last, nor on fewer than 8 frames since it (a change makes the render
 *               targets again); a raise that takes the rate under the target is undone, and the scale it failed at is a
 *               ceiling for `ceilingMs` (20 s), so the picture does not pump between two sizes
 *   floor       never under `min` (0.5 of the environment's own resolution)
 *   tiers       optional: with the scale on the floor and the rate still short, `tier` rises (0 is everything on); with the
 *               scale back at the top and the rate held, it falls. What a tier switches off is the renderer's to say
 *   low power   profile(): a touch device, or iPad / iPhone Safari (which reports itself a Mac), aims at 30 frames a second
 *               with a floor of 0.55; a desktop at 50 with a floor of 0.5. Where Studio's Performance panel (PERF.cfg) is
 *               there, its "Adaptive" switch and its target rate govern all three.
 *
 *   OzoneQuality.governor(opts)        → { scale, tier, ema, fps, sample(ms, now) → scale, force(scale), reset(), state() }
 *   OzoneQuality.scaleFor(env, ms, now) → the scale for an environment's next frame (its governor is made on first use)
 *   OzoneQuality.state(env)            → { scale, tier, fps, target, min } or null (the benchmark's report carries it)
 * Pure; tested in test/quality.test.js. */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneQuality = M; })(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const DEF = { target: 50, min: 0.5, max: 1, down: 0.07, downHard: 0.15, up: 0.05, hold: 1500, raiseHold: 3000, probeMs: 3500, ceilingMs: 20000, alpha: 0.1, minFrames: 8, tiers: 0, tierHold: 4000 };
  const r2 = (v) => Math.round(v * 100) / 100;

  function governor(opts) {
    const G = Object.assign({}, DEF, opts || {});
    G.scale = G.max; G.tier = 0; G.ema = 0; G.fps = 0; G.frames = 0; G.lastChange = -1e9; G.lastTier = -1e9; G.ceiling = G.max; G.ceilingUntil = 0; G.probe = null; G.changes = 0;
    function set(v, now) { G.scale = r2(v); G.lastChange = now; G.frames = 0; G.ema = 0; G.changes++; }
    /** A frame took `ms` (the interval since the one before); `now` is any millisecond clock. Returns the scale to draw the next at. */
    G.sample = function (ms, now) {
      if (!(ms > 0)) return G.scale; if (ms > 5000) return G.scale; /* the page was away */
      G.ema = G.ema ? G.ema + (Math.min(ms, G.ema * 2) - G.ema) * G.alpha : ms; G.frames++; G.fps = 1000 / G.ema;
      if (now - G.lastChange < G.hold || G.frames < G.minFrames) return G.scale;
      const fps = G.fps, t = G.target * 0.97;
      if (G.probe && now - G.probe.t < G.probeMs && fps < t * 0.93) { G.ceiling = G.probe.from; G.ceilingUntil = now + G.ceilingMs; const from = G.probe.from; G.probe = null; set(from, now); return G.scale; }
      if (fps < t * 0.9) {
        if (G.scale > G.min + 1e-6) { G.probe = null; set(Math.max(G.min, G.scale - (fps < t * 0.7 ? G.downHard : G.down)), now); }
        else if (G.tier < G.tiers && now - G.lastTier > G.tierHold) { G.tier++; G.lastTier = now; G.frames = 0; G.ema = 0; G.changes++; }
      } else if (fps >= t) {
        if (G.scale < G.max - 1e-6) { if (now - G.lastChange > G.raiseHold) { const lim = now < G.ceilingUntil ? G.ceiling - 0.01 : G.max, to = Math.min(lim, G.scale + G.up); if (to > G.scale + 0.005) { G.probe = { t: now, from: G.scale }; set(to, now); } } }
        else if (G.tier > 0 && now - G.lastTier > G.tierHold * 2 && now - G.lastChange > G.raiseHold) { G.tier--; G.lastTier = now; G.frames = 0; G.ema = 0; G.changes++; }
      }
      return G.scale;
    };
    /** Put the scale somewhere by hand (a preset was chosen): what was learnt about ceilings is forgotten. */
    G.force = function (v) { G.scale = r2(Math.max(G.min, Math.min(G.max, v))); G.frames = 0; G.ema = 0; G.probe = null; G.ceilingUntil = 0; G.lastChange = -1e9; };
    G.reset = function () { G.force(G.max); G.tier = 0; G.lastTier = -1e9; };
    G.state = function () { return { scale: G.scale, tier: G.tier, fps: Math.round(G.fps * 10) / 10, target: G.target, min: G.min }; };
    return G;
  }

  /** What kind of device this is, and the targets that suit it. `env` is a navigator-like object (the page's by default). */
  function profile(nav, coarse) {
    nav = nav || root.navigator || {}; const ua = String(nav.userAgent || ''), touch = (nav.maxTouchPoints || 0) > 1;
    const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && touch); // iPad Safari asks for desktop pages as a Mac
    if (coarse == null) { try { coarse = !!(root.matchMedia && root.matchMedia('(pointer:coarse)').matches); } catch (e) { coarse = false; } }
    const lowPower = ios || !!coarse;
    return { ios, coarse: !!coarse, lowPower, target: lowPower ? 30 : 50, min: lowPower ? 0.55 : 0.5 };
  }

  const govs = {}; let prof = null;
  /** The scale for an environment's next frame. Follows Studio's Performance panel where there is one: with "Adaptive"
   *  off the scale is 1 (the environment's own resolution), and its target rate (under its frame cap) is the target. */
  function scaleFor(env, ms, now) {
    let g = govs[env]; if (!g) { prof = prof || profile(); g = govs[env] = governor({ target: prof.target, min: prof.min }); g.auto = true; }
    const P = root.PERF, c = P && P.cfg;
    if (c) { if (!c.adaptive) { if (g.scale !== g.max) g.reset(); return g.max; } g.target = Math.min(c.target || g.target, c.cap > 0 ? c.cap : Infinity); }
    if (root.document && root.document.hidden) return g.scale;
    return g.sample(ms, now);
  }
  /** Register a governor made elsewhere under an environment's name (perf.js does, for Studio), so state() can report it. */
  function adopt(env, g) { govs[env] = g; return g; }
  function state(env) { return govs[env] ? govs[env].state() : null; }
  return { DEF, governor, profile, scaleFor, adopt, state, governors: govs };
});
