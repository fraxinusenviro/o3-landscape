/* Procedural Vegetation Engine — tree generator (VegTrees).
 *
 * A tree is grown as a SKELETON first — trunk, primary branches, secondary and tertiary branches,
 * terminal twigs, each a polyline with radii — and then MESHED at three levels of detail from that
 * one skeleton, so a tree seen up close and the same tree seen from 200 m are the same tree.
 *
 * Two architectures, decided by the species, not by a colour:
 *  - EXCURRENT (conifers): one leader to the top; primaries in WHORLS (spruces, fir, pine) or
 *    irregularly ALTERNATE (hemlock) at intervals up the stem; branch length follows the crown
 *    profile (conical, pyramidal, narrow spire, irregular); lower branches die and persist as stubs;
 *    secondaries lie in flat sprays; foliage is needle geometry — bottle-brush shoots (spruces),
 *    two-ranked flat sprays (fir, hemlock) or five-needle fascicle tufts at the shoot ends (pine).
 *  - DECURRENT (broadleaves): the trunk divides at a fork height into codominant stems; laterals are
 *    OPPOSITE and decussate (maples) or ALTERNATE on a 2/5 spiral (birches); growth is pruned to a
 *    crown envelope so the crown shape emerges from the branching; leaves are lobed (maple) or
 *    ovate-serrate (birch) blades on the outer twigs.
 *
 * Determinism: (species, parameters, stage, seed) → identical arrays every time; the level of
 * detail never changes the skeleton. Models are at unit height (see core.js).
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('./core.js') : root.VegCore, node ? require('./atlas.js') : root.VegAtlas, node ? require('./garden.js') : root.VegGarden);
  // Species packs (veg/species-world.js): under node the generator loads the pack itself; in a page or a worker the pack is a
  // script after this one and registers itself (it may also have loaded first, and is then picked up here).
  let pack = null; if (node) { try { pack = require('./species-world.js'); } catch (e) { pack = null; } } else pack = root.VegSpeciesWorld || null;
  if (pack) m.registerPack(pack);
  let city = null; if (node) { try { city = require('./species-city.js'); } catch (e) { city = null; } } else city = root.VegSpeciesCity || null; // (3.1) our own few
  if (city) m.registerPack(city);
  if (node) module.exports = m; else root.VegTrees = m;
})(typeof self !== 'undefined' ? self : this, function (C, VA, garden) {
  'use strict';
  const { V, PART, Rand, hashSeed, clamp, lerp, smoothstep, dirFrom, MeshBuilder, tube, blob, DEG, TAU } = C;
  const STAGES = ['sapling', 'juvenile', 'mature', 'senescent'];

  /* ================================================================ SPECIES PRESETS
   * Units: heights and lengths in METRES, angles in DEGREES (from vertical), fractions 0..1.
   * crown.base: live-crown base as a fraction of height; crown.width: crown diameter / height.
   * branching.childDensity[L]: children per metre of a level-(L−1) branch; childAngle[L]: degrees
   * off the parent; lengthRatio[L]: child length / parent length. */
  const TREE_PRESETS = {
    rspruce: {
      name: 'Red Spruce', latin: 'Picea rubens', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [5, 11], mature: [15, 24], senescent: [18, 27] },
      trunk: { dbh: 0.36, taper: 0.85, flare: 0.28, curvature: 0.12, lean: 1, irregularity: 0.15 },
      crown: { shape: 'conical', base: 0.28, width: 0.36, asymmetry: 0.12 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.42, interwhorl: 1, inclBase: 104, inclTop: 58, droop: 0.38, upturn: 0.55, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 2.8, 3.4], childAngle: [0, 58, 52], lengthRatio: [0, 0.36, 0.42], radiusRatio: 0.32, mortality: 0.25, lenVar: 0.22, gnarl: 0.06, stubs: 1 },
      foliage: { kind: 'brush', needle: 0.016, spray: 0.11, density: 1, start: 0.2, spacing: 0.13, axial: 2.2 },
      colors: { summer: [[0.10, 0.20, 0.13], [0.22, 0.34, 0.22]], autumn: [[0.10, 0.19, 0.13], [0.21, 0.32, 0.21]], spring: [[0.11, 0.22, 0.13], [0.36, 0.50, 0.24]] },
      bark: { layer: 0, tint: [0.95, 0.86, 0.80], color: [0.30, 0.21, 0.16] },
      render: { wind: [0.007, 0.025, 2.4], trans: 0.22, atlas: 'rspruce' },
      wood: { stiffness: 3 },
    },
    bfir: {
      name: 'Balsam Fir', latin: 'Abies balsamea', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [4, 10], mature: [13, 20], senescent: [14, 21] },
      trunk: { dbh: 0.28, taper: 0.95, flare: 0.18, curvature: 0.06, lean: 0.6, irregularity: 0.08 },
      crown: { shape: 'pyramidal', base: 0.18, width: 0.34, asymmetry: 0.06 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.36, interwhorl: 0, inclBase: 94, inclTop: 64, droop: 0.12, upturn: 0.22, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 3.6, 3.0], childAngle: [0, 62, 55], lengthRatio: [0, 0.34, 0.38], radiusRatio: 0.3, mortality: 0.15, lenVar: 0.12, gnarl: 0.03, stubs: 0.6 },
      foliage: { kind: 'flat', needle: 0.024, spray: 0.13, density: 1.25, start: 0.15, spacing: 0.12, axial: 8, cardScale: 1.35 },
      colors: { summer: [[0.08, 0.19, 0.11], [0.18, 0.31, 0.17]], autumn: [[0.08, 0.18, 0.11], [0.17, 0.29, 0.16]], spring: [[0.09, 0.21, 0.12], [0.34, 0.50, 0.24]] },
      bark: { layer: 4, tint: [0.72, 0.74, 0.72], color: [0.42, 0.42, 0.40] },
      render: { wind: [0.006, 0.02, 2.4], trans: 0.2, atlas: 'bfir' },
      wood: { stiffness: 1.5 },
    },
    wpine: {
      name: 'Eastern White Pine', latin: 'Pinus strobus', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [6, 13], mature: [20, 30], senescent: [24, 34] },
      trunk: { dbh: 0.62, taper: 0.78, flare: 0.3, curvature: 0.14, lean: 1.4, irregularity: 0.2 },
      crown: { shape: 'conical', base: 0.3, width: 0.42, asymmetry: 0.3 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.78, interwhorl: 0, inclBase: 88, inclTop: 50, droop: 0.08, upturn: 0.38, pendulous: 0, apical: 0.95, levels: 3, childDensity: [0, 1.9, 1.9], childAngle: [0, 48, 45], lengthRatio: [0, 0.38, 0.4], radiusRatio: 0.38, mortality: 0.2, lenVar: 0.45, gnarl: 0.12, stubs: 0.8, shoots: 'round' },
      // Soft five-needle fascicles 7–13 cm long in feathery tufts held level along the layered limbs.
      foliage: { kind: 'fascicle', needle: 0.10, density: 1, start: 0.55, spacing: 0.16, life: 2.4, lateral: 3.4, lift: 0.08, flat: 0.7 },
      colors: { summer: [[0.12, 0.23, 0.20], [0.25, 0.38, 0.32]], autumn: [[0.12, 0.22, 0.19], [0.27, 0.37, 0.28]], spring: [[0.14, 0.26, 0.21], [0.33, 0.47, 0.35]] },
      bark: { layer: 0, tint: [0.70, 0.66, 0.64], color: [0.27, 0.23, 0.21] },
      render: { wind: [0.008, 0.035, 2.2], trans: 0.3, atlas: 'pinesoft' },
      wood: { stiffness: 5.5, leafLoad: 0.8 },
    },
    rpine: {
      name: 'Red Pine', latin: 'Pinus resinosa', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [6, 12], mature: [18, 26], senescent: [22, 30] },
      // A straight, clear bole that prunes itself well, and a rounded crown of stout, upturned limbs on top of it.
      trunk: { dbh: 0.5, taper: 0.8, flare: 0.24, curvature: 0.06, lean: 0.8, irregularity: 0.1 },
      crown: { shape: 'oval', base: 0.44, width: 0.38, asymmetry: 0.15 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.62, interwhorl: 0, inclBase: 92, inclTop: 52, droop: 0.06, upturn: 0.5, pendulous: 0, apical: 0.75, levels: 3, childDensity: [0, 2.1, 2.4], childAngle: [0, 46, 45], lengthRatio: [0, 0.36, 0.4], radiusRatio: 0.42, mortality: 0.3, lenVar: 0.3, gnarl: 0.08, stubs: 0.45, shoots: 'round' },
      // Two stiff, brittle needles 10–16 cm long in dense brushes at the shoot ends, held up toward the light.
      foliage: { kind: 'fascicle', needle: 0.14, density: 1, start: 0.55, spacing: 0.16, life: 2.0, lateral: 2.2, lift: 0.5 },
      colors: { summer: [[0.09, 0.17, 0.11], [0.21, 0.31, 0.21]], autumn: [[0.10, 0.17, 0.11], [0.23, 0.31, 0.20]], spring: [[0.11, 0.20, 0.12], [0.28, 0.40, 0.22]] },
      bark: { layer: 0, tint: [0.98, 0.66, 0.52], color: [0.46, 0.29, 0.21] },
      openConifer: { base: 0.75, width: 0.95 },
      render: { wind: [0.007, 0.03, 2.0], trans: 0.28, atlas: 'pinelong' },
      wood: { stiffness: 5.2, leafLoad: 0.9 },
    },
    jpine: {
      name: 'Jack Pine', latin: 'Pinus banksiana', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [4, 9], mature: [12, 18], senescent: [14, 20] },
      // Often crooked and open, with several whorls a year, short twisted needles and dead branches held for decades.
      trunk: { dbh: 0.3, taper: 0.82, flare: 0.2, curvature: 0.3, lean: 3, irregularity: 0.35 },
      crown: { shape: 'irregular', base: 0.4, width: 0.38, asymmetry: 0.35 },
      branching: { arrangement: 'whorl', perWhorl: [2, 4], internode: 0.42, interwhorl: 1, inclBase: 86, inclTop: 46, droop: 0.05, upturn: 0.5, pendulous: 0, apical: 0.55, levels: 3, childDensity: [0, 2.6, 2.6], childAngle: [0, 50, 45], lengthRatio: [0, 0.42, 0.42], radiusRatio: 0.42, mortality: 0.25, lenVar: 0.5, gnarl: 0.3, stubs: 1.6, shoots: 'round' },
      foliage: { kind: 'fascicle', needle: 0.034, density: 1.4, start: 0.5, spacing: 0.12, life: 2.0, lateral: 4.0, cardScale: 2.0, lift: 0.4 },
      colors: { summer: [[0.14, 0.21, 0.10], [0.28, 0.36, 0.16]], autumn: [[0.15, 0.21, 0.10], [0.30, 0.36, 0.15]], spring: [[0.16, 0.24, 0.11], [0.34, 0.43, 0.18]] },
      bark: { layer: 0, tint: [0.74, 0.62, 0.56], color: [0.30, 0.25, 0.22] },
      render: { wind: [0.008, 0.035, 2.4], trans: 0.3, atlas: 'pineshort', tone: 1.1 },
      wood: { stiffness: 5.9, leafLoad: 0.8 },
    },
    hemlock: {
      name: 'Eastern Hemlock', latin: 'Tsuga canadensis', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [5, 12], mature: [18, 26], senescent: [20, 28] },
      trunk: { dbh: 0.55, taper: 0.8, flare: 0.32, curvature: 0.15, lean: 1.2, irregularity: 0.22, nod: 0.06 },
      crown: { shape: 'broadcone', base: 0.16, width: 0.52, asymmetry: 0.2 },
      branching: { arrangement: 'alternate', frequency: 3.6, perWhorl: [1, 1], internode: 0.3, interwhorl: 0, inclBase: 92, inclTop: 70, droop: 0.3, upturn: 0, pendulous: 0.2, apical: 0.9, levels: 3, childDensity: [0, 3.4, 3.6], childAngle: [0, 60, 55], lengthRatio: [0, 0.4, 0.42], radiusRatio: 0.28, mortality: 0.2, lenVar: 0.3, gnarl: 0.08, stubs: 0.5 },
      foliage: { kind: 'flat', needle: 0.013, spray: 0.10, density: 1.5, start: 0.2, spacing: 0.1, axial: 6, cardScale: 0.78 },
      colors: { summer: [[0.06, 0.15, 0.08], [0.16, 0.27, 0.13]], autumn: [[0.08, 0.17, 0.10], [0.19, 0.30, 0.15]], spring: [[0.09, 0.20, 0.10], [0.40, 0.54, 0.20]] },
      bark: { layer: 0, tint: [0.78, 0.58, 0.48], color: [0.33, 0.20, 0.15] },
      render: { wind: [0.007, 0.04, 2.6], trans: 0.25, atlas: 'hemlock', tone: 0.85 },
      wood: { stiffness: 1.2, leafLoad: 1.1 },
    },
    bspruce: {
      name: 'Black Spruce', latin: 'Picea mariana', type: 'conifer',
      height: { sapling: [0.8, 2.5], juvenile: [3, 7], mature: [8, 15], senescent: [10, 16] },
      trunk: { dbh: 0.16, taper: 0.9, flare: 0.15, curvature: 0.18, lean: 2, irregularity: 0.2 },
      crown: { shape: 'spire', base: 0.13, width: 0.27, asymmetry: 0.15 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.24, interwhorl: 1, inclBase: 116, inclTop: 66, droop: 0.6, upturn: 0.35, pendulous: 0.2, apical: 1, levels: 3, childDensity: [0, 3.2, 3.0], childAngle: [0, 55, 50], lengthRatio: [0, 0.34, 0.36], radiusRatio: 0.3, mortality: 0.22, lenVar: 0.3, gnarl: 0.1, stubs: 1, skirt: 0.55, club: 0.5 },
      foliage: { kind: 'brush', needle: 0.011, spray: 0.08, density: 1.35, start: 0.15, spacing: 0.11, axial: 7, cardScale: 1.3 },
      colors: { summer: [[0.09, 0.18, 0.14], [0.19, 0.29, 0.22]], autumn: [[0.09, 0.17, 0.14], [0.18, 0.27, 0.20]], spring: [[0.10, 0.20, 0.14], [0.30, 0.42, 0.26]] },
      bark: { layer: 0, tint: [0.72, 0.68, 0.68], color: [0.25, 0.21, 0.19] },
      render: { wind: [0.008, 0.025, 2.4], trans: 0.2, atlas: 'bspruce' },
      wood: { stiffness: 1.5 },
    },
    wspruce: {
      name: 'White Spruce', latin: 'Picea glauca', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [5, 11], mature: [16, 24], senescent: [18, 26] },
      trunk: { dbh: 0.4, taper: 0.85, flare: 0.3, curvature: 0.1, lean: 1, irregularity: 0.12 },
      crown: { shape: 'conical', base: 0.2, width: 0.38, asymmetry: 0.1 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.45, interwhorl: 1, inclBase: 98, inclTop: 56, droop: 0.3, upturn: 0.5, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 2.9, 3.3], childAngle: [0, 58, 52], lengthRatio: [0, 0.36, 0.42], radiusRatio: 0.32, mortality: 0.2, lenVar: 0.2, gnarl: 0.05, stubs: 0.8 },
      foliage: { kind: 'brush', needle: 0.018, spray: 0.12, density: 1, start: 0.2, spacing: 0.13, axial: 2.2 },
      colors: { summer: [[0.12, 0.22, 0.17], [0.28, 0.38, 0.30]], autumn: [[0.12, 0.21, 0.16], [0.27, 0.36, 0.28]], spring: [[0.13, 0.24, 0.17], [0.38, 0.52, 0.32]] },
      bark: { layer: 0, tint: [0.95, 0.92, 0.9], color: [0.40, 0.36, 0.32] },
      render: { wind: [0.007, 0.025, 2.4], trans: 0.22, atlas: 'wspruce' },
      wood: { stiffness: 2 },
    },
    tamarack: {
      name: 'Tamarack', latin: 'Larix laricina', type: 'conifer', deciduous: true,
      height: { sapling: [1, 3], juvenile: [4, 10], mature: [13, 20], senescent: [14, 21] },
      trunk: { dbh: 0.3, taper: 0.9, flare: 0.2, curvature: 0.18, lean: 2, irregularity: 0.25 },
      crown: { shape: 'conical', base: 0.3, width: 0.34, asymmetry: 0.25 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.5, interwhorl: 1, inclBase: 92, inclTop: 60, droop: 0.25, upturn: 0.3, pendulous: 0.1, apical: 0.9, levels: 3, childDensity: [0, 2.2, 2.6], childAngle: [0, 55, 50], lengthRatio: [0, 0.38, 0.4], radiusRatio: 0.3, mortality: 0.3, lenVar: 0.35, gnarl: 0.12, stubs: 0.8 },
      foliage: { kind: 'brush', needle: 0.025, spray: 0.1, density: 0.95, start: 0.25, spacing: 0.15 },
      colors: { summer: [[0.30, 0.46, 0.17], [0.48, 0.62, 0.25]], autumn: [[0.70, 0.55, 0.12], [0.88, 0.74, 0.25]], spring: [[0.38, 0.58, 0.22], [0.60, 0.75, 0.35]] },
      bark: { layer: 0, tint: [1.05, 0.9, 0.82], color: [0.38, 0.27, 0.22] },
      render: { wind: [0.012, 0.04, 3.2], trans: 0.45, atlas: 'tamarack' },
      wood: { stiffness: 1, leafLoad: 0.7 },
    },
    smaple: {
      name: 'Sugar Maple', latin: 'Acer saccharum', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [6, 12], mature: [20, 27], senescent: [21, 28] },
      // An old sugar maple stands on a few broad root swellings that run out into surface roots (grown in with age: STAGE_MODS.roots).
      trunk: { dbh: 0.55, taper: 0.72, flare: 0.3, curvature: 0.1, lean: 1, irregularity: 0.15, buttresses: 5, buttress: 0.3, roots: 5, rootLength: 1.3 },
      crown: { shape: 'oval', base: 0.42, width: 0.55, asymmetry: 0.15 },
      branching: { arrangement: 'opposite', forkHeight: 0.55, stems: [2, 4], stemAngle: 22, levels: 4, childDensity: [0, 1.8, 2.6, 3.2], childAngle: [0, 36, 44, 50], lengthRatio: [0, 0.48, 0.42, 0.36], radiusRatio: 0.52, mortality: 0.08, lenVar: 0.22, gnarl: 0.12, phototropism: 0.4 },
      foliage: { kind: 'leaf', leaf: 0.11, density: 1, start: 0.35, spacing: 0.11 },
      colors: { summer: [[0.15, 0.29, 0.10], [0.30, 0.45, 0.16]], autumn: [[0.85, 0.35, 0.05], [0.95, 0.62, 0.10]], spring: [[0.30, 0.42, 0.14], [0.50, 0.60, 0.22]] },
      bark: { layer: 1, tint: [0.92, 0.92, 0.95], color: [0.45, 0.43, 0.40] },
      render: { wind: [0.007, 0.06, 4.7], trans: 0.6, atlas: 'maple' },
      wood: { stiffness: 1.3 },
      // grown alone: a short, stout bole and many ascending limbs in a broad, rounded-oval dome
      open: { limbs: 13, lift: 0.6, arch: 0.06, drop: 0.1, base: 0.16, width: 1.6, fork: 0.8, table: [0.8, 0.97, 1, 0.84, 0.4] },
    },
    rmaple: {
      name: 'Red Maple', latin: 'Acer rubrum', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [5, 11], mature: [15, 23], senescent: [16, 24] },
      trunk: { dbh: 0.42, taper: 0.75, flare: 0.3, curvature: 0.18, lean: 2, irregularity: 0.25, buttresses: 4, buttress: 0.25, roots: 4, rootLength: 1.0 },
      crown: { shape: 'oval', base: 0.32, width: 0.55, asymmetry: 0.2 },
      branching: { arrangement: 'opposite', forkHeight: 0.42, stems: [2, 3], stemAngle: 24, levels: 4, childDensity: [0, 2.0, 2.8, 3.2], childAngle: [0, 40, 46, 52], lengthRatio: [0, 0.48, 0.42, 0.36], radiusRatio: 0.52, mortality: 0.08, lenVar: 0.28, gnarl: 0.16, phototropism: 0.35 },
      foliage: { kind: 'leaf', leaf: 0.09, density: 1, start: 0.35, spacing: 0.11 },
      colors: { summer: [[0.16, 0.29, 0.11], [0.31, 0.45, 0.17]], autumn: [[0.62, 0.08, 0.05], [0.88, 0.30, 0.07]], spring: [[0.34, 0.24, 0.12], [0.48, 0.52, 0.20]] },
      bark: { layer: 4, tint: [0.84, 0.84, 0.87], color: [0.45, 0.45, 0.45] },
      render: { wind: [0.008, 0.07, 5.0], trans: 0.6, atlas: 'redmaple' },
      wood: { stiffness: 2.2 },
      open: { limbs: 11, lift: 0.66, arch: 0.04, drop: 0.06, base: 0.17, width: 1.4, fork: 0.78, table: [0.7, 0.94, 1, 0.8, 0.34] }, // an upright oval
    },
    ybirch: {
      name: 'Yellow Birch', latin: 'Betula alleghaniensis', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [5, 11], mature: [17, 24], senescent: [18, 25] },
      trunk: { dbh: 0.5, taper: 0.72, flare: 0.35, curvature: 0.28, lean: 3, irregularity: 0.35, buttresses: 4, buttress: 0.35, roots: 4, rootLength: 1.2 }, // yellow birch: often on stilted roots
      crown: { shape: 'round', base: 0.34, width: 0.62, asymmetry: 0.28 },
      branching: { arrangement: 'alternate', forkHeight: 0.46, stems: [2, 4], stemAngle: 32, levels: 4, childDensity: [0, 2.0, 2.8, 3.6], childAngle: [0, 46, 48, 50], lengthRatio: [0, 0.5, 0.42, 0.36], radiusRatio: 0.5, mortality: 0.1, lenVar: 0.35, gnarl: 0.3, phototropism: 0.25 },
      foliage: { kind: 'leaf', leaf: 0.085, density: 1, start: 0.35, spacing: 0.1 },
      colors: { summer: [[0.18, 0.31, 0.11], [0.34, 0.47, 0.17]], autumn: [[0.72, 0.56, 0.09], [0.92, 0.78, 0.24]], spring: [[0.26, 0.40, 0.12], [0.50, 0.62, 0.22]] },
      bark: { layer: 6, tint: [1.0, 0.98, 0.94], color: [0.72, 0.58, 0.32] },
      render: { wind: [0.008, 0.075, 5.2], trans: 0.65, atlas: 'birch' },
      wood: { stiffness: 0.75 },
      open: { limbs: 10, lift: 0.42, arch: 0.14, drop: 0.16, base: 0.16, width: 1.35, fork: 0.68, table: [0.92, 1, 0.94, 0.7, 0.3], stiffness: 2.2 }, // broad, irregular, low-domed, long crooked limbs
    },
    wbirch: {
      name: 'White Birch', latin: 'Betula papyrifera', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [5, 11], mature: [14, 21], senescent: [15, 22] },
      trunk: { dbh: 0.28, taper: 0.8, flare: 0.18, curvature: 0.2, lean: 3, irregularity: 0.18 },
      crown: { shape: 'narrowoval', base: 0.45, width: 0.42, asymmetry: 0.2 },
      branching: { arrangement: 'alternate', forkHeight: 0.66, stems: [1, 2], stemAngle: 16, levels: 4, childDensity: [0, 2.6, 3.2, 4.2], childAngle: [0, 38, 44, 50], lengthRatio: [0, 0.42, 0.4, 0.36], radiusRatio: 0.45, mortality: 0.1, lenVar: 0.25, gnarl: 0.14, phototropism: 0.45, pendulous: 0.3 },
      foliage: { kind: 'leaf', leaf: 0.062, density: 0.78, start: 0.4, spacing: 0.09 },
      colors: { summer: [[0.20, 0.33, 0.12], [0.36, 0.50, 0.19]], autumn: [[0.76, 0.62, 0.12], [0.95, 0.83, 0.30]], spring: [[0.28, 0.44, 0.13], [0.52, 0.66, 0.24]] },
      bark: { layer: 3, tint: [1.02, 1.0, 0.97], color: [0.88, 0.87, 0.84] },
      render: { wind: [0.01, 0.09, 5.6], trans: 0.7, atlas: 'birch' },
      wood: { stiffness: 0.35, evenness: 0 },
      open: { limbs: 9, lift: 0.72, arch: 0.2, drop: 0.1, base: 0.22, width: 1.3, fork: 0.86, table: [0.66, 0.92, 1, 0.78, 0.32], stiffness: 1.6 }, // narrow, ascending limbs bowing out at their ends
    },
  };

  /* SHRUBS grow with the same engine as the trees: a very short stock dividing low into many stems, each branching and
   * carrying leaf clusters at its own scale. They are kept apart from TREE_PRESETS so that whatever lists the trees (the
   * Forest's species, the stand compositions, collisions) does not take a blueberry for one. Heights are in metres; the
   * stages are a young, a part-grown, a full-grown and an old, leggy bush. */
  const shrub = (name, latin, h, o) => {
    const B = Object.assign({ arrangement: 'alternate', forkHeight: 0.07, stems: [5, 8], stemAngle: 26, levels: 3, childDensity: [0, 2.6, 3.4, 4.2], childAngle: [0, 40, 46, 52], lengthRatio: [0, 0.5, 0.44, 0.38], radiusRatio: 0.5, mortality: 0.08, lenVar: 0.35, gnarl: 0.3, phototropism: 0.3 }, o.branching || {});
    return { name, latin, type: 'broadleaf', shrub: true,
      height: { sapling: [h[0] * 0.35, h[0] * 0.6], juvenile: [h[0] * 0.65, h[0]], mature: h, senescent: [h[1] * 0.95, h[1] * 1.2] },
      trunk: Object.assign({ dbh: 0.012 * (h[0] + h[1]), taper: 0.7, flare: 0.05, curvature: 0.3, lean: 4, irregularity: 0.3 }, o.trunk || {}),
      crown: Object.assign({ shape: 'round', base: 0.12, width: 0.85, asymmetry: 0.3 }, o.crown || {}), branching: B,
      foliage: Object.assign({ kind: 'leaf', leaf: 0.05, density: 1.15, start: 0.25, spacing: 0.08 }, o.foliage || {}),
      colors: o.colors, bark: o.bark || { layer: 4, tint: [0.55, 0.5, 0.46], color: [0.33, 0.29, 0.26] },
      render: Object.assign({ wind: [0.014, 0.06, 4.6], trans: 0.6, atlas: 'birch' }, o.render || {}), wood: Object.assign({ stiffness: 0.6 }, o.wood || {}) };
  };
  const SHRUB_PRESETS = {
    alder: shrub('Speckled Alder', 'Alnus incana', [2.6, 4.6], { branching: { stems: [5, 8], stemAngle: 20, childAngle: [0, 34, 44, 50], gnarl: 0.34 }, crown: { base: 0.3, width: 0.7 }, foliage: { leaf: 0.075, density: 1.05, start: 0.3 },
      colors: { summer: [[0.14, 0.27, 0.10], [0.28, 0.42, 0.15]], autumn: [[0.30, 0.34, 0.12], [0.50, 0.46, 0.18]], spring: [[0.24, 0.38, 0.12], [0.46, 0.58, 0.20]] }, bark: { layer: 3, tint: [0.5, 0.48, 0.46], color: [0.30, 0.28, 0.27] } }),
    witherod: shrub('Witherod (Wild Raisin)', 'Viburnum nudum var. cassinoides', [1.4, 3], { branching: { arrangement: 'opposite', stems: [4, 7], stemAngle: 24 }, foliage: { leaf: 0.08, density: 1.1 },
      colors: { summer: [[0.13, 0.29, 0.09], [0.27, 0.46, 0.14]], autumn: [[0.52, 0.16, 0.14], [0.78, 0.36, 0.22]], spring: [[0.30, 0.40, 0.14], [0.52, 0.60, 0.22]] } }),
    hobblebush: shrub('Hobblebush', 'Viburnum lantanoides', [1.1, 2.2], { branching: { arrangement: 'opposite', stems: [3, 5], stemAngle: 42, levels: 2, childDensity: [0, 1.8, 2.4, 3], pendulous: 0.45, gnarl: 0.2 }, crown: { base: 0.1, width: 1.25 },
      foliage: { leaf: 0.15, density: 0.8, start: 0.3 }, colors: { summer: [[0.15, 0.30, 0.10], [0.32, 0.48, 0.16]], autumn: [[0.55, 0.26, 0.16], [0.80, 0.50, 0.30]], spring: [[0.30, 0.42, 0.14], [0.54, 0.62, 0.24]] } }),
    mtnholly: shrub('Mountain Holly', 'Ilex mucronata', [1.6, 3.2], { branching: { stems: [4, 6], stemAngle: 18, childAngle: [0, 46, 50, 54] }, crown: { base: 0.2, width: 0.7 }, foliage: { leaf: 0.045, density: 1.2 },
      colors: { summer: [[0.17, 0.31, 0.13], [0.33, 0.47, 0.20]], autumn: [[0.62, 0.52, 0.12], [0.86, 0.74, 0.26]], spring: [[0.28, 0.42, 0.15], [0.50, 0.62, 0.24]] }, bark: { layer: 4, tint: [0.50, 0.42, 0.50], color: [0.30, 0.25, 0.30] } }),
    blueberry: shrub('Lowbush Blueberry', 'Vaccinium angustifolium', [0.22, 0.5], { branching: { stems: [7, 11], stemAngle: 34, lengthRatio: [0, 0.55, 0.46, 0.4], gnarl: 0.4 }, crown: { base: 0.05, width: 1.3 }, foliage: { leaf: 0.022, density: 1.5, start: 0.15 },
      colors: { summer: [[0.16, 0.30, 0.11], [0.34, 0.48, 0.17]], autumn: [[0.62, 0.10, 0.08], [0.88, 0.26, 0.14]], spring: [[0.30, 0.42, 0.14], [0.52, 0.60, 0.22]] }, bark: { layer: 4, tint: [0.50, 0.44, 0.30], color: [0.32, 0.28, 0.18] } }),
    huckleberry: shrub('Black Huckleberry', 'Gaylussacia baccata', [0.45, 0.95], { branching: { stems: [6, 9], stemAngle: 30, gnarl: 0.36 }, crown: { base: 0.1, width: 1.05 }, foliage: { leaf: 0.035, density: 1.35, start: 0.2 },
      colors: { summer: [[0.17, 0.31, 0.09], [0.36, 0.50, 0.15]], autumn: [[0.50, 0.07, 0.07], [0.76, 0.18, 0.12]], spring: [[0.34, 0.44, 0.13], [0.58, 0.62, 0.22]] } }),
    laurel: shrub('Sheep Laurel (Lambkill)', 'Kalmia angustifolia', [0.4, 0.95], { branching: { stems: [5, 8], stemAngle: 24, pendulous: 0.35 }, crown: { base: 0.2, width: 0.9 }, foliage: { leaf: 0.04, density: 1.15, start: 0.4 },
      colors: { summer: [[0.12, 0.25, 0.14], [0.26, 0.40, 0.24]], autumn: [[0.14, 0.25, 0.14], [0.30, 0.40, 0.22]], spring: [[0.14, 0.27, 0.15], [0.30, 0.44, 0.26]] }, bark: { layer: 4, tint: [0.52, 0.40, 0.30], color: [0.34, 0.25, 0.18] } }),
    rhodora: shrub('Rhodora', 'Rhododendron canadense', [0.5, 1.15], { branching: { stems: [5, 9], stemAngle: 16, childAngle: [0, 30, 38, 46] }, crown: { base: 0.3, width: 0.75 }, foliage: { leaf: 0.04, density: 1.1, start: 0.45 },
      colors: { summer: [[0.20, 0.31, 0.19], [0.38, 0.48, 0.30]], autumn: [[0.46, 0.36, 0.16], [0.66, 0.52, 0.26]], spring: [[0.30, 0.40, 0.22], [0.50, 0.58, 0.34]] } }),
  };
    // A low, many-stemmed tree grown with the shrubs' recipe: its stems arch out from the base and down into the mud, as the prop roots
    // of a red mangrove do, under a dense round crown of thick, glossy leaves. For the planet's tropical coasts.
  TREE_PRESETS.mangrove = Object.assign(shrub('Red Mangrove', 'Rhizophora mangle', [4.5, 8], { branching: { stems: [7, 11], stemAngle: 44, forkHeight: 0.03, childAngle: [0, 30, 40, 48], lengthRatio: [0, 0.55, 0.46, 0.4], gnarl: 0.5 },
      trunk: { curvature: 0.55, irregularity: 0.4 }, crown: { shape: 'round', base: 0.4, width: 1.05, asymmetry: 0.25 }, foliage: { leaf: 0.1, density: 1.25, start: 0.45 },
      colors: { summer: [[0.08, 0.22, 0.09], [0.2, 0.36, 0.13]], autumn: [[0.1, 0.24, 0.1], [0.24, 0.38, 0.14]], spring: [[0.1, 0.26, 0.1], [0.24, 0.4, 0.15]] },
      bark: { layer: 4, tint: [0.62, 0.52, 0.46], color: [0.36, 0.3, 0.26] }, render: { wind: [0.006, 0.05, 4.2], trans: 0.45, atlas: 'maple' } }), { shrub: false });
  /* CACTI, for the planet's cactus desert. Not grown from a branching skeleton: a columnar cactus is a ribbed column, rounded at
   * the top, and (a saguaro, once it is some metres tall) a few arms that leave the stem near level, turn up at an elbow and
   * stand parallel to it (cactusSkeleton, meshCactus). `cactus` holds the ribs (count, depth) and the arms (from what height
   * they come, and how many at most); trunk.dbh is the column's diameter at the nominal height. No foliage: the "bark" is
   * the green, waxy skin. */
  const cactus = (name, latin, h, dbh, c, bark) => Object.assign(shrub(name, latin, h, { trunk: { dbh, taper: 0.95, flare: 0, curvature: 0.15, lean: 3, irregularity: 0.1 }, colors: { summer: [bark.color, bark.color], autumn: [bark.color, bark.color], spring: [bark.color, bark.color] }, bark, render: { wind: [0, 0, 1], trans: 0, atlas: 'birch' } }), { shrub: false, cactus: c });
  TREE_PRESETS.saguaro = cactus('Saguaro', 'Carnegiea gigantea', [7, 12], 0.62, { ribs: 12, rib: 0.07, armFrom: 4, arms: 5 }, { layer: 4, tint: [0.42, 0.52, 0.36], color: [0.24, 0.33, 0.19] });
  TREE_PRESETS.saguaro.height.sapling = [0.8, 1.6]; TREE_PRESETS.saguaro.height.juvenile = [2.5, 4.5]; // a saguaro grows slowly: decades before its first arm
  SHRUB_PRESETS.barrel = Object.assign(cactus('Barrel Cactus', 'Ferocactus wislizeni', [0.7, 1.5], 0.72, { ribs: 22, rib: 0.06, armFrom: Infinity, arms: 0 }, { layer: 4, tint: [0.46, 0.5, 0.36], color: [0.27, 0.34, 0.2] }), { shrub: true });
  SHRUB_PRESETS.creosote = shrub('Creosote Bush', 'Larrea tridentata', [1, 2.2], { branching: { stems: [7, 12], stemAngle: 30, childAngle: [0, 34, 40, 46], lengthRatio: [0, 0.5, 0.42, 0.36], gnarl: 0.4 }, crown: { base: 0.25, width: 0.8 }, foliage: { leaf: 0.02, density: 0.8, start: 0.4 },
    colors: { summer: [[0.24, 0.3, 0.1], [0.42, 0.46, 0.18]], autumn: [[0.26, 0.3, 0.12], [0.44, 0.46, 0.2]], spring: [[0.28, 0.36, 0.1], [0.5, 0.54, 0.2]] }, bark: { layer: 4, tint: [0.5, 0.46, 0.4], color: [0.34, 0.3, 0.26] } });
  /* PALMS, like the cacti, are not grown from a branching skeleton (palmSkeleton, meshPalm): a palm is one unbranched, ringed
   * stem — nearly as thick young as old, straight (date) or leaning and curving up (coconut) — and a crown of fronds from its
   * tip, the youngest standing up in the middle, the oldest hanging. `palm` holds the crown: kind 'feather' (a rachis with
   * two ranks of leaflets) or 'fan' (a stalk and a pleated, split blade); fronds (count) and frondLen (m, on a mature palm);
   * high / low (degrees above the horizon of the youngest and the oldest frond); arch (how far a frond bends over along its
   * length); leaflets (pairs on a feather frond, segments of a fan); leafletLen (m; a fan's blade radius is frondLen less its
   * stalk); vee (degrees the leaflets stand above the frond's plane; negative hangs them); hang (droop of leaflet and segment
   * tips); stalk (share of the frond that is bare petiole); skirt (dead fronds kept hanging against the stem, 0..1). */
  const palmPreset = (name, latin, h, dbh, palm, colors, bark, o = {}) => Object.assign(shrub(name, latin, h, { trunk: Object.assign({ dbh, taper: 0.12, flare: 0.25, curvature: 0.1, lean: 2, irregularity: 0.1 }, o.trunk || {}), crown: { shape: 'round', base: 0.7, width: 0.5, asymmetry: 0.1 },
    foliage: { kind: 'frond', density: 1, start: 0, spacing: 0.1 }, colors, bark, render: Object.assign({ wind: [0.01, 0.07, 2.6], trans: 0.5, atlas: 'birch' }, o.render || {}) }),
    { shrub: false, palm: Object.assign({ kind: 'feather', fronds: 24, frondLen: 4, high: 78, low: -35, arch: 0.9, leaflets: 36, leafletLen: 0.7, vee: 20, hang: 0.3, stalk: 0.12, skirt: 0 }, palm),
      height: { sapling: [Math.max(0.8, h[0] * 0.12), Math.max(1.4, h[0] * 0.22)], juvenile: [h[0] * 0.35, h[0] * 0.6], mature: h, senescent: [h[1] * 0.95, h[1] * 1.2] } });

  /* ================================================================ SPECIES REGISTRY
   * ONE PLACE to add a species: registerSpecies(id, preset, meta) — or a row of a species pack (veg/species-world.js, written by
   * tools/import-treegen.mjs), which registerPack feeds through it. A registered species is grown by the same generator (presetOf),
   * so it is drawn, edited, saved and exported like any other, and it is listed wherever the species are listed from here:
   * allTrees() (the Asset Library, the Vegetation Lab, anything that offers a tree to place) and speciesMeta(id) (names, tags,
   * x-ray colour, inventory code, nominal height, and the hand-tuned species it most resembles: `lookalike`).
   *
   * TREE_PRESETS stays the hand-tuned Acadian list: the Forest's species (app.js VEG_FOREST), the plant communities
   * (ecology.js), the planet's biome mixes and the streamed forest's archetypes (forestlayer.js, a five-bit field) are built from
   * it. A registered species is NOT a forest-layer archetype or a community member: it is an individual to place or scatter.
   * Where a table keyed by species meets one it does not know (a stand's composition, an inventory code, an x-ray colour), it
   * asks lookalike(id) / speciesMeta(id) instead of failing. */
  const WORLD_PRESETS = {}, SPECIES_META = {}, SPECIES_PACKS = [];
  // The hand-tuned species: where they grow and their Nova Scotia forest-inventory code (gis.js NS_SPECIES reads the same codes).
  const ACADIAN = 'north-america canada usa acadian';
  const BUILTIN_META = {
    rspruce: { code: 'RS', regions: ACADIAN, habitats: 'forest mountain temperate' }, bfir: { code: 'BF', regions: ACADIAN, habitats: 'boreal forest mountain' },
    wpine: { code: 'WP', regions: ACADIAN, habitats: 'forest dry temperate' }, rpine: { code: 'RP', regions: ACADIAN, habitats: 'forest dry sandy' }, jpine: { code: 'JP', regions: ACADIAN, habitats: 'boreal barrens dry' },
    hemlock: { code: 'EH', regions: ACADIAN, habitats: 'forest shade ravine' }, bspruce: { code: 'BS', regions: ACADIAN, habitats: 'boreal bog wetland' }, wspruce: { code: 'WS', regions: ACADIAN, habitats: 'boreal coastal old-field' },
    tamarack: { code: 'TL', regions: ACADIAN, habitats: 'boreal bog wetland' }, smaple: { code: 'SM', regions: ACADIAN, habitats: 'forest temperate upland' }, rmaple: { code: 'RM', regions: ACADIAN, habitats: 'forest wetland temperate' },
    ybirch: { code: 'YB', regions: ACADIAN, habitats: 'forest temperate' }, wbirch: { code: 'WB', regions: ACADIAN, habitats: 'boreal forest pioneer' },
    mangrove: { regions: 'north-america central-america south-america africa tropical', habitats: 'coastal mangrove wetland' }, saguaro: { regions: 'north-america usa mexico', habitats: 'desert dry' },
  };
  const presetOf = (id) => TREE_PRESETS[id] || SHRUB_PRESETS[id] || WORLD_PRESETS[id] || (garden && garden.presets[id]);
  let allCache = null;
  /** Every tree species: the hand-tuned ones first, then the registered ones in the order they were registered. */
  function allTrees() { return allCache || (allCache = Object.assign({}, TREE_PRESETS, WORLD_PRESETS)); }
  // A stable x-ray hue for a species that has none of its own: from its id, conifers toward blue-green, broadleaves toward yellow-red.
  function hueColour(id, conifer) {
    const h = (hashSeed('xray', id) % 1000) / 1000, hue = conifer ? 0.38 + 0.3 * h : (0.92 + 0.36 * h) % 1, s = 0.62, v = 0.55 + 0.35 * ((hashSeed('xray2', id) % 100) / 100);
    const f = (n) => { const k = (n + hue * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)].map((x) => Math.round(x * 100) / 100);
  }
  /** Register a tree species. `preset` is a full preset in TREE_PRESETS' schema; `meta` (all optional): regions, habitats, traits
   * (space-separated words), lookalike (a hand-tuned species id), xray [r, g, b], code (an inventory code), fallbackH (m), source. */
  function registerSpecies(id, preset, meta = {}) {
    if (!id || !/^[a-z][a-z0-9_]*$/.test(id)) throw new Error('Species id must be lower-case letters, digits and _: ' + id);
    if (TREE_PRESETS[id] || SHRUB_PRESETS[id]) throw new Error('Species ' + id + ' is a built-in species');
    for (const k of ['name', 'type', 'height', 'trunk', 'crown', 'branching', 'foliage', 'colors', 'bark', 'render']) if (preset[k] == null) throw new Error('Species ' + id + ': the preset has no ' + k);
    if (preset.type !== 'conifer' && preset.type !== 'broadleaf') throw new Error('Species ' + id + ': type must be conifer or broadleaf');
    for (const st of STAGES) if (!Array.isArray(preset.height[st]) || !(preset.height[st][1] >= preset.height[st][0])) throw new Error('Species ' + id + ': height.' + st);
    if (meta.lookalike && !TREE_PRESETS[meta.lookalike]) throw new Error('Species ' + id + ': lookalike ' + meta.lookalike + ' is not a built-in species');
    WORLD_PRESETS[id] = preset; SPECIES_META[id] = Object.assign({}, meta); allCache = null;
    return preset;
  }
  /** Register every species of a pack: { source, version, licence, species: [{ id, preset, meta }] }. Returns how many. */
  function registerPack(pack) {
    if (!pack || !Array.isArray(pack.species) || SPECIES_PACKS.some((p) => p.source === pack.source && p.version === pack.version)) return 0;
    let n = 0; for (const s of pack.species) { if (WORLD_PRESETS[s.id]) continue; registerSpecies(s.id, s.preset, Object.assign({ source: pack.source }, s.meta)); n++; }
    SPECIES_PACKS.push({ source: pack.source, version: pack.version, licence: pack.licence, url: pack.url, count: n });
    return n;
  }
  /** What is known about a species beyond its preset; never null for a tree or shrub the engine can grow. */
  function speciesMeta(id) {
    const p = presetOf(id); if (!p) return null;
    const m = SPECIES_META[id] || BUILTIN_META[id] || (p.garden ? { habitats: 'garden allotment', traits: p.group } : {}), con = p.type === 'conifer';
    return { id, name: p.name, latin: p.latin || '', type: p.type, shrub: !!p.shrub, builtin: !WORLD_PRESETS[id], regions: m.regions || '', habitats: m.habitats || '', traits: m.traits || '',
      lookalike: WORLD_PRESETS[id] ? (m.lookalike || (con ? 'rspruce' : 'smaple')) : id, xray: m.xray || hueColour(id, con), code: m.code || '', fallbackH: m.fallbackH || nominalHeight(p, 'mature'), source: m.source || '' };
  }
  /** The hand-tuned species a table that only knows those should use for this one (itself, for a hand-tuned species). */
  const lookalike = (id) => (WORLD_PRESETS[id] ? speciesMeta(id).lookalike : id);
  const isConifer = (id) => { const p = presetOf(id); return !!p && p.type === 'conifer'; };

  // Growth-stage modifiers: what changes as a tree ages, applied on top of the species preset.
  const STAGE_MODS = {
    sapling: { crownBase: 0, widthMul: 1.15, levelsDelta: -1, dbhMul: 0.8, foliageMul: 1.1, mortalityMul: 0.2, internodeMul: 0.55, irregMul: 0.6, leafMul: 1.15, broken: 0, forkMul: 1.25, apicalMin: 1, roots: 0 },
    juvenile: { crownBase: 0.55, widthMul: 0.95, levelsDelta: 0, dbhMul: 0.9, foliageMul: 1.05, mortalityMul: 0.6, internodeMul: 0.8, irregMul: 0.8, leafMul: 1.05, broken: 0, forkMul: 1.1, apicalMin: 0.9, roots: 0 },
    mature: { crownBase: 1, widthMul: 1, levelsDelta: 0, dbhMul: 1, foliageMul: 1, mortalityMul: 1, internodeMul: 1, irregMul: 1, leafMul: 1, broken: 0, forkMul: 1, apicalMin: 0, roots: 0.75 },
    senescent: { crownBase: 1.25, widthMul: 1.05, levelsDelta: 0, dbhMul: 1.35, foliageMul: 0.6, mortalityMul: 2.2, internodeMul: 1, irregMul: 1.7, leafMul: 0.95, broken: 0.6, forkMul: 0.95, apicalMin: 0, roots: 1 },
  };


  /* Growth FORMS: the same species grows very differently by where it stands. A form is applied to the
   * resolved parameters after the growth stage and before the user's own overrides, so it is a starting
   * point that can still be edited. The landscape chooses a tree's form from its surroundings. */
  const GROWTH_FORMS = {
    forest: { name: 'Stand-grown', apply() {} },
    open: { name: 'Open-grown', apply(P, preset) { if (P.openGrown) return; if (openScaffold(P, preset)) return; P.crown.base *= preset.openConifer ? preset.openConifer.base : 0.4; P.crown.width *= preset.openConifer ? preset.openConifer.width : 1.3; /* (1.86: `openConifer` { base, width }, a species' own — a red pine in the open keeps a narrow oval on a clear bole) */ P._dbhMul *= OPEN_DBH.conifer; P.branching.lengthRatio[1] *= 1.1; P.foliage.density *= 1.1; if (P.foliage.kind === 'fascicle') { P.foliage.lateral = (P.foliage.lateral || 1) * 0.6; P.branching.childDensity[2] *= 0.8; } } }, // (a pine crowned to the ground has twice the shoots: fewer short-shoot tufts each, to stay in the budget)
    spire: { name: 'Spire (dense stand)', conifer: true, apply(P) { P.crown.width *= 0.7; P.crown.base = Math.min(0.75, P.crown.base + 0.12); P.branching.droop = Math.min(1, (P.branching.droop || 0) + 0.2); } },
    suppressed: { name: 'Suppressed (understorey)', apply(P) { P.crown.base = Math.min(0.72, P.crown.base + 0.22); P.crown.width *= 0.75; P.branching.childDensity[1] *= 0.6; P.foliage.density *= 0.7; P.trunk.curvature = Math.min(1, P.trunk.curvature + 0.25); P._dbhMul *= 0.75; } },
    slender: { name: 'Slender pole', broadleaf: true, apply(P) { P.branching.forkHeight = Math.min(0.88, P.branching.forkHeight + 0.2); P.crown.width *= 0.7; P.crown.base = Math.min(0.8, P.crown.base + 0.12); } },
    forked: { name: 'Low fork', broadleaf: true, apply(P) { P.branching.forkHeight = Math.max(0.18, P.branching.forkHeight * 0.45); P.branching.stems = [2, 3]; P.crown.width *= 1.1; } },
    // Barrens, bogs and exposed rock: a tree that has stood for decades and is still a few metres tall — a thick, crooked stem,
    // wide for its height, green to the ground, lopsided away from the wind.
    stunted: { name: 'Stunted (barren, bog)', apply(P) { P.heightM *= 0.62; P._dbhMul *= 1.7; P.crown.base *= 0.2; P.crown.width *= 1.45; P.crown.asymmetry = Math.min(0.85, P.crown.asymmetry + 0.35); P.trunk.curvature = Math.min(1, P.trunk.curvature + 0.35); P.trunk.irregularity = Math.min(1, P.trunk.irregularity + 0.3); P.trunk.lean += 5; P.branching.gnarl += 0.1; P.foliage.density *= 1.2; P.branching.mortality = Math.min(0.95, P.branching.mortality + 0.12); } },
    crooked: { name: 'Crooked', apply(P) { P.trunk.curvature = Math.min(1, P.trunk.curvature + 0.45); P.trunk.irregularity = Math.min(1, P.trunk.irregularity + 0.3); P.trunk.lean += 4; P.branching.gnarl += 0.08; P.crown.asymmetry = Math.min(0.8, P.crown.asymmetry + 0.25); } },
  };
  /* OPEN-GROWN BROADLEAVES. A maple or a birch that grew alone is not the forest tree with a lower crown: its stem divides into a
   * few heavy SCAFFOLD LIMBS low down, which rise and spread into a broad, deep crown that comes down to within a fifth or so of
   * the ground, on a stout trunk. So the open form of a hand-tuned broadleaf sets it out on scaffold limbs (`branching.scaffold`,
   * as the imported species are), from the species' own `open` hints — { limbs, lift, arch, drop, base, width (× its forest
   * crown's), fork, table (the outline, base to top), dbh (× its forest girth) } — with the branching thinned as the importer thins
   * an open-grown recipe's (an open-grown limb is three times as long as a forest tree's, and divides less often per metre). A
   * multi-stemmed tree (red mangrove) and the shrubs keep the old open form. A seedling is too small for scaffolds. */
  const OPEN_DBH = { conifer: 1.4, broadleaf: 1.65 };
  function openScaffold(P, preset) {
    const B = P.branching;
    if (P.type !== 'broadleaf' || P.shrub || P.palm || P.cactus || (B.scaffold && B.scaffold.limbs > 0) || (B.stems && B.stems[0] >= 4) || P.stage === 'sapling') return false;
    const o = Object.assign({ limbs: 10, lift: 0.55, arch: 0.08, drop: 0.1, tiers: 0, base: 0.2, width: 1.45, fork: 0.8, dbh: OPEN_DBH.broadleaf, table: [0.82, 0.97, 1, 0.8, 0.36] }, preset.open || {});
    const k = preset.crown.base > 0 ? P.crown.base / preset.crown.base : 1; // the stage's own move of the crown base (a juvenile's is lower)
    B.scaffold = { limbs: o.limbs, lift: o.lift, arch: o.arch, drop: o.drop, tiers: o.tiers };
    P.crown.base = clamp(o.base * Math.min(1, k), 0.05, 0.5); P.crown.width *= o.width; P.crown.shape = 'table'; P.crown.table = o.table.slice();
    B.forkHeight = clamp(Math.max(o.fork, P.crown.base + 0.2), 0.3, 0.9); B.stems = [2, 3]; B.stemAngle = Math.round(clamp(46 - 34 * o.lift, 14, 40));
    const ca = clamp(70 - 40 * o.lift, 30, 62) - B.childAngle[1];
    B.childAngle = B.childAngle.map((a, i) => (i ? Math.round(clamp(a + ca * (i === 1 ? 1 : 0.5), 28, 66)) : 0));
    B.childDensity = B.childDensity.map((v, i) => v * (i === 1 ? 0.56 : i === 2 ? 0.72 : 0.68));
    B.phototropism = clamp(0.2 + 0.3 * o.lift, 0.2, 0.5); delete B.laterals;
    P._dbhMul *= o.dbh; P.foliage.density *= 1.1;
    P.wood.stiffness = Math.max(P.wood.stiffness, o.stiffness || 3); // (stiff enough to hold the rise its `lift` gives it)
    return true;
  }
  const formsFor = (type) => Object.keys(GROWTH_FORMS).filter((k) => !(GROWTH_FORMS[k].conifer && type !== 'conifer') && !(GROWTH_FORMS[k].broadleaf && type !== 'broadleaf'));

  /* Editable parameter schema (what the panel draws and the JSON preset export carries). The
   * keys are paths into the resolved parameters; the UI never hard-codes a species. */
  const TREE_SCHEMA = [
    { key: 'heightM', label: 'Height', unit: 'm', min: 0.5, max: 40, step: 0.5, group: 'Trunk' },
    { key: 'trunk.dbh', label: 'DBH (at this height)', unit: 'm', min: 0.01, max: 1.5, step: 0.01, group: 'Trunk' },
    { key: 'trunk.taper', label: 'Trunk taper', min: 0.4, max: 1.4, step: 0.02, group: 'Trunk' },
    { key: 'trunk.flare', label: 'Root flare', min: 0, max: 0.8, step: 0.02, group: 'Trunk' },
    { key: 'trunk.buttresses', label: 'Buttress ridges', min: 0, max: 10, step: 1, group: 'Trunk' },
    { key: 'trunk.buttress', label: 'Buttress strength', min: 0, max: 1, step: 0.02, group: 'Trunk' },
    { key: 'trunk.roots', label: 'Surface roots', min: 0, max: 10, step: 1, group: 'Trunk' },
    { key: 'trunk.rootLength', label: 'Surface root length', unit: 'm', min: 0.2, max: 4, step: 0.05, group: 'Trunk' },
    { key: 'trunk.curvature', label: 'Trunk curvature', min: 0, max: 1, step: 0.02, group: 'Trunk' },
    { key: 'trunk.lean', label: 'Trunk lean', unit: '°', min: 0, max: 20, step: 0.5, group: 'Trunk' },
    { key: 'trunk.irregularity', label: 'Trunk irregularity', min: 0, max: 1, step: 0.02, group: 'Trunk' },
    { key: 'crown.base', label: 'Branch initiation height', unit: '× H', min: 0, max: 0.85, step: 0.01, group: 'Crown' },
    { key: 'crown.width', label: 'Crown width', unit: '× H', min: 0.08, max: 1.2, step: 0.01, group: 'Crown' },
    { key: 'crown.asymmetry', label: 'Crown asymmetry', min: 0, max: 0.8, step: 0.02, group: 'Crown' },
    { key: 'branching.internode', label: 'Whorl / node spacing', unit: 'm', min: 0.1, max: 1.5, step: 0.02, group: 'Branches', conifer: true },
    { key: 'branching.childDensity.1', label: 'Branching frequency', unit: '/m', min: 0.5, max: 8, step: 0.1, group: 'Branches' },
    { key: 'branching.lengthRatio.1', label: 'Branch length', min: 0.15, max: 0.8, step: 0.01, group: 'Branches' },
    { key: 'branching.inclBase', label: 'Lower branch angle', unit: '°', min: 30, max: 130, step: 1, group: 'Branches', conifer: true },
    { key: 'branching.inclTop', label: 'Upper branch angle', unit: '°', min: 20, max: 110, step: 1, group: 'Branches', conifer: true },
    { key: 'branching.childAngle.1', label: 'Branch inclination', unit: '°', min: 10, max: 85, step: 1, group: 'Branches' },
    { key: 'branching.droop', label: 'Branch droop', min: 0, max: 1, step: 0.02, group: 'Branches' },
    { key: 'branching.upturn', label: 'Tip upturn', min: 0, max: 1, step: 0.02, group: 'Branches', conifer: true },
    { key: 'branching.apical', label: 'Apical dominance', min: 0, max: 1, step: 0.02, group: 'Branches', conifer: true },
    { key: 'branching.forkHeight', label: 'Fork height', unit: '× H', min: 0.15, max: 0.9, step: 0.01, group: 'Branches', broadleaf: true },
    { key: 'wood.evenness', label: 'Thickness evenness (0 = Leonardo)', min: 0, max: 1, step: 0.05, group: 'Wood' },
    { key: 'wood.stiffness', label: 'Wood stiffness', unit: '×', min: 0.1, max: 8, step: 0.05, group: 'Wood' },
    { key: 'wood.leafLoad', label: 'Foliage weight', unit: '×', min: 0, max: 3, step: 0.05, group: 'Wood' },
    { key: 'branching.mortality', label: 'Branch mortality', min: 0, max: 1, step: 0.02, group: 'Branches' },
    { key: 'branching.gnarl', label: 'Branch irregularity', min: 0, max: 0.6, step: 0.01, group: 'Branches' },
    { key: 'foliage.density', label: 'Foliage density', min: 0.1, max: 2, step: 0.05, group: 'Foliage' },
    { key: 'foliage.needle', label: 'Needle length', unit: 'm', min: 0.006, max: 0.18, step: 0.002, group: 'Foliage', conifer: true },
    { key: 'foliage.leaf', label: 'Leaf size', unit: 'm', min: 0.03, max: 0.25, step: 0.005, group: 'Foliage', broadleaf: true },
    { key: 'variation', label: 'Randomization strength', min: 0, max: 1, step: 0.05, group: 'Variation' },
    // Palms (a preset with a `palm` block): schemaFor shows these with the trunk's, in place of the branching and foliage ones.
    { key: 'palm.fronds', label: 'Fronds', min: 6, max: 60, step: 1, group: 'Crown', palm: true },
    { key: 'palm.frondLen', label: 'Frond length', unit: 'm', min: 0.5, max: 7, step: 0.1, group: 'Crown', palm: true },
    { key: 'palm.arch', label: 'Frond arch', min: 0, max: 1.6, step: 0.02, group: 'Crown', palm: true },
    { key: 'palm.high', label: 'Youngest frond angle', unit: '°', min: 30, max: 90, step: 1, group: 'Crown', palm: true },
    { key: 'palm.low', label: 'Oldest frond angle', unit: '°', min: -85, max: 40, step: 1, group: 'Crown', palm: true },
    { key: 'palm.leaflets', label: 'Leaflet pairs / fan segments', min: 8, max: 60, step: 1, group: 'Foliage', palm: true },
    { key: 'palm.leafletLen', label: 'Leaflet length', unit: 'm', min: 0.1, max: 1.5, step: 0.02, group: 'Foliage', palm: true },
    { key: 'palm.hang', label: 'Leaflet droop', min: 0, max: 1, step: 0.02, group: 'Foliage', palm: true },
    { key: 'palm.skirt', label: 'Dead frond skirt', min: 0, max: 1, step: 0.02, group: 'Foliage', palm: true },
  ];
  const PALM_KEYS = new Set(['heightM', 'trunk.dbh', 'trunk.taper', 'trunk.flare', 'trunk.curvature', 'trunk.lean', 'foliage.density', 'variation']);
  /** The schema entries that apply to a species: by its type (conifer / broadleaf), and a palm's own in place of the branching ones. */
  function schemaFor(speciesId) {
    const p = presetOf(speciesId); if (!p) return [];
    if (p.garden) return garden.schema;
    if (p.palm) return TREE_SCHEMA.filter((f) => f.palm || PALM_KEYS.has(f.key));
    return TREE_SCHEMA.filter((f) => !f.palm && !(f.conifer && p.type !== 'conifer') && !(f.broadleaf && p.type !== 'broadleaf'));
  }

  /* ------------------------------------------------------------ parameter resolution */
  const deepCopy = (o) => JSON.parse(JSON.stringify(o));
  function getPath(o, key) { return key.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o); }
  function setPath(o, key, val) { const ks = key.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null) a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = val; }
  function mergeDeep(a, b) { for (const k of Object.keys(b || {})) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) mergeDeep(a[k], b[k]); else a[k] = deepCopy(b[k]); } return a; }
  const nominalHeight = (preset, stage) => { const r = preset.height[stage]; return (r[0] + r[1]) / 2; };
  // Allometry: DBH scales with height^1.35 from the species' mature nominal size.
  const dbhFor = (preset, heightM) => preset.trunk.dbh * Math.pow(heightM / nominalHeight(preset, 'mature'), preset.palm ? 0.22 : 1.35); // a palm's stem is nearly its full girth from the start

  /* The full parameter set a tree is grown from: preset → stage → random envelope → user overrides.
   * Overrides win over everything (they are what the user typed); the envelope varies only what
   * was not overridden. */
  function resolveTreeParams(speciesId, opts = {}) {
    const preset = presetOf(speciesId); if (!preset) throw new Error('Unknown tree species ' + speciesId);
    const stage = opts.stage || 'mature'; if (!STAGE_MODS[stage]) throw new Error('Unknown growth stage ' + stage);
    const seed = opts.seed >>> 0, M = STAGE_MODS[stage];
    if (preset.garden) return garden.resolve(speciesId, stage, seed, opts.params);
    const P = deepCopy(preset); P.id = speciesId; P.stage = stage; P.seed = seed; P.variation = 0.5;
    P.wood = Object.assign({}, WOOD_DEFAULTS[preset.type], preset.wood || {});
    P.trunk = Object.assign({ buttresses: 0, buttress: 0, roots: 0, rootLength: 1.2 }, P.trunk);
    if (opts.physiology === false) P.wood.physics = false; // the shape-only skeleton of earlier versions
    P.heightM = nominalHeight(preset, stage);
    P.crown.base = clamp(preset.crown.base * M.crownBase, 0, 0.85);
    P.crown.width *= M.widthMul;
    P.branching.levels = clamp(preset.branching.levels + M.levelsDelta, 2, 4);
    P.branching.mortality = clamp(preset.branching.mortality * M.mortalityMul, 0, 0.95);
    P.branching.internode = (preset.branching.internode || 0.4) * M.internodeMul;
    P.branching.apical = Math.max(preset.branching.apical ?? 1, M.apicalMin);
    if (P.branching.forkHeight) P.branching.forkHeight = clamp(preset.branching.forkHeight * M.forkMul, preset.shrub ? 0.04 : 0.15, 0.9);
    P.trunk.irregularity = clamp(preset.trunk.irregularity * M.irregMul, 0, 1);
    P.foliage.density *= M.foliageMul;
    if (P.foliage.leaf) P.foliage.leaf *= M.leafMul;
    P.brokenTop = M.broken;
    P.rootAge = M.roots; // how far the buttresses and surface roots a species has (trunk.buttress, trunk.roots) have grown in
    P._dbhMul = 1; P.form = opts.form && GROWTH_FORMS[opts.form] && formsFor(P.type).includes(opts.form) ? opts.form : 'forest';
    GROWTH_FORMS[P.form].apply(P, preset);
    const ov = opts.params || {};
    if (ov.variation != null) P.variation = ov.variation;
    // Random envelope (individual variation), scaled by the randomization strength.
    const r = new Rand(hashSeed('envelope', speciesId, stage, seed)), v = P.variation;
    const jit = (key, amt) => { if (getPath(ov, key) != null) return; setPath(P, key, getPath(P, key) * (1 + amt * v * r.normal() * 0.5)); };
    jit('crown.width', 0.25); jit('crown.asymmetry', 0.6); jit('branching.lengthRatio.1', 0.15); jit('branching.childDensity.1', 0.15); jit('foliage.density', 0.15); jit('trunk.curvature', 0.6);
    if (getPath(ov, 'crown.base') == null) P.crown.base = clamp(P.crown.base + v * r.normal() * 0.05, 0, 0.85);
    P.asymDir = r.range(0, TAU);
    P.leanDir = r.range(0, TAU);
    mergeDeep(P, ov);
    if (ov.heightM == null && opts.heightM) P.heightM = opts.heightM;
    if (getPath(ov, 'trunk.dbh') == null) P.trunk.dbh = dbhFor(preset, P.heightM) * (preset.palm ? 1 : M.dbhMul) * P._dbhMul * (1 + 0.15 * v * r.normal() * 0.5);
    delete P._dbhMul;
    return P;
  }

  /* ------------------------------------------------------------ crown envelope */
  // Relative crown radius (0..~1.2) at relative crown position c (0 = crown base, 1 = top).
  function crownProfile(P, c) {
    c = clamp(c, 0, 1);
    switch (P.crown.shape) {
      case 'conical': return Math.pow(1 - c, 0.92) * (1 + 0.08 * Math.sin(c * Math.PI));
      case 'pyramidal': return Math.pow(1 - c, 1.08) * (c > 0.82 ? 0.55 + 0.45 * (1 - c) / 0.18 : 1);
      case 'broadcone': return Math.pow(1 - c, 0.75) * (0.85 + 0.15 * Math.sin(c * Math.PI));
      case 'spire': {
        const skirt = (P.branching.skirt || 0) * Math.max(0, 1 - c / 0.12), club = (P.branching.club || 0) * Math.exp(-Math.pow((c - 0.86) / 0.06, 2));
        return 0.62 * Math.pow(1 - c, 0.55) + skirt + club;
      }
      case 'irregular': return Math.pow(Math.sin(Math.PI * (0.06 + 0.82 * c)), 0.55) * (c > 0.9 ? Math.max(0.15, (1 - c) / 0.1) : 1);
      case 'oval': return Math.sqrt(Math.max(0, 1 - Math.pow((c - 0.48) / 0.52, 2)));
      case 'round': return Math.sqrt(Math.max(0, 1 - Math.pow((c - 0.44) / 0.56, 2)));
      case 'narrowoval': return Math.sqrt(Math.max(0, 1 - Math.pow((c - 0.5) / 0.5, 2))) * 0.95;
      case 'table': {
        // An outline given as radii at equal steps from the crown base (first) to the top (last), usually five: interpolated
        // smoothly (Catmull-Rom, never below zero) and closed over the last tenth, so the crown ends in a top and not a lid.
        const t = P.crown.table; if (!Array.isArray(t) || t.length < 2) return 1 - c;
        const n = t.length - 1, f = c * n, i = Math.min(n - 1, Math.floor(f)), u = f - i, p0 = t[Math.max(0, i - 1)], p1 = t[i], p2 = t[i + 1], p3 = t[Math.min(n, i + 2)];
        const v = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
        return clamp(v, 0, 1.3) * (c > 0.9 ? Math.sqrt(Math.max(0, 1 - Math.pow((c - 0.9) / 0.1, 2))) * 0.85 + 0.15 * (1 - (c - 0.9) / 0.1) : 1);
      }
      default: return 1 - c;
    }
  }

  /* ================================================================ SKELETON */
  /* Branch node: {id, level, pts:[[x,y,z]], radii:[], dead, terminal, tag}. Every random draw is
   * taken from a stream forked by the branch's id, so adding a twig never reshuffles a limb. */
  const rB = (r) => r.next();
  function growTree(P) {
    const H = P.heightM, rng = new Rand(hashSeed('skeleton', P.id, P.stage, P.seed, P.heightM.toFixed(3))), B = P.branching;
    const branches = [], unitM = 1 / H;
    let nextId = 0;
    const cb = P.crown.base, halfW = P.crown.width / 2;
    const conifer = P.type === 'conifer';
    // ---- trunk
    const rBH = P.trunk.dbh / 2 * unitM, tBH = Math.min(0.5, 1.3 * unitM);
    const taper = P.trunk.taper, rTip = 0.004 * unitM;
    const brokenAt = P.brokenTop > 0 && rng.chance(P.brokenTop) ? rng.range(0.78, 0.92) : 1;
    // A pine may be set out on scaffold limbs (`branching.scaffold`, with `shoots: 'round'`): a stone pine's umbrella, an old Scots pine's
    // rounded head on a tall clear stem. Its stem then divides like a broadleaf's, and its limbs carry the pine's own shoots and tufts.
    const conSC = conifer && B.shoots === 'round' && B.scaffold && B.scaffold.limbs > 0;
    const forkY = conifer && !conSC ? 1 : clamp(B.forkHeight || 0.8, 0.1, 0.92);
    const trunkTop = conifer && !conSC ? brokenAt : forkY;
    const lean = P.trunk.lean * DEG, ld = [Math.cos(P.leanDir), Math.sin(P.leanDir)];
    const irr = P.trunk.irregularity, curv = P.trunk.curvature;
    const ph = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)];
    const trunkAxis = (t) => {
      const sweep = curv * 0.035 * Math.sin(Math.PI * t * 1.2 + ph[0]) + irr * 0.012 * Math.sin(t * 11 + ph[1]);
      const sweep2 = curv * 0.03 * Math.cos(Math.PI * t * 0.9 + ph[2]) + irr * 0.012 * Math.sin(t * 13 + ph[3]);
      let x = Math.tan(lean) * t * ld[0] + sweep, z = Math.tan(lean) * t * ld[1] + sweep2;
      if (P.trunk.nod && t > 0.88) { const k = (t - 0.88) / 0.12; x += P.trunk.nod * k * k * Math.cos(P.asymDir); z += P.trunk.nod * k * k * Math.sin(P.asymDir); }
      return [x, t, z];
    };
    // Radius: a power taper from the breast-height radius, with a root flare at the base.
    const r0 = rBH / Math.pow(1 - tBH, taper);
    const trunkR = (t) => Math.max(rTip, r0 * Math.pow(Math.max(0, 1 - t), taper)) * (1 + P.trunk.flare * Math.exp(-t * H / 0.55));
    const nT = 22, tpts = [], trad = [];
    for (let i = 0; i <= nT; i++) { const t = (i / nT) * trunkTop; tpts.push(trunkAxis(t)); trad.push(trunkR(t)); }
    if (P.trunk.nod) { for (let i = 0; i <= nT; i++) { const t = (i / nT) * trunkTop; if (t > 0.88) tpts[i][1] -= P.trunk.nod * Math.pow((t - 0.88) / 0.12, 2) * 0.5; } }
    const trunk = { id: nextId++, level: 0, pts: tpts, radii: trad, dead: false, terminal: false, broken: brokenAt < 1, tag: 'trunk' };
    branches.push(trunk);
    const at = (pts, rad, u) => { // point, radius and tangent at fraction u along a polyline
      const f = clamp(u, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
      return { p: V.lerp(pts[i], pts[i + 1], k), r: lerp(rad[i], rad[i + 1], k), t: V.norm(V.sub(pts[i + 1], pts[i])) };
    };
    // A tree set out by scaffold limbs (below) has its outline from where those limbs end, not from a profile by height.
    const SC = (!conifer || conSC) && B.scaffold && B.scaffold.limbs > 0 ? B.scaffold : null, scTab = SC && Array.isArray(P.crown.table) && P.crown.table.length > 1 ? P.crown.table : null;
    const scProf = (u) => { if (!scTab) return Math.sqrt(Math.max(0.05, 1 - Math.pow((u - 0.35) / 0.75, 2))); const f = clamp(u, 0, 1) * (scTab.length - 1), i = Math.min(scTab.length - 2, Math.floor(f)); return lerp(scTab[i], scTab[i + 1], f - i); };
    const scRise = (y, u, k) => (1 - y) * ((SC.lift ?? 0.5) * (0.71 + 0.27 * u) + 0.15 * u + 0.115 * k);
    let scEnv = null;
    if (SC) {
      const pts = [[cb * 0.8, scProf(0) * 0.55]];
      for (let i = 0; i <= 10; i++) { const u = i / 10, y = lerp(cb, forkY * 0.985, u), rise = scRise(y, u, 0.5) - halfW * scProf(u) * (SC.drop || 0) * (1 - u) * (1 - u); pts.push([Math.max(pts[pts.length - 1][0] + 1e-4, y + rise * 0.9), scProf(u)]); pts[0][1] = Math.max(pts[0][1], rise < 0.05 ? scProf(0) : 0); }
      // limbs low on the stem end low and wide: the outline below the first limb's end is held out to it
      const y0 = pts[1][0]; pts.splice(1, 0, [Math.min(y0 - 1e-4, lerp(cb, y0, 0.35)), pts[1][1] * 0.9]);
      pts.push([Math.max(pts[pts.length - 1][0] + 0.02, 1.02), 0.1]);
      scEnv = (y) => { if (y <= pts[0][0]) return halfW * pts[0][1]; for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const k = (y - pts[i - 1][0]) / Math.max(1e-6, pts[i][0] - pts[i - 1][0]); return halfW * lerp(pts[i - 1][1], pts[i][1], k * k * (3 - 2 * k)); } return halfW * 0.1; };
    }
    const envelopeR = (y) => { if (scEnv) return scEnv(y) * 1.08; const c = (y - cb) / Math.max(1e-3, 1 - cb); return halfW * crownProfile(P, c); };

    /* Grow one branch as an integrated curve: heading bent by droop (gravity, heavier toward the tip),
     * tip upturn, pendulous tips, phototropism and gnarl; for broadleaves stopped at the crown envelope. */
    function grow(origin, dir, length, rBase, level, opts = {}) {
      const id = nextId++, br = new Rand(hashSeed('branch', P.seed, id)), lm = length * H;
      const segs = clamp(Math.ceil(lm / (level <= 1 ? 0.35 : 0.22)) + 1, level >= 3 ? 2 : 3, level <= 1 ? 14 : 8);
      const step = length / segs, pts = [origin], radii = [rBase];
      let d = V.norm(dir), p = origin, len = 0;
      // With the wood model on, most of the sag comes from the load the branch carries (bendUnderLoad); what is left
      // here is the direction the shoot grew in, before any weight was on it.
      const droop = (B.droop || 0) * (level === 1 ? 1 : 0.6) * (P.wood.physics ? WOOD_GROWN_DROOP : 1), up = level === 1 ? (B.upturn || 0) : (B.upturn || 0) * (conifer && B.shoots === 'round' ? 0.8 : 0.4); // (a pine's shoots turn up at their ends, every year's candle toward the light)
      const pend = (B.pendulous || 0) * (level >= 2 ? 1 : 0.35), photo = conifer ? 0 : (B.phototropism || 0) * (opts.photo ?? 1);
      const gn = (B.gnarl || 0) * (1 + level * 0.5);
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        let bend = -droop * 0.55 * u + up * 0.9 * smoothstep(0.55, 1, u) - pend * 1.1 * smoothstep(0.45, 1, u) * u + photo * 0.5;
        if (opts.arch) bend -= opts.arch * 0.9 + photo * 0.5; // a scaffold limb's bow is its own (no phototropism on top of it)
        d = V.norm(V.add(d, [br.normal() * gn * 0.35, bend * (step * H) / Math.max(0.5, lm * 0.25), br.normal() * gn * 0.35]));
        let np = V.add(p, V.mul(d, step));
        if (!conifer && opts.envelope && level >= 1) {
          const rr = Math.hypot(np[0], np[2]), lim = envelopeR(np[1]) * 1.12 + 0.01;
          if ((rr > lim || np[1] > 1.0) && s > 1) break;
        }
        // A drooping branch that reaches the ground lies along it (layering) instead of going through it.
        if (np[1] < 0.006) { np = [np[0], 0.006 + rB(br) * 0.002, np[2]]; d = V.norm([d[0], Math.max(0.05, Math.abs(d[1])), d[2]]); }
        p = np; pts.push(p); len += step;
        radii.push(Math.max(0.0035 * unitM, rBase * Math.pow(1 - u * 0.92, 0.85)));
      }
      const node = { id, level, pts, radii, dead: !!opts.dead, terminal: true, length: len, tag: opts.tag || '', parent: opts.parent, attach: opts.attach ?? 1 };
      branches.push(node);
      if (!opts.dead && level < P.branching.levels - 1) spawnChildren(node, br);
      return node;
    }

    function spawnChildren(par, br) {
      const L = par.level + 1, lm = par.length * H;
      // Small trees branch more densely per metre than the mature rate (their branches are short).
      const dens = (B.childDensity[L] || 3) * clamp(6 / H, 1, 2.5) * (conifer && B.shoots === 'round' && L === 2 ? 0.64 : 1), n = Math.floor(lm * dens + br.next());
      if (n <= 0) return;
      par.terminal = false;
      const ang = (B.childAngle[L] || 45) * DEG, lr = B.lengthRatio[L] || 0.4;
      let az = br.range(0, TAU), side = br.sign();
      for (let i = 0; i < n; i++) {
        // A pine's inner side shoots die in the shade of the outer ones, so its limbs are bare toward the stem.
        const u = lerp(conifer ? (B.shoots === 'round' && L === 2 ? 0.4 : 0.12) : 0.18, 0.96, (i + br.next() * 0.8) / n);
        const a = at(par.pts, par.radii, u), t = a.t;
        let dir;
        const pairs = B.arrangement === 'opposite' && !conifer ? 2 : 1;
        for (let q = 0; q < pairs; q++) {
          if (conifer && B.shoots === 'round') {
            // Pine: side shoots leave all round the shoot (not in a flat spray) and turn up toward the light.
            const ref = V.perp(t), bin = V.cross(t, ref), radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
            // (`foliage.flat`: a white pine's shoots spread level, so its limbs carry flat layers of foliage with sky between them)
            const fl = P.foliage.flat || 0, rr = [radial[0], radial[1] * (1 - 0.8 * fl), radial[2]];
            dir = V.norm(V.add(V.add(V.mul(t, Math.cos(ang)), V.mul(rr, Math.sin(ang) * 0.85)), [0, (0.22 - 0.2 * (B.droop || 0)) * (1 - 0.6 * fl), 0]));
          } else if (conifer) {
            // Flat sprays: children alternate left/right in the branch's own horizontal-ish plane, angled forward and a little down.
            const sideV = V.norm(V.cross(t, [0, 1, 0])), s2 = side * (q ? -1 : 1);
            dir = V.norm(V.add(V.mul(t, Math.cos(ang)), V.add(V.mul(sideV, s2 * Math.sin(ang)), [0, -0.12 - 0.15 * (B.droop || 0), 0])));
            side = -side;
          } else {
            // Opposite & decussate (pairs, the next pair turned 90°) or alternate on a 2/5 spiral.
            const ref = V.perp(t), bin = V.cross(t, ref), a2 = az + (q ? Math.PI : 0);
            const radial = V.add(V.mul(ref, Math.cos(a2)), V.mul(bin, Math.sin(a2)));
            dir = V.norm(V.add(V.mul(t, Math.cos(ang)), V.mul(radial, Math.sin(ang))));
          }
          const along = conifer ? 1 - 0.55 * u : 1 - 0.35 * u;
          const lenM = par.length * lr * along * (1 + B.lenVar * br.normal() * 0.4);
          if (lenM * H < 0.04) continue;
          // Off a scaffold limb, low in the crown, the branches go out level and hang at their ends under their leaves, so the crown
          // comes down round the lower limbs instead of rising off them in a flat-bottomed layer; higher up they turn to the light.
          let photoK = 1;
          // How far they go out level follows the habit: a dome's (low `lift`) fully, a vase's (high `lift`) not at all: its branches
          // rise along its ascending limbs, so the V of the limbs stays open below and the crown widens upward.
          if (par.tag === 'scaffold') { const cp = clamp((a.p[1] - cb) / Math.max(0.05, 1 - cb), 0, 1), lf = SC ? SC.lift ?? 0.5 : 0.5, lv = clamp(1.45 * (1 - lf), 0, 1); dir = V.norm(V.add(dir, [0, -0.45 * lv * (1 - cp) * (1 - cp) + 0.5 * clamp(lf - 0.6, 0, 0.5), 0])); photoK = lerp(1, 0.25 + 0.75 * cp, lv); }
          grow(a.p, dir, lenM, a.r * clamp(B.radiusRatio * 1.15, 0.2, 0.85) * (conifer ? 0.75 : 0.8), L, { envelope: !conifer, parent: par.id, attach: u, photo: photoK });
        }
        az += B.arrangement === 'opposite' && !conifer ? Math.PI / 2 : 2.399963;
      }
    }

    if (conifer && !conSC) {
      // ---- dead stubs below the live crown (self-pruning): short, thin, sharply angled
      const stubN = Math.floor((cb * H / 0.6) * (B.stubs ?? 1) * (0.5 + P.branching.mortality));
      for (let i = 0; i < stubN; i++) {
        const y = rng.range(0.08, Math.max(0.1, cb)), a = at(tpts, trad, y / trunkTop), az = rng.range(0, TAU), incl = rng.range(70, 110) * DEG;
        const lenM = rng.range(0.15, 0.9) * unitM * (0.6 + 0.6 * cb);
        grow(a.p, dirFrom(az, incl), lenM, a.r * 0.18, 1, { dead: true, tag: 'stub', parent: 0, attach: y / trunkTop });
      }
      // ---- live primaries: whorls (or alternating singles) from the crown base to the top
      const spacing = Math.max(0.08, B.internode) * unitM;
      let y = Math.max(cb, 0.04) + rng.next() * spacing, whorl = 0, azBase = rng.range(0, TAU);
      const topLimit = brokenAt - 0.01;
      while (y < topLimit) {
        const c = (y - cb) / Math.max(1e-3, 1 - cb);
        const alt = B.arrangement === 'alternate';
        const k = alt ? 1 : rng.int(B.perWhorl[0], B.perWhorl[1]);
        const incl = lerp(B.inclBase, B.inclTop, Math.pow(c, 0.8)) * DEG;
        for (let q = 0; q < k; q++) {
          const az = alt ? (azBase += rng.range(2.0, 2.8)) : azBase + (q / k) * TAU + rng.normal() * 0.18;
          // Branch mortality: missing branches, more of them low in the crown and (pine) everywhere.
          const dieP = B.mortality * (0.55 * (1 - c) + 0.25) * (P.stage === 'senescent' ? 1.2 : 1);
          if (rng.chance(dieP * 0.6) && c < 0.9) continue;
          const dead = c < 0.12 && rng.chance(B.mortality * 0.5);
          let reach = envelopeR(y) * (1 + P.crown.asymmetry * Math.cos(az - P.asymDir)) * (1 + B.lenVar * rng.normal() * 0.5);
          // Weak apical dominance (mature pine): the upper crown flattens into long upswept limbs.
          if (B.apical < 1 && c > 0.7) reach *= 1 + (1 - B.apical) * 1.6 * (c - 0.7) / 0.3;
          const length = Math.max(0.01, reach / Math.max(0.42, Math.sin(incl)));
          const a = at(tpts, trad, y / trunkTop);
          const rb = Math.max(0.0035 * unitM, Math.min(a.r * 0.7, a.r * B.radiusRatio * Math.sqrt(length / 0.12)));
          grow(a.p, dirFrom(az, incl), length * (dead ? 0.45 : 1), rb, 1, { dead, tag: dead ? 'deadlimb' : 'primary', parent: 0, attach: y / trunkTop });
        }
        if (!alt && B.interwhorl) for (let q = 0; q < B.interwhorl; q++) {
          const yy = y + spacing * rng.range(0.3, 0.7); if (yy >= topLimit) break;
          const cc = (yy - cb) / Math.max(1e-3, 1 - cb), az = rng.range(0, TAU), incl = lerp(B.inclBase, B.inclTop, Math.pow(cc, 0.8)) * DEG;
          const length = envelopeR(yy) * 0.55 / Math.max(0.42, Math.sin(incl)), a = at(tpts, trad, yy / trunkTop);
          if (length * H > 0.08) grow(a.p, dirFrom(az, incl), length, a.r * B.radiusRatio * 0.6, 1, { tag: 'interwhorl', parent: 0, attach: yy / trunkTop });
        }
        whorl++; azBase += rng.range(0.4, 1.2);
        y += spacing * (1 + 0.25 * P.trunk.irregularity * rng.normal()) * (1 - 0.35 * c);
      }
      // Leader shoots on the very top so the crown ends in a spire, not a cut.
      if (brokenAt >= 1) grow(tpts[nT], [0, 1, 0], 0.012, trad[nT], 2, { tag: 'leader', parent: 0 });
    } else {
      if (B.scaffold && B.scaffold.limbs > 0) {
        /* SCAFFOLD LIMBS (`branching.scaffold`: { limbs, lift, arch, drop, tiers }; the species of veg/species-world.js). The stem
         * runs on to `forkHeight` carrying its main limbs in turn from the crown base, each set out by where its end should be:
         * out by the crown's width at that level (crown.table read by the limb's place on the stem, not by height) and up by a
         * share of the height left above it, so `lift` alone turns a low, wide dome into a vase of ascending stems or a
         * fastigiate column. `arch` bows a limb over (negative: it sags and turns up), `drop` lets the oldest, lowest limbs
         * descend, `tiers` gathers them in storeys. The layout — reach by a five-point profile, rise = (H − y)·(lift·(0.71 +
         * 0.27u) + 0.15u), limbs staggered in turns of four to six — is after TreeGen Studio (MIT, © 2026 SamG-Coder and
         * contributors), re-stated for this grower; the limbs then branch by this generator's own rules. */
        const S = B.scaffold, N = Math.max(2, Math.round(S.limbs)), prof = scProf;
        let done = 0, turn = 0;
        while (done < N) {
          const cnt = Math.min(N - done, S.tiers ? Math.max(3, Math.round(N / S.tiers)) : 4 + Math.floor(3 * rng.next())), phase = rng.range(0, TAU);
          for (let q = 0; q < cnt; q++, done++) {
            const u = S.tiers ? clamp((turn + 0.5 + 0.12 * rng.normal() * 0.5) / Math.ceil(N / cnt), 0.02, 0.98) : clamp((done + cnt * (0.3 + 0.25 * (q + 0.5) / cnt + 0.12 * rng.next()) - 0.5) / N, 0.01, 0.985);
            const y = lerp(cb, forkY * 0.985, u), a = at(tpts, trad, y / trunkTop), az = phase + q * TAU / cnt + rng.normal() * 0.16;
            const reach = halfW * prof(u) * (1 + P.crown.asymmetry * Math.cos(az - P.asymDir)) * (0.87 + (0.11 + 0.5 * B.lenVar) * rng.next());
            let rise = scRise(y, u, rng.next()) - reach * (S.drop || 0) * (1 - u) * (1 - u);
            const arch = (S.arch || 0) * (1 - 0.55 * u), len = Math.hypot(reach, rise), dir = V.norm([Math.cos(az) * reach, rise + arch * len * 1.5, Math.sin(az) * reach]);
            grow(a.p, dir, len * (1 + 0.6 * Math.abs(arch)), a.r * clamp(B.radiusRatio * (1.1 - 0.5 * u), 0.2, 0.7), 1, { tag: 'scaffold', parent: 0, attach: y / trunkTop, arch, envelope: false });
          }
          turn++;
        }
      }
      // ---- broadleaf: lower laterals between the crown base and the fork, then codominant stems
      const lowN = B.scaffold && B.scaffold.limbs > 0 ? 0 :Math.floor(Math.max(0, forkY - cb) * H * Math.max(0.35, 3 / H) * (B.laterals || 1) + rng.next()); // `laterals`: a single-leader broadleaf (aspen, poplar) carries its crown on these
      for (let i = 0; i < lowN; i++) {
        const y = rng.range(cb, forkY), a = at(tpts, trad, y / trunkTop), az = rng.range(0, TAU);
        const ang = rng.range(45, 70) * DEG, reach = envelopeR(y) * rng.range(0.7, 1.05);
        grow(a.p, dirFrom(az, ang), reach / Math.max(0.5, Math.sin(ang)), a.r * B.radiusRatio * 0.7, 1, { envelope: true, tag: 'lateral', parent: 0, attach: y / trunkTop });
      }
      const stems = B.stems || [2, 3], k = rng.int(stems[0], stems[1]), top = tpts[nT], rFork = trad[nT];
      let az = rng.range(0, TAU);
      for (let q = 0; q < k; q++) {
        const ang = (k === 1 ? 2 : (B.stemAngle || 24) * (0.7 + 0.6 * rng.next())) * DEG;
        const dir = dirFrom(az + rng.normal() * 0.3, ang);
        const length = (1 - forkY) / Math.max(0.6, Math.cos(ang)) * rng.range(0.86, 1.0) * (brokenAt < 1 && q === 0 ? 0.7 : 1);
        const rs = rFork * (k === 1 ? 0.92 : Math.sqrt(1 / k) * 1.02);
        grow(top, dir, length, rs, 1, { envelope: true, tag: 'stem', parent: 0 });
        az += TAU / k * (0.8 + 0.4 * rng.next());
      }
    }
    const crownCentre = conifer && !SC ? [0, cb + (1 - cb) * 0.4, 0] : [0, cb + (1 - cb) * 0.52, 0];
    const sk = { P, branches, crownCentre, envelopeR, halfW, cb, brokenAt, scaffold: !!SC };
    if (P.wood.physics) {
      const flareF = (t) => 1 + P.trunk.flare * Math.exp(-t * H / 0.55);
      pipeModel(sk, { trunkT: tpts.map((_, i) => (i / nT) * trunkTop), flareF, rBH, tBH: tBH / trunkTop, minR: 0.0035 * unitM });
      bendUnderLoad(sk);
    }
    return sk;
  }

  /* ================================================================ WOOD: THICKNESS AND LOAD
   * Two passes over the grown skeleton, after the branching and before any meshing.
   *
   * PIPE MODEL (Shinozaki et al. 1964). A stem is a bundle of pipes, one per unit of foliage it supplies, so the
   * cross-section at any point follows the foliage carried beyond it: r ∝ A^(1/e). e = 2 is Leonardo's rule
   * (area kept through every fork); `wood.evenness` raises it toward Murray's e = 3, which thins the trunk and limbs
   * relative to the twigs. The trunk's radius at breast height is the allometric DBH, which fixes the constant, so
   * the DBH a forester reads is unchanged and the rest of the tree is thickened where its leaves actually are. The
   * trunk keeps part of its taper (heartwood that no longer carries water still takes up space) and its root flare.
   *
   * BEND UNDER LOAD. Each segment is a cantilever carrying the wood and foliage beyond it (its children included),
   * bent by M·ds / (E·I) with I = π r⁴ / 4 (the exponent is `wood.stiffExp`). Thin, long, leafy shoots sag; thick
   * limbs barely move. The load is applied in steps, each measured on the shape the previous step left, so a branch
   * that has sagged carries its load on a longer arm. The trunk does not bend (its lean and sweep are its own).
   * Both passes are deterministic and draw no random numbers. */
  const WOOD_GROWN_DROOP = 0.35;
  const WOOD_DEFAULTS = {
    conifer: { physics: true, evenness: 0.25, stiffness: 1, leafLoad: 1, stiffExp: 4.5 },
    broadleaf: { physics: true, evenness: 0.35, stiffness: 1, leafLoad: 1, stiffExp: 5.5 },
  };
  // E / (ρ g) of green wood in metres (~10 GPa over ~900 kg/m³ × g is ~1e6 m), lowered for the creep of a branch
  // held under load for years and for young wood, which is far more flexible than the trunk's. Calibrated per
  // architecture against the sag of real limbs: a broadleaf skeleton carries its foliage on many more, shorter
  // shoots per limb than a conifer's, so its load per limb is higher for the same foliage density.
  const WOOD_E = { conifer: 6e4, broadleaf: 2.4e5 };
  const WOOD_RREF = 0.03; // m: the radius at which `wood.stiffExp` leaves the stiffness unchanged
  const WOOD_THIN_SOFT = 6;
  // How much higher the near level's "too thin to mesh" radius is with the wood model on (see meshTree).
  const WOOD_TWIG_CUT = { conifer: 1.45, broadleaf: 1.5 };
  // Foliage carried per metre of shoot, in cubic metres of wood it weighs as much as.
  const LEAF_LOAD = 9e-5;

  // Foliage a branch carries per metre (the same shoots collectCards dresses) and where along it the foliage starts.
  function foliageOf(br, P) {
    if (br.dead || br.level === 0) return { dens: 0, start: 1 };
    if (P.type === 'conifer') return br.level === 1 ? { dens: br.terminal ? 1 : 0.6, start: P.foliage.start } : { dens: 1, start: 0 };
    return br.terminal ? { dens: 1, start: Math.max(P.foliage.start, 0.3) } : { dens: 0.12, start: 0 };
  }
  // Cumulative arc length (unit space) at each point of a branch.
  function arcLengths(pts) { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + V.len(V.sub(pts[i], pts[i - 1]))); return s; }
  // Children of each branch, keyed by parent id, with the fractional point index each leaves its parent at.
  function childIndex(branches) {
    const byId = new Map(branches.map((b) => [b.id, b])), kids = new Map();
    for (const b of branches) {
      if (b.parent == null || !byId.has(b.parent)) continue;
      const par = byId.get(b.parent), f = clamp(b.attach ?? 1, 0, 1) * (par.pts.length - 1);
      if (!kids.has(par.id)) kids.set(par.id, []);
      kids.get(par.id).push({ b, f });
    }
    return { byId, kids };
  }

  function pipeModel(sk, T) {
    const P = sk.P, W = P.wood, H = P.heightM, e = 2 + clamp(W.evenness, 0, 1.5), { kids } = childIndex(sk.branches);
    // Foliage carried beyond each point, in metres of foliated shoot: the branch's own beyond the point plus every
    // child that leaves it further out. Children come after their parents in the list, so walk it backwards.
    const area = new Map();
    for (let bi = sk.branches.length - 1; bi >= 0; bi--) {
      const br = sk.branches[bi], n = br.pts.length, s = arcLengths(br.pts), L = s[n - 1], fo = foliageOf(br, P), A = new Array(n).fill(0);
      const s0 = fo.start * L;
      for (let i = 0; i < n; i++) A[i] = fo.dens * Math.max(0, L - Math.max(s[i], s0)) * H;
      for (const k of kids.get(br.id) || []) { const a = area.get(k.b.id)[0]; for (let i = 0; i <= Math.min(n - 1, Math.floor(k.f + 1e-6)); i++) A[i] += a; }
      area.set(br.id, A);
    }
    const trunk = sk.branches[0], At = area.get(trunk.id), nT = trunk.pts.length;
    const fb = clamp(T.tBH, 0, 1) * (nT - 1), ib = Math.min(nT - 2, Math.floor(fb)), Abh = lerp(At[ib], At[ib + 1], fb - ib);
    if (!(Abh > 0)) return;
    const c = T.rBH / Math.pow(Abh, 1 / e), pipeR = (A) => c * Math.pow(Math.max(0, A), 1 / e);
    // Trunk: the pipe radius blended with the old taper (heartwood: old wood that no longer carries water still takes
    // up space), so the bole below the crown still tapers; the root flare is kept as it was.
    for (let i = 0; i < nT; i++) {
      const fl = T.flareF(T.trunkT[i]), taper = trunk.radii[i] / fl, pipe = Math.max(T.minR, pipeR(At[i]));
      trunk.radii[i] = Math.max(T.minR, Math.pow(taper, 0.4) * Math.pow(pipe, 0.6)) * fl;
      if (i) trunk.radii[i] = Math.min(trunk.radii[i], trunk.radii[i - 1]);
    }
    // Branches, parents first, each sized against the stem it actually leaves: r = r_parent·(A / A_parent)^(1/e), so
    // the area is kept at every junction whatever shape the parent has, and along the branch r follows its own A.
    // Never thicker than 92% of the parent (a fork, not a graft).
    const { byId } = childIndex(sk.branches);
    const at = (arr, f) => { const i = Math.min(arr.length - 2, Math.floor(f)); return lerp(arr[i], arr[i + 1], f - i); };
    for (const br of sk.branches) {
      if (br.level === 0) continue;
      const par = byId.get(br.parent), A = area.get(br.id);
      if (br.dead || !par) { for (let i = 1; i < br.radii.length; i++) br.radii[i] = Math.min(br.radii[i], br.radii[i - 1]); continue; } // dead wood keeps its girth
      const f = clamp(br.attach ?? 1, 0, 1) * (par.pts.length - 1), Ap = area.get(par.id)[Math.min(par.pts.length - 1, Math.floor(f + 1e-6))];
      const rp = at(par.radii, f), r0 = Math.min(0.92 * rp, Ap > 0 ? rp * Math.pow(Math.max(0, A[0]) / Ap, 1 / e) : T.minR);
      for (let i = 0; i < br.radii.length; i++) {
        const r = A[0] > 0 ? r0 * Math.pow(Math.max(0, A[i]) / A[0], 1 / e) : T.minR;
        br.radii[i] = Math.min(Math.max(T.minR, r), i ? br.radii[i - 1] : r0);
      }
    }
  }

  // 3×3 rotation matrices, row-major in a flat array.
  const M3 = {
    I: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
    axis: (k, a) => {
      const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = k;
      return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
    },
    mul: (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; },
    app: (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]],
  };

  function bendUnderLoad(sk, steps = 4) {
    const P = sk.P, W = P.wood, H = P.heightM, list = sk.branches, nb = list.length;
    const E = (WOOD_E[P.type] || WOOD_E.conifer) * Math.max(1e-3, W.stiffness), kExp = W.stiffExp || 4, leaf = LEAF_LOAD * Math.max(0, W.leafLoad);
    // I = π r⁴ / 4, times (r / r_ref)^(k − 4): thicker wood stiffer still, thinner wood softer, but a twig no more than
    // WOOD_THIN_SOFT times softer than the beam law alone (or the finest shoots would hang straight down).
    const I0 = Math.PI / 4 * Math.pow(WOOD_RREF, 4), I = (rM) => { const q = Math.max(1e-4, rM) / WOOD_RREF; return I0 * Math.pow(q, 4) * Math.max(1 / WOOD_THIN_SOFT, Math.pow(q, kExp - 4)); };
    const maxSeg = 0.45 / steps; // radians a single joint may turn in one step
    // Indices instead of ids, children with the fractional point index they leave their parent at.
    const idx = new Map(list.map((b, i) => [b.id, i])), par = new Int32Array(nb).fill(-1), attachF = new Float64Array(nb), kids = list.map(() => []);
    for (let i = 0; i < nb; i++) {
      const b = list[i], pi = b.parent == null ? -1 : (idx.get(b.parent) ?? -1); if (pi < 0) continue;
      par[i] = pi; attachF[i] = clamp(b.attach ?? 1, 0, 1) * (list[pi].pts.length - 1); kids[pi].push(i);
    }
    const fol = list.map((b) => foliageOf(b, P));
    // Per branch: load beyond each point (mass m and the x, z of its first moment; y is not needed for a vertical
    // load), the shape before the step, and the rotation each segment ended the step with.
    const lm = list.map((b) => new Float64Array(b.pts.length)), lx = list.map((b) => new Float64Array(b.pts.length)), lz = list.map((b) => new Float64Array(b.pts.length));
    const old = list.map((b) => new Float64Array(b.pts.length * 3)), rot = list.map((b) => new Float64Array(b.pts.length * 9));
    const Rm = new Float64Array(9), Rt = new Float64Array(9), Q = new Float64Array(9);
    const mulInto = (o, a, b) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; };
    for (let step = 0; step < steps; step++) {
      // Load beyond each point, from the current shape, children first (they follow their parents in the list).
      for (let bi = nb - 1; bi >= 0; bi--) {
        const br = list[bi], pts = br.pts, n = pts.length, fo = fol[bi], m = lm[bi], Sx = lx[bi], Sz = lz[bi];
        let L = 0; for (let i = 1; i < n; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
        const s0 = fo.start * L; let s = L;
        m[n - 1] = 0; Sx[n - 1] = 0; Sz[n - 1] = 0;
        for (let i = n - 2; i >= 0; i--) {
          const a = pts[i], b = pts[i + 1], seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), sa = s - seg;
          const rM = (br.radii[i] + br.radii[i + 1]) / 2 * H, leafy = Math.max(0, s - Math.max(sa, s0)) * H;
          const dm = Math.PI * rM * rM * seg * H + leaf * fo.dens * leafy;
          m[i] = m[i + 1] + dm; Sx[i] = Sx[i + 1] + dm * (a[0] + b[0]) * 0.5 * H; Sz[i] = Sz[i + 1] + dm * (a[2] + b[2]) * 0.5 * H;
          s = sa;
        }
        for (const ci of kids[bi]) { const top = Math.min(n - 1, Math.floor(attachF[ci] + 1e-6)), cm = lm[ci][0], cx = lx[ci][0], cz = lz[ci][0]; for (let i = 0; i <= top; i++) { m[i] += cm; Sx[i] += cx; Sz[i] += cz; } }
        const o = old[bi]; for (let i = 0; i < n; i++) { o[i * 3] = pts[i][0]; o[i * 3 + 1] = pts[i][1]; o[i * 3 + 2] = pts[i][2]; }
      }
      // Parents first: each joint turns by the bending moment about it (gravity −y, less any twist about the stem),
      // and everything beyond it, children included, turns with it.
      for (let bi = 0; bi < nb; bi++) {
        const br = list[bi], pts = br.pts, n = pts.length, o = old[bi], R = rot[bi];
        if (br.level === 0 || par[bi] < 0) { for (let i = 0; i < n; i++) R.set([1, 0, 0, 0, 1, 0, 0, 0, 1], i * 9); continue; }
        const pi = par[bi], f = attachF[bi], j = Math.min(list[pi].pts.length - 2, Math.floor(f)), po = old[pi], pR = rot[pi].subarray(j * 9, j * 9 + 9), pp = list[pi].pts[j];
        for (let k = 0; k < 9; k++) Rm[k] = pR[k];
        const d0 = [o[0] - po[j * 3], o[1] - po[j * 3 + 1], o[2] - po[j * 3 + 2]];
        pts[0] = [pp[0] + Rm[0] * d0[0] + Rm[1] * d0[1] + Rm[2] * d0[2], pp[1] + Rm[3] * d0[0] + Rm[4] * d0[1] + Rm[5] * d0[2], pp[2] + Rm[6] * d0[0] + Rm[7] * d0[1] + Rm[8] * d0[2]];
        const m = lm[bi], Sx = lx[bi], Sz = lz[bi];
        for (let i = 0; i < n - 1; i++) {
          const dx = o[i * 3 + 3] - o[i * 3], dy = o[i * 3 + 4] - o[i * 3 + 1], dz = o[i * 3 + 5] - o[i * 3 + 2], seg = Math.hypot(dx, dy, dz) || 1e-9;
          const tx = dx / seg, ty = dy / seg, tz = dz / seg;
          const ax = Sx[i] - o[i * 3] * H * m[i], az = Sz[i] - o[i * 3 + 2] * H * m[i];
          let qx = az, qy = 0, qz = -ax; // arm × (0, −1, 0)
          const tw = qx * tx + qz * tz; qx -= tx * tw; qy -= ty * tw; qz -= tz * tw;
          const tl = Math.hypot(qx, qy, qz), ang = tl > 1e-12 ? Math.min(maxSeg, tl * seg * H / (E * I(br.radii[i] * H)) / steps) : 0;
          if (ang > 1e-7) { const A = M3.axis([qx / tl, qy / tl, qz / tl], ang); for (let k = 0; k < 9; k++) Q[k] = A[k]; mulInto(Rt, Rm, Q); Rm.set(Rt); }
          R.set(Rm, i * 9);
          const a = pts[i];
          pts[i + 1] = [a[0] + Rm[0] * dx + Rm[1] * dy + Rm[2] * dz, a[1] + Rm[3] * dx + Rm[4] * dy + Rm[5] * dz, a[2] + Rm[6] * dx + Rm[7] * dy + Rm[8] * dz];
        }
        R.set(Rm, (n - 1) * 9);
      }
    }
    // A branch bent down to the ground lies along it.
    for (const br of list) if (br.level > 0) for (const p of br.pts) if (p[1] < 0.006) p[1] = 0.006;
  }


  /* ================================================================ FOLIAGE
   * Foliage is drawn the way the eye reads a crown, not leaf by leaf: alpha-cut CARDS textured from the
   * shared foliage atlas (veg/atlas.js) — painted shoot sprays for conifers (bottle-brush spruce, flat
   * two-ranked fir and hemlock, five-needle pine tufts), painted leaf clusters for broadleaves — carried on
   * the shoots of the real skeleton, crossed in pairs up close, plus an inner crown MASS (part SOLID, the
   * atlas projected onto it in the shader) that gives the crown its depth and carries it at a distance.
   * A mature tree's ~10^5 needles or leaves are carried by a few thousand cards, so a forest of them draws.
   *
   * The card set is collected ONCE from the skeleton (deterministic: it depends on the tree, never on the
   * level of detail) and each level draws a stride of it: near = every card, crossed; mid = every second,
   * single, larger; far = every fifth or sixth, larger again, over a fuller crown mass. */
  function foliageNormal(sk, p, face) {
    const c = sk.crownCentre, out = V.norm([p[0] - c[0], (p[1] - c[1]) * 0.7 + 0.15, p[2] - c[2]]);
    return V.norm(V.add(V.mul(face, 0.3), V.mul(out, 0.85)));
  }
  function foliageAO(sk, p) {
    const c = sk.crownCentre, er = Math.max(0.01, sk.envelopeR(p[1]) || sk.halfW * 0.3), rr = Math.hypot(p[0] - c[0], p[2] - c[2]);
    return clamp(0.26 + 0.74 * Math.pow(clamp(rr / er, 0, 1.1), 0.8), 0.18, 1) * (0.62 + 0.38 * clamp((p[1] - sk.cb) / Math.max(0.05, 1 - sk.cb), 0, 1));
  }
  /* The light a piece of foliage gets: the shade field (sky seen through the crown above, foliageShade), a little of the
   * crown-envelope term, and the sky to the side that the outer skin of a crown's lowest part sees (the field looks up, and
   * left the skirt of a broad, dense cone — a blue spruce's — nearly black). */
  function skyAO(sk, p) {
    const c = sk.crownCentre, er = Math.max(0.01, sk.envelopeR(p[1]) || sk.halfW * 0.3), out = clamp((Math.hypot(p[0] - c[0], p[2] - c[2]) / er - 0.55) / 0.45, 0, 1);
    const low = clamp(1 - (p[1] - sk.cb) / 0.45, 0, 1); // (1.86: from 0.35)
    // (1.85: × 0.45, from 0.3: a white spruce's lowest boughs still read as a dark band round the foot of its cone)
    return clamp(0.8 * sk.shade(p) + 0.2 * foliageAO(sk, p) + ((sk.P.foliage.kind === 'fascicle' ? 0 : 0.25) + 0.35 * out) * low, 0.12, 1); // (1.86: and a spruce's or fir's inner skirt a little too: a norway spruce's lowest boughs were near-black)
  }
  const atU = (br, u) => { const f = clamp(u, 0, 1) * (br.pts.length - 1), i = Math.min(br.pts.length - 2, Math.floor(f)), k = f - i; return { p: V.lerp(br.pts[i], br.pts[i + 1], k), t: V.norm(V.sub(br.pts[i + 1], br.pts[i])) }; };
  const LOD_CEIL = [19600, 9300, 2550]; // triangles a tree may have at each level, at most (the cards give way: meshTree)
  const CARD_BUDGET = { conifer: 2400, broadleaf: 1900, tuft: 3800, shoot: 3600 }; // (1.85: tuft 2,700 → 3,800, a needle brush being two cards near)
  const TUFT_ASPECT = 512 / 682; // across / along of a painted pine tuft (veg/atlas.js)
  // A tree too small for full-size sprays carries smaller ones: card size follows the tree up to ~18 m.
  const sizeFor = (H) => 0.45 + 0.55 * clamp(H / 18, 0, 1);

  /* Card set: {o (base, unit space), y (along, unit), size (unit), pick, keep, spray}. */
  function collectCards(sk) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, conifer = P.type === 'conifer';
    const rng = new Rand(hashSeed('cards', P.id, P.seed, P.stage, P.form || ''));
    const cards = [], dens = clamp(F.density, 0.1, 3);
    if (F.kind === 'fascicle' && VA.TUFTS[P.render.atlas]) return collectTufts(sk, rng, dens);
    if (VA.SHOOTS[P.render.atlas]) return collectShoots(sk, rng, dens);
    if (conifer) {
      // Shoot sprays carried by the PRIMARY branches, the way a conifer crown reads: each primary bears a row of
      // sprays set round it at ~50° to its axis, then flattened toward the horizontal (the secondaries lie in flat
      // sprays) with their tips turned up. A spray is ~1.25 m long on a mature spruce, smaller on short branches
      // and small trees. Pine holds its five-needle tufts upward at the outer ends of the shoots.
      const pine = F.kind === 'fascicle', flatK = F.kind === 'flat' ? (P.id === 'hemlock' ? 0.45 : 0.75) : pine ? 0.1 : P.deciduous ? 0.3 : 0.55;
      const Lc = clamp(1.7 * ((F.spray || 0.11) / 0.11) * sizeFor(H), 0.35, 2.1) * (pine ? 1.1 : 1) * (F.cardScale || 1);
      const prim = sk.branches.filter((br) => !br.dead && br.level === 1);
      const Lref = Math.max(0.05, ...prim.map((b) => b.length * H)) * 0.85;
      const lift = 0.12 + (P.branching.upturn || 0) * 0.15 + (pine ? 0.45 : 0);
      for (const br of prim) {
        const lenM = br.length * H, start = pine ? 0.45 : F.start;
        if (lenM * (1 - start) < 0.06) continue;
        const rel = clamp(lenM / Lref, 0, 1.3), Lb = Lc * clamp(0.4 + 0.6 * rel, 0.35, 1.1);
        // Sprays overlap along the branch: one every ~third of a spray length, set round it.
        const n = clamp(Math.round(lenM * (1 - start) * dens / (Lb * 0.34) + rng.next() - 0.5), 1, 18);
        const off = rng.next(), slots = Array.from({ length: n }, (_, k) => k).sort(() => rng.next() - 0.5);
        for (let i = 0; i < n; i++) {
          const u = start + (i + rng.next()) * (1 - start) / n, a = atU(br, u), e1 = V.perp(a.t), e2 = V.cross(a.t, e1);
          const ang = TAU * (off + (slots[i] + rng.range(-0.5, 0.5)) / n), tilt = (pine ? 34 : 50) * DEG;
          let y = V.norm(V.add(V.mul(a.t, Math.cos(tilt)), V.mul(V.add(V.mul(e1, Math.cos(ang)), V.mul(e2, Math.sin(ang))), Math.sin(tilt))));
          y = V.norm([y[0], y[1] * (1 - flatK) + lift, y[2]]);
          const L = Lb * (1 - 0.4 * u * u) * (1 + rng.range(-0.18, 0.18));
          cards.push({ o: V.sub(a.p, V.mul(y, L * 0.05 * unit)), y, size: L * unit, pick: rng.next(), keep: rng.next(), spray: true, wide: pine ? 1.5 : F.kind === 'flat' ? 1.15 : 1, roll: 0 });
        }
      }
      // Leader tuft: short sprays angled steeply up round the tip, so the crown ends in a spire.
      const tr = sk.branches[0], tip = tr.pts[tr.pts.length - 1];
      if (sk.brokenAt >= 1) for (let i = 0; i < 6; i++) {
        const t = 0.93 + i * 0.011, y = dirFrom(rng.range(0, TAU), rng.range(14, 30) * DEG);
        cards.push({ o: [tip[0] * t, tip[1] * t, tip[2] * t], y, size: Lc * 0.55 * unit, pick: rng.next(), keep: rng.next() * 0.2, spray: true, roll: 0 });
      }
    } else {
      // Leaf clusters on the outer twigs: about 1.4 m across on a mature maple, scaled by leaf size and tree size.
      const Lc = clamp(1.3 * ((F.leaf || 0.09) / 0.09) * sizeFor(H), P.shrub ? 0.06 : 0.22, 1.7) * (F.cardScale || 1);
      /* An open-grown crown on scaffold limbs is leafy along the inner length of its limbs too, not only at their ends: the short
       * shoots the skeleton leaves out stand along every limb and branch from about a sixth of its length (`foliage.inner`, clusters
       * per cluster length; 0 = only the outer twigs). After TreeGen Studio (MIT, © 2026 SamG-Coder and contributors), whose
       * scaffold limbs fork from 17% of their length and carry leafy shoots on every fork. */
      const inner = P.branching.scaffold && P.branching.scaffold.limbs > 0 ? (F.inner ?? 0.9) : (F.inner || 0), pend = P.branching.pendulous || 0;
      if (inner > 0) for (const br of sk.branches) {
        if (br.dead || br.level === 0 || br.terminal || br.level > 2) continue;
        const start = br.level === 1 ? 0.17 : 0.12, lenM = br.length * H * (0.94 - start);
        const n = Math.round(lenM * dens * inner / (Lc * (br.level === 1 ? 0.85 : 1.1)) + rng.next() - 0.5);
        for (let i = 0; i < n; i++) {
          const u = lerp(start, 0.94, (i + rng.next()) / n), a = atU(br, u);
          // out from the limb on every side but mostly level, a little up (down where the species weeps), and the far end of the
          // cluster where the shoot's leaves are, so the crown is leafy from the limb outward and not only along its axis
          const ref = V.perp(a.t), bin = V.cross(a.t, ref), az = rng.range(0, TAU), radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
          const y = V.norm(V.add(V.add(V.mul(a.t, 0.35), V.mul(radial, 0.9)), [0, 0.12 - pend * 1.1, 0]));
          const L = Lc * (0.7 + 0.45 * rng.next());
          cards.push({ o: V.add(a.p, V.mul(y, L * 0.05 * unit)), y, size: L * unit, pick: rng.next(), keep: rng.next(), spray: false, roll: (rng.next() - 0.5) * 0.8 });
        }
      }
      for (const br of sk.branches) {
        if (br.dead || br.level === 0 || !br.terminal) continue;
        const start = Math.max(F.start, 0.3), lenM = br.length * H * (1 - start);
        const n = Math.max(1, Math.round(lenM * dens / (Lc * 0.55) + rng.next() - 0.3));
        for (let i = 0; i < n; i++) {
          const u = lerp(start, 1, n === 1 ? 0.85 : (i + 0.3 + rng.next() * 0.5) / n), a = atU(br, u);
          // Clusters stand out from the twig on every side, turned up toward the light, drooping where the species does.
          const ref = V.perp(a.t), bin = V.cross(a.t, ref), az = rng.range(0, TAU);
          const radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
          const y = V.norm(V.add(V.add(V.mul(a.t, 0.55), V.mul(radial, 0.75)), [0, 0.35 - (P.branching.pendulous || 0) * 0.9, 0]));
          const L = Lc * (0.75 + 0.5 * rng.next());
          cards.push({ o: V.sub(a.p, V.mul(y, L * 0.18 * unit)), y, size: L * unit, pick: rng.next(), keep: rng.next(), spray: false, roll: (rng.next() - 0.5) * 0.8 });
        }
        /* WEEPING (branching.pendulous ≥ 0.85, the true weepers: a willow whose shoots merely droop keeps its crown): from the end of every outer twig a STRAND of narrow clusters hangs straight down, end to
         * end, a curtain of shoots a quarter to a half of the tree's height long (longer from the outer, higher twigs), held off the
         * ground. The strand's length is after TreeGen Studio's weeping shoots (MIT, © 2026 SamG-Coder and contributors):
         * h × droop × (0.17 + 0.4 r) × (0.5 + 0.52 q). */
        if (pend >= 0.85) {
          const e = br.pts[br.pts.length - 1], q = clamp(Math.hypot(e[0], e[2]) / Math.max(0.02, sk.halfW), 0, 1);
          let left = Math.min(e[1] * 0.9 - 0.03, pend * (0.17 + 0.4 * rng.next()) * (0.5 + 0.52 * q)) * H, o = e;
          const Ls = Lc * 0.8, sway = rng.range(0, TAU);
          for (let k = 0; left > Ls * 0.35 && k < 6; k++) {
            const L = Math.min(left, Ls * (0.85 + 0.3 * rng.next())), y = V.norm([0.12 * Math.cos(sway + k) + rng.range(-0.06, 0.06), -1, 0.12 * Math.sin(sway + k) + rng.range(-0.06, 0.06)]);
            cards.push({ o, y, size: L * unit, pick: rng.next(), keep: rng.next(), spray: false, narrow: 0.55, roll: (rng.next() - 0.5) * 0.6 });
            o = V.add(o, V.mul(y, L * 0.85 * unit)); left -= L * 0.85;
          }
        }
      }
    }
    return cards;
  }


  // A point and tangent at arc length `d` metres back from a branch's tip (H: the tree's height, the skeleton being unit-high).
  function fromTip(br, d, H) {
    const pts = br.pts; let acc = 0;
    for (let i = pts.length - 1; i > 0; i--) {
      const seg = V.len(V.sub(pts[i], pts[i - 1])) * H;
      if (acc + seg >= d) { const k = (d - acc) / seg; return { p: V.lerp(pts[i], pts[i - 1], k), t: V.norm(V.sub(pts[i], pts[i - 1])) }; }
      acc += seg;
    }
    return { p: pts[0], t: V.norm(V.sub(pts[1], pts[0])) };
  }
  const turnUp = (d, k) => V.norm([d[0], d[1] + k, d[2]]);

  /* PINE TUFTS. A pine's foliage is a brush of needles round the last few years of every live shoot, with bare wood
   * behind it, so the crown reads as clumps at the branch ends with sky between them. Each tuft is a picture of one
   * shoot tip (veg/atlas.js PINE_TUFTS), its bare base set on the shoot and its brush running on past the shoot's end,
   * turned up toward the light; weaker shoots carry smaller tufts. Along the foliated end of each shoot (`foliage.life`
   * metres of it) side tufts stand for the short shoots of the last years, set round it and angled out.
   * Card set entries as collectCards, plus tuft: true, ao (filled later) and shade (0 = fresh, 1 = old and dull). */
  function collectTufts(sk, rng, dens) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, spec = VA.PINE_TUFTS[P.render.atlas];
    if (spec.brush) { const live = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.pts.length > 1); return collectBrushes(sk, rng, dens, live, [0, Math.max(0.5, ...live.filter((b) => b.level === 1).map((b) => b.length * H)), Math.max(0.3, ...live.filter((b) => b.level >= 2).map((b) => b.length * H))]); }
    const cards = [], tipAt = spec.shoots[0].L, tipAtC = spec.cluster.shoots[0].L; // where the painted leading shoot ends in its bud
    const small = (0.55 + 0.45 * clamp(H / 8, 0, 1)) * (F.cardScale || 1.3); // (a little over life size: a crown's worth of brushes in a near level's budget)
    const Lt = spec.lengthM * small, Lc = spec.cluster.lengthM * small, lift = F.lift ?? 0.3, life = F.life || 1, flat = F.flat || 0;
    const live = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.pts.length > 1);
    const Lref = [0, Math.max(0.5, ...live.filter((b) => b.level === 1).map((b) => b.length * H)), Math.max(0.3, ...live.filter((b) => b.level >= 2).map((b) => b.length * H))];
    const back = (br, d) => fromTip(br, d, H);
    // pick 0.25 → the single tuft picture, 0.75 → the branch-end cluster (regionsFor gives the two in that order)
    const push = (o, y, L, cluster, lateral, vig) => cards.push({ o, y, size: L * unit, pick: cluster ? 0.75 : 0.25, keep: rng.next() * (lateral ? 1 : cluster ? 0.4 : 0.6), spray: true, tuft: true, roll: rng.range(0, Math.PI), shade: clamp(rng.next() * 0.3 + (1 - vig) * 0.45 + (lateral ? 0.1 : 0), 0, 1) });
    for (const br of live) {
      const lenM = br.length * H, Lr = Lref[Math.min(2, br.level)];
      const vig = clamp(0.45 + 0.55 * Math.sqrt(lenM / Lr), 0.4, 1), tip = br.pts[br.pts.length - 1];
      // The branch end: a cluster (the leading shoot and its last whorls) where the shoot is long enough to carry one.
      const cluster = lenM > Lc * tipAtC * 0.7, L = (cluster ? Lc : Lt) * vig * rng.range(0.88, 1.12);
      const b = back(br, Math.min(lenM * 0.92, L * (cluster ? tipAtC : tipAt))), y = turnUp(V.norm(V.sub(tip, b.p)), lift * (br.level === 1 ? 0.8 : 1));
      push(b.p, y, L, cluster, false, vig);
      // Single tufts along the foliated end of the shoot behind it, set round it and angled out, a little up.
      const from = L * (cluster ? tipAtC : tipAt) * 0.7, zone = Math.min(lenM * 0.92, from + life * (0.6 + 0.4 * vig));
      const n = Math.floor((zone - from) * F.lateral * dens * (br.level === 1 ? 0.75 : 1) + rng.next());
      let az = rng.range(0, TAU);
      for (let k = 0; k < n; k++) {
        const d = from + (zone - from) * (k + rng.next()) / Math.max(1, n);
        if (d >= lenM) continue;
        const a = back(br, d), ref = V.perp(a.t), bin = V.cross(a.t, ref);
        const radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az))), ang = rng.range(38, 62) * DEG;
        let yy = V.norm(V.add(V.mul(a.t, Math.cos(ang)), V.mul([radial[0], radial[1] * (1 - 0.85 * flat), radial[2]], Math.sin(ang))));
        if (yy[1] < -0.35) yy = V.norm([yy[0], -yy[1] * 0.5, yy[2]]); // shoots grow out and up, not down into the crown
        const fade = 1 - 0.3 * (d - from) / Math.max(zone - from, 1e-3);
        push(a.p, turnUp(yy, lift), Lt * vig * rng.range(0.7, 0.95) * fade, false, true, vig * fade);
        az += 2.399963 + rng.range(-0.3, 0.3);
      }
    }
    // The leader: a strong tuft straight up and a ring of young laterals round it.
    const tr = sk.branches[0], top = tr.pts[tr.pts.length - 1];
    if (sk.brokenAt >= 1) {
      push(V.sub(top, [0, Lt * tipAt * 0.8 * unit, 0]), dirFrom(rng.range(0, TAU), rng.range(0, 6) * DEG), Lt * 1.15, false, false, 1);
      for (let i = 0; i < 4; i++) push(V.sub(top, [0, Lt * (0.35 + 0.1 * i) * unit, 0]), dirFrom(i * TAU / 4 + rng.range(-0.4, 0.4), rng.range(30, 50) * DEG), Lt * 0.8, false, false, 0.9);
    }
    return cards;
  }

  /* PINE NEEDLE BRUSHES (1.84; veg/atlas.js NEEDLE_BRUSHES). The tuft is a brush of needles round a shoot's last years, the
   * card sized from the species' own needle (`foliage.needle` ÷ the picture's needle length, so a ponderosa's brush is five times a
   * jack pine's), drawn as crossed side views with an end-on view across them (drawCard) so it reads round from every side.
   * Every live shoot ends in a POM-POM: its leading brush, turned up toward the light, and a whorl of last year's side shoots
   * round it (`foliage.whorl`, default 3; 2 where the picture is itself a much-forked tip), angled out and up, held level by
   * `foliage.flat`; along the foliated end behind it (`foliage.life` m) single brushes stand for the older short shoots. So the
   * foliage gathers in dense, dark, upturned clumps at the branch ends with sky between them, as a pine's does. */
  function collectBrushes(sk, rng, dens, live, Lref) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, spec = VA.PINE_TUFTS[P.render.atlas], cards = [];
    // (1.85: and larger on a big tree — × 1.5 at 22 m — a brush standing for the clump of shoots at a branch end that a big crown is seen as)
    const small = (0.55 + 0.45 * clamp(H / 8, 0, 1)) * (1 + 0.5 * clamp((H - 10) / 12, 0, 1)) * (F.cardScale || spec.scale || 1.3);
    const Lt = clamp((F.needle || spec.needleM) / spec.needle, 0.32, 1.3) * small, lift = F.lift ?? 0.3, life = F.life || 1, flat = F.flat || 0;
    const whorl = F.whorl ?? (spec.sides.length > 1 ? 2 : 3), back = (br, d) => fromTip(br, d, H), base = 0.4; // (the brush's card starts this far back of the shoot end, × its length)
    const push = (o, y, L, lateral, vig) => cards.push({ o, y, size: L * unit, pick: 0, keep: rng.next() * (lateral ? 1 : 0.55), spray: true, tuft: true, brush: true, aspect: spec.aspect, endAt: spec.endAt, roll: rng.range(0, Math.PI), shade: clamp(rng.next() * 0.3 + (1 - vig) * 0.45 + (lateral ? 0.1 : 0), 0, 1) });
    const outward = (a, az, ang) => {
      const ref = V.perp(a.t), bin = V.cross(a.t, ref), radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
      let yy = V.norm(V.add(V.mul(a.t, Math.cos(ang)), V.mul([radial[0], radial[1] * (1 - 0.85 * flat), radial[2]], Math.sin(ang))));
      if (yy[1] < -0.3) yy = V.norm([yy[0], -yy[1] * 0.5, yy[2]]); // shoots grow out and up, not down into the crown
      return turnUp(yy, lift);
    };
    for (const br of live) {
      const lenM = br.length * H, Lr = Lref[Math.min(2, br.level)], vig = clamp(0.45 + 0.55 * Math.sqrt(lenM / Lr), 0.4, 1), tip = br.pts[br.pts.length - 1];
      const L = Lt * vig * rng.range(0.9, 1.12), b = back(br, Math.min(lenM * 0.92, L * base));
      push(b.p, turnUp(V.norm(V.sub(tip, b.p)), lift * (br.level === 1 ? 0.8 : 1)), L, false, vig);
      // last year's whorl round the shoot end
      if (lenM > L * 0.5) {
        const a = back(br, Math.min(lenM * 0.9, L * rng.range(0.5, 0.7))), ph = rng.range(0, TAU);
        for (let i = 0; i < whorl; i++) push(a.p, outward(a, ph + (i + rng.range(-0.2, 0.2)) * TAU / whorl, rng.range(36, 58) * DEG), L * rng.range(0.62, 0.8), false, vig * 0.92);
      }
      // the older short shoots along the foliated end behind it
      const from = L * 0.7, zone = Math.min(lenM * 0.92, from + life * (0.6 + 0.4 * vig)), n = Math.floor((zone - from) * F.lateral * dens * (br.level === 1 ? 0.75 : 1) + rng.next());
      let az = rng.range(0, TAU);
      for (let k = 0; k < n; k++, az += 2.399963 + rng.range(-0.3, 0.3)) {
        const d = from + (zone - from) * (k + rng.next()) / Math.max(1, n); if (d >= lenM) continue;
        const fade = 1 - 0.3 * (d - from) / Math.max(zone - from, 1e-3);
        push(back(br, d).p, outward(back(br, d), az, rng.range(40, 64) * DEG), Lt * vig * rng.range(0.62, 0.86) * fade, true, vig * fade);
      }
    }
    const tr = sk.branches[0], top = tr.pts[tr.pts.length - 1];
    if (sk.brokenAt >= 1) {
      push(V.sub(top, [0, Lt * 0.5 * unit, 0]), dirFrom(rng.range(0, TAU), rng.range(0, 6) * DEG), Lt * 1.1, false, 1);
      for (let i = 0; i < 4; i++) push(V.sub(top, [0, Lt * (0.55 + 0.1 * i) * unit, 0]), dirFrom(i * TAU / 4 + rng.range(-0.4, 0.4), rng.range(32, 52) * DEG), Lt * 0.8, false, 0.9);
    }
    return cards;
  }

  /* SPRUCE AND FIR SHOOTS. A spruce or fir holds its needles for years, so the foliage clothes every shoot, not just the tips:
   * each secondary branch is drawn as its own painted branchlet (veg/atlas.js SHOOT_SPRAYS), set along it from its base to past
   * its tip, so the foliage follows the skeleton — where a limb sags, its sprays sag with it, and gaps in the crown are where
   * the branches are not. A long shoot takes several pictures end to end; a short one the single-shoot picture. Each limb's
   * leading end has a picture of its own, and the stretch of limb between its secondaries carries short shoots angled out
   * sideways, as a spruce's do. The leader ends in an upright shoot and a ring of young laterals. Every picture is two cards in a
   * shallow V along its shoot (a fir's nearly flat), turned toward the horizontal with the tips a little up, and mirrored at random.
   * Card set entries as collectCards, plus shoot: true, vee (the V's half-angle), flip (mirror the picture across the shoot). */
  const SHOOT_REACH = [0.86, 0.93]; // how far along its picture the painted leading shoot runs (single shoot, branchlet)
  function collectShoots(sk, rng, dens) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, spec = VA.SHOOT_SPRAYS[P.render.atlas], B = P.branching;
    const small = (0.6 + 0.4 * clamp(H / 8, 0, 1)) * (F.cardScale || 1);
    const Lsh = spec.lengthM[0] * small, Lsp = spec.lengthM[1] * small, fir = !!spec.ranks;
    const lift = F.lift ?? (0.08 + (B.upturn || 0) * 0.3 - (B.pendulous || 0) * 0.2), vee = (fir ? 22 : 28) * DEG, rollMax = fir ? 0.3 : 0.35;
    const cards = [];
    const push = (o, y, L, spray) => cards.push({ o, y, size: L * unit, pick: spray ? 0.75 : 0.25, keep: rng.next(), spray: true, shoot: true, vee, roll: rng.range(-rollMax, rollMax), flip: rng.next() < 0.5 });
    // One picture covering the stretch of a shoot from `dFar` to `dNear` metres back from its tip, its painted shoot on the branch.
    const cover = (br, dFar, dNear) => {
      const span = dFar - dNear, spray = span > Lsp * 0.55, nominal = spray ? Lsp : Lsh, reach = SHOOT_REACH[spray ? 1 : 0];
      const L = clamp(span / reach, nominal * 0.8, nominal * 1.45), b = fromTip(br, dFar, H), e = fromTip(br, dNear, H);
      const d = V.sub(e.p, b.p), y = V.len(d) * H > 0.02 ? V.norm(d) : e.t;
      push(b.p, turnUp(y, lift), L * rng.range(1.05, 1.2), spray); // a little longer than the stretch, so neighbours overlap
    };
    const live = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.pts.length > 1);
    for (const br of live) {
      const lenM = br.length * H;
      if (br.level >= 2) {
        // A secondary: clothed from its base to its tip, in one or more pictures end to end.
        const clothed = lenM * 0.97, n = Math.max(1, Math.round(clothed / (Lsp * SHOOT_REACH[1] * 1.05)));
        for (let k = 0; k < n; k++) cover(br, clothed * (k + 1) / n, clothed * k / n);
        continue;
      }
      // A limb: its leading end, then short shoots along the clothed part of it, set out to either side.
      // (a short limb is one branchlet from base to tip; a long one has a branchlet at its end)
      const whole = lenM < Lsp * 1.3, end = whole ? lenM * 0.95 : Math.min(lenM * 0.5, Lsp * SHOOT_REACH[1]), from = whole ? lenM * 0.3 : end * 0.6;
      cover(br, end, 0);
      const zone = lenM * (1 - Math.max(F.start || 0.2, 0.1)), m = Math.floor(Math.max(0, zone - from) * (F.axial ?? 1.6) * dens + rng.next());
      for (let k = 0; k < m; k++) {
        const d = from + (zone - from) * (k + rng.next()) / Math.max(1, m), a = fromTip(br, d, H);
        let across = V.cross([0, 1, 0], a.t); across = V.len(across) < 1e-3 ? V.perp(a.t) : V.norm(across);
        const side = k % 2 ? 1 : -1, radial = V.norm(V.rot(across, a.t, rng.range(-0.5, 0.5) * (fir ? 0.4 : 1))), ang = rng.range(40, 62) * DEG * (fir ? 1.2 : 1);
        const y = V.norm(V.add(V.mul(a.t, Math.cos(ang)), V.mul(radial, side * Math.sin(ang))));
        // the secondaries the skeleton leaves out: longer toward the limb's base, as its own are
        const L = clamp(lenM * 0.36 * (0.55 + 0.45 * d / lenM), Lsh * 0.75, Lsp * 1.1) * rng.range(0.85, 1.1);
        push(a.p, turnUp(y, lift), L, L > Lsp * 0.55); // (`end`, `zone`: the limb's lead picture and its clothed part)
      }
    }
    // The leader: an upright shoot, and a ring of young laterals round it below.
    const tr = sk.branches[0], top = tr.pts[tr.pts.length - 1];
    if (sk.brokenAt >= 1) {
      push(V.sub(top, [0, Lsh * SHOOT_REACH[0] * 0.85 * unit, 0]), dirFrom(rng.range(0, TAU), rng.range(0, 5) * DEG), Lsh * 1.1, false);
      for (let i = 0; i < 5; i++) push(V.sub(top, [0, Lsh * (0.55 + 0.12 * i) * unit, 0]), dirFrom(i * TAU / 5 + rng.range(-0.4, 0.4), rng.range(45, 65) * DEG), Lsh * (0.8 + 0.06 * i), false);
    }
    return cards;
  }

  /* One card (or a crossed pair) from the atlas. A pine tuft is round in section: three cards crossed about its shoot up
   * close, two at middle distance, one far off (turned to face out of the crown). Its normals are bent round the tuft's own
   * centre, so each clump has a lit side and a shaded side, and its card part carries how old and dull it is (part 3 + 0.45 ×
   * shade, read by the renderer as fract(part)). */
  function drawCard(M, sk, c, regions, sizeMul, crossed, widthMul = 1, quads) {
    const reg = regions[Math.min(regions.length - 1, Math.floor(c.pick * regions.length))];
    const Y = c.y; let X = V.cross([0, 1, 0], Y);
    X = V.len(X) < 1e-3 ? V.perp(Y) : V.norm(X);
    if (c.roll && !(c.tuft && quads === 1)) X = V.norm(V.rot(X, Y, c.roll));
    const L = c.size * sizeMul, tuft = !!c.tuft;
    const W = L * (tuft ? c.aspect || TUFT_ASPECT : c.spray ? 0.5 * (c.wide || 1) : c.narrow || 1) * widthMul;
    if (c.brush) { drawBrush(M, sk, c, regions, L, W, X, quads || 3); return; }
    const vee = c.vee != null, nq = tuft ? (quads || 3) : vee ? (quads || 2) : (crossed ? 2 : 1), part = PART.CARD + 0.45 * clamp(c.shade || 0, 0, 1);
    const v0 = c.flip ? reg.v1 : reg.v0, v1 = c.flip ? reg.v0 : reg.v1;
    const centre = V.add(c.o, V.mul(Y, L * 0.45));
    for (let k = 0; k < nq; k++) {
      let Xr = tuft ? V.norm(V.rot(X, Y, k * Math.PI / nq)) : vee ? (nq === 1 ? X : V.norm(V.rot(X, Y, k ? c.vee : -c.vee))) : k ? V.norm(V.cross(Y, X)) : X;
      if (!k && c.spray && !tuft && !vee) Xr = V.norm(V.add(Xr, [0, -0.22, 0])); // a shallow roof-like droop
      const w = !tuft && !vee && k ? W * (c.spray ? 0.62 : 1) : W, cardN = V.norm(V.cross(Xr, Y)), up = cardN[1] < 0 ? V.mul(cardN, -1) : cardN;
      const corner = (sx, sy) => {
        const p = V.add(c.o, V.add(V.mul(Xr, sx * w * 0.5), V.mul(Y, sy * L))), across = (sx + 1) / 2;
        const u = c.spray ? lerp(reg.u0, reg.u1, sy) : lerp(reg.u0, reg.u1, across), v = c.spray ? lerp(v0, v1, across) : lerp(v1, v0, sy);
        let n = foliageNormal(sk, p, up);
        if (tuft) n = V.norm(V.add(V.add(V.mul(n, 0.5), V.mul(V.norm(V.sub(p, centre)), 0.62)), [0, 0.18, 0]));
        // shade from the foliage (per vertex), a tuft a little darker at its base inside the brush than at its tip
        const ao = sk.shade ? skyAO(sk, p) : foliageAO(sk, p);
        return { p, n, u, v, part, ao: tuft ? ao * (0.84 + 0.22 * sy) : c.shoot ? ao * (0.86 + 0.18 * sy) : ao };
      };
      M.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1));
    }
  }

  /* A needle brush (collectBrushes): `quads` 1 → one side view (turned to face out, far off); 2 → a side view and the end-on
   * view across it; 3 → two side views crossed and the end view; 4 (hero) → three and the end view. The end-on card is square,
   * the side picture's height across, set at `endAt` of the brush's length, so a brush seen down its shoot is a star. */
  function drawBrush(M, sk, c, regions, L, W, X, quads) {
    const Y = c.y, side = regions[0], endR = regions[1] || regions[0], part = PART.CARD + 0.45 * clamp(c.shade || 0, 0, 1);
    const centre = V.add(c.o, V.mul(Y, L * (c.endAt || 0.55))), sides = quads >= 2 ? quads - 1 : 1;
    const vert = (p, u, v, aoK) => {
      let n = foliageNormal(sk, p, [0, 1, 0]);
      n = V.norm(V.add(V.add(V.mul(n, 0.5), V.mul(V.norm(V.sub(p, centre)), 0.62)), [0, 0.18, 0]));
      const ao = sk.shade ? skyAO(sk, p) : foliageAO(sk, p);
      return { p, n, u, v, part, ao: ao * aoK };
    };
    for (let k = 0; k < sides; k++) {
      const Xr = sides === 1 ? X : V.norm(V.rot(X, Y, k * Math.PI / sides));
      const corner = (sx, sy) => vert(V.add(c.o, V.add(V.mul(Xr, sx * W * 0.5), V.mul(Y, sy * L))), lerp(side.u0, side.u1, sy), lerp(side.v0, side.v1, (sx + 1) / 2), 0.84 + 0.22 * sy);
      M.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1));
    }
    if (quads < 2) return;
    const Z = V.norm(V.cross(Y, X)), h = W * 0.5;
    const corner = (sx, sz) => vert(V.add(centre, V.add(V.mul(X, sx * h), V.mul(Z, sz * h))), lerp(endR.u0, endR.u1, (sx + 1) / 2), lerp(endR.v0, endR.v1, (sz + 1) / 2), 0.98);
    M.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1));
  }

  /* FOLIAGE SHADE. How much sky each point of the crown sees through the foliage around it, from the cards themselves
   * rather than from the crown's outline: the cards' area is laid into a voxel grid (leaf area per cubic metre), and from
   * every voxel the light that gets through is traced toward the sky (straight up, and round the horizon at 50° and 15°,
   * weighted toward the zenith). A tuft deep in a dense crown, or under a heavy layer, is dark; one at the tip of a
   * limb in the open is not. Deterministic; a few milliseconds per tree. Returns ao(p) for any point in unit space. */
  const SHADE_DIRS = (() => { const d = [[[0, 1, 0], 1]]; for (let i = 0; i < 6; i++) { d.push([dirFrom(i * TAU / 6, 40 * DEG), 0.75]); d.push([dirFrom((i + 0.5) * TAU / 6, 75 * DEG), 0.35]); } return d; })();
  const SHADE_MEDIAN = 0.5; // the sky the middle of a crown's foliage sees (see foliageShade)
  function foliageShade(sk, cards) {
    const H = sk.P.heightM;
    let R = 0.02; for (const c of cards) { const e = V.add(c.o, V.mul(c.y, c.size * 0.5)); R = Math.max(R, Math.abs(e[0]) + c.size * 0.5, Math.abs(e[2]) + c.size * 0.5); }
    const top = 1.08, cell = Math.max(top / 22, (2 * R) / 22), nx = Math.ceil(2 * R / cell) + 1, ny = Math.ceil(top / cell) + 1;
    const D = new Float32Array(nx * ny * nx), cellM = cell * H, vol = cellM * cellM * cellM;
    const idx = (i, j, k) => (j * nx + k) * nx + i;
    const COVER = { tuft: 0.55, spray: 0.45, leaf: 0.5 };
    for (const c of cards) {
      const L = c.size * H, area = L * L * (c.tuft ? TUFT_ASPECT * 1.6 : c.spray ? 0.5 * (c.wide || 1) * 1.4 : 1) * (c.tuft ? COVER.tuft : c.spray ? COVER.spray : COVER.leaf);
      // spread along the card: three samples
      for (const f of [0.25, 0.5, 0.75]) {
        const p = V.add(c.o, V.mul(c.y, c.size * f)), i = Math.floor((p[0] + R) / cell), j = Math.floor(p[1] / cell), k = Math.floor((p[2] + R) / cell);
        if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nx) continue;
        D[idx(i, j, k)] += area / 3 / vol;
      }
    }
    // Blur once (3×3×3 box) so a crown reads as a medium, not as single voxels.
    const B = new Float32Array(D.length);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) for (let i = 0; i < nx; i++) {
      let sum = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj, c = k + dk; if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nx) continue;
        const ww = (di ? 0.5 : 1) * (dj ? 0.5 : 1) * (dk ? 0.5 : 1); sum += D[idx(a, b, c)] * ww; w += ww;
      }
      B[idx(i, j, k)] = sum / w;
    }
    // Optical depth toward the sky along each direction, from every voxel.
    const nd = SHADE_DIRS.length, TA = new Float32Array(D.length * nd), wsum = SHADE_DIRS.reduce((a, d) => a + d[1], 0);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) for (let i = 0; i < nx; i++) {
      const o = idx(i, j, k);
      for (let q = 0; q < nd; q++) {
        const d = SHADE_DIRS[q][0];
        let x = i + 0.5, y = j + 0.5, z = k + 0.5, tau = B[o] * 0.5;
        for (let s = 0; s < 64; s++) {
          x += d[0]; y += d[1]; z += d[2];
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nx) break;
          tau += B[idx(x | 0, y | 0, z | 0)];
        }
        TA[o * nd + q] = tau * cellM;
      }
    }
    // The extinction is set per tree so that the middle of its foliage sees about half the sky: the cards are a stand-in for
    // the needles and leaves (their area means different things on a pine tuft and a maple cluster), so what the field gives
    // is where a crown is denser or more open than its own average, not an absolute leaf area.
    const at = (o, k) => { let a = 0; for (let q = 0; q < nd; q++) a += SHADE_DIRS[q][1] * Math.exp(-TA[o * nd + q] * k); return a / wsum; };
    const sample = [];
    for (let c = 0; c < cards.length; c += Math.max(1, Math.floor(cards.length / 400))) {
      const p = V.add(cards[c].o, V.mul(cards[c].y, cards[c].size * 0.5)), i = clamp(Math.floor((p[0] + R) / cell), 0, nx - 1), j = clamp(Math.floor(p[1] / cell), 0, ny - 1), k = clamp(Math.floor((p[2] + R) / cell), 0, nx - 1);
      sample.push(idx(i, j, k));
    }
    let lo = 0.005, hi = 20;
    for (let it = 0; it < 24; it++) {
      const k = Math.sqrt(lo * hi), v = sample.map((o) => at(o, k)).sort((a, b) => a - b)[sample.length >> 1];
      if (v > SHADE_MEDIAN) lo = k; else hi = k;
    }
    const K = Math.sqrt(lo * hi), A = new Float32Array(D.length);
    for (let o = 0; o < A.length; o++) A[o] = at(o, K);
    return (p) => { // trilinear
      const fx = clamp((p[0] + R) / cell - 0.5, 0, nx - 1.001), fy = clamp(p[1] / cell - 0.5, 0, ny - 1.001), fz = clamp((p[2] + R) / cell - 0.5, 0, nx - 1.001);
      const i = fx | 0, j = fy | 0, k = fz | 0, a = fx - i, b = fy - j, c = fz - k, i1 = Math.min(nx - 1, i + 1), j1 = Math.min(ny - 1, j + 1), k1 = Math.min(nx - 1, k + 1);
      const l = (ii, jj, kk) => A[idx(ii, jj, kk)];
      return lerp(lerp(lerp(l(i, j, k), l(i1, j, k), a), lerp(l(i, j1, k), l(i1, j1, k), a), b), lerp(lerp(l(i, j, k1), l(i1, j, k1), a), lerp(l(i, j1, k1), l(i1, j1, k1), a), b), c);
    };
  }

  /* Crown masses. Broadleaf: a solid core shaped to the actual cluster distribution (for each direction, the reach
   * of the clusters lying near it). Conifer: tiers of drooping clumps following the crown envelope. */
  function broadleafCore(M, sk, cards, depth, level, far) {
    // The core stands in for the leaves on the far side of a FULL crown. A thin crown — a young birch, a small shrub — has
    // nothing to hide it, and it showed as a dark lump on the stem: it shrinks with the number of leaf clusters and goes at thirty.
    const fill = clamp((cards.length - 30) / 50, 0, 1); if (fill <= 0) return; depth *= 0.3 + 0.7 * fill;
    const pts = cards.map((c) => V.add(c.o, V.mul(c.y, c.size * 0.45)));
    const cen = [0, 0, 0]; for (const p of pts) { cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; }
    const c = cen.map((v) => v / pts.length);
    const pct = (vals) => { vals.sort((a, b) => a - b); return vals[Math.floor(vals.length * 0.92)] || 0.05; };
    const r = [0, 1, 2].map((i) => Math.max(0.03, pct(pts.map((p) => Math.abs(p[i] - c[i]))) * 1.05));
    const rel = pts.map((p) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], l = V.len(q) || 1e-4; return { d: V.mul(q, 1 / l), l }; });
    const reach = (d) => {
      let best = 0.35, w = 0, acc = 0;
      let n = 0;
      for (const e of rel) { const cd = V.dot(d, e.d); if (cd > 0.82) { best = Math.max(best, e.l * cd); acc += e.l * (cd - 0.82); w += cd - 0.82; n++; } }
      // Where only a spray or two lies between the core and the eye (the side of an aspen's narrow crown, a gap between
      // limbs) there is nothing to hide it, and it showed as a dark faceted cone inside the crown: it draws back there.
      return (w ? lerp(acc / w, best, 0.6) : best) * (far || n >= 5 ? 1 : 0.25 + 0.15 * n);
    };
    blob(M, level, (d) => { const s = reach(d) * depth; return [c[0] + d[0] * r[0] * s, Math.max(sk.cb * 0.6, c[1] + d[1] * r[1] * s), c[2] + d[2] * r[2] * s]; },
      PART.SOLID, (n, d, p) => V.norm(V.add(V.mul(n, 0.5), V.mul(foliageNormal(sk, p, n), 0.5))),
      (d) => (far ? clamp(0.62 + 0.38 * (d[1] * 0.5 + 0.5), 0.2, 1) * 0.85 : clamp(0.26 + 0.24 * (d[1] * 0.5 + 0.5), 0.2, 0.55)));
  }
  function clump(M, sk, centre, rx, ry, rz, level, rng, aoMul = 1) {
    const ph = rng.range(0, TAU);
    blob(M, level, (d) => {
      const wob = 1 + 0.18 * Math.sin(d[0] * 5 + ph) * Math.cos(d[2] * 4 - ph) + 0.1 * Math.sin(d[1] * 7 + ph * 2);
      return [centre[0] + d[0] * rx * wob, centre[1] + d[1] * ry * wob, centre[2] + d[2] * rz * wob];
    }, PART.SOLID, (n, d, p) => foliageNormal(sk, p, n), (d, p) => foliageAO(sk, p) * (0.75 + 0.25 * (d[1] * 0.5 + 0.5)) * aoMul);
  }
  function coniferCore(M, sk, rng, scale, far) {
    const H = sk.P.heightM, tiers = clamp(Math.round((1 - sk.cb) * H / (far ? 2.2 : 1.6)), 3, far ? 9 : 13), top = sk.brokenAt;
    // (1.85: a glaucous crown's far core in shade: its pale picture, lit in full, showed as white lumps up a blue spruce)
    const pic = VA.CONIFER_PICTURES[sk.P.render.atlas], bloom = (pic && pic.glaucous) || sk.P.render.atlas === 'gcedar' ? 0.6 : 1;
    for (let i = 0; i < tiers; i++) {
      const y0 = lerp(sk.cb, top, i / tiers), y1 = lerp(sk.cb, top, (i + 1) / tiers), rw = Math.max(0.008, Math.min(sk.envelopeR(y0), sk.halfW * 1.05) * scale); // (1.86: no wider than the crown: a skirted spire's lowest tier was a ball at its foot)
      clump(M, sk, [0, (y0 + y1) / 2 - (y1 - y0) * 0.1, 0], rw, (y1 - y0) * 0.72, rw, 1, rng, far ? bloom : 0.6);
    }
  }

  /* ================================================================ THE HERO LEVEL
   * For the few trees looked at closely (the Lab's and the Asset Library's previews, their thumbnails, and — when the host asks
   * — the placed trees nearest the camera): the same skeleton, its wood drawn finer (meshTree, `hero`), and in place of the
   * few thousand sprays of the near level REAL FOLIAGE DENSITY — some twenty thousand small bent cards:
   *  - a broadleaf carries LEAFY SHOOTS along every outer twig (one more order of twig than the skeleton has), each with its
   *    leaves at nodes by the species' arrangement — opposite pairs (maples, ashes) or alternate, to either side in turn
   *    (birches, oaks, elms) — and a leaf at its end; a compound leaf (ash, walnut, horse chestnut) is one card of the whole
   *    leaf. Each leaf is a life-size picture of ONE leaf (veg/atlas.js LEAF1) on a card folded along its midrib and curled
   *    at its tip, hung by its stalk, turned its own way; pendulous species (willow, weeping birch) let their shoots hang
   *    as long strands.
   *  - a spruce, fir, hemlock or larch carries a SIDE SHOOT every few centimetres along every branch and branchlet, to
   *    either side in the branchlet's own plane (so the boughs stay layered and sag and turn up with the skeleton), each
   *    the species' single-shoot picture on a card folded into a V; a scale-leaved conifer (arborvitae, cypress) the same
   *    with small hanging fans of its spray; a pine keeps its tufts, denser and all drawn three ways crossed.
   * The number is set by a budget (HERO_BUDGET × foliage density), met by the spacing of the shoots along the twigs, so a
   * tree with more twig carries the same number of leaves further apart (and then a little larger). Everything is drawn from
   * its own random stream: the other levels are bit-identical with or without a hero mesh. After TreeGen Studio (MIT, © 2026
   * SamG-Coder and contributors) in what it sets out to do — leaves and needle shoots as individual cards along the twigs,
   * staggered to either side and folded about a common upper surface — written for this skeleton and this vertex format. */
  const HERO_BUDGET = { leaf: 22000, shoot: 18000, scale: 16000, tuft: 8500 };
  const MID_WOOD = 5200; // and of limbs and branches at the middle level
  const NEAR_WOOD = 9000; // triangles of twigs at the near level, at most
  const NEAR_WOOD_PINE = 4000; // (1.85) a pine's: its brushes hide most of its twigs, and want the triangles more (1.86: every conifer's: its shoots and sprays hide them too)
  const HERO_WOOD = 70000; // triangles of twigs (branch orders 2 and up) at the hero level, at most

  /* One card folded along its midline, 4 triangles written straight into the mesh. `o` the base of the midline, A along it
   * (length Hc), X across (width Wc), N the side the fold opens toward; `fold` lifts the two edges (× half the width), `curl`
   * drops the far end (× the length). Normals are `nOut` leaned out to either edge. uv: across u and along v (a leaf's cell,
   * stalk at v1) or, `alongU`, along u from u0 and across v (a shoot's picture). */
  function foldCard(M, o, A, X, N, Hc, Wc, reg, alongU, fold, curl, nOut, part, ao0, ao1, flip) {
    const hw = Wc * 0.5, lf = fold * hw, hx = X[0] * hw, hy = X[1] * hw, hz = X[2] * hw, lx = N[0] * lf, ly = N[1] * lf, lz = N[2] * lf;
    const tx = o[0] + A[0] * Hc - N[0] * curl * Hc, ty = o[1] + A[1] * Hc - N[1] * curl * Hc, tz = o[2] + A[2] * Hc - N[2] * curl * Hc;
    const k = fold * 0.9; let n0x = nOut[0] + X[0] * k, n0y = nOut[1] + X[1] * k, n0z = nOut[2] + X[2] * k, n1x = nOut[0] - X[0] * k, n1y = nOut[1] - X[1] * k, n1z = nOut[2] - X[2] * k;
    let l = 1 / (Math.hypot(n0x, n0y, n0z) || 1); n0x *= l; n0y *= l; n0z *= l; l = 1 / (Math.hypot(n1x, n1y, n1z) || 1); n1x *= l; n1y *= l; n1z *= l;
    const ua = flip ? reg.u1 : reg.u0, ub = flip ? reg.u0 : reg.u1, va = flip ? reg.v1 : reg.v0, vb = flip ? reg.v0 : reg.v1, um = (reg.u0 + reg.u1) * 0.5, vm = (reg.v0 + reg.v1) * 0.5;
    // six corners: 0 base left, 1 base mid, 2 base right, 3 tip left, 4 tip mid, 5 tip right
    const px = [o[0] - hx + lx, o[0], o[0] + hx + lx, tx - hx + lx, tx, tx + hx + lx], py = [o[1] - hy + ly, o[1], o[1] + hy + ly, ty - hy + ly, ty, ty + hy + ly], pz = [o[2] - hz + lz, o[2], o[2] + hz + lz, tz - hz + lz, tz, tz + hz + lz];
    const uu = alongU ? [reg.u0, reg.u0, reg.u0, reg.u1, reg.u1, reg.u1] : [ua, um, ub, ua, um, ub], vv = alongU ? [va, vm, vb, va, vm, vb] : [reg.v1, reg.v1, reg.v1, reg.v0, reg.v0, reg.v0];
    const a = M.a, order = FOLD_ORDER; let q = M.alloc(12); const arr = M.a;
    for (let i = 0; i < 12; i++, q += 10) {
      const c = order[i], side = c % 3;
      arr[q] = px[c]; arr[q + 1] = py[c]; arr[q + 2] = pz[c];
      if (side === 0) { arr[q + 3] = n0x; arr[q + 4] = n0y; arr[q + 5] = n0z; } else if (side === 2) { arr[q + 3] = n1x; arr[q + 4] = n1y; arr[q + 5] = n1z; } else { arr[q + 3] = nOut[0]; arr[q + 4] = nOut[1]; arr[q + 5] = nOut[2]; }
      arr[q + 6] = uu[c]; arr[q + 7] = vv[c]; arr[q + 8] = part; arr[q + 9] = c < 3 ? ao0 : ao1;
    }
    return a;
  }
  const FOLD_ORDER = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4];
  const outOf = (sk, p) => { const c = sk.crownCentre, x = p[0] - c[0], y = (p[1] - c[1]) * 0.7 + 0.15, z = p[2] - c[2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

  /** The leaves of a broadleaf at the hero level: { leaves: [{ o, A, X, N, L (m), sprig, node, side }], sprigs: [{ a, b, path, twig }],
   * leafM, gap (m between leafy shoots along a twig), opposite, compound }, or null for a species without single-leaf pictures.
   * `node` counts from the shoot's base (its end leaf is node −1); `side` is −1 / +1 across the shoot (0 for the end leaf). */
  function heroLeafLayout(sk, quality = 1) {
    if (sk.heroLeaves !== undefined) return sk.heroLeaves;
    const P = sk.P, F = P.foliage, B = P.branching, H = P.heightM, unit = 1 / H, info = P.type === 'broadleaf' && !P.palm && !P.cactus ? VA.leafRegionsFor(P.render.atlas) : null;
    if (!info) return (sk.heroLeaves = null);
    const rng = new Rand(hashSeed('heroleaves', P.id, P.seed, P.stage, P.form || '')), pend = clamp(B.pendulous || 0, 0, 1), opposite = B.arrangement === 'opposite', K = VA.LEAF_SPRAYS[P.render.atlas];
    const leafM = clamp((F.leaf || 0.09) * (info.compound ? Math.max(1.6, (K ? K.L0 : 60) / 31) : 1), 0.015, 0.5);
    const twigs = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.terminal && b.pts.length > 1 && b.length * H > 0.05), start = Math.max(F.start, 0.3);
    let Ltot = 0; for (const b of twigs) Ltot += b.length * H * (1 - start);
    // an open-grown crown on scaffold limbs: leafy shoots along the inner length of its limbs and branches too (as collectCards),
    // half as close as on the outer twigs
    const inner = B.scaffold && B.scaffold.limbs > 0 ? sk.branches.filter((b) => !b.dead && !b.terminal && (b.level === 1 || b.level === 2) && b.pts.length > 1) : [], i0 = (b) => (b.level === 1 ? 0.17 : 0.12);
    for (const b of inner) Ltot += 0.5 * b.length * H * (0.94 - i0(b));
    const nodesAvg = info.compound ? 2.5 : 4, perSprig = nodesAvg * (1 + 1.6 * pend) * (opposite && !info.compound ? 2 : 1) + 1;
    // (`foliage.heroDensity`: the density before an imported species was thinned to the triangle budget of the ordinary levels)
    const target = HERO_BUDGET.leaf * clamp(F.heroDensity ?? F.density, 0.5, 1.4) * clamp(quality, 0.25, 1.5) * clamp(H / 9, 0.12, 1);
    // every twig's own leading shoot comes first (fewer of them, where a crown has more twigs than the budget has shoots)
    const lead = clamp(target * 0.7 / (twigs.length * perSprig), 0, 1);
    const gap = clamp(Ltot / Math.max(1, target / perSprig - lead * twigs.length), leafM * 0.45, 8), big = clamp(Math.sqrt(gap / Math.max(0.1, leafM * 1.2)), 1, 2) * 1.15; // (a big crown's leaves a little over life size: twenty thousand cards for a quarter of a million leaves)
    // Sparse, small-leaved crowns can exhaust the leaf budget even with closely spaced
    // shoots. Keep projected leaf area in proportion to crown area, within the same size limit.
    const spread = H * P.crown.width;
    const scale = Math.max(big, clamp(spread / (leafM * Math.sqrt(Math.max(1, target))) * 1.65, 1, 2.3));
    const leaves = [], sprigs = [], UPV = [0, 1, 0];
    const sprig = (p, d, twig, lead) => {
      const Ls = leafM * rng.range(2.0, 3.4) * (1 + 3.2 * pend) * (lead ? 0.8 : 1), n = Math.min(14, Math.round((info.compound ? rng.int(2, 3) : rng.int(3, 5)) * (1 + 1.6 * pend))), sag = 0.12 + 0.95 * pend, id = sprigs.length;
      const at = (s) => [p[0] + (d[0] * s * Ls) * unit, p[1] + (d[1] * s * Ls - sag * s * s * Ls) * unit, p[2] + (d[2] * s * Ls) * unit];
      // Share the bent centreline with the ribbon. Long, hanging shoots need more bends.
      const steps = pend > 0.5 ? 4 : 2, path = [p];
      for (let j = 1; j <= steps; j++) path.push(at(j / steps));
      sprigs.push({ a: p, b: path[steps], path, twig });
      for (let i = 0; i <= n; i++) {
        const end = i === n, s = end ? 1 : (i + 0.6) / (n + 0.3), j = Math.min(steps - 1, Math.floor(s * steps));
        const q = V.lerp(path[j], path[j + 1], s * steps - j), dt = V.norm(V.sub(path[j + 1], path[j]));
        let w = V.cross(UPV, dt); w = V.len(w) < 1e-3 ? V.perp(dt) : V.norm(w); let nrm = V.cross(dt, w); if (nrm[1] < 0) nrm = V.mul(nrm, -1);
        // Opposite leaf pairs cross the preceding pair (maples). The blades turn
        // back towards the sky even when the petioles emerge almost vertically.
        if (opposite && !info.compound && i % 2) w = V.rot(w, dt, 1.18);
        for (const side of end ? [0] : opposite && !info.compound ? [-1, 1] : [i % 2 ? 1 : -1]) {
          const b = end ? rng.range(-0.25, 0.25) : rng.range(48, 72) * DEG, lf = rng.range(-0.3, 0.16) - 0.5 * pend;
          const A = V.norm(V.add(V.add(V.mul(dt, Math.cos(b)), V.mul(w, (side || 1) * Math.sin(b))), V.mul(nrm, lf)));
          let X = V.cross(A, nrm); X = V.len(X) < 1e-3 ? V.perp(A) : V.norm(X); X = V.rot(X, A, rng.range(-0.55, 0.55));
          let N = V.cross(X, A); if (N[1] < 0) { N = V.mul(N, -1); X = V.mul(X, -1); }
          leaves.push({ o: q, A, X, N, L: leafM * scale * rng.range(0.74, 1.14) * (0.82 + 0.18 * s), sprig: id, node: end ? -1 : i, side });
        }
      }
    };
    for (const br of twigs) {
      const lenM = br.length * H * (1 - start), n = Math.max(0, Math.round(lenM / gap + rng.next() - 0.5)); let az = rng.range(0, TAU);
      for (let i = 0; i < n; i++) {
        const u = lerp(start, 1, (i + 0.2 + 0.6 * rng.next()) / n), a = atU(br, u), ref = V.perp(a.t), bin = V.cross(a.t, ref), radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
        sprig(a.p, V.norm(V.add(V.add(V.mul(a.t, 0.55), V.mul(radial, 0.78)), [0, 0.3 - 1.3 * pend, 0])), br.id, false); az += 2.399963 + rng.range(-0.4, 0.4);
      }
      if (lead >= 1 || rng.next() < lead) { const e = atU(br, 1); sprig(e.p, V.norm(V.add(e.t, [0, 0.12 - 0.9 * pend, 0])), br.id, true); } // the twig's own leading shoot
    }
    for (const br of inner) {
      const st = i0(br), n = Math.max(0, Math.round(0.5 * br.length * H * (0.94 - st) / gap + rng.next() - 0.5)); let az = rng.range(0, TAU);
      for (let i = 0; i < n; i++) {
        const u = lerp(st, 0.94, (i + 0.2 + 0.6 * rng.next()) / n), a = atU(br, u), ref = V.perp(a.t), bin = V.cross(a.t, ref), radial = V.add(V.mul(ref, Math.cos(az)), V.mul(bin, Math.sin(az)));
        sprig(a.p, V.norm(V.add(V.add(V.mul(a.t, 0.3), V.mul(radial, 0.85)), [0, 0.08 - 1.3 * pend, 0])), br.id, false); az += 2.399963 + rng.range(-0.4, 0.4);
      }
    }
    return (sk.heroLeaves = { leaves, sprigs, leafM, gap, opposite, compound: info.compound, info });
  }

  /** The side shoots of a conifer at the hero level: [{ o, A, X, N, L (m), branch, side }], set along every live branch. */
  function heroShootLayout(sk, quality = 1) {
    if (sk.heroShoots) return sk.heroShoots;
    const P = sk.P, F = P.foliage, B = P.branching, H = P.heightM, spec = VA.SHOOTS[P.render.atlas] ? VA.SHOOT_SPRAYS[P.render.atlas] : null, scale = !spec;
    const rng = new Rand(hashSeed('heroshoots', P.id, P.seed, P.stage, P.form || '')), small = (0.6 + 0.4 * clamp(H / 8, 0, 1)) * (F.cardScale || 1);
    const Lsh = spec ? spec.lengthM[0] * small : clamp(0.46 * sizeFor(H) * ((F.spray || 0.12) / 0.12), 0.16, 0.6), fir = !!(spec && spec.ranks);
    const lift = F.lift ?? (0.08 + (B.upturn || 0) * 0.3 - (B.pendulous || 0) * 0.2) - (scale ? 0.42 : 0), live = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.pts.length > 1);
    const clothed = (b) => b.length * H * (b.level === 1 ? 1 - Math.max(F.start || 0.2, 0.1) : 0.97);
    let Ltot = 0; for (const b of live) Ltot += clothed(b);
    const target = (scale ? HERO_BUDGET.scale : HERO_BUDGET.shoot) * clamp(F.density, 0.5, 1.4) * clamp(quality, 0.25, 1.5) * clamp(H / 9, 0.12, 1);
    const gap = clamp(Ltot / Math.max(1, target - live.length), Lsh * 0.09, Lsh * 0.9), big = clamp(Math.pow(gap / (Lsh * 0.16), 0.4), 0.8, 1.35), out = [];
    const push = (p, t, y, L, branch, side) => {
      let across = V.cross([0, 1, 0], t); across = V.len(across) < 1e-3 ? V.perp(t) : V.norm(across); let N0 = V.cross(t, across); if (N0[1] < 0) N0 = V.mul(N0, -1);
      const A = turnUp(y, lift); let X = V.cross(N0, A); X = V.len(X) < 1e-3 ? V.perp(A) : V.norm(X); X = V.rot(X, A, rng.range(-1, 1) * (scale ? 1.15 : fir ? 0.22 : 0.42));
      let N = V.cross(A, X); if (N[1] < 0) { N = V.mul(N, -1); X = V.mul(X, -1); }
      out.push({ o: p, A, X, N, L, branch, side });
    };
    for (const br of live) {
      const len = clothed(br), n = Math.max(0, Math.round(len / gap + rng.next() - 0.5)), lenM = br.length * H; let sd = rng.sign();
      for (let i = 0; i < n; i++, sd = -sd) {
        const d = len * (i + 0.25 + 0.5 * rng.next()) / n, a0 = fromTip(br, d, H);
        // (1.86) a spruce's or fir's side shoots keep to the level as their branchlet sags under its load (they grew out before the
        // weight came on, and turn back toward the light): set out from its run with the fall taken half out, not along a drooping limb
        const tl = spec && Math.hypot(a0.t[0], a0.t[2]) > 0.25 ? V.norm([a0.t[0], a0.t[1] * 0.5, a0.t[2]]) : a0.t, a = { p: a0.p, t: tl };
        let across = V.cross([0, 1, 0], a.t); across = V.len(across) < 1e-3 ? V.perp(a.t) : V.norm(across);
        const radial = V.norm(V.rot(across, a.t, rng.range(-0.5, 0.5) * (fir ? 0.35 : scale ? 1.3 : 0.9))), ang = rng.range(38, 64) * DEG * (fir ? 1.15 : 1);
        push(a.p, a.t, V.norm(V.add(V.mul(a.t, Math.cos(ang)), V.mul(radial, sd * Math.sin(ang)))), Lsh * big * rng.range(0.72, 1.08) * (0.72 + 0.28 * Math.min(1, d / Math.max(0.05, lenM * 0.5))), br.id, sd);
      }
      const e = fromTip(br, Math.min(lenM * 0.5, Lsh * 0.5), H), tip = br.pts[br.pts.length - 1], dir = V.sub(tip, e.p);
      push(e.p, e.t, V.len(dir) > 1e-7 ? V.norm(dir) : e.t, Lsh * big * rng.range(0.95, 1.15), br.id, 0); // the branch's own leading shoot
    }
    const tr = sk.branches[0], top = tr.pts[tr.pts.length - 1];
    if (sk.brokenAt >= 1) { push([top[0], top[1] - Lsh * 0.8 / H, top[2]], [0, 1, 0], dirFrom(rng.range(0, TAU), 0.05), Lsh * 1.1, 0, 0); for (let i = 0; i < 6; i++) push([top[0], top[1] - Lsh * (0.5 + 0.1 * i) / H, top[2]], [0, 1, 0], dirFrom(i * TAU / 6 + rng.range(-0.4, 0.4), rng.range(45, 65) * DEG), Lsh * 0.85, 0, i % 2 ? 1 : -1); }
    return (sk.heroShoots = { shoots: out, Lsh, gap, scale, fir });
  }

  function heroFoliage(M, sk, quality = 1) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, conifer = P.type === 'conifer', cards = sk.cards, shade = sk.shade, regions = VA.regionsFor(P.render.atlas);
    const rng = new Rand(hashSeed('heromesh', P.id, P.seed, P.stage)), aoAt = (p) => skyAO(sk, p);
    sk.heroCount = 0;
    if (cards.length && cards[0].tuft) {
      // Pine: the same tufts, more of them (the short shoots the near level leaves out), every one three cards crossed.
      const want = HERO_BUDGET.tuft * clamp(quality, 0.25, 1.5) * clamp(H / 9, 0.15, 1), d0 = clamp(F.density, 0.1, 3) * 2.6, tufts = (d) => collectTufts(sk, new Rand(hashSeed('herotufts', P.id, P.seed, P.stage)), d);
      let t = tufts(d0); if (t.length < want * 0.8) t = tufts(d0 * clamp(want / Math.max(1, t.length), 1, 6));
      const keep = Math.min(1, want * 1.15 / Math.max(1, t.length));
      for (const c of t) { if (c.keep * 0.999 >= keep && keep < 1) continue; const m = V.add(c.o, V.mul(c.y, c.size * 0.5)); c.ao = aoAt(m); drawCard(M, sk, c, regions, 1, true, 1, c.brush ? 4 : 3); sk.heroCount++; }
      return;
    }
    if (conifer) {
      const L = heroShootLayout(sk, quality), reg = regions[0], wide = L.scale ? 0.56 : 0.5, fold = L.scale ? 0.18 : L.fir ? 0.2 : 0.52;
      if (H > 4 && !VA.SHOOTS[P.render.atlas]) coniferCore(M, sk, rng, 0.3, false);
      for (const s of L.shoots) {
        const Lu = s.L * unit, mid = [s.o[0] + s.A[0] * Lu * 0.5, s.o[1] + s.A[1] * Lu * 0.5, s.o[2] + s.A[2] * Lu * 0.5], ao = aoAt(mid), o = outOf(sk, mid);
        const nOut = V.norm([s.N[0] * 0.45 + o[0] * 0.7, s.N[1] * 0.45 + o[1] * 0.7 + 0.1, s.N[2] * 0.45 + o[2] * 0.7]);
        foldCard(M, s.o, s.A, s.X, s.N, Lu, Lu * wide, reg, true, fold, L.scale ? 0.16 : 0.04, nOut, PART.CARD + 0.45 * clamp(rng.next() * 0.25 + (1 - ao) * 0.3, 0, 1), ao * 0.86, ao * 1.04 > 1 ? 1 : ao * 1.04, rng.next() < 0.5);
      }
      sk.heroCount = L.shoots.length; return;
    }
    const L = heroLeafLayout(sk, quality);
    if (!L) { for (const c of cards) drawCard(M, sk, c, regions, 1, true); sk.heroCount = cards.length; return; }
    // Keep the long curtains that define a weeper at the other levels. Individual
    // shoots alone end well above the bottom of the strands.
    for (const c of cards) if (c.narrow) drawCard(M, sk, c, regions, 1, true);
    // Budget whole shoots, including their ribbons. Distribute omissions through
    // a crowded crown so the last limbs in traversal order stay leafy too.
    const regs = L.info.regions, blade = L.info.blade, aspect = L.info.aspect, aoS = new Float32Array(L.sprigs.length);
    const cost = new Uint16Array(L.sprigs.length);
    for (const f of L.leaves) cost[f.sprig] += 4;
    let total = 0;
    for (let i = 0; i < cost.length; i++) {
      cost[i] += 2 * (L.sprigs[i].path.length - 1);
      total += cost[i];
    }
    const fraction = Math.min(1, (190000 - M.n / 3) / Math.max(1, total));
    let credit = 0;
    for (let i = 0; i < L.sprigs.length; i++) {
      credit += fraction * cost[i];
      if (credit < cost[i]) continue;
      credit -= cost[i];
      const s = L.sprigs[i], ao = (aoS[i] = aoAt(s.b)), d = V.sub(s.b, s.a), dl = V.len(d); if (dl < 1e-7) continue;
      // the shoot itself: a ribbon a few millimetres wide (a tube would cost six times the triangles for a line on the screen)
      let w = V.cross(d, [0, 1, 0]); w = V.len(w) < 1e-9 ? [1, 0, 0] : V.norm(w); const hw = 0.0028 * unit, n = V.norm(V.cross(w, d)), nn = n[1] < 0 ? V.mul(n, -1) : n;
      const vq = (p, sx, v) => ({ p: V.add(p, V.mul(w, sx * hw)), n: nn, u: sx > 0 ? 0.08 : 0, v, part: PART.BARK, ao: 0.5 + 0.4 * ao });
      let left = vq(s.a, -1, 0), right = vq(s.a, 1, 0), v = 0;
      for (let j = 1; j < s.path.length; j++) {
        const p = s.path[j], width = 1 - 0.6 * j / (s.path.length - 1);
        v += V.len(V.sub(p, s.path[j - 1])) * 40;
        const nextL = vq(p, -width, v), nextR = vq(p, width, v);
        M.quad(left, right, nextR, nextL);
        left = nextL; right = nextR;
      }
    }
    for (const f of L.leaves) {
      if (!aoS[f.sprig]) continue;
      sk.heroCount++;
      const Hc = f.L / blade * unit, ao = clamp(aoS[f.sprig] * rng.range(0.9, 1.08), 0.12, 1), o = outOf(sk, f.o);
      const nOut = V.norm([f.N[0] * 0.55 + o[0] * 0.62, f.N[1] * 0.55 + o[1] * 0.62 + 0.08, f.N[2] * 0.55 + o[2] * 0.62]);
      foldCard(M, f.o, f.A, f.X, f.N, Hc, Hc * aspect, regs[(rng.next() * regs.length) | 0], false, rng.range(0.12, 0.38), rng.range(0.04, 0.22), nOut, PART.CARD + 0.45 * clamp(rng.next() * 0.3 + (1 - ao) * 0.3, 0, 1), ao * 0.94, ao, rng.next() < 0.5);
    }
  }

  /* ================================================================ MESHING */
  function sidesFor(rM, lod) {
    const s = rM > 0.18 ? 12 : rM > 0.07 ? 9 : rM > 0.03 ? 6 : rM > 0.016 ? 4 : 3;
    return lod === 0 ? s : lod === 1 ? Math.max(3, Math.ceil(s * 0.55)) : Math.max(3, Math.ceil(s * 0.4));
  }
  // The hero level's tubes: rounder at every girth (a 40 cm stem 20 sides, a 3 cm branch 8, a twig 4).
  const heroSides = (rM) => (rM > 0.3 ? 24 : rM > 0.18 ? 20 : rM > 0.1 ? 16 : rM > 0.05 ? 12 : rM > 0.025 ? 8 : rM > 0.012 ? 6 : rM > 0.006 ? 5 : 4);
  function thin(pts, rad, keep) { if (pts.length <= keep) return [pts, rad]; const P = [], R = []; for (let i = 0; i < keep; i++) { const k = Math.round(i / (keep - 1) * (pts.length - 1)); P.push(pts[k]); R.push(rad[k]); } return [P, R]; }

  /* ---- LIMBS: girth-true bark, junction sockets and collars, tip closures, buttresses and surface roots.
   * The mesh techniques of this section are adapted, in this generator's own terms, after TreeGen Studio (MIT, © 2026
   * SamG-Coder and contributors): whole turns of bark chosen from the limb's girth, a collar that swells toward the parent, a
   * socket ring seated on the parent's surface with its normals blended into it, fan-closed tips, buttress ridges that decay
   * with height, and anchoring roots that leave the root flare.
   *
   * BARK BY GIRTH. The renderers read a bark vertex's uv as (u × 2 turns of the texture, v × 0.7 repeats per metre of the
   * instance's height) — see the tree shaders of app.js and planetview.js. So that one repeat of the bark covers about the same
   * patch of wood on the trunk as on a limb, u carries a WHOLE number of turns chosen from the limb's girth at its base (held
   * along the limb: no seam jump), and v advances by arc length over a tile height that follows the local girth (so the grain
   * keeps its proportions as the limb tapers) between a floor for twigs and the nominal tile. */
  const BARK_TILE_M = 0.8, BARK_TILE_MIN = 0.04, BARK_GRAIN = 1.3; // one repeat of the bark across (m); the finest tile; how much longer than wide the grain may run
  /** How many whole turns of the bark texture go round a stem of this circumference (metres). */
  const barkLoops = (circM, scale = 1) => Math.max(1, Math.round(circM / (BARK_TILE_M * scale)));
  /** The height in metres one repeat of the bark covers on a stem of this circumference carrying `loops` turns. */
  const barkTile = (circM, loops, scale = 1) => clamp(BARK_GRAIN * circM / loops, BARK_TILE_MIN, 1.15 * BARK_TILE_M * scale);
  // A branch's base swells toward the stem it leaves (the branch collar): × (1 + k·e^(−s/λ)), s metres out from the parent's
  // surface, λ a little over the branch's own radius (and never under 2% of its length). Levels 1 and 2 only.
  const COLLAR = [0, 0.38, 0.26];
  const COLLAR_RING_M = 0.022; // the base radius from which a limb off the trunk gets a ring of its own for the collar's ease-back (near level)
  /** The collar's radius multiplier `sM` metres along a branch of base radius rM and length lenM at `level`. */
  const collarProfile = (sM, rM, lenM, level) => 1 + (COLLAR[level] || 0) * Math.exp(-Math.max(0, sM) / Math.max(1.1 * rM, 0.02 * lenM, 1e-6));

  /* The SOCKET of a branch on its parent: instead of starting on the parent's axis, buried, the branch's first ring is seated
   * on the parent's surface (a little under the bark), each of its vertices where that side of the branch — swollen by its
   * collar — comes out of the parent, with a normal turned most of the way to the parent's, so light runs across the join
   * without a crease. `par` is the parent AS MESHED at this level of detail ({ pts, rad }), so the ring sits on the surface that
   * is drawn. Returns null where there is nothing to seat (the branch leaves the parent's end, runs nearly along it, or never
   * comes out of it). All lengths are in the skeleton's unit space. */
  function limbSocket(par, pts, rad, sides, k) {
    const p0 = pts[0], np = par.pts.length; let best = Infinity, A = null, tp = null, Rp = 0, slope = 0, atEnd = false;
    for (let i = 0; i < np - 1; i++) {
      const a = par.pts[i], b = par.pts[i + 1], ab = V.sub(b, a), L2 = V.dot(ab, ab) || 1e-12, u = clamp(V.dot(V.sub(p0, a), ab) / L2, 0, 1), q = V.add(a, V.mul(ab, u)), dd = V.sub(p0, q), d2 = V.dot(dd, dd);
      if (d2 < best) { best = d2; A = q; const L = Math.sqrt(L2); tp = V.mul(ab, 1 / L); Rp = lerp(par.rad[i], par.rad[i + 1], u); slope = (par.rad[i + 1] - par.rad[i]) / L; atEnd = i === np - 2 && u > 0.985; }
    }
    if (!A || atEnd) return null;
    const rc = rad[0]; let j = 1;
    for (; j < pts.length - 1; j++) { const w = V.sub(pts[j], A), ax = V.dot(w, tp); if (Math.sqrt(Math.max(0, V.dot(w, w) - ax * ax)) > Rp + rc) break; }
    let d = V.sub(pts[j], A); const dl = V.len(d); if (dl < 1e-9) return null; d = V.mul(d, 1 / dl);
    const ct = V.dot(d, tp), s2 = 1 - ct * ct; if (s2 < 0.07) return null; // under ~15° off the parent: it runs along it
    const rS = Math.min(rc * (1 + k), 0.94 * Rp), e1 = V.norm(V.sub(tp, V.mul(d, ct))), e2 = V.cross(d, e1), dperp = V.sub(d, V.mul(tp, ct));
    const ring = []; let tmax = -Infinity, tmin = Infinity;
    for (let q = 0; q < sides; q++) {
      const a = q / sides * TAU, e = V.add(V.mul(e1, Math.cos(a)), V.mul(e2, Math.sin(a))), w = V.mul(e, rS), wa = V.dot(w, tp), wp = V.sub(w, V.mul(tp, wa));
      const b = 2 * V.dot(wp, dperp), c0 = V.dot(wp, wp); let Rin = Rp * 0.95, t = 0;
      for (let pass = 0; pass < 2; pass++) { t = (-b + Math.sqrt(Math.max(0, b * b - 4 * s2 * (c0 - Rin * Rin)))) / (2 * s2); Rin = Math.max(0, Rp + slope * (wa + ct * t)) * 0.95; }
      const off = V.add(w, V.mul(d, t)), nP = V.norm(V.add(wp, V.mul(dperp, t))), n = V.norm(V.add(V.mul(nP, 0.62), V.mul(e, 0.38)));
      // The parent is a bent, tapering tube, not the cylinder solved against: a vertex that came out beyond the surface as drawn
      // (past a bend, or where the parent thins) is drawn back to just under it.
      let p = V.add(A, off), bd = Infinity, bq = null, br = 0;
      for (let i = 0; i < np - 1; i++) { const a0 = par.pts[i], ab = V.sub(par.pts[i + 1], a0), u = clamp(V.dot(V.sub(p, a0), ab) / (V.dot(ab, ab) || 1e-12), 0, 1), q0 = V.add(a0, V.mul(ab, u)), dq = V.len(V.sub(p, q0)); if (dq < bd) { bd = dq; bq = q0; br = lerp(par.rad[i], par.rad[i + 1], u); } }
      if (bd > 0.97 * br && bd > 1e-12) p = V.add(bq, V.mul(V.sub(p, bq), 0.95 * br / bd));
      ring.push({ p, n: V.len(n) > 0.5 ? n : nP, t, crotch: Math.max(0, V.dot(e, tp) * Math.sign(ct)) * Math.abs(ct) });
      if (t > tmax) tmax = t; if (t < tmin) tmin = t;
    }
    if (!(tmax < dl)) return null; // the branch never clears its parent
    ring.push(ring[0]);
    return { A, d, e1, ring, tmax, tmin, rS, rc, j, dl, Rp };
  }

  /* One limb as a swept tube (parallel-transport frames, as core.js `tube`), with what a tree's wood needs on top of it:
   *  o.H        the tree's height in metres (the skeleton is unit-high);
   *  o.loops    whole turns of bark round the limb, o.scale the species' bark scale (see BARK BY GIRTH);
   *  o.frame    the first ring's reference direction; o.ring0 a seated socket ring (limbSocket) in place of the first ring;
   *  o.shape    (i, angle) → a radius multiplier round ring i (buttress ridges), normals following it;
   *  o.lean     (i) → [direction, weight]: ring i's normals turned that far toward a direction (a root's toward the stem's face);
   *  o.ringAO   (i, k) → an ambient-occlusion multiplier (junction crotches, the root collar);
   *  o.tip      'point' closes the last segment to an apex (a live shoot's end: fewer triangles than the open ring it
   *             replaces), 'cap' closes the last ring with a fan (cut and broken ends), o.dome how far the fan's centre stands
   *             out (× the end radius), o.capPart its part. Fan and apex triangles take their own u at the apex, so the bark on
   *             them is not pulled to a point. */
  function limbTube(M, pts, radii, sides, part, aoFn, o) {
    const n = pts.length; if (n < 2 || sides < 3) return;
    const H = o.H, loops = o.loops || 1, scale = o.scale || 1, uK = loops * 0.5 / sides, vK = 30 / 0.7;
    const tang = pts.map((p, i) => V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let nrm = o.frame || V.perp(tang[0]), v = 0; const rings = [];
    for (let i = 0; i < n; i++) {
      const t = tang[i]; nrm = V.norm(V.sub(nrm, V.mul(t, V.dot(nrm, t))));
      const bin = V.cross(t, nrm), tile = barkTile(TAU * radii[i] * H, loops, scale);
      if (i > 0) v += V.len(V.sub(pts[i], pts[i - 1])) / barkTile(TAU * (radii[i] + radii[i - 1]) * 0.5 * H, loops, scale);
      const ring = [];
      if (i === 0 && o.ring0) {
        for (let k = 0; k <= sides; k++) { const s = o.ring0[k]; ring.push({ p: s.p, n: s.n, u: k * uK, v: (s.t - o.t0) / tile * vK, part, ao: (aoFn ? aoFn(s.p) : 1) * (o.ringAO ? o.ringAO(0, k) : 1) }); }
        rings.push(ring); continue;
      }
      const ao = aoFn ? aoFn(pts[i], i / (n - 1)) : 1, lean = o.lean ? o.lean(i) : null;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = V.add(V.mul(nrm, Math.cos(a)), V.mul(bin, Math.sin(a))), f = o.shape ? o.shape(i, a) : 1;
        ring.push({ p: V.add(pts[i], V.mul(d, radii[i] * f)), n: lean && lean[1] > 0 ? V.norm(V.add(V.mul(d, 1 - lean[1]), V.mul(lean[0], lean[1]))) : d, u: k * uK, v: v * vK, part, ao: o.ringAO ? ao * o.ringAO(i, k) : ao });
      }
      if (o.shape) for (let k = 0; k <= sides; k++) { // a ridged ring: the normal is square to the ring's own outline
        const a = ring[(k + sides - 1) % sides].p, b = ring[(k + 1) % sides].p, nn = V.cross(V.sub(b, a), t);
        if (V.len(nn) > 1e-12) ring[k] = Object.assign({}, ring[k], { n: V.norm(nn) });
      }
      rings.push(ring);
    }
    const point = o.tip === 'point' && n >= 3, last = rings[n - 1], endT = tang[n - 1];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k];
      if (point && i === n - 2) M.tri(a, { p: pts[n - 1], n: V.norm(V.add(V.add(a.n, b.n), endT)), u: (a.u + b.u) / 2, v: d.v, part, ao: d.ao }, b);
      else M.quad(a, d, c, b);
    }
    if (o.tip === 'cap' && radii[n - 1] > 0) {
      const r = radii[n - 1], dome = o.dome || 0, cp = o.capPart ?? part, centre = V.add(pts[n - 1], V.mul(endT, r * dome)), vc = last[0].v + r / barkTile(TAU * r * H, loops, scale) * vK;
      for (let k = 0; k < sides; k++) {
        const a = last[k], b = last[k + 1], na = dome ? V.norm(V.add(a.n, V.mul(endT, 0.6))) : endT, nb = dome ? V.norm(V.add(b.n, V.mul(endT, 0.6))) : endT;
        M.tri({ p: centre, n: endT, u: (a.u + b.u) / 2, v: vc, part: cp, ao: a.ao }, { ...a, n: na, part: cp }, { ...b, n: nb, part: cp });
      }
    }
  }

  /* BUTTRESSES AND SURFACE ROOTS (trunk.buttresses / trunk.buttress, trunk.roots / trunk.rootLength; all 0 unless a species
   * opts in, and grown in with age: rootAge 0 on a sapling … 1 on an old tree). Buttress ridges are an angular modulation of
   * the trunk's radius that decays with height — after TreeGen Studio's `ridge · (1 − t/h)^2.6` — each ridge with a strength of
   * its own. A surface root is a short tapering tube that leaves the flare low on the stem (down a ridge where there are
   * ridges, else on golden-angle azimuths), lies half in the ground and dives at its end. Deterministic per seed. */
  function rootPlan(sk) {
    if (sk.rootPlan) return sk.rootPlan;
    const P = sk.P, T = P.trunk, H = P.heightM, age = P.rootAge ?? 1, N = age > 0 ? Math.round(clamp(T.buttresses || 0, 0, 12)) : 0, S = N ? clamp(T.buttress || 0, 0, 1) * age : 0;
    const nR = Math.round(clamp(T.roots || 0, 0, 12) * Math.min(1, age * 1.25)), r = new Rand(hashSeed('roots', P.id, P.seed, P.stage));
    const amp = []; for (let j = 0; j < Math.max(N, 1); j++) amp.push(0.55 + 0.9 * r.next());
    const hB = N && S > 0 ? clamp(T.buttressHeight || P.trunk.dbh * (1.6 + 3.4 * S), 0.3, 0.3 * H) : 0, phase = r.range(0, TAU), roots = [];
    for (let i = 0; i < nR; i++) roots.push({ ridge: N ? (N >= nR ? Math.round(i * N / nR) % N : i % N) : -1, az: N ? 0 : phase + i * 2.399963, jit: r.range(-0.25, 0.25), len: r.range(0.7, 1.3), wig: r.range(0, TAU), sway: r.range(0.04, 0.12) });
    // ridge j stands at angle j·TAU/N round the trunk's first ring; `at` is the multiplier at angle a and height hM
    const decay = (hM) => (hB > 0 && hM < hB ? Math.pow(1 - hM / hB, 2.6) : 0);
    const toe = (hM) => (hB > 0 && hM < hB ? 2.2 * Math.exp(-hM / (0.12 * hB)) : 0); // the foot of a ridge sweeps out along the ground, where its root leaves it
    const ridge = (a) => { const x = a * N / TAU, j = Math.round(x); return amp[((j % N) + N) % N] * Math.pow(Math.cos(Math.PI * (x - j)), 2); };
    return (sk.rootPlan = { N, S, hB, amp, roots, decay, at: (a, hM) => (S > 0 ? 1 + S * ridge(a) * (1.8 * decay(hM) + toe(hM)) : 1), mean: (hM) => (S > 0 ? 1 + 0.9 * S * decay(hM) * amp.reduce((x, y) => x + y, 0) / N : 1) });
  }
  // The trunk's points with rings added low on the stem where the ridges change fastest (the flare is put back on them exactly).
  function buttressRings(sk, pts, rad) {
    const P = sk.P, H = P.heightM, R = rootPlan(sk), fl = (y) => 1 + P.trunk.flare * Math.exp(-y * H / 0.55), outP = [pts[0]], outR = [rad[0]];
    const want = [0.08, 0.25, 0.55].map((f) => f * R.hB / H); let w = 0;
    for (let i = 1; i < pts.length; i++) {
      const y0 = pts[i - 1][1], y1 = pts[i][1];
      for (; w < want.length && want[w] < y1 - 0.03 / H; w++) {
        const y = want[w]; if (y < y0 + 0.03 / H || !(y1 > y0)) continue;
        const k = (y - y0) / (y1 - y0); outP.push(V.lerp(pts[i - 1], pts[i], k)); outR.push(lerp(rad[i - 1] / fl(y0), rad[i] / fl(y1), k) * fl(y));
      }
      outP.push(pts[i]); outR.push(rad[i]);
    }
    return [outP, outR];
  }
  function meshRoots(M, sk, frame, aoFn) {
    const P = sk.P, H = P.heightM, R = rootPlan(sk), trunk = sk.branches[0], c0 = trunk.pts[0], Rg0 = trunk.radii[0], scale = P.bark.scale || 1;
    const rBH = P.trunk.dbh / 2 / H, t0 = V.norm(V.sub(trunk.pts[1], c0)), nrm = V.norm(V.sub(frame, V.mul(t0, V.dot(frame, t0)))), bin = V.cross(t0, nrm);
    for (const ro of R.roots) {
      const a = ro.ridge >= 0 ? ro.ridge * TAU / R.N : ro.az, k = ro.ridge >= 0 ? R.at(a, 0) : 1;
      let o = V.add(V.mul(nrm, Math.cos(a)), V.mul(bin, Math.sin(a))); o = V.norm([o[0], 0, o[2]]); const side = [-o[2], 0, o[0]];
      const Rg = Rg0 * k, L = Math.max(0.05, (P.trunk.rootLength || 1.2) * ro.len) / H * Math.min(1, 0.5 + 0.5 * (P.rootAge ?? 1));
      // its girth where it leaves the stem, after TreeGen Studio's anchoring roots: radius × (0.24 + 0.21·flare)
      const rr = Math.min(0.2 * Rg, rBH * (0.24 + 0.21 * P.trunk.flare) * (1 + R.S)) * (0.85 + 0.5 * (ro.len - 0.7));
      // [distance out from the stem's centre, height of its axis (× its radius), radius (× rr)]: it starts inside the stem under the
      // ridge (whose foot is the web above it), comes out at the ridge's end, runs out half buried and dives.
      const prof = [[0.8 * Rg0, 1.25, 1.3], [0.5 * (Rg0 + Rg), 0.95, 1.12], [Rg, 0.7, 0.96], [Rg + 0.26 * L, 0.38, 0.82], [Rg + 0.56 * L, 0.1, 0.6], [Rg + 0.82 * L, -0.2, 0.38], [Rg + L, -0.9, 0.14]];
      const pts = prof.map(([rho, y]) => { const s = Math.max(0, rho - Rg) / L, wob = Math.sin(ro.wig + s * 3.3) * ro.sway * L * s + ro.jit * L * s * s; return [c0[0] + o[0] * rho + side[0] * wob, c0[1] + y * rr, c0[2] + o[2] * rho + side[2] * wob]; });
      const rad = prof.map((q) => q[2] * rr), sides = rr * H > 0.035 ? 5 : 4;
      const face = V.norm([o[0], 0.45, o[2]]); // the stem's own face where the root leaves it: the root's first rings are lit as that is, so the join does not read as a cut
      limbTube(M, pts, rad, sides, PART.BARK, aoFn, { H, loops: barkLoops(TAU * rr * H, scale), scale, tip: 'point', frame: [0, 1, 0], lean: (i) => [face, [0.6, 0.5, 0.3, 0.12][i] || 0], ringAO: (i) => 0.6 + 0.4 * Math.min(1, i / 3) });
    }
  }

  // The card set and the shade from the foliage itself (computed once per tree): cards keep it as their ao, bark inside the crown is darkened by it.
  function ensureShade(sk) {
    const P = sk.P, cards = sk.cards || (sk.cards = collectCards(sk));
    if (!sk.shade) {
      sk.shade = cards.length ? foliageShade(sk, cards) : () => 1;
      const sr = new Rand(hashSeed('shade', P.id, P.seed, P.stage));
      for (const c of cards) {
        const m = V.add(c.o, V.mul(c.y, c.size * 0.5));
        c.ao = skyAO(sk, m);
        if (c.shade == null) c.shade = clamp(sr.next() * 0.22 + (1 - c.ao) * 0.3, 0, 1);
      }
    }
    return cards;
  }

  function meshTree(sk, lod, quality = 1) {
    const P = sk.P, H = P.heightM, M = new MeshBuilder(lod === 3 ? 1 << 18 : lod === 0 ? 1 << 15 : 1 << 12), conifer = P.type === 'conifer';
    const detail = clamp(quality, 0.2, 3);
    const hero = lod === 3; if (hero) lod = 0; // the hero level: the near level's wood drawn finer, and leaves and shoots in place of the cards (heroFoliage). Set before
    // `maxLevel`: read after it, the hero level had lod 3 there and kept only the limbs (a conifer's not even those).
    const maxLevel = lod === 0 ? 9 : lod === 1 ? (conifer ? 1 : 2) : (conifer ? 0 : 1);
    const twigCut = P.wood.physics ? (conifer ? WOOD_TWIG_CUT.conifer : WOOD_TWIG_CUT.broadleaf) : 1;
    const cards = ensureShade(sk), shade = sk.shade;
    const barkAO = (p) => clamp(0.55 + 0.45 * Math.min(1, p[1] * 3) * (conifer && p[1] > sk.cb ? 0.8 : 1), 0.4, 1) * (0.4 + 0.6 * shade(p));
    // Limbs. `meshed` keeps each limb as it was drawn at this level, so a child's socket is seated on the surface that is there.
    const meshed = new Map(), scale = P.bark.scale || 1, trunk = sk.branches[0], RP = rootPlan(sk), probe = sk.probe;
    let trunkFrame = null;
    // The hero level's finest wood: twigs down to 6 mm (7 mm on a conifer), or thicker where a big crown would spend more than
    // HERO_WOOD triangles on them (the thinnest go first; the leaves and shoots carry the rest).
    let heroCut = conifer ? 0.007 : 0.006, nearCut = 0;
    // The near level likewise: its finer wood (orders 2 and up) is kept to NEAR_WOOD triangles, the thinnest left out first.
    if (lod === 0 && !hero) {
      const cutOf = (b) => (conifer ? 0.012 : b.level >= 3 ? 0.009 : 0.004) * twigCut;
      const tw = sk.branches.filter((b) => b.level >= 2 && b.radii[0] * H >= cutOf(b)).map((b) => { const sd = Math.min(sidesFor(b.radii[0] * H, 0), b.level === 2 ? 4 : 3); return [b.radii[0] * H, sd * 2 * (Math.min(b.pts.length, b.level >= 3 ? 2 : P.branching.shoots === 'round' ? 5 : 3) - 1) + sd]; }).sort((a, b) => b[0] - a[0]);
      let sum = 0; for (const [r, c] of tw) { sum += c; if (sum > (conifer ? NEAR_WOOD_PINE : NEAR_WOOD)) { nearCut = r; break; } }
    }
    // and the middle level's limbs and branches (orders 1 and 2: a broadleaf's open crown has hundreds) to MID_WOOD.
    let midCut = 0;
    if (lod === 1) {
      const tw = sk.branches.filter((b) => b.level >= 1 && b.level <= maxLevel && b.radii[0] * H >= 0.01).map((b) => { const sd = Math.min(sidesFor(b.radii[0] * H, 1), b.level === 1 ? (conifer && !sk.scaffold ? 4 : 7) : 4); return [b.radii[0] * H, sd * 2 * (Math.min(b.pts.length, 4) - 1) + sd]; }).sort((a, b) => b[0] - a[0]);
      let sum = 0; for (const [r, c] of tw) { sum += c; if (sum > MID_WOOD) { midCut = r; break; } }
    }
    if (hero) {
      const tw = sk.branches.filter((b) => b.level >= 2 && b.radii[0] * H >= heroCut).map((b) => [b.radii[0] * H, heroSides(b.radii[0] * H) * 2 * (Math.min(b.pts.length, b.level >= 3 ? 3 : 5) - 1) + heroSides(b.radii[0] * H)]).sort((a, b) => b[0] - a[0]);
      let sum = 0; for (const [r, c] of tw) { sum += c; if (sum > HERO_WOOD) { heroCut = r; break; } }
    }
    for (const br of sk.branches) {
      if (br.level > maxLevel) continue;
      let pts = br.pts, rad = br.radii;
      if (lod === 1) [pts, rad] = thin(pts, rad, br.level === 0 ? 12 : 4);
      if (lod === 2) [pts, rad] = thin(pts, rad, br.level === 0 ? 7 : 3);
      if (lod > 0 && !(!conifer && H < 5 && br.level <= 1) && rad[0] * H < (lod === 2 ? 0.04 * Math.min(1, Math.max(0.35, H / 5)) : 0.01)) continue; // a small plant's stems are all thin: the cut-off follows its size
      // (the middle level of a broadleaf: the branches off the limbs are hidden by the crown from where it is drawn, and their
      // triangles are better spent on foliage — only those thick enough to read between the clusters stay)
      if (lod === 1 && !conifer && br.level >= 2 && H >= 5 && rad[0] * H < 0.02 + 0.012 * clamp((H - 8) / 10, 0, 1)) continue;
      if (lod === 1 && br.level >= 1 && rad[0] * H < midCut) continue;
      if (hero) { if (br.level >= 2) [pts, rad] = thin(pts, rad, br.level >= 3 ? 3 : 5); else if (br.level === 1) [pts, rad] = thin(pts, rad, conifer ? 7 : 10); }
      if (lod === 0 && !hero && br.level >= 2) [pts, rad] = thin(pts, rad, br.level >= 3 ? 2 : P.branching.shoots === 'round' ? 5 : 3); // pine shoots are bare and seen: keep their curve
      if (lod === 0 && !hero && br.level === 1 && conifer) [pts, rad] = thin(pts, rad, 4);
      if (lod === 0 && !hero && br.level === 1 && !conifer) [pts, rad] = thin(pts, rad, 6);
      // Fine twigs are carried by the foliage texture: conifer secondaries thinner than ~1 cm, broadleaf twigs under ~6 mm.
      // Pipe-model twigs are thicker where they carry foliage, so the cut is raised to spend about the same triangles.
      if (lod === 0 && br.level >= 2 && rad[0] * H < (hero ? heroCut : Math.max(nearCut, (conifer ? 0.012 : br.level >= 3 ? 0.009 : 0.004) * twigCut))) continue;
      const part = br.dead ? PART.DEAD : PART.BARK;
      let sides = hero ? heroSides(rad[0] * H) : Math.min(sidesFor(rad[0] * H, lod), br.level === 0 ? 99 : br.level === 1 ? (conifer && !sk.scaffold ? 4 : 7) : br.level === 2 ? 4 : 3);
      if (br.level === 0) {
        // The trunk: turns of bark from its girth at breast height; buttress ridges (their mean swelling at the coarser levels,
        // which have too few sides to carry them); a broadleaf's fork closed over with a low dome between its stems.
        const o = { H, scale, loops: barkLoops(TAU * rad[Math.min(rad.length - 1, Math.round(Math.min(0.5, 1.3 / H) / Math.max(pts[pts.length - 1][1], 1e-6) * (rad.length - 1)))] * H, scale) };
        if (RP.S > 0) {
          if (lod === 0) { sides = Math.max(sides, RP.N * (RP.N <= 6 ? 3 : 2)); [pts, rad] = buttressRings(sk, pts, rad); o.shape = (i, a) => RP.at(a, pts[i][1] * H); o.ringAO = (i, k) => { const hM = pts[i][1] * H, d = RP.decay(hM); return d > 0 ? 1 - 0.3 * d * (1 - Math.min(1, (RP.at(k / sides * TAU, hM) - 1) / (1.8 * RP.S * d + 1e-6))) : 1; }; }
          else rad = rad.map((r, i) => r * RP.mean(pts[i][1] * H));
        }
        o.frame = trunkFrame = V.perp(V.norm(V.sub(pts[1], pts[0])));
        meshed.set(br.id, { pts, rad });
        if (br.broken) Object.assign(o, { tip: 'cap', capPart: PART.DEAD });
        else if ((!conifer || sk.scaffold) && lod === 0) { const n = pts.length, r = rad[n - 1], t = V.norm(V.sub(pts[n - 1], pts[n - 2])); pts = pts.concat([V.add(pts[n - 1], V.mul(t, r * 0.3))]); rad = rad.concat([r * 0.82]); Object.assign(o, { tip: 'cap', dome: 0.42 }); }
        limbTube(M, pts, rad, sides, part, barkAO, o);
        continue;
      }
      const par = meshed.get(br.parent), o = { H, scale, loops: barkLoops(TAU * rad[0] * H, scale), tip: br.dead && rad[rad.length - 1] * H > 0.008 ? 'cap' : br.dead || br.terminal ? 'point' : null, dome: 0.35 }; // a shoot that carries others keeps its end ring: they are seated on it
      if (par && br.parent === trunk.id && (!conifer || sk.scaffold) && (br.attach ?? 1) >= 0.999) {
        // A stem of the fork: set out from the trunk's centre so that its outer side runs on from the trunk's.
        const n = par.pts.length, tp = V.norm(V.sub(par.pts[n - 1], par.pts[n - 2])), d = V.norm(V.sub(pts[1], pts[0])), out = V.sub(d, V.mul(tp, V.dot(d, tp)));
        if (V.len(out) > 0.05) { pts = pts.slice(); pts[0] = V.add(pts[0], V.mul(V.norm(out), Math.max(0, par.rad[n - 1] - rad[0]) * 0.9)); }
      } else if (par && lod < 2 && br.level <= 2) {
        const K = COLLAR[br.level], so = limbSocket(par, pts, rad, sides, K);
        if (so) {
          // The seated ring, then (near, on a limb off the trunk) one ring where the collar has eased most of the way back, then the limb.
          const lenM = (br.length || so.dl) * H, rM = so.rc * H, np = [V.add(so.A, V.mul(so.d, so.tmax))], nr = [so.rS], tMid = (so.tmax + so.tmin) / 2, t1 = so.tmax + 0.8 * so.rc;
          const eased = lod === 0 && br.level === 1 && rM >= COLLAR_RING_M && t1 < so.dl - 0.6 * so.rc; // (a thin limb's collar is carried by its seated ring alone)
          if (eased) { np.push(V.add(so.A, V.mul(so.d, t1))); nr.push(so.rc * collarProfile((t1 - tMid) * H, rM, lenM, br.level)); }
          for (let i = so.j; i < pts.length; i++) { np.push(pts[i]); nr.push(i === so.j ? rad[i] * collarProfile((so.dl - tMid) * H, rM, lenM, br.level) : rad[i]); }
          pts = np; rad = nr; Object.assign(o, { frame: so.e1, ring0: so.ring, t0: so.tmax, ringAO: (i, k) => (i === 0 ? 0.74 - 0.3 * so.ring[k].crotch : i === 1 && eased ? 0.9 : 1) });
          if (probe) probe.push({ id: br.id, level: br.level, lod, parent: br.parent, A: so.A, Rp: so.Rp, rc: so.rc, rS: so.rS, ring: so.ring.map((s) => s.p), par });
        }
      }
      meshed.set(br.id, { pts, rad });
      limbTube(M, pts, rad, sides, part, barkAO, o);
    }
    if (lod === 0 && RP.roots.length) meshRoots(M, sk, trunkFrame, barkAO);
    const regions = VA.regionsFor(P.render.atlas), tufts = cards.length > 0 && !!cards[0].tuft, shoots = cards.length > 0 && !!cards[0].shoot;
    if (hero) { heroFoliage(M, sk, detail); return M; }
    const rng = new Rand(hashSeed('crown', P.id, P.seed, P.stage, lod));
    // The near level keeps every card up to the budget; beyond it cards are dropped evenly (by their `keep` draw)
    // and the survivors grown to cover the same crown.
    const budget = (tufts ? CARD_BUDGET.tuft : shoots ? CARD_BUDGET.shoot : conifer ? CARD_BUDGET.conifer : CARD_BUDGET.broadleaf) * detail;
    const smallK = clamp((5 - H) / 3, 0, 1); // a small tree or a shrub has few cards to begin with: its coarser levels keep more of them, so it does not fall to a stem and a lump
    // (1.87: a broadleaf's middle and far levels cross their sprays as the near level does — one card alone faded out edge-on — and
    // the far level keeps nearly twice the sprays it did, grown less, about a smaller core (0.98 → 0.72): it read as a smooth dark
    // hull with a few sprays poking out of it, unlike the same tree a step nearer. LOD_CEIL still holds: the cards give way.)
    const crossLeaf = lod > 0 && !conifer;
    const frac = [Math.min(1, budget / Math.max(1, cards.length)), (shoots ? 0.62 : tufts && cards[0].brush ? 0.85 : conifer ? 0.5 : 0.45) + (conifer ? 0.25 : 0.12) * smallK, (shoots ? 0.25 : conifer ? 0.2 : 0.32) + (conifer ? 0.3 : 0.2) * smallK][lod];
    const grow = [1, 1.3, conifer ? 1.75 : 1.5][lod] * (lod === 0 ? Math.min(1.45, 1 / Math.sqrt(Math.max(frac, 0.2))) : 1) * (lod > 0 ? Math.pow(Math.min(1, budget / Math.max(1, cards.length)), -0.25) : 1);
    const open = !!(P.branching.scaffold && P.branching.scaffold.limbs > 0); // an open-grown crown on scaffold limbs is seen into from below: no core near, a small one at the middle level
    if (conifer) {
      // A pine's crown is open, its foliage in clumps at the branch ends: only a small core stands in for the far side.
      // (1.84: a pine's core is shaped to where its brushes are, as a broadleaf's is: a stack of clumps up the stem showed as a
      // dark column through an open pine's crown, and under a stone pine's umbrella)
      // (1.86: `foliage.core`, near: a dense-headed pine — the Scots — shows sky through the bare middle of its head without one)
      if (lod === 0 && tufts && P.foliage.core) broadleafCore(M, sk, cards, P.foliage.core, 1, false);
      else if (lod > 0 && tufts) broadleafCore(M, sk, cards, (lod === 1 ? 0.5 : 0.66) * (1 - 0.3 * smallK), 1, lod === 2); // (1.86: from 0.6 and 0.85: far off a pine was a smooth dark ball)
      else if (lod > 0) coniferCore(M, sk, rng, (lod === 1 ? 0.62 : 0.9) * (shoots ? (lod === 1 ? 0.55 : 0.8) : 1) * (1 - 0.3 * smallK), lod === 2);
      else if (H > 4 && P.foliage.kind !== 'fascicle' && !shoots) coniferCore(M, sk, rng, 0.32, false); // the dark inside of the crown, seen through the sprays (a spruce's own shoots fill it)
    } else if (!(lod === 0 && (H < 10 || open))) broadleafCore(M, sk, cards, [0.45, 0.8, 0.72][lod] * (lod ? 1 - 0.3 * smallK : 1) * (open && lod === 1 ? 0.6 : 1), lod === 2 ? 1 : 1, lod === 2);
    // A crown of a few clusters keeps them all at every level: there is no core behind them, and dropping most would leave a bare stem.
    const keepF = !conifer && cards.length <= 30 ? (lod === 2 ? Math.min(1, 16 / cards.length) : 1) : lod === 0 ? frac : Math.max(frac * Math.min(1, budget / Math.max(1, cards.length)), !conifer ? Math.min(1, 12 / cards.length) : 0);
    // Under the level's ceiling (LOD_CEIL): where the wood and the cards together would pass it (an open-grown or an old crown, a
    // big one), the cards with the highest `keep` draws are left out, so the crown thins evenly. Under it nothing changes.
    const brushes = tufts && !!cards[0].brush; // (1.85: a needle brush near is its side and its end, not two sides and the end, further off its side alone: more brushes for the triangles)
    const cross = brushes ? (lod === 0 ? 2 : 1) : tufts ? 3 - lod : shoots ? (lod === 0 ? 2 : 1) : undefined, sel = cards.filter((c) => c.keep < keepF);
    let kf = keepF;
    if (sel.length) {
      const n0 = M.n; drawCard(M, sk, sel[0], regions, grow, lod === 0 || crossLeaf, 1, cross);
      const per = (M.n - n0) / 3, room = LOD_CEIL[lod] - M.n / 3;
      if (per > 0 && per * (sel.length - 1) > room) { const ks = sel.slice(1).map((c) => c.keep).sort((a, b) => a - b); kf = ks[clamp(Math.floor(room / per), 0, ks.length - 1)]; }
    }
    for (let i = 1; i < sel.length; i++) if (sel[i].keep < kf) drawCard(M, sk, sel[i], regions, grow, lod === 0 || crossLeaf, 1, cross);
    return M;
  }

  /* ================================================================ CACTI
   * The skeleton of a columnar cactus (see the presets): pieces of { pts, radii } in metres. The stem leans and sways a
   * little; each piece ends in a dome (its last points go round the end, the radius falling to nothing). */
  function cactusSkeleton(P) {
    // A column is nearly as thick young as old (its girth follows its height only weakly, not as a tree's trunk does).
    const pre = presetOf(P.id), rng = new Rand(hashSeed('cactus', P.id, P.seed, P.stage)), H = P.heightM, R0 = pre.trunk.dbh / 2 * Math.pow(H / nominalHeight(pre, 'mature'), 0.3) * rng.range(0.9, 1.1), c = P.cactus, pieces = [];
    const dome = (pts, radii, r) => { const n = pts.length, e = pts[n - 1], t = V.norm(V.sub(e, pts[n - 2])); for (const ph of [25, 45, 62, 76, 88]) { const a = ph * DEG; pts.push(V.add(e, V.mul(t, r * Math.sin(a)))); radii.push(r * Math.cos(a)); } };
    const lean = rng.range(0, 1) * (P.trunk.lean || 0) * DEG, ld = rng.range(0, TAU), sw = rng.range(0, TAU), top = H - R0;
    const stem = (y) => [Math.cos(ld) * Math.sin(lean) * y + Math.sin(sw + y * 0.9) * 0.04 * Math.min(1, y), y, Math.sin(ld) * Math.sin(lean) * y + Math.cos(sw * 1.3 + y * 0.7) * 0.04 * Math.min(1, y)];
    const pts = [], radii = [], K = Math.max(6, Math.round(top / 0.45));
    for (let i = 0; i <= K; i++) { const y = top * i / K; pts.push(stem(y)); radii.push(R0 * (1.04 - 0.08 * y / H) * (1 + 0.06 * Math.exp(-y / (R0 * 1.5)))); }
    dome(pts, radii, radii[K]); pieces.push({ pts, radii });
    // The arms: from armFrom metres up a saguaro has some, more the taller it is; each from 30–65% of the height, round the stem.
    const n = H < c.armFrom ? 0 : Math.min(c.arms, Math.floor(rng.range(0.3, 1) * (1.6 + (H - c.armFrom) / 1.5))), az0 = rng.range(0, TAU);
    for (let a = 0; a < n; a++) {
      const ya = H * rng.range(0.34, 0.6), az = az0 + a * TAU / n + rng.range(-0.5, 0.5), d = [Math.cos(az), 0, Math.sin(az)], ra = R0 * rng.range(0.62, 0.82), base = stem(ya), up = [0, 1, 0];
      const L1 = R0 + ra * rng.range(0.6, 1.5), rc = ra * rng.range(1.3, 2.1), s0 = V.add(base, V.mul(d, L1)), cc = V.add(s0, V.mul(up, rc)), L2 = Math.max(0.5, Math.min(H * 0.9 - ya - rc, H * rng.range(0.22, 0.42)));
      const ap = [base, V.add(base, V.add(V.mul(d, L1 * 0.5), V.mul(up, L1 * 0.04)))], ar = [ra * 1.05, ra];
      for (let k = 0; k <= 6; k++) { const th = k / 6 * Math.PI / 2; ap.push(V.add(cc, V.add(V.mul(up, -rc * Math.cos(th)), V.mul(d, rc * Math.sin(th))))); ar.push(ra); }
      const tp = V.add(cc, V.mul(d, rc)), m = Math.max(2, Math.round(L2 / 0.45)); for (let k = 1; k <= m; k++) { ap.push(V.add(tp, V.mul(up, L2 * k / m))); ar.push(ra * (1 - 0.06 * k / m)); }
      dome(ap, ar, ar[ar.length - 1]); pieces.push({ pts: ap, radii: ar });
    }
    return { P, pieces, H };
  }
  /* A ribbed tube: tube() with the radius rising and falling round it (ribs, by `amp` of the radius), its normals tilted
   * to follow the ribs. Positions are in model units (metres / height). */
  function ribTube(M, pts, radii, sides, ribs, amp, aoFn) {
    const n = pts.length, tang = pts.map((p, i) => V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]))); let nrm = V.perp(tang[0]); const rings = []; let vl = 0;
    for (let i = 0; i < n; i++) { const t = tang[i]; nrm = V.norm(V.sub(nrm, V.mul(t, V.dot(nrm, t)))); const bin = V.cross(t, nrm); if (i) vl += V.len(V.sub(pts[i], pts[i - 1])); const ao = aoFn(pts[i]), ring = [];
      for (let k = 0; k <= sides; k++) { const a = k / sides * TAU, ca = Math.cos(a), sa = Math.sin(a), dd = V.add(V.mul(nrm, ca), V.mul(bin, sa)), ta = V.add(V.mul(nrm, -sa), V.mul(bin, ca)), f = 1 + amp * Math.cos(ribs * a), r = radii[i] * f;
        const nn = ribs ? V.norm(V.add(dd, V.mul(ta, amp * ribs * Math.sin(ribs * a) / f))) : dd; ring.push({ p: V.add(pts[i], V.mul(dd, r)), n: nn, u: k / sides, v: vl * 30, part: PART.BARK, ao }); }
      rings.push(ring); }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) M.quad(rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]);
  }
  function meshCactus(sk, lod) {
    const { P, pieces, H } = sk, M = new MeshBuilder(lod === 0 ? 1 << 14 : 1 << 11), c = P.cactus, s = 1 / H;
    const sides = lod === 0 ? Math.max(16, c.ribs * 2) : lod === 1 ? 10 : 6, ribs = lod === 0 ? c.ribs : 0, ao = (p) => clamp(0.72 + 0.28 * Math.min(1, p[1] * H / 0.8), 0.5, 1);
    for (const pc of pieces) ribTube(M, pc.pts.map((p) => V.mul(p, s)), pc.radii.map((r) => r * s), sides, ribs, ribs ? c.rib : 0, ao);
    return M;
  }

  /* ================================================================ PALMS
   * The skeleton of a palm (see palmPreset): the stem's axis and radii in metres, and its fronds — each a rachis curve with
   * the frame its leaflets are set in. Everything is drawn from streams forked by the frond's index, and the three levels of
   * detail are meshed from this one skeleton: every leaflet near; every third, wider, at middle distance; far off each frond
   * is two plain strips. */
  function palmSkeleton(P) {
    const pre = presetOf(P.id), c = P.palm, rng = new Rand(hashSeed('palm', P.id, P.seed, P.stage)), H = P.heightM, grown = clamp(H / nominalHeight(pre, 'mature'), 0.04, 1.5);
    // The crown is nearly full size long before the stem is: a young palm is a tuft of full-length fronds at the ground.
    const fl = c.frondLen * clamp(0.32 + 0.68 * Math.pow(grown, 0.55), 0.25, 1.15), n = Math.max(5, Math.round(c.fronds * clamp(0.4 + 0.6 * grown, 0.35, 1.1) * clamp(P.foliage.density, 0.2, 2)));
    const hi = c.high * DEG, lo = c.low * DEG, rise = fl * Math.max(0.3, Math.sin(hi)) * (0.86 - 0.22 * clamp(c.arch, 0, 1.6) / 1.6), top = Math.max(H * 0.1, H - rise);
    const R0 = P.trunk.dbh / 2, lean = P.trunk.lean * DEG, ld = [Math.cos(P.leanDir), Math.sin(P.leanDir)], curv = P.trunk.curvature, sw = rng.range(0, TAU);
    // The stem leaves the ground leaning and curves back up toward the light (a coconut's sweep), with a slight wander.
    const axis = (t) => { const d = top * (Math.tan(lean) * t + curv * 0.42 * (1 - Math.pow(1 - t, 2.2)) * (0.7 + 0.3 * t)), w = P.trunk.irregularity * 0.05 * top * Math.sin(sw + t * 5) * t; return [ld[0] * d + ld[1] * w, top * t, ld[1] * d - ld[0] * w]; };
    const radius = (t) => R0 * (1 - P.trunk.taper * t) * (1 + P.trunk.flare * Math.exp(-t * top / 0.35));
    const tipT = V.norm(V.sub(axis(1), axis(0.96))), head = axis(1), fronds = [];
    const frond = (i, u, dead) => { // u: 0 the youngest (centre) … 1 the oldest (lowest)
      const fr = new Rand(hashSeed('frond', P.seed, i, dead ? 1 : 0)), az = i * 2.399963 + fr.range(-0.25, 0.25);
      const e = dead ? fr.range(-84, -68) * DEG : lerp(hi, lo, Math.pow(u, 1.15)) + fr.range(-0.07, 0.07), L = fl * (dead ? fr.range(0.6, 0.85) : (0.62 + 0.38 * Math.sin(Math.PI * clamp(0.18 + 0.82 * u, 0, 1))) * fr.range(0.92, 1.06));
      const K = 9, pts = [], out = [Math.cos(az), 0, Math.sin(az)], across = [-Math.sin(az), 0, Math.cos(az)], arch = c.arch * (dead ? 0.25 : 0.75 + 0.5 * u) * fr.range(0.85, 1.15);
      let p = V.add(head, V.add(V.mul(out, radius(1) * 0.7), V.mul(tipT, -radius(1) * (dead ? 1.4 + 2.2 * fr.next() : 0.9 * u)))), pitch = e;
      pts.push(p);
      for (let k = 1; k <= K; k++) { const s = (k - 0.5) / K; pitch = e - arch * 1.55 * Math.pow(s, 1.5); p = V.add(p, V.mul(V.add(V.mul(out, Math.cos(pitch)), [0, Math.sin(pitch), 0]), L / K)); if (p[1] < 0.03) p = [p[0], 0.03, p[2]]; pts.push(p); }
      return { i, u, dead, az, L, pts, across, twist: fr.range(-0.25, 0.25), jit: fr.range(0, 100) };
    };
    for (let i = 0; i < n; i++) fronds.push(frond(i, n === 1 ? 0 : i / (n - 1), false));
    const nd = Math.round(clamp(c.skirt, 0, 1) * n * 0.9 * clamp((grown - 0.25) / 0.5, 0, 1) * (P.stage === 'senescent' ? 1.3 : 1));
    for (let i = 0; i < nd; i++) fronds.push(frond(n + i, 1, true));
    return { P, H, top, axis, radius, fronds, head, palm: true };
  }
  function meshPalm(sk, lod, quality = 1) {
    const { P, H, top, fronds } = sk, c = P.palm, M = new MeshBuilder(lod === 0 ? 1 << 15 : 1 << 12), s = 1 / H, U = (p) => V.mul(p, s), fan = c.kind === 'fan';
    // ---- the stem: rings a hand apart up close (each a slight step out and back), a plain tapering column further off
    const ringM = clamp(P.trunk.dbh * 0.42, 0.07, 0.22), nR = lod === 0 ? clamp(Math.round(top / ringM), 6, 70) : lod === 1 ? 10 : 5, pts = [], radii = [];
    for (let k = 0; k <= nR; k++) { const t = k / nR; pts.push(U(sk.axis(t))); radii.push(sk.radius(t) * s * (lod === 0 && k % 2 ? 1.045 : 1)); }
    const sides = lod === 0 ? clamp(Math.round(10 + P.trunk.dbh * 8), 8, 14) : lod === 1 ? 7 : 5, crownY = top / H;
    tube(M, pts, radii, sides, PART.BARK, (p) => clamp(0.6 + 0.4 * Math.min(1, p[1] * H / 0.8), 0.45, 1) * (0.72 + 0.28 * clamp((crownY - p[1]) * H / 1.2, 0, 1)), { cap: true });
    // ---- the fronds
    const at = (f, q) => { const x = clamp(q, 0, 1) * (f.pts.length - 1), i = Math.min(f.pts.length - 2, Math.floor(x)), k = x - i; return { p: V.lerp(f.pts[i], f.pts[i + 1], k), t: V.norm(V.sub(f.pts[i + 1], f.pts[i])) }; };
    const vert = (p, n, col, bright, ao, part) => ({ p: U(p), n, u: col, v: bright, part, ao });
    const every = lod === 0 ? 1 : lod === 1 ? 3 : 0, wide = lod === 1 ? 2.7 : 1, det = clamp(quality, 0.3, 2);
    for (const f of fronds) {
      const part = f.dead ? PART.DEAD : PART.LEAF, col = f.dead ? 0 : clamp(0.82 - 0.62 * f.u, 0, 1), ao0 = f.dead ? 0.7 : 0.62 + 0.3 * (1 - f.u), nrmAt = (t) => { const n = V.cross(f.across, t); return n[1] < 0 ? V.mul(n, -1) : n; };
      const stalk = clamp(c.stalk, 0.02, 0.7), rw = Math.max(0.012, P.trunk.dbh * 0.06) * (fan ? 0.8 : 1);
      // the rachis (or a fan's stalk): a narrow strip, lit as the frond is
      const rEnd = fan ? stalk : 0.985, rSeg = lod === 0 ? 8 : lod === 1 ? 4 : 2;
      for (let k = 0; k < rSeg; k++) { const a = at(f, rEnd * k / rSeg), b = at(f, rEnd * (k + 1) / rSeg), wa = rw * (1 - 0.75 * k / rSeg), wb = rw * (1 - 0.75 * (k + 1) / rSeg), na = nrmAt(a.t), nb = nrmAt(b.t);
        M.quad(vert(V.add(a.p, V.mul(f.across, -wa)), na, col * 0.5, 0.8, ao0, part), vert(V.add(a.p, V.mul(f.across, wa)), na, col * 0.5, 0.8, ao0, part), vert(V.add(b.p, V.mul(f.across, wb)), nb, col * 0.5, 0.8, ao0, part), vert(V.add(b.p, V.mul(f.across, -wb)), nb, col * 0.5, 0.8, ao0, part)); }
      if (fan) {
        // A fan: pleated segments from the stalk's end, joined for the inner part of the blade and free, drooping, beyond it.
        const hub = at(f, stalk), R = f.L * (1 - stalk), t = hub.t, nrm = nrmAt(t), segs = Math.max(4, Math.round(c.leaflets * (lod === 0 ? 1 : lod === 1 ? 0.5 : 0.25) * (lod === 0 ? Math.min(1.5, det) : 1))), A = 4.6;
        const dir = (phi) => V.add(V.mul(t, Math.cos(phi)), V.mul(f.across, Math.sin(phi))), hang = c.hang * (f.dead ? 2 : 0.6 + 0.8 * f.u);
        const rim = (phi, rr, lift) => V.add(V.add(hub.p, V.mul(dir(phi), R * rr)), V.add(V.mul(nrm, lift * R), [0, -hang * R * rr * rr * 0.55 * (0.4 + 0.6 * Math.abs(Math.sin(phi * 0.5))), 0]));
        const hv = vert(hub.p, nrm, col * 0.7, 0.85, ao0 * 0.85, part), join = lod === 2 ? 1 : 0.62;
        for (let k = 0; k < segs; k++) {
          const p0 = -A / 2 + A * k / segs, p1 = -A / 2 + A * (k + 1) / segs, pm = (p0 + p1) / 2, len = 0.8 + 0.2 * Math.cos(pm * 0.6) + 0.06 * Math.sin(f.jit + k * 2.1);
          const a = rim(p0, join * len, 0.03), b = rim(p1, join * len, 0.03), m = rim(pm, join * len, -0.03), n0 = V.norm(V.add(nrm, V.mul(dir(pm + 1.57), 0.5))), n1 = V.norm(V.add(nrm, V.mul(dir(pm + 1.57), -0.5)));
          const va = vert(a, n0, col, 0.95, ao0 + 0.1, part), vb = vert(b, n1, col, 0.95, ao0 + 0.1, part), vm0 = vert(m, n0, col * 0.9, 0.86, ao0, part), vm1 = vert(m, n1, col * 0.9, 0.86, ao0, part);
          M.tri(hv, va, vm0); M.tri(hv, vm1, vb);
          if (lod < 2) { const tip = vert(rim(pm, len, 0), nrm, Math.min(1, col + 0.12), 1.05, Math.min(1, ao0 + 0.25), part); M.tri(va, tip, vm0); M.tri(vm1, tip, vb); }
        }
        continue;
      }
      if (!every) { // far: each side of the frond is one strip as wide as its leaflets are long
        const seg = 4; for (let k = 0; k < seg; k++) for (const sd of [-1, 1]) { const q0 = stalk + (1 - stalk) * k / seg, q1 = stalk + (1 - stalk) * (k + 1) / seg, a = at(f, q0), b = at(f, q1), w0 = c.leafletLen * Math.pow(Math.sin(Math.PI * clamp(0.12 + 0.86 * (k / seg), 0, 1)), 0.6) * 0.8, w1 = k + 1 === seg ? 0.02 : c.leafletLen * Math.pow(Math.sin(Math.PI * clamp(0.12 + 0.86 * ((k + 1) / seg), 0, 1)), 0.6) * 0.8;
          const vee = c.vee * DEG, na = nrmAt(a.t), nb = nrmAt(b.t), oa = V.add(V.mul(f.across, sd * Math.cos(vee)), V.mul(na, Math.sin(vee))), ob = V.add(V.mul(f.across, sd * Math.cos(vee)), V.mul(nb, Math.sin(vee)));
          M.quad(vert(a.p, na, col * 0.8, 0.88, ao0, part), vert(V.add(V.add(a.p, V.mul(oa, w0)), [0, -c.hang * w0 * 0.5, 0]), na, col, 1, ao0 + 0.2, part), vert(V.add(V.add(b.p, V.mul(ob, w1)), [0, -c.hang * w1 * 0.5, 0]), nb, col, 1, ao0 + 0.2, part), vert(b.p, nb, col * 0.8, 0.88, ao0, part)); }
        continue;
      }
      // A feather: two ranks of leaflets, longest a third of the way out, standing in a V (or hanging) and drooping at their tips.
      const pairs = Math.max(4, Math.round(c.leaflets * (f.dead ? 0.5 : 1) * (lod === 0 ? Math.min(1.5, det) : 1))), fr = new Rand(hashSeed('leaflets', P.seed, f.i));
      for (let j = 0; j < pairs; j += every) {
        const q = stalk + (1 - stalk) * (j + 0.5) / pairs, a = at(f, q), nrm = nrmAt(a.t), prof = Math.pow(Math.sin(Math.PI * clamp(0.12 + 0.86 * (j + 0.5) / pairs, 0, 1)), 0.6);
        const ll = c.leafletLen * prof * (0.9 + 0.2 * fr.next()) * (f.L / Math.max(0.3, c.frondLen)) * (f.dead ? 0.8 : 1), w = Math.max(0.012, f.L * (1 - stalk) / pairs * 0.5) * wide, vee = (c.vee + (f.dead ? -40 : 0)) * DEG + fr.range(-0.12, 0.12), fwd = 0.22 + 0.5 * q;
        for (const sd of [-1, 1]) {
          const d = V.norm(V.add(V.add(V.mul(f.across, sd * Math.cos(vee)), V.mul(nrm, Math.sin(vee))), V.mul(a.t, fwd))), hang = c.hang * (f.dead ? 1.6 : 1) * ll;
          const mid = V.add(V.add(a.p, V.mul(d, ll * 0.55)), [0, -hang * 0.25, 0]), tip = V.add(V.add(a.p, V.mul(d, ll)), [0, -hang, 0]);
          let ln = V.cross(a.t, d); if (ln[1] < 0) ln = V.mul(ln, -1); ln = V.norm(V.add(ln, V.mul(nrm, 0.6)));
          const b0 = vert(V.add(a.p, V.mul(a.t, -w)), ln, col * 0.85, 0.86, ao0, part), b1 = vert(V.add(a.p, V.mul(a.t, w)), ln, col * 0.85, 0.86, ao0, part);
          const m0 = vert(V.add(mid, V.mul(a.t, -w * 0.8)), ln, col, 0.98, Math.min(1, ao0 + 0.18), part), m1 = vert(V.add(mid, V.mul(a.t, w * 0.8)), ln, col, 0.98, Math.min(1, ao0 + 0.18), part);
          M.quad(b0, b1, m1, m0); M.tri(m0, m1, vert(tip, ln, Math.min(1, col + 0.12), 1.06, Math.min(1, ao0 + 0.3), part));
        }
      }
    }
    return M;
  }

  /* ================================================================ PUBLIC API */
  /* Generate a tree: {params, lods:[Float32Array ×3], triangles:[n ×3], stats}. */
  function generateTree(speciesId, opts = {}) {
    const P = resolveTreeParams(speciesId, opts);
    if (P.garden) return garden.generate(P, opts);
    const sk = P.cactus ? cactusSkeleton(P) : P.palm ? palmSkeleton(P) : growTree(P);
    const q = opts.quality ?? 1;
    const meshes = [0, 1, 2].map((l) => (P.cactus ? meshCactus(sk, l) : P.palm ? meshPalm(sk, l, q) : meshTree(sk, l, q)));
    const lods = meshes.map((m) => m.array());
    /* `detail: 'hero'`: a fourth mesh beside the three levels (never in `lods`: whatever draws or exports the levels is
     * unchanged): the tree for a close look — see THE HERO LEVEL. `hero` is its vertex array, `heroTriangles` its count,
     * stats.leaves how many leaves or shoots it carries. A palm's is its near level with half as many leaflets again; a
     * cactus's is its near level. */
    let hero = null, heroN = 0;
    if (opts.detail === 'hero') {
      const hm = P.cactus ? null : P.palm ? meshPalm(sk, 0, 2) : meshTree(sk, 3, opts.heroQuality ?? 1);
      hero = hm ? hm.array() : lods[0].slice(); heroN = P.cactus ? 0 : P.palm ? sk.fronds.length : sk.heroCount || 0;
    }
    const all = hero ? lods.concat([hero]) : lods;
    // The model is at unit height: renormalise so the highest point is exactly y = 1 and the instance scale is the height.
    let top = 0; for (let o = 1; o < lods[0].length; o += 10) if (lods[0][o] > top) top = lods[0][o];
    if (top > 0 && Math.abs(top - 1) > 1e-6) for (const a of lods) for (let o = 0; o < a.length; o += 10) { a[o] /= top; a[o + 1] /= top; a[o + 2] /= top; }
    // The hero mesh by the SAME factor (the near level's top), so that a placed tree swapped between the two keeps its trunk and
    // crown where they were; its leaves end where the twigs do, a little under the tops of the near level's sprays (top < 1).
    if (hero && top > 0 && Math.abs(top - 1) > 1e-6) for (let o = 0; o < hero.length; o += 10) { hero[o] /= top; hero[o + 1] /= top; hero[o + 2] /= top; }
    // Foliage never goes below the ground (a skirt of branches lies on it); stems may enter it.
    for (const a of all) for (let o = 0; o < a.length; o += 10) if (a[o + 8] >= 2 && a[o + 1] < 0.0015) a[o + 1] = 0.0015;
    const m0 = C.measure(lods[0]);
    const crownW = Math.max(m0.max[0] - m0.min[0], m0.max[2] - m0.min[2]) * P.heightM;
    return Object.assign(hero ? { hero, heroTriangles: hero.length / 30 } : {}, {
      kind: 'tree', species: speciesId, params: P, lods, triangles: meshes.map((m) => m.triangles),
      stats: { heightM: P.heightM, dbhM: P.trunk.dbh, crownWidthM: crownW, crownBaseM: P.crown.base * P.heightM, branches: (sk.branches || sk.pieces || sk.fronds).length, stage: P.stage, form: P.form, cards: (sk.cards || []).length, brokenTop: !P.cactus && !P.palm && sk.brokenAt < 1, leaves: hero ? heroN : undefined },
    });
  }

  // Material description shared by the renderer, the preview and the GLB exporter.
  // The foliage atlas region, the scale its texture is projected onto the crown mass at, and how strongly the season's
  // colour is laid over the painted foliage (luminance kept, so the painted needles and leaves still read).
  const PROJ_SCALE = { spruce: 0.42, flat: 0.42, pine: 0.42, maple: 0.36, redmaple: 0.36, birch: 0.4, oak: 0.36, redoak: 0.36, ash: 0.36, willow: 0.4, round: 0.4, palmate: 0.36, cedar: 0.42 };
  function treeMaterial(speciesId, season = 'summer') {
    const p = presetOf(speciesId), col = (p.colors[season] || p.colors.summer), reg = VA.regionsFor(p.render.atlas)[0];
    const turns = (p.type === 'broadleaf' || p.deciduous) && season === 'autumn', mid = [0, 1, 2].map((k) => (col[0][k] + col[1][k]) / 2);
    return {
      leafA: col[0], leafB: col[1], bark: p.bark.color, barkLayer: p.bark.layer, barkTint: p.bark.tint, dead: [0.42, 0.40, 0.37], wind: p.render.wind, trans: p.render.trans, atlas: p.render.atlas, type: p.type,
      proj: [reg.u0, reg.v0, reg.u1, reg.v1], projScale: PROJ_SCALE[p.render.atlas] || 0.42, recolor: [...mid, (p.render.bloom || turns ? p.render.bloom || 0.88 : season === 'spring' ? 0.5 : 0.35) + toneCode(p.render.tone)],
    };
  }
  /* 1.86: `render.tone` (default 1) scales the foliage's brightness, where recolouring alone keeps the picture's: the near-black of
   * an eastern redcedar. It rides in the recolour's fourth component as whole hundredths above 1 (0.62 → 62 + strength); the
   * shaders (veg/preview.js, app.js, planetview.js) read a value over 1.5 so, and anything else as before. */
  function toneCode(t) {
    return t == null || Math.abs(t - 1) < 0.005 ? 0 : Math.round(clamp(t, 0.02, 2.5) * 100);
  }

  return { HERO_BUDGET, heroLeafLayout, heroShootLayout, barkLoops, barkTile, collarProfile, limbSocket, rootPlan, BARK_TILE_M, TREE_PRESETS, SHRUB_PRESETS, WORLD_PRESETS, SPECIES_PACKS, registerSpecies, registerPack, allTrees, speciesMeta, lookalike, isConifer, palmPreset, schemaFor, palmSkeleton, meshPalm, presetOf, STAGE_MODS, STAGES, TREE_SCHEMA, GROWTH_FORMS, formsFor, resolveTreeParams, growTree, meshTree, generateTree, treeMaterial, crownProfile, nominalHeight, dbhFor, getPath, setPath };
});
