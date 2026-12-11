const test = require('node:test'); const assert = require('node:assert');
const RG = require('../rockgen.js');

test('every kind of stone: closed, outward, about a unit across, set into the ground, three levels of detail', () => {
  for (const kind of Object.keys(RG.KINDS)) for (const seed of [1, 2, 77]) {
    const s = RG.make(kind, seed); assert.equal(s.lods.length, 3); assert.deepEqual(s.triangles, [1280, 320, 80]);
    s.lods.forEach((A, l) => assert.equal(A.length, s.triangles[l] * 30));
    const A = s.lods[0], n = A.length / 10, lo = [9, 9, 9], hi = [-9, -9, -9], c = [0, 0, 0]; for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) c[q] += A[i * 10 + q] / n;
    let inward = 0; for (let i = 0; i < n; i++) { const o = i * 10; for (let q = 0; q < 10; q++) assert.ok(Number.isFinite(A[o + q]));
      for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], A[o + q]); hi[q] = Math.max(hi[q], A[o + q]); }
      if ((A[o] - c[0]) * A[o + 3] + (A[o + 1] - c[1]) * A[o + 4] + (A[o + 2] - c[2]) * A[o + 5] < 0) inward++; assert.ok(A[o + 9] >= 0.25 && A[o + 9] <= 1, 'ao in range'); assert.equal(A[o + 8], 0); }
    assert.ok(inward / n < 0.01, `${kind}: normals outward (${inward})`);
    assert.ok(Math.abs(Math.max(hi[0] - lo[0], hi[2] - lo[2]) - 1) < 1e-4, `${kind}: a unit across`);
    assert.ok(lo[1] < 0 && lo[1] > -0.45 * s.height - 1e-6 && Math.abs(hi[1] - lo[1] - s.height) < 1e-4, `${kind}: set into the ground`);
    // Closed: every edge of the finest level is shared by two triangles, once each way.
    const E = new Map(), key = (o) => [0, 1, 2].map((q) => A[o + q].toFixed(5)).join(',');
    for (let t = 0; t < n / 3; t++) for (let e = 0; e < 3; e++) { const a = key((t * 3 + e) * 10), b = key((t * 3 + (e + 1) % 3) * 10), k = a + '|' + b; E.set(k, (E.get(k) || 0) + 1); }
    for (const [k, v] of E) { const [a, b] = k.split('|'); assert.equal(v, 1); assert.equal(E.get(b + '|' + a), 1, `${kind}: closed`); }
  }
});

test('stones are the same from the same seed, and differ from another', () => {
  const a = RG.make('block', 9), b = RG.make('block', 9), c = RG.make('block', 10); assert.deepEqual(Array.from(a.lods[1]), Array.from(b.lods[1]));
  assert.notDeepEqual(Array.from(a.lods[2]), Array.from(c.lods[2]));
  // The levels of detail are the same stone: the coarse one's corners lie on the fine one's surface.
  const F = a.lods[0], C = a.lods[2], pts = new Set(); for (let i = 0; i < F.length; i += 10) pts.add([0, 1, 2].map((q) => F[i + q].toFixed(4)).join(','));
  let on = 0; for (let i = 0; i < C.length; i += 10) if (pts.has([0, 1, 2].map((q) => C[i + q].toFixed(4)).join(','))) on++; assert.equal(on, C.length / 10);
  assert.throws(() => RG.make('pebble', 1));
});

test('where stones lie: what each place calls for', () => {
  const base = { slope: 5, above: 5, hi: 0.3, convex: 0.5, water: 0, depth: 0, shore: NaN, bare: 0 };
  assert.equal(RG.site({ ...base, slope: 55 }), null, 'a cliff face is the ground\'s own rock');
  const tal = RG.site({ ...base, slope: 25, above: 55 }); assert.equal(tal.name, 'talus'); assert.ok(tal.size[1] >= 3 && tal.kinds.some((k) => k[0] === 'block'));
  assert.equal(RG.site({ ...base, slope: 30 }).name, 'scree');
  assert.equal(RG.site({ ...base, slope: 8, scree: 0.7 }).name, 'scree', 'the ground\'s own scree');
  assert.equal(RG.site({ ...base, slope: 12, talus: 0.6 }).name, 'talus', 'the ground\'s own talus');
  assert.equal(RG.site({ ...base, slope: 38, cliff: 0.5 }).name, 'ledge'); assert.equal(RG.site({ ...base, slope: 40, cliff: 0.9 }), null);
  assert.ok(RG.site({ ...base, boulder: 1 }).den > RG.site(base).den * 5, 'the ground\'s boulder patches');
  assert.equal(RG.site({ ...base, slope: 16, convex: 0.8 }).name, 'outcrop');
  const rb = RG.site({ ...base, water: 3, depth: 0.8 }); assert.equal(rb.name, 'riverbed'); assert.equal(rb.wet, 1); assert.ok(rb.kinds[0][0] === 'cobble');
  assert.equal(RG.site({ ...base, water: 1, depth: 3 }).name, 'underwater'); assert.equal(RG.site({ ...base, water: 1, depth: 20 }), null, 'not on the deep sea floor');
  assert.equal(RG.site({ ...base, shore: 0.4, seaShore: true }).name, 'beach'); assert.equal(RG.site({ ...base, shore: 0.4 }).name, 'bank');
  const sc = RG.site(base), sb = RG.site({ ...base, bare: 1 }); assert.equal(sc.name, 'scatter'); assert.ok(sb.den > sc.den * 3, 'bare country is stonier');
  for (const t of [0, 0.3, 0.7, 1]) { const v = RG.size([0.2, 2], t); assert.ok(v >= 0.2 && v <= 2); } assert.ok(RG.size([0.2, 2], 0.5) < 0.6, 'small stones commoner');
});

test('open ground: more stones in open biomes and in boulder fields, each biome its own kinds, some in clusters', () => {
  const base = { slope: 5, above: 5, hi: 0.3, convex: 0.5, water: 0, depth: 0, shore: NaN, bare: 0 };
  const at = (biome, field) => RG.site({ ...base, biome, field });
  for (const b of ['tundra', 'alpine', 'savanna', 'steppe', 'desert']) { const s = at(b, 0.5); assert.equal(s.name, 'scatter'); assert.ok(s.den > at('forest', 0.5).den * 2, b + ': denser than a forest');
    assert.ok(s.cluster > 0 && s.cluster < 1 && s.sink >= 0 && s.sink < 0.5, b + ': clusters and burial'); assert.ok(s.kinds.every((k) => RG.KINDS[k[0]]), b + ': known kinds'); }
  assert.ok(at('savanna', 0.9).den > at('savanna', 0.1).den * 5, 'a boulder field has many more than the ground round it');
  assert.ok(at('savanna', 0.9).size[1] > at('savanna', 0.1).size[1], 'and larger');
  assert.ok(at('desert', 1).den <= 0.035, 'never more than the cap'); assert.ok(at('desert', 0.5).kinds.some((k) => k[0] === 'spire') && !at('savanna', 0.5).kinds.some((k) => k[0] === 'spire'));
  assert.deepEqual(at('nowhere', 0.5).kinds, RG.OPEN._.k, 'an unknown biome takes the default');
});
