'use strict';
// The town Acorn Alley is played in (games/acornalley/town.js): built from roads and buildings, and never in the way.
const test = require('node:test'), assert = require('node:assert');
const T = require('../games/acornalley/town.js'), A = require('../games/acornalley/acorn.js');
const box = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]];
const roads = [{ line: [[-300, -60], [300, -60]], half: 4, name: 'Oak St' }, { line: [[-300, 60], [300, 60]], half: 4, name: 'Elm St' }, { line: [[-60, -300], [-60, 300]], half: 4, name: 'Nut Ave' }, { line: [[60, -300], [60, 300]], half: 4 }];
const buildings = [-20, 0, 20].map((x) => ({ rings: [box(x, -42, 10, 12)], height: 5 })).concat([{ rings: [box(0, 20, 40, 30)], height: 5 }]);
const ground = (x, z) => 20 + x * 0.03 + Math.sin(z / 40) * 2;
const g0 = A.buildGraph(roads, { width: 800, depth: 800 }), g = A.trimMaze(g0, 900), plan = () => T.plan({ g0, g, den: 0, roads, buildings, width: 800, depth: 800, ground, seed: 4 });
const town = plan();
test('every piece is sound geometry: finite, 13 numbers a vertex, indices within it', () => {
  assert.ok(town.jobs.length > 10); let tris = 0;
  for (const j of town.jobs) { const m = j.make(); assert.strictEqual(m.verts.length % 13, 0); const n = m.verts.length / 13; assert.ok(m.verts.every(Number.isFinite), 'finite ' + j.id); for (const i of m.indices) assert.ok(i < n, 'index in ' + j.id); tris += m.indices.length / 3; }
  assert.ok(tris > 2000 && tris < 200000, tris + ' triangles'); assert.strictEqual(new Set(town.jobs.map((j) => j.id)).size, town.jobs.length, 'each piece has its own name');
});
test('the paving, the kerb and the sidewalk are where one stands', () => {
  assert.ok(town.off(0, -60) < -3 && Math.abs(town.off(0, -56)) < 0.05 && town.off(0, 0) >= 4);
  assert.ok(Math.abs(town.foot(0, -60) - ground(0, -60)) < 0.08); assert.ok(town.foot(0, -55) - ground(0, -55) >= T.KERB);
  assert.strictEqual(town.nameAt(0, -60), 'Oak St'); assert.ok(town.inside(0, 20) && !town.inside(0, -60));
});
test('nothing stands on the carriageway of the maze, or in a building', () => {
  for (const p of town.props) if (!p.shut && !/cone|barrier|jersey|sign/i.test(p.kind || '')) assert.ok(town.off(p.x, p.z) > -0.6 && !town.inside(p.x, p.z), (p.kind || '') + ' at ' + p.x + ', ' + p.z);
  for (const c of town.cars) { assert.ok(!town.inside(c.x, c.z)); assert.ok(town.off(c.x, c.z) > -2.4, 'parked at the kerb, clear of the middle'); }
});
test('a street that leaves the maze is shut, and the same level gives the same town', () => {
  assert.ok(g.edges.length < g0.edges.length && town.shut.length > 0); const b = plan();
  assert.deepStrictEqual(b.cars, town.cars); assert.strictEqual(b.jobs.length, town.jobs.length); assert.deepStrictEqual(Array.from(b.jobs[0].make().verts), Array.from(town.jobs[0].make().verts));
});
test('the buildings are dressed as copies: the level keeps its own', () => {
  const before = JSON.stringify(buildings), d = T.dress(buildings); assert.strictEqual(JSON.stringify(buildings), before); assert.strictEqual(d.length, buildings.length);
  assert.ok(d[3].height > 5 && d[3].source === 'City', 'a big one is a block'); assert.ok(d[0].rings === buildings[0].rings || d[0].rings.length === 1);
});
