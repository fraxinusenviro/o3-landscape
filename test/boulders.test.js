/* 2.5: boulders on planets and islands (boulders.js), an island's stream banks, shores and boulder blocks (islandrock.js). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const B = require('../boulders.js'), RK = require('../islandrock.js'), WL = require('../waterlab.js'), I = require('../island.js'), T = require('../islandtravel.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const p = { seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true }) }, g = I.generate(p), S = T.surface(g, p);
const at = (k) => [k % g.n * g.cell - g.span / 2, Math.floor(k / g.n) * g.cell - g.span / 2];
const blocks = (s) => { const L = []; for (let i = -18; i < 18; i++) for (let j = -18; j < 18; j++) L.push(...s.rock.boulderBlock(i, j)); return L; }, all = blocks(S);
test('each kind of place calls for its own boulders, and cleared or soft ground for none', () => {
  const c = { slope: 6, above: 8, convex: .5, hi: .2, biome: 'meadow', field: .3 };
  assert.equal(B.site(c).name, 'erratic'); assert.equal(B.site({ ...c, field: .9 }).name, 'field'); assert.equal(B.site({ ...c, slope: 25, above: 55 }).name, 'talus');
  assert.equal(B.site({ ...c, convex: .9, hi: .8, biome: 'barren', field: .6 }).name, 'tor'); assert.equal(B.site({ ...c, river: true }).name, 'river'); assert.equal(B.site({ ...c, shore: .5, seaShore: true, rocky: 1 }).name, 'shore');
  for (const biome of ['marsh', 'corn', 'dune']) assert.equal(B.site({ ...c, biome }), null, biome); assert.equal(B.site({ ...c, slope: 60 }), null); assert.equal(B.site({ ...c, water: 1, depth: 9 }), null);
  const heap = B.site({ ...c, convex: .9, hi: .8, biome: 'barren', field: .9 }); let n = 0, m = 0; for (let i = 1; i < 900; i++) { const a = B.lay(heap, 16, rng(i * 104729), 1), b = B.lay(heap, 16, rng(i * 104729), 2); n += a.length; m += b.length; for (const q of a) assert.ok(q.dia > .5 && q.dia <= B.MAX, String(q.dia)); assert.equal(B.lay(heap, 16, rng(i * 104729), 0).length, 0); }
  assert.ok(m > n * 1.5, n + ' ' + m);
});
test('an island’s boulders: large, the same every time, clear of roads and houses, solid, and as many as asked for', () => {
  assert.ok(all.length > 2000 && all.filter((q) => q.dia > 4).length > 200); assert.ok(Math.max(...all.map((q) => q.dia)) > 7);
  assert.deepEqual(T.surface(g, p).rock.boulderBlock(-8, 1), S.rock.boulderBlock(-8, 1)); assert.equal(blocks(T.surface(g, p, { boulders: 0 })).length, 0); assert.ok(blocks(T.surface(g, p, { boulders: 2 })).length > all.length * 1.4);
  for (const q of all) { const a = S.sample(q.x, q.z); assert.ok(a.road > q.r + 1.3, 'on a road'); assert.ok(!S.blocked(q.x, q.z, q.r)); }
  const q = all.find((q) => !q.lift && q.dia > 4), h = S.rock.boulderHit(q.x + q.r, q.z, .3); assert.ok(h && h.depth > 0 && Math.hypot(h.nx, h.nz) > .99); assert.ok(S.rock.boulderTop(q.x, q.z) > S.sample(q.x, q.z).ground + 1);
});
test('no tree grows out of a boulder once its square has been asked for', () => {
  const q = all.filter((q) => q.dia > 3); for (const b of q.slice(0, 200)) S.clearTrees(b.x - 8, b.z - 8, 16);
  for (const b of q.slice(0, 200)) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = S.tree(Math.floor(b.x / 6) + i, Math.floor(b.z / 6) + j); assert.ok(!t || Math.hypot(t.x - b.x, t.z - b.z) >= b.r); }
});
test('a stream lies in a bed cut to the Water Lab’s section: water over the bed, below the land beside it, shallow enough to ford', () => {
  const st = g.streams.filter((k) => g.H[k] > 5 && !g.lake[k] && !g.lake[g.next[k]]); let n = 0;
  for (let i = 0; i < st.length; i += 23) { const [x, z] = at(st[i]), [u, v] = at(g.next[st[i]]), l = Math.hypot(u - x, v - z), mx = (x + u) / 2, mz = (z + v) / 2, a = { ...S.sample(mx, mz) }; if (a.road < 6 || a.deck > -Infinity || !a.cut) continue; n++;
    assert.ok(a.depth > .1 && a.depth < .5, 'depth ' + a.depth); assert.ok(a.ground < S.height(mx, mz) - .15); assert.ok(Math.abs(a.renderY - a.ground - a.depth) < 1e-6);
    const w = 7 + 1.1 + 2.2 * Math.sqrt(g.flow[st[i]] / 1e6), b = S.sample(mx - (v - z) / l * w, mz + (u - x) / l * w); if (!b.cut && b.river > 6) assert.equal(b.ground, S.height(mx - (v - z) / l * w, mz + (u - x) / l * w)); }
  assert.ok(n > 40, String(n));
  for (const w of [1.5, 4, 9]) { const s = RK.section(w, false); assert.ok(s.fill < s.depth && s.fill <= RK.DEEP); assert.ok(RK.wetEdge(s) > 0 && RK.wetEdge(s) < s.band); } assert.equal(RK.section(6, true).kind, 'estuary');
});
test('its stones are the lab’s, beside and in the water; and a recipe in use changes them', () => {
  const k = g.streams.filter((k) => g.H[k] > 20 && !g.lake[k]).sort((a, b) => g.flow[b] - g.flow[a])[600], [x, z] = at(k), n = (s) => { let t = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) t += s.rockBlock(Math.floor(x / 16) + i, Math.floor(z / 16) + j).reduce((a, q) => a + q.length / 6, 0); return t; };
  const before = n(S); assert.ok(before > 100, String(before)); const kind = S.rock.bank(x, z).s.section.kind;
  try { WL.use(kind, WL.normalize(kind, { ...WL.defaults(kind), bedD: 0, bankD: 0 })); assert.ok(n(T.surface(g, p)) < before * .6); } finally { WL.use(kind, null); }
  assert.equal(WL.site({ water: 0, depth: 0, shore: .5, seaShore: true, slope: 4 }, .3), null, 'a Studio square keeps its own'); assert.ok(WL.site({ water: 0, depth: 0, shore: .5, seaShore: true, slope: 4 }, .3, true));
});
test('both worlds load and use them', () => {
  const html = read('index.html'), sw = read('sw.js'), pv = read('planetview.js'); for (const f of ['boulders.js', 'islandrock.js', 'citybeasts.js']) assert.ok(html.includes(`<script src="${f}" defer>`) && sw.includes(`'./${f}'`), f);
  assert.ok(html.indexOf('waterlab.js') < html.indexOf('islandrock.js') && html.indexOf('boulders.js') < html.indexOf('islandrock.js') && html.indexOf('islandrock.js') < html.indexOf('islandtravel.js'));
  assert.match(pv, /cull\(om, t\.radius\)/, 'a stone tile is looked for where its ground is, not at the level of the sea'); assert.match(pv, /id="gvBoulders"/);
});
