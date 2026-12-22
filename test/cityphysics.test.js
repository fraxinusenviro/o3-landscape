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

// PILE-UPS (2.7): what has been struck strikes in its turn.
const row = (n, gap = 6.5) => Array.from({ length: n }, (_, i) => ({ kind: i % 2 ? 'parked' : 'car', x: 5 + i * gap, y: 0, z: 0.2 * (i % 2), h: 0, vx: 0, vz: 0, len: 2.2, ref: { i } }));
function smash(things, speed, zest = 0, secs = 14) {
  let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, W = P.world({ ground: () => 0, wall: () => null }, { rnd: r }), hits = [];
  const take = (k) => { hits.push(...k.hits); things = things.filter((t) => !k.remove.includes(t.ref)); W.add(k.spawn); };
  take(P.collide(truck({ x: 0.6, speed, zest }), things, [], r)); let top = 0;
  for (let t = 0; t < secs; t += 0.02) { W.update(0.02, 0, 0); take(P.cascade(W.bodies, things, { zest, rnd: r })); for (const b of W.bodies) top = Math.max(top, Math.hypot(...b.v)); }
  return { W, left: things, hits, top };
}

test('a car that is struck knocks on into the next, and that one into the one after', () => {
  const slow = smash(row(5), 6), fast = smash(row(5), 20), wild = smash(row(5), 20, 1);
  assert.ok(slow.W.bodies.length >= 2, 'even a slow one: ' + slow.W.bodies.length);
  assert.ok(fast.W.bodies.length >= 3, 'a fast one goes down the row: ' + fast.W.bodies.length);
  assert.ok(wild.W.bodies.length >= fast.W.bodies.length, 'mayhem carries it no less far');
  for (const q of [slow, fast, wild]) for (const b of q.W.bodies) assert.ok(b.c.every(Number.isFinite) && b.c[1] > 0.2 && b.c[1] < 4, 'on the ground: ' + b.c);
  assert.ok(fast.top < 21 && wild.top < 32, 'nothing gathers speed from it: ' + fast.top + ' ' + wild.top);
  assert.equal(new Set(fast.W.bodies.map((b) => b.id)).size, fast.W.bodies.length);
});

test('a wreck knocks people down, stops at a bus, and leaves be what it only touches', () => {
  const p = smash([...row(1), { kind: 'person', x: 10.5, y: 0, z: 0.3, h: 0, ref: { p: 1 } }], 16);
  assert.ok(p.W.bodies.some((b) => b.kind === 'person'));
  const b = smash([...row(1), { kind: 'bus', x: 16, y: 0, z: 0, h: 0, len: 6 }], 22);
  assert.ok(b.hits.some((h) => h.kind === 'bus') && b.left.some((t) => t.kind === 'bus') && b.W.bodies[0].c[0] < 10.5, 'short of the bus: ' + b.W.bodies[0].c[0]);
  const soft = P.rigid('car', 0, 0, 0, 0); soft.v = [0.8, 0, 0];
  const k = P.cascade([soft], [{ kind: 'parked', x: 4.2, y: 0, z: 0, h: 0, len: 2.2, ref: {} }], { rnd });
  assert.equal(k.remove.length, 0); assert.ok(soft.v[0] < 0.1, 'it is stopped by it');
  const man = P.rigid('person', 0, 0, 0, 0); man.v = [9, 0, 0];
  assert.equal(P.cascade([man], [{ kind: 'parked', x: 2.3, y: 0, z: 0, h: 0, len: 2.2, ref: {} }], { rnd }).remove.length, 0, 'a body does not shift a car');
});

test('traffic that cannot stop runs into a wreck; one in the air passes over', () => {
  const wreck = P.rigid('car', 0, 0, 0, Math.PI / 2); wreck.asleep = true;
  const k = P.cascade([wreck], [{ kind: 'car', x: -2.9, y: 0, z: 0, h: 0, vx: 11, vz: 0, len: 2.2, ref: { c: 1 } }], { rnd });
  assert.equal(k.remove.length, 1); assert.ok(k.spawn[0].v[0] < 8 && k.spawn[0].v[0] > 0, 'slowed by it: ' + k.spawn[0].v[0]); assert.ok(wreck.v[0] > 3 && !wreck.asleep);
  const flying = P.rigid('car', 0, 2.4, 0, 0); flying.v = [12, 1, 0];
  assert.equal(P.cascade([flying], [{ kind: 'parked', x: 3, y: 0, z: 0, h: 0, len: 2.2, ref: {} }], { rnd }).remove.length, 0);
});

test('two wrecks that meet share the blow; one that lands on another rests on it', () => {
  const a = P.rigid('car', 0, 0, 0, 0), b = P.rigid('car', 4.3, 0, 0, 0); a.v = [12, 0, 0];
  assert.ok(P.clash(a, b, rnd) > 11); assert.ok(b.v[0] > 6 && a.v[0] < 6 && Math.abs(a.v[0] + b.v[0] - 12) < 0.01, 'momentum kept: ' + a.v[0] + ' ' + b.v[0]);
  const W = P.world({ ground: () => 0, wall: () => null }, { rnd }); W.add([P.rigid('car', 0, 0, 0, 0), P.rigid('car', 0.2, 1.9, 0, 0.2)]);
  for (let i = 0; i < 500; i++) W.update(0.02, 0, 0);
  const [low, top] = W.bodies; assert.ok(top.c[1] - low.c[1] > 1.1, 'on top: ' + top.c[1]); assert.ok(W.bodies.every((q) => q.asleep), 'both at rest');
});

test('the page lets wrecks strike, buses stop for them, and a talk end when its person is struck', () => {
  const src = fs.readFileSync(path.join(__dirname, '../islandflight.js'), 'utf8'), life = fs.readFileSync(path.join(__dirname, '../cityactivity.js'), 'utf8');
  assert.match(src, /PH\.cascade\(/); assert.match(src, /chat\.o\.struck/); assert.match(life, /ref\.o\.struck=true/); assert.match(life, /blockedAhead\(px-hz\*lane,pz\+hx\*lane,hx,hz,34/);
});
