'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), I = require('../island.js');
const W = globalThis.OzoneCityWorks || require('../cityworks.js'), api = W.plan ? W : globalThis.OzoneCityWorks, root = path.join(__dirname, '..');
const city = (c) => I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: c }) });
const g = city({ preset: 'village' }), P = api.plan(g);
test('furniture of many kinds, poles and lines, and the utilities outside the town', () => {
  assert.ok(new Set(P.props.map((q) => q.kind ?? q.k ?? q[0])).size >= 10, 'kinds of furniture'); assert.ok(P.props.length > 300 && P.poles.length > 3);
  assert.deepEqual(P.sites.map((s) => s.kind).sort(), ['lagoons', 'plant', 'substation']); assert.ok(P.towers.length && P.towers.every((t) => t.row.length > 1));
});
test('the works stand clear of the buildings', () => { for (const s of P.sites) for (const b of g.buildings) assert.ok(Math.hypot(b.x - s.x, b.z - s.z) > Math.min(s.w, s.d || s.w) / 2, s.kind + ' on a building'); });
test('the meshes are sound', () => {
  const at = { y: () => 0, foot: () => 0, plots: true }; let n = 0;
  for (const id of [...P.byChunk.keys()].slice(0, 12)) { const m = api.chunk(g, ...id.split('/').map(Number), at); if (!m) continue; n++; assert.equal(m.verts.length % api.STRIDE, 0); assert.ok(m.verts.every(Number.isFinite)); const v = m.verts.length / api.STRIDE; assert.ok(m.indices.every((i) => i < v)); assert.ok(m.indices.length / 3 < 14000); }
  assert.ok(n > 6); P.sites.forEach((s, k) => assert.ok(api.site(g, k, at).verts.every(Number.isFinite), s.kind));
});
test('the settings: less furniture, or no works; the streets are the same', () => {
  const few = city({ preset: 'village', furniture: 10, works: 0 }), Q = api.plan(few); const own = (L) => L.filter((q) => !api.WORN.has(q.kind) && !q.kind.startsWith('garden') && !require('../citybeasts.js').KINDS[q.kind]).length; assert.ok(own(Q.props) < own(P.props) / 2); assert.equal(Q.sites.length, 0); assert.equal(few.buildings.length, g.buildings.length); assert.equal(few.roads.length, g.roads.length);
});
test('Studio draws the same streets and works, and both are cached', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), L = fs.readFileSync(path.join(root, 'layers.js'), 'utf8');
  for (const f of ['buildings.js', 'cityworks.js', 'citypeople.js', 'carpack.js', 'studiocity.js', 'citywear.js', 'cityfx.js', 'cityportrait.js']) { assert.ok(sw.includes(`'./${f}'`), f); assert.ok(html.includes(`<script src="${f}" defer>`), f); }
  assert.match(L, /OzoneStudioCity\.meshes/); assert.ok(!fs.readdirSync(path.join(root, 'vehicles')).some((f) => /bmw/i.test(f)), 'the BMW is the visitor’s own file, never shipped');
});
