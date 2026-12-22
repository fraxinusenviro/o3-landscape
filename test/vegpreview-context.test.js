// The Vegetation Lab's viewport and its graphics context: the sizes of its drawing buffer, the half-size atlas the thumbnail
// maker uses, and the wiring that keeps the viewport from staying black when the browser takes its WebGL context away.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

global.self = global; global.VegCore = require('../veg/core.js'); require('../veg/preview.js'); const VP = global.VegPreview;

test('bufferSize: the device ratio, at most 2, and under maxPixels when one is given', () => {
  assert.deepStrictEqual(VP.bufferSize(400, 300, 1, 0), [400, 300]);
  assert.deepStrictEqual(VP.bufferSize(400, 300, 3, 0), [800, 600]); // ratio held at 2
  assert.deepStrictEqual(VP.bufferSize(0, 0, 2, 1e6), [1, 1]); // a hidden canvas: never 0
  const [w, h] = VP.bufferSize(1000, 900, 2, 2.2e6); assert.ok(w * h <= 2.2e6 * 1.01 && w * h > 2.1e6, w + '×' + h); assert.ok(Math.abs(w / h - 1000 / 900) < 0.01);
  assert.deepStrictEqual(VP.bufferSize(500, 400, 2, 2.2e6), [1000, 800]); // under the cap: untouched
});

test('halveAtlas: a 2 × 2 box, alpha averaged, the averages carried', () => {
  const W = 4, H = 2, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; px[i] = x < 2 ? 100 : 0; px[i + 1] = y * 200; px[i + 2] = 255; px[i + 3] = x === 3 && y === 1 ? 0 : 255; }
  const a = { width: W, height: H, pixels: px, avg: { oak: [1, 2, 3] } }, h = VP.halveAtlas(a);
  assert.strictEqual(h.width, 2); assert.strictEqual(h.height, 1); assert.strictEqual(h.pixels.length, 8); assert.strictEqual(h.avg, a.avg);
  assert.deepStrictEqual([...h.pixels], [100, 100, 255, 255, 0, 100, 255, 191]);
  assert.strictEqual(VP.halveAtlas({ width: 1, height: 1, pixels: new Uint8Array(4) }).width, 1, 'too small to halve: as it is');
});

test('the viewport survives a lost context: preview, Lab and Library wiring', () => {
  const pre = src('veg/preview.js'), app = src('vegapp.js'), lib = src('assetlib.js');
  // the preview accepts the loss (so the browser may give the context back) and puts everything back on its return
  assert.match(pre, /webglcontextlost[\s\S]{0,80}_onLost/); assert.match(pre, /_onLost = \(e\) => \{ e\.preventDefault\(\)/);
  assert.match(pre, /webglcontextrestored[\s\S]{0,80}_onRestored/); assert.match(pre, /_restore\(\) \{[\s\S]*?setAtlas\(this\._atlasSrc\)[\s\S]*?setPlant\(this\._plant/);
  assert.match(pre, /this\.lost = false; if \(this\._atlasSrc\) this\.setAtlas/, 'no longer lost before the atlas goes back (setAtlas skips a lost context)');
  assert.match(pre, /render\(\) \{[^\n]*\n[^\n]*if \(this\.lost \|\| !this\.prog \|\| gl\.isContextLost\(\)\) return/);
  // the Lab: a new canvas when the context does not come back, and again on returning to the page
  assert.match(app, /function revivePreview\(\)/); assert.match(app, /preview\.onlost = /); assert.match(app, /addEventListener\('visibilitychange', lookAgain\)/);
  assert.match(app, /previewRO\.observe\(cv\)/); assert.match(app, /preview\.lost \|\| !V\.spec\.plant/); // no style pictures from a lost context
  // the Library: one thumbnail context, at half the atlas, never an empty picture kept, every context given back on close
  assert.match(lib, /thumb: true, atlasScale: 0\.5/); assert.match(lib, /isContextLost\(\)\) \{ dropThumbGL\(\); return null; \}/);
  assert.ok(!/detailGL\.dispose\(\)/.test(lib), 'every detail preview gives its context back'); assert.match(lib, /detailGL\.dispose\(true\)/);
  assert.strictEqual((lib.match(/new VegPreview\(/g) || []).length, 2, 'the thumbnail maker and the detail preview: no other plant context');
});
