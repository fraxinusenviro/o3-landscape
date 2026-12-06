'use strict';
const test = require('node:test'), assert = require('node:assert');
const Z = require('../games/zombieridge/zombie.js');
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
test('waves grow, runners come from wave 2 and brutes from wave 3, and all speed up a little', () => {
  const c = (n) => Z.waveOf(n).reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
  assert.deepStrictEqual(c(1), { walker: 8 }); assert.ok(c(2).runner >= 1 && !c(2).brute); assert.ok(c(3).brute === 1);
  assert.ok(Z.waveOf(5).length > Z.waveOf(4).length); assert.ok(Z.waveOf(99).length <= 60);
  assert.ok(Z.speedIn('walker', 5) > Z.speedIn('walker', 1)); assert.ok(Z.speedIn('walker', 99) <= Z.KINDS.walker.speed * 1.4 + 1e-9);
});
test('a wave rises on a ring round the player, inside the square, and not where it is not allowed', () => {
  const zs = Z.spawn(Z.waveOf(6), { x: 400, z: 0 }, { minR: 45, maxR: 95, hx: 470, hz: 470, ok: (x, z) => z < 20 }, rnd(3));
  assert.strictEqual(zs.length, Z.waveOf(6).length);
  for (const z of zs) { const d = Math.hypot(z.x - 400, z.z); assert.ok(Math.abs(z.x) <= 470 && Math.abs(z.z) <= 470); assert.ok(z.z < 20 && d >= 45 - 1e-6 && d <= 95 + 1e-6, 'at ' + z.x + ',' + z.z); assert.strictEqual(z.hp, Z.KINDS[z.kind].hp); }
});
test('the dead walk to the player, stop at arm\'s reach, and do not stand inside each other', () => {
  const p = { x: 0, z: 0 }, a = { kind: 'walker', x: 30, z: 0, alive: true }, b = { kind: 'walker', x: 30, z: 0.1, alive: true }, all = [a, b]; let touch = false;
  for (let i = 0; i < 60 * 30; i++) { touch = Z.step(a, p, 1 / 60, all, 2.1) || touch; Z.step(b, p, 1 / 60, all, 2.1); }
  assert.ok(touch); const d = Math.hypot(a.x, a.z); assert.ok(d <= Z.REACH + 0.42 + 1e-6 && d > 1.2, 'stops at reach: ' + d);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.7, 'apart');
  const slow = { kind: 'walker', x: 30, z: 0, alive: true }, fast = { kind: 'walker', x: 30, z: 0, alive: true }; Z.step(slow, p, 1, [], 2, 0.5); Z.step(fast, p, 1, [], 2, 1); assert.ok(slow.x > fast.x);
});
test('a shot hits the nearest of the dead in line, tells a head shot, and misses over or beside', () => {
  const zs = [{ kind: 'walker', x: 0, z: -20, alive: true }, { kind: 'brute', x: 0, z: -40, alive: true }, { kind: 'walker', x: 0, z: -10, alive: false }], base = () => 0;
  let h = Z.rayHit([0, 1.0, 0], [0, 0, -1], zs, base); assert.strictEqual(h.index, 0); assert.ok(Math.abs(h.t - (20 - 0.42)) < 1e-6 && !h.head);
  h = Z.rayHit([0, 1.7, 0], [0, 0, -1], zs, base); assert.ok(h.index === 0 && h.head, 'head');
  h = Z.rayHit([0, 2.2, 0], [0, 0, -1], zs, base); assert.strictEqual(h.index, 1, 'over the walker, into the brute');
  assert.strictEqual(Z.rayHit([0, 3, 0], [0, 0, -1], zs, base), null); assert.strictEqual(Z.rayHit([2, 1, 0], [0, 0, -1], zs, base), null);
  assert.strictEqual(Z.rayHit([0, 1, 0], [0, 0, 1], zs, base), null, 'behind');
  assert.ok(Z.blocked([0, 1, 0], [0, 0, -1], 20, (x, z) => (z < -8 && z > -12 ? 5 : 0))); assert.ok(!Z.blocked([0, 1, 0], [0, 0, -1], 20, () => 0));
});
test('the gun: twelve rounds, a cycle time, a reload; hits, head shots, points, hurt and the wave bonus', () => {
  const g = Z.newGame(); assert.ok(Z.canFire(g, 0)); Z.fire(g, 0); assert.ok(!Z.canFire(g, 0.05) && Z.canFire(g, 0.2));
  for (let i = 1; i < 12; i++) Z.fire(g, i); assert.strictEqual(g.ammo, 0); assert.ok(g.reloadT > 0 && !Z.canFire(g, 99));
  Z.tick(g, 1); assert.strictEqual(g.ammo, 0); Z.tick(g, 0.5); assert.strictEqual(g.ammo, 12); assert.ok(Z.canFire(g, 99));
  Z.reload(g); assert.strictEqual(g.reloadT, 0, 'a full magazine is not reloaded'); Z.fire(g, 100); Z.reload(g); assert.ok(g.reloadT > 0);
  const w = { kind: 'walker', hp: 3, alive: true }; assert.deepStrictEqual(Z.hit(g, w, false), { killed: false, points: 0 }); Z.hit(g, w, false); assert.deepStrictEqual(Z.hit(g, w, false), { killed: true, points: 50 });
  const r = { kind: 'runner', hp: 2, alive: true }; assert.deepStrictEqual(Z.hit(g, r, true), { killed: true, points: 120 }); assert.ok(!r.alive && g.kills === 2 && g.heads === 1 && g.score === 170);
  assert.ok(!Z.hurt(g, 24, 1)); assert.strictEqual(g.health, 76); g.wave = 2; Z.clearWave(g); assert.deepStrictEqual([g.health, g.score], [100, 670]);
  assert.ok(Z.hurt(g, 1000, 1)); assert.strictEqual(Z.accuracy(g), Math.round(100 * 4 / 13));
});
test('the radar is north up and puts the far ones on the rim; the incoming list groups by distance', () => {
  const p = { x: 10, z: 10 }, zs = [{ kind: 'walker', x: 10, z: -40, alive: true }, { kind: 'runner', x: 60, z: 10, alive: true }, { kind: 'brute', x: 10, z: 310, alive: true }, { kind: 'walker', x: 0, z: 0, alive: false }, { kind: 'walker', x: 10, z: 80, alive: true }];
  const d = Z.radarDots(zs, p, 125); assert.strictEqual(d.length, 4);
  assert.ok(Math.abs(d[0].x) < 1e-9 && Math.abs(d[0].y + 0.4) < 1e-9 && !d[0].far, 'north of you is up');
  assert.ok(Math.abs(d[1].x - 0.4) < 1e-9 && Math.abs(d[1].y) < 1e-9, 'east is right'); assert.ok(d[2].far && Math.abs(d[2].y - 1) < 1e-9, 'beyond the range: on the rim, to the south');
  assert.deepStrictEqual(Z.incoming(zs, p), [{ n: 2, from: 50, to: 50, run: true }, { n: 1, from: 70, to: 70, run: false }, { n: 1, from: 300, to: 300, run: false }]);
  assert.deepStrictEqual(Z.incoming([], p), []);
});
