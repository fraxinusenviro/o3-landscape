/* OZONE — PATTERNED BOGS AND FENS (2.15): the ridges and pools of open peatland.
 *
 * Seen from the air, wet open peat is not one green flat. On level ground it is a maze of low ridges (hummocks, a hand to a
 * knee high) and wet hollows; on a very slight fall the ridges draw out into STRINGS across the slope, with long pools held
 * behind them (the ribbed fens of the north); on a little more they turn and run with the water. Past about four in a
 * hundred there are none. What sets which is the slope, as Cheng, Turk and co-workers found with a model of the peat's growth
 * ("Simulation of patterned wetlands", 2011: https://faculty.cc.gatech.edu/~turk/my_papers/wetland_patterns.pdf). Their model
 * grows a map step by step. This file does not: it takes from the paper which pattern goes with which slope, and
 * draws it from waves, so that a point can be asked for alone, in any order, and the globe, an island and the Studio agree.
 *
 * Each cell of a lattice carries a wave with a phase of its own; the waves near a point are summed. On level ground each
 * cell's wave runs its own way, and the sum is a maze; on a fall they all run down it, and the sum is strings across it.
 *
 *   OzoneBogs.at(x, y, z,  ux, uy, uz,  gx, gy, gz,  o, out)
 *       the pattern at a point (m); u: up there (unit); g: the broad slope (a tangent vector, rise per metre, uphill);
 *       o: { seed, res: the spacing of what is being made (m), lam }. Into out: [0] the height to add (m), [1] the map, −1
 *       the middle of a pool to 1 the top of a ridge, 0 where there is no pattern.
 *   OzoneBogs.field(values, w, h, cx, cz, o)   the map over a grid of heights, for its shading only (surveyed ground)
 *   OzoneBogs.flat(slope)                      how much of the pattern a broad slope allows, 1 .. 0 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OzoneBogs = factory();
})(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* lam: ridge to ridge (m). cell: a lattice cell, in lam. rise, dig: a ridge's height and a pool's depth (m) at full strength.
   * STRING, ALONG: the slopes over which the ridges line up across the fall, and then turn to run with it. END: over which they end. */
  const DEFAULT = 60, LAM = 13, CELL = 1.15, RISE = 0.2, DIG = 0.24, STRING = [0.003, 0.011], ALONG = [0.02, 0.026], END = [0.03, 0.042], JIT = 0.4;
  const flat = (sl) => 1 - sstep(END[0], END[1], sl);
  /** How much of a pattern lam metres across a mesh sampled every res metres shows. */
  const shown = (res, lam) => sstep(2.6, 5, (lam || LAM) / Math.max(res, 1e-6));
  const rnd = (a, b, c, s) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1440662683) ^ s; h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2654435761 | 0); return (h ^ (h >>> 15)) >>> 0; };
  function at(x, y, z, ux, uy, uz, gx, gy, gz, o, out) {
    out[0] = out[1] = 0; const lam = o.lam || LAM, sl = Math.hypot(gx, gy, gz), k = flat(sl) * shown(o.res || 0.5, lam); if (k <= 0) return out;
    // Two directions on the ground: e down (or up) the fall where there is one, and f across it.
    let ex = gx, ey = gy, ez = gz; if (sl < 1e-7) { ex = 0; ey = 0; ez = 0; if (Math.abs(ux) < 0.8) ex = 1; else ez = 1; }
    let q = ex * ux + ey * uy + ez * uz; ex -= q * ux; ey -= q * uy; ez -= q * uz; q = Math.hypot(ex, ey, ez) || 1; ex /= q; ey /= q; ez /= q;
    // A frame that does not turn with the slope, for the cells whose waves run their own way.
    let ax = 0, ay = 0, az = 0; if (Math.abs(ux) < 0.7) ax = 1; else az = 1; q = ax * ux + az * uz; ax -= q * ux; ay -= q * uy; az -= q * uz; q = Math.hypot(ax, ay, az); ax /= q; ay /= q; az /= q;
    const bx = uy * az - uz * ay, by = uz * ax - ux * az, bz = ux * ay - uy * ax, fx = uy * ez - uz * ey, fy = uz * ex - ux * ez, fz = ux * ey - uy * ex;
    const order = sstep(STRING[0], STRING[1], sl), turn = sstep(ALONG[0], ALONG[1], sl), cs = lam * CELL, X = x / cs, Y = y / cs, Z = z / cs, ix = Math.floor(X + 0.5), iy = Math.floor(Y + 0.5), iz = Math.floor(Z + 0.5), R2 = 1.1 * 1.1, seed = o.seed | 0;
    let s = 0, ws = 0;
    for (let a = ix - 1; a <= ix + 1; a++) for (let b = iy - 1; b <= iy + 1; b++) for (let c = iz - 1; c <= iz + 1; c++) {
      const h = rnd(a, b, c, seed), vx = X - a - ((h & 255) / 127.5 - 1) * JIT, vy = Y - b - ((h >>> 8 & 255) / 127.5 - 1) * JIT, vz = Z - c - ((h >>> 16 & 255) / 127.5 - 1) * JIT, d = vx * vx + vy * vy + vz * vz; if (d >= R2) continue;
      const w = (1 - d / R2) * (1 - d / R2), r = (h >>> 24) / 256, h2 = rnd(c, a, b, seed + 77), r2 = (h2 & 1023) / 1024, ph = (h2 >>> 10 & 1023) / 1024 * TAU;
      // Its own way on the level; down the fall, give or take some, as the slope grows; and across it past ALONG, cell by cell.
      const own = r * TAU, off = (r2 - 0.5) * 0.7, along = turn > (h2 >>> 20 & 255) / 256 ? 1 : 0, co = Math.cos(off), si = Math.sin(off);
      let dx = along ? fx * co + ex * si : ex * co + fx * si, dy = along ? fy * co + ey * si : ey * co + fy * si, dz = along ? fz * co + ez * si : ez * co + fz * si;
      let v = 0; const sc = cs * TAU / lam;
      if (order < 1) { const cw = Math.cos(own), sw = Math.sin(own); v += (1 - order) * Math.cos((vx * (ax * cw + bx * sw) + vy * (ay * cw + by * sw) + vz * (az * cw + bz * sw)) * sc + ph); }
      // On a fall every wave runs the same way, a little apart: strings that bend, fork and end.
      if (order > 0) v += order * Math.cos((vx * dx + vy * dy + vz * dz) * sc * (0.9 + 0.2 * r) + ph);
      s += v * w; ws += w * w;
    }
    if (ws < 1e-6) return out;
    const m = Math.tanh(s / Math.sqrt(ws + 0.02) * 1.9 - 0.08); out[1] = m * k; out[0] = (m > 0 ? m * RISE : m * DIG) * k; return out;
  }
  /** The map every `step` metres over a grid of heights (w × h, cells cx × cz m; x across, z down) that is not to be changed:
   *  → { at(x, z) } from the grid's middle. The slope is the broad one (over some 24 m), not the hummocks' own. */
  function field(v, w, h, cx, cz, o) {
    o = o || {}; const X = (w - 1) * cx, Z = (h - 1) * cz, step = o.step || 2.5, mw = Math.max(2, Math.min(700, Math.round(X / step) + 1)), mh = Math.max(2, Math.min(700, Math.round(Z / step) + 1)), B = 24, bw = Math.max(3, Math.round(X / B) + 1), bh = Math.max(3, Math.round(Z / B) + 1), S = new Float64Array(bw * bh), C = new Float64Array(bw * bh);
    for (let j = 0; j < h; j++) { const b = Math.round(j / (h - 1) * (bh - 1)); for (let i = 0; i < w; i++) { const k = b * bw + Math.round(i / (w - 1) * (bw - 1)), e = v[j * w + i]; if (e === e) { S[k] += e; C[k]++; } } }
    for (let k = 0; k < S.length; k++) S[k] = C[k] ? S[k] / C[k] : 0;
    const g = (i, j, a, b) => S[clamp(j + b, 0, bh - 1) * bw + clamp(i + a, 0, bw - 1)], bx = X / (bw - 1), bz = Z / (bh - 1), gx = new Float32Array(bw * bh), gz = new Float32Array(bw * bh), m = new Float32Array(mw * mh), out = [0, 0], P = { seed: o.seed | 0, res: Math.max(X / (mw - 1), Z / (mh - 1)) };
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { gx[j * bw + i] = (g(i, j, 1, 0) - g(i, j, -1, 0)) / (2 * bx); gz[j * bw + i] = (g(i, j, 0, 1) - g(i, j, 0, -1)) / (2 * bz); }
    const lerp = (A, W, H, fx, fz) => { fx = clamp(fx, 0, W - 1.001); fz = clamp(fz, 0, H - 1.001); const a = fx | 0, b = fz | 0, p = fx - a, q = fz - b, k = b * W + a; return (A[k] * (1 - p) + A[k + 1] * p) * (1 - q) + (A[k + W] * (1 - p) + A[k + W + 1] * p) * q; };
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const x = i / (mw - 1) * X, z = j / (mh - 1) * Z; if (o.where && !o.where(x - X / 2, z - Z / 2)) continue; const u = lerp(gx, bw, bh, x / bx, z / bz), t = lerp(gz, bw, bh, x / bx, z / bz); m[j * mw + i] = at(x - X / 2, 0, z - Z / 2, 0, 1, 0, u, 0, t, P, out)[1]; }
    return { m, w: mw, h: mh, at: (x, z) => lerp(m, mw, mh, (x + X / 2) / X * (mw - 1), (z + Z / 2) / Z * (mh - 1)) };
  }
  return { DEFAULT, LAM, RISE, DIG, flat, shown, at, field };
});
