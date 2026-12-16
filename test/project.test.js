const test = require('node:test'), assert = require('node:assert');
const P = require('../project.js');
const T = { source: 'hrdem', origin: [45.123456, -63.5], width: 500, depth: 500 };

test('a terrain key names the source, the centre and the square', () => {
  assert.equal(P.terrainKey(T), 'hrdem|45.12346,-63.50000|500x500');
  assert.notEqual(P.terrainKey(T), P.terrainKey({ ...T, width: 600 }));
});
test('a new project is whole, and normalising it changes nothing', () => {
  const p = P.create(T, 'Site A'); assert.equal(p.name, 'Site A'); assert.equal(p.key, P.terrainKey(T));
  for (const k of ['layers', 'views', 'sheets']) assert.deepEqual(p[k], []);
  assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(p))), p);
});
test('a record with missing parts reads as an empty project, not a broken one', () => {
  const p = P.normalize({ id: 'x', key: 'k', name: 'Old' }); assert.deepEqual(p.layers, []); assert.equal(typeof p.info, 'object');
});
test('layers add at the top, move, and are removed by id', () => {
  const p = P.create(T, 'S'); const a = P.addLayer(p, { name: 'A', kind: 'vector', src: { type: 'file' } }), b = P.addLayer(p, { name: 'B', kind: 'raster', src: { type: 'xyz', url: 'https://x/{z}/{y}/{x}' } });
  assert.equal(p.layers.length, 2); const i = p.layers.findIndex((l) => l.id === a.id); P.moveLayer(p, a.id, i === 0 ? 1 : -1); assert.notEqual(p.layers.findIndex((l) => l.id === a.id), i);
  P.removeLayer(p, b.id); assert.deepEqual(p.layers.map((l) => l.name), ['A']);
});
test('a layer with no source is refused, never guessed', () => { assert.equal(P.normLayer({ name: 'x', kind: 'vector' }), null); assert.equal(P.normLayer(null), null); });
test('names are made unique by a number', () => { assert.equal(P.uniqueName([{ name: 'View' }, { name: 'View 2' }], 'View'), 'View 3'); assert.equal(P.uniqueName([], 'View'), 'View'); });
test('a project file round-trips and never carries a token', () => {
  const p = P.create(T, 'S'); P.addLayer(p, { name: 'OGC', kind: 'vector', src: { type: 'ogc', url: 'https://h/ogc/v1', collection: 'c', token: 'SECRET' } });
  const f = JSON.parse(JSON.stringify(P.pack(p, { 'ozone.earth.k': '[]' }, { 'layer/a.geojson': '{}' }))); assert.ok(!JSON.stringify(f).includes('SECRET'));
  const u = P.unpack(f); assert.equal(u.project.name, 'S'); assert.equal(u.legacy['ozone.earth.k'], '[]'); assert.equal(u.blobs['layer/a.geojson'], '{}');
});
test('a file of another kind is refused', () => { assert.throws(() => P.unpack({ kind: 'something-else' })); assert.throws(() => P.unpack(null)); });
test('a file stem is safe for a file name', () => { assert.match(P.fileStem('Wentworth Valley / Lot #4'), /^[a-z0-9-]+$/); });
test('every legacy key is named for the terrain', () => { const k = Object.values(P.legacyKeys('abc')); assert.ok(k.length >= 5); for (const v of k) assert.ok((v.startsWith('ozone.') || v.startsWith('veg.edits.')) && v.endsWith('.abc'), v); assert.equal(P.legacyKeys('abc').plants, 'veg.edits.abc', 'the Plant Studio’s placements travel with the project'); });
