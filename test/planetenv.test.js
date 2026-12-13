/* The planet's environmental attributes (planetenv.js, experimental) and what they ask of planet.js: hybrid D-infinity
 * routing on the cube-sphere and the drainage fields. Also that, switched off, nothing the planet draws has changed. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js'), EV = require('../planetenv.js'), PG = require('../planetgeology.js');

const fib = (n) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; out.push([r * Math.cos(a), y, r * Math.sin(a)]); } return out; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
const world = PL.make({ seed: 882744, radius: 10000 }); world.setHydroOptions({ fields: true }); world.enableWater();
const env = EV.of(world, PL);

test('D-infinity on a fan reproduces STRATA v4\'s control: a plane falling 19 degrees off east sends 1 - 19/45 east', () => {
  const D = Math.PI / 180, xs = [], ys = [], dz = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; xs.push(dx); ys.push(-dy); dz.push(-dx * Math.cos(19 * D) - dy * Math.sin(19 * D)); }
  const o = [0, 0, 0, 0]; near(PL.dinfFan(xs, ys, dz, 8, o), 1, 1e-12, 'slope');
  const east = o[0] === 4 ? o[2] : 1 - o[2], other = o[0] === 4 ? o[1] : o[0];
  assert.ok(o[0] === 4 || o[1] === 4, 'east is one receiver'); assert.equal(xs[other], 1); assert.equal(ys[other], -1, 'south-east the other');
  near(east, 1 - 19 / 45, 1e-12, 'share to the east');
});

test('D-infinity on an irregular fan, in any order and turned any way: the same split, shares in 0..1', () => {
  // Seven uneven neighbours (as at a cube's corner), a plane falling toward 200 degrees; turning the fan turns nothing else.
  const ang = [5, 60, 110, 170, 205, 260, 310].map((a) => a * Math.PI / 180), len = [1.1, 0.9, 1.3, 1, 1.2, 0.8, 1.05], fall = 200 * Math.PI / 180;
  const make = (turn, order) => { const xs = [], ys = [], dz = []; for (const i of order) { const a = ang[i] + turn; xs.push(len[i] * Math.cos(a)); ys.push(len[i] * Math.sin(a)); dz.push(-len[i] * Math.cos(ang[i] - fall) * 0.3); } return [xs, ys, dz]; };
  const base = [0, 1, 2, 3, 4, 5, 6], o1 = [0, 0, 0, 0], o2 = [0, 0, 0, 0], perm = [3, 6, 0, 5, 1, 4, 2];
  const s1 = PL.dinfFan(...make(0, base), 7, o1), s2 = PL.dinfFan(...make(1.234, perm), 7, o2);
  near(s1, 0.3, 1e-9, 'the plane\'s slope'); near(s2, s1, 1e-9);
  const pick = (o, order) => new Map([[order[o[0]], o[2]], [order[o[1]], 1 - o[2]]]), m1 = pick(o1, base), m2 = pick(o2, perm);
  assert.deepEqual([...m1.keys()].sort(), [3, 4], 'between the neighbours either side of the fall'); for (const [k, v] of m1) { near(m2.get(k), v, 1e-9); assert.ok(v >= 0 && v <= 1); }
  near(m1.get(3), 1 - (200 - 170) / 35, 1e-9, 'split by angle');
});

test('hybrid routing on the sphere conserves the drained area exactly as D8 does, and leaves the channels single threads', () => {
  const w = PL.make({ seed: 7, radius: 4000 }), d8 = w.hydroData(96, { fields: true }), hy = w.hydroData(96, { routing: 'hybrid', fields: true });
  for (const D of [d8, hy]) near(D.ledger.areaOut / D.ledger.areaIn, 1, 1e-6, D.routing + ' ledger');
  assert.equal(d8.routing, 'd8'); assert.equal(hy.routing, 'hybrid'); assert.ok(hy.splits > 1000, 'hillslope cells split: ' + hy.splits); assert.equal(d8.splits, 0);
  near(hy.streams / d8.streams, 1, 0.1, 'about the same network (channels are captured, not dispersed)');
});

test('switched off, the planet is as it was: the default hydrology carries no new fields, and fields change no river', () => {
  const w = PL.make({ seed: 42, radius: 6000 }), plain = w.hydroData(), fields = w.hydroData(undefined, { fields: true });
  assert.equal(plain.AREA, undefined); assert.equal(plain.DRN, undefined); assert.equal(plain.routing, 'd8');
  assert.deepEqual(Array.from(fields.PCA), Array.from(plain.PCA), 'the same river pieces'); assert.deepEqual(Array.from(fields.VCA), Array.from(plain.VCA), 'the same valleys');
  assert.deepEqual(Array.from(fields.LK), Array.from(plain.LK), 'the same lakes');
  // The geology: an environment made on the world changes nothing until the structural mode is asked for.
  w.setWater(plain); const legacy = JSON.stringify(PG.of(w, PL).sitesIn(fib(400)[123], 120, 'k'));
  EV.of(w, PL); assert.equal(PG.of(w, PL).mode, 'legacy'); assert.equal(JSON.stringify(PG.of(w, PL).sitesIn(fib(400)[123], 120, 'k')), legacy);
  w.geoMode = 'structural'; assert.equal(PG.of(w, PL).mode, 'structural'); w.geoMode = null; assert.equal(JSON.stringify(PG.of(w, PL).sitesIn(fib(400)[123], 120, 'k')), legacy, 'and back');
});

test('the attributes are deterministic, versioned, and every one is in range', () => {
  const again = PL.make({ seed: 882744, radius: 10000 }); again.setHydroOptions({ fields: true }); again.enableWater(); const e2 = EV.of(again, PL);
  assert.equal(env.version, EV.ENV_VERSION); assert.equal(EV.of(world, PL), env, 'kept on the world');
  let land = 0; for (const d of fib(500)) { const e = world.elev(d[0], d[1], d[2], 20); if (e <= 0) continue; land++;
    const a = env.attributes(d, e, 12, 0.01), b = e2.attributes(d, e, 12, 0.01); assert.deepEqual(a, b);
    assert.ok(EV.PROVINCES[a.province]); assert.ok(EV.LITHOLOGY[a.rock]); assert.ok(a.fracture >= 0 && a.fracture <= 1); assert.ok(a.erodibility > 0);
    assert.ok(a.regolith >= 0 && a.regolith < 30, 'regolith ' + a.regolith); assert.ok(a.exposure >= 0 && a.exposure <= 1); assert.ok(a.soil >= 0 && a.soil <= 6); assert.ok(a.surficial >= 0 && a.surficial < EV.SURFICIAL.length);
    assert.ok(a.hydro, 'the drainage fields were read'); assert.ok(a.area > 0); assert.ok(a.hand >= 0); assert.ok(a.dtw >= 0); assert.ok(a.wetland >= 0 && a.wetland <= 1); }
  assert.ok(land > 150);
});

test('the province does not follow the biome: painting a biome, or shaping the ground, leaves the rock where it was', () => {
  const d = PL.dirOf(12, 31), w1 = PL.make({ seed: 5, radius: 8000 }), e1 = EV.of(w1, PL), before = { p: e1.province(d), r: e1.rockAtPoint(d.map((v) => v * (8000 + 20))) };
  const w2 = PL.make({ seed: 5, radius: 8000 }, [{ t: 'paint', d, r: 3000, b: 'volcanic' }, { t: 'sculpt', d, r: 800, a: 60, m: 'add' }]), e2 = EV.of(w2, PL);
  assert.equal(w2.biome(d[0], d[1], d[2], 20, 5), 'volcanic', 'the biome was changed');
  assert.equal(e2.province(d), before.p); assert.equal(e2.rockAtPoint(d.map((v) => v * (8000 + 20))), before.r);
});

test('the strata continue under the ground, and the dip is the strata\'s own gradient', () => {
  let checked = 0;
  for (const d of fib(300)) { const pk = env.province(d); if (EV.PROVINCES[pk].massive) continue; const fr = PL.frame(d), s = env.dipAt(d, pk); if (!s.dir) continue;
    // φ down the dip direction, at fixed height: it falls by tan(dip) a metre (away from a fault's step).
    const R = world.R, h = 50, step = 2, at = (k) => { const q = [d[0] + s.dir[0] * k * step / R, d[1] + s.dir[1] * k * step / R, d[2] + s.dir[2] * k * step / R], l = Math.hypot(...q); return env.structure(q.map((v) => v / l), h, pk); };
    const a = at(-1), b = at(1); if (a.throw !== b.throw) continue; const grad = (a.phi - b.phi) / (2 * step);
    near(grad, Math.tan(s.dip * Math.PI / 180), 0.002 + 0.01 * grad, 'down-dip fall of the beds'); near(Math.abs(PL.frame(d).u.reduce((t, v, i) => t + v * s.dir[i], 0)), 0, 1e-9, 'dip direction lies along the ground');
    void fr; checked++; }
  assert.ok(checked > 50, 'checked ' + checked);
  // Under the ground the rock is the bed of its own height: one column passes through several beds in a bedded province.
  const d = fib(300).find((q) => !EV.PROVINCES[env.province(q)].massive), R = world.R, beds = new Set(); for (let h = -400; h <= 400; h += 10) beds.add(env.rockAtPoint(d.map((v) => v * (R + h))));
  assert.ok(beds.size >= 2, 'a column through the strata: ' + [...beds]);
});

test('across a cube face\'s edge the attributes are continuous, as the ground is', () => {
  // Points either side of the seam between faces 0 and 4 (x = z): a hair apart, they agree.
  for (const lat of [-25, -10, 0, 10, 25]) { const a = PL.dirOf(lat, -45 + 1e-4), b = PL.dirOf(lat, -45 - 1e-4); assert.notEqual(PL.dirFace(...a)[0], PL.dirFace(...b)[0], 'two faces');
    const ea = world.elev(a[0], a[1], a[2], 2), eb = world.elev(b[0], b[1], b[2], 2), A = env.attributes(a, ea, 10, 0), B = env.attributes(b, eb, 10, 0);
    assert.equal(A.province, B.province); near(A.phi, B.phi, 0.5, 'φ'); near(A.fracture, B.fracture, 0.05, 'fracture'); if (A.e > 0) near(A.regolith, B.regolith, 0.3, 'regolith'); }
});

test('in the structural mode each rock formation is the bed it stands in, and its LITHOS preset that rock\'s', () => {
  const w = PL.make({ seed: 882744, radius: 10000 }); w.enableWater(); const e = EV.of(w, PL); w.geoMode = 'structural'; const G = PG.of(w, PL); let n = 0;
  for (const [i, d] of fib(250).entries()) for (const s of G.sitesIn(d, 110, 't' + i)) { n++;
    const g = G.ground(s.dir, 8), a = e.attributes(s.dir, g.e, g.slope, g.convex); assert.equal(s.rock, a.rock); assert.equal(s.province, a.province);
    assert.ok(PG.LITH_PRESETS[s.rock][s.kind].includes(s.preset), `${s.preset} on ${EV.LITHOLOGY[s.rock].name}`); }
  assert.ok(n > 5, 'some formations: ' + n);
});

test('frames: a STRATA grid in OZONE\'s local frame, round trips, handedness and the mesh\'s winding', () => {
  const grid = { width: 4, height: 3, cellM: 25 };
  // Cell centres, upper-left origin, y south: (0,0) is the north-west cell, x east → local x, y south → local z.
  assert.deepEqual(EV.gridToLocal(grid, 0, 0, 7), [-37.5, 7, -25]); assert.deepEqual(EV.gridToLocal(grid, 3, 2, 0), [37.5, 0, 25]);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const L = EV.gridToLocal(grid, i, j, i * j), g = EV.localToGrid(grid, ...L); near(g[0], i, 1e-12); near(g[1], j, 1e-12); near(g[2], i * j, 1e-12); }
  assert.deepEqual(EV.strataXYToLocal(grid, 12.5, 12.5), [-37.5, -25], 'STRATA metres (cell centre) → local');
  // STRATA's adapter winds (i, i+1, j) with j the next row SOUTH: up in its own x-y-z, DOWN in OZONE's x-y-z unless reversed.
  const P = [[0, 0], [1, 0], [0, 1]].map(([i, j]) => EV.gridToLocal(grid, i, j, 0)), up = (a, b, c) => { const u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]); return u[2] * v[0] - u[0] * v[2]; };
  assert.ok(up(P[0], P[1], P[2]) < 0, 'as STRATA winds it, the face points down here'); const idx = EV.reverseWinding(new Uint32Array([0, 1, 2])); assert.ok(up(P[idx[0]], P[idx[1]], P[idx[2]]) > 0, 'reversed, up');
  // Handedness: east × up = south.
  for (const d of fib(20)) { const f = PL.frame(d), s = [f.e[1] * f.u[2] - f.e[2] * f.u[1], f.e[2] * f.u[0] - f.e[0] * f.u[2], f.e[0] * f.u[1] - f.e[1] * f.u[0]]; for (let k = 0; k < 3; k++) near(s[k], -f.n[k], 1e-9, 'E×U = S'); }
});

test('frames: local ↔ sphere by the exponential map, across a face seam and near a pole, with distances kept', () => {
  const R = 10000;
  for (const d0 of [PL.dirOf(10, 20), PL.dirOf(0, -45), PL.dirOf(35.26, 45), PL.dirOf(89.5, 0)]) for (const [x, z] of [[0, 0], [300, -120], [-900, 450], [2500, 2500]]) {
    const [d, h] = EV.localToSphere(PL, d0, x, 12, z, R), back = EV.sphereToLocal(PL, d0, d, h, R);
    near(back[0], x, 1e-6, 'x'); near(back[2], z, 1e-6, 'z'); near(back[1], 12, 1e-12);
    near(Math.acos(Math.min(1, d0[0] * d[0] + d0[1] * d[1] + d0[2] * d[2])) * R, Math.hypot(x, z), 1e-6, 'arc length = distance');
    if (x || z) { const f = PL.frame(d0), t = [d[0] - d0[0], d[1] - d0[1], d[2] - d0[2]], be = Math.atan2(t[0] * f.e[0] + t[1] * f.e[1] + t[2] * f.e[2], t[0] * f.n[0] + t[1] * f.n[1] + t[2] * f.n[2]); near(Math.cos(be - Math.atan2(x, -z)), 1, 1e-6, 'bearing kept'); } }
  near(EV.curvatureDrop(500, 10000), 25.03, 0.05, 'a 1 km square on a 10 km planet drops 25 m at its corners'); assert.ok(EV.curvatureDrop(250, 100000) < 0.7);
});

test('every layer has a colour where the land is, and a legend', () => {
  const d = fib(400).find((q) => world.elev(q[0], q[1], q[2], 20) > 5), a = env.sample(d);
  assert.equal(EV.colour('evolution', a), null, 'no evolution layer made: nothing to show'); assert.ok(EV.colour('evolution', { ...a, evo: -12 }), 'with one, a colour');
  for (const k of Object.keys(EV.LAYERS).filter((k) => k !== 'evolution')) { const c = EV.colour(k, a); assert.ok(Array.isArray(c) && c.length === 3 && c.every((v) => v >= 0 && v <= 255), k); assert.ok(EV.legend(k), k + ' legend'); }
  assert.equal(EV.colour('lithology', { ...a, e: -3 }), null, 'nothing at sea'); assert.equal(EV.colour('dtw', { ...a, hydro: false }), null, 'no hydrology layer before its fields');
  assert.ok(isFinite(a.dip) && isFinite(a.slope) && a.lithology && a.soilName);
});

test('the planet\'s geology and water settings: volcanism, province size, permeability, rainfall and the preview hooks', () => {
  const PL = require('../planet.js'), EV = require('../planetenv.js');
  const dirs = []; for (let i = 0; i < 1500; i++) { const z = 1 - 2 * (i + 0.5) / 1500, r = Math.sqrt(1 - z * z), a = i * 2.399963; dirs.push([r * Math.cos(a), r * Math.sin(a), z]); }
  const volcShare = (p) => { const w = PL.make(PL.normalize({ seed: 77, radius: 12000, ...p })), env = EV.of(w, PL); let n = 0; for (const d of dirs) if (env.province(d) === 'volcanic') n++; return n / dirs.length; };
  assert.equal(volcShare({ volc: 0 }), 0, 'no volcanism: no volcanic province anywhere');
  assert.ok(volcShare({ volc: 2 }) > volcShare({}), 'more volcanism: more of the planet volcanic');
  // Province size: smaller provinces change from point to point more often.
  const lat = []; for (let i = 0; i < 400; i++) { const t = i / 400 * 1.2; lat.push([Math.cos(t), Math.sin(t), 0.1]); }
  const along = (prov) => { const w = PL.make(PL.normalize({ seed: 77, radius: 12000, prov })), env = EV.of(w, PL); let n = 0; for (let i = 1; i < lat.length; i++) if (env.province(lat[i]) !== env.province(lat[i - 1])) n++; return n; };
  assert.ok(along(0.5) > along(2), 'smaller provinces: more boundaries crossed along a line');
  // Rainfall moves the climate's moisture; permeability the head.
  const wd = PL.make(PL.normalize({ seed: 77, radius: 12000, rain: -1 })), ww = PL.make(PL.normalize({ seed: 77, radius: 12000, rain: 1 }));
  let dry = 0, wet = 0; const o = [0, 0]; for (const d of dirs.slice(0, 300)) { dry += wd.climate(d[0], d[1], d[2], 100, o)[1]; wet += ww.climate(d[0], d[1], d[2], 100, o)[1]; }
  assert.ok(wet > dry, 'wetter rainfall: more moisture');
  // hydroOptionsFor: none at the defaults, the switches when set.
  assert.deepEqual(PL.hydroOptionsFor(PL.normalize({ seed: 1 })), {});
  const ho = PL.hydroOptionsFor(PL.normalize({ seed: 1, route: 1, incise: 1, evolve: 0.5, gbio: 1 }));
  assert.equal(ho.routing, 'hybrid'); assert.equal(ho.geology, true); assert.equal(ho.evolve, true); assert.equal(ho.biome, true); assert.equal(ho.fields, true);
  // The preview: without options exactly as before; with a colour hook the land takes it and the sea does not.
  const w = PL.make(PL.normalize({ seed: 77, radius: 12000 }));
  const a = PL.preview(w, 48, 18, 20), b = PL.preview(w, 48, 18, 20, {});
  assert.deepEqual(Array.from(a.rgba), Array.from(b.rgba), 'empty options change nothing');
  const c = PL.preview(w, 48, 18, 20, { colour: () => [255, 0, 255] }); let magenta = 0, other = 0;
  for (let k = 0; k < c.rgba.length; k += 4) { if (!c.rgba[k + 3]) continue; if (c.rgba[k] > c.rgba[k + 1] * 2 && c.rgba[k + 2] > c.rgba[k + 1] * 2) magenta++; else other++; }
  assert.ok(magenta > 0 && other > 0, 'the land is coloured by the layer, the sea is not');
});
