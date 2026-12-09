// The plant library's index (library/index.json): every model's files are there, and every model says where it came from.
// The vertex-coloured wetland plants carry their colour (COLOR_0), one primitive each, with the triangle count the index gives.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'library');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const glbJSON = (file) => {
  const b = fs.readFileSync(path.join(dir, file));
  assert.strictEqual(b.readUInt32LE(0), 0x46546c67, file + ' is a .glb');
  const len = b.readUInt32LE(12);
  assert.strictEqual(b.readUInt32LE(16), 0x4e4f534a, file + ' starts with its JSON');
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
};

test('every library model has its files, a source and a licence', () => {
  const ids = new Set();
  for (const m of index.models) {
    assert.ok(!ids.has(m.id), 'unique id ' + m.id); ids.add(m.id);
    for (const f of [m.file, m.far].filter(Boolean)) assert.ok(fs.existsSync(path.join(dir, f)), m.id + ': ' + f + ' is in library/');
    assert.ok(m.source && m.licence, m.id + ' says where it came from and under what licence');
    if (m.far) assert.ok(m.near > 0 && m.near < (m.view || 40), m.id + ': its far level starts before it is lost from view');
  }
});

test('the wetland plants are vertex-coloured, one primitive, and placed by their own roles', () => {
  const wet = index.models.filter((m) => m.id.startsWith('wet_'));
  assert.deepStrictEqual(wet.map((m) => m.role).sort(), ['cottongrass', 'crowberry', 'heath', 'sphagnum', 'tussock']);
  for (const m of wet) {
    for (const f of [m.file, m.far]) {
      const J = glbJSON(f);
      assert.strictEqual(J.meshes.length, 1, f); assert.strictEqual(J.meshes[0].primitives.length, 1, f);
      const p = J.meshes[0].primitives[0];
      for (const a of ['POSITION', 'NORMAL', 'COLOR_0']) assert.ok(p.attributes[a] != null, f + ' has ' + a);
      assert.ok(!p.attributes.TEXCOORD_0 && !(J.images || []).length, f + ' needs no texture');
      const tris = J.accessors[p.indices].count / 3;
      if (f === m.file) assert.strictEqual(tris, m.triangles, f + ': the index gives its triangles');
      assert.ok(tris <= 20000, f + ' is light enough to scatter (' + tris + ' triangles)');
    }
    assert.ok(m.height[0] > 0 && m.height[1] > m.height[0], m.id + ' height range');
  }
  // the heath stand-in leaves most heath generated; the bog plants have no generated plant to share with
  for (const m of wet) assert.strictEqual(m.share, m.role === 'heath' ? 0.35 : 1, m.id + ' share');
});
