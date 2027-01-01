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
 *   In the SCENE EDITOR (`scene: true`; body[data-env=scene]: a small site, 100–250 m, arranged by hand and looked at closely)
 *       more trees may be heroes, from further off, under a larger memory cap on a desktop: Balanced 8, Quality 12, Ultra 16,
 *       within 60 m, 160 MB; on a touch device or iPad at most 3, within 40 m, under the ordinary 60 MB. `cap` (bytes of hero
 *       models on the GPU, all groups together) comes back with the budget.
 *   OzoneHero.sceneLod(lim, { scene, lowPower }) → a tree's level-of-detail limits [near, mid, far] in metres, pushed out in the
 *       Scene Editor so that a tree in a site of that size is drawn at its near level (desktop within 90 m, touch 60 m), at its
 *       middle level to four times as far, and at its far level hardly ever; anything else is returned as it came.
 *   OzoneHero.eligible(group) → whether a renderer group's placed instances may become heroes at all: TREES placed one by one
 *       (the Scene Designer's placed layer over a forest group, or the plants added by hand to the vegetation engine), never
 *       a community forest, a generated forest layer, a shrub, a fern or a library model.
 * Tested in test/herotrees.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneHero = M; })(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PER_PRESET = { battery: 0, tablet: 0, balanced: 4, quality: 6, ultra: 8 };
  const RANGE = 30, MARGIN = 4, CAP_BYTES = 60 * 1024 * 1024;
  // The Scene Editor: by preset; range and memory cap on a desktop, and on a touch device or iPad.
  const SCENE_PER_PRESET = { battery: 0, tablet: 0, balanced: 8, quality: 12, ultra: 16 }, SCENE_RANGE = 60, SCENE_CAP = 160 * 1024 * 1024;
  const SCENE_TOUCH = { n: 3, range: 40 }, SCENE_NEAR = 90, SCENE_NEAR_TOUCH = 60;

  function budget(o) {
    o = o || {};
    const scene = !!o.scene, table = scene ? SCENE_PER_PRESET : PER_PRESET;
    let n = table[o.preset];
    if (n == null) { const l = +o.lod || 1; n = l >= 1.2 ? 8 : l >= 0.95 ? 6 : l >= 0.75 ? 4 : l > 0.6 ? 2 : 0; if (scene && n) n += n >> 1; }
    if (o.lowPower) n = Math.min(n, scene ? SCENE_TOUCH.n : 2);
    if (o.adaptive && o.adapt != null && o.adapt <= 0.62) n = Math.floor(n / 2);
    const range = n > 0 ? (scene ? (o.lowPower ? SCENE_TOUCH.range : SCENE_RANGE) : RANGE) : 0;
    return { n, range, cap: scene && !o.lowPower ? SCENE_CAP : CAP_BYTES };
  }

  // Pigeon City sees many distinct street species at once. Reserve space for
  // six different full meshes (190k triangles × 3 vertices × 40 bytes each).
  function flightBudget(game, lowPower) {
    const b = budget({ preset: 'quality', lowPower });
    if (game === 'pigeoncity') {
      b.canopy = true;
      if (!lowPower) b.cap = b.n * 190000 * 3 * 40;
    }
    return b;
  }

  // Coordinates of the foot relative to the eye. Beside the crown only the
  // horizontal separation counts, above or below it the nearest end counts.
  function treeDistance(x, y, z, height) {
    return Math.hypot(x, Math.max(0, y, -y - height), z);
  }

  function sceneLod(lim, o) {
    if (!o || !o.scene || !lim || lim.length !== 3) return lim;
    const near = Math.max(lim[0], o.lowPower ? SCENE_NEAR_TOUCH : SCENE_NEAR), mid = Math.max(lim[1], near * 4);
    return [near, mid, lim[2]];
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

  return { PER_PRESET, RANGE, MARGIN, CAP_BYTES, SCENE_PER_PRESET, SCENE_RANGE, SCENE_CAP, SCENE_TOUCH, SCENE_NEAR, SCENE_NEAR_TOUCH, budget, flightBudget, treeDistance, sceneLod, select, eligible, heroDesc };
});
