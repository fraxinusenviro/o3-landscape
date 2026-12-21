/* OZONE erosion: landscape evolution on a square grid of heights in metres (1.93).
 *
 * One call, erode(H, n, cell, opts), wears down the land of a heightmap in place, in three passes:
 *
 *   STREAM POWER  rivers cut their valleys: each land cell is drawn toward the cell it drains to by f / (1 + f),
 *                 f = K · √A / d (A the area drained, in m²; d the distance to the receiver, in m), solved implicitly
 *                 downstream first (Braun and Willett 2013). The drainage is routed afresh every step over the ground as it
 *                 now is, by a priority flood from the sea, so every cell drains to the sea through any hollow. Cells in a
 *                 hollow (a lake) are not cut. A gentle uplift in proportion to the first heights keeps the ridges standing;
 *                 at the end the land is scaled back to the height of its highest point.
 *   PARTICLES     rain: droplets with inertia run down the slope, pick up sediment where they speed up and lay it down where
 *                 they slow (in the manner of Hans Beyer's 2015 droplet model), carving gullies and filling valley floors.
 *   THERMAL       talus: ground steeper than the angle of repose slumps onto lower neighbours.
 *
 * Cells marked fixed (the sea) and the grid's edge are the base level: never changed. Land is never cut below `floor`, so
 * the coastline the caller has drawn is kept. The same heights, seed and settings always give the same result.
 * Units are real ones, so the result does not depend on the cell size beyond what a grid of that size can show.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OzoneErosion = factory();
})(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const now = () => (typeof performance === 'object' ? performance.now() : Date.now());
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /** Base-level cells: those given, and a border two cells wide round the edge (every neighbour of a land cell is then
   *  inside the grid). */
  function fixedMask(n, fixed) {
    const count = n * n, FX = new Uint8Array(count);
    for (let k = 0; k < count; k++) { const i = k % n, j = (k / n) | 0; FX[k] = (fixed && fixed[k]) || i < 2 || j < 2 || i > n - 3 || j > n - 3 ? 1 : 0; }
    return FX;
  }
  /** The settings each pass is given, from one strength (0..1). */
  function plan(s) {
    return {
      steps: Math.round(10 + 22 * s), K: 0.0045 * s, uplift: 0.012 * s, lakeTol: 0.5,
      drops: 0.5 + 1.1 * s, life: 30, exaggerate: 1 + 1.5 * s, erodeRate: 0.3, depositRate: 0.3,
      talus: 33, thermalSteps: Math.round(3 + 7 * s),
    };
  }

  /* ------------------------------------------------------------------------------------------------- stream power */
  /* ROUTING: a priority flood from the outlets (fixed cells next to land) over the ground as it is, then each land cell's
   * receiver (the steepest neighbour taken before it) and the area it drains (m²). B: buffers kept between calls. */
  function router(n, cell, FX, land) {
    const count = n * n, L = land.length;
    const off = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1], dist = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2].map(d => d * cell);
    const F = new Float64Array(count), rank = new Int32Array(count), ord = new Int32Array(L), rcv = new Int32Array(count).fill(-1), rd = new Float32Array(count), A = new Float64Array(count);
    const heap = new Int32Array(count), hv = new Float64Array(count), seeds = [];
    for (let k = 0; k < count; k++) if (FX[k]) { for (let q = 0; q < 8; q++) { const m = k + off[q]; if (m >= 0 && m < count && !FX[m]) { seeds.push(k); break; } } }
    function route(H) {
      for (let t = 0; t < L; t++) rank[land[t]] = -1;
      let hn = 0, taken = 0;
      const push = (k, v) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; heap[i] = heap[p]; hv[i] = hv[p]; i = p; } heap[i] = k; hv[i] = v; };
      const pop = () => { const top = heap[0], lk = heap[--hn], lv = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; heap[i] = heap[c]; hv[i] = hv[c]; i = c; } heap[i] = lk; hv[i] = lv; return top; };
      for (const k of seeds) { F[k] = H[k]; push(k, H[k]); }
      while (hn) {
        const c = pop(); if (!FX[c]) { rank[c] = taken; ord[taken++] = c; } const fc = F[c];
        for (let q = 0; q < 8; q++) { const m = c + off[q]; if (FX[m] || rank[m] !== -1) continue; rank[m] = -2; const v = Math.max(H[m], fc + 1e-4); F[m] = v; push(m, v); }
      }
      // Receivers: the steepest neighbour among those taken before (the sea always counts as taken), so the order is
      // downstream first.
      for (let t = 0; t < taken; t++) {
        const k = ord[t]; let best = -1, bs = -Infinity, bd = cell;
        for (let q = 0; q < 8; q++) { const m = k + off[q]; if (!FX[m] && (rank[m] < 0 || rank[m] >= t)) continue; const sl = (F[k] - F[m]) / dist[q]; if (sl > bs) { bs = sl; best = m; bd = dist[q]; } }
        rcv[k] = best; rd[k] = bd; A[k] = cell * cell;
      }
      for (let t = taken - 1; t >= 0; t--) { const k = ord[t], r = rcv[k]; if (r >= 0 && !FX[r]) A[r] += A[k]; }
      return taken;
    }
    return { route, F, ord, rcv, rd, A };
  }

  function streamPower(H, n, cell, FX, land, P, S) {
    const L = land.length, R = router(n, cell, FX, land), { F, ord, rcv, rd, A } = R, H0 = new Float32Array(L);
    let top0 = -Infinity;
    for (let t = 0; t < L; t++) { const k = land[t]; H0[t] = Math.max(0, H[k] - (P.upliftBase || 0)); if (H[k] > top0) top0 = H[k]; }
    for (let step = 0; step < P.steps; step++) {
      const taken = R.route(H);
      for (let t = 0; t < L; t++) H[land[t]] += P.uplift * H0[t];
      // Incision, downstream first, each cell against its receiver's new height.
      for (let t = 0; t < taken; t++) {
        const k = ord[t], r = rcv[k]; if (r < 0 || F[k] - H[k] > P.lakeTol) continue;
        const hr = H[r], f = P.K * Math.sqrt(A[k]) / rd[k];
        if (S) { // TWO MATERIALS: the soft layer is cut softK times as fast; once through it, the rest of the step is the rock's
          const rk = H[k] - S[k], fs = f * P.softK; let h = (H[k] + fs * hr) / (1 + fs);
          if (h < rk) h = (rk + f * hr) / (1 + f);
          h = Math.max(h, hr, P.floor); if (h < H[k]) { H[k] = h; S[k] = Math.max(0, h - rk); } continue;
        }
        let h = (H[k] + f * hr) / (1 + f); h = Math.max(h, hr, P.floor); if (h < H[k]) H[k] = h;
      }
    }
    // Back to the height of the highest point, the coast where it was.
    let top = -Infinity; for (let t = 0; t < L; t++) if (H[land[t]] > top) top = H[land[t]];
    if (top > P.floor && top0 > P.floor) { const k = (top0 - P.floor) / (top - P.floor); for (let t = 0; t < L; t++) { const i = land[t]; if (H[i] > P.floor) { H[i] = P.floor + (H[i] - P.floor) * k; if (S) S[i] *= k; } } }
  }

  /* ---------------------------------------------------------------------------------------------------- particles */
  function particles(H, n, cell, FX, land, P, seed, S) {
    const rand = rng(seed), R = P.brush || (cell < 25 ? 3 : 2), bo = [], bw = []; let ws = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const d = Math.hypot(dx, dy); if (d <= R) { const w = 1 - d / R; bo.push(dy * n + dx); bw.push(w); ws += w; } }
    for (let i = 0; i < bw.length; i++) bw[i] /= ws;
    // Working units: a fall of 1 in the units below is a slope of about 60 over a cell, as the droplet model was tuned.
    const k = 0.0167 / cell * P.exaggerate, floor = P.floor, total = Math.round(P.drops * land.length);
    const inertia = 0.05, capF = 4, minCap = 0.01, evap = 0.012, grav = 4;
    let ghx = 0, ghy = 0;
    const hAt = (x, y) => { const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * n + ix, a = H[i], b = H[i + 1], c = H[i + n], d = H[i + n + 1];
      ghx = ((b - a) * (1 - fy) + (d - c) * fy) * k; ghy = ((c - a) * (1 - fx) + (d - b) * fx) * k; return (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy) * k; };
    for (let p = 0; p < total; p++) {
      const s0 = land[(rand() * land.length) | 0];
      let x = s0 % n + rand(), y = ((s0 / n) | 0) + rand(), dx = 0, dy = 0, sp = 1, w = 1, sed = 0;
      for (let l = 0; l < P.life; l++) {
        const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * n + ix;
        if (FX[i]) break;
        const h0 = hAt(x, y);
        dx = dx * inertia - ghx * (1 - inertia); dy = dy * inertia - ghy * (1 - inertia);
        const len = Math.hypot(dx, dy); if (len < 1e-12) break; dx /= len; dy /= len; x += dx; y += dy;
        if (x < 1 || y < 1 || x >= n - 2 || y >= n - 2) break;
        const dH = hAt(x, y) - h0, cap = Math.max(-dH * sp * w * capF, minCap);
        if (sed > cap || dH > 0) {
          const amt = dH > 0 ? Math.min(dH, sed) : (sed - cap) * P.depositRate; sed -= amt; const a = amt / k;
          if (!FX[i]) H[i] += a * (1 - fx) * (1 - fy); if (!FX[i + 1]) H[i + 1] += a * fx * (1 - fy);
          if (!FX[i + n]) H[i + n] += a * (1 - fx) * fy; if (!FX[i + n + 1]) H[i + n + 1] += a * fx * fy;
          if (S) { if (!FX[i]) S[i] += a * (1 - fx) * (1 - fy); if (!FX[i + 1]) S[i + 1] += a * fx * (1 - fy); if (!FX[i + n]) S[i + n] += a * (1 - fx) * fy; if (!FX[i + n + 1]) S[i + n + 1] += a * fx * fy; } // what is laid down is loose
        } else {
          const amt = Math.min((cap - sed) * P.erodeRate, -dH) / k;
          if (S) for (let b = 0; b < bw.length; b++) { // the soft layer first, softK times as fast, then the rock
            const j = i + bo[b]; if (j < 0 || j >= H.length || FX[j]) continue; const want = amt * bw[b], sj = S[j], es = sj > 0 ? Math.min(sj, want * P.softK) : 0;
            const e = Math.min(Math.max(0, H[j] - floor), es + Math.max(0, want - es / P.softK)); H[j] -= e; S[j] = Math.max(0, sj - e); sed += e * k;
          }
          else for (let b = 0; b < bw.length; b++) { const j = i + bo[b]; if (j < 0 || j >= H.length || FX[j]) continue; const e = Math.min(Math.max(0, H[j] - floor), amt * bw[b]); H[j] -= e; sed += e * k; }
        }
        sp = Math.sqrt(Math.max(0, sp * sp - dH * grav)); w *= 1 - evap;
      }
    }
  }

  /* ------------------------------------------------------------------------------------------------------ thermal */
  function thermal(H, n, cell, FX, land, P, S) {
    const off = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1], tan = Math.tan(P.talus * Math.PI / 180) * cell;
    const T = off.map((_, q) => tan * (q < 4 ? 1 : Math.SQRT2)), df = new Float64Array(8);
    // Loose ground (the soft layer, where there is one) stands at its own, lower angle; what slumps is loose where it lands.
    const ts = Math.tan((S ? P.softTalus : P.talus) * Math.PI / 180) * cell, TS = off.map((_, q) => ts * (q < 4 ? 1 : Math.SQRT2));
    for (let it = 0; it < P.thermalSteps; it++) for (let t = 0; t < land.length; t++) {
      const i = land[t], hi = H[i], TT = S && S[i] > 0.05 ? TS : T; let tot = 0, mx = 0;
      for (let q = 0; q < 8; q++) { const j = i + off[q]; const v = FX[j] ? 0 : hi - H[j] - TT[q]; df[q] = v; if (v > 0) { tot += v; if (v > mx) mx = v; } }
      if (tot <= 0) continue;
      const mv = Math.min(0.25 * mx, Math.max(0, hi - P.floor)); if (mv <= 0) continue;
      for (let q = 0; q < 8; q++) if (df[q] > 0) { H[i + off[q]] += mv * df[q] / tot; if (S) S[i + off[q]] += mv * df[q] / tot; }
      H[i] -= mv; if (S) S[i] = Math.max(0, S[i] - mv);
    }
  }

  /**
   * Wear down the land of H (Float32Array n × n, metres; changed in place). cell: metres between nodes.
   * opts: { strength 0..1, fixed: Uint8Array (1 = base level, never changed), seed, floor (metres, default 0.05),
   *         soft: Float32Array (a soft layer's thickness, m: see THE SOFT LAYER; plan.softK, plan.softTalus) }.
   * → { change: Float32Array (metres, + laid down, − worn away), soft (the soft layer left, m, or null), stats: { land, ms: {stream, particles, thermal, total}, cut, fill } }
   */
  function erode(H, n, cell, opts) {
    opts = opts || {};
    const s = clamp(+opts.strength || 0, 0, 1), count = n * n, t0 = now();
    if (!s) return null;
    const P = { ...plan(s), ...(opts.plan || {}), floor: opts.floor == null ? 0.05 : opts.floor }, stage = opts.stage || (() => {});
    const FX = fixedMask(n, opts.fixed);
    const land = []; for (let k = 0; k < count; k++) if (!FX[k]) land.push(k);
    const L = Int32Array.from(land), before = H.slice();
    // THE SOFT LAYER (1.97; opts.soft: its thickness a cell, in metres, the top of H): till, drift or any loose cover over the
    // rock. It is cut plan.softK times as fast as rock by the rivers and the rain and stands at plan.softTalus; what the rain
    // and the slumping lay down joins it. Without it, every cell is one material, as before.
    const S = opts.soft ? Float32Array.from(opts.soft) : null; if (S) { P.softK = P.softK || 3; P.softTalus = P.softTalus || 30; for (let k = 0; k < count; k++) if (FX[k]) S[k] = 0; }
    const t1 = now(); if (P.steps > 0 && P.K > 0) streamPower(H, n, cell, FX, L, P, S); stage('stream', H);
    const t2 = now(); if (P.drops > 0) particles(H, n, cell, FX, L, P, ((opts.seed | 0) * 7919 + 17) | 0, S); stage('particles', H);
    const t3 = now(); if (P.thermalSteps > 0) thermal(H, n, cell, FX, L, P, S); stage('thermal', H);
    const t4 = now(), change = new Float32Array(count); let cut = 0, fill = 0;
    for (const k of L) { const d = H[k] - before[k]; change[k] = d; if (d < cut) cut = d; if (d > fill) fill = d; }
    return { change, soft: S, stats: { land: L.length, strength: s, ms: { stream: Math.round(t2 - t1), particles: Math.round(t3 - t2), thermal: Math.round(t4 - t3), total: Math.round(t4 - t0) }, cut, fill } };
  }
  /** The drainage of H as it is: { A: Float32Array (m² drained, 0 on fixed cells), rcv: Int32Array (-1 none), ord } with the
   *  same routing the stream-power pass uses (opts.fixed: base-level cells; the grid's edge is always one). */
  function drainage(H, n, cell, opts) {
    opts = opts || {}; const count = n * n, FX = fixedMask(n, opts.fixed), land = [];
    for (let k = 0; k < count; k++) if (!FX[k]) land.push(k);
    const R = router(n, cell, FX, Int32Array.from(land)), taken = R.route(H);
    return { A: Float32Array.from(R.A, (v, k) => (FX[k] ? 0 : v)), rcv: R.rcv, ord: R.ord.slice(0, taken) };
  }
  return { erode, plan, drainage };
});
