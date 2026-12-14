'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PM = require('../project.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('projectsave: a file carries the sections (state) but not the device history of versions', () => {
  const p = PM.create({ source: 'demo', origin: [0, 0], width: 520, depth: 520 }, 'Demo');
  p.state = { placed: [{ item: 'rock', x: 1, z: 2 }], tour: { pts: [{ x: 0, z: 0, agl: 25 }] } };
  p.versions = [{ id: 'v1', name: 'Option A', at: 1, auto: false }];
  const f = JSON.parse(JSON.stringify(PM.pack(p, { earthworks: '[]' }, {})));
  assert.equal(f.project.versions, undefined, 'versions stay on the device');
  assert.deepEqual(f.project.state, p.state, 'placed models and the flight path travel in the file');
  const back = PM.unpack(f).project; assert.deepEqual(back.state, p.state); assert.equal(PM.normalize(p).versions.length, 1, 'normalize keeps unknown fields');
});

test('projectsave: the store goes through one adapter, and files leave the version blobs out', () => {
  const s = read('projectstore.js');
  assert.match(s, /const LOCAL = \{/); assert.match(s, /function useAdapter\(a\)/);
  for (const m of ['byKey', 'put', 'list', 'get', 'del', 'blobPut', 'blobGet', 'blobDel', 'blobKeys']) assert.ok(new RegExp(`async ${m}\\(`).test(s), 'LOCAL.' + m);
  assert.ok(!/tx\('projects'/.test(s.slice(s.indexOf('const NEED'))), 'nothing past the adapter touches IndexedDB directly');
  assert.equal((s.match(/\.filter\(fileBlob\)/g) || []).length, 4, 'export, packCurrent and both imports leave ver/ blobs alone');
  assert.match(s, /writeLegacy, replace/);
});

test('projectsave: wired in after the store, cached, in the Workspace and the Project ribbon, and not on game pages', () => {
  const html = read('index.html'), i = html.indexOf('"projectstore.js"'), j = html.indexOf('"projectsave.js"'), k = html.indexOf('"workspace.js"');
  assert.ok(i > 0 && j > i && k > j, 'store, then saving, then the workspace');
  assert.match(read('sw.js'), /'\.\/projectsave\.js'/);
  const sv = read('projectsave.js');
  for (const n of ["section('placed'", "section('tour'", "section('camera'"]) assert.ok(sv.includes(n), n);
  assert.match(sv, /window\.OZONE_GAME\) return/); assert.match(sv, /AUTO_KEEP = 5/);
  assert.match(read('workspace.js'), /\['versions', 'Saving and versions'/);
  assert.match(read('datalayers.js'), /fn\('Save', 'save'/); assert.match(read('datalayers.js'), /fn\('Versions', 'history'/);
});
