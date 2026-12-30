'use strict';
// explore.js: any ground written as a region the Island renderer opens. The square's own heights exactly, country carried on
// beyond it, water as lakes, forest from the canopy; a site packed for the handover; things set down and turned.
const test = require('node:test'), assert = require('node:assert');
const X = require('../explore.js'), T = require('../islandtravel.js'), PW = require('../procworld.js');
const names = ['', ...Object.keys(PW.BIOMES)];
const hill = (x, z) => 40 + 8 * Math.sin(x / 60) + 5 * Math.cos(z / 45);
const square = (o) => ({ width: 500, depth: 500, height: hill, water: null, canopy: (x) => (x < 0 ? 12 : 0), sea: null, seed: 5, biomes: names, ...o });

test('the square is the ground it was given, to the centimetre, and the country joins it without a step', () => {
  const m = X.region(square()), s = T.surface(m.g, m.p, {});
  assert.equal(m.lift, 0);
  for (const [x, z] of [[0, 0], [50, 0], [-100, 30], [249, 0], [-240, 240], [13.37, -77.7]]) assert.ok(Math.abs(s.sample(x, z, {}).y - hill(x, z)) < 0.01, `at ${x}, ${z}`);
  for (const [x, z] of [[250, 0], [-250, 100], [0, 250]]) { const a = s.sample(x * .999, z * .999, {}).y, b = s.sample(x * 1.004, z * 1.004, {}).y; assert.ok(Math.abs(a - b) < 0.6, `a step of ${Math.abs(a - b).toFixed(2)} m at the edge`); }
  const far = s.sample(700, 700, {}).y; assert.ok(Number.isFinite(far) && far > 0);
});

test('forest stands where the canopy does, and the country takes about the square\'s share of it', () => {
  const m = X.region(square()), s = T.surface(m.g, m.p, {});
  assert.equal(names[s.sample(-120, 20, {}).biome], 'mixedwood'); assert.equal(names[s.sample(120, 20, {}).biome], 'meadow');
  const g = m.g; let wood = 0, land = 0; for (let k = 0; k < g.biome.length; k++) { const x = k % g.n * g.cell - g.span / 2, z = Math.floor(k / g.n) * g.cell - g.span / 2; if (Math.abs(x) < 250 && Math.abs(z) < 250) continue; land++; if (g.biome[k] === g.explore.forest) wood++; }
  assert.ok(wood / land > .25 && wood / land < .75, `wooded share beyond the square ${(wood / land).toFixed(2)}`);
});

test('standing water is a lake at its level; ground with no sea is lifted clear of the Island\'s sea, and a sea is kept', () => {
  const pond = (x, z) => (Math.hypot(x, z) < 60 ? 2 - 3 * (1 - Math.hypot(x, z) / 60) : 2);
  const m = X.region(square({ height: pond, water: (x, z) => (Math.hypot(x, z) < 50 ? 1.5 : NaN), canopy: null })), s = T.surface(m.g, m.p, {});
  assert.ok(m.lift > 0, 'low ground is lifted'); let least = Infinity; for (const h of m.g.H) least = Math.min(least, h); assert.ok(least >= 2.99, `the lowest ground stands ${least.toFixed(2)} m up`);
  const o = s.sample(0, 0, {}); assert.ok(Math.abs(o.water - (1.5 + m.lift)) < 1e-3, 'the pond at its level'); assert.ok(o.lake); assert.equal(s.sample(150, 0, {}).water, 0);
  assert.ok(m.g.lakeArea[Math.round((m.g.n * m.g.n - 1) / 2)] > 3000, 'and its area is known');
  const coast = X.region(square({ height: (x) => x / 20, sea: 0, canopy: null })); assert.equal(coast.lift, 0); const k = (i) => Math.round(coast.g.n / 2) * coast.g.n + i;
  assert.equal(coast.g.sea[k(Math.round(coast.g.n / 2 - 100 / coast.g.cell))], 1); assert.equal(coast.g.sea[k(Math.round(coast.g.n / 2 + 100 / coast.g.cell))], 0);
});

test('a track handed over is a road of the region', () => {
  const m = X.region(square()); m.g.roads.push({ line: [[-200, 0], [0, 20], [200, 0]], half: 3, paved: false }); const s = T.surface(m.g, m.p, {});
  assert.ok(s.sample(0, 20, {}).road < 0, 'on it'); assert.ok(s.sample(0, 80, {}).road > 0, 'off it');
});

test('a site packs into one buffer and comes back the same, names with accents too', () => {
  const n = 9, H = Float32Array.from({ length: n * n }, (_, k) => 100 + k * .5), canopy = Float32Array.from({ length: n * n }, (_, k) => k % 7);
  const site = { name: 'Crête du Vent — 12 MW', n, cell: 25, H, canopy, seed: 3, windFrom: 250, machine: { hub: 100, d: 130 }, turbines: [{ id: 'T1', x: 10, z: -20 }], roads: [{ line: [[0, 0], [50, 50]], half: 2.5 }], pads: [{ corners: [[0, 0], [40, 0], [40, 20], [0, 20]] }] };
  const back = X.unpack(X.pack(site)); assert.equal(back.name, site.name); assert.deepEqual(back.turbines, site.turbines); assert.deepEqual(back.roads, site.roads); assert.deepEqual(Array.from(back.H), Array.from(H)); assert.deepEqual(Array.from(back.canopy), Array.from(canopy));
  const sq = X.siteSquare(back, names); assert.equal(sq.width, 200); assert.equal(sq.height(-100, -100), 100); assert.ok(Math.abs(sq.height(-87.5, -100) - 100.25) < 1e-4);
  assert.throws(() => X.unpack(new ArrayBuffer(16)));
});

test('things are set down where they stand, and what turns comes round', () => {
  const tri = (y) => new Float32Array([0, y, 0, 0, 0, 1, 1, 1, 1, 1, y, 0, 0, 0, 1, 1, 1, 1, 0, y + 1, 0, 0, 0, 1, 1, 1, 1]);
  const thing = { x: 100, y: 20, z: -50, yaw: Math.PI / 2, scale: 1, phase: 0, parts: [{ v: tri(0), spin: null }, { v: tri(10), spin: { axis: [0, 0, 1], at: [0, 10, 0], rpm: 60 } }] };
  const S = 13, set = X.settle([thing], S); assert.equal(set.fixed.length, 3 * S); assert.equal(X.movingCount(set.moving), 3);
  assert.deepEqual([set.fixed[0], set.fixed[1], set.fixed[2]], [100, 20, -50]); assert.ok(Math.abs(set.fixed[S] - 100) < 1e-6 && Math.abs(set.fixed[S + 2] - -51) < 1e-6, 'a quarter turn puts +x at -z');
  const a = X.turn(set.moving, 0, S, new Float32Array(3 * S)).slice(), half = X.turn(set.moving, .5, S, new Float32Array(3 * S)).slice(), full = X.turn(set.moving, 1, S, new Float32Array(3 * S));
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - full[i]) < 1e-4, 'a whole turn is where it began');
  assert.ok(Math.abs(half[2 * S + 1] - (20 + 9)) < 1e-4, 'half a turn hangs the tip below the hub');
  const model = { fixed: [new Float32Array([0, 0, 0, 0, 1, 0, 0, 50, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0])], moving: [new Float32Array([0, 50, 1, 0, 0, 1, 20, 50, 1, 0, 0, 1, 0, 52, 1, 0, 0, 1])], pivot: [0, 50, 1], hub: 50, radius: 20 };
  const t = X.turbine(model, { hub: 100, d: 130 }, { x: 0, y: 0, z: 0 }, 0, 0); assert.equal(t.parts[0].v[10], 100, 'the tower reaches the hub'); assert.equal(t.parts[1].v[9] , 65, 'the blade reaches the rotor\'s radius'); assert.deepEqual(t.parts[1].spin.at, [0, 100, 2]);
  const pad = X.slab([[0, 0], [40, 0], [40, 20], [0, 20]], () => 7); assert.equal(pad.parts[0].v.length, 5 * 4 * 6 * 9); assert.ok(Math.abs(pad.parts[0].v[1] - 7.12) < 1e-6);
});
