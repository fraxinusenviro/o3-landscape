/* node --test test/pigeonstory.test.js — Pigeon City's story: the one city it is set in, every mission played through by a robot, saved games, the guards, and that an update reaches a device whole. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), G = '../games/pigeoncity/';
const I = require('../island.js'), C = require('../city.js'), WK = require('../cityworks.js'), W = require(G + 'world.js'), S = require(G + 'story.js'), QE = require(G + 'quest.js'), SH = require(G + 'shapes.js'), Save = require(G + 'save.js'), Play = require(G + 'play.js');
let made = null;
/** The story's city, laid out once. */
function city() {
  if (made) return made; const g = I.generate(W.params(I, C)), print = W.print(g); W.shape(g, I); const cross = W.christen(g, { story: true, seed: 1 }); WK.plan(g);
  const D = W.districts(g, true), V = W.survey(g, D), L = W.lay(g, { story: true, seed: 1, D, cross, things: QE.things(S, cross), lost: S.LOST.story }); W.settle(g, L, WK, SH.solid); return (made = { g, print, cross, D, V, L });
}
const valves = (s) => SH.drains().map((q) => SH.turn(s, ...q));

test('the story is always set in the same city, with the streets it speaks of', () => {
  const { g, print, L, V, D } = city(); assert.equal(print, W.STORY.print, 'the generator makes another city now: the story\'s places must be looked at again');
  const names = new Set(g.roads.map((r) => r.name)); for (const n of W.NAMED) assert.ok(names.has(n), n); assert.ok(V.pieces.length > 1000);
  for (const k of Object.keys(S.PLACES)) assert.ok(L.at[k], k + ' is somewhere'); assert.equal(L.sites.filter((s) => s.tier === 5).length, 7); assert.ok(L.sites.length > 50); assert.ok(L.items.length > 50);
  for (const s of L.sites) assert.ok(W.districtAt(D, s.x, s.z), s.id + ' is in a district');
});
test('what is walked is remembered, and can be put away and taken out', () => {
  const { g, D, cross } = city(), a = W.survey(g, D), b = W.survey(g, D); assert.equal(a.share(), 0); a.visit(cross.x, cross.z); assert.ok(a.share() > 0 && a.share() < .05); b.unpack(JSON.parse(JSON.stringify(a.pack()))); assert.equal(b.share(), a.share());
});
test('a way leads along the streets from one side of town to the other', () => {
  const { g, L } = city(), a = L.at['@archie'] || Object.values(L.at)[0], b = L.sites.find((s) => s.id === 'eye'), way = W.ways(g).from(a.x, a.z, b.x, b.z); assert.ok(way && way.length > 3, 'a way');
});
test('every mission names people, places and things there are', () => {
  const ids = new Set(S.MISSIONS.map((m) => m.id)); assert.equal(ids.size, S.MISSIONS.length); assert.ok(Object.keys(S.ENDINGS).length >= 5);
  for (const m of S.MISSIONS) { assert.ok(S.PEOPLE[m.by], m.id + ': ' + m.by); assert.ok(m.steps.length, m.id); for (const s of m.steps) if (s.who) assert.ok(S.PEOPLE[s.who], m.id + ': ' + s.who); }
});
test('the whole story can be played through, by a robot that only does what it is asked', () => {
  const { L } = city(); let ask = null; const Q = QE.create({ S, W, L, emit: (t, d) => { if (t === 'ask') ask = d; }, valves });
  const me = { x: 0, z: 0, mode: 'walk', yaw: 0, up: 0, speed: 0 }, go = (p) => { me.x = p.x; me.z = p.z; Q.tick(.05, me); }, act = () => { const a = Q.act(me); assert.ok(a, 'something to do here'); a.run(); };
  for (let n = 0; n < 400; n++) {
    const on = Q.actives()[0];
    if (!on) { const o = Q.offers()[0]; if (!o) break; go(Q.whereIs(o.by)); const t = Q.talk(o.by); for (let k = 0; k < 20 && !t.over && !Q.actives().length; k++) { const y = t.choices.findIndex((c) => c.next === '!yes'); t.choose(y >= 0 ? y : 0); } assert.ok(Q.actives().length, 'cannot accept ' + o.id); continue; }
    const s = Q.step(on.id), goal = Q.goal(on.id), here = () => Q.step(on.id) === s;
    if (s.do === 'talk') { go(Q.whereIs(s.who)); const t = Q.talk(s.who); for (let i = 0; i < 20 && !t.over; i++) t.choose(0); }
    else if (s.do === 'go' || s.do === 'look') { go(goal); if (s.do === 'look' && here()) { act(); if (here()) { Q.give('crumb', 3); act(); } } }
    else if (s.do === 'follow') go(goal.follow);
    else if (s.do === 'take') { go(goal); if (s.at) act(); else for (let i = 0; i < 8 && here(); i++) go(Q.goal(on.id)); }
    else if (s.do === 'snap') { go(goal); act(); }
    else if (s.do === 'hit') Q.hit('car', 'drive');
    else if (s.do === 'seek') { go(Q.cross(s)); act(); }
    else if (s.do === 'end') { go(goal); act(); assert.ok(Q.endings().length); assert.ok(Q.end('return').name); }
    else if (s.do === 'puzzle') {
      const p = Q.placeOf(s.at, on);
      if (s.kind === 'choose') { go(p); act(); ask.pick(0); assert.ok(here(), 'a wrong answer does not open it'); ask.pick(s.right); }
      else if (s.kind === 'order') for (const i of [1, ...s.order]) { const v = SH.turn(p, ...SH.drains()[i]); go({ x: v[0], z: v[1] }); act(); }
      else if (s.kind === 'aim') for (const t of s.targets) { go(p); const v = Q.placeOf(t); me.yaw = Math.atan2(v.x - me.x, -(v.z - me.z)); for (let i = 0; i < 30 && here(); i++) Q.tick(.05, me); }
      else if (s.kind === 'round') for (let a = 0; here() && a < 25; a += .02) { me.x = p.x + Math.sin(-a) * 6; me.z = p.z - Math.cos(-a) * 6; Q.tick(.05, me); }
      else if (s.kind === 'between') { go(p); me.yaw = p.yaw; for (let i = 0; i < 70 && here(); i++) Q.tick(.05, me); }
      else if (s.kind === 'land') { me.mode = 'fly'; me.up = 60; go(p); me.mode = 'walk'; me.up = 0; go(p); }
    }
  }
  assert.deepEqual(S.MISSIONS.map((m) => m.id).filter((id) => !Q.state.done[id]), []); assert.ok(Q.state.ending); assert.ok(JSON.stringify(Q.state).length < 6000);
});
test('a story put away in the middle goes on where it was', () => {
  const { L } = city(), a = QE.create({ S, W, L, emit() {}, valves }), first = a.offers()[0]; a.start(first.id); a.give('crumb', 4, true);
  const b = QE.create({ S, W, L, emit() {}, valves, state: JSON.parse(JSON.stringify(a.state)) }); assert.deepEqual(b.state.active, a.state.active); assert.equal(b.have('crumb'), a.have('crumb')); assert.equal(b.goal(first.id).text, a.goal(first.id).text);
});
test('a random city has small jobs for those who ask', () => {
  const g = I.generate(Object.assign(W.params(I, C), { seed: 77 })); W.christen(g, { story: false, seed: 77 }); WK.plan(g); const jobs = QE.jobs(S, g, W.districts(g, false), 77, W); assert.ok(jobs.missions.length >= 6); for (const m of jobs.missions) assert.ok(jobs.people[m.by], m.id);
});
test('saved games: three back, three slots, a file; a broken one is refused in words', () => {
  const m = new Map(), store = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }, K = Save.create(store), game = (when, x = 1) => ({ v: 1, version: '2.9.0', when, mode: 'story', quest: {}, at: { x, z: 2 }, head: { title: 'T' + x } });
  assert.equal(K.latest(), null); for (let i = 0; i < 40; i++) K.auto(game(i * 60e3, i)); const L = K.list(); assert.equal(L.length, 3); assert.equal(K.latest('story').head.title, 'T39'); assert.ok(L[0].when - L[1].when <= 6 * 60e3 && L[1].when > L[2].when); assert.equal(K.latest('random'), null);
  assert.ok(K.put('slot1', game(9e9, 7))); assert.equal(K.latest().id, 'slot1'); K.drop('slot1'); assert.equal(K.get('slot1'), null);
  assert.ok(K.shelve('story')); assert.equal(K.get('slot1').head.title, 'T39', 'the last story is put by before another'); assert.ok(K.put('slot2', game(1)) && K.put('slot3', game(2))); K.drop('slot1'); K.put('slot1', game(3)); assert.equal(K.shelve('story'), false, 'nowhere to put it'); for (const k of K.slots) K.drop(k);
  const back = Save.fromText(Save.toText(game(5, 3))); assert.equal(back.at.x, 3); assert.throws(() => Save.fromText('{'), /not a saved game/); assert.throws(() => Save.fromText('{"a":1}'), /not a Pigeon City/); assert.throws(() => Save.fromText('{"game":"Pigeon City","v":1}'), /damaged/); assert.throws(() => Save.fromText('{"game":"Pigeon City","v":99}'), /newer/);
  m.set('pigeoncity.save.slot2', 'rubbish'); assert.equal(K.get('slot2'), null); assert.equal(Save.create({ getItem: () => null, setItem() { throw Error('full'); }, removeItem() {} }).put('slot1', game(1)), false, 'a full device says so');
});
test('the guards: at their rite until provoked, then after you, and home again', () => {
  const site = { x: 0, z: 0, r: 6, yaw: 0, tier: 4, guards: 3 }, Z = Play.posts(site); assert.equal(Z.length, 3); let shoves = 0; const c = { site, hot: false, blocked: () => false, say() {}, shove() { shoves++; } }, me = { x: 14, z: 0, up: 0, mode: 'walk' };
  const run = (n) => { for (let i = 0; i < n; i++) for (const z of Z) Play.guard(z, .05, me, c); }; run(40); assert.ok(Z.every((z) => z.state === 'rite')); assert.equal(shoves, 0);
  c.hot = true; run(200); assert.ok(Z.every((z) => z.state === 'chase')); assert.ok(shoves > 0); c.hot = false; run(900); assert.ok(Z.every((z) => z.state === 'rite'), 'home again');
});
test('an update reaches a device whole: the page knows its version, and no stale copy is kept', () => {
  const page = read('games/pigeoncity/index.html'), v = /OZONE_VERSION = '([^']+)'/.exec(read('version.js'))[1], sw = read('sw.js'); assert.equal(/data-version="([^"]+)"/.exec(page)[1], v, 'the page\'s data-version is that of version.js');
  assert.ok(page.indexOf('src="version.js"') < page.indexOf('sessionStorage.getItem(k)')); assert.match(sw, /cache:'reload'/); assert.match(sw, /cache:'no-cache'/); assert.ok(!/respondWith\(caches\.match/.test(sw), 'only this version\'s own cache is asked');
});
