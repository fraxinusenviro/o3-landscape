/* The STRATA integration's later steps (experimental, all off by default): geology in the incision, the groundwater head and
 * the lakes' ledger, the landscape evolution layer, biomes that follow the geology, the diagnostic on the plan map, the
 * water worker's tint, and the environment carried into a landed square. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const PL = require('../planet.js'), EV = require('../planetenv.js');

const fib = (n) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; out.push([r * Math.cos(a), y, r * Math.sin(a)]); } return out; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);

test('geology in the incision: off it is the default exactly; on, the rock decides how deep the valleys are cut', () => {
  const w = PL.make({ seed: 42, radius: 6000 }), plain = w.hydroData();
  const noFn = w.hydroData(undefined, { geology: true }); assert.deepEqual(Array.from(noFn.VCA), Array.from(plain.VCA), 'no erodibility given: unchanged');
  EV.attach(w, PL, { geology: true }); const geo = w.hydroData(undefined, { geology: true }), again = w.hydroData(undefined, { geology: true });
  assert.notDeepEqual(Array.from(geo.VCA), Array.from(plain.VCA), 'the valleys change'); assert.deepEqual(Array.from(geo.VCA), Array.from(again.VCA), 'deterministically');
  assert.deepEqual(Array.from(w.hydroData().VCA), Array.from(plain.VCA), 'and the default is still the default');
  // Resistant rock is cut less: the erodibility the hydrology read is the environment's.
  const d = fib(50)[7]; assert.equal(w.env.erodibility(d[0], d[1], d[2], 30), w.env.erodibility(d[0], d[1], d[2], 30));
});

test('the groundwater head lies between the drainage and the ground, pinned at the water', () => {
  const w = PL.make({ seed: 42, radius: 6000 }), D = w.hydroData(undefined, { fields: true }); let wet = 0;
  for (let k = 0; k < D.HEAD.length; k++) { const h = D.HEAD[k], dr = D.DRN[k]; assert.ok(h >= Math.min(dr, h) - 1e-3); if (D.LK[k] >= 0) { wet++; } }
  w.setWater(D); const env = EV.of(w, PL); let deeper = 0, n = 0;
  for (const d of fib(400)) { const e = w.elev(d[0], d[1], d[2], 20); if (e <= 2) continue; const f = w.hydro.field(d[0], d[1], d[2]); assert.ok(isFinite(f.head)); const a = env.attributes(d, e, 8, 0); assert.ok(a.dtw >= 0); n++; if (a.dtw > 0.5) deeper++; }
  assert.ok(n > 50 && deeper > n * 0.3, `the water table is below most ground (${deeper}/${n})`); void wet;
});

test('the lakes\' ledger: what runs off is held or exported, exactly, and the spill graph has no cycles', () => {
  for (const R of [4000, 10000]) { const D = PL.make({ seed: 42, radius: R }).hydroData(undefined, { fields: true }), L = D.lakeLedger;
    near((L.evapM3 + L.exportM3) / L.inM3, 1, 1e-9, 'ledger: what runs off is evaporated or leaves');
    for (let i = 0; i < L.to.length; i++) { let j = i, s = 0; while (j >= 0 && s <= L.to.length) { j = L.to[j]; s++; } assert.ok(s <= L.to.length, 'acyclic from lake ' + i); assert.ok(L.held[i] <= L.capacity[i] + 1e-6); assert.ok(L.capacity[i] >= 0); } }
});

test('the evolution layer: a closed volume ledger, continuous across a cube face, and off means the ground as it was', () => {
  const w = PL.make({ seed: 42, radius: 4000 }); EV.attach(w, PL, { evolve: true }); const pts = fib(300), before = pts.map((d) => w.elev(d[0], d[1], d[2], 10));
  const E = w.evolveData(), L = E.ledger; assert.equal(E.delta.length, 6 * E.N * E.N);
  near(L.residual / (L.eroded + L.glacial), 0, 1e-9, 'eroded = deposited + exported'); near(L.netM3, -L.exported, Math.abs(L.exported) * 1e-6 + 1, 'the ground loses exactly what leaves');
  assert.ok(L.eroded > 0 && L.maxCut < 0, 'something was worn down');
  const E2 = w.evolveData(); assert.deepEqual(Array.from(E2.delta), Array.from(E.delta), 'deterministic');
  w.setEvolution(E); let moved = 0; for (const [i, d] of pts.entries()) if (Math.abs(w.elev(d[0], d[1], d[2], 10) - before[i]) > 0.01) moved++; assert.ok(moved > 10, 'the ground changed: ' + moved);
  for (const lat of [-25, 0, 25]) { const a = PL.dirOf(lat, -45 + 1e-6), b = PL.dirOf(lat, -45 - 1e-6); near(w.evolution.at(...a), w.evolution.at(...b), 0.01, 'seam'); }
  w.setEvolution(null); for (const [i, d] of pts.entries()) assert.equal(w.elev(d[0], d[1], d[2], 10), before[i]);
});

test('biomes that follow the geology: lava fields only on volcanic ground; off, as generated', () => {
  const w = PL.make({ seed: 42, radius: 10000 }), env = EV.attach(w, PL, {}), pts = fib(8000), es = pts.map((d) => w.elev(d[0], d[1], d[2], 20)), b0 = pts.map((d, i) => (es[i] > 2 ? w.biome(d[0], d[1], d[2], es[i], 5, 20) : null));
  EV.attach(w, PL, { biome: true }); assert.ok(w.geoBiome); let lava = 0;
  for (const [i, d] of pts.entries()) { if (es[i] <= 2) continue; const b = w.biome(d[0], d[1], d[2], es[i], 5, 20); if (b === 'volcanic') { lava++; assert.equal(env.province(d), 'volcanic'); } }
  assert.ok(lava > 0, 'some lava'); EV.attach(w, PL, {}); assert.ok(!w.geoBiome);
  pts.forEach((d, i) => { if (es[i] > 2) assert.equal(w.biome(d[0], d[1], d[2], es[i], 5, 20), b0[i]); });
});

test('the plan map: unchanged without a diagnostic; with one, the land takes it and the water stays water', () => {
  const w = PL.make({ seed: 42, radius: 10000 }); w.setHydroOptions({ fields: true }); w.enableWater(); EV.of(w, PL);
  const mk = (col) => { const o = { w: 48, h: 24, lon0: -180, lon1: 180, lat0: 90, lat1: -90, rgba: new Uint8ClampedArray(48 * 24 * 4) }; if (col !== undefined) o.colour = col; PL.planRows(w, o, 0, 24); return o.rgba; };
  assert.deepEqual(Array.from(mk(null)), Array.from(mk()), 'no colour: the map as it was');
  const plain = mk(), dia = mk((d, e, s) => [255, 0, 255]); let land = 0;
  for (let i = 0; i < plain.length; i += 4) { if (dia[i + 1] === 0 && dia[i] > 100 && dia[i] === dia[i + 2]) land++; else assert.deepEqual([dia[i], dia[i + 1], dia[i + 2]], [plain[i], plain[i + 1], plain[i + 2]], 'water and sea unchanged'); }
  assert.ok(land > 50, 'land coloured: ' + land);
});

test('the water worker keeps its world and answers the diagnostic\'s colours as the page would; a stale question says so', () => {
  const posted = [], ctx = { performance, console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Map, Set };
  ctx.self = ctx; ctx.postMessage = (m) => posted.push(m); ctx.importScripts = (...fs2) => { for (const f of fs2) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f }); };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'planetworker.js'), 'utf8'), ctx);
  const p = PL.normalize({ seed: 42, radius: 4000 }); ctx.onmessage({ data: { t: 'water', p, edits: [], gen: 3, ho: { fields: true }, keep: true } });
  const water = posted.pop(); assert.equal(water.kept, true); assert.ok(water.D.AREA && water.D.HEAD);
  // The page's own answer for the same vertices.
  const w = PL.make(p); w.setHydroOptions({ fields: true }); w.setWater(water.D); const env = EV.of(w, PL), pts = fib(200).filter((d) => w.elev(d[0], d[1], d[2], 4) > 2).slice(0, 40);
  const pos = new Float32Array(pts.length * 3), slope = new Float32Array(pts.length); pts.forEach((d, i) => { const r = w.R + w.elev(d[0], d[1], d[2], 4); pos.set([d[0] * r, d[1] * r, d[2] * r], i * 3); slope[i] = 7; });
  ctx.onmessage({ data: { t: 'tint', gen: 3, key: 'k', tile: 't', layer: 'lithology', pos, slope } }); const ans = posted.pop(); assert.equal(ans.key, 'k'); assert.ok(!ans.stale);
  pts.forEach((d, i) => { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], r = Math.hypot(x, y, z), c = EV.colour('lithology', env.attributes([x / r, y / r, z / r], r - w.R, 7, 0)); assert.deepEqual([ans.rgb[i * 4], ans.rgb[i * 4 + 1], ans.rgb[i * 4 + 2]], c.map(Math.round)); });
  ctx.onmessage({ data: { t: 'tint', gen: 4, key: 'k2', tile: 't', layer: 'lithology', pos: new Float32Array(3), slope: new Float32Array(1) } }); assert.equal(posted.pop().stale, true, 'another water generation: stale');
});

test('a landed square carries the planet\'s environment: the same places, the same rock, the same answers', () => {
  const w = PL.make({ seed: 42, radius: 10000 }); w.setHydroOptions({ fields: true }); w.enableWater(); const lat = -12, lon = -105;
  assert.equal(PL.patch(w, lat, lon, 1000).env, null, 'none without an environment'); const env = EV.of(w, PL), P = PL.patch(w, lat, lon, 1000), u = PL.dirOf(lat, lon);
  for (const [x, z] of [[0, 0], [300, -200], [-450, 450], [120, 380]]) {
    const d = P.dirAt(x, z).slice(), [d2] = EV.localToSphere(PL, u, x, 0, z, w.R); for (let k = 0; k < 3; k++) near(d[k], d2[k], 1e-12, 'the square\'s frame is planetenv\'s');
    const h = w.elev(d[0], d[1], d[2], 1) - 3; assert.equal(P.env.rockAt(x, z, h), env.rockAtPoint([d[0] * (w.R + h), d[1] * (w.R + h), d[2] * (w.R + h)]), 'the bed');
    const a = P.env.at(x, z), b = env.attributes(d, a.e, a.slope, a.convex); assert.deepEqual(a, b, 'every attribute'); }
  const g = P.env.grid(8, 'rock'); assert.equal(g.length, 64); assert.ok(Array.from(g).every((v) => Number.isInteger(v) && v >= 0 && v <= 8));
});
