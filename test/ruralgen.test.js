/* Runs on Node's built-in test runner:  node --test test/ruralgen.test.js
 * 4.14: the country's buildings (ruralgen.js settles them, ruralkit.js builds and draws them). Their settings as a string and
 * back; every type makes a sound mesh, the same each time, on level ground and on a slope, at each level of detail; the stuff
 * they are made of is drawn by buildings.js; and the town's buildings, and their codes, are what they were. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = require('../ruralgen.js'), K = require('../ruralkit.js'), B = require('../buildgen.js'), O = require('../osm.js'), ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), S = 13, IDS = Object.keys(R.TYPES);
const flat = () => 0, slope = (x, z) => x * .12 - z * .07, mesh = (p, ground = flat, o = {}) => O.buildMesh(R.generate(p).buildings, ground, { roofDetail: 2, ...o });
const parts = (m) => { const s = new Set(); for (let i = 7 + 2; i < m.verts.length; i += S) s.add(m.verts[i]); return s; };
const has = (m, k) => parts(m).has(10 + k);

test('the series has the buildings it was asked for, and each one says what it is made of', () => {
  for (const id of ['cottage', 'tudor', 'hall', 'farmhouse', 'longhouse', 'barn', 'stickhut', 'polehut', 'beachrow', 'stilthut', 'palapa']) assert.ok(R.TYPES[id], id);
  assert.ok(IDS.length >= 15); assert.equal(new Set(IDS.map((id) => R.TYPES[id].name)).size, IDS.length, 'no two of a name');
  const of = (type) => mesh({ type, seed: 5 });
  for (const t of ['cottage', 'cob', 'hall', 'croft', 'roundhouse', 'stickhut', 'palapa', 'stilthut']) assert.ok(has(of(t), K.SKIN.thatch), t + ' is thatched');
  for (const t of ['hall', 'farmhouse', 'longhouse', 'croft', 'barn']) assert.ok(has(of(t), K.SKIN.masonry), t + ' is of stone');
  for (const t of ['tudor', 'hall']) { const m = of(t); assert.ok(has(m, K.SKIN.daub) && has(m, K.SKIN.timber), t + ' is timber and plaster'); }
  for (const t of ['tudor', 'farmhouse', 'longhouse', 'barn', 'cabin']) assert.ok(has(of(t), K.SKIN.tile), t + ' has a roof laid in courses');
  assert.equal(R.generate({ type: 'beachrow', seed: 5 }).buildings.length > 2, true, 'beach huts stand in a row');
});

test('settings: kept within their bounds, the same when settled twice, and a string and back', () => {
  for (const id of IDS) for (const seed of [1, 77, 4801]) {
    const p = R.normalize(R.shuffle(seed, id)); assert.equal(p.type, id); assert.deepEqual(R.normalize(p), p, id);
    const c = R.encode(p); assert.ok(c.startsWith('r1-'), c); assert.deepEqual(R.decode(c), p, id);
  }
  for (const f of R.FIELDS) { const k = Array.isArray(f) ? f[0] : f.key || f.k; assert.ok(k in R.normalize({ type: 'cottage' }), k); }
  const wild = R.normalize({ type: 'cottage', width: 1e9, pitch: -50, walls: 'cheese', depth: NaN }), back = R.normalize(wild);
  assert.ok(Number.isFinite(wild.width) && wild.width < 100 && wild.pitch > 0 && Number.isFinite(wild.depth) && wild.walls !== 'cheese'); assert.deepEqual(back, wild);
  for (const bad of ['', 'b1-', 'r1', 'nonsense', null, undefined]) assert.equal(R.decode(bad), null, String(bad));
  assert.equal(R.decode(B.encode(B.normalize({ type: 'tenement', seed: 1 }))), null, 'a town code is not a country one'); assert.equal(B.decode(R.encode(R.normalize({ type: 'cottage' }))), null, 'nor the other way');
});

test('every type makes a sound mesh: whole numbers, unit normals, faces wound the way they look, and never too heavy', () => {
  for (const id of IDS) for (const seed of [3, 21, 48]) for (const [ground, roofDetail] of [[flat, 2], [slope, 2], [slope, 0]]) {
    const m = mesh(R.shuffle(seed, id), ground, { roofDetail }), v = m.verts, name = `${id} ${seed} at ${roofDetail}`; let bad = 0, unit = 0, wrong = 0;
    assert.equal(v.length % S, 0); assert.ok(m.indices.length > 300 && m.indices.length / 3 < 16000 * R.generate(R.shuffle(seed, id)).buildings.length, name);
    for (let i = 0; i < v.length; i += S) { for (let k = 0; k < S; k++) if (!Number.isFinite(v[i + k])) bad++; if (Math.abs(Math.hypot(v[i + 3], v[i + 4], v[i + 5]) - 1) > .02) unit++; }
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => m.indices[i + k] * S), e = [0, 1, 2].map((k) => v[b + k] - v[a + k]), f = [0, 1, 2].map((k) => v[c + k] - v[a + k]), q = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      let d = 0; for (let k = 0; k < 3; k++) d += q[k] * (v[a + 3 + k] + v[b + 3 + k] + v[c + 3 + k]); if (d < -1e-5) wrong++;
    }
    assert.equal(bad, 0, name + ': not a number'); assert.equal(unit, 0, name + ': normals'); assert.ok(wrong <= m.indices.length / 3 * .002, `${name}: ${wrong} faces look the other way`);
  }
});

test('the same settings build the same house, another seed another, and less detail is lighter', () => {
  for (const id of IDS) {
    const p = R.normalize({ type: id, seed: 9 }), a = mesh(p), b = mesh(p), c = mesh({ ...p, seed: 10 });
    assert.deepEqual(a.verts, b.verts, id); assert.deepEqual(a.indices, b.indices, id); assert.notDeepEqual(a.verts, c.verts, id);
    assert.ok(mesh(p, flat, { roofDetail: 0 }).indices.length < a.indices.length, id + ' is lighter far off');
  }
});

test('it stands on its ground, is about as tall as it says, and can be put down anywhere, turned', () => {
  for (const id of IDS) {
    const g = R.generate({ type: id, seed: 4 }), box = (m) => { const q = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < m.verts.length; i += S) for (let k = 0; k < 3; k++) { q[k * 2] = Math.min(q[k * 2], m.verts[i + k]); q[k * 2 + 1] = Math.max(q[k * 2 + 1], m.verts[i + k]); } return q; };
    const a = box(O.buildMesh(g.buildings, flat, { roofDetail: 2 })); assert.ok(a[2] < .02, id + ' reaches the ground'); assert.ok(a[3] > g.stats.height - .6 && a[3] < g.stats.height + 3, `${id}: ${a[3]} for ${g.stats.height}`);
    const up = box(O.buildMesh(g.buildings, () => 50, { roofDetail: 2 })); assert.ok(Math.abs(up[3] - 50 - a[3]) < .01, id + ' goes up with the ground');
    const b = box(O.buildMesh(R.place(g.buildings, 300, -200, Math.PI / 2, 't'), flat, { roofDetail: 2 }));
    assert.ok(Math.abs((b[0] + b[1]) / 2 - 300) < 12 && Math.abs((b[4] + b[5]) / 2 + 200) < 12, id + ' is where it was put'); assert.ok(Math.abs((b[1] - b[0]) - (a[5] - a[4])) < .3 && Math.abs((b[5] - b[4]) - (a[1] - a[0])) < .3, id + ' is turned a quarter');
  }
});

test('plain paint does not shine: what lies on part 10 carries no glow', () => {
  for (const id of IDS) { const v = mesh({ type: id, seed: 3 }).verts; for (let i = 0; i < v.length; i += S) if (v[i + 9] === 10) assert.equal(v[i + 10], 0, id); }
});

test('carried: the page and the cache have both files before what reads them, and the shaders are in the buildings shader', () => {
  for (const page of ['index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const s = read(page), at = (f) => s.indexOf(`src="${f}.js"`), order = ['buildgen', 'ruralgen', 'ruralkit', 'osm', 'buildings'].map(at); assert.ok(order[0] > 0, page); assert.deepEqual(order, order.slice().sort((a, b) => a - b), page); }
  const sw = read('sw.js'); for (const f of ['./ruralgen.js', './ruralkit.js']) assert.ok(sw.includes(`'${f}'`), f + ' is cached');
  for (const g of [K.GLSL, K.CALL]) { assert.ok(!g.includes('`') && !g.includes('${')); let n = 0; for (const c of g) n += c === '{' ? 1 : c === '}' ? -1 : 0; assert.equal(n, 0, 'its braces close'); }
  const src = read('buildings.js'); for (const [k, n] of Object.entries(K.SKIN)) assert.match(src, new RegExp(`\\b${k}: ${n}\\b`), `${k} has its number in buildings.js`);
});

test('the town is as it was: no building of it is taken for a country one', () => {
  for (const id of Object.keys(B.TYPES)) for (const b of B.generate({ type: id, seed: 2 }).buildings) assert.ok(!b.rural, id);
  const b = { rings: [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]], height: 6, id: 'x' }, far = { ...R.generate({ type: 'cottage', seed: 1 }).buildings[0] };
  const alone = O.buildMesh([b], flat), beside = O.buildMesh([b, far], flat); assert.deepEqual(Array.from(beside.verts).slice(0, alone.verts.length), Array.from(alone.verts), 'a town house is the same beside a cottage');
});
