/* A made coast to be in (coastsea.js, coastplay.js, coastrock.js), and built on (island.js `shore`): the sea one wades, swims and floats in
 * is the one that is drawn, an arch is gone through and not into, and a town on a shore stands above its highest tide. */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../coast'), Tide = require('../coasttide'), Sea = require('../coastsea'), Play = require('../coastplay'), Rock = require('../coastrock'), I = require('../island'), T = require('../islandtravel'), City = require('../city'), PW = require('../procworld');
const names = ['', ...Object.keys(PW.BIOMES)], read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let kept = null; function shore() { if (kept) return kept; const R = C.shore('atlantic-sd4211'), made = C.region(R, names, 0, { live: true }), g = made.g; g.coast.live = true; const surface = T.surface(g, made.p), ctl = T.controller(surface, 0, 0); Rock.stand(surface, g); const P = Play.open({ g, surface, s: ctl.s, d: null, render: () => null, mode: (m) => ctl.mode(m) }); P.clock = 0; return kept = { R, g, surface, ctl, s: ctl.s, P }; }
const seaward = (R) => { const L = R.B.line, q = R.B.spans.filter((e) => e.kind !== 'pocket').sort((a, b) => b.len - a.len)[0]; return L[Math.round((q.a + q.b) / 2)]; };

test('the live sea stands where the tide rule says, late in a lagoon, and no wave is higher than its water allows', () => {
  const { g, P } = shore(), L = P.sea, c = g.coast; let wet = 0;
  for (const eta of [-.8, 0, .9]) { L.set(eta, 0); for (let k = 5; k < g.n * g.n; k += 997) { const x = (k % g.n) * g.cell - g.span / 2, z = ((k / g.n) | 0) * g.cell - g.span / 2, a = L.still(x, z), e = eta * c.att[k], b = e >= c.join[k] ? e : c.pond[k] > g.H[k] ? c.pond[k] : NaN; assert.ok(Object.is(a, b) || Math.abs(a - b) < 1e-6, k + ' at ' + eta); if (a > g.H[k]) wet++; } } assert.ok(wet > 800);
  L.set(.2, 0); for (let i = 0; i < 12; i++) L.tick(.5); let seen = 0; for (let k = 900; k < g.n * g.n; k += 613) { const x = (k % g.n) * g.cell - g.span / 2, z = ((k / g.n) | 0) * g.cell - g.span / 2, t = L.top(x, z); if (!t || !t.hs) continue; seen++; const d = .2 - g.H[k]; assert.ok(Math.abs(t.y - .2) < .8 * Math.max(.4, t.hs) + .01 && Number.isFinite(t.y)); if (d > .5 && d < 3) assert.ok(t.hs < .95 * d + .35, `${t.hs} m in ${d} m`); } assert.ok(seen > 300);
});

test('one wades in, swims, and comes out again; a truck stops at the edge', () => {
  const { R, surface, ctl, s, P } = shore(), p = seaward(R); P.boat(false); P.sea.set(0, 0); ctl.place(p.x - p.nx * 30, p.z - p.nz * 30, 5); assert.ok(ctl.mode('walk')); const yaw = Math.atan2(p.nx, -p.nz); let swam = 0, low = 9;
  for (let i = 0; i < 700 && swam < 40; i++) { s.yaw = yaw; ctl.tick({ forward: 1 }, .1); assert.ok(!s.message, s.message); if (s.swims) { swam++; const still = P.sea.still(s.x, s.z); assert.ok(still - surface.height(s.x, s.z) > 1.3); assert.ok(s.speed < 2.3, 'as fast as one swims'); } low = Math.min(low, s.y - Math.max(surface.height(s.x, s.z), (P.sea.top(s.x, s.z) || { y: -9 }).y)); } assert.ok(swam >= 40, 'out of one’s depth'); assert.ok(low > .2, 'the eye stays over the water');
  for (let i = 0; i < 900 && !(surface.height(s.x, s.z) > .6); i++) { s.yaw = yaw + Math.PI; ctl.tick({ forward: 1 }, .1); } assert.ok(surface.height(s.x, s.z) > .6 && !s.swims, 'ashore');
  s.vehicle = { half: [1, 2.4], eye: [0, 1.6, 0], wade: .5 }; ctl.place(p.x + p.nx * 90, p.z + p.nz * 90, 5); assert.ok(surface.sample(s.x, s.z).wadeDepth > 1); assert.equal(ctl.mode('drive'), false); assert.match(s.message, /Deep water/);
});

test('the boat floats, is steered, goes aground where there is not the water for it, and the tide takes it up', () => {
  const { R, surface, ctl, s, P } = shore(), p = seaward(R); P.sea.set(0, 0); ctl.place(p.x - p.nx * 20, p.z - p.nz * 20, 5); ctl.mode('walk'); assert.ok(P.boat(true)); const B = P.boarded; assert.ok(P.sea.still(B.x, B.z) - surface.height(B.x, B.z) > Play.DRAUGHT); const x = B.x, z = B.z;
  const go = (n, input) => { for (let i = 0; i < n; i++) { ctl.tick(input, .05); } }; B.yaw = Math.atan2(p.nx, -p.nz); go(110, { forward: 1 }); assert.ok(Math.hypot(B.x - x, B.z - z) > 18, 'it goes'); assert.ok(Math.hypot(s.x - B.x, s.z - B.z) < 1.2, 'and one goes with it'); const yaw = B.yaw; go(50, { side: 1, forward: .4 }); assert.ok(B.yaw > yaw + .3, 'D turns it right');
  B.yaw = Math.atan2(-p.nx, p.nz); let ground = false; for (let i = 0; i < 1600 && !ground; i++) { B.yaw = Math.atan2(-p.nx, p.nz); ctl.tick({ forward: 1 }, .05); ground = /Aground/.test(s.message); } assert.ok(ground, 'run up the beach'); const d = P.sea.still(B.x, B.z) - surface.height(B.x, B.z); assert.ok(d > .2 && d < 1.6); const bx = B.x, bz = B.z; go(120, { forward: -1 }); assert.ok(Math.hypot(B.x - bx, B.z - bz) > 2, 'and backed off it'); P.boat(false); assert.equal(s.ride, null); assert.ok(P.dory && !P.boarded);
  const m = Play.dory(); assert.ok(m.verts.every(Number.isFinite) && m.indices.length > 300 && m.indices.every((i) => i < m.verts.length / 13));
});

test('the wind raises the sea, more where it blows in from it', () => {
  const b = { height: 1.5, period: 9, from: 190 }, calm = Play.sea(b, { speed: 2, dir: 180 }), on = Play.sea(b, { speed: 13, dir: 200 }), off = Play.sea(b, { speed: 13, dir: 0 }); assert.ok(calm.height < on.height * .6 && off.height < on.height * .7); assert.ok(on.period > calm.period && Math.abs(on.from - 190) < 30);
  const { P, s } = shore(); P.hold = 'storm'; for (let i = 0; i < 1500; i++) P.frame(.1, 0); assert.ok(P.sea.wave.height > P.sea.g.coast.hs * 1.3, 'after two and a half minutes of storm'); assert.ok(P.weather.rain > .9 && P.sea.now.hs.every(Number.isFinite)); P.hold = 'fair'; assert.ok(s);
});

test('stacks, arches and caves stand where a cliff of rock meets the waves, and are the same every time', () => {
  const R = C.shore('granite-sd4'), L = C.rocks(R); assert.ok(L.length > 5 && L.length <= Rock.MOST); for (const k of ['stack', 'arch', 'cave']) assert.ok(L.some((e) => e.kind === k), k); assert.deepStrictEqual(Rock.sites(R), L);
  const a = L.find((e) => e.kind === 'arch'), S = Rock.shape(a), c = Math.sin(a.yaw), e = -Math.cos(a.yaw), at = (f, r, y) => S.d(a.x + f * c - r * e, y, a.z + f * e + r * c), y = a.foot + 1.2;
  for (let r = -S.R; r <= S.R; r += .5) assert.ok(at(S.hole.f, r, y) > .5, 'the way through is clear at ' + r); assert.ok(at(S.hole.f, 0, a.foot + S.hole.h + 2) < 0, 'and there is rock over it'); assert.ok(at(a.len * .85, 0, y) < 0 && at(1, 0, y) < 0, 'and on both sides');
  const way = (f) => { let hit = 0; for (let r = -12; r <= 12; r += .4) if (Rock.touch([a], a.x + f * c - r * e, a.z + f * e + r * c, 1, y)) hit++; return hit; }; assert.equal(way(S.hole.f), 0, 'a boat goes through'); assert.ok(way(a.len * .85) > 4, 'and not through the leg');
  const m = Rock.mesh(a, .9); assert.ok(m.count > 3000 && m.v.every(Number.isFinite)); let vol = 0, under = 0; for (let i = 0; i < m.v.length; i += 27) { const [A, B, D] = [0, 9, 18].map((o) => [m.v[i + o], m.v[i + o + 1], m.v[i + o + 2]]); vol += (A[0] * (B[1] * D[2] - B[2] * D[1]) - A[1] * (B[0] * D[2] - B[2] * D[0]) + A[2] * (B[0] * D[1] - B[1] * D[0])) / 6; if (m.v[i + 4] < -.5) under++; } assert.ok(vol > 200, 'its faces look outward'); assert.ok(under > 20, 'there is rock overhead');
});

test('a shore in an island’s settings: kept in its id, its roads and homes dry, above the highest tide', () => {
  const code = C.drawn(5, ['barrier']); assert.match(code, C.SHORE); assert.equal(C.drawn(5, ['barrier']), code); const o = I.settings({ ...I.NEW, shore: code }); assert.equal(o.shore, code); assert.deepStrictEqual(I.decode(I.encode(o)).shore, code); assert.equal(I.settings({ ...I.NEW, shore: 'nowhere' }).shore, undefined); assert.ok(!('shore' in I.settings(I.NEW)), 'an island without one says nothing of it');
  const g = I.generate({ seed: 5, size: 1000, relief: 40, forest: 50, island: o }), at = (x, z) => Math.round((z + g.span / 2) / g.cell) * g.n + Math.round((x + g.span / 2) / g.cell), R = C.shore(code); assert.ok(Math.abs(g.coast.level - R.T.hat) < 1e-9); assert.ok(g.buildings.length > 20); for (const b of g.buildings) assert.ok(!g.sea[at(b.x, b.z)] && g.H[at(b.x, b.z)] > 0);
  for (const r of g.roads) for (let i = 1; i < r.line.length; i++) assert.ok(Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1]) < g.span * .4, 'no road goes off one side of the map and on at the other');
  assert.ok(g.biome.every((b) => b < I.names.length) && g.sea.some(Boolean) && Number.isFinite(g.top));
});

test('the games are given one only when it is asked for', () => {
  const D = require('../games/deadfall/world.js'), PC = require('../games/pigeoncity/pigeon.js'), rnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647); assert.equal(D.params(I, City, 7).island.shore, undefined); assert.match(D.params(I, City, 7, C.drawn(7)).island.shore, C.SHORE); assert.equal(PC.dream(I, City, rnd(9)).island.shore, undefined); const p = PC.dream(I, City, rnd(9), C); assert.match(p.island.shore, C.SHORE); assert.equal(p.island.city.setting, 'coastal');
  assert.equal(Play.of({ coast: {} }, null), true); assert.equal(Play.of({ coast: {} }, {}), false); assert.equal(Play.of({ coast: {} }, { sea: true }), true); assert.equal(Play.of({}, { sea: true }), false);
  for (const f of ['games/pigeoncity/index.html', 'games/deadfall/index.html']) for (const s of ['coast.js', 'coastrock.js', 'coastsea.js', 'coastplay.js', 'weather.js']) assert.ok(read(f).includes(`src="${s}"`), f + ' ' + s); assert.ok(read('islandworker.js').includes("'coastrock.js'"));
});

test('every script that is shipped can be read by a browser', () => {
  const root = path.join(__dirname, '..'), vm = require('node:vm'), dirs = ['', ...fs.readdirSync(path.join(root, 'games'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => 'games/' + e.name), 'games']; let n = 0;
  for (const d of dirs) for (const f of fs.readdirSync(path.join(root, d)).filter((q) => q.endsWith('.js'))) { const src = read(path.join(d, f)); if (/^\s*(import|export)\s/m.test(src)) continue; assert.doesNotThrow(() => new vm.Script(src, { filename: path.join(d, f) })); n++; } assert.ok(n > 100, n + ' scripts');
});
