'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../plancad.js');
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('plancad: bearings from north, clockwise (north is −z), and points at a bearing', () => {
  assert.ok(near(C.bearing([0, 0], [0, -10]), 0)); assert.ok(near(C.bearing([0, 0], [10, 0]), 90)); assert.ok(near(C.bearing([0, 0], [0, 10]), 180)); assert.ok(near(C.bearing([0, 0], [-10, 0]), 270));
  const p = C.polar([5, 5], 10, 90); assert.ok(near(p[0], 15) && near(p[1], 5)); const q = C.polar([0, 0], 10, 45); assert.ok(near(C.bearing([0, 0], q), 45) && near(C.dist([0, 0], q), 10));
});

test('plancad: snapping to points first, then bearing steps (with the grid along them), then the grid', () => {
  const verts = [[10, 10], [50, 0]];
  assert.deepEqual(C.snap([10.4, 9.8], { verts, tol: 1 }).p, [10, 10]); assert.equal(C.snap([10.4, 9.8], { verts, tol: 1 }).kind, 'vertex');
  assert.equal(C.snap([12, 9.8], { verts, tol: 1 }).kind, null);
  const a = C.snap([10, -1], { angle: 15, anchor: [0, 0] }); assert.equal(a.kind, 'angle'); assert.ok(near(C.bearing([0, 0], a.p), 90, 1e-3)); assert.ok(near(C.dist([0, 0], a.p), Math.hypot(10, 1), 1e-3));
  const ag = C.snap([10.3, -6.2], { angle: 45, anchor: [0, 0], grid: 5 }); assert.ok(near(C.bearing([0, 0], ag.p), 45, 1e-3) && near(C.dist([0, 0], ag.p), 10, 1e-3), 'length to the grid along the bearing');
  assert.deepEqual(C.snap([7.4, -2.6], { grid: 5 }).p, [5, -5]); assert.equal(C.snap([7.4, -2.6], { grid: 5 }).kind, 'grid');
  assert.equal(C.snap([1, 1], {}).kind, null);
  assert.ok(near(C.autoGrid(24), 1) && near(C.autoGrid(2), 20) && near(C.autoGrid(240), 0.1));
});

test('plancad: typed points — length<bearing, a bare length toward the pointer, offsets and places', () => {
  let r = C.parseEntry('25<90', [0, 0]); assert.deepEqual(r.p, [25, 0]);
  r = C.parseEntry('10@0', [5, 5]); assert.deepEqual(r.p, [5, -5]);
  r = C.parseEntry('20', [0, 0], [0, 7]); assert.deepEqual(r.p, [0, 20], 'toward the pointer (south)');
  r = C.parseEntry('@10,-5', [1, 1]); assert.deepEqual(r.p, [11, 6], 'east 10, south 5');
  r = C.parseEntry('10,5', [1, 1]); assert.deepEqual(r.p, [11, -4], 'relative with a last point');
  r = C.parseEntry('#120,80', [1, 1]); assert.deepEqual(r.p, [120, -80]);
  r = C.parseEntry('120 80', null); assert.deepEqual(r.p, [120, -80], 'a place, with no last point');
  for (const bad of ['', 'abc', '25<', '-3<10']) assert.ok(C.parseEntry(bad, [0, 0], [1, 1]).error, bad);
  assert.ok(C.parseEntry('25<40', null).error); assert.ok(C.parseEntry('25', [0, 0], null).error); assert.ok(C.parseEntry('@1,1', null).error);
});

test('plancad: measuring a line and an outline; the formats', () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]], m = C.measure(sq, true);
  assert.equal(m.sides.length, 3); assert.ok(near(m.total, 30)); assert.ok(near(m.perimeter, 40)); assert.ok(near(m.area, 100)); assert.ok(near(m.sides[0].brg, 90));
  assert.equal(C.measure(sq, false).area, undefined);
  assert.equal(C.fmtLen(4.25), '4.25 m'); assert.equal(C.fmtLen(42.25), '42.3 m'); assert.equal(C.fmtLen(1250), '1.25 km'); assert.equal(C.fmtBrg(5.4), '005°'); assert.equal(C.fmtBrg(359.7), '000°');
  assert.equal(C.fmtArea(250), '250 m²'); assert.equal(C.fmtArea(25000), '2.50 ha'); assert.equal(C.fmtXY([3, -4]), 'E 3.0 · N 4.0');
});

test('plancad: design modes and their tools; wired into the page, the plan view and the ribbon', () => {
  assert.deepEqual(C.MODE_IDS, ['biomes', 'earthworks', 'watercourse', 'road', 'waterbody', 'geology']);
  for (const id of C.MODE_IDS.slice(1)) { assert.ok(C.TOOLSETS[id].length >= 3, id); for (const t of C.TOOLSETS[id]) { assert.ok(C.ICONS[t.icon], id + ' ' + t.k + ' icon'); assert.equal(typeof t.act, 'function'); assert.equal(t.on(), false, 'nothing in hand without the studios'); } }
  assert.equal(C.mode, 'biomes'); assert.equal(C.setMode('road'), 'road'); assert.equal(C.mode, 'road'); assert.equal(C.setMode('nonsense'), 'road'); C.setMode('biomes');
  const fs = require('fs'), path = require('path'), r = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), html = r('index.html');
  assert.ok(html.indexOf('"plancad.js"') > 0 && html.indexOf('"plancad.js"') < html.indexOf('"studio.js"') && html.indexOf('"studio.js"') < html.indexOf('"planview.js"'), 'before the ribbon and the plan view');
  assert.ok(r('sw.js').includes("'./plancad.js'"));
  const pv = r('planview.js'); for (const id of ['pvModes', 'pvModeTools', 'pvMeasure', 'pvCad', 'pvSnapV', 'pvSnapG', 'pvSnapA', 'pvEntry']) assert.ok(pv.includes(`id="${id}"`), id);
  const st = r('studio.js'); assert.ok(/id: 'design', label: 'Design'/.test(st)); for (const gone of ["id: 'navigate'", "id: 'paint', label", "id: 'hydrology'", "label: 'Models', sec"]) assert.ok(!st.includes(gone), gone + ' merged');
});

test('plancad: shapes — rectangle, 3-point rectangle, circle and arc', () => {
  const r = C.shapePoints('rect', [[0, 0], [10, -5]]); assert.equal(r.closed, true); assert.deepEqual(r.pts, [[0, 0], [10, 0], [10, -5], [0, -5]]); assert.ok(near(C.area(r.pts), 50));
  assert.equal(C.shapePoints('rect', [[0, 0]]), null, 'one corner is not yet a rectangle'); assert.equal(C.shapePoints('rect', [[0, 0], [0, 5]]), null, 'no width');
  const q = C.shapePoints('rect3', [[0, 0], [10, 10], [0, 20]]); assert.equal(q.pts.length, 4); assert.ok(near(C.area(q.pts), 200, 1e-6), 'side √200 by width √200');
  assert.ok(near(C.dist(q.pts[1], q.pts[2]), C.dist(q.pts[0], q.pts[3])) && near(C.dist(q.pts[0], q.pts[1]), Math.hypot(10, 10)), 'opposite sides equal');
  const dot = (a, b, c) => (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]); assert.ok(near(dot(q.pts[0], q.pts[1], q.pts[2]), 0, 1e-6), 'square corners');
  const c = C.shapePoints('circle', [[5, 5], [15, 5]]); assert.ok(c.closed && c.pts.length >= 12 && c.pts.length <= 96); assert.deepEqual(c.pts[0], [15, 5], 'starts at the point clicked');
  for (const p of c.pts) assert.ok(near(C.dist(p, [5, 5]), 10, 1e-3)); assert.ok(Math.abs(C.area(c.pts) - Math.PI * 100) / (Math.PI * 100) < 0.02, 'area within 2 % (sides within 0.1 m of the curve)');
  const big = C.circle([0, 0], [200, 0], 0.1); const step = C.dist(big[0], big[1]); assert.ok(200 - Math.sqrt(200 * 200 - (step / 2) ** 2) <= 0.1 + 1e-6 || big.length === 96, 'sagitta within the tolerance (or the most sides)');
  const a = C.shapePoints('arc', [[-10, 0], [0, -10], [10, 0]]); assert.equal(a.closed, false); assert.deepEqual(a.pts[0], [-10, 0]); assert.deepEqual(a.pts[a.pts.length - 1], [10, 0]);
  for (const p of a.pts) { assert.ok(near(C.dist(p, [0, 0]), 10, 1e-3)); assert.ok(p[1] <= 1e-9, 'the half through the middle point (north)'); }
  const a2 = C.arc([-10, 0], [0, 10], [10, 0]); for (const p of a2) assert.ok(p[1] >= -1e-9, 'the other way round');
  assert.deepEqual(C.arc([0, 0], [5, 0], [10, 0]), [[0, 0], [10, 0]], 'three points on a line: the straight line');
  assert.equal(C.shapeInfo('circle', [[0, 0], [3, 4]]).startsWith('r 5.00 m'), true); assert.equal(C.shapeInfo('rect', [[0, 0], [20, 10]]), '20.0 m × 10.0 m');
});

test('plancad: moving, turning (clockwise on the plan) and the nearest side', () => {
  assert.deepEqual(C.translate([[1, 1], [2, 3]], 10, -1), [[11, 0], [12, 2]]);
  const t = C.rotate([[0, -10]], [0, 0], 90); assert.ok(near(t[0][0], 10) && near(t[0][1], 0), 'north turned 90° is east');
  const back = C.rotate(C.rotate([[3, 7], [-2, 4]], [1, 1], 37), [1, 1], -37); assert.ok(near(back[0][0], 3, 1e-3) && near(back[1][1], 4, 1e-3));
  assert.deepEqual(C.centroid([[0, 0], [10, 0], [10, 10], [0, 10]]), [5, 5]);
  const s = C.nearestSide([[0, 0], [10, 0], [10, 10], [0, 10]], [5, 1], true); assert.equal(s.i, 0); assert.ok(near(s.d, 1) && near(s.q[0], 5));
  const s2 = C.nearestSide([[0, 0], [10, 0], [10, 10], [0, 10]], [-1, 5], true); assert.equal(s2.i, 3, 'the closing side of a ring');
  assert.equal(C.nearestSide([[0, 0], [10, 0], [10, 10], [0, 10]], [-1, 5], false).i, 0, 'a line has no closing side');
});
