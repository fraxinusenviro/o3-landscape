/* OZONE games — a small rig: a skinned glTF character, read and posed (games/zombieridge/zombie.glb).
 *
 * The engine's own model reader takes still models. This reads ONE skinned mesh from a glTF binary (.glb) — positions,
 * normals, vertex colours, four joints and weights a vertex, the joint tree, the inverse bind matrices and the animation
 * clips (translation and rotation tracks, linear) — and poses it: `pose(rig, clip, t, out)` writes the joint matrices a
 * skinning shader multiplies by. Every primitive of the mesh is merged into one, each keeping its material index so the
 * caller can colour by material; textures are not read here (their byte ranges are returned).
 *
 * Pure: no WebGL, no DOM (test/rig.test.js reads the shipped model with it).
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneRig = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  /** a · b, both column-major 4 × 4, into out (which may be neither). */
  function mul(a, b, out, oo) { oo = oo || 0; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[oo + c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return out; }
  /** The matrix of a translation t [x, y, z], a rotation q [x, y, z, w] and a scale s, into out. */
  function trs(t, q, s, out) {
    const x = q[0], y = q[1], z = q[2], w = q[3], sx = s ? s[0] : 1, sy = s ? s[1] : 1, sz = s ? s[2] : 1;
    out[0] = (1 - 2 * (y * y + z * z)) * sx; out[1] = 2 * (x * y + z * w) * sx; out[2] = 2 * (x * z - y * w) * sx; out[3] = 0;
    out[4] = 2 * (x * y - z * w) * sy; out[5] = (1 - 2 * (x * x + z * z)) * sy; out[6] = 2 * (y * z + x * w) * sy; out[7] = 0;
    out[8] = 2 * (x * z + y * w) * sz; out[9] = 2 * (y * z - x * w) * sz; out[10] = (1 - 2 * (x * x + y * y)) * sz; out[11] = 0;
    out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1; return out;
  }
  /**
   * Read a .glb (an ArrayBuffer). Returns { count (vertices), positions, normals (Float32, × 3), colors (Float32, × 4, 1s when
   * the file has none), joints (Uint8, × 4: indices into `joints`), weights (Float32, × 4), material (Uint8 per vertex),
   * indices (Uint32), materials: [name], images: [{ material, offset, length, mime }] (base-colour images, in the buffer),
   * joints: [{ name, parent (index into joints, −1 for a root), t, q, s (rest) }], order (joints, parents first),
   * inverseBind (Float32, × 16), clips: { name: { duration, tracks: [{ joint, path 't' | 'q', times, values }] } }, height }.
   */
  function parse(buf) {
    const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a .glb file');
    let off = 12, json = null, bin = null; while (off < dv.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len))); else if (type === 0x004E4942) bin = off + 8; off += 8 + len + ((4 - len % 4) % 4); }
    if (!json || bin == null) throw new Error('the .glb has no embedded data');
    const acc = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], [T, size] = COMP[a.componentType], w = WIDTH[a.type], start = bin + (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || size * w, out = new T(a.count * w), d = new DataView(buf, start);
      const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
      for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = d[get](k * stride + c * size, true); out.norm = !!a.normalized; out.max = a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : 1; return out; };
    const node = json.nodes.findIndex((n) => n.mesh != null && n.skin != null); if (node < 0) throw new Error('the .glb has no skinned mesh');
    const skin = json.skins[json.nodes[node].skin], mesh = json.meshes[json.nodes[node].mesh], jointOf = new Map(skin.joints.map((n, i) => [n, i]));
    const parentNode = new Map(); json.nodes.forEach((n, i) => (n.children || []).forEach((c) => parentNode.set(c, i)));
    const joints = skin.joints.map((n) => { const N = json.nodes[n], p = parentNode.get(n); return { name: N.name || 'joint' + n, parent: jointOf.has(p) ? jointOf.get(p) : -1, t: N.translation || [0, 0, 0], q: N.rotation || [0, 0, 0, 1], s: N.scale || [1, 1, 1] }; });
    const order = [], seen = new Uint8Array(joints.length), visit = (i) => { if (seen[i]) return; if (joints[i].parent >= 0) visit(joints[i].parent); seen[i] = 1; order.push(i); }; joints.forEach((_, i) => visit(i));
    const inverseBind = skin.inverseBindMatrices != null ? new Float32Array(acc(skin.inverseBindMatrices)) : (() => { const a = new Float32Array(joints.length * 16); for (let i = 0; i < joints.length; i++) a[i * 16] = a[i * 16 + 5] = a[i * 16 + 10] = a[i * 16 + 15] = 1; return a; })();
    // every primitive, merged
    let count = 0, tris = 0; for (const p of mesh.primitives) { count += json.accessors[p.attributes.POSITION].count; tris += p.indices != null ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count; }
    const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), colors = new Float32Array(count * 4).fill(1), jts = new Uint8Array(count * 4), weights = new Float32Array(count * 4), material = new Uint8Array(count), indices = new Uint32Array(tris);
    let v0 = 0, i0 = 0, lo = Infinity, hi = -Infinity;
    for (const p of mesh.primitives) {
      const A = p.attributes, P = acc(A.POSITION), n = P.length / 3; positions.set(P, v0 * 3); if (A.NORMAL != null) normals.set(acc(A.NORMAL), v0 * 3);
      if (A.COLOR_0 != null) { const C = acc(A.COLOR_0), w = WIDTH[json.accessors[A.COLOR_0].type], k = C.max; for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) colors[(v0 + i) * 4 + c] = C[i * w + c] / k; }
      if (A.JOINTS_0 == null || A.WEIGHTS_0 == null) throw new Error('a part of the mesh has no skin weights');
      jts.set(acc(A.JOINTS_0), v0 * 4); const W = acc(A.WEIGHTS_0); for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < 4; c++) s += W[i * 4 + c]; for (let c = 0; c < 4; c++) weights[(v0 + i) * 4 + c] = s ? W[i * 4 + c] / s : c === 0 ? 1 : 0; }
      material.fill(p.material == null ? 0 : p.material, v0, v0 + n); for (let i = 0; i < n; i++) { const y = P[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
      if (p.indices != null) { const I = acc(p.indices); for (let i = 0; i < I.length; i++) indices[i0 + i] = I[i] + v0; i0 += I.length; } else { for (let i = 0; i < n; i++) indices[i0 + i] = v0 + i; i0 += n; }
      v0 += n;
    }
    const materials = (json.materials || []).map((m, i) => m.name || 'material' + i), images = [];
    (json.materials || []).forEach((m, i) => { const t = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture; if (!t) return; const img = json.images[json.textures[t.index].source]; if (img.bufferView == null) return; const v = json.bufferViews[img.bufferView]; images.push({ material: i, offset: bin + (v.byteOffset || 0), length: v.byteLength, mime: img.mimeType || 'image/png' }); });
    const clips = {};
    for (const a of json.animations || []) { let duration = 0; const tracks = [];
      for (const ch of a.channels) { const j = jointOf.get(ch.target.node), path = ch.target.path === 'translation' ? 't' : ch.target.path === 'rotation' ? 'q' : null; if (j == null || !path) continue; const s = a.samplers[ch.sampler], times = new Float32Array(acc(s.input)), values = new Float32Array(acc(s.output)); duration = Math.max(duration, times[times.length - 1]); tracks.push({ joint: j, path, times, values }); }
      clips[a.name] = { duration, tracks }; }
    return { count, positions, normals, colors, joints: joints, jointIndex: jts, weights, material, indices, materials, images, order, inverseBind, clips, height: hi - lo };
  }
  const scratch = { local: null, world: null, t: null, q: null };
  /**
   * The joint matrices of a pose: clip `name` at `time` seconds (looped when loop, else held at its end), into out (Float32,
   * joints × 16): each is the joint's world matrix times its inverse bind matrix, ready for skinning. An unknown clip gives
   * the rest pose. Returns out.
   */
  function pose(rig, name, time, loop, out) {
    const n = rig.joints.length; if (!scratch.local || scratch.local.length < n * 16) { scratch.local = new Float32Array(n * 16); scratch.world = new Float32Array(n * 16); scratch.t = new Float32Array(n * 3); scratch.q = new Float32Array(n * 4); }
    const T = scratch.t, Q = scratch.q, clip = rig.clips[name];
    for (let i = 0; i < n; i++) { const j = rig.joints[i]; T[i * 3] = j.t[0]; T[i * 3 + 1] = j.t[1]; T[i * 3 + 2] = j.t[2]; Q[i * 4] = j.q[0]; Q[i * 4 + 1] = j.q[1]; Q[i * 4 + 2] = j.q[2]; Q[i * 4 + 3] = j.q[3]; }
    if (clip && clip.duration > 0) {
      const t = loop ? ((time % clip.duration) + clip.duration) % clip.duration : Math.min(Math.max(time, 0), clip.duration);
      for (const tr of clip.tracks) { const ts = tr.times, w = tr.path === 't' ? 3 : 4; let k = 0; if (t >= ts[ts.length - 1]) k = ts.length - 1; else { let lo = 0, hi = ts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; } k = lo; }
        const k1 = Math.min(k + 1, ts.length - 1), f = k1 === k ? 0 : (t - ts[k]) / ((ts[k1] - ts[k]) || 1), a = tr.values, o = tr.joint * w;
        if (w === 3) for (let c = 0; c < 3; c++) T[o + c] = a[k * 3 + c] + (a[k1 * 3 + c] - a[k * 3 + c]) * f;
        else { let d = 0; for (let c = 0; c < 4; c++) d += a[k * 4 + c] * a[k1 * 4 + c]; const sg = d < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { const v = a[k * 4 + c] + (a[k1 * 4 + c] * sg - a[k * 4 + c]) * f; Q[o + c] = v; l += v * v; } l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) Q[o + c] /= l; } }
    }
    const L = scratch.local, W = scratch.world, tmp = [0, 0, 0], tq = [0, 0, 0, 1];
    for (const i of rig.order) { tmp[0] = T[i * 3]; tmp[1] = T[i * 3 + 1]; tmp[2] = T[i * 3 + 2]; tq[0] = Q[i * 4]; tq[1] = Q[i * 4 + 1]; tq[2] = Q[i * 4 + 2]; tq[3] = Q[i * 4 + 3];
      const l = L.subarray(i * 16, i * 16 + 16); trs(tmp, tq, rig.joints[i].s, l); const p = rig.joints[i].parent;
      if (p < 0) W.set(l, i * 16); else mul(W.subarray(p * 16, p * 16 + 16), l, W, i * 16);
      mul(W.subarray(i * 16, i * 16 + 16), rig.inverseBind.subarray(i * 16, i * 16 + 16), out, i * 16); }
    return out;
  }
  /** A vertex of the rig skinned by joint matrices (from pose): [x, y, z]. For tests and measuring. */
  function skinned(rig, mats, v) {
    const out = [0, 0, 0], x = rig.positions[v * 3], y = rig.positions[v * 3 + 1], z = rig.positions[v * 3 + 2];
    for (let c = 0; c < 4; c++) { const w = rig.weights[v * 4 + c]; if (!w) continue; const m = rig.jointIndex[v * 4 + c] * 16; out[0] += w * (mats[m] * x + mats[m + 4] * y + mats[m + 8] * z + mats[m + 12]); out[1] += w * (mats[m + 1] * x + mats[m + 5] * y + mats[m + 9] * z + mats[m + 13]); out[2] += w * (mats[m + 2] * x + mats[m + 6] * y + mats[m + 10] * z + mats[m + 14]); }
    return out;
  }
  return { parse, pose, skinned, mul, trs };
});
