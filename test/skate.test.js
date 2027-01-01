'use strict';
// (4.7) A skateboard: the rides and their tops, the going, the tricks and what a row of them pays, and the rider a game is lent (skate.js).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const SK = require('../skate.js'), WK = require('../cityworks.js'), BK = require('../buildings.js'), T = require('../islandtravel.js'), I = require('../island.js');
const root = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(root, f), 'utf8'), near = (a, b, e = 1e-6) => Math.abs(a - b) <= e, TAU = Math.PI * 2;

test('a quarter pipe rises from its foot to its lip, and has a deck behind it', () => {
  assert.equal(SK.quarter(0, 1.5), 0); assert.equal(SK.quarter(-1, 1.5), 0); let was = 0; for (let d = .05; d <= SK.lip(1.5); d += .05) { const h = SK.quarter(d, 1.5); assert.ok(h > was, 'higher at ' + d.toFixed(2)); was = h; }
  assert.ok(near(SK.quarter(SK.lip(1.5), 1.5), SK.crest(1.5), 1e-9)); assert.ok(near(SK.quarter(SK.lip(1.5) + .4, 1.5), SK.crest(1.5) + .03)); assert.equal(SK.quarter(SK.lip(1.5) + .8, 1.5), -1);
  assert.ok(SK.crest(1.5) > .9 && SK.crest(1.5) < 1 && SK.crest(1.9) > 1.15 && SK.crest(1.9) < 1.3);
});
test('the top of each ride is the top of what is drawn', () => {
  for (const q of [{ kind: 'ramp', h: .2 }, { kind: 'ramp', h: .8 }, { kind: 'halfpipe', h: .3 }, { kind: 'skatepark', h: .5, extra: { lift: .2 } }]) {
    const M = WK.maker().on(() => 0); M.at(0, 0, 0, 0); WK.shape(M, q.kind, q.h, q.extra); const m = M.mesh(), r = SK.ride({ ...q, x: 0, z: 0, yaw: 0 }), S = WK.STRIDE; let high = 0, drawn = 0, n = 0;
    for (let i = 0; i < m.verts.length; i += S) { const x = m.verts[i], y = m.verts[i + 1], z = m.verts[i + 2]; if (m.verts[i + 9] === 10 + BK.SKIN.steel) continue; let t = -1; for (const a of [-.02, 0, .02]) for (const b of [-.02, 0, .02]) t = Math.max(t, r.top(x * .999 + a, z * .999 + b)); drawn = Math.max(drawn, y); if (t < 0) { assert.ok(q.kind !== 'skatepark', 'all of the park is on its footprint'); continue; } n++; assert.ok(y <= t + .06, q.kind + ' drawn above its top at ' + [x, y, z, t].map((v) => v.toFixed(2))); }
    for (let x = -14; x <= 14; x += .21) for (let z = -9; z <= 9; z += .19) high = Math.max(high, r.top(x, z)); assert.ok(n > 20); assert.ok(Math.abs(high - drawn) < .07, q.kind + ': as high as it is drawn, ' + high.toFixed(2) + ' ' + drawn.toFixed(2)); assert.ok(m.indices.length / 3 < 400);
  }
});
test('a ride stands where its thing does: turned with it, with its rails', () => {
  const r = SK.ride({ kind: 'ramp', x: 100, z: 50, yaw: Math.PI / 2, h: .8 }); assert.equal(SK.ride({ kind: 'bench', x: 0, z: 0, yaw: 0 }), null);
  assert.ok(r.top(100.5, 50) > 0 && r.top(100.5, 50) < r.top(101.2, 50), 'it rises to the east, turned a quarter'); assert.equal(r.top(99.5, 50), -1); assert.equal(r.top(100.5, 52), -1); assert.equal(r.ring.length, 5); assert.deepEqual(r.ring[0], r.ring[4]);
  assert.equal(r.rails.length, 1); assert.ok(near(r.rails[0][0], 100 + SK.lip(1.5), 1e-9) && near(r.rails[0][1], 48.7, 1e-9) && near(r.rails[0][3], 51.3, 1e-9) && near(r.rails[0][4], SK.crest(1.5) + .03, 1e-9));
  const h = SK.ride({ kind: 'halfpipe', x: 0, z: 0, yaw: 0, h: .2 }); assert.equal(h.rails.length, 2); assert.ok(near(h.top(0, 0), .03) && h.top(0, 2.5) > .3 && near(h.top(0, 2.5), h.top(0, -2.5), 1e-9));
  const p = SK.ride({ kind: 'skatepark', x: 0, z: 0, yaw: 0, h: .5, extra: { lift: 0 } }); assert.ok(near(p.top(0, 0), 1.2, 1e-9), 'the top of the funbox'); assert.ok(near(p.top(6, 0), .3, 1e-9), 'the pad'); assert.ok(p.top(0, 7.9) < .05, 'the skirt comes down to the ground'); assert.ok(p.top(12.5, 0) > 1.6, 'the deck of a quarter pipe'); assert.ok(near(p.top(5, 5), .72, 1e-9), 'the ledge'); assert.equal(p.rails.length, 6);
});

/* the going */
const coast = (B, c, t, dt = 1 / 60) => { let w = 0; for (let i = 0; i < Math.round(t / dt); i++) w = SK.roll(B, c, dt); return w; };
test('pushing, rolling, the drag of rough ground, the pull of a slope, a foot dragged', () => {
  const B = SK.run(); coast(B, { forward: 1 }, 1); assert.ok(B.v > 1.5 && B.v < 5, 'a second of pushing: ' + B.v); coast(B, { forward: 1 }, 12); assert.ok(B.v > 6 && B.v < SK.PHYS.PUSH + .1, 'no faster than one can push: ' + B.v); const top = B.v;
  coast(B, { forward: 1, fast: true }, 10); assert.ok(B.v > top + 1 && B.v < SK.PHYS.SPRINT + .1, 'harder: ' + B.v);
  const P = SK.run(), G = SK.run(), R = SK.run(); P.v = G.v = R.v = 6; coast(P, {}, 2); coast(R, { rough: 1 }, 2); coast(G, { rough: 2 }, 2); assert.ok(P.v > 4.5 && P.v < 6, 'pavement: ' + P.v); assert.ok(R.v < P.v - 1.5 && G.v < R.v - 1.5, 'gravel, then grass'); coast(G, { rough: 2 }, 2); assert.equal(G.v, 0);
  const D = SK.run(); coast(D, { slope: -.2 }, 4); assert.ok(D.v > 3, 'down a street, with no push: ' + D.v); const U = SK.run(); U.v = 5; coast(U, { slope: .2 }, 4); assert.ok(U.v < 0, 'up one, and back down it');
  const S = SK.run(); coast(S, { slope: -.02 }, 3); assert.equal(S.v, 0, 'stood still on a gentle street');
  const K = SK.run(); K.v = 7; coast(K, { forward: -1 }, .5); assert.ok(K.v > 2 && K.v < 5); coast(K, { forward: -1 }, 3); assert.equal(K.v, 0, 'a foot dragged stops, and does not go backwards');
  const a = SK.run(), b = SK.run(); a.v = 2; b.v = 9; const wa = coast(a, { steer: 1 }, .5), wb = coast(b, { steer: 1 }, .5); assert.ok(wa > wb && wb > .8, 'a wider turn at speed'); assert.ok(b.lean > .2 && b.lean > a.lean, 'leant into it'); assert.ok(coast(SK.run(), { steer: -1 }, .1) < 0);
  const f = SK.run(), s = SK.run(); f.v = s.v = 5; for (let i = 0; i < 120; i++) SK.roll(f, { forward: 1 }, 1 / 120); for (let i = 0; i < 20; i++) SK.roll(s, { forward: 1 }, 1 / 20); assert.ok(Math.abs(f.v - s.v) < .25, 'much the same at any frame rate: ' + f.v + ' ' + s.v);
  const pu = SK.run(); pu.v = -4; coast(pu, { forward: 1, pump: true }, 1); assert.ok(pu.v < -4, 'on a ride a push goes the way one is rolling');
});
test('off a lip one leaves the ground, at any frame rate; not over a kerb, nor on a curve that goes on', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 20]) {
    const sp = 2.5, step = sp * dt, B = SK.run();
    assert.equal(SK.launch(B, { h: 1, vy: 5.5, dt, step, next: 1.03 }), 5.5, 'the lip of a quarter pipe, a deck beyond'); assert.equal(SK.launch(B, { h: .5, vy: 3, dt, step, next: .5 + 3.4 * dt }), null, 'a curve that steepens');
    assert.equal(SK.launch(B, { h: .15, vy: 0, dt, step, next: 0 }), null, 'a kerb'); assert.equal(SK.launch(B, { h: 1, vy: 0, dt, step, next: 0 }), 0, 'a drop'); assert.equal(SK.launch(B, { h: 0, vy: .9, dt, step: 6 * dt, next: 0 }), null, 'the brow of a hill, slowly');
  }
});

/* the tricks */
const up = (B, t, c = {}, dt = 1 / 60) => { for (let i = 0; i < Math.round(t / dt); i++) SK.airStep(B, dt, c); };
test('in the air: an ollie, a kickflip, a heelflip, a shove-it, and what they make together', () => {
  let B = SK.run(); assert.ok(SK.pop(B) > 4 && SK.pop(B) < 5); assert.equal(SK.flip(SK.run()), false, 'not on the ground'); up(B, .6); assert.deepEqual(SK.land(B, { v: 4 }), { bail: '', tricks: [SK.TRICKS.ollie] }); assert.equal(B.air, null); assert.equal(B.combo.list[0].name, 'Ollie');
  const does = (f) => { const b = SK.run(); SK.pop(b); f(b); up(b, .8); return SK.land(b, { v: 4 }).tricks.map((t) => t[0]).join('+'); };
  assert.equal(does((b) => SK.flip(b)), 'Kickflip'); assert.equal(does((b) => SK.flip(b, -1)), 'Heelflip'); assert.equal(does((b) => SK.shove(b)), 'Pop shove-it'); assert.equal(does((b) => { SK.shove(b); SK.shove(b); }), '360 shove-it'); assert.equal(does((b) => { SK.flip(b); SK.flip(b); }), 'Double kickflip');
  assert.equal(does((b) => { SK.flip(b); SK.shove(b); }), 'Varial kickflip'); assert.equal(does((b) => { SK.flip(b, -1); SK.shove(b); }), 'Varial heelflip'); assert.equal(does((b) => { SK.flip(b); SK.shove(b); SK.shove(b); }), '360 flip');
  B = SK.run(); SK.pop(B); assert.ok(SK.flip(B) && SK.flip(B) && !SK.flip(B), 'twice over and no more'); B = SK.run(); SK.pop(B); SK.flip(B); up(B, .15); assert.ok(B.air.flip > 2 && B.air.flip < TAU, 'the board is seen going over'); assert.equal(SK.airName(B.air), 'Kickflip'); assert.match(SK.land(B, { v: 4 }).bail, /turning/); assert.equal(B.air, null);
  B = SK.run(); SK.pop(B); SK.flip(B); up(B, .45); assert.ok(near(B.air.flip, TAU, 1e-9), 'round in under half a second');
});
test('grabs by where the hand goes and for how long; turns by halves; and what cannot be landed', () => {
  const held = (c, t) => { const b = SK.run(); SK.pop(b); up(b, t, { ...c, grab: true }); up(b, .1, {}); return SK.land(b, { v: 4 }).tricks; };
  assert.equal(held({}, .4)[0][0], 'Indy grab'); assert.equal(held({ forward: 1 }, .4)[0][0], 'Nosegrab'); assert.equal(held({ forward: -1 }, .4)[0][0], 'Tailgrab'); assert.ok(held({}, .6)[0][1] > held({}, .3)[0][1] + 80, 'longer pays more'); assert.equal(held({}, .1)[0][0], 'Ollie', 'a touch is not a grab');
  let B = SK.run(); SK.pop(B); up(B, .4, { grab: true }); assert.match(SK.land(B, { v: 4 }).bail, /holding/); B = SK.run(); SK.pop(B); up(B, .3, { grab: true }); assert.equal(SK.flip(B), false, 'not while it is held');
  B = SK.run(); SK.pop(B); up(B, Math.PI / 5.4, { steer: 1 }); assert.ok(near(B.air.spin, Math.PI, .06)); let r = SK.land(B, { v: 4 }); assert.equal(r.tricks[0][0], 'Frontside 180'); assert.equal(B.sw, true, 'and rides the other way round');
  B = SK.run(); SK.pop(B); up(B, TAU / 5.4, { steer: -1 }); r = SK.land(B, { v: 4 }); assert.equal(r.tricks[0][0], 'Backside 360'); assert.equal(B.sw, false);
  B = SK.run(); SK.pop(B); up(B, Math.PI / 5.4 / 2, { steer: 1 }); assert.match(SK.land(B, { v: 4 }).bail, /sideways/); B = SK.run(); SK.pop(B); up(B, .5); assert.match(SK.land(B, { v: 11 }).bail, /far/);
  B = SK.run(); B.air = SK.air('launch'); B.air.peak = 1.2; up(B, .5); assert.equal(SK.land(B, { v: 5 }).tricks[0][0], 'Air'); B = SK.run(); B.air = SK.air('drop'); up(B, .3); assert.deepEqual(SK.land(B, { v: 3 }).tricks, [], 'a kerb is no trick');
});
test('a row of tricks: each again is worth half, the row is multiplied by its length, and it is paid when it is over', () => {
  const B = SK.run(); assert.equal(SK.bank(B, 1, true), null); SK.add(B, 'Kickflip', 250); SK.add(B, 'Kickflip', 250); SK.add(B, '50-50 grind', 120); assert.deepEqual(B.combo.list.map((t) => t.pts), [250, 125, 120]); assert.deepEqual(SK.worth(B), { base: 495, mult: 3, pts: 1485 });
  assert.equal(SK.bank(B, 5, false), null, 'not while something is going on'); assert.equal(SK.bank(B, .4, true), null); const p = SK.bank(B, .6, true); assert.deepEqual(p, { pts: 1485, label: 'Kickflip + Kickflip + 50-50 grind ×3', mult: 3 }); assert.equal(SK.bank(B, 1, true), null, 'once');
  SK.add(B, 'Ollie', 60); B.v = 4; assert.equal(SK.bail(B), 60); assert.equal(B.combo.list.length, 0); assert.equal(B.v, 0); assert.equal(SK.bank(B, 5, true), null, 'a fall pays nothing');
  for (const n of ['A', 'B', 'C', 'D', 'E']) SK.add(B, n, 10); assert.match(SK.bank(B, 2, true).label, /^A \+ B \+ 3 more ×5$/);
  const M = SK.run(); M.v = 5; for (let i = 0; i < 60; i++) SK.manual(M, 1 / 60); assert.equal(M.combo.list.length, 1); assert.ok(M.combo.list[0].pts > 150 && M.combo.list[0].name === 'Manual', 'a manual pays by the metre'); assert.equal(SK.bank(M, 1 / 60, false), null);
});
test('what can be ground along, and the rail one comes down onto', () => {
  const ring = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]], rk = SK.ride({ kind: 'ramp', x: 30, z: 0, yaw: 0, h: .8 });
  const L = SK.rails([{ rings: [ring(0, 0, 4, .3)], works: 'rail', x: 0, z: 0, w: 4, depth: .3, height: .72 }, { rings: [ring(9, 0, .6, .6)], works: 'barrel', x: 9, z: 0, w: .6, depth: .6, height: .9 }, { rings: [ring(0, 9, 1.9, .6)], works: 'bench', x: 0, z: 9, w: 1.9, depth: .6, height: .9, off: true }, { rings: [rk.ring], works: 'ramp', x: rk.x, z: rk.z, w: rk.w, depth: rk.depth, ride: rk }], () => 10);
  assert.equal(L.length, 2); assert.deepEqual(L[0].slice(0, 5), [-2, 0, 2, 0, 10.72]); assert.ok(near(L[1][4], 10 + SK.crest(1.5) + .03, 1e-9), 'the coping of a quarter pipe');
  const g = SK.grab(L, { x: .5, z: .3, feet: 10.9, vx: 5, vz: 1 }); assert.ok(g && near(g.t, 2.5) && g.way === 1 && g.ux === 1 && g.y === 10.72 && g.along > .9); assert.equal(SK.grab(L, { x: .5, z: .3, feet: 10.9, vx: -5, vz: 1 }).way, -1);
  assert.equal(SK.grab(L, { x: .5, z: .3, feet: 10.4, vx: 5, vz: 0 }), null, 'under it'); assert.equal(SK.grab(L, { x: .5, z: .3, feet: 11.6, vx: 5, vz: 0 }), null, 'well over it'); assert.equal(SK.grab(L, { x: .5, z: .3, feet: 10.9, vx: .5, vz: 5 }), null, 'across it'); assert.equal(SK.grab(L, { x: .5, z: 1, feet: 10.9, vx: 5, vz: 0 }), null, 'beside it'); assert.equal(SK.grab(L, { x: 3, z: 0, feet: 10.9, vx: 5, vz: 0 }), null, 'past its end');
  assert.equal(SK.grindId(0, 0), 'fifty'); assert.equal(SK.grindId(0, 1), 'nosegrind'); assert.equal(SK.grindId(0, -1), 'five0'); assert.equal(SK.grindId(Math.PI / 2, 0), 'boardslide'); assert.equal(SK.grindId(0, 0, true), 'kerb');
  const B = SK.run(); SK.pop(B); SK.flip(B); up(B, .5); const r = SK.land(B, { onto: true }); assert.equal(r.tricks[0][0], 'Kickflip'); assert.ok(B.air && B.air.flip === 0 && B.air.from === 'grind', 'still off the ground, and the flip is done with');
});
test('how it looks: the rider held as a fighter is, turned across the board; the board turned over under them', () => {
  const B = SK.run(), out = new Float32Array(SK.POSE); B.v = 5; SK.pose(B, {}, out); assert.ok(out.every(Number.isFinite)); assert.equal(out[19], 3, 'the legs stand where they are put (citizens.js uBend)'); assert.ok(out[17] > .05 && out[21] > .05, 'both feet on the deck'); assert.ok(out[10] < -.5, 'looking over the leading shoulder'); assert.ok(out[32] - out[36] > .35, 'feet apart, over the trucks');
  B.pushing = 1; B.push = .2; SK.pose(B, {}, out); assert.ok(out[17] < .01 && out[21] > .05, 'the back foot on the ground to push, the front one on the deck'); const cruise = out[24]; B.pushing = 0; B.crouch = 1; SK.pose(B, {}, out); assert.ok(out[24] > cruise + .1, 'the knees take a landing');
  const orth = (m, rows) => { const v = (k) => (rows ? [m[k * 3], m[k * 3 + 1], m[k * 3 + 2]] : [m[k], m[k + 3], m[k + 6]]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(near(dot(v(i), v(j)), i === j ? 1 : 0, 1e-9)); };
  const fr = SK.frame(.7, .5, .2), A = SK.figureAxes(fr, SK.STANCE, []), M = SK.boardAxes(fr, .3, .2, 1.1, []); orth(A, true); orth(M, true); assert.ok(fr.F[1] > .4, 'tipped with the slope');
  const flat = SK.frame(0, 0, 0); assert.deepEqual(SK.figureAxes(flat, 0, []).map((v) => Math.round(v) + 0), [1, 0, 0, 0, 1, 0, 0, 0, -1], 'as planetdrive.js islandAxes at no turn'); assert.deepEqual(SK.boardAxes(flat, 0, 0, 0, []).map((v) => Math.round(v) + 0), [-1, 0, 0, 0, 1, 0, 0, 0, -1], 'as a mover at no turn');
  assert.ok(near(SK.boardAxes(flat, 0, 0, Math.PI, [])[4], -1, 1e-9), 'half a flip: wheels up'); assert.ok(near(SK.boardAxes(flat, Math.PI, 0, 0, [])[8], 1, 1e-9), 'a shove-it: nose to the back');
  const b = SK.board(WK, BK.SKIN); assert.ok(b.verts.length % WK.STRIDE === 0 && b.indices.length / 3 < 120 && b.verts.every(Number.isFinite)); let lo = 0, hi = 0; for (let i = 0; i < b.verts.length; i += WK.STRIDE) { lo = Math.min(lo, b.verts[i + 2]); hi = Math.max(hi, b.verts[i + 2]); } assert.ok(hi - lo > .75 && hi - lo < .9, 'a board is 80 cm long');
});

test('every pose is whole, and every grab has its own; switch is the same with left for right', () => {
  for (const k in SK.POSES) assert.ok(SK.POSES[k].length === SK.KEYS.length && SK.POSES[k].every(Number.isFinite), k);
  const of = (id, sw) => { const B = SK.run(), o = new Float32Array(SK.POSE); B.v = 5; B.sw = !!sw; SK.pop(B); B.air.t = .4; B.air.grab = { id, t: .3 }; SK.pose(B, {}, o); assert.ok(o.every(Number.isFinite), id); return o; }, seen = new Set();
  for (const id of ['indy', 'melon', 'stalefish', 'nosegrab', 'tailgrab']) seen.add(Array.from(of(id), (v) => v.toFixed(2)).join()); assert.equal(seen.size, 5, 'five grabs, five poses');
  const a = of('indy'), b = of('indy', true); for (let i = 0; i < 4; i++) { assert.ok(near(a[i], b[4 + i], 1e-5) && near(a[4 + i], b[i], 1e-5), 'the arms change over'); } assert.ok(near(a[32], -b[36], 1e-5) && near(a[10], -b[10], 1e-5), 'and the feet and the eyes');
});
test('balance: steady at first, lost if nothing is done, kept if it is seen to; what was held as it began does not count', () => {
  const m = {}; let t = 0; while (!SK.balance(m, 1 / 60, 0, 7) && t < 20) t += 1 / 60; assert.ok(t > 2 && t < 8, 'left alone it goes in ' + t.toFixed(1) + ' s');
  const k = {}; for (let i = 0; i < 1200; i++) assert.equal(SK.balance(k, 1 / 60, Math.abs(k.bal || 0) < .12 ? 0 : -Math.sign(k.bal), 7), 0, 'seen to, it is kept');
  const h = {}; for (let i = 0; i < 40; i++) assert.equal(SK.balance(h, 1 / 60, 1, 7), 0); assert.ok(Math.abs(h.bal) < .3);
});
test('a powerslide stops one sooner than a foot; let go near to square one squares up; off a rail sideways too', () => {
  const D = SK.run(), S = SK.run(); D.v = S.v = 10; coast(D, { forward: -1 }, .6); coast(S, { forward: -1, steer: 1 }, .6); assert.ok(S.slide === 1 && S.v < D.v - .5, S.v + ' ' + D.v); coast(S, {}, .1); assert.equal(S.slide, 0);
  const slow = SK.run(); slow.v = 3; coast(slow, { forward: -1, steer: 1 }, .1); assert.equal(slow.slide, 0, 'not at a crawl');
  let B = SK.run(); SK.pop(B); up(B, (Math.PI - .7) / 5.4, { steer: 1 }); up(B, .3); assert.equal(SK.land(B, { v: 4 }).bail, ''); assert.equal(B.sw, true);
  B = SK.run(); B.air = SK.air('grind'); B.air.spin = Math.PI / 2 - .01; B.air.across = true; up(B, .4); assert.equal(SK.land(B, { v: 3 }).bail, '');
});

/* the rider, on a square of the traveller's own: flat, paved, with a quarter pipe, a rail and a wall */
const quarterAt = SK.ride({ kind: 'ramp', x: 0, z: -20, yaw: 0, h: .8 }), railRing = [[99.85, -32], [99.85, -28], [100.15, -28], [100.15, -32], [99.85, -32]];
const blocks = [{ rings: [quarterAt.ring], works: 'ramp', x: quarterAt.x, z: quarterAt.z, w: quarterAt.w, depth: quarterAt.depth, height: 1.1, ride: quarterAt }, { rings: [railRing], works: 'rail', x: 100, z: -30, w: 4, depth: .3, height: .72 }];
const square = { limit: 900, sample: () => ({ y: 10, depth: 0, road: -3, paved: true, kerb: 0 }), blocked: (x, z) => x > 190 && z < -40, trunk: () => false, ramp: (x, z) => { const h = quarterAt.top(x, z); return h >= 0 ? 10 + h : -Infinity; }, blocksNear: () => blocks };
function rider(x, z) {
  const c = T.controller(square, x, z); c.mode('walk'); const s = c.s, paid = [], thrown = []; s.yaw = 0;
  const k = SK.create({ el: () => ({}), pay: (p, l, side) => paid.push([p, l, side]), note: () => {}, movers: [], busy: false, audio: () => null, get s() { return s; }, get surface() { return square; }, get render() { return { throw: (v, by) => { thrown.push(by); return true; } }; } });
  return { c, s, k, paid, thrown, go(input, n, dt = 1 / 60) { for (let i = 0; i < n; i++) { c.tick(input, dt); k.tick(dt); } } };
}
test('on the board: it rolls on after the push, an ollie and a kickflip are paid, and one steps off', () => {
  const { s, k, paid, go } = rider(-300, 0); assert.equal(k.on, false); go({ forward: 1, fast: true }, 60); const walked = -s.z; assert.ok(k.mount() && k.on && s.board === k.B && s.seeWalker); go({ forward: 1 }, 240); assert.ok(k.B.v > 6 && near(s.speed, k.B.v, 1e-9)); const z = s.z; go({}, 120); assert.ok(z - s.z > 9, 'it rolls on'); assert.ok(s.fist && s.fist[19] === 3 && s.fist.length === SK.POSE && s.figureAxes, 'held, and turned, by the board');
  go({ side: 1 }, 30); assert.ok(s.yaw > .3, 'the stick carves: there is no stepping sideways on a board'); const x0 = s.x; go({}, 1); assert.ok(s.x > x0);
  go({ jump: true }, 1); assert.ok(s.fall && s.fall.hop && k.B.air); k.keys.flip = 1; let peak = 0; for (let i = 0; i < 90 && s.fall; i++) { go({}, 1); peak = Math.max(peak, s.fall ? s.fall.h - 10 : 0); } assert.ok(peak > .8 && peak < 1.1, 'an ollie: ' + peak); assert.equal(k.shown, 'Kickflip'); assert.ok(k.mover.y > 10 && !k.mover.hidden === !!k.mover.mesh);
  go({}, 90); assert.deepEqual(paid, [[250, 'Kickflip', 'mayhem']]); assert.match(k.shown, /^\+250/);
  assert.ok(k.off() && !s.ride && !s.board && !s.figureAxes && !s.fist); go({ forward: 1 }, 30); assert.ok(walked > 1 && near(Math.abs(s.speed), 4, .01), 'on foot again, at a walk');
  assert.equal(k.key({ code: 'KeyB' }), true); assert.ok(k.on); assert.equal(k.key({ code: 'KeyZ' }), true); assert.equal(k.key({ code: 'KeyB' }), true); assert.ok(!k.on); assert.equal(k.key({ code: 'KeyZ' }), false, 'off the board the keys are whoever else\'s');
});
test('held, an ollie goes higher; half a turn landed is ridden switch without the rider or the board snapping round', () => {
  const high = (h) => { const r = rider(-300, 0); r.k.mount(); r.k.B.v = r.s.speed = 6; r.go({}, 30); r.k.keys.high = h; r.go({ jump: true }, 1); let p = 0; for (let i = 0; i < 120 && r.s.fall; i++) { r.go({}, 1); p = Math.max(p, r.s.fall ? r.s.fall.h - 10 : 0); } return p; }; assert.ok(high(true) > high(false) + .25, high(true) + ' ' + high(false));
  const r = rider(-300, 0); r.k.mount(); r.k.B.v = r.s.speed = 6; r.go({}, 30); r.go({ jump: true }, 1); let was = null, most = 0, n = 0; for (let i = 0; i < 110; i++) { r.go({ side: n++ < 32 ? 1 : 0 }, 1); const X = r.s.figureAxes, a = Math.atan2(X[2], -X[8]); if (was != null) most = Math.max(most, Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was)))); was = a; }
  assert.equal(r.k.B.sw, true); assert.ok(most < .22, 'no frame turns them further than ' + most.toFixed(2)); assert.ok(r.s.fist[10] > .4, 'looking the way they go, over the other shoulder');
});
test('up a quarter pipe and off its lip, and back down it the way one came', () => {
  const { s, k, paid, go } = rider(0, -8); k.mount(); let high = 0, launched = false, back = false; for (let i = 0; i < 420; i++) { go({ forward: s.z > -19.5 && !launched ? 1 : 0 }, 1); high = Math.max(high, s.y - 11.7); if (k.B.air && k.B.air.from === 'launch') launched = true; if (launched && !s.fall && k.B.v < -2) back = true; }
  assert.ok(launched && high > SK.crest(1.5) + .5, 'over the lip by ' + (high - SK.crest(1.5)).toFixed(2)); assert.ok(back, 'and backwards down it'); assert.ok(paid.length && paid[0][1] === 'Air' && paid[0][0] > 110);
  const w = rider(0, -17); for (let i = 0; i < 400; i++) w.go({ forward: 1 }, 1); assert.ok(near(w.s.y - 11.7, SK.crest(1.5) + .03, .01) || w.s.z < -22, 'one who walks goes up it and stands on its deck');
});
test('onto a rail and along it, and what the row pays', () => {
  const { s, k, paid, go } = rider(100, 0); k.mount(); let ground = 0, on = false; for (let i = 0; i < 900 && s.z > -40; i++) { const jump = !on && !s.fall && s.z < -25.6 && s.z > -26.3; go({ forward: s.z > -24 ? 1 : 0, jump }, 1); if (k.B.grind) { on = true; if (++ground > 6) assert.ok(near(s.x, 100, 1e-6) && near(s.fall.h, 10.78, .03), 'held on the rail: ' + s.fall.h); } }
  assert.ok(ground > 12, 'along it for ' + ground + ' frames'); go({}, 120); assert.equal(paid.length, 1); assert.match(paid[0][1], /^Ollie \+ 50-50 grind ×2$/); assert.ok(paid[0][0] > 400);
});
test('straight into a wall at speed: off the board, and the row is lost', () => {
  const { s, k, paid, thrown, go } = rider(200, 0); k.mount(); let a = 0, b = 0, row = 0; for (let i = 0; i < 900 && !thrown.length; i++) { const jump = !s.fall && (!a && s.z < -20 || !b && s.z < -30); if (jump) { if (a) b = 1; a = 1; } row = Math.max(row, k.B.combo.list.length); go({ forward: 1, jump }, 1); } assert.ok(row >= 1, 'something was in hand');
  assert.equal(thrown.length, 1); assert.equal(thrown[0].kind, 'bail'); assert.equal(k.B.combo.list.length, 0); assert.equal(k.B.v, 0); assert.match(k.shown, /^Bail/); go({}, 120); assert.deepEqual(paid, []);
});

/* in a town */
globalThis.OzoneCityWorks = WK;
const p = { seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'village' } }) }, g = I.generate(p), P = WK.plan(g);
test('a town has one skate park, on open ground, and every ramp has its top', () => {
  const parks = P.props.filter((q) => q.kind === 'skatepark'); assert.equal(parks.length, 1); const q = parks[0], again = WK.plan(I.generate(p)).props.filter((v) => v.kind === 'skatepark')[0]; assert.deepEqual([again.x, again.z, again.yaw], [q.x, q.z, q.yaw], 'the same town, the same park');
  const rides = P.props.filter((v) => SK.RIDES[v.kind]), B = P.blocks.filter((b) => b.ride); assert.equal(B.length, rides.length); assert.ok(B.every((b) => b.rings[0].length === 5 && b.height > 1 && b.works === b.ride.kind));
  for (const b of g.buildings) assert.ok(Math.hypot(b.x - q.x, b.z - q.z) > 9, 'clear of the houses'); const late = new Set(P.gardens); assert.equal(P.props.filter((v) => !late.has(v)).pop(), q, 'laid after all else: nothing else is moved by it');
  const m = WK.chunk(g, Math.floor(q.x / WK.CHUNK), Math.floor(q.z / WK.CHUNK), { y: () => 0, foot: () => 0, plots: true }); assert.ok(m.indices.length / 3 < 14000 && m.verts.every(Number.isFinite));
});
test('on foot a ride is a slope and not a wall; to a car it is still a wall', () => {
  const S = T.surface(g, p), q = P.props.find((v) => v.kind === 'skatepark'), b = P.blocks.find((v) => v.ride && v.works === 'skatepark'), c = Math.cos(q.yaw), n = Math.sin(q.yaw), at = (x, z) => [q.x + x * c - z * n, q.z + x * n + z * c], base = S.sample(q.x, q.z).y, up = q.extra.lift;
  assert.ok(near(S.ramp(q.x, q.z), base + up + 1.2, 1e-6), 'the top of the funbox'); assert.equal(S.ramp(...at(0, 30)), -Infinity); assert.ok(S.blocksNear(q.x, q.z).includes(b));
  assert.equal(S.blocked(q.x, q.z, .4), true, 'a car is kept off it'); assert.equal(S.blocked(q.x, q.z, .4, 0), false); assert.equal(S.touch(q.x, q.z, .42), null);
  assert.ok(S.rampHit(...at(13.2, 0), .42, base, ...at(14, 0)), 'the back of a quarter pipe is a wall'); assert.equal(S.rampHit(...at(13.2, 0), .42, base + up + 1.6, ...at(14, 0)), null, 'unless one comes at it from as high'); assert.equal(S.rampHit(...at(0, 8.2), .42, base, ...at(0, 9)), null, 'its skirt is walked up'); assert.equal(S.rampHit(...at(12.5, 0), .42, base, ...at(12, 0)), null, 'and from on it nothing of it is in the way');
  const [x0, z0] = at(0, 11), ctl = T.controller(S, x0, z0); ctl.mode('walk'); const s = ctl.s; s.yaw = Math.atan2(q.x - x0, -(q.z - z0)); let high = -Infinity; for (let i = 0; i < 260; i++) { ctl.tick({ forward: 1 }, .05); high = Math.max(high, s.y - 1.7); }
  assert.ok(high > base + up + 1.1, 'walked up onto the funbox: ' + (high - base).toFixed(2));
});
test('the game leaves the rider to the board, and the renderer is told of the waist and the legs', () => {
  assert.match(rd('games/pigeoncity/play.js'), /s\.fall\.hop && !s\.board/, 'one who jumps on foot is held otherwise than one who ollies'); const f = rd('islandflight.js'); assert.match(f, /'uHold','uBend'/); assert.equal(f.split('U.uBend,NOBEND').length, 3, 'and it is put back for whoever is drawn next'); assert.match(rd('citizens.js'), /uniform vec4 uBend\[4\]/);
});
test('it is read by the pages that read the furniture, kept for offline, and asked by the traveller', () => {
  for (const f of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const h = rd(f); assert.ok(h.indexOf('src="skate.js"') > 0 && h.indexOf('src="skate.js"') < h.indexOf('src="cityworks.js"'), f); }
  assert.ok(rd('sw.js').includes("'./skate.js'")); assert.match(rd('islandtravel.js'), /s\.ride\(input,dt,look\)/); assert.match(rd('islandtravel.js'), /surface\.rampHit\?\.\(/); assert.match(rd('islandflight.js'), /s\.figureAxes\|\|RIG\.islandAxes/);
  assert.match(rd('games/pigeoncity/play.js'), /root\.OzoneSkate\.create\(/); assert.match(rd('audio.js'), /skatepop:/); for (const c of ['pc-sk-board', 'pc-sk-flip', 'pc-sk-shove', 'pc-sk-grab', 'pc-skate']) assert.ok(rd('games/pigeoncity/pigeon.css').includes('.' + c), c);
  for (const line of rd('skate.js').split('\n')) { const i = line.replace(/'[^']*'/g, (m) => ' '.repeat(m.length)).indexOf('//'); assert.ok(i < 0 || !/;\s*[A-Za-z_.$\]]+\s*(=[^=]|\(|\+\+|\+=|-=)/.test(line.slice(i)), 'no note in the middle of a line: ' + line.slice(0, 80)); }
});
