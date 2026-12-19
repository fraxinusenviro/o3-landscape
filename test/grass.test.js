/* node --test test/  — the painted-grass layer: the brush, undo, shapes, fill and what is kept. */
const test = require('node:test'), assert = require('node:assert');
const G = require('../grass.js');
const EXT = { width: 512, depth: 512 };              // 1 m cells on the 512² grid
const at = (g, x, z) => { const [i, j] = G.cellOf(g, EXT, x, z); return { d: g.d[j * g.n + i], t: g.t[j * g.n + i] }; };
const brush = (o) => Object.assign({ radius: 10, shape: 'round', hard: 1, density: 0.8, type: G.KEYS.indexOf('meadow'), erase: false }, o);
const stroke = (g, pts, b) => { const st = G.beginStroke(g); for (const [x, z] of pts) G.stamp(g, EXT, st, x, z, b); return G.endStroke(g, st); };

test('the types are the five Atlantic grasses, then the crops (after them, so stored grass keeps its types), each complete', () => {
  assert.deepEqual(G.KEYS, ['lawn', 'meadow', 'sedge', 'hair', 'dune', 'grain', 'maize', 'rowcrop', 'vine']);
  for (const t of G.TYPES.slice(5)) assert.ok(t.row && t.row[0] > 0 && t.row[1] > 0 && t.row[1] <= 1, t.key + ' is sown in rows');
  for (const t of G.TYPES.slice(0, 5)) assert.ok(!t.row, t.key + ' is not');
  for (const t of G.TYPES) { for (const k of ['h', 'lean', 'curl', 'base', 'tip', 'dryC', 'head', 'tint', 'plan']) assert.ok(Array.isArray(t[k]), t.key + ' ' + k); assert.ok(t.h[0] < t.h[1] && t.w > 0 && t.far > 0 && t.label && t.note); }
  assert.ok(G.TYPES[0].h[1] <= 0.15, 'a lawn is short');
});

test('a hard round brush paints its density and type inside its radius and nothing outside', () => {
  const g = G.makeGrid(), b = brush();
  stroke(g, [[0, 0]], b);
  assert.deepEqual(at(g, 0, 0), { d: 80, t: 1 }); assert.equal(at(g, 9, 0).d, 80); assert.equal(at(g, 0, -9).d, 80);
  assert.equal(at(g, 11.5, 0).d, 0); assert.equal(at(g, 8, 8).d, 0, 'the corner of the square is outside the circle');
  const n = G.count(g); assert.ok(Math.abs(n - Math.PI * 100) < 30, 'about π r² cells: ' + n);
});

test('square and diamond brushes have their own outline', () => {
  const g = G.makeGrid(); stroke(g, [[0, 0]], brush({ shape: 'square' })); assert.equal(at(g, 8.5, 8.5).d, 80);
  const h = G.makeGrid(); stroke(h, [[0, 0]], brush({ shape: 'diamond' })); assert.equal(at(h, 6, 6).d, 0); assert.equal(at(h, 4, 4).d, 80);
});

test('a soft brush eases the density toward its edge, and a stroke does not build up over itself', () => {
  const g = G.makeGrid(), b = brush({ hard: 0.2, density: 1 });
  stroke(g, [[0, 0], [0, 0], [0.4, 0], [0, 0]], b);
  const c = at(g, 0.5, 0.5).d, mid = at(g, 6.5, 0.5).d, edge = at(g, 9.5, 0.5).d;
  assert.ok(c >= 98, 'the core ' + c); assert.ok(mid < c && mid > edge, `${c} > ${mid} > ${edge}`); assert.ok(edge < 15, 'the rim ' + edge);
  // a second stroke at half density lowers the core toward it (paint toward the brush, not add)
  stroke(g, [[0, 0]], brush({ hard: 1, density: 0.5 })); assert.equal(at(g, 0, 0).d, 50);
});

test('the type changes where the brush is mostly on, not under its faint rim', () => {
  const g = G.makeGrid(); stroke(g, [[0, 0]], brush({ density: 1, radius: 12 }));
  stroke(g, [[6, 0]], brush({ density: 1, radius: 10, hard: 0, type: 2 }));
  assert.equal(at(g, 6, 0).t, 2, 'centre of the second stroke is sedge'); assert.equal(at(g, -4, 0).t, 1, 'far side stays meadow');
  assert.equal(at(g, 11.5, 0).t, 1, 'the rim over meadow keeps meadow'); assert.equal(at(g, -4, 0).d, 100);
});

test('erasing lowers the grass to nothing; undo and redo swap whole strokes', () => {
  const g = G.makeGrid(), s1 = stroke(g, [[0, 0], [20, 0]], brush()), before = g.d.slice();
  assert.ok(s1 && s1.box[2] > s1.box[0]);
  const s2 = stroke(g, [[10, 0]], brush({ erase: true, radius: 5 })); assert.equal(at(g, 10, 0).d, 0); assert.equal(at(g, 0, 0).d, 80);
  const redo = G.swap(g, s2); assert.deepEqual(g.d, before, 'undo restores the grid exactly');
  G.swap(g, redo); assert.equal(at(g, 10, 0).d, 0, 'redo erases again');
  assert.equal(stroke(g, [[200, 200]], brush({ erase: true })), null, 'a stroke that changes nothing leaves no undo step');
});

test('shapes, fill and fill-all are single steps', () => {
  const g = G.makeGrid(), r = G.region(g, EXT, (x, z) => x >= -10 && x <= 10 && z >= 0 && z <= 5, [-10, 0, 10, 5], brush({ type: 0, density: 0.6 }));
  assert.equal(r.changed, 20 * 5); assert.equal(at(g, 0, 2).d, 60); assert.equal(at(g, 0, 2).t, 0); assert.equal(at(g, 0, 6).d, 0);
  G.swap(g, r.step); assert.equal(G.count(g), 0);
  // fill: a closed ring of meadow; filling inside it takes the inside only
  for (let a = 0; a < 360; a += 0.5) { const [i, j] = G.cellOf(g, EXT, 20 * Math.cos(a * Math.PI / 180), 20 * Math.sin(a * Math.PI / 180)); g.d[j * g.n + i] = 90; g.t[j * g.n + i] = 1; g.d[j * g.n + i + 1] = 90; g.t[j * g.n + i + 1] = 1; }
  const ring = G.count(g), f = G.flood(g, EXT, 0, 0, brush({ type: 4, density: 0.7 }));
  assert.ok(f.changed > 900 && f.changed < 1400, 'inside a 20 m circle: ' + f.changed); assert.equal(at(g, 0, 0).t, 4); assert.equal(at(g, 40, 40).d, 0); assert.equal(G.count(g), ring + f.changed);
  const all = G.fill(g, brush({ erase: true })); assert.equal(G.count(g), 0); G.swap(g, all.step); assert.equal(G.count(g), ring + f.changed);
});

test('stats weight the area by density; blockMax finds painted blocks', () => {
  const g = G.makeGrid(); G.region(g, EXT, (x, z) => x >= 0 && x < 10 && z >= 0 && z < 10, [0, 0, 10, 10], brush({ density: 0.5, type: 3 }));
  const s = G.stats(g, EXT); assert.ok(Math.abs(s.by.hair - 50) < 1e-9 && Math.abs(s.total - 50) < 1e-9, JSON.stringify(s));
  const B = G.blockMax(g, 8); assert.equal(B.length, 64 * 64); assert.equal(B[32 * 64 + 32], 50); assert.equal(B[0], 0);
});

test('kept as run-length text, types by name: it round-trips and refuses damage', () => {
  const g = G.makeGrid(); stroke(g, [[0, 0], [30, 10]], brush({ hard: 0.3 })); stroke(g, [[-40, -40]], brush({ type: 0, density: 1 }));
  const o = JSON.parse(JSON.stringify(G.encode(g))), back = G.decode(o);
  assert.deepEqual(back.d, g.d); assert.deepEqual(back.t.filter((t, k) => g.d[k]), g.t.filter((t, k) => g.d[k]));
  assert.ok(o.rle.length < 40000, 'compact: ' + o.rle.length);
  // a store written with the types in another order still reads each cell as the same grass
  const swapped = Object.assign({}, o, { types: ['meadow', 'lawn', 'sedge', 'hair', 'dune'], rle: o.rle.split(',').map((r) => { const [a, c] = r.split('.'), v = parseInt(a, 36); if (!v) return r; const t = Math.floor(v / 101), d = v % 101, t2 = t === 0 ? 1 : t === 1 ? 0 : t; return (t2 * 101 + d).toString(36) + '.' + c; }).join(',') });
  assert.deepEqual(G.decode(swapped).t.filter((t, k) => g.d[k]), g.t.filter((t, k) => g.d[k]));
  assert.equal(G.decode(Object.assign({}, o, { rle: o.rle + ',0.5' })), null, 'too long'); assert.equal(G.decode(Object.assign({}, o, { rle: '0.10' })), null, 'too short');
  assert.equal(G.decode(Object.assign({}, o, { types: ['lawn', 'reed'] , rle: (1 * 101 + 50).toString(36) + '.' + (512 * 512).toString(36) })), null, 'an unknown type');
  assert.equal(G.decode(null), null); assert.equal(G.decode({ v: 2 }), null);
});

test('the land carries grass: a biome wins over its class, wet ground turns to sedge, water has none', () => {
  const K = G.KEYS;
  assert.deepEqual(G.standGrass({ biome: 'meadow', cls: 'meadow' }, 0), { type: K.indexOf('meadow'), density: 0.9 });
  assert.equal(G.standGrass({ cls: 'agri' }, 0).type, K.indexOf('meadow'));
  assert.equal(G.standGrass({ cls: 'forest' }, 1).type, K.indexOf('sedge'));
  assert.equal(G.standGrass({ biome: 'openwater', cls: 'water' }, 0), null);
  assert.equal(G.standGrass(null, 0), null); assert.equal(G.standGrass(null, 1).type, K.indexOf('sedge'));
  for (const t of [G.BIOME_GRASS, G.CLASS_GRASS]) for (const k in t) if (t[k]) { assert.ok(K.includes(t[k][0]), k); assert.ok(t[k][1] > 0 && t[k][1] <= 1, k); }
});
test('what is drawn is the denser of the painted grass and the land\'s own', () => {
  const p = G.makeGrid(4), a = G.makeGrid(4); p.d[0] = 80; p.t[0] = 1; a.d[0] = 30; a.t[0] = 3; a.d[1] = 40; a.t[1] = 2; p.d[2] = 10; p.t[2] = 1; a.d[2] = 50; a.t[2] = 4;
  const o = G.compose(p, a); assert.deepEqual([o.d[0], o.t[0], o.d[1], o.t[1], o.d[2], o.t[2], o.d[3]], [80, 1, 40, 2, 50, 4, 0]);
  const q = G.compose(p, null, o); assert.equal(q, o); assert.deepEqual([q.d[0], q.d[1], q.d[2]], [80, 0, 10]);
});
