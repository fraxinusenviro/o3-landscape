/* Procedural Vegetation Engine — binary glTF export (VegGLB).
 *
 * Writes real mesh geometry, in METRES, origin at the plant's base, Y up:
 *   scene
 *    └── "<Species> (<stage>)"          extras: species, generator version, seed, every parameter
 *         ├── "Stem and branches"       material Bark (+ Deadwood)
 *         └── "Foliage"                 material Foliage cards (textured, alpha-masked, double-sided)
 *                                         + Foliage (crown mass and fronds, per-vertex COLOR_0)
 *
 * Foliage cards carry the shared foliage atlas: the exporter crops the species' atlas region (opts.texture
 * supplies the PNG — the page paints it; under node:test a stub) and remaps the cards' UVs into it, with the
 * season's colour baked in. Other foliage colour: baseColorFactor is the lightest foliage colour in the plant
 * and COLOR_0 is each vertex's colour divided by it, so a viewer that applies vertex colours shows the plant as
 * generated and one that ignores them still shows green foliage. A bounded SELECTION of placed plants exports as one node per plant
 * (translation, rotation, scale) sharing one mesh per prototype. Nothing here touches the DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('./core.js') : root.VegCore, node ? require('./atlas.js') : root.VegAtlas);
  if (node) module.exports = m; else root.VegGLB = m;
})(typeof self !== 'undefined' ? self : this, function (C, VA) {
  'use strict';
  const FLOATS = C.FLOATS, PART = C.PART;
  const GROUPS = { wood: [PART.BARK, PART.DEAD], foliage: [PART.SOLID, PART.BLADE, PART.LEAF, PART.RGB], cards: [PART.CARD] };
  // The atlas rectangle a material's cards sample: the union of its regions, in UV.
  function atlasRect(mat) { const rs = VA.regionsFor(mat.atlas || 'spruce'); return [Math.min(...rs.map((r) => r.u0)), Math.min(...rs.map((r) => r.v0)), Math.max(...rs.map((r) => r.u1)), Math.max(...rs.map((r) => r.v1))]; }

  function vertexColour(arr, o, mat) {
    const part = C.partId(arr[o + 8]);
    if (part === PART.RGB) return [arr[o + 6], arr[o + 7], C.clamp((arr[o + 8] - PART.RGB - .05) / .9, 0, 1)];
    if (part === PART.DEAD) return mat.dead || [0.42, 0.4, 0.37];
    if (part === PART.BARK) return mat.bark || [0.3, 0.22, 0.17];
    const A = mat.leafA, B = mat.leafB;
    if (part === PART.LEAF) { const t = Math.min(1, Math.max(0, arr[o + 6])), b = arr[o + 7] || 1; return [0, 1, 2].map((k) => Math.min(1, (A[k] + (B[k] - A[k]) * t) * b)); }
    if (part === PART.SOLID) { const ao = Math.min(1, Math.max(0.2, arr[o + 9])), m = [0, 1, 2].map((k) => (A[k] + B[k]) / 2); return m.map((v) => v * (0.55 + 0.45 * ao)); }
    return A;
  }

  /* One primitive's arrays from the vertices of the given parts, deduplicated into an indexed mesh, scaled to metres. */
  function primitive(arr, parts, scale, mat, withColour, uvRect) {
    const map = new Map(), pos = [], nrm = [], uv = [], col = [], idx = [];
    for (let o = 0; o < arr.length; o += FLOATS * 3) {
      if (!parts.includes(C.partId(arr[o + 8]))) continue;
      for (let v = 0; v < 3; v++) {
        const q = o + v * FLOATS;
        const key = arr[q].toFixed(6) + ',' + arr[q + 1].toFixed(6) + ',' + arr[q + 2].toFixed(6) + ',' + arr[q + 3].toFixed(3) + ',' + arr[q + 4].toFixed(3) + ',' + arr[q + 5].toFixed(3) + ',' + arr[q + 6].toFixed(4) + ',' + arr[q + 7].toFixed(4) + ',' + arr[q + 8];
        let i = map.get(key);
        if (i === undefined) {
          i = pos.length / 3; map.set(key, i);
          pos.push(arr[q] * scale, arr[q + 1] * scale, arr[q + 2] * scale);
          const l = Math.hypot(arr[q + 3], arr[q + 4], arr[q + 5]) || 1; nrm.push(arr[q + 3] / l, arr[q + 4] / l, arr[q + 5] / l);
          if (uvRect) uv.push((arr[q + 6] - uvRect[0]) / (uvRect[2] - uvRect[0]), (arr[q + 7] - uvRect[1]) / (uvRect[3] - uvRect[1]));
          else uv.push(arr[q + 6], arr[q + 7] / 30 * scale);
          if (withColour) col.push(...vertexColour(arr, q, mat));
        }
        idx.push(i);
      }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: withColour ? new Float32Array(col) : null, idx: new Uint32Array(idx) };
  }

  class GLTFBuilder {
    constructor(generator) { this.json = { asset: { version: '2.0', generator }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] }; this.chunks = []; this.offset = 0; }
    view(typed, target) {
      const pad = (4 - (this.offset % 4)) % 4; if (pad) { this.chunks.push(new Uint8Array(pad)); this.offset += pad; }
      const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
      this.chunks.push(bytes);
      const v = { buffer: 0, byteOffset: this.offset, byteLength: bytes.byteLength }; if (target) v.target = target;
      this.offset += bytes.byteLength; this.json.bufferViews.push(v); return this.json.bufferViews.length - 1;
    }
    accessor(typed, type, comps, target, minmax) {
      const a = { bufferView: this.view(typed, target), componentType: typed instanceof Uint32Array ? 5125 : 5126, count: typed.length / comps, type };
      if (minmax) { const mn = Array(comps).fill(Infinity), mx = Array(comps).fill(-Infinity); for (let i = 0; i < typed.length; i++) { const k = i % comps; if (typed[i] < mn[k]) mn[k] = typed[i]; if (typed[i] > mx[k]) mx[k] = typed[i]; } a.min = mn; a.max = mx; }
      this.json.accessors.push(a); return this.json.accessors.length - 1;
    }
    material(m) { this.json.materials.push(m); return this.json.materials.length - 1; }
    // An embedded image (PNG bytes) as a texture; returns the texture index.
    texture(png, name) {
      const j = this.json; j.images = j.images || []; j.textures = j.textures || []; j.samplers = j.samplers || [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
      j.images.push({ name, mimeType: 'image/png', bufferView: this.view(png) }); j.textures.push({ sampler: 0, source: j.images.length - 1 }); return j.textures.length - 1;
    }
    mesh(name, prims) {
      const out = [];
      for (const { p, material } of prims) {
        if (!p.idx.length) continue;
        const attributes = { POSITION: this.accessor(p.pos, 'VEC3', 3, 34962, true), NORMAL: this.accessor(p.nrm, 'VEC3', 3, 34962), TEXCOORD_0: this.accessor(p.uv, 'VEC2', 2, 34962) };
        if (p.col) attributes.COLOR_0 = this.accessor(p.col, 'VEC3', 3, 34962);
        out.push({ attributes, indices: this.accessor(p.idx, 'SCALAR', 1, 34963), material, mode: 4 });
      }
      if (!out.length) return null;
      this.json.meshes.push({ name, primitives: out }); return this.json.meshes.length - 1;
    }
    node(n) { this.json.nodes.push(n); return this.json.nodes.length - 1; }
    toGLB() {
      const pad4 = (n) => (n + 3) & ~3;
      this.json.buffers[0].byteLength = this.offset;
      let jsonText = JSON.stringify(this.json); const jsonBytes = new TextEncoder().encode(jsonText);
      const jl = pad4(jsonBytes.length), bl = pad4(this.offset), total = 12 + 8 + jl + 8 + bl;
      const out = new Uint8Array(total), dv = new DataView(out.buffer);
      dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
      dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(jsonBytes, 20); for (let i = 20 + jsonBytes.length; i < 20 + jl; i++) out[i] = 0x20;
      let o = 20 + jl; dv.setUint32(o, bl, true); dv.setUint32(o + 4, 0x004E4942, true); o += 8;
      for (const c of this.chunks) { out.set(c, o); o += c.byteLength; }
      return out;
    }
  }

  function maxColour(cols, fallback) { if (!cols || !cols.length) return fallback; const m = [0, 0, 0]; for (let i = 0; i < cols.length; i++) m[i % 3] = Math.max(m[i % 3], cols[i]); return m.map((v) => Math.max(1e-3, v)); }

  /* The textured card material for a foliage material, made once per export (opts.texture paints the crop). */
  function cardMaterial(b, mat, opts, cache) {
    const rect = atlasRect(mat), key = (mat.atlas || 'spruce') + '|' + (mat.recolor || []).join(',');
    if (cache.has(key)) return cache.get(key);
    let tex = null;
    if (opts.texture) { const png = opts.texture(rect, mat); if (png && png.length) tex = b.texture(png, 'Foliage atlas: ' + (mat.atlas || 'spruce')); }
    const avg = [0, 1, 2].map((k) => (mat.leafA[k] + mat.leafB[k]) / 2);
    const m = b.material({ name: 'Foliage cards', doubleSided: true, alphaMode: tex != null ? 'MASK' : 'OPAQUE', alphaCutoff: tex != null ? 0.5 : undefined,
      pbrMetallicRoughness: Object.assign({ baseColorFactor: tex != null ? [1, 1, 1, 1] : [...avg, 1], metallicFactor: 0, roughnessFactor: 0.75 }, tex != null ? { baseColorTexture: { index: tex } } : {}) });
    const out = { material: m, rect }; cache.set(key, out); return out;
  }
  /* Add one prototype's meshes (in metres) to the builder; returns {wood, foliage} mesh indices and materials. */
  function addPrototype(b, plant, mat, lod, opts = {}, cache = new Map()) {
    const arr = plant.lods[Math.min(lod, plant.lods.length - 1)], H = plant.stats.heightM;
    const bark = primitive(arr, [PART.BARK], H, mat, false), dead = primitive(arr, [PART.DEAD], H, mat, false), fol = primitive(arr, GROUPS.foliage, H, mat, true);
    const hasCards = (() => { for (let o = 8; o < arr.length; o += FLOATS) if (Math.round(arr[o]) === PART.CARD) return true; return false; })(); // a card's part carries its age as a fraction
    const card = hasCards ? cardMaterial(b, mat, opts, cache) : null, cards = hasCards ? primitive(arr, GROUPS.cards, H, mat, false, card.rect) : null;
    const fmax = maxColour(fol.col, mat.leafA);
    if (fol.col) for (let i = 0; i < fol.col.length; i++) fol.col[i] = Math.min(1, fol.col[i] / fmax[i % 3]);
    const barkCol = (mat.bark || [0.3, 0.22, 0.17]);
    const mBark = b.material({ name: 'Bark', pbrMetallicRoughness: { baseColorFactor: [...barkCol, 1], metallicFactor: 0, roughnessFactor: 0.92 } });
    const mDead = dead.idx.length ? b.material({ name: 'Deadwood', pbrMetallicRoughness: { baseColorFactor: [...(mat.dead || [0.42, 0.4, 0.37]), 1], metallicFactor: 0, roughnessFactor: 0.95 } }) : null;
    const mFol = b.material({ name: 'Foliage', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...fmax, 1], metallicFactor: 0, roughnessFactor: 0.7 } });
    const kind = plant.kind === 'fern' ? 'Stipes and rachises' : 'Stem and branches';
    const folPrims = [{ p: fol, material: mFol }]; if (cards) folPrims.unshift({ p: cards, material: card.material });
    return { wood: b.mesh(kind, [{ p: bark, material: mBark }, { p: dead, material: mDead }]), foliage: b.mesh('Foliage', folPrims), triangles: (bark.idx.length + dead.idx.length + fol.idx.length + (cards ? cards.idx.length : 0)) / 3 };
  }

  function metadata(plant, extra) {
    const P = plant.params;
    return Object.assign({ generator: 'HRDEM Procedural Vegetation Engine', generatorVersion: C.ENGINE_VERSION, kind: plant.kind, species: plant.species, name: P.name, latin: P.latin, stage: P.stage, seed: P.seed, heightM: +plant.stats.heightM.toFixed(3), units: 'metres', up: 'Y', origin: 'plant base', parameters: P }, extra || {});
  }

  /* A single plant → .glb bytes. opts.lod: 0 full detail (default), 1 simplified. */
  function exportPlant(plant, mat, opts = {}) {
    const b = new GLTFBuilder('HRDEM Procedural Vegetation Engine ' + C.ENGINE_VERSION), P = plant.params;
    const m = addPrototype(b, plant, mat, opts.lod || 0, opts);
    const kids = [];
    if (m.wood != null) kids.push(b.node({ name: plant.kind === 'fern' ? 'Stipes and rachises' : 'Stem and branches', mesh: m.wood }));
    if (m.foliage != null) kids.push(b.node({ name: 'Foliage', mesh: m.foliage }));
    const rootNode = b.node({ name: `${P.name} (${P.stage})`, children: kids, extras: metadata(plant, { simplified: (opts.lod || 0) > 0, triangles: m.triangles }) });
    b.json.scenes[0].nodes.push(rootNode);
    b.json.asset.extras = { species: plant.species, seed: P.seed };
    return b.toGLB();
  }

  /* A bounded selection of placed plants → one .glb. items: [{plant, material, x, y, z, yaw, height, id}] in metres,
   * positioned relative to the selection's centre (x, z) and the lowest base (y). */
  function exportSelection(items, opts = {}) {
    if (!items.length) throw new Error('Nothing selected to export');
    if (items.length > (opts.maxItems || 400)) throw new Error(`Selection too large (${items.length} plants; the limit is ${opts.maxItems || 400}). Export a smaller area.`);
    const b = new GLTFBuilder('HRDEM Procedural Vegetation Engine ' + C.ENGINE_VERSION);
    const cx = items.reduce((s, i) => s + i.x, 0) / items.length, cz = items.reduce((s, i) => s + i.z, 0) / items.length, y0 = Math.min(...items.map((i) => i.y));
    const protos = new Map(), children = [], texCache = new Map();
    for (const it of items) {
      const key = it.protoKey || it.plant;
      let m = protos.get(key); if (!m) { m = addPrototype(b, it.plant, it.material, opts.lod || 0, opts, texCache); protos.set(key, m); }
      const s = it.height / it.plant.stats.heightM, q = [0, Math.sin(-it.yaw / 2), 0, Math.cos(-it.yaw / 2)];
      const kids = [];
      if (m.wood != null) kids.push(b.node({ name: 'Stem and branches', mesh: m.wood }));
      if (m.foliage != null) kids.push(b.node({ name: 'Foliage', mesh: m.foliage }));
      children.push(b.node({ name: `${it.plant.params.name} ${it.id || ''}`.trim(), translation: [it.x - cx, it.y - y0, it.z - cz], rotation: q, scale: [s, s, s], children: kids, extras: { id: it.id, species: it.plant.species, stage: it.plant.params.stage, seed: it.plant.params.seed, heightM: +it.height.toFixed(3) } }));
    }
    const rootNode = b.node({ name: 'Vegetation selection', children, extras: { generator: 'HRDEM Procedural Vegetation Engine', generatorVersion: C.ENGINE_VERSION, plants: items.length, prototypes: protos.size, centre: opts.centre || null, units: 'metres', up: 'Y' } });
    b.json.scenes[0].nodes.push(rootNode);
    return b.toGLB();
  }

  /* Minimal reader (tests and round-trip checks): header, JSON and BIN chunks, and typed views of accessors. */
  function readGLB(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('bad magic');
    const version = dv.getUint32(4, true), length = dv.getUint32(8, true);
    let o = 12, json = null, bin = null;
    while (o < length) { const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(u8.subarray(o + 8, o + 8 + len))); else if (type === 0x004E4942) bin = u8.subarray(o + 8, o + 8 + len); o += 8 + len; }
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
    const accessor = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = a.componentType === 5125 ? Uint32Array : Float32Array; return new T(bin.buffer.slice(bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0) + a.count * comps[a.type] * 4)); };
    return { version, length, json, bin, accessor };
  }

  return { exportPlant, exportSelection, readGLB, GLTFBuilder };
});
