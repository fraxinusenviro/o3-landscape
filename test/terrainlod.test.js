/* node --test test/*.test.js — the chunked terrain index: it covers the grid exactly, at every level and at mixed levels
 * without a crack or a T-junction, and its error measure is what it says. */
const test = require('node:test'), assert = require('node:assert');
const T = require('../terrainlod.js');

// Sum of triangle areas (in cells), the count wound the wrong way, and how often each undirected edge is used.
function survey(w, idx, sel) {
  let area = 0, wrong = 0; const edges = new Map(), xy = (k) => [k % w, Math.floor(k / w)];
  const edge = (a, b) => { const key = a < b ? a + ':' + b : b + ':' + a; edges.set(key, (edges.get(key) || 0) + 1); };
  for (let r = 0; r < sel.n; r++) for (let o = sel.first[r] / 4, e = o + sel.count[r]; o < e; o += 3) {
    const a = idx[o], b = idx[o + 1], c = idx[o + 2], A = xy(a), B = xy(b), C = xy(c), cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (cr >= 0) wrong++; area += -cr / 2; edge(a, b); edge(b, c); edge(c, a);
  }
  return { area, wrong, edges };
}
// Every edge is shared by two triangles, except those on the grid's rim, which belong to one. A T-junction shows as an
// inner edge used once: the long edge on one side and its two halves on the other are different edges.
function watertight(w, h, edges) {
  let bad = 0;
  for (const [key, n] of edges) {
    const [a, b] = key.split(':').map(Number), ai = a % w, aj = Math.floor(a / w), bi = b % w, bj = Math.floor(b / w);
    const rim = (ai === 0 && bi === 0) || (ai === w - 1 && bi === w - 1) || (aj === 0 && bj === 0) || (aj === h - 1 && bj === h - 1);
    if (n !== (rim ? 1 : 2)) bad++;
  }
  return bad;
}

test('chunks cut an axis with the remainder in the last', () => {
  assert.deepStrictEqual(T.cuts(256, 64), [0, 64, 128, 192, 256]);
  assert.deepStrictEqual(T.cuts(499, 64), [0, 64, 128, 192, 256, 320, 384, 448, 499]); // the last is half a chunk to one and a half
  assert.deepStrictEqual(T.cuts(470, 64), [0, 64, 128, 192, 256, 320, 384, 470]);
  assert.deepStrictEqual(T.cuts(40, 64), [0, 40]);
  assert.deepStrictEqual(T.steps(10, 4), [0, 4, 8, 10]);
});

for (const [w, h] of [[257, 257], [200, 141], [500, 500], [33, 77]]) {
  test(`every uniform level covers a ${w} × ${h} grid exactly`, () => {
    const M = T.build(w, h);
    for (let l = 0; l < M.L; l++) {
      const sel = T.select(M, () => l), s = survey(w, M.indices, sel);
      assert.strictEqual(s.wrong, 0, 'winding at level ' + l);
      assert.ok(Math.abs(s.area - (w - 1) * (h - 1)) < 1e-6, `area at level ${l}: ${s.area}`);
      assert.strictEqual(watertight(w, h, s.edges), 0, 'seams at level ' + l);
    }
  });
}

test('level 0 is the single mesh: two triangles a cell', () => {
  const w = 130, h = 97, M = T.build(w, h), sel = T.select(M, () => 0);
  assert.strictEqual(sel.triangles, (w - 1) * (h - 1) * 2);
});

test('mixed levels are stitched: no crack and no T-junction', () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (const [w, h] of [[500, 500], [321, 257], [200, 141]]) for (let trial = 0; trial < 8; trial++) {
    const M = T.build(w, h), wish = M.chunks.map(() => Math.floor(rnd() * M.L));
    const sel = T.select(M, (ch, c) => wish[c]), s = survey(w, M.indices, sel);
    for (let c = 0; c < M.chunks.length; c++) { // neighbours within one level
      const ci = c % M.nx; if (ci < M.nx - 1) assert.ok(Math.abs(sel.lod[c] - sel.lod[c + 1]) <= 1); if (c + M.nx < M.chunks.length) assert.ok(Math.abs(sel.lod[c] - sel.lod[c + M.nx]) <= 1);
      assert.ok(sel.lod[c] <= wish[c], 'a chunk is never coarser than asked');
    }
    assert.strictEqual(s.wrong, 0); assert.ok(Math.abs(s.area - (w - 1) * (h - 1)) < 1e-6, 'area ' + s.area);
    assert.strictEqual(watertight(w, h, s.edges), 0, `seams, ${w} × ${h}, trial ${trial}`);
  }
});

test('a camera-distance selection is stitched too, and leaving chunks out does not change a seam', () => {
  const w = 500, h = 500, M = T.build(w, h), level = (ch) => Math.floor(Math.hypot(ch.i0 + ch.mi / 2 - 60, ch.j0 + ch.mj / 2 - 400) / 90);
  const all = T.select(M, level), s = survey(w, M.indices, all);
  assert.strictEqual(watertight(w, h, s.edges), 0); assert.ok(all.triangles < (w - 1) * (h - 1) * 2 * 0.5, 'fewer triangles than the full mesh');
  const some = T.select(M, level, (ch) => ch.ci % 2 === 0);
  assert.deepStrictEqual(Array.from(some.lod), Array.from(all.lod)); assert.ok(some.chunks < all.chunks);
});

test('error: none on a plane, the depth of a missed dip, never falling with the level', () => {
  const w = 129, h = 129, M = T.build(w, h, { chunk: 64 });
  const plane = (k) => 100 + (k % w) * 0.3 - Math.floor(k / w) * 0.1;
  T.measure(M, 0, plane); assert.ok(Array.from(M.chunks[0].err).every((e) => e < 1e-4), 'a plane is exact at every level');
  assert.ok(Math.abs(M.chunks[0].ymin - (100 - 64 * 0.1)) < 1e-4 && Math.abs(M.chunks[0].ymax - (100 + 64 * 0.3)) < 1e-4);
  const dip = (k) => (k % w === 5 && Math.floor(k / w) === 7 ? 98 : 100); // one vertex 2 m down, on no coarser lattice
  T.measure(M, 0, dip); const e = M.chunks[0].err;
  assert.strictEqual(e[0], 0); assert.ok(Math.abs(e[1] - 2) < 1e-6, 'level 1 misses the dip by its depth');
  for (let l = 1; l < e.length; l++) assert.ok(e[l] >= e[l - 1]);
});

test('view planes keep what is in front and drop what is behind', () => {
  // a projection looking down −z from the origin (90°, square), as WebGL column-major
  const f = 1, n = 0.1, far = 100, m = new Float32Array(16); m[0] = f; m[5] = f; m[10] = (far + n) / (n - far); m[11] = -1; m[14] = 2 * far * n / (n - far);
  const P = T.planes(m);
  assert.ok(T.boxInside(P, -1, -1, -10, 1, 1, -5)); assert.ok(!T.boxInside(P, -1, -1, 5, 1, 1, 10), 'behind');
  assert.ok(!T.boxInside(P, 50, -1, -10, 60, 1, -5), 'off to the side'); assert.ok(!T.boxInside(P, -1, -1, -300, 1, 1, -200), 'past the far plane');
  assert.deepStrictEqual(T.touching(T.build(257, 257), 0, 0, 10, 10), [0]);
});
