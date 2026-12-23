/* node --test test/pigeonanswer.test.js — what Pigeon City does about you: the wardens, those who follow, and how strange it gets. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const G = '../games/pigeoncity/', Chase = require(G + 'chase.js'), Strange = require(G + 'strange.js'), SH = require(G + 'shapes.js'), Score = require(G + 'score.js'), T = require(G + 'story.js'), W = require(G + 'world.js'), Act = require('../cityactivity.js'), AM = require('../atmosphere.js');
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647), DT = 1 / 30;
/** Streets on a square grid, 60 m apart. */
function grid() { const roads = [], n = 12, D = 60, N = n * D / 2; for (let i = 0; i <= n; i++) for (let j = 0; j < n; j++) { const a = i * D - N, b = j * D - N; roads.push({ city: true, line: [[a, b], [a, b + D]] }, { city: true, line: [[b, a], [b + D, a]] }); } return W.ways({ roads }); }
function chase(o = {}) { const w = grid(), ev = [], C = Chase.create({ path: w.from, nodes: w.nodes, blocked: () => false, rnd: seeded(11), emit: (t, e) => ev.push([t, e]), ...o }); return { C, ev, me: { x: 0, z: 0, up: 0, mode: 'walk', speed: 0, yaw: 0 } }; }
const run = (q, h, sec, each) => { for (let t = 0; t < sec; t += DT) { if (each) each(t); h = q.C.tick(DT, q.me, h); if (q.ev.some((e) => e[0] === 'caught' || e[0] === 'lost')) break; } return h; }, had = (q, t) => q.ev.some((e) => e[0] === t);

test('the wardens: nobody comes for a small thing; for a large one they come, get out, and have you if you stand there', () => {
  let q = chase(); run(q, 20, 20); assert.equal(q.C.state, 'calm'); assert.equal(q.C.cars.length, 0);
  q = chase(); const h = run(q, 60, 120); assert.ok(had(q, 'hunt') && had(q, 'out') && had(q, 'caught'), JSON.stringify(q.ev.map((e) => e[0]))); assert.equal(h, 0); assert.equal(q.C.state, 'calm'); assert.equal(q.C.cars.length + q.C.men.length, 0);
  run({ ...q, ev: [] }, 60, 5); assert.equal(q.C.state, 'calm', 'and one is let be for a while afterwards');
});
test('the wardens: they are lost by going fast, or up, and it pays; more of them for more mayhem', () => {
  const up = chase(); run(up, 60, 90, (t) => { if (t > 12) { up.me.mode = 'fly'; up.me.up = 80; } }); assert.ok(had(up, 'lost')); assert.equal(up.C.level, 0);
  assert.deepEqual([0, 25, 45, 65, 85].map(Chase.level), [0, 1, 2, 3, 4]); const many = chase({ blocked: () => false }); many.me.up = 30; many.me.mode = 'fly'; run(many, 90, 25); assert.equal(many.C.cars.length, 4);
});
test('the wardens: a car that is struck leaves the hunt and makes it worse; switched off, nobody comes', () => {
  const q = chase(); let h = run(q, 50, 8); const n = q.C.cars.length; assert.ok(n > 0); q.C.cars.splice(0, 1); const h2 = q.C.tick(DT, q.me, h); assert.ok(had(q, 'wreck')); assert.ok(h2 >= h + 5);
  q.C.on = false; q.C.tick(DT, q.me, 90); assert.equal(q.C.cars.length, 0); run(q, 90, 5); assert.equal(q.C.state, 'calm');
});
test('what was struck is worth more the harder it was, and less when it was only struck in turn', () => {
  const p = (speed) => [{ kind: 'person', speed }]; assert.ok(Chase.heat(p(20), 'drive') > Chase.heat(p(4), 'drive')); assert.ok(Chase.heat(p(10), 'chain') < Chase.heat(p(10), 'drive')); assert.ok(Chase.heat(Array(40).fill(p(30)[0]), 'drive') <= 14); assert.equal(Chase.heat([], 'drive'), 0);
});
test('those who follow keep their distance, look at you, and are gone when you go to them', () => {
  assert.deepEqual([0, 30, 50, 70].map(Chase.followers), [0, 1, 2, 3]); const f = { x: 0, z: 60, keep: 30 }, me = { x: 0, z: 0 }; let gone = null; const c = { blocked: () => false, gone: (q, near) => { gone = near; } };
  for (let i = 0; i < 900; i++) Chase.follow(f, DT, me, c); assert.ok(!f.away && f.d > 28 && f.d < 34, String(f.d)); me.z = f.z - 8; Chase.follow(f, DT, me, c); assert.ok(f.away); assert.equal(gone, true);
});
test('strangeness: a little more at each stage, one thing at a time, and never while one is busy', () => {
  assert.deepEqual([0, 19, 20, 45, 60, 80, 100].map(Strange.stage), [0, 0, 1, 2, 3, 4, 5]); assert.equal(Strange.SAID.length, Strange.STAGES.length);
  const seen = (r, c) => { const X = Strange.create(seeded(5)), out = new Set(); let last = -99, gap = 1e9; for (let t = 0; t < 3600; t += .1) { const id = X.tick(.1, r, c); if (id) { out.add(id); gap = Math.min(gap, t - last); last = t; } } return [out, gap]; };
  assert.deepEqual([...seen(5, { mode: 'walk' })[0]], ['gaze']); const [all, gap] = seen(85, { mode: 'walk' }); assert.deepEqual([...all].sort(), Object.keys(Strange.EVENTS).sort()); assert.ok(gap > 20, String(gap)); assert.equal(seen(85, { mode: 'walk', busy: true })[0].size, 0); assert.ok(!seen(85, { mode: 'drive' })[0].has('door'));
});
test('the lamps waver, but never fast enough to do harm; the hour comes back', () => {
  let turns = 0, up = null, prev = Strange.lamps(0); for (let t = .01; t < 60; t += .01) { const v = Strange.lamps(t); assert.ok(v >= .05 && v <= 1); if (v !== prev) { const u = v > prev; if (up !== null && u !== up) turns++; up = u; } prev = v; } assert.ok(turns / 2 / 60 < 3, turns / 2 / 60 + ' a second');
  assert.equal(Strange.hour(0, 14, 22), 14); assert.equal(Strange.hour(1, 14, 22), 14); assert.equal(Strange.hour(.5, 14, 22), 22); assert.ok(AM.compute('cumulus', {}, 22.5).day < .05 && AM.compute('cumulus', {}, 14).day > .95);
});
test('the shapes are whole, and every word that is wanted is there', () => {
  const S = require('../cityworks.js').STRIDE; for (const [n, m] of [['warden', SH.warden(1)], ['door', SH.door()], ['town', SH.town()], ...Object.keys(SH.SIGNS).map((k) => [k, SH.sigil(k)])]) { assert.ok(m.verts.length % S === 0 && m.verts.length > 100, n); assert.ok(m.verts.every(Number.isFinite), n); let top = 0; for (const i of m.indices) top = Math.max(top, i); assert.ok(top < m.verts.length / S, n); }
  assert.equal(T.WARDENS.hunt.length, 5); for (const k of ['mayhem', 'suspicion', 'resonance']) assert.equal(T.STANDING[k].length, 5); assert.ok(T.CITED.length && T.DOORS.length && T.AMBUSH.length && T.FOLLOWED.length); assert.ok(Object.keys(W.OLD).every((n) => W.NAMED.includes(n)));
});
test('a fine takes a tenth, up to a limit, and never what is not there', () => { const S = Score.create(); assert.equal(S.fine(250), 0); S.award(1000, 'x', 'mayhem'); assert.equal(S.fine(250), 100); assert.equal(S.state.mayhem, 900); S.award(90000, 'x', 'mayhem'); assert.equal(S.fine(250), 250); });
test('a vehicle a game drives is in the traffic: drawn, struck and taken away as the rest are', () => {
  const g = { span: 800, roads: [{ line: [[-300, 0], [300, 0]], half: 5, city: true, cls: 1 }], city: { settings: {}, G: 2, gc: 400, zones: [0, 0, 0, 0], districts: ['centre'], activity: { traffic: 0, pedestrians: 0, transit: 0, lighting: 50, commerce: 50, rhythm: false, routes: [], lots: [], lamps: [], parked: [] } } }, life = Act.create(g, { height: () => 2 });
  life.sent.push({ x: 10, z: 3, h: 0, v: 12, spin: 0, model: 11, variant: 1 }); life.update(DT, 0, 0, 12); assert.equal(life.out.cars.length, Act.RIDE); assert.equal(life.out.cars[4], 1 + 8 * 11); assert.equal(life.out.cars[1], 2);
  const n = life.near(10, 3, 6).filter((q) => q.kind === 'car'); assert.equal(n.length, 1); assert.equal(n[0].vx, 12); life.remove(n[0].ref); assert.equal(life.sent.length, 0);
});
test('the city is told of all of it: the page loads the parts in order, and the menu can call the wardens off', () => {
  const page = fs.readFileSync(path.join(__dirname, '../games/pigeoncity/index.html'), 'utf8'), at = (n) => page.indexOf('games/pigeoncity/' + n + '.js'); assert.ok(at('chase') > 0 && at('chase') < at('answer') && at('strange') < at('answer') && at('answer') < at('play')); assert.match(fs.readFileSync(path.join(__dirname, '../games/pigeoncity/pigeon.js'), 'utf8'), /Wardens: /);
});
test('every photograph that is spoken of can be shown, and every picture that is named is there', () => {
  const PH = require(G + 'photo.js'), CZ = require('../citizens.js'), dir = path.join(__dirname, '../games/pigeoncity/art'), used = new Set(), ok = (id) => { assert.ok(PH.ALT[id] && PH.SIZE[id], 'no photograph ' + id); used.add(String(id)); };
  for (const q of T.OPENING) if (q.photo) ok(q.photo); for (const X of Object.values(T.THINGS)) for (const id of X.photo || []) ok(id);
  for (const m of T.MISSIONS) for (const node of [m.offer, ...m.steps.map((q) => { if (q.photo) ok(q.photo); for (const id of q.show || []) ok(id); return q.say; })]) for (const n of Object.values(node || {})) for (const id of (n && n.photo) || []) ok(id);
  assert.deepEqual([...used].sort(), PH.IDS.slice().sort()); const faces = T.MISSIONS.find((m) => m.id === 'faces'); assert.deepEqual(faces.offer.a.photo, ['1911']); assert.equal(typeof CZ.figure, 'function');
  for (const n of T.ART) assert.ok(fs.statSync(path.join(dir, 'plate-' + n + '.webp')).size > 1e4, n); assert.ok(fs.existsSync(path.join(dir, 'CREDITS.md'))); assert.equal(T.SHEET.length, 30); for (const k of T.SHEET) assert.ok(T.THINGS[k], k); for (const k of Object.keys(T.ENDINGS)) assert.ok(T.ART.includes('end-' + k), k);
  assert.ok(fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8').includes("'./games/pigeoncity/art/things.webp'"));
});
test('Beatrice holds out her photograph while she speaks of it, and puts it away afterwards', () => {
  const Quest = require(G + 'quest.js'), src = fs.readFileSync(path.join(__dirname, '../games/pigeoncity/quest.js'), 'utf8'); assert.ok(Quest); assert.match(src, /C\.photo = n\.photo \|\| C\.photo/); assert.match(src, /C\.line = line; C\.photo = null/);
});
test('the painter of photographs: the nearer hides the further, and a shadow falls on the ground', () => {
  const PH = require(G + 'photo.js'), WK = require('../cityworks.js'), box = (z, c) => { const M = WK.maker(); M.at(0, 0, 0, 0); M.box(-.5, .5, 0, 1, z - .1, z, c, 0, undefined, true); return M.mesh(); }, R = PH.painter(40, 40, { x: 0, y: .5, z: 4, f: 1, mid: .5 });
  R.mesh(box(1, [1, 0, 0])); R.mesh(box(-1, [0, 0, 1])); const px = R.done([0, 1, 0]), at = (x, y) => [...px.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 3)]; const [r, , b] = at(20, 20); assert.ok(r > 100 && b < 20, at(20, 20).join()); assert.equal(at(1, 1)[1], 255);
});
test('those who guide the story are strange at most, and never shout; each of their conversations can be followed to its end', () => {
  const Quest = require(G + 'quest.js'), guides = Object.keys(T.PEOPLE).filter((k) => !T.PEOPLE[k].side), loud = (t) => t.match(/(^|[^\p{L}])\p{Lu}{3,}(?![\p{L}])/gu) || []; assert.equal(guides.length, 10);
  for (const k of guides) { const P = T.PEOPLE[k]; assert.notEqual(P.tone, 'unhinged', k); for (const t of P.idle) assert.deepEqual(loud(t), [], t); for (const a of Object.values(Quest.PLAIN)) { assert.ok(a[P.tone], k); assert.deepEqual(loud(a[P.tone]), []); } }
  for (const m of T.MISSIONS) for (const [who, talk] of [[m.by, m.offer], ...m.steps.filter((q) => q.do === 'talk').map((q) => [q.who, q.say])]) {
    const seen = new Set(), todo = ['a']; let ends = 0; while (todo.length) { const k = todo.pop(); if (seen.has(k)) continue; seen.add(k); assert.ok(talk[k], m.id + ' ' + k); for (const [, next] of talk[k].picks) if (next[0] === '!') ends++; else todo.push(next); } assert.ok(ends, m.id); assert.deepEqual([...seen].sort(), Object.keys(talk).sort(), m.id + ': a line nobody hears');
    if (guides.includes(who)) for (const n of Object.values(talk)) { assert.deepEqual(loud(n.say), [], n.say); assert.ok(n.say.length <= 340, n.say); assert.ok((n.say.match(/!/g) || []).length === 0, n.say); }
  }
});
