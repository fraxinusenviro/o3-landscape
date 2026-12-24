/* The small planet's core (planet.js): its settings, ground, climate, tiles and the square cut from it. */
const test = require('node:test'), assert = require('node:assert/strict');
const PL = require('../planet.js'), PW = require('../procworld.js');

const fib = (n, f) => { for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; f(r * Math.cos(a), y, r * Math.sin(a), i); } };

test('settings are made whole, and a landed square\'s source id carries them and the spot', () => {
  const p = PL.normalize({ seed: '77', radius: 1, sea: 9, relief: 0.01, temp: 'x' });
  assert.deepEqual(p, { seed: 77, radius: PL.LIMITS.min, sea: 1, relief: 0.4, temp: 0, ridge: 0, sharp: 1, roads: 0, erosion: 0, gully: 0, peat: 0, open: 0, dens: 1, cover: 0, ...PL.GEO_DEFAULTS });
  assert.deepEqual(PL.normalize({}), { seed: 1, radius: 10000, sea: 0, relief: 1, temp: 0, ridge: 0, sharp: 1, roads: 0, erosion: 0, gully: 0, peat: 0, open: 0, dens: 1, cover: 0, ...PL.GEO_DEFAULTS });
  // Geology and water settings: only written into a source id when not as made, and read back.
  { const g = PL.normalize({ seed: 9, geo: 1, evolve: 1.25, volc: 1.6, rain: -0.4, perm: 1.8 }), gid = PL.sourceId(g, 1.5, -2.5); assert.match(gid, /:g1,0,0,1.25,0,1.6,1,1,-0.4,1.8:/); assert.deepEqual(PL.parseSource(gid).p, g); assert.equal(PL.paramKey(g), PL.paramKey({ seed: 9 }), 'the edits are kept whatever the geology'); }
  const q = PL.normalize({ seed: 4242, radius: 25000, sea: -0.3, relief: 1.25, temp: 0.4 }), id = PL.sourceId(q, -12.34567, 123.45678);
  assert.equal(id, 'planet:4242:25000:-0.3:1.25:0.4:-12.34567:123.45678'); assert.ok(PL.isPlanet(id)); assert.ok(!PL.isPlanet('proc:hills:1:1:0:mixed'));
  assert.deepEqual(PL.parseSource(id), { p: q, lat: -12.34567, lon: 123.45678 }); assert.equal(PL.parseSource('proc:hills:1:1:0:mixed'), null);
  assert.equal(PL.nameFor(q), PL.nameFor({ ...q })); assert.ok(PL.nameFor(q).length > 4);
  // The mountains' settings: written only when not as before (so older ids and stored edits keep their keys), read back.
  assert.equal(PL.paramKey(q), '4242:25000:-0.3:1.25:0.4');
  const r = PL.normalize({ ...q, ridge: 1, sharp: 1.6 }), id2 = PL.sourceId(r, 1.5, -2.25);
  assert.equal(id2, 'planet:4242:25000:-0.3:1.25:0.4:1:1.6:1.50000:-2.25000'); assert.deepEqual(PL.parseSource(id2), { p: r, lat: 1.5, lon: -2.25 });
  const s = PL.normalize({ ...q, ridge: -1 }); assert.deepEqual(PL.parseSource(PL.sourceId(s, -1, -1)), { p: s, lat: -1, lon: -1 }); assert.equal(PL.paramKey(s), '4242:25000:-0.3:1.25:0.4:-1:1');
  const t = PL.normalize({ ...q, roads: true }), id3 = PL.sourceId(t, 2, 3); assert.equal(id3, 'planet:4242:25000:-0.3:1.25:0.4:0:1:1:2.00000:3.00000'); assert.deepEqual(PL.parseSource(id3), { p: t, lat: 2, lon: 3 });
  assert.deepEqual(PL.normalize({ ridge: 7, sharp: 9 }).ridge, 1); assert.equal(PL.normalize({ sharp: 0.1 }).sharp, 0.5);
  // The land cover: written only when not as generated, read back with or without the mountains' settings; not in the key
  // that the hand edits are kept under (the ground is the same whatever grows on it).
  const v = PL.normalize({ ...q, open: 0.42, dens: 0.6, cover: 1 }), id4 = PL.sourceId(v, 0, 0); assert.equal(id4, 'planet:4242:25000:-0.3:1.25:0.4:v0.4,0.6,1:0.00000:0.00000');
  assert.deepEqual(PL.parseSource(id4), { p: v, lat: 0, lon: 0 }); assert.equal(PL.paramKey(v), PL.paramKey(q));
  const v2 = PL.normalize({ ...t, open: 1, dens: 9, cover: 5 }); assert.deepEqual([v2.open, v2.dens, v2.cover], [1, 1.75, 2]); assert.deepEqual(PL.parseSource(PL.sourceId(v2, 1, 1)), { p: v2, lat: 1, lon: 1 });
});

test('the mountains\' kind and sharpness shape the land, and as before they change nothing', () => {
  const base = { seed: 42, radius: 10000 }, a = PL.make(base), b = PL.make({ ...base, ridge: 0, sharp: 1 });
  const stat = (w) => { let n = 0, top = -1e9, hi = 0, sum = 0; fib(4000, (x, y, z) => { const e = w.elev(x, y, z, 30); if (e > 0) { n++; sum += e; top = Math.max(top, e); } }); return { n, top, mean: sum / n }; };
  fib(500, (x, y, z) => assert.equal(a.elev(x, y, z, 30), b.elev(x, y, z, 30)));
  const s0 = stat(a), sr = stat(PL.make({ ...base, ridge: 1 })), sl = stat(PL.make({ ...base, ridge: -1 })), ss = stat(PL.make({ ...base, sharp: 2 }));
  assert.ok(sr.mean > s0.mean, 'ranges: more mountain'); assert.ok(Math.abs(sl.mean - s0.mean) / s0.mean < 0.6, 'rolling: about as high overall');
  assert.ok(ss.mean < s0.mean, 'sharper: lower ground between the peaks');
});

test('the same settings give the same ground; another seed gives another', () => {
  const a = PL.make({ seed: 9 }), b = PL.make({ seed: 9 }), c = PL.make({ seed: 10 }); let differ = 0;
  fib(200, (x, y, z) => { assert.equal(a.elev(x, y, z, 2), b.elev(x, y, z, 2)); if (Math.abs(a.elev(x, y, z, 2) - c.elev(x, y, z, 2)) > 1) differ++; });
  assert.ok(differ > 100);
});

test('the ground is continuous, and coarse ground is the fine ground smoothed, not shifted', () => {
  const w = PL.make({ seed: 42 }); let worst = 0, sum = 0;
  fib(1500, (x, y, z) => {
    const h = w.elev(x, y, z, 0.5), l = Math.hypot(x + 2e-5, y, z - 1e-5), h2 = w.elev((x + 2e-5) / l, y / l, (z - 1e-5) / l, 0.5); // about 0.2 m away
    assert.ok(Math.abs(h - h2) < 1.5, 'a step in the ground'); const d = w.elev(x, y, z, 60) - h; worst = Math.max(worst, Math.abs(d)); sum += d;
  });
  assert.ok(worst < 8, 'coarse and fine ground within a few metres: ' + worst); assert.ok(Math.abs(sum / 1500) < 0.3, 'no shift between levels of detail');
});

test('the sea setting moves the share of land; relief and radius set the mountains', () => {
  const land = (sea) => PL.survey(PL.make({ seed: 42, sea }), 3000).land;
  const lo = land(-1), mid = land(0), hi = land(1); assert.ok(lo > mid + 0.15 && mid > hi + 0.15, [lo, mid, hi].join(' ')); assert.ok(mid > 0.2 && mid < 0.5); assert.ok(hi > 0.02);
  const top = (o) => PL.survey(PL.make({ seed: 42, ...o }), 3000).top;
  assert.ok(top({ relief: 2 }) > top({ relief: 1 }) * 1.5); assert.ok(top({ radius: 100000 }) > top({ radius: 10000 }) * 2); assert.ok(top({}) < PL.make({ seed: 42 }).peak * 1.5);
});

test('climate: ice at the poles, none on the equator\'s lowlands, and every biome is a known one', () => {
  const w = PL.make({ seed: 42 }), seen = new Set();
  fib(4000, (x, y, z) => { const e = w.elev(x, y, z, 50), id = w.biome(x, y, z, e, 0); assert.ok(PL.BIOMES[id], id); seen.add(id);
    if (Math.abs(y) > 0.995) assert.ok(id === 'ice' || id === 'seaice', 'the pole is ' + id); if (Math.abs(y) < 0.2 && e < w.peak * 0.3) assert.ok(id !== 'ice' && id !== 'seaice' && id !== 'tundra'); if (e <= 0) assert.ok(PL.BIOMES[id].sea || id === 'mangrove', id); });
  for (const id of ['ocean', 'ice', 'taiga', 'temperate', 'jungle', 'grassland', 'savanna', 'tundra']) assert.ok(seen.has(id), 'no ' + id);
  const cold = PL.survey(PL.make({ seed: 42, temp: -1 })).share, warm = PL.survey(PL.make({ seed: 42, temp: 1 })).share;
  assert.ok((cold.ice || 0) > (warm.ice || 0)); assert.ok((warm.jungle || 0) + (warm.savanna || 0) + (warm.desert || 0) > (cold.jungle || 0) + (cold.savanna || 0) + (cold.desert || 0));
  assert.ok(w.biome(1, 0, 0, 30, 50) === 'rock');
});

test('directions: latitude and longitude, the local frame, and the cube\'s faces all invert', () => {
  for (const [lat, lon] of [[0, 0], [45, 90], [-60, -135], [10, 179], [89, 20]]) { const d = PL.dirOf(lat, lon), ll = PL.latLon(d); assert.ok(Math.abs(ll[0] - lat) < 1e-9 && Math.abs(ll[1] - lon) < 1e-9); assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-12); }
  const f = PL.frame(PL.dirOf(30, 40)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  assert.ok(Math.abs(dot(f.e, f.n)) < 1e-12 && Math.abs(dot(f.e, f.u)) < 1e-12 && Math.abs(dot(f.n, f.u)) < 1e-12); assert.ok(f.n[1] > 0, 'north points north');
  const east = PL.dirOf(30, 40.01), here = PL.dirOf(30, 40); assert.ok(dot([east[0] - here[0], east[1] - here[1], east[2] - here[2]], f.e) > 0, 'east points east');
  assert.ok(Number.isFinite(PL.frame([0, 1, 0]).e[0]));
  const out = [0, 0, 0]; fib(600, (x, y, z) => { const [fc, u, v] = PL.dirFace(x, y, z); assert.ok(fc >= 0 && fc < 6 && Math.abs(u) <= 1 + 1e-9 && Math.abs(v) <= 1 + 1e-9); PL.faceDir(fc, u, v, out); assert.ok(Math.hypot(out[0] - x, out[1] - y, out[2] - z) < 1e-9); });
});

test('tiles: few and coarse from far off, fine underfoot, none beyond the horizon', () => {
  const w = PL.make({ seed: 42 }), R = w.R, top = PL.maxLevel(R, 48), far = PL.lodTiles(w, [0, 0, R * 4]), low = PL.lodTiles(w, [0, 0, R + 400]), foot = PL.lodTiles(w, [0, 0, R + 100], { agl: 1.7 });
  assert.ok(far.length >= 3 && far.length <= 12 && far.every((t) => t[1] === 0)); assert.ok(!far.some((t) => t[0] === 5), 'the far side is not drawn');
  assert.ok(PL.lodTiles(w, [0, 0, R * 4], { minLevel: 2 }).every((t) => t[1] === 2));
  assert.ok(low.length < 400 && foot.length < 500); assert.equal(Math.max(...foot.map((t) => t[1])), top); assert.ok(foot[0][1] === top && foot[0][4] < 60, 'the nearest tile is the finest');
  const cell = PL.tileEdge(R, top) / 48; assert.ok(cell >= 0.5 && cell < 1.5, 'cells underfoot about a metre: ' + cell);
  // Every direction in view is covered by exactly one tile.
  const key = (t) => t.slice(0, 4).join('/'), set = new Set(foot.map(key));
  for (const [lat, lon] of [[0, -90.0001], [0.3, -89.7], [-0.6, -90.4], [0.05, -90.02]]) { const d = PL.dirOf(lat, lon), [fc, u, v] = PL.dirFace(d[0], d[1], d[2]); let n = 0; for (let L = 0; L <= top; L++) { const m = 1 << L; if (set.has([fc, L, Math.min(m - 1, Math.floor((u + 1) / 2 * m)), Math.min(m - 1, Math.floor((v + 1) / 2 * m))].join('/'))) n++; } assert.equal(n, 1); }
});

test('a tile: its lattice, skirt and colours; neighbours meet along their edge', () => {
  const w = PL.make({ seed: 42 }), n = 16, g = n + 3, a = PL.buildTile(w, 4, 3, 3, 4, n), b = PL.buildTile(w, 4, 3, 4, 4, n), A = new Float32Array(a.data), B = new Float32Array(b.data);
  assert.equal(a.data.byteLength, g * g * PL.VERT_BYTES); assert.equal(PL.tileIndices(n).length, (g - 1) * (g - 1) * 6); assert.ok(Math.max(...PL.tileIndices(n)) === g * g - 1);
  for (let j = 1; j <= n + 1; j++) { const ka = (j * g + n + 1) * PL.VERT_BYTES / 4, kb = (j * g + 1) * PL.VERT_BYTES / 4; for (let c = 0; c < 3; c++) assert.ok(Math.abs(A[ka + c] + a.center[c] - (B[kb + c] + b.center[c])) < 0.02, 'a crack between neighbours'); assert.ok(Math.abs(A[ka + 3] - B[kb + 3]) < 1e-3); }
  // Vertices sit on the sphere at their height (the sea at 0); the skirt hangs below.
  const at = (i, j) => { const k = (j * g + i) * PL.VERT_BYTES / 4; return [A[k] + a.center[0], A[k + 1] + a.center[1], A[k + 2] + a.center[2], A[k + 3]]; };
  for (const [i, j] of [[1, 1], [5, 9], [n + 1, n + 1]]) { const v = at(i, j); assert.ok(Math.abs(Math.hypot(v[0], v[1], v[2]) - (w.R + Math.max(0, -v[3]))) < 0.05); }
  assert.ok(Math.hypot(...at(0, 5).slice(0, 3)) < Math.hypot(...at(1, 5).slice(0, 3)) - 1); assert.ok(a.radius > PL.tileEdge(w.R, 3) * 0.5 && a.radius < PL.tileEdge(w.R, 3) * 1.2); assert.ok(a.min <= a.max);
  const I8 = new Int8Array(a.data), k = (5 * g + 5) * PL.VERT_BYTES + 16; assert.ok(Math.abs(Math.hypot(I8[k], I8[k + 1], I8[k + 2]) - 127) < 3, 'a unit normal');
});

test('the square cut from the planet is a world the engine\'s biome layout takes', () => {
  const w = PL.make({ seed: 42 }); let spot = null;
  fib(400, (x, y, z) => { if (spot) return; const e = w.elev(x, y, z, 20), id = w.biome(x, y, z, e, 0); if (id === 'temperate' && e > 15) spot = PL.latLon([x, y, z]); });
  assert.ok(spot, 'a temperate forest somewhere'); const P = PL.patch(w, spot[0], spot[1], 500), d = PL.dirOf(spot[0], spot[1]);
  assert.ok(Math.abs(P.height(0, 0) - w.elev(d[0], d[1], d[2], 0.4)) < 1e-6); assert.ok(Math.abs(P.height(10, 10) - P.height(10.2, 10)) < 1.5);
  // A point 200 m east is 200 m away along the sphere, to the east.
  const q = P.dirAt(200, 0).slice(), ang = Math.acos(q[0] * d[0] + q[1] * d[1] + q[2] * d[2]); assert.ok(Math.abs(ang * w.R - 200) < 1e-6); assert.ok(PL.latLon(q)[1] > spot[1]); assert.ok(PL.latLon(P.dirAt(0, 200).slice())[0] < spot[0], 'z runs south');
  assert.deepEqual(P.planet, { p: w.p, lat: spot[0], lon: spot[1] }); assert.equal(P.p.size, 500); assert.ok(PW.FORESTS[P.p.forest]); assert.ok(P.level === 0 || P.level === null);
  const B = PW.biomes(P, 96); assert.equal(B.grid.length, 96 * 96); assert.ok(B.brushes.length > 1); for (const b of B.brushes) assert.ok(PW.BIOMES[b.b], b.b);
  const forest = ['sprucefir', 'mixedwood', 'hardwood', 'hemlock', 'pine', 'redpine', 'birch', 'floodplain', 'swamp'].reduce((s, k) => s + (B.share[k] || 0), 0); assert.ok(forest > 0.4, 'a forest square is mostly forest: ' + forest);
  // A square on the coast has the sea in it, flat at 0, with a levelled bed.
  let coast = null; fib(3000, (x, y, z) => { if (coast) return; const e = w.elev(x, y, z, 20); if (e > -3 && e < 0.5 && Math.abs(y) < 0.6) coast = PL.latLon([x, y, z]); });
  const C = PL.patch(w, coast[0], coast[1], 1000); assert.equal(C.level, 0); assert.equal(C.salt, true); let lowest = 0; for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { lowest = Math.min(lowest, C.height(i * 90, j * 90)); assert.ok(C.surface(i * 90, j * 90) >= 0); } assert.ok(lowest < 0 && lowest > -9.01);
});

test('the picture of the planet: a disc with air round it', () => {
  const pv = PL.preview(PL.make({ seed: 42 }), 64, 10, 30), a = (i, j) => pv.rgba[(j * 64 + i) * 4 + 3];
  assert.equal(pv.rgba.length, 64 * 64 * 4); assert.equal(a(32, 32), 255); assert.equal(a(0, 0), 0); assert.ok(pv.land >= 0 && pv.land <= 1); assert.ok(Object.keys(pv.share).length > 2);
});

test('edits: sculpting moves the ground and painting changes the biome, only where the brush reached', () => {
  const p = { seed: 42 }, plain = PL.make(p); let spot = null;
  fib(600, (x, y, z) => { if (spot) return; const e = plain.elev(x, y, z, 2); if (e > 30 && plain.biome(x, y, z, e, 0) === 'temperate') spot = [x, y, z]; });
  const fr = PL.frame(spot), off = (m) => { const a = m / plain.R, v = [spot[0] * Math.cos(a) + fr.e[0] * Math.sin(a), spot[1] * Math.cos(a) + fr.e[1] * Math.sin(a), spot[2] * Math.cos(a) + fr.e[2] * Math.sin(a)]; return v; };
  const w = PL.make(p, [{ t: 'sculpt', d: spot, r: 200, a: 40, m: 'add' }, { t: 'paint', d: spot, r: 300, b: 'desert' }]);
  const e0 = plain.elev(...spot, 1); assert.ok(Math.abs(w.elev(...spot, 1) - (e0 + 40)) < 1e-9); assert.equal(w.natural(...spot, 1), e0);
  const half = off(100); assert.ok(Math.abs(w.elev(...half, 1) - plain.elev(...half, 1) - 20) < 0.5, 'half the rise halfway out');
  const out = off(201); assert.equal(w.elev(...out, 1), plain.elev(...out, 1)); const far = off(5000); assert.equal(w.elev(...far, 1), plain.elev(...far, 1));
  assert.equal(w.biome(...spot, w.elev(...spot, 1), 0), 'desert'); assert.equal(w.biome(...off(150), 50, 0), 'desert'); const beyond = off(420); assert.equal(w.biome(...beyond, 50, 0), plain.biome(...beyond, 50, 0));
  assert.equal(w.biome(...spot, -3, 0), plain.biome(...spot, -3, 0), 'the sea is not painted');
  // Flatten draws the ground to a level; a later stroke lies over an earlier one; clearing brings the planet back.
  w.setEdits([{ t: 'sculpt', d: spot, r: 150, a: 12, m: 'flat' }, { t: 'paint', d: spot, r: 100, b: 'desert' }, { t: 'paint', d: spot, r: 60, b: 'taiga' }]);
  assert.ok(Math.abs(w.elev(...spot, 1) - 12) < 1e-9); assert.equal(w.biome(...spot, 12, 0), 'taiga'); assert.equal(w.edits.length, 3);
  w.setEdits([]); assert.equal(w.elev(...spot, 1), e0); assert.equal(w.biome(...spot, e0, 0), 'temperate');
  // A tile and the landed square show them.
  w.setEdits([{ t: 'sculpt', d: spot, r: 400, a: 60, m: 'add' }]); const ll = PL.latLon(spot), P = PL.patch(w, ll[0], ll[1], 500), Q = PL.patch(plain, ll[0], ll[1], 500); assert.ok(Math.abs(P.height(0, 0) - Q.height(0, 0) - 60) < 1e-6);
  const [f, u, v] = PL.dirFace(...spot), L = 6, m = 1 << L, a = PL.buildTile(w, f, L, Math.floor((u + 1) / 2 * m), Math.floor((v + 1) / 2 * m), 16), b = PL.buildTile(plain, f, L, Math.floor((u + 1) / 2 * m), Math.floor((v + 1) / 2 * m), 16); assert.ok(a.max > b.max + 20);
});

test('every biome says what its ground is made of', () => {
  assert.equal(PL.GROUNDS.length, 8); for (const [id, B] of Object.entries(PL.BIOMES)) { assert.equal(B.ground.length, 8, id); assert.ok(Math.abs(B.ground.reduce((s, v) => s + v, 0) - 1) < 1e-9, id); }
});

test('biomes not of the north, and not of the Earth: found on planets, each with its ground and, where strange, its hue', () => {
  const seen = new Set();
  for (const seed of [42, 7, 908567]) { const w = PL.make({ seed }); fib(6000, (x, y, z) => { const e = w.elev(x, y, z, 50); if (e > 0) seen.add(w.biome(x, y, z, e, 0)); }); }
  for (const id of ['alpine', 'chaparral', 'cloudforest', 'badlands', 'volcanic', 'crimson', 'violet', 'azure']) assert.ok(seen.has(id), 'no ' + id);
  for (const id of ['crimson', 'violet', 'azure', 'gold']) assert.ok(PL.BIOMES[id].hue >= 1 && PL.BIOMES[id].hue <= 4, id);
  for (const id of ['taiga', 'temperate', 'jungle', 'grassland', 'desert', 'alpine', 'volcanic', 'glass']) assert.ok(!PL.BIOMES[id].hue, id);
  // Strange country is a small part of a planet, and a painted stroke of it is what was painted.
  const w = PL.make({ seed: 42 }); let land = 0, odd = 0; fib(6000, (x, y, z) => { const e = w.elev(x, y, z, 50); if (e <= 0) return; land++; if (PL.BIOMES[w.biome(x, y, z, e, 0)].hue) odd++; }); assert.ok(odd / land < 0.2, 'strange: ' + odd / land);
});

test('rivers and lakes: drained from the ground, wider downstream, lakes in the basins, and drawn on the tiles', () => {
  const p = { seed: 42, radius: 4000 }, w = PL.make(p), D = w.hydroData();
  assert.ok(D.streams > 20, 'streams: ' + D.streams); assert.ok(D.levels.length > 0, 'no lakes');
  // A stream's width follows the area it drains: none narrower than the narrowest, and the big rivers several times wider.
  const W = []; for (let o = 11; o < D.PCA.length; o += D.HS) W.push(D.PCA[o]); const lo = Math.min(...W), hi = Math.max(...W);
  assert.ok(lo >= 0.6 && hi > lo * 1.5, lo + ' .. ' + hi);
  // The same answers from data made elsewhere (a worker) as from the world's own.
  const v = PL.make(p); v.setWater(D); w.enableWater(); const o1 = [0, 0, 0, 0], o2 = [0, 0, 0, 0]; let lake = null, river = null;
  fib(40000, (x, y, z) => { const k = w.water(x, y, z, 1, o1); v.water(x, y, z, 1, o2); assert.deepEqual(o1.map((q) => (isNaN(q) ? 'nan' : q)), o2.map((q) => (isNaN(q) ? 'nan' : q)));
    if (k === 2 && !lake) lake = [x, y, z, o1[0], o1[1]]; if (k === 3 && !river) river = [x, y, z, o1[0], o1[1]]; });
  assert.ok(lake, 'a lake'); assert.ok(lake[3] > lake[4], 'a lake\'s water lies over its bed'); assert.equal(w.surface(lake[0], lake[1], lake[2], 1), lake[3]);
  assert.ok(lake[4] > 0, 'a lake is above the sea'); assert.ok(['lake', 'saltflat'].includes(w.biome(lake[0], lake[1], lake[2], lake[4], 0)));
  if (river) assert.ok(river[3] >= river[4], 'a river\'s water lies over its bed');
  // A tile over the lake carries the water: its surface, the depth under it and its kind; the bed's colour under it.
  const [f, u, vv] = PL.dirFace(lake[0], lake[1], lake[2]), L = 7, m = 1 << L, t = PL.buildTile(w, f, L, Math.floor((u + 1) / 2 * m), Math.floor((vv + 1) / 2 * m), 16);
  assert.ok(t.water & 4, 'the tile knows it holds a lake'); const F = new Float32Array(t.data), I8 = new Int8Array(t.data); let wet = 0;
  for (let q = 0; q < 19 * 19; q++) { const kind = I8[q * PL.VERT_BYTES + 19] & 7; if (kind === 2) { wet++; assert.ok(F[q * PL.VERT_BYTES / 4 + 3] > 0, 'depth under a lake'); } else if (!kind) assert.ok(F[q * PL.VERT_BYTES / 4 + 3] < 0 || F[q * PL.VERT_BYTES / 4 + 3] === -0.4, 'land is not under water'); }
  assert.ok(wet > 0);
  // Sea beds have their own: kelp on rock in cool water, eelgrass on sheltered sand, mangroves on hot wet shores.
  const seen = new Set(); for (const seed of [42, 7]) { const s = PL.make({ seed }); fib(30000, (x, y, z) => { const e = s.elev(x, y, z, 20); seen.add(s.biome(x, y, z, e, 3, 20)); }); }
  for (const id of ['kelp', 'eelgrass', 'mangrove']) assert.ok(seen.has(id), 'no ' + id);
});

test('a planet made with roads has towns joined by them: on dry land, graded, bridged over the water, and nothing else changes', () => {
  const plain = PL.make({ seed: 42 }), w = PL.make({ seed: 42, roads: 1 }), D = w.hydroData(); assert.equal(plain.hydroData().roads, undefined);
  const r = D.roads; assert.ok(r, 'roads made'); const n = r.P.length / 3; assert.ok(r.T.length / 3 >= 2 && r.L.length >= 2 && n > 100, 'towns and roads');
  w.setWater(D); const RD = w.roads; assert.equal(RD.points, n); assert.ok(RD.bridges().length >= 1, 'some bridge');
  let dry = 0, near = 0; const mid = [0, 0, 0];
  for (let i = 0; i < n; i += 7) { const x = r.P[i * 3], y = r.P[i * 3 + 1], z = r.P[i * 3 + 2], q = RD.ask(x, y, z); assert.ok(q.d < 0.5, 'a road point is on its road');
    if (!r.B[i]) { dry++; if (Math.abs(w.elev(x, y, z, 1) - r.H[i]) < 0.35) near++; } else { const wk = w.water(x, y, z, 1, mid); if (wk) assert.ok(r.H[i] > mid[0] + 1, 'a bridge clears the water'); } }
  assert.ok(near / dry > 0.95, 'the ground is graded to the road: ' + near + '/' + dry);
  const gr = []; for (let l = 0; l + 1 < r.L.length; l++) for (let i = r.L[l] + 1; i < r.L[l + 1]; i++) { const d = w.R * Math.hypot(r.P[i * 3] - r.P[i * 3 - 3], r.P[i * 3 + 1] - r.P[i * 3 - 2], r.P[i * 3 + 2] - r.P[i * 3 - 1]); gr.push(Math.abs(r.H[i] - r.H[i - 1]) / d); }
  gr.sort((a, b) => a - b); assert.ok(gr[Math.floor(gr.length * 0.9)] < 0.08 && gr[gr.length - 1] < 0.2, 'the roads keep to gentle grades');
  // Away from the roads, the ground is as it was.
  plain.setWater(plain.hydroData()); let far = 0; for (let i = 0; i < 400; i++) { const y = 1 - 2 * (i + 0.5) / 400, rr = Math.sqrt(1 - y * y), a = i * 2.399963, u = [rr * Math.cos(a), y, rr * Math.sin(a)]; if (RD.ask(u[0], u[1], u[2]).d < 200) continue; far++; assert.equal(w.elev(u[0], u[1], u[2], 1), plain.elev(u[0], u[1], u[2], 1)); }
  assert.ok(far > 300); assert.ok(w.onRoad(r.P[30], r.P[31], r.P[32]));
  // A tile's pieces of road: within the tile, at most as many as asked.
  const fc = PL.dirFace(r.P[30], r.P[31], r.P[32]), L = 6, sz = 2 / (1 << L), ix = Math.floor((fc[1] + 1) / sz), iy = Math.floor((fc[2] + 1) / sz), c = PL.faceDir(fc[0], -1 + (ix + 0.5) * sz, -1 + (iy + 0.5) * sz, [0, 0, 0]).map((v) => v * w.R);
  const segs = RD.inTile(fc[0], L, ix, iy, c, 32); assert.ok(segs && segs.length >= 8 && segs.length <= 32 * 8);
});

test('a river knows which way it runs and how fast, and the mountains\' surfaces are marked for drawing', () => {
  const w = PL.make({ seed: 42 }); w.setWater(w.hydroData()); const H = w.hydro, s = H.data; let n = 0, fast = 0, dir = 0;
  for (let i = 0; i < s.PCA.length / s.HS && n < 400; i += 7) { const o = i * s.HS, x = s.PCA[o + 3], y = s.PCA[o + 4], z = s.PCA[o + 5], l = Math.hypot(x, y, z), q = H.ask(x / l, y / l, z / l); if (q.d > q.w / 2) continue; n++;
    assert.ok(q.v >= 0.15 && q.v <= 9, 'a speed: ' + q.v); if (Math.abs(Math.hypot(q.fx, q.fy, q.fz) - 1) < 0.01) dir++; assert.ok(Math.abs(q.fx * x / l + q.fy * y / l + q.fz * z / l) < 0.05, 'along the ground'); if (q.v > 1.5) fast++; }
  assert.ok(dir > n * 0.95, 'a direction: ' + dir + ' of ' + n);
  assert.ok(n > 50 && fast > 0, 'rivers, some of them quick: ' + n + ' / ' + fast);
  const r = PL.make({ seed: 42, ridge: 1, sharp: 1.6 }); let cliff = 0, scree = 0, wet = 0, flow = 0; const S = PL.VERT_BYTES;
  for (let f = 0; f < 6; f++) for (let iy = 0; iy < 8; iy++) for (let ix = 0; ix < 8; ix++) { const b = PL.buildTile(r, f, 3, ix, iy, 16), U = new Uint8Array(b.data), I = new Int8Array(b.data), nv = b.data.byteLength / S;
    for (let v = 0; v < nv; v++) { const q = v * S; if (U[q + 36] > 128) cliff++; if (U[q + 37] > 128) scree++; if (Math.hypot(I[q + 32], I[q + 33], I[q + 34]) > 60) flow++; } }
  assert.ok(cliff > 0 && scree > 0, 'cliffs ' + cliff + ', scree ' + scree); assert.ok(flow > 0, 'the sea runs toward the shore: ' + flow); void wet;
});

test('land cover: openness opens coherent clearings, density thins the same trees, and the switches take the forest or every tree away', () => {
  const base = PL.make({ seed: 505768 }), op = PL.make({ seed: 505768, open: 0.6 }), thin = PL.make({ seed: 505768, dens: 0.5 }), off = PL.make({ seed: 505768, cover: 1 }), none = PL.make({ seed: 505768, cover: 2 });
  let forest = 0, kept = 0, agree = 0, pairs = 0, savanna = 0; const n = 6000;
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963, u = [r * Math.cos(a), y, r * Math.sin(a)], e = base.elev(u[0], u[1], u[2], 4); if (e < 1) continue;
    const id = base.biome(u[0], u[1], u[2], e, 0), B = PL.BIOMES[id], p0 = base.cover(u[0], u[1], u[2], id).p;
    assert.ok(Math.abs(p0 - Math.min(1, B.trees * 0.92)) < 1e-12, 'as generated at the defaults');
    const pt = thin.cover(u[0], u[1], u[2], id).p; assert.ok(pt <= p0 + 1e-12, 'thinning only takes trees away'); assert.ok(Math.abs(pt - Math.min(1, B.trees * 0.92 * 0.5)) < 1e-12);
    const cn = none.cover(u[0], u[1], u[2], id); assert.equal(cn.p, 0);
    const co = off.cover(u[0], u[1], u[2], id);
    if (B.open) { forest++; assert.equal(co.p, 0); assert.equal(co.open, B.open); assert.ok(PL.BIOMES[co.open] && !PL.BIOMES[co.open].open, 'an open country that is not forest');
      const po = op.cover(u[0], u[1], u[2], id).p; if (po > 0.5 * p0) kept++; assert.ok(po <= p0 + 1e-12);
      // a stand is hundreds of metres across: a place 30 m off is nearly always on the same side of its edge
      const s = 30 / base.R, v = [u[0] + s, u[1], u[2]], l = Math.hypot(...v), q = op.cover(v[0] / l, v[1] / l, v[2] / l, id).p; pairs++; if ((q > 0.5 * p0) === (po > 0.5 * p0)) agree++; }
    else { assert.equal(co.p, p0, 'scattered trees stay with the forest off'); if (id === 'savanna') savanna++; } }
  assert.ok(forest > 100, 'some forest: ' + forest); const share = kept / forest; assert.ok(share > 0.2 && share < 0.85, 'openness 0.6 keeps part of the forest: ' + share.toFixed(2));
  assert.ok(agree / pairs > 0.93, 'stands, not speckle: ' + (agree / pairs).toFixed(3));
  // On the tiles: with the forest off, a forest's vertices take its open country's colour and ground, and have no canopy.
  const tl = (w) => PL.buildTile(w, 2, 5, 9, 11, 16), A = tl(base), O = tl(off), UA = new Uint8Array(A.data), UO = new Uint8Array(O.data), S = PL.VERT_BYTES; let fv = 0;
  for (let o = 0; o < A.bio.length; o++) { const id = PL.BIOME_IDS[A.bio[o]]; assert.equal(O.bio[o], A.bio[o], 'the biome underneath stays'); if (!PL.BIOMES[id].open || UA[o * S + 19] & 7) continue; fv++; assert.equal(UO[o * S + 23], 0);
    let g = 0; for (let w = 0; w < 8; w++) g += UO[o * S + 24 + w]; assert.ok(Math.abs(g - 255) < 6); }
  if (fv === 0) assert.ok(true, 'no forest in that tile');
  assert.equal(PL.sourceId(off.p, 0, 0).includes(':v0,1,1:'), true); off.setCover({ cover: 0 }); assert.equal(off.cover(0, 1, 0, 'taiga').p, Math.min(1, PL.BIOMES.taiga.trees * 0.92));
});

test('tiles carry the lie of the land and a morph to their parent: a child eased fully is its parent where they share vertices', () => {
  const w = PL.make({ seed: 42, ridge: 1, sharp: 1.6 }), n = 16, g = n + 3, S = PL.VERT_BYTES, f = 2, L = 7, ix = 70, iy = 77;
  const c = PL.buildTile(w, f, L, ix, iy, n), p = PL.buildTile(w, f, L - 1, ix >> 1, iy >> 1, n), FC = new Float32Array(c.data), FP = new Float32Array(p.data);
  const rad = (F, t, i, j) => { const k = (j * g + i) * S / 4; return Math.hypot(F[k] + t.center[0], F[k + 1] + t.center[1], F[k + 2] + t.center[2]); };
  let checked = 0;
  for (let cj = 2; cj <= n - 2; cj += 2) for (let ci = 2; ci <= n - 2; ci += 2) { const pi = (ix & 1) * n / 2 + ci / 2, pj = (iy & 1) * n / 2 + cj / 2, k = ((cj + 1) * g + ci + 1) * S / 4;
    const eased = rad(FC, c, ci + 1, cj + 1) + FC[k + 11], par = rad(FP, p, pi + 1, pj + 1); assert.ok(Math.abs(eased - par) < 0.02, `eased ${eased} parent ${par}`); checked++; }
  assert.ok(checked > 20);
  // The lie of the land: convexity about even on the whole, and talus somewhere below these cliffs.
  const U = new Uint8Array(c.data); let talus = 0, cv = 0, m = 0; for (let o = 0; o < g * g; o++) { if (U[o * S + 19] & 7) continue; cv += U[o * S + 40]; m++; if (U[o * S + 42] > 30) talus++; }
  assert.ok(Math.abs(cv / m - 128) < 40, 'convexity centred: ' + cv / m);
  let any = 0; for (let t = 0; t < 200 && !any; t++) { const b = PL.buildTile(w, f, 7, (t * 37) % 128, (t * 91) % 128, 16), V = new Uint8Array(b.data); for (let o = 0; o < g * g; o++) if (V[o * S + 42] > 40) any++; }
  assert.ok(talus + any > 0, 'talus below cliffs');
  // LOD: a tile split once stays split a little further out (hysteresis).
  const cam = [0, w.R + 400, 0].map((v, i) => (i === 1 ? v : 0)), s1 = new Set(), a = PL.lodTiles(w, cam, { n, k: 1.9, minLevel: 2, split: s1 }), s2 = new Set();
  const cam2 = [0, w.R + 470, 0], b = PL.lodTiles(w, cam2, { n, k: 1.9, minLevel: 2, prev: s1, split: s2 }), b0 = PL.lodTiles(w, cam2, { n, k: 1.9, minLevel: 2 });
  assert.ok(b.length >= b0.length && a.length > 0, 'hysteresis keeps detail on the way out');
});

test('steep ground finer than the mesh: none at the finest cells, more in coarser ones and on steeper or higher ground, never all', () => {
  assert.equal(PL.subSteep(20, 8, 0.6), 0); assert.equal(PL.subSteep(20, 4, 0.6), 0);
  for (const hi of [0.2, 0.5, 0.9]) { let prev = -1; for (const res of [16, 32, 128, 512, 2048]) { const v = PL.subSteep(0, res, hi); assert.ok(v >= prev - 1e-9, `on level ground, grows with the cell: ${res} m ${v}`); prev = v; } }
  for (const res of [32, 128, 512]) { let prev = -1; for (const s of [0, 10, 20, 30, 40]) { const v = PL.subSteep(s, res, 0.6); assert.ok(v >= prev - 1e-9 && v <= 0.6, `grows with the slope, at most 0.6: ${v}`); prev = v; } }
  assert.ok(PL.subSteep(20, 512, 0.05) < PL.subSteep(20, 512, 0.8), 'lowlands steep less often than mountains');
  // On the tiles: rock about as common seen from far (a coarse tile) as near (its sixteen fine children, together).
  const w = PL.make({ seed: 882744, ridge: 1, sharp: 1.6 }), S = PL.VERT_BYTES, n = 16, g = n + 3, share = (t) => { const U = new Uint8Array(t.data); let s = 0, m = 0; for (let j = 1; j <= n + 1; j++) for (let i = 1; i <= n + 1; i++) { const o = j * g + i; if (U[o * S + 19] & 7) continue; s += U[o * S + 36] / 255; m++; } return m ? s / m : 0; };
  let far = 0, near = 0, k = 0; for (let t = 0; t < 12; t++) { const ix = 20 + t * 9, iy = 40 + t * 5, c = share(PL.buildTile(w, 1, 7, ix, iy, n)); let f = 0; for (let b = 0; b < 16; b++) f += share(PL.buildTile(w, 1, 9, ix * 4 + (b & 3), iy * 4 + (b >> 2), n)); far += c; near += f / 16; k++; }
  assert.ok(far <= near * 2.2 + 0.02 && far >= near * 0.35 - 0.02, `rock share far ${(far / k).toFixed(3)} near ${(near / k).toFixed(3)}`);
});

test('rivers wind, without loops, and their pieces join', () => {
  const w = PL.make({ seed: 42, radius: 10000 }), d = w.hydroData(), P = d.PCA, HS = d.HS, n = P.length / HS, bend = [], ends = new Set(), key = (o) => [0, 1, 2].map((q) => Math.round(P[o + q] * 10)).join(',');
  for (let i = 0; i < n; i++) { const o = i * HS, ch = Math.hypot(P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]); ends.add(key(o)); if (ch < 1) continue;
    bend.push(Math.hypot(P[o + 3] - (P[o] + P[o + 6]) / 2, P[o + 4] - (P[o + 1] + P[o + 7]) / 2, P[o + 5] - (P[o + 2] + P[o + 8]) / 2) / ch); }
  bend.sort((a, b) => a - b); const med = bend[bend.length >> 1], sharp = bend.filter((b) => b > 0.75).length / bend.length;
  assert.ok(n > 500, 'rivers: ' + n); assert.ok(med > 0.05, 'the courses wind: ' + med.toFixed(3)); assert.ok(sharp < 0.02, 'hardly any doubling back: ' + sharp.toFixed(3));
  let joined = 0; for (let i = 0; i < n; i++) if (ends.has(key(i * HS + 6))) joined++; assert.ok(joined / n > 0.8, 'each piece leads on to the next, but where a river ends: ' + (joined / n).toFixed(3));
});

test('the plan map: equirectangular, the sea blue and the land not, filled coarse then fine, clear beyond the poles', () => {
  const w = PL.make(PL.normalize({ seed: 5, radius: 5000 }), []), W = 72, H = 36, o = { w: W, h: H, lat0: 90, lat1: -90, lon0: -180, lon1: 180, rgba: new Uint8ClampedArray(W * H * 4) };
  assert.equal(PL.planRows(w, o, 0, H), H);
  let sea = 0, land = 0, ok = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = (j * W + i) * 4, lat = 90 - (j + 0.5) * 5, lon = -180 + (i + 0.5) * 5, d = PL.dirOf(lat, lon), e = w.elev(d[0], d[1], d[2], 100);
    assert.equal(o.rgba[k + 3], 255); const blue = o.rgba[k + 2] > o.rgba[k] + 25 && o.rgba[k + 2] > o.rgba[k + 1];
    if (e < -20) { sea++; if (blue) ok++; } else if (e > 20) { land++; if (!blue || o.rgba[k] > 60) ok++; }
  }
  assert.ok(sea > 50 && land > 50 && ok > (sea + land) * 0.9, `sea ${sea} land ${land} right ${ok}`);
  // A coarse row is copied into the rows below it, and the rows past a pole are left clear.
  const c = { ...o, step: 4, rgba: new Uint8ClampedArray(W * H * 4) }; PL.planRows(w, c, 0, 1);
  for (let r = 0; r < 4; r++) assert.deepEqual([...c.rgba.subarray(r * W * 4, (r + 1) * W * 4)], [...o.rgba.subarray(0, W * 4)]);
  assert.equal(c.rgba[4 * W * 4 + 3], 0);
  const p = { w: 8, h: 8, lat0: 120, lat1: 60, lon0: 0, lon1: 10, rgba: new Uint8ClampedArray(256) }; PL.planRows(w, p, 0, 8);
  assert.equal(p.rgba[3], 0); assert.equal(p.rgba[7 * 32 + 3], 255);
});

test('valleys: cut below the ground along the drainage, floors never rising downstream, fans where streams leave the hills, the same each time', () => {
  const p = { seed: 882744, radius: 5000 }, w = PL.make(p), D = w.hydroData(), V = D.VCA, HV = D.HV; assert.ok(D.valleys > 200, 'valleys: ' + D.valleys); assert.ok(D.fans > 0, 'fans'); assert.ok(D.flats >= 0, 'flats counted');
  const mids = []; let falls = 0, n = 0;
  let flats = 0;
  for (let o = 0; o < V.length; o += HV) { if (V[o + 11] === 2) { flats++; assert.ok(V[o + 9] === 0 && Math.abs(V[o + 10] - D.cell * 1.25) < 1e-2, 'a filled hollow: a level flat a cell and a quarter round'); continue; }
    if (V[o + 11]) { assert.ok(V[o + 10] > 0 && V[o + 9] >= 0.06 - 1e-6, 'a fan: a cone of a reach, sloping'); continue; } n++;
    assert.ok(V[o + 6] >= V[o + 7] - 1e-3, 'the floor falls (or is level) downstream'); if (V[o + 6] > V[o + 7]) falls++;
    assert.ok(V[o + 8] > 0 && V[o + 9] > 0.2 && V[o + 10] > V[o + 8] && V[o + 10] <= D.cell, 'width, side and reach within a cell');
    if (n % 9 === 0) { const x = (V[o] + V[o + 3]) / 2, y = (V[o + 1] + V[o + 4]) / 2, z = (V[o + 2] + V[o + 5]) / 2, l = Math.hypot(x, y, z); mids.push([x / l, y / l, z / l]); } }
  assert.ok(falls > n * 0.8, 'most floors fall'); assert.equal(flats, D.flats, 'every filled hollow listed');
  // Each piece is listed under the cells at both its ends.
  let listed = 0; for (let k = 0; k + 1 < D.vfirst.length; k++) listed += D.vfirst[k + 1] - D.vfirst[k]; assert.equal(listed, D.VL.length); assert.ok(listed >= V.length / HV);
  // (The whole carve also keeps a lake's rim above its water, which can raise the ground beside a lake: the valleys alone here.)
  const before = mids.map((u) => w.elev(u[0], u[1], u[2], 1)); w.setWater(D); let lower = 0;
  mids.forEach((u, i) => { const e = w.hydro.valley(u[0], u[1], u[2], before[i]); assert.ok(e <= before[i] + 6, 'a valley only cuts (a fan raises a little)'); if (e < before[i] - 0.2) lower++; assert.ok(w.elev(u[0], u[1], u[2], 1) <= Math.max(e, w.hydro.ask(u[0], u[1], u[2]).lakeNear >= 0 ? Infinity : e) + 1e-6); });
  assert.ok(lower > mids.length * 0.7, 'the valleys are cut: ' + lower + ' of ' + mids.length);
  // Far off (coarse detail) the valleys fade out, as the channels do.
  const u = mids[0]; assert.ok(Math.abs(w.elev(u[0], u[1], u[2], D.cell * 8) - PL.make(p).elev(u[0], u[1], u[2], D.cell * 8)) < 1e-9);
  const D2 = PL.make(p).hydroData(); assert.deepEqual(Array.from(D2.VCA.slice(0, 600)), Array.from(V.slice(0, 600))); assert.equal(D2.valleys, D.valleys);
});

test('a landed square is laid out with the globe\'s own biomes, cell for cell', () => {
  const fs = require('node:fs'), paint = fs.readFileSync(require('node:path').join(__dirname, '..', 'paint.js'), 'utf8');
  // Every biome of the land has a biome of the engine's to be laid out as, and the engine (paint.js) and the preview know it.
  for (const id of PL.BIOME_IDS) { const B = PL.BIOMES[id], L = PL.LANDED[id]; if (B.sea || B.fresh) { assert.ok(!L, id + ' is water'); continue; }
    assert.ok(L, id + ' is laid out as something'); assert.ok(PW.BIOMES[L[0]] && PW.LABELS[L[0]], L[0]); assert.ok(new RegExp('\\n    ' + L[0] + ': \\{ group:').test(paint), L[0] + ' is a biome of paint.js'); assert.ok(L[1] > 0 && L[1] <= 1); }
  const w = PL.make({ seed: 42 }), find = (want) => { let s = null; fib(6000, (x, y, z) => { if (s) return; const e = w.elev(x, y, z, 20); if (e > 20 && w.biome(x, y, z, e, 0) === want) { const ll = PL.latLon([x, y, z]), P = PL.patch(w, ll[0], ll[1], 500); if ([[-240, -240], [240, -240], [-240, 240], [240, 240]].every(([a, b]) => { const d = P.dirAt(a, b); return w.biome(d[0], d[1], d[2], w.elev(d[0], d[1], d[2], 2), 0) === want; })) s = ll; } }); return s; }; // well inside it: the corners too
  for (const [want, as] of [['desert', 'desert'], ['tundra', 'tundra'], ['taiga', 'sprucefir'], ['savanna', 'drygrass']]) {
    const spot = find(want); assert.ok(spot, 'somewhere is ' + want); const P = PL.patch(w, spot[0], spot[1], 500), n = 64, B = P.layout(n);
    assert.equal(B.grid.length, n * n); assert.ok(B.brushes.length >= 1 && B.brushes.length <= 250); for (const b of B.brushes) assert.ok(PW.BIOMES[b.b], b.b);
    assert.ok((B.share[as] || 0) > 0.3, `a ${want} square is ${as}: ${JSON.stringify(B.share)}`); assert.ok((B.planet[want] || 0) > 0.3);
    // Cell for cell: what the globe says at the cell's centre is what is painted there.
    let same = 0, land = 0; for (let j = 0; j < n; j += 3) for (let i = 0; i < n; i += 3) { const k = j * n + i; if (!B.grid[k]) continue; const d = P.dirAt((i + 0.5) * 500 / n - 250, (j + 0.5) * 500 / n - 250), id = PL.BIOME_IDS[B.ids[k]]; land++;
      assert.equal(B.brushes[B.grid[k] - 1].b, PL.LANDED[id][0]); if (w.biome(d[0], d[1], d[2], w.elev(d[0], d[1], d[2], 0.4), 0) === id) same++; }
    assert.ok(land > 100 && same / land > 0.9, `${want}: ${same} of ${land} cells as the globe has them`);
  }
  // What is painted on the globe comes down with the square; so does the land cover (a forest taken off is its open country).
  const spot = find('temperate'), d = PL.dirOf(spot[0], spot[1]); let P = PL.patch(w, spot[0], spot[1], 500); assert.ok((P.layout(48).share.mixedwood || 0) > 0.5);
  w.setEdits([{ t: 'paint', d, r: 2000, b: 'desert' }]); P = PL.patch(w, spot[0], spot[1], 500); const B = P.layout(48); assert.ok((B.share.desert || 0) > 0.9, 'painted desert lands as desert: ' + JSON.stringify(B.share));
  const bare = PL.make({ seed: 42, cover: 1 }), Q = PL.patch(bare, spot[0], spot[1], 500).layout(48); assert.ok(!Q.share.mixedwood && (Q.share.meadow || 0) > 0.5, 'no forest: ' + JSON.stringify(Q.share));
  // A coast: the sea is water (0), and nothing else is left unpainted.
  let coast = null; fib(3000, (x, y, z) => { if (coast) return; const e = w.elev(x, y, z, 20); if (e > -3 && e < 0.5 && Math.abs(y) < 0.6) coast = PL.latLon([x, y, z]); });
  const C = PL.patch(PL.make({ seed: 42 }), coast[0], coast[1], 1000), CB = C.layout(64); let sea = 0, mis = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const wet = C.height((i + 0.5) * 1000 / 64 - 500, (j + 0.5) * 1000 / 64 - 500) < -0.04; if (wet) sea++; if (wet !== !CB.grid[j * 64 + i]) mis++; }
  assert.ok(sea > 0 && mis === 0, `sea cells ${sea}, mismatched ${mis}`); assert.ok(Math.abs(CB.water - sea / 4096) < 1e-9);
});

test('a landed square carries the planet\'s lakes and rivers, and says what kind of water each is', () => {
  const w = PL.make({ seed: 7, radius: 10000 }); assert.equal(PL.patch(w, 12.9185, 59.2557, 1000).waters, null, 'no water worked out: none to carry');
  w.enableWater(); const H = w.hydro, P = PL.patch(w, 12.9185, 59.2557, 1000);
  // Lakes: where the square's ground lies under a lake's level, the planet has a lake at that level, and the surface is the water.
  let wet = 0, n = 0; for (let z = -500; z <= 500; z += 20) for (let x = -500; x <= 500; x += 20) { n++; const lv = P.waters.level(x, z), h = P.height(x, z); if (!(h < lv - 0.03)) { if (!(lv > h)) assert.equal(P.surface(x, z), h); continue; } wet++;
    const d = P.dirAt(x, z), o = [0, 0, 0, 0]; assert.equal(w.water(d[0], d[1], d[2], 0.5, o), 2, 'the globe has a lake there'); assert.ok(Math.abs(o[0] - lv) < 1e-6); assert.equal(P.surface(x, z), lv);
    const f = P.waters.facts(x, z); assert.equal(f.lake, true); assert.ok(f.area > 1e4 && f.depth > 0); }
  assert.ok(wet / n > 0.1 && wet / n < 0.9, 'a lake in the square: ' + wet / n);
  // Rivers: lines of [x, z] that lie on the planet's own courses, joined into runs longer than one piece, the same each time.
  const lines = P.streams(1500); assert.ok(lines.length >= 3); assert.ok(lines.some((l) => l.length > 7), 'pieces joined end to end'); assert.deepEqual(P.streams(1500), lines);
  let on = 0, tot = 0; for (const l of lines) for (const q of l) { assert.ok(Number.isFinite(q[0]) && Number.isFinite(q[1])); if (Math.hypot(q[0], q[1]) > 1400) continue; tot++; const d = P.dirAt(q[0], q[1]); if (H.ask(d[0], d[1], d[2]).d < 1.5) on++; }
  assert.ok(tot > 30 && on === tot, `on the rivers: ${on} of ${tot}`);
  const q = lines[0][3], f = P.waters.facts(q[0], q[1]); assert.ok(f.width > 0.5, 'a river\'s width where a line runs');
  // A coast's slope is one number for one place, however it is reached.
  const d = P.dirAt(100, 100), s = P.waters.coastSlope(100, 100); assert.ok(s >= 0 && s < 90); assert.equal(w.coastSlope(d[0], d[1], d[2]), s);
  // Each lake's size and depth come with the water (and survive being sent from a worker: plain arrays).
  const D = H.data; assert.equal(D.larea.length, D.levels.length); assert.ok(Array.from(D.larea).every((a) => a > 0)); assert.ok(H.lakes.some((l) => !l.dry && l.area > 1e4 && l.deep > 0.15));
});

test('where a river meets the sea or a lake it comes down to that water\'s level: no river standing in the sea, no bank built out into it', () => {
  const w = PL.make({ seed: 771534, radius: 5000 }), H = w.enableWater(), D = H.data, P = D.PCA, HS = D.HS, o4 = [0, 0, 0, 0];
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  let mouths = 0, inSea = 0, steps = 0, strips = 0, raised = 0, rivers = 0;
  for (let s = 0; s < P.length / HS; s++) { const o = s * HS; if (!P[o + 19]) continue; mouths++; // a last reach: it widens into the sea (2.6 times) or a lake (1.6)
    const cascade = D.PCH && D.PCH[s] === 1; // a bedrock reach (steeper than 1 in 25) comes down in steps of its own: its water is not asked to be smooth
    const a = [P[o], P[o + 1], P[o + 2]], b = [P[o + 6], P[o + 7], P[o + 8]], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), tn = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len]; let prev = null;
    for (let m = -60; m <= len; m += 1) { const p = [a[0] + tn[0] * m, a[1] + tn[1] * m, a[2] + tn[2] * m], d = unit(p), sd = [tn[1] * d[2] - tn[2] * d[1], tn[2] * d[0] - tn[0] * d[2], tn[0] * d[1] - tn[1] * d[0]];
      // Along the middle: the water's surface goes down to the sea or the lake without a step.
      const k = w.water(d[0], d[1], d[2], 0.5, o4), surf = o4[0]; if (k === 3) rivers++; if (k && prev != null && Math.abs(surf - prev) > 0.12 && !cascade) steps++; prev = k ? surf : null;
      // Across it: where the ground was under the sea before the river was cut (the open sea), there is the sea at its level: no river above it, and no bank standing out of it.
      for (const x of [-8, -4, -2.5, -1.2, 0, 1.2, 2.5, 4, 8]) { const q = unit([p[0] + sd[0] * x, p[1] + sd[1] * x, p[2] + sd[2] * x]); if (w.ground(q[0], q[1], q[2], 0.5) > -0.25) continue;
        // A closed basin under the sea's level (a lagoon behind a bar: not joined to the sea) is a lake at its spill, not the sea.
        if (!H.ask(q[0], q[1], q[2]).ocean) { const kl = w.water(q[0], q[1], q[2], 0.5, o4); assert.ok(kl === 2 || kl === 3, 'a closed basin\'s water is a lake\'s (or the river\'s in it)'); continue; } inSea++;
        const kq = w.water(q[0], q[1], q[2], 0.5, o4); if (kq === 0) strips++; else if (kq !== 1 || o4[0] !== 0) raised++; } } }
  assert.ok(mouths > 20 && inSea > 500 && rivers > 20, `${mouths} mouths, ${inSea} places in the sea, ${rivers} in a river`);
  assert.equal(strips, 0, 'no land standing in the sea beside a river\'s course'); assert.equal(raised, 0, 'no river standing above the sea'); assert.equal(steps, 0, 'no step in the water on the way down');
  // Inland a river is as it was: its water at its own level, its bed below, its banks a hand above.
  let inland = 0; for (let s = 0; s < P.length / HS && inland < 40; s += 3) { const o = s * HS; if (P[o + 10] < 8) continue; const u = 0.5, p = [0, 1, 2].map((c) => u * u * P[o + c] + 2 * u * u * P[o + 3 + c] + u * u * P[o + 6 + c]), d = unit(p), q = H.ask(d[0], d[1], d[2]);
    if (q.d > q.w / 4 || q.lakeNear >= 0) continue; inland++; assert.equal(w.water(d[0], d[1], d[2], 0.5, o4), 3); assert.ok(Math.abs(o4[0] - q.L) < 1e-6 && o4[1] < q.L - 0.04); }
  assert.ok(inland > 10);
});

test('where a river\'s floor meets the sea, the sea comes in over it; a lake\'s bed below the sea\'s level stays the lake\'s', () => {
  const w = PL.make({ seed: 909861 }), H = w.enableWater(), D = H.data, A = D.PCA, out = [0, 0, 0, 0];
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  // Beside each river's last piece (the one that flares into the sea), two widths out from its line, at its start and 60 m up.
  let mouths = 0, at0 = 0, at60 = 0;
  for (let o = 0; o < A.length; o += D.HS) { if (!(A[o + 19] && A[o + 17] > A[o + 11] * 2.2)) continue; mouths++;
    const a = [A[o], A[o + 1], A[o + 2]], t = unit([A[o] - A[o + 6], A[o + 1] - A[o + 7], A[o + 2] - A[o + 8]]), u = unit(a), s = unit([u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]), wa = A[o + 11];
    for (const sg of [1, -1]) { const p0 = unit([a[0] + s[0] * sg * 2 * wa, a[1] + s[1] * sg * 2 * wa, a[2] + s[2] * sg * 2 * wa]), p1 = unit([a[0] + t[0] * 60 + s[0] * sg * 2 * wa, a[1] + t[1] * 60 + s[1] * sg * 2 * wa, a[2] + t[2] * 60 + s[2] * sg * 2 * wa]);
      if (w.water(p0[0], p0[1], p0[2], 1, out) === 1) at0++; if (w.water(p1[0], p1[1], p1[2], 1, out) === 1) at60++; } }
  assert.ok(mouths > 50, 'mouths: ' + mouths);
  assert.ok(at0 > mouths * 2 * 0.9, `the floor at the mouth is the sea's: ${at0} of ${mouths * 2}`); assert.ok(at60 > mouths * 2 * 0.3, `and some way up: ${at60} of ${mouths * 2}`);
  // The valleys' floors still never rise downstream, drowned ones included.
  const V = D.VCA; for (let o = 0; o < V.length; o += D.HV) if (!V[o + 11]) assert.ok(V[o + 6] >= V[o + 7] - 1e-3, 'the floor falls (or is level) downstream');
  // A lake (level 1.07 m) whose bed dips below the sea's level: the lake's water, not a hole of sea in it; and nowhere is the sea inside a lake.
  const P = PL.patch(w, -4.09, -104.54, 1000); let deep = 0;
  for (let j = 0; j <= 50; j++) for (let i = 0; i <= 50; i++) { const d = P.dirAt(-300 + i * 12, -300 + j * 12).slice(), k = w.water(d[0], d[1], d[2], 1, out), q = H.ask(d[0], d[1], d[2]);
    if (q.lake >= 0 && q.mask >= 0.5 && out[1] < H.lakeLevel(q.lake)) { assert.notEqual(k, 1, 'no sea inside a lake'); if (out[1] < 0) { deep++; assert.equal(k, 2); } } }
  assert.ok(deep > 0, 'the lake\'s bed dips below the sea here');
});

test('watercourse classes (ephemeral, intermittent, permanent) and dendritic drainage: settings kept in a square\'s id, older ids read the same', () => {
  // The settings: half hectares, in order (ephemeral ≤ intermittent ≤ permanent), none without a permanent start; written only
  // when set, and an id written before them still reads (and writes) the same.
  assert.deepEqual(PL.CLASS_HA, { che: 1, chi: 5, chp: 10 });
  const cl = (o) => { const p = PL.normalize(o); return [p.che, p.chi, p.chp]; };
  assert.deepEqual(cl({}), [0, 0, 0]); assert.deepEqual(cl({ che: 1, chi: 5 }), [0, 0, 0]); assert.deepEqual(cl({ che: 1.3, chi: 5.2, chp: 10 }), [1.5, 5, 10]);
  assert.deepEqual(cl({ che: 8, chi: 20, chp: 6 }), [6, 6, 6]); assert.deepEqual(cl({ che: 3, chi: 0, chp: 9000 }), [3, 0, 500]); assert.deepEqual(cl({ che: 0.2, chi: 0, chp: 2 }), [1, 0, 2]);
  assert.equal(PL.normalize({ dendr: true }).dendr, 1);
  const oldId = 'planet:9:10000:0:1:0:g1,0,0,1.25,0,1.6,1,1,-0.4,1.8:1.50000:-2.50000', op = PL.parseSource(oldId);
  assert.ok(op && op.p.geo === 1 && op.p.perm === 1.8 && op.p.chp === 0 && op.p.dendr === 0, 'an id from before');
  assert.equal(PL.sourceId(op.p, 1.5, -2.5), oldId);
  const q = PL.normalize({ seed: 9, ...PL.CLASS_HA, dendr: 1 }), id = PL.sourceId(q, 1, 2); assert.match(id, /:g0,0,0,0,0,1,1,1,0,1,1,5,10,1:/); assert.deepEqual(PL.parseSource(id).p, q);
  assert.deepEqual(PL.hydroOptionsFor(q), { classes: { e: 1, i: 5, p: 10 }, dendritic: true }); assert.deepEqual(PL.hydroOptionsFor(PL.normalize({})), {});
  // The network: from 1 ha there are many times the streams, beginning where asked, each piece of its class by its area;
  // dendritic, fewer reach the sea or a lake on their own and more join, and every bit of the area still reaches the sea once.
  const net = (o) => { const p = PL.normalize({ seed: 909861, ...o }), w = PL.make(p); w.setHydroOptions({ ...PL.hydroOptionsFor(p), fields: true }); const H = w.enableWater(), D = H.data, A = D.PCA; let out = 0;
    for (let k = 0; k < A.length; k += D.HS) if (A[k + 19]) out++; const st = H.stats(); return { w, H, st, out, joins: st.pieces - st.streams - out, ledger: D.ledger }; };
  const a = net({}), b = net({ ...PL.CLASS_HA }), c = net({ ...PL.CLASS_HA, dendr: 1 });
  assert.deepEqual(a.st.classHa, [33, 33, 33]); assert.deepEqual(b.st.classHa, [10, 5, 1]); assert.ok(b.st.streams > a.st.streams * 8, `${a.st.streams} → ${b.st.streams}`);
  assert.ok(c.out < b.out * 0.9, `outlets ${b.out} → ${c.out}`); assert.ok(c.joins / c.out > (b.joins / b.out) * 1.3, `joins per outlet ${(b.joins / b.out).toFixed(2)} → ${(c.joins / c.out).toFixed(2)}`);
  for (const r of [b, c]) assert.ok(Math.abs(r.ledger.areaIn - r.ledger.areaOut) < r.ledger.areaIn * 1e-6, 'area conserved');
  // Down the middle of each piece: an ephemeral bed is cut but dry; an intermittent one holds water, lower than a full
  // river's; a permanent one is a river as always. Without the classes every stream is permanent.
  const { w, H } = b, D = H.data, A = D.PCA, out = new Float64Array(6), n = [0, 0, 0], wet = [0, 0, 0], seen = [0, 0, 0], drop = [0, 0, 0];
  for (let k = 0; k < A.length; k += D.HS) { const cls = A[k + 18]; n[cls]++; if (n[cls] % 5) continue;
    const p = [0, 1, 2].map((i) => 0.25 * A[k + i] + 0.5 * A[k + 3 + i] + 0.25 * A[k + 6 + i]), L = Math.hypot(...p), d = p.map((v) => v / L), s = H.ask(d[0], d[1], d[2]);
    if (s.c !== cls || s.d > 0.5 || s.L <= 0.5 || s.lake >= 0 || s.lakeNear >= 0) continue; seen[cls]++; const le = s.Le, kind = w.water(d[0], d[1], d[2], 1, out);
    if (kind === 3) { wet[cls]++; drop[cls] += le - out[3]; } if (cls === 2) { assert.ok(H.channel(d[0], d[1], d[2], 1e4) < le - 0.05, 'an ephemeral bed is cut'); } }
  assert.ok(n[0] > 1000 && n[1] > 1000 && n[2] > 10000, `pieces per class ${n}`);
  assert.ok(seen.every((v) => v > 100), `${seen}`); assert.equal(wet[2], 0, 'ephemeral beds are dry'); assert.ok(wet[1] > seen[1] * 0.9 && wet[0] > seen[0] * 0.9, `${wet} of ${seen}`);
  assert.ok(drop[0] / wet[0] < 0.01 && drop[1] / wet[1] > 0.1, `level under the full stream: ${drop.map((v, i) => (v / (wet[i] || 1)).toFixed(2))}`);
  assert.ok(a.H.data.PCA.every((v, i) => i % a.H.data.HS !== 18 || v === 0), 'all permanent as made');
});

test('river widths and valley floors ease from cell to cell (and vary along the way); the cactus desert is a biome of the hot deserts', () => {
  // Along a main stem one piece ends where the next begins, at the same width: a river widens over a cell, not at a step.
  const w = PL.make(PL.normalize({ seed: 909861 })), H = w.enableWater(), D = H.data, A = D.PCA, HS = D.HS, key = (o) => Math.round(A[o] * 2) + ',' + Math.round(A[o + 1] * 2) + ',' + Math.round(A[o + 2] * 2);
  const startW = new Map(); for (let o = 0; o < A.length; o += HS) startW.set(key(o), A[o + 11]);
  let joins = 0, smooth = 0, varied = 0; for (let o = 0; o < A.length; o += HS) { if (A[o + 19]) continue; const k = Math.round(A[o + 6] * 2) + ',' + Math.round(A[o + 7] * 2) + ',' + Math.round(A[o + 8] * 2), ws = startW.get(k); if (ws == null) continue;
    joins++; if (Math.abs(ws - A[o + 17]) < 0.02) smooth++; if (Math.abs(A[o + 17] - A[o + 11]) > 0.05) varied++; }
  assert.ok(joins > 1000 && smooth / joins > 0.97, `${smooth} of ${joins} joins at one width`); assert.ok(varied / joins > 0.5, 'and the width changes along a piece');
  // The valleys' floors: each piece from its own half-width to the next's (HV 13: the 13th number the floor's half-width at b).
  const V = D.VCA; let vs = 0, vd = 0; for (let o = 0; o < V.length; o += D.HV) { if (V[o + 11]) continue; vs++; if (Math.abs(V[o + 12] - V[o + 8]) > 0.01) vd++; } assert.ok(vs > 1000 && vd / vs > 0.5, `${vd} of ${vs} floors change width along their piece`);
  // The cactus desert: added after the others (so every saved edit and tile keeps its biomes), found on the hot dry land of some planets.
  { const i = PL.BIOME_IDS.indexOf('cactus'); assert.deepEqual(PL.BIOME_IDS.slice(i, i + 4), ['cactus', 'floodplain', 'marsh', 'wavecut'], 'new biomes come after it (the ground the water made, 1.71)'); assert.deepEqual(PL.BIOME_IDS.slice(i + 4, i + 5), ['hayfield'], 'and then the farmland (1.88)'); } assert.deepEqual(PL.LANDED.cactus, ['desert', 0.9]);
  let n = 0; for (const seed of [7, 123]) { const p = PL.make({ seed }); fib(8000, (x, y, z) => { const e = p.elev(x, y, z, 20); if (e > 0 && p.biome(x, y, z, e, 0) === 'cactus') n++; }); } assert.ok(n > 50, `${n} cactus-desert samples`);
});

