/* node --test test/*.test.js — the rings of tiles round the square: which are wanted, where they lie, and their meshes. */
const test = require('node:test'), assert = require('node:assert');
const R = require('../rings.js');
const T = 500;

test('a level tile is the 3 × 3 block of the level below, centred on the square', () => {
  const a = R.rect(1, 0, 0, T, T), b = R.block(0, 10, -20, T, T);
  assert.deepStrictEqual([a.x0, a.z0, a.sx, a.sz], [-750, -750, 1500, 1500]);
  assert.deepStrictEqual(b, { x0: -750, z0: -750, x1: 750, z1: 750 });
  assert.deepStrictEqual(R.over(0, 260, -240, T, T), [1, 0]); assert.deepStrictEqual(R.over(1, 760, 0, T, T), [1, 0]);
  assert.strictEqual(R.reach(T, T, 3), 6750); assert.strictEqual(R.levelsFor(500, 500), 3); assert.strictEqual(R.levelsFor(2000, 2000), 2);
});

test('over the square: eight level-0 tiles and nine of each coarser level, never the square, horizon first', () => {
  const w = R.wanted(30, -40, T, T, 3);
  assert.strictEqual(w.length, 8 + 9 + 9); assert.ok(!w.some((t) => t.k === 0 && t.ix === 0 && t.iz === 0));
  assert.strictEqual(new Set(w.map((t) => t.key)).size, w.length); assert.deepStrictEqual(w.map((t) => t.k), w.map((t) => t.k).slice().sort((a, b) => b - a));
  for (let k = 0; k < 3; k++) { const d = w.filter((t) => t.k === k).map((t) => t.dist); assert.deepStrictEqual(d, d.slice().sort((a, b) => a - b)); }
});

test('the blocks follow the viewer: tiles are added ahead and dropped behind', () => {
  const here = new Set(R.wanted(0, 0, T, T, 3).map((t) => t.key)), there = new Set(R.wanted(2600, 0, T, T, 3).map((t) => t.key));
  assert.ok([...there].some((k) => !here.has(k)) && [...here].some((k) => !there.has(k)));
  assert.ok(there.has(R.key(0, 5, 0)) && there.has(R.key(0, 6, 1)) && !there.has(R.key(0, 1, 0)));
  assert.ok(there.has(R.key(0, 4, 0)), 'away from the square its own level-0 neighbours are ordinary tiles');
  // every point within a tile of the viewer is covered by some level-0 tile or by the square
  for (const [x, z] of [[2600, 0], [-900, 1300], [0, 0]]) { const w = R.wanted(x, z, T, T, 1); for (let a = 0; a < 40; a++) { const px = x + (a % 8 - 3.5) * 140, pz = z + (Math.floor(a / 8) - 2) * 240;
    const inSquare = Math.abs(px) <= T / 2 && Math.abs(pz) <= T / 2, inTile = w.some((t) => px >= t.x0 && px <= t.x0 + t.sx && pz >= t.z0 && pz <= t.z0 + t.sz); assert.ok(inSquare || inTile, `covered at ${px}, ${pz}`); } }
});

test('a tile mesh: the lattice spans the tile, normals point up a plane, the skirt hangs from the rim', () => {
  const n = 9, r = R.rect(0, 1, 0, T, T), h = R.sample(n, r, (x, z) => 50 + 0.1 * x), m = R.mesh(h, n, r, 20);
  assert.strictEqual(m.verts.length, (n * n + 4 * (n - 1)) * 6); assert.strictEqual(m.indices.length, ((n - 1) * (n - 1) + 4 * (n - 1)) * 6); assert.strictEqual(m.top, (n - 1) * (n - 1) * 6);
  assert.deepStrictEqual([m.verts[0], m.verts[2]], [r.x0, r.z0]); const last = (n * n - 1) * 6; assert.deepStrictEqual([m.verts[last], m.verts[last + 2]], [r.x0 + r.sx, r.z0 + r.sz]);
  const k = (4 * n + 4) * 6, len = Math.hypot(m.verts[k + 3], m.verts[k + 4], m.verts[k + 5]); assert.ok(Math.abs(len - 1) < 1e-5);
  assert.ok(Math.abs(m.verts[k + 3] / m.verts[k + 4] + 0.1) < 1e-4, 'the normal leans down the slope (−dh/dx)'); assert.ok(Math.abs(m.verts[k + 5]) < 1e-6);
  assert.ok(Math.abs(m.ymin - (50 + 0.1 * r.x0)) < 1e-3 && Math.abs(m.ymax - (50 + 0.1 * (r.x0 + r.sx))) < 1e-3);
  const s0 = n * n * 6; assert.deepStrictEqual([m.verts[s0], m.verts[s0 + 2]], [m.verts[0], m.verts[2]]); assert.ok(Math.abs(m.verts[s0 + 1] - (m.verts[1] - 20)) < 1e-4);
  assert.ok(Math.max(...m.indices) < n * n + 4 * (n - 1));
  // the top is wound like the terrain's own mesh: (k, k+n, k+1)
  assert.deepStrictEqual(Array.from(m.indices.slice(0, 3)), [0, n, 1]);
});

test('heights are read back bilinearly inside a tile and not outside it', () => {
  const n = 5, r = R.rect(0, -1, 2, T, 400), f = (x, z) => 10 + 0.02 * x - 0.03 * z, h = R.sample(n, r, f);
  for (const [x, z] of [[r.x0 + 1, r.z0 + 1], [r.x0 + 333, r.z0 + 201], [r.x0 + r.sx, r.z0 + r.sz]]) assert.ok(Math.abs(R.heightIn(h, n, r, x, z) - f(x, z)) < 1e-3);
  assert.strictEqual(R.heightIn(h, n, r, r.x0 - 5, r.z0 + 5), null);
});

test('the box asked of a raster service puts pixel centres on the lattice', () => {
  const n = 65, r = R.rect(0, 1, 0, T, T), mpd = { lat: 111000, lon: 78000 }, bb = R.geoBox(r, n, [45, -63], mpd);
  const px = (bb.east - bb.west) / n, firstCentre = bb.west + px / 2, lastCentre = bb.east - px / 2;
  assert.ok(Math.abs((firstCentre + 63) * mpd.lon - r.x0) < 1e-6 && Math.abs((lastCentre + 63) * mpd.lon - (r.x0 + r.sx)) < 1e-6);
  assert.ok(bb.north > bb.south); const py = (bb.north - bb.south) / n; assert.ok(Math.abs((45 - (bb.north - py / 2)) * mpd.lat - r.z0) < 1e-6, 'row 0 is the north (−z) edge');
});

test('a level asked for as one raster is cut back into its tiles, and a tile with no data is told apart', () => {
  const n = 5, tiles = R.wanted(0, 0, T, T, 1), g = R.group(tiles, n), f = (x, z) => 100 + 0.01 * x + 0.02 * z;
  assert.deepStrictEqual([g.nx, g.nz, g.r.x0, g.r.z0, g.r.sx, g.r.sz], [13, 13, -750, -750, 1500, 1500]);
  const big = R.sample(g.nx, g.r, f); // square lattice here, so one n serves both axes
  for (const t of tiles) { const h = R.cut(big, g, t, n), own = R.sample(n, t, f); for (let k = 0; k < h.length; k++) assert.ok(Math.abs(h[k] - own[k]) < 1e-3, t.key); }
  const t = tiles[0], ox = (t.ix - g.i0) * (n - 1), oz = (t.iz - g.j0) * (n - 1), gap = big.slice(); gap[(oz + 2) * g.nx + ox + 2] = NaN;
  const h = R.cut(gap, g, t, n); assert.ok(h.every((v) => v === v), 'a gap is filled'); assert.strictEqual(h[2 * n + 2], Math.min(...R.cut(big, g, t, n).filter((v, k) => k !== 2 * n + 2)));
  const none = big.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) none[(oz + j) * g.nx + ox + i] = NaN; assert.strictEqual(R.cut(none, g, t, n), null);
  const bb = R.geoBox(g.r, g.nx, [45, -63], { lat: 111000, lon: 78000 }, g.nz), px = (bb.east - bb.west) / g.nx; assert.ok(Math.abs((bb.west + px / 2 + 63) * 78000 - g.r.x0) < 1e-6);
});
