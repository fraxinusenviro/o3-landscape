/* The Wind Farm Simulator (windsim/): the pure modules, one known answer each, then the whole workflow on a generated site. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const Site = require('../windsim/site.js'), Wind = require('../windsim/wind.js'), Layout = require('../windsim/layout.js'), Civil = require('../windsim/civil.js'), Impact = require('../windsim/impact.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const flat = (size, n, h) => Site.fromGrid(new Float32Array(n * n).fill(h == null ? 100 : h), n, size);
const T = Wind.turbine('g50-145');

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
