'use strict';
// Projects kept with an OZONE GIS mapping project (gisstore.js): the parts with no browser in them, and the wiring.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const G = require('../gisstore.js'), PM = require('../project.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const T = { source: 'hrdem', origin: [44.651, -63.582], width: 600, depth: 600, georef: true };

test('what a list shows of a scene', () => {
  const p = PM.create(T, 'Ridge'); p.thumb = 'data:image/jpeg;base64,AAAA';
  const m = G.meta(p);
  assert.deepEqual(m, { base: null, name: 'Ridge', terrain_key: p.key, terrain: { source: 'hrdem', origin: [44.651, -63.582], width: 600, depth: 600, georef: true }, thumb: p.thumb, updated: p.updated });
  assert.equal(G.meta({ ...p, name: '  ' }).name, 'Untitled terrain');
  assert.equal(G.meta(p, 1234).base, 1234, 'a save names the stored copy it was made on top of');
});

test('the same project packed twice reads the same, and any change to what it holds does not', () => {
  const p = PM.create(T, 'Ridge'), a = PM.pack(p, { paint: 'x' }, { 'layer/a.geojson': '{}' });
  const later = PM.pack({ ...p, updated: p.updated + 5000, opened: 99 }, { paint: 'x' }, { 'layer/a.geojson': '{}' });
  assert.equal(G.signature(a), G.signature(later));
  assert.notEqual(G.signature(a), G.signature(PM.pack(p, { paint: 'y' }, { 'layer/a.geojson': '{}' })));
  assert.notEqual(G.signature(a), G.signature(PM.pack(p, { paint: 'x' }, { 'layer/a.geojson': '{"a":1}' })));
  assert.notEqual(G.signature(a), G.signature(PM.pack({ ...p, name: 'Ridge 2' }, { paint: 'x' }, { 'layer/a.geojson': '{}' })));
});

test('looking at a project is not changing it: the camera and a picture taken again do not count, a first picture and a placed model do', () => {
  const p = { ...PM.create(T, 'Ridge'), thumb: 'data:image/jpeg;base64,AAAA', state: { camera: { x: 1 }, placed: [{ item: 'bench' }] } }, sig = (q) => G.signature(PM.pack(q, {}, {}));
  assert.equal(sig(p), sig({ ...p, state: { ...p.state, camera: { x: 99, yaw: 2 } } }));
  assert.equal(sig(p), sig({ ...p, thumb: 'data:image/jpeg;base64,BBBB' }));
  assert.notEqual(sig({ ...p, thumb: '' }), sig(p), 'the first picture is sent');
  assert.notEqual(sig(p), sig({ ...p, state: { ...p.state, placed: [{ item: 'bench' }, { item: 'sign' }] } }));
});

test('which copy is opened: the newer whole copy, and the device keeps a tie', () => {
  assert.equal(G.takeRemote(null, { updated: 5 }), true);
  assert.equal(G.takeRemote({ updated: 5 }, { updated: 9 }), true);
  assert.equal(G.takeRemote({ updated: 9 }, { updated: 9 }), false);
  assert.equal(G.takeRemote({ updated: 9 }, { updated: 5 }), false);
  assert.equal(G.takeRemote({ updated: 9 }, null), false);
});

test('a refused save: what stops sending for the session and what is tried again', () => {
  for (const s of [409, 403, 404, 413]) assert.equal(G.refusal(s).stop, true, String(s));
  for (const s of [0, 401, 500, 503]) assert.equal(G.refusal(s).stop, false, String(s));
  for (const s of [409, 403, 413, 0, 500]) assert.match(G.refusal(s).text, /this device/i, String(s));
});

test('the wiring: loaded after the project store, cached, asked at start, and silent off an OZONE GIS', () => {
  const page = read('index.html');
  assert.ok(page.indexOf('src="projectsave.js"') < page.indexOf('src="gisstore.js"') && page.indexOf('src="deeplink.js"') < page.indexOf('src="gisstore.js"'));
  assert.match(read('sw.js'), /'\.\/gisstore\.js'/);
  assert.match(read('app.js'), /OzoneGisStore\.openLinked\(\)/);
  const src = read('gisstore.js');
  assert.match(src, /gisRoot\(root\.location\); if \(!base\) return;/, 'does nothing where no OZONE GIS serves it');
  assert.match(src, /root\.OZONE_GAME\) return;/, 'and nothing on a game page');
  assert.ok(!/token|Authorization/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'the sign-in is the site\'s own: no credential is handled here');
  const store = read('projectstore.js');
  assert.match(store, /packFile/); assert.match(store, /opts\.quiet/);
});

test('where a project is kept is read each time it is asked, and one send runs at a time', () => {
  const src = read('gisstore.js');
  assert.ok(!/useAdapter\(Object\.assign/.test(src), 'Object.assign would freeze the label at what it first said');
  assert.match(src, /\.\.\.local, id: 'gis',\s+get label\(\)/);
  assert.match(src, /\(G\.run \|\| Promise\.resolve\(\)\)\.then\(\(\) => send\(now\)\)/);
});
