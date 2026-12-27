/* The nature kit (naturekit.js): one set of plants, grass, ground and shadows for the planet, the island and the city. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const NK = require('../naturekit.js'), I = require('../island'), T = require('../islandtravel'), VT = require('../veg/trees.js');

test('the planet and the island draw with the kit, and keep no copy of their own', () => {
  const planet = src('planetview.js'), island = src('islandflight.js');
  assert.match(planet, /NK = window\.OzoneNature/); assert.match(island, /const NK=root\.OzoneNature/);
  assert.match(planet, /PLANT_VS, PLANT_FS, SHP_FS, IMP_VS, IMP_FS, GRASS_VS, GRASS_FS/);
  for (const name of ['PLANT_VS', 'PLANT_FS', 'IMP_VS', 'IMP_FS', 'GRASS_VS', 'GRASS_FS', 'SHADOW', 'GRASS_RINGS', 'MATS']) assert.ok(!new RegExp('const ' + name + ' =').test(planet), name + ' is the kit’s');
  assert.match(island, /NK\.flatWorld\(gl/); assert.match(island, /NK\.ground\(gl\)/); assert.match(planet, /NK\.ground\(gl\)/); assert.match(planet, /NK\.shadowMap\(/);
  for (const name of [...planet.matchAll(/\bNK\.(\w+)/g), ...island.matchAll(/\bNK\.(\w+)/g)].map((m) => m[1])) assert.ok(name in NK, 'NK.' + name);
});

test('loaded before both, and kept offline', () => {
  const ix = src('index.html'), at = (f) => ix.indexOf('src="' + f + '"');
  assert.ok(at('naturekit.js') > 0 && at('naturekit.js') < at('planetview.js') && at('naturekit.js') < at('islandflight.js'));
  assert.match(src('sw.js'), /'\.\/naturekit\.js'/);
});

test('a level world’s shaders: nothing of the globe is left in them', () => {
  for (const k of ['PLANT_VS', 'PLANT_FS', 'IMP_VS', 'IMP_FS', 'GRASS_VS', 'GRASS_FS']) {
    const s = NK.flat(NK[k]);
    assert.ok(!/uAirExt|uAirCol/.test(s), k + ': the globe’s air'); assert.ok(!/normalize\(uCam\+/.test(s), k + ': up is +y');
    assert.ok(!/=cloudShade\(|\*cloudShade\(/.test(s), k + ': no cloud shell'); assert.ok(!/1\.15\),vec3\(1\.\/2\.2\)/.test(s), k + ': the globe’s tone');
    if (k.endsWith('FS')) assert.match(s, /enc\(airMix\(c,/, k);
  }
  assert.match(NK.flat(NK.PLANT_VS), /length\(base\)>uSwap\.x\*\(\.88\+\.24\*fract\(iId\*13\.7\)\)/); // a tree is its model…
  assert.match(NK.flat(NK.IMP_VS), /dist<=uSwap\.x\*\(\.88\+\.24\*fract\(iId\*13\.7\)\)/); // …or its picture, never both or neither
});

test('the light of a sky: day brighter than night, a covered sky softer, the fog as the sky drew it', () => {
  const clear = { keyDir: [0, 0.9, 0.42], sunTint: [1.03, 1, 0.95], power: 0.97, amb: [1, 1, 1], fog: [0.62, 0.74, 0.85], cover: 0.3 };
  const day = NK.light(clear), night = NK.light({ ...clear, sunTint: [0.62, 0.74, 1.06], power: 0.34, amb: [0.2, 0.23, 0.38] }), grey = NK.light({ ...clear, cover: 1 }), none = NK.light(null);
  assert.ok(day.sun[1] > 2.5 * night.sun[1] && day.amb[1] > 2.5 * night.amb[1]);
  assert.ok(grey.sun[1] < 0.5 * day.sun[1] && grey.amb[1] > day.amb[1]);
  day.fog.forEach((v, i) => assert.ok(Math.abs(Math.pow(v * day.expo, 1 / 2.2) - clear.fog[i]) < 1e-9));
  for (const l of [day, night, grey, none]) for (const v of [...l.dir, ...l.sun, ...l.amb, ...l.fog, l.expo]) assert.ok(Number.isFinite(v));
});

test('every kind of plant asked for can be grown', () => {
  assert.ok(T.PLANTS.length <= NK.IMP_K, 'every kind has its number in the far trees’ shader');
  for (const [species, stage, form] of T.PLANTS) { const d = NK.plantDesc([1, species, stage, form], 1); assert.equal(d.species, species); assert.ok(Number.isFinite(d.seed)); assert.ok(VT.resolveTreeParams(d.species, d), species); }
  for (const nm of T.COVER_KINDS) assert.ok(NK.COVER_MAT[nm], nm);
});

const p = { seed: 4211, relief: 1, forest: 'mixed', size: 1000, island: I.settings({ ...I.NEW, diameter: 3000 }) };
const g = I.generate(p), surface = T.surface(g, p);

test('what stands and grows: the same each time, on dry land, off the roads', () => {
  let trees = 0, low = 0; const kinds = new Set(), at = {};
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
    const b = surface.standBlock(i, j); if (i === 0) assert.deepEqual(b, surface.standBlock(i, j)); assert.equal(b.length % 8, 0);
    for (let q = 0; q < b.length; q += 8) { trees++; kinds.add(b[q + 6]); assert.ok(b[q + 3] > 0 && T.PLANTS[b[q + 6]], 'a kind of PLANTS'); surface.sample(b[q], b[q + 2], at); assert.ok(at.depth < 0 && at.road > 0, 'dry and off the road'); }
    const c = surface.coverBlock(i * 9, j * 9);
    for (let q = 0; q < c.length; q += 8) { low++; assert.ok(T.COVER_KINDS[Math.floor(c[q + 6])]); surface.sample(c[q], c[q + 2], at); assert.ok(at.depth < 0 && at.road > 0); }
  }
  assert.ok(trees > 2000 && low > 100 && kinds.size >= 8, trees + ' trees, ' + low + ' low plants, ' + kinds.size + ' kinds');
});

test('a felled tree leaves its block; the rest stay as they were', () => {
  let t = null; for (let i = 0; i < 40 && !t; i++) for (let j = 0; j < 40 && !t; j++) t = surface.tree(i, j);
  const bi = Math.floor(t.i / 16), bj = Math.floor(t.j / 16), before = surface.standBlock(bi, bj); surface.breakTree(t); const after = surface.standBlock(bi, bj);
  assert.equal(after.length, before.length - 8); assert.ok(surface.look(t).every(Number.isFinite));
});

test('the turf: none on a road or in the water, thick in a meadow', () => {
  const o = {}, at = {}; let road = 0, meadow = 0, wet = 0;
  for (let x = -1200; x < 1200; x += 17) for (let z = -1200; z < 1200; z += 17) {
    surface.sample(x, z, at); surface.turf(x, z, o); const n = I.names[at.biome];
    if (at.road < -0.3) { road++; assert.ok(o.kind < 0 || o.clear < 0); } else if (at.depth > 0.5) { wet++; assert.equal(o.kind, -1); } else if (n === 'meadow' && at.road > 3 && at.river > 3 && at.depth < -0.5) { meadow++; assert.ok(o.kind === 1 && o.den > 0.2 && o.clear > 0); }
  }
  for (const r of g.roads) for (const [x, z] of r.line) { surface.sample(x, z, at); if (at.road < -0.3) { road++; surface.turf(x, z, o); assert.ok(o.kind < 0 || o.clear < 0); } }
  assert.ok(road > 20 && wet > 100 && meadow > 20, [road, wet, meadow].join());
});

test('the ground’s normals agree along the edge two tiles share, and ease onto the coarser tile', () => {
  const S = T.STRIDE, N = 24, a = T.mesh({ x: 0, z: 0, w: 64 }, surface), b = T.mesh({ x: 64, z: 0, w: 64 }, surface); assert.equal(S, T.PROP_STRIDE + 8);
  for (let j = 0; j <= N; j++) for (const c of [1, S - 7, S - 6]) assert.ok(Math.abs(a[(j * (N + 1) + N) * S + c] - b[j * (N + 1) * S + c]) < 1e-6);
  const big = T.mesh({ x: 0, z: 0, w: 128 }, surface); // moved all the way, a vertex between two of the coarser tile's lies midway
  for (let i = 1; i < N; i += 2) { const v = i * S, y = a[v + 1] + a[v + S - 4], l = big[(i - 1) / 2 * S + 1], r = big[(i + 1) / 2 * S + 1]; assert.ok(Math.abs(y - (l + r) / 2) < 1e-4); }
});

test('a city plants by its climate: palms in every one, its own woods round a warm one, and never more kinds than there are pictures for', () => {
  const C = require('../city.js'), PALM = /palm/, name = (t, sf) => T.PLANTS[sf.plantOf(t)][0], seen = {};
  for (const [climate, o] of Object.entries({ cool: {}, mild: { style: 'industrial' }, warm: { style: 'mediterranean', arch: 1 }, tropic: { style: 'mediterranean', setting: 'island' } })) {
    const q = { seed: 77, relief: 1, forest: 'mixed', size: 1000, island: I.settings({ ...I.NEW, auto: true, city: C.normalize2({ ...C.preset('village', {}), pop: 6000, ...o }) }) }, w = I.generate(q), sf = T.surface(w, q); assert.equal(T.climateOf(w), climate);
    assert.ok(sf.plants.size <= NK.IMP_C ** 2, climate + ': ' + sf.plants.size); const street = new Set(), all = new Set(), c = w.centres[0]; let n = 0;
    for (let i = -90; i < 90; i++) for (let j = -90; j < 90; j++) { const t = sf.tree(Math.round(c.x / 6) + i, Math.round(c.z / 6) + j); if (!t) continue; const k = sf.plantOf(t); assert.ok(sf.plants.has(k), name(t, sf) + ' is grown here'); const R = T.PLANTS[k][4]; assert.ok(t.h > .4 && (!R || t.h <= R[1] && (t.stand || t.h >= R[0])), name(t, sf) + ' ' + t.h); all.add(name(t, sf)); if (t.street) { street.add(name(t, sf)); n++; } }
    assert.ok(n > 60, n + ' street trees'); assert.ok(street.size >= 6, climate + ': ' + [...street]); assert.ok([...all].some((k) => PALM.test(k)), climate + ' has palms: ' + [...all]); seen[climate] = all;
  }
  assert.ok(seen.cool.has('smaple') && !seen.tropic.has('smaple') && !seen.warm.has('rspruce')); assert.ok(seen.tropic.has('coconut_palm'));
});
