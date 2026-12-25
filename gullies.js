/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not
 * distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * OZONE gullies: a slope-aligned erosion filter (2.14). The one file of OZONE under the MPL-2.0: it is derived from
 *   Rune Skovbo Johansen, "Advanced Terrain Erosion Filter", Copyright 2025 Rune Skovbo Johansen, MPL-2.0
 *     https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html   https://www.shadertoy.com/view/wXcfWn
 *   (earlier technique: Copyright 2023 Fewes, "Terrain Erosion Noise"; Copyright 2020 Clay John, "Eroded Terrain Noise"), and
 *   its port, Copyright (c) 2026 the bevy_erosion_filter authors, MPL-2.0, https://github.com/korbindeman/bevy_erosion_filter
 * Keep anything reused from those here, and the rest of OZONE out of here, so that the licence stays with this file.
 *
 * WHAT IT DOES. Each octave is a set of stripes laid across the slope (so that they run DOWN it), made from cells: every
 * cell has a wave with a phase of its own, and the waves near a point are averaged as arrows, which bends the stripes into
 * one another instead of cutting them off. What one octave adds to the slope turns the next, so small gullies branch
 * from the sides of larger ones. A height and a slope in, a height and a ridge map out; no neighbours are read, so any
 * point may be asked for alone, in any order, and always gives the same answer.
 *
 * WHAT IT DOES NOT. The gullies do not join into rivers. The connected valleys stay the work of erosion.js (islands, a
 * landed square, the Terrain Lab) and planet.js's erosionLayer (the globe), which run as they did.
 *
 * CHANGED from the original: written for points in space rather than in a plane (the cells are cubes, the wave runs along
 * a tangent), so that it lies on a sphere without a seam; a narrower kernel over 27 cells; each octave fades as the
 * detail asked for grows coarser than it can show; heights in metres; run once on the CPU when the ground is made. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OzoneGullies = factory();
})(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = (t) => { const v = 1 - clamp(t, 0, 1); return 1 - v * v; };
  const smoothStart = (t, s) => (t >= s ? t - 0.5 * s : 0.5 * t * t / s);
  /* cell: a cell's side, in wavelengths. weight: the share of the full depth the gullies take. detail: how far the smaller
   * octaves spread past the steepest ground. round: how round the ridges are (the creases stay sharp). onset: how soon a
   * slope is gullied (for the ground's own, for a gully's sides). branch: the slope the first octave's gullies are taken to
   * lie on, which sets the angle the branches leave at. norm: how evenly deep the stripes are. sharpen: the ridge map's onsets. */
  const DEFAULTS = Object.freeze({ cell: 0.85, weight: 0.5, detail: 1.5, round: 0.1, roundGrow: 2, onset: 1.25, onsetOct: 1.25, branch: 0.7, norm: 0.5, sharpen: 2.8, sharpenOct: 1.5, gain: 0.5 });
  const JIT = 0.35, REACH2 = 1.15 * 1.15; // a cell's point lies within JIT of its middle, and is felt to 1.15 cells: never past the 27 looked at
  const LOD = [3.5, 6.5]; // an octave is drawn in full where its wavelength is 6.5 samples or more, and is gone by 3.5

  /** How much of an octave of wavelength lam (m) ground sampled every res metres shows. */
  const shown = (lam, res) => sstep(LOD[0], LOD[1], lam / Math.max(res, 1e-6));

  /** The cosine of t turns (a series, so that it is quick and the same in every browser). */
  function cosT(t) { t -= Math.floor(t + 0.5); const a = 1 - 4 * (t < 0 ? -t : t), q = a * a; return a * (1.5707963 - q * (0.6459641 - q * (0.0796926 - q * 0.0046818))); }
  // One octave's stripes at p (in cells), the wave running along the unit tangent (sx, sy, sz): into W, [cosine, sine].
  // near: how close (squared) a cell's point can come along one axis, so that cells out of reach are passed over unasked.
  const W = [0, 0], near = (f, a) => { const d = Math.abs(f - a) - JIT; return d > 0 ? d * d : 0; };
  function stripes(px, py, pz, sx, sy, sz, turns, seed, norm) {
    const ix = Math.floor(px + 0.5), iy = Math.floor(py + 0.5), iz = Math.floor(pz + 0.5), fx = px - ix, fy = py - iy, fz = pz - iz; let c = 0, s = 0, ws = 0;
    for (let a = -1; a <= 1; a++) { const na = near(fx, a), hx = Math.imul(ix + a, 0x8da6b343) ^ seed;
      for (let b = -1; b <= 1; b++) { const nb = na + near(fy, b); if (nb >= REACH2) continue; const hy = hx ^ Math.imul(iy + b, 0xd8163841);
        for (let d = -1; d <= 1; d++) {
          if (nb + near(fz, d) >= REACH2) continue; let h = hy ^ Math.imul(iz + d, 0xcb1ab31f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
          const vx = fx - a - ((h & 1023) / 511.5 - 1) * JIT, vy = fy - b - ((h >>> 10 & 1023) / 511.5 - 1) * JIT, vz = fz - d - ((h >>> 20 & 1023) / 511.5 - 1) * JIT, q = vx * vx + vy * vy + vz * vz; if (q >= REACH2) continue;
          let w = 1 - q / REACH2; w *= w; const t = (vx * sx + vy * sy + vz * sz) * turns + 0.25; c += cosT(t) * w; s += cosT(t - 0.25) * w; ws += w;
        } } }
    if (ws < 1e-6) { W[0] = W[1] = 0; return; }
    c /= ws; s /= ws; const m = Math.max(1 - norm, Math.sqrt(c * c + s * s)); W[0] = c / m; W[1] = s / m;
  }

  /**
   * The filter at one point. p: the point (m). u: up there (unit). g: the ground's slope as a tangent vector (rise per
   * metre, uphill). o: { lam (the widest gullies' spacing, m), octaves, depth (their depth over their spacing), seed, res
   * (the detail asked for, m), and any of DEFAULTS }. Into out: [0] the height to add (m), [1] the ridge map, −1 in a
   * gully's bed to 1 on the rib between, 0 where the ground is not gullied (or too coarsely sampled to show it).
   */
  function filter(px, py, pz, ux, uy, uz, gx, gy, gz, o, out) {
    out[0] = 0; out[1] = 0; const sl = Math.hypot(gx, gy, gz), res = o.res || 0; if (sl < 0.02 || !(o.depth > 0) || shown(o.lam, res) <= 0) return out;
    const D = o.d || (o.d = { ...DEFAULTS, ...o });
    let lam = o.lam, amp = o.depth * lam, fade = 0, grow = 1, h = 0, sx = gx / sl * D.branch, sy = gy / sl * D.branch, sz = gz / sl * D.branch;
    // Gullies are cut, more than their ribs are raised: the whole is let down by a part of its depth, where there is any.
    const m0 = easeOut(smoothStart(sl * D.onset, D.round * 0.5 * D.onset)) * sstep(0.02, 0.08, sl); let mask = m0, rm = easeOut(sl * D.sharpen), rf = 0, seen = 0, drop = 0;
    for (let q = 0; q < o.octaves; q++) {
      const v = shown(lam, res); if (v <= 0) break;
      const l = Math.hypot(sx, sy, sz) || 1, nx = sx / l, ny = sy / l, nz = sz / l, cs = D.cell * lam;
      const tx = uy * nz - uz * ny, ty = uz * nx - ux * nz, tz = ux * ny - uy * nx; // across the slope
      stripes(px / cs, py / cs, pz / cs, tx, ty, tz, D.cell, (o.seed | 0) + Math.imul(q + 1, 0x9e3779b1) | 0, D.norm);
      const c = W[0], s = W[1], side = Math.abs(s), dir = s > 0 ? -1 : 1, b = dir * amp * D.weight * TAU / lam;
      sx += tx * b; sy += ty * b; sz += tz * b;
      const f = fade + (c * D.weight - fade) * mask; h += f * amp * v; drop += amp * v; fade = f;
      const rd = D.round * clamp(c + 0.5, 0, 1) * grow, nm = easeOut(rd > 0 ? smoothStart(side * D.onsetOct, rd * D.onsetOct) : side * D.onsetOct);
      mask = (1 - Math.pow(1 - clamp(mask, 0, 1), D.detail)) * nm;
      if (q === 0) seen = v; rf += (c - rf) * rm * v; rm *= easeOut(side * D.sharpenOct);
      amp *= D.gain; lam *= 0.5; grow *= D.roundGrow;
    }
    out[0] = h - 0.25 * drop * m0; out[1] = clamp(rf * m0 * seen, -1, 1); return out;
  }

  /** How many octaves from a widest spacing lam down to about `min` metres (one at least). */
  const octavesFor = (lam, min) => Math.max(1, Math.round(Math.log2(lam / min)) + 1);

  /**
   * The ridge map of a grid of heights (w × h, cells cx × cz metres; x across, z down), for ground whose shape is not to
   * be changed (surveyed ground, an island's square): which way its slopes run, so that they may be shaded down them. Only
   * where it is steep (from about 9 degrees, in full at 24): gentle ground that was measured is not given gullies it has not.
   * → { m: Float32Array of the map (−1 bed .. 1 rib) every `step` metres, w, h, at(x, z) } with x, z from the grid's middle.
   */
  function shade(v, w, h, cx, cz, o) {
    const lam = o.lam || 38, step = o.step || 3, X = (w - 1) * cx, Z = (h - 1) * cz, mw = Math.max(2, Math.min(700, Math.round(X / step) + 1)), mh = Math.max(2, Math.min(700, Math.round(Z / step) + 1)), sx = X / (mw - 1), sz = Z / (mh - 1);
    // The broad fall of the land: the mean height of blocks half a gully across, and the slope over them.
    const B = lam * 0.5, bw = Math.max(2, Math.round(X / B) + 1), bh = Math.max(2, Math.round(Z / B) + 1), S = new Float64Array(bw * bh), C = new Float64Array(bw * bh);
    for (let j = 0; j < h; j++) { const b = Math.round(j / (h - 1) * (bh - 1)); for (let i = 0; i < w; i++) { const k = b * bw + Math.round(i / (w - 1) * (bw - 1)), e = v[j * w + i]; if (e === e) { S[k] += e; C[k]++; } } }
    for (let k = 0; k < S.length; k++) S[k] = C[k] ? S[k] / C[k] : 0;
    const gx = new Float32Array(bw * bh), gz = new Float32Array(bw * bh), bx = X / (bw - 1), bz = Z / (bh - 1);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const a = Math.max(0, i - 1), b = Math.min(bw - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(bh - 1, j + 1); gx[j * bw + i] = (S[j * bw + b] - S[j * bw + a]) / ((b - a) * bx); gz[j * bw + i] = (S[d * bw + i] - S[c * bw + i]) / ((d - c) * bz); }
    const m = new Float32Array(mw * mh), out = [0, 0], P = { lam, octaves: octavesFor(lam, 13), depth: 0.1, seed: o.seed | 0, res: Math.max(sx, sz) };
    const lerp = (A, i, j, a, b) => { const k = j * bw + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + bw] * (1 - a) + A[k + bw + 1] * a) * b; };
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const x = i * sx, z = j * sz, fx = Math.min(x / bx, bw - 1.001), fz = Math.min(z / bz, bh - 1.001), a = fx | 0, b = fz | 0;
      const u = lerp(gx, a, b, fx - a, fz - b), t = lerp(gz, a, b, fx - a, fz - b), s = sstep(0.012, 0.09, 1 - 1 / Math.sqrt(1 + u * u + t * t)); if (s <= 0) continue;
      filter(x - X / 2, 0, z - Z / 2, 0, 1, 0, u, 0, t, P, out); m[j * mw + i] = out[1] * s; }
    const at = (x, z) => { const fx = clamp((x + X / 2) / sx, 0, mw - 1.001), fz = clamp((z + Z / 2) / sz, 0, mh - 1.001), a = fx | 0, b = fz | 0, p = fx - a, q = fz - b, k = b * mw + a; return (m[k] * (1 - p) + m[k + 1] * p) * (1 - q) + (m[k + mw] * (1 - p) + m[k + mw + 1] * p) * q; };
    return { m, w: mw, h: mh, at };
  }
  return { DEFAULTS, filter, shade, shown, octavesFor };
});
