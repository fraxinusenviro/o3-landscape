const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), X = require('../extract.js'), SH = require('../shell.js');
const PW = (() => { global.OzoneIsland = require('../island.js'); return require('../procworld.js'); })(), PL = require('../planet.js');
const islandParams = () => PW.normalize({ size: 1000, seed: 4211, island: global.OzoneIsland.settings({ auto: true }) });
const deps = { island: (params, size, at) => PW.sourceId(PW.normalize({ ...params, size, island: { ...params.island, auto: false, x: at.x, z: at.z } })), planet: (p, at) => PL.sourceId(p, at.lat, at.lon) };
const parsers = { island: (s, n) => PW.parseSource(s, n), planet: (s) => PL.parseSource(s) };

test('the extent is clamped to what each builder takes', () => {
  assert.deepStrictEqual(X.clampExtent('island', 1000), { extent: 1000, clamped: false, why: '' });
  assert.equal(X.clampExtent('island', 20).extent, PW.LIMITS.min); assert.equal(X.clampExtent('island', 99999).extent, PW.LIMITS.max); assert.ok(X.clampExtent('island', 99999).why);
  assert.equal(X.clampExtent('island', 1234.4).extent, 1234); assert.equal(X.clampExtent('island', 'x').extent, 1000);
  assert.equal(X.LIMITS.island.min, PW.LIMITS.min); assert.equal(X.LIMITS.island.max, PW.LIMITS.max); assert.deepStrictEqual(X.SIZES, PW.SIZES);
  // A planet is cut in its own sizes, never more than 0.8 of its radius (planetview.js sizesFor).
  assert.deepStrictEqual(X.sizesFor('planet', { radius: 10000 }), [250, 500, 1000, 2000, 4000]); assert.deepStrictEqual(X.sizesFor('planet', { radius: 1500 }), [250, 500, 1000]);
  assert.equal(X.clampExtent('planet', 1300, { radius: 10000 }).extent, 1000); assert.equal(X.clampExtent('planet', 4000, { radius: 1500 }).extent, 1000); assert.ok(X.clampExtent('planet', 1300, { radius: 10000 }).clamped);
  assert.equal(X.clampExtent('planet', 1000, { radius: 100 }).extent, 0);
});

test('the resolution is the builder’s own rule, and is not a choice', () => {
  for (const s of [100, 250, 256, 257, 640, 999, 1000, 1001, 2000, 4000]) { assert.equal(X.nodesFor(s), PW.nodesFor(s)); assert.ok(Math.abs(X.grid(s).cell - PW.cellFor(s)) < 1e-12); }
  const a = X.grid(1000), b = X.grid(4000), c = X.grid(250);
  assert.equal(a.nodes, 1001); assert.equal(a.cell, 1); assert.equal(b.nodes, 1001); assert.equal(b.cell, 4); assert.equal(c.nodes, 257); assert.ok(c.cell < 1);
  assert.equal(a.engineNodes, 257); assert.ok(Math.abs(a.engineCell - 1000 / 256) < 1e-12); assert.equal(a.fixed, true); assert.match(a.why, /Fixed by the builder/);
  // The hydrology's window is the square and a halo of 150–600 m.
  assert.ok(c.haloM >= 149 && c.haloM <= 152); assert.ok(b.haloM >= 590 && b.haloM <= 610); assert.equal(a.hydroNodes, 257 + 2 * Math.round(600 / a.engineCell));
});

test('only the components a source really has are offered', () => {
  const ids = (k, c) => X.componentsFor(k, c).map((x) => x.id);
  assert.deepStrictEqual(ids('island', {}), ['terrain', 'rivers', 'biomes', 'settlement']); assert.deepStrictEqual(ids('island', { sky: true }), ['terrain', 'rivers', 'biomes', 'settlement', 'sky']);
  assert.deepStrictEqual(ids('planet', {}), ['terrain', 'rivers', 'biomes']); assert.deepStrictEqual(ids('planet', { env: true, sky: true }), ['terrain', 'rivers', 'biomes', 'geology', 'sky']);
  for (const c of X.COMPONENTS) assert.ok(c.name && c.about && c.kinds.length);
  // Terrain cannot be left out; what is not offered is not in the choice at all.
  assert.deepStrictEqual(X.normalizeComponents('island', { terrain: false, biomes: false, geology: true }, {}), { terrain: true, rivers: true, biomes: false, settlement: true });
  assert.deepStrictEqual(X.normalizeComponents('planet', null, { sky: true }), { terrain: true, rivers: true, biomes: true, sky: true });
});

test('the estimate: memory in bytes, time as a class', () => {
  const all = { rivers: true, biomes: true }, e = X.estimate('island', 1000, all, { ready: true });
  assert.equal(e.bytes, Object.values(e.parts).reduce((a, b) => a + b, 0)); assert.ok(e.bytes > 5e6 && e.bytes < 2e8); assert.equal(e.parts.detail, 1001 * 1001 * 4);
  assert.ok(X.estimate('island', 250, all, { ready: true }).bytes < e.bytes); assert.ok(X.estimate('island', 1000, { rivers: false, biomes: false }, { ready: true }).bytes < e.bytes);
  assert.equal(X.estimate('island', 4000, all, { ready: true }).parts.detail, e.parts.detail); // the ground is never sampled finer than 1001 a side
  assert.ok(['short', 'medium', 'long'].includes(e.timeClass)); assert.equal(e.timeLabel, X.TIME_LABEL[e.timeClass]); assert.deepStrictEqual(e.waits, []);
  const cold = X.estimate('planet', 1000, all, {}); assert.equal(cold.timeClass, 'long'); assert.equal(cold.waits.length, 1); assert.ok(cold.seconds > X.estimate('planet', 1000, all, { ready: true }).seconds);
  assert.ok(X.estimate('planet', 1000, all, { ready: true }).seconds > e.seconds); // a planet is made from its noise at every point
  assert.equal(X.vegetationFor('island', 250), 'communities'); assert.equal(X.vegetationFor('planet', 1000), 'forest'); assert.equal(X.vegetationFor('planet', 2000), 'communities');
  assert.equal(X.fmtBytes(512), '1 kB'); assert.equal(X.fmtBytes(3 * 1048576), '3.0 MB'); assert.equal(X.fmtBytes(64 * 1048576), '64 MB'); assert.equal(X.km(250), '250 m'); assert.equal(X.km(4000), '4 km');
});

test('a plan for an island makes the id the builder will make', () => {
  const params = islandParams(), p = X.plan({ kind: 'island', params, at: { x: 2700.4, z: -4800.6 }, extent: 640, components: { biomes: false }, name: '  North   shore ', ctx: { span: 20000, ready: true } }, deps);
  assert.ok(p.ok); assert.deepStrictEqual(p.errors, []); assert.deepStrictEqual(p.at, { x: 2700, z: -4801, auto: false }); assert.equal(p.extent, 640); assert.equal(p.name, 'North shore'); assert.equal(p.components.biomes, false); assert.equal(p.components.terrain, true);
  assert.equal(p.resolution.nodes, 641); assert.equal(p.vegetation, 'communities'); assert.ok(p.estimate.bytes > 0);
  const back = PW.parseSource(p.source, 640); assert.equal(back.island.x, 2700); assert.equal(back.island.z, -4801); assert.equal(back.island.auto, false); assert.equal(back.seed, 4211); assert.equal(back.size, 640);
  // The project's sourceWorld (shell.js) reads the same place off that id.
  const sw = SH.sourceWorld({ source: p.source, width: p.extent }, parsers, 7); assert.equal(sw.kind, 'island'); assert.deepStrictEqual(sw.at, { x: 2700, z: -4801, auto: false }); assert.equal(sw.size, 640);
  // Out of range, off the map, or nowhere.
  const q = X.plan({ kind: 'island', params, at: { x: 99999, z: 0 }, extent: 9000, ctx: { span: 20000 } }, deps); assert.ok(q.ok); assert.equal(q.extent, 4000); assert.equal(q.at.x, 10000); assert.equal(q.notes.length, 2);
  const bad = X.plan({ kind: 'island', params, at: { x: NaN, z: 0 }, extent: 1000 }, deps); assert.equal(bad.ok, false); assert.equal(bad.source, ''); assert.equal(X.plan({ kind: 'lidar' }).ok, false);
});

test('a plan for a planet: its own sizes, the place wrapped, the id planet.js makes', () => {
  const params = PL.normalize({ seed: 9 }), p = X.plan({ kind: 'planet', params, at: { lat: 12.5, lon: 319.75 }, extent: 1900, ctx: { radius: params.radius, env: false, sky: true, ready: true } }, deps);
  assert.ok(p.ok); assert.deepStrictEqual(p.at, { lat: 12.5, lon: -40.25 }); assert.equal(p.extent, 2000); assert.equal(p.notes.length, 1); assert.equal(p.source, PL.sourceId(params, 12.5, -40.25));
  assert.deepStrictEqual(Object.keys(p.components), ['terrain', 'rivers', 'biomes', 'sky']); assert.equal(p.vegetation, 'communities'); assert.equal(p.resolution.cell, 2);
  assert.equal(X.plan({ kind: 'planet', params, at: { lat: 95, lon: 0 }, extent: 1000, ctx: { radius: 10000 } }).at.lat, 90); assert.equal(X.wrapLon(540), 180); assert.equal(X.wrapLon(-181), 179);
  assert.equal(X.plan({ kind: 'planet', params, at: { lat: 0, lon: 0 }, extent: 1000, ctx: { radius: 100 } }).ok, false);
});

test('the sky and the hour that Studio can take', () => {
  const studio = (id) => id !== 'physical';
  assert.deepStrictEqual(X.skyCarry('island', { id: '' }, studio), { id: null, hour: null, any: false }); assert.deepStrictEqual(X.skyCarry('island', { id: 'golden' }, studio), { id: 'golden', hour: null, any: true });
  assert.equal(X.skyCarry('island', { id: 'physical' }, studio).any, false);
  // Noon is under the sun; 15° of longitude is an hour (planetview.js atmSet turns the sun the same way).
  assert.equal(X.solarHour(30, 30), 12); assert.equal(X.solarHour(45, 30), 13); assert.ok(Math.abs(X.solarHour(-170, 170) - (13 + 1 / 3)) < 1e-9); assert.equal(X.solarHour(0, 180), 0);
  for (const hour of [0.75, 8, 13, 19.5, 23.5]) { const lon = -63, sunLon = ((lon - (hour - 12) * 15) % 360 + 360) % 360; assert.ok(Math.abs(X.solarHour(lon, sunLon) - hour) < 1e-9); }
  assert.deepStrictEqual(X.skyCarry('planet', { id: 'natural', sunLon: 30, lon: 52.5 }, studio), { id: null, hour: 13.5, any: true }); assert.deepStrictEqual(X.skyCarry('planet', { id: 'storm', sunLon: 0, lon: 75.1 }, studio), { id: 'storm', hour: 17, any: true });
  assert.equal(X.skyCarry('planet', { id: 'natural' }, studio).any, false);
});

test('the record kept on the project, and the way back from it', () => {
  const params = islandParams(), p = X.plan({ kind: 'island', params, at: { x: 2700, z: 4800 }, extent: 500, components: { settlement: false }, name: 'Cove', ctx: { sky: true, ready: true } }, deps);
  const cam = { x: 2710.5, z: 4790.25, yaw: 1.2, pitch: -0.3, agl: 140, mode: 'fly' }, rec = X.record(p, { when: 99, worldName: 'Isle', camera: cam, sky: { id: 'golden', hour: null, any: true } });
  assert.equal(rec.v, 1); assert.equal(rec.when, 99); assert.equal(rec.extent, 500); assert.equal(rec.source, p.source); assert.deepStrictEqual(rec.at, p.at); assert.deepStrictEqual(rec.camera, cam); assert.equal(rec.sky.id, 'golden');
  assert.deepStrictEqual(rec.resolution, { cell: 1, nodes: 501, engineNodes: 257, engineCell: +(500 / 256).toFixed(4), fixed: true }); assert.equal(rec.components.settlement, false); assert.equal(rec.components.terrain, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rec)), rec); // it is kept as JSON
  assert.equal(X.storeKey(p.source, 500.2), 'ozone.extract.' + p.source + '|500');
  // Back to the island: the same settings, the square where it was, the camera where it stood.
  const sw = { ...SH.sourceWorld({ source: p.source, width: 500 }, parsers, 1), extraction: rec }, t = X.returnTarget(sw);
  assert.equal(t.env, 'island'); assert.equal(PW.sourceId(PW.normalize(t.p)), p.source); assert.deepStrictEqual(t.start, { x: 2710.5, z: 4790.25, yaw: 1.2, pitch: -0.3, agl: 140 });
  // A project from before the dialog has no extraction: it goes back over its square.
  const old = X.returnTarget(SH.sourceWorld({ source: p.source, width: 500 }, parsers, 1)); assert.equal(old.start.x, 2700); assert.equal(old.start.z, 4800); assert.ok(old.start.agl >= 60);
  // Back to a planet: the settings and the place make the same id again.
  const q = PL.normalize({ seed: 9 }), ps = PL.sourceId(q, 12.5, -40.25), g = X.returnTarget({ ...SH.sourceWorld({ source: ps, width: 2000 }, parsers, 5), extraction: { worldName: 'Tethys' } });
  assert.equal(g.env, 'planet'); assert.deepStrictEqual(g.at, { lat: 12.5, lon: -40.25, size: 2000 }); assert.equal(g.name, 'Tethys'); assert.equal(PL.sourceId(g.params, g.at.lat, g.at.lon), ps);
  assert.equal(X.returnTarget(null), null); assert.equal(X.returnTarget({ kind: 'real', params: {}, at: {} }), null); assert.equal(X.returnTarget({ kind: 'island', params: {}, at: { x: 0, z: 0 } }), null);
});

test('components left out are taken off what the builder hands the engine, and nothing is changed in place', () => {
  const proc = { p: { island: {} }, level: 0, height: () => 1, buildings: [{ x: 1 }], roads: [{ line: [] }], env: { rockAt: () => 3 } };
  const info = { source: 's', proc, mapped: { lines: [[[0, 0], [1, 1]]] }, hgrid: { z: new Float32Array(4), n: 2, mappedLine: new Uint8Array(4), mappedWater: new Uint8Array(4), inflow: [1] }, detail: {} };
  const all = X.filterBuild(info, { terrain: true, rivers: true, biomes: true, settlement: true, geology: true }); assert.equal(all.dropPaint, false); assert.equal(all.info.proc, proc); assert.equal(all.info.mapped, info.mapped); assert.equal(all.info.hgrid, info.hgrid);
  const f = X.filterBuild(info, { rivers: false, biomes: false, settlement: false, geology: false });
  assert.equal(f.dropPaint, true); assert.equal(f.info.mapped, null); assert.equal(f.info.hgrid.mappedLine, null); assert.equal(f.info.hgrid.inflow, null);
  assert.equal(f.info.hgrid.mappedWater, info.hgrid.mappedWater); assert.equal(f.info.hgrid.z, info.hgrid.z); // the sea and the lakes are the terrain's: they stay
  assert.deepStrictEqual(f.info.proc.buildings, []); assert.deepStrictEqual(f.info.proc.roads, []); assert.equal(f.info.proc.env, null); assert.equal(f.info.proc.height, proc.height); assert.equal(f.info.proc.p, proc.p); assert.equal(f.info.detail, info.detail);
  assert.equal(proc.buildings.length, 1); assert.ok(proc.env); assert.ok(info.mapped); assert.ok(info.hgrid.mappedLine); // the source's own objects are untouched
  assert.equal(X.filterBuild({ source: 's' }, { rivers: false, settlement: false }).info.source, 's');
});

test('a planet’s square on the little map: its plane, and a colour for every point', () => {
  const p = PL.normalize({ seed: 9 }), w = PL.make(p), north = X.offsetLatLon(PL, w.R, 10, 20, 0, -1000), east = X.offsetLatLon(PL, w.R, 0, 20, 1000, 0);
  assert.ok(Math.abs(north[0] - (10 + 1000 / w.R * 180 / Math.PI)) < 1e-6); assert.ok(Math.abs(north[1] - 20) < 1e-6); // z is south, so −z is north
  assert.ok(Math.abs(east[1] - (20 + 1000 / w.R * 180 / Math.PI)) < 1e-6); assert.ok(Math.abs(east[0]) < 1e-6);
  assert.deepStrictEqual(X.offsetLatLon(PL, w.R, 10, 20, 0, 0).map((v) => +v.toFixed(6)), [10, 20]);
  // The same plane as planet.js lays its square on.
  const P = PL.patch(w, 10, 20, 1000), d = X.planetDir(PL, w.R, 10, 20)(320, -140), e = P.dirAt(320, -140); for (let i = 0; i < 3; i++) assert.ok(Math.abs(d[i] - e[i]) < 1e-12);
  const s = X.planetSampler(PL, w, 10, 20); for (const [x, z] of [[0, 0], [900, -700], [-1500, 1500]]) { const c = s(x, z, 4); assert.equal(c.length, 4); assert.ok(c.every(Number.isFinite)); assert.ok(c.slice(0, 3).every((v) => v >= 0 && v <= 255)); }
  assert.equal(X.previewSpan(1000), 3000); assert.equal(X.previewSpan(100), 600); assert.equal(X.previewSpan(4000, 9000), 9000);
});

test('the files: a pure core that loads without a page, classes of its own, and the old ways kept', () => {
  const js = fs.readFileSync(__dirname + '/../extract.js', 'utf8'), css = fs.readFileSync(__dirname + '/../extract.css', 'utf8');
  assert.equal(typeof X.open, 'undefined'); // the dialog is the browser's part
  for (const m of css.matchAll(/(^|[\s,>+~}])\.([a-z][\w-]*)/g)) assert.match(m[2], /^ozx-/, 'a class of its own: ' + m[2]);
  for (const m of js.matchAll(/class: '([^']+)'/g)) for (const c of m[1].split(/\s+/)) if (c !== 'on') assert.match(c, /^ozx-/, 'a class of its own: ' + c);
  assert.doesNotMatch(js + css, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  // Island Travel and the planet keep the direct way for when this file is not there.
  assert.match(fs.readFileSync(__dirname + '/../islandflight.js', 'utf8'), /OzoneExtract\?\.fromIsland[\s\S]{0,300}else direct\(\)/);
  assert.match(fs.readFileSync(__dirname + '/../planetview.js', 'utf8'), /OzoneExtract\.fromPlanet[\s\S]{0,700}else direct\(\)/);
});
