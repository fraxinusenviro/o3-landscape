/* OZONE Coastal Systems: what can be asked of a made coast (coastread.js).
 *
 *   LAYERS   every diagnostic map: its name, unit, how it is coloured, and its value at a node. One list, for the lab's
 *            buttons, its key, its readout and the tests.
 *   profile  the ground, the rock under it and the sea across the shore at a place
 *   exposed  open water by direction, and the mean of it weighted to the waves' side, on a coarse grid
 *   litter   the logs and stumps the last high tides and storms left, and the boulders on the shore; trees for the lab's own view
 *   tideline the hours since each height was last under water, which is what makes wet sand dark
 *
 * Reads a coast (coast.js generate) and changes nothing. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves'), require('./coasttide'), require('./coast')); else root.OzoneCoastRead = factory(root.OzoneCoastKit, root.OzoneCoastWaves, root.OzoneCoastTide, root.OzoneCoast); })(typeof self !== 'undefined' ? self : this, function (K, W, Tide, C) {
  'use strict';
  const { clamp, lerp, sm } = K, g_ = C.g_;
  /* kind: seq (from nothing to much), div (lost, as it was, gained), cat (named things), ground (no data: the land itself). */
  const LAYERS = [
    { id: 'natural', name: 'Natural', kind: 'ground', water: true, about: 'The shore as it looks, with the tide and the waves on it.' },
    { id: 'bare', name: 'Bare ground', kind: 'ground', about: 'The elevation model alone: no water, no cover, no colour.' },
    { id: 'depth', name: 'Depth and height', kind: 'depth', unit: 'm', contours: true, about: 'Height from mean sea level, with lines at 2, 5, 10, 20 and 30 m.', value: (R, k) => R.H[k] },
    { id: 'ground', name: 'Ground', kind: 'cat', about: 'What the surface is made of.', value: (R, k) => R.ground[k] },
    { id: 'sediment', name: 'Loose sediment', kind: 'seq', unit: 'm', top: 12, about: 'How thick the sand, gravel, mud and peat lie over the older ground.', value: (R, k) => R.B.sand[k] + R.B.peat[k] },
    { id: 'change', name: 'Worn and built', kind: 'div', unit: 'm', top: 10, about: 'The ground now, less the ground as the sea first came to it.', value: (R, k) => R.H[k] - R.first[k] },
    { id: 'storm', name: 'Storm change', kind: 'div', unit: 'm', top: 3, storm: true, about: 'What the storms took and laid down.', value: (R, k) => (R.change ? R.change[k] : 0) },
    { id: 'waves', name: 'Wave height', kind: 'seq', unit: 'm', top: (R) => R.s.hs * 1.3, about: 'The year’s waves over the finished bed, at mean sea level.', value: (R, k) => R.hs[k] },
    { id: 'power', name: 'Wave power', kind: 'seq', unit: 'W/m²', top: 120, about: 'Where the waves spend themselves: bars, reefs and the shore.', value: (R, k) => R.power[k] },
    { id: 'fetch', name: 'Exposure by fetch', kind: 'seq', unit: 'km', top: 12, about: 'Open water to windward: sixteen directions, those the waves come from counted most.', value: (R, k) => at(R.fetch, R, k) },
    { id: 'drift', name: 'Longshore drift', kind: 'ground', arrows: true, water: true, about: 'Which way the waves carry sand along the shore, and how hard.' },
    { id: 'wet', name: 'Time under water', kind: 'seq', unit: '%', top: 100, about: 'The share of a fortnight each place is flooded.', value: (R, k) => R.wet[k] * 100 },
    { id: 'salt', name: 'Salt', kind: 'seq', unit: '‰', top: 32, about: 'Sea water, fresher toward the rivers and in cut-off ponds.', value: (R, k) => R.salt[k] },
    { id: 'habitat', name: 'Habitats', kind: 'cat', about: 'Kelp on reefs, eelgrass on sheltered flats, marsh and dune.', value: (R, k) => habitat(R, k) },
  ];
  const HABITAT = ['None', 'Kelp', 'Eelgrass', 'Low marsh', 'High marsh', 'Dune', 'Fresh wetland'];
  const habitat = (R, k) => (R.kelp[k] > 70 ? 1 : R.eel[k] > 70 ? 2 : R.ground[k] === g_.LOW ? 3 : R.ground[k] === g_.HIGH ? 4 : R.ground[k] === g_.DUNE ? 5 : R.ground[k] === g_.FRESH ? 6 : 0);
  const at = (E, R, k) => { if (!E || R.H[k] > 0) return 0; const q = (E.n - 1) / (R.n - 1), x = Math.min(E.n - 1.001, (k % R.n) * q), y = Math.min(E.n - 1.001, ((k / R.n) | 0) * q), i = x | 0, j = y | 0, m = j * E.n + i; let t = 0, s = 0; for (const [e, w] of [[m, (1 - x + i) * (1 - y + j)], [m + 1, (x - i) * (1 - y + j)], [m + E.n, (1 - x + i) * (y - j)], [m + E.n + 1, (x - i) * (y - j)]]) if (E.v[e] > 0) { t += w; s += w * E.v[e]; } return t > .01 ? s / t : 0; };

  /** Fetch over the map, in km, on a grid of `m` nodes a side: the sixteen directions weighted by how near each is to the waves'. */
  function exposed(R, m) {
    m = m || 129; const H = K.resample(R.H, R.n, m), cell = R.size / (m - 1), v = new Float32Array(m * m), from = R.s.from * Math.PI / 180, w = Array.from({ length: 16 }, (_, q) => Math.max(0, Math.cos(q * Math.PI / 8 - from)) ** 2), sum = w.reduce((a, b) => a + b, 0);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = j * m + i; if (H[k] > .3) continue; const f = W.fetchAt(H, m, cell, 0, i * cell - R.size / 2, j * cell - R.size / 2, 15000); let t = 0; for (let q = 0; q < 16; q++) t += f[q] * w[q]; v[k] = t / sum / 1000; }
    return { n: m, v };
  }

  /** The point of the shore's line nearest a place. */
  function nearest(R, x, z) { let best = null, d = Infinity; for (const p of R.B.line) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; best = p; } } return best; }
  /** Across the shore at p, from `inland` m behind the line to `out` m off it: [{ d (m seaward), h, rock, level, ground }]. */
  function profile(R, p, inland, out, eta, step) {
    const H = K.sampler(R.G, R.H), Q = K.sampler(R.G, R.rock), o = []; for (let d = -inland; d <= out; d += step || 6) { const x = p.x + p.nx * d, z = p.z + p.nz * d; if (Math.abs(x) > R.G.half || Math.abs(z) > R.G.half) continue; const k = clamp(Math.round((z + R.G.half) / R.cell), 0, R.n - 1) * R.n + clamp(Math.round((x + R.G.half) / R.cell), 0, R.n - 1), h = H(x, z); o.push({ d, x, z, h, rock: Math.min(h, Q(x, z)), loose: R.B.sand[k] + R.B.peat[k], level: Tide.levelAt(h, R.join[k], R.pond[k], R.att[k], eta || 0), ground: R.ground[k] }); } return o;
  }

  /** What the sea has left lying: { logs: [{ x, y, z, yaw, len, r, root }], rocks: [{ x, y, z, r, yaw }] }, the same every time. */
  function litter(R, most) {
    const { T, B, G, s } = R, r = K.rng(s.seed * 3 + 17), H = K.sampler(G, R.H), logs = [], rocks = [], cap = most || 1400, nz = K.noise2(s.seed + 900), top = Math.max(T.hat + .25, Math.min(R.reach || -99, T.hat + 2.6));
    const pts = B.line.filter((p) => p.b > .12), share = clamp(cap * 1.4 / Math.max(1, pts.length), .05, 6);
    for (const p of pts) { const gather = clamp(.35 + 1.1 * nz(p.a / 190, 3), .03, 1.5) * (.5 + p.hs / Math.max(.3, s.hs)); for (let c = share * gather; c > 0 && logs.length < cap; c--) { if (c < 1 && r() > c) break; // at the last spring tide's line, a few up where a storm put them
        const want = r() < .68 ? T.mhw + .35 + .5 * r() : lerp(T.hat + .2, top, r()), lx = (r() - .5) * R.cell; let y = -20, hit = null; for (; y < p.wide + 50; y += 3) { const x = p.x - p.nx * y + p.nz * lx, z = p.z - p.nz * y - p.nx * lx; if (Math.abs(x) > G.half - 2 || Math.abs(z) > G.half - 2) break; const h = H(x, z); if (h >= want) { hit = [x, h, z]; break; } } if (!hit) continue;
        const root = r() < .16, len = root ? 1.5 + 2.5 * r() : 1.6 + 7 * r() ** 2, along = Math.atan2(p.nx, p.nz); logs.push({ x: hit[0], y: hit[1], z: hit[2], yaw: along + (r() - .5) * (r() < .3 ? 2.4 : .7), len, r: (root ? .2 : .08) + .2 * r(), root }); } }
    const N = R.H.length, half = G.half; let bed = 0; for (let k = 0; k < N; k++) if (R.ground[k] === g_.BOULDER && R.H[k] > T.mlw - 1.5) bed++; const q = bed ? cap * 1.2 / bed : 0;
    for (let k = 0; k < N; k++) { if (R.ground[k] !== g_.BOULDER || R.H[k] < T.mlw - 1.5) continue; for (let c = q; c > 0; c--) { if (c < 1 && r() > c) break; const x = (k % R.n + r() - .5) * R.cell - half, z = (((k / R.n) | 0) + r() - .5) * R.cell - half; if (Math.abs(x) > half - 1 || Math.abs(z) > half - 1) continue; rocks.push({ x, y: H(x, z), z, r: .35 + 1.5 * r() ** 2.5, yaw: r() * 6.28 }); } }
    return { logs, rocks };
  }
  /** Trees for the lab's own small view (the other renderers plant their own): [{ x, y, z, h }] */
  function trees(R, most) {
    C.ready(R); const r = K.rng(R.s.seed * 5 + 3), H = K.sampler(R.G, R.H), o = [], want = most || 9000, half = R.G.half; const tall = { sprucefir: 11, mixedwood: 12, birch: 10, jackpine: 9, krummholz: 2.6 };
    for (let t = 0; t < want * 6 && o.length < want; t++) { const x = (r() - .5) * 2 * half * .998, z = (r() - .5) * 2 * half * .998, k = Math.round((z + half) / R.cell) * R.n + Math.round((x + half) / R.cell); if (R.H[k] < R.T.hat + 1) continue; const b = tall[C.biomeAt(R, k)]; if (!b || R.B.sand[k] > .5) continue; o.push({ x, y: H(x, z), z, h: b * (.6 + .7 * r()), leaf: r() }); }
    return o;
  }
  /** Hours since the sea last stood above each of 64 heights from lat to hat, `t` hours on, up to 30: Float32Array. */
  function tideline(T, t, surge) { const m = 64, o = new Float32Array(m).fill(30); let top = -1e9; for (let a = 0; a <= 30; a += .2) { const e = Tide.sea(T, t - a) + (surge || 0); if (e <= top) continue; for (let j = 0; j < m; j++) { const h = lerp(T.lat, T.hat, j / (m - 1)); if (h <= e && h > top) o[j] = a; } top = e; } return o; }

  return { LAYERS, HABITAT, habitat, exposed, nearest, profile, litter, trees, tideline };
});
