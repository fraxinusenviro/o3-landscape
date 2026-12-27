/* node --test test/pigeonmayhem.test.js — Pigeon City's fists and powers (3.0): games/pigeoncity/mayhem.js, and the blow in cityphysics.js. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const P = require('../cityphysics.js'), CZ = require('../citizens.js'); global.OzoneHands = require('../hands.js'); const M = require('../games/pigeoncity/mayhem.js'), SH = require('../games/pigeoncity/shapes.js');
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function world(o = {}) { const blows = [], q = { movers: [], rnd: seeded(7), s: { x: 0, z: 0, y: 1.7, yaw: 0, orbit: 0, mode: 'walk', speed: 0, pitch: 0, seeWalker: true }, render: { strike: (b) => { blows.push(b); return []; }, loose: { bodies: [] }, air: {} }, y: () => 0, free: () => true, foes: () => [], fell() {}, whisk() {}, repel() {}, note() {}, pay() {}, push() {}, land: (x, z) => ({ x, z }), move() {}, near: () => null, give() {}, shown() {}, ...o }; return { q, blows, X: M.create(q), me: { x: 0, z: 0, up: 0, mode: 'walk', yaw: 0 } }; }
const car = (x, z) => ({ kind: 'car', x, y: 0, z, h: 0, ref: x + ',' + z, variant: 1 }), person = (x, z) => ({ kind: 'person', x, y: 0, z, h: 0, ref: 'p' + x + ',' + z, variant: 1 });

test('a blow reaches what is before it and not what is behind; the heavier, the less far', () => {
  const r = P.burst({ x: 0, z: 0, y: 0, r: 2, aim: 0, arc: .9, v: 8, up: 2, m: 110 }, [person(0, -1), person(0, 1)], [], seeded(3)); assert.deepEqual(r.remove, ['p0,-1']); assert.equal(r.spawn.length, 1); assert.ok(r.spawn[0].v[2] < -2 && r.spawn[0].v[1] > 0); assert.equal(r.hits[0].kind, 'person');
  const all = P.burst({ x: 0, z: 0, y: 0, r: 6, v: 14, up: 5, m: 1300 }, [car(4, 0), person(-4, 0)], [], seeded(3)); assert.equal(all.spawn.length, 2); assert.ok(all.spawn[0].v[0] > 0 && all.spawn[1].v[0] < 0, 'outward'); const small = P.burst({ x: 0, z: 0, y: 0, r: 6, v: 14, up: 5, m: 110 }, [car(4, 0)], [], seeded(3)); assert.ok(!small.spawn.length || small.spawn[0].v[0] < all.spawn[0].v[0]);
  const pull = P.burst({ x: 0, z: 0, y: 0, r: 8, v: 9, up: 1, m: 1500, pull: true }, [car(5, 0)], [], seeded(3)); assert.ok(pull.spawn[0].v[0] < 0, 'inward'); assert.equal(P.burst({ x: 0, z: 0, y: 0, r: 8, v: 9, m: 1500, only: () => false }, [car(5, 0)], [], seeded(3)).spawn.length, 0);
});
test('with less weight in the world, what is thrown stays up longer', () => {
  const up = (g) => { const b = P.rigid('car', 0, 5, 0, 0, {}); b.v = [0, 6, 0]; b.w = [0, 0, 0]; const env = { ground: () => 0, g }; let top = 0; for (let i = 0; i < 60; i++) { P.step(b, 1 / 60, env); top = Math.max(top, b.c[1]); } return top; }; assert.ok(up(1.6) > up(undefined) + 1);
});
test('one, two, and the big one; after a pause it begins again', () => { assert.equal(M.combo(0, .3, 0), 1); assert.equal(M.combo(0, .3, 1), 2); assert.equal(M.combo(0, .3, 2), 0); assert.equal(M.combo(0, 9, 1), 0); assert.ok(M.BLOW[2].v > M.BLOW[0].v); });
test('a punch lands once, ahead; at a run it is a kick; the figure is held, and let go of', () => {
  const { q, blows, X, me } = world(); X.punch(); let held = 0; for (let i = 0; i < 30; i++) { X.tick(1 / 60, me); if (q.s.fist) { held++; assert.equal(q.s.fist.length, 28); assert.ok(q.s.fist.every(Number.isFinite)); assert.equal(q.s.fist[19], 2, 'planted'); } } assert.ok(held > 10); assert.equal(blows.length, 1); assert.equal(blows[0].v, M.BLOW[0].v); assert.equal(blows[0].aim, 0);
  for (let i = 0; i < 600; i++) X.tick(1 / 60, me); assert.equal(q.s.fist, null, 'the guard comes down'); q.s.speed = 7; X.punch(); for (let i = 0; i < 40; i++) X.tick(1 / 60, me); assert.equal(blows.length, 2); assert.equal(blows[1].v, M.KICK.v);
});
test('every pose is a whole one, and a step between two of them lies between them', () => {
  for (const a in M.HOLD) for (const b in M.HOLD) { const x = M.hold(new Float32Array(28), a, b, 0, true), y = M.hold(new Float32Array(28), a, b, 1, true), m = M.hold(new Float32Array(28), a, b, .5, true); for (let i = 0; i < 28; i++) assert.ok(Number.isFinite(m[i]) && Math.abs(m[i] - (x[i] + y[i]) / 2) < 1e-5, a + b + i); } assert.match(CZ.GLSL, /uHold\[0\]\.w>1\.5/);
});
test('each power costs its charge, does something, ends, and leaves nothing behind', () => {
  assert.equal(M.POWERS.length, 6); assert.equal(new Set(M.POWERS.map((p) => p.id)).size, 6);
  for (const p of M.POWERS) { const { q, blows, X, me } = world(); X.charge = 0; assert.equal(X.cast(p.id), false, p.id + ' without charge'); assert.equal(X.run.length, 0); X.charge = 1; assert.equal(X.cast(p.id), true, p.id); assert.ok(Math.abs(X.charge - (1 - M.COST)) < 1e-9);
    let most = 0; for (let i = 0; i < 60 * 45 && X.run.length; i++) { X.tick(1 / 60, me); most = Math.max(most, q.movers.length); for (const m of q.movers) assert.ok(Number.isFinite(m.x + m.y + m.z), p.id); } assert.equal(X.run.length, 0, p.id + ' ends'); assert.equal(q.movers.length, 0, p.id + ' tidies up'); assert.ok(blows.length > 0, p.id); if (p.id !== 'moon') assert.ok(most > 0, p.id); assert.equal(q.render.air.g, undefined, 'weight is back'); }
});
test('the button gives any of them, each as likely as the next, and never the same twice running', () => {
  const n = {}, N = 6000; let k = 0; for (let i = 0; i < N; i++) { const p = M.draw(() => (i + .5) / N); n[p.id] = (n[p.id] || 0) + 1; } assert.deepEqual(M.POWERS.map((p) => n[p.id]), Array(6).fill(N / 6)); assert.equal(M.draw(() => .5, M.POWERS.map((p) => p.id)), null); assert.ok(M.draw(() => 1));
  const { X, me } = world(), seen = new Set(); let was = null; for (let i = 0; i < 80; i++) { X.charge = M.COST - .01; assert.equal(X.cast(), false, 'not charged'); X.charge = 1; assert.equal(X.cast(), true); const id = X.run[X.run.length - 1].id; assert.notEqual(id, was); was = id; seen.add(id); k++; X.tick(1 / 60, me); X.reset(); } assert.equal(seen.size, 6, [...seen].join()); assert.equal(k, 80);
  X.charge = 1; X.cast('moon'); X.charge = 1; assert.ok(X.cast()); assert.equal(new Set(X.run.map((e) => e.id)).size, 2, 'not one that is still going on'); X.reset(); assert.equal(X.key({ code: 'KeyT' }), false); X.charge = 1; assert.equal(X.key({ code: 'KeyC' }), true); assert.equal(X.run.length, 1); X.reset();
});
test('put away in the middle, everything goes; the charge comes back, faster in free play', () => {
  const { q, X, me } = world(); X.charge = 1; X.cast('twister'); for (let i = 0; i < 60; i++) X.tick(1 / 60, me); X.reset(); assert.equal(q.movers.length, 0); assert.equal(X.run.length, 0); assert.ok(M.refill(true, 1) > M.refill(false, 1)); X.charge = 0; for (let i = 0; i < 60 * 300; i++) X.tick(1 / 60, me); assert.equal(X.charge, 1);
});
test('the twister keeps to where one can walk', () => {
  const { q, X, me } = world({ free: (x) => Math.abs(x) < 9 }); X.charge = 1; X.cast('twister'); let out = 0, n = 0; for (let i = 0; i < 60 * 20 && X.run.length; i++) { X.tick(1 / 60, me); if (q.movers[0]) { n++; if (Math.abs(q.movers[0].x) > 12) out++; } } assert.ok(n > 300 && out < n * .15, out + ' of ' + n);
});
test('the wardens and the Order: they walk, reach and fall, each in its own way', () => {
  for (const [make, all] of [[(s, a) => SH.warden(s, a), true], [(s, a) => SH.zealot('initiate', s, a), false]]) { // (the Order's plain figure, for a page without its models, has one)
    const L = [make(0), make(1), make(-1), make(0, 'down'), make(0, 'reach'), make(1, 'reach')]; for (const m of L) { assert.ok(m.verts.length && m.verts.every(Number.isFinite)); assert.ok(m.indices.every((i) => i < m.verts.length / 13)); } const s = L.map((m) => Array.from(m.verts).join()); if (all) assert.equal(new Set(s).size, L.length); }
});
test('the page has them all, and the worker keeps them', () => { const page = read('games/pigeoncity/index.html'), sw = read('sw.js'); for (const f of ['mayhem.js', 'pets.js']) { assert.ok(page.includes(f), f); assert.ok(sw.includes('games/pigeoncity/' + f), f); } assert.ok(page.includes('beastmodels.js') && sw.includes('beastmodels.js')); for (const f of ['index.html', 'games/deadfall/index.html']) assert.ok(read(f).includes('beastmodels.js'), f); });
