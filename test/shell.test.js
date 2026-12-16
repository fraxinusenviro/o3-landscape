const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), SH = require('../shell.js');
const PW = (() => { global.OzoneIsland = require('../island.js'); return require('../procworld.js'); })(), PL = require('../planet.js');

test('three environments, in order, each with two ways in', () => {
  assert.deepStrictEqual(SH.ENVIRONMENTS.map((e) => e.id), ['studio', 'island', 'planet']);
  for (const e of SH.ENVIRONMENTS) { assert.ok(e.name && e.tag && e.about); assert.equal(e.actions.length, 2); }
});
test('the environment in front: Home over a lab over a planet over island travel over Studio', () => {
  assert.equal(SH.environmentOf({}), 'studio'); assert.equal(SH.environmentOf({ flight: true }), 'island'); assert.equal(SH.environmentOf({ planet: true, flight: true }), 'planet');
  assert.equal(SH.environmentOf({ lab: true, planet: true }), 'lab'); assert.equal(SH.environmentOf({ home: true, lab: true, planet: true }), 'home');
});
test('a resource registers once, and a second registration replaces it', () => {
  const n = SH.RESOURCES.length; SH.register({ id: 'tlab', name: 'Test Lab', open() {} }); SH.register({ id: 'tlab', name: 'Test Lab 2', open() {} });
  assert.equal(SH.RESOURCES.length, n + 1); assert.equal(SH.resource('tlab').name, 'Test Lab 2'); assert.equal(SH.resource('tlab').group, 'lab'); assert.equal(SH.register({ name: 'no id' }), null);
});
test('a terrain is named for what it is', () => {
  assert.equal(SH.kindOfSource('demo'), 'demo'); assert.equal(SH.kindOfSource('proc:island:v1:7:1:mixed:x'), 'island'); assert.equal(SH.kindOfSource('proc:hills:7:1:0:mixed'), 'generated');
  assert.equal(SH.kindOfSource('planet:1:2'), 'planet'); assert.equal(SH.kindOfSource('hrdem-dtm'), 'real'); assert.equal(SH.kindOfSource('my.tif'), 'file');
});
const isl = (seed, x, z) => ({ seed, relief: 1, forest: 'mixed', island: { diameter: 12000, type: 'maritime', coast: 0.5, forestCover: 0.7, settlement: 1, townSeed: 3, x, z, auto: false } });
test('worlds: one island however many squares were opened on it; planets by their settings; newest first', () => {
  const aois = [{ id: 'a', kind: 'procedural', name: 'Bay', proc: isl(7, 0, 0), size: 1000, opened: 10 }, { id: 'b', kind: 'procedural', name: 'Hill', proc: isl(7, 900, -400), size: 2000, opened: 30 },
    { id: 'c', kind: 'procedural', name: 'Other', proc: isl(8, 0, 0), size: 1000, opened: 20 }, { id: 'd', kind: 'planet', name: 'Landing', pname: 'Tethys', planet: { seed: 5, radius: 60 }, lat: 10, lon: 20, size: 1000, opened: 25 },
    { id: 'e', kind: 'procedural', name: 'Old hills', proc: { seed: 1, landform: 'hills' }, size: 500, opened: 99 }, { id: 'f', name: 'Wentworth', lat: 45.6, lon: -63.5, size: 500, opened: 5 }];
  const w = SH.worlds(aois); assert.deepStrictEqual(w.map((x) => [x.env, x.name, x.squares]), [['island', 'Hill', 2], ['planet', 'Tethys', 1], ['island', 'Other', 1]]);
  assert.deepStrictEqual(w[0].at, { x: 900, z: -400, size: 2000 }); assert.equal(SH.islandKey(isl(7, 0, 0)), SH.islandKey(isl(7, 5, 5))); assert.notEqual(SH.islandKey(isl(7, 0, 0)), SH.islandKey(isl(8, 0, 0)));
});
test('recents: projects, areas with no project yet, and worlds, together and newest first', () => {
  const projects = [{ id: 'p1', name: 'Mill brook', aoi: 'f', opened: 50, terrain: { source: 'hrdem', origin: [45.6, -63.5], width: 500, georef: true }, thumb: 'data:x' }, { id: 'p2', name: '', updated: 1, terrain: { source: 'demo', width: 1200 } }];
  const aois = [{ id: 'f', name: 'Wentworth', lat: 45.6, lon: -63.5, size: 500, opened: 5 }, { id: 'g', name: 'Unbound', lat: 44, lon: -64, size: 1000, opened: 40 }, { id: 'b', kind: 'procedural', name: 'Hill', proc: isl(7, 1, 2), size: 2000, opened: 30 }];
  const r = SH.recents(projects, aois); assert.deepStrictEqual(r.map((x) => x.type + ':' + x.name), ['project:Mill brook', 'area:Unbound', 'area:Hill', 'world:Hill', 'project:Untitled']);
  assert.equal(r[0].env, 'studio'); assert.equal(r[0].where, '45.600°, -63.500°'); assert.match(r[0].sub, /500 m · LiDAR terrain/); assert.equal(r[3].env, 'island'); assert.equal(SH.recents(projects, aois, 2).length, 2);
});
test('a square of an island or a planet remembers its world; real terrain has none', () => {
  const p = PW.normalize({ size: 1000, seed: 4211, island: global.OzoneIsland.settings({ auto: false, x: 2700, z: 4800 }) }), src = PW.sourceId(p), parsers = { island: (s, n) => PW.parseSource(s, n), planet: (s) => PL.parseSource(s) };
  const o = SH.sourceWorld({ source: src, width: 1000 }, parsers, 123); assert.equal(o.kind, 'island'); assert.equal(o.v, 1); assert.deepStrictEqual(o.at, { x: 2700, z: 4800, auto: false }); assert.equal(String(o.params.seed), '4211'); assert.equal(o.size, 1000); assert.equal(o.extracted, 123); assert.ok(!('x' in o.params.island));
  const q = PL.normalize({ seed: 9 }), ps = PL.sourceId(q, 12.5, -40.25), g = SH.sourceWorld({ source: ps, width: 2000 }, parsers, 5); assert.equal(g.kind, 'planet'); assert.deepStrictEqual(g.at, { lat: 12.5, lon: -40.25 }); assert.equal(g.params.seed, 9); assert.equal(PL.sourceId(g.params, g.at.lat, g.at.lon), ps); // the way back makes the same id
  assert.equal(SH.sourceWorld({ source: 'hrdem', width: 500 }, parsers), null); assert.equal(SH.sourceWorld({ source: 'demo' }, parsers), null); assert.equal(SH.sourceWorld({ source: 'planet:garbage' }, parsers), null);
});
test('design environments: every one names ribbon tabs that exist, and none is empty', () => {
  const studio = fs.readFileSync('studio.js', 'utf8') + fs.readFileSync('datalayers.js', 'utf8') + fs.readFileSync('atmosphere-studio.js', 'utf8'), modes = require('../plancad.js').MODE_IDS;
  assert.deepStrictEqual(SH.DESIGN_ENVS.map((e) => e.id), ['explore', 'terrain', 'hydrology', 'vegetation', 'geology', 'atmosphere', 'infrastructure', 'objects', 'analysis', 'presentation', 'all']);
  for (const e of SH.DESIGN_ENVS) { assert.ok(e.name && e.about && e.icon, e.id); for (const t of [...(e.tabs || []), ...(e.tab ? [e.tab] : [])]) { const [tab, mode] = t.split(':'); assert.ok(studio.includes(`id: '${tab}'`), `${e.id}: no ribbon tab ${tab}`); if (mode) assert.ok(modes.includes(mode), `${e.id}: no design mode ${mode}`); } }
  for (const t of SH.ALWAYS) assert.ok(studio.includes(`id: '${t}'`));
});
test('a design environment offers Home, Project and its own tabs; All offers everything; Explore none of its own', () => {
  const all = ['home', 'project', 'view', 'terrain', 'design', 'vegetation', 'water', 'analysis', 'atmosphere'];
  assert.deepStrictEqual(SH.tabsFor('hydrology', all), ['home', 'project', 'design', 'water']); assert.deepStrictEqual(SH.tabsFor('explore', all), ['home', 'project']); assert.equal(SH.tabsFor('all', all), null);
  assert.deepStrictEqual(SH.landing('hydrology'), { tab: 'water', mode: null }); assert.deepStrictEqual(SH.landing('geology'), { tab: 'design', mode: 'geology' }); assert.deepStrictEqual(SH.landing('infrastructure'), { tab: 'design', mode: 'road' }); assert.deepStrictEqual(SH.landing('presentation'), { tab: 'view', mode: null }); assert.deepStrictEqual(SH.landing('objects'), { tab: 'home', mode: null });
});
test('a tab picked by hand says which environment the work is in', () => {
  assert.equal(SH.envForTab('water', null, 'terrain'), 'hydrology'); assert.equal(SH.envForTab('design', 'road', 'terrain'), 'infrastructure'); assert.equal(SH.envForTab('design', 'earthworks', 'terrain'), 'terrain');
  assert.equal(SH.envForTab('home', null, 'geology'), 'geology'); assert.equal(SH.envForTab('project', null, 'geology'), 'geology'); assert.equal(SH.envForTab('water', null, 'all'), 'all'); assert.equal(SH.envForTab('design', 'biomes', null), 'vegetation'); assert.equal(SH.envForTab('nowhere', null, 'terrain'), 'all');
});
test('the page loads the shell after what it starts, and the service worker keeps its files', () => {
  const html = fs.readFileSync('index.html', 'utf8'), sw = fs.readFileSync('sw.js', 'utf8'), at = (f) => html.indexOf(`<script src="${f}"`);
  for (const f of ['controls.js', 'shell.js', 'assetlib.js']) { assert.ok(at(f) > 0, f + ' is not loaded'); assert.ok(sw.includes(`'./${f}'`), f + ' is not in the service worker'); }
  assert.ok(html.includes('href="shell.css"') && sw.includes("'./shell.css'"));
  assert.ok(at('controls.js') < at('app.js') && at('controls.js') < at('islandtravel.js') && at('controls.js') < at('planetview.js'), 'controls.js comes before the three renderers');
  for (const f of ['startscreen.js', 'planetview.js', 'islandview.js', 'studio.js', 'vegapp.js', 'launch.js']) assert.ok(at(f) < at('shell.js'), f + ' before shell.js'); assert.ok(at('shell.js') < at('assetlib.js'));
  assert.ok(fs.readFileSync('app.js', 'utf8').includes('OzoneShell.home()'), 'the engine opens on Home');
});
