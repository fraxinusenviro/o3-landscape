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
    // the edge: 'shoulder' (rural: shoulders, then ditches or slopes) or 'curb' (urban: gutter pan, curb, a grass strip, a sidewalk)
    edge: 'shoulder', gutterWidth: 0.45, curbHeight: 0.15, curbWidth: 0.15, boulevard: 1.5, sidewalk: 1.5, sidewalkSides: 'both', walkSlopePct: 2,
    flareStart: 0, flareEnd: 0, joinStart: false, joinEnd: false, overlapStart: 0, overlapEnd: 0,
  };
  /** Starting points. Typical values, NOT a standard: local road design guidance governs. */
  const PRESETS = [
    { id: 'resource', label: 'Forest / resource road', context: 'Single lane, gravel, ditched; low speed', params: { surface: 'gravel', surfaceWidth: 4.5, shoulderWidth: 0.3, crossfallPct: 4, ditchDepth: 0.5, cutHV: 1.5, fillHV: 2, maxGradePct: 12, designSpeed: 30, kValue: 4, surfaceThk: 0.15, baseThk: 0.25 } },
    { id: 'rural-gravel', label: 'Rural gravel road', context: 'Two lanes, gravel, ditched', params: { surface: 'gravel', surfaceWidth: 7, shoulderWidth: 0.6, crossfallPct: 4, ditchDepth: 0.7, cutHV: 2, fillHV: 3, maxGradePct: 10, designSpeed: 50, kValue: 8, surfaceThk: 0.15, baseThk: 0.3 } },
    { id: 'rural-paved', label: 'Two-lane paved road', context: 'Rural collector, asphalt with gravel shoulders', params: { surface: 'paved', surfaceWidth: 7.2, shoulderWidth: 1.5, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.9, cutHV: 2, fillHV: 3, maxGradePct: 8, designSpeed: 70, kValue: 15, surfaceThk: 0.1, baseThk: 0.45 } },
    { id: 'driveway', label: 'Driveway / access lane', context: 'Single lane, gravel, shallow ditches', params: { surface: 'gravel', surfaceWidth: 3.5, shoulderWidth: 0.25, crossfallPct: 3, ditchDepth: 0.35, cutHV: 2, fillHV: 2, maxGradePct: 12, designSpeed: 20, kValue: 3, surfaceThk: 0.15, baseThk: 0.2 } },
    { id: 'urban-street', label: 'Urban street, curb and sidewalk', context: 'Two lanes, asphalt, curb and gutter, grass strip, sidewalks both sides', params: { surface: 'paved', surfaceWidth: 6.8, edge: 'curb', gutterWidth: 0.45, curbHeight: 0.15, curbWidth: 0.15, boulevard: 1.5, sidewalk: 1.5, sidewalkSides: 'both', crossfallPct: 2, ditch: false, cutHV: 2, fillHV: 3, maxGradePct: 8, designSpeed: 50, kValue: 8, surfaceThk: 0.1, baseThk: 0.4 } },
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
  const CURB_FACE = 0.04, GUTTER_PCT = 8, ROADWAY = { road: 1, shoulder: 1, gutter: 1, curb: 1, boulevard: 1, sidewalk: 1 };
  const isCurb = (P) => P.edge === 'curb';
  /** Widths outward from the edge of the travelled way on side sg (+1 left): { sh, g, c, b, w } (shoulder; gutter pan, curb
   *  face and top, grass strip, sidewalk). A curb section has no shoulder; a shoulder section none of the rest. */
  function sideParts(P, sg) {
    if (!isCurb(P)) return { sh: Math.max(0, P.shoulderWidth || 0), g: 0, c: 0, b: 0, w: 0 };
    const side = P.sidewalkSides || 'both', walk = side === 'both' || (side === 'left' && sg > 0) || (side === 'right' && sg < 0);
    return { sh: 0, g: Math.max(0, P.gutterWidth || 0), c: CURB_FACE + Math.max(0.05, P.curbWidth || 0.15), b: Math.max(0, P.boulevard || 0), w: walk ? Math.max(0, P.sidewalk || 0) : 0 };
  }
  /** Beyond the travelled way, on side sg: to the EDGE a junction meets (the shoulder edge, or the curb line) and to the HINGE. */
  const edgeOut = (P, sg) => { const q = sideParts(P, sg); return q.sh + q.g; };
  const hingeOut = (P, sg) => { const q = sideParts(P, sg); return q.sh + q.g + q.c + q.b + q.w; };
  const halfMax = (P) => P.surfaceWidth / 2 + Math.max(P.flareStart || 0, P.flareEnd || 0) + Math.max(hingeOut(P, 1), hingeOut(P, -1));
  /** The widening of the travelled way into a junction (a curb return): a quarter circle of radius r tangent to the road's
   *  edge r from its end and to the crossing road's edge at it (its end), so f(end) = r. */
  function flareAt(A, P, s0) { let f = 0; const r1 = P.flareStart || 0, r2 = P.flareEnd || 0, d2 = Math.max(0, A.L - s0 - (P.overlapEnd || 0)), s = Math.max(0, s0 - (P.overlapStart || 0)); // an overlap runs on under the other road at full width
    if (r1 > 0 && s < r1) f = r1 - Math.sqrt(Math.max(0, r1 * r1 - (r1 - s) * (r1 - s)));
    if (r2 > 0 && d2 < r2) f = Math.max(f, r2 - Math.sqrt(Math.max(0, r2 * r2 - (r2 - d2) * (r2 - d2)))); return f; }
  /** The finished surface at offset o (+ left) at chainage s: { z, zone, h, zh }. zone: 'road' (the travelled way, its curb
   *  returns included), 'shoulder' | 'gutter' | 'curb' | 'boulevard' | 'sidewalk' (set exactly, with the road), then beyond
   *  the hinge 'ditch' | 'cut' | 'fill'. h is the hinge's offset on that side, zh its elevation. */
  function section(A, P, s, o, sideCut, sec) {
    const W0 = P.surfaceWidth / 2, W = W0 + flareAt(A, P, s), zc = at(A, A.zc, s), cf = (P.crossfallPct || 0) / 100, ao = Math.abs(o), sg = o >= 0 ? 1 : -1, q = sideParts(P, sg);
    // crowned, or a one-way crossfall falling toward the LEFT or the RIGHT edge (zc is the centreline either way); a curb return holds the edge's level
    const ze = P.crown === 'left' ? zc - cf * W0 * sg : P.crown === 'right' ? zc + cf * W0 * sg : zc - cf * W0;
    let zh, h;
    if (!isCurb(P)) { zh = ze - (P.shoulderSlopePct || 0) / 100 * q.sh; h = W + q.sh; }
    else { const zg = ze - GUTTER_PCT / 100 * q.g, ws = (P.walkSlopePct == null ? 2 : P.walkSlopePct) / 100; zh = zg + Math.max(0, P.curbHeight || 0) + ws * (q.b + q.w); h = W + q.g + q.c + q.b + q.w;
      sec.zg = zg; sec.ztop = zg + Math.max(0, P.curbHeight || 0); }
    sec.h = h; sec.zh = zh;
    if (ao <= W) { sec.zone = 'road'; sec.z = ao > W0 ? ze : P.crown === 'left' ? zc - cf * o : P.crown === 'right' ? zc + cf * o : zc - cf * ao; return sec; }
    let e = ao - W;
    if (!isCurb(P)) { if (e <= q.sh) { sec.zone = 'shoulder'; sec.z = ze - (P.shoulderSlopePct || 0) / 100 * e; return sec; } }
    else { const ws = (P.walkSlopePct == null ? 2 : P.walkSlopePct) / 100;
      if (e <= q.g) { sec.zone = 'gutter'; sec.z = ze - GUTTER_PCT / 100 * e; return sec; } e -= q.g;
      if (e <= q.c) { sec.zone = 'curb'; sec.z = e < CURB_FACE ? sec.zg + (sec.ztop - sec.zg) * e / CURB_FACE : sec.ztop; return sec; } e -= q.c;
      if (e <= q.b) { sec.zone = 'boulevard'; sec.z = sec.ztop + ws * e; return sec; } e -= q.b;
      if (e <= q.w) { sec.zone = 'sidewalk'; sec.z = sec.ztop + ws * (q.b + e); return sec; } }
    e = ao - h;
    if (sideCut) { if (!isCurb(P) && P.ditch !== false && P.ditchDepth > 0) { const dd = P.ditchDepth, fore = dd * Math.max(0.1, P.ditchForeHV), bw = Math.max(0, P.ditchWidth);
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
    if (isCurb(P)) { for (const [k, l] of [['gutterWidth', 'gutter'], ['curbHeight', 'curb height'], ['boulevard', 'grass strip'], ['sidewalk', 'sidewalk']]) if (P[k] < 0) e.push(`The ${l} cannot be negative`); if (P.curbHeight > 0.4) e.push('A curb higher than 0.4 m is a wall, not a curb'); }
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
    const P = norm(op.params), warnings = [], cell = Math.max(G.cx, G.cz), A = stations(G, cur, op.pts, P), sec = {}, nl = {}, lim = P.tieLimit > 0 ? P.tieLimit : 30, h = halfMax(P), curb = isCurb(P);
    // Cut or fill on each side: by the ground just past where a ditch would end (the ditch, then its backslope risen 0.3 m),
    // against the hinge. Rising ground there is a cut; falling ground a fill. Read there rather than at the hinge, the same
    // answer comes from the natural ground and from the road's own result, so re-applying a road converges.
    const cutL = new Uint8Array(A.n), cutR = new Uint8Array(A.n), dL = new Float64Array(A.n), dR = new Float64Array(A.n), dd = !curb && P.ditch !== false ? Math.max(0, P.ditchDepth) : 0;
    const eBeyond = (dd ? dd * Math.max(0.1, P.ditchForeHV) + Math.max(0, P.ditchWidth) : 0) + (dd + 0.3) * Math.max(0.1, P.cutHV);
    for (let i = 0; i < A.n; i++) for (const sg of [1, -1]) { section(A, P, A.s[i], sg * 1e-3, true, sec); const eOut = sec.h + eBeyond, g = SC.sample(G, cur, A.x[i] + A.nx[i] * sg * eOut, A.z[i] + A.nz[i] * sg * eOut); (sg > 0 ? dL : dR)[i] = g - sec.zh; }
    const sL = smoothArr(dL, 2 / A.ds), sR = smoothArr(dR, 2 / A.ds); for (let i = 0; i < A.n; i++) { cutL[i] = sL[i] >= 0 ? 1 : 0; cutR[i] = sR[i] >= 0 ? 1 : 0; }
    let maxD = 0; for (let i = 0; i < A.n; i++) maxD = Math.max(maxD, Math.abs(A.gnd[i] - A.zc[i]) + dd + (curb ? Math.max(0, P.curbHeight || 0) : 0));
    const hvMax = Math.max(P.cutHV, P.fillHV, P.ditchForeHV), b = SC.bounds(A.line), blend = Math.max(0, P.blend || 0);
    const prot = ctx && ctx.protect, ways = [], hEnd = P.surfaceWidth / 2 + Math.max(hingeOut(P, 1), hingeOut(P, -1));
    const R = SC.grow(G, cur, h + lim, h + maxD * hvMax * 1.5 + (dd ? dd * P.ditchForeHV + P.ditchWidth : 0) + 3 * cell, (reach) => {
      const box = SC.boxOf(G, b[0], b[1], b[2], b[3], reach + cell); if (!box) return null; const I = segIndex(A.line, reach + cell, Math.max(4, reach / 2));
      const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = SC.copyBox(G, cur, box), ring = new Uint8Array(out.length); ways.length = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = SC.xOf(G, i), z = SC.zOf(G, j); if (!nearSeg(A, I, x, z, nl) || nl.d > reach) continue;
        // ends stop square at the roadway; an end that meets another road (a junction) stops at its line, with nothing beyond
        if (nl.end && (nl.d > hEnd || (nl.end < 0 ? P.joinStart : P.joinEnd))) continue;
        const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i], q = clamp(Math.round(nl.s / A.ds), 0, A.n - 1), off = nl.side * nl.d;
        section(A, P, nl.s, off, (off >= 0 ? cutL : cutR)[q], sec); const k = j * G.w + i;
        // an earlier road's carriageway is kept: only this road's own travelled way crosses it (the bigger road, laid later, sets the junction)
        if (prot && prot[k] === 2 && sec.zone !== 'road') continue;
        if (sec.zone === 'road') ways.push(k);
        if (ROADWAY[sec.zone]) { out[o] = sec.z; continue; }
        if (sec.zone === 'fill') { if (sec.z > ex + 1e-4) { out[o] = smax(ex, sec.z, blend * 0.5); if (nl.d > reach - 1.5 * cell) ring[o] = 1; } continue; }
        if (sec.z < ex - 1e-4) { out[o] = sec.zone === 'cut' ? smin(ex, sec.z, blend * 0.5) : sec.z; if (nl.d > reach - 1.5 * cell) ring[o] = 1; }
      }
      return { box, out, ring };
    });
    if (!R) return { box: null, warnings: [{ code: 'outside', level: 'geometry', text: 'The road does not touch the terrain.' }] };
    const { box, out, ring } = R; SC.daylightCheck(G, box, cur, out, lim, ring, warnings, 'A side slope'); for (const w of warnings) w.level = 'geometry';
    const res = { A, P, box, cutL, cutR, G, ways: ways.slice() };
    quantities(G, cur, out, box, res);
    checks(G, res, warnings);
    if (CACHE) CACHE.set(op, res);
    const Q = res.q; return { box, out, warnings, ways: ways.slice(), meta: { lengthM: A.L, startElev: A.zc[0], endElev: A.zc[A.n - 1], maxGradePct: res.maxGrade * 100, minRadiusM: res.minR, byZone: Q.byZone, surfacingM3: Q.surfacingM3, baseM3: Q.baseM3, profileMode: A.mode } };
  }
  function quantities(G, cur, out, box, res) {
    const { A, P } = res, [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, cA = G.cx * G.cz, I = segIndex(A.line, 200, 20), nl = {}, sec = {}, byZone = { roadway: { cutM3: 0, fillM3: 0 }, cut: { cutM3: 0, fillM3: 0 }, fill: { cutM3: 0, fillM3: 0 } };
    const bin = 20, nb = Math.max(1, Math.ceil(A.L / bin)), cutB = new Float64Array(nb), fillB = new Float64Array(nb);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = (j - j0) * bw + i - i0, dz = out[o] - cur[j * G.w + i]; if (Math.abs(dz) <= SC.EPS) continue;
      const x = SC.xOf(G, i), z = SC.zOf(G, j), hit = nearSeg(A, I, x, z, nl), k = dz < 0 ? 'cutM3' : 'fillM3', v = Math.abs(dz) * cA; let zone = 'roadway';
      if (hit) { const q = clamp(Math.round(nl.s / A.ds), 0, A.n - 1), off = nl.side * nl.d; section(A, P, nl.s, off, (off >= 0 ? res.cutL : res.cutR)[q], sec); zone = ROADWAY[sec.zone] ? 'roadway' : sec.zone === 'fill' ? 'fill' : 'cut';
        const bI = clamp(Math.floor(nl.s / bin), 0, nb - 1); if (dz < 0) cutB[bI] += v; else fillB[bI] += v; }
      byZone[zone][k] += v; }
    const haul = []; let cum = 0; for (let b = 0; b < nb; b++) { cum += cutB[b] - fillB[b]; haul.push({ s0: b * bin, s1: Math.min(A.L, (b + 1) * bin), cutM3: cutB[b], fillM3: fillB[b], ordinateM3: cum }); }
    const W = P.surfaceWidth, l = sideParts(P, 1), r = sideParts(P, -1), sh = isCurb(P) ? 0 : l.sh, walk = (l.w + r.w) * A.L;
    res.q = { byZone, haul, surfacingM3: W * Math.max(0, P.surfaceThk) * A.L, shoulderM3: 2 * sh * Math.max(0, P.surfaceThk) * A.L, baseM3: (W + 2 * sh + l.g + r.g) * Math.max(0, P.baseThk) * A.L,
      curbM: isCurb(P) ? 2 * A.L : 0, sidewalkM2: walk, sidewalkM3: walk * 0.125, boulevardM2: (l.b + r.b) * A.L,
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
    const h = P.surfaceWidth / 2 + Math.max(edgeOut(P, 1), edgeOut(P, -1)); if (minR < h * 1.2) add('geometry', 'tight', `A curve of radius ${minR.toFixed(1)} m is tighter than the roadway's own half-width: its sections overlap on the inside. Ease the curve.`, minS);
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
  /** The finished road as strips to draw, one per part: [{ zone, side, rows }], each row (one per station, every ds metres)
   *  a list of points across that part { x, z, y, o, s }. Parts: 'road' (the travelled way, its curb returns included),
   *  'shoulder', 'gutter', 'curb' (face and top), 'boulevard', 'sidewalk'. The heights are the section's own, so a curb is
   *  as sharp as it is designed, finer than the terrain grid. */
  function surfaceStrips(res, ds) {
    const A = res.A, P = res.P, W0 = P.surfaceWidth / 2, step = Math.max(1, Math.round((ds || 1) / A.ds)), sec = {}, idx = [];
    for (let i = 0; i < A.n; i += step) idx.push(i); if (idx[idx.length - 1] !== A.n - 1) idx.push(A.n - 1);
    const parts = [{ zone: 'road', side: 0, offs: (W) => [-W, -W0, -W0 * 0.5, 0, W0 * 0.5, W0, W] }];
    for (const sg of [1, -1]) { const q = sideParts(P, sg), seg = [];
      if (q.sh > 0) seg.push(['shoulder', 0, q.sh]);
      if (isCurb(P)) { let a = 0; if (q.g > 0) seg.push(['gutter', a, a + q.g]); a += q.g; seg.push(['curb', a, a + q.c, a + CURB_FACE]); a += q.c; if (q.b > 0) seg.push(['boulevard', a, a + q.b]); a += q.b; if (q.w > 0) seg.push(['sidewalk', a, a + q.w]); }
      for (const [zone, a, b, mid] of seg) parts.push({ zone, side: sg, offs: (W) => (mid != null ? [W + a + 1e-3, W + mid, W + b] : [W + a + 1e-3, W + b]).map((v) => v * sg).sort((u, v) => u - v) }); }
    return parts.map((pt) => ({ zone: pt.zone, side: pt.side, rows: idx.map((i) => { const W = W0 + flareAt(A, P, A.s[i]);
      return pt.offs(W).map((o) => { /* the same points in every row (a part without a curb return repeats its edge), so the rows make a grid */ section(A, P, A.s[i], o, true, sec); return { x: A.x[i] + A.nx[i] * o, z: A.z[i] + A.nz[i] * o, y: sec.z, o, s: A.s[i] }; }); }) }));
  }
  /** Does the travelled way of a road (its curb returns included, pad metres more) cover the point? { s, d, side } or null. */
  function covers(res, x, z, pad) {
    const A = res.A, P = res.P, b = res.bb || (res.bb = SC.bounds(A.line)), m = P.surfaceWidth / 2 + Math.max(P.flareStart || 0, P.flareEnd || 0) + (pad || 0);
    if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) return null;
    const I = res.Iw || (res.Iw = segIndex(A.line, m + 2, Math.max(4, m))), o = {}; if (!nearSeg(A, I, x, z, o) || o.end) return null;
    return o.d <= P.surfaceWidth / 2 + flareAt(A, P, o.s) + (pad || 0) ? { s: o.s, d: o.d, side: o.side } : null;
  }
  /** Polygons in local metres: the travelled way and the roadway to the hinge. */
  function polygons(res) { const A = res.A, P = res.P, W0 = P.surfaceWidth / 2, step = Math.max(1, Math.round(1 / A.ds)), ix = []; for (let i = 0; i < A.n; i += step) ix.push(i); if (ix[ix.length - 1] !== A.n - 1) ix.push(A.n - 1);
    const ring = (wl, wr) => { const L = [], R = []; for (const i of ix) { const f = flareAt(A, P, A.s[i]); L.push([A.x[i] + A.nx[i] * (W0 + f + wl), A.z[i] + A.nz[i] * (W0 + f + wl)]); R.push([A.x[i] - A.nx[i] * (W0 + f + wr), A.z[i] - A.nz[i] * (W0 + f + wr)]); } const p = L.concat(R.reverse()); p.push(p[0]); return p; };
    return { way: ring(0, 0), roadway: ring(hingeOut(P, 1), hingeOut(P, -1)) }; }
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
  /** The classes an urban street section (curb and gutter, grass strip, sidewalks) is offered for: paved streets, not highways, ramps, driveways or trails. */
  const STREET_CLASSES = { AR: 1, CO: 1, LO: 1, LC: 1, SL: 1 };
  const URBAN_EDGE = { edge: 'curb', gutterWidth: 0.45, curbHeight: 0.15, curbWidth: 0.15, boulevard: 1.5, sidewalk: 1.5, sidewalkSides: 'both', walkSlopePct: 2, ditch: false, shoulderWidth: 0 };
  function networkParams(r, base, edge) {
    const k = networkClass(r), C = NETWORK_CLASS[k], p = { ...(base || C.params) }, ln = lanesOf(r), paved = !(r && r.paved === false);
    if (!base && edge === 'curb' && STREET_CLASSES[k] && paved) Object.assign(p, URBAN_EDGE, k === 'SL' ? { sidewalkSides: 'none', boulevard: 0 } : {});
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
  /** Join the pieces of one road (the map splits a road at every junction and every change of attribute). Where two
   *  pieces alone meet, they join when they are the same road (class, name, surface and lanes alike). Where three or more
   *  meet (a junction), the THROUGH road joins across it: the two pieces sharing a name, else, unnamed, the two of a class
   *  that run straightest on (turning less than 35°); the others are side roads that end there. */
  function joinPieces(items, tol) {
    const key = (p) => Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol), nodes = new Map(), same = (a, b) => a.cls === b.cls && a.name === b.name && a.paved === b.paved && lanesOf(a) === lanesOf(b);
    items.forEach((it, k) => { for (const e of [0, 1]) { const q = key(e ? it.line[it.line.length - 1] : it.line[0]); if (!nodes.has(q)) nodes.set(q, []); nodes.get(q).push({ k, e }); } });
    // the direction a piece leaves a node in
    const away = (it, e) => { const L = it.line, n = L.length, a = e ? L[n - 1] : L[0]; let b = e ? L[n - 2] : L[1]; for (let q = 2; q < n && Math.hypot(b[0] - a[0], b[1] - a[1]) < 8; q++) b = e ? L[n - 1 - q] : L[q]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const partner = new Map(), link = (x, y) => { partner.set(x.k + ':' + x.e, y); partner.set(y.k + ':' + y.e, x); };
    for (const ends of nodes.values()) {
      if (ends.length < 2) continue;
      if (ends.length === 2) { const [x, y] = ends; if (x.k !== y.k && same(items[x.k], items[y.k])) link(x, y); continue; }
      const named = new Map(); for (const x of ends) { const it = items[x.k]; if (!it.name) continue; const g = it.name + '|' + it.cls; if (!named.has(g)) named.set(g, []); named.get(g).push(x); }
      let done = false; for (const g of named.values()) if (g.length === 2 && g[0].k !== g[1].k && same(items[g[0].k], items[g[1].k])) { link(g[0], g[1]); done = true; }
      if (done) continue;
      let best = null; for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) { const x = ends[a], y = ends[b], A = items[x.k], B = items[y.k]; if (x.k === y.k || !same(A, B)) continue;
        const u = away(A, x.e), v = away(B, y.e), turn = Math.acos(clamp(-(u[0] * v[0] + u[1] * v[1]), -1, 1)); if (turn < 35 * Math.PI / 180 && (!best || turn < best.t)) best = { x, y, t: turn }; }
      if (best) link(best.x, best.y);
    }
    const used = new Uint8Array(items.length), out = [];
    for (let k = 0; k < items.length; k++) { if (used[k]) continue;
      // walk to one end of the chain, then along it
      let cur = { k, e: 0 }, guard = 0; while (partner.has(cur.k + ':' + cur.e) && guard++ < items.length) { const p2 = partner.get(cur.k + ':' + cur.e); if (p2.k === k) break; cur = { k: p2.k, e: 1 - p2.e }; }
      let line = [], at = cur; guard = 0;
      while (at && !used[at.k] && guard++ <= items.length) { used[at.k] = 1; const L = items[at.k].line, seg = at.e === 0 ? L.slice() : L.slice().reverse(); line = line.length ? line.concat(seg.slice(1)) : seg; const nx = partner.get(at.k + ':' + (1 - at.e)); at = nx ? { k: nx.k, e: nx.e } : null; }
      out.push({ ...items[cur.k], line });
    }
    return out;
  }
  const touchesOther = (c, all) => c.lengthM >= 8 && all.some((o) => o !== c && [c.line[0], c.line[c.line.length - 1]].some((p) => SC.nearLine(SC.lineIndex(o.line), p[0], p[1], {}).d < 1));
  /** Where a lesser road crosses another (both run on through the crossing), split the lesser one there, so each piece
   *  ends on the other and is given a junction like any side road. */
  function splitCrossings(cands) {
    const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-9) return null; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null; };
    let list = cands.slice(), changed = true, guard = 0;
    while (changed && guard++ < 50) { changed = false;
      outer: for (let a = 0; a < list.length; a++) for (let b = 0; b < list.length; b++) { if (a === b) continue; const A = list[a], B = list[b];
        if (A.rank > B.rank || (A.rank === B.rank && A.lengthM >= B.lengthM)) continue; // A is the lesser road
        const LA = SC.lineIndex(A.line), LB = SC.lineIndex(B.line);
        for (let i = 0; i + 1 < A.line.length; i++) for (let j = 0; j + 1 < B.line.length; j++) { const t = segX(A.line[i], A.line[i + 1], B.line[j], B.line[j + 1]); if (t == null) continue;
          const sA = LA.cum[i] + t * (LA.cum[i + 1] - LA.cum[i]), sB = LB.cum[j] + (Math.hypot(A.line[i][0] + t * (A.line[i + 1][0] - A.line[i][0]) - B.line[j][0], A.line[i][1] + t * (A.line[i + 1][1] - A.line[i][1]) - B.line[j][1]));
          if (sA < 3 || sA > LA.L - 3 || sB < 3 || sB > LB.L - 3) continue; // a crossing at an end is a junction already
          const P = SC.pointAt(LA, sA), p1 = A.line.slice(0, i + 1).concat([P]), p2 = [P].concat(A.line.slice(i + 1));
          list.splice(a, 1, { ...A, line: p1, lengthM: sA }, { ...A, line: p2, lengthM: LA.L - sA }); changed = true; break outer; } }
    }
    return list;
  }
  /** Mapped road lines (metres, as the GIS layer reads them: { line, name, cls, desc, paved }) as road designs on a
   *  terrain W × D: clipped to the terrain less a margin, joined, too-short pieces dropped, each given its class's template.
   *  Returns candidates (not yet operations): { line, name, cls, label, rank, lengthM, params }, lowest rank first (a
   *  later road sets the roadway where two cross, so the bigger road wins the junction). */
  function fromNetwork(roads, W, D, opt = {}) {
    const m = opt.margin == null ? 4 : opt.margin, minLen = opt.minLength == null ? 20 : opt.minLength, b = [-W / 2 + m, -D / 2 + m, W / 2 - m, D / 2 - m], pieces = [];
    for (const r of roads || []) { if (!r || !r.line || r.line.length < 2) continue; const cls = networkClass(r);
      for (const l of clipToBox(r.line, b)) pieces.push({ line: l, name: r.name || '', cls, paved: r.paved !== false, desc: r.desc || '' }); }
    let out = [];
    for (const p of joinPieces(pieces, 0.5)) { const L = SC.lineIndex(p.line).L, C = NETWORK_CLASS[p.cls];
      out.push({ line: p.line, name: p.name, cls: p.cls, desc: p.desc, label: C.label, rank: C.rank, lengthM: L, paved: p.paved, params: networkParams(p, opt.params, opt.edge) }); }
    out = splitCrossings(out).filter((c) => c.lengthM >= minLen || touchesOther(c, out));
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
    const top = M.topWidth, fl = (v) => Math.floor(v * 100) / 100;
    if (isCurb(P)) { // a street: the flat band takes in the sidewalks and grass strips; what does not fit gives way, the grass first
      const sides = () => hingeOut(P, 1) + hingeOut(P, -1), nWalk = (P.sidewalkSides === 'both' ? 2 : P.sidewalkSides === 'none' ? 0 : 1);
      if (P.surfaceWidth + sides() > top && P.boulevard > 0) { const over = P.surfaceWidth + sides() - top, nb = fl(Math.max(0, P.boulevard - over / 2)); if (nb < P.boulevard) { fit.changed.push('grass strip ' + P.boulevard + ' → ' + nb + ' m'); P.boulevard = nb; } }
      if (P.surfaceWidth + sides() > top && nWalk && P.sidewalk > 0) { const over = P.surfaceWidth + sides() - top, nw = fl(Math.max(0, P.sidewalk - over / nWalk)); fit.changed.push(nw > 0 ? 'sidewalk ' + P.sidewalk + ' → ' + nw + ' m' : 'no sidewalk (no room)'); P.sidewalk = nw; }
      if (P.surfaceWidth + sides() > top) { const nsw = fl(Math.max(2.5, top - sides())); if (nsw < P.surfaceWidth) { fit.changed.push('surface ' + P.surfaceWidth + ' → ' + nsw + ' m'); P.surfaceWidth = nsw; } }
      P.ditch = false; const tie = Math.max(2, Math.min(P.tieLimit || 30, 4)); P.tieLimit = tie; return { params: P, fit };
    }
    const sw = P.surfaceWidth, sh = Math.max(0, P.shoulderWidth);
    if (sw + 2 * sh > top) { const nsw = fl(Math.max(2.5, Math.min(sw, top))), nsh = fl(Math.max(0, Math.min(sh, (top - nsw) / 2))); if (nsw < sw) fit.changed.push('surface ' + sw + ' → ' + +nsw.toFixed(1) + ' m'); if (nsh < sh) fit.changed.push('shoulders ' + sh + ' → ' + +nsh.toFixed(1) + ' m'); P.surfaceWidth = nsw; P.shoulderWidth = nsh; }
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
      lines.forEach((l, k) => { const pts = prepareCentreline(G, l, { smooth: !opt.keepLine }); let params = { ...DEFAULTS, ...c.params, id: 'ro-' + stamp + '-' + i + (lines.length > 1 ? '-' + k : ''), name: c.name || c.label, source: 'NSRN', roadClass: c.cls, roadRank: c.rank };
        let M = null; if (opt.values) { M = measurePrism(G, opt.values, pts); if (M && M.found && Math.abs(M.offset) > 0.75) { const moved = prepareCentreline(G, recentre(pts, M), { smooth: !opt.keepLine }); if (moved.length >= 2 && !SC.selfIntersects(moved, false)) { pts.length = 0; pts.push(...moved); M = measurePrism(G, opt.values, pts) || M; params.recentred = true; } } }
        if (opt.values) { const F = fitToPrism(params, M); params = F.params; params.prism = M && M.topWidth ? { topWidth: +M.topWidth.toFixed(2), ditchDepth: +M.ditchDepth.toFixed(2), offset: +M.offset.toFixed(2) } : null; if (F.fit.changed.length) fitted.push({ name: params.name, changed: F.fit.changed }); }
        const op = { type: 'road', pts, params }, errs = validate(G, op); if (errs.length) skipped.push({ name: params.name, why: errs[0] }); else ops.push(op); });
    });
    const joins = opt.junctions === false ? [] : joinRoads(G, ops);
    return { ops: ops.filter((o) => validate(G, o).length === 0), skipped: skipped.concat(ops.filter((o) => validate(G, o).length).map((o) => ({ name: o.params.name, why: 'too short once cut back to the road it joins' }))), fitted, joins };
  }
  /** Curb-return radius by class (m): a quarter circle the side road widens into where it meets another. */
  const returnRadius = (P) => { const k = P.roadClass; return k === 'TR' ? 0 : k === 'DR' ? 3 : P.surface !== 'paved' ? 4 : k === 'EX' || k === 'FW' || k === 'AR' || k === 'RP' ? 9 : k === 'CO' || k === 'LC' ? 7.5 : 6; };
  /** Junctions among road operations: where one road ENDS on another (the other running through, or bigger), its
   *  centreline is cut back to the other's edge (the curb line, or the shoulder edge) and it is given a curb return
   *  there, and its end is marked a join (no square cap over the other road). Two roads of one rank meeting end to end
   *  (a corner) are left as they are. Changes the operations in place; returns [{ road, onto, end, r }]. */
  function joinRoads(G, ops) {
    const out = [], Ls = ops.map((o) => SC.lineIndex(o.pts)), rank = (o) => o.params.roadRank ?? 3;
    for (let a = 0; a < ops.length; a++) for (const e of [0, 1]) {
      const A = ops[a], pts = A.pts; if (pts.length < 2) continue; const P0 = e ? pts[pts.length - 1] : pts[0];
      let best = null;
      for (let b = 0; b < ops.length; b++) { if (b === a) continue; const B = ops[b], n = SC.nearLine(Ls[b], P0[0], P0[1], {}), reach = B.params.surfaceWidth / 2 + Math.max(edgeOut(B.params, 1), edgeOut(B.params, -1)) + 3;
        if (n.d > reach) continue; const atEnd = n.s < 1.5 || n.s > Ls[b].L - 1.5;
        if (atEnd && rank(B) <= rank(A)) continue; // a corner, or a lesser road: not a road this one ends on
        if (!best || n.d < best.d) best = { b, d: n.d, side: n.side }; }
      if (!best) continue; const B = ops[best.b], LB = Ls[best.b], cut = B.params.surfaceWidth / 2 + Math.max(edgeOut(B.params, 1), edgeOut(B.params, -1));
      // walk back from the end until the line is `cut` from the other road's centreline
      const L = SC.lineIndex(pts); let s0 = e ? L.L : 0, sIn = null; const dir = e ? -1 : 1;
      for (let s = s0; e ? s >= 0 : s <= L.L; s += dir * 0.25) { const p = SC.pointAt(L, s); if (SC.nearLine(LB, p[0], p[1], {}).d >= cut) { sIn = s; break; } }
      if (sIn == null) continue;
      // the end runs on under the other road, far enough that a skewed meeting leaves no gap at its acute corner (the other road, laid later, covers it)
      const pa = SC.pointAt(L, sIn), pb = SC.pointAt(L, clamp(sIn + dir * 1, 0, L.L)), ta = [pb[0] - pa[0], pb[1] - pa[1]], nB = SC.nearLine(LB, pa[0], pa[1], {}), qb = SC.pointAt(LB, Math.min(LB.L, nB.s + 1)), qa = SC.pointAt(LB, Math.max(0, nB.s - 1));
      const tb = [qb[0] - qa[0], qb[1] - qa[1]], c = Math.abs(ta[0] * tb[0] + ta[1] * tb[1]) / ((Math.hypot(...ta) * Math.hypot(...tb)) || 1), half = A.params.surfaceWidth / 2 + returnRadius(A.params);
      const ov = clamp(0.5 + half * c / Math.max(0.2, Math.sqrt(1 - c * c)), 0.5, Math.max(0.5, cut - 0.5)), sEnd = clamp(sIn - dir * ov, 0, L.L);
      const keep = e ? [0, sEnd] : [sEnd, L.L]; if (keep[1] - keep[0] - ov < 3 * Math.max(G.cx, G.cz)) continue;
      const np = [SC.pointAt(L, keep[0])]; for (let q = 0; q < pts.length; q++) if (L.cum[q] > keep[0] + 0.05 && L.cum[q] < keep[1] - 0.05) np.push(pts[q]); np.push(SC.pointAt(L, keep[1]));
      A.pts = np.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]); Ls[a] = SC.lineIndex(A.pts);
      const r = Math.min(returnRadius(A.params), Math.max(0, (keep[1] - keep[0] - ov) / 3));
      if (e) { A.params.joinEnd = true; A.params.flareEnd = +r.toFixed(2); A.params.overlapEnd = +ov.toFixed(2); } else { A.params.joinStart = true; A.params.flareStart = +r.toFixed(2); A.params.overlapStart = +ov.toFixed(2); }
      out.push({ road: A.params.name, onto: B.params.name, end: e ? 'end' : 'start', r, a: A, b: B });
    }
    // every road is laid before the roads it ends on, so the road it meets is laid over its overlap and sets the junction
    const level = new Map(ops.map((o) => [o, 0])); for (let it = 0; it < 8; it++) for (const j of out) level.set(j.b, Math.max(level.get(j.b), level.get(j.a) + 1));
    const order = ops.map((o, i) => [o, i]).sort((x, y) => level.get(x[0]) - level.get(y[0]) || x[1] - y[1]).map((x) => x[0]); ops.splice(0, ops.length, ...order);
    return out.map(({ a, b, ...rest }) => rest);
  }
  function onRoad(results, x, z, pad) { const o = {}; for (const r of results) { const P = r.P, h = halfMax(P) + (pad || 0), b = r.bb || (r.bb = SC.bounds(r.A.line)); if (x < b[0] - h || x > b[2] + h || z < b[1] - h || z > b[3] + h) continue; if (SC.nearLine(r.Lx || (r.Lx = SC.lineIndex(r.A.line)), x, z, o).d <= h) return true; } return false; }

  if (SC && SC.register) SC.register('road', { kind: 'line', label: 'Road', validate, evaluate });
  return { VERSION, DEFAULTS, PRESETS, SURFACES, norm, fmtSta, smoothLine, prepareCentreline, pviProfile, stations, section, validate, evaluate, result, minRadius, profileRows, sectionAt, surfaceStrips, covers, sideParts, edgeOut, hingeOut, flareAt, isCurb, polygons, onRoad, NETWORK_CLASS, STREET_CLASSES, URBAN_EDGE, networkClass, networkParams, lanesOf, clipToBox, fromNetwork, networkOps, joinRoads, splitCrossings, measurePrism, fitToPrism, recentre };
});
