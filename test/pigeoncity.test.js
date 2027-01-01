/* node --test test/pigeoncity.test.js — Pigeon City: its points, its cast, its cities, and that its light page holds what it needs. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), at = (f) => path.join(root, f);
const Score = require('../games/pigeoncity/score.js'), City = require('../games/pigeoncity/pigeon.js'), CZ = require('../citizens.js');
const page = read('games/pigeoncity/index.html'), scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
const seeded = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

test('mayhem: harder pays more, a chain multiplies, what was struck strikes for half as much again', () => {
  const S = Score.create(), car = { kind: 'car', speed: 10 }; const a = S.hits([car], { t: 0 });
  assert.equal(a.side, 'mayhem'); assert.equal(a.points, 130); assert.equal(S.state.mayhem, 130);
  assert.ok(Score.worth({ kind: 'car', speed: 30 }, 'drive') > Score.worth(car, 'drive')); assert.equal(Score.worth(car, 'chain'), Score.worth(car, 'drive') * 1.5);
  S.hits([car], { t: 1 }); const c = S.hits([car], { t: 2 }); assert.equal(c.chain, 3); assert.equal(c.mult, 1.5); assert.equal(c.points, 200);
  for (let i = 0; i < 60; i++) S.hits([car], { t: 2 + i * .1 }); assert.equal(S.mult(), 5); assert.ok(S.left(8) > 0 && S.left(8) < 1);
  assert.equal(S.hits([car], { t: 60 }).chain, 1, 'a chain is over after a while'); assert.equal(S.left(100), 0);
});
test('mayhem: a lamp that stays standing cannot be leaned on for points, and nothing is worth nothing', () => {
  const S = Score.create(), lamp = { kind: 'lamp', speed: 4, stood: true }; const a = S.hits([lamp], { t: 0 }); assert.ok(a.points <= 10);
  assert.equal(S.hits([lamp], { t: 1 }), null); assert.equal(S.hits([{ kind: 'lamp', speed: 1, stood: true }], { t: 9 }), null); assert.equal(S.hits([], { t: 9 }), null); assert.equal(S.hits([{ kind: 'cloud', speed: 9 }], { t: 9 }), null);
});
test('intel: a new face and a new answer pay once; the odd and the wild pay more the first time', () => {
  const S = Score.create(), key = {}; assert.equal(S.meet({ key, name: 'Ada Osei', trade: 'baker' }).points, 25); assert.equal(S.meet({ key, name: 'Ada Osei' }), null);
  const q = S.ask({ key, id: 'town', label: '', line: 'It floods.' }); assert.equal(q.side, 'intel'); assert.equal(q.points, 30); assert.equal(S.ask({ key, id: 'town', line: 'It floods.' }), null); assert.equal(S.state.notes[0].line, 'It floods.');
  assert.equal(S.meet({ key: {}, name: 'Gerald', odd: 'bear' }).points, 150); assert.equal(S.meet({ key: {}, name: 'Another', odd: 'bear' }).points, 25);
  assert.equal(S.meet({ key: {}, name: 'Bill', beast: 'platypus' }).points, 100); assert.equal(S.sum().odd, 1); assert.equal(S.sum().beasts, 1); assert.equal(S.ask({ key: {}, id: 'town' }), null, 'nobody was spoken to');
  assert.equal(S.ask({ key, left: true }).side, 'mayhem', 'an insult is mayhem');
});
test('who one is leans the points, and the rank follows what was done', () => {
  const plain = Score.create({ lean: City.LEAN.plain }), odd = Score.create({ lean: City.LEAN.odd }), hit = [{ kind: 'bus', speed: 28 }];
  assert.ok(odd.hits(hit, { t: 0 }).points > plain.hits(hit, { t: 0 }).points); assert.ok(plain.meet({ key: 1, name: 'A' }).points > odd.meet({ key: 1, name: 'A' }).points);
  const S = Score.create(); assert.equal(S.rank(), 'Just Visiting'); S.state.mayhem = 3000; assert.equal(S.rank(), Score.RANKS.mayhem[1]); S.state.intel = 3000; assert.equal(S.rank(), Score.RANKS.both[1]); S.state.mayhem = 0; S.state.intel = 40000; assert.equal(S.rank(), Score.RANKS.intel[3]);
});
test('every character is one of the city\'s own people, and every vehicle can be driven', () => {
  assert.equal(City.PEOPLE.length, 9); assert.equal(new Set(City.PEOPLE.map((p) => p.id)).size, 9); assert.equal(new Set(City.PEOPLE.map((p) => p.who)).size, 9); assert.equal(City.PEOPLE[8].id, 'own'); for (const id of ['mechanic', 'nonna', 'rat', 'denim', 'tee', 'bones', 'own']) assert.ok(City.PEOPLE.some((p) => p.id === id), id);
  for (const p of City.PEOPLE) { const c = CZ.CAST[p.who]; assert.ok(c, p.id); assert.equal(!!c.odd, !!p.odd, p.id + ': odd'); assert.ok(p.name && p.say); assert.equal(c.own, ['denim', 'tee', 'bones'].includes(p.id), p.id + ': those who are only played (4.12) are the three added'); }
  const drive = read('planetdrive.js') + read('drive.js'); assert.deepEqual(City.RIDES.map((r) => r.id), ['raptor', 'wrx', 'atv']); for (const r of City.RIDES) assert.ok(drive.includes(r.id), r.id);
});
test('the sky goes with the dial, and is one the atmosphere has', () => {
  const sky = read('atmosphere.js'); for (let n = 0; n <= 100; n += 5) for (const r of [0, .3, .6, .999]) { const id = City.skyFor(n, r); assert.ok(new RegExp('\\b' + id + '\\b').test(sky), n + ': ' + id); }
  assert.notEqual(City.skyFor(0, 0), City.skyFor(100, 0));
});
test('a city is drawn at random, comes out as a city, and one begins on foot on its pavement', () => {
  const I = require('../island.js'), C = require('../city.js'), a = City.dream(I, C, seeded(3)), b = City.dream(I, C, seeded(4)); assert.notDeepEqual(a, b); assert.deepEqual(a, City.dream(I, C, seeded(3)));
  for (let i = 0; i < 60; i++) { const p = City.dream(I, C, seeded(i)), c = p.island.city; assert.ok(p.seed >= 1 && p.size === 1000); assert.ok(c.pop >= 6000 && c.pop <= 60000, String(c.pop)); }
  assert.equal(City.real(null), false); assert.equal(City.real({ city: {}, centres: [{}], buildings: { length: 6 }, roads: { length: 15 } }), false); assert.equal(City.real({ city: {}, centres: [{}], buildings: { length: 900 }, roads: { length: 90 } }), true);
  const g = { centres: [{ x: 0, z: 0 }], roads: [{ city: true, half: 4, line: [[60, -40], [60, 40]] }] }, open = { blocked: () => false, sample: () => ({ depth: 0 }) }, s = City.begin(g, open); assert.ok(Math.abs(Math.abs(s.x - 60) - 5.4) < 1e-6, 'beside the road');
  const L = City.lane(g, open, { x: s.x, z: s.z, yaw: 0 }, null); assert.ok(Math.abs(L.x - 60) < 4, 'a vehicle is taken on the road'); assert.ok(Math.cos(L.yaw) > .99, 'facing the way one looked');
  const busy = City.lane(g, open, { x: s.x, z: 0, yaw: 0 }, { near: (x, z) => (Math.abs(z) < 5 ? [{ kind: 'car', x, z }] : []) }); assert.ok(Math.abs(busy.z) >= 5, 'clear of the traffic'); assert.equal(City.lane(g, open, { x: 300, z: 0, yaw: 0 }, null), null);
});
test('the page: its scripts are there, precached, and each one of the explorer\'s', () => {
  const sw = read('sw.js'), main = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); 
  for (const s of scripts) { assert.ok(fs.existsSync(at(s)), s); assert.ok(sw.includes(`'./${s}'`), s + ' precached'); if (s === 'hands.js') assert.ok(read('games/deadfall/index.html').includes('src="hands.js"'), 'one\'s own arms: only the games have them'); else if (!s.startsWith('games/')) assert.ok(main.includes(s), s + ' is one of the explorer\'s'); }
  assert.equal(new Set(scripts).size, scripts.length); for (const s of ['app.js', 'studio.js', 'planetview.js', 'drive.js']) assert.ok(!scripts.includes(s), s + ' is the editor\'s');
  for (const f of ['logo.webp', 'splash.webp', 'rides.webp', 'icon.svg', 'icon-48.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'pigeon.css', 'manifest.webmanifest', 'index.html']) { assert.ok(fs.existsSync(at('games/pigeoncity/' + f)), f); assert.ok(sw.includes(`'./games/pigeoncity/${f}'`), f + ' precached'); }
  assert.ok(page.includes('Powered by OZONE Landscape')); assert.ok(!/HRDEM|Fraxinus/i.test(page));
});
test('the page: what a module is made from is loaded before it', () => {
  const made = new Map(); for (const s of scripts) for (const m of read(s).matchAll(/\b(?:root|window|self|global)\.([A-Z]\w+)\s*=(?!=)/g)) if (!made.has(m[1])) made.set(m[1], s);
  for (const s of scripts) { const m = /else\s+(?:root|self|window|global)\.\w+\s*=\s*factory\(([^)]*)\)/.exec(read(s)); if (!m) continue; for (const n of m[1].matchAll(/(?:root|self|window|global)\.([A-Z]\w+)/g)) assert.ok(made.has(n[1]) && scripts.indexOf(made.get(n[1])) <= scripts.indexOf(s), `${s} needs ${n[1]}`); }
});
test('the only setting is how one moves', () => { const f = read('islandflight.js'); assert.match(f, /put-away/); assert.match(f, /const store=play\?/); assert.equal((page.match(/type="range"/g) || []).length, 1); });
test('on a touch screen a held button does what Shift does, on foot only', () => {
  const f = read('islandflight.js'); assert.match(read('games/pigeoncity/play.js'), /sprint: true/);
  assert.match(f, /\$\('\.sprint'\)\.hidden=!!\(play&&!play\.sprint\)\|\|s\.mode!=='walk'/); assert.match(f, /down\('ShiftRight'\)\|\|s\.mode==='walk'&&sprinting/); assert.match(f, /@media\(pointer:coarse\)\{\.is-trip \.sprint:not\(\[hidden\]\)\{display:block\}/);
});
test('Pigeon City: what is on the screen keeps its names, stands in one column on the left, and leaves the middle clear', () => {
  const j = read('games/pigeoncity/pigeon.js'), c = read('games/pigeoncity/pigeon.css'), p = read('games/pigeoncity/play.js'), pict = j.slice(j.indexOf('const PICT'), j.indexOf('pict = (k)'));
  for (const [k, name] of [['walk', 'Walk'], ['drive', 'Drive'], ['fly', 'Fly'], ['mayhem', 'Mayhem'], ['intel', 'Intel']]) assert.ok(pict.includes(`${k}: ['${name}', '<`), k);
  assert.match(j, /b\.innerHTML = pict\(k\); b\.title = PICT\[k\]\[0\]; b\.setAttribute\('aria-label', PICT\[k\]\[0\]\)/); assert.match(j, /f\.append\(el\('span', '', label\), b\)/, 'the words stay in the page, for a reader');
  assert.match(j, /left\.append\(d\.querySelector\('nav'\)\)/); assert.match(p, /querySelector\('\.pc-left'\)\.prepend\(UI\.goal\)/); assert.match(read('games/pigeoncity/racing.js'), /querySelector\('\.pc-left'\) \|\| d\)\.prepend\(box\)/);
  assert.match(c, /\.is-trip\.racing \.pc-goal\{display:none\}/, 'a race stands where the goal does'); assert.equal((c.match(/\{/g) || []).length, (c.match(/\}/g) || []).length);
});
test('Pigeon City: the dial is empty at rest and full at the most the vehicle does', () => {
  const s = { vehicle: { top: 1.08 } }; assert.equal(City.lit(0, s), 0); assert.equal(City.lit(1, s), 1); assert.equal(City.lit(13, s), 4); assert.equal(City.lit(26, s), 7); assert.equal(City.lit(40, s), 7); assert.ok(City.lit(20, { vehicle: { top: 1.42 } }) < City.lit(20, s)); assert.equal(City.lit(26), 7);
});
test('every script the page loads can be read by a browser', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'games/pigeoncity/index.html'), 'utf8'), all = [...html.matchAll(/<script src="([^"]+\.js)"/g)].map((m) => m[1]); assert.ok(all.length > 40);
  for (const f of all) assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }));
});
