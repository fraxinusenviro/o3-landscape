/* OZONE — a world made from scratch (procworld.js).
 *
 * The other way to start a project: instead of a square of real LiDAR terrain placed on the map, a landscape that never
 * existed, generated from a seed. Its ground, its lakes or sea, its stream and its biomes are all made here; everything
 * else — hydrology, channels, the forest, paint, earthworks, the studios — then treats it as it treats any terrain.
 *
 * THE GROUND      One function of position, height(x, z) in metres (x east, z south, the square's centre at 0, 0), built
 *                 from seeded gradient noise: broad swells, hills, ridges and incised valleys, with a metre of pit-and-mound
 *                 on top. It has no edge: the same function is asked for the square, for the hydrology's halo round it and
 *                 for the coarse ground drawn out to the horizon (surround.js), so they join exactly. Features are sized in
 *                 metres, not in shares of the square: a larger square shows more country, not the same hills stretched.
 * THE WATER       A landform with standing water has one water level. Ground below it is lake bed (or sea bed), shelving from
 *                 a gentle shore; the hydrology is given the surface flattened at that level and a mask of the water, as
 *                 hydro-flattened LiDAR and a mapped waterbody would give it. The river valley has no lake: its stream is
 *                 handed over as a mapped watercourse and cut by the channel engine like any other.
 * THE BIOMES      Each cell of the paint raster is given a biome from its site: height above the water and distance from it,
 *                 slope and aspect, how hollow or exposed it is, how much ground drains through it, and smooth fields for
 *                 soil, stand history and disturbance. The result is painted with the same biomes the brush paints
 *                 (paint.js), so it can be repainted, erased and undone like any paint.
 * THE PLANTS      A world up to about a kilometre opens with the procedural forest, placed once over the whole square. A
 *                 larger one opens with the plant communities streamed round the viewer (vegapp.js), so its forest is as
 *                 dense as a small one's wherever you stand; beyond their reach the terrain draws the forest as canopy.
 * REPEATABLE      The same settings always give the same world. A project keeps only the settings (they are written into
 *                 the terrain's source id), and the world is generated again when it is opened.
 *
 * It is scenery with the logic of Atlantic Canadian landscapes, not a model of one: nothing here is surveyed or predicted.
 *
 * The first part is a pure core (no DOM), tested in test/procworld.test.js; the second is the start screen's pane. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneProcWorld = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) { let s = seed | 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /** Seeded gradient noise, about −1..1, smooth, repeating every 256 units. */
  function makeNoise(seed) {
    const r = rng(seed), perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) { perm[i] = perm[i + 256] = p[i]; const a = r() * TAU; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
      const a = perm[perm[X] + Y], b = perm[perm[X + 1] + Y], c = perm[perm[X] + Y + 1], d = perm[perm[X + 1] + Y + 1];
      const n00 = gx[a] * xf + gy[a] * yf, n10 = gx[b] * (xf - 1) + gy[b] * yf, n01 = gx[c] * xf + gy[c] * (yf - 1), n11 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
      const top = n00 + (n10 - n00) * u, bot = n01 + (n11 - n01) * u; return (top + (bot - top) * v) * 1.41;
    };
  }
  const fbm = (n, x, y, oct) => { let a = 1, f = 1, s = 0, t = 0; for (let o = 0; o < oct; o++) { s += a * n(x * f + o * 17.3, y * f - o * 9.1); t += a; a *= 0.5; f *= 2.03; } return s / t; };
  const ridged = (n, x, y, oct) => { let a = 1, f = 1, s = 0, t = 0; for (let o = 0; o < oct; o++) { const v = 1 - Math.abs(n(x * f - o * 11.7, y * f + o * 23.9)); s += a * v * v; t += a; a *= 0.5; f *= 2.1; } return s / t; };

  /* ------------------------------------------------------------------------------------------------ the landforms */
  // Amplitudes in metres at relief 1. water: the level, as metres from `base` (null: no standing water); span: how far the
  // Water setting moves it. cool, expose, peat, fields: how the biome rules lean (colder, barer, wetter, more farmed).
  const LANDFORMS = {
    hills: { name: 'Acadian hills', blurb: 'Rolling forested uplands cut by small valleys, with a lake or two in the lowest ground.',
      base: 120, broad: 44, hill: 78, ridge: 0, valley: 20, water: -27, span: 10, depth: 5, cool: 0, expose: 0, peat: 0, fields: 0.25 },
    lakes: { name: 'Lake country', blurb: 'Low drumlin hills and many lakes: shores, marshes, fens and swamps between wooded rises.',
      base: 60, broad: 26, hill: 34, ridge: 0, valley: 0, water: -3.2, span: 5, depth: 5, cool: 0.05, expose: 0, peat: 0.08, fields: 0.1 },
    valley: { name: 'River valley', blurb: 'A stream winding down a flat-floored intervale between steep wooded sides: floodplain forest, meadows, old fields.',
      base: 110, broad: 36, hill: 70, ridge: 0, valley: 0, water: null, span: 0, depth: 0, cool: -0.15, expose: 0, peat: 0, fields: 0.8, trough: true },
    coast: { name: 'Coast', blurb: 'Sea on one side: beaches, dunes, salt marsh, headlands and wind-clipped spruce, rising inland to forest.',
      base: 2, broad: 16, hill: 34, ridge: 0, valley: 0, water: 0, span: 3, depth: 7, cool: 0.22, expose: 0.25, peat: 0.04, fields: 0.15, salt: true, tilt: 15 },
    highland: { name: 'Highland barrens', blurb: 'A high plateau of rocky knolls, heath and lichen barrens, stunted conifers and small tarns.',
      base: 380, broad: 30, hill: 36, ridge: 52, valley: 0, water: -15, span: 8, depth: 4, cool: 0.6, expose: 0.6, peat: 0.1, fields: 0 },
    peatland: { name: 'Bog and barrens', blurb: 'Nearly flat, wet ground: open bog with pools, fens, treed swamp and low islands of spruce.',
      base: 40, broad: 9, hill: 8, ridge: 0, valley: 0, water: -1.9, span: 2, depth: 2.5, cool: 0.2, expose: 0.05, peat: 0.24, fields: 0 },
  };
  /* A SITE is ground with no country in it: `flat` is the Scene Designer's empty scene (sceneobjects.js) — level ground at one
   * height, no water, no stream, and no biomes laid out, to be built up by hand. It is kept apart from LANDFORMS so the
   * world maker's pane, its previews and the island builder never offer it; its source id is `proc:flat:<seed>:1:0:mixed`. */
  const SITES = { flat: { name: 'Empty flat site', blurb: 'Level ground with nothing on it: a scene to build by hand.', base: 20, broad: 0, hill: 0, ridge: 0, valley: 0, water: null, span: 0, depth: 0, cool: 0, expose: 0, peat: 0, fields: 0, flat: true },
    // The Scene Editor's second ground (sceneeditor.js): the same empty site with low swells, a metre or two high, and nothing else.
    gentle: { name: 'Empty rolling site', blurb: 'Gently rolling ground with nothing on it: a scene to build by hand.', base: 20, broad: 0, hill: 0, ridge: 0, valley: 0, water: null, span: 0, depth: 0, cool: 0, expose: 0, peat: 0, fields: 0, flat: true, swell: 1.6 } };
  const formOf = (k) => LANDFORMS[k] || SITES[k] || null, isFlat = (p) => !!(p && !p.island && SITES[p.landform]);
  const FORESTS = { mixed: ['Acadian mix', 0], conifer: ['More conifer', 0.45], hardwood: ['More hardwood', -0.45] };
  /* THE EXTENT. A square, this many metres a side. The engine sets the bounds: the drawn surface is at most about a thousand
   * nodes a side, so its cell is the side / 1000 (1 m up to 1 km, 2 m at 2 km, 4 m at 4 km; under a metre below 256 m); the analysis and paint rasters
   * are 257 and 256 a side (2 m cells at 500 m, 16 m at 4 km). Past 4 km a paint cell is wider than a small stream's valley. */
  const SIZES = [250, 500, 1000, 2000, 4000], LIMITS = { min: 100, max: 4000 };
  const nodesFor = (size) => clamp(Math.round(size) + 1, 257, 1001), cellFor = (size) => size / (nodesFor(size) - 1);

  /** Settings made whole: { seed, size, landform, relief, water, forest }. */
  function normalize(p) {
    p = p || {};
    return { ...(p.island ? { island: typeof OzoneIsland !== 'undefined' ? OzoneIsland.settings(p.island) : p.island } : {}), seed: (Math.abs(Math.round(Number(p.seed))) || 1) % 1000000, size: Math.round(clamp(Number(p.size) || 1000, LIMITS.min, LIMITS.max)), landform: formOf(p.landform) ? p.landform : 'hills',
      relief: Math.round(clamp(Number(p.relief) || 1, 0.4, 2) * 20) / 20, water: Math.round(clamp(Number(p.water) || 0, -1, 1) * 10) / 10, forest: FORESTS[p.forest] ? p.forest : 'mixed' };
  }
  /** The terrain's source id: every setting but the size, which the terrain key carries beside it. */
  const sourceId = (p) => {
    p = normalize(p);
    if (p.island) return ['proc','island','v1',p.seed,p.relief,p.forest,OzoneIsland.encode(p.island)].join(':');
    return `proc:${p.landform}:${p.seed}:${p.relief}:${p.water}:${p.forest}`; };
  function parseSource(s, size) {
    const island = /^proc:island:v1:(\d+):([\d.]+):([a-z]+):([a-z0-9:-]+)$/.exec(s);
    if (island && typeof OzoneIsland !== 'undefined') return normalize({size,seed:island[1],relief:island[2],forest:island[3],island:OzoneIsland.decode(island[4])});
    const m = /^proc:([a-z]+):(\d+):([\d.]+):(-?[\d.]+):([a-z]+)$/.exec(String(s || '')); return m && formOf(m[1]) ? normalize({ landform: m[1], seed: +m[2], relief: +m[3], water: +m[4], forest: m[5], size }) : null; }
  const isProc = (s) => /^proc:/.test(String(s || ''));

  /** A name for a world that has none, the same for the same seed. */
  function nameFor(p) {
    p = normalize(p); const r = rng(p.seed * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)];
    const first = pick(['Tamarack', 'Loon', 'Heron', 'Raven', 'Otter', 'Cedar', 'Birch', 'Granite', 'Fox', 'Osprey', 'Marten', 'Juniper', 'Alder', 'Lynx', 'Hemlock', 'Cranberry', 'Sable', 'Kestrel', 'Spruce', 'Moose', 'Sorrel', 'Wren']);
    if (p.island) return first + (p.island.city?' Harbour':' Island');
    if (SITES[p.landform]) return 'Empty scene';
    const last = pick({ hills: ['Hills', 'Ridge', 'Hollow', 'Uplands'], lakes: ['Lakes', 'Lake', 'Ponds', 'Narrows'], valley: ['Valley', 'Intervale', 'Brook', 'Meadows'], coast: ['Cove', 'Head', 'Harbour', 'Shore'], highland: ['Barrens', 'Plateau', 'Highlands', 'Tarns'], peatland: ['Bog', 'Barrens', 'Flats', 'Heath'] }[p.landform]);
    return first + ' ' + last;
  }

  /** The world of these settings: { p, form, level, salt, height(x, z), surface(x, z), floor(x, z), stream(reach) }.
   *  height is the ground (lake bed included); surface is the ground with the water lying flat on it. */
  function make(params) {
    const p = normalize(params), F = formOf(p.landform), R = p.relief, s0 = p.seed * 131 + 7;
    const nW1 = makeNoise(s0 + 1), nW2 = makeNoise(s0 + 2), nB = makeNoise(s0 + 3), nH = makeNoise(s0 + 4), nR = makeNoise(s0 + 5), nV = makeNoise(s0 + 6), nM = makeNoise(s0 + 7), nm = makeNoise(s0 + 8);
    const r = rng(s0), th = r() * TAU, ct = Math.cos(th), st = Math.sin(th), ph = [r() * TAU, r() * TAU, r() * TAU, r() * TAU], ox = r() * 4000, oz = r() * 4000;
    const level = F.water == null ? null : F.base + F.water + p.water * F.span;
    // The upland everywhere: swells, hills, ridges, valleys.
    function upland(x, z) {
      const wx = x + ox + 150 * nW1(x / 900, z / 900), wz = z + oz + 150 * nW2(x / 900 + 31.7, z / 900 - 12.4);
      let h = F.broad * fbm(nB, wx / 2600, wz / 2600, 3) + F.hill * fbm(nH, wx / 620, wz / 620, 5);
      if (F.ridge) h += F.ridge * (ridged(nR, wx / 1100, wz / 1100, 4) - 0.55);
      if (F.valley) { const v = Math.abs(nV(wx / 1500, wz / 1500)); h -= F.valley * (1 - sstep(0, 0.2, v)); }
      return h * R;
    }
    const micro = (x, z) => 1.1 * fbm(nM, x / 45, z / 45, 2) + 0.26 * fbm(nm, x / 9, z / 9, 2);
    // The river valley: along = distance down the valley, across = distance from its axis.
    const along = (x, z) => x * ct + z * st, across = (x, z) => -x * st + z * ct;
    const axis = (a) => 170 * Math.sin(a / 820 + ph[0]) + 60 * Math.sin(a / 310 + ph[1]);
    const half = (a) => 115 + 45 * Math.sin(a / 1300 + ph[2]);
    const floorZ = (a) => F.base - 42 * R - 22 * Math.tanh(a / 4500);
    const thalweg = (a) => axis(a) + half(a) * 0.5 * Math.sin(a / 150 + ph[3]);
    function height(x, z) {
      let h;
      if (F.trough) {
        const a = along(x, z), c = across(x, z), dv = Math.abs(c - axis(a)), hw = half(a), side = sstep(hw, hw + 430, dv), fz = floorZ(a), up = Math.max(F.base + upland(x, z), fz + 3);
        h = fz + (up - fz) * Math.pow(side, 1.25) + micro(x, z) * (0.3 + 0.7 * side) - 0.9 * Math.exp(-Math.pow((c - thalweg(a)) / 11, 2)) * (1 - side);
      } else {
        h = F.base + upland(x, z);
        if (F.tilt) h -= F.tilt * R * Math.tanh(along(x, z) / 450);
        if (level != null) {
          // A gentle shore: the first metres above and below the water are laid back; the bed levels off at its depth.
          const d = h - level, k = 0.3 + 0.7 * sstep(0, 4.5, Math.abs(d)); let e = d * k;
          if (e < 0) e = -F.depth * (1 - Math.exp(e / F.depth));
          h = level + e + micro(x, z) * (0.25 + 0.75 * sstep(0, 3, Math.abs(e)));
        } else h += micro(x, z);
      }
      return h;
    }
    if (F.flat) { // an empty scene: one height (or low swells about it), nothing else
      const flat = F.swell ? (x, z) => F.base + F.swell * R * (fbm(nH, (x + ox) / 160, (z + oz) / 160, 3) + 0.35 * fbm(nM, (x + ox) / 55, (z + oz) / 55, 2)) : () => F.base;
      return { p, form: F, level: null, salt: false, height: flat, surface: flat, floor: () => 0, stream: () => null }; }
    const surface = level == null ? height : (x, z) => Math.max(height(x, z), level);
    const floor = F.trough ? (x, z) => { const a = along(x, z), hw = half(a); return 1 - sstep(hw, hw + 430, Math.abs(across(x, z) - axis(a))); } : () => 0;
    /** The stream of the river valley as a line of [x, z], out to `reach` metres from the centre (null elsewhere). */
    function stream(reach) { if (!F.trough) return null; const pts = []; for (let a = -reach; a <= reach; a += 4) { const c = thalweg(a); pts.push([a * ct - c * st, a * st + c * ct]); } return pts; }
    return { p, form: F, level, salt: !!F.salt, height, surface, floor, stream };
  }
  /** n × n samples of fn over a square of `size` metres, at its nodes (row 0 north), set out `pad` nodes past each edge. */
  function grid(fn, n, size, pad) {
    pad = pad || 0; const m = n + 2 * pad, out = new Float32Array(m * m), c = size / (n - 1);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out[j * m + i] = fn((i - pad) * c - size / 2, (j - pad) * c - size / 2);
    return out;
  }

  /** What the rivers bring in from beyond a hydrology window NH cells a side, `cell` metres apart, centred on the square: for
   *  each line (of [x, z], downstream, carrying `area`, each point's drained area in m², as a planet's streams do), its first
   *  cell inside the window and the area known there, over `weight` (the planet's area is weighted by the climate's wetness:
   *  its weight here makes it plain m² again): [{ k, a, id }], hydrology.js's inflow (it adds only what the window lacks). */
  function inflowFor(lines, NH, cell, weight) {
    const out = [], c = (NH - 1) / 2, wt = weight > 0 ? weight : 1;
    for (const ln of lines) { if (!ln.area || ln.length < 2) continue; const cellOf = (q) => { const i = Math.round(q[0] / cell + c), j = Math.round(q[1] / cell + c); return i >= 0 && j >= 0 && i < NH && j < NH ? j * NH + i : -1; };
      for (let q = 0; q < ln.length; q++) { const k = cellOf(ln[q]); if (k >= 0) { out.push({ k, a: ln.area[q] / wt, id: ln.id }); break; } } }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------ the biomes */
  // The biomes used (ids are paint.js's), each with a natural colour for the preview, whether it is a forest (a forest has
  // a stand age) and the crown closure or cover it is painted at.
  const BIOMES = {
    sprucefir: [[42, 74, 52], 1, 0.9], mixedwood: [[62, 96, 50], 1, 0.85], hardwood: [[92, 122, 48], 1, 0.85], hemlock: [[36, 66, 58], 1, 0.9], pine: [[70, 98, 60], 1, 0.7], redpine: [[78, 96, 56], 1, 0.7],
    jackpine: [[98, 108, 62], 1, 0.55], birch: [[122, 142, 62], 1, 0.75], swamp: [[58, 78, 66], 1, 0.6], floodplain: [[84, 124, 66], 1, 0.8], krummholz: [[50, 76, 58], 1, 0.9], burnt: [[70, 62, 56], 1, 0.6],
    bog: [[136, 108, 84], 0, 0.8], fen: [[128, 146, 88], 0, 0.8], marsh: [[112, 150, 104], 0, 0.8], sedgemeadow: [[156, 162, 96], 0, 0.8], thicket: [[110, 132, 66], 0, 0.8], regen: [[150, 146, 94], 0, 0.8],
    meadow: [[168, 176, 100], 0, 0.8], wildflower: [[184, 168, 128], 0, 0.8], pasture: [[150, 182, 96], 0, 0.8], blueberry: [[136, 96, 104], 0, 0.8], barren: [[146, 122, 96], 0, 0.8], lichen: [[190, 192, 170], 0, 0.8],
    outcrop: [[134, 132, 128], 0, 0.8], saltmarsh: [[150, 160, 92], 0, 0.8], mudflat: [[120, 104, 88], 0, 0.8], sandbeach: [[224, 208, 160], 0, 0.8], gravelbeach: [[168, 162, 150], 0, 0.8], cobblebeach: [[142, 134, 122], 0, 0.8], dune: [[214, 200, 140], 0, 0.8],
    // Laid out only on a square landed from a planet (planet.js's LANDED), which brings the globe's biomes with it.
    desert: [[206, 178, 126], 0, 0.8], tundra: [[134, 132, 100], 0, 0.8], drygrass: [[160, 150, 90], 0, 0.8], bare: [[150, 146, 140], 0, 0.8],
    wavecut: [[97, 100, 97], 0, 0.9],
    // 1.88: farmland and more desert, for the island's biome mix (and planet squares). After the rest: an island keeps its codes.
    hayfield: [[150, 176, 84], 0, 0.8], rowcrop: [[104, 138, 62], 0, 0.8], corn: [[78, 122, 46], 0, 0.8], grain: [[214, 186, 104], 0, 0.8], plowed: [[122, 92, 66], 0, 0.8],
    fallow: [[160, 150, 98], 0, 0.8], orchard: [[110, 150, 70], 1, 0.8], vineyard: [[112, 122, 72], 0, 0.8], erg: [[232, 200, 140], 0, 0.8], reg: [[164, 136, 104], 0, 0.8],
    desertscrub: [[176, 166, 124], 0, 0.8],
  };
  const LABELS = { sprucefir: 'Spruce–fir forest', mixedwood: 'Acadian mixedwood', hardwood: 'Tolerant hardwood', hemlock: 'Hemlock grove', pine: 'White pine', redpine: 'Red pine', jackpine: 'Jack pine', birch: 'Young birch and maple', swamp: 'Treed swamp', floodplain: 'Floodplain forest', krummholz: 'Coastal krummholz', burnt: 'Burnt forest',
    bog: 'Open bog', fen: 'Fen', marsh: 'Marsh', sedgemeadow: 'Sedge meadow', thicket: 'Alder thicket', regen: 'Regenerating cut', meadow: 'Meadow', wildflower: 'Wildflower meadow', pasture: 'Pasture', blueberry: 'Blueberry field', barren: 'Heath barren', lichen: 'Lichen barren',
    outcrop: 'Rock outcrop', wavecut: 'Wave-cut shore', saltmarsh: 'Salt marsh', mudflat: 'Mudflat', sandbeach: 'Sand beach', gravelbeach: 'Gravel beach', cobblebeach: 'Cobble beach', dune: 'Sand dune', desert: 'Desert', tundra: 'Tundra', drygrass: 'Dry grassland', bare: 'Bare ground',
    hayfield: 'Hayfield', rowcrop: 'Row crops', corn: 'Corn', grain: 'Grain field', plowed: 'Plowed field', fallow: 'Fallow field', orchard: 'Orchard', vineyard: 'Vineyard',
    erg: 'Sand sea (erg)', reg: 'Stony desert', desertscrub: 'Desert scrub' };

  /* ------------------------------------------------------------------------------------------- the biome mix (1.88)
   * A generated place's biomes come from its site (above, and island.js). A MIX overrides how much of the land each takes:
   * a list of [biome id, percent of the land], biomes left out removed, biomes added that the site never makes. It is met
   * by giving every biome of the mix a score at every cell — its own biome as the site made it, how well the site suits it
   * (NICHE: weights on the cell's wetness, dryness, height, steepness and nearness to the coast, each 0..1), and patches of
   * its own (farmland in rectangular fields) — plus an offset per biome, fitted on a sample of cells so each biome's share of
   * the land comes out at its percentage; every cell then takes the biome scoring highest. A mix as the site made it gives
   * back nearly the same map. Percentages are of the land, and need not add up to 100: they are scaled to. */
  const NICHE = {
    sprucefir: { high: 0.5, wet: 0.2 }, mixedwood: {}, hardwood: { high: -0.2, dry: 0.2 }, hemlock: { steep: 0.6, wet: 0.3 }, pine: { dry: 1 }, redpine: { dry: 0.8 }, jackpine: { dry: 1.2, high: 0.3 },
    birch: {}, swamp: { wet: 1.6, steep: -1 }, floodplain: { wet: 1.2, steep: -1, high: -0.8 }, krummholz: { coast: 1.4, high: 0.4 }, burnt: { dry: 0.6 },
    bog: { wet: 1.6, steep: -1.5 }, fen: { wet: 1.8, steep: -1.5 }, marsh: { wet: 2, steep: -1.5, high: -0.8 }, sedgemeadow: { wet: 1.4, steep: -1 }, thicket: { wet: 0.8 }, regen: {},
    meadow: { steep: -0.5 }, wildflower: { steep: -0.4, dry: 0.3 }, pasture: { steep: -1, high: -0.5 }, blueberry: { dry: 0.6, steep: -0.4 }, barren: { high: 0.8, dry: 0.4 }, lichen: { high: 1, dry: 0.6 },
    outcrop: { steep: 2, high: 0.6 }, saltmarsh: { coast: 2, high: -1.5, steep: -1 }, mudflat: { coast: 2.2, high: -1.6, steep: -1 }, sandbeach: { coast: 2.5, high: -1.5 }, gravelbeach: { coast: 2.4, high: -1.2 },
    cobblebeach: { coast: 2.4, steep: 0.5 }, dune: { coast: 2, dry: 0.6, high: -1 }, wavecut: { coast: 2.6, steep: 1 }, desert: { dry: 1.6, wet: -1.2, steep: -0.3 }, tundra: { high: 1.2 }, drygrass: { dry: 1.2, wet: -0.6 },
    bare: { steep: 0.6, dry: 0.6 }, hayfield: { steep: -1.4, wet: -0.4, high: -0.5 }, rowcrop: { steep: -1.8, wet: -0.8, high: -0.6 }, corn: { steep: -1.8, wet: -0.6, high: -0.7 }, grain: { steep: -1.6, dry: 0.5, wet: -0.8 },
    plowed: { steep: -1.8, wet: -0.6 }, fallow: { steep: -1.2 }, orchard: { steep: -0.6, wet: -1, dry: 0.3 }, vineyard: { steep: 0.3, dry: 0.8, wet: -1.2, high: -0.3 },
    erg: { dry: 2, wet: -1.6, steep: -0.6 }, reg: { dry: 1.6, wet: -1.2 }, desertscrub: { dry: 1.4, wet: -1 },
  };
  const FARM = new Set(['hayfield', 'rowcrop', 'corn', 'grain', 'plowed', 'fallow', 'orchard', 'vineyard', 'pasture']);
  const MIX_MAX = 32;
  /** A mix as kept: [[id, percent 0..100 (one decimal)]] of known ids (`known`: an object with them as keys), none twice, none at 0; null if empty. */
  function normalizeMix(m, known) {
    if (typeof m === 'string') m = decodeMix(m); if (!Array.isArray(m)) return null; const out = [], seen = new Set();
    for (const e of m) { const id = Array.isArray(e) ? e[0] : e && e.id, v = Math.round(clamp(Number(Array.isArray(e) ? e[1] : e && e.pct) || 0, 0, 100) * 10) / 10;
      if (!known[id] || seen.has(id) || !(v > 0)) continue; seen.add(id); out.push([id, v]); if (out.length >= MIX_MAX) break; }
    return out.length ? out : null;
  }
  /** As written into a source id: 'm' then id and percent (tenths), joined by '-' — letters, digits and '-' only. */
  const encodeMix = (m) => 'm' + m.map(([b, v]) => b + Math.round(v * 10)).join('-');
  function decodeMix(s) { s = String(s || ''); if (s[0] !== 'm') return null; const out = []; for (const t of s.slice(1).split('-')) { const q = /^([a-z]+)(\d+)$/.exec(t); if (q) out.push([q[1], +q[2] / 10]); } return out.length ? out : null; }
  const hashId = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  /** How well a site suits biome id: f = [wet, dry, high, steep, coast], each 0..1. `niche`: a table like NICHE. */
  const FEAT = ['wet', 'dry', 'high', 'steep', 'coast', 'warm'];
  function affinity(niche, id, f) { const w = niche[id]; if (!w) return 0; let a = 0; for (let i = 0; i < FEAT.length; i++) { const k = w[FEAT[i]]; if (k) a += k * (f[i] || 0); } return a; }
  /** Offsets for the mix's K biomes so that, over the N sample rows of `score` (N × K, each row a cell's scores), the cells
   *  taking each biome (the highest score plus offset) come to the shares `target` (summing to 1). The best offsets met are kept. */
  function fitMix(score, N, K, target) {
    const off = new Float64Array(K), cnt = new Float64Array(K), best = new Float64Array(K); let bestErr = Infinity;
    for (let it = 0; it < 90; it++) {
      cnt.fill(0);
      for (let n = 0, o = 0; n < N; n++, o += K) { let bi = 0, bv = -Infinity; for (let b = 0; b < K; b++) { const v = score[o + b] + off[b]; if (v > bv) { bv = v; bi = b; } } cnt[bi]++; }
      let err = 0; for (let b = 0; b < K; b++) err += Math.abs(cnt[b] / N - target[b]);
      if (err < bestErr) { bestErr = err; best.set(off); } if (err < 0.004) break;
      const damp = it < 30 ? 0.6 : it < 60 ? 0.3 : 0.15;
      for (let b = 0; b < K; b++) off[b] += damp * Math.log((target[b] + 0.003) / (cnt[b] / N + 0.003));
    }
    return best;
  }
  /** A field's own random number (0..1) for biome hash h at a cell of a rectangular grid of fields. */
  const fieldRand = (h, i, j) => { let k = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801) ^ Math.imul(h, 2246822519); k = Math.imul(k ^ (k >>> 16), 0x7feb352d); k = Math.imul(k ^ (k >>> 15), 0x846ca68b); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  const MIX = { NICHE, FARM, FEAT, normalizeMix, encodeMix, decodeMix, hashId, affinity, fitMix, fieldRand, MAX: MIX_MAX };

  /** The biome of every cell of an n × n raster over the square (cell centres, row 0 north), as paint.js keeps paint:
   *  { n, grid (0 = water, else an index into brushes, from 1), brushes [{ b, d, a }], share { id: 0..1 }, water 0..1, min, max }. */
  function biomes(world, n) {
    n = n || 256; const p = world.p, F = world.form, size = p.size, cell = size / n, N2 = n * n, L = world.level, s0 = p.seed * 977 + 5;
    const nStand = makeNoise(s0 + 1), nPeat = makeNoise(s0 + 2), nDist = makeNoise(s0 + 3), nSoil = makeNoise(s0 + 4), nShore = makeNoise(s0 + 5), nField = makeNoise(s0 + 6), nAge = makeNoise(s0 + 7), nWet = makeNoise(s0 + 8);
    const X = (i) => (i + 0.5) * cell - size / 2, e = new Float32Array(N2); let min = Infinity, max = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h = world.height(X(i), X(j)); e[j * n + i] = h; if (h < min) min = h; if (h > max) max = h; }
    const at = (i, j) => e[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
    // Water, and the distance from it.
    const wet = new Uint8Array(N2), dw = new Float32Array(N2).fill(1e9); let wn = 0;
    if (L != null) for (let k = 0; k < N2; k++) if (e[k] < L - 0.04) { wet[k] = 1; dw[k] = 0; wn++; }
    if (wn) for (let pass = 0; pass < 2; pass++) for (let q = 0; q < N2; q++) { const k = pass ? N2 - 1 - q : q; if (!dw[k]) continue; const i = k % n, j = (k / n) | 0, s = pass ? 1 : -1;
      for (const [di, dj, c] of [[s, 0, 1], [0, s, 1], [s, s, 1.414], [-s, s, 1.414]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const v = dw[b * n + a] + c * cell; if (v < dw[k]) dw[k] = v; } }
    // Topographic position: the ground less its mean within about 55 m (negative in a hollow, positive on a knoll).
    const rT = clamp(Math.round(55 / cell), 2, 40), I = new Float64Array((n + 1) * (n + 1));
    for (let j = 0; j < n; j++) { let row = 0; for (let i = 0; i < n; i++) { row += e[j * n + i]; I[(j + 1) * (n + 1) + i + 1] = I[j * (n + 1) + i + 1] + row; } }
    const tpi = (i, j) => { const a = Math.max(0, i - rT), b = Math.max(0, j - rT), c = Math.min(n, i + rT + 1), d = Math.min(n, j + rT + 1); return e[j * n + i] - (I[d * (n + 1) + c] - I[b * (n + 1) + c] - I[d * (n + 1) + a] + I[b * (n + 1) + a]) / ((c - a) * (d - b)); };
    // How much ground drains through each cell (m²): every cell passes what it has gathered to its steepest lower neighbour.
    const acc = new Float32Array(N2).fill(cell * cell), order = new Uint32Array(N2); for (let k = 0; k < N2; k++) order[k] = k; order.sort((a, b) => e[b] - e[a]);
    for (let q = 0; q < N2; q++) { const k = order[q]; if (wet[k]) continue; const i = k % n, j = (k / n) | 0; let best = 0, bk = -1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const s = (e[k] - e[b * n + a]) / (di && dj ? 1.414 : 1); if (s > best) { best = s; bk = b * n + a; } }
      if (bk >= 0) acc[bk] += acc[k]; }
    const cool0 = F.cool + FORESTS[p.forest][1], out = new Uint8Array(N2), ids = [], index = new Map();
    const use = (b, d, a) => { const key = b + '|' + d + '|' + a; let v = index.get(key); if (!v) { ids.push({ b, d, a }); v = ids.length; index.set(key, v); } return v; };
    const f2 = (nz, x, z, w) => fbm(nz, x / w, z / w, 2) * 1.9; // a smooth field of about that wavelength, roughly −1..1
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (wet[k]) continue;
      const x = X(i), z = X(j), h = e[k], gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell), slope = Math.atan(Math.hypot(gx, gz)) * 57.2958;
      const north = slope > 1.5 ? -gz / (Math.hypot(gx, gz) + 1e-6) : 0; // 1 where the ground falls to the north
      const tp = tpi(i, j), d = L == null ? 1e9 : h - L, near = dw[k], flow = clamp(Math.log10(acc[k] / 2500) / 1.7, 0, 1), fl = world.floor(x, z);
      const stand = f2(nStand, x, z, 300), peat = f2(nPeat, x, z, 420), dist = f2(nDist, x, z, 640), soil = f2(nSoil, x, z, 360), shore = f2(nShore, x, z, 200), field = f2(nField, x, z, 520), age = f2(nAge, x, z, 480);
      // Wetness, 0..1: hollows, ground near the water's level, drainage lines and flat ground are wet; slopes and knolls dry.
      const m = clamp(0.36 - tp / 7 + (L == null ? 0 : 0.34 * Math.exp(-Math.max(0, d) / 3.5)) + 0.34 * flow + 0.3 * fl * (1 - sstep(0, 5, slope)) + 0.14 * f2(nWet, x, z, 240) + F.peat * 1.5 - slope / 34 + (slope < 1.2 ? 0.1 : 0), 0, 1);
      const expo = tp / 5 + F.expose + (h - (F.base + (F.trough ? 0 : 0))) / (150 * p.relief) * 0.25;
      let b = null;
      if (world.salt) {
        const sheltered = shore > 0.05 && slope < 3.5;
        if (d < 4.5 && near < 55 && slope > 10 && shore < 0.12) b = 'wavecut';
        else if (d < 0.3 && slope < 3 && shore > -0.15) b = 'mudflat';
        else if (d < 1.0 && sheltered) b = 'saltmarsh';
        else if (d < 1.5) b = slope > 7 || shore < -0.55 ? 'cobblebeach' : shore < -0.25 ? 'gravelbeach' : shore < 0.05 ? 'sandbeach' : 'saltmarsh';
        else if (d < 4 && near < 80 && shore < 0.1 && shore > -0.3 && slope < 12) b = 'dune';
        else if (near < 90 + 50 * stand && d < 22) b = slope > 20 || soil > 0.55 ? 'outcrop' : expo > 0.75 && soil > 0 ? 'barren' : 'krummholz';
      } else if (L != null) {
        if (d < 0.3 && slope < 5) b = shore > 0.5 ? 'sandbeach' : shore < -0.62 ? 'cobblebeach' : 'marsh';
        else if (d < 0.85 && slope < 4 && near < 45) b = peat > 0.25 ? 'fen' : stand > 0.2 ? 'sedgemeadow' : stand < -0.35 ? 'thicket' : 'marsh';
      }
      if (!b && (slope > 31 || (slope > 23 && soil > 0.15))) b = 'outcrop';
      // Wet ground: peat where it is flat and stays wet, swamp and meadow round it, alder along the drains.
      if (!b && m > 0.8 && slope < 2.6) b = peat > 0.05 ? 'bog' : peat < -0.4 ? 'fen' : stand > 0.35 ? 'sedgemeadow' : 'swamp';
      if (!b && m > 0.67 && slope < 5) b = fl > 0.6 ? (field > 0.1 ? 'sedgemeadow' : 'floodplain') : flow > 0.55 ? 'thicket' : peat > 0.5 ? 'bog' : stand > 0.5 ? 'sedgemeadow' : 'swamp';
      if (!b && flow > 0.62 && slope < 9) b = fl > 0.5 ? 'floodplain' : 'thicket';
      // The valley floor: intervale forest, hay meadows and pasture.
      if (!b && fl > 0.72 && slope < 6) b = field > 0.25 ? 'meadow' : field > 0 ? 'pasture' : field < -0.45 ? 'wildflower' : 'floodplain';
      // Bare and thin ground: knolls and plateaux with little soil.
      if (!b && expo > 0.95 && soil > -0.1) b = soil > 0.6 || slope > 16 ? 'outcrop' : stand > 0.15 ? 'lichen' : 'barren';
      if (!b && expo > 0.55 && soil > 0.3 && m < 0.5) b = stand > 0.3 ? 'barren' : stand < -0.3 ? 'lichen' : 'jackpine';
      // Disturbance and farmed ground.
      if (!b && dist > 0.7 && slope < 15) b = dist > 0.8 ? 'regen' : 'birch';
      if (!b && dist < -0.8 && m < 0.55) b = 'burnt';
      if (!b && F.fields && field > 1.02 - F.fields * 0.5 && slope < 9 && m < 0.6 && expo < 0.5) b = stand > 0.4 ? 'wildflower' : stand < -0.45 ? 'blueberry' : soil > 0.2 ? 'pasture' : 'meadow';
      // Forest by site: cold and north-facing ground to spruce and fir, warm slopes to hardwood, ravines to hemlock, dry sand to pine.
      if (!b) {
        const cool = cool0 + (h - F.base) / (110 * p.relief) + north * 0.22 + stand * 0.28 + (m - 0.4) * 0.3;
        if (m > 0.5 && tp < -1.2 && slope > 7 && cool < 0.6) b = 'hemlock';
        else if (soil > 0.5 && m < 0.42 && slope < 12) b = stand > 0.25 ? 'redpine' : 'pine';
        else if (cool > 0.34) b = 'sprucefir';
        else if (cool < -0.24) b = 'hardwood';
        else b = 'mixedwood';
      }
      const B = BIOMES[b]; out[k] = use(b, B[2], B[1] && b !== 'krummholz' && b !== 'burnt' ? (age > 0.45 ? 'old' : age < -0.5 ? 'young' : 'mature') : 'mature');
    }
    // Tidy: a cell that most of its neighbours disagree with takes their biome, so nothing is left as speckle.
    for (let pass = 0; pass < 2; pass++) { const src = out.slice(), cnt = new Uint16Array(ids.length + 1);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (!src[k]) continue; let best = 0, bv = 0; const seen = [];
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const v = src[b * n + a]; if (!v) continue; if (!cnt[v]) seen.push(v); if (++cnt[v] > best) { best = cnt[v]; bv = v; } }
        if (bv !== src[k] && best >= 5) out[k] = bv; for (const v of seen) cnt[v] = 0; } }
    const share = {}; for (let k = 0; k < N2; k++) if (out[k]) { const b = ids[out[k] - 1].b; share[b] = (share[b] || 0) + 1 / N2; }
    return { n, grid: out, brushes: ids, share, water: wn / N2, min, max };
  }

  /** A picture of the square from above, px × px RGBA: the biomes in natural colours under hill shading, the water by depth. */
  function preview(world, px) {
    px = px || 192; const B = biomes(world, px), size = world.p.size, cell = size / px, img = new Uint8ClampedArray(px * px * 4), L = world.level;
    const e = new Float32Array(px * px); for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) e[j * px + i] = world.height((i + 0.5) * cell - size / 2, (j + 0.5) * cell - size / 2);
    const at = (i, j) => { const v = e[clamp(j, 0, px - 1) * px + clamp(i, 0, px - 1)]; return L != null && v < L ? L : v; };
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const k = j * px + i, v = B.grid[k]; let c;
      if (!v) { const dep = clamp((L - e[k]) / (world.form.depth || 4), 0, 1); c = world.salt ? [70 - 34 * dep, 124 - 44 * dep, 146 - 36 * dep] : [74 - 36 * dep, 116 - 44 * dep, 136 - 40 * dep]; }
      else c = BIOMES[B.brushes[v - 1].b][0];
      const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell), sh = clamp(0.82 + (gx * 0.62 + gz * 0.62) * 1.9, 0.42, 1.3);
      img[k * 4] = c[0] * sh; img[k * 4 + 1] = c[1] * sh; img[k * 4 + 2] = c[2] * sh; img[k * 4 + 3] = 255;
    }
    return { px, rgba: img, biomes: B };
  }
  return { LANDFORMS, SITES, formOf, isFlat, FORESTS, SIZES, LIMITS, BIOMES, LABELS, MIX, nodesFor, cellFor, normalize, sourceId, parseSource, isProc, nameFor, make, grid, inflowFor, biomes, preview, makeNoise, fbm };
});
