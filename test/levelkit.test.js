const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib'), LV = require('../games/levelkit.js');
test('a height grid comes back within half a centimetre, NaN kept', () => {
  const a = new Float32Array(1000); for (let i = 0; i < a.length; i++) a[i] = 12.3 + Math.sin(i * 0.07) * 40 + i * 0.001; a[17] = NaN;
  const o = LV.encodeGrid(a), b = LV.decodeGrid(JSON.parse(JSON.stringify(o)));
  assert.equal(o.step, 0.01); assert.ok(Number.isNaN(b[17]));
  for (let i = 0; i < a.length; i++) if (i !== 17) assert.ok(Math.abs(a[i] - b[i]) <= 0.0051, i + ': ' + a[i] + ' vs ' + b[i]);
});
test('a grid with a range over 655 m takes a coarser step and still round-trips to it', () => { const a = Float32Array.from([0, 300, 1200, 50]), o = LV.encodeGrid(a), b = LV.decodeGrid(o); assert.ok(o.step > 0.01); for (let i = 0; i < 4; i++) assert.ok(Math.abs(a[i] - b[i]) <= o.step / 2 + 1e-6); });
test('masks are kept byte for byte', () => { const u = Uint8Array.from([0, 1, 255, 7, 0, 0, 3]); assert.deepEqual([...LV.decodeBytes(JSON.parse(JSON.stringify(LV.encodeBytes(u))))], [...u]); });
test('a level read back: names, settings in range, a plain reason when it is not one', () => {
  const L = { kind: LV.KIND, v: 1, name: 'Level 1 · Test', game: 'botanyblast', settings: { mode: 'survey', minutes: 999, count: 3, seed: 42.7 }, terrain: { width: 1000, origin: [44.6, -63.6], heights: LV.encodeGrid(new Float32Array(4)) } };
  const v = LV.validate(JSON.stringify(L)); assert.equal(v.id, 'level-1-test'); assert.equal(v.settings.mode, 'survey'); assert.equal(v.settings.minutes, 60); assert.equal(v.settings.count, 8); assert.equal(v.settings.seed, 42);
  assert.throws(() => LV.validate('{"kind":"other"}'), /not an OZONE game level/); assert.throws(() => LV.validate('nope'), /not JSON/);
  assert.throws(() => LV.validate({ ...L, v: 99 }), /newer version/); assert.throws(() => LV.validate({ ...L, terrain: null }), /no terrain/);
  assert.equal(LV.normSettings({}).count, null); assert.equal(LV.normSettings({}).seed, null); assert.equal(LV.normSettings({}).minutes, 10);
});
test('a level has ground of its own, never the square it came from', () => { const T = LV.terrainOf({ id: 'level-1', terrain: { origin: [44.64053, -63.62022], width: 1000 } }); assert.equal(T.source, 'level:level-1'); assert.equal(T.depth, 1000); assert.ok(T.georef); });
test('every published level is listed with a file that is there and reads back as a level', () => {
  const fs = require('fs'), path = require('path'), games = JSON.parse(fs.readFileSync(path.join(__dirname, '../games/index.json'), 'utf8')).games;
  assert.ok(games.length >= 1);
  for (const g of games) { const dir = path.join(__dirname, '..', g.dir, 'levels'), idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    for (const e of idx.levels) { let b = fs.readFileSync(path.join(dir, e.file)); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b); const L = LV.validate(b.toString('utf8')); if (!e.file.startsWith('../')) assert.equal(L.game, g.id, e.file); /* a level shared from another game's folder was made for that game */ assert.equal(L.id, e.id, e.file); const h = LV.decodeGrid(L.terrain.heights); assert.equal(h.length, 257 * 257); assert.ok(h.every(Number.isFinite)); } }
});
test('a polygon is clipped to the box, keeping what is inside', () => {
  const r = LV.clipRing([[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]], [-2, -3, 4, 5]); const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]);
  assert.equal(Math.min(...xs), -2); assert.equal(Math.max(...xs), 4); assert.equal(Math.min(...ys), -3); assert.equal(Math.max(...ys), 5);
  assert.equal(LV.clipRing([[20, 20], [30, 20], [30, 30], [20, 20]], [0, 0, 1, 1]), null);
});
test('features trimmed: outside dropped, inside rounded, lines keep the runs that enter the box', () => {
  const b = [0, 0, 1, 1], fs = LV.trimFeatures([
    { type: 'Feature', properties: { a: 1 }, geometry: { type: 'Polygon', coordinates: [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]] } },
    { type: 'Feature', properties: { a: 2 }, geometry: { type: 'Polygon', coordinates: [[[7, 7], [8, 7], [8, 8], [7, 7]]] } },
    { type: 'Feature', properties: { a: 3 }, geometry: { type: 'LineString', coordinates: [[-3, 0.5], [-2, 0.5], [0.5123456789, 0.5], [3, 0.5], [9, 0.5]] } }], b);
  assert.deepEqual(fs.map((f) => f.properties.a), [1, 3]); assert.equal(fs[1].geometry.coordinates.length, 3); assert.equal(fs[1].geometry.coordinates[1][0], 0.512346);
});
test('the mapped water is trimmed to the window in metres', () => { const m = LV.trimMapped({ lines: [[[-9000, 0], [0, 0], [9000, 0]]], polys: [[[[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000], [-9000, -9000]]], [[[50000, 50000], [50010, 50000], [50010, 50010], [50000, 50000]]]], source: 'x' }, 100); assert.equal(m.polys.length, 1); assert.ok(m.polys[0][0].every((p) => Math.abs(p[0]) <= 100 && Math.abs(p[1]) <= 100)); assert.equal(m.lines.length, 1); assert.equal(m.source, 'x'); });
