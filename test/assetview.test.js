const test = require('node:test'), assert = require('node:assert'), V = require('../assetview.js'), R = require('../rockgen.js'), L = require('../lithos.js');
const fs = require('node:fs'), path = require('node:path');
const near = (a, b, t = 1e-5) => Math.abs(a - b) <= t;
/* What parseGLB hands over for { split: true }: 8 floats a vertex, indices, the material's colour (as light), its picture's number. */
const quad = (x0, y0, root, image, color, extra) => ({ v: new Float32Array([x0, y0, 0, 0, 0, 1, 0, 0, x0 + 1, y0, 0, 0, 0, 1, 1, 0, x0 + 1, y0 + 2, 0, 0, 0, 1, 1, 1, x0, y0 + 2, 0, 0, 0, 1, 0, 1]), idx: new Uint32Array([0, 1, 2, 0, 2, 3]), root, image, color, ...extra });
test('in node the pure part alone is given: no viewer, no loaders', () => { assert.equal(V.Viewer, undefined); assert.equal(V.glb, undefined); assert.equal(V.STRIDE, 12); });
test('a .glb’s parts become one mesh: counted, boxed, its colours turned from light to screen', () => {
  const m = V.fromParts([quad(0, 0, 0, 0, [1, 1, 1, 1]), quad(3, 1, 0, null, [0.2140, 0.2140, 0.2140, 0.5])], { image: (k) => 'blob' + k });
  assert.equal(m.prims.length, 2); assert.equal(m.triangles, 4); assert.equal(m.vertices, 8); assert.equal(m.indices, 12); assert.equal(m.bytes, 8 * 48 + 12 * 4);
  assert.deepStrictEqual(m.bounds.min, [0, 0, 0]); assert.deepStrictEqual(m.bounds.max, [4, 3, 0]); assert.deepStrictEqual(m.bounds.size, [4, 3, 0]); assert.deepStrictEqual(m.bounds.center, [2, 1.5, 0]); assert.ok(near(m.bounds.radius, 2.5));
  const d = m.prims[0].data; assert.deepStrictEqual([...d.slice(12, 24)], [1, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1], 'position, normal, uv, then a white vertex colour');
  assert.equal(m.prims[0].cutout, true); assert.equal(m.prims[0].image, 0); assert.equal(m.prims[1].cutout, false); assert.equal(m.prims[1].image, null); assert.equal(m.image(0), 'blob0');
  assert.ok(near(m.prims[1].color[0], 0.4963, 1e-3), 'mid grey as light is mid grey on a screen'); assert.equal(m.prims[1].color[3], 0.5, 'opacity is not a colour');
  assert.equal(V.toScreen(0), 0); assert.equal(V.toScreen(1), 1); assert.equal(V.toScreen(7), 1); assert.equal(V.toScreen(-1), 0); assert.equal(V.toScreen(undefined), 0);
});
test('vertex colours (a structure’s baked shade) are carried; unindexed parts and odd input are taken', () => {
  const col = new Float32Array([1, 1, 1, 0.5, 0.5, 0.5, 0, 0, 0, 0.2140, 0.2140, 0.2140]), m = V.fromParts([quad(0, 0, 0, null, null, { col, colN: 3 })]);
  const d = m.prims[0].data; assert.equal(d[8], 1); assert.ok(near(d[12 + 8], 0.7297, 1e-3)); assert.equal(d[24 + 8], 0); assert.equal(d[11], 1); assert.deepStrictEqual(m.prims[0].color, [1, 1, 1, 1]);
  const plain = V.fromParts([{ v: quad(0, 0).v.slice(0, 24), idx: null, root: 0 }]); assert.equal(plain.triangles, 1); assert.equal(plain.prims[0].idx, null); assert.equal(plain.indices, 0);
  const arr = V.fromParts([{ ...quad(0, 0), idx: [0, 1, 2] }]); assert.ok(arr.prims[0].idx instanceof Uint32Array);
  for (const none of [V.fromParts([]), V.fromParts(null), V.fromParts([{ v: new Float32Array(8) }, null])]) { assert.equal(none.prims.length, 0); assert.equal(none.triangles, 0); assert.deepStrictEqual(none.bounds.size, [0, 0, 0]); assert.equal(none.bounds.radius, 0); }
  const bad = quad(0, 0); bad.v[0] = NaN; bad.v[8] = Infinity; const b = V.fromParts([bad]).bounds; assert.ok(b.min.every(Number.isFinite) && b.max.every(Number.isFinite), 'a number that is not one does not make the box endless');
});
test('a file of several variants shows one; the plant library’s models keep the picture most of them is on', () => {
  const parts = [quad(0, 0, 0, 0), quad(5, 0, 1, 0), quad(6, 0, 1, 0), quad(9, 0, 2, 1)];
  assert.deepStrictEqual(V.roots(parts), [[1, 4], [0, 2], [2, 2]]); const one = V.fromParts(parts, { root: 1 }); assert.equal(one.triangles, 4); assert.deepStrictEqual(one.bounds.min, [5, 0, 0]); assert.deepStrictEqual(one.bounds.max, [7, 2, 0]);
  const main = V.fromParts(parts, { mainImage: true }); assert.equal(main.prims.length, 3); assert.ok(main.prims.every((p) => p.image === 0)); assert.equal(V.fromParts(parts).prims.length, 4);
});
test('a stone from rockgen.js: every level, its triangles those the maker reports, its hollows darker', () => {
  for (const kind of Object.keys(R.KINDS)) { const s = R.make(kind, 7); s.lods.forEach((A, i) => { const m = V.fromRock(A); assert.equal(m.triangles, s.triangles[i], kind + ' level ' + i); assert.equal(m.vertices, s.triangles[i] * 3); assert.equal(m.prims[0].idx, null);
    const across = Math.max(m.bounds.size[0], m.bounds.size[2]); if (i === 0) { assert.ok(near(across, 1, 1e-3), kind + ' is one across: ' + m.bounds.size); assert.ok(near(m.bounds.size[1], s.height, 1e-3), kind + ' height'); } else assert.ok(across > 0.6 && across < 1.1, kind + ' level ' + i + ' is the same stone, coarser: ' + m.bounds.size); }); }
  const s = R.make('boulder', 7), m = V.fromRock(s.lods[0]), d = m.prims[0].data; let lo = 1, hi = 0; for (let k = 8; k < d.length; k += 12) { lo = Math.min(lo, d[k]); hi = Math.max(hi, d[k]); assert.equal(d[k + 3], 1); } assert.ok(hi <= 0.61 && lo >= 0.14 && hi - lo > 0.1, 'shaded by its ao: ' + lo + '–' + hi);
  assert.deepStrictEqual([...d.slice(0, 8)], [...s.lods[0].slice(0, 8)]); assert.equal(V.fromRock(null).triangles, 0); assert.equal(V.fromRock(s.lods[2], [1, 0, 0]).prims[0].data[9], 0);
});
test('a Lithos exposure: its parts and its fallen blocks, the triangles it reports, its own colours, no ground patch', () => {
  const a = L.generate({ quality: 16 }, { preset: 'granite' }), t = L.bakeTalus(a), m = V.fromLithos(t ? a.parts.concat([t]) : a.parts);
  assert.equal(m.triangles, a.parts.filter((p) => p.kind !== 'terrain').reduce((n, p) => n + p.i.length / 3, 0) + (t ? t.i.length / 3 : 0)); assert.ok(m.triangles >= a.stats.triangles); assert.ok(m.prims.every((p) => p.idx instanceof Uint32Array && p.image === null));
  for (let q = 0; q < 3; q++) { assert.ok(m.bounds.min[q] >= a.bounds.min[q] - 1e-3 && m.bounds.max[q] <= a.bounds.max[q] + 1e-3, 'it lies inside the box the exposure reports (which allows each fallen block its whole reach)'); assert.ok(m.bounds.size[q] > (a.bounds.max[q] - a.bounds.min[q]) * 0.6, 'and fills most of it'); }
  const p = a.parts[0], d = m.prims[0].data; assert.ok(near(d[8], V.toScreen(p.c[0] / 255), 1e-6)); assert.ok(near(d[3], p.n[0], 1e-6)); assert.equal(d[11], 1);
  assert.equal(V.fromLithos([{ kind: 'terrain', p: new Float32Array(9), n: new Float32Array(9), c: new Uint8Array(12), i: new Uint32Array(3) }]).prims.length, 0); assert.equal(V.fromLithos(null).triangles, 0);
  const b = L.generate({ ...L.BOULDERS.boulder }, { preset: 'granite' }), bm = V.fromLithos(b.parts); assert.ok(bm.triangles > 500); assert.ok(bm.bounds.size[1] > 1 && bm.bounds.size[1] < 4, 'a boulder about 2 m high: ' + bm.bounds.size);
});
test('the size on the graphics card is counted from the mesh and its pictures', () => {
  const m = V.fromParts([quad(0, 0, 0, 0)]); assert.equal(V.gpuBytes(m), 4 * 32 + 6 * 4); assert.equal(V.gpuBytes(m, 40), 4 * 40 + 24); assert.equal(V.gpuBytes(m, 32, [{ width: 512, height: 512 }]), 152 + Math.round(512 * 512 * 4 * 4 / 3)); assert.equal(V.gpuBytes(null), 0);
  assert.equal(V.fmtSize([1, 0.6354, 0.73]), '1.00 × 0.64 × 0.73'); assert.equal(V.fmtSize([52.63, 15.2, 139]), '52.6 × 15.2 × 139'); assert.equal(V.fmtSize([0, 0, 0]), ''); assert.equal(V.fmtSize(null), '');
});
test('the camera sees the whole of what it is shown, from any side, in a tall or a wide picture', () => {
  const boxes = [V.fromRock(R.make('spire', 3).lods[1]).bounds, V.fromParts([quad(100, -40, 0, null), quad(160, 20, 0, null)]).bounds, { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0], radius: 0 }];
  for (const B of boxes) for (const yaw of [0, 0.62, 2.4, -3]) for (const pitch of [-1.45, 0, 0.3, 1.45]) for (const aspect of [0.5, 1, 2.2]) for (const zoom of [1, 0.3]) {
    const c = V.camera(B, yaw, pitch, zoom, aspect), M = c.mvp; assert.ok(c.near > 0 && c.far > c.near); assert.ok(M.every(Number.isFinite));
    if (zoom < 1) continue; // nearer than the whole: it need not all be in view
    for (const x of [B.min[0], B.max[0]]) for (const y of [B.min[1], B.max[1]]) for (const z of [B.min[2], B.max[2]]) { const w = M[3] * x + M[7] * y + M[11] * z + M[15], px = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w, py = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w, pz = (M[2] * x + M[6] * y + M[10] * z + M[14]) / w;
      assert.ok(w > 0 && Math.abs(px) <= 1 && Math.abs(py) <= 1 && Math.abs(pz) <= 1, `a corner is out of the picture: ${[px, py, pz]} (yaw ${yaw}, pitch ${pitch}, aspect ${aspect})`); }
  }
  const c = V.camera(boxes[0], 0, 0, 1, 1), B = boxes[0], w = c.mvp[3] * B.center[0] + c.mvp[7] * B.center[1] + c.mvp[11] * B.center[2] + c.mvp[15]; assert.ok(near((c.mvp[0] * B.center[0] + c.mvp[4] * B.center[1] + c.mvp[8] * B.center[2] + c.mvp[12]) / w, 0) && near((c.mvp[1] * B.center[0] + c.mvp[5] * B.center[1] + c.mvp[9] * B.center[2] + c.mvp[13]) / w, 0), 'its middle is the picture’s');
  const up = V.camera(B, 0.4, 0.2, 1, 1).mvp, top = [B.center[0], B.center[1] + 0.1, B.center[2]], wt = up[3] * top[0] + up[7] * top[1] + up[11] * top[2] + up[15]; assert.ok((up[1] * top[0] + up[5] * top[1] + up[9] * top[2] + up[13]) / wt > 0, 'up is up');
});
test('the files the library pictures are there: every catalogue entry with a mesh names a .glb that exists', () => {
  const A = require('../assetlib.js'), root = path.join(__dirname, '..'), PD = require('../planetdrive.js');
  const e = A.catalogue({ library: require('../library/index.json'), structures: require('../structures/index.json'), vehicles: PD.SPECS });
  let n = 0; for (const x of e) for (const f of x.lodFiles || (x.file ? [x.file] : [])) { n++; assert.ok(/\.glb$/.test(f) && fs.existsSync(path.join(root, f)), x.id + ' → ' + f); const h = Buffer.alloc(4); const fd = fs.openSync(path.join(root, f), 'r'); fs.readSync(fd, h, 0, 4, 0); fs.closeSync(fd); assert.equal(h.toString('latin1'), 'glTF', f); }
  assert.ok(n > 40); const turbine = e.find((x) => x.id === 'structure:wind_turbine'); assert.equal(turbine.lodFiles.length, 3); assert.ok(e.some((x) => x.id.startsWith('lib:') && x.lodFiles.length === 2) && e.some((x) => x.variants === 'roots'));
});
