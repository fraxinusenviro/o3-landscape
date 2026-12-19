/* OZONE — the streamed forest layer (experimental, off unless asked for): one forest, three ways of drawing it.
 *
 * From far off a forest is the ground's colour; nearer it is single trees drawn as one picture each; close to it is
 * tree models. All three must agree about where the forest is, and a tree must stand in the same place whatever the
 * eye does. So nothing here depends on what is being drawn:
 *
 *   FOREST TILES  describe patches of ground, not trees. A texel is four linear bytes (never sRGB, never filtered
 *                 across species):  R  density: the chance a candidate is kept (0..255 → 0..1)
 *                               G, B  one 16-bit word (G low, B high): two archetypes (kinds of tree), five bits
 *                                     each (bits 0–4 the first, 5–9 the second), and in bits 10–15 the chance of the
 *                                     second rather than the first (0..63 → 0..1)
 *                                   A  size factor s (0..255 → 0..1): a tree's height is
 *                                        its archetype's nominal height × (SIZE_MIN + SIZE_SPAN × s) × (1 ± HEIGHT_JITTER)
 *                 with a separate validity byte for each texel: 0 = no data (NOT treeless land: no trees are made
 *                 there and the ground's own canopy colour stays), 1 = data. The source's fuller species weights
 *                 stay with the source (sample().weights); the packed pair is what is drawn.
 *   SEED CELLS    about 192 m across, fixed on the ground, each LANES × LANES candidate "lanes" about 3 m apart. A
 *                 lane has a whole-number address (face, gx, gy) that no tile level, eye position or loading order
 *                 enters. Its address and the project's seed are hashed, separately, for: where in its lane it
 *                 stands (two), whether it is kept, which archetype, its height, its turn, its model variant.
 *                 Kept: its keep draw is below the density there (corrected for the ground area a lane covers, so
 *                 a projection's stretch does not thin or crowd the forest) and its foot passes the ground's test.
 *                 A lane's tree stands inside its lane, so each tree has one owner and borders have no doubles.
 *   TIERS         are chosen from how tall a tree stands on the screen, in pixels of the picture being drawn:
 *                 px = height / (2 · distance · tan(fovY / 2)) × viewport height. Above TIERS.full: the full model;
 *                 above TIERS.light: the light model; above TIERS.impostor: one picture on one quad; below: the
 *                 ground's canopy colour alone. A tier is a way of drawing; it never decides whether a tree exists.
 *
 * The placements are MODELLED from the inputs. They are not surveyed trees.
 * Pure: no DOM, no WebGL (tested in test/forestlayer.test.js; run in a worker by forestworker.js). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneForest = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const VERSION = 2; // of the texel format and of the placement rules: a change to either is a new version (2: 32 archetypes, the pair and its mix in 16 bits)
  const LANES = 64, CELL_M = 192, TEXELS = 16, BLOCKS = 4, REC = 8; // lanes and data texels a cell side; blocks a cell side for drawing; floats an instance
  const SIZE_MIN = 0.35, SIZE_SPAN = 0.9, HEIGHT_JITTER = 0.14;
  const TIERS = { full: 500, light: 200, impostor: 3, hysteresis: 0.08 }; // the reference demo's thresholds, in pixels
  const CH = { jx: 1, jy: 2, keep: 3, kind: 4, height: 5, turn: 6, variant: 7, tint: 8 };

  /* The kinds of tree a texel can name (sixteen at most: four bits). [key, species, stage, form, model's size ×,
   * nominal height (m), 0 conifer / 1 broadleaf]. The species are veg/trees.js's; the drawing side grows one model
   * for each from this list, so another generator can feed the same registry by adding rows. */
  const ARCHETYPES = [
    ['rspruce', 'rspruce', 'mature', '', 1, 19.5, 0], ['bspruce', 'bspruce', 'mature', '', 1, 13, 0], ['bfir', 'bfir', 'mature', '', 1, 15, 0], ['wpine', 'wpine', 'mature', '', 1, 26, 0],
    ['hemlock', 'hemlock', 'mature', '', 1, 21, 0], ['tamarack', 'tamarack', 'mature', '', 1, 16, 0], ['smaple', 'smaple', 'mature', '', 1, 22, 1], ['rmaple', 'rmaple', 'mature', '', 1, 19, 1],
    ['ybirch', 'ybirch', 'mature', '', 1, 20, 1], ['wbirch', 'wbirch', 'mature', '', 1, 16, 1], ['bogspruce', 'bspruce', 'juvenile', 'stunted', 1, 3, 0], ['scrubpine', 'jpine', 'mature', 'stunted', 1, 6, 0],
    ['tallmaple', 'smaple', 'mature', '', 1.5, 33, 1], ['openmaple', 'rmaple', 'mature', 'open', 0.7, 13, 1], ['mangrove', 'mangrove', 'mature', '', 1, 7, 1], ['youngfir', 'bfir', 'juvenile', '', 1, 5, 0], ['bogtamarack', 'tamarack', 'juvenile', 'stunted', 1, 4, 0],
  ];
  const ARCH = {}; ARCHETYPES.forEach((a, i) => { ARCH[a[0]] = i; });
  /* The kind field is five bits and the rows above are the Acadian archetypes: a species REGISTERED with the generator
   * (veg/trees.js registerSpecies, veg/species-world.js) is not a forest-layer archetype. Where a stand names one, it is
   * drawn as the hand-tuned species it most resembles (its `lookalike`) if the generator is loaded here, and left out if not
   * (this file also runs in a worker that has no generator). */
  const look = (k) => { try { return typeof VegTrees !== 'undefined' && VegTrees.lookalike ? VegTrees.lookalike(k) : k; } catch (e) { return k; } };
  /* Each archetype is drawn as VARIANTS models (the same species and stage, another seed and growth form, as the Studio's
   * forest has them); a tree's variant is its own draw, and a cell files its trees by archetype and variant. */
  const VARIANTS = 3;

  /* ------------------------------------------------------------------------------------------------ the texel */
  const byte = (v) => clamp(Math.round(v * 255), 0, 255);
  /** Four bytes for a patch of ground. */
  function encodeTexel(density, a, b, mix, size, out, o) { out = out || new Uint8Array(4); o = o || 0; const W = (a & 31) | ((b & 31) << 5) | (clamp(Math.round(mix * 63), 0, 63) << 10); out[o] = byte(density); out[o + 1] = W & 255; out[o + 2] = W >> 8; out[o + 3] = byte(size); return out; }
  /** The texel's pair: archetypes a and b (5 bits each) and the chance of b (6 bits), in bytes 1 and 2. */
  const texPair = (d, o) => { const W = d[o + 1] | (d[o + 2] << 8); return [W & 31, (W >> 5) & 31, (W >> 10) / 63]; };
  function decodeTexel(d, o) { o = o || 0; const P = texPair(d, o); return { density: d[o] / 255, a: P[0], b: P[1], mix: P[2], size: d[o + 3] / 255 }; }
  /** A tree's height (m) from its archetype, its texel's size byte and its own height draw (0..1). */
  const heightOf = (arch, sizeByte, draw) => ARCHETYPES[arch][5] * (SIZE_MIN + SIZE_SPAN * sizeByte / 255) * (1 + HEIGHT_JITTER * (2 * draw - 1));
  /** The two heaviest of a source's species weights as a texel's pair: [a, b, chance of b]. */
  function packPair(weights) {
    let a = -1, b = -1, wa = 0, wb = 0; for (const k in weights) { const w = weights[k], i = Number(k); if (!(w > 0)) continue; if (w > wa) { b = a; wb = wa; a = i; wa = w; } else if (w > wb) { b = i; wb = w; } }
    if (a < 0) return [0, 0, 0]; if (b < 0) return [a, a, 0]; return [a, b, wb / (wa + wb)];
  }

  /* ------------------------------------------------------------------------------------------------- hashing */
  /** A whole number from a lane's address, the project's seed and which decision it is for: the same everywhere. */
  function hash(seed, f, gx, gy, ch) {
    let h = Math.imul((seed | 0) ^ 0x9E3779B9, 0x85EBCA6B); h ^= h >>> 15; h = Math.imul(h ^ Math.imul(f + 1, 0x27D4EB2F), 0xC2B2AE35); h ^= h >>> 13;
    h = Math.imul(h ^ gx, 0x165667B1); h ^= h >>> 16; h = Math.imul(h ^ gy, 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h ^ Math.imul(ch, 0x632BE5AB), 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; return h >>> 0;
  }
  const draw = (seed, f, gx, gy, ch) => hash(seed, f, gx, gy, ch) / 4294967296;
  /** A lane's one number (below 2^53): face, then row, then column. */
  const laneId = (f, gx, gy) => (f * 16777216 + gy) * 16777216 + gx;

  /* --------------------------------------------------------------------------------------------- the ground's shape
   * A "geometry" says where the fixed cells lie: { seed, faces, n (cells a face side), edge (a cell's side, m),
   * point(f, cu, cv, out) → out.p (the place at the datum, metres, numbers of full precision), out.up;
   * area(f, ix, iy) → the ground a lane covers there over the most a lane covers anywhere (0..1] }. */

  /** The cells of a cube-sphere planet (planet.js): `PL` its module, `world` the planet. */
  function sphereGeometry(PL, world, cellM) {
    const R = world.R, L = clamp(Math.round(Math.log2(PI * R / 2 / (cellM || CELL_M))), 0, 22), n = 1 << L, d = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
    const stretch = (f, u, v) => { const h = 1e-4; PL.faceDir(f, u - h, v, a); PL.faceDir(f, u + h, v, b); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]; PL.faceDir(f, u, v - h, a); PL.faceDir(f, u, v + h, b); const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
      return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); };
    let most = 0; for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) most = Math.max(most, stretch(0, -1 + i / 8, -1 + j / 8));
    return { kind: 'sphere', seed: world.p.seed | 0, faces: 6, L, n, R, edge: PL.tileEdge(R, L),
      point(f, cu, cv, out) { PL.faceDir(f, -1 + 2 * cu / n, -1 + 2 * cv / n, d); out.up[0] = d[0]; out.up[1] = d[1]; out.up[2] = d[2]; out.p[0] = d[0] * R; out.p[1] = d[1] * R; out.p[2] = d[2] * R; return out; },
      area(f, ix, iy) { return Math.min(1, stretch(f, -1 + 2 * (ix + 0.5) / n, -1 + 2 * (iy + 0.5) / n) / most); } };
  }
  /** The cells of flat ground (a local terrain): x east, z south, y up; `n` cells a side, the first at (x0, z0). */
  function flatGeometry(seed, n, x0, z0, cellM) {
    const edge = cellM || CELL_M; return { kind: 'flat', seed: seed | 0, faces: 1, L: 0, n, edge, x0: x0 || 0, z0: z0 || 0,
      point(f, cu, cv, out) { out.up[0] = 0; out.up[1] = 1; out.up[2] = 0; out.p[0] = (x0 || 0) + cu * edge; out.p[1] = 0; out.p[2] = (z0 || 0) + cv * edge; return out; }, area() { return 1; } };
  }

  /* ------------------------------------------------------------------------------------------- the forest's data
   * A "source" is what is known of the ground: sample(f, cu, cv, pt, res) → { valid, density (0..1), weights
   * { archetype: weight }, size (0..1), rgb (the canopy's colour, 0..255) } for the patch of `res` metres at pt, and
   * ground(f, cu, cv, pt) → { e (height, m), ok (a tree can stand there) } — the one fixed test of slope and water
   * the placements use, whatever detail the terrain is being drawn at. */

  /** The forest tiles of a source over a geometry: placement tiles (one a cell, read exactly) and coarser tiles (for
   *  canopy cover from far off) made by sampling the source at their own scale, never by listing what lies under them. */
  function makeProvider(geom, source, opt) {
    opt = opt || {}; const T = opt.texels || TEXELS, cap = opt.cache || 512, cache = new Map(), pt = { p: [0, 0, 0], up: [0, 0, 0] };
    function tile(f, ix, iy) {
      const key = f + '/' + ix + '/' + iy; let t = cache.get(key); if (t) { cache.delete(key); cache.set(key, t); return t; }
      const data = new Uint8Array(T * T * 4), valid = new Uint8Array(T * T), res = geom.edge / T;
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const cu = ix + (i + 0.5) / T, cv = iy + (j + 0.5) / T, s = source.sample(f, cu, cv, geom.point(f, cu, cv, pt), res), q = j * T + i; if (!s || !s.valid) continue;
        valid[q] = 1; const pr = packPair(s.weights || {}); encodeTexel(pr[0] === pr[1] && !(s.density > 0) ? 0 : s.density, pr[0], pr[1], pr[2], s.size == null ? 0.5 : s.size, data, q * 4); }
      t = { version: VERSION, f, ix, iy, T, data, valid }; cache.set(key, t); if (cache.size > cap) cache.delete(cache.keys().next().value); return t;
    }
    /** A coarser tile: `span` cells a side from (ix, iy), T × T texels of { cover 0..255, r, g, b, valid 0..255 (the
     *  share of the texel that has data) }. Each texel is the mean of a few samples taken at its own scale. */
    function coarse(f, ix, iy, span, texels) {
      const N = texels || T, out = { f, ix, iy, span, T: N, cover: new Uint8Array(N * N), rgb: new Uint8Array(N * N * 3), valid: new Uint8Array(N * N) }, res = geom.edge * span / N, K = 2;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let c = 0, r = 0, g = 0, b = 0, v = 0;
        for (let b2 = 0; b2 < K; b2++) for (let a2 = 0; a2 < K; a2++) { const cu = ix + (i + (a2 + 0.5) / K) / N * span, cv = iy + (j + (b2 + 0.5) / K) / N * span, s = source.sample(f, cu, cv, geom.point(f, cu, cv, pt), res / K); if (!s || !s.valid) continue; v++; c += s.density; const col = s.rgb || [60, 90, 50]; r += col[0]; g += col[1]; b += col[2]; }
        const q = j * N + i; out.valid[q] = Math.round(255 * v / (K * K)); if (v) { out.cover[q] = byte(c / v); out.rgb[q * 3] = Math.round(r / v); out.rgb[q * 3 + 1] = Math.round(g / v); out.rgb[q * 3 + 2] = Math.round(b / v); } }
      return out;
    }
    return { version: VERSION, texels: T, tile, coarse, clear: () => cache.clear(), get size() { return cache.size; } };
  }
  /** Four tiles into the one above them, where a pyramid is kept as files: cover and colour are means weighted by
   *  what has data, and validity is carried as a share, so a clearing or a shore half a texel wide is still there. */
  function aggregate(kids) { // kids: [nw, ne, sw, se], each as coarse() gives
    const N = kids[0].T, out = { T: N, span: kids[0].span * 2, cover: new Uint8Array(N * N), rgb: new Uint8Array(N * N * 3), valid: new Uint8Array(N * N) };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = kids[(j * 2 >= N ? 2 : 0) + (i * 2 >= N ? 1 : 0)], x0 = (i * 2) % N, y0 = (j * 2) % N; let w = 0, c = 0, r = 0, g = 0, b = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const q = (y0 + dy) * N + x0 + dx, v = k.valid[q]; w += v; c += k.cover[q] * v; r += k.rgb[q * 3] * v; g += k.rgb[q * 3 + 1] * v; b += k.rgb[q * 3 + 2] * v; }
      const q = j * N + i; out.valid[q] = Math.round(w / 4); if (w) { out.cover[q] = Math.round(c / w); out.rgb[q * 3] = Math.round(r / w); out.rgb[q * 3 + 1] = Math.round(g / w); out.rgb[q * 3 + 2] = Math.round(b / w); } }
    return out;
  }

  /* ------------------------------------------------------------------------------------------- one cell's trees */
  /** The trees of the cell (f, ix, iy): the same whenever and in whatever order it is asked for.
   *  → { key, center [x, y, z] (full precision), up, east, north, radius, data (Float32Array, REC floats a tree:
   *      x, y, z from the centre (m), height (m), turn (radians), brightness (0.86..1.14; + 2 × the source's `hue` there, a colour not of the Earth), its archetype + a variant draw below a half, id draw (0..1)),
   *      groups [{ arch, start, count, blocks (Uint32Array of BLOCKS² + 1 offsets from start) }], candidates,
   *      considered (lanes with data), survivors, tile (the forest tile it read) }.
   *  Trees are filed by archetype, then by block (BLOCKS × BLOCKS a cell), so a kind, or a block of it, is one run. */
  function buildCell(geom, provider, source, f, ix, iy, opt) {
    opt = opt || {}; const N = opt.lanes || LANES, T = provider.texels, tile = provider.tile(f, ix, iy), seed = geom.seed, area = geom.area(f, ix, iy), pt = { p: [0, 0, 0], up: [0, 0, 0] };
    const c = geom.point(f, ix + 0.5, iy + 0.5, pt), center = [c.p[0], c.p[1], c.p[2]], up = [c.up[0], c.up[1], c.up[2]], lists = new Map(); let considered = 0, survivors = 0, eMin = 1e9, eMax = -1e9;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const gx = ix * N + i, gy = iy * N + j, cu = ix + (i + 0.08 + 0.84 * draw(seed, f, gx, gy, CH.jx)) / N, cv = iy + (j + 0.08 + 0.84 * draw(seed, f, gx, gy, CH.jy)) / N;
      const q = clamp(Math.floor((cv - iy) * T), 0, T - 1) * T + clamp(Math.floor((cu - ix) * T), 0, T - 1); if (!tile.valid[q]) continue; considered++;
      const R0 = tile.data[q * 4]; if (!R0 || draw(seed, f, gx, gy, CH.keep) * 255 >= R0 * area) continue; // kept or not: the lane's own draw against the density there
      const g = geom.point(f, cu, cv, pt), gr = source.ground(f, cu, cv, g); if (!gr || !gr.ok) continue;
      const TP = texPair(tile.data, q * 4), arch = draw(seed, f, gx, gy, CH.kind) < TP[2] ? TP[1] : TP[0], h = heightOf(arch, tile.data[q * 4 + 3], draw(seed, f, gx, gy, CH.height)), e = gr.e - 0.12;
      const blk = clamp(Math.floor(j * BLOCKS / N), 0, BLOCKS - 1) * BLOCKS + clamp(Math.floor(i * BLOCKS / N), 0, BLOCKS - 1); const vd = draw(seed, f, gx, gy, CH.variant), gk = arch * VARIANTS + Math.min(VARIANTS - 1, Math.floor(vd * VARIANTS)); let L = lists.get(gk); if (!L) { L = []; for (let b = 0; b < BLOCKS * BLOCKS; b++) L.push([]); lists.set(gk, L); }
      L[blk].push(g.p[0] + g.up[0] * e - center[0], g.p[1] + g.up[1] * e - center[1], g.p[2] + g.up[2] * e - center[2], h, draw(seed, f, gx, gy, CH.turn) * 2 * PI, 0.86 + 0.28 * draw(seed, f, gx, gy, CH.tint) + 2 * (gr.hue || 0), arch + 0.49 * vd, (hash(seed, f, gx, gy, 0) & 0xFFFFFF) / 16777216);
      survivors++; if (gr.e < eMin) eMin = gr.e; if (gr.e + h > eMax) eMax = gr.e + h;
    }
    const data = new Float32Array(survivors * REC), groups = []; let o = 0;
    for (const gk of [...lists.keys()].sort((a, b) => a - b)) { const L = lists.get(gk), arch = (gk / VARIANTS) | 0, blocks = new Uint32Array(BLOCKS * BLOCKS + 1), start = o / REC; for (let b = 0; b < BLOCKS * BLOCKS; b++) { blocks[b] = o / REC - start; data.set(L[b], o); o += L[b].length; } blocks[BLOCKS * BLOCKS] = o / REC - start; groups.push({ arch, v: gk % VARIANTS, start, count: o / REC - start, blocks }); }
    if (!survivors) { eMin = 0; eMax = 0; }
    // The frame the trees are drawn in: east and north on the ground at the cell's middle.
    const ax = Math.abs(up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let east = [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]]; const el = Math.hypot(east[0], east[1], east[2]); east = east.map((v) => v / el);
    const north = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
    return { key: f + '/' + ix + '/' + iy, f, ix, iy, center, up, east, north, radius: geom.edge * 0.75 + (eMax - eMin) + 4, base: eMin, top: eMax, data, groups, candidates: N * N, considered, survivors, tile };
  }

  /* ------------------------------------------------------------------------------------------ which cells to draw */
  /** The cells of a sphere within `range` metres of the eye and not beyond its horizon, nearest first:
   *  [[f, ix, iy, distance], …]. The distance is to the cell's bound, and nothing when the eye is inside it — it is
   *  not the measure the terrain splits its tiles by. `cull(centre − eye, radius)`: true to leave a cell out (the
   *  view's frustum); `lift`: how far above the datum a cell's trees can reach (ground and crowns). */
  function selectSphere(PL, geom, cam, range, opt) {
    opt = opt || {}; const R = geom.R, lift = opt.lift || 60, d = Math.hypot(cam[0], cam[1], cam[2]), cx = cam[0] / d, cy = cam[1] / d, cz = cam[2] / d, out = [], c = [0, 0, 0], max = opt.max || 4096;
    const horizon = Math.acos(clamp(R / Math.max(d, R + 0.5), -1, 1)) + Math.acos(R / (R + lift)), reach = Math.asin(clamp(range / Math.max(R, 1), 0, 1)) * 1.02 + range / R * 0.05;
    for (let f = 0; f < 6; f++) (function rec(f, L, ix, iy) {
      const size = 2 / (1 << L); PL.faceDir(f, -1 + (ix + 0.5) * size, -1 + (iy + 0.5) * size, c); const ang = Math.acos(clamp(c[0] * cx + c[1] * cy + c[2] * cz, -1, 1)), rad = size * 0.64, near = Math.max(0, ang - rad);
      if (near > horizon || near > reach + 1e-9 && near * R > range) return;
      if (L < geom.L) { for (let q = 0; q < 4; q++) rec(f, L + 1, ix * 2 + (q & 1), iy * 2 + (q >> 1)); return; }
      // The eye's distance to a ball round the cell: nothing inside it.
      const br = PL.tileEdge(R, L) * 0.75 + lift, x = c[0] * R - cam[0], y = c[1] * R - cam[1], z = c[2] * R - cam[2], dist = Math.max(0, Math.hypot(x, y, z) - br); if (dist > range) return;
      if (opt.cull && dist > 0 && opt.cull([x, y, z], br)) return; out.push([f, ix, iy, dist]);
    })(f, 0, 0, 0);
    out.sort((a, b) => a[3] - b[3]); if (out.length > max) { out.overflow = out.length - max; out.length = max; } return out;
  }
  /** The same for flat ground: `eye` [x, y, z]. */
  function selectFlat(geom, eye, range, opt) {
    opt = opt || {}; const out = [], e = geom.edge, lift = opt.lift || 60;
    for (let iy = 0; iy < geom.n; iy++) for (let ix = 0; ix < geom.n; ix++) { const x = geom.x0 + (ix + 0.5) * e - eye[0], z = geom.z0 + (iy + 0.5) * e - eye[2], y = lift / 2 - eye[1], br = e * 0.75 + lift, dist = Math.max(0, Math.hypot(x, y, z) - br); if (dist > range || opt.cull && dist > 0 && opt.cull([x, y, z], br)) continue; out.push([0, ix, iy, dist]); }
    return out.sort((a, b) => a[3] - b[3]);
  }

  /* ------------------------------------------------------------------------------------------------- the tiers */
  /** How tall, in pixels, something `height` metres tall stands at `dist` metres: `fovY` the lens's vertical angle
   *  (radians), `viewH` the height in pixels of the picture being drawn (the canvas's own pixels, not CSS ones). */
  const projectedPx = (height, dist, fovY, viewH) => height / (2 * Math.max(dist, 0.01) * Math.tan(fovY / 2)) * viewH;
  /** 0 full model, 1 light model, 2 one picture, 3 the ground's colour only. `prev`: the tier it had, which it
   *  keeps until it is past a threshold by the preset's hysteresis (no flicker on a boundary). */
  function tierOf(px, preset, prev) {
    const P = preset || TIERS, cut = [P.full, P.light, P.impostor], hy = P.hysteresis == null ? TIERS.hysteresis : P.hysteresis; let t = px >= cut[0] ? 0 : px >= cut[1] ? 1 : px >= cut[2] ? 2 : 3;
    if (prev == null || prev === t) return t; return t < prev ? (px >= cut[prev - 1] * (1 + hy) ? t : prev) : (px < cut[prev] * (1 - hy) ? t : prev);
  }

  /* ------------------------------------------------------------------------------------------- sources of forest */
  /** A generated planet's forest (planet.js): density and kinds from its biomes — so the trees stand where the
   *  ground is forest-coloured, painted biomes included — and stands a few hundred metres across within each biome. */
  const BIOME_MIX = {
    taiga: { rspruce: 3, bspruce: 2, bfir: 2, tamarack: 0.8, wbirch: 1, youngfir: 0.8 }, temperate: { smaple: 3, rmaple: 2, ybirch: 2, hemlock: 1.1, wpine: 0.9 }, jungle: { tallmaple: 3, rmaple: 2, ybirch: 2 },
    savanna: { openmaple: 1 }, grassland: { openmaple: 1, wbirch: 1 }, tundra: { bogspruce: 1 }, heath: { bogspruce: 1, youngfir: 0.5 }, steppe: { scrubpine: 1 }, mangrove: { mangrove: 1 },
    alpine: { bogspruce: 1, youngfir: 1 }, chaparral: { scrubpine: 1 }, cloudforest: { tallmaple: 3, ybirch: 2, hemlock: 1.2 }, badlands: { scrubpine: 1 }, volcanic: { bogspruce: 1 },
    crimson: { rmaple: 3, smaple: 2, ybirch: 2 }, violet: { openmaple: 1 }, orchard: { openmaple: 1 }, desertscrub: { scrubpine: 1 }, azure: { rspruce: 3, bfir: 2, tamarack: 1, hemlock: 1 }, gold: { scrubpine: 1 },
  };
  function planetSource(PL, world, opt) {
    opt = opt || {}; const wq = [0, 0, 0, 0], R = world.R, patch = opt.standM || 600, noises = ARCHETYPES.map((a, i) => PL.makeNoise3((world.p.seed | 0) * 31 + 977 + i * 131)), nSize = PL.makeNoise3((world.p.seed | 0) * 17 + 5), k = R / patch, a = [0, 0, 0], b = [0, 0, 0];
    const share0 = {}; for (const id in BIOME_MIX) { let c = 0, t = 0; for (const key in BIOME_MIX[id]) { t += BIOME_MIX[id][key]; if (ARCHETYPES[ARCH[key]][6] === 0) c += BIOME_MIX[id][key]; } share0[id] = c / t; }
    return { version: VERSION, name: 'generated planet (biomes of planet.js)',
      /** What the stands at a place do to the colour of its biome's canopy, seen from too far to see trees: darker and
       *  bluer where conifers make up more of the stand than they do of the biome, lighter and yellower where broadleaves
       *  do, and a little darker where the trees are tall. Three factors (red, green, blue), or null where no forest grows. */
      canopy(u, id, out) { const mix = BIOME_MIX[id]; if (!mix) return null; let con = 0, tot = 0;
        for (const key in mix) { const i = ARCH[key], w = mix[key] * Math.max(0.02, 0.5 + 1.6 * noises[i](u[0] * k, u[1] * k, u[2] * k)); tot += w; if (ARCHETYPES[i][6] === 0) con += w; }
        const d = con / tot - share0[id], sz = 1.07 - 0.14 * clamp(0.55 + 0.7 * nSize(u[0] * k * 1.7, u[1] * k * 1.7, u[2] * k * 1.7), 0, 1); out = out || [0, 0, 0]; out[0] = (1 - 0.42 * d) * sz; out[1] = (1 - 0.26 * d) * sz; out[2] = (1 - 0.14 * d) * sz; return out; },
      sample(f, cu, cv, pt, res) { const u = pt.up, e = world.elev(u[0], u[1], u[2], Math.max(1, res || 1)); if (e <= 0.5 && !(e > -1.4 && world.biome(u[0], u[1], u[2], e, 0, res) === 'mangrove')) return { valid: true, density: 0, weights: {}, size: 0, rgb: PL.BIOMES.ocean.rgb }; // mangroves stand in the shallow sea
        const id = world.biome(u[0], u[1], u[2], e, 0, res), B = PL.BIOMES[id], mix = BIOME_MIX[id], weights = {}; if (!mix) return { valid: true, density: 0, weights, size: 0, rgb: B.rgb };
        for (const key in mix) { const i = ARCH[key]; weights[i] = mix[key] * Math.max(0.02, 0.5 + 1.6 * noises[i](u[0] * k, u[1] * k, u[2] * k)); } // stands: each kind has its own patches
        return { valid: true, density: world.cover ? world.cover(u[0], u[1], u[2], id).p : B.trees * 0.92, weights, size: clamp(0.55 + 0.7 * nSize(u[0] * k * 1.7, u[1] * k * 1.7, u[2] * k * 1.7), 0, 1), rgb: B.rgb }; },
      ground(f, cu, cv, pt) { const u = pt.up, e = world.elev(u[0], u[1], u[2], 1), mg = e < 2.4 && e > -1.4 && world.biome(u[0], u[1], u[2], e, 0) === 'mangrove';
        if (!mg && (e < 0.5 || (world.hydro && world.water(u[0], u[1], u[2], 1, wq) > 0) || (world.onRoad && world.onRoad(u[0], u[1], u[2], 2.5)))) return { e, ok: false }; // the sea, a lake or a river, and the wet edge of them (but mangroves stand in it)
        // Too steep to stand on: the ground 2.5 m off, east and north, at the one fixed detail.
        const s = 2.5 / R, ax = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], ex = ax[1] * u[2] - ax[2] * u[1], ey = ax[2] * u[0] - ax[0] * u[2], ez = ax[0] * u[1] - ax[1] * u[0], el = Math.hypot(ex, ey, ez) || 1;
        a[0] = u[0] + ex / el * s; a[1] = u[1] + ey / el * s; a[2] = u[2] + ez / el * s; const nx = u[1] * ez - u[2] * ey, ny = u[2] * ex - u[0] * ez, nz = u[0] * ey - u[1] * ex; b[0] = u[0] + nx / el * s; b[1] = u[1] + ny / el * s; b[2] = u[2] + nz / el * s;
        const al = Math.hypot(a[0], a[1], a[2]), bl = Math.hypot(b[0], b[1], b[2]), d1 = world.elev(a[0] / al, a[1] / al, a[2] / al, 1) - e, d2 = world.elev(b[0] / bl, b[1] / bl, b[2] / bl, 1) - e, ok = d1 * d1 + d2 * d2 < 2.5 * 2.5; return { e, ok, hue: ok ? PL.BIOMES[world.biome(u[0], u[1], u[2], e, 0)].hue || 0 : 0 }; } }; // 45°; and which strange colour, if any, its leaves take
  }

  /** An offline fixture: a MODELLED piece of Nova Scotia's Acadian forest, 2.3 km a side (12 × 12 cells), with what a
   *  real area's inputs would give — stands with species in tenths (as the provincial forest inventory's SP1–SP4),
   *  a canopy height for each stand (as a CHM would guide it), a lake, an open bog, a treed swamp along a brook, a
   *  cut block, and a strip with no data. It is made of formulas, not of surveyed ground: it stands in for the
   *  real adapters (forest inventory, HRDEM, CHM, wetlands, depth to water) in tests and where there is no network. */
  function acadianFixture(seed) {
    const n = 12, geom = flatGeometry(seed == null ? 20240 : seed, n, 0, 0), W = n * CELL_M, hsh = (x, z, k) => hash(geom.seed, 9, x | 0, z | 0, k) / 4294967296;
    const vn = (x, z, k) => { const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz); return (hsh(xi, zi, k) * (1 - sx) + hsh(xi + 1, zi, k) * sx) * (1 - sz) + (hsh(xi, zi + 1, k) * (1 - sx) + hsh(xi + 1, zi + 1, k) * sx) * sz; };
    const height = (x, z) => 40 + 26 * vn(x / 700, z / 700, 1) + 7 * vn(x / 160, z / 160, 2) + (x / W) * 18; // a slope up to the east, drumlin-sized swells
    const lake = (x, z) => Math.hypot((x - 620) / 330, (z - 1500) / 240) + 0.18 * (vn(x / 90, z / 90, 3) - 0.5); // < 1: open water
    const bog = (x, z) => Math.hypot((x - 1560) / 300, (z - 560) / 230) + 0.22 * (vn(x / 70, z / 70, 4) - 0.5); // < 1: wetland; < 0.62: its open middle
    const brook = (x, z) => Math.abs(z - (1180 + 120 * Math.sin(x / 260))); // metres from the brook's line
    const STANDS = [ // species in tenths, the stand's canopy height (m), crown closure
      { sp: { smaple: 5, ybirch: 3, rmaple: 2 }, h: 21, cc: 0.82, rgb: [58, 98, 48] }, { sp: { rspruce: 6, bfir: 3, wbirch: 1 }, h: 17, cc: 0.85, rgb: [40, 72, 50] },
      { sp: { rmaple: 4, rspruce: 3, bfir: 2, wbirch: 1 }, h: 18, cc: 0.78, rgb: [50, 86, 50] }, { sp: { hemlock: 5, rspruce: 3, ybirch: 2 }, h: 22, cc: 0.88, rgb: [38, 70, 46] }, { sp: { wpine: 4, rspruce: 4, rmaple: 2 }, h: 24, cc: 0.7, rgb: [46, 80, 50] },
    ];
    const standAt = (x, z) => STANDS[Math.floor(hsh(Math.floor((x + 90 * vn(x / 200, z / 200, 5)) / 420), Math.floor((z + 90 * vn(x / 200, z / 200, 6)) / 420), 7) * STANDS.length) % STANDS.length];
    const toW = (sp) => { const w = {}; for (const k in sp) { const i = ARCH[k] ?? ARCH[look(k)]; if (i != null) w[i] = (w[i] || 0) + sp[k]; } return w; }; // a species that is not an archetype (a registered one) is drawn as the archetype it resembles, or left out
    function classify(x, z) {
      if (x > W - 150 && z < 300) return { kind: 'nodata' }; if (lake(x, z) < 1) return { kind: 'water' };
      const bg = bog(x, z); if (bg < 0.62) return { kind: 'openbog' }; if (bg < 1) return { kind: 'treedbog' }; if (brook(x, z) < 6) return { kind: 'water' }; if (brook(x, z) < 55) return { kind: 'swamp' };
      if (Math.abs(x - 1750) < 150 && Math.abs(z - 1750) < 110) return { kind: 'cut' }; return { kind: 'stand', stand: standAt(x, z) };
    }
    const source = { version: VERSION, name: 'modelled Acadian fixture (not surveyed)', classify, height,
      sample(f, cu, cv, pt) { const x = pt.p[0], z = pt.p[2], c = classify(x, z);
        if (c.kind === 'nodata') return { valid: false }; if (c.kind === 'water') return { valid: true, density: 0, weights: {}, size: 0, rgb: [30, 62, 88] };
        // Wetlands change the forest; they do not forbid it: an open bog carries a scatter of stunted spruce and tamarack, a treed bog a thin black-spruce stand, a swamp a wet mixedwood.
        if (c.kind === 'openbog') return { valid: true, density: 0.05, weights: toW({ bogspruce: 7, bogtamarack: 3 }), size: 0.35, rgb: [124, 116, 74] };
        if (c.kind === 'treedbog') return { valid: true, density: 0.38, weights: toW({ bspruce: 7, tamarack: 3 }), size: 0.3, rgb: [70, 86, 56] };
        if (c.kind === 'swamp') return { valid: true, density: 0.55, weights: toW({ rmaple: 5, bspruce: 3, tamarack: 2 }), size: 0.42, rgb: [58, 88, 54] };
        if (c.kind === 'cut') return { valid: true, density: 0.12, weights: toW({ youngfir: 6, wbirch: 4 }), size: 0.2, rgb: [112, 118, 70] };
        const S = c.stand, w = toW(S.sp), pair = packPair(w), nominal = ARCHETYPES[pair[0]][5]; // the stand's own height sets the size factor: s such that the first species stands at the stand's canopy height
        return { valid: true, density: S.cc * (0.8 + 0.3 * vn(x / 60, z / 60, 8)), weights: w, size: clamp((S.h / nominal - SIZE_MIN) / SIZE_SPAN, 0, 1), rgb: S.rgb }; },
      ground(f, cu, cv, pt) { const x = pt.p[0], z = pt.p[2], e = height(x, z), c = classify(x, z); if (c.kind === 'water' || c.kind === 'nodata') return { e, ok: false }; const dx = height(x + 2.5, z) - e, dz = height(x, z + 2.5) - e; return { e, ok: dx * dx + dz * dz < 6.25 }; } };
    return { geom, source, size: W };
  }

  return { VERSION, VARIANTS, LANES, CELL_M, TEXELS, BLOCKS, REC, TIERS, SIZE_MIN, SIZE_SPAN, HEIGHT_JITTER, ARCHETYPES, ARCH, CH, encodeTexel, decodeTexel, heightOf, packPair, hash, draw, laneId,
    sphereGeometry, flatGeometry, makeProvider, aggregate, buildCell, selectSphere, selectFlat, projectedPx, tierOf, planetSource, acadianFixture, BIOME_MIX };
});
