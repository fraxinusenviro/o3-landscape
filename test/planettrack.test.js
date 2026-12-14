'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PT = require('../planettrack.js');

const R = 10000, M = R * Math.PI / 180; // metres in a degree of latitude
const north = (m) => m / M;

test('track: points are spaced, straight lines kept to their ends, ORBIT and jumps break the line', () => {
  const T = PT.create();
  assert.equal(PT.step(T, 0, 0, 'orbit', R), false); assert.equal(T.segs.length, 0);
  assert.equal(PT.step(T, 0, 0, 'walk', R, 1000), true); assert.equal(T.segs.length, 1);
  assert.equal(PT.step(T, north(2), 0, 'walk', R), false, 'under the spacing: nothing added');
  // A straight walk north, 5 m a step: the line keeps a start and an end (and a point each 80 m or so).
  for (let i = 1; i <= 10; i++) PT.step(T, north(5 * i), 0, 'walk', R);
  assert.ok(T.segs[0].p.length / 2 <= 3, 'straight: ' + T.segs[0].p.length / 2 + ' points');
  assert.ok(Math.abs(T.segs[0].p[T.segs[0].p.length - 2] - north(50)) < 1e-4, 'the end moved along');
  // A turn keeps the corner.
  for (let i = 1; i <= 4; i++) PT.step(T, north(50), north(5 * i), 'walk', R);
  const n = T.segs[0].p.length / 2; assert.ok(n >= 3, 'a corner kept');
  // Changing the way of travel in place: a new piece that starts where the walk ended.
  PT.step(T, north(50), north(60), 'drive', R);
  assert.equal(T.segs.length, 2); assert.equal(T.segs[1].m, 'drive'); assert.deepEqual(T.segs[1].p.slice(0, 2), T.segs[0].p.slice(-2));
  // A jump (farther than a drive goes in one look): a new piece, not joined.
  PT.step(T, north(3000), 0, 'drive', R); assert.equal(T.segs.length, 3); assert.equal(T.segs[2].p.length, 2);
  PT.step(T, north(3000), 0, 'orbit', R); assert.equal(T.cur, null);
  const s = PT.stats(T, R); assert.ok(s.walk > 65 && s.walk < 75, 'walked ' + s.walk); assert.ok(s.drive > 35 && s.drive < 45, 'driven ' + s.drive); assert.equal(s.pieces, 3);
});

test('track: kept as text and read back; bad text gives an empty log; GeoJSON by way of travel', () => {
  const T = PT.create(); for (let i = 0; i < 30; i++) PT.step(T, north(30 * i), north(i % 2 ? 40 : 0), 'fly', R, 5);
  const U = PT.parse(PT.serialize(T)); assert.deepEqual(U.segs.map((g) => g.p), T.segs.map((g) => g.p)); assert.equal(U.n, T.segs.reduce((a, g) => a + g.p.length / 2, 0));
  assert.equal(PT.parse('nonsense').segs.length, 0); assert.equal(PT.parse('{"segs":[{"m":"swim","p":[0,0]},{"m":"walk","p":[1]}]}').segs.length, 0);
  const G = PT.geojson(T, 'x', R); assert.equal(G.type, 'FeatureCollection'); assert.equal(G.features[0].properties.mode, 'fly'); assert.equal(G.features[0].geometry.type, 'LineString');
  assert.deepEqual(G.features[0].geometry.coordinates[1], [T.segs[0].p[3], T.segs[0].p[2]], 'longitude first');
  assert.ok(G.features[0].properties.length_m > 800);
});

test('track: trimmed oldest first past MAX points', () => {
  const T = PT.create(); let added = 0;
  for (let k = 0; added < PT.MAX + 2000; k++) { PT.step(T, 0, 0, 'orbit', R); const first = T.segs[0]; for (let i = 0; i < 200; i++) { if (PT.step(T, north(30 * i), (i % 2 ? north(25) : 0) + k * 0.01, 'walk', R)) added++; } if (k === 0) assert.ok(first === undefined); }
  assert.ok(T.n <= PT.MAX, 'kept ' + T.n); assert.ok(T.n > PT.MAX - 400, 'kept ' + T.n); assert.ok(T.segs.length > 1);
  assert.equal(T.n, T.segs.reduce((a, g) => a + g.p.length / 2, 0), 'the count matches');
});

test('track: wired into the globe (script loaded, precached, drawn on the maps)', () => {
  const fs = require('fs'), path = require('path'), r = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const html = r('index.html'), pv = r('planetview.js');
  assert.ok(html.indexOf('planettrack.js') > 0 && html.indexOf('planettrack.js') < html.indexOf('planetview.js'));
  assert.ok(r('sw.js').includes("'./planettrack.js'"));
  for (const id of ['gvTrackOn', 'gvTrackMap', 'gvTrackGlobe', 'gvMini', 'gvMiniCv', 'gvGo', 'gvGoBtn']) assert.ok(pv.includes(`id="${id}"`), id);
  assert.ok(/trackPaint\(x, mapXY/.test(pv), 'the map draws the track');
});
