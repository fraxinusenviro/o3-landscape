/* OZONE — painted grass (classic script after planview.js; shares the explorer's globals).
 *
 * A brush for a DENSE COVER of grass — a lawn, a hay meadow, a wet sedge meadow, a dry hair-grass barren, a dune — much
 * denser than the scattered grass tufts of the ground vegetation. It is visual vegetation: what the scene looks like where
 * you paint it, not a mapped or modelled land cover, and it does not change the land model, the biomes or the forest.
 *
 * WHAT IS PAINTED  A 512² raster over the square: a grass density, 0–100 %, and a grass type in each cell. The brush (the
 *                  build toolbar's GRASS tool, key T, and every tool of the plan view) takes the biome brush's size, shape and
 *                  hardness; a soft brush ramps the density toward the edge rather than dithering it. A stroke moves each
 *                  cell toward the brush's density by the brush's reach there (no build-up within one stroke); the type is
 *                  set where the brush is more than half on, or where there was little grass. Erase lowers it to nothing.
 *                  Undo and redo by stroke (a stroke keeps only the box it touched), fill and clear.
 * HOW IT IS DRAWN  No geometry is stored. Each frame, rings of world-anchored cells round the viewer (≈0.18 m cells to 11 m,
 *                  0.45 m to 30 m, 1 m to 64 m at medium detail) are tested in 16 × 16-cell tiles against the view and the
 *                  painted density, and each visible tile is one instanced draw of a CLUMP of tapered few-triangle blades.
 *                  The vertex shader makes everything from the instance's cell and a hash: whether the clump is there (the
 *                  density, read from a texture), its blades' roots, heights, lean, curl and colour, seed heads, dry blades.
 *                  Blades stand on the terrain mesh's own heights (a float texture of its vertices, re-read when the surface
 *                  is rebuilt or sculpted, interpolated over the mesh's own triangles), keep out of still water (a texture of
 *                  the water levels) and of channels and streams (masked out of the density), sway with the wind (the same
 *                  gust as the trees, plus waves running across the field), and thin out with distance: the rings cross-fade,
 *                  far blades are fewer and wider, lawn stops at ~16 m. Beyond the blades the ground itself is tinted with
 *                  the grass's colour (terrain shader, uGrassMap), so the far field still reads as grass.
 * WHAT IS KEPT     The grass, per terrain, in this browser (localStorage `ozone.grass.<terrain>`, run-length encoded);
 *                  the display settings in `ozone.grass.settings`.
 *
 * The core (types, brush, persistence) is pure and tested (test/grass.test.js); the rest needs the explorer. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMGrass = m;
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 512;
  /* Grass types, for Atlantic Canada. h: blade height range (m) · w: blade half-width (m) · blades: share of the clump's blades
   * · lean, curl: base angle and how much it bends over toward the tip (radians) · stiff: >1 bends less in the wind · dry: share
   * of drying blades · heads: share of flowering stems · far: how far blades are drawn (m) · colours: base, tip, dry, head;
   * tint: the ground under it, seen from afar; plan: its colour on the plan view. */
  const TYPES = [
    { key: 'lawn', label: 'Lawn, mown turf', note: 'Short, even, deep green turf (Kentucky bluegrass, red fescue), 6–12 cm.',
      h: [0.06, 0.12], w: 0.003, blades: 1, lean: [0.05, 0.35], curl: [0.1, 0.6], stiff: 2.2, dry: 0.03, heads: 0, far: 16,
      base: [0.13, 0.26, 0.07], tip: [0.31, 0.53, 0.15], dryC: [0.52, 0.50, 0.28], head: [0.45, 0.45, 0.3], tint: [0.22, 0.38, 0.11], plan: [96, 196, 64] },
    { key: 'meadow', label: 'Meadow, hay field', note: 'Timothy, redtop, orchard grass and fescue, 35–90 cm: mixed heights, seed heads, some blades drying.',
      h: [0.35, 0.9], w: 0.0045, blades: 0.86, lean: [0.05, 0.4], curl: [0.2, 1.0], stiff: 1, dry: 0.15, heads: 0.2, far: 80,
      base: [0.12, 0.21, 0.06], tip: [0.46, 0.56, 0.20], dryC: [0.68, 0.60, 0.36], head: [0.42, 0.40, 0.27], tint: [0.30, 0.38, 0.14], plan: [176, 206, 84] },
    { key: 'sedge', label: 'Wet sedge and rush meadow', note: 'Sedges, soft rush and bluejoint on wet ground, 45–100 cm: upright, blue-green, brown-tipped.',
      h: [0.45, 1.0], w: 0.0042, blades: 0.86, lean: [0.02, 0.28], curl: [0.05, 0.6], stiff: 1.5, dry: 0.12, heads: 0.12, far: 80,
      base: [0.08, 0.17, 0.09], tip: [0.27, 0.42, 0.25], dryC: [0.46, 0.36, 0.20], head: [0.24, 0.17, 0.09], tint: [0.17, 0.28, 0.14], plan: [74, 156, 128] },
    { key: 'hair', label: 'Wavy hair-grass, dry barren', note: 'Fine, wiry tufts 20–45 cm on dry, acid barrens and open woods: bronze-green, with airy silvery-purple heads.',
      h: [0.2, 0.45], w: 0.002, blades: 1, lean: [0.3, 0.9], curl: [0.8, 2.0], stiff: 1.1, dry: 0.35, heads: 0.3, far: 45,
      base: [0.21, 0.27, 0.11], tip: [0.62, 0.60, 0.33], dryC: [0.74, 0.64, 0.40], head: [0.60, 0.52, 0.52], tint: [0.38, 0.40, 0.20], plan: [196, 170, 98] },
    { key: 'dune', label: 'Dune grass (marram)', note: 'American beachgrass on sand dunes, 50–95 cm: stiff, rolled, grey-green blades arching over.',
      h: [0.5, 0.95], w: 0.005, blades: 0.72, lean: [0.2, 0.7], curl: [0.8, 1.8], stiff: 1.4, dry: 0.15, heads: 0.08, far: 80,
      base: [0.24, 0.31, 0.20], tip: [0.58, 0.64, 0.45], dryC: [0.72, 0.66, 0.47], head: [0.70, 0.64, 0.46], tint: [0.46, 0.50, 0.33], plan: [206, 206, 150] },
    // Crops (1.88): sown in drills, so the clumps stand in rows (row: spacing and the share of it a row fills, m; rows run north–south,
    // as the ground's furrows do in the terrain shader). After the five above, so stored grass keeps its types.
    { key: 'grain', label: 'Grain (wheat, barley, oats)', note: 'A cereal sown in close drills, 70–100 cm: upright stems ripening to gold, nearly every one with its ear.',
      h: [0.7, 1.0], w: 0.004, blades: 0.9, lean: [0.02, 0.18], curl: [0.05, 0.5], stiff: 1.3, dry: 0.55, heads: 0.75, far: 90, row: [0.2, 0.6],
      base: [0.30, 0.34, 0.12], tip: [0.66, 0.60, 0.26], dryC: [0.80, 0.68, 0.36], head: [0.84, 0.70, 0.36], tint: [0.62, 0.54, 0.26], plan: [222, 192, 96] },
    { key: 'maize', label: 'Maize (corn)', note: 'Corn in rows 76 cm apart, 1.8–2.6 m: broad arching leaves on stiff stalks, tassels at the top.',
      h: [1.8, 2.6], w: 0.032, blades: 0.6, lean: [0.25, 0.7], curl: [0.6, 1.6], stiff: 2, dry: 0.08, heads: 0.1, far: 120, row: [0.76, 0.3],
      base: [0.14, 0.26, 0.08], tip: [0.32, 0.50, 0.16], dryC: [0.66, 0.60, 0.36], head: [0.74, 0.62, 0.34], tint: [0.20, 0.32, 0.10], plan: [92, 150, 52] },
    { key: 'rowcrop', label: 'Row crop (potato, soybean)', note: 'Low broad-leaved crops in ridged rows 76 cm apart, 35–60 cm: a dense green hedge along each ridge, bare soil between.',
      h: [0.35, 0.6], w: 0.028, blades: 0.75, lean: [0.5, 1.1], curl: [0.4, 1.2], stiff: 1.2, dry: 0.05, heads: 0, far: 60, row: [0.76, 0.4],
      base: [0.12, 0.24, 0.07], tip: [0.30, 0.48, 0.14], dryC: [0.56, 0.52, 0.30], head: [0.3, 0.45, 0.15], tint: [0.20, 0.34, 0.10], plan: [120, 176, 60] },
    { key: 'vine', label: 'Grapevine rows', note: 'Trellised vines in rows 2.6 m apart, 1.2–1.7 m: a wall of broad leaves along each wire, a grass alley between.',
      h: [1.2, 1.7], w: 0.04, blades: 0.7, lean: [0.6, 1.3], curl: [0.3, 1.0], stiff: 1.8, dry: 0.06, heads: 0, far: 110, row: [2.6, 0.22],
      base: [0.12, 0.20, 0.07], tip: [0.28, 0.42, 0.14], dryC: [0.52, 0.42, 0.22], head: [0.26, 0.16, 0.26], tint: [0.18, 0.28, 0.10], plan: [110, 120, 70] },
  ];
  const KEYS = TYPES.map((t) => t.key);
  const SHAPES = ['round', 'square', 'diamond'];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function makeGrid(n = N) { return { n, d: new Uint8Array(n * n), t: new Uint8Array(n * n) }; }
  // Cells and metres: the grid spans ext.width × ext.depth metres about the origin; cell (i, j), row 0 to the north (−z).
  const cellOf = (g, ext, x, z) => [clamp(Math.floor((x / ext.width + 0.5) * g.n), 0, g.n - 1), clamp(Math.floor((z / ext.depth + 0.5) * g.n), 0, g.n - 1)];
  const centre = (g, ext, i, j) => [((i + 0.5) / g.n - 0.5) * ext.width, ((j + 0.5) / g.n - 0.5) * ext.depth];
  // How far a point is from the brush's centre, in the brush's own shape (its edge is at the radius).
  const reach = (shape, dx, dz) => (shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dz)) : shape === 'diamond' ? Math.abs(dx) + Math.abs(dz) : Math.hypot(dx, dz));
  // How much of the brush reaches a point: 1 inside its hard core, easing to 0 at its edge.
  function weight(d, r, hard) {
    if (d >= r) return 0; const core = r * clamp(hard, 0, 1); if (d <= core) return 1;
    const u = (d - core) / Math.max(1e-6, r - core); return 1 - u * u * (3 - 2 * u);
  }
  const targetOf = (b) => (b.erase ? 0 : Math.round(clamp(b.density, 0, 1) * 100));
  const grow = (box, i, j) => { if (!box) return [i, j, i, j]; if (i < box[0]) box[0] = i; if (j < box[1]) box[1] = j; if (i > box[2]) box[2] = i; if (j > box[3]) box[3] = j; return box; };

  /* ---------------------------------------------------------------- strokes
   * A stroke remembers the grid as it was and, for each cell, how much of the brush has reached it so far; a cell is set from
   * the grid before the stroke, so dragging over the same ground does not build up past the brush's density. */
  function beginStroke(g) { return { before: { d: g.d.slice(), t: g.t.slice() }, reach: new Float32Array(g.n * g.n), box: null, changed: 0 }; }
  // b: { radius, shape, hard, density 0..1, type (index), erase, edge(x, z) → radius factor (natural edges), or none }
  function stamp(g, ext, st, x, z, b) {
    const n = g.n, cw = ext.width / n, cd = ext.depth / n, R = b.radius * (b.edge ? 1.3 : 1) + Math.max(cw, cd), target = targetOf(b);
    const i0 = Math.max(0, Math.floor((x - R) / cw + n / 2)), i1 = Math.min(n - 1, Math.floor((x + R) / cw + n / 2)), j0 = Math.max(0, Math.floor((z - R) / cd + n / 2)), j1 = Math.min(n - 1, Math.floor((z + R) / cd + n / 2));
    let changed = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5 - n / 2) * cw, cz = (j + 0.5 - n / 2) * cd, rr = b.radius * (b.edge ? b.edge(cx, cz) : 1);
      const w = weight(reach(b.shape, cx - x, cz - z), Math.max(rr, Math.min(cw, cd) * 0.75), b.hard), k = j * n + i;
      if (w <= 0 || w <= st.reach[k]) continue; st.reach[k] = w;
      const d0 = st.before.d[k], nd = Math.round(d0 + (target - d0) * w), nt = !b.erase && (w >= 0.5 || d0 < 10) ? b.type : st.before.t[k];
      if (nd === g.d[k] && (nt === g.t[k] || !nd)) continue;
      g.d[k] = nd; g.t[k] = nt; st.box = grow(st.box, i, j); changed++;
    }
    st.changed += changed; return changed;
  }
  // The stroke's undo step: the box it touched, as it was before (null when nothing changed).
  function endStroke(g, st) {
    if (!st || !st.box) return null; const [i0, j0, i1, j1] = st.box, w = i1 - i0 + 1, h = j1 - j0 + 1, d = new Uint8Array(w * h), t = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) { const o = (j0 + j) * g.n + i0; d.set(st.before.d.subarray(o, o + w), j * w); t.set(st.before.t.subarray(o, o + w), j * w); }
    return { box: st.box.slice(), d, t };
  }
  // Put a step back: writes its box and returns the step that undoes that (for redo).
  function swap(g, step) {
    const [i0, j0, i1, j1] = step.box, w = i1 - i0 + 1, h = j1 - j0 + 1, d = new Uint8Array(w * h), t = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) { const o = (j0 + j) * g.n + i0; d.set(g.d.subarray(o, o + w), j * w); t.set(g.t.subarray(o, o + w), j * w); g.d.set(step.d.subarray(j * w, j * w + w), o); g.t.set(step.t.subarray(j * w, j * w + w), o); }
    return { box: step.box.slice(), d, t };
  }
  // Every cell for which set(k) says so takes the brush's density and type, as one step (null when nothing changed).
  function apply(g, cells, b) {
    const target = targetOf(b), idx = []; let box = null;
    for (const k of cells) { if (g.d[k] === target && (g.t[k] === b.type || b.erase || !target)) continue; idx.push(k); box = grow(box, k % g.n, (k / g.n) | 0); }
    if (!box) return { changed: 0, step: null };
    const step = endStroke(g, { before: { d: g.d, t: g.t }, box });   // the box as it is, before the change
    for (const k of idx) { g.d[k] = target; if (!b.erase && target) g.t[k] = b.type; }
    return { changed: idx.length, step };
  }
  // A shape (rectangle, ellipse, lasso, polygon) from the plan view: every cell whose centre is inside, within box [x0, z0, x1, z1].
  function region(g, ext, inside, box, b) {
    const [i0, j0] = cellOf(g, ext, box[0] - 6, box[1] - 6), [i1, j1] = cellOf(g, ext, box[2] + 6, box[3] + 6), cells = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const [x, z] = centre(g, ext, i, j); if (inside(x, z)) cells.push(j * g.n + i); }
    return apply(g, cells, b);
  }
  // Fill: the connected patch of cells alike (the same type with grass, or without grass) that the point is in.
  function flood(g, ext, x, z, b) {
    const n = g.n, [si, sj] = cellOf(g, ext, x, z), s = sj * n + si, has = g.d[s] > 0, ty = g.t[s], alike = (k) => (has ? g.d[k] > 0 && g.t[k] === ty : g.d[k] === 0);
    const mask = new Uint8Array(n * n), stack = [s], cells = []; mask[s] = 1;
    while (stack.length) { const k = stack.pop(); cells.push(k); const i = k % n, j = (k / n) | 0;
      for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, jj = j + c; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const q = jj * n + ii; if (!mask[q] && alike(q)) { mask[q] = 1; stack.push(q); } } }
    return apply(g, cells, b);
  }
  function fill(g, b) { const cells = new Array(g.n * g.n); for (let k = 0; k < cells.length; k++) cells[k] = k; return apply(g, cells, b); }

  /* ---------------------------------------------------------------- what is painted */
  function count(g) { let c = 0; for (let k = 0; k < g.d.length; k++) if (g.d[k]) c++; return c; }
  // Area (m²) under each type, weighted by density (100 % over 1 m² is 1 m² of grass).
  function stats(g, ext) {
    const cell = ext.width * ext.depth / (g.n * g.n), by = {}; let total = 0;
    for (let k = 0; k < g.d.length; k++) { const v = g.d[k]; if (!v) continue; const key = KEYS[g.t[k]] || KEYS[0]; by[key] = (by[key] || 0) + v / 100 * cell; total += v / 100 * cell; }
    return { by, total };
  }
  // The largest density in each b × b block of cells, to skip empty ground quickly.
  function blockMax(g, b = 8, out) {
    const n = g.n, m = Math.ceil(n / b), o = out && out.length === m * m ? out.fill(0) : new Uint8Array(m * m);
    for (let j = 0; j < n; j++) { const bj = ((j / b) | 0) * m; for (let i = 0; i < n; i++) { const v = g.d[j * n + i]; if (v > o[bj + ((i / b) | 0)]) o[bj + ((i / b) | 0)] = v; } }
    return o;
  }

  /* ---------------------------------------------------------------- kept: run-length encoded, types by name */
  function encode(g) {
    const runs = [], val = (k) => (g.d[k] ? g.t[k] * 101 + g.d[k] : 0); let v = val(0), c = 1;
    for (let k = 1; k < g.d.length; k++) { const q = val(k); if (q === v) c++; else { runs.push(v.toString(36) + '.' + c.toString(36)); v = q; c = 1; } }
    runs.push(v.toString(36) + '.' + c.toString(36));
    return { v: 1, n: g.n, types: KEYS.slice(), rle: runs.join(',') };
  }
  function decode(o) {
    if (!o || o.v !== 1 || !(o.n > 0) || o.n > 4096 || typeof o.rle !== 'string') return null;
    const map = (Array.isArray(o.types) ? o.types : KEYS).map((k) => KEYS.indexOf(k)), g = makeGrid(o.n), L = o.n * o.n; let k = 0;
    for (const run of o.rle.split(',')) {
      const [a, b] = run.split('.'), v = parseInt(a, 36), c = parseInt(b, 36); if (!(v >= 0) || !(c > 0) || k + c > L) return null;
      if (v) { const ty = map[Math.floor(v / 101)], d = v % 101; if (!(ty >= 0) || !d) return null; g.d.fill(d, k, k + c); g.t.fill(ty, k, k + c); }
      k += c;
    }
    return k === L ? g : null;
  }
  /* GRASS THAT COMES WITH THE LAND. A biome (paint.js) or a mapped land class (gis.js) carries a grass of its own — a type and
   * a density, 0..1 — so a painted meadow, a marsh or the floor of a pine stand has standing blades without the grass brush.
   * Under closed canopy it is thin tufts; in the open it is close to a full cover. A biome's entry wins over its class's. */
  const BIOME_GRASS = {
    sprucefir: ['hair', 0.15], mixedwood: ['hair', 0.22], hardwood: ['hair', 0.22], hemlock: ['hair', 0.08], pine: ['hair', 0.35], redpine: ['hair', 0.3], jackpine: ['hair', 0.4], birch: ['meadow', 0.35],
    swamp: ['sedge', 0.45], bog: ['sedge', 0.16], marsh: ['sedge', 0.85], thicket: ['sedge', 0.5], regen: ['meadow', 0.5], meadow: ['meadow', 0.9], pasture: ['lawn', 0.95], barren: ['hair', 0.5], bare: ['hair', 0.08],
    openwater: null, shallows: ['sedge', 0.6], saltmarsh: ['sedge', 0.9], mudflat: null, sandbeach: ['dune', 0.3], gravelbeach: ['dune', 0.12], cobblebeach: null, wavecut: null, lichen: ['hair', 0.2], outcrop: ['hair', 0.12],
    wildflower: ['meadow', 0.75], burnt: ['hair', 0.3],
    // 1.88: farmland and desert.
    hayfield: ['meadow', 1], rowcrop: ['rowcrop', 1], corn: ['maize', 1], grain: ['grain', 1], plowed: null, fallow: ['meadow', 0.45], orchard: ['lawn', 0.85], vineyard: ['vine', 1],
    erg: null, reg: ['hair', 0.03], desertscrub: ['hair', 0.22], desert: ['hair', 0.06], drygrass: ['hair', 0.7],
    dune: ['dune', 0.75], fen: ['sedge', 0.55], sedgemeadow: ['sedge', 0.95], krummholz: ['hair', 0.15], blueberry: ['hair', 0.25], floodplain: ['meadow', 0.3] };
  const CLASS_GRASS = { forest: ['hair', 0.18], harvest: ['meadow', 0.4], brush: ['meadow', 0.45], dead: ['hair', 0.35], treated: ['hair', 0.3], meadow: ['sedge', 0.7], barren: ['hair', 0.45], bog: ['sedge', 0.5],
    oldfield: ['meadow', 0.8], agri: ['meadow', 0.85], water: null, coastal: ['dune', 0.25], urban: ['lawn', 0.35], utility: ['meadow', 0.7] };
  /** The grass a stand of the land model carries: { type (index into TYPES), density 0..1 }, or null. `wet` (mapped wet ground) turns it to sedge. */
  function standGrass(stand, wet) {
    if (stand && stand.grass !== undefined) return stand.grass; // a stand that says its own (wetlandscene.js)
    let e = null;
    if (stand) { e = stand.biome && Object.prototype.hasOwnProperty.call(BIOME_GRASS, stand.biome) ? BIOME_GRASS[stand.biome] : Object.prototype.hasOwnProperty.call(CLASS_GRASS, stand.cls) ? CLASS_GRASS[stand.cls] : null; if (!e) return null; }
    else if (wet > 0.5) e = ['sedge', 0.5]; else return null;
    let [key, d] = e; if (wet > 0.5 && (key === 'hair' || key === 'meadow')) { key = 'sedge'; d = Math.max(d, 0.4); }
    return { type: KEYS.indexOf(key), density: d };
  }
  /** What is drawn: the painted grass over the land's own (`auto`, a grid or null), into `out`. Painted grass wins a cell it is denser in. */
  function compose(painted, auto, out) {
    const L = painted.n * painted.n; out = out && out.n === painted.n ? out : makeGrid(painted.n);
    if (!auto) { out.d.set(painted.d); out.t.set(painted.t); return out; }
    for (let k = 0; k < L; k++) { const p = painted.d[k], a = auto.d[k]; if (p >= a) { out.d[k] = p; out.t[k] = p ? painted.t[k] : 0; } else { out.d[k] = a; out.t[k] = auto.t[k]; } }
    return out;
  }
  return { N, TYPES, KEYS, SHAPES, BIOME_GRASS, CLASS_GRASS, standGrass, compose, makeGrid, cellOf, centre, reach, weight, beginStroke, stamp, endStroke, swap, region, flood, fill, count, stats, blockMax, encode, decode };
});

/* ==================================================================== in the explorer */
if (typeof window !== 'undefined' && typeof gl !== 'undefined' && gl && gl.createProgram && window.HRDEMGrass) (function () {
  const G = HRDEMGrass, NN = G.N;
  const GRASS = { grid: G.makeGrid(), type: 'meadow', density: 0.9, natural: true, show: true, auto: true, amount: 1, height: 1, quality: 'medium', undo: [], redo: [], stroke: null, autoRefs: [], autoGrid: undefined, autoDue: null, draw: null, drawRev: -1, drawCells: 0, key: '', cells: 0, rev: 0,
    blocks: null, dirty: null, maskRefs: [], mask: null, hRef: null, hRows: null, wRef: null, drawn: { tiles: 0, clumps: 0, ms: 0 } };
  try { const o = JSON.parse(localStorage.getItem('ozone.grass.settings') || '{}'); for (const k of ['type', 'density', 'natural', 'show', 'auto', 'amount', 'height', 'quality']) if (o[k] != null) GRASS[k] = o[k]; } catch (e) { /* first visit */ }
  if (GRASS.type !== 'erase' && !G.KEYS.includes(GRASS.type)) GRASS.type = 'meadow'; if (!['low', 'medium', 'high'].includes(GRASS.quality)) GRASS.quality = 'medium';
  const keepSettings = () => { try { localStorage.setItem('ozone.grass.settings', JSON.stringify({ type: GRASS.type, density: GRASS.density, natural: GRASS.natural, show: GRASS.show, auto: GRASS.auto, amount: GRASS.amount, height: GRASS.height, quality: GRASS.quality })); } catch (e) { /* private window */ } };
  const ext = () => ({ width: S.width, depth: S.depth });
  const typeIndex = () => Math.max(0, G.KEYS.indexOf(GRASS.type));
  const erasing = () => GRASS.type === 'erase' || (typeof PAINT !== 'undefined' && !!PAINT.erasing);

  /* ---------------------------------------------------------------- kept per terrain (as the biome paint is) */
  const terrainKey = () => `${S.source}|${S.origin.map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
  let saveTimer = null;
  function save() {
    const k = 'ozone.grass.' + GRASS.key; clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { if (!GRASS.cells) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(G.encode(GRASS.grid))); } catch (e) { console.warn('[grass] not saved', e.message); } }, 400);
  }
  function load() {
    GRASS.key = terrainKey(); GRASS.undo = []; GRASS.redo = []; GRASS.stroke = null; let g = null;
    try { g = G.decode(JSON.parse(localStorage.getItem('ozone.grass.' + GRASS.key) || 'null')); } catch (e) { console.warn('[grass] stored grass not read', e.message); }
    GRASS.grid = g && g.n === NN ? g : G.makeGrid(); GRASS.cells = G.count(GRASS.grid); changed(null, true);
  }

  /* ---------------------------------------------------------------- the brush (paint.js passes strokes here while the grass tool is in hand) */
  const edgeFn = () => (GRASS.natural && typeof fbm === 'function' ? (x, z) => 1 + 0.22 * fbm(x * 0.16 + 2.3, z * 0.16 - 6.1) : null);
  const brush = () => ({ radius: PAINT.radius, shape: PAINT.shape, hard: PAINT.hard, density: GRASS.density, type: typeIndex(), erase: erasing(), edge: edgeFn() });
  function changed(box, all) {
    GRASS.rev++; if (all || !GRASS.dirty) GRASS.dirty = all ? 'all' : box.slice(); else if (GRASS.dirty !== 'all' && box) { const d = GRASS.dirty; d[0] = Math.min(d[0], box[0]); d[1] = Math.min(d[1], box[1]); d[2] = Math.max(d[2], box[2]); d[3] = Math.max(d[3], box[3]); }
    GRASS.blocks = null; if (window.PlanView && PlanView.state.open) PlanView.draw();
  }
  function pushStep(step) { if (!step) return; GRASS.undo.push(step); if (GRASS.undo.length > 40) GRASS.undo.shift(); GRASS.redo.length = 0; }
  function committed() { GRASS.cells = G.count(GRASS.grid); save(); syncBar(); }
  function begin() { GRASS.stroke = G.beginStroke(GRASS.grid); GRASS.stroke.b = brush(); if (!GRASS.show) setShow(true); }
  function to(x, z) {
    const st = GRASS.stroke; if (!st) return;
    // Dabs along the drag no further apart than a third of the brush, so a fast stroke is continuous.
    if (st.last) { const dx = x - st.last[0], dz = z - st.last[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / Math.max(0.3, PAINT.radius * 0.33))); for (let q = 1; q <= n; q++) G.stamp(GRASS.grid, ext(), st, st.last[0] + dx * q / n, st.last[1] + dz * q / n, st.b); }
    else G.stamp(GRASS.grid, ext(), st, x, z, st.b);
    st.last = [x, z]; if (st.box) changed(st.box);
  }
  function end() { const st = GRASS.stroke; GRASS.stroke = null; if (!st) return; pushStep(G.endStroke(GRASS.grid, st)); if (st.box) committed(); }
  function cancel() { const st = GRASS.stroke; GRASS.stroke = null; if (!st || !st.box) return; const step = G.endStroke(GRASS.grid, st); G.swap(GRASS.grid, step); changed(step.box); }
  function history(from, into) { const step = from.pop(); if (!step) return; into.push(G.swap(GRASS.grid, step)); changed(step.box); committed(); }
  const undo = () => history(GRASS.undo, GRASS.redo), redo = () => history(GRASS.redo, GRASS.undo);
  function whole(r) { if (!r.step) return 0; pushStep(r.step); changed(r.step.box); committed(); return r.changed; }
  // The plan view's shapes, fill and picker (through PaintBiomes while the grass tool is in hand). Counts are in biome-grid cells.
  const inBiomeCells = (n) => n * (PAINT.n * PAINT.n) / (NN * NN);
  function region(inside, box) {
    let test = inside; if (GRASS.natural && typeof fbm === 'function') test = (x, z) => inside(x + 3.2 * fbm(x * 0.11 + 3.7, z * 0.11 - 1.9), z + 3.2 * fbm(x * 0.11 - 7.3, z * 0.11 + 4.4));
    if (!GRASS.show) setShow(true); return inBiomeCells(whole(G.region(GRASS.grid, ext(), test, box, brush())));
  }
  function flood(x, z) { if (!GRASS.show) setShow(true); return inBiomeCells(whole(G.flood(GRASS.grid, ext(), x, z, brush()))); }
  function fillAll() { if (!GRASS.show) setShow(true); return whole(G.fill(GRASS.grid, brush())); }
  function clearAll() { return whole(G.fill(GRASS.grid, Object.assign(brush(), { erase: true }))); }
  function valueAt(x, z) { const g = GRASS.grid, [i, j] = G.cellOf(g, ext(), x, z), k = j * g.n + i; return g.d[k] ? { type: G.KEYS[g.t[k]], density: g.d[k] / 100 } : null; }
  function pick(x, z) { const v = valueAt(x, z); if (!v) return null; setType(v.type); setDensity(v.density); return v; }
  const typeOf = (key) => G.TYPES.find((t) => t.key === key);
  const color = () => (erasing() ? [1, 0.35, 0.3] : typeOf(GRASS.type).plan.map((v) => v / 255));

  /* ---------------------------------------------------------------- textures
   * uGrassA (RGBA8, linear): the ground tint premultiplied by the density, and the density (zero in water) — for the terrain and
   *   for the clumps. uGrassT (R8, nearest): the type. uGrassH (R32F): the terrain mesh's own heights. uGrassW (R32F): the still
   *   water level (very low where there is none). */
  const T = { a: null, t: null, h: null, w: null, hw: 0, hh: 0, ww: 0 };
  function tex(fmt, w, h, data, linear) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    upload(fmt, 0, 0, w, h, data); return t;
  }
  const FMT = () => ({ rgba: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], r32: [gl.R32F, gl.RED, gl.FLOAT] });
  function upload(fmt, x, y, w, h, data, sub) {
    const [inf, f, ty] = FMT()[fmt], flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (sub) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, f, ty, data); else gl.texImage2D(gl.TEXTURE_2D, 0, inf, w, h, 0, f, ty, data);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al);
  }
  // Where grass may not stand: open water (painted ponds, lakes, a flood), the hydrology's water, and the channels' water and bars.
  function computeMask() {
    const m = new Uint8Array(NN * NN), H = S.hydro, chan = typeof CHAN !== 'undefined' && CHAN.field, demo = S.source === 'demo', wd = typeof waterDepthAt === 'function' && typeof WATER !== 'undefined' && WATER.level ? waterDepthAt : null;
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) {
      const x = ((i + 0.5) / NN - 0.5) * S.width, z = ((j + 0.5) / NN - 0.5) * S.depth; let w = 0;
      if (wd && wd(x, z) > -0.03) w = 1;
      else if (chan) { const zn = chanZone(x, z); if (zn === 1 || zn === 2) w = 1; }
      else if (demo && typeof riverZ === 'function' && Math.abs(z - riverZ(x)) < 3.4) w = 1;
      if (!w && H && H.water && H.water[gridIndex(x, z)]) w = 1;
      m[j * NN + i] = w;
    }
    return m;
  }
  function rgbaBox(i0, j0, i1, j1) {
    const w = i1 - i0 + 1, h = j1 - j0 + 1, out = new Uint8Array(w * h * 4), g = GRASS.draw || GRASS.grid, M = GRASS.mask, tints = G.TYPES.map((t) => t.tint);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j0 + j) * NN + i0 + i, d = M && M[k] ? 0 : g.d[k] / 100, c = tints[g.t[k]] || tints[0], o = (j * w + i) * 4;
      out[o] = Math.round(c[0] * d * 255); out[o + 1] = Math.round(c[1] * d * 255); out[o + 2] = Math.round(c[2] * d * 255); out[o + 3] = Math.round(d * 255); }
    return out;
  }
  function typeBox(i0, j0, i1, j1) { const w = i1 - i0 + 1, h = j1 - j0 + 1, out = new Uint8Array(w * h); for (let j = 0; j < h; j++) out.set((GRASS.draw || GRASS.grid).t.subarray((j0 + j) * NN + i0, (j0 + j) * NN + i1 + 1), j * w); return out; }
  // The land's own grass (the core's standGrass), cell by cell: patchy, thinner on steep ground, none on roads and buildings.
  function computeAuto() {
    const land = typeof LAYERS !== 'undefined' && LAYERS.useVeg ? LAYERS.land : null; if (!GRASS.auto || !land || !land.at) return null;
    const a = G.makeGrid(NN), nz = typeof fbm === 'function' ? fbm : () => 0, steep = typeof normalAt === 'function'; let n = 0;
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) {
      const x = ((i + 0.5) / NN - 0.5) * S.width, z = ((j + 0.5) / NN - 0.5) * S.depth, L = land.at(x, z); if (!L || L.road > 0.3 || L.hard > 0.3 || L.built > 0.3) continue;
      const g = G.standGrass(L.stand, L.wet); if (!g || g.type < 0 || typeof inPeatPool === 'function' && inPeatPool(x, z)) continue;
      let d = g.density * clamp(0.75 + 0.9 * nz(x * 0.045 + 4.7, z * 0.045 - 1.3) + 0.35 * nz(x * 0.21 - 8.2, z * 0.21 + 3.4), 0.25, 1.25);
      if (steep && d > 0.02) d *= clamp((normalAt(x, z)[1] - 0.72) / 0.16, 0, 1);
      const v = Math.round(clamp(d, 0, 1) * 100); if (v < 4) continue; a.d[j * NN + i] = v; a.t[j * NN + i] = g.type; n++;
    }
    return n ? a : null;
  }
  function syncAuto() {
    const land = typeof LAYERS !== 'undefined' && LAYERS.useVeg ? LAYERS.land : null, sig = [land, GRASS.auto, GRASS.key];
    if (sig.some((r, i) => r !== GRASS.autoRefs[i])) { GRASS.autoRefs = sig; GRASS.autoDue = performance.now() + (GRASS.autoGrid === undefined ? 0 : 350); } // the land is recomposed many times a second under the brush: wait for it to rest
    const due = GRASS.autoDue != null && performance.now() >= GRASS.autoDue;
    if (due) { GRASS.autoDue = null; GRASS.autoGrid = computeAuto(); }
    if (due || GRASS.drawRev !== GRASS.rev || !GRASS.draw) { GRASS.drawRev = GRASS.rev; GRASS.draw = G.compose(GRASS.grid, GRASS.autoGrid || null, GRASS.draw); GRASS.drawCells = GRASS.autoGrid ? G.count(GRASS.draw) : GRASS.cells; if (due) { GRASS.dirty = 'all'; GRASS.blocks = null; } }
  }
  function syncGrass() {
    syncAuto();
    // what keeps grass out changed: water levels, channels, the hydrology, the terrain
    const refs = [typeof WATER !== 'undefined' ? WATER.level : null, typeof WATER !== 'undefined' ? WATER.mask : null, typeof CHAN !== 'undefined' ? CHAN.field : null, S.hydro, GRASS.key];
    if (refs.some((r, i) => r !== GRASS.maskRefs[i])) { GRASS.maskRefs = refs; GRASS.mask = computeMask(); GRASS.dirty = 'all'; }
    if (!GRASS.dirty) return; const d = GRASS.dirty; GRASS.dirty = null;
    if (!T.a || d === 'all') { if (T.a) { gl.deleteTexture(T.a); gl.deleteTexture(T.t); } T.a = tex('rgba', NN, NN, rgbaBox(0, 0, NN - 1, NN - 1), true); T.t = tex('r8', NN, NN, typeBox(0, 0, NN - 1, NN - 1), false); }
    else { gl.bindTexture(gl.TEXTURE_2D, T.a); upload('rgba', d[0], d[1], d[2] - d[0] + 1, d[3] - d[1] + 1, rgbaBox(...d), true); gl.bindTexture(gl.TEXTURE_2D, T.t); upload('r8', d[0], d[1], d[2] - d[0] + 1, d[3] - d[1] + 1, typeBox(...d), true); }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // The terrain mesh's heights (with the vertical exaggeration), as drawn: re-read when the mesh is rebuilt, rows when it is patched.
  function syncHeights() {
    const m = typeof terrainMesh !== 'undefined' ? terrainMesh : null; if (!m || !m.verts) return false;
    const w = m.w, h = m.h, V = m.verts;
    if (m !== GRASS.hRef || !T.h || T.hw !== w || T.hh !== h) {
      const a = new Float32Array(w * h); for (let k = 0; k < w * h; k++) a[k] = V[k * 8 + 1];
      if (T.h) gl.deleteTexture(T.h); T.h = tex('r32', w, h, a, false); T.hw = w; T.hh = h; GRASS.hRef = m; GRASS.hRows = null; GRASS.wRef = null;
    } else if (GRASS.hRows) {
      const [j0, j1] = GRASS.hRows, a = new Float32Array(w * (j1 - j0 + 1)); for (let j = j0; j <= j1; j++) for (let i = 0; i < w; i++) a[(j - j0) * w + i] = V[(j * w + i) * 8 + 1];
      gl.bindTexture(gl.TEXTURE_2D, T.h); upload('r32', 0, j0, w, j1 - j0 + 1, a, true);
    }
    GRASS.hRows = null;
    // still water: the level at each water cell, exaggerated as the terrain is
    const L = typeof WATER !== 'undefined' ? WATER.level : null, Mk = typeof WATER !== 'undefined' ? WATER.mask : null;
    if (GRASS.wRef !== L || GRASS.wMask !== Mk || !T.w) {
      GRASS.wRef = L; GRASS.wMask = Mk; if (T.w) gl.deleteTexture(T.w);
      if (L) { const n = WATER.n, a = new Float32Array(n * n); for (let k = 0; k < n * n; k++) { const v = L[k]; a[k] = Number.isNaN(v) || (Mk && !Mk[k]) ? -1e9 : S.min + (v - S.min) * S.ve; } T.w = tex('r32', n, n, a, false); T.ww = n; }
      else { T.w = tex('r32', 1, 1, new Float32Array([-1e9]), false); T.ww = 1; }
    }
    gl.bindTexture(gl.TEXTURE_2D, null); return true;
  }
  // Rebuilt and patched surfaces reach the height texture (earthworks sculpting patches the mesh in place).
  if (typeof patchTerrainMesh === 'function') { const f = patchTerrainMesh; patchTerrainMesh = function (i0, j0, i1, j1) { const r = f.apply(this, arguments); if (r && terrainMesh) { const a = Math.max(0, j0 - 1), b = Math.min(terrainMesh.h - 1, j1 + 1); GRASS.hRows = GRASS.hRows ? [Math.min(GRASS.hRows[0], a), Math.max(GRASS.hRows[1], b)] : [a, b]; } return r; }; }

  /* ---------------------------------------------------------------- the clumps */
  const TRK = typeof OzoneTracks !== 'undefined' ? OzoneTracks : null;
  const grassV = `#version 300 es
precision highp float;precision highp int;
in vec3 aBlade; // blade index in the clump, height along the blade 0..1, side −1/+1
uniform mat4 uProjection;uniform mat4 uView;uniform vec3 uCamera;uniform float uTime;
uniform vec4 uTile;  // first cell i, first cell j, cell size (m), cells per side
uniform vec4 uRing;  // fade in from x to y, fade out from z to w (m); y <= 0: no fade in
uniform vec4 uLod;   // blades in the template, widening, ring index, metres per pixel at 1 m
uniform float uSnow;uniform vec4 uGrass; // amount, height, wind, season (0 summer, >0 drier)
uniform vec2 uExtent;uniform float uSeed;uniform vec2 uWindDir;
uniform sampler2D uDens;uniform sampler2D uType;uniform highp sampler2D uH;uniform highp sampler2D uWL;
uniform vec4 uTP[63];
${TRK ? TRK.FIELD : 'float trod(vec3 q){return 0.;}\n'}
out vec3 vWorld;out vec3 vNorm;out vec3 vCol;out float vAO;
uint hsh(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(uint s){return float(hsh(s)&0xffffffu)/16777215.;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);uint a=uint(int(i.x)+40000),b=uint(int(i.y)+40000);
 float v00=h1(a*73856093u^b*19349663u),v10=h1((a+1u)*73856093u^b*19349663u),v01=h1(a*73856093u^(b+1u)*19349663u),v11=h1((a+1u)*73856093u^(b+1u)*19349663u);
 return mix(mix(v00,v10,f.x),mix(v01,v11,f.x),f.y);}
// The terrain mesh's height at a point, over its own two triangles per cell (diagonal from (i+1, j) to (i, j+1)).
float groundY(vec2 p){ivec2 sz=textureSize(uH,0);vec2 g=clamp((p/uExtent+.5)*vec2(sz-1),vec2(0.),vec2(sz-1)-.001);ivec2 i=ivec2(floor(g));vec2 f=g-vec2(i);
 float a=texelFetch(uH,i,0).r,b=texelFetch(uH,i+ivec2(1,0),0).r,c=texelFetch(uH,i+ivec2(0,1),0).r,d=texelFetch(uH,i+ivec2(1,1),0).r;
 return f.x+f.y<=1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}
float waterY(vec2 p){ivec2 sz=textureSize(uWL,0);if(sz.x<2)return -1e9;ivec2 i=clamp(ivec2(floor((p/uExtent+.5)*vec2(sz-1)+.5)),ivec2(0),sz-1);return texelFetch(uWL,i,0).r;}
void main(){
 vWorld=vec3(0.);vNorm=vec3(0.,1.,0.);vCol=vec3(0.);vAO=1.;
 int K=int(uTile.w),id=gl_InstanceID,ci=int(uTile.x)+id%K,cj=int(uTile.y)+id/K;
 uint cs=hsh(uint(ci+65536)*73856093u^uint(cj+65536)*19349663u^(uint(uLod.z)+1u)*83492791u^uint(uSeed)*2654435761u);
 float sp=uTile.z;vec2 cpos=(vec2(ci,cj)+vec2(h1(cs),h1(cs+1u)))*sp,uv=cpos/uExtent+.5;
 float d=length(cpos-uCamera.xz);
 float keep=(uRing.y>0.?smoothstep(uRing.x,uRing.y,d):1.)*(uLod.z<1.5?1.-smoothstep(uRing.z,uRing.w,d):1.);
 float dens=texture(uDens,uv).a*uGrass.x;
 bool dead=uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.||h1(cs+2u)>=dens*keep;
 // the clump's type, read a little off its centre so neighbouring types interfinger
 ivec2 tsz=textureSize(uType,0);ivec2 ti=clamp(ivec2((uv+(vec2(h1(cs+3u),h1(cs+4u))-.5)*1.6/vec2(tsz))*vec2(tsz)),ivec2(0),tsz-1);
 int ty=clamp(int(texelFetch(uType,ti,0).r*255.+.5),0,8);
 vec4 P0=uTP[ty*7],P1=uTP[ty*7+1],P2=uTP[ty*7+2];
 float nact=max(1.,floor(uLod.x*P0.w+.5));
 if(aBlade.x>=nact)dead=true;
 float hfade=(1.-smoothstep(P2.w*.7,P2.w,d))*(uLod.z>1.5?1.-smoothstep(uRing.z,uRing.w,d):1.);
 if(hfade<=.01)dead=true;
 if(dead){gl_Position=vec4(0.,0.,2.,1.);return;}
 uint bs=hsh(cs^(uint(aBlade.x)+7u)*2654435761u);
 float b0=h1(bs),b1=h1(bs+1u),b2=h1(bs+2u),b3=h1(bs+3u),b4=h1(bs+4u),b5=h1(bs+5u),b6=h1(bs+6u),b7=h1(bs+7u);
 float ra=b0*6.2832,rr=sqrt(b1)*sp*(uLod.z<.5?.85:.7);vec2 root=cpos+vec2(cos(ra),sin(ra))*rr;
 {float rs=uTP[ty*7+3].w;if(rs>0.&&abs(fract(root.x/rs)-.5)>uTP[ty*7+4].w*.5){gl_Position=vec4(0.,0.,2.,1.);return;}} // a crop: only along its drills
 float gy=groundY(root);
 if(gy<waterY(root)+.03){gl_Position=vec4(0.,0.,2.,1.);return;}
 float patchN=vn(root*.09+vec2(uSeed*.013,0.)),fine=vn(root*.7);
 float t=aBlade.y;
 bool head=b3>1.-P2.z&&uLod.z<1.5,dry=b4>1.-min(.95,P2.y*(1.+2.5*uGrass.w));
 float H=mix(P0.x,P0.y,b2*.65+.35*patchN)*mix(.8,1.1,fine)*(.6+.4*min(1.,dens))*uGrass.y*hfade*(head?1.12:1.);
 float trk=trod(vec3(root.x,0.,root.y));H*=1.-.8*trk; // where a vehicle has been the grass lies down (tiretracks.js)
 float lean=mix(P1.x,P1.y,b5)+trk,curl=mix(P1.z,P1.w,b6);if(head){lean*=.35;curl*=.25;}
 float az=b7*6.2832;vec2 dir=vec2(cos(az),sin(az)),side=vec2(-dir.y,dir.x);
 // the blade's centre line: its angle off vertical grows toward the tip (lean + curl t²), integrated in six steps
 vec2 hv=vec2(0.);float th=lean;
 for(int s=0;s<6;s++){float m=(float(s)+.5)/6.*t;th=lean+curl*m*m;hv+=vec2(sin(th),cos(th))*t/6.;}
 hv*=H;
 // wind: the trees' gust, waves running across the field, a flutter of each blade; stiffer types move less
 float gust=.62+.38*sin(uTime*.31+root.x*.021+root.y*.017),wave=.5+.5*sin(dot(root,uWindDir)*.45-uTime*1.7+fine*1.3),fl=sin(uTime*3.1+b0*40.)*.25;
 vec2 wv=uWindDir*(gust*(.35+.65*wave)+fl)*uGrass.z*t*t*H*.3/P2.x;
 // width: a tapering leaf, or a thin stem carrying its seed head in the top quarter; far blades stay at least ~0.6 px wide
 float w0=P0.z,w=head?(t<.74?w0*.35:t<.99?w0*1.9:0.):(t<.99?w0*(1.-.8*pow(t,1.5)):0.);
 float pix=d*uLod.w*.6;w=w>0.?max(w*uLod.y,pix*(1.-.6*t)):0.;
 vec3 tang=normalize(vec3(dir.x*sin(th),cos(th),dir.y*sin(th)));
  vec3 sideV=vec3(side.x,0.,side.y);
  float roll=(b3-.5)*1.64*t;
  sideV=cos(roll)*sideV+sin(roll)*cross(tang,sideV);
 vec2 ho=dir*hv.x+wv;vec3 p=vec3(root.x+ho.x,gy-.02+hv.y-.5*dot(wv,wv)/max(hv.y,.02),root.y+ho.y)+sideV*w*aBlade.z;
 vNorm=normalize(cross(sideV,tang)+.28*sideV*aBlade.z);
 // colour: dark at the root, lighter to the tip; patches and blades vary; drying blades go to straw; seed heads their own colour
 vec3 cb=uTP[ty*7+3].rgb,ct=uTP[ty*7+4].rgb,cd=uTP[ty*7+5].rgb,chd=uTP[ty*7+6].rgb;
 vec3 col=mix(cb,ct,pow(t,.8))*(.84+.32*b6)*mix(.9,1.1,patchN);
 col=mix(col,col*vec3(1.12,1.04,.78),smoothstep(.55,.95,vn(root*.05+3.1))*.5);
 if(dry)col=mix(col,cd*(.85+.3*b5),.35+.6*t);
 if(uGrass.w>0.&&ty!=0)col=mix(col,cd*(.8+.3*b5),min(1.,uGrass.w)*(.3+.6*t));
 if(head&&t>.7)col=chd*(.8+.4*b5);
 if(uSnow>0.)col=mix(col,vec3(.80,.84,.90),uSnow*smoothstep(.35,1.,t+.4*(b6-.5))*.5);
 // dark at the root (the shade inside the sward); a far blade stands for several, its shade averaged in
 col=mix(col,col*vec3(.86,.78,.6),trk);vCol=col;vAO=uLod.z>.5?mix(.5,.95,smoothstep(0.,.9,t)):mix(mix(.28,.4,1.-min(1.,dens)),1.,smoothstep(0.,.9,t));
 vWorld=p;gl_Position=uProjection*uView*vec4(p,1.);}`;
  const grassF = `#version 300 es
${commonFrag}
in vec3 vCol;in float vAO;
void main(){
 vec3 L=normalize(uSunDir),V=normalize(uCamera-vWorld),n=normalize(vNorm);if(dot(n,V)<0.)n=-n;n=normalize(n+vec3(0.,.8,0.));
 float ndl=dot(n,L),diff=clamp((ndl+.3)/1.3,0.,1.),sh=sunShadow(vWorld+vec3(0.,.06,0.),.002)*atSky(vWorld,L);
 // as City's and the planet's grass: the light is linear (ozLight), and the sward's own shade is taken off the linear light
 vec3 c=vCol*pow(vAO,.4545)*ozUnder(uKAmb*(.55+.45*n.y)*mix(1.12,1.,sh)+uKNight+uKSun*sh*(diff*2.6+max(L.y,0.)*vec3(.11,.12,.08)));
 c+=vCol*vec3(1.05,1.,.5)*pow(max(dot(-V,L),0.),3.)*.5*vAO*sh*uSunPower;            // light through the blades, against the sun
 c+=vec3(.85,.9,.8)*pow(max(dot(reflect(-L,n),V),0.),22.)*.07*sh*uSunPower*vAO;     // a sheen
 frag=vec4(addFog(c),1.);}`;
  let prog = null, U = {}, lods = [];
  // The clump templates: blades × rows along each blade × two sides, as indexed triangles.
  function template(blades, rows) {
    const v = [], ix = []; for (let b = 0; b < blades; b++) { const base = v.length / 3; for (const t of rows) v.push(b, t, -1, b, t, 1); for (let r = 0; r < rows.length - 1; r++) { const a = base + r * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aBlade'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 12, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, count: ix.length, verts: v.length / 3, blades };
  }
  // Rings round the viewer, at medium detail: [cell size m, fade in from, to, fade out from, to, blades per clump, rows, widening]
  const RINGS = [[0.18, 0, 0, 8, 11.5, 10, [0, 0.3, 0.55, 0.76, 0.9, 1], 1], [0.45, 8, 11.5, 22, 30, 6, [0, 0.4, 0.76, 0.9, 1], 1.9], [1.05, 22, 30, 50, 64, 5, [0, 0.55, 1], 3.4]];
  const QUALITY = { low: { cell: 1.35, reach: 0.7 }, medium: { cell: 1, reach: 1 }, high: { cell: 0.82, reach: 1.3 } };
  const TILE = 16;
  function init() {
    if (prog) return true;
    try { prog = makeProgram(grassV, grassF); } catch (e) { console.warn('[grass] shader', e.message); prog = false; return false; }
    for (const n of ['uTile', 'uRing', 'uLod', 'uGrass', 'uExtent', 'uSeed', 'uWindDir', 'uDens', 'uType', 'uH', 'uWL', 'uTP', 'uTrk', 'uTrkO', 'uTrkX', 'uTrkZ', 'uTrkS']) U[n] = gl.getUniformLocation(prog, n);
    lods = RINGS.map((r) => template(r[5], r[6]));
    const tp = []; for (const t of G.TYPES) tp.push(t.h[0], t.h[1], t.w, t.blades, t.lean[0], t.lean[1], t.curl[0], t.curl[1], t.stiff, t.dry, t.heads, t.far, ...t.base, t.row ? t.row[0] : 0, ...t.tip, t.row ? t.row[1] : 0, ...t.dryC, 0, ...t.head, 0);
    gl.useProgram(prog); gl.uniform4fv(U.uTP, new Float32Array(tp)); gl.uniform1i(U.uDens, 18); gl.uniform1i(U.uType, 19); gl.uniform1i(U.uH, 20); gl.uniform1i(U.uWL, 21);
    gl.useProgram(terrainProgram); gl.uniform1i(gl.getUniformLocation(terrainProgram, 'uGrassMap'), 18);
    return true;
  }
  const visible = () => { syncAuto(); return GRASS.show && (GRASS.drawCells || GRASS.cells) > 0 && GRASS.amount > 0; };
  const season = () => { if (window.wetlandLook && window.wetlandLook.grass != null) return window.wetlandLook.grass; const s = window.VegApp && VegApp.state && VegApp.state.settings ? VegApp.state.settings.season : 'summer'; return s === 'autumn' ? 0.55 : s === 'spring' ? -0.2 : 0; };
  // The ground under the grass takes its colour (app.js terrain shader).
  window.grassUniforms = function (program) {
    if (prog === null) init(); if (!prog) return; if (GRASS.key !== terrainKey()) load(); syncGrass();
    gl.activeTexture(gl.TEXTURE18); gl.bindTexture(gl.TEXTURE_2D, T.a); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(gl.getUniformLocation(program, 'uGrassOn'), visible() && !S.bare ? 1 : 0, Math.min(1, GRASS.amount), 0, 0);
  };
  window.drawGrass = function (proj, view, time) {
    if (prog === null) init(); if (!prog || SHADOW.pass) return; if (GRASS.key !== terrainKey()) load();
    if (!visible() || !syncHeights()) { GRASS.drawn = { tiles: 0, clumps: 0, verts: 0, ms: 0 }; return; } syncGrass();
    const t0 = performance.now(), Q = QUALITY[GRASS.quality] || QUALITY.medium, cam = S.camera, vp = mul4(proj, view), g = GRASS.draw || GRASS.grid;
    if (!GRASS.blocks) GRASS.blocks = G.blockMax(g, 8, GRASS.blocks);
    commonUniforms(prog, proj, view, time);
    gl.activeTexture(gl.TEXTURE18); gl.bindTexture(gl.TEXTURE_2D, T.a); gl.activeTexture(gl.TEXTURE19); gl.bindTexture(gl.TEXTURE_2D, T.t);
    gl.activeTexture(gl.TEXTURE20); gl.bindTexture(gl.TEXTURE_2D, T.h); gl.activeTexture(gl.TEXTURE21); gl.bindTexture(gl.TEXTURE_2D, T.w); gl.activeTexture(gl.TEXTURE0);
    const wind = !(window.VegApp && VegApp.state && VegApp.state.settings && VegApp.state.settings.wind === false);
    gl.uniform4f(U.uGrass, GRASS.amount, GRASS.height, wind ? 1 : 0, season()); gl.uniform2f(U.uExtent, S.width, S.depth); gl.uniform1f(U.uSeed, (S.seed || 0) % 9973); gl.uniform2f(U.uWindDir, 0.8, 0.6);
    if (TRK) TRK.setField(gl, U, window.driveTrail ? window.driveTrail() : null, [0, 0, 0], 22);
    const mpp = 2 * Math.tan(rad(35)) / Math.max(1, canvas.height);
    gl.disable(gl.CULL_FACE);
    const B = GRASS.blocks, bm = Math.ceil(NN / 8), cwm = S.width / NN, cdm = S.depth / NN; let tiles = 0, clumps = 0, verts = 0;
    // is any grass painted in this world box?
    const painted = (x0, z0, x1, z1) => { const a = clamp(Math.floor((x0 / S.width + 0.5) * NN / 8), 0, bm - 1), b = clamp(Math.floor((x1 / S.width + 0.5) * NN / 8), 0, bm - 1), c = clamp(Math.floor((z0 / S.depth + 0.5) * NN / 8), 0, bm - 1), e = clamp(Math.floor((z1 / S.depth + 0.5) * NN / 8), 0, bm - 1);
      if ((x1 < -S.width / 2) || (x0 > S.width / 2) || (z1 < -S.depth / 2) || (z0 > S.depth / 2)) return false; for (let j = c; j <= e; j++) for (let i = a; i <= b; i++) if (B[j * bm + i]) return true; return false; };
    // is the box (with the ground's height range and the grass on it) in front of the camera?
    const inView = (x0, z0, x1, z1, y0, y1) => { let o = [0, 0, 0, 0, 0, 0];
      for (let q = 0; q < 8; q++) { const x = q & 1 ? x1 : x0, y = q & 2 ? y1 : y0, z = q & 4 ? z1 : z0, cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (cx < -cw) o[0]++; if (cx > cw) o[1]++; if (cy < -cw) o[2]++; if (cy > cw) o[3]++; if (cz < -cw) o[4]++; if (cz > cw) o[5]++; }
      return !o.some((v) => v === 8); };
    RINGS.forEach((R, li) => {
      const L = lods[li], s = R[0] * Q.cell, fi0 = R[1] * Q.reach, fi1 = R[2] * Q.reach, fo0 = R[3] * Q.reach, fo1 = R[4] * Q.reach, span = TILE * s;
      gl.uniform4f(U.uRing, fi0, fi1, fo0, fo1); gl.uniform4f(U.uLod, L.blades, R[7], li, mpp); gl.bindVertexArray(L.vao);
      const tx0 = Math.floor((cam.x - fo1) / span), tx1 = Math.floor((cam.x + fo1) / span), tz0 = Math.floor((cam.z - fo1) / span), tz1 = Math.floor((cam.z + fo1) / span);
      for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
        const x0 = tx * span, x1 = x0 + span, z0 = tz * span, z1 = z0 + span;
        const nx = clamp(cam.x, x0, x1) - cam.x, nz = clamp(cam.z, z0, z1) - cam.z, fx = Math.max(Math.abs(x0 - cam.x), Math.abs(x1 - cam.x)), fz = Math.max(Math.abs(z0 - cam.z), Math.abs(z1 - cam.z));
        if (Math.hypot(nx, nz) > fo1 || (fi1 > 0 && Math.hypot(fx, fz) < fi0)) continue;
        if (!painted(x0 - cwm, z0 - cdm, x1 + cwm, z1 + cdm)) continue;
        const hs = [heightAt(clamp(x0, -S.width / 2, S.width / 2), clamp(z0, -S.depth / 2, S.depth / 2)), heightAt(clamp(x1, -S.width / 2, S.width / 2), clamp(z0, -S.depth / 2, S.depth / 2)), heightAt(clamp(x0, -S.width / 2, S.width / 2), clamp(z1, -S.depth / 2, S.depth / 2)), heightAt(clamp(x1, -S.width / 2, S.width / 2), clamp(z1, -S.depth / 2, S.depth / 2)), heightAt(clamp((x0 + x1) / 2, -S.width / 2, S.width / 2), clamp((z0 + z1) / 2, -S.depth / 2, S.depth / 2))];
        if (!inView(x0, z0, x1, z1, Math.min(...hs) - 0.5 - span * 0.25, Math.max(...hs) + 1.3 * GRASS.height + span * 0.25)) continue;
        gl.uniform4f(U.uTile, tx * TILE, tz * TILE, s, TILE); gl.drawElementsInstanced(gl.TRIANGLES, L.count, gl.UNSIGNED_SHORT, 0, TILE * TILE);
        tiles++; clumps += TILE * TILE; verts += TILE * TILE * L.verts;
      }
    });
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
    GRASS.drawn = { tiles, clumps, verts, ms: +(performance.now() - t0).toFixed(2) };
  };

  /* ---------------------------------------------------------------- the plan view: grass in its type's colour, by density */
  const planCanvas = document.createElement('canvas'); planCanvas.width = planCanvas.height = NN; let planRev = -1;
  function planDraw(ctx, x, y, w, h, crisp, alpha) {
    if (!GRASS.cells) return;
    if (planRev !== GRASS.rev) { planRev = GRASS.rev; const c = planCanvas.getContext('2d'), im = c.createImageData(NN, NN), g = GRASS.grid, cols = G.TYPES.map((t) => t.plan);
      for (let k = 0; k < NN * NN; k++) { const d = g.d[k]; if (!d) continue; const col = cols[g.t[k]] || cols[0], o = k * 4; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 60 + d * 1.9; }
      c.putImageData(im, 0, 0); }
    ctx.imageSmoothingEnabled = !crisp; ctx.globalAlpha = alpha == null ? 0.8 : alpha; ctx.drawImage(planCanvas, x, y, w, h); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true;
  }

  /* ---------------------------------------------------------------- the grass bar (in the build toolbar, beside the brush) */
  const $g = (id) => document.getElementById(id), rgb = (c) => `rgb(${c.join(',')})`;
  const bar = document.createElement('div'); bar.className = 'bb-bar'; bar.id = 'grassBar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Grass'); bar.hidden = true;
  bar.innerHTML = `<div class="bb-f bb-biome"><span>GRASS</span><div class="bb-pick"><i id="gpSwatch"></i><select id="gpType" aria-label="Grass to paint">${G.TYPES.map((t) => `<option value="${t.key}">${t.label}</option>`).join('')}<option value="erase">Eraser (remove grass)</option></select></div></div>
    <label class="bb-f" title="The grass cover the brush lays down: 100% is a closed sward; a soft brush eases it toward its edge"><span>DENSITY</span><input id="gpDensity" class="range" type="range" min="5" max="100" step="5" /><output id="gpDensityValue"></output></label>
    <div class="bb-f bb-checks"><label title="Roughens the brush outline"><input id="gpNatural" type="checkbox" /> Natural edges</label><label title="Show or hide the grass (painted grass is kept either way)"><input id="gpShow" type="checkbox" /> Show grass</label><label title="Biomes and mapped land classes carry a grass of their own: meadow grass in fields, sedge in marshes and swamps, hair-grass tufts under pine and on barrens"><input id="gpAuto" type="checkbox" /> Grass with biomes</label></div>
    <label class="bb-f" title="All painted grass: how much of it is drawn (0–150%)"><span>AMOUNT</span><input id="gpAmount" class="range" type="range" min="0" max="150" step="5" /><output id="gpAmountValue"></output></label>
    <label class="bb-f" title="All painted grass: its height (40–200%)"><span>HEIGHT</span><input id="gpHeight" class="range" type="range" min="40" max="200" step="5" /><output id="gpHeightValue"></output></label>
    <label class="bb-f" title="How far and how finely the blades are drawn: lower is faster"><span>DETAIL</span><select id="gpQuality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
    <div class="bb-acts"><button type="button" class="hstyle-button" id="gpUndo" title="Undo the last grass stroke (Ctrl+Z)">UNDO</button><button type="button" class="hstyle-button" id="gpRedo" title="Redo (Ctrl+Y)">REDO</button><button type="button" class="hstyle-button" id="gpFill" title="Cover the whole square with this grass">FILL</button><button type="button" class="hstyle-button" id="gpClear" title="Remove all the painted grass">CLEAR</button></div>
    <small class="bb-stats" id="gpStats"></small>`;
  ($g('brushTools') || document.getElementById('app')).append(bar);
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  const slider = (id, v, txt) => { const s = $g(id); s.value = v; setRangeBackground(s); $g(id + 'Value').textContent = txt; };
  function setType(k) {
    if (k !== 'erase' && !typeOf(k)) return; GRASS.type = k; const t = typeOf(k); $g('gpType').value = k; $g('gpType').title = t ? t.note : 'Removes grass.';
    const sw = $g('gpSwatch'); sw.style.background = t ? rgb(t.plan) : ''; sw.classList.toggle('bp-erase', !t); $g('gpDensity').disabled = !t; keepSettings();
  }
  function setDensity(v) { GRASS.density = clamp(Math.round(v * 20) / 20, 0.05, 1); slider('gpDensity', GRASS.density * 100, Math.round(GRASS.density * 100) + '%'); keepSettings(); }
  function setShow(on) { GRASS.show = !!on; $g('gpShow').checked = GRASS.show; keepSettings(); syncToggle(); }
  function setAmount(v) { GRASS.amount = clamp(v, 0, 1.5); slider('gpAmount', Math.round(GRASS.amount * 100), Math.round(GRASS.amount * 100) + '%'); keepSettings(); }
  function setHeight(v) { GRASS.height = clamp(v, 0.4, 2); slider('gpHeight', Math.round(GRASS.height * 100), Math.round(GRASS.height * 100) + '%'); keepSettings(); }
  function setQuality(q) { if (!QUALITY[q]) return; GRASS.quality = q; $g('gpQuality').value = q; keepSettings(); }
  function syncBar() {
    $g('gpUndo').disabled = !GRASS.undo.length; $g('gpRedo').disabled = !GRASS.redo.length; $g('gpClear').disabled = !GRASS.cells;
    const box = $g('gpStats'); if (!GRASS.cells) { box.textContent = 'No grass painted here yet'; box.title = ''; return; }
    const s = G.stats(GRASS.grid, ext()), fmt = (m2) => (m2 >= 1000 ? (m2 / 1e4).toFixed(2) + ' ha' : Math.round(m2) + ' m²');
    const rows = Object.entries(s.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => typeOf(k).label.split(',')[0] + ' ' + fmt(v));
    box.textContent = rows.slice(0, 2).join(' · ') + (rows.length > 2 ? ' · +' + (rows.length - 2) + ' more' : ''); box.title = 'Grass painted on this terrain (cover-weighted):\n' + rows.join('\n');
  }
  $g('gpType').addEventListener('change', (e) => { setType(e.target.value); e.target.blur(); });
  $g('gpDensity').addEventListener('input', (e) => setDensity(+e.target.value / 100));
  $g('gpNatural').addEventListener('change', (e) => { GRASS.natural = e.target.checked; keepSettings(); });
  $g('gpShow').addEventListener('change', (e) => setShow(e.target.checked));
  $g('gpAuto').addEventListener('change', (e) => { GRASS.auto = e.target.checked; keepSettings(); });
  $g('gpAmount').addEventListener('input', (e) => setAmount(+e.target.value / 100));
  $g('gpHeight').addEventListener('input', (e) => setHeight(+e.target.value / 100));
  $g('gpQuality').addEventListener('change', (e) => { setQuality(e.target.value); e.target.blur(); });
  $g('gpUndo').addEventListener('click', undo); $g('gpRedo').addEventListener('click', redo);
  $g('gpFill').addEventListener('click', () => { if (GRASS.type === 'erase') clearAll(); else fillAll(); });
  $g('gpClear').addEventListener('click', () => { if (GRASS.cells && confirm('Remove all the painted grass on this terrain?')) clearAll(); });
  setType(GRASS.type); setDensity(GRASS.density); $g('gpNatural').checked = GRASS.natural; $g('gpShow').checked = GRASS.show; $g('gpAuto').checked = GRASS.auto; setAmount(GRASS.amount); setHeight(GRASS.height); setQuality(GRASS.quality);
  // The bar is out while the grass tool is in hand (paint.js says when the brush changes).
  const syncHidden = () => { bar.hidden = !(typeof PAINT !== 'undefined' && PAINT.active && PAINT.tool === 'grass'); if (!bar.hidden) syncBar(); };
  window.addEventListener('ozone-brush', syncHidden); syncHidden();
  // A switch for the grass in the Vegetation tab, beside the ground vegetation's (the same setting as Show grass).
  let toggle = null;
  { const under = $g('understoreyToggle'), row = under && under.closest('.switch-row'); if (row) { const r = document.createElement('div'); r.className = 'switch-row'; r.innerHTML = '<label for="grassToggle" title="Grass painted with the grass brush (T): shown or hidden; it is kept either way">Painted grass</label><input id="grassToggle" type="checkbox" role="switch" />'; row.after(r); toggle = r.querySelector('input'); toggle.addEventListener('change', () => setShow(toggle.checked)); } }
  function syncToggle() { if (toggle) toggle.checked = GRASS.show; }
  syncToggle();
  load();

  window.GrassPaint = { state: GRASS, core: G, N: NN, TYPES: G.TYPES, begin, to, end, cancel, undo, redo, region, flood, pick, valueAt, fill: fillAll, clear: clearAll, color, planDraw,
    // the terrain's heights and still-water levels as textures (the forest floor's patches stand on them too)
    groundTextures: () => (syncHeights() ? { h: T.h, w: T.w } : null),
    label: () => (erasing() ? 'ERASING GRASS' : 'GRASS · ' + typeOf(GRASS.type).label), setType, setDensity, setShow, setAmount, setHeight, setQuality, load,
    // for scripts and tests: one dab of the brush at a point
    dab: (x, z, type) => { if (type) setType(type); begin(); to(x, z); end(); } };
})();
