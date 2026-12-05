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
