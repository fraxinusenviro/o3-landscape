/* 4.7: fire (fire.js): what catches, how it spreads with the wind, what puts it out, and who comes. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), F = require('../fire.js');
const rng = (s = 7) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const run = (X, s, env = {}, dt = .1) => { const ev = []; for (let t = 0; t < s; t += dt) ev.push(...X.step(dt, env)); return ev; };
const row = (n, gap, kind = 'pallets') => { const L = []; for (let i = -n; i <= n; i++) if (i) L.push({ x: i * gap, y: 0, z: 0, kind, key: kind + i }); return (x, z, r) => L.filter((q) => Math.hypot(q.x - x, q.z - z) < r); };

test('what burns and what does not', () => {
  for (const k of ['bin', 'wheelies', 'dumpster', 'pallets', 'lumber', 'fence', 'bags', 'junkpile', 'tires', 'car', 'grass', 'bench']) assert.ok(F.FUEL[F.fuelOf(k)], k);
  for (const k of ['hydrant', 'sign', 'bollards', 'goat', 'mail', 'cabinet', undefined]) assert.equal(F.fuelOf(k), null, String(k));
  for (const k of Object.values(F.KIND)) assert.ok(F.FUEL[k], k); const X = F.create({ rnd: rng() }); assert.equal(X.ignite({ x: 0, z: 0, kind: 'hydrant' }), null);
});
test('a fire grows, eats what it has, glows, goes out and leaves a scar; it does not burn twice', () => {
  const X = F.create({ rnd: rng() }), f = X.ignite({ x: 1, y: 2, z: 3, kind: 'bin', key: 'b' }); assert.ok(f && f.state === 'burning' && f.fuel === 1); assert.equal(X.ignite({ x: 1, z: 3, kind: 'bin', key: 'b' }), null, 'it is burning already');
  run(X, 6); assert.ok(f.heat > .5 && f.fuel < 1 && X.burning === 1); const ev = run(X, 60); assert.deepEqual(ev.map((e) => e.type), ['burnt', 'out']); assert.equal(f.state, 'out'); assert.equal(X.burning, 0);
  assert.equal(X.scars.length, 1); assert.ok(X.scars[0].whole && X.scars[0].x === 1 && X.scars[0].y === 2); assert.equal(X.ignite({ x: 1, z: 3, kind: 'bin', key: 'b' }), null, 'nothing left to burn');
  const big = F.create({ rnd: rng() }), d = big.ignite({ x: 0, z: 0, kind: 'dumpster' }); let t = 0; while (d.state === 'burning' && t < 300) { big.step(.1); t += .1; } assert.ok(t > 50, 'a dumpster burns longer than a bin: ' + t);
});
test('it spreads to what stands near, sooner to what is nearer, and not across a gap', () => {
  const time = (gap) => { const X = F.create({ rnd: rng() }); X.ignite({ x: 0, z: 0, kind: 'pallets', key: 'p0' }); const fuels = row(1, gap); for (let t = 0; t < 120; t += .1) if (X.step(.1, { fuels }).some((e) => e.type === 'spread')) return t; return Infinity; };
  const a = time(1.6), b = time(3.2), c = time(12); assert.ok(a > 1.5 && a < 20, 'the next stack catches in ' + a); assert.ok(b > a, b + ' > ' + a); assert.equal(c, Infinity, 'twelve metres is a firebreak');
});
test('the wind carries it: what is down the wind catches first, and a spark can land ahead', () => {
  const X = F.create({ rnd: rng() }); X.ignite({ x: 0, z: 0, kind: 'pallets', key: 'p0' }); const got = run(X, 40, { fuels: row(1, 3.4), wind: [9, 0] }).filter((e) => e.type === 'spread').map((e) => e.fire.x);
  assert.equal(got[0], 3.4, 'east first, with a wind to the east'); const still = F.create({ rnd: rng() }); still.ignite({ x: 0, z: 0, kind: 'pallets', key: 'p0' }); const t = (Y, env) => { for (let s = 0; s < 200; s += .1) if (Y.step(.1, env).length) return s; };
  const calm = t(still, { fuels: row(1, 3.4) }), W2 = F.create({ rnd: rng() }); W2.ignite({ x: 0, z: 0, kind: 'pallets', key: 'p0' }); assert.ok(t(W2, { fuels: row(1, 3.4), wind: [9, 0] }) < calm, 'and sooner than in still air');
  let spots = 0; for (let s = 1; s < 30; s++) { const Y = F.create({ rnd: rng(s) }); Y.ignite({ x: 0, z: 0, kind: 'lumber', key: 'l' }); const far = [{ x: 14, y: 0, z: 0, kind: 'grass', key: 'g' }]; if (run(Y, 50, { wind: [12, 0], fuels: (x, z, r) => far.filter((q) => Math.hypot(q.x - x, q.z - z) < r + 6) }).some((e) => e.type === 'spot' && e.fire.key === 'g')) spots++; }
  assert.ok(spots > 2, 'sparks land ahead in a gale: ' + spots); const none = F.create({ rnd: rng() }); none.ignite({ x: 0, z: 0, kind: 'lumber', key: 'l' }); assert.ok(!run(none, 50, { wind: [1, 0], fuels: () => [{ x: 14, y: 0, z: 0, kind: 'grass', key: 'g' }] }).some((e) => e.type === 'spot'), 'and not in a breeze');
});
test('rain holds it down, wet things do not take, and a downpour puts a small fire out', () => {
  const dry = F.create({ rnd: rng() }), wet = F.create({ rnd: rng() }), a = dry.ignite({ x: 0, z: 0, kind: 'fence' }), b = wet.ignite({ x: 0, z: 0, kind: 'fence' }); run(dry, 8); const ev = run(wet, 8, { rain: .5 }); assert.ok(b.heat < a.heat * .8, b.heat + ' < ' + a.heat);
  const c = F.create({ rnd: rng() }), g = c.ignite({ x: 0, z: 0, kind: 'grass' }); const out = run(c, 30, { rain: 1 }); assert.ok(out.some((e) => e.type === 'doused' && e.by === 'rain')); assert.ok(g.fuel > 0 && g.state !== 'burning'); assert.ok(!c.scars[0].whole);
  let took = 0; for (let s = 1; s <= 40; s++) if (F.create({ rnd: rng(s) }).ignite({ x: 0, z: 0, kind: 'grass' }, { wet: 1 })) took++; assert.equal(took, 0, 'soaked grass does not light'); assert.ok(F.create({ rnd: rng() }).ignite({ x: 0, z: 0, kind: 'grass' }, { wet: 1, sure: true }), 'unless it is made to');
  const time = (env) => { const X = F.create({ rnd: rng() }); X.ignite({ x: 0, z: 0, kind: 'pallets', key: 'p0' }); const fuels = row(1, 2.4); for (let t = 0; t < 300; t += .1) if (X.step(.1, { ...env, fuels }).some((e) => e.type === 'spread')) return t; return Infinity; }; assert.ok(time({ rain: .6, wet: 1 }) > time({}) * 2, 'and it spreads far more slowly in the wet');
});
test('a jet of water puts it out at once, and what is left can burn again', () => {
  const X = F.create({ rnd: rng() }), f = X.ignite({ x: 0, z: 0, kind: 'dumpster', key: 'd' }); run(X, 10); assert.ok(f.heat > .8); const ev = run(X, 8, { jets: [{ x: 3, z: 0, r: 6 }] }); assert.ok(ev.some((e) => e.type === 'doused' && e.by === 'water')); assert.ok(f.fuel > .5);
  const far = F.create({ rnd: rng() }), h = far.ignite({ x: 0, z: 0, kind: 'dumpster' }); run(far, 10); run(far, 8, { jets: [{ x: 30, z: 0, r: 6 }] }); assert.equal(h.state, 'burning', 'a jet down the street does nothing');
  run(X, 40); const again = X.ignite({ x: 0, z: 0, kind: 'dumpster', key: 'd' }); assert.ok(again && again.fuel === f.fuel, 'it takes up where it was');
});
test('heat: it burns whoever stands in it, pushes them out, and lights the street', () => {
  const X = F.create({ rnd: rng() }); X.ignite({ x: 0, y: 1, z: 0, kind: 'car' }); run(X, 10); const In = X.heatAt(.5, 0), by = X.heatAt(3, 0), off = X.heatAt(12, 0);
  assert.ok(In.heat > 1 && In.nx > .99, 'out is away from it'); assert.ok(by.heat > 0 && by.heat < In.heat); assert.equal(off.heat, 0);
  const L = X.lights(4, 0, 3); assert.equal(L.length, 12); assert.ok(L[3] > 1 && L[0] === 0 && L[1] > 1 && L[7] === 0);
  X.ignite({ x: 100, z: 0, kind: 'bin' }); run(X, 5); const M = X.lights(99, 0, 3); assert.equal(M[0], 100, 'the nearer one first'); assert.equal(X.near(0, 0, 5).length, 1);
});
test('somebody reports it: a crew comes, puts out one after another, and goes', () => {
  const X = F.create({ rnd: rng() }), base = { x: 140, z: 0 }; for (let i = 0; i < 3; i++) X.ignite({ x: i * 20, z: 0, kind: 'tires', key: 't' + i }); const ev = run(X, 8, { base }); assert.equal(X.crew, null, 'not at once'); assert.equal(ev.length, 0);
  const types = run(X, 120, { base }).map((e) => e.type); assert.deepEqual(types.filter((t) => ['call', 'here', 'away'].includes(t)), ['call', 'here', 'away']); assert.equal(types.filter((t) => t === 'doused').length, 3); assert.ok(types.indexOf('here') < types.indexOf('doused'));
  assert.equal(X.burning, 0); assert.ok(X.fires.every((f) => f.fuel > 0), 'they got there in time'); run(X, 20, { base }); assert.equal(X.crew, null, 'and they are gone');
  const alone = F.create({ rnd: rng() }); alone.ignite({ x: 0, z: 0, kind: 'tires' }); assert.ok(!run(alone, 60).some((e) => e.type === 'call'), 'nobody comes where there is nobody to come');
});
test('no more at once than it is told, and nothing is kept for ever', () => {
  const X = F.create({ rnd: rng(), most: 4 }); let n = 0; for (let i = 0; i < 10; i++) if (X.ignite({ x: i * 50, z: 0, kind: 'bin', key: 'b' + i })) n++; assert.equal(n, 4); run(X, 200); assert.equal(X.fires.length, 0); assert.equal(X.scars.length, 4); X.clear(); assert.equal(X.scars.length, 0);
});
