/* OZONE Wind Farm Simulator — the WIND: the climate, the turbines, how the ground speeds or slows the flow, the wakes
 * turbines cast on each other, and the energy a layout yields (WindModel).
 *
 *   climate     a wind rose of sectors (the direction the wind blows FROM, degrees clockwise from north), each with its
 *               frequency and a Weibull distribution (scale A, shape k) at hub height over level ground.
 *   speed-up    per sector, how much faster or slower the wind is at each place than over level ground: the ground's
 *               height above the ground upwind of it (crests speed the flow, lee slopes and hollows slow it), less a
 *               little over forest. A screening model, to rank places; not a flow model (see WHAT THIS IS NOT).
 *   turbines    generic machines by class, with a power curve and a thrust curve made from rating and rotor diameter.
 *   wakes       N.O. Jensen's (PARK) model: a wake widens linearly behind a rotor (wake decay constant k), the deficit
 *               1 − √(1 − Ct) thinned by the widening, weighted by how much of the downwind rotor it covers, and several
 *               wakes combined as the root of the sum of squares.
 *   energy      for every direction and wind speed, each turbine's power in the wakes of those upwind of it, weighted by
 *               how often that wind blows: gross and net annual energy, wake loss, capacity factor.
 *
 * WHAT THIS IS NOT. The speed-up is a terrain-exposure index calibrated to the order of the linear theory (a rise of
 * about 2 H/L over a ridge), not WAsP, not CFD and not a measured wind climate; the power curves are generic, not a
 * manufacturer's. Energy figures are indicative: good for comparing layouts on one site, not for financing one.
 * Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('./site.js') : root.WindSite);
  if (node) module.exports = m; else root.WindModel = m;
})(typeof self !== 'undefined' ? self : this, function (Site) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180, RHO0 = 1.225, HOURS = 8766;
  function gamma(x) { if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x)); x -= 1; const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    let a = c[0]; const t = x + g + 0.5; for (let i = 1; i < g + 2; i++) a += c[i] / (x + i); return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a; }

  /* ------------------------------------------------------------------------------------------------ turbines */
  /** Generic onshore machines. lw: sound power level, dB(A), at rated power. Blade length is taken as 0.49 × the rotor. */
  const TURBINES = [
    { id: 'g34-130', name: 'Generic 3.4 MW · 130 m rotor', mw: 3.4, d: 130, hub: 100, lw: 105.0, iec: 'IIA' },
    { id: 'g42-150', name: 'Generic 4.2 MW · 150 m rotor', mw: 4.2, d: 150, hub: 105, lw: 104.9, iec: 'IIIA' },
    { id: 'g50-145', name: 'Generic 5.0 MW · 145 m rotor', mw: 5.0, d: 145, hub: 110, lw: 106.0, iec: 'IIA' },
    { id: 'g62-162', name: 'Generic 6.2 MW · 162 m rotor', mw: 6.2, d: 162, hub: 119, lw: 106.8, iec: 'IIA/S' },
    { id: 'g70-170', name: 'Generic 7.0 MW · 170 m rotor', mw: 7.0, d: 170, hub: 125, lw: 107.5, iec: 'S' },
  ].map((t) => { const area = Math.PI * t.d * t.d / 4; return { ...t, area, blade: +(t.d * 0.49).toFixed(1), tip: t.hub + t.d / 2, cutIn: 3, cutOut: 25, rated: Math.cbrt(t.mw * 1e6 / (0.5 * RHO0 * area * 0.44)) }; });
  const turbine = (id) => TURBINES.find((t) => t.id === id) || TURBINES[2];
  /** Power, MW, at a hub-height wind speed (standard air). */
  function power(t, v) { if (v < t.cutIn || v > t.cutOut) return 0; if (v >= t.rated) return t.mw; const a = t.cutIn ** 3; return t.mw * (v ** 3 - a) / (t.rated ** 3 - a); }
  /** Thrust coefficient: high and flat below rated, falling as the blades pitch above it. */
  function thrust(t, v) { if (v < t.cutIn || v > t.cutOut) return 0; return v <= t.rated ? 0.8 : Math.max(0.05, 0.8 * Math.pow(t.rated / v, 2.6)); }
  /** Air density at a height above sea level (standard atmosphere, 15 °C at sea level). */
  const density = (elev) => RHO0 * Math.pow(1 - 2.25577e-5 * Math.max(0, elev), 4.2559);

  /* ------------------------------------------------------------------------------------------------ the climate */
  /**
   * A wind rose from a few numbers. o: { prevailing (deg, from), mean (m/s at hub height), k (Weibull shape), spread
   * (0 tight … 1 every direction alike), secondary (0…1, the share of a second lobe opposite the first), sectors }.
   * → { dirs, f, A, k, mean, prevailing }.
   */
  function rose(o) {
    o = o || {}; const n = o.sectors || 12, prev = ((+o.prevailing || 0) % 360 + 360) % 360, k = clamp(+o.k || 2.1, 1.2, 4), mean = clamp(+o.mean || 7.5, 3, 15), spread = clamp(o.spread == null ? 0.45 : +o.spread, 0, 1), sec = clamp(o.secondary == null ? 0.25 : +o.secondary, 0, 1);
    const kap = 6 * (1 - spread) + 0.3, vm = (d, kk) => Math.exp(kk * (Math.cos(d * RAD) - 1)), dirs = [], f = [], A = [];
    for (let i = 0; i < n; i++) { const d = i * 360 / n; dirs.push(d); f.push((1 - sec) * vm(d - prev, kap) + sec * vm(d - prev - 180, kap * 0.7) + 0.06 + 0.25 * spread); }
    const sum = f.reduce((a, b) => a + b, 0), fmax = Math.max(...f) / sum; for (let i = 0; i < n; i++) { f[i] /= sum; A.push(0.82 + 0.36 * f[i] / fmax); }
    const g = gamma(1 + 1 / k), m0 = f.reduce((a, fi, i) => a + fi * A[i] * g, 0); for (let i = 0; i < n; i++) A[i] *= mean / m0;
    return { dirs, f, A, k, mean, prevailing: prev, spread, secondary: sec };
  }
  /** A unit vector the wind travels along, in the site's (x east, z south), for wind FROM `deg`. */
  const along = (deg) => [-Math.sin(deg * RAD), Math.cos(deg * RAD)];
  const weibullCdf = (v, A, k) => 1 - Math.exp(-Math.pow(Math.max(0, v) / A, k));

  /* ------------------------------------------------------------------------------------------------ the ground's effect */
  /**
   * Speed-up for every sector on a coarse grid. o: { res (nodes a side), gain, forest }.
   * → { res, S: [Float32Array per sector], at(sector, x, z) }.
   */
  function speedups(dem, R, o) {
    o = o || {}; const res = o.res || 96, gain = o.gain == null ? 2.2 : o.gain, forest = o.forest == null ? 0.05 : o.forest, step = dem.size / (res - 1), FETCH = [200, 400, 700, 1100, 1600, 2300], W = [1, 1, 1, 0.9, 0.7, 0.5], wsum = W.reduce((a, b) => a + b, 0);
    const S = R.dirs.map((deg) => { const a = along(deg), G = new Float32Array(res * res);
      for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const x = i * step - dem.half, z = j * step - dem.half, h = Site.height(dem, x, z); let up = 0;
        for (let q = 0; q < FETCH.length; q++) up += W[q] * Site.height(dem, x - a[0] * FETCH[q], z - a[1] * FETCH[q]);
        G[i + res * j] = (1 + clamp(gain * (h - up / wsum) / 1000, -0.28, 0.35)) * (1 - forest * clamp(Site.sample(dem, dem.canopy, x, z) / 20, 0, 1)); }
      return G; });
    const grid = { n: res, size: dem.size, half: dem.half, cell: step };
    return { res, S, grid, at: (s, x, z) => Site.sample(grid, S[s], x, z) };
  }
  /** Capacity factor against the Weibull scale, tabulated for one machine and shape: cf(A). */
  function cfTable(t, k) { const T = new Float32Array(260); for (let q = 0; q < 260; q++) { const A = 0.1 * q; let e = 0; if (A > 0.5) for (let v = t.cutIn; v < t.cutOut; v += 0.5) e += (weibullCdf(v + 0.5, A, k) - weibullCdf(v, A, k)) * power(t, v + 0.25); T[q] = e / t.mw; }
    return (A) => { const q = clamp(A * 10, 0, 258.999), i = Math.floor(q); return T[i] + (T[i + 1] - T[i]) * (q - i); }; }
  /**
   * The resource across the site for one machine: its gross capacity factor (no wakes, no losses) and the mean wind speed
   * at every node of the speed-up grid. → { res, cf, speed, max, min }.
   */
  function resource(dem, R, sp, t) {
    const res = sp.res, cf = new Float32Array(res * res), speed = new Float32Array(res * res), tab = cfTable(t, R.k), g = gamma(1 + 1 / R.k), step = dem.size / (res - 1); let max = 0, min = 1;
    for (let k = 0; k < res * res; k++) { const rf = Math.cbrt(density(Site.height(dem, (k % res) * step - dem.half, Math.floor(k / res) * step - dem.half)) / RHO0); let c = 0, m = 0;
      for (let s = 0; s < R.f.length; s++) { const A = R.A[s] * sp.S[s][k]; c += R.f[s] * tab(A * rf); m += R.f[s] * A * g; }
      cf[k] = c; speed[k] = m; if (c > max) max = c; if (c < min) min = c; }
    return { res, cf, speed, max, min, grid: sp.grid };
  }

  /* ------------------------------------------------------------------------------------------------ wakes and energy */
  /** The share of a rotor (radius r) covered by a wake of radius R whose centre is c from the rotor's. */
  function overlap(r, R, c) { if (c >= r + R) return 0; if (c <= Math.abs(R - r)) return R >= r ? 1 : (R * R) / (r * r);
    const a = Math.acos(clamp((c * c + r * r - R * R) / (2 * c * r), -1, 1)), b = Math.acos(clamp((c * c + R * R - r * r) / (2 * c * R), -1, 1));
    return (r * r * a + R * R * b - 0.5 * Math.sqrt(Math.max(0, (-c + r + R) * (c + r - R) * (c - r + R) * (c + r + R)))) / (Math.PI * r * r); }
  /**
   * Annual energy of a layout. P: [{ x, z }]. o: { wake (default true), k (wake decay, 0.075 open land; 0.09 is used over
   * forest), sub (directions a sector, default 5), du (speed step, m/s), losses (other losses as a fraction, default
   * 0.08: availability, electrical, curtailment, blade degradation) }.
   * → { grossMWh, wakedMWh, netMWh, wakeLossPct, cfNet, capacityMW, per: [{ gross, net, wakeLossPct, speed, elev }] }
   */
  function energy(dem, P, t, R, sp, o) {
    o = o || {}; const N = P.length, kw = o.k || 0.075, sub = o.sub || 5, du = o.du || 1, wake = o.wake !== false, losses = o.losses == null ? 0.08 : o.losses, r = t.d / 2, nS = R.dirs.length, width = 360 / nS;
    const gross = new Float64Array(N), net = new Float64Array(N), elev = P.map((p) => Site.height(dem, p.x, p.z)), rf = elev.map((e) => Math.cbrt(density(e) / RHO0));
    const order = new Int32Array(N), ax = new Float64Array(N), geo = [], ct = new Float64Array(N);
    for (let s = 0; s < nS; s++) {
      const sf = P.map((p) => sp.at(s, p.x, p.z)), A = R.A[s];
      for (let q = 0; q < sub; q++) {
        const deg = R.dirs[s] + (sub > 1 ? ((q + 0.5) / sub - 0.5) * width : 0), a = along(deg), wgt = R.f[s] / sub;
        for (let i = 0; i < N; i++) { ax[i] = P[i].x * a[0] + P[i].z * a[1]; order[i] = i; }
        const ord = Array.from(order).sort((i, j) => ax[i] - ax[j]); geo.length = 0;
        if (wake) for (let b = 1; b < N; b++) { const j = ord[b], list = []; for (let c = 0; c < b; c++) { const i = ord[c], dx = ax[j] - ax[i]; if (dx < r) continue; const cross = Math.abs((P[j].x - P[i].x) * -a[1] + (P[j].z - P[i].z) * a[0]), Rw = r + kw * dx, ov = overlap(r, Rw, cross); if (ov > 0) list.push(i, ov / ((1 + kw * dx / r) ** 2)); } geo[j] = list; }
        for (let v = du / 2; v < 32; v += du) {
          const p = (weibullCdf(v + du / 2, A, R.k) - weibullCdf(v - du / 2, A, R.k)) * wgt; if (p < 1e-9) continue;
          for (let b = 0; b < N; b++) { const j = ord[b], free = v * sf[j] * rf[j]; gross[j] += p * power(t, free); let w = free;
            if (wake && geo[j] && geo[j].length) { let s2 = 0; const L = geo[j]; for (let c = 0; c < L.length; c += 2) { const d = (1 - Math.sqrt(1 - ct[L[c]])) * L[c + 1]; s2 += d * d; } w = free * (1 - Math.sqrt(s2)); }
            ct[j] = thrust(t, w); net[j] += p * power(t, w); }
        }
      }
    }
    const g = gamma(1 + 1 / R.k), per = []; let G = 0, Wk = 0;
    for (let i = 0; i < N; i++) { const gm = gross[i] * HOURS, nm = net[i] * HOURS; G += gm; Wk += nm; let m = 0; for (let s = 0; s < nS; s++) m += R.f[s] * R.A[s] * sp.at(s, P[i].x, P[i].z) * g;
      per.push({ gross: gm, net: nm * (1 - losses), wakeLossPct: gm > 0 ? (1 - nm / gm) * 100 : 0, speed: m, elev: elev[i] }); }
    const cap = N * t.mw;
    return { grossMWh: G, wakedMWh: Wk, netMWh: Wk * (1 - losses), wakeLossPct: G > 0 ? (1 - Wk / G) * 100 : 0, lossesPct: losses * 100, cfNet: cap > 0 ? Wk * (1 - losses) / (cap * HOURS) : 0, cfGross: cap > 0 ? G / (cap * HOURS) : 0, capacityMW: cap, per };
  }

  /** The wind left behind the rotors for one direction and speed, over the site: 1 free, less in a wake. → { res, V, grid } */
  function wakeField(dem, P, t, deg, v, res, kw) {
    res = res || 160; kw = kw || 0.075; const a = along(deg), r = t.d / 2, V = new Float32Array(res * res), step = dem.size / (res - 1), d0 = 1 - Math.sqrt(1 - thrust(t, v));
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const x = i * step - dem.half, z = j * step - dem.half; let s2 = 0;
      for (const p of P) { const dx = (x - p.x) * a[0] + (z - p.z) * a[1]; if (dx <= 0) continue; const cr = Math.abs(-(x - p.x) * a[1] + (z - p.z) * a[0]), Rw = r + kw * dx; if (cr > Rw) continue; const d = d0 / ((1 + kw * dx / r) ** 2); s2 += d * d; }
      V[i + res * j] = 1 - Math.sqrt(s2); }
    return { res, V, grid: { n: res, size: dem.size, half: dem.half, cell: step } };
  }

  /* ------------------------------------------------------------------------------------------------ spacing and turbulence */
  /**
   * Every turbine's nearest neighbour in rotor diameters, along and across the prevailing wind, and the effective
   * turbulence it meets (IEC 61400-1, after Frandsen): the ambient intensity, and for each neighbour within ten diameters
   * (the eight nearest) its wake's added turbulence 1 / (1.5 + 0.8 d / √Ct), met 6 % of the time, combined with the
   * Wöhler exponent of blades (m = 10). → [{ nearestD, alongD, crossD, ti, with }]
   */
  function spacing(P, t, prevailing, ambient) {
    const a = along(prevailing), I0 = ambient == null ? 0.12 : ambient, m = 10, pw = 0.06;
    return P.map((p, i) => { let best = { nearestD: Infinity, alongD: Infinity, crossD: Infinity, with: -1 }; const near = [];
      P.forEach((q, j) => { if (i === j) return; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) / t.d; if (d < best.nearestD) best = { nearestD: d, alongD: Math.abs(dx * a[0] + dz * a[1]) / t.d, crossD: Math.abs(-dx * a[1] + dz * a[0]) / t.d, with: j }; if (d < 10) near.push(d); });
      near.sort((x, y) => x - y); near.length = Math.min(8, near.length); let s = (1 - near.length * pw) * Math.pow(I0, m);
      for (const d of near) s += pw * Math.pow(Math.hypot(I0, 1 / (1.5 + 0.8 * d / Math.sqrt(0.8))), m);
      return { ...best, ti: Math.pow(s, 1 / m) }; });
  }

  return { TURBINES, turbine, power, thrust, density, rose, along, speedups, resource, cfTable, energy, wakeField, overlap, spacing, gamma, weibullCdf, HOURS };
});
