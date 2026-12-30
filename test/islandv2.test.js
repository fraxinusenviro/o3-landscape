'use strict';
// 1.99: new islands and cities are made on Terrain Lab ground; islands made before keep the ground they had.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const G = require('../terraingen.js'), I = require('../island.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('ids: a v2 island writes g2 and its terrain changes; an older id reads and writes as it always did', () => {
  for (const id of ['12000:maritime:65:75:2:42:0:0:1', '8000:granite:85:75:2:42:0:0:1:e60', '15000:lowlands:65:75:3:42:0:0:1:e40']) {
    const o = I.decode(id); assert.strictEqual(o.g, undefined, id); assert.strictEqual(I.encode(o), id);
  }
  const o = I.settings({ type: 'granite', diameter: 9000, erosion: 60, g: 2, tune: { ridge: 0.9, till: 12.5, cover: 'patchy', bogus: 3 } });
  assert.deepStrictEqual(o.tune, { ridge: 0.9, till: 12.5, cover: 'patchy' });
  const id = I.encode(o); assert.match(id, /:e60:g2:to[a-z0-9-]+$/); assert.match('proc:island:v1:7:1:mixed:' + id, /^proc:island:v1:(\d+):([\d.]+):([a-z]+):([a-z0-9:-]+)$/);
  assert.deepStrictEqual(I.decode(id), o);
  // A city keeps no terrain changes, and a lab hand-off keeps its own landscape.
  assert.strictEqual(I.settings({ city: { preset: 'harbour' }, g: 2, tune: { ridge: 1 } }).tune, undefined);
  assert.match(I.encode(I.settings({ city: { preset: 'harbour' }, g: 2 })), /:c2-.*:g2$/);
});

test('presets: each type is a lab island the diameter across, its sea set to leave about that much land', () => {
  for (const type of Object.keys(I.types)) {
    const o = I.settings({ type, diameter: 12000, erosion: 60, g: 2 }), s = I.labPreset(o, 42, 1);
    assert.strictEqual(s.shape, 'island'); assert.strictEqual(s.extent, 21.5); assert.strictEqual(s.grid, 768);
    assert.ok(s.sea >= 1 && s.sea <= 60, type + ' sea ' + s.sea); assert.ok(s.relief >= 50 && s.relief <= 2500);
    assert.strictEqual(s.ridge, I.PRESETS[type].ridge); assert.strictEqual(I.labCode(o, 42, 1), G.encode(s));
  }
  const hi = I.labPreset(I.settings({ type: 'highlands', diameter: 12000, g: 2 }), 42, 1), lo = I.labPreset(I.settings({ type: 'lowlands', diameter: 12000, g: 2 }), 42, 1);
  assert.ok(hi.relief * (1 - hi.sea / 100) > 3 * lo.relief * (1 - lo.sea / 100), 'highlands stand well above lowlands');
  const t = I.labPreset(I.settings({ type: 'maritime', diameter: 4000, coast: 100, erosion: 0, g: 2, tune: { valley: 2.5 } }), 9, 1);
  assert.strictEqual(t.grid, 512); assert.strictEqual(t.valley, 2.5); assert.strictEqual(t.stream, 0); assert.strictEqual(t.drops, 0); assert.strictEqual(t.octaves, 9);
  assert.ok(G.settings({ extent: 72 }).extent === 72 && G.settings({ extent: 100 }).extent === 72, 'the lab reaches the largest island');
  assert.strictEqual(I.labCode(I.settings({ type: 'maritime' }), 42, 1), null, 'an older island has no lab ground');
});

test('generate: a v2 island is the lab ground, its mainland about the diameter across, the coast all round', () => {
  const o = I.settings({ type: 'maritime', diameter: 5000, erosion: 60, g: 2 }), r = I.generate({ seed: 42, relief: 1, island: o });
  const want = Math.PI * 2.5 * 2.5; assert.ok(Math.abs(r.area - want) / want < 0.2, 'mainland ' + r.area.toFixed(1) + ' km²');
  assert.strictEqual(r.erosion, null, 'the lab wore it; the island does not wear it again');
  const n = r.n; for (let i = 0; i < n; i++) for (const k of [i, (n - 1) * n + i, i * n, i * n + n - 1]) assert.ok(r.sea[k], 'sea at the edge');
  assert.ok(r.streams.length > 50 && r.centres.length > 0);
});

test('cities: a v2 city takes broad relief from a lab landscape at the noise’s height; an older one is unchanged', () => {
  const o = I.settings({ city: { preset: 'harbour' }, g: 2 }), code = I.cityLab(o, 4211), s = G.decode(code);
  assert.strictEqual(s.shape, 'open'); assert.strictEqual(s.grid, 256); assert.strictEqual(s.extent, 12);
  const r = I.generate({ seed: 4211, relief: 1, island: o }); let hi = -1e9; for (let k = 0; k < r.H.length; k++) if (!r.sea[k]) hi = Math.max(hi, r.H[k]);
  assert.ok(r.buildings.length > 3000 && hi < 250, r.buildings.length + ' buildings, top ' + hi.toFixed(0));
  assert.match(read('city.js'), /o\.labSoft\?rel\*\(Rk\*\.03\*o\.labField/);
});

test('wiring: new islands and cities are v2 where they are made; the Terrain section and the lab round trip', () => {
  assert.deepStrictEqual(I.NEW, { erosion: I.EROSION_DEFAULT, gully: I.GULLY_DEFAULT, peat: I.PEAT_DEFAULT, g: 2 });
  const shell = read('shell.js'), view = read('islandview.js'), html = read('index.html'), start = read('startscreen.js'), lab = read('terrainlab.js');
  assert.match(shell, /OzoneIsland\.settings\(\{\.\.\.OzoneIsland\.NEW\}\)/); assert.match(shell, /city:\{preset:'harbour'\},g:2/);
  assert.match((read('procworld.js') + read('procworldui.js')), /island: OzoneIsland\.settings\(\{ \.\.\.OzoneIsland\.NEW \}\)/);
  assert.strictEqual((start.match(/erosion: 60, gully: 60, peat: 60, g: 2 \}/g) || []).length, 4);
  for (const k of I.TUNE) assert.match(html, new RegExp(`data-tune="${k}"`));
  for (const id of ['isTerrain', 'isTuneReset', 'isTuneLab', 'isTerrainOld', 'isTerrainOn']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(view, /TL\.open\(\{settings:s,back:/); assert.match(lab, /if \(o && o\.settings\)/); assert.match(lab, /typeof was === 'function'/);
  assert.match(lab, /I\.settings\(\{ \.\.\.\(cur && !cur\.city \? cur : \{\}\), lab: code \}\)/, 'the hand-off keeps the island’s own settings');
});
