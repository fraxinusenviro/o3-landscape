'use strict';
const test = require('node:test'), assert = require('node:assert');
const A = require('../games/acornalley/acorn.js');
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
// a # of four roads, crossing without shared vertices, plus a disconnected road and a 4 m stub
const grid = [
  { line: [[-200, -50], [200, -50]] }, { line: [[-200, 50], [200, 50]] },
  { line: [[-50, -200], [-50, 200]] }, { line: [[50, -200], [50, 200]] },
  { line: [[300, 300], [400, 300]] },
  { line: [[50, 0], [54, 0]] },
];
test('roads become a graph: crossings are junctions, the stray road and the stub are gone', () => {
  const g = A.buildGraph(grid, { width: 1000, depth: 1000 });
  const j = g.nodes.filter((n) => n.edges.length === 4); assert.strictEqual(j.length, 4, 'four crossings');
  for (const n of j) assert.ok([-50, 50].some((v) => near(Math.abs(n.x), 50, 2)) && near(Math.abs(n.z), 50, 2));
  assert.strictEqual(g.nodes.filter((n) => n.edges.length === 1).length, 8, 'eight road ends');
  assert.strictEqual(g.edges.length, 12);
  const total = g.edges.reduce((s, e) => s + e.len, 0); assert.ok(near(total, 1600, 12), 'length ' + total);
  assert.ok(!g.nodes.some((n) => n.x > 250), 'the unconnected road is dropped');
});
test('a road meeting another mid-line is a T junction; the square clips roads', () => {
  const g = A.buildGraph([{ line: [[-100, 0], [100, 0]] }, { line: [[0, 0.8], [0, 600]] }], { width: 1000, depth: 1000 });
  assert.strictEqual(g.nodes.filter((n) => n.edges.length === 3).length, 1);
  assert.ok(Math.max(...g.nodes.map((n) => n.z)) <= 470.1, 'clipped to the square');
});
test('moving along the graph turns where asked and stops at a dead end', () => {
  const g = A.buildGraph(grid, { width: 1000, depth: 1000 });
  const c = g.nodes.find((n) => n.edges.length === 4 && n.x < 0 && n.z < 0); // (-50,-50)
  const east = c.edges.find((ei) => A.leaving(g.edges[ei], c.id)[0] > 0.9), e = g.edges[east];
  const m = { edge: east, s: e.a === c.id ? 0 : e.len, dir: e.a === c.id ? 1 : -1 };
  // ask to go north (−z) at the next junction (50,−50)
  A.advance(g, m, 110, (n, inE, head) => A.playerChoice(g, n, inE, head, [0, -1]));
  const p = A.pointOn(g.edges[m.edge], m.s); assert.ok(near(p[0], 50, 2) && near(p[1], -60, 2), 'turned north: ' + p);
  // keep going with no wish: straight on to the end of the road, then stop
  A.advance(g, m, 400, (n, inE, head) => A.playerChoice(g, n, inE, head, null));
  const q = A.pointOn(g.edges[m.edge], m.s); assert.ok(m.stopped && near(q[1], -200, 2), 'stopped at the end ' + q);
});
test('a raccoon takes the road toward its target and never doubles back', () => {
  const g = A.buildGraph(grid, { width: 1000, depth: 1000 });
  const c = g.nodes.find((n) => n.edges.length === 4 && n.x > 0 && n.z > 0); // (50,50)
  const fromWest = c.edges.find((ei) => A.leaving(g.edges[ei], c.id)[0] < -0.9);
  const pick = A.chaseChoice(g, c.id, fromWest, [50, 400]);
  assert.ok(A.leaving(g.edges[pick], c.id)[1] > 0.9, 'south toward the target');
  const back = A.chaseChoice(g, c.id, fromWest, [-300, 50]); assert.notStrictEqual(back, fromWest, 'not straight back');
  assert.strictEqual(A.towards(g, c.id, c.id), null);
  const far = A.nearestNode(g, -50, -50), first = A.towards(g, c.id, far), h = A.leaving(g.edges[first], c.id); assert.ok(h[0] < -0.9 || h[1] < -0.9);
});
test('acorns: spaced along every road, one at a junction, golden ones at the far corners', () => {
  const g = A.buildGraph(grid, { width: 1000, depth: 1000 }), ac = A.placeAcorns(g, 10, 4);
  for (let i = 0; i < ac.length; i++) for (let j = i + 1; j < ac.length; j++) assert.ok(Math.hypot(ac[i].x - ac[j].x, ac[i].z - ac[j].z) >= 6 - 1e-6);
  assert.ok(ac.length > 140 && ac.length < 175, 'count ' + ac.length);
  const gold = ac.filter((a) => a.gold); assert.strictEqual(gold.length, 4); for (const a of gold) assert.ok(Math.max(Math.abs(a.x), Math.abs(a.z)) > 150);
});
test('a long network is trimmed to the round length around a central junction', () => {
  const roads = []; for (let k = -4; k <= 4; k++) { roads.push({ line: [[-450, k * 100], [450, k * 100]] }); roads.push({ line: [[k * 100, -450], [k * 100, 450]] }); }
  const g = A.buildGraph(roads, { width: 1000, depth: 1000 }), t = A.trimMaze(g, 3000), len = t.edges.reduce((s, e) => s + e.len, 0);
  assert.ok(len >= 3000 && len < 3700, 'trimmed ' + len);
  const d = A.distances(t, A.nearestNode(t, 0, 0)); assert.ok(d.every(isFinite), 'still one piece');
  assert.ok(Math.max(...t.nodes.map((n) => Math.hypot(n.x, n.z))) < 460);
});
test('raccoon targets, scatter spells, points and lives', () => {
  const me = { x: 0, z: 0, head: [1, 0] }, lead = { x: -10, z: 0 };
  assert.deepStrictEqual(A.target(0, me, lead, [9, 9], { x: 0, z: 0 }, false), [0, 0]);
  assert.deepStrictEqual(A.target(1, me, lead, [9, 9], { x: 0, z: 0 }, false), [40, 0]);
  assert.deepStrictEqual(A.target(2, me, lead, [9, 9], { x: 0, z: 0 }, false), [50, 0]);
  assert.deepStrictEqual(A.target(3, me, lead, [9, 9], { x: 5, z: 0 }, false), [9, 9]);
  assert.deepStrictEqual(A.target(3, me, lead, [9, 9], { x: 200, z: 0 }, false), [0, 0]);
  assert.deepStrictEqual(A.target(1, me, lead, [9, 9], { x: 0, z: 0 }, true), [9, 9]);
  assert.ok(A.scatterAt(1) && !A.scatterAt(10) && A.scatterAt(28) && !A.scatterAt(500));
  const g = A.newGame(); A.eat(g, { gold: false }); A.eat(g, { gold: true }); assert.strictEqual(g.score, 60);
  assert.deepStrictEqual([A.catchRaccoon(g), A.catchRaccoon(g), A.catchRaccoon(g), A.catchRaccoon(g), A.catchRaccoon(g)], [200, 400, 800, 1600, 1600]);
  assert.ok(!A.loseLife(g) && !A.loseLife(g) && A.loseLife(g));
  const h = A.newGame(); A.clearRound(h); A.clearRound(h); assert.deepStrictEqual([h.round, h.lives, h.score], [3, 4, 3000]);
  assert.ok(A.speeds(3).chase > A.speeds(1).chase && A.frightFor(9) === 3);
});
test('along the street: ways are left, ahead and right of the way one goes, and a turn asked for waits for a junction that has it', () => {
  const g = A.buildGraph([...grid, { line: [[50, -50], [90, -90]] }], { width: 1000, depth: 1000 });
  const c = g.nodes.find((n) => n.edges.length === 4 && n.x < 0 && n.z < 0), to = (h) => c.edges.find((ei) => { const l = A.leaving(g.edges[ei], c.id); return l[0] * h[0] + l[1] * h[1] > 0.9; });
  // heading east (+x) with z to the south: north (−z) is on the left
  const w = A.waysAt(g, c.id, to([-1, 0]), [1, 0]); assert.deepStrictEqual(w, { left: to([0, -1]), ahead: to([1, 0]), right: to([0, 1]) });
  assert.deepStrictEqual(A.streetChoice(g, c.id, to([-1, 0]), [1, 0], -1), { edge: to([0, -1]), took: true });
  assert.deepStrictEqual(A.streetChoice(g, c.id, to([-1, 0]), [1, 0], 0), { edge: to([1, 0]), took: false });
  // a dead end: nothing to take, and turning round is the way back
  const end = g.nodes.find((n) => n.edges.length === 1 && n.x < -150), only = end.edges[0]; assert.deepStrictEqual(A.streetChoice(g, end.id, only, [-1, 0], 1), { edge: null, took: false });
  assert.strictEqual(A.streetChoice(g, end.id, -1, [1, 0], 0).edge, only);
  // a run with a right turn asked for early: it is kept past the end of one block and used once
  const m = { edge: to([1, 0]), s: 0, dir: 1 }; if (g.edges[m.edge].a !== c.id) { m.dir = -1; m.s = g.edges[m.edge].len; } let turn = 1;
  A.advance(g, m, 130, (n, inE, head) => { const r = A.streetChoice(g, n, inE, head, turn); if (r.took) turn = 0; return r.edge; });
  const p = A.pointOn(g.edges[m.edge], m.s); assert.ok(near(p[0], 50, 2) && near(p[1], -20, 3) && turn === 0, 'turned south: ' + p);
});
test('a T junction met from its stem stops and asks; a bend made of two roads is followed', () => {
  const g = A.buildGraph([{ line: [[-100, 0], [100, 0]] }, { line: [[0, 0], [0, 100]] }], { width: 1000, depth: 1000 }), t = g.nodes.find((n) => n.edges.length === 3), stem = t.edges.find((ei) => Math.abs(A.leaving(g.edges[ei], t.id)[1]) > 0.9);
  assert.strictEqual(A.streetChoice(g, t.id, stem, [0, -1], 0).edge, null); assert.notStrictEqual(A.streetChoice(g, t.id, stem, [0, -1], 1).edge, null);
  const bend = { nodes: [{ id: 0, x: 0, z: 0, edges: [0, 1] }, { id: 1, x: -50, z: 0, edges: [0] }, { id: 2, x: 0, z: 50, edges: [1] }], edges: [{ id: 0, a: 1, b: 0, pts: [[-50, 0], [0, 0]], cum: [0, 50], len: 50 }, { id: 1, a: 0, b: 2, pts: [[0, 0], [0, 50]], cum: [0, 50], len: 50 }] };
  assert.strictEqual(A.streetChoice(bend, 0, 0, [1, 0], 0).edge, 1);
});
test('the day goes on from round to round, and comes round again', () => {
  assert.strictEqual(A.hourOf(1, 14), 14); const h = [2, 3, 4, 5, 6].map((r) => A.hourOf(r, 14)); assert.ok(h[2] > 20 && h[3] < 9); assert.strictEqual(A.hourOf(7, 14), h[0]);
});
