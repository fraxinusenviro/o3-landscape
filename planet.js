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
  // erosion.js (the fine erosion of a landed square), wherever it is loaded: a global on the page, a module in Node.
  const erosionLib = () => (typeof OzoneErosion !== 'undefined' ? OzoneErosion : typeof require === 'function' ? (() => { try { return require('./erosion'); } catch (e) { return null; } })() : null); /* global OzoneErosion */
  // gullies.js (the slope-aligned gullies), found the same way. Without it a planet has none.
  const gulliesLib = () => (typeof OzoneGullies !== 'undefined' ? OzoneGullies : typeof require === 'function' ? (() => { try { return require('./gullies'); } catch (e) { return null; } })() : null); /* global OzoneGullies */
  // bogs.js (the ridges and pools of open peat), found the same way. Without it a planet has none.
  const bogsLib = () => (typeof OzoneBogs !== 'undefined' ? OzoneBogs : typeof require === 'function' ? (() => { try { return require('./bogs'); } catch (e) { return null; } })() : null); /* global OzoneBogs */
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
  // A fractional count of octaves fades the last one in (2.5: two, and half of the third), so that as the detail asked for
  // changes smoothly the ground does too: no octave switches on at once between one level of detail and the next.
  function fbm3(n, x, y, z, oct) { const m = Math.ceil(oct); let s = 0, a = 0.5, f = 1; for (let i = 0; i < m; i++) { s += a * n(x * f, y * f, z * f) * (i < m - 1 ? 1 : oct - i); a *= 0.5; f *= 2; } return s * 1.6; }
  /** Ridged noise, about 0..1: sharp crests where the noise crosses zero. Octaves after the first have a mean of zero. */
  function ridged3(n, x, y, z, oct) { const m = Math.ceil(oct); let s = 0, a = 1, f = 1; for (let i = 0; i < m; i++) { const v = 1 - Math.abs(n(x * f, y * f, z * f)), r = v * v; s += i ? a * (r - 0.62) * (i < m - 1 ? 1 : Math.min(1, oct - i)) : r; a *= 0.5; f *= 2.03; } return s; }

  /* THE SIZE. A radius in metres. Nothing in the engine limits it (tiles are streamed and positions are kept relative to the
   * viewer); these bounds are where it stays a "small planet": under 1.5 km the horizon is a few steps away, and past
   * 120 km a walk round it takes days. */
  const RADII = [2000, 5000, 10000, 25000, 50000, 100000], LIMITS = { min: 1500, max: 120000 };

  /** Settings made whole: { seed, radius, sea, relief, temp, ridge, sharp, roads }. roads: 1 for a road network (made with the
   *  rivers), 0 none. ridge: the mountains' kind (-1 rolling, 0 as
   *  generated since the first planets, 1 long ranges of sharp crests); sharp: 0.5 (full, rounded) .. 2 (high peaks over
   *  flatter lowlands), 1 as before. At 0 and 1 a planet is the same as it always was. */
  const CLASS_HA = { che: 1, chi: 5, chp: 10 }; // the watercourse classes as first switched on (ha): ephemeral, intermittent, permanent
  // The watercourse classes made whole: none (all 0: the streams as made), or a permanent start (1–500 ha) with an
  // intermittent one no higher (0: none) and an ephemeral one no higher than either (0: none); half hectares.
  const classes = (e, i, c) => { const h = (v) => (v > 0 ? clamp(Math.round(v * 2) / 2, 1, 500) : 0); c = h(c); if (!c) return { che: 0, chi: 0, chp: 0 };
    i = Math.min(h(i), c); e = Math.min(h(e), i || c); return { che: e, chi: i, chp: c }; };
  function normalize(p) {
    p = p || {}; const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
    return { seed: clamp(Math.round(Math.abs(num(p.seed, 1))) || 1, 1, 999999), radius: clamp(Math.round(num(p.radius, 10000)), LIMITS.min, LIMITS.max),
      sea: clamp(Math.round(num(p.sea, 0) * 10) / 10, -1, 1), relief: clamp(Math.round(num(p.relief, 1) * 20) / 20, 0.4, 2), temp: clamp(Math.round(num(p.temp, 0) * 10) / 10, -1, 1),
      ridge: clamp(Math.round(num(p.ridge, 0)), -1, 1), sharp: clamp(Math.round(num(p.sharp, 1) * 20) / 20, 0.5, 2), roads: p.roads === true || num(p.roads, 0) > 0 ? 1 : 0,
      // EROSION (1.95): how far the rivers have worn the land (0..100, 0 none). Absent, a planet is exactly as it was.
      erosion: clamp(Math.round(num(p.erosion, 0) / 5) * 5, 0, 100),
      // GULLIES (2.14): how deep the gullies down the slopes are cut (0..100, 0 none). Absent, a planet is exactly as it was.
      gully: clamp(Math.round(num(p.gully, 0) / 5) * 5, 0, 100),
      // PEAT (2.15): open peatland on the wet, cold, level ground, and how high its ridges stand (0..100, 0 none). Absent, as it was.
      peat: clamp(Math.round(num(p.peat, 0) / 5) * 5, 0, 100),
      open: clamp(Math.round(num(p.open, 0) * 20) / 20, 0, 1), dens: clamp(Math.round(num(p.dens, 1) * 20) / 20, 0.25, 1.75), cover: clamp(Math.round(num(p.cover, 0)), 0, 2),
      // GEOLOGY AND WATER (experimental; see GEO_DEFAULTS): absent, a planet is exactly as it was.
      geo: num(p.geo, 0) > 0 ? 1 : 0, incise: num(p.incise, 0) > 0 ? 1 : 0, route: num(p.route, 0) > 0 ? 1 : 0, evolve: clamp(Math.round(num(p.evolve, 0) * 4) / 4, 0, 2), gbio: num(p.gbio, 0) > 0 ? 1 : 0,
      volc: clamp(Math.round(num(p.volc, 1) * 10) / 10, 0, 2), fold: clamp(Math.round(num(p.fold, 1) * 10) / 10, 0, 2), prov: clamp(Math.round(num(p.prov, 1) * 10) / 10, 0.5, 2),
      rain: clamp(Math.round(num(p.rain, 0) * 10) / 10, -1, 1), perm: clamp(Math.round(num(p.perm, 1) * 10) / 10, 0.5, 2),
      ...classes(num(p.che, 0), num(p.chi, 0), num(p.chp, 0)), dendr: num(p.dendr, 0) > 0 ? 1 : 0, ...mixOf(p.mix) };
  }
  // The biome mix is kept only where there is one, so a planet without one is the object it always was.
  const mixOf = (m) => { const v = normalizeMix(m); return v ? { mix: v } : {}; };
  /* GEOLOGY AND WATER, a planet's own (experimental; set on the planet chooser, where a preview shows them; planetenv.js
   * reads the geological ones):
   *   geo     1: structural geology (provinces from the relief, formations the bed they stand in)
   *   incise  1: the rock decides how deep the valleys are cut       route 1: hybrid D-infinity routing on the hillslopes
   *   evolve  0..2: landscape evolution's strength (0 none)          gbio  1: lava fields only on volcanic ground
   *   volc    0..2: how much volcanic ground (1 as made)              fold  0..2: how strongly the beds are folded and tilted
   *   prov    0.5..2: how large the provinces are                     rain  -1..1: drier or wetter climate (0 as made)
   *   perm    0.5..2: how permeable the ground is (the water table deeper where higher)
   *   che, chi, chp  WATERCOURSE CLASSES, by the area drained (hectares, weighted by wetness as every threshold here; never
   *           under two cells): an EPHEMERAL channel from che (a channel and its valley, its bed dry), INTERMITTENT from chi
   *           (shallow water down the middle of its bed), PERMANENT from chp (a river, as always). chp 0: none of it, the
   *           streams as made (permanent from a third of a km²); che or chi 0: no such class. Switched on as CLASS_HA.
   *   dendr   1: dendritic drainage (each cell drains to a downhill neighbour chosen with some chance, so paths join: see FLOW)
   * Like the land cover, they are not part of paramKey (the planet's edits are kept whatever they are) but are written into
   * a landed square's source id (':g…'), only when not as made, so every older id reads the same. */
  const GEO_DEFAULTS = { geo: 0, incise: 0, route: 0, evolve: 0, gbio: 0, volc: 1, fold: 1, prov: 1, rain: 0, perm: 1, che: 0, chi: 0, chp: 0, dendr: 0 }, GEO_KEYS = Object.keys(GEO_DEFAULTS);
  // Written as far as the last setting not as made, and never shorter than the ten written before the classes and dendr were added,
  // so an id made before them reads (and is written) the same.
  const geoKey = (p) => { let n = 0; GEO_KEYS.forEach((k, i) => { if (p[k] !== GEO_DEFAULTS[k]) n = i + 1; }); return n ? ':g' + GEO_KEYS.slice(0, Math.max(10, n)).map((k) => p[k]).join(',') : ''; };
  /** The hydrology options a planet's own settings ask for (planet.js setHydroOptions adds to them). */
  const hydroOptionsFor = (p) => { const o = {}; if (p.chp > 0) o.classes = { e: p.che, i: p.chi, p: p.chp }; if (p.dendr) o.dendritic = true; if (p.geo || p.incise || p.route || p.evolve > 0 || p.gbio || p.rain || p.perm !== 1) o.fields = true; if (p.route) o.routing = 'hybrid'; if (p.incise) o.geology = true; if (p.evolve > 0) o.evolve = true; if (p.gbio) o.biome = true; return o; };
  /* LAND COVER. Three settings say how much of the land is wooded, apart from what the climate makes of it (the biomes,
   * which stay as they are underneath, so putting the forest back is the same forest):
   *   open   0..1   how open the world is: 0 forest wherever the biome is forest; up to 1, clearings widen into open
   *                 country and the forest keeps to scattered stands (a coherent field of stands, its threshold moved);
   *   dens   0.25..1.75  how thickly the trees stand within the stands that remain (1 as generated): the same trees,
   *                 fewer or more of them (each place has a fixed rank, so thinning takes some away and moves none);
   *   cover  0 forest as generated, 1 no forest (the forest biomes become their open country: meadow, heath, montane
   *                 grassland; the scattered trees of savanna and grassland stay), 2 no trees at all.
   * One query (make's `cover`) gives, at a place, the chance that a tree stands there and how closed the canopy is, and so
   * drives the trees near and far, the ground's colour from afar, the forest floor and the grass under it alike. */
  const LAND_DEFAULTS = { open: 0, dens: 1, cover: 0 };
  const landKey = (p) => (p.open !== 0 || p.dens !== 1 || p.cover ? `:v${p.open},${p.dens},${p.cover}` : '');
  /** The source id of a square landed at lat, lon (degrees): everything needed to make it again but its size. */
  // The mountains' kind and sharpness are written only when they are not as before, so older ids still read the same.
  // A planet with roads adds ':1' after them.
  const extra = (p) => (p.ridge !== 0 || p.sharp !== 1 || p.roads ? `:${p.ridge}:${p.sharp}` + (p.roads ? ':1' : '') : '');
  // The land cover, when it is not as generated, adds ':v' with its three settings.
  // The biome mix, when there is one, adds ':m' and its biomes and shares (tenths of a percent).
  // Erosion, when there is any, adds ':e' and its strength (before the mix), so every id made before it reads the same.
  // Gullies, when there are any, add ':u' and their depth after it, in the same way; and peatland ':w' after that.
  const sourceId = (p, lat, lon) => { p = normalize(p); return `planet:${p.seed}:${p.radius}:${p.sea}:${p.relief}:${p.temp}${extra(p)}${landKey(p)}${geoKey(p)}${p.erosion ? ':e' + p.erosion : ''}${p.gully ? ':u' + p.gully : ''}${p.peat ? ':w' + p.peat : ''}${p.mix ? ':' + encodeMix(p.mix) : ''}:${(+lat).toFixed(5)}:${(+lon).toFixed(5)}`; };
  function parseSource(s) { const m = /^planet:(\d+):(\d+):(-?[\d.]+):([\d.]+):(-?[\d.]+)(?::(-?\d):([\d.]+)(?::(1))?)?(?::v([\d.]+),([\d.]+),(\d))?(?::g([-\d.,]+))?(?::e(\d+))?(?::u(\d+))?(?::w(\d+))?(?::(m[a-z0-9-]+))?:(-?[\d.]+):(-?[\d.]+)$/.exec(String(s || '')), g = m && m[12] ? m[12].split(',').map(Number) : null;
    return m ? { p: normalize({ seed: +m[1], radius: +m[2], sea: +m[3], relief: +m[4], temp: +m[5], ridge: m[6] == null ? 0 : +m[6], sharp: m[7] == null ? 1 : +m[7], roads: m[8] ? 1 : 0, open: m[9] == null ? 0 : +m[9], dens: m[10] == null ? 1 : +m[10], cover: m[11] == null ? 0 : +m[11], ...(g && g.length >= 10 && g.length <= GEO_KEYS.length ? Object.fromEntries(g.map((v, i) => [GEO_KEYS[i], v])) : {}), erosion: m[13] == null ? 0 : +m[13], gully: m[14] == null ? 0 : +m[14], peat: m[15] == null ? 0 : +m[15], mix: m[16] || null }), lat: +m[17], lon: +m[18] } : null; }
  /** The settings as a key (for what is stored about a planet): as it was before the mountains' settings, when they are as before. */
  const paramKey = (p) => { p = normalize(p); return [p.seed, p.radius, p.sea, p.relief, p.temp].join(':') + extra(p); };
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
    taiga: { name: 'Boreal forest', open: 'heath', rgb: [40, 70, 50], trees: 0.82, mix: [0.86, 0.08, 0.06], ground: [0, 0, 0.2, 0.8, 0, 0, 0, 0] },
    steppe: { name: 'Cold steppe', rgb: [152, 146, 100], trees: 0.035, mix: [0.1, 0.1, 0.8], ground: [0.55, 0, 0, 0, 0, 0.1, 0.35, 0] },
    temperate: { name: 'Temperate forest', open: 'grassland', rgb: [56, 96, 46], trees: 0.86, mix: [0.24, 0.66, 0.1], ground: [0.2, 0, 0.8, 0, 0, 0, 0, 0] },
    grassland: { name: 'Grassland', rgb: [126, 150, 72], trees: 0.03, mix: [0, 0.4, 0.6], ground: [1, 0, 0, 0, 0, 0, 0, 0] },
    desert: { name: 'Desert', rgb: [206, 178, 126], trees: 0.012, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.15, 0.85, 0, 0] },
    savanna: { name: 'Savanna', rgb: [166, 154, 80], trees: 0.06, mix: [0, 0.7, 0.3], ground: [0.6, 0, 0, 0, 0, 0.4, 0, 0] },
    jungle: { name: 'Tropical forest', open: 'grassland', rgb: [28, 82, 36], trees: 1, mix: [0, 0.9, 0.1], ground: [0.1, 0, 0.9, 0, 0, 0, 0, 0] },
    rock: { name: 'Bare rock', rgb: [116, 110, 102], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 1, 0, 0, 0] },
    beach: { name: 'Beach', rgb: [214, 200, 160], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 1, 0, 0] },
    ocean: { sea: true, name: 'Ocean', rgb: [22, 60, 96], bed: [178, 168, 134], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 1, 0, 0] },
    seaice: { sea: true, name: 'Sea ice', rgb: [222, 232, 240], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 0, 0, 1] },
    // Fresh water, and what grows under the sea. `bed`: the colour of the ground under the water (rgb is how it looks from afar).
    lake: { name: 'Lake', rgb: [44, 74, 84], bed: [94, 88, 68], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0.3, 0, 0.3, 0.4, 0, 0], fresh: true },
    river: { name: 'River', rgb: [52, 84, 92], bed: [114, 106, 86], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.6, 0.4, 0, 0], fresh: true },
    kelp: { sea: true, name: 'Kelp forest', rgb: [30, 70, 88], bed: [96, 88, 70], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.75, 0.25, 0, 0] },
    eelgrass: { sea: true, name: 'Eelgrass bed', rgb: [40, 92, 96], bed: [124, 128, 92], trees: 0, mix: [0, 0, 1], ground: [0.35, 0, 0, 0, 0, 0.65, 0, 0] },
    mangrove: { name: 'Mangroves', rgb: [40, 84, 50], bed: [92, 82, 60], trees: 0.8, mix: [0, 0.9, 0.1], ground: [0, 0, 0.5, 0, 0, 0.5, 0, 0] },
    // Not of the north: the high meadows of warm mountains, dry scrub, forest in the cloud, red badlands, salt pans, lava.
    alpine: { name: 'Alpine meadow', rgb: [122, 146, 86], trees: 0.02, mix: [0.3, 0, 0.7], ground: [0.5, 0.2, 0, 0, 0.2, 0, 0.1, 0] },
    chaparral: { name: 'Dry scrub', rgb: [140, 134, 82], trees: 0.1, mix: [0.25, 0.15, 0.6], ground: [0.3, 0.3, 0.1, 0, 0.1, 0.2, 0, 0] },
    cloudforest: { name: 'Cloud forest', open: 'alpine', rgb: [34, 88, 60], trees: 0.95, mix: [0.1, 0.8, 0.1], ground: [0.1, 0, 0.7, 0, 0, 0, 0.2, 0] },
    badlands: { name: 'Red badlands', rgb: [178, 104, 68], trees: 0.008, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.5, 0.5, 0, 0] },
    saltflat: { name: 'Salt pan', rgb: [228, 222, 208], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.2, 0.8, 0, 0] },
    volcanic: { name: 'Lava field', rgb: [54, 50, 52], trees: 0.02, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.85, 0, 0.15, 0] },
    // Not of the Earth. `hue`: which of planetview.js's strange colours the leaves and the grass there take (1 crimson,
    // 2 violet, 3 blue-green, 4 gold); the plants themselves are the engine's own, in those colours.
    crimson: { name: 'Crimson forest', open: 'violet', rgb: [132, 38, 44], trees: 0.84, mix: [0.15, 0.75, 0.1], ground: [0.2, 0, 0.6, 0, 0, 0, 0.2, 0], hue: 1 },
    violet: { name: 'Violet veldt', rgb: [122, 88, 160], trees: 0.05, mix: [0, 0.5, 0.5], ground: [0.7, 0, 0, 0, 0, 0, 0.3, 0], hue: 2 },
    azure: { name: 'Azure wood', open: 'violet', rgb: [36, 104, 118], trees: 0.8, mix: [0.8, 0.12, 0.08], ground: [0, 0, 0.2, 0.6, 0, 0, 0.2, 0], hue: 3 },
    gold: { name: 'Golden steppe', rgb: [198, 160, 62], trees: 0.03, mix: [0.1, 0.1, 0.8], ground: [0.6, 0, 0, 0, 0, 0.15, 0.25, 0], hue: 4 },
    // Open country where a boreal forest would stand, once the forest is taken off (LAND COVER): heather, berries, lichen.
    heath: { name: 'Boreal heath', rgb: [112, 108, 70], trees: 0.03, mix: [0.3, 0, 0.7], ground: [0.25, 0.45, 0, 0.1, 0, 0, 0.2, 0] },
    glass: { name: 'Glass barrens', rgb: [168, 206, 210], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.6, 0.4, 0, 0] },
    // The hot deserts with a little summer rain: tall columnar cacti (saguaros) standing apart over gravel and sand, barrel
    // cacti and creosote between them. Last in the list, so the biomes' indices (in saved edits and tiles) are as they were.
    cactus: { name: 'Cactus desert', rgb: [190, 162, 112], trees: 0.05, mix: [0, 0.4, 0.6], ground: [0.05, 0, 0, 0, 0.3, 0.65, 0, 0] },
    // What the rivers and lakes make of the ground beside them (biome: the hydrology's landforms): a river's floodplain,
    // meadow and riverside wood on its gentle valley floor; and marsh, reeds and sedge, along a wetland channel and the
    // low fringe of a lake. After the rest, so the indices before them are as they were.
    floodplain: { name: 'Floodplain', rgb: [88, 124, 62], trees: 0.3, mix: [0.05, 0.75, 0.2], ground: [0.7, 0, 0.3, 0, 0, 0, 0, 0] },
    marsh: { name: 'Marsh', rgb: [98, 116, 72], trees: 0.03, mix: [0, 0.25, 0.75], ground: [0.65, 0.25, 0.1, 0, 0, 0, 0, 0] },
    wavecut: { name: 'Wave-cut shore', rgb: [100, 103, 99], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.93, 0, 0.07, 0] },
    // 1.88: farmland, and more desert. The climate never makes them on its own: a planet's biome mix (below) sets them out,
    // and the brush paints them. Last, so every saved edit and tile keeps its biomes. Farmland is laid out in fields.
    hayfield: { name: 'Hayfield', rgb: [140, 170, 78], trees: 0, mix: [0, 0, 1], ground: [1, 0, 0, 0, 0, 0, 0, 0], farm: 1 },
    rowcrop: { name: 'Row crops', rgb: [98, 132, 62], trees: 0, mix: [0, 0, 1], ground: [0.45, 0, 0.55, 0, 0, 0, 0, 0], farm: 1 },
    corn: { name: 'Corn', rgb: [74, 118, 44], trees: 0, mix: [0, 0, 1], ground: [0.55, 0, 0.45, 0, 0, 0, 0, 0], farm: 1 },
    grain: { name: 'Grain field', rgb: [206, 178, 98], trees: 0, mix: [0, 0, 1], ground: [0.6, 0, 0.1, 0, 0, 0.3, 0, 0], farm: 1 },
    plowed: { name: 'Plowed field', rgb: [118, 88, 62], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0.8, 0, 0, 0.2, 0, 0], farm: 1 },
    fallow: { name: 'Fallow field', rgb: [150, 142, 90], trees: 0.004, mix: [0, 0.3, 0.7], ground: [0.6, 0.1, 0.3, 0, 0, 0, 0, 0], farm: 1 },
    orchard: { name: 'Orchard', rgb: [104, 146, 66], trees: 0.3, mix: [0, 1, 0], ground: [1, 0, 0, 0, 0, 0, 0, 0], farm: 1 },
    vineyard: { name: 'Vineyard', rgb: [112, 118, 70], trees: 0, mix: [0, 0, 1], ground: [0.5, 0, 0.3, 0, 0, 0.2, 0, 0], farm: 1 },
    erg: { name: 'Sand sea', rgb: [230, 196, 134], trees: 0, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0, 1, 0, 0] },
    reg: { name: 'Stony desert', rgb: [160, 132, 100], trees: 0.003, mix: [0, 0, 1], ground: [0, 0, 0, 0, 0.55, 0.45, 0, 0] },
    desertscrub: { name: 'Desert scrub', rgb: [172, 160, 118], trees: 0.04, mix: [0, 0.2, 0.8], ground: [0.15, 0, 0, 0, 0.25, 0.6, 0, 0] },
    // 2.15: open bog and fen (bogs.js), on a planet with `peat`. Last, so every index before it is as it was.
    peatland: { name: 'Open peatland', rgb: [116, 104, 66], trees: 0.05, mix: [0.8, 0, 0.2], ground: [0.3, 0.6, 0, 0, 0, 0, 0.1, 0] },
  };
  /* THE BIOME MIX (1.88). p.mix: [[biome, percent of the land]] (procworld.js has the island's). Every biome of the mix
   * scores each place — 1.6 if it is the biome the climate made there, how well the place suits it (MIX_NICHE: weights on
   * its wetness and dryness (the climate's moisture), height, steepness and warmth, each 0..1), patches of its own some
   * kilometres across, and for farmland fields of a couple of hundred metres — and an offset fitted when the planet is made,
   * on a few thousand places spread over it, so the shares of the land come out as asked. The sea, its floor, ice on it, the
   * rivers, lakes and salt pans, and what is painted, stay as they are. */
  const MIX_FIXED = new Set(['ocean', 'seaice', 'kelp', 'eelgrass', 'lake', 'river']);
  const MIX_NICHE = {
    ice: { warm: -4 }, tundra: { warm: -3, high: 0.5 }, taiga: { warm: -1.5, wet: 0.5 }, steppe: { warm: -1, dry: 1.5 }, temperate: { wet: 1 }, grassland: { dry: 0.5 }, desert: { dry: 2.5, warm: 1 },
    savanna: { warm: 1.5, dry: 0.8 }, jungle: { warm: 2.5, wet: 2 }, rock: { steep: 3, high: 1 }, beach: { high: -3, steep: -1 }, mangrove: { warm: 2, wet: 1.5, high: -3 }, alpine: { high: 2.5 },
    chaparral: { warm: 1, dry: 1 }, cloudforest: { warm: 1.5, wet: 2, high: 1.5 }, badlands: { dry: 2, warm: 1, steep: 0.5 }, saltflat: { dry: 2.5, steep: -1.5 }, volcanic: {}, crimson: { wet: 1 },
    violet: { dry: 0.5 }, azure: { warm: -1.5, wet: 0.5 }, gold: { dry: 1.5, warm: -0.5 }, heath: { warm: -1.5 }, glass: { dry: 2 }, cactus: { dry: 2, warm: 1.5 },
    floodplain: { wet: 1.5, steep: -2, high: -1.5 }, marsh: { wet: 2, steep: -2, high: -1.5 }, wavecut: { steep: 1.5, high: -3 }, peatland: { wet: 2, steep: -2, warm: -1.5 },
    hayfield: { steep: -2, wet: 0.6, high: -0.6 }, rowcrop: { steep: -2.5, high: -0.8, warm: 0.5 }, corn: { steep: -2.5, warm: 0.8, wet: 0.4 }, grain: { steep: -2, dry: 0.8 }, plowed: { steep: -2.5 },
    fallow: { steep: -1.5 }, orchard: { steep: -0.8, warm: 0.5 }, vineyard: { warm: 1.5, dry: 0.8, steep: 0.2 }, erg: { dry: 3, warm: 1, steep: -1 }, reg: { dry: 2.5, warm: 0.5 }, desertscrub: { dry: 2, warm: 0.8 },
  };
  const MIX_FEAT = ['wet', 'dry', 'high', 'steep', 'warm'];
  /** A mix as kept: [[id, percent]] of biomes it may hold (land biomes), none twice, none at 0; null if empty. */
  function normalizeMix(m) {
    if (typeof m === 'string') m = decodeMix(m); if (!Array.isArray(m)) return null; const out = [], seen = new Set();
    for (const e of m) { const id = Array.isArray(e) ? e[0] : e && e.id, v = Math.round(clamp(Number(Array.isArray(e) ? e[1] : e && e.pct) || 0, 0, 100) * 10) / 10;
      if (!BIOMES[id] || MIX_FIXED.has(id) || seen.has(id) || !(v > 0)) continue; seen.add(id); out.push([id, v]); if (out.length >= 32) break; }
    return out.length ? out : null;
  }
  const encodeMix = (m) => 'm' + m.map(([b, v]) => b + Math.round(v * 10)).join('-');
  function decodeMix(s) { s = String(s || ''); if (s[0] !== 'm') return null; const out = []; for (const t of s.slice(1).split('-')) { const q = /^([a-z]+)(\d+)$/.exec(t); if (q) out.push([q[1], +q[2] / 10]); } return out.length ? out : null; }
  const hashId = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const cellRand = (h, i, j, k) => { let q = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801) ^ Math.imul(k, 2654435761) ^ Math.imul(h, 2246822519); q = Math.imul(q ^ (q >>> 16), 0x7feb352d); q = Math.imul(q ^ (q >>> 15), 0x846ca68b); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  /** Offsets for the mix's K biomes over N rows of scores (N × K), so the shares that take each come to `target`. */
  function fitMix(score, N, K, target) {
    const off = new Float64Array(K), cnt = new Float64Array(K), best = new Float64Array(K); let bestErr = Infinity;
    for (let it = 0; it < 90; it++) { cnt.fill(0);
      for (let n = 0, o = 0; n < N; n++, o += K) { let bi = 0, bv = -Infinity; for (let b = 0; b < K; b++) { const v = score[o + b] + off[b]; if (v > bv) { bv = v; bi = b; } } cnt[bi]++; }
      let err = 0; for (let b = 0; b < K; b++) err += Math.abs(cnt[b] / N - target[b]); if (err < bestErr) { bestErr = err; best.set(off); } if (err < 0.004) break;
      const damp = it < 30 ? 0.6 : it < 60 ? 0.3 : 0.15; for (let b = 0; b < K; b++) off[b] += damp * Math.log((target[b] + 0.003) / (cnt[b] / N + 0.003)); }
    return best;
  }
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

  /* ------------------------------------------------------------------------------------------------------- the water
   * RIVERS AND LAKES. The ground is sampled on a grid over the cube's faces (cells of about 60 m on a planet of 10 km, never
   * fewer than 96 or more than 384 a face's side: 410 m cells on the largest planet, 205 m on one of 50 km; 288 had been 545 m and 273 m, too coarse for the valleys there), each sample a little off its cell's middle so the rivers do not run on
   * the grid's lines. Then, as hydrology programs do it:
   *   FILL       a priority flood from the sea (Barnes, Lehman and Mulla 2014): the cells are taken lowest first from the
   *              coast inward, each raised to at least a hair above the one it was reached from, so every cell drains to
   *              the sea. A basin is raised to its spill point; what is raised is a LAKE, at the level of its spill.
   *   FLOW       each cell drains to its steepest neighbour among those taken before it (D8, over the filled ground, so a
   *              lake's water finds its outlet), and the flow is summed downstream: the area that drains through each cell,
   *              weighted by how wet the climate is (a desert yields a fifth of what a rain forest does).
   *              With dendritic drainage (dendr) the neighbour is chosen with some chance among the lower ones, so paths join.
   *   STREAMS    where that area passes about a third of a square kilometre (or the watercourse classes: ephemeral, intermittent
   *              and permanent from areas of the planet's own, as little as 1 ha). A river's width goes with the root of its
   *              area (2 m from a third of a km², 22 m from 100 km², 70 m from 1000 km²), its depth with the width's 0.55
   *              power. Its course is a chain of curves through the cells' sample points, each tributary led into the
   *              curve of the river it joins. On gentle ground each point is pushed aside from the line of flow (up to a
   *              quarter of a cell, less the steeper the river), so the course winds; where a river meets the sea its
   *              last reach flares into an estuary (two and a half times its width; into a lake, half as much again).
   *   FLOW SPEED asked of a point on a river, with the direction it flows: Manning's rule from the fall of its water over
   *              the piece and its depth (a still lowland river a few tenths of a metre a second, a mountain stream several);
   *              where the water falls more than a third of what it runs, a waterfall.
   *   VALLEYS    the ground is worn down along its drainage, as water and time would have worn it (stream-power incision:
   *              the cut deepens with the area drained, to its 0.4 power, and with the slope; held under 60 m, and under the
   *              height of the ground round it, so a plain gets shallow swales and a mountain deep ones). From a fiftieth of a
   *              km² drained (gullies, well above where a stream begins); taken downstream first, so a valley's floor is never
   *              lower than the one it drains to, and reaches the sea or its lake. Each valley is a floor, wider where a large
   *              river wanders over gentle ground (a floodplain: on level ground three and a half of the river's widths
   *              either side of it, a floor about eight times as wide as the channel, so it grows with the river), with
   *              sides up to the ground: steep and V-shaped in the hills, gentle in the lowlands; within a cell of its line.
   *              The rivers run on these floors.
   *   FANS       where a steep stream or gully comes out on gentle ground (falling more than 12 % above, under 4 % below), a
   *              low cone of what it brought down, up to 6 m high, sloping away at 6 % or more.
   *   FLATS      a hollow the fill raised but which is not kept as a lake (under ten cells and three metres deep) is filled
   *              with sediment to its water's level, so a river crosses it on a flat of its own deposits, not in a channel
   *              standing above the hollow (an aqueduct).
   * A lake in a dry climate (moisture under a quarter) is a salt pan, not water. The rivers are cut into the ground: their
   * bed below the water, their banks a hand above it, and the ground beside them no steeper than 0.3 down to them, so a
   * bump of the fine relief does not stand in a river. All of it is made from the ground as it is, edits included;
   * refresh() makes it again after the ground is changed. Not made unless asked for (enable): a planet seen only from far
   * off, as in the planet chooser, does not pay for it. */
  const FLAT_MIN = 0.3; // a filled hollow deeper than this (m) under its water is filled with sediment to the water's level (see hydrology)
  const LAKE_T = 0.1; // how much of the cells round a point must be lake (smoothly weighed) for it to be the lake's water (see ask)
  const HS = 20; // numbers to a river's piece: a, control, b (9), its level at a and b, its width at a, its depth, the middle and radius of a ball round it (4), its width at b, its class (0 permanent, 1 intermittent, 2 ephemeral), 1 where it ends in the sea or a lake (flaring out)
  /** Which cells are the ocean (1), and which are under the sea's level in a closed basin (2): those under the sea's level (Z <= 0) in a piece joined (8-neighbour) to the largest such
   *  piece, or in a piece big enough to be a sea of its own (OCEAN_FRAC of the largest, or OCEAN_CELLS cells). The rest of
   *  the ground under the sea's level is inland: a closed basin, which the fill makes a lake (or a salt pan). */
  const OCEAN_FRAC = 0.05, OCEAN_CELLS = 2000;
  // A drainage order (ord, and rank its inverse) in which every cell comes after the one it drains to (RCV, -1 for none):
// Kahn's, taking first the cell the old order took first, so an order that already holds is kept as it was.
function reorder(M, RCV, rank, ord) {
  const kids = new Int32Array(M + 1); for (let k = 0; k < M; k++) if (RCV[k] >= 0) kids[RCV[k] + 1]++;
  for (let k = 0; k < M; k++) kids[k + 1] += kids[k]; const ch = new Int32Array(kids[M]), fill = kids.slice(0, M);
  for (let k = 0; k < M; k++) if (RCV[k] >= 0) ch[fill[RCV[k]]++] = k;
  const heap = [], key = Int32Array.from(rank), push = (k) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (key[heap[p]] <= key[k]) break; heap[i] = heap[p]; i = p; } heap[i] = k; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && key[heap[c + 1]] < key[heap[c]]) c++; if (key[heap[c]] >= key[last]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  for (let k = 0; k < M; k++) if (RCV[k] < 0) push(k);
  let t = 0; while (heap.length) { const k = pop(); ord[t] = k; rank[k] = t++; for (let j = kids[k]; j < kids[k + 1]; j++) push(ch[j]); }
  if (t !== M) throw new Error('drainage order: a cycle');
}
function oceanCells(M, NB, Z) {
    const comp = new Int32Array(M).fill(-1), size = [], st = []; let big = 0;
    for (let k = 0; k < M; k++) { if (Z[k] > 0 || comp[k] >= 0) continue; const id = size.length; let n = 0; comp[k] = id; st.push(k);
      while (st.length) { const c = st.pop(); n++; for (let q = 0; q < 8; q++) { const m = NB[c * 8 + q]; if (comp[m] < 0 && Z[m] <= 0) { comp[m] = id; st.push(m); } } }
      size.push(n); if (n > big) big = n; }
    const sea = size.map((n) => n === big || n >= OCEAN_FRAC * big || n >= OCEAN_CELLS), OC = new Uint8Array(M);
    // A basin kept from the sea by one cell of land only is the sea's: at the grid's scale that bar is a guess (the finer
    // ground may run under the water across it), so a basin is closed only behind two cells of land or more.
    for (let changed = true, g = 0; changed && g < 8; g++) { changed = false;
      for (let k = 0; k < M; k++) { if (Z[k] <= 0) continue; let o = false, c = -1;
        for (let q = 0; q < 8; q++) { const m = NB[k * 8 + q]; if (comp[m] < 0) continue; if (sea[comp[m]]) o = true; else c = comp[m]; }
        if (o && c >= 0) { for (let q = 0; q < 8; q++) { const m = NB[k * 8 + q]; if (comp[m] >= 0 && !sea[comp[m]]) sea[comp[m]] = true; } changed = true; } } }
    for (let k = 0; k < M; k++) if (comp[k] >= 0) OC[k] = sea[comp[k]] ? 1 : 2; return OC; // 1 the ocean, 2 a closed basin's ground under the sea's level, 0 land
  }
  function hydrology(R, seed, ground, climate, opt) {
    const N = clamp(Math.round(PI * R / 2 / 60), 96, (opt && opt.cap) || 384), M = 6 * N * N, cell = PI * R / 2 / N, area = 4 * PI * R * R / M, d = [0, 0, 0], cl = [0, 0];
    const hash = (k) => { let t = Math.imul(k ^ Math.imul(seed, 0x9E3779B1), 0x85EBCA6B); t ^= t >>> 13; t = Math.imul(t, 0xC2B2AE35); t ^= t >>> 16; return (t >>> 0) / 4294967296; };
    const cellOf = (x, y, z) => { const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, a, b;
      if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } } else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } } else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
      return (f * N + Math.min(N - 1, Math.floor((Math.atan(b) * 4 / PI + 1) / 2 * N))) * N + Math.min(N - 1, Math.floor((Math.atan(a) * 4 / PI + 1) / 2 * N)); };
    // The samples: a point in each cell, off its middle by up to a quarter of a cell; and each cell's eight neighbours (across a face's edge too).
    const P = new Float32Array(M * 3), E = new Float32Array(M), NB = new Int32Array(M * 8), DI = [-1, 0, 1, -1, 1, -1, 0, 1], DJ = [-1, -1, -1, 0, 0, 1, 1, 1];
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (f * N + j) * N + i;
      faceDir(f, -1 + (i + 0.5 + (hash(k * 2) - 0.5) * 0.5) * 2 / N, -1 + (j + 0.5 + (hash(k * 2 + 1) - 0.5) * 0.5) * 2 / N, d); P[k * 3] = d[0]; P[k * 3 + 1] = d[1]; P[k * 3 + 2] = d[2]; E[k] = ground(d[0], d[1], d[2], cell);
      const inner = i > 0 && j > 0 && i < N - 1 && j < N - 1; for (let q = 0; q < 8; q++) { if (inner) { NB[k * 8 + q] = k + DJ[q] * N + DI[q]; continue; } faceDir(f, -1 + (i + 0.5 + DI[q]) * 2 / N, -1 + (j + 0.5 + DJ[q]) * 2 / N, d); NB[k * 8 + q] = cellOf(d[0], d[1], d[2]); } }
    // THE OCEAN: the ground under the sea's level that is joined to the sea, not every hollow that goes under it. A bowl
    // below the sea's level ringed by higher ground is a basin like any other (filled to its spill: a lake, or a salt pan).
    const OC = oceanCells(M, NB, E);
    const dist = (a, b) => R * Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    // FILL: a binary heap of cells by their filled height.
    const F = new Float64Array(M), rank = new Int32Array(M).fill(-1), seen = new Uint8Array(M), heap = new Int32Array(M); let hn = 0, taken = 0; const ord = new Int32Array(M);
    const push = (k) => { let i = hn++; heap[i] = k; while (i > 0) { const p = (i - 1) >> 1; if (F[heap[p]] <= F[k]) break; heap[i] = heap[p]; i = p; } heap[i] = k; };
    const pop = () => { const top = heap[0], k = heap[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[heap[c + 1]] < F[heap[c]]) c++; if (F[heap[c]] >= F[k]) break; heap[i] = heap[c]; i = c; } heap[i] = k; return top; };
    let lowest = 0; for (let k = 0; k < M; k++) { if (E[k] < E[lowest]) lowest = k; if ((OC[k] === 1)) { F[k] = 0; seen[k] = 1; push(k); } }
    if (!hn) { F[lowest] = E[lowest]; seen[lowest] = 1; push(lowest); } // no sea: the lowest point is where it all ends
    while (hn) { const c = pop(); rank[c] = taken; ord[taken++] = c;
      for (let q = 0; q < 8; q++) { const n = NB[c * 8 + q]; if (seen[n]) continue; seen[n] = 1; F[n] = Math.max(E[n], F[c] + 1e-4 * (q & 1 ? 1 : 1.4)); push(n); } }
    // FLOW: steepest descent to a cell taken earlier; the area, weighted by the climate's wetness, summed downstream.
    // Each cell's own area on the sphere (a cube's cells are not all alike: smaller toward a face's corners), so the drained
    // areas, and the thresholds in km² on them, are true ones. The same on every face.
    const CA = new Float64Array(N * N), c00 = [0, 0, 0], c10 = [0, 0, 0], c01 = [0, 0, 0], c11 = [0, 0, 0];
    const tri = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { faceDir(0, -1 + i * 2 / N, -1 + j * 2 / N, c00); faceDir(0, -1 + (i + 1) * 2 / N, -1 + j * 2 / N, c10); faceDir(0, -1 + i * 2 / N, -1 + (j + 1) * 2 / N, c01); faceDir(0, -1 + (i + 1) * 2 / N, -1 + (j + 1) * 2 / N, c11);
      CA[j * N + i] = (tri(c00, c10, c11) + tri(c00, c11, c01)) * R * R; }
    { let t = 0; for (let q = 0; q < N * N; q++) t += CA[q]; const sc = (4 * PI * R * R / 6) / t; for (let q = 0; q < N * N; q++) CA[q] *= sc; }
    const RCV = new Int32Array(M).fill(-1), A = new Float32Array(M), WET = new Float32Array(M);
    // DENDRITIC (opt.dendritic; off by default): each cell drains to the downhill neighbour taken earlier whose fall, times
    // 1 + DEN·u (u fixed per cell and neighbour, from the seed), is the greatest, not always to the steepest: on a long even
    // slope the steepest-descent paths run side by side and never meet, while these wander a little and join, as random
    // walks down a slope do (Scheidegger's model of a river network), so the channels branch into a tree. Where the ground
    // converges the steepest way still wins; only neighbours lower and taken earlier, so it stays acyclic.
    const DO = opt && opt.dendritic ? { jit: 1.5, ki: 6, sv: 0.005, it: 3, ...(typeof opt.dendritic === 'object' ? opt.dendritic : {}) } : null, DEN = DO ? DO.jit : 0;
    for (let k = 0; k < M; k++) { climate(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], Math.max(0, E[k]), cl); WET[k] = cl[1]; A[k] = !(OC[k] === 1) ? CA[k % (N * N)] * (0.2 + 1.3 * cl[1] * cl[1]) : 0;
      if ((OC[k] === 1)) continue; let best = -1, bs = Infinity, bj = -1, bjs = 0; for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; if (rank[n] >= rank[k]) continue; const s = (F[n] - F[k]) / dist(k, n); if (s < bs) { bs = s; best = n; }
        if (DEN && s < 0) { const j = -s * (1 + DEN * hash((k * 8 + q) ^ 0x2c1b3c6d)); if (j > bjs) { bjs = j; bj = n; } } } RCV[k] = bj >= 0 ? bj : best; }
    // HYBRID ROUTING (experimental, opt.routing 'hybrid'; off by default, when the area is summed down the D8 receivers as
    // always): on the hillslopes, where a cell drains less than HYB_CAPTURE, its area is SPLIT between the two neighbours
    // of the steepest facet of its own tangent plane (D-infinity, Tarboton 1997, on the cube-sphere's true neighbour
    // geometry: dinfFan); past it, the whole of it goes down the D8 receiver, so the channels are the same single
    // threads either way (STRATA v4's hybrid). Only to neighbours taken earlier by the fill, so it stays acyclic and every
    // cell's area reaches the sea exactly once (conserved: test/planetenv.test.js).
    // CAPTURE (dendritic only): a channel wears a valley, deeper and wider the more it drains, and the ground round it falls
    // into it; so a larger channel takes in the smaller ones running beside it, and they join it as tributaries instead of
    // reaching the sea or a lake on their own. DO.it times: the areas summed; each cell's incision KI·√(A / 1 km²) (m),
    // spread to the cells round it as a valley side falling SV a metre (three cells out); each cell then drains to its
    // steepest neighbour taken earlier over the ground less that valley (still only to one taken earlier: acyclic).
    if (DO && DO.it > 0) { const own = Float32Array.from(A), I = new Float32Array(M), J = new Float32Array(M);
      for (let it = 0; it < DO.it; it++) { A.set(own); for (let t = M - 1; t >= 0; t--) { const c = ord[t], r = RCV[c]; if (r >= 0) A[r] += A[c]; }
        for (let k = 0; k < M; k++) I[k] = !(OC[k] === 1) ? DO.ki * Math.sqrt(A[k] / 1e6) : 0;
        for (let pass = 0; pass < 3; pass++) { J.set(I); for (let k = 0; k < M; k++) { if ((OC[k] === 1)) continue; let m = J[k]; for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; const v = J[n] - DO.sv * dist(k, n); if (v > m) m = v; } I[k] = m; } }
        for (let k = 0; k < M; k++) { if ((OC[k] === 1)) continue; let best = -1, bs = Infinity, bj = -1, bjs = 0; const zk = F[k] - I[k];
          for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; if (rank[n] >= rank[k]) continue; const s = (F[n] - I[n] - zk) / dist(k, n); if (s < bs) { bs = s; best = n; }
            if (DEN && s < 0) { const j = -s * (1 + DEN * hash((k * 8 + q) ^ 0x2c1b3c6d)); if (j > bjs) { bjs = j; bj = n; } } }
          if (best >= 0) RCV[k] = bj >= 0 ? bj : best; } }
      A.set(own); }
    // LAKES: what the fill raised, in connected pieces; each at the level of its highest filled cell (its spill).
    const LK = new Int32Array(M).fill(-1), lakes = []; const stack = [];
    for (let k = 0; k < M; k++) { if (LK[k] !== -1 || (OC[k] === 1) || F[k] - E[k] < 0.15) continue; const id = lakes.length, L = { level: -Infinity, cells: 0, wet: 0, deep: 0, dry: false, kind: 0, spill: 0 }; lakes.push(L); stack.push(k); LK[k] = id;
      while (stack.length) { const c = stack.pop(); L.cells++; L.wet += WET[c]; L.level = Math.max(L.level, F[c]); L.deep = Math.max(L.deep, F[c] - E[c]);
        for (let q = 0; q < 8; q++) { const n = NB[c * 8 + q]; if (LK[n] === -1 && !(OC[n] === 1) && F[n] - E[n] >= 0.15) { LK[n] = id; stack.push(n); } } }
      // Whether it is a lake, a closed lake lower than its rim or a salt pan is the balance's (below); a pit is not a lake.
      L.wet /= L.cells; L.spill = L.level; L.small = L.cells < 10 && L.deep < 3; } // a pit of a cell or three is not a lake: the river runs through it
    for (let k = 0; k < M; k++) if (LK[k] >= 0 && lakes[LK[k]].small) LK[k] = -1;
    /* THE LAKES' BALANCE. A lake's level is what it holds, not its rim: each year it gathers the runoff of what drains to it
     * first (RUNOFF·wet^1.5 m a year over each cell: half a metre where it is wettest, a centimetre or two in desert) and
     * what the lakes above it spill, and it loses to the sun what its water's surface evaporates less what rain falls on it
     * (EVAP m a year where the lake's country is driest, none where it is wet past 0.6). Upstream first (the spill graph):
     *   OPEN      it gathers more than its full surface loses: it stands at its spill and the rest runs out (to the next lake
     *             down its outlet's flow line, or the sea).
     *   CLOSED    it does not: it stands where its surface loses what it gathers (the level whose wetted area, the basin's
     *             cells taken from the lowest, evaporates the supply), lower than its rim, and nothing runs out: its basin
     *             is a sink (the drainage of all it gathers ends in it). SEASONAL where it is shallow at that level (under
     *             1.5 m) or covers under a third of its basin: its level comes and goes with the seasons.
     *   SALT PAN  it holds next to nothing (under half a metre, or a tenth of its basin; in desert, where the lake's own
 *             country is under a quarter wet, a third): a dry floor, its water a sheet after rain; a sink still.
     * A closed lake's basin above its water is ground again: it is filled only to its level (F), its cells drain down the
     * ground to the water (steepest descent within the basin; the lowest are its sinks), and they are put in the fill's
     * order among the basin's own places by their height, so every cell still drains to one taken before it. The ledger
     * balances: what runs off = what the lakes evaporate + what reaches the sea or a sink of land. */
    const RUNOFF = 0.5, EVAP = 1.5, roff = (w) => RUNOFF * Math.pow(w, 1.5), NL = lakes.length, dest = new Int32Array(M).fill(-1), lspill = new Int32Array(NL).fill(-1), lto = new Int32Array(NL).fill(-1), lsup = new Float64Array(NL), lcap = new Float64Array(NL), lheld = new Float64Array(NL), lover = new Float64Array(NL), levap = new Float64Array(NL), lstage = new Float64Array(NL), lkind = new Uint8Array(NL), lcells = lakes.map(() => []);
    for (let k = 0; k < M; k++) { const id = LK[k]; if (id < 0) continue; lcells[id].push(k); if (lspill[id] < 0 || rank[k] > rank[lspill[id]]) lspill[id] = k; }
    for (let t = 0; t < M; t++) { const k = ord[t], r = RCV[k]; dest[k] = LK[k] >= 0 ? LK[k] : r >= 0 ? dest[r] : -1; }
    let lrIn = 0, lrExport = 0, lrEvap = 0; for (let k = 0; k < M; k++) { if (OC[k] === 1) continue; const v = roff(WET[k]) * CA[k % (N * N)]; lrIn += v; if (dest[k] >= 0) lsup[dest[k]] += v; else lrExport += v; }
    for (let id = 0; id < NL; id++) { let c = lspill[id], g = 0; while (c >= 0 && g++ < M) { const r = RCV[c]; if (r < 0) break; if (LK[r] >= 0 && LK[r] !== id) { lto[id] = LK[r]; break; } c = r; } }
    { const indeg = new Int32Array(NL); for (let id = 0; id < NL; id++) if (lto[id] >= 0) indeg[lto[id]]++; const lord = []; for (let id = 0; id < NL; id++) if (!indeg[id]) lord.push(id);
      for (let q = 0; q < lord.length; q++) { const t2 = lto[lord[q]]; if (t2 >= 0 && --indeg[t2] === 0) lord.push(t2); }
      for (const id of lord) { const L = lakes[id], cs = lcells[id].sort((x, y) => E[x] - E[y]), ev = EVAP * clamp(0.6 - L.wet, 0, 0.6) / 0.6; let full = 0; for (const k of cs) { full += CA[k % (N * N)]; lcap[id] += Math.max(0, L.spill - E[k]) * CA[k % (N * N)]; }
        if (L.small || lsup[id] >= ev * full) { lstage[id] = L.spill; levap[id] = ev * full; lover[id] = lsup[id] - levap[id]; }
        else { let cum = 0, h = L.spill; for (let i = 0; i < cs.length; i++) { cum += CA[cs[i] % (N * N)]; if (ev * cum >= lsup[id]) { h = i + 1 < cs.length ? E[cs[i + 1]] : L.spill; break; } }
          lstage[id] = clamp(h, E[cs[0]] + 0.05, L.spill); levap[id] = lsup[id]; lover[id] = 0; const depth = lstage[id] - E[cs[0]];
          lkind[id] = depth < 0.5 || cum < full / (L.wet < 0.25 ? 3 : 10) ? 3 : depth < 1.5 || cum < full / 3 ? 2 : 1; }
        for (const k of cs) lheld[id] += Math.max(0, lstage[id] - E[k]) * CA[k % (N * N)]; lrEvap += levap[id];
        if (lto[id] >= 0) lsup[lto[id]] += lover[id]; else lrExport += lover[id]; } }
    // The closed lakes' basins, made sinks; a salt pan keeps its floor (its crust over the basin, as far as its rim).
    let changed = false;
    for (let id = 0; id < NL; id++) { if (!lkind[id]) continue; const L = lakes[id], cs = lcells[id], st = lstage[id]; L.kind = lkind[id]; L.dry = lkind[id] === 3;
      if (L.dry) { for (const k of cs) RCV[k] = -1; changed = true; continue; }
      L.level = st; L.deep = 0; L.cells = 0; const inB = new Set(cs);
      for (const k of cs) { F[k] = Math.max(E[k], st); if (st - E[k] >= 0.15) { RCV[k] = -1; L.deep = Math.max(L.deep, st - E[k]); L.cells++; continue; } LK[k] = -1;
        let best = -1, bs = 0; for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; if (!inB.has(n) || E[n] >= E[k]) continue; const s2 = (E[k] - E[n]) / dist(k, n); if (s2 > bs) { bs = s2; best = n; } } RCV[k] = best; }
      changed = true; }
    // The order the fill took, kept wherever it still holds (a planet without closed lakes is ordered as before), and remade
    // only as far as the closed basins ask: each cell after the one it drains to (Kahn's, the fill's order first).
    if (changed) reorder(M, RCV, rank, ord);
    // STREAMS: the cells past the threshold, each the main stem's upstream neighbour, and the pieces of their courses.
    let splits = 0, areaIn = 0; for (let k = 0; k < M; k++) areaIn += A[k];
    if (opt && opt.routing === 'hybrid') { const xs = new Float64Array(8), ys = new Float64Array(8), dz = new Float64Array(8), id = new Int32Array(8), fo = [0, 0, 0, 0], HYB_CAPTURE = 0.10e6;
      for (let t = M - 1; t >= 0; t--) { const c = ord[t], r = RCV[c]; if (r < 0) continue;
        if (A[c] >= HYB_CAPTURE) { A[r] += A[c]; continue; }
        const ux = P[c * 3], uy = P[c * 3 + 1], uz = P[c * 3 + 2]; let ex = uz, ez = -ux, el = Math.hypot(ex, ez); if (el < 1e-9) { ex = 0; ez = -1; el = 1; } ex /= el; ez /= el;
        const nx = uy * ez, ny = uz * ex - ux * ez, nz = -uy * ex; let cnt = 0; // n = u × e
        for (let q = 0; q < 8; q++) { const nb = NB[c * 8 + q]; if (nb === c) continue; let dup = false; for (let w = 0; w < cnt; w++) if (id[w] === nb) { dup = true; break; } if (dup) continue;
          const vx = P[nb * 3] - ux, vy = P[nb * 3 + 1] - uy, vz = P[nb * 3 + 2] - uz; id[cnt] = nb; xs[cnt] = (vx * ex + vz * ez) * R; ys[cnt] = (vx * nx + vy * ny + vz * nz) * R; dz[cnt] = F[nb] - F[c]; cnt++; }
        if (dinfFan(xs, ys, dz, cnt, fo) < 0) { A[r] += A[c]; continue; }
        const a = id[fo[0]], b = id[fo[1]]; if (rank[a] >= rank[c] || rank[b] >= rank[c]) { A[r] += A[c]; continue; }
        if (fo[2] >= 1 || a === b) A[a] += A[c]; else { A[a] += A[c] * fo[2]; A[b] += A[c] * (1 - fo[2]); splits++; } } }
    else for (let t = M - 1; t >= 0; t--) { const c = ord[t], r = RCV[c]; if (r >= 0) A[r] += A[c]; }
    // A0: where a stream begins. As made, a third of a km² (at least six cells), every stream permanent. With the watercourse
    // classes (opt.classes { e, i, p } in hectares: the planet's che, chi, chp), permanent from Ap, intermittent from Ai and
    // ephemeral from Ae (each at least two cells; a class not asked for starts with the next): A0 = Ae. CLS: a stream's class
    // by its area (0 permanent, 1 intermittent, 2 ephemeral). The roads take as rivers to cross only the streams as made (STR).
    const A0m = Math.max(0.33e6, area * 6), CO = opt && opt.classes && opt.classes.p > 0 ? opt.classes : null, thr = (ha) => Math.max(ha * 1e4, area * 2);
    const Ap = CO ? thr(CO.p) : A0m, Ai = CO && CO.i > 0 ? thr(CO.i) : Ap, Ae = CO && CO.e > 0 ? thr(CO.e) : Ai, A0 = Ae, CLS = (a) => (a >= Ap ? 0 : a >= Ai ? 1 : 2), width = (a) => 0.6 + 2.2 * Math.sqrt(a / 1e6), lakeAt = (k) => LK[k] >= 0 && !lakes[LK[k]].dry;
    // SLOPE-AREA CHANNEL HEADS: a channel begins where the water's power to cut is enough, area times the square of the slope
    // (Montgomery and Dietrich), not at one area: on ground steeper than 1 in 10 from less (to a quarter of A0 at 1 in 5).
    // AE: the area a cell's stream is reckoned by (its class too); its width and depth are still its own area's.
    const AE = new Float64Array(M); for (let k = 0; k < M; k++) { const r = RCV[k]; const S = r >= 0 ? Math.max(1e-6, (F[k] - F[r]) / dist(k, r)) : 1e-6; AE[k] = A[k] / clamp((0.15 / S) * (0.15 / S), 0.5, 1); }
    const ST = new Uint8Array(M), MU = new Int32Array(M).fill(-1); let streams = 0;
    for (let k = 0; k < M; k++) if (!(OC[k] === 1) && AE[k] >= A0 && (!lakeAt(k) || (RCV[k] >= 0 && !lakeAt(RCV[k])))) { ST[k] = 1; streams++; }
    let STR = ST; if (A0 < A0m) { STR = new Uint8Array(M); for (let k = 0; k < M; k++) if (ST[k] && A[k] >= A0m) STR[k] = 1; }
    for (let k = 0; k < M; k++) { const r = RCV[k]; if (!ST[k] || r < 0) continue; if (MU[r] < 0 || A[k] > A[MU[r]]) MU[r] = k; }
    // A piece: a quadratic curve (a, control, b) or a line (control = the middle), with the water's level at each end, its
    // width at each end and its depth (HS numbers: see hydroQuery).
    // VAR: a slow noise over the ground (-1..1, some 150 m across) by which the streams' widths and their floors' vary.
    const VAR = new Float32Array(M); { const nv = makeNoise3(seed * 7 + 1291), f = R / 150; for (let k = 0; k < M; k++) VAR[k] = clamp(1.6 * nv(P[k * 3] * f, P[k * 3 + 1] * f, P[k * 3 + 2] * f), -1, 1); }
    // VALLEYS: each cell's valley floor, downstream first, so a floor is never below the one it drains to (see above).
    const ER = opt && opt.erod ? opt.erod : null, AG = Math.min(Math.max(0.02e6, area * 2), A0), VF = new Float64Array(M), SL = new Float32Array(M), VD = new Float32Array(M), UP = new Float32Array(M), rmax = cell * 0.95;
    for (let t = 0; t < M; t++) { const k = ord[t], r = RCV[k]; VF[k] = F[k]; if ((OC[k] === 1) || r < 0 || LK[k] >= 0) continue;
      const dk = dist(k, r), S = Math.max(0, F[k] - F[r]) / dk; SL[k] = S; if (A[k] >= AG) UP[r] = Math.max(UP[r], S);
      let D = 0; if (A[k] >= AG) { let mx = 0; for (let q = 0; q < 8; q++) mx = Math.max(mx, E[NB[k * 8 + q]] - E[k]);
        // GEOLOGY (experimental, opt.erod: the rock's erodibility, planetenv.js): weak beds cut deeper, resistant ones less
        // (the stream-power term scaled by √(K/0.9), 0.5–1.6×); the relief cap is unchanged.
        const kf = ER ? clamp(Math.sqrt(ER(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], E[k]) / 0.9), 0.5, 1.6) : 1;
        D = Math.min(60, 1.5 + 0.7 * mx, (4 + 16 * Math.pow(A[k] / 1e6, 0.4)) * kf * (0.3 + 0.7 * sstep(0.003, 0.06, S))) * sstep(AG, AG * 4, A[k]); }
      VD[k] = D; VF[k] = Math.min(F[k], Math.max(F[k] - D, VF[r] + 2e-4 * dk));
      // Beside a lake a valley is not cut below the lake's water (the ground between them is the lake's rim, and a river
      // lower than the lake beside it would breach it): the floor stays at the level of the highest lake it touches, and
      // so does every floor above it (each never below the one it drains to); past the lake's side it falls again.
      let lk = -Infinity; for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; if (lakeAt(n)) lk = Math.max(lk, lakes[LK[n]].level); for (let q2 = 0; q2 < 8; q2++) { const m = NB[n * 8 + q2]; if (lakeAt(m)) lk = Math.max(lk, lakes[LK[m]].level); } } if (VF[k] < lk) VF[k] = Math.min(F[k], lk); }
    // DROWNED RIVER MOUTHS. A stream's floor runs down to the sea a hair above its level (it never falls below the floor
    // it drains to), so it would end as dry ground a few centimetres above the water. Where a stream's floor drains to
    // the sea without passing a lake and lies within TIDE of the sea's level, the valley is cut below it: by DR at the
    // coast (more for a larger river), to nothing where the floor stands TIDE above the sea and over the first 4–10 cells
    // inland, so the sea comes in over the floor as an estuary as wide as the floor. VW is the floor as the valleys cut it
    // (VF stays the rivers' level: channel() eases a river down to the sea where it meets it). Still never lower than the
    // floor it drains to: the cut shrinks upstream as the floor rises. Not under a lake's outlet: the cut fades in from one
    // to three cells below the last lake upstream (LU, the distance down the flow from it), so a lake keeps its sill.
    const VW = Float64Array.from(VF), TS = new Uint8Array(M), DS = new Float32Array(M), LU = new Float32Array(M).fill(Infinity), TIDE = 0.5;
    for (let t = M - 1; t >= 0; t--) { const k = ord[t], r = RCV[k]; if (lakeAt(k)) LU[k] = 0; if (r >= 0 && LU[k] < Infinity) LU[r] = Math.min(LU[r], LU[k] + dist(k, r)); }
    for (let t = 0; t < M; t++) { const k = ord[t], r = RCV[k]; if ((OC[k] === 1) || r < 0 || LK[k] >= 0) continue;
      if ((OC[r] === 1)) { TS[k] = 1; DS[k] = dist(k, r); } else if (TS[r]) { TS[k] = 1; DS[k] = DS[r] + dist(k, r); }
      if (TS[k] && A[k] >= A0 && VF[k] < TIDE) { const DR = Math.min(3, 0.5 + 0.25 * width(A[k]));
        VW[k] = VF[k] - DR * (1 - Math.max(0, VF[k]) / TIDE) * (1 - sstep(4 * cell, 10 * cell, DS[k])) * sstep(cell, 3 * cell, LU[k]); } }
    /* REACH CHARACTER: what kind of river each stream cell is, by its fall and its country (after Montgomery and Buffington):
     *   1 BEDROCK   steeper than 1 in 25: cascades and step-pools over rock and boulders;
     *   2 GRAVEL    1 in 250 to 1 in 25: plane beds and pool-riffles, gravel and cobble;
     *   3 MEANDER   gentler: a winding sand or silt bed between its own banks;
     *   4 WETLAND   as gentle, in wet country and not yet a large river: a slow, reedy channel through a fen or marsh.
     * The stones laid in a river (planetview.js), its wandering (at) and what the water is called (waterFacts) follow it. */
    const RCH = new Uint8Array(M); for (let k = 0; k < M; k++) { if (!ST[k]) continue; const S = SL[k]; RCH[k] = S > 0.04 ? 1 : S > 0.004 ? 2 : WET[k] > 0.6 && A[k] < 30e6 ? 4 : 3; }
    const PC = [], first = new Int32Array(M + 1); const lvl = (k) => (lakeAt(k) ? lakes[LK[k]].level : (OC[k] === 1) ? 0 : VF[k]);
    // A stream's point, pushed aside from its line of flow on gentle ground (so the course winds), by up to a quarter of a cell.
    const at = (k) => { const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], r = RCV[k]; if (!ST[k] || r < 0) return [x * R, y * R, z * R];
      let tx = P[r * 3] - x, ty = P[r * 3 + 1] - y, tz = P[r * 3 + 2] - z; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const sx = ty * z - tz * y, sy = tz * x - tx * z, sz = tx * y - ty * x, fall = (F[k] - F[r]) / (tl * R), a = cell * (RCH[k] === 3 ? 0.36 : 0.25) * (1 - sstep(0.01, 0.08, fall)) * (hash(k * 7 + 3) * 2 - 1); // a meandering reach winds further
      return [(x + sx * a / R) * R, (y + sy * a / R) * R, (z + sz * a / R) * R]; };
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    // The valleys' pieces (HV numbers each: a, b, the floor at a and b, the floor's half-width, the side's slope, the reach, the
    // kind: 0 a valley, 1 a fan), each listed under the cells at both its ends (so a point finds it among its nine cells).
    const HV = 13, VC = [], own = []; let fans = 0;
    // The floodplain: FP channel widths either side of the river on gentle ground (a floor some eight times the channel's
    // width), none on steep ground; a gully's as the stream it would carry. Held under half a cell, as the reach is.
    // WF: each cell's floor half-width, eased along the flow (four passes, each a cell's floor between the one above it on
    // its main stem and the one below), so it widens and narrows over some cells, not at a step where the ground's fall
    // changes or a tributary comes in; and varied by VAR, a noise some 150 m across (±25%), so a floor is not of one width.
    // A piece holds the floor's half-width at both ends (valley() goes from one to the other).
    const FP = 3.5, WF = new Float32Array(M), WT = new Float32Array(M);
    for (let k = 0; k < M; k++) { if ((OC[k] === 1) || LK[k] >= 0) continue; const flat = 1 - sstep(0.004, 0.05, SL[k]); WF[k] = (A[k] >= A0 ? width(A[k]) / 2 : 0) + 1 + FP * width(A[k]) * flat * (1 + 0.25 * VAR[k]); }
    for (let it = 0; it < 4; it++) { WT.set(WF); for (let k = 0; k < M; k++) { if (!WT[k]) continue; const r = RCV[k], u = MU[k], wr = r >= 0 && WT[r] ? WT[r] : WT[k], wu = u >= 0 && WT[u] ? WT[u] : WT[k]; WF[k] = (wu + 2 * WT[k] + wr) / 4; } }
    for (let k = 0; k < M; k++) { const r = RCV[k]; if (r < 0 || (OC[k] === 1) || LK[k] >= 0) continue; const S = SL[k];
      if (VD[k] > 0.3) { const Wf = Math.min(rmax * 0.5, WF[k]), Wb = Math.min(rmax * 0.5, WF[r] || WF[k]), Wm = Math.max(Wf, Wb);
        const D = Math.min(VW[k] < F[k] ? F[k] - VW[k] : 0, (rmax - Wm) * 1.2); if (D > 0.3) { const side = Math.max(0.22 + 0.5 * sstep(0.02, 0.2, S), D / Math.max(1, rmax - Wm)), a = at(k), b = at(r);
          VC.push(a[0], a[1], a[2], b[0], b[1], b[2], VW[k], (OC[r] === 1) ? Math.min(VW[r], VW[k]) : LK[r] >= 0 && lakes[LK[r]].kind ? Math.min(VW[r], E[r]) : VW[r], Wf, side, Math.min(rmax, Wm + D / side + 4), 0, Wb); own.push(k, r); } }
      // A FAN where a steep stream (or gully) comes out on gentle ground, and is not yet a large river: a low cone of what it brought down.
      if (A[k] >= AG && A[k] < 30e6 && UP[k] > 0.12 && S < 0.04) { const h0 = Math.min(6, (UP[k] - S) * cell * 0.12), rf = Math.min(cell * 0.8, h0 / 0.06); if (h0 > 0.5) { const a = at(k);
        VC.push(a[0], a[1], a[2], a[0], a[1], a[2], VF[k] + h0, 0, 0, h0 / rf, rf, 1, 0); own.push(k, k); fans++; } } }
    // FILLED HOLLOWS. Where the fill raised a hollow that is not kept as a lake (too small: the river runs through it), its
    // water (the river's level, the fill's spill height) would stand above the ground there, in a channel banked above the
    // hollow: an aqueduct. Instead the hollow is filled with what the water brought: a flat at the water's level (a hand
    // above it where a stream runs, so the stream is cut into it), meeting the ground round it as the fans do. A cell's flat
    // reaches a cell and a quarter, full to seven-eighths of a cell, so the flats of a hollow's cells cover it.
    let flats = 0;
    for (let k = 0; k < M; k++) { if ((OC[k] === 1) || LK[k] >= 0 || VF[k] - E[k] < FLAT_MIN) continue; const lv = VF[k] + (ST[k] ? 0.15 : 0);
      VC.push(P[k * 3] * R, P[k * 3 + 1] * R, P[k * 3 + 2] * R, P[k * 3] * R, P[k * 3 + 1] * R, P[k * 3 + 2] * R, lv, 0, 0, 0, cell * 1.25, 2, 0); own.push(k, k); flats++; }
    const VCA = Float32Array.from(VC), vfirst = new Int32Array(M + 1);
    for (let i = 0; i < own.length; i += 2) { vfirst[own[i] + 1]++; if (own[i + 1] !== own[i]) vfirst[own[i + 1] + 1]++; }
    for (let k = 0; k < M; k++) vfirst[k + 1] += vfirst[k]; const VL = new Int32Array(vfirst[M]); { const fill = vfirst.slice(0, M); for (let i = 0; i < own.length; i += 2) { VL[fill[own[i]]++] = i / 2; if (own[i + 1] !== own[i]) VL[fill[own[i + 1]]++] = i / 2; } }
    const valleys = VC.length / HV - fans - flats;
    const piece = (a, c, b, la, lb, w, wb, cls, out) => { wb = wb || w; const D = 0.25 + 0.27 * Math.pow(w, 0.55), cx = (a[0] + 2 * c[0] + b[0]) / 4, cy = (a[1] + 2 * c[1] + b[1]) / 4, cz = (a[2] + 2 * c[2] + b[2]) / 4;
      const rad = Math.max(Math.hypot(a[0] - cx, a[1] - cy, a[2] - cz), Math.hypot(b[0] - cx, b[1] - cy, b[2] - cz), Math.hypot(c[0] - cx, c[1] - cy, c[2] - cz));
      PC.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2], la, lb, w, D, cx, cy, cz, rad, wb, cls || 0, out || 0); };
    const curve = (k) => { const r = RCV[k], u = MU[k] >= 0 && ST[MU[k]] ? MU[k] : -1, pk = at(k), pr = at(r), s = u >= 0 ? mid(at(u), pk) : pk, e = mid(pk, pr);
      return { s, e, pk, ls: u >= 0 ? (lvl(u) + lvl(k)) / 2 : lvl(k), le: (lvl(k) + lvl(r)) / 2 }; };
    // A stream's width: its own (by its area) varied by VAR (±15%), and eased from one cell's to the next's over
    // each piece (a piece starts at the width between its own and the one above on the main stem, and ends at the width
    // between its own and the next's), so a river widens over a cell where a tributary comes in, not at a step.
    const WR = (k) => width(A[k]) * (1 + 0.15 * VAR[k]);
    for (let k = 0; k < M; k++) { first[k] = PC.length / HS; if (!ST[k]) continue; const r = RCV[k]; if (r < 0) continue; const w = WR(k), u = MU[k] >= 0 && ST[MU[k]] ? MU[k] : -1, C = curve(k), ck = CLS(AE[k]);
      const ws = u >= 0 ? (WR(u) + w) / 2 : w, we = ST[r] && MU[r] === k ? (w + WR(r)) / 2 : w;
      piece(C.s, C.pk, C.e, C.ls, C.le, ws, we, ck);
      if (!ST[r]) { const pr = at(r); piece(C.e, mid(C.e, pr), pr, C.le, lvl(r), w, w * ((OC[r] === 1) ? 2.6 : 1.6), ck, 1); } // into the sea (an estuary) or a lake
      else if (MU[r] !== k && RCV[r] >= 0) { const D = curve(r), m = [(D.s[0] + 2 * D.pk[0] + D.e[0]) / 4, (D.s[1] + 2 * D.pk[1] + D.e[1]) / 4, (D.s[2] + 2 * D.pk[2] + D.e[2]) / 4]; piece(C.e, mid(C.e, m), m, C.le, Math.min(C.le, (D.ls + D.le) / 2), w, w, ck); } } // a tributary, into its river (never rising to it: where the river's eased level there stands higher, the tributary ends under it)
    first[M] = PC.length / HS; const PCA = Float32Array.from(PC);
    // Each piece's drained area (m², wetness-weighted as A): what a square landed here takes in where a river enters it. A
    // piece's reach is its cell (the pieces of cell k are first[k] .. first[k+1]): the id a river keeps in a landed square.
    const PA = new Float32Array(first[M]), PCH = new Uint8Array(first[M]); for (let k = 0; k < M; k++) for (let s2 = first[k]; s2 < first[k + 1]; s2++) { PA[s2] = A[k]; PCH[s2] = RCH[k]; }
    const levels = new Float64Array(lakes.length), dry = new Uint8Array(lakes.length); lakes.forEach((l, i) => { levels[i] = l.level; dry[i] = l.dry ? 1 : 0; });
    // Each lake's area (m²), its deepest water (m) and how wet its country is (0..1): what kind of water it is (see waterFacts).
    const larea = new Float32Array(lakes.length), ldeep = new Float32Array(lakes.length), lwet = new Float32Array(lakes.length); lakes.forEach((l, i) => { larea[i] = l.cells * area; ldeep[i] = l.deep; lwet[i] = l.wet; });
    const D0 = { R, N, cell, OC, LK, levels, dry, larea, ldeep, lwet, PCA, PA, PCH, first, streams, HS, VCA, VL, vfirst: VL.length ? vfirst : new Int32Array(0), HV, valleys, fans, flats, A0, Ai, Ap };
    D0.routing = opt && opt.routing === 'hybrid' ? 'hybrid' : 'd8'; D0.splits = splits;
    // FIELDS (opt.fields; off by default): each cell's drained area (m², weighted by the climate's wetness, as the streams are)
    // and the level of the water it drains to first (a stream's floor, a lake's level, the sea's 0), for the environmental
    // attributes (planetenv.js): height above the nearest drainage is the ground less that level. Downstream first (ord).
    if (opt && opt.fields) { const DRN = new Float32Array(M);
      for (let t = 0; t < M; t++) { const k = ord[t], r = RCV[k]; DRN[k] = (OC[k] === 1) ? 0 : lakeAt(k) ? lakes[LK[k]].level : ST[k] ? VF[k] : r >= 0 ? DRN[r] : F[k]; }
      // The ledger: every cell's own area, against what reached the sea or a sink (they agree: nothing lost, nothing counted twice).
      let areaOut = 0; for (let k = 0; k < M; k++) if (RCV[k] < 0) areaOut += A[k]; D0.AREA = A; D0.DRN = DRN; D0.ledger = { areaIn, areaOut }; 
      /* GROUNDWATER HEAD (a PROXY, not a solved aquifer): the water table pinned at the drainage (the sea, the lakes, the
       * streams' floors), started part way up the ground above it (higher in a wetter climate) and relaxed toward the mean
       * of its neighbours (Gauss-Seidel, HEAD_ITER sweeps, as STRATA v4 relaxes its head), never above the ground (where it
       * meets the ground the water comes out: seepage) nor below its drainage. Depth to water is the ground less this. */
      const HEAD = new Float32Array(M), fix = new Uint8Array(M), HEAD_ITER = 30, PERM = clamp(opt.perm || 1, 0.5, 2);
      for (let k = 0; k < M; k++) { if ((OC[k] === 1) || lakeAt(k) || ST[k]) { fix[k] = 1; HEAD[k] = (OC[k] === 1) ? 0 : DRN[k]; } else HEAD[k] = DRN[k] + Math.max(0, E[k] - DRN[k]) * (0.2 + 0.5 * WET[k]) / PERM; }
      for (let it = 0; it < HEAD_ITER; it++) for (let k = 0; k < M; k++) { if (fix[k]) continue; let m = 0; for (let q = 0; q < 8; q++) m += HEAD[NB[k * 8 + q]];
        const rch = cell * 0.004 * WET[k] / PERM; /* more permeable ground drains: a lower water table */ HEAD[k] = Math.min(E[k], Math.max(DRN[k], 0.5 * HEAD[k] + 0.5 * (m / 8 + rch))); }
      D0.HEAD = HEAD; }
    // The lakes' ledger (the balance above): capacity to the rim, the water held at the level, where each spills, what it
    // evaporates and lets out; and the planet's: what runs off = what the lakes evaporate + what leaves (the sea, sinks of land).
    D0.lakeLedger = { capacity: lcap, to: lto, held: lheld, overflow: lover, evaporated: levap, stage: lstage, kind: lkind, runoffM: RUNOFF, evapM: EVAP, inM3: lrIn, heldM3: lheld.reduce((x, y) => x + y, 0), evapM3: lrEvap, exportM3: lrExport };
    D0.lkind = lkind;
    if (opt && opt.roads) D0.roads = roadNet({ R, N, M, P, E, NB, ST: STR, A, LK, lakeAt, width, cell, area, hash, dist, ground, climate, HQ: hydroQuery(D0) });
    return D0;
  }

  /* --------------------------------------------------------------------------------------------- landscape evolution
   * EVOLUTION (experimental; asked for with evolve, never by default). STRATA v4's fluvial and glacial operators, rewritten
   * for the cube-sphere and applied as ONE change to the ground (an evolution layer added in ground(), so the rivers, the
   * tiles and a landed square all see it): never a second elevation surface. On its own coarse grid (cells of 120 m or more,
   * 48 to 160 a face's side), for `steps` steps:
   *   ROUTE      priority flood from the sea and D8, as the hydrology does it, over the surface as it now is.
   *   FLUVIAL    stream-power incision, solved implicitly downstream first (Braun and Willett 2013): each cell drawn toward
   *              its receiver by f / (1 + f), f = KF · K · √(A / 1 km²), K the rock's erodibility (planetenv.js, or 1); never
   *              below its receiver, never more than CUT_MAX a step; not in a filled basin (a lake: there it is deposited).
   *   GLACIAL    a PRESCRIBED ice proxy where the climate is cold (no ice dynamics): erosion with the slope, the drained area's
   *              root and the ice's share, less in resistant rock; what it takes is carried as till and laid down where the
   *              ice thins out (its margin).
   *   SEDIMENT   what is eroded is carried down the flow tree and laid down in basins (up to half their depth a step) and at
   *              the ice margin; what reaches the sea or a sink leaves.
   *   HILLSLOPE  diffusion between neighbouring land cells, pair by pair, so it moves volume and makes none.
   * A LEDGER: eroded = deposited + exported, in m³ (bulk volumes; no porosity). The change is a proxy of what water and ice
   * would do to the ground the noise made: placed by rules, not a simulation of real time. */
  function evolution(R, seed, ground, climate, opt) {
    opt = opt || {}; const N = opt.N || clamp(Math.round(PI * R / 2 / 120), 48, opt.cap || 160), M = 6 * N * N, cell = PI * R / 2 / N, steps = opt.steps || 8, KF = opt.kf || 0.12, CUT_MAX = opt.cutMax || 6, KG = opt.kg || 0.02, KAPPA = opt.kappa || 0.08;
    const P = new Float32Array(M * 3), Z = new Float64Array(M), Z0 = new Float64Array(M), NB = new Int32Array(M * 8), CA = new Float64Array(M), K = new Float32Array(M), ICE = new Float32Array(M), WT = new Float32Array(M), d = [0, 0, 0], cl = [0, 0];
    const DI = [-1, 0, 1, -1, 1, -1, 0, 1], DJ = [-1, -1, -1, 0, 0, 1, 1, 1], cellOf = (x, y, z) => { const fa = dirFace(x, y, z); return (fa[0] * N + Math.min(N - 1, Math.floor((fa[2] + 1) / 2 * N))) * N + Math.min(N - 1, Math.floor((fa[1] + 1) / 2 * N)); };
    const at = (f, i, j, o) => faceDir(f, (i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1, o);
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (f * N + j) * N + i; at(f, i, j, d); P[k * 3] = d[0]; P[k * 3 + 1] = d[1]; P[k * 3 + 2] = d[2];
      Z[k] = Z0[k] = ground(d[0], d[1], d[2], cell); climate(d[0], d[1], d[2], Math.max(0, Z[k]), cl); WT[k] = 0.2 + 1.3 * cl[1] * cl[1]; ICE[k] = Z[k] > 0 ? sstep(0.24, 0.1, cl[0]) : 0;
      K[k] = opt.erod ? clamp(opt.erod(d[0], d[1], d[2], Z[k]), 0.15, 4) : 1;
      for (let q = 0; q < 8; q++) { const ii = i + DI[q], jj = j + DJ[q]; if (ii >= 0 && jj >= 0 && ii < N && jj < N) { NB[k * 8 + q] = (f * N + jj) * N + ii; continue; } at(f, ii, jj, d); NB[k * 8 + q] = cellOf(d[0], d[1], d[2]); } }
    // Each cell's area on the sphere (from its corners), scaled so they sum to the sphere's.
    { let t = 0; const c = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const g = (a, b, o) => faceDir(f, (i + a) / N * 2 - 1, (j + b) / N * 2 - 1, o); g(0, 0, c[0]); g(1, 0, c[1]); g(1, 1, c[2]); g(0, 1, c[3]);
        const s = (p, q2, r) => { const u = [q2[0] - p[0], q2[1] - p[1], q2[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], w = cr(u, v); return Math.hypot(w[0], w[1], w[2]) / 2; };
        const k = (f * N + j) * N + i; CA[k] = (s(c[0], c[1], c[2]) + s(c[0], c[2], c[3])) * R * R; t += CA[k]; }
      const sc = 4 * PI * R * R / t; for (let k = 0; k < M; k++) CA[k] *= sc; }
    const dist = (a, b) => R * Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    const F = new Float64Array(M), rank = new Int32Array(M), ord = new Int32Array(M), RCV = new Int32Array(M), A = new Float64Array(M), seen = new Uint8Array(M), heap = new Int32Array(M), Qs = new Float64Array(M), Qt = new Float64Array(M), dZ = new Float64Array(M);
    const L = { eroded: 0, glacial: 0, deposited: 0, till: 0, exported: 0, diffused: 0, steps, N, cell };
    for (let step = 0; step < steps; step++) {
      // ROUTE
      let hn = 0, taken = 0; seen.fill(0); rank.fill(-1);
      const push = (k) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (F[heap[p]] <= F[k]) break; heap[i] = heap[p]; i = p; } heap[i] = k; };
      const pop = () => { const top = heap[0], k = heap[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[heap[c + 1]] < F[heap[c]]) c++; if (F[heap[c]] >= F[k]) break; heap[i] = heap[c]; i = c; } heap[i] = k; return top; };
      const OZ = oceanCells(M, NB, Z); /* the sea joined to the ocean: a closed basin under its level fills, as in the hydrology */ let lowest = 0; for (let k = 0; k < M; k++) { if (Z[k] < Z[lowest]) lowest = k; if (OZ[k] === 1) { F[k] = Z[k]; seen[k] = 1; push(k); } } if (!hn) { F[lowest] = Z[lowest]; seen[lowest] = 1; push(lowest); }
      while (hn) { const c = pop(); rank[c] = taken; ord[taken++] = c; for (let q = 0; q < 8; q++) { const n = NB[c * 8 + q]; if (seen[n]) continue; seen[n] = 1; F[n] = Math.max(Z[n], F[c] + 1e-4); push(n); } }
      for (let k = 0; k < M; k++) { RCV[k] = -1; A[k] = OZ[k] !== 1 ? CA[k] * WT[k] : 0; if (OZ[k] === 1) continue; let best = -1, bs = Infinity; for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; if (rank[n] >= rank[k]) continue; const s = (F[n] - F[k]) / dist(k, n); if (s < bs) { bs = s; best = n; } } RCV[k] = best; }
      for (let t = M - 1; t >= 0; t--) { const c = ord[t], r = RCV[c]; if (r >= 0) A[r] += A[c]; }
      // FLUVIAL and GLACIAL, downstream first: each cell against its receiver's new height.
      dZ.fill(0);
      for (let t = 0; t < M; t++) { const k = ord[t], r = RCV[k]; if (r < 0 || OZ[k] === 1) continue; const basin = F[k] - Z[k] > 0.15; if (basin) continue; const zr = Z[r] + dZ[r], dk = dist(k, r);
        const f = KF * K[k] * Math.sqrt(A[k] / 1e6) * cell / dk; let zn = (Z[k] + f * zr) / (1 + f); zn = Math.max(zn, Z[k] - CUT_MAX, Math.min(Z[k], zr)); const cut = Math.max(0, Z[k] - zn);
        const S = Math.max(0, Z[k] - zr) / dk, gl = ICE[k] > 0 ? Math.min(CUT_MAX, KG * ICE[k] * S * Math.sqrt(A[k] / 1e4) / Math.sqrt(K[k] > 0 ? 1 / K[k] : 1) * cell / 10) : 0, g2 = Math.max(0, Math.min(gl, Z[k] - cut - Math.max(zr, 0)));
        dZ[k] = -(cut + g2); L.eroded += cut * CA[k]; L.glacial += g2 * CA[k]; Qs[k] = cut * CA[k]; Qt[k] = g2 * CA[k]; }
      // SEDIMENT: carried upstream-to-downstream, laid in basins and at the ice margin; the rest leaves at the sea or a sink.
      for (let t = M - 1; t >= 0; t--) { const k = ord[t], r = RCV[k]; if (OZ[k] !== 1 && F[k] - Z[k] > 0.15 && Qs[k] > 0) { const room = (F[k] - Z[k] - dZ[k]) * 0.5 * CA[k], put = Math.max(0, Math.min(Qs[k], room)); dZ[k] += put / CA[k]; Qs[k] -= put; L.deposited += put; }
        if (OZ[k] !== 1 && ICE[k] < 0.15 && Qt[k] > 0) { const put = Math.min(Qt[k], 2 * CA[k]); dZ[k] += put / CA[k]; Qt[k] -= put; L.till += put; }
        if (r >= 0 && OZ[k] !== 1) { Qs[r] += Qs[k]; Qt[r] += Qt[k]; } else { L.exported += Qs[k] + Qt[k]; } Qs[k] = 0; Qt[k] = 0; }
      for (let k = 0; k < M; k++) Z[k] += dZ[k];
      // HILLSLOPE: pair by pair between land cells (each pair once), volume moved, none made.
      dZ.fill(0);
      for (let k = 0; k < M; k++) { if (OZ[k] === 1) continue; for (let q = 0; q < 8; q++) { const j = NB[k * 8 + q]; if (j <= k || OZ[j] === 1) continue; const v = KAPPA / 8 * (Z[j] - Z[k]) * Math.min(CA[k], CA[j]); dZ[k] += v / CA[k]; dZ[j] -= v / CA[j]; L.diffused += Math.abs(v); } }
      for (let k = 0; k < M; k++) Z[k] += dZ[k];
    }
    const delta = new Float32Array(M); let maxCut = 0, maxFill = 0; for (let k = 0; k < M; k++) { const v = Z[k] - Z0[k]; delta[k] = v; if (v < maxCut) maxCut = v; if (v > maxFill) maxFill = v; }
    let net = 0; for (let k = 0; k < M; k++) net += (Z[k] - Z0[k]) * CA[k];
    L.maxCut = maxCut; L.maxFill = maxFill; L.netM3 = net; L.residual = (L.eroded + L.glacial) - (L.deposited + L.till + L.exported);
    return { N, cell, delta, ledger: L, params: { steps, kf: KF, kg: KG, kappa: KAPPA, cutMax: CUT_MAX, erod: !!opt.erod } };
  }
  /** The evolution layer as an answer: its change at a direction, from the cells round it (a kernel a cell wide, so the change
   *  is continuous across cells and across the cube's faces). */
  function evoQuery(EVD) {
    const N = EVD.N, M = 6 * N * N, C = new Float32Array(M * 3), d = [0, 0, 0], rad = (PI / 2 / N) * 1.05, r2 = rad * rad, near = new Int32Array(9);
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (f * N + j) * N + i; faceDir(f, (i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1, d); C.set(d, k * 3); }
    const idx = (f, a, b) => (f * N + Math.min(N - 1, Math.max(0, Math.floor((b + 1) / 2 * N)))) * N + Math.min(N - 1, Math.max(0, Math.floor((a + 1) / 2 * N)));
    function at(x, y, z) {
      const fa = dirFace(x, y, z), f = fa[0], fi = Math.min(N - 1, Math.floor((fa[1] + 1) / 2 * N)), fj = Math.min(N - 1, Math.floor((fa[2] + 1) / 2 * N)); let c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = fi + di, jj = fj + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N) near[c++] = (f * N + jj) * N + ii; else { faceDir(f, (ii + 0.5) / N * 2 - 1, (jj + 0.5) / N * 2 - 1, d); const g = dirFace(d[0], d[1], d[2]); near[c++] = idx(g[0], g[1], g[2]); } }
      let sw = 0, sv = 0; for (let q = 0; q < c; q++) { const k = near[q]; let dup = false; for (let p = 0; p < q; p++) if (near[p] === k) { dup = true; break; } if (dup) continue;
        const dx = x - C[k * 3], dy = y - C[k * 3 + 1], dz = z - C[k * 3 + 2], s = dx * dx + dy * dy + dz * dz; if (s >= r2) continue; const w = (1 - Math.sqrt(s) / rad) ** 2; sw += w; sv += w * EVD.delta[k]; }
      return sw > 0 ? sv / sw : 0;
    }
    return { at, data: EVD };
  }

  /* --------------------------------------------------------------------------------------------------- erosion (1.95)
   * EROSION: the rivers' valleys worn into the whole planet, as erosion.js wears an island (Braun and Willett's implicit
   * stream power), on the cube-sphere's own grid (cells of about 60 m, 64 to 256 a face's side, as the hydrology's), so a
   * catchment runs over the cube's edges as freely as across a face. For `steps` steps:
   *   ROUTE      a priority flood from the sea joined to the ocean (or from the lowest cell, on a world without one) over
   *              the ground as it now is; each land cell drains to its steepest neighbour taken before it, and the area it
   *              drains (m², each cell's true area on the sphere) is summed down the tree.
   *   UPLIFT     every land cell raised in proportion to its first height above the sea, so the ridges keep standing.
   *   INCISION   each cell drawn toward its receiver by f / (1 + f), f = K · √A / d, downstream first; never below its
   *              receiver, never under 8 m above the sea (or its own height, if lower); not in a hollow (a lake, more than half a metre under its spill).
   * Then the land is scaled back to its highest point, so the peaks and the coast stay where they were and the valleys are
   * what changed, and a few passes of talus slump what is left steeper than 33°. The rock's erodibility (planetenv.js,
   * where attached: opt.erod) makes K larger or smaller. The result is an evolution layer ({ N, cell, delta }) that
   * evoQuery answers, so the tiles, the rivers, the trees and a landed square all stand on the same worn ground. */
  function erosionLayer(R, ground, opt) {
    opt = opt || {}; const t0 = Date.now(), s = clamp(+opt.strength || 0, 0, 1), N = opt.N || clamp(Math.round(PI * R / 2 / 60), 64, opt.cap || 256), M = 6 * N * N, cell = PI * R / 2 / N;
    const steps = opt.steps || Math.round(10 + 22 * s), KS = (opt.kMul || 1) * 0.045 * s, UP = (opt.upMul || 1) * 0.024 * s, LAKE = 0.5, FLOOR = 0.05, TAN = Math.tan(33 * PI / 180), TSTEPS = s > 0 ? Math.round(3 + 7 * s) : 0;
    const P = new Float64Array(M * 3), Z = new Float64Array(M), Z0 = new Float64Array(M), NB = new Int32Array(M * 8), DS = new Float32Array(M * 8), CA = new Float64Array(M), K = new Float32Array(M), d = [0, 0, 0];
    const DI = [-1, 0, 1, -1, 1, -1, 0, 1], DJ = [-1, -1, -1, 0, 0, 1, 1, 1], cellOf = (x, y, z) => { const fa = dirFace(x, y, z); return (fa[0] * N + Math.min(N - 1, Math.floor((fa[2] + 1) / 2 * N))) * N + Math.min(N - 1, Math.floor((fa[1] + 1) / 2 * N)); };
    const at = (f, i, j, o) => faceDir(f, (i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1, o);
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (f * N + j) * N + i; at(f, i, j, d); P[k * 3] = d[0]; P[k * 3 + 1] = d[1]; P[k * 3 + 2] = d[2];
      Z[k] = Z0[k] = ground(d[0], d[1], d[2], cell); K[k] = opt.erod ? clamp(opt.erod(d[0], d[1], d[2], Z[k]), 0.15, 4) : 1;
      for (let q = 0; q < 8; q++) { const ii = i + DI[q], jj = j + DJ[q]; if (ii >= 0 && jj >= 0 && ii < N && jj < N) { NB[k * 8 + q] = (f * N + jj) * N + ii; continue; } at(f, ii, jj, d); NB[k * 8 + q] = cellOf(d[0], d[1], d[2]); } }
    { let t = 0; const c = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const tri = (a, b, e) => { const w = cr([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [e[0] - a[0], e[1] - a[1], e[2] - a[2]]); return Math.hypot(w[0], w[1], w[2]) / 2; };
      for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const g = (a, b, o) => faceDir(f, (i + a) / N * 2 - 1, (j + b) / N * 2 - 1, o); g(0, 0, c[0]); g(1, 0, c[1]); g(1, 1, c[2]); g(0, 1, c[3]);
        const k = (f * N + j) * N + i; CA[k] = (tri(c[0], c[1], c[2]) + tri(c[0], c[2], c[3])) * R * R; t += CA[k]; }
      const sc = 4 * PI * R * R / t; for (let k = 0; k < M; k++) CA[k] *= sc; }
    for (let k = 0; k < M; k++) for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; DS[k * 8 + q] = R * Math.hypot(P[k * 3] - P[n * 3], P[k * 3 + 1] - P[n * 3 + 1], P[k * 3 + 2] - P[n * 3 + 2]) || cell; }
    // The base level: the sea joined to the ocean (as the hydrology's), or the lowest cell of a world without one.
    const OZ = oceanCells(M, NB, Z0), FX = new Uint8Array(M); let lowest = 0, nfx = 0;
    for (let k = 0; k < M; k++) { if (Z0[k] < Z0[lowest]) lowest = k; if (OZ[k] === 1) { FX[k] = 1; nfx++; } } if (!nfx) FX[lowest] = 1;
    const land = []; for (let k = 0; k < M; k++) if (!FX[k]) land.push(k); const L = land.length, H0 = new Float64Array(M); let top0 = -Infinity;
    // BASE: how low a cell may be cut: not under 8 m above the sea (or where it was, if lower), so the finer ground drawn
    // over the layer does not break the coast into pools.
    const BASE = new Float64Array(M); for (const k of land) { H0[k] = Math.max(0, Z0[k]); if (Z0[k] > top0) top0 = Z0[k]; BASE[k] = Math.max(FLOOR, Math.min(8, Z0[k])); }
    const seeds = []; for (let k = 0; k < M; k++) if (FX[k]) for (let q = 0; q < 8; q++) if (!FX[NB[k * 8 + q]]) { seeds.push(k); break; }
    const F = new Float64Array(M), rank = new Int32Array(M), ord = new Int32Array(L), RCV = new Int32Array(M), RD = new Float32Array(M), A = new Float64Array(M), heap = new Int32Array(M + 8 * seeds.length), hv = new Float64Array(heap.length);
    let cutSum = 0;
    for (let step = 0; step < steps && KS > 0; step++) {
      // ROUTE
      for (const k of land) rank[k] = -1; let hn = 0, taken = 0;
      const push = (k, v) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; heap[i] = heap[p]; hv[i] = hv[p]; i = p; } heap[i] = k; hv[i] = v; };
      const pop = () => { const top = heap[0], lk = heap[--hn], lv = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; heap[i] = heap[c]; hv[i] = hv[c]; i = c; } heap[i] = lk; hv[i] = lv; return top; };
      for (const k of seeds) { F[k] = Z[k]; push(k, Z[k]); }
      while (hn) { const c = pop(); if (!FX[c]) { rank[c] = taken; ord[taken++] = c; } const fc = F[c];
        for (let q = 0; q < 8; q++) { const m = NB[c * 8 + q]; if (FX[m] || rank[m] !== -1) continue; rank[m] = -2; const v = Math.max(Z[m], fc + 1e-4); F[m] = v; push(m, v); } }
      for (let t = 0; t < taken; t++) { const k = ord[t]; let best = -1, bs = -Infinity, bd = cell;
        for (let q = 0; q < 8; q++) { const m = NB[k * 8 + q]; if (m === k || (!FX[m] && (rank[m] < 0 || rank[m] >= t))) continue; const sl = (F[k] - F[m]) / DS[k * 8 + q]; if (sl > bs) { bs = sl; best = m; bd = DS[k * 8 + q]; } }
        RCV[k] = best; RD[k] = bd; A[k] = CA[k]; }
      for (let t = taken - 1; t >= 0; t--) { const k = ord[t], r = RCV[k]; if (r >= 0 && !FX[r]) A[r] += A[k]; }
      // UPLIFT, then INCISION downstream first
      for (const k of land) Z[k] += UP * H0[k];
      for (let t = 0; t < taken; t++) { const k = ord[t], r = RCV[k]; if (r < 0 || F[k] - Z[k] > LAKE) continue;
        const hr = Z[r], f = KS * K[k] * Math.sqrt(A[k]) / RD[k]; let h = (Z[k] + f * hr) / (1 + f); h = Math.max(h, hr, BASE[k]); if (h < Z[k]) { cutSum += (Z[k] - h) * CA[k]; Z[k] = h; } }
    }
    // Back to the highest point, the coast where it was.
    let top = -Infinity; for (const k of land) if (Z[k] > top) top = Z[k];
    if (top > FLOOR && top0 > FLOOR && top !== top0) { const sc = (top0 - FLOOR) / (top - FLOOR); for (const k of land) if (Z[k] > FLOOR) Z[k] = FLOOR + (Z[k] - FLOOR) * sc; }
    // TALUS
    const df = new Float64Array(8);
    for (let it = 0; it < TSTEPS; it++) for (const i of land) { const hi = Z[i]; let tot = 0, mx = 0;
      for (let q = 0; q < 8; q++) { const j = NB[i * 8 + q], v = FX[j] || j === i ? 0 : hi - Z[j] - TAN * DS[i * 8 + q]; df[q] = v; if (v > 0) { tot += v; if (v > mx) mx = v; } }
      if (tot <= 0) continue; const mv = Math.min(0.25 * mx, Math.max(0, hi - FLOOR)); if (mv <= 0) continue;
      for (let q = 0; q < 8; q++) if (df[q] > 0) Z[NB[i * 8 + q]] += mv * df[q] / tot; Z[i] -= mv; }
    const delta = new Float32Array(M); let maxCut = 0, maxFill = 0; for (let k = 0; k < M; k++) { const v = FX[k] ? 0 : Z[k] - Z0[k]; delta[k] = v; if (v < maxCut) maxCut = v; if (v > maxFill) maxFill = v; }
    return { N, cell, delta, ledger: { kind: 'erosion', strength: s, steps, N, cell, land: L, maxCut, maxFill, cutM3: cutSum, ms: Date.now() - t0 }, params: { strength: s, steps, erod: !!opt.erod } };
  }

  /* ------------------------------------------------------------------------------------------------------- the roads
   * A ROAD NETWORK, made with the rivers (on the same grid, in the same worker) when a planet is made with roads:
   *   TOWNS      on flat, dry ground above the sea, not on ice, more likely by water and where it is green; one to about
   *              every 45 km² of land (2 to 70), no two closer than three quarters of that spacing.
   *   LINKS      the shortest links that join them all (a spanning tree, by distance over the ground) are the main roads;
   *              a few more short links (shortcuts between near towns) are the lanes.
   *   ROUTES     each link is the cheapest way over the grid's cells: distance, made dearer by the slope (gently, then
   *              steeply past 16 %, barred past 30 %), by lakes, by running along a river, and by crossing one (a bridge,
   *              dearer the wider it is); the sea is barred. A cell a road already uses costs half, so roads share their
   *              corridors and meet in junctions, as roads do.
   *   PROFILE    the route is smoothed (corners cut twice), set out every few metres, and given a height: the ground's,
   *              averaged along the way, raised to clear the water where it crosses a river, a lake or an arm of the sea
   *              (a BRIDGE there), with ramps up to the bridges no steeper than 8 %; where it would stand more than 6 m
   *              over the ground it is a bridge too (a viaduct).
   * The ground is then graded to it (see roadQuery): flat across the road and its shoulders, cut or filled beside it no
   * steeper than 0.75, so it runs in cuttings and on embankments. Main roads are 7 m wide, paved; lanes 4.5 m, gravel. */
  function roadNet(G) {
    const { R, N, M, P, E, NB, ST, A, lakeAt, width, cell, area, hash, dist, ground, climate, HQ } = G, cl = [0, 0];
    let land = 0, top = 1; for (let k = 0; k < M; k++) if (E[k] > 0) { land++; if (E[k] > top) top = E[k]; }
    const landArea = land * area, K = clamp(Math.round(landArea / 45e6), 2, 70), spacing = Math.sqrt(landArea / K) * 0.75;
    // TOWNS
    const cand = [];
    for (let k = 0; k < M; k++) { if (E[k] < 2 || ST[k] || lakeAt(k)) continue; let mx = 0, wet = 0;
      for (let q = 0; q < 8; q++) { const n = NB[k * 8 + q]; mx = Math.max(mx, Math.abs(E[n] - E[k]) / dist(k, n)); if (ST[n] || E[n] <= 0 || lakeAt(n)) wet = 1; }
      if (mx > 0.1) continue; climate(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], E[k], cl); if (cl[0] < 0.14) continue;
      cand.push([k, (1 - mx / 0.1) * (0.4 + 0.6 * cl[1]) * (1 - 0.7 * E[k] / top) * (1 + 0.6 * wet) * (0.6 + 0.8 * hash(k * 3 + 1))]); }
    cand.sort((a, b) => b[1] - a[1]); const towns = [];
    for (const [k] of cand) { if (towns.length >= K) break; if (towns.every((t) => dist(t, k) > spacing)) towns.push(k); }
    // LINKS: Kruskal over the pairs within reach, then the shortest of the rest as lanes.
    const pairs = []; for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) { const d = dist(towns[i], towns[j]); if (d < spacing * 2.8) pairs.push([d, i, j]); }
    pairs.sort((a, b) => a[0] - b[0]); const up = towns.map((t, i) => i), root = (i) => (up[i] === i ? i : (up[i] = root(up[i])));
    const links = [], extra = []; for (const pr of pairs) { const a = root(pr[1]), b = root(pr[2]); if (a !== b) { up[a] = b; links.push([pr[1], pr[2], 0]); } else if (pr[0] < spacing * 1.8) extra.push([pr[1], pr[2], 1]); }
    for (const x of extra.slice(0, Math.ceil(towns.length * 0.45))) links.push(x);
    // ROUTES: A* over the cells.
    const Gc = new Float64Array(M), seen = new Int32Array(M), shut = new Int32Array(M), from = new Int32Array(M), used = new Uint8Array(M), hk = new Int32Array(M), hv = new Float64Array(M); let run = 0, hn = 0;
    const push = (k, v) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => { const top = hk[0], k = hk[--hn], v = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hv[c + 1] < hv[c]) c++; if (hv[c] >= v) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; return top; };
    const step = (k, n) => { if (E[n] <= 0.4) return Infinity; const d = dist(k, n), s = Math.abs(E[n] - E[k]) / d; if (s > 0.3) return Infinity;
      let c = d * (1 + 40 * s * s + (s > 0.16 ? 250 * (s - 0.16) : 0)); if (lakeAt(n)) c += d * 25; if (ST[n]) c += d * 4 + (ST[k] ? 0 : 60 + width(A[n]) * 14); return used[n] ? c * 0.5 : c; };
    function route(a, b) { run++; hn = 0; Gc[a] = 0; seen[a] = run; from[a] = -1; push(a, 0); let k = -1, n = 0;
      while (hn) { k = pop(); if (k === b) break; if (shut[k] === run) continue; shut[k] = run; if (++n > 600000) return null;
        for (let q = 0; q < 8; q++) { const m = NB[k * 8 + q]; if (shut[m] === run) continue; const c = step(k, m); if (c === Infinity) continue; const g = Gc[k] + c;
          if (seen[m] !== run || g < Gc[m]) { Gc[m] = g; seen[m] = run; from[m] = k; push(m, g + dist(m, b) * 0.5); } } }
      if (k !== b) return null; const path = []; for (let c = b; c >= 0; c = from[c]) { path.push(c); used[c] = 1; } return path.reverse(); }
    // PROFILE
    const OP = [], OH = [], OB = [], OL = [0], OK = [], ds = clamp(cell / 3, 6, 25), wo = [0, 0, 0, 0];
    for (const [i, j, kind] of links) {
      const path = route(towns[i], towns[j]); if (!path || path.length < 2) continue;
      let pts = path.map((c) => [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]);
      for (let it = 0; it < 2; it++) { const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, a[2] * 0.75 + b[2] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] * 0.25 + b[2] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; }
      const lin = []; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1], d = R * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(d / ds));
        for (let t = 0; t < n; t++) { const x = a[0] + (b[0] - a[0]) * t / n, y = a[1] + (b[1] - a[1]) * t / n, z = a[2] + (b[2] - a[2]) * t / n, l = Math.hypot(x, y, z); lin.push([x / l, y / l, z / l]); } }
      { const z = pts[pts.length - 1], l = Math.hypot(z[0], z[1], z[2]); lin.push([z[0] / l, z[1] / l, z[2] / l]); }
      const n = lin.length, e0 = new Float64Array(n), lv = new Float64Array(n).fill(-Infinity), h = new Float64Array(n);
      for (let q = 0; q < n; q++) { const [x, y, z] = lin[q], g = HQ.carve(x, y, z, ground(x, y, z, 4)); e0[q] = g; const a = HQ.ask(x, y, z);
        if (a.ww > 0 && a.d < a.ww / 2 + 3) lv[q] = a.L; if (a.lake >= 0 && a.mask > 0 && g < HQ.lakeLevel(a.lake)) lv[q] = Math.max(lv[q], HQ.lakeLevel(a.lake)); if (g < 0.3) lv[q] = Math.max(lv[q], 0); h[q] = g; }
      const clear = kind ? 2.2 : 3.2;
      for (let it = 0; it < 6; it++) { for (let q = 1; q < n - 1; q++) h[q] = (h[q - 1] + 2 * h[q] + h[q + 1]) / 4; for (let q = 0; q < n; q++) if (lv[q] > -Infinity) h[q] = Math.max(h[q], lv[q] + clear); }
      // The ramps down from a bridge, at most 8%: over each piece's own length (the last piece of a road can be short).
      const sg = (q) => R * Math.hypot(lin[q][0] - lin[q - 1][0], lin[q][1] - lin[q - 1][1], lin[q][2] - lin[q - 1][2]);
      for (let q = 1; q < n; q++) h[q] = Math.max(h[q], h[q - 1] - 0.08 * sg(q)); for (let q = n - 2; q >= 0; q--) h[q] = Math.max(h[q], h[q + 1] - 0.08 * sg(q + 1));
      for (let q = 0; q < n; q++) { OP.push(lin[q][0], lin[q][1], lin[q][2]); OH.push(h[q]); OB.push(lv[q] > -Infinity || h[q] - e0[q] > 6 ? 1 : 0); }
      OL.push(OP.length / 3); OK.push(kind);
    }
    const T = []; for (const t of towns) T.push(P[t * 3], P[t * 3 + 1], P[t * 3 + 2]);
    return { P: Float32Array.from(OP), H: Float32Array.from(OH), B: Uint8Array.from(OB), L: Int32Array.from(OL), K: Uint8Array.from(OK), T: Float32Array.from(T) };
  }
  /** The roads as answers: the nearest road to a point (its distance across, its height and width there, which way it runs,
   *  whether it is a bridge there, and how far along it the point is), the ground graded to them, and the pieces of road
   *  within a tile (for drawing). */
  const ROAD_W = [7, 4.5], ROAD_REACH = 64;
  function roadQuery(Rd, R) {
    const { P, H, B, L, K } = Rd, ns = P.length / 3, SEGL = new Int32Array(ns), ALG = new Float32Array(ns), G = 48, grid = new Map();
    const key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
    for (let l = 0; l + 1 < L.length; l++) { let acc = 0; for (let i = L[l]; i < L[l + 1]; i++) { SEGL[i] = l; ALG[i] = acc; if (i + 1 < L[l + 1]) acc += R * Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1], P[i * 3 + 5] - P[i * 3 + 2]); }
      for (let i = L[l]; i + 1 < L[l + 1]; i++) { const lo = [0, 1, 2].map((c) => Math.floor((Math.min(P[i * 3 + c], P[i * 3 + 3 + c]) * R - ROAD_REACH) / G)), hi = [0, 1, 2].map((c) => Math.floor((Math.max(P[i * 3 + c], P[i * 3 + 3 + c]) * R + ROAD_REACH) / G));
        for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const kk = key(a, b, c); let v = grid.get(kk); if (!v) grid.set(kk, v = []); v.push(i); } } }
    const Q = { x: NaN, y: 0, z: 0, d: Infinity, h: 0, w: 0, kind: 0, bridge: 0, fx: 0, fy: 0, fz: 0, along: 0, line: -1 };
    function ask(x, y, z) {
      if (x === Q.x && y === Q.y && z === Q.z) return Q; Q.x = x; Q.y = y; Q.z = z; Q.d = Infinity; Q.line = -1;
      const px = x * R, py = y * R, pz = z * R, v = grid.get(key(Math.floor(px / G), Math.floor(py / G), Math.floor(pz / G))); if (!v) return Q;
      for (const i of v) { const ax = P[i * 3] * R, ay = P[i * 3 + 1] * R, az = P[i * 3 + 2] * R, ex = P[i * 3 + 3] * R - ax, ey = P[i * 3 + 4] * R - ay, ez = P[i * 3 + 5] * R - az, l2 = ex * ex + ey * ey + ez * ez || 1e-9, t = clamp(((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / l2, 0, 1);
        const d = Math.hypot(px - ax - ex * t, py - ay - ey * t, pz - az - ez * t); if (d >= Q.d) continue; const l = SEGL[i], el = Math.sqrt(l2);
        Q.d = d; Q.h = H[i] + (H[i + 1] - H[i]) * t; Q.kind = K[l]; Q.w = ROAD_W[K[l]]; Q.bridge = B[i] && B[i + 1] ? 1 : B[i] || B[i + 1] ? (t < 0.5 ? B[i] : B[i + 1]) : 0; Q.fx = ex / el; Q.fy = ey / el; Q.fz = ez / el; Q.along = ALG[i] + el * t; Q.line = l; }
      return Q;
    }
    /** The ground graded to the road: level across it and its shoulders, cut or filled beside it no steeper than 0.75. */
    function grade(x, y, z, e) { const q = ask(x, y, z); if (q.d === Infinity || q.bridge) return e; const s = q.d - (q.w / 2 + 1.2); if (s <= 0) return q.h; const k = s * 0.75, f = 1 - sstep(ROAD_REACH * 0.6, ROAD_REACH - 2, q.d); return e + (q.h + clamp(e - q.h, -k, k) - e) * f; }
    /** The pieces of road over a tile (face f, level Lv, ix, iy): [ax, ay, az (relative to c), width, bx, by, bz, code] eight
     *  numbers each, at most `max`, simplified (fewer, longer pieces) as far as the tile's own detail allows. code: the distance
     *  along the road at a, mod 960 m, plus 1000 for a lane, plus 2000 where it is a bridge (drawn as one, not on the ground). */
    function inTile(f, Lv, ix, iy, c, max) {
      const size = 2 / (1 << Lv), u0 = -1 + ix * size, v0 = -1 + iy * size, pad = size * 0.05 + 12 / R * 4 / PI, runs = [];
      for (let l = 0; l + 1 < L.length; l++) { let cur = null; for (let i = L[l]; i < L[l + 1]; i++) { const fc = dirFace(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), inside = fc[0] === f && fc[1] >= u0 - pad && fc[1] <= u0 + size + pad && fc[2] >= v0 - pad && fc[2] <= v0 + size + pad;
          if (inside) { if (!cur) { cur = []; if (i > L[l]) cur.push(i - 1); runs.push(cur); } cur.push(i); } else if (cur) { cur.push(i); cur = null; } } }
      if (!runs.length) return null;
      const res = tileEdge(R, Lv) / 48, pt = (i) => [P[i * 3] * R, P[i * 3 + 1] * R, P[i * 3 + 2] * R];
      const simp = (run, tol) => { const keep = new Uint8Array(run.length); keep[0] = keep[run.length - 1] = 1; const st = [[0, run.length - 1]];
        while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const A = pt(run[a]), Bp = pt(run[b]), e = [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]], l2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1e-9; let worst = -1, wd = 0;
          for (let q = a + 1; q < b; q++) { const p = pt(run[q]), t = clamp(((p[0] - A[0]) * e[0] + (p[1] - A[1]) * e[1] + (p[2] - A[2]) * e[2]) / l2, 0, 1), d = Math.hypot(p[0] - A[0] - e[0] * t, p[1] - A[1] - e[1] * t, p[2] - A[2] - e[2] * t); if (d > wd || B[run[q]] !== B[run[a]]) { wd = B[run[q]] !== B[run[a]] ? Infinity : d; worst = q; } }
          if (wd > tol) { keep[worst] = 1; st.push([a, worst], [worst, b]); } }
        return run.filter((i, q) => keep[q]); };
      let tol = Math.max(0.5, res * 0.5), segs = null;
      for (let it = 0; it < 12; it++) { segs = []; for (const run of runs) { const r = simp(run, tol); for (let q = 0; q + 1 < r.length; q++) segs.push([r[q], r[q + 1]]); } if (segs.length <= max) break; tol *= 2; }
      if (segs.length > max) { segs.sort((a, b) => K[SEGL[a[0]]] - K[SEGL[b[0]]]); segs.length = max; }
      const out = new Float32Array(segs.length * 8);
      segs.forEach(([a, b], q) => { const l = SEGL[a], A = pt(a), Bp = pt(b), lift = (i) => H[i];
        out.set([A[0] / R * (R + lift(a)) - c[0], A[1] / R * (R + lift(a)) - c[1], A[2] / R * (R + lift(a)) - c[2], ROAD_W[K[l]], Bp[0] / R * (R + lift(b)) - c[0], Bp[1] / R * (R + lift(b)) - c[1], Bp[2] / R * (R + lift(b)) - c[2], ALG[a] % 960 + K[l] * 1000 + (B[a] && B[b] ? 2000 : 0)], q * 8); });
      return out;
    }
    /** The bridges: each run of bridge points with the road's points either side of it, [[i0, …, i1], …]. */
    function bridges() { const out = []; for (let l = 0; l + 1 < L.length; l++) { let cur = null; for (let i = L[l]; i < L[l + 1]; i++) { if (B[i]) { if (!cur) { cur = [Math.max(L[l], i - 1)]; out.push(cur); } cur.push(i); } else if (cur) { cur.push(i); cur = null; } } } return out; }
    // Short, camera-local batches of gravel. Use the road's segment index
    // and a fixed seed per segment so turning or reversing never moves a chip.
    function gravelSites(up, emit) {
      const [x,y,z] = up.map(v => v*R);
      const segments = grid.get(key(Math.floor(x/G), Math.floor(y/G), Math.floor(z/G)));
      if (!segments) return;
      for (const i of segments) {
        if (K[SEGL[i]] !== 1 || B[i] || B[i+1]) continue;
        const a = [0,1,2].map(k => P[i*3+k]*R);
        const d = [0,1,2].map(k => P[i*3+k+3]*R-a[k]);
        const length = Math.hypot(...d);
        if (!length || Math.hypot(a[0]-x,a[1]-y,a[2]-z) > length+21) continue;
        const dir = d.map(v => v/length), side = [
          (a[1]*dir[2]-a[2]*dir[1])/R,(a[2]*dir[0]-a[0]*dir[2])/R,(a[0]*dir[1]-a[1]*dir[0])/R
        ];
        let seed = Math.imul(i+1,2654435761);
        const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const rows = Math.ceil(length/.48), width = ROAD_W[1]-.46;
        for (let j=0;j<rows;j++) for (let k=0;k<9;k++) {
          const t=(j+rand())/rows, across=((k+rand())/9-.5)*width, variation=rand();
          const px=a[0]+t*d[0]+side[0]*across, py=a[1]+t*d[1]+side[1]*across, pz=a[2]+t*d[2]+side[2]*across;
          if ((px-x)**2+(py-y)**2+(pz-z)**2>19*19) continue;
          const r=Math.hypot(px,py,pz), u=[px/r,py/r,pz/r], q=ask(...u);
          if (q.line!==SEGL[i]||q.bridge||q.d>q.w*.5-.12) continue;
          emit(u,q.h,dir,(H[i+1]-H[i])/length,variation);
        }
      }
    }
    return { gravelSites, ask, grade, inTile, bridges, lineOf: (i) => SEGL[i], data: Rd, width: (k) => ROAD_W[k], towns: Rd.T.length / 3, lines: L.length - 1, points: ns };
  }
  /** D-INFINITY ON AN IRREGULAR FAN (Tarboton 1997, generalised). A cell's n neighbours in its own tangent plane (xs, ys:
   *  metres east and north of it; dz: their height less its own), at any spacing and in any order (the cube-sphere's cells are
   *  not square, and turn at a face's edge). The fan is sorted by bearing; each pair of neighbours next to each other (less
   *  than half a turn apart) is a FACET, the plane through the cell and the two. The steepest descent of each facet is
   *  found; if it falls inside the facet, the flow is split between the two by angle (all to the first at its bearing, all to
   *  the second at the other's); if not, the facet's steeper edge takes it all. Into out: [first, second, the first's share,
   *  the slope (m/m)], the first two indices into the fan. Returns the slope, or -1 if nothing is downhill. On a square
   *  grid this is Tarboton's own (test/planetenv.test.js: STRATA v4's control, 1 - 19/45 on a plane falling 19° off east). */
  const FAN = new Int32Array(8), FANA = new Float64Array(8);
  function dinfFan(xs, ys, dz, n, out) {
    for (let i = 0; i < n; i++) { const a = Math.atan2(ys[i], xs[i]); let j = i; while (j > 0 && FANA[j - 1] > a) { FANA[j] = FANA[j - 1]; FAN[j] = FAN[j - 1]; j--; } FANA[j] = a; FAN[j] = i; }
    let best = 0, found = false;
    for (let q = 0; q < n; q++) { const a = FAN[q], b = FAN[(q + 1) % n], ta = FANA[q]; let gap = FANA[(q + 1) % n] - ta; if (n === 1) break; if (gap <= 0) gap += 2 * PI; if (gap >= PI - 1e-9) continue;
      const det = xs[a] * ys[b] - ys[a] * xs[b]; if (Math.abs(det) < 1e-12) continue;
      const gx = (dz[a] * ys[b] - ys[a] * dz[b]) / det, gy = (xs[a] * dz[b] - dz[a] * xs[b]) / det, gm = Math.hypot(gx, gy);
      if (gm > 1e-12) { let rel = Math.atan2(-gy, -gx) - ta; while (rel < 0) rel += 2 * PI; while (rel >= 2 * PI) rel -= 2 * PI;
        if (rel <= gap) { if (gm > best) { best = gm; out[0] = a; out[1] = b; out[2] = 1 - rel / gap; out[3] = gm; found = true; } continue; } }
      for (const v of [a, b]) { const s = -dz[v] / Math.hypot(xs[v], ys[v]); if (s > best) { best = s; out[0] = v; out[1] = v; out[2] = 1; out[3] = s; found = true; } } }
    if (n === 1 && dz[0] < 0) { const s = -dz[0] / Math.hypot(xs[0], ys[0]); out[0] = 0; out[1] = 0; out[2] = 1; out[3] = s; return s; }
    return found ? best : -1;
  }
  /** The rivers and lakes as answers (hydrology's data, here or sent from a worker). */
  function hydroQuery(D) {
    const { R, N, cell, LK, levels, PCA, first } = D, PCH = D.PCH || null, OCD = D.OC || null, lakes = Array.from(levels, (level, i) => ({ level, dry: !!D.dry[i], kind: D.lkind ? D.lkind[i] : 0, area: D.larea ? D.larea[i] : 0, deep: D.ldeep ? D.ldeep[i] : 0, wet: D.lwet ? D.lwet[i] : 0 })), dd = [0, 0, 0];
    const cellOf = (x, y, z) => { const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, a, b;
      if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } } else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } } else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
      return (f * N + Math.min(N - 1, Math.floor((Math.atan(b) * 4 / PI + 1) / 2 * N))) * N + Math.min(N - 1, Math.floor((Math.atan(a) * 4 / PI + 1) / 2 * N)); };
    /* THE QUESTION. What water there is at a direction: the nearest river's piece within reach (its distance, width, depth
     * and level there), and the lake the place is in or beside. Into `Q` (kept: the same point asked twice is answered once). */
    // fx, fy, fz: which way the river flows there (a unit vector along the ground); v: how fast (m/s); fall: 1 at a waterfall.
    // c: the nearest piece's class (0 permanent, 1 intermittent, 2 ephemeral); ww: the width its water covers (all of the bed in a
    // permanent stream; the middle of it, 0.7 of the width, in an intermittent one, whose water stands half its depth lower;
    // none in an ephemeral one, whose bed is dry); see water().
    const NX9 = [1, 0, 1, 2, 0, 2, 0, 1, 2], NY9 = [1, 0, 0, 0, 1, 1, 2, 2, 2]; // where each of near9 lies (0 the cell before the point's own, 1 its own, 2 the one after)
    const Q = { x: NaN, y: 0, z: 0, d: Infinity, w: 0, ww: 0, c: 0, D: 0, L: 0, Le: 0, g: 1, S: -Infinity, lake: -1, mask: 0, lakeNear: -1, dry: -1, ocean: 1, fx: 0, fy: 0, fz: 0, v: 0, fall: 0 }, near9 = new Int32Array(9), WETW = [1, Math.SQRT1_2, 0];
    function ask(x, y, z) {
      if (x === Q.x && y === Q.y && z === Q.z) return Q; Q.x = x; Q.y = y; Q.z = z; Q.d = Infinity; Q.ww = 0; Q.c = 0; Q.ch = 0; Q.g = 1; Q.S = -Infinity; Q.lake = -1; Q.mask = 0; Q.lakeNear = -1; Q.dry = -1; Q.ocean = 1;
      const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let f, a, b;
      if (ax >= ay && ax >= az) { if (x > 0) { f = 0; a = -z / ax; b = y / ax; } else { f = 1; a = z / ax; b = y / ax; } } else if (ay >= az) { if (y > 0) { f = 2; a = x / ay; b = -z / ay; } else { f = 3; a = x / ay; b = z / ay; } } else if (z > 0) { f = 4; a = x / az; b = y / az; } else { f = 5; a = -x / az; b = y / az; }
      const fi = (Math.atan(a) * 4 / PI + 1) / 2 * N, fj = (Math.atan(b) * 4 / PI + 1) / 2 * N, i = Math.min(N - 1, Math.floor(fi)), j = Math.min(N - 1, Math.floor(fj)), k = (f * N + j) * N + i;
      near9[0] = k; const inner = i > 0 && j > 0 && i < N - 1 && j < N - 1; for (let q = 0; q < 8; q++) { const di = q < 3 ? q - 1 : q === 3 ? -1 : q === 4 ? 1 : q - 6, dj = q < 3 ? -1 : q < 5 ? 0 : 1; if (inner) near9[q + 1] = k + dj * N + di; else { faceDir(f, -1 + (i + 0.5 + di) * 2 / N, -1 + (j + 0.5 + dj) * 2 / N, dd); near9[q + 1] = cellOf(dd[0], dd[1], dd[2]); } }
      // The ocean: ground under the sea's level is the sea's unless the point is in or beside a closed basin under it (one
      // of its nine cells is the basin's, none the ocean's: see oceanCells).
      if (OCD) { let inl = 0; for (let q = 0; q < 9; q++) { const o = OCD[near9[q]]; if (o === 1) { inl = 0; break; } if (o === 2) inl = 1; } Q.ocean = inl ? 0 : 1; }
      // The lake: how much of the nine cells round the point are lake, weighed by a smooth bell over them (a quadratic
      // B-spline, so the shore is a curve and not the cells' stair). Q.mask is that, less LAKE_T, scaled: over 0 is the
      // lake's own water (as far as its ground is under its level), 0 its shore line, under 0 the shore's rim (see channel).
      { const dx = fi - i - 0.5, dy = fj - j - 0.5, bx = [(0.5 - dx) * (0.5 - dx) / 2, 0.75 - dx * dx, (0.5 + dx) * (0.5 + dx) / 2], by = [(0.5 - dy) * (0.5 - dy) / 2, 0.75 - dy * dy, (0.5 + dy) * (0.5 + dy) / 2];
        let m = 0, wb = 0; for (let q = 0; q < 9; q++) { const id = LK[near9[q]]; if (id < 0) continue; if (lakes[id].dry) { Q.dry = id; continue; }
          const w = bx[NX9[q]] * by[NY9[q]]; m += w; if (w > wb) { wb = w; Q.lake = id; } }
        if (Q.lake >= 0) { Q.lakeNear = Q.lake; Q.mask = (m - LAKE_T) / (1 - LAKE_T); } }
      // The river: the nearest piece among the nine cells', by distance less half its width.
      const px = x * R, py = y * R, pz = z * R; let best = Infinity, bo = -1, bbt = 0;
      for (let q = 0; q < 9; q++) { const c = near9[q]; for (let s = first[c]; s < first[c + 1]; s++) { const o = s * HS, wm = Math.max(PCA[o + 11], PCA[o + 17]);
        if (Math.hypot(px - PCA[o + 13], py - PCA[o + 14], pz - PCA[o + 15]) - PCA[o + 16] - wm / 2 > Math.min(best, 3 * wm + 30)) continue;
        // Distance to the curve: four straight steps along it.
        let qx = PCA[o], qy = PCA[o + 1], qz = PCA[o + 2], bd = Infinity, bt = 0;
        for (let st = 1; st <= 4; st++) { const t = st / 4, u = 1 - t, rx = u * u * PCA[o] + 2 * u * t * PCA[o + 3] + t * t * PCA[o + 6], ry = u * u * PCA[o + 1] + 2 * u * t * PCA[o + 4] + t * t * PCA[o + 7], rz = u * u * PCA[o + 2] + 2 * u * t * PCA[o + 5] + t * t * PCA[o + 8];
          const ex = rx - qx, ey = ry - qy, ez = rz - qz, l2 = ex * ex + ey * ey + ez * ez || 1e-9, h = clamp(((px - qx) * ex + (py - qy) * ey + (pz - qz) * ez) / l2, 0, 1), dd = Math.hypot(px - qx - ex * h, py - qy - ey * h, pz - qz - ez * h);
          if (dd < bd) { bd = dd; bt = (st - 1 + h) / 4; } qx = rx; qy = ry; qz = rz; }
        const w = PCA[o + 11] + (PCA[o + 17] - PCA[o + 11]) * bt * bt; if (bd - w / 2 < best) { best = bd - w / 2; Q.d = bd; Q.w = w; Q.c = PCA[o + 18] || 0; Q.ch = PCH ? PCH[o / HS] : 0; Q.ww = w * WETW[Q.c]; Q.D = PCA[o + 12] * (1 + (w / PCA[o + 11] - 1) * 0.3); Q.L = Q.Le = PCA[o + 9] + (PCA[o + 10] - PCA[o + 9]) * bt; bo = o; bbt = bt; } } }
      if (bo >= 0) { // the way it flows (the curve's tangent there) and how fast (Manning: the fall of the water over the piece, and its depth)
        const o = bo, t = bbt, u = 1 - t; let tx = 2 * u * (PCA[o + 3] - PCA[o]) + 2 * t * (PCA[o + 6] - PCA[o + 3]), ty = 2 * u * (PCA[o + 4] - PCA[o + 1]) + 2 * t * (PCA[o + 7] - PCA[o + 4]), tz = 2 * u * (PCA[o + 5] - PCA[o + 2]) + 2 * t * (PCA[o + 8] - PCA[o + 5]);
        const up = tx * x + ty * y + tz * z; tx -= x * up; ty -= y * up; tz -= z * up; const tl = Math.hypot(tx, ty, tz) || 1; Q.fx = tx / tl; Q.fy = ty / tl; Q.fz = tz / tl;
        const run = Math.hypot(PCA[o + 6] - PCA[o], PCA[o + 7] - PCA[o + 1], PCA[o + 8] - PCA[o + 2]) * 1.08 + 1, S = Math.max(0, PCA[o + 9] - PCA[o + 10]) / run;
        Q.v = clamp(22 * Math.pow(Q.D * 0.8, 0.667) * Math.sqrt(S + 2e-5), 0.15, 9); Q.fall = S > 0.33 ? 1 : 0; } else { Q.v = 0; Q.fall = 0; }
      return Q;
    }
    /** The ground with its valleys cut into it, and the fans laid down where they open: each valley's floor at its own
     *  height (between its two ends), as wide as the piece says, then its sides up to the ground at their slope; faded to
     *  nothing over the outer quarter of its reach, so it meets the ground without a step. */
    const { VCA, VL, vfirst, HV } = D;
    const DEPO_MAX = 6;
    function valley(x, y, z, e) {
      if (!VCA || !VL.length) return e; ask(x, y, z); const px = x * R, py = y * R, pz = z * R; let lo = e, hi = -Infinity;
      for (let q = 0; q < 9; q++) { const c = near9[q]; if (q && c === near9[0]) continue; for (let s = vfirst[c]; s < vfirst[c + 1]; s++) { const o = VL[s] * HV, reach = VCA[o + 10];
        const ax = VCA[o], ay = VCA[o + 1], az = VCA[o + 2], ex = VCA[o + 3] - ax, ey = VCA[o + 4] - ay, ez = VCA[o + 5] - az, l2 = ex * ex + ey * ey + ez * ez || 1e-9, t = clamp(((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / l2, 0, 1);
        const d = Math.hypot(px - ax - ex * t, py - ay - ey * t, pz - az - ez * t); if (d >= reach) continue; const fade = 1 - sstep(reach * 0.7, reach, d);
        if (VCA[o + 11]) { const top = VCA[o + 6] - d * VCA[o + 9]; if (top > e) hi = Math.max(hi, e + Math.min(top - e, DEPO_MAX) * fade); continue; } // a fan (1), or a filled hollow's flat (2: no slope); never deeper than a fan's apex can be (where it spreads over a drop, as a lake's steep shore)
        const sfc = VCA[o + 6] + (VCA[o + 7] - VCA[o + 6]) * t + Math.max(0, d - VCA[o + 8] - (VCA[o + 12] - VCA[o + 8]) * t) * VCA[o + 9]; if (sfc < e) lo = Math.min(lo, e + (sfc - e) * fade); } }
      return hi > lo ? hi : lo;
    }
    /** The ground with the rivers cut into it and the lakes' rims kept above their water (valleys and all: see channel). */
    function carve(x, y, z, e) { return channel(x, y, z, valley(x, y, z, e)); }
    /** The rivers' own cut, and the lakes' rims, on ground that has its valleys already. */
    function channel(x, y, z, e) {
      const q = ask(x, y, z);
      // WHERE A RIVER MEETS STANDING WATER (the sea, or the lake the place lies in): its own level is eased down to that
      // water's over the last 0.6 m of ground above it, so the river arrives at the sea's level and not above it; its low
      // banks stop at the shore (they are not built out into the water); and its bed's cut dies out as the water deepens.
      if (q.d < Infinity) { const S = q.lake >= 0 && q.mask > 0 ? lakes[q.lake].level : 0, g = sstep(0, 0.6, e - S), L = S + (q.L - S) * g, s = q.d - q.w / 2, cut = 1 - sstep(0, 1.5, S - e); q.S = S; q.g = g; q.Le = L;
        if (s < 3 * q.w + 30) e = Math.min(e, L + 0.2 + Math.max(0, s) * 0.3); if (s > 0 && s < 1.5 && g > 0) e = Math.max(e, L + 0.12 * (1 - s / 1.5) * g); if (s <= 0 && cut > 0) { const r = 2 * q.d / q.w; e = Math.min(e, L - Math.max(0.05, q.D * (1 - r * r)) * cut); } }
      // A LAKE'S SHORE. Under its water (Q.mask over 0) the bed shelves down from the shore line, gently at first and then
      // steeper, and never stands higher than that shelf: so the water deepens from nothing at the line, the line is where
      // the lake's smooth outline is (not where a step in its bed happens to fall between the points of a tile), and deeper
      // in, where the shelf has fallen away, the lake keeps its own bed.
      // And never above its water inside the line (a bump of the fine detail would be an islet seen close and gone from afar).
      if (q.lake >= 0 && q.mask > 0) { const lv = lakes[q.lake].level, x = q.mask * (1 - LAKE_T) * cell, sh = lv - (0.06 * x + 0.004 * x * x) / Math.max(1 - q.mask, 1e-3); if (e < sh) e = sh; if (e > lv - 0.3 * q.mask) e = lv - 0.3 * q.mask; }
      // A LAKE'S RIM, outside the lake: rising from its water's level at the shore line to a hand above it a few metres
      // back. It is not built across a river that runs INTO the lake (there the river's own bed and banks stand, down to the
      // lake); where a river runs OUT, the rim is the lake's sill, and the water spills over it in the river's bed, a hand
      // deep, at the lake's level, until the rim ends and it falls away.
      if (q.lakeNear >= 0 && q.mask <= 0) { const lv = lakes[q.lakeNear].level, rim = lv + 0.1 * Math.min(1, -q.mask * (1 - LAKE_T) * cell / 8); if (e < rim) { const s = q.d < Infinity ? q.d - q.w / 2 : Infinity;
        if (s >= 2) e = rim; else if (q.L >= lv - 0.05 || q.L < lv - 1) e += (rim - e) * sstep(0, 2, s); // into the lake, or a river passing beside it well below its water (not its outlet): its bed stands, the rim a bank beside it
        else if (s > 0) e = Math.max(e, lv + 0.02 + 0.08 * sstep(0, 2, s)); else { const r = 2 * q.d / q.w; e = Math.max(e, lv - 0.12 * (1 - r * r)); q.Le = lv + 0.02; q.g = 1; q.S = lv - 1; } } }
      return e;
    }
    const FQ = { k: -1, area: 0, drain: 0, head: NaN }, field = D.AREA && D.DRN ? (x, y, z) => { const k = cellOf(x, y, z); FQ.k = k; FQ.area = D.AREA[k]; FQ.drain = D.DRN[k]; FQ.head = D.HEAD ? D.HEAD[k] : NaN; return FQ; } : null;
    const LIVE = new Set(LK); return { N, cell, lakes, data: D, ask, carve, valley, channel, field, routing: D.routing || 'd8', lakeLedger: D.lakeLedger || null, lakeLevel: (id) => lakes[id].level, stats: () => ({ N, cell, lakes: lakes.filter((l, i) => !l.dry && LIVE.has(i)).length, dryLakes: lakes.filter((l, i) => l.dry && LIVE.has(i)).length, streams: D.streams, channelHa: (D.A0 || 0) / 1e4, classHa: [(D.Ap || D.A0 || 0) / 1e4, (D.Ai || D.A0 || 0) / 1e4, (D.A0 || 0) / 1e4], pieces: PCA.length / HS, valleys: D.valleys || 0, fans: D.fans || 0 }) };
  }

  function make(params, edits) {
    const p = normalize(params), R = p.radius, s0 = p.seed * 193 + 11, N = (k) => makeNoise3(s0 + k);
    const nW1 = N(1), nW2 = N(2), nW3 = N(3), nC = N(4), nK = N(5), nR = N(6), nH = N(7), nD = N(8), nE = N(9), nT = N(10), nQ = N(11), nB = N(12), nX = N(13), nV = N(14), nG = N(15);
    // The mountains' height goes with the root of the radius: a tenth of the radius on a tiny world, a hundredth on a large one.
    const peak = 3.2 * Math.sqrt(R) * p.relief, lamM = clamp(R * 0.3, 900, 7000), fM = R / lamM, fH = R / 650, fD = R / 70, fE = R / 11, hillA = Math.min(peak * 0.14, 50 * p.relief);
    // Octaves down to a wavelength of two cells, the last in part (see fbm3); octs0 may be none at all, faded out.
    const octs = (lambda, res, max) => clamp(Math.log2(lambda / (2 * res)) + 1, 1, max), octs0 = (lambda, res, max) => clamp(Math.log2(lambda / (2 * res)) + 1, 0, max);
    const seaBias = 0.09 + 0.23 * p.sea, RG = p.ridge, SH = p.sharp, nBelt = RG > 0 ? N(16) : null, nS = N(17), fS = R / 900, SSTEP = clamp(peak * 0.07, 6, 60), HK = SH === 1 ? 1 : Math.pow(1 / SH, 0.8);
    let index = null, strokes = []; const NODES = new Map(); // NODES: the broad fall of the land, kept for the gullies (see GULLIES below)
    function setEdits(list) { strokes = []; index = null; NODES.clear(); for (const st of list || []) addEdit(st); }
    /** One more stroke, over those already made. */
    function addEdit(st) { NODES.clear(); if (!index) index = new Map(); if (editFile(index, R, st)) strokes.push(st); if (!strokes.length) index = null; }
    let H = null; // the rivers and lakes (hydrology), once asked for
    /** The ground at a direction (m above the sea), sampled at about `res` metres: as generated, as edited, with the rivers cut in. */
    let RD = null; // the roads, once made (with the rivers)
    // The rivers' beds and the roads' cuttings fade out over a range of detail, not at one: a coarse tile shows them
    // shallower, then not at all, and the next finer tile does not find a valley or a cutting that was not there before.
    function elev(x, y, z, res) { res = res || 0.5; let e = ground(x, y, z, res); if (gullyOf(x, y, z, res, e, GO)) e += GO[0]; if (bogOf(x, y, z, res, e, BO)) e += BO[0];
      if (H) { const wv = 1 - sstep(H.cell * 3, H.cell * 6, res); if (wv > 0) { const v = H.valley(x, y, z, e); e += (v - e) * wv; }
        const w = 1 - sstep(H.cell * 2, H.cell * 4, res); if (w > 0) { const c = H.channel(x, y, z, e); e += (c - e) * w; } }
      if (RD) { const w = 1 - sstep(40, 90, res); if (w > 0) { const g = RD.grade(x, y, z, e); e += (g - e) * w; } }
      return e; }
    /** What water there is at a direction, into out: [its surface (m; the ground's own height where there is none), the ground
     *  under it, its kind (0 none, 1 sea, 2 lake, 3 river), the level of the water beside it if it is within a few metres
     *  (NaN otherwise: a shore's height is measured from it)]. Returns the kind. */
    function water(x, y, z, res, out) {
      const e = elev(x, y, z, res); out[1] = e; out[3] = NaN; out[4] = GO[1]; out[5] = BO[1]; // [5]: the peatland's ridges and pools (bogOf).   [4]: the gullies' ridge map there, as elev worked it out
      // A river is a river while its water stands above the sea's or its lake's (see channel: q.Le its level here, eased down
      // to that water's where it meets it; q.g how much of a river it still is). Past that it is the sea, or the lake.
      // Its water: over the whole bed of a permanent stream; in an intermittent one half its depth lower, so over the middle of
      // the bed only (q.ww); none in an ephemeral one (a dry bed).
      const q = H ? H.ask(x, y, z) : null, lw = q ? (q.c === 1 ? q.Le - 0.5 * q.D : q.Le) : 0, river = q && q.d < q.ww / 2 && q.g > 0.02 && lw > q.S + 0.05;
      // Below the sea's level is the sea, unless it is the bed of a lake that stands above it (most of the way inside the lake).
      const inLake = q && q.lake >= 0 && q.mask > 0 && e < H.lakeLevel(q.lake); // a lake's own water (see ask: inside its shore line) is the lake's, whatever is beside it
      if (e < 0 && !river && !inLake && (!q || q.ocean)) { out[0] = 0; out[2] = 1; out[3] = 0; return 1; }
      out[0] = e; out[2] = 0; if (!H) return 0;
      if (river) { out[0] = Math.max(e, lw); out[2] = 3; out[3] = lw; return 3; }
      if (q.lake >= 0 && q.mask > 0) { const lv = H.lakeLevel(q.lake); out[3] = lv; if (e < lv) { out[0] = lv; out[2] = 2; return 2; } }
      if (q.ww > 0 && q.d < q.ww / 2 + 6) out[3] = lw; else if (q.lakeNear >= 0 && isNaN(out[3])) out[3] = H.lakeLevel(q.lakeNear);
      return 0;
    }
    /* WHAT KIND OF WATER. The plain facts of the water a place is in or beside, for waterlab.js's classify (a river or a
     * stream by its width, an estuary where it runs at the sea's level; a lake, or a wetland where it is shallow and its
     * country wet). The globe's stones and a square landed from the planet ask this of the same place, so they agree.
     * Into the object returned (the same each time): width, the river's there in metres (0: none within a few metres of its
     * bank); tidal; lake (a lake's water or its shore); area (m²); depth (about its mean, m); wet (0..1). */
    const WFX = { width: 0, tidal: false, lake: false, area: 0, depth: 0, wet: 0, closed: false, seasonal: false, reach: '' }, REACH_NAMES = ['', 'bedrock', 'gravel', 'meander', 'wetland'];
    function waterFacts(x, y, z) {
      WFX.width = 0; WFX.tidal = false; WFX.lake = false; WFX.area = 0; WFX.depth = 0; WFX.wet = 0; WFX.closed = false; WFX.seasonal = false; WFX.reach = ''; if (!H) return WFX; const q = H.ask(x, y, z);
      if (q.ww > 0 && q.d < q.ww / 2 + 8) { WFX.width = q.ww; WFX.tidal = q.L < 0.6; WFX.reach = REACH_NAMES[q.ch] || ''; }
      const id = q.lake >= 0 && q.mask > 0 ? q.lake : q.lakeNear; if (id >= 0 && !H.lakes[id].dry) { const l = H.lakes[id]; WFX.lake = true; WFX.area = l.area; WFX.depth = l.deep * 0.5; WFX.wet = l.wet; WFX.closed = l.kind > 0; WFX.seasonal = l.kind === 2; }
      return WFX;
    }
    /** The slope of the coast at a place (degrees), over about 25 m: what makes a shore a beach or a rocky one. Asked of the
     *  ground at one fixed detail, so the answer is the same on the globe and in a landed square. */
    function coastSlope(x, y, z) {
      const fr = frame([x, y, z]), k = 12 / R, at = (a, b) => { const d = [x + (fr.e[0] * a + fr.n[0] * b) * k, y + (fr.e[1] * a + fr.n[1] * b) * k, z + (fr.e[2] * a + fr.n[2] * b) * k], l = Math.hypot(d[0], d[1], d[2]); return elev(d[0] / l, d[1] / l, d[2] / l, 6); };
      return Math.atan(Math.hypot(at(1, 0) - at(-1, 0), at(0, 1) - at(0, -1)) / 24) * 57.29578;
    }
    const wo = [0, 0, 0, 0];
    /** Where one stands at a direction: the ground, or the water over it. */
    const surface = (x, y, z, res) => { water(x, y, z, res, wo); return wo[0]; };
    /** The ground: as generated and edited, and with the evolution layer where one has been made (experimental, setEvolution). */
    function ground(x, y, z, res) { const e = groundBase(x, y, z, res); return EVQ ? e + EVQ.at(x, y, z) : e; }
    function groundBase(x, y, z, res) {
      const e = natural(x, y, z, res); if (!index) return e; const l = index.get(editCell(x, y, z)); if (!l || !l.sculpt.length) return e; let h = e;
      for (const st of l.sculpt) { const dd = R * Math.sqrt(Math.max(0, 2 - 2 * (x * st.d[0] + y * st.d[1] + z * st.d[2]))); if (dd >= st.r) continue; const t = 1 - dd / st.r, w = t * t * (3 - 2 * t); h = st.m === 'flat' ? h + (st.a - h) * w : h + st.a * w; }
      return h;
    }
    /* GULLIES (2.14; gullies.js): the slopes cut by gullies that run down them, the smaller branching from the larger. They
     * are part of the ground's height, worked out where a height is asked for (when a tile or a square is made), so the
     * globe, the trees on it and a landed square have the same ones, and a frame costs no more for them.
     *   WIDTH   the widest lam metres apart (a twelfth of the mountains' own spacing), then halves of it down to some 13 m;
     *           each only where the detail asked for can show it, so far tiles, the rivers' grid and the erosion's have none:
     *           the rivers run where they did.
     *   FALL    they follow the land's broad fall: the slope between places FS metres apart (kept once worked out).
     *   WHERE   not under the sea or on the first metres above it, not at a river's or a lake's edge, not where the ground has
     *           been shaped by hand.
     * Into out: the height to add (m; 0 on a planet without them), and the ridge map (1 a rib, −1 a bed), which every planet
     * has, for the shading. Returns whether there is any gully there. */
    const GLib = gulliesLib(), GO = [0, 0], glam = clamp(lamM / 12, 75, 200), GOPT = GLib ? { lam: glam, octaves: GLib.octavesFor(glam, 13), depth: 0.11, gain: 0.42, seed: p.seed * 31 + 7, res: 1 } : null, GK = p.gully / 60;
    const FN = Math.max(8, Math.round(PI * R / 2 / 80)), FS = PI * R / 2 / FN, nd = [0, 0, 0];
    const nodeKey = (f, i, j) => (f * (FN + 8) + j + 3) * (FN + 8) + i + 3;
    function nodeHeight(f, i, j) { const k = -1 - nodeKey(f, i, j); let v = NODES.get(k); if (v === undefined) { faceDir(f, i / FN * 2 - 1, j / FN * 2 - 1, nd); v = ground(nd[0], nd[1], nd[2], FS); NODES.set(k, v); } return v; }
    /** The slope of the land at a node of the face's lattice, over the nodes on either side: a tangent vector (uphill, rise per metre). */
    function nodeFall(f, i, j) {
      const k = nodeKey(f, i, j); let v = NODES.get(k); if (v) return v;
      const at = (a, b) => faceDir(f, a / FN * 2 - 1, b / FN * 2 - 1, [0, 0, 0]), A = at(i - 1, j), B = at(i + 1, j), C = at(i, j - 1), E = at(i, j + 1);
      const ax = (B[0] - A[0]) * R, ay = (B[1] - A[1]) * R, az = (B[2] - A[2]) * R, bx = (E[0] - C[0]) * R, by = (E[1] - C[1]) * R, bz = (E[2] - C[2]) * R, da = nodeHeight(f, i + 1, j) - nodeHeight(f, i - 1, j), db = nodeHeight(f, i, j + 1) - nodeHeight(f, i, j - 1);
      const aa = ax * ax + ay * ay + az * az, ab = ax * bx + ay * by + az * bz, bb = bx * bx + by * by + bz * bz, det = aa * bb - ab * ab || 1, s = (da * bb - db * ab) / det, t = (db * aa - da * ab) / det;
      v = [ax * s + bx * t, ay * s + by * t, az * s + bz * t]; NODES.set(k, v); return v;
    }
    const FG = [0, 0, 0, 0]; // the slope gathered, and the weight it was gathered with
    function addFall(f, uu, vv, w) {
      const a = (uu + 1) / 2 * FN, b = (vv + 1) / 2 * FN, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, A = nodeFall(f, i, j), B = nodeFall(f, i + 1, j), C = nodeFall(f, i, j + 1), D = nodeFall(f, i + 1, j + 1), wa = (1 - u) * (1 - v) * w, wb = u * (1 - v) * w, wc = (1 - u) * v * w, wd = u * v * w;
      for (let q = 0; q < 3; q++) FG[q] += A[q] * wa + B[q] * wb + C[q] * wc + D[q] * wd; FG[3] += w;
    }
    /** The broad fall of the land at a place (from the nodes round it), into FG: a tangent vector, uphill. */
    function broadFall(x, y, z) {
      if (NODES.size > 150000) NODES.clear();
      const F = dirFace(x, y, z); FG[0] = FG[1] = FG[2] = FG[3] = 0; addFall(F[0], F[1], F[2], 1);
      // Within two nodes of a face's edge the next face's lattice counts too, as much as this one's at the edge itself: the two
      // read a slope a little differently, and without this the gullies would step there.
      const E1 = 1 - 4 / FN; if (Math.abs(F[1]) > E1 || Math.abs(F[2]) > E1) { const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
        for (let m = 0; m < 3; m++) { const f = m * 2 + ((m === 0 ? x : m === 1 ? y : z) > 0 ? 0 : 1), c = m === 0 ? ax : m === 1 ? ay : az; if (f === F[0] || c < 1e-6) continue;
          const p1 = (m === 0 ? (f ? z : -z) : m === 1 ? x : f === 4 ? x : -x) / c, p2 = (m === 0 ? y : m === 1 ? (f === 2 ? -z : z) : y) / c, u = Math.atan(p1) * 4 / PI, v = Math.atan(p2) * 4 / PI, w = 1 - sstep(0, 4 / FN, Math.max(Math.abs(u), Math.abs(v)) - 1); if (w > 0) addFall(f, u, v, w); } }
      let gx = FG[0], gy = FG[1], gz = FG[2]; const gu = gx * x + gy * y + gz * z, gw = 1 / FG[3]; gx = (gx - gu * x) * gw; gy = (gy - gu * y) * gw; gz = (gz - gu * z) * gw; FG[0] = gx; FG[1] = gy; FG[2] = gz;
    }
    /** How far a place is left to itself (1 .. 0): not where it was shaped by hand, nor at a river's or a lake's edge. */
    function leftAlone(x, y, z, e) {
      let k = 1; if (index) { const l = index.get(editCell(x, y, z)); if (l) for (const st of l.sculpt) { const dd = R * Math.sqrt(Math.max(0, 2 - 2 * (x * st.d[0] + y * st.d[1] + z * st.d[2]))); if (dd < st.r) { const t = 1 - dd / st.r; k *= 1 - t * t * (3 - 2 * t); } } }
      if (H) { const q = H.ask(x, y, z); if (q.d < Infinity) k *= sstep(q.w * 0.5 + 1, q.w * 0.5 + 16, q.d); if (q.lake >= 0 && q.mask > 0) k = 0; else if (q.lakeNear >= 0) k *= Math.max(sstep(1, 10, e - H.lakeLevel(q.lakeNear)), 1 - sstep(0, LAKE_T, LAKE_T + q.mask * (1 - LAKE_T))); } // easing in from as far out as a lake is noticed
      return k;
    }
    function gullyOf(x, y, z, res, e, out) {
      out[0] = 0; out[1] = 0; if (!GLib || e <= 2 || GLib.shown(glam, res) <= 0) return false; broadFall(x, y, z);
      const gx = FG[0], gy = FG[1], gz = FG[2]; if (gx * gx + gy * gy + gz * gz < 4e-4) return false;
      const k = sstep(2, 14, e) * leftAlone(x, y, z, e); if (k <= 0) return false; GOPT.res = res; GLib.filter(x * R, y * R, z * R, x, y, z, gx, gy, gz, GOPT, out); out[0] *= k * GK; out[1] *= k; return true;
    }
    /* PEATLAND (2.15; bogs.js): open bog and fen where the country is cold or cool, wet and all but level, with the ridges and
     * pools its broad fall gives it. Only on a planet with `peat`; the ridges are in the ground's height, as the gullies are. */
    const BLib = bogsLib(), BO = [0, 0], PK = p.peat / 60, BOPT = { seed: p.seed * 17 + 3, res: 1 }, bc = [0, 0], fPeat = R / 700;
    /** How far a place is open peatland (0 .. 1), by its climate and its broad fall (left in FG). */
    function peatAt(x, y, z, e) {
      if (!BLib || !p.peat || e <= 4) return 0; broadFall(x, y, z); const f = BLib.flat(Math.hypot(FG[0], FG[1], FG[2])); if (f <= 0) return 0;
      climate(x, y, z, e, bc); const k = f * sstep(0.12, 0.17, bc[0]) * (1 - sstep(0.52, 0.6, bc[0])) * sstep(0.44, 0.5, bc[1] + 0.22 * nG(x * fPeat, y * fPeat + 9, z * fPeat));
      return k > 0 ? k * leftAlone(x, y, z, e) : 0;
    }
    function bogOf(x, y, z, res, e, out) {
      out[0] = 0; out[1] = 0; if (!BLib || !p.peat || e <= 4 || BLib.shown(res) <= 0) return false; const k = peatAt(x, y, z, e); if (k <= 0) return false;
      BOPT.res = res; BLib.at(x * R, y * R, z * R, x, y, z, FG[0], FG[1], FG[2], BOPT, out); out[0] *= k * PK; out[1] *= k; return true;
    }
    /** The peatland's map at a place (−1 a pool, 1 a ridge, 0 none), as the ground sampled every res metres shows it. */
    const bog = (x, y, z, res) => { res = res || 0.5; bogOf(x, y, z, res, ground(x, y, z, res), BO); return BO[1]; };
    /** The ground with its gullies, before the rivers are cut in it (what the lie of the land is read from: landform). */
    const relief = (x, y, z, res) => { const e = ground(x, y, z, res); return gullyOf(x, y, z, res, e, GO) ? e + GO[0] : e; };
    /** The ridge map at a place (1 a rib, −1 a gully's bed, 0 none), as the ground sampled every res metres shows it. */
    const gully = (x, y, z, res) => { res = res || 0.5; gullyOf(x, y, z, res, ground(x, y, z, res), GO); return GO[1]; };
    /** The ground as generated, before anything was done to it by hand. */
    function natural(x, y, z, res) {
      res = res || 0.5;
      const wx = x + 0.2 * nW1(x * 1.6, y * 1.6, z * 1.6), wy = y + 0.2 * nW2(x * 1.6 + 9.2, y * 1.6, z * 1.6), wz = z + 0.2 * nW3(x * 1.6, y * 1.6 - 5.4, z * 1.6);
      const c = fbm3(nC, wx * 1.15 + 3.1, wy * 1.15, wz * 1.15, 5) - seaBias; let e, wet;
      if (c > 0) {
        // The mountains: crests of ridged noise where a mask allows them (ranges: the mask wider, the crests longer and
        // higher); rolling: smooth domes from plain noise instead. Sharpness bends their height: over 1, the peaks keep
        // their height and the lower slopes and the hills between them fall away.
        // Ranges also raise belts: long winding bands where a second noise crosses zero, as where plates meet.
        const L = 1 - Math.exp(-c * 4.5); let mk = sstep(0.0, 0.34, fbm3(nK, x * 2.4, y * 2.4 + 7.7, z * 2.4, 3) + 0.06 + (RG < 0 ? 0.1 : 0)) * sstep(0.03, 0.3, c);
        if (RG > 0) mk = Math.max(mk * 0.5, (1 - sstep(0.02, 0.16, Math.abs(fbm3(nBelt, wx * 1.3, wy * 1.3 - 3.3, wz * 1.3, 3)))) * sstep(0.02, 0.2, c));
        e = peak * (0.09 * L + 0.05 * c);
        if (mk > 0.001) {
          let m = RG < 0 ? 1.3 * Math.max(0, 0.5 + 0.55 * fbm3(nR, wx * fM, wy * fM + 2.6, wz * fM, octs(lamM, res, 5)) - 0.22)
            : Math.max(0, ridged3(nR, wx * fM, wy * fM + 2.6, wz * fM, octs(lamM, res, 7)) - 0.22) * (RG > 0 ? 1.35 : 1);
          if (SH !== 1) m = 0.78 * Math.pow(m / 0.78, SH);
          const hm = peak * 1.05 * mk * m; e += hm;
          // Strata: in patches of the mountains the rock is bedded, and weathers into shelves and the cliffs between them.
          // The shelves follow the mountain's broad form (three octaves, the same at every level of detail), not its finest relief.
          if (hm > SSTEP * 0.5 && RG >= 0) { const tw = sstep(0.05, 0.4, 0.5 + 0.5 * nS(x * fS, y * fS + 1.3, z * fS)) * sstep(SSTEP * 0.5, SSTEP * 2.5, hm);
            if (tw > 0) { let m3 = Math.max(0, ridged3(nR, wx * fM, wy * fM + 2.6, wz * fM, 3) - 0.22) * (RG > 0 ? 1.35 : 1); if (SH !== 1) m3 = 0.78 * Math.pow(m3 / 0.78, SH);
              const q = peak * 1.05 * mk * m3 / SSTEP + 0.15 * nS(x * fS * 7, y * fS * 7, z * fS * 7 - 2), fl = Math.floor(q); e += (fl + sstep(0.58, 0.96, q - fl) - q) * SSTEP * tw * 0.9; } }
        }
        e += hillA * HK * L * fbm3(nH, x * fH, y * fH, z * fH + 4.1, octs(650, res, 5)); wet = 1;
      } else { e = -peak * 0.42 * (1 - Math.exp(c * 3.5)); wet = 0.3; }
      const oD = octs0(70, res, 2), oE = octs0(11, res, 2);
      if (oD > 0) e += 1.5 * wet * fbm3(nD, x * fD, y * fD, z * fD, oD);
      if (oE > 0) e += 0.3 * wet * fbm3(nE, x * fE, y * fE, z * fE, oE);
      // A gentle shore: the first metres above and below the sea are laid back.
      return e * (0.3 + 0.7 * sstep(0, 5, Math.abs(e)));
    }
    /** Temperature and moisture, each about 0..1, into out[0], out[1]. */
    function climate(x, y, z, e, out) {
      const la = Math.asin(clamp(y, -1, 1));
      out[0] = 1.0 - y * y - 0.12 * Math.pow(y, 12) + 0.17 * p.temp + 0.1 * nT(x * 2.2 + 5, y * 2.2, z * 2.2) - 0.62 * Math.max(0, e) / peak;
      out[1] = clamp(0.5 + 0.5 * fbm3(nQ, x * 1.8, y * 1.8 - 4, z * 1.8, 3) + 0.15 * Math.cos(6 * la) + 0.25 * p.rain, 0, 1); return out; // p.rain: drier or wetter (0 as made)
    }
    const cl = [0, 0];
    /** The biome at a point, from its height (m above the sea) and slope (degrees). Its edges are ragged, not ruled.
     *  `res`: the size of what is being coloured (metres), where that is coarse. */
    let BFIX = false, BT = 0, BM = 0; // of the last biome0: whether it is one the mix leaves alone (sea, fresh water, paint), its warmth and moisture
    function biome0(x, y, z, e, slope, res) {
      climate(x, y, z, e, cl); const j = nB(x * R / 260, y * R / 260, z * R / 260) * 0.05 + nB(x * 9 + 2, y * 9, z * 9) * 0.05, t = cl[0] + j, m = cl[1] - j * 0.8; BT = t; BM = m; BFIX = true;
      // Mangroves: the hot, wet coasts, from a metre or so under the sea to a couple above it, where the shore is flat.
      if (t > 0.8 && m > 0.45 && e > -1.4 && e < 2.4 && slope < 8 && nG(x * R / 140 + 3, y * R / 140, z * R / 140) > -0.25 && !(index && index.get(editCell(x, y, z)))) { BFIX = e <= 0; return 'mangrove'; }
      if (e <= 0 && (!H || H.ask(x, y, z).ocean)) { // the sea bed (the ocean's only: a closed basin under the sea's level is land, or a lake): eelgrass on sheltered sand a few metres down, kelp on rock in cool water down to about 25 m
        if (t < 0.07) return 'seaice'; const dp = -e, rk = nG(x * R / 90, y * R / 90 + 5, z * R / 90);
        if (dp < 6 && slope < 10 && t > 0.22 && t < 0.82 && rk < 0.12) return 'eelgrass';
        if (dp > 2.5 && dp < 26 && t > 0.12 && t < 0.62 && rk > 0.05) return 'kelp';
        return 'ocean'; }
      if (H) { const q = H.ask(x, y, z); if (q.d < q.ww / 2) return 'river'; if (q.lake >= 0 && q.mask > 0 && e < H.lakeLevel(q.lake)) return 'lake'; if (q.dry >= 0 && e < H.lakeLevel(q.dry) + 0.3) return 'saltflat'; }
      if (index) { const l = index.get(editCell(x, y, z)); if (l) for (let q = l.paint.length - 1; q >= 0; q--) { const st = l.paint[q], dd = R * Math.sqrt(Math.max(0, 2 - 2 * (x * st.d[0] + y * st.d[1] + z * st.d[2]))); if (dd < st.r * (1 + 2.4 * j)) return st.b; } } // painted: the brush's edge is ragged too
      BFIX = false;
      // THE GROUND THE WATER MADE (where the planet has its rivers and lakes; near enough to see it): a wetland reach runs
      // through marsh; a gravel or meandering river on gentle ground has its floodplain, as wide as a few of its widths and
      // no more than a couple of metres above its water; a lake has a fringe of marsh along its low shore where the country
      // is wet enough. Not where it is frozen, and not on slopes.
      if (H && !(res > 30) && slope < 7 && t >= 0.24) { const q = H.ask(x, y, z), rag = 1 + 0.6 * j / 0.05;
        if (q.d < Infinity && q.ch === 4 && q.d < (q.w * 6 + 25) * rag && e - q.Le < 1.5) return 'marsh';
        if (q.d < Infinity && (q.ch === 3 || q.ch === 2) && slope < 4 && q.d < (q.w * 4 + 12) * rag && e - q.Le < 2.2 && m > 0.14) return 'floodplain';
        if (q.lakeNear >= 0 && q.mask <= 0 && m > 0.38 && slope < 3 && e < H.lakeLevel(q.lakeNear) + 0.8 * rag && !H.lakes[q.lakeNear].dry) return 'marsh'; }
      if (p.peat && slope < 12 && peatAt(x, y, z, e) > 0.5) return 'peatland';
      if (t < 0.1) return 'ice';
      // Only adjacent ocean qualifies. Test in the local tangent frame so
      // the sampled shore does not depend on which cube face owns the tile.
      if (e > 0 && e < 3.5 && slope >= 9 && slope < 48 && !(res > 12)) {
        const fr = frame([x, y, z]), step = 32 / R, inv = 1 / Math.sqrt(1 + step * step);
        for (const axis of [fr.e, fr.n]) for (const t of [-step, step]) {
          if (water((x + t * axis[0]) * inv, (y + t * axis[1]) * inv, (z + t * axis[2]) * inv, 4, wo) === 1 && wo[1] < -1) return 'wavecut';
        }
      }
      if (slope > 41 || (slope > 32 && t < 0.3)) return 'rock';
      if (e < 1.5 && slope < 9 && !(res > 12)) return 'beach'; // a beach is a few metres wide: from far off it is not seen
      // Strange country: a few regions of a planet, some hundreds of kilometres across on a large one, where what grows is
      // not the Earth's. And lava fields, where the ground is young. Each is a noise of its own, so the rest is as it was.
      const xo = fbm3(nX, x * 1.25 + 3, y * 1.25, z * 1.25 - 7, 2) + j * 1.5 > 0.34, lava = GB ? GB(x, y, z) && nV(x * 2.6 - 1, y * 2.6 + 4, z * 2.6) + j > 0.25 : nV(x * 2.6 - 1, y * 2.6 + 4, z * 2.6) + j > 0.6; // GB: lava fields where the geology is volcanic (experimental, setGeoBiome)
      if (t < 0.24) return t + 0.62 * e / peak > 0.4 ? 'alpine' : 'tundra'; // cold because it is high, not because it is far north
      if (lava) return 'volcanic';
      if (t < 0.46) return m < 0.27 ? (xo ? 'gold' : 'steppe') : xo ? 'azure' : 'taiga';
      if (t < 0.76) return m < 0.2 ? (xo ? 'glass' : m < 0.1 && slope < 4 ? 'saltflat' : t > 0.66 && m > 0.155 ? 'cactus' : 'desert') : m < 0.36 ? (xo ? 'violet' : t > 0.62 && m < 0.29 ? 'chaparral' : 'grassland') : xo ? 'crimson' : 'temperate';
      return m < 0.3 ? (xo ? 'glass' : m < 0.12 && slope < 4 ? 'saltflat' : m > 0.21 ? 'badlands' : m > 0.175 ? 'cactus' : 'desert') : m < 0.47 ? (xo ? 'violet' : 'savanna') : xo ? 'crimson' : e > peak * 0.22 ? 'cloudforest' : 'jungle';
    }
    // THE BIOME MIX (above make): the mix's biomes, their hashes, warmth-free patches and the offsets fitted below.
    const MX = p.mix ? { ids: p.mix.map((e) => e[0]), farm: p.mix.map((e) => !!BIOMES[e[0]].farm), h: p.mix.map((e) => hashId(e[0])), off: null } : null;
    const nPa = MX ? N(41) : null, nPb = MX ? N(42) : null, fPt = Math.max(2, R / 6000), FIELD = R / 190, mf = [0, 0, 0, 0, 0];
    if (MX) MX.th = MX.h.map((h) => (h % 6283) / 1000);
    /** The mix's scores at a place whose own biome is id (into out from o0). */
    function mixScores(x, y, z, e, slope, id, out, o0) {
      mf[0] = clamp(BM, 0, 1); mf[1] = 1 - mf[0]; mf[2] = clamp(e / peak, 0, 1); mf[3] = clamp(slope / 45, 0, 1); mf[4] = clamp(BT, 0, 1);
      const a = nPa(x * fPt, y * fPt, z * fPt) + 0.5 * nPa(x * fPt * 3.1 + 7, y * fPt * 3.1, z * fPt * 3.1), c = nPb(x * fPt, y * fPt, z * fPt) + 0.5 * nPb(x * fPt * 3.1, y * fPt * 3.1 - 5, z * fPt * 3.1);
      const fi = Math.floor(x * FIELD), fj = Math.floor(y * FIELD), fk = Math.floor(z * FIELD);
      for (let b = 0; b < MX.ids.length; b++) { const w = MIX_NICHE[MX.ids[b]]; let s = 0; if (w) for (let q = 0; q < 5; q++) { const k = w[MIX_FEAT[q]]; if (k) s += k * mf[q]; }
        s += (Math.cos(MX.th[b]) * a + Math.sin(MX.th[b]) * c) * (MX.farm[b] ? 0.7 : 1.1); if (MX.farm[b]) s += 1.1 * (cellRand(MX.h[b], fi, fj, fk) - 0.5); if (id === MX.ids[b]) s += 1.6; out[o0 + b] = s; }
    }
    const mrow = MX ? new Float64Array(MX.ids.length) : null;
    /** The biome at a point, from its height (m above the sea) and slope (degrees), as the climate makes it and the mix sets it out. */
    function biome(x, y, z, e, slope, res) {
      const id = biome0(x, y, z, e, slope, res); if (!MX || !MX.off || BFIX) return id;
      mixScores(x, y, z, e, slope, id, mrow, 0); let bi = 0, bv = -Infinity; for (let b = 0; b < mrow.length; b++) { const v = mrow[b] + MX.off[b]; if (v > bv) { bv = v; bi = b; } } return MX.ids[bi];
    }
    /** The mix's offsets, fitted on places spread evenly over the land (the slope from the ground 60 m off, as a tile sees it). */
    function fitBiomeMix() {
      if (!MX) return; const count = 3200, K = MX.ids.length, S = new Float64Array(count * K), fr = 60 / R; let n = 0;
      const tot = p.mix.reduce((t, e) => t + e[1], 0), target = p.mix.map((e) => e[1] / tot);
      for (let i = 0; i < count; i++) { const y = 1 - 2 * (i + 0.5) / count, r = Math.sqrt(1 - y * y), an = i * 2.399963, x = r * Math.cos(an), z = r * Math.sin(an), e = elev(x, y, z, 30); if (e <= 0) continue;
        const F = frame([x, y, z]), d1 = elev(x + F.e[0] * fr, y + F.e[1] * fr, z + F.e[2] * fr, 30) - e, d2 = elev(x + F.n[0] * fr, y + F.n[1] * fr, z + F.n[2] * fr, 30) - e, slope = Math.atan(Math.hypot(d1, d2) / 60) * 57.2958;
        const id = biome0(x, y, z, e, slope, 30); if (BFIX) continue; mixScores(x, y, z, e, slope, id, S, n * K); n++; }
      MX.off = n ? fitMix(S, n, K, target) : new Float64Array(K);
    }
    /* The land cover at a place (see LAND COVER): into the object it returns (the same object each time):
     *   p     the chance a tree stands at a place where one could (each place has a fixed rank: a tree stands if its rank is under p)
     *   k     how closed the canopy is, as a share of the biome's own as generated (0 none, 1 as generated, over 1 denser)
     *   c     the canopy's closure itself, 0..1: of trees each with a crown of about 40 m² over the 11 m² a place stands for
     *   open  the biome whose colour and ground the open land takes (the biome itself, where it is not a forest)
     * The stands: a field of noise some hundreds of metres across, with a finer one for ragged edges; `open` moves the
     * threshold over it, so the clearings grow and join and the forest breaks into stands, then copses. */
    const nSt = N(18), nSt2 = N(19), fSt = R / 700, CV = { p: 0, k: 1, c: 0, open: '' }, closure = (q) => 1 - Math.exp(-3.6 * q), LC = { open: p.open, dens: p.dens, cover: p.cover };
    function cover(x, y, z, id) {
      const B = BIOMES[id] || BIOMES.grassland, base = Math.min(1, B.trees * 0.92), forest = !!B.open; let q = Math.min(1, B.trees * 0.92 * LC.dens);
      if (LC.cover === 2 || (forest && LC.cover === 1)) q = 0;
      else if (forest && LC.open > 0) { const th = -0.08 + 0.98 * LC.open, st = 0.5 + 0.5 * fbm3(nSt, x * fSt, y * fSt + 3.7, z * fSt, 3) + 0.1 * nSt2(x * fSt * 5, y * fSt * 5, z * fSt * 5 - 1.1); q *= sstep(th - 0.045, th + 0.045, st); }
      CV.p = q; CV.c = closure(q); CV.k = forest ? (base > 0 ? CV.c / closure(base) : 0) : 1; CV.open = forest ? B.open : id; return CV;
    }
    /** The land cover's settings changed (no need to make the planet again: the ground, the rivers and the biomes stay). */
    function setCover(o) { o = normalize({ ...p, ...o }); LC.open = p.open = o.open; LC.dens = p.dens = o.dens; LC.cover = p.cover = o.cover; }
    setEdits(edits);
    /** Rivers and lakes: made the first time (a few tenths of a second on a planet of 10 km), and made again by refresh. */
    // How the rivers are worked out beyond the defaults (experimental; none by default): { routing: 'hybrid', fields: true }.
    let HO = hydroOptionsFor(p), ERO = null, EVQ = null, GB = null;
    /** Biomes that follow the geology (experimental; planetenv.js): fn(x, y, z) true where the province is volcanic, so lava
     *  fields lie only there (more of them). null: as generated. */
    const setGeoBiome = (fn) => { GB = fn || null; }; const setHydroOptions = (o) => { HO = { ...hydroOptionsFor(p), ...(o || {}) }; };
    /** The rock's erodibility at a direction and height (planetenv.js), for HO.geology: hydrology then cuts weak rock deeper. */
    const setErodibility = (fn) => { ERO = fn || null; };
    /** The evolution layer (evolution, made here or in a worker: evolveData), or none (null). Made from the ground before it. */
    // With erosion (1.95) the layer is the erosion's (erosionLayer), and the evolution, where asked for too, is made on the
    // worn ground on the same grid and added to it: one layer either way.
    const evolveData = (o) => { o = o || {}; const k = p.evolve > 0 ? p.evolve : 1, ero = p.erosion > 0 ? erosionLayer(R, groundBase, { strength: p.erosion / 100, cap: o.cap, erod: ERO }) : null;
      if (!ero) return evolution(R, p.seed, groundBase, climate, { kf: 0.12 * k, kg: 0.02 * k, ...o, erod: ERO }); if (!(p.evolve > 0)) return ero;
      const q = evoQuery(ero), ev = evolution(R, p.seed, (x, y, z, r) => groundBase(x, y, z, r) + q.at(x, y, z), climate, { kf: 0.12 * k, kg: 0.02 * k, ...o, N: ero.N, erod: ERO });
      for (let i = 0; i < ev.delta.length; i++) ev.delta[i] += ero.delta[i]; ev.ledger.erosion = ero.ledger; ev.ledger.maxCut = Math.min(ev.ledger.maxCut, ero.ledger.maxCut); ev.ledger.maxFill = Math.max(ev.ledger.maxFill, ero.ledger.maxFill); return ev; }, setEvolution = (E) => { EVQ = E ? evoQuery(E) : null; NODES.clear(); };
    const hydroData = (cap, o) => { const op = { ...HO, ...(o || {}), roads: p.roads, cap, perm: p.perm }; op.erod = op.geology ? ERO : null; return hydrology(R, p.seed, ground, climate, op); }, set = (D) => { H = D ? hydroQuery(D) : null; RD = D && D.roads ? roadQuery(D.roads, R) : null; return H; };
    const enableWater = () => { if (!H) set(hydroData()); return H; }, refreshWater = () => { if (H) set(hydroData()); return H; };
    /** Rivers and lakes (and the roads, if the planet has them) made elsewhere (a worker: hydroData there, posted here), or none (null). */
    const setWater = (D) => set(D);
    fitBiomeMix(); // with the ground as made (no evolution yet, no rivers): the same wherever the planet is made
    return { p, R, peak, elev, natural, ground, relief, gully, bog, climate, biome, cover, setCover, setHydroOptions, setErodibility, setGeoBiome, get geoBiome() { return !!GB; }, evolveData, setEvolution, get evolution() { return EVQ; }, get hydroOptions() { return { ...HO }; }, water, waterFacts, coastSlope, surface, enableWater, refreshWater, hydroData, setWater, get hydro() { return H; }, get roads() { return RD; }, onRoad: (x, y, z, pad) => { if (!RD) return false; const q = RD.ask(x, y, z); return q.d < q.w / 2 + (pad || 0); }, setEdits, addEdit, get edits() { return strokes; } };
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
   *  shallowest and deepest levels; opt.split a Set to fill with the keys of the tiles split, and opt.prev the last such
   *  set (a tile split then is split now until 15% further off: hysteresis). */
  function lodTiles(world, cam, opt) {
    opt = opt || {}; const R = world.R, n = opt.n || 48, k = opt.k || 1.9, top = opt.maxLevel == null ? maxLevel(R, n, opt.minCell) : opt.maxLevel, low = Math.min(top, opt.minLevel || 0);
    const d = Math.hypot(cam[0], cam[1], cam[2]), cx = cam[0] / d, cy = cam[1] / d, cz = cam[2] / d, de = R + Math.max(0.5, opt.agl == null ? d - R : opt.agl);
    const horizon = Math.acos(clamp(R / Math.max(d, R + 0.5), -1, 1)) + Math.acos(R / (R + world.peak * 1.4 + 2)), out = [], c = [0, 0, 0];
    for (let f = 0; f < 6; f++) (function rec(f, L, ix, iy) {
      const size = 2 / (1 << L); faceDir(f, -1 + (ix + 0.5) * size, -1 + (iy + 0.5) * size, c);
      const ang = Math.acos(clamp(c[0] * cx + c[1] * cy + c[2] * cz, -1, 1)), rad = size * 0.64, near = Math.max(0, ang - rad);
      if (near > horizon) return;
      const dist = Math.sqrt(R * R + de * de - 2 * R * de * Math.cos(near));
      const key = opt.split || opt.prev ? f + '/' + L + '/' + ix + '/' + iy : '', lim = k * tileEdge(R, L) * (opt.prev && opt.prev.has(key) ? 1.15 : 1); // hysteresis: split last time, it stays split a little further out
      if (L < top && (L < low || dist < lim)) { if (opt.split) opt.split.add(key); for (let q = 0; q < 4; q++) rec(f, L + 1, ix * 2 + (q & 1), iy * 2 + (q >> 1)); } else out.push([f, L, ix, iy, dist]);
    })(f, 0, 0, 0);
    return out.sort((a, b) => a[4] - b[4]);
  }

  /** The triangles of a tile of n cells with its skirt: (n + 2)² quads over a lattice of (n + 3)² vertices. */
  function tileIndices(n) {
    const g = n + 3, ix = new Uint16Array((g - 1) * (g - 1) * 6); let k = 0;
    for (let j = 0; j < g - 1; j++) for (let i = 0; i < g - 1; i++) { const a = j * g + i, b = a + 1, c = a + g, d = c + 1; ix[k++] = a; ix[k++] = c; ix[k++] = b; ix[k++] = b; ix[k++] = c; ix[k++] = d; }
    return ix;
  }
  const VERT_BYTES = 56;
  /** One tile, ready for the GPU: { key, center [x, y, z] (metres), radius (of a ball round the centre that holds it),
   *  data (ArrayBuffer of (n + 3)² vertices of VERT_BYTES (56) bytes: position relative to the centre and signed water depth as 4 floats, the
   *  normal and the water's kind (0 none, 1 sea, 2 lake, 3 river; + 8 on the skirt) as 4 signed bytes, colour and tree cover as 4 unsigned bytes,
   *  the shares of the eight GROUNDS as 8 unsigned bytes, the water's flow as 4 signed bytes (a river: which way it runs, along
   *  the ground; the sea: which way the shore lies; and in the fourth, a river's speed, 28 to 1 m/s), and the ground's make
   *  as 4 unsigned bytes (cliff, scree, boulders, and white water on a river), the lie of the land as 4 unsigned bytes
   *  (see LANDFORM below), and the morph as a float: how far the parent tile's surface lies above this one's here (m,
   *  along the up), so that as a tile nears the distance it is swapped for its parent the shader can ease it into the
   *  parent's shape and the swap shows nothing), followed by the signed shoreline field as a float and the gullies' ridge map as a signed byte
   *  (127 a rib, −127 a bed; three bytes spare), min, max (heights of the ground), water (a bit for each kind in it),
   *  bio (each vertex's biome, as an index into BIOME_IDS: its colour no longer says which it is) }.
   *  The colour, tree cover and ground of a vertex are the land cover's (see make's cover): a forest biome with its
   *  forest thinned or taken off has the colour and ground of its open country, in the share the canopy has gone.
   *  The ground's make: CLIFF where it is steeper than about 33 degrees, wholly past 47; SCREE on the slopes under that, high
   *  up or where the country is bare (rock, alpine, tundra, lava, badlands); BOULDERS in patches tens of metres across on
   *  scree and in bare and high country, not on cliffs.
   *  The outer ring of the lattice is the skirt: the edge's own vertices, sunk. A vertex lies on the water where there is
   *  water (the sea at 0, a lake or a river at its level) and its fourth number is the depth under it; on land, it is minus
   *  the height above the water nearest (the sea, or a lake or river within a few metres), so the shader finds the shore
   *  from it and the shoreline is as sharp as the picture, not as the mesh. The colour under water is the bed's. */
  function buildTile(world, f, L, ix, iy, n) {
    n = n || 48; const R = world.R, g = n + 3, size = 2 / (1 << L), u0 = -1 + ix * size, v0 = -1 + iy * size, step = size / n, res = tileEdge(R, L) / n;
    const d = [0, 0, 0], P = new Float64Array(g * g * 3), E = new Float32Array(g * g), D = new Float32Array(g * g * 3), W = new Uint8Array(g * g), S = new Float32Array(g * g), shore = new Float32Array(g * g), Q = new Float64Array(g * g * 3), HS = new Float32Array(g * g), GU = new Float32Array(g * g), BG = new Float32Array(g * g), wo = [0, 0, 0, 0, 0], RV = new Uint8Array(g * g), Hq = world.hydro;
    faceDir(f, u0 + size / 2, v0 + size / 2, d); const cx = d[0] * R, cy = d[1] * R, cz = d[2] * R; let min = Infinity, max = -Infinity, rad = 0, water = 0; const clF = [0, 0];
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      faceDir(f, u0 + (i - 1) * step, v0 + (j - 1) * step, d); const k = j * g + i, kind = world.water(d[0], d[1], d[2], res, wo), e = wo[1], r = R + wo[0];
      GU[k] = wo[4] || 0; BG[k] = wo[5] || 0; Q[k * 3] = d[0] * (R + e) - cx; Q[k * 3 + 1] = d[1] * (R + e) - cy; Q[k * 3 + 2] = d[2] * (R + e) - cz; E[k] = e; HS[k] = wo[0]; W[k] = kind; S[k] = kind ? wo[0] - e : (isNaN(wo[3]) ? 0 : wo[3]) - e;
      // Sample a continuous outline independently of depth. Shallow lake
      // shelves and tall dry banks have very different depth gradients, which
      // otherwise pull the interpolated zero to the wet vertices.
      let margin = S[k];
      if (Hq) {
        const q = Hq.ask(d[0], d[1], d[2]);
        const lake = q.lakeNear >= 0 ? q.mask * (1 - LAKE_T) * Hq.cell : -Infinity;
        const bank = q.ww > 0 ? q.d - q.ww / 2 : Infinity;
        const riverLevel = q.c === 1 ? q.Le - q.D / 2 : q.Le;
        const flowing = q.g > 0.02 && riverLevel > q.S + 0.05;
        if (kind === 2) margin = lake;
        else if (kind === 3) margin = -bank;
        else if (!kind) {
          const inland = Math.max(lake, flowing ? -bank : -Infinity);
          if (Number.isFinite(inland)) margin = inland;
          if (flowing && bank < Math.max(6, res * 2) && (lake === -Infinity || -bank > lake))
            S[k] = Math.min(-0.001, riverLevel - e);
        }
        if (res < 12 && bank <= 0) RV[k] = 1;
      }
      shore[k] = kind ? Math.max(margin, 0.001) : Math.min(margin, -0.001);
      D[k * 3] = d[0]; D[k * 3 + 1] = d[1]; D[k * 3 + 2] = d[2]; P[k * 3] = d[0] * r - cx; P[k * 3 + 1] = d[1] * r - cy; P[k * 3 + 2] = d[2] * r - cz;
    }
    const data = new ArrayBuffer(g * g * VERT_BYTES), F = new Float32Array(data), I8 = new Int8Array(data), U8 = new Uint8Array(data), skirt = tileEdge(R, L) * 0.1 + 1, FW = VERT_BYTES / 4;
    const bn = world.bn || (world.bn = makeNoise3(world.p.seed * 13 + 5)), H = world.hydro, peak = world.peak, CL = new Float32Array(g * g), SLP = new Float32Array(g * g), BIO = new Uint8Array(g * g), cvr = world.cover || null;
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      const si = clamp(i, 1, n + 1), sj = clamp(j, 1, n + 1), k = sj * g + si, o = j * g + i, edge = si !== i || sj !== j;
      // The normal: of the ground (under any water), across the neighbours on either side (the lattice reaches one cell past the tile for this).
      const a = k - 1, b = k + 1, c = k - g, e2 = k + g, ax = Q[b * 3] - Q[a * 3], ay = Q[b * 3 + 1] - Q[a * 3 + 1], az = Q[b * 3 + 2] - Q[a * 3 + 2], bx = Q[e2 * 3] - Q[c * 3], by = Q[e2 * 3 + 1] - Q[c * 3 + 1], bz = Q[e2 * 3 + 2] - Q[c * 3 + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const dx = D[k * 3], dy = D[k * 3 + 1], dz = D[k * 3 + 2], l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      let up = nx * dx + ny * dy + nz * dz; if (up < 0) { nx = -nx; ny = -ny; nz = -nz; up = -up; }
      // A river's bed is a trough a few vertices wide: lit by the mesh's own facets it shows them (a crease down its middle), so its light is mostly the level bed's.
      if (RV[k]) { nx = nx * 0.25 + dx * 0.75; ny = ny * 0.25 + dy * 0.75; nz = nz * 0.25 + dz * 0.75; const l2 = Math.hypot(nx, ny, nz) || 1; nx /= l2; ny /= l2; nz /= l2; up = nx * dx + ny * dy + nz * dz; }
      const e = E[k], slope = Math.acos(clamp(up, -1, 1)) * 57.2958, id = world.biome(dx, dy, dz, e, slope, res), B = BIOMES[id], wet = W[k] > 0 && id !== 'seaice', sink = edge ? skirt : 0;
      // The land cover: where a forest is thinned or gone, its open country's colour and ground show in the share the canopy has gone.
      let col = wet ? B.bed || BED : B.rgb, gr = B.ground, canopy = B.trees; BIO[o] = BIOME_INDEX[id] || 0; SLP[o] = slope;
      if (!wet && cvr) { const cv = cvr(dx, dy, dz, id), kk = clamp(cv.k, 0, 1.25); canopy = cv.c; if (cv.open !== id && kk < 0.999) { const O = BIOMES[cv.open], t = Math.min(kk, 1); col = mixc(O.rgb, B.rgb, t); gr = mixg(O.ground, B.ground, t); } else if (kk > 1) col = col.map((v) => v * (1 - 0.5 * (kk - 1))); }
      F[o * FW] = P[k * 3] - dx * sink; F[o * FW + 1] = P[k * 3 + 1] - dy * sink; F[o * FW + 2] = P[k * 3 + 2] - dz * sink; F[o * FW + 3] = id === 'seaice' ? -0.4 : wet ? Math.max(S[k], 0.001) : Math.min(S[k], -0.001);
      F[o * FW + 12] = id === 'seaice' ? -Math.max(0.001, Math.abs(shore[k])) : shore[k];
      const q = o * VERT_BYTES; if (!wet) { I8[q + 52] = Math.round(GU[k] * 127); I8[q + 53] = Math.round(BG[k] * 127); I8[q + 54] = id === 'peatland' ? 127 : 0; } I8[q + 16] = Math.round(nx * 127); I8[q + 17] = Math.round(ny * 127); I8[q + 18] = Math.round(nz * 127); I8[q + 19] = (wet ? W[k] : 0) + (edge ? 8 : 0) + (wet && W[k] > 1 && world.climate(dx, dy, dz, Math.max(0, e), clF)[0] < 0.1 ? 16 : 0); // +16: a lake or river frozen over (as cold as the ice biome)
      if (res > 40 && !edge && !wet) { // far off, a vertex stands for a wide piece of ground: its colour is the mean of five places round it, so a biome's edge is a gradient, not a staircase of cells
        let r0 = col[0], g0 = col[1], b0 = col[2], tr = canopy, nn = 1;
        for (let q2 = 0; q2 < 4; q2++) { faceDir(f, u0 + (i - 1 + (q2 & 1 ? 0.45 : -0.45)) * step, v0 + (j - 1 + (q2 & 2 ? 0.45 : -0.45)) * step, d); const k2 = world.water(d[0], d[1], d[2], res, wo); if (k2) continue; const id2 = world.biome(d[0], d[1], d[2], wo[1], slope, res), B2 = BIOMES[id2];
          let c2 = B2.rgb, t2 = B2.trees; if (cvr) { const cv = cvr(d[0], d[1], d[2], id2); t2 = cv.c; if (cv.open !== id2 && cv.k < 0.999) c2 = mixc(BIOMES[cv.open].rgb, B2.rgb, clamp(cv.k, 0, 1)); } r0 += c2[0]; g0 += c2[1]; b0 += c2[2]; tr += t2; nn++; }
        U8[q + 20] = Math.round(r0 / nn); U8[q + 21] = Math.round(g0 / nn); U8[q + 22] = Math.round(b0 / nn); U8[q + 23] = Math.round(clamp(tr / nn, 0, 1) * 255);
      } else { U8[q + 20] = clamp(Math.round(col[0]), 0, 255); U8[q + 21] = clamp(Math.round(col[1]), 0, 255); U8[q + 22] = clamp(Math.round(col[2]), 0, 255); U8[q + 23] = Math.round(clamp(canopy, 0, 1) * 255); } for (let w = 0; w < 8; w++) U8[q + 24 + w] = Math.round(gr[w] * 255);
      // The water's flow: a river's way and speed; at sea, the way to the shore (up the slope of the depth) for the surf.
      if (wet && W[k] === 3 && H) { const qa = H.ask(dx, dy, dz); I8[q + 32] = Math.round(qa.fx * 127); I8[q + 33] = Math.round(qa.fy * 127); I8[q + 34] = Math.round(qa.fz * 127); I8[q + 35] = Math.min(127, Math.round(qa.v * 28)); U8[q + 39] = qa.fall ? 255 : Math.round(clamp((qa.v - 2) / 4, 0, 1) * 255); }
      else if (wet && W[k] === 1) { const ga = S[b] - S[a], gb = S[e2] - S[c]; let sx = -(ga * ax + gb * bx), sy = -(ga * ay + gb * by), sz = -(ga * az + gb * bz); const su = sx * dx + sy * dy + sz * dz; sx -= dx * su; sy -= dy * su; sz -= dz * su; const sl = Math.hypot(sx, sy, sz); if (sl > 1e-9) { I8[q + 32] = Math.round(sx / sl * 127); I8[q + 33] = Math.round(sy / sl * 127); I8[q + 34] = Math.round(sz / sl * 127); } }
      // The ground's make: cliff, scree, boulders.
      // The cliff and scree shares are shares of the ground the vertex stands for, not of its own slope: a coarse tile's
      // mesh smooths the steep ground finer than its cells away (at 32 m cells the steep share the mesh shows is a third of
      // what there is; at 128 m, almost none), so the share of steep ground finer than the mesh is added back, as measured
      // on the planets (it grows with the cell's size, with height in the mountains, and with the slope the mesh does show).
      // Then a mountain is as rocky seen from afar as close to, and its rock does not appear as the tiles split.
      if (!wet) { const hi = e / peak, bare = id === 'wavecut' || id === 'rock' || id === 'alpine' || id === 'tundra' || id === 'volcanic' || id === 'badlands' || id === 'glass' ? 1 : 0, sub = subSteep(slope, res, hi), cliff = 1 - (1 - sstep(33, 47, slope)) * (1 - sub), scree = (1 - cliff) * clamp(sstep(21, 31, slope) + sub * 0.7, 0, 1) * Math.max(sstep(0.14, 0.36, hi), bare * 0.85);
        const bp = sstep(0.52, 0.74, 0.5 + 0.5 * bn(dx * R / 38, dy * R / 38, dz * R / 38)), boulder = bp * clamp(scree * 0.9 + bare * 0.6 + sstep(0.25, 0.5, hi) * 0.4, 0, 1) * (1 - sstep(38, 44, slope));
        U8[q + 36] = Math.round(cliff * 255); U8[q + 37] = Math.round(scree * 255); U8[q + 38] = Math.round(boulder * 255); CL[o] = cliff; }
      if (!edge) { if (e < min) min = e; if (e > max) max = e; if (wet) water |= 1 << W[k]; const r2 = F[o * FW] * F[o * FW] + F[o * FW + 1] * F[o * FW + 1] + F[o * FW + 2] * F[o * FW + 2]; if (r2 > rad) rad = r2; }
    }
    // A RIVER'S MARGIN. A river's vertices carry its bed (its colour, its gravel and sand); the land's beside it carry the
    // land's. The triangles between them cross the bank, and the bed's share of them shows on the dry side as pale teeth the
    // shape of the mesh. So a river's vertex next to dry land takes much of that land's colour and ground: the bank is mostly
    // the land's own down to the water, and the bed under the shallows at the edge is partly the bank's, drowned.
    if (Hq && res < 12) { const nb8 = [-1, 1, -g, g, -g - 1, -g + 1, g - 1, g + 1], acc = new Float32Array(12), done = new Uint8Array(g * g);
      // (twice: the vertices next to the land, by six tenths, the land's colour darkened as wet ground is; then those next to them, by three tenths; a wide river's middle keeps its bed)
      for (const share of [0.6, 0.3]) { const src = U8.slice(), was = done.slice();
        for (let j = 1; j < g - 1; j++) for (let i = 1; i < g - 1; i++) { const k = j * g + i; if (!RV[k] || !W[k] || was[k]) continue; acc.fill(0); let c = 0;
          for (const dk of nb8) { const k2 = k + dk; if (share > 0.5 ? (W[k2] || RV[k2]) : !was[k2]) continue; const q2 = k2 * VERT_BYTES + 20; for (let b = 0; b < 12; b++) acc[b] += src[q2 + b]; c++; }
          if (!c) continue; done[k] = 1; const q = k * VERT_BYTES + 20; for (let b = 0; b < 12; b++) if (b !== 3) U8[q + b] = Math.round(src[q + b] * (1 - share) + acc[b] / c * share * (b < 3 && share > 0.5 ? 0.6 : 1)); } }
      for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const si = clamp(i, 1, n + 1), sj = clamp(j, 1, n + 1); if (si === i && sj === j) continue; const q = (j * g + i) * VERT_BYTES + 20, q2 = (sj * g + si) * VERT_BYTES + 20; for (let b = 0; b < 12; b++) U8[q + b] = U8[q2 + b]; } }
    landform(world, f, L, u0, v0, size, step, res, g, n, E, W, D, CL, SLP, U8);
    // The material shares (cliff, scree, talus) spread over the vertices round each, half and half (their mean is kept): a
    // share drawn between vertices is a band as wide as the triangles that carry it, and a band one triangle wide shows the
    // triangles' edges however its patches are broken up in the drawing (planetview.js cov); over three vertices it does not.
    spread(U8, g, [36, 37, 42]);
    // The morph: the parent tile's surface here, less this one's. The parent has every other vertex of this lattice, at
    // twice the cell: those it has are sampled at its detail; between them its surface is the line (or, in a square, the
    // diagonal) its triangles make. Not for tiles whose parents are never drawn.
    if (L > 2) { const m = n / 2 + 1, HP = new Float32Array(m * m);
      for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { faceDir(f, u0 + 2 * a * step, v0 + 2 * b * step, d); world.water(d[0], d[1], d[2], res * 2, wo); HP[b * m + a] = wo[0]; }
      const hp = (a, b) => HP[clamp(b, 0, n) / 2 * m + clamp(a, 0, n) / 2];
      for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const ci = clamp(i - 1, 0, n), cj = clamp(j - 1, 0, n), ka = (clamp(j, 1, n + 1)) * g + clamp(i, 1, n + 1), oi = ci & 1, oj = cj & 1;
        const hc = !oi && !oj ? hp(ci, cj) : oi && !oj ? (hp(ci - 1, cj) + hp(ci + 1, cj)) / 2 : !oi && oj ? (hp(ci, cj - 1) + hp(ci, cj + 1)) / 2 : (hp(ci + 1, cj - 1) + hp(ci - 1, cj + 1)) / 2;
        F[(j * g + i) * FW + 11] = clamp(hc - HS[ka], -500, 500); } }
    return { key: f + '/' + L + '/' + ix + '/' + iy, f, L, ix, iy, center: [cx, cy, cz], radius: Math.sqrt(rad) + skirt, skirt, data, min, max, water, bio: BIO };
  }
  /** Each of the bytes `at` of a g x g lattice of vertices, mixed half and half with the mean of the 3 x 3 round it (the
   *  lattice's edges reflected): a blur that keeps the mean. */
  function spread(U8, g, at) {
    const t = new Float32Array(g * g), S = VERT_BYTES;
    for (const b of at) { for (let k = 0; k < g * g; k++) t[k] = U8[k * S + b];
      for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { let s = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = Math.min(g - 1, Math.max(0, i + di)), jj = Math.min(g - 1, Math.max(0, j + dj)); s += t[jj * g + ii]; }
        U8[(j * g + i) * S + b] = Math.round(0.5 * t[j * g + i] + 0.5 * s / 9); } }
  }
  /** The share of steep ground (over about 40 degrees) finer than a mesh of cells `res` m across, where the mesh shows a
   *  slope of `slope` degrees and the ground stands at `hi` of the planet's peak. Fitted to three planets (seeds 882744, 42,
   *  505768): the steep share at 8 m inside cells of 32, 128 and 512 m, against the mesh's slope there. */
  function subSteep(slope, res, hi) {
    const L = Math.log2(res / 8); if (L <= 0) return 0; const a = Math.min(0.3, Math.max(0, 0.045 * L - 0.01)), b = Math.max(0.4, 3.6 - 1.6 * Math.max(0, L - 4));
    return Math.min(0.6, a * sstep(0.1, 0.75, hi) * (1 + b * slope / 30));
  }
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mixg = (a, b, t) => a.map((v, w) => v + (b[w] - v) * t);
  const BIOME_IDS = Object.keys(BIOMES), BIOME_INDEX = Object.fromEntries(BIOME_IDS.map((id, i) => [id, i]));
  /* LANDFORM. Four numbers at each vertex, 0..1, for where the ground's materials lie (planetview.js blends its soil, gravel
   * and bedrock by them): placement informed by how erosion would leave the ground, not erosion itself (no ground moves).
   *   [40] convexity, 0.5 flat: over 0.5 a shoulder or crest (thin soil, rock showing), under it a hollow (soil gathers).
   *        Measured at a fixed scale (16 m), the same whatever the tile's detail, so it does not change as tiles change.
   *   [41] wetness: hollows, the banks of rivers and lakes, and the climate's moisture.
   *   [42] talus: rock fallen from a cliff, lying below it and gathering toward the foot of the slope (it runs downhill
   *        from the cliffs within the tile; a cliff in the next tile is not seen, so scree, which needs no source, is kept too).
   *   [43] sediment: sand and gravel the water has laid on a river's banks and bars. */
  function landform(world, f, L, u0, v0, size, step, res, g, n, E, W, D, CL, SLP, U8) {
    const R = world.R, H = world.hydro, d = [0, 0, 0], CV = new Float32Array(g * g);
    if (res < 12) { // a coarse lattice of 16 m over the tile and a margin: its heights at that detail, then the curvature on it, read back at each vertex
      const h = 16, du = h / R * 1.25, m = Math.ceil(size / du) + 3, G2 = new Float32Array(m * m), a0 = u0 - du, b0 = v0 - du;
      for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { faceDir(f, a0 + a * du, b0 + b * du, d); G2[b * m + a] = Math.max(-2, (world.relief || world.ground)(d[0], d[1], d[2], 8)); }
      const cv = (a, b) => { a = clamp(a, 1, m - 2); b = clamp(b, 1, m - 2); const k = b * m + a, sp = du * R * 0.8; return ((G2[k - 1] + G2[k + 1] + G2[k - m] + G2[k + m]) / 4 - G2[k]) / sp; };
      for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const fa = (u0 + (i - 1) * step - a0) / du, fb = (v0 + (j - 1) * step - b0) / du, a = Math.floor(fa), b = Math.floor(fb), tx = fa - a, ty = fb - b;
        CV[j * g + i] = cv(a, b) * (1 - tx) * (1 - ty) + cv(a + 1, b) * tx * (1 - ty) + cv(a, b + 1) * (1 - tx) * ty + cv(a + 1, b + 1) * tx * ty; }
    } else for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const si = clamp(i, 1, n + 1), sj = clamp(j, 1, n + 1), k = sj * g + si; CV[j * g + i] = ((E[k - 1] + E[k + 1] + E[k - g] + E[k + g]) / 4 - E[k]) / (res * 1.6); }
    // Talus: the cliffs' rock carried down, highest vertex first, losing itself over some tens of metres.
    const TL = new Float32Array(g * g), ord = []; for (let k = 0; k < g * g; k++) ord.push(k); ord.sort((a, b) => E[b] - E[a]); const decay = Math.exp(-res / 45);
    for (const k of ord) { const i = k % g, j = (k / g) | 0; let t = 0; for (let q = 0; q < 8; q++) { const ii = i + [-1, 0, 1, -1, 1, -1, 0, 1][q], jj = j + [-1, -1, -1, 0, 0, 1, 1, 1][q]; if (ii < 0 || jj < 0 || ii >= g || jj >= g) continue; const kn = jj * g + ii; if (E[kn] <= E[k]) continue; t = Math.max(t, Math.max(CL[kn], TL[kn]) * decay); } TL[k] = t; }
    const cl = [0, 0];
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const o = j * g + i, q = o * VERT_BYTES, si = clamp(i, 1, n + 1), sj = clamp(j, 1, n + 1), k = sj * g + si; if (W[k]) { U8[q + 40] = 128; continue; }
      const conc = clamp(CV[o] * 18, -1, 1), dx = D[k * 3], dy = D[k * 3 + 1], dz = D[k * 3 + 2], sl = SLP[o]; world.climate(dx, dy, dz, Math.max(0, E[k]), cl);
      let bank = 0, sed = 0; if (H && res < 80) { const a = H.ask(dx, dy, dz); if (a.d < Infinity) { const hw = a.w / 2; bank = 1 - sstep(hw, hw + 2 + a.w, a.d); /* the bank: wet ground a channel's width from the water, not the whole floor */ sed = (1 - sstep(hw, hw + 3 + a.w * 0.6, a.d)) * (1 - sstep(4, 14, sl)); } if (a.lakeNear >= 0) bank = Math.max(bank, 0.5 * (1 - sstep(0, 3, E[k] - H.lakeLevel(a.lakeNear)))); }
      const wet = clamp(0.5 * sstep(0.05, 0.7, conc) + 0.7 * bank + 0.5 * (cl[1] - 0.45), 0, 1), talus = TL[o] * (1 - CL[o]) * (1 - sstep(38, 46, sl)) * (0.55 + 0.45 * sstep(-0.1, 0.5, conc));
      U8[q + 40] = Math.round(clamp(128 - conc * 127, 1, 255)); U8[q + 41] = Math.round(wet * 255); U8[q + 42] = Math.round(clamp(talus, 0, 1) * 255); U8[q + 43] = Math.round(sed * 255); }
  }

  /* ------------------------------------------------------------------------------------------------------- the square */
  /** The ground round (lat, lon) laid out flat as a square `size` metres a side, as procworld.js makes its worlds:
   *  { p, form, level, salt, height(x, z), surface, floor, stream, streams, waters, dirAt(x, z), planet: { p, lat, lon }, biome, climate,
   *  layout(n): its biomes, as the globe has them (below) }.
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
    const oceanAt = (d) => !world.hydro || world.hydro.ask(d[0], d[1], d[2]).ocean; // the sea's, not a closed basin's under its level
    /* FINE EROSION (1.95; where the planet has erosion and erosion.js is loaded): the globe's own erosion is on a grid of tens
     * of metres, too coarse for gullies. The square's ground, and a margin a tenth of its side round it, is worn again on a
     * grid of a few metres (erosion.js: stream power without uplift, then rain and talus), the sea and the margin's edge
     * held; the change fades out across the margin, so the square still meets the globe round it. Worked out the first
     * time a height is asked for, the same for the same square. */
    let WEAR;
    function wear() {
      if (WEAR !== undefined) return WEAR; WEAR = null; const Ero = erosionLib(); if (!(world.p.erosion > 0) || !Ero) return null;
      const ext = size * 1.2, n = clamp(Math.round(ext / 4), 128, 384), cell = ext / (n - 1), H = new Float32Array(n * n), fixed = new Uint8Array(n * n); let lo = Infinity, wet = false;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, d = dirAt(-ext / 2 + i * cell, -ext / 2 + j * cell), e = world.elev(d[0], d[1], d[2], cell); H[k] = e;
        if (e <= 0 && oceanAt(d)) { fixed[k] = 1; wet = true; } else if (e < lo) lo = e; }
      if (lo === Infinity) return null;
      const H0 = H.slice(), r = Ero.erode(H, n, cell, { strength: world.p.erosion / 100, fixed, seed: p.seed, floor: wet ? 0.05 : lo, plan: { uplift: 0 } });
      // Low ground by the sea is not cut under 4 m (or where it was, if lower), so the finer ground over it keeps the coast whole.
      if (r && wet) for (let k = 0; k < n * n; k++) if (r.change[k] < 0 && H0[k] < 8) r.change[k] = Math.max(r.change[k], Math.min(0, 4 - H0[k]));
      if (r) WEAR = { n, cell, ext, change: r.change, stats: r.stats }; return WEAR;
    }
    function wearAt(x, z) {
      const W = WEAR === undefined ? wear() : WEAR; if (!W) return 0; const h = size / 2, m = Math.max(Math.abs(x), Math.abs(z)), t = m <= h ? 1 : 1 - (m - h) / (W.ext / 2 - h); if (t <= 0) return 0;
      const n = W.n, fx = clamp((x + W.ext / 2) / W.cell, 0, n - 1.001), fz = clamp((z + W.ext / 2) / W.cell, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i, C = W.change;
      return t * ((C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + n] * (1 - u) + C[k + n + 1] * u) * v);
    }
    function height(x, z) { const d = dirAt(x, z); let e = world.elev(d[0], d[1], d[2], res) + wearAt(x, z); if (e < 0 && oceanAt(d)) e = -DEPTH * (1 - Math.exp(e / DEPTH)); return e; }
    // Is the sea within reach (the square and the hydrology's halo)? And the middle height of the land.
    let sea = 0, sum = 0, cnt = 0; const reach = size * 0.5 + Math.min(600, Math.max(150, size * 0.6));
    for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) { const x = (i / 39 - 0.5) * 2 * reach, z = (j / 39 - 0.5) * 2 * reach, d = dirAt(x, z), e = world.elev(d[0], d[1], d[2], Math.max(4, reach / 40)); if (e < -0.05 && oceanAt(d)) sea++; else if (Math.abs(x) <= size / 2 && Math.abs(z) <= size / 2) { sum += e; cnt++; } }
    const base = cnt ? sum / cnt : 0, c = world.climate(u[0], u[1], u[2], Math.max(0, base), [0, 0]), T = c[0], M = c[1], id = world.biome(u[0], u[1], u[2], Math.max(0.1, base), 0);
    // The engine's biomes are northern ones; the climate here chooses among them: conifer where it is cold, hardwood where
    // it is warm, barrens where it is too cold or too dry for forest, open fields in grass country, peat where cold and wet.
    const open = T < 0.24 ? 0.95 : M < 0.22 ? 0.85 : T < 0.46 && M < 0.27 ? 0.6 : 0;
    const form = { name: BIOMES[id === 'ocean' || id === 'seaice' ? 'beach' : id].name, base, depth: DEPTH, trough: false, cool: clamp((0.56 - T) * 2.2, -0.7, 0.9), expose: open,
      peat: T < 0.48 && M > 0.6 ? 0.12 : M > 0.7 ? 0.05 : 0, fields: !open && T >= 0.46 && M < (T < 0.76 ? 0.36 : 0.47) ? 1.5 : 0 };
    const p = { size, seed: 1 + ((world.p.seed * 7919 + Math.round((lat + 90) * 1000) * 31 + Math.round((lon + 180) * 1000) * 17) % 999983), relief: world.p.relief, water: 0, forest: T < 0.46 ? 'conifer' : T > 0.66 ? 'hardwood' : 'mixed', landform: 'planet' };
    const level = sea ? 0 : null;
    /* THE PLANET'S OWN WATER, carried into the square (where the planet has its rivers and lakes: enableWater):
     *   waters.level(x, z)   the level of the lake a place lies in (NaN: none). The square's lakes stand at the planet's levels.
     *   waters.facts(x, z)   what kind of water is there or beside it (the planet's waterFacts), and waters.coastSlope(x, z).
     *   streams(reach)       the rivers within `reach` metres of the centre, each a line of [x, z] running downstream: the
     *                        curves of the planet's own courses, joined end to end. The engine takes them as mapped watercourses. */
    const Hq = world.hydro, c0 = [u[0] * R, u[1] * R, u[2] * R];
    const toXZ = (px, py, pz) => { const l = Math.hypot(px, py, pz), dx = px / l, dy = py / l, dz = pz / l, ca = clamp(dx * u[0] + dy * u[1] + dz * u[2], -1, 1), ang = Math.acos(ca); if (ang < 1e-9) return [0, 0];
      const tx = dx - u[0] * ca, ty = dy - u[1] * ca, tz = dz - u[2] * ca, k = ang * R / (Math.hypot(tx, ty, tz) || 1); return [(tx * E[0] + ty * E[1] + tz * E[2]) * k, -(tx * Nn[0] + ty * Nn[1] + tz * Nn[2]) * k]; };
    function streams(reach) {
      if (!Hq) return []; const D = Hq.data, A = D.PCA, HS = D.HS, n = A.length / HS, segs = [], reachOf = (s) => { let lo = 0, hi = D.first.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (D.first[m] <= s) lo = m; else hi = m - 1; } return lo; }, key = (o) => Math.round(A[o] * 4) + ',' + Math.round(A[o + 1] * 4) + ',' + Math.round(A[o + 2] * 4);
      for (let s = 0; s < n; s++) { const o = s * HS; if (A[o + 18] === 2) continue; // an ephemeral bed is dry: no stream of the square
        if (Math.hypot(A[o + 13] - c0[0], A[o + 14] - c0[1], A[o + 15] - c0[2]) - A[o + 16] > reach * 1.45) continue; const pts = [];
        for (let i = 0; i <= 6; i++) { const t = i / 6, w = 1 - t; pts.push(toXZ(w * w * A[o] + 2 * w * t * A[o + 3] + t * t * A[o + 6], w * w * A[o + 1] + 2 * w * t * A[o + 4] + t * t * A[o + 7], w * w * A[o + 2] + 2 * w * t * A[o + 5] + t * t * A[o + 8])); }
        segs.push({ pts, a: key(o), b: key(o + 6), reach: reachOf(s), area: D.PA ? D.PA[s] : 0 }); }
      const from = new Map(), ends = new Set(), used = new Uint8Array(segs.length), lines = []; segs.forEach((sg, i) => { if (!from.has(sg.a)) from.set(sg.a, i); ends.add(sg.b); });
      // A line keeps the globe's own names: id, the reach (the globe's cell) it begins at; reaches, each of its points'; area,
      // each point's drained area (m²): so a landed square knows which of the globe's rivers is which, and what comes in.
      const run = (i) => { const pts = segs[i].pts.slice(), reaches = pts.map(() => segs[i].reach), area = pts.map(() => segs[i].area); used[i] = 1; let b = segs[i].b;
        for (;;) { const j = from.get(b); if (j == null || used[j]) break; used[j] = 1; for (let q = 1; q < segs[j].pts.length; q++) { pts.push(segs[j].pts[q]); reaches.push(segs[j].reach); area.push(segs[j].area); } b = segs[j].b; }
        pts.id = reaches[0]; pts.reaches = reaches; pts.area = area; lines.push(pts); };
      segs.forEach((sg, i) => { if (!used[i] && !ends.has(sg.a)) run(i); }); segs.forEach((sg, i) => { if (!used[i]) run(i); }); return lines;
    }
    const waters = Hq ? { level: (x, z) => { const d = dirAt(x, z), q = Hq.ask(d[0], d[1], d[2]); return q.d >= q.ww / 2 && q.lake >= 0 && q.mask > 0 ? Hq.lakeLevel(q.lake) : NaN; }, // a river running into a lake is the river's (as the globe's water() has it)
      // The lake's level where a place lies well inside a lake (NaN elsewhere): there its bed is the lake's even below the sea's level, as water() has it.
      marine: (x, z) => { const d = dirAt(x, z), q = Hq.ask(...d); return q.ocean && !(q.lake >= 0 && q.mask > 0) && q.d >= q.ww / 2; },
      lakeId: (x, z) => { const d = dirAt(x, z), q = Hq.ask(d[0], d[1], d[2]); return q.lake >= 0 && q.mask > 0 ? q.lake : -1; }, // the globe's own lake id (-1: none)
      inLake: (x, z) => { const d = dirAt(x, z), q = Hq.ask(d[0], d[1], d[2]); return q.d >= q.ww / 2 && q.lake >= 0 && q.mask > 0 ? Hq.lakeLevel(q.lake) : NaN; },
      facts: (x, z) => { const d = dirAt(x, z); return world.waterFacts(d[0], d[1], d[2]); }, coastSlope: (x, z) => { const d = dirAt(x, z); return world.coastSlope(d[0], d[1], d[2]); } } : null;
    // Where one stands: the ground, the sea, or the lake over it.
    const surface = (x, z) => { let h = height(x, z); if (level != null && h < 0) h = 0; if (waters) { const lv = waters.level(x, z); if (lv > h) h = lv; } return h; };
    const P = { p, form, level, salt: !!sea, height, surface: level == null && !waters ? height : surface, floor: () => 0, stream: () => null, streams, waters, dirAt,
      planet: { p: { ...world.p }, lat, lon }, biome: id, climate: [T, M], wetWeight: 0.2 + 1.3 * M * M }; // wetWeight: the planet's drained areas are weighted so (as the hydrology's A)
    // The gullies' ridge map (gullies.js), the globe's own at the place: the studio shades the square's slopes by it.
    P.gully = world.gully ? (x, z) => { const d = dirAt(x, z); return world.gully(d[0], d[1], d[2], Math.max(res, 1.5)); } : null;
    P.bog = world.p.peat ? (x, z) => { const d = dirAt(x, z); return world.bog(d[0], d[1], d[2], Math.max(res, 1)); } : null; // and the peatland's ridges and pools (bogs.js)
    P.layout = (n) => layout(world, P, n);
    Object.defineProperty(P, 'wear', { get: () => (WEAR === undefined ? wear() : WEAR) }); // the fine erosion: { n, cell, ext, change, stats }, or null
    /* THE PLANET'S ENVIRONMENT, carried into the square (experimental: where the planet has one, planetenv.js): the same
     * function of direction the globe asks, at the square's own places (dirAt is the exponential map, as planetenv.js's
     * localToSphere), so a rock, a bed or a wetland potential here is the globe's there.
     *   env.at(x, z)          every attribute (planetenv.js attributes, with the slope and convexity of the square's ground)
     *   env.rockAt(x, z, h)   the LITHOS lithology of the bed at (x, z), h metres above the sea (default: just under the ground)
     *   env.grid(n, key)      one attribute on an n × n raster of cell centres (row 0 north), as a Float32Array */
    const EW = world.env || null;
    P.env = EW ? {
      version: EW.version,
      at(x, z) { const d = dirAt(x, z).slice(), e = world.elev(d[0], d[1], d[2], res), g = 2, sx = (height(x + g, z) - height(x - g, z)) / (2 * g), sz = (height(x, z + g) - height(x, z - g)) / (2 * g), ring = (height(x + 6, z) + height(x - 6, z) + height(x, z + 6) + height(x, z - 6)) / 4;
        return EW.attributes(d, e, Math.atan(Math.hypot(sx, sz)) * 180 / PI, (height(x, z) - ring) / 6); },
      rockAt(x, z, h) { const d = dirAt(x, z), hh = h == null ? world.elev(d[0], d[1], d[2], res) - 0.5 : h; return EW.rockAtPoint([d[0] * (R + hh), d[1] * (R + hh), d[2] * (R + hh)]); },
      grid(n, key) { const out = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = P.env.at(((i + 0.5) / n - 0.5) * size, ((j + 0.5) / n - 0.5) * size), v = a[key]; out[j * n + i] = typeof v === 'number' ? v : NaN; } return out; },
    } : null;
    return P;
  }

  /* THE SQUARE'S BIOMES. A landed square shows what the globe shows: every cell of its paint is the planet's biome at
   * that spot (the climate's, or what was painted there on the globe), as the land cover has it (a forest opened up is
   * its open country). LANDED says which of the engine's biomes (paint.js) each of the planet's is laid out as, and how
   * thick: [id, density, stand age]. Desert, tundra and the dry grasslands are biomes of the engine's own; the rest take
   * the nearest of its northern ones. The sea and what grows under it are water, not paint. */
  const LANDED = {
    ice: ['bare', 0.8], tundra: ['tundra', 0.8], taiga: ['sprucefir', 0.9], steppe: ['drygrass', 0.7], temperate: ['mixedwood', 0.85], grassland: ['meadow', 0.8],
    desert: ['desert', 0.8], savanna: ['drygrass', 0.9], jungle: ['hardwood', 1, 'old'], rock: ['outcrop', 0.8], beach: ['sandbeach', 0.8], wavecut: ['wavecut', 0.9], mangrove: ['swamp', 0.8],
    alpine: ['meadow', 0.6], chaparral: ['barren', 0.9], cloudforest: ['hardwood', 0.95], badlands: ['desert', 0.5], cactus: ['desert', 0.9], floodplain: ['floodplain', 0.85], marsh: ['marsh', 0.9], peatland: ['bog', 0.9], saltflat: ['desert', 0.3], volcanic: ['outcrop', 1],
    crimson: ['hardwood', 0.85], violet: ['meadow', 0.8], azure: ['sprucefir', 0.85], gold: ['drygrass', 0.8], heath: ['barren', 0.8], glass: ['bare', 0.8],
    // 1.88: farmland and desert are the engine's own biomes of the same names.
    hayfield: ['hayfield', 0.8], rowcrop: ['rowcrop', 0.8], corn: ['corn', 0.8], grain: ['grain', 0.8], plowed: ['plowed', 0.8], fallow: ['fallow', 0.8], orchard: ['orchard', 0.8], vineyard: ['vineyard', 0.8],
    erg: ['erg', 0.8], reg: ['reg', 0.8], desertscrub: ['desertscrub', 0.8],
  };
  const FOREST_PAINT = { sprucefir: 1, mixedwood: 1, hardwood: 1, swamp: 1 };
  /** The biomes of the square P (a patch of `world`) on an n × n raster (cell centres, row 0 north), as procworld.js's
   *  biomes() gives them and paint.js keeps paint: { n, grid (0 = water, else an index into brushes, from 1),
   *  brushes [{ b, d, a }], share { paint id: 0..1 }, planet { planet id: 0..1 }, ids (the planet's biome of each cell,
   *  as an index into BIOME_IDS; 255 = water), water 0..1, min, max }. */
  function layout(world, P, n) {
    n = n || 256; const size = P.p.size, cell = size / n, N2 = n * n, X = (i) => (i + 0.5) * cell - size / 2, e = new Float32Array(N2), D = new Float64Array(N2 * 3); let min = Infinity, max = -Infinity;
    const res = Math.max(0.4, size / 1000 * 0.5);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, d = P.dirAt(X(i), X(j)); D[k * 3] = d[0]; D[k * 3 + 1] = d[1]; D[k * 3 + 2] = d[2]; const h = world.elev(d[0], d[1], d[2], res); e[k] = h; if (h < min) min = h; if (h > max) max = h; }
    const at = (i, j) => e[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)], ids = new Uint8Array(N2).fill(255), out = new Uint8Array(N2), brushes = [], index = new Map(), hole = [];
    const use = (b, d, a) => { const key = b + '|' + d + '|' + a; let v = index.get(key); if (!v) { if (brushes.length >= 250) return 1; brushes.push({ b, d, a }); v = brushes.length; index.set(key, v); } return v; };
    let wn = 0; const share = {}, planet = {};
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, h = e[k]; if (P.level != null && h < P.level - 0.04) { wn++; continue; } // the sea
      const x = D[k * 3], y = D[k * 3 + 1], z = D[k * 3 + 2], gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell), slope = Math.atan(Math.hypot(gx, gz)) * 57.2958;
      let id = world.biome(x, y, z, h, slope), dens = 1;
      // A forest the land cover has opened is its open country here; thinned, it is painted thinner.
      if (world.cover && LANDED[id]) { const cv = world.cover(x, y, z, id); if (cv.open !== id) { if (cv.k < 0.5) id = cv.open; else dens = cv.k; } }
      const L = LANDED[id]; if (!L) { hole.push(k); continue; } // a lake, a river, a strip of sea bed above the water: the land beside it, below
      ids[k] = BIOME_INDEX[id]; out[k] = use(L[0], FOREST_PAINT[L[0]] ? clamp(Math.round(L[1] * dens * 20) / 20, 0.3, 1) : L[1], L[2] || 'mature');
    }
    // Fresh water is the explorer's hydrology's to place on the square: its cells take the biome of the nearest land.
    for (let pass = 0; hole.length && pass < n; pass++) { const rest = [], set = [];
      for (const k of hole) { const i = k % n, j = (k / n) | 0; let got = -1; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; if (out[b * n + a]) { got = b * n + a; break; } } if (got < 0) rest.push(k); else set.push(k, got); }
      if (!set.length) break; for (let q = 0; q < set.length; q += 2) { out[set[q]] = out[set[q + 1]]; ids[set[q]] = ids[set[q + 1]]; } hole.length = 0; for (const k of rest) hole.push(k); }
    for (let k = 0; k < N2; k++) if (out[k]) { const b = brushes[out[k] - 1].b, id = BIOME_IDS[ids[k]]; share[b] = (share[b] || 0) + 1 / N2; planet[id] = (planet[id] || 0) + 1 / N2; }
    return { n, grid: out, brushes, share, planet, ids, water: wn / N2, min, max };
  }

  /* -------------------------------------------------------------------------------------------------------- pictures */
  /** The colour of the ground at a direction, lit only by its own slope against a light from the upper left: [r, g, b]. */
  function colourAt(world, x, y, z, res, e0) {
    const e = e0 == null ? world.elev(x, y, z, res) : e0, id = world.biome(x, y, z, e, 0);
    if (id === 'ocean') { const k = clamp(-e / (world.peak * 0.2), 0, 1); return [46 - 30 * k, 104 - 56 * k, 150 - 62 * k, e]; }
    let c = BIOMES[id].rgb; if (world.cover && e > 0) { const cv = world.cover(x, y, z, id); if (cv.open !== id && cv.k < 0.999) c = mixc(BIOMES[cv.open].rgb, c, clamp(cv.k, 0, 1)); } // the land cover, as the tiles have it
    return [c[0], c[1], c[2], e];
  }
  /** The planet as a disc seen from far off, px × px RGBA (clear outside the disc), turned so (lat0, lon0) faces the viewer.
   *  o (optional): o.water draws the rivers and lakes (where the world has them: setWater); o.colour(d, e, slope) colours the
   *  land as a diagnostic layer (planetenv.js), as planRows does. Without o the disc is drawn as it always was. */
  function preview(world, px, lat0, lon0, o) {
    o = o || {}; const H = o.water ? world.hydro : null;
    px = px || 256; const img = new Uint8ClampedArray(px * px * 4), fr = frame(dirOf(lat0 || 0, lon0 || 0)), E = fr.e, Nn = fr.n, U = fr.u, res = world.R * 2.4 / px, rr = px * 0.46;
    const share = {}; let land = 0, all = 0, top = 0;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const sx = (i + 0.5 - px / 2) / rr, sy = (px / 2 - j - 0.5) / rr, r2 = sx * sx + sy * sy, k = (j * px + i) * 4;
      if (r2 > 1.14) continue;
      if (r2 > 1) { const a = 1 - (Math.sqrt(r2) - 1) / 0.068; img[k] = 110; img[k + 1] = 170; img[k + 2] = 255; img[k + 3] = 150 * a * a; continue; } // the air, edge on
      const sz = Math.sqrt(1 - r2), x = E[0] * sx + Nn[0] * sy + U[0] * sz, y = E[1] * sx + Nn[1] * sy + U[1] * sz, z = E[2] * sx + Nn[2] * sy + U[2] * sz; let c = colourAt(world, x, y, z, res);
      const id = world.biome(x, y, z, c[3], 0); share[id] = (share[id] || 0) + sz; all += sz; if (c[3] > 0) { land += sz; if (c[3] > top) top = c[3]; }
      // Shade: relief from a second sample toward the light, the sun from the upper left, haze toward the limb.
      const hx = x - (E[0] - Nn[0]) * 0.012, hy = y - (E[1] - Nn[1]) * 0.012, hz = z - (E[2] - Nn[2]) * 0.012, hl = Math.hypot(hx, hy, hz), e2 = world.elev(hx / hl, hy / hl, hz / hl, res);
      if (c[3] > 0 && (H || o.colour)) { let wet = false; const d = [x, y, z];
        if (H) { const q = H.ask(x, y, z); if (q.ww > 0 && q.d < Math.max(q.ww / 2, res * 0.6)) { c = [70, 128, 172, c[3]]; wet = true; } else if (q.lake >= 0 && q.mask > 0 && c[3] < H.lakeLevel(q.lake)) { c = [58, 112, 158, c[3]]; wet = true; } }
        if (o.colour && !wet) { const dc = o.colour(d, c[3], Math.atan(Math.abs(e2 - c[3]) / (world.R * 0.017)) * 180 / PI); if (dc) c = [dc[0], dc[1], dc[2], c[3]]; } }
      const rel = c[3] > 0 ? clamp(1 + (Math.max(e2, 0) - c[3]) / world.peak * 2.6, 0.6, 1.35) : 1, sun = clamp(0.3 + 0.9 * (-sx * 0.45 + sy * 0.45 + sz * 0.77), 0.08, 1.15), haze = Math.pow(1 - sz, 2.4) * 0.75, sh = rel * sun;
      img[k] = c[0] * sh * (1 - haze) + 120 * haze * sun; img[k + 1] = c[1] * sh * (1 - haze) + 170 * haze * sun; img[k + 2] = c[2] * sh * (1 - haze) + 240 * haze * sun; img[k + 3] = 255;
    }
    for (const id in share) share[id] /= all;
    return { px, rgba: img, land: all ? land / all : 0, top, share };
  }
  /** Rows j0..j1 (from the top) of a plan map of the planet, equirectangular: longitude across from o.lon0 (west edge) to
   *  o.lon1, latitude down from o.lat0 (north edge) to o.lat1, into o.rgba (o.w × o.h, RGBA). Each pixel is the ground's
   *  colour as the globe shows it from orbit (biome and land cover, the sea by depth), rivers and lakes as water (a river
   *  narrower than a pixel is drawn a pixel wide), shaded by the slope against a light from the north-west. Pixels beyond a
   *  pole are left clear. With o.colour(d, e, slope) the land takes that colour instead (a diagnostic layer). With o.step > 1 a computed row is also copied into the step-1 rows below it, so a map filled in
   *  passes (every 8th row, then every 4th, ...) shows the whole of it at once, coarse, then finer. Returns the rows done. */
  function planRows(world, o, j0, j1) {
    const w = o.w, h = o.h, img = o.rgba, R = world.R, H = world.hydro, dLon = (o.lon1 - o.lon0) / w, dLat = (o.lat0 - o.lat1) / h, step = o.step || 1;
    const px = Math.max(Math.abs(dLat), 1e-6) * PI / 180 * R, res = Math.max(px * 0.7, 0.5), lt = Math.max(Math.abs(dLat), 1e-6);
    let n = 0;
    for (let j = j0; j < Math.min(j1, h); j++) {
      const lat = o.lat0 - (j + 0.5) * dLat, row = j * w * 4, cl = Math.max(Math.cos(lat * PI / 180), 0.05), ln = lt / cl; n++;
      if (lat > 90 || lat < -90) { for (let i = 0; i < w; i++) img[row + i * 4 + 3] = 0; }
      else for (let i = 0; i < w; i++) {
        const lon = o.lon0 + (i + 0.5) * dLon, d = dirOf(lat, lon), e = world.elev(d[0], d[1], d[2], res), k = row + i * 4, sea = e < 0 && (!H || H.ask(d[0], d[1], d[2]).ocean); let c, wet = sea; // a closed basin under the sea's level is land (or its lake), not the sea
        if (sea) { const t = clamp(-e / (world.peak * 0.2), 0, 1); c = [46 - 30 * t, 104 - 56 * t, 150 - 62 * t]; }
        else { c = null; if (H) { const q = H.ask(d[0], d[1], d[2]); if (q.ww > 0 && q.d < Math.max(q.ww / 2, px * 0.55)) c = [70, 128, 172]; else if (q.lake >= 0 && q.mask > 0 && e < H.lakeLevel(q.lake)) c = [58, 112, 158]; wet = !!c; }
          if (!c) c = colourAt(world, d[0], d[1], d[2], res, e); }
        // The slope toward the light: the ground a pixel to the north-west, against this one.
        const d2 = dirOf(Math.min(lat + lt, 90), lon - ln), e2 = Math.max(world.elev(d2[0], d2[1], d2[2], res), 0), sh = clamp(1 + (Math.max(e, 0) - e2) / (px * 1.41) * 0.9, 0.55, 1.4);
        // o.colour (a diagnostic, planetenv.js): the land's colour from it, where it has one (the water stays water).
        if (o.colour && !wet) { const dc = o.colour(d, e, Math.atan(Math.abs(e - e2) / (px * 1.41)) * 180 / PI); if (dc) c = dc; }
        img[k] = c[0] * sh; img[k + 1] = c[1] * sh; img[k + 2] = c[2] * sh; img[k + 3] = 255;
      }
      for (let r = 1; r < step && j + r < h; r++) img.copyWithin((j + r) * w * 4, row, row + w * 4); // the coarse pass fills the rows below
    }
    return n;
  }
  /** Rough facts of the whole planet, from a few thousand points spread evenly: { land (0..1), top (m), share { biome: 0..1 } }. */
  function survey(world, count) {
    // A planet with a biome mix is looked at as its mix was fitted (finer, and with the slope), so the shares read back as set.
    count = count || 3000; const share = {}; let land = 0, top = 0; const mx = !!world.p.mix, res = mx ? 30 : world.R / 40, fr = 60 / world.R;
    for (let i = 0; i < count; i++) { const y = 1 - 2 * (i + 0.5) / count, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = world.elev(x, y, z, res);
      let slope = 0; if (mx && e > 0) { const F = frame([x, y, z]), d1 = world.elev(x + F.e[0] * fr, y + F.e[1] * fr, z + F.e[2] * fr, res) - e, d2 = world.elev(x + F.n[0] * fr, y + F.n[1] * fr, z + F.n[2] * fr, res) - e; slope = Math.atan(Math.hypot(d1, d2) / 60) * 57.2958; }
      const id = world.biome(x, y, z, e, slope); share[id] = (share[id] || 0) + 1 / count; if (e > 0) { land++; if (e > top) top = e; } }
    return { land: land / count, top, share };
  }

  /** THE WATER, MADE ONE WAY. The rivers and lakes of world W with the hydrology options ho (W's own by default): the rock's
   *  erodibility attached first where the options ask for it (ENV: planetenv.js's OzonePlanetEnv, where it is loaded), then
   *  the evolution layer (made from the ground before it), then the drainage over the evolved ground. The water worker, the
   *  page when the worker cannot run, and a square landed before the worker has answered all make it here, so the globe and
   *  the square never disagree for having been made two ways. Returns { D, evo } (W's evolution is set; its water is not). */
  function prepareWater(W, ho, ENV) {
    ho = ho || W.hydroOptions || hydroOptionsFor(W.p);
    if (ENV && (ho.geology || ho.evolve || ho.biome || ho.fields)) ENV.attach(W, API, ho);
    W.setEvolution(null); const evo = ho.evolve || W.p.erosion > 0 ? W.evolveData() : null; if (evo) W.setEvolution(evo);
    return { D: W.hydroData(undefined, ho), evo };
  }
  const GULLY_DEFAULT = 60; // and its gullies' depth
  const PEAT_DEFAULT = 60; // and its peatland's ridges
  const EROSION_DEFAULT = 60; // a new planet's erosion (an older one, made without it, keeps 0)
  const API = { EROSION_DEFAULT, GULLY_DEFAULT, PEAT_DEFAULT, erosionLayer, MIX_FIXED, MIX_NICHE, normalizeMix, encodeMix, decodeMix, prepareWater, dinfFan, GEO_DEFAULTS, GEO_KEYS, CLASS_HA, hydroOptionsFor, RADII, LIMITS, BIOMES, BIOME_IDS, LANDED, layout, GROUNDS, VERT_BYTES, normalize, sourceId, parseSource, paramKey, isPlanet, nameFor, make, latLon, dirOf, frame, faceDir, dirFace, tileEdge, maxLevel, lodTiles, tileIndices, buildTile, patch, preview, planRows, survey, makeNoise3, fbm3, subSteep };
  return API;
});
