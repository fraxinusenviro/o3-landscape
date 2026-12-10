/* OZONE — a small planet (planet.js).
 *
 * The third way to start: not a square of terrain but a whole world, a sphere a few kilometres to a hundred kilometres in
 * radius, generated from a seed. It is looked at from orbit, flown over and walked on (planetview.js draws it), and any
 * spot on it can be cut out as a flat working square and opened as an ordinary project.
 *
 * THE GROUND      One function of direction: elev(x, y, z, res) is the height in metres above the sea of the point of the
 *                 sphere in direction (x, y, z) (a unit vector, y through the north pole). It is built from seeded 3D
 *                 gradient noise sampled on the sphere itself, so there is no seam, no pole pinch and no edge: continents
 *                 and ocean basins, mountain belts of ridged noise, hills, and metre-scale roughness. `res` is the finest
 *                 detail wanted, in metres: octaves finer than that are left out, which is what lets a tile seen from
 *                 orbit cost as little as one underfoot. Every octave left out has a mean of zero, so a coarse tile is the
 *                 fine ground smoothed, not shifted.
 * THE CLIMATE     Temperature falls from the equator to the poles and with height; moisture comes in broad belts and
 *                 patches. The two pick the biome (ice, tundra, boreal forest, steppe, temperate forest, grassland, desert,
 *                 savanna, tropical forest), with bare rock on steep ground and beaches at the shore.
 * THE TILES       The sphere is a cube blown up into a ball: six faces, each a quadtree of square tiles. lodTiles() picks
 *                 the tiles for a viewpoint (small ones near, large ones far, none beyond the horizon) and buildTile()
 *                 makes one: positions, normals, colours and a skirt that hides the cracks between neighbours of different
 *                 size. Positions are kept relative to the tile's own centre, so single precision is enough on any radius.
 * THE SQUARE      patch() is the ground round a point laid out flat (distances and bearings from the point kept true), in
 *                 the shape procworld.js gives its worlds, so the engine can take it as a terrain: its heights, its sea,
 *                 and settings for the biome layout taken from the climate there.
 * REPEATABLE      The same settings always give the same planet. A landed square keeps only the planet's settings and
 *                 the point (in its terrain's source id) and is generated again when its project is opened.
 *
 * Pure (no DOM, no WebGL); tested in test/planet.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzonePlanet = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) { let s = seed | 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** Seeded 3D gradient noise, about −1..1, smooth, repeating every 256 units. */
  function makeNoise3(seed) {
    const r = rng(seed), p = new Uint8Array(512), q = new Uint8Array(256); for (let i = 0; i < 256; i++) q[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = q[i]; q[i] = q[j]; q[j] = t; } for (let i = 0; i < 512; i++) p[i] = q[i & 255];
    const g = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
    return function (x, y, z) {
      let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z; X &= 255; Y &= 255; Z &= 255;
      const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
      const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
      const a = g(p[AA], x, y, z), b = g(p[BA], x - 1, y, z), c = g(p[AB], x, y - 1, z), d = g(p[BB], x - 1, y - 1, z);
      const e = g(p[AA + 1], x, y, z - 1), f = g(p[BA + 1], x - 1, y, z - 1), h = g(p[AB + 1], x, y - 1, z - 1), k = g(p[BB + 1], x - 1, y - 1, z - 1);
      const l1 = a + u * (b - a), l2 = c + u * (d - c), l3 = e + u * (f - e), l4 = h + u * (k - h), m1 = l1 + v * (l2 - l1), m2 = l3 + v * (l4 - l3);
      return m1 + w * (m2 - m1);
    };
  }
  /** Octaves of noise, each half the size and half the strength of the one before; about −1..1. Not rescaled by the number
   *  of octaves, so leaving the fine ones out changes nothing but the detail. */
  function fbm3(n, x, y, z, oct) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * n(x * f, y * f, z * f); a *= 0.5; f *= 2; } return s * 1.6; }
  /** Ridged noise, about 0..1: sharp crests where the noise crosses zero. Octaves after the first have a mean of zero. */
  function ridged3(n, x, y, z, oct) { let s = 0, a = 1, f = 1; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(n(x * f, y * f, z * f)), r = v * v; s += i ? a * (r - 0.62) : r; a *= 0.5; f *= 2.03; } return s; }

  /* THE SIZE. A radius in metres. Nothing in the engine limits it (tiles are streamed and positions are kept relative to the
   * viewer); these bounds are where it stays a "small planet": under 1.5 km the horizon is a few steps away, and past
   * 120 km a walk round it takes days. */
  const RADII = [2000, 5000, 10000, 25000, 50000, 100000], LIMITS = { min: 1500, max: 120000 };

  /** Settings made whole: { seed, radius, sea, relief, temp }. */
  function normalize(p) {
    p = p || {}; const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
    return { seed: clamp(Math.round(Math.abs(num(p.seed, 1))) || 1, 1, 999999), radius: clamp(Math.round(num(p.radius, 10000)), LIMITS.min, LIMITS.max),
      sea: clamp(Math.round(num(p.sea, 0) * 10) / 10, -1, 1), relief: clamp(Math.round(num(p.relief, 1) * 20) / 20, 0.4, 2), temp: clamp(Math.round(num(p.temp, 0) * 10) / 10, -1, 1) };
  }
  /** The source id of a square landed at lat, lon (degrees): everything needed to make it again but its size. */
  const sourceId = (p, lat, lon) => { p = normalize(p); return `planet:${p.seed}:${p.radius}:${p.sea}:${p.relief}:${p.temp}:${(+lat).toFixed(5)}:${(+lon).toFixed(5)}`; };
  function parseSource(s) { const m = /^planet:(\d+):(\d+):(-?[\d.]+):([\d.]+):(-?[\d.]+):(-?[\d.]+):(-?[\d.]+)$/.exec(String(s || '')); return m ? { p: normalize({ seed: +m[1], radius: +m[2], sea: +m[3], relief: +m[4], temp: +m[5] }), lat: +m[6], lon: +m[7] } : null; }
  const isPlanet = (s) => /^planet:/.test(String(s || ''));
  /** A name for a planet that has none, the same for the same seed. */
  function nameFor(p) {
    p = normalize(p); const r = rng(p.seed * 6151 + 3), pick = (a) => a[Math.floor(r() * a.length)];
    return pick(['Tam', 'Lor', 'Hes', 'Ar', 'Bel', 'Cor', 'Dun', 'El', 'Fen', 'Gal', 'Hal', 'Is', 'Kel', 'Mar', 'Nor', 'Or', 'Pel', 'Sil', 'Tor', 'Ul', 'Ves', 'Wyn']) + pick(['a', 'e', 'i', 'o', 'u', 'ae', 'ia']) + pick(['ra', 'ron', 'th', 'las', 'mir', 'nd', 'ris', 'von', 'sa', 'dil', 'gar', 'len']) + ' ' + pick(['I', 'II', 'III', 'IV', 'V', 'Minor', 'Prime']);
  }

  /* THE BIOMES. name, colour seen from above [r, g, b], how thickly trees stand (0..1), and the mix of the three plant
   * shapes planetview.js draws: [conifer, broadleaf, shrub]; and what the ground itself is made of, as shares of the
   * GROUNDS below (the photographs planetview.js lays on it). */
  const GROUNDS = ['grass', 'heath', 'litter', 'needles', 'rock', 'sand', 'lichen', 'snow'];
  const BIOMES = {
    ice: { name: 'Ice cap', rgb: [232, 239, 244], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 0, 0, 1] },
    tundra: { name: 'Tundra', rgb: [134, 132, 100], trees: 0.05, mix: [0.15, 0, 0.85], ground: [0, 0.6, 0, 0, 0, 0, 0.4, 0] },
    taiga: { name: 'Boreal forest', rgb: [40, 70, 50], trees: 0.82, mix: [0.86, 0.08, 0.06], ground: [0, 0, 0.2, 0.8, 0, 0, 0, 0] },
    steppe: { name: 'Cold steppe', rgb: [152, 146, 100], trees: 0.035, mix: [0.1, 0.1, 0.8], ground: [0.55, 0, 0, 0, 0, 0.1, 0.35, 0] },
    temperate: { name: 'Temperate forest', rgb: [56, 96, 46], trees: 0.86, mix: [0.24, 0.66, 0.1], ground: [0.2, 0, 0.8, 0, 0, 0, 0, 0] },
    grassland: { name: 'Grassland', rgb: [126, 150, 72], trees: 0.03, mix: [0, 0.4, 0.6], ground: [1, 0, 0, 0, 0, 0, 0, 0] },
    desert: { name: 'Desert', rgb: [206, 178, 126], trees: 0.012, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.15, 0.85, 0, 0] },
    savanna: { name: 'Savanna', rgb: [166, 154, 80], trees: 0.06, mix: [0, 0.7, 0.3], ground: [0.6, 0, 0, 0, 0, 0.4, 0, 0] },
    jungle: { name: 'Tropical forest', rgb: [28, 82, 36], trees: 1, mix: [0, 0.9, 0.1], ground: [0.1, 0, 0.9, 0, 0, 0, 0, 0] },
    rock: { name: 'Bare rock', rgb: [116, 110, 102], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 1, 0, 0, 0] },
    beach: { name: 'Beach', rgb: [214, 200, 160], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 1, 0, 0] },
    ocean: { name: 'Ocean', rgb: [22, 60, 96], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 1, 0, 0] },
    seaice: { name: 'Sea ice', rgb: [222, 232, 240], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 0, 0, 1] },
    // Not of the north: the high meadows of warm mountains, dry scrub, forest in the cloud, red badlands, salt pans, lava.
    alpine: { name: 'Alpine meadow', rgb: [122, 146, 86], trees: 0.02, mix: [0.3, 0, 0.7], ground: [0.5, 0.2, 0, 0, 0.2, 0, 0.1, 0] },
    chaparral: { name: 'Dry scrub', rgb: [140, 134, 82], trees: 0.1, mix: [0.25, 0.15, 0.6], ground: [0.3, 0.3, 0.1, 0, 0.1, 0.2, 0, 0] },
    cloudforest: { name: 'Cloud forest', rgb: [34, 88, 60], trees: 0.95, mix: [0.1, 0.8, 0.1], ground: [0.1, 0, 0.7, 0, 0, 0, 0.2, 0] },
    badlands: { name: 'Red badlands', rgb: [178, 104, 68], trees: 0.008, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.5, 0.5, 0, 0] },
    saltflat: { name: 'Salt pan', rgb: [228, 222, 208], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.2, 0.8, 0, 0] },
    volcanic: { name: 'Lava field', rgb: [54, 50, 52], trees: 0.02, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.85, 0, 0.15, 0] },
    // Not of the Earth. `hue`: which of planetview.js's strange colours the leaves and the grass there take (1 crimson,
    // 2 violet, 3 blue-green, 4 gold); the plants themselves are the engine's own, in those colours.
    crimson: { name: 'Crimson forest', rgb: [132, 38, 44], trees: 0.84, mix: [0.15, 0.75, 0.1], ground: [0.2, 0, 0.6, 0, 0, 0, 0.2, 0], hue: 1 },
    violet: { name: 'Violet veldt', rgb: [122, 88, 160], trees: 0.05, mix: [0, 0.5, 0.5], ground: [0.7, 0, 0, 0, 0, 0, 0.3, 0], hue: 2 },
    azure: { name: 'Azure wood', rgb: [36, 104, 118], trees: 0.8, mix: [0.8, 0.12, 0.08], ground: [0, 0, 0.2, 0.6, 0, 0, 0.2, 0], hue: 3 },
    gold: { name: 'Golden steppe', rgb: [198, 160, 62], trees: 0.03, mix: [0.1, 0.1, 0.8], ground: [0.6, 0, 0, 0, 0, 0.15, 0.25, 0], hue: 4 },
    glass: { name: 'Glass barrens', rgb: [168, 206, 210], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.6, 0.4, 0, 0] },
  };
  const BED = [178, 168, 134]; // the sea bed, seen through the water

  /** The planet of these settings: { p, R, peak, elev(x, y, z, res), climate(x, y, z, e, out), biome(x, y, z, e, slope) }. */
  /* EDITS. What has been done to a planet by hand, as a list of strokes in the order they were made:
   *   { t: 'paint', d: [x, y, z], r, b }         the biome b within r metres of the direction d (land only)
   *   { t: 'sculpt', d: [x, y, z], r, a, m }     m 'add': the ground raised by a metres at d, falling smoothly to nothing
   *                                              at r; m 'flat': the ground drawn toward the height a within r
   * The ground and the biomes obey them at every level of detail, so tiles, plants and a landed square all show them.
   * Strokes are filed under the cells of a coarse grid on the cube's faces, so a point asks only the few that could reach it. */
  const EG = 48;
  let EC = null; // the middle of every cell, made once
  function editFile(cells, R, st) {
    if (!st || !st.d || !(st.r > 0)) return false; const c = [0, 0, 0], cellAng = PI / 2 / EG * 0.75, ca = Math.cos(Math.min(PI, st.r * 1.25 / R + cellAng));
    if (!EC) { EC = new Float32Array(6 * EG * EG * 3); for (let f = 0; f < 6; f++) for (let j = 0; j < EG; j++) for (let i = 0; i < EG; i++) { faceDir(f, -1 + (i + 0.5) * 2 / EG, -1 + (j + 0.5) * 2 / EG, c); EC.set(c, ((f * EG + j) * EG + i) * 3); } }
    for (let k = 0; k < 6 * EG * EG; k++) { if (EC[k * 3] * st.d[0] + EC[k * 3 + 1] * st.d[1] + EC[k * 3 + 2] * st.d[2] < ca) continue; let l = cells.get(k); if (!l) cells.set(k, l = { paint: [], sculpt: [] }); l[st.t === 'paint' ? 'paint' : 'sculpt'].push(st); }
    return true;
  }
  /** The grid cell of a direction (as dirFace, without the array). */
  function editCell(x, y, z) {
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, a, b;
    if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } }
    else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } }
    else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
    const i = Math.min(EG - 1, Math.floor((Math.atan(a) * 4 / PI + 1) / 2 * EG)), j = Math.min(EG - 1, Math.floor((Math.atan(b) * 4 / PI + 1) / 2 * EG));
    return (f * EG + j) * EG + i;
  }

  function make(params, edits) {
    const p = normalize(params), R = p.radius, s0 = p.seed * 193 + 11, N = (k) => makeNoise3(s0 + k);
    const nW1 = N(1), nW2 = N(2), nW3 = N(3), nC = N(4), nK = N(5), nR = N(6), nH = N(7), nD = N(8), nE = N(9), nT = N(10), nQ = N(11), nB = N(12), nX = N(13), nV = N(14);
    // The mountains' height goes with the root of the radius: a tenth of the radius on a tiny world, a hundredth on a large one.
    const peak = 3.2 * Math.sqrt(R) * p.relief, lamM = clamp(R * 0.3, 900, 7000), fM = R / lamM, fH = R / 650, fD = R / 70, fE = R / 11, hillA = Math.min(peak * 0.14, 50 * p.relief);
    const octs = (lambda, res, max) => clamp(Math.floor(Math.log2(lambda / (2 * res))) + 1, 1, max); // octaves down to a wavelength of two cells
    const seaBias = 0.09 + 0.23 * p.sea;
    let index = null, strokes = [];
    function setEdits(list) { strokes = []; index = null; for (const st of list || []) addEdit(st); }
    /** One more stroke, over those already made. */
    function addEdit(st) { if (!index) index = new Map(); if (editFile(index, R, st)) strokes.push(st); if (!strokes.length) index = null; }
    function elev(x, y, z, res) {
      const e = natural(x, y, z, res); if (!index) return e; const l = index.get(editCell(x, y, z)); if (!l || !l.sculpt.length) return e; let h = e;
      for (const st of l.sculpt) { const dd = R * Math.sqrt(Math.max(0, 2 - 2 * (x * st.d[0] + y * st.d[1] + z * st.d[2]))); if (dd >= st.r) continue; const t = 1 - dd / st.r, w = t * t * (3 - 2 * t); h = st.m === 'flat' ? h + (st.a - h) * w : h + st.a * w; }
      return h;
    }
    /** The ground as generated, before anything was done to it by hand. */
    function natural(x, y, z, res) {
      res = res || 0.5;
      const wx = x + 0.2 * nW1(x * 1.6, y * 1.6, z * 1.6), wy = y + 0.2 * nW2(x * 1.6 + 9.2, y * 1.6, z * 1.6), wz = z + 0.2 * nW3(x * 1.6, y * 1.6 - 5.4, z * 1.6);
      const c = fbm3(nC, wx * 1.15 + 3.1, wy * 1.15, wz * 1.15, 5) - seaBias; let e, wet;
      if (c > 0) {
        const L = 1 - Math.exp(-c * 4.5), mk = sstep(0.0, 0.34, fbm3(nK, x * 2.4, y * 2.4 + 7.7, z * 2.4, 3) + 0.06) * sstep(0.03, 0.3, c);
        e = peak * (0.09 * L + 0.05 * c);
        if (mk > 0.001) e += peak * 1.05 * mk * Math.max(0, ridged3(nR, wx * fM, wy * fM + 2.6, wz * fM, octs(lamM, res, 7)) - 0.22);
        e += hillA * L * fbm3(nH, x * fH, y * fH, z * fH + 4.1, octs(650, res, 5)); wet = 1;
      } else { e = -peak * 0.42 * (1 - Math.exp(c * 3.5)); wet = 0.3; }
      if (res < 35) e += 1.5 * wet * fbm3(nD, x * fD, y * fD, z * fD, octs(70, res, 2));
      if (res < 5.5) e += 0.3 * wet * fbm3(nE, x * fE, y * fE, z * fE, octs(11, res, 2));
      // A gentle shore: the first metres above and below the sea are laid back.
      return e * (0.3 + 0.7 * sstep(0, 5, Math.abs(e)));
    }
    /** Temperature and moisture, each about 0..1, into out[0], out[1]. */
    function climate(x, y, z, e, out) {
      const la = Math.asin(clamp(y, -1, 1));
      out[0] = 1.0 - y * y - 0.12 * Math.pow(y, 12) + 0.17 * p.temp + 0.1 * nT(x * 2.2 + 5, y * 2.2, z * 2.2) - 0.62 * Math.max(0, e) / peak;
      out[1] = clamp(0.5 + 0.5 * fbm3(nQ, x * 1.8, y * 1.8 - 4, z * 1.8, 3) + 0.15 * Math.cos(6 * la), 0, 1); return out;
    }
    const cl = [0, 0];
    /** The biome at a point, from its height (m above the sea) and slope (degrees). Its edges are ragged, not ruled.
     *  `res`: the size of what is being coloured (metres), where that is coarse. */
    function biome(x, y, z, e, slope, res) {
      climate(x, y, z, e, cl); const j = nB(x * R / 260, y * R / 260, z * R / 260) * 0.05 + nB(x * 9 + 2, y * 9, z * 9) * 0.05, t = cl[0] + j, m = cl[1] - j * 0.8;
      if (e <= 0) return t < 0.07 ? 'seaice' : 'ocean';
      if (index) { const l = index.get(editCell(x, y, z)); if (l) for (let q = l.paint.length - 1; q >= 0; q--) { const st = l.paint[q], dd = R * Math.sqrt(Math.max(0, 2 - 2 * (x * st.d[0] + y * st.d[1] + z * st.d[2]))); if (dd < st.r * (1 + 2.4 * j)) return st.b; } } // painted: the brush's edge is ragged too
      if (t < 0.1) return 'ice';
      if (slope > 41 || (slope > 32 && t < 0.3)) return 'rock';
      if (e < 1.5 && slope < 9 && !(res > 12)) return 'beach'; // a beach is a few metres wide: from far off it is not seen
      // Strange country: a few regions of a planet, some hundreds of kilometres across on a large one, where what grows is
      // not the Earth's. And lava fields, where the ground is young. Each is a noise of its own, so the rest is as it was.
      const xo = fbm3(nX, x * 1.25 + 3, y * 1.25, z * 1.25 - 7, 2) + j * 1.5 > 0.34, lava = nV(x * 2.6 - 1, y * 2.6 + 4, z * 2.6) + j > 0.6;
      if (t < 0.24) return t + 0.62 * e / peak > 0.4 ? 'alpine' : 'tundra'; // cold because it is high, not because it is far north
      if (lava) return 'volcanic';
      if (t < 0.46) return m < 0.27 ? (xo ? 'gold' : 'steppe') : xo ? 'azure' : 'taiga';
      if (t < 0.76) return m < 0.2 ? (xo ? 'glass' : m < 0.1 && slope < 4 ? 'saltflat' : 'desert') : m < 0.36 ? (xo ? 'violet' : t > 0.62 && m < 0.29 ? 'chaparral' : 'grassland') : xo ? 'crimson' : 'temperate';
      return m < 0.3 ? (xo ? 'glass' : m < 0.12 && slope < 4 ? 'saltflat' : m > 0.21 ? 'badlands' : 'desert') : m < 0.47 ? (xo ? 'violet' : 'savanna') : xo ? 'crimson' : e > peak * 0.22 ? 'cloudforest' : 'jungle';
    }
    setEdits(edits);
    return { p, R, peak, elev, natural, climate, biome, setEdits, addEdit, get edits() { return strokes; } };
  }

  /* ---------------------------------------------------------------------------------------------------------- directions */
  /** Latitude and longitude (degrees) of a direction, and back. y is the north pole; longitude 0 is +x, east is positive. */
  const latLon = (d) => [Math.asin(clamp(d[1], -1, 1)) * 180 / PI, Math.atan2(-d[2], d[0]) * 180 / PI];
  const dirOf = (lat, lon) => { const a = lat * PI / 180, o = lon * PI / 180, c = Math.cos(a); return [c * Math.cos(o), Math.sin(a), -c * Math.sin(o)]; };
  /** East, north and up at a direction (unit vectors). At a pole east is arbitrary. */
  function frame(u) {
    let ex = u[2], ez = -u[0], l = Math.hypot(ex, ez); if (l < 1e-9) { ex = 0; ez = -1; l = 1; } ex /= l; ez /= l;
    return { e: [ex, 0, ez], n: [u[1] * ez, u[2] * ex - u[0] * ez, -u[1] * ex], u: [u[0], u[1], u[2]] };
  }

  /* --------------------------------------------------------------------------------------------------------- the cube */
  /** The direction of the point (u, v), each −1..1, of face f (0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z). The tangent keeps the
   *  tiles near the same size from the middle of a face to its corners. */
  function faceDir(f, u, v, out) {
    const a = Math.tan(u * PI / 4), b = Math.tan(v * PI / 4); let x, y, z;
    if (f === 0) { x = 1; y = b; z = -a; } else if (f === 1) { x = -1; y = b; z = a; } else if (f === 2) { x = a; y = 1; z = -b; } else if (f === 3) { x = a; y = -1; z = b; } else if (f === 4) { x = a; y = b; z = 1; } else { x = -a; y = b; z = -1; }
    const l = Math.hypot(x, y, z); out[0] = x / l; out[1] = y / l; out[2] = z / l; return out;
  }
  /** The face and (u, v) of a direction: [f, u, v]. */
  function dirFace(x, y, z) {
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, a, b;
    if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } }
    else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } }
    else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
    return [f, Math.atan(a) * 4 / PI, Math.atan(b) * 4 / PI];
  }
  /** The length of a tile's edge at level L, metres (along the sphere at sea level). */
  const tileEdge = (R, L) => PI * R / 2 / (1 << L);
  /** The deepest level worth making: where a tile of n cells has cells of about minCell metres. */
  const maxLevel = (R, n, minCell) => clamp(Math.floor(Math.log2(PI * R / 2 / (n * (minCell || 0.7)))), 0, 20);

  /** The tiles to draw from a viewpoint: [[f, L, ix, iy, distance], …], nearest first. cam is the eye (metres, the planet's
   *  centre at 0); opt.agl its height above the ground (so standing on a mountain still gets fine tiles underfoot),
   *  opt.k how many edge-lengths away a tile is before it is split (larger is finer), opt.minLevel and opt.maxLevel the
   *  shallowest and deepest levels. */
  function lodTiles(world, cam, opt) {
    opt = opt || {}; const R = world.R, n = opt.n || 48, k = opt.k || 1.9, top = opt.maxLevel == null ? maxLevel(R, n, opt.minCell) : opt.maxLevel, low = Math.min(top, opt.minLevel || 0);
    const d = Math.hypot(cam[0], cam[1], cam[2]), cx = cam[0] / d, cy = cam[1] / d, cz = cam[2] / d, de = R + Math.max(0.5, opt.agl == null ? d - R : opt.agl);
    const horizon = Math.acos(clamp(R / Math.max(d, R + 0.5), -1, 1)) + Math.acos(R / (R + world.peak * 1.4 + 2)), out = [], c = [0, 0, 0];
    for (let f = 0; f < 6; f++) (function rec(f, L, ix, iy) {
      const size = 2 / (1 << L); faceDir(f, -1 + (ix + 0.5) * size, -1 + (iy + 0.5) * size, c);
      const ang = Math.acos(clamp(c[0] * cx + c[1] * cy + c[2] * cz, -1, 1)), rad = size * 0.64, near = Math.max(0, ang - rad);
      if (near > horizon) return;
      const dist = Math.sqrt(R * R + de * de - 2 * R * de * Math.cos(near));
      if (L < top && (L < low || dist < k * tileEdge(R, L))) { for (let q = 0; q < 4; q++) rec(f, L + 1, ix * 2 + (q & 1), iy * 2 + (q >> 1)); } else out.push([f, L, ix, iy, dist]);
    })(f, 0, 0, 0);
    return out.sort((a, b) => a[4] - b[4]);
  }

  /** The triangles of a tile of n cells with its skirt: (n + 2)² quads over a lattice of (n + 3)² vertices. */
  function tileIndices(n) {
    const g = n + 3, ix = new Uint16Array((g - 1) * (g - 1) * 6); let k = 0;
    for (let j = 0; j < g - 1; j++) for (let i = 0; i < g - 1; i++) { const a = j * g + i, b = a + 1, c = a + g, d = c + 1; ix[k++] = a; ix[k++] = c; ix[k++] = b; ix[k++] = b; ix[k++] = c; ix[k++] = d; }
    return ix;
  }
  const VERT_BYTES = 32;
  /** One tile, ready for the GPU: { key, center [x, y, z] (metres), radius (of a ball round the centre that holds it),
   *  data (ArrayBuffer of (n + 3)² vertices of 32 bytes: position relative to the centre and −height as 4 floats, the
   *  normal as 4 signed bytes, colour and tree cover as 4 unsigned bytes, the shares of the eight GROUNDS as 8 unsigned bytes), min, max (heights) }.
   *  The outer ring of the lattice is the skirt: the edge's own vertices, sunk. The sea is drawn flat at height 0 and the
   *  shader finds the shore from the height, so the shoreline is as sharp as the picture, not as the mesh. */
  function buildTile(world, f, L, ix, iy, n) {
    n = n || 48; const R = world.R, g = n + 3, size = 2 / (1 << L), u0 = -1 + ix * size, v0 = -1 + iy * size, step = size / n, res = tileEdge(R, L) / n;
    const d = [0, 0, 0], P = new Float64Array(g * g * 3), E = new Float32Array(g * g), D = new Float32Array(g * g * 3);
    faceDir(f, u0 + size / 2, v0 + size / 2, d); const cx = d[0] * R, cy = d[1] * R, cz = d[2] * R; let min = Infinity, max = -Infinity, rad = 0;
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      faceDir(f, u0 + (i - 1) * step, v0 + (j - 1) * step, d); const k = j * g + i, e = world.elev(d[0], d[1], d[2], res), r = R + Math.max(e, 0);
      E[k] = e; D[k * 3] = d[0]; D[k * 3 + 1] = d[1]; D[k * 3 + 2] = d[2]; P[k * 3] = d[0] * r - cx; P[k * 3 + 1] = d[1] * r - cy; P[k * 3 + 2] = d[2] * r - cz;
    }
    const data = new ArrayBuffer(g * g * VERT_BYTES), F = new Float32Array(data), I8 = new Int8Array(data), U8 = new Uint8Array(data), skirt = tileEdge(R, L) * 0.1 + 1;
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      const si = clamp(i, 1, n + 1), sj = clamp(j, 1, n + 1), k = sj * g + si, o = j * g + i, edge = si !== i || sj !== j;
      // The normal: across the neighbours on either side (the lattice reaches one cell past the tile for this).
      const a = k - 1, b = k + 1, c = k - g, e2 = k + g, ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[e2 * 3] - P[c * 3], by = P[e2 * 3 + 1] - P[c * 3 + 1], bz = P[e2 * 3 + 2] - P[c * 3 + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const dx = D[k * 3], dy = D[k * 3 + 1], dz = D[k * 3 + 2], l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      let up = nx * dx + ny * dy + nz * dz; if (up < 0) { nx = -nx; ny = -ny; nz = -nz; up = -up; }
      const e = E[k], slope = Math.acos(clamp(up, -1, 1)) * 57.2958, id = world.biome(dx, dy, dz, e, slope, res), B = BIOMES[id], col = id === 'ocean' ? BED : B.rgb, sink = edge ? skirt : 0;
      F[o * 8] = P[k * 3] - dx * sink; F[o * 8 + 1] = P[k * 3 + 1] - dy * sink; F[o * 8 + 2] = P[k * 3 + 2] - dz * sink; F[o * 8 + 3] = id === 'seaice' ? -0.4 : -e;
      const q = o * VERT_BYTES; I8[q + 16] = Math.round(nx * 127); I8[q + 17] = Math.round(ny * 127); I8[q + 18] = Math.round(nz * 127);
      U8[q + 20] = col[0]; U8[q + 21] = col[1]; U8[q + 22] = col[2]; U8[q + 23] = Math.round(B.trees * 255); for (let w = 0; w < 8; w++) U8[q + 24 + w] = Math.round(B.ground[w] * 255);
      if (!edge) { if (e < min) min = e; if (e > max) max = e; const r2 = F[o * 8] * F[o * 8] + F[o * 8 + 1] * F[o * 8 + 1] + F[o * 8 + 2] * F[o * 8 + 2]; if (r2 > rad) rad = r2; }
    }
    return { key: f + '/' + L + '/' + ix + '/' + iy, f, L, ix, iy, center: [cx, cy, cz], radius: Math.sqrt(rad) + skirt, data, min, max };
  }

  /* ------------------------------------------------------------------------------------------------------- the square */
  /** The ground round (lat, lon) laid out flat as a square `size` metres a side, as procworld.js makes its worlds:
   *  { p, form, level, salt, height(x, z), surface, floor, stream, dirAt(x, z), planet: { p, lat, lon }, biome, climate }.
   *  x is east and z south of the point; a spot keeps its true distance and bearing from the centre. The sea, where the
   *  square or the ground round it reaches it, is the level 0; the sea bed is levelled off a few metres down. */
  function patch(world, lat, lon, size) {
    const R = world.R, u = dirOf(lat, lon), fr = frame(u), E = fr.e, Nn = fr.n, out = [0, 0, 0], DEPTH = 9;
    function dirAt(x, z) {
      const dd = Math.hypot(x, z); if (dd < 1e-9) { out[0] = u[0]; out[1] = u[1]; out[2] = u[2]; return out; }
      const a = dd / R, ca = Math.cos(a), sa = Math.sin(a) / dd, tx = E[0] * x - Nn[0] * z, ty = E[1] * x - Nn[1] * z, tz = E[2] * x - Nn[2] * z;
      out[0] = u[0] * ca + tx * sa; out[1] = u[1] * ca + ty * sa; out[2] = u[2] * ca + tz * sa; return out;
    }
    const res = Math.max(0.4, size / 1000 * 0.5);
    function height(x, z) { const d = dirAt(x, z); let e = world.elev(d[0], d[1], d[2], res); if (e < 0) e = -DEPTH * (1 - Math.exp(e / DEPTH)); return e; }
    // Is the sea within reach (the square and the hydrology's halo)? And the middle height of the land.
    let sea = 0, sum = 0, cnt = 0; const reach = size * 0.5 + Math.min(600, Math.max(150, size * 0.6));
    for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) { const x = (i / 39 - 0.5) * 2 * reach, z = (j / 39 - 0.5) * 2 * reach, d = dirAt(x, z), e = world.elev(d[0], d[1], d[2], Math.max(4, reach / 40)); if (e < -0.05) sea++; else if (Math.abs(x) <= size / 2 && Math.abs(z) <= size / 2) { sum += e; cnt++; } }
    const base = cnt ? sum / cnt : 0, c = world.climate(u[0], u[1], u[2], Math.max(0, base), [0, 0]), T = c[0], M = c[1], id = world.biome(u[0], u[1], u[2], Math.max(0.1, base), 0);
    // The engine's biomes are northern ones; the climate here chooses among them: conifer where it is cold, hardwood where
    // it is warm, barrens where it is too cold or too dry for forest, open fields in grass country, peat where cold and wet.
    const open = T < 0.24 ? 0.95 : M < 0.22 ? 0.85 : T < 0.46 && M < 0.27 ? 0.6 : 0;
    const form = { name: BIOMES[id === 'ocean' || id === 'seaice' ? 'beach' : id].name, base, depth: DEPTH, trough: false, cool: clamp((0.56 - T) * 2.2, -0.7, 0.9), expose: open,
      peat: T < 0.48 && M > 0.6 ? 0.12 : M > 0.7 ? 0.05 : 0, fields: !open && T >= 0.46 && M < (T < 0.76 ? 0.36 : 0.47) ? 1.5 : 0 };
    const p = { size, seed: 1 + ((world.p.seed * 7919 + Math.round((lat + 90) * 1000) * 31 + Math.round((lon + 180) * 1000) * 17) % 999983), relief: world.p.relief, water: 0, forest: T < 0.46 ? 'conifer' : T > 0.66 ? 'hardwood' : 'mixed', landform: 'planet' };
    const level = sea ? 0 : null;
    return { p, form, level, salt: !!sea, height, surface: level == null ? height : (x, z) => Math.max(height(x, z), 0), floor: () => 0, stream: () => null, dirAt,
      planet: { p: { ...world.p }, lat, lon }, biome: id, climate: [T, M] };
  }

  /* -------------------------------------------------------------------------------------------------------- pictures */
  /** The colour of the ground at a direction, lit only by its own slope against a light from the upper left: [r, g, b]. */
  function colourAt(world, x, y, z, res) {
    const e = world.elev(x, y, z, res), id = world.biome(x, y, z, e, 0);
    if (id === 'ocean') { const k = clamp(-e / (world.peak * 0.2), 0, 1); return [46 - 30 * k, 104 - 56 * k, 150 - 62 * k, e]; }
    const c = BIOMES[id].rgb; return [c[0], c[1], c[2], e];
  }
  /** The planet as a disc seen from far off, px × px RGBA (clear outside the disc), turned so (lat0, lon0) faces the viewer. */
  function preview(world, px, lat0, lon0) {
    px = px || 256; const img = new Uint8ClampedArray(px * px * 4), fr = frame(dirOf(lat0 || 0, lon0 || 0)), E = fr.e, Nn = fr.n, U = fr.u, res = world.R * 2.4 / px, rr = px * 0.46;
    const share = {}; let land = 0, all = 0, top = 0;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const sx = (i + 0.5 - px / 2) / rr, sy = (px / 2 - j - 0.5) / rr, r2 = sx * sx + sy * sy, k = (j * px + i) * 4;
      if (r2 > 1.14) continue;
      if (r2 > 1) { const a = 1 - (Math.sqrt(r2) - 1) / 0.068; img[k] = 110; img[k + 1] = 170; img[k + 2] = 255; img[k + 3] = 150 * a * a; continue; } // the air, edge on
      const sz = Math.sqrt(1 - r2), x = E[0] * sx + Nn[0] * sy + U[0] * sz, y = E[1] * sx + Nn[1] * sy + U[1] * sz, z = E[2] * sx + Nn[2] * sy + U[2] * sz, c = colourAt(world, x, y, z, res);
      const id = world.biome(x, y, z, c[3], 0); share[id] = (share[id] || 0) + sz; all += sz; if (c[3] > 0) { land += sz; if (c[3] > top) top = c[3]; }
      // Shade: relief from a second sample toward the light, the sun from the upper left, haze toward the limb.
      const hx = x - (E[0] - Nn[0]) * 0.012, hy = y - (E[1] - Nn[1]) * 0.012, hz = z - (E[2] - Nn[2]) * 0.012, hl = Math.hypot(hx, hy, hz), e2 = world.elev(hx / hl, hy / hl, hz / hl, res);
      const rel = c[3] > 0 ? clamp(1 + (Math.max(e2, 0) - c[3]) / world.peak * 2.6, 0.6, 1.35) : 1, sun = clamp(0.3 + 0.9 * (-sx * 0.45 + sy * 0.45 + sz * 0.77), 0.08, 1.15), haze = Math.pow(1 - sz, 2.4) * 0.75, sh = rel * sun;
      img[k] = c[0] * sh * (1 - haze) + 120 * haze * sun; img[k + 1] = c[1] * sh * (1 - haze) + 170 * haze * sun; img[k + 2] = c[2] * sh * (1 - haze) + 240 * haze * sun; img[k + 3] = 255;
    }
    for (const id in share) share[id] /= all;
    return { px, rgba: img, land: all ? land / all : 0, top, share };
  }
  /** Rough facts of the whole planet, from a few thousand points spread evenly: { land (0..1), top (m), share { biome: 0..1 } }. */
  function survey(world, count) {
    count = count || 3000; const share = {}; let land = 0, top = 0, res = world.R / 40;
    for (let i = 0; i < count; i++) { const y = 1 - 2 * (i + 0.5) / count, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = world.elev(x, y, z, res), id = world.biome(x, y, z, e, 0); share[id] = (share[id] || 0) + 1 / count; if (e > 0) { land++; if (e > top) top = e; } }
    return { land: land / count, top, share };
  }

  return { RADII, LIMITS, BIOMES, GROUNDS, VERT_BYTES, normalize, sourceId, parseSource, isPlanet, nameFor, make, latLon, dirOf, frame, faceDir, dirFace, tileEdge, maxLevel, lodTiles, tileIndices, buildTile, patch, preview, survey, makeNoise3, fbm3 };
});
