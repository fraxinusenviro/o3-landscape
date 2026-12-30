/* OZONE LANDSCAPE — the Scene Designer (sceneobjects.js): what is placed in a Studio scene, as objects.
 *
 * Studio could place a model and take the last one back. This file makes what is placed a list of OBJECTS that can be
 * picked, moved, turned, resized, copied, hidden, deleted and found again in Contents — starting, if wanted, from an empty
 * flat site (procworld.js SITES.flat, OzoneProcUI.emptyScene) — modelled on TreeGen Studio's Scene Designer.
 *
 * ONE LIST, TWO STORES. A placed model lives in S.placed (app.js); a plant added in the Plant Studio, or a saved definition
 * placed from the Asset Library, lives in the vegetation engine's EditStore (veg/engine.js, `veg.edits.<terrain>`). The
 * adapter here shows both as { id, source: 'placed' | 'veg', key, label, x, z, yaw, scale, hidden, name } and sends each
 * write to the store that owns the object. Nothing is copied: the renderers go on reading their own stores.
 *
 * UNDO is by difference: a gesture (a click, a stroke of the scatter or erase brush, a drag, a field edited) is bracketed
 * by begin() and commit(); what changed between them is kept as pairs [before, after] by id, sixty steps deep.
 *
 * WHAT AN OBJECT CAN BE GIVEN: a place on the ground, a turn about the vertical (yaw) and ONE size. The instances the
 * forest draws are (x, y, z, scale, yaw, c1, c2, lean), so there is no tilt and no stretch along one axis.
 *
 * KEYS (only while the Select tool is in hand, Studio is in front, the pointer is not locked for walking, nothing is being
 * typed and no vehicle is driven): G move · R turn · K resize (each needs a selection; they are taken before the engine sees
 * them, so R does not toggle cruise then) · Delete or Backspace · Ctrl+D copy 2 m aside · F frame · H hide or show ·
 * Ctrl+A all · Esc back to Select, then nothing selected · Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y. W, A, S, D, Q and E are never
 * taken: they move the view in every way of travelling (controls.js), which is why the tool keys are not W / E / R.
 *
 * The first part is a pure core (no DOM), tested in test/sceneobjects.test.js; the second is Studio's part. A game page
 * (html[data-kiosk], body[data-play]) gets the core and the data rules (ids, hidden) and none of the tools or keys.
 *
 * The scatter brush's rules (a hash grid of what already stands for the minimum spacing, slope and elevation limits, a
 * weighted palette) follow plantStroke, after TreeGen Studio (MIT, © 2026 SamG-Coder and contributors). */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneSceneCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);
  const wrap = (a) => ((a % TAU) + TAU) % TAU;

  /* ------------------------------------------------------------------------------------------------ ids and saving */
  /** An id for a placed item: 'p' + the time + a counter + a little chance, so two made in one millisecond differ. */
  let seq = 0;
  const newId = (now, rand) => 'p' + Math.floor(now == null ? Date.now() : now).toString(36) + (seq++).toString(36) + Math.floor((rand == null ? Math.random() : rand) * 1296).toString(36);
  /** Give every item of a list an id of its own (one saved before ids, or a copy carrying its original's). → how many were given. */
  function ensureIds(list, mk) { const seen = new Set(); let n = 0; for (const it of list || []) { if (!it || typeof it !== 'object') continue; if (typeof it.id !== 'string' || !it.id || seen.has(it.id)) { let id; do id = (mk || newId)(); while (seen.has(id)); it.id = id; n++; } seen.add(it.id); } return n; }
  /** A placed item as a project keeps it. A model of the session (`glb:N`) is kept only if it is one of the Asset Library's
   *  kept imports, under that record's id (`imp:<id>`): impOf('glb:N') → the record id, or null. → the record, or null. */
  function saveItem(it, impOf) {
    if (!it || typeof it.item !== 'string') return null; const o = { ...it };
    if (o.item.startsWith('glb:')) { const rec = impOf ? impOf(o.item) : null; if (!rec) return null; o.item = 'imp:' + rec; }
    if (!o.hidden) delete o.hidden; if (!o.name) delete o.name; return o;
  }
  /** A kept item back in a session: `imp:<id>` becomes the session's model (sessionOf(id) → 'glb:N') once it is read; until
   *  then it stays `imp:<id>`, which nothing draws and a later resolve() puts right. */
  function loadItem(it, sessionOf) { const o = { ...it }; if (typeof o.item === 'string' && o.item.startsWith('imp:')) { const sid = sessionOf ? sessionOf(o.item.slice(4)) : null; if (sid) o.item = sid; } return o; }
  /** The items still waiting for their model: each one whose model is here now is given it. → how many. */
  function resolve(list, sessionOf) { let n = 0; for (const it of list || []) if (it && typeof it.item === 'string' && it.item.startsWith('imp:')) { const sid = sessionOf(it.item.slice(4)); if (sid) { it.item = sid; n++; } } return n; }

  /* ------------------------------------------------------------------------------------------------ the one list */
  const vegKey = (r) => 'veg:' + r.species + (r.def ? '#' + r.def : '');
  /** The adapter over the two stores. io: { placed() → the array itself, own(it) → false for an item a module made for itself
   *  (a planet's structures, seeded oddities), veg() → the EditStore's data ({ added, seq }) or null, label(key, rec, source),
   *  size(rec, source) → its height in metres, mkId() }. Every write goes to the store that owns the object. */
  function adapter(io) {
    const own = io.own || (() => true), placed = () => io.placed() || [], vegData = () => (io.veg ? io.veg() : null), added = () => { const d = vegData(); return d && Array.isArray(d.added) ? d.added : []; };
    const view = (s, r) => (s === 'veg'
      ? { id: r.id, source: 'veg', key: vegKey(r), label: io.label ? io.label(vegKey(r), r, 'veg') : r.species, x: r.x, z: r.z, yaw: r.yaw || 0, scale: r.height || 1, hidden: !!r.hidden, name: r.name || '', size: r.height || 1 }
      : { id: r.id, source: 'placed', key: r.item, label: io.label ? io.label(r.item, r, 'placed') : r.item, x: r.x, z: r.z, yaw: r.yaw || 0, scale: r.scale || 1, hidden: !!r.hidden, name: r.name || '', size: io.size ? io.size(r, 'placed') : r.scale || 1 });
    function entries() { const out = []; for (const r of placed()) if (r && own(r) && r.id) out.push({ s: 'placed', r }); for (const r of added()) if (r && r.id) out.push({ s: 'veg', r }); return out; }
    function find(id) { for (const r of placed()) if (r && r.id === id && own(r)) return { s: 'placed', r }; for (const r of added()) if (r && r.id === id) return { s: 'veg', r }; return null; }
    const list = () => entries().map((e) => view(e.s, e.r)), get = (id) => { const e = find(id); return e ? view(e.s, e.r) : null; };
    /** Change an object: { x, z, yaw, scale, hidden, name }. → 'placed' | 'veg' (the store written), or null. */
    function patch(id, p) {
      const e = find(id); if (!e || !p) return null; const r = e.r;
      if (Number.isFinite(p.x)) r.x = p.x; if (Number.isFinite(p.z)) r.z = p.z; if (Number.isFinite(p.yaw)) r.yaw = wrap(p.yaw);
      if (Number.isFinite(p.scale) && p.scale > 0) { if (e.s === 'veg') r.height = p.scale; else r.scale = p.scale; }
      if (p.hidden != null) { if (p.hidden) r.hidden = true; else delete r.hidden; }
      if (p.name != null) { const n = String(p.name).trim().slice(0, 80); if (n) r.name = n; else delete r.name; }
      return e.s;
    }
    function remove(id) { const P = placed(); let i = P.findIndex((r) => r && r.id === id && own(r)); if (i >= 0) { P.splice(i, 1); return 'placed'; } const d = vegData(); if (!d) return null; i = added().findIndex((r) => r.id === id); if (i >= 0) { d.added.splice(i, 1); return 'veg'; } return null; }
    /** Put a record (as a snapshot holds it) into its store: over the one with its id, in place, or at the end. */
    function put(e) {
      const cur = find(e.r.id), rec = JSON.parse(JSON.stringify(e.r));
      if (cur && cur.s === e.s) { for (const k of Object.keys(cur.r)) delete cur.r[k]; Object.assign(cur.r, rec); return e.s; }
      if (e.s === 'veg') { const d = vegData(); if (!d) return null; if (!Array.isArray(d.added)) d.added = []; d.added.push(rec); return 'veg'; }
      placed().push(rec); return 'placed';
    }
    /** A copy of an object, `dx`, `dz` metres aside. → the copy's id, or null. */
    function duplicate(id, dx, dz) {
      const e = find(id); if (!e) return null; const rec = JSON.parse(JSON.stringify(e.r)); rec.x += dx || 0; rec.z += dz || 0; delete rec.faced;
      if (e.s === 'veg') { const d = vegData(); d.seq = (d.seq || 0) + 1; rec.id = 'u:' + d.seq; d.added.push(rec); return rec.id; }
      rec.id = (io.mkId || newId)(); placed().push(rec); return rec.id;
    }
    /** What stands now, for a later difference: Map id → the record as text. */
    function snapshot() { const m = new Map(); for (const e of entries()) m.set(e.r.id, JSON.stringify(e)); return m; }
    /** Carry a step out: forward (redo) or back (undo). → { placed, veg }: which stores were written. */
    function apply(pairs, forward) {
      const touched = { placed: false, veg: false };
      for (const [b, a] of pairs) { const to = forward ? a : b, from = forward ? b : a, s = to ? put(to) : from ? remove(from.r.id) : null; if (s) touched[s] = true; }
      return touched;
    }
    return { list, get, find, entries, patch, remove, put, duplicate, snapshot, apply, view };
  }

  /* ------------------------------------------------------------------------------------------------ undo by difference */
  /** What changed between two snapshots: pairs [before, after] of { s, r }, null for an object that was not there. */
  function diff(before, after) {
    const out = [];
    for (const [id, b] of before) { const a = after.get(id); if (a === undefined) out.push([JSON.parse(b), null]); else if (a !== b) out.push([JSON.parse(b), JSON.parse(a)]); }
    for (const [id, a] of after) if (!before.has(id)) out.push([null, JSON.parse(a)]);
    return out;
  }
  /** The steps: push(label, pairs) (an empty difference is no step), undo() and redo() → the step to carry out, or null. */
  function history(limit) {
    const max = limit || 60, U = [], R = [];
    return {
      push(label, pairs) { if (!pairs || !pairs.length) return false; U.push({ label: label || 'Change', pairs }); if (U.length > max) U.shift(); R.length = 0; return true; },
      undo() { const c = U.pop(); if (c) R.push(c); return c || null; }, redo() { const c = R.pop(); if (c) U.push(c); return c || null; },
      clear() { U.length = 0; R.length = 0; }, get canUndo() { return U.length > 0; }, get canRedo() { return R.length > 0; },
      get size() { return U.length; }, peek: () => (U.length ? U[U.length - 1].label : ''), peekRedo: () => (R.length ? R[R.length - 1].label : ''),
    };
  }

  /* ------------------------------------------------------------------------------------------------ picking */
  /** The closest approach of a ray (origin o, unit direction d, t ≥ 0) to the segment p0 → p1: { dist, t }. */
  function raySegment(o, d, p0, p1) {
    const v = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], w = [o[0] - p0[0], o[1] - p0[1], o[2] - p0[2]];
    const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2], c = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], dw = d[0] * w[0] + d[1] * w[1] + d[2] * w[2], e = v[0] * w[0] + v[1] * w[1] + v[2] * w[2], den = c - b * b;
    let s = den > 1e-9 ? clamp((e - b * dw) / den, 0, 1) : 0, t = b * s - dw;
    if (t < 0) { t = 0; s = c > 1e-9 ? clamp(e / c, 0, 1) : 0; }
    return { dist: Math.hypot(o[0] + d[0] * t - p0[0] - v[0] * s, o[1] + d[1] * t - p0[1] - v[1] * s, o[2] + d[2] * t - p0[2] - v[2] * s), t };
  }
  /** How near a click must come to take an object of this height: a quarter of it, between half a metre and five. */
  const pickRadius = (size) => clamp((size || 1) * 0.25, 0.5, 5);
  /** The object under a click. items: [{ id, x, y (its ground), z, size (its height) }]; ray: { o, d } through the click;
   *  ground: where that ray meets the ground ([x, y, z] or [x, z]), or null. An object is a candidate when the ray passes
   *  within its radius of its upright axis, or the ground point lies within its radius of its foot; the one NEAREST THE RAY
   *  (as a share of its radius) wins, and one the ray only reaches well beyond the ground it struck is not seen through it. */
  function pick(items, ray, ground) {
    const g = ground ? (ground.length > 2 ? [ground[0], ground[2]] : ground) : null, gt = ground && ground.length > 2 && ray ? Math.hypot(ground[0] - ray.o[0], ground[1] - ray.o[1], ground[2] - ray.o[2]) : Infinity;
    let best = null, bs = Infinity;
    for (const it of items) {
      const h = Math.max(0.3, it.size || 1), r = it.radius || pickRadius(h); let score = Infinity;
      if (ray) { const c = raySegment(ray.o, ray.d, [it.x, it.y || 0, it.z], [it.x, (it.y || 0) + h, it.z]); if (c.dist <= r && c.t <= gt + r + 0.5) score = c.dist / r; }
      if (g) { const gd = Math.hypot(it.x - g[0], it.z - g[1]); if (gd <= r) score = Math.min(score, 1 + gd / r); }
      if (score < bs) { bs = score; best = it.id; }
    }
    return best;
  }
  /** The objects whose place on the screen lies in a rectangle: pts [{ id, sx, sy }] (off-screen ones left out), rect two corners. */
  function inRect(pts, x0, y0, x1, y1) { const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1); return pts.filter((p) => p && p.sx >= ax && p.sx <= bx && p.sy >= ay && p.sy <= by).map((p) => p.id); }

  /* ------------------------------------------------------------------------------------------------ moving, turning, resizing */
  const snapTo = (v, grid) => (grid > 0 ? Math.round(v / grid) * grid : v);
  /** Each of `starts` ([{ id, x, z, yaw, scale }]) moved by (dx, dz); with a grid, the FIRST one lands on it and the rest keep their places round it. */
  function moved(starts, dx, dz, grid) { if (!starts.length) return []; const p = starts[0], ex = snapTo(p.x + dx, grid) - p.x, ez = snapTo(p.z + dz, grid) - p.z; return starts.map((s) => ({ id: s.id, x: s.x + ex, z: s.z + ez })); }
  const centre = (starts) => { let x = 0, z = 0; for (const s of starts) { x += s.x; z += s.z; } const n = starts.length || 1; return [x / n, z / n]; };
  /** Each turned by `angle` (radians, the way yaw turns) about the middle of them all; one alone turns where it stands. `step`: snap the angle to it. */
  function turned(starts, angle, step) {
    if (step > 0) angle = Math.round(angle / step) * step; const [cx, cz] = centre(starts), c = Math.cos(angle), s = Math.sin(angle);
    return starts.map((q) => { const dx = q.x - cx, dz = q.z - cz; return { id: q.id, x: cx + c * dx + s * dz, z: cz - s * dx + c * dz, yaw: wrap((q.yaw || 0) + angle) }; });
  }
  /** Each resized by the factor `f`, where it stands, between a hundredth and a hundred times. */
  function resized(starts, f) { f = clamp(f, 0.01, 100); return starts.map((q) => ({ id: q.id, scale: clamp((q.scale || 1) * f, 0.01, 1000) })); }
  /** Where to look to see them all: { x, z, radius }. */
  function frameOf(items) { if (!items.length) return null; const [x, z] = centre(items); let r = 0; for (const it of items) r = Math.max(r, Math.hypot(it.x - x, it.z - z) + (it.size || 1) * 0.6); return { x, z, radius: Math.max(2, r) }; }

  /* ------------------------------------------------------------------------------------------------ the move gizmo */
  /* With Move in hand, the selection wears a gizmo (after TreeGen Studio's): an arrow for X (east), one for Z (south) and a
   * square for the ground's plane between them, drawn at one size on the screen whatever the distance. Objects stand on the
   * ground (Y follows the terrain), so there is no Y arrow. The geometry is in screen pixels: { c: [x, y] the pivot,
   * axes: { x, z: { u: [ux, uy] unit direction on the screen, ppm: pixels per metre along it, len: pixels drawn, on } },
   * sq: [from, to] the square's corners along each axis, px }. */
  /** Which handle a point (px, py, the gizmo's own pixels) is on: 'x', 'z' (within `reach` px of an arrow), 'xz' (the square,
   *  or the pivot), or null. A finger gets a larger reach than a cursor. */
  function gizmoHit(gz, px, py, reach) {
    if (!gz || !gz.c) return null; reach = reach || 14; const dx = px - gz.c[0], dy = py - gz.c[1], X = gz.axes && gz.axes.x, Z = gz.axes && gz.axes.z;
    if (X && Z && X.on && Z.on && gz.sq) { const det = X.u[0] * Z.u[1] - X.u[1] * Z.u[0];
      if (Math.abs(det) > 0.15) { const a = (dx * Z.u[1] - dy * Z.u[0]) / det, b = (X.u[0] * dy - X.u[1] * dx) / det, p = reach * 0.35; if (a >= gz.sq[0] - p && a <= gz.sq[1] + p && b >= gz.sq[0] - p && b <= gz.sq[1] + p) return 'xz'; } }
    let best = null, bd = reach;
    for (const k of ['x', 'z']) { const A = gz.axes && gz.axes[k]; if (!A || !A.on) continue; const t = dx * A.u[0] + dy * A.u[1]; if (t < 6 || t > A.len + reach * 0.6) continue; const d = Math.abs(dx * A.u[1] - dy * A.u[0]); if (d < bd) { bd = d; best = k; } }
    if (best) return best; return Math.hypot(dx, dy) < reach ? 'xz' : null;
  }
  /** Metres along an arrow for a drag of (dx, dy) screen pixels: the drag's share along the arrow, over its pixels per metre. */
  const axisDelta = (A, dx, dy) => (A && A.ppm > 1e-6 ? (dx * A.u[0] + dy * A.u[1]) / A.ppm : 0);

  /* ------------------------------------------------------------------------------------------------ the scatter brush's rules */
  /* After TreeGen Studio (MIT, © 2026 SamG-Coder and contributors), scene-terrain.js plantStroke: a hash grid one spacing to
   * the cell, seeded with what already stands, so a point is refused in nine cell look-ups whatever the scene holds. */
  const RULES = { spacing: 0, slopeMin: 0, slopeMax: 90, elevMin: null, elevMax: null, scaleMin: 0.85, scaleMax: 1.15, yawMin: 0, yawMax: 360, palette: [] };
  /** Rules made whole: numbers in range, each pair in order, a palette of { key, weight > 0 }. */
  function normRules(r) {
    r = r || {}; const pair = (a, b, lo, hi, da, db) => { let x = clamp(num(a, da), lo, hi), y = clamp(num(b, db), lo, hi); if (x > y) [x, y] = [y, x]; return [x, y]; }, lim = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
    const [slopeMin, slopeMax] = pair(r.slopeMin, r.slopeMax, 0, 90, 0, 90), [scaleMin, scaleMax] = pair(r.scaleMin, r.scaleMax, 0.05, 20, 0.85, 1.15), [yawMin, yawMax] = pair(r.yawMin, r.yawMax, 0, 360, 0, 360);
    let elevMin = lim(r.elevMin), elevMax = lim(r.elevMax); if (elevMin != null && elevMax != null && elevMin > elevMax) [elevMin, elevMax] = [elevMax, elevMin];
    const palette = (Array.isArray(r.palette) ? r.palette : []).filter((p) => p && typeof p.key === 'string' && p.key && num(p.weight, 1) > 0).map((p) => ({ ...p, key: p.key, weight: clamp(num(p.weight, 1), 0.01, 100) })).slice(0, 24);
    return { spacing: clamp(num(r.spacing, 0), 0, 200), slopeMin, slopeMax, elevMin, elevMax, scaleMin, scaleMax, yawMin, yawMax, palette };
  }
  /** Points kept by cell: add(x, z), and near(x, z, d) → whether one stands closer than d. */
  function hashGrid(cell) {
    const c = Math.max(1e-3, cell), cells = new Map(), key = (i, j) => i + ':' + j;
    return {
      add(x, z) { const k = key(Math.floor(x / c), Math.floor(z / c)); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(x, z); },
      near(x, z, d) { const a = Math.floor(x / c), b = Math.floor(z / c), n = Math.max(1, Math.ceil(d / c)); for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) { const l = cells.get(key(i, j)); if (l) for (let q = 0; q < l.length; q += 2) if (Math.hypot(l[q] - x, l[q + 1] - z) < d) return true; } return false; },
    };
  }
  /** One of a weighted list by a number in [0, 1): each takes its weight's share of the range. */
  function pickWeighted(list, u) { let total = 0; for (const p of list) total += p.weight; if (!(total > 0)) return null; let t = u * total; for (const p of list) if ((t -= p.weight) < 0) return p; return list[list.length - 1]; }
  /** The slope of a height function at a point, in degrees, over `d` metres each way. */
  function slopeDeg(height, x, z, d) { d = d || 1; return Math.atan(Math.hypot(height(x + d, z) - height(x - d, z), height(x, z + d) - height(x, z - d)) / (2 * d)) * 180 / Math.PI; }
  /** A brush at work: drop(x, z, ground { height, slope (degrees) }, rng) → { x, z, key, scale (a multiplier), yaw } or null
   *  when a rule refuses the point. `existing`: what already stands ([{ x, z }]); what the brush drops is counted too. */
  function scatterer(rules, existing) {
    const R = normRules(rules), grid = R.spacing > 0 ? hashGrid(R.spacing) : null; if (grid) for (const e of existing || []) grid.add(e.x, e.z);
    return { rules: R,
      drop(x, z, ground, rng) {
        const g = ground || {}, rnd = rng || Math.random;
        if (g.slope != null && (g.slope < R.slopeMin || g.slope > R.slopeMax)) return null;
        if (g.height != null && ((R.elevMin != null && g.height < R.elevMin) || (R.elevMax != null && g.height > R.elevMax))) return null;
        if (grid && grid.near(x, z, R.spacing)) return null; if (grid) grid.add(x, z);
        const p = R.palette.length ? pickWeighted(R.palette, rnd()) : null;
        return { x, z, key: p ? p.key : null, entry: p, scale: R.scaleMin + (R.scaleMax - R.scaleMin) * rnd(), yaw: (R.yawMin + (R.yawMax - R.yawMin) * rnd()) * Math.PI / 180 };
      } };
  }
  /** A whole stroke at once: `density` tries in a disc of `radius` at each point, by the rules. sample(x, z) → { height, slope },
   *  or null off the ground. → the drops, at most `cap`. */
  function scatterStroke(points, brush, existing, rules, sample, rng, cap) {
    const S = scatterer(rules, existing), rnd = rng || Math.random, out = [], max = cap || 20000, n0 = (existing || []).length;
    for (const p of points) for (let i = 0; i < (brush.density || 1); i++) {
      if (n0 + out.length >= max) return out;
      const r = Math.sqrt(rnd()) * brush.radius, th = rnd() * TAU, x = p.x + r * Math.cos(th), z = p.z + r * Math.sin(th), g = sample ? sample(x, z) : {}; if (!g) continue;
      const d = S.drop(x, z, g, rnd); if (d) out.push(d);
    }
    return out;
  }
  /** The objects an erase brush of radius r takes as it goes from `from` ([x, z], or null for a dab) to (x, z). */
  function eraseHits(items, x, z, r, from) {
    const ax = from ? from[0] : x, az = from ? from[1] : z, vx = x - ax, vz = z - az, l2 = vx * vx + vz * vz;
    return items.filter((it) => { const t = l2 > 1e-9 ? clamp(((it.x - ax) * vx + (it.z - az) * vz) / l2, 0, 1) : 0; return Math.hypot(it.x - ax - vx * t, it.z - az - vz * t) <= r; }).map((it) => it.id);
  }

  /* ------------------------------------------------------------------------------------------------ the hierarchy */
  /** The list in groups by asset, for Contents: [{ key, label, items, hidden: 'all' | 'some' | 'none', total }], by name. `q`
   *  keeps the objects whose label or own name holds it (a group whose label holds it keeps them all). */
  function groupsOf(list, q) {
    q = String(q || '').trim().toLowerCase(); const by = new Map();
    for (const it of list) { let g = by.get(it.key); if (!g) by.set(it.key, g = { key: it.key, label: it.label, items: [], total: 0 }); g.total++; if (!q || g.label.toLowerCase().includes(q) || (it.name || '').toLowerCase().includes(q)) g.items.push(it); }
    const out = [...by.values()].filter((g) => g.items.length); for (const g of out) { const h = g.items.filter((i) => i.hidden).length; g.hidden = !h ? 'none' : h === g.items.length ? 'all' : 'some'; }
    return out.sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
  }
  /** One page of a long group: { rows, page, pages, from }. */
  function pageOf(items, page, per) { per = per || 150; const pages = Math.max(1, Math.ceil(items.length / per)), p = clamp(Math.round(page) || 0, 0, pages - 1); return { rows: items.slice(p * per, p * per + per), page: p, pages, from: p * per }; }

  return { TAU, newId, ensureIds, saveItem, loadItem, resolve, vegKey, adapter, diff, history, raySegment, pickRadius, pick, inRect, snapTo, moved, turned, resized, frameOf, gizmoHit, axisDelta,
    RULES, normRules, hashGrid, pickWeighted, slopeDeg, scatterer, scatterStroke, eraseHits, groupsOf, pageOf, PER_PAGE: 150 };
});

/* ------------------------------------------------------------------------------------------------- Studio's part */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSceneCore && document.getElementById('world') && typeof S !== 'undefined') (function () {
  'use strict';
  const C = window.OzoneSceneCore, $o = (id) => document.getElementById(id), KIOSK = !!(document.documentElement.dataset.kiosk || window.OZONE_GAME);
  const playing = () => KIOSK || !!document.body.dataset.play;
  const toast = (m) => { if (typeof showToast === 'function') showToast(m); };
  const own = (it) => !(it.planet || it.seeded);
  const ST = () => window.OzoneStudio || null, AUI = () => window.OzoneAssetsUI || null;
  const edits = () => (window.VegApp && VegApp.edits ? VegApp.edits() : null);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------------------------------------------------------- what an asset is called, and how tall it stands */
  // The Models list (app.js LIBRARY) names items by key and size: 'rock' is a small rock or a boulder by how large it is.
  function libraryLabel(key, scale) { let best = null, bd = Infinity; for (const [, list] of LIBRARY) for (const e of list) if (e[1] === key) { const d = Math.abs(Math.log((scale || e[2]) / e[2])); if (d < bd) { bd = d; best = e; } } return best; }
  const KEYED = new Map(); let keyedSig = '';
  function keyed() { // names of the wacky objects and the structures, by key
    const sig = (window.WackyLibrary ? 1 : 0) + ':' + (window.OzoneStructures && OzoneStructures.groups ? OzoneStructures.groups().length : 0); if (sig === keyedSig) return KEYED; keyedSig = sig; KEYED.clear();
    try { if (window.WackyLibrary) for (const [, list] of WackyLibrary.groups()) for (const e of list) KEYED.set(e[1], { name: e[0] }); } catch (e) { /* not loaded */ }
    try { if (window.OzoneStructures && OzoneStructures.groups) for (const [, list] of OzoneStructures.groups()) for (const e of list) KEYED.set(e[1], { name: e[0], height: e[2] }); } catch (e) { /* not loaded */ }
    return KEYED;
  }
  const defOf = (id) => { const A = AUI(); return (A && A.definitions ? A.definitions() : []).find((d) => d.id === id) || null; };
  function labelOf(key, rec, source) {
    if (source === 'veg') { const d = rec.def ? defOf(rec.def) : null; return d ? d.name : (window.VegEngine ? VegEngine.speciesName(rec.species) : rec.species) + (rec.def ? ' (definition)' : ''); }
    if (key.startsWith('glb:')) { const m = IMPORTED.find((q) => q.id === key); return m ? m.name : 'Imported model'; }
    if (key.startsWith('imp:')) return 'Imported model (not read yet)';
    const k = keyed().get(key); if (k) return k.name; const e = libraryLabel(key, rec && rec.scale); if (e) return key === 'rock' || key === 'log' || key === 'shrub' ? (libraryLabel(key, null) || e)[0].replace(/^(Small |Large )/, '').replace(/ \(.*\)$/, '') + 's' : e[0];
    return SPECIES[key] && SPECIES[key].name ? SPECIES[key].name : key;
  }
  function sizeOf(rec) {
    const k = rec.item, s = rec.scale || 1;
    if (k.startsWith('glb:')) { const m = IMPORTED.find((q) => q.id === k); return m ? m.height * s : s; }
    if (k.charCodeAt(0) === 119 && window.WackyLibrary) { const m = WackyLibrary.model(k); return m ? m.height * s : s; }
    if (k.startsWith('st:')) { const e = keyed().get(k); return ((e && e.height) || 10) * s; }
    return k === 'log' ? Math.max(0.6, s * 0.12) : s;
  }
  const AD = C.adapter({ placed: () => S.placed, own, veg: () => { const e = edits(); return e ? e.data : null; }, label: labelOf, size: sizeOf, mkId: () => (typeof placedId === 'function' ? placedId() : C.newId()) });

  /* ---------------------------------------------------------------- imported models: the library's record ↔ the session's model */
  const sessionOf = (rec) => { const A = AUI(); return A && A.sessionId ? A.sessionId(rec) : null; }, impOf = (glb) => { const A = AUI(); return A && A.recordOf ? A.recordOf(glb) : null; };
  let waiting = 0;
  function loaded() { C.ensureIds(S.placed, typeof placedId === 'function' ? placedId : null); clearInterval(waiting); if (!S.placed.some((it) => it.item.startsWith('imp:'))) return; let tries = 0;
    waiting = setInterval(() => { const n = C.resolve(S.placed, sessionOf); if (n && typeof afterPlacing === 'function') afterPlacing(); if (++tries > 80 || !S.placed.some((it) => it.item.startsWith('imp:'))) clearInterval(waiting); }, 1500); }

  /* ---------------------------------------------------------------- the state */
  const SC = { tool: null, mode: 'select', sel: new Set(), primary: null, hist: C.history(60), txn: null, snap: false, grid: 1, erase: false, armed: null, press: null, drag: null, pane: false,
    rules: C.normRules((() => { try { return JSON.parse(localStorage.getItem('ozone.scatterRules') || 'null'); } catch (e) { return null; } })()), brush: null, tree: { q: '', shut: new Set(), page: new Map(), sig: '' }, rev: 0 };
  const fire = (what) => { SC.rev++; window.dispatchEvent(new CustomEvent('ozone-scene', { detail: what || 'change' })); };

  /* ---------------------------------------------------------------- the stores redrawn after a change */
  function redraw(touched) {
    if (!touched) touched = { placed: true, veg: true };
    if (touched.placed) { if (typeof afterPlacing === 'function') afterPlacing(); if (typeof DRIVE !== 'undefined') DRIVE.obstSig = ''; window.dispatchEvent(new Event('ozone-placed')); }
    if (touched.veg) { const e = edits(); if (e) e.save(); if (window.VegApp && VegApp.refreshEdits) VegApp.refreshEdits(); }
    for (const id of [...SC.sel]) if (!AD.find(id)) SC.sel.delete(id); if (SC.primary && !SC.sel.has(SC.primary)) SC.primary = [...SC.sel][0] || null;
    fire('change'); selSync();
  }
  /* A gesture: begin() before, commit(label) after; what changed between them is one step. Nested begins are one gesture. */
  function begin() { if (!SC.txn) SC.txn = { before: AD.snapshot(), depth: 0 }; SC.txn.depth++; }
  function commit(label) { const t = SC.txn; if (!t) return false; if (--t.depth > 0) return false; SC.txn = null; const ok = SC.hist.push(label, C.diff(t.before, AD.snapshot())); if (ok) fire('history'); return ok; }
  function cancel() { const t = SC.txn; if (!t) return; SC.txn = null; redraw(AD.apply(C.diff(t.before, AD.snapshot()), false)); }
  function step(c, forward) { if (!c) { toast(forward ? 'Nothing to redo' : 'Nothing to undo'); return false; } if (SC.txn) { SC.txn = null; } redraw(AD.apply(forward ? c.pairs : c.pairs.slice().reverse(), forward)); toast((forward ? 'Redone: ' : 'Undone: ') + c.label); return true; }
  const undo = () => step(SC.hist.undo(), false), redo = () => step(SC.hist.redo(), true);
  /** Do something to the stores as one undoable step. fn → { placed, veg } (which it wrote), or a falsy value for nothing. */
  function act(label, fn) { begin(); let t = null; try { t = fn(); } finally { commit(label); } if (t) redraw(t); return t; }
  const touch = (stores) => { const t = { placed: false, veg: false }; for (const s of stores) if (s) t[s] = true; return t.placed || t.veg ? t : null; };

  /* ---------------------------------------------------------------- selection */
  const ids = (v) => (v == null ? [...SC.sel] : Array.isArray(v) ? v : v instanceof Set ? [...v] : [v]).filter((id) => AD.find(id));
  function select(v, how) {
    const list = (Array.isArray(v) ? v : v == null ? [] : [v]).filter((id) => AD.find(id));
    if (how === 'toggle') for (const id of list) { if (SC.sel.has(id)) SC.sel.delete(id); else SC.sel.add(id); } else if (how === 'add') for (const id of list) SC.sel.add(id); else { SC.sel.clear(); for (const id of list) SC.sel.add(id); }
    SC.primary = list.length && SC.sel.has(list[list.length - 1]) ? list[list.length - 1] : [...SC.sel][0] || null; fire('select'); selSync(); return [...SC.sel];
  }
  const selection = () => [...SC.sel];
  const starts = (v) => { const l = ids(v).map((id) => AD.get(id)); if (SC.primary) l.sort((a, b) => (b.id === SC.primary) - (a.id === SC.primary)); return l; };

  /* ---------------------------------------------------------------- the edits */
  const inSquare = (x, z) => [clamp(x, -S.width * 0.495, S.width * 0.495), clamp(z, -S.depth * 0.495, S.depth * 0.495)];
  function write(label, patches) { if (!patches.length) return null; return act(label, () => touch(patches.map((p) => { if (p.x != null) [p.x, p.z] = inSquare(p.x, p.z == null ? 0 : p.z); return AD.patch(p.id, p); }))); }
  const move = (v, dx, dz) => write('Move', C.moved(starts(v), +dx || 0, +dz || 0, 0));
  const moveTo = (id, x, z) => { const it = AD.get(id); return it ? write('Move', [{ id, x: +x, z: +z }]) : null; };
  const rotate = (v, deg) => write('Turn', C.turned(starts(v), (+deg || 0) * Math.PI / 180, 0));
  const scale = (v, f) => write('Resize', C.resized(starts(v), +f || 1));
  const set = (id, p) => (AD.find(id) ? write('Edit', [{ ...p, id }]) : null);
  const hide = (v, on) => { const l = ids(v); if (!l.length) return null; const to = on == null ? !l.every((id) => AD.get(id).hidden) : !!on; return write(to ? 'Hide' : 'Show', l.map((id) => ({ id, hidden: to }))); };
  const remove = (v) => { const l = ids(v); if (!l.length) return null; return act(l.length > 1 ? 'Delete ' + l.length + ' objects' : 'Delete', () => touch(l.map((id) => AD.remove(id)))); };
  function duplicate(v, dx, dz) { const l = ids(v); if (!l.length) return []; const made = []; act(l.length > 1 ? 'Duplicate ' + l.length + ' objects' : 'Duplicate', () => touch(l.map((id) => { const e = AD.find(id), it = AD.get(id), [x, z] = inSquare(it.x + (dx == null ? 2 : dx), it.z + (dz == null ? 0 : dz)), n = AD.duplicate(id, x - it.x, z - it.z); if (n) made.push(n); return n ? e.s : null; }))); select(made); return made; }
  function clear() { const l = AD.list(); if (!l.length) return null; SC.sel.clear(); return act('Clear ' + l.length + ' objects', () => touch(l.map((it) => AD.remove(it.id)))); }
  function frame(v) {
    const l = ids(v).map((id) => AD.get(id)), f = C.frameOf(l.length ? l : AD.list()); if (!f) return false;
    if (S.mode !== 'orbit' && typeof setMode === 'function') setMode('orbit');
    const dist = clamp(f.radius * 2.6 + 6, 12, Math.max(S.width, S.depth) * 2), y = heightAt(f.x, f.z) + Math.min(6, f.radius * 0.4);
    if (typeof navTween === 'function') navTween({ x: f.x, y, z: f.z, dist }, 420); else { S.orbit.x = f.x; S.orbit.z = f.z; S.orbit.y = y; S.orbit.dist = dist; }
    return true;
  }

  /* ---------------------------------------------------------------- an asset → something that can be put down */
  const meanH = (species, stage) => { const h = window.VegEngine ? VegEngine.stageHeights(species, stage || 'mature') : [1, 1]; return (h[0] + h[1]) / 2; };
  /** What a key means: a library entry's id (tree:, shrub:, fern:, lib:, rock:, structure:, imp:, def:) or a Models-list key
   *  (redmaple, rock, st:…, wk:…, glb:…). → { route: 'placed', item, scale (its size at 1×), variant?, label } or
   *  { route: 'veg', entry (an EditStore plant less its place), label }, or null when it cannot be placed. */
  function resolveAsset(asset) {
    asset = String(asset || ''); const i = asset.indexOf(':'), pre = i > 0 ? asset.slice(0, i) : '', rest = i > 0 ? asset.slice(i + 1) : asset;
    const placedOf = (item, scale, extra) => ({ route: 'placed', item, scale, ...extra, label: labelOf(item, { item, scale }, 'placed') });
    if (pre === 'def') { const d = defOf(rest), p = d && d.preset; if (!p || !window.VegEngine || !VegEngine.kindOf(p.species)) return null;
      // every copy of a definition is grown from the definition's own seed: they share one prototype
      const params = p.overrides && Object.keys(p.overrides).length ? JSON.parse(JSON.stringify(p.overrides)) : undefined;
      return { route: 'veg', label: d.name, asset, entry: { species: p.species, stage: p.stage || 'mature', form: p.kind === 'tree' && p.form && p.form !== 'forest' ? p.form : undefined, seed: (p.seed >>> 0) || 7, params, height: +p.heightM || meanH(p.species, p.stage), def: d.id } }; }
    if (pre === 'tree' || pre === 'shrub' || pre === 'fern') {
      if (!window.VegEngine || !VegEngine.kindOf(rest)) return null; const k = Object.keys(VEG_FOREST).find((q) => VEG_FOREST[q].veg === rest && SPECIES[q] && groupsOf(q).length);
      if (k) return placedOf(k, (libraryLabel(k, null) || [0, 0, meanH(rest)])[2]);
      return { route: 'veg', label: VegEngine.speciesName(rest), asset, entry: { species: rest, stage: 'mature', seed: 7, height: meanH(rest) } }; }
    if (pre === 'lib') { const k = 'lib_' + rest; if (!SPECIES[k]) return null; return placedOf(k, (libraryLabel(k, null) || [0, 0, 1])[2]); }
    if (pre === 'rock') { const kinds = window.OzoneRockGen ? Object.keys(OzoneRockGen.KINDS) : [], n = kinds.indexOf(rest); return SPECIES.rock ? placedOf('rock', 0.8, n >= 0 ? { variant: n } : {}) : null; }
    if (pre === 'structure') return keyed().has('st:' + rest) ? placedOf('st:' + rest, 1) : null;
    if (pre === 'imp') { const sid = sessionOf(rest); return sid ? placedOf(sid, 1) : null; }
    if (pre === 'glb') return IMPORTED.some((m) => m.id === asset) ? placedOf(asset, 1) : null;
    if (pre === 'wk' || pre === 'st') return keyed().has(asset) ? placedOf(asset, 1) : null;
    if (SPECIES[asset] && groupsOf(asset).length) return placedOf(asset, (libraryLabel(asset, null) || [0, 0, 1])[2]);
    return null;
  }
  const placeable = (asset) => !!resolveAsset(asset);
  // The value the Models list has for an item key (its <select>), so the place tool and the asset browser show it chosen.
  function modelValue(item, scale) { if (item.includes(':')) return item; let best = null, bd = Infinity; LIBRARY.forEach(([, list], gi) => list.forEach((e, k) => { if (e[1] !== item) return; const d = Math.abs(Math.log((scale || e[2]) / e[2])); if (d < bd) { bd = d; best = gi + '.' + k; } })); return best; }
  /** Put one down. opts: { yaw (radians), scale (a multiplier of its own size, or `size` in metres for a plant), jitter, quiet, select }. → its id. */
  function place(asset, x, z, opts) {
    const o = opts || {}, R = typeof asset === 'object' && asset ? asset : resolveAsset(asset); if (!R) return null; [x, z] = inSquare(+x || 0, +z || 0);
    if (isPlant(R) && !o.wet && wet(x, z)) { if (!o.quiet) toast(R.label + ' cannot stand in water: put it on dry ground'); return null; }
    const jit = o.jitter ? 0.9 + Math.random() * 0.2 : 1, k = (o.scale == null ? 1 : +o.scale) * jit; let id = null;
    const t = act('Place ' + R.label, () => {
      if (R.route === 'veg') { const E = edits(); if (!E) return null; id = E.add({ ...R.entry, x, z, height: R.entry.height * k, yaw: o.yaw == null ? Math.random() * C.TAU : +o.yaw, c1: Math.random(), c2: Math.random(), lean: 0 }); return { placed: false, veg: true }; }
      const it = placeItem(x, z, true, { item: R.item, scale: R.scale * k }); if (R.variant != null) it.variant = R.variant; if (o.yaw != null) it.yaw = +o.yaw; id = it.id; return { placed: true, veg: false };
    });
    if (!t) return null; if (o.select !== false) select([id]); return id;
  }

  /* ---------------------------------------------------------------- the place tool, and an asset armed from the library */
  /** The place tool's click (app.js canvasTapTool): the model chosen in the asset browser, a little larger or smaller each time, and selected. */
  function placeAt(x, z) {
    if (SC.armed) return place(SC.armed, x, z, { jitter: true });
    begin(); const it = placeItem(x, z, true); if (!it.item.startsWith('st:')) it.scale *= 0.9 + Math.random() * 0.2; commit('Place ' + labelOf(it.item, it, 'placed')); SC.pane = false; redraw({ placed: true, veg: false }); select([it.id]); return it.id;
  }
  const toolNow = () => (window.TerrainExplorer && TerrainExplorer.activeTool ? TerrainExplorer.activeTool() : $o('placeToggle') && $o('placeToggle').checked ? 'place' : null);
  function setPlaceTool(on) { const T = window.TerrainExplorer; if (!T || !T.setTool) return; const cur = toolNow(); if (on ? cur !== 'place' : cur === 'place') T.setTool('place'); }
  /** Take an asset in hand: the place tool, on that asset. → what it resolved to, or null. */
  function arm(asset) {
    const R = resolveAsset(asset); if (!R) { toast('That asset cannot be placed in Studio yet' + (String(asset).startsWith('imp:') ? ': its model is still being read' : '')); return null; }
    if (R.route === 'placed') { SC.armed = null; const v = modelValue(R.item, R.scale), sel = $o('modelItem'); if (v != null && sel && sel.querySelector('[value="' + CSS.escape(v) + '"]')) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } else SC.armed = R; }
    else SC.armed = R;
    setPlaceTool(true); fire('arm'); toast('Click the terrain to place ' + R.label + (SC.armed ? ' · Esc puts it away' : '')); return R;
  }
  const disarm = () => { if (SC.armed) { SC.armed = null; fire('arm'); } };
  $o('modelItem') && $o('modelItem').addEventListener('change', (e) => { if (e.isTrusted) disarm(); });
  /** From the Asset Library: close it, come into Studio's Objects environment, and take the asset in hand. */
  function placeFromLibrary(asset) {
    const R = resolveAsset(asset); if (!R) { toast('That asset cannot be placed in Studio yet'); return false; }
    const A = AUI(), SH = window.OzoneShell, SE = window.OzoneSceneEditor; if (A && A.close) A.close(true);
    if (SE && SE.active()) { SE.takeAsset(asset); return true; } // the Scene Editor in front: the asset goes to its hand
    if (SH) { if (SH.closeHome) SH.closeHome(); const m = $o('mapPicker'); if (m) m.hidden = true; if (SH.setDesignEnvironment && SH.designEnvironment() !== 'objects') SH.setDesignEnvironment('objects', { quiet: true }); }
    if (S.mode === 'walk' && typeof setMode === 'function') setMode('orbit'); document.exitPointerLock?.();
    return !!arm(asset);
  }

  /* ---------------------------------------------------------------- the scatter brush's rules, and the erase brush */
  const keepRules = () => { try { localStorage.setItem('ozone.scatterRules', JSON.stringify(SC.rules)); } catch (e) { /* not kept */ } };
  function setRules(r) { SC.rules = C.normRules({ ...SC.rules, ...r }); SC.brush = null; keepRules(); fire('rules'); return SC.rules; }
  const ground = (x, z) => ({ height: typeof rawHeightAt === 'function' ? rawHeightAt(x, z) : heightAt(x, z), slope: C.slopeDeg(heightAt, x, z, 1) });
  // A plant does not stand in water: the scatter brush skips submerged ground (water.js waterDepthAt: lakes, ponds, a flood, the
  // Scene Editor's groundwater) and Place refuses it. Stones and structures go where they are put.
  const isPlant = (R) => !!R && (R.route === 'veg' || (typeof VEG_FOREST !== 'undefined' && !!VEG_FOREST[R.item]) || R.item === 'shrub');
  const wet = (x, z) => typeof waterDepthAt === 'function' && waterDepthAt(x, z) > 0.05;
  const standing = () => AD.list().filter((it) => !it.hidden);
  function brushNow() { if (!SC.brush || SC.brush.txn !== SC.txn) SC.brush = { txn: SC.txn, s: C.scatterer(SC.rules, SC.rules.spacing > 0 ? standing() : []) }; return SC.brush.s; }
  /** One point under the scatter brush (paint.js sprinkle, inside its stroke): by the rules, the chosen model or one of the palette. → placed or not. */
  function scatterDrop(x, z) {
    const d = brushNow().drop(x, z, ground(x, z)); if (!d) return false;
    const R = d.key ? resolveAsset(d.key) : null; if ((R ? isPlant(R) : SC.armed && isPlant(SC.armed)) && wet(x, z)) return false;
    if (R && R.route === 'veg') { const E = edits(); if (!E) return false; E.add({ ...R.entry, x, z, height: R.entry.height * d.scale, yaw: d.yaw, c1: Math.random(), c2: Math.random(), lean: 0 }); SC.vegDirty = true; return true; }
    const what = R ? { item: R.item, scale: R.scale * (+$o('modelSize').value || 1) } : (typeof builderScatterItem === 'function' && builderScatterItem()) || currentItem();
    const it = placeItem(x, z, true, { item: what.item, scale: what.scale * d.scale }); it.yaw = d.yaw; if (R && R.variant != null) it.variant = R.variant; return true;
  }
  /** The erase brush at (x, z), radius r, coming from `from`: every object under it goes. → how many. (Inside a stroke: one step.) */
  function eraseAt(x, z, r, from) { const hit = C.eraseHits(AD.list(), x, z, r, from); let veg = false; for (const id of hit) { if (AD.remove(id) === 'veg') veg = true; SC.sel.delete(id); } if (veg) SC.vegDirty = true; return hit.length; }
  const erase = (x, z, r) => { let n = 0; act('Erase', () => { n = eraseAt(x, z, r || 5, null); SC.vegDirty = false; return n ? { placed: true, veg: true } : null; }); return n; };
  /** A whole scatter at once, by the rules: { x, z, radius, count, asset } → the ids placed. One step. */
  function scatter(o) {
    o = o || {}; const made = [], cx = +o.x || 0, cz = +o.z || 0, rad = clamp(+o.radius || 20, 1, 2000), n = clamp(Math.round(+o.count || 20), 1, 2000), R0 = o.asset ? resolveAsset(o.asset) : null;
    act('Scatter', () => {
      const drops = C.scatterStroke([{ x: cx, z: cz }], { radius: rad, density: n * 6 }, SC.rules.spacing > 0 ? standing() : [], SC.rules, (x, z) => (Math.abs(x) > S.width * 0.49 || Math.abs(z) > S.depth * 0.49 ? null : ground(x, z)), Math.random, 8000).slice(0, n); let veg = false;
      for (const d of drops) { const R = (d.key && resolveAsset(d.key)) || R0; if (isPlant(R) && wet(d.x, d.z)) continue; if (R && R.route === 'veg') { const E = edits(); if (!E) continue; made.push(E.add({ ...R.entry, x: d.x, z: d.z, height: R.entry.height * d.scale, yaw: d.yaw, c1: Math.random(), c2: Math.random(), lean: 0 })); veg = true; continue; }
        const what = R ? { item: R.item, scale: R.scale } : currentItem(), it = placeItem(d.x, d.z, true, { item: what.item, scale: what.scale * d.scale }); it.yaw = d.yaw; if (R && R.variant != null) it.variant = R.variant; made.push(it.id); }
      return made.length ? { placed: true, veg } : null;
    });
    return made;
  }
  // A stroke that added or took plants of the vegetation engine: they are saved and drawn again when it ends.
  const commitStroke = (label) => { const ok = commit(label); SC.brush = null; if (SC.vegDirty) { SC.vegDirty = false; redraw({ placed: false, veg: true }); } else { fire('change'); selSync(); } return ok; };
  function setErase(on) { SC.erase = !!on; fire('erase'); }

  /* ---------------------------------------------------------------- the public face (a game page stops here) */
  const API = { core: C, saveItem: C.saveItem, loadItem: C.loadItem, ensureIds: (l) => C.ensureIds(l, typeof placedId === 'function' ? placedId : null), impOf, sessionOf, loaded,
    list: () => AD.list(), get: (id) => AD.get(id), resolve: resolveAsset, placeable, place, select, selection, move, moveTo, rotate, scale, set, duplicate, remove, hide, clear, frame,
    undo, redo, canUndo: () => SC.hist.canUndo, canRedo: () => SC.hist.canRedo, begin, commit: commitStroke, cancel, history: () => ({ undo: SC.hist.size, next: SC.hist.peek(), redo: SC.hist.peekRedo() }),
    rules: () => ({ ...SC.rules, palette: SC.rules.palette.map((p) => ({ ...p })) }), setRules, scatter, erase, eraseAt, erasing: () => SC.erase, setErase, state: SC };
  window.OzoneScene = API;
  if (KIOSK) return;
  Object.assign(API, { placeAt, arm, disarm, armed: () => (SC.armed ? SC.armed.asset || SC.armed.item : null), placeFromLibrary, scatterDrop });

  /* ================================================================ the Select tool */
  const ICON = {
    cursor: '<path d="M5 3l14 8-6 2-2 6z"/>', move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    turn: '<path d="M20 12a8 8 0 11-3-6.200"/><path d="M20 4v5h-5"/>', size: '<path d="M4 20L20 4M14 4h6v6M4 14v6h6"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    frame: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><circle cx="12" cy="12" r="2.500"/>', eraser: '<path d="M4 16l9-9 6 6-7 7H8z"/><path d="M9 11l6 6M12 20h8"/>',
    eye: '<path d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="2.800"/>', eyeOff: '<path d="M3 3l18 18"/><path d="M10.600 5.700A10 10 0 0112 5.500c6.500 0 10 6.500 10 6.500a17 17 0 01-3.200 3.900M6.300 7.300A17 17 0 002 12s3.500 6.500 10 6.500a10 10 0 004.200-.900"/>',
    chev: '<path d="M6 9l6 6 6-6"/>', cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M4 7.500l8 4.500 8-4.500M12 12v9"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>',
  };
  const svg = (k, px) => `<svg viewBox="0 0 24 24" width="${px || 16}" height="${px || 16}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;
  const MODES = { select: ['Select', 'cursor', ''], move: ['Move', 'move', 'G'], rotate: ['Turn', 'turn', 'R'], scale: ['Resize', 'size', 'K'] };
  const locked = () => document.pointerLockElement === canvas;
  const onView = () => document.body.dataset.env === 'studio' || document.body.dataset.env === 'scene'; // Studio, or the Scene Editor over it (sceneeditor.js)
  const studioFront = () => onView() && !playing() && !(window.IslandFlight && IslandFlight.active);
  function toolSet(t) { t = t === 'select' ? 'select' : null; if (SC.tool === t) return; SC.tool = t; SC.press = SC.drag = null; if (t) { SC.mode = 'select'; document.exitPointerLock?.(); toast('Select: click an object, drag one to move it, drag empty terrain for a box · right-drag turns the view' + (SC.sel.size ? '' : ' · G move, R turn, K resize once something is selected')); } canvas.classList.toggle('ozs-selecting', !!t); fire('tool'); selSync(); }
  function setMode(m) { if (!MODES[m]) m = 'select'; SC.mode = m; if (SC.tool !== 'select' && window.TerrainExplorer && TerrainExplorer.setTool) TerrainExplorer.setTool('select'); fire('mode'); }
  Object.assign(API, { tool: () => SC.tool, toolSet, mode: () => SC.mode, setMode, snap: (on, grid) => { if (on != null) SC.snap = !!on; if (grid > 0) SC.grid = +grid; fire('mode'); return { on: SC.snap, grid: SC.grid }; } });

  // Screen and ground.
  const ndcOf = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; };
  function cameraMats() { const v = getCameraView(), aspect = canvas.width / Math.max(1, canvas.height), P = projection(rad(70), aspect, 0.15, Math.max(2000, Math.max(S.width, S.depth) * 4)); return { v, P }; }
  const mul = (M, a) => [0, 1, 2, 3].map((r) => M[r] * a[0] + M[4 + r] * a[1] + M[8 + r] * a[2] + M[12 + r] * a[3]);
  /** A point of the world on the screen, in CSS pixels of the canvas's box: [x, y], or null behind the eye. */
  function toScreen(M, x, y, z, r) { const c = mul(M.P, mul(M.v, [x, y, z, 1])); if (c[3] <= 0.05) return null; return [(c[0] / c[3] * 0.5 + 0.5) * r.width, (0.5 - c[1] / c[3] * 0.5) * r.height]; }
  function pickAt(e) {
    const [nx, ny] = ndcOf(e), v = getCameraView(), hit = surfaceHit(nx, ny, { view: v, far: Math.max(3000, Math.max(S.width, S.depth) * 3) }), d = rayDir(nx, ny, v), c = S.camera;
    const items = AD.list().filter((it) => !it.hidden).map((it) => ({ id: it.id, x: it.x, y: heightAt(it.x, it.z), z: it.z, size: it.size }));
    let id = C.pick(items, { o: [c.x, c.y, c.z], d }, hit);
    if (!id && e.pointerType === 'touch') { // a fingertip covers more than a cursor: the object whose stem is nearest the touch on screen, within ~32 px
      const r = canvas.getBoundingClientRect(), M = cameraMats(), tx = e.clientX - r.left, ty = e.clientY - r.top; let best = 32 * 32;
      for (const it of items) { for (const f of [0.1, 0.5]) { const s = toScreen(M, it.x, it.y + it.size * f, it.z, r); if (!s) continue; const dd = (s[0] - tx) ** 2 + (s[1] - ty) ** 2; if (dd < best) { best = dd; id = it.id; } } } }
    return { id, ground: hit ? [hit[0], hit[2]] : null };
  }
  // The ground under the cursor for a drag: the terrain, or failing that the level plane through where the drag began.
  function dragGround(e, y0) { const [nx, ny] = ndcOf(e), g = groundAt(nx, ny); if (g) return g; const d = rayDir(nx, ny), c = S.camera; if (Math.abs(d[1]) < 1e-3) return null; const t = (y0 - c.y) / d[1]; return t > 0 && t < 5000 ? [c.x + d[0] * t, c.z + d[2] * t] : null; }

  /** Where an object is on the screen (client pixels), or null when it is behind the eye: for tests and for anything that points at one. */
  API.screenOf = (id) => { const it = AD.get(id); if (!it) return null; const r = canvas.getBoundingClientRect(), p = toScreen(cameraMats(), it.x, heightAt(it.x, it.z) + Math.min(1, it.size * 0.3), it.z, r); return p && [p[0] + r.left, p[1] + r.top]; };
  window.scenePointerDown = function (e) {
    if (SC.tool !== 'select' || playing() || locked() || e.button !== 0 || e.altKey) return false;
    if (e.pointerType === 'touch' && SC.press) { SC.press = SC.drag = null; return false; } // a second finger: the view's
    S.clicked = true; $o('centerPrompt') && $o('centerPrompt').classList.add('hidden'); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
    const p = pickAt(e), touch = e.pointerType === 'touch';
    // With Move in hand, an arrow of the gizmo (or its square) takes the press first, over any object behind it.
    const rr = canvas.getBoundingClientRect(), gz = gizmoOf(rr, cameraMats()), axis = gz ? C.gizmoHit(gz, e.clientX - rr.left, e.clientY - rr.top, touch ? 24 : 14) : null;
    // On a touch screen one finger also moves the view (app.js grab navigation). The press keeps the finger, and the view stays
    // still, when it has something to act on: an object under the finger, or a selection to move, turn or resize. On empty
    // ground with plain Select, it is a tap (select nothing) until it moves, and then it is the view's: the finger pans.
    const view = touch && !p.id && !(SC.mode !== 'select' && SC.sel.size);
    SC.press = { x: e.clientX, y: e.clientY, hit: axis ? null : p.id, ground: axis ? dragGround(e, gz.y) : p.ground, add: e.shiftKey, toggle: e.ctrlKey || e.metaKey, pid: e.pointerId, touch, view: view && !axis, axis, gz: axis ? gz : null }; SC.drag = null; SC.hover = axis; e.preventDefault(); return true;
  };
  /** A finger is holding an object or the selection (app.js: the view leaves that finger alone). */
  window.sceneHolding = () => !!(SC.press && !SC.press.view);
  window.sceneClick = function () { if (playing() || locked()) return false; if (SC.tool === 'select') return true; return false; };
  function startDrag(e) {
    const P = SC.press, mode = SC.mode; let kind = mode === 'select' ? (P.hit ? 'move' : 'box') : mode;
    const keep = (kind === 'rotate' || kind === 'scale') && SC.sel.size > 0; // a turn or a resize acts on what is selected, wherever the drag starts
    if (kind !== 'box' && !keep) { if (P.hit && !SC.sel.has(P.hit)) select([P.hit], P.add || P.toggle ? 'add' : null); else if (P.hit) SC.primary = P.hit; }
    if (kind !== 'box' && !SC.sel.size) kind = 'box';
    if (kind === 'box') { SC.drag = { kind, x0: P.x, y0: P.y, x1: e.clientX, y1: e.clientY }; return; }
    const st = starts(), g0 = P.ground || (st[0] ? [st[0].x, st[0].z] : [0, 0]);
    SC.drag = { kind, st, g0, y0: heightAt(g0[0], g0[1]), x0: P.x, y0px: P.y, pv: st.map((s) => ({ id: s.id, x: s.x, z: s.z, yaw: s.yaw, scale: s.scale })), note: '', axis: kind === 'move' ? P.axis : null, ax: kind === 'move' && P.gz && (P.axis === 'x' || P.axis === 'z') ? P.gz.axes[P.axis] : null };
  }
  function dragTo(e) {
    const D = SC.drag; if (!D) return;
    if (D.kind === 'box') { D.x1 = e.clientX; D.y1 = e.clientY; return; }
    const by = new Map(D.st.map((s) => [s.id, s])), merge = (l) => l.map((p) => ({ ...by.get(p.id), ...p }));
    if (D.kind === 'move' && D.ax) { // along one arrow: the drag's share along it on the screen, in metres; the other way stays put
      const m = C.axisDelta(D.ax, e.clientX - D.x0, e.clientY - D.y0px), X = D.axis === 'x';
      D.pv = merge(C.moved(D.st, X ? m : 0, X ? 0 : m, SC.snap ? SC.grid : 0).map((q, i) => (X ? { ...q, z: D.st[i].z } : { ...q, x: D.st[i].x }))); D.note = D.axis.toUpperCase() + ' ' + (m >= 0 ? '+' : '') + m.toFixed(1) + ' m'; }
    else if (D.kind === 'move') { const g = dragGround(e, D.y0); if (!g) return; const dx = g[0] - D.g0[0], dz = g[1] - D.g0[1]; D.pv = merge(C.moved(D.st, dx, dz, SC.snap ? SC.grid : 0)); D.note = Math.hypot(dx, dz).toFixed(1) + ' m'; }
    else if (D.kind === 'rotate') { const a = (e.clientX - D.x0) * 0.012; D.pv = merge(C.turned(D.st, a, e.shiftKey || SC.snap ? Math.PI / 12 : 0)); const deg = (e.shiftKey || SC.snap ? Math.round(a / (Math.PI / 12)) * 15 : a * 180 / Math.PI); D.note = (deg > 0 ? '+' : '') + deg.toFixed(0) + '°'; }
    else if (D.kind === 'scale') { const f = Math.exp((D.y0px - e.clientY) * 0.006); D.pv = merge(C.resized(D.st, f)); D.note = '× ' + f.toFixed(2); }
  }
  function endDrag(e) {
    const D = SC.drag, P = SC.press; SC.drag = null; SC.press = null; SC.hover = null; if (!P) return;
    if (!D) { // a click
      if (P.hit) select([P.hit], P.toggle ? 'toggle' : P.add ? 'add' : null); else if (!P.add && !P.toggle) select([]); return; }
    if (D.kind === 'box') {
      const r = canvas.getBoundingClientRect(), M = cameraMats(), pts = AD.list().filter((it) => !it.hidden).map((it) => { const s = toScreen(M, it.x, heightAt(it.x, it.z) + Math.min(2, it.size * 0.4), it.z, r); return s && { id: it.id, sx: s[0] + r.left, sy: s[1] + r.top }; });
      select(C.inRect(pts, D.x0, D.y0, D.x1, D.y1), P.toggle ? 'toggle' : P.add ? 'add' : null); return; }
    // The drag only moved the markers: the objects themselves are written once, here.
    const label = { move: 'Move', rotate: 'Turn', scale: 'Resize' }[D.kind], changed = D.pv.filter((p, i) => { const s = D.st[i]; return Math.abs(p.x - s.x) + Math.abs(p.z - s.z) > 1e-4 || Math.abs(p.yaw - s.yaw) > 1e-5 || Math.abs(p.scale - s.scale) > 1e-6; });
    if (changed.length) write(label, changed.map((p) => ({ id: p.id, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale })));
    void e;
  }
  window.addEventListener('pointermove', (e) => { const P = SC.press; if (!P) { hoverGizmo(e); return; } if (e.pointerId !== P.pid) return;
    if (!SC.drag) { const d = Math.hypot(e.clientX - P.x, e.clientY - P.y); if (d < (P.touch ? 8 : 5)) return; if (P.view) { SC.press = null; return; } startDrag(e); } dragTo(e); });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => { if (!SC.press || e.pointerId !== SC.press.pid) return; if (ev === 'pointercancel') { SC.press = SC.drag = null; return; } endDrag(e); });
  /** The move gizmo where the selection is now (or where a drag has it): screen pixels of the view's box (C.gizmoHit), or null. */
  const GIZMO_LEN = 78;
  function gizmoOf(r, M, pv) {
    if (SC.tool !== 'select' || SC.mode !== 'move' || !SC.sel.size || !onView() || playing()) return null;
    let x = 0, z = 0, n = 0; for (const id of SC.sel) { const it = AD.get(id); if (!it) continue; const p = pv && pv.get(id); x += p ? p.x : it.x; z += p ? p.z : it.z; if (++n > 400) break; } if (!n) return null; x /= n; z /= n;
    const y = heightAt(x, z) + 0.05, c = toScreen(M, x, y, z, r); if (!c) return null; const cam = S.camera, d = Math.max(0.25, Math.hypot(cam.x - x, cam.y - y, cam.z - z) * 0.06);
    const ax = (v) => { const s = toScreen(M, x + v[0] * d, y + v[1] * d, z + v[2] * d, r); if (!s) return { u: [1, 0], ppm: 0, len: GIZMO_LEN, on: false }; const ex = s[0] - c[0], ey = s[1] - c[1], l = Math.hypot(ex, ey); return { u: l > 1e-6 ? [ex / l, ey / l] : [1, 0], ppm: l / d, len: GIZMO_LEN, on: true }; };
    const X = ax([1, 0, 0]), Z = ax([0, 0, 1]), Y = ax([0, 1, 0]), ref = Math.max(X.ppm, Z.ppm, Y.ppm) || 1;
    for (const A of [X, Z]) A.on = A.on && A.ppm > ref * 0.18; // seen end-on, an arrow would be a dot: it is left out
    return { c, axes: { x: X, z: Z }, sq: [14, 34], x, y, z };
  }
  /** The move gizmo in client pixels, or null (for tests and anything that points at it). */
  API.gizmo = () => { const r = canvas.getBoundingClientRect(), gz = gizmoOf(r, cameraMats()); return gz && { c: [gz.c[0] + r.left, gz.c[1] + r.top], axes: gz.axes, sq: gz.sq }; };
  function hoverGizmo(e) { if (e.pointerType === 'touch' || SC.mode !== 'move' || !SC.sel.size || e.target !== canvas) { if (SC.hover) SC.hover = null; return; } const r = canvas.getBoundingClientRect(), gz = gizmoOf(r, cameraMats()); SC.hover = gz ? C.gizmoHit(gz, e.clientX - r.left, e.clientY - r.top, 14) : null; }
  function drawGizmo(g, gz, active) {
    const { c, axes } = gz, hot = '#ffe27a';
    const X = axes.x, Z = axes.z;
    if (X.on && Z.on) { const q = (a, b) => [c[0] + X.u[0] * a + Z.u[0] * b, c[1] + X.u[1] * a + Z.u[1] * b], [s0, s1] = gz.sq, pts = [q(s0, s0), q(s1, s0), q(s1, s1), q(s0, s1)];
      g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = active === 'xz' ? '#ffe27a66' : '#c9ee9d44'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#0b1513aa'; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = active === 'xz' ? hot : '#c9ee9d'; g.stroke(); }
    for (const [k, A, col] of [['x', X, '#ff5d5d'], ['z', Z, '#4d8dff']]) {
      if (!A.on) continue; const tip = [c[0] + A.u[0] * A.len, c[1] + A.u[1] * A.len], base = [c[0] + A.u[0] * (A.len - 15), c[1] + A.u[1] * (A.len - 15)], nx = -A.u[1], ny = A.u[0], on = active === k;
      g.beginPath(); g.moveTo(c[0] + A.u[0] * 4, c[1] + A.u[1] * 4); g.lineTo(base[0], base[1]); g.lineCap = 'round'; g.lineWidth = 7; g.strokeStyle = '#0b1513aa'; g.stroke(); g.lineWidth = on ? 4.5 : 3.5; g.strokeStyle = on ? hot : col; g.stroke(); g.lineCap = 'butt';
      g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(base[0] + nx * 8, base[1] + ny * 8); g.lineTo(base[0] - nx * 8, base[1] - ny * 8); g.closePath(); g.fillStyle = on ? hot : col; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#0b1513'; g.stroke();
      g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const lx = c[0] + A.u[0] * (A.len + 12), ly = c[1] + A.u[1] * (A.len + 12); g.lineWidth = 3; g.strokeStyle = '#0b1513cc'; g.strokeText(k.toUpperCase(), lx, ly); g.fillStyle = on ? hot : col; g.fillText(k.toUpperCase(), lx, ly);
    }
    g.beginPath(); g.arc(c[0], c[1], 4.5, 0, C.TAU); g.fillStyle = '#f4fbef'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#0b1513'; g.stroke();
  }

  /* ---------------------------------------------------------------- the markers: a 2D layer over the view */
  const overlay = document.createElement('canvas'); overlay.id = 'ozsOverlay'; overlay.className = 'ozs-overlay'; overlay.setAttribute('aria-hidden', 'true'); canvas.after(overlay);
  const tip = document.createElement('div'); tip.className = 'ozs-tip'; tip.hidden = true; canvas.after(tip);
  let drawn = false;
  function markers() {
    requestAnimationFrame(markers);
    // A course being drawn elsewhere (sceneland.js, the Water tool's stream): its clicked points and the curve it will follow.
    let course = null; try { course = typeof window.sceneDraftCourse === 'function' ? window.sceneDraftCourse() : null; } catch (err) { course = null; }
    const want = (SC.sel.size || SC.drag || (course && course.pts && course.pts.length)) && onView() && !playing();
    if (!want) { if (drawn) { overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height); overlay.style.display = 'none'; tip.hidden = true; drawn = false; } return; }
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
    overlay.style.cssText = `display:block;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    const g = overlay.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height); drawn = true;
    const M = cameraMats(), D = SC.drag, pv = D && D.pv ? new Map(D.pv.map((p) => [p.id, p])) : null; let n = 0, tipAt = null;
    for (const id of SC.sel) {
      if (++n > 400) break; const it0 = AD.get(id); if (!it0) continue; const p = pv && pv.get(id), it = p ? { ...it0, ...p, size: it0.size * (p.scale / (it0.scale || 1)) } : it0, y = heightAt(it.x, it.z), rr = Math.max(0.45, C.pickRadius(it.size) * 1.15), prim = id === SC.primary;
      g.beginPath(); let ok = true; for (let k = 0; k <= 24; k++) { const a = k / 24 * C.TAU, s = toScreen(M, it.x + Math.cos(a) * rr, y + 0.05, it.z + Math.sin(a) * rr, r); if (!s) { ok = false; break; } if (k) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); }
      if (!ok) continue; g.lineWidth = 3.2; g.strokeStyle = '#0b1513cc'; g.stroke(); g.lineWidth = prim ? 2 : 1.4; g.strokeStyle = it0.hidden ? '#9fb3ab' : p ? '#ffd66b' : '#c9ee9d'; if (it0.hidden) g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
      // which way it faces, and how tall it stands
      const a0 = toScreen(M, it.x, y + 0.05, it.z, r), a1 = toScreen(M, it.x + Math.sin(it.yaw) * rr * 1.5, y + 0.05, it.z + Math.cos(it.yaw) * rr * 1.5, r), top = toScreen(M, it.x, y + it.size, it.z, r);
      if (a0 && a1) { g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(a1[0], a1[1]); g.lineWidth = 1.6; g.stroke(); }
      if (a0 && top && (p || prim)) { g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(top[0], top[1]); g.setLineDash([3, 3]); g.lineWidth = 1; g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(top[0], top[1], 2.4, 0, C.TAU); g.fillStyle = g.strokeStyle; g.fill(); }
      if (prim && a0) tipAt = a0;
    }
    { const gz = gizmoOf(r, M, pv); if (gz) drawGizmo(g, gz, D && D.kind === 'move' ? D.axis || 'xz' : SC.hover); }
    if (course && course.pts && course.pts.length) {
      const at = (q) => toScreen(M, q[0], heightAt(q[0], q[1]) + 0.15, q[1], r), line = (pts) => { g.beginPath(); let on = false; for (const q of pts) { const s = at(q); if (!s) { on = false; continue; } if (on) g.lineTo(s[0], s[1]); else { g.moveTo(s[0], s[1]); on = true; } } };
      if (course.curve && course.curve.length > 1) { line(course.curve); g.lineWidth = 5; g.strokeStyle = '#0b1513aa'; g.stroke(); g.lineWidth = 2.4; g.strokeStyle = '#7cc8ff'; g.stroke(); }
      if (course.pts.length > 1) { line(course.pts); g.setLineDash([4, 4]); g.lineWidth = 1; g.strokeStyle = '#ffffff99'; g.stroke(); g.setLineDash([]); }
      course.pts.forEach((q, k) => { const s = at(q); if (!s) return; const last = k === course.pts.length - 1; g.beginPath(); g.arc(s[0], s[1], last ? 7 : 5.5, 0, C.TAU); g.fillStyle = last ? '#c9ee9d' : '#7cc8ff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0b1513'; g.stroke();
        g.font = '600 10px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0b1513'; g.fillText(String(k + 1), s[0], s[1] + 0.5); });
    }
    if (D && D.kind === 'box') { const x = Math.min(D.x0, D.x1) - r.left, y = Math.min(D.y0, D.y1) - r.top, bw = Math.abs(D.x1 - D.x0), bh = Math.abs(D.y1 - D.y0); g.fillStyle = '#c9ee9d22'; g.fillRect(x, y, bw, bh); g.strokeStyle = '#c9ee9d'; g.lineWidth = 1; g.setLineDash([5, 3]); g.strokeRect(x + 0.5, y + 0.5, bw, bh); g.setLineDash([]); }
    if (D && D.note && tipAt) { tip.hidden = false; tip.textContent = D.note; tip.style.left = (r.left + tipAt[0] + 14) + 'px'; tip.style.top = (r.top + tipAt[1] - 26) + 'px'; } else tip.hidden = true;
  }
  requestAnimationFrame(markers);

  /* ---------------------------------------------------------------- keys */
  window.addEventListener('keydown', (e) => {
    if (!studioFront() || e.altKey) return; const a = document.activeElement, tag = a && a.tagName ? a.tagName.toLowerCase() : '';
    if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !/^(range|checkbox|radio|button)$/.test(a.type)) || (a && a.isContentEditable) || document.querySelector('dialog[open]') || $o('ozEnvChooser')) return;
    const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey, take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'escape' && SC.armed && !locked()) { disarm(); setPlaceTool(false); return; }
    if (SC.tool !== 'select' || locked() || S.mode === 'drive') return;
    if (mod && k === 'z') { take(); if (e.shiftKey) redo(); else undo(); return; } if (mod && k === 'y') { take(); redo(); return; }
    if (mod && k === 'a') { take(); select(AD.list().filter((it) => !it.hidden).map((it) => it.id)); return; }
    if (mod && k === 'd') { take(); if (SC.sel.size) duplicate(null, 2, 0); return; }
    if (mod) return;
    if (k === 'escape') { if (SC.drag || SC.press) { SC.drag = SC.press = null; take(); } else if (SC.mode !== 'select') { setMode('select'); take(); } else if (SC.sel.size) { select([]); take(); } return; }
    if (!SC.sel.size) return; // the letters below act on a selection; without one they are the engine's
    if (k === 'delete' || k === 'backspace') { take(); remove(); } else if (k === 'g') { take(); setMode('move'); } else if (k === 'r') { take(); setMode('rotate'); } else if (k === 'k') { take(); setMode('scale'); }
    else if (k === 'f') { take(); frame(); } else if (k === 'h') { take(); hide(); }
  }, true);

  /* ================================================================ the editor's pane: the selection in numbers */
  const pane = document.createElement('div'); pane.className = 'ozs-pane';
  pane.innerHTML = `<div class="ozs-modes" role="group" aria-label="What a drag does">${Object.entries(MODES).map(([m, [label, ic, key]]) => `<button type="button" class="ozs-mode" data-mode="${m}" title="${label}${key ? ' (' + key + ')' : ''}">${svg(ic, 16)}<span>${label}</span>${key ? '<kbd>' + key + '</kbd>' : ''}</button>`).join('')}</div>
    <div class="ozs-what"><b id="ozsWhat">Nothing selected</b><small id="ozsWhatSub"></small></div>
    <div class="ozs-fields">
      <label class="ozs-wide">Name <input id="ozsName" type="text" maxlength="80" placeholder="(its asset’s name)" /></label>
      <label>X <span>east, m</span><input id="ozsX" type="number" step="0.5" /></label><label>Z <span>south, m</span><input id="ozsZ" type="number" step="0.5" /></label>
      <label>Turn <span>degrees</span><input id="ozsYaw" type="number" step="5" min="0" max="360" /></label><label>Size <span id="ozsSizeUnit">×</span><input id="ozsScale" type="number" step="0.05" min="0.01" /></label>
      <label class="ozs-check ozs-wide"><input id="ozsHidden" type="checkbox" /> Hidden <small>stays in the scene and the project, is not drawn and not driven into</small></label>
    </div>
    <div class="ozs-acts"><button type="button" class="stu-btn" id="ozsDup" title="A copy 2 m to the east (Ctrl+D)">${svg('copy', 14)}<span>Duplicate</span></button><button type="button" class="stu-btn" id="ozsFrame" title="Bring the view round it (F)">${svg('frame', 14)}<span>Frame</span></button><button type="button" class="stu-btn ozs-danger" id="ozsDel" title="Remove from the scene (Delete)">${svg('trash', 14)}<span>Delete</span></button></div>
    <div class="ozs-snap"><label class="ozs-check"><input id="ozsSnap" type="checkbox" /> Snap moves to a grid of</label><input id="ozsGrid" type="number" min="0.1" max="100" step="0.1" value="1" aria-label="Grid, metres" /> m <small>(and turns to 15°; Shift does that for one drag)</small></div>
    <div class="ozs-acts"><button type="button" class="stu-btn" id="ozsUndo" title="Undo (Ctrl+Z)">${svg('undo', 14)}<span>Undo</span></button><button type="button" class="stu-btn" id="ozsRedo" title="Redo (Ctrl+Shift+Z)">${svg('redo', 14)}<span>Redo</span></button></div>
    <small class="ozs-note">A placed object has a place on the terrain, a turn about the vertical and one size: the forest draws its instances that way, so there is no tilt and no stretching along one axis.</small>`;
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart']) pane.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  let paneAdded = false, paneShown = false;
  function paneMount() { const s = ST(); if (paneAdded || !s || !s.addPane) return !!paneAdded; s.addPane('scene', 'Selection', pane, () => ({ title: SC.sel.size > 1 ? SC.sel.size + ' objects' : (AD.get(SC.primary) || { label: 'Selection' }).label, sub: 'Scene object', icon: 'cube' })); paneAdded = true; return true; }
  const q = (id) => pane.querySelector('#' + id);
  function selSync() {
    if (KIOSK) return; const s = ST(), want = SC.sel.size > 0 && (SC.tool === 'select' || SC.pane);
    if (paneMount() && want !== paneShown) { paneShown = want; s.showPane('scene', want); } else if (paneShown && s && s.editorHead) s.editorHead();
    const it = AD.get(SC.primary), n = SC.sel.size, typing = pane.contains(document.activeElement) ? document.activeElement : null, put = (id, v) => { const el = q(id); if (el !== typing) el.value = v; };
    q('ozsWhat').textContent = !n ? 'Nothing selected' : n > 1 ? n + ' objects selected' : it ? it.name || it.label : ''; q('ozsWhatSub').textContent = it ? (n > 1 ? 'the numbers are the last one picked: ' : '') + it.label + (it.source === 'veg' ? ' · a plant of the vegetation engine' : '') : 'Click an object in the view or in Contents.';
    for (const el of pane.querySelectorAll('.ozs-fields input, #ozsDup, #ozsFrame, #ozsDel')) el.disabled = !it;
    if (it) { put('ozsName', it.name); put('ozsX', +it.x.toFixed(2)); put('ozsZ', +it.z.toFixed(2)); put('ozsYaw', +(it.yaw * 180 / Math.PI).toFixed(1)); put('ozsScale', +it.scale.toFixed(3)); q('ozsHidden').checked = it.hidden; q('ozsSizeUnit').textContent = it.source === 'veg' ? 'height, m' : it.key.includes(':') ? '× its real size' : 'm, about'; }
    for (const b of pane.querySelectorAll('.ozs-mode')) { const on = SC.tool === 'select' && b.dataset.mode === SC.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    q('ozsSnap').checked = SC.snap; if (q('ozsGrid') !== typing) q('ozsGrid').value = SC.grid; q('ozsUndo').disabled = !SC.hist.canUndo; q('ozsRedo').disabled = !SC.hist.canRedo; q('ozsUndo').title = 'Undo' + (SC.hist.canUndo ? ': ' + SC.hist.peek() : '') + ' (Ctrl+Z)';
    barSync(); treeRender();
  }
  pane.addEventListener('click', (e) => { const b = e.target.closest('.ozs-mode'); if (b) { setMode(b.dataset.mode); selSync(); } });
  const field = (id, fn) => q(id).addEventListener('change', () => { const it = AD.get(SC.primary); if (it) fn(it, q(id)); });
  field('ozsName', (it, el) => set(it.id, { name: el.value }));
  field('ozsX', (it, el) => { const v = +el.value; if (Number.isFinite(v)) move(null, v - it.x, 0); });
  field('ozsZ', (it, el) => { const v = +el.value; if (Number.isFinite(v)) move(null, 0, v - it.z); });
  field('ozsYaw', (it, el) => { const v = +el.value; if (Number.isFinite(v)) write('Turn', ids().map((id) => ({ id, yaw: v * Math.PI / 180 }))); });
  field('ozsScale', (it, el) => { const v = +el.value; if (v > 0) write('Resize', ids().map((id) => ({ id, scale: AD.get(id).source === it.source ? v : AD.get(id).scale * v / it.scale }))); });
  q('ozsHidden').addEventListener('change', (e) => hide(null, e.target.checked));
  q('ozsDup').addEventListener('click', () => duplicate(null, 2, 0)); q('ozsFrame').addEventListener('click', () => frame()); q('ozsDel').addEventListener('click', () => remove());
  q('ozsSnap').addEventListener('change', (e) => { SC.snap = e.target.checked; }); q('ozsGrid').addEventListener('change', (e) => { SC.grid = clamp(+e.target.value || 1, 0.1, 100); e.target.value = SC.grid; });
  q('ozsUndo').addEventListener('click', () => undo()); q('ozsRedo').addEventListener('click', () => redo());

  /* ================================================================ the tool pane: Select's options, the scatter brush's rules */
  let bar = null, rulesBox = null;
  function barMount() {
    const opts = $o('bdOpts'), sbar = $o('bdScatterBar'); if (bar || !opts || !sbar) return !!bar;
    bar = document.createElement('div'); bar.className = 'bb-bar ozs-selbar'; bar.id = 'ozsSelectBar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Select'); bar.hidden = true;
    bar.innerHTML = `<div class="bb-f ozs-wide"><span>A DRAG</span><div class="bb-row ozs-barmodes">${Object.entries(MODES).map(([m, [label, , key]]) => `<button type="button" class="hstyle-button" data-mode="${m}" title="${label}${key ? ' (' + key + ')' : ''}">${label.toUpperCase()}${key ? ' · ' + key : ''}</button>`).join('')}</div></div>
      <div class="bb-f ozs-wide"><span>SELECTION</span><div class="bb-row"><button type="button" class="hstyle-button" data-act="all" title="Everything placed that is shown (Ctrl+A)">ALL</button><button type="button" class="hstyle-button" data-act="none" title="Nothing (Esc)">NONE</button><button type="button" class="hstyle-button" data-act="dup" title="Copy 2 m aside (Ctrl+D)">DUPLICATE</button><button type="button" class="hstyle-button" data-act="hide" title="Hide or show (H)">HIDE</button><button type="button" class="hstyle-button" data-act="del" title="Delete">DELETE</button></div></div>
      <div class="bb-f ozs-wide"><span>HISTORY</span><div class="bb-row"><button type="button" class="hstyle-button" data-act="undo" title="Ctrl+Z">UNDO</button><button type="button" class="hstyle-button" data-act="redo" title="Ctrl+Shift+Z">REDO</button><output id="ozsHistNote"></output></div></div>`;
    opts.append(bar);
    bar.addEventListener('click', (e) => { const m = e.target.closest('[data-mode]'), a = e.target.closest('[data-act]'); if (m) setMode(m.dataset.mode); else if (a) ({ all: () => select(AD.list().filter((it) => !it.hidden).map((it) => it.id)), none: () => select([]), dup: () => duplicate(null, 2, 0), hide: () => hide(), del: () => remove(), undo, redo })[a.dataset.act](); selSync(); });
    // The scatter brush's rules, after its own controls.
    rulesBox = document.createElement('div'); rulesBox.className = 'ozs-rules'; rulesBox.style.display = 'contents';
    const two = (label, a, b, unit, title, step) => `<div class="bb-f ozs-two" title="${title}"><span>${label}</span><input id="${a}" type="number" step="${step || 1}" aria-label="${label}, from" /><i>to</i><input id="${b}" type="number" step="${step || 1}" aria-label="${label}, to" /><em>${unit}</em></div>`;
    rulesBox.innerHTML = `<div class="bb-f bb-checks ozs-wide"><label title="The brush takes placed objects away instead of dropping them: everything under it goes, one undo step a stroke"><input id="ozsErase" type="checkbox" /> Erase with the brush</label></div>
      <div class="bb-f" title="No model is dropped nearer than this to another, or to anything already placed (0: no rule)"><span>SPACING</span><input id="ozsSpacing" type="number" min="0" max="200" step="0.5" aria-label="Minimum spacing, metres" /><output>m apart</output></div>
      ${two('SLOPE', 'ozsSlope0', 'ozsSlope1', '°', 'Only ground between these slopes takes a model')}${two('ELEVATION', 'ozsElev0', 'ozsElev1', 'm', 'Only ground between these elevations takes a model (leave empty for any)')}
      ${two('SIZE', 'ozsSize0', 'ozsSize1', '×', 'Each model is this many times its chosen size, at random in the range', 0.05)}${two('TURN', 'ozsYaw0', 'ozsYaw1', '°', 'Each model faces a direction in this range (0 to 360: any)', 5)}
      <div class="bb-f ozs-wide ozs-pal" title="Several models dropped together, each by its weight. Empty: the chosen model (or Mix)"><span>PALETTE</span><div id="ozsPalette" class="ozs-pal-list"></div><div class="bb-row"><button type="button" class="hstyle-button" id="ozsPalAdd" title="Add the model chosen in the asset browser to the palette">+ CHOSEN MODEL</button><button type="button" class="hstyle-button" id="ozsPalClear">EMPTY</button></div></div>`;
    sbar.append(rulesBox);
    const R = (id) => rulesBox.querySelector('#' + id), rule = (id, key) => R(id).addEventListener('change', () => { setRules({ [key]: R(id).value }); rulesSync(); });
    rule('ozsSpacing', 'spacing'); rule('ozsSlope0', 'slopeMin'); rule('ozsSlope1', 'slopeMax'); rule('ozsElev0', 'elevMin'); rule('ozsElev1', 'elevMax'); rule('ozsSize0', 'scaleMin'); rule('ozsSize1', 'scaleMax'); rule('ozsYaw0', 'yawMin'); rule('ozsYaw1', 'yawMax');
    R('ozsErase').addEventListener('change', (e) => setErase(e.target.checked));
    R('ozsPalAdd').addEventListener('click', () => { const key = SC.armed ? SC.armed.asset : currentItem().item, label = SC.armed ? SC.armed.label : labelOf(key, currentItem(), 'placed'); if (SC.rules.palette.some((p) => p.key === key)) return toast(label + ' is already in the palette'); setRules({ palette: [...SC.rules.palette, { key, weight: 1, label }] }); rulesSync(); });
    R('ozsPalClear').addEventListener('click', () => { setRules({ palette: [] }); rulesSync(); });
    R('ozsPalette').addEventListener('change', (e) => { const i = +e.target.dataset.i; if (!(i >= 0)) return; const p = SC.rules.palette.map((x) => ({ ...x })); p[i].weight = +e.target.value || 1; setRules({ palette: p }); rulesSync(); });
    R('ozsPalette').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; setRules({ palette: SC.rules.palette.filter((_, i) => i !== +b.dataset.rm) }); rulesSync(); });
    rulesSync(); return true;
  }
  function rulesSync() {
    if (!rulesBox) return; const R = (id) => rulesBox.querySelector('#' + id), r = SC.rules, put = (id, v) => { if (document.activeElement !== R(id)) R(id).value = v == null ? '' : v; };
    put('ozsSpacing', r.spacing); put('ozsSlope0', r.slopeMin); put('ozsSlope1', r.slopeMax); put('ozsElev0', r.elevMin); put('ozsElev1', r.elevMax); put('ozsSize0', r.scaleMin); put('ozsSize1', r.scaleMax); put('ozsYaw0', r.yawMin); put('ozsYaw1', r.yawMax); R('ozsErase').checked = SC.erase;
    R('ozsPalette').innerHTML = r.palette.length ? r.palette.map((p, i) => `<div class="ozs-pal-row"><b>${esc(p.label || (resolveAsset(p.key) || { label: p.key }).label)}</b><input type="number" min="0.1" max="100" step="0.1" value="${p.weight}" data-i="${i}" aria-label="Weight" title="Weight" /><button type="button" class="ozs-x" data-rm="${i}" aria-label="Remove from the palette" title="Remove">×</button></div>`).join('') : '<small>Empty: the brush drops the chosen model.</small>';
  }
  function barSync() { if (!barMount()) return; for (const b of bar.querySelectorAll('[data-mode]')) b.classList.toggle('active', SC.tool === 'select' && b.dataset.mode === SC.mode); const n = bar.querySelector('#ozsHistNote'); if (n) n.textContent = SC.hist.size ? SC.hist.size + ' step' + (SC.hist.size === 1 ? '' : 's') : ''; for (const [a, on] of [['undo', SC.hist.canUndo], ['redo', SC.hist.canRedo], ['dup', SC.sel.size], ['hide', SC.sel.size], ['del', SC.sel.size]]) bar.querySelector('[data-act=' + a + ']').disabled = !on; if (rulesBox && rulesBox.querySelector('#ozsErase').checked !== SC.erase) rulesSync(); }

  /* ================================================================ Contents: the objects, by asset */
  const tree = document.createElement('div'); tree.className = 'stu-tg ozs-tree'; tree.setAttribute('role', 'group'); tree.setAttribute('aria-label', 'Scene objects');
  let treeShut = false; try { treeShut = localStorage.getItem('ozone.sceneTreeShut') === '1'; } catch (e) { /* open */ }
  const eyeBtn = (state, what, act) => `<button type="button" class="stu-eye${state === 'some' ? ' mixed' : ''}" data-eye="${act}" aria-pressed="${state === 'all' ? 'false' : 'true'}" title="${state === 'all' ? 'Show ' : 'Hide '}${esc(what)}" aria-label="${state === 'all' ? 'Show ' : 'Hide '}${esc(what)}">${svg(state === 'all' ? 'eyeOff' : 'eye', 16)}</button>`;
  function treeRender(force) {
    if (!tree.isConnected && !force) return; const list = AD.list(), T = SC.tree, groups = C.groupsOf(list, T.q), hid = list.filter((i) => i.hidden).length;
    const sig = JSON.stringify([treeShut, T.q, [...T.shut], [...T.page], [...SC.sel], SC.primary, groups.map((g) => [g.key, g.label, g.hidden, g.items.length, T.shut.has(g.key) && !T.q ? 0 : C.pageOf(g.items, T.page.get(g.key) || 0, C.PER_PAGE).rows.map((i) => [i.id, i.name, i.hidden, Math.round(i.x), Math.round(i.z), +i.scale.toFixed(2)])])]);
    if (sig === T.sig && !force) return; T.sig = sig; const keep = tree.parentNode ? tree.parentNode.scrollTop : 0; tree.classList.toggle('shut', treeShut && !T.q);
    let h = `<div class="stu-row head${list.length && hid === list.length ? ' off' : ''}" role="treeitem" tabindex="0" data-head="1" aria-expanded="${!treeShut}"><button type="button" class="stu-caret" tabindex="-1" data-fold="all" aria-label="${treeShut ? 'Expand' : 'Collapse'} Scene objects">${svg('chev', 14)}</button><span class="stu-ri">${svg('cube', 16)}</span><span class="stu-rl"><b>Scene objects</b><small>${list.length ? list.length.toLocaleString() + ' placed' + (hid ? ' · ' + hid + ' hidden' : '') : 'nothing placed yet'}</small></span><span></span>${list.length ? eyeBtn(hid === list.length ? 'all' : hid ? 'some' : 'none', 'every placed object', 'all') : '<span></span>'}</div><div class="stu-kids" role="group">`;
    if (!list.length) h += '<div class="stu-none">Pick an asset in the asset browser and click the terrain, or scatter with the brush. Each object is listed here.</div>';
    else if (!groups.length) h += '<div class="stu-none">No placed object matches.</div>';
    for (const g of groups) {
      const shut = T.shut.has(g.key) && !T.q, pg = C.pageOf(g.items, T.page.get(g.key) || 0, C.PER_PAGE), selIn = g.items.filter((i) => SC.sel.has(i.id)).length;
      h += `<div class="ozs-g${shut ? ' shut' : ''}" data-key="${esc(g.key)}"><div class="stu-row child ozs-gh${g.hidden === 'all' ? ' off' : ''}${selIn ? ' has' : ''}" role="treeitem" tabindex="0" aria-expanded="${!shut}" title="${esc(g.label)}: click to select them all"><button type="button" class="stu-caret" tabindex="-1" data-fold="g" aria-label="${shut ? 'Expand' : 'Collapse'} ${esc(g.label)}">${svg('chev', 14)}</button><span class="stu-ri">${svg('cube', 14)}</span><span class="stu-rl"><b>${esc(g.label)} · ${g.items.length}${g.items.length !== g.total ? ' of ' + g.total : ''}</b></span><span></span>${eyeBtn(g.hidden, 'every ' + g.label, 'g')}</div>`;
      if (!shut) { h += '<div class="ozs-items" role="group">';
        pg.rows.forEach((it, k) => { h += `<div class="stu-row ozs-it${SC.sel.has(it.id) ? ' sel' : ''}${it.hidden ? ' off' : ''}" role="treeitem" tabindex="0" data-id="${esc(it.id)}" aria-selected="${SC.sel.has(it.id)}"><span></span><span class="ozs-n">${pg.from + k + 1}</span><span class="stu-rl"><b>${esc(it.name || it.label)}</b><small>${it.x.toFixed(0)}, ${it.z.toFixed(0)} · ${it.source === 'veg' ? it.scale.toFixed(1) + ' m' : it.key.includes(':') ? '× ' + it.scale.toFixed(2) : it.scale.toFixed(1) + ' m'}</small></span><span></span>${eyeBtn(it.hidden ? 'all' : 'none', it.name || it.label, 'i')}</div>`; });
        if (pg.pages > 1) h += `<div class="ozs-pager"><button type="button" class="stu-btn" data-page="-1"${pg.page ? '' : ' disabled'}>Previous</button><span>${pg.from + 1}–${pg.from + pg.rows.length} of ${g.items.length}</span><button type="button" class="stu-btn" data-page="1"${pg.page < pg.pages - 1 ? '' : ' disabled'}>Next ${C.PER_PAGE}</button></div>`;
        h += '</div>'; }
      h += '</div>';
    }
    tree.innerHTML = h + '</div>'; if (tree.parentNode) tree.parentNode.scrollTop = keep;
  }
  tree.addEventListener('click', (e) => {
    e.stopPropagation(); const g = e.target.closest('.ozs-g'), key = g ? g.dataset.key : null, T = SC.tree, items = () => C.groupsOf(AD.list(), T.q).find((x) => x.key === key)?.items || [];
    const fold = e.target.closest('[data-fold]'), eye = e.target.closest('[data-eye]'), pg = e.target.closest('[data-page]'), row = e.target.closest('.ozs-it');
    if (fold) { if (fold.dataset.fold === 'all') { treeShut = !treeShut; try { localStorage.setItem('ozone.sceneTreeShut', treeShut ? '1' : '0'); } catch (err) { /* */ } } else if (T.shut.has(key)) T.shut.delete(key); else T.shut.add(key); return treeRender(); }
    if (eye) { const w = eye.dataset.eye, l = w === 'all' ? AD.list() : w === 'g' ? items() : [AD.get(eye.closest('.ozs-it').dataset.id)].filter(Boolean); if (l.length) hide(l.map((i) => i.id), !l.every((i) => i.hidden)); return; }
    if (pg) { const n = (T.page.get(key) || 0) + +pg.dataset.page; T.page.set(key, Math.max(0, n)); return treeRender(); }
    if (row) { SC.pane = true; select([row.dataset.id], e.ctrlKey || e.metaKey ? 'toggle' : e.shiftKey ? 'add' : null); return; }
    if (e.target.closest('.ozs-gh')) { SC.pane = true; select(items().map((i) => i.id), e.ctrlKey || e.metaKey || e.shiftKey ? 'add' : null); return; }
    if (e.target.closest('[data-head]')) { treeShut = !treeShut; treeRender(); }
  });
  tree.addEventListener('dblclick', (e) => { const row = e.target.closest('.ozs-it'); if (row) { select([row.dataset.id]); frame(); } });
  tree.addEventListener('keydown', (e) => { const row = e.target.closest('.stu-row'); if (!row || e.target !== row) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const rows = [...tree.querySelectorAll('.stu-row')], i = rows.indexOf(row); rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && row.dataset.id) { e.preventDefault(); remove([row.dataset.id]); } });
  /** Studio's Contents (studio.js tocRender) puts this after its own groups, and passes its search on. */
  Object.assign(API, { treeEl: (qtext) => { SC.tree.q = String(qtext || ''); treeRender(true); return tree; }, treeFilter: (qtext) => { qtext = String(qtext || ''); if (qtext === SC.tree.q) return; SC.tree.q = qtext; treeRender(); } });

  /* ================================================================ following Studio */
  window.addEventListener('ozone-designenv', (e) => { // the Objects environment opens with the Select tool in hand, unless something else already is
    if (!e.detail || e.detail.id !== 'objects' || playing()) return; setTimeout(() => { if (!toolNow() && !SC.armed && window.TerrainExplorer && TerrainExplorer.setTool && document.body.dataset.denv === 'objects') TerrainExplorer.setTool('select'); }, 0); });
  // A new terrain or another project: its own objects, nothing selected, a history of its own.
  let terrainSig = '';
  const terrainNow = () => S.source + '|' + Math.round(S.width) + 'x' + Math.round(S.depth) + '|' + (S.origin ? S.origin.join(',') : '');
  setInterval(() => {
    const sig = terrainNow(); if (sig !== terrainSig) { terrainSig = sig; SC.hist.clear(); SC.txn = null; SC.sel.clear(); SC.primary = null; SC.brush = null; C.ensureIds(S.placed, typeof placedId === 'function' ? placedId : null); fire('terrain'); selSync(); return; }
    if (C.ensureIds(S.placed, typeof placedId === 'function' ? placedId : null)) fire('change'); // an item a module pushed for itself, or one from before ids
    if (SC.armed && toolNow() !== 'place') disarm();
    if (SC.tool === 'select' && toolNow() !== 'select') toolSet(null); // another tool was taken up by a switch of its own
    treeRender(); barSync();
  }, 700);
  window.addEventListener('ozone-placed', () => { treeRender(); });
  window.addEventListener('ozone-project', () => setTimeout(() => { SC.hist.clear(); SC.sel.clear(); SC.primary = null; C.ensureIds(S.placed, typeof placedId === 'function' ? placedId : null); selSync(); }, 0));
  loaded(); setTimeout(selSync, 0);
})();
