/* Driving on the planet (planetdrive.js): the vehicle on the sphere, on a planet made with roads. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js'), PD = require('../planetdrive.js');

const world = PL.make({ seed: 42, roads: 1 }); world.setWater(world.hydroData());
const D = world.roads.data, pt = (i) => [D.P[i * 3], D.P[i * 3 + 1], D.P[i * 3 + 2]], toward = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
/** Steer along the road, as a driver would: toward the road's own way, and back onto it. */
function follow(c, dt, s, thr) {
  for (let t = 0; t < s; t += dt) { const q = world.roads.ask(c.up[0], c.up[1], c.up[2]); let f = [q.fx, q.fy, q.fz]; if (f[0] * c.fwd[0] + f[1] * c.fwd[1] + f[2] * c.fwd[2] < 0) f = f.map((x) => -x);
    c.step(dt, { throttle: thr == null ? 1 : thr, steer: Math.max(-1, Math.min(1, (f[0] * c.right[0] + f[1] * c.right[1] + f[2] * c.right[2]) * 4)) }); }
}

test('a vehicle on a road drives it: it gathers speed, keeps to the ground, and stops when braked', () => {
  const c = PD.car(world, 'raptor', pt(1200), toward(pt(1200), pt(1201))); assert.ok(c.road, 'on the road'); const start = c.up;
  follow(c, 1 / 30, 15); assert.ok(c.v > 22, 'speed on the road: ' + c.v); assert.ok(world.roads.ask(c.up[0], c.up[1], c.up[2]).d < 6, 'still on the road');
  assert.ok(Math.acos(start[0] * c.up[0] + start[1] * c.up[1] + start[2] * c.up[2]) * world.R > 200, 'it went somewhere'); assert.ok(Math.abs(c.alt - c.ground) < 0.5 && !c.air || c.air);
  for (let t = 0; t < 8; t += 1 / 30) c.step(1 / 30, { throttle: 0, brake: 1 }); assert.equal(c.v, 0);
  const s = PD.car(world, 'atv', pt(1200), toward(pt(1200), pt(1201))); for (let t = 0; t < 4; t += 1 / 30) s.step(1 / 30, { throttle: -1 }); assert.ok(s.v < -1, 'it backs up');
});

test('off the road the going is slower, and the vehicle stands on each wheel\'s ground', () => {
  let i = 0, u = null; for (let k = 0; k < 4000 && !u; k++) { const y = 1 - 2 * (k + 0.5) / 4000, r = Math.sqrt(1 - y * y), a = k * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)]; const e = world.elev(d[0], d[1], d[2], 1); if (e > 5 && !world.water(d[0], d[1], d[2], 1, [0, 0, 0, 0]) && world.roads.ask(d[0], d[1], d[2]).d > 300) u = d; i = k; }
  assert.ok(u, 'a dry place away from the roads (' + i + ')'); const c = PD.car(world, 'raptor', u, [0, 1, 0]); assert.ok(!c.road);
  let top = 0; for (let t = 0; t < 25; t += 1 / 30) { c.step(1 / 30, { throttle: 1 }); top = Math.max(top, c.v); } assert.ok(top < 30, 'slower than a road allows: ' + top);
  assert.ok(Math.abs(c.alt - c.ground) < 1.5);
});

test('a bridge carries it over the water at the deck\'s height; deep water stops it', () => {
  const run = world.roads.bridges().sort((a, b) => b.length - a.length)[0], i = run[1], j = run[2], c = PD.car(world, 'classic', pt(i), toward(pt(i), pt(j)));
  assert.ok(c.deep === 0 && Math.abs(c.alt - D.H[i]) < 1, 'on the deck: ' + c.alt + ' vs ' + D.H[i]);
  let sea = null; for (let k = 0; k < 2000 && !sea; k++) { const y = 1 - 2 * (k + 0.5) / 2000, r = Math.sqrt(1 - y * y), a = k * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)]; if (world.elev(d[0], d[1], d[2], 1) < -8) sea = d; }
  const w = PD.car(world, 'raptor', sea, [0, 1, 0]); assert.ok(w.deep > 5); for (let t = 0; t < 5; t += 0.1) w.step(0.1, { throttle: 1 }); assert.ok(w.stalled && Math.abs(w.v) < 0.5, 'stalled in deep water');
});

test('the AT-ST walks the planet as a vehicle: in the list, slow and sure-footed, and wading water a car stalls in', () => {
  const S = PD.SPECS.atst; assert.ok(S && S.walker && S.glb === 'vehicles/at_st.glb' && S.walker.clips.walk, 'a walker with its own walk');
  const c = PD.car(world, 'atst', pt(1200), toward(pt(1200), pt(1201))); follow(c, 1 / 30, 15); assert.ok(c.v > 3 && c.v < 13, 'it walks, slower than a car: ' + c.v);
  assert.ok(c.spin * S.WR > 30, 'the ground covered paces its walk');
  const sea = (() => { for (let k = 0; k < 4000; k++) { const y = 1 - 2 * (k + 0.5) / 4000, r = Math.sqrt(1 - y * y), a = k * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)], q = [0, 0, 0, 0]; if (world.water(d[0], d[1], d[2], 0.6, q) && q[0] - q[1] > 1.5 && q[0] - q[1] < 3) return d; } return null; })();
  if (sea) { const w = PD.car(world, 'atst', sea, [0, 1, 0]), r = PD.car(world, 'raptor', sea, [0, 1, 0]); w.step(0.1, { throttle: 0 }); r.step(0.1, { throttle: 0 }); assert.ok(!w.stalled && r.stalled, 'wades ' + w.deep.toFixed(2) + ' m where the Raptor stalls'); }
});

/* The rig (PD.rig): the moving parts as the globe and the island both draw them. */
const RIG = PD.rig, near = (a, b, e = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) < e), col = (m, c) => m.slice(c * 3, c * 3 + 3);
const det3 = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[3] * (m[1] * m[8] - m[2] * m[7]) + m[6] * (m[1] * m[5] - m[2] * m[4]);
test('a wheel steers about the body\'s up and turns about its own axle', () => {
  assert.ok(near(RIG.wheelAxes(0, 0), [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  const W = RIG.wheelAxes(0.4, 1.3); assert.ok(Math.abs(det3(W) - 1) < 1e-9, 'a turn, not a stretch');
  assert.ok(near(RIG.apply3(W, [1, 0, 0]), [Math.cos(0.4), 0, -Math.sin(0.4)]), 'the axle stays level as it steers');
  const ahead = RIG.apply3(RIG.wheelAxes(0.3, 0), [0, 0, 1]); assert.ok(ahead[0] > 0.29 && ahead[1] === 0, 'steered right, it points right');
  const top = RIG.apply3(RIG.wheelAxes(0, 0.2), [0, 1, 0]); assert.ok(top[2] > 0.19, 'rolling forward, its top goes forward');
});
test('a walker walks by the ground covered, and stands when it stops', () => {
  const S = PD.SPECS.atst; let g = { amp: 0 };
  for (let i = 0; i < 120; i++) g = RIG.walkerGait(S, 0, g.amp, 3, 1 / 60); assert.ok(g.amp > 0.99, 'walking at speed');
  for (let i = 0; i < 120; i++) g = RIG.walkerGait(S, 0, g.amp, 0, 1 / 60); assert.ok(g.amp < 0.01, 'standing at rest');
  const half = RIG.walkerGait(S, S.walker.pace / S.WR / 2, 0, 0, 0); assert.ok(Math.abs(half.phase - 0.5) < 1e-9, 'half a pace: half the clip');
  const one = RIG.walkerGait(S, 0, 0, 3, 1 / 30), two = RIG.walkerGait(S, 0, RIG.walkerGait(S, 0, 0, 3, 1 / 60).amp, 3, 1 / 60); assert.ok(Math.abs(one.amp - two.amp) < 1e-9, 'the same at any frame rate');
});
test('a skinned walker stands centred on the vehicle, its soles on the ground; a rider sits mirrored into car space', () => {
  const out = new Float32Array(16); out.set([2, 1, 6, 0, 1, 0, 0, 0], 0); out.set([4, 3, 10, 0, 1, 0, 0, 0], 8);
  const W = { nv: 2, out, scale: 2, foot: 1 }, P = RIG.walkerPlace(W), at = (p) => RIG.apply3(P.axes, p).map((v, i) => v + P.at[i]);
  assert.ok(near(at([3, 1, 8]), [0, 0, 0]), 'the middle of its feet over the origin, on the ground'); assert.ok(near(at([4, 3, 8]), [-2, 4, 0]), 'its +x (its left) to the vehicle\'s left, scaled');
  const R = RIG.riderPlace({ k: 0.5, off: [0.1, 0.9, -0.2] }), file = [0.1 + 0.5 * 2, 0.9 + 0.5 * 4, -0.2 + 0.5 * 6], car = RIG.apply3(R.axes, [2, 4, 6]).map((v, i) => v + R.at[i]);
  assert.ok(near(car, [-file[0], file[1], file[2]]), 'the file\'s point, its +x (the left) to car space\'s −x');
  assert.equal(RIG.riderSeat(PD.SPECS.raptor), null); assert.deepEqual(RIG.riderSeat(PD.SPECS.atv).hip, PD.SPECS.atv.rider.hip);
  const FIGS = { rider: { glb: 'r.glb' }, trooper: { glb: 't.glb' }, surveyor: {} };
  assert.equal(RIG.riderId(FIGS, 'trooper'), 'trooper'); assert.equal(RIG.riderId(FIGS, 'none'), 'rider'); assert.equal(RIG.riderId(FIGS, 'surveyor'), 'rider'); assert.equal(RIG.riderId(FIGS, null), 'rider');
});
test('on an island the body faces its heading, pitched nose-up and rolled right side up', () => {
  for (const yaw of [0, 0.7, -2.1]) { const B = RIG.islandAxes(yaw, 0, 0); assert.ok(near(col(B, 2), [Math.sin(yaw), 0, -Math.cos(yaw)]), 'forward'); assert.ok(near(col(B, 0), [Math.cos(yaw), 0, Math.sin(yaw)]), 'right'); }
  const B = RIG.islandAxes(1.1, 0.2, -0.15); assert.ok(Math.abs(det3(B) + 1) < 1e-9, 'unstretched (car space, x right and z forward, is left-handed: the island\'s world is not)');
  assert.ok(col(RIG.islandAxes(0.5, 0.2, 0), 2)[1] > 0.19, 'nose up'); assert.ok(col(RIG.islandAxes(0.5, 0, 0.2), 0)[1] > 0.19, 'right side up');
});

test('let go of the throttle, a vehicle slows to a stop on its own (no cruise control)', () => {
  // Road point 800 of seed 42 is a long stretch: before 1.88.1 a Raptor let go there at 31 m/s still rolled at 15 m/s 20 s later.
  const c = PD.car(world, 'raptor', pt(800), toward(pt(800), pt(801))); follow(c, 1 / 30, 15); const v0 = c.v; assert.ok(v0 > 20, 'up to speed (it eases for the bends): ' + v0);
  follow(c, 1 / 30, 20, 0); assert.ok(c.v < 6, 'coasting 20 s from ' + v0.toFixed(1) + ' m/s left ' + c.v.toFixed(1));
  follow(c, 1 / 30, 15, 0); assert.ok(Math.abs(c.v) < 0.5, 'and then it stands: ' + c.v.toFixed(2));
});

test('gravel batches are stable on graded lanes and leave paved roads clear', () => {
  const w = PL.make({ seed:42, roads:1 }), hydro = w.hydroData(), roads = hydro.roads;
  // The generated network on this seed is paved. Give a single link a gravel surface.
  const i = 1200, up = [...roads.P.slice(i*3,i*3+3)];
  w.setWater(hydro);
  const sites = () => {
    const points = [];
    w.roads.gravelSites(up, (u,h,dir,grade,r) => points.push([u,h,dir,grade,r]));
    return points;
  };
  assert.equal(sites().length,0);
  roads.K[w.roads.lineOf(i)] = 1;
  w.setWater(hydro);
  const a = sites();
  assert.ok(a.length > 20);
  assert.deepEqual(sites(),a);
  for (const [u,h,dir,grade,r] of a) {
    const q = w.roads.ask(...u);
    assert.ok(q.kind===1 && !q.bridge && q.d < q.w/2 && Math.abs(q.h-h)<1e-6);
    assert.ok(Number.isFinite(grade) && r>=0 && r<1 && Math.abs(Math.hypot(...dir)-1)<1e-6);
  }
});
