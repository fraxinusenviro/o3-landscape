const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
const app = read('app.js').toString();
const sw = read('sw.js').toString();
const models = JSON.parse(read('library/index.json')).models;
const pick = vm.runInNewContext('(' + app.slice(app.indexOf('function wetlandClump('), app.indexOf('function buildForest(')).trim() + ')');
const sites = [
  ['calamagrostis_canadensis', 'sedge', .61, 8, .1],
  ['juncus_effusus', 'rush', .81, 2, .2],
  ['carex_lasiocarpa', 'sedge', .85, 12, .2],
  ['scirpus_microcarpus', 'sedge', .89, 1, .1],
  ['scirpus_cyperinus', 'sedge', .89, 1, .35]
];
test('wetland clumps retain dry, shaded, submerged and unrelated sites', () => {
  for (const args of [['sedge', .2, 12, 0, .3], ['rush', .8, 2, .9, .3], ['sedge', 1, -1, .1, .3], ['grass', .8, 3, .1, .4]])
    assert.equal(pick(...args), null);
});
test('wetland models resolve at both levels through the application GLB reader', async () => {
  const parse = vm.runInNewContext(app.match(/function mul4[^\n]+/)[0] + '\n' +
    app.slice(app.indexOf('async function parseGLB('), app.indexOf('function drawImported(')) + '\nparseGLB', {TextDecoder});
  for (const [id, role, wet, edge, patch] of sites) {
    assert.equal(pick(role, wet, edge, .25, patch), 'lib_' + id);
    const matches = models.filter(m => m.id === id);
    assert.equal(matches.length, 1);
    const m = matches[0];
    assert.equal(m.share, 0);
    assert.ok(m.height[0] > 0 && m.height[1] > m.height[0] && m.near < m.view);
    for (const file of [m.file, m.far]) {
      assert.ok(sw.includes("'./library/" + file + "'"));
      const b = read('library/' + file);
      const {parts} = await parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), file, {split:true, noTextures:true});
      assert.equal(parts.length, 1);
      const {v, col, idx, colN} = parts[0];
      assert.ok(v.every(Number.isFinite) && colN === 4 && col.every(x => x >= 0 && x <= 1));
      assert.ok(idx.length && idx.every(i => i < v.length / 8));
      if (file === m.file) assert.equal(idx.length / 3, m.triangles);
      else assert.ok(idx.length / 3 < m.triangles / 4);
    }
  }
});
