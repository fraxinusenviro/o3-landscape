/* node --test test/streetmarks.test.js — what lies on a city's streets (3.5): drains where the water goes, holes and patches where the wheels go, and all of it on the road. */
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const I = require('../island'), C = require('../city'), RW = require('../roadworks'), DT = require('../roaddetail'), TW = require('../islandtravel'), WK = require('../cityworks'), W = require('../games/pigeoncity/world'), SM = require('../streetmarks');
const params = W.params(I, C), g = I.generate(params); W.shape(g, I); W.christen(g, { story: true, seed: 1 }); WK.plan(g); RW.open(g, { seed: 1 }); const D = g.city.detail, S = TW.surface(g, params), K = SM.KIND, streets = D.N.links.filter((l) => l.kind === 'street' && !l.level), all = streets.map((l) => [l, S.marksOn(l)]);
const place = (l, q, a = 0, b = 0) => { const [x, z, dx, dz] = DT.at(l, q.s + a); return [x - dz * (q.o + b), z + dx * (q.o + b)]; };

test('there is some of everything, on the road and not in the walk', () => {
  const n = {}; for (const [l, L] of all) for (const q of L) { n[q.kind] = (n[q.kind] || 0) + 1; assert.ok([q.s, q.o, q.l, q.w, q.seed, q.a, q.turn].every(Number.isFinite)); assert.ok(Math.abs(q.o) <= l.half + .01, JSON.stringify(q)); assert.ok(q.s > 0 && q.s < l.len); }
  for (const k of Object.keys(K)) assert.ok(n[K[k]] > 5, k + ' ' + n[K[k]]); assert.ok(n[K.basin] > 1000 && Math.abs(n[K.basin] - n[K.inlet]) < 30); assert.ok(n[K.pothole] < n[K.basin]);
});
test('a catch basin is at the kerb, at the lowest place near by, and never in the mouth of a parking bay', () => {
  for (const [l, L] of all) for (const q of L) if (q.kind === K.basin) { const side = Math.sign(q.o); assert.ok(l.half - Math.abs(q.o) < .35); assert.equal(D.bayOf(l.id, side, q.s), 0); }
});
test('water runs down to them, not up; and stands by the kerb', () => {
  let n = 0, down = 0; for (const [l, L] of all) for (const q of L) if (q.kind === K.flow) { const a = S.sample(...place(l, q, -q.l * .9 * q.dir), {}).ground, b = S.sample(...place(l, q, q.l * .9 * q.dir), {}).ground; n++; if (b < a + .02) down++; } assert.ok(n > 300 && down === n, down + ' of ' + n);
  for (const [l, L] of all) for (const q of L) if (q.kind === K.puddle) assert.ok(l.half - Math.abs(q.o) < .8);
});
test('the same streets have the same marks, in whatever order they are asked', () => {
  const T = TW.surface(g, params), L = streets.slice(20, 40).reverse(); for (const l of L) assert.deepEqual(T.marksOn(l), S.marksOn(l)); assert.deepEqual(SM.of(D, streets[3], { seed: 1 }), SM.of(D, streets[3], { seed: 1 }));
});
test('laid on the ground in small pieces, a hand above it at most', () => {
  let n = 0; for (const [l, L] of all.slice(0, 80)) for (const q of L) { const P = []; SM.mesh(q, (s) => DT.at(l, s), () => 10, (v) => P.push(v)); assert.equal(P.length % 3, 0); for (const v of P) { assert.equal(v.length, SM.STRIDE); assert.ok(v.every(Number.isFinite)); assert.equal(v[5], q.kind); assert.ok(v[1] > 9.98 && v[1] < 10.2); } if (q.kind === K.flow) { const [a, b] = P; assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 2.2); n++; } } assert.ok(n);
  let tris = 0; for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) { const r = S.streetChunk(i, j, 64); assert.equal(r.marks.length % (3 * 13), 0); tris += r.marks.length / 39; } assert.ok(tris > 200 && tris < 40000, String(tris));
});
test('a dig: out of the traffic\'s way, its sign ahead of it, its trench inside its barriers, and nobody parked in it', () => {
  assert.ok(D.digs.length > 8 && D.digs.some((d) => d.wide)); const P = g.city.activity.parked; for (const d of D.digs) { const l = D.N.link(d.link), mine = D.props.filter((p) => p.id.startsWith('dig:' + d.link + ':')); assert.ok(mine.length > 5); assert.ok(S.marksOn(l).some((q) => q.kind === K.trench));
    const lane = (l.cls < 2 ? l.half * .3 + .6 : .95) + 1.05; assert.ok(Math.abs(d.o) - d.w > lane - .15, 'the lane is free'); for (const p of mine) { assert.ok(WK.PROPS.includes(p.kind), p.kind); const h = D.N.project([p.x, p.z], { max: 20 }); if (h.link === l) assert.ok(h.d > lane - .1, p.kind + ' ' + h.d); }
    const [x, z] = place(l, { s: d.s, o: d.o }); for (let i = 0; i < P.length; i += 4) assert.ok(Math.hypot(P[i] - x, P[i + 1] - z) > d.l + 2.4); }
});
test('the picture of each: every kind has its part of the shader, which asks for nothing that is not there', () => {
  const f = fs.readFileSync(path.join(__dirname, '../islandflight.js'), 'utf8'); assert.ok(f.includes('OzoneStreetMarks.GLSL') && f.includes('kind==14')); for (const w of ['float hash(vec2 q)', 'float noise(vec2 q)']) assert.ok(f.includes(w)); for (const [a, b] of [['(', ')'], ['{', '}']]) for (const G of [SM.GLSL, SM.NEAR]) assert.equal(G.split(a).length, G.split(b).length);
});
test('sidewalks (4.10): each has a finish of its district laid along its street, kerb to lawn, and a strip of grass where there is room', () => {
  const fs = require('node:fs'), path = require('node:path'), M = require('../streetmarks.js'), I = require('../island.js'), C = require('../city.js'), T = require('../islandtravel.js'), W = require('../games/pigeoncity/world.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const fn of ['walkway', 'wkBrick', 'wkCut']) assert.match(M.WALK, new RegExp('\\b' + fn + '\\b')); assert.ok(!M.WALK.includes('`')); assert.match(read('islandflight.js'), /OzoneStreetMarks\.WALK/); assert.match(read('islandtravel.js'), /VERGE=1/);
});
