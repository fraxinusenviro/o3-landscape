/* 2.5: a city's odd wildlife (citybeasts.js), its mayhem (cityphysics.js zest) and the dial that sets both (city.js vibe). */
const test = require('node:test'), assert = require('node:assert/strict');
const BE = require('../citybeasts.js'), W = require('../cityworks.js'), City = require('../city.js'), I = require('../island.js'), PH = require('../cityphysics.js'), PEOPLE = require('../citypeople.js');
const make = (c) => { const g = I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'village', ...c } }) }); return { g, P: W.plan(g) }; };
const count = (P) => P.props.filter((q) => BE.KINDS[q.kind]).length;
test('goats, capybaras, platypuses and axolotls stand about, more with more mayhem and none without', () => {
  const a = make({ mayhem: 60 }), n = count(a.P); assert.ok(n > 20, String(n)); assert.equal(count(make({ mayhem: 0 }).P), 0); assert.ok(count(make({ mayhem: 100 }).P) > n);
  for (const k of BE.IDS) { const q = make({ mayhem: 100 }).P.props.find((q) => q.kind === k); if (!q) continue; const L = W.pieces(q).list; assert.ok(L.length && L.every((m) => m.verts.every(Number.isFinite) && m.indices.length % 3 === 0), k); assert.ok(!W.WORN.has(k)); }
});
test('each can be talked to, in its own words', () => {
  for (const k of BE.IDS) for (let i = 0; i < 40; i++) { const P = BE.meet(k, i / 40), t = PEOPLE.talk(P, {}); assert.ok(P.name && t.line && !/undefined|\{/.test(t.line), k + ' ' + t.line); if (!P.brief) { assert.ok(t.choices.length >= 4); t.choose(0); assert.ok(t.line && !/undefined|\{/.test(t.line)); } }
});
test('mayhem throws what is struck further and higher; at 0 it is as it was', () => {
  const hit = (zest) => { const P = { x: 0, z: 0, y: 2, yaw: Math.PI / 2, speed: 15, slip: 0, half: [1.18, 2.95], mass: 2200, zest }; return PH.collide(P, [{ kind: 'car', x: 3.7, y: 0, z: 0, h: Math.PI / 2, ref: 1 }], [], () => .5); };
  const a = hit(0), b = hit(undefined), c = hit(1); assert.ok(a.spawn.length); assert.deepEqual(a.spawn[0].v, b.spawn[0].v); assert.ok(c.spawn[0].v[1] > a.spawn[0].v[1] + 1);
});
test('the dial: Normal to Unhinged, where a new city starts, and what it sets', () => {
  for (const id of City.PRESET_IDS) { const c = City.normalize2({ preset: id }), v = City.vibeOf(c); assert.deepEqual(v, { n: 60, name: 'Unhinged', own: false }, id); }
  const c = City.preset('industrial'), lo = City.vibe(0, c), hi = City.vibe(100, c); assert.equal(lo.manner, 'polite'); assert.equal(lo.mayhem, 0); assert.equal(hi.manner, 'unhinged'); assert.ok(lo.wear < c.wear && hi.wear > c.wear);
  let last = -1; for (let n = 0; n <= 100; n++) { const v = City.vibe(n, c); assert.ok(v.wear >= last); last = v.wear; const back = City.vibeOf(City.normalize2({ ...c, ...v })); assert.equal(back.n, n); assert.equal(back.own, false); }
  assert.equal(City.vibeOf({ ...c, manner: 'gruff' }).own, true);
});
