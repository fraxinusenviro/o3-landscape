const test = require('node:test'), assert = require('node:assert');
const G = require('../geodata.js');
const BB = { west: -63.51, south: 45.09, east: -63.49, north: 45.11 };

test('an ArcGIS REST address is read as a directory, a service or a layer', () => {
  const root = 'https://h.example/arcgis/rest/services';
  assert.equal(G.parseArcgisUrl(root).level, 'root'); assert.equal(G.parseArcgisUrl(root + '/PLAN').level, 'folder');
  const s = G.parseArcgisUrl(root + '/PLAN/Parcels/MapServer?f=json'); assert.equal(s.level, 'service'); assert.equal(s.kind, 'MapServer');
  const l = G.parseArcgisUrl(root + '/PLAN/Parcels/FeatureServer/3/'); assert.equal(l.level, 'layer'); assert.equal(l.layerId, 3);
  assert.throws(() => G.parseArcgisUrl('https://h.example/not-arcgis'), /rest\/services/);
});
test('a feature query asks for the square, in lon/lat, as GeoJSON', () => {
  const u = new URL(G.arcgisQueryUrl('https://h.example/arcgis/rest/services/A/MapServer/0', BB, 2000)); const q = u.searchParams;
  assert.equal(q.get('outSR'), '4326'); assert.equal(q.get('resultOffset'), '2000'); assert.equal(q.get('geometry').split(',').length, 4); assert.match(q.get('f'), /geojson/i);
});
test('WMS 1.3.0 in EPSG:4326 writes the box latitude first; 1.1.1 longitude first', () => {
  const a = new URL(G.wmsUrl({ url: 'https://h.example/wms', layers: 'dtm', version: '1.3.0' }, BB, 512, 512)).searchParams, b = new URL(G.wmsUrl({ url: 'https://h.example/wms', layers: 'dtm', version: '1.1.1' }, BB, 512, 512)).searchParams;
  const nums = (q) => (q.get('BBOX') || q.get('bbox')).split(',').map(Number); assert.deepEqual(nums(a), [45.09, -63.51, 45.11, -63.49]); assert.deepEqual(nums(b), [-63.51, 45.09, -63.49, 45.11]);
});
test('tiles cover the square and stay under the pixel budget', () => {
  const c = G.xyzCover(BB, 45.1, 1570, 2048); assert.ok(c.tiles.length >= 1 && c.tiles.length <= 200); assert.ok(c.z >= 3 && c.z <= 19);
  assert.equal(G.xyzUrl('https://t/{z}/{y}/{x}.png', 5, 6, 7), 'https://t/5/7/6.png');
});
test('Esri JSON becomes GeoJSON, a ring a polygon and a path a line', () => {
  const gj = G.esriToGeoJSON({ features: [{ attributes: { A: 1 }, geometry: { rings: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }, { attributes: {}, geometry: { paths: [[[0, 0], [1, 1]]] } }, { attributes: {}, geometry: { x: 2, y: 3 } }] });
  assert.deepEqual(gj.features.map((f) => f.geometry.type.replace('Multi', '')), ['Polygon', 'LineString', 'Point']); assert.equal(gj.features[0].properties.A, 1);
});
const GJ = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'A', cls: 'x' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]] } },
  { type: 'Feature', properties: { name: 'B', cls: 'y' }, geometry: { type: 'LineString', coordinates: [[-50, -50], [50, -50]] } },
  { type: 'Feature', properties: { name: 'C', cls: 'x' }, geometry: { type: 'Point', coordinates: [-80, 80] } },
  { type: 'Feature', properties: { name: 'far' }, geometry: { type: 'Point', coordinates: [9000, 9000] } }, { type: 'Feature', properties: {}, geometry: null }] };
const local = () => G.toLocal(G.flatten(GJ), (lon, lat) => [lon, lat], 400, 400);
test('features are flattened and kept only where they touch the square', () => { assert.equal(G.flatten(GJ).length, 4); assert.deepEqual(local().map((p) => p.props.name), ['A', 'B', 'C']); });
test('a click finds the polygon it is in, the line it is near, and nothing on bare ground', () => {
  const L = local(); assert.equal(G.hit(L, 50, 50, 2).props.name, 'A'); assert.equal(G.hit(L, 0, -51, 3).props.name, 'B'); assert.equal(G.hit(L, -80, 79, 3).props.name, 'C'); assert.equal(G.hit(L, -150, -150, 3), null);
});
test('areas and lengths are in the frame’s metres', () => { assert.equal(Math.abs(G.ringArea([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]])), 10000); assert.equal(G.lineLength([[0, 0], [3, 4]]), 5); });
test('fields are listed and a field classifies into colours', () => {
  const L = local(), f = G.fieldsOf(L); assert.ok(f.names.includes('cls')); const c = G.classify(L, 'cls', ['#111111', '#222222', '#333333']); assert.ok(c);
});
test('CSV with latitude and longitude columns becomes points, and bad rows are counted', () => {
  const gj = G.csvToGeoJSON('name,lat,lon\nA,45.1,-63.5\nB,,\nC,45.2,-63.6\n'); assert.equal(gj.features.length, 2); assert.equal(gj.skipped, 1); assert.deepEqual(gj.features[0].geometry.coordinates, [-63.5, 45.1]);
  assert.throws(() => G.csvToGeoJSON('a,b\n1,2\n'));
});
test('GeoJSON text that is not a feature collection is refused with a reason', () => { assert.throws(() => G.readGeoJSON('{"type":"Nothing"}')); assert.throws(() => G.readGeoJSON('not json')); assert.equal(G.readGeoJSON(JSON.stringify(GJ.features[0])).features.length, 1); });
test('every catalogue entry names a kind and a source', () => { for (const c of G.CATALOG) { assert.ok(c.name && c.group, c.name); if (c.service) { assert.match(c.service, /^https:\/\/.*\/rest\/services(\/|$)/, c.name); continue; } assert.ok(['raster', 'vector'].includes(c.kind), c.name); assert.ok(c.src && c.src.type && /^https:\/\//.test(c.src.url), c.name); } });
