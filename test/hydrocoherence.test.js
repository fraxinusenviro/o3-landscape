/* Does the water tell one story? The planet's drainage (planet.js) against the ground it is drawn on: the sea only where
 * it is joined to the ocean; a lake's level and its kind from what it holds; no river whose water or bed climbs on its
 * way down; and the same rivers and lakes on the globe and in a square landed from it. (The checks an audit of 1.70 set.) */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js');

const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const ring = (u, R, rad, n, f) => { const fr = PL.frame(u); for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, x = Math.cos(a) * rad / R, z = Math.sin(a) * rad / R; f(unit([u[0] + fr.e[0] * x + fr.n[0] * z, u[1] + fr.e[1] * x + fr.n[1] * z, u[2] + fr.e[2] * x + fr.n[2] * z])); } };

test('a bowl cut below the sea\'s level inside higher ground is a lake (or a salt pan), never the sea', () => {
  const p = { seed: 593347, radius: 10000 }, w0 = PL.make(p), R = w0.R;
  // A spot inland: ground 30 m or more, and the ground a few hundred metres round it all well above the sea.
  let spot = null;
  for (let la = -60; la <= 60 && !spot; la += 3) for (let lo = -180; lo < 180 && !spot; lo += 3) { const u = PL.dirOf(la, lo); if (w0.ground(u[0], u[1], u[2], 20) < 30) continue;
    let low = Infinity; ring(u, R, 450, 24, (d) => { low = Math.min(low, w0.ground(d[0], d[1], d[2], 20)); }); ring(u, R, 900, 24, (d) => { low = Math.min(low, w0.ground(d[0], d[1], d[2], 20)); }); if (low > 25) spot = u; }
  assert.ok(spot, 'an inland spot');
  const e0 = w0.ground(spot[0], spot[1], spot[2], 1), w = PL.make(p, [{ t: 'sculpt', d: spot, r: 320, a: -(e0 + 35), m: 'add' }]), H = w.enableWater(), out = [0, 0, 0, 0];
  assert.ok(w.ground(spot[0], spot[1], spot[2], 1) < -30, 'the bowl is cut below the sea\'s level');
  let rim = Infinity; ring(spot, R, 340, 36, (d) => { rim = Math.min(rim, w.ground(d[0], d[1], d[2], 2)); }); assert.ok(rim > 20, 'ringed by higher ground: ' + rim.toFixed(1));
  let sea = 0, lake = 0, n = 0; for (const rr of [0, 60, 120, 180]) ring(spot, R, Math.max(rr, 1e-3), rr ? 12 : 1, (d) => { n++; const k = w.water(d[0], d[1], d[2], 1, out); if (k === 1) sea++; if (k === 2) lake++; });
  assert.equal(sea, 0, 'no sea in the bowl');
  assert.equal(H.ask(spot[0], spot[1], spot[2]).ocean, 0, 'the bowl is not the ocean\'s');
  // Filled to its spill: a lake (this country is wet enough), its level above the sea's and at the bowl's rim, or a salt pan.
  const q = H.ask(spot[0], spot[1], spot[2]); assert.ok(q.lake >= 0 || q.dry >= 0, 'a basin: a lake or a salt pan');
  if (q.lake >= 0) { assert.ok(lake > n * 0.8, `the lake's water over the bowl: ${lake} of ${n}`); assert.ok(H.lakeLevel(q.lake) > 0, 'its level above the sea\'s'); }
  // The sea itself is untouched: a point out at sea is still the sea, at its level.
  let open = null; for (let la = -60; la <= 60 && !open; la += 2) for (let lo = -180; lo < 180 && !open; lo += 2) { const u = PL.dirOf(la, lo); if (w.ground(u[0], u[1], u[2], 20) < -40) open = u; }
  assert.equal(w.water(open[0], open[1], open[2], 1, out), 1); assert.equal(out[0], 0);
});

test('the water is made one way: the worker, the page and a square landed before the worker answers all use prepareWater', () => {
  const fs = require('node:fs'), path = require('node:path'), src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const EV = require('../planetenv.js'), p = PL.normalize({ seed: 4242, radius: 6000, evolve: 1, incise: 1 }), ho = PL.hydroOptionsFor(p);
  assert.ok(ho.evolve && ho.geology, 'these settings ask for the evolution and the rock');
  // Made twice the one way: the same rivers and lakes, and the same evolved ground (what the worker hands the page).
  const a = PL.prepareWater(PL.make(p), ho, EV), b = PL.prepareWater(PL.make(p), ho, EV);
  assert.ok(a.evo && b.evo); assert.deepEqual(Array.from(a.D.LK), Array.from(b.D.LK)); assert.deepEqual(Array.from(a.D.PCA), Array.from(b.D.PCA));
  // Made the old fallback's way (enableWater, without the rock or the evolution) the rivers differ: why a landed square drifted.
  const old = PL.make(p); old.enableWater(); const c = old.hydro.data; assert.notDeepEqual(Array.from(c.PCA), Array.from(a.D.PCA), 'the old way gave other rivers');
  // The wiring: the worker and the page's own fallback and the landing all go through it; the landing waits for the worker's answer.
  assert.match(src('planetworker.js'), /OzonePlanet\.prepareWater\(W, /);
  const pv = src('planetview.js'), land = pv.slice(pv.indexOf('async function land('), pv.indexOf('async function land(') + 2500);
  assert.match(pv, /const local = \(\) => setTimeout\(\(\) => \{[^\n]*PL\.prepareWater\(w, w\.hydroOptions, PENV\)/);
  assert.match(land, /Waiting for the planet\\'s rivers and lakes/); assert.match(land, /PL\.prepareWater\(w, /); assert.doesNotMatch(land, /w\.enableWater\(\)/);
});
