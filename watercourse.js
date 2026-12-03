/* OZONE Terrain & Vegetation Engine — the watercourse design engine (HRDEMWatercourse). Dependency: sculpt.js (HRDEMSculpt).
 * No DOM, no WebGL.
 *
 * A WATERCOURSE is one Earthworks operation (type 'watercourse'): a centreline drawn UPSTREAM → DOWNSTREAM and a parametric
 * design held on it. It is evaluated like every other operation — against the surface the operations before it left, never
 * written into the source — so it replays, undoes, persists, exports and is volumed exactly as a pad or a berm is. What it
 * adds is the channel as a SYSTEM, every part kept in channel-relative coordinates (STATION s, metres along the centreline
 * from its upstream end, and OFFSET o, metres to the LEFT bank looking downstream; negative is the right bank):
 *
 *   cross-section  a template (trapezoid · U · V · rectangular · compound · user-defined control points) with bankfull width
 *                  and depth, a bank slope each side (H:V), thalweg offset, bed curvature, an optional low-flow channel and
 *                  floodplain benches. `sections` are stops along the reach; between them every number is interpolated.
 *   profile        the THALWEG (lowest point of each section): a depth below the lower bank top, a constant grade, control
 *                  points (the profile editor's), or the existing bed. With `fall` the base profile never rises downstream.
 *   morphology     units on station ranges — pool, riffle, run, glide, step–pool — each a parametric change to the thalweg,
 *                  the section's width, curvature and thalweg offset. Pools and steps may make the bed rise downstream;
 *                  that is INTENDED there and reported as an error-free advisory, while a rise anywhere else is reported.
 *   substrate      compositional mixtures by class (normalised to 100 %), on the whole bed, per unit, or on patches.
 *   hydraulics     LEVEL 2, indicative: normal depth by Manning's equation at each station on the section the design
 *                  actually leaves (floodplain included), the energy slope taken as the reach-averaged bed slope, and
 *                  pools held level behind the next control downstream. Depth, velocity, Froude number, shear stress and
 *                  a Shields mobility check, each with the assumption it rests on. NOT a step-backwater or 2D solution.
 *
 * REPLACE, NOT ACCUMULATE. Inside the bankfull channel the surface is SET to the section (cut or fill); benches and the
 * tie-in slopes above the bank only cut. Evaluating the same design on its own result changes nothing, so repeated edits
 * converge on the design rather than digging further.
 *
 * DEPENDENCIES. Terrain-affecting parameters (centreline, sections, profile, morphology, tie-in) need the surface to be
 * evaluated again; hydraulic inputs (discharge, roughness, scenario) and substrate do not: `hydraulics()` and the substrate
 * functions run on a cached evaluation (`result(op)`), so a change of flow does not trigger terrain or drainage work.
 *
 * UNITS. Metres; elevations in the source's vertical unit (taken as metres); discharge m³/s; shear stress N/m².
 */
(function (root, factory) {
  const SC = typeof module === 'object' && module.exports ? require('./sculpt.js') : root.HRDEMSculpt;
  const m = factory(SC);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMWatercourse = m;
})(typeof self !== 'undefined' ? self : this, function (SC) {
  'use strict';
  const VERSION = '1.0.0';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / ((b - a) || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const G_ACC = 9.81, RHO = 1000, RHO_S = 2650;

  /* ================================================================ the design's parameters */
  const TEMPLATES = { trapezoid: 'Trapezoidal', u: 'U-shaped (parabolic)', v: 'V-shaped', rect: 'Rectangular', compound: 'Compound (low-flow channel and benches)', custom: 'User-defined (control points)' };
  const DEFAULTS = {
    name: 'Watercourse', template: 'trapezoid', bankfullWidth: 3, bankfullDepth: 0.6, leftHV: 1.5, rightHV: 1.5, asym: 0, bedCurve: 0.35,
    lowFlowWidth: 0, lowFlowDepth: 0.15, benchWidth: 0, benchHeight: 0, custom: [[-1, 1], [-0.45, 0.25], [0, 0], [0.45, 0.25], [1, 1]],
    profile: 'depth', gradePct: 1, zStart: null, controls: [], fall: true, minGradePct: null, maxGradePct: null,
    tie: 'slope', tieHV: null, tieLimit: 15, blend: 1, sections: [], units: [], substrate: [],
    bedMix: { gravel: 50, cobble: 25, sand: 20, silt: 5 }, bankMix: { sand: 30, silt: 40, clay: 15, organic: 15 },
    scenario: 'normal', Q: null, n: 0.04, nMode: 'manual', accept: [], seed: 1,
  };
  const SECTION_KEYS = ['bankfullWidth', 'bankfullDepth', 'leftHV', 'rightHV', 'asym', 'bedCurve', 'lowFlowWidth', 'lowFlowDepth', 'benchWidth', 'benchHeight'];
  const norm = (p) => ({ ...DEFAULTS, ...(p || {}) });

  /* Morphological units. Lengths are metres along the reach; depths metres. `defaults` are starting points to be changed. */
  const UNITS = {
    pool: { label: 'Pool', code: 0, defaults: { depth: 0.45, entry: 0.3, exit: 0.25, widen: 0.12, thalwegOffset: 0, curve: 0.8 } },
    riffle: { label: 'Riffle', code: 2, defaults: { crest: 0.12, entry: 0.25, exit: 0.35, widen: 0.08, curve: 0.05 } },
    run: { label: 'Run', code: 1, defaults: { depth: 0.08, entry: 0.2, exit: 0.2, widen: 0, curve: 0.3 } },
    glide: { label: 'Glide', code: 4, defaults: { depth: 0.12, entry: 0.3, exit: 0.3, widen: 0.04, curve: 0.15 } },
    step: { label: 'Step–pool', code: 3, defaults: { spacing: 4, poolDepth: 0.25, poolLength: 0.45, crestWidth: 0.6 } },
  };
  /* Substrate classes and the particle sizes they stand for (mm, intermediate axis; Wentworth). Bedrock, organic detritus
   * and peat have no particle size: they are reported as shares and left out of the grain-size statistics. */
  const CLASSES = [['bedrock', 'Bedrock', null], ['boulder', 'Boulder', [256, 4096]], ['cobble', 'Cobble', [64, 256]], ['gravel', 'Pebble and gravel', [2, 64]], ['sand', 'Sand', [0.0625, 2]],
    ['silt', 'Silt', [0.0039, 0.0625]], ['clay', 'Clay', [0.0001, 0.0039]], ['organic', 'Organic detritus', null], ['peat', 'Peat', null]];
  const CLASS = Object.fromEntries(CLASSES.map(([k, l, r]) => [k, { label: l, range: r }]));
  const UNIT_MIX = { pool: { gravel: 35, sand: 35, silt: 15, organic: 15 }, riffle: { cobble: 45, gravel: 40, boulder: 5, sand: 10 }, run: { gravel: 50, cobble: 25, sand: 25 }, glide: { gravel: 35, sand: 45, silt: 20 }, step: { boulder: 45, cobble: 35, gravel: 20 } };

  /** Starting points for a reach, with what they are for. They are NOT design standards: check them against the site. */
  const PRESETS = [
    { id: 'incised-forest', label: 'Incised forest stream', context: 'Small forested headwater, cohesive banks; Atlantic Canada till uplands', params: { template: 'trapezoid', bankfullWidth: 2.5, bankfullDepth: 0.55, leftHV: 0.8, rightHV: 1, bedCurve: 0.4, bedMix: { cobble: 35, gravel: 40, sand: 15, organic: 10 } } },
    { id: 'low-meander', label: 'Low-gradient meandering stream', context: 'Valley-floor stream under ~0.5 % with a connected floodplain', params: { template: 'u', bankfullWidth: 4.5, bankfullDepth: 0.7, leftHV: 2.5, rightHV: 2.5, bedCurve: 0.5, gradePct: 0.3, bedMix: { gravel: 30, sand: 45, silt: 15, organic: 10 } } },
    { id: 'step-pool', label: 'Step–pool headwater', context: 'Steep confined channel, roughly 3–8 % (indicative range)', params: { template: 'trapezoid', bankfullWidth: 2.2, bankfullDepth: 0.5, leftHV: 1, rightHV: 1, bedCurve: 0.2, bedMix: { boulder: 30, cobble: 40, gravel: 25, sand: 5 } } },
    { id: 'organic-wetland', label: 'Organic wetland channel', context: 'Peatland or fen channel; low banks, fine and organic bed', params: { template: 'u', bankfullWidth: 1.6, bankfullDepth: 0.5, leftHV: 0.6, rightHV: 0.6, bedCurve: 0.6, gradePct: 0.1, bedMix: { peat: 40, organic: 35, silt: 25 }, bankMix: { peat: 70, organic: 30 } } },
    { id: 'floodplain-bench', label: 'Floodplain reconnection bench', context: 'Incised channel given benches at bankfull so higher flows spread', params: { template: 'compound', bankfullWidth: 3.5, bankfullDepth: 0.6, leftHV: 1.5, rightHV: 1.5, benchWidth: 4, benchHeight: 0, lowFlowWidth: 1.2, lowFlowDepth: 0.15 } },
    { id: 'fish-habitat', label: 'Constructed fish-habitat channel', context: 'Constructed channel with a low-flow thalweg for passage at low flow', params: { template: 'compound', bankfullWidth: 3, bankfullDepth: 0.65, leftHV: 2, rightHV: 2, lowFlowWidth: 1, lowFlowDepth: 0.2, bedCurve: 0.2, bedMix: { cobble: 40, gravel: 45, sand: 15 } } },
  ];

  /* ================================================================ geometry */
  function resample(pts, ds) {
    const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
    for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue; let t = ds - carry;
      while (t <= L + 1e-9) { out.push([lerp(a[0], b[0], t / L), lerp(a[1], b[1], t / L)]); t += ds; } carry = L - (t - ds); }
    const last = pts[pts.length - 1], l = out[out.length - 1]; if (Math.hypot(last[0] - l[0], last[1] - l[1]) > ds * 0.25) out.push([last[0], last[1]]); else out[out.length - 1] = [last[0], last[1]];
    return out;
  }
  /** Chaikin corner-cutting: a freehand or clicked line made smooth for a centreline (ends kept). */
  function smoothLine(pts, times = 2) { for (let it = 0; it < times; it++) { if (pts.length < 3) return pts; const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; }
  const smoothArr = (a, r) => { r = Math.round(r); if (r < 1) return Float64Array.from(a); const n = a.length, o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += a[k]; c++; } o[i] = s / c; } return o; };
  /** A centreline ready for the engine: smoothed, thinned, upstream first (by the surface, unless `keepDirection`). */
  function prepareCentreline(G, cur, pts, opt = {}) {
    let p = pts.map((q) => [q[0], q[1]]).filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.05);
    if (p.length < 2) return p;
    if (opt.smooth !== false) p = SC.simplify(smoothLine(resample(p, Math.max(0.5, Math.min(G.cx, G.cz))), 2), opt.tol || 0.12);
    if (!opt.keepDirection) { const za = SC.sample(G, cur, p[0][0], p[0][1]), zb = SC.sample(G, cur, p[p.length - 1][0], p[p.length - 1][1]); if (za < zb) p.reverse(); }
    return p.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]);
  }

  /* ================================================================ stations along the reach */
  // Interpolate a station parameter: stops [{ s, key: value }] that carry the key, else the reach's value.
  function stopFn(P, key) { const st = (P.sections || []).filter((q) => num(q[key]) && num(q.s)).sort((a, b) => a.s - b.s), base = P[key];
    if (!st.length) return () => base; return (s) => { if (s <= st[0].s) return st[0][key]; for (let q = 1; q < st.length; q++) if (s <= st[q].s) return lerp(st[q - 1][key], st[q][key], (s - st[q - 1].s) / Math.max(1e-9, st[q].s - st[q - 1].s)); return st[st.length - 1][key]; }; }
  // A unit's shape along its range: rises over the entry share, holds, falls over the exit share.
  const unitShape = (u, s) => { if (s < u.s0 || s > u.s1) return 0; const L = Math.max(1e-6, u.s1 - u.s0), t = (s - u.s0) / L, a = clamp(u.entry ?? 0.25, 0.01, 0.95), b = clamp(u.exit ?? 0.25, 0.01, 0.95); return sstep(0, a, t) * (1 - sstep(1 - b, 1, t)); };

  /**
   * Everything the section needs at every station, before the surface is touched: geometry, the ground, the base profile,
   * the morphology. `cur` is the surface the operation is applied to.
   */
  function stations(G, cur, pts, P) {
    const cell = Math.min(G.cx, G.cz), ds = clamp(cell * 0.5, 0.25, 1), line = resample(pts, ds), n = line.length, L = SC.lineIndex(line).L;
    const A = { n, ds, L, line, s: new Float64Array(n), x: new Float64Array(n), z: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n), nx: new Float64Array(n), nz: new Float64Array(n), k: new Float64Array(n) };
    let acc = 0; for (let i = 0; i < n; i++) { if (i) acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); A.s[i] = acc; A.x[i] = line[i][0]; A.z[i] = line[i][1];
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; A.tx[i] = (b[0] - a[0]) / l; A.tz[i] = (b[1] - a[1]) / l;
      A.nx[i] = A.tz[i]; A.nz[i] = -A.tx[i]; } // LEFT looking downstream (x east, z south): sculpt.nearLine's + side
    const w = Math.max(1, Math.round(2 / ds)); for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w), cr = A.tx[a] * A.tz[b] - A.tz[a] * A.tx[b], dot = A.tx[a] * A.tx[b] + A.tz[a] * A.tz[b]; A.k[i] = Math.atan2(cr, dot) / Math.max(1e-6, A.s[b] - A.s[a]); }
    // section parameters along the reach
    for (const key of SECTION_KEYS) { const f = stopFn(P, key); A[key] = new Float64Array(n); for (let i = 0; i < n; i++) A[key][i] = Math.max(key === 'asym' ? -0.9 : 0, num(f(A.s[i])) ? f(A.s[i]) : 0); }
    { const fa = stopFn(P, 'asym'); for (let i = 0; i < n; i++) A.asym[i] = clamp(fa(A.s[i]) || 0, -0.9, 0.9); }
    // the ground: on the centreline, and at the two bank tops (the lower one is where a bankfull channel spills)
    A.gnd = new Float64Array(n); const top = new Float64Array(n), thal = new Float64Array(n);
    // The bank-top reference is read just OUTSIDE the bankfull top and any bench (1.5 cells out), so a design evaluated on
    // its own result reads the same banks and does not dig deeper: re-applying it converges.
    for (let i = 0; i < n; i++) { const h = A.bankfullWidth[i] / 2, hr = h + A.benchWidth[i] + 1.5 * Math.max(G.cx, G.cz); A.gnd[i] = SC.sample(G, cur, A.x[i], A.z[i]);
      const zl = SC.sample(G, cur, A.x[i] + A.nx[i] * hr, A.z[i] + A.nz[i] * hr), zr = SC.sample(G, cur, A.x[i] - A.nx[i] * hr, A.z[i] - A.nz[i] * hr); top[i] = Math.min(zl, zr);
      let lo = Infinity; for (let o = -h; o <= h + 1e-9; o += Math.max(0.2, h / 8)) { const v = SC.sample(G, cur, A.x[i] + A.nx[i] * o, A.z[i] + A.nz[i] * o); if (v < lo) lo = v; } thal[i] = lo; }
    const medBW = [...A.bankfullWidth].sort((a, b) => a - b)[n >> 1] || 1;
    A.ref = smoothArr(top, Math.max(3, 2 * medBW + 2) / ds / 2);
    // the base profile (the thalweg before morphology)
    const base = new Float64Array(n); let mode = P.profile; const ctl = (P.controls || []).filter((c) => num(c.s) && num(c.z)).sort((a, b) => a.s - b.s);
    if (mode === 'controls' && ctl.length < 2) mode = 'depth';
    for (let i = 0; i < n; i++) { const s = A.s[i];
      if (mode === 'grade') base[i] = (num(P.zStart) ? P.zStart : A.ref[0] - A.bankfullDepth[0]) - P.gradePct / 100 * s;
      else if (mode === 'controls') { if (s <= ctl[0].s) base[i] = ctl[0].z; else if (s >= ctl[ctl.length - 1].s) base[i] = ctl[ctl.length - 1].z; else for (let q = 1; q < ctl.length; q++) if (s <= ctl[q].s) { base[i] = lerp(ctl[q - 1].z, ctl[q].z, (s - ctl[q - 1].s) / Math.max(1e-9, ctl[q].s - ctl[q - 1].s)); break; } }
      else if (mode === 'existing') base[i] = thal[i];
      else base[i] = A.ref[i] - A.bankfullDepth[i]; }
    if (mode === 'existing') base.set(smoothArr(base, Math.max(1, medBW / ds / 2)));
    if ((mode === 'depth' || mode === 'existing') && P.fall !== false) for (let i = 1; i < n; i++) if (base[i] > base[i - 1]) base[i] = base[i - 1];
    A.mode = mode; A.base = base; A.thalGround = thal;
    // morphology: units change the thalweg, the width, the bed's curvature and the thalweg's offset
    const bed = Float64Array.from(base), wf = new Float64Array(n).fill(1), curve = Float64Array.from(A.bedCurve), toff = new Float64Array(n), ucode = new Int8Array(n).fill(-1), uidx = new Int16Array(n).fill(-1);
    const units = (P.units || []).filter((u) => UNITS[u.type] && num(u.s0) && num(u.s1) && u.s1 > u.s0);
    units.forEach((u0, ui) => { const u = { ...UNITS[u0.type].defaults, ...u0 };
      if (u.type === 'step') { // a staircase: flat treads held at the next lip, a drop at each lip, a scour pool below it
        const sp = Math.max(0.5, u.spacing), lips = []; for (let s = u.s0; s < u.s1 - 1e-6; s += sp) lips.push(s); lips.push(u.s1);
        const at = (s) => { const f = clamp(s / ds, 0, n - 1), q = Math.min(n - 2, Math.floor(f)); return n < 2 ? base[0] : lerp(base[q], base[q + 1], f - q); };
        for (let i = 0; i < n; i++) { const s = A.s[i]; if (s < u.s0 || s > u.s1) continue; let k = 0; while (k < lips.length - 1 && s >= lips[k + 1]) k++; if (k >= lips.length - 1) k = lips.length - 2;
          const tread = at(lips[k + 1]) + 0.002 * (lips[k + 1] - s), t = (s - lips[k]) / Math.max(1e-6, lips[k + 1] - lips[k]), pl = clamp(u.poolLength, 0.05, 0.9), pool = t < pl ? u.poolDepth * Math.sin(Math.PI * Math.min(1, t / pl)) : 0;
          bed[i] += Math.min(0, tread - base[i]) - pool; ucode[i] = UNITS.step.code; uidx[i] = ui; curve[i] = lerp(curve[i], 0.5, 0.5); }
        return; }
      for (let i = 0; i < n; i++) { const sh = unitShape(u, A.s[i]); if (sh <= 0) continue;
        if (u.type === 'pool') { bed[i] -= u.depth * sh; toff[i] += (u.thalwegOffset || 0) * sh; }
        else if (u.type === 'riffle') bed[i] += u.crest * sh;
        else bed[i] -= (u.depth || 0) * sh;
        wf[i] *= 1 + (u.widen || 0) * sh; curve[i] = lerp(curve[i], u.curve ?? curve[i], sh); if (sh > 0.2) { ucode[i] = UNITS[u.type].code; uidx[i] = ui; } } });
    A.bed = bed; A.wf = wf; A.curve = curve; A.toff = toff; A.ucode = ucode; A.uidx = uidx; A.units = units;
    // thalweg offset from the centreline: the reach's asymmetry and the units'
    A.t0 = new Float64Array(n); for (let i = 0; i < n; i++) A.t0[i] = clamp(A.asym[i] * A.bankfullWidth[i] * wf[i] / 4 + toff[i], -A.bankfullWidth[i] * wf[i] * 0.42, A.bankfullWidth[i] * wf[i] * 0.42);
    // bankfull follows the BASE profile: a pool deepens the channel under it, a riffle shallows it
    A.zBF = new Float64Array(n); for (let i = 0; i < n; i++) A.zBF[i] = base[i] + A.bankfullDepth[i];
    return A;
  }
  // The station at chainage s (nearest below, with the fraction to the next).
  const at = (A, arr, s) => { const f = clamp(s / A.ds, 0, A.n - 1), q = Math.min(A.n - 2, Math.floor(f)); return A.n < 2 ? arr[0] : lerp(arr[q], arr[q + 1], f - q); };

  /* ================================================================ the cross-section */
  /**
   * Height of the design surface at lateral offset `o` (m, + left) from the centreline at chainage s, and the zone it lies in:
   * 'channel' (inside the bankfull top: set exactly), 'bench' and 'tie' (above the bank: cut only). `sec` is reused.
   */
  function section(A, P, s, o, sec) {
    const BW = at(A, A.bankfullWidth, s) * at(A, A.wf, s), D = Math.max(0.01, at(A, A.bankfullDepth, s)), t0 = at(A, A.t0, s), zT = at(A, A.bed, s), zBF = at(A, A.zBF, s);
    const d = o - t0, left = d >= 0, ad = Math.abs(d), x = Math.max(0.05, BW / 2 - (left ? t0 : -t0)), hv = Math.max(0.05, (left ? at(A, A.leftHV, s) : at(A, A.rightHV, s)) || 0.05), Dc = zBF - zT; // Dc: depth at this station (units deepen it)
    sec.zBF = zBF; sec.zT = zT; sec.x = x; sec.hv = hv; sec.left = left;
    if (ad <= x) { sec.zone = 'channel'; sec.z = profileZ(P.template, P.custom, A, s, ad, d, x, hv, zT, Math.max(0.01, Dc)); return sec; }
    let beyond = ad - x, zTop = zBF; const bh = at(A, A.benchHeight, s), bw = at(A, A.benchWidth, s);
    if (bh > 0) { const rw = bh * hv; if (beyond <= rw) { sec.zone = 'bench'; sec.z = zBF + beyond / hv; return sec; } beyond -= rw; zTop = zBF + bh; }
    if (bw > 0) { if (beyond <= bw) { sec.zone = 'bench'; sec.z = zTop; return sec; } beyond -= bw; }
    sec.zone = 'tie'; sec.z = P.tie === 'none' ? Infinity : zTop + beyond / Math.max(0.05, num(P.tieHV) && P.tieHV > 0 ? P.tieHV : hv); return sec;
  }
  function profileZ(tpl, custom, A, s, ad, d, x, hv, zT, D) {
    if (tpl === 'v') return zT + D * ad / x;
    if (tpl === 'u') return zT + D * (ad / x) ** 2;
    if (tpl === 'custom' && Array.isArray(custom) && custom.length >= 2) { const u = clamp(d / x, -1, 1), c = custom.slice().sort((a, b) => a[0] - b[0]); if (u <= c[0][0]) return zT + D * c[0][1]; for (let q = 1; q < c.length; q++) if (u <= c[q][0]) return zT + D * lerp(c[q - 1][1], c[q][1], (u - c[q - 1][0]) / Math.max(1e-9, c[q][0] - c[q - 1][0])); return zT + D * c[c.length - 1][1]; }
    const lfw = at(A, A.lowFlowWidth, s), lfd = lfw > 0 ? Math.min(at(A, A.lowFlowDepth, s), D * 0.8) : 0, inner = lfw > 0 ? lfw / 2 + lfd : 0;
    if (lfw > 0 && ad <= lfw / 2) return zT;
    if (lfw > 0 && ad <= inner) return zT + (ad - lfw / 2);
    const zMain = zT + lfd;
    if (tpl === 'rect') return zMain;
    const relief = clamp(at(A, A.curve, s), 0, 1) * 0.25 * (D - lfd), bankH = D - lfd - relief, b = Math.max(inner, x - bankH * hv);
    if (ad >= b) return zMain + relief + (ad - b) / Math.max(1e-6, x - b) * bankH;
    return zMain + relief * ((ad - inner) / Math.max(1e-6, b - inner)) ** 1.6;
  }
  const smin = (a, b, k) => { if (!(k > 0)) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

  /* ================================================================ validation (errors stop the operation) */
  function validate(G, op) {
    const P = norm(op.params), e = [], pts = op.pts || [];
    if (pts.length < 2 || SC.lineIndex(pts).L < 3 * Math.max(G.cx, G.cz)) e.push('A watercourse needs a centreline at least three terrain cells long');
    if (SC.selfIntersects(pts, false)) e.push('The centreline crosses itself: redraw it so the channel does not cross its own course');
    if (!TEMPLATES[P.template]) e.push('Unknown cross-section template: ' + P.template);
    const check = (o, where) => {
      if (num(o.bankfullWidth) && o.bankfullWidth <= 0) e.push(`Bankfull width must be greater than 0${where}`); if (num(o.bankfullDepth) && o.bankfullDepth <= 0) e.push(`Bankfull depth must be greater than 0${where}`);
      for (const k of ['leftHV', 'rightHV']) if (num(o[k]) && o[k] <= 0) e.push(`Bank slopes are horizontal : vertical and must be greater than 0${where}`);
      for (const k of ['lowFlowWidth', 'lowFlowDepth', 'benchWidth', 'benchHeight']) if (num(o[k]) && o[k] < 0) e.push(`${k} cannot be negative${where}`); };
    check(P, ''); for (const s of P.sections || []) check(s, ` (section stop at ${num(s.s) ? s.s.toFixed(1) : '?'} m)`);
    if (!e.length && P.template !== 'v' && P.template !== 'u' && P.template !== 'custom') for (const s0 of [P, ...(P.sections || [])]) { const o = { ...P, ...s0 }, lfw = o.lowFlowWidth > 0 ? o.lowFlowWidth + 2 * Math.min(o.lowFlowDepth, o.bankfullDepth * 0.8) : 0;
      const bedW = o.bankfullWidth - o.bankfullDepth * (1 - (o.template === 'rect' ? 1 : 0)) * (o.leftHV + o.rightHV) * (1 - 0.25 * clamp(o.bedCurve, 0, 1));
      if (o.template !== 'rect' && bedW < -1e-6) e.push(`At ${s0 === P ? 'the reach' : 'the stop at ' + s0.s.toFixed(1) + ' m'}, banks of ${o.leftHV}:1 and ${o.rightHV}:1 over a ${o.bankfullDepth} m depth need more than the ${o.bankfullWidth} m bankfull width: widen it, steepen the banks, or use the V template`);
      else if (lfw > Math.max(0, bedW) + 1e-6 && o.template !== 'rect') e.push(`The low-flow channel (${lfw.toFixed(2)} m with its sides) is wider than the bed (${Math.max(0, bedW).toFixed(2)} m)`); }
    if (P.profile === 'grade' && !num(P.gradePct)) e.push('Give the bed gradient in percent');
    if (num(P.Q) && P.Q < 0) e.push('Discharge cannot be negative'); if (!num(P.n) || P.n < 0.01 || P.n > 0.25) e.push("Manning's n must be between 0.01 and 0.25");
    for (const u of P.units || []) { if (!UNITS[u.type]) e.push('Unknown morphological unit: ' + u.type); else if (!(num(u.s0) && num(u.s1) && u.s1 > u.s0)) e.push(`${UNITS[u.type].label} needs a start before its end`); }
    for (const m of [P.bedMix, P.bankMix, ...(P.units || []).map((u) => u.mix), ...(P.substrate || []).map((p) => p.mix)]) if (m && mixTotal(m) <= 0) e.push('A substrate mixture has no material in it');
    return e;
  }

  /* ================================================================ evaluation */
  const CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
  /** The last full evaluation of an operation (stations, cross-sections, hydraulics), for the studio. */
  const result = (op) => (CACHE && CACHE.get(op)) || null;

  // A spatial index of the centreline's segments for "nearest point": each bucket keeps the segments within `reach` of it.
  function segIndex(line, reach, B) {
    const cells = new Map(), key = (i, j) => i + ',' + j;
    for (let q = 0; q < line.length - 1; q++) { const a = line[q], b = line[q + 1], i0 = Math.floor((Math.min(a[0], b[0]) - reach) / B), i1 = Math.floor((Math.max(a[0], b[0]) + reach) / B), j0 = Math.floor((Math.min(a[1], b[1]) - reach) / B), j1 = Math.floor((Math.max(a[1], b[1]) + reach) / B);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(q); } }
    return { cells, B, key };
  }
  function nearSeg(A, I, x, z, out) {
    const l = I.cells.get(I.key(Math.floor(x / I.B), Math.floor(z / I.B))); if (!l) return null; const line = A.line; let best = Infinity;
    for (const q of l) { const ax = line[q][0], az = line[q][1], dx = line[q + 1][0] - ax, dz = line[q + 1][1] - az, l2 = dx * dx + dz * dz || 1e-12, tr = ((x - ax) * dx + (z - az) * dz) / l2, t = clamp(tr, 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; out.d = Math.sqrt(d); out.s = A.s[q] + Math.sqrt(l2) * t; out.side = dz * (x - ax) - dx * (z - az) >= 0 ? 1 : -1; out.end = q === 0 && tr < 0 ? -1 : q === line.length - 2 && tr > 1 ? 1 : 0; } }
    return best < Infinity ? out : null;
  }

  function evaluate(G, cur, op, ctx) {
    const P = norm(op.params), warnings = [], cell = Math.max(G.cx, G.cz), A = stations(G, cur, op.pts, P), lim = num(P.tieLimit) && P.tieLimit > 0 ? P.tieLimit : 15, sec = {}, nl = {};
    let maxCut = 0, maxHalf = 0, maxHV = 0; for (let i = 0; i < A.n; i++) { maxCut = Math.max(maxCut, A.gnd[i] - A.bed[i], A.ref[i] - A.zBF[i] + A.bankfullDepth[i]); maxHalf = Math.max(maxHalf, A.bankfullWidth[i] * A.wf[i] / 2 + Math.abs(A.t0[i]) + A.benchWidth[i] + A.benchHeight[i] * Math.max(A.leftHV[i], A.rightHV[i])); maxHV = Math.max(maxHV, A.leftHV[i], A.rightHV[i]); }
    const tieS = num(P.tieHV) && P.tieHV > 0 ? P.tieHV : maxHV, b = SC.bounds(A.line), blend = Math.max(0, num(P.blend) ? P.blend : 1);
    let I = null, cells = 0;
    const R = SC.grow(G, cur, P.tie === 'none' ? maxHalf + 2 * cell : maxHalf + lim, maxHalf + Math.max(0, maxCut) * tieS * 1.6 + 3 * cell, (reach) => {
      const box = SC.boxOf(G, b[0], b[1], b[2], b[3], reach + cell); if (!box) return null; I = segIndex(A.line, reach + cell, Math.max(4, reach / 2)); cells = 0;
      const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = SC.copyBox(G, cur, box), ring = new Uint8Array(out.length);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = SC.xOf(G, i), z = SC.zOf(G, j); if (!nearSeg(A, I, x, z, nl) || nl.d > reach) continue;
        const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i];
        // beyond an end the distance is radial, so the section turns round the end point (a rounded end)
        section(A, P, nl.s, nl.side * nl.d, sec);
        if (sec.zone === 'channel') { out[o] = sec.z; cells++; continue; }
        if (!(sec.z < ex - 1e-4)) continue; // 0.1 mm: the grid is float32; a cell already on the slope is not cut again
        out[o] = sec.zone === 'tie' ? smin(ex, sec.z, blend * 0.5) : sec.z; if (sec.zone === 'tie' && nl.d > reach - 1.5 * cell) ring[o] = 1;
      }
      return { box, out, ring };
    });
    if (!R) return { box: null, warnings: [{ code: 'outside', level: 'geometry', text: 'The watercourse does not touch the terrain.' }] };
    const { box, out, ring } = R;
    if (P.tie !== 'none') SC.daylightCheck(G, box, cur, out, lim, ring, warnings, 'The bank above bankfull'); for (const w of warnings) w.level = 'geometry';
    const res = { A, P, box, out: null, warnings, G };
    analyse(G, cur, out, box, res, ctx);
    if (CACHE) CACHE.set(op, res);
    const H = res.hyd, meta = { lengthM: A.L, bedStart: A.bed[0], bedEnd: A.bed[A.n - 1], gradePct: A.L > 0 ? (A.base[0] - A.base[A.n - 1]) / A.L * 100 : 0, maxCutM: maxCut, profileMode: A.mode,
      bankfullQ: H ? H.Qbf : null, designQ: H ? H.Q : null, byZone: res.byZone, byUnit: res.byUnit, checks: { geometry: warnings.filter((w) => w.level === 'geometry').length, advisory: warnings.filter((w) => w.level === 'advisory').length } };
    return { box, out, warnings, meta };
  }

  /* ================================================================ after the surface: volumes, hydraulics, checks */
  function analyse(G, cur, out, box, res, ctx) {
    const { A, P, warnings } = res, [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, cellA = G.cx * G.cz, I = segIndex(A.line, Math.max(30, A.L), 16), nl = {}, sec = {};
    // volumes by zone and by unit (prism method, as the rest of Earthworks)
    const byZone = { channel: { cutM3: 0, fillM3: 0 }, bench: { cutM3: 0, fillM3: 0 }, tie: { cutM3: 0, fillM3: 0 } }, byUnit = {};
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = (j - j0) * bw + i - i0, dz = out[o] - cur[j * G.w + i]; if (Math.abs(dz) <= SC.EPS) continue;
      const x = SC.xOf(G, i), z = SC.zOf(G, j); if (!nearSeg(A, I, x, z, nl)) continue; section(A, P, nl.s, nl.side * nl.d, sec); const zb = byZone[sec.zone] || byZone.tie, k = dz < 0 ? 'cutM3' : 'fillM3'; zb[k] += Math.abs(dz) * cellA;
      const q = clamp(Math.round(nl.s / A.ds), 0, A.n - 1), ui = A.uidx[q], uk = ui >= 0 ? (A.units[ui].id || 'unit' + ui) : 'reach'; const u = byUnit[uk] || (byUnit[uk] = { cutM3: 0, fillM3: 0, type: ui >= 0 ? A.units[ui].type : 'reach' }); u[k] += Math.abs(dz) * cellA; }
    res.byZone = byZone; res.byUnit = byUnit;
    // cross-sections of the surface the design leaves, at hydraulic stations
    const merged = (x, z) => { const fx = clamp((x / G.width + 0.5) * (G.w - 1), 0, G.w - 1.00001), fz = clamp((z / G.depth + 0.5) * (G.h - 1), 0, G.h - 1.00001), ii = Math.floor(fx), jj = Math.floor(fz), u = fx - ii, t = fz - jj;
      const v = (a, c) => (a >= i0 && a <= i1 && c >= j0 && c <= j1 ? out[(c - j0) * bw + a - i0] : cur[c * G.w + a]); return lerp(lerp(v(ii, jj), v(ii + 1, jj), u), lerp(v(ii, jj + 1), v(ii + 1, jj + 1), u), t); };
    const medBW = [...A.bankfullWidth].sort((a, b) => a - b)[A.n >> 1], stride = Math.max(1, Math.round(Math.max(A.ds, Math.min(medBW / 2, 2)) / A.ds)), hs = [];
    for (let i = 0; i < A.n; i += stride) hs.push(i); if (hs[hs.length - 1] !== A.n - 1) hs.push(A.n - 1);
    res.xs = hs.map((i) => { const BW = A.bankfullWidth[i] * A.wf[i], half = BW / 2 + Math.abs(A.t0[i]) + A.benchWidth[i] + A.benchHeight[i] * 3 + Math.max(10, 2 * BW), step = clamp(BW / 40, 0.1, 0.5), m = Math.ceil(2 * half / step) + 1, off = new Float64Array(m), zz = new Float64Array(m);
      for (let k = 0; k < m; k++) { off[k] = -half + k * step; zz[k] = merged(A.x[i] + A.nx[i] * off[k], A.z[i] + A.nz[i] * off[k]); } return { i, s: A.s[i], off, z: zz, step }; });
    // the base profile's slope (for the energy slope) over a reach-scale window
    const win = Math.max(20, 10 * medBW), sl = new Float64Array(A.n); for (let i = 0; i < A.n; i++) { const a = Math.max(0, Math.round(i - win / 2 / A.ds)), c = Math.min(A.n - 1, Math.round(i + win / 2 / A.ds)); sl[i] = (A.base[a] - A.base[c]) / Math.max(1e-6, A.s[c] - A.s[a]); }
    A.slope = sl;
    hydraulics(res);
    checks(G, cur, out, box, res, ctx);
  }

  // Wetted geometry of a sampled section at water level h: the connected wet run round the thalweg sample.
  function wetted(X, h, kThal) {
    const z = X.z, off = X.off, m = z.length; let k = kThal; if (!(z[k] < h)) return { A: 0, P: 0, T: 0, l: off[k], r: off[k], edge: false };
    let a = k, c = k; while (a > 0 && z[a - 1] < h) a--; while (c < m - 1 && z[c + 1] < h) c++;
    let Ar = 0, Pr = 0; for (let q = a; q < c; q++) { const dx = off[q + 1] - off[q]; Ar += (h - z[q] + h - z[q + 1]) / 2 * dx; Pr += Math.hypot(dx, z[q + 1] - z[q]); }
    let lo = off[a], hi = off[c];
    if (a > 0) { const t = (h - z[a]) / (z[a - 1] - z[a]), w = (off[a] - off[a - 1]) * t; Ar += (h - z[a]) * w / 2; Pr += Math.hypot(w, h - z[a]); lo = off[a] - w; }
    if (c < m - 1) { const t = (h - z[c]) / (z[c + 1] - z[c]), w = (off[c + 1] - off[c]) * t; Ar += (h - z[c]) * w / 2; Pr += Math.hypot(w, h - z[c]); hi = off[c] + w; }
    return { A: Ar, P: Pr, T: hi - lo, l: hi, r: lo, edge: a === 0 || c === m - 1 };
  }
  const manningQ = (W, n, S) => (W.A > 0 && W.P > 0 ? W.A * Math.pow(W.A / W.P, 2 / 3) * Math.sqrt(S) / n : 0);
  /** The grain-roughness n of a mixture's D50 (Strickler: n = D50^(1/6) / 21.1, D50 in m). A lower bound: no form, bank or vegetation roughness. */
  const stricklerN = (d50mm) => (num(d50mm) && d50mm > 0 ? Math.pow(d50mm / 1000, 1 / 6) / 21.1 : null);
  const SCEN = { low: [0.1, 'Low flow — 10 % of the bankfull capacity'], normal: [0.3, 'Normal flow — 30 % of the bankfull capacity'], bankfull: [1, 'Bankfull — the channel’s own capacity'], high: [2, 'High flow — twice the bankfull capacity'], custom: [null, 'A discharge you give'] };

  /**
   * LEVEL 2 HYDRAULICS on a cached evaluation (no terrain work). For each hydraulic station: the normal depth for the design
   * discharge by Manning's equation, with the energy slope taken as the reach-averaged slope of the base profile; then, from
   * the downstream end up, the water surface is held at least as high as the one below it (a pool fills to the control
   * downstream of it). Returns and stores res.hyd.
   */
  function hydraulics(res, over) {
    const { A } = res, P = { ...res.P, ...(over || {}) }; res.P = P; const xs = res.xs; if (!xs || !xs.length) return null;
    const nMan = P.nMode === 'grain' ? (stricklerN(grain(mixAt(P, A, xs[xs.length >> 1].s, 'bed')).d50) || P.n) : P.n, Smin = 1e-4;
    const kThal = (X, i) => { const t = A.t0[i]; let best = 0, bd = Infinity; for (let k = 0; k < X.off.length; k++) { const d = Math.abs(X.off[k] - t) + (X.z[k] - A.bed[i]) * 0.5; if (d < bd && Math.abs(X.off[k] - t) < A.bankfullWidth[i] / 2) { bd = d; best = k; } } return best; };
    const row = xs.map((X) => { const i = X.i, kt = kThal(X, i), S = Math.max(Smin, A.slope[i]), zbed = X.z[kt];
      const Wbf = wetted(X, A.zBF[i], kt), Qbf = manningQ(Wbf, nMan, S); return { X, i, kt, S, zbed, Qbf, flat: A.slope[i] < 5e-4 }; });
    const Qbfs = row.map((r) => r.Qbf).filter((v) => v > 0).sort((a, b) => a - b), Qbf = Qbfs.length ? Qbfs[Qbfs.length >> 1] : 0;
    const Q = P.scenario === 'custom' && num(P.Q) ? P.Q : Qbf * (SCEN[P.scenario] ? SCEN[P.scenario][0] : 0.3);
    for (const r of row) { // normal depth, by bisection on the water level
      let lo = r.zbed, hi = r.zbed + Math.max(0.5, A.bankfullDepth[r.i] * 6); const Wtop = wetted(r.X, hi, r.kt); r.capped = manningQ(Wtop, nMan, r.S) < Q;
      if (r.capped) r.yn = hi - r.zbed; else { for (let it = 0; it < 48; it++) { const mid = (lo + hi) / 2; if (manningQ(wetted(r.X, mid, r.kt), nMan, r.S) < Q) lo = mid; else hi = mid; } r.yn = (lo + hi) / 2 - r.zbed; } }
    for (let q = row.length - 1; q >= 0; q--) { const r = row[q]; r.wse = r.zbed + r.yn; r.pooled = false; if (q < row.length - 1 && row[q + 1].wse > r.wse) { r.wse = row[q + 1].wse; r.pooled = true; } }
    const g = G_ACC; let maxFr = 0, maxTau = 0, maxShields = 0, over_ = 0, overM = 0;
    for (const r of row) { const W = wetted(r.X, r.wse, r.kt), Rh = W.P > 0 ? W.A / W.P : 0; r.A = W.A; r.T = W.T; r.R = Rh; r.V = W.A > 0 ? Q / W.A : 0; r.Fr = W.T > 0 && W.A > 0 ? r.V / Math.sqrt(g * W.A / W.T) : 0;
      r.tau = RHO * g * Rh * r.S; r.wL = W.l; r.wR = W.r; r.edge = W.edge; r.depth = r.wse - r.zbed;
      const d50 = grain(mixAt(P, A, r.X.s, 'bed')).d50; r.d50 = d50; r.shields = d50 > 0 ? r.tau / ((RHO_S - RHO) * g * d50 / 1000) : null;
      r.over = r.wse > A.zBF[r.i] + 0.01; if (r.over) over_++;
      if (!r.pooled) { maxFr = Math.max(maxFr, r.Fr); } maxTau = Math.max(maxTau, r.tau); if (r.shields != null) maxShields = Math.max(maxShields, r.shields); }
    for (let q = 1; q < row.length; q++) if (row[q].over) overM += row[q].X.s - row[q - 1].X.s;
    res.hyd = { Q, Qbf, n: nMan, scenario: P.scenario, rows: row, maxFr, maxTau, maxShields, overStations: over_, overM,
      assumptions: ['Steady, uniform flow by Manning’s equation at each station, on the cross-section the design leaves (floodplain within the sampled width included).', 'Energy slope = the base bed profile’s slope averaged over ' + Math.round(Math.max(20, 10 * ([...A.bankfullWidth].sort((a, b) => a - b)[A.n >> 1]))) + ' m; at least 0.01 %.',
        'Pools are held level behind the next water surface downstream (a flat-pool approximation of backwater), not a standard-step solution.', 'One Manning’s n for the whole section (' + nMan.toFixed(3) + (P.nMode === 'grain' ? ', Strickler grain roughness from the bed’s D50 — a lower bound' : '') + '); overbank flow in a compound section is not divided.',
        'Discharge: ' + (P.scenario === 'custom' ? 'given' : (SCEN[P.scenario] || SCEN.normal)[1] + ', where the capacity is the median Manning discharge at the bankfull elevation') + '. No hydrologic estimate is made.', 'Shear stress τ = ρgRS; Shields τ* uses the bed mixture’s D50 and a sediment density of 2650 kg/m³.'] };
    return res.hyd;
  }

  function checks(G, cur, out, box, res, ctx) {
    const { A, P, warnings } = res, acc = new Set(P.accept || []), H = res.hyd, add = (level, code, text, s) => warnings.push({ level: acc.has(code) ? 'accepted' : level, code, text, ...(num(s) ? { s } : {}) });
    const cell = Math.max(G.cx, G.cz), inUnit = (i, types) => A.units.some((u) => types.includes(u.type) && A.s[i] >= u.s0 - A.ds && A.s[i] <= u.s1 + A.ds);
    // the bed rising downstream: intended inside pools and steps (and glides may hold level); reported elsewhere
    let adv = 0, advS = null, advU = 0, advH = 0; for (let i = 1; i < A.n; i++) { const r = A.bed[i] - A.bed[i - 1]; if (r > 1e-5) { if (inUnit(i, ['pool', 'step', 'riffle']) || inUnit(i - 1, ['pool', 'step', 'riffle'])) advU += A.ds; else { adv += A.ds; advH += r; if (advS == null) advS = A.s[i]; } } }
    if (adv > 2 * A.ds && advH > 0.02) add('geometry', 'adverse', `The bed rises in the direction of flow along about ${adv.toFixed(1)} m outside any pool or step (first at ${advS.toFixed(1)} m): water will stand there. Hold a continuous fall, set a grade, or add a pool there if it is meant.`, advS);
    if (advU > 2 * A.ds) add('info', 'adverse-intended', `The bed rises downstream over ${advU.toFixed(1)} m inside pools, riffles and steps — the pool exits and riffle faces you placed. That is the morphology, not an error.`);
    // perched bed, bank tops below bankfull
    let perched = 0, low = 0, lowS = null; for (let i = 0; i < A.n; i++) { if (A.bed[i] > A.gnd[i] + 0.05) perched += A.ds; if (A.ref[i] < A.zBF[i] - 0.05) { low += A.ds; if (lowS == null) lowS = A.s[i]; } }
    // a thalweg far below the ground: the line runs across a slope or over a rise, or a held fall chases a low point
    let deep = 0, deepS = null, deepMax = 0; for (let i = 0; i < A.n; i++) { const c = A.gnd[i] - A.bed[i], lim = Math.max(1, 3 * A.bankfullDepth[i]); if (c > lim) { deep += A.ds; if (deepS == null) deepS = A.s[i]; } deepMax = Math.max(deepMax, c); }
    if (deep > 2 * A.ds) add('geometry', 'deep-cut', `Along ${deep.toFixed(0)} m (first at ${deepS.toFixed(0)} m) the thalweg is more than three bankfull depths below the ground on the centreline, up to ${deepMax.toFixed(1)} m: the line crosses a slope or a rise${P.fall !== false && (A.mode === 'depth' || A.mode === 'existing') ? ', and the held fall keeps the bed down at a low point upstream' : ''}. Follow the valley floor, set a grade or control points, or accept a deep cutting.`, deepS);
    { const z = res.byZone, ch = z.channel.cutM3 + z.bench.cutM3, tie = z.tie.cutM3; if (tie > 200 && tie > 4 * ch) add('geometry', 'side-cut', `${Math.round(tie / (tie + ch) * 100)} % of the excavation (${Math.round(tie).toLocaleString()} m³) is in the banks above bankfull: the channel is benched into ground that rises faster across it than the tie-in slope. Move the line to the valley floor, steepen the tie-in, lower the limit, or choose no tie-in.`); }
    if (perched > 2 * A.ds) add('geometry', 'perched', `Along ${perched.toFixed(0)} m the bed is above the existing ground, so the channel is built up in fill there.`);
    if (low > 2 * A.ds) add('advisory', 'low-bank', `Along ${low.toFixed(0)} m (first at ${lowS.toFixed(0)} m) the ground at a bank top is below the bankfull elevation: flow leaves the channel there before bankfull. Intended for floodplain reconnection; otherwise lower the bed or raise the banks.`, lowS);
    // features narrower than the grid can hold
    let minBed = Infinity, minLf = Infinity; for (let i = 0; i < A.n; i++) { const bw = A.bankfullWidth[i] - A.bankfullDepth[i] * (A.leftHV[i] + A.rightHV[i]); if (P.template !== 'v' && P.template !== 'u') minBed = Math.min(minBed, bw); if (A.lowFlowWidth[i] > 0) minLf = Math.min(minLf, A.lowFlowWidth[i]); }
    if (minLf < cell) add('geometry', 'narrow-lowflow', `The low-flow channel (${minLf.toFixed(2)} m) is narrower than a terrain cell (${cell.toFixed(2)} m): the surface grid cannot hold it, and its volume and hydraulics are approximate.`);
    if (minBed < cell && minBed > 0) add('advisory', 'narrow-bed', `The bed (${minBed.toFixed(2)} m) is narrower than a terrain cell (${cell.toFixed(2)} m): the surface grid represents it coarsely.`);
    // bends tighter than the channel
    let tight = 0; for (let i = 0; i < A.n; i++) if (Math.abs(A.k[i]) > 0 && 1 / Math.abs(A.k[i]) < 1.5 * A.bankfullWidth[i]) tight += A.ds;
    if (tight > A.ds * 3) add('geometry', 'tight-bend', `About ${tight.toFixed(0)} m of the centreline bends with a radius under 1.5 bankfull widths: its cross-sections overlap on the inside of the bend. Smooth the line or ease the bend.`);
    // the outlet and closed depressions: pools are meant to hold water; anything else is not
    res.outletZ = null; const after = Float32Array.from(cur); SC.writeBox(G, after, box, out); const ex = A.x[A.n - 1] + A.tx[A.n - 1] * 3 * cell, ez = A.z[A.n - 1] + A.tz[A.n - 1] * 3 * cell;
    { const gBeyond = SC.sample(G, cur, clamp(ex, -G.width / 2, G.width / 2), clamp(ez, -G.depth / 2, G.depth / 2)), lastBed = A.bed[A.n - 1];
      if (Math.abs(ex) < G.width / 2 && Math.abs(ez) < G.depth / 2 && gBeyond > lastBed + 0.1 && (res.outletZ = gBeyond)) add('geometry', 'outlet', `At its downstream end the bed (${lastBed.toFixed(2)} m) is ${(gBeyond - lastBed).toFixed(2)} m below the ground beyond it: the channel ends in a closed hollow. Extend it to lower ground or an existing channel, or raise the outlet invert.`, A.L); }
    const sk = SC.newSinks(G, cur, out, box, 0.1, 4); if (sk.cells) { // which of those cells lie in pools?
      const pad = 6, wi0 = Math.max(0, box[0] - pad), wj0 = Math.max(0, box[1] - pad), wi1 = Math.min(G.w - 1, box[2] + pad), wj1 = Math.min(G.h - 1, box[3] + pad), bw = wi1 - wi0 + 1, bh = wj1 - wj0 + 1;
      const zb = SC.copyBox(G, cur, [wi0, wj0, wi1, wj1]), za = SC.copyBox(G, after, [wi0, wj0, wi1, wj1]), fb = SC.floodWindow(zb, bw, bh), fa = SC.floodWindow(za, bw, bh), I = segIndex(A.line, 60, 16), nl = {};
      let pooled = 0, other = 0, otherS = null; for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const k = j * bw + i; if (!(fa[k] - za[k] >= 0.1 && fb[k] - zb[k] < 0.05)) continue; const x = SC.xOf(G, wi0 + i), z = SC.zOf(G, wj0 + j);
        const hit = nearSeg(A, I, x, z, nl), q = hit ? clamp(Math.round(nl.s / A.ds), 0, A.n - 1) : -1; if (q >= 0 && inUnit(q, ['pool', 'step'])) pooled++; else if (hit && res.outletZ != null && (nl.end === 1 || A.bed[q] < res.outletZ + 0.05)) continue; else { other++; if (otherS == null && q >= 0) otherS = A.s[q]; } }
      const cA = G.cx * G.cz; if (pooled) add('info', 'pools-hold', `Pools and step pools hold about ${Math.round(pooled * cA)} m² of standing water at zero flow (residual pools): intended.`);
      if (other * cA >= 4) add('geometry', 'sink', `This leaves ${Math.round(other * cA)} m² of closed depression outside any pool${otherS != null ? ` (near ${otherS.toFixed(0)} m)` : ''}: water reaching it has no way out by gravity.`, otherS); }
    // gradient against the morphology placed (advisory: indicative ranges from the literature, not limits)
    const g = A.L > 0 ? (A.base[0] - A.base[A.n - 1]) / A.L * 100 : 0, types = new Set(A.units.map((u) => u.type));
    if (types.has('riffle') && g > 4) add('advisory', 'grade-riffle', `Pool–riffle units on a ${g.toFixed(1)} % reach: pool–riffle beds are usually described on gradients below about 2 %; steeper reaches tend to step–pool or cascade form.`);
    if (types.has('step') && g < 2) add('advisory', 'grade-step', `Step–pools on a ${g.toFixed(1)} % reach: step–pool beds are usually described on gradients of roughly 3–8 %. On a gentle reach the steps may act as a series of weirs.`);
    if (num(P.minGradePct) && g < P.minGradePct) add('advisory', 'grade-min', `The reach falls ${g.toFixed(2)} %, below the ${P.minGradePct} % minimum you set.`);
    if (num(P.maxGradePct) && g > P.maxGradePct) add('advisory', 'grade-max', `The reach falls ${g.toFixed(2)} %, above the ${P.maxGradePct} % maximum you set.`);
    const riff = A.units.filter((u) => u.type === 'riffle').map((u) => (u.s0 + u.s1) / 2).sort((a, b) => a - b), medBW = [...A.bankfullWidth].sort((a, b) => a - b)[A.n >> 1];
    if (riff.length >= 2) { const sp = (riff[riff.length - 1] - riff[0]) / (riff.length - 1) / medBW; if (sp < 3 || sp > 12) add('advisory', 'riffle-spacing', `Riffles are ${sp.toFixed(1)} bankfull widths apart on average; spacings of about 5–7 widths are often reported for alluvial pool–riffle channels. A guide, not a rule.`); }
    const wd = medBW / Math.max(0.01, A.bankfullDepth[A.n >> 1]); if (wd < 2 || wd > 40) add('advisory', 'wd', `The width : depth ratio is ${wd.toFixed(1)}, outside the 2–40 most natural channels fall in.`);
    for (const [k, v] of [['left', P.leftHV], ['right', P.rightHV]]) if (num(v) && v < 1 && P.template !== 'rect') add('advisory', 'steep-bank', `The ${k} bank at ${v}:1 is steeper than 1:1. It is drawn as asked; bank stability is not assessed here.`);
    for (const w of hydraulicWarnings(res)) add(w.level, w.code, w.text);
    if (ctx && ctx.nodata) { let nd = 0; for (let i = 0; i < A.n; i += 4) if (ctx.nodata(A.x[i], A.z[i])) nd++; if (nd) add('advisory', 'nodata', 'Part of the reach lies where the source has no measured elevation (open water or NoData filled at a level): the existing bed there is not surveyed.'); }
  }

  /** Where the Level 2 hydraulics run outside what they assume, for the flow now set (no terrain work: re-run after a flow change). */
  const HYD_CODES = ['overbank', 'hyd-window', 'froude', 'flat', 'mobile'];
  function hydraulicWarnings(res) {
    const H = res.hyd, out = [], acc = new Set((res.P && res.P.accept) || []), add = (level, code, text) => out.push({ level: acc.has(code) ? 'accepted' : level, code, text });
    if (H) { if (H.overM > 0) add('advisory', 'overbank', `At ${H.Q.toFixed(2)} m³/s the water surface is above bankfull along about ${H.overM.toFixed(0)} m: flow is on the floodplain or benches, where one n and a sampled ${Math.round(H.rows[0].X.off[H.rows[0].X.off.length - 1])} m half-width are crude.`);
      if (H.rows.some((r) => r.capped || r.edge)) add('geometry', 'hyd-window', 'At some stations the flow reaches the edge of the sampled cross-section: the water surface there is a lower bound.');
      if (H.maxFr > 1) add('advisory', 'froude', `The Froude number reaches ${H.maxFr.toFixed(2)}: supercritical flow, where a normal-depth estimate is unreliable and steps, hydraulic jumps and cascades are not represented.`);
      if (H.rows.some((r) => r.flat)) add('advisory', 'flat', 'Parts of the base profile fall less than 0.05 %: the normal depth there is sensitive to the slope and the true water surface is set by controls downstream.');
      if (H.maxShields > 0.06) add('advisory', 'mobile', `The Shields number reaches ${H.maxShields.toFixed(2)} at the design flow (above ~0.03–0.06): the bed mixture's D50 is likely to move. Check the substrate against the flow.`); }
    return out;
  }

  /* ================================================================ substrate */
  const mixTotal = (m) => Object.values(m || {}).reduce((s, v) => s + (num(v) && v > 0 ? v : 0), 0);
  /** A mixture normalised to 100 % (classes outside the list are dropped). `scaled` says whether it was not already 100. */
  function normalise(m) { const t = mixTotal(m), o = {}; if (!(t > 0)) return { mix: o, total: 0, scaled: false }; for (const [k] of CLASSES) if (num(m[k]) && m[k] > 0) o[k] = m[k] / t * 100; return { mix: o, total: t, scaled: Math.abs(t - 100) > 0.5 }; }
  /**
   * Grain-size statistics of a mixture: D16, D50, D84 (mm), from the clastic classes only, each class taken as log-uniform
   * across its size range. DERIVED FROM THE CLASS SHARES, NOT MEASURED; a pebble count or bulk sample replaces them.
   */
  function grain(m) {
    const { mix } = normalise(m), cl = CLASSES.filter(([k, , r]) => r && mix[k] > 0).sort((a, b) => a[2][0] - b[2][0]), tot = cl.reduce((s, [k]) => s + mix[k], 0);
    const pct = (p) => { if (!tot) return null; let acc = 0; for (const [k, , r] of cl) { const w = mix[k] / tot * 100; if (acc + w >= p) { const t = (p - acc) / w; return Math.exp(lerp(Math.log(r[0]), Math.log(r[1]), t)); } acc += w; } return cl[cl.length - 1][2][1]; };
    return { d16: pct(16), d50: pct(50), d84: pct(84), clasticShare: tot, bedrock: mix.bedrock || 0, organic: (mix.organic || 0) + (mix.peat || 0), fines: (mix.silt || 0) + (mix.clay || 0) };
  }
  /** The mixture at a station for the bed or the banks: a patch (the last that covers it) > the unit's > the reach's. */
  function mixAt(P, A, s, zone) {
    const pt = (P.substrate || []).filter((p) => num(p.s0) && num(p.s1) && s >= p.s0 && s <= p.s1 && (p.zone || 'bed') === (zone === 'banks' ? 'banks' : 'bed')); if (pt.length) return pt[pt.length - 1].mix;
    if (zone === 'banks') return P.bankMix || DEFAULTS.bankMix;
    const u = (P.units || []).filter((x) => num(x.s0) && num(x.s1) && s >= x.s0 && s <= x.s1); if (u.length) { const last = u[u.length - 1]; return last.mix || UNIT_MIX[last.type] || P.bedMix; }
    return P.bedMix || DEFAULTS.bedMix;
  }
  // The renderer's grain scale (channel.js): 0 silt · 0.25 sand · 0.5 gravel · 0.75 cobble · 1 boulder, by log D50.
  function grainIndex(m) { const g = grain(m), { mix } = normalise(m); if (!g.d50) return { grain: mix.bedrock > 50 ? 1 : 0.1, org: clamp(g.organic / 100, 0, 1) };
    const anchors = [[0.03, 0], [0.5, 0.25], [16, 0.5], [128, 0.75], [512, 1]], L = Math.log(g.d50); let v = 1; for (let q = 1; q < anchors.length; q++) if (g.d50 <= anchors[q][0]) { v = lerp(anchors[q - 1][1], anchors[q][1], clamp((L - Math.log(anchors[q - 1][0])) / (Math.log(anchors[q][0]) - Math.log(anchors[q - 1][0])), 0, 1)); break; }
    if (g.d50 < anchors[0][0]) v = 0; return { grain: clamp(v * (1 - (mix.bedrock || 0) / 100) + (mix.bedrock || 0) / 100 * 0.95, 0, 1), org: clamp(g.organic / 100, 0, 1) }; }

  /* ================================================================ procedural morphology */
  const MORPH_TEMPLATES = { 'pool-riffle': 'Pool–riffle', 'step-pool': 'Step–pool', 'plane-bed': 'Plane bed (runs)', 'glide-pool': 'Low-gradient glides and pools' };
  /**
   * A reach-scale sequence of units, deterministic for its seed. Pools are drawn toward the bends' apexes where the reach
   * bends. Spacing is in bankfull widths. A plausible STARTING sequence for the reach, not a design.
   */
  function generate(res, opt = {}) {
    const A = res.A, P = res.P, kind = opt.kind || 'pool-riffle', BW = [...A.bankfullWidth].sort((a, b) => a - b)[A.n >> 1], D = A.bankfullDepth[A.n >> 1], L = A.L;
    let s = 1103515245 * ((opt.seed ?? P.seed ?? 1) >>> 0) + 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const units = [], id = (t, k) => `${t}-${k}-${(opt.seed ?? P.seed ?? 1)}`, jit = opt.variation ?? 0.15;
    if (kind === 'step-pool') { const margin = Math.min(L * 0.1, 2 * BW); units.push({ id: id('step', 0), type: 'step', s0: +margin.toFixed(2), s1: +(L - margin).toFixed(2), spacing: +((opt.spacing || 2.5) * BW).toFixed(2), poolDepth: +(0.4 * D).toFixed(2), poolLength: 0.45 }); return units; }
    const sp = (opt.spacing || (kind === 'glide-pool' ? 8 : 6)) * BW; let k = 0;
    for (let c = Math.max(sp * 0.5, BW); c < L - sp * 0.3; c += sp * (1 + (rnd() - 0.5) * 2 * jit), k++) {
      let pc = c + sp / 2; // a pool between this riffle and the next: toward the tightest bend nearby
      const a = Math.round((pc - sp / 4) / A.ds), b = Math.round((pc + sp / 4) / A.ds); let best = -1, bk = 0; for (let i = Math.max(0, a); i <= Math.min(A.n - 1, b); i++) if (Math.abs(A.k[i]) > bk) { bk = Math.abs(A.k[i]); best = i; } if (best >= 0 && bk * BW > 0.15) pc = A.s[best];
      if (kind === 'plane-bed') { units.push({ id: id('run', k), type: 'run', s0: +(c - sp * 0.3).toFixed(2), s1: +(c + sp * 0.3).toFixed(2), depth: +(0.05 * D).toFixed(3) }); continue; }
      const rl = sp * 0.3 * (1 + (rnd() - 0.5) * jit), pl = sp * 0.4 * (1 + (rnd() - 0.5) * jit), side = best >= 0 ? Math.sign(A.k[best]) : 0;
      if (kind === 'glide-pool') units.push({ id: id('glide', k), type: 'glide', s0: +Math.max(0, c - rl / 2).toFixed(2), s1: +Math.min(L, c + rl / 2).toFixed(2), depth: +(0.08 * D).toFixed(3) });
      else units.push({ id: id('riffle', k), type: 'riffle', s0: +Math.max(0, c - rl / 2).toFixed(2), s1: +Math.min(L, c + rl / 2).toFixed(2), crest: +((0.15 + (rnd() - 0.5) * jit * 0.2) * D).toFixed(3) });
      if (pc + pl / 2 < L) units.push({ id: id('pool', k), type: 'pool', s0: +Math.max(0, pc - pl / 2).toFixed(2), s1: +Math.min(L, pc + pl / 2).toFixed(2), depth: +((0.55 + (rnd() - 0.5) * jit) * D).toFixed(3), thalwegOffset: +(side * 0.2 * BW).toFixed(2) });
    }
    return units;
  }

  /* ================================================================ outputs */
  /** The longitudinal profile at every hydraulic station: rows for a chart or CSV. `source` (heights) adds the original ground. */
  function profileRows(res, G, source) {
    const A = res.A, H = res.hyd; return (H ? H.rows : res.xs.map((X) => ({ X, i: X.i }))).map((r) => { const i = r.i;
      return { s: A.s[i], x: A.x[i], z: A.z[i], source: source ? SC.sample(G, source, A.x[i], A.z[i]) : null, existing: A.gnd[i], bankTop: A.ref[i], base: A.base[i], bed: A.bed[i], bankfull: A.zBF[i], wse: r.wse ?? null, depth: r.depth ?? null, velocity: r.V ?? null, froude: r.Fr ?? null, shear: r.tau ?? null, shields: r.shields ?? null, d50: r.d50 ?? null, wetWidth: r.T ?? null, slope: A.slope ? A.slope[i] : null, unit: A.uidx[i] >= 0 ? A.units[A.uidx[i]].type : '', pooled: !!r.pooled }; });
  }
  /** Coordinates of the design cross-section at chainage s, `half` metres each side: [{ o, x, z, design, existing }]. */
  function crossSectionAt(res, G, cur, s, half, step) {
    const A = res.A, sec = {}, i = clamp(Math.round(s / A.ds), 0, A.n - 1), out = []; step = step || 0.25;
    for (let o = -half; o <= half + 1e-9; o += step) { const x = A.x[i] + A.nx[i] * o, z = A.z[i] + A.nz[i] * o; section(A, res.P, A.s[i], o, sec); const ex = SC.sample(G, cur, x, z); out.push({ o, x, z, existing: ex, design: sec.zone === 'channel' ? sec.z : Math.min(ex, sec.z), zone: sec.zone }); }
    return out;
  }
  /** Polygons in local metres: the bankfull channel, the wetted extent and each unit. Rings are closed. */
  function polygons(res) {
    const A = res.A, H = res.hyd, ring = (iA, iB, fL, fR) => { const L = [], R = []; for (let i = iA; i <= iB; i++) { const l = fL(i), r = fR(i); if (l == null) continue; L.push([A.x[i] + A.nx[i] * l, A.z[i] + A.nz[i] * l]); R.push([A.x[i] + A.nx[i] * r, A.z[i] + A.nz[i] * r]); } const p = L.concat(R.reverse()); if (p.length) p.push(p[0]); return p; };
    const half = (i, sg) => sg * A.bankfullWidth[i] * A.wf[i] / 2, out = { bankfull: ring(0, A.n - 1, (i) => half(i, 1), (i) => half(i, -1)), wetted: [], units: [] };
    if (H) { const wl = new Float64Array(A.n).fill(NaN), wr = new Float64Array(A.n).fill(NaN); for (let q = 0; q < H.rows.length - 1; q++) { const a = H.rows[q], b = H.rows[q + 1]; for (let i = a.i; i <= b.i; i++) { const t = (i - a.i) / Math.max(1, b.i - a.i); wl[i] = lerp(a.wL, b.wL, t); wr[i] = lerp(a.wR, b.wR, t); } }
      out.wetted = ring(0, A.n - 1, (i) => (Number.isFinite(wl[i]) ? wl[i] : null), (i) => wr[i]); }
    A.units.forEach((u) => { const a = clamp(Math.round(u.s0 / A.ds), 0, A.n - 1), b = clamp(Math.round(u.s1 / A.ds), 0, A.n - 1); if (b > a) out.units.push({ id: u.id, type: u.type, ring: ring(a, b, (i) => half(i, 1), (i) => half(i, -1)) }); });
    return out;
  }

  /**
   * The reach as channel.js draws it (bed with its substrate colours, banks, depth-toned water, stones, riparian zones), from
   * the DESIGN, at ~`ds` metre stations. Every station carries the sampled section so the bed mesh is the design surface.
   */
  function channelReach(res, opt = {}) {
    const A = res.A, P = res.P, H = res.hyd; if (!A || A.n < 3) return null; const sec = {}, medBW = [...A.bankfullWidth].sort((a, b) => a - b)[A.n >> 1], ds = clamp(opt.ds || medBW / 6, 0.3, 1), step = Math.max(1, Math.round(ds / A.ds));
    const rows = H ? H.rows : null, hAt = (i, key) => { if (!rows) return null; let q = 0; while (q < rows.length - 2 && rows[q + 1].i < i) q++; const a = rows[q], b = rows[Math.min(rows.length - 1, q + 1)], t = b.i === a.i ? 0 : clamp((i - a.i) / (b.i - a.i), 0, 1); return lerp(a[key], b[key], t); };
    const st = [];
    for (let i = 0; i < A.n; i += step) { const s = A.s[i], BW = A.bankfullWidth[i] * A.wf[i], t0 = A.t0[i], hwL = BW / 2, hwR = BW / 2, D = Math.max(0.05, A.zBF[i] - A.bed[i]);
      const C = 15, secO = new Float32Array(C), secZ = new Float32Array(C); for (let c = 0; c < C; c++) { const o = lerp(-hwR, hwL, c / (C - 1)); secO[c] = o; section(A, P, s, o, sec); secZ[c] = sec.z; }
      const toe = (sg) => { const x = BW / 2 - sg * t0, hv = sg > 0 ? A.leftHV[i] : A.rightHV[i]; return P.template === 'v' || P.template === 'u' ? Math.max(0.1, 0.25 * x) : Math.max(0.1, x - 0.8 * D * hv); };
      const mL = mixAt(P, A, s, 'bed'), gi = grainIndex(mL), wse = hAt(i, 'wse'), wet = wse != null && wse > A.bed[i] + 0.01;
      const unit = A.ucode[i] >= 0 ? A.ucode[i] : (A.slope && A.slope[i] < 0.005 ? 4 : 1), slope = A.slope ? A.slope[i] : 0.01;
      st.push({ x: A.x[i], z: A.z[i], tx: A.tx[i], tz: A.tz[i], nx: A.nx[i], nz: A.nz[i], s, W: BW, ev: 1, pos: 1, k: A.k[i], hwL, hwR, off: t0, tL: clamp(toe(1) + t0, t0 + 0.05, hwL - 0.05), tR: clamp(toe(-1) - t0, -t0 + 0.05, hwR - 0.05),
        zTopL: secZ[C - 1], zTopR: secZ[0], zBank: Math.min(secZ[0], secZ[C - 1]), zbed: A.bed[i], ztm: A.bed[i], D, Dt: D, slope, conf: 0, regime: slope < 0.005 ? 0 : slope < 0.03 ? 1 : slope < 0.08 ? 2 : 3,
        unit, p: unit === 0 ? 0.85 : unit === 2 ? 0.2 : 0.5, a: 0, ucL: 0, ucR: 0, bar: 0, grain: gi.grain, org: gi.org, zw: wet ? wse : A.bed[i] - 0.01, wet, wL: wet ? clamp(hAt(i, 'wL'), -hwR, hwL) : t0, wR: wet ? clamp(hAt(i, 'wR'), -hwR, hwL) : t0, secO, secZ });
    }
    return { st, ds: step * A.ds, Wmed: medBW, name: P.name, id: P.id };
  }

  /* ================================================================ registration */
  if (SC && SC.register) SC.register('watercourse', { kind: 'line', label: 'Watercourse', validate, evaluate, ownSinks: true });

  return { VERSION, DEFAULTS, TEMPLATES, UNITS, CLASSES, CLASS, UNIT_MIX, PRESETS, MORPH_TEMPLATES, SCENARIOS: SCEN, SECTION_KEYS,
    norm, smoothLine, prepareCentreline, hydraulicWarnings, HYD_CODES, stations, section, validate, evaluate, result, hydraulics, stricklerN, normalise, grain, mixAt, grainIndex, generate, profileRows, crossSectionAt, polygons, channelReach };
});
