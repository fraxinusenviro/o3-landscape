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
  const m = factory(node ? require('./core.js') : root.VegCore, node ? require('./atlas.js') : root.VegAtlas);
  if (node) module.exports = m; else root.VegTrees = m;
})(typeof self !== 'undefined' ? self : this, function (C, VA) {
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
      crown: { shape: 'conical', base: 0.35, width: 0.32, asymmetry: 0.12 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.42, interwhorl: 1, inclBase: 104, inclTop: 58, droop: 0.38, upturn: 0.55, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 2.8, 3.4], childAngle: [0, 58, 52], lengthRatio: [0, 0.36, 0.42], radiusRatio: 0.32, mortality: 0.25, lenVar: 0.22, gnarl: 0.06, stubs: 1 },
      foliage: { kind: 'brush', needle: 0.016, spray: 0.11, density: 1, start: 0.2, spacing: 0.13 },
      colors: { summer: [[0.13, 0.24, 0.11], [0.27, 0.39, 0.17]], autumn: [[0.13, 0.23, 0.11], [0.25, 0.35, 0.16]], spring: [[0.14, 0.26, 0.11], [0.42, 0.56, 0.20]] },
      bark: { layer: 0, tint: [0.95, 0.86, 0.80], color: [0.30, 0.21, 0.16] },
      render: { wind: [0.007, 0.025, 2.4], trans: 0.22, atlas: 'spruce' },
    },
    bfir: {
      name: 'Balsam Fir', latin: 'Abies balsamea', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [4, 10], mature: [13, 20], senescent: [14, 21] },
      trunk: { dbh: 0.28, taper: 0.95, flare: 0.18, curvature: 0.06, lean: 0.6, irregularity: 0.08 },
      crown: { shape: 'pyramidal', base: 0.22, width: 0.27, asymmetry: 0.06 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.36, interwhorl: 0, inclBase: 94, inclTop: 64, droop: 0.12, upturn: 0.22, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 3.6, 3.0], childAngle: [0, 62, 55], lengthRatio: [0, 0.34, 0.38], radiusRatio: 0.3, mortality: 0.15, lenVar: 0.12, gnarl: 0.03, stubs: 0.6 },
      foliage: { kind: 'flat', needle: 0.024, spray: 0.13, density: 1.1, start: 0.15, spacing: 0.12 },
      colors: { summer: [[0.08, 0.19, 0.11], [0.18, 0.31, 0.17]], autumn: [[0.08, 0.18, 0.11], [0.17, 0.29, 0.16]], spring: [[0.09, 0.21, 0.12], [0.34, 0.50, 0.24]] },
      bark: { layer: 4, tint: [0.72, 0.74, 0.72], color: [0.42, 0.42, 0.40] },
      render: { wind: [0.006, 0.02, 2.4], trans: 0.2, atlas: 'flat' },
    },
    wpine: {
      name: 'Eastern White Pine', latin: 'Pinus strobus', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [6, 13], mature: [20, 30], senescent: [24, 34] },
      trunk: { dbh: 0.62, taper: 0.78, flare: 0.3, curvature: 0.14, lean: 1.4, irregularity: 0.2 },
      crown: { shape: 'irregular', base: 0.45, width: 0.48, asymmetry: 0.3 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.78, interwhorl: 0, inclBase: 88, inclTop: 50, droop: 0.08, upturn: 0.38, pendulous: 0, apical: 0.55, levels: 3, childDensity: [0, 1.9, 2.4], childAngle: [0, 48, 45], lengthRatio: [0, 0.38, 0.4], radiusRatio: 0.38, mortality: 0.45, lenVar: 0.45, gnarl: 0.12, stubs: 0.8 },
      foliage: { kind: 'fascicle', needle: 0.10, density: 1, start: 0.55, spacing: 0.16 },
      colors: { summer: [[0.16, 0.28, 0.22], [0.30, 0.43, 0.33]], autumn: [[0.16, 0.27, 0.21], [0.33, 0.42, 0.28]], spring: [[0.17, 0.30, 0.22], [0.38, 0.52, 0.36]] },
      bark: { layer: 0, tint: [0.70, 0.66, 0.64], color: [0.27, 0.23, 0.21] },
      render: { wind: [0.008, 0.035, 2.2], trans: 0.3, atlas: 'pine' },
    },
    hemlock: {
      name: 'Eastern Hemlock', latin: 'Tsuga canadensis', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [5, 12], mature: [18, 26], senescent: [20, 28] },
      trunk: { dbh: 0.55, taper: 0.8, flare: 0.32, curvature: 0.15, lean: 1.2, irregularity: 0.22, nod: 0.06 },
      crown: { shape: 'broadcone', base: 0.2, width: 0.44, asymmetry: 0.2 },
      branching: { arrangement: 'alternate', frequency: 3.6, perWhorl: [1, 1], internode: 0.3, interwhorl: 0, inclBase: 96, inclTop: 70, droop: 0.42, upturn: 0, pendulous: 0.75, apical: 0.9, levels: 3, childDensity: [0, 3.4, 3.6], childAngle: [0, 60, 55], lengthRatio: [0, 0.4, 0.42], radiusRatio: 0.28, mortality: 0.2, lenVar: 0.3, gnarl: 0.08, stubs: 0.5 },
      foliage: { kind: 'flat', needle: 0.013, spray: 0.10, density: 1.15, start: 0.2, spacing: 0.1 },
      colors: { summer: [[0.08, 0.18, 0.10], [0.20, 0.32, 0.16]], autumn: [[0.08, 0.17, 0.10], [0.19, 0.30, 0.15]], spring: [[0.09, 0.20, 0.10], [0.40, 0.54, 0.20]] },
      bark: { layer: 0, tint: [0.78, 0.58, 0.48], color: [0.33, 0.20, 0.15] },
      render: { wind: [0.007, 0.04, 2.6], trans: 0.25, atlas: 'flat' },
    },
    bspruce: {
      name: 'Black Spruce', latin: 'Picea mariana', type: 'conifer',
      height: { sapling: [0.8, 2.5], juvenile: [3, 7], mature: [8, 15], senescent: [10, 16] },
      trunk: { dbh: 0.16, taper: 0.9, flare: 0.15, curvature: 0.18, lean: 2, irregularity: 0.2 },
      crown: { shape: 'spire', base: 0.12, width: 0.17, asymmetry: 0.15 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.24, interwhorl: 1, inclBase: 116, inclTop: 66, droop: 0.6, upturn: 0.35, pendulous: 0.2, apical: 1, levels: 3, childDensity: [0, 3.2, 3.0], childAngle: [0, 55, 50], lengthRatio: [0, 0.34, 0.36], radiusRatio: 0.3, mortality: 0.35, lenVar: 0.3, gnarl: 0.1, stubs: 1, skirt: 0.55, club: 0.35 },
      foliage: { kind: 'brush', needle: 0.011, spray: 0.08, density: 1.1, start: 0.15, spacing: 0.11 },
      colors: { summer: [[0.09, 0.18, 0.14], [0.19, 0.29, 0.22]], autumn: [[0.09, 0.17, 0.14], [0.18, 0.27, 0.20]], spring: [[0.10, 0.20, 0.14], [0.30, 0.42, 0.26]] },
      bark: { layer: 0, tint: [0.72, 0.68, 0.68], color: [0.25, 0.21, 0.19] },
      render: { wind: [0.008, 0.025, 2.4], trans: 0.2, atlas: 'spruce' },
    },
    wspruce: {
      name: 'White Spruce', latin: 'Picea glauca', type: 'conifer',
      height: { sapling: [1, 3], juvenile: [5, 11], mature: [16, 24], senescent: [18, 26] },
      trunk: { dbh: 0.4, taper: 0.85, flare: 0.3, curvature: 0.1, lean: 1, irregularity: 0.12 },
      crown: { shape: 'conical', base: 0.16, width: 0.38, asymmetry: 0.1 },
      branching: { arrangement: 'whorl', perWhorl: [4, 6], internode: 0.45, interwhorl: 1, inclBase: 98, inclTop: 56, droop: 0.3, upturn: 0.5, pendulous: 0, apical: 1, levels: 3, childDensity: [0, 2.9, 3.3], childAngle: [0, 58, 52], lengthRatio: [0, 0.36, 0.42], radiusRatio: 0.32, mortality: 0.2, lenVar: 0.2, gnarl: 0.05, stubs: 0.8 },
      foliage: { kind: 'brush', needle: 0.018, spray: 0.12, density: 1, start: 0.2, spacing: 0.13 },
      colors: { summer: [[0.12, 0.22, 0.17], [0.28, 0.38, 0.30]], autumn: [[0.12, 0.21, 0.16], [0.27, 0.36, 0.28]], spring: [[0.13, 0.24, 0.17], [0.38, 0.52, 0.32]] },
      bark: { layer: 0, tint: [0.95, 0.92, 0.9], color: [0.40, 0.36, 0.32] },
      render: { wind: [0.007, 0.025, 2.4], trans: 0.22, atlas: 'spruce' },
    },
    tamarack: {
      name: 'Tamarack', latin: 'Larix laricina', type: 'conifer', deciduous: true,
      height: { sapling: [1, 3], juvenile: [4, 10], mature: [13, 20], senescent: [14, 21] },
      trunk: { dbh: 0.3, taper: 0.9, flare: 0.2, curvature: 0.18, lean: 2, irregularity: 0.25 },
      crown: { shape: 'conical', base: 0.32, width: 0.3, asymmetry: 0.25 },
      branching: { arrangement: 'whorl', perWhorl: [3, 5], internode: 0.5, interwhorl: 1, inclBase: 92, inclTop: 60, droop: 0.25, upturn: 0.3, pendulous: 0.1, apical: 0.9, levels: 3, childDensity: [0, 2.2, 2.6], childAngle: [0, 55, 50], lengthRatio: [0, 0.38, 0.4], radiusRatio: 0.3, mortality: 0.3, lenVar: 0.35, gnarl: 0.12, stubs: 0.8 },
      foliage: { kind: 'brush', needle: 0.025, spray: 0.1, density: 0.7, start: 0.25, spacing: 0.15 },
      colors: { summer: [[0.30, 0.46, 0.17], [0.48, 0.62, 0.25]], autumn: [[0.70, 0.55, 0.12], [0.88, 0.74, 0.25]], spring: [[0.38, 0.58, 0.22], [0.60, 0.75, 0.35]] },
      bark: { layer: 0, tint: [1.05, 0.9, 0.82], color: [0.38, 0.27, 0.22] },
      render: { wind: [0.012, 0.04, 3.2], trans: 0.45, atlas: 'spruce' },
    },
    smaple: {
      name: 'Sugar Maple', latin: 'Acer saccharum', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [6, 12], mature: [20, 27], senescent: [21, 28] },
      trunk: { dbh: 0.55, taper: 0.72, flare: 0.3, curvature: 0.1, lean: 1, irregularity: 0.15 },
      crown: { shape: 'oval', base: 0.42, width: 0.55, asymmetry: 0.15 },
      branching: { arrangement: 'opposite', forkHeight: 0.55, stems: [2, 4], stemAngle: 22, levels: 4, childDensity: [0, 1.8, 2.6, 3.2], childAngle: [0, 36, 44, 50], lengthRatio: [0, 0.48, 0.42, 0.36], radiusRatio: 0.52, mortality: 0.08, lenVar: 0.22, gnarl: 0.12, phototropism: 0.4 },
      foliage: { kind: 'leaf', leaf: 0.11, density: 1, start: 0.35, spacing: 0.11 },
      colors: { summer: [[0.15, 0.29, 0.10], [0.30, 0.45, 0.16]], autumn: [[0.85, 0.35, 0.05], [0.95, 0.62, 0.10]], spring: [[0.30, 0.42, 0.14], [0.50, 0.60, 0.22]] },
      bark: { layer: 1, tint: [0.92, 0.92, 0.95], color: [0.45, 0.43, 0.40] },
      render: { wind: [0.007, 0.06, 4.7], trans: 0.6, atlas: 'maple' },
    },
    rmaple: {
      name: 'Red Maple', latin: 'Acer rubrum', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [5, 11], mature: [15, 23], senescent: [16, 24] },
      trunk: { dbh: 0.42, taper: 0.75, flare: 0.3, curvature: 0.18, lean: 2, irregularity: 0.25 },
      crown: { shape: 'oval', base: 0.32, width: 0.55, asymmetry: 0.2 },
      branching: { arrangement: 'opposite', forkHeight: 0.42, stems: [2, 3], stemAngle: 24, levels: 4, childDensity: [0, 2.0, 2.8, 3.2], childAngle: [0, 40, 46, 52], lengthRatio: [0, 0.48, 0.42, 0.36], radiusRatio: 0.52, mortality: 0.08, lenVar: 0.28, gnarl: 0.16, phototropism: 0.35 },
      foliage: { kind: 'leaf', leaf: 0.09, density: 1, start: 0.35, spacing: 0.11 },
      colors: { summer: [[0.16, 0.29, 0.11], [0.31, 0.45, 0.17]], autumn: [[0.62, 0.08, 0.05], [0.88, 0.30, 0.07]], spring: [[0.34, 0.24, 0.12], [0.48, 0.52, 0.20]] },
      bark: { layer: 4, tint: [0.84, 0.84, 0.87], color: [0.45, 0.45, 0.45] },
      render: { wind: [0.008, 0.07, 5.0], trans: 0.6, atlas: 'redmaple' },
    },
    ybirch: {
      name: 'Yellow Birch', latin: 'Betula alleghaniensis', type: 'broadleaf',
      height: { sapling: [1.2, 3.5], juvenile: [5, 11], mature: [17, 24], senescent: [18, 25] },
      trunk: { dbh: 0.5, taper: 0.72, flare: 0.35, curvature: 0.28, lean: 3, irregularity: 0.35 },
      crown: { shape: 'round', base: 0.34, width: 0.62, asymmetry: 0.28 },
      branching: { arrangement: 'alternate', forkHeight: 0.46, stems: [2, 4], stemAngle: 32, levels: 4, childDensity: [0, 2.0, 2.8, 3.6], childAngle: [0, 46, 48, 50], lengthRatio: [0, 0.5, 0.42, 0.36], radiusRatio: 0.5, mortality: 0.1, lenVar: 0.35, gnarl: 0.3, phototropism: 0.25 },
      foliage: { kind: 'leaf', leaf: 0.085, density: 1, start: 0.35, spacing: 0.1 },
      colors: { summer: [[0.18, 0.31, 0.11], [0.34, 0.47, 0.17]], autumn: [[0.72, 0.56, 0.09], [0.92, 0.78, 0.24]], spring: [[0.26, 0.40, 0.12], [0.50, 0.62, 0.22]] },
      bark: { layer: 3, tint: [0.86, 0.72, 0.46], color: [0.62, 0.50, 0.32] },
      render: { wind: [0.008, 0.075, 5.2], trans: 0.65, atlas: 'birch' },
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
    },
  };

  // Growth-stage modifiers: what changes as a tree ages, applied on top of the species preset.
  const STAGE_MODS = {
    sapling: { crownBase: 0, widthMul: 1.15, levelsDelta: -1, dbhMul: 0.8, foliageMul: 1.1, mortalityMul: 0.2, internodeMul: 0.55, irregMul: 0.6, leafMul: 1.15, broken: 0, forkMul: 1.25, apicalMin: 1 },
    juvenile: { crownBase: 0.55, widthMul: 0.95, levelsDelta: 0, dbhMul: 0.9, foliageMul: 1.05, mortalityMul: 0.6, internodeMul: 0.8, irregMul: 0.8, leafMul: 1.05, broken: 0, forkMul: 1.1, apicalMin: 0.9 },
    mature: { crownBase: 1, widthMul: 1, levelsDelta: 0, dbhMul: 1, foliageMul: 1, mortalityMul: 1, internodeMul: 1, irregMul: 1, leafMul: 1, broken: 0, forkMul: 1, apicalMin: 0 },
    senescent: { crownBase: 1.25, widthMul: 1.05, levelsDelta: 0, dbhMul: 1.35, foliageMul: 0.6, mortalityMul: 2.2, internodeMul: 1, irregMul: 1.7, leafMul: 0.95, broken: 0.6, forkMul: 0.95, apicalMin: 0 },
  };


  /* Growth FORMS: the same species grows very differently by where it stands. A form is applied to the
   * resolved parameters after the growth stage and before the user's own overrides, so it is a starting
   * point that can still be edited. The landscape chooses a tree's form from its surroundings. */
  const GROWTH_FORMS = {
    forest: { name: 'Stand-grown', apply() {} },
    open: { name: 'Open-grown', apply(P) { P.crown.base *= 0.4; P.crown.width *= 1.3; P._dbhMul *= 1.25; P.branching.lengthRatio[1] *= 1.1; P.foliage.density *= 1.1; } },
    spire: { name: 'Spire (dense stand)', conifer: true, apply(P) { P.crown.width *= 0.7; P.crown.base = Math.min(0.75, P.crown.base + 0.12); P.branching.droop = Math.min(1, (P.branching.droop || 0) + 0.2); } },
    suppressed: { name: 'Suppressed (understorey)', apply(P) { P.crown.base = Math.min(0.72, P.crown.base + 0.22); P.crown.width *= 0.75; P.branching.childDensity[1] *= 0.6; P.foliage.density *= 0.7; P.trunk.curvature = Math.min(1, P.trunk.curvature + 0.25); P._dbhMul *= 0.75; } },
    slender: { name: 'Slender pole', broadleaf: true, apply(P) { P.branching.forkHeight = Math.min(0.88, P.branching.forkHeight + 0.2); P.crown.width *= 0.7; P.crown.base = Math.min(0.8, P.crown.base + 0.12); } },
    forked: { name: 'Low fork', broadleaf: true, apply(P) { P.branching.forkHeight = Math.max(0.18, P.branching.forkHeight * 0.45); P.branching.stems = [2, 3]; P.crown.width *= 1.1; } },
    crooked: { name: 'Crooked', apply(P) { P.trunk.curvature = Math.min(1, P.trunk.curvature + 0.45); P.trunk.irregularity = Math.min(1, P.trunk.irregularity + 0.3); P.trunk.lean += 4; P.branching.gnarl += 0.08; P.crown.asymmetry = Math.min(0.8, P.crown.asymmetry + 0.25); } },
  };
  const formsFor = (type) => Object.keys(GROWTH_FORMS).filter((k) => !(GROWTH_FORMS[k].conifer && type !== 'conifer') && !(GROWTH_FORMS[k].broadleaf && type !== 'broadleaf'));

  /* Editable parameter schema (what the panel draws and the JSON preset export carries). The
   * keys are paths into the resolved parameters; the UI never hard-codes a species. */
  const TREE_SCHEMA = [
    { key: 'heightM', label: 'Height', unit: 'm', min: 0.5, max: 40, step: 0.5, group: 'Trunk' },
    { key: 'trunk.dbh', label: 'DBH (at this height)', unit: 'm', min: 0.01, max: 1.5, step: 0.01, group: 'Trunk' },
    { key: 'trunk.taper', label: 'Trunk taper', min: 0.4, max: 1.4, step: 0.02, group: 'Trunk' },
    { key: 'trunk.flare', label: 'Root flare', min: 0, max: 0.8, step: 0.02, group: 'Trunk' },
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
    { key: 'branching.radiusRatio', label: 'Branch taper (thickness)', min: 0.15, max: 0.8, step: 0.01, group: 'Branches' },
    { key: 'branching.mortality', label: 'Branch mortality', min: 0, max: 1, step: 0.02, group: 'Branches' },
    { key: 'branching.gnarl', label: 'Branch irregularity', min: 0, max: 0.6, step: 0.01, group: 'Branches' },
    { key: 'foliage.density', label: 'Foliage density', min: 0.1, max: 2, step: 0.05, group: 'Foliage' },
    { key: 'foliage.needle', label: 'Needle length', unit: 'm', min: 0.006, max: 0.18, step: 0.002, group: 'Foliage', conifer: true },
    { key: 'foliage.leaf', label: 'Leaf size', unit: 'm', min: 0.03, max: 0.25, step: 0.005, group: 'Foliage', broadleaf: true },
    { key: 'variation', label: 'Randomization strength', min: 0, max: 1, step: 0.05, group: 'Variation' },
  ];

  /* ------------------------------------------------------------ parameter resolution */
  const deepCopy = (o) => JSON.parse(JSON.stringify(o));
  function getPath(o, key) { return key.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o); }
  function setPath(o, key, val) { const ks = key.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null) a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = val; }
  function mergeDeep(a, b) { for (const k of Object.keys(b || {})) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) mergeDeep(a[k], b[k]); else a[k] = deepCopy(b[k]); } return a; }
  const nominalHeight = (preset, stage) => { const r = preset.height[stage]; return (r[0] + r[1]) / 2; };
  // Allometry: DBH scales with height^1.35 from the species' mature nominal size.
  const dbhFor = (preset, heightM) => preset.trunk.dbh * Math.pow(heightM / nominalHeight(preset, 'mature'), 1.35);

  /* The full parameter set a tree is grown from: preset → stage → random envelope → user overrides.
   * Overrides win over everything (they are what the user typed); the envelope varies only what
   * was not overridden. */
  function resolveTreeParams(speciesId, opts = {}) {
    const preset = TREE_PRESETS[speciesId]; if (!preset) throw new Error('Unknown tree species ' + speciesId);
    const stage = opts.stage || 'mature'; if (!STAGE_MODS[stage]) throw new Error('Unknown growth stage ' + stage);
    const seed = opts.seed >>> 0, M = STAGE_MODS[stage];
    const P = deepCopy(preset); P.id = speciesId; P.stage = stage; P.seed = seed; P.variation = 0.5;
    P.heightM = nominalHeight(preset, stage);
    P.crown.base = clamp(preset.crown.base * M.crownBase, 0, 0.85);
    P.crown.width *= M.widthMul;
    P.branching.levels = clamp(preset.branching.levels + M.levelsDelta, 2, 4);
    P.branching.mortality = clamp(preset.branching.mortality * M.mortalityMul, 0, 0.95);
    P.branching.internode = (preset.branching.internode || 0.4) * M.internodeMul;
    P.branching.apical = Math.max(preset.branching.apical ?? 1, M.apicalMin);
    if (P.branching.forkHeight) P.branching.forkHeight = clamp(preset.branching.forkHeight * M.forkMul, 0.15, 0.9);
    P.trunk.irregularity = clamp(preset.trunk.irregularity * M.irregMul, 0, 1);
    P.foliage.density *= M.foliageMul;
    if (P.foliage.leaf) P.foliage.leaf *= M.leafMul;
    P.brokenTop = M.broken;
    P._dbhMul = 1; P.form = opts.form && GROWTH_FORMS[opts.form] && formsFor(P.type).includes(opts.form) ? opts.form : 'forest';
    GROWTH_FORMS[P.form].apply(P);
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
    if (getPath(ov, 'trunk.dbh') == null) P.trunk.dbh = dbhFor(preset, P.heightM) * M.dbhMul * P._dbhMul * (1 + 0.15 * v * r.normal() * 0.5);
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
    const forkY = conifer ? 1 : clamp(B.forkHeight, 0.1, 0.92);
    const trunkTop = conifer ? brokenAt : forkY;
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
    const envelopeR = (y) => { const c = (y - cb) / Math.max(1e-3, 1 - cb); return halfW * crownProfile(P, c); };

    /* Grow one branch as an integrated curve: heading bent by droop (gravity, heavier toward the tip),
     * tip upturn, pendulous tips, phototropism and gnarl; for broadleaves stopped at the crown envelope. */
    function grow(origin, dir, length, rBase, level, opts = {}) {
      const id = nextId++, br = new Rand(hashSeed('branch', P.seed, id)), lm = length * H;
      const segs = clamp(Math.ceil(lm / (level <= 1 ? 0.35 : 0.22)) + 1, level >= 3 ? 2 : 3, level <= 1 ? 14 : 8);
      const step = length / segs, pts = [origin], radii = [rBase];
      let d = V.norm(dir), p = origin, len = 0;
      const droop = (B.droop || 0) * (level === 1 ? 1 : 0.6), up = level === 1 ? (B.upturn || 0) : (B.upturn || 0) * 0.4;
      const pend = (B.pendulous || 0) * (level >= 2 ? 1 : 0.35), photo = conifer ? 0 : (B.phototropism || 0);
      const gn = (B.gnarl || 0) * (1 + level * 0.5);
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        let bend = -droop * 0.55 * u + up * 0.9 * smoothstep(0.55, 1, u) - pend * 1.1 * smoothstep(0.45, 1, u) * u + photo * 0.5;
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
      const node = { id, level, pts, radii, dead: !!opts.dead, terminal: true, length: len, tag: opts.tag || '', parent: opts.parent };
      branches.push(node);
      if (!opts.dead && level < P.branching.levels - 1) spawnChildren(node, br);
      return node;
    }

    function spawnChildren(par, br) {
      const L = par.level + 1, lm = par.length * H;
      // Small trees branch more densely per metre than the mature rate (their branches are short).
      const dens = (B.childDensity[L] || 3) * clamp(6 / H, 1, 2.5), n = Math.floor(lm * dens + br.next());
      if (n <= 0) return;
      par.terminal = false;
      const ang = (B.childAngle[L] || 45) * DEG, lr = B.lengthRatio[L] || 0.4;
      let az = br.range(0, TAU), side = br.sign();
      for (let i = 0; i < n; i++) {
        const u = lerp(conifer ? 0.12 : 0.18, 0.96, (i + br.next() * 0.8) / n);
        const a = at(par.pts, par.radii, u), t = a.t;
        let dir;
        const pairs = B.arrangement === 'opposite' && !conifer ? 2 : 1;
        for (let q = 0; q < pairs; q++) {
          if (conifer) {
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
          grow(a.p, dir, lenM, a.r * clamp(B.radiusRatio * 1.15, 0.2, 0.85) * (conifer ? 0.75 : 0.8), L, { envelope: !conifer, parent: par.id });
        }
        az += B.arrangement === 'opposite' ? Math.PI / 2 : 2.399963;
      }
    }

    if (conifer) {
      // ---- dead stubs below the live crown (self-pruning): short, thin, sharply angled
      const stubN = Math.floor((cb * H / 0.6) * (B.stubs ?? 1) * (0.5 + P.branching.mortality));
      for (let i = 0; i < stubN; i++) {
        const y = rng.range(0.08, Math.max(0.1, cb)), a = at(tpts, trad, y / trunkTop), az = rng.range(0, TAU), incl = rng.range(70, 110) * DEG;
        const lenM = rng.range(0.15, 0.9) * unitM * (0.6 + 0.6 * cb);
        grow(a.p, dirFrom(az, incl), lenM, a.r * 0.18, 1, { dead: true, tag: 'stub', parent: 0 });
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
          grow(a.p, dirFrom(az, incl), length * (dead ? 0.45 : 1), rb, 1, { dead, tag: dead ? 'deadlimb' : 'primary', parent: 0 });
        }
        if (!alt && B.interwhorl) for (let q = 0; q < B.interwhorl; q++) {
          const yy = y + spacing * rng.range(0.3, 0.7); if (yy >= topLimit) break;
          const cc = (yy - cb) / Math.max(1e-3, 1 - cb), az = rng.range(0, TAU), incl = lerp(B.inclBase, B.inclTop, Math.pow(cc, 0.8)) * DEG;
          const length = envelopeR(yy) * 0.55 / Math.max(0.42, Math.sin(incl)), a = at(tpts, trad, yy / trunkTop);
          if (length * H > 0.08) grow(a.p, dirFrom(az, incl), length, a.r * B.radiusRatio * 0.6, 1, { tag: 'interwhorl', parent: 0 });
        }
        whorl++; azBase += rng.range(0.4, 1.2);
        y += spacing * (1 + 0.25 * P.trunk.irregularity * rng.normal()) * (1 - 0.35 * c);
      }
      // Leader shoots on the very top so the crown ends in a spire, not a cut.
      if (brokenAt >= 1) grow(tpts[nT], [0, 1, 0], 0.012, trad[nT], 2, { tag: 'leader', parent: 0 });
    } else {
      // ---- broadleaf: lower laterals between the crown base and the fork, then codominant stems
      const lowN = Math.floor(Math.max(0, forkY - cb) * H * Math.max(0.35, 3 / H) + rng.next());
      for (let i = 0; i < lowN; i++) {
        const y = rng.range(cb, forkY), a = at(tpts, trad, y / trunkTop), az = rng.range(0, TAU);
        const ang = rng.range(45, 70) * DEG, reach = envelopeR(y) * rng.range(0.7, 1.05);
        grow(a.p, dirFrom(az, ang), reach / Math.max(0.5, Math.sin(ang)), a.r * B.radiusRatio * 0.7, 1, { envelope: true, tag: 'lateral', parent: 0 });
      }
      const k = rng.int(B.stems[0], B.stems[1]), top = tpts[nT], rFork = trad[nT];
      let az = rng.range(0, TAU);
      for (let q = 0; q < k; q++) {
        const ang = (k === 1 ? 2 : B.stemAngle * (0.7 + 0.6 * rng.next())) * DEG;
        const dir = dirFrom(az + rng.normal() * 0.3, ang);
        const length = (1 - forkY) / Math.max(0.6, Math.cos(ang)) * rng.range(0.86, 1.0) * (brokenAt < 1 && q === 0 ? 0.7 : 1);
        const rs = rFork * (k === 1 ? 0.92 : Math.sqrt(1 / k) * 1.02);
        grow(top, dir, length, rs, 1, { envelope: true, tag: 'stem', parent: 0 });
        az += TAU / k * (0.8 + 0.4 * rng.next());
      }
    }
    const crownCentre = conifer ? [0, cb + (1 - cb) * 0.4, 0] : [0, cb + (1 - cb) * 0.52, 0];
    return { P, branches, crownCentre, envelopeR, halfW, cb, brokenAt };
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
  const atU = (br, u) => { const f = clamp(u, 0, 1) * (br.pts.length - 1), i = Math.min(br.pts.length - 2, Math.floor(f)), k = f - i; return { p: V.lerp(br.pts[i], br.pts[i + 1], k), t: V.norm(V.sub(br.pts[i + 1], br.pts[i])) }; };
  const CARD_BUDGET = { conifer: 2400, broadleaf: 1900 };
  // A tree too small for full-size sprays carries smaller ones: card size follows the tree up to ~18 m.
  const sizeFor = (H) => 0.45 + 0.55 * clamp(H / 18, 0, 1);

  /* Card set: {o (base, unit space), y (along, unit), size (unit), pick, keep, spray}. */
  function collectCards(sk) {
    const P = sk.P, F = P.foliage, H = P.heightM, unit = 1 / H, conifer = P.type === 'conifer';
    const rng = new Rand(hashSeed('cards', P.id, P.seed, P.stage, P.form || ''));
    const cards = [], dens = clamp(F.density, 0.1, 3);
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
      const Lc = clamp(1.3 * ((F.leaf || 0.09) / 0.09) * sizeFor(H), 0.22, 1.7) * (F.cardScale || 1);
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
      }
    }
    return cards;
  }

  /* One card (or a crossed pair) from the atlas. */
  function drawCard(M, sk, c, regions, sizeMul, crossed, widthMul = 1) {
    const reg = regions[Math.min(regions.length - 1, Math.floor(c.pick * regions.length))];
    const Y = c.y; let X = V.cross([0, 1, 0], Y);
    X = V.len(X) < 1e-3 ? V.perp(Y) : V.norm(X);
    if (c.roll) X = V.norm(V.rot(X, Y, c.roll));
    const L = c.size * sizeMul, W = L * (c.spray ? 0.5 * (c.wide || 1) : 1) * widthMul;
    for (let k = 0; k < (crossed ? 2 : 1); k++) {
      let Xr = k ? V.norm(V.cross(Y, X)) : X;
      if (!k && c.spray) Xr = V.norm(V.add(Xr, [0, -0.22, 0])); // a shallow roof-like droop
      const w = k ? W * (c.spray ? 0.62 : 1) : W, cardN = V.norm(V.cross(Xr, Y)), up = cardN[1] < 0 ? V.mul(cardN, -1) : cardN;
      const corner = (sx, sy) => {
        const p = V.add(c.o, V.add(V.mul(Xr, sx * w * 0.5), V.mul(Y, sy * L))), across = (sx + 1) / 2;
        const u = c.spray ? lerp(reg.u0, reg.u1, sy) : lerp(reg.u0, reg.u1, across), v = c.spray ? lerp(reg.v0, reg.v1, across) : lerp(reg.v1, reg.v0, sy);
        return { p, n: foliageNormal(sk, p, up), u, v, part: PART.CARD, ao: foliageAO(sk, p) };
      };
      M.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1));
    }
  }

  /* Crown masses. Broadleaf: a solid core shaped to the actual cluster distribution (for each direction, the reach
   * of the clusters lying near it). Conifer: tiers of drooping clumps following the crown envelope. */
  function broadleafCore(M, sk, cards, depth, level, far) {
    if (!cards.length) return;
    const pts = cards.map((c) => V.add(c.o, V.mul(c.y, c.size * 0.45)));
    const cen = [0, 0, 0]; for (const p of pts) { cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; }
    const c = cen.map((v) => v / pts.length);
    const pct = (vals) => { vals.sort((a, b) => a - b); return vals[Math.floor(vals.length * 0.92)] || 0.05; };
    const r = [0, 1, 2].map((i) => Math.max(0.03, pct(pts.map((p) => Math.abs(p[i] - c[i]))) * 1.05));
    const rel = pts.map((p) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], l = V.len(q) || 1e-4; return { d: V.mul(q, 1 / l), l }; });
    const reach = (d) => {
      let best = 0.35, w = 0, acc = 0;
      for (const e of rel) { const cd = V.dot(d, e.d); if (cd > 0.82) { best = Math.max(best, e.l * cd); acc += e.l * (cd - 0.82); w += cd - 0.82; } }
      return w ? lerp(acc / w, best, 0.6) : best;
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
    for (let i = 0; i < tiers; i++) {
      const y0 = lerp(sk.cb, top, i / tiers), y1 = lerp(sk.cb, top, (i + 1) / tiers), rw = Math.max(0.008, sk.envelopeR(y0) * scale);
      clump(M, sk, [0, (y0 + y1) / 2 - (y1 - y0) * 0.1, 0], rw, (y1 - y0) * 0.72, rw, 1, rng, far ? 1 : 0.6);
    }
  }

  /* ================================================================ MESHING */
  function sidesFor(rM, lod) {
    const s = rM > 0.18 ? 12 : rM > 0.07 ? 9 : rM > 0.03 ? 6 : rM > 0.016 ? 4 : 3;
    return lod === 0 ? s : lod === 1 ? Math.max(3, Math.ceil(s * 0.55)) : Math.max(3, Math.ceil(s * 0.4));
  }
  function thin(pts, rad, keep) { if (pts.length <= keep) return [pts, rad]; const P = [], R = []; for (let i = 0; i < keep; i++) { const k = Math.round(i / (keep - 1) * (pts.length - 1)); P.push(pts[k]); R.push(rad[k]); } return [P, R]; }

  function meshTree(sk, lod, quality = 1) {
    const P = sk.P, H = P.heightM, M = new MeshBuilder(lod === 0 ? 1 << 15 : 1 << 12), conifer = P.type === 'conifer';
    const detail = clamp(quality, 0.2, 3);
    const maxLevel = lod === 0 ? 9 : lod === 1 ? (conifer ? 1 : 2) : (conifer ? 0 : 1);
    const barkAO = (p) => clamp(0.55 + 0.45 * Math.min(1, p[1] * 3) * (conifer && p[1] > sk.cb ? 0.8 : 1), 0.4, 1);
    for (const br of sk.branches) {
      if (br.level > maxLevel) continue;
      let pts = br.pts, rad = br.radii;
      if (lod === 1) [pts, rad] = thin(pts, rad, br.level === 0 ? 12 : 4);
      if (lod === 2) [pts, rad] = thin(pts, rad, br.level === 0 ? 7 : 3);
      if (lod > 0 && rad[0] * H < (lod === 2 ? 0.04 : 0.01)) continue;
      if (lod === 0 && br.level >= 2) [pts, rad] = thin(pts, rad, br.level >= 3 ? 2 : 3);
      if (lod === 0 && br.level === 1 && conifer) [pts, rad] = thin(pts, rad, 4);
      if (lod === 0 && br.level === 1 && !conifer) [pts, rad] = thin(pts, rad, 6);
      // Fine twigs are carried by the foliage texture: conifer secondaries thinner than ~1 cm, broadleaf twigs under ~6 mm.
      if (lod === 0 && br.level >= 2 && rad[0] * H < (conifer ? 0.012 : br.level >= 3 ? 0.009 : 0.004)) continue;
      const part = br.dead ? PART.DEAD : PART.BARK;
      const sides = Math.min(sidesFor(rad[0] * H, lod), br.level === 0 ? 99 : br.level === 1 ? (conifer ? 4 : 7) : br.level === 2 ? 4 : 3);
      tube(M, pts, rad, sides, part, barkAO, { cap: br.level === 0 && br.broken, capPart: PART.DEAD });
    }
    const cards = sk.cards || (sk.cards = collectCards(sk));
    const regions = VA.regionsFor(P.render.atlas);
    const rng = new Rand(hashSeed('crown', P.id, P.seed, P.stage, lod));
    // The near level keeps every card up to the budget; beyond it cards are dropped evenly (by their `keep` draw)
    // and the survivors grown to cover the same crown.
    const budget = (conifer ? CARD_BUDGET.conifer : CARD_BUDGET.broadleaf) * detail;
    const frac = [Math.min(1, budget / Math.max(1, cards.length)), conifer ? 0.5 : 0.45, conifer ? 0.2 : 0.17][lod];
    const grow = [1, 1.3, 1.75][lod] * (lod === 0 ? Math.min(1.45, 1 / Math.sqrt(Math.max(frac, 0.2))) : 1) * (lod > 0 ? Math.pow(Math.min(1, budget / Math.max(1, cards.length)), -0.25) : 1);
    if (conifer) {
      if (lod > 0) coniferCore(M, sk, rng, lod === 1 ? 0.62 : 0.9, lod === 2);
      else if (H > 4 && P.foliage.kind !== 'fascicle') coniferCore(M, sk, rng, 0.32, false); // the dark inside of the crown, seen through the sprays
    } else broadleafCore(M, sk, cards, [0.45, 0.8, 0.98][lod], lod === 2 ? 1 : 1, lod === 2);
    const keepF = lod === 0 ? frac : frac * Math.min(1, budget / Math.max(1, cards.length));
    for (const c of cards) if (c.keep < keepF) drawCard(M, sk, c, regions, grow, lod === 0);
    return M;
  }

  /* ================================================================ PUBLIC API */
  /* Generate a tree: {params, lods:[Float32Array ×3], triangles:[n ×3], stats}. */
  function generateTree(speciesId, opts = {}) {
    const P = resolveTreeParams(speciesId, opts);
    const sk = growTree(P);
    const q = opts.quality ?? 1;
    const meshes = [0, 1, 2].map((l) => meshTree(sk, l, q));
    const lods = meshes.map((m) => m.array());
    // The model is at unit height: renormalise so the highest point is exactly y = 1 and the instance scale is the height.
    let top = 0; for (let o = 1; o < lods[0].length; o += 10) if (lods[0][o] > top) top = lods[0][o];
    if (top > 0 && Math.abs(top - 1) > 1e-6) for (const a of lods) for (let o = 0; o < a.length; o += 10) { a[o] /= top; a[o + 1] /= top; a[o + 2] /= top; }
    // Foliage never goes below the ground (a skirt of branches lies on it); stems may enter it.
    for (const a of lods) for (let o = 0; o < a.length; o += 10) if (a[o + 8] >= 2 && a[o + 1] < 0.0015) a[o + 1] = 0.0015;
    const m0 = C.measure(lods[0]);
    const crownW = Math.max(m0.max[0] - m0.min[0], m0.max[2] - m0.min[2]) * P.heightM;
    return {
      kind: 'tree', species: speciesId, params: P, lods, triangles: meshes.map((m) => m.triangles),
      stats: { heightM: P.heightM, dbhM: P.trunk.dbh, crownWidthM: crownW, crownBaseM: P.crown.base * P.heightM, branches: sk.branches.length, stage: P.stage, form: P.form, cards: (sk.cards || []).length, brokenTop: sk.brokenAt < 1 },
    };
  }

  // Material description shared by the renderer, the preview and the GLB exporter.
  // The foliage atlas region, the scale its texture is projected onto the crown mass at, and how strongly the season's
  // colour is laid over the painted foliage (luminance kept, so the painted needles and leaves still read).
  const PROJ_SCALE = { spruce: 0.42, flat: 0.42, pine: 0.42, maple: 0.36, redmaple: 0.36, birch: 0.4 };
  function treeMaterial(speciesId, season = 'summer') {
    const p = TREE_PRESETS[speciesId], col = (p.colors[season] || p.colors.summer), reg = VA.regionsFor(p.render.atlas)[0];
    const turns = (p.type === 'broadleaf' || p.deciduous) && season === 'autumn', mid = [0, 1, 2].map((k) => (col[0][k] + col[1][k]) / 2);
    return {
      leafA: col[0], leafB: col[1], bark: p.bark.color, barkLayer: p.bark.layer, barkTint: p.bark.tint, dead: [0.42, 0.40, 0.37], wind: p.render.wind, trans: p.render.trans, atlas: p.render.atlas, type: p.type,
      proj: [reg.u0, reg.v0, reg.u1, reg.v1], projScale: PROJ_SCALE[p.render.atlas] || 0.42, recolor: [...mid, turns ? 0.88 : season === 'spring' ? 0.5 : 0.35],
    };
  }

  return { TREE_PRESETS, STAGE_MODS, STAGES, TREE_SCHEMA, GROWTH_FORMS, formsFor, resolveTreeParams, growTree, meshTree, generateTree, treeMaterial, crownProfile, nominalHeight, dbhFor, getPath, setPath };
});
