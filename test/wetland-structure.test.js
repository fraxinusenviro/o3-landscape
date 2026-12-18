const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
const models = JSON.parse(read('library/index.json')).models;
const cache = read('sw.js').toString();
const src = read('app.js').toString();
const parse = vm.runInNewContext(src.match(/function mul4[^\n]+/)[0] + '\n' +
  src.slice(src.indexOf('async function parseGLB('), src.indexOf('function drawImported(')) + '\nparseGLB', { TextDecoder });

const plants = ['myrica_gale', 'chamaedaphne_calyculata', 'rhododendron_groenlandicum', 'cornus_sericea',
  'osmunda_spectabilis', 'symplocarpus_foetidus', 'schoenoplectus_tabernaemontani', 'nuphar_variegata'];
for (const species of plants) {
  test(species + ' has manual placements with cached near and far models', async () => {
    for (const variant of species === 'cornus_sericea' ? ['a','b','winter'] : ['a','b']) {
      const id = species + '_' + variant;
      const matches = models.filter(m => m.id === id);
      assert.equal(matches.length, 1);
      const m = matches[0];
      assert.equal(m.share, 0);
      assert.ok(m.near > 0 && m.near < m.view && m.height[1] > m.height[0] && m.height[0] > 0);
      for (const file of [m.file, m.far]) {
        assert.ok(cache.includes("'./library/" + file + "'"));
        const b = read('library/' + file);
        const { parts } = await parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), file, {split:true, noTextures:true});
        assert.equal(parts.length, 1);
        const {v, col, colN, idx} = parts[0];
        assert.ok(v.every(Number.isFinite) && colN === 4 && col.every(c => c >= 0 && c <= 1));
        assert.ok(idx.length && idx.every(i => i < v.length / 8));
        if (file === m.file) assert.equal(idx.length / 3, m.triangles);
        else assert.ok(idx.length / 3 < m.triangles);
      }
    }
  });
}
test('pond-lily placements use exaggerated water level only on mapped water', () => {
  const context = {S:{ve:1}, heightAt:()=>7};
  const height = vm.runInNewContext('(' + src.slice(src.indexOf('function wetlandPlacedHeight'), src.indexOf('function placedLists()')) + ')',context);
  for (const item of ['lib_nuphar_variegata_a','lib_nuphar_variegata_b']) {
    delete context.waterDepthAt;
    assert.equal(height({item}),6.97);
    for (const ve of [.5,1,2]) for (const depth of [-1,0,.1,1.6]) {
      context.S.ve=ve;
      context.waterDepthAt=()=>depth;
      assert.equal(height({item}),depth<0?6.97:7+depth*ve);
      assert.equal(height({item:'lib_cornus_sericea_a'}),6.97);
      assert.equal(height({item:'stump',scale:2}),6.92);
    }
  }
});
