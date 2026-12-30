/* OZONE LANDSCAPE — Wetland Scene (wetlandscene.js): a finished wetland to play with, as a tool of its own on Home.
 *
 * The Scene Editor starts from an empty site and asks for every plant. This starts from a PLACE — a cattail marsh, a beaver pond —
 * a string bog, a sedge meadow, an alder swamp, a salt marsh creek —
 * and three controls that act on the whole of it: Water (the level, and the plant bands move with it), Wildness (neat bands →
 * ragged edges, patches and strays) and Openness (closed stands → open water), with Shuffle for another one of the same kind.
 *
 * HOW A PLACE IS MADE
 *   GROUND    one operation of Studio's design surface (sculpt.js register: type 'wetland'), worked out from the template, the
 *             seed and the lodges, over an empty flat site. It is kept, replayed and exported like any other earthwork, and
 *             sculpting done later in the Scene Editor lies on top of it.
 *   WATER     the scene's own water (sceneland.js, project.meta.land): one pond at a level of its own, and for the beaver pond
 *             the stream above it and below its dam. water.js draws it.
 *   PLANTS    ZONES: each is a range of water depth in metres (negative: height above the water), a mix of species and a spacing.
 *             plan() walks a fixed jittered lattice, reads the depth at each point and takes the zone's species there, so the
 *             same settings give the same plants and moving the water moves the bands, not every plant.
 *   KEPT      only the settings (project.meta.wetland), never the automatic plants. They are laid over the site's forest by
 *             app.js placedLists (window.wetlandLayer). What is put down by hand is an ordinary scene object (S.placed), so no
 *             slider and no shuffle ever moves it.
 *
 *   SITE      a wetland can also be laid on real ground (settings.site: a circle on the open project, LiDAR terrain included): the
 *             place's shape is graded in and tied back to the ground round it, or the ground is kept and only the water is set.
 *   SEASON    what the plants look like (summer, autumn, winter, spring), and YEAR how far a planting has grown (1, 5, 20 or
 *             full grown): both are laid over the plan, so neither moves a plant.
 *   FIGURES   areas, a section and a planting list, all worked out from the same zones in true metres.
 *
 * It illustrates; it predicts nothing. The water stands where it is put (no water balance, no soils), and the depth ranges below
 * are plausible for Atlantic Canada, written to be checked and changed, not measured.
 *
 * The first part is a pure core (no DOM), tested in test/wetlandscene.test.js; a game page gets that alone. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneWetlandCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (v !== '' && v != null && Number.isFinite(+v) ? +v : d), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* Noise: pure arithmetic on whole numbers, so a place is the same in every browser. */
  const hash = (i, j, s) => { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const noise = (x, z, s) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), a), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b) * 2 - 1; };
  /** Three octaves, about −1…1. */
  const fbm = (x, z, s) => (noise(x, z, s) + 0.5 * noise(x * 2.03 + 11.7, z * 2.03 - 5.3, s + 17) + 0.25 * noise(x * 4.1 - 3.1, z * 4.1 + 8.9, s + 31)) / 1.45;

  /* ------------------------------------------------------------------------------------------------ the plant zones */
  /* depth: [shallow edge, deep edge], metres of water over the ground; a negative depth is ground that high above the water.
   * mix: [item, weight, least and greatest height (m)] — a species of the plant library (lib_…) or of the forest.
   * cover: the share of the lattice's points that take a plant. The herbs' lattice is 1.1 m, the shrubs' 4.6 m, the trees' 4.4 m. */
  const Z = {
    lily: { name: 'Pond-lily', depth: [0.45, 1.5], cover: 0.55, patch: 9, clump: 0.5, wet: true, mix: [['lib_nuphar_variegata_a', 1, 0.17, 0.24], ['lib_nuphar_variegata_b', 1, 0.16, 0.22]] },
    bulrush: { name: 'Bulrush', depth: [0.34, 0.8], cover: 0.5, patch: 10, clump: 0.35, wet: true, mix: [['lib_schoenoplectus_tabernaemontani_a', 1, 1.6, 2.1], ['lib_schoenoplectus_tabernaemontani_b', 1, 1.4, 1.8]] },
    cattail: { name: 'Cattail', depth: [-0.04, 0.46], cover: 0.97, patch: 12, clump: 0, wet: true, mix: [['lib_cattail_cards', 1, 1.5, 2.4]] },
    sedge: { name: 'Sedge and rush', depth: [-0.26, 0.05], cover: 0.8, patch: 6, clump: 0, mix: [['lib_wet_tussock', 3, 0.5, 0.85], ['lib_scirpus_microcarpus', 2, 0.7, 1.3], ['lib_carex_lasiocarpa', 1.6, 0.5, 1], ['lib_juncus_effusus', 1.6, 0.6, 1.1]] },
    pondsedge: { name: 'Pond-edge sedge', depth: [-0.2, 0.24], cover: 0.85, patch: 6, clump: 0.1, mix: [['lib_wet_tussock', 3, 0.5, 0.85], ['lib_scirpus_microcarpus', 2, 0.8, 1.4], ['lib_juncus_effusus', 1.4, 0.6, 1.1], ['lib_cattail_cards', 0.8, 1.4, 2.1]] },
    meadow: { name: 'Wet meadow', depth: [-0.72, -0.18], cover: 0.5, patch: 8, clump: 0.1, mix: [['lib_calamagrostis_canadensis', 3, 0.8, 1.5], ['lib_scirpus_cyperinus', 1.6, 0.9, 1.7], ['lib_juncus_effusus', 1, 0.6, 1.1], ['lib_osmunda_spectabilis_b', 0.5, 0.9, 1.1]] },
    floor: { name: 'Woodland floor', depth: [-9, -0.72], cover: 0.09, patch: 9, clump: 0.3, mix: [['tallfern', 2, 0.7, 1.2], ['fern', 3, 0.45, 0.9]] },
    thicket: { name: 'Shrub thicket', depth: [-1.25, -0.28], cover: 0.62, patch: 15, clump: 0.3, mix: [['alder', 5, 2.4, 4.4], ['lib_ilex_verticillata_a', 1, 1.3, 1.9], ['lib_cornus_sericea_b', 1, 1.6, 1.9], ['lib_myrica_gale_a', 0.8, 1.2, 1.5]] },
    swampwood: { name: 'Swamp trees', depth: [-1.7, -0.75], cover: 0.4, patch: 20, clump: 0.2, mix: [['redmaple', 3, 8, 14], ['tamarack', 1.6, 8, 14], ['bspruce', 1.6, 6, 12]] },
    upland: { name: 'Upland woods', depth: [-20, -1.6], cover: 0.6, patch: 26, clump: 0, mix: [['spruce', 3, 10, 17], ['fir', 2, 7, 14], ['redmaple', 1.6, 10, 16], ['wbirch', 1.2, 9, 15]] },
    // the string bog
    flark: { name: 'Bog pool edge', depth: [-0.05, 0.3], cover: 0.5, patch: 7, clump: 0.2, wet: true, mix: [['lib_carex_lasiocarpa', 3, 0.45, 0.8], ['lib_wet_cottongrass', 1.4, 0.35, 0.55]] },
    bogmoss: { name: 'Sphagnum lawn', depth: [-0.2, -0.05], cover: 0.8, patch: 5, clump: 0, mix: [['lib_bog_magellanicum', 3, 0.16, 0.3], ['lib_bog_flavicomans', 2, 0.16, 0.3], ['lib_wet_sphagnum', 1.4, 0.16, 0.28], ['lib_wet_cottongrass', 1.6, 0.35, 0.6], ['lib_carex_lasiocarpa', 0.8, 0.45, 0.7]] },
    bogheath: { name: 'Bog heath', depth: [-1.1, -0.2], cover: 0.8, patch: 6, clump: 0.05, mix: [['lib_chamaedaphne_calyculata_a', 2, 0.55, 0.85], ['lib_rhododendron_groenlandicum_a', 1.6, 0.6, 1], ['lib_wet_laurel', 1.6, 0.35, 0.7], ['lib_wet_crowberry', 1, 0.12, 0.2], ['lib_bog_cladonia', 1, 0.1, 0.18], ['lib_bog_polytrichum', 0.8, 0.14, 0.26]] },
    bogtree: { name: 'Stunted bog trees', depth: [-1.5, -0.24], cover: 0.3, patch: 24, clump: 0.3, mix: [['bspruce', 3, 1.8, 5], ['tamarack', 2, 2.2, 6]] },
    bogscrub: { name: 'Bog scrub', depth: [-1.4, -0.21], cover: 0.75, patch: 13, clump: 0.25, mix: [['bspruce', 5, 0.9, 2.4], ['tamarack', 3, 1, 2.8], ['lib_myrica_gale_a', 1, 0.9, 1.3]] },
    bogwood: { name: 'Spruce woods', depth: [-20, -1.45], cover: 0.65, patch: 26, clump: 0, mix: [['bspruce', 5, 6, 12], ['tamarack', 2.4, 7, 13], ['fir', 1.2, 6, 11], ['redmaple', 0.5, 7, 11]] },
    // the sedge meadow
    sedgefield: { name: 'Sedge meadow', depth: [-0.34, 0.16], cover: 0.95, patch: 14, clump: 0, mix: [['lib_wet_tussock', 4, 0.5, 0.9], ['lib_carex_lasiocarpa', 2, 0.6, 1.05], ['lib_calamagrostis_canadensis', 1.2, 0.8, 1.4], ['lib_scirpus_microcarpus', 1, 0.7, 1.2]] },
    // the alder swamp
    alderswamp: { name: 'Alder swamp', depth: [-0.75, 0.1], cover: 0.8, patch: 18, clump: 0.1, wade: 0.12, mix: [['alder', 6, 2.6, 5.2], ['lib_ilex_verticillata_a', 1, 1.3, 1.9], ['lib_viburnum_cassinoides_a', 0.7, 1.5, 2.1], ['lib_cornus_sericea_b', 0.6, 1.6, 1.9]] },
    swampfloor: { name: 'Swamp floor', depth: [-0.75, 0.06], cover: 0.5, patch: 6, clump: 0.2, mix: [['lib_osmunda_spectabilis_a', 2, 1, 1.4], ['lib_osmunda_spectabilis_b', 1.6, 0.8, 1.1], ['lib_wet_tussock', 2, 0.45, 0.75], ['lib_scirpus_microcarpus', 1.4, 0.7, 1.2], ['lib_juncus_effusus', 1, 0.5, 0.95], ['tallfern', 1, 0.6, 1]] },
    swampmaple: { name: 'Red maple swamp', depth: [-1.1, -0.14], cover: 0.34, patch: 20, clump: 0.2, mix: [['redmaple', 4, 7, 14], ['tamarack', 1, 7, 13], ['bspruce', 0.8, 6, 11]] },
    // the salt marsh: depths below the USUAL HIGH TIDE, whatever the tide is now. The library has no salt-marsh plants: a sedge, a
    // rush and a grass of the right build stand in, and the lists name the plant that is meant (NAMES).
    cordgrass: { name: 'Low marsh cordgrass', depth: [-0.02, 0.7], cover: 0.95, patch: 9, clump: 0, wet: true, salt: true, mix: [['lib_carex_lasiocarpa', 1, 0.8, 1.35, 'cordgrass']] },
    salthay: { name: 'High marsh salt hay', depth: [-0.36, -0.02], cover: 0.9, patch: 11, clump: 0, salt: true, mix: [['lib_carex_lasiocarpa', 4, 0.32, 0.52, 'salthay'], ['lib_juncus_effusus', 1.3, 0.35, 0.55, 'blackgrass'], ['lib_grass_dry', 0.8, 0.25, 0.4, 'salthay']] },
    saltedge: { name: 'Marsh edge', depth: [-0.85, -0.36], cover: 0.55, patch: 9, clump: 0.1, mix: [['lib_calamagrostis_canadensis', 3, 0.9, 1.5, 'prairiecord'], ['lib_juncus_effusus', 1, 0.6, 1, 'blackgrass'], ['lib_myrica_gale_b', 0.7, 0.9, 1.2]] },
    dune: { name: 'Barrier beach', depth: [-4, -0.6], cover: 0.4, patch: 8, clump: 0.3, region: 'beach', mix: [['lib_grass_dry', 1, 0.5, 0.8, 'marram']] },
    drowned: { name: 'Drowned trees', depth: [0.12, 1.6], cover: 0.4, patch: 18, clump: 0.3, wet: true, mix: [['snag', 1, 4, 11]] },
  };
  const TEMPLATES = {
    marsh: { name: 'Cattail marsh', about: 'A shallow bowl: open pools in the middle, cattails standing in the shallows, then sedge, meadow and alder.', water: [-0.9, 0.5], wild: 0.5, open: 0.4, herbs: ['lily', 'bulrush', 'cattail', 'sedge', 'meadow', 'floor'], shrubs: ['thicket'], trees: ['swampwood', 'upland'], view: { yaw: 0.6, pitch: -0.24, dist: 74, x: 4, z: 6 } },
    pond: { name: 'Beaver pond', about: 'A stream held back by a dam of sticks: a lodge, drowned trees and lilies, with sedge crowding the banks.', water: [-1.4, 0.22], wild: 0.65, open: 0.55, herbs: ['lily', 'pondsedge', 'meadow', 'floor'], shrubs: ['thicket'], trees: ['drowned', 'swampwood', 'upland'], lodge: true, view: { yaw: 0.45, pitch: -0.26, dist: 70, x: 0, z: 22 } },
    bog: { name: 'String bog', about: 'Long dark pools between low ridges of peat: moss at the water, heath on the ridges, a few stunted spruce and tamarack.', water: [-0.35, 0.12], wild: 0.45, open: 0.3, herbs: ['flark', 'bogmoss', 'bogheath', 'floor'], shrubs: ['bogscrub'], trees: ['bogtree', 'bogwood'], pools: true, site: true, view: { yaw: 0.35, pitch: -0.3, dist: 66, x: 0, z: 0 } },
    sedge: { name: 'Sedge meadow', about: 'A broad wet flat of tussock sedge and bluejoint, with a slow channel winding through and willowy edges.', water: [-0.5, 0.2], wild: 0.4, open: 0.2, herbs: ['lily', 'sedgefield', 'meadow', 'floor'], shrubs: ['thicket'], trees: ['swampwood', 'upland'], pools: true, site: true, view: { yaw: 0.5, pitch: -0.24, dist: 72, x: 0, z: 0 } },
    swamp: { name: 'Alder swamp', about: 'Alder and red maple on wet hummocks, with royal fern, winterberry and still pools, opening onto a cattail edge.', water: [-0.45, 0.25], wild: 0.6, open: 0.3, herbs: ['lily', 'cattail', 'swampfloor', 'floor'], shrubs: ['alderswamp', 'thicket'], trees: ['swampmaple', 'upland'], pools: true, site: true, view: { yaw: -0.7, pitch: -0.2, dist: 60, x: -22, z: 4 } },
    salt: { name: 'Salt marsh creek', about: 'A tidal creek winding through cordgrass and salt hay to a lagoon behind a barrier beach.', water: [-1.25, 0.3], wild: 0.35, open: 0.15, herbs: ['cordgrass', 'salthay', 'saltedge', 'dune', 'floor'], shrubs: ['thicket'], trees: ['upland'], pools: true, tide: true, view: { yaw: 2.75, pitch: -0.27, dist: 82, x: 0, z: 34 } },
  };
  TEMPLATES.marsh.site = true;
  /* The places that can be laid on real ground: a beaver pond needs a valley and a salt marsh the tide, so those two cannot. */
  const SEASONS = ['summer', 'autumn', 'winter', 'spring'], YEARS = [0, 1, 5, 20], SITE_R = [12, 150], MAX_WALKS = 8;
  /* What each plant is called in the lists. */
  const NAMES = {
    lib_nuphar_variegata_a: ['Yellow pond-lily', 'Nuphar variegata'], lib_schoenoplectus_tabernaemontani_a: ['Softstem bulrush', 'Schoenoplectus tabernaemontani'], lib_cattail_cards: ['Broad-leaved cattail', 'Typha latifolia'], lib_wet_tussock: ['Tussock sedge', 'Carex stricta'], lib_scirpus_microcarpus: ['Small-fruited bulrush', 'Scirpus microcarpus'],
    lib_carex_lasiocarpa: ['Wiregrass sedge', 'Carex lasiocarpa'], lib_juncus_effusus: ['Soft rush', 'Juncus effusus'], lib_calamagrostis_canadensis: ['Bluejoint reedgrass', 'Calamagrostis canadensis'], lib_scirpus_cyperinus: ['Woolgrass', 'Scirpus cyperinus'], lib_osmunda_spectabilis_a: ['Royal fern', 'Osmunda spectabilis'], tallfern: ['Cinnamon fern', 'Osmundastrum cinnamomeum'],
    alder: ['Speckled alder', 'Alnus incana subsp. rugosa'], lib_ilex_verticillata_a: ['Winterberry', 'Ilex verticillata'], lib_cornus_sericea_b: ['Red-osier dogwood', 'Cornus sericea'], lib_myrica_gale_a: ['Sweet gale', 'Myrica gale'], lib_viburnum_cassinoides_a: ['Wild raisin', 'Viburnum cassinoides'], redmaple: ['Red maple', 'Acer rubrum'], tamarack: ['Tamarack', 'Larix laricina'], bspruce: ['Black spruce', 'Picea mariana'],
    lib_wet_cottongrass: ['Tussock cottongrass', 'Eriophorum vaginatum'], lib_chamaedaphne_calyculata_a: ['Leatherleaf', 'Chamaedaphne calyculata'], lib_rhododendron_groenlandicum_a: ['Labrador tea', 'Rhododendron groenlandicum'], lib_wet_laurel: ['Sheep laurel', 'Kalmia angustifolia'], lib_wet_crowberry: ['Black crowberry', 'Empetrum nigrum'],
    lib_bog_magellanicum: ['Magellan’s peat moss', 'Sphagnum magellanicum'], lib_bog_flavicomans: ['Yellow-brown peat moss', 'Sphagnum flavicomans'], lib_wet_sphagnum: ['Brown peat moss', 'Sphagnum fuscum'], lib_bog_cladonia: ['Reindeer lichen', 'Cladonia spp.'], lib_bog_polytrichum: ['Bog haircap moss', 'Polytrichum strictum'],
    cordgrass: ['Smooth cordgrass', 'Sporobolus alterniflorus'], salthay: ['Salt-meadow cordgrass', 'Sporobolus pumilus'], blackgrass: ['Black grass', 'Juncus gerardii'], prairiecord: ['Prairie cordgrass', 'Sporobolus michauxianus'], marram: ['American beachgrass', 'Ammophila breviligulata'],
  };
  /** The species a mix entry stands for: its key in NAMES (the a and b models of one species are one plant). */
  const plantOf = (m) => m[4] || (NAMES[m[0]] ? m[0] : m[0].replace(/_b$/, '_a'));
  const DETAIL = { light: { herbs: 3200, shrubs: 150, trees: 230 }, full: { herbs: 7000, shrubs: 300, trees: 420 } };
  const SPACE = { herbs: 1.1, shrubs: 4.6, trees: 4.4 }, BASE_R = 125, MAX_OFF = 80, MAX_LODGES = 6;

  /** Settings made whole. water: metres above (or below) the place's ordinary level; wild, open: 0…1; off: spots kept clear [[x, z, r]];
   *  lodges: null (the template's own) or [[x, z]]. */
  function norm(o) {
    o = o && typeof o === 'object' ? o : {}; const q = o.site && typeof o.site === 'object' && [o.site.x, o.site.z, o.site.y].every((v) => v != null && v !== '' && Number.isFinite(+v)) ? o.site : null, template = TEMPLATES[o.template] && (!q || TEMPLATES[o.template].site) ? o.template : 'marsh', T = TEMPLATES[template], r2 = (v) => Math.round(v * 100) / 100;
    const pts = (l, n, max) => (Array.isArray(l) ? l : []).filter((p) => Array.isArray(p) && p.length >= n && p.slice(0, n).every((v) => Number.isFinite(+v))).slice(-max).map((p) => p.slice(0, n).map((v) => r2(+v)));
    const site = q ? { x: r2(+q.x), z: r2(+q.z), r: r2(clamp(num(q.r, 40), SITE_R[0], SITE_R[1])), y: r2(+q.y), shape: q.shape !== false } : null, W = waterRange(template, site), line = (l) => pts(l, 2, 60), gaps = {}, ex = {};
    for (const k of ['herbs', 'shrubs', 'trees']) if (o.gaps && +o.gaps[k] > 0) gaps[k] = r2(clamp(+o.gaps[k], 0.15, 20));
    // what a scene does not use is left out, so one kept before these existed reads back the same
    if (site) ex.site = site; if (SEASONS.includes(o.season)) ex.season = o.season; // none: whatever season Studio is set to 
    if (YEARS.indexOf(+o.year) > 0) ex.year = +o.year;
    { const w = (Array.isArray(o.walks) ? o.walks : []).map(line).filter((l) => l.length > 1).slice(-MAX_WALKS); if (w.length) ex.walks = w; const c = line(o.cut); if (c.length === 2 && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 1) ex.cut = c; if (Object.keys(gaps).length) ex.gaps = gaps; }
    return { v: 1, template, seed: (Math.abs(Math.round(num(o.seed, 1))) || 1) % 1000000 || 1, water: r2(clamp(num(o.water, 0), W[0], W[1])), wild: r2(clamp(num(o.wild, T.wild), 0, 1)), open: r2(clamp(num(o.open, T.open), 0, 1)),
      off: pts(o.off, 3, MAX_OFF).map((p) => [p[0], p[1], clamp(p[2], 1, 30)]), lodges: Array.isArray(o.lodges) ? pts(o.lodges, 2, MAX_LODGES) : null, ...ex };
  }
  /** The least and greatest water a place takes. */
  // A graded rim stands half a metre over the usual level (placeOn), so on real ground the water stays 20 cm under it.
  const waterRange = (template, site) => { const w = TEMPLATES[template].water; return site ? (site.shape ? [w[0], Math.min(w[1], 0.3)] : [-1.5, 1.5]) : w; };

  /* ------------------------------------------------------------------------------------------------ the ground */
  const curve = (pts) => (u) => { if (u <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], sstep(pts[i - 1][0], pts[i][0], u)); const a = pts[pts.length - 2], b = pts[pts.length - 1]; return b[1] + (u - b[0]) * (b[1] - a[1]) / (b[0] - a[0]) * 0.5; };
  const BOWL = curve([[0, -1.3], [0.26, -1.05], [0.42, -0.6], [0.66, -0.3], [0.86, -0.1], [0.98, 0.12], [1.12, 0.42], [1.4, 1.3], [1.95, 2.5]]);
  /**
   * A place's shape, in metres from the site's own flat ground, whose height is the ordinary water level.
   * → { h(x, z): ground, level(x, z, water): the water level that a point's plants feel, pond: [x, z] a point always under it,
   *     streams: [{ pts, width, depth }], dam: [[x, z]…] | null, lodges: [[x, z, top]], cover: the lowest ground of the pond }
   */
  function place(s, size) {
    s = norm(s); if (s.site) return placeOn(s); const k = (num(size, 250) / 2) / BASE_R, sd = s.seed * 13 + 7, U = (v) => v / k; let region = null, base, level, pond, streams = [], dam = null, own = [];
    if (s.template === 'pond') {
      const zd = 50, axis = (z) => 13 * noise(z / 62, 0.5, sd) + 4 * noise(z / 23, 7.5, sd + 3), a0 = axis(zd);
      const floor = (z) => (z <= zd ? -1.9 + (zd - z) * 0.0168 : -2 - (z - zd) * 0.013), half = (z) => 33 + 8 * noise(z / 48, 3.5, sd + 5);
      const line = (x) => zd - 0.0055 * (x - a0) * (x - a0) + 1.6 * noise(x / 9, 2.5, sd + 9), crest = (x) => 0.36 + 0.07 * noise(x / 4, 9.5, sd + 11);
      base = (X, Zz) => {
        const x = U(X), z = U(Zz), c = axis(z), v = Math.abs(x - c + 3 * fbm(x / 21, z / 21, sd + 21)), t = v / half(z), rise = t < 1.15 ? 2.9 * t * t : 3.84 + (t - 1.15) * 2.4;
        const inPond = z < zd && floor(z) < 0.02, bank = Math.abs(x - c); let h = floor(z) + rise + 0.13 * fbm(x / 8, z / 8, sd + 23) + (t > 1 ? 0.5 * fbm(x / 34, z / 34, sd + 25) * Math.min(1, t - 1) : 0);
        h -= inPond ? 0.35 * Math.exp(-(bank * bank) / 6) : 0.5 * (1 - sstep(0.75, 2.1, bank)); // the stream's old bed under the pond; its channel elsewhere
        const dz = Math.abs(z - line(x)); if (Math.abs(x - a0) < 52 && dz < 7) h = Math.max(h, crest(x) - Math.max(0, dz - 1.2) * 0.62); return h; };
      level = (X, Zz, water) => { const x = U(X), z = U(Zz), run = floor(z) - 0.2; return z > line(x) ? run : Math.max(water, run); };
      const track = (z0, z1) => { const p = []; for (let i = 0; i <= 24; i++) { const z = lerp(z0, z1, i / 24); p.push([+(axis(z) * k).toFixed(2), +(z * k).toFixed(2)]); } return p; };
      streams = [{ pts: track(-BASE_R + 1, -61), width: 1.6, depth: 0.5 }, { pts: track(zd + 5, BASE_R - 1), width: 1.6, depth: 0.5 }];
      pond = [axis(zd - 12) * k, (zd - 12) * k]; dam = []; for (let x = a0 - 50; x <= a0 + 50; x += 0.5) if (floor(line(x)) + 2.9 * Math.pow(Math.min(1.15, Math.abs(x - axis(line(x))) / half(line(x))), 2) < crest(x) + 0.1) dam.push([x * k, line(x) * k]);
      own = [[(axis(14) + 9) * k, 14 * k]];
    } else if (SHAPES[s.template]) { const q = SHAPES[s.template](sd); base = (X, Zz) => q.h(U(X), U(Zz)); region = q.region ? (X, Zz) => q.region(U(X), U(Zz)) : null; level = (x, z, water) => water; pond = [(q.at ? q.at[0] : 0) * k, (q.at ? q.at[1] : 0) * k];
    } else {
      base = (X, Zz) => { const x = U(X), z = U(Zz), r = Math.hypot(x / 1.14, z) + 13 * fbm(x / 36, z / 36, sd) + 3 * fbm(x / 11, z / 11, sd + 2), u = r / 54, shelf = sstep(0.3, 0.5, u) * (1 - sstep(0.85, 1.05, u));
        return BOWL(u) + shelf * (0.1 * fbm(x / 6, z / 6, sd + 4) - 0.5 * sstep(0.18, 0.5, fbm(x / 15, z / 15, sd + 6))) + sstep(1, 1.5, u) * 0.55 * fbm(x / 30, z / 30, sd + 8); };
      level = (x, z, water) => water; pond = [0, 0]; let lo = Infinity; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const h = base(i * 3 * k, j * 3 * k); if (h < lo) { lo = h; pond = [i * 3 * k, j * 3 * k]; } }
    }
    const lodges = (s.lodges || (TEMPLATES[s.template].lodge ? own : [])).map(([x, z]) => [x, z, Math.max(0, base(x, z)) + 1.55]);
    const h = (x, z) => { let y = base(x, z); for (const [a, b, top] of lodges) { const d = Math.hypot(x - a, z - b); if (d < 5.5) y = Math.max(y, top - 1.75 * Math.pow(d / 3.3, 1.7)); } return y; };
    return { s, h, level, pond: pond.map((v) => +v.toFixed(2)), streams, dam, lodges, region: region || (() => null), walks: walksOf(s), reach: null };
  }
  /* The four places of one level: each a function of site metres (the 250 m square), its rim well inside the square's edge. */
  const rim = (r, a, b, top) => sstep(a, b, r) * top; // rising from nothing at a to `top` at b
  const SHAPES = {
    bog: (sd) => ({ h: (x, z) => { const r = Math.hypot(x / 1.1, z) + 9 * fbm(x / 40, z / 40, sd), w = z / 3.7 + 2.6 * fbm(x / 46, z / 30, sd + 3) + 0.5 * noise(x / 9, z / 9, sd + 5), v = Math.sin(w), cut = 0.62 * sstep(-0.3, 0.35, noise(x / 24 + 4, z / 13, sd + 7)); // strings run across the slope; the pools between them come and go
      const pool = sstep(0.12, 0.62, -v) * cut * (1 - sstep(74, 92, r)), string = sstep(-0.1, 0.7, v);
      return -0.02 + 0.09 + 0.24 * string - 0.85 * pool + 0.05 * fbm(x / 2.6, z / 2.6, sd + 9) + rim(r, 84, 112, 2.1) + sstep(100, 125, r) * 0.6 * fbm(x / 30, z / 30, sd + 11); } }),
    sedge: (sd) => { const axis = (z) => 30 * noise(z / 34, 1.5, sd + 2) + 7 * noise(z / 13, 4.5, sd + 4); return { at: [axis(0), 0], h: (x, z) => { const r = Math.hypot(x, z / 1.06) + 10 * fbm(x / 38, z / 38, sd), c = Math.abs(x - axis(z)), len = 1 - sstep(68, 84, Math.abs(z)), pool = sstep(0.36, 0.62, fbm(x / 13, z / 13, sd + 6)) * (1 - sstep(66, 84, r));
      return 0.07 + 0.16 * fbm(x / 17, z / 17, sd + 8) + 0.06 * noise(x / 1.9, z / 1.9, sd + 10) - 0.42 * pool - 0.95 * len * Math.exp(-(c * c) / 5.5) + rim(r, 74, 108, 2.2) + sstep(98, 125, r) * 0.6 * fbm(x / 30, z / 30, sd + 12); } }; },
    swamp: (sd) => ({ at: [-46, 0], h: (x, z) => { const r = Math.hypot(x, z) + 9 * fbm(x / 34, z / 34, sd), lake = Math.hypot((x + 50) / 1, z / 1.5) + 6 * fbm(x / 20, z / 20, sd + 2), hum = 0.36 * Math.abs(fbm(x / 8.5, z / 8.5, sd + 4)) * 2 - 0.16;
      return 0.02 + sstep(-60, 80, x) * 0.24 + hum * sstep(20, 34, lake) - 1.15 * (1 - sstep(8, 36, lake)) + rim(r, 82, 112, 2.3) + sstep(100, 125, r) * 0.6 * fbm(x / 30, z / 30, sd + 8); } }),
    salt: (sd) => { const axis = (z) => 24 * Math.sin(z / 19 + 2 * noise(z / 60, 2.5, sd) + sd) * (1 - 0.6 * sstep(50, 76, z)) + 6 * noise(z / 17, 6.5, sd + 2), bar = (x) => 99 + 2.5 * noise(x / 30, 3.5, sd + 14);
      return { at: [axis(78), 78], region: (x, z) => (z > bar(x) - 9 ? 'beach' : null), h: (x, z) => { const t = clamp((z + 74) / 150, 0, 1), c = Math.abs(x - axis(z)) + 0.8 * noise(x / 5, z / 5, sd + 4), half = 1.1 + 5.5 * t * t, deep = 0.55 + 1.15 * t;
        const main = z > -78 ? deep * (1 - sstep(half * 0.4, half + 2.4, c)) * sstep(-78, -66, z) : 0, vein = Math.abs(noise(x / 21 + 3, z / 21, sd + 6)), side = 0.75 * (1 - sstep(0.02, 0.085, vein)) * (1 - sstep(24, 58, c)) * sstep(-66, -48, z) * (1 - sstep(70, 84, z));
        const lagoon = 1.65 * (1 - sstep(10, 30, Math.hypot((x - axis(78)) / 1.9, z - 80) + 4 * fbm(x / 14, z / 14, sd + 8))), low = 0.32 * (1 - sstep(half + 1.5, half + 11, c)); // the low marsh steps down to the creek
        const land = rim(Math.pow(Math.pow(Math.abs(x) * 0.97, 3.2) + Math.pow(Math.max(0, -z), 3.2), 1 / 3.2) + 9 * fbm(x / 30, z / 30, sd + 10), 84, 112, 2.4), ridge = 1.75 * Math.exp(-Math.pow((z - bar(x)) / 7.5, 2)) + sstep(4, 14, z - bar(x)) * 0.9;
        return 0.13 + 0.07 * fbm(x / 12, z / 12, sd + 12) - Math.max(main, side, lagoon, low) * (1 - sstep(84, 93, z)) + Math.max(land, ridge); } }; },
  };
  /** A place laid on real ground: heights are from the site's own usual water level, site.y. grade(x, z, g) is the ground there once
   *  shaped, from the ground g that is there now; outside the circle it is g. */
  function placeOn(s) {
    const q = s.site, L = place({ template: s.template, seed: s.seed, lodges: [] }, q.r * 2), dist = (x, z) => Math.hypot(x - q.x, z - q.z) / q.r;
    const shaped = (x, z) => { const t = dist(x, z), a = Math.min(0.5, L.h(x - q.x, z - q.z)); return lerp(a, 0.5, sstep(0.62, 0.84, t)); }; // the rim always closes inside the circle, and stands no higher than it needs to
    const share = (x, z) => (q.shape ? 1 - sstep(0.84, 1, dist(x, z)) : 0);
    const lodges = (s.lodges || []).map(([x, z]) => [x, z, 1.55 + (q.shape ? Math.max(0, shaped(x, z)) : 0)]);
    const grade = (x, z, g) => { const w = share(x, z); let y = w > 0 ? lerp(g, shaped(x, z), w) : g; for (const [a, b, top] of lodges) { const d = Math.hypot(x - a, z - b); if (d < 5.5) y = Math.max(y, top - 1.75 * Math.pow(d / 3.3, 1.7)); } return y; };
    return { s, h: (x, z) => grade(x, z, 0), grade, level: (x, z, water) => water, pond: [q.x, q.z], streams: [], dam: null, lodges, region: () => null, walks: walksOf(s), reach: (x, z, m) => dist(x, z) * q.r < q.r - (m || 0) };
  }

  /* ------------------------------------------------------------------------------------------------ boardwalks */
  const DECK_W = 1.4, DECK_UP = 0.45;
  /** A boardwalk's course, a point a metre: [{ x, z, yaw }] for each line. The last point is the end of the deck. */
  const walksOf = (s) => (s.walks || []).map((l) => { const out = []; let carry = 0; for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], d = Math.hypot(bx - ax, bz - az); if (!(d > 0.01)) continue; for (let u = carry; u < d; u += 1) out.push({ x: ax + (bx - ax) * u / d, z: az + (bz - az) * u / d, yaw: Math.atan2(bz - az, bx - ax) }); carry = Math.ceil((d - carry) - 1e-9) + carry - d; } return out; });
  /** The deck's height along one course (above the usual level): clear of the ground and of the water, and never a step. */
  function deckLine(course, ground, water) {
    const y = course.map((q) => Math.max(ground(q.x, q.z), water) + DECK_UP), n = y.length; if (n > 2) { y[0] -= 0.25; y[n - 1] -= 0.25; }
    const top = y.map((v, i) => { let m = v; for (let a = -3; a <= 3; a++) if (y[i + a] > m) m = y[i + a]; return m; }); return top.map((v, i) => { let t = 0, c = 0; for (let a = -3; a <= 3; a++) if (top[i + a] !== undefined) { t += top[i + a]; c++; } return t / c; });
  }
  const nearWalk = (walks, x, z, m) => walks.some((l) => l.some((q) => Math.abs(q.x - x) < m + 0.6 && Math.abs(q.z - z) < m + 0.6 && Math.hypot(q.x - x, q.z - z) < m + 0.3));
  /** The ground as one operation of sculpt.js over the whole square; `cell` keeps its corners a cell inside. */
  function op(s, width, depth, cell) {
    s = norm(s); const a = width / 2 - (cell || 1), b = depth / 2 - (cell || 1);
    if (s.site) { const q = s.site, x0 = clamp(q.x - q.r, -a, a), x1 = clamp(q.x + q.r, -a, a), z0 = clamp(q.z - q.r, -b, b), z1 = clamp(q.z + q.r, -b, b); return { type: 'wetland', pts: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], params: { template: s.template, seed: s.seed, site: q, ...(s.lodges ? { lodges: s.lodges } : {}) }, visual: true }; }
    return { type: 'wetland', pts: [[-a, -b], [a, -b], [a, b], [-a, b]], params: { template: s.template, seed: s.seed, ...(s.lodges ? { lodges: s.lodges } : {}) }, visual: true };
  }
  /** What sculpt.js calls to carry that operation out: the shape added to the ground it is given. */
  function evaluate(G, cur, o) {
    if (o.params && o.params.site) { const P = place(o.params), q = P.s.site, X = (i) => (i - (G.w - 1) / 2) * G.cx, Zz = (j) => (j - (G.h - 1) / 2) * G.cz, lo = (v, c, n) => clamp(Math.floor(v / c + (n - 1) / 2), 0, n - 1), hi = (v, c, n) => clamp(Math.ceil(v / c + (n - 1) / 2), 0, n - 1);
      const box = [lo(q.x - q.r - 6, G.cx, G.w), lo(q.z - q.r - 6, G.cz, G.h), hi(q.x + q.r + 6, G.cx, G.w), hi(q.z + q.r + 6, G.cz, G.h)], w = box[2] - box[0] + 1, out = new Float32Array(w * (box[3] - box[1] + 1));
      for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) { const g = cur[j * G.w + i], y = P.grade(X(i), Zz(j), g - q.y); out[(j - box[1]) * w + i - box[0]] = y === g - q.y ? g : y + q.y; }
      return { box, out, warnings: [], meta: { template: P.s.template, seed: P.s.seed } }; }
    const P = place(o.params, Math.min((G.w - 1) * G.cx, (G.h - 1) * G.cz)), out = new Float32Array(G.w * G.h);
    for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) out[j * G.w + i] = cur[j * G.w + i] + P.h((i - (G.w - 1) / 2) * G.cx, (j - (G.h - 1) / 2) * G.cz);
    return { box: [0, 0, G.w - 1, G.h - 1], out, warnings: [], meta: { template: P.s.template, seed: P.s.seed } };
  }
  /** The operations with the wetland's ground first, in place of any other. */
  const withOp = (ops, o) => { const rest = (ops || []).filter((x) => x && x.type !== 'wetland'), q = o && o.params.site; return !o || q && !q.shape && !(o.params.lodges || []).length ? rest : [o, ...rest]; };
  /** The separate pools at a level: the deepest point of each patch of ground under it, the largest first. ground: metres from the usual level.
   *  → [{ x, z, cells, spill }]; spill: the patch reaches the edge of a site's circle, so its water would run on past it. */
  function pools(P, size, ground, max) {
    const s = P.s, q = s.site, half = q ? q.r : num(size, 250) / 2 - 2, step = Math.max(1, half * 2 / 180), n = Math.floor(half * 2 / step), cx = q ? q.x : 0, cz = q ? q.z : 0, X = (i) => cx - half + (i + 0.5) * step, Zz = (j) => cz - half + (j + 0.5) * step, g = new Float32Array(n * n).fill(1e9), out = [], st = [], seen = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!q || P.reach(X(i), Zz(j), q.shape ? q.r * 0.16 : 0)) g[j * n + i] = ground(X(i), Zz(j));
    for (let k0 = 0; k0 < n * n; k0++) { if (seen[k0] || !(g[k0] < s.water)) continue; let c = 0, low = k0, spill = false; st.push(k0); seen[k0] = 1;
      while (st.length) { const k = st.pop(), i = k % n, j = (k / n) | 0; c++; if (g[k] < g[low]) low = k; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { if (a < 0 || b < 0 || a >= n || b >= n) { spill = true; continue; } const m = b * n + a; if (g[m] === 1e9) spill = true; else if (!seen[m] && g[m] < s.water) { seen[m] = 1; st.push(m); } } }
      if (c * step * step >= 3) out.push({ x: +X(low % n).toFixed(2), z: +Zz((low / n) | 0).toFixed(2), cells: c, spill }); }
    return out.sort((a, b) => b.cells - a.cells).slice(0, max || 48);
  }
  /** The scene's water (sceneland.js normLand) for these settings: `sea` is the site's flat ground, a true height. Ponds and streams drawn by hand are kept. */
  /** The land without the wetland's own water. */
  const unland = (was) => { const own = (l) => (l || []).filter((q) => !/^wet/.test(q.id)); return was ? { ...was, ponds: own(was.ponds), streams: own(was.streams) } : was; };
  /** A water level to start from, for a wetland laid at (x, z) on ground (absolute metres). Shaped: 30 cm under the low side of its rim,
   *  so it is dug rather than banked up. As it stands: 60 cm over the lowest ground near the tap, but under the low side. */
  function siteLevel(ground, q) {
    const ring = [], mid = []; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; ring.push(ground(q.x + Math.cos(a) * q.r * 0.92, q.z + Math.sin(a) * q.r * 0.92)); for (const t of [0, 0.15, 0.3, 0.45]) mid.push(ground(q.x + Math.cos(a) * q.r * t, q.z + Math.sin(a) * q.r * t)); }
    ring.sort((a, b) => a - b); const low = ring[7], y = q.shape === false ? Math.min(Math.min(...mid) + 0.6, low - 0.1) : low - 0.3; return +y.toFixed(2);
  }
  function land(s, size, sea, was, ground) {
    const P = place(s, size), w = was || {}, mine = (q) => /^wet/.test(String(q && q.id));
    return { gw: w.gw == null ? null : w.gw, ponds: [...(P.s.site || TEMPLATES[P.s.template].pools ? pools(P, size, ground || P.h) : [{ x: P.pond[0], z: P.pond[1] }]).map((q, i) => ({ id: i ? 'wetp' + i : 'wet', x: q.x, z: q.z, level: +(sea + P.s.water).toFixed(3) })), ...(w.ponds || []).filter((q) => !mine(q))], streams: [...P.streams.map((t, i) => ({ id: 'wet' + (i + 1), ...t })), ...(w.streams || []).filter((q) => !mine(q))] };
  }

  /* ------------------------------------------------------------------------------------------------ the plants */
  /** The depth a zone is read at: the true one, wandering by up to a third of a metre with the wildness, so bands lose their ruled edges. */
  const felt = (d, x, z, s) => d + s.wild * (0.34 * fbm(x / 8.5, z / 8.5, s.seed + 101) + 0.1 * noise(x / 1.7, z / 1.7, s.seed + 103)) * (d < -0.8 ? 0.5 : 1);
  /** Is a stand open here (openness)? Water plants give way in patches: none at 0, all but wisps at 1. */
  const opened = (d, x, z, s) => s.open > 0 && 0.5 + 0.62 * fbm(x / 13, z / 13, s.seed + 107) + 0.1 * noise(x / 2.1, z / 2.1, s.seed + 109) - 0.35 * clamp(d - 0.25, -0.3, 0.6) < s.open * 1.12 - 0.08;
  const zoneAt = (ids, d, region) => { let hit = null, best = Infinity; for (const id of ids) { const q = Z[id].depth; if (d < q[0] || d > q[1] || (Z[id].region || null) !== (region || null)) continue; const w = q[1] - q[0]; if (w < best) { best = w; hit = id; } } return hit; };
  /** The level the plants know: the water's, or in a salt marsh the usual high tide, whatever the tide is doing. */
  const plantLevel = (s) => (TEMPLATES[s.template].tide ? 0 : s.water), SITE_DRY = -1.3;
  /** Real ground kept as it is keeps its own cover where it stands well above the water; ground that is graded is all planted. */
  const spared = (s, d) => !!s.site && !s.site.shape && d < SITE_DRY;
  /**
   * The automatic plants. o: { size, ground(x, z) → metres from the site's flat ground (left out: the template's own), detail: 'light' | 'full' }
   * → { items: [{ item, x, z, scale, yaw, c1, c2, lean, zone, float }], counts: { zone: n }, total }. The same settings give the same list.
   */
  function plan(s, o) {
    s = norm(s); o = o || {}; const size = num(o.size, 250), P = o.place || place(s, size), ground = o.ground || P.h, T = TEMPLATES[s.template], cap = DETAIL[o.detail] || DETAIL.light, items = [], counts = {}, on = s.site, half = on ? on.r : size / 2 - 1.5, cx = on ? on.x : 0, cz = on ? on.z : 0, water = plantLevel(s);
    const off = (x, z, m) => s.off.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2] + m) || P.lodges.some((q) => Math.hypot(x - q[0], z - q[1]) < 4.2 + m), damNear = (x, z, m) => !!P.dam && P.dam.some((q, i) => i % 4 === 0 && Math.abs(q[0] - x) < m && Math.abs(q[1] - z) < m);
    const course = (x, z) => P.streams.some((t) => t.pts.some((q, i) => { if (!i) return false; const a = t.pts[i - 1], dx = q[0] - a[0], dz = q[1] - a[1], u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z) < 1.3; }));
    ['herbs', 'shrubs', 'trees'].forEach((layer, li) => {
      const step = SPACE[layer], n = Math.floor(half / step), sd = s.seed * 7 + li * 1009, found = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = cx + (i + (hash(i, j, sd) - 0.5) * 0.92) * step, z = cz + (j + (hash(i, j, sd + 1) - 0.5) * 0.92) * step; if (on ? !P.reach(x, z, 1) : Math.abs(x) > half || Math.abs(z) > half) continue;
        const y = ground(x, z), d = P.level(x, z, water) - y, zone = P.region(x, z); if (spared(s, d)) continue; /* on real ground what stands higher is left as it is */ let f = felt(d, x, z, s); if (hash(i, j, sd + 2) < s.wild * 0.07) f += (hash(i, j, sd + 3) - 0.5) * 0.9; // a stray, out of its band
        const id = zoneAt(T[layer], f, zone); if (!id) continue; const q = Z[id]; if (zone && q.region !== zone) continue;
        if (q.wet ? d < q.depth[0] - 0.35 : d > 0.3 || (layer !== 'herbs' && d > (q.wade || -0.1))) continue; // however wild: no lily on the bank, no alder in the pond
        if (hash(i, j, sd + 4) >= q.cover * (q.clump ? clamp(1.2 + 2.2 * (fbm(x / q.patch, z / q.patch, s.seed + 211 + li) - (q.clump - 0.4)), 0.06, 1.5) : 1)) continue;
        if (d > -0.05 && layer === 'herbs' && opened(d, x, z, s)) continue; if (off(x, z, layer === 'trees' ? 1 : 0.2) || P.walks.length && nearWalk(P.walks, x, z, layer === 'trees' ? 1.6 : layer === 'shrubs' ? 1.3 : 0.7) || damNear(x, z, layer === 'herbs' ? 1.2 : 3) || (layer !== 'herbs' || !q.wet) && course(x, z)) continue;
        // which species: the mix's own weights, gathered into patches of one kind as the place gets wilder
        let tot = 0; const w = q.mix.map((m, a) => { const g = m[1] * lerp(1, Math.pow(clamp(0.5 + 0.9 * noise(x / q.patch + a * 19.3, z / q.patch - a * 7.7, s.seed + 307), 0.02, 1), 3) * 5, s.wild); tot += g; return g; }); let r = hash(i, j, sd + 5) * tot, a = 0; while (a < w.length - 1 && (r -= w[a]) > 0) a++;
        const m = q.mix[a]; found.push({ item: m[0], x: +x.toFixed(2), z: +z.toFixed(2), scale: +lerp(m[2], m[3], hash(i, j, sd + 6)).toFixed(2), yaw: +(hash(i, j, sd + 7) * TAU).toFixed(2), c1: hash(i, j, sd + 8), c2: hash(i, j, sd + 9), lean: id === 'drowned' ? 0.02 + 0.08 * hash(i, j, sd + 11) : 0, zone: id, float: id === 'lily', k: hash(i, j, sd + 10) });
      }
      // over the limit: thinned evenly, always the same plants first
      // (the woodland floor's ferns go before anything of the wetland)
      const keep = found.length > cap[layer] ? (found.sort((a, b) => (a.zone === 'floor') - (b.zone === 'floor') || a.k - b.k), found.slice(0, cap[layer])) : found; for (const t of keep) { delete t.k; counts[t.zone] = (counts[t.zone] || 0) + 1; items.push(t); }
    });
    const stick = (x, z, len, yaw, n, up) => items.push({ item: 'log', x: +x.toFixed(2), z: +z.toFixed(2), scale: +len.toFixed(2), yaw, c1: hash(n, 1, s.seed), c2: hash(n, 2, s.seed), lean: 0, up: +(up || 0).toFixed(2), zone: 'wood', float: false }); let n = 0;
    // the dam: a heap along the crest, and rows down its outer face, since a log lies level and the face is steep
    if (P.dam) P.dam.forEach((q, i) => { for (let a = 0; a < 3; a++) { const u = (hash(i, a, s.seed + 401) - 0.45) * 3; stick(q[0] + (hash(i, a, s.seed + 402) - 0.5), q[1] + u, 2 + 2.8 * hash(i, a, s.seed + 403), (hash(i, a, s.seed + 404) - 0.5) * 1.1 + (hash(i, a, s.seed + 405) < 0.25 ? 1.4 : 0), n++, 0.02 + 0.16 * hash(i, a, s.seed + 406)); }
      if (hash(i, 9, s.seed + 407) < 0.75) for (let a = 0; a < 3; a++) stick(q[0] + hash(i, a, s.seed + 408) - 0.5, q[1] + 1.5 + 1.5 * a + 1.2 * hash(i, a, s.seed + 409), 1.8 + 2.4 * hash(i, a, s.seed + 410), (hash(i, a, s.seed + 416) - 0.5) * 0.9, n++, 0.03 + 0.1 * hash(i, a, s.seed + 417)); });
    P.lodges.forEach((q, l) => { for (let i = 0; i < 130; i++) { const a = hash(i, l, s.seed + 411) * TAU, r = 0.2 + 3.5 * Math.sqrt(hash(i, l, s.seed + 412)); stick(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r, 1.8 + 2.4 * hash(i, l, s.seed + 413), a + Math.PI / 2 + (hash(i, l, s.seed + 414) - 0.5) * 1.6, n++, 0.03 + 0.24 * hash(i, l, s.seed + 415)); } });
    if (TEMPLATES[s.template].tide) for (let i = 0; i < 26; i++) { const x = (hash(i, 1, s.seed + 421) - 0.5) * size * 0.86, z = (84 + 22 * hash(i, 2, s.seed + 421)) * size / 250; if (P.region(x, z) && ground(x, z) > 0.3) stick(x, z, 1.5 + 5 * hash(i, 3, s.seed + 421), (hash(i, 4, s.seed + 421) - 0.5) * 1.2, n++, 0.05); } // driftwood
    counts.wood = n; return { items, counts, total: items.length, place: P };
  }

  /* ------------------------------------------------------------------------------------------------ the ground's cover, and the measures */
  /** What covers the ground at a depth: an index into COVERS (the land model's stands: a surface, and the grass that stands on it). */
  const COVERS = [
    { id: 'bed', label: 'Pond bed', cls: 'bog', tex: { mud: 0.45, peat: 0.55 }, grass: null },
    { id: 'mud', label: 'Drawn-down mud', cls: 'bog', tex: { mud: 0.85, peat: 0.15 }, grass: ['sedge', 0.12] },
    { id: 'sedge', label: 'Sedge', cls: 'meadow', tex: { peat: 0.5, field: 0.5 }, grass: ['sedge', 0.95] },
    { id: 'meadow', label: 'Wet meadow', cls: 'meadow', tex: { field: 0.85, peat: 0.15 }, grass: ['sedge', 0.75] },
    { id: 'edge', label: 'Shrub edge', cls: 'brush', tex: { brush: 0.6, floor: 0.4 }, grass: ['meadow', 0.4] },
    { id: 'wood', label: 'Woods', cls: 'forest', tex: { floor: 0.7, brush: 0.3 }, grass: ['meadow', 0.3] },
    { id: 'sticks', label: 'Beaver work', cls: 'harvest', tex: { slash: 0.6, mud: 0.4 }, grass: null }, // a dam's crest, a lodge
    { id: 'tussock', label: 'Tussock sedge', cls: 'meadow', tex: { field: 0.85, mud: 0.15 }, grass: ['sedge', 1] },
    { id: 'moss', label: 'Sphagnum lawn', cls: 'bog', tex: { peat: 0.8, field: 0.2 }, grass: ['sedge', 0.22] },
    { id: 'heath', label: 'Bog heath', cls: 'bog', tex: { peat: 0.45, heath: 0.55 }, grass: ['hair', 0.35] },
    { id: 'swamp', label: 'Swamp floor', cls: 'bog', tex: { leaf: 0.5, mud: 0.3, peat: 0.2 }, grass: ['sedge', 0.35] },
    { id: 'creek', label: 'Tidal mud', cls: 'bog', tex: { mud: 1 }, grass: null },
    { id: 'lowmarsh', label: 'Low marsh', cls: 'meadow', tex: { saltmarsh: 0.6, mud: 0.4 }, grass: ['meadow', 0.95] },
    { id: 'highmarsh', label: 'High marsh', cls: 'meadow', tex: { saltmarsh: 0.8, field: 0.2 }, grass: ['hair', 1] },
    { id: 'beach', label: 'Barrier beach', cls: 'barren', tex: { sand: 0.75, cobble: 0.25 }, grass: ['dune', 0.3] },
  ], CI = {}; COVERS.forEach((c, i) => { CI[c.id] = i; });
  /** Is a point on a lodge or on the dam? */
  const built = (P, x, z, m) => P.lodges.some((q) => Math.hypot(x - q[0], z - q[1]) < 4 + (m || 0)) || !!P.dam && P.dam.some((q) => Math.abs(q[0] - x) < 0.8 && z - q[1] > -2.2 - (m || 0) && z - q[1] < 5.5 + (m || 0));
  const coverAt = (d, y, x, z, s, P) => { const f = felt(d, x, z, s), t = s.template;
    if (t === 'salt') return P && P.region(x, z) === 'beach' && f < -0.3 ? CI.beach : d > 0.62 || d > 0.02 && opened(d, x, z, s) ? CI.creek : f > -0.02 ? CI.lowmarsh : f > -0.36 ? CI.highmarsh : f > -0.85 ? CI.meadow : f > -1.35 ? CI.edge : CI.wood;
    if (t === 'bog') return d > 0.02 ? CI.bed : f > -0.2 ? CI.moss : f > -1.1 ? CI.heath : f > -1.5 ? CI.edge : CI.wood;
    if (t === 'sedge' && d <= 0.02 && f > -0.34) return CI.tussock;
    if (t === 'swamp' && d <= 0.02 && f > -0.9) return CI.swamp;
    if (d > 0.02) return 0; if (y < -0.42 && s.water < -0.15) return 1; return f > -0.26 ? 2 : f > -0.72 ? 3 : f > -1.35 ? 4 : 5; };
  /** The cover as an n × n raster (row 0 at −z), each cell an index into COVERS. */
  function covers(s, n, size, ground, P, depth) {
    s = norm(s); P = P || place(s, size); ground = ground || P.h; depth = depth || size; const out = new Uint8Array(n * n), w = plantLevel(s);
    // on real ground: 255 where the land keeps its own cover
    if (s.site) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * size, z = ((j + 0.5) / n - 0.5) * depth, k = j * n + i; out[k] = 255; if (!P.reach(x, z, 0)) continue; const y = ground(x, z), d = P.level(x, z, w) - y; if (!spared(s, d)) out[k] = built(P, x, z, 0.4) ? 6 : coverAt(d, y, x, z, s, P); } return out; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * size, z = ((j + 0.5) / n - 0.5) * size, y = ground(x, z); out[j * n + i] = built(P, x, z, 0.4) ? 6 : coverAt(P.level(x, z, w) - y, y, x, z, s, P); }
    return out;
  }
  /** Measures in true metres, for the panel (and for designs, later): { waterM2, openM2, deepest, bands: { bed, sedge, … m² } }. */
  function measure(s, size, ground, P) {
    s = norm(s); P = P || place(s, size); ground = ground || P.h; const on = s.site, span = on ? on.r * 2 : size, step = Math.min(1.5, span / 60), n = Math.floor(span / step), a = step * step, out = { waterM2: 0, openM2: 0, volumeM3: 0, deepest: 0, bands: {}, spill: false }, w = plantLevel(s);
    if (on) out.spill = pools(P, size, ground).some((q) => q.spill);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (on ? on.x : 0) + (i + 0.5) * step - span / 2, z = (on ? on.z : 0) + (j + 0.5) * step - span / 2; if (on && !P.reach(x, z, 0)) continue; const y = ground(x, z), d = P.level(x, z, s.water) - y, c = COVERS[built(P, x, z, 0) ? 6 : coverAt(P.level(x, z, w) - y, y, x, z, s, P)].id; if (spared(s, P.level(x, z, w) - y)) continue; out.bands[c] = (out.bands[c] || 0) + a;
      if (d > 0 && P.level(x, z, s.water) === s.water) { out.waterM2 += a; out.volumeM3 += d * a; if (d > out.deepest) out.deepest = d; if (d > 0.8 || opened(d, x, z, s)) out.openM2 += a; } }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------ the season, and the years */
  const WINTER = { lib_ilex_verticillata_a: 'lib_ilex_verticillata_winter', lib_ilex_verticillata_b: 'lib_ilex_verticillata_winter', lib_cornus_sericea_a: 'lib_cornus_sericea_winter', lib_cornus_sericea_b: 'lib_cornus_sericea_winter' };
  const EVER = /^(spruce|fir|bspruce|hemlock|pine|snag|log|deck|rock|lib_(wet_(laurel|crowberry|sphagnum)|bog_|chamaedaphne|rhododendron|ilex_verticillata_winter|cornus_sericea_winter|moss|rock|boulder))/;
  /** One planned plant in a season: { item, scale } to draw, or null where it has died back. */
  function seasonal(t, season) {
    if (!season || season === 'summer') return t; const fern = /fern|osmunda/.test(t.item), lily = t.item.startsWith('lib_nuphar');
    if (season === 'winter') return fern || lily ? null : { ...t, item: WINTER[t.item] || t.item, scale: /^lib_(cattail|schoeno|scirpus|carex|juncus|calama|wet_tussock|wet_cotton|grass)/.test(t.item) ? t.scale * 0.72 : t.scale };
    if (season === 'spring') return lily && t.c1 > 0.45 ? null : fern || /^lib_(cattail|schoeno|scirpus|carex|juncus|calama|wet_tussock|grass)/.test(t.item) ? { ...t, scale: t.scale * 0.7 } : t;
    return lily && t.c1 > 0.6 ? null : t;
  }
  /** How a kind of plant is coloured in a season: { sere: [r, g, b, amount] (toward the colour of dead leaves), bare: no leaves }. */
  function seasonLook(item, season) {
    if (!season || season === 'summer' || EVER.test(item)) return null; const tree = !item.startsWith('lib_') && !/fern/.test(item);
    if (season === 'winter') return tree || /^lib_(alnus)/.test(item) ? { bare: 1, sere: [0, 0, 0, 0] } : { bare: 0, sere: /viburnum|myrica/.test(item) ? [0.3, 0.2, 0.13, 0.85] : [0.6, 0.5, 0.31, 0.85] };
    if (tree) return null; // the forest's own species turn with Studio's season
    if (season === 'autumn') return { bare: 0, sere: /ilex|cornus/.test(item) ? [0.42, 0.14, 0.12, 0.7] : /viburnum|myrica/.test(item) ? [0.5, 0.26, 0.12, 0.7] : /osmunda|fern/.test(item) ? [0.62, 0.4, 0.14, 0.75] : /nuphar/.test(item) ? [0.45, 0.4, 0.12, 0.5] : [0.62, 0.5, 0.24, 0.6] };
    return { bare: 0, sere: /^lib_(cattail|schoeno|scirpus|carex|juncus|calama|wet_tussock|grass)/.test(item) ? [0.42, 0.52, 0.2, 0.45] : [0, 0, 0, 0] };
  }
  /** A planned plant so many years after planting (0: full grown): its size, or null where the stand has not filled in. What stood there before is not planted. */
  function grown(t, year) {
    if (!year || t.zone === 'upland' || t.zone === 'bogwood' || t.zone === 'floor' || t.zone === 'drowned' || t.zone === 'wood') return t; const i = year <= 1 ? 0 : year <= 5 ? 1 : 2, kind = TREES.has(t.zone) ? 2 : SHRUBS.has(t.zone) ? 1 : 0;
    if (kind === 0 && t.c2 > [0.5, 0.92, 1.01][i]) return null; const k = [[0.62, 1, 1], [0.3, 0.7, 1], [0.13, 0.32, 0.8]][kind][i]; return k === 1 ? t : { ...t, scale: +(t.scale * k).toFixed(3) };
  }
  const TREES = new Set(['swampwood', 'swampmaple', 'bogtree']), SHRUBS = new Set(['thicket', 'alderswamp', 'bogscrub']);

  /* ------------------------------------------------------------------------------------------------ the figures: areas, planting, a section */
  const GAP = { herbs: 0.6, shrubs: 2, trees: 4 }, GAP_ZONE = { lily: 1.5, sedge: 0.5, sedgefield: 0.5, bogmoss: 0.4, bogheath: 0.7, swampfloor: 0.9 }, NOT_PLANTED = new Set(['floor', 'upland', 'bogwood', 'drowned']);
  /**
   * The planting list: for each zone its area, and for each species in it how many plants on centres of so many metres. The zones are the
   * ones drawn (so they follow the water, the wildness and the gaps), but the count is by area, not by how many are drawn.
   * → { zones: [{ zone, name, layer, areaM2, gap, plants }], rows: [{ zone, name, plant, common, latin, layer, gap, share, count, size }], total }
   */
  function planting(s, o) {
    s = norm(s); o = o || {}; const size = num(o.size, 250), P = o.place || place(s, size), ground = o.ground || P.h, T = TEMPLATES[s.template], on = s.site, span = on ? on.r * 2 : size, step = Math.max(0.75, span / 200), n = Math.floor(span / step), w = plantLevel(s), A = {}, zones = [], rows = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (on ? on.x : 0) + (i + 0.5) * step - span / 2, z = (on ? on.z : 0) + (j + 0.5) * step - span / 2; if (on && !P.reach(x, z, 0)) continue; const d = P.level(x, z, w) - ground(x, z), f = felt(d, x, z, s), region = P.region(x, z); if (spared(s, d) || built(P, x, z, 0.4) || s.off.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2]) || P.walks.length && nearWalk(P.walks, x, z, 0.4)) continue;
      for (const layer of ['herbs', 'shrubs', 'trees']) { const id = zoneAt(T[layer], f, region); if (!id || NOT_PLANTED.has(id)) continue; const q = Z[id]; if (q.wet ? d < q.depth[0] - 0.35 : d > 0.3 || (layer !== 'herbs' && d > (q.wade || -0.1))) continue; if (d > -0.05 && layer === 'herbs' && opened(d, x, z, s)) continue; const k = layer + ':' + id; A[k] = (A[k] || 0) + step * step; } }
    for (const layer of ['herbs', 'shrubs', 'trees']) for (const id of T[layer]) { const a = A[layer + ':' + id]; if (!(a >= 1)) continue; const q = Z[id], gap = s.gaps && s.gaps[layer] || (layer === 'herbs' && GAP_ZONE[id]) || GAP[layer], all = q.mix.reduce((t, m) => t + m[1], 0), fill = layer === 'herbs' ? 1 : q.cover, by = {}; let sum = 0;
      for (const m of q.mix) { const k = plantOf(m), b = by[k] || (by[k] = { share: 0, lo: m[2], hi: m[3] }); b.share += m[1] / all; b.lo = Math.min(b.lo, m[2]); b.hi = Math.max(b.hi, m[3]); }
      for (const k in by) { const N = NAMES[k] || [k, ''], c = Math.round(a * fill * by[k].share / (gap * gap)); if (!c) continue; sum += c; rows.push({ zone: id, name: q.name, plant: k, common: N[0], latin: N[1], layer, gap, share: by[k].share, count: c, size: [by[k].lo, by[k].hi] }); }
      zones.push({ zone: id, name: q.name, layer, areaM2: a, gap, fill, plants: sum }); }
    return { zones, rows, total: rows.reduce((t, r) => t + r.count, 0) };
  }
  /** The section line: the one drawn, or one through the middle of the place. */
  function cutLine(s, size, P) { s = norm(s); if (s.cut) return s.cut; if (s.site) { const q = s.site; return [[+(q.x - q.r).toFixed(2), q.z], [+(q.x + q.r).toFixed(2), q.z]]; } P = P || place(s, size); const half = num(size, 250) / 2 - 4, z = P.pond[1]; return [[-half * 0.8, z], [half * 0.8, z]]; }
  /** The ground, the ground before, the water and the plant zone along the section: [{ d, x, z, ground, was, water, zone }], heights from the usual level. */
  function section(s, o) {
    s = norm(s); o = o || {}; const size = num(o.size, 250), P = o.place || place(s, size), ground = o.ground || P.h, T = TEMPLATES[s.template], [a, b] = cutLine(s, size, P), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = clamp(Math.round(L / 0.5), 20, 600), w = plantLevel(s), out = [];
    for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t), y = ground(x, z), lv = P.level(x, z, s.water), d = P.level(x, z, w) - y, inside = !s.site || P.reach(x, z, 0) && !spared(s, d); out.push({ d: +(L * t).toFixed(2), x: +x.toFixed(2), z: +z.toFixed(2), ground: +y.toFixed(3), was: o.before ? +o.before(x, z).toFixed(3) : null, water: lv > y && (!s.site || P.reach(x, z, 0)) ? +lv.toFixed(3) : null, zone: inside ? zoneAt(T.herbs, d, P.region(x, z)) : null }); }
    return out;
  }
  const ZONE_INK = { lily: '#4f9fc4', bulrush: '#3f8f8a', cattail: '#8a6a34', sedge: '#a9b24a', pondsedge: '#a9b24a', meadow: '#7fb35a', floor: '#4d7a4a', flark: '#4f9fc4', bogmoss: '#c0604a', bogheath: '#9a6fa8', sedgefield: '#a9b24a', swampfloor: '#6c9a4e', cordgrass: '#5fae7a', salthay: '#c2b45a', saltedge: '#7fb35a', dune: '#d8bf86' };
  /** The section as an SVG drawing. rows: section(); o: { width, height, datum (added to the heights shown), title }. */
  function sectionSvg(rows, o) {
    o = o || {}; const W = num(o.width, 760), H = num(o.height, 300), m = { l: 58, r: 16, t: 40, b: 78 }, D = num(o.datum, 0), L = rows[rows.length - 1].d || 1, esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); let lo = Infinity, hi = -Infinity; for (const r of rows) for (const v of [r.ground, r.was, r.water]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const pad = Math.max(0.25, (hi - lo) * 0.1); lo -= pad; hi += pad; const X = (d) => m.l + d / L * (W - m.l - m.r), Y = (v) => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b), nice = (span, n) => { const e = Math.pow(10, Math.floor(Math.log10(span / n))), f = span / n / e; return e * (f > 5 ? 10 : f > 2 ? 5 : f > 1 ? 2 : 1); }, f1 = (v) => v.toFixed(1), base = H - m.b, out = [];
    const line = (k) => { let p = '', pen = false; for (const r of rows) { if (r[k] == null) { pen = false; continue; } p += (pen ? 'L' : 'M') + f1(X(r.d)) + ' ' + f1(Y(r[k])); pen = true; } return p; };
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="DM Sans, Arial, sans-serif" font-size="12" role="img" aria-label="${esc(o.title || 'Section')}"><rect width="${W}" height="${H}" fill="#fbfcfa"/><text x="${m.l}" y="20" font-size="14" font-weight="600" fill="#17302a">${esc(o.title || 'Section')}</text>`);
    const vs = nice(hi - lo, 5), hs = nice(L, 7); for (let v = Math.ceil((lo + D) / vs) * vs; v <= hi + D + 1e-9; v += vs) out.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${f1(Y(v - D))}" y2="${f1(Y(v - D))}" stroke="#dfe6e1"/><text x="${m.l - 7}" y="${f1(Y(v - D) + 4)}" text-anchor="end" fill="#4a5f58">${(Math.abs(v) < 1e-9 ? 0 : v).toFixed(vs < 0.1 ? 2 : vs < 1 ? 1 : 0)} m</text>`);
    for (let i = 0; i < rows.length;) { if (rows[i].water == null) { i++; continue; } let j = i; while (j + 1 < rows.length && rows[j + 1].water != null) j++; let p = `M${f1(X(rows[i].d))} ${f1(Y(rows[i].water))}L${f1(X(rows[j].d))} ${f1(Y(rows[j].water))}`; for (let q = j; q >= i; q--) p += `L${f1(X(rows[q].d))} ${f1(Y(rows[q].ground))}`; out.push(`<path d="${p}Z" fill="#a9d6e8"/>`); i = j + 1; }
    out.push(`<path d="${line('ground')}L${f1(X(L))} ${base}L${m.l} ${base}Z" fill="#cdb893"/>`); const cut = rows.some((r) => r.was != null && Math.abs(r.was - r.ground) > 0.03); if (cut) out.push(`<path d="${line('was')}" fill="none" stroke="#8b3f2f" stroke-width="1.4" stroke-dasharray="6 4"/>`); out.push(`<path d="${line('ground')}" fill="none" stroke="#3d2f1c" stroke-width="2"/><path d="${line('water')}" fill="none" stroke="#2279a0" stroke-width="1.6"/>`);
    for (let i = 0; i < rows.length;) { const z = rows[i].zone; let j = i; while (j + 1 < rows.length && rows[j + 1].zone === z) j++; if (z) { const a = X(rows[i].d), b = X(rows[Math.min(rows.length - 1, j + 1)].d), nm = Z[z].name; out.push(`<rect x="${f1(a)}" y="${base + 5}" width="${f1(Math.max(0.6, b - a))}" height="12" fill="${ZONE_INK[z] || '#888'}"><title>${esc(nm)}</title></rect>`); } i = j + 1; }
    for (let v = 0; v <= L + 1e-9; v += hs) out.push(`<text x="${f1(X(v))}" y="${base + 31}" text-anchor="middle" fill="#4a5f58">${+v.toFixed(1)} m</text>`);
    let kx = m.l, ky = base + 50; const key = (ink, label, dash) => { const w = 24 + label.length * 7.2; if (kx + w > W - m.r) { kx = m.l; ky += 17; } out.push(dash ? `<line x1="${kx}" x2="${kx + 14}" y1="${ky - 4}" y2="${ky - 4}" stroke="${ink}" stroke-width="2" ${dash === 2 ? 'stroke-dasharray="5 3"' : ''}/>` : `<rect x="${kx}" y="${ky - 9}" width="12" height="10" fill="${ink}"/>`, `<text x="${kx + 18}" y="${ky}" fill="#2b3f38">${esc(label)}</text>`); kx += w; };
    for (const z of [...new Set(rows.map((r) => r.zone).filter(Boolean))]) key(ZONE_INK[z] || '#888', Z[z].name); if (cut) { key('#3d2f1c', 'Ground as designed', 1); key('#8b3f2f', 'Ground now', 2); }
    const ve = ((H - m.t - m.b) / (hi - lo)) / ((W - m.l - m.r) / L); out.push(`<text x="${W - m.r}" y="20" text-anchor="end" fill="#4a5f58">Heights drawn ${ve < 1.05 ? 'true to scale' : ve.toFixed(ve < 10 ? 1 : 0) + ' times'}</text></svg>`); return out.join('');
  }
  const csv = (rows) => rows.map((r) => r.map((v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n') + '\r\n';
  const waterText = (w) => (Math.abs(w) < 0.005 ? 'Usual level' : `${Math.round(Math.abs(w) * 100)} cm ${w > 0 ? 'higher' : 'lower'}`);
  const area = (m2) => (m2 >= 10000 ? (m2 / 10000).toFixed(2) + ' ha' : (Math.round(m2 / 10) * 10).toLocaleString('en') + ' m²');
  /** A new seed, not the one given. */
  const reseed = (seed, rand) => { let v; do v = 1 + Math.floor((rand ? rand() : Math.random()) * 999983); while (v === seed); return v; };
  const isWetland = (p) => !!(p && p.meta && typeof p.meta === 'object' && p.meta.wetland);
  return { ZONES: Z, TEMPLATES, DETAIL, COVERS, SPACE, norm, place, op, evaluate, withOp, land, plan, covers, measure, waterText, area, reseed, isWetland, felt, opened, zoneAt, SEASONS, YEARS, SITE_R, NAMES, plantOf, plantLevel, waterRange, spared, siteLevel, unland, pools, deckLine, nearWalk, DECK_W, seasonal, seasonLook, grown, planting, cutLine, section, sectionSvg, csv };
});

// The ground's operation is known wherever a project can be opened, or a wetland's basin would be missing from it.
if (typeof window !== 'undefined' && window.HRDEMSculpt && window.HRDEMSculpt.register && window.OzoneWetlandCore) window.HRDEMSculpt.register('wetland', { kind: 'polygon', label: 'Wetland basin', evaluate: window.OzoneWetlandCore.evaluate, ownSinks: true });

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneWetlandCore && window.OzoneShell && !document.documentElement.dataset.kiosk && !window.OZONE_GAME) (function () {
  'use strict';
  const C = window.OzoneWetlandCore, SH = window.OzoneShell, SO = () => window.OzoneScene || null, SE = () => window.OzoneSceneEditor || null, PJ = () => window.Project || null, EW = () => window.Earthworks || null, TE = () => window.TerrainExplorer || {};
  const $ = (id) => document.getElementById(id), toast = (m) => (typeof showToast === 'function' ? showToast(m) : console.log(m));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  function el(tag, attrs, ...kids) { const n = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v; else if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) n.append(c); return n; }
  const I = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 18}" height="${n || 18}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/>',
    orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/>', walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M12 8l-2 6 4 3v5M10 14l-3 7M12 9l5 3"/>', save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>', tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', places: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>', chev: '<path d="M6 9l6 6 6-6"/>' };
  const W = { on: false, want: null, set: null, key: '', plan: null, place: null, cover: null, coverSig: '', touchAt: 0, tool: 'look', hand: 0, hist: [], redo: [], pending: null, earthRev: -1, land: null, landSrc: null, landSig: '', timers: {}, detail: lsGet('ozone.wetland.detail') || (matchMedia('(pointer:coarse)').matches ? 'light' : 'full'), shut: false };
  // Put down by hand: an asset of the Scene Designer (sceneobjects.js), or a lodge, which is part of the ground.
  const HAND = [{ name: 'Cattails', asset: 'lib:cattail_cards' }, { name: 'Tussock sedge', asset: 'lib:wet_tussock' }, { name: 'Bulrush', asset: 'lib:schoenoplectus_tabernaemontani_a' }, { name: 'Pond-lily', asset: 'lib:nuphar_variegata_a' }, { name: 'Alder', asset: 'alder' }, { name: 'Tamarack', asset: 'tree:tamarack' },
    { name: 'Dead tree', asset: 'snag' }, { name: 'Fallen log', asset: 'log' }, { name: 'Boulder', asset: 'rock' }, { name: 'Beaver lodge', lodge: true }];
  const GROW = [[0, 'Full grown'], [1, '1 year'], [5, '5 years'], [20, '20 years']], SEASON = [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
  const LIGHTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['golden', 'Golden'], ['overcast', 'Overcast'], ['fog', 'Mist'], ['blue', 'Dusk']];

  /* ---------------------------------------------------------------- the settings, kept with the project */
  const project = () => { const P = PJ(); return P && P.current ? P.current() : null; };
  const site = () => (W.set && W.set.site) || null; // laid on real ground (LiDAR, or any Studio terrain)
  const siteSize = () => (typeof S !== 'undefined' ? Math.min(S.width, S.depth) : 250);
  const sea = () => { if (site()) return site().y; const E = EW(), st = E && E.state; return st && st.source && st.source.length ? st.source[st.source.length >> 1] : 20; }; // an empty site is flat: any cell is its height
  const ground = () => { const y = sea(); return typeof rawHeightAt === 'function' ? (x, z) => rawHeightAt(x, z) - y : undefined; };
  /** The ground as it was before the wetland (the terrain's own heights, absolute). */
  const before = (x, z) => { const E = EW(), G = E && E.state && E.state.G, v = E && E.state && E.state.source; if (!G || !v) return rawHeightAt(x, z); const a = Math.min(G.w - 1.001, Math.max(0, x / G.cx + (G.w - 1) / 2)), b = Math.min(G.h - 1.001, Math.max(0, z / G.cz + (G.h - 1) / 2)), i = a | 0, j = b | 0, u = a - i, t = b - j, k = j * G.w + i; return (v[k] * (1 - u) + v[k + 1] * u) * (1 - t) + (v[k + G.w] * (1 - u) + v[k + G.w + 1] * u) * t; };
  function store() { const p = project(), P = PJ(); if (!p || !W.set) return; const q = site(), L = q ? C.place(W.set, siteSize()) : null, y = sea(); p.meta = { ...(p.meta || {}), wetland: W.set, land: C.land(W.set, siteSize(), y, p.meta && p.meta.land, q ? (x, z) => L.grade(x, z, before(x, z) - y) : undefined) }; if (!q && !p.meta.editor) p.meta.editor = 'wetland'; P.touch(true); } // quietly: a project's change event empties the scene objects' undo (sceneobjects.js)

  /* ---------------------------------------------------------------- what follows from them: ground, water, plants, cover */
  /** Work the wetland out again. what: { ground, water, plants }; the ground's cover and grass follow when the hand rests. */
  function rework(what) {
    if (!W.set) return; const size = siteSize(); W.place = C.place(W.set, size);
    if (what.ground) { const E = EW(); if (E && E.setOps) { const now = E.state.ops, next = C.withOp(now, C.op(W.set, S.width, S.depth, E.state.G ? Math.max(E.state.G.cx, E.state.G.cz) : 1)), own = (l) => { const o = l.find((q) => q.type === 'wetland'); return o ? JSON.stringify(o.params) : ''; }; if (own(next) !== own(now)) E.setOps(next); W.earthRev = E.state.rev; } }
    if (what.water || what.ground) { clearTimeout(W.timers.water); W.timers.water = setTimeout(() => { if (typeof waterSurfaceChanged === 'function') waterSurfaceChanged(); lay(); }, what.ground ? 120 : 40); }
    clearTimeout(W.timers.plan); W.timers.plan = setTimeout(grow, what.ground ? 160 : 60);
    clearTimeout(W.timers.cover); W.timers.cover = setTimeout(dress, what.ground ? 700 : 450);
  }
  function grow() { if (!W.set) return; const t0 = performance.now(); const g = ground(); W.plan = C.plan(W.set, { size: siteSize(), ground: g, detail: W.detail, place: W.place }); W.decks = W.place.walks.map((l) => ({ l, y: C.deckLine(l, (x, z) => Math.max(g(x, z), W.place.level(x, z, Math.max(0, W.set.water))), -1e9) })); W.ms = performance.now() - t0; lay(); renderStats(); }
  function lay() { if (typeof applyPlaced === 'function' && typeof forestGroups !== 'undefined') { try { applyPlaced(); S.forestRev = (S.forestRev || 0) + 1; } catch (e) { console.warn('[wetland] plants', e); } } }
  /** The surface under the plants: the land model's stands, and through them the grass (grass.js standGrass). */
  function dress() { W.landSig = ''; if (typeof paintCompose === 'function') { try { paintCompose(); } catch (e) { console.warn('[wetland] cover', e); } } if (W.set) { W.measure = C.measure(W.set, siteSize(), ground(), W.place); renderStats(); renderSite(); } clearing(); }
  /* The trees and shrubs that stood where a wetland is laid on real ground: they are left out while it is there. The forest is grown again only when what it leaves out changes. */
  window.wetlandClears = (x, z) => { const q = site(); return !!(q && W.place && W.place.reach && W.place.reach(x, z, 0) && !C.spared(W.set, Math.max(0, W.set.water) + q.y - rawHeightAt(x, z))); };
  function clearing() { const q = site(), sig = q ? JSON.stringify([q, W.set.template, W.set.seed, Math.round(Math.max(0, W.set.water) * 5)]) : ''; if (sig === W.clearSig) return; W.clearSig = sig; clearTimeout(W.timers.clear); W.timers.clear = setTimeout(() => { try { if (typeof buildForest === 'function') buildForest(); if (window.VegApp && VegApp.invalidate) VegApp.invalidate(); if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; lay(); } catch (e) { console.warn('[wetland] clearing', e); } }, 500); }

  /* ---------------------------------------------------------------- the season: how the plants, the ground and the water look */
  const evergreen = {}; const leafless = (sp) => { if (sp in evergreen) return !evergreen[sp]; let on = false; try { const m = window.VegTrees && VegTrees.TREE_PRESETS && VegTrees.TREE_PRESETS[sp]; on = m ? m.type === 'conifer' && !m.deciduous : false; } catch (e) { /* taken as leafless */ } evergreen[sp] = on; return !on; };
  /** Studio's own season is what its trees are drawn in: the scene's is set there while it is open, and the one that was there put back after it. */
  function studioSeason(to) { const sel = $('vegSeason'), V = window.VegApp && VegApp.state && VegApp.state.settings; if (!sel || !V) return; const kept = lsGet('ozone.wetland.season'), set = (v) => { if (V.season !== v) { sel.value = v; sel.dispatchEvent(new Event('change')); } };
    if (to) { if (!kept) lsSet('ozone.wetland.season', V.season || 'summer'); set(to); } else if (kept) { try { localStorage.removeItem('ozone.wetland.season'); } catch (e) { /* asked again next time */ } set(kept); } }
  // its ground has ridges and pools of its own: the painted pattern of a peatland (bogs.js) is left off there
  function ownBog() { const q = site(); window.wetlandBog = W.set && !['marsh', 'pond'].includes(W.set.template) ? (q ? [q.x, q.z, q.r] : [0, 0, 1e5]) : null; }
  function season() { ownBog(); const s = W.set && W.set.season, look = {}; studioSeason(s ? (s === 'winter' ? 'autumn' : s) : null);
    window.wetlandLook = s ? { snow: s === 'winter' ? 0.92 : 0, grass: s === 'winter' ? 0.9 : null, of: (name, veg) => { const k = veg || name; if (k in look) return look[k]; const tree = veg || name.startsWith('pv:'); return (look[k] = tree ? (s === 'winter' && leafless(veg ? veg.species || veg : '') ? { bare: 1, sere: [0, 0, 0, 0] } : null) : C.seasonLook(name, s)); } } : null; if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; }

  /* ---------------------------------------------------------------- boardwalks */
  // app.js updateCameraToGround asks how high the deck is here: a walker stands on it.
  window.wetlandDeckAt = function (x, z) { if (!W.set || !W.decks) return null; for (const { l, y } of W.decks) for (let i = 0; i < l.length; i++) if (Math.hypot(l[i].x - x, l[i].z - z) < 0.95) { const c = (x - l[i].x) * Math.cos(l[i].yaw) + (z - l[i].z) * Math.sin(l[i].yaw), n = Math.min(l.length - 1, i + 1); return S.min + (sea() + y[i] + (y[n] - y[i]) * Math.min(1, Math.max(0, c)) - S.min) * (S.ve || 1); } return null; };
  function layDecks(add) { const y0 = sea(), ve = S.ve || 1; for (const { l, y } of W.decks || []) for (let i = 0; i < l.length; i++) add('deck', l[i].x, S.min + (y0 + y[i] - S.min) * ve, l[i].z, 1, l[i].yaw, (2 * ((i * 977) % 3900) + (i % 2) + 0.3) / 7919, 1.0226, 0); }
  // paint.js paintCompose asks for the land under the paint: the wetland's cover, where the project is one.
  window.wetlandLand = function (base) {
    if (!W.set || typeof HRDEMGis === 'undefined' || !W.place || site() && base && base.n !== PAINT.n) return base; const n = PAINT.n, on = site(), sig = JSON.stringify([W.set, W.earthRev]); if (W.landSig === sig && W.land && W.landSrc === base) return W.land;
    const L = HRDEMGis.buildLand({}, { n, width: S.width, depth: S.depth, lat: S.origin[0], lon: S.origin[1] }), G = window.HRDEMGrass, cells = C.covers(W.set, n, on ? S.width : siteSize(), ground(), W.place, on ? S.depth : 0), w = S.width, d = S.depth;
    // no trees, shrubs or herbs of the forest's own: the plan places those
    const stands = C.COVERS.map((c) => ({ wetland: c.id, cls: c.cls, label: 'Wetland · ' + c.label, codes: '', comp: null, kind: null, wet: false, color: [0.4, 0.6, 0.5], plants: null, tex: c.tex, crown: null, height: null, grass: c.grass && G ? { type: G.KEYS.indexOf(c.grass[0]), density: c.grass[1] } : null, f: { canopy: 0, understorey: 0, ground: 0 } }));
    if (on) { const under = base || L, off = under.stands.length, stand = Int32Array.from(under.stand), wet = Uint8Array.from(under.wet), all = under.stands.concat(stands); for (let k = 0; k < n * n; k++) if (cells[k] !== 255) { stand[k] = off + cells[k]; wet[k] = 0; }
      const at = (x, z) => { const i = Math.floor((x + w / 2) / w * n), j = Math.floor((z + d / 2) / d * n); if (i < 0 || j < 0 || i >= n || j >= n) return null; const k = j * n + i, q = stand[k]; return { stand: q >= 0 ? all[q] : null, wet: wet[k] / 255, road: under.road[k] / 255, hard: under.hard[k] / 255, built: under.built[k] / 255 }; };
      W.landSig = sig; W.landSrc = base; return (W.land = Object.assign({}, under, { stand, wet, stands: all, at, wetland: true })); }
    const stand = Int32Array.from(cells), at = (x, z) => { const i = Math.floor((x + w / 2) / w * n), j = Math.floor((z + d / 2) / d * n); return i < 0 || j < 0 || i >= n || j >= n ? null : { stand: stands[stand[j * n + i]], wet: 0, road: 0, hard: 0, built: 0 }; };
    W.landSig = sig; W.landSrc = base; return (W.land = Object.assign({}, L, { stand, stands, at, share: {}, wetland: true }));
  };
  const grown = C.grown;
  // app.js placedLists asks for the automatic plants: add(item, x, y, z, scale, yaw, c1, c2, lean).
  window.wetlandLayer = function (add) {
    if (!W.set || !W.plan || typeof heightAt !== 'function') return; const y0 = sea(), ve = S.ve || 1, year = W.set.year || 0, when = W.set.season; layDecks(add);
    for (const t0 of W.plan.items) { const t1 = grown(t0, year), t = t1 && C.seasonal(t1, when); if (!t) continue; let y = heightAt(t.x, t.z); if (t.float) y += Math.max(0, (W.place.level(t.x, t.z, W.set.water) + y0 - rawHeightAt(t.x, t.z)) * ve); else y += t.up || -0.03; add(t.item, t.x, y, t.z, t.scale, t.yaw, t.c1, t.c2, t.lean); }
  };
  /** The project open now: its wetland, or none. */
  function load() {
    const p = project(), s = C.isWetland(p) ? C.norm(p.meta.wetland) : null, had = !!W.set; W.hist.length = W.redo.length = 0; W.set = s; W.plan = null; W.decks = null; W.place = null; W.landSig = ''; W.draft = null; season();
    if (s) { rework({ ground: true, water: true, plants: true }); renderAll(); } else if (had) { dress(); lay(); renderSite(); }
  }

  /* ---------------------------------------------------------------- a change, and its undo (with the scene objects' own) */
  const soSteps = () => { const so = SO(); return so && so.history ? so.history().undo : 0; };
  /** Change the settings. live: a slider still in the hand (its step is written when it is let go). */
  function change(o, label, live) {
    if (!W.set) return; if (!W.pending) W.pending = { set: W.set, so: soSteps() }; const was = W.set; W.set = C.norm({ ...W.set, ...o });
    const g = ['template', 'seed', 'lodges', 'site'].some((k) => JSON.stringify(was[k]) !== JSON.stringify(W.set[k])), w = was.water !== W.set.water, only = (k) => Object.keys({ ...was, ...W.set }).every((q) => q === k || JSON.stringify(was[q]) === JSON.stringify(W.set[q]));
    if (was.season !== W.set.season) season(); else ownBog(); store(); if (only('season') || only('year')) lay(); else if (!only('cut') && !only('gaps')) rework({ ground: g, water: g || w, plants: true });
    if (!live) { const pre = W.pending; W.pending = null; if (JSON.stringify(pre.set) !== JSON.stringify(W.set)) { W.hist.push({ ...pre, label }); if (W.hist.length > 80) W.hist.shift(); W.redo.length = 0; } } renderAll();
  }
  function swap(to) { const g = ['template', 'seed', 'lodges', 'site'].some((k) => JSON.stringify(to[k]) !== JSON.stringify(W.set[k])); W.set = to; W.draft = null; season(); store(); rework({ ground: g, water: true, plants: true }); renderAll(); }
  // The newest of the two histories goes first: an object placed since the last change here is undone by the Scene Designer.
  function undo() { const so = SO(), h = W.hist[W.hist.length - 1]; for (const q of W.hist) q.so = Math.min(q.so, soSteps()); /* its history is emptied with the terrain */ if (so && soSteps() > (h ? h.so : 0)) { so.undo(); return renderAll(); } if (!h) return toast('Nothing to undo'); W.hist.pop(); W.redo.push({ set: W.set, so: soSteps(), label: h.label }); swap(h.set); toast('Undone: ' + h.label); }
  function redo() { const so = SO(), h = W.redo[W.redo.length - 1]; if (h && soSteps() >= h.so) { W.redo.pop(); W.hist.push({ set: W.set, so: soSteps(), label: h.label }); swap(h.set); return toast('Redone: ' + h.label); } if (so && so.canRedo && so.canRedo()) { so.redo(); return renderAll(); } toast('Nothing to redo'); }

  /* ---------------------------------------------------------------- the frame */
  const btn = (act, ic, label, title) => el('button', { type: 'button', class: 'ozwl-tb', 'data-act': act, title, 'aria-label': label, html: I(IC[ic], 18) + `<span>${label}</span>` });
  const root = el('div', { id: 'ozWetland', class: 'ozwl', hidden: true, role: 'application', 'aria-label': 'Wetland Scene' });
  const top = el('header', { class: 'ozwl-top' }, el('button', { type: 'button', class: 'ozwl-tb', 'data-act': 'home', title: 'OZONE Landscape Home (the scene is kept)', 'aria-label': 'Home', html: I(IC.home, 18) }),
    el('div', { class: 'ozwl-title' }, el('small', { text: 'WETLAND SCENE' }), el('input', { type: 'text', maxlength: '80', 'aria-label': 'Scene name', spellcheck: 'false', onchange: (e) => { const P = PJ(), p = project(), n = e.target.value.trim(); if (p && n) { if (P.rename) P.rename(n); else { p.name = n; P.touch(); } } e.target.blur(); } })),
    el('div', { class: 'ozwl-acts' }, btn('undo', 'undo', 'Undo', 'Undo (Ctrl+Z)'), btn('redo', 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)'), btn('orbit', 'orbit', 'Orbit', 'Look round the scene'), btn('walk', 'walk', 'Walk', 'Walk on the terrain: drag to look, the pad or W A S D to move'), btn('places', 'places', 'Places', 'Start another wetland'), btn('save', 'save', 'Save', 'Save now (it is also saved as it changes)'), btn('tune', 'tune', 'Scene Editor', 'Open this scene in the Scene Editor: every asset, the terrain brushes, and more')));
  const slider = (k, name, lo, hi, about) => el('label', { class: 'ozwl-slide', 'data-k': k }, el('span', { class: 'ozwl-lab' }, el('b', { text: name }), el('output', {})), el('input', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': name, oninput: (e) => slid(k, +e.target.value, true), onchange: (e) => slid(k, +e.target.value, false) }), el('span', { class: 'ozwl-ends', 'aria-hidden': 'true' }, el('i', { text: lo }), el('i', { text: hi })), about ? el('small', { text: about }) : null);
  const panel = el('aside', { class: 'ozwl-panel', 'aria-label': 'The wetland' }, el('button', { type: 'button', class: 'ozwl-grab', 'data-act': 'fold', 'aria-label': 'Fold the panel', title: 'Fold the panel', html: I(IC.chev, 16) }),
    el('div', { class: 'ozwl-scroll' }, el('div', { class: 'ozwl-head' }, el('h2', {}), el('p', {})),
      el('section', { class: 'ozwl-site', hidden: true }), slider('water', 'Water', 'Low', 'High'), slider('wild', 'Wildness', 'Neat', 'Wild'), slider('open', 'Openness', 'Dense', 'Open water'),
      el('button', { type: 'button', class: 'ozwl-shuffle', 'data-act': 'shuffle', title: 'Another wetland of this kind, with the same settings. What you placed stays where it is.', html: I(IC.dice, 18) + '<span>Shuffle</span>' }),
      el('section', {}, el('h3', { text: 'Light' }), el('div', { class: 'ozwl-chips', 'data-g': 'light' }, LIGHTS.map(([id, n]) => el('button', { type: 'button', 'data-light': id, text: n })))),
      el('section', {}, el('h3', { text: 'Season' }), el('div', { class: 'ozwl-chips', role: 'radiogroup', 'aria-label': 'Season' }, SEASON.map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-season-to': id, text: n })))),
      el('section', {}, el('h3', { text: 'By hand' }), el('div', { class: 'ozwl-chips tools', role: 'radiogroup', 'aria-label': 'What a tap on the scene does' }, [['look', 'Look'], ['place', 'Place'], ['arrange', 'Move'], ['clear', 'Clear'], ['walk', 'Boardwalk']].map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-tool': id, text: n }))),
        el('p', { class: 'ozwl-hint tool' }), el('div', { class: 'ozwl-chips hand', hidden: true }, HAND.map((h, i) => el('button', { type: 'button', 'data-hand': String(i), text: h.name }))), el('div', { class: 'ozwl-chips boards', hidden: true }, el('button', { type: 'button', 'data-act': 'walkend', text: 'Start another' }), el('button', { type: 'button', 'data-act': 'walkoff', text: 'Remove the last one' }))),
      el('section', {}, el('h3', { text: 'Plants' }), el('div', { class: 'ozwl-chips', role: 'radiogroup', 'aria-label': 'How many plants' }, [['light', 'Lighter'], ['full', 'Fuller']].map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-detail': id, text: n }))), el('dl', { class: 'ozwl-stats' })),
      el('section', { class: 'ozwl-design' }, el('h3', { text: 'Design' }), el('p', { class: 'ozwl-hint', text: 'Growth since planting, and the figures for this wetland: areas, a planting list and a section.' }), el('div', { class: 'ozwl-chips', role: 'radiogroup', 'aria-label': 'Growth since planting' }, GROW.map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-year': String(id), text: n }))),
        el('div', { class: 'ozwl-chips two' }, el('button', { type: 'button', 'data-act': 'figures', text: 'Areas and planting' }), el('button', { type: 'button', 'data-act': 'section', text: 'Section' }), el('button', { type: 'button', role: 'radio', 'data-tool': 'cut', text: 'Draw the section line' }))),
      el('p', { class: 'ozwl-note', text: 'A picture, not a prediction: the water stands where you put it, and the plant depths are typical values to check against your own.' })));
  root.append(top, panel); document.body.append(root); const q = (s) => root.querySelector(s);

  const range = () => C.waterRange(W.set.template, site());
  function slid(k, v, live) { const R = range(), t = v / 100; change({ [k]: k === 'water' ? R[0] + (R[1] - R[0]) * t : t }, { water: C.TEMPLATES[W.set.template].tide ? 'Tide' : 'Water', wild: 'Wildness', open: 'Openness' }[k], live); }
  const HINT = { look: 'Drag to look round. Nothing is changed by a tap.', place: 'Pick something, then tap where it goes. It stays there when the sliders move.', arrange: 'Tap something you placed, then move, turn, resize or delete it from its bar.', clear: 'Tap to open a gap in the planting. Undo brings the plants back.', walk: 'Tap where the boardwalk starts, then where it goes, point by point. Walk on it with Walk.', cut: 'Tap the two ends of the section line.', site: 'Tap the middle of the place for the wetland.' };
  function renderAll() { if (W.on && !W.set) { q('.ozwl-head h2').textContent = W.laying ? C.TEMPLATES[W.laying].name : 'Wetland Scene'; q('.ozwl-head p').textContent = W.laying ? 'Tap the terrain where the middle of the wetland goes. You can move and resize it afterwards.' : ''; } if (!W.on || !W.set) return; const T = C.TEMPLATES[W.set.template], R = range(); q('.ozwl-head h2').textContent = T.name; q('.ozwl-head p').textContent = T.about;
    for (const k of ['water', 'wild', 'open']) { const box = q(`[data-k=${k}]`), i = box.querySelector('input'), v = k === 'water' ? (W.set.water - R[0]) / (R[1] - R[0]) : W.set[k]; if (document.activeElement !== i || !W.pending) i.value = String(Math.round(v * 100)); const t = k === 'water' ? (T.tide && !W.set.water ? 'Usual high tide' : C.waterText(W.set.water)) : Math.round(v * 100) + '%'; box.querySelector('output').textContent = t; i.setAttribute('aria-valuetext', t); }
    const n = top.querySelector('input'), p = project(); if (p && document.activeElement !== n) n.value = p.name || '';
    for (const b of root.querySelectorAll('[data-tool]')) { const on = b.dataset.tool === W.tool; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } for (const b of root.querySelectorAll('[data-detail]')) { const on = b.dataset.detail === W.detail; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    q('[data-k=water] b').textContent = T.tide ? 'Tide' : 'Water'; q('[data-k=water] input').setAttribute('aria-label', T.tide ? 'Tide' : 'Water'); const now = W.set.season || (window.VegApp && VegApp.state && VegApp.state.settings.season) || 'summer';
    for (const b of root.querySelectorAll('[data-season-to]')) { const on = b.dataset.seasonTo === now; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } for (const b of root.querySelectorAll('[data-year]')) { const on = +b.dataset.year === (W.set.year || 0); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    q('.boards').hidden = W.tool !== 'walk'; q('[data-act=walkoff]').disabled = !(W.set.walks || []).length; q('[data-act=walkend]').disabled = !W.draft; renderSite(); { const t = q('[data-act=tune]'), txt = site() ? 'Studio' : 'Scene Editor'; t.querySelector('span').textContent = txt; t.setAttribute('aria-label', txt); t.title = site() ? 'Back to Studio: the wetland stays on the terrain' : 'Open this scene in the Scene Editor: every asset, the terrain brushes, and more'; }
    q('.hand').hidden = W.tool !== 'place'; for (const b of root.querySelectorAll('[data-hand]')) b.classList.toggle('on', +b.dataset.hand === W.hand); q('.ozwl-hint.tool').textContent = HINT[W.tool]; root.classList.toggle('shut', W.shut); const m = typeof S !== 'undefined' ? S.mode : ''; for (const a of ['orbit', 'walk']) q(`[data-act=${a}]`).classList.toggle('on', m === a); renderStats(); }
  function renderStats() { if (!W.on) return; const m = W.measure, dl = q('.ozwl-stats'), so = SO(), own = so && so.list ? so.list().length : 0, rows = [['Under water', m ? C.area(m.waterM2) : '…'], ['Open water', m ? C.area(m.openM2) : '…'], ['Deepest', m ? m.deepest.toFixed(1) + ' m' : '…'], ...(site() && m && m.spill ? [['Edge', 'Water runs past it']] : []), ['Plants drawn', W.plan ? W.plan.total.toLocaleString() : '…'], ['Placed by you', String(own)]]; dl.replaceChildren(...rows.flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })])); }

  /* ---------------------------------------------------------------- a wetland on real ground: where, how large, how high */
  const cutFill = () => { const E = EW(), st = E && E.state, i = st ? st.ops.findIndex((o) => o.type === 'wetland') : -1, r = i >= 0 && st.results[i]; return r && r.stats ? r.stats : null; }, m3 = (v) => Math.round(v).toLocaleString() + ' m³';
  function renderSite() {
    const box = q('.ozwl-site'), s = site(); box.hidden = !s; if (!s || !W.on) { if (!s) box.replaceChildren(); return; } if (box.contains(document.activeElement) && document.activeElement.type === 'range' && W.sizing) return;
    const sl = (k, name, lo, hi, step, v, fmt) => { const out = el('output', { text: fmt(v) }); return el('label', { class: 'ozwl-slide', 'data-site': k }, el('span', { class: 'ozwl-lab' }, el('b', { text: name }), out), el('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), value: String(v), 'aria-label': name, oninput: (e) => { W.sizing = true; out.textContent = fmt(+e.target.value); }, onchange: (e) => { W.sizing = false; change({ site: { ...site(), [k]: +e.target.value } }, name); } })); };
    const max = Math.min(C.SITE_R[1], Math.floor(Math.min(S.width, S.depth) / 2 - 2)), low = W.siteY == null ? s.y : W.siteY, cf = cutFill();
    box.replaceChildren(...[el('h3', { text: 'On this terrain' }), el('div', { class: 'ozwl-chips', role: 'radiogroup', 'aria-label': 'The terrain' }, [[true, 'Shape the terrain'], [false, 'Keep it as it is']].map(([v, n]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(s.shape === v), class: s.shape === v ? 'on' : null, 'data-shape': String(v), text: n }))),
      sl('r', 'Size', C.SITE_R[0], Math.max(C.SITE_R[0] + 1, max), 1, s.r, (v) => Math.round(v * 2) + ' m across'), sl('y', 'Usual water level', (low - 3).toFixed(2), (low + 3).toFixed(2), 0.05, s.y, (v) => v.toFixed(2) + ' m'),
      s.shape && cf ? el('p', { class: 'ozwl-hint', text: `Cut ${m3(cf.cutM3)}, fill ${m3(cf.fillM3)}` + (cf.maxFillM > 0.4 ? `, banked up to ${cf.maxFillM.toFixed(1)} m on the low side.` : '.') }) : null,
      s.shape && cf && cf.maxCutM > 3 ? el('p', { class: 'ozwl-hint warn', text: `The terrain is steep here: the cut is up to ${cf.maxCutM.toFixed(1)} m deep. Flatter ground, or a smaller size, needs less digging.` }) : null,
      W.measure && W.measure.spill ? el('p', { class: 'ozwl-hint warn', text: 'At this level the water runs past the edge of the wetland. Lower the level, or make it larger.' }) : null,
      el('div', { class: 'ozwl-chips two' }, el('button', { type: 'button', role: 'radio', 'data-tool': 'site', class: W.tool === 'site' ? 'on' : null, text: 'Move it' }), el('button', { type: 'button', 'data-act': 'unlay', text: 'Remove from this site' }))].filter(Boolean));
  }
  /** Lay a wetland on the open Studio project: tap where its middle goes. */
  function layOn(template) { if (!project()) return toast('Open a site in Studio first'); W.laying = template; W.set = null; root.dataset.laying = '1'; if (!enter({ keepView: true, laying: true })) return; useTool('site'); toast('Tap the middle of the place for the ' + C.TEMPLATES[template].name.toLowerCase()); }
  function layAt(x, z) {
    const max = Math.min(C.SITE_R[1], Math.min(S.width, S.depth) / 2 - 2), r = Math.max(C.SITE_R[0], Math.min(site() ? site().r : 40, max)), fit = (v, w) => Math.max(-w / 2 + r, Math.min(w / 2 - r, v)), at = { x: fit(x, S.width), z: fit(z, S.depth), r, shape: site() ? site().shape : true }; at.y = C.siteLevel(before, at); W.siteY = at.y;
    if (W.laying) { W.set = C.norm({ template: W.laying, seed: C.reseed(0), site: at }); W.laying = null; W.measure = null; delete root.dataset.laying; W.hist.length = W.redo.length = 0; store(); season(); rework({ ground: true, water: true, plants: true }); useTool('look'); renderAll(); look(); return; }
    change({ site: at }, 'Move the wetland'); useTool('look');
  }
  function unlay() {
    const p = project(), P = PJ(), E = EW(); if (!p || !site()) return; const w = W.set; W.set = null; W.plan = W.decks = null; W.place = null; W.hist.length = W.redo.length = 0; const meta = { ...p.meta, land: C.unland(p.meta.land) }; delete meta.wetland; p.meta = meta; if (E && E.setOps) { E.setOps(C.withOp(E.state.ops, null)); W.earthRev = E.state.rev; } P.touch(true); season(); if (typeof waterSurfaceChanged === 'function') waterSurfaceChanged(); dress(); lay(); leave(null); toast(C.TEMPLATES[w.template].name + ' removed: the terrain is as it was');
  }

  /* ---------------------------------------------------------------- the figures: areas, planting list, section */
  const save = (name, data, type) => (window.OzUI && OzUI.download ? OzUI.download(name, data, type) : toast('Saving files needs ozui.js, which did not load')), fileName = (t) => ((project() || {}).name || 'wetland').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() + '-' + t, figs = () => ({ size: siteSize(), ground: ground(), place: W.place });
  const LAYER = { herbs: 'Herbs', shrubs: 'Shrubs', trees: 'Trees' }, num = (v) => Math.round(v).toLocaleString();
  function sheet(title, sub, body) { shutPlaces(); dlg = el('div', { class: 'oz-chooser ozwl-places ozwl-figs', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, el('div', { class: 'oz-chooser-card' }, el('div', { class: 'oz-chooser-head' }, el('div', {}, el('div', { class: 'eyebrow', text: 'WETLAND SCENE' }), el('h2', { text: title }), el('p', { text: sub })), el('button', { type: 'button', class: 'modal-close', 'aria-label': 'Close', text: '×', onclick: shutPlaces })), body)); dlg.addEventListener('click', (e) => { if (e.target === dlg) shutPlaces(); }); dlg.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shutPlaces(); }); document.body.append(dlg); dlg.querySelector('.modal-close').focus({ preventScroll: true }); }
  function figures() {
    const body = el('div', { class: 'ozwl-fig' }), draw = () => {
      const m = C.measure(W.set, siteSize(), ground(), W.place), L = C.planting(W.set, figs()), cf = site() && site().shape ? cutFill() : null, table = (heads, rows) => el('div', { class: 'ozwl-table' }, el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((v, i) => el(i ? 'td' : 'th', { scope: i ? null : 'row', html: null }, v))))))), T = C.TEMPLATES[W.set.template];
      const facts = [['Under water', C.area(m.waterM2)], ['Open water', C.area(m.openM2)], ['Water held', m3(m.volumeM3)], ['Deepest', m.deepest.toFixed(1) + ' m'], ...(cf ? [['Cut', m3(cf.cutM3)], ['Fill', m3(cf.fillM3)]] : [])];
      const gapIn = (k) => { const at = W.set.gaps && W.set.gaps[k]; return el('label', {}, el('span', { text: LAYER[k] }), el('input', { type: 'number', min: '0.15', max: '20', step: '0.05', value: at || '', placeholder: 'typical', 'aria-label': LAYER[k] + ', metres between plants', onchange: (e) => { const g = { ...(W.set.gaps || {}) }, v = +e.target.value; if (v > 0) g[k] = v; else delete g[k]; change({ gaps: g }, 'Spacing'); draw(); } }), el('span', { text: 'm' })); };
      const rows = L.rows.map((r) => [r.common, el('i', { text: r.latin }), r.name, r.gap + ' m', num(r.count)]);
      body.replaceChildren(el('dl', { class: 'ozwl-facts' }, facts.flatMap(([a, b]) => [el('div', {}, el('dt', { text: a }), el('dd', { text: b }))])),
        el('h3', { text: 'Planting zones' }), table(['Zone', 'Layer', 'Area', 'Plants'], L.zones.map((z) => [z.name, LAYER[z.layer], C.area(z.areaM2), num(z.plants)])),
        el('h3', { text: 'Planting list' }), el('div', { class: 'ozwl-gaps' }, el('span', { text: 'Metres between plants:' }), ['herbs', 'shrubs', 'trees'].map(gapIn)), table(['Plant', 'Species', 'Zone', 'Spacing', 'Plants'], rows.concat([[el('b', { text: 'All' }), '', '', '', el('b', { text: num(L.total) })]])),
        el('p', { class: 'ozwl-note', text: `Counts come from zone area and spacing, not from how many plants are drawn. Shrubs and trees are counted with gaps between their groups. Shrub and tree zones lie over the herb zones, so areas overlap. Spacings and depths are typical values to check against your own specification${T.tide ? '; the picture shows look-alike plants, and the list names the salt marsh species they stand for' : ''}.` }),
        el('div', { class: 'ozwl-chips' }, el('button', { type: 'button', text: 'Save planting list (CSV)', onclick: () => save(fileName('planting.csv'), C.csv([['Plant', 'Species', 'Zone', 'Layer', 'Spacing (m)', 'Share of zone (%)', 'Plants'], ...L.rows.map((r) => [r.common, r.latin, r.name, LAYER[r.layer], r.gap, Math.round(r.share * 100), r.count]), ['Total', '', '', '', '', '', L.total]]), 'text/csv') }), el('button', { type: 'button', text: 'Save areas (CSV)', onclick: () => save(fileName('areas.csv'), C.csv([['Item', 'Layer', 'Value', 'Unit'], ['Under water', '', Math.round(m.waterM2), 'm2'], ['Open water', '', Math.round(m.openM2), 'm2'], ['Water held', '', Math.round(m.volumeM3), 'm3'], ['Deepest', '', m.deepest.toFixed(2), 'm'], ...(cf ? [['Cut', '', Math.round(cf.cutM3), 'm3'], ['Fill', '', Math.round(cf.fillM3), 'm3']] : []), ...L.zones.map((z) => [z.name, LAYER[z.layer], Math.round(z.areaM2), 'm2'])]), 'text/csv') })));
    };
    draw(); sheet('Areas and planting', C.TEMPLATES[W.set.template].name + (site() ? ', ' + Math.round(site().r * 2) + ' m across' : ''), body);
  }
  function sectionSheet() {
    const y0 = site() ? sea() : 0, rows = C.section(W.set, { ...figs(), before: site() ? (x, z) => before(x, z) - y0 : null }), svg = C.sectionSvg(rows, { width: 860, height: 340, datum: y0, title: ((project() || {}).name || 'Wetland') + ', section' }), pic = el('div', { class: 'ozwl-cut', html: svg });
    sheet('Section', `${rows[rows.length - 1].d.toFixed(0)} m long` + (W.set.cut ? ', along the line you drew' : ', across the middle') + (site() ? '. Heights are the terrain’s own.' : '. Heights are from the usual water level.'), el('div', { class: 'ozwl-fig' }, pic, el('div', { class: 'ozwl-chips' }, el('button', { type: 'button', text: 'Draw another line', onclick: () => { shutPlaces(); useTool('cut'); } }), el('button', { type: 'button', text: 'Save picture (SVG)', onclick: () => save(fileName('section.svg'), svg, 'image/svg+xml') }), el('button', { type: 'button', text: 'Save heights (CSV)', onclick: () => save(fileName('section.csv'), C.csv([['Distance (m)', 'X (m)', 'Z (m)', 'Ground (m)', ...(site() ? ['Ground before (m)'] : []), 'Water (m)', 'Zone'], ...rows.map((r) => [r.d, r.x, r.z, (r.ground + y0).toFixed(2), ...(site() ? [(r.was + y0).toFixed(2)] : []), r.water == null ? '' : (r.water + y0).toFixed(2), r.zone ? C.ZONES[r.zone].name : ''])]), 'text/csv') }))));
  }

  /* ---------------------------------------------------------------- the view's room (sceneeditor.css insets #app by these) */
  function layout() {
    if (!W.on) return; const phone = innerWidth < 720 || innerHeight < 480 && innerWidth < 960, st = document.documentElement.style; root.dataset.layout = phone ? 'phone' : 'desk'; document.body.dataset.sceneLayout = root.dataset.layout;
    const t = top.getBoundingClientRect().height, r = panel.getBoundingClientRect(); st.setProperty('--ozse-t', Math.round(t) + 'px'); st.setProperty('--ozse-l', '0px'); st.setProperty('--ozse-s', '0px'); st.setProperty('--ozse-r', phone ? '0px' : Math.round(r.width) + 'px'); st.setProperty('--ozse-b', phone ? Math.round(r.height) + 'px' : '0px');
  }
  const relayout = () => { layout(); requestAnimationFrame(() => { layout(); window.dispatchEvent(new Event('ozone-wetland-layout')); }); }; let sizing = false;
  window.addEventListener('resize', () => { if (W.on && !sizing) relayout(); });
  const nudge = () => { sizing = true; try { window.dispatchEvent(new Event('resize')); } finally { sizing = false; } };

  /* ---------------------------------------------------------------- in and out */
  function enter(o) {
    if (!SO() || !project()) { toast('Wetland Scene needs Studio’s scene objects, which did not load'); return false; } const se = SE(); if (se && se.active()) se.leave(null); o = o || {};
    if (SH.closeHome) SH.closeHome(); const m = $('mapPicker'); if (m) m.hidden = true; $('ozEnvChooser')?.remove(); shutPlaces(); if (document.body.classList.contains('oz-explore') && SH.setDesignEnvironment) SH.setDesignEnvironment('objects', { quiet: true, keepTab: true });
    const was = W.on; W.on = true; root.hidden = false; document.body.classList.add('oz-scene', 'oz-wetland'); SH.sync(); const p = project(); if (p) lsSet('ozone.wetlandLast', p.id); layout(); nudge(); requestAnimationFrame(() => { layout(); nudge(); });
    if (!was) { document.exitPointerLock?.(); if (!o.laying) useTool('look'); } renderAll(); if (!o.keepView) look(); return true;
  }
  /** The project's picture, for Home and the gallery. */
  const picture = () => { const P = PJ(); if (P && P.refreshThumb && W.set) { try { P.refreshThumb(); } catch (e) { /* the last one stays */ } } };
  function leave(to) { if (!W.on) return; if (W.laying) { W.laying = null; delete root.dataset.laying; load(); } useTool('look'); picture(); W.on = false; root.hidden = true; document.body.classList.remove('oz-scene', 'oz-wetland'); delete document.body.dataset.sceneLayout; if (to === 'home') SH.home(); else if (!to) SH.sync(); window.dispatchEvent(new Event('resize')); }
  window.addEventListener('ozone-environment', (e) => { if (W.on && e.detail && /^(planet|island|lab)$/.test(e.detail.env)) leave('gone'); });
  /** The view the place is best seen from. */
  function look() { const v = C.TEMPLATES[W.set ? W.set.template : 'marsh'].view, E = TE(); if (typeof S !== 'undefined' && S.mode !== 'orbit' && typeof navigateStudio === 'function') navigateStudio('orbit'); if (E.setOrbitView && site()) E.setOrbitView(-0.42, site().r * 2.1, v.yaw, site().x, site().z); else if (E.setOrbitView) E.setOrbitView(v.pitch, v.dist, v.yaw, v.x, v.z); }
  function busy(msg) { let b = $('ozwlBusy'); if (!msg) { if (b) b.remove(); return; } if (!b) { b = el('div', { id: 'ozwlBusy', class: 'ozse-busy', role: 'status' }); document.body.append(b); } b.textContent = msg; }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------------------------------------------------------- places: new, open */
  /** Another wetland, from a template: a site and a project of its own. */
  async function make(template, name) {
    const U = window.OzoneProcUI; if (!U || !U.emptyScene) { toast('A new place needs the world maker (procworld.js), which did not load'); return null; } if (W.want) return null;
    const T = C.TEMPLATES[template] || C.TEMPLATES.marsh, se = SE(); if (se && se.active()) se.leave(null); shutPlaces(); if (SH.closeHome) SH.closeHome(); W.want = { template }; busy('Laying out the ' + T.name.toLowerCase() + '…');
    try {
      const a = await U.emptyScene({ size: 250, name: name || T.name }); if (!a) return null; await wait(150); const p = project(); if (!p) throw new Error('no project opened');
      p.meta = { ...(p.meta || {}), editor: 'wetland' }; W.hist.length = W.redo.length = 0; W.set = C.norm({ template, seed: C.reseed(0) }); store(); rework({ ground: true, water: true, plants: true }); if (se && se.setLight) se.setLight('afternoon'); enter(); setTimeout(() => { if (W.on) picture(); }, 6000); await wait(900); return a;
    } catch (e) { console.error(e); toast('The wetland could not be made: ' + (e.message || e)); return null; } finally { W.want = null; busy(''); }
  }
  async function openProject(id) {
    const P = PJ(); if (!P) return; const cur = P.current(); if (SH.closeHome) SH.closeHome(); if (cur && cur.id === id) return enter({ keepView: true });
    W.want = { open: id }; busy('Opening the wetland…'); const mine = W.want;
    // straight to its site, not by way of the map page (which needs the network)
    try { const p = await P.get(id), ML = window.HRDEMMapLoader, a = p && p.aoi && ML ? ML.aois().find((q) => q.id === p.aoi) : null; if (a && a.proc && window.OzoneProcUI) await OzoneProcUI.select(a, true); else await P.open(id); }
    catch (e) { console.error(e); toast('The wetland could not be opened: ' + (e.message || e)); } finally { setTimeout(() => { if (W.want === mine) { W.want = null; busy(''); } }, 8000); }
  }
  window.addEventListener('ozone-project', (e) => { if (!e.detail || e.detail.reason !== 'open') return; const w = W.want; if (w && w.template) return; // make() sets it up itself
    setTimeout(() => { load(); if (w && w.open) { W.want = null; busy(''); if (W.set) enter(); } else if (W.on) { if (W.set) renderAll(); else leave(null); } }, 250); });
  let dlg = null;
  function shutPlaces() { if (dlg) { dlg.remove(); dlg = null; } }
  /** The gallery: the places to start from, and the wetlands kept. */
  async function places() {
    shutPlaces(); let list = []; try { list = PJ() ? await PJ().list() : []; } catch (e) { /* none kept */ } const mine = list.filter((p) => C.isWetland(p) && (p.meta.editor === 'wetland' || p.meta.wetland.site)).sort((a, b) => (b.opened || b.updated || 0) - (a.opened || a.updated || 0)).slice(0, 8);
    const here = project(), can = here && !(here.meta && (here.meta.editor === 'wetland' || here.meta.wetland)) && here.terrain && typeof S !== 'undefined' && Math.min(S.width, S.depth) >= 60;
    const lands = can ? [el('h3', { text: `On the terrain that is open: ${here.name || 'this site'}` }), el('p', { class: 'ozwl-sub', text: 'Lays a wetland on this terrain, LiDAR sites included. The terrain is shaped and tied back to grade, or kept as it is.' }), el('div', { class: 'ozwl-chips' }, Object.entries(C.TEMPLATES).filter(([, T]) => T.site).map(([id, T]) => el('button', { type: 'button', 'data-lay': id, onclick: () => layOn(id), text: T.name })))] : [];
    dlg = el('div', { class: 'oz-chooser ozwl-places', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Wetland Scene' }, el('div', { class: 'oz-chooser-card' },
      el('div', { class: 'oz-chooser-head' }, el('div', {}, el('div', { class: 'eyebrow', text: 'WETLAND SCENE' }), el('h2', { text: 'Start from a wetland' }), el('p', { text: 'Pick a place, then change the water, the planting and the light.' })), el('button', { type: 'button', class: 'modal-close', 'aria-label': 'Close', text: '×', onclick: shutPlaces })),
      el('div', { class: 'ozwl-cards' }, Object.entries(C.TEMPLATES).map(([id, T]) => el('button', { type: 'button', class: 'ozwl-card', 'data-place': id, onclick: () => make(id) }, el('span', { class: 'ozwl-pic', style: `background-image:url(brand/home/wetland-${id}.webp)` }), el('b', { text: T.name }), el('small', { text: T.about })))), ...lands,
      mine.length ? el('h3', { text: 'Your wetlands' }) : null, mine.length ? el('div', { class: 'ozwl-mine' }, mine.map((p) => el('button', { type: 'button', onclick: () => { shutPlaces(); openProject(p.id); } }, el('span', { class: 'ozwl-pic', style: p.thumb ? `background-image:url(${p.thumb})` : null }), el('b', { text: p.name || 'Wetland' })))) : null));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) shutPlaces(); }); dlg.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shutPlaces(); }); document.body.append(dlg); dlg.querySelector('.ozwl-card').focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- by hand: a tap on the scene (a drag still looks round) */
  function useTool(t) {
    W.tool = t; W.draft = W.cut = null; const E = TE(), so = SO(); if (so && so.disarm) so.disarm(); const cur = E.activeTool ? E.activeTool() : null; if (t === 'arrange') { if (cur !== 'select' && E.setTool) E.setTool('select'); if (so && so.setMode) so.setMode('select'); } else { if (cur && E.setTool) E.setTool(cur); if (so && so.select) so.select([]); } if (W.on) renderAll();
  }
  function tapAt(x, z) {
    if (W.tool === 'site') return layAt(x, z); if (!W.set) return;
    if (W.tool === 'walk') { if (!W.draft) { W.draft = { base: W.set.walks || [], pts: [[x, z]] }; renderAll(); return toast('Now tap where the boardwalk goes'); } W.draft.pts.push([x, z]); return change({ walks: [...W.draft.base, W.draft.pts] }, 'Boardwalk'); }
    if (W.tool === 'cut') { if (!W.cut) { W.cut = [x, z]; return toast('Now tap the other end'); } const a = W.cut; W.cut = null; change({ cut: [a, [x, z]] }, 'Section line'); useTool('look'); return sectionSheet(); }
    if (W.tool === 'clear') return change({ off: [...W.set.off, [x, z, 4]] }, 'Clear a gap'); if (W.tool !== 'place') return; const h = HAND[W.hand], so = SO();
    if (h.lodge) { const at = W.place.lodges.map((q) => [q[0], q[1]]); return change({ lodges: [...at, [x, z]] }, 'Add a lodge'); }
    const id = so && so.place(h.asset, x, z, { wet: true, jitter: true, select: false }); if (!id) toast(h.name + ' is still loading: try again in a moment'); renderAll();
  }
  { const cv = $('world'); let down = null, many = false; if (cv) {
    cv.addEventListener('pointerdown', (e) => { if (!W.on) return; if (down) { many = true; return; } many = false; down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), b: e.button }; }, true);
    window.addEventListener('pointerup', (e) => { const d = down; if (!d || e.pointerId !== d.id) return; down = null; if (!W.on || many || d.b !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 500 || !W.set && !W.laying || W.tool === 'look' || W.tool === 'arrange') return;
      const r = cv.getBoundingClientRect(), g = typeof groundAt === 'function' ? groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2) : null; if (g) tapAt(+g[0].toFixed(2), +g[1].toFixed(2)); }, true);
    window.addEventListener('pointercancel', () => { down = null; }, true); } }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.light) { const se = SE(), A = window.AtmosphereStudio; if (d.light === 'fog') { if (A && A.set) A.set('fog', { keepHour: false }); } else if (se && se.setLight) se.setLight(d.light); return; } if (d.tool) return useTool(d.tool); if (d.hand) { W.hand = +d.hand; return renderAll(); } if (d.seasonTo) return change({ season: d.seasonTo }, 'Season'); if (d.year) return change({ year: +d.year }, 'Growth'); if (d.shape) { const at = { ...site(), shape: d.shape === 'true' }; at.y = C.siteLevel(before, at); W.siteY = at.y; return change({ site: at }, d.shape === 'true' ? 'Shape the terrain' : 'Keep the terrain'); } if (d.detail) { W.detail = d.detail; lsSet('ozone.wetland.detail', d.detail); grow(); return renderAll(); }
    switch (d.act) { case 'home': return leave('home'); case 'undo': return undo(); case 'redo': return redo(); case 'places': return places(); case 'figures': return figures(); case 'section': return sectionSheet(); case 'unlay': return unlay(); case 'walkend': W.draft = null; return renderAll(); case 'walkoff': W.draft = null; return change({ walks: (W.set.walks || []).slice(0, -1) }, 'Remove a boardwalk'); case 'fold': W.shut = !W.shut; renderAll(); return relayout(), nudge();
      case 'shuffle': return change({ seed: C.reseed(W.set.seed) }, 'Shuffle'); case 'save': { const se = SE(); return se && se.save ? se.save() : null; } case 'orbit': if (S.mode === 'orbit') look(); else navigateStudio('orbit'); return renderAll(); case 'walk': navigateStudio('walk'); return renderAll();
      case 'tune': { if (site()) return leave(null); leave('tune'); const se = SE(); return se ? se.enter({ keepView: true }) : SH.sync(); } default: }
  });
  for (const ev of ['pointerdown', 'wheel', 'touchstart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  window.addEventListener('keydown', (e) => { if (!W.on || dlg || document.body.dataset.play || !(e.ctrlKey || e.metaKey)) return; const a = document.activeElement; if (a && a.tagName === 'INPUT' && a.type === 'text') return; const k = (e.key || '').toLowerCase(); if (k !== 'z' && k !== 'y') return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'y' || e.shiftKey) redo(); else undo(); }, true);
  // Ground shaped elsewhere (the Scene Editor's brushes) moves the plants' depths; an object placed changes the count.
  setInterval(() => { if (!W.set || W.pending) return; const E = EW(), r = E && E.state ? E.state.rev : -1; if (r !== W.earthRev) { W.earthRev = r; rework({ plants: true, water: true }); } }, 900); window.addEventListener('ozone-placed', () => renderStats());

  async function home() { const P = PJ(), last = lsGet('ozone.wetlandLast'), cur = P && P.current(); if (cur && cur.id === last && C.isWetland(cur) && W.set) return enter({ keepView: true }); return places(); }
  SH.register({ id: 'wetland', name: 'Wetland Scene', about: 'A finished wetland to change: water, planting and light, with plants and logs placed by hand', group: 'lab', icon: 'scene', open: () => home(), newScene: () => places() });
  window.OzoneWetland = { core: C, state: W, make, places, openProject, enter, leave, change, undo, redo, tapAt, useTool, layOn, unlay, figures, section: sectionSheet, active: () => W.on, wanted: () => !!W.want, settings: () => W.set };
  if (SH.refresh) SH.refresh(); if (project()) load();
})();
