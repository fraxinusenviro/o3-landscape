/* OZONE — the planet's ENVIRONMENTAL ATTRIBUTES (experimental; pure: no DOM, no WebGL). planetview.js draws them as
 * diagnostic layers and a point inspector; planetgeology.js asks them for its rock in the 'structural' geology mode;
 * test/planetenv.test.js checks them. Off by default: nothing here is made unless asked for, and asking changes nothing
 * the planet already draws (the ground, the rivers, the biomes).
 *
 * WHAT IT IS. One answer to "what is the ground made of, and how wet is it, here", read from the planet as it is: its
 * elevation (planet.js elev), its climate, and its ONE drainage network (planet.js hydrology, with `fields` on). It adds no
 * second elevation surface and no second river network; it derives attributes from the ones there are. Its geological
 * framework is adapted from STRATA v4 (geology.js's field, engine.js's soils and wetlands), rewritten for a sphere:
 *
 *  PROVINCE     Broad structural provinces (the eight planetgeology.js has, so LITHOS presets follow), chosen by
 *               low-frequency noise and the relief of the ground AS GENERATED (planet.js natural, at a fixed coarse detail,
 *               so painting or sculpting does not move it): orogenic provinces (metamorphic belt, slate, quartzite, shield)
 *               under the high ground, basins and platforms in the lowlands. NOT from the biome: that was planetgeology.js's
 *               legacy rule, which remains its default.
 *  STRATA       A stratigraphic coordinate φ (metres) at any point, above or below the ground: its height, less a regional
 *               tilt along a dip coordinate G (arc length toward a pole chosen by the seed: a scalar field with a gradient of
 *               exactly 1 m/m), less folds (sinusoids across the strike, warped), less fault throws (steps where fault fields
 *               cross zero). The rock is the province's bed sequence at φ. Dip and strike are φ's gradient, analytically.
 *  FRACTURE     Two joint sets (along and across the strike) and the damage zones of the faults, 0..1. Erodibility is the
 *               lithology's K raised with fracture, as STRATA's is (K·(1 + 1.5·fracture)).
 *  REGOLITH     Weathered rock and soil above bedrock (m), a PROXY: produced by weathering (the lithology's rate, warmer and
 *               wetter faster) and kept where the slope lets it lie; deposits added from the drainage (alluvium on valley
 *               floors), from cold (a till proxy) and from wetness (an organic proxy). Its surficial class follows.
 *  WATER        Effective drained area from the hydrology's own fields; height above the nearest drainage (HAND); a wetness
 *               index ln(a / tan β); a DEPTH-TO-WATER PROXY from HAND, climate and permeability; a WETLAND POTENTIAL and a
 *               soil-drainage proxy (STRATA's codes 0..6, 5 and 6 minerotrophic and ombrotrophic peat potential).
 *  EXPOSURE     How likely bedrock is to show at the surface (0..1): thin regolith, steep or convex ground, frost.
 *
 * EVERYTHING HERE IS A PROXY. None of it is measured or calibrated against real data: a depth-to-water proxy is not a
 * groundwater observation, a wetland potential is not a wetland classification and a soil code is not soil chemistry. The
 * names say so, and the inspector does.
 *
 * VERSIONED. ENV_VERSION changes when any answer for the same planet would change; cache keys (planetview.js) carry it.
 * DETERMINISTIC. Every answer is a function of the planet's seed and parameters, the direction and the hydrology fields.
 *
 * FRAMES. Also here: the transforms between a STRATA regional grid (x east, y south, z up; upper-left origin; cell
 * centres), OZONE's local frame (x east, y up, z south; right-handed; centred) and the sphere (planet.js frame), with the
 * curvature of the sphere taken by the exponential map at the frame's origin. */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzonePlanetEnv = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ENV_VERSION = 3; // 2: depth to water from the relaxed head (planet.js fields), lake capacities; 3: the planet's own geology settings, the evolution layer
  const PI = Math.PI, DEG = 180 / PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  /* LITHOLOGIES, by LITHOS's own index (lithos.js), so a rock here is the rock LITHOS draws. K: relative erodibility (STRATA v4's
   * for the six it has: granite 0.44, quartzite 0.26, sandstone 0.95, carbonate 1.65, shale 2.2, gneiss 0.55; the other three
   * placed among them). perm: a permeability proxy 0..1. weather: how fast it weathers 0..1 (chemically or by frost). base:
   * its base-cation (calcium, magnesium) proxy 0..1, which decides whether a peatland on it would be fed minerals.
   * reg: how thick the weathered mantle it makes can grow, relative. All relative values for a diagnostic, not measurements. */
  const LITHOLOGY = [
    { id: 0, key: 'granite', name: 'Granite', K: 0.44, perm: 0.15, weather: 0.45, base: 0.2, reg: 1.1, rgb: [196, 160, 150] },
    { id: 1, key: 'sandstone', name: 'Sandstone', K: 0.95, perm: 0.7, weather: 0.55, base: 0.25, reg: 1.0, rgb: [214, 160, 96] },
    { id: 2, key: 'limestone', name: 'Limestone', K: 1.65, perm: 0.8, weather: 0.85, base: 1.0, reg: 0.6, rgb: [170, 196, 150] },
    { id: 3, key: 'slate', name: 'Slate and shale', K: 2.2, perm: 0.1, weather: 0.8, base: 0.45, reg: 1.2, rgb: [110, 124, 148] },
    { id: 4, key: 'gneiss', name: 'Gneiss', K: 0.55, perm: 0.15, weather: 0.35, base: 0.35, reg: 0.9, rgb: [160, 146, 170] },
    { id: 5, key: 'basalt', name: 'Basalt', K: 0.6, perm: 0.45, weather: 0.6, base: 0.7, reg: 1.0, rgb: [92, 84, 88] },
    { id: 6, key: 'conglomerate', name: 'Conglomerate', K: 0.8, perm: 0.65, weather: 0.5, base: 0.3, reg: 0.9, rgb: [186, 132, 110] },
    { id: 7, key: 'quartzite', name: 'Quartzite', K: 0.26, perm: 0.2, weather: 0.15, base: 0.05, reg: 0.5, rgb: [232, 224, 200] },
    { id: 8, key: 'schist', name: 'Schist', K: 1.0, perm: 0.2, weather: 0.6, base: 0.4, reg: 1.0, rgb: [128, 150, 132] },
  ];
  /* PROVINCES (planetgeology.js's eight): the bed sequence (LITHOLOGY ids, bottom up, repeating), a bed's thickness (m), the
   * regional dip (degrees, a range the seed picks in), fold amplitude (m) and wavelength (m), and how strongly the high or
   * low ground favours it (orogen: high ground, + ; basin: lowland, -). Massive: no bedding to speak of (granite plutons). */
  const PROVINCES = {
    shield: { name: 'Granite shield', seq: [0, 0, 0, 4], bed: 220, dip: [0, 6], fold: 0, wave: 1, orogen: 0.6, massive: true },
    belt: { name: 'Metamorphic belt', seq: [4, 8, 4, 7, 8], bed: 30, dip: [35, 60], fold: 120, wave: 620, orogen: 1 },
    redbeds: { name: 'Red sandstone', seq: [1, 1, 6, 3, 1, 6], bed: 22, dip: [3, 12], fold: 15, wave: 1400, orogen: -0.4 },
    basin: { name: 'Sedimentary basin', seq: [3, 1, 3, 2, 1, 3], bed: 35, dip: [1, 6], fold: 40, wave: 1500, orogen: -1 },
    platform: { name: 'Limestone platform', seq: [2, 2, 2, 3], bed: 40, dip: [0, 3], fold: 5, wave: 2200, orogen: -0.8 },
    slate: { name: 'Slate and schist', seq: [3, 3, 8, 7], bed: 18, dip: [50, 75], fold: 90, wave: 450, orogen: 0.8 },
    volcanic: { name: 'Volcanic ground', seq: [5, 5, 5, 6], bed: 15, dip: [0, 8], fold: 0, wave: 1, orogen: 0 },
    quartzite: { name: 'Quartzite', seq: [7, 7, 8, 7, 3], bed: 26, dip: [25, 45], fold: 80, wave: 700, orogen: 0.7 },
  };
  const PKEYS = Object.keys(PROVINCES);
  /* SURFICIAL classes (regolith's kind) and SOIL drainage codes (STRATA v4's 0..6). */
  const SURFICIAL = ['Bedrock (thin mantle)', 'Residual (weathered in place)', 'Colluvium (slope deposit)', 'Till proxy (cold-climate mantle)', 'Alluvium (valley floor)', 'Lacustrine (lake basin)', 'Organic proxy (peat potential)'];
  const SOIL = ['Rock and thin soil', 'Skeletal, well drained', 'Mineral, well drained', 'Mineral, imperfectly drained', 'Mineral, poorly drained', 'Minerotrophic peat potential (fen)', 'Ombrotrophic peat potential (bog)'];
  const LAYERS = {
    province: 'Geological province', lithology: 'Lithology (bedrock at the surface)', dip: 'Bedding dip (degrees)', fracture: 'Fracture intensity',
    erodibility: 'Erodibility (relative K)', regolith: 'Regolith thickness proxy (m)', surficial: 'Surficial material proxy', exposure: 'Bedrock exposure potential',
    flow: 'Drained area (effective)', hand: 'Height above nearest drainage (m)', dtw: 'Depth-to-water proxy (m)', wetland: 'Wetland potential (proxy)', soil: 'Soil drainage proxy',
    evolution: 'Landscape evolution change (m)',
  };

  /** The planet's environment (made once a world and kept on it as world.env): see the header. PL: planet.js (OzonePlanet). */
  function of(world, PL) {
    // The planet's own geology settings (planet.js normalize; absent: as made): remade when they change.
    const GP = world.p || {}, VOLC = GP.volc == null ? 1 : GP.volc, FOLD = GP.fold == null ? 1 : GP.fold, PROV = GP.prov || 1, PERM = GP.perm || 1, pkey = [VOLC, FOLD, PROV, PERM].join(',');
    if (world.env && world.env.version === ENV_VERSION && world.env.pkey === pkey) return world.env;
    const R = world.R, peak = world.peak, seed = (world.p && world.p.seed) | 0, N = (k) => PL.makeNoise3(seed * 59 + 4241 + k * 97);
    const nProv = PKEYS.map((k, i) => N(i)), nWarp = N(11), nFold = N(12), nFault = [N(13), N(14), N(15)], nJoint = N(16), nDip = N(17), nShieldScreen = N(18), nVol = N(19), nThin = N(20);
    // The dip coordinate's pole, and a second pole square to it for the cross-strike joints; each province's dip, picked in its range.
    const h01 = (k) => { let t = Math.imul((seed + 0x9E37) ^ Math.imul(k, 0x85EBCA6B), 0xC2B2AE35); t ^= t >>> 15; t = Math.imul(t, 0x27D4EB2F); t ^= t >>> 13; return (t >>> 0) / 4294967296; };
    const pole = unit([h01(1) * 2 - 1, h01(2) * 2 - 1, h01(3) * 2 - 1]), pole2 = unit(cross(pole, Math.abs(pole[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const DIP = {}; PKEYS.forEach((k, i) => { const P = PROVINCES[k]; DIP[k] = (P.dip[0] + (P.dip[1] - P.dip[0]) * h01(10 + i)) / DEG; });
    // A province spans some tens of kilometres on a large planet, a good share of a small one (as planetgeology.js's do).
    const fq = clamp(R / 25000, 1.5, 4.5) / PROV, coarse = clamp(R / 40, 150, 1500);

    /** The province at direction d (a key of PROVINCES): the highest of the provinces' fields there, leaned by the relief of the
     *  ground as generated (natural, at a fixed coarse detail, so the answer is the same from every tile and every edit). */
    function province(d) {
      const hi = clamp(world.natural(d[0], d[1], d[2], coarse) / peak, -1, 1); let best = 'shield', bv = -1e9;
      for (let i = 0; i < PKEYS.length; i++) { const k = PKEYS[i], P = PROVINCES[k]; let v = nProv[i](d[0] * fq, d[1] * fq, d[2] * fq) + 1;
        v *= 1 + 0.9 * P.orogen * (sstep(0.08, 0.4, hi) - 0.5); if (k === 'volcanic') v *= VOLC * (1.0 + 0.9 * sstep(0.25, 0.6, nVol(d[0] * fq * 0.7, d[1] * fq * 0.7, d[2] * fq * 0.7)));
        if (k === 'quartzite') v *= 0.75; if (v > bv) { bv = v; best = k; } }
      return best;
    }
    /** The dip coordinate at d (metres): arc length toward the pole, R·asin(pole·d), with a gentle warp so the strike wanders.
     *  Its gradient on the sphere has length 1 (but at the two poles, where the strike turns round). */
    const Gof = (d) => R * Math.asin(clamp(dot(d, pole), -1, 1)), Hof = (d) => R * Math.asin(clamp(dot(d, pole2), -1, 1));
    const warpOf = (d) => 350 * nWarp(d[0] * R / 1500, d[1] * R / 1500, d[2] * R / 1500); // as STRATA's: up to some 350 m
    /** The structure at d and height h (m above the sea; under the ground for a point inside it): { phi (the stratigraphic
     *  coordinate, m), throw (the faults' sum, m), faultNear (0..1), fold (m) }, for province key pk. */
    function structure(d, h, pk, out) {
      const P = PROVINCES[pk], G = Gof(d), w = warpOf(d), Gw = G + Math.min(P.wave * 0.25, Math.abs(w)) * Math.sign(w), tilt = FOLD * Math.tan(DIP[pk]) * (1 + 0.15 * nDip(d[0] * fq * 3, d[1] * fq * 3, d[2] * fq * 3));
      const fold = FOLD * P.fold * (Math.sin(2 * PI * Gw / P.wave) + 0.35 * Math.sin(2 * PI * Gw / (P.wave * 0.47) + Hof(d) / (P.wave * 3)));
      let throw_ = 0, near = 0; const fs = R / 2600;
      for (let q = 0; q < 3; q++) { const v = nFault[q](d[0] * fs * (1 + q * 0.6), d[1] * fs * (1 + q * 0.6), d[2] * fs * (1 + q * 0.6)); throw_ += (v > 0 ? 1 : -1) * (18 + 30 * q) * 0.5; near = Math.max(near, 1 - sstep(0.004, 0.035, Math.abs(v))); }
      out.phi = h - tilt * G - fold - throw_; out.throw = throw_; out.faultNear = near; out.fold = fold; out.tilt = tilt; out.G = Gw; return out;
    }
    const ST = { phi: 0, throw: 0, faultNear: 0, fold: 0, tilt: 0, G: 0 };
    /** The lithology (LITHOLOGY id) of province pk at stratigraphic coordinate phi, at d (massive provinces: by noise). */
    function rockAt(d, pk, phi) {
      const P = PROVINCES[pk];
      if (P.massive) { const k = R / 700; return nShieldScreen(d[0] * k, d[1] * k, d[2] * k) > 0.38 ? 4 : 0; }
      const n = P.seq.length, i = Math.floor(phi / P.bed); return P.seq[((i % n) + n) % n];
    }
    /** The dip (degrees), dip direction and strike (unit vectors on the sphere) of the bedding at d: φ's gradient along the
     *  ground at a fixed height, by central differences a metre apart (one-sided where a fault's step falls between them). */
    const SD = { phi: 0, throw: 0, faultNear: 0, fold: 0, tilt: 0, G: 0 };
    function dipAt(d, pk) {
      pk = pk || province(d); if (PROVINCES[pk].massive) return { dip: 0, dir: null, strike: null };
      const fr = PL.frame(d), k = 1 / R, phiAt = (a, b) => { const q = unit([d[0] + (fr.e[0] * a + fr.n[0] * b) * k, d[1] + (fr.e[1] * a + fr.n[1] * b) * k, d[2] + (fr.e[2] * a + fr.n[2] * b) * k]); structure(q, 0, pk, SD); return [SD.phi, SD.throw]; };
      const c = phiAt(0, 0), diff = (a, b) => { const p = phiAt(a, b), m = phiAt(-a, -b); return p[1] === m[1] ? (p[0] - m[0]) / 2 : p[1] === c[1] ? p[0] - c[0] : c[0] - m[0]; };
      const ge = diff(1, 0), gn = diff(0, 1), g = Math.hypot(ge, gn); if (g < 1e-12) return { dip: 0, dir: null, strike: null };
      // φ falls fastest DOWN the dip: the dip direction is against its gradient.
      const dir = unit([-(fr.e[0] * ge + fr.n[0] * gn), -(fr.e[1] * ge + fr.n[1] * gn), -(fr.e[2] * ge + fr.n[2] * gn)]);
      return { dip: Math.atan(g) * DEG, dir, strike: unit(cross(d, dir)) };
    }
    /** Fracture 0..1 at d: two joint sets (across the dip coordinate and across the strike) and the faults' damage. */
    function fractureAt(d, faultNear) {
      const G = Gof(d), H = Hof(d), k = R / 260, jn = 0.4 + 0.6 * (0.5 + 0.5 * nJoint(d[0] * k, d[1] * k, d[2] * k));
      const j1 = Math.exp(-Math.abs(Math.sin(G / 210)) * 12) * jn, j2 = Math.exp(-Math.abs(Math.sin(H / 320)) * 13);
      return clamp(Math.max(j1, j2 * 0.75, faultNear * 0.9), 0, 1);
    }

    const cl = [0, 0];
    /** Every attribute at direction d (unit vector), given the ground there (e, m above the sea) and its slope (degrees) and,
     *  if known, its convexity (m/m: the ground less the mean round it over the span, > 0 a knoll). Into `out` (a fresh object
     *  if none). Cheap enough to ask of every vertex of a tile: no more elevation is sampled here. */
    function attributes(d, e, slope, convex, out) {
      out = out || {}; convex = convex || 0; const pk = province(d), P = PROVINCES[pk]; structure(d, e, pk, ST);
      const rock = rockAt(d, pk, ST.phi), L = LITHOLOGY[rock], frac = fractureAt(d, ST.faultNear), K = L.K * (1 + 1.5 * frac);
      world.climate(d[0], d[1], d[2], Math.max(0, e), cl); const T = cl[0], M = cl[1], tanb = Math.max(0.001, Math.tan(slope / DEG));
      // The drainage: the hydrology's own fields (planet.js, fields on), or none.
      const H = world.hydro, f = H && H.field ? H.field(d[0], d[1], d[2]) : null, cellW = H ? H.cell : 0;
      const area = f ? f.area : NaN, hand = f ? Math.max(0, e - f.drain) : NaN, twi = f ? Math.log(Math.max(1, area) / Math.max(1, cellW) / tanb) : NaN;
      // Weathering: the rock's rate, faster where warm and wet (and frost shatters rock where it is cold and wet).
      const chem = clamp(Math.exp(2.2 * (T - 0.55)) * (0.25 + M), 0, 2), frost = sstep(0.35, 0.15, T) * (0.4 + 0.6 * M), weath = clamp(L.weather * (0.55 * chem + 0.45 * frost) * (1 + 0.5 * frac), 0, 1.6);
      // Regolith (m): what weathering makes, kept where the slope lets it lie (thin on steep and convex ground), then deposits.
      const keep = (1 - sstep(18, 42, slope)) * (1 - 0.6 * sstep(0.02, 0.12, convex)) + 0.25 * sstep(0, -0.1, convex), thin = 0.85 + 0.3 * nThin(d[0] * R / 400, d[1] * R / 400, d[2] * R / 400);
      let regolith = 3.5 * L.reg * weath * keep * thin, surf = regolith < 0.4 ? 0 : convex < -0.03 && slope > 8 ? 2 : 1;
      const valley = f ? sstep(2e5, 3e6, area) * (1 - sstep(1.5, 6, slope)) * (1 - sstep(2, 12, hand)) : 0;
      if (valley > 0.25) { regolith += 2 + 6 * valley; surf = 4; }
      const tillp = e > 0 ? sstep(0.3, 0.12, T) * (1 - sstep(25, 40, slope)) : 0; if (tillp > 0.45 && surf < 4) { regolith += 2.5 * tillp; surf = 3; }
      // A lake's basin: within a few metres of its level, the old shore (a dry lake's bed too).
      const H2 = world.hydro, lake = H2 ? H2.ask(d[0], d[1], d[2]) : null, lid = lake ? (lake.lake >= 0 && lake.mask > 0 ? lake.lake : lake.dry) : -1, inBasin = lid >= 0 && e < H2.lakeLevel(lid) + 3;
      if (inBasin && surf !== 0) { regolith += 2; surf = 5; }
      // Depth-to-water PROXY (m): the height above the drainage, deeper in dry climates and permeable rock, shallow on flats.
      const perm = clamp(L.perm * PERM * (1 + 0.6 * frac), 0, 1);
      // From the hydrology's relaxed water table where it has one (the ground less the head, a little deeper in permeable rock);
      // else from the height above the drainage alone.
      const dtw = !f ? NaN : isFinite(f.head) ? clamp(Math.max(0, e - f.head) * (0.75 + 0.5 * perm), 0, 200) : clamp(hand * (0.35 + 0.65 * (1 - M)) * (0.6 + 0.8 * perm) * (0.4 + 0.6 * sstep(0.5, 6, slope)), 0, 200);
      // Wetland potential (proxy): a weighted mean of five memberships, as OZONE's Wetland Evidence Index is (hydrology.js).
      const wet = f ? clamp(0.3 * sstep(6, 11, twi) + 0.3 * (1 - sstep(0.2, 2.5, dtw)) + 0.15 * (1 - sstep(1.5, 6, slope)) + 0.15 * M + 0.1 * (1 - perm), 0, 1) * (e > 0 ? 1 : 0) : NaN;
      if (wet > 0.72 && surf !== 0 && T > 0.12) { surf = 6; regolith += 1.5 * (wet - 0.6); }
      // Soil drainage proxy (STRATA's codes): peat potential split by base status (rich rock or groundwater fed: fen; poor and raised: bog).
      let soil; if (regolith < 0.3) soil = 0; else if (f && wet > 0.72) soil = L.base > 0.45 || (dtw < 0.15 && area > 1e6) ? 5 : M > 0.55 ? 6 : 4; else if (!f) soil = slope > 25 ? 1 : 2;
      else soil = dtw < 0.6 ? 4 : dtw < 2 ? 3 : slope > 25 ? 1 : 2;
      // Bedrock exposure potential: thin regolith, steep or convex ground, frost-shattered high country.
      const exposure = e <= 0 ? 0 : clamp(Math.max(1 - sstep(0.2, 2.2, regolith), sstep(30, 48, slope), sstep(0.05, 0.16, convex) * 0.8) * (0.85 + 0.3 * frost * (1 - M * 0.3)), 0, 1);
      out.province = pk; out.provinceName = P.name; out.rock = rock; out.lithology = L.name; out.phi = ST.phi; out.fault = ST.faultNear; out.fracture = frac; out.erodibility = K;
      out.permeability = perm; out.weathering = weath; out.regolith = regolith; out.surficial = surf; out.surficialName = SURFICIAL[surf]; out.exposure = exposure;
      out.area = area; out.hand = hand; out.twi = twi; out.dtw = dtw; out.wetland = wet; out.soil = soil; out.soilName = SOIL[soil]; out.base = L.base; out.temp = T; out.moist = M;
      const LL = H2 && H2.lakeLedger, li = lid >= 0 && LL ? lid : -1; out.lake = li; out.lakeCapacity = li >= 0 ? LL.capacity[li] : NaN; out.lakeHeld = li >= 0 ? LL.held[li] : NaN; out.lakeSpillsTo = li >= 0 ? LL.to[li] : -1; out.lakeKind = li >= 0 && LL.kind ? ['open', 'closed', 'seasonal', 'salt pan'][LL.kind[li]] : '';
      out.evo = world.evolution ? world.evolution.at(d[0], d[1], d[2]) : NaN; // the evolution layer's change here (m), where one is made
      out.e = e; out.slope = slope; out.convex = convex; out.hydro = !!f; return out;
    }
    /** The ground at d sampled over `span` metres (as planetgeology.js's ground): { e, slope (deg), convex }. */
    function ground(d, span, res) {
      res = res || 2; const fr = PL.frame(d), e = world.elev(d[0], d[1], d[2], res), k = span / R, at = (a, b, s) => { const q = unit([d[0] + (fr.e[0] * a + fr.n[0] * b) * k * s, d[1] + (fr.e[1] * a + fr.n[1] * b) * k * s, d[2] + (fr.e[2] * a + fr.n[2] * b) * k * s]); return world.elev(q[0], q[1], q[2], res); };
      const gx = (at(1, 0, 1) - at(-1, 0, 1)) / (2 * span), gy = (at(0, 1, 1) - at(0, -1, 1)) / (2 * span), ring = (at(1, 0, 3) + at(-1, 0, 3) + at(0, 1, 3) + at(0, -1, 3)) / 4;
      return { e, slope: Math.atan(Math.hypot(gx, gy)) * DEG, convex: (e - ring) / (span * 3) };
    }
    /** Every attribute at d, the ground sampled here (for the inspector; a few elevation samples): attributes, plus dip and strike. */
    function sample(d, opts) {
      d = unit(d); const span = (opts && opts.span) || 8, g = ground(d, span, (opts && opts.res) || 2), a = attributes(d, g.e, g.slope, g.convex), s = dipAt(d, a.province);
      a.dip = s.dip; a.dipDir = s.dir ? bearing(d, s.dir) : NaN; a.strike = s.strike ? bearing(d, s.strike) : NaN; return a;
    }
    /** The compass bearing (degrees from north, clockwise) of a direction v on the sphere at d. */
    function bearing(d, v) { const fr = PL.frame(d); return ((Math.atan2(dot(v, fr.e), dot(v, fr.n)) * DEG) + 360) % 360; }
    /** The bedrock lithology at a point P (metres, planet-centred) inside the planet: its own height above the sea decides
     *  its bed (the strata continue under the ground, so a cliff shows the beds of its own heights). */
    function rockAtPoint(P) { const r = Math.hypot(P[0], P[1], P[2]), d = [P[0] / r, P[1] / r, P[2] / r], pk = province(d); structure(d, r - R, pk, ST); return rockAt(d, pk, ST.phi); }

    /** The rock's erodibility at a direction and height (relative K, raised with fracture): what hydrology's incision reads. */
    const SE = { phi: 0, throw: 0, faultNear: 0, fold: 0, tilt: 0, G: 0 }, de = [0, 0, 0];
    /** True where the province is volcanic (for biomes that follow the geology). */
    const dv = [0, 0, 0], volcanic = (x, y, z) => { dv[0] = x; dv[1] = y; dv[2] = z; return province(dv) === 'volcanic'; };
    function erodibility(x, y, z, h) { de[0] = x; de[1] = y; de[2] = z; const pk = province(de); structure(de, h, pk, SE); return LITHOLOGY[rockAt(de, pk, SE.phi)].K * (1 + 1.5 * fractureAt(de, SE.faultNear)); }
    return (world.env = { version: ENV_VERSION, pkey, province, erodibility, volcanic, structure: (d, h, pk) => structure(d, h, pk || province(d), {}), rockAt, rockAtPoint, dipAt, fractureAt, attributes, sample, ground, bearing });
  }

  /* COLOURS of the diagnostic layers: an attribute object (attributes) to [r, g, b], or null where the layer has nothing to say
   * (the sea; a hydrology layer before the drainage fields are made). */
  const ramp = (stops, t) => { t = clamp(t, 0, 1) * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(t)), u = t - i, a = stops[i], b = stops[i + 1]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
  const VIRIDIS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]], MAGMA = [[0, 0, 4], [81, 18, 124], [183, 55, 121], [252, 137, 97], [252, 253, 191]];
  const BLUES = [[8, 48, 107], [33, 113, 181], [107, 174, 214], [198, 219, 239], [247, 251, 255]], BROWN = [[255, 247, 236], [253, 212, 158], [252, 141, 89], [215, 48, 31], [127, 0, 0]];
  const PROV_RGB = { shield: [205, 120, 120], belt: [150, 110, 190], redbeds: [220, 120, 60], basin: [200, 190, 110], platform: [120, 190, 160], slate: [90, 110, 150], volcanic: [70, 60, 70], quartzite: [235, 225, 190] };
  const SURF_RGB = [[150, 150, 150], [205, 165, 110], [170, 120, 80], [180, 200, 220], [240, 220, 120], [120, 170, 200], [70, 100, 60]];
  const SOIL_RGB = [[130, 130, 130], [200, 170, 120], [180, 150, 90], [140, 170, 110], [90, 140, 160], [60, 120, 90], [120, 80, 60]];
  function colour(layer, a) {
    if (!a || a.e <= 0) return null; const hyd = layer === 'flow' || layer === 'hand' || layer === 'dtw' || layer === 'wetland' || layer === 'soil'; if (hyd && !a.hydro) return null;
    switch (layer) {
      case 'province': return PROV_RGB[a.province];
      case 'lithology': return LITHOLOGY[a.rock].rgb;
      case 'dip': return ramp(VIRIDIS, (a.dip || 0) / 75);
      case 'fracture': return ramp(MAGMA, a.fracture);
      case 'erodibility': return ramp(VIRIDIS, Math.log(a.erodibility / 0.2) / Math.log(30));
      case 'regolith': return ramp(BROWN, Math.log1p(a.regolith) / Math.log1p(12));
      case 'surficial': return SURF_RGB[a.surficial];
      case 'exposure': return ramp(MAGMA, a.exposure);
      case 'flow': return ramp(BLUES, 1 - clamp((Math.log10(Math.max(1, a.area)) - 3.5) / 4, 0, 1));
      case 'hand': return ramp(VIRIDIS, 1 - Math.log1p(a.hand) / Math.log1p(150));
      case 'dtw': return ramp(BLUES, Math.log1p(a.dtw) / Math.log1p(40));
      case 'wetland': return ramp(VIRIDIS, a.wetland);
      case 'soil': return SOIL_RGB[a.soil];
      case 'evolution': { if (!isFinite(a.evo)) return null; const t = clamp(a.evo / 30, -1, 1); return t < 0 ? ramp([[245, 245, 240], [244, 165, 130], [178, 24, 43]], -t) : ramp([[245, 245, 240], [146, 197, 222], [33, 102, 172]], t); }
      default: return null;
    }
  }
  /** The legend of a layer: [[label, [r, g, b]], …] (classes) or { low, high, stops } (a ramp). */
  function legend(layer) {
    if (layer === 'province') return PKEYS.map((k) => [PROVINCES[k].name, PROV_RGB[k]]);
    if (layer === 'lithology') return LITHOLOGY.map((l) => [l.name, l.rgb]);
    if (layer === 'surficial') return SURFICIAL.map((s, i) => [s, SURF_RGB[i]]);
    if (layer === 'soil') return SOIL.map((s, i) => [s, SOIL_RGB[i]]);
    const R = { dip: ['0°', '75°', VIRIDIS], fracture: ['none', 'intense', MAGMA], erodibility: ['resistant', 'erodible', VIRIDIS], regolith: ['0 m', '12 m+', BROWN], exposure: ['buried', 'exposed', MAGMA],
      flow: ['large', 'small', BLUES], hand: ['150 m+', '0 m', VIRIDIS], dtw: ['at surface', '40 m+', BLUES], wetland: ['unlikely', 'likely', VIRIDIS], evolution: ['worn down 30 m', 'built up 30 m', [[178, 24, 43], [244, 165, 130], [245, 245, 240], [146, 197, 222], [33, 102, 172]]] }[layer];
    return R ? { low: R[0], high: R[1], stops: R[2] } : null;
  }

  /* --------------------------------------------------------------------------------------------------------- frames
   * STRATA GRID → OZONE LOCAL. A STRATA regional grid: w × h cells of `cell` metres, row 0 north, x east, y SOUTH, z up, its
   * origin the upper-left CORNER and every sample at a cell's centre ((i + 0.5)·cell, (j + 0.5)·cell). OZONE's local frame:
   * x east, y up, z south (right-handed), centred on the grid's middle. So (i, j, z) → ((i + 0.5)·cell − W/2, z, (j + 0.5)·cell
   * − H/2), W = w·cell, H = h·cell. The swap of y and z is a reflection: a triangle wound one way in STRATA's mesh is wound the
   * other way here, so a mesh brought over must reverse its triangles (reverseWinding) or its faces point down. */
  function gridToLocal(grid, i, j, z) { const c = grid.cellM, W = grid.width * c, H = grid.height * c; return [(i + 0.5) * c - W / 2, z, (j + 0.5) * c - H / 2]; }
  function localToGrid(grid, x, y, z) { const c = grid.cellM, W = grid.width * c, H = grid.height * c; return [(x + W / 2) / c - 0.5, (z + H / 2) / c - 0.5, y]; }
  /** STRATA's (x east, y south) metres → OZONE local (x, z): the same numbers less the half-sizes. */
  function strataXYToLocal(grid, x, y) { const c = grid.cellM; return [x - grid.width * c / 2, y - grid.height * c / 2]; }
  function reverseWinding(idx) { const out = new (idx.constructor)(idx.length); for (let t = 0; t < idx.length; t += 3) { out[t] = idx[t]; out[t + 1] = idx[t + 2]; out[t + 2] = idx[t + 1]; } return out; }
  /** OZONE LOCAL → THE SPHERE, about direction d0 on a planet of radius R (PL: planet.js). The local plane is the tangent plane
   *  at d0 (x east, z south); a point (x, ·, z) is put on the sphere by the EXPONENTIAL MAP (its distance from the origin is the
   *  arc length along the great circle in its direction, so distances from the origin and bearings are kept), and y is its
   *  height above the sea along the sphere's own up there. Returns [direction, height]. */
  function localToSphere(PL, d0, x, y, z, R) {
    const fr = PL.frame(d0), rho = Math.hypot(x, z); if (rho < 1e-12) return [[d0[0], d0[1], d0[2]], y];
    const th = rho / R, ux = x / rho, un = -z / rho, t = [fr.e[0] * ux + fr.n[0] * un, fr.e[1] * ux + fr.n[1] * un, fr.e[2] * ux + fr.n[2] * un], c = Math.cos(th), s = Math.sin(th);
    return [unit([d0[0] * c + t[0] * s, d0[1] * c + t[1] * s, d0[2] * c + t[2] * s]), y];
  }
  /** THE SPHERE → OZONE LOCAL about d0: the inverse of localToSphere (the logarithmic map), [x, y, z]. */
  function sphereToLocal(PL, d0, d, h, R) {
    const fr = PL.frame(d0), c = clamp(dot(d0, d), -1, 1), th = Math.acos(c); if (th < 1e-12) return [0, h, 0];
    const v = [d[0] - d0[0] * c, d[1] - d0[1] * c, d[2] - d0[2] * c], vl = Math.hypot(v[0], v[1], v[2]) || 1, ex = dot(v, fr.e) / vl, en = dot(v, fr.n) / vl;
    return [ex * th * R, h, -en * th * R];
  }
  /** A local point's true position (planet-centred metres) on the sphere: localToSphere, at R + y. */
  function localToWorld(PL, d0, x, y, z, R) { const [d, h] = localToSphere(PL, d0, x, y, z, R); return [d[0] * (R + h), d[1] * (R + h), d[2] * (R + h)]; }
  /** How far a flat local square of half-size `half` m departs from the sphere at its corners (m): the sagitta of the
   *  curvature a flat terrain patch ignores (R − √(R² − ρ²) ≈ ρ² / 2R), so a caller knows whether it matters. */
  const curvatureDrop = (half, R) => { const rho = half * Math.SQRT2; return R - Math.sqrt(Math.max(0, R * R - rho * rho)); };

  /** Make the environment on a world and hand the hydrology what it asks of it (ho: the world's hydrology options): with
   *  ho.geology (the incision) or ho.evolve (the evolution layer), the rock's erodibility; with ho.biome, lava fields only on
   *  volcanic ground. The page, the water worker and the forest worker all call this, so they agree. The page and the water worker both call this, so they work out the same rivers. */
  function attach(world, PL, ho) { const env = of(world, PL); world.setErodibility(ho && (ho.geology || ho.evolve) ? env.erodibility : null); if (world.setGeoBiome) world.setGeoBiome(ho && ho.biome ? env.volcanic : null); return env; }
  return { ENV_VERSION, LITHOLOGY, PROVINCES, SURFICIAL, SOIL, LAYERS, of, attach, colour, legend, gridToLocal, localToGrid, strataXYToLocal, reverseWinding, localToSphere, sphereToLocal, localToWorld, curvatureDrop };
});
