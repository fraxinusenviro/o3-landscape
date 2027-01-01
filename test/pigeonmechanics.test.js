/* node --test test/pigeonmechanics.test.js — Pigeon City's garages and backyard mechanics (4.10): where they are, what they ask, what they do. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const G = '../games/pigeoncity/', I = require('../island.js'), C = require('../city.js'), WK = require('../cityworks.js'), DMG = require('../cardamage.js'), W = require(G + 'world.js'), Play = require(G + 'play.js'), M = require(G + 'mechanics.js'), Score = require(G + 'score.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let made = null; const city = () => made || (made = (() => { const g = I.generate(W.params(I, C)), place = Play.ready({ g, mode: 'story', seed: 1, I }); Play.freeway(place); Play.wilds(place); Play.infra(place); Play.winds(place); Play.waters(place); const was = JSON.stringify([place.L.sites, place.L.items, place.L.at]), L = Play.mechanics(place); return { g, place, L, was, at: W.ground(g) }; })());
const wreck = (n = 3) => { const D = DMG.fresh(); for (let i = 0; i < n; i++) DMG.hit(D, null, [2.2, null, (i % 3 - 1) * .5], [-1, 0, 0], 12); return D; };
test('the story’s city has garages and backyards, each apart from the others, and nothing has moved for them', () => {
  const { L, place, was } = city(), n = (k) => L.filter((m) => m.kind === k).length; assert.ok(n('garage') >= 3, 'garages ' + n('garage')); assert.ok(n('yard') >= 3, 'yards ' + n('yard')); assert.equal(JSON.stringify([place.L.sites, place.L.items, place.L.at]), was); assert.equal(Play.mechanics(place), L, 'laid once');
  for (const a of L) for (const b of L) if (a !== b && a.kind === b.kind) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 250); assert.equal(place.places.filter((p) => p.mech).length, L.length, 'on the map');
});
test('they stand on dry, level ground by a street, clear of every house and of the street itself', () => {
  const { L, at } = city(); for (const m of L) { assert.ok(at.dry(m.x, m.z)); const s = at.street(m.x, m.z); assert.ok(s && s.gap > m.r * .7 && s.gap < 30, m.id + ' ' + (s && s.gap)); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; assert.ok(!at.built(m.x + Math.cos(a) * m.r * .7, m.z + Math.sin(a) * m.r * .7, 0), m.id); } const f = Math.atan2(s.x - m.x, -(s.z - m.z)); assert.ok(Math.cos(f - m.yaw) > .7, m.id + ' looks at the street'); }
});
test('each is a whole shape within its place, and its walls are where they are drawn', () => {
  const { L, at } = city(); for (const m of L) { const q = M.build(m, { y: at.y }), n = q.verts.length / WK.STRIDE; assert.ok(n > 800 && n < 16000, m.id + ' ' + n); assert.ok(q.verts.every(Number.isFinite)); assert.ok(Math.max(...q.indices) < n); let far = 0; for (let i = 0; i < q.verts.length; i += WK.STRIDE) far = Math.max(far, Math.hypot(q.verts[i] - m.x, q.verts[i + 2] - m.z)); assert.ok(far < m.r + 2.6, m.id + ' ' + far); for (const [x, z] of M.solid(m)) assert.ok(Math.hypot(x - m.x, z - m.z) < m.r); }
});
test('a garage makes it as new and is paid in mayhem; a backyard gets it going, for intel, and it shows', () => {
  for (const kind of ['garage', 'yard']) {
    const D = wreck(), before = JSON.parse(JSON.stringify(D)), owned = new Map([['raptor', D]]), S = Score.create(); S.award(5000, 'x', 'mayhem'); S.award(5000, 'x', 'intel'); const rank = S.rank(), total = S.total(); let asked = null, saves = 0; const s = { mode: 'drive', x: 0, z: 0, speed: 0, vehicleId: 'raptor', vehicle: { name: 'Raptor' } };
    const X = M.create({ L: [{ id: 'a', kind, x: 3, z: 0, r: 9, name: 'N' }], S, pick: (l) => l[0], note() {}, choose: (e) => { asked = e; }, chime() {}, save: () => saves++, course: () => 'north', s, render: { harm: { owned } } });
    const n = X.near(); assert.equal(n.label, 'Have it mended'); n.run(); assert.match(asked.text, /window|dent|lamp/); asked.pick(0); const cost = M.price(before, kind), side = kind === 'garage' ? 'mayhem' : 'intel'; assert.equal(S.balance(side), 5000 - cost); assert.equal(S.total(), total); assert.equal(S.rank(), rank); assert.equal(saves, 1);
    if (kind === 'garage') assert.ok(!owned.has('raptor')); else { const q = owned.get('raptor'); assert.ok(q.wear < before.wear * .3 && q.steam === 0 && q.dents.length && DMG.drive(q).top > DMG.drive(before).top); }
    s.speed = 20; assert.equal(X.near(), null, 'not at speed');
  }
});
test('one who cannot pay is sent away, free play is free, and a garage is shut to the hunted', () => {
  const D = wreck(), owned = new Map([['r', D]]), s = { mode: 'drive', x: 0, z: 0, speed: 0, vehicleId: 'r', vehicle: {} }, said = []; let asked = null; const S = Score.create(), base = { L: [{ kind: 'garage', x: 0, z: 0, r: 9, name: 'N' }], S, pick: (l) => l[0], note: (t) => said.push(t), choose: (e) => { asked = e; }, chime() {}, save() {}, course: () => '', s, render: { harm: { owned } } };
  M.create(base).near().run(); assert.match(asked.text, /short/); asked.pick(0); assert.ok(owned.has('r')); asked = null; M.create({ ...base, hunted: true }).near().run(); assert.equal(asked, null); assert.match(said.pop(), /Lose them/); M.create({ ...base, free: true }).near().run(); asked.pick(0); assert.ok(!owned.has('r')); assert.equal(S.balance('mayhem'), 0);
});
test('the worse the wreck the more it costs, a backyard less than a garage, and a saved wreck is the same wreck', () => {
  const a = wreck(1), b = wreck(6); assert.ok(M.price(b, 'garage') > M.price(a, 'garage')); assert.ok(M.price(b, 'yard') < M.price(b, 'garage')); assert.equal(M.price(DMG.fresh(), 'garage'), 0); const q = M.tidy(JSON.parse(JSON.stringify(M.keep(b)))); assert.equal(q.dents.length, b.dents.length); assert.ok(Math.abs(q.wear - b.wear) < .001); assert.equal(M.price(q, 'garage'), M.price(b, 'garage')); for (const bad of [null, {}, { hits: 1 }, { hits: 2, dents: [{ p: 'x' }] }]) { const r = M.tidy(bad); assert.ok(r === null || r.dents.length === 0); }
});
test('what was spent is kept with the game, and a game from before has spent nothing', () => {
  const S = Score.create(); S.award(900, 'x', 'mayhem'); assert.ok(S.spend(400, 'mayhem')); assert.ok(!S.spend(600, 'mayhem')); assert.ok(!S.spend(1, 'lore')); const T = Score.create(); T.unpack(JSON.parse(JSON.stringify(S.pack()))); assert.equal(T.balance('mayhem'), 500); const old = S.pack(); delete old.spent; const U = Score.create(); U.unpack(old); assert.equal(U.balance('mayhem'), 900); S.fine(1e6); assert.ok(S.balance('mayhem') >= 0);
});
test('every letter the sign painter needs is there, and the file is on the page and kept', () => { for (const c of 'MECHANICFIXCARSTIRESDENTSGLASS') assert.ok(M.ABC[c], c); for (const k in M.ABC) for (const s of M.ABC[k].split(' ')) assert.match(s, /^[0-4][0-6][0-4][0-6]$/, k); const p = read('games/pigeoncity/index.html'); assert.ok(p.indexOf('pigeoncity/mechanics.js') > 0 && p.indexOf('pigeoncity/mechanics.js') < p.indexOf('pigeoncity/play.js')); assert.ok(read('sw.js').includes("'./games/pigeoncity/mechanics.js'")); });

test('with vehicle damage off there is nothing to mend; on again, it is as it was left (4.10.1)', () => {
  const harm = { owned: new Map([['r', wreck()]]), on: false }, X = M.create({ L: [{ kind: 'garage', x: 0, z: 0, r: 9, name: 'N' }], s: { mode: 'drive', x: 0, z: 0, speed: 0, vehicleId: 'r', vehicle: {} }, render: { harm } });
  assert.equal(X.damage, null); assert.equal(X.near().label, 'Talk to the mechanic'); assert.ok(X.pack().r, 'and still saved'); harm.on = true; assert.ok(X.damage.hits); assert.equal(X.near().label, 'Have it mended');
  const F = read('islandflight.js'); assert.ok(F.includes('!harm.on||s.vehicle.walker') && F.includes('showHarm(harm.on?') && F.includes('D=harm.on&&owned'));
});
test('the brigade drives the streets\u2019 own fire engine (4.10.1)', () => {
  const E = read('games/pigeoncity/elements.js'), n = +/ENGINE = (\d+)/.exec(E)[1]; assert.equal(require('../cityactivity.js').CARS[n][0], 8.72); assert.ok(read('games/pigeoncity/play.js').includes('share(engines)'));
});
