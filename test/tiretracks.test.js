/* Tyre tracks (tiretracks.js), and the driving that goes with them (2.2): slopes, corners, the brake, the ATV off the road. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const K = require('../tiretracks.js'), C = require('../controls.js'), T = require('../islandtravel.js'), PD = require('../planetdrive.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

/** A car on level ground, driven ahead (−z) from z0 to z1 at x, on ground of one kind. */
function drive(t, z0, z1, o = {}) {
  const [kind, k] = K.kindOf(o.biome || 'meadow'), step = z1 < z0 ? -0.25 : 0.25;
  for (let z = z0; (z1 - z) * step > 0; z += step) K.lay(t, { WB: 2.6, TR: 1.6, WW: 0.3, steer: o.steer || 0, slip: 0, grounded: o.grounded !== false, at: (r, a) => ({ p: [(o.x || 0) + r, 0, z - a], kind, k: o.k == null ? k : o.k }) });
}

test('a vehicle leaves two tracks behind it on grass, and none on pavement or in the air', () => {
  const t = K.trail(); K.focus(t, [0, 0, 0]); drive(t, 0, -20); K.lift(t); assert.ok(t.count > 60, 'pieces laid: ' + t.count);
  assert.ok(K.fieldAt(t, [0.8, 0, -8]) > 0.6 && K.fieldAt(t, [-0.8, 0, -8]) > 0.6, 'the grass is down in both tracks'); assert.equal(K.fieldAt(t, [0, 0, -8]), 0, 'and stands between them');
  for (let z = -4; z > -14; z -= 0.1) assert.ok(K.fieldAt(t, [0.8, 0, z]) > 0.6, 'a line, not dots: ' + z);
  for (const o of [{ k: 0 }, { grounded: false }]) { const n = K.trail(); K.focus(n, [0, 0, 0]); drive(n, 0, -20, o); assert.equal(n.count, 0); }
});

test('each ground takes its own print, bare rock next to none', () => {
  for (const [b, k] of Object.entries({ meadow: 'grass', sandbeach: 'sand', gravelbeach: 'gravel', 'gravel road': 'gravel', marsh: 'mud', bog: 'mud', mixedwood: 'soil' })) assert.equal(K.kindOf(b)[0], K.KIND[k], b);
  assert.ok(K.kindOf('outcrop')[1] < 0.4 && K.kindOf('marsh')[1] === 1); assert.ok(K.kindOf(undefined)[1] > 0);
});

test('the front wheels print only in a turn; a second pass over a track presses it little further', () => {
  const a = K.trail(), b = K.trail(); drive(a, 0, -20); drive(b, 0, -20, { steer: 0.5 }); assert.ok(b.count > a.count * 1.7, a.count + ' and ' + b.count);
  const t = K.trail(); K.focus(t, [0, 0, 0]); drive(t, 0, -20); K.lift(t); const first = t.data[8 + 40 * 30], n = t.count; drive(t, 0, -20); const again = t.data[(n + 30) * 40 + 8 + 20]; assert.ok(again < first * 0.6, first + ' then ' + again);
});

test('the tracks are a ring: the oldest go as new ones come, and the field follows the viewer', () => {
  const t = K.trail(200); K.focus(t, [0, 0, 0]); drive(t, 0, -120); assert.equal(t.count, 200); assert.ok(t.laid > 400);
  assert.equal(K.focus(t, [0, 0, -5]), false, 'near enough'); assert.equal(K.focus(t, [0, 0, -100]), true); assert.ok(K.fieldAt(t, [0.8, 0, -116]) > 0.5, 'laid down again where the pieces are'); K.clear(t); assert.equal(t.count + t.laid, 0); assert.equal(K.fieldAt(t, [0.8, 0, -116]), 0);
});

/* ---- the driving */
const flat = (road, paved, o = {}) => { const c = T.controller({ limit: 5000, blocked: () => false, trunk: () => false, sample: () => ({ y: 10, depth: -10, road, paved }) }, 0, 0); c.s.vehicle = PD.SPECS[o.id || 'raptor']; assert.ok(c.mode('drive')); return c; };
const top = (c) => { for (let i = 0; i < 900; i++) c.tick({ forward: 1 }, 1 / 60); return c.s.speed; };

test('an ordinary street corner can be turned: 90° within a street\'s width of the corner', () => {
  for (const id of ['raptor', 'atv']) { const c = flat(-2, true, { id }); while (c.s.speed < 8) c.tick({ forward: 1 }, 1 / 60); const z = c.s.z, x = c.s.x; let ahead = 0, t = 0; while (c.s.yaw < Math.PI / 2 && t < 5) { c.tick({ forward: 1, side: 1 }, 1 / 60); t += 1 / 60; ahead = Math.max(ahead, z - c.s.z); }
    assert.ok(ahead < 12 && c.s.x - x < 10, `${id}: ${ahead.toFixed(1)} m ahead, ${(c.s.x - x).toFixed(1)} m across`); }
  assert.ok(C.steerLock(0, 3, 9) <= C.MAX_LOCK && C.steerLock(30, 3, 9) < 0.08, 'and at speed the wheels turn little');
});

test('the brake stops a vehicle in a few seconds, and B is a brake in every view', () => {
  const c = flat(-2, true); assert.ok(top(c) > 24); let t = 0; while (c.s.speed > 0 && t < 9) { c.tick({ brake: true }, 1 / 60); t += 1 / 60; } assert.ok(t < 3, t + ' s');
  assert.match(read('islandflight.js'), /down\('KeyB'\)\|\|braking/); assert.match(read('planetview.js'), /keys\.has\('b'\)/); assert.match(read('drive.js'), /k\.has\('b'\) \|\| !!D\.pedal/); assert.match(read('toolbar.js'), /setTool\('paint'\)/);
});

test('an ATV is little slowed off the road; a road vehicle is', () => {
  const atv = top(flat(6, false, { id: 'atv' })), road = top(flat(-2, true, { id: 'atv' })), truck = top(flat(6, false)); assert.ok(atv > road * 0.65, atv + ' of ' + road); assert.ok(atv > truck * 1.3, atv + ' and ' + truck); assert.ok(PD.SPECS.atv.rough > 0 && !PD.SPECS.raptor.rough);
});

test('in the Studio the ATV\'s ease off the road covers every ground surfaceAt() calls unpaved, and no other', () => {
  const s = read('drive.js'), re = new RegExp(s.match(/open = \/(.+?)\/\.test\(label\)/)[1]), body = s.slice(s.indexOf('function surfaceAt'), s.indexOf('function buildObstacles')), names = [...body.matchAll(/return \['([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(names.filter((n) => re.test(n)).sort(), ['off-road', 'trail', 'wet ground']); assert.ok(names.length >= 6);
});

test('an island hands the painter its own tracks (the chase camera also has a "trail")', () => {
  const s = read('islandflight.js'), n = s.match(/tracks\.draw\((\w+),/)[1], from = s.slice(s.indexOf('function render(s,time')), decl = from.slice(0, from.indexOf('tracks.draw('));
  assert.ok(!new RegExp(`(const|let|var) [^;=]*\\b${n}\\b`).test(decl), n + ' is not another thing inside render()');
});

test('the tracks are loaded before what uses them, and kept for use offline', () => {
  const h = read('index.html'), at = (f) => h.indexOf(`src="${f}"`); assert.ok(at('tiretracks.js') > 0 && ['naturekit.js', 'islandflight.js', 'planetview.js', 'drive.js', 'grass.js'].every((f) => at(f) < 0 || at(f) > at('tiretracks.js')));
  assert.ok(read('sw.js').includes('./tiretracks.js'));
});
