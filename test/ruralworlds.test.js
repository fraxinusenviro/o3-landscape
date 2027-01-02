/* Runs on Node's built-in test runner:  node --test test/ruralworlds.test.js
 * 4.15: the country's buildings (ruralgen.js) where a world is made: an island's villages, each in a style of its own ground,
 * with barns, farmsteads along the roads and huts on the beach; and the farms in the fields about a city. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const I = require('../island'), PW = require('../procworld'), R = require('../ruralgen'), O = require('../osm'), C = require('../city'), ROOT = path.join(__dirname, '..');
const site = (island, seed = 4211) => PW.normalize({ seed, form: 'coast', island }), isle = (o, seed) => I.generate(site({ type: 'maritime', diameter: 12000, settlement: 2, ...o }, seed));
const g0 = isle({}), village = (b) => /^isl-\d+-\d/.test(b.id), farm = (b) => /^isl-farm/.test(b.id), shore = (b) => /-shore-/.test(b.id);
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), edgeGap = (P, a, b) => { let d = Infinity; for (let i = 0; i <= 20; i++) { const x = a[0] + (b[0] - a[0]) * i / 20, z = a[1] + (b[1] - a[1]) * i / 20; for (let k = 1; k < P.length; k++) { const [x0, z0] = P[k - 1], dx = P[k][0] - x0, dz = P[k][1] - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(x0 + t * dx - x, z0 + t * dz - z)); } } return d; };

test('a village builds in one style, of its own types, and the same island is the same again', () => {
  assert.ok(g0.buildings.every((b) => b.rural && b.source === 'Island' && R.TYPES[b.made]));
  g0.centres.forEach((c, i) => {
    assert.ok(R.STYLES[c.style], c.style); const S = R.STYLES[c.style], may = new Set([...S.core, ...S.home, ...S.yard].map((q) => q[0])), own = g0.buildings.filter((b) => b.id.startsWith(`isl-${i}-`) && !shore(b));
    assert.ok(own.length && own.every((b) => may.has(b.made)), `village ${i} keeps to ${c.style}`);
  });
  assert.deepEqual(isle({}).buildings, g0.buildings); assert.equal(new Set(g0.buildings.map((b) => b.id)).size, g0.buildings.length);
  assert.ok(new Set([1, 2, 3, 4, 5].flatMap((s) => isle({}, s).centres.map((c) => c.style))).size > 3, 'islands differ');
});

test('farmsteads stand along the roads, with barns, in cleared fields; huts stand on the beach, dry', () => {
  const S = I.sampler(g0), farms = g0.buildings.filter(farm), huts = g0.buildings.filter(shore); assert.ok(farms.length > 10 && huts.length > 4);
  assert.ok(farms.some((b) => ['barn', 'tithe'].includes(b.made)));
  const trunk = g0.roads.filter((r) => r.kind === 'trunk'); for (const b of farms) assert.ok(trunk.some((r) => r.line.some((q) => Math.hypot(q[0] - b.x, q[1] - b.z) < 110)), b.id);
  for (const b of huts) for (const q of b.rings[0]) assert.ok(!g0.sea[S.key(...q)] && S.ground(...q) > .6, b.id);
  assert.ok(huts.some((b) => b.made === 'beachrow'));
});

test('nothing stands in a road or in another house, and a door looks to its road', () => {
  for (const g of [g0, isle({ type: 'lowlands', settlement: 3 }, 42)]) {
    for (const b of g.buildings) for (const r of g.roads) { if (r.kind === 'driveway' || !r.line.some((q) => Math.hypot(q[0] - b.x, q[1] - b.z) < 80)) continue; for (let i = 1; i < r.line.length; i++) if (Math.hypot(r.line[i][0] - b.x, r.line[i][1] - b.z) < 80) assert.ok(edgeGap(b.rings[0], r.line[i - 1], r.line[i]) > r.half, `${b.id} is clear of ${r.name}`); }
    const inside = (P, x, z) => { let c = false; for (let i = 1; i < P.length; i++) { const [a, b] = P[i - 1], [u, v] = P[i]; if ((b > z) !== (v > z) && x < (u - a) * (z - b) / (v - b) + a) c = !c; } return c; };
    for (const a of g.buildings) for (const b of g.buildings) if (a !== b && far(a, b) < 40) assert.ok(!a.rings[0].some((q) => inside(b.rings[0], ...q)), `${a.id} and ${b.id}`);
    for (const r of g.roads) if (r.kind === 'driveway') { const [x, z] = r.line.at(-1), b = g.buildings.reduce((p, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? q : p)); assert.ok((r.line[0][0] - b.x) * b.front[0] + (r.line[0][1] - b.z) * b.front[1] > 0, b.id); }
  }
});

test('the style can be asked for, or none; the choice is kept in the island\'s code and an island without one has the code it had', () => {
  for (const k of R.STYLE_IDS) { const o = I.settings({ houses: k }); assert.equal(I.decode(I.encode(o)).houses, k); assert.ok(isle({ houses: k, diameter: 5000 }).centres.every((c) => c.style === k)); }
  const plain = isle({ houses: 'plain' }); assert.ok(plain.buildings.length && plain.buildings.every((b) => !b.rural)); assert.equal(I.decode(I.encode(I.settings({ houses: 'plain' }))).houses, 'plain');
  assert.equal(I.settings({ houses: 'igloo' }).houses, undefined); assert.ok(!/h-/.test(I.encode(I.settings({})))); assert.equal(isle({ settlement: 0 }).buildings.length, 0);
});

test('a large island stays within what can be drawn, and crosses from its worker', () => {
  const g = isle({ diameter: 40000, settlement: 3, type: 'granite' }); assert.ok(g.buildings.length > 300 && g.buildings.length < 1400, String(g.buildings.length)); structuredClone(g);
  const t = (n) => O.buildMesh(g.buildings.slice(0, n), () => 0, { roofDetail: 2 }).indices.length / 3 / n; assert.ok(t(300) < t(40) * .6, 'many in one mesh are made plainer');
});

test('a Studio square takes its houses whole: what ruralkit.js stands them on moves with them', () => {
  const p = { ...site({ type: 'maritime', diameter: 12000, settlement: 2, auto: true }), size: 1000 }, w = I.windowFor(g0, p), [ox, oz] = I.origin(g0, p); assert.ok(w.buildings.length > 5);
  for (const b of w.buildings) assert.ok(Math.hypot(b.at[0] - b.x, b.at[1] - b.z) < .1);
  const m = O.buildMesh(w.buildings, w.height, { roofDetail: 1 }); let out = 0; for (let i = 0; i < m.verts.length; i += 13) if (Math.max(Math.abs(m.verts[i]), Math.abs(m.verts[i + 2])) > 530) out++; assert.equal(out, 0);
});

test('a city has farms in its farmland, clear of its streets, and none when it has no farmland; its town is as it was', () => {
  const city = (o) => I.generate(site({ city: { preset: 'valley', ...o } }, 42)), g = city({}), farms = g.buildings.filter((b) => b.farm), bare = city({ agri: 0 }); assert.ok(farms.length > 10);
  assert.ok(farms.every((b) => b.rural && b.district === 'farm' && C.urbanAt(g, b.x, b.z) < .5)); assert.equal(bare.buildings.filter((b) => b.farm).length, 0);
  assert.deepEqual(g.buildings.filter((b) => !b.farm), bare.buildings); assert.ok(g.buildings.findIndex((b) => b.farm) === bare.buildings.length, 'they come after the town');
  for (const b of farms) for (const r of g.roads) for (let i = 1; i < r.line.length; i++) if (r.kind !== 'driveway' && Math.hypot(r.line[i][0] - b.x, r.line[i][1] - b.z) < 60) assert.ok(edgeGap(b.rings[0], r.line[i - 1], r.line[i]) > r.half, b.id);
});

test('carried: what makes and what draws them is loaded before the islands, in every page and in the worker', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const page of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const s = read(page), at = ['buildgen', 'ruralgen', 'ruralkit', 'osm', 'buildings', 'city', 'island'].map((f) => s.indexOf(`src="${f}.js"`)); assert.ok(at[0] > 0, page); assert.deepEqual(at, at.slice().sort((a, b) => a - b), page); }
  assert.match(read('index.html'), /id="isHouses"/);
});

test('a city kept from before 4.15, and the city of Pigeon City\'s story, have no farms; the setting is kept in the code', () => {
  const was = C.encode2(C.preset('valley', {})).replace(/-fm\d+/, ''), old = C.decode2(was); assert.equal(old.farms, 0); assert.equal(C.decode2(C.encode2(C.preset('valley', {}))).farms, 60);
  const W = require('../games/pigeoncity/world.js'); assert.equal(W.params(I, C).island.city.farms, 0);
});

test('the town comes first: its works take the ground they would have had, and a farm in their way goes with its lane', () => {
  const WK = require('../cityworks.js'), places = (P) => P.sites.map((s) => [s.kind, Math.round(s.x), Math.round(s.z)].join()); let met = 0;
  // Two towns, and the city of test/freeway.test.js whose lagoons a farm once stood on (and so turned its motorway away).
  const Pigeon = require('../games/pigeoncity/pigeon.js'), seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); global.OzoneCity = C;
  for (const p of [site({ city: { preset: 'village' } }, 42), site({ city: { preset: 'valley' } }, 42), Pigeon.dream(I, C, seeded(11))]) {
    const make = (farms) => I.generate({ ...p, island: { ...p.island, city: { ...p.island.city, farms } } }), a = make(0), b = make(60), had = b.buildings.length, P = WK.plan(a), Q = WK.plan(b); met += had - b.buildings.length;
    assert.ok(P.sites.length); assert.deepEqual(places(Q), places(P)); const farms = b.buildings.filter((q) => q.farm), lanes = b.roads.filter((r) => r.farm), tags = new Set(farms.map((q) => q.parcel)); assert.ok(farms.length && lanes.every((r) => tags.has(r.farm)));
    for (const s of Q.sites) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), on = ([x, z]) => Math.abs((x - s.x) * c + (z - s.z) * n) < s.w / 2 + 4 && Math.abs((z - s.z) * c - (x - s.x) * n) < s.d / 2 + 4; for (const q of farms) assert.ok(!q.rings[0].some(on), q.id + ' is on the ' + s.kind); }
  }
  assert.ok(met > 0, 'there was a farm in the way somewhere');
});
