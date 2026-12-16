/* OZONE — structures (structures.js; classic script after app.js and wacky.js, before builder.js and planetview.js).
 *
 * Built things that stand on the land at their real size: the first is a wind turbine. They are listed with the model
 * library (the Models tab and the asset browser's Structures group) and placed like any other model, by a click or scattered.
 *
 *   structures/index.json   { models: [ { id, name, lods: [ { file, to } … ], view, spin, face, foot, colors, source, licence } ] }
 *     lods    the same model at falling detail, nearest first. Each is a single-file .glb in structures/ (tools/pack-structure.mjs
 *             makes one: plain floats, base-colour textures as WebP, nothing to decode), drawn out to `to` metres from the eye
 *             (the last, to `view`). Distances are for the model at its own size: one placed at 2× changes level twice as far off.
 *             A level is taken up a little late and given up a little late (HYST), so a model on the line does not flicker.
 *     spin    { node, rpm }: the node of the file (with everything under it) that turns about its own z axis — the rotor.
 *     face    the compass bearing (degrees) the model's front (+z) is turned to when it is placed, as a turbine faces the wind.
 *     foot    the radius (m) of its footing: it is set down on the lowest ground under that, and is solid to a vehicle.
 *     colors  each material's colour (sRGB), by its name: what the globe draws, which has no textures for it.
 *
 * THE STUDIO   Drawn by a shader of their own, the model shader (app.js) with the file's baked shade (COLOR_0) added: lit,
 *              shadowed and hazed as the scene is, and casting shadows. An item's id is `st:<id>`.
 * THE GLOBE    planetview.js draws the same files as flat-coloured solids, at the same levels, turning at the same rate.
 * IN STEP      On a planet, a structure belongs to the planet, not to the square: it is kept with the planet in this browser
 *              (ozone.planetThings.<planet>), as a direction from the planet's centre, a bearing and a size. One placed on the
 *              globe stands in every square landed over it; one placed, undone or cleared in a landed square is put on, or
 *              taken off, the globe. On real terrain and generated worlds they last for the session, like other placed models. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneStructures = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PREFIX = 'st:', HYST = 0.08, STORE = 'ozone.planetThings.', TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const isStructure = (item) => typeof item === 'string' && item.startsWith(PREFIX);

  /* ------------------------------------------------------------------------------------------------ reading a file
   * A small glTF binary reader for packed structure files: triangle meshes of float attributes, the node tree, materials'
   * names and colours. Each part comes back in the model's own space (its nodes' transforms applied), 9 floats a vertex:
   * where, which way it faces, its texture coordinate and its baked shade (1 where the file has none). */
  function readGLB(buf) {
    const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
    let off = 12, json = null, bin = null;
    while (off < buf.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len))); else if (type === 0x004e4942) bin = new DataView(buf, off + 8, len); off += 8 + len; }
    if (!json || !bin) throw new Error('the file has no embedded geometry');
    const need = (json.extensionsRequired || []).filter((e) => /draco|meshopt|basisu|quantization/i.test(e)); if (need.length) throw new Error('uses ' + need.join(', ') + ': pack it with tools/pack-structure.mjs');
    const GET = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
    const read = (i, Out) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], [get, size, full] = GET[a.componentType], nc = NC[a.type], stride = bv.byteStride || size * nc, base = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new (Out || Float32Array)(a.count * nc), div = a.normalized ? full : 1;
      for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) out[k * nc + c] = bin[get](base + k * stride + c * size, true) / div; out.nc = nc; return out; };
    const mat4 = (n) => { if (n.matrix) return n.matrix.slice(); const t = n.translation || [0, 0, 0], [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
      return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1]; };
    const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
    const parts = [], nodes = {}, srgb = (c) => Math.pow(clamp(c, 0, 1), 1 / 2.2);
    const walk = (ni, parent, under) => {
      const n = json.nodes[ni], M = mul(parent, mat4(n)), path = n.name ? under.concat(n.name) : under; if (n.name) nodes[n.name] = { at: [M[12], M[13], M[14]], path };
      if (n.mesh != null) for (const pr of json.meshes[n.mesh].primitives) {
        if ((pr.mode != null && pr.mode !== 4) || pr.attributes.POSITION == null) continue;
        const P = read(pr.attributes.POSITION), cnt = P.length / 3, Nn = pr.attributes.NORMAL != null ? read(pr.attributes.NORMAL) : null, UV = pr.attributes.TEXCOORD_0 != null ? read(pr.attributes.TEXCOORD_0) : null, CO = pr.attributes.COLOR_0 != null ? read(pr.attributes.COLOR_0) : null;
        const idx = pr.indices != null ? read(pr.indices, Uint32Array) : Uint32Array.from({ length: cnt }, (_, k) => k), v = new Float32Array(cnt * 9);
        for (let k = 0; k < cnt; k++) { const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], o = k * 9; v[o] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[o + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[o + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
          if (Nn) { const a = Nn[k * 3], b = Nn[k * 3 + 1], c = Nn[k * 3 + 2], nx = M[0] * a + M[4] * b + M[8] * c, ny = M[1] * a + M[5] * b + M[9] * c, nz = M[2] * a + M[6] * b + M[10] * c, l = Math.hypot(nx, ny, nz) || 1; v[o + 3] = nx / l; v[o + 4] = ny / l; v[o + 5] = nz / l; }
          if (UV) { v[o + 6] = UV[k * 2]; v[o + 7] = UV[k * 2 + 1]; } v[o + 8] = CO ? (CO[k * CO.nc] + CO[k * CO.nc + 1] + CO[k * CO.nc + 2]) / 3 : 1; }
        if (!Nn) { for (let t = 0; t + 2 < idx.length; t += 3) { const a = idx[t] * 9, b = idx[t + 1] * 9, c = idx[t + 2] * 9, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; for (const q of [a, b, c]) { v[q + 3] += nx; v[q + 4] += ny; v[q + 5] += nz; } }
          for (let k = 0; k < cnt; k++) { const o = k * 9, l = Math.hypot(v[o + 3], v[o + 4], v[o + 5]) || 1; v[o + 3] /= l; v[o + 4] /= l; v[o + 5] /= l; } }
        const m = (json.materials || [])[pr.material] || {}, pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1], tex = pbr.baseColorTexture ? json.textures[pbr.baseColorTexture.index].source : null;
        parts.push({ node: n.name || '', path, material: (m.name || '').replace(/_l\d+$/, ''), color: [srgb(f[0]), srgb(f[1]), srgb(f[2]), f[3]], lit: !!(m.emissiveFactor && m.emissiveFactor.some((c) => c > 0)), image: tex, v, idx });
      }
      for (const c of n.children || []) walk(c, M, path);
    };
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], scene = (json.scenes || [])[json.scene || 0];
    for (const r of scene ? scene.nodes : json.nodes.map((_, i) => i).filter((i) => !json.nodes.some((n) => (n.children || []).includes(i)))) walk(r, I, []);
    if (!parts.length) throw new Error('no triangle meshes found in the file');
    const image = (k) => { const im = json.images[k], bv = json.bufferViews[im.bufferView]; return { bytes: new Uint8Array(buf, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength), type: im.mimeType }; };
    return { parts, nodes, image };
  }
  /** A file's parts as what stands still and what turns (the `spin` node and all under it), and the point it turns about. */
  function split(glb, spin) {
    const node = spin && glb.nodes[spin.node], fixed = [], moving = [];
    for (const p of glb.parts) (node && p.path.includes(spin.node) ? moving : fixed).push(p);
    return { fixed, moving, pivot: node ? node.at.slice() : [0, 0, 0] };
  }
  /** Its box: [lo, hi] over every part. */
  function bounds(parts) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of parts) for (let k = 0; k < p.v.length; k += 9) for (let c = 0; c < 3; c++) { if (p.v[k + c] < lo[c]) lo[c] = p.v[k + c]; if (p.v[k + c] > hi[c]) hi[c] = p.v[k + c]; } return [lo, hi]; }
  /** Parts as flat-coloured solids for the globe: one run of triangles a material (6 floats a vertex: where, about `origin`,
   *  and which way it faces), coloured by the index's `colors` (or the material's own factor) and its mean baked shade. */
  function solids(parts, colors, origin) {
    const by = new Map(), o = origin || [0, 0, 0];
    for (const p of parts) { let g = by.get(p.material); if (!g) by.set(p.material, g = { v: [], ao: 0, n: 0, base: (colors && colors[p.material]) || p.color.slice(0, 3), lit: p.lit });
      for (const i of p.idx) { const k = i * 9; g.v.push(p.v[k] - o[0], p.v[k + 1] - o[1], p.v[k + 2] - o[2], p.v[k + 3], p.v[k + 4], p.v[k + 5]); g.ao += p.v[k + 8]; g.n++; } }
    return [...by.values()].map((g) => { const s = g.lit ? 1 : g.n ? g.ao / g.n : 1; return { v: g.v, color: [g.base[0] * s, g.base[1] * s, g.base[2] * s, 1], mat: g.lit ? [0, 8, 0, 0] : [0.35, 30, 0, 0] }; });
  }

  /* ------------------------------------------------------------------------------------------------ level of detail */
  /** Which level to draw at `dist` metres (for the model at its own size), given where each level but the last ends (`tos`,
   *  rising) and the level drawn last time: a neighbouring level is only taken once the eye is HYST past the line. */
  function lodIndex(dist, tos, prev) {
    let i = 0; while (i < tos.length && dist > tos[i]) i++;
    if (prev == null || prev === i || prev < 0 || prev > tos.length || Math.abs(prev - i) > 1) return i;
    const line = tos[Math.min(prev, i)]; return i > prev ? (dist > line * (1 + HYST) ? i : prev) : (dist < line * (1 - HYST) ? i : prev);
  }
  /** How far the eye is from a thing standing `height` tall along `up` from its base (`rel`: its base from the eye). */
  function reach(rel, up, height) { const t = clamp(-dot(rel, up), 0, height); return Math.hypot(rel[0] + up[0] * t, rel[1] + up[1] * t, rel[2] + up[2] * t); }
  /** The turn of a spinning part, radians, at `seconds`: clockwise seen from in front, from its own starting angle (0..1). */
  const spinAngle = (rpm, seconds, phase) => -((phase || 0) * TAU + seconds * (rpm || 0) * TAU / 60);
  /** A number 0..1 from a direction: the same thing turns from the same angle on the globe and in a square. */
  function phaseOf(d) { const s = Math.sin(d[0] * 12.9898 + d[1] * 78.233 + d[2] * 37.719) * 43758.5453; return s - Math.floor(s); }

  /* ------------------------------------------------------------------------------------------------ on a planet
   * A landed square is the planet's ground laid flat about its middle (planet.js patch: x east, z south, distances along the
   * ground kept). These take a place and a facing between the square and the planet. */
  function square(PL, pl, R) {
    const u = PL.dirOf(pl.lat, pl.lon), fr = PL.frame(u), E = fr.e, N = fr.n;
    const toDir = (x, z) => { const dd = Math.hypot(x, z); if (dd < 1e-9) return [u[0], u[1], u[2]]; const a = dd / R, ca = Math.cos(a), sa = Math.sin(a) / dd; return unit([u[0] * ca + (E[0] * x - N[0] * z) * sa, u[1] * ca + (E[1] * x - N[1] * z) * sa, u[2] * ca + (E[2] * x - N[2] * z) * sa]); };
    const toXZ = (d) => { const a = Math.acos(clamp(dot(u, d), -1, 1)); if (a < 1e-12) return [0, 0]; const k = a * R / Math.sin(a); return [dot(d, E) * k, -dot(d, N) * k]; };
    // The square's own x and z axes at a place, as directions on the planet (they lean from east and south away from the middle).
    const axes = (x, z) => { const d = toDir(x, z), h = 0.5, a = toDir(x + h, z), b = toDir(x - h, z), c = toDir(x, z + h), e = toDir(x, z - h); return { d, tx: unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]), tz: unit([c[0] - e[0], c[1] - e[1], c[2] - e[2]]) }; };
    return { toDir, toXZ,
      /** A model's turn in the square (its front along (sin yaw, cos yaw) in x, z) as a compass bearing at that place, radians. */
      bearing(x, z, yaw) { const A = axes(x, z), f = PL.frame(A.d), s = Math.sin(yaw), c = Math.cos(yaw), F = [A.tx[0] * s + A.tz[0] * c, A.tx[1] * s + A.tz[1] * c, A.tx[2] * s + A.tz[2] * c]; return Math.atan2(dot(F, f.e), dot(F, f.n)); },
      /** And back: the turn in the square of a model facing `bearing` at the direction d. */
      yaw(d, bearing) { const [x, z] = toXZ(d), A = axes(x, z), f = PL.frame(d), s = Math.sin(bearing), c = Math.cos(bearing), F = [f.e[0] * s + f.n[0] * c, f.e[1] * s + f.n[1] * c, f.e[2] * s + f.n[2] * c];
        // F as so much of the square's x axis and so much of its z axis (away from the middle the two are not quite square to each other)
        const g = dot(A.tx, A.tz), p = dot(F, A.tx), q = dot(F, A.tz); return Math.atan2(p - g * q, q - g * p); } };
  }
  /** A structure's three axes on the planet (right, up, front) from where it stands and the bearing it faces. */
  function axesOn(PL, d, bearing) { const f = PL.frame(d), s = Math.sin(bearing), c = Math.cos(bearing), front = [f.e[0] * s + f.n[0] * c, f.e[1] * s + f.n[1] * c, f.e[2] * s + f.n[2] * c], up = [d[0], d[1], d[2]];
    return { right: [up[1] * front[2] - up[2] * front[1], up[2] * front[0] - up[0] * front[2], up[0] * front[1] - up[1] * front[0]], up, front }; }
  /** The planet's things as they are kept: [[id, dx, dy, dz, bearing, scale] …] ⇄ [{ id, d, bearing, scale } …]. */
  const r7 = (v) => Math.round(v * 1e7) / 1e7;
  const encode = (list) => list.map((t) => [t.id, r7(t.d[0]), r7(t.d[1]), r7(t.d[2]), Math.round(t.bearing * 1e4) / 1e4, Math.round(t.scale * 100) / 100]);
  const decode = (rows) => (Array.isArray(rows) ? rows : []).filter((q) => Array.isArray(q) && typeof q[0] === 'string' && q.length >= 4 && q.slice(1, 4).every(Number.isFinite)).map((q) => ({ id: q[0], d: unit([q[1], q[2], q[3]]), bearing: Number.isFinite(q[4]) ? q[4] : 0, scale: q[5] > 0 ? q[5] : 1 }));
  const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };
  function load(key) { try { return decode(JSON.parse(store().getItem(STORE + key) || '[]')); } catch (e) { return []; } }
  function save(key, list) { try { if (list.length) store().setItem(STORE + key, JSON.stringify(encode(list))); else store().removeItem(STORE + key); } catch (e) { /* no storage: they last for the session */ } }
  /** The planet's list with a square's things replaced: every thing inside the square (side `size`) goes, `inside` come in. */
  function mergeSquare(list, sq, size, inside) { const h = size / 2; return list.filter((t) => { const [x, z] = sq.toXZ(t.d); return Math.abs(x) > h || Math.abs(z) > h; }).concat(inside); }

  /* ------------------------------------------------------------------------------------------------ the files */
  const INDEX = { models: [], ready: null }, FILES = new Map();
  const modelOf = (id) => INDEX.models.find((m) => m.id === (isStructure(id) ? id.slice(PREFIX.length) : id)) || null;
  /** The index, read once. */
  function index() { if (!INDEX.ready) INDEX.ready = fetch('structures/index.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => { INDEX.models = j.models || []; return INDEX.models; }).catch((e) => { console.warn('[structures] the index could not be read: ' + (e.message || e)); return INDEX.models; }); return INDEX.ready; }
  /** One level of a model, read once and shared by the studio and the globe: { fixed, moving, pivot, image, box }. */
  function level(M, k) { const f = M.lods[k].file; if (!FILES.has(f)) FILES.set(f, fetch('structures/' + f).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((buf) => { const g = readGLB(buf); return Object.assign(split(g, M.spin), { image: g.image, box: bounds(g.parts) }); })); return FILES.get(f); }
  const tosOf = (M) => M.lods.slice(0, -1).map((l) => l.to);

  const API = { PREFIX, HYST, isStructure, readGLB, split, bounds, solids, lodIndex, reach, spinAngle, phaseOf, square, axesOn, encode, decode, load, save, mergeSquare, index, level, tosOf, modelOf, get models() { return INDEX.models; } };
  if (typeof document === 'undefined' || typeof gl === 'undefined' || typeof S === 'undefined' || typeof commonFrag === 'undefined') return API; // not in the explorer's page (a test, a worker)

  /* ================================================================================================ in the studio */
  const VS = `#version 300 es
in vec3 aPos;in vec3 aNorm;in vec2 aUV;in float aShade;uniform mat4 uProjection;uniform mat4 uView;uniform mat4 uModel;
out vec3 vWorld;out vec3 vNorm;out vec2 vUV;out float vShade;
void main(){vec4 w=uModel*vec4(aPos,1.);vWorld=w.xyz;mat3 m=mat3(uModel);vNorm=m*(aNorm/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));vUV=aUV;vShade=aShade;gl_Position=uProjection*uView*w;}`;
  const FS = `#version 300 es
${commonFrag}
in vec2 vUV;in float vShade;uniform sampler2D uTex;uniform float uHasTex;uniform vec4 uColor;uniform vec4 uMat;
// uMat as the model shader's: x specular strength, y gloss exponent, z reflectivity, w self-lit (a lamp).
void main(){vec4 b=uColor;if(uHasTex>.5)b*=texture(uTex,vUV);b.rgb*=mix(vShade,1.,uMat.w);
 vec3 n=normalize(vNorm),V=normalize(uCamera-vWorld),L=normalize(uSunDir);if(dot(n,V)<0.)n=-n;
 float sh=sunShadow(vWorld+n*.1,.0015),d=max(dot(n,L),0.)*mix(.12,1.,sh);
 vec3 c=b.rgb*(.42*mix(.3,1.,uSunPower)*(.75+.25*n.y)*(1.+uAmbTint)+.72*d*atSky(vWorld,L)*uSunPower*(1.+uSunTint));
 vec3 R=reflect(-V,n),env=R.y>0.?mix(uFogColor,vec3(.30,.47,.72),pow(R.y,.55)):mix(uFogColor*.5,vec3(.16,.15,.11),clamp(-R.y*4.,0.,1.));
 float fr=.04+.96*pow(1.-max(dot(n,V),0.),5.);c=mix(c,env*mix(.75,1.,sh),clamp(uMat.z*(fr*.85+.15),0.,1.));
 c+=vec3(1.,.96,.9)*pow(max(dot(R,L),0.),uMat.y)*uMat.x*uSunPower*sh;
 c=mix(c,b.rgb*1.6,uMat.w);frag=vec4(addFog(c),1.);}`;
  let PROG = null, U = null;
  function program() { if (!PROG) { PROG = makeProgram(VS, FS); U = {}; for (const n of ['uModel', 'uColor', 'uMat', 'uHasTex', 'uTex']) U[n] = gl.getUniformLocation(PROG, n); } return PROG; }
  // How each material takes the light: [specular, gloss, reflectivity, self-lit].
  const LOOK = { paint: [0.22, 36, 0.05, 0], steel: [0.3, 24, 0.08, 0], grey: [0.12, 16, 0.02, 0], concrete: [0.02, 6, 0, 0], dark: [0.1, 12, 0.02, 0] };
  const BUILT = new Map(), RT = new WeakMap(); // id → { M, lods: [null | 'wait' | { fixed, moving, pivot, box }], height, radius }; a placed item → what it was last drawn with
  function texture(img) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 200, 200, 255]));
    createImageBitmap(new Blob([img.bytes], { type: img.type })).then((bmp) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; }).catch(() => { /* stays grey */ });
    return tex;
  }
  // The parts of one level as draws: one a material, about `origin`.
  function prims(parts, origin, image, textures) {
    const by = new Map(); for (const p of parts) (by.get(p.material) || by.set(p.material, []).get(p.material)).push(p); const out = [];
    for (const [name, ps] of by) {
      const nv = ps.reduce((t, p) => t + p.v.length / 9, 0), ni = ps.reduce((t, p) => t + p.idx.length, 0), v = new Float32Array(nv * 9), ix = new Uint32Array(ni); let vo = 0, io = 0;
      for (const p of ps) { const b = vo / 9; v.set(p.v, vo); for (let k = vo; k < vo + p.v.length; k += 9) { v[k] -= origin[0]; v[k + 1] -= origin[1]; v[k + 2] -= origin[2]; } vo += p.v.length; for (const i of p.idx) ix[io++] = b + i; }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      for (const [nm, cnt, o] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aUV', 2, 24], ['aShade', 1, 32]]) { const loc = gl.getAttribLocation(program(), nm); if (loc < 0) continue; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, cnt, gl.FLOAT, false, 36, o); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
      const p0 = ps[0], k = p0.image; if (k != null && !textures.has(k)) textures.set(k, texture(image(k)));
      out.push({ vao, count: ni, tex: k != null ? textures.get(k) : null, color: p0.color, mat: p0.lit ? [0, 8, 0, 0.85] : LOOK[name] || [0.1, 12, 0, 0] });
    }
    return out;
  }
  /** What is known of a structure in the studio, its levels read as they are wanted (the coarsest first: it is the smallest). */
  function built(id) {
    let B = BUILT.get(id); if (B) return B; const M = modelOf(id); if (!M) return null;
    B = { M, lods: M.lods.map(() => null), tos: tosOf(M), height: M.height || 1, radius: M.radius || 1 }; BUILT.set(id, B);
    const want = (k) => { if (k < 0 || B.lods[k]) return; B.lods[k] = 'wait';
      level(M, k).then((L) => { const tx = new Map(); B.lods[k] = { fixed: prims(L.fixed, [0, 0, 0], L.image, tx), moving: prims(L.moving, L.pivot, L.image, tx), pivot: L.pivot, box: L.box };
        B.height = L.box[1][1]; B.radius = Math.max(L.box[1][0] - L.box[0][0], L.box[1][2] - L.box[0][2]) / 2; if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; window.dispatchEvent(new CustomEvent('ozone-structure-ready', { detail: PREFIX + M.id })); want(k - 1); })
        .catch((e) => { B.lods[k] = 'failed'; console.warn('[structures] ' + M.lods[k].file + ' could not be read: ' + (e.message || e)); want(k - 1); }); };
    want(M.lods.length - 1); return B;
  }
  const ready = (L) => L && typeof L === 'object';
  // The level to draw when `k` is wanted: itself, or the nearest one that has been read (a coarser one first).
  function have(B, k) { if (ready(B.lods[k])) return k; for (let j = k + 1; j < B.lods.length; j++) if (ready(B.lods[j])) return j; for (let j = k - 1; j >= 0; j--) if (ready(B.lods[j])) return j; return -1; }
  /** The ground a structure stands on: the lowest under its footing, so no side of the footing hangs in the air on a slope. */
  function groundUnder(x, z, r) { let h = heightAt(x, z); if (r > 0) for (let q = 0; q < 6; q++) { const a = q / 6 * TAU; h = Math.min(h, heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r)); } return h; }
  /** A newly placed structure is turned to face the way its kind does (a turbine into the wind), give or take a few degrees. */
  function face(it) { const M = modelOf(it.item); if (it.faced || !M) return; it.faced = true; if (M.face != null) it.yaw = Math.PI - M.face * Math.PI / 180 + ((it.c2 == null ? 0.5 : it.c2) - 0.5) * 0.14; }
  function drawPrims(list) { for (const p of list) { gl.uniform4fv(U.uColor, p.color); gl.uniform4fv(U.uMat, p.mat); gl.uniform1f(U.uHasTex, p.tex ? 1 : 0); if (p.tex) gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0); } }
  const stats = { drawn: 0, lods: [] };
  /** Every placed structure, at its level for the eye's distance (drawImported in app.js calls this; the shadow pass too). */
  function draw(proj, view) {
    let on = false; const cam = S.camera, now = performance.now() / 1000, shadow = typeof SHADOW !== 'undefined' && SHADOW.pass, lods = [];
    for (const it of S.placed) {
      if (!isStructure(it.item) || it.hidden) continue; const B = built(it.item); if (!B) continue; face(it); // hidden: the Scene Designer's eye (sceneobjects.js)
      const s = it.scale || 1, y = groundUnder(it.x, it.z, (B.M.foot || 0) * s), dist = reach([it.x - cam.x, y - cam.y, it.z - cam.z], [0, 1, 0], B.height * s) / s; if (dist > (B.M.view || 6000)) continue;
      let rt = RT.get(it); if (!rt) RT.set(it, rt = { lod: null }); if (!shadow) rt.lod = lodIndex(dist, B.tos, rt.lod);
      const k = have(B, rt.lod == null ? lodIndex(dist, B.tos, null) : rt.lod); if (k < 0) continue; const L = B.lods[k]; if (!shadow) lods.push(k);
      if (!on) { on = true; commonUniforms(program(), proj, view, 0); gl.disable(gl.CULL_FACE); gl.uniform1i(U.uTex, 0); gl.activeTexture(gl.TEXTURE0); }
      const c = Math.cos(it.yaw) * s, sn = Math.sin(it.yaw) * s, m = new Float32Array([c, 0, -sn, 0, 0, s, 0, 0, sn, 0, c, 0, it.x, y, it.z, 1]);
      gl.uniformMatrix4fv(U.uModel, false, m); drawPrims(L.fixed);
      if (L.moving.length) { // the rotor: turned about its own z axis, at its pivot
        const a = spinAngle(B.M.spin && B.M.spin.rpm, now, it.c1), ca = Math.cos(a), sa = Math.sin(a), p = L.pivot, r = new Float32Array(m);
        for (let q = 0; q < 3; q++) { const X = m[q], Y = m[4 + q]; r[q] = X * ca + Y * sa; r[4 + q] = -X * sa + Y * ca; r[12 + q] = m[12 + q] + m[q] * p[0] + m[4 + q] * p[1] + m[8 + q] * p[2]; }
        gl.uniformMatrix4fv(U.uModel, false, r); drawPrims(L.moving); }
    }
    if (on) { gl.bindVertexArray(null); gl.enable(gl.CULL_FACE); } if (!shadow) { stats.drawn = lods.length; stats.lods = lods; }
  }
  /** A picture of a structure for the asset browser, drawn as the scene is lit (a data URL; null until its file is read). */
  const TH = { size: 0 };
  function thumbnail(id, px = 96) {
    const B = built(id); if (!B) return null; const k = have(B, B.lods.length - 1); if (k < 0) return null; const L = B.lods[k], T = TH;
    if (T.size !== px) { if (T.fbo) { gl.deleteFramebuffer(T.fbo); gl.deleteTexture(T.tex); gl.deleteRenderbuffer(T.depth); }
      T.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, T.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, px, px, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      T.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, px, px);
      T.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.depth); T.size = px; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo); gl.viewport(0, 0, px, px); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    const lo = L.box[0], hi = L.box[1], c = [0, (lo[1] + hi[1]) / 2, 0], r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, d = r / Math.sin(rad(14)) * 0.9, el = rad(8), az = rad(28), eye = [c[0] + Math.sin(az) * Math.cos(el) * d, c[1] + Math.sin(el) * d, c[2] + Math.cos(az) * Math.cos(el) * d];
    commonUniforms(program(), projection(rad(28), 1, d * 0.05, d * 4), lookAt(eye, c), 0); uniform3(PROG, 'uCamera', eye); uniform1(PROG, 'uFog', 1e9); uniform1(PROG, 'uShadowOn', 0); gl.uniform1i(U.uTex, 0); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.CULL_FACE);
    const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); gl.uniformMatrix4fv(U.uModel, false, I); drawPrims(L.fixed); I[12] = L.pivot[0]; I[13] = L.pivot[1]; I[14] = L.pivot[2]; gl.uniformMatrix4fv(U.uModel, false, I); drawPrims(L.moving);
    const raw = new Uint8Array(px * px * 4); gl.readPixels(0, 0, px, px, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.CULL_FACE); gl.bindVertexArray(null);
    const cv = document.createElement('canvas'); cv.width = cv.height = px; const x2 = cv.getContext('2d'), im = x2.createImageData(px, px);
    for (let y = 0; y < px; y++) im.data.set(raw.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4); x2.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }
  /** For the model lists: [[group label, [[name, item id, height in metres] …]] …]. */
  function groups() { const by = new Map(); for (const M of INDEX.models) (by.get(M.group || 'Structures') || by.set(M.group || 'Structures', []).get(M.group || 'Structures')).push([M.name, PREFIX + M.id, M.height || 1]); return [...by]; }
  /** How wide a placed structure is to a vehicle (m; 0: nothing to hit). */
  const footOf = (it) => { const M = modelOf(it.item); return M ? (M.trunk || M.foot || 0) * (it.scale || 1) : 0; };

  /* ------------------------------------------------------------------------------------------------ in step with the planet */
  const PLN = () => window.OzonePlanet, planetOf = () => (S.proc && S.proc.planet && PLN() ? S.proc.planet : null);
  const squareKey = (pl) => PLN().sourceId(pl.p, pl.lat, pl.lon) + '|' + Math.round(S.width);
  const SYNC = { key: null };
  // The planet's list changed what stands in the square: the count, the shadows and what a vehicle can hit follow. (Not afterPlacing:
  // a structure is not part of the forest, which need not be grown again, and this must not write back to the planet.)
  function shown() { const el = document.getElementById('modelStats'); if (el) el.textContent = S.placed.length ? S.placed.length + ' item' + (S.placed.length === 1 ? '' : 's') + ' placed · saved with the project' : '';
    if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; if (typeof DRIVE !== 'undefined') DRIVE.obstSig = ''; window.dispatchEvent(new Event('ozone-placed')); }
  /** The planet's structures that stand in the square now open, set down in it (planetview.js calls this on landing, and
   *  whenever the planet's list changes); those the square had from the planet before are taken up first. */
  function fromPlanet() {
    for (let k = S.placed.length - 1; k >= 0; k--) if (S.placed[k].planet) S.placed.splice(k, 1);
    const pl = planetOf(); SYNC.key = pl ? squareKey(pl) : null; let n = 0;
    if (pl) { const PL = PLN(), p = PL.normalize(pl.p), sq = square(PL, pl, p.radius), h = S.width / 2;
      for (const t of load(PL.paramKey(p))) { if (!modelOf(t.id)) continue; const [x, z] = sq.toXZ(t.d); if (Math.abs(x) > h || Math.abs(z) > S.depth / 2) continue;
        S.placed.push({ item: PREFIX + t.id, scale: t.scale, x, z, yaw: sq.yaw(t.d, t.bearing), variant: 0, c1: phaseOf(t.d), c2: 0.5, planet: true, faced: true }); n++; } }
    shown(); return n;
  }
  /** The square's structures written to the planet: they replace whatever the planet had inside the square. */
  function toPlanet() {
    const pl = planetOf(); if (!pl || SYNC.key !== squareKey(pl)) return false; const PL = PLN(), p = PL.normalize(pl.p), sq = square(PL, pl, p.radius), key = PL.paramKey(p), inside = [];
    for (const it of S.placed) { if (!isStructure(it.item) || !modelOf(it.item) || Math.abs(it.x) > S.width / 2 || Math.abs(it.z) > S.depth / 2) continue; face(it);
      const d = sq.toDir(it.x, it.z); if (!it.planet) { it.planet = true; it.c1 = phaseOf(d); } inside.push({ id: it.item.slice(PREFIX.length), d, bearing: sq.bearing(it.x, it.z, it.yaw), scale: it.scale || 1 }); }
    const before = load(key), after = mergeSquare(before, sq, S.width, inside); if (JSON.stringify(encode(before)) === JSON.stringify(encode(after))) return false; save(key, after); return true;
  }
  window.addEventListener('ozone-placed-changed', toPlanet);
  window.addEventListener('ozone-planet-things', () => { const pl = planetOf(); if (pl && SYNC.key === squareKey(pl)) fromPlanet(); });

  index().then(() => { if (typeof fillModelList === 'function') fillModelList(); window.dispatchEvent(new Event('ozone-structures')); });
  return Object.assign(API, { draw, thumbnail, groups, footOf, built, fromPlanet, toPlanet, stats: () => ({ ...stats }) });
});
