/* node --test test/*.test.js — the road design engine on synthetic ground with known answers. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../sculpt.js'), R = require('../road.js');
const N = 201, SIZE = 200;
const plane = (fn) => { const v = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[j * N + i] = fn((i / (N - 1) - 0.5) * SIZE, (j / (N - 1) - 0.5) * SIZE); return v; };
const G = (v) => S.makeGrid(v, N, N, SIZE, SIZE);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const run = (v, params, pts = [[-80, 0], [80, 0]]) => { const g = G(v), op = { type: 'road', pts, params }, r = S.evaluate(g, v, op, {}), out = v.slice(); if (r.box) S.writeBox(g, out, r.box, r.out); return { g, op, r, out, res: R.result(op) }; };
const codes = (r, lv) => r.warnings.filter((w) => !lv || w.level === lv).map((w) => w.code);

test('registered with the sculpt engine; stationing is written k+mmm', () => { assert.equal(S.KIND.road, 'line'); assert.equal(R.fmtSta(1234.4), '1+234'); assert.equal(R.fmtSta(7), '0+007'); });
test('a crowned road on flat ground at a constant elevation: crown, shoulder, ditch, backslope', () => {
  const { g, r, out } = run(plane(() => 100), { profile: 'grade', zStart: 100, gradePct: 0, surfaceWidth: 6, shoulderWidth: 1, crossfallPct: 2, shoulderSlopePct: 4, ditchDepth: 0.6, ditchForeHV: 3, ditchWidth: 0.5, cutHV: 2 });
  assert.deepEqual(r.errors, []);
  near(S.sample(g, out, 0, 0), 100, 0.005, 'crown'); near(S.sample(g, out, 0, -3), 100 - 0.06, 0.01, 'edge of the travelled way (2 % over 3 m)');
  near(S.sample(g, out, 0, 4), 100 - 0.06 - 0.04, 0.01, 'shoulder edge (hinge)'); near(S.sample(g, out, 0, 4 + 1.8 + 0.25), 99.9 - 0.6, 0.02, 'ditch bottom 0.6 m below the hinge');
  near(S.sample(g, out, 0, -(4 + 1.8 + 0.5 + 0.8)), 99.3 + 0.4, 0.03, 'backslope at 2:1 rising toward the ground'); near(S.sample(g, out, 0, 12), 100, 0.01, 'untouched beyond');
});
test('in fill: fill slopes, no ditch; a one-way crossfall falls to the side named', () => {
  const { g, r, out } = run(plane(() => 100), { profile: 'grade', zStart: 102, gradePct: 0, surfaceWidth: 6, shoulderWidth: 0, crown: 'left', crossfallPct: 2, fillHV: 2 });
  near(S.sample(g, out, 0, -3), 102 - 0.06, 0.01, 'left edge (north of an eastward road) low'); near(S.sample(g, out, 0, 3), 102 + 0.06, 0.01, 'right edge high');
  near(S.sample(g, out, 0, 3 + 2), 102.06 - 1, 0.03, 'fill slope 2:1'); assert.ok(r.stats.fillM3 > 160 * 6 * 1.9, 'fill volume ' + r.stats.fillM3); assert.ok(r.stats.cutM3 < 1);
});
test('replace semantics: the road evaluated on its own result changes nothing', () => {
  const v = plane((x, z) => 100 + 0.04 * x + 0.03 * z), p = { profile: 'ground', surfaceWidth: 6, maxGradePct: 6 }, pts = [[-80, -20], [0, 10], [80, 0]];
  const a = run(v, p, pts); assert.ok(a.r.stats.cutM3 + a.r.stats.fillM3 > 100);
  const c = run(a.out, { profile: 'grade', zStart: 100, gradePct: 1, surfaceWidth: 6 }, pts), d = run(c.out, { profile: 'grade', zStart: 100, gradePct: 1, surfaceWidth: 6 }, pts);
  near(d.r.stats.cutM3 + d.r.stats.fillM3, 0, 1, 'a fixed grade converges exactly');
});
test('ground-following profile is held within the maximum grade', () => {
  const v = plane((x) => 100 + 0.15 * x), r = run(v, { profile: 'ground', maxGradePct: 8, surfaceWidth: 5 });
  assert.ok(r.res.maxGrade <= 0.0805, 'max grade ' + r.res.maxGrade);
});
test('PVIs with a parabolic vertical curve of length K × |A|', () => {
  const V = R.pviProfile([{ s: 0, z: 100 }, { s: 100, z: 104 }, { s: 200, z: 100 }], 10); // +4 % then −4 %: A = −8 %, L = 80 m
  const c = V.curves[0]; near(c.L, 80, 1e-9); assert.equal(c.type, 'crest');
  near(V.at(60), 102.4, 1e-9, 'BVC on the tangent'); near(V.at(100), 104 - 0.08 * 80 / 8, 1e-9, 'mid-curve: PVI elevation less A·L/800'); near(V.at(140), 102.4, 1e-9, 'EVC');
  const short = R.pviProfile([{ s: 0, z: 100 }, { s: 20, z: 101 }, { s: 200, z: 100 }], 50).curves[0]; assert.ok(short.short && short.L <= 18 + 1e-9);
});
test('quantities: zones and the mass-haul ordinate add up; surfacing from the template', () => {
  const r = run(plane((x, z) => 100 + 0.02 * z * z / 10), { profile: 'grade', zStart: 100.5, gradePct: 0, surfaceWidth: 6, shoulderWidth: 0.5, surfaceThk: 0.15, baseThk: 0.3 }, [[-60, -10], [60, 10]]);
  const z = r.r.meta.byZone, net = Object.values(z).reduce((s, q) => s + q.cutM3 - q.fillM3, 0); near(net, -r.r.stats.netM3, 1, 'zones');
  const h = r.res.q.haul; near(h[h.length - 1].ordinateM3, -r.r.stats.netM3, 1, 'last mass-haul ordinate = net');
  near(r.r.meta.surfacingM3, 6 * 0.15 * r.res.A.L, 1e-6); near(r.r.meta.baseM3, 7 * 0.3 * r.res.A.L, 1e-6);
});
test('checks: tight curves, steep grades, and the reminder about culverts', () => {
  const pts = []; for (let a = 0; a <= Math.PI; a += 0.1) pts.push([20 * Math.cos(a), 20 * Math.sin(a)]);
  const r = run(plane(() => 100), { designSpeed: 60, surfaceWidth: 6 }, pts); assert.ok(codes(r.r).includes('radius'), JSON.stringify(codes(r.r)));
  const s = run(plane((x) => 100 + 0.14 * x), { profile: 'grade', zStart: 88.8, gradePct: 14, maxGradePct: 10 }); assert.ok(codes(s.r).includes('grade'));
  assert.ok(codes(s.r, 'info').includes('culverts'));
  assert.ok(S.validate(G(plane(() => 0)), { type: 'road', pts: [[-50, 0], [50, 0]], params: { surfaceWidth: 0 } }).length);
});
