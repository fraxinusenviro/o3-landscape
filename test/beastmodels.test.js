/* node --test test/beastmodels.test.js — the animals (3.0): thirteen kinds, each a whole body, standing on its feet, that walks. */
const test = require('node:test'), assert = require('node:assert/strict'); const BM = require('../beastmodels.js'), BE = require('../citybeasts.js');
const box = (v) => { const a = [9, 9, 9], b = [-9, -9, -9]; for (let i = 0; i < v.length; i += 13) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[i + k]); b[k] = Math.max(b[k], v[i + k]); } return { a, b }; };
test('every kind that lives in a city has a body, whole, facing ahead, with its feet on the ground', () => {
  assert.equal(BE.IDS.length, 13);
  for (const k of BE.IDS) for (const far of [false, true]) { const F = BM.frames(k, .37, 0, far), m = F.stand, n = m.verts.length / 13; assert.ok(n > 50 && m.indices.length % 3 === 0, k); assert.ok(m.verts.every(Number.isFinite), k); assert.ok(m.indices.every((i) => i < n), k);
    const { a, b } = box(m.verts); assert.ok(Math.abs(a[1]) < .06, k + ' stands at ' + a[1]); assert.ok(b[1] > .08 && b[1] < 2.8, k + ' ' + b[1]); for (let i = 0; i < n; i++) { const [x, y, z] = m.verts.subarray(i * 13 + 3, i * 13 + 6), l = Math.hypot(x, y, z); assert.ok(l > .8 && l < 1.1, k + ' normal ' + l); } }
});
test('the plain body for a crowd is much lighter; the same animal is made once', () => {
  let fine = 0, far = 0; for (const k of BE.IDS) { fine += BM.frames(k, .5).stand.indices.length; far += BM.frames(k, .5, 0, true).stand.indices.length; } assert.ok(far < fine * .4, far + ' of ' + fine); assert.equal(BM.frames('dog', .5), BM.frames('dog', .5));
});
test('they walk: the legs move, the back does not', () => {
  for (const k of BE.IDS) { const F = BM.frames(k, .2, 0, true), s = F.stand.verts, w = F.walk(2).verts; assert.equal(s.length, w.length); assert.equal(F.walk(F.STEPS + 2), F.walk(2)); assert.equal(F.walk(-1), F.walk(F.STEPS - 1)); const h = box(s).b[1]; let low = 0, top = 0; for (let i = 0; i < s.length; i += 13) { const d = Math.hypot(s[i] - w[i], s[i + 1] - w[i + 1], s[i + 2] - w[i + 2]); if (s[i + 1] < h * .2) low = Math.max(low, d); if (s[i + 1] > h * .9) top = Math.max(top, d); } assert.ok(low > .008, k + ' ' + low); assert.ok(top < low, k + ' ' + top + ' ' + low); assert.ok(w.every(Number.isFinite)); }
});
test('the squirrel of Acorn Alley: a body with a trot, and not one of the animals a city keeps', () => {
  const { stand, walk, STEPS } = BM.frames('squirrel', 0); assert.ok(!BM.KIN.includes('squirrel') && BM.KIN.includes('raccoon'));
  const Y = stand.verts.filter((_, i) => i % 13 === 1); assert.ok(Math.abs(Math.min(...Y)) < 0.02 && Math.max(...Y) > 0.4 && Math.max(...Y) < 0.6, 'stands on the ground, tail up');
  for (let i = 0; i < STEPS; i++) assert.strictEqual(walk(i).verts.length, stand.verts.length, 'each moment has the same vertices, so two can be blended');
});
