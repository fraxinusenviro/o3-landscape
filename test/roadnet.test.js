/* node --test test/roadnet.test.js — the roads as a network (roadnet.js): what meets, the way from place to place, what is shut, and who
 * uses it: Pigeon City's streets, an island's tours, the city's traffic, a planet's roads, the Studio's alignments. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), F = require('./fixtures/drive.js'), RN = require('../roadnet.js'), W = require('../games/pigeoncity/world.js'), T = require('../islandtravel.js'), PD = require('../planetdrive.js'), I = require('../island.js'), C = require('../city.js');
const st = (line, more = {}) => ({ city: true, line, half: 3.4, paved: true, name: 'A Street', ...more }), net = (...roads) => RN.build({ roads });
const near = (a, b, e = .01, m = '') => assert.ok(Math.abs(a - b) <= e, m + ' ' + a + ' is not ' + b);

test('a U: its two ends are 40 m apart, and 240 m by the road; nobody is sent across', () => {
  const N = RN.build(F.U), r = N.route([0, 0], [40, 0]); assert.equal(r.status, 'ok'); near(r.metres, 240); assert.equal(r.walk, null);
  const w = W.ways(F.U).from(0, 0, 40, 0); near(F.length(w), 240, .01, 'the way Pigeon City gives'); assert.deepEqual(w, [[0, 0], [0, 100], [40, 100], [40, 0]]);
});
test('part of a link, at both ends', () => {
  const g = { roads: [st([[0, 0], [100, 0]])] }, r = RN.build(g).route([20, 0], [99.99, 0]); near(r.metres, 79.99, 1e-6); near(T.roadRoute(g.roads, 20, 0, { x: 99.99, z: 0 }).length, 79.99, 1e-6);
  near(RN.build(g).route([80, 3], [30, -3]).metres, 50, 1e-6, 'and the other way'); near(T.roadRoute(g.roads, 20, 0, { x: 100, z: 0 }).length, 80, 1e-6, 'to the end itself, as the tours ask');
  assert.equal(RN.build(g).route([50, 1], [50, -1]).status, 'here'); assert.equal(RN.build(g).route([0, 5000], [50, 0]).status, 'off-network');
});
test('roads that do not meet: said so, and no line drawn', () => {
  const N = net(st([[0, 0], [100, 0]]), st([[0, 50], [100, 50]])), r = N.route([10, 0], [10, 50]); assert.equal(r.status, 'unreachable'); assert.deepEqual(r.line, []); assert.equal(r.metres, null); assert.equal(W.ways({ roads: [st([[0, 0], [100, 0]]), st([[0, 50], [100, 50]])] }).from(10, 0, 10, 50), null);
});
test('a T: joined where they share a point, though it is the middle of one of them; the turn is told', () => {
  const N = net(st([[0, 0], [50, 0], [100, 0]]), st([[50, 0], [50, 80]], { name: 'B Street' })), r = N.route([0, 0], [50, 80]); near(r.metres, 130); assert.equal(N.links.length, 3); assert.equal(r.turns.length, 1); assert.equal(r.turns[0].kind, 'right'); near(r.turns[0].s, 50); assert.equal(r.turns[0].name, 'B Street');
  assert.equal(N.route([100, 0], [50, 80]).turns[0].kind, 'left');
});
test('a bridge over a street is not a junction, however near; it is joined at its ends', () => {
  const N = net(st([[0, -50], [0, 50]]), st([[-100, 0], [-30, 0]]), st([[-30, 0], [30, 0]], { bridge: true }), st([[30, 0], [100, 0]]), st([[0, 50], [100, 50], [100, 0]])), r = N.route([0, -50], [-100, 0]); near(r.metres, 100 + 100 + 50 + 200);
  assert.equal(RN.crossings(N).length, 0); assert.equal(RN.crossings(net(st([[0, -50], [0, 50]]), st([[-50, 0], [50, 0]]))).length, 1, 'two streets that cross and do not meet are found');
  assert.equal(N.project([1, 0], { level: 1 }).link.level, 1); assert.equal(N.project([0, 1], { level: 0 }).link.level, 0); const deck = N.links.find((l) => l.level); assert.deepEqual(deck.spans, [{ kind: 'bridge', a: 0, b: 60 }]);
  const mid = net(st([[-30, 0], [0, 0], [30, 0]], { bridge: true }), st([[0, -50], [0, 0], [0, 50]])); assert.equal(mid.route([-30, 0], [0, 50]).status, 'unreachable', 'even where a bend of each lies on the same spot');
});
test('one way: round, not back', () => {
  const N = net(st([[0, 0], [100, 0]], { oneway: 1 }), st([[100, 0], [100, 50], [0, 50], [0, 0]])); near(N.route([20, 0], [80, 0]).metres, 60); near(N.route([80, 0], [20, 0]).metres, 20 + 200 + 20);
  const R = RN.build({ roads: [st([[0, 0], [50, 0]], { id: 'a' }), st([[50, 0], [100, 0]], { id: 'b' }), st([[50, 0], [50, 50], [100, 50], [100, 0]], { id: 'c' })], bans: [{ from: 'a', to: 'b' }] }); near(R.route([0, 0], [90, 0]).metres, 50 + 150 + 10, .01, 'a turn not allowed');
});
test('closed: round it, or as far as it goes, or no way; and as it was once it is open', () => {
  const N = net(st([[0, 0], [100, 0]]), st([[0, 0], [0, 60], [100, 60], [100, 0]])), rev = N.rev; near(N.route([0, 0], [100, 0]).metres, 100); const id = N.close(N.project([50, 0]).link, 40, 60, 'works'); assert.ok(N.rev > rev); near(N.route([0, 0], [100, 0]).metres, 220);
  near(N.route([0, 0], [90, 0]).metres, 230, .01, 'to the far side of it'); near(N.route([10, 0], [30, 0]).metres, 20, .01, 'short of it is open'); const r = N.route([0, 0], [50, 0]); near(r.metres, 40); near(r.end.short, 10); assert.ok(N.open(id)); near(N.route([0, 0], [100, 0]).metres, 100); assert.equal(N.open(id), false);
  const D = net(st([[0, 0], [100, 0]]), st([[100, 0], [200, 0]])); D.close(D.project([50, 0]).link, 40, 60); assert.equal(D.route([0, 0], [150, 0]).status, 'unreachable');
});
test('who may: nobody goes through by a driveway, one ends there; a circuit is no street', () => {
  const N = net(st([[0, 0], [0, 100], [100, 100], [100, 0]]), { line: [[0, 0], [100, 0]], half: 1.7, kind: 'driveway', name: 'Whatever' }); near(N.route([0, 0], [100, 0]).metres, 300); near(N.route([0, 50], [40, 1]).metres, 90); assert.equal(N.project([50, 0], { use: 'traffic' }).link.kind, 'street');
  const R = net(st([[0, 0], [100, 0]]), { track: true, line: [[50, 40], [90, 40], [90, 90], [50, 40]], half: 5, paved: true }, { track: true, line: [[50, 0], [50, 40]], half: 2, paved: false }); assert.equal(R.nodes.filter((n) => n.by === 'touch').length, 1); assert.equal(R.route([0, 0], [90, 60]).end.link.kind !== 'raceway', true); assert.equal(R.route([0, 0], [90, 60], { use: 'race' }).end.link.kind, 'raceway');
});
test('ids come of the roads, not of their order; the hash is of what they are', () => {
  const roads = [st([[0, 0], [100, 0]]), st([[100, 0], [200, 50]]), st([[100, 0], [100, 90]])], a = RN.build({ roads }), b = RN.build({ roads: [roads[2], st([[500, 500], [600, 500]]), roads[0], roads[1]] }), id = (N, p) => N.project(p).link.id; for (const p of [[50, 0], [150, 25], [100, 50]]) assert.equal(id(a, p), id(b, p)); assert.notEqual(a.hash(), b.hash()); assert.equal(a.hash(), RN.build({ roads: roads.slice().reverse() }).hash());
});
test('the way kept to: no new one for a wobble, one for a missed turn, and at once when the road ahead shuts', () => {
  const N = net(st([[0, 0], [0, -100], [0, -200]]), st([[0, -100], [100, -100]]), st([[0, -200], [100, -200], [100, -100]])), G = N.guide({ off: 20, wait: 2 }), to = [90, -100], at = (z, dt = .25, x = 0) => G.update([x, z], to, dt);
  let u = at(0); near(u.left, 190); assert.equal(u.turn.kind, 'right'); near(u.turn.in, 100); u = at(-50); near(u.left, 140); near(u.line[0][1], -50); at(-55, .25, 28); at(-60, .25, 28); assert.equal(G.thought, 1, 'a moment on the grass'); for (let z = -60; z > -120; z -= 5) at(z); assert.equal(G.thought, 1);
  let n = 0; for (let z = -120; z > -200; z -= 5) { u = at(z); n++; if (u.again) break; } assert.ok(n >= 8 && n <= 10, 'thought again two seconds later, ' + n); near(u.left, 160 - (u.off || 0), 40); assert.equal(u.status, 'ok');
  const shut = N.close(N.project([60, -100]).link, 20, 40); u = at(-150); assert.ok(u.again); assert.equal(u.status, 'ok'); assert.ok(u.left > 200); N.open(shut); assert.ok(at(-150).again);
});
test('a city: every street in one piece, no way shorter than the crow or longer than round the town, no shortcut in any', () => {
  const g = I.generate(W.params(I, C)), N = RN.of(g); assert.equal(RN.of(g), N, 'made once'); let far = 0, seen = new Uint8Array(N.nodes.length), q = [0]; seen[0] = 1; while (q.length) for (const l of N.nodes[q.pop()].links) for (const n of [N.links[l].from, N.links[l].to]) if (!seen[n]) { seen[n] = 1; q.push(n); } assert.ok(seen.every(Boolean));
  assert.equal(new Set(N.links.map((l) => l.id)).size, N.links.length); const way = W.ways(g); for (let i = 0; i < 40; i++) { const a = N.at(i * 37 % N.links.length, 7).p, b = N.at(i * 91 % N.links.length, 11).p, r = N.route(a, b); assert.equal(r.status === 'ok' || r.status === 'here', true); assert.ok(r.metres >= Math.hypot(a[0] - b[0], a[1] - b[1]) - .01); far = Math.max(far, r.metres);
    for (let j = 1; j < r.line.length; j++) { const m = [(r.line[j][0] + r.line[j - 1][0]) / 2, (r.line[j][1] + r.line[j - 1][1]) / 2]; assert.ok(N.project(m).d < .02, 'on a road all the way'); } near(F.length(way.from(...a, ...b)), r.metres, 1.5); } assert.ok(far < 6000);
  for (const c of g.centres) assert.ok(T.roadRoute(g.roads, 0, 0, c), 'a tour to ' + c.name);
});
test('the city’s traffic keeps off a closed street, and has it back', () => {
  const Act = require('../cityactivity.js'), g = I.generate(W.params(I, C)), life = Act.create(g, { height: () => 0 }), N = RN.of(g), road = N.links.filter((l) => l.kind === 'street' && Math.hypot(...l.line[0]) < 250).sort((a, b) => b.len - a.len)[0], [x, z] = N.at(road, road.len / 2).p, on = () => life.agents.cars.filter((c) => { const s = c.s - road.at0; return c.i === road.road && s > 1 && s < road.len - 1; }).length;
  let was = 0; for (let i = 0; i < 1200; i++) { life.update(.1, x, z, 17); was = Math.max(was, on()); } assert.ok(was > 0); const id = N.close(road, 0, road.len, 'works'); life.update(.1, x, z, 17); for (let i = 0; i < 1200; i++) { life.update(.1, x, z, 17); assert.equal(on(), 0); } N.open(id); was = 0; for (let i = 0; i < 1200; i++) { life.update(.1, x, z, 17); was = Math.max(was, on()); } assert.ok(was > 0);
});
test('a planet: metres on the sphere, across any seam, and the same way through the drive’s own door', () => {
  const R = 10000, at = (lon, lat = 0) => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)], arc = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), one = arc(Math.PI - .02, Math.PI + .02, 8).map((v) => at(v)), two = arc(0, .03, 6).map((v) => at(Math.PI + .02, v)), pole = arc(Math.PI / 2 - .02, Math.PI / 2 + .02, 8).map((v) => at(0, v)), P = Float32Array.from([...one, ...two, ...pole].flat()), data = { P, L: [0, 9, 16, 25], B: Uint8Array.from([...Array(25)].map((_, i) => (i > 2 && i < 5 ? 1 : 0))) }, N = PD.roadNet(data, R);
  const r = N.route(at(Math.PI - .02), at(Math.PI + .02, .03)); near(r.metres, 700, .1); assert.equal(r.turns.length, 1); assert.match(r.turns[0].kind, /right|left/); near(N.route(at(0, Math.PI / 2 - .015), at(0, Math.PI / 2 + .015)).metres, 300, .1, 'over the pole'); assert.equal(N.route(at(0, 1.56), at(Math.PI)).status, 'unreachable'); assert.equal(N.links[0].spans.length, 1);
  const p = PD.roadRoute(data, R, at(Math.PI - .013), at(Math.PI + .02, .012)); near(p.length, 330 + 120, .1); near(Math.hypot(...p.at(200)), 1, 1e-9); const q = at(Math.PI, 0), w = N.project([q[0], q[1] + .001, q[2]]); near(w.d, 10, .1);
  // North of a road that runs east (longitude grows toward −z… here +z): the side is told as on the ground, by walking it.
  const a = N.links[0].line[0], b = N.links[0].line[1], up = a, dir = b.map((v, i) => v - a[i]), right = [dir[1] * up[2] - dir[2] * up[1], dir[2] * up[0] - dir[0] * up[2], dir[0] * up[1] - dir[1] * up[0]], m = [0, 1, 2].map((i) => (a[i] + b[i]) / 2 + right[i] * .5); assert.equal(N.project(m).side, 1);
});
test('the Studio: its alignments as they were drawn, with their stations and design heights, joined where it joined them', () => {
  const RD = require('../road.js'), n = 101, G = { nx: n, nz: n, cx: 2, cz: 2, x0: 0, z0: 0 }, ops = [{ type: 'road', pts: [[20, 100], [180, 100]], params: { ...RD.DEFAULTS, id: 'main', name: 'Main', surfaceWidth: 7, roadRank: 1 } }, { type: 'road', pts: [[100, 20], [100, 99]], params: { ...RD.DEFAULTS, id: 'side', name: 'Side', surfaceWidth: 6, roadRank: 3 } }]; assert.equal(RD.joinRoads(G, ops).length, 1); ops.push({ type: 'pond' }); const was = JSON.stringify(ops), N = RN.studio(ops, null), r = N.route([20, 100], [100, 30]); assert.equal(r.status, 'ok'); near(r.metres, 150, .5); assert.equal(JSON.stringify(ops), was, 'read, not written');
  const A = RN.authored([{ id: 'x', line: [[0, 0], [100, 0]], from: 1000, s: [1000, 1100], z: [10, 15] }]); near(A.links[0].at0, 1000); near(A.links[0].height(50), 12.5); assert.equal(A.links[0].kind, 'authored');
});
test('a world without roads has a network of none, and nothing is made of one that is not asked', () => {
  const g = { roads: [] }; assert.equal(RN.peek(g), null); const N = RN.of(g); assert.equal(N.links.length, 0); assert.equal(N.project([0, 0]), null); assert.equal(N.route([0, 0], [1, 1]).status, 'off-network'); assert.equal(RN.peek({ roads: [st([[0, 0], [1, 0]])] }), null);
});

test('what a change does to the ways is told before it is made', () => {
  const op = (id, pts, o = {}) => ({ type: 'road', pts, params: { id, name: id, surfaceWidth: 7, surface: 'paved', ...o } }), A = op('Main', [[0, 0], [200, 0]]), B = op('Hill', [[100, 4], [100, 120]], { joinStart: true }), D = op('Far', [[200, 0], [300, 0]]), N = (...l) => RN.studio(l), h = N(A, D).hash();
  let c = RN.compare(N(A, D), N(A, D, B)); assert.deepEqual(c.added, ['Hill']); assert.equal(c.joined.length, 1); assert.match(c.words, /^Joins Hill to Main|^Joins Main to Hill/); assert.deepEqual(c.pieces, [1, 1]);
  c = RN.compare(N(A, D, B), N(D, B)); assert.deepEqual(c.gone, ['Main']); assert.deepEqual(c.pieces, [1, 2]); assert.match(c.words, /2 networks/); c = RN.compare(N(A, D), N(A, D)); assert.ok(c.same); assert.match(c.words, /stay as they are/);
  c = RN.compare(N(A), N(A, op('Over', [[100, -50], [100, 50]]))); assert.equal(c.cross.length, 1); assert.match(c.words, /no junction/); c = RN.compare(N(A), N(A, op('Near', [[100, 5], [100, 90]]))); assert.equal(c.loose.length, 1); assert.match(c.words, /without joining/); assert.equal(N(A, D).hash(), h);
});
