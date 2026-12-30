'use strict';
// What a published level may carry (games/levelkit.js WHAT IS PUBLIC; tools/check-levels.mjs).
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const LV = require('../games/levelkit.js'), PM = require('../project.js');
const ROOT = path.join(__dirname, '..');
const T = { source: 'hrdem', origin: [44.651, -63.582], width: 600, depth: 600, georef: true };

function job() {
  const p = PM.create(T, 'Site 4');
  p.info = { ...p.info, client: 'A client', number: '2026-010', location: 'Lot 7', author: 'AB', notes: 'call first' };
  p.gis = { project: 'proj-7' }; p.aoi = 'aoi1';
  PM.addLayer(p, { name: 'Wetlands (province)', src: { type: 'arcgis', url: 'https://example.org/arcgis/rest/services/w/MapServer/0', token: 'secret' }, note: 'checked in May' });
  const own = PM.addLayer(p, { name: 'Client boundary', src: { type: 'file', format: 'geojson', file: 'boundary.geojson' } });
  const gis = PM.addLayer(p, { name: 'Field points', src: { type: 'ogc', url: 'https://gis.example/ogc/v1/collections/fd.x' } });
  const pack = PM.pack(p, { paint: 'P', aoi: '{"id":"aoi1","name":"Client site"}' }, { ['layer/' + own.id + '.geojson']: '{"type":"FeatureCollection","features":[]}', ['layer/' + gis.id + '.geojson']: '{}', 'scene/s1': 'data:image/png;base64,AA' });
  pack.project.gis = p.gis; pack.project.aoi = p.aoi; // PM.pack normalizes: keep what a real record would hold
  return { pack, own, gis };
}
const level = (project, extra = {}) => ({ kind: LV.KIND, v: LV.VERSION, id: 'l1', name: 'L1', game: 'botanyblast', terrain: { origin: [44.6, -63.5], width: 600, depth: 600, heights: LV.encodeGrid(new Float32Array(4)) }, project, ...extra });

test('a level never carries the job: details, named area, OZONE GIS link, credentials and notes are left out', () => {
  const { pack } = job(), r = LV.publicProject(pack), P = r.pack.project;
  assert.deepEqual([P.info.client, P.info.number, P.info.location, P.info.author, P.info.notes], ['', '', '', '', '']);
  assert.equal(P.gis, undefined); assert.equal(P.aoi, ''); assert.equal(r.pack.legacy.aoi, undefined); assert.equal(r.pack.legacy.paint, 'P');
  assert.ok(P.layers.every((l) => !l.src.token && !l.note));
  assert.deepEqual(r.left.info.sort(), ['author', 'client', 'location', 'notes', 'number']);
  assert.deepEqual(LV.privateFindings(level(r.pack)), { never: [], own: [] });
  assert.equal(pack.project.info.client, 'A client', 'the project itself is not changed');
});

test('own data layers are left out with their stored text, unless the author asks for them', () => {
  const { pack, own, gis } = job(), out = LV.publicProject(pack), kept = LV.publicProject(pack, { ownData: true });
  assert.deepEqual(out.pack.project.layers.map((l) => l.name), ['Wetlands (province)']);
  assert.deepEqual(Object.keys(out.pack.blobs), ['scene/s1']);
  assert.deepEqual(out.left.layers, ['Client boundary', 'Field points']);
  assert.equal(kept.pack.project.layers.length, 3);
  assert.ok(kept.pack.blobs['layer/' + own.id + '.geojson'] && kept.pack.blobs['layer/' + gis.id + '.geojson']);
  assert.deepEqual(LV.privateFindings(level(kept.pack)), { never: [], own: ['Client boundary', 'Field points'] });
  assert.equal(LV.indexEntry(level(kept.pack), 'l1.o3level').ownData, true);
  assert.equal('ownData' in LV.indexEntry(level(out.pack), 'l1.o3level'), false);
});

test('a level packed without the rule is found out', () => {
  const raw = job().pack; raw.project.layers[0].src.token = 'secret'; // a project file drops credentials itself (project.js pack): put one back
  const f = LV.privateFindings(level(raw));
  assert.ok(f.never.some((s) => /client/.test(s)) && f.never.some((s) => /OZONE GIS/.test(s)) && f.never.some((s) => /named area/.test(s)) && f.never.some((s) => /credential/.test(s)));
  assert.deepEqual(LV.privateFindings(level(null)), { never: [], own: [] });
});

test('the export puts every level through the rule, and the dialog asks about own data', () => {
  const src = fs.readFileSync(path.join(ROOT, 'games/levelkit.js'), 'utf8');
  assert.match(src, /project: LV\.publicProject\(pack, \{ ownData: !!o\.ownData \}\)\.pack/);
  assert.match(src, /id="lvxOwn"/); assert.match(src, /\$g\('lvxOwn'\)\.checked = false/, 'the box starts unticked every time');
});

test('the published levels: nothing private, nothing unlisted; and the checker finds what it should', async () => {
  const { checkLevels } = await import('../tools/check-levels.mjs');
  assert.deepEqual(checkLevels(ROOT), []);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-')), dir = path.join(tmp, 'games', 'g1', 'levels');
  fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'games/levelkit.js'), path.join(tmp, 'games', 'levelkit.js'));
  const write = (name, L) => fs.writeFileSync(path.join(dir, name), zlib.gzipSync(JSON.stringify(L)));
  const { pack } = job();
  write('raw.o3level', level(pack)); write('own.o3level', level(LV.publicProject(pack, { ownData: true }).pack)); write('clean.o3level', level(LV.publicProject(pack).pack)); write('stray.o3level', level(null));
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ levels: [{ id: 'raw', file: 'raw.o3level' }, { id: 'own', file: 'own.o3level' }, { id: 'clean', file: 'clean.o3level' }, { id: 'gone', file: 'gone.o3level' }, { id: 'out', file: '../../../secret.o3level' }] }));
  const found = checkLevels(tmp).join('\n');
  assert.match(found, /raw\.o3level carries the project's client/); assert.match(found, /own\.o3level carries the author's own data/);
  assert.match(found, /stray\.o3level is in the folder but no index\.json lists it/); assert.match(found, /gone\.o3level, which is not there/); assert.match(found, /outside a game's levels folder/);
  assert.ok(!/clean\.o3level/.test(found));
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ levels: [{ id: 'own', file: 'own.o3level', ownData: true }, { id: 'clean', file: 'clean.o3level' }] }));
  fs.rmSync(path.join(dir, 'raw.o3level')); fs.rmSync(path.join(dir, 'stray.o3level'));
  assert.deepEqual(checkLevels(tmp), []);
  fs.rmSync(tmp, { recursive: true, force: true });
});
