/* OZONE Coastal Systems (coast*.js): that a coast is the same every time, that its parts follow from one another (sand is not made of
 * nothing, water is not where it cannot get, waves bend and break), and that the lab is wired in. */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const K = require('../coastkit'), W = require('../coastwaves'), Tide = require('../coasttide'), Storm = require('../coaststorm'), C = require('../coast'), Q = require('../coastread'), PW = require('../procworld');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), GRID = 385, made = new Map();
const coast = (o) => { const k = JSON.stringify(o || {}); if (!made.has(k)) made.set(k, C.generate({ grid: GRID, ...o })); return made.get(k); };
const A = () => coast({});

test('the waves slow, bend toward shallow water, shoal, break and leave a shelter behind an island', () => {
  const w = 2 * Math.PI / 9; for (const h of [1, 5, 20]) { const k = W.wavenumber(w, h); assert.ok(Math.abs(9.81 * k * Math.tanh(k * h) - w * w) < 1e-4, 'the dispersion relation at ' + h + ' m'); }
  const n = 129, cell = 10, plane = new Float32Array(n * n); for (let k = 0; k < n * n; k++) plane[k] = 3 - ((k / n) | 0) * .13; // land to the north, 13 m of water at the south edge
  const m = W.march(plane, n, cell, 0, { height: 1.5, period: 9, from: 225 }), at = (j) => j * n + 64, j1 = 120, j2 = 30; // from the southwest, heading northeast
  assert.ok(m.th[at(j1)] > .5 && m.th[at(j2)] < m.th[at(j1)] * .7 && m.th[at(j2)] > 0, 'the heading turns toward straight in');
  for (let j = 24; j < 127; j++) { const h = -plane[at(j)]; if (h > .2) assert.ok(m.hs[at(j)] <= .8 * h + .03, `no wave stands higher than its depth allows (row ${j})`); }
  assert.ok(m.loss.some((v) => v > 0)); assert.equal(m.hs[at(5)], 0, 'none on land');
  const isle = plane.slice(); for (let j = 70; j < 80; j++) for (let i = 50; i < 79; i++) isle[j * n + i] = 4; const s = W.march(isle, n, cell, 0, { height: 1.5, period: 9, from: 180 }), o = W.march(plane, n, cell, 0, { height: 1.5, period: 9, from: 180 }); assert.ok(s.hs[66 * n + 64] < .3 * o.hs[66 * n + 64], 'sheltered close behind'); assert.ok(s.hs[66 * n + 20] > .85 * o.hs[66 * n + 20], 'and not beside');
});

test('the sea gets only where there is a way in: a hollow stays dry, a pool stays full', () => {
  const n = 21, H = new Float32Array(n * n).fill(2); for (let j = 15; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = -3; for (let j = 5; j < 9; j++) for (let i = 5; i < 9; i++) H[j * n + i] = -1; for (let j = 9; j < 15; j++) H[j * n + 15] = .3; for (let j = 5; j < 9; j++) for (let i = 13; i < 18; i++) H[j * n + i] = -1;
  const J = K.joinLevel(H, n, Array.from({ length: n }, (_, i) => (n - 1) * n + i)), shut = 6 * n + 6, pool = 6 * n + 15; assert.ok(Math.abs(J[shut] - 2) < .02); assert.ok(Math.abs(J[pool] - .3) < .02);
  assert.ok(Number.isNaN(Tide.levelAt(H[shut], J[shut], NaN, 1, 1)), 'dry with the sea two metres above its floor'); assert.equal(Tide.levelAt(H[pool], J[pool], J[pool], 1, 1), 1, 'over its lip'); assert.equal(Tide.levelAt(H[pool], J[pool], J[pool], 1, -1), J[pool], 'and left full to it');
  const T = Tide.of({ tide: 12, regime: 'semidiurnal' }); let hi = -9, lo = 9; for (let t = 0; t < 360; t += .1) { const y = Tide.sea(T, t); hi = Math.max(hi, y); lo = Math.min(lo, y); } assert.ok(hi <= T.hat && lo >= T.lat && hi - lo > 10.5 && hi - lo < 12.3); assert.ok(Tide.through(T, 2e6, 40).att < Tide.through(T, 2e6, 800).att);
});

test('a coast is the same every time, and its code says all of it', () => {
  const a = A(), b = C.generate({ grid: GRID }); assert.deepStrictEqual(a.H, b.H); assert.ok(a.H.every(Number.isFinite)); assert.notDeepStrictEqual(a.H, coast({ seed: 7 }).H);
  for (const id of C.PRESET_IDS) { const s = C.settings({ preset: id, seed: 99, drown: -2, strike: 20, storms: [{ hs: 8, from: 130 }, {}] }); assert.deepStrictEqual(C.decode(C.encode(s)), s, id); assert.deepStrictEqual(C.parseSource(C.sourceId(s, { at: [-120, 40], level: -.8 })), s); }
  assert.deepStrictEqual(C.placeOf(C.sourceId(C.settings({}), { at: [-120, 40], level: -.8 })), { at: [-120, 40], level: -.8 }); assert.equal(C.parseSource('proc:terrain:x'), null); assert.equal(C.decode('atlantis-sd4'), null);
});

test('the Atlantic shore has what it is described as having', () => {
  const R = A(), s = C.summary(R), barrier = s.spans.find((q) => q.kind === 'barrier' && q.len > 2000); assert.ok(barrier && barrier.inlet && barrier.att > .3, 'a long barrier with an inlet'); assert.ok(s.spans.some((q) => q !== barrier && q.len > 300), 'and another beach'); assert.ok(s.ties.some((t) => t.tied), 'an island joined to the shore at low water'); assert.ok(R.B.creeks.length > 8); assert.ok(s.marsh > 2e5 && s.dune > 5e4 && s.lagoon > 5e5);
  const t = s.ties.find((q) => q.tied); assert.ok(t.top < R.T.mhw && t.top > R.T.lat, 'the tie is under at high water and bare at low'); assert.ok(R.kelp.some((v) => v > 100) && R.eel.some((v) => v > 100)); const l = Q.litter(R); assert.ok(l.logs.length > 150 && l.rocks.length > 150); for (const e of l.logs) assert.ok(e.y > R.T.mhw, 'driftwood lies above the usual tide');
});

test('the sand is accounted for: what is built is what was cut, swept in and brought down', () => {
  for (const o of [{}, { preset: 'barrier' }, { preset: 'spits' }]) { const R = coast(o); for (const q of R.B.spans) assert.ok(Math.abs(q.sand - (q.cut + q.shelfSand + q.riverSand) * R.s.sand) < 1, 'a span has what it was given'); assert.ok(R.budget.freed + R.budget.stones + R.budget.mud <= R.budget.cut * 1.001, 'no more set free than was cut'); }
  const kinds = (R) => R.B.spans.filter((q) => q.len > 2000).map((q) => q.kind); assert.ok(kinds(coast({ sand: .2, shelfSand: 300 })).every((k) => k !== 'barrier'), 'too little sand closes no bay'); assert.ok(kinds(coast({ years: 6000 })).includes('barrier'));
  const young = coast({ years: 300 }); assert.ok(!kinds(young).includes('barrier'), 'nor is one closed in three hundred years'); assert.ok(young.budget.cut < A().budget.cut);
});

test('a storm moves sand and makes none, and adding one is the same as having had it', () => {
  const x = { hs: 7, surge: 2.4 }, R = C.generate({ grid: GRID, storms: [x] }), q = R.storms[0]; assert.ok(Math.abs(q.laid - q.taken - q.bluffs * .6) < .02 * q.taken, 'laid down what was taken, and the bluffs’ share'); assert.ok(q.taken > 1e5 && q.reach > q.level); assert.ok(q.breaches.length >= 1 && q.overtopped > 200);
  const b = C.generate({ grid: GRID }); C.weather(b, [x]); assert.deepStrictEqual(b.H, R.H); assert.equal(C.encode(b.s), C.encode(R.s)); const calm = C.generate({ grid: GRID, storms: [{ hs: 2, surge: .2, hours: 6, stage: 1 }] }).storms[0]; assert.ok(calm.taken < q.taken * .3 && !calm.breaches.length);
  assert.deepStrictEqual(Storm.decode(Storm.encode(x)), Storm.settings(x)); const sent = structuredClone(C.light(R)); assert.deepStrictEqual(sent.H, R.H); assert.doesNotThrow(() => C.summary(sent));
});

test('every kind of coast can be made, and each is itself', () => {
  const s = Object.fromEntries(C.PRESET_IDS.map((id) => [id, C.summary(coast({ preset: id }))])); for (const id of C.PRESET_IDS) { const R = coast({ preset: id }); assert.ok(R.H.every(Number.isFinite), id); let land = 0; for (const v of R.H) if (v > 0) land++; land /= R.H.length; assert.ok(land > .25 && land < .75, `${id}: ${land.toFixed(2)} of it land`); const given = R.B.spans.reduce((q, e) => q + e.sand + e.stone, 0); assert.ok(R.B.built < given * 1.1, `${id}: builds ${(R.B.built / 1e6).toFixed(1)} of the ${(given / 1e6).toFixed(1)} million m³ it was given`); }
  assert.ok(s.macrotidal.intertidal > 3 * s.atlantic.intertidal * .8, 'great tides, wide flats'); assert.ok(s.granite.marsh < 1e4 && s.barrier.marsh > 1e6); assert.ok(s.barrier.spans.some((q) => q.kind === 'barrier' && q.len > 4000)); assert.ok(s.spits.spans.some((q) => q.kind === 'spit' && q.len > 1500)); assert.ok(coast({ preset: 'archipelago' }).L.isles.length > 12);
});

test('what is asked of a coast answers: layers, section, fetch, tideline', () => {
  const R = A(); R.fetch = Q.exposed(R, 65); assert.equal(new Set(Q.LAYERS.map((l) => l.id)).size, Q.LAYERS.length); for (const L of Q.LAYERS) if (L.value) for (let k = 0; k < R.H.length; k += 97) assert.ok(Number.isFinite(L.value(R, k)), L.id);
  const q = R.B.spans.find((e) => e.kind === 'barrier' && e.len > 2000), p = R.B.line[(q.a + q.b) >> 1], S = Q.profile(R, p, 300, 600, 0), top = Math.max(...S.filter((d) => d.d > -250 && d.d < 0).map((d) => d.h)); assert.ok(top > R.T.hat + .5, 'the barrier stands above the highest tide'); assert.ok(S[S.length - 1].h < -4); for (const d of S) assert.ok(d.rock <= d.h + 1e-6);
  const d = S.filter((e) => e.d > 20 && e.d < 420).map((e) => e.h); let rises = 0; for (let i = 4; i < d.length; i++) if (d[i] > d[i - 4] + .1) rises++; assert.ok(rises > 2, 'a bar stands off the beach');
  const w = Q.tideline(R.T, 0); assert.equal(w[0], 0); for (let j = 1; j < 64; j++) assert.ok(w[j] >= w[j - 1], 'higher ground has been dry longer');
});

test('a coast goes to the other two renderers as the same ground', () => {
  const R = A(), names = ['', ...Object.keys(PW.BIOMES)], eta = R.T.mlw, { g, p } = C.region(R, names, eta), fine = C.fine(R), l = C.lookout(R); assert.ok(Math.abs(g.exact.height(l.x, l.z) - (fine(l.x, l.z) - eta)) < 1e-4); assert.ok(g.H.length === g.n * g.n && g.sea.some((v) => v) && g.biome.every((b) => b < names.length) && g.H.every(Number.isFinite)); assert.ok(p.island.explore && g.explore.forest > 0); for (let k = 0; k < g.H.length; k += 13) if (g.sea[k]) assert.ok(g.H[k] < 0);
  const high = C.region(R, names, R.T.mhw).g, wet = (r) => r.sea.reduce((a, b) => a + b, 0); assert.ok(wet(high) > wet(g) + 500, 'more of it is sea at high water');
  const w = C.world(R, 1000, PW, { at: [l.x, l.z], level: 0 }); assert.ok(Math.abs(w.height(0, 0) - fine(l.x, l.z)) < 1e-6); const b = w.layout(64); assert.ok(b.brushes.length > 2 && b.brushes.every((q) => PW.BIOMES[q.b])); assert.ok(C.biomeAt(R, 0) in PW.BIOMES);
});

test('the lab is on the page, kept offline, in a layer of the architecture, and reopens its projects', () => {
  const html = read('index.html'), sw = read('sw.js'), order = ['coastkit', 'coastwaves', 'coastgeology', 'coastforms', 'coasttide', 'coaststorm', 'coast', 'coastread', 'coastview', 'coastlab'].map((f) => html.indexOf(`src="${f}.js"`)); assert.ok(order.every((v, i) => v > 0 && (!i || v > order[i - 1]))); assert.ok(html.includes('href="coastlab.css"') && html.indexOf('src="erosion.js"') < order[2] && html.indexOf('src="shell.js"') < order[9]);
  for (const f of ['coastkit', 'coastwaves', 'coastgeology', 'coastforms', 'coasttide', 'coaststorm', 'coast', 'coastread', 'coastview', 'coastlab', 'coastworker']) assert.ok(sw.includes(`'./${f}.js'`), f + ' is cached'); assert.ok(sw.includes("'./coastlab.css'"));
  assert.match(read('projectstore.js'), /OzoneCoastLab\.openSource\(p\.terrain\.source/); assert.match(read('coastlab.js'), /SH\.register\(\{ id: 'coastlab'/); assert.match(read('shell.js'), /Coastal Lab…/);
  for (const m of /importScripts\(([^)]*)\)/.exec(read('coastworker.js'))[1].matchAll(/'([^']+)'/g)) assert.ok(fs.existsSync(path.join(__dirname, '..', m[1])), m[1]);
});
