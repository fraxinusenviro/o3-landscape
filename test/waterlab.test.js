const test = require('node:test'); const assert = require('node:assert');
const WL = require('../waterlab.js');

test('eight kinds of water, fresh and coastal, each with presets inside the fields\' ranges', () => {
  assert.deepEqual(WL.KIND_IDS, ['river', 'stream', 'lake', 'pond', 'wetland', 'beach', 'rockyshore', 'estuary']);
  assert.deepEqual(WL.KIND_IDS.filter((k) => WL.KINDS[k].family === 'coast'), ['beach', 'rockyshore', 'estuary']);
  for (const k of WL.KIND_IDS) { const K = WL.KINDS[k]; assert.ok(K.presets.length >= 2, k); assert.ok(['channel', 'shore', 'basin'].includes(K.form));
    for (const key of ['width', 'depth', 'bend', 'slope', 'water', 'bed', 'bank']) assert.ok(K.labels[key], `${k}: a label for ${key}`);
    for (const [id] of K.presets) { const P = WL.defaults(k, id); assert.deepEqual(Object.keys(P).sort(), Object.keys(WL.FIELDS).sort());
      for (const [f, F] of Object.entries(WL.FIELDS)) { if (typeof F[0] === 'string') assert.ok(F.includes(P[f]), `${k}/${id}: ${f}`); else assert.ok(P[f] >= F[0] && P[f] <= F[1], `${k}/${id}: ${f} = ${P[f]}`); }
      assert.deepEqual(WL.normalize(k, P), P, 'a preset is already whole'); } }
});

test('the river opens as the River Rock Lab prototype did, and its recipes still open', () => {
  assert.deepEqual(WL.defaults('river'), { width: 5.4, depth: 1.45, bend: 3.0, slope: 1.55, water: .48, bedSize: .39, bedSpread: .73, bedD: 7.6, bedShape: 'Rounded', bedType: 'Mixed alluvium', bedFinish: 'Water-worn',
    bankSize: 1.02, bankSpread: .66, bankD: 3.5, bankShape: 'Angular', bankType: 'Granite', bankFinish: 'Moss & lichen', seed: 137, grain: .8 });
  const old = { schema: 'ozone.river-rock-lab/v1', units: 'meters', reachLength: 48, waterVisible: false, parameters: { ...WL.defaults('river', 'slate'), seed: 4242 } }, r = WL.parse(old);
  assert.equal(r.kind, 'river'); assert.equal(r.waterVisible, false); assert.equal(r.parameters.seed, 4242); assert.equal(r.parameters.bedType, 'Slate');
  // The prototype's own ranges lie inside this lab's.
  for (const [k, lo, hi] of [['width', 2, 10], ['depth', .45, 2.8], ['bend', 0, 4.5], ['slope', .65, 3], ['water', .08, .95], ['bedSize', .12, 1.05], ['bankSize', .12, 2.2], ['bedD', 0, 18], ['bankD', 0, 9], ['grain', 0, 1.6], ['seed', 0, 999999]]) { assert.ok(WL.FIELDS[k][0] <= lo && WL.FIELDS[k][1] >= hi, k); }
});

test('a recipe goes to a file and back; what is not a recipe is refused with a reason', () => {
  for (const k of WL.KIND_IDS) { const P = { ...WL.defaults(k), seed: 99, bend: 1.3 }, back = WL.parse(JSON.parse(JSON.stringify(WL.recipe(k, P, true)))); assert.equal(back.kind, k); assert.deepEqual(back.parameters, P); assert.equal(back.waterVisible, true); }
  const good = WL.recipe('beach', WL.defaults('beach'));
  assert.throws(() => WL.parse(null), /Choose a Water Lab recipe/); assert.throws(() => WL.parse({ schema: 'something/else', parameters: {} }), /Choose a Water Lab recipe/);
  assert.throws(() => WL.parse({ ...good, kind: 'ocean' }), /Unknown kind/); assert.throws(() => WL.parse({ ...good, parameters: { ...good.parameters, bedShape: 'Cubic' } }), /Unknown option for bedShape/);
  assert.throws(() => WL.parse({ ...good, parameters: { ...good.parameters, width: 900 } }), /out of range: width/); assert.throws(() => WL.parse({ ...good, parameters: { ...good.parameters, depth: '2' } }), /out of range: depth/);
  // Settings from anywhere else are made whole, never trusted.
  const n = WL.normalize('pond', { width: 1e9, seed: 12.7, bedType: 'Cheese', nonsense: 1 }); assert.equal(n.width, 24); assert.equal(n.seed, 13); assert.equal(n.bedType, WL.defaults('pond').bedType); assert.equal(n.nonsense, undefined);
});

test('every kind builds a specimen: finite, repeatable, its rocks on its ground, its water at its level', () => {
  for (const k of WL.KIND_IDS) {
    const P = WL.defaults(k), a = WL.build(k, P), b = WL.build(k, P), S = a.shape;
    for (const key of ['terrain', 'bed', 'bank', 'water']) { const A = a.parts[key]; assert.equal(A.length % (WL.FLOATS * 3), 0, `${k}: ${key} is whole triangles`); assert.ok(A.length > 0, `${k}: ${key}`); for (let i = 0; i < A.length; i++) if (!Number.isFinite(A[i])) assert.fail(`${k}: ${key} has a number that is not one`); }
    assert.deepEqual(Array.from(a.parts.bed.subarray(0, 600)), Array.from(b.parts.bed.subarray(0, 600)), `${k}: the same from the same seed`);
    assert.notDeepEqual(Array.from(WL.build(k, { ...P, seed: P.seed + 1 }).parts.bank.subarray(0, 600)), Array.from(a.parts.bank.subarray(0, 600)), `${k}: another seed, another piece`);
    assert.ok(a.counts.bed > 0 && a.counts.bank > 0 && a.counts.bed <= 2500 && a.counts.bank <= 720, `${k}: counts ${a.counts.bed}, ${a.counts.bank}`);
    // Stones stay inside the piece, sit on its ground (set a little into it), the bed's below the bank's on the whole.
    let bedUp = 0, bankUp = 0;
    for (const z of ['bed', 'bank']) for (const st of a.stones[z]) { assert.ok(Math.abs(st.x) <= a.B && Math.abs(st.z) <= 24); const g = S.floor(st.x, st.z); assert.ok(st.y <= g && st.y > g - st.size * 0.11, `${k}: a stone on the ground`); const t = S.t(st.x, st.z); if (z === 'bed') { assert.ok(t <= 0.5, `${k}: a bed stone in the bed (${t})`); bedUp += g - S.level(st.z); } else { assert.ok(t >= -0.01 && t <= S.band + 0.01, `${k}: a bank stone on the bank (${t})`); bankUp += g - S.level(st.z); } }
    assert.ok(bedUp / a.counts.bed < 0, `${k}: the bed's stones lie under the water on the whole`); assert.ok(bankUp / a.counts.bank > bedUp / a.counts.bed, `${k}: the bank's stones lie higher than the bed's`);
    // The water: flat across, at the recipe's level, and material 7; the ground is material 6; rocks carry their finish.
    const W = a.parts.water; for (let i = 0; i < W.length; i += WL.FLOATS) { assert.equal(W[i + 9], WL.MAT_WATER); assert.ok(Math.abs(W[i + 1] - S.level(W[i + 2])) < 1e-4); assert.ok(W[i + 10] >= -1e-6 && W[i + 10] <= 1 + 1e-6); }
    assert.equal(a.parts.terrain[9], WL.MAT_GROUND); assert.equal(a.parts.bed[9], WL.FINISHES.indexOf(P.bedFinish)); assert.equal(a.parts.bank[9], WL.FINISHES.indexOf(P.bankFinish));
    // The water's edge is where the ground meets the level (within the ground's own small relief).
    if (S.form !== 'basin') { const z = 3, x = S.form === 'channel' ? S.edge.center(z) + S.edge.wid(z) + S.wet : S.edge.sx(z) - S.wet; assert.ok(Math.abs(S.floor(x, z) - S.level(z)) < 0.3, `${k}: the water's edge (${S.floor(x, z) - S.level(z)})`); }
  }
  // A river falls down its reach; still water and the tide lie level.
  const r = WL.build('river', WL.defaults('river')).shape; assert.ok(r.level(-20) > r.level(20)); const l = WL.build('lake', WL.defaults('lake')).shape; assert.equal(l.level(-20), l.level(20)); assert.equal(WL.build('estuary', WL.defaults('estuary')).shape.level(-20), WL.build('estuary', WL.defaults('estuary')).shape.level(20));
});

test('more rock asked for gives more stones, up to the cap, which is said', () => {
  const few = WL.build('lake', { ...WL.defaults('lake'), bedD: 1, bankD: 0.5 }), many = WL.build('lake', { ...WL.defaults('lake'), bedD: 4, bankD: 3 }), full = WL.build('lake', { ...WL.defaults('lake'), bedD: 18 });
  assert.ok(many.counts.bed > few.counts.bed * 3 && many.counts.bank > few.counts.bank * 3); assert.equal(few.capped, false); assert.equal(full.capped, true); assert.equal(full.counts.bed <= 2500, true); assert.ok(full.asked.bed > 2500);
  const none = WL.build('pond', { ...WL.defaults('pond'), bedD: 0, bankD: 0 }); assert.equal(none.counts.bed + none.counts.bank, 0); assert.equal(none.parts.bed.length, 0); assert.ok(WL.glb(none).length > 1000);
  // Shapes give rockgen's kinds: rounded stones are cobbles and boulders, angular ones rubble and blocks, slabs slabs and shelves.
  assert.deepEqual([WL.rockKind('Rounded', .2), WL.rockKind('Rounded', 1), WL.rockKind('Angular', .2), WL.rockKind('Angular', 1), WL.rockKind('Slab', .5), WL.rockKind('Slab', 2)], ['cobble', 'boulder', 'rubble', 'block', 'slab', 'shelf']);
  const slabs = WL.build('rockyshore', WL.defaults('rockyshore')); assert.ok(slabs.stones.bed.every((s) => s.kind === 'slab' || s.kind === 'shelf'));
  const mixed = WL.build('river', { ...WL.defaults('river'), bedShape: 'Mixed' }); assert.ok(new Set(mixed.stones.bed.map((s) => s.shape)).size === 3);
});

test('the GLB is a valid binary glTF of the ground and the two rock populations, with the recipe in it', () => {
  const b = WL.build('beach', WL.defaults('beach', 'boulder')), g = WL.glb(b), d = new DataView(g.buffer, g.byteOffset, g.byteLength);
  assert.equal(d.getUint32(0, true), 0x46546c67); assert.equal(d.getUint32(4, true), 2); assert.equal(d.getUint32(8, true), g.length);
  const jl = d.getUint32(12, true); assert.equal(d.getUint32(16, true), 0x4e4f534a); assert.equal(jl % 4, 0);
  const doc = JSON.parse(Buffer.from(g.buffer, g.byteOffset + 20, jl).toString('utf8')), bl = d.getUint32(20 + jl, true); assert.equal(d.getUint32(24 + jl, true), 0x004e4942); assert.equal(28 + jl + bl, g.length);
  assert.deepEqual(doc.nodes.map((n) => n.name), ['Terrain', 'Nearshore rocks', 'Beach and storm-ridge rocks']); assert.equal(doc.extras.kind, 'beach'); assert.equal(doc.extras.schema, WL.SCHEMA); assert.deepEqual(doc.extras.parameters, b.params);
  assert.equal(doc.buffers[0].byteLength, bl); let end = 0;
  for (const m of doc.meshes) { const A = m.primitives[0].attributes, pos = doc.accessors[A.POSITION]; assert.ok(pos.count > 0 && pos.count % 3 === 0); assert.equal(doc.accessors[A.NORMAL].count, pos.count); assert.equal(doc.accessors[A.COLOR_0].count, pos.count);
    for (let q = 0; q < 3; q++) assert.ok(pos.min[q] <= pos.max[q]); for (const a of Object.values(A)) { const v = doc.bufferViews[doc.accessors[a].bufferView]; assert.equal(v.byteOffset, end); assert.equal(v.byteLength, pos.count * 12); end += v.byteLength; } }
  assert.equal(end, bl);
  // The first position in the file is the first vertex of the ground.
  assert.ok(Math.abs(d.getFloat32(28 + jl, true) - b.parts.terrain[0]) < 1e-6);
});

test('which kind a piece of water is: the same facts give the same answer', () => {
  assert.equal(WL.classify({ water: 3, width: 2 }), 'stream'); assert.equal(WL.classify({ water: 3, width: 12 }), 'river'); assert.equal(WL.classify({ water: 3, width: 12, tidal: true }), 'estuary'); assert.equal(WL.classify({ water: 3, width: 2, tidal: true }), 'estuary');
  assert.equal(WL.classify({ water: 2, area: 3000 }), 'pond'); assert.equal(WL.classify({ water: 2, area: 80000 }), 'lake'); assert.equal(WL.classify({ water: 2 }), 'lake'); assert.equal(WL.classify({ water: 2, area: 80000, wet: 0.8, depth: 0.4 }), 'wetland'); assert.equal(WL.classify({ water: 2, area: 80000, wet: 0.8, depth: 2 }), 'lake');
  assert.equal(WL.classify({ water: 1, slope: 4 }), 'beach'); assert.equal(WL.classify({ water: 1, slope: 25 }), 'rockyshore'); assert.equal(WL.classify({ water: 1, slope: 4, rock: 0.8 }), 'rockyshore'); assert.equal(WL.classify({ water: 0 }), null); assert.equal(WL.classify(null), null);
});

test('recipes in use: none by default; a rule asks real ground for stones worth a model, by the recipe', () => {
  WL.setUsed(null); assert.equal(WL.inUse('lake'), null); assert.deepEqual(WL.used(), {});
  WL.use('lake', { ...WL.defaults('lake'), bedD: 6 }); assert.equal(WL.inUse('lake').bedD, 6); WL.use('nonsense', {}); assert.deepEqual(Object.keys(WL.used()), ['lake']); WL.use('lake', null); assert.equal(WL.inUse('lake'), null);
  WL.setUsed({ beach: WL.defaults('beach'), junk: 3, pond: { width: 99 } }); assert.deepEqual(Object.keys(WL.used()).sort(), ['beach', 'pond']); assert.equal(WL.inUse('pond').width, 24); WL.setUsed(null);
  const P = WL.defaults('river'), bed = WL.rule('river', 'bed', P), bank = WL.rule('river', 'bank', P);
  assert.ok(bed.den > 0 && bed.den <= P.bedD); assert.ok(Math.abs(bank.den * bank.band - P.bankD) < 0.2, 'the bank\'s stones a metre of bank, spread over its width');
  for (let t = 0; t <= 1; t += 0.05) { assert.ok(bed.sizeOf(t) >= WL.MIN_STONE - 1e-9); assert.ok(bed.sizeOf(t) <= P.bedSize * Math.exp(1.2 * P.bedSpread) + 1e-9); }
  // Sand-sized rock is left to the ground's own surface: nothing to lay.
  assert.equal(WL.rule('beach', 'bed', { ...WL.defaults('beach'), bedSize: 0.05, bedSpread: 0 }).den, 0);
  assert.ok(WL.rule('rockyshore', 'bank', WL.defaults('rockyshore')).tone < WL.rule('beach', 'bank', WL.defaults('beach')).tone, 'basalt is darker than beach shingle');
});

// A square with a round lake in the middle of gently rising ground.
function lakeScene(o) {
  const n = 65, width = 256, depth = 256, r0 = o.r || 60, ground = (x, z) => 10 + (Math.hypot(x, z) - r0) * (o.grade || 0.12), level = new Float32Array(n * n).fill(NaN);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * width, z = (j / (n - 1) - 0.5) * depth; if (Math.hypot(x, z) < r0 + 8) level[j * n + i] = 10; }
  return { n, width, depth, level, ground, seed: 7, cap: o.cap || 6000, salt: !!o.salt, seaLevel: 10 };
}

test('the scene: a lake\'s recipe lays stones on its bed near the shore and on its bank, and nowhere else', () => {
  WL.setUsed(null); const sc = lakeScene({}); assert.equal(WL.rasterStones(sc).stones.length, 0, 'no recipe in use, no stones');
  WL.use('lake', WL.defaults('lake')); const P = WL.inUse('lake'), r = WL.rasterStones(sc), again = WL.rasterStones(sc);
  assert.ok(r.stones.length > 200, 'stones: ' + r.stones.length); assert.deepEqual(r.stones.slice(0, 50), again.stones.slice(0, 50), 'the same each time'); assert.deepEqual(Object.keys(r.kinds), ['lake']); assert.equal(r.drawn, r.stones.length);
  let bed = 0, bank = 0; for (const s of r.stones) { const d = Math.hypot(s.x, s.z) - 60, up = sc.ground(s.x, s.z) - 10; assert.equal(s.kind, 'lake'); assert.ok(s.size >= WL.MIN_STONE - 1e-9);
    if (s.zone === 'bed') { bed++; assert.ok(d < 4.5 && d > -(P.width + 9), 'a bed stone within the shelf: ' + d); } else { bank++; assert.ok(d > -4.5 && d < P.depth * P.slope + 9, 'a bank stone on the bank: ' + d); assert.ok(up < P.depth + 1.5); } }
  assert.ok(bed > 0 && bank > 0);
  // A budget thins them evenly and says how many were asked for.
  const thin = WL.rasterStones({ ...sc, cap: 150 }); assert.ok(thin.stones.length < 220 && thin.stones.length > 90, 'thinned to ' + thin.stones.length); assert.equal(thin.asked, r.asked); assert.ok(thin.asked > thin.drawn);
  // A small water is a pond, not a lake: the lake's recipe does not reach it; the pond's does.
  const small = lakeScene({ r: 22 }); assert.equal(WL.rasterStones(small).stones.length, 0); WL.use('pond', WL.defaults('pond')); assert.deepEqual(Object.keys(WL.rasterStones(small).kinds), ['pond']);
  // The sea: a beach where the shore is gentle, a rocky shore where it is steep; and a kind given outright (a planet's) is taken.
  WL.setUsed({ beach: WL.defaults('beach'), rockyshore: WL.defaults('rockyshore') });
  assert.deepEqual(Object.keys(WL.rasterStones(lakeScene({ salt: true, grade: 0.08 })).kinds), ['beach']); assert.deepEqual(Object.keys(WL.rasterStones(lakeScene({ salt: true, grade: 0.5 })).kinds), ['rockyshore']);
  assert.deepEqual(Object.keys(WL.rasterStones({ ...lakeScene({ salt: true, grade: 0.5 }), kindAt: () => 'beach' }).kinds), ['beach']); assert.equal(WL.rasterStones(lakeScene({ grade: 0.08 })).stones.length, 0, 'fresh water is not a beach');
  WL.setUsed(null);
});

test('the scene: channels take the stream\'s or the river\'s recipe by their width, on the bed and up the banks', () => {
  // A straight channel along x: stations as channel.js makes them (bed from -tR to tL, bank tops at hwL and hwR).
  const reach = (W, seed) => ({ seed, ds: 1, st: Array.from({ length: 60 }, (_, i) => ({ s: i, x: i, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, W, D: 0.8, tL: W / 2, tR: W / 2, hwL: W / 2 + 1.6, hwR: W / 2 + 1.6, off: 0 })) });
  const profile = (q, n) => (Math.abs(n) > q.hwL ? null : Math.abs(n) <= q.tL ? 5 : 5 + (Math.abs(n) - q.tL) / 1.6 * q.D), net = { reaches: [reach(2, 11), reach(9, 12)] };
  WL.setUsed(null); assert.equal(WL.channelStones(net, profile), null, 'no recipe in use: the channels keep their own stones');
  WL.use('stream', WL.defaults('stream')); let r = WL.channelStones(net, profile); assert.deepEqual(Object.keys(r.kinds), ['stream']); assert.ok(r.rocks.length > 100);
  for (const k of r.rocks) { assert.ok(Math.abs(k.z) <= 1 + 1.6 + 1e-6, 'within the narrow channel'); assert.ok(k.x >= -0.6 && k.x <= 59.6); assert.ok(k.y < 5 + 0.8 + 1e-6 && k.y > 5 - k.scale); if (k.zone === 'bed') assert.ok(Math.abs(k.z) <= 1 + 1e-6); else assert.ok(Math.abs(k.z) >= 1 - 1e-6); }
  assert.ok(r.rocks.some((k) => k.zone === 'bed') && r.rocks.some((k) => k.zone === 'bank'));
  WL.use('river', WL.defaults('river')); r = WL.channelStones(net, profile); assert.deepEqual(Object.keys(r.kinds).sort(), ['river', 'stream']);
  assert.deepEqual(WL.channelStones(net, profile).rocks.slice(0, 40), r.rocks.slice(0, 40), 'the same each time');
  const capped = WL.channelStones(net, profile, { cap: 300 }); assert.ok(capped.rocks.length < 400 && capped.asked > 1000);
  // Told it is tidal, the wide channel is an estuary: with no estuary recipe in use it gives nothing.
  r = WL.channelStones(net, profile, { kindOf: (q) => WL.classify({ water: 3, width: q.W, tidal: q.W > 5 }) }); assert.deepEqual(Object.keys(r.kinds), ['stream']);
  WL.setUsed(null);
});

test('the globe: a place takes its water\'s recipe in rockgen\'s terms, the bed under water and the bank beside it', () => {
  WL.setUsed(null); assert.equal(WL.site({ water: 3, depth: 0.4, width: 12 }), null, 'no recipe in use: rockgen\'s own site stands');
  WL.use('river', WL.defaults('river')); WL.use('rockyshore', WL.defaults('rockyshore'));
  const bed = WL.site({ water: 3, depth: 0.4, width: 12, slope: 3 }, 0.3); assert.equal(bed.lab, 'river'); assert.equal(bed.zone, 'bed'); assert.equal(bed.wet, 1); assert.ok(bed.den > 0 && bed.den <= 0.3);
  assert.equal(WL.site({ water: 3, depth: 0.4, width: 2 }), null, 'a stream, and no stream recipe');
  const bank = WL.site({ water: 0, depth: 0, shore: 0.5, beside: 3, width: 12, slope: 20 }, 5); assert.equal(bank.lab, 'river'); assert.equal(bank.zone, 'bank'); assert.ok(bank.wet > 0 && bank.wet < 1);
  assert.equal(WL.site({ water: 0, shore: 9, beside: 3, width: 12 }), null, 'above the bank'); assert.equal(WL.site({ water: 0, shore: NaN }), null, 'no water near');
  const sea = WL.site({ water: 0, shore: 0.6, seaShore: true, slope: 24 }, 5), gentle = WL.site({ water: 0, shore: 0.6, seaShore: true, slope: 3 }, 5); assert.equal(sea.lab, 'rockyshore'); assert.equal(gentle, null, 'a beach, and no beach recipe');
  let r = 0.37; const rnd = () => (r = (r * 9301 + 0.2113) % 1); for (let i = 0; i < 200; i++) { const p = bed.pick(rnd); assert.ok(['cobble', 'boulder'].includes(p.kind)); assert.ok(p.dia >= WL.MIN_STONE - 1e-9 && p.dia <= 2); }
  for (let i = 0; i < 50; i++) assert.ok(['rubble', 'block'].includes(sea.pick(rnd).kind));
  assert.equal(WL.site({ water: 3, depth: 9, width: 12 }), null, 'too deep to see'); WL.setUsed(null);
});

test('a planet\'s rivers are laid to a recipe as the lab lays a reach: the bed\'s stones across the bed, the bank\'s at its toe', () => {
  WL.setUsed(null);
  // Every kind of running water has a recipe on a planet: the kind as the lab opens it, until one is put in use.
  for (const k of ['stream', 'river', 'estuary']) assert.deepEqual(WL.recipeFor(k), WL.normalize(k, null)); assert.equal(WL.recipeFor('canal'), null);
  WL.use('stream', { ...WL.defaults('stream', 'steppool') }); assert.equal(WL.recipeFor('stream').bedShape, 'Angular'); WL.setUsed(null); assert.equal(WL.recipeFor('stream').bedShape, 'Rounded');
  const P = WL.recipeFor('stream'), w = 2.4, len = 12, A = WL.reach('stream', P, w, len, 77), B = WL.reach('stream', P, w, len, 77), C = WL.reach('stream', P, w, len, 78);
  assert.deepEqual(A.stones, B.stones, 'the same piece, the same stones'); assert.notDeepEqual(A.stones, C.stones);
  const bed = A.stones.filter((s) => s.zone === 'bed'), bank = A.stones.filter((s) => s.zone === 'bank'); assert.ok(bed.length > 10 && bank.length > 6);
  for (const s of bed) { assert.ok(Math.abs(s.n) <= w / 2, 'a bed stone lies in the bed'); assert.ok(s.t >= 0 && s.t < 1); assert.ok(s.dia >= 0.12 && s.dia <= P.bedSize * Math.exp(1.2 * P.bedSpread) + 1e-9); }
  for (const s of bank) { const up = Math.abs(s.n) - w / 2; assert.ok(up > 0 && up <= A.band, 'a bank stone lies on the bank, within its band'); assert.ok(s.dia >= P.bankSize * Math.exp(-0.5 * 2.4 * P.bankSpread)); }
  // Gathered at the toe: more than half lie in the lower third of the band; and on both banks.
  assert.ok(bank.filter((s) => Math.abs(s.n) - w / 2 < A.band / 3).length > bank.length / 2); assert.ok(bank.some((s) => s.n < 0) && bank.some((s) => s.n > 0));
  // Held to what a planet can draw: so many a square metre of bed and a metre of bank, however many the recipe asks for; fewer a square metre in a wide river.
  assert.ok(bed.length <= 1.2 * w * len + 1); assert.ok(bank.length <= 2 * 0.8 * len + 1);
  const wide = WL.reach('river', WL.recipeFor('river'), 40, len, 5).stones.filter((s) => s.zone === 'bed'); assert.ok(wide.length <= 4.5 * len + 1);
  assert.ok(WL.reach('stream', P, w, 24, 77).stones.length > A.stones.length * 1.6, 'twice the length, about twice the stones');
  assert.equal(WL.reach('stream', { ...P, bedD: 0, bankD: 0 }, w, len, 1).stones.length, 0, 'a recipe with no stones lays none');
  for (const s of WL.reach('river', WL.normalize('river', { bedShape: 'Slab', bankShape: 'Angular' }), 8, len, 3).stones) assert.ok((s.zone === 'bed' ? ['slab', 'shelf'] : ['rubble', 'block']).includes(s.kind));
});
