const test = require('node:test'), assert = require('node:assert'), A = require('../assetlib.js');
const VT = require('../veg/trees.js'), VF = require('../veg/ferns.js'), VE = require('../veg/ecology.js'), R = require('../rockgen.js'), L = require('../lithos.js'), AT = require('../atmosphere.js'), PD = require('../planetdrive.js');
const src = (definitions) => ({ library: require('../library/index.json'), structures: require('../structures/index.json'), trees: VT.TREE_PRESETS, shrubs: VT.SHRUB_PRESETS, ferns: VF.FERN_PRESETS, communities: VE.COMMUNITIES, rocks: R.KINDS, formations: L.PRESETS, boulders: L.BOULDERS, vehicles: PD.SPECS, skies: AT.SKIES, definitions });
test('one catalogue of every registry: unique ids, a known category and kind for each entry', () => {
  const e = A.catalogue(src()), ids = new Set(e.map((x) => x.id)), cats = new Set(A.CATEGORIES.map((c) => c.id)); assert.equal(ids.size, e.length); assert.ok(e.length > 100);
  for (const x of e) { assert.ok(x.name, x.id); assert.ok(cats.has(x.category), x.id + ' → ' + x.category); assert.ok(A.TYPES[x.type], x.id + ' → ' + x.type); assert.ok(Array.isArray(x.tags)); }
  const n = A.counts(e); assert.equal(n.categories.trees, Object.keys(VT.TREE_PRESETS).length); assert.equal(n.categories.environment, AT.SKIES.length); assert.equal(n.categories.assemblies, Object.keys(VE.COMMUNITIES).length); assert.equal(n.types.static, require('../library/index.json').models.length + 1 + Object.keys(PD.SPECS).length);
});
test('every scanned model’s role has a shelf, and its licence and source are carried', () => {
  const lib = require('../library/index.json').models; for (const m of lib) assert.ok(A.ROLE_CATEGORY[m.role], 'no category for role ' + m.role);
  const e = A.catalogue(src()).filter((x) => x.id.startsWith('lib:')); assert.equal(e.length, lib.length); for (const x of e) { assert.ok(x.licence && x.source && x.file.startsWith('library/'), x.id); } assert.ok(e.some((x) => x.far) && e.some((x) => x.triangles > 0));
});
test('grown species can be edited in the Vegetation Lab; scanned models and presets cannot', () => {
  const e = A.catalogue(src()); for (const x of e) { if (x.type === 'procedural') { assert.equal(x.lab, 'veglab'); assert.ok(x.species && (x.kind === 'tree' || x.kind === 'fern')); } if (x.type === 'static' || x.type === 'preset') assert.equal(x.lab, null); }
  assert.equal(e.find((x) => x.id === 'shrub:alder').category, 'shrubs'); assert.equal(e.find((x) => x.id === 'fern:ostrich').category, 'herbs');
});
test('search: every word must be found, in a name, a Latin name, a tag or a source; category, kind and favourites narrow it', () => {
  const e = A.catalogue(src()); assert.deepStrictEqual(A.search(e, { q: 'picea rubens' }).map((x) => x.id), ['tree:rspruce']); assert.ok(A.search(e, { q: 'SPRUCE' }).some((x) => x.type === 'assemblage'));
  assert.ok(A.search(e, { q: 'spruce', category: 'trees' }).every((x) => x.category === 'trees')); assert.ok(A.search(e, { q: 'poly haven' }).length > 5); assert.equal(A.search(e, { q: 'zzzz' }).length, 0);
  assert.deepStrictEqual(A.search(e, { onlyFavourites: true, favourites: new Set(['sky:clear', 'tree:bfir']) }).map((x) => x.id).sort(), ['sky:clear', 'tree:bfir']); assert.equal(A.search(e, {}).length, e.length);
});
test('the user’s definitions: saved, replaced, copied, removed, and listed first on their shelf', () => {
  const preset = { kind: 'tree', species: 'rspruce', stage: 'mature', form: 'open', seed: 42, overrides: { trunk: { height: 24 } }, triangles: [9000, 4000, 1000], heightM: 24 };
  let r = A.putDef([], { name: 'Tall spruce', latin: 'Picea rubens', preset }, null, 1000, 0.25); const id = r.def.id; assert.ok(id && r.def.created === 1000 && r.def.lab === 'veglab');
  r = A.putDef(r.list, { name: 'Taller spruce' }, id, 2000); assert.equal(r.list.length, 1); assert.equal(r.def.name, 'Taller spruce'); assert.equal(r.def.created, 1000); assert.equal(r.def.updated, 2000); assert.equal(r.def.preset.seed, 42);
  const c = A.duplicateDef(r.list, id, 3000, 0.75); assert.equal(c.list.length, 2); assert.notEqual(c.def.id, id); assert.equal(c.def.name, 'Taller spruce copy'); c.def.preset.overrides.trunk.height = 5; assert.equal(r.def.preset.overrides.trunk.height, 24, 'a copy shares nothing');
  const e = A.catalogue(src(c.list)), mine = e.filter((x) => x.type === 'definition'); assert.equal(mine.length, 2); assert.equal(e.find((x) => x.category === 'trees').type, 'definition'); assert.equal(mine[0].lab, 'veglab'); assert.deepStrictEqual(mine[0].height, [24, 24]); assert.equal(mine[0].triangles, 9000);
  assert.equal(A.removeDef(c.list, id).length, 1); assert.equal(A.duplicateDef(c.list, 'nope', 1).def, null);
});
test('definitions travel as a file: packed, read back, merged by id; text that is not a list of definitions gives none', () => {
  const a = A.putDef([], { name: 'A', preset: { kind: 'fern', species: 'ostrich', seed: 1 } }, null, 1, 0.1), b = A.putDef(a.list, { name: 'B', preset: { kind: 'tree', species: 'bfir', seed: 2 } }, null, 2, 0.2);
  const text = A.packDefs(b.list); assert.equal(JSON.parse(text).kind, A.DEF_KIND); assert.deepStrictEqual(A.readDefs(text), b.list); assert.deepStrictEqual(A.readDefs(JSON.stringify(b.list)), b.list);
  const edited = A.putDef(b.list, { name: 'A2' }, a.def.id, 9).list, m = A.mergeDefs(edited, A.packDefs([a.def])); assert.equal(m.added, 1); assert.equal(m.list.length, 2); assert.equal(m.list.find((d) => d.id === a.def.id).name, 'A');
  assert.deepStrictEqual(A.readDefs('not json'), []); assert.deepStrictEqual(A.readDefs('{"x":1}'), []); assert.deepStrictEqual(A.readDefs('[{"id":"x","name":"no preset"}]'), []);
});
test('sizes are written for people', () => { assert.equal(A.estimateBytes(0), 0); assert.equal(A.estimateBytes(1000), 120000); assert.equal(A.fmtBytes(120000), '117 KB'); assert.equal(A.fmtBytes(5 * 1048576), '5.0 MB'); assert.equal(A.fmtHeight([0.4, 1]), '0.4–1 m'); assert.equal(A.fmtHeight([139, 139]), '139 m'); assert.equal(A.fmtHeight(null), ''); });
