// The exposure model of the Geological Studio (geology.js, pure part): records, edits, history and the recipe file.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../geology.js');
const L = require('../lithos.js');

// A small projector like HRDEMGis.projector: local metres, X east, Z south, about lat0/lon0.
const R = 6371008.8, lat0 = 45.6, lon0 = -63.5, k = Math.PI / 180;
const proj = { toXZ: (lon, lat) => [(lon - lon0) * k * R * Math.cos(lat0 * k), -(lat - lat0) * k * R], toLonLat: (x, z) => [lon0 + x / (k * R * Math.cos(lat0 * k)), lat0 - z / (k * R)] };

test('an exposure is checked: junk refused, kinds kept, ranges clamped, unknown settings dropped', () => {
  assert.equal(M.normExposure(null), null);
  assert.equal(M.normExposure({ kind: 'blob', geometry: [0, 0] }), null);
  assert.equal(M.normExposure({ kind: 'line', geometry: [[0, 0]] }), null, 'a line needs two points');
  assert.equal(M.normExposure({ kind: 'polygon', geometry: [[[0, 0], [1, 1]]] }), null, 'a polygon needs three corners');
  const p = M.normExposure({ kind: 'point', geometry: [3, 4], preset: 'nonsense', scale: 99, settings: { width: 1e6, bogus: 3, form: 'erratic' } });
  assert.equal(p.preset, M.STARTS.point.preset);
  assert.equal(p.scale, 5);
  assert.equal(p.anchor, 'rock');
  assert.ok(!('bogus' in p.settings));
  assert.equal(p.settings.width, 220, 'clamped to the LITHOS range');
  assert.equal(p.settings.form, 'erratic');
  const l = M.normExposure({ kind: 'line', geometry: [[0, 0], [10, 0]] });
  assert.equal(l.anchor, 'world', 'lines and polygons default to compass strike');
});

test('translate and rotate move the geometry and forget the stale longitude/latitude', () => {
  const e = M.normExposure({ kind: 'polygon', geometry: [[[0, 0], [10, 0], [10, 10], [0, 10]]], ll: [[[1, 1]]] });
  const t = M.translate(e, 5, -2);
  assert.deepEqual(t.geometry[0][0], [5, -2]);
  assert.equal(t.ll, null);
  const r = M.rotate(e, Math.PI / 2), c = M.centroidOf(e), c2 = M.centroidOf(r);
  assert.ok(Math.hypot(c[0] - c2[0], c[1] - c2[1]) < 1e-9, 'turns about its own middle');
  const d0 = Math.hypot(e.geometry[0][0][0] - c[0], e.geometry[0][0][1] - c[1]), d1 = Math.hypot(r.geometry[0][0][0] - c[0], r.geometry[0][0][1] - c[1]);
  assert.ok(Math.abs(d0 - d1) < 1e-9);
  const pt = M.normExposure({ kind: 'point', geometry: [0, 0], heading: 0.2 });
  assert.ok(Math.abs(M.rotate(pt, 0.5).heading - 0.7) < 1e-9, 'a point turns its heading');
});

test('history: undo and redo walk the snapshots, a new change clears the redo', () => {
  const H = M.history(3);
  H.push([1]); H.push([1, 2]);
  assert.deepEqual(H.undo([1, 2, 3]), [1, 2]);
  assert.deepEqual(H.redo([1, 2]), [1, 2, 3]);
  H.undo([1, 2, 3]); H.push([9]);
  assert.equal(H.canRedo, false);
  for (let i = 0; i < 10; i++) H.push([i]);
  let n = 0; while (H.undo([0])) n++;
  assert.equal(n, 3, 'the history is bounded');
});

test('the recipe file: GeoJSON in longitude/latitude, read back to the same places and recipes', () => {
  const list = [
    M.normExposure({ kind: 'point', geometry: [12, -30], preset: 'granite', settings: { ...L.BOULDERS.erratic, seed: 77 }, heading: 1.1, name: 'Big erratic' }),
    M.normExposure({ kind: 'line', geometry: [[-40, 20], [0, 25], [60, 10]], preset: 'columns', settings: { seed: 5, height: 14 } }),
    M.normExposure({ kind: 'polygon', geometry: [[[-10, -10], [30, -12], [25, 30], [-15, 25]], [[0, 0], [8, 0], [8, 8]]], preset: 'karst', scale: 1.5, anchor: 'rock' }),
  ];
  const fc = M.toGeoJSON(list, proj, { terrain: 'test' });
  assert.equal(fc.type, 'FeatureCollection');
  assert.equal(fc.features.length, 3);
  const [lon, lat] = fc.features[0].geometry.coordinates; assert.ok(Math.abs(lat - lat0) < 0.01 && Math.abs(lon - lon0) < 0.01, 'written in degrees');
  const ring = fc.features[2].geometry.coordinates[0]; assert.deepEqual(ring[0], ring[ring.length - 1], 'rings are closed');
  const back = M.fromGeoJSON(JSON.parse(JSON.stringify(fc)), proj);
  assert.equal(back.length, 3);
  for (let i = 0; i < 3; i++) {
    const a = list[i], b = back[i];
    assert.equal(b.kind, a.kind); assert.equal(b.preset, a.preset); assert.deepEqual(b.settings, a.settings); assert.equal(b.anchor, a.anchor); assert.equal(b.scale, a.scale);
    const va = M.vertices(a), vb = M.vertices(b);
    assert.equal(va.length, vb.length);
    for (let j = 0; j < va.length; j++) assert.ok(Math.hypot(va[j][0] - vb[j][0], va[j][1] - vb[j][1]) < 1e-3, 'the same place to the millimetre');
  }
  assert.equal(back[0].name, 'Big erratic');
  assert.throws(() => M.fromGeoJSON({ nope: 1 }, proj));
});

test('re-anchoring puts an exposure back from its longitude/latitude when the square is placed differently', () => {
  const e = M.anchor(M.normExposure({ kind: 'point', geometry: [100, -50] }), proj);
  assert.ok(e.ll, 'longitude and latitude are recorded');
  const lon1 = lon0 + 0.001, proj2 = { toXZ: (lon, lat) => [(lon - lon1) * k * R * Math.cos(lat0 * k), -(lat - lat0) * k * R], toLonLat: (x, z) => [lon1 + x / (k * R * Math.cos(lat0 * k)), lat0 - z / (k * R)] };
  const moved = M.reanchor(e, proj2), dx = 0.001 * k * R * Math.cos(lat0 * k);
  assert.ok(Math.abs(moved.geometry[0] - (100 - dx)) < 0.01, 'the same ground, in the new square\'s metres');
});

test('scale: a point grows in all three sizes, a line and a polygon in height (a line also in depth)', () => {
  const base = L.recipe('granite', {});
  const p = M.scaledSettings(M.normExposure({ kind: 'point', geometry: [0, 0], scale: 2 }));
  assert.ok(Math.abs(p.height - L.recipe('granite', {}).height * 2) < 1e-9);
  const g = M.scaledSettings(M.normExposure({ kind: 'polygon', geometry: [[[0, 0], [9, 0], [9, 9]]], scale: 1.5, settings: {} }));
  assert.ok(Math.abs(g.height - L.recipe('granite', {}).height * 1.5) < 1e-9);
  assert.equal(g.width, undefined, 'a polygon\'s footprint is its outline, not a width');
  assert.ok(base.width > 0);
});

test('the signature changes with the recipe and the place, not with the name', () => {
  const e = M.normExposure({ kind: 'point', geometry: [0, 0], name: 'a' });
  assert.equal(M.signature(e), M.signature({ ...e, name: 'b' }));
  assert.notEqual(M.signature(e), M.signature({ ...e, settings: { ...e.settings, dip: 30 } }));
  assert.notEqual(M.signature(e), M.signature(M.translate(e, 1, 0)));
});
