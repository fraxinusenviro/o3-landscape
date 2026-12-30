/* node --test test/pigeonrace.test.js — Pigeon City: where to stand and where to look; and the raceway outside every city, driven round with the game's own driving. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), G = '../games/pigeoncity/';
const I = require('../island.js'), C = require('../city.js'), WK = global.OzoneCityWorks = require('../cityworks.js'), Travel = require('../islandtravel.js'), CA = require('../cityactivity.js');
const W = require(G + 'world.js'), S = require(G + 'story.js'), QE = require(G + 'quest.js'), SH = require(G + 'shapes.js'), K = require(G + 'track.js'), Play = require(G + 'play.js'), City = require(G + 'pigeon.js');
const TAU = Math.PI * 2, seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

/* ---- where to look */
/** The Observatory, and its three landmarks where they stand in the story's city: 115, 127 and 132 degrees. */
function eye() {
  const far = (deg, d) => ({ x: d * Math.sin(deg / 360 * TAU), z: -d * Math.cos(deg / 360 * TAU), r: 13 }), site = (id, p) => ({ id, kind: id, symbol: id, tier: 5, ...p }), sites = [site('eye', { x: 0, z: 0, r: 13, yaw: 0 }), site('nest', far(114.7, 2246)), site('crown', far(127.2, 1050)), site('wing', far(131.7, 2302))];
  const m = S.MISSIONS.find((q) => q.steps.some((v) => v.kind === 'aim')), i = m.steps.findIndex((v) => v.kind === 'aim'), Q = QE.create({ S, W, L: { sites, items: [], at: {} }, state: { ...QE.fresh(), active: { [m.id]: { i } }, track: m.id } }), me = { x: 1, z: 2, up: 0, mode: 'walk', yaw: 0, speed: 0 };
  return { Q, me, id: m.id, p: () => Q.state.active[m.id].p, look(deg, s) { me.yaw = deg / 360 * TAU; for (let t = 0; t < s - 1e-9; t += .05) Q.tick(.05, me); return Q.puzzle; } };
}
test('of two landmarks a few degrees apart, the nearer to where one looks is the one that counts', () => {
  const e = eye(); let r = e.look(126.5, .5); assert.equal(r.aim.on, 'crown'); assert.ok(r.done > .3); r = e.look(132.5, .3); assert.equal(r.aim.on, 'wing');
  e.look(127, 1.4); assert.deepEqual(Object.keys(e.p().hit), ['crown']); e.look(131.5, 1.4); assert.deepEqual(Object.keys(e.p().hit).sort(), ['crown', 'wing'], 'the Wing after it, though the Crown is as near'); 
});
test('a wobble does not start the hold again, and looking away lets it fade', () => {
  const e = eye(); const a = e.look(115, .9).done, b = e.look(121.5, .15).done, c = e.look(115, .1).done; assert.ok(a > .6 && c > .5, 'kept: ' + c); assert.equal(b, 0, 'nothing is held meanwhile'); e.look(200, 3); assert.ok(e.look(115, .05).done < .1);
});
test('the strip says which way to turn, and only in the right place', () => {
  const e = eye(); let r = e.look(100, .05); assert.equal(r.aim.to.k, 'nest'); assert.ok(r.aim.to.off > 0, 'to the right'); assert.ok(Math.abs(r.aim.to.off * 360 / TAU - 14.7) < .5); r = e.look(140, .05); assert.equal(r.aim.to.k, 'wing'); assert.ok(r.aim.to.off < 0);
  e.me.look = 114.7 / 360 * TAU; r = e.look(0, .05); assert.equal(r.aim.on, 'nest', 'the camera is what looks, not the feet'); delete e.me.look; e.me.z = 9; r = e.look(115, .05); assert.ok(!r.aim); assert.match(r.say, /ring/);
});
test('a goal says how near is near enough, and the puzzle agrees', () => {
  const e = eye(), g = e.Q.goal(e.id); assert.equal(g.r, 7.5); assert.equal(g.exact, true); for (const [d, on] of [[7.4, true], [7.6, false]]) { e.me.x = d; e.me.z = 0; assert.equal(!!e.look(115, .05).aim, on, d + ' m'); }
  const m = S.MISSIONS.find((q) => q.steps.some((v) => v.kind === 'between')), i = m.steps.findIndex((v) => v.kind === 'between'), at = [{ id: 'mirror', kind: 'mirror', x: 0, z: 0, r: 13, yaw: 0 }], Q = QE.create({ S, W, L: { sites: at, items: [], at: {} }, state: { ...QE.fresh(), active: { [m.id]: { i } } } }), h = Q.goal(m.id); assert.equal(h.r, 1.9); assert.equal(h.exact, true);
  const seek = S.MISSIONS.find((q) => q.steps.some((v) => v.do === 'seek')); if (seek) { const Q2 = QE.create({ S, W, L: { sites: at, items: [], at: {} }, state: { ...QE.fresh(), active: { [seek.id]: { i: seek.steps.findIndex((v) => v.do === 'seek') } } } }); assert.equal(Q2.goal(seek.id).x, undefined, 'where the lines cross is not given away'); }
});
test('the ring is as wide as what counts, and lies on the ground', () => {
  const m = SH.ring(3, [1, 1, 1], (x) => x * .1), V = m.verts, n = WK.STRIDE; let far = 0, low = 9, high = -9; for (let i = 0; i < V.length; i += n) { far = Math.max(far, Math.hypot(V[i], V[i + 2])); low = Math.min(low, V[i + 1]); high = Math.max(high, V[i + 1]); } assert.ok(Math.abs(far - 3) < .01); assert.ok(low < -.4 && high > .4);
  const f = read('islandflight.js'); assert.match(f, /play\?\.steady\?\.\(\)/); assert.match(f, /\(play\?play\.fine:true\)&&s\.mode==='walk'/); assert.match(read('games/pigeoncity/play.js'), /fine: true, steady:/);
});

/* ---- the raceway */
const made = new Map(); function city(seed) { if (!made.has(seed)) { const story = seed === 'story', p = story ? W.params(I, C) : City.dream(I, C, seeded(seed)), g = I.generate(p), place = Play.ready({ g, mode: story ? 'story' : 'random', seed: story ? 1 : p.seed, I }); made.set(seed, { g, p, place, T: place.track, surface: Travel.surface(g, p) }); } return made.get(seed); }
test('the circuit bends both ways, never runs close to itself, and is no oval', () => {
  const T = K.shape(K.curve(), 0, 0, 0), B = K.bends(T); assert.ok(T.len > 1000 && T.len < 1500); assert.ok(B.filter((b) => b.turn > 0).length >= 2 && B.filter((b) => b.turn < 0).length >= 3); assert.ok(1 / Math.max(...T.bend.map(Math.abs)) > 14, 'no corner tighter than a car can take');
  const L = T.line, n = L.length; for (let i = 0; i < n; i++) for (let j = i + 20; j < n; j++) if (n - j + i >= 20) assert.ok(Math.hypot(L[i][0] - L[j][0], L[i][1] - L[j][1]) > 36);
  for (const s of [0, 200, 777, T.len - 1]) { const p = T.at(s, 3), q = T.near(p.x, p.z); assert.ok((q.s - s + T.len + 2) % T.len < 4 && Math.abs(q.d - 3) < .4 && q.side === 1, String(s)); } assert.ok(T.feathers.length >= 6);
});
for (const seed of ['story', 6]) test('in the city ' + seed + ' it lies out of town, on ground a car can drive, with a way in', () => {
  const { g, T, surface, place } = city(seed); assert.ok(T, 'there is room for it'); if (seed === 'story') assert.equal(W.STORY.seed, 1409);
  for (const b of g.buildings) if (Math.hypot(b.x - T.x, b.z - T.z) < T.reach + 60) assert.ok(T.near(b.x, b.z).d > 30, 'no house by the road'); for (const q of place.L.sites) assert.ok(Math.hypot(q.x - T.x, q.z - T.z) > T.reach || T.near(q.x, q.z).d > 15);
  for (let s = 0; s < T.len; s += 2) for (const o of [-4.5, 0, 4.5]) { const a = T.at(s, o), b = T.at(s + 1, o), A = surface.sample(a.x, a.z), y = A.y, h = A.depth; assert.ok(!(h > 0), 'dry'); assert.ok(!surface.blocked(a.x, a.z, 1.2) && !surface.trunk(a.x, a.z, 3), 'clear'); assert.ok(Math.abs(surface.sample(b.x, b.z).y - y) < .16, 'smooth at ' + s); }
  assert.ok(T.lane && T.lane.length > 3); const e = T.lane[0], near = g.roads.filter((r) => r.city).some((r) => r.line.some((q, i) => i && (() => { const a = r.line[i - 1], X = q[0] - a[0], Z = q[1] - a[1], t = Math.max(0, Math.min(1, ((e[0] - a[0]) * X + (e[1] - a[1]) * Z) / (X * X + Z * Z || 1))); return Math.hypot(a[0] + X * t - e[0], a[1] + Z * t - e[1]) < 1; })())); assert.ok(near, 'the lane begins at a street'); for (const [x, z] of T.lane) assert.ok(!surface.blocked(x, z, 1.2) && !(surface.sample(x, z).depth > 0), 'the lane is open');
  for (const q of T.sights) { const m = q.build({ y: surface.height, foot: (x, z) => surface.sample(x, z).y }); assert.ok(m.verts.length && m.verts.every(Number.isFinite), q.site.id); }
});
test('nobody else drives or walks on it', () => {
  const { g, T, surface } = city(6), sim = CA.create(g, { height: surface.height, sampleY: (x, z) => surface.sample(x, z).y }, { seed: 5 }), track = g.roads.findIndex((r) => r.track); assert.ok(track > 0); for (let i = 0; i < 200; i++) sim.update(1 / 20, T.x, T.z, 12);
  assert.ok(!sim.near(T.x, T.z, T.reach + 10).some((o) => ['car', 'person', 'bus'].includes(o.kind) && T.near(o.x, o.z).d < 9)); assert.match(read('islandflight.js'), /road\.half<4\|\|road\.track\)continue/);
});
test('it can be driven: a tidy lap beats the second pigeon, and only a very good one the last', () => {
  const { T, surface } = city(6), lap = (skill, top) => {
    const c = Travel.controller(surface, T.x, T.z), s = c.s, a = T.at(-40), out = []; s.mode = 'drive'; s.tune = 'race'; s.vehicle = { ...s.vehicle, top }; Object.assign(s, { x: a.x, z: a.z, yaw: a.yaw, speed: 0 }); const R = K.race(T, { top: 26 * top / 1.08, state: { beat: 3 }, emit: (t, e) => { if (t === 'lap') out.push(e.time); } });
    for (let t = 0; t < 130 && out.length < 1; t += 1 / 30) { const n = T.near(s.x, s.z, R.i), to = T.at(n.s + 7 + Math.abs(s.speed) * .55), yaw = Math.atan2(to.x - s.x, -(to.z - s.z)), e = Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)), v = R.P.v[Math.floor((n.s + Math.abs(s.speed) * .7) / T.step) % T.line.length] * skill; s.boost = R.boost > 0 ? 1.26 : 1; c.tick({ side: Math.max(-1, Math.min(1, e * 2.6)), forward: s.speed < v ? 1 : 0, brake: s.speed > v + 3 }, 1 / 30); R.tick(1 / 30, { x: s.x, z: s.z, up: 0, mode: 'drive', yaw: s.yaw, speed: s.speed }); } return [out[0], K.RIVALS.map((q) => q.k * R.P.time)]; };
  for (const top of [1.08, .85, 1.42]) { const [tidy, par] = lap(.82, top), [good] = lap(1, top); assert.ok(tidy < par[1], top + ': ' + tidy + ' < ' + par[1]); assert.ok(tidy > par[2] && good < par[2], top + ': ' + good + ' < ' + par[2] + ' < ' + tidy); }
});
test('race mode: found once, a whole lap counts, a cut does not, and it lets go when one leaves', () => {
  const T = K.shape(K.curve(), 0, 0, 0), log = [], st = {}, R = K.race(T, { top: 26, state: st, ride: 'raptor', emit: (t, e) => log.push([t, e]) }), kinds = () => log.splice(0).map((q) => q[0]), at = (s, o = 0, more = {}) => { const p = T.at(s, o); return { x: p.x, z: p.z, yaw: p.yaw, speed: 20, up: 0, mode: 'drive', ...more }; }, go = (a, b, v = 20) => { for (let s = a; s < b; s += v / 20) R.tick(.05, at(s, 0, { speed: v })); };
  R.tick(.05, at(600, 0, { mode: 'walk' })); assert.deepEqual(kinds(), ['found']); assert.equal(R.on, false, 'not on foot'); R.tick(.05, at(600, 0, { hunted: true })); assert.equal(R.on, false, 'nor with the wardens behind'); R.tick(.05, at(600, 0, { up: 40, mode: 'fly' })); assert.equal(R.on, false);
  go(T.len - 40, T.len + 1); assert.deepEqual(kinds(), ['on', 'go']); assert.ok(R.rival().fly); go(1, T.len + 1); let k = log.splice(0), L = k.find((q) => q[0] === 'lap')[1]; assert.equal(k.filter((q) => q[0] === 'gate').length, 9); assert.ok(Math.abs(L.time - T.len / 20) < .2, 'timed to a tenth: ' + L.time); assert.ok(L.beat && L.first && L.best); assert.equal(st.beat, 1); assert.equal(st.best.raptor, Math.round(L.time * 100) / 100);
  go(1, 300); for (let s = 300; s < 330; s++) R.tick(.05, at(s)); log.length = 0; const a = T.at(330), b = T.at(860); for (let i = 1; i <= 40; i++) R.tick(.05, { ...at(860), x: a.x + (b.x - a.x) * i / 40, z: a.z + (b.z - a.z) * i / 40 }); go(861, T.len + 1); k = log.splice(0).map((q) => q[0]); assert.ok(!k.includes('lap')); 
  if (!R.on) go(T.len - 30, T.len + 1); R.stop(); go(T.len - 20, T.len + 1); const p = T.at(30, 0); for (let i = 0; i < 40; i++) R.tick(.05, { ...at(30), yaw: p.yaw + Math.PI }); assert.ok(R.wrong > 1, 'the wrong way round is told'); log.length = 0; R.tick(.05, at(30, 0, { mode: 'walk' })); assert.deepEqual(kinds(), ['off']); assert.equal(R.on, false);
  go(500, 520); assert.equal(R.on, true); for (let i = 0; i < 120; i++) R.tick(.05, at(520, 25)); assert.equal(R.on, false, 'off across the grass'); assert.deepEqual(st.laps, 1); assert.equal(JSON.stringify(st).length < 200, true);
});
test('while one races, the rest of the game waits; and the raceway is on no map until found', () => {
  const p = read('games/pigeoncity/play.js'), a = read('games/pigeoncity/answer.js'); assert.match(p, /!\(racing && racing\.on\)\) Q\.tick/); assert.match(p, /over \|\| racing && racing\.on/); assert.match(a, /if \(o\.racing\) C\.grace/); assert.match(p, /if \(racing\.state\.found\) chart\(\)/); assert.match(p, /track: racing \? racing\.pack\(\) : null/);
  const { place, g } = city(6); assert.ok(!place.V.pieces.some((q) => q.name === K.NAME || q.name === K.LANE)); assert.ok(!place.places.some((q) => q.name === K.NAME));
});
