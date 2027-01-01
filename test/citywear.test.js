/* 2.4: the wear of a city (citywear.js), its furniture as things that can be knocked (cityworks.js near, cityphysics.js prop),
 * what moves in its air (cityfx.js), the faces on the conversation cards (cityportrait.js), and the people who say one thing. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..');
const I = require('../island.js'), W = require('../cityworks.js'), O = require('../osm.js'), PH = require('../cityphysics.js'), FX = require('../cityfx.js'), PO = require('../cityportrait.js'), CP = require('../citypeople.js'), A = require('../cityactivity.js'), T = require('../islandtravel.js'), City = require('../city.js');
globalThis.OzoneCityWorks = W; // as the page has it: the surface asks for the plan by this name
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), cache = new Map();
const make = (preset, wear) => { const k = preset + wear; if (!cache.has(k)) { const p = { seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset, wear } }) }, g = I.generate(p); cache.set(k, { p, g, P: W.plan(g) }); } return cache.get(k); };
const at = { y: () => 0, foot: () => 0 }, count = (P, k) => P.props.filter((q) => q.kind === k).length, seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

test('the setting: none of it at 0, more the higher; it rides in the city’s id, and a city from before it opens', () => {
  const none = make('industrial', 0), some = make('industrial', 35), most = make('industrial', 100);
  for (const k of W.WORN) if (k !== 'roofboard' && !require('../citywear.js').EVERYDAY.includes(k)) assert.equal(count(none.P, k), 0, k);
  assert.ok(none.g.buildings.every((b) => !b.derelict)); assert.equal(none.P.residents.filter((q) => q.role).length + none.P.camps.filter((q) => !q.garden).length, 0); assert.ok(none.P.residents.every((q) => q.pose !== 'beg' && q.pose !== 'out'));
  for (const k of ['litter', 'graffiti', 'bags', 'dump']) assert.ok(count(some.P, k) > 5 && count(most.P, k) > count(some.P, k) * 1.4, k);
  const empty = (c) => c.g.buildings.filter((b) => b.derelict).length / c.g.buildings.length; assert.ok(empty(some) > .01 && empty(some) < .12 && empty(most) > empty(some)); assert.ok(some.g.buildings.some((b) => b.derelict === 2));
  assert.ok(some.P.camps.length && some.P.residents.some((r) => r.role === 'camp') && some.P.residents.some((r) => r.role === 'street'));
  const o = I.settings({ city: { preset: 'metro', wear: 80 } }); assert.equal(I.decode(I.encode(o)).city.wear, 80); assert.equal(I.decode(I.encode(o).replace(/-we\d+-mh\d+$/, '')).city.wear, City.preset('metro').wear);
});
test('the furniture that was there before stays where it was, whatever the wear', () => {
  const own = (c) => c.P.props.filter((q) => !W.WORN.has(q.kind)).slice(0, 400).map((q) => q.kind + q.x.toFixed(2) + q.z.toFixed(2)); assert.deepEqual(own(make('industrial', 0)), own(make('industrial', 100)));
});
test('empty buildings and ruins are drawn: the mark rides with the material, a ruin has no roof to it, and all of it is finite', () => {
  const { g } = make('industrial', 100), m = O.buildMesh(g.buildings, () => 0); assert.ok(m.forms.ruin > 5); let empty = 0, ruin = 0;
  for (let i = 0; i < m.verts.length; i += m.stride) { const q = Math.floor(m.verts[i + 12] / 64 + .01); if (q === 1) empty++; if (q === 2) ruin++; } assert.ok(empty && ruin); assert.ok(m.verts.every(Number.isFinite));
  assert.match(read('buildings.js'), /float gone=floor\(info\.z\/64\.\+\.01\);info\.z-=64\.\*gone;/);
});
test('paint and bags are outside the walls, and a camp has room round it with no trees in it', () => {
  const { g, p, P } = make('industrial', 100), s = T.surface(g, p); let hid = 0; const L = P.props.filter((q) => q.kind === 'graffiti');
  for (const q of L) { const x = q.x - Math.sin(q.yaw) * 1.2, z = q.z + Math.cos(q.yaw) * 1.2; if (s.blocked(x, z, .1)) hid++; } assert.ok(hid < L.length * .03, hid + ' of ' + L.length);
  for (const c of P.camps) for (let x = -10; x <= 10; x += 2) for (let z = -10; z <= 10; z += 2) if (Math.hypot(x, z) < 10) { const t = s.tree(Math.round((c.x + x) / 6), Math.round((c.z + z) / 6)); assert.ok(!t || Math.hypot(t.x - c.x, t.z - c.z) >= c.r - .01); }
});
test('every piece of furniture that can be knocked has a mass, a size and a mesh of its own', () => {
  const seen = new Set(), kinds = new Set();
  for (const c of [make('industrial', 100), make('metro', 35)]) for (const q of c.P.props) { if (seen.size > 400) break; const k = q.kind + Math.floor(q.h * 5); if (seen.has(k)) continue; seen.add(k); const L = W.bodies(q); if (!L) continue; kinds.add(q.kind); W.pieces(q).list.forEach((e, i) => { assert.ok(L[i].m > 0 && L[i].he.every((v) => v > 0), q.kind); if (e) { assert.ok(e.indices.length && e.verts.every(Number.isFinite), q.kind); assert.ok(Math.max(...e.indices) < e.verts.length / W.STRIDE); } }); }
  for (const k of ['bench', 'bin', 'hydrant', 'sign', 'dumpster', 'bags', 'tent']) assert.ok(kinds.has(k), k);
});
test('what is knocked away is gone from its square and does not come back; a pole leaves a stump and its wires on the ground', () => {
  const { g, P } = make('industrial', 100), h = P.props.find((q) => q.kind === 'hydrant'), find = () => W.near(g, h.x, h.z, 3, () => 0).filter((q) => q.ref.prop === h); assert.equal(find().length, 1);
  const key = W.remove(g, find()[0].ref); assert.match(key, /^p-?\d+\/-?\d+$/); assert.equal(find().length, 0); assert.ok(W.chunk(g, ...key.slice(1).split('/').map(Number), at).verts.every(Number.isFinite));
  const pole = P.poles.flat()[3], q = W.near(g, pole.x, pole.z, 2, () => 0).find((e) => e.ref.prop === pole); assert.ok(q && q.hinge > 8); const [i, j] = W.remove(g, q.ref).slice(1).split('/').map(Number); const m = W.lines(g, i, j, at); assert.ok(m.verts.every(Number.isFinite)); assert.ok(pole.block.off);
});
test('a vehicle: light things fly, heavy ones shove, what is bolted down holds to a slow knock and is torn off by a fast one', () => {
  const hit = (speed, o) => PH.collide({ x: 0, z: 0, y: 0, yaw: 0, speed, slip: 0, half: [.95, 2.2], mass: 1500 }, [{ kind: 'prop', name: 'x', x: 0, y: 0, z: -2.35, h: 0, ref: 1, ...o }], [], () => .5), hydrant = { he: [.21, .38, .21], m: 75, hold: 5 }, planter = { he: [.8, .45, .41], m: 620, hold: 2, z: -2.5 }, cone = { he: [.19, .35, .19], m: 4, hold: 0 };
  let r = hit(3, hydrant); assert.ok(r.hits[0].stood && !r.remove.length && r.dv[1] > 2); r = hit(12, hydrant); assert.deepEqual(r.remove, [1]); assert.equal(r.spawn.length, 1);
  const light = hit(12, cone), heavy = hit(12, planter); assert.ok(light.dv[1] < .1 && heavy.dv[1] > 2.5); const v = (q) => Math.hypot(...q.spawn[0].v); assert.ok(v(light) > v(heavy));
  for (const q of [light, heavy, r]) { const w = PH.world({ ground: () => 0 }); w.add(q.spawn); for (let i = 0; i < 60 * 15; i++) w.update(1 / 60, 0, 0); const b = q.spawn[0]; assert.ok(b.c.every(Number.isFinite) && b.c[1] > 0 && b.c[1] < 1 && Math.hypot(b.c[0], b.c[2]) < 40, b.c.join()); }
  const loose = PH.rigid('prop', 0, 0, -2.4, 0, { he: [.3, .4, .3], m: 20 }), again = PH.collide({ x: 0, z: 0, y: 0, yaw: 0, speed: 8, slip: 0, half: [.95, 2.2], mass: 1500 }, [], [loose], () => .5); assert.ok(loose.v[2] < -8 && again.dv[1] > 0 && again.dv[1] < .5);
});
test('pigeons go up together when someone comes too close, and come down again somewhere quieter', () => {
  const F = FX.flock({ ground: () => 0, spots: () => [[20, 0], [60, 0], [0, 70]], poles: () => [[0, 9, -30, 'a', 0, 1], [0, 9, 60, 'b', 0, 1]], water: () => [100, 0] }, seeded(5)); for (let i = 0; i < 60; i++) F.update(.05, [0, 1.7, 0], 3);
  const kinds = new Set(F.birds.map((b) => b.kind)); assert.deepEqual([...kinds].sort(), ['crow', 'gull', 'pigeon']); const g = F.groups.find((q) => q.kind === 'pigeon'), eye = [g.at[0], 1.7, g.at[1]]; assert.ok(g.birds.every((b) => b.state === 'ground'));
  for (let i = 0; i < 30; i++) F.update(.05, eye, 3.4); assert.ok(g.birds.every((b) => b.state === 'fly' && b.p[1] > .5)); for (let i = 0; i < 1400; i++) F.update(.05, eye, 3.4);
  assert.ok(Math.hypot(g.at[0] - eye[0], g.at[1] - eye[2]) > 12); assert.ok(g.birds.filter((b) => b.state === 'ground').length > g.birds.length * .7); assert.ok(F.birds.every((b) => b.p.every(Number.isFinite))); assert.ok(FX.birdMesh().every(Number.isFinite));
});
test('those who live outdoors stay where they are, can be met and, seated, are told apart', () => {
  const { g, p, P } = make('industrial', 100), s = T.surface(g, p), r = P.residents.find((q) => q.pose === 'sit' && q.role), life = A.create(g, { height: s.height, sampleY: (x, z) => s.sample(x, z).y, footY: (x, z) => s.sample(x, z).y });
  for (let i = 0; i < 5; i++) life.update(.1, r.x, r.z, { hour: 12, day: 1 }); const me = life.near(r.x, r.z, 2).find((q) => q.ref.o.role); assert.ok(me && me.sit); assert.ok(life.agents.stay.includes(me.ref.o));
});
test('about a third of people say one thing and go; the homeless have their own conversation; distances are found in a line', () => {
  const city = { settings: { arch: 9, pop: 9000 } }, place = { town: 'Port Test', street: 'Water Street', hour: 15, heading: 0, sights: [{ name: 'power plant', dx: 2500, dz: 0 }], tags: [] }; let brief = 0;
  for (let i = 0; i < 900; i++) { const P = CP.meet(city, i / 900), C = CP.talk(P, place); if (P.brief) { brief++; assert.ok(C.brief && C.over && !C.choices.length); } assert.ok(C.line && !/[{}]|undefined/.test(C.line), C.line); } assert.ok(brief > 240 && brief < 390, String(brief));
  for (const role of ['camp', 'street']) for (let i = 0; i < 40; i++) { const P = CP.meet(city, i / 40, role); P.brief = false; const C = CP.talk(P, place); assert.ok(!C.choices.some((c) => c.id === 'rude')); for (const id of ['how', 'story', 'day', 'help', 'town', 'give', 'give', 'bye']) { CP && C.choose(C.choices.findIndex((c) => c.id === id)); assert.ok(C.line && !/[{}]|undefined/.test(C.line), C.line); } assert.ok(C.over); }
  const line = CP.route(place.sights[0], 0), k = CP.keys(line); assert.equal(line.slice(...k[0]), '2.5 kilometres'); assert.deepEqual(CP.keys('Hello.'), []);
});
test('the face on the card is the person on the sidewalk: the shader’s own clothes, and someone in every picture', () => {
  const glsl = read('islandflight.js').match(/const vec3 SHIRT\[8\]=vec3\[8\]\((.*?)\);\n/)[1].match(/[\d.]+(?=[,)])/g).map(Number).filter((v) => v < 1), mesh = A.person(); for (let v = 0; v < 8; v++) if (v % 9 !== 5) PO.dress(v, 6, [1, 1, 1], [0, 1.3, 0], 0, 0).forEach((c, i) => assert.ok(Math.abs(c - glsl[v * 3 + i]) < 1e-6));
  const pics = [0, 7, 21].map((v) => PO.picture(72, v, mesh)); for (const q of pics) { let lit = 0; for (let i = 0; i < q.length; i += 4) if (Math.max(q[i], q[i + 1], q[i + 2]) > 110) lit++; assert.ok(lit > 250, String(lit)); } assert.notDeepEqual(pics[0], pics[1]);
});
test('the page: the new files are listed; the BMW is gone from every list; the planet tells which biome one is in', () => {
  const html = read('index.html'), sw = read('sw.js'); for (const f of ['citywear.js', 'cityfx.js', 'cityportrait.js']) assert.ok(html.includes(`<script src="${f}" defer>`) && sw.includes(`'./${f}'`), f); assert.ok(html.indexOf('citywear.js') < html.indexOf('cityworks.js'));
  for (const f of ['index.html', 'sw.js', 'drive.js', 'planetdrive.js', 'planetview.js', 'islandflight.js', 'games/botanyblast/index.html']) assert.ok(!/bmw|ownvehicle\.js/i.test(read(f)), f);
  assert.match(read('planetview.js'), /id="gvBiomeHere"/); assert.match(read('planetview.js'), /hudFeed\(ll, id, hr\); biomeHere\(u, id\);/);
});
