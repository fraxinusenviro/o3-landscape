/* 3.2: public art and advertising (cityart.js): the shapes, the sheets, and where they stand in a city. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const A = require('../cityart.js'), W = require('../cityworks.js'), I = require('../island.js'), BK = require('../buildings.js'), G = require('../games/pigeoncity/world.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), KINDS = Object.keys(A.props);
let made = null; const city = () => made || (made = (() => { const g = I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'european', pop: 30000 } }) }); return { g, P: W.plan(g) }; })());

test('what a city has on its boards is the same for the same number, and another for another', () => {
  assert.deepEqual(A.choose(7), A.choose(7)); assert.notDeepEqual(A.choose(7), A.choose(8)); const c = A.choose(7); for (const k of ['artWide', 'artTall', 'adWide', 'adTall']) assert.equal(c[k].length, 8, k); assert.equal(c.marks.length, 16);
  for (const q of [...c.adWide, ...c.adTall]) assert.ok(q.maker && q.what && q.say && !/undefined/.test(q.maker + q.what + q.say));
});
test('half the pictures are files, each of them there; an advertisement is for the goods it stands in for, and no file hangs twice', () => {
  const on = (seed) => Array.from({ length: A.COUNT }, (_, i) => A.files(3 + i, seed)).flat(), there = (f) => fs.existsSync(path.join(__dirname, '..', f));
  for (const seed of [1, 7, 4211]) { const L = on(seed); assert.equal(L.length, 24); assert.equal(new Set(L.map((f) => f.src)).size, 24); for (const f of L) { assert.ok(there(f.src), f.src); assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= 1 && f.y + f.h <= 1); } const C = A.choose(seed); for (const q of [...C.adWide, ...C.adTall]) if (q.file) assert.ok(q.file.includes('-' + q.kind + '-')); assert.equal(C.marks.filter((m) => m.file).length, 8); }
  assert.notDeepEqual(on(1), on(2)); for (const s of ['wide', 'tall']) { for (const k of A.GOODS) for (const n of [1, 2]) assert.ok(there(`textures/cityart/ad-${s}-${k}-${n}.webp`), k); for (const n of A.PAINTED[s]) assert.ok(there(`textures/cityart/art-${s}-${n}.webp`), n); }
  const s = read('buildings.js'); assert.match(s, /A\.files\(k, n\)/); assert.match(s, /\(\) => null\)\)/, 'a file that does not come leaves the painted one');
});
test('every picture lies within its sheet, and no two on the same place', () => {
  for (const [k, n] of [['artWide', 8], ['artTall', 8], ['adWide', 8], ['adTall', 8], ['marks', 16]]) { const s = A.SHEETS[k], seen = new Set(); for (let i = 0; i < n; i++) { const u = A.uv(s, i), l = A.layer(s, i); assert.ok(u.every((v) => v > 0 && v < 1) && u[0] < u[2] && u[1] < u[3]); assert.ok(l >= 3 && l < 3 + A.COUNT, k + ' ' + l); const id = l + '/' + u.join(); assert.ok(!seen.has(id)); seen.add(id); } }
  assert.match(read('buildings.js'), new RegExp('const ART = ' + A.COUNT + '\\b'), 'there is a layer for each sheet');
});
test('every sculpture and every sign is a whole shape', () => {
  assert.equal(new Set(A.FAMILY).size, A.FAMILY.length); assert.ok(A.FAMILY.length >= 14 && A.GIANTS.length >= 10); const { P } = city();
  for (const k of KINDS) { const L = P.props.filter((q) => q.kind === k); assert.ok(L.length, 'a city has a ' + k); for (const q of L.slice(0, 12)) { const M = W.maker(); M.at(0, 0, 0, 0); A.props[k](M, q.h, q.extra); assert.ok(M.V.length && M.I.length % 3 === 0 && M.V.every(Number.isFinite), k); assert.ok(Math.max(...M.I) < M.V.length / W.STRIDE, k); } }
});
test('what stands on the ground stands on it: dry, out of the road and out of the houses', () => {
  const { g, P } = city(), at = G.ground(g); let n = 0;
  for (const q of P.props) if (['sculpture', 'artboard', 'lightbox', 'column', 'pylon', 'giantpole'].includes(q.kind)) { n++; assert.ok(at.dry(q.x, q.z), q.kind + ' in the water'); const s = at.street(q.x, q.z); assert.ok(!s || s.gap > 0, q.kind + ' in the road'); assert.ok(!at.built(q.x, q.z, 0), q.kind + ' in a house'); } assert.ok(n > 150, String(n));
});
test('what is seen from far is drawn once: by the large squares, and then not by the small ones', () => {
  const { g, P } = city(), at = { y: () => 0 }, far = P.props.find((q) => q.kind === 'pylon'), i = Math.floor(far.x / W.CHUNK), j = Math.floor(far.z / W.CHUNK), size = (m) => (m ? m.verts.length : 0);
  assert.ok(size(W.tall(g, Math.floor(far.x / W.LINES), Math.floor(far.z / W.LINES), at)) > 0); assert.ok(size(W.chunk(g, i, j, { ...at, apart: true })) < size(W.chunk(g, i, j, at)));
});
test('the file is on every page that has cities, and is kept for when there is no connection', () => {
  for (const f of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const s = read(f); assert.ok(s.indexOf('src="cityart.js"') > 0 && s.indexOf('src="cityart.js"') < s.indexOf('src="cityworks.js"'), f); } assert.ok(read('sw.js').includes("'./cityart.js'")); assert.ok(BK.SKIN.poster);
});

test('wide ads rotate one food, clinic and local favourite per city and reach all eighteen files', () => {
  const food = ['ham', 'sardines', 'kimchi', 'ham-cake', 'devilled-eggs', 'pickles'];
  const locals = ['gus-cod-cakes', 'dot-ham-cake', 'ko-kimchi-dog', 'eddie-berry-float', 'pearl-devilled-eggs', 'sal-sardine-toast'];
  const clinics = ['alkaptonuria', 'wilson-disease', 'cystinuria', 'gaucher-disease', 'pku', 'acromegaly'];
  const seen = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const ads = A.choose(seed).adWide.filter((a) => a.textOnly);
    for (const list of [food, clinics, locals]) assert.equal(ads.filter((a) => list.includes(a.kind)).length, 1);
    for (const ad of ads) {
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'textures/cityart', ad.file + '.webp')));
      seen.add(ad.kind);
    }
  }
  assert.deepEqual(seen, new Set([...food, ...clinics, ...locals]));
});
