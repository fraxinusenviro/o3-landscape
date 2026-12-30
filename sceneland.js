/* OZONE LANDSCAPE — the Scene Editor's ground and water (sceneland.js): shaping the site, digging ponds, drawing streams, the
 * groundwater, and shuffling the lie of the land. Loaded after sceneeditor.js; it draws its options into the editor's panel.
 *
 * NOTHING NEW UNDER IT. The ground is Studio's own design surface (earthworks.js over sculpt.js): every brush stroke is one of its
 * operations, kept per terrain in this browser and in the project file (project.js LEGACY earthworks), replayed from the site the
 * same way every time, and the mesh, walking and placement read it as they read any design. The brushes are sculpt.js's (raise,
 * lower, smooth, flatten; level is flatten to a typed height; roughen is its `noise` dab). A stream is its `channel` operation.
 * The relief (Terrain ▸ Shuffle) is its `relief` operation, kept FIRST in the list, so the swells change under the sculpting,
 * which stays layered on top. Water is water.js's surface: this file gives it levels (window.sceneWaterLevels) — the groundwater,
 * the ponds and the streams — and water.js draws them, keeps vegetation out of them and answers waterDepthAt for the scatter brush.
 *
 * THE SCENE'S OWN SETTINGS, in the project's meta (project.meta.land, VERSION 1 keeps unknown fields):
 *   { gw: metres relative to the baseline surface, or null (no groundwater),
 *     ponds: [{ id, x, z, level }]   a pond dug at x, z, filled to its rim (level null) or to a level of its own (m),
 *     streams: [{ id, pts, width, depth }] }
 * The BASELINE is the site as generated with its relief: the source surface plus the relief operation, before any sculpting.
 * Where the sculpted ground lies below baseline + gw, it fills: each such hollow at one level (the median of its cells').
 *
 * Undo: each stroke, pond, stream, relief and groundwater change is one step of the editor's Undo, with the objects' own.
 * The pure part (OzoneSceneLandCore) is tested in test/sceneland.test.js. */
(function (root, factory) {
  const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneSceneLandCore = M;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (v !== '' && v != null && Number.isFinite(+v) ? +v : d);

  /* ------------------------------------------------------------------------------------------------ the sculpting brushes */
  const SCULPT = [
    { id: 'raise', name: 'Raise', about: 'Build the terrain up where you drag', mode: 'raise' },
    { id: 'lower', name: 'Lower', about: 'Take the terrain down where you drag', mode: 'lower' },
    { id: 'smooth', name: 'Smooth', about: 'Soften bumps and steps', mode: 'smooth' },
    { id: 'flatten', name: 'Flatten', about: 'Level to the height under the brush where the stroke starts', mode: 'flatten' },
    { id: 'level', name: 'Level', about: 'Level to the height typed below', mode: 'flatten' },
    { id: 'noise', name: 'Roughen', about: 'Break the terrain up into small lumps and hollows', mode: 'noise' },
  ];
  const SCULPT_DEF = { brush: 'raise', radius: 6, strength: 40, falloff: 60, level: 20 };
  function normSculpt(o) {
    o = o || {}; const b = SCULPT.some((s) => s.id === o.brush) ? o.brush : SCULPT_DEF.brush;
    return { brush: b, radius: clamp(num(o.radius, SCULPT_DEF.radius), 1, 60), strength: clamp(num(o.strength, SCULPT_DEF.strength), 1, 100), falloff: clamp(num(o.falloff, SCULPT_DEF.falloff), 0, 100), level: num(o.level, SCULPT_DEF.level) };
  }
  /** Earthworks' brush settings (earthworks.js E.P.brush) for one of these. Strength is the depth a pass builds or takes (a few
   *  centimetres to about a metre), or how far smoothing and flattening go each dab. */
  function toEarth(s) {
    const B = normSculpt(s), def = SCULPT.find((x) => x.id === B.brush), k = B.strength / 100;
    return { mode: def.mode, diameter: B.radius * 2, depth: +(0.03 + k * (def.mode === 'noise' ? 0.6 : 0.9)).toFixed(3), strength: Math.round(15 + k * 85), falloff: B.falloff, smoothing: 0, target: B.brush === 'level' ? B.level : null };
  }

  /* ------------------------------------------------------------------------------------------------ the relief */
  const RELIEFS = [
    { id: 'flat', name: 'Flat', about: 'Level ground', amp: 0, size: 140 },
    { id: 'gentle', name: 'Gently rolling', about: 'Low swells, a metre or two', amp: 1.6, size: 160 },
    { id: 'rolling', name: 'Rolling', about: 'Rises and hollows a few metres high', amp: 4, size: 120 },
    { id: 'hilly', name: 'Hilly', about: 'Hills ten metres high', amp: 10, size: 95 },
  ];
  function normRelief(o) { o = o || {}; return { amp: clamp(num(o.amp, 0), 0, 30), size: clamp(num(o.size, 120), 20, 400), seed: (num(o.seed, 1) >>> 0) || 1 }; }
  /** Which preset a relief is (within a little), or '' for one of its own. */
  const reliefName = (r) => { const R = normRelief(r), p = RELIEFS.find((x) => Math.abs(x.amp - R.amp) < 0.05 && (x.amp === 0 || Math.abs(x.size - R.size) < 1)); return p ? p.id : ''; };
  /** The relief as one of sculpt.js's operations over the whole square (its corners, a cell inside). */
  function reliefOp(r, width, depth, cell) {
    const R = normRelief(r), hx = width / 2 - (cell || 1), hz = depth / 2 - (cell || 1);
    return { type: 'relief', pts: [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]], params: { seed: R.seed, amp: R.amp, size: R.size }, visual: true };
  }
  const reliefOf = (ops) => { const o = (ops || []).find((x) => x && x.type === 'relief'); return o ? normRelief(o.params) : null; };
  /** The operations with this relief first (replacing any other), after the landform if there is one; a flat one is dropped altogether. */
  function withRelief(ops, op) { const rest = (ops || []).filter((x) => x && x.type !== 'relief'), forms = rest.filter((x) => x.type === 'form'), others = rest.filter((x) => x.type !== 'form'); return op && op.params && op.params.amp > 0 ? [...forms, op, ...others] : [...forms, ...others]; }
  /** A new seed, not the one given. */
  const reseed = (seed, rand) => { let s; do s = 1 + Math.floor((rand ? rand() : Math.random()) * 999983); while (s === seed); return s; };

  /* ------------------------------------------------------------------------------------------------ the landform, and the templates */
  /* A LANDFORM is sculpt.js's `form` operation over the whole square, kept FIRST in the list, under the relief: an island, a
   * cove, a lake basin, a range, terraces, dunes, a valley. Its heights are metres, so a template gives them as shares of the
   * site's side and they are worked out for the site chosen. The low ground it makes is what the scene's water fills: the
   * groundwater level is measured from the site's own level, which the landform is not part of. */
  const FORM_KINDS = ['island', 'islet', 'cove', 'lake', 'range', 'terraces', 'dunes', 'valley'];
  function normForm(o) { o = o || {}; return FORM_KINDS.includes(o.kind) ? { kind: o.kind, amp: clamp(num(o.amp, 10), 0, 400), depth: clamp(num(o.depth, 0), 0, 120), seed: (num(o.seed, 1) >>> 0) || 1 } : null; }
  function formOp(f, width, depth, cell) {
    const F = normForm(f); if (!F) return null; const hx = width / 2 - (cell || 1), hz = depth / 2 - (cell || 1);
    return { type: 'form', pts: [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]], params: { kind: F.kind, seed: F.seed, amp: F.amp, depth: F.depth, half: Math.max(width, depth) / 2 }, visual: true };
  }
  const formOf = (ops) => { const o = (ops || []).find((x) => x && x.type === 'form'); return o ? normForm(o.params) : null; };
  /** The operations with this landform first (replacing any other); none (null) takes it away. */
  function withForm(ops, op) { const rest = (ops || []).filter((x) => x && x.type !== 'form'); return op ? [op, ...rest] : rest; }
  /**
   * THE TEMPLATES a new scene starts from: each a landform (or none), the relief laid over it, the water, the ground's surface
   * and the light. Everything a template sets is an ordinary setting of the scene, changed afterwards like any other
   * (Ground, Water, Surface, Light), and undone like any other. form.amp and form.depth are shares of the site's side.
   *   gw     the water level, metres from the site's own level (null: dry)
   *   block  drawn as a block model (blockmodel.js): the square cut out of the ground, on a plain backdrop
   */
  const TEMPLATES = [
    { id: 'blank', name: 'Blank site', about: 'Level ground: a clean canvas.', form: null, relief: { amp: 0, size: 140 }, gw: null, ground: 'grass', light: 'noon' },
    { id: 'meadow', name: 'Rolling meadow', about: 'Low grassy swells and hollows.', form: null, relief: { amp: 4, size: 120 }, gw: null, ground: 'grass', light: 'afternoon' },
    { id: 'island', name: 'Island', about: 'Sea, beaches and a high core.', form: { kind: 'island', amp: 0.09, depth: 0.03 }, relief: { amp: 1.2, size: 60 }, gw: -1, ground: 'grass', light: 'noon' },
    { id: 'range', name: 'Mountain range', about: 'Sharp ridges, bare rock and valleys.', form: { kind: 'range', amp: 0.13, depth: 0.03 }, relief: { amp: 1.5, size: 40 }, gw: null, ground: 'rock', light: 'morning' },
    { id: 'terraces', name: 'Terraced rock', about: 'Weathered benches, stepped like quarry faces.', form: { kind: 'terraces', amp: 0.1, depth: 0.02 }, relief: { amp: 0.8, size: 50 }, gw: null, ground: 'heath', light: 'golden' },
    { id: 'dunes', name: 'Dunes', about: 'Wind-laid sand ridges and dry hollows.', form: { kind: 'dunes', amp: 0.035, depth: 0 }, relief: { amp: 0.6, size: 80 }, gw: null, ground: 'sand', light: 'golden' },
    { id: 'cove', name: 'Cliff cove', about: 'A sheltered bay under a cliffed headland.', form: { kind: 'cove', amp: 0.1, depth: 0.035 }, relief: { amp: 1, size: 70 }, gw: -1, ground: 'grass', light: 'afternoon' },
    { id: 'islet', name: 'Wooded islet', about: 'A small rise in a wide shallow.', form: { kind: 'islet', amp: 0.04, depth: 0.025 }, relief: { amp: 0.5, size: 50 }, gw: -0.8, ground: 'moss', light: 'morning' },
    { id: 'lake', name: 'Mountain lake', about: 'Still water in a ring of hills.', form: { kind: 'lake', amp: 0.09, depth: 0.035 }, relief: { amp: 1.2, size: 60 }, gw: -1, ground: 'heath', light: 'blue' },
    { id: 'valley', name: 'Valley', about: 'A flat floor winding between two sides.', form: { kind: 'valley', amp: 0.1, depth: 0.02 }, relief: { amp: 1, size: 70 }, gw: null, ground: 'grass', light: 'afternoon' },
  ];
  const templateOf = (id) => TEMPLATES.find((t) => t.id === id) || null;
  /** A template worked out for a site `size` metres a side and a seed: { form (normForm, metres) or null, relief, gw, ground, light }. */
  function templatePlan(id, size, seed) {
    const t = templateOf(id); if (!t) return null; size = clamp(num(size, 250), 50, 4000); seed = (num(seed, 1) >>> 0) || 1;
    return { id: t.id, form: t.form ? normForm({ kind: t.form.kind, amp: +(t.form.amp * size).toFixed(2), depth: +(t.form.depth * size).toFixed(2), seed }) : null,
      relief: normRelief({ amp: t.relief.amp * Math.min(2, Math.max(0.6, size / 250)), size: t.relief.size, seed: seed + 3 }), gw: t.gw, ground: t.ground, light: t.light };
  }
  /** The ground a plan makes, on an n × n grid over the square, from sculpt.js's own functions (given, so this stays pure):
   *  { n, size, ground: Float32Array (metres from the site's level), water: the level (m) or null, min, max }. */
  function templateGrid(plan, size, n, fns) {
    const g = new Float32Array(n * n), half = size / 2, fp = plan.form ? { ...plan.form, half } : null; let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * size, z = (j / (n - 1) - 0.5) * size;
      const h = (fp ? fns.formAt(x, z, fp) : 0) + (plan.relief.amp > 0 ? fns.reliefAt(x, z, plan.relief) : 0); g[j * n + i] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
    return { n, size, ground: g, water: plan.gw, min: lo, max: hi };
  }

  /* A template's PICTURE: its own ground (templateGrid) drawn as a small block model, seen from the south-east and above, as
   * flat polygons a canvas fills in order (the far ones first): the top a cell at a time, shaded by its slope, the water lying
   * on it, then the two near sides with their soil and beds, and the water cut in section. → { shadow: { x, y, rx, ry },
   * polys: [{ p: [x, y, …], c: [r, g, b], a }] } in a w × h picture. Pure, so the picture IS the landform: no artwork to keep in step. */
  const SURFACE_RGB = { grass: [104, 138, 66], lawn: [112, 150, 70], moss: [88, 124, 62], litter: [122, 100, 70], needles: [128, 96, 62], heath: [134, 128, 88], gravel: [150, 146, 138], sand: [216, 194, 146], mud: [96, 82, 64], lichen: [164, 168, 150], rock: [146, 142, 134], grid: [150, 156, 160] };
  function blockPicture(grid, w, h, ground) {
    const n = grid.n, G = grid.ground, size = grid.size, W = grid.water, wet = W != null, top = SURFACE_RGB[ground] || SURFACE_RGB.grass, polys = [];
    const sx = w * 0.42 / (n - 1), sy = sx * 0.52, sz = w * 0.84 / (size * 1.414) * 1.15, thick = clamp(size * 0.11, 5, 60), base = Math.min(grid.min, wet ? W : Infinity) - thick, cell = size / (n - 1);
    const yTop = -Math.max(grid.max, wet ? W : -Infinity) * sz, yBot = 2 * (n - 1) * sy - base * sz, y0 = (h - (yBot - yTop)) / 2 - yTop, cx = w / 2;
    const X = (i, j) => cx + (i - j) * sx, Y = (i, j, e) => y0 + (i + j) * sy - e * sz, at = (i, j) => G[j * n + i];
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], lit = (c, k) => [clamp(c[0] * k, 0, 255) | 0, clamp(c[1] * k, 0, 255) | 0, clamp(c[2] * k, 0, 255) | 0];
    const ROCK = [138, 134, 126], SAND = [214, 196, 152], BED = [92, 110, 104], WATER = [58, 132, 150], DEEP = [24, 78, 104];
    for (let d = 0; d <= 2 * (n - 2); d++) for (let i = Math.max(0, d - (n - 2)); i <= Math.min(n - 2, d); i++) { const j = d - i;
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1), m = (a + b + c + e) / 4, gx = (b + c - a - e) / (2 * cell), gz = (e + c - a - b) / (2 * cell), slope = Math.hypot(gx, gz);
      let col = mix(top, ROCK, clamp((slope - 0.55) / 0.5, 0, 1)); if (wet) col = mix(SAND, col, clamp((m - W - 0.15) / Math.max(0.8, size * 0.006), 0, 1));
      const under = wet && m < W; if (under) col = mix(col, BED, 0.7);
      polys.push({ p: [X(i, j), Y(i, j, a), X(i + 1, j), Y(i + 1, j, b), X(i + 1, j + 1), Y(i + 1, j + 1, c), X(i, j + 1), Y(i, j + 1, e)], c: lit(col, clamp(0.92 - gx * 0.55 - gz * 0.3, 0.5, 1.22)), a: 1 });
      if (wet && Math.min(a, b, c, e) < W) { const dep = clamp((W - m) / Math.max(2, size * 0.02), 0, 1);
        polys.push({ p: [X(i, j), Y(i, j, Math.max(a, W)), X(i + 1, j), Y(i + 1, j, Math.max(b, W)), X(i + 1, j + 1), Y(i + 1, j + 1, Math.max(c, W)), X(i, j + 1), Y(i, j + 1, Math.max(e, W))], c: lit(mix(WATER, DEEP, dep), 1), a: under ? 0.62 + 0.3 * dep : 0.35 }); } }
    // the near sides: the south (j = n − 1), seen on the left, and the east (i = n − 1), on the right and in less light
    const beds = [[66, 52, 38], [140, 110, 76], [128, 122, 112], [156, 148, 134], [116, 110, 102], [146, 138, 122]], hum = clamp(size * 0.004, 0.4, 3), sub = hum + clamp(size * 0.012, 1.2, 9), bedT = clamp(size * 0.014, 1.6, 12);
    const column = (ia, ja, ib, jb, k) => { const ea = at(ia, ja), eb = at(ib, jb), quad = (ua, ub, la, lb, c, al) => { if (ua - la < 1e-3 && ub - lb < 1e-3) return; polys.push({ p: [X(ia, ja), Y(ia, ja, ua), X(ib, jb), Y(ib, jb, ub), X(ib, jb), Y(ib, jb, lb), X(ia, ja), Y(ia, ja, la)], c: lit(c, k), a: al == null ? 1 : al }); };
      quad(ea, eb, Math.max(base, ea - hum), Math.max(base, eb - hum), beds[0]); quad(Math.max(base, ea - hum), Math.max(base, eb - hum), Math.max(base, ea - sub), Math.max(base, eb - sub), beds[1]);
      const rockTop = Math.max(ea, eb) - sub; for (let q = Math.floor(base / bedT); q * bedT < rockTop; q++) { const lo = Math.max(base, q * bedT), hi = (q + 1) * bedT; quad(Math.max(lo, Math.min(hi, ea - sub)), Math.max(lo, Math.min(hi, eb - sub)), Math.min(lo, Math.max(base, ea - sub)), Math.min(lo, Math.max(base, eb - sub)), beds[2 + (((q % 4) + 4) % 4)]); }
      if (wet && (ea < W || eb < W)) quad(Math.max(ea, W), Math.max(eb, W), ea, eb, DEEP, 0.72); };
    for (let i = 0; i < n - 1; i++) column(i, n - 1, i + 1, n - 1, 0.86); for (let j = n - 2; j >= 0; j--) column(n - 1, j + 1, n - 1, j, 0.66);
    return { shadow: { x: cx, y: y0 + (n - 1) * sy - base * sz + sy * 2, rx: (n - 1) * sx * 1.02, ry: (n - 1) * sy * 1.05 }, polys };
  }

  /* ------------------------------------------------------------------------------------------------ the scene's water */
  const GW_RANGE = { min: -6, max: 2, step: 0.1 };
  function normLand(o) {
    o = o && typeof o === 'object' ? o : {}; const gw = o.gw == null || o.gw === '' ? null : clamp(num(o.gw, 0), GW_RANGE.min, GW_RANGE.max);
    const ponds = (Array.isArray(o.ponds) ? o.ponds : []).filter((p) => p && Number.isFinite(+p.x) && Number.isFinite(+p.z)).slice(0, 64).map((p, i) => ({ id: String(p.id || 'p' + (i + 1)), x: +p.x, z: +p.z, level: p.level == null || p.level === '' || !Number.isFinite(+p.level) ? null : +p.level }));
    const streams = (Array.isArray(o.streams) ? o.streams : []).filter((s) => s && Array.isArray(s.pts) && s.pts.length > 1).slice(0, 32).map((s, i) => ({ id: String(s.id || 's' + (i + 1)), pts: s.pts.filter((q) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).map((q) => [+q[0], +q[1]]), width: clamp(num(s.width, 1.5), 0.3, 20), depth: clamp(num(s.depth, 0.6), 0.1, 5) })).filter((s) => s.pts.length > 1);
    return { gw, ponds, streams };
  }
  const isEmpty = (L) => !L || (L.gw == null && !L.ponds.length && !L.streams.length);
  const newId = (list, pre) => { const used = new Set((list || []).map((x) => x.id)); let i = (list || []).length + 1; while (used.has(pre + i)) i++; return pre + i; };

  /** A binary heap of cells by height (lowest first). */
  function heap() { let k = new Float64Array(256), v = new Int32Array(256), n = 0;
    return { get size() { return n; }, push(key, val) { if (n === k.length) { const K = new Float64Array(n * 2), V = new Int32Array(n * 2); K.set(k); V.set(v); k = K; v = V; } let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; },
      pop() { const out = v[0], key = k[--n], val = v[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; return out; } };
  }
  /** How high water can stand in the hollow at cell `seed` before it spills: grow from it, lowest ground first; the first time the
   *  ground grown into is lower than the highest so far, the water has gone over a rim — that rim is the level. The square's edge,
   *  or `maxCells`, also ends it (the level reached then). → the level (m). */
  function spillLevel(ground, n, seed, maxCells) {
    const H = heap(), seen = new Uint8Array(n * n), lim = maxCells || Math.floor(n * n * 0.35); let lvl = -Infinity, count = 0;
    H.push(ground[seed], seed); seen[seed] = 1;
    while (H.size) {
      const k = H.pop(), h = ground[k]; if (h < lvl - 1e-4) return lvl; if (h > lvl) lvl = h; if (++count > lim) return lvl;
      const i = k % n, j = (k / n) | 0; if (i === 0 || j === 0 || i === n - 1 || j === n - 1) return lvl;
      for (const m of [k - 1, k + 1, k - n, k + n]) if (!seen[m]) { seen[m] = 1; H.push(ground[m], m); }
    }
    return lvl;
  }
  /** Down from cell k to the bottom of its hollow (the lowest of its neighbours, while lower). */
  function bottom(ground, n, k) {
    for (let step = 0; step < 4 * n; step++) { const i = k % n, j = (k / n) | 0; let best = k;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const m = jj * n + ii; if (ground[m] < ground[best] - 1e-5) best = m; }
      if (best === k) return k; k = best; }
    return k;
  }
  /** Spread water from `seed` over the cells below `L`, 4-connected. → the cells. */
  function floodFrom(ground, n, seed, L, max) {
    const out = [], seen = new Uint8Array(n * n), st = [seed], lim = max || n * n; if (!(ground[seed] < L)) return out; seen[seed] = 1;
    while (st.length && out.length < lim) { const k = st.pop(); out.push(k); const i = k % n, j = (k / n) | 0;
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (!seen[m] && ground[m] < L) { seen[m] = 1; st.push(m); } } }
    return out;
  }
  /**
   * The levels of the scene's water on an n × n grid (cell centres at xOf(i), zOf(j)).
   *   ground   Float32Array: the ground now (sculpted), true heights
   *   base     Float32Array or null: the baseline surface (the site with its relief, before sculpting)
   *   land     normLand(): gw, ponds, streams
   * → { level: Float32Array (NaN where dry), pond: [{ id, level, auto, cells }], gwCells }
   * Groundwater: every connected patch where the ground lies below baseline + gw holds water at one level, the median of
   * baseline + gw over the patch. A pond: from the cell under it, to its own level or (null) just under its rim. A stream: the
   * cells within its half-width (plus the 2.5 : 1 banks up to its water) of the line, at the bed below the line plus 60 % of its depth (the bed is sampled from `ground`).
   */
  /** A stream's course as clicked → a smooth curve through every click (Catmull-Rom), sampled about every `step` metres, so
   *  the channel and its water bend rather than turn sharp corners at the clicks. Two points stay a straight line. */
  function smoothCourse(pts, step) {
    const P = (pts || []).filter((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1])); if (P.length < 3) return P.map((q) => [q[0], q[1]]);
    step = Math.max(0.25, step || 1.5); let total = 0; for (let i = 1; i < P.length; i++) total += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    step = Math.max(step, total / 400); const out = [[P[0][0], P[0][1]]];
    for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)], k = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let s = 1; s <= k; s++) { const t = s / k, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
        out.push([+f(p0[0], p1[0], p2[0], p3[0]).toFixed(2), +f(p0[1], p1[1], p2[1], p3[1]).toFixed(2)]); } }
    return out;
  }
  function waterGrid(o) {
    const n = o.n, G = o.ground, B = o.base, L = normLand(o.land), out = new Float32Array(n * n).fill(NaN), xOf = o.xOf, zOf = o.zOf, cell = o.cell || 1;
    const raise = (k, v) => { if (!(out[k] >= v)) out[k] = v; };
    let gwCells = 0;
    if (L.gw != null && B) {
      const want = new Float32Array(n * n), cand = new Uint8Array(n * n), seen = new Uint8Array(n * n);
      for (let k = 0; k < n * n; k++) { want[k] = B[k] + L.gw; if (G[k] < want[k] - 0.02) cand[k] = 1; }
      for (let k0 = 0; k0 < n * n; k0++) { if (!cand[k0] || seen[k0]) continue; const cells = [], st = [k0]; seen[k0] = 1;
        while (st.length) { const k = st.pop(); cells.push(k); const i = k % n, j = (k / n) | 0; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (cand[m] && !seen[m]) { seen[m] = 1; st.push(m); } } }
        if (cells.length < 2) continue; const lv = cells.map((k) => want[k]).sort((a, b) => a - b)[Math.floor(cells.length / 2)];
        for (const k of cells) if (G[k] < lv) { raise(k, lv); gwCells++; } }
    }
    const pond = [];
    for (const p of L.ponds) {
      const i = clamp(Math.round(o.iOf(p.x)), 0, n - 1), j = clamp(Math.round(o.jOf(p.z)), 0, n - 1), seed = bottom(G, n, j * n + i), auto = +(spillLevel(G, n, seed) - 0.08).toFixed(2), lv = p.level != null ? p.level : auto;
      const cells = floodFrom(G, n, seed, lv, Math.floor(n * n * 0.5)); for (const k of cells) raise(k, lv); pond.push({ id: p.id, level: lv, auto, cells: cells.length });
    }
    for (const s of L.streams) {
      const half = Math.max(s.width / 2 + s.depth * 0.6 * 2.5 + cell * 0.5, cell * 0.75), pts = s.pts, wl = pts.map((q) => o.groundAt(q[0], q[1]) + s.depth * 0.6);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
      for (let j = 0; j < n; j++) { const z = zOf(j); if (z < z0 - half || z > z1 + half) continue;
        for (let i = 0; i < n; i++) { const x = xOf(i); if (x < x0 - half || x > x1 + half) continue; let best = Infinity, lv = NaN;
          for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q], dx = b[0] - a[0], dz = b[1] - a[1], ll = dx * dx + dz * dz, t = ll > 0 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / ll, 0, 1) : 0, d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
            if (d < best) { best = d; lv = wl[q - 1] + (wl[q] - wl[q - 1]) * t; } }
          const k = j * n + i; if (best <= half && G[k] < lv) raise(k, lv); } }
    }
    // A margin round every wet patch: the dry cells next to it (two deep) carry the patch's level too, but only where the ground
    // stands at or above it, so no new water is made. water.js draws its surface only where the mask is set and cuts it where
    // the ground rises through it, so the shore then follows the ground's smooth contour rather than the cells' square edges
    // (a stream drawn across the grid no longer ends on a stair-step).
    for (let pass = 0; pass < 2; pass++) { const src = out.slice();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (src[k] === src[k]) continue; let best = NaN;
        for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { if (a < 0 || b < 0 || a >= n || b >= n) continue; const v = src[b * n + a]; if (v === v && G[k] >= v && !(best >= v)) best = v; }
        if (best === best) out[k] = best; } }
    return { level: out, pond, gwCells };
  }

  return { SCULPT, SCULPT_DEF, normSculpt, toEarth, RELIEFS, normRelief, reliefName, reliefOp, reliefOf, withRelief, reseed, FORM_KINDS, normForm, formOp, formOf, withForm, TEMPLATES, templateOf, templatePlan, templateGrid, SURFACE_RGB, blockPicture, GW_RANGE, normLand, isEmpty, newId, bottom, spillLevel, floodFrom, smoothCourse, waterGrid };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSceneLandCore && window.OzoneSceneEditor && !document.documentElement.dataset.kiosk && !window.OZONE_GAME) (function () {
  'use strict';
  const C = window.OzoneSceneLandCore, SE = () => window.OzoneSceneEditor, EW = () => window.Earthworks || null, SC = () => window.HRDEMSculpt || null, PJ = () => window.Project || null;
  const $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = (m) => (typeof showToast === 'function' ? showToast(m) : console.log(m));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  const KEY = 'ozone.sceneLand', kept = (() => { try { return JSON.parse(lsGet(KEY) || '{}') || {}; } catch (e) { return {}; } })();
  const L = { tool: null, sculpt: C.normSculpt(kept.sculpt), water: { mode: kept.waterMode === 'stream' ? 'stream' : 'pond', radius: clamp(+kept.pondRadius || 6, 2, 30), depth: clamp(+kept.pondDepth || 1.6, 0.3, 6), width: clamp(+kept.streamWidth || 1.5, 0.3, 12), sdepth: clamp(+kept.streamDepth || 0.6, 0.1, 3) },
    draft: [], hist: [], redo: [], pre: null, pending: null, waterT: 0, seatT: 0, info: null, baseRev: -1, base: null, box: null };
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  const keep = () => lsSet(KEY, JSON.stringify({ sculpt: L.sculpt, waterMode: L.water.mode, pondRadius: L.water.radius, pondDepth: L.water.depth, streamWidth: L.water.width, streamDepth: L.water.sdepth }));

  /* ---------------------------------------------------------------- the scene's land settings (project.meta.land) */
  const project = () => { const P = PJ(); return P && P.current ? P.current() : null; };
  const land = () => { const p = project(); return C.normLand(p && p.meta && p.meta.land); };
  function setLand(v) { const P = PJ(), p = project(); if (!p) return; const n = C.normLand(v); p.meta = { ...(p.meta || {}), land: n }; if (C.isEmpty(n)) delete p.meta.land; if (P.touch) P.touch(); }
  const opsNow = () => { const E = EW(); return E && E.state ? E.state.ops : []; };

  /* ---------------------------------------------------------------- undo: the ground's operations and the land settings together */
  const snap = () => ({ ops: opsNow(), land: JSON.stringify(land()) });
  function record(before, label) { L.hist.push({ ...before, label }); if (L.hist.length > 60) L.hist.shift(); L.redo.length = 0; window.dispatchEvent(new CustomEvent('ozone-land', { detail: 'history' })); }
  function restore(s) {
    const E = EW(); if (E && s.ops !== opsNow()) { E.setOps(s.ops); E.state.undo.pop(); } // its own undo is this one
    setLand(JSON.parse(s.land)); changed(true);
  }
  function undo() { const s = L.hist.pop(); if (!s) return false; L.redo.push({ ...snap(), label: s.label }); restore(s); toast('Undone: ' + s.label); return true; }
  function redo() { const s = L.redo.pop(); if (!s) return false; L.hist.push({ ...snap(), label: s.label }); restore(s); toast('Redone: ' + s.label); return true; }

  /* ---------------------------------------------------------------- after a change: the water, and the objects on the new ground */
  function changed(ground) {
    clearTimeout(L.waterT); L.waterT = setTimeout(refreshWater, ground ? 250 : 60);
    if (ground) { clearTimeout(L.seatT); reseat(); L.seatT = setTimeout(reseat, 1400); }
    if (L.box && !L.box.hidden) render(L.box);
  }
  function reseat() {
    try { if (typeof afterPlacing === 'function') afterPlacing(); if (window.VegApp && VegApp.refreshEdits) VegApp.refreshEdits(); } catch (e) { console.warn('[scene land] reseat', e); }
    window.dispatchEvent(new Event('ozone-placed'));
  }
  function refreshWater() { L.baseRev = -1; if (typeof window.waterSurfaceChanged === 'function') { try { window.waterSurfaceChanged(); } catch (e) { console.warn('[scene land] water', e); } } if (L.box && !L.box.hidden) render(L.box); }

  /* ---------------------------------------------------------------- the levels water.js draws */
  // The baseline: the source surface with the relief alone replayed on it (kept until the operations change).
  function baseline() {
    const E = EW(), S2 = SC(); if (!E || !E.state || !E.state.G || !S2) return null; const st = E.state; if (L.baseRev === st.rev && L.base) return L.base;
    const rel = st.ops.filter((o) => o.type === 'relief'); L.base = rel.length ? S2.replay(st.G, st.source, rel, E.ctx ? E.ctx() : {}).values : st.source; L.baseRev = st.rev; return L.base;
  }
  window.sceneWaterLevels = function (level, kind, mask, n, xOf, zOf) {
    const Ld = land(); if (C.isEmpty(Ld) || typeof rawHeightAt !== 'function') { L.info = null; return; }
    const ground = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ground[j * n + i] = rawHeightAt(xOf(i), zOf(j));
    let base = null; if (Ld.gw != null) { const b = baseline(), E = EW(); base = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) base[j * n + i] = b && E.state.G ? SC().sample(E.state.G, b, xOf(i), zOf(j)) : ground[j * n + i]; }
    const r = C.waterGrid({ n, ground, base, land: Ld, xOf, zOf, iOf: (x) => (x / S.width + 0.5) * (n - 1), jOf: (z) => (z / S.depth + 0.5) * (n - 1), groundAt: (x, z) => rawHeightAt(x, z), cell: S.width / (n - 1) });
    for (let k = 0; k < n * n; k++) { const v = r.level[k]; if (!(v === v)) continue; if (!(level[k] >= v)) { level[k] = v; kind[k] = 0; } mask[k] = 1; }
    L.info = r;
  };

  /* ---------------------------------------------------------------- the tools: Terrain (sculpt) and Water */
  const usable = () => { const E = EW(); return !!(E && E.state && SC() && typeof S !== 'undefined'); };
  function begin(tool) {
    if (!usable()) { toast('Shaping the terrain needs Studio’s earthworks, which did not load'); return false; }
    L.tool = tool; const E = EW(); L.draft = [];
    if (tool === 'water' && L.water.mode === 'stream') { if (E.state.open) E.show(false); }
    else { if (!(E.state.open && E.state.free)) E.freeSculpt(true); if (E.isClean && !E.isClean()) E.clean(true); applyBrush(); }
    return true;
  }
  function end() { const E = EW(); L.tool = null; L.draft = []; if (E && E.state && E.state.open) { if (E.isClean && E.isClean()) E.clean(false); E.show(false); } }
  function applyBrush() {
    const E = EW(); if (!E || !E.state) return; const P = E.state.P.brush || (E.state.P.brush = {});
    if (L.tool === 'water') Object.assign(P, { mode: 'lower', diameter: L.water.radius * 2, depth: +(L.water.depth * 0.22).toFixed(3), strength: 60, falloff: 75, smoothing: 30, target: null });
    else Object.assign(P, C.toEarth(L.sculpt));
  }
  // A stroke is committed by earthworks.js when the pointer lifts (its own listener, before this one): one step here.
  const world = () => (typeof canvas !== 'undefined' ? canvas : $('world'));
  function onDown(e) {
    if (!L.tool || !SE() || !SE().active()) return;
    if (L.tool === 'water' && L.water.mode === 'stream') { if (e.button !== 0 || e.altKey) return; const g = groundOf(e); if (!g) return; e.stopImmediatePropagation(); e.preventDefault(); L.draft.push([+g[0].toFixed(2), +g[1].toFixed(2)]); if (L.box) render(L.box); drawDraft(); return; }
    if (e.button === 0) { applyBrush(); L.pre = snap(); }
  }
  function onUp() {
    const pre = L.pre; L.pre = null; if (!pre || pre.ops === opsNow()) return;
    if (L.tool === 'water') { // a pond: where the stroke went, filled to its rim
      const ops = opsNow(), op = ops[ops.length - 1], pts = op && op.pts ? op.pts : []; if (pts.length) { let x = 0, z = 0, lo = Infinity, at = pts[0]; for (const q of pts) { x += q[0]; z += q[1]; const h = rawHeightAt(q[0], q[1]); if (h < lo) { lo = h; at = q; } }
        const Ld = land(), near = Ld.ponds.find((q) => Math.hypot(q.x - at[0], q.z - at[1]) < L.water.radius * 1.5); // dug again: the same pond, deeper or wider
        if (!near) { Ld.ponds.push({ id: C.newId(Ld.ponds, 'p'), x: +at[0].toFixed(2), z: +at[1].toFixed(2), level: null }); setLand(Ld); } }
      record(pre, 'Dig a pond');
    } else record(pre, (C.SCULPT.find((b) => b.id === L.sculpt.brush) || { name: 'Sculpt' }).name);
    changed(true);
  }
  function groundOf(e) { const c = world(), r = c.getBoundingClientRect(); return typeof groundAt === 'function' ? groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2) : null; }
  function installPointer() { const c = world(); if (!c || installPointer.done) return; installPointer.done = true; c.addEventListener('pointerdown', onDown, true); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', () => { L.pre = null; });
    c.addEventListener('dblclick', (e) => { if (L.tool === 'water' && L.water.mode === 'stream' && L.draft.length > 1) { e.stopImmediatePropagation(); e.preventDefault(); finishStream(); } }, true); }
  installPointer();

  /* ---------------------------------------------------------------- streams: points clicked on the ground, then a channel cut along them */
  // The stream being drawn shows on the view (sceneobjects.js's marker layer asks for it each frame): the clicked points,
  // numbered, the last one lime, and the smooth curve the channel will be cut along.
  window.sceneDraftCourse = () => (L.tool === 'water' && L.water.mode === 'stream' && L.draft.length ? { pts: L.draft, curve: L.draft.length > 2 ? C.smoothCourse(L.draft, 1.5) : L.draft } : null);
  function drawDraft() { /* drawn each frame by the marker layer, from window.sceneDraftCourse */ }
  function finishStream() {
    const clicks = L.draft.length, pts = C.smoothCourse(L.draft, 1.5); L.draft = []; if (pts.length < 2) { toast('A stream needs two points or more: click along its course'); return false; }
    const E = EW(); if (!usable()) return false; const pre = snap(), w = L.water.width, d = L.water.sdepth;
    const op = { type: 'channel', pts, params: { shape: 'trapezoid', width: w, widthEnd: null, profile: 'depth', depth: d, gradePct: 1, zStart: null, zEnd: null, fall: true, leftHV: 2.5, rightHV: 2.5, tieLimit: 30 }, visual: true };
    const S2 = SC(); if (E.bind) E.bind(); const errs = S2.validate(E.state.G, op); if (errs.length) { toast(errs[0]); return false; }
    E.setOps(E.state.ops.concat([op])); E.state.undo.pop();
    const Ld = land(); Ld.streams.push({ id: C.newId(Ld.streams, 's'), pts, width: w, depth: d }); setLand(Ld); record(pre, 'Draw a stream'); changed(true); toast('A stream along ' + clicks + ' points · its water stands 60 % of its depth'); return true;
  }

  /* ---------------------------------------------------------------- groundwater and the ponds' levels */
  function setGroundwater(v, final) {
    if (!L.pending) L.pending = snap(); const Ld = land(); Ld.gw = v == null ? null : +v; setLand(Ld); changed(false);
    if (final !== false) { const pre = L.pending; L.pending = null; if (pre.land !== JSON.stringify(land())) record(pre, v == null ? 'Groundwater off' : 'Groundwater ' + (v >= 0 ? '+' : '') + (+v).toFixed(1) + ' m'); }
  }
  function setPondLevel(id, v, final) {
    if (!L.pending) L.pending = snap(); const Ld = land(), p = Ld.ponds.find((x) => x.id === id); if (!p) return; p.level = v == null ? null : +v; setLand(Ld); changed(false);
    if (final !== false) { const pre = L.pending; L.pending = null; if (pre.land !== JSON.stringify(land())) record(pre, 'Pond level'); }
  }
  function removeWater(kind, id) { const pre = snap(), Ld = land(); Ld[kind] = Ld[kind].filter((x) => x.id !== id); setLand(Ld); record(pre, kind === 'ponds' ? 'Remove a pond' : 'Remove a stream'); changed(false); }

  /* ---------------------------------------------------------------- the relief: Terrain ▸ Shuffle */
  function relief() { return C.reliefOf(opsNow()) || { amp: 0, size: 120, seed: 1 }; }
  function setRelief(r, label) {
    if (!usable()) { toast('The relief needs Studio’s earthworks, which did not load'); return false; } const E = EW(); if (E.bind) E.bind(); const pre = snap(), R = C.normRelief({ ...relief(), ...r });
    const op = C.reliefOp(R, S.width, S.depth, E.state.G ? Math.max(E.state.G.cx, E.state.G.cz) : 1), next = C.withRelief(opsNow(), op);
    if (JSON.stringify(next.map((o) => o.params)) === JSON.stringify(opsNow().map((o) => o.params))) return false;
    E.setOps(next); E.state.undo.pop(); record(pre, label || 'Relief'); changed(true); return true;
  }
  const shuffle = () => { const R = relief(); return setRelief({ seed: C.reseed(R.seed), amp: R.amp > 0 ? R.amp : 1.6, size: R.amp > 0 ? R.size : 160 }, 'Shuffle the relief'); };

  /* ---------------------------------------------------------------- the landform, and a template laid on the site */
  const form = () => C.formOf(opsNow());
  const cellNow = () => { const E = EW(); return E && E.state && E.state.G ? Math.max(E.state.G.cx, E.state.G.cz) : 1; };
  /** The landform under the scene: { kind, amp, depth, seed } (metres), or null for none. One undo step. */
  function setForm(f, label) {
    if (!usable()) { toast('The landform needs Studio’s earthworks, which did not load'); return false; } const E = EW(); if (E.bind) E.bind(); const pre = snap();
    const next = C.withForm(opsNow(), f ? C.formOp({ ...(form() || {}), ...f }, S.width, S.depth, cellNow()) : null);
    if (JSON.stringify(next.map((o) => [o.type, o.params])) === JSON.stringify(opsNow().map((o) => [o.type, o.params]))) return false;
    E.setOps(next); E.state.undo.pop(); record(pre, label || 'Landform'); changed(true); return true;
  }
  /** Another seed for the landform there is (Terrain ▸ Shuffle the landform). */
  const shuffleForm = () => { const F = form(); return F ? setForm({ seed: C.reseed(F.seed) }, 'Shuffle the landform') : false; };
  /** Lay a template (C.TEMPLATES) on the site that is open: its landform, relief and water, in one undo step. What was sculpted
   *  stays, layered on top. → the plan (C.templatePlan), whose ground and light sceneeditor.js then sets, or null. */
  function applyTemplate(id, seed) {
    if (!usable()) { toast('A template needs Studio’s earthworks, which did not load'); return null; } const t = C.templateOf(id); if (!t) return null;
    const E = EW(); if (E.bind) E.bind(); const pre = snap(), plan = C.templatePlan(id, Math.max(S.width, S.depth), seed || C.reseed(0)), cell = cellNow();
    const next = C.withRelief(C.withForm(opsNow(), plan.form ? C.formOp(plan.form, S.width, S.depth, cell) : null), C.reliefOp(plan.relief, S.width, S.depth, cell));
    E.setOps(next); E.state.undo.pop(); const Ld = land(); Ld.gw = plan.gw; setLand(Ld); record(pre, 'Template: ' + t.name); changed(true); return plan;
  }

  /* ---------------------------------------------------------------- the panel (sceneeditor.js #ozseOpts) */
  const rng = (label, key, min, max, step, val, unit, title) => `<label class="ozse-opt" title="${esc(title || '')}"><span>${label}</span><input type="range" data-l="${key}" min="${min}" max="${max}" step="${step}" value="${val}" /><output>${val}${unit || ''}</output></label>`;
  function render(box) {
    L.box = box; if (!L.tool) return;
    if (L.tool === 'sculpt') {
      const B = L.sculpt;
      box.innerHTML = `<div class="ozse-opts-h"><b>TERRAIN</b><small>drag on the terrain · one undo step a stroke · objects stay on the terrain</small></div>
        <div class="ozse-seg" role="radiogroup" aria-label="Brush">${C.SCULPT.map((s) => `<button type="button" role="radio" aria-checked="${s.id === B.brush}" class="${s.id === B.brush ? 'on' : ''}" data-lb="${s.id}" title="${esc(s.about)}">${esc(s.name)}</button>`).join('')}</div>`
        + rng('Radius', 'radius', 1, 60, 0.5, B.radius, ' m', 'The brush’s radius') + rng('Strength', 'strength', 1, 100, 1, B.strength, ' %', 'How much a pass changes the terrain') + rng('Falloff', 'falloff', 0, 100, 5, B.falloff, ' %', 'How softly the brush’s edge blends')
        + (B.brush === 'level' ? `<label class="ozse-opt two"><span>Level to</span><input type="number" data-l="level" step="0.1" value="${B.level}" /><em>m</em><button type="button" class="ozse-mini" data-la="here" title="The height of the terrain at the middle of the view">Here</button></label>` : '');
      return;
    }
    const W = L.water, Ld = land(), info = L.info, gwOn = Ld.gw != null;
    const pondRows = Ld.ponds.map((p, i) => { const r = info && info.pond.find((x) => x.id === p.id), lv = p.level != null ? p.level : r ? r.auto : null;
      return `<div class="ozse-wrow"><b>Pond ${i + 1}</b><small>${r ? r.cells ? Math.round(r.cells * Math.pow(S.width / ((typeof WATER !== 'undefined' && WATER.n) || 256), 2)) + ' m²' : 'dry' : ''}</small><input type="number" step="0.05" data-pond="${esc(p.id)}" value="${lv != null ? lv.toFixed(2) : ''}" title="Its water level, m (empty: just under its rim)" aria-label="Pond ${i + 1} water level" /><button type="button" class="ozse-mini" data-pond-auto="${esc(p.id)}" title="Fill to the rim"${p.level == null ? ' disabled' : ''}>Rim</button><button type="button" class="ozse-mini" data-rm="ponds:${esc(p.id)}" title="Remove the pond’s water (the hollow stays)">×</button></div>`; }).join('');
    const streamRows = Ld.streams.map((s, i) => `<div class="ozse-wrow"><b>Stream ${i + 1}</b><small>${s.width} m wide</small><button type="button" class="ozse-mini" data-rm="streams:${esc(s.id)}" title="Remove the stream’s water (the channel stays: Undo takes it back)">×</button></div>`).join('');
    box.innerHTML = `<div class="ozse-opts-h"><b>WATER</b><small>${W.mode === 'stream' ? 'click along the course · double-click or Finish' : 'drag to dig · it fills to its rim'}</small></div>
      <div class="ozse-seg" role="radiogroup" aria-label="Water tool"><button type="button" role="radio" aria-checked="${W.mode === 'pond'}" class="${W.mode === 'pond' ? 'on' : ''}" data-lw="pond">Dig a pond</button><button type="button" role="radio" aria-checked="${W.mode === 'stream'}" class="${W.mode === 'stream' ? 'on' : ''}" data-lw="stream">Draw a stream</button></div>`
      + (W.mode === 'pond' ? rng('Radius', 'pradius', 2, 30, 0.5, W.radius, ' m') + rng('Depth', 'pdepth', 0.3, 6, 0.1, W.depth, ' m', 'About how deep a stroke digs')
        : rng('Width', 'swidth', 0.3, 12, 0.1, W.width, ' m') + rng('Depth', 'sdepth', 0.1, 3, 0.05, W.sdepth, ' m') + `<div class="ozse-wacts"><span>${L.draft.length} point${L.draft.length === 1 ? '' : 's'}</span><button type="button" class="ozh-btn" data-la="finish"${L.draft.length < 2 ? ' disabled' : ''}>Finish stream</button><button type="button" class="ozh-btn ghost" data-la="clear"${L.draft.length ? '' : ' disabled'}>Clear</button></div>`)
      + `<div class="ozse-opts-sub"><label class="ozse-opt check"><input type="checkbox" data-l="gwon"${gwOn ? ' checked' : ''} /> Groundwater</label>${gwOn ? rng('Level', 'gw', C.GW_RANGE.min, C.GW_RANGE.max, C.GW_RANGE.step, Ld.gw, ' m', 'Relative to the site’s own surface: every hollow below it fills') : '<small class="ozse-note">Off: only dug ponds and streams hold water</small>'}${gwOn && info ? `<small class="ozse-note">${info.gwCells ? 'Hollows below it hold water' : 'No ground lies below it yet: dig, or raise the level'}</small>` : ''}</div>`
      + (pondRows || streamRows ? `<div class="ozse-opts-sub">${pondRows}${streamRows}</div>` : '');
  }
  function onInput(e, final) {
    const t = e.target, k = t.dataset.l; if (t.dataset.pond) { const v = t.value === '' ? null : +t.value; if (final) setPondLevel(t.dataset.pond, v); return; }
    if (!k) return; const v = t.type === 'checkbox' ? t.checked : +t.value, out = t.parentNode.querySelector('output');
    if (k === 'radius' || k === 'strength' || k === 'falloff' || k === 'level') { L.sculpt = C.normSculpt({ ...L.sculpt, [k]: v }); if (out) out.textContent = L.sculpt[k] + (k === 'radius' ? ' m' : ' %'); keep(); applyBrush(); return; }
    if (k === 'pradius' || k === 'pdepth' || k === 'swidth' || k === 'sdepth') { const m = { pradius: 'radius', pdepth: 'depth', swidth: 'width', sdepth: 'sdepth' }[k]; L.water[m] = v; if (out) out.textContent = v + ' m'; keep(); applyBrush(); return; }
    if (k === 'gwon') { if (final) { setGroundwater(v ? -0.5 : null); render(L.box); } return; }
    if (k === 'gw') { if (out) out.textContent = (+v).toFixed(1) + ' m'; setGroundwater(v, !!final); }
  }
  function onClick(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; e.stopPropagation();
    if (b.dataset.lb) { L.sculpt = C.normSculpt({ ...L.sculpt, brush: b.dataset.lb }); keep(); applyBrush(); render(L.box); return; }
    if (b.dataset.lw) { L.water.mode = b.dataset.lw; keep(); begin('water'); render(L.box); return; }
    if (b.dataset.pondAuto) { setPondLevel(b.dataset.pondAuto, null); return; }
    if (b.dataset.rm) { const [kind, id] = b.dataset.rm.split(':'); removeWater(kind, id); return; }
    const a = b.dataset.la; if (a === 'finish') { finishStream(); render(L.box); } else if (a === 'clear') { L.draft = []; render(L.box); }
    else if (a === 'here') { const g = typeof groundAt === 'function' ? groundAt(0, 0) : null; if (g) { L.sculpt.level = +rawHeightAt(g[0], g[1]).toFixed(2); keep(); applyBrush(); render(L.box); } }
  }
  function wire(box) { if (box.dataset.land) return; box.dataset.land = '1'; box.addEventListener('input', (e) => { if (L.tool) onInput(e, false); }); box.addEventListener('change', (e) => { if (L.tool) onInput(e, true); }); box.addEventListener('click', (e) => { if (L.tool) onClick(e); }); }
  window.addEventListener('keydown', (e) => { if (L.tool !== 'water' || L.water.mode !== 'stream' || !SE() || !SE().active()) return; if (e.key === 'Enter' && L.draft.length > 1) { e.preventDefault(); e.stopImmediatePropagation(); finishStream(); if (L.box) render(L.box); } else if (e.key === 'Backspace' && L.draft.length && !/input|textarea/i.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); L.draft.pop(); if (L.box) render(L.box); } }, true);
  // A project opened: its water is put back (water.js rebuilds its levels with the terrain; this nudges it once the record is read).
  window.addEventListener('ozone-project', (e) => { if (e.detail && e.detail.reason === 'open') { L.hist.length = 0; L.redo.length = 0; L.baseRev = -1; setTimeout(refreshWater, 900); } });

  window.OzoneSceneLand = { core: C, begin, end, tool: () => L.tool, render: (box) => { wire(box); render(box); }, undo, redo, canUndo: () => L.hist.length > 0, canRedo: () => L.redo.length > 0, peek: () => (L.hist.length ? L.hist[L.hist.length - 1].label : ''),
    setRelief, relief, shuffle, form, setForm, shuffleForm, applyTemplate, setGroundwater: (v) => setGroundwater(v), setPondLevel: (id, v) => setPondLevel(id, v), finishStream, addStreamPoint: (x, z) => { L.draft.push([x, z]); if (L.box) render(L.box); },
    setSculpt: (o) => { L.sculpt = C.normSculpt({ ...L.sculpt, ...o }); keep(); applyBrush(); if (L.box) render(L.box); return { ...L.sculpt }; }, setWater: (o) => { Object.assign(L.water, o || {}); keep(); if (L.tool === 'water') begin('water'); if (L.box) render(L.box); return { ...L.water }; },
    land, refreshWater, state: L };
})();
