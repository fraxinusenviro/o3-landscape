/* The planet's geology (planetgeology.js): provinces and rock formations made from the planet's seed, and set by lithos.js
 * into the planet's true ground. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js'), PG = require('../planetgeology.js'), L = require('../lithos.js');

const world = PL.make({ seed: 42, roads: 1 }); world.setWater(world.hydroData());
const G = PG.of(world, PL);
const fib = (n) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; out.push([r * Math.cos(a), y, r * Math.sin(a)]); } return out; };

test('the geology is part of the world: made once, kept on it, and the same for the same seed', () => {
  assert.equal(PG.of(world, PL), G);
  const again = PL.make({ seed: 42, roads: 1 }); again.setWater(again.hydroData()); const G2 = PG.of(again, PL);
  for (const d of fib(40)) assert.equal(G2.provinceAt(d, null), G.provinceAt(d, null));
  const a = JSON.stringify(G.sitesIn(fib(900)[300], 100, 'k')), b = JSON.stringify(G2.sitesIn(fib(900)[300], 100, 'k')); assert.equal(a, b, 'a tile grows the same rock');
});

test('the provinces are broad regions, and the land leans them: lava is volcanic, red badlands red sandstone', () => {
  const seen = new Set(); let same = 0, n = 0; const pts = fib(600);
  for (const d of pts) { const p = G.provinceAt(d, null); seen.add(p); assert.ok(PG.PROVINCES[p], p); }
  assert.ok(seen.size >= 4, 'several provinces on one planet: ' + [...seen]);
  // Neighbours 50 m apart are almost always in the same province (a province spans kilometres).
  for (const d of pts.slice(0, 200)) { const fr = PL.frame(d), k = 50 / world.R, q = [d[0] + fr.e[0] * k, d[1] + fr.e[1] * k, d[2] + fr.e[2] * k]; n++; if (G.provinceAt(d, null) === G.provinceAt(q, null)) same++; }
  assert.ok(same / n > 0.95, 'provinces are regions: ' + same + '/' + n);
  let volc = 0, red = 0; for (const d of pts.slice(0, 120)) { if (G.provinceAt(d, 'volcanic') === 'volcanic') volc++; if (G.provinceAt(d, 'badlands') === 'redbeds') red++; }
  assert.ok(volc > 100 && red > 100, 'volcanic ' + volc + ', redbeds ' + red);
});

test('rock shows on cliffs and knolls of dry land, more in bare country, never in water, on a beach or on a road', () => {
  let n = 0, bare = 0; const kinds = new Set(), wq = [0, 0, 0, 0];
  for (const [i, d] of fib(1500).entries()) for (const s of G.sitesIn(d, 100, 'f' + i)) {
    n++; kinds.add(s.kind); assert.ok(!world.water(s.dir[0], s.dir[1], s.dir[2], 2, wq), 'not in water'); assert.ok(s.ground >= 2, 'on land: ' + s.ground);
    const g = G.ground(s.dir, 8), b = world.biome(s.dir[0], s.dir[1], s.dir[2], g.e, g.slope, 2); assert.notEqual(b, 'beach'); if (PG.SHOWS[b] >= 0.5) bare++;
    if (world.roads) { const q = world.roads.ask(s.dir[0], s.dir[1], s.dir[2]); assert.ok(q.d >= q.w / 2 + 12, 'off the road'); }
    assert.ok(PG.PROVINCES[s.province].cliff.concat(PG.PROVINCES[s.province].knoll).includes(s.preset), 'a preset of its province');
    assert.ok(s.height >= 1.5 && s.height <= 6 && s.length >= 3.5 && s.length <= 30, 'sized to the place');
  }
  assert.ok(n > 20, 'rock shows somewhere: ' + n); assert.ok(kinds.has('cliff') && kinds.has('knoll')); assert.ok(bare / n > 0.4, 'mostly in bare country: ' + bare + '/' + n);
});

test('a formation is a LITHOS exposure set into the planet\'s true ground', () => {
  let site = null; for (const [i, d] of fib(1500).entries()) { const s = G.sitesIn(d, 100, 'f' + i); if (s.length) { site = s[0]; break; } } assert.ok(site);
  const half = Math.max(site.length, site.depth) * 0.85 + 12, hf = G.heightfield(site.dir, half, 33), hfT = G.heightfield(site.dir, half, 33, site.tilt), mid = hf.values[16 * 33 + 16];
  assert.ok(Math.abs(mid - world.elev(site.dir[0], site.dir[1], site.dir[2], 1)) < 0.05, 'the heightfield is the ground under the site');
  const corner = hf.values[0], fall = (half * half * 2) / (2 * world.R); assert.ok(Number.isFinite(corner) && fall > 0, 'the sphere falls away from the middle');
  const F = G.localFrame(site.dir, site.tilt), hT = hfT.values[16 * 33 + 16], P = F.o.map((o, c) => o + F.u[c] * hT), rP = Math.hypot(...P), q = P.map((x) => x / rP);
  assert.ok(Math.abs(rP - world.R - world.elev(q[0], q[1], q[2], 1)) < 0.1, 'along its tilted up, the frame meets the ground'); x = [F.e[1] * F.u[2] - F.e[2] * F.u[1], F.e[2] * F.u[0] - F.e[0] * F.u[2], F.e[0] * F.u[1] - F.e[1] * F.u[0]]; assert.ok(Math.abs(x[0] - F.s[0]) + Math.abs(x[1] - F.s[1]) + Math.abs(x[2] - F.s[2]) < 1e-9, 'right-handed: x × y = z');
  const ex = PG.exposures(site, L, hfT, { quality: 16 }); assert.ok(ex.length >= 1);
  for (const e of ex) { const a = L.generatePlanned(e, { heightfield: hfT }); assert.ok(a.stats.triangles > 500 && a.stats.triangles < 120000, 'triangles ' + a.stats.triangles);
    assert.equal(a.settings.rock, PG.PROVINCES[site.province].rock, 'the province\'s rock');
    let lo = Infinity; for (let i = 1; i < a.parts[0].p.length; i += 3) lo = Math.min(lo, a.parts[0].p[i] + a.origin[1]); assert.ok(lo < hT, 'its base is below the ground: ' + lo + ' < ' + hT); }
});
