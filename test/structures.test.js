// Structures (structures.js, structures/): the wind turbine's files read offline, its levels of detail fall in triangles and
// change with distance without flickering, its rotor is a part of its own that turns about the hub, and a turbine keeps its
// place and its facing between the globe and a landed square.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ST = require('../structures.js');
const PL = require('../planet.js');

const dir = path.join(__dirname, '..', 'structures');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const turbine = index.models.find((m) => m.id === 'wind_turbine');
const glb = (file) => { const b = fs.readFileSync(path.join(dir, file)); return ST.readGLB(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const tris = (parts) => parts.reduce((t, p) => t + p.idx.length / 3, 0);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} is within ${eps} of ${b}`);

test('every structure has its files, levels that end farther and farther off, a source and a licence', () => {
  const ids = new Set();
  for (const m of index.models) {
    assert.ok(!ids.has(m.id), 'unique id ' + m.id); ids.add(m.id);
    assert.ok(m.lods.length >= 1 && m.source && m.licence, m.id + ' has levels, a source and a licence');
    for (const l of m.lods) assert.ok(fs.existsSync(path.join(dir, l.file)), m.id + ': ' + l.file + ' is in structures/');
    const tos = ST.tosOf(m); assert.strictEqual(tos.length, m.lods.length - 1); assert.strictEqual(m.lods[m.lods.length - 1].to, undefined, 'the last level runs to the view distance');
    for (let i = 0; i < tos.length; i++) assert.ok(tos[i] > 0 && (i === 0 || tos[i] > tos[i - 1]) && tos[i] < m.view, m.id + ': level ' + i + ' ends before the next and before it is lost from view');
  }
});

test('the files read offline: nothing compressed, textures the browser decodes itself', () => {
  for (const m of index.models) for (const l of m.lods) {
    const b = fs.readFileSync(path.join(dir, l.file)), J = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
    assert.deepStrictEqual((J.extensionsRequired || []), [], l.file + ' requires no extension');
    assert.ok(!(J.extensionsUsed || []).some((e) => /meshopt|draco|basisu|quantization/i.test(e)), l.file + ' is not compressed');
    for (const im of J.images || []) assert.ok(/image\/(webp|png|jpeg)/.test(im.mimeType), l.file + ': ' + im.name + ' is ' + im.mimeType);
  }
});

test('the wind turbine: three levels of falling detail, the same size, each with a rotor of its own about the hub', () => {
  assert.strictEqual(turbine.lods.length, 3); let last = Infinity;
  for (const l of turbine.lods) {
    const g = glb(l.file), s = ST.split(g, turbine.spin), n = tris(g.parts), box = ST.bounds(g.parts);
    assert.strictEqual(n, l.triangles, l.file + ' has the triangles the index gives'); assert.ok(n < last * 0.6, l.file + ' is much lighter than the level before'); last = n;
    near(box[1][1], turbine.height, 1.5, l.file + ' height'); assert.ok(box[0][1] > -3 && box[0][1] <= 0.01, l.file + ' stands on the ground');
    // the rotor: the hub and three blades, and nothing else; the tower, nacelle and footing stand still
    assert.deepStrictEqual(s.moving.map((p) => p.node).sort(), ['blade_1_paint', 'blade_2_paint', 'blade_3_paint', 'rotor_paint'], l.file + ' rotor parts');
    assert.ok(s.fixed.length >= 8 && s.fixed.every((p) => !/blade|rotor/.test(p.node)), l.file + ' fixed parts');
    near(s.pivot[0], 0, 1e-3); near(s.pivot[1], 92.6, 0.01, 'hub height'); near(s.pivot[2], 6.9, 0.01);
    // the blades reach the same distance from the hub all round, in the plane across the axis: it turns true
    const rb = ST.bounds(s.moving), reach = [rb[1][0] - s.pivot[0], s.pivot[0] - rb[0][0], rb[1][1] - s.pivot[1]];
    for (const r of reach) assert.ok(r > 38 && r < 48, l.file + ' blade reach ' + r); assert.ok(rb[1][2] - rb[0][2] < 8, l.file + ' rotor is flat across its axis');
    for (const p of g.parts) { assert.ok(turbine.colors[p.material], l.file + ': the globe has a colour for ' + p.material); for (let k = 8; k < p.v.length; k += 9) assert.ok(p.v[k] > 0.1 && p.v[k] <= 1.001, 'baked shade in range'); }
    // as the globe's solids: every triangle, one run a material, the rotor about its hub
    const sol = ST.solids(s.moving, turbine.colors, s.pivot); assert.strictEqual(sol.reduce((t, q) => t + q.v.length / 18, 0), tris(s.moving));
    let far = 0; for (const q of sol) for (let k = 0; k < q.v.length; k += 6) far = Math.max(far, Math.hypot(q.v[k], q.v[k + 1])); assert.ok(far > 40 && far < 48, 'rotor solids are about the hub: ' + far);
  }
});

test('levels change with distance, and a turbine on the line does not flicker', () => {
  const tos = ST.tosOf(turbine);
  assert.strictEqual(ST.lodIndex(10, tos, null), 0); assert.strictEqual(ST.lodIndex(tos[0] + 1, tos, null), 1); assert.strictEqual(ST.lodIndex(tos[1] + 1, tos, null), 2); assert.strictEqual(ST.lodIndex(1e6, tos, null), 2);
  // going out: the finer level is kept until HYST past the line; coming back: the coarser one until HYST inside it
  assert.strictEqual(ST.lodIndex(tos[0] * 1.04, tos, 0), 0); assert.strictEqual(ST.lodIndex(tos[0] * 1.1, tos, 0), 1);
  assert.strictEqual(ST.lodIndex(tos[0] * 0.96, tos, 1), 1); assert.strictEqual(ST.lodIndex(tos[0] * 0.9, tos, 1), 0);
  assert.strictEqual(ST.lodIndex(tos[1] * 1.04, tos, 1), 1); assert.strictEqual(ST.lodIndex(tos[1] * 0.96, tos, 2), 2);
  // a walker pacing across the line changes level once, not every step
  let lod = null, changes = 0; for (let i = 0; i < 200; i++) { const d = tos[0] + Math.sin(i * 0.7) * tos[0] * 0.05, k = ST.lodIndex(d, tos, lod); if (lod != null && k !== lod) changes++; lod = k; } assert.ok(changes <= 1, 'changes: ' + changes);
  assert.strictEqual(ST.lodIndex(5000, tos, 0), 2, 'a jump of two levels is taken at once');
  // distance is to the nearest of the thing, not to its foot: under the hub of a 139 m turbine is "near"
  near(ST.reach([30, -100, 0], [0, 1, 0], 139), 30, 1e-9); near(ST.reach([30, 20, 40], [0, 1, 0], 139), Math.hypot(30, 20, 40), 1e-9); near(ST.reach([0, -200, 0], [0, 1, 0], 139), 61, 1e-9);
});

test('the rotor turns at its rate, from its own starting angle', () => {
  near(ST.spinAngle(12, 5, 0) - ST.spinAngle(12, 0, 0), -2 * Math.PI, 1e-9, 'one turn in 5 s at 12 rpm, clockwise from in front');
  near(ST.spinAngle(12, 0, 0.25), -Math.PI / 2, 1e-9); assert.strictEqual(ST.spinAngle(0, 100, 0), -0);
  const a = ST.phaseOf([0.3, 0.5, 0.81]), b = ST.phaseOf([0.31, 0.5, 0.81]); assert.ok(a >= 0 && a < 1 && b >= 0 && b < 1 && a !== b); assert.strictEqual(a, ST.phaseOf([0.3, 0.5, 0.81]));
});

test('globe and square agree: a place and a facing go to the planet and come back, and match planet.js', () => {
  for (const [radius, lat, lon, size] of [[10000, 23.4, -61.2, 1000], [2000, -48, 140, 2000], [50000, 71, 10, 4000]]) {
    const p = PL.normalize({ seed: 4242, radius }), pl = { p, lat, lon }, sq = ST.square(PL, pl, p.radius), world = PL.make(p, []), P = PL.patch(world, lat, lon, size);
    for (const [x, z] of [[0, 0], [size * 0.4, -size * 0.3], [-size * 0.49, size * 0.49], [12.5, 300]]) {
      const d = sq.toDir(x, z), q = P.dirAt(x, z); for (let c = 0; c < 3; c++) near(d[c], q[c], 1e-9, 'the same direction as the landed square uses');
      const back = sq.toXZ(d); near(back[0], x, 1e-4, 'x'); near(back[1], z, 1e-4, 'z');
      for (const yaw of [0, 1.1, -2.6, Math.PI - turbine.face * Math.PI / 180]) { const b = sq.bearing(x, z, yaw), y2 = sq.yaw(d, b); near(Math.atan2(Math.sin(y2 - yaw), Math.cos(y2 - yaw)), 0, 1e-6, 'yaw'); }
      // on the globe it stands upright and faces its bearing; its axes are square and right-handed
      const ax = ST.axesOn(PL, d, 1.3), dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], f = PL.frame(d);
      near(dotp(ax.up, d), 1, 1e-9); near(dotp(ax.right, ax.up), 0, 1e-9); near(dotp(ax.right, ax.front), 0, 1e-9); near(dotp(ax.front, f.e), Math.sin(1.3), 1e-9); near(dotp(ax.front, f.n), Math.cos(1.3), 1e-9);
      const cr = [ax.up[1] * ax.front[2] - ax.up[2] * ax.front[1], ax.up[2] * ax.front[0] - ax.up[0] * ax.front[2], ax.up[0] * ax.front[1] - ax.up[1] * ax.front[0]]; for (let c = 0; c < 3; c++) near(cr[c], ax.right[c], 1e-9);
    }
    // at the middle of the square, a model turned to face the square's +z faces south, and one the turbine's way faces its bearing
    near(Math.abs(sq.bearing(0, 0, 0)), Math.PI, 1e-6, 'yaw 0 faces south'); near(sq.bearing(0, 0, Math.PI / 2), Math.PI / 2, 1e-6, 'yaw 90° faces east');
  }
});

test('the planet keeps its structures: stored and read back, and a square replaces only what stands inside it', () => {
  const p = PL.normalize({ seed: 7, radius: 10000 }), pl = { p, lat: 10, lon: 20 }, sq = ST.square(PL, pl, p.radius);
  const list = [{ id: 'wind_turbine', d: sq.toDir(100, -50), bearing: 4.3633, scale: 1 }, { id: 'wind_turbine', d: sq.toDir(-700, 20), bearing: 1, scale: 2 }, { id: 'wind_turbine', d: PL.dirOf(-60, 100), bearing: 0, scale: 1 }];
  const back = ST.decode(JSON.parse(JSON.stringify(ST.encode(list)))); assert.strictEqual(back.length, 3);
  back.forEach((t, i) => { assert.strictEqual(t.id, list[i].id); near(t.bearing, list[i].bearing, 1e-4); assert.strictEqual(t.scale, list[i].scale); const a = sq.toXZ(t.d), b = sq.toXZ(list[i].d); if (i < 2) { near(a[0], b[0], 0.01, 'stored to the centimetre'); near(a[1], b[1], 0.01); } });
  assert.deepStrictEqual(ST.decode('nonsense'), []); assert.deepStrictEqual(ST.decode([[1, 2], ['x', 'a', 0, 0], null]), []);
  // a 1 km square at (10, 20): the first stands in it, the second (700 m west) and the third (the far side) do not
  const moved = { id: 'wind_turbine', d: sq.toDir(200, 200), bearing: 2, scale: 1 }, merged = ST.mergeSquare(list, sq, 1000, [moved]);
  assert.strictEqual(merged.length, 3); assert.ok(merged.includes(list[1]) && merged.includes(list[2]) && merged.includes(moved) && !merged.includes(list[0]));
  assert.strictEqual(ST.mergeSquare(list, sq, 1000, []).length, 2, 'cleared in the square, gone from the planet there only');
});

test('the page loads structures.js where it is needed, and the service worker keeps its files', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const at = (s) => { const i = html.indexOf(`<script src="${s}"`); assert.ok(i > 0, s + ' is in the page'); return i; };
  assert.ok(at('app.js') < at('structures.js') && at('structures.js') < at('builder.js') && at('structures.js') < at('planet.js') && at('planet.js') < at('planetview.js'), 'after the explorer, before the asset browser and the globe');
  for (const f of ['./structures.js', './structures/index.json', ...turbine.lods.map((l) => './structures/' + l.file)]) assert.ok(sw.includes(`'${f}'`), f + ' is in the service worker\'s list');
});
