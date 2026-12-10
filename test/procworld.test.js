const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), P = require('../procworld.js');
const forms = Object.keys(P.LANDFORMS);
test('settings are made whole, and survive the terrain source id', () => {
  const p = P.normalize({ seed: '42.4', size: 99999, landform: 'nowhere', relief: 9, water: -7, forest: 'x' });
  assert.deepStrictEqual(p, { seed: 42, size: P.LIMITS.max, landform: 'hills', relief: 2, water: -1, forest: 'mixed' });
  for (const lf of forms) { const q = P.normalize({ seed: 77, size: 500, landform: lf, relief: 1.35, water: -0.3, forest: 'conifer' }), id = P.sourceId(q); assert.ok(P.isProc(id)); assert.deepStrictEqual(P.parseSource(id, 500), q); }
  assert.strictEqual(P.parseSource('demo', 500), null); assert.strictEqual(P.parseSource('proc:mars:1:1:0:mixed', 500), null); assert.ok(!P.isProc('imported'));
});
test('the same settings give the same world; another seed gives another', () => {
  const a = P.make({ seed: 5, landform: 'hills' }), b = P.make({ seed: 5, landform: 'hills' }), c = P.make({ seed: 6, landform: 'hills' }); let diff = 0;
  for (let k = 0; k < 200; k++) { const x = (k * 37) % 900 - 450, z = (k * 91) % 900 - 450; assert.strictEqual(a.height(x, z), b.height(x, z)); diff += Math.abs(a.height(x, z) - c.height(x, z)); }
  assert.ok(diff / 200 > 2); assert.strictEqual(P.nameFor({ seed: 5, landform: 'lakes' }), P.nameFor({ seed: 5, landform: 'lakes' }));
});
test('the ground is finite, continuous and the same whatever the extent', () => {
  for (const lf of forms) for (const relief of [0.4, 1, 2]) {
    const w = P.make({ seed: 9, landform: lf, relief, size: 500 }), big = P.make({ seed: 9, landform: lf, relief, size: 4000 }); let worst = 0;
    for (let k = 0; k < 400; k++) { const x = (k * 53) % 3000 - 1500, z = (k * 131) % 3000 - 1500, h = w.height(x, z); assert.ok(Number.isFinite(h) && h > -100 && h < 1500, `${lf} ${h}`);
      assert.strictEqual(h, big.height(x, z)); worst = Math.max(worst, Math.abs(w.height(x + 1, z) - h)); assert.ok(w.surface(x, z) >= h); }
    assert.ok(worst < 2.5, `${lf} at relief ${relief}: a ${worst.toFixed(2)} m step in one metre`);
  }
});
test('water lies flat at the level, and the Water setting raises it', () => {
  for (const lf of forms) { const w = P.make({ seed: 3, landform: lf, size: 2000 }), F = P.LANDFORMS[lf];
    if (F.water == null) { assert.strictEqual(w.level, null); assert.ok(w.stream(500).length > 100); continue; }
    assert.strictEqual(w.stream(500), null); const hi = P.make({ seed: 3, landform: lf, size: 2000, water: 1 }); assert.ok(hi.level > w.level);
    let wet = 0; for (let k = 0; k < 2000; k++) { const x = (k * 71) % 2000 - 1000, z = (k * 113) % 2000 - 1000, h = w.height(x, z); if (h < w.level) { wet++; assert.strictEqual(w.surface(x, z), w.level); assert.ok(w.level - h <= F.depth + 1.5, 'the bed levels off'); } }
    assert.ok(wet > 0, lf + ' has water'); assert.ok(P.biomes(hi, 96).water > P.biomes(w, 96).water); }
});
test('every cell gets a biome paint.js knows, or is water', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'paint.js'), 'utf8'), known = new Set([...src.matchAll(/^\s{4}([a-z]+): \{ group: '/gm)].map((m) => m[1]));
  for (const id of Object.keys(P.BIOMES)) { assert.ok(known.has(id), id + ' is a biome of paint.js'); assert.ok(P.LABELS[id], id + ' has a label'); }
  for (const lf of forms) for (const size of [250, 4000]) {
    const w = P.make({ seed: 21, landform: lf, size }), B = P.biomes(w, 128); assert.strictEqual(B.grid.length, 128 * 128); assert.ok(B.brushes.length > 3 && B.brushes.length <= 250, `${lf}: ${B.brushes.length} brushes`);
    let water = 0; for (let k = 0; k < B.grid.length; k++) { const v = B.grid[k]; assert.ok(v <= B.brushes.length); if (!v) water++; }
    assert.ok(Math.abs(water / B.grid.length - B.water) < 1e-9); if (w.level == null) assert.strictEqual(water, 0);
    for (const b of B.brushes) { assert.ok(P.BIOMES[b.b]); assert.ok(b.d >= 0.05 && b.d <= 1 && Math.abs(b.d * 20 - Math.round(b.d * 20)) < 1e-9); assert.ok(['young', 'mature', 'old'].includes(b.a)); if (!P.BIOMES[b.b][1]) assert.strictEqual(b.a, 'mature'); }
    const sum = Object.values(B.share).reduce((s, v) => s + v, 0); assert.ok(Math.abs(sum + B.water - 1) < 1e-6);
  }
});
test('each landform grows what it is named for', () => {
  const share = (lf, seed, opt) => { const B = P.biomes(P.make({ seed, landform: lf, size: 2000, ...opt }), 128); return (...ids) => ids.reduce((s, id) => s + (B.share[id] || 0), 0); };
  for (const seed of [1, 2, 3]) {
    assert.ok(share('peatland', seed)('bog', 'fen', 'swamp', 'marsh', 'sedgemeadow') > 0.45, 'peatland is mostly wetland');
    assert.ok(share('highland', seed)('barren', 'lichen', 'outcrop', 'jackpine', 'sprucefir') > 0.5, 'highland is barrens and conifer');
    assert.ok(share('coast', seed)('sandbeach', 'gravelbeach', 'cobblebeach', 'saltmarsh', 'mudflat', 'dune', 'krummholz') > 0.03, 'the coast has a shore');
    assert.ok(share('valley', seed)('floodplain', 'meadow', 'pasture', 'sedgemeadow', 'wildflower', 'thicket') > 0.08, 'the valley has an intervale');
    assert.ok(share('hills', seed)('mixedwood', 'hardwood', 'sprucefir', 'hemlock', 'pine', 'redpine', 'birch') > 0.6, 'the hills are forest');
    assert.ok(share('lakes', seed)('marsh', 'fen', 'swamp', 'sedgemeadow', 'thicket', 'bog') > 0.03, 'lake country has wet margins');
    assert.ok(share('hills', seed, { forest: 'conifer' })('sprucefir') > share('hills', seed, { forest: 'hardwood' })('sprucefir'));
    assert.strictEqual(share('hills', seed)('saltmarsh', 'dune', 'krummholz', 'mudflat'), 0, 'no salt shore inland');
  }
});
test('the grid helper samples nodes, and pads a halo', () => {
  const g = P.grid((x, z) => x + 1000 * z, 5, 100), h = P.grid((x, z) => x + 1000 * z, 5, 100, 2);
  assert.strictEqual(g[0], -50 - 50000); assert.strictEqual(g[4], 50 - 50000); assert.strictEqual(g[24], 50 + 50000); assert.strictEqual(h.length, 81); assert.strictEqual(h[2 * 9 + 2], g[0]); assert.strictEqual(h[0], -100 - 100000);
  assert.strictEqual(P.nodesFor(100), 257); assert.strictEqual(P.nodesFor(1000), 1001); assert.strictEqual(P.nodesFor(4000), 1001); assert.strictEqual(P.cellFor(4000), 4); assert.strictEqual(P.cellFor(500), 1);
});
test('the preview is a full picture', () => { const r = P.preview(P.make({ seed: 8, landform: 'coast', size: 1000 }), 48); assert.strictEqual(r.rgba.length, 48 * 48 * 4); for (let k = 3; k < r.rgba.length; k += 4) assert.strictEqual(r.rgba[k], 255); });
