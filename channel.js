/* OZONE Terrain & Vegetation Engine — watercourse channels (HRDEMChannel).
 *
 * Turns watercourse centrelines (mapped, modelled or the demonstration stream) into channels that sit IN the terrain,
 * as five connected systems:
 *
 *  1. CHANNEL GEOMETRY. Stations every ~0.3–0.9 m along a smoothed centreline. Where the DEM shows a channel (a trough at
 *     least 0.25 m deep between two bank tops), its bank tops, width, depth and thalweg are MEASURED from perpendicular
 *     profiles and the centreline is snapped to it. Where it does not, the channel is RECONSTRUCTED: bankfull width from
 *     hydraulic geometry on contributing area (W = 2.9·A^0.42, A in km²), depth from width, and a meander confined to the
 *     valley floor (wavelength ~11 W, amplitude reduced where the ground rises). Either way: asymmetric cross-sections at
 *     bends (steep, deep outer bank; gentle inner bank with a point bar), undercut outer banks, and incision that changes
 *     gradually along the reach. LiDAR rarely reaches a submerged bed, so even a measured channel is deepened below the DEM
 *     thalweg by an inferred water depth: the DEM CONSTRAINS the geometry, it does not dictate every feature.
 *  2. TERRAIN MODIFICATION. `carve` lowers a copy of the surface grid along every channel (never raises it), so the terrain
 *     mesh, walking and placement all follow the channel, not a water surface laid over the original DEM.
 *  3. BED AND BANK MATERIALS. Each station carries a substrate grain size (silt → sand → gravel → cobble → boulder), an
 *     organic share and wetness, from its reach type and unit; banks carry exposed mineral soil and roots (outer, undercut
 *     banks) giving way to sod at the top. Cobbles, boulders, logs and root wads are returned as instances.
 *  4. HYDRAULIC MORPHOLOGY. By bed slope: lowland glide (< 0.5 %), pool–riffle (0.5–3 %, units every ~6 W, pools at bend
 *     apexes and below wood, riffles at inflections), step–pool (3–8 %, boulder steps every ~2–3 W), cascade (> 8 %).
 *     Confinement (how close the valley walls are) narrows the channel and steepens its banks.
 *  5. RIPARIAN ZONES. `query` answers, anywhere, which zone a point is in — water, active bed or bar (no vegetation),
 *     lower bank, upper bank, bank top, floodplain — and its height above the water, for placing sedges, grasses, ferns,
 *     shrubs and trees.
 *
 * Three independently adjustable SURFACES are returned by `meshes`: the channel BED, the BANKS with the adjoining terrain
 * apron, and the WATER surface. Options: incision (depth scale), stage (water level as a share of bankfull depth — the
 * season), undercut, meander, substrate (coarser/finer). Every station records whether its geometry was measured or
 * inferred (`ev`, 0–1).
 *
 * Pure: no DOM, no WebGL. Coordinates are metres, x east, z south, y up (true elevation). Deterministic for a seed.
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMChannel = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function hash(seed, i) { let h = (seed ^ Math.imul(i | 0, 0x27d4eb2d)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
  function noise1(seed, t) { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return lerp(hash(seed, i), hash(seed, i + 1), u) * 2 - 1; }
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const DEFAULTS = { incision: 1, stage: 0.35, undercut: 1, meander: 1, substrate: 0, seed: 1, apron: 1.8, minWidth: 0.35 };
  const ORDER_W = [0, 0.7, 1.4, 2.6, 4.2, 6.5, 9];
  const REGIMES = ['lowland', 'pool-riffle', 'step-pool', 'cascade'];
  const UNIT = { pool: 0, run: 1, riffle: 2, step: 3, glide: 4, cascade: 5 };
  const UNIT_NAMES = Object.keys(UNIT);

  /* Hydraulic geometry: bankfull width (m) from contributing area (m²); depth from width. Regional-curve form for small
   * Maritime streams; the constants are stated here and nowhere else. */
  const widthFromArea = (A) => clamp(2.9 * Math.pow(Math.max(A, 1) / 1e6, 0.42), 0.35, 30);
  const depthFromWidth = (W) => clamp(0.2 * Math.pow(W, 0.72), 0.12, 2.5);

  /* ---------------------------------------------------------------- polyline helpers */
  function chaikin(pts, times) { for (let it = 0; it < times; it++) { const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; }
  function resample(pts, ds) {
    const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
    for (let q = 1; q < pts.length; q++) {
      const a = pts[q - 1], b = pts[q], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue;
      let t = ds - carry;
      while (t <= L) { out.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); t += ds; }
      carry = L - (t - ds);
    }
    const last = pts[pts.length - 1], e = out[out.length - 1];
    if (Math.hypot(last[0] - e[0], last[1] - e[1]) > ds * 0.3) out.push([last[0], last[1]]);
    return out;
  }
  function smoothArr(a, r) { if (r < 1) return a.slice(); const n = a.length, o = new Array(n); let s = 0, c = 0; const R = Math.round(r);
    for (let i = 0; i < n; i++) { s = 0; c = 0; for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) { s += a[k]; c++; } o[i] = s / c; } return o; }
  function frames(pts) {
    const n = pts.length, T = [], Nn = [], s = [0];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      T.push([tx, tz]); Nn.push([tz, -tx]); // left normal: x east, z south, so "left" of travel is (tz, −tx)
      if (i) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    return { T, N: Nn, s };
  }
  // Signed curvature (1/m): + turning left. Measured over a window so cell staircases do not register.
  function curvature(T, s, win) {
    const n = T.length, k = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - win), b = Math.min(n - 1, i + win); if (b === a) continue;
      const ha = Math.atan2(T[a][1], T[a][0]), hb = Math.atan2(T[b][1], T[b][0]); let d = hb - ha; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      k[i] = -d / Math.max(1e-6, s[b] - s[a]); // heading measured with z south: a left turn decreases atan2(tz,tx)
    }
    return k;
  }

  /* ---------------------------------------------------------------- 1. geometry: measuring the DEM cross-section */
  // Perpendicular profile at (x,z) along unit normal nrm: thalweg near the centreline, then the bank top each side
  // (where the ground stops rising after rising at least 0.15 m). Returns the measured section, or null.
  // Two kinds of evidence: the THALWEG (a trough within a few metres — a mapped or modelled line is often off the LiDAR
  // channel, or on the hillside above it; a V-shaped ravine fixes the position even without distinct banks), and the BANKS
  // (a bank-to-bank channel of plausible width, which fixes width and depth too).
  function measureSection(h, x, z, nrm, Winf) {
    const R = clamp(2.2 * Winf + 3, 4, 32), step = clamp(Winf / 8, 0.15, 0.5), win = Math.max(3, 2 * Winf);
    // The nearest TROUGH to the line, not merely the lowest ground: on a hillside the lowest point within a few metres is just
    // further downhill. Local minima are scored by how clearly the ground rises both sides, less a cost for distance.
    const T = [], Z = [];
    for (let t = -win; t <= win + 1e-9; t += step) { T.push(t); Z.push(h(x + nrm[0] * t, z + nrm[1] * t)); }
    // A small stream in a 1 m DEM has a flat floor a metre or two wide, so the rise is looked for out to a couple of metres
    // beyond the inferred width, taking the highest ground reached on each side rather than the height at one distance.
    const d2 = clamp(1.2 * Winf + 1, 2, 4), k = Math.max(1, Math.round(0.6 / step)), d2s = Math.max(k, Math.round(d2 / step));
    const reach = (i, dir) => { let m = -Infinity; for (let j = 1; j <= d2s; j++) { const q = i + dir * j; if (q < 0 || q >= Z.length) break; m = Math.max(m, Z[q]); } return m - Z[i]; };
    let best = -1, bestScore = -Infinity;
    for (let i = k; i < T.length - k; i++) {
      let isMin = true; for (let j = i - k; j <= i + k; j++) if (Z[j] < Z[i] - 1e-6) { isMin = false; break; }
      if (!isMin) continue;
      const rl = reach(i, 1), rr = reach(i, -1), sc = Math.min(rl, rr) - 0.04 * Math.abs(T[i]);
      if (sc > bestScore) { bestScore = sc; best = i; }
    }
    let t0, zmin, atEdge;
    if (best >= 0) { t0 = T[best]; zmin = Z[best]; atEdge = false; }
    else { let m = 0; for (let i = 1; i < Z.length; i++) if (Z[i] < Z[m]) m = i; t0 = T[m]; zmin = Z[m]; atEdge = true; }
    // A bank top is the convex break at the head of the bank: the ground stops rising, or its cross-slope falls below half the
    // steepest it reached (a gully cut into a hillside never flattens, but its rim is still a break of slope).
    const side = (dir) => {
      let maxRise = 0, top = null, flat = 0, prev = zmin, maxSlope = 0;
      for (let t = step; t <= R; t += step) {
        const v = h(x + nrm[0] * (t0 + dir * t), z + nrm[1] * (t0 + dir * t)), rise = v - zmin;
        if (rise > maxRise + 0.005) { maxRise = rise; flat = 0; } else flat += step;
        const slope = (v - prev) / step; prev = v;
        if (t >= 2 * step) maxSlope = Math.max(maxSlope, slope);
        if (maxRise >= 0.15 && (slope < Math.max(0.1, 0.45 * maxSlope) || flat >= 0.8)) { top = t - (flat >= 0.8 ? flat : step * 0.5); break; }
      }
      return { top: top == null ? R : Math.max(step, top), rise: top == null ? maxRise : h(x + nrm[0] * (t0 + dir * top), z + nrm[1] * (t0 + dir * top)) - zmin, found: top != null };
    };
    const L = side(1), Rr = side(-1), depth = Math.min(L.rise, Rr.rise), width = L.top + Rr.top;
    const riseTo = (dir) => { let m = 0; for (let t = step; t <= d2 + 1e-9; t += step) m = Math.max(m, h(x + nrm[0] * (t0 + dir * t), z + nrm[1] * (t0 + dir * t)) - zmin); return m; };
    const trough = !atEdge && Math.min(riseTo(1), riseTo(-1)) >= 0.2;
    return { t0, zmin, hL: L.top, hR: Rr.top, depth, width, trough, evident: trough && L.found && Rr.found && depth >= 0.25 && width >= 0.35 * Winf && width <= 4 * Winf + 3 };
  }
  // Confinement 0–1: how much of a band 6 W either side is low ground (floodplain) versus valley wall.
  function confinement(h, x, z, nrm, W, zBank, D) {
    const R = Math.max(6, 6 * W), step = Math.max(0.5, R / 24); let low = 0, all = 0;
    for (let t = W / 2 + step; t <= R; t += step) for (const sg of [-1, 1]) { all++; if (h(x + nrm[0] * t * sg, z + nrm[1] * t * sg) < zBank + Math.max(1, D)) low++; }
    return clamp(1 - (low / Math.max(1, all)) * 1.25, 0, 1);
  }

  /* ---------------------------------------------------------------- building one reach */
  function buildReach(line, env, o, id) {
    const h = env.height;
    let pts = line.pts.map((p) => [p[0], p[1]]);
    if (pts.length < 2) return null;
    pts = resample(chaikin(pts, 2), 1);
    if (pts.length < 4) return null;
    // Upstream end first (the end that stands higher).
    if (h(pts[0][0], pts[0][1]) < h(pts[pts.length - 1][0], pts[pts.length - 1][1])) pts.reverse();
    let F = frames(pts);
    const areaAt = (x, z) => (env.area ? env.area(x, z) : 0);
    const n0 = pts.length;
    // A SKETCHED line (the watercourse studio's visual mode) gives its own width and depth and is not snapped to the DEM.
    const fixedW = Number.isFinite(line.width) && line.width > 0 ? line.width : null, snap = line.snap !== false;
    let Winf = pts.map((p) => { if (fixedW) return fixedW; const A = areaAt(p[0], p[1]); return A > 0 ? widthFromArea(A) : (ORDER_W[clamp(line.order || 1, 1, 6)] || 1); });
    // Downstream, width never shrinks by much: area only grows along a channel.
    for (let i = 1; i < n0; i++) Winf[i] = Math.max(Winf[i], Winf[i - 1] * 0.97);
    Winf = smoothArr(Winf, 6);
    // Measure the DEM at every metre.
    const M = pts.map((p, i) => measureSection(h, p[0], p[1], F.N[i], Winf[i]));
    const ev0 = snap ? smoothArr(M.map((m) => (m.evident ? 1 : 0)), 4).map((v) => smoothstep(0.25, 0.75, v)) : M.map(() => 0);
    const pos0 = snap ? smoothArr(M.map((m) => (m.trough ? 1 : 0)), 4).map((v) => smoothstep(0.2, 0.7, v)) : M.map(() => 0);
    // Snap to the DEM channel: the centre between measured bank tops, or the thalweg of a trough; elsewhere stay on the line.
    // Snapping is relative to the line, so a line that runs a few metres off the channel is brought onto it.
    let off = M.map((m, i) => (m.evident ? m.t0 + (m.hL - m.hR) / 2 : m.trough ? m.t0 : 0));
    off = smoothArr(off, 3).map((v, i) => v * Math.max(ev0[i], pos0[i]));
    off = off.map((v, i) => clamp(v, -Math.max(3, Winf[i] * 2), Math.max(3, Winf[i] * 2)));
    // Meander where the channel is reconstructed and the valley floor leaves room: wavelength ~11 W, amplitude damped where
    // the offset point stands higher than the centreline (it must stay on the valley floor) and at the reach ends.
    const seed = (o.seed * 7919 + id * 104729) >>> 0, ph = hash(seed, 1) * 6.283;
    let acc = 0; const mer = new Array(n0).fill(0);
    for (let i = 0; i < n0; i++) {
      const W = Winf[i]; acc += 1 / Math.max(1.5, 11 * W);
      const room = 1 - Math.max(ev0[i], pos0[i]), taper = smoothstep(0, 12, F.s[i]) * smoothstep(0, 12, F.s[n0 - 1] - F.s[i]);
      let A = W * (0.55 + 0.35 * noise1(seed, F.s[i] / (25 * W + 5))) * room * taper * o.meander * (line.sinuous ? 0.35 : 1) * (Number.isFinite(line.meander) ? line.meander : 1);
      const y = Math.sin(acc * 6.283 + ph) + 0.25 * Math.sin(acc * 15.7 + ph * 2);
      let d = A * y;
      const zc = h(pts[i][0], pts[i][1]), zo = h(pts[i][0] + F.N[i][0] * d, pts[i][1] + F.N[i][1] * d), rise = zo - zc;
      if (rise > 0.1) d *= clamp(1 - (rise - 0.1) / 0.5, 0, 1);
      mer[i] = d;
    }
    const merS = smoothArr(mer, 2);
    let cl = pts.map((p, i) => [p[0] + F.N[i][0] * (off[i] + merS[i]), p[1] + F.N[i][1] * (off[i] + merS[i])]);
    // Final stations, spaced by the channel's size.
    const Wmed = [...Winf].sort((a, b) => a - b)[Math.floor(n0 / 2)], ds = clamp(Wmed / 5, 0.3, 0.9);
    cl = resample(chaikin(cl, 1), ds);
    const n = cl.length; if (n < 3) return null;
    F = frames(cl);
    const fr = (i) => Math.min(n0 - 1, Math.round(F.s[i] / Math.max(1e-6, F.s[n - 1]) * (n0 - 1))); // station → analysis sample
    const ev = cl.map((_, i) => ev0[fr(i)]), pos = cl.map((_, i) => Math.max(ev0[fr(i)], pos0[fr(i)]));
    const kap = smoothArr(curvature(F.T, F.s, Math.max(2, Math.round(Wmed / ds))), Math.max(1, Math.round(Wmed / ds / 2)));
    // Width: measured where evident, inferred elsewhere; varies along the reach.
    let W = cl.map((p, i) => { const m = M[fr(i)], wi = Winf[fr(i)]; return lerp(wi, clamp(m.width, 0.5 * wi, 3 * wi), m.evident ? ev[i] : 0); });
    W = smoothArr(W, Math.round(2 * Wmed / ds)).map((w, i) => Math.max(o.minWidth, w * (1 + 0.16 * noise1(seed + 3, F.s[i] / (2.5 * w + 1)))));
    // Bank tops (DEM) and depth: measured trough plus an inferred water depth (LiDAR does not see a submerged bed).
    const st = cl.map((p, i) => ({ x: p[0], z: p[1], tx: F.T[i][0], tz: F.T[i][1], nx: F.N[i][0], nz: F.N[i][1], s: F.s[i], W: W[i], ev: ev[i], pos: pos[i], k: kap[i] }));
    for (const q of st) {
      const hw = q.W / 2, Dinf = Number.isFinite(line.depth) && line.depth > 0 ? line.depth : depthFromWidth(q.W);
      q.zTopL = h(q.x + q.nx * hw, q.z + q.nz * hw); q.zTopR = h(q.x - q.nx * hw, q.z - q.nz * hw);
      const zBank = Math.min(q.zTopL, q.zTopR), zDem = h(q.x, q.z), dm = Math.max(0, zBank - zDem);
      q.D = lerp(Dinf, Math.max(dm + 0.25 * Dinf, 0.55 * Dinf), q.ev) * o.incision;
      q.zBank = zBank;
    }
    // Gradual changes of incision, then the bed (monotonic downstream).
    const Dsm = smoothArr(st.map((q) => q.D), Math.round(4 * Wmed / ds));
    let zt = st.map((q, i) => q.zBank - Dsm[i]);
    zt = smoothArr(zt, Math.round(Wmed / ds));
    for (let i = 1; i < n; i++) zt[i] = Math.min(zt[i], zt[i - 1]);
    // ...but never more than ~1.8 times its own depth below its banks: where the ground rises across the line (a sill, a DEM
    // bump) the bed rises over it and the water ponds behind it, rather than a trench being cut through.
    zt = zt.map((v, i) => Math.max(v, st[i].zBank - 1.8 * Dsm[i]));
    st.forEach((q, i) => { q.D = Math.max(0.08, q.zBank - zt[i]); q.ztm = zt[i]; q.Dt = Dsm[i]; });
    // Slope and confinement.
    const win = Math.max(3, Math.round(3 * Wmed / ds));
    st.forEach((q, i) => {
      const a = Math.max(0, i - win), b = Math.min(n - 1, i + win);
      q.slope = Math.max(0, (zt[a] - zt[b]) / Math.max(1e-6, st[b].s - st[a].s));
      q.conf = confinement(h, q.x, q.z, [q.nx, q.nz], q.W, q.zBank, q.D);
    });
    const slopeS = smoothArr(st.map((q) => q.slope), win);
    st.forEach((q, i) => { q.slope = slopeS[i]; q.regime = Number.isInteger(line.regime) ? clamp(line.regime, 0, 3) : q.slope < 0.005 ? 0 : q.slope < 0.03 ? 1 : q.slope < 0.08 ? 2 : 3; });
    return { id, source: line.source || 'modelled', order: line.order || 1, name: line.name || '', st, ds, seed, Wmed, grainShift: Number.isFinite(line.grain) ? line.grain : 0, stage: Number.isFinite(line.stage) ? line.stage : null };
  }

  /* ---------------------------------------------------------------- 4. morphology (and 3. substrate) */
  function shapeReach(r, o) {
    const st = r.st, n = st.length, seed = r.seed, R = rng(seed + 11);
    // Large wood: one piece every ~30–70 m (more on small forest streams), each with a scour pool just downstream.
    r.wood = []; r.scour = [];
    for (let s = 15 + R() * 25; s < st[n - 1].s - 5; s += (30 + R() * 40) * clamp(r.Wmed / 3, 0.6, 1.6)) { r.wood.push(s); r.scour.push(s + r.Wmed * 0.9); }
    // Step lines for step–pool reaches.
    let stepNext = 0, stepStart = 0;
    let phase = hash(seed, 5) * 6.283, acc = 0;
    for (let i = 0; i < n; i++) {
      const q = st[i], W = q.W, curv = clamp(Math.abs(q.k) * W * 3, 0, 1);
      acc += (i ? q.s - st[i - 1].s : 0) / ((q.regime === 0 ? 7 : 6) * W);
      let p; // "poolness" 0..1
      if (q.regime <= 1) p = clamp(0.43 + 0.36 * Math.cos(acc * 6.283 + phase) * (1 - curv) + 0.38 * curv, 0, 1);
      else if (q.regime === 2) {
        if (q.s >= stepNext) { stepStart = q.s; stepNext = q.s + W * (1.6 + 1.6 * hash(seed, i)); }
        const u = (q.s - stepStart) / Math.max(0.3, stepNext - stepStart); p = u < 0.72 ? 0.8 : u < 0.86 ? 0.45 : 0.15; q.stepU = u;
      } else p = 0.3;
      for (const sc of r.scour) { const d = q.s - sc; if (Math.abs(d) < 0.8 * W) p = Math.max(p, 0.9 * (1 - Math.abs(d) / (1.6 * W))); }
      q.p = p;
      q.unit = q.regime === 3 ? UNIT.cascade : q.regime === 2 ? (q.stepU >= 0.86 ? UNIT.step : p > 0.6 ? UNIT.pool : UNIT.run) : p > 0.62 ? UNIT.pool : p < 0.38 ? (q.regime === 0 ? UNIT.glide : UNIT.riffle) : q.regime === 0 ? UNIT.glide : UNIT.run;
    }
    // Step–pool beds are staircases: flat pools held at the next lip, dropping at the lip.
    for (let i = n - 2; i >= 0; i--) { const q = st[i]; if (q.regime === 2 && q.unit !== UNIT.step) q.ztm = Math.min(q.ztm, Math.max(st[i + 1].ztm + 0.002, q.ztm - 0.6 * q.D)); }
    for (let i = 1; i < n; i++) st[i].ztm = Math.min(st[i].ztm, st[i - 1].ztm);
    for (const q of st) { q.ztm = Math.max(q.ztm, q.zBank - 1.8 * q.Dt); q.D = Math.max(0.08, q.zBank - q.ztm); }
    // Widths respond to the unit and to confinement; asymmetry and banks to the bends.
    const pS = smoothArr(st.map((q) => q.p), 2);
    const aS = smoothArr(st.map((q) => clamp(-q.k * q.W * 2.4, -1, 1)), 3);
    for (let i = 0; i < n; i++) {
      const q = st[i]; q.p = pS[i];
      q.W *= (1 + 0.12 * smoothstep(0.55, 0.85, q.p) - 0.05 * smoothstep(0.45, 0.15, q.p)) * (1 - 0.12 * q.conf);
      q.a = aS[i];
      const D = q.D, outerSteep = 1 - 0.4 * (q.regime === 0 ? 1 : 0); // lowland silt banks slump rather than stand vertical
      // Bank angle (from horizontal) each side: outer bank steep, inner bank gentle (point bar), confinement steepens both.
      const th = (outer) => (lerp(42, outer ? 72 : 22, Math.abs(q.a)) + 10 * q.conf) * Math.PI / 180;
      const thL = th(q.a > 0) * (q.a > 0 ? outerSteep : 1), thR = th(q.a < 0) * (q.a < 0 ? outerSteep : 1);
      q.hwL = q.W / 2; q.hwR = q.W / 2;
      q.off = clamp(q.a * 0.26 * q.W, -q.W * 0.3, q.W * 0.3);
      q.tL = Math.max(q.off + 0.12 * q.W, q.hwL - D / Math.tan(thL)); q.tR = Math.max(-q.off + 0.12 * q.W, q.hwR - D / Math.tan(thR)); // distances from the centre
      // Undercut on the outer bank of a bend (cohesive, vegetated banks), growing with depth and curvature.
      const uc = o.undercut * Math.min(0.45, 0.3 * D) * smoothstep(0.25, 0.8, Math.abs(q.a)) * (q.regime === 3 ? 0.3 : 1);
      q.ucL = q.a > 0 ? uc : 0; q.ucR = q.a < 0 ? uc : 0;
      // Point bar on the inner side; bed relief deepest at the thalweg.
      q.bar = 0.55 * D * smoothstep(0.2, 0.8, Math.abs(q.a)) * (q.regime <= 1 ? 1 : 0.4);
      // The bed: pools deepened, riffle crests raised, scour below wood (geometry the DEM cannot give).
      q.zbed = q.ztm - 0.38 * D * smoothstep(0.55, 0.9, q.p) + 0.1 * D * smoothstep(0.42, 0.18, q.p);
      q.zTopL = Math.max(q.zTopL, q.zbed + 0.05); q.zTopR = Math.max(q.zTopR, q.zbed + 0.05);
    }
    // 3. Substrate: grain size 0 silt · 0.25 sand · 0.5 gravel · 0.75 cobble · 1 boulder; organic share; per station.
    for (let i = 0; i < n; i++) {
      const q = st[i], base = [0.18, 0.5, 0.8, 0.95][q.regime];
      q.grain = clamp(base + 0.18 * (q.unit === UNIT.riffle ? 1 : 0) - 0.28 * smoothstep(0.6, 0.9, q.p) + 0.1 * noise1(seed + 7, q.s / 6) + 0.25 * o.substrate + (r.grainShift || 0), 0, 1);
      q.org = clamp((q.regime === 0 ? 0.55 : 0.1) + 0.35 * smoothstep(0.6, 0.95, q.p) + 0.1 * noise1(seed + 9, q.s / 9), 0, 1);
    }
    setWater(r, o);
  }
  // Water surface: the stage (share of bankfull depth above the bed's long profile); pools sit deeper under the same surface.
  function setWater(r, o) {
    if (r.designed) return; // a designed reach's water comes from its hydraulics (watercourse.js)
    const st = r.st, n = st.length, stage = Number.isFinite(r.stage) ? r.stage : o.stage;
    // Filled from downstream: the surface never rises downstream, and behind a rise in the bed the water ponds; never over the banks.
    for (const q of st) q.zw = q.ztm + stage * q.D;
    for (let i = n - 2; i >= 0; i--) st[i].zw = Math.max(st[i].zw, st[i + 1].zw);
    for (const q of st) q.zw = Math.min(q.zw, q.zBank - 0.04);
    for (const q of st) {
      q.wet = q.zw > q.zbed + 0.01;
      q.wL = q.wet ? wetEdge(q, 1, q.zw) : q.off; q.wR = q.wet ? wetEdge(q, -1, q.zw) : -q.off;
    }
  }
  function wetEdge(q, sg, zw) { let nPrev = q.off; for (let t = q.off; sg > 0 ? t <= q.hwL : t >= -q.hwR; t += sg * 0.04) { if (profile(q, t) >= zw) return lerpEdge(q, nPrev, t, zw); nPrev = t; } return sg > 0 ? q.hwL : -q.hwR; }
  function lerpEdge(q, a, b, zw) { const za = profile(q, a), zb = profile(q, b); return za === zb ? b : a + (b - a) * clamp((zw - za) / (zb - za), 0, 1); }

  /* The cross-section: bed elevation at lateral offset n (m, + left) at a station; null beyond the bank tops. */
  function profile(q, n) {
    if (q.secZ) { // a DESIGNED reach (watercourse.js) carries its own section, sampled across the bankfull top
      if (n > q.hwL + 1e-9 || n < -q.hwR - 1e-9) return null; const O = q.secO, Z = q.secZ, m = O.length; if (n <= O[0]) return Z[0]; if (n >= O[m - 1]) return Z[m - 1];
      let k = 1; while (k < m - 1 && O[k] < n) k++; return Z[k - 1] + (Z[k] - Z[k - 1]) * (n - O[k - 1]) / Math.max(1e-9, O[k] - O[k - 1]); }
    const left = n >= q.off, top = left ? q.hwL : q.hwR, toe = left ? q.tL : q.tR, an = Math.abs(n), dn = left ? n - q.off : q.off - n;
    if (an > top + 1e-9) return null;
    const inner = left ? q.a < 0 : q.a > 0, bar = inner ? q.bar : 0, relief = 0.42 * q.D;
    const span = Math.max(1e-6, (left ? toe - q.off : toe + q.off));
    if (dn <= span) { const u = clamp(dn / span, 0, 1); return q.zbed + relief * Math.pow(u, 1.7) + bar * smoothstep(0.15, 1, u); }
    const zToe = q.zbed + relief + bar, zTop = left ? q.zTopL : q.zTopR, u = clamp((an - toe) / Math.max(1e-6, top - toe), 0, 1);
    const outer = left ? q.a > 0 : q.a < 0, A = Math.abs(q.a);
    const shape = outer ? lerp(Math.pow(u, 0.8), 1 - Math.pow(1 - u, 2.4), A) : lerp(Math.pow(u, 0.8), smoothstep(0, 1, u), A);
    return zToe + (zTop - zToe) * shape;
  }

  /* ---------------------------------------------------------------- the network */
  function buildNetwork(lines, env, opts = {}) {
    const o = Object.assign({}, DEFAULTS, opts), reaches = [];
    lines.forEach((l, i) => {
      // A prebuilt reach (a designed watercourse): its stations already hold the bed, the banks, the water and the substrate.
      if (l.reach && l.reach.st && l.reach.st.length > 2) { reaches.push({ id: i, source: l.source || 'design', order: l.order || 2, name: l.name || '', st: l.reach.st, ds: l.reach.ds, seed: (o.seed * 7919 + i * 104729) >>> 0, Wmed: l.reach.Wmed, wood: [], scour: [], designed: true }); return; }
      const r = buildReach(l, env, o, i); if (r) { shapeReach(r, o); reaches.push(r); } });
    const net = { version: VERSION, o, reaches, env };
    index(net);
    return net;
  }
  // Re-apply the adjustable options that do not move the centreline (incision, stage, undercut, substrate).
  function adjust(net, opts) {
    const lines = net.reaches.map((r) => ({ id: r.id }));
    void lines;
    Object.assign(net.o, opts);
    return net;
  }
  function index(net) {
    const C = 6, cells = new Map(); net.cell = C; net.cells = cells;
    net.reaches.forEach((r, ri) => r.st.forEach((q, i) => {
      const k = Math.floor(q.x / C) + ',' + Math.floor(q.z / C); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(ri, i);
    }));
    let maxHw = 0; for (const r of net.reaches) for (const q of r.st) maxHw = Math.max(maxHw, q.hwL + q.ucL, q.hwR + q.ucR);
    net.maxHw = maxHw;
  }
  // Nearest station (and the signed offset) to a point, within `radius` metres; optionally within one reach.
  function nearest(net, x, z, radius, onlyReach) {
    const C = net.cell, R = Math.ceil(radius / C); let best = null, bd = radius * radius;
    const cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let i = cx - R; i <= cx + R; i++) for (let j = cz - R; j <= cz + R; j++) {
      const a = net.cells.get(i + ',' + j); if (!a) continue;
      for (let k = 0; k < a.length; k += 2) {
        if (onlyReach != null && a[k] !== onlyReach) continue;
        const q = net.reaches[a[k]].st[a[k + 1]], dx = x - q.x, dz = z - q.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = { ri: a[k], i: a[k + 1], q, n: dx * q.nx + dz * q.nz, along: dx * q.tx + dz * q.tz }; }
      }
    }
    return best;
  }

  /* 5. RIPARIAN ZONES. What is at (x, z): zone, height above the water, and the channel numbers there. Zones:
   *   water · bar (exposed active bed: no vegetation) · lowbank · bank · top (within 3 m of the bank top) ·
   *   floodplain (within ~15 m and < 1.5 m above the bank) · none. */
  function query(net, x, z, groundZ) {
    if (!net || !net.reaches.length) return null;
    const b = nearest(net, x, z, Math.min(30, net.maxHw + 16));
    if (!b) return null;
    const q = b.q, n = b.n, an = Math.abs(n), left = n >= q.off, top = left ? q.hwL : q.hwR, toe = left ? q.tL : q.tR, uc = left ? q.ucL : q.ucR;
    const zTop = left ? q.zTopL : q.zTopR, prof = profile(q, n), zg = groundZ != null ? groundZ : prof != null ? prof : zTop;
    const hab = zg - q.zw;
    let zone;
    if (an <= top && n <= q.wL && n >= q.wR && q.wet) zone = 'water';
    else if (an <= toe) zone = 'bar';
    else if (an <= top + uc) zone = hab < 0.35 * q.D + 0.1 ? 'lowbank' : 'bank';
    else if (an <= top + 3) zone = 'top';
    else if (an <= top + 15 && zg - zTop < 1.5) zone = 'floodplain';
    else zone = 'none';
    return { zone, n, an, top, toe, hab, zw: q.zw, zbed: q.zbed, zTop, D: q.D, W: q.W, unit: UNIT_NAMES[q.unit], regime: REGIMES[q.regime], ev: q.ev, grain: q.grain, profile: prof, reach: b.ri, s: q.s };
  }

  /* ---------------------------------------------------------------- 2. terrain modification */
  /* A carved copy of a surface grid (w × h samples spanning width × depth metres, centred on the origin). The terrain is only
   * ever LOWERED: inside the banks to the channel profile (less a margin, so the higher-resolution bed and bank meshes lie on
   * top of it), under an undercut to the cavity floor. */
  function carve(net, grid, width, depth, margin = 0.12) {
    const { values, w, h } = grid, out = Float32Array.from(values), cx = width / (w - 1), cz = depth / (h - 1);
    for (let ri = 0; ri < net.reaches.length; ri++) {
      const r = net.reaches[ri]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, hw = 0;
      for (const q of r.st) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); hw = Math.max(hw, q.hwL + q.ucL, q.hwR + q.ucR); }
      const pad = hw + Math.max(cx, cz) * 1.5;
      const i0 = clamp(Math.floor((x0 - pad) / cx + (w - 1) / 2), 0, w - 1), i1 = clamp(Math.ceil((x1 + pad) / cx + (w - 1) / 2), 0, w - 1);
      const j0 = clamp(Math.floor((z0 - pad) / cz + (h - 1) / 2), 0, h - 1), j1 = clamp(Math.ceil((z1 + pad) / cz + (h - 1) / 2), 0, h - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i - (w - 1) / 2) * cx, z = (j - (h - 1) / 2) * cz, b = nearest(net, x, z, pad, ri);
        if (!b || Math.abs(b.along) > r.ds * 1.5 && (b.i === 0 || b.i === r.st.length - 1)) continue; // beyond the reach ends
        const q = b.q, n = b.n, left = n >= q.off, top = left ? q.hwL : q.hwR, uc = left ? q.ucL : q.ucR, an = Math.abs(n);
        let zc = null;
        if (an <= top) zc = profile(q, n) - margin;
        else if (an <= top + uc) { const zToe = profile(q, (left ? 1 : -1) * (left ? q.tL : q.tR)), zTop = left ? q.zTopL : q.zTopR; zc = zToe + 0.25 * (zTop - zToe); }
        if (zc != null) { const k = j * w + i; if (zc < out[k]) out[k] = zc; }
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- the three surfaces */
  /* Vertex layout (10 floats): position xyz, normal xyz, attr4. Bed: [0, grain, organic, wet]. Banks: [1, height share up the
   * bank (0 toe → 1 top; > 1 apron), roots/soil exposure, fade (1 → 0 at the apron's outer edge)]. Water: [depth, flow
   * (riffle/step fast, pool slow), unit, distance along]. */
  function stripMesh(rows, attrOf) {
    const R = rows.length, C = rows[0].length, v = new Float32Array(R * C * 10), idx = [];
    const P = (r, c) => rows[r][c].p;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const a = P(Math.max(0, r - 1), c), b = P(Math.min(R - 1, r + 1), c), l = P(r, Math.max(0, c - 1)), rr = P(r, Math.min(C - 1, c + 1));
      const t1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t2 = [rr[0] - l[0], rr[1] - l[1], rr[2] - l[2]];
      let nx = t1[1] * t2[2] - t1[2] * t2[1], ny = t1[2] * t2[0] - t1[0] * t2[2], nz = t1[0] * t2[1] - t1[1] * t2[0];
      if (ny < 0 && !rows[r][c].down) { nx = -nx; ny = -ny; nz = -nz; }
      const ln = Math.hypot(nx, ny, nz) || 1, o = (r * C + c) * 10, p = P(r, c), at = attrOf(rows[r][c]);
      v[o] = p[0]; v[o + 1] = p[1]; v[o + 2] = p[2]; v[o + 3] = nx / ln; v[o + 4] = ny / ln; v[o + 5] = nz / ln; v[o + 6] = at[0]; v[o + 7] = at[1]; v[o + 8] = at[2]; v[o + 9] = at[3];
    }
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const k = r * C + c; idx.push(k, k + C, k + 1, k + 1, k + C, k + C + 1); }
    return { v, i: new Uint32Array(idx), rows: R, cols: C };
  }
  function merge(parts) {
    let nv = 0, ni = 0; for (const p of parts) { nv += p.v.length; ni += p.i.length; }
    const v = new Float32Array(nv), i = new Uint32Array(ni); let ov = 0, oi = 0;
    for (const p of parts) { v.set(p.v, ov); const base = ov / 10; for (let k = 0; k < p.i.length; k++) i[oi + k] = p.i[k] + base; ov += p.v.length; oi += p.i.length; }
    return { v, i };
  }
  function meshes(net) {
    const bed = [], banks = [], water = [], A = net.o.apron, h = net.env.height;
    for (const r of net.reaches) {
      const st = r.st;
      // Bed: toe to toe, 11 samples across.
      const BC = 11;
      bed.push(stripMesh(st.map((q) => { const row = []; for (let c = 0; c < BC; c++) { const n = lerp(-q.tR, q.tL, c / (BC - 1)), y = profile(q, n); row.push({ p: [q.x + q.nx * n, y, q.z + q.nz * n], q, n, y }); } return row; }),
        (e) => [0, clamp(e.q.grain + (Math.abs(e.n - e.q.off) > 0.3 * e.q.W ? -0.08 : 0.06), 0, 1), e.q.org * (e.y < e.q.zw ? 1 : 0.6), e.y < e.q.zw ? 1 : 0]));
      // Banks, each side: toe → bank (undercut outward under the lip) → lip → apron onto the terrain.
      for (const sg of [1, -1]) {
        bank: {
          const rows = st.map((q) => {
            const left = sg > 0, toe = left ? q.tL : q.tR, top = left ? q.hwL : q.hwR, uc = left ? q.ucL : q.ucR, zTop = left ? q.zTopL : q.zTopR;
            const zToe = profile(q, sg * toe), at = (n, y, u, down) => ({ p: [q.x + q.nx * n, y, q.z + q.nz * n], q, u, down, ex: left ? Math.max(0, q.a) : Math.max(0, -q.a) });
            const row = [at(sg * toe, zToe, 0)];
            for (const u of [0.18, 0.36, 0.54, 0.72, 0.88]) {
              const nn = lerp(toe, top, u) + uc * Math.pow(Math.sin(Math.PI * Math.min(1, u / 0.94)), 0.7) * 1.05;
              row.push(at(sg * nn, uc > 0 ? lerp(zToe, zTop, Math.pow(u, 0.9)) : profile(q, sg * Math.min(top, lerp(toe, top, u))), u, uc > 0.02 && u > 0.6));
            }
            const lipT = uc > 0.02 ? Math.min(0.25, 0.12 + 0.12 * q.D) : 0.02;
            row.push(at(sg * (top - 0.04), zTop - lipT, 0.97, uc > 0.02), at(sg * top, zTop, 1));
            for (const f of [0.35, 1]) { const nn = top + A * f; row.push(at(sg * nn, h(q.x + q.nx * sg * nn, q.z + q.nz * sg * nn), 1 + f)); }
            return row;
          });
          banks.push(stripMesh(sg > 0 ? rows : rows.map((rw) => rw.slice().reverse()), (e) => [1, e.u, clamp(0.25 + 0.75 * e.ex, 0, 1) * (1 - smoothstep(0.75, 1, e.u)), e.u > 1 ? clamp(2 - e.u, 0, 1) : 1]));
        }
      }
      // Water: between the wetted edges, at the water surface.
      const runs = []; let cur = [];
      for (const q of st) { if (q.wet && q.wL - q.wR > 0.05) cur.push(q); else { if (cur.length > 1) runs.push(cur); cur = []; } }
      if (cur.length > 1) runs.push(cur);
      for (const run of runs) {
        const WC = 7;
        water.push(stripMesh(run.map((q) => { const row = []; for (let c = 0; c < WC; c++) { const n = lerp(q.wR, q.wL, c / (WC - 1)); row.push({ p: [q.x + q.nx * n, q.zw, q.z + q.nz * n], q, d: Math.max(0, q.zw - (profile(q, n) ?? q.zw)) }); } return row; }),
          (e) => [e.d, e.q.unit === UNIT.riffle || e.q.unit === UNIT.step || e.q.unit === UNIT.cascade ? 1 : e.q.unit === UNIT.pool ? 0.15 : 0.5, e.q.unit, e.q.s]));
      }
    }
    return { bed: bed.length ? merge(bed) : null, banks: banks.length ? merge(banks) : null, water: water.length ? merge(water) : null };
  }

  /* ---------------------------------------------------------------- instances: cobbles, boulders, wood, root wads */
  function scatter(net) {
    const rocks = [], wood = [], rootwads = [];
    for (const r of net.reaches) {
      const R = rng(r.seed + 23), st = r.st;
      for (let i = 0; i < st.length; i++) {
        const q = st[i], ds = i ? q.s - st[i - 1].s : r.ds;
        // Cobbles and boulders on the bed and bars: more and larger with coarser substrate; boulder lines at step lips.
        const dens = (q.grain > 0.55 ? (q.grain - 0.5) * 2.4 : 0) * q.W * ds * 0.6 + (q.unit === UNIT.step ? q.W * 1.4 * ds : 0);
        let k = Math.floor(dens + R());
        while (k-- > 0) {
          const n = lerp(-q.tR, q.tL, R()), sz = q.unit === UNIT.step || q.regime === 3 ? 0.35 + R() * 0.6 * Math.min(1.5, q.W / 3) : q.grain > 0.8 ? 0.2 + R() * 0.4 : 0.1 + R() * 0.16;
          const y = profile(q, n); if (y == null) continue;
          rocks.push({ x: q.x + q.nx * n + q.tx * (R() - 0.5) * ds, z: q.z + q.nz * n + q.tz * (R() - 0.5) * ds, y: y - sz * 0.35, scale: sz, yaw: R() * 6.283 });
        }
      }
      // Large wood across or along the channel, resting on the bank tops; root wads at undercut banks.
      for (const sw of r.wood) {
        const i = st.findIndex((q) => q.s >= sw); if (i < 0) continue; const q = st[i];
        const ang = (R() < 0.5 ? -1 : 1) * (0.35 + R() * 0.8), len = q.W * (1.3 + R() * 0.8) + 1.5;
        const yaw = Math.atan2(q.nz, q.nx) + ang;
        wood.push({ x: q.x + q.tx * (R() - 0.5), z: q.z + q.tz * (R() - 0.5), y: Math.min(q.zTopL, q.zTopR) - 0.15 - R() * 0.35 * q.D, scale: len, yaw, lean: 0 });
      }
      for (let i = 0; i < st.length; i += Math.max(1, Math.round(9 / r.ds))) {
        const q = st[i], uc = Math.max(q.ucL, q.ucR); if (uc < 0.12 || R() > 0.45) continue;
        const sg = q.ucL > q.ucR ? 1 : -1, top = sg > 0 ? q.hwL : q.hwR;
        rootwads.push({ x: q.x + q.nx * sg * (top - 0.2), z: q.z + q.nz * sg * (top - 0.2), y: (sg > 0 ? q.zTopL : q.zTopR) - 0.35, scale: 0.6 + R() * 0.5, yaw: R() * 6.283, lean: 0.5 });
      }
    }
    return { rocks, wood, rootwads };
  }

  function summary(net) {
    let len = 0, meas = 0, posM = 0, area = 0; const regimes = [0, 0, 0, 0], units = {};
    for (const r of net.reaches) for (let i = 1; i < r.st.length; i++) {
      const q = r.st[i], d = q.s - r.st[i - 1].s; len += d; meas += d * q.ev; posM += d * q.pos; regimes[q.regime] += d; units[UNIT_NAMES[q.unit]] = (units[UNIT_NAMES[q.unit]] || 0) + d; area += d * Math.max(0, q.wL - q.wR);
    }
    return { reaches: net.reaches.length, lengthM: len, measuredShare: len ? meas / len : 0, positionShare: len ? posM / len : 0, regimes: Object.fromEntries(REGIMES.map((k, i) => [k, regimes[i]])), units, wettedAreaM2: area };
  }

  return { VERSION, DEFAULTS, REGIMES, UNIT, UNIT_NAMES, widthFromArea, depthFromWidth, measureSection, buildNetwork, adjust, profile, query, carve, meshes, scatter, summary, setWater };
});
