'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const D = require('../deeplink.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('a place asked for in the address: latitude,longitude, a size within the picker\'s range, a name', () => {
  assert.deepEqual(D.parse('?at=44.65,-63.57&size=500&name=Site%204'), { lat: 44.65, lon: -63.57, size: 500, name: 'Site 4' });
  assert.deepEqual(D.parse('at=44,-63'), { lat: 44, lon: -63, size: null, name: '' });
  assert.equal(D.parse('?at=44.65,-63.57&size=20').size, null); assert.equal(D.parse('?at=44.65,-63.57&size=9000').size, null); assert.equal(D.parse('?at=1,2&size=499.6').size, 500);
  assert.equal(D.parse('?at=1,2&name=' + 'x'.repeat(200)).name.length, 80);
});

test('what is not a place is refused, not repaired', () => {
  for (const s of ['', '?demo', '?at=', '?at=44.65', '?at=44.65,-63.57,10', '?at=91,0', '?at=0,181', '?at=abc,def', '?at=44.65;-63.57', '?at=1e2,5', '?at= ,']) assert.equal(D.parse(s), null, s);
});

test('the OZONE GIS a copy is served under, and none anywhere else', () => {
  assert.equal(D.gisBase({ origin: 'https://gis.example', pathname: '/landscape/' }), 'https://gis.example/ogc/v1');
  assert.equal(D.gisBase({ origin: 'https://gis.example', pathname: '/landscape/games/deadfall/' }), 'https://gis.example/ogc/v1');
  assert.equal(D.gisBase({ origin: 'https://gis.example', pathname: '/app/landscape/index.html' }), 'https://gis.example/app/ogc/v1');
  for (const loc of [{ origin: 'https://x.github.io', pathname: '/o3-landscape/' }, { origin: 'http://localhost:8000', pathname: '/' }, { origin: 'null', pathname: '/landscape/' }, {}, null]) assert.equal(D.gisBase(loc), '');
});

test('the address OZONE GIS writes is read back as the same place', () => {
  const p = { lat: 44.651234, lon: -63.571234, size: 750, name: 'Lot 12 & 13' }, u = D.link('https://gis.example/landscape/', p);
  assert.ok(u.startsWith('https://gis.example/landscape/?at=')); assert.deepEqual(D.parse(u.slice(u.indexOf('?'))), p);
  assert.equal(D.link('https://gis.example/landscape', { lat: 1, lon: 2 }), 'https://gis.example/landscape/?at=1.000000%2C2.000000');
});

test('wiring: loaded before the renderer, kept offline, asked once the splash is done, and offered to the OZONE GIS source', () => {
  const page = read('index.html'); assert.ok(page.indexOf('src="deeplink.js"') > 0 && page.indexOf('src="deeplink.js"') < page.indexOf('src="app.js"'));
  assert.ok(read('sw.js').includes("'./deeplink.js'")); assert.match(read('app.js'), /OzoneDeepLink\.parse\(location\.search\).*HRDEMMapLoader\.openAt\(at\.lat,at\.lon,at\.size,at\.name\)/);
  assert.ok(read('datalayers.js').includes('OzoneDeepLink.gisBase(location)'));
});

test('the OZONE GIS a copy is served by, and the mapping project and scene a link names', () => {
  assert.equal(D.gisRoot({ origin: 'https://gis.example', pathname: '/landscape/' }), 'https://gis.example');
  assert.equal(D.gisRoot({ origin: 'https://gis.example', pathname: '/team/landscape/index.html' }), 'https://gis.example/team');
  assert.equal(D.gisRoot({ origin: 'https://pages.example', pathname: '/o3-landscape/' }), '');
  assert.deepEqual(D.gis('?scene=prm1abc23&project=proj-7'), { project: 'proj-7', scene: 'prm1abc23' });
  assert.deepEqual(D.gis('?project=../secrets&scene=a/b'), { project: '', scene: '' });
  assert.deepEqual(D.gis(''), { project: '', scene: '' });
  assert.match(D.link('https://gis.example/landscape/', { lat: 44.6, lon: -63.5, project: 'proj-7' }), /[?&]project=proj-7$/);
});
