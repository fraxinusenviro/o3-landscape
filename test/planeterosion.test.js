/* Planet erosion (1.95): the setting, its place in a landed square's source id, the cube-sphere erosion layer, and the
 * fine erosion of a landed square. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js');

test('erosion: a setting of its own, absent on older planets, written into a square\'s id only when on', () => {
  assert.equal(PL.normalize({}).erosion, 0, 'absent: none, so a planet made before it is as it was');
  assert.equal(PL.normalize({ erosion: 63 }).erosion, 65); assert.equal(PL.normalize({ erosion: 300 }).erosion, 100); assert.equal(PL.normalize({ erosion: -4 }).erosion, 0);
  assert.ok(PL.EROSION_DEFAULT > 0 && PL.EROSION_DEFAULT <= 100);
  const old = PL.normalize({ seed: 4242, radius: 25000 }), id0 = PL.sourceId(old, 1.5, -2.5);
  assert.equal(id0, 'planet:4242:25000:0:1:0:1.50000:-2.50000', 'an older id is written as it always was');
  assert.equal(PL.parseSource(id0).p.erosion, 0);
  const p = PL.normalize({ seed: 4242, radius: 25000, erosion: 60 }), id = PL.sourceId(p, 1.5, -2.5);
  assert.equal(id, 'planet:4242:25000:0:1:0:e60:1.50000:-2.50000');
  assert.deepEqual(PL.parseSource(id), { p, lat: 1.5, lon: -2.5 });
  // With everything else that can be written before it: the mountains, the land cover and geology.
  const all = PL.normalize({ seed: 9, ridge: 1, sharp: 1.5, roads: 1, open: 0.5, geo: 1, evolve: 1, erosion: 35 }), aid = PL.sourceId(all, -3, 4);
  assert.match(aid, /:v[\d.,]+:g[-\d.,]+:e35:-3\.00000:4\.00000$/); assert.deepEqual(PL.parseSource(aid).p, all);
  assert.equal(PL.paramKey(p), PL.paramKey(old), 'the edits stored for a planet are kept whatever its erosion');
});

test('the erosion layer: valleys cut into the land, the sea left alone, the same every time', () => {
  const w = PL.make({ seed: 3, radius: 2000, erosion: 60 }), g = (x, y, z, r) => w.ground(x, y, z, r);
  const a = PL.erosionLayer(w.R, g, { strength: 0.6 }), b = PL.erosionLayer(w.R, g, { strength: 0.6 });
  assert.equal(a.N, 64); assert.equal(a.delta.length, 6 * a.N * a.N); assert.deepEqual(a.delta, b.delta, 'deterministic');
  assert.ok(a.ledger.maxCut < -5, 'valleys are cut: ' + a.ledger.maxCut); assert.ok(a.ledger.land > 0 && a.ledger.steps > 10);
  // Cells of the sea are never changed, and nothing on land is cut below the sea's level.
  const d = [0, 0, 0]; let sea = 0, under = 0;
  for (let f = 0; f < 6; f++) for (let j = 0; j < a.N; j += 3) for (let i = 0; i < a.N; i += 3) { const k = (f * a.N + j) * a.N + i; PL.faceDir(f, (i + 0.5) / a.N * 2 - 1, (j + 0.5) / a.N * 2 - 1, d);
    const e = g(d[0], d[1], d[2], a.cell); if (e < -5) { sea++; assert.equal(a.delta[k], 0); } else if (e > 1 && e + a.delta[k] < 0) under++; }
  assert.ok(sea > 0); assert.equal(under, 0, 'land is not cut under the sea');
  const none = PL.erosionLayer(w.R, g, { strength: 0 }); assert.ok(none.delta.every((v) => v === 0), 'strength 0 changes nothing');
});

test('evolveData and prepareWater: the erosion is the planet\'s evolution layer, and the evolution is added on it', () => {
  const w = PL.make({ seed: 3, radius: 2000, erosion: 60 }), e = w.evolveData();
  assert.equal(e.ledger.kind, 'erosion');
  const both = PL.make({ seed: 3, radius: 2000, erosion: 60, evolve: 1 }).evolveData();
  assert.equal(both.N, e.N, 'one grid'); assert.ok(both.ledger.erosion && both.ledger.erosion.kind === 'erosion');
  const plain = PL.make({ seed: 3, radius: 2000 }), r0 = PL.prepareWater(plain); assert.equal(r0.evo, null, 'no erosion, no layer');
  const W = PL.make({ seed: 3, radius: 2000, erosion: 60 }), r = PL.prepareWater(W);
  assert.ok(r.evo && W.evolution, 'the layer is set'); assert.ok(r.D && r.D.LK, 'and the water made over it');
  // The ground is the worn ground: lower somewhere, the same over the sea.
  let lower = 0; for (let i = 0; i < 4000; i++) { const y = 1 - 2 * (i + 0.5) / 4000, s = Math.sqrt(1 - y * y), t = i * 2.399963, x = s * Math.cos(t), z = s * Math.sin(t);
    if (W.ground(x, y, z, 30) < plain.ground(x, y, z, 30) - 1) lower++; }
  assert.ok(lower > 10, 'valleys on the globe: ' + lower);
});

test('a landed square of an eroded planet is worn finer, and still meets the globe round it', () => {
  const w = PL.make({ seed: 7, radius: 10000, erosion: 60 }); let spot = null, best = -1;
  for (let a = -50; a <= 50; a += 5) for (let b = -180; b < 180; b += 5) { const d = PL.dirOf(a, b), e = w.elev(d[0], d[1], d[2], 200); if (e > best) { best = e; spot = [a, b]; } }
  const size = 800, P = PL.patch(w, spot[0], spot[1], size), Q = PL.patch(w, spot[0], spot[1], size);
  assert.ok(P.wear && P.wear.change.length === P.wear.n * P.wear.n, 'worn on a grid of its own'); assert.ok(P.wear.stats.cut < -1);
  let diff = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = i * size / 10, z = j * size / 10, h = P.height(x, z); assert.equal(h, Q.height(x, z), 'the same square every time'); const d = P.dirAt(x, z); diff = Math.max(diff, Math.abs(h - w.elev(d[0], d[1], d[2], Math.max(0.4, size / 1000 * 0.5)))); }
  assert.ok(diff > 0.5, 'the square\'s ground is worn: ' + diff);
  // Past the margin the square is the globe's own ground.
  const x = size * 0.62, d = P.dirAt(x, 0); assert.equal(P.height(x, 0), w.elev(d[0], d[1], d[2], Math.max(0.4, size / 1000 * 0.5)));
  // A planet without erosion: no fine erosion either.
  const plain = PL.patch(PL.make({ seed: 7, radius: 10000 }), spot[0], spot[1], size); assert.equal(plain.wear, null);
});
