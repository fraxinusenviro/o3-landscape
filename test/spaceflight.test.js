/* A ship between planets (spaceflight.js): the flight rules, flown as numbers. */
const test = require('node:test'), assert = require('node:assert/strict');
const SYS = require('../starsystem.js'), SF = require('../spaceflight.js');
const sys = SYS.systemOf({ seed: 42, radius: 10000 }), B = SYS.bodies(sys, 0), DT = 1 / 30;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), body = (i) => B[i + 1];
const fly = (s, sec, input, seen) => { for (let t = 0; t < sec; t += DT) for (const e of s.step(DT, input)) seen.push(e.type + ':' + (e.body == null ? '' : e.body)); };

test('the speed allowed grows with height, without a step, and is an aircraft\'s near the ground', () => {
  const R = 10000, top = SF.airTop(R); assert.equal(SF.speedLimit(0, R), SF.SPEED_LOW); assert.ok(Math.abs(SF.speedLimit(top, R) - SF.SPEED_AIR) < 1e-6);
  let last = 0; for (let a = 0; a < 5e7; a = a * 1.3 + 10) { const v = SF.speedLimit(a, R); assert.ok(v >= last); last = v; }
  assert.equal(SF.speedLimit(1e12, R), SF.SPEED_MAX); assert.ok(SF.reach(R) > SF.parking(R) && SF.parking(R) > R + top);
});

test('a ship stands on its planet until it is flown, climbs out of the air and leaves the planet\'s sky', () => {
  const s = SF.ship(sys, 'standin', { body: sys.home, up: [0, 1, 0] }), seen = [], h = body(sys.home);
  assert.ok(s.landed); assert.equal(s.body, sys.home); assert.ok(Math.abs(s.alt - s.spec.gear) < 1e-6);
  fly(s, 2, {}, seen); assert.ok(s.landed); assert.equal(seen.length, 0);
  fly(s, 3, { lift: 1 }, seen); assert.deepEqual(seen, ['takeoff:' + sys.home]); assert.ok(s.alt > 20, 'up: ' + s.alt);
  fly(s, 1.2, { pitch: 1 }, seen); assert.ok(s.fwd[1] > 0.5, 'nose up: ' + s.fwd[1]); // toward +y, which is up from this place
  fly(s, 120, { throttle: 1 }, seen); assert.ok(s.alt > SF.airTop(h.R)); assert.ok(seen.includes('leave:' + sys.home), seen.join(' ')); assert.equal(s.body, -1);
  assert.ok(s.speed <= s.limit + 1e-6 && s.speed > 1000);
});

test('the autopilot reaches every other planet from a standstill, round whatever is in the way, and stops over it', () => {
  for (const b of sys.planets) { if (b.home) continue;
    for (const up of [[0, 1, 0], [0, -1, 0], [1, 0, 0]]) { // from three sides of the home planet, one of them the far side
      const s = SF.ship(sys, 'standin', { body: sys.home, up }), seen = []; let low = Infinity, t = 0, closest = Infinity;
      assert.ok(s.go(b.index));
      for (; t < 900 && s.dest != null; t += DT) { for (const e of s.step(DT, {})) seen.push(e.type + ':' + (e.body == null ? '' : e.body)); if (t > 5) low = Math.min(low, s.alt); closest = Math.min(closest, dist(s.pos, B[0].pos) - B[0].R); }
      const to = body(b.index); assert.equal(s.dest, null, 'arrived at ' + b.name + ' in ' + Math.round(t) + ' s'); assert.ok(seen.includes('arrive:' + b.index), seen.join(' '));
      assert.ok(!seen.some((e) => e.startsWith('bump')), 'touched nothing: ' + seen.join(' ')); assert.ok(low > 30, 'kept off the ground: ' + low); assert.ok(closest > B[0].R, 'kept off the star: ' + closest);
      assert.equal(s.body, b.index); assert.ok(seen.indexOf('leave:' + sys.home) < seen.indexOf('enter:' + b.index));
      assert.ok(dist(s.pos, to.pos) <= SF.parking(to.R) + 1 && dist(s.pos, to.pos) > to.R + SF.airTop(to.R));
      assert.ok(t > 30 && t < 400, 'a crossing takes a minute or a few: ' + Math.round(t) + ' s to ' + b.name);
      fly(s, 6, {}, seen); assert.ok(s.speed < 5, 'stopped: ' + s.speed);
    } }
});

test('a touch of the stick takes the ship back from the autopilot; the star is not a place to go', () => {
  const s = SF.ship(sys, 'standin', { body: sys.home }), seen = []; assert.equal(s.go(-1), false); s.go(sys.home === 0 ? 1 : 0); fly(s, 5, {}, seen);
  fly(s, 0.1, { yaw: 1 }, seen); assert.equal(s.dest, null); assert.ok(seen.includes('manual:'));
});

test('coming down gently lands the ship; coming down hard does not, and nothing goes through the ground', () => {
  const h = body(sys.home), hill = (i, u) => (i === sys.home ? 120 + 40 * u[0] : 0), up = [0, 1, 0];
  const start = () => SF.ship(sys, 'standin', { pos: [h.pos[0], h.pos[1] + h.R + 400, h.pos[2]], fwd: [0, 0, 1], up, ground: hill });
  let s = start(), seen = []; assert.equal(s.body, sys.home); assert.ok(Math.abs(s.ground - 120) < 1e-6 && Math.abs(s.alt - 280) < 1e-6);
  for (let t = 0; t < 120 && !s.landed; t += DT) for (const e of s.step(DT, { lift: s.alt > 12 ? -0.5 : -0.05 })) seen.push(e.type);
  assert.ok(s.landed, 'down'); assert.deepEqual(seen, ['land']); assert.equal(s.speed, 0); assert.ok(Math.abs(s.alt - s.spec.gear) < 1e-6); assert.ok(s.up[1] > 0.999);
  s = start(); seen = []; for (let t = 0; t < 30; t += DT) { for (const e of s.step(DT, { lift: -1, throttle: 1 })) seen.push(e.type); assert.ok(s.alt >= s.spec.gear - 1e-6, 'under the ground: ' + s.alt); }
  assert.ok(seen.includes('bump') && !seen.includes('land')); assert.ok(!s.landed);
});

test('flown by hand at a planet, the ship slows as it comes up and cannot be flown into it at speed', () => {
  const to = sys.planets.find((q) => !q.home), b = body(to.index), s = SF.ship(sys, 'standin', { pos: [b.pos[0], b.pos[1] + SF.reach(b.R) * 3, b.pos[2]], fwd: [0, -1, 0], up: [0, 0, 1] }), seen = [];
  assert.equal(s.body, -1); let fast = 0; for (let t = 0; t < 400 && !seen.includes('bump:' + to.index); t += DT) { for (const e of s.step(DT, { throttle: 1 })) seen.push(e.type + ':' + e.body); fast = Math.max(fast, s.speed); }
  assert.ok(seen.includes('enter:' + to.index)); assert.ok(seen.includes('bump:' + to.index), 'it reached the ground'); assert.ok(fast > 2000); assert.ok(s.speed <= SF.SPEED_LOW * 1.5, 'slow at the ground: ' + s.speed);
});
