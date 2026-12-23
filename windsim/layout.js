/* OZONE Wind Farm Simulator — the LAYOUT: where turbines may stand, and where they should (WindLayout).
 *
 *   buildable()   the land a turbine may stand on: inside the site by a blade's length, on ground no steeper than the
 *                 limit, and clear of every hard constraint by its buffer (a watercourse by 30 m, a dwelling by its
 *                 setback, the public road by 1.1 × the tip height). Beside it, an AVOIDANCE score, 0 to 1, for land that
 *                 is allowed but nearer a constraint than the distance one would rather keep, or inside a soft one.
 *   optimise()    as many machines as the capacity asked for needs, placed for energy: the best ground first, each new
 *                 one kept out of an ellipse around the others (so many rotor diameters along the prevailing wind, fewer
 *                 across it), then moved about, one at a time, keeping any move that raises the layout's net energy
 *                 (wakes included) less its avoidance penalty, and never one that breaks a constraint, the spacing or
 *                 the noise limit at a dwelling.
 *   audit()       a layout checked against the same rules, turbine by turbine: for machines moved by hand.
 *
 * Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = node ? factory(require('./site.js'), require('./wind.js')) : factory(root.WindSite, root.WindModel);
  if (node) module.exports = m; else root.WindLayout = m;
})(typeof self !== 'undefined' ? self : this, function (Site, Wind) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DEFAULTS = { targetMW: 50, maxSlopePct: 14, spacingAlong: 6, spacingAcross: 3.5, avoidWeight: 0.2, noiseLimit: 40, iterations: 0, seed: 1, wakeK: 0.075, losses: 0.08 };

  /** How far a layer's buffer reaches for this machine: the public road's is at least 1.1 × the tip height. */
  const bufferOf = (L, t) => (L.cat === 'road' ? Math.max(L.buffer || 0, 1.1 * t.tip) : L.buffer || 0);

  /**
   * → { ok (Uint8Array, 1 buildable), avoid (Float32Array 0…1), why (Uint8Array: 0 buildable, 1 site edge, 2 too steep,
   *     3 + i the i-th prepared layer), reasons: [{ name, cells, ha }], areaHa, prep }
   */
  function buildable(dem, cfg, t, prep) {
    cfg = { ...DEFAULTS, ...(cfg || {}) }; prep = prep || Site.prepare(dem);
    const n = dem.n, ok = new Uint8Array(n * n), avoid = new Float32Array(n * n), why = new Uint8Array(n * n), margin = t.d / 2 + 20, counts = new Float64Array(3 + prep.length), ha = dem.cell * dem.cell / 1e4;
    for (let k = 0; k < n * n; k++) {
      const x = Site.xOf(dem, k), z = Site.zOf(dem, k); let w = 0;
      if (!Site.inside(dem, x, z, margin)) w = 1; else if (dem.slope[k] > cfg.maxSlopePct) w = 2;
      let a = 0;
      for (let q = 0; q < prep.length; q++) { const L = prep[q].layer, d = prep[q].dist[k], buf = bufferOf(L, t);
        if (L.kind === 'hard') { if (!w && d <= buf) w = 3 + q; const pf = Math.max(L.prefer || 0, buf); if (pf > buf) a = Math.max(a, clamp(1 - (d - buf) / (pf - buf), 0, 1)); }
        else a = Math.max(a, d <= 0 ? 1 : clamp(1 - d / Math.max(1, L.prefer || 1), 0, 1) * 0.6); }
      why[k] = w; ok[k] = w ? 0 : 1; avoid[k] = a; counts[w]++;
    }
    const names = ['Buildable', 'Within a blade of the site edge', 'Steeper than ' + cfg.maxSlopePct + ' %'].concat(prep.map((p) => p.layer.name + (bufferOf(p.layer, t) ? ' + ' + Math.round(bufferOf(p.layer, t)) + ' m' : '')));
    return { ok, avoid, why, prep, areaHa: counts[0] * ha, reasons: names.map((name, i) => ({ name, cells: counts[i], ha: counts[i] * ha })) };
  }

  /** Sound at a point from a layout by spreading and air absorption alone (no ground, no screening): never less than the full model gives. */
  function quickNoise(dem, P, t, x, z) { let e = 0; const zr = Site.height(dem, x, z) + 4;
    for (const p of P) { const d = Math.hypot(p.x - x, p.z - z, (p.y == null ? Site.height(dem, p.x, p.z) : p.y) + t.hub - zr); e += Math.pow(10, (t.lw - 20 * Math.log10(Math.max(1, d)) - 11 - 0.0019 * d) / 10); }
    return e > 0 ? 10 * Math.log10(e) : -99; }

  const ellipseOK = (a, dx, dz, la, lc) => { const al = dx * a[0] + dz * a[1], cr = -dx * a[1] + dz * a[0]; return (al * al) / (la * la) + (cr * cr) / (lc * lc) >= 1; };

  /**
   * ctx: { dem, rose, sp (speed-ups), turbine, cfg, build (buildable()), resource (Wind.resource()), fixed: [{x,z}] kept
   *        where they are, progress(fraction, text) }
   * → { turbines: [{ id, x, z }], wanted, placed, capacityMW, shortfallMW, energy, start (the energy before refinement),
   *     moves, tries }
   */
  function optimise(ctx) {
    const { dem, rose, sp, turbine: t } = ctx, cfg = { ...DEFAULTS, ...(ctx.cfg || {}) }, B = ctx.build || buildable(dem, cfg, t), res = ctx.resource || Wind.resource(dem, rose, sp, t);
    const rnd = Site.rng((cfg.seed | 0) * 7919 + 17), a = Wind.along(rose.prevailing), la = cfg.spacingAlong * t.d, lc = cfg.spacingAcross * t.d, wanted = Math.max(1, Math.ceil(cfg.targetMW / t.mw - 1e-9));
    const recs = (dem.receptors || []), limit = cfg.noiseLimit, say = ctx.progress || (() => {});
    const quiet = (P) => !limit || recs.every((r) => quickNoise(dem, P, t, r.x, r.z) <= limit);
    const clear = (P, x, z, skip) => { for (let i = 0; i < P.length; i++) if (i !== skip && !ellipseOK(a, x - P[i].x, z - P[i].z, la, lc)) return false; return true; };

    // candidates: buildable nodes, thinned to a few thousand, best first
    const n = dem.n, stride = Math.max(1, Math.round(Math.sqrt(B.ok.reduce((s, v) => s + v, 0) / 5000))), cand = [];
    for (let j = 0; j < n; j += stride) for (let i = 0; i < n; i += stride) { const k = i + n * j; if (!B.ok[k]) continue; const x = Site.xOf(dem, k), z = Site.zOf(dem, k); cand.push({ x, z, s: Site.sample(res.grid, res.cf, x, z) * (1 - cfg.avoidWeight * B.avoid[k]) }); }
    cand.sort((p, q) => q.s - p.s);

    const P = (ctx.fixed || []).map((p) => ({ x: p.x, z: p.z, fixed: true }));
    for (const c of cand) { if (P.length >= wanted) break; if (!clear(P, c.x, c.z, -1)) continue; P.push({ x: c.x, z: c.z }); if (!quiet(P)) P.pop(); }

    const fast = { k: cfg.wakeK, sub: 2, du: 2, losses: cfg.losses }, full = { k: cfg.wakeK, sub: 5, du: 1, losses: cfg.losses };
    const avoidOf = (Q) => { let s = 0; for (const p of Q) s += B.avoid[Site.cellOf(dem, p.x, p.z)]; return Q.length ? s / Q.length : 0; };
    const score = (Q) => Wind.energy(dem, Q, t, rose, sp, fast).netMWh * (1 - cfg.avoidWeight * avoidOf(Q));
    const start = P.length ? Wind.energy(dem, P, t, rose, sp, full) : null;
    let J = P.length ? score(P) : 0, moves = 0; const tries = cfg.iterations > 0 ? cfg.iterations : Math.min(6000, 220 * P.length), top = Math.max(10, Math.floor(cand.length * 0.35));
    for (let it = 0; it < tries && P.length; it++) {
      const i = Math.floor(rnd() * P.length); if (P[i].fixed) continue; const old = P[i]; let x, z;
      if (rnd() < 0.7) { const rad = t.d * (4 * (1 - it / tries) + 0.4), ang = rnd() * 6.283, rr = rad * Math.sqrt(rnd()); x = old.x + Math.cos(ang) * rr; z = old.z + Math.sin(ang) * rr; }
      else { const c = cand[Math.floor(rnd() * top)]; x = c.x; z = c.z; }
      if (!Site.inside(dem, x, z, 0) || !B.ok[Site.cellOf(dem, x, z)] || !clear(P, x, z, i)) continue;
      P[i] = { x, z }; if (!quiet(P)) { P[i] = old; continue; }
      const j2 = score(P); if (j2 > J * 1.00001) { J = j2; moves++; } else P[i] = old;
      if (it % 200 === 0) say(it / tries, 'Refining the layout…');
    }
    const turbines = P.map((p, i) => ({ id: 'T' + (i + 1), x: p.x, z: p.z }));
    return { turbines, wanted, placed: P.length, capacityMW: P.length * t.mw, shortfallMW: Math.max(0, cfg.targetMW - P.length * t.mw), energy: P.length ? Wind.energy(dem, P, t, rose, sp, full) : null, start, moves, tries };
  }

  /** A layout against the rules. → [{ id, ok, issues: [text], avoid }] */
  function audit(ctx, P) {
    const { dem, rose, turbine: t } = ctx, cfg = { ...DEFAULTS, ...(ctx.cfg || {}) }, B = ctx.build, a = Wind.along(rose.prevailing), la = cfg.spacingAlong * t.d, lc = cfg.spacingAcross * t.d;
    return P.map((p, i) => { const k = Site.cellOf(dem, p.x, p.z), issues = [];
      if (!Site.inside(dem, p.x, p.z, 0)) issues.push('Outside the site'); else if (B.why[k]) issues.push(B.reasons[B.why[k]].name);
      P.forEach((q, j) => { if (j > i && !ellipseOK(a, p.x - q.x, p.z - q.z, la, lc)) issues.push('Closer than the spacing to ' + (q.id || 'T' + (j + 1)) + ' (' + (Math.hypot(p.x - q.x, p.z - q.z) / t.d).toFixed(1) + ' D)'); });
      return { id: p.id || 'T' + (i + 1), ok: !issues.length, issues, avoid: B.avoid[k] }; });
  }

  return { DEFAULTS, buildable, optimise, audit, quickNoise, bufferOf, ellipseOK };
});
