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
