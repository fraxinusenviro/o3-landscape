/* node --test test/extras.test.js — Pigeon City, what is in one's pockets (4.7): games/pigeoncity/extras.js. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const X = require('../games/pigeoncity/extras.js'), WK = require('../cityworks.js'), Score = require('../games/pigeoncity/score.js');
const flat = { ground: () => 0 }, land = (o, env = flat) => { const p = X.throwPlane({ x: 0, y: 1.6, z: 0, yaw: 0, pitch: .2, speed: 9.5, u: .5, ...o }); let n = 0, top = p.y; while (p.state === 'air' && n++ < 6000) { X.fly(p, 1 / 60, env); top = Math.max(top, p.y); } p.top = top; return p; };

test('the page and the worker have it, and play.js lends it the city', () => {
  const page = read('games/pigeoncity/index.html'), sw = read('sw.js'), play = read('games/pigeoncity/play.js'); for (const f of ['extras.js', 'extras.css']) { assert.ok(page.includes('games/pigeoncity/' + f), f); assert.ok(sw.includes('games/pigeoncity/' + f), f); }
  assert.ok(page.indexOf('pets.js') < page.indexOf('extras.js') && page.indexOf('extras.js') < page.indexOf('pigeoncity/play.js'), 'loaded before play.js'); for (const w of ['PigeonExtras.create(', 'extras.tick(dt, m)', 'extras.marks(put)', 'extras.attach(d)', 'extras.key(e) || k0(e)', 'extras.reset()']) assert.ok(play.includes(w), w);
  assert.strictEqual(X.TOOLS.length, 8); assert.strictEqual(new Set(X.TOOLS.map((t) => t.id)).size, 8); for (const t of X.TOOLS) assert.ok(t.name && t.say && /^M/.test(t.d), t.id);
});
test('no line of it has a note with code after it', () => { read('games/pigeoncity/extras.js').split('\n').forEach((l, i) => { const k = l.indexOf('//'); assert.ok(k < 0 || !/[;{}]/.test(l.slice(k)), 'line ' + (i + 1) + ': ' + l.slice(k, k + 80)); }); });

test('an aeroplane: it comes down, further from higher up, and never gains what it was not given', () => {
  const a = land(), b = land({ y: 10 }), c = land({ y: 30 }); assert.strictEqual(a.state, 'down'); assert.ok(a.far > 10 && a.far < 40, 'a throw from the hand: ' + a.far); assert.ok(b.far > a.far * 2 && c.far > b.far * 1.5, [a.far, b.far, c.far].join(' ')); assert.ok(Math.abs(a.y - .04) < 1e-6);
  const p = X.throwPlane({ x: 0, y: 20, z: 0, yaw: 0, pitch: 0, speed: 8, u: .5 }), E = (q) => q.y * X.PLANE.G + (q.vx ** 2 + q.vy ** 2 + q.vz ** 2) / 2; let e = E(p); for (let i = 0; i < 600 && p.state === 'air'; i++) { X.fly(p, 1 / 60, flat); const n = E(p); assert.ok(n <= e + 1e-6, 'energy only goes'); e = n; }
  const hard = land({ pitch: .9, speed: 20 }); assert.ok(hard.top > 6, 'thrown hard and up, it climbs: ' + hard.top); assert.ok(hard.top < 20 * 20 / 2 / X.PLANE.G + 1.7, 'but no higher than the throw could carry it');
});
test('an aeroplane: how it was folded is how it turns; the same throw is the same flight whatever the frames', () => {
  const l = land({ y: 12, u: 0 }), r = land({ y: 12, u: 1 }), s = land({ y: 12, u: .5 }); assert.ok(Math.abs(s.x) < .01, 'folded true, it goes straight: ' + s.x); assert.ok(l.x * r.x < 0 && Math.abs(l.x) > 2, 'and to either side otherwise: ' + l.x + ' ' + r.x); assert.ok(Math.abs(l.x + r.x) < .01);
  const A = X.throwPlane({ x: 0, y: 8, z: 0, yaw: 1, pitch: .1, u: .7 }), B = X.throwPlane({ x: 0, y: 8, z: 0, yaw: 1, pitch: .1, u: .7 }); for (let i = 0; i < 40; i++) X.fly(A, 1 / 10, flat); for (let i = 0; i < 240; i++) X.fly(B, 1 / 60, flat); assert.ok(Math.abs(A.far - B.far) < .6, A.far + ' ' + B.far);
  const east = land({ yaw: Math.PI / 2 }); assert.ok(east.x > 10 && Math.abs(east.z) < .5, 'yaw 0 is north (−z), a quarter turn is east (+x)'); assert.ok(land().z < -10);
});
test('an aeroplane: a wall stops it, a roof keeps it, and each is said', () => {
  const house = { ground: () => 0, wall: (x, z) => (z < -8 && z > -20 ? 6 : 0) }, w = land({}, house); assert.strictEqual(w.state, 'wall'); assert.ok(w.z > -8.3 && w.z <= 0, 'it stays outside the wall: ' + w.z); assert.strictEqual(w.floor, .04);
  const long = { ground: () => 0, wall: (x, z) => (z < -8 && z > -200 ? 6 : 0) }, r = land({ y: 12 }, long); assert.strictEqual(r.state, "roof"); assert.ok(Math.abs(r.y - 6.04) < 1e-6 && r.z < -8 && r.z > -200);
  assert.match(X.verdict(r), /roof/); assert.match(X.verdict(w), /wall/); assert.match(X.verdict({ far: 31, state: 'down', t: 3 }, 20, 'Elm Street'), /31 m on Elm Street\. The furthest yet/); assert.doesNotMatch(X.verdict({ far: 12, state: 'down', t: 3 }, 20), /furthest/); assert.match(X.verdict({ far: 2, state: 'down', t: 1 }), /drop/); assert.match(X.verdict({ far: 9, state: 'down', hit: true, t: 1 }), /somebody/);
  const m = X.dart(); assert.ok(m.indices.length / 3 <= 12 && m.verts.length % WK.STRIDE === 0);
});

test('a rocket: every shell is one of the four, and its sparks go where its kind says', () => {
  const seen = new Set(); for (let i = 0; i < 400; i++) { const s = X.shell(i / 400); seen.add(s.kind); assert.ok(s.h >= 34 && s.h <= 56 && s.r >= 11 && s.r <= 17 && s.tint >= 0 && s.tint < X.TINTS.length, JSON.stringify(s)); } assert.deepStrictEqual([...seen].sort(), ['peony', 'pigeon', 'ring', 'willow']);
  for (const k of ['peony', 'ring', 'willow']) for (const d of X.burst(k)) assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9, k); const P = X.burst('peony'), mean = [0, 1, 2].map((j) => P.reduce((a, d) => a + d[j], 0) / P.length); assert.ok(Math.hypot(...mean) < .05, 'a peony is round');
  assert.ok(X.burst('willow').every((d) => d[1] > -.3), 'a willow starts upward'); assert.ok(X.burst('ring').every((d) => Math.abs(d[1]) < .4), 'a ring is flat');
  const B = X.burst('pigeon'); assert.ok(B.every((d) => d[2] === 0 && Math.hypot(...d) <= 1.05), 'a pigeon is a drawing, within a metre'); assert.ok(Math.max(...B.map((d) => d[0])) > .8 && Math.min(...B.map((d) => d[0])) < -.9, 'beak to the right, tail to the left');
  for (const k of ['peony', 'pigeon']) { const m = X.sparks(k, 2); assert.ok(m.indices.length / 3 < 600, k + ' ' + m.indices.length / 3); assert.strictEqual(m.verts[9] - 10, require('../buildings.js').SKIN.lamp, 'they are lights'); }
});
test('a rocket: the fifth within twenty-five seconds makes a display, once', () => { assert.ok(!X.display([0, 1, 2, 3], 4)); assert.ok(X.display([0, 1, 2, 3, 4], 4)); assert.ok(!X.display([0, 1, 2, 3, 4, 5], 5), 'the sixth does not make another'); assert.ok(!X.display([0, 10, 20, 30, 40], 40)); });

test('busking: a tune is sixteen beats of five notes and ends at home; the same number is the same tune', () => {
  for (let s = 0; s < 60; s++) { const T = X.tune(s); assert.strictEqual(T.notes.length, 16); assert.ok(T.bpm >= 88 && T.bpm <= 112); assert.strictEqual(T.chords.length, 4); for (const n of T.notes) assert.ok(n === null || [0, 2, 4, 7, 9].includes((n - 62) % 12) && n >= 62 && n <= 83, String(n)); assert.ok(T.notes.filter((n) => n != null).length >= 12); assert.strictEqual(T.notes[15] === null ? 74 : T.notes[15], 74); }
  assert.deepStrictEqual(X.tune(7), X.tune(7)); assert.notDeepStrictEqual(X.tune(7).notes, X.tune(8).notes);
});
test('busking: on the beat is good, near it will do, and a groove gathers a crowd that then dances', () => {
  const b = X.beat(1.26, 96); assert.strictEqual(b.n, 2); assert.ok(Math.abs(b.off - .01) < 1e-9 && b.len === .625); assert.ok(X.beat(1.2, 96).off < 0);
  assert.strictEqual(X.judge(.05), 'good'); assert.strictEqual(X.judge(-.15), 'ok'); assert.strictEqual(X.judge(.3), 'miss'); assert.ok(X.GROOVE.good > X.GROOVE.ok && X.GROOVE.ok > 0 && X.GROOVE.miss < -X.GROOVE.good, 'a miss costs more than a hit earns');
  let was = X.crowd(0); assert.deepStrictEqual(was, { stand: 1, dance: 0 }); for (let g = 0; g <= 10; g += .5) { const c = X.crowd(g); assert.ok(c.stand >= was.stand && c.dance >= was.dance && c.dance <= c.stand && c.stand <= 10); was = c; } assert.ok(X.crowd(3.9).dance === 0 && X.crowd(4).dance >= 1 && X.crowd(10).dance >= 8);
  assert.match(X.takings(0), /Nothing/); assert.match(X.takings(1), /^1 coin /); assert.match(X.takings(7), /^7 coins/); assert.match(X.takings(20), /sandwich/);
});

test('a wave and a dance: somebody answers; most join a dance and some will not', () => {
  let joins = 0; for (let i = 0; i < 200; i++) { const w = X.reply('wave', i / 200), dn = X.reply('dance', i / 200); assert.ok(w.text && !w.joins && X.REPLIES.wave.includes(w.text)); assert.ok(dn.text && (dn.joins ? X.REPLIES.dance : X.REPLIES.no).includes(dn.text)); joins += dn.joins; } assert.ok(joins > 100 && joins < 150, String(joins));
  const late = new Set(); for (let i = 0; i < 100; i++) late.add(X.reply('wave', i / 100, { night: true }).text); assert.ok([...late].some((t) => X.REPLIES.night.includes(t)) && [...late].some((t) => X.REPLIES.wave.includes(t)));
});

test('a camera: five ways of printing, each a colour for a colour; what is written says where; six are kept', () => {
  assert.strictEqual(X.FILTERS.length, 5); assert.deepStrictEqual(X.FILTERS[0].f(10, 20, 30), [10, 20, 30]); for (const F of X.FILTERS) for (const c of [[0, 0, 0], [255, 255, 255], [200, 40, 90], [12, 180, 250]]) { const q = F.f(...c); assert.strictEqual(q.length, 3); for (const v of q) assert.ok(v >= 0 && v <= 255.0001, F.id + ' ' + q); }
  const n = X.FILTERS.find((f) => f.id === 'noir').f(200, 40, 90); assert.ok(n[0] === n[1] && n[1] === n[2]); const s = X.FILTERS.find((f) => f.id === 'sepia').f(128, 128, 128); assert.ok(s[0] > s[1] && s[1] > s[2], 'sepia is warm');
  const c = X.caption({ district: 'Tanners', street: 'Elm Street', hour: 22, mode: 'walk' }, .1); assert.match(c.head, /Tanners$/); assert.match(c.line, /^On Elm Street, after dark\. /); assert.match(X.caption({ street: 'Elm Street', hour: 12, mode: 'drive' }, .5).line, /^Driving along Elm Street\. /); assert.match(X.caption({ hour: 12 }, .9).head, /Pigeon City$/);
  let L = []; for (let i = 0; i < 9; i++) L = X.album(L, { id: i }); assert.deepStrictEqual(L.map((q) => q.id), [8, 7, 6, 5, 4, 3]); assert.deepStrictEqual(X.album(L, { id: 5, again: 1 }).map((q) => q.id), [5, 8, 7, 6, 4, 3]);
});

test('the paper: what the score calls a thing is what kind of news it is', () => {
  const S = Score.create(), kinds = (h, by) => X.topic(S.hits([h], { by, t: (kinds.t = (kinds.t || 0) + 10) }));
  assert.strictEqual(kinds({ kind: 'person', speed: 9 }, 'drive'), 'ped'); assert.strictEqual(kinds({ kind: 'parked', speed: 9 }), 'car'); assert.strictEqual(kinds({ kind: 'bus', speed: 9 }), 'transit'); assert.strictEqual(kinds({ kind: 'lamp', speed: 9 }), 'lamp'); assert.strictEqual(kinds({ kind: 'prop', name: 'goose', speed: 9 }), 'beast'); assert.strictEqual(kinds({ kind: 'prop', name: 'fire hydrant', speed: 9 }), 'prop'); assert.strictEqual(kinds({ kind: 'person', odd: 'bear', speed: 9 }), 'oddhit');
  assert.strictEqual(X.topic(S.meet({ key: 'a', name: 'Ada Lark' })), 'met'); assert.strictEqual(X.topic(S.meet({ key: 'g', name: 'A goose', beast: 'goose' })), 'species'); assert.strictEqual(X.topic(S.ask({ key: 'a', id: 'town', line: 'x' })), 'met');
  for (const [label, k, side, points] of [['Run over', 'runover', 'mayhem'], ['Went through', 'portal'], ['Won a fight with Ada Lark', 'fight', 'mayhem'], ['A warden', 'law', 'mayhem'], ['Best lap', 'race'], ['Gus comes along', 'pet'], ['Busking: 7 coins', 'busk'], ['A paper aeroplane: 31 m', 'plane'], ['A fireworks display', 'fire', 'mayhem'], ['A cat in a hat: Mavis', 'cat'], ['All nine cats', 'cats'], ['A postcard', 'card'], ['Started a dance', 'dance'], ['Elm Street', 'street', 'intel', 10], ['The Long Stone', 'lore', 'lore'], ['Something else', 'misc', 'intel', 40]]) assert.strictEqual(X.topic({ label, side: side || 'intel', points: points || 50 }), k, label);
  for (const [, k] of X.TOPICS) assert.ok(X.STORY[k], k); for (const k of ['prop', 'lore', 'street', 'misc']) assert.ok(X.STORY[k], k);
});
test('the paper: the front page is what was done, the biggest first; with nothing done it says so', () => {
  const E = [{ side: 'mayhem', label: 'Pedestrian and 3 more', points: 200 }, { side: 'intel', label: 'Busking: 7 coins', points: 90 }, { side: 'intel', label: 'Elm Street', points: 10 }, { side: 'mayhem', label: 'Bus', points: 150 }, { side: 'intel', label: 'A postcard', points: 10 }], f = { street: 'Elm Street', district: 'Tanners', hour: 20, rank: 'Public Nuisance', total: 300, no: 3, lost: ['a', 'b', 'c', 'd'] }, P = X.edition(E, f, .3);
  assert.strictEqual(P.name, 'The Evening Coo'); assert.strictEqual(P.no, 3); assert.match(P.lead[0], /DELAYED/, 'a bus outweighs four pedestrians'); assert.strictEqual(P.more.length, 3); assert.match(P.more.map((m) => m[0]).join('|'), /4 KNOCKED DOWN.*STREET MUSICIAN.*ELM STREET/); assert.match(P.more[1][1], /7 coins/); assert.match(P.who, /Public Nuisance.*300 points/); assert.strictEqual(P.lost.length, 3); assert.match(P.weather, /^Night/);
  assert.deepStrictEqual(X.edition(E, f, .3), P, 'the same day is the same paper'); const Q = X.edition([], { rank: 'Just Visiting' }); assert.match(Q.lead[0], /NOTHING HAPPENED/); assert.match(Q.lead[1], /Just Visiting/); assert.strictEqual(Q.more.length, 0);
  for (const [, k] of X.TOPICS) { const [h, t] = X.STORY[k](2, { label: 'Goat and 1 more', points: 5 }, { street: 'Elm Street', district: 'Tanners' }); assert.ok(h && h === h.toUpperCase() && t.length > 20 && !/undefined|NaN/.test(h + t), k + ': ' + h); }
  assert.match(X.edition([{ side: 'intel', label: 'A paper aeroplane: 31 m', points: 90 }], f).lead[0], /RECORD: 31 M/); assert.match(X.edition([{ side: 'intel', label: 'Onto a roof', points: 40 }], f).lead[0], /ROOF/);
});
test('the paper hears the score, and only while it is being read by a city', () => {
  const S = Score.create(), notes = [], o = { movers: [], rnd: () => .5, el: () => ({}), S, seed: 4, note: (t) => notes.push(t), get s() { return null; }, get busy() { return false; } }, A = X.create(o);
  S.award(60, 'Went through'); S.hits([{ kind: 'bus', speed: 12 }], { by: 'drive', t: 5 }); S.meet({ key: 'a', name: 'Ada Lark' }); assert.deepStrictEqual(A.events.map((e) => e.label), ['Went through', 'Bus', 'Met Ada Lark']); assert.strictEqual(S.state.mayhem > 0 && S.state.intel, 85, 'the score is as it was');
  const P = A.paper; assert.match(P.lead[0], /DELAYED/); A.reset(); S.award(10, 'After'); assert.strictEqual(A.events.length, 3, 'nobody listens once the city is shut');
  const B = X.create(o); S.award(10, 'Again'); assert.deepStrictEqual(B.events.map((e) => e.label), ['Again'], 'and the next city hears once, not twice'); B.reset();
});

test('the cats: nine of them, each somewhere of its own, the same in the same city', () => {
  assert.strictEqual(X.CATS.length, 9); assert.strictEqual(new Set(X.CATS.map((c) => c.id)).size, 9); for (const c of X.CATS) assert.ok(c.name && c.say.length > 20 && c.hat.length === 3, c.id);
  const place = (i, k, u, v) => (u < .2 ? null : { x: (u - .5) * 900, z: (v - .5) * 900 }), A = X.hide(11, place), B = X.hide(11, place), C = X.hide(12, place); assert.strictEqual(A.length, 9); assert.deepStrictEqual(A, B); assert.notDeepStrictEqual(A.map((c) => c.x), C.map((c) => c.x));
  for (const a of A) for (const b of A) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 90, a.id + ' ' + b.id); assert.ok(X.hide(3, () => null).length === 0, 'a city with no room has none'); assert.ok(X.hide(3, () => ({ x: 0, z: 0 })).length === 1, 'and one spot holds one');
  assert.strictEqual(X.hint(X.CATS[0], 'Elm Street', 'Tanners'), 'LOST: Gregory, a cat, in a hat. Last heard near Elm Street (Tanners). Answers to nothing.'); assert.match(X.hint(X.CATS[1], '', ''), /somewhere\./);
  const m = X.catMesh({ ...X.CATS[0], u: .4 }), body = require('../beastmodels.js').frames('cat', .4).stand; assert.ok(m.verts.length > body.verts.length && m.indices.length > body.indices.length, 'a cat, and a hat'); assert.ok(Math.max(...m.indices) < m.verts.length / WK.STRIDE); let top = 0, cat = 0; for (let i = 1; i < m.verts.length; i += WK.STRIDE) top = Math.max(top, m.verts[i]); for (let i = 1; i < body.verts.length; i += WK.STRIDE) cat = Math.max(cat, body.verts[i]); assert.ok(top > cat && top < cat + .4, 'the hat is the top of it: ' + top + ' over ' + cat);
});

test('in a city: what stops for a tune is let go again, and a walker in a conversation is left alone', () => {
  const people = [{ x: 3, z: 0 }, { x: 0, z: 4 }, { x: -2, z: 1, talk: { h: 0, t: 3 } }, { x: 1, z: 1, stay: true }], o = { movers: [], rnd: () => .5, el: () => ({}), seed: 2, note() {}, get s() { return null; }, get busy() { return false; } }, A = X.create(o);
  assert.ok(A.hold(people[0], 1, false)); assert.strictEqual(-2 - people[0].talk.t, -1, 'stood'); assert.ok(A.hold(people[1], 2, true)); assert.ok(Math.abs(-2 - people[1].talk.t - -1.725) < 1e-9, 'dancing, as cityactivity.js has it'); assert.ok(read('cityactivity.js').includes('dance:-1.725'));
  const theirs = people[2].talk; assert.ok(!A.hold(people[2], 0, true)); assert.strictEqual(people[2].talk, theirs); assert.ok(!A.hold(people[3], 0, true) && !people[3].talk, 'who stays where they are is not ours');
  A.reset(); assert.ok(!people[0].talk && !people[1].talk && people[2].talk === theirs);
});
