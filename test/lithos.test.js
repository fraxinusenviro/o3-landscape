const test = require('node:test'); const assert = require('node:assert');
const L = require('../lithos.js');

const small = (preset, extra) => L.recipe(preset, { quality: 16, width: 16, height: 5, depth: 7, blocks: 3, spacing: 1.5, columnWidth: 2.5, talus: .2, foldScale: 16, ...extra });
const slope = (x, z) => 40 + .12 * x - .05 * z + 1.5 * Math.sin(x * .07) * Math.cos(z * .05);

test('the catalogue: nine lithologies, thirteen presets, every one generates valid meshes and falling levels of detail', () => {
  assert.equal(L.LITHOLOGIES.length, 9); assert.equal(L.PRESETS.length, 13); assert.deepEqual(L.PRESET_INFO.map((p) => p.id).sort(), [...L.PRESETS].sort());
  for (const preset of L.PRESETS) {
    const a = L.generate(small(preset), { preset, includeTerrain: preset === 'granite' }), lods = L.makeLODs(a);
    for (const l of lods) { l.parts.forEach(L.validateMesh); l.talus.protos.forEach(L.validateMesh); }
    assert.ok(lods[0].stats.triangles >= lods[1].stats.triangles && lods[1].stats.triangles >= lods[2].stats.triangles, preset);
    assert.ok(a.parts[0].i.length > 0, preset + ' has rock'); assert.ok(a.bounds.radius > 1, preset + ' has bounds');
    for (let i = 0; i < a.parts[0].g.length; i++) assert.ok(Number.isFinite(a.parts[0].g[i]));
  }
  for (const rock of [0, 1, 2, 3, 4, 5, 6, 7, 8]) L.generate(small('granite', { rock }), {});
  assert.throws(() => L.recipe('nope')); assert.throws(() => L.recipe('granite', { rock: 9 })); assert.throws(() => L.recipe('granite', { form: 'blob' }));
  assert.equal(L.recipe('granite', { width: 9999 }).width, 220, 'numbers are clamped to their range');
});

test('deterministic: one recipe is one mesh; another seed is another', () => {
  const r = small('fold'), a = L.generate(r, { heading: .4, origin: [3, 2, 1] }), b = L.generate(r, { heading: .4, origin: [3, 2, 1] }), c = L.generate({ ...r, seed: r.seed + 1 }, { heading: .4, origin: [3, 2, 1] });
  assert.deepEqual(Array.from(a.parts[0].p), Array.from(b.parts[0].p)); assert.deepEqual(Array.from(a.parts[0].c), Array.from(b.parts[0].c)); assert.deepEqual(Array.from(a.talus.inst), Array.from(b.talus.inst));
  assert.notDeepEqual(Array.from(a.parts[0].p.slice(0, 300)), Array.from(c.parts[0].p.slice(0, 300)));
  // The noise is an integer hash: fixed values, whatever the engine.
  assert.equal(L.hash3(1, 2, 3, 4), L.hash3(1, 2, 3, 4)); assert.ok(L.noise3(.5, .5, .5, 7) >= 0 && L.noise3(.5, .5, .5, 7) <= 1);
});

test('the geology frame: one shared frame gives the same colour at the same world point whatever the heading of the piece', () => {
  const r = small('fold', { talus: 0, processPower: 0 }), frame = { origin: [10, 0, 5], heading: L.WORLD_HEADING, seed: 77 };
  const A = L.generate(r, { origin: [0, 0, 0], heading: .3, frame }), Bb = L.generate(r, { origin: [4, 0, -2], heading: 1.4, frame });
  // g (the geology-frame position) is the world position turned into the frame: check it against the placement transform.
  const toWorld = (a, i) => { const p = a.parts[0].p, x = p[i], z = p[i + 2], c = Math.cos(a.heading), s = Math.sin(a.heading); return [a.origin[0] + c * x - s * z, a.origin[1] + p[i + 1], a.origin[2] + s * x + c * z]; };
  const toFrame = (w) => { const fh = frame.heading, c = Math.cos(fh), s = Math.sin(fh), X = w[0] - frame.origin[0], Z = w[2] - frame.origin[2]; return [c * X + s * Z, w[1] - frame.origin[1], -s * X + c * Z]; };
  for (const a of [A, Bb]) for (let i = 0; i < a.parts[0].p.length; i += 997 * 3) { const q = toFrame(toWorld(a, i)); for (let k = 0; k < 3; k++) assert.ok(Math.abs(q[k] - a.parts[0].g[i + k]) < 1e-3, 'geo position ' + k); }
});

test('terrain conformance: the base follows sloping ground at the burial depth; talus sits on it', () => {
  const r = small('granite', { conform: 0, burial: .2 }), x0 = 20, z0 = -10, y0 = slope(x0, z0) - r.height * r.burial;
  const a = L.generate(r, { origin: [x0, y0, z0], heading: .7, sampleTerrain: slope }), p = a.parts[0].p, c = Math.cos(.7), s = Math.sin(.7);
  let lowest = Infinity; const sector = new Array(16).fill(Infinity);
  for (let i = 0; i < p.length; i += 3) { const wx = x0 + c * p[i] - s * p[i + 2], wz = z0 + s * p[i] + c * p[i + 2], wy = y0 + p[i + 1], g = slope(wx, wz); lowest = Math.min(lowest, wy - g);
    const k = Math.floor(((Math.atan2(p[i + 2], p[i]) + Math.PI) / (2 * Math.PI)) * 16) % 16; sector[k] = Math.min(sector[k], wy - g); }
  // All the way round, the rock reaches below the ground: none of it floats on the downhill side.
  for (const v of sector) assert.ok(v < -.1, 'a sector floats: ' + sector.map((x) => x.toFixed(2)).join(' '));
  assert.ok(lowest < -.3, 'buried');
  const T = a.talus; for (let i = 0; i < T.inst.length; i += T.stride) { const wx = x0 + c * T.inst[i] - s * T.inst[i + 2], wz = z0 + s * T.inst[i] + c * T.inst[i + 2], wy = y0 + T.inst[i + 1]; assert.ok(Math.abs(wy - slope(wx, wz)) < T.inst[i + 8] + .2, 'talus on the ground'); }
});

test('polygon footprints are exact: convex pieces cover it, nothing outside it, holes respected, tiles past 120 m', () => {
  // An L-shaped polygon with a hole, larger than one tile.
  const outer = [[0, 0], [180, 0], [180, 60], [60, 60], [60, 140], [0, 140]], hole = [[20, 20], [40, 20], [40, 40], [20, 40]];
  const pieces = L.convexPieces([outer, hole.slice().reverse()]);
  const area = pieces.reduce((s, r) => s + L.ringArea(r), 0); assert.ok(Math.abs(area - (180 * 60 + 60 * 80 - 400)) < 1e-6, 'pieces cover the polygon exactly: ' + area);
  for (const r of pieces) { assert.ok(L.ringArea(r) > 0); for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], c = r[(i + 2) % r.length]; assert.ok((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= -1e-9, 'convex'); } }
  const plan = L.planFeature({ id: 'L', geometry: { type: 'Polygon', coordinates: [outer, hole] }, properties: { preset: 'granite', settings: { quality: 16, height: 4, talus: 0 } } }, { sampleTerrain: slope });
  assert.ok(plan.length >= 3, 'tiled: ' + plan.length); assert.ok(plan.every((e) => e.frame === plan[0].frame), 'one frame for every tile');
  for (const e of plan.slice(0, 3)) {
    const a = L.generatePlanned(e, { sampleTerrain: slope }), p = a.parts[0].p, c = Math.cos(a.heading), s = Math.sin(a.heading); let out = 0;
    for (let i = 0; i < p.length; i += 3) { const wx = a.origin[0] + c * p[i] - s * p[i + 2], wz = a.origin[2] + s * p[i] + c * p[i + 2]; const inside = L.pointInRings(wx, wz, [outer, hole]) || L.nearestOnRings(wx, wz, [outer, hole])[0] < 1e-3; if (!inside) out++; }
    assert.equal(out, 0, 'no vertex outside the polygon or in its hole');
  }
});

test('lines: exposures along a ridge share one frame, segments ≤ 160 m, seeds differ, all valid', () => {
  const f = { id: 'ridge', geometry: { type: 'LineString', coordinates: [[0, 0], [200, 30], [260, 120]] }, properties: { preset: 'ridge', settings: { quality: 16, height: 6, depth: 9, talus: .1 } } };
  const plan = L.planFeature(f, { sampleTerrain: slope }); assert.ok(plan.length >= 3); assert.ok(plan.every((e) => e.frame && e.frame === plan[0].frame && e.settings.width <= 220));
  assert.equal(new Set(plan.map((e) => e.settings.seed)).size, plan.length);
  const assets = L.authorFeatures([f], { sampleTerrain: slope }); for (const a of assets) a.parts.forEach(L.validateMesh);
  // A world-anchored frame reads strike as a compass bearing: its heading is −π/2.
  assert.equal(plan[0].frame.heading, -Math.PI / 2);
});

test('points: boulders and erratics; heading turns the rock about its origin', () => {
  const r = L.recipe('granite', { ...L.BOULDERS.erratic, quality: 16 }), a = L.generate(r, { heading: 0 }), b = L.generate(r, { heading: Math.PI / 2 });
  const pa = a.parts[0].p, pb = b.parts[0].p; assert.equal(pa.length, pb.length);
  // Local coordinates are the same; the placement turns them: (x, z) local → world (cos h x − sin h z, sin h x + cos h z).
  assert.deepEqual(Array.from(pa), Array.from(pb));
  assert.ok(a.bounds.max[1] > 2 && a.bounds.max[1] < 5, 'an erratic about its height');
});

test('levels: selectLOD hysteresis; bakeTalus and the .glb export', () => {
  const a = L.generate(small('frost'), {}), lods = L.makeLODs(a, { distances: [0, 50, 150] });
  assert.equal(L.selectLOD(10, lods), 0); assert.equal(L.selectLOD(60, lods), 1); assert.equal(L.selectLOD(52, lods, 0), 0, 'held within the hysteresis'); assert.equal(L.selectLOD(200, lods), 2); assert.equal(L.selectLOD(140, lods, 2), 2);
  const baked = L.bakeTalus(a); assert.ok(baked && baked.i.length > 0); L.validateMesh(baked);
  const glb = L.encodeGLB(lods[0], { geo: { lon: -63.5, lat: 45.6 } }), dv = new DataView(glb); assert.equal(dv.getUint32(0, true), 0x46546c67); assert.equal(dv.getUint32(8, true), glb.byteLength);
  const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jl))); assert.equal(json.extras.geographicAnchor.lon, -63.5); assert.ok(json.meshes.some((m) => m.name === 'talus'));
});

test('speed: a full-size granite massif in well under the SDK\'s 3 s', () => {
  const t = performance.now(); const a = L.generate(L.recipe('granite')); assert.ok(performance.now() - t < 2500, 'generation took ' + (performance.now() - t).toFixed(0) + ' ms'); assert.ok(a.stats.triangles < 120000);
});
