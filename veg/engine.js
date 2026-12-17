/* Procedural Vegetation Engine — the engine (VegEngine).
 *
 * Ties the three levels together and owns nothing that draws:
 *   PLANT MORPHOLOGY   → PrototypeLibrary: a bounded, lazily filled library of generated plants, keyed by
 *                        (species, stage, variant, quality, season), each shared by every instance of it.
 *                        Large forests reuse a handful of variations; nothing per tree is unique geometry.
 *   ASSEMBLAGES        → the community configuration (VegEcology.COMMUNITIES, plus user composition weights).
 *   LANDSCAPE          → chunked, deterministic placement (VegEcology.placeChunk) streamed by distance from
 *                        the camera, with user EDITS layered on top as lightweight records keyed by the
 *                        plant's stable lattice id — never as geometry.
 *
 * The host (the renderer) gives a sampler whose height() IS the terrain renderer's own height function, and
 * receives, per prototype, packed instance data in the explorer's layout:
 * [x, y, z, height, yaw, c1, c2, lean] — 8 floats per instance.
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const m = factory(isNode ? require('./core.js') : root.VegCore, isNode ? require('./trees.js') : root.VegTrees, isNode ? require('./ferns.js') : root.VegFerns, isNode ? require('./ecology.js') : root.VegEcology);
  if (isNode) module.exports = m; else root.VegEngine = m;
})(typeof self !== 'undefined' ? self : this, function (C, T, F, E) {
  'use strict';
  const { hashSeed, clamp } = C;

  function stageHeights(species, stage) {
    if (T.presetOf(species)) { const h = T.presetOf(species).height; return h[stage] || h.mature; }
    if (F.FERN_PRESETS[species]) { const L = F.FERN_PRESETS[species].frond.length * (F.FERN_STAGE_MODS[stage] || F.FERN_STAGE_MODS.mature).size; return [L * 0.75, L * 1.05]; }
    return [1, 1];
  }
  const kindOf = (species) => (T.presetOf(species) ? 'tree' : F.FERN_PRESETS[species] ? 'fern' : null);
  const speciesName = (sp) => (T.presetOf(sp) || F.FERN_PRESETS[sp] || { name: sp }).name;

  /* ---------------------------------------------------------------- prototypes */
  function protoKey(d) {
    const params = d.params && Object.keys(d.params).length ? '|p' + hashSeed(JSON.stringify(d.params)).toString(36) : '';
    return `${d.species}|${d.stage}|${d.seed != null ? 's' + d.seed : 'v' + (d.variant || 0)}|q${d.quality ?? 1}|${kindOf(d.species) === 'fern' ? d.season || 'summer' : '-'}${d.form && d.form !== 'forest' ? '|f' + d.form : ''}${d.detail === 'hero' ? '|hero' : ''}${params}`;
  }
  function buildPlant(d) {
    const seed = d.seed != null ? d.seed >>> 0 : hashSeed('proto', d.species, d.stage, d.variant || 0);
    if (kindOf(d.species) === 'tree') return T.generateTree(d.species, { seed, stage: d.stage, form: d.form, quality: d.quality ?? 1, params: d.params, detail: d.detail });
    if (kindOf(d.species) === 'fern') return F.generateFern(d.species, { seed, stage: d.stage, quality: d.quality ?? 1, params: d.params, season: d.season });
    throw new Error('Unknown species ' + d.species);
  }
  class PrototypeLibrary {
    constructor(opts = {}) { this.max = opts.max || 96; this.map = new Map(); this.onEvict = opts.onEvict || null; this.built = 0; }
    has(key) { return this.map.has(key); }
    get(desc) {
      const key = protoKey(desc);
      let e = this.map.get(key);
      if (e) { this.map.delete(key); this.map.set(key, e); return e; } // most recently used last
      const plant = buildPlant(desc); this.built++;
      e = { key, desc: { ...desc }, plant };
      this.map.set(key, e);
      this.evict();
      return e;
    }
    // Keep in-use prototypes; drop the least recently used ones beyond the limit.
    evict(inUse) {
      for (const [k, v] of this.map) {
        if (this.map.size <= this.max) break;
        if (inUse && inUse.has(k)) continue;
        this.map.delete(k); if (this.onEvict) this.onEvict(v);
      }
    }
    clear() { for (const v of this.map.values()) if (this.onEvict) this.onEvict(v); this.map.clear(); }
  }

  /* ---------------------------------------------------------------- edits */
  /* Stored against a terrain key so edits come back with that terrain: {overrides: {id: {...}}, added: [...], regions: [...]}.
   * Every value is a procedural parameter — a position, a size, a seed — never geometry. */
  class EditStore {
    constructor(storage, key) { this.storage = storage; this.key = 'veg.edits.' + key; this.data = { overrides: {}, added: [], regions: [], seq: 0 }; this.load(); }
    load() { try { const t = this.storage && this.storage.getItem(this.key); if (t) this.data = Object.assign({ overrides: {}, added: [], regions: [], seq: 0 }, JSON.parse(t)); } catch (e) { /* unreadable edits are ignored, never half-applied */ } }
    save() { try { if (this.storage) this.storage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* storage full or blocked: the session still has them */ } }
    override(id, patch) { const o = (this.data.overrides[id] = Object.assign(this.data.overrides[id] || {}, patch)); this.save(); return o; }
    add(entry) { const id = 'u:' + (++this.data.seq); this.data.added.push({ ...entry, id }); this.save(); return id; }
    updateAdded(id, patch) { const a = this.data.added.find((q) => q.id === id); if (a) { Object.assign(a, patch); this.save(); } return a; }
    removeAdded(id) { this.data.added = this.data.added.filter((q) => q.id !== id); this.save(); }
    addRegion(r) { this.data.regions.push(r); this.save(); }
    clear() { this.data = { overrides: {}, added: [], regions: [], seq: this.data.seq }; this.save(); }
    get count() { return Object.keys(this.data.overrides).length + this.data.added.length; }
  }

  /* ---------------------------------------------------------------- the engine */
  const DEFAULTS = { seed: 2026, community: 'demo', density: 1, quality: 1, variants: 3, chunkSize: 32, viewDistance: 360, maxInstances: 60000, season: 'summer', fernStage: 'mature', strata: ['canopy', 'understorey', 'ground'], useCanopy: true, suitabilityStrength: 1, composition: {}, weights: {} };

  /** One of a species' variants by a number in [0, 1): each takes its `share` of the range in turn; past them all, none (the preset). */
  function pickVariant(list, r) { let t = 0; for (const v of list || []) { const s = Math.max(0, +v.share || 0); if (r >= t && r < t + s) return v; t += s; } return null; }

  class VegetationEngine {
    constructor(opts) {
      this.sampler = opts.sampler;
      this.cfg = Object.assign({}, DEFAULTS, opts.config || {});
      this.library = new PrototypeLibrary({ max: opts.maxPrototypes || 120, onEvict: opts.onEvict });
      this.edits = new EditStore(opts.storage, opts.terrainKey || 'default');
      this.chunks = new Map(); // "cx,cz" -> raw placements (before edits)
      this.version = 0;
    }
    // Everything the placement depends on. Changing any of it invalidates the chunk cache.
    placementConfig() {
      const c = this.cfg, regions = this.edits.data.regions, size = c.chunkSize;
      return {
        seed: c.seed >>> 0, community: c.community, mosaic: c.mosaic, density: c.density, composition: c.composition, weights: c.weights,
        variants: c.variants, strata: c.strata, useCanopy: c.useCanopy, canopyMin: c.canopyMin, suitabilityStrength: c.suitabilityStrength,
        stratumDensity: c.stratumDensity, fernStage: c.fernStage, excluded: c.excluded, stands: c.stands, stageHeights,
        cellSeed: regions.length ? (i, j, p) => { const x = (i + 0.5) * p, z = (j + 0.5) * p; let s = c.seed >>> 0; for (const r of regions) if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) s = r.seed >>> 0; return s; } : null,
      };
    }
    configure(patch) {
      const placementKeys = ['seed', 'community', 'mosaic', 'density', 'composition', 'weights', 'variants', 'strata', 'useCanopy', 'canopyMin', 'suitabilityStrength', 'stratumDensity', 'fernStage', 'excluded', 'stands', 'chunkSize'];
      const changed = Object.keys(patch).some((k) => placementKeys.includes(k) && JSON.stringify(patch[k]) !== JSON.stringify(this.cfg[k]));
      Object.assign(this.cfg, patch);
      if (changed) this.invalidate();
      this.version++;
      return changed;
    }
    invalidate(region) {
      if (!region) { this.chunks.clear(); return; }
      const s = this.cfg.chunkSize;
      for (const k of [...this.chunks.keys()]) { const [cx, cz] = k.split(',').map(Number); if ((cx + 1) * s > region.x0 - 8 && cx * s < region.x1 + 8 && (cz + 1) * s > region.z0 - 8 && cz * s < region.z1 + 8) this.chunks.delete(k); }
    }
    chunkKeysWithin(x, z, dist) {
      const s = this.cfg.chunkSize, B = this.sampler.bounds, out = [];
      const x0 = Math.max(B.minX, x - dist), x1 = Math.min(B.maxX, x + dist), z0 = Math.max(B.minZ, z - dist), z1 = Math.min(B.maxZ, z + dist);
      for (let cx = Math.floor(x0 / s); cx <= Math.floor(x1 / s); cx++) for (let cz = Math.floor(z0 / s); cz <= Math.floor(z1 / s); cz++) {
        const nx = clamp(x, cx * s, (cx + 1) * s), nz = clamp(z, cz * s, (cz + 1) * s);
        if (Math.hypot(nx - x, nz - z) <= dist) out.push([cx, cz, Math.hypot((cx + 0.5) * s - x, (cz + 0.5) * s - z)]);
      }
      return out.sort((a, b) => a[2] - b[2]);
    }
    chunk(cx, cz) {
      const k = cx + ',' + cz;
      let c = this.chunks.get(k);
      if (!c) { c = E.placeChunk(this.placementConfig(), this.sampler, cx, cz, this.cfg.chunkSize); this.chunks.set(k, c); }
      return c;
    }
    /* SAVED DEFINITIONS AS VARIANTS (cfg.definitions: { species: [{ id, share, params, form }] }, from the Asset Library's
     * definitions marked for the distribution). A placed plant of that species is grown from a definition's parameters
     * instead of the preset's for `share` of them. Which ones is decided by the plant's stable id alone, so it is the same
     * plant every time and in every chunk; where it stands, its stage and its height are the community's, unchanged.
     * A plant the user has given parameters or a seed of its own is left as it is. */
    variantOf(p) {
      const D = this.cfg.definitions, L = D && D[p.species]; if (!L || !L.length || p.params || p.seed != null) return p;
      const v = pickVariant(L, hashSeed('definition', p.id) / 4294967296); return v ? Object.assign({}, p, { params: v.params, form: v.form || p.form, definition: v.id }) : p;
    }
    // Plants with the user's edits applied: deletions dropped, moves/resizes/reseeds applied, user-added plants appended.
    applyEdits(list, bounds) {
      const O = this.edits.data.overrides, out = [];
      for (const p of list) { const o = O[p.id]; if (!o) { out.push(this.variantOf(p)); continue; } if (o.deleted) continue; out.push(this.variantOf(Object.assign({}, p, o, { edited: true }))); }
      for (const a of this.edits.data.added) if (!a.hidden && (!bounds || (a.x >= bounds[0] && a.x < bounds[1] && a.z >= bounds[2] && a.z < bounds[3]))) out.push(Object.assign({ stratum: 'user', c1: 0.5, c2: 0.5, lean: 0, variant: 0, user: true, kind: kindOf(a.species) }, a));
      return out;
    }
    /* Placements in the view, nearest chunks first, at most `maxChunks` newly generated per call (so streaming
     * never stalls a frame for long), capped at maxInstances (nearest kept). */
    plantsNear(x, z, opts = {}) {
      const dist = opts.viewDistance ?? this.cfg.viewDistance, maxNew = opts.maxChunks ?? Infinity;
      let fresh = 0, pending = 0; const raw = [];
      for (const [cx, cz] of this.chunkKeysWithin(x, z, dist)) {
        const k = cx + ',' + cz;
        if (!this.chunks.has(k)) { if (fresh >= maxNew) { pending++; continue; } fresh++; }
        raw.push(...this.chunk(cx, cz));
      }
      let plants = this.applyEdits(raw);
      if (plants.length > this.cfg.maxInstances) {
        const pr = { canopy: 0, user: 0, understorey: 1, ground: 2 };
        plants.sort((a, b) => (pr[a.stratum] - pr[b.stratum]) || (Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)));
        plants = plants.slice(0, this.cfg.maxInstances);
      }
      return { plants, pending, fresh };
    }
    describe(p) { return { species: p.species, stage: p.stage, form: p.form, variant: p.seed != null ? undefined : p.variant, seed: p.seed, quality: this.cfg.quality, season: this.cfg.season, params: p.params }; }
    prototypeFor(p) { return this.library.get(this.describe(p)); }
    /* Group placements by prototype and pack instances for the renderer. y comes from the SAME height function the
     * terrain is drawn with, with a small sink so a stem never floats on a slope. */
    pack(plants) {
      const groups = new Map();
      for (const p of plants) {
        const d = this.describe(p), key = protoKey(d);
        let g = groups.get(key); if (!g) { g = { key, desc: d, items: [] }; groups.set(key, g); }
        g.items.push(p);
      }
      // The renderer's own height (vertical exaggeration included) when the host gives one; placement reads true elevations.
      const hf = this.sampler.renderHeight || ((x, z) => this.sampler.height(x, z));
      for (const g of groups.values()) {
        const a = new Float32Array(g.items.length * 8);
        g.items.forEach((p, i) => {
          const y = hf(p.x, p.z), sink = p.kind === 'tree' ? 0.06 + 0.012 * p.height * this.slopeAt(p.x, p.z) : 0.015;
          a.set([p.x, y - sink, p.z, p.height, p.yaw, p.c1, p.c2, p.lean || 0], i * 8);
        });
        g.data = a;
      }
      return groups;
    }
    slopeAt(x, z) { const d = 1, h = this.sampler.height.bind(this.sampler); return clamp(Math.hypot(h(x + d, z) - h(x - d, z), h(x, z + d) - h(x, z - d)) / (2 * d), 0, 2); }
    // Pick the plant nearest a ground point (for selection), within `radius` metres.
    pick(plants, x, z, radius = 3) {
      let best = null, bd = radius;
      for (const p of plants) { const d = Math.hypot(p.x - x, p.z - z) - (p.kind === 'tree' ? Math.min(1.2, p.height * 0.02) : 0); if (d < bd) { bd = d; best = p; } }
      return best;
    }
    /* ---- edits (all by stable id) */
    edit(p, patch) { if (p.user) return this.edits.updateAdded(p.id, patch); return this.edits.override(p.id, patch); }
    remove(p) { if (p.user) this.edits.removeAdded(p.id); else this.edits.override(p.id, { deleted: true }); }
    duplicate(p, dx = 2.5, dz = 0) { return this.edits.add({ species: p.species, stage: p.stage, seed: p.seed, variant: p.variant, params: p.params, x: p.x + dx, z: p.z + dz, height: p.height, yaw: (p.yaw + 1.3) % (Math.PI * 2), c1: p.c1, c2: p.c2, lean: p.lean }); }
    addPlant(entry) { return this.edits.add(entry); }
    regenerateRegion(x0, z0, x1, z1, seed) { const r = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), seed: seed >>> 0 }; this.edits.addRegion(r); this.invalidate(r); return r; }
    /* Summary for the panel: counts by species and stratum, and the triangles the near level would cost. */
    summary(plants) {
      const bySpecies = {}, byStratum = {};
      for (const p of plants) { bySpecies[p.species] = (bySpecies[p.species] || 0) + 1; byStratum[p.stratum] = (byStratum[p.stratum] || 0) + 1; }
      return { total: plants.length, bySpecies, byStratum, prototypes: this.library.map.size, generated: this.library.built, inputs: this.sampler.inputs ? this.sampler.inputs() : {} };
    }
    exportPreset() {
      const c = this.cfg;
      return { generator: 'HRDEM Procedural Vegetation Engine', version: C.ENGINE_VERSION, kind: 'landscape', community: c.community, seed: c.seed, density: c.density, composition: c.composition, weights: c.weights, season: c.season, quality: c.quality, communityDefinition: E.COMMUNITIES[c.community] || null };
    }
  }

  return { VegetationEngine, PrototypeLibrary, EditStore, protoKey, buildPlant, stageHeights, kindOf, speciesName, pickVariant, DEFAULTS };
});
