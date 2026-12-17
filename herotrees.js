/* OZONE — which placed trees Studio draws at the HERO level (veg/trees.js THE HERO LEVEL: single leaves and needle shoots,
 * 40,000–140,000 triangles), and how many. No DOM, no WebGL: app.js (updateLOD) feeds it the placed tree instances it sees and
 * draws the ones it returns with the group's hero model; everything else keeps its ordinary level.
 *
 *   OzoneHero.budget({ preset, lod, lowPower, adaptive, adapt }) → { n, range }
 *       how many trees may be heroes, and within how many metres of the eye. By Studio's quality preset (perf.js):
 *       Battery saver 0, Balanced 4, Quality 6, Ultra 8 (a custom setting by its detail distance); at most 2 on a touch
 *       device or iPad (OzoneQuality.profile().lowPower); halved while the adaptive governor holds the resolution near its floor.
 *   OzoneHero.select(cands, prev, { n, range, margin }) → Set of keys
 *       the nearest `n` candidates ({ key, dist, inView }) that are in view and within `range` m. A tree that was a hero the
 *       last time (`prev`, a Set of keys) keeps it out to `range + margin` and is ranked `margin` m nearer than it is, so trees
 *       at the boundary (of range, or of the count) do not flicker between hero and near.
 *   OzoneHero.eligible(group) → whether a renderer group's placed instances may become heroes at all: TREES placed one by one
 *       (the Scene Designer's placed layer over a forest group, or the plants added by hand to the vegetation engine), never
 *       a community forest, a generated forest layer, a shrub, a fern or a library model.
 * Tested in test/herotrees.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneHero = M; })(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PER_PRESET = { battery: 0, balanced: 4, quality: 6, ultra: 8 };
  const RANGE = 30, MARGIN = 4, CAP_BYTES = 60 * 1024 * 1024;

  function budget(o) {
    o = o || {};
    let n = PER_PRESET[o.preset];
    if (n == null) { const l = +o.lod || 1; n = l >= 1.2 ? 8 : l >= 0.95 ? 6 : l >= 0.75 ? 4 : l > 0.6 ? 2 : 0; }
    if (o.lowPower) n = Math.min(n, 2);
    if (o.adaptive && o.adapt != null && o.adapt <= 0.62) n = Math.floor(n / 2);
    return { n, range: n > 0 ? RANGE : 0 };
  }

  function select(cands, prev, opts) {
    const n = opts && opts.n | 0, range = (opts && opts.range) || 0, margin = opts && opts.margin != null ? opts.margin : MARGIN, out = new Set();
    if (n <= 0 || range <= 0 || !cands || !cands.length) return out;
    const ok = [];
    for (const c of cands) {
      if (!c.inView) continue;
      const was = !!(prev && prev.has(c.key)), lim = range + (was ? margin : 0);
      if (c.dist < lim) ok.push({ key: c.key, s: c.dist - (was ? margin : 0) });
    }
    ok.sort((a, b) => a.s - b.s);
    for (let i = 0; i < ok.length && out.size < n; i++) out.add(ok[i].key);
    return out;
  }

  function eligible(g) {
    if (!g || !(g.placedFrom >= 0) || g.data !== g.placedData || g.placedFrom >= g.n) return false;
    return g.pv ? g.kind === 'tree' : !!(g.veg && g.tree);
  }

  /** The description to build a group's hero model from (veg/engine.js buildPlant). */
  function heroDesc(g) { const d = g.pv ? g.desc : g.veg; return d ? Object.assign({}, d, { detail: 'hero' }) : null; }

  return { PER_PRESET, RANGE, MARGIN, CAP_BYTES, budget, select, eligible, heroDesc };
});
