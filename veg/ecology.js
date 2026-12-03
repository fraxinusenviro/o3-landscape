/* Procedural Vegetation Engine — ecology (VegEcology).
 *
 * Three questions, kept apart:
 *   1. WHAT IS THE SITE LIKE?  TerrainSampler → an environment record per point: elevation, slope,
 *      aspect, topographic position, and whatever optional layers the host supplies (moisture,
 *      canopy height, distance to water, depth to water, land cover, wetland polygons…). A layer
 *      the host does not have is ABSENT — never invented — and every run reports which inputs it
 *      actually used and where each came from.
 *   2. HOW WELL DOES A SPECIES SUIT IT?  Habitat suitability: a weighted geometric mean of
 *      trapezoidal response curves. A missing variable is neutral for every species, so absence
 *      shifts nothing. These are SIMPLIFIED DEMONSTRATION RULES, not predictive habitat models,
 *      and no terrain proxy is treated as evidence that a wetland exists.
 *   3. WHAT GROWS WHERE?  Communities (named assemblages with canopy, understorey and ground layers)
 *      placed on a GLOBAL JITTERED LATTICE: every candidate cell's fate is a pure function of its
 *      cell index, the seed and the environment there. Nothing depends on generation order, so a
 *      chunk regenerated or streamed back in comes out identical, and a plant's id (stratum:i:j)
 *      is stable — which is what lets a user's edits be stored against it.
 */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./core.js') : root.VegCore);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.VegEcology = m;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const { hash2, hashSeed, clamp, lerp, fbm2, TAU } = C;

  /* ---------------------------------------------------------------- plant registry */
  const PLANT_KINDS = {
    rspruce: 'tree', bfir: 'tree', wpine: 'tree', rpine: 'tree', jpine: 'tree', hemlock: 'tree', bspruce: 'tree', rmaple: 'tree', ybirch: 'tree', wbirch: 'tree', wspruce: 'tree', tamarack: 'tree', smaple: 'tree',
    ostrich: 'fern', nyfern: 'fern', cinnamon: 'fern', sensitive: 'fern', bracken: 'fern', interrupted: 'fern',
  };

  /* ---------------------------------------------------------------- response curves
   * trap(a, b, c, d): 0 below a, rising to 1 at b, 1 to c, falling to 0 at d.
   * Variables: moisture 0..1 (0 dry … 1 saturated), slope °, tpi m (+ ridge / − hollow), northness −1..1
   * (1 = north-facing), canopy m (canopy height overhead), distWater m, dtw m (depth to water). */
  const HABITAT = {
    rspruce: { moisture: [[0.12, 0.32, 0.72, 0.92], 1], slope: [[-1, 0, 25, 42], 0.5], tpi: [[-7, -2, 4, 10], 0.4] },
    bfir: { moisture: [[0.18, 0.4, 0.82, 0.97], 1], northness: [[-1.2, -0.2, 1, 1.2], 0.35], tpi: [[-8, -3, 3, 8], 0.4] },
    wpine: { moisture: [[-0.1, 0, 0.35, 0.62], 1], tpi: [[-3, 1, 15, 22], 0.6], slope: [[-1, 0, 30, 42], 0.3] },
    // red pine: well-drained sandy and gravelly ground, flats and gentle slopes; jack pine: the driest, poorest, most open sites
    rpine: { moisture: [[-0.1, 0, 0.32, 0.55], 1], tpi: [[-4, 0, 12, 20], 0.5], slope: [[-1, 0, 20, 32], 0.4] },
    jpine: { moisture: [[-0.15, 0, 0.25, 0.48], 1.2], tpi: [[-2, 2, 18, 28], 0.5], canopy: [[-1, 0, 6, 14], 0.5] },
    hemlock: { moisture: [[0.28, 0.5, 0.86, 1.02], 0.8], tpi: [[-16, -8, -1, 3], 0.7], northness: [[-1.2, 0, 1, 1.2], 0.4], slope: [[1, 7, 35, 46], 0.4], distWater: [[-1, 0, 60, 160], 0.4] },
    bspruce: { moisture: [[0.55, 0.76, 1, 1.1], 1.2], slope: [[-1, 0, 4, 9], 0.8], tpi: [[-10, -4, 0.5, 2.5], 0.5], dtw: [[-1, 0, 0.3, 1], 1] },
    rmaple: { moisture: [[-0.05, 0.18, 0.96, 1.05], 0.4] },
    smaple: { moisture: [[0.08, 0.25, 0.62, 0.82], 1], tpi: [[-6, -1, 12, 20], 0.5], slope: [[-1, 0, 30, 42], 0.3] },
    ybirch: { moisture: [[0.22, 0.4, 0.76, 0.92], 0.8], slope: [[-1, 3, 25, 36], 0.3], tpi: [[-6, -1, 6, 12], 0.3] },
    wbirch: { canopy: [[-1, 0, 6, 14], 0.6], moisture: [[0.04, 0.2, 0.66, 0.86], 0.5] },
    ostrich: { moisture: [[0.48, 0.7, 1, 1.1], 1], distWater: [[-1, 0, 25, 70], 0.9], tpi: [[-7, -3, 0, 2.5], 0.6], slope: [[-1, 0, 8, 16], 0.4] },
    nyfern: { moisture: [[0.12, 0.3, 0.66, 0.86], 0.6], canopy: [[2, 8, 40, 55], 0.4] },
    cinnamon: { moisture: [[0.55, 0.75, 1, 1.1], 1], slope: [[-1, 0, 6, 12], 0.4], dtw: [[-1, 0, 0.4, 1.2], 0.8] },
    sensitive: { moisture: [[0.42, 0.65, 1, 1.1], 0.9], distWater: [[-1, 0, 40, 110], 0.5], canopy: [[-1, 0, 12, 22], 0.3] },
    bracken: { moisture: [[-0.1, 0, 0.35, 0.56], 1], canopy: [[-1, 0, 5, 12], 0.6], tpi: [[-3, 0, 15, 25], 0.3] },
    interrupted: { moisture: [[0.28, 0.45, 0.76, 0.92], 0.8], canopy: [[-1, 1, 10, 18], 0.4] },
  };
  const trap = (x, [a, b, c, d]) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));

  /* Suitability of one species at one environment record → 0..1, and the variables it used. */
  function suitability(species, env, weights = {}) {
    const prof = HABITAT[species]; if (!prof) return { value: 1, used: [] };
    let s = 0, w = 0; const used = [];
    for (const k of Object.keys(prof)) {
      const x = env[k]; if (x == null || !Number.isFinite(x)) continue;
      const [curve, wt] = prof[k], ww = wt * (weights[k] ?? 1); if (ww <= 0) continue;
      s += ww * Math.log(Math.max(0.03, trap(x, curve))); w += ww; used.push(k);
    }
    return { value: w > 0 ? Math.exp(s / w) : 1, used };
  }

  /* ---------------------------------------------------------------- communities */
  const COMMUNITIES = {
    acadian: {
      name: 'Acadian mixed forest', description: 'Red spruce, balsam fir and hemlock with yellow birch and red maple; a mixed fern floor.',
      canopy: { density: 650, species: { rspruce: 0.3, bfir: 0.15, hemlock: 0.1, ybirch: 0.15, rmaple: 0.2, wbirch: 0.05, wpine: 0.05 }, stages: { mature: 0.7, juvenile: 0.24, senescent: 0.06 } },
      understorey: { density: 420, species: { bfir: 0.4, rspruce: 0.25, rmaple: 0.2, ybirch: 0.15 }, stages: { sapling: 0.65, juvenile: 0.35 } },
      ground: { density: 3200, species: { nyfern: 0.4, interrupted: 0.15, cinnamon: 0.12, sensitive: 0.1, ostrich: 0.08, bracken: 0.15 } },
      structure: { clusterScale: 28, clustering: 0.45, gapFreq: 0.12, gapScale: 45 }, prefer: { moisture: [[0.1, 0.3, 0.75, 0.95], 1] },
    },
    sprucefir: {
      name: 'Red Spruce–Balsam Fir forest', description: 'Dense conifer stand, fir regeneration beneath; sparse ferns in the shade.',
      canopy: { density: 900, species: { rspruce: 0.55, bfir: 0.35, ybirch: 0.06, wbirch: 0.04 }, stages: { mature: 0.72, juvenile: 0.22, senescent: 0.06 } },
      understorey: { density: 520, species: { bfir: 0.7, rspruce: 0.3 }, stages: { sapling: 0.7, juvenile: 0.3 } },
      ground: { density: 1800, species: { nyfern: 0.35, interrupted: 0.2, cinnamon: 0.2, ostrich: 0.1, sensitive: 0.15 } },
      structure: { clusterScale: 22, clustering: 0.35, gapFreq: 0.08, gapScale: 35 }, prefer: { moisture: [[0.15, 0.35, 0.8, 0.95], 1], northness: [[-1.2, -0.3, 1, 1.2], 0.3] },
    },
    pineland: {
      name: 'Pine forest', description: 'White and red pine on dry, sandy and gravelly ground, jack pine where it is poorest; heath and bracken beneath.',
      canopy: { density: 480, species: { wpine: 0.4, rpine: 0.3, jpine: 0.12, rspruce: 0.08, rmaple: 0.05, wbirch: 0.05 }, stages: { mature: 0.72, juvenile: 0.22, senescent: 0.06 } },
      understorey: { density: 220, species: { wpine: 0.35, rpine: 0.15, rmaple: 0.25, bfir: 0.25 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 2200, species: { bracken: 0.6, nyfern: 0.25, interrupted: 0.15 } },
      structure: { clusterScale: 30, clustering: 0.4, gapFreq: 0.14, gapScale: 45 }, prefer: { moisture: [[-0.1, 0, 0.3, 0.5], 1.2], tpi: [[-3, 1, 15, 25], 0.5] },
    },
    hemlock: {
      name: 'Hemlock forest', description: 'Deep shade under eastern hemlock on cool slopes and ravines; little understorey.',
      canopy: { density: 520, species: { hemlock: 0.75, rspruce: 0.1, ybirch: 0.15 }, stages: { mature: 0.7, senescent: 0.12, juvenile: 0.18 } },
      understorey: { density: 150, species: { hemlock: 0.6, bfir: 0.4 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 900, species: { nyfern: 0.5, interrupted: 0.2, cinnamon: 0.15, sensitive: 0.15 } },
      structure: { clusterScale: 30, clustering: 0.3, gapFreq: 0.05, gapScale: 50 }, prefer: { tpi: [[-16, -8, 0, 4], 0.8], northness: [[-1.2, 0, 1, 1.2], 0.5], moisture: [[0.25, 0.45, 0.85, 1], 0.6] },
    },
    hardwood: {
      name: 'Mixed hardwood forest', description: 'Sugar maple and yellow birch with red maple and white birch; patchy fern floor.',
      canopy: { density: 560, species: { smaple: 0.32, ybirch: 0.28, rmaple: 0.16, wbirch: 0.08, bfir: 0.08, rspruce: 0.08 }, stages: { mature: 0.7, juvenile: 0.25, senescent: 0.05 } },
      understorey: { density: 380, species: { smaple: 0.35, rmaple: 0.2, ybirch: 0.2, bfir: 0.25 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 3800, species: { nyfern: 0.5, interrupted: 0.2, bracken: 0.15, sensitive: 0.15 } },
      structure: { clusterScale: 26, clustering: 0.45, gapFreq: 0.12, gapScale: 40 }, prefer: { moisture: [[0.12, 0.3, 0.7, 0.9], 1], tpi: [[-5, -1, 10, 18], 0.4] },
    },
    swamp: {
      name: 'Forested swamp', description: 'Red maple and black spruce on saturated ground; cinnamon and sensitive fern.',
      canopy: { density: 600, species: { rmaple: 0.4, bspruce: 0.35, bfir: 0.15, ybirch: 0.1 }, stages: { mature: 0.6, juvenile: 0.3, senescent: 0.1 } },
      understorey: { density: 380, species: { bspruce: 0.4, rmaple: 0.35, bfir: 0.25 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 5200, species: { cinnamon: 0.45, sensitive: 0.25, ostrich: 0.1, interrupted: 0.2 } },
      structure: { clusterScale: 18, clustering: 0.55, gapFreq: 0.18, gapScale: 30 }, prefer: { moisture: [[0.55, 0.75, 1, 1.1], 1.4], slope: [[-1, 0, 4, 9], 0.6] },
    },
    riparian: {
      name: 'Riparian forest', description: 'Stream-side red maple, yellow birch, hemlock and fir; ostrich and sensitive fern on the banks.',
      canopy: { density: 520, species: { rmaple: 0.35, ybirch: 0.2, hemlock: 0.15, bfir: 0.15, wbirch: 0.15 }, stages: { mature: 0.65, juvenile: 0.28, senescent: 0.07 } },
      understorey: { density: 320, species: { rmaple: 0.4, bfir: 0.35, ybirch: 0.25 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 6000, species: { ostrich: 0.5, sensitive: 0.3, cinnamon: 0.2 } },
      structure: { clusterScale: 16, clustering: 0.55, gapFreq: 0.15, gapScale: 25 }, prefer: { distWater: [[-1, 0, 30, 80], 1.4], moisture: [[0.4, 0.6, 1, 1.1], 0.6] }, requires: ['distWater'],
    },
    fernfloor: {
      name: 'Fern-rich forest understorey', description: 'An open hardwood–hemlock canopy over a dense, continuous fern layer.',
      canopy: { density: 260, species: { ybirch: 0.4, rmaple: 0.3, hemlock: 0.3 }, stages: { mature: 0.75, senescent: 0.1, juvenile: 0.15 } },
      understorey: { density: 120, species: { rmaple: 0.5, ybirch: 0.5 }, stages: { sapling: 0.6, juvenile: 0.4 } },
      ground: { density: 9000, species: { nyfern: 0.45, interrupted: 0.2, ostrich: 0.15, cinnamon: 0.1, bracken: 0.1 } },
      structure: { clusterScale: 20, clustering: 0.6, gapFreq: 0.1, gapScale: 30 }, prefer: { moisture: [[0.25, 0.45, 0.8, 0.95], 1] },
    },
    demo: {
      name: 'Demonstration: spruce–fir–yellow birch over ferns', description: 'Red spruce, balsam fir and yellow birch of all sizes, with ostrich and New York fern beneath, in distinct density zones.',
      canopy: { density: 620, species: { rspruce: 0.45, bfir: 0.35, ybirch: 0.2 }, stages: { mature: 0.62, juvenile: 0.3, senescent: 0.08 } },
      understorey: { density: 380, species: { bfir: 0.55, rspruce: 0.3, ybirch: 0.15 }, stages: { sapling: 0.65, juvenile: 0.35 } },
      ground: { density: 4800, species: { ostrich: 0.42, nyfern: 0.58 } },
      structure: { clusterScale: 24, clustering: 0.6, gapFreq: 0.16, gapScale: 38, zones: true }, prefer: {},
    },
  };

  /* ---------------------------------------------------------------- the site */
  /* TerrainSampler: the host supplies height(x,z) and optional layers; everything else is derived from the
   * elevation surface itself. Coordinates are the host's local metres (x east, z SOUTH, so north is −z). */
  class TerrainSampler {
    constructor(host) {
      this.host = host; this.bounds = host.bounds;
      this.layers = host.layers || {};
      this.provenance = Object.assign({ elevation: host.elevationSource || 'terrain surface' }, host.provenance || {});
      this.useTerrainProxy = host.useTerrainProxy !== false;
    }
    height(x, z) { return this.host.height(x, z); }
    env(x, z) {
      const h = this.host.height(x, z), d = 2;
      const hx = (this.host.height(x + d, z) - this.host.height(x - d, z)) / (2 * d), hz = (this.host.height(x, z + d) - this.host.height(x, z - d)) / (2 * d);
      const slope = Math.atan(Math.hypot(hx, hz)) * 180 / Math.PI;
      // Aspect: the downslope direction. North is −z, so a slope facing north has its downhill toward −z (hz > 0).
      const northness = Math.hypot(hx, hz) < 1e-4 ? 0 : hz / Math.hypot(hx, hz);
      let ring = 0; const R = 15; for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; ring += this.host.height(x + Math.cos(a) * R, z + Math.sin(a) * R); }
      const tpi = h - ring / 8;
      const e = { elevation: h, slope, northness, tpi };
      for (const [k, f] of Object.entries(this.layers)) { const v = f(x, z); if (v != null && Number.isFinite(v)) e[k] = v; }
      if (e.moisture == null && this.useTerrainProxy) {
        // TERRAIN-POSITION MOISTURE PROXY: hollows and flats read wetter, ridges and steep slopes drier.
        // Derived from the elevation surface only; it is not a wetness model and says nothing about wetlands.
        e.moisture = clamp(0.45 - tpi * 0.06 - (slope - 4) * 0.012, 0, 1); e._moistureProxy = true;
      }
      return e;
    }
    // What a run actually used, for the panel and the export metadata.
    inputs() {
      const out = { elevation: this.provenance.elevation, slope: 'derived from elevation', aspect: 'derived from elevation', tpi: 'derived from elevation (15 m ring)' };
      for (const k of Object.keys(this.layers)) out[k] = this.provenance[k] || 'host layer';
      if (!this.layers.moisture) out.moisture = this.useTerrainProxy ? 'terrain-position proxy (procedural; not a wetness model)' : 'not available';
      for (const k of ['canopy', 'distWater', 'dtw', 'landcover', 'wetland']) if (!(k in out)) out[k] = 'not available';
      return out;
    }
  }

  /* ---------------------------------------------------------------- placement */
  const STRATA = {
    canopy: { pitch: 3.2, code: 1 },
    understorey: { pitch: 2.6, code: 2 },
    ground: { pitch: 0.95, code: 3 },
  };
  const u32 = (h) => h / 4294967296;
  function weightedPick(weights, r) { let t = 0; for (const k in weights) t += Math.max(0, weights[k]); if (t <= 0) return null; let x = r * t; for (const k in weights) { x -= Math.max(0, weights[k]); if (x <= 0) return k; } return Object.keys(weights)[0]; }

  /* A community at a point: one community everywhere, or the best-suited of a set ('mosaic'). The mosaic
   * is decided per 40 m cell with noise-warped boundaries so stands have irregular, stable edges. */
  function communityAt(cfg, env, x, z) {
    if (cfg.community !== 'mosaic') return cfg.community;
    const ids = cfg.mosaic || ['sprucefir', 'hardwood', 'hemlock', 'swamp', 'riparian', 'pineland', 'acadian'];
    let best = ids[0], bv = -1;
    for (const id of ids) {
      const pr = COMMUNITIES[id].prefer || {}; let s = 0, w = 0;
      for (const k of Object.keys(pr)) { const v = env[k]; if (v == null) continue; s += pr[k][1] * Math.log(Math.max(0.03, trap(v, pr[k][0]))); w += pr[k][1]; }
      // A community defined by an input the site lacks (riparian forest without any water layer) is not guessed at.
      const missing = (COMMUNITIES[id].requires || []).some((k) => env[k] == null);
      const val = (w ? Math.exp(s / w) : 0.5) * (missing ? 0.35 : 1) * (1 + 0.25 * fbm2(hashSeed(cfg.seed, id), x / 60, z / 60, 2));
      if (val > bv) { bv = val; best = id; }
    }
    return best;
  }

  /* A community layer reshaped by a mapped stand: for trees, the stand's own composition (85 %) over the community's (15 %);
   * mapped wetland with no species becomes black spruce and tamarack. Ferns and other ground plants keep the community's. */
  function standLayer(layer, sd, stratumName) {
    if (stratumName === 'ground') return layer;
    let comp = sd.comp;
    if (!comp && sd.wet) comp = { bspruce: 0.65, tamarack: 0.35 };
    if (!comp) return layer;
    const species = {}; let t = 0; for (const v of Object.values(layer.species)) t += v;
    for (const [sp, c] of Object.entries(comp)) species[sp] = c * 0.85;
    for (const [sp, c] of Object.entries(layer.species)) species[sp] = (species[sp] || 0) + 0.15 * c / (t || 1);
    return Object.assign({}, layer, { species });
  }

  /* Height by stage: the species' stage range (from the generator presets passed in as stageHeights). */
  function pickStage(stages, r) { return weightedPick(stages, r) || 'mature'; }

  /* Evaluate ONE lattice cell → a plant or null. Pure: depends only on (cfg, stratum, i, j). */
  function evalCell(cfg, sampler, stratumName, i, j, memo) {
    const key = stratumName + ':' + i + ':' + j;
    if (memo && memo.has(key)) return memo.get(key);
    const st = STRATA[stratumName], p = st.pitch * (cfg.pitchScale?.[stratumName] || 1);
    // A regenerated area carries its own seed: the cell's seed is decided by the cell index alone.
    const seed = cfg.cellSeed ? cfg.cellSeed(i, j, p) : cfg.seed;
    const h1 = hash2(seed, i, j, st.code), h2 = hash2(seed ^ 0x5bd1e995, i, j, st.code), h3 = hash2(seed ^ 0x1b873593, i, j, st.code);
    const x = (i + 0.5 + (u32(h1) - 0.5) * 0.8) * p, z = (j + 0.5 + (u32(h2) - 0.5) * 0.8) * p;
    const B = sampler.bounds;
    let out = null;
    if (x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ && !(cfg.excluded && cfg.excluded(x, z))) {
      const env = sampler.env(x, z);
      const comId = communityAt(cfg, env, x, z), com = COMMUNITIES[comId];
      // A mapped stand (GIS land model, e.g. a provincial forest inventory) under the point: its species composition replaces
      // most of the community's for trees, and its land class scales each layer (no trees on a field, shrubs on a harvest…).
      const sd = cfg.stands && env.standIdx != null ? cfg.stands[env.standIdx] : null;
      const layer = com && com[stratumName] && sd ? standLayer(com[stratumName], sd, stratumName) : com && com[stratumName];
      if (layer && !(env.water > 0.5) && env.slope < 48) {
        const S = com.structure || {}, dens = layer.density * (cfg.density ?? 1) * (cfg.stratumDensity?.[stratumName] ?? 1) * (sd ? (sd.f?.[stratumName] ?? 1) : 1);
        // Spatially correlated clustering and canopy gaps (smooth seeded noise, so stands and openings are coherent).
        const cl = fbm2(hashSeed(cfg.seed, 'cluster', stratumName), x / (S.clusterScale || 25), z / (S.clusterScale || 25), 3);
        let field = clamp(1 + (S.clustering || 0) * cl * 1.8, 0.05, 2.2);
        const gap = fbm2(hashSeed(cfg.seed, 'gap'), x / (S.gapScale || 40), z / (S.gapScale || 40), 2) < -0.62 + 0.9 * (S.gapFreq || 0);
        if (gap) field *= stratumName === 'canopy' ? 0.08 : stratumName === 'understorey' ? 1.8 : 1.35;
        if (S.zones) field *= 0.35 + 1.3 * (0.5 + 0.5 * Math.sin(x * 0.012 + 0.7) * Math.cos(z * 0.010 - 0.4)); // demonstration: distinct density zones
        // LiDAR canopy constraint: where a canopy height model exists, trees stand only where it shows canopy and the
        // understorey thins under it; ferns are unaffected beyond their own shade preference.
        if (env.canopy != null && cfg.useCanopy !== false) {
          if (stratumName === 'canopy' && env.canopy < (cfg.canopyMin ?? 5)) field = 0;
          if (stratumName === 'understorey') field *= env.canopy > 12 ? 0.6 : env.canopy < 0.5 ? 0.5 : 1.2;
        }
        const w = {}; let suitSum = 0, compSum = 0;
        for (const [sp, c] of Object.entries(layer.species)) {
          const wt = c * (cfg.composition?.[stratumName]?.[sp] ?? 1);
          const s = suitability(sp, env, cfg.weights).value; w[sp] = wt * Math.pow(s, (cfg.suitabilityStrength ?? 1) * (sd && sd.comp ? 0.25 : 1)); // a mapped stand's species are observed, not inferred: the site model only nudges them suitSum += w[sp]; compSum += wt;
        }
        const siteFit = compSum > 0 ? clamp(suitSum / compSum, 0, 1) : 0;
        const prob = clamp(dens * p * p / 10000 * field * Math.pow(Math.max(0.05, siteFit), 0.7), 0, 0.97);
        if (u32(h3) < prob) {
          const r4 = u32(hash2(seed, i, j, 11 + st.code)), r5 = u32(hash2(seed, i, j, 21 + st.code)), r6 = u32(hash2(seed, i, j, 31 + st.code)), r7 = u32(hash2(seed, i, j, 41 + st.code));
          const species = weightedPick(w, r4);
          if (species) {
            const kind = PLANT_KINDS[species];
            let stage = kind === 'fern' ? 'mature' : pickStage(layer.stages || { mature: 1 }, r5);
            const range = cfg.stageHeights(species, stage);
            let height = lerp(range[0], range[1], r6);
            if (kind === 'tree' && stratumName === 'canopy' && sd && sd.height && !(env.canopy != null && cfg.useCanopy !== false)) {
              // The stand's photo-interpreted height, where there is no measured canopy.
              height = sd.height * (0.78 + 0.36 * r6);
              stage = height >= cfg.stageHeights(species, 'mature')[0] * 0.85 ? (r5 < 0.06 ? 'senescent' : 'mature') : 'juvenile';
            }
            if (kind === 'tree' && stratumName === 'canopy' && env.canopy != null && cfg.useCanopy !== false && env.canopy >= (cfg.canopyMin ?? 5)) {
              // Measured canopy height sets the tree's height; its stage follows from that height.
              height = env.canopy * (0.92 + 0.1 * r6);
              stage = height >= cfg.stageHeights(species, 'mature')[0] * 0.85 ? (r5 < 0.08 ? 'senescent' : 'mature') : 'juvenile';
            }
            if (kind === 'fern') { const fs = cfg.fernStage || 'mature'; stage = fs; height = cfg.stageHeights(species, fs)[0] * (0.75 + 0.5 * r6); }
            out = {
              id: key, stratum: stratumName, species, kind, stage, community: comId,
              variant: Math.floor(u32(hash2(seed, i, j, 51 + st.code)) * (cfg.variants || 3)),
              x, z, height, yaw: r7 * TAU, c1: u32(hash2(seed, i, j, 61)), c2: u32(hash2(seed, i, j, 71)),
              lean: kind === 'tree' ? Math.pow(u32(hash2(seed, i, j, 81)), 3) * 0.08 * (1 + 1.5 * (env.moisture || 0)) : 0,
              suit: siteFit,
            };
          }
        }
      }
    }
    if (memo) memo.set(key, out);
    return out;
  }

  /* Plants of one stratum whose lattice cell lies in [x0,x1)×[z0,z1). Canopy trees are THINNED by
   * dominance: a tree is dropped when a taller neighbour stands within its crown radius. The test reads
   * the neighbour's own cell evaluation, so it too is independent of order and of chunk boundaries. */
  function placeStratum(cfg, sampler, stratumName, x0, z0, x1, z1, memo) {
    const p = STRATA[stratumName].pitch * (cfg.pitchScale?.[stratumName] || 1), out = [];
    // A cell belongs to the chunk containing its ORIGIN (i·p, j·p), so neighbouring chunks partition the lattice exactly.
    const i0 = Math.ceil(x0 / p), i1 = Math.ceil(x1 / p) - 1, j0 = Math.ceil(z0 / p), j1 = Math.ceil(z1 / p) - 1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = evalCell(cfg, sampler, stratumName, i, j, memo); if (!c) continue;
      if (stratumName === 'canopy' || stratumName === 'understorey') {
        const R = stratumName === 'canopy' ? Math.max(1.4, c.height * 0.14) : Math.max(0.9, c.height * 0.25), reach = Math.ceil(R / p);
        let dominated = false;
        for (let di = -reach; di <= reach && !dominated; di++) for (let dj = -reach; dj <= reach; dj++) {
          if (!di && !dj) continue;
          const n = evalCell(cfg, sampler, stratumName, i + di, j + dj, memo); if (!n) continue;
          if (Math.hypot(n.x - c.x, n.z - c.z) < R && (n.height > c.height || (n.height === c.height && n.id < c.id))) { dominated = true; break; }
        }
        if (dominated) continue;
      }
      out.push(c);
    }
    return out;
  }

  // All strata of one square chunk.
  function placeChunk(cfg, sampler, cx, cz, size) {
    const x0 = cx * size, z0 = cz * size, memo = new Map(), out = [];
    for (const s of cfg.strata || ['canopy', 'understorey', 'ground']) out.push(...placeStratum(cfg, sampler, s, x0, z0, x0 + size, z0 + size, memo));
    return out;
  }

  return { PLANT_KINDS, HABITAT, COMMUNITIES, STRATA, TerrainSampler, suitability, trap, communityAt, evalCell, placeStratum, placeChunk };
});
