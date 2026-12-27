/* node --test test/roadgrade.test.js — the ground a road is built on (3.1): roadgrade.js. */
const test = require('node:test'), assert = require('node:assert/strict'), G = require('../roadgrade.js'), I = require('../island.js'), C = require('../city.js'), T = require('../islandtravel.js'), RN = require('../roadnet.js');
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, (m || '') + ' ' + a + ' ≠ ' + b);
const straight = (o = {}) => ({ line: [[-200, 0], [200, 0]], half: 5, cls: 0, from: 'a', to: 'b', ...o });

test('along the side of a hill: level across, a cutting above, a fill below, and beyond them the hill as it was', () => {
  const hill = (x, z) => 50 - z * .22, q = G.make({ links: [straight()], ground: hill }), y = (z) => q.at(0, z, hill(0, z)); // north is up
  for (const z of [-8, -5, -2, 0, 3, 5, 8]) near(y(z), 50, .02, 'level at ' + z); const e = 5 + G.FLAT;
  near(y(-(e + 1)), 50 + G.CUT, .02, 'the cut face'); near(y(e + 1), 50 - G.FILL, .02, 'the fill'); assert.equal(y(-30), hill(0, -30)); assert.equal(y(30), hill(0, 30));
  let last = y(-30); for (let z = -30; z < 30; z += .25) { assert.ok(Math.abs(y(z) - last) < .2, 'no step at ' + z); last = y(z); }
});
test('over a ridge: cut through its top and filled at its foot, no steeper than it may be, as far as there is room', () => {
  const ridge = (x) => 20 + 9 * Math.exp(-((x / 38) ** 2)), q = G.make({ links: [straight()], ground: ridge, limit: () => 5 }), y = (x) => q.at(x, 0, ridge(x)); let was = 0, now = 0; for (let x = -190; x < 190; x += 4) { was = Math.max(was, Math.abs(ridge(x + 4) - ridge(x)) / 4); now = Math.max(now, Math.abs(y(x + 4) - y(x)) / 4); }
  assert.ok(was > .19 && now < .125, was + ' → ' + now); assert.ok(y(0) < ridge(0) - 1.5, 'a cutting'); assert.ok(y(70) > ridge(70) + .3, 'a bank'); for (let x = -190; x < 190; x += 5) assert.ok(Math.abs(y(x) - ridge(x)) < 5.01);
  const town = G.make({ links: [straight()], ground: ridge, limit: () => .5 }); for (let x = -190; x < 190; x += 5) assert.ok(Math.abs(town.at(x, 0, ridge(x)) - ridge(x)) < .62); const held = G.make({ links: [straight({ hold: true })], ground: ridge }); near(held.at(0, 0, 29), 29, .08);
});
test('three roads come to a junction at one height, and it is no step from one to another', () => {
  const land = (x, z) => 30 + x * .1 - z * .14, q = G.make({ links: [straight({ from: 'w', to: 'j', line: [[-90, 0], [0, 0]] }), straight({ from: 'j', to: 'e', line: [[0, 0], [90, 30]] }), straight({ from: 'j', to: 's', line: [[0, 0], [10, 90]], half: 4 })], ground: land });
  for (let a = 0; a < 6.3; a += .1) for (const r of [2, 6, 10, 16, 24]) { const x = Math.cos(a) * r, z = Math.sin(a) * r, u = Math.cos(a) * (r + .3), v = Math.sin(a) * (r + .3); assert.ok(Math.abs(q.at(x, z, land(x, z)) - q.at(u, v, land(u, v))) < .3, 'at ' + x.toFixed(1) + ',' + z.toFixed(1)); }
});
test('a platform of its own grade line: the ground comes to it', () => { const q = G.make({ links: [], ground: () => 10, platforms: [{ line: [[-100, 0, 6], [100, 0, 6]], half: 18, reach: 30 }] }); near(q.at(0, 0, 10), 6, .001); near(q.at(0, 18, 10), 6, .001); near(q.at(0, 18 + G.FLAT + 3, 10), 8, .01); assert.equal(q.at(0, 60, 10), 10); });

test('a city: its streets are level across and no steeper than they were; its houses stand where they stood; an island without one is as it was', () => {
  const p = { seed: 77, relief: 1, forest: 'mixed', size: 1000, island: I.settings({ ...I.NEW, auto: true, city: C.normalize2({ ...C.preset('hillside', {}), pop: 6000 }) }) }, g = I.generate(p); g.grading = false; const s0 = T.surface(g, p), old = new Map(), N = RN.of(g); const cross = (s) => { const out = []; for (const l of N.links) if (!l.level) for (let q = 12; q < l.len - 12; q += 11) { const a = N.at(l, q), o = l.half - .3; out.push(Math.abs(s.height(a.p[0] - a.t[1] * o, a.p[1] + a.t[0] * o) - s.height(a.p[0] + a.t[1] * o, a.p[1] - a.t[0] * o)) / (2 * o)); } return out.sort((a, b) => a - b); }, was = cross(s0);
  for (const b of g.buildings) old.set(b, s0.height(b.x, b.z)); delete g.grading; const s1 = T.surface(g, p), now = cross(s1), at = (L, f) => L[Math.floor(L.length * f)]; assert.ok(at(was, .9) > .04 && at(now, .9) < at(was, .9) * .3, at(was, .9) + ' → ' + at(now, .9));
  let moved = 0; for (const [b, y] of old) if (Math.abs(s1.height(b.x, b.z) - y) > .4) moved++; assert.ok(moved < old.size * .01, moved + ' houses'); assert.ok(G.of(g) === G.of(g), 'worked out once'); g.roads = g.roads.slice(); const again = G.of(g, (x, z) => 0); assert.ok(again);
  assert.equal(G.of({ roads: [] }, () => 0), null);
});
