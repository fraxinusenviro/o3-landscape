/* A planet's star system (starsystem.js): the home planet's neighbours, worked out from its settings. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js'), SYS = require('../starsystem.js');

test('the same planet always has the same system, and is in it unchanged', () => {
  for (const seed of [1, 42, 777, 123456]) for (const temp of [-1, 0, 0.6]) {
    const home = { seed, radius: 25000, temp, sea: 0.3, roads: 1 }, a = SYS.systemOf(home), b = SYS.systemOf(home);
    assert.deepEqual(a, b); assert.ok(a.planets.length >= 3 && a.planets.length <= 6);
    const h = a.planets[a.home]; assert.ok(h.home); assert.deepEqual(h.p, PL.normalize(home)); assert.equal(a.planets.filter((q) => q.home).length, 1);
    assert.equal(a.key, 'sys:' + PL.paramKey(home));
  }
});

test('the neighbours are planets planet.js can make, each its own, and do not depend on the home\'s climate', () => {
  const warm = SYS.systemOf({ seed: 42, temp: 1 }), cold = SYS.systemOf({ seed: 42, temp: -1 });
  assert.equal(warm.home, 0); assert.equal(cold.home, cold.planets.length - 1);
  for (const s of [warm, cold]) { const seeds = new Set(s.planets.map((q) => q.p.seed)); assert.equal(seeds.size, s.planets.length);
    for (const q of s.planets) { assert.deepEqual(q.p, PL.normalize(q.p)); assert.ok(q.name); } }
  for (let i = 1; i < warm.planets.length - 1; i++) assert.deepEqual(warm.planets[i].p, cold.planets[i].p);
  const far = warm.planets[warm.planets.length - 1]; assert.ok(far.p.temp < 0, 'the outermost is cold: ' + far.p.temp);
});

test('the rings are wide apart, clear of the star, and nobody\'s sky reaches a neighbour', () => {
  for (let seed = 1; seed < 400; seed += 7) { const s = SYS.systemOf({ seed }), B = SYS.bodies(s, 0);
    assert.equal(B[0].index, -1); assert.ok(B[0].star);
    for (let i = 0; i < s.planets.length; i++) { const q = s.planets[i]; assert.ok(q.ring > SYS.STAR_RADIUS * 10);
      assert.ok(Math.abs(Math.hypot(...SYS.place(s, i, 0)) - q.ring) < 1); assert.ok(Math.abs(Math.hypot(...SYS.place(s, i, 5000)) - q.ring) < 1);
      if (i) assert.ok(q.ring - s.planets[i - 1].ring > 2 * 12 * 100000 * 1.1, 'rings ' + (i - 1) + ' and ' + i + ' of seed ' + seed); }
  }
});

test('daylight comes from the star, and the neighbours are listed nearest first', () => {
  const s = SYS.systemOf({ seed: 9 }), q = SYS.place(s, 1, 0), d = SYS.sunFrom(s, 1, 0);
  assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9); assert.ok(d[0] * q[0] + d[1] * q[1] + d[2] * q[2] < 0);
  const n = SYS.neighbours(s, 1, 0); assert.equal(n.length, s.planets.length - 1); for (let i = 1; i < n.length; i++) assert.ok(n[i].distance >= n[i - 1].distance);
  const year = s.planets.map((p) => p.year); for (let i = 1; i < year.length; i++) assert.ok(year[i] > year[i - 1]);
});
