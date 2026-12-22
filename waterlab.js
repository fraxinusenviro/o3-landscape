/* OZONE — the Water Lab (waterlab.js): waterbodies and their rock, made to a recipe.
 *
 * Grown from the River Rock Lab prototype (a rocky river reach from a handful of numbers and a seed), and widened from
 * rivers to the other water a landscape holds. A RECIPE is a kind of waterbody and its parameters:
 *
 *   FRESH WATER   river · stream · lake · pond · wetland
 *   COAST         beach · rocky shore · estuary
 *
 * Every kind is the same few things: a PROFILE (how wide the bed or the shelf is, how far the ground rises from it and at
 * what slope, how much the line wanders, how high the water stands), two populations of ROCK (the bed's, under or at the
 * water; the bank's or the shore's, above it: size, how much sizes vary, how many, shape, rock type, finish), a SEED, and
 * how its water moves (running, still, breaking, tidal). The same recipe is used three ways, so they cannot disagree:
 *
 *   THE SPECIMEN   build(): a 48 m piece of the waterbody as triangles (ground, bed rocks, bank rocks, water), drawn in
 *                  the Studio's Water Lab pane and written out as a GLB (glb()).
 *   THE SCENE      rasterStones() and channelStones(): the recipe's rocks laid on a real square's standing water, coast
 *                  and channels (app.js).
 *   THE GLOBE      reach(): the stones of a piece of a planet's river, laid on its cross-section as the lab lays a reach
 *                  (every river and stream of a planet, to the recipe in use for its kind or else the kind as the lab
 *                  opens it); site(): what a place by standing water or the sea calls for, in rockgen's own terms
 *                  (planetview.js).
 *
 * WHICH KIND a piece of water is (classify) is decided from plain facts, the same on the globe and in the square cut
 * from it: a river under 5 m wide is a stream, one at the sea's level an estuary; standing water under a hectare is a
 * pond, shallow and wet-margined a wetland; the sea's shore is a beach where it is gentle and a rocky shore where steep.
 * A recipe IN USE for a kind (use, inUse) is what every water of that kind takes. A kind with none takes, on a planet and on an
 * island, the recipe the lab opens it with (site's open; islandrock.js cuts an island's stream banks to it too); in a square
 * of the Studio it keeps what the engine did before.
 *
 * Stones are rockgen's (rockgen.js): rounded → cobble, boulder; angular → rubble, block; slab → slab, shelf. A recipe of
 * the prototype (schema ozone.river-rock-lab/v1) opens as a river.
 *
 * It is scenery: the water is a surface, not a flow or a tide computed; nothing here is hydraulics or engineering.
 * Pure (no DOM, no WebGL); tested in test/waterlab.test.js. */
(function (root, factory) {
  const RG = typeof module === 'object' && module.exports ? require('./rockgen.js') : root.OzoneRockGen;
  const M = factory(RG); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneWaterLab = M;
})(typeof self !== 'undefined' ? self : this, function (RG) {
  'use strict';
  const VERSION = '1.0.0', SCHEMA = 'ozone.water-lab/v1', RIVER_SCHEMA = 'ozone.river-rock-lab/v1';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function rnd(seed) { let x = seed | 0; return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hash = (a, b, c) => { let t = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); t = Math.imul(t ^ (t >>> 13), 1103515245); return (t ^ (t >>> 16)) | 0; };

  /* ------------------------------------------------------------------------------------------------ what can be set */
  const SHAPES = ['Rounded', 'Angular', 'Slab', 'Mixed'], TYPES = ['Mixed alluvium', 'Granite', 'Slate', 'Sandstone', 'Basalt'];
  const FINISHES = ['Water-worn', 'Coarse grain', 'Stratified', 'Moss & lichen', 'Tide-stained'];
  const PALETTE = { 'Granite': [[.47, .48, .46], [.61, .595, .54], [.45, .46, .51]], 'Slate': [[.31, .37, .42], [.41, .48, .50], [.42, .41, .40]], 'Sandstone': [[.67, .51, .34], [.56, .44, .33], [.74, .63, .47]], 'Basalt': [[.29, .33, .33], [.35, .37, .39], [.39, .39, .40]],
    'Mixed alluvium': [[.45, .49, .48], [.68, .60, .47], [.34, .41, .41], [.55, .48, .43], [.59, .60, .55], [.49, .43, .40]] };
  // Each number's least, most, step and unit. The prototype's ranges lie inside these, so its recipes stay valid.
  const FIELDS = { width: [0.6, 24, 0.1, ' m'], depth: [0.2, 4, 0.05, ' m'], bend: [0, 6, 0.1, ' m'], slope: [0.65, 14, 0.05, ':1'], water: [0.05, 0.98, 0.01, ''],
    bedSize: [0.05, 1.05, 0.01, ' m'], bedSpread: [0, 1, 0.01, ''], bedD: [0, 18, 0.1, ' / m²'], bedShape: SHAPES, bedType: TYPES, bedFinish: FINISHES,
    bankSize: [0.08, 2.6, 0.01, ' m'], bankSpread: [0, 1, 0.01, ''], bankD: [0, 9, 0.1, ' / m'], bankShape: SHAPES, bankType: TYPES, bankFinish: FINISHES,
    grain: [0, 1.6, 0.05, ''], seed: [0, 999999, 1, ''] };
  const BASE = { width: 5.4, depth: 1.45, bend: 3.0, slope: 1.55, water: .48, bedSize: .39, bedSpread: .73, bedD: 7.6, bedShape: 'Rounded', bedType: 'Mixed alluvium', bedFinish: 'Water-worn',
    bankSize: 1.02, bankSpread: .66, bankD: 3.5, bankShape: 'Angular', bankType: 'Granite', bankFinish: 'Moss & lichen', seed: 137, grain: .8 };

  /* THE KINDS. form: the plan of the specimen (channel: a bed between two banks; shore: land on one side, water on the
   * other; basin: water closed round by its shore). rise: how the bank climbs from the water (even; step: rock ledges;
   * flat: a wide low margin that rises late; berm: a storm ridge near its top). drop: how far the bed falls away from the
   * shore, as a share of the depth. motion: how the water is drawn. labels: what each number means for this kind.
   * ground: [bed, bank, top] colours. tone: the water's [shallow, deep] colours. presets: the first is the kind as it opens. */
  const L = (width, depth, bend, slope, water, bed, bank) => ({ width, depth, bend, slope, water, bed, bank });
  const KINDS = {
    river: { label: 'River', family: 'fresh', form: 'channel', rise: 'even', drop: 0, motion: 'flow', bias: 'toe', blurb: 'A rocky reach between two banks, falling gently downstream.',
      labels: L('Bed width', 'Incision depth', 'Meander amplitude', 'Bank run / rise', 'Water above bed', 'Bed rocks', 'Bank rocks'),
      ground: [[.355, .325, .26], [.47, .395, .275], [.35, .405, .28]], tone: [[.10, .45, .43], [.57, .79, .82]],
      presets: [['natural', 'Cobble brook', {}], ['slate', 'Slate run', { width: 4.5, depth: 1.65, bend: 2.1, water: .42, bedShape: 'Slab', bedType: 'Slate', bedFinish: 'Stratified', bedSize: .53, bankSize: 1.34, bankShape: 'Slab', bankType: 'Slate', bankFinish: 'Stratified', bankD: 4.7, seed: 381 }],
        ['armour', 'Armoured bank', { width: 6.2, depth: 1.23, bend: 1, slope: 1.2, water: .50, bedSize: .26, bedD: 12, bankSize: 1.14, bankSpread: .34, bankD: 6, bankType: 'Granite', bankFinish: 'Coarse grain', seed: 902 }]] },
    stream: { label: 'Stream', family: 'fresh', form: 'channel', rise: 'even', drop: 0, motion: 'flow', bias: 'toe', blurb: 'A small brook: narrow, quick, its stones large for its width.',
      labels: L('Bed width', 'Incision depth', 'Meander amplitude', 'Bank run / rise', 'Water above bed', 'Bed rocks', 'Bank rocks'),
      ground: [[.34, .31, .25], [.43, .37, .26], [.31, .39, .25]], tone: [[.12, .43, .38], [.60, .80, .80]],
      presets: [['brook', 'Woodland brook', { width: 1.7, depth: .7, bend: 2.4, slope: 1.25, water: .36, bedSize: .2, bedSpread: .7, bedD: 11, bankSize: .62, bankShape: 'Rounded', bankD: 3, seed: 211 }],
        ['steppool', 'Step-pool', { width: 2.3, depth: 1.05, bend: 1.2, slope: .95, water: .3, bedSize: .5, bedSpread: .85, bedD: 7.5, bedShape: 'Angular', bedType: 'Granite', bedFinish: 'Coarse grain', bankSize: 1.2, bankSpread: .5, bankD: 4.2, seed: 4471 }],
        ['mossy', 'Mossy ravine', { width: 1.4, depth: 1.3, bend: 1.6, slope: .8, water: .25, bedSize: .28, bedD: 9, bedType: 'Slate', bedFinish: 'Moss & lichen', bankSize: .9, bankShape: 'Slab', bankType: 'Slate', bankD: 4.5, seed: 77 }]] },
    lake: { label: 'Lake', family: 'fresh', form: 'shore', rise: 'even', drop: .9, motion: 'still', bias: 'toe', blurb: 'A lake shore: a stony shelf under still water, boulders along the edge.',
      labels: L('Shelf width', 'Shore height', 'Shoreline wander', 'Shore run / rise', 'Water level', 'Lakebed rocks', 'Shore rocks'),
      ground: [[.37, .35, .29], [.45, .40, .29], [.33, .40, .27]], tone: [[.11, .36, .40], [.50, .72, .80]],
      presets: [['boulder', 'Boulder shore', { width: 9, depth: 1.6, bend: 2.4, slope: 3.2, water: .5, bedSize: .3, bedSpread: .8, bedD: 4, bedType: 'Granite', bankSize: .95, bankSpread: .75, bankShape: 'Rounded', bankD: 2.4, seed: 5120 }],
        ['shingle', 'Shingle bay', { width: 12, depth: 1.1, bend: 4, slope: 6, water: .45, bedSize: .11, bedSpread: .5, bedD: 14, bankSize: .2, bankSpread: .55, bankShape: 'Rounded', bankType: 'Mixed alluvium', bankFinish: 'Water-worn', bankD: 6, seed: 903 }],
        ['ledge', 'Slate ledges', { width: 6, depth: 2.4, bend: 1.5, slope: 1.3, water: .4, bedSize: .6, bedShape: 'Slab', bedType: 'Slate', bedFinish: 'Stratified', bedD: 2.2, bankSize: 1.7, bankShape: 'Slab', bankType: 'Slate', bankFinish: 'Stratified', bankD: 3, seed: 41 }]] },
    pond: { label: 'Pond', family: 'fresh', form: 'basin', rise: 'even', drop: .55, motion: 'still', bias: 'toe', blurb: 'Still water closed round by its own rim.',
      labels: L('Bed across', 'Rim height', 'Outline wander', 'Rim run / rise', 'Water level', 'Pond bed rocks', 'Rim rocks'),
      ground: [[.30, .29, .23], [.40, .36, .25], [.31, .40, .25]], tone: [[.10, .30, .24], [.44, .62, .58]],
      presets: [['woodland', 'Woodland pond', { width: 11, depth: 1.1, bend: 1.4, slope: 2.6, water: .62, bedSize: .14, bedSpread: .6, bedD: 2.5, bankSize: .5, bankSpread: .7, bankShape: 'Rounded', bankD: 1.5, seed: 660 }],
        ['quarry', 'Quarry pool', { width: 13, depth: 2.6, bend: .6, slope: .8, water: .55, bedSize: .45, bedShape: 'Angular', bedType: 'Basalt', bedFinish: 'Coarse grain', bedD: 3, bankSize: 1.3, bankShape: 'Angular', bankType: 'Basalt', bankFinish: 'Coarse grain', bankD: 2.8, seed: 1888 }],
        ['tarn', 'Tarn', { width: 15, depth: 1.5, bend: 2.2, slope: 2, water: .5, bedSize: .35, bedType: 'Granite', bedD: 3.4, bankSize: 1.5, bankSpread: .8, bankShape: 'Rounded', bankFinish: 'Coarse grain', bankD: 1.6, seed: 2750 }]] },
    wetland: { label: 'Wetland', family: 'fresh', form: 'shore', rise: 'flat', drop: .25, motion: 'still', bias: 'even', blurb: 'A marsh or bog pool: dark shallow water, a low wet margin, a few sunk boulders.',
      labels: L('Pool width', 'Margin height', 'Edge wander', 'Margin run / rise', 'Water level', 'Pool rocks', 'Margin rocks'),
      ground: [[.24, .21, .17], [.33, .29, .19], [.36, .37, .22]], tone: [[.20, .21, .12], [.46, .50, .42]],
      presets: [['fen', 'Fen margin', { width: 10, depth: .5, bend: 3.5, slope: 10, water: .7, bedSize: .25, bedSpread: .5, bedD: .25, bankSize: .7, bankSpread: .7, bankShape: 'Rounded', bankD: .35, seed: 3090 }],
        ['bog', 'Boulder bog pool', { width: 8, depth: .45, bend: 4.4, slope: 12, water: .75, bedSize: .5, bedSpread: .6, bedD: .45, bedType: 'Granite', bedFinish: 'Moss & lichen', bankSize: 1.3, bankSpread: .8, bankShape: 'Rounded', bankD: .7, seed: 1207 }]] },
    beach: { label: 'Beach', family: 'coast', form: 'shore', rise: 'berm', drop: .7, motion: 'swash', bias: 'ridge', salt: true, blurb: 'A beach face running up from the sea to a storm ridge.',
      labels: L('Nearshore width', 'Beach height', 'Shoreline wander', 'Beach run / rise', 'Tide', 'Nearshore rocks', 'Beach and storm-ridge rocks'),
      ground: [[.58, .52, .40], [.74, .66, .50], [.62, .60, .42]], tone: [[.13, .47, .50], [.62, .84, .86]],
      presets: [['cobble', 'Cobble beach', { width: 10, depth: 2.2, bend: 1.5, slope: 5.5, water: .32, bedSize: .14, bedSpread: .5, bedD: 12, bankSize: .2, bankSpread: .6, bankShape: 'Rounded', bankType: 'Mixed alluvium', bankFinish: 'Water-worn', bankD: 9, seed: 7001 }],
        ['sand', 'Sand beach', { width: 14, depth: 1.8, bend: 2.4, slope: 9, water: .3, bedSize: .1, bedSpread: .4, bedD: .8, bankSize: .16, bankSpread: .7, bankShape: 'Rounded', bankType: 'Mixed alluvium', bankFinish: 'Water-worn', bankD: 1.2, seed: 6402 }],
        ['boulder', 'Boulder beach', { width: 8, depth: 2.6, bend: 1, slope: 3.4, water: .35, bedSize: .5, bedSpread: .6, bedD: 4.5, bedType: 'Granite', bankSize: .8, bankSpread: .6, bankShape: 'Rounded', bankFinish: 'Water-worn', bankD: 6, seed: 1930 }]] },
    rockyshore: { label: 'Rocky shore', family: 'coast', form: 'shore', rise: 'step', drop: 1.1, motion: 'swash', bias: 'toe', salt: true, blurb: 'Ledges and fallen blocks where rock meets the sea.',
      labels: L('Platform width', 'Shore height', 'Shoreline wander', 'Shore run / rise', 'Tide', 'Platform rocks', 'Cliff-foot rocks'),
      ground: [[.30, .31, .31], [.38, .38, .37], [.36, .41, .30]], tone: [[.09, .38, .44], [.58, .80, .84]],
      presets: [['basalt', 'Basalt ledges', { width: 7, depth: 3, bend: 3.5, slope: 1.6, water: .3, bedSize: .7, bedSpread: .6, bedShape: 'Slab', bedType: 'Basalt', bedFinish: 'Tide-stained', bedD: 2.6, bankSize: 1.6, bankSpread: .6, bankShape: 'Angular', bankType: 'Basalt', bankFinish: 'Tide-stained', bankD: 4, seed: 815 }],
        ['granite', 'Granite headland', { width: 6, depth: 3.4, bend: 4.5, slope: 1.3, water: .28, bedSize: .8, bedSpread: .7, bedShape: 'Rounded', bedType: 'Granite', bedFinish: 'Tide-stained', bedD: 2, bankSize: 2.1, bankSpread: .5, bankShape: 'Rounded', bankType: 'Granite', bankFinish: 'Coarse grain', bankD: 3, seed: 2204 }],
        ['wavecut', 'Wave-cut Atlantic platform', { width: 13, depth: 3.1, bend: 3.7, slope: 2.5, water: .46, bedSize: .32, bedSpread: .92, bedShape: 'Mixed', bedType: 'Granite', bedFinish: 'Water-worn', bedD: 1.3, bankSize: 2.18, bankSpread: .56, bankShape: 'Slab', bankType: 'Granite', bankFinish: 'Tide-stained', bankD: 3.1, seed: 4871 }],
        ['slate', 'Slate skerries', { width: 9, depth: 2.2, bend: 5, slope: 2.2, water: .4, bedSize: .9, bedShape: 'Slab', bedType: 'Slate', bedFinish: 'Tide-stained', bedD: 1.8, bankSize: 1.4, bankShape: 'Slab', bankType: 'Slate', bankFinish: 'Stratified', bankD: 3.6, seed: 9321 }]] },
    estuary: { label: 'Estuary', family: 'coast', form: 'channel', rise: 'flat', drop: 0, motion: 'tide', bias: 'toe', salt: true, blurb: 'A tidal channel between wide flats, a river meeting the sea.',
      labels: L('Channel width', 'Flat height', 'Channel wander', 'Flat run / rise', 'Tide', 'Channel rocks', 'Flat and margin rocks'),
      ground: [[.33, .30, .25], [.40, .36, .29], [.42, .44, .27]], tone: [[.20, .36, .33], [.60, .74, .72]],
      presets: [['mudflat', 'Mudflat channel', { width: 9.5, depth: 1.3, bend: 3.2, slope: 6, water: .55, bedSize: .12, bedSpread: .5, bedD: 2.2, bankSize: .45, bankSpread: .7, bankShape: 'Rounded', bankFinish: 'Tide-stained', bankD: 1.1, seed: 5533 }],
        ['narrows', 'Rocky narrows', { width: 6.5, depth: 2.2, bend: 1.8, slope: 1.8, water: .5, bedSize: .45, bedSpread: .7, bedD: 5, bedType: 'Granite', bedFinish: 'Tide-stained', bankSize: 1.3, bankShape: 'Angular', bankFinish: 'Tide-stained', bankD: 4.4, seed: 3318 }]] },
  };
  const KIND_IDS = Object.keys(KINDS), FAMILIES = { fresh: 'Fresh water', coast: 'Coast' };

  /** A kind's parameters as it opens, or one of its presets'. */
  function defaults(kind, preset) { const K = KINDS[kind] || KINDS.river, pr = K.presets.find((q) => q[0] === preset) || K.presets[0]; return { ...BASE, ...pr[2] }; }
  /** Parameters made whole: every field present, numbers held to their ranges, options to their lists. */
  function normalize(kind, p) {
    const out = defaults(kind); p = p || {};
    for (const k of Object.keys(FIELDS)) { if (!Object.prototype.hasOwnProperty.call(p, k)) continue; const F = FIELDS[k], v = p[k];
      if (typeof F[0] === 'string') { if (F.includes(v)) out[k] = v; } else if (typeof v === 'number' && Number.isFinite(v)) out[k] = k === 'seed' ? Math.round(clamp(v, F[0], F[1])) : clamp(v, F[0], F[1]); }
    return out;
  }
  /** A recipe as it is written to a file. */
  function recipe(kind, params, waterVisible) { kind = KINDS[kind] ? kind : 'river'; return { schema: SCHEMA, kind, units: 'meters', reachLength: N, waterVisible: waterVisible !== false, parameters: normalize(kind, params) }; }
  /** A recipe read from a file's object: this lab's, or the River Rock Lab prototype's (a river). Anything else, an option
   *  that is not one, or a number out of range is refused with a reason (as the prototype refused it). */
  function parse(src) {
    if (!src || typeof src !== 'object' || !src.parameters || typeof src.parameters !== 'object') throw new Error('Choose a Water Lab recipe.');
    let kind; if (src.schema === RIVER_SCHEMA) kind = 'river'; else if (src.schema === SCHEMA) { kind = src.kind; if (!KINDS[kind]) throw new Error('Unknown kind of waterbody: ' + String(kind).slice(0, 40) + '.'); } else throw new Error('Choose a Water Lab recipe.');
    const next = defaults(kind);
    for (const k of Object.keys(FIELDS)) { if (!Object.prototype.hasOwnProperty.call(src.parameters, k)) continue; const F = FIELDS[k], v = src.parameters[k];
      if (typeof F[0] === 'string') { if (!F.includes(v)) throw new Error('Unknown option for ' + k + '.'); next[k] = v; }
      else { if (typeof v !== 'number' || !Number.isFinite(v) || v < F[0] || v > F[1]) throw new Error('Value out of range: ' + k + '.'); next[k] = k === 'seed' ? Math.round(v) : v; } }
    return { kind, parameters: next, waterVisible: src.waterVisible !== false };
  }

  /* ------------------------------------------------------------------------------------------------ the specimen */
  const N = 48, H = N / 2;
  // How the bank climbs: b is 0 at the water's edge of the bed, 1 at the bank's top; the answer is the same.
  const RISE = { even: (b) => b, flat: (b) => Math.pow(b, 2.3), berm: (b) => b + 0.2 * Math.exp(-Math.pow((b - 0.8) / 0.13, 2)), step: (b) => { const q = b * 3.2, f = Math.floor(q); return Math.min(1, (f + smooth((q - f - 0.55) / 0.4)) / 3.2 + b * 0.04); } };
  /** The specimen's shape for a recipe: where the bed's edge is, the ground, the water. All in metres; x across, z along
   *  (the bed's edge is t = 0: t < 0 inside the bed, t > 0 up the bank, both in metres). */
  function shape(kind, P) {
    const K = KINDS[kind], band = P.depth * P.slope, form = K.form, rise = RISE[K.rise];
    const B = clamp(Math.ceil(form === 'channel' ? P.width / 2 + band * 1.1 + 3 : form === 'shore' ? Math.max(band + 4, P.width + 4) : P.width / 2 + band + 4), 13, 34);
    const zs = form === 'channel' && !K.salt ? (z) => .025 * (-z) : () => 0; // a river falls down its reach; still water and the tide do not
    const wig = (z) => .72 * Math.sin(z * .175 + .4) + .25 * Math.sin(z * .31 - .7);
    let t, edge;
    if (form === 'channel') { const center = (z) => P.bend * wig(z), wid = (z) => P.width * .5 * (1 + .105 * Math.sin(z * .27 + .5)); t = (x, z) => Math.abs(x - center(z)) - wid(z); edge = { center, wid }; }
    else if (form === 'shore') { const x0 = clamp((band - P.width) / 2, -B + P.width + 2, B - band - 2), sx = (z) => x0 + P.bend * wig(z) * .8; t = (x, z) => sx(z) - x; edge = { sx }; }
    else { const r = P.width / 2, el = clamp(Math.min(1.35, (H - band - 2.5) / Math.max(r, 0.3)), 0.6, 1.35), w = clamp(P.bend / 6, 0, 1), rad = (a) => r * (1 + w * (.16 * Math.sin(3 * a + .5) + .1 * Math.sin(2 * a - .7) + .06 * Math.sin(5 * a + 1.9)));
      t = (x, z) => { const zz = z / el, rr = Math.hypot(x, zz); return rr - rad(Math.atan2(zz, x)); }; edge = { rad, el, r }; }
    const inW = form === 'channel' ? 0 : form === 'shore' ? P.width : P.width / 2;
    function floor(x, z) {
      const tt = t(x, z), bank = clamp(tt / band, 0, 1);
      const low = .035 * Math.sin(x * 1.9 + z * .55) + .026 * Math.cos(z * .82 - x * .83), top = .16 * Math.sin(x * .83 + z * .31) + .105 * Math.cos(z * .57 + x * .39);
      let h = zs(z) + P.depth * rise(bank) + mix(low, top, bank); if (K.drop && tt < 0) h -= K.drop * P.depth * smooth(-tt / inW); return h;
    }
    // Where the water's edge lies up the bank (metres from the bed's edge): the rise's own inverse, by halving.
    let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (rise(m) < P.water) lo = m; else hi = m; } const wet = hi * band;
    const level = (z) => zs(z) + P.water * P.depth;
    return { kind, K, P, form, B, N, H, band, inW, t, edge, floor, level, wet, zs };
  }
  const unit3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* A stone of rockgen for a shape and a size, kept once made: [finest … coarsest] of 320, 80 and 20 triangles. */
  const STONES = new Map(), VARIANTS = 3;
  function rockKind(shape, size) { return shape === 'Slab' ? (size < 1.2 ? 'slab' : 'shelf') : shape === 'Angular' ? (size < 0.5 ? 'rubble' : 'block') : size < 0.45 ? 'cobble' : 'boulder'; }
  function stoneMesh(kind, v) { const key = kind + v; let m = STONES.get(key); if (!m) { if (!RG) throw new Error('waterlab: rockgen.js is not loaded'); m = RG.make(kind, 811 + v * 97 + kind.length * 13, { levels: [2, 1, 0] }); STONES.set(key, m); } return m; }

  /** The stones of one zone ('bed' or 'bank') of the specimen: [{ x, y, z, size, shape, kind, v, yaw, sx, sz, sy, tilt, ci, shade }], and
   *  how many the recipe asked for (`asked`; more than the cap are not drawn). The same for the same recipe. */
  function stones(S, zone) {
    const P = S.P, K = S.K, bed = zone === 'bed', r = rnd(P.seed + (bed ? 1009 : 7709) + KIND_IDS.indexOf(S.kind) * 31), out = [], form = S.form;
    const per = form === 'channel' ? N * 2 : form === 'shore' ? N : TAU * S.edge.r * Math.sqrt((1 + S.edge.el * S.edge.el) / 2);
    const area = form === 'channel' ? P.width * N : form === 'shore' ? P.width * N : Math.PI * S.edge.r * S.edge.r * S.edge.el;
    const asked = Math.round(bed ? P.bedD * area : P.bankD * per), max = Math.min(bed ? 2500 : 720, asked), size0 = P[zone + 'Size'], spread = P[zone + 'Spread'], pal = PALETTE[P[zone + 'Type']];
    for (let i = 0; i < max; i++) {
      const a = r(), u = r(), s0 = r(), side = r() < .5 ? -1 : 1, size = size0 * Math.exp((s0 - .5) * 2.4 * spread);
      // How far from the bed's edge: inside it for the bed (out to the shelf's width), up the bank for the bank (gathered
      // at its toe, or toward its ridge on a beach, or spread evenly on a marsh's margin).
      const tt = bed ? -(form === 'basin' ? 1 - Math.sqrt(u) * .97 : u * .97 + .015) * (form === 'channel' ? 1 : S.inW) : (K.bias === 'ridge' ? .25 + .7 * (1 - Math.pow(u, 1.6)) : K.bias === 'even' ? .04 + .9 * u : Math.pow(u, 1.75) * .90 + .04) * S.band;
      let x, z;
      if (form === 'channel') { z = mix(-H + .6, H - .6, a); const w = S.edge.wid(z); x = bed ? (u * 2 - 1) * w * .97 + side * .14 * Math.sin(z * .39) : side * (w + tt); x += S.edge.center(z); }
      else if (form === 'shore') { z = mix(-H + .6, H - .6, a); x = S.edge.sx(z) - tt; }
      else { const ang = a * TAU, rr = Math.max(0, S.edge.rad(ang) + tt); x = rr * Math.cos(ang); z = rr * Math.sin(ang) * S.edge.el; }
      const shape = P[zone + 'Shape'] === 'Mixed' ? SHAPES[Math.floor(r() * 3)] : P[zone + 'Shape'], yaw = r() * TAU, sx = .8 + r() * .37, sz = .72 + r() * .39, sy = shape === 'Slab' ? .7 + r() * .4 : .8 + r() * .45, tilt = (r() - .5) * (shape === 'Slab' ? .46 : .29), ci = Math.floor(r() * pal.length), shade = .83 + r() * .29, v = Math.floor(r() * VARIANTS);
      if (Math.abs(x) + size * .55 > S.B || Math.abs(z) + size * .55 > H) continue;
      // Storm cobbles keep their own orientation. Fractured bedrock
      // shares a strike along the platform, with local variation.
      const strike = S.kind === 'rockyshore' && shape === 'Slab' ? 1.16 + .21*Math.sin(z*.19) + .06*yaw : yaw;
      out.push({ x, y: S.floor(x, z) - size * (bed ? .04 : .10), z, size, shape, kind: rockKind(shape, size), v, yaw: strike, sx, sz, sy, tilt, ci, shade });
    }
    return { list: out, asked, capped: asked > max };
  }

  /* Vertices are twelve numbers: position, normal, colour, and three of material: [what it is (0..4 a rock's finish, 6
   * ground, 7 water), height above the water there (m; for water, how near the edge: 0 open water .. 1 the shore), bank share or local sea depth]. */
  const FLOATS = 12, MAT_GROUND = 6, MAT_WATER = 7;
  function rocksMesh(S, zone, list) {
    const P = S.P, fin = FINISHES.indexOf(P[zone + 'Finish']), pal = PALETTE[P[zone + 'Type']], bank = zone !== 'bed'; let tris = 0;
    const lodOf = (st) => (st.size < .34 ? 2 : !bank || st.size < 1.42 || st.shape === 'Angular' ? 1 : 0);
    for (const st of list) tris += stoneMesh(st.kind, st.v).triangles[lodOf(st)];
    const out = new Float32Array(tris * 3 * FLOATS); let o = 0;
    for (const st of list) {
      const m = stoneMesh(st.kind, st.v), A = m.lods[lodOf(st)], n = A.length / 10, c = Math.cos(st.yaw), s = Math.sin(st.yaw), col = pal[st.ci], wl = S.level(st.z), ax = st.size * st.sx, ay = st.size * st.sy, az = st.size * st.sz;
      for (let i = 0; i < n; i++) { const q = i * 10, lx = A[q] * ax, ly = A[q + 1] * ay, lz = A[q + 2] * az, dx = c * lx - s * lz, dz = s * lx + c * lz, py = st.y + ly + dx * st.tilt;
        // The normal: scaled the other way (so a flattened stone's faces still face out), turned with the stone.
        const nx0 = A[q + 3] / st.sx, ny0 = A[q + 4] / st.sy, nz0 = A[q + 5] / st.sz, nn = unit3([c * nx0 - s * nz0, ny0, s * nx0 + c * nz0]), k = st.shade * (.62 + .38 * A[q + 9]);
        out[o++] = st.x + dx; out[o++] = py; out[o++] = st.z + dz; out[o++] = nn[0]; out[o++] = nn[1]; out[o++] = nn[2];
        out[o++] = clamp(col[0] * k, 0, 1); out[o++] = clamp(col[1] * k, 0, 1); out[o++] = clamp(col[2] * k, 0, 1); out[o++] = fin; out[o++] = py - wl; out[o++] = bank ? 1 : 0; }
    }
    return out;
  }
  function terrainMesh(S) {
    const K = S.K, B = S.B, nx = Math.round(82 * B / 13), nz = 132, a = new Float32Array((nx * nz * 6 + (nx + nz) * 12) * FLOATS); let o = 0;
    const G = K.ground, normal = (x, z) => unit3([S.floor(x - .07, z) - S.floor(x + .07, z), .14, S.floor(x, z - .07) - S.floor(x, z + .07)]);
    const colour = (x, z) => { const r = clamp(S.t(x, z) / S.band, 0, 1), g = .5 + .5 * Math.sin(x * .91 + z * .19 + Math.sin(z * .67) * 1.1), to = r > .85 ? G[2] : G[1]; return [0, 1, 2].map((i) => mix(G[0][i], to[i], r) + g * [.075, .065, .043][i]); };
    const rows = []; for (let j = 0; j <= nz; j++) { const z = mix(-H, H, j / nz), row = []; for (let i = 0; i <= nx; i++) { const x = mix(-B, B, i / nx), y = S.floor(x, z); row.push([x, y, z, ...normal(x, z), ...colour(x, z), MAT_GROUND, y - S.level(z), clamp(S.t(x, z) / S.band, 0, 1)]); } rows.push(row); }
    const put = (v) => { a.set(v, o); o += FLOATS; }, tri = (p, q, r) => { put(p); put(q); put(r); };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = rows[j][i], q = rows[j + 1][i], r = rows[j + 1][i + 1], s = rows[j][i + 1]; tri(p, q, r); tri(p, r, s); }
    // The sides of the block: the ground's edge taken straight down, so the piece reads as cut from the country.
    let low = Infinity; for (const row of rows) for (const v of row) low = Math.min(low, v[1]); const base = low - 1.1, col = [.32, .276, .223];
    const side = (keys, n) => { for (let j = 0; j < keys.length - 1; j++) { const u = keys[j], v = keys[j + 1], mk = (p, y) => [p[0], y, p[2], ...n, ...col, MAT_GROUND, 9, 0]; tri(mk(u, u[1]), mk(v, base), mk(v, v[1])); tri(mk(u, u[1]), mk(u, base), mk(v, base)); } };
    side(rows[0], [0, 0, -1]); side(rows[nz], [0, 0, 1]); side(rows.map((r) => r[0]), [-1, 0, 0]); side(rows.map((r) => r[nx]), [1, 0, 0]);
    return a;
  }
  function waterMesh(S) {
    const a = [], form = S.form, B = S.B, pad = .3, v = (x, z, e) => { a.push(x, S.level(z), z, 0, 1, 0, 0, 0, 0, MAT_WATER, e, S.K.motion === 'swash' ? Math.max(0, S.level(z) - S.floor(x, z)) : 0); }, quad = (p, q, r, s) => { v(...p); v(...q); v(...r); v(...p); v(...r); v(...s); };
    if (form === 'channel') { const nz = 160, nx = 16, P0 = (z, l) => [S.edge.center(z) + l * (S.edge.wid(z) + S.wet + pad), z, Math.abs(l)];
      for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const z0 = mix(-H + .025, H - .025, i / nz), z1 = mix(-H + .025, H - .025, (i + 1) / nz), u = mix(-1, 1, j / nx), w = mix(-1, 1, (j + 1) / nx); quad(P0(z0, u), P0(z1, u), P0(z1, w), P0(z0, w)); } }
    else if (form === 'shore') { const nz = 120, nx = 20, P0 = (z, l) => { const xs = S.edge.sx(z) - S.wet - pad; return [mix(xs, B - .025, l), z, 1 - l]; };
      for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const z0 = mix(-H + .025, H - .025, i / nz), z1 = mix(-H + .025, H - .025, (i + 1) / nz), u = Math.pow(j / nx, 1.6), w = Math.pow((j + 1) / nx, 1.6); quad(P0(z0, u), P0(z1, u), P0(z1, w), P0(z0, w)); } }
    else { const na = 96, nr = 12, P0 = (k, l) => { const ang = k / na * TAU, rr = (S.edge.rad(ang) + S.wet + pad) * l; return [rr * Math.cos(ang), rr * Math.sin(ang) * S.edge.el, l]; };
      for (let k = 0; k < na; k++) for (let j = 0; j < nr; j++) { const u = j / nr, w = (j + 1) / nr; quad(P0(k, u), P0(k + 1, u), P0(k + 1, w), P0(k, w)); } }
    return new Float32Array(a);
  }
  /** The specimen as triangles: { parts: { terrain, bed, bank, water } (Float32Array, twelve numbers a vertex), counts
   *  { bed, bank }, asked { bed, bank }, capped, B (half its width), length, shape }. */
  function build(kind, params) {
    kind = KINDS[kind] ? kind : 'river'; const P = normalize(kind, params), S = shape(kind, P), b = stones(S, 'bed'), k = stones(S, 'bank');
    return { kind, params: P, shape: S, B: S.B, length: N, counts: { bed: b.list.length, bank: k.list.length }, asked: { bed: b.asked, bank: k.asked }, capped: b.capped || k.capped, stones: { bed: b.list, bank: k.list },
      parts: { terrain: terrainMesh(S), bed: rocksMesh(S, 'bed', b.list), bank: rocksMesh(S, 'bank', k.list), water: waterMesh(S) } };
  }

  /** A built specimen as a binary glTF (a Uint8Array): the dry ground and the two rock populations, each a mesh with
   *  positions, normals and vertex colours (linear), and the recipe in the file's extras. The water is not written. */
  function glb(built) {
    const names = [['terrain', 'Terrain'], ['bed', KINDS[built.kind].labels.bed], ['bank', KINDS[built.kind].labels.bank]], bin = [], acc = [], views = [], meshes = [], nodes = []; let off = 0;
    for (const [key, nm] of names) { const data = built.parts[key], count = data.length / FLOATS; if (!count) continue; const attrs = {};
      for (const [name, k] of [['POSITION', 0], ['NORMAL', 3], ['COLOR_0', 6]]) { const raw = new Float32Array(count * 3), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < count; i++) for (let h = 0; h < 3; h++) { let v = data[i * FLOATS + k + h]; if (k === 6) v = Math.pow(clamp(v, 0, 1), 2.2); raw[i * 3 + h] = v; if (v < mn[h]) mn[h] = v; if (v > mx[h]) mx[h] = v; }
        attrs[name] = acc.length; const A = { bufferView: views.length, componentType: 5126, count, type: 'VEC3' }; if (k === 0) { A.min = mn; A.max = mx; } acc.push(A); views.push({ buffer: 0, byteOffset: off, byteLength: raw.byteLength, target: 34962 }); bin.push(raw); off += raw.byteLength; }
      nodes.push({ name: nm, mesh: meshes.length }); meshes.push({ name: nm, primitives: [{ attributes: attrs, material: 0 }] }); }
    const doc = { asset: { version: '2.0', generator: 'OZONE Water Lab ' + VERSION }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials: [{ name: 'Baked rock and ground colours', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: .84 } }],
      accessors: acc, bufferViews: views, buffers: [{ byteLength: off }], extras: { schema: SCHEMA, kind: built.kind, seed: built.params.seed, units: 'meters', note: 'Dry ground and rocks. Visual prototype; no hydraulic simulation or engineering design.', parameters: built.params } };
    const text = JSON.stringify(doc), json = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text) : Uint8Array.from(Buffer.from(text, 'utf8')), n = (json.length + 3) & ~3, out = new Uint8Array(20 + n + 8 + off), d = new DataView(out.buffer);
    d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true); d.setUint32(12, n, true); d.setUint32(16, 0x4e4f534a, true); out.fill(32, 20, 20 + n); out.set(json, 20); d.setUint32(20 + n, off, true); d.setUint32(24 + n, 0x004e4942, true);
    let p = 28 + n; for (const raw of bin) { out.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), p); p += raw.byteLength; }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------ which kind */
  const STREAM_UNDER = 5, POND_UNDER = 10000, ROCKY_OVER = 11;
  /** The kind of a piece of water, from plain facts (all optional but `water`):
   *    water   1 the sea, 2 standing fresh water, 3 running water (planet.js's numbers)
   *    width   a river's width there, m          tidal   a river at the sea's level, where it meets it
   *    area    a standing water's area, m²       depth   its depth there, or its mean depth, m
   *    wet     0..1, how wet its margins are     slope   the shore's slope, degrees      rock  0..1, bare rock at the shore
   *  The same question is asked on the globe and in a square landed from it, of the same facts. */
  function classify(f) {
    if (!f || !f.water) return null;
    if (f.water === 3) return f.tidal ? 'estuary' : (f.width || 0) < STREAM_UNDER ? 'stream' : 'river';
    if (f.water === 2) { if ((f.wet || 0) >= 0.6 && (f.depth == null || f.depth < 0.7)) return 'wetland'; return f.area != null && f.area < POND_UNDER ? 'pond' : 'lake'; }
    return (f.slope || 0) > ROCKY_OVER || (f.rock || 0) > 0.5 ? 'rockyshore' : 'beach';
  }

  /* ------------------------------------------------------------------------------------------------ recipes in use */
  const USED = {};
  /** Put a recipe in use for its kind (every water of that kind takes it), or take it out of use (params null). */
  function use(kind, params) { if (!KINDS[kind]) return; if (params) USED[kind] = normalize(kind, params); else delete USED[kind]; }
  const inUse = (kind) => USED[kind] || null, used = () => JSON.parse(JSON.stringify(USED));
  function setUsed(o) { for (const k of KIND_IDS) delete USED[k]; if (o && typeof o === 'object') for (const k of KIND_IDS) if (o[k] && typeof o[k] === 'object') USED[k] = normalize(k, o[k]); }

  /* What a recipe asks of real ground. A scene is not a 48 m specimen: stones too small to be worth a model of their own
   * are left to the ground's own surface, and the count is held to a budget by whoever lays them.
   *   bed    stones a square metre over the bed, out to `reach` metres from the water's edge (the bed's width; a river's whole bed)
   *   bank   stones a square metre over the bank: the recipe's stones a metre of bank, spread over its width (`band`) */
  const MIN_STONE = 0.1;
  function rule(kind, zone, P) {
    const K = KINDS[kind], bed = zone === 'bed', size = P[zone + 'Size'], spread = P[zone + 'Spread'], band = P.depth * P.slope;
    // The share of the recipe's stones at least MIN_STONE across (sizes are log-normal about the typical one).
    const share = spread < 0.01 ? (size >= MIN_STONE ? 1 : 0) : clamp(0.5 + (Math.log(size / MIN_STONE) / (2.4 * spread)), 0, 1);
    const den = (bed ? P.bedD : P.bankD / Math.max(band, 0.5)) * share, shp = P[zone + 'Shape'], fin = P[zone + 'Finish'];
    const sizeOf = (t) => { const lo = spread < 0.01 ? 0 : clamp(0.5 - Math.log(size / MIN_STONE) / (2.4 * spread), 0, 1); return size * Math.exp((mix(lo, 1, t) - .5) * 2.4 * spread); };
    return { kind, zone, den, band, reach: K.form === 'channel' ? Infinity : K.form === 'shore' ? P.width : P.width / 2, height: P.depth, sizeOf, shape: shp, type: P[zone + 'Type'], finish: fin, bias: K.bias,
      shapeOf: (t) => (shp === 'Mixed' ? SHAPES[Math.min(2, Math.floor(t * 3))] : shp), moss: fin === 'Moss & lichen' ? 0.9 : fin === 'Tide-stained' ? 0 : 0.12, algae: fin === 'Tide-stained' ? 0.7 : bed ? 0.3 : 0.05,
      // How light the rock is, 0 dark .. 1 pale (the scene's stones are surfaced with photographs of rock; this steers their tone).
      tone: clamp((PALETTE[P[zone + 'Type']].reduce((s, c) => s + c[0] + c[1] + c[2], 0) / (3 * PALETTE[P[zone + 'Type']].length) - 0.3) / 0.35, 0, 1) };
  }
  /** What a place on a planet calls for, in rockgen's terms ({ name, den, kinds, size, wet, algae, pick(rnd) → { kind, dia }, moss, tone }),
   *  when a recipe is in use for its kind of water; null when none is (the caller keeps rockgen's own site).
   *  c: rockgen.site's facts (water, depth, shore, seaShore, slope, cliff) and classify's (width, tidal, area, wet). cap: the most
   *  stones a square metre the globe will draw. open: a kind with no recipe in use takes the one the lab opens with (2.5:
   *  planets and islands), or its preset of that name. */
  const OPENS = {};
  /** The recipe a kind takes with none in use: as the lab opens it, or one of its presets where the ground says which (sand, cobble). */
  function openAs(kind, preset) { if (!preset || !KINDS[kind] || !KINDS[kind].presets.some((q) => q[0] === preset)) return recipeFor(kind); const k = kind + '/' + preset; return OPENS[k] || (OPENS[k] = normalize(kind, defaults(kind, preset))); }
  function site(c, cap, open, preset) {
    const under = c.water && c.depth > 0, beside = !under && Number.isFinite(c.shore) && c.shore < 4; if (!under && !beside) return null;
    const kind = classify({ water: under ? c.water : c.seaShore ? 1 : c.beside || 2, width: c.width, tidal: c.tidal, area: c.area, depth: c.meanDepth != null ? c.meanDepth : under && c.water === 2 ? c.depth : undefined, wet: c.wet, slope: c.slope, rock: c.cliff }), P = kind && (USED[kind] || (open ? openAs(kind, preset) : null)); if (!P) return null;
    const zone = under ? 'bed' : 'bank', R = rule(kind, zone, P); if (!under && c.shore > R.height) return null; if (under && c.depth > 6) return null;
    let den = R.den * (under ? 1 - smooth((c.depth - 1) / 5) : R.bias === 'ridge' ? 0.4 + 0.6 * smooth(c.shore / R.height) : R.bias === 'even' ? 1 : 1.6 * (1 - 0.75 * smooth(c.shore / R.height))); den = Math.min(den, cap || 0.3);
    const pick = (r) => { const dia = R.sizeOf(r()), sh = R.shapeOf(r()); return { kind: rockKind(sh, dia), dia }; };
    return { name: 'lab-' + kind + '-' + zone, lab: kind, zone, den, kinds: [[rockKind(R.shape === 'Mixed' ? 'Rounded' : R.shape, P[zone + 'Size']), 1]], size: [R.sizeOf(0), R.sizeOf(1)], pick, wet: under ? 1 : 1 - smooth(c.shore / 1.2), algae: R.algae, moss: R.moss, tone: R.tone };
  }

  /* ------------------------------------------------------------------------------------------------ the scene */
  /** Stones for the standing water and the coast of a square, on its raster of water levels.
   *  o: { n (nodes a side), width, depth (the square, m), level (Float32Array n × n: the water's level over each node, NaN none),
   *       mask (optional Uint8Array: 1 where water is meant), ground(x, z) → the ground's height, salt (the lowest water is the sea),
   *       seaLevel (m; with salt), facts(component, x, z) → extra facts for classify (optional), kindAt(x, z) → a kind given outright
   *       (optional: a square landed from a planet asks the planet), seed, cap (the most stones) }
   *  Returns { stones: [{ x, z, size, shape, zone, kind, sink, tone }], asked, drawn, kinds: { kind: count } }. Only kinds with a
   *  recipe in use give stones. */
  function rasterStones(o) {
    const n = o.n, n2 = n * n, cw = o.width / (n - 1), cd = o.depth / (n - 1), cell = Math.sqrt(cw * cd), X = (i) => (i / (n - 1) - 0.5) * o.width, Z = (j) => (j / (n - 1) - 0.5) * o.depth;
    const g = new Float32Array(n2), wet = new Uint8Array(n2), comp = new Int32Array(n2).fill(-1), comps = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; g[k] = o.ground(X(i), Z(j)); const lv = o.level[k]; if (lv === lv && (!o.mask || o.mask[k]) && lv - g[k] > 0.02) wet[k] = 1; }
    for (let k0 = 0; k0 < n2; k0++) { if (!wet[k0] || comp[k0] >= 0) continue; const id = comps.length, C = { id, cells: 0, depth: 0, level: o.level[k0], sea: false, edge: false }, st = [k0]; comp[k0] = id; comps.push(C);
      while (st.length) { const k = st.pop(), i = k % n, j = (k / n) | 0; C.cells++; C.depth += o.level[k] - g[k]; if (!i || !j || i === n - 1 || j === n - 1) C.edge = true;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= n || y >= n) continue; const m = y * n + x; if (wet[m] && comp[m] < 0) { comp[m] = id; st.push(m); } } }
      C.area = C.cells * cw * cd; C.meanDepth = C.depth / C.cells; C.sea = !!o.salt && Math.abs(C.level - (o.seaLevel || 0)) < 0.5; }
    // Distance to the water's edge: for dry nodes, from the water (and which water); for wet ones, from the shore.
    const dOut = new Float32Array(n2).fill(1e9), dIn = new Float32Array(n2).fill(1e9), near = new Int32Array(n2).fill(-1);
    for (let k = 0; k < n2; k++) { if (wet[k]) { dOut[k] = 0; near[k] = comp[k]; } else dIn[k] = 0; }
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < n2; q++) { const k = pass ? n2 - 1 - q : q, i = k % n, j = (k / n) | 0, s = pass ? 1 : -1;
      for (const [di, dj, c] of [[s, 0, 1], [0, s, 1], [s, s, 1.414], [-s, s, 1.414]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a;
        if (dOut[m] + c * cell < dOut[k]) { dOut[k] = dOut[m] + c * cell; near[k] = near[m]; } if (dIn[m] + c * cell < dIn[k]) dIn[k] = dIn[m] + c * cell; } }
    const slopeAt = (i, j) => { const a = g[j * n + Math.min(n - 1, i + 1)] - g[j * n + Math.max(0, i - 1)], b = g[Math.min(n - 1, j + 1) * n + i] - g[Math.max(0, j - 1) * n + i]; return Math.atan(Math.hypot(a / (2 * cw), b / (2 * cd))) * 57.2958; };
    // The shore's slope where the water meets it, for each wet node (the nearest dry ground's), so a bay is one kind along its length.
    const want = [], kinds = {}; let asked = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, id = near[k]; if (id < 0) continue; const C = comps[id], under = !!wet[k]; if (!under && dOut[k] > 60) continue;
      const x = X(i), z = Z(j), given = o.kindAt ? o.kindAt(x, z, C) : null, extra = o.facts ? o.facts(C, x, z) : null;
      const kind = given || classify({ water: C.sea ? 1 : 2, area: C.edge ? Math.max(C.area, POND_UNDER) : C.area, depth: C.meanDepth, slope: slopeAt(i, j), ...(extra || {}) }), P = kind && USED[kind]; if (!P) continue;
      const zone = under ? 'bed' : 'bank', R = rule(kind, zone, P), up = g[k] - C.level;
      if (under ? dIn[k] > R.reach + cell || o.level[k] - g[k] > 6 : dOut[k] > R.band + cell || up > R.height + 0.3 || up < -0.3) continue;
      const w = under ? 1 : R.bias === 'ridge' ? 0.4 + 0.6 * smooth(dOut[k] / R.band) : R.bias === 'even' ? 1 : 1.6 * (1 - 0.75 * smooth(dOut[k] / R.band)), e = R.den * w * cw * cd; if (e <= 0) continue;
      asked += e; want.push(k, e, KIND_IDS.indexOf(kind), under ? 0 : 1); }
    const thin = Math.min(1, (o.cap || 6000) / Math.max(1, asked)), out = [];
    for (let q = 0; q < want.length; q += 4) { const k = want[q], i = k % n, j = (k / n) | 0, kind = KIND_IDS[want[q + 2]], zone = want[q + 3] ? 'bank' : 'bed', R = rule(kind, zone, USED[kind]), r = rnd(hash(k, o.seed || 1, want[q + 3]));
      let c = want[q + 1] * thin; c = Math.floor(c) + (r() < c % 1 ? 1 : 0);
      while (c-- > 0) { const x = X(i) + (r() - 0.5) * cw, z = Z(j) + (r() - 0.5) * cd, size = R.sizeOf(r()), shape = R.shapeOf(r()); out.push({ x, z, size, shape, zone, kind, sink: zone === 'bed' ? 0.3 : 0.18, tone: R.tone }); kinds[kind] = (kinds[kind] || 0) + 1; } }
    return { stones: out, asked: Math.round(asked), drawn: out.length, kinds, comps };
  }

  /** Stones for a square's channels (channel.js's network), from the recipes in use for rivers, streams and estuaries.
   *  profile(q, n): the channel's height at lateral offset n of station q (channel.js's), or null beyond its section.
   *  kindOf(q, reach): the kind of the channel at a station (default: by its width).
   *  Returns { rocks: [{ x, y, z, scale, yaw, shape, zone, kind }], asked, kinds } or null when no channel kind has a recipe in use. */
  function channelStones(net, profile, o) {
    o = o || {}; if (!USED.river && !USED.stream && !USED.estuary) return null; const kindOf = o.kindOf || ((q) => classify({ water: 3, width: q.W })), want = []; let asked = 0;
    for (const re of net.reaches) { const st = re.st; for (let i = 0; i < st.length; i++) { const q = st[i], ds = i ? q.s - st[i - 1].s : re.ds, kind = kindOf(q, re), P = kind && USED[kind]; if (!P) continue;
      const bed = rule(kind, 'bed', P), bank = rule(kind, 'bank', P), eb = bed.den * (q.tL + q.tR) * ds, ek = bank.den * bank.band * ds * 2; asked += eb + ek; want.push([re, q, ds, kind, eb, ek]); } }
    const thin = Math.min(1, (o.cap || 5000) / Math.max(1, asked)), rocks = [], kinds = {};
    for (const [re, q, ds, kind, eb, ek] of want) { const r = rnd(hash(re.seed | 0, Math.round(q.s * 8), 77)), P = USED[kind];
      for (const zone of ['bed', 'bank']) { const R = rule(kind, zone, P); let c = (zone === 'bed' ? eb : ek) * thin; c = Math.floor(c) + (r() < c % 1 ? 1 : 0);
        while (c-- > 0) { const size = R.sizeOf(r()), shape = R.shapeOf(r()), u = r(), sg = r() < 0.5 ? 1 : -1; let nn;
          if (zone === 'bed') nn = mix(-q.tR, q.tL, u); else { const toe = sg > 0 ? q.tL : q.tR, top = Math.max(toe + 0.2, sg > 0 ? q.hwL : q.hwR); nn = sg * mix(toe, top, Math.pow(u, 1.75) * 0.9 + 0.04); }
          const y = profile(q, nn), al = (r() - 0.5) * ds, yaw = r() * TAU; if (y == null) continue;
          rocks.push({ x: q.x + q.nx * nn + q.tx * al, z: q.z + q.nz * nn + q.tz * al, y: y - size * (zone === 'bed' ? 0.3 : 0.2), scale: size, yaw, shape, zone, kind, tone: R.tone }); kinds[kind] = (kinds[kind] || 0) + 1; } } }
    return { rocks, asked: Math.round(asked), kinds };
  }

  /* ------------------------------------------------------------------------------------------------ the globe's rivers */
  /** The recipe a kind of running water takes on a planet: the one in use for it, or the kind as the lab opens it (a
   *  stream the Woodland brook, a river the Cobble brook, an estuary the Mudflat channel). A planet's rivers are always
   *  laid to a recipe, as the River Rock Lab lays a reach: its own until another is put in use. */
  const OPEN = {};
  function recipeFor(kind) { if (!KINDS[kind]) return null; return USED[kind] || OPEN[kind] || (OPEN[kind] = normalize(kind, null)); }
  /** The stones of a piece of a river, as the River Rock Lab lays a reach on its cross-section: the bed's stones across
   *  the bed, the bank's on both sides, gathered at the bank's toe and thinning up it over the recipe's band (its incision
   *  times its bank's run to rise). A place in the world is not asked of this: only where each stone lies on the section.
   *    kind, P   the kind of water and its recipe (recipeFor)
   *    w, len    the bed's width and the piece's length, m
   *    seed      the same piece gives the same stones
   *    o         { bedCap (most bed stones a square metre, 1.2), bedRun (most a metre of river, 4.5), bankCap (most bank
   *              stones a metre of one bank, 0.8), min (the smallest stone laid, m: 0.12) }
   *  A planet shows a river from the air and from its bank, not a 48 m specimen: the count is held to those caps, and what
   *  is laid is drawn from the larger of the recipe's stones (the small ones are the bed's own gravel, which the ground shows).
   *  Returns { stones: [{ t (0..1 along the piece), n (m from the middle of the bed, to the left or the right), zone, dia, kind
   *  (rockgen's), up (0..1: how far up the bank's band; 0 in the bed) }], bed, bank (the rules), band }. */
  function reach(kind, P, w, len, seed, o) {
    o = o || {}; const bed = rule(kind, 'bed', P), bank = rule(kind, 'bank', P), band = Math.max(0.6, bank.band), r = rnd(hash(seed | 0, Math.round(w * 16), 4099)), min = o.min || 0.12, stones = [];
    const nb = Math.min(P.bedD, o.bedCap == null ? 1.2 : o.bedCap, (o.bedRun == null ? 4.5 : o.bedRun) / Math.max(w, 0.5)) * w * len, nk = 2 * Math.min(P.bankD, o.bankCap == null ? 0.8 : o.bankCap) * len;
    for (const zone of ['bed', 'bank']) { const isBed = zone === 'bed', R = isBed ? bed : bank, size = P[zone + 'Size'], spread = P[zone + 'Spread']; let c = isBed ? nb : nk; c = Math.floor(c) + (r() < c % 1 ? 1 : 0);
      while (c-- > 0) { const t = r(), u = r(), q = r(), sg = r() < 0.5 ? -1 : 1, sh = R.shapeOf(r());
        // Its size: from the upper part of the recipe's sizes (the top 60 % of the bed's, the top 70 % of the bank's), the larger the rarer.
        const dia = Math.max(min, size * Math.exp(((1 - (isBed ? 0.6 : 0.7) * Math.sqrt(q)) - 0.5) * 2.4 * spread));
        const up = isBed ? 0 : Math.pow(u, 1.75) * 0.9 + 0.04, n = isBed ? (u * 2 - 1) * w * 0.485 : sg * (w / 2 + up * band);
        stones.push({ t, n, zone, dia, kind: rockKind(sh, dia), up }); } }
    return { stones, bed, bank, band };
  }

  return { RISE, recipeFor, reach, VERSION, SCHEMA, RIVER_SCHEMA, KINDS, KIND_IDS, FAMILIES, FIELDS, SHAPES, TYPES, FINISHES, PALETTE, BASE, FLOATS, MAT_GROUND, MAT_WATER, STREAM_UNDER, POND_UNDER, ROCKY_OVER, MIN_STONE,
    defaults, normalize, recipe, parse, shape, stones, build, glb, rockKind, classify, use, inUse, used, setUsed, rule, site, rasterStones, channelStones };
});
