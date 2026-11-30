/* node --test test/  — the sculpting engine on synthetic ground with known answers. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../sculpt.js'), H = require('../hydrology.js');
const W = 201, SIZE = 200; // 1 m cells
const plane = (fn) => { const v = new Float32Array(W * W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) v[j * W + i] = fn((i / (W - 1) - 0.5) * SIZE, (j / (W - 1) - 0.5) * SIZE); return v; };
const G = (v) => S.makeGrid(v, W, W, SIZE, SIZE);
const flat = () => plane(() => 100), tilt = () => plane((x) => 100 - 0.05 * x); // falls 5 % to the east
const sq = (r, cx = 0, cz = 0) => [[cx - r, cz - r], [cx + r, cz - r], [cx + r, cz + r], [cx - r, cz + r]];
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);

test('grade to elevation: a 20 m square raised 2 m on flat ground, vertical edge', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'grade', pts: sq(10), params: { mode: 'elevation', value: 102, tieHV: null } });
  assert.deepEqual(r.errors, []); near(r.stats.fillM3, 20 * 20 * 2, 1, 'fill'); assert.equal(r.stats.cutM3, 0); near(r.stats.maxFillM, 2, 1e-4);
  assert.ok(r.warnings.some((w) => w.code === 'vertical'));
});
test('tie-in slope: 2:1 embankment reaches grade 4 m out and adds the frustum volume', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'platform', pts: sq(10), params: { elevation: 102, cutHV: 2, fillHV: 2 } });
  const out = v.slice(); S.writeBox(g, out, r.box, r.out);
  near(S.sample(g, out, 12, 0), 101, 0.02, '2 m out'); near(S.sample(g, out, 14.5, 0), 100, 0.02, 'past the toe');
  // frustum: base 28 × 28 (toe), top 20 × 20, height 2  →  h/3 (A1 + A2 + √(A1 A2)); the grid samples it at 1 m
  near(r.stats.fillM3, 2 / 3 * (784 + 400 + 560), 1162.7 * 0.06, 'frustum');
  assert.ok(!r.warnings.some((w) => w.code === 'no-daylight' || w.code === 'edge'));
});
test('a slope that cannot daylight inside the limit is reported, not clipped quietly', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'platform', pts: sq(10), params: { elevation: 110, cutHV: 4, fillHV: 4, tieLimit: 15 } });
  assert.ok(r.warnings.some((w) => w.code === 'no-daylight'), JSON.stringify(r.warnings));
  const e = S.evaluate(g, v, { type: 'platform', pts: sq(10, 85, 0), params: { elevation: 106, cutHV: 3, fillHV: 3 } });
  assert.ok(e.warnings.some((w) => w.code === 'edge'), JSON.stringify(e.warnings));
});
test('grade to slope: a plane falling 4 % along the grade line', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'slope', pts: sq(15), line: [[-15, 0], [15, 0]], params: { mode: 'slope', slopePct: 4, zStart: 100.6, tieHV: 2 } });
  const out = v.slice(); S.writeBox(g, out, r.box, r.out);
  near(S.sample(g, out, -15, 0), 100.6, 0.01); near(S.sample(g, out, 0, 5), 100.0, 0.01); near(S.sample(g, out, 15, -5), 99.4, 0.01);
  const b = S.evaluate(g, v, { type: 'slope', pts: sq(15), line: [[0, -10], [0, 10]], params: { mode: 'between', zStart: 101, zEnd: 99, tieHV: 2 } }), o2 = v.slice(); S.writeBox(g, o2, b.box, b.out);
  near(S.sample(g, o2, 3, -10), 101, 0.01); near(S.sample(g, o2, -3, 10), 99, 0.01);
});
test('balanced platform on a tilted site: cut ≈ fill', () => {
  const v = tilt(), g = G(v), op = { type: 'platform', pts: sq(15), params: { elevation: 0, cutHV: 2, fillHV: 2 } };
  const e = S.balancedElevation(g, v, op); near(e, 100, 0.05, 'balance at the centre elevation');
  const r = S.evaluate(g, v, { ...op, params: { ...op.params, elevation: e } }); near(r.stats.cutM3, r.stats.fillM3, 2);
});
test('channel: trapezoid cut, asymmetric banks, volume and grade', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'channel', pts: [[-40, 0], [40, 0]], params: { width: 2, depth: 1, shape: 'trapezoid', leftHV: 1, rightHV: 3, profile: 'depth' } });
  const out = v.slice(); S.writeBox(g, out, r.box, r.out);
  near(S.sample(g, out, 0, 0), 99, 0.01, 'bed'); near(S.sample(g, out, 0, -1.5), 99.5, 0.02, 'left bank (north of an eastward line) at 1:1'); near(S.sample(g, out, 0, 2.5), 99.5, 0.02, 'right bank at 3:1');
  assert.equal(r.stats.fillM3, 0); near(r.stats.cutM3, 80 * (2 * 1 + 0.5 * 1 * 1 + 0.5 * 3 * 1), 80 * 4 * 0.12, 'prism ≈ area × length (plus rounded ends)');
  const gr = S.evaluate(g, v, { type: 'channel', pts: [[-40, 20], [40, 20]], params: { width: 1, depth: 0.5, shape: 'v', leftHV: 2, rightHV: 2, profile: 'grade', gradePct: 1 } });
  near(gr.meta.bedStart - gr.meta.bedEnd, 0.8, 0.01, '1 % over 80 m'); near(gr.meta.gradePct, 1, 0.01);
});
test('channel bed above the ground is reported', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'channel', pts: [[-40, 0], [40, 0]], params: { width: 2, shape: 'trapezoid', leftHV: 2, rightHV: 2, profile: 'ends', zStart: 99, zEnd: 101 } });
  assert.ok(r.warnings.some((w) => w.code === 'perched'));
});
test('berm: crest height, width and tapered ends; only ever fill', () => {
  const v = flat(), g = G(v), r = S.evaluate(g, v, { type: 'berm', pts: [[-30, 0], [30, 0]], params: { mode: 'height', height: 1.5, crestWidth: 2, leftHV: 2, rightHV: 2, ends: 'taper', taper: 6 } });
  const out = v.slice(); S.writeBox(g, out, r.box, r.out);
  near(S.sample(g, out, 0, 0), 101.5, 0.01); near(S.sample(g, out, 0, 3), 100.5, 0.02, 'side slope 2:1'); near(S.sample(g, out, -30, 0), 100, 0.02, 'tapered to the ground at the end');
  assert.equal(r.stats.cutM3, 0); assert.ok(r.stats.fillM3 > 0);
  const bl = S.evaluate(g, v, { type: 'berm', pts: [[-30, 0], [30, 0]], params: { mode: 'height', height: 1.5, crestWidth: 2, leftHV: 2, rightHV: 2, ends: 'blunt' } });
  assert.ok(bl.warnings.some((w) => w.code === 'vertical'));
});
test('a berm across a slope makes a closed depression, and says so', () => {
  const v = plane((x, z) => 100 - 0.03 * x + 0.004 * z * z), g = G(v); // a valley falling east
  const r = S.evaluate(g, v, { type: 'berm', pts: [[20, -30], [20, 30]], params: { mode: 'height', height: 2, crestWidth: 2, leftHV: 2, rightHV: 2, ends: 'round' } });
  assert.ok(r.warnings.some((w) => w.code === 'sink'), JSON.stringify(r.warnings)); assert.ok(r.meta.sinks.storageM3 > 10);
});
test('pond: floor, inside slopes, rim, storage to the overflow and a spillway that daylights', () => {
  const v = tilt(), g = G(v), r = S.evaluate(g, v, { type: 'pond', pts: sq(15), params: { bottomElev: 97.5, overflowElev: 99.5, sideHV: 3, outerHV: 3, freeboard: 0.3, spillWidth: 3, embank: true } });
  assert.deepEqual(r.errors, []); const out = v.slice(); S.writeBox(g, out, r.box, r.out);
  near(S.sample(g, out, 0, 0), 97.5, 0.01, 'floor'); near(S.sample(g, out, 0, -12), 98.8, 0.03, 'inside slope: 3 m in from the rim at 99.8');
  assert.ok(r.meta.storageM3 > 300 && r.meta.storageM3 < 30 * 30 * 2, 'storage ' + r.meta.storageM3); assert.ok(r.meta.spill.daylights, 'spillway reaches lower ground on a falling site');
  near(S.sample(g, out, r.meta.spill.at[0], r.meta.spill.at[1]), 99.5, 0.06, 'sill at the overflow elevation');
  const bad = S.evaluate(g, v, { type: 'pond', pts: sq(4), params: { bottomElev: 95, overflowElev: 99.5, sideHV: 3 } });
  assert.ok(bad.warnings.some((w) => w.code === 'no-floor'), 'slopes meeting above the floor are reported');
  assert.ok(S.evaluate(g, v, { type: 'pond', pts: sq(15), params: { bottomElev: 100, overflowElev: 99, sideHV: 3 } }).errors.length);
});
test('breakline holds a line; blending interpolates between the edge and the breakline', () => {
  const v = flat(), g = G(v), ops = [{ type: 'breakline', pts: [[-20, 0], [20, 0]], params: { kind: 'crest', elev: 'ends', zStart: 102, zEnd: 102, blend: 0, protect: true } },
    { type: 'smooth', pts: sq(15), params: { mode: 'blend', strength: 1, feather: 0 } }];
  const d = S.replay(g, v, ops); near(S.sample(g, d.values, 0, 0), 102, 0.001, 'the breakline is held'); const mid = S.sample(g, d.values, 0, 7);
  assert.ok(mid > 100.5 && mid < 101.6, 'between the crest (102) and the edge (100): ' + mid); near(S.sample(g, d.values, 0, 16), 100, 0.001, 'outside untouched');
  assert.ok(d.results[1].warnings.some((w) => w.code === 'held'));
});
test('restore puts the source back', () => {
  const v = flat(), g = G(v), d = S.replay(g, v, [{ type: 'grade', pts: sq(10), params: { mode: 'offset', value: -1, tieHV: 2 } }, { type: 'smooth', pts: sq(20), params: { mode: 'restore', strength: 1, feather: 0 } }]);
  near(S.sample(g, d.values, 0, 0), 100, 0.001); assert.equal(S.stats(g, v, d.values).cutM3 < 1, true);
});
test('brush: one pass raises about the set depth, lowers symmetrically, and replays exactly', () => {
  const v = flat(), g = G(v), sp = S.dabSpacing(g, 6), pts = []; for (let x = -30; x <= 30; x += sp) pts.push([x, 0]);
  const up = { type: 'brush', pts, params: { mode: 'raise', radius: 6, depth: 1, hardness: 0.3 } }, a = S.replay(g, v, [up]), b = S.replay(g, v, [up]);
  near(S.sample(g, a.values, 0, 0), 101, 0.12, 'centre of one pass'); assert.deepEqual(a.values, b.values);
  const both = S.replay(g, v, [up, { ...up, params: { ...up.params, mode: 'lower' } }]); assert.ok(S.stats(g, v, both.values).areaM2 < 5, 'raise then lower cancels');
  const fl = S.replay(g, tilt(), [{ type: 'brush', pts: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], params: { mode: 'flatten', radius: 5, strength: 1, target: 100, hardness: 0.5 } }]);
  near(S.sample(g, fl.values, 1.5, 0), 100, 0.01, 'flattened to the target');
});
test('validation: self-crossing outline, out of bounds, bad slopes', () => {
  const v = flat(), g = G(v), err = (op) => S.evaluate(g, v, op).errors;
  assert.ok(err({ type: 'grade', pts: [[-10, -10], [10, 10], [10, -10], [-10, 10]], params: { mode: 'elevation', value: 101, tieHV: 2 } }).some((e) => /crosses itself/.test(e)));
  assert.ok(err({ type: 'grade', pts: sq(10, 150, 0), params: { mode: 'elevation', value: 101, tieHV: 2 } }).some((e) => /outside the terrain/.test(e)));
  assert.ok(err({ type: 'platform', pts: sq(10), params: { elevation: 101, cutHV: 0, fillHV: 2 } }).some((e) => /greater than 0/.test(e)));
  assert.ok(err({ type: 'berm', pts: [[0, 0], [10, 0]], params: { mode: 'height', height: 1, crestWidth: 1, leftHV: -2, rightHV: 2 } }).length);
  assert.ok(S.evaluate(g, v, { type: 'platform', pts: sq(10), params: { elevation: 103, cutHV: 0.5, fillHV: 0.5 } }).warnings.some((w) => w.code === 'steep'));
});
test('the source is never written, and nodata is reported', () => {
  const v = flat(), keep = v.slice(), g = G(v); const d = S.replay(g, v, [{ type: 'grade', pts: sq(10), params: { mode: 'elevation', value: 105, tieHV: 2 } }], { nodata: (x) => x > 0 });
  assert.deepEqual(v, keep); assert.ok(d.results[0].warnings.some((w) => w.code === 'nodata'));
});
test('layers: lifts from the ground up, material layers from the finished surface down', () => {
  const v = flat(), g = G(v), d = S.replay(g, v, [{ type: 'grade', pts: sq(10), params: { mode: 'elevation', value: 101, tieHV: null } }]);
  const L = S.layerVolumes(g, v, d.values, { lift: 0.3, layers: [{ name: 'Topsoil', thickness: 0.15 }, { name: 'Subsoil', thickness: 0.35 }] }), A = 400;
  assert.equal(L.fillLifts.length, 4); near(L.fillLifts[0], 0.3 * A, 0.5); near(L.fillLifts[3], 0.1 * A, 0.5);
  near(L.layers[0].volumeM3, 0.15 * A, 0.5); near(L.layers[1].volumeM3, 0.35 * A, 0.5); near(L.restM3, 0.5 * A, 0.5); near(L.layers[0].volumeM3 + L.layers[1].volumeM3 + L.restM3, L.fillM3, 0.01);
});
test('sections: a profile along a line and a cross-section through a channel', () => {
  const v = flat(), g = G(v), op = { type: 'channel', pts: [[-40, 0], [40, 0]], params: { width: 2, depth: 1, shape: 'trapezoid', leftHV: 2, rightHV: 2 } }, d = S.replay(g, v, [op]);
  const x = S.crossSection(g, [v, d.values], op.pts, 40, 6, 0.5), mid = x[Math.floor(x.length / 2)]; near(mid.v[0], 100, 1e-3); near(mid.v[1], 99, 0.01); near(x[0].v[1], 100, 0.01);
  const dp = S.designProfile(g, v, op); near(dp[0].z, 99, 0.01); assert.equal(dp[0].ground, 100);
});

/* ---- drainage ---- */
const N = 101, AN = (fn) => { const z = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) z[j * N + i] = fn(i * 2 - 100, j * 2 - 100); return z; };
test('routing as-is keeps a basin; filling gives it a spill and an overflow path', () => {
  const z = AN((x, y) => 100 - 0.03 * x - 3 * Math.exp(-(x * x + y * y) / 200)), raw = S.routeRaw(z, N, 2, 2); assert.ok(raw.pits >= 1, 'the basin is a pit when preserved');
  const F = H.compute(z, N, 2, 2, { breach: false, channelAreaM2: 2000 }), D = S.depressions(z, F.filled, F.dir, N, 2, 2, { minDepth: 0.1, minAreaM2: 20 });
  assert.equal(D.list.length, 1); const d = D.list[0]; assert.ok(d.maxDepthM > 1 && d.storageM3 > 100, JSON.stringify({ d: d.maxDepthM, s: d.storageM3 })); assert.ok(d.spill >= 0 && d.path.length > 5, 'overflow path leaves the basin');
  assert.ok((d.spill % N) > 50, 'it spills on the downhill (east) side');
});
test('a berm moves the divide: the catchment of a point changes on the design surface', () => {
  const z = AN((x, y) => 100 - 0.03 * x + 0.0004 * y * y), k = 50 * N + 90, A0 = S.catchment(H.compute(z, N, 2, 2, { breach: false }).dir, N, k, 4).areaM2;
  const z2 = z.slice(); for (let j = 30; j <= 70; j++) { z2[j * N + 60] += 4; } // a wall across the valley
  const A1 = S.catchment(S.routeRaw(z2, N, 2, 2).dir, N, k, 4).areaM2; assert.ok(A1 < A0 * 0.8, `preserved: ${A0} → ${A1}`);
  const B = S.basins(S.routeRaw(z2, N, 2, 2).dir, N, 4); assert.ok(S.divides(B, N, 400).length > 0);
});
test('a ditch narrower than an analysis cell still reaches the analysis grid', () => {
  const v = flat(), g = G(v), d = S.replay(g, v, [{ type: 'channel', pts: [[-60, 7.3], [60, 7.3]], params: { width: 0.4, depth: 1, shape: 'rect', profile: 'depth' } }]);
  const dl = S.deltaToAnalysis(g, v, d.values, 101); let row = 0; for (let i = 25; i < 75; i++) { let m = 0; for (let j = 0; j < 101; j++) m = Math.min(m, dl[j * 101 + i]); if (m < -0.9) row++; } assert.equal(row, 50, 'continuous along its length');
  assert.equal(S.deltaToAnalysis(g, v, v, 101), null);
});
