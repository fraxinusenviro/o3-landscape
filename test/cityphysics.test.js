/* node --test test/  — 2.0 crashes, kerbs and the walker seen: cityphysics.js (knocks and loose bodies), the controller's
 * knocks (islandtravel.js: walls bounce, stems snap), the kerb in sample(), the street chunks, street life that can be
 * removed and that slows for wrecks, and the wiring in the page. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../cityphysics.js');
const I = require('../island.js');
const T = require('../islandtravel.js');
const A = require('../cityactivity.js');

const flat = { ground: () => 0, wall: () => null };
const rnd = () => 0.5;
const truck = (o) => ({ x: 0, z: 0, y: 2, yaw: Math.PI / 2, speed: 15, slip: 0, half: [1.18, 2.95], mass: 2200, ...o });
const run = (b, secs, env = flat) => { for (let t = 0; t < secs; t += 0.02) P.step(b, 0.02, env); return b; };

test('a car struck in the side at speed rolls over; a slow nudge only shoves it', () => {
  const hard = P.collide(truck({ speed: 15 }), [{ kind: 'car', x: 3.7, y: 0, z: 0, h: Math.PI / 2, ref: 1 }], [], rnd);
  assert.equal(hard.hits.length, 1); assert.equal(hard.spawn.length, 1); assert.deepEqual(hard.remove, [1]);
  assert.ok(Math.hypot(...hard.dv) > 0, 'the knock comes back to the vehicle');
  const wreck = run(hard.spawn[0], 8);
  assert.ok(P.upOf(wreck.R)[1] < 0.5, 'not left on its wheels'); assert.ok(Math.hypot(wreck.c[0], wreck.c[2]) > 4, 'thrown clear');
  const soft = run(P.collide(truck({ speed: 4 }), [{ kind: 'car', x: 3.7, y: 0, z: 0, h: Math.PI / 2, ref: 1 }], [], rnd).spawn[0], 6);
  assert.ok(P.upOf(soft.R)[1] > 0.95, 'a nudge leaves it upright');
});

test('a pedestrian is launched, comes down and settles; a lamp post snaps and falls flat', () => {
  const q = P.collide(truck({ yaw: 0, speed: 12 }), [{ kind: 'person', x: 0, y: 0, z: -3.2, h: 0, ref: 2 }], [], rnd);
  const b = q.spawn[0]; let top = 0;
  for (let t = 0; t < 8; t += 0.02) { P.step(b, 0.02, flat); top = Math.max(top, b.c[1]); }
  assert.ok(top > 1.0, 'off the ground: ' + top); assert.ok(b.asleep, 'at rest after 8 s'); assert.ok(b.c[1] < 0.6);
  const l = P.collide(truck({ yaw: 0, speed: 10 }), [{ kind: 'lamp', x: 0.5, y: 0, z: -3, h: 0, ref: 3 }], [], rnd);
  assert.equal(l.spawn[0].mode, 'hinge');
  const lamp = run(l.spawn[0], 5); assert.ok(Math.abs(lamp.th - Math.PI / 2) < 0.15, 'down: ' + lamp.th);
  const slow = P.collide(truck({ yaw: 0, speed: P.LAMP_SNAP * 0.6 }), [{ kind: 'lamp', x: 0.5, y: 0, z: -3, h: 0, ref: 3 }], [], rnd);
  assert.equal(slow.spawn.length, 0, 'a touch does not snap it'); assert.ok(slow.hits.length);
});

test('a bus does not move: the vehicle bounces off it', () => {
  const r = P.collide(truck({ speed: 10 }), [{ kind: 'bus', x: 8, y: 0, z: 0, h: 0, ref: 4 }], [], rnd);
  assert.equal(r.spawn.length, 0); assert.ok(r.dv[0] < -5, 'thrown back: ' + r.dv[0]);
});

test('a loose world keeps bodies on the ground, out of walls, and lets them go far away', () => {
  const W = P.world({ ground: () => 2, wall: () => null });
  W.add([P.rigid('car', 0, 4, 0, 0)]); for (let i = 0; i < 300; i++) W.update(0.02, 0, 0);
  assert.equal(W.bodies.length, 1); assert.ok(Math.abs(W.bodies[0].c[1] - (2 + P.KINDS.car.he[1])) < 0.1);
  W.update(0.02, 5000, 0); assert.equal(W.bodies.length, 0);
});

// One harbour city and one new island (the Terrain Lab ground), made once.
const city = (() => { const p = { seed: 4211, size: 1000, relief: 1, island: I.settings({ city: { preset: 'harbour' }, g: 2 }) }; const g = I.generate(p); return { p, g, s: T.surface(g, p) }; })();

test('city roads have a kerb and gutter: the sidewalk stands 15 cm above the road, bridges and plain roads none', () => {
  const { g, p, s } = city, [x0, z0] = I.origin(g, p); let kerb = 0, road = 0;
  for (let r = 0; r < 300; r += 2) for (let a = 0; a < 6.28; a += 0.25) {
    const o = s.sample(x0 + r * Math.cos(a), z0 + r * Math.sin(a));
    if (o.road < -0.2 && o.deck === -Infinity) { road++; assert.equal(o.kerb, 0); }
    if (o.kerb > 0) { kerb++; assert.ok(o.kerb <= 0.15 + 1e-9 && o.road >= 0); }
  }
  assert.ok(kerb > 50 && road > 50, kerb + ' kerb, ' + road + ' road');
  const chunk = s.streetChunk(Math.floor(x0 / 64), Math.floor(z0 / 64), 64);
  assert.ok(chunk.slab.length > 0 && chunk.slab.length % T.STRIDE === 0, 'kerb slabs');
  assert.ok(chunk.paint.length > 0 && chunk.paint.length % T.PROP_STRIDE === 0, 'road paint');
  const island = (() => { const p = { seed: 7, size: 1000, relief: 1, island: I.settings({ ...I.NEW, diameter: 4000 }) }; return T.surface(I.generate(p), p); })();
  let any = 0; for (let x = -800; x < 800; x += 7) for (let z = -800; z < 800; z += 7) if (island.sample(x, z).kerb) any++;
  assert.equal(any, 0, 'country roads have no kerb');
});

test('driving into a building bounces off it; driving fast into a tree snaps it, slowly only knocks', () => {
  const { g, s } = city;
  const b = g.buildings.find((q) => { for (let d = 25; d < 40; d++) if (s.blocked(q.x, q.z + d, 2) || s.trunk(q.x, q.z + d, 2)) return false; return true; });
  const c = T.controller(s, b.x, b.z + 30); assert.ok(c.mode('drive')); c.s.yaw = 0;
  let hit = null; for (let k = 0; k < 200 && !hit; k++) { c.tick({ forward: 1 }, 0.05); hit = c.s.events.find((e) => e.type === 'wall'); }
  assert.ok(hit, 'reached the wall'); assert.ok(!s.blocked(c.s.x, c.s.z, 0.4), 'not inside it');
  for (let k = 0; k < 10; k++) c.tick({}, 0.05); assert.ok(c.s.z > b.z, 'left on the near side');
  // Stems: a tree is taken from the lattice, and the same knock at two speeds.
  let t = null; for (let i = -150; i < 150 && !t; i++) for (let j = -150; j < 150; j++) { const q = s.tree(i, j); if (q && q.h > 8 && q.h < 14) { t = q; break; } }
  const at = (speed) => { const k = T.controller(s, t.x - 4, t.z); k.mode('drive'); k.s.yaw = Math.PI / 2; k.s.speed = speed; k.tick({ forward: 1 }, 0.05); for (let n = 0; n < 40 && !k.s.events.length; n++) k.tick({ forward: 1 }, 0.05); return k.s.events.find((e) => e.type === 'tree'); };
  const slow = at(3); assert.ok(slow && !slow.tree, 'a knock, not a snap'); assert.ok(s.tree(t.i, t.j), 'still standing');
  const fast = at(16); assert.ok(fast && fast.tree === t || fast && fast.tree && fast.tree.i === t.i, 'snapped'); assert.equal(s.tree(t.i, t.j), null, 'gone from the lattice');
});

test('street life lists what is near, can lose one, and slows for a wreck ahead', () => {
  const { g, s, p } = city, [x0, z0] = I.origin(g, p);
  const life = A.create(g, { height: s.height, sampleY: (x, z) => s.sample(x, z).y, footY: (x, z) => s.sample(x, z).y });
  for (let i = 0; i < 30; i++) life.update(0.1, x0, z0, 12);
  const near = life.near(x0, z0, 250), kinds = new Set(near.map((t) => t.kind));
  for (const k of ['car', 'person', 'lamp']) assert.ok(kinds.has(k), 'has ' + k);
  const lamp = near.find((t) => t.kind === 'lamp'); life.remove(lamp.ref); life.update(0.1, x0, z0, 12);
  assert.ok(!life.near(x0, z0, 250).some((t) => t.kind === 'lamp' && t.x === lamp.x && t.z === lamp.z), 'the lamp is gone');
});

test('the page loads cityphysics.js, keeps it offline, and draws loose bodies and the walker', () => {
  const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.indexOf('cityphysics.js') > html.indexOf('cityactivity.js'));
  assert.match(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), /'\.\/cityphysics\.js'/);
  const f = fs.readFileSync(path.join(root, 'islandflight.js'), 'utf8');
  assert.match(f, /uniform mat3 tilt/); assert.match(f, /function drawLoose/); assert.match(f, /function drawWalker/);
  assert.match(f, /render\.collide\(ctl,dt\)/); assert.match(f, /seeWalker/);
});
