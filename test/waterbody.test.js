/* node --test test/*.test.js — the waterbody design engine on synthetic ground with known answers. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../sculpt.js'), B = require('../waterbody.js');
const N = 201, SIZE = 200;
const plane = (fn) => { const v = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[j * N + i] = fn((i / (N - 1) - 0.5) * SIZE, (j / (N - 1) - 0.5) * SIZE); return v; };
const G = (v) => S.makeGrid(v, N, N, SIZE, SIZE);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const circle = (r, n = 48) => Array.from({ length: n }, (_, k) => [r * Math.cos(k / n * 2 * Math.PI), r * Math.sin(k / n * 2 * Math.PI)]);
const sq = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]];
// a bowl: 100 m at the centre rising as (r/20)² to a rim at r = 30 (102.25 m), then falling away
const bowl = () => plane((x, z) => { const r = Math.hypot(x, z); return r <= 30 ? 100 + (r / 20) ** 2 : 102.25 - (r - 30) * 0.1; });
const run = (v, params, pts) => { const g = G(v), op = { type: 'waterbody', pts, params }, r = S.evaluate(g, v, op, {}), out = v.slice(); if (r.box) S.writeBox(g, out, r.box, r.out); return { g, op, r, out, res: B.result(op) }; };
const codes = (r) => r.warnings.map((w) => w.code);

test('registered as a polygon operation that owns its depression', () => { assert.equal(S.KIND.waterbody, 'polygon'); });
test('a natural hollow fills to its spill elevation; the shoreline is the contour, beyond the outline', () => {
  const { r } = run(bowl(), { mode: 'natural', level: 'auto' }, circle(20));
  assert.deepEqual(r.errors, []); near(r.meta.level, 102.25, 0.1, 'spill at the rim (the lowest gap between the grid cells on it)'); assert.equal(r.stats.cutM3 + r.stats.fillM3, 0, 'nothing dug');
  const hL = r.meta.level - 100, rL = 20 * Math.sqrt(hL), V = 2 * Math.PI * (hL * rL * rL / 2 - rL ** 4 / 1600); // ∫(L − z) dA to the level reached
  near(r.meta.areaM2, Math.PI * rL * rL, Math.PI * rL * rL * 0.05, 'area to the contour'); near(r.meta.storageM3, V, V * 0.04, 'storage ∫(L − z) dA');
  assert.ok(codes(r).includes('beyond'), 'water beyond the outline is reported');
});
test('a level given below the spill: its own contour and storage; above the spill: held at the spill, and said', () => {
  const a = run(bowl(), { mode: 'natural', level: 'elevation', levelElev: 101 }, circle(21));
  near(a.r.meta.areaM2, Math.PI * 400, Math.PI * 400 * 0.06); near(a.r.meta.storageM3, 2 * Math.PI * 100, 2 * Math.PI * 100 * 0.06); assert.ok(!codes(a.r).includes('beyond'));
  const b = run(bowl(), { mode: 'natural', level: 'elevation', levelElev: 103 }, circle(21)); near(b.r.meta.level, 102.25, 0.1); assert.ok(codes(b.r).includes('clamped'));
  assert.ok(b.r.meta.pour && Math.hypot(b.r.meta.pour.x, b.r.meta.pour.z) > 28, 'the pour point is on the rim');
});
test('no hollow, nothing held: a natural waterbody on a slope is dry and says so', () => {
  const r = run(plane((x) => 100 - 0.05 * x), { mode: 'natural' }, sq(10)).r; assert.ok(codes(r).includes('dry'));
});
test('an excavated basin: rim, bank, shelf, inside slope and floor; the level is below the lowest rim by the freeboard', () => {
  const { g, r, out } = run(plane(() => 100), { mode: 'excavate', level: 'auto', freeboard: 0.3, maxDepth: 2, shelfDepth: 0.3, shelfWidth: 3, sideHV: 3, edgeHV: 4 }, sq(20));
  near(r.meta.level, 99.7, 0.005); near(S.sample(g, out, 0, 0), 97.7, 0.01, 'floor'); near(S.sample(g, out, -20 + 4, 0), 99.4, 0.01, 'shelf 4 m in');
  near(S.sample(g, out, -20 + 1.2, 0), 99.7, 0.02, 'bank at 4:1 reaches the water level 1.2 m in'); assert.equal(r.stats.fillM3, 0);
  near(r.meta.maxDepthM, 2, 0.01); assert.ok(r.meta.storageM3 > 0 && r.meta.storageM3 < r.stats.cutM3, 'storage below the level is less than the dig');
});
test('stage–area–storage rises with the level; re-applying the dig changes nothing', () => {
  const a = run(plane(() => 100), { mode: 'excavate', maxDepth: 2 }, sq(20)), st = a.res.stage;
  for (let q = 1; q < st.length; q++) { assert.ok(st[q].areaM2 >= st[q - 1].areaM2 && st[q].volumeM3 >= st[q - 1].volumeM3); }
  const b = run(a.out, { mode: 'excavate', maxDepth: 2 }, sq(20)); near(b.r.stats.cutM3, 0, 0.5); near(b.r.meta.level, a.r.meta.level, 1e-4);
});
test('a dug basin breached by low ground: the level drops to the spill of what is left', () => {
  const v = plane((x, z) => (x > 15 && Math.abs(z) < 3 ? 99 : 100)); // a ditch at 99 m from inside the basin, through its shelf, out of the east side
  const r = run(v, { mode: 'excavate', level: 'elevation', levelElev: 99.7, maxDepth: 2 }, sq(28)).r;
  assert.ok(r.meta.level <= 99.05, 'held at the ditch: ' + r.meta.level); assert.ok(codes(r).includes('clamped'));
});
