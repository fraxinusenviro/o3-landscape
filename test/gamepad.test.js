const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), C = require('../controls.js'), G = require('../gamepad.js');
const pad = (axes, down, values) => ({ connected: true, mapping: 'standard', axes: axes || [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (down || []).includes(i), value: values && values[i] != null ? values[i] : (down || []).includes(i) ? 1 : 0 })) });

test('a stick has a radial dead zone, keeps its direction, and reaches full travel', () => {
  assert.deepStrictEqual(C.padStick(0.1, -0.1), [0, 0]); assert.deepStrictEqual(C.padStick(C.PAD_DEADZONE, 0), [0, 0]); assert.deepStrictEqual(C.padStick(1, 0), [1, 0]); assert.deepStrictEqual(C.padStick(0, -1), [0, -1]);
  const [x, y] = C.padStick(0.5, 0.5); assert.ok(x > 0 && Math.abs(x - y) < 1e-12); assert.ok(C.padStick(0.3, 0)[0] < 0.1, 'fine near the centre'); assert.ok(Math.hypot(...C.padStick(1, 1)) <= Math.SQRT2 + 1e-9); assert.deepStrictEqual(C.padStick(undefined, NaN), [0, 0]);
});
test('the standard mapping: left stick moves, right stick looks, triggers, bumpers, A is Space, B or L3 is Shift', () => {
  const a = C.padAxes(pad([0.9, -1, 1, 0.8], [0, 5], { 7: 0.5, 6: 0.03 }));
  assert.ok(a.x > 0.5 && a.y > 0.5, 'stick up is forward'); assert.ok(a.lookX > 0.5 && a.lookY < -0.3, 'stick down looks down'); assert.ok(a.up > 0.4 && a.up < 0.5); assert.equal(a.down, 0, 'a resting trigger is nothing');
  assert.equal(a.space, 1); assert.equal(a.next, 1); assert.equal(a.prev, 0); assert.equal(a.fast, 0); assert.equal(a.any, true);
  assert.equal(C.padAxes(pad(null, [1])).fast, 1); assert.equal(C.padAxes(pad(null, [10])).fast, 1); assert.equal(C.padAxes(pad()).any, false); assert.equal(C.padAxes(null).any, false);
  const idle = C.padAxes(pad([0.05, -0.04, 0.02, 0.01])); assert.ok(Object.is(idle.y, 0) && idle.x === 0, 'no drift, and no negative zero');
});
test('what the pad asks depends on the way of travelling', () => {
  const a = C.padAxes(pad([0, -1, -1, 0], [0, 1], { 7: 1, 6: 0 }));
  const fly = C.padInput('fly', a); assert.equal(fly.forward, 1); assert.equal(fly.side, 0); assert.equal(C.padInput('fly', C.padAxes(pad([1, 0, 0, 0]))).side, 1); assert.equal(fly.lift, 1); assert.equal(fly.brake, true, 'A brakes in flight'); assert.equal(fly.jump, false); assert.equal(fly.fast, true); assert.equal(fly.turn, -1);
  const walk = C.padInput('walk', a); assert.equal(walk.jump, true); assert.equal(walk.brake, false); assert.equal(walk.forward, 1);
  const drive = C.padInput('drive', C.padAxes(pad([0.9, 0, 0, 0], [0], { 6: 1 }))); assert.equal(drive.forward, -1, 'the left trigger brakes and reverses'); assert.ok(drive.side > 0.5, 'the left stick steers'); assert.equal(drive.lift, 0); assert.equal(drive.brake, true, 'A is the handbrake');
  assert.equal(C.padInput('drive', C.padAxes(pad(null, [], { 7: 1, 6: 1 }))).forward, 0); assert.deepStrictEqual(C.padInput('fly', null), { forward: 0, side: 0, lift: 0, turn: 0, pitch: 0, fast: false, brake: false, jump: false });
  assert.equal(C.padInput('orbit', a).brake, false); assert.equal(C.padInput('orbit', a).lift, 1);
});
test('the bumpers step through the ways of travelling an environment has, and round again', () => {
  const isl = ['walk', 'fly', 'drive']; assert.equal(C.cycleMode(isl, 'walk', 1), 'fly'); assert.equal(C.cycleMode(isl, 'drive', 1), 'walk'); assert.equal(C.cycleMode(isl, 'walk', -1), 'drive'); assert.equal(C.cycleMode(isl, 'orbit', 1), 'walk'); assert.equal(C.cycleMode(null, 'orbit', 1), 'drive');
});
test('the arrow keys and Space are decided once', () => {
  assert.deepStrictEqual(C.arrows('walk', 1, 1), { turn: 1, pitch: 0, forward: 1, steer: 0 }); assert.deepStrictEqual(C.arrows('fly', -1, 1), { turn: -1, pitch: 1, forward: 0, steer: 0 });
  assert.deepStrictEqual(C.arrows('orbit', 1, -1), { turn: 1, pitch: 0, forward: -1, steer: 0 }); assert.deepStrictEqual(C.arrows('drive', 1, 1), { turn: 0, pitch: 0, forward: 1, steer: 1 }); assert.deepStrictEqual(C.arrows('swim', 0, 0), { turn: 0, pitch: 0, forward: 0, steer: 0 });
  assert.equal(C.SPACE.fly, 'brake'); assert.equal(C.SPACE.drive, 'brake'); assert.equal(C.SPACE.walk, 'jump'); for (const env of ['studio', 'island', 'planet']) assert.doesNotMatch(C.tips(env, 'fly'), /Space[^·]*climb/);
});
test('the reader: no pad is idle, a bumper is a step once, and one frame is one look at the pad', () => {
  let now = [null], looks = 0; const R = G.create(() => { looks++; return now; });
  assert.strictEqual(R.read('walk', 1), G.IDLE); assert.equal(R.connected, false);
  now = [null, pad([0, -1, 0, 0], [5])]; const a = R.read('walk', 2); assert.equal(a.forward, 1); assert.equal(a.step, 1); assert.equal(a.active, true); assert.equal(R.connected, true); assert.equal(R.used, true);
  const n = looks; assert.equal(R.read('fly', 2).step, 1, 'the same frame, asked again'); assert.equal(looks, n);
  assert.equal(R.read('walk', 3).step, 0, 'held: not a second step'); now = [pad()]; assert.equal(R.read('walk', 4).step, 0); now = [pad(null, [4])]; assert.equal(R.read('walk', 5).step, -1);
  now = null; assert.strictEqual(R.read('walk', 6), G.IDLE); const bad = G.create(() => { throw new Error('no'); }); assert.strictEqual(bad.read('fly', 1), G.IDLE);
  assert.equal(G.choose([{ connected: true, mapping: '', axes: [0, 0, 0, 0], buttons: [] }, pad()]).mapping, 'standard'); assert.equal(G.choose([{ connected: true, mapping: '', axes: [0, 0], buttons: [] }]), null); assert.strictEqual(G.read('walk', 1), G.IDLE, 'node has no pads');
});
test('each renderer reads the pad beside its keys, and none of them makes up key events', () => {
  const app = fs.readFileSync('app.js', 'utf8'), pv = fs.readFileSync('planetview.js', 'utf8'), fl = fs.readFileSync('islandflight.js', 'utf8'), dr = fs.readFileSync('drive.js', 'utf8');
  assert.ok(app.includes('GP.read(S.mode,S.frame)') && app.includes("OzoneControls.arrows(S.mode,")); assert.ok(pv.includes('GP.read(cam.mode, last)') && pv.includes('NAV.PAD_LOOK')); assert.ok(fl.includes('root.OzoneGamepad.read(s.mode,time)') && fl.includes('NAV.arrows(s.mode,') && fl.includes('NAV.cycleMode(play?.modes||ISLAND_MODES'));
  assert.ok(dr.includes('S.pad || {}')); for (const src of [app, pv, fl, dr, fs.readFileSync('gamepad.js', 'utf8')]) assert.ok(!/new KeyboardEvent|dispatchEvent\(new Event\('key/.test(src));
  assert.ok(pv.includes('window.OzoneGamepad, g = GP && !MAP.open') && fl.includes('root.OzoneGamepad?') && app.includes('if(!GP||!C||!C.padInput'), 'each goes on without gamepad.js');
  assert.ok(pv.includes('NAV.LOOK_LOCK') && fl.includes('NAV.LOOK_LOCK'), 'pointer-lock look at the shared sensitivity');
});
