/* node --test test/hydro.test.js — a city's streams, ponds and lakes (cityhydro.js, 4.7): water never runs uphill, a lake is level and spills
 * where its rim is lowest, every stream ends in a lake or the sea, nothing is built in water, no street or wall is moved, and the same seed
 * gives the same water. Then that the explorer's ground (islandtravel.js, islandrock.js) cuts and fills them as they were worked out. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const G = '../games/pigeoncity/', I = require('../island.js'), C = require('../city.js'), W = require(G + 'world.js'), HY = require('../cityhydro.js'), T = require('../islandtravel.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

/** The story's city as the game has it before its water is laid, and after. */
let made = null;
function city() {
  if (made) return made; const p = W.params(I, C), g = I.generate(p); W.surround(g, I); W.shape(g, I);
  const before = { H: g.H.slice(), print: W.print(g), rings: JSON.stringify(g.buildings.slice(0, 200).map((b) => b.rings[0])) }, keep = [{ x: 960, z: 150, r: 60 }], hy = HY.lay(g, { seed: 140, keep, names: I.names });
  return (made = { g, p, hy, before, keep });
}
const cellOf = (g, x, z) => Math.round((z + g.span / 2) / g.cell) * g.n + Math.round((x + g.span / 2) / g.cell);
/** Whether a reach's point is one where the water must lie below its banks: not in the lake it leaves, nor where it has come down to the water it ends in. */
const inBanks = (R, i, lakes) => i > 0 && i < R.x.length - 1 && !(R.from.lake && R.s[i] < 9) && R.lev[i] > (R.to.lake ? lakes.get(R.to.lake).level : R.to.water ? R.to.level : R.to.sea ? 0 : -Infinity) + 1e-4;
const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

test('the flood fills every hollow to its rim, and water runs down the filled ground to the sea', () => {
  // A cone island with a crater in it, and a notch in the crater's rim.
  const n = 65, cell = 4, S = new Float32Array(n * n), out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i - 32, z = j - 32, d = Math.hypot(x, z), k = j * n + i; let h = 30 - d; if (d < 8) h = 14 + d; if (z === 0 && x > 0 && d < 12) h = Math.min(h, 19); S[k] = h; if (h <= 0) out[k] = 1; }
  const { filled, parent, order } = HY.flood(S, n, out), { next, area } = HY.route(filled, parent, order, n, cell, out); let land = 0, drained = 0;
  for (let k = 0; k < n * n; k++) { assert.ok(filled[k] >= S[k]); if (out[k]) continue; land++; assert.ok(next[k] >= 0, 'every cell of land passes its water on'); assert.ok(filled[next[k]] <= filled[k], 'never up'); if (out[next[k]]) drained += area[k]; }
  const mid = 32 * n + 32; assert.ok(Math.abs(filled[mid] - 19) < 1e-4, 'the crater fills to the notch: ' + filled[mid]); assert.ok(S[mid] < 15);
  for (let k = 0, steps = 0, q = mid; !out[q]; q = next[q]) assert.ok(++steps < n * n, 'the way out of the crater ends at the sea');
  assert.ok(Math.abs(drained - land * cell * cell) < 1, 'all the land drains to the sea: ' + drained + ' of ' + land * cell * cell);
  assert.equal(new Set(order).size, n * n);
});

test('the city keeps its streets, its buildings and the ground under them', () => {
  const { g, hy, before } = city(); assert.equal(W.print(g), before.print); assert.equal(W.print(g), W.STORY.print); assert.equal(JSON.stringify(g.buildings.slice(0, 200).map((b) => b.rings[0])), before.rings);
  let dug = 0; const { n, cell, span, H } = g, near = new Uint8Array(n * n), mark = (x, z, r) => { const m = Math.ceil(r / cell); const ci = Math.round((x + span / 2) / cell), cj = Math.round((z + span / 2) / cell); for (let j = cj - m; j <= cj + m; j++) for (let i = ci - m; i <= ci + m; i++) if (i >= 0 && j >= 0 && i < n && j < n && Math.hypot(i * cell - span / 2 - x, j * cell - span / 2 - z) <= r) near[j * n + i] = 1; };
  for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], m = Math.ceil(Math.hypot(bx - ax, bz - az) / 3); for (let t = 0; t <= m; t++) mark(ax + (bx - ax) * t / m, az + (bz - az) * t / m, r.half + 5); }
  for (const b of g.buildings) for (const q of b.rings[0]) mark(q[0], q[1], 5);
  for (let k = 0; k < n * n; k++) { if (H[k] !== before.H[k]) { dug++; assert.ok(H[k] < before.H[k], 'ground is only dug, for a pond'); assert.ok(!near[k], 'and not by a street or a wall'); } }
  assert.ok(dug > 100 && dug < n * n * .01, dug + ' cells dug'); assert.ok(hy.ponds.length >= 4, hy.ponds.length + ' ponds');
});

test('a lake is level, deep in the middle and shallow at its edge, and spills where its rim is lowest', () => {
  const { g, hy } = city(), { n, H, lake, sea } = g; assert.ok(hy.lakes.length >= 4);
  for (const L of hy.lakes) {
    assert.ok(L.level > .4 && L.cells >= 3 && L.depth > .5 && L.depth < 3, JSON.stringify(L)); const k0 = cellOf(g, L.x, L.z); assert.equal(hy.lakeAt(L.x, L.z), L, 'its middle is in it');
    // All of it, from its middle: one level, and no cell beside it that is lower and dry (it would have run out there).
    const seen = new Set([k0]), Q = [k0]; let shallow = 0, rim = Infinity; while (Q.length) { const k = Q.pop(); assert.equal(lake[k], Math.fround(L.level), 'level'); assert.ok(!sea[k]); if (L.level - H[k] < .55) shallow++;
      for (const d of [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1]) { const r = k + d; if (seen.has(r)) continue; if (hy.lakeAt((r % n) * g.cell - g.span / 2, Math.floor(r / n) * g.cell - g.span / 2) === L) { seen.add(r); Q.push(r); } else rim = Math.min(rim, H[r]); } }
    assert.equal(seen.size, L.cells); assert.ok(shallow >= 3, 'a shallow margin: ' + shallow + ' of ' + L.cells); assert.ok(Math.abs(rim - L.level) < .13, 'it stands at its rim: ' + rim + ' / ' + L.level);
    if (L.outlet) { assert.equal(hy.lakeAt(L.outlet.x, L.outlet.z), L); const r = g.next[cellOf(g, L.outlet.x, L.outlet.z)]; assert.ok(H[r] <= L.level + .01, 'the outlet runs out over the rim'); }
  }
  assert.ok(hy.lakes.some((L) => L.outlet && hy.reaches.some((R) => R.from.lake === L.id)), 'a lake with a stream out of it');
});

test('a stream never runs uphill, widens downstream, and ends in a lake or the sea', () => {
  const { g, hy } = city(), lakes = new Map(hy.lakes.map((L) => [L.id, L])); assert.ok(hy.reaches.length >= 8); assert.ok(hy.stats.open > 2000, hy.stats.open + ' m of open stream'); let pools = 0, riffles = 0;
  for (const R of hy.reaches) {
    const m = R.x.length; assert.ok(m >= 2 && R.len > 0);
    for (let i = 1; i < m; i++) { assert.ok(R.lev[i] <= R.lev[i - 1] + 1e-5, 'reach ' + R.id + ' rises at ' + i + ': ' + R.lev[i - 1] + ' → ' + R.lev[i]); assert.ok(R.area[i] >= R.area[i - 1] && R.half[i] >= R.half[i - 1], 'it does not narrow'); assert.ok(R.s[i] > R.s[i - 1]); }
    for (let i = 0; i < m; i++) { if (R.open[i] > 0 && inBanks(R, i, lakes)) assert.ok(R.lev[i] <= R.bank[i] - .1, 'the water lies in its banks: ' + R.lev[i] + ' / ' + R.bank[i]); assert.ok(R.fill[i] >= .09 && R.fill[i] <= .47); if (R.riffle[i] === 0) pools++; else riffles++; }
    // A pool is level.
    for (let i = 1; i < m; i++) if (R.riffle[i] === 0 && R.riffle[i - 1] === 0 && R.fill[i] > .12 && R.fill[i - 1] > .12) assert.ok(Math.abs(R.lev[i] - R.lev[i - 1]) < 1e-4, 'a pool is level');
    const end = R.lev[m - 1]; if (R.to.lake) assert.ok(Math.abs(end - lakes.get(R.to.lake).level) < 1e-4, 'it ends at the lake\'s level'); else if (R.to.sea) { const k = cellOf(g, R.x[m - 1], R.z[m - 1]); assert.ok(g.sea[k] || g.H[k] < 1.5, 'it ends at the shore'); assert.ok(end >= 0 && end < 1.5); } else { const t = hy.reaches[R.to.reach]; assert.ok(t, 'it joins another'); assert.ok(Math.abs(t.lev[0] - end) < 1e-4, 'at its level'); assert.ok(Math.hypot(t.x[0] - R.x[m - 1], t.z[0] - R.z[m - 1]) < .01, 'where it begins'); assert.ok(t.half[0] >= R.half[m - 1] - 1e-4); assert.ok(t.order > R.order); }
    if (R.from.lake) assert.ok(Math.abs(R.lev[0] - lakes.get(R.from.lake).level) < 1e-4);
    let q = R, hops = 0; while (q.to.reach !== undefined) { q = hy.reaches[q.to.reach]; assert.ok(++hops < 200); } assert.ok(q.to.sea || q.to.lake || q.to.water);
  }
  assert.ok(pools > 50 && riffles > 50, pools + ' / ' + riffles);
  // The cells it is heard at lie on it, in the open.
  assert.ok(g.streams.length > 100); for (const k of g.streams) { assert.ok(g.next[k] >= 0 && !g.sea[k]); }
});

test('its levels follow the ground as it is drawn, and still never rise', () => {
  const { g, hy } = city(), { n, span, cell, H } = g, lakes = new Map(hy.lakes.map((L) => [L.id, L])), bumpy = (x, z) => { const i = Math.min(n - 1.001, Math.max(0, (x + span / 2) / cell)), j = Math.min(n - 1.001, Math.max(0, (z + span / 2) / cell)), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * n + a; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v + .7 * Math.sin(x / 9) * Math.cos(z / 7); };
  const was = hy.reaches.map((R) => R.lev.slice()), flat = (x, z) => bumpy(x, z) - .7 * Math.sin(x / 9) * Math.cos(z / 7); HY.profile(hy, flat); for (const R of hy.reaches) assert.deepEqual(R.lev, was[R.id], 'the same ground, the same levels'); let moved = 0; HY.profile(hy, bumpy);
  try {
  for (const R of hy.reaches) for (let i = 1; i < R.x.length; i++) { assert.ok(R.lev[i] <= R.lev[i - 1] + 1e-5); if (Math.abs(R.lev[i] - was[R.id][i]) > .05) moved++; if (R.open[i] > 0 && inBanks(R, i, lakes)) assert.ok(R.lev[i] <= R.bank[i] - .1, R.lev[i] + ' / ' + R.bank[i]); }
  assert.ok(moved > 100);
  } finally { HY.profile(hy, flat); }
});

test('nothing is built in water, and a stream is in a pipe where a building stands over it', () => {
  const { g, hy, keep } = city(), bins = new Map(), key = (x, z) => Math.floor(x / 40) + '/' + Math.floor(z / 40);
  for (const b of g.buildings) { const k = cellOf(g, b.x, b.z); assert.ok(!(g.lake[k] > g.H[k]), 'a building in a pond'); for (const q of b.rings[0]) assert.ok(!hy.lakeAt(q[0], q[1]), 'a wall in a pond'); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const id = key(b.x + i * 40, b.z + j * 40); if (!bins.has(id)) bins.set(id, []); bins.get(id).push(b); } }
  for (const r of g.roads) for (const q of r.line) assert.ok(!hy.lakeAt(q[0], q[1]), 'a street in a pond');
  let piped = 0; for (const R of hy.reaches) for (let i = 0; i < R.x.length; i++) { const inside = (bins.get(key(R.x[i], R.z[i])) || []).some((b) => inRing(b.rings[0], R.x[i], R.z[i])); if (inside) piped++; if (R.open[i] > 0) { assert.ok(!inside, 'an open stream through a house'); for (const q of keep) assert.ok(Math.hypot(R.x[i] - q.x, R.z[i] - q.z) > q.r, 'or through a kept place'); } }
  assert.ok(hy.stats.piped > 500);
  for (const L of hy.lakes) for (const q of keep) assert.ok(Math.hypot(L.x - q.x, L.z - q.z) > q.r + L.r);
});

test('the same seed gives the same water, another seed other ponds', () => {
  const { g, before, hy } = city(), again = (seed) => { const h = { ...g, H: before.H.slice(), lake: new Float32Array(g.n * g.n), lakeArea: new Float32Array(g.n * g.n), biome: g.biome.slice(), hydro: null }; return HY.lay(h, { seed, keep: [{ x: 960, z: 150, r: 60 }], names: I.names }); };
  const sum = (h) => h.reaches.map((R) => R.id + ':' + R.x.length + ':' + Math.round(R.x[R.x.length >> 1] * 100) + ':' + Math.round(R.lev[R.x.length >> 1] * 1000)).join(' ') + ' | ' + h.lakes.map((L) => [L.level, L.cells, Math.round(L.x), Math.round(L.z)].join('/')).join(' ');
  const a = again(140); assert.equal(sum(a), sum(hy)); assert.notEqual(sum(again(141)).split(' | ')[1], sum(hy).split(' | ')[1]);
});

test('a city made with a river keeps it, and its streams end in it', () => {
  const city = C.normalize2({ ...C.preset('harbour', {}), setting: 'valley', pop: 6000 }), g = I.generate({ seed: 77, size: 1000, relief: 50, forest: 55, island: I.settings({ ...I.NEW, auto: true, city }) }), river = g.lake.slice(), roads = g.roads.length;
  const hy = HY.lay(g, { seed: 5, names: I.names }); let kept = 0, into = 0; for (let k = 0; k < river.length; k++) if (river[k]) { assert.equal(g.lake[k], river[k]); kept++; } assert.ok(kept > 100, 'there is a river'); assert.equal(g.roads.length, roads);
  for (const R of hy.reaches) { for (let i = 1; i < R.x.length; i++) assert.ok(R.lev[i] <= R.lev[i - 1] + 1e-5); if (R.to.water) { into++; assert.ok(Math.abs(R.lev[R.x.length - 1] - R.to.level) < 1e-4 || R.lev[R.x.length - 1] >= R.to.level); } } assert.ok(into > 0, 'streams reach the river');
});

test('the ground is cut for a stream and filled for a pond as they were worked out', () => {
  const { g, p, hy } = city(), s = T.surface(g, p), a = {}; assert.equal(s.hydro, hy);
  // In a pond: its level, and deep. At its edge: shallow, then dry, within a few metres.
  for (const L of hy.lakes.slice(0, 4)) { s.sample(L.x, L.z, a); assert.ok(Math.abs(a.water - L.level) < 1e-3 && a.depth > .4 && a.lake, 'the middle of a pond is water'); let shore = null; for (let d = 0; d < L.r * 1.6 + 20; d += .5) { s.sample(L.x + d, L.z, a); if (a.depth <= 0) { shore = d; break; } assert.ok(Math.abs(a.water - L.level) < 1e-3, 'level all the way'); } assert.ok(shore > 2, 'a shore'); s.sample(L.x + shore - 1.5, L.z, a); assert.ok(a.depth > 0 && a.depth < .6, 'shallow at the edge: ' + a.depth); }
  // On an open stretch well away from a street: a bed below both banks, water in it at the reach's level, not deeper than one can wade.
  let cut = 0, culvert = 0, levels = 0;
  for (const R of hy.reaches) for (let i = 3; i < R.x.length - 3; i += 2) {
    if (R.open[i] < 1 || R.open[i - 1] < 1 || R.open[i + 1] < 1) continue; s.sample(R.x[i], R.z[i], a); const dx = R.x[i + 1] - R.x[i - 1], dz = R.z[i + 1] - R.z[i - 1], l = Math.hypot(dx, dz), h0 = s.height(R.x[i], R.z[i]);
    if (a.road < 1) { if (a.road < -.5) { culvert++; assert.ok(a.depth <= 0 && a.y >= h0 - .01, 'a street over a stream is dry and whole'); } continue; }
    if (a.road < 6 || a.lake || h0 < 1.5 || !a.cut) continue; cut++; assert.ok(a.depth > .05 && a.depth <= .5, 'wadeable: ' + a.depth); assert.ok(a.ground < h0 - .2, 'a bed below the land'); assert.ok(a.flow, 'it runs');
    if (Math.abs(a.water - R.lev[i]) < .12) levels++; const b = s.sample(R.x[i] - dz / l * (R.half[i] + 5.5), R.z[i] + dx / l * (R.half[i] + 5.5), {}); if (!b.cut && !b.lake) assert.ok(b.depth <= 0, 'dry beyond the bank');
  }
  assert.ok(cut > 150, cut + ' places in the bed'); assert.ok(levels > cut * .8, levels + ' of ' + cut + ' at the level of the reach'); assert.ok(culvert > 3, culvert + ' culverts');
  // The mesh says which way it runs: marks under 0 only at running water, with a direction.
  const R = hy.reaches.filter((q) => q.len > 150).sort((x, y) => y.len - x.len)[0]; let i = R.x.length >> 1; while (i < R.x.length - 4 && !(R.open[i] >= 1 && s.sample(R.x[i], R.z[i], a).cut && a.road > 6)) i++;
  const N = 24, w = 32, m = T.mesh({ x: R.x[i] - w / 2, z: R.z[i] - w / 2, w }, s), S = T.STRIDE; let run = 0, still = 0; for (let k = 0; k < (N + 1) * (N + 1); k++) { const z = m.vertices ? m.vertices[k * S + T.PROP_STRIDE + 7] : m[k * S + T.PROP_STRIDE + 7], x = (m.vertices || m)[k * S + T.PROP_STRIDE + 5], y = (m.vertices || m)[k * S + T.PROP_STRIDE + 6]; if (z < 0) { run++; assert.ok(z >= -2 && Math.hypot(x, y) > .2 && Math.hypot(x, y) <= 1.01); } else still++; }
  assert.ok(run > 5 && still > run, run + ' / ' + still);
});

test('where a stream goes under a street there is a headwall at each end of the pipe', () => {
  const { g, hy } = city(), WK = require('../cityworks.js'), G = W.ground(g), Q = HY.culverts(hy, (x, z) => { const s = G.street(x, z); return s ? s.gap : 45; }); assert.ok(Q.length >= 8, Q.length + ' ends');
  for (const q of Q) { const R = hy.reaches[q.reach]; assert.ok(Math.abs(Math.hypot(q.dx, q.dz) - 1) < 1e-6); if (q.portal) continue; const s = G.street(q.x, q.z); assert.ok(Math.abs(s.gap - 3.5) < .6, 'at the back of the sidewalk: ' + s.gap); assert.ok(G.street(q.x + q.dx * 3, q.z + q.dz * 3).gap > s.gap, 'its mouth looks away from the street'); assert.ok(R.open[q.i] > .5); }
  const M = WK.maker().on((x, z) => 9); HY.headwall(M, hy, Q[0]); assert.ok(M.mesh() && M.V.length > 13 * 40, 'a shape: ' + M.V.length); assert.ok(M.I.length / 3 < 200, 'a small one');
  for (let i = 0; i < M.V.length; i += 13) { assert.ok(Math.hypot(M.V[i] - Q[0].x, M.V[i + 2] - Q[0].z) < 6); assert.ok(Number.isFinite(M.V[i + 1])); }
});

test('the game lays the water last, keeps it out of old saved games, and the page has the script', () => {
  const play = read('games/pigeoncity/play.js'), page = read('games/pigeoncity/index.html'), sw = read('sw.js');
  assert.ok(/infra\(place\); winds\(place\); waters\(place, !game \|\| !!game\.water\)/.test(play)); assert.ok(/water: !!g\.hydro/.test(play)); assert.ok(page.indexOf('cityhydro.js') > 0 && page.indexOf('cityhydro.js') < page.indexOf('islandtravel.js')); assert.ok(sw.includes("'./cityhydro.js'"));
  assert.ok(/g\.hydro/.test(read('games/pigeoncity/atlas.js')), 'the map shows it'); assert.ok(/flowK/.test(read('islandflight.js')), 'and it is drawn running');
});

test('(4.7.2) a stream is cut down to go under a street: the crown of its pipe lies under the road, and the water still never climbs', () => {
  const { g, p, hy } = city(), s = T.surface(g, p), G = W.ground(g), Q = HY.culverts(hy, (x, z) => { const t = G.street(x, z); return t ? t.gap : 45; }); assert.ok(Q.length >= 8);
  for (const q of Q) { if (q.portal) continue; const R = hy.reaches[q.reach], f = (A) => A[q.i - 1] + (A[q.i] - A[q.i - 1]) * q.t, r = Math.min(.85, Math.max(.42, .3 + .42 * f(R.half))), road = s.height(q.x - q.dx * 2.5, q.z - q.dz * 2.5);
    assert.ok(road - f(R.lev) > 2 * r - f(R.fill) + .1, 'the road ' + (road - f(R.lev)).toFixed(2) + ' m over the water, the pipe ' + (2 * r).toFixed(2)); }
  for (const R of hy.reaches) for (let i = 1; i < R.lev.length; i++) assert.ok(R.lev[i] <= R.lev[i - 1] + 1e-4);
  assert.ok(HY.ENTRENCH(.6) > 1 && HY.ENTRENCH(3) < 2); assert.ok(read('islandtravel.js').includes('HY.profile(g.hydro,world.height,gapTo)'));
});

test('(4.7.2) no stream ends at nothing: every reach comes to the sea, open or in a pipe, and wherever the open water stops or starts there is a mouth', () => {
  const { g, hy } = city(), G = W.ground(g), Q = HY.culverts(hy, (x, z) => { const t = G.street(x, z); return t ? t.gap : 45; }), out = new Map(); for (const R of hy.reaches) if (R.from.lake) out.set(R.from.lake, R);
  for (const R of hy.reaches) { let c = R, n = 0; while (c && n++ < 200 && !(c.to.sea || c.to.water)) c = c.to.reach !== undefined ? hy.reaches[c.to.reach] : c.to.lake ? out.get(c.to.lake) : null; assert.ok(c && n < 200, 'reach ' + R.id + ' is lost'); }
  let ends = 0; for (const R of hy.reaches) for (let i = 1; i < R.x.length; i++) { if ((R.open[i] > .5) === (R.open[i - 1] > .5)) continue; ends++; assert.ok(Q.some((q) => Math.hypot(q.x - R.x[i], q.z - R.z[i]) < 12), 'a mouth where reach ' + R.id + ' goes under at ' + i); }
  assert.ok(ends > 10 && Q.some((q) => q.portal)); const A = read('games/pigeoncity/atlas.js'); assert.ok(A.includes('c.stroke(Q.pipe)'), 'the map shows where it runs under the town');
});
