/* 4.7: the furniture redrawn and added to, and the stockpiles (cityfurnish.js): every kind at every tenth of its range, what each may
 * cost in triangles, what stands in the way, the heap as one surface for the eye and the foot, and the yards as they are placed. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const I = require('../island.js'), W = require('../cityworks.js'), F = require('../cityfurnish.js'), root = path.join(__dirname, '..'), S = W.STRIDE;
/* The most triangles one of each kind may be drawn with. */
const CAP = { heap: 520, dirtpile: 190, spoil: 190, bays: 1100, stacker: 520, loader: 450, dome: 260, cabin: 100, silo: 340, bench: 210, bin: 220, recycle: 140, planter: 280, bollards: 320, bikes: 520, news: 220, mail: 130, hydrant: 192, wheelies: 125, pipestack: 240,
  // Detailed chairs and powered yard tools, including all wheel and frame variants.
  lawn: 562, yardtools: 800, meter: 165, fountain: 225, charger: 100, clock: 315, cafe: 400, stall: 235, toilet: 95, skip: 170, cabledrum: 165, mixer: 225, bulkbag: 235, bricks: 150, scaffold: 560, hoarding: 95, clothesline: 165, shed: 75, swing: 110, trampoline: 190,
  raisedbed: 260, woodpile: 230, doghouse: 75, birdbath: 105, sandbox: 135,
  projectAuto: 660, rideOn: 570, leanShed: 640, curbSofa: 320, boxSpring: 380, skiff: 310,
  snowThrower: 560, rimStack: 690, scrapWood: 410, fallenTramp: 340, porcelain: 270,
  drumPair: 520, blueTarp: 170, bentLink: 40, lobsterGear: 640, appliance: 600, tires: 840 };
const draw = (kind, h, extra) => { const M = W.maker(); M.at(0, 0, 0, 0); W.shape(M, kind, h, extra); return M; };
const tenths = Array.from({ length: 11 }, (_, d) => Math.min(.999, d / 10 + .003));
const sound = (M, what) => { assert.equal(M.V.length % S, 0, what); assert.ok(M.V.length && M.I.length % 3 === 0, what); const n = M.V.length / S; for (const v of M.V) assert.ok(Number.isFinite(v), what + ' is finite'); for (const i of M.I) assert.ok(i >= 0 && i < n, what + ' indices');
  for (let i = 0; i < M.V.length; i += S) { const l = Math.hypot(M.V[i + 3], M.V[i + 4], M.V[i + 5]); assert.ok(l > .5 && l < 1.5, what + ' has a normal'); assert.ok(M.V[i + 1] > -1.3 && M.V[i + 1] < 12, what + ' height'); } };
const HEAPS = [undefined, { m: 'sand', H: 3 }, { m: 'gravel', H: 2.5, bite: -1.4 }, { m: 'crushed', H: 4, L: 9, bite: .3 }, { m: 'topsoil', H: 2.4 }, { m: 'salt', H: 3, tarp: 1 }, { m: 'coal', H: 3, L: 4 }, { m: 'chip', H: 2.6 }, { m: 'sawdust', H: 2 }, { m: 'compost', H: 1.5, L: 12 }, { m: 'scrap', H: 2.6, L: 5 }, { m: 'rubble', H: 1.6 }, { m: 'cobble', H: 1.4 }, { m: 'fill', H: 1.8 }];

test('every kind, at every tenth of its range, is a sound mesh within its triangles', () => {
  for (const kind of Object.keys(CAP)) { assert.ok(W.PROPS.includes(kind), kind + ' is drawn'); for (const h of tenths) { const M = draw(kind, h); sound(M, kind + ' ' + h); assert.ok(M.I.length / 3 <= CAP[kind], `${kind} at ${h}: ${M.I.length / 3} triangles`); } }
  for (const e of HEAPS) for (const h of tenths) { const M = draw('heap', h, e); sound(M, 'heap of ' + (e && e.m)); assert.ok(M.I.length / 3 <= CAP.heap, `heap of ${e && e.m}: ${M.I.length / 3}`); }
  for (const n of [1, 2, 3, 4]) sound(draw('bays', .4, { n }), 'bays ' + n); sound(draw('scaffold', .5, { w: 12, h: 10 }), 'scaffold'); assert.ok(draw('scaffold', .5, { w: 12, h: 10 }).I.length / 3 <= 900); sound(draw('stacker', .5, { H: 6 }), 'stacker');
});
test('the same thing twice is the same mesh; a different one is not', () => {
  for (const kind of ['heap', 'bench', 'cafe', 'bays', 'wheelies', 'clock']) { const a = draw(kind, .37), b = draw(kind, .37); assert.deepEqual(Array.from(a.V), Array.from(b.V), kind); }
  for (const kind of ['bench', 'bin', 'planter', 'bollards', 'cafe', 'meter', 'cabledrum']) assert.ok(new Set(tenths.map((h) => draw(kind, h).I.length)).size > 1, kind + ' has more than one form');
});
test('a heap lies at its angle of repose, and what is drawn is what is climbed', () => {
  for (const [m, lo, hi] of [['sand', 30, 37], ['gravel', 33, 41], ['crushed', 35, 43], ['coal', 33, 42], ['salt', 28, 37], ['topsoil', 34, 46]]) { const sp = F.heapSpec(.3, { m, H: 3 }); let steep = 0; for (let a = 0; a < 6.28; a += .2) for (let r = sp.reach * .25; r < sp.reach * .6; r += .2) { const h0 = F.heapH(sp, Math.cos(a) * r, Math.sin(a) * r), h1 = F.heapH(sp, Math.cos(a) * (r + .3), Math.sin(a) * (r + .3)); if (h1 > .5) steep = Math.max(steep, 0), assert.ok(Math.atan2(h0 - h1, .3) * 57.3 < hi + 14, m + ' is no cliff'); }
    const mid = []; for (let a = 0; a < 6.28; a += .1) { const r = sp.reach * .45; mid.push(Math.atan2(F.heapH(sp, Math.cos(a) * r * .8, Math.sin(a) * r * .8) - F.heapH(sp, Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2), r * .4) * 57.3); } mid.sort((a, b) => a - b); const med = mid[mid.length >> 1]; assert.ok(med > lo - 6 && med < hi + 3, `${m} lies at ${med.toFixed(1)} degrees`); }
  for (const e of HEAPS.filter((e) => !e || !e.tarp)) { const sp = F.heapSpec(.62, e), M = draw('heap', .62, e); let top = 0, worst = 0, n = 0; for (let i = 0; i < M.V.length; i += S) { const y = M.V[i + 1], h = F.heapH(sp, M.V[i], M.V[i + 2]); top = Math.max(top, y); if (M.V[i + 10] === 10 + 10 && y > .2 && e && e.m !== 'scrap' && e.m !== 'rubble' && e.m !== 'cobble') { worst = Math.max(worst, Math.abs(y - h)); n++; } }
    assert.ok(top > sp.H * .7 && top < sp.H * 1.5 + .6, 'as tall as it says: ' + top + ' for ' + sp.H); assert.ok(worst < .5, `drawn where it is climbed (${e && e.m}: ${worst})`);
    const ring = F.heapOutline(sp); assert.ok(ring.length >= 8); for (const [x, z] of ring) assert.ok(F.heapH(sp, x, z) < .12 && Math.hypot(x, z) <= sp.reach * 1.6, 'its outline is its foot'); }
});
test('what cannot be walked through says so; a heap is climbed and stops a car', () => {
  const corner = (x, z, yaw, w, d) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]); };
  for (const kind of ['loader', 'dome', 'cabin', 'silo', 'toilet', 'skip', 'shed', 'bricks', 'bulkbag', 'hoarding', 'stall', 'cabledrum', 'woodpile', 'bays', 'stacker', 'fountain', 'charger', 'clock']) { const b = F.stand({ kind, x: 10, z: -4, yaw: .7, h: .4 }, corner); assert.ok(b && b.rings[0].length >= 5 && b.height > 0, kind); assert.deepEqual(b.rings[0][0], b.rings[0][b.rings[0].length - 1], kind + ' ring closes'); assert.ok(!b.climb); }
  for (const kind of ['bench', 'scaffold', 'clothesline', 'sandbox', 'swing', 'meter']) assert.equal(F.stand({ kind, x: 0, z: 0, yaw: 0, h: .4 }, corner), null, kind);
  const q = { kind: 'heap', x: 50, z: 60, yaw: 1.1, h: .4, extra: { m: 'gravel', H: 3 } }, b = F.stand(q, corner); assert.ok(b.climb && b.off && b.rings[0].length > 8 && Math.abs(b.height - 3) < .01);
  const plan = { props: [q, { kind: 'bench', x: 0, z: 0, yaw: 0, h: .1 }] }; assert.ok(F.over(plan, 50, 60) > 2.4 && F.over(plan, 50, 60) < 3.6); assert.equal(F.over(plan, 80, 60), 0); assert.equal(F.over(plan, 0, 0), 0);
  let walked = 0; for (let t = 7; t > 0; t -= .25) { const x = 50 + t, h = F.over(plan, x, 60), next = F.over(plan, x - .25, 60); assert.ok(next - h < F.STEP, 'each step up is one a walker can take'); assert.equal(F.face(plan, x - .25, 60, h), null); walked++; } assert.ok(walked > 20);
  const bite = { kind: 'heap', x: 0, z: 0, yaw: 0, h: .5, extra: { m: 'sand', H: 3.5, bite: 0 } }, pb = { props: [bite] }; let wall = null; for (let x = 9; x > 0 && !wall; x -= .1) wall = F.face(pb, x, 0, 0) && [x, F.face(pb, x, 0, 0)]; assert.ok(wall && wall[1].nx > .5 && wall[1].depth > 0, 'the face a loader has cut turns one on foot');
  const bays = F.stand({ kind: 'bays', x: 0, z: 0, yaw: 0, h: .5, extra: { n: 3 } }, corner).rings[0], inside = (x, z) => { let c = false; for (let i = 0, j = bays.length - 1; i < bays.length; j = i++) if ((bays[i][1] > z) !== (bays[j][1] > z) && x < (bays[j][0] - bays[i][0]) * (z - bays[i][1]) / (bays[j][1] - bays[i][1]) + bays[i][0]) c = !c; return c; };
  assert.ok(!inside(-4.8, 0) && !inside(0, 0) && !inside(4.8, 0) && inside(-2.4, 0) && inside(2.4, 0) && inside(0, -3.7), 'one walks into a bay, not through its walls');
});
test('what is knocked over is as big as it is drawn', () => {
  for (const kind of Object.keys(F.BODIES)) { assert.ok(CAP[kind], kind); for (const h of tenths) { const L = F.BODIES[kind](h); if (!L) continue; const M = draw(kind, h); let top = 0; for (let i = 1; i < M.V.length; i += S) top = Math.max(top, M.V[i]); for (const b of L) { assert.ok(b.m > 0 && b.he.every((v) => v > 0 && v < 3), kind); assert.ok(b.he[1] * 2 < top + .8, kind + ' body no taller than it'); } }
    if (kind !== 'sandbox') assert.ok(F.NAMES[kind], kind + ' has a name'); }
  const lib = W.pieces({ kind: 'cafe', h: .2 }); assert.ok(lib.list.length >= 3 && lib.list.every((p) => p.indices.length), 'a table and its chairs come apart');
});

// massing 0 (4.8): the yards and their chunks below are measured on this city as it was. A yard's chunk is under 14,000 triangles here by this seed's own
// luck, not by any rule of the plan: seed 4214 has one of 17,892 with or without the shapes of 4.8 (and 13,160 with them).
const city = (c, seed = 4211) => I.generate({ seed, size: 1400, relief: 40, forest: 40, island: I.settings({ ...I.NEW, auto: true, city: { massing: 0, ...c } }) });
const g = city({ preset: 'industrial' }), P = W.plan(g);
test('yards of stockpiles in the industrial quarter and the port, off the streets and the buildings', () => {
  assert.ok(P.yards.length >= 2, 'yards: ' + P.yards.length); const types = new Set(P.yards.map((y) => y.type)); for (const t of types) assert.ok(['aggregate', 'soil', 'depot', 'scrap'].includes(t)); for (const y of P.yards) assert.ok(['industrial', 'port', 'vacant'].includes(y.zone) && y.n >= 2, y.type + ' in ' + y.zone);
  const heaps = P.props.filter((q) => q.kind === 'heap'); assert.ok(heaps.length >= 6 && new Set(heaps.map((q) => q.extra.m)).size >= 4, 'heaps of several things');
  const dist = (x, z) => { let d = Infinity; for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1))); d = Math.min(d, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t) - (r.half || 3)); } return d; };
  for (const q of P.props) if (['heap', 'bays', 'dome', 'loader', 'cabin', 'silo', 'stacker'].includes(q.kind)) { assert.ok(dist(q.x, q.z) > 0, q.kind + ' on a road'); for (const b of g.buildings) if (b.w && !b.part) assert.ok(Math.hypot(b.x - q.x, b.z - q.z) > Math.min(b.w, b.depth) / 2, q.kind + ' in a building'); }
  for (const y of P.yards) for (const o of P.yards) if (o !== y) assert.ok(Math.hypot(o.x - y.x, o.z - y.z) > 60, 'yards apart');
  for (const k of ['meter', 'charger', 'toilet', 'skip', 'cabledrum', 'clothesline', 'shed', 'raisedbed']) assert.ok(P.props.some((q) => q.kind === k), 'somewhere, a ' + k);
});
test('the heaps are in what blocks the way, as theirs to climb', () => { const B = P.blocks.filter((b) => b.works === 'heap' || b.works === 'dirtpile'); assert.ok(B.length >= 6 && B.every((b) => b.climb && b.off && !b.loose)); assert.ok(P.blocks.some((b) => b.works === 'bays') && P.blocks.some((b) => b.works === 'loader' || b.works === 'cabin')); const q = P.props.find((p) => p.kind === 'heap'); assert.ok(F.over(P, q.x, q.z) > .5); });
test('the same seed, the same yards; and the chunks they are in are sound', () => {
  const Q = W.plan(city({ preset: 'industrial' })); assert.deepEqual(Q.yards, P.yards); assert.equal(Q.props.length, P.props.length); assert.deepEqual(Q.props.filter((q) => q.kind === 'heap').map((q) => [q.x, q.z, q.h, q.extra.m]), P.props.filter((q) => q.kind === 'heap').map((q) => [q.x, q.z, q.h, q.extra.m]));
  const at = { y: () => 0, foot: () => 0, plots: true }, ids = new Set(P.yards.map((y) => Math.floor(y.x / W.CHUNK) + '/' + Math.floor(y.z / W.CHUNK))); let n = 0;
  for (const id of ids) { const m = W.chunk(g, ...id.split('/').map(Number), at); if (!m) continue; n++; assert.ok(m.verts.every(Number.isFinite)); const v = m.verts.length / S; assert.ok(m.indices.every((i) => i < v)); assert.ok(m.indices.length / 3 < 14000, 'a yard’s chunk: ' + m.indices.length / 3); } assert.ok(n > 0);
});
test('with no furniture asked for there are no yards, and the streets are the same', () => { const none = city({ preset: 'industrial', furniture: 0 }), Q = W.plan(none); assert.equal(Q.yards.length, 0); assert.equal(Q.props.filter((q) => F.HEAPS.has(q.kind) && q.extra).length, 0); assert.equal(none.roads.length, g.roads.length); assert.equal(none.buildings.length, g.buildings.length); });
test('the page loads it before the streets, and it is cached', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); assert.ok(sw.includes("'./cityfurnish.js'"));
  for (const f of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const s = fs.readFileSync(path.join(root, f), 'utf8'), a = s.indexOf('<script src="cityfurnish.js" defer>'); assert.ok(a > 0 && a < s.indexOf('<script src="cityworks.js" defer>'), f); }
});

test('Moulded panels and yard finishes keep their texture coordinates when moved', () => {
  const K = require('../buildings.js').SKIN;
  for (const [kind, skin] of [['toilet', K.moulded], ['drumPair', K.enamel], ['curbSofa', K.canvas],
    ['rimStack', K.rubber], ['tires', K.rubber], ['junkpile', K.canvas]]) {
    const collect = m => {
      const uv = [];
      for (let i = 0; i < m.V.length; i += S) {
        if (m.V[i + 9] === skin + 10) uv.push(...m.V.slice(i + 10, i + 13));
      }
      return uv;
    };
    const a = draw(kind, .77), b = W.maker().at(150, 6, -100, 1.24);
    W.shape(b, kind, .77);
    sound(a, kind);
    const local = collect(a), moved = collect(b);
    assert.ok(local.length && new Set(local).size > 4, kind);
    assert.equal(local.length, moved.length);
    assert.ok(local.every((v,i) => Math.abs(v - moved[i]) < 1e-6), kind);
  }
});
