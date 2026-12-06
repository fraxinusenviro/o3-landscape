/* OZONE Terrain & Vegetation Engine — the road design engine (HRDEMRoad). Dependency: sculpt.js (HRDEMSculpt). No DOM.
 *
 * A ROAD is one Earthworks operation (type 'road'): a centreline (horizontal alignment) and a design held on it, evaluated
 * against the surface the operations before it left, so it replays, undoes, persists, exports and is volumed like the rest.
 *
 *   stationing      chainage s, metres from the start of the line, written 0+000. Offsets o are + LEFT of the direction
 *                   of stationing.
 *   vertical        the finished grade on the centreline: following the ground (smoothed, raised, held within a maximum
 *                   grade), a constant grade, or PVIs (vertical points of intersection) joined by straight grades with
 *                   symmetric parabolic vertical curves of length L = K × |A| (A, the algebraic grade change in %).
 *   cross-section   the travelled way (crowned, or a one-way crossfall), shoulders at their own slope, and beyond the
 *                   shoulder edge (the HINGE): in cut, a ditch (foreslope, a flat bottom, then a backslope up to the ground);
 *                   in fill, a fill slope down to the ground. Cut or fill is decided on each side at each station by the
 *                   ground at the hinge.
 *   quantities      cut and fill (prism method on the surface grid, as all Earthworks), split into the roadway, cut slopes
 *                   and ditches, and fill slopes; a mass-haul ordinate every 20 m; surfacing and base volumes from the
 *                   template (width × thickness × length).
 *
 * REPLACE, NOT ACCUMULATE: the roadway to the hinge is set exactly; ditches and cut slopes only cut; fill slopes only fill.
 * Re-evaluating a road on its own result changes nothing.
 *
 * WHAT THIS IS NOT. Geometric design, indicative. Design speed checks use a simple side-friction formula and say so;
 * pavement structure, bearing capacity, culvert sizing, guardrail warrants and sight distance are not assessed.
 */
(function (root, factory) {
  const SC = typeof module === 'object' && module.exports ? require('./sculpt.js') : root.HRDEMSculpt;
  const m = factory(SC);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMRoad = m;
})(typeof self !== 'undefined' ? self : this, function (SC) {
  'use strict';
  const VERSION = '1.0.0';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, num = (v) => typeof v === 'number' && Number.isFinite(v);

  const SURFACES = { gravel: 'Gravel', paved: 'Paved (asphalt)', chipseal: 'Chip seal', dirt: 'Earth / dirt track' };
  const DEFAULTS = {
    name: 'Road', surface: 'gravel', surfaceWidth: 6, shoulderWidth: 0.5, crown: 'crown', crossfallPct: 4, shoulderSlopePct: 5,
    ditch: true, ditchDepth: 0.6, ditchForeHV: 3, ditchWidth: 0.5, cutHV: 2, fillHV: 2.5, tieLimit: 30, blend: 0.6,
    profile: 'ground', raise: 0.3, maxGradePct: 10, smoothLen: 40, gradePct: 0, zStart: null, controls: [], kValue: 8,
    designSpeed: 50, surfaceThk: 0.15, baseThk: 0.3, accept: [],
  };
  /** Starting points. Typical values, NOT a standard: local road design guidance governs. */
  const PRESETS = [
    { id: 'resource', label: 'Forest / resource road', context: 'Single lane, gravel, ditched; low speed', params: { surface: 'gravel', surfaceWidth: 4.5, shoulderWidth: 0.3, crossfallPct: 4, ditchDepth: 0.5, cutHV: 1.5, fillHV: 2, maxGradePct: 12, designSpeed: 30, kValue: 4, surfaceThk: 0.15, baseThk: 0.25 } },
    { id: 'rural-gravel', label: 'Rural gravel road', context: 'Two lanes, gravel, ditched', params: { surface: 'gravel', surfaceWidth: 7, shoulderWidth: 0.6, crossfallPct: 4, ditchDepth: 0.7, cutHV: 2, fillHV: 3, maxGradePct: 10, designSpeed: 50, kValue: 8, surfaceThk: 0.15, baseThk: 0.3 } },
    { id: 'rural-paved', label: 'Two-lane paved road', context: 'Rural collector, asphalt with gravel shoulders', params: { surface: 'paved', surfaceWidth: 7.2, shoulderWidth: 1.5, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.9, cutHV: 2, fillHV: 3, maxGradePct: 8, designSpeed: 70, kValue: 15, surfaceThk: 0.1, baseThk: 0.45 } },
    { id: 'driveway', label: 'Driveway / access lane', context: 'Single lane, gravel, shallow ditches', params: { surface: 'gravel', surfaceWidth: 3.5, shoulderWidth: 0.25, crossfallPct: 3, ditchDepth: 0.35, cutHV: 2, fillHV: 2, maxGradePct: 12, designSpeed: 20, kValue: 3, surfaceThk: 0.15, baseThk: 0.2 } },
    { id: 'trail', label: 'Multi-use trail', context: 'Compacted stone dust, gentle grades', params: { surface: 'dirt', surfaceWidth: 3, shoulderWidth: 0.5, crown: 'left', crossfallPct: 2, ditch: false, cutHV: 2, fillHV: 3, maxGradePct: 5, designSpeed: 20, kValue: 3, surfaceThk: 0.1, baseThk: 0.15 } },
  ];
  const norm = (p) => ({ ...DEFAULTS, ...(p || {}) });
  const fmtSta = (s) => { const k = Math.floor(Math.max(0, s) / 1000), m = Math.max(0, s) - k * 1000; return k + '+' + m.toFixed(0).padStart(3, '0'); };

  /* ================================================================ geometry */
  function resample(pts, ds) {
    const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
    for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue; let t = ds - carry;
      while (t <= L + 1e-9) { out.push([lerp(a[0], b[0], t / L), lerp(a[1], b[1], t / L)]); t += ds; } carry = L - (t - ds); }
    const last = pts[pts.length - 1], l = out[out.length - 1]; if (Math.hypot(last[0] - l[0], last[1] - l[1]) > ds * 0.25) out.push([last[0], last[1]]); else out[out.length - 1] = [last[0], last[1]];
    return out;
  }
  function smoothLine(pts, times = 2) { for (let it = 0; it < times; it++) { if (pts.length < 3) return pts; const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; }
  /** A drawn centreline made ready: smoothed (corners rounded) and thinned. The direction drawn is the direction of stationing. */
  function prepareCentreline(G, pts, opt = {}) {
    let p = pts.map((q) => [q[0], q[1]]).filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.05); if (p.length < 2) return p;
    if (opt.smooth !== false) p = SC.simplify(smoothLine(resample(p, Math.max(0.5, Math.min(G.cx, G.cz))), 3), opt.tol || 0.1);
    return p.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]);
  }
  const smoothArr = (a, r) => { r = Math.round(r); if (r < 1) return Float64Array.from(a); const n = a.length, o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += a[k]; c++; } o[i] = s / c; } return o; };

  /* ================================================================ the vertical alignment */
  /** PVIs joined by tangents, each interior PVI rounded by a symmetric parabolic curve of length K·|A| (fitted between its neighbours). */
  function pviProfile(ctl, K) {
    const P = ctl.slice().sort((a, b) => a.s - b.s), g = [], curves = [];
    for (let i = 1; i < P.length; i++) g.push((P[i].z - P[i - 1].z) / Math.max(1e-9, P[i].s - P[i - 1].s));
    for (let i = 1; i < P.length - 1; i++) { const A = (g[i] - g[i - 1]) * 100, want = Math.abs(A) * K, room = 0.9 * Math.min(P[i].s - P[i - 1].s, P[i + 1].s - P[i].s), L = Math.min(want, room);
      curves.push({ s: P[i].s, z: P[i].z, g1: g[i - 1], g2: g[i], A, L, K: Math.abs(A) > 1e-9 ? L / Math.abs(A) : Infinity, short: want > room + 1e-6, type: A < 0 ? 'crest' : 'sag' }); }
    const tangent = (s) => { if (s <= P[0].s) return P[0].z + (g[0] || 0) * (s - P[0].s); for (let i = 1; i < P.length; i++) if (s <= P[i].s) return P[i - 1].z + g[i - 1] * (s - P[i - 1].s); return P[P.length - 1].z + (g[g.length - 1] || 0) * (s - P[P.length - 1].s); };
    const at = (s) => { for (const c of curves) { if (c.L > 0 && s >= c.s - c.L / 2 && s <= c.s + c.L / 2) { const x = s - (c.s - c.L / 2); return c.z - c.g1 * c.L / 2 + c.g1 * x + (c.g2 - c.g1) / (2 * c.L) * x * x; } } return tangent(s); };
    return { at, grades: g, curves, pvis: P };
  }
  function stations(G, cur, pts, P) {
    const ds = clamp(Math.min(G.cx, G.cz) * 0.5, 0.25, 1), line = resample(pts, ds), n = line.length;
    const A = { n, ds, line, s: new Float64Array(n), x: new Float64Array(n), z: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n), nx: new Float64Array(n), nz: new Float64Array(n), k: new Float64Array(n), gnd: new Float64Array(n), zc: new Float64Array(n) };
    let acc = 0; for (let i = 0; i < n; i++) { if (i) acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); A.s[i] = acc; A.x[i] = line[i][0]; A.z[i] = line[i][1];
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; A.tx[i] = (b[0] - a[0]) / l; A.tz[i] = (b[1] - a[1]) / l; A.nx[i] = A.tz[i]; A.nz[i] = -A.tx[i]; A.gnd[i] = SC.sample(G, cur, A.x[i], A.z[i]); }
    A.L = acc; const w = Math.max(1, Math.round(3 / ds)); for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w), cr = A.tx[a] * A.tz[b] - A.tz[a] * A.tx[b], dot = A.tx[a] * A.tx[b] + A.tz[a] * A.tz[b]; A.k[i] = Math.atan2(cr, dot) / Math.max(1e-6, A.s[b] - A.s[a]); }
    let mode = P.profile; const ctl = (P.controls || []).filter((c) => num(c.s) && num(c.z)); if (mode === 'controls' && ctl.length < 2) mode = 'ground'; A.mode = mode; A.vc = null;
    if (mode === 'grade') { const z0 = num(P.zStart) ? P.zStart : A.gnd[0] + (P.raise || 0); for (let i = 0; i < n; i++) A.zc[i] = z0 + (P.gradePct || 0) / 100 * A.s[i]; }
    else if (mode === 'controls') { const V = pviProfile(ctl, Math.max(0, P.kValue || 0)); A.vc = V; for (let i = 0; i < n; i++) A.zc[i] = V.at(A.s[i]); }
    else { // follow the ground: smoothed, raised, then held within the maximum grade both ways, then eased
      const sm = smoothArr(A.gnd, Math.max(2, (P.smoothLen || 40) / ds / 2)), z = Float64Array.from(sm, (v) => v + (P.raise || 0)), gm = Math.max(0.001, (P.maxGradePct || 10) / 100) * ds;
      for (let it = 0; it < 4; it++) { for (let i = 1; i < n; i++) z[i] = clamp(z[i], z[i - 1] - gm, z[i - 1] + gm); for (let i = n - 2; i >= 0; i--) z[i] = clamp(z[i], z[i + 1] - gm, z[i + 1] + gm); }
      A.zc.set(smoothArr(z, Math.max(1, 10 / ds))); }
    A.grade = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); A.grade[i] = (A.zc[b] - A.zc[a]) / Math.max(1e-6, A.s[b] - A.s[a]); }
    return A;
  }
  const at = (A, arr, s) => { const f = clamp(s / A.ds, 0, A.n - 1), q = Math.min(A.n - 2, Math.floor(f)); return A.n < 2 ? arr[0] : lerp(arr[q], arr[q + 1], f - q); };

  /* ================================================================ the cross-section */
  /** The finished surface at offset o (+ left) at chainage s: { z, zone: 'road' | 'shoulder' | 'cut' | 'fill' | 'ditch', h, zh }. */
  function section(A, P, s, o, sideCut, sec) {
    const W = P.surfaceWidth / 2, sh = Math.max(0, P.shoulderWidth), h = W + sh, zc = at(A, A.zc, s), cf = (P.crossfallPct || 0) / 100, ss = (P.shoulderSlopePct || 0) / 100, ao = Math.abs(o);
    // crowned, or a one-way crossfall falling toward the LEFT or the RIGHT edge (zc is the centreline either way)
    const zEdge = (sg) => (P.crown === 'left' ? zc - cf * W * sg : P.crown === 'right' ? zc + cf * W * sg : zc - cf * W);
    const sg = o >= 0 ? 1 : -1, ze = zEdge(sg), zh = ze - ss * sh; sec.h = h; sec.zh = zh;
    if (ao <= W) { sec.zone = 'road'; sec.z = P.crown === 'left' ? zc - cf * o : P.crown === 'right' ? zc + cf * o : zc - cf * ao; return sec; }
    if (ao <= h) { sec.zone = 'shoulder'; sec.z = ze - ss * (ao - W); return sec; }
    const e = ao - h;
    if (sideCut) { if (P.ditch !== false && P.ditchDepth > 0) { const dd = P.ditchDepth, fore = dd * Math.max(0.1, P.ditchForeHV), bw = Math.max(0, P.ditchWidth);
        if (e <= fore) { sec.zone = 'ditch'; sec.z = zh - e / Math.max(0.1, P.ditchForeHV); return sec; } if (e <= fore + bw) { sec.zone = 'ditch'; sec.z = zh - dd; return sec; }
        sec.zone = 'cut'; sec.z = zh - dd + (e - fore - bw) / Math.max(0.1, P.cutHV); return sec; }
      sec.zone = 'cut'; sec.z = zh + e / Math.max(0.1, P.cutHV); return sec; }
    sec.zone = 'fill'; sec.z = zh - e / Math.max(0.1, P.fillHV); return sec;
  }

  /* ================================================================ validation */
  function validate(G, op) {
    const P = norm(op.params), e = [], pts = op.pts || [];
    if (pts.length < 2 || SC.lineIndex(pts).L < 3 * Math.max(G.cx, G.cz)) e.push('A road needs a centreline at least three terrain cells long');
    if (SC.selfIntersects(pts, false)) e.push('The centreline crosses itself: draw a crossing as two roads');
    if (!SURFACES[P.surface]) e.push('Unknown surface: ' + P.surface);
    if (!(P.surfaceWidth > 0)) e.push('The surface width must be greater than 0'); if (P.shoulderWidth < 0) e.push('Shoulder width cannot be negative');
    for (const k of ['cutHV', 'fillHV', 'ditchForeHV']) if (!(P[k] > 0)) e.push('Side slopes are horizontal : vertical and must be greater than 0 (' + k + ')');
    if (P.ditch !== false && P.ditchDepth < 0) e.push('Ditch depth cannot be negative'); if (P.crossfallPct < 0 || P.crossfallPct > 12) e.push('Crossfall must be between 0 and 12 %');
    if (P.profile === 'grade' && !num(P.gradePct)) e.push('Give the grade in percent'); if (!(P.maxGradePct > 0)) e.push('Give a maximum grade');
    return e;
  }

  /* ================================================================ evaluation */
  const CACHE = typeof WeakMap === 'function' ? new WeakMap() : null, result = (op) => (CACHE && CACHE.get(op)) || null;
  function segIndex(line, reach, B) { const cells = new Map(); for (let q = 0; q < line.length - 1; q++) { const a = line[q], b = line[q + 1], i0 = Math.floor((Math.min(a[0], b[0]) - reach) / B), i1 = Math.floor((Math.max(a[0], b[0]) + reach) / B), j0 = Math.floor((Math.min(a[1], b[1]) - reach) / B), j1 = Math.floor((Math.max(a[1], b[1]) + reach) / B); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(q); } } return { cells, B }; }
  function nearSeg(A, I, x, z, out) { const l = I.cells.get(Math.floor(x / I.B) + ',' + Math.floor(z / I.B)); if (!l) return null; const line = A.line; let best = Infinity;
    for (const q of l) { const ax = line[q][0], az = line[q][1], dx = line[q + 1][0] - ax, dz = line[q + 1][1] - az, l2 = dx * dx + dz * dz || 1e-12, tr = ((x - ax) * dx + (z - az) * dz) / l2, t = clamp(tr, 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; out.d = Math.sqrt(d); out.s = A.s[q] + Math.sqrt(l2) * t; out.side = dz * (x - ax) - dx * (z - az) >= 0 ? 1 : -1; out.end = q === 0 && tr < 0 ? -1 : q === line.length - 2 && tr > 1 ? 1 : 0; } }
    return best < Infinity ? out : null; }
  const smin = (a, b, k) => { if (!(k > 0)) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  const smax = (a, b, k) => -smin(-a, -b, k);

  function evaluate(G, cur, op, ctx) {
    const P = norm(op.params), warnings = [], cell = Math.max(G.cx, G.cz), A = stations(G, cur, op.pts, P), sec = {}, nl = {}, lim = P.tieLimit > 0 ? P.tieLimit : 30, h = P.surfaceWidth / 2 + Math.max(0, P.shoulderWidth);
    // Cut or fill on each side: by the ground just past where a ditch would end (the ditch, then its backslope risen 0.3 m),
    // against the hinge. Rising ground there is a cut; falling ground a fill. Read there rather than at the hinge, the same
    // answer comes from the natural ground and from the road's own result, so re-applying a road converges.
    const cutL = new Uint8Array(A.n), cutR = new Uint8Array(A.n), dL = new Float64Array(A.n), dR = new Float64Array(A.n), dd = P.ditch !== false ? Math.max(0, P.ditchDepth) : 0;
    const eOut = h + (dd ? dd * Math.max(0.1, P.ditchForeHV) + Math.max(0, P.ditchWidth) : 0) + (dd + 0.3) * Math.max(0.1, P.cutHV);
    for (let i = 0; i < A.n; i++) for (const sg of [1, -1]) { section(A, P, A.s[i], sg * (h + 0.01), true, sec); const g = SC.sample(G, cur, A.x[i] + A.nx[i] * sg * eOut, A.z[i] + A.nz[i] * sg * eOut); (sg > 0 ? dL : dR)[i] = g - sec.zh; }
    const sL = smoothArr(dL, 2 / A.ds), sR = smoothArr(dR, 2 / A.ds); for (let i = 0; i < A.n; i++) { cutL[i] = sL[i] >= 0 ? 1 : 0; cutR[i] = sR[i] >= 0 ? 1 : 0; }
    let maxD = 0; for (let i = 0; i < A.n; i++) maxD = Math.max(maxD, Math.abs(A.gnd[i] - A.zc[i]) + (P.ditch !== false ? P.ditchDepth : 0));
    const hvMax = Math.max(P.cutHV, P.fillHV, P.ditchForeHV), b = SC.bounds(A.line), blend = Math.max(0, P.blend || 0);
    const R = SC.grow(G, cur, h + lim, h + maxD * hvMax * 1.5 + (P.ditch !== false ? P.ditchDepth * P.ditchForeHV + P.ditchWidth : 0) + 3 * cell, (reach) => {
      const box = SC.boxOf(G, b[0], b[1], b[2], b[3], reach + cell); if (!box) return null; const I = segIndex(A.line, reach + cell, Math.max(4, reach / 2));
      const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = SC.copyBox(G, cur, box), ring = new Uint8Array(out.length);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = SC.xOf(G, i), z = SC.zOf(G, j); if (!nearSeg(A, I, x, z, nl) || nl.d > reach) continue; if (nl.end && nl.d > h) continue; // ends stop square at the roadway
        const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i], q = clamp(Math.round(nl.s / A.ds), 0, A.n - 1), off = nl.side * nl.d;
        section(A, P, nl.s, off, (off >= 0 ? cutL : cutR)[q], sec);
        if (sec.zone === 'road' || sec.zone === 'shoulder') { out[o] = sec.z; continue; }
        if (sec.zone === 'fill') { if (sec.z > ex + 1e-4) { out[o] = smax(ex, sec.z, blend * 0.5); if (nl.d > reach - 1.5 * cell) ring[o] = 1; } continue; }
        if (sec.z < ex - 1e-4) { out[o] = sec.zone === 'cut' ? smin(ex, sec.z, blend * 0.5) : sec.z; if (nl.d > reach - 1.5 * cell) ring[o] = 1; }
      }
      return { box, out, ring };
    });
    if (!R) return { box: null, warnings: [{ code: 'outside', level: 'geometry', text: 'The road does not touch the terrain.' }] };
    const { box, out, ring } = R; SC.daylightCheck(G, box, cur, out, lim, ring, warnings, 'A side slope'); for (const w of warnings) w.level = 'geometry';
    const res = { A, P, box, cutL, cutR, G };
    quantities(G, cur, out, box, res);
    checks(G, res, warnings);
    if (CACHE) CACHE.set(op, res);
    const Q = res.q; return { box, out, warnings, meta: { lengthM: A.L, startElev: A.zc[0], endElev: A.zc[A.n - 1], maxGradePct: res.maxGrade * 100, minRadiusM: res.minR, byZone: Q.byZone, surfacingM3: Q.surfacingM3, baseM3: Q.baseM3, profileMode: A.mode } };
  }
  function quantities(G, cur, out, box, res) {
    const { A, P } = res, [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, cA = G.cx * G.cz, I = segIndex(A.line, 200, 20), nl = {}, sec = {}, byZone = { roadway: { cutM3: 0, fillM3: 0 }, cut: { cutM3: 0, fillM3: 0 }, fill: { cutM3: 0, fillM3: 0 } };
    const bin = 20, nb = Math.max(1, Math.ceil(A.L / bin)), cutB = new Float64Array(nb), fillB = new Float64Array(nb);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = (j - j0) * bw + i - i0, dz = out[o] - cur[j * G.w + i]; if (Math.abs(dz) <= SC.EPS) continue;
      const x = SC.xOf(G, i), z = SC.zOf(G, j), hit = nearSeg(A, I, x, z, nl), k = dz < 0 ? 'cutM3' : 'fillM3', v = Math.abs(dz) * cA; let zone = 'roadway';
      if (hit) { const q = clamp(Math.round(nl.s / A.ds), 0, A.n - 1), off = nl.side * nl.d; section(A, P, nl.s, off, (off >= 0 ? res.cutL : res.cutR)[q], sec); zone = sec.zone === 'road' || sec.zone === 'shoulder' ? 'roadway' : sec.zone === 'fill' ? 'fill' : 'cut';
        const bI = clamp(Math.floor(nl.s / bin), 0, nb - 1); if (dz < 0) cutB[bI] += v; else fillB[bI] += v; }
      byZone[zone][k] += v; }
    const haul = []; let cum = 0; for (let b = 0; b < nb; b++) { cum += cutB[b] - fillB[b]; haul.push({ s0: b * bin, s1: Math.min(A.L, (b + 1) * bin), cutM3: cutB[b], fillM3: fillB[b], ordinateM3: cum }); }
    const W = P.surfaceWidth, sh = Math.max(0, P.shoulderWidth);
    res.q = { byZone, haul, surfacingM3: W * Math.max(0, P.surfaceThk) * A.L, shoulderM3: 2 * sh * Math.max(0, P.surfaceThk) * A.L, baseM3: (W + 2 * sh) * Math.max(0, P.baseThk) * A.L,
      note: 'Surfacing and base from the template: width × thickness × length. Cut and fill by the prism method on the surface grid, against the surface the road was applied to. No bulking or compaction factor; no topsoil stripping.' };
  }
  /** Indicative minimum radius for a design speed: R = V² / (127 (e + f)), e = 0 (normal crown), f ≈ 0.24 − 0.0017 V (side friction). */
  const minRadius = (V) => V * V / (127 * Math.max(0.08, 0.24 - 0.0017 * V));
  function checks(G, res, warnings) {
    const { A, P } = res, acc = new Set(P.accept || []), add = (level, code, text, s) => warnings.push({ level: acc.has(code) ? 'accepted' : level, code, text, ...(num(s) ? { s } : {}) });
    let maxG = 0, maxS = 0; for (let i = 0; i < A.n; i++) if (Math.abs(A.grade[i]) > maxG) { maxG = Math.abs(A.grade[i]); maxS = A.s[i]; } res.maxGrade = maxG;
    let minR = Infinity, minS = 0; for (let i = 0; i < A.n; i++) { const r = Math.abs(A.k[i]) > 1e-6 ? 1 / Math.abs(A.k[i]) : Infinity; if (r < minR) { minR = r; minS = A.s[i]; } } res.minR = minR;
    const lim = P.surface === 'paved' ? 8 : 10;
    if (maxG * 100 > P.maxGradePct + 0.05) add('advisory', 'grade', `The grade reaches ${(maxG * 100).toFixed(1)} % (at ${fmtSta(maxS)}), above the ${P.maxGradePct} % maximum set.`, maxS);
    else if (maxG * 100 > lim) add('advisory', 'grade-surface', `The grade reaches ${(maxG * 100).toFixed(1)} %: ${P.surface === 'paved' ? 'paved' : 'gravel'} roads are often kept below about ${lim} %. Local guidance governs.`, maxS);
    const Rmin = minRadius(P.designSpeed || 50); if (minR < Rmin) add('advisory', 'radius', `The tightest curve has a radius of about ${minR.toFixed(0)} m (at ${fmtSta(minS)}); for ${P.designSpeed} km/h without superelevation a radius of about ${Rmin.toFixed(0)} m is indicated (R = V²/127(e+f), f ≈ ${(0.24 - 0.0017 * P.designSpeed).toFixed(2)}).`, minS);
    const h = P.surfaceWidth / 2 + P.shoulderWidth; if (minR < h * 1.2) add('geometry', 'tight', `A curve of radius ${minR.toFixed(1)} m is tighter than the roadway's own half-width: its sections overlap on the inside. Ease the curve.`, minS);
    if (A.vc) for (const c of A.vc.curves) { if (c.short) add('advisory', 'vc-short', `The ${c.type} curve at ${fmtSta(c.s)} is only ${c.L.toFixed(0)} m long (K ${c.K.toFixed(1)}): its PVIs are too close for K ${P.kValue}.`, c.s); }
    let flat = 0, flatS = null; if (P.ditch !== false) for (let i = 0; i < A.n; i++) if ((res.cutL[i] || res.cutR[i]) && Math.abs(A.grade[i]) < 0.005) { flat += A.ds; if (flatS == null) flatS = A.s[i]; }
    if (flat > 10) add('advisory', 'ditch-flat', `About ${flat.toFixed(0)} m of ditched road is flatter than 0.5 % (first at ${fmtSta(flatS)}): the ditches will hold water there unless graded separately or given outlets.`, flatS);
    let hi = 0, hiS = 0, deep = 0, deepS = 0; for (let i = 0; i < A.n; i++) { const f = A.zc[i] - A.gnd[i]; if (f > hi) { hi = f; hiS = A.s[i]; } if (-f > deep) { deep = -f; deepS = A.s[i]; } }
    if (hi > 3) add('advisory', 'high-fill', `The road stands up to ${hi.toFixed(1)} m above the ground (at ${fmtSta(hiS)}). Barrier warrants and fill stability are not assessed here.`, hiS);
    if (deep > 5) add('advisory', 'deep-cut', `The road is cut up to ${deep.toFixed(1)} m into the ground (at ${fmtSta(deepS)}).`, deepS);
    if (P.surface === 'paved' && P.crossfallPct < 1.5) add('advisory', 'crossfall', 'Paved crossfall under 1.5 % sheds water slowly.'); if (P.surface !== 'paved' && P.crossfallPct < 3) add('advisory', 'crossfall', 'Gravel crossfall under 3 % tends to pond and rut.');
    add('info', 'culverts', 'Where the road crosses a drainage path a culvert is needed; culverts are not modelled — check the drainage comparison after applying.');
  }

  /* ================================================================ outputs */
  function profileRows(res, G, source, step) {
    const A = res.A, out = []; step = step || Math.max(A.ds, Math.min(2, A.L / 400));
    for (let s = 0; s <= A.L + 1e-6; s += step) { const i = clamp(Math.round(s / A.ds), 0, A.n - 1); out.push({ s: A.s[i], sta: fmtSta(A.s[i]), x: A.x[i], z: A.z[i], ground: A.gnd[i], source: source ? SC.sample(G, source, A.x[i], A.z[i]) : null, design: A.zc[i], gradePct: A.grade[i] * 100, cutFill: A.zc[i] - A.gnd[i] }); }
    return out;
  }
  /** The template at chainage s, `half` metres each side: [{ o, design, zone }] (design = the finished surface, not the ground). */
  function sectionAt(res, s, half, step) {
    const A = res.A, i = clamp(Math.round(s / A.ds), 0, A.n - 1), sec = {}, out = []; step = step || 0.1;
    for (let o = -half; o <= half + 1e-9; o += step) { section(A, res.P, A.s[i], o, (o >= 0 ? res.cutL : res.cutR)[i], sec); out.push({ o, x: A.x[i] + A.nx[i] * o, z: A.z[i] + A.nz[i] * o, design: sec.z, zone: sec.zone }); }
    return out;
  }
  /** The road surface for drawing: stations every ~ds metres with offsets across (left shoulder edge → right shoulder edge). */
  function surfaceStrips(res, ds) {
    const A = res.A, P = res.P, W = P.surfaceWidth / 2, sh = Math.max(0, P.shoulderWidth), offs = [-(W + sh), -W, -W * 0.5, 0, W * 0.5, W, W + sh].filter((v, i, a) => !i || v > a[i - 1] + 1e-6), sec = {}, rows = [];
    const step = Math.max(1, Math.round((ds || 1) / A.ds));
    for (let i = 0; i < A.n; i += step) { const row = []; for (const o of offs) { section(A, P, A.s[i], o, true, sec); row.push({ x: A.x[i] + A.nx[i] * o, z: A.z[i] + A.nz[i] * o, y: sec.z, o, s: A.s[i], shoulder: Math.abs(o) > W + 1e-6 ? 1 : 0 }); } rows.push(row); }
    if ((A.n - 1) % step) { const i = A.n - 1, row = []; for (const o of offs) { section(A, P, A.s[i], o, true, sec); row.push({ x: A.x[i] + A.nx[i] * o, z: A.z[i] + A.nz[i] * o, y: sec.z, o, s: A.s[i], shoulder: Math.abs(o) > W + 1e-6 ? 1 : 0 }); } rows.push(row); }
    return { rows, halfWay: W, half: W + sh };
  }
  /** Polygons in local metres: the travelled way and the roadway to the hinge. */
  function polygons(res) { const A = res.A, P = res.P, W = P.surfaceWidth / 2, h = W + Math.max(0, P.shoulderWidth), ring = (w) => { const L = [], R = []; for (let i = 0; i < A.n; i += Math.max(1, Math.round(1 / A.ds))) { L.push([A.x[i] + A.nx[i] * w, A.z[i] + A.nz[i] * w]); R.push([A.x[i] - A.nx[i] * w, A.z[i] - A.nz[i] * w]); } const p = L.concat(R.reverse()); p.push(p[0]); return p; }; return { way: ring(W), roadway: ring(h) }; }
  /** Is (x, z) on the roadway of any of these results (pad metres beyond the hinge)? For keeping trees off the road. */

  /* ================================================================ roads from a mapped network (NSRN) */
  /** The template a mapped road class is given. Typical values for the class, NOT a standard and NOT what was built. */
  const NETWORK_CLASS = {
    EX: { label: 'Expressway', rank: 6, params: { surface: 'paved', surfaceWidth: 7.4, shoulderWidth: 3, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 1.0, cutHV: 3, fillHV: 4, maxGradePct: 6, designSpeed: 100, kValue: 30, surfaceThk: 0.12, baseThk: 0.6, smoothLen: 120 } },
    FW: { label: 'Freeway', rank: 6, params: { surface: 'paved', surfaceWidth: 7.4, shoulderWidth: 3, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 1.0, cutHV: 3, fillHV: 4, maxGradePct: 6, designSpeed: 100, kValue: 30, surfaceThk: 0.12, baseThk: 0.6, smoothLen: 120 } },
    AR: { label: 'Arterial', rank: 5, params: { surface: 'paved', surfaceWidth: 7.4, shoulderWidth: 2, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.9, cutHV: 2, fillHV: 3, maxGradePct: 7, designSpeed: 80, kValue: 20, surfaceThk: 0.1, baseThk: 0.5, smoothLen: 80 } },
    CO: { label: 'Collector', rank: 4, params: { surface: 'paved', surfaceWidth: 7.2, shoulderWidth: 1.5, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.9, cutHV: 2, fillHV: 3, maxGradePct: 8, designSpeed: 70, kValue: 15, surfaceThk: 0.1, baseThk: 0.45, smoothLen: 60 } },
    LO: { label: 'Local', rank: 3, params: { surface: 'paved', surfaceWidth: 6.6, shoulderWidth: 0.8, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.7, cutHV: 2, fillHV: 3, maxGradePct: 10, designSpeed: 50, kValue: 8, surfaceThk: 0.08, baseThk: 0.35, smoothLen: 40 } },
    RP: { label: 'Ramp', rank: 5, params: { surface: 'paved', surfaceWidth: 4.8, shoulderWidth: 2, crown: 'left', crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.9, cutHV: 2, fillHV: 3, maxGradePct: 7, designSpeed: 60, kValue: 15, surfaceThk: 0.1, baseThk: 0.5, smoothLen: 60 } },
    LA: { label: 'Lane', rank: 2, params: { surface: 'gravel', surfaceWidth: 4, shoulderWidth: 0.3, crossfallPct: 4, ditchDepth: 0.4, cutHV: 2, fillHV: 2, maxGradePct: 12, designSpeed: 30, kValue: 4, surfaceThk: 0.15, baseThk: 0.25, smoothLen: 30 } },
    LC: { label: 'Local connector', rank: 3.5, params: { surface: 'paved', surfaceWidth: 6.8, shoulderWidth: 1, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.8, cutHV: 2, fillHV: 3, maxGradePct: 9, designSpeed: 60, kValue: 10, surfaceThk: 0.1, baseThk: 0.4, smoothLen: 50 } },
    SL: { label: 'Service lane', rank: 2, params: { surface: 'paved', surfaceWidth: 6, shoulderWidth: 0.3, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.4, cutHV: 2, fillHV: 2, maxGradePct: 12, designSpeed: 30, kValue: 4, surfaceThk: 0.08, baseThk: 0.3, smoothLen: 30 } },
    DR: { label: 'Driveway', rank: 0.5, params: { surface: 'gravel', surfaceWidth: 3.5, shoulderWidth: 0.25, crossfallPct: 3, ditchDepth: 0.35, cutHV: 2, fillHV: 2, maxGradePct: 15, designSpeed: 20, kValue: 3, surfaceThk: 0.15, baseThk: 0.2, smoothLen: 20 } },
    TR: { label: 'Trail (no vehicles)', rank: 0.2, params: { surface: 'dirt', surfaceWidth: 2.5, shoulderWidth: 0.3, crown: 'left', crossfallPct: 2, ditch: false, cutHV: 2, fillHV: 3, maxGradePct: 15, designSpeed: 20, kValue: 3, surfaceThk: 0.1, baseThk: 0.15, smoothLen: 20 } },
    RA: { label: 'Resource road', rank: 1, params: { surface: 'gravel', surfaceWidth: 4.5, shoulderWidth: 0.3, crossfallPct: 4, ditchDepth: 0.5, cutHV: 1.5, fillHV: 2, maxGradePct: 12, designSpeed: 30, kValue: 4, surfaceThk: 0.15, baseThk: 0.25, smoothLen: 30 } },
    DW: { label: 'Dry-weather road', rank: 0, params: { surface: 'dirt', surfaceWidth: 3.5, shoulderWidth: 0.25, crossfallPct: 3, ditch: false, cutHV: 1.5, fillHV: 2, maxGradePct: 15, designSpeed: 20, kValue: 3, surfaceThk: 0.1, baseThk: 0.15, smoothLen: 20 } },
  };
  /** The class a mapped road reads as: its ROADCLASS, else what its description says, else a local road. */
  function networkClass(r) {
    const c = String((r && r.cls) || '').toUpperCase(), d = String((r && r.desc) || '');
    if (/^RAMP/i.test(d)) return 'RP'; if (/^TRAIL/i.test(d)) return 'TR'; if (/^DRIVEWAY/i.test(d)) return 'DR'; if (NETWORK_CLASS[c]) return c; if (/Ramp/i.test(d)) return 'RP'; if (/Resource/i.test(d)) return 'RA'; if (/Dry Weather/i.test(d)) return 'DW'; if (/Lane|Alley|Driveway/i.test(d)) return 'LA'; return 'LO';
  }
  /** The parameters a mapped road is designed with: its class template, gravel where the map says unpaved, its name. */
  /** Lanes as the NSRN describes them ("ROAD - Local - 2 Lanes - Paved"), or null. */
  const lanesOf = (r) => { const m = /(\d+)\s*Lanes?\b/i.exec(String((r && r.desc) || '')); return m ? Math.max(1, Math.min(8, +m[1])) : null; };
  /** Lane width by class (m): wider on the big roads, narrower unpaved. */
  const laneWidth = (k, paved) => (k === 'EX' || k === 'FW' ? 3.7 : k === 'AR' || k === 'RP' ? 3.6 : !paved ? 3.0 : 3.4);
  function networkParams(r, base) {
    const k = networkClass(r), C = NETWORK_CLASS[k], p = { ...(base || C.params) }, ln = lanesOf(r), paved = !(r && r.paved === false);
    if (!base && !paved && p.surface === 'paved') Object.assign(p, { surface: 'gravel', crossfallPct: 4, surfaceThk: 0.15 });
    if (!base && ln && k !== 'DR' && k !== 'TR') { p.surfaceWidth = +(ln * laneWidth(k, paved)).toFixed(1); p.lanes = ln; }
    p.name = r && r.name ? r.name : C.label; return p;
  }
  /** The parts of a polyline inside the box [x0, z0, x1, z1] (Liang–Barsky on each segment). */
  function clipToBox(line, b) {
    const out = []; let cur = null; const inside = (p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
    for (let q = 0; q + 1 < line.length; q++) {
      const a = line[q], c = line[q + 1], dx = c[0] - a[0], dz = c[1] - a[1]; let t0 = 0, t1 = 1, ok = true;
      for (const [pp, qq] of [[-dx, a[0] - b[0]], [dx, b[2] - a[0]], [-dz, a[1] - b[1]], [dz, b[3] - a[1]]]) {
        if (Math.abs(pp) < 1e-12) { if (qq < 0) { ok = false; break; } continue; } const t = qq / pp;
        if (pp < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; }
      }
      if (!ok) { if (cur) { out.push(cur); cur = null; } continue; }
      const p0 = [a[0] + t0 * dx, a[1] + t0 * dz], p1 = [a[0] + t1 * dx, a[1] + t1 * dz];
      if (!cur) cur = [p0]; cur.push(p1);
      if (t1 < 1 && !inside(c)) { out.push(cur); cur = null; }
    }
    if (cur) out.push(cur); return out.filter((l) => l.length > 1);
  }
  /** Join pieces of one road that meet end to end where nothing else meets them (the map splits a road at every
   *  junction and every change of attribute). Same class and the same name only. */
  function joinPieces(items, tol) {
    const key = (p) => Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol), deg = new Map();
    for (const it of items) for (const p of [it.line[0], it.line[it.line.length - 1]]) deg.set(key(p), (deg.get(key(p)) || 0) + 1);
    const left = items.slice(), out = [];
    while (left.length) {
      let it = left.shift(), line = it.line.slice(), grew = true;
      while (grew) { grew = false;
        for (let k = 0; k < left.length; k++) { const o = left[k]; if (o.cls !== it.cls || o.name !== it.name || o.paved !== it.paved || lanesOf(o) !== lanesOf(it)) continue;
          const a0 = line[0], a1 = line[line.length - 1], b0 = o.line[0], b1 = o.line[o.line.length - 1], j = (p) => deg.get(key(p)) === 2;
          let nl = null;
          if (key(a1) === key(b0) && j(a1)) nl = line.concat(o.line.slice(1)); else if (key(a1) === key(b1) && j(a1)) nl = line.concat(o.line.slice(0, -1).reverse());
          else if (key(a0) === key(b1) && j(a0)) nl = o.line.slice(0, -1).concat(line); else if (key(a0) === key(b0) && j(a0)) nl = o.line.slice(1).reverse().concat(line);
          if (nl && key(nl[0]) !== key(nl[nl.length - 1])) { line = nl; left.splice(k, 1); grew = true; break; } }
      }
      out.push({ ...it, line });
    }
    return out;
  }
  /** Mapped road lines (metres, as the GIS layer reads them: { line, name, cls, desc, paved }) as road designs on a
   *  terrain W × D: clipped to the terrain less a margin, joined, too-short pieces dropped, each given its class's template.
   *  Returns candidates (not yet operations): { line, name, cls, label, rank, lengthM, params }, lowest rank first (a
   *  later road sets the roadway where two cross, so the bigger road wins the junction). */
  function fromNetwork(roads, W, D, opt = {}) {
    const m = opt.margin == null ? 4 : opt.margin, minLen = opt.minLength == null ? 20 : opt.minLength, b = [-W / 2 + m, -D / 2 + m, W / 2 - m, D / 2 - m], pieces = [];
    for (const r of roads || []) { if (!r || !r.line || r.line.length < 2) continue; const cls = networkClass(r);
      for (const l of clipToBox(r.line, b)) pieces.push({ line: l, name: r.name || '', cls, paved: r.paved !== false, desc: r.desc || '' }); }
    const out = [];
    for (const p of joinPieces(pieces, 0.5)) { const L = SC.lineIndex(p.line).L; if (L < minLen) continue; const C = NETWORK_CLASS[p.cls];
      out.push({ line: p.line, name: p.name, cls: p.cls, label: C.label, rank: C.rank, lengthM: L, paved: p.paved, params: networkParams(p, opt.params) }); }
    return out.sort((a, b) => a.rank - b.rank || b.lengthM - a.lengthM);
  }
  /** The road prism the elevation already shows along a mapped line (LiDAR sees a built road: its flat top, its ditches).
   *  At a station every `step` metres the ground is read across the line, ±maxHalf. The TOP is the flat band nearest the
   *  mapped line: a run of readings whose cross-slope stays within `flat` (a road's crown or crossfall, not the hillside it
   *  is cut into), a single noisy step bridged; the band chosen is the longest that comes within `near` metres of the line,
   *  so a road across a slope reads as wide as it is, and a mapped line a few metres off the road finds the road. A DITCH is
   *  the lowest ground within `ditchReach` beyond an edge, measured below the lower of its two rims (the edge, and the ground
   *  it rises back to: a fill slope that never rises again is not a ditch). A band that runs to the end of the reading on a
   *  side shows no prism there (flat country, a road at grade). Medians over the stations, so junctions, bridges, driveways
   *  and culverts do not decide it; a top narrower than `minTop` is not taken as a road's (too fine for the grid to read).
   *  Returns { stations, used, found, topWidth, ditchDepth, ditchReach, offset, offsets: [{ s, o }] } or null.
   *  offset is the band's centre from the mapped line, + left of the direction of the line. */
  function measurePrism(G, values, line, opt = {}) {
    const step = opt.step || 10, maxHalf = opt.maxHalf || 20, flat = opt.flat == null ? 0.08 : opt.flat, near = opt.near == null ? 4 : opt.near, reach = opt.ditchReach || 6, minTop = opt.minTop == null ? 2.8 : opt.minTop;
    const cell = Math.max(G.cx, G.cz), dd = Math.max(0.25, cell / 2), K = Math.round(maxHalf / dd), I = SC.lineIndex(line), L = I.L, z = (x, y) => SC.sample(G, values, x, y);
    const med = (a) => { if (!a.length) return NaN; const b = a.slice().sort((p, q) => p - q), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
    const at = (s) => { let q = 1; while (q < I.cum.length - 1 && I.cum[q] < s) q++; const a = line[q - 1], b = line[q], seg = I.cum[q] - I.cum[q - 1] || 1, t = clamp((s - I.cum[q - 1]) / seg, 0, 1), tx = (b[0] - a[0]) / seg, tz = (b[1] - a[1]) / seg; return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), nx: tz, nz: -tx }; };
    const widths = [], ditches = [], reaches = [], offsets = []; let n = 0, used = 0, bounded = 0;
    for (let s = Math.min(step / 2, L / 2); s < L; s += step) {
      n++; const P = at(s), zs = new Float64Array(2 * K + 1); let ok = true;
      for (let k = -K; k <= K; k++) { const v = z(P.x + P.nx * k * dd, P.z + P.nz * k * dd); if (!Number.isFinite(v)) { ok = false; break; } zs[k + K] = v; }
      if (!ok) continue; used++;
      const fl = new Uint8Array(2 * K); for (let e = 0; e < 2 * K; e++) fl[e] = Math.abs(zs[e + 1] - zs[e]) / dd <= flat ? 1 : 0;
      for (let e = 1; e < 2 * K - 1; e++) if (!fl[e] && fl[e - 1] && fl[e + 1] && Math.abs(zs[e + 1] - zs[e]) < 0.15) fl[e] = 2; // one noisy step bridged
      let best = null;
      for (let e = 0; e < 2 * K;) { if (!fl[e]) { e++; continue; } let f = e; while (f < 2 * K && fl[f]) f++; // readings e..f are one flat band
        const a = (e - K) * dd, b = (f - K) * dd, gap = a > 0 ? a : b < 0 ? -b : 0; if (gap <= near && (!best || b - a > best.b - best.a)) best = { a, b, e, f }; e = f; }
      if (!best) continue;
      const lo = best.e === 0, hi = best.f === 2 * K; if (lo || hi) continue; // runs off the reading: no prism shows here
      bounded++; const w = best.b - best.a; if (w < minTop) continue;
      widths.push(w); offsets.push({ s, o: (best.a + best.b) / 2 });
      for (const [ke, sg] of [[best.e, -1], [best.f, 1]]) { const ze = zs[ke]; let low = ze, kl = ke;
        for (let k = ke + sg; k >= 0 && k <= 2 * K && Math.abs(k - ke) * dd <= reach; k += sg) if (zs[k] < low) { low = zs[k]; kl = k; }
        let back = -Infinity; for (let k = kl + sg; k >= 0 && k <= 2 * K && Math.abs(k - ke) * dd <= reach + 3; k += sg) if (zs[k] > back) back = zs[k];
        const depth = Math.min(ze, back) - low; if (depth > 0.05) { ditches.push(depth); reaches.push(Math.abs(kl - ke) * dd); } else { ditches.push(0); reaches.push(0); } }
    }
    if (!used) return null;
    const found = bounded >= used * 0.4 && widths.length >= Math.max(1, used * 0.3), tw = med(widths);
    return { stations: n, used, found, topWidth: found && Number.isFinite(tw) ? tw : null, ditchDepth: ditches.length ? med(ditches) : 0, ditchReach: reaches.length ? med(reaches) : 0,
      offset: offsets.length ? med(offsets.map((q) => q.o)) : 0, offsets };
  }
  /** The mapped line moved onto the road the elevation shows: each vertex shifted along the line's normal by the band
   *  offset measured near it (a running median of five stations, so one driveway does not bend it), never more than
   *  `max` metres, and only where the offsets agree to within a lane. Returns the line unchanged where nothing was measured. */
  function recentre(line, M, max = 5) {
    if (!M || !M.offsets || M.offsets.length < 3) return line; const I = SC.lineIndex(line), os = M.offsets, sm = os.map((q, i) => { const w = os.slice(Math.max(0, i - 2), i + 3).map((x) => x.o).sort((a, b) => a - b); return { s: q.s, o: w[w.length >> 1] }; });
    const spread = (() => { const v = sm.map((q) => q.o).sort((a, b) => a - b); return v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]; })(); if (spread > 3.5) return line;
    const oAt = (s) => { if (s <= sm[0].s) return sm[0].o; for (let i = 1; i < sm.length; i++) if (s <= sm[i].s) return lerp(sm[i - 1].o, sm[i].o, (s - sm[i - 1].s) / (sm[i].s - sm[i - 1].s || 1)); return sm[sm.length - 1].o; };
    return line.map((p, q) => { const a = line[Math.max(0, q - 1)], b = line[Math.min(line.length - 1, q + 1)], dx = b[0] - a[0], dz = b[1] - a[1], h = Math.hypot(dx, dz) || 1, o = clamp(oAt(I.cum[q]), -max, max); return [p[0] + (dz / h) * o, p[1] - (dx / h) * o]; });
  }
  /** A road's parameters held within the prism the ground shows (measurePrism): the travelled way and shoulders no wider
   *  than the measured top, a ditch only where one shows and no deeper than it, the slopes tied off within the ditches, and
   *  the grade line following the existing (built) road surface: no raise, light smoothing, the maximum grade not imposed.
   *  Where no prism shows, the template stands, apart from the grade line. Returns { params, fit } (fit says what changed). */
  function fitToPrism(params, M) {
    const P = { ...params, profile: 'ground', raise: 0, smoothLen: Math.min(params.smoothLen || 40, 20), maxGradePct: Math.max(params.maxGradePct || 10, 25), controls: [] }, fit = { measured: !!(M && M.topWidth), changed: [] };
    if (!M || !M.topWidth) { if (P.ditch !== false) { P.ditch = false; fit.changed.push('no ditch (no prism shows)'); } return { params: P, fit }; }
    const top = M.topWidth, sw = P.surfaceWidth, sh = Math.max(0, P.shoulderWidth);
    if (sw + 2 * sh > top) { const fl = (v) => Math.floor(v * 100) / 100, nsw = fl(Math.max(2.5, Math.min(sw, top))), nsh = fl(Math.max(0, Math.min(sh, (top - nsw) / 2))); if (nsw < sw) fit.changed.push('surface ' + sw + ' → ' + +nsw.toFixed(1) + ' m'); if (nsh < sh) fit.changed.push('shoulders ' + sh + ' → ' + +nsh.toFixed(1) + ' m'); P.surfaceWidth = nsw; P.shoulderWidth = nsh; }
    if (P.ditch !== false) { if (M.ditchDepth < 0.15) { P.ditch = false; fit.changed.push('no ditch (none shows)'); } else if (M.ditchDepth < P.ditchDepth) { const dd2 = Math.floor(M.ditchDepth * 100) / 100; fit.changed.push('ditch ' + P.ditchDepth + ' → ' + dd2 + ' m deep'); P.ditchDepth = dd2; } }
    const tie = Math.max(2, Math.min(P.tieLimit || 30, (M.ditchReach || 0) + 3)); if (tie < (P.tieLimit || 30)) P.tieLimit = +tie.toFixed(1);
    return { params: P, fit };
  }
  /** A candidate as a road operation on a terrain G (its centreline smoothed as a drawn one is, unless keepLine). A loop
   *  (a crescent or a cul-de-sac drawn back on itself) is split into two roads, since a centreline cannot cross itself. */
  function networkOps(G, cands, opt = {}) {
    const ops = [], skipped = [], fitted = [], stamp = Date.now().toString(36);
    cands.forEach((c, i) => {
      let lines = [c.line]; if (SC.selfIntersects(c.line, false) || Math.hypot(c.line[0][0] - c.line[c.line.length - 1][0], c.line[0][1] - c.line[c.line.length - 1][1]) < 1) { const h = Math.floor(c.line.length / 2); lines = h >= 1 ? [c.line.slice(0, h + 1), c.line.slice(h)] : [c.line]; }
      lines.forEach((l, k) => { const pts = prepareCentreline(G, l, { smooth: !opt.keepLine }); let params = { ...DEFAULTS, ...c.params, id: 'ro-' + stamp + '-' + i + (lines.length > 1 ? '-' + k : ''), name: c.name || c.label, source: 'NSRN', roadClass: c.cls };
        let M = null; if (opt.values) { M = measurePrism(G, opt.values, pts); if (M && M.found && Math.abs(M.offset) > 0.75) { const moved = prepareCentreline(G, recentre(pts, M), { smooth: !opt.keepLine }); if (moved.length >= 2 && !SC.selfIntersects(moved, false)) { pts.length = 0; pts.push(...moved); M = measurePrism(G, opt.values, pts) || M; params.recentred = true; } } }
        if (opt.values) { const F = fitToPrism(params, M); params = F.params; params.prism = M && M.topWidth ? { topWidth: +M.topWidth.toFixed(2), ditchDepth: +M.ditchDepth.toFixed(2), offset: +M.offset.toFixed(2) } : null; if (F.fit.changed.length) fitted.push({ name: params.name, changed: F.fit.changed }); }
        const op = { type: 'road', pts, params }, errs = validate(G, op); if (errs.length) skipped.push({ name: params.name, why: errs[0] }); else ops.push(op); });
    });
    return { ops, skipped, fitted };
  }
  function onRoad(results, x, z, pad) { const o = {}; for (const r of results) { const P = r.P, h = P.surfaceWidth / 2 + Math.max(0, P.shoulderWidth) + (pad || 0), b = r.bb || (r.bb = SC.bounds(r.A.line)); if (x < b[0] - h || x > b[2] + h || z < b[1] - h || z > b[3] + h) continue; if (SC.nearLine(r.Lx || (r.Lx = SC.lineIndex(r.A.line)), x, z, o).d <= h) return true; } return false; }

  if (SC && SC.register) SC.register('road', { kind: 'line', label: 'Road', validate, evaluate });
  return { VERSION, DEFAULTS, PRESETS, SURFACES, norm, fmtSta, smoothLine, prepareCentreline, pviProfile, stations, section, validate, evaluate, result, minRadius, profileRows, sectionAt, surfaceStrips, polygons, onRoad, NETWORK_CLASS, networkClass, networkParams, lanesOf, clipToBox, fromNetwork, networkOps, measurePrism, fitToPrism, recentre };
});
