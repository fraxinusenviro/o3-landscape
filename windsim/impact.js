/* OZONE Wind Farm Simulator — what the neighbours hear and see: NOISE, VISIBILITY and SHADOW FLICKER (WindImpact).
 *
 *   noise      ISO 9613-2, the method wind farm noise is assessed by across North America, in its broadband form: each
 *              turbine a point source at hub height at its sound power level; geometric spreading; air absorption
 *              (1.9 dB/km, the 500 Hz band at 10 °C and 70 %); ground effect by the standard's alternative method;
 *              screening by the terrain between (single edge, by path difference, capped at 15 dB and applied only where
 *              the hub is hidden); the turbines summed as energy. Receivers at 4.5 m. Limits are a setting: 40 dB(A) at
 *              a dwelling is the usual night-time figure (Ontario's 40 dB(A) at low wind speeds, Alberta's Rule 012 night
 *              level for most rural dwellings, Nova Scotia municipal by-laws); many US counties use 45 to 50.
 *   visibility the zone of theoretical visibility: from every place, how many turbines (hub, or blade tip) can be seen
 *              over the terrain, the Earth's curvature and refraction allowed for, and over the forest canopy: a viewer
 *              standing in forest sees none, and trees between hide what terrain alone would not.
 *   flicker    the astronomical worst case at each dwelling: hours a year and the most minutes in a day that the sun,
 *              more than 3° up, stands behind a rotor within ten rotor diameters, with no cloud, the rotor always
 *              turning and always facing the dwelling. The common limit is 30 hours a year and 30 minutes a day.
 *
 * WHAT THIS IS NOT. A screening assessment: octave bands, tonal and low-frequency penalties, wind-speed-dependent sound
 * power, cumulative effects with other wind farms and the real-case flicker (sunshine and wind statistics) are not here.
 * Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('./site.js') : root.WindSite);
  if (node) module.exports = m; else root.WindImpact = m;
})(typeof self !== 'undefined' ? self : this, function (Site) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180, EARTH = 6371000 / (1 - 0.13); // refraction lengthens the Earth's radius by about a seventh

  /**
   * The line from (x0, z0) at height y0 to (x1, z1) at height y1 (both above sea level) against the ground between:
   * → { clear, over (m, the most the ground, with the canopy if asked, rises above the line; negative when clear), at (0…1) }
   * clear (m): the canopy within this distance of the first point is not counted (a viewer standing in a clearing).
   */
  function sight(dem, x0, y0, z0, x1, y1, z1, canopy, clear) {
    const d = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(4, Math.min(160, Math.ceil(d / (dem.cell * 0.9)))), cl = clear || 0; let over = -Infinity, at = 0;
    for (let q = 1; q < steps; q++) { const t = q / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; let g = Site.height(dem, x, z) + (canopy && d * t > cl ? Site.sample(dem, dem.canopy, x, z) : 0);
      g += (d * t) * (d * (1 - t)) / (2 * EARTH); const o = g - (y0 + (y1 - y0) * t); if (o > over) { over = o; at = t; } } // the Earth bulges between the two ends
    return { clear: over <= 0, over, at, d };
  }

  /* ------------------------------------------------------------------------------------------------ noise */
  const NOISE = { receiver: 4.5, alpha: 0.0019, ground: true, screening: true, limit: 40 };
  /** One turbine's level at a receiver, dB(A). src: { x, z, y (hub above sea level) }. */
  function level(dem, src, lw, x, z, yr, o) {
    const dp = Math.hypot(src.x - x, src.z - z), d = Math.max(1, Math.hypot(dp, src.y - yr)); let A = 20 * Math.log10(d) + 11 + o.alpha * d;
    if (o.ground) { const hm = Math.max(1, ((src.y - Site.height(dem, src.x, src.z)) + o.receiver) / 2); A += Math.max(0, 4.8 - (2 * hm / d) * (17 + 300 / d)); }
    if (o.screening && dp > 150) { const s = sight(dem, src.x, src.y, src.z, x, yr, z, false); if (!s.clear) { const a = s.d * s.at, b = s.d * (1 - s.at), delta = Math.sqrt(a * a + s.over * s.over) + Math.sqrt(b * b + s.over * s.over) - s.d; A += clamp(10 * Math.log10(3 + 40 * delta / 0.69), 0, 15); } }
    return lw - A;
  }
  const sources = (dem, P, t) => P.map((p) => ({ x: p.x, z: p.z, y: Site.height(dem, p.x, p.z) + t.hub }));
  /** The level at a point from every turbine. */
  function noiseAt(dem, P, t, x, z, o) { o = { ...NOISE, ...(o || {}) }; const yr = Site.height(dem, x, z) + o.receiver; let e = 0; for (const s of sources(dem, P, t)) e += Math.pow(10, level(dem, s, t.lw, x, z, yr, o) / 10); return e > 0 ? 10 * Math.log10(e) : -99; }
  /** The level over the site on a res × res grid. → { res, L (Float32Array, dB(A)), grid } */
  function noiseGrid(dem, P, t, res, o) {
    o = { ...NOISE, ...(o || {}) }; res = res || 96; const L = new Float32Array(res * res), step = dem.size / (res - 1), src = sources(dem, P, t);
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const x = i * step - dem.half, z = j * step - dem.half, yr = Site.height(dem, x, z) + o.receiver; let e = 0; for (const s of src) e += Math.pow(10, level(dem, s, t.lw, x, z, yr, o) / 10); L[i + res * j] = e > 0 ? 10 * Math.log10(e) : 0; }
    return { res, L, grid: { n: res, size: dem.size, half: dem.half, cell: step } };
  }
  /** Each receptor's level, its nearest turbine, and whether it is within the limit. */
  function noiseAtReceptors(dem, P, t, recs, o) {
    o = { ...NOISE, ...(o || {}) };
    return (recs || []).map((r) => { let near = Infinity, who = ''; P.forEach((p, i) => { const d = Math.hypot(p.x - r.x, p.z - r.z); if (d < near) { near = d; who = p.id || 'T' + (i + 1); } }); const dB = P.length ? noiseAt(dem, P, t, r.x, r.z, o) : -99; return { id: r.id, name: r.name, dB, limit: o.limit, ok: dB <= o.limit, nearestM: near, nearest: who }; });
  }

  /* ------------------------------------------------------------------------------------------------ visibility */
  /**
   * o: { target: 'hub' | 'tip', eye (m), canopy (true: the forest hides and screens), res }
   * → { res, count (Uint8Array: turbines seen from each place), seenPct (the share of the site that sees any), grid }
   */
  function visibility(dem, P, t, o) {
    o = { target: 'tip', eye: 1.7, canopy: true, res: 96, ...(o || {}) }; const res = o.res, count = new Uint8Array(res * res), step = dem.size / (res - 1), top = o.target === 'hub' ? t.hub : t.tip, T = P.map((p) => ({ x: p.x, z: p.z, y: Site.height(dem, p.x, p.z) + top })); let seen = 0;
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const x = i * step - dem.half, z = j * step - dem.half; if (o.canopy && Site.sample(dem, dem.canopy, x, z) > 3) continue; const y = Site.height(dem, x, z) + o.eye; let c = 0;
      for (const q of T) { if (Math.hypot(q.x - x, q.z - z) < dem.cell * 2) { c++; continue; } if (sight(dem, x, y, z, q.x, q.y, q.z, o.canopy).clear) c++; }
      count[i + res * j] = c; if (c) seen++; }
    return { res, count, seenPct: seen / (res * res) * 100, grid: { n: res, size: dem.size, half: dem.half, cell: step }, target: o.target };
  }
  /** How many turbines each receptor sees (from its own clearing: the canopy at the receptor itself is not counted against it). */
  function visibilityAtReceptors(dem, P, t, recs, o) {
    o = { target: 'tip', eye: 1.7, canopy: true, ...(o || {}) }; const top = o.target === 'hub' ? t.hub : t.tip;
    return (recs || []).map((r) => { const y = Site.height(dem, r.x, r.z) + o.eye; let c = 0, near = Infinity; for (const p of P) { const d = Math.hypot(p.x - r.x, p.z - r.z); if (d < near) near = d; const dx = (p.x - r.x) / d, dz = (p.z - r.z) / d, off = Math.min(80, d * 0.2); if (sight(dem, r.x + dx * off, y, r.z + dz * off, p.x, Site.height(dem, p.x, p.z) + top, p.z, o.canopy).clear) c++; } return { id: r.id, name: r.name, seen: c, of: P.length, nearestM: near }; });
  }

  /* ------------------------------------------------------------------------------------------------ shadow flicker */
  /** The sun for a day of the year and a local solar hour at a latitude: { el, az } in degrees, azimuth clockwise from north. */
  function sun(lat, day, hour) {
    const dec = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + day) / 365), ha = (hour - 12) * 15 * RAD, la = lat * RAD, sinEl = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha), el = Math.asin(clamp(sinEl, -1, 1));
    const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha));
    return { el: el / RAD, az: (az / RAD + 360) % 360 };
  }
  /**
   * o: { lat, maxD (rotor diameters, 10), minEl (3°), stepMin (5), dayStep (2), terrain (true: a hill between stops it) }
   * → [{ id, name, hours, maxMinutes, days, ok, by: [turbine ids] }]
   */
  function flicker(dem, P, t, recs, o) {
    o = { lat: dem.lat == null ? 45 : dem.lat, maxD: 10, minEl: 3, stepMin: 5, dayStep: 2, terrain: true, limitHours: 30, limitMinutes: 30, ...(o || {}) }; const R = t.d / 2, out = [];
    for (const r of recs || []) {
      const yr = Site.height(dem, r.x, r.z) + 2, near = [];
      P.forEach((p, i) => { const hub = Site.height(dem, p.x, p.z) + t.hub, dx = p.x - r.x, dz = p.z - r.z, dy = hub - yr, d = Math.hypot(dx, dz, dy); if (d > o.maxD * t.d) return;
        if (o.terrain && !sight(dem, r.x, yr, r.z, p.x, hub, p.z, false).clear) return; near.push({ id: p.id || 'T' + (i + 1), u: [dx / d, dy / d, dz / d], cos: Math.cos(Math.asin(clamp(R / d, 0, 1))) }); });
      let minutes = 0, maxDay = 0, days = 0; const by = new Set();
      if (near.length) for (let day = 1; day <= 365; day += o.dayStep) { let dm = 0;
        for (let m = 0; m < 1440; m += o.stepMin) { const s = sun(o.lat, day, m / 60); if (s.el < o.minEl) continue; const ce = Math.cos(s.el * RAD), v = [Math.sin(s.az * RAD) * ce, Math.sin(s.el * RAD), -Math.cos(s.az * RAD) * ce];
          for (const q of near) if (v[0] * q.u[0] + v[1] * q.u[1] + v[2] * q.u[2] >= q.cos) { dm += o.stepMin; by.add(q.id); break; } }
        if (dm) { days += o.dayStep; minutes += dm * o.dayStep; if (dm > maxDay) maxDay = dm; } }
      out.push({ id: r.id, name: r.name, hours: minutes / 60, maxMinutes: maxDay, days: Math.min(365, days), ok: minutes / 60 <= o.limitHours && maxDay <= o.limitMinutes, by: [...by] });
    }
    return out;
  }

  return { NOISE, EARTH, sight, level, noiseAt, noiseGrid, noiseAtReceptors, visibility, visibilityAtReceptors, sun, flicker };
});
