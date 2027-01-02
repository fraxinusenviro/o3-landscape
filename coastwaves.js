/* OZONE Coastal Systems: the wave climate brought in to the shore over the bed (coastwaves.js).
 *
 * The waves that SHAPE a coast, not the ones that are watched: one train a direction, marched from the offshore edge to the
 * land row by row over the real bed. Each carries its energy flux, its direction and its phase, and
 *   shoals       its height follows the group speed for the depth it is over,
 *   refracts     it turns toward shallow water, so crests come round to lie along the contours,
 *   spreads      a little energy leaks sideways into shelter (diffraction, and the spread of a real sea),
 *   breaks       past 0.78 of the depth it loses energy until it is down to 0.4 of it (Dally, Dean and Dalrymple 1985), so
 *                a bar breaks it, the trough behind lets it form again, and the shore breaks what is left,
 *   stops        at the land, which takes what arrives.
 * From that come exposure, wave power at the shore, and the phase the lab draws its crests by. A procedural model: the
 * shape of the answer is right, and none of the numbers is a design wave. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit')); else root.OzoneCoastWaves = factory(root.OzoneCoastKit); })(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const { clamp } = K, G9 = 9.81, GAMMA = 0.78, STABLE = 0.4;
  /** Wavenumber k (1/m) at depth h for angular frequency w (Newton's method from Eckart's first guess). */
  function wavenumber(w, h) { const a = w * w * h / G9; let kh = a / Math.sqrt(Math.tanh(Math.max(a, 1e-6))); for (let i = 0; i < 4; i++) { const t = Math.tanh(kh), f = kh * t - a; kh -= f / (t + kh * (1 - t * t)); } return kh / h; }
  /** Speed, group speed and wavenumber by depth, every 5 cm to 60 m. */
  function table(period) {
    const w = 2 * Math.PI / period, m = 1201, c = new Float32Array(m), cg = new Float32Array(m), k = new Float32Array(m);
    for (let i = 0; i < m; i++) { const h = Math.max(.05, i * .05), q = wavenumber(w, h), kh = q * h; k[i] = q; c[i] = w / q; cg[i] = c[i] / 2 * (1 + 2 * kh / Math.sinh(Math.min(40, 2 * kh))); }
    return { w, c, cg, k, at: (h) => (h <= 0 ? 0 : h >= 60 ? 1200 : (h * 20) | 0) };
  }
  /** The way a wave from compass bearing `from` travels, as an angle from due north, clockwise (−π..π). */
  const heading = (from) => { let a = (from + 180) % 360; if (a > 180) a -= 360; return a * Math.PI / 180; };
  /**
   * One train brought in. H: the bed (m), level: the sea's. o: { height (m, offshore), period (s), from (bearing it comes
   * from), lee (level at each node, in place of `level`, where water stands cut off: none gets in) }.
   * → { hs: height, th: heading, phase: radians since the edge, loss: energy lost to breaking (W/m²), shore: power arriving at land (W/m) }
   */
  function march(H, n, cell, level, o) {
    const N = n * n, T = table(o.period), th0 = clamp(heading(o.from), -1.35, 1.35), E = 1025 * G9 / 8, deep = o.height * o.height * E * T.cg[T.at(40)];
    const hs = new Float32Array(N), th = new Float32Array(N), phase = new Float32Array(N), loss = new Float32Array(N), shore = new Float32Array(N), br = new Uint8Array(N);
    let F = new Float64Array(n), F2 = new Float64Array(n), A = new Float64Array(n), A2 = new Float64Array(n), P = new Float64Array(n), P2 = new Float64Array(n), sub = new Float64Array(n);
    const k0 = T.k[T.at(25)], half = (n - 1) * cell / 2;
    for (let i = 0; i < n; i++) { F[i] = deep; A[i] = th0; P[i] = k0 * Math.sin(th0) * (i * cell - half); const k = (n - 1) * n + i, d = T.at(level - H[k]); hs[k] = Math.sqrt(deep / E / T.cg[d]); th[k] = th0; phase[k] = P[i]; }
    for (let j = n - 2; j >= 0; j--) {
      const row = j * n;
      for (let i = 0; i < n; i++) {
        const k = row + i, a = A[i], ta = Math.tan(a), at = i - ta, q = clamp(Math.floor(at), 0, n - 2), u = clamp(at - q, 0, 1), ds = cell / Math.max(.2, Math.cos(a));
        let f = at < 0 || at > n - 1 ? deep * 1 : F[q] * (1 - u) + F[q + 1] * u, b = A[q] * (1 - u) + A[q + 1] * u, p = P[q] * (1 - u) + P[q + 1] * u + (at < 0 ? k0 * Math.sin(a) * cell * at : at > n - 1 ? k0 * Math.sin(a) * cell * (at - n + 1) : 0);
        if (at < 0 || at > n - 1) f = Math.min(deep, F[clamp(i, 0, n - 1)] * 1.02 + deep * .01); // beyond the side of the map the coast goes on much as here
        const h = level - H[k];
        // Refraction over the bed as it is a cell or two round about.
        const w1 = Math.max(.3, level - H[row + Math.max(0, i - 2)]), w2 = Math.max(.3, level - H[row + Math.min(n - 1, i + 2)]), w3 = Math.max(.3, level - H[Math.min(n - 1, j + 1) * n + i]), w4 = Math.max(.3, level - H[Math.max(0, j - 1) * n + i]);
        const c1 = T.c[T.at(w1)], c2 = T.c[T.at(w2)], c3 = T.c[T.at(w3)], c4 = T.c[T.at(w4)], c = (c1 + c2 + c3 + c4) / 4, cx = (c2 - c1) / (4 * cell), cz = (c4 - c3) / (2 * cell); // cz: how speed changes going north
        b += clamp(-(cx * Math.cos(b) - cz * Math.sin(b)) / c * ds, -.16, .16); b = clamp(b, -1.35, 1.35);
        // Crests that come together gather energy, ones that part lose it.
        const spread = (A[Math.min(n - 1, q + 1)] - A[q]); f *= clamp(1 - spread * .5, .9, 1.1);
        const ti = T.at(Math.max(.1, h)); p += T.k[T.at(Math.max(.6, h))] * ds;
        if (h <= .08) { shore[k] = f * Math.cos(b); f = 0; } else {
          const top = E * T.cg[ti], now = Math.sqrt(f / top); let bk = br[k + n];
          if (now > GAMMA * h) bk = 1; else if (now < STABLE * h) bk = 0;
          if (bk) { const st = (STABLE * h) ** 2 * top, cap = (GAMMA * h * 1.02) ** 2 * top; let g = f - Math.min(1, .17 * ds / h) * Math.max(0, f - st); if (g > cap) g = cap; loss[k] = (f - g) / ds; f = g; }
          f *= 1 - Math.min(.5, .0012 * ds / Math.max(.3, h)); br[k] = bk; hs[k] = Math.sqrt(Math.max(0, f) / top);
        }
        F2[i] = f; A2[i] = b; P2[i] = p; th[k] = b; phase[k] = p;
      }
      // The sideways leak: of energy, and with less of it, of direction; the phase stays its own.
      for (let i = 0; i < n; i++) { const l = Math.max(0, i - 1), r = Math.min(n - 1, i + 1); F[i] = F2[i] + .22 * (F2[l] - 2 * F2[i] + F2[r]); const wl = F2[l] + 1, wc = F2[i] * 2 + 1, wr = F2[r] + 1; A[i] = (A2[l] * wl + A2[i] * wc + A2[r] * wr) / (wl + wc + wr); sub[i] = (P2[l] + P2[i] * 6 + P2[r]) / 8; }
      for (let i = 0; i < n; i++) P[i] = sub[i];
    }
    return { hs, th, phase, loss, shore, period: o.period, omega: T.w, height: o.height, from: o.from };
  }
  /** The year's waves: trains round the prevailing bearing, each with its share of the time. */
  function climate(o) { const s = o.spread; return [[-1.5, .14], [-.5, .36], [.5, .34], [1.5, .16]].map(([a, w], i) => ({ from: o.from + a * s, height: o.height * [1.1, 1, .95, 1.05][i], period: o.period, share: w })); }
  /** The climate brought in: { hs (root mean square height), power (mean loss and arrival, W/m²), th (mean heading by energy) } */
  function field(H, n, cell, level, trains) {
    const N = n * n, e = new Float32Array(N), power = new Float32Array(N), sx = new Float32Array(N), sy = new Float32Array(N);
    for (const t of trains) { const m = march(H, n, cell, level, t), w = t.share; for (let k = 0; k < N; k++) { const q = m.hs[k] * m.hs[k] * w; e[k] += q; power[k] += (m.loss[k] + m.shore[k] / cell) * w; const g = q + w * m.shore[k] * 1e-4; sx[k] += Math.sin(m.th[k]) * g; sy[k] += Math.cos(m.th[k]) * g; } }
    const hs = new Float32Array(N), th = new Float32Array(N); for (let k = 0; k < N; k++) { hs[k] = Math.sqrt(e[k]); th[k] = Math.atan2(sx[k], sy[k]); } return { hs, th, power };
  }
  /** Open water from a place, by bearing (m): 16 rays over the map; one that leaves it over water goes on `beyond` m, except landward. */
  function fetchAt(H, n, cell, level, x, z, beyond) {
    const half = (n - 1) * cell / 2, out = new Float32Array(16);
    for (let q = 0; q < 16; q++) { const a = q * Math.PI / 8, dx = Math.sin(a), dz = -Math.cos(a); let d = cell * 2, r = 0; for (;; d += cell * 1.2) { const i = Math.round((x + dx * d + half) / cell), j = Math.round((z + dz * d + half) / cell); if (i < 0 || j < 0 || i >= n || j >= n) { r = j < 0 ? d : dz > -.2 ? beyond : d; break; } if (H[j * n + i] > level) { r = d; break; } } out[q] = r; }
    return out;
  }
  return { GAMMA, wavenumber, table, heading, march, climate, field, fetchAt };
});
