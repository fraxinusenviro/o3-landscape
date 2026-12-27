const { test } = require('node:test'), assert = require('node:assert/strict');
const I = require('../island'), C = require('../city'), RN = require('../roadnet'), RW = require('../roadworks'), TW = require('../islandtravel'), WK = require('../cityworks'), W = require('../games/pigeoncity/world'), Play = require('../games/pigeoncity/play');

const make = () => { const g = I.generate(W.params(I, C)), place = Play.ready({ g, mode: 'story', seed: 1, I }); return { g, place }; };
const A = make(), g = A.g, V = A.place.V, w = RW.open(g, { seed: 1 }), first = w.hashes(), J = (v) => JSON.stringify(v), all = () => [g.roads.map((r) => r.line), [...g.city.activity.lamps], [...g.city.activity.parked], g.city.activity.routes.map((r) => [r.line, r.stops, r.half]), g.city.works.props.map((q) => [q.x, q.z, q.yaw]), g.city.works.blocks.map((b) => b.rings)];
const start = J(all()), can = w.ids.filter((id, i) => { const r = g.roads[i]; return r.city && !r.bridge && w.stage({ roads: [id], seed: 1 }).ok; });
const lay = (id, seed = 1) => w.apply(w.stage({ roads: [id], seed })), back = () => { while (w.undo().ok); assert.equal(J(all()), start); };

test('numbers of a road are its own: by seed, id, feature, side and place, and no other road has a say in them', () => {
  assert.equal(RW.draw(1, 's:1,2>3,4', 'sign', 1, 4), RW.draw(1, 's:1,2>3,4', 'sign', 1, 4)); const seen = new Set(); for (const s of [1, 2]) for (const t of ['sign', 'patch']) for (const side of [-1, 1]) for (let k = 0; k < 50; k++) seen.add(RW.draw(s, 'a', t, side, k)); assert.equal(seen.size, 400);
  let m = 0; for (let k = 0; k < 4000; k++) m += RW.draw(7, 'r' + k, 'x'); assert.ok(Math.abs(m / 4000 - .5) < .02); const a = RW.stream(1, 'q'), b = RW.stream(1, 'q'); for (let i = 0; i < 9; i++) assert.equal(a(), b());
});
test('the same world twice has the same hashes, and replaying one from the start changes none', () => {
  const B = make(), v = RW.open(B.g, { seed: 1 }); assert.deepEqual(v.hashes(), first); const r = w.full(); assert.ok(r.ok, r.why); assert.deepEqual(w.hashes(), first); assert.equal(J(all()), start);
});
test('many streets have room to be laid again; one that has not says why', () => {
  assert.ok(can.length > 150, String(can.length)); const no = w.ids.find((id, i) => g.roads[i].bridge), s = w.stage({ roads: [no] }); assert.equal(s.ok, false); assert.match(s.why[no], /bridge/); assert.equal(w.apply(s).ok, false); assert.deepEqual(w.hashes(), first);
});
test('one street laid again: the ways and the ground stay, everything of other streets stays, nothing is put twice', () => {
  const id = can[3], was = new Map(RN.of(g).links.map((l) => [l.id, J(l.line)])), lamps = [...g.city.activity.lamps], props = g.city.works.props.map((q) => [q.x, q.z]), r = lay(id); assert.ok(r.ok, r.why); const h = w.hashes(); assert.equal(h.topology, first.topology); assert.equal(h.ground, first.ground); assert.notEqual(h.section, first.section);
  for (const l of RN.of(g).links) if (l.roadId !== id) assert.equal(J(l.line), was.get(l.id)); else assert.equal(l.line[0].join(), JSON.parse(was.get(l.id))[0].join());
  assert.equal(new Set(RN.of(g).links.map((l) => l.id)).size, was.size); const now = g.city.activity.lamps, [x0, z0, x1, z1] = r.change.bounds; assert.equal(now.length, lamps.length); let moved = 0; for (let i = 0; i < now.length; i += 3) if (now[i] !== lamps[i] || now[i + 1] !== lamps[i + 1]) { moved++; assert.ok(now[i] > x0 && now[i] < x1 && now[i + 1] > z0 && now[i + 1] < z1); } assert.ok(moved > 0, 'its lamps go with it');
  const at = new Set(); for (let i = 0; i < now.length; i += 3) at.add(now[i] + ',' + now[i + 1]); assert.equal(at.size, now.length / 3); assert.ok(g.city.works.props.filter((q, i) => q.x !== props[i][0]).every((q) => q.x > x0 - 9 && q.x < x1 + 9)); back();
});
test('laid again over and over is laid again once: no drift; and put back it is as it was', () => {
  const id = can[5]; lay(id, 1); const once = w.hashes(), H = g.H.slice(); for (let k = 2; k < 12; k++) lay(id, k); lay(id, 1); assert.deepEqual(w.hashes(), once); assert.deepEqual(g.H, H); const b = w.apply(w.stage({ roads: [id], back: true })); assert.ok(b.ok); assert.deepEqual(w.hashes(), first); back();
});
test('bit by bit, in whatever order, or all at once: the same', () => {
  const some = can.slice(10, 40); for (const id of some) lay(id); const h = w.hashes(), a = J(all()); assert.ok(w.full().ok); assert.deepEqual(w.hashes(), h); assert.equal(J(all()), a); back(); for (const id of some.slice().reverse()) lay(id); assert.deepEqual(w.hashes(), h); back();
  const r = w.apply(w.stage({ roads: some, seed: 1 })); assert.ok(r.ok, r.why); assert.deepEqual(w.hashes(), h); back();
});
test('laid again, all of them keep clear of the walls, and of one another', () => {
  const r = w.apply(w.stage({ roads: can, seed: 1 })); assert.ok(r.ok, r.why); const walls = g.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w || 12, d: b.depth || 12, a: b.angle || 0 })), src = new Map(w.source.map((q, i) => [w.ids[i], q]));
  for (const id of w.edits.keys()) { const L = w.road(id).line, half = w.road(id).half, O = src.get(id).line; for (const p of L) for (const b of walls) if (Math.abs(b.x - p[0]) < 40 && Math.abs(b.z - p[1]) < 40) { const d = RW.toWall(...p, b); if (d < half + 1) { const o = Math.min(...O.slice(1).map((q, i) => { const a = O[i]; let m = 9e9; for (let t = 0; t <= 1; t += .1) m = Math.min(m, RW.toWall(a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, b)); return m; })); assert.ok(d > o - .8, id + ' ' + d + ' ' + o); } } }
  const now = new Set(RN.crossings(RN.of(g)).map(String)); assert.ok(now.size <= RN.crossings(RN.build({ roads: w.source, bans: g.bans })).length); back();
});
test('a worker that fails, one that is late, and one called off change nothing', async () => {
  const id = can[7]; let s = w.stage({ roads: [id] }, () => Promise.reject(Error('gone'))); await s.done; let r = w.apply(s); assert.equal(r.ok, false); assert.match(r.why, /gone/); s = w.stage({ roads: [id] }, async () => ({ lines: {} })); await s.done; assert.equal(w.apply(s).ok, false);
  const slow = w.stage({ roads: [id] }, async (q) => RW.compute(q)); lay(can[8]); await slow.done; r = w.apply(slow); assert.equal(r.ok, false); assert.match(r.why, /since/); s = w.stage({ roads: [id] }, async (q) => RW.compute(structuredClone(q))); s.cancel(); await s.done; assert.equal(w.apply(s).ok, false); back(); assert.deepEqual(w.hashes(), first);
  s = w.stage({ roads: [id] }, async (q) => RW.compute(structuredClone(q))); await s.done; assert.ok(w.apply(s).ok); const h = w.hashes(); back(); lay(id); assert.deepEqual(w.hashes(), h, 'in the worker as on the page'); back();
  let posted = null; const run = RW.worker(() => (posted = { postMessage() {}, terminate() { this.dead = true; } }), 20); await assert.rejects(run({}), /no answer/); assert.ok(posted.dead); const again = run({}); posted.onerror({ message: 'crash' }); await assert.rejects(again, /crash/); const q = { seed: 1, variant: {}, roads: [], others: [], walls: [], keep: [], ground: {} }, here = RW.worker(() => { throw Error('no workers'); }, 20, true); assert.deepEqual(await here(q), RW.compute(q)); await assert.rejects(here({ ...q, fail: true }));
});
test('if one who keeps the roads cannot take the new ones, all are given the old ones back', () => {
  const got = [], offA = w.on({ name: 'a', swap: (e) => got.push(['a', !!e.undone, e.now.hash()]) }), offB = w.on({ name: 'b', swap: (e) => { if (!e.undone) throw Error('no room on the card'); got.push(['b', true, e.now.hash()]); } }), h = RN.of(g).hash(), rev = w.rev, r = lay(can[4]); assert.equal(r.ok, false); assert.match(r.why, /no room on the card/); assert.deepEqual(got.map((q) => q.slice(0, 2)), [['a', false], ['b', true], ['a', true]]); assert.equal(got[2][2], h); assert.equal(w.rev, rev); assert.deepEqual(w.hashes(), first); assert.equal(J(all()), start); offA(); offB(); assert.ok(lay(can[4]).ok); back();
});
test('signs and paint again: no road, no way, no ground, no wall is touched', () => {
  const N = RN.of(g), roads = g.roads, a = J(all()); let e = null; const off = w.on({ swap: (q) => { e = q; } }); assert.ok(w.refresh().ok); off(); assert.equal(e.kind, 'detail'); assert.equal(RN.of(g), N); assert.equal(g.roads, roads); assert.equal(J(all()), a); assert.deepEqual(w.hashes(), first);
});
test('the ground, the walls and the paint follow, and only near it', () => {
  const S = TW.surface(g, { seed: 1 }), off = w.on({ swap: (e) => e.kind === 'roads' && S.relay() }), id = can.find((i) => RW.cumOf(w.road(i).line).pop() > 120 && w.stage({ roads: [i], seed: 1 }).most[i] > 3) || can[0], far = [], O = w.road(id).line, road = (x, z) => S.sample(x, z).road ?? S.edge?.(x, z); for (let i = 0; i < 400; i++) { const x = (RW.draw(1, 'x', i) - .5) * 1600, z = (RW.draw(1, 'z', i) - .5) * 1600; if (O.every((p) => Math.hypot(p[0] - x, p[1] - z) > 90)) far.push([x, z, S.sample(x, z).y, S.blocked(x, z, 1)]); }
  const r = lay(id); assert.ok(r.ok, r.why); for (const [x, z, y, b] of far) { assert.equal(S.sample(x, z).y, y); assert.equal(S.blocked(x, z, 1), b); }
  const fresh = TW.surface(g, { seed: 1 }); for (const p of w.road(id).line) for (const o of [0, 3, 6, 9]) { assert.equal(S.sample(p[0] + o, p[1]).y, fresh.sample(p[0] + o, p[1]).y); assert.equal(S.blocked(p[0] + o, p[1], .5), fresh.blocked(p[0] + o, p[1], .5)); } const [x, z] = O[O.length >> 1], c = [Math.floor(x / 64), Math.floor(z / 64)]; assert.deepEqual(S.streetChunk(...c, 64), fresh.streetChunk(...c, 64)); off(); back();
});
test('who is on the street goes with it: as far along, as far to the side, on the ground and in no wall', () => {
  const id = can[6], N = RN.of(g), l = N.links.find((q) => q.roadId === id), p = N.at(l, l.len * .5), q = [p.p[0] - p.t[1] * 2, p.p[1] + p.t[0] * 2], r = lay(id), t = r.change.carry(q), n = RN.of(g).project([t.x, t.z]); assert.equal(n.link.id, l.id); assert.ok(Math.abs(n.d - 2) < .25, String(n.d)); assert.ok(Math.abs(n.s / n.link.len - .5) < .02); assert.equal(r.change.carry([q[0] + 900, q[1]])?.link === l.id, false); back();
});
test('what has been walked stays walked: of the street itself, of all others, and in the saved game', () => {
  V.unpack(''); for (const p of V.pieces) if (p.id % 3) V.seen[p.id] = 1; const s = V.pack(), off = w.on({ swap: (e) => e.kind === 'roads' && V.relay() }), n = V.pieces.length; for (const id of can.slice(0, 20)) lay(id); assert.equal(V.pieces.length, n); assert.equal(V.pack(), s, 'the same letters mean the same streets'); const save = w.save(); back(); assert.equal(V.pack(), s);
  const left = w.restore(JSON.parse(J(save))); assert.deepEqual(left, []); assert.equal(w.edits.size, 20); assert.equal(V.pack(), s); assert.deepEqual(w.restore({ v: 1, edits: { 's:9,9>8,8': 1 } }), ['s:9,9>8,8']); for (const id of w.edits.keys()) w.apply(w.stage({ roads: [id], back: true })); off(); assert.deepEqual(w.hashes(), first); while (w.undo().ok); 
});

/* What has been walked, where the streets themselves are others: a small town of its own. */
const town = (roads) => ({ roads: roads.map(([name, ...line]) => ({ name, line, half: 4, city: true })), buildings: [], city: {} });
const marks = (roads, walk) => { const v = W.survey(town(roads)); for (const [x, z] of walk) v.visit(x, z); return v.marks(); };
const onto = (roads, M, into) => { const v = W.survey(town(roads)), r = v.adopt(M, into); return { v, ...r, at: (x, z) => !!v.seen[v.near(x, z).piece.id] }; };
const EAST = ['East', [0, 0], [200, 0]], NORTH = ['North', [0, 0], [0, 200]];
test('walked: the streets in another order, and one street gone', () => {
  const M = marks([EAST, NORTH], [[20, 0], [60, 0], [0, 100]]), r = onto([NORTH, EAST], M); assert.ok(r.at(20, 0) && r.at(60, 0) && r.at(0, 100)); assert.ok(!r.at(180, 0) && !r.at(0, 20)); assert.equal(r.kept, 3); assert.deepEqual(r.lost, []);
  const gone = onto([NORTH], M); assert.equal(gone.kept, 1); assert.ok(gone.lost.length && gone.lost.every((q) => q.name === 'East' && q.why)); 
});
test('walked: a street parted in two, and two joined to one', () => {
  const parts = [['East', [0, 0], [90, 0]], ['East', [90, 0], [200, 0]]], M = marks([EAST], [[20, 0], [140, 0]]), r = onto(parts, M); assert.ok(r.at(20, 0) && r.at(140, 0)); assert.ok(!r.at(60, 0) && !r.at(190, 0)); assert.deepEqual(r.lost, []); const e = RN.ids(town([EAST]).roads)[0], p = RN.ids(town(parts).roads), byId = onto(parts, M, { [e]: [{ road: p[0], from: [0, 90], to: [0, 90] }, { road: p[1], from: [90, 200], to: [0, 110] }] }); assert.deepEqual([...byId.v.seen].length, r.v.seen.length); assert.ok(byId.at(20, 0) && byId.at(140, 0));
  const back2 = onto([EAST], marks(parts, [[20, 0], [140, 0]])); assert.ok(back2.at(20, 0)); assert.ok(!back2.at(190, 0));
});
test('walked: never given to another street, and where it cannot be told, said', () => {
  const M = marks([EAST], [[100, 0]]), other = onto([['West', [0, 1], [201, 1]]], M); assert.equal(other.kept, 0); assert.equal(other.lost[0].why, 'another street'); const two = onto([['East', [0, 2], [200, 2]], ['East', [1, -2], [201, -2]]], M); assert.equal(two.kept, 0); assert.equal(two.lost[0].why, 'more than one'); assert.equal(onto([NORTH], M).lost[0].why, 'gone');
});
test('walked: a game saved before 2.21 is read as it was', () => { const v = W.survey(town([EAST, NORTH])); v.visit(20, 0); v.visit(0, 150); const s = v.pack(), u = W.survey(town([EAST, NORTH])); u.unpack(s); assert.deepEqual([...u.seen], [...v.seen]); assert.ok(u.relay().kept === 2 && u.pack() === s); });
