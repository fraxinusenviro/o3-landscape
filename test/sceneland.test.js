// The Scene Editor's ground and water (sceneland.js), sculpt.js's relief and roughen, and a tree's own form (scenetree.js):
// the pure parts, and how they are wired into the page.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const L = require('../sceneland.js'), SC = require('../sculpt.js'), TC = require('../scenetree.js'), VT = require('../veg/trees.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the sculpting brushes: kept in range, and as earthworks’ brush settings', () => {
  assert.deepStrictEqual(L.SCULPT.map((b) => b.id), ['raise', 'lower', 'smooth', 'flatten', 'level', 'noise']);
  const s = L.normSculpt({ brush: 'nope', radius: 500, strength: -3, falloff: 140, level: 'x' });
  assert.deepStrictEqual(s, { brush: 'raise', radius: 60, strength: 1, falloff: 100, level: 20 });
  const e = L.toEarth({ brush: 'level', radius: 5, strength: 100, level: 12.5 });
  assert.strictEqual(e.mode, 'flatten'); assert.strictEqual(e.diameter, 10); assert.strictEqual(e.target, 12.5, 'Level goes to the height typed');
  assert.strictEqual(L.toEarth({ brush: 'flatten' }).target, null, 'Flatten goes to the height where the stroke starts');
  assert.strictEqual(L.toEarth({ brush: 'noise' }).mode, 'noise');
  assert.ok(L.toEarth({ strength: 100 }).depth > L.toEarth({ strength: 10 }).depth);
});

test('the relief: one operation, first, under what was sculpted; flat drops it; a shuffle is another seed', () => {
  const brush = { type: 'brush', pts: [[0, 0]], params: { radius: 4, depth: 1, mode: 'raise' }, visual: true };
  const op = L.reliefOp({ amp: 4, size: 120, seed: 9 }, 200, 200, 2);
  assert.strictEqual(op.type, 'relief'); assert.deepStrictEqual(op.pts[0], [-98, -98]); assert.ok(op.visual);
  const ops = L.withRelief([brush], op); assert.deepStrictEqual(ops.map((o) => o.type), ['relief', 'brush'], 'the relief is under the sculpting');
  assert.deepStrictEqual(L.reliefOf(ops), { amp: 4, size: 120, seed: 9 });
  const again = L.withRelief(ops, L.reliefOp({ amp: 4, size: 120, seed: 10 }, 200, 200, 2)); assert.strictEqual(again.length, 2); assert.strictEqual(again[0].params.seed, 10);
  assert.deepStrictEqual(L.withRelief(ops, L.reliefOp({ amp: 0 }, 200, 200, 2)).map((o) => o.type), ['brush'], 'flat: no relief at all');
  assert.strictEqual(L.reliefName({ amp: 1.6, size: 160 }), 'gentle'); assert.strictEqual(L.reliefName({ amp: 0 }), 'flat'); assert.strictEqual(L.reliefName({ amp: 7, size: 50 }), '');
  for (let i = 0; i < 20; i++) assert.notStrictEqual(L.reseed(5), 5);
  assert.deepStrictEqual(L.normRelief({ amp: 99, size: 1, seed: 0 }), { amp: 30, size: 20, seed: 1 });
});

test('sculpt.js: the relief and the roughen brush replay the same, and the sculpting rides on the relief', () => {
  const n = 65, G = SC.makeGrid(new Float32Array(n * n).fill(10), n, n, 128, 128), src = new Float32Array(n * n).fill(10);
  assert.strictEqual(SC.KIND.relief, 'polygon'); assert.deepStrictEqual(SC.validate(G, L.reliefOp({ amp: 3, size: 60, seed: 4 }, 128, 128, 2)), []);
  const rel = L.reliefOp({ amp: 3, size: 60, seed: 4 }, 128, 128, 2), a = SC.replay(G, src, [rel]).values, b = SC.replay(G, src, [rel]).values;
  assert.deepStrictEqual(Array.from(a), Array.from(b), 'deterministic'); let lo = Infinity, hi = -Infinity; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  assert.ok(hi - lo > 1 && hi - lo < 8, 'swells of about the amplitude: ' + (hi - lo).toFixed(2));
  const other = SC.replay(G, src, [L.reliefOp({ amp: 3, size: 60, seed: 5 }, 128, 128, 2)]).values; assert.notDeepStrictEqual(Array.from(other), Array.from(a), 'another seed, another lie of the land');
  const raise = { type: 'brush', pts: [[0, 0], [1, 0]], params: { radius: 8, depth: 1.5, strength: 0.6, mode: 'raise' }, visual: true };
  const k = 32 * n + 32, flat = SC.replay(G, src, [raise]).values[k] - 10, on = SC.replay(G, src, [rel, raise]).values[k] - a[k];
  assert.ok(flat > 0.2 && Math.abs(on - flat) < 1e-4, 'the same hill whatever the relief under it (a delta over it)');
  const rough = { type: 'brush', pts: [[0, 0], [2, 1]], params: { radius: 10, depth: 1, strength: 0.6, mode: 'noise' }, visual: true };
  const r1 = SC.replay(G, src, [rough]).values, r2 = SC.replay(G, src, [rough]).values; assert.deepStrictEqual(Array.from(r1), Array.from(r2));
  let up = 0, down = 0; for (const v of r1) { if (v > 10.001) up++; if (v < 9.999) down++; } assert.ok(up > 5 && down > 5, 'roughen makes lumps and hollows');
  assert.ok(Math.abs(SC.reliefAt(10, 20, { seed: 3, amp: 2, size: 100 })) <= 2);
});

test('the scene’s water: groundwater fills what lies below it, a pond fills to its rim, a stream along its bed', () => {
  const n = 41, xOf = (i) => i - 20, zOf = (j) => j - 20, iOf = (x) => x + 20, jOf = (z) => z + 20, base = new Float32Array(n * n).fill(5), ground = new Float32Array(n * n).fill(5);
  // a bowl 1.5 m deep near the middle, with a rim 0.4 m high round it
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.hypot(xOf(i) - 4, zOf(j)); ground[j * n + i] = 5 + (d < 4 ? -1.5 * (1 - d / 4) : d < 6 ? 0.4 : 0); }
  const at = (x, z) => ground[jOf(z) * n + iOf(x)], o = { n, ground, base, xOf, zOf, iOf, jOf, groundAt: (x, z) => at(Math.round(x), Math.round(z)), cell: 1 };
  const dry = L.waterGrid({ ...o, land: {} }); assert.ok(dry.level.every((v) => v !== v), 'no water asked for, none');
  const gw = L.waterGrid({ ...o, land: { gw: -0.5 } }), mid = 20 * n + 24; assert.ok(Math.abs(gw.level[mid] - 4.5) < 1e-5, 'groundwater stands at the baseline − 0.5 m'); assert.ok(gw.gwCells > 4);
  assert.ok(gw.level[20 * n + 0] !== gw.level[20 * n + 0], 'dry where the ground is above it');
  const low = L.waterGrid({ ...o, land: { gw: -2 } }); assert.strictEqual(low.gwCells, 0, 'lower than the hollow: dry');
  const pond = L.waterGrid({ ...o, land: { ponds: [{ id: 'p1', x: 4, z: 0 }] } }), P = pond.pond[0];
  assert.ok(Math.abs(P.auto - (5.4 - 0.08)) < 0.02, 'filled to just under its rim: ' + P.auto); assert.ok(P.cells > 10);
  const lv = L.waterGrid({ ...o, land: { ponds: [{ id: 'p1', x: 4, z: 0, level: 4 }] } }); assert.strictEqual(lv.pond[0].level, 4); assert.ok(lv.pond[0].cells < P.cells, 'its own level, lower');
  const side = L.waterGrid({ ...o, land: { ponds: [{ id: 'p1', x: 2, z: 1 }] } }).pond[0]; assert.strictEqual(side.cells, P.cells, 'marked on the side of the hollow: it still fills from the bottom');
  const flatG = new Float32Array(n * n).fill(5); for (let i = 0; i < n; i++) for (const j of [19, 20, 21]) flatG[j * n + i] = 4.4;
  const st = L.waterGrid({ ...o, ground: flatG, groundAt: () => 4.4, land: { streams: [{ id: 's1', pts: [[-15, 0], [15, 0]], width: 3, depth: 0.6 }] } });
  assert.ok(Math.abs(st.level[20 * n + 20] - (4.4 + 0.36)) < 1e-5, 'water 60 % of its depth up the bed'); assert.ok(st.level[10 * n + 20] !== st.level[10 * n + 20], 'not beside it');
  const rim = st.level[22 * n + 20]; assert.ok(Math.abs(rim - 4.76) < 1e-5 && flatG[22 * n + 20] >= rim, 'a dry margin carries the level, so the ground cuts the shore (no stair-step)');
  for (let k = 0; k < n * n; k++) if (st.level[k] === st.level[k] && flatG[k] < st.level[k]) assert.ok([19, 20, 21].includes((k / n) | 0), 'the margin makes no new water');
  const sc = L.smoothCourse([[0, 0], [10, 0], [10, 10]], 1); assert.deepStrictEqual(sc[0], [0, 0]); assert.deepStrictEqual(sc[sc.length - 1], [10, 10]); assert.ok(sc.length > 15, 'sampled along the curve');
  assert.ok(sc.some((q) => Math.abs(q[0] - 10) < 1e-6 && q[1] === 0), 'passes through every click'); assert.ok(sc.some((q) => q[0] > 10.05), 'bends round the corner rather than turning it');
  assert.deepStrictEqual(L.smoothCourse([[0, 0], [5, 5]]), [[0, 0], [5, 5]], 'two points: a straight line');
  assert.ok(L.spillLevel(ground, n, 20 * n + 24) > 4.9);
  const N = L.normLand({ gw: 9, ponds: [{ x: 1, z: 2, level: 'x' }, null], streams: [{ pts: [[0, 0]] }] }); assert.strictEqual(N.gw, 2, 'groundwater within its range'); assert.strictEqual(N.ponds.length, 1); assert.strictEqual(N.ponds[0].level, null); assert.strictEqual(N.streams.length, 0, 'a stream needs two points');
  assert.ok(L.isEmpty(L.normLand({}))); assert.strictEqual(L.newId([{ id: 'p1' }], 'p'), 'p2');
});

test('a tree’s own form: one record’s parameters, a preset in and out of the Lab', () => {
  const r = { id: 'u:1', species: 'rspruce', stage: 'mature', seed: 11, height: 18 };
  TC.setParam(r, 'crown.width', 6.5); TC.setParam(r, 'heightM', 21);
  assert.deepStrictEqual(r.params, { crown: { width: 6.5 }, heightM: 21 }); assert.strictEqual(r.height, 21, 'its height is drawn too');
  const p0 = r.params; TC.setParam(r, 'crown.width', 7); assert.notStrictEqual(r.params, p0, 'a new object each time: undo keeps the old one'); assert.strictEqual(p0.crown.width, 6.5);
  const P = VT.resolveTreeParams('rspruce', { stage: 'mature', seed: 11, params: r.params }); assert.strictEqual(P.crown.width, 7);
  const pre = TC.presetOf(r); assert.deepStrictEqual({ species: pre.species, stage: pre.stage, form: pre.form, seed: pre.seed }, { species: 'rspruce', stage: 'mature', form: 'forest', seed: 11 }); assert.strictEqual(pre.overrides.crown.width, 7);
  const back = TC.fromPreset({ ...r }, { species: 'rspruce', stage: 'juvenile', form: 'spire', seed: 3, overrides: { heightM: 9 } });
  assert.deepStrictEqual({ stage: back.stage, form: back.form, seed: back.seed, params: back.params, height: back.height }, { stage: 'juvenile', form: 'spire', seed: 3, params: { heightM: 9 }, height: 9 });
  assert.strictEqual(TC.fromPreset({ ...r }, { species: 'rspruce', overrides: {} }).params, undefined, 'no overrides: the preset’s own');
  const groups = require('../veglab.js').groupFields(VT.schemaFor('rspruce')); assert.ok(groups.length >= 4);
  assert.strictEqual(TC.changedCount(VT.schemaFor('rspruce'), r.params), 2);
  for (let i = 0; i < 10; i++) assert.notStrictEqual(TC.reseed(11), 11);
  const d = TC.delPath({ a: { b: 1 } }, 'a.b'); assert.deepStrictEqual(d, {});
});

test('wiring: the editor’s Terrain and Water tools, one Undo, the Ground menu, the tree rows, water.js and the brushes', () => {
  const se = read('sceneeditor.js'), idx = read('index.html'), sw = read('sw.js'), so = read('sceneobjects.js'), wa = read('water.js'), ew = read('earthworks.js'), sl = read('sceneland.js');
  assert.ok(/sceneeditor\.js[^]*sceneland\.js[^]*scenetree\.js/.test(idx), 'loaded after the editor'); assert.ok(sw.includes("'./sceneland.js'") && sw.includes("'./scenetree.js'"));
  assert.ok(se.includes("tb('sculpt'") && se.includes("tb('water'"), 'two tools in the bar'); assert.ok(se.includes('LAND().begin(t)') && se.includes('LAND().end()'));
  assert.ok(se.includes("noteStep('land')") && se.includes('undoAny') && se.includes('redoAny'), 'one Undo over objects and ground');
  assert.ok(se.includes('Shuffle the undulation') && se.includes('Ld.shuffle()'), 'Ground ▸ Shuffle');
  assert.ok(se.includes('OzoneSceneTree') && se.includes('id="ozseTreeP"'), 'the tree’s rows in the inspector'); assert.ok(se.includes('fromLab(li.id, pr)'), 'and back from the Lab');
  assert.ok(wa.includes('window.sceneWaterLevels'), 'water.js asks the scene for its water'); assert.ok(sl.includes('window.sceneWaterLevels = function'));
  assert.ok(/isPlant\(R\) && wet\(d\.x, d\.z\)/.test(so) && so.includes('cannot stand in water'), 'no plants in the water');
  assert.ok(ew.includes("document.body.classList.contains('oz-scene')"), 'the editor’s Undo and Esc, not earthworks’ own, while its brush is up');
  assert.ok(sl.includes("type: 'channel'") && sl.includes('E.freeSculpt(true)'), 'Studio’s earthworks do the shaping');
});

test('the landform: one operation under the relief and the sculpting, the same from the same seed, none takes it away', () => {
  assert.deepStrictEqual(Object.keys(SC.FORMS), L.FORM_KINDS, 'sceneland.js lists the forms sculpt.js makes');
  const brush = { type: 'brush', pts: [[0, 0]], params: { mode: 'raise', radius: 5, depth: 1 }, visual: true };
  const f = L.formOp({ kind: 'island', amp: 20, depth: 6, seed: 4 }, 200, 200, 2); assert.strictEqual(f.type, 'form'); assert.strictEqual(f.params.half, 100); assert.ok(f.visual);
  assert.strictEqual(L.formOp({ kind: 'nothing' }, 200, 200, 2), null);
  const rel = L.reliefOp({ amp: 2, size: 80, seed: 3 }, 200, 200, 2);
  assert.deepStrictEqual(L.withRelief(L.withForm([brush], f), rel).map((o) => o.type), ['form', 'relief', 'brush']);
  assert.deepStrictEqual(L.withForm(L.withRelief([brush], rel), f).map((o) => o.type), ['form', 'relief', 'brush']);
  assert.deepStrictEqual(L.withForm([f, rel, brush], null).map((o) => o.type), ['relief', 'brush']);
  assert.deepStrictEqual(L.formOf([f, brush]), { kind: 'island', amp: 20, depth: 6, seed: 4 }); assert.strictEqual(L.formOf([brush]), null);
  const n = 65, src = new Float32Array(n * n).fill(20), G = SC.makeGrid(Float32Array.from(src), n, n, 200, 200);
  assert.strictEqual(SC.KIND.form, 'polygon'); assert.deepStrictEqual(SC.validate(G, f), []);
  const a = SC.replay(G, src, [f]).values, b = SC.replay(G, src, [f]).values; assert.deepStrictEqual(Array.from(a), Array.from(b));
  const mid = a[((n - 1) / 2) * n + (n - 1) / 2], corner = a[0]; assert.ok(mid > 20 + 8, 'an island is high in the middle: ' + mid); assert.ok(corner < 20 - 4, 'and low at its edge: ' + corner);
  assert.notDeepStrictEqual(Array.from(SC.replay(G, src, [L.formOp({ kind: 'island', amp: 20, depth: 6, seed: 5 }, 200, 200, 2)]).values), Array.from(a), 'another seed, another island');
  for (const k of L.FORM_KINDS) for (const [x, z] of [[0, 0], [-99, 40], [63, -77]]) { const h = SC.formAt(x, z, { kind: k, amp: 20, depth: 6, seed: 9, half: 100 }); assert.ok(Number.isFinite(h) && h >= -6 - 12 && h <= 20 * 1.6, k + ' ' + h); }
  assert.strictEqual(SC.formAt(0, 0, { kind: 'nothing', amp: 20 }), 0);
});

test('the templates: each a plan for the site chosen, whose picture is its own ground', () => {
  const ids = L.TEMPLATES.map((t) => t.id); assert.strictEqual(new Set(ids).size, ids.length); assert.strictEqual(ids[0], 'blank');
  for (const t of L.TEMPLATES) { assert.ok(t.name && t.about); if (t.form) assert.ok(L.FORM_KINDS.includes(t.form.kind), t.id); assert.ok(L.SURFACE_RGB[t.ground], t.id + ' ground'); assert.ok(t.gw == null || (t.gw >= L.GW_RANGE.min && t.gw <= L.GW_RANGE.max)); }
  assert.strictEqual(L.templatePlan('nothing', 250, 1), null);
  const small = L.templatePlan('island', 100, 3), big = L.templatePlan('island', 1000, 3);
  assert.ok(Math.abs(big.form.amp / small.form.amp - 10) < 0.01, 'a landform grows with its site'); assert.strictEqual(small.form.seed, 3); assert.strictEqual(L.templatePlan('blank', 250, 1).form, null);
  const plan = L.templatePlan('cove', 250, 7), g = L.templateGrid(plan, 250, 32, SC); assert.strictEqual(g.ground.length, 32 * 32); assert.strictEqual(g.water, -1); assert.ok(g.min < g.water && g.max > 10);
  let wet = 0; for (const h of g.ground) if (h < g.water) wet++; assert.ok(wet > 32 * 32 * 0.08 && wet < 32 * 32 * 0.6, 'a cove holds a bay, not a sea: ' + wet);
  const pic = L.blockPicture(g, 320, 210, plan.ground); assert.ok(pic.polys.length > 32 * 32);
  for (const q of pic.polys) { assert.ok(q.p.length >= 6 && q.p.every(Number.isFinite)); assert.ok(q.c.every((v) => v >= 0 && v <= 255)); assert.ok(q.a > 0 && q.a <= 1); }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of pic.polys) for (let i = 0; i < q.p.length; i += 2) { x0 = Math.min(x0, q.p[i]); x1 = Math.max(x1, q.p[i]); y0 = Math.min(y0, q.p[i + 1]); y1 = Math.max(y1, q.p[i + 1]); }
  assert.ok(x0 >= 0 && x1 <= 320 && y0 >= -1 && y1 <= 211, 'the block fits its card: ' + [x0, x1, y0, y1].map(Math.round));
  for (const t of L.TEMPLATES) { const p = L.templatePlan(t.id, 250, 7), gg = L.templateGrid(p, 250, 24, SC), pc = L.blockPicture(gg, 320, 210, p.ground); let lo = Infinity, hi = -Infinity; for (const q of pc.polys) for (let i = 1; i < q.p.length; i += 2) { lo = Math.min(lo, q.p[i]); hi = Math.max(hi, q.p[i]); } assert.ok(lo >= -8 && hi <= 218, t.id + ' fits: ' + Math.round(lo) + ' ' + Math.round(hi)); }
});
