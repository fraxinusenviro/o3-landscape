/* node test/audio.test.js — the sound model: what is heard for a place, an hour, a surface and a vehicle's speed. */
const test = require('node:test'), assert = require('node:assert');
const A = require('../audio.js');
const env = (o) => Object.assign({ hour: 12, season: 'summer', wind: 0.3, cover: 0, alt: 0, speed: 0, trees: true, stream: 0, lake: 0, wet: 0 }, o);

test('birds sing by day, most at dawn, and not at night; crickets and owls take the night', () => {
  const dawn = A.ambience(env({ hour: 6 })), noon = A.ambience(env({ hour: 13 })), night = A.ambience(env({ hour: 1 }));
  assert.ok(dawn.birds > noon.birds && noon.birds > 0.05); assert.equal(night.birds, 0);
  assert.ok(night.crickets > 0.5 && noon.crickets === 0); assert.ok(night.owl > 0.9 && noon.owl === 0);
});
test('frogs call on spring evenings near wet ground only; no crickets in spring', () => {
  assert.ok(A.ambience(env({ hour: 22, season: 'spring', wet: 1 })).frogs > 0.5);
  assert.equal(A.ambience(env({ hour: 22, season: 'spring' })).frogs, 0); assert.equal(A.ambience(env({ hour: 22, season: 'autumn', wet: 1 })).frogs, 0);
  assert.equal(A.ambience(env({ hour: 23, season: 'spring' })).crickets, 0);
});
test('wind rises with the sky\'s wind, with height and with speed; ground sounds fade with height', () => {
  const calm = A.ambience(env({ wind: 0.1 })), windy = A.ambience(env({ wind: 0.9 })), up = A.ambience(env({ alt: 200, stream: 1 })), fast = A.ambience(env({ speed: 25 }));
  assert.ok(windy.wind > calm.wind && windy.leaves > calm.leaves); assert.ok(up.wind > A.ambience(env({})).wind && fast.wind > A.ambience(env({})).wind);
  assert.equal(up.stream, 0); assert.equal(up.birds, 0); assert.ok(A.ambience(env({ stream: 1 })).stream === 1);
  for (const e of [calm, windy, up, fast]) for (const k in e) assert.ok(e[k] >= 0 && e[k] <= 1, k + ' ' + e[k]);
});
test('nearness: at hand 1, beyond reach 0, nothing found 0', () => {
  assert.equal(A.nearness(0, 50), 1); assert.equal(A.nearness(50, 50), 0); assert.equal(A.nearness(null, 50), 0); assert.ok(A.nearness(10, 50) > A.nearness(30, 50));
});
test('what is underfoot: water first, then what is built, then the land', () => {
  const f = (o) => A.footSurface(Object.assign({ depth: -1, chan: false, road: 0, hard: 0, built: 0, wet: 0, ny: 1, trees: false }, o));
  assert.equal(f({ depth: 0.2, road: 1 }), 'water'); assert.equal(f({ chan: true }), 'water'); assert.equal(f({ road: 1 }), 'gravel'); assert.equal(f({ road: 1, hard: 1 }), 'hard');
  assert.equal(f({ biome: 'meadow', cls: 'meadow' }), 'grass'); assert.equal(f({ biome: 'marsh' }), 'mud'); assert.equal(f({ wet: 1, cls: 'forest' }), 'mud'); assert.equal(f({ cls: 'forest' }), 'litter');
  assert.equal(f({ biome: 'sandbeach', cls: 'coastal' }), 'sand'); assert.equal(f({ ny: 0.6 }), 'rock'); assert.equal(f({ trees: true }), 'litter'); assert.equal(f({}), 'grass');
  for (const k of ['grass', 'litter', 'gravel', 'hard', 'rock', 'sand', 'mud', 'water']) assert.ok(A.SURFACES[k].gain > 0, k);
});
test('an engine idles at rest, climbs through its gears and drops back at each change', () => {
  for (const id in A.ENGINES) {
    const E = A.ENGINES[id], rest = A.engine(id, 0, 0, false); assert.equal(rest.rpm, E.idle); assert.equal(rest.gear, 1); assert.ok(Math.abs(rest.fire - E.idle / 60 * E.cyl / 2) < 1e-9);
    let prev = rest, drops = 0; for (let s = 0.01; s <= 1; s += 0.01) { const e = A.engine(id, s, 0, false); assert.ok(e.rpm >= E.idle && e.rpm <= E.red); assert.ok(e.gear >= prev.gear); if (e.gear > prev.gear && e.rpm < prev.rpm) drops++; prev = e; }
    assert.equal(drops, 4, id); assert.equal(prev.gear, 5);
    assert.ok(A.engine(id, 0.3, 1, false).rpm > A.engine(id, 0.3, 0, false).rpm); assert.ok(A.engine(id, 0, 1, true).frac >= 0.9);
  }
  assert.ok(A.engine('atv', 0.5, 0, false).rpm > A.engine('classic', 0.5, 0, false).rpm);
  assert.equal(A.engine('nothing', 0, 0, false).rpm, A.ENGINES.pickup.idle);
});
test('a town hums by day and is quieter at night; its streets, people and freeway are heard near them only', () => {
  const at = (o) => A.cityscape({ urban: 1, hour: 12, alt: 0, cars: 1.5, people: 3, freeway: null, park: 0.2, ...o }), day = at({}), night = at({ hour: 2 });
  assert.ok(day.hum > night.hum && night.hum > 0.2 && night.night > 0 && day.night === 0); assert.equal(night.birds, 0);
  assert.equal(at({ urban: 0 }).hum, 0); assert.equal(at({ cars: 0 }).street, 0); assert.equal(at({ people: 0 }).walla, 0);
  assert.equal(day.freeway, 0); assert.ok(at({ freeway: 10 }).freeway > at({ freeway: 150 }).freeway); assert.equal(at({ freeway: 900 }).freeway, 0); assert.ok(at({ freeway: 900, on: true }).freeway > 0.9);
  assert.ok(at({ alt: 200 }).street === 0 && at({ alt: 200 }).hum > 0.5); assert.ok(at({ park: 1 }).birds > day.birds);
  for (const h of [0, 5, 6, 7, 12, 19, 21, 23.9]) { const c = at({ hour: h, people: 50, cars: 50 }); for (const k in c) assert.ok(c[k] >= 0 && c[k] <= 1, h + ' ' + k + ' ' + c[k]); }
});
test('things are heard from where they are: left and right, before and behind, coming and going', () => {
  const me = { x: 10, z: 10, yaw: 0, vx: 0, vz: 0 }; // yaw 0 looks along −z, so +x is to the right
  const [q] = A.around(me, [{ key: 1, x: 30, z: 10, vx: -10, vz: 0 }], 75, 5); assert.ok(q.pan > 0.8 && Math.abs(q.front) < 1e-9 && q.d === 20 && q.vr === -10 && q.key === 1);
  assert.ok(A.around(me, [{ x: 10, z: -10 }], 75, 5)[0].front === 1); assert.ok(A.around({ ...me, yaw: Math.PI }, [{ x: 30, z: 10 }], 75, 5)[0].pan < -0.8);
  const L = A.around(me, [40, 5, 200, 20].map((d) => ({ x: 10 + d, z: 10 })), 75, 2); assert.deepEqual(L.map((k) => k.d), [5, 20]);
  assert.ok(Math.abs(A.around(me, [{ x: 10.1, z: 10 }], 75, 5)[0].pan) < 0.1, 'what is at one\'s feet is not off to one side');
  assert.ok(A.doppler(-20) > 1 && A.doppler(20) < 1 && A.doppler(0) === 1); assert.ok(A.falloff(3, 5, 75) === 1 && A.falloff(20, 5, 75) > A.falloff(40, 5, 75) && A.falloff(80, 5, 75) === 0);
});
test('an engine is faded from one recording to the next at even power, and brought to the revs', () => {
  const at = [1000, 2000, 5000];
  for (let r = 500; r < 7000; r += 90) { const L = A.stems(r, at); assert.ok(L.length <= 2); assert.ok(Math.abs(L.reduce((a, [, g]) => a + g * g, 0) - 1) < 1e-9, r + ''); for (const [i, g, k] of L) assert.ok(at[i] && g >= 0 && k >= 0.5 && k <= 2); }
  assert.deepEqual(A.stems(1000, at), [[0, 1, 1]]); assert.deepEqual(A.stems(2000, at).map((q) => q[0]), [1]); assert.deepEqual(A.stems(900, [900]), [[0, 1, 1]]);
});
test('a knock sounds of what was hit, and harder for a harder one; every sound it names is in the bank', () => {
  const bank = require('../assets/sound/manifest.json'), id = (h) => A.struck(h).map((q) => q[0]);
  assert.deepEqual(id({ kind: 'person', speed: 5 }), ['hit/body']); assert.deepEqual(id({ kind: 'prop', name: 'bus shelter', speed: 5 }), ['hit/glass']); assert.deepEqual(id({ kind: 'prop', name: 'litter bin', speed: 5 }), ['hit/metal']);
  assert.ok(id({ kind: 'car', speed: 15 }).includes('hit/glass') && !id({ kind: 'car', speed: 2 }).includes('hit/glass'));
  assert.deepEqual(id({ kind: 'prop', speed: 5 }), ['hit/metal']); for (const kind of ['person', 'car', 'parked', 'wreck', 'bus', 'tram', 'lamp', 'prop', 'rail', 'tree', 'landed']) { const s = A.struck({ kind, speed: 3 }), f = A.struck({ kind, speed: 14 }); assert.ok(f[0][1] > s[0][1], kind); for (const [n, g] of f) assert.ok(bank[n] && g <= 1, n); }
});
