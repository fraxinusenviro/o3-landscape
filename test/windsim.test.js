/* The Wind Farm Simulator (windsim/): the pure modules, one known answer each, then the whole workflow on a generated site. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const Site = require('../windsim/site.js'), Wind = require('../windsim/wind.js'), Layout = require('../windsim/layout.js'), Civil = require('../windsim/civil.js'), Impact = require('../windsim/impact.js'),
  Viewpoint = require('../windsim/viewpoint.js'), GIS = require('../windsim/gisout.js'), Drawings = require('../windsim/drawings.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const flat = (size, n, h) => Site.fromGrid(new Float32Array(n * n).fill(h == null ? 100 : h), n, size);
const T = Wind.turbine('g50-145');
const farm = (mw) => { const d = Site.synthetic({ seed: 7 }), R = Wind.rose({ prevailing: 250, mean: 7.8 }), sp = Wind.speedups(d, R), cfg = { targetMW: mw }, B = Layout.buildable(d, cfg, T), o = Layout.optimise({ dem: d, rose: R, sp, turbine: T, cfg, build: B }); return { d, R, B, P: o.turbines }; };

test('site: sampling, slope, rasters and exact distances', () => {
  const n = 65, size = 6400, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[i + n * j] = i * 10; // rises 10 m a 100 m cell to the east
  const d = Site.fromGrid(H, n, size); assert.equal(d.cell, 100); assert.ok(Math.abs(Site.height(d, 0, 0) - 320) < 1e-6); assert.ok(Math.abs(Site.height(d, 50, -777) - 325) < 1e-4);
  assert.ok(Math.abs(d.slope[30 + n * 30] - 10) < 1e-4); assert.deepEqual(Site.gradient(d, 0, 0).map((v) => +v.toFixed(4)), [0.1, 0]);
  const M = Site.rasterise(d, [{ t: 'point', pts: [[0, 0]] }]), D = Site.distance(d, M); assert.equal(D[Site.cellOf(d, 0, 0)], 0); assert.ok(Math.abs(D[Site.cellOf(d, 300, 400)] - 500) < 1e-3);
  const P = Site.rasterise(d, [{ t: 'polygon', rings: [[[-500, -500], [500, -500], [500, 500], [-500, 500]], [[-100, -100], [100, -100], [100, 100], [-100, 100]]] }]);
  assert.equal(P[Site.cellOf(d, 300, 300)], 1); assert.equal(P[Site.cellOf(d, 0, 0)], 0, 'a hole is not part of the polygon'); assert.equal(P[Site.cellOf(d, 900, 0)], 0);
});

test('site: a generated site brings terrain, forest, streams, wetlands, dwellings and a way in, and is the same every time', () => {
  const a = Site.synthetic({ seed: 11 }), b = Site.synthetic({ seed: 11 });
  assert.deepEqual(Array.from(a.H.subarray(1000, 1010)), Array.from(b.H.subarray(1000, 1010))); assert.deepEqual(a.receptors, b.receptors);
  for (const cat of ['watercourse', 'wetland', 'habitat', 'dwelling', 'road']) assert.ok(a.constraints.find((L) => L.cat === cat && L.features.length), cat);
  assert.ok(a.receptors.length >= 4 && a.entrance && Site.inside(a, a.entrance.x, a.entrance.z));
  for (const r of a.receptors) assert.equal(Site.sample(a, a.canopy, r.x, r.z), 0, 'a dwelling stands in a clearing');
  let forest = 0; for (const c of a.canopy) if (c > 3) forest++; assert.ok(forest > a.canopy.length * 0.3 && forest < a.canopy.length * 0.95);
});

test('wind: the power curve, the rose and the wake of one rotor on another', () => {
  assert.equal(Wind.power(T, 2), 0); assert.equal(Wind.power(T, 26), 0); assert.equal(Wind.power(T, 14), T.mw); assert.ok(Wind.power(T, 8) > Wind.power(T, 6) && Wind.power(T, 8) < T.mw);
  assert.ok(T.rated > 9 && T.rated < 13 && Math.abs(T.tip - 182.5) < 1e-9);
  const R = Wind.rose({ prevailing: 270, mean: 8, k: 2 }); assert.ok(Math.abs(R.f.reduce((a, b) => a + b, 0) - 1) < 1e-9); assert.equal(R.dirs[R.f.indexOf(Math.max(...R.f))], 270);
  assert.ok(Math.abs(R.f.reduce((a, f, i) => a + f * R.A[i] * Wind.gamma(1.5), 0) - 8) < 1e-6, 'the mean of the rose is the mean asked for');
  assert.deepEqual(Wind.along(270).map((v) => Math.round(v)), [1, 0], 'a west wind travels east'); assert.deepEqual(Wind.along(0).map((v) => Math.round(v)), [-0, 1], 'a north wind travels south');
  assert.equal(Wind.overlap(50, 100, 0), 1); assert.equal(Wind.overlap(50, 100, 200), 0); assert.ok(Math.abs(Wind.overlap(50, 50, 50) - 0.391) < 0.002);
  const d = flat(8000, 65), sp = Wind.speedups(d, R); assert.ok(Math.abs(sp.at(3, 100, 100) - 1) < 1e-6, 'level open ground neither speeds nor slows the wind');
  const one = Wind.energy(d, [{ x: 0, z: 0 }], T, R, sp), inLine = Wind.energy(d, [{ x: -360, z: 0 }, { x: 360, z: 0 }], T, R, sp), across = Wind.energy(d, [{ x: 0, z: -360 }, { x: 0, z: 360 }], T, R, sp);
  assert.equal(one.wakeLossPct, 0); assert.ok(one.cfGross > 0.3 && one.cfGross < 0.6); assert.ok(inLine.wakeLossPct > across.wakeLossPct * 2, 'machines in line with the wind lose more than machines across it');
  assert.ok(Math.abs(inLine.grossMWh - 2 * one.grossMWh) < 1); assert.ok(inLine.per[1].wakeLossPct > inLine.per[0].wakeLossPct, 'the machine downwind of the prevailing wind loses the more');
  const far = Wind.energy(d, [{ x: -1500, z: 0 }, { x: 1500, z: 0 }], T, R, sp); assert.ok(far.wakeLossPct < inLine.wakeLossPct);
  assert.ok(Wind.density(1000) < Wind.density(0) && Math.abs(Wind.density(0) - 1.225) < 1e-9);
});

test('wind: a ridge across the wind speeds it at the crest and slows it in the lee', () => {
  const n = 129, size = 8000, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * size / (n - 1) - size / 2; H[i + n * j] = 100 + 150 * Math.exp(-(x * x) / (2 * 500 * 500)); }
  const d = Site.fromGrid(H, n, size), R = Wind.rose({ prevailing: 270, mean: 8 }), sp = Wind.speedups(d, R), west = R.dirs.indexOf(270);
  assert.ok(sp.at(west, 0, 0) > 1.15); assert.ok(sp.at(west, 900, 0) < 1); assert.ok(sp.at(west, -3500, 0) > 0.97 && sp.at(west, -3500, 0) < 1.03);
  const res = Wind.resource(d, R, sp, T); assert.ok(Site.sample(res.grid, res.cf, 0, 0) > Site.sample(res.grid, res.cf, 2500, 0));
});

test('layout: the capacity asked for, on buildable land, at the spacing, and no worse than where it began', () => {
  const d = Site.synthetic({ seed: 7 }), R = Wind.rose({ prevailing: 250, mean: 7.8 }), sp = Wind.speedups(d, R), cfg = { targetMW: 30, spacingAlong: 6, spacingAcross: 3.5 }, B = Layout.buildable(d, cfg, T);
  assert.ok(B.areaHa > 100); assert.ok(Math.abs(B.reasons.reduce((a, r) => a + r.ha, 0) - d.n * d.n * d.cell * d.cell / 1e4) < 1, 'every hectare is counted once');
  const o = Layout.optimise({ dem: d, rose: R, sp, turbine: T, cfg, build: B }); assert.equal(o.wanted, 6); assert.equal(o.placed, 6); assert.equal(o.shortfallMW, 0);
  for (const p of o.turbines) assert.equal(B.ok[Site.cellOf(d, p.x, p.z)], 1, p.id + ' stands on buildable land');
  const a = Wind.along(250); for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) assert.ok(Layout.ellipseOK(a, o.turbines[i].x - o.turbines[j].x, o.turbines[i].z - o.turbines[j].z, 6 * T.d, 3.5 * T.d));
  assert.ok(o.energy.netMWh >= o.start.netMWh * 0.995); assert.ok(o.energy.cfNet > 0.2 && o.energy.cfNet < 0.65);
  for (const r of d.receptors) assert.ok(Layout.quickNoise(d, o.turbines, T, r.x, r.z) <= 40);
  assert.ok(Layout.audit({ dem: d, rose: R, turbine: T, cfg, build: B }, o.turbines).every((q) => q.ok));
  const bad = Layout.audit({ dem: d, rose: R, turbine: T, cfg, build: B }, [{ id: 'A', x: d.receptors[0].x + 50, z: d.receptors[0].z }, { id: 'B', x: d.receptors[0].x + 150, z: d.receptors[0].z }]);
  assert.ok(!bad[0].ok && bad[0].issues.some((s) => /Dwellings/.test(s)) && bad[0].issues.some((s) => /spacing/.test(s)));
  assert.deepEqual(Layout.optimise({ dem: d, rose: R, sp, turbine: T, cfg, build: B }).turbines, o.turbines, 'the same inputs give the same layout');
  const hard = Layout.buildable(d, { ...cfg, maxSlopePct: 2 }, T); assert.ok(hard.areaHa < B.areaHa);
});

test('civil: corners take the radius, and a grade line keeps the grade and the curve limits', () => {
  const C = Civil.criteria(T); assert.equal(C.minRadius, 60); assert.equal(C.maxGradePct, 10);
  const f = Civil.fillet([[0, 0], [500, 0], [500, 500]], 60); assert.equal(f.curves.length, 1); assert.ok(f.curves[0].ok && Math.abs(f.curves[0].deflection - 90) < 1e-6);
  for (const p of f.line) { const dc = Math.hypot(p[0] - (500 - f.curves[0].radius), p[1] - f.curves[0].radius); if (p[0] > 500 - f.curves[0].radius && p[1] < f.curves[0].radius) assert.ok(Math.abs(dc - f.curves[0].radius) < 0.5, 'the corner is an arc'); }
  assert.ok(!Civil.fillet([[0, 0], [30, 0], [30, 30]], 60).curves[0].ok, 'a corner with no room for the radius is marked');
  // a 40 m step in the ground over 100 m: the road must take it at 10 %, with rounded ends
  const s = [], g = []; for (let i = 0; i <= 120; i++) { s.push(i * 10); g.push(100 + 40 * Math.min(1, Math.max(0, (i * 10 - 500) / 100))); }
  const z = Civil.gradeLine(s, g, g[0], g[120], C); let maxG = 0, sharpC = Infinity, sharpS = Infinity;
  for (let i = 1; i <= 120; i++) maxG = Math.max(maxG, Math.abs(z[i] - z[i - 1]) / 10);
  for (let i = 1; i < 120; i++) { const c = (z[i - 1] - 2 * z[i] + z[i + 1]) / 100; if (c > 1e-9) sharpS = Math.min(sharpS, 1 / c); if (c < -1e-9) sharpC = Math.min(sharpC, -1 / c); }
  assert.ok(maxG <= 0.1 + 1e-6, 'grade ' + maxG); assert.ok(sharpC >= C.crestRadius * 0.99, 'crest ' + sharpC); assert.ok(sharpS >= C.sagRadius * 0.99, 'sag ' + sharpS); assert.equal(z[0], 100); assert.equal(z[120], 140);
  // a pad on a plane tilted 5 % balances its cut and fill
  const n = 65, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[i + n * j] = 100 + i * 2.5; const d = Site.fromGrid(H, n, 3200), p = Civil.platform(d, 0, 0, 0, 55, 35, C);
  assert.ok(Math.abs(p.elev - Site.height(d, 0, 0)) < 0.01); assert.ok(p.cutM3 > 100 && Math.abs(p.cutM3 - p.fillM3) < p.cutM3 * 0.02);
  const along = Civil.padFor(d, { x: 0, z: 0 }, C); assert.ok(along.cutM3 < p.cutM3, 'the pad is turned along the contour, where it moves less earth');
});

test('civil: every pad is reached from the entrance, by roads that keep out of wetlands and near the limits', () => {
  const d = Site.synthetic({ seed: 7 }), R = Wind.rose({ prevailing: 250, mean: 7.8 }), sp = Wind.speedups(d, R), cfg = { targetMW: 30 }, B = Layout.buildable(d, cfg, T), o = Layout.optimise({ dem: d, rose: R, sp, turbine: T, cfg, build: B });
  const cv = Civil.design({ dem: d, turbines: o.turbines, turbine: T, prep: B.prep }), q = cv.totals;
  assert.equal(cv.unreached.length, 0); assert.equal(cv.pads.length, 6); assert.ok(cv.yard); assert.equal(new Set(cv.roads.map((r) => r.to)).size, 7, 'a road ends at every pad and at the yard');
  assert.ok(q.roadM > 2000 && q.roadM < 40000); assert.ok(q.maxGradePct <= cv.criteria.assistGradePct, 'max grade ' + q.maxGradePct);
  const wet = B.prep.find((p) => p.layer.cat === 'wetland'); let inWet = 0; for (const r of cv.roads) for (let i = 3; i < r.s.length - 3; i++) if (wet.mask[Site.cellOf(d, r.x[i], r.z[i])]) inWet++; assert.equal(inWet, 0);
  for (const r of cv.roads) { assert.ok(Math.abs(r.grade[r.grade.length - 1] - cv.pads.concat([cv.yard]).find((p) => p.id === r.to).elev) < 1e-6, r.id + ' meets its pad at the pad\'s level'); assert.ok(r.cutM3 >= 0 && r.fillM3 >= 0 && r.aggregateM3 > 0); }
  assert.ok(Math.abs(q.netM3 - (q.earthCutM3 - q.earthFillM3)) < 1e-6); assert.equal(q.concreteM3, 6 * 5 * 110);
  assert.ok(cv.issues.every((i) => typeof i.text === 'string' && i.text.length > 10));
});

test('impact: sound falls with distance and behind a hill; visibility ends at a ridge; flicker falls north of a machine, not south', () => {
  const d = flat(8000, 65), P = [{ id: 'T1', x: 0, z: 0 }], a = Impact.noiseAt(d, P, T, 500, 0), b = Impact.noiseAt(d, P, T, 1000, 0);
  assert.ok(a > 36 && a < 42, 'at 500 m: ' + a); assert.ok(a - b > 6 && a - b < 11, 'doubling the distance: ' + (a - b));
  assert.ok(Math.abs(Impact.noiseAt(d, [P[0], { x: 0, z: 0.01 }], T, 500, 0) - a - 3.01) < 0.05, 'two equal sources are 3 dB more than one');
  assert.ok(Layout.quickNoise(d, P, T, 500, 0) >= a - 1e-9, 'the siting check is never the quieter of the two');
  const n = 129, size = 8000, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * size / (n - 1) - size / 2; H[i + n * j] = 100 + 320 * Math.exp(-((x - 1500) ** 2) / (2 * 220 * 220)); }
  const hill = Site.fromGrid(H, n, size), behind = Impact.noiseAt(hill, [{ x: 0, z: 0 }], T, 3000, 0), open = Impact.noiseAt(hill, [{ x: 0, z: 0 }], T, -3000, 0); assert.ok(open - behind > 4, 'screening: ' + (open - behind));
  const v = Impact.visibility(hill, [{ x: 0, z: 0 }], T, { res: 33, canopy: false }), at = (x) => v.count[Math.round((x + 4000) / 250) + 33 * 16]; assert.equal(at(-3000), 1); assert.equal(at(3000), 0); assert.ok(v.seenPct > 20 && v.seenPct < 90);
  const forest = flat(8000, 65); forest.canopy.fill(20); assert.equal(Impact.visibility(forest, P, T, { res: 17 }).seenPct, 0, 'no one standing in forest sees a turbine');
  assert.ok(Math.abs(Impact.sun(45, 172, 12).el - 68.4) < 0.3 && Math.abs(Impact.sun(45, 172, 12).az - 180) < 0.01); assert.ok(Impact.sun(45, 80, 0).el < 0);
  const f = Impact.flicker(d, P, T, [{ id: 'n', x: 0, z: -400 }, { id: 's', x: 0, z: 400 }, { id: 'far', x: 0, z: -3000 }], { lat: 45 });
  assert.ok(f[0].hours > 10 && !f[0].ok && f[0].by[0] === 'T1'); assert.equal(f[1].hours, 0); assert.equal(f[2].hours, 0, 'beyond ten rotor diameters is not counted');
  const rr = Impact.noiseAtReceptors(d, P, T, [{ id: 'a', name: 'A', x: 300, z: 0 }, { id: 'b', name: 'B', x: 2500, z: 0 }], { limit: 40 }); assert.ok(!rr[0].ok && rr[1].ok && rr[0].nearest === 'T1');
});

test('civil: a side slope runs out to daylight where it meets the ground, and a road can be held at an elevation by hand', () => {
  // ground rising 1 in 10 to the east; an edge at x = 0
  const n = 129, size = 6400, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[i + n * j] = 100 + i * 5; const d = Site.fromGrid(H, n, size), C = Civil.criteria(T), g0 = Site.height(d, 0, 0);
  // 2 m above the ground, falling east at the fill slope towards ground that rises at 1 in 10: they meet where 2 − w / fill = 0.1 w
  const up = Civil.catchPoint(d, 0, 0, g0 + 2, 1, 0, C), wUp = 2 / (1 / C.fillHV + 0.1); assert.equal(up.cut, false); assert.ok(Math.abs(up.w - wUp) < 0.25, `fill toe at ${up.w}, expected ${wUp}`);
  // 2 m below the ground, on the uphill side, the cut slope starts at the back of the ditch and chases the rising ground
  const cut = Civil.catchPoint(d, 0, 0, g0 - 2, 1, 0, C), wCut = C.ditchW + (2 + 0.1 * C.ditchW) / (1 / C.cutHV - 0.1); assert.equal(cut.cut, true); assert.ok(Math.abs(cut.w - wCut) < 0.3, `top of cut at ${cut.w}, expected ${wCut}`); assert.ok(Math.abs(cut.y - Site.height(d, cut.x, cut.z)) < 0.15, 'the daylight point lies on the ground');
  // a grade line with a point held 3 m up goes through it, and still meets both ends
  const s = [], gr = []; for (let i = 0; i <= 40; i++) { s.push(i * 20); gr.push(100); } const z = Civil.gradeLine(s, gr, 100, 100, C, [{ i: 20, z: 103 }]);
  assert.ok(Math.abs(z[20] - 103) < 1e-6 && Math.abs(z[0] - 100) < 1e-6 && Math.abs(z[40] - 100) < 1e-6); assert.ok(z[18] > 100.5 && z[18] < 103 && z[5] === 100, 'the line climbs to the held point, and is left alone away from it');
  for (let i = 1; i < 40; i++) { const k = (z[i - 1] + z[i + 1] - 2 * z[i]) / 400; assert.ok(k > -1 / C.crestRadius && k < 1 / C.sagRadius, 'rounded over the point within the curve limits'); assert.ok(Math.abs(z[i] - z[i - 1]) / 20 <= C.maxGradePct / 100); }
});

test('civil: a pad and a road set by hand are graded again where they lie, and what joins them follows', () => {
  const { d, B: Bd, P } = farm(30), ctx = { dem: d, turbines: P, turbine: T, prep: Bd.prep };
  const A = Civil.design(ctx), p0 = A.pads[0], key = Civil.padKey(p0), r0 = A.roads.find((r) => r.key === key), i = Math.floor(r0.s.length / 2), rk = A.roads.find((r) => r.s.length > 12 && r.key !== key) || r0, k = Math.floor(rk.s.length / 2);
  for (const r of A.roads) { assert.equal(r.dayL.length, r.s.length); assert.equal(r.dayR.length, r.s.length); for (const q of r.dayL.concat(r.dayR)) assert.ok(q[3] >= 0 && q[3] <= A.criteria.maxDaylight + 1e-6); }
  assert.ok(p0.daylight.length >= 8 && Math.abs(p0.elev - p0.balanceElev) < 1e-6 && !p0.fixed);
  const over = { pads: { [key]: p0.elev + 2 }, roads: { [rk.key]: [{ s: rk.s[k], z: rk.grade[k] + 1.5 }] } }, B = Civil.regrade(A, { ...ctx, overrides: over }), p1 = B.pads[0], r1 = B.roads.find((r) => r.key === key), q1 = B.roads.find((r) => r.key === rk.key);
  assert.ok(p1.fixed && Math.abs(p1.elev - (p0.elev + 2)) < 1e-6, 'the pad is where it was put'); assert.ok(p1.fillM3 > p0.fillM3, 'raising a pad takes more fill');
  assert.ok(Math.abs(r1.grade[r1.grade.length - 1] - p1.elev) < 0.05, 'its road ends at the new elevation'); assert.deepEqual([r1.x.length, r1.x[i]], [r0.x.length, r0.x[i]], 'on the same alignment');
  if (rk.key !== key) assert.ok(Math.abs(q1.grade[k] - (rk.grade[k] + 1.5)) < 1e-6 && q1.pins.length === 1, 'the road goes through its control point');
  for (const r of B.roads) if (r.parent != null) { const par = B.roads.find((q) => q.id === r.parent || q.key === r.parent); if (par) { const j = Civil.nearestOn(par, r.x[0], r.z[0]); assert.ok(Math.abs(r.grade[0] - par.grade[j.i == null ? j : j.i]) < 0.6, 'a branch leaves its parent at the parent\'s grade'); } }
  assert.equal(B.totals.padsHeld, 1);
  const S = Civil.section(d, r1, i, B.criteria); assert.ok(S.ground.length > 3 && S.design.length > 3 && S.cutA >= 0 && S.fillA >= 0); assert.ok(Math.abs(Civil.gradeAt(r1, r1.s[i]) - r1.grade[i]) < 1e-6);
  const back = Civil.regrade(B, { ...ctx, overrides: { pads: {}, roads: {} } }); assert.ok(Math.abs(back.pads[0].elev - p0.elev) < 1e-6, 'cleared, it returns to balance');
});

test('site: contours of a cone are circles', () => {
  const G = Site.lattice((x, z) => Math.hypot(x, z), -500, -500, 500, 500, 10), rings = Site.isolines(G, 300); assert.equal(rings.length, 1);
  for (const p of rings[0]) assert.ok(Math.abs(Math.hypot(p[0], p[1]) - 300) < 1.5); assert.ok(rings[0].length > 60); assert.equal(Site.isolines(G, 9000).length, 0);
});

test('viewpoint: a camera puts what it looks at in the middle; a hill hides, a forest hides, and a clearing does not hide what is beyond it', () => {
  const d = flat(8000, 161, 100), t = [{ id: 'T1', x: 0, z: -3000 }], vp = Viewpoint.make({ x: 0, z: 0, bearing: 0, pitch: 0, hfov: 40, aspect: 2 }), F = Viewpoint.frame(d, vp);
  const c = F.project(0, 101.7, -3000); assert.ok(c.inside && Math.abs(c.u) < 1e-6 && Math.abs(c.v) < 0.01); const e = F.project(Math.tan(20 * Math.PI / 180) * 3000, 101.7, -3000); assert.ok(Math.abs(e.u - 1) < 1e-6, 'the edge of a 40° view is 20° off its axis'); assert.ok(!(F.project(0, 100, 3000) || {}).inside, 'behind the viewer');
  let A = Viewpoint.analyse(d, t, T, vp); assert.equal(A.summary.visible, 1); assert.equal(A.turbines[0].hub, 'visible'); assert.ok(A.turbines[0].rotorPct > 95 && A.turbines[0].inFrame); assert.ok(Math.abs(A.turbines[0].distM - 3000) < 1 && Math.abs(A.vfov - 2 * Math.atan(Math.tan(20 * Math.PI / 180) / 2) * 180 / Math.PI) < 0.01);
  const aim = Viewpoint.aim(d, [{ x: 3000, z: 0 }], T, vp); assert.ok(Math.abs(aim.bearing - 90) < 0.5, 'east is 090°');
  // a 400 m ridge half way hides it all
  const hill = flat(8000, 161, 100); for (let j = 0; j < 161; j++) for (let i = 0; i < 161; i++) { const z = -4000 + j * 50; hill.H[i + 161 * j] = 100 + 400 * Math.exp(-((z + 1500) ** 2) / (2 * 200 ** 2)); }
  A = Viewpoint.analyse(hill, t, T, Viewpoint.make({ x: 0, z: 0 })); assert.equal(A.summary.visible, 0); assert.equal(A.turbines[0].hiddenBy, 'terrain');
  // 25 m forest everywhere: the viewer among the trees sees nothing; with the forest only beyond 2.5 km, the hub (95 m and more) stands over it
  const wood = flat(8000, 161, 100); wood.canopy.fill(25); A = Viewpoint.analyse(wood, t, T, Viewpoint.make({ x: 0, z: 0, clearing: 25 })); assert.equal(A.summary.visible, 0); assert.equal(A.turbines[0].hiddenBy, 'vegetation'); assert.ok(A.inForest);
  assert.equal(Viewpoint.analyse(wood, t, T, Viewpoint.make({ x: 0, z: 0, canopy: false })).summary.visible, 1, 'bare ground: seen');
  const far = flat(8000, 161, 100); for (let j = 0; j < 161; j++) if (-4000 + j * 50 < -2500) for (let i = 0; i < 161; i++) far.canopy[i + 161 * j] = 25; A = Viewpoint.analyse(far, t, T, Viewpoint.make({ x: 0, z: 0 })); assert.equal(A.turbines[0].hub, 'visible'); assert.ok(A.turbines[0].towerPct < 100, 'the forest hides the foot of the tower');
  const Hz = Viewpoint.horizon(hill, Viewpoint.make({ x: 0, z: 0, bearing: 0 })); assert.ok(Hz.runs.length > 5 && Math.max(...Hz.sky) > Math.tan(10 * Math.PI / 180), 'the ridge stands in the skyline');
  const Wl = Viewpoint.wire(d, t, T, vp, 250); assert.equal(Wl.length, 1); assert.ok(Wl[0].segs.length > 5 && Wl[0].segs.every((q) => q.state === 'visible'));
});

test('impact: the Earth\'s curve hides what a flat Earth would show', () => {
  const d = flat(60000, 61, 0), s = Impact.sight(d, -25000, 2, 0, 25000, 2, 0, false); assert.equal(s.clear, false, 'two eyes 2 m up, 50 km apart over the sea, do not see each other'); assert.equal(Impact.sight(d, -2000, 2, 0, 2000, 2, 0, false).clear, true);
});

test('outputs: GIS layers of one geometry each in a sound zip, and a drawing set of sheets', () => {
  const { d, R: rose, B: Bd, P } = farm(20), L = { turbines: P }, civil = Civil.design({ dem: d, turbines: P, turbine: T, prep: Bd.prep });
  const r = d.receptors[0], v = Viewpoint.make({ id: 'V1', name: 'A house', x: r.x, z: r.z }), state = { dem: d, machine: T, turbines: L.turbines, civil, views: [v], rose, version: 'test' }, files = GIS.bundle(state), names = files.map((f) => f.name);
  for (const want of ['manifest.json', 'README.txt', 'layers/turbines.geojson', 'layers/road_centrelines.geojson', 'layers/daylight_lines.geojson', 'layers/crane_pads.geojson', 'layers/viewpoints.geojson']) assert.ok(names.includes(want), want);
  for (const f of files) if (f.name.endsWith('.geojson')) { const fc = JSON.parse(f.text), kinds = new Set(fc.features.map((q) => q.geometry.type)); assert.equal(fc.type, 'FeatureCollection'); assert.ok(fc.features.length, f.name + ' is not empty'); assert.equal(kinds.size, 1, f.name + ' holds one kind of geometry'); assert.ok(['Point', 'LineString', 'Polygon'].includes([...kinds][0]));
    const c = fc.features[0].geometry.coordinates.flat(3); assert.ok(Math.abs(c[0] - d.lon) < 0.2 && Math.abs(c[1] - d.lat) < 0.2, 'longitude, latitude'); for (const q of fc.features) for (const val of Object.values(q.properties)) assert.ok(val === null || typeof val !== 'object', 'flat columns'); }
  assert.equal(GIS.crc32(new TextEncoder().encode('123456789')), 0xCBF43926); const z = GIS.zip(files), dv = new DataView(z.buffer, z.byteOffset, z.byteLength); assert.equal(dv.getUint32(0, true), 0x04034b50); assert.equal(dv.getUint32(z.length - 22, true), 0x06054b50); assert.equal(dv.getUint16(z.length - 12, true), files.length);
  const ctx = { ...state, viewResults: {} }, sheets = Drawings.set(ctx, {}), nos = sheets.map((q) => q.no); assert.equal(new Set(nos).size, nos.length, 'every sheet has its own number');
  for (const k of ['G-01', 'C-01', 'Q-01', 'V-01']) assert.ok(nos.includes(k), k); assert.ok(nos.filter((q) => q.startsWith('PP-')).length >= civil.roads.length, 'a plan and profile for every road');
  const one = Drawings.svg(sheets[0], ctx, 0, sheets.length); assert.ok(one.startsWith('<svg') && one.includes('viewBox="0 0 420 297"') && !/NaN|undefined/.test(one)); for (let i = 0; i < sheets.length; i++) assert.ok(!/NaN|undefined/.test(Drawings.svg(sheets[i], ctx, i, sheets.length)), sheets[i].no + ' has no holes in it');
  assert.ok(Drawings.document(sheets, ctx, 'Set').includes('@page'));
});

test('civil: the mass haul of a road ends at its cut less its fill', () => {
  const { d, B: Bd, P } = farm(20), civil = Civil.design({ dem: d, turbines: P, turbine: T, prep: Bd.prep });
  for (const r of civil.roads) { const M = Civil.massHaul(d, r, civil.criteria), n = r.s.length; assert.equal(M.mass.length, n); assert.equal(M.mass[0], 0);
    assert.ok(Math.abs(M.cut[n - 1] - r.cutM3) < Math.max(2, r.cutM3 * 0.02) && Math.abs(M.fill[n - 1] - r.fillM3) < Math.max(2, r.fillM3 * 0.02), 'the sections add up to the road\'s own volumes'); assert.ok(Math.abs(M.endM3 - (M.cut[n - 1] - M.fill[n - 1])) < 1e-6);
    for (const s of M.balances) assert.ok(s > 0 && s < r.lengthM); assert.ok(Math.abs(M.peakM3) >= Math.abs(M.endM3) - 1e-6); }
  const r = civil.roads[0], half = Civil.massHaul(d, r, { ...civil.criteria, shrink: 0.5 }), n = r.s.length; assert.ok(Math.abs(half.endM3 - (half.cut[n - 1] * 0.5 - half.fill[n - 1])) < 1e-6, 'cut that shrinks makes less fill');
});

test('outputs for CAD: the UTM grid, LandXML alignments with profiles, and a DXF of 3D polylines', () => {
  let u = GIS.utm(-63, 45); assert.equal(u.zone, 20); assert.ok(Math.abs(u.e - 500000) < 1e-6 && Math.abs(u.n - 4982950.40) < 0.01, 'on a central meridian: 500 000 E, and the meridian arc scaled by 0.9996');
  u = GIS.utm(-63, 0); assert.ok(Math.abs(u.n) < 1e-6); u = GIS.utm(151.2, -33.87); assert.equal(u.zone, 56); assert.ok(u.south && u.n > 6e6 && u.n < 1e7); assert.ok(Math.abs(GIS.utm(-60.5, 45).e - (1e6 - GIS.utm(-65.5, 45).e)) < 1e-3, 'the grid is the same either side of its meridian');
  const { d, B: Bd, P } = farm(20), civil = Civil.design({ dem: d, turbines: P, turbine: T, prep: Bd.prep }), state = { dem: d, machine: T, turbines: P, civil, views: [], version: 'test' };
  const x = GIS.landxml(state); assert.ok(x.startsWith('<?xml') && x.trim().endsWith('</LandXML>') && !/NaN|undefined/.test(x)); assert.equal((x.match(/<Alignment /g) || []).length, civil.roads.length); assert.equal((x.match(/<ProfAlign /g) || []).length, civil.roads.length);
  assert.equal((x.match(/<PVI/g) || []).length, civil.roads.reduce((a, r) => a + r.s.length, 0)); assert.equal((x.match(/<CgPoint /g) || []).length, P.length); const opens = (x.match(/<[A-Za-z][^>]*[^/]>/g) || []).length, closes = (x.match(/<\/[A-Za-z]/g) || []).length; assert.equal(opens, closes, 'every element opened is closed');
  const r0 = civil.roads[0], first = /<Start>([\d.]+) ([\d.]+)<\/Start>/.exec(x), g0 = GIS.utm(...Site.projector(d.lat, d.lon).toLonLat(r0.x[0], r0.z[0])); assert.ok(Math.abs(+first[1] - g0.n) < 0.01 && Math.abs(+first[2] - g0.e) < 0.01, 'northing, then easting');
  const f = GIS.dxf(state, { interval: 10 }), L = f.split('\n'); assert.equal(L[L.length - 2], 'EOF'); assert.ok(!/NaN|undefined/.test(f)); for (const k of ['WF-ROAD-CL', 'WF-DAYLIGHT-CUT', 'WF-PAD', 'WF-CONTOUR', 'WF-TURBINE']) assert.ok(f.includes('\n2\n' + k + '\n') && f.includes('\n8\n' + k + '\n'), k + ' is a layer with something on it');
  assert.equal((f.match(/\nPOLYLINE\n/g) || []).length, (f.match(/\nSEQEND\n/g) || []).length); assert.ok((f.match(/\nPOLYLINE\n/g) || []).length > civil.roads.length * 3);
});

test('photomontage: machines as lit solids on a photograph, behind what stands in it, and nothing else drawn', () => {
  const d = flat(8000, 161, 100), t = [{ id: 'T1', x: 0, z: -2000 }, { id: 'T2', x: 400, z: -2500 }], px = 'data:image/png;base64,iVBORw0KGgo=', ctx = { dem: d, machine: T, turbines: t };
  const v = Viewpoint.make({ x: 0, z: 0, bearing: 0, hfov: 60, aspect: 1.5, sunAz: 90, sunEl: 30 }); assert.deepEqual([v.sunAz, v.sunEl], [90, 30]); assert.equal(Viewpoint.make({}).sunAz, null);
  const A = Viewpoint.analyse(d, t, T, v), s = Drawings.wirelineSVG(ctx, v, A, { photo: px, mask: px, skyline: false, labels: false, bare: true, windFrom: 250 });
  assert.ok(!/NaN|undefined/.test(s) && s.includes('<mask') && s.includes('<image') && (s.match(/<path /g) || []).length > 40, 'towers and blades are filled shapes'); assert.ok(!s.includes('<text'), 'a picture to keep has no lettering on it'); assert.ok(!s.includes('stroke-dasharray'), 'no hidden parts, no guide');
  // the sun to the east lights the right of a tower seen looking north: the lightest fill is used, and with the sun ahead the machine is darker
  const tone = (q) => Math.max(...[...q.matchAll(/fill="rgb\((\d+),/g)].map((m) => +m[1])), into = Drawings.wirelineSVG(ctx, { ...v, sunAz: 0, sunEl: 10 }, A, { photo: px, labels: false }); assert.ok(tone(s) > tone(into) + 30, 'against the sun a machine is dark');
  const lines = Drawings.wirelineSVG(ctx, v, A, { photo: px, shaded: false }); assert.ok(!lines.includes('feGaussianBlur" ') && lines.includes('stroke="#f1f3f2"'));
  // on the figure: the photomontage, the wireline and the plan of where the viewer stands
  const fig = Drawings.viewFigure(ctx, v, A, { photo: px }), one = Drawings.svg(fig[0], { ...ctx, views: [v] }, 0, 1); assert.ok(one.includes('PHOTOMONTAGE') && one.includes('WIRELINE') && one.includes('LOCATION') && !/NaN|undefined/.test(one));
});

test('mapped water sorted into constraints, and the parcels the works stand on', () => {
  assert.equal(Site.mappedAt(44.95, -63.59).id, 'ns'); assert.equal(Site.mappedAt(51, -114), null);
  const sq = (x, z, s) => [[x, z], [x + s, z], [x + s, z + s], [x, z + s]], W = Site.sortWater([
    { t: 'polygon', rings: [sq(0, 0, 100)], props: { FEAT_DESC: 'Swamp Area polygon' } }, { t: 'polygon', rings: [sq(300, 0, 100)], props: { FEAT_DESC: 'Lake Water polygon', NAME_1: 'Long Lake' } },
    { t: 'line', pts: [[0, 0], [50, 50]], props: { FEAT_DESC: 'River - Single Line', LINE_CLASS: 1, RIVNAME_1: 'Slaty Brook' } }, { t: 'line', pts: [[300, 0], [400, 0]], props: { FEAT_DESC: 'Lake - Water to the right line', LINE_CLASS: 2 } }, { t: 'point', pts: [[1, 1]], props: {} }]);
  assert.deepEqual([W.watercourse.length, W.wetland.length, W.waterbody.length], [1, 1, 1], 'a lake shore is not a watercourse'); assert.equal(W.waterbody[0].name, 'Long Lake'); assert.equal(W.watercourse[0].name, 'Slaty Brook');
  // as constraints they take land out of the buildable area
  const d = flat(2000, 81, 100); d.constraints = [Site.layer('waterbody', [{ t: 'polygon', rings: [sq(-200, -200, 400)] }])]; const B = Layout.buildable(d, {}, T); assert.equal(B.ok[Site.cellOf(d, 0, 0)], 0, 'no turbine in a lake'); assert.equal(Site.CATS.waterbody.roads, 'block');
  // parcels: two pieces of one number are one parcel; a hole is not part of it
  const bb = (r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))], part = (pid, rings) => ({ t: 'polygon', rings, props: { PID: pid }, bb: bb(rings[0]) });
  const P = Site.parcelsFrom([part('40001', [sq(0, 0, 200), sq(50, 50, 100)]), part('40001', [sq(500, 0, 100)]), part('40002', [sq(200, 0, 200)]), part(null, [sq(0, 400, 100)])], 'PID'); assert.equal(P.length, 3); assert.equal(P[0].ha, 4); assert.equal(P[0].polys.length, 2);
  const H = Site.parcelsUnder(P, [{ id: 'T1', kind: 'turbine', pts: [[20, 20], [100, 100]] }, { id: 'R1', kind: 'road', pts: [[20, 20], [250, 20], [550, 50], [900, 900]] }]);
  assert.deepEqual(H.map((h) => [h.pid, h.works.join(' ')]), [['40001', 'T1 R1'], ['40002', 'R1'], [null, 'T1 R1']], 'the hole and the ground beyond the fabric are on no parcel');
});

test('mapped buildings and roads: dwellings, and an entrance on the public road that reaches the machines', () => {
  const sq = (x, z, s) => [[x, z], [x + s, z], [x + s, z + s], [x, z + s]];
  assert.deepEqual(Site.buildingPts([{ t: 'point', pts: [[5, 6]] }, { t: 'polygon', rings: [sq(100, 100, 20)] }, { t: 'line', pts: [[0, 0], [1, 1]] }]), [[5, 6], [110, 110]]);
  assert.equal(Site.thin([[10, 10], [20, 20], [300, 10], [-10, 10]], 250).length, 3); const al = Site.along([[[0, 0], [100, 0], [100, 100]]], 50); assert.deepEqual(al, [[0, 0], [50, 0], [100, 0], [100, 50]]);
  // a lake from the north edge to the south divides the site: the entrance goes to the side with more machines
  const d = flat(3000, 121, 100); d.constraints = [Site.layer('waterbody', [{ t: 'polygon', rings: [[[-100, -1500], [100, -1500], [100, 1500], [-100, 1500]]] }])];
  const C = Civil.criteria(T), prep = Site.prepare(d), tur = [{ id: 'T1', x: -800, z: 0 }, { id: 'T2', x: -900, z: 400 }, { id: 'T3', x: 800, z: 0 }], roadW = Site.along([[[-1300, -1400], [-1300, 1400]]], 60), roadE = Site.along([[[1300, -1400], [1300, 1400]]], 60);
  const e = Civil.entranceFor(d, prep, C, tur, roadE.concat(roadW)); assert.equal(e.reaches, 2); assert.equal(e.x, -1300); assert.ok(Math.abs(e.z - 200) < 150, 'abreast of the machines it serves');
  assert.equal(Civil.entranceFor(d, prep, C, tur, roadE).reaches, 1); assert.equal(Civil.entranceFor(d, prep, C, tur, [[0, 0], [5000, 0]]), null, 'not in the lake, not off the site');
  const civ = Civil.design({ dem: d, turbines: tur, turbine: T, entrance: e, criteria: C, prep }); assert.deepEqual(civ.unreached, ['P3']);
});

test('a study area becomes the site square, and the ground outside it is kept clear of turbines', () => {
  const S = Site.areaToSite({ west: -63.66, east: -63.60, south: 44.92, north: 44.96 }); assert.ok(Math.abs(S.lat - 44.94) < 1e-6 && Math.abs(S.lon + 63.63) < 1e-6); assert.ok(Math.abs(S.wKm - 4.74) < 0.05 && Math.abs(S.hKm - 4.45) < 0.05, 'a degree of longitude is shorter than one of latitude'); assert.equal(S.sizeKm, 5); assert.equal(S.clipped, false);
  assert.equal(Site.areaToSite({ west: -63.601, east: -63.6, south: 44.92, north: 44.921 }).sizeKm, 2, 'never less than the model takes'); const big = Site.areaToSite({ west: -64, east: -63, south: 44, north: 45 }); assert.equal(big.sizeKm, 16); assert.equal(big.clipped, true);
  assert.deepEqual(Site.boxOf([[[1, 2], [3, 0]], [[-1, 5]]]), { west: -1, south: 0, east: 3, north: 5 });
  const d = flat(2000, 81, 100), tri = [[-800, 800], [800, 800], [0, -800]], L = Site.outside(d, [tri]); assert.equal(L.name, 'Outside the study area'); assert.equal(L.roads, 'free', 'a road may come through it');
  d.constraints = [L]; const B = Layout.buildable(d, {}, T); assert.equal(B.ok[Site.cellOf(d, -700, -700)], 0, 'outside the outline'); assert.equal(B.ok[Site.cellOf(d, 0, 300)], 1, 'inside it');
  assert.equal(Site.outside(d, [[[-1100, -1100], [1100, -1100], [1100, 1100], [-1100, 1100]]]), null, 'an area that covers the square excludes nothing');
});

test('the page: its scripts are there, in the worker\'s list, and Home knows the way', () => {
  const html = read('windsim/index.html'), sw = read('sw.js'), srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(html.includes('<base href="../" />'));
  for (const s of srcs) { assert.ok(fs.existsSync(path.join(__dirname, '..', s)), s + ' exists'); assert.ok(sw.includes(`'./${s}'`), s + ' is in sw.js'); }
  for (const f of ['windsim/index.html', 'windsim/windsim.css', 'structures/wind_turbine_lod1.glb', 'structures/index.json']) assert.ok(sw.includes(`'./${f}'`), f);
  const order = (a, b) => srcs.indexOf(a) >= 0 && srcs.indexOf(a) < srcs.indexOf(b); assert.ok(order('erosion.js', 'terraingen.js') && order('terraingen.js', 'windsim/site.js') && order('windsim/site.js', 'windsim/wind.js') && order('windsim/impact.js', 'windsim/windsim.js') && order('windsim/view.js', 'windsim/windsim.js'));
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1])), js = read('windsim/windsim.js'); for (const m of js.matchAll(/\$\('([A-Za-z]+)'\)/g)) assert.ok(ids.has(m[1]), '#' + m[1] + ' is on the page');
  assert.ok(read('launch.js').includes("id: 'windsim'") && read('launch.js').includes("window.open('windsim/'"));
  const st = JSON.parse(read('structures/index.json')).models.find((m) => m.id === 'wind_turbine'); assert.ok(st && st.spin.node === 'rotor' && st.colors.paint);
});
