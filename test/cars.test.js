/* node --test test/cars.test.js — 4.7: a car is stood on where its own body is (cardamage.js field, top, rest; cityphysics.js perch, standing,
 * where), and keeps what a knock did to it (cardamage.js hit, pack, drive; cityphysics.js says where and how hard). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const D = require('../cardamage.js'), PH = require('../cityphysics.js'), CP = require('../carpack.js');
const bin = fs.readFileSync(path.join(root, 'library/cars.bin')), H = CP.decode(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const SHAPES = H.cars.map((c) => D.field(c.lods[0].verts, c.lods[0].index)), model = (name) => H.cars.findIndex((c) => c.name === name);
const parked = (name, o = {}) => ({ kind: 'parked', x: 0, y: 0, z: 0, h: 0, variant: 8 * model(name), ...o });
const shaped = (f) => { PH.shapes(SHAPES); try { return f(); } finally { PH.shapes(null); } };

test('a car\'s top is its own: bonnet, roof and boot, a pickup\'s bed, a bus\'s roof, and nothing past its side', () => {
  assert.equal(SHAPES.length, 20);
  const s = SHAPES[model('sedan')], roof = D.top(s, 0, 0), bonnet = D.top(s, 1.7, 0), boot = D.top(s, -2, 0);
  assert.ok(Math.abs(roof - 1.51) < .03 && bonnet > .9 && bonnet < 1.1 && boot > .9 && boot < 1.15, [roof, bonnet, boot].join());
  assert.equal(D.top(s, 0, s.wide + .3), -1); assert.equal(D.top(s, s.len + .2, 0), -1); assert.ok(D.top(s, 0, s.wide - .15) > .8, 'its edge is still it');
  for (let a = -s.len + .1, was = D.top(s, a, 0); a < s.len - .1; a += .1) { const y = D.top(s, a, 0); assert.ok(y > .5 && Math.abs(y - was) < .2, 'no cliff along a saloon at ' + a.toFixed(1)); was = y; }
  const p = SHAPES[model('pickup')]; assert.ok(D.top(p, -1.6, 0) < .9 && D.top(p, .3, 0) > 1.8 && D.top(p, -1.6, p.wide - .08) > 1.1, 'a bed, a cab, and the bed\'s side');
  const b = SHAPES[model('citybus')]; assert.ok(b.len > 5 && D.top(b, -3, 0) > 2.5 && D.top(b, 3, 0) > 2.5);
  for (const [k, c] of H.cars.entries()) { const S = SHAPES[k]; assert.ok(Math.abs(S.len * 2 - c.length) < .12 && S.wide > .75 && S.wide < 1.4 && S.tall > 1.1 && S.tall < 3.2, c.name); }
  assert.ok(SHAPES[model('minivan')].tall > 1.9 && SHAPES[model('sport')].tall < 1.25, 'they are not all a saloon\'s height');
});

test('one stands on the car that is there, not on a box: as high as its roof, down its windscreen a step at a time, and off its side', () => shaped(() => {
  const van = [parked('minivan')], top = PH.perch(0, 0, 2.2, van, []);
  assert.ok(Math.abs(top.y - 1.97) < .03, 'on a van\'s roof, not in it to the waist: ' + top.y);
  assert.equal(PH.perch(0, 0, 0, van, []), null, 'not from the ground'); assert.ok(PH.standing(0, 1.2, 0, .42, van, []), 'which it is in the way of');
  assert.equal(PH.perch(0, SHAPES[model('minivan')].wide + .3, 2.2, van, []), null, 'past its side there is nothing to stand on');
  // Along a saloon from its bonnet to its boot: each step is one, and nothing of it is in the way.
  const car = [parked('sedan')]; let y = PH.perch(2, 0, 1.3, car, []).y; assert.ok(y > .85 && y < 1.1);
  for (let x = 2; x > -2.2; x -= .25) { const on = PH.perch(x, 0, y, car, []); assert.ok(on && Math.abs(on.y - y) < .45, 'a step at ' + x.toFixed(2)); y = on.y; assert.equal(PH.standing(x - .25, 0, y, .3, car, []), null, 'nothing in the way at ' + x.toFixed(2)); }
  // A pickup: in its bed the cab is a wall ahead, and it cannot be stepped onto from there.
  const pick = [parked('pickup')], bed = PH.perch(-1.6, 0, 1, pick, []); assert.ok(bed.y < .9);
  const wall = PH.standing(-1, 0, bed.y, .42, pick, []); assert.ok(wall && wall.nx < -.8 && wall.depth > 0 && wall.closing === 0, 'the cab pushes back toward the tail');
  assert.equal(PH.perch(.3, 0, bed.y, pick, []), null); assert.equal(PH.standing(-1.6, 0, bed.y, .3, pick, []), null, 'and in the middle of the bed there is room');
  // On a street that climbs it lies along the street: its nose is higher than its tail by the slope.
  const hill = [parked('sedan', { slope: [.1, 0] })], S = SHAPES[model('sedan')], up = PH.perch(1.8, 0, 2, hill, []).y, flat = D.top(S, 1.8, 0);
  assert.ok(Math.abs(up - (flat + .18)) < .06, 'nose up: ' + up + ' ' + flat);
  // Turned a quarter round, its length lies along z.
  const turned = [parked('sedan', { h: Math.PI / 2 })]; assert.ok(PH.perch(0, 1.8, 2, turned, []).y < 1.15); assert.equal(PH.perch(1.8, 0, 2, turned, []), null);
  // What is parked does not move and has no key; what drives has, and where() finds it again.
  const o = {}, moving = [{ kind: 'car', x: 5, y: 0, z: 0, h: .3, variant: 0, vx: 3, vz: 1, ref: { o } }];
  assert.equal(PH.perch(0, 0, 2.2, van, []).key, null); const on = PH.perch(5, 0, 2, moving, []); assert.equal(on.key, o); assert.deepEqual(PH.where(o, moving, []), { x: 5, z: 0, h: .3 });
  assert.equal(PH.where(o, van, []), null);
}));

test('a wreck is the size of the car it was, and is stood on as it lies', () => shaped(() => {
  const van = PH.rigid('car', 0, 0, 0, 0, { variant: 8 * model('ambulance') }), S = SHAPES[model('ambulance')];
  assert.ok(Math.abs(van.he[0] - S.len) < 1e-6 && Math.abs(van.he[1] - S.tall / 2) < 1e-6 && van.he[0] > 3.4);
  assert.ok(Math.abs(PH.pose(van).origin[1]) < 1e-9, 'its wheels on the ground it was on');
  const on = PH.perch(-1, 0, 3, [], [van]); assert.ok(Math.abs(on.y - 2.57) < .05 && on.key === van); assert.deepEqual(PH.where(van, [], [van]), { x: 0, z: 0, h: 0 });
  // Tipped a little on a kerb: still its own top, the higher side higher.
  const car = PH.rigid('car', 0, 0, 0, 0, { variant: 0 }); car.R = PH.mul(PH.yawR(0), PH.axisR([1, 0, 0], .15));
  const l = PH.perch(0, -.6, 3, [], [car]), r = PH.perch(0, .6, 3, [], [car]); assert.ok(l && r && l.y - r.y > .03 && l.y - r.y < .3 && Math.abs(l.y - 1.5) < .2, 'the side that is up is higher');
  // On its roof it is a box again.
  car.R = PH.mul(PH.yawR(0), PH.axisR([1, 0, 0], Math.PI)); assert.ok(PH.perch(0, 0, 3, [], [car]));
}));
test('without the cars\' shapes everything is as it was', () => {
  assert.equal(PH.shapeOf(parked('sedan')), null); assert.deepEqual(PH.rigid('car', 0, 0, 0, 0, { variant: 40 }).he, [2.2, .76, .9]);
  assert.ok(Math.abs(PH.perch(0, 0, 2, [parked('minivan')], []).y - 1.5) < 1e-9);
});

test('a knock leaves a dent where it landed, as deep as it was hard; four at most', () => {
  const S = SHAPES[model('sedan')], d = D.fresh();
  assert.deepEqual(D.hit(d, S, [2.4, null, 0], [-1, 0, 0], .8), [], 'a touch leaves nothing'); assert.equal(d.hits, 0); assert.equal(D.pack(d, D.uniforms()), false);
  const e = D.hit(d, S, [9, null, .3], [-1, 0, 0], 4); assert.equal(e[0].type, 'dent'); assert.equal(d.dents.length, 1);
  assert.ok(d.dents[0].p[0] <= S.len + 1e-6 && d.dents[0].p[1] > .3 && d.dents[0].p[1] < .8, 'brought onto the body, at bumper height');
  const one = d.dents[0].d; assert.ok(one > .1 && one < .2);
  D.hit(d, S, [2.3, null, .4], [-1, 0, 0], 4); assert.equal(d.dents.length, 1, 'the same place: the same dent'); assert.ok(d.dents[0].d > one && d.dents[0].d < one * 2);
  for (let k = 0; k < 30; k++) D.hit(d, S, [2.4, null, .3], [-1, 0, 0], 20); assert.ok(d.dents[0].d <= D.DEEP + .081, 'no deeper than a car is'); assert.equal(d.wear, 1);
  const m = D.fresh(); for (const p of [[2.4, 0], [-2.4, 0], [0, 1], [0, -1], [1.2, 1], [-1.2, -1], [2.4, .9]]) D.hit(m, S, [p[0], null, p[1]], [0, 0, 1], 5);
  assert.equal(m.dents.length, D.DENTS); assert.equal(m.hits, 7);
  const hard = D.fresh(), soft = D.fresh(); D.hit(hard, S, [0, null, 1], [0, 0, -1], 10); D.hit(soft, S, [0, null, 1], [0, 0, -1], 3); assert.ok(hard.dents[0].d > soft.dents[0].d * 2 && hard.dents[0].r > soft.dents[0].r);
  assert.ok(Math.abs(Math.hypot(...hard.dents[0].n) - 1) < 1e-9 && hard.dents[0].n[2] < -.99);
});

test('glass crazes and then goes, the nearest window first; a lamp in a dent is out; a deep one in the nose steams', () => {
  const S = SHAPES[model('sedan')], d = D.fresh();
  let ev = D.hit(d, S, [2.4, null, 0], [-1, 0, 0], 3.2); assert.ok(!ev.some((e) => e.type === 'crack'), 'a bump cracks nothing'); assert.ok(d.glass.every((g) => g < 1));
  ev = D.hit(d, S, [2.4, null, 0], [-1, 0, 0], 8.5); assert.ok(ev.some((e) => e.type === 'crack' && e.zone === 0), JSON.stringify(d.glass)); assert.ok(d.glass[0] >= 1 && d.glass[0] > d.glass[1] && d.glass[1] < 1);
  ev = D.hit(d, S, [2.4, null, 0], [-1, 0, 0], 13); const sh = ev.find((e) => e.type === 'shatter'); assert.ok(sh && sh.zone === 0 && sh.at[0] > 0 && sh.at[1] > 1); assert.equal(d.glass[0], 2);
  assert.ok(!D.hit(d, S, [2.4, null, 0], [-1, 0, 0], 13).some((e) => e.type === 'shatter' && e.zone === 0), 'it shatters once');
  assert.ok(d.steam > 0 && d.lamps[0] && d.lamps[1] && !d.lamps[2] && !d.lamps[3], 'both headlamps, neither tail lamp'); assert.ok(D.steaming(d) > .9);
  const side = D.fresh(); D.hit(side, S, [-.1, null, 1.2], [0, 0, -1], 9); assert.ok(side.glass[3] > side.glass[2] && side.glass[3] >= 1 && !side.steam, 'its right side');
  const roof = D.fresh(); D.hit(roof, S, [0, S.tall, 0], [0, -1, 0], 9, { roof: true }); assert.ok(roof.glass.every((g) => g >= 1), 'on its roof: all of it');
  D.tick(d, 60); assert.ok(D.steaming(d) > 0); D.tick(d, 70); assert.equal(D.steaming(d), 0, 'it stops steaming');
  d.alarm = 5; D.tick(d, 2); assert.equal(d.alarm, 3); D.tick(d, 9); assert.equal(d.alarm, 0);
});

test('what it does to a car that is driven, and what the shader is told', () => {
  const S = { len: 2.3, wide: .99, tall: 1.4 }, d = D.fresh(); assert.deepEqual(D.drive(d), { pull: 0, top: 1 }); assert.deepEqual(D.drive(null), { pull: 0, top: 1 });
  D.hit(d, S, [2.3, null, .9], [-1, 0, -.3], 9); const r = D.drive(d); assert.ok(r.pull > 0 && r.pull <= .012 && r.top < 1 && r.top > .5, JSON.stringify(r));
  const l = D.fresh(); D.hit(l, S, [2.3, null, -.9], [-1, 0, .3], 9); assert.ok(D.drive(l).pull < 0);
  const back = D.fresh(); D.hit(back, S, [-2.3, null, .9], [1, 0, 0], 9); assert.equal(D.drive(back).pull, 0, 'a dent in the tail does not steer it');
  const U = D.uniforms(); assert.equal(D.pack(d, U, 5), true); assert.equal(U.state[0], 1); assert.equal(U.state[2], 5); assert.ok(U.dent[3] > .5 && U.dent[7] === 0);
  assert.ok(Math.abs(Math.hypot(U.push[0], U.push[1], U.push[2]) - d.dents[0].d) < 1e-6); assert.deepEqual([...U.glass], d.glass.map(Math.fround));
  const p = D.into([10, 1, 5], PH.yawR(Math.PI / 2), [10, 1.5, 7]); assert.ok(Math.abs(p[0] - 2) < 1e-9 && Math.abs(p[1] - .5) < 1e-9 && Math.abs(p[2]) < 1e-9, 'a place of the world, in the car\'s own axes');
});

test('the physics says where a car was hit, which way and how hard; what it came down on; and which two wrecks met', () => shaped(() => {
  const o = {}, things = [{ kind: 'car', x: 0, y: 0, z: -3.2, h: 0, variant: 8 * model('suv'), len: 2.6, ref: { o } }, { kind: 'parked', x: 30, y: 0, z: 0, h: 0, variant: 0, len: 2.2, ref: {} }];
  const r = PH.collide({ x: 0, z: 0, y: 0, yaw: 0, speed: 14, slip: 0, half: [.99, 2.3], mass: 1550 }, things, [], () => .5), h = r.hits[0];
  assert.equal(h.kind, 'car'); assert.ok(h.body && h.body === r.spawn[0] && h.body.he[0] > 2.5, 'the body it became, the size of that car');
  assert.ok(h.at[1] < -1.4 && h.at[1] > -3.2 && h.n[1] < -.8 && h.dv > 5 && h.back > 5 && Math.abs(h.dv * 1350 - h.back * 1550) < 1e-6, 'what one lost the other got');
  const bus = PH.collide({ x: 0, z: 0, y: 0, yaw: 0, speed: 10, slip: 0, half: [.99, 2.3], mass: 1550 }, [{ kind: 'bus', x: 0, y: 0, z: -3.4, h: 0, len: 6 }], []); assert.ok(bus.hits[0].at && bus.hits[0].back > 10);
  const hit = PH.burst({ x: 31, z: 3, y: 0, r: 4, v: 9, up: 2, m: 2000 }, things, []); assert.ok(hit.hits[0].body && hit.hits[0].body.parked && hit.hits[0].n[1] < 0);
  // A wreck dropped on its roof says which corners met the ground, and how fast.
  const b = PH.rigid('car', 0, 3, 0, 0, { variant: 0 }); b.R = PH.mul(PH.yawR(0), PH.axisR([1, 0, 0], Math.PI)); b.bumps = [];
  const env = { ground: () => 0 }; for (let i = 0; i < 80 && !b.bumps.length; i++) PH.step(b, .02, env);
  assert.ok(b.bumps.length >= 4 && b.bumps[1] > 0 && b.bumps[3] > 2.2, 'a roof corner: ' + b.bumps.slice(0, 4));
  const quiet = PH.rigid('car', 0, 3, 0, 0, { variant: 0 }); for (let i = 0; i < 80; i++) PH.step(quiet, .02, env); assert.equal(quiet.bumps, undefined, 'nothing is kept for one nobody asked');
  // Two wrecks that meet.
  const met = [], W = PH.world(env, { clashed: (a, c, v) => met.push([a, c, v]) }), a = PH.rigid('car', 0, 0, 0, 0, { variant: 0 }), c = PH.rigid('car', 6, 0, 0, 0, { variant: 0 }); a.v = [9, 0, 0]; W.add([a, c]);
  for (let i = 0; i < 60 && !met.length; i++) W.update(.02, 0, 0); assert.ok(met.length && met[0][2] > 3);
  const k = PH.cascade([a], [{ kind: 'parked', x: a.c[0] + 4.2, y: 0, z: a.c[2], h: 0, variant: 0, len: 2.2, ref: {} }], {}); a.v = [8, 0, 0];
  const k2 = PH.cascade([a], [{ kind: 'parked', x: a.c[0] + 4.2, y: 0, z: a.c[2], h: 0, variant: 0, len: 2.2, ref: {} }], {}); for (const q of [...k.hits, ...k2.hits]) assert.equal(q.by, a);
}));

test('the page has it: loaded before the physics, kept offline, and drawn', () => {
  for (const f of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const h = rd(f); assert.ok(h.includes('cardamage.js') && h.indexOf('cardamage.js') < h.indexOf('cityphysics.js'), f); }
  assert.match(rd('sw.js'), /'\.\/cardamage\.js'/);
  const F = rd('islandflight.js'), FX = rd('cityfx.js');
  for (const w of ['out vec4 harm;', 'in vec4 harm;', 'harm.x=dentIn(q,data,pos);', '\'uDent\',\'uDentP\',\'uGlassH\',\'uHarm\'', 'showHarm(b.harm', 'hideHarm()', 'PH.shapes(pack.shapes)', 'harmed(r.hits,s)', 'loose.o.clashed=', 'carried(s)']) assert.ok(F.includes(w), w);
  assert.ok(FX.includes('glass(x, y, z, high)') && FX.includes('uWhat==6') && FX.includes('also(list)'));
  assert.ok(rd('carpack.js').includes('P.shapes = H.cars.map'));
  // No note in the middle of a line of the shader: it would cut the rest of the line off.
  for (const g of [D.GLSL.uniforms, D.GLSL.dent]) assert.ok(!g.includes('//'));
  assert.equal(typeof require('../cityfx.js').create, 'function');
});
