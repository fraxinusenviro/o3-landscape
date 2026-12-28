/* node --test test/pigeonbrawl.test.js — those who hit back (3.1): games/pigeoncity/brawl.js; and one on foot among the traffic: cityphysics.js standing, thrown. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const P = require('../cityphysics.js'), CZ = require('../citizens.js'), B = require('../games/pigeoncity/brawl.js'), M = require('../games/pigeoncity/mayhem.js');
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const car = (x, z, o = {}) => ({ kind: 'car', x, y: 0, z, h: 0, len: 2.2, vx: 0, vz: 0, ref: {}, variant: 1, ...o });

test('a vehicle is a box: solid from every side, open round its corners, and passed over or under', () => {
  for (const [x, z] of [[0, 0], [2.4, 0], [-2.4, .5], [0, 1.2], [1, -1.2]]) { const c = P.standing(x, z, 0, .42, [car(0, 0)], []); assert.ok(c && c.depth > 0, x + ',' + z); const q = P.standing(x + c.nx * (c.depth + 1e-3), z + c.nz * (c.depth + 1e-3), 0, .42, [car(0, 0)], []); assert.equal(q, null, 'pushed clear'); }
  assert.equal(P.standing(2.55, 1.27, 0, .42, [car(0, 0)], []), null, 'past the corner'); assert.equal(P.standing(0, 0, 6, .42, [car(0, 0)], []), null, 'on the bridge over it'); assert.equal(P.standing(0, 0, -6, .42, [car(0, 0)], []), null);
  assert.ok(P.standing(9, 0, 0, .42, [{ ...car(0, 0), kind: 'tram', len: 13 }], [])); const w = P.rigid('car', 0, 0, 0, 1, {}); assert.equal(P.standing(.5, .5, 0, .42, [], [w]).kind, 'wreck');
});
test('what comes at one faster than a shove throws one the way it goes; beside it, or behind, one is not', () => {
  const v = { vx: 12, vz: 0 }, c = P.standing(2.4, .2, 0, .42, [car(0, 0, v)], []); assert.ok(c.closing > P.THROW); const b = P.thrown(2.4, 0, .2, 0, c, { variant: 65 }, seeded(5)); assert.equal(b.kind, 'person'); assert.ok(b.v[0] > 7 && b.v[0] < 14 && b.v[1] > 2, b.v.join());
  assert.ok(P.standing(0, 1.2, 0, .42, [car(0, 0, v)], []).closing < 1, 'alongside'); assert.ok(P.standing(-2.4, 0, 0, .42, [car(0, 0, v)], []).closing < 0, 'behind');
  // As any other: the same car does the same, near enough, to somebody of the street's own (collide).
  const r = P.collide({ x: 0, z: 0, y: 0, yaw: Math.PI / 2, speed: 12, slip: 0, half: [.9, 2.2], mass: 1350 }, [{ kind: 'person', x: 2.3, y: 0, z: 0, h: 0, ref: {}, variant: 1 }], [], seeded(5)); assert.ok(Math.abs(r.spawn[0].v[0] - b.v[0]) < 2.5, r.spawn[0].v[0] + ' and ' + b.v[0]);
});
test('a blow may leave one standing, if the game says so; and it still counts', () => {
  const p = { kind: 'person', x: 0, y: 0, z: -1, h: 0, ref: 'p', variant: 1 }, r = P.burst({ x: 0, z: 0, y: 0, r: 1, aim: 0, arc: 1, v: 8, m: 110, spare: (t, q) => t === p && q.nz < 0 }, [p], [], seeded(2)); assert.equal(r.spawn.length + r.remove.length, 0); assert.ok(r.hits[0].spared);
});
test('some are thrown, some taunt, some swing back, some want a fight; the wilder, the fewer who only talk', () => {
  const of = (o) => { const n = { thrown: 0, taunt: 0, swing: 0, challenge: 0 }; for (let i = 0; i < 1000; i++) n[B.temper((i + .5) / 1000, o)]++; return n; }, a = of({ wild: 0 }), b = of({ wild: 1 }), h = of({ wild: .5, hard: true });
  for (const n of [a, b]) for (const k in n) assert.ok(n[k] > 60, k + ' ' + n[k]); assert.ok(b.swing + b.challenge > a.swing + a.challenge); assert.ok(h.thrown > 650, 'a hard one mostly throws');
});
const face = (o = {}) => B.bout({ me: { x: 0, z: 0 }, foe: { x: 0, z: -1.1, hp: 100 }, skill: 0, rnd: () => .99, ...o });
test('a jab lands and pushes; from too far it does not; held up, the guard takes most of it; at the last moment it turns it', () => {
  let b = face(), said = []; for (let i = 0; i < 20; i++) said.push(...b.step(1 / 60, { act: i ? null : 'jab' })); assert.ok(said.some((e) => e.how === 'hit' && e.by === 'me')); assert.ok(b.foe.hp < 96 && b.foe.z < -1.12);
  b = face({ foe: { x: 0, z: -3 } }); said = []; for (let i = 0; i < 12; i++) said.push(...b.step(1 / 60, { act: i ? null : 'jab' })); assert.ok(said.some((e) => e.how === 'missed')); assert.equal(b.foe.hp, 100);
  const swung = (guardFrom) => { const c = face(), all = []; c.foe.act = { k: 'swing', m: B.BLOWS.swing, t: 0, done: false }; for (let i = 0; i < 34; i++) all.push(...c.step(1 / 60, { guard: i >= guardFrom })); return { c, how: all.find((e) => e.type === 'blow' && e.by === 'foe') }; };
  const bare = swung(99), held = swung(0), late = swung(24); assert.equal(bare.how.how, 'hit'); assert.equal(held.how.how, 'blocked'); assert.equal(late.how.how, 'parried'); assert.ok(held.c.me.hp > bare.c.me.hp + 8); assert.equal(late.c.me.hp, 100); assert.ok(late.c.foe.stun > 0);
});
test('stepping back at the right moment, nothing lands; one’s wind runs out, and comes back', () => {
  const c = face(), all = []; c.foe.act = { k: 'jab', m: B.BLOWS.jab, t: 0, done: false }; for (let i = 0; i < 20; i++) all.push(...c.step(1 / 60, { slip: i === 1 })); assert.match(all.find((e) => e.type === 'blow').how, /slipped|missed/); assert.equal(c.me.hp, 100);
  const b = face({ foe: { x: 0, z: -9 } }); let n = 0; for (let i = 0; i < 240; i++) n += b.step(1 / 60, { act: 'swing' }).filter((e) => e.type === 'swing').length; assert.ok(n >= 3 && n < 6, n + ' swings in four seconds'); for (let i = 0; i < 240; i++) b.step(1 / 60, {}); assert.ok(b.me.wind > .95);
});
test('every fight ends; one who only stands there loses, one who fights well mostly wins, and nobody walks through a wall or the other', () => {
  const play = (skill, how, seed) => { const rnd = seeded(seed), b = B.bout({ me: { x: 0, z: 0 }, foe: { x: 0, z: -2.4, hp: 95 }, skill, rnd, free: (x) => Math.abs(x) < 1.6 }); let n = 0; while (!b.over && n++ < 60 * 180) { b.step(1 / 60, how(b, n)); assert.ok(Number.isFinite(b.me.x + b.me.z + b.foe.x + b.foe.z)); assert.ok(Math.abs(b.me.x) <= 1.6 && Math.abs(b.foe.x) <= 1.6); if (!(b.me.down > 0 || b.foe.down > 0)) assert.ok(b.gap > .6, 'not through one another ' + b.gap); } return b; };
  for (let i = 1; i < 9; i++) assert.equal(play(.5, () => ({}), i * 77).over, 'foe');
  let won = 0; for (let i = 1; i < 21; i++) { const b = play(.4, (q, n) => ({ along: q.gap > 1.15 ? 1 : 0, guard: !!(q.foe.act && !q.foe.act.done), act: !q.foe.act && q.gap < 1.2 && n % 24 === 0 ? (q.foe.stun > .2 ? 'swing' : 'jab') : null }), i * 131); assert.ok(b.over); if (b.over === 'me') won++; } assert.ok(won > 12, won + ' of 20');
});
test('enough hard ones, and one goes down; and gets up', () => { const b = face({ foe: { x: 0, z: -1.1, hp: 300 } }); let down = 0; for (let i = 0; i < 60 * 12; i++) { for (const e of b.step(1 / 60, { along: b.gap > 1.2 ? 1 : 0, act: b.gap < 1.3 ? 'swing' : null })) if (e.down) down++; } assert.ok(down >= 1); });
test('every way of standing in a fight is a whole pose', () => { const b = face(), out = new Float32Array(28); for (const q of [{}, { guard: true }, { stun: .3, hurtAt: 'hurt' }, { stun: .3, hurtAt: 'gut' }, { stun: .3, hurtAt: 'open' }, { slip: .2 }, { rise: .5 }, ...Object.keys(B.BLOWS).flatMap((k) => [.05, .2, .4, .7].map((t) => ({ act: { k, m: B.BLOWS[k], t } })))]) { B.stance({ ...b.me, ...q }, out, 1); assert.ok(out.every(Number.isFinite)); assert.equal(out[19], 2); } for (const k in B.BLOWS) for (const p of B.BLOWS[k].pose) assert.ok(M.HOLD[p], p); });

function town(o = {}) {
  const loose = P.world({ ground: () => 0, wall: () => null }), gone = [], said = [], rnd = seeded((o.seed || 11) * 7919), warm = [rnd(), rnd(), rnd()], q = { physics: P, rnd, el: null, y: () => 0, free: () => true, free2: () => true, pay: (n, l) => said.push(l), note: (t) => said.push(t), bubble: (z, t) => said.push(t), push() {}, wild: .6, me: { name: 'A' }, s: { x: 0, z: 0, y: 1.7, yaw: 0, pitch: 0, mode: 'walk', speed: 0, seeWalker: false, ask: {} }, render: { life: { remove: (r) => gone.push(r) }, loose, view: { x: 0, y: 2, z: 3, yaw: 0, asp: 1.6 }, throw: (v) => { q.s.down = { b: { v } }; return true; } }, busy: false };
  const N = B.create(q), run = (s, f) => { for (let i = 0; i < s * 60; i++) { f && f(i); if (q.s.down && !N.on && i % 60 === 59) q.s.down = null; N.tick(1 / 60); loose.update(1 / 60, 0, 0); } }; return { q, N, run, gone, said, loose };
}
const someone = (z = -1) => ({ kind: 'person', x: 0, y: 0, z, h: 0, ref: { list: [], o: {} }, variant: CZ.code(3, 5) }), punched = { nx: 0, nz: -1, v: 7 };
test('in the city: who stays standing is taken from the street, answers, and in the end goes; the named are left alone', () => {
  let kinds = new Set(); for (let i = 1; i < 60; i++) { const { N, run, gone, said, q } = town({ seed: i * 97 }), t = someone(); if (!N.spare(t, punched)) continue; assert.equal(gone.length, 1); assert.equal(q.render.fighters.length, 1); kinds.add(N.men[0].mood); assert.ok(said.length); run(.5); assert.ok(N.men[0].hold.every(Number.isFinite)); if (i % 12 === 0) { run(120); assert.equal(N.men.length, 0, 'gone in the end'); assert.equal(q.render.fighters, null); } } assert.equal(kinds.size, 3, [...kinds].join());
  const { N } = town(), t = someone(); t.ref.o.script = () => ({}); for (let i = 0; i < 30; i++) assert.equal(N.spare(t, punched), false);
  // Whoever one walks up to has a name by then (islandflight.js gives it, to be talked to): they fight all the same, and under it.
  let n = 0; for (let i = 1; i < 60; i++) { const w = town({ seed: i * 97 }), p = someone(); p.ref.o.who = { name: 'Ada Moss' }; if (w.N.spare(p, punched)) { n++; assert.equal(w.N.men[0].name, 'Ada Moss'); } } assert.ok(n > 25, n + ' of 59');
});
function challenged() { for (let i = 1; ; i++) { const w = town({ seed: i * 31 }); if (w.N.spare(someone(-2), punched) && w.N.men[0].mood === 'challenge') { w.run(2); assert.equal(w.N.dare, w.N.men[0]); return w; } } }
test('a challenge can be let pass, or taken: then the camera goes to the side, the feet are the fight’s, and it is over when it is over', () => {
  const a = challenged(); a.N.decline(); assert.equal(a.N.accept(), false);
  const w = challenged(), { N, q, run } = w; assert.equal(N.accept(), true); assert.ok(N.on); assert.equal(q.s.still, true); assert.equal(q.s.seeWalker, true); run(1.5); assert.ok(q.s.cam && q.s.cam.k > .9); { const c = q.s.cam, F = N.fight.B, along = Math.abs((c.x - (F.me.x + F.foe.x) / 2) * F.nx + (c.z - (F.me.z + F.foe.z) / 2) * F.nz); assert.ok(along < .6, 'square to them'); } assert.ok(q.render.keepOff.length);
  N.fight.B.foe.hp = 1; for (let i = 0; i < 1200 && N.on && !N.fight.over; i++) { q.s.ask = { forward: 0, side: 0 }; const F = N.fight.B, c = q.s.cam, r = Math.cos(c.yaw) * F.nx + Math.sin(c.yaw) * F.nz; q.s.ask.side = F.gap > 1.1 ? Math.sign(r) : 0; N.key({ code: 'KeyF' }); F.me.hp = 100; run(1 / 60); if (q.s.down) { q.s.down = null; N.struck({ kind: 'up' }); } } assert.ok(N.fight.over && N.fight.B.over === 'me', 'won'); run(4); assert.equal(N.on, false); assert.equal(q.s.still, false); assert.equal(q.s.cam, null); assert.equal(q.s.fist, null); assert.equal(q.s.seeWalker, false); assert.equal(N.pack().won, 1); assert.equal(N.men.length, 0); assert.ok(w.loose.bodies.length, 'and lies there');
});
test('walking away ends it, and a car through the middle of it counts', () => { const { N, q, run } = challenged(); N.accept(); run(1); N.struck({ kind: 'bus', speed: 9 }); assert.ok(N.fight.B.me.hp <= 70 && N.fight.B.me.body); N.struck({ kind: 'up' }); assert.equal(N.fight.B.me.body, null); N.key({ code: 'Escape' }); assert.equal(N.on, false); run(3); assert.equal(q.s.cam, null); });
test('the page and the worker have it, and the engine holds one on foot out of the traffic', () => { assert.ok(read('games/pigeoncity/index.html').includes('brawl.js')); assert.ok(read('sw.js').includes('games/pigeoncity/brawl.js')); assert.match(read('islandtravel.js'), /surface\.solids\?\./); assert.match(read('islandflight.js'), /PH\.standing\(s\.x,s\.z/); });
