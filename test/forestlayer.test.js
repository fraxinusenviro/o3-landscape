const test = require('node:test'), assert = require('node:assert');
const F = require('../forestlayer.js'), PL = require('../planet.js');

const world = PL.make({ seed: 42 }), geom = F.sphereGeometry(PL, world), source = F.planetSource(PL, world);
const provider = () => F.makeProvider(geom, source);
/** A forested cell of the test planet (boreal forest at 44°N 174°E). */
const cellAt = (lat, lon) => { const d = PL.dirOf(lat, lon), fc = PL.dirFace(d[0], d[1], d[2]), m = geom.n; return [fc[0], Math.min(m - 1, Math.floor((fc[1] + 1) / 2 * m)), Math.min(m - 1, Math.floor((fc[2] + 1) / 2 * m))]; };
const [cf, cx, cy] = cellAt(44, 174);

test('a texel is four exact bytes: density, two kinds, mix, size', () => {
  const t = F.encodeTexel(0.5, 3, 12, 0.25, 1), W = 3 | (12 << 5) | (16 << 10); assert.deepStrictEqual([...t], [128, W & 255, W >> 8, 255]);
  const d = F.decodeTexel(t); assert.strictEqual(d.a, 3); assert.strictEqual(d.b, 12); assert.ok(Math.abs(d.density - 0.5) < 0.003 && Math.abs(d.mix - 0.25) < 0.01 && d.size === 1);
  assert.deepStrictEqual(F.packPair({ 2: 3, 5: 1, 7: 6 }).slice(0, 2), [7, 2]); assert.ok(Math.abs(F.packPair({ 2: 3, 7: 6 })[2] - 1 / 3) < 1e-9); assert.deepStrictEqual(F.packPair({ 4: 1 }), [4, 4, 0]);
  assert.ok(F.ARCHETYPES.length <= 32); // four bits
  assert.ok(Math.abs(F.heightOf(0, 255, 0.5) - 19.5 * (F.SIZE_MIN + F.SIZE_SPAN)) < 1e-9); assert.ok(F.heightOf(0, 0, 0.5) < F.heightOf(0, 255, 0.5));
});

test('a lane has one number, and its draws depend on nothing but it and the seed', () => {
  assert.notStrictEqual(F.laneId(0, 1, 2), F.laneId(0, 2, 1)); assert.ok(Number.isSafeInteger(F.laneId(5, 16777215, 16777215)));
  assert.strictEqual(F.hash(7, 2, 100, 200, 3), F.hash(7, 2, 100, 200, 3)); assert.notStrictEqual(F.hash(7, 2, 100, 200, 3), F.hash(8, 2, 100, 200, 3)); assert.notStrictEqual(F.hash(7, 2, 100, 200, 3), F.hash(7, 2, 100, 200, 4));
  // The draws are even, and one decision does not follow another.
  let s = 0, both = 0; const n = 20000; for (let i = 0; i < n; i++) { const a = F.draw(1, 0, i, i * 7 + 3, F.CH.keep), b = F.draw(1, 0, i, i * 7 + 3, F.CH.kind); s += a; if (a < 0.5 && b < 0.5) both++; } assert.ok(Math.abs(s / n - 0.5) < 0.01); assert.ok(Math.abs(both / n - 0.25) < 0.012);
});

test('a cell gives the same trees whenever and in whatever order it is made', () => {
  const a = F.buildCell(geom, provider(), source, cf, cx, cy); assert.ok(a.survivors > 500, 'a forest cell has trees: ' + a.survivors);
  const p2 = provider(); F.buildCell(geom, p2, source, cf, cx + 1, cy); F.buildCell(geom, p2, source, cf, cx, cy - 1); const b = F.buildCell(geom, p2, source, cf, cx, cy); p2.clear(); const c = F.buildCell(geom, p2, source, cf, cx, cy);
  assert.deepStrictEqual([...b.data], [...a.data]); assert.deepStrictEqual([...c.data], [...a.data]); assert.deepStrictEqual(b.center, a.center);
  assert.strictEqual(a.candidates, F.LANES * F.LANES); assert.strictEqual(a.data.length, a.survivors * F.REC);
  // Filed by kind, then by block: the runs cover every tree once.
  let n = 0; for (const g of a.groups) { assert.strictEqual(g.start, n); assert.strictEqual(g.blocks[F.BLOCKS * F.BLOCKS], g.count); n += g.count; } assert.strictEqual(n, a.survivors);
});

test('no tree is made twice at a border: each stands inside its own cell', () => {
  const even = { version: 1, sample: () => ({ valid: true, density: 0.7, weights: { 0: 1, 6: 1 }, size: 0.5 }), ground: () => ({ e: 10, ok: true }) }, pr = F.makeProvider(geom, even), seen = new Set(), cf = 2, cx = geom.n / 2 - 1, cy = 5;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const c = F.buildCell(geom, pr, even, cf, cx + dx, cy + dy);
    for (let i = 0; i < c.survivors; i++) { const p = [c.center[0] + c.data[i * 8], c.center[1] + c.data[i * 8 + 1], c.center[2] + c.data[i * 8 + 2]], fc = PL.dirFace(...p.map((v) => v / Math.hypot(...p))), u = (fc[1] + 1) / 2 * geom.n, v = (fc[2] + 1) / 2 * geom.n;
      assert.strictEqual(fc[0], cf); assert.ok(u >= cx + dx - 1e-6 && u <= cx + dx + 1 + 1e-6 && v >= cy + dy - 1e-6 && v <= cy + dy + 1 + 1e-6, 'inside its cell');
      const k = Math.round(p[0] * 20) + ',' + Math.round(p[1] * 20) + ',' + Math.round(p[2] * 20); assert.ok(!seen.has(k), 'one owner'); seen.add(k); } }
  assert.ok(seen.size > 2000);
});

test('trees per hectare do not follow the projection: a cell at a face\'s corner is as dense as one at its middle', () => {
  const flat = { version: 1, sample: () => ({ valid: true, density: 0.6, weights: { 0: 1 }, size: 0.5 }), ground: () => ({ e: 10, ok: true }) }, pr = F.makeProvider(geom, flat), n = geom.n, a = [0, 0, 0], b = [0, 0, 0];
  const per = (ix, iy) => { let t = 0, ar = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { t += F.buildCell(geom, pr, flat, 0, ix + i, iy + j).survivors;
    const o = PL.faceDir(0, -1 + 2 * (ix + i) / n, -1 + 2 * (iy + j) / n, [0, 0, 0]); PL.faceDir(0, -1 + 2 * (ix + i + 1) / n, -1 + 2 * (iy + j) / n, a); PL.faceDir(0, -1 + 2 * (ix + i) / n, -1 + 2 * (iy + j + 1) / n, b);
    const u = a.map((v, q) => (v - o[q]) * world.R), w = b.map((v, q) => (v - o[q]) * world.R); ar += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); } return t / ar; };
  const mid = per(n / 2 - 1, n / 2 - 1), corner = per(1, 1), edge = per(n / 2 - 1, 1); assert.ok(Math.abs(corner / mid - 1) < 0.08, 'corner/middle ' + (corner / mid).toFixed(3)); assert.ok(Math.abs(edge / mid - 1) < 0.08, 'edge/middle ' + (edge / mid).toFixed(3));
});

test('the trees stand where the planet is forest, and not in its sea', () => {
  const pr = provider(), sea = cellAt(0, -150), dsea = PL.dirOf(0, -150); assert.ok(world.elev(dsea[0], dsea[1], dsea[2], 2) < 0, 'the test spot is sea');
  assert.strictEqual(F.buildCell(geom, pr, source, sea[0], sea[1], sea[2]).survivors, 0);
  const c = F.buildCell(geom, pr, source, cf, cx, cy), kinds = new Set(c.groups.map((g) => F.ARCHETYPES[g.arch][0])); assert.ok([...kinds].every((k) => k in F.BIOME_MIX.taiga || k in F.BIOME_MIX.temperate || k in F.BIOME_MIX.tundra), [...kinds].join());
  for (let i = 0; i < c.survivors; i++) assert.ok(c.data[i * 8 + 3] > 1 && c.data[i * 8 + 3] < 45, 'a tree\'s height');
});

test('cells are chosen by distance to their bound: the eye inside one still has it, the far side of the planet has none', () => {
  const d = PL.dirOf(44, 174), R = world.R, eye = d.map((v) => v * (R + 50)), sel = F.selectSphere(PL, geom, eye, 1500);
  assert.ok(sel.length > 100 && sel.length < 400, 'cells within 1.5 km: ' + sel.length); assert.strictEqual(sel[0][3], 0, 'the cell the eye is in is at distance 0'); assert.ok(sel.some((s) => s[0] === cf && s[1] === cx && s[2] === cy));
  for (let i = 1; i < sel.length; i++) assert.ok(sel[i][3] >= sel[i - 1][3]);
  const pt = { p: [0, 0, 0], up: [0, 0, 0] }; for (const s of sel) { geom.point(s[0], s[1] + 0.5, s[2] + 0.5, pt); assert.ok(pt.up[0] * d[0] + pt.up[1] * d[1] + pt.up[2] * d[2] > 0.9, 'not over the horizon'); }
  // From orbit the range, not the horizon, bounds it; from the ground the horizon does (184 m off on this planet, with 60 m for hills and crowns).
  assert.strictEqual(F.selectSphere(PL, geom, d.map((v) => v * (R * 3)), 3000).length, 0);
  const low = F.selectSphere(PL, geom, d.map((v) => v * (R + 1.7)), 5000), high = F.selectSphere(PL, geom, d.map((v) => v * (R + 400)), 5000); assert.ok(low.length < high.length, low.length + ' < ' + high.length);
  assert.strictEqual(F.selectSphere(PL, geom, eye, 1500, { cull: () => true }).filter((s) => s[3] > 0).length, 0, 'the frustum is asked');
  const capped = F.selectSphere(PL, geom, eye, 1500, { max: 10 }); assert.strictEqual(capped.length, 10); assert.ok(capped.overflow > 0);
});

test('tiers follow projected height in pixels, with a little hysteresis', () => {
  const fov = 55 * Math.PI / 180, px = F.projectedPx(20, 100, fov, 1080); assert.ok(Math.abs(px - 20 / (2 * 100 * Math.tan(fov / 2)) * 1080) < 1e-9);
  assert.strictEqual(F.tierOf(600), 0); assert.strictEqual(F.tierOf(300), 1); assert.strictEqual(F.tierOf(50), 2); assert.strictEqual(F.tierOf(2), 3);
  assert.strictEqual(F.tierOf(505, null, 1), 1); assert.strictEqual(F.tierOf(545, null, 1), 0); assert.strictEqual(F.tierOf(495, null, 0), 0); assert.strictEqual(F.tierOf(450, null, 0), 1); assert.strictEqual(F.tierOf(2.9, null, 2), 2); assert.strictEqual(F.tierOf(2.5, null, 2), 3);
  assert.strictEqual(F.tierOf(100, { full: 50, light: 20, impostor: 1 }), 0); // the thresholds are a preset
});

test('the Acadian fixture: water is bare, an open bog is thin and stunted, missing data is not treeless land', () => {
  const X = F.acadianFixture(), pr = F.makeProvider(X.geom, X.source), by = {}, hts = {}; let none = 0;
  for (let iy = 0; iy < X.geom.n; iy++) for (let ix = 0; ix < X.geom.n; ix++) { const c = F.buildCell(X.geom, pr, X.source, 0, ix, iy);
    for (let i = 0; i < c.survivors; i++) { const x = c.center[0] + c.data[i * 8], z = c.center[2] + c.data[i * 8 + 2], k = X.source.classify(x, z).kind; by[k] = (by[k] || 0) + 1; (hts[k] = hts[k] || []).push(c.data[i * 8 + 3]); }
    for (let q = 0; q < c.tile.valid.length; q++) if (!c.tile.valid[q]) none++; }
  assert.ok(!by.water && !by.nodata, 'no trees in open water or where there is no data'); assert.ok(none > 0, 'the strip with no data is marked, not zeroed');
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length; assert.ok(by.openbog > 5 && by.treedbog > 50 && by.swamp > 100 && by.stand > 20000, JSON.stringify(by));
  assert.ok(mean(hts.openbog) < 4 && mean(hts.treedbog) < mean(hts.stand) * 0.7, 'bog trees are small'); assert.ok(mean(hts.stand) > 14 && mean(hts.stand) < 26, 'stands at their canopy height: ' + mean(hts.stand).toFixed(1));
  // Sparse on the open bog, thicker on the treed one, thickest in the stands (trees a hectare).
  const area = {}; for (let z = 5; z < X.size; z += 10) for (let x = 5; x < X.size; x += 10) { const k = X.source.classify(x, z).kind; area[k] = (area[k] || 0) + 0.01; }
  const den = (k) => by[k] / area[k]; assert.ok(den('openbog') < den('treedbog') * 0.3 && den('treedbog') < den('stand') * 0.75, [den('openbog'), den('treedbog'), den('stand')].map(Math.round).join(' < '));
  // A stand's first two species are what its texels name.
  const t = pr.tile(0, 0, 0), d = F.decodeTexel(t.data, 0); assert.ok(d.a !== d.b && d.density > 0.3);
});

test('coarser tiles keep cover, colour and how much of them has data', () => {
  const X = F.acadianFixture(), pr = F.makeProvider(X.geom, X.source), whole = pr.coarse(0, 0, 0, 12, 16); let lakeLike = 0, forest = 0, partial = 0;
  for (let q = 0; q < 256; q++) { if (whole.valid[q] && whole.cover[q] < 40) lakeLike++; if (whole.cover[q] > 150) forest++; if (whole.valid[q] > 0 && whole.valid[q] < 255) partial++; }
  assert.ok(lakeLike >= 4 && forest > 120, 'the lake and bog are still clearings at 144 m a texel: ' + lakeLike + ', ' + forest); { const w8 = pr.coarse(0, 0, 0, 12, 8); partial = [...w8.valid].filter((v) => v > 0 && v < 255).length; } assert.ok(partial >= 1, 'a texel half without data says so');
  const kids = [[0, 0], [6, 0], [0, 6], [6, 6]].map(([x, y]) => pr.coarse(0, x, y, 6, 16)), up = F.aggregate(kids), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  assert.strictEqual(up.span, 12); assert.ok(Math.abs(mean([...up.cover]) - mean([...whole.cover])) < 12, 'aggregated cover agrees with cover sampled at that scale');
});

test('the canopy\'s far colour follows the stands: darker where conifers lead, the same each time, none where no forest grows', () => {
  assert.strictEqual(source.canopy([0, 0, 1], 'desert'), null);
  let lo = 9, hi = 0, sum = 0, n = 0;
  for (let i = 0; i < 400; i++) { const a = i * 2.399963, y = 1 - (i + 0.5) / 200, r = Math.sqrt(1 - y * y), u = [Math.cos(a) * r, y, Math.sin(a) * r], m = source.canopy(u, 'temperate'), again = source.canopy(u, 'temperate');
    assert.deepStrictEqual(m, again); assert.ok(m[0] <= m[2] + 0.16 && m[0] > 0.5 && m[0] < 1.5); lo = Math.min(lo, m[1]); hi = Math.max(hi, m[1]); sum += m[1]; n++;
    if (m[0] < m[2] - 0.02) assert.ok(m[1] < 1.08); } // redder light taken out more than blue: a conifer stand, and not a bright one
  assert.ok(hi - lo > 0.08, 'stands differ'); assert.ok(Math.abs(sum / n - 1) < 0.08, 'and the biome keeps its colour on the whole');
});

test('planet source: a tree in strange country carries its hue in its brightness, and no other does', () => {
  const PL = require('../planet.js'), w = PL.make({ seed: 42 }), src = F.planetSource(PL, w); let odd = 0, plain = 0;
  for (let i = 0; i < 3000; i++) { const a = i * 2.399963, y = 1 - (i + 0.5) / 1500, r = Math.sqrt(1 - y * y), u = [Math.cos(a) * r, y, Math.sin(a) * r], g = src.ground(0, 0, 0, { up: u, p: u }); if (!g.ok) continue;
    const hue = PL.BIOMES[w.biome(u[0], u[1], u[2], g.e, 0)].hue || 0; assert.equal(g.hue, hue); if (hue) odd++; else plain++; }
  assert.ok(odd > 0 && plain > odd);
});
