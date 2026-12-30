// The block model (blockmodel.js): the sides of a scene drawn as a block cut out of the ground.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../blockmodel.js');

test('the perimeter goes once round the square, each side flat, the normals pointing out', () => {
  const P = B.perimeter(200, 100, 4); assert.strictEqual(P.length, 4 * 5);
  for (const p of P) { assert.ok(Math.abs(p.x) <= 100 && Math.abs(p.z) <= 50); assert.ok(p.x * p.nx + p.z * p.nz > 0, 'out'); assert.ok(Math.abs(p.x) === 100 || Math.abs(p.z) === 50, 'on the edge'); }
  assert.deepStrictEqual([P[0].x, P[0].z, P[4].x, P[4].z], [-100, -50, 100, -50]); assert.ok(P[4].end && !P[3].end);
});

test('the sides: from the ground at the edge down to one level base, and never above the ground', () => {
  const heightAt = (x, z) => 20 + 0.05 * x + 3 * Math.sin(z / 30), m = B.walls({ width: 250, depth: 250, n: 16, heightAt });
  assert.strictEqual(m.indices.length, 4 * 16 * 6); assert.strictEqual(m.ground, m.indices.length, 'no water: every face is ground');
  assert.ok(Math.abs(m.base - (m.min - B.thickness(250))) < 1e-9); assert.ok(m.base < m.min);
  for (let v = 0; v < m.verts.length; v += 8) { const [x, y, z, nx, ny, nz, top, kind] = m.verts.subarray(v, v + 8);
    assert.strictEqual(kind, 0); assert.strictEqual(ny, 0); assert.ok(Math.abs(Math.hypot(nx, nz) - 1) < 1e-6); assert.ok(Math.abs(top - heightAt(x, z)) < 1e-3);
    assert.ok(Math.abs(y - top) < 1e-3 || Math.abs(y - m.base) < 1e-3, 'a vertex is on the surface or on the base'); }
  for (const i of m.indices) assert.ok(i < m.verts.length / 8);
  assert.ok(B.thickness(20) === 5 && B.thickness(4000) === 60 && B.thickness(250) > 20);
});

test('water at the edge is cut in section, from the bed up to its level, after the ground', () => {
  const heightAt = (x) => x * 0.1, waterAt = (x, z) => (heightAt(x, z) < 2 ? 2 : null), m = B.walls({ width: 100, depth: 100, n: 10, heightAt, waterAt });
  assert.ok(m.indices.length > m.ground, 'there are water faces'); let seen = 0;
  for (let v = 0; v < m.verts.length; v += 8) { const [x, y, , , , , top, kind] = m.verts.subarray(v, v + 8); if (kind !== 1) continue; seen++;
    assert.ok(y <= top + 1e-4 && y >= heightAt(x) - 1e-4, 'between the bed and the water'); assert.ok(top <= 2 + 1e-4); }
  assert.ok(seen > 0); for (let k = m.ground; k < m.indices.length; k++) assert.strictEqual(m.verts[m.indices[k] * 8 + 7], 1, 'the water faces come last, to be drawn blended');
  assert.strictEqual(B.walls({ width: 100, depth: 100, n: 10, heightAt, waterAt: () => null }).indices.length, 4 * 10 * 6);
});

test('the signature changes with the ground or the water at the edge, and with nothing else', () => {
  const o = { width: 100, depth: 100, heightAt: (x, z) => x * 0.1 + z * 0.02 }, a = B.signature(o, 12);
  assert.strictEqual(B.signature(o, 12), a);
  assert.notStrictEqual(B.signature({ ...o, heightAt: (x, z) => o.heightAt(x, z) + (x > 40 ? 0.5 : 0) }, 12), a);
  assert.notStrictEqual(B.signature({ ...o, waterAt: () => 1 }, 12), a);
});
