/* node --test test/  — the ridges and pools of open peat (bogs.js), and the islands' own gullies and bogs (island.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const B = require('../bogs.js'), PL = require('../planet.js'), I = require('../island.js'), T = require('../islandtravel.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const at = (x, z, gx, gz, res = 1) => B.at(x, 0, z, 0, 1, 0, gx, 0, gz, { seed: 5, res }, [0, 0]).slice();
/** How much the map changes along x against along z, over a square of level or sloping peat. */
const grain = (gx, gz) => { let a = 0, b = 0; for (let j = 0; j < 60; j++) for (let i = 0; i < 60; i++) { const x = i * 3.1, z = j * 3.1, m = at(x, z, gx, gz)[1]; a += (at(x + 1, z, gx, gz)[1] - m) ** 2; b += (at(x, z + 1, gx, gz)[1] - m) ** 2; } return a / b; };

test('a maze on the level, strings across a slight fall, bands along a steeper one, and none on a slope', () => {
  const level = grain(0, 0), strings = grain(0.014, 0), bands = grain(0.027, 0);
  assert.ok(level > 0.6 && level < 1.7, 'no way of its own on the level: ' + level.toFixed(2)); assert.ok(strings > 2, 'it changes down the slope: ' + strings.toFixed(2)); assert.ok(bands < 0.6, 'it changes across the slope: ' + bands.toFixed(2));
  for (let k = 0; k < 50; k++) assert.deepEqual(at(k * 7, k * 3, 0.06, 0), [0, 0]);
});
test('ridges and pools of some decimetres, the same each time, and gone from a mesh too coarse to carry them', () => {
  let lo = 0, hi = 0, pools = 0; for (let k = 0; k < 4000; k++) { const [h, m] = at((k * 37) % 911, (k * 53) % 877, 0.004, 0.002); assert.ok(Number.isFinite(h) && m >= -1 && m <= 1); lo = Math.min(lo, h); hi = Math.max(hi, h); pools += m < -0.35; }
  assert.ok(lo < -0.12 && lo > -0.4 && hi > 0.1 && hi < 0.4, [lo, hi].join()); assert.ok(pools / 4000 > 0.2 && pools / 4000 < 0.6, 'pools ' + pools / 4000);
  assert.deepEqual(at(31, 17, 0, 0), at(31, 17, 0, 0)); assert.equal(Math.abs(at(31, 17, 0, 0, 40)[0]), 0);
});
test('a planet without the setting has no peat, and its ground and id are as they were', () => {
  const p = { seed: 42, radius: 10000, erosion: 60, gully: 60 }, a = PL.make(p), b = PL.make({ ...p, peat: 60 }); assert.ok(!PL.sourceId(a.p, 10, 10).includes(':w')); assert.ok(PL.sourceId(b.p, 10, 10).includes(':w60')); let peat = 0;
  for (let i = 0; i < 6000; i++) { const y = 1 - 2 * (i + 0.5) / 6000, s = Math.sqrt(1 - y * y), d = [s * Math.cos(i * 2.399963), y, s * Math.sin(i * 2.399963)], e = a.elev(...d, 2); assert.notEqual(a.biome(...d, e, 0, 2), 'peatland');
    const f = b.elev(...d, 2); if (b.biome(...d, f, 0, 2) === 'peatland') peat++; assert.ok(Math.abs(f - e) < 0.35); }
  assert.ok(peat > 20, 'open peat on it: ' + peat); assert.equal(PL.LANDED.peatland[0], 'bog');
});
test('an island: the settings go in its id only where they are set, and come back', () => {
  const o = I.settings({ erosion: 60, g: 2 }), n = I.settings({ ...o, gully: 45, peat: 80 }); assert.ok(!('gully' in o) && !('peat' in o)); assert.match(I.encode(n), /:u45:w80/); assert.deepEqual(I.decode(I.encode(n)), n);
  const city = I.settings({ city: { preset: 'harbour' }, g: 2, gully: 60 }); assert.deepEqual(I.decode(I.encode(city)), city);
});
test('an island’s gullies and bogs: cut in its slopes, clear of roads, buildings, streams and the sea', () => {
  const p = { seed: 7, size: 1000, relief: 1, forest: 'mixed', island: I.settings({ type: 'highlands', diameter: 4000, erosion: 60, g: 2 }) }, g = I.generate(p), q = { ...p, island: I.settings({ ...p.island, gully: 60, peat: 60 }) }, full = (r) => ({ ...r, size: g.span, island: { ...r.island, auto: false, x: 0, z: 0 } });
  const old = I.windowFor(g, full(p)), now = I.windowFor(g, full(q)); assert.equal(old.marks, null); let cut = 0, n = 0;
  for (let i = 0; i < 6000; i++) { const x = ((i * 0.754877) % 1 - 0.5) * 3800, z = ((i * 0.56984) % 1 - 0.5) * 3800, a = old.height(x, z), b = now.height(x, z); assert.ok(Number.isFinite(b)); if (a <= 1) assert.equal(a, b); else { n++; if (Math.abs(a - b) > 0.4) cut++; assert.ok(b > 0.5); } }
  assert.ok(cut / n > 0.1, 'cut ' + cut / n);
  for (const r of g.roads) for (const [x, z] of r.line) assert.ok(Math.abs(old.height(x, z) - now.height(x, z)) < 0.02); for (const b of g.buildings) assert.ok(Math.abs(old.height(b.x, b.z) - now.height(b.x, b.z)) < 0.02);
  // A tile and the one twice its size meet: moved all the way, its edge lies on the coarser one's.
  const s = T.surface(g, q), S = T.STRIDE, N = 24, a = T.mesh({ x: 0, z: 0, w: 256 }, s), big = T.mesh({ x: 0, z: 0, w: 512 }, s);
  for (let i = 0; i <= N; i += 2) assert.ok(Math.abs(a[i * S + 1] + a[i * S + T.PROP_STRIDE + 4] - big[i / 2 * S + 1]) < 1e-3);
});
test('loaded before what asks for it, in the page, the workers and the games, and kept offline', () => {
  for (const f of ['index.html', 'games/deadfall/index.html', 'games/pigeoncity/index.html']) { const h = read(f), i = h.indexOf('src="bogs.js"'); assert.ok(i > 0 && i < h.indexOf('src="island.js"'), f); }
  assert.match(read('planetworker.js'), /'bogs\.js', 'planet\.js'/); assert.match(read('islandworker.js'), /'gullies\.js','bogs\.js'/); assert.ok(read('sw.js').includes("'./bogs.js'"));
  const NK = require('../naturekit.js'), sw = read('sw.js'); for (const k of Object.keys(NK.SCANS)) { assert.ok(fs.existsSync(path.join(__dirname, '..', 'textures', 'ground_' + k + '_n.jpg')), k); assert.ok(sw.includes(`'./textures/ground_${k}_n.jpg'`), k + ' offline'); }
  const M = require('../midground.js').GLSL; for (const f of ['mgHeath', 'mgSand', 'mgPeat']) { assert.ok(M.includes(' ' + f + '('), f); for (const v of ['app.js', 'islandflight.js', 'planetview.js']) assert.ok(read(v).includes(f + '('), f + ' in ' + v); }
});
