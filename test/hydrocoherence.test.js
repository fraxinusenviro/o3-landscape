/* Does the water tell one story? The planet's drainage (planet.js) against the ground it is drawn on: the sea only where
 * it is joined to the ocean; a lake's level and its kind from what it holds; no river whose water or bed climbs on its
 * way down; and the same rivers and lakes on the globe and in a square landed from it. (The checks an audit of 1.70 set.) */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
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

test('a lake stands where its water balances: open lakes at their spill, closed ones lower and letting nothing out, salt pans dry; the ledger closes', () => {
  const kinds = (o) => { const w = PL.make(PL.normalize(o)), D = w.hydroData(), L = D.lakeLedger, live = new Set(D.LK), c = [0, 0, 0, 0]; for (const id of live) if (id >= 0) c[D.lkind[id]]++; return { w, D, L, c }; };
  const { w, D, L, c } = kinds({ seed: 42, radius: 6000 });
  near((L.evapM3 + L.exportM3) / L.inM3, 1, 1e-9, 'what runs off is evaporated or leaves');
  assert.ok(c[1] + c[2] > 0 && c[0] > (c[1] + c[2] + c[3]) * 3, 'most lakes are open, some closed: ' + c);
  for (let id = 0; id < L.kind.length; id++) {
    assert.ok(L.held[id] <= L.capacity[id] + 1e-6, 'never holds more than its basin');
    if (L.kind[id] === 0) assert.ok(L.overflow[id] >= -1e-6, 'an open lake lets out what it does not lose');
    else { assert.equal(L.overflow[id], 0, 'a closed lake lets nothing out'); assert.ok(L.held[id] < L.capacity[id] + 1e-6, 'and stands below its rim'); }
    if (L.kind[id] === 1 || L.kind[id] === 2) near(D.levels[id], L.stage[id], 1e-9, 'its water at its stage'); }
  // Where a river runs into a closed lake its water ends at the lake's stage (below the rim), and the lake's water is there.
  w.setWater(D); const H = w.hydro, A = D.PCA, out = [0, 0, 0, 0]; let met = 0;
  for (let o = 0; o < A.length; o += D.HS) { if (!A[o + 19]) continue; const b = unit([A[o + 6], A[o + 7], A[o + 8]]), q = H.ask(b[0], b[1], b[2]); if (q.lake < 0 || !(D.lkind[q.lake] === 1 || D.lkind[q.lake] === 2) || q.mask < 0.5) continue;
    met++; near(A[o + 10], L.stage[q.lake], 1e-3, 'the river ends at the stage'); assert.equal(w.water(b[0], b[1], b[2], 0.5, out), 2, 'and the lake is there'); near(out[3], L.stage[q.lake], 1e-6); }
  assert.ok(met > 0, 'rivers met closed lakes');
  // A wetter planet closes fewer of its lakes than a dry one.
  const share = (o) => { const k = kinds(o).c; return (k[1] + k[2] + k[3]) / (k[0] + k[1] + k[2] + k[3]); };
  assert.ok(share({ seed: 11, radius: 6000, rain: 1.6 }) < share({ seed: 11, radius: 6000, temp: 1.5, rain: 0.5 }), 'dry country closes more lakes');
});

test('no water climbs on its way down: river pieces never rise, and a walk down a river\'s drawn surface never climbs a step', () => {
  for (const p of [{ seed: 882744, radius: 5000 }, { seed: 7, radius: 6000, temp: 1.5, rain: 0.5 }]) {
    const w = PL.make(PL.normalize(p)); w.enableWater(); const D = w.hydro.data, A = D.PCA, HS = D.HS, out = [0, 0, 0, 0]; let rise = 0, steps = 0, n = 0;
    for (let o = 0; o < A.length; o += HS) if (A[o + 10] > A[o + 9] + 0.01) rise++;
    assert.equal(rise, 0, 'pieces whose water rises downstream');
    for (let o = 0; o < A.length; o += HS * 2) { if (A[o + 18]) continue; let prev = Infinity;
      for (let s = 0; s <= 20; s++) { const t = s / 20, u = 1 - t, d = unit([u * u * A[o] + 2 * u * t * A[o + 3] + t * t * A[o + 6], u * u * A[o + 1] + 2 * u * t * A[o + 4] + t * t * A[o + 7], u * u * A[o + 2] + 2 * u * t * A[o + 5] + t * t * A[o + 8]]);
        if (w.water(d[0], d[1], d[2], 0.5, out) !== 3) { prev = Infinity; continue; } n++; if (out[3] > prev + 0.15) steps++; prev = Math.min(prev, out[3]); } }
    assert.ok(n > 500, 'walked ' + n); assert.equal(steps, 0, 'steps up in the drawn water');
    // Down the middle of every river outside its lakes the bed is under the river's water: nowhere a bank or a lake's rim
    // built across it (a lake's own outlet runs over its sill, within a metre of the lake's level).
    let dams = 0, m = 0;
    for (let o = 0; o < A.length; o += HS) { if (A[o + 18]) continue;
      for (let s = 0; s <= 10; s++) { const t = s / 10, u = 1 - t, d = unit([u * u * A[o] + 2 * u * t * A[o + 3] + t * t * A[o + 6], u * u * A[o + 1] + 2 * u * t * A[o + 4] + t * t * A[o + 7], u * u * A[o + 2] + 2 * u * t * A[o + 5] + t * t * A[o + 8]]);
        const e = w.elev(d[0], d[1], d[2], 0.5), q = w.hydro.ask(d[0], d[1], d[2]); if (q.d > q.w * 0.25 || (q.lake >= 0 && q.mask > 0) || e < 0) continue; m++;
        if (e > q.L + (q.lakeNear >= 0 ? 1 : 0.05)) dams++; } }
    assert.ok(m > 1000, 'sampled ' + m); assert.equal(dams, 0, 'the bed above the water'); }
});

test('a square landed from the globe keeps the globe\'s rivers and lakes: their ids, their levels, and the area its rivers drain', () => {
  const HY = require('../hydrology.js'), PW = require('../procworld.js'), w = PL.make({ seed: 882744, radius: 5000 }); w.enableWater(); const D = w.hydro.data, A = D.PCA, HS = D.HS;
  let best = -1; for (let s = 0; s < D.PA.length; s++) { const o = s * HS; if (A[o + 19] || A[o + 9] < 5) continue; if (best < 0 || D.PA[s] > D.PA[best]) best = s; } // the largest river on land
  const o = best * HS, ll = PL.latLon(unit([A[o + 3], A[o + 4], A[o + 5]])), size = 1000, P = PL.patch(w, ll[0], ll[1], size);
  // As procworld.js lands it: the hydrology's window (the square and its halo), the planet's rivers burned in as mapped lines.
  const N = 129, cell = size / (N - 1), hc = Math.round(Math.min(600, Math.max(150, size * 0.6)) / cell), NH = N + 2 * hc, c = (NH - 1) / 2, hz = new Float32Array(NH * NH);
  for (let j = 0; j < NH; j++) for (let i = 0; i < NH; i++) hz[j * NH + i] = P.height((i - hc) * cell - size / 2, (j - hc) * cell - size / 2);
  const lines = P.streams(size * 0.75 + hc * cell * 1.5); assert.ok(lines.length > 2, 'rivers round the square');
  for (const l of lines) { assert.ok(D.first[l.id] < D.first[l.id + 1], 'a line\'s id is a reach of the globe'); assert.equal(l.reaches.length, l.length); assert.equal(l.area.length, l.length);
    for (let q = 1; q < l.length; q++) assert.ok(l.area[q] >= l.area[q - 1] - 1e-3, 'a line runs down its river: its area never shrinks'); }
  const ml = HY.rasterizeLines(lines.map((ln) => ln.map((q) => [q[0] / cell + c, q[1] / cell + c])), NH), inflow = PW.inflowFor(lines, NH, cell, P.wetWeight);
  const agree = (inf) => { const F = HY.compute(hz, NH, cell, cell, { channelAreaM2: 1e4, mappedLine: ml, inflow: inf }); let n = 0, ok = 0;
    for (const l of lines) for (let q = 0; q < l.length; q += 3) { const g = l.area[q] / P.wetWeight, i = Math.round(l[q][0] / cell + c), j = Math.round(l[q][1] / cell + c);
      if (g < 1e6 || i < 1 || j < 1 || i >= NH - 1 || j >= NH - 1 || P.waters.lakeId(l[q][0], l[q][1]) >= 0) continue; // a river's open course in the window (not where it runs on into a lake)
      let a = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) a = Math.max(a, F.area[(j + dj) * NH + i + di]); n++; if (Math.abs(a - g) < 0.25 * g) ok++; }
    return { n, ok }; };
  const withIn = agree(inflow), without = agree(null);
  assert.ok(withIn.n > 20, 'river points compared: ' + withIn.n); assert.ok(withIn.ok > withIn.n * 0.8, `the square's rivers drain what the globe's do: ${withIn.ok}/${withIn.n}`);
  assert.ok(without.ok < withIn.ok * 0.6, `and would not without the inflow: ${without.ok}/${without.n}`);
  // Its lakes: the globe's ids, at the globe's levels.
  let lakes = 0; for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) { const x = (i / 39 - 0.5) * size, z = (j / 39 - 0.5) * size, id = P.waters.lakeId(x, z); if (id < 0) continue; const lv = P.waters.level(x, z); if (lv !== lv) continue; lakes++; near(lv, w.hydro.lakeLevel(id), 1e-9, 'the globe\'s level'); }
  void lakes;
});

test('the same water at every level of detail: inside a lake or out at sea, a place is the same water near and far', () => {
  const w = PL.make({ seed: 882744, radius: 5000 }); w.enableWater(); const H = w.hydro, out = [0, 0, 0, 0]; let n = 0, lakes = 0, diff = 0;
  for (let i = 0, M = 60000; i < M; i++) { const y = 1 - 2 * (i + 0.5) / M, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)], q = H.ask(d[0], d[1], d[2]);
    const lake = q.lake >= 0 && q.mask > 0.6 && q.d > q.w * 2 + 20, sea = q.lake < 0 && q.lakeNear < 0 && q.d === Infinity && w.elev(d[0], d[1], d[2], 60) < -3; if (!lake && !sea) continue;
    n++; if (lake) lakes++; const k = w.water(d[0], d[1], d[2], 1, out); for (const res of [4, 16, 64]) if (w.water(d[0], d[1], d[2], res, out) !== k) { diff++; break; } }
  assert.ok(n > 20000 && lakes > 100, `${n} places, ${lakes} in lakes`); assert.equal(diff, 0, 'places whose water changes with the detail');
});

test('each river reach has a character by its fall and its country, and steep ground starts its channels sooner', () => {
  const w = PL.make({ seed: 593347, radius: 10000 }); w.enableWater(); const H = w.hydro, D = H.data, A = D.PCA, HS = D.HS, n = [0, 0, 0, 0, 0], fall = [[], [], [], [], []];
  assert.equal(D.PCH.length, A.length / HS);
  for (let s = 0; s < D.PCH.length; s++) { const o = s * HS, ch = D.PCH[s]; n[ch]++; if (A[o + 19]) continue; const len = Math.hypot(A[o + 6] - A[o], A[o + 7] - A[o + 1], A[o + 8] - A[o + 2]); if (len > 1) fall[ch].push((A[o + 9] - A[o + 10]) / len); }
  for (const ch of [1, 2, 3]) assert.ok(n[ch] > 20, 'every character on a whole planet: ' + n);
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1]; assert.ok(med(fall[1]) > med(fall[2]) && med(fall[2]) > med(fall[3]), 'bedrock falls fastest, then gravel, then a meander');
  // What the water is called where one stands by it.
  let named = 0; for (let s = 0; s < D.PCH.length && named < 30; s += 7) { const o = s * HS, d = unit([A[o + 3], A[o + 4], A[o + 5]]), f = w.waterFacts(d[0], d[1], d[2]); if (!f.width) continue; named++; assert.ok(['bedrock', 'gravel', 'meander', 'wetland'].includes(f.reach), f.reach); }
  assert.ok(named > 10);
  // The heads: on the same planet, more channels begin on its steep ground than a single area threshold would give.
  let steepHeads = 0; for (let s = 0; s < D.PCH.length; s++) if (D.PCH[s] === 1 && D.PA[s] < D.A0) steepHeads++; assert.ok(steepHeads > 0, 'channels begun on steep ground from less than A0');
});

test('the ground the water made: floodplain beside gentle rivers, marsh along wetland channels and wet lake shores, and neither far from water', () => {
  const w = PL.make({ seed: 593347, radius: 10000 }); w.enableWater(); const H = w.hydro, D = H.data, A = D.PCA, HS = D.HS, seen = { floodplain: 0, marsh: 0 }; let far = 0, farN = 0;
  for (let s = 0; s < D.PCH.length; s++) { const ch = D.PCH[s]; if (ch < 2) continue; const o = s * HS, c = unit([A[o + 3], A[o + 4], A[o + 5]]), fr = PL.frame(c), wd = A[o + 11];
    for (const off of [wd * 0.5 + 4, wd + 8]) { const d = unit([c[0] + fr.e[0] * off / w.R, c[1] + fr.e[1] * off / w.R, c[2] + fr.e[2] * off / w.R]), e = w.elev(d[0], d[1], d[2], 2); if (e <= 0) continue;
      const b = w.biome(d[0], d[1], d[2], e, 1, 2); if (b in seen) seen[b]++; } }
  assert.ok(seen.floodplain > 100 && seen.marsh > 10, JSON.stringify(seen));
  for (let i = 0, M = 4000; i < M; i++) { const y = 1 - 2 * (i + 0.5) / M, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)], e = w.elev(d[0], d[1], d[2], 2), q = H.ask(d[0], d[1], d[2]);
    if (e <= 2 || q.d < 400 || q.lakeNear >= 0) continue; farN++; const b = w.biome(d[0], d[1], d[2], e, 1, 2); if (b === 'floodplain' || b === 'marsh') far++; }
  assert.ok(farN > 500); assert.equal(far, 0, 'no floodplain or marsh far from any water');
  assert.deepEqual(PL.LANDED.floodplain, ['floodplain', 0.85]); assert.deepEqual(PL.LANDED.marsh, ['marsh', 0.9]); // a landed square paints them as the engine's own
});
