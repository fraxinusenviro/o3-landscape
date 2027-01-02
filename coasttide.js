/* OZONE Coastal Systems: the tide, and where it can get to (coasttide.js).
 *
 * THE TIDE is a sum of harmonics (the moon's and the sun's twice a day, and a daily pair as the regime asks), so there are springs
 * and neaps, two unequal highs where they are mixed, and a surge on top.
 *
 * WHERE IT GETS TO is not a flat plane. A place floods only when the sea stands above the lowest lip on some way in to it (`join`,
 * coastkit.js joinLevel): a hollow behind a dune stays dry with the sea above its floor, a pool left by the ebb stays full
 * to its own lip, a pond on the land keeps its level. Behind an inlet the tide is smaller and late, by how hard the inlet
 * is to get through (after Keulegan). levelAt() is the whole of that rule, and the lab's shader says the same. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit')); else root.OzoneCoastTide = factory(root.OzoneCoastKit); })(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const { clamp } = K, H = { M2: 12.4206, S2: 12, K1: 23.9345, O1: 25.8193 };
  /** The tide of a coast: s.tide the greatest spring range (m), s.regime. → its parts and its marks, from mean sea level. */
  function of(s) { const a = s.tide / 2, d = s.regime === 'mixed' ? .3 : s.regime === 'diurnal' ? .72 : .06, semi = a * (1 - d), day = a * d;
    const parts = [[semi * .76, H.M2, 0], [semi * .24, H.S2, 0], [day * .55, H.K1, .6], [day * .45, H.O1, 1.1]].filter((p) => p[0] > 1e-4); return { range: s.tide, parts, hat: a * 1.02 + .02, mhw: semi * .76 + day * .35, mlw: -(semi * .76 + day * .35), lat: -a * 1.02 - .02 }; }
  /** The sea `t` hours on (no surge). */
  const sea = (T, t) => T.parts.reduce((y, [a, p, f]) => y + a * Math.cos(2 * Math.PI * t / p - f), 0);
  /** An inlet's tide inside as a share of that outside, and how late (hours): area (m²) of the lagoon, sec (m²) its throat. */
  function through(T, area, sec) { const k = sec / Math.max(1, area) * 44714 / (2 * Math.PI) * Math.sqrt(2 * 9.81 / (Math.max(.1, T.range * .4) * 3.2)), att = clamp(k / Math.sqrt(.55 + k * k), .05, 1); return { att, lag: Math.acos(clamp(att, .2, 1)) / (2 * Math.PI) * 12.42 }; }
  /** The water's level at a place, NaN where there is none: eta the sea outside, join the level at which the sea comes in,
   *  pond what stands there by itself (NaN: nothing), att its share of the tide. */
  function levelAt(h, join, pond, att, eta) { const e = eta * att; if (e >= join && e > h) return e; return pond > h ? pond : NaN; }
  /** The share of the time each height is under water, over a fortnight: a table from `lat` to `hat` in 64 steps. */
  function drownedShare(T) { const m = 64, c = new Float32Array(m), N = 24 * 15 * 6; for (let i = 0; i < N; i++) { const y = sea(T, i / 6), q = (y - T.lat) / (T.hat - T.lat) * (m - 1); for (let j = 0; j < m; j++) if (j <= q) c[j]++; } for (let j = 0; j < m; j++) c[j] /= N; return (h) => (h <= T.lat ? 1 : h >= T.hat ? 0 : c[Math.round((h - T.lat) / (T.hat - T.lat) * (m - 1))]); }
  return { of, sea, through, levelAt, drownedShare };
});
