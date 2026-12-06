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

/* ---- roads from a mapped network (NSRN) */
test('mapped classes read as the right template; unpaved locals become gravel', () => {
  assert.equal(R.networkClass({ cls: 'AR' }), 'AR'); assert.equal(R.networkClass({ cls: '', desc: 'Resource Road' }), 'RA'); assert.equal(R.networkClass({ cls: 'ZZ' }), 'LO');
  const p = R.networkParams({ cls: 'LO', paved: false, name: 'Pine St' }); assert.equal(p.surface, 'gravel'); assert.equal(p.name, 'Pine St');
  assert.equal(R.networkParams({ cls: 'EX', paved: true }).surface, 'paved'); assert.equal(R.networkParams({ cls: 'EX' }).name, 'Expressway');
});
test('clipping a line to the terrain box keeps only the parts inside, split where it leaves and comes back', () => {
  const parts = R.clipToBox([[-200, 0], [0, 0], [0, 200], [50, 200], [50, 0], [200, 0]], [-100, -100, 100, 100]);
  assert.equal(parts.length, 2); near(parts[0][0][0], -100, 1e-9); near(parts[0][parts[0].length - 1][1], 100, 1e-9); near(parts[1][parts[1].length - 1][0], 100, 1e-9);
  assert.deepEqual(R.clipToBox([[200, 200], [300, 300]], [-100, -100, 100, 100]), []);
});
test('pieces of one road are joined, the through road across a junction too; short stubs dropped; the bigger road last', () => {
  const roads = [
    { line: [[-90, 0], [0, 0]], name: 'Main St', cls: 'CO', paved: true }, { line: [[0, 0], [40, 0]], name: 'Main St', cls: 'CO', paved: true },
    { line: [[40, 0], [90, 0]], name: 'Main St', cls: 'CO', paved: true }, { line: [[40, 0], [40, 80]], name: 'Side Rd', cls: 'LO', paved: true },
    { line: [[-20, -50], [-20, -40]], name: 'Stub', cls: 'LA', paved: false },
  ];
  const c = R.fromNetwork(roads, 200, 200, { margin: 4 }); assert.deepEqual(c.map((x) => x.name), ['Side Rd', 'Main St'], 'local first, collector last; Main St one road through the T');
  near(c[1].lengthM, 180, 1e-6); near(R.fromNetwork([{ line: [[-200, 10], [200, 10]], cls: 'LO' }], 200, 200, { margin: 4 })[0].lengthM, 192, 1e-6, 'clipped at the 4 m margin');
  const { ops, skipped, joins } = R.networkOps(G(plane(() => 100)), c); assert.equal(ops.length, 2); assert.equal(skipped.length, 0);
  assert.ok(ops.every((o) => o.type === 'road' && o.params.source === 'NSRN' && o.params.id));
  const side = ops.find((o) => o.params.name === 'Side Rd'), main = ops.find((o) => o.params.name === 'Main St'), edge = main.params.surfaceWidth / 2 + main.params.shoulderWidth;
  assert.equal(joins.length, 1); assert.ok(side.params.joinStart && !side.params.joinEnd && !main.params.joinStart && !main.params.joinEnd);
  near(side.pts[0][1] + side.params.overlapStart, edge, 0.3, 'the side road is cut back to the main road\'s shoulder edge, running on under it by its overlap'); near(side.params.overlapStart, 0.5, 1e-6, 'a square meeting overlaps half a metre'); near(side.params.flareStart, 6, 1e-9, 'a 6 m curb return on a paved local road');
  assert.ok(ops.indexOf(side) < ops.indexOf(main), 'the side road is laid first');
});
test('a lesser road crossing a bigger one is split there, each half joining it', () => {
  const c = R.fromNetwork([{ line: [[-90, 0], [90, 0]], name: 'Big Rd', cls: 'AR', paved: true }, { line: [[10, -80], [10, 80]], name: 'Cross St', cls: 'LO', paved: true }], 200, 200);
  assert.deepEqual(c.map((x) => x.name), ['Cross St', 'Cross St', 'Big Rd']);
  const { ops, joins } = R.networkOps(G(plane(() => 100)), c); assert.equal(ops.length, 3); assert.equal(joins.length, 2, JSON.stringify(joins));
});
test('junctions in the ground: the side road keeps clear of the main road; the main road\'s curb opens across the mouth', () => {
  const v = plane(() => 100), g = G(v), urban = { edge: 'curb', curbHeight: 0.3, ditch: false, profile: 'grade', zStart: 100, gradePct: 0 };
  const c = R.fromNetwork([{ line: [[-90, 0], [90, 0]], name: 'Main St', cls: 'CO', paved: true }, { line: [[20, 0], [20, 80]], name: 'Side Rd', cls: 'LO', paved: true }], 200, 200, { params: { ...R.NETWORK_CLASS.LO.params, ...urban } });
  const { ops } = R.networkOps(g, c); const side = ops.find((o) => o.params.name === 'Side Rd'), main = ops.find((o) => o.params.name === 'Main St');
  const rp = S.replay(g, v, [side, main], {}), out = rp.values, mainRes = R.result(main), W = main.params.surfaceWidth / 2, q = R.sideParts(main.params, -1), offCurb = W + q.g + q.c + 0.75; // on the grass strip behind the curb
  const curbTop = 100 - 0.02 * W - 0.08 * q.g + 0.3 + 0.02 * 0.75 - 0.0; // the side road leaves to the south (+z): the main road's right side
  near(S.sample(g, out, -60, offCurb), curbTop, 0.03, 'the curb stands away from the junction'); near(S.sample(g, out, 20, offCurb), 100, 0.03, 'and is opened across the side road\'s mouth (the side road\'s own surface there)');
  const sw = side.params.surfaceWidth / 2; assert.ok(R.covers(R.result(side), 20 + sw + 4, W + q.g + 0.05), 'the curb return widens the side road where it meets');
  assert.ok(!R.covers(R.result(side), 20 + sw + 1, W + q.g + 20), 'and is its own width again a return radius along');
  assert.ok(mainRes && rp.protect.some((p) => p === 2), 'carriageways recorded for later roads');
});
test('a loop is designed as two roads, since a centreline cannot cross itself', () => {
  const ring = []; for (let k = 0; k <= 24; k++) { const a = (k / 24) * 2 * Math.PI; ring.push([40 * Math.cos(a), 40 * Math.sin(a)]); }
  const c = R.fromNetwork([{ line: ring, name: 'Circle Dr', cls: 'LO', paved: true }], 200, 200); assert.equal(c.length, 1);
  const { ops } = R.networkOps(G(plane(() => 100)), c); assert.equal(ops.length, 2); assert.ok(ops.every((o) => R.validate(G(plane(() => 100)), o).length === 0));
});

/* ---- fitting a mapped road to the prism the elevation already shows */
const onFill = plane((x, z) => { const a = Math.abs(z); return a <= 4 ? 101 : a <= 6 ? 101 - (a - 4) / 2 : 100; }); // an 8 m top, 1 m up, 2:1 fill slopes
const ditched = plane((x, z) => { const a = Math.abs(z); return a <= 3.5 ? 100 : a <= 5 ? 100 - 0.6 * (a - 3.5) / 1.5 : a <= 6 ? 99.4 : a <= 7.2 ? 99.4 + 0.6 * (a - 6) / 1.2 : 100; }); // a 7 m top, ditches 0.6 m deep
test('the prism a built road shows is measured: its top width, and its ditches where it has them', () => {
  const line = [[-80, 0], [80, 0]], a = R.measurePrism(G(onFill), onFill, line), b = R.measurePrism(G(ditched), ditched, line), c = R.measurePrism(G(plane(() => 100)), plane(() => 100), line);
  near(a.topWidth, 8, 1.2, 'fill top'); assert.ok(a.ditchDepth < 0.15, 'no ditch on a fill: ' + a.ditchDepth); near(a.stations, 16, 0);
  near(b.topWidth, 7, 1.2, 'ditched top'); near(b.ditchDepth, 0.6, 0.15, 'ditch depth below the edge');
  assert.equal(c.topWidth, null, 'flat ground shows no prism'); assert.equal(c.found, false);
});
test('a mapped road is held within the prism: no wider than its top, no deeper ditch, the grade line on the built surface', () => {
  const M = R.measurePrism(G(ditched), ditched, [[-80, 0], [80, 0]]), big = R.networkParams({ cls: 'EX', paved: true });
  const { params: P, fit } = R.fitToPrism(big, M);
  assert.ok(P.surfaceWidth + 2 * P.shoulderWidth <= M.topWidth + 1e-9, 'surface and shoulders inside the top'); assert.ok(P.ditchDepth <= M.ditchDepth + 1e-9); assert.ok(fit.changed.length >= 2);
  assert.equal(P.profile, 'ground'); assert.equal(P.raise, 0);
  const small = R.networkParams({ cls: 'LA' }), f2 = R.fitToPrism(small, R.measurePrism(G(onFill), onFill, [[-80, 0], [80, 0]]));
  assert.equal(f2.params.surfaceWidth, small.surfaceWidth, 'a narrower template is not widened'); assert.equal(f2.params.ditch, false, 'no ditch where none shows');
});
test('designed on its own prism, a fitted road moves little earth; the class template unfitted moves much more', () => {
  const v = ditched, line = [[-80, 0], [80, 0]], cand = R.fromNetwork([{ line, cls: 'EX', name: 'Hwy' }], 200, 200);
  const fitted = R.networkOps(G(v), cand, { values: v }).ops[0], raw = R.networkOps(G(v), cand).ops[0];
  const m = (op) => { const r = S.evaluate(G(v), v, op, {}); return r.stats.cutM3 + r.stats.fillM3; }, mf = m(fitted), mr = m(raw);
  assert.ok(mf < mr / 4, `fitted ${mf.toFixed(0)} m³ vs unfitted ${mr.toFixed(0)} m³`); assert.ok(fitted.params.prism && fitted.params.prism.topWidth > 5);
});
test('the NSRN lane count sets the width; the extra classes read as themselves', () => {
  assert.equal(R.lanesOf({ desc: 'ROAD - Local - 4 Lanes - Paved' }), 4); assert.equal(R.lanesOf({ desc: 'DRIVEWAY' }), null);
  near(R.networkParams({ cls: 'LO', desc: 'ROAD - Local - 2 Lanes - Paved' }).surfaceWidth, 6.8, 1e-9); near(R.networkParams({ cls: 'LO', desc: 'ROAD - Local - 1 Lane - Unpaved', paved: false }).surfaceWidth, 3, 1e-9);
  assert.equal(R.networkClass({ cls: 'LO', desc: 'RAMP - 1 Lane - Paved' }), 'RP'); assert.equal(R.networkClass({ cls: 'DR', desc: 'DRIVEWAY' }), 'DR'); assert.equal(R.networkClass({ cls: 'TR', desc: 'TRAIL  - No Vehicular Traffic' }), 'TR'); assert.equal(R.networkClass({ cls: 'LC' }), 'LC');
});
test('a road cut into a hillside reads as wide as it is, and a line mapped off the road finds it', () => {
  const hill = plane((x, z) => (z > 7 ? 100.5 + 0.15 * (z - 7) : z < -1 ? 99.5 + 0.15 * (z + 1) : 100 + 0.02 * (z - 3))); // an 8 m bench from z −1 to 7 on 15 % ground: a cut face above it, a fill edge below
  const M = R.measurePrism(G(hill), hill, [[-80, 0], [80, 0]]); assert.ok(M.topWidth <= 8 + 1e-9 && M.topWidth >= 8 - 2.01, 'bench width never wider than it is, at most a cell short at each edge: ' + M.topWidth); near(M.offset, -3, 1, 'band centre 3 m right of a line drawn eastward (z grows south = right)');
  const cand = R.fromNetwork([{ line: [[-80, 0], [80, 0]], cls: 'LO', desc: 'ROAD - Local - 2 Lanes - Paved', name: 'Bench Rd' }], 200, 200), op = R.networkOps(G(hill), cand, { values: hill }).ops[0];
  assert.ok(op.params.recentred, 'moved onto the road'); near(op.pts[Math.floor(op.pts.length / 2)][1], 3, 1, 'centreline on the bench'); assert.ok(op.params.surfaceWidth + 2 * op.params.shoulderWidth <= op.params.prism.topWidth + 1e-9);
});
test('a street section: gutter, curb, grass strip and sidewalk in the ground, as designed', () => {
  const P = { profile: 'grade', zStart: 100, gradePct: 0, surfaceWidth: 7, crossfallPct: 2, edge: 'curb', gutterWidth: 0.5, curbHeight: 0.15, curbWidth: 0.15, boulevard: 1.5, sidewalk: 1.6, walkSlopePct: 2, cutHV: 2, fillHV: 2 };
  const { g, r, out } = run(plane(() => 99.8), P), sec = {}, res = R.result({ type: 'road', pts: [[-80, 0], [80, 0]], params: P }) || r;
  assert.deepEqual(r.errors || [], []);
  const A = R.result(run(plane(() => 99.8), P).op).A, at = (o) => (R.section(A, R.norm(P), 50, o, true, sec), { z: sec.z, zone: sec.zone });
  near(at(0).z, 100, 1e-9); assert.equal(at(3.6).zone, 'gutter'); near(at(4).z, 100 - 0.07 - 0.04, 1e-6, 'gutter flow line'); assert.equal(at(4.1).zone, 'curb');
  near(at(4.15).z, 100 - 0.11 + 0.15, 1e-6, 'top of curb 0.15 m above the flow line'); assert.equal(at(4.6).zone, 'boulevard'); assert.equal(at(6.0).zone, 'sidewalk'); assert.equal(at(-6.0).zone, 'sidewalk');
  near(sec.h, 3.5 + 0.5 + 0.19 + 1.5 + 1.6, 1e-9, 'back of walk'); assert.equal(at(8).zone, 'cut', 'beyond the back of walk, a side slope');
  near(S.sample(g, out, 0, 5.5), 100.04 + 0.02 * 1.3, 0.03, 'grass strip in the ground'); assert.ok(r.meta && r.stats.fillM3 > 0);
  const q = R.result(run(plane(() => 99.8), { ...P, sidewalkSides: 'left' }).op); assert.ok(q.q.sidewalkM2 > 0); const qb = R.result(run(plane(() => 99.8), P).op); near(qb.q.sidewalkM2, 2 * q.q.sidewalkM2, 1);
});
test('drawn strips follow the parts: a street has gutters, curbs, grass and sidewalks; a curb return widens the travelled way', () => {
  const P = { profile: 'grade', zStart: 100, gradePct: 0, surfaceWidth: 7, edge: 'curb', flareEnd: 6, joinEnd: true };
  const res = R.result(run(plane(() => 100), P).op), strips = R.surfaceStrips(res, 1), zones = strips.map((x) => x.zone + x.side);
  for (const z of ['road0', 'gutter1', 'curb1', 'boulevard1', 'sidewalk1', 'gutter-1', 'sidewalk-1']) assert.ok(zones.includes(z), z);
  const road = strips.find((x) => x.zone === 'road').rows, first = road[0], last = road[road.length - 1];
  near(first[first.length - 1].o, 3.5, 1e-6); near(last[last.length - 1].o, 3.5 + 6, 1e-6, 'the full return at the end');
});
test('fitting a street to a narrow prism gives way grass first, then sidewalk, then the travelled way', () => {
  const base = { ...R.NETWORK_CLASS.LO.params, ...R.URBAN_EDGE, surfaceWidth: 6.8 };
  const f1 = R.fitToPrism(base, { topWidth: 12, ditchDepth: 0 }).params; near(f1.surfaceWidth, 6.8, 1e-9); assert.ok(f1.boulevard < 1.5 && f1.sidewalk === 1.5);
  assert.ok(f1.surfaceWidth + R.hingeOut(f1, 1) + R.hingeOut(f1, -1) <= 12 + 1e-9);
  const f2 = R.fitToPrism(base, { topWidth: 8.5, ditchDepth: 0 }).params; assert.equal(f2.boulevard, 0); assert.ok(f2.sidewalk < 1.5); assert.ok(f2.surfaceWidth + R.hingeOut(f2, 1) + R.hingeOut(f2, -1) <= 8.5 + 1e-9);
  assert.equal(R.networkParams({ cls: 'LO', desc: 'ROAD - Local - 2 Lanes - Paved' }, null, 'curb').edge, 'curb'); assert.notEqual(R.networkParams({ cls: 'EX' }, null, 'curb').edge, 'curb', 'no curb on an expressway');
});
test('every drawn strip is a grid: the same number of points in every row, curb returns or not', () => {
  const res = R.result(run(plane(() => 100), { profile: 'grade', zStart: 100, gradePct: 0, surfaceWidth: 7, edge: 'curb', flareStart: 6, flareEnd: 8, joinStart: true, joinEnd: true }).op);
  for (const st of R.surfaceStrips(res, 1)) { const n = st.rows[0].length; assert.ok(st.rows.every((r) => r.length === n), st.zone + st.side); }
});
