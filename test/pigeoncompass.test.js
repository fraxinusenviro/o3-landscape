/* node --test test/pigeoncompass.test.js — Pigeon City's compass (3.6): what stands where on it, and which way one is going. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const C = require('../games/pigeoncity/compass.js'), W = require('../games/pigeoncity/world.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), D = Math.PI / 180, near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' is not ' + b);

test('what lies ahead is in the middle, what is to the right of it is to the right, across north too', () => {
  for (const look of [0, 90, 359, -30, 725]) { near(C.place(look * D, look * D).u, .5); assert.ok(C.place((look + 20) * D, look * D).u > .5); assert.ok(C.place((look - 20) * D, look * D).u < .5); }
  near(C.place(5 * D, 355 * D).u, .5 + 10 / 120); assert.deepEqual(C.place(180 * D, 90 * D), { u: 1, out: 1 }); assert.deepEqual(C.place(0, 90 * D), { u: 0, out: -1 }); assert.equal(C.place(50 * D, 0).out, 0);
});
test('the marks move along as one turns, and the winds have their names', () => {
  const at = (look) => C.rose(look * D), n = at(0).find((q) => q.name === 'N'); near(n.u, .5); assert.equal(n.deg, 0); assert.ok(at(10).find((q) => q.name === 'N').u < .5); assert.ok(at(-10).find((q) => q.name === 'N').u > .5);
  for (const look of [0, 7.3, 181, 359.9, -400]) { const L = at(look); assert.ok(L.length >= 23 && L.length <= 25, String(L.length)); // those at the very ends are faded out, and may be rounded away
    assert.ok(L.every((q) => q.u >= -1e-9 && q.u <= 1 + 1e-9 && q.deg >= 0 && q.deg < 360)); for (const q of L) near(C.place(q.deg * D, look * D).u, q.u, 1e-6); }
  assert.deepEqual([0, 45, 90, 359.7, -90].map((v) => C.read(v * D)), ['000°', '045°', '090°', '000°', '270°']);
});
test('it says the same bearing as the maps do', () => { for (const [x, z] of [[100, 0], [0, 100], [-70, 40], [-3, -90]]) { const b = W.bearing(0, 0, x, z); assert.ok(W.course(b).endsWith(C.read(b.a))); near(C.place(b.a, b.a).u, .5); } });
test('which way one is going is told by one’s steps, not when standing, and not by a leap', () => {
  const go = C.course(), run = (x, z, vx, vz, n) => { let a = null; for (let i = 1; i <= n; i++) a = go(x + vx * i / 30, z + vz * i / 30, 1 / 30); return a; };
  assert.equal(go(0, 0, 1 / 30), null); near(run(0, 0, 3, 0, 60), Math.PI / 2, 1e-6); assert.equal(run(6, 0, 0, 0, 60), null); assert.equal(go(900, 900, 1 / 30), null); near(run(900, 900, 0, -3, 60), 0, 1e-6); assert.equal(go(900, 800, 0), null);
});
test('the file is on the page, before what plays it, and is kept', () => { const p = read('games/pigeoncity/index.html'); assert.ok(p.includes('pigeoncity/compass.js') && p.indexOf('pigeoncity/compass.js') < p.indexOf('pigeoncity/play.js')); assert.ok(read('sw.js').includes("'./games/pigeoncity/compass.js'")); });
