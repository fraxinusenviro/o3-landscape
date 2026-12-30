// Wetland Scene (wetlandscene.js): its pure core — the places, their ground and water, the plant zones, the measures — and how it is
// wired. Run with: node --test test/*.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const C = require('../wetlandscene.js'), SC = require('../sculpt.js'), SL = require('../sceneland.js'), SH = require('../shell.js'), G = require('../grass.js'), GIS = require('../gis.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), SIZE = 250, IDS = Object.keys(C.TEMPLATES);

test('settings are made whole, and the same whichever way they come', () => {
  const s = C.norm(null); assert.strictEqual(s.template, 'marsh'); assert.deepStrictEqual(C.norm(JSON.parse(JSON.stringify(s))), s);
  const t = C.norm({ template: 'pond', water: 9, wild: 5, open: -2, seed: -4.4, off: [[1, 2, 900], ['x', 1, 2], [3, 4]], lodges: [[1, 2, 3], [NaN, 1]] });
  assert.strictEqual(t.water, C.TEMPLATES.pond.water[1]); assert.strictEqual(t.wild, 1); assert.strictEqual(t.open, 0); assert.strictEqual(t.seed, 4); assert.deepStrictEqual(t.off, [[1, 2, 30]]); assert.deepStrictEqual(t.lodges, [[1, 2]]);
  assert.strictEqual(C.norm({}).lodges, null, 'the template’s own lodges'); assert.notStrictEqual(C.reseed(5, () => 0.3), 5); assert.strictEqual(C.waterText(0), 'Usual level'); assert.strictEqual(C.waterText(-0.4), '40 cm lower');
});

test('every place holds its water at every level: none at the edge of the site, none over the dam', () => {
  const n = 257, cell = SIZE / (n - 1), at = (i) => (i / (n - 1) - 0.5) * SIZE, back = (v) => (v / SIZE + 0.5) * (n - 1);
  for (const template of IDS) for (const seed of [1, 7, 99, 1234, 777777]) {
    const P = C.place({ template, seed }, SIZE), g = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = 20 + P.h(at(i), at(j));
    for (const water of [C.TEMPLATES[template].water[0], 0, C.TEMPLATES[template].water[1]]) {
      const s = { template, seed, water }, w = SL.waterGrid({ n, ground: g, base: null, land: C.land(s, SIZE, 20), xOf: at, zOf: at, iOf: back, jOf: back, groundAt: (x, z) => 20 + P.h(x, z), cell });
      assert.ok(w.pond[0].cells > 150, `${template} ${seed} at ${water}: some water`); const lv = Math.fround(20 + water);
      for (let k = 0; k < n * n; k++) { if (!(w.level[k] > g[k]) || Math.abs(w.level[k] - lv) > 1e-4) continue; const i = k % n, j = (k / n) | 0; assert.ok(i > 2 && j > 2 && i < n - 3 && j < n - 3, `${template} ${seed} at ${water} reaches the edge`); if (P.dam) assert.ok(at(j) < 62, `${seed} at ${water}: over the dam`); }
    }
  }
});

test('the ground is one operation of the design surface: it replays the same, under what is sculpted later', () => {
  SC.register('wetland', { kind: 'polygon', label: 'Wetland basin', evaluate: C.evaluate, ownSinks: true });
  const n = 126, src = new Float32Array(n * n).fill(20), grid = SC.makeGrid(null, n, n, SIZE, SIZE), o = C.op({ template: 'marsh', seed: 3 }, SIZE, SIZE, 2);
  const a = SC.replay(grid, src, [o]), b = SC.replay(grid, src, JSON.parse(JSON.stringify([o]))); assert.deepStrictEqual(a.results[0].errors, []); assert.deepStrictEqual(a.values, b.values);
  const P = C.place({ template: 'marsh', seed: 3 }, SIZE), k = 60 * n + 40; assert.ok(Math.abs(a.values[k] - 20 - P.h(SC.xOf(grid, 40), SC.zOf(grid, 60))) < 1e-4);
  const brush = { type: 'brush', pts: [[0, 0]], params: {} }, ops = C.withOp([brush, o], C.op({ template: 'marsh', seed: 9 }, SIZE, SIZE, 2)); assert.strictEqual(ops.length, 2); assert.strictEqual(ops[0].params.seed, 9); assert.strictEqual(ops[1], brush);
});

test('the plants: the same each time, within the limits, each near the depth of its zone', () => {
  for (const template of IDS) for (const detail of ['light', 'full']) {
    const s = { template, seed: 12, wild: 1 }, p = C.plan(s, { size: SIZE, detail }), q = C.plan(s, { size: SIZE, detail }); assert.deepStrictEqual(p.items, q.items);
    const cap = C.DETAIL[detail], n = (ids) => ids.reduce((t, id) => t + (p.counts[id] || 0), 0), T = C.TEMPLATES[template]; assert.ok(n(T.herbs) <= cap.herbs && n(T.shrubs) <= cap.shrubs && n(T.trees) <= cap.trees); assert.ok((p.counts.wood || 0) < 900);
    for (const t of p.items) { if (t.zone === 'wood') continue; const z = C.ZONES[t.zone], d = p.place.level(t.x, t.z, 0) - p.place.h(t.x, t.z); assert.ok(d > z.depth[0] - 0.95 && d < z.depth[1] + 0.95, `${t.zone} at ${d.toFixed(2)} m`); if (!z.wet) assert.ok(d <= 0.31, t.zone + ' stands out of the water'); if (t.zone === 'lily') assert.ok(d > 0.05, 'a lily floats'); }
  }
});

test('the controls: water moves the bands, openness opens the water, wildness breaks the bands, a gap stays clear', () => {
  const plan = (o) => C.plan({ template: 'marsh', seed: 5, wild: 0, open: 0, ...o }, { size: SIZE, detail: 'full' }), mean = (p, z) => { const l = p.items.filter((t) => t.zone === z); return l.reduce((a, t) => a + Math.hypot(t.x, t.z), 0) / l.length; };
  const low = plan({ water: -0.5 }), mid = plan({}), high = plan({ water: 0.4 }); assert.ok(mean(low, 'cattail') < mean(mid, 'cattail') - 3 && mean(mid, 'cattail') < mean(high, 'cattail') - 3, 'cattails follow the shore out');
  assert.ok(plan({ open: 1 }).counts.cattail < mid.counts.cattail * 0.25); assert.ok(C.measure({ template: 'marsh', seed: 5, open: 1 }, SIZE).openM2 > C.measure({ template: 'marsh', seed: 5, open: 0 }, SIZE).openM2);
  const stray = (p) => p.items.filter((t) => { const z = C.ZONES[t.zone]; if (t.zone === 'wood') return false; const d = -p.place.h(t.x, t.z); return d < z.depth[0] - 0.01 || d > z.depth[1] + 0.01; }).length; assert.strictEqual(stray(mid), 0, 'neat: every plant in its band'); assert.ok(stray(plan({ wild: 1 })) > 300);
  const at = mid.items.find((t) => t.zone === 'cattail'), gap = plan({ off: [[at.x, at.z, 4]] }); assert.ok(gap.items.every((t) => Math.hypot(t.x - at.x, t.z - at.z) > 4)); assert.ok(gap.total <= mid.total);
  // openness only takes plants away; those left are where they were
  const key = (t) => t.item + t.x + ',' + t.z, was = new Set(C.plan({ template: 'marsh', seed: 5, wild: 0.5, open: 0 }, { size: SIZE, detail: 'full' }).items.filter((t) => t.zone === 'cattail').map(key)); const kept = C.plan({ template: 'marsh', seed: 5, wild: 0.5, open: 0.6 }, { size: SIZE, detail: 'full' }).items.filter((t) => t.zone === 'cattail'); assert.ok(kept.length > 20 && kept.filter((t) => was.has(key(t))).length > kept.length * 0.5);
});

test('water and measures: streams drawn by hand are kept, areas are in true metres', () => {
  const was = { gw: null, ponds: [{ id: 'p1', x: 5, z: 5, level: null }, { id: 'wet', x: 0, z: 0, level: 3 }], streams: [{ id: 's1', pts: [[0, 0], [1, 1]] }] }, l = SL.normLand(C.land({ template: 'pond', seed: 2, water: -0.2 }, SIZE, 20, was));
  assert.deepStrictEqual(l.ponds.map((p) => p.id), ['wet', 'p1']); assert.ok(Math.abs(l.ponds[0].level - 19.8) < 1e-6); assert.deepStrictEqual(l.streams.map((q) => q.id), ['wet1', 'wet2', 's1']);
  const m = C.measure({ template: 'pond', seed: 2 }, SIZE); assert.ok(m.waterM2 > 1500 && m.waterM2 < 12000); assert.ok(m.deepest > 1.5 && m.deepest < 3); assert.ok(m.openM2 <= m.waterM2); const all = Object.values(m.bands).reduce((a, b) => a + b, 0); assert.ok(Math.abs(all - SIZE * SIZE) < 1200); assert.strictEqual(C.area(12345), '1.23 ha');
});

test('what the plan and the cover name exists: library plants, grasses, land classes', () => {
  const lib = new Set(JSON.parse(read('library/index.json')).models.map((m) => 'lib_' + m.id)), app = read('app.js');
  for (const [id, z] of Object.entries(C.ZONES)) for (const m of z.mix) { assert.ok(m[0].startsWith('lib_') ? lib.has(m[0]) : new RegExp('\\n\\s+' + m[0] + ':\\{').test(app), id + ': ' + m[0]); assert.ok(m[2] < m[3]); }
  for (const T of Object.values(C.TEMPLATES)) for (const z of [...T.herbs, ...T.shrubs, ...T.trees]) assert.ok(C.ZONES[z], z);
  for (const c of C.COVERS) { assert.ok(GIS.CLASSES[c.cls], c.cls); if (c.grass) assert.ok(G.KEYS.includes(c.grass[0])); }
  assert.strictEqual(G.standGrass({ cls: 'forest', grass: null }, 0), null); assert.deepStrictEqual(G.standGrass({ cls: 'forest', grass: { type: 2, density: 0.5 } }, 0), { type: 2, density: 0.5 });
  const grid = C.covers({ template: 'pond', seed: 4 }, 64, SIZE); assert.ok(new Set(grid).size >= 5 && Math.max(...grid) < C.COVERS.length);
});

test('wiring: a tool on Home, a project of its own, cached, core only in a game page, nothing automatic stored', () => {
  const T = SH.HOME_TOOLS.find((t) => t.id === 'wetland'), src = read('wetlandscene.js'), html = read('index.html'), sw = read('sw.js'); assert.ok(T && src.includes("SH.register({ id: 'wetland'"));
  const r = SH.recents([{ id: 'a', name: 'M', meta: { editor: 'wetland', wetland: { template: 'marsh' } }, terrain: { source: 'proc:flat:1:1:0:mixed', width: 250 } }], []); assert.strictEqual(r[0].wetland, true); assert.strictEqual(r[0].env, 'scene'); assert.ok(r[0].sub.includes('Wetland')); assert.ok(read('shell.js').includes('OzoneWetland.openProject(r.id)'));
  const at = (f) => html.indexOf('src="' + f + '"'); assert.ok(at('wetlandscene.js') > at('sceneland.js') && at('sceneland.js') > at('sculpt.js')); assert.ok(html.includes('href="wetlandscene.css"'));
  for (const f of ['wetlandscene.js', 'wetlandscene.css', 'brand/home/wetland.webp', ...IDS.map((t) => 'brand/home/wetland-' + t + '.webp')]) { assert.ok(sw.includes(`'./${f}'`), f); assert.ok(fs.existsSync(path.join(__dirname, '..', f)), f); }
  assert.ok(src.includes('!document.documentElement.dataset.kiosk && !window.OZONE_GAME') && !src.includes('S.placed.push') && !/getContext\(['"]webgl/.test(src));
  assert.ok(read('app.js').includes('window.wetlandLayer') && read('paint.js').includes('window.wetlandLand') && (read('procworld.js') + read('procworldui.js')).includes('WL.wanted()') && read('sceneeditor.js').includes('p.meta.wetland'));
  for (const g of ['botanyblast', 'acornalley']) assert.ok(read('games/' + g + '/index.html').includes('src="wetlandscene.js"'));
});

test('older scenes read back exactly as they were; what is new is kept only where it is used', () => {
  const old = { v: 1, template: 'pond', seed: 11, water: -0.2, wild: 0.5, open: 0.4, off: [[1, 2, 4]], lodges: null }; assert.deepStrictEqual(C.norm(old), old);
  const s = C.norm({ template: 'salt', season: 'winter', year: 5, walks: [[[0, 0], [5, 0]], [[1, 1]], 'x'], cut: [[0, 0], [9, 0]], gaps: { herbs: 0.5, trees: -1, other: 3 }, site: { x: 1, z: 2, r: 9000, y: 40 } });
  assert.strictEqual(s.template, 'marsh', 'a salt marsh needs the tide: it is not laid on real ground'); assert.strictEqual(s.site.r, C.SITE_R[1]); assert.strictEqual(s.site.shape, true); assert.deepStrictEqual(s.walks, [[[0, 0], [5, 0]]]); assert.deepStrictEqual(s.gaps, { herbs: 0.5 }); assert.strictEqual(s.year, 5); assert.deepStrictEqual(C.norm(JSON.parse(JSON.stringify(s))), s);
  assert.strictEqual(C.norm({ site: { x: 'a', z: 1, y: 2 } }).site, undefined); assert.strictEqual(C.norm({ season: 'monsoon', year: 7 }).season, undefined); assert.strictEqual(C.norm({ site: { x: 0, z: 0, r: 30, y: 5 }, water: 9 }).water, 0.3, 'under the graded rim');
});

test('a salt marsh: the plants keep to the usual high tide, only the water moves', () => {
  const at = (water) => C.plan({ template: 'salt', seed: 4, water }, { size: SIZE, detail: 'light' }); assert.deepStrictEqual(at(-1.2).items, at(0).items); assert.deepStrictEqual(C.covers({ template: 'salt', seed: 4, water: -1.2 }, 64, SIZE), C.covers({ template: 'salt', seed: 4 }, 64, SIZE));
  const m = (w) => C.measure({ template: 'salt', seed: 4, water: w }, SIZE).waterM2; assert.ok(m(-1.2) < m(0) * 0.6 && m(0.3) > m(0) * 2.5, 'the tide goes out, and over the marsh');
  assert.ok(at(0).items.filter((t) => t.zone === 'dune').every((t) => t.z > 80), 'beach grass is on the beach');
});

test('on real ground: nothing outside the circle changes, the water stays in it, and it comes off again', () => {
  const n = 201, W = 300, cell = W / (n - 1), slope = (x, z) => 50 + x * 0.02 + Math.sin(z / 30) * 0.5, src = new Float32Array(n * n), grid = SC.makeGrid(null, n, n, W, W), at = (i) => (i / (n - 1) - 0.5) * W, back = (v) => (v / W + 0.5) * (n - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) src[j * n + i] = slope(at(i), at(j));
  for (const template of IDS.filter((t) => C.TEMPLATES[t].site)) for (const seed of [2, 31]) {
    const q = { x: -20, z: 15, r: 60 }; q.y = C.siteLevel(slope, q); const s = C.norm({ template, seed, site: q, water: 0.3 }), r = SC.replay(grid, src, [C.op(s, W, W, cell)]); assert.deepStrictEqual(r.results[0].errors, []); let moved = 0;
    for (let k = 0; k < n * n; k++) { const x = at(k % n), z = at((k / n) | 0), d = Math.hypot(x - q.x, z - q.z); if (d > q.r + 0.01) assert.strictEqual(r.values[k], src[k], 'outside'); else if (Math.abs(r.values[k] - src[k]) > 0.05) moved++; } assert.ok(moved > 1000);
    const sample = (x, z) => SC.sample ? SC.sample(grid, r.values, x, z) : r.values[Math.round(back(z)) * n + Math.round(back(x))], P = C.place(s, W), land = C.land(s, W, q.y, null, (x, z) => sample(x, z) - q.y), w = SL.waterGrid({ n, ground: r.values, base: null, land, xOf: at, zOf: at, iOf: back, jOf: back, groundAt: sample, cell });
    let wet = 0; for (let k = 0; k < n * n; k++) if (w.level[k] > r.values[k]) { wet++; assert.ok(Math.hypot(at(k % n) - q.x, at((k / n) | 0) - q.z) < q.r, template + ': water outside the circle'); } assert.ok(wet > 60, template + ' has water');
    const p = C.plan(s, { size: W, ground: (x, z) => sample(x, z) - q.y, place: P }); assert.ok(p.total > 200 && p.items.every((t) => Math.hypot(t.x - q.x, t.z - q.z) < q.r)); assert.strictEqual(C.measure(s, W, (x, z) => sample(x, z) - q.y, P).spill, false);
  }
  const keep = C.norm({ site: { x: 0, z: 0, r: 40, y: 50, shape: false } }), o = C.op(keep, W, W, cell); assert.deepStrictEqual(C.withOp([{ type: 'brush' }, o], o), [{ type: 'brush' }], 'kept ground is not an operation'); assert.deepStrictEqual(C.withOp([o, { type: 'brush' }], null), [{ type: 'brush' }]);
  assert.strictEqual(C.measure(keep, W, (x) => x * 0.05, C.place(keep, W)).spill, true, 'on a slope the water runs past the edge, and it says so'); assert.deepStrictEqual(C.unland({ gw: 1, ponds: [{ id: 'wet' }, { id: 'wetp3' }, { id: 'p1' }], streams: [{ id: 'wet1' }] }), { gw: 1, ponds: [{ id: 'p1' }], streams: [] });
});

test('seasons and years change how the plan is drawn, not where anything stands', () => {
  const lib = new Set(JSON.parse(read('library/index.json')).models.map((m) => 'lib_' + m.id)); for (const template of IDS) { const p = C.plan({ template, seed: 8 }, { size: SIZE, detail: 'light' });
    for (const season of C.SEASONS) for (const t of p.items) { const q = C.seasonal(t, season); if (!q) continue; assert.ok(q.x === t.x && q.z === t.z && q.scale <= t.scale); if (q.item !== t.item) assert.ok(lib.has(q.item), q.item); }
    const n = (y) => p.items.map((t) => C.grown(t, y)).filter(Boolean), size = (y) => n(y).reduce((a, t) => a + t.scale, 0); assert.strictEqual(n(0).length, p.items.length); assert.ok(size(1) < size(5) && size(5) < size(20) && size(20) <= size(0), template); }
  assert.strictEqual(C.seasonal({ item: 'lib_nuphar_variegata_a', c1: 0 }, 'winter'), null); assert.strictEqual(C.seasonLook('bspruce', 'winter'), null); assert.strictEqual(C.seasonLook('redmaple', 'winter').bare, 1); assert.strictEqual(C.seasonLook('tamarack', 'winter').bare, 1); assert.strictEqual(C.seasonLook('lib_wet_tussock', 'summer'), null);
});

test('a boardwalk: over the water and the ground, no steps, and nothing grows through it', () => {
  const s = { template: 'marsh', seed: 6, walks: [[[-60, 0], [0, 4], [20, 40]]] }, p = C.plan(s, { size: SIZE, detail: 'full' }), l = p.place.walks[0], y = C.deckLine(l, p.place.h, 0); assert.ok(Math.abs(l.length - (Math.hypot(60, 4) + Math.hypot(20, 36))) < 3);
  y.forEach((v, i) => { assert.ok(v > Math.max(0, p.place.h(l[i].x, l[i].z)) + 0.12); if (i) { assert.ok(Math.abs(v - y[i - 1]) < 0.3); assert.ok(Math.hypot(l[i].x - l[i - 1].x, l[i].z - l[i - 1].z) < 1.42); } }); assert.ok(p.items.every((t) => t.zone === 'wood' || l.every((q) => Math.hypot(q.x - t.x, q.z - t.z) > 0.7)));
  const app = read('app.js'); assert.ok(app.includes('window.wetlandDeckAt') && /\n\s+deck:\{/.test(app) && read('trees.js').includes('deck: [721, 722]') && read('figure.js').includes('wetlandDeckAt'));
});

test('the figures: areas agree with the site, the list follows the spacing, the section is the ground', () => {
  for (const template of IDS) { const s = { template, seed: 3 }, L = C.planting(s, { size: SIZE }); assert.ok(L.rows.length >= 5 && L.total > 500, template); for (const r of L.rows) assert.ok(C.NAMES[r.plant] && r.latin && r.count > 0, r.plant); const herbs = L.zones.filter((z) => z.layer === 'herbs').reduce((a, z) => a + z.areaM2, 0); assert.ok(herbs < SIZE * SIZE); for (const z of L.zones) assert.ok(Math.abs(z.plants - z.areaM2 * z.fill / (z.gap * z.gap)) <= 6, z.zone); }
  const total = (g) => C.planting({ template: 'marsh', seed: 3, gaps: { herbs: g } }, { size: SIZE }).rows.filter((r) => r.layer === 'herbs').reduce((a, r) => a + r.count, 0); assert.ok(Math.abs(total(0.5) / total(1) - 4) < 0.02);
  const s = { template: 'marsh', seed: 3, cut: [[-60, 0], [60, 0]] }, P = C.place(s, SIZE), rows = C.section(s, { size: SIZE, before: () => 1 }); assert.strictEqual(rows[rows.length - 1].d, 120); for (const r of rows) { assert.ok(Math.abs(r.ground - P.h(r.x, r.z)) < 2e-3); assert.strictEqual(r.water != null, r.ground < 0 || r.ground === 0 && r.water != null); }
  const svg = C.sectionSvg(rows, { title: 'A <b> & c', datum: 12 }); assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>') && svg.includes('A &lt;b&gt; &amp; c') && svg.includes('Ground now') && !/NaN|undefined|Infinity/.test(svg)); assert.strictEqual(C.csv([['a,b', 'c"d'], [1, null]]), '"a,b","c""d"\r\n1,\r\n');
});
