'use strict';
// The Scene Designer's pure core (sceneobjects.js): ids and saving, the one list over two stores, undo by difference,
// picking, the transforms, the scatter brush's rules, the erase brush and the hierarchy; and how it is wired in.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const C = require('../sceneobjects.js'), P = require('../procworld.js'), root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

function stores() {
  const placed = [{ id: 'a', item: 'redmaple', scale: 12, x: 0, z: 0, yaw: 0, variant: 3 }, { id: 'b', item: 'rock', scale: 0.8, x: 10, z: 0, yaw: 1 }, { id: 'gen', item: 'st:hut', scale: 1, x: 5, z: 5, yaw: 0, planet: true }];
  const veg = { added: [{ id: 'u:1', species: 'whitepine', stage: 'mature', seed: 7, x: -4, z: 2, height: 18, yaw: 0.5 }], seq: 1, overrides: {}, regions: [] };
  let n = 0; const A = C.adapter({ placed: () => placed, own: (it) => !it.planet, veg: () => veg, label: (key) => key.toUpperCase(), size: (r) => r.scale, mkId: () => 'n' + (++n) });
  return { placed, veg, A };
}

test('ids: every placed item gets one of its own, legacy items and copies included', () => {
  const list = [{ item: 'rock' }, { item: 'rock', id: 'x' }, { item: 'log', id: 'x' }, { item: 'fern', id: '' }];
  assert.strictEqual(C.ensureIds(list), 3); assert.strictEqual(new Set(list.map((i) => i.id)).size, 4); assert.strictEqual(list[1].id, 'x');
  assert.strictEqual(C.ensureIds(list), 0, 'a second pass changes nothing');
  assert.notStrictEqual(C.newId(5, 0.1), C.newId(5, 0.1)); assert.match(C.newId(), /^p[0-9a-z]+$/);
});

test('saving: ids and hidden survive; a session model is kept under its library record, or not at all', () => {
  const impOf = (g) => (g === 'glb:2' ? 'm1abc' : null), sessionOf = (r) => (r === 'm1abc' ? 'glb:7' : null);
  const a = C.saveItem({ id: 'p1', item: 'redmaple', scale: 12, x: 1, z: 2, yaw: 0.3, hidden: true, name: 'The big one' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), { id: 'p1', item: 'redmaple', scale: 12, x: 1, z: 2, yaw: 0.3, hidden: true, name: 'The big one' });
  assert.ok(!('hidden' in C.saveItem({ id: 'p2', item: 'rock', x: 0, z: 0, hidden: false })));
  const kept = C.saveItem({ id: 'p3', item: 'glb:2', scale: 1, x: 3, z: 4 }, impOf); assert.strictEqual(kept.item, 'imp:m1abc'); assert.strictEqual(kept.id, 'p3');
  assert.strictEqual(C.saveItem({ id: 'p4', item: 'glb:9', x: 0, z: 0 }, impOf), null, 'a model that is not a kept import is not saved');
  assert.strictEqual(C.saveItem({ id: 'p5', item: 'imp:zz', x: 0, z: 0 }, impOf).item, 'imp:zz', 'one still waiting for its model is kept as it is');
  // the round trip, through JSON as a project file does it
  const back = JSON.parse(JSON.stringify([a, kept])).map((it) => C.loadItem(it, sessionOf));
  assert.strictEqual(back[0].hidden, true); assert.strictEqual(back[0].id, 'p1'); assert.strictEqual(back[1].item, 'glb:7'); assert.strictEqual(back[1].id, 'p3');
  // the model not read yet: it waits, and is resolved later
  const late = [C.loadItem(kept, () => null)]; assert.strictEqual(late[0].item, 'imp:m1abc'); assert.strictEqual(C.resolve(late, sessionOf), 1); assert.strictEqual(late[0].item, 'glb:7'); assert.strictEqual(C.resolve(late, sessionOf), 0);
});

test('the adapter: one list over the placed models and the engine\'s plants, each write to its own store', () => {
  const { placed, veg, A } = stores(), list = A.list();
  assert.deepStrictEqual(list.map((i) => [i.id, i.source, i.key]), [['a', 'placed', 'redmaple'], ['b', 'placed', 'rock'], ['u:1', 'veg', 'veg:whitepine']]);
  assert.strictEqual(list[2].scale, 18, 'a plant\'s size is its height'); assert.strictEqual(list[0].label, 'REDMAPLE'); assert.strictEqual(A.get('gen'), null, 'a module\'s own items are not objects');
  assert.strictEqual(A.patch('a', { x: 3, z: -2, yaw: -Math.PI / 2, scale: 14, hidden: true, name: '  Old maple ' }), 'placed');
  assert.deepStrictEqual([placed[0].x, placed[0].z, placed[0].scale, placed[0].hidden, placed[0].name], [3, -2, 14, true, 'Old maple']); near(placed[0].yaw, Math.PI * 1.5);
  assert.strictEqual(A.patch('u:1', { scale: 22, hidden: true }), 'veg'); assert.strictEqual(veg.added[0].height, 22); assert.strictEqual(veg.added[0].hidden, true);
  A.patch('a', { hidden: false, name: '' }); assert.ok(!('hidden' in placed[0]) && !('name' in placed[0]));
  assert.strictEqual(A.patch('nope', { x: 1 }), null); assert.strictEqual(A.patch('a', { scale: -1, x: NaN }), 'placed'); assert.strictEqual(placed[0].scale, 14);
  const c1 = A.duplicate('a', 2, 0), c2 = A.duplicate('u:1', 2, 0);
  assert.strictEqual(c1, 'n1'); assert.strictEqual(placed[placed.length - 1].x, 5); assert.strictEqual(placed[placed.length - 1].variant, 3); assert.strictEqual(c2, 'u:2'); assert.strictEqual(veg.seq, 2); assert.strictEqual(veg.added[1].x, -2); assert.strictEqual(veg.added[1].seed, 7);
  assert.strictEqual(A.remove('b'), 'placed'); assert.strictEqual(A.remove('u:1'), 'veg'); assert.strictEqual(A.remove('gen'), null); assert.ok(placed.some((i) => i.id === 'gen'));
  assert.deepStrictEqual(A.list().map((i) => i.id), ['a', 'n1', 'u:2']);
  assert.strictEqual(C.vegKey({ species: 'fir', def: 'd9' }), 'veg:fir#d9');
});

test('undo by difference: pairs by id, a step a gesture, back and forward over both stores', () => {
  const { placed, veg, A } = stores(), H = C.history(60), state = () => JSON.stringify([placed, veg.added]);
  const step = (label, fn) => { const b = A.snapshot(); fn(); return H.push(label, C.diff(b, A.snapshot())); };
  const s0 = state();
  assert.strictEqual(step('Nothing', () => {}), false, 'no change is no step'); assert.ok(!H.canUndo);
  step('Move', () => { A.patch('a', { x: 9 }); A.patch('u:1', { x: 9 }); }); const s1 = state();
  step('Delete', () => { A.remove('b'); }); const s2 = state();
  step('Place', () => { placed.push({ id: 'c', item: 'log', scale: 4, x: 1, z: 1, yaw: 0 }); veg.added.push({ id: 'u:2', species: 'fir', x: 0, z: 0, height: 9, yaw: 0 }); }); const s3 = state();
  assert.strictEqual(H.size, 3); assert.strictEqual(H.peek(), 'Place');
  const d = C.diff(new Map([['x', '{"s":"placed","r":{"id":"x","v":1}}']]), new Map([['x', '{"s":"placed","r":{"id":"x","v":2}}'], ['y', '{"s":"veg","r":{"id":"y"}}']]));
  assert.deepStrictEqual(d.map(([b, a]) => [b && b.r.id, a && a.r.id]), [['x', 'x'], [null, 'y']]);
  const back = () => { const c = H.undo(); return A.apply(c.pairs.slice().reverse(), false); }, fwd = () => { const c = H.redo(); return A.apply(c.pairs, true); };
  assert.deepStrictEqual(back(), { placed: true, veg: true }); assert.strictEqual(state(), s2);
  assert.deepStrictEqual(back(), { placed: true, veg: false }); assert.deepStrictEqual(JSON.parse(state())[0].map((i) => i.id).sort(), ['a', 'b', 'gen']); // the deleted one is back (at the end)
  back(); assert.deepStrictEqual(JSON.parse(state())[0].find((i) => i.id === 'a'), JSON.parse(s0)[0].find((i) => i.id === 'a')); assert.strictEqual(veg.added[0].x, -4);
  assert.strictEqual(H.undo(), null); assert.ok(H.canRedo);
  fwd(); assert.strictEqual(placed.find((i) => i.id === 'a').x, 9); fwd(); assert.ok(!placed.some((i) => i.id === 'b')); fwd(); assert.ok(placed.some((i) => i.id === 'c') && veg.added.some((i) => i.id === 'u:2'));
  assert.strictEqual(JSON.parse(state())[0].length, JSON.parse(s3)[0].length); void s1;
  // a new step forgets what was undone; the history holds sixty
  H.undo(); step('Other', () => A.patch('a', { x: 0 })); assert.ok(!H.canRedo);
  const H2 = C.history(60); for (let k = 0; k < 75; k++) H2.push('s' + k, [[null, { s: 'placed', r: { id: 'k' + k } }]]); assert.strictEqual(H2.size, 60); assert.strictEqual(H2.peek(), 's74');
  const H3 = C.history(); for (let k = 0; k < 70; k++) H3.push('s', [[null, null]]); assert.strictEqual(H3.size, 60, 'sixty by default');
});

test('picking: the object nearest the ray wins; the ground point takes one by its foot; a miss is null', () => {
  const items = [{ id: 'tree', x: 0, y: 0, z: 0, size: 12 }, { id: 'fern', x: 2.2, y: 0, z: 0, size: 0.6 }, { id: 'far', x: 60, y: 0, z: 0, size: 10 }];
  near(C.raySegment([0, 5, -10], [0, 0, 1], [0, 0, 0], [0, 10, 0]).dist, 0); near(C.raySegment([3, 5, -10], [0, 0, 1], [0, 0, 0], [0, 10, 0]).dist, 3); near(C.raySegment([3, 5, -10], [0, 0, 1], [0, 0, 0], [0, 10, 0]).t, 10);
  near(C.raySegment([0, 20, 5], [0, 0, 1], [0, 0, 0], [0, 10, 0]).dist, Math.hypot(10, 5), 1e-9); // behind the ray: measured from its origin
  assert.strictEqual(C.pickRadius(12), 3); assert.strictEqual(C.pickRadius(0.4), 0.5); assert.strictEqual(C.pickRadius(100), 5);
  const down = (x, z) => ({ o: [x, 40, z], d: [0, -1, 0] });
  assert.strictEqual(C.pick(items, down(0.5, 0.5), [0.5, 0, 0.5]), 'tree');
  assert.strictEqual(C.pick(items, down(2.3, 0), [2.3, 0, 0]), 'fern', 'the small one beside the tree, when the click is nearer to it (as a share of its radius)');
  assert.strictEqual(C.pick(items, down(20, 20), [20, 0, 20]), null);
  // a level ray through the crown, the ground struck far behind: the crown is picked though the ground point is nowhere near
  const ray = { o: [0, 8, -30], d: [0, 0, 1] }; assert.strictEqual(C.pick(items, ray, [0, 0, 400]), 'tree'); assert.strictEqual(C.pick(items, ray, null), 'tree');
  // an object beyond the ground that was struck (over a ridge) is not picked through it
  assert.strictEqual(C.pick([{ id: 'hid', x: 0, y: 0, z: 50, size: 12 }], { o: [0, 8, -30], d: [0, 0, 1] }, [0, 8, 0]), null);
  assert.strictEqual(C.pick(items, null, [60.5, 0]), 'far', 'with no ray, by the ground point alone');
  assert.deepStrictEqual(C.inRect([{ id: 'a', sx: 10, sy: 10 }, null, { id: 'b', sx: 50, sy: 50 }, { id: 'c', sx: 30, sy: 90 }], 60, 60, 5, 5), ['a', 'b']);
});

test('transforms: move with a grid, turn about the middle, resize where it stands, frame them all', () => {
  const st = [{ id: 'a', x: 1.2, z: 0.4, yaw: 0, scale: 2 }, { id: 'b', x: 5.2, z: 0.4, yaw: 1, scale: 4 }];
  assert.deepStrictEqual(C.moved(st, 2, -1, 0), [{ id: 'a', x: 3.2, z: -0.6 }, { id: 'b', x: 7.2, z: -0.6 }]);
  const g = C.moved(st, 2.1, -1, 1); near(g[0].x, 3, 1e-9); near(g[0].z, -1, 1e-9); // the first lands on the grid near(g[1].x - g[0].x, 4); near(g[1].z - g[0].z, 0);
  assert.strictEqual(C.snapTo(7.4, 0.5), 7.5); assert.strictEqual(C.snapTo(7.4, 0), 7.4);
  const t = C.turned(st, Math.PI / 2, 0); near(t[0].x, 3.2, 1e-9); near(t[0].z, 2.4, 1e-9); near(t[1].x, 3.2, 1e-9); near(t[1].z, -1.6, 1e-9); near(t[0].yaw, Math.PI / 2); near(t[1].yaw, 1 + Math.PI / 2);
  for (const k of [0, 1]) near(Math.hypot(t[k].x - 3.2, t[k].z - 0.4), 2, 1e-9); // the distance from the middle is kept
  const one = C.turned([st[0]], 1, 0)[0]; near(one.x, 1.2); near(one.z, 0.4); near(one.yaw, 1); near(C.turned([st[0]], 0.3, Math.PI / 12)[0].yaw, Math.PI / 12);
  near(C.turned([{ id: 'q', x: 0, z: 0, yaw: 6 }], 1, 0)[0].yaw, 7 - C.TAU);
  assert.deepStrictEqual(C.resized(st, 1.5), [{ id: 'a', scale: 3 }, { id: 'b', scale: 6 }]); assert.strictEqual(C.resized(st, 0)[0].scale, 0.02); assert.strictEqual(C.resized(st, 1e9)[0].scale, 200);
  const f = C.frameOf([{ x: 0, z: 0, size: 10 }, { x: 20, z: 0, size: 10 }]); assert.deepStrictEqual([f.x, f.z, f.radius], [10, 0, 16]); assert.strictEqual(C.frameOf([]), null); assert.strictEqual(C.frameOf([{ x: 3, z: 3, size: 0.2 }]).radius, 2);
});

test('scatter rules: made whole; spacing counts what already stands; slope, elevation, size, turn and the palette', () => {
  const R = C.normRules({ spacing: '3', slopeMin: 40, slopeMax: 10, elevMin: '', elevMax: '50', scaleMin: 2, scaleMax: 0.5, yawMin: 0, yawMax: 999, palette: [{ key: 'a', weight: 3 }, { key: '', weight: 1 }, { key: 'b', weight: 0 }, { key: 'c' }] });
  assert.deepStrictEqual([R.spacing, R.slopeMin, R.slopeMax, R.elevMin, R.elevMax, R.scaleMin, R.scaleMax, R.yawMax], [3, 10, 40, null, 50, 0.5, 2, 360]); assert.deepStrictEqual(R.palette.map((p) => [p.key, p.weight]), [['a', 3], ['c', 1]]);
  const D = C.normRules(null); assert.deepStrictEqual([D.spacing, D.slopeMin, D.slopeMax, D.elevMin, D.elevMax, D.scaleMin, D.scaleMax, D.yawMin, D.yawMax, D.palette.length], [0, 0, 90, null, null, 0.85, 1.15, 0, 360, 0]);
  const G = C.hashGrid(2); G.add(0, 0); G.add(-7.5, 3); assert.ok(G.near(1.9, 0, 2) && !G.near(2.1, 0, 2) && G.near(-7, 3.2, 2) && G.near(4, 0, 4.5) && !G.near(30, 30, 2));
  // a whole stroke: nothing nearer than the spacing to another or to what stood before
  const existing = [{ x: 0, z: 0 }, { x: 4, z: 4 }], drops = C.scatterStroke([{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 12, z: 0 }], { radius: 10, density: 200 }, existing, { spacing: 3 }, () => ({ height: 20, slope: 0 }), rng(11));
  assert.ok(drops.length > 15, 'the brush fills what it can: ' + drops.length); const all = existing.concat(drops); let min = Infinity;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) min = Math.min(min, Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z));
  assert.ok(min >= 3, 'the closest pair is ' + min.toFixed(2) + ' m apart');
  assert.ok(C.scatterStroke([{ x: 0, z: 0 }], { radius: 10, density: 200 }, [], { spacing: 0 }, null, rng(2)).length === 200, 'no spacing, no refusals');
  assert.strictEqual(C.scatterStroke([{ x: 0, z: 0 }], { radius: 10, density: 200 }, [], {}, null, rng(2), 50).length, 50, 'the cap');
  // slope and elevation
  const S = C.scatterer({ slopeMax: 15, elevMin: 10, elevMax: 30 }, []);
  assert.ok(S.drop(0, 0, { height: 20, slope: 5 })); assert.strictEqual(S.drop(1, 0, { height: 20, slope: 16 }), null); assert.strictEqual(S.drop(2, 0, { height: 9, slope: 0 }), null); assert.strictEqual(S.drop(3, 0, { height: 31, slope: 0 }), null);
  assert.strictEqual(C.scatterer({ slopeMin: 20 }, []).drop(0, 0, { height: 0, slope: 5 }), null);
  near(C.slopeDeg((x) => x, 0, 0, 1), 45, 1e-9); near(C.slopeDeg(() => 7, 3, 3), 0); near(C.slopeDeg((x, z) => 0.1 * z, 5, 5, 2), Math.atan(0.1) * 180 / Math.PI, 1e-9);
  // size, turn and a weighted palette
  const r = rng(5), T = C.scatterer({ scaleMin: 0.5, scaleMax: 2, yawMin: 90, yawMax: 180, palette: [{ key: 'pine', weight: 3 }, { key: 'rock', weight: 1 }] }, []), n = { pine: 0, rock: 0 };
  for (let k = 0; k < 4000; k++) { const d = T.drop(k, 0, { height: 0, slope: 0 }, r); assert.ok(d.scale >= 0.5 && d.scale <= 2 && d.yaw >= Math.PI / 2 - 1e-9 && d.yaw <= Math.PI + 1e-9); n[d.key]++; }
  assert.ok(Math.abs(n.pine / 4000 - 0.75) < 0.03, 'three in four are pines: ' + n.pine);
  assert.strictEqual(C.scatterer({}, []).drop(0, 0, {}, rng(1)).key, null, 'an empty palette leaves the choice to the brush');
  assert.strictEqual(C.pickWeighted([{ weight: 1, k: 'a' }, { weight: 3, k: 'b' }], 0.2).k, 'a'); assert.strictEqual(C.pickWeighted([{ weight: 1, k: 'a' }, { weight: 3, k: 'b' }], 0.26).k, 'b'); assert.strictEqual(C.pickWeighted([], 0.5), null);
});

test('the erase brush takes what lies under it, along the whole stroke', () => {
  const items = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 5, z: 1.5 }, { id: 'c', x: 10, z: 0 }, { id: 'd', x: 5, z: 3 }, { id: 'e', x: 13, z: 0 }];
  assert.deepStrictEqual(C.eraseHits(items, 0, 0, 2, null), ['a']); assert.deepStrictEqual(C.eraseHits(items, 10, 0, 2, [0, 0]), ['a', 'b', 'c']); assert.deepStrictEqual(C.eraseHits(items, 10, 0, 3, [0, 0]), ['a', 'b', 'c', 'd', 'e']); assert.deepStrictEqual(C.eraseHits(items, 50, 50, 2, null), []);
});

test('the hierarchy: groups by asset with counts and eyes, a search, pages of 150', () => {
  const list = [{ id: '1', key: 'redmaple', label: 'Red Maple', hidden: false, name: '' }, { id: '2', key: 'redmaple', label: 'Red Maple', hidden: true, name: 'Gate tree' }, { id: '3', key: 'rock', label: 'Boulders', hidden: true, name: '' }, { id: '4', key: 'veg:fir', label: 'Balsam Fir', hidden: false, name: '' }];
  const G = C.groupsOf(list); assert.deepStrictEqual(G.map((g) => [g.label, g.items.length, g.hidden]), [['Balsam Fir', 1, 'none'], ['Boulders', 1, 'all'], ['Red Maple', 2, 'some']]);
  assert.deepStrictEqual(C.groupsOf(list, 'gate').map((g) => [g.key, g.items.map((i) => i.id), g.total]), [['redmaple', ['2'], 2]]); assert.strictEqual(C.groupsOf(list, 'MAPLE')[0].items.length, 2); assert.strictEqual(C.groupsOf(list, 'zzz').length, 0);
  const many = Array.from({ length: 400 }, (_, i) => i); assert.strictEqual(C.PER_PAGE, 150);
  const p0 = C.pageOf(many, 0), p2 = C.pageOf(many, 2), p9 = C.pageOf(many, 9); assert.deepStrictEqual([p0.rows.length, p0.pages, p0.from], [150, 3, 0]); assert.deepStrictEqual([p2.rows.length, p2.rows[0], p2.from], [100, 300, 300]); assert.strictEqual(p9.page, 2); assert.strictEqual(C.pageOf([], 0).pages, 1);
});

test('the empty flat site: a source id of its own that parses back, level ground, no water', () => {
  assert.ok(P.SITES.flat && !P.LANDFORMS.flat, 'a site, not one of the landforms a world is made from');
  const p = P.normalize({ landform: 'flat', seed: 9, size: 500, relief: 1.7, water: 0.4, forest: 'conifer' }), id = P.sourceId(p);
  assert.match(id, /^proc:flat:9:/); assert.ok(P.isProc(id)); assert.ok(P.isFlat(p)); assert.ok(!P.isFlat(P.normalize({ landform: 'hills' })));
  assert.deepStrictEqual(P.parseSource(id, 500), p); assert.strictEqual(P.parseSource('proc:flat:3:1:0:mixed', 250).landform, 'flat'); assert.strictEqual(P.nameFor(p), 'Empty scene');
  const w = P.make(p), h0 = w.height(0, 0); for (const [x, z] of [[-240, 100], [33, -180], [249, 249]]) assert.strictEqual(w.height(x, z), h0); assert.strictEqual(w.stream(10, 10), null);
});

test('wiring: loaded after the asset library, cached, off in a game page; the stores honour hidden; projects keep it', () => {
  const html = read('index.html'), sw = read('sw.js'), src = read('sceneobjects.js'), at = (f) => html.indexOf('src="' + f + '"');
  assert.ok(at('sceneobjects.js') > at('assetlib.js') && at('assetlib.js') > at('app.js') && at('app.js') > 0); assert.ok(sw.includes("'./sceneobjects.js'"));
  assert.ok(src.includes("document.getElementById('world')") && /<canvas id="world"/.test(html), 'Studio\'s part starts on the page that has the view');
  assert.ok(/if \(KIOSK\) return;/.test(src) && src.indexOf('if (KIOSK) return;') < src.indexOf("window.addEventListener('keydown'"), 'a game page gets no tool and no keys');
  assert.ok(src.includes('after TreeGen Studio (MIT, © 2026 SamG-Coder and contributors)') && read('credits.js').includes('SamG-Coder'));
  for (const [f, s] of [['app.js', 'it.hidden'], ['structures.js', 'it.hidden'], ['drive.js', 'it.hidden'], ['veg/engine.js', 'a.hidden']]) assert.ok(read(f).includes(s), f + ' honours hidden');
  const ps = read('projectsave.js'); assert.ok(ps.includes('so.saveItem(it, so.impOf)') && ps.includes('so.loadItem(it, so.sessionOf)') && ps.includes('so.ensureIds(S.placed)'));
  const pj = require('../project.js'); assert.strictEqual(pj.VERSION, 1); assert.strictEqual(pj.legacyKeys('t').plants, 'veg.edits.t');
  const lk = read('games/levelkit.js'); assert.ok(lk.includes('(glb|imp):'), 'games leave a session\'s models out');
  assert.ok(read('toolbar.js').includes("OzoneScene.toolSet(next === 'select'") && read('studio.js').includes('OzoneScene.treeEl(') && read('assetlib.js').includes('OzoneScene.placeFromLibrary(e.id)'));
});
