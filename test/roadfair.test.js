/* node --test test/roadfair.test.js — roads as curves (3.1): roadfair.js, and roadworks.js open({ fair: true }) in a city as the game has it. */
const test = require('node:test'), assert = require('node:assert/strict'), F = require('../roadfair.js'), RN = require('../roadnet.js'), RW = require('../roadworks.js');
const I = require('../island.js'), C = require('../city.js'); global.OzoneCityWorks = require('../cityworks.js'); global.OzoneCity = C;
const W = require('../games/pigeoncity/world.js'), Play = require('../games/pigeoncity/play.js');
const turn = (a, b, c) => Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * 180 / Math.PI;
const link = (id, line, from, to, o = {}) => ({ id, line, half: 4, from, to, ...o }), node = (id, p) => ({ id, p }), one = (line, o = {}) => F.lines({ links: [link('a', line, 0, 1)], nodes: [node(0, line[0]), node(1, line[line.length - 1])], walls: [], ...o }).get('a');
const zig = [[0, 0], [40, 0], [75, 30], [120, 30], [160, 0], [220, 0]];

test('the spline: straight stays straight, weights hold, and it bends less than what it was made of', () => {
  const S = Array.from({ length: 20 }, (_, i) => [i * 4, i * 2]), P = F.spline(S, new Float64Array(20).fill(1), 80); P.forEach((p, i) => assert.ok(Math.hypot(p[0] - S[i][0], p[1] - S[i][1]) < 1e-6));
  const K = Array.from({ length: 21 }, (_, i) => [i * 4, Math.max(0, i - 10) * 4]), w = new Float64Array(21).fill(1); w[0] = w[20] = 1e9; const Q = F.spline(K, w, 60); assert.ok(Math.hypot(Q[0][0], Q[0][1]) < 1e-4); let most = 0; for (let i = 1; i < 20; i++) most = Math.max(most, turn(Q[i - 1], Q[i], Q[i + 1])); assert.ok(most < 14, 'the 45° are shared out: ' + most);
});
test('a kinked road becomes a curve between the same two ends, and does not stray far', () => {
  const L = one(zig); assert.deepEqual(L[0], zig[0]); assert.deepEqual(L[L.length - 1], zig[5]); let most = 0; for (let i = 1; i < L.length - 1; i++) most = Math.max(most, turn(L[i - 1], L[i], L[i + 1])); assert.ok(most < 13, most + '°'); assert.deepEqual(one(zig), L, 'the same again');
  for (const p of L) assert.ok(Math.min(...zig.slice(1).map((b, i) => { const a = zig[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]); })) < 7.01);
});
test('it keeps off a wall, off water and off what is kept; what is held does not move', () => {
  const free = one(zig), near = free.reduce((a, p) => (Math.abs(p[0] - 40) < Math.abs(a[0] - 40) ? p : a)); assert.ok(near[1] > .7, 'without it, it cuts the corner');
  const wall = { x: 40, z: 8, w: 12, d: 3, a: 0 }, L = one(zig, { walls: [wall] }); assert.ok(L); const C0 = RW.cumOf(zig), nearest = Math.min(...Array.from({ length: 200 }, (_, i) => { const p = RW.along(zig, C0, i); return RW.toWall(p[0], p[1], wall); })), least = (Q) => Math.min(...Q.map((p) => RW.toWall(p[0], p[1], wall))); assert.ok(least(free) < nearest - .3 && least(L) > nearest - .1, 'no nearer the wall than it was');
  const wet = one(zig, { wet: (x, z) => z > 34.9 }); assert.ok(!wet || wet.every((p) => p[1] <= 31)); assert.equal(F.lines({ links: [link('a', zig, 0, 1, { hold: true })], nodes: [node(0, zig[0]), node(1, zig[5])], walls: [] }).size, 0);
});
test('a road that goes on through a crossing does so in one direction, and comes in straight', () => {
  const X = [100, 0], R = F.lines({ links: [link('a', [[0, 0], X], 0, 1), link('b', [X, [190, 40]], 1, 2), link('c', [X, [110, -90]], 1, 3)], nodes: [node(0, [0, 0]), node(1, X), node(2, [190, 40]), node(3, [110, -90])], walls: [] });
  const a = R.get('a'), b = R.get('b'), t = turn(a[a.length - 2], X, b[1]); assert.ok(t < .6, 'was 24°, is ' + t); const u = [b[1][0] - X[0], b[1][1] - X[1]], l = Math.hypot(...u); for (const p of b) { const s = ((p[0] - X[0]) * u[0] + (p[1] - X[1]) * u[1]) / l; if (s < 11) assert.ok(Math.abs((p[0] - X[0]) * u[1] - (p[1] - X[1]) * u[0]) / l < .16); }
});
test('the story’s city: far fewer kinks, no junction lost, nothing new crossed, and what was walked is what it was', () => {
  const p = W.params(I, C), g = I.generate(p), place = Play.ready({ g, mode: 'story', seed: 1, I }), old = RN.of(g), kinks = (N) => { let n = 0; for (const l of N.links) for (let i = 1; i < l.line.length - 1; i++) if (turn(l.line[i - 1], l.line[i], l.line[i + 1]) > 20) n++; return n; }, was = kinks(old), crossed = RN.crossings(old).length, V = place.V;
  for (let i = 0; i < 50; i++) { const q = V.pieces[i * 17 % V.pieces.length], m = q.pts[q.pts.length >> 1]; V.visit(m[0], m[1]); } const walked = V.pack(), tracks = JSON.stringify(g.roads.filter((r) => r.track || r.bridge).map((r) => r.line));
  const R = RW.open(g, { seed: 1, fair: true, keep: place.L.sites.map((q) => ({ x: q.x, z: q.z, r: 2 })) }), N = RN.of(g); assert.ok(R.fair > 700, R.fair + ' roads'); assert.ok(kinks(N) < was * .4, was + ' kinks → ' + kinks(N)); assert.equal(N.nodes.length, old.nodes.length); assert.equal(RN.crossings(N).length, crossed); assert.equal(JSON.stringify(g.roads.filter((r) => r.track || r.bridge).map((r) => r.line)), tracks);
  assert.equal(V.relay().lost.length, 0); assert.equal(V.pack(), walked); const LA = g.city.activity.lamps; for (let i = 0; i < LA.length; i += 3) { const h = N.project([LA[i], LA[i + 1]], { max: 20 }); assert.ok(!h || h.d >= h.link.half - .1, 'no lamp in the road'); }
  // And a street can still be laid again, and that taken back.
  const id = R.ids.find((i, k) => !g.roads[k].bridge && !g.roads[k].track && g.roads[k].line.length > 12), S = R.stage({ roads: [id], seed: 3 }); if (S.ok) { const a = JSON.stringify(R.road(id).line); assert.ok(R.apply(S).ok); assert.notEqual(JSON.stringify(R.road(id).line), a); assert.ok(R.undo().ok); assert.equal(JSON.stringify(R.road(id).line), a); }
});
