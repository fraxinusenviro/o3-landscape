const test = require('node:test'), assert = require('node:assert/strict');
const G = require('../veg/garden'), C = require('../veg/core'), T = require('../veg/trees');
const E = require('../veg/engine'), GLB = require('../veg/glb'), A = require('../assetlib'), L = require('../veglab');
const city = require('../gardens'), W = require('../cityworks');

test('Garden plants are selectable separately from woodland species', () => {
  const list = L.labEntries(A.catalogue({ gardens: G.presets }), T.speciesMeta);
  const crops = L.filterEntries(list, { type: 'garden', cat: 'crop' });
  assert.deepEqual(crops.map(e => T.presetOf(e.species).garden).sort(), [...city.CROPS].sort());
  assert.equal(L.filterEntries(list, { type: 'garden', cat: 'ornamental' }).length, 17);
  assert.equal(L.filterEntries(list, { type: 'tree' }).length, 0);
  for (const e of list) assert.ok(!T.allTrees()[e.species]);
});

test('City beds stay within budget even when planted entirely with one crop', () => {
  for (const c of city.CROPS) {
    const m = W.maker().at(0,0,0);
    W.shape(m, 'gardenBed', .4, { l: 4.4, d: 1.15, crops: [c,c,c] });
    assert.ok(m.I.length / 3 < 7000, c);
  }
});

test('Each specimen survives generation, placement and coloured GLB export', () => {
  for (const species in G.presets) {
    const d = { species, stage: 'mature', seed: 7, detail: 'hero' };
    const p = E.buildPlant(d), arrays = [p.hero, ...p.lods];
    assert.deepEqual(p.lods[0], T.generateTree(species, d).lods[0]);
    assert.equal(new Set(arrays.map(a => a.buffer)).size, 4);
    arrays.forEach((a,i) => {
      assert.ok(a.length && (!i || a.length <= arrays[i-1].length), species);
      assert.deepEqual(C.validateMesh(a), [], species);
    });
    assert.equal(C.measure(p.lods[0]).max[1], 1);
    const { json } = GLB.readGLB(GLB.exportPlant(p, T.treeMaterial(species)));
    const prim = json.meshes[0].primitives[0];
    assert.equal(json.accessors[prim.indices].count, p.triangles[0] * 3);
    assert.ok(prim.attributes.COLOR_0 != null);
    const wider = E.buildPlant({ ...d, params: { spread: 1.5, heightM: p.stats.heightM } });
    assert.ok(Math.abs(wider.stats.spreadM / p.stats.spreadM - 1.5) < 1e-5, species);
    assert.ok(T.resolveTreeParams(species, { seed: 7, stage: 'juvenile' }).heightM < p.stats.heightM);
  }
});

test('The placement worker loads the same garden recipes as the lab', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const context = vm.createContext({});
  const run = file => vm.runInContext(fs.readFileSync(path.join(__dirname, '../veg', file), 'utf8'), context);
  let reply;
  context.self = context;
  context.importScripts = (...files) => files.forEach(run);
  context.postMessage = data => { reply = data; };
  run('worker.js');
  const desc = { species: 'garden_beans', stage: 'mature', seed: 17, detail: 'hero' };
  context.onmessage({ data: { id: 1, desc } });
  assert.equal(reply.error, undefined);
  assert.ok(C.sameArray(reply.plant.hero, E.buildPlant(desc).hero));
});

test('New garden varieties remain finite across seeds and all viewing distances', () => {
  for (const name of ['beet', 'pepper', 'aubergine', 'poppy', 'tulip', 'sunflower']) {
    for (const seed of [0, 1, 42, 1409, 0xffffffff]) {
      const specimen = T.generateTree('garden_' + name, { seed, detail: 'hero' });
      for (const mesh of [specimen.hero, ...specimen.lods]) {
        assert.deepEqual(C.validateMesh(mesh), [], name + ' seed ' + seed);
      }
    }
  }
});
