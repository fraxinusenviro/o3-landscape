/* node --test test/pigeonwilds.test.js — Pigeon City's old stones (3.2): where they stand, what they are made of, how they are found and what they pay. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const G = '../games/pigeoncity/', I = require('../island.js'), C = require('../city.js'), WK = require('../cityworks.js'), W = require(G + 'world.js'), X = require(G + 'wilds.js'), Play = require(G + 'play.js'), Score = require(G + 'score.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let made = null; const city = () => made || (made = (() => { const g = I.generate(W.params(I, C)), place = Play.ready({ g, mode: 'story', seed: 1, I }), before = JSON.stringify([place.L.sites, place.L.items]); Play.freeway(place); const was = JSON.stringify([place.L.sites, place.L.items].slice(0, 1)), L = Play.wilds(place); return { g, place, L, before, was, y: W.ground(g).y }; })());

test('the story’s country has all of them: fourteen great stones, and the seven signs three times', () => {
  const { L, place, was } = city(), n = (s) => L.filter((w) => w.set === s).length; assert.equal(n('great'), 14); for (const s of ['turf', 'bearing', 'staves']) { assert.equal(n(s), 7, s); assert.equal(new Set(L.filter((w) => w.set === s).map((w) => w.symbol)).size, 7); }
  assert.equal(new Set(L.map((w) => w.id)).size, L.length); for (const w of L) assert.ok(w.name && w.say && !/undefined/.test(w.name + w.say), w.id); assert.equal(JSON.stringify([place.L.sites]), was, 'the story’s own places are where they were'); assert.equal(Play.wilds(place), L, 'they are laid once');
});
test('they stand in the open: dry, away from the houses, off the streets, the freeway and each other', () => {
  const { L, g, place } = city(), at = W.ground(g), P = WK.plan(g);
  for (const w of L) { assert.ok(at.dry(w.x, w.z), w.id); assert.ok(!at.built(w.x, w.z, 20), w.id + ' by a house'); const s = at.street(w.x, w.z); assert.ok(!s || s.gap > w.r, w.id + ' on a road'); if (g.freeway) { const f = g.freeway.near(w.x, w.z); assert.ok(!f || Math.abs(f.w) > w.r + 14, w.id + ' under the freeway'); }
    for (const q of L) if (q !== w) assert.ok(Math.hypot(q.x - w.x, q.z - w.z) > q.r + w.r, w.id + ' and ' + q.id); for (const q of place.L.sites) assert.ok(Math.hypot(q.x - w.x, q.z - w.z) > (q.r || 0) + w.r, w.id + ' and ' + q.id); }
  P.reindex(); for (const list of P.byChunk.values()) for (const q of list) for (const w of L.concat(place.L.sites)) assert.ok(Math.hypot(q.x - w.x, q.z - w.z) >= w.r, q.kind + ' in ' + w.id + ', once the furniture is dealt out again');
});
test('the same number puts them in the same places, another elsewhere; the bearing stones point to the First Nest', () => {
  const { g, place, L } = city(), lay = (seed) => X.lay(g, { seed, aim: { x: 0, z: 0 } }); assert.deepEqual(lay(3), lay(3)); assert.notDeepEqual(lay(3).map((w) => w.x), lay(4).map((w) => w.x)); const nest = place.L.sites.find((q) => q.id === 'nest');
  for (const w of L.filter((q) => q.set === 'bearing')) { const d = Math.hypot(nest.x - w.x, nest.z - w.z); assert.ok(Math.hypot(w.x + Math.sin(w.yaw) * d - nest.x, w.z - Math.cos(w.yaw) * d - nest.z) < 1, w.id); }
});
test('each is a whole shape on the ground it stands on, no larger than its place, and solid where it looks it', () => {
  const { L, y } = city(); for (const w of L) { const m = X.build(w, { y }), n = m.verts.length / WK.STRIDE; assert.ok(n > 40 && n < 14000, w.id + ' ' + n); assert.ok(m.verts.every(Number.isFinite), w.id); assert.ok(m.indices.length % 3 === 0 && Math.max(...m.indices) < n); let far = 0; for (let i = 0; i < m.verts.length; i += WK.STRIDE) far = Math.max(far, Math.hypot(m.verts[i] - w.x, m.verts[i + 2] - w.z)); assert.ok(far < w.r + 3, w.id + ' reaches ' + far.toFixed(1)); for (const [a, b] of X.solid(w)) assert.ok(Math.hypot(a - w.x, b - w.z) < w.r + 1, w.id); if (w.set !== 'turf') assert.ok(X.solid(w).length, w.id); }
});
test('one is come upon on foot or at the wheel from beside it; a figure in the turf from the air too', () => {
  const g = { set: 'great', x: 0, z: 0, r: 10 }, t = { set: 'turf', x: 0, z: 0, r: 19 }; assert.ok(X.seen(g, { x: 15, z: 0, up: 0 })); assert.ok(!X.seen(g, { x: 40, z: 0, up: 0 })); assert.ok(!X.seen(g, { x: 0, z: 0, up: 120 })); assert.ok(X.seen(t, { x: 60, z: 0, up: 120 })); assert.ok(!X.seen(t, { x: 60, z: 0, up: 0 }));
});
test('a find pays lore once; a set and the last of all pay more; and a saved game remembers', () => {
  const { L } = city(), S = Score.create(), pay = (w) => S.find(w, X.worth(L, S.state.finds, w), [X.SETPAYS, X.ALLPAYS]); assert.equal(pay(L[0]).length, 1); assert.equal(S.state.lore, L[0].pays); assert.equal(pay(L[0]), null); assert.equal(S.state.lore, L[0].pays); assert.equal(X.next(L, S.state.finds, L[1].x, L[1].z), L[1]);
  for (const w of L.slice(1)) pay(w); assert.equal(S.state.lore, L.reduce((n, w) => n + w.pays, 0) + 4 * X.SETPAYS + X.ALLPAYS); assert.equal(X.next(L, S.state.finds, 0, 0), null); assert.equal(S.sum().total, S.state.lore); assert.equal(S.sum().finds, L.length);
  const T = Score.create(); T.unpack(JSON.parse(JSON.stringify(S.pack()))); assert.equal(T.state.lore, S.state.lore); assert.deepEqual([...T.state.finds], [...S.state.finds]); const old = S.pack(); delete old.lore; delete old.finds; const U = Score.create(); U.unpack(JSON.parse(JSON.stringify(old))); assert.equal(U.state.lore, 0, 'a game from before there were any'); assert.equal(U.state.finds.size, 0);
});
test('each great stone has its engraving, and the small ones have none', () => { for (const w of city().L) { const p = X.plate(w); assert.equal(!!p, w.set === 'great'); if (p) { assert.ok(X.PLATES.includes(p)); assert.ok(fs.existsSync(path.join(__dirname, '..', 'games/pigeoncity/art/plate-' + p + '.webp')), p); } } });
test('the file is on the page, before what plays it, and is kept', () => { const p = read('games/pigeoncity/index.html'); assert.ok(p.indexOf('pigeoncity/wilds.js') > p.indexOf('pigeoncity/shapes.js') && p.indexOf('pigeoncity/wilds.js') < p.indexOf('pigeoncity/play.js')); assert.ok(read('sw.js').includes("'./games/pigeoncity/wilds.js'")); });
test('the lore radar points to the nearest that is not found, tells more the nearer it is, and falls silent after the last', () => {
  const at = (id, x, z, set = 'great', r = 10) => ({ id, x, z, set, r }), L = [at('n', 0, -500), at('e', 200, 0, 'bearing', 0), at('w', -3000, 0)], F = new Set(), q = X.radar(L, F, 0, 0);
  assert.deepEqual(q.map((k) => k.w.id), ['e', 'n', 'w']); assert.ok(Math.abs(q[0].a - Math.PI / 2) < 1e-9 && q[1].a < 1e-9 && Math.abs(q[2].a - Math.PI * 1.5) < 1e-9); assert.equal(q[0].d, 200); assert.equal(q[1].d, 490, 'to its edge'); assert.ok(q[0].near > q[1].near && q[2].near === 0);
  assert.deepEqual(X.reading(q[0]), { far: '200 m', what: 'Bearing stone' }); assert.deepEqual(X.reading(q[1]), { far: '500 m', what: 'Something old' }); assert.equal(X.reading(q[2]).far, '3.0 km'); assert.equal(X.reading(X.radar(L, F, 196, 0)[0]).far, 'Right here');
  assert.ok(X.beat(1) > .3 && X.beat(1) < X.beat(.5) && X.beat(.5) < X.beat(0)); F.add('e'); assert.equal(X.radar(L, F, 0, 0)[0].w.id, 'n'); F.add('n').add('w'); assert.deepEqual(X.radar(L, F, 0, 0), []);
  const C2 = city().L; for (const w of C2) { const k = X.radar(C2, new Set(), w.x, w.z)[0]; assert.equal(k.w, w); assert.equal(X.reading(k).what.length > 5, true); }
});
