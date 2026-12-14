/* OZONE — the planet's geology: what the rock is, and where it shows (pure; planetview.js draws it, test/planetgeology.test.js
 * checks it). A planet's geology is part of the world as it is made: it follows from the planet's seed alone, so the same
 * planet always has the same rock in the same places, on every device, with nothing stored.
 *
 *  PROVINCES  The planet is divided into broad geological provinces (each a few to a few tens of kilometres across, in
 *             proportion to the planet): a granite shield, a metamorphic belt, red sandstone, a sedimentary basin, a
 *             limestone platform, slate and schist, volcanic ground, quartzite. Where a province shows is decided by
 *             low-frequency noise over the sphere, nudged by the land itself: lava fields are volcanic, red badlands are red
 *             sandstone, glass barrens quartzite, high cold mountains metamorphic or granite, deserts bedded rock.
 *  EXPOSURES  Rock shows where the ground lets it: on cliffs and steep slopes (a line of cliff along the contour, its
 *             height from the relief), on convex shoulders and knolls (an outcrop or a tor), and in bare country
 *             (rock, badlands, lava, alpine, tundra, desert) far more often than under forest; never in water, on a road,
 *             on a beach or on ice. Each is a LITHOS recipe (lithos.js: the Geological Studio's engine) chosen from what its
 *             province's rock is and what the place is — a columnar escarpment on basalt, ledged sandstone, a jointed
 *             granite tor, a limestone pavement, frost-shattered slate — sized to the place, with its own seed.
 *  THE FRAME  An exposure is made in a local frame on the sphere: x east, y up, z south (right-handed), its origin on
 *             the sea-level sphere under the site, TILTED toward the ground's normal (most of the way for a crag on a
 *             steep slope), so rock on a hillside stands out from the hillside rather than being an upright block sheared
 *             to it. `heightfield` samples the planet's true ground into that frame (along its up, the sphere's fall
 *             included), so the rock is set into exactly the ground it is drawn on.
 * Sites are asked of TILES (planetview.js's ~200 m tiles round the eye): `sitesIn` is deterministic for a tile, so a
 * tile left and come back to grows the same rock. */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzonePlanetGeology = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const DEG = 180 / Math.PI;

  /* The provinces: the rock (lithos.js's lithology index: 0 granite, 1 sandstone, 2 limestone, 3 slate, 4 gneiss, 5 basalt,
   * 6 conglomerate, 7 quartzite, 8 schist), and the LITHOS presets that suit a cliff and a knoll of it. */
  const PROVINCES = {
    shield: { name: 'Granite shield', rock: 0, cliff: ['granite', 'glacial'], knoll: ['granite', 'exfol', 'glacial'] },
    belt: { name: 'Metamorphic belt', rock: 4, cliff: ['frost', 'gneiss'], knoll: ['gneiss'] },
    redbeds: { name: 'Red sandstone', rock: 1, cliff: ['ledge', 'fault', 'ridge'], knoll: ['ledge', 'fold'] },
    basin: { name: 'Sedimentary basin', rock: 1, cliff: ['fold', 'uncon', 'ridge', 'ledge'], knoll: ['ledge', 'fold'] },
    platform: { name: 'Limestone platform', rock: 2, cliff: ['ledge', 'fault'], knoll: ['karst'] },
    slate: { name: 'Slate and schist', rock: 3, cliff: ['frost'], knoll: ['gneiss'] },
    volcanic: { name: 'Volcanic ground', rock: 5, cliff: ['columns', 'coast'], knoll: ['columns'] },
    quartzite: { name: 'Quartzite', rock: 7, cliff: ['ledge', 'frost'], knoll: ['granite'] },
  };
  const KEYS = Object.keys(PROVINCES);
  // How often rock shows, by biome (0..1, before the ground's own say), and which provinces each biome leans toward.
  const SHOWS = { rock: 1, badlands: 0.95, volcanic: 0.85, glass: 0.7, alpine: 0.65, tundra: 0.5, desert: 0.5, cactus: 0.45, steppe: 0.32, chaparral: 0.38, gold: 0.3, heath: 0.3,
    savanna: 0.22, grassland: 0.14, violet: 0.18, taiga: 0.12, temperate: 0.1, crimson: 0.08, azure: 0.08, cloudforest: 0.1, jungle: 0.04, saltflat: 0.06 };
  const LEAN = { volcanic: { volcanic: 6 }, badlands: { redbeds: 6 }, glass: { quartzite: 6 }, desert: { redbeds: 1.5, basin: 1.2, platform: 1 }, cactus: { redbeds: 1.2, basin: 1.4, platform: 1 },
    alpine: { belt: 1.6, shield: 1.3, slate: 1 }, tundra: { shield: 1.6, belt: 1.2, slate: 1 }, taiga: { shield: 1.5 }, heath: { shield: 1.5, slate: 1 },
    temperate: { basin: 1.2, platform: 1.2 }, jungle: { platform: 1.3, basin: 1 }, steppe: { basin: 1.3 }, chaparral: { redbeds: 1.2, basin: 1 } };

  /* THE STRUCTURAL MODE (experimental; world.geoMode 'structural' with world.env, planetenv.js, made): the province is the
   * environment's (from the relief and the seed, not the biome), how much rock shows is its exposure potential, and the rock
   * of each exposure is the BED at that place and height (its strata, dip, folds and faults), so the LITHOS preset follows
   * the lithology rather than the province. The surface's own state still rules a site out (water, ice, a beach, a road).
   * Without it (the default) everything is as it was. */
  const LITH_PRESETS = [
    { cliff: ['granite', 'glacial'], knoll: ['granite', 'exfol'] }, { cliff: ['ledge', 'fault', 'ridge'], knoll: ['ledge', 'fold'] }, { cliff: ['ledge', 'fault'], knoll: ['karst'] },
    { cliff: ['frost'], knoll: ['gneiss'] }, { cliff: ['frost', 'gneiss'], knoll: ['gneiss'] }, { cliff: ['columns', 'coast'], knoll: ['columns'] },
    { cliff: ['ledge', 'uncon'], knoll: ['ledge'] }, { cliff: ['ledge', 'frost'], knoll: ['granite'] }, { cliff: ['frost'], knoll: ['gneiss'] }];

  /** The world's geology (made once and kept on the world): { provinceAt(d, biome), sitesIn(...), heightfield(...), mode }. */
  function of(world, PL) {
    const mode = world.geoMode === 'structural' && world.env ? 'structural' : 'legacy';
    if (world.geology && world.geology.mode === mode) return world.geology;
    const ENV = mode === 'structural' ? world.env : null;
    const R = world.R, seed = (world.p && world.p.seed) | 0, N = PL.makeNoise3, nf = KEYS.map((k, i) => N(seed * 41 + 977 + i * 131)), nc = N(seed * 41 + 61), nh = N(seed * 41 + 29);
    // A province spans about a sixth of the way round a small planet, and some 20–40 km of a large one.
    const fq = clamp(R / 25000, 1.5, 4.5);
    /** The province at direction d (biome: the biome there, if known): the one whose field is highest there, leaned. */
    function provinceAt(d, biome) {
      if (ENV) return ENV.province(d);
      const lean = (biome && LEAN[biome]) || null; let best = 'shield', bv = -1e9;
      for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i], w = lean && lean[k] ? lean[k] : 1, v = (nf[i](d[0] * fq, d[1] * fq, d[2] * fq) + 1) * (k === 'volcanic' || k === 'quartzite' ? 0.7 : 1) * w; if (v > bv) { bv = v; best = k; } }
      return best;
    }
    /** How much rock shows at d (0..1): the biome's share, made patchy (outcrop country comes in belts and clusters). */
    function showing(d, biome) { const k = R / 900, c = 0.5 + 0.75 * nc(d[0] * k, d[1] * k, d[2] * k); return (SHOWS[biome] || 0) * clamp(c, 0, 1.3); }
    // A small hash for the sites of a tile: the same tile, the same rock.
    const hash = (s) => { let h = 2166136261 ^ seed; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
    const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    /** The ground at d (m above the sea), and its slope (degrees), fall direction and convexity over `span` m. */
    function ground(d, span) {
      const fr = PL.frame(d), e = world.elev(d[0], d[1], d[2], 2), k = span / R, at = (a, b) => { const q = unit([d[0] + (fr.e[0] * a + fr.n[0] * b) * k, d[1] + (fr.e[1] * a + fr.n[1] * b) * k, d[2] + (fr.e[2] * a + fr.n[2] * b) * k]); return world.elev(q[0], q[1], q[2], 2); };
      const ee = at(1, 0), ew = at(-1, 0), en = at(0, 1), es = at(0, -1), gx = (ee - ew) / (2 * span), gy = (en - es) / (2 * span), slope = Math.atan(Math.hypot(gx, gy)) * DEG;
      const far = span * 3, k2 = far / R, at2 = (a, b) => { const q = unit([d[0] + (fr.e[0] * a + fr.n[0] * b) * k2, d[1] + (fr.e[1] * a + fr.n[1] * b) * k2, d[2] + (fr.e[2] * a + fr.n[2] * b) * k2]); return world.elev(q[0], q[1], q[2], 2); };
      const ring = (at2(1, 0) + at2(-1, 0) + at2(0, 1) + at2(0, -1)) / 4, convex = (e - ring) / far; // >0 a knoll or a shoulder, <0 a hollow
      return { e, slope, gx, gy, convex, fr };
    }
    const wq = [0, 0, 0, 0];
    /** The exposures of one tile: its middle direction `d`, its half-size `half` (m) and its key. Each: { id, dir, kind ('cliff' | 'knoll'),
     *  province, preset, heading (rad, in the local frame: x east, z south), length (m, along), height (m), depth (m), seed }. */
    function sitesIn(d, half, key, opts) {
      const r = rng(hash(String(key))), out = [], tries = Math.max(2, Math.round((opts && opts.tries) || 9 * (half * half) / (100 * 100))), fr = PL.frame(d);
      for (let t = 0; t < tries; t++) {
        const a = (r() * 2 - 1) * half, b = (r() * 2 - 1) * half, q = unit([d[0] + (fr.e[0] * a + fr.n[0] * b) / R, d[1] + (fr.e[1] * a + fr.n[1] * b) / R, d[2] + (fr.e[2] * a + fr.n[2] * b) / R]), pick = r(), sd = Math.floor(r() * 99999999);
        if (world.water && world.water(q[0], q[1], q[2], 2, wq)) continue; const g = ground(q, 8); if (g.e < 2) continue;
        if (world.roads) { const rq = world.roads.ask(q[0], q[1], q[2]); if (rq.d < rq.w / 2 + 12) continue; }
        const biome = world.biome(q[0], q[1], q[2], g.e, g.slope, 2); if (biome === 'beach' || biome === 'ice' || biome === 'seaice' || biome === 'mangrove' || BIOME_SEA[biome]) continue;
        const cliffy = sstep(24, 40, g.slope), knolly = sstep(0.04, 0.16, g.convex) * (1 - sstep(30, 40, g.slope)); let want, rock, list, prov; const kind = cliffy >= knolly ? 'cliff' : 'knoll';
        if (ENV) { const A = ENV.attributes(q, g.e, g.slope, g.convex), c = 0.5 + 0.75 * nc(q[0] * R / 900, q[1] * R / 900, q[2] * R / 900); want = A.exposure * clamp(c, 0, 1.3) * Math.max(cliffy, knolly * 0.85, A.exposure > 0.8 ? 0.45 : 0); prov = A.province; rock = A.rock; list = LITH_PRESETS[rock][kind]; }
        else { want = showing(q, biome) * Math.max(cliffy, knolly * 0.85, biome === 'rock' || biome === 'badlands' ? 0.45 : 0); prov = provinceAt(q, biome); const P = PROVINCES[prov]; rock = P.rock; list = kind === 'cliff' ? P.cliff : P.knoll; }
        if (pick > want) continue;
        const preset = list[Math.floor(r() * list.length)];
        // Along the contour for a cliff (its face toward the fall of the ground); any way for a knoll. In the local frame (x east, z south).
        const fallE = -g.gx, fallS = g.gy, heading = kind === 'cliff' ? Math.atan2(fallE, -fallS) : r() * Math.PI * 2;
        // Sized to what the ground shows at the scale it is walked: a ledge or a crag of a few metres, a knoll's tor smaller.
        // A crag is how far the rock stands out of the slope (its height, in its tilted frame) over a stretch along and down it.
        const height = kind === 'cliff' ? clamp(2 + 3.5 * r() * (0.5 + cliffy), 2, 6) : clamp(1.5 + 3.5 * r() * (0.5 + knolly), 1.5, 5);
        const length = kind === 'cliff' ? clamp(10 + 20 * r() * (0.5 + cliffy), 8, 30) : clamp(height * (1.8 + 1.4 * r()), 3.5, 14), depth = kind === 'cliff' ? clamp(length * (0.45 + 0.35 * r()), 5, 16) : clamp(length * (0.6 + 0.4 * r()), 3, 12);
        let clash = false; for (const o of out) if (Math.acos(clamp(dot(o.dir, q), -1, 1)) * R < (o.length + length) * 0.55) { clash = true; break; } if (clash) continue;
        // Rock breaking out of a slope stands out FROM the slope: its frame is tilted toward the ground's normal (most of the way
        // on a cliff, a little on a knoll), so it is not an upright block sheared to the hillside. `tilt`: [east, north] of that normal.
        const k = kind === 'cliff' ? 0.8 : 0.3, tilt = [-g.gx * k, -g.gy * k];
        out.push({ id: key + ':' + t, dir: q, kind, province: prov, rock, preset, heading, length, height, depth, seed: sd, ground: g.e, tilt });
      }
      return out;
    }
    /** The local frame at d: { e (x), u (y, up), s (z), o (origin, d·R) }: east, up and south, right-handed; tilted toward the ground's
     *  normal by `tilt` ([east, north] components of the normal's lean, the site's). */
    function localFrame(d, tilt) {
      const fr = PL.frame(d), S = [-fr.n[0], -fr.n[1], -fr.n[2]], t = tilt || [0, 0], U = unit([fr.u[0] + fr.e[0] * t[0] + fr.n[0] * t[1], fr.u[1] + fr.e[1] * t[0] + fr.n[1] * t[1], fr.u[2] + fr.e[2] * t[0] + fr.n[2] * t[1]]);
      const ed = dot(fr.e, U), E = unit([fr.e[0] - U[0] * ed, fr.e[1] - U[1] * ed, fr.e[2] - U[2] * ed]), Z = [E[1] * U[2] - E[2] * U[1], E[2] * U[0] - E[0] * U[2], E[0] * U[1] - E[1] * U[0]];
      return { e: E, u: U, s: dot(Z, S) < 0 ? Z.map((x) => -x) : Z, o: [d[0] * R, d[1] * R, d[2] * R] };
    }
    /** A grid of the ground about direction d in its local frame (localFrame, tilted by `tilt`): lithos.js's heightfield, `n` × `n`
     *  samples over ±`half` m; each the ground's height along the frame's up (found along that line), true heights. */
    function heightfield(d, half, n, tilt) {
      const F = localFrame(d, tilt), step = (2 * half) / (n - 1), values = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -half + i * step, z = -half + j * step, P0 = [F.o[0] + F.e[0] * x + F.s[0] * z, F.o[1] + F.e[1] * x + F.s[1] * z, F.o[2] + F.e[2] * x + F.s[2] * z]; let h = 0;
        // Where the line up from P0 meets the ground: f(h) = (height of P0 + U·h over the sea) − (the ground there) = 0, by secants.
        const f = (t) => { const P = [P0[0] + F.u[0] * t, P0[1] + F.u[1] * t, P0[2] + F.u[2] * t], r = Math.hypot(P[0], P[1], P[2]); return r - R - world.elev(P[0] / r, P[1] / r, P[2] / r, 1); };
        let h0 = 0, f0 = f(0), h1 = -f0, f1 = f(h1); for (let it = 0; it < 8 && Math.abs(f1) > 0.01; it++) { const dh = f1 - f0; if (Math.abs(dh) < 1e-9) break; const h2 = h1 - f1 * (h1 - h0) / dh; h0 = h1; f0 = f1; h1 = h2; f1 = f(h1); } h = h1;
        values[j * n + i] = h; }
      return { width: n, height: n, origin: [-half, -half], step: [step, step], values };
    }
    return (world.geology = { mode, provinceAt, showing, sitesIn, heightfield, localFrame, ground });
  }
  const BIOME_SEA = { ocean: 1, seaice: 1, lake: 1, river: 1, kelp: 1, eelgrass: 1 };

  /** The LITHOS exposures for a site (lithos.js as L; hf its heightfield): a cliff a line along the contour, a knoll a point.
   *  Kept light (the globe draws many): coarse mesh, a little talus, the province's rock, and the ground under it. */
  function exposures(site, L, hf, opts) {
    const q = (opts && opts.quality) || 28, ch = Math.cos(site.heading), sh = Math.sin(site.heading), half = site.length / 2;
    // Set well into the ground and shaped to it (conform): rock breaking through the hillside, not a block stood on it.
    const settings = { rock: site.rock, width: site.length, height: site.height, depth: site.depth, quality: q, talus: site.kind === 'cliff' ? 0.3 : 0.1, seed: site.seed, conform: 0.45, soilCover: 0.55, burial: site.kind === 'cliff' ? 0.22 : 0.28, roundness: site.kind === 'knoll' ? 0.45 : 0.2, roughness: 0.75 };
    settings.form = 'outcrop'; // in its tilted frame a crag is rock standing out of the ground, not a wall
    const feature = site.kind === 'cliff'
      ? { type: 'Feature', id: site.id, geometry: { type: 'LineString', coordinates: [[-ch * half, -sh * half], [ch * half, sh * half]] }, properties: { preset: site.preset, settings, anchor: 'world', tile: 80 } }
      : { type: 'Feature', id: site.id, geometry: { type: 'Point', coordinates: [0, 0] }, properties: { preset: site.preset, settings, heading: site.heading, anchor: 'rock' } };
    return L.planFeature(feature, { heightfield: hf });
  }
  return { PROVINCES, SHOWS, LITH_PRESETS, of, exposures };
});
