/* The island car (islandtravel.js controller, controls.js DRIVE): the same at every frame rate, a brake that only brakes, one wheel angle for the
 * picture and the turn, a road's edge that gives way by degrees. test/fixtures/roads-baseline.json is what 2.20.0 did. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const F = require('./fixtures/drive.js'), T = require('../islandtravel.js'), C = require('../controls.js'), PD = require('../planetdrive.js'), WAS = require('./fixtures/roads-baseline.json').driving;
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), H = 1 / 60;
const drive = (o = {}) => F.start(o), go = (c, input, s, dt = H) => { for (let t = 0; t < s - 1e-9; t += dt) c.tick(input, dt); return c.s; };

test('one command comes to the same at 15, 30, 60 and 120 frames a second', () => {
  const now = F.table(); assert.ok(WAS['fixture keys'].spread.end > 1 && WAS['fixture brake'].spread.stop > .5, 'it did not');
  for (const [k, q] of Object.entries(now)) { assert.ok(q.spread.stop <= .1, k + ' stops ' + q.spread.stop + ' m apart'); assert.ok(q.spread.end <= .25, k + ' ends ' + q.spread.end + ' m apart'); assert.ok(q.spread.yaw <= 1, k + ' heads ' + q.spread.yaw + '° apart'); }
  assert.ok(Math.abs(now['fixture brake'].at[60].stopped - WAS['fixture brake'].at[60].stop) < .1, 'and it stops where it did at 60');
  for (const tune of ['city', 'race']) for (const [cmd, input] of Object.entries(F.COMMANDS)) { const L = F.RATES.map((hz) => { const c = drive({ vehicle: 'wrx' }); c.s.tune = tune; go(c, input, 2, 1 / hz); return c.s; }); for (const a of L) assert.ok(Math.hypot(a.x - L[0].x, a.z - L[0].z) < .25 && Math.abs(a.yaw - L[0].yaw) < Math.PI / 180, tune + ' ' + cmd); }
});
test('frames that come unevenly, late or not at all make no leaps', () => {
  const even = drive(), odd = drive(), input = { forward: 1, side: .4 }, gaps = [.004, .031, .017, .05, .009, .022, .001, .044]; let t = 0, i = 0; while (t < 1.7) { const d = gaps[i++ % gaps.length]; odd.tick(input, d); t += d; } go(even, input, t);
  assert.ok(Math.hypot(even.s.x - odd.s.x, even.s.z - odd.s.z) < .5, 'at most a step behind');
  const c = drive(), z = c.s.z; c.tick({ forward: 1 }, 9); assert.ok(z - c.s.z < 20 * .1 + .1 && z - c.s.z > 1.5, 'nine seconds away are a tenth of one'); const at = c.s.z; c.tick({ forward: 1 }, 0); assert.equal(c.s.z, at);
  c.tick({ forward: 1 }, H * .9); assert.equal(c.s.z, at, 'not a step yet'); c.rest(); c.tick({ forward: 1 }, H * .2); assert.equal(c.s.z, at, 'and what was owed is forgotten'); assert.deepEqual([c.s.shown.x, c.s.shown.z], [c.s.x, c.s.z]);
});
test('the picture is of a moment between two steps, and the car itself is not moved by it', () => {
  const c = drive(); go(c, {}, .5); c.tick({}, H * 1.5); const z = c.s.z; let seen = 0; c.present(() => { seen = c.s.z; }); assert.equal(c.s.z, z); assert.ok(seen > z && seen < z + 20 * H, 'half a step behind: ' + (seen - z));
  assert.throws(() => c.present(() => { throw Error('drawn badly'); })); assert.equal(c.s.z, z); c.s.x += 50; c.tick({}, H); assert.ok(Math.abs(c.s.shown.x - c.s.x) < .5, 'set down elsewhere, it is not drawn on the way there');
});
test('the brake stops, and holds, and never reverses; the pull back does, after a moment in neutral', () => {
  let c = drive({ speed: 12 }); go(c, { brake: true }, 4); assert.equal(c.s.speed, 0); assert.ok(Object.is(c.s.felt.cmd.reverse, false)); const z = c.s.z; go(c, { brake: true, forward: -1 }, 2); assert.equal(c.s.z, z, 'with the pull back held too');
  c = drive({ speed: 6 }); let low = 9, t = 0; while (c.s.speed > 0) c.tick({ forward: -1 }, H); while (c.s.speed === 0 && t < 2) { c.tick({ forward: -1 }, H); t += H; } assert.ok(t > .2 && t < .45, 'neutral for ' + t); go(c, { forward: -1 }, 2); low = c.s.speed; assert.ok(low < -5 && low >= -6.001);
  c = drive({ speed: 0 }); c.tick({ forward: -1 }, H); assert.ok(c.s.speed < 0, 'from a standstill it goes back at once'); go(c, { forward: 1 }, 2); assert.ok(c.s.speed > 5);
  const L = { held: 0 }; assert.deepEqual(C.driveCommand({ steer: 2, push: 1, brake: 1 }, L, 5, H), { steer: 1, throttle: 0, brake: 1, reverse: false }, 'the brake wins'); assert.equal(C.driveCommand({ push: -.5 }, L, 5, H).brake, .5); assert.equal(C.driveCommand(null, L, 0, H).throttle, 0);
});
test('the wheels that are drawn are the wheels that turn it, eased over and let back', () => {
  const c = drive({ speed: 8 }), S = []; for (let i = 0; i < 60; i++) { c.tick({ forward: .5, side: .5 }, H); S.push(c.s.steer); } assert.ok(S[0] > 0 && S[0] < S[4] && S[4] < S[10], 'by degrees'); const V = c.s.vehicle; go(c, { forward: .4, side: .4 }, 1.5);
  assert.ok(Math.abs(c.s.yawRate - c.s.speed / V.WB * Math.tan(c.s.steer)) < .02, 'the turn is that angle\'s'); go(c, {}, .4); assert.ok(Math.abs(c.s.steer) < 1e-6, 'straight again');
  const angle = (v) => { const q = drive({ speed: v }); go(q, { side: 1 }, .3); return q.s.steer; }; assert.ok(angle(4) > angle(12) && angle(12) > angle(24), 'the faster, the less');
});
test('at a walking pace it turns in a tight ring, and a corner is slowed for smoothly', () => {
  const c = drive({ speed: 3 }); let x0 = 1e9, x1 = -1e9; for (let i = 0; i < 900; i++) { c.tick({ forward: .12, side: 1 }, H); x0 = Math.min(x0, c.s.x); x1 = Math.max(x1, c.s.x); } assert.ok(x1 - x0 < 10.5, 'across: ' + (x1 - x0));
  for (const tune of ['city', 'explore', 'race']) { const q = drive({ speed: 22 }); q.s.tune = tune; let v = q.s.speed, most = 0, jerk = 0, a = 0; for (let i = 0; i < 150; i++) { q.tick({ forward: 1, side: 1 }, H); const b = (v - q.s.speed) / H; jerk = Math.max(jerk, Math.abs(b - a)); a = b; most = Math.max(most, b); v = q.s.speed; } assert.ok(most <= 8.4, tune + ' slows by ' + most); assert.ok(q.s.speed < (tune === 'race' ? 17 : 13) && q.s.speed > 6, tune + ' takes it at ' + q.s.speed); }
  const w = [.2, .5, .8, 1].map((k) => C.bendSpeed(k, 9.3, C.DRIVE.city)); assert.ok(w[0] > w[1] && w[1] > w[2] && w[2] > w[3] && w[0] > 40, 'a touch of the wheel costs nothing');
});
test('braking and turning share what the tyres hold', () => {
  const way = (input) => { const c = drive(); let n = 0; while (c.s.speed > .01 && n++ < 400) c.tick(input, H); return { d: Math.hypot(c.s.x, c.s.z), way: n * H, yaw: c.s.yaw }; }, a = way({ brake: true }), b = way({ brake: true, side: 1 }); assert.ok(b.way > a.way * 1.04, 'longer to stop in a turn'); assert.ok(b.yaw > .5, 'but it still steers');
  const c = drive(), d = drive(); go(c, { side: 1 }, .5); go(d, { side: 1, brake: true }, .25); assert.ok(d.s.felt.used <= 1 && c.s.felt.used <= 1);
});
test('downhill it takes longer to stop, and stays stopped', () => {
  const slope = (k) => F.flat({ y: (x, z) => 100 + z * k }), stop = (k) => { const c = drive({ ground: slope(k) }), z = c.s.z; let n = 0; while (c.s.speed > 0 && n++ < 600) c.tick({ brake: true }, H); const d = z - c.s.z; go(c, { brake: true }, 1); assert.ok(Math.abs(z - c.s.z - d) < 1e-9); assert.equal(c.s.speed, 0); return d; };
  const level = stop(0), down = stop(.2), up = stop(-.2); assert.ok(down > level * 1.05 && down < level * 1.3, down + ' of ' + level); assert.ok(up < level);
});
test('leaving the pavement is by degrees, two wheels at a time, and there is a way back on', () => {
  const edge = F.flat({ road: (x) => Math.min(6, Math.abs(x) - 4), paved: (x) => Math.abs(x) < 10 }), at = (x) => { const c = drive({ ground: edge }); c.s.x = x; c.tick({}, 1e-4); return c.contacts(); };
  let last = 2; for (let x = 0; x < 9; x += .25) { const q = at(x); assert.ok(q.grip <= last + 1e-9 && last - q.grip < .13 || last === 2, 'at ' + x); last = q.grip; } const on = at(0), half = at(4.9), off = at(9); assert.equal(on.grip, 1); assert.ok(half.grip < .97 && half.grip > .7); assert.ok(Math.abs(off.grip - .57) < .02); assert.ok(half.top > off.top + 4);
  const c = drive({ ground: edge }); c.s.x = 9; c.s.yaw = -.25; let v = c.s.speed, drop = 0; for (let i = 0; i < 150; i++) { c.tick({ forward: 1 }, H); drop = Math.max(drop, v - c.s.speed); v = c.s.speed; } assert.ok(drop < 5 * H, 'slowed, not stopped'); assert.ok(c.s.x < 4 && c.s.speed > 12, 'on the road again: ' + c.s.speed);
  const stuck = drive({ speed: 0, ground: F.flat({ road: 6, paved: false, y: (x, z) => -z * .3 }) }); go(stuck, { forward: 1 }, 1.5); assert.ok(stuck.s.speed > 2, 'off soft ground uphill: ' + stuck.s.speed);
  const gravel = drive({ ground: F.flat({ paved: false }) }), dirt = gravel.contacts(); assert.ok(dirt.grip < 1 && dirt.grip > off.grip && dirt.top < 26 && dirt.top > off.top);
});
test('on a deck it is the deck that counts, over whatever, with a wheel past its edge too', () => {
  const g = { limit: 500, blocked: () => false, trunk: () => false, sample: (x) => { const deck = Math.abs(x) < 4 ? 9 : -Infinity; return { y: Math.max(2, deck), depth: 3, wadeDepth: deck > 0 ? 0 : 3, road: Math.abs(x) - 4, paved: Math.abs(x) < 4, deck }; } }, c = drive({ ground: g }); go(c, { forward: 1 }, 1); assert.equal(c.contacts().grip, 1); assert.ok(Math.abs(c.s.bodyRoll) < .02);
  c.s.x = 3.4; go(c, {}, .5); const q = c.contacts(); assert.ok(Math.abs(q.bank) < .01 && Math.abs(q.height - 9) < .01, 'it does not fall over the side'); assert.ok(Math.abs(c.s.bodyRoll) < .05); assert.ok(c.s.speed > 10);
});
test('a wall is met once a frame however many steps the frame has, and as hard at any rate', () => {
  const wall = { ...F.flat(), wallHit: (x, z, r) => (z < -30 + r ? { nx: 0, nz: 1, depth: -30 + r - z, building: 'house' } : null) }, hit = (hz) => { const c = drive({ ground: wall }); let first = 0, frames = 0, worst = 0; for (let i = 0; i < 3 * hz; i++) { c.tick({ forward: 1 }, 1 / hz); const n = c.s.events.length; assert.ok(n <= 1, n + ' in one frame'); if (n) { frames++; first = first || c.s.events[0].speed; worst = Math.max(worst, c.s.events[0].speed); } assert.ok(c.s.z > -30, 'not through it'); } return { first, frames, worst }; };
  const L = F.RATES.map(hit); for (const q of L) { assert.ok(q.frames > 0); assert.ok(Math.abs(q.first - L[0].first) < .01 && q.first === q.worst, 'as hard: ' + q.first); }
});
test('a stem snapped is one event with its tree', () => {
  const tree = { x: 0, z: -12, h: 6 }; let standing = true; const g = { ...F.flat(), trunkHit: (x, z, r) => (standing && Math.hypot(x, z + 12) < r ? tree : null), breakTree() { standing = false; } }, c = drive({ ground: g }), all = []; for (let i = 0; i < 20; i++) { c.tick({ forward: 1 }, 1 / 15); all.push(...c.s.events); } assert.equal(all.length, 1); assert.equal(all[0].tree, tree);
});
test('a thumb on the stick: a quiet middle, full lock with full throttle, and sideways is not the brake', () => {
  assert.deepEqual(C.driveStick(.05, -.05), { steer: 0, push: 0 }); const d = C.driveStick(Math.SQRT1_2, -Math.SQRT1_2); assert.ok(d.steer > .8 && d.push > .85, JSON.stringify(d)); assert.equal(C.driveStick(.98, .13).push, 0); assert.ok(C.driveStick(.98, .13).steer > .9);
  let last = 0; for (let x = .15; x <= 1; x += .05) { const s = C.driveStick(x, 0).steer; assert.ok(s > last && s <= x + 1e-9); last = s; } assert.ok(Math.abs(C.driveStick(1, 0).steer - 1) < 1e-9); assert.equal(C.driveStick(-.6, 0).steer, -C.driveStick(.6, 0).steer);
  const f = read('islandflight.js'), p = read('games/pigeoncity/pigeon.js'); assert.match(f, /LAYOUTS=\['stick','split','classic'\]/); assert.match(f, /if\(how!=='classic'\)/); assert.match(p, /keep\.set\('steer', play\.driveLayout\)/); assert.match(f, /pedals\.onpointerup=pedals\.onpointercancel=pedals\.onlostpointercapture/); assert.match(f, /if\(prev&&s\.mode==='drive'\)\{clear\(\);ctl\.rest\(\);\}/); assert.match(read('drive.js'), /handbrake/i, 'the Studio keeps its own');
});
test('a game sets the car up for where it is: the streets, the country, a race', () => {
  assert.match(read('games/pigeoncity/play.js'), /s\.tune = racing && racing\.on \? 'race' : street \? 'city' : 'explore'/); const v = (tune) => { const c = drive({ speed: 22 }); c.s.tune = tune; go(c, { forward: 1, side: 1 }, 1.5); return c.s.speed; }; assert.ok(v('race') > v('city') + 1); assert.equal(drive().s.tune, 'explore');
});
test('a tour goes on in steps of its own and is let go of by any hand on the wheel', () => {
  const at = (hz) => { const c = drive({ speed: 0 }); assert.ok(c.startRoute([[0, 0], [0, -80], [60, -80]])); go(c, {}, 4, 1 / hz); return c; }, a = at(15), b = at(120); assert.ok(Math.hypot(a.s.x - b.s.x, a.s.z - b.s.z) < .25); a.tick({ side: 1 }, .001); assert.equal(a.s.touring, false, 'even between two steps');
});
