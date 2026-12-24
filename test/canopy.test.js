/* node --test test/  — the treetops found in a canopy height model (canopy.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../canopy.js');
/** Crowns on a grid of 1 m cells: [x, z, height, radius], each a cone. */
const stand = (n, crowns, f = (q) => 1 - q) => { const v = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const [x, z, h, r] of crowns) { const q = Math.hypot(i - x, j - z) / r; if (q < 1) v[j * n + i] = Math.max(v[j * n + i], h * (0.55 + 0.45 * f(q))); } return v; };

test('every crown standing clear has one top, at its place and its height, the tallest first', () => {
  const crowns = [[10, 10, 12, 3], [22.4, 11, 21, 4], [15, 27.6, 9, 2.5], [34, 30, 26, 5]], t = C.tops(stand(44, crowns), 44, 44, 1, 1);
  assert.equal(t.length, 4); assert.ok(t.every((q, i) => !i || q.h <= t[i - 1].h));
  for (const [x, z, h] of crowns) { const q = t.find((a) => Math.hypot(a.i - x, a.j - z) < 0.75); assert.ok(q, 'a top at ' + x + ', ' + z); assert.ok(Math.abs(q.h - h) < 1.6, h + ' m read as ' + q.h.toFixed(1)); }
});
test('a rough or a level crown is one tree, low growth is none, and a coarse grid gives none', () => {
  const dome = stand(30, [[15, 15, 18, 5]], (q) => 1 - q * q); for (let k = 0; k < dome.length; k++) if (dome[k]) dome[k] += 0.25 * Math.sin(k * 12.9898); assert.equal(C.tops(dome, 30, 30, 1, 1).length, 1);
  const flat = new Float32Array(900); for (let j = 13; j < 16; j++) for (let i = 13; i < 16; i++) flat[j * 30 + i] = 14; assert.equal(C.tops(flat, 30, 30, 1, 1).length, 1);
  assert.equal(C.tops(stand(30, [[15, 15, 6, 4]]), 30, 30, 1, 1).length, 0); assert.equal(C.tops(dome, 30, 30, 2, 2).length, 0);
});
test('no two tops are nearer than the circle they were looked for in', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, v = new Float32Array(120 * 120); for (let k = 0; k < v.length; k++) v[k] = 8 + 14 * r();
  const t = C.tops(v, 120, 120, 1, 1); assert.ok(t.length > 100); for (let a = 0; a < t.length; a++) for (let b = 0; b < a; b++) assert.ok(Math.hypot(Math.round(t[a].i) - Math.round(t[b].i), Math.round(t[a].j) - Math.round(t[b].j)) > 1.5);
});
test('the forest stands on them first, and fills between', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), a = app.indexOf('HRDEMCanopy.tops('), b = app.indexOf('for(const o of latticeOrder()){const [x,z]=latticeXZ(o),h=canH(x,z)'); assert.ok(a > 0 && b > a);
});
