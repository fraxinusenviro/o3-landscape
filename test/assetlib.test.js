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

/* ---------------------------------------------------------------------------------------------- phase 7, second part */
const fs = require('node:fs'), path = require('node:path'), VEng = require('../veg/engine.js'), ROOT = path.join(__dirname, '..');
test('ground materials: the registry is the pictures in textures/, the engine’s own ground layers and the README’s origins', () => {
  const M = A.materials(), files = fs.readdirSync(path.join(ROOT, 'textures')).filter((f) => /^(ground|road)_\w+\.jpg$/.test(f) && !f.endsWith('_n.jpg')).map((f) => f.replace('.jpg', '')).sort();
  assert.deepStrictEqual(M.map((m) => m.file).sort(), files, 'one entry for each ground and road picture, and no other');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), decl = app.slice(app.indexOf('const GROUND_LAYERS=['), app.indexOf('function groundLayerSrc')), layers = [...decl.matchAll(/\{key:'(\w+)',file:'(\w+)',label:'([^']+)',use:'([^']+)'\}/g)].map((m) => ({ key: m[1], file: m[2], label: m[3], use: m[4] }));
  assert.ok(layers.length >= 16); for (const l of layers) { const m = M.find((x) => x.file === l.file); assert.ok(m, 'no material for the ground layer ' + l.file); assert.equal(m.name, l.label); assert.equal(m.about, 'Used for: ' + l.use + '.'); assert.equal(m.group, 'Ground surface'); }
  const live = A.materials([{ key: 'moss', file: 'ground_moss', label: 'Deep moss', use: 'a test' }]).find((m) => m.file === 'ground_moss'); assert.equal(live.name, 'Deep moss'); assert.equal(live.key, 'moss'); assert.equal(live.about, 'Used for: a test.');
  const readme = fs.readFileSync(path.join(ROOT, 'textures', 'README.md'), 'utf8'); assert.match(readme, /CC0/);
  for (const [file, , , asset] of A.MATERIAL_FILES) { const line = readme.split('\n').find((l) => l.startsWith('| `' + file + '.jpg`')); assert.ok(line, file + ' is not in textures/README.md'); if (asset) assert.ok(line.includes('`' + asset + '`'), file + ' ← ' + asset); else assert.ok(/not a photograph/.test(line), file); }
  const e = A.catalogue(src()), none = e.filter((x) => x.category === 'materials'); assert.equal(none.length, 0, 'absent until the page supplies them');
  const c = A.catalogue({ ...src(), materials: M }).filter((x) => x.category === 'materials'); assert.equal(c.length, M.length);
  for (const x of c) { assert.equal(x.type, 'material'); assert.ok(A.TYPES[x.type]); assert.ok(fs.existsSync(path.join(ROOT, x.file)), x.file); assert.deepStrictEqual(x.resolution, [512, 512]); assert.ok(x.source); }
  const moss = c.find((x) => x.id === 'mat:ground_moss'); assert.equal(moss.licence, 'CC0'); assert.equal(moss.url, 'https://polyhaven.com/a/forest_leaves_02'); const lichen = c.find((x) => x.id === 'mat:ground_lichen'); assert.equal(lichen.licence, ''); assert.ok(lichen.tags.includes('generated'));
  assert.ok(A.search(c, { q: 'road' }).length >= 6); assert.ok(A.CATEGORIES.some((k) => k.id === 'materials'));
});
test('imported models: a record beside the bytes, shelved by its name, renamed, moved, and listed as an Imported model', () => {
  assert.equal(A.guessCategory('Old_Pine-Tree_03.glb'), 'trees'); assert.equal(A.guessCategory('mossy boulder'), 'geology'); assert.equal(A.guessCategory('sphagnum moss'), 'bryophytes'); assert.equal(A.guessCategory('granite_boulder_2k'), 'geology'); assert.equal(A.guessCategory('pickup-truck'), 'vehicles');
  assert.equal(A.guessCategory('red deer'), 'characters'); assert.equal(A.guessCategory('cabin'), 'infrastructure'); assert.equal(A.guessCategory('scarf'), 'infrastructure', 'a word inside a word is not a match'); assert.equal(A.guessCategory(''), 'infrastructure');
  const r = A.modelRecord('Fire Tower.glb', 123456, { triangles: 4200.4, height: 18.2504 }, 5000, 0.5); assert.equal(r.name, 'Fire Tower'); assert.equal(r.fileName, 'Fire Tower.glb'); assert.equal(r.category, 'infrastructure'); assert.equal(r.triangles, 4200); assert.equal(r.height, 18.25); assert.equal(r.size, 123456); assert.ok(r.id && r.added === 5000);
  assert.notEqual(A.modelRecord('a.glb', 1, null, 5000, 0.25).id, r.id); assert.equal(A.modelRecord('a.glb', 1).triangles, 0);
  const n = A.editModel(r, { name: '  Lookout  ', category: 'nowhere' }, 6000); assert.equal(n.name, 'Lookout'); assert.equal(n.category, 'infrastructure'); assert.equal(n.updated, 6000); assert.equal(r.name, 'Fire Tower'); assert.equal(A.editModel(n, { category: 'trees' }, 7000).category, 'trees'); assert.equal(A.editModel(n, { name: '   ' }).name, 'Lookout');
  assert.equal(A.exportName({ name: 'Fire tower (v2)' }), 'Fire_tower_v2_.glb');
  const e = A.catalogue({ ...src(), imported: [n, { ...A.modelRecord('spruce tree.glb', 9, {}, 1, 0.1), category: 'bogus' }, null] }), imp = e.filter((x) => x.imported); assert.equal(imp.length, 2);
  const x = e.find((q) => q.id === 'imp:' + n.id); assert.equal(A.TYPES[x.type], 'Imported model'); assert.equal(x.category, 'infrastructure'); assert.equal(x.sub, 'Your import'); assert.deepStrictEqual(x.height, [18.25, 18.25]); assert.equal(x.triangles, 4200); assert.equal(x.updated, 6000); assert.ok(x.tags.includes('imported'));
  assert.equal(imp.find((q) => q !== x).category, 'trees', 'a shelf that does not exist falls back to the name'); assert.equal(e.find((q) => q.category === 'infrastructure'), x, 'the user’s own are first on their shelf');
  assert.equal(new Set(e.map((q) => q.id)).size, e.length); assert.ok(A.search(e, { q: 'imported lookout' }).includes(x));
});
test('tags of the user’s own: cleaned, added, removed, counted, and found by the search and by the tag filter', () => {
  assert.equal(A.cleanTag('  Wet   Site '), 'wet site'); let t = A.addTag({}, 'tree:bfir', 'Wet Site, plot 4 ,,wet site'); assert.deepStrictEqual(t, { 'tree:bfir': ['wet site', 'plot 4'] });
  assert.equal(A.addTag(t, 'tree:bfir', 'PLOT 4'), t, 'nothing new: the same map'); assert.equal(A.addTag(t, '', 'x'), t); t = A.addTag(t, 'sky:clear', 'plot 4');
  assert.deepStrictEqual(A.tagCounts(t), [['plot 4', 2], ['wet site', 1]]); assert.deepStrictEqual(A.tagCounts(t, new Set(['sky:clear'])), [['plot 4', 1]]);
  assert.deepStrictEqual(A.readTags(JSON.stringify(t)), t); assert.deepStrictEqual(A.readTags('nope'), {}); assert.deepStrictEqual(A.readTags('[1]'), {}); assert.deepStrictEqual(A.readTags('{"a":["X","x",""],"b":"no","c":[]}'), { a: ['x'] });
  let many = {}; for (let i = 0; i < 40; i++) many = A.addTag(many, 'a', 't' + i); assert.equal(many.a.length, 24);
  const e = A.catalogue(src()); assert.deepStrictEqual(A.search(e, { userTags: t, tag: 'plot 4' }).map((x) => x.id).sort(), ['sky:clear', 'tree:bfir']); assert.deepStrictEqual(A.search(e, { userTags: t, q: 'wet site' }).map((x) => x.id), ['tree:bfir']);
  assert.ok(A.search(e, { userTags: t, tag: 'fern' }).length >= 6, 'the catalogue’s own tags answer the filter too'); assert.equal(A.search(e, { userTags: t, tag: 'plot 4', category: 'trees' }).length, 1);
  const u = A.removeTag(t, 'tree:bfir', 'Wet site'); assert.deepStrictEqual(u['tree:bfir'], ['plot 4']); assert.equal(A.removeTag(u, 'sky:clear', 'plot 4')['sky:clear'], undefined); assert.deepStrictEqual(t['tree:bfir'], ['wet site', 'plot 4'], 'the map given is not changed');
});
test('collections: named, renamed, filled, emptied, filtered by, and an asset that is gone leaves them', () => {
  let r = A.putCollection([], '  Bog plot  ', null, 1000, 0.3); const id = r.collection.id; assert.equal(r.collection.name, 'Bog plot'); assert.deepStrictEqual(r.collection.items, []); assert.equal(A.putCollection(r.list, '   ').collection, null); assert.equal(A.putCollection(r.list, null).list, r.list);
  let list = A.toggleInCollection(r.list, id, 'tree:bspruce'); list = A.toggleInCollection(list, id, 'lib:wet_sphagnum'); assert.deepStrictEqual(list[0].items, ['tree:bspruce', 'lib:wet_sphagnum']); assert.deepStrictEqual(r.list[0].items, []);
  const two = A.putCollection(list, 'Ridge', null, 2000, 0.6); list = A.toggleInCollection(two.list, two.collection.id, 'tree:bspruce'); assert.notEqual(two.collection.id, id); assert.deepStrictEqual(A.collectionsOf(list, 'tree:bspruce'), [id, two.collection.id]); assert.deepStrictEqual(A.collectionsOf(list, 'x'), []);
  const ren = A.putCollection(list, 'Raised bog', id); assert.equal(ren.list.length, 2); assert.equal(ren.list[0].name, 'Raised bog'); assert.deepStrictEqual(ren.list[0].items, list[0].items);
  const e = A.catalogue(src()); assert.deepStrictEqual(A.search(e, { items: new Set(list[0].items) }).map((x) => x.id).sort(), ['lib:wet_sphagnum', 'tree:bspruce']); assert.equal(A.search(e, { items: new Set() }).length, 0);
  assert.deepStrictEqual(A.readCollections(JSON.stringify(list)), list); assert.deepStrictEqual(A.readCollections('x'), []); assert.deepStrictEqual(A.readCollections('[{"id":1,"name":"N","items":["a","a",3]},{"name":"no id"},{"id":"z","name":" "}]'), [{ id: '1', name: 'N', items: ['a'], created: 0 }]);
  const f = A.forgetAsset({ 'tree:bspruce': ['x'], 'sky:clear': ['y'] }, list, 'tree:bspruce'); assert.deepStrictEqual(f.tags, { 'sky:clear': ['y'] }); assert.deepStrictEqual(f.collections.map((c) => c.items), [['lib:wet_sphagnum'], []]);
  assert.deepStrictEqual(A.toggleInCollection(list, id, 'tree:bspruce')[0].items, ['lib:wet_sphagnum']); assert.equal(A.removeCollection(list, id).length, 1);
});
test('a saved definition joins the distribution: a share of its species is grown from it, the same plants every time', () => {
  const mk = (name, species, distribute, overrides, form) => A.putDef([], { name, distribute, preset: { kind: 'tree', species, stage: 'mature', form, seed: 3, overrides } }, null, 1, Math.random()).def;
  const defs = [mk('Tall spruce', 'rspruce', 0.5, { heightM: 30 }, 'open'), mk('By hand only', 'rspruce', 0, { heightM: 9 }), mk('Fir A', 'bfir', 0.8, { a: 1 }), mk('Fir B', 'bfir', 0.8, { b: 2 })];
  const V = A.variantsFor(defs); assert.deepStrictEqual(Object.keys(V).sort(), ['bfir', 'rspruce']); assert.equal(V.rspruce.length, 1); assert.equal(V.rspruce[0].share, 0.5); assert.equal(V.rspruce[0].form, 'open'); assert.deepStrictEqual(V.rspruce[0].params, { heightM: 30 });
  V.rspruce[0].params.heightM = 1; assert.equal(defs[0].preset.overrides.heightM, 30, 'the variant shares nothing with the definition'); V.rspruce[0].params.heightM = 30;
  assert.ok(Math.abs(V.bfir[0].share + V.bfir[1].share - 1) < 1e-9, 'shares past the whole are cut down together'); assert.deepStrictEqual(A.variantsFor([]), {}); assert.deepStrictEqual(A.variantsFor(null), {});
  const P = VEng.pickVariant; assert.equal(P(V.rspruce, 0.2), V.rspruce[0]); assert.equal(P(V.rspruce, 0.5), null); assert.equal(P(V.bfir, 0.49), V.bfir[0]); assert.equal(P(V.bfir, 0.51), V.bfir[1]); assert.equal(P([], 0.1), null); assert.equal(P(null, 0.1), null);
  const eng = (definitions) => new VEng.VegetationEngine({ sampler: { bounds: { minX: 0, maxX: 1, minZ: 0, maxZ: 1 } }, config: { definitions } });
  const plants = []; for (let i = 0; i < 600; i++) plants.push({ id: 'canopy:' + i + ':' + (i * 7 % 13), species: i % 3 ? 'rspruce' : 'wpine', kind: 'tree', stage: 'mature', variant: i % 3, x: i, z: 0, height: 20, yaw: 0, c1: 0.5, c2: 0.5 });
  const E = eng(V), out = E.applyEdits(plants), spruce = out.filter((p) => p.species === 'rspruce'), mine = spruce.filter((p) => p.definition === defs[0].id);
  assert.equal(out.length, plants.length); assert.ok(mine.length > spruce.length * 0.4 && mine.length < spruce.length * 0.6, mine.length + ' of ' + spruce.length); assert.ok(out.filter((p) => p.species === 'wpine').every((p) => !p.params), 'another species is not touched');
  for (const p of mine) { assert.deepStrictEqual(p.params, { heightM: 30 }); assert.equal(p.form, 'open'); assert.equal(p.height, 20, 'its place and size are the community’s'); } assert.ok(plants.every((p) => !p.params), 'the placements themselves are not changed');
  assert.deepStrictEqual(eng(V).applyEdits(plants).map((p) => p.definition || ''), out.map((p) => p.definition || ''), 'the same plants every time'); assert.ok(eng(null).applyEdits(plants).every((p) => !p.definition)); assert.ok(eng({}).applyEdits(plants).every((p) => !p.definition));
  const a = mine[0], b = spruce.find((p) => !p.definition); assert.notEqual(VEng.protoKey(E.describe(a)), VEng.protoKey(E.describe({ ...b, variant: a.variant })), 'it is a prototype of its own');
  const own = E.applyEdits([{ ...plants[1], seed: 99 }, { ...plants[2], params: { x: 1 } }]); assert.ok(own.every((p) => !p.definition), 'a plant with a seed or parameters of its own keeps them');
  const grown = VEng.buildPlant(E.describe(a)), plain = VEng.buildPlant(E.describe({ ...b, variant: a.variant })); assert.ok(grown.stats.heightM > plain.stats.heightM, 'and it grows as the definition says: ' + grown.stats.heightM + ' m against ' + plain.stats.heightM + ' m');
});
