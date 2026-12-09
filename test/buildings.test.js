/* node --test test/*.test.js — building forms from footprints (osm.js buildMesh). */
const test = require('node:test'), assert = require('node:assert'), O = require('../osm.js');
const sq = (cx, cz, w, d, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]); };
const ground = (x) => 0.1 * x;
test('the oriented rectangle of a turned box', () => {
  const r = O.orientedRect(sq(5, 7, 12, 6, 0.4).slice(0, 4));
  assert(Math.abs(r.L - 12) < 1e-6 && Math.abs(r.W - 6) < 1e-6 && Math.abs(r.c[0] - 5) < 1e-6 && Math.abs(r.c[1] - 7) < 1e-6);
});
test('the inset of an L folds when it is deeper than a wing', () => {
  const L = [[0, 0], [12, 0], [12, 5], [5, 5], [5, 12], [0, 12]];
  assert(O.inset(L, 1.5)); assert.strictEqual(O.inset(L, 3), null);
});
test('houses get pitched roofs, large footprints flat ones, all finite with walls facing out', () => {
  const bs = []; for (let i = 0; i < 30; i++) bs.push({ id: i, rings: [sq(i * 30, 0, 8 + i % 5, 11 + i % 4, i * 0.3)] });
  bs.push({ id: 'L', rings: [[[0, 100], [12, 100], [12, 105], [5, 105], [5, 112], [0, 112], [0, 100]]] }, { id: 'big', rings: [sq(0, 200, 40, 30)], height: 14 }, { id: 'flat', rings: [sq(0, 300, 9, 9)] });
  const m = O.buildMesh(bs, ground, {});
  assert.strictEqual(m.count, bs.length); assert.strictEqual(m.stride, 13);
  for (const v of m.verts) assert(Number.isFinite(v));
  const pitched = (m.forms.gable || 0) + (m.forms.hip || 0) + (m.forms.gambrel || 0) + (m.forms.shed || 0);
  assert(pitched >= 25, JSON.stringify(m.forms)); assert.strictEqual(m.forms.complex, 1); assert(m.forms.block >= 1);
  for (let i = 0; i < m.verts.length; i += 13) if (m.verts[i + 9] === 0) { const x = m.verts[i], z = m.verts[i + 2]; if (Math.abs(z - 200) < 20 && Math.abs(x) < 25) assert(x * m.verts[i + 3] + (z - 200) * m.verts[i + 5] > -1e-6); }
  const simple = O.buildMesh(bs, ground, { simple: true }); assert.deepStrictEqual(Object.keys(simple.forms), ['block']);
});
