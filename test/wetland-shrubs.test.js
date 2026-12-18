const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
const models = JSON.parse(read('library/index.json')).models;
const cache = read('sw.js').toString();
const src = read('app.js').toString();
const parse = require('node:vm').runInNewContext(src.match(/function mul4[^\n]+/)[0] + '\n' +
  src.slice(src.indexOf('async function parseGLB('), src.indexOf('function drawImported(')) + '\nparseGLB', { TextDecoder });
for (const species of ['ilex_verticillata', 'viburnum_cassinoides', 'alnus_incana']) {
  test(species + ' has manually placeable shrub pairs with cached LODs', async () => {
    const variants = species === 'ilex_verticillata' ? ['a', 'b', 'winter'] : ['a', 'b'];
    for (const variant of variants) {
      const id = species + '_' + variant;
      const matches = models.filter(entry => entry.id === id);
      assert.equal(matches.length, 1);
      const m = matches[0];
      assert.equal(m.role, 'heath');
      assert.equal(m.share, 0);
      assert.ok(m.near > 0 && m.near < m.view);
      for (const file of [m.file, m.far]) {
        assert.ok(cache.includes("'./library/" + file + "'"));
        const b = read('library/' + file);
        const { parts } = await parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), file, {split:true, noTextures:true});
        assert.equal(parts.length, 1);
        const {v, col, colN, idx} = parts[0];
        assert.ok(v.every(Number.isFinite) && colN === 4 && col.every(c => c >= 0 && c <= 1));
        assert.ok(idx.length && idx.every(i => i < v.length / 8));
        if (file === m.file) assert.equal(idx.length / 3, m.triangles);
        else assert.ok(idx.length / 3 < m.triangles / 4);
      }
    }
  });
}
