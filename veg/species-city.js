/* veg/species-city.js — (3.1) trees of warm cities that the imported pack (veg/species-world.js) has no recipe for: those planted for
 * their blossom, the great umbrella of a rain tree, the small palm of a planter. Our own presets, in veg/trees.js's schema, a pack
 * like the other: registered by whichever of the two scripts comes second. `render.bloom` (0–1): how far the flowers' colour covers
 * the leaves of the picture the crown is made with. A tree in blossom is in blossom all year: these are cities' trees, not a calendar's. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else { root.VegSpeciesCity = m; if (root.VegTrees && root.VegTrees.registerPack) root.VegTrees.registerPack(m); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ages = (h) => ({ sapling: [h * 0.09, h * 0.18], juvenile: [h * 0.3, h * 0.55], mature: [h * 0.86, h * 1.14], senescent: [h * 0.95, h * 1.22] });
  const always = (a, b) => ({ summer: [a, b], autumn: [a, b], spring: [a, b] });
  /** A spreading broadleaf. o: h, dbh, shape, base, width, table, limbs, lift, leaf, density, atlas, a, b (colours), bloom, bark. */
  const tree = (id, name, latin, o, meta) => ({ id, meta: { traits: 'flowering', lookalike: 'smaple', ...meta, fallbackH: o.h }, preset: {
    name, latin, type: 'broadleaf', height: ages(o.h), trunk: { dbh: o.dbh, taper: 0.74, flare: 0.36, curvature: 0.26, lean: 3.5, irregularity: 0.3 },
    crown: { shape: o.shape || 'round', base: o.base, width: o.width, asymmetry: 0.26, ...(o.table ? { table: o.table } : {}) },
    branching: { arrangement: 'alternate', forkHeight: 0.7, stems: [2, 3], stemAngle: 34, levels: 4, childDensity: [0, 1, 2.02, 2.4], childAngle: [0, 54, 52, 52], lengthRatio: [0, 0.52, 0.43, 0.36], radiusRatio: 0.5, mortality: 0.08, lenVar: 0.3, gnarl: 0.24, phototropism: 0.3, scaffold: { limbs: o.limbs || 11, lift: o.lift, arch: 0.12, drop: 0.04, tiers: 0 } },
    foliage: { kind: 'leaf', leaf: o.leaf || 0.09, density: o.density || 1.1, start: 0.35, spacing: 0.1, cardScale: 0.78 }, colors: always(o.a, o.b),
    bark: o.bark || { layer: 17, tint: [1.05, 0.92, 0.78], color: [0.46, 0.4, 0.34] }, render: { wind: [0.009, 0.085, 5.4], trans: 0.62, atlas: o.atlas || 'ash', ...(o.bloom ? { bloom: o.bloom } : {}) }, wood: { stiffness: 4 }, openGrown: true } });
  const palm = (id, name, latin, h, dbh, a, b, crown, meta) => ({ id, meta: { traits: 'evergreen', lookalike: 'smaple', habitats: 'tropical garden', ...meta, fallbackH: h }, preset: {
    name, latin, type: 'broadleaf', shrub: false, height: ages(h), trunk: { dbh, taper: 0.14, flare: 0.3, curvature: 0.12, lean: 2, irregularity: 0.12 }, crown: { shape: 'round', base: 0.6, width: 0.6, asymmetry: 0.1 },
    branching: { arrangement: 'alternate', forkHeight: 0.07, stems: [5, 8], stemAngle: 26, levels: 3, childDensity: [0, 2.6, 3.4, 4.2], childAngle: [0, 40, 46, 52], lengthRatio: [0, 0.5, 0.44, 0.38], radiusRatio: 0.5, mortality: 0.08, lenVar: 0.35, gnarl: 0.3, phototropism: 0.3 },
    foliage: { kind: 'frond', leaf: 0.05, density: 1, start: 0, spacing: 0.1 }, colors: always(a, b), bark: { layer: 14, tint: [1, 0.76, 0.54], color: [0.52, 0.41, 0.3] }, render: { wind: [0.012, 0.08, 3], trans: 0.5, atlas: 'birch' }, wood: { stiffness: 0.6 }, palm: crown } });
  const flat = [0.5, 0.86, 1, 0.94, 0.5];
  return { source: 'Terrain Studio, city trees', version: '1', licence: 'this application’s', species: [
    tree('cherry_blossom', 'Cherry in Blossom', 'Prunus × yedoensis', { h: 7, dbh: 0.44, base: 0.2, width: 0.98, lift: 0.44, leaf: 0.1, atlas: 'birch', a: [0.86, 0.6, 0.68], b: [0.98, 0.84, 0.88], bloom: 0.92, bark: { layer: 11, tint: [0.64, 0.49, 0.42], color: [0.35, 0.27, 0.24] } }, { regions: 'asia japan', habitats: 'temperate garden' }),
    tree('jacaranda', 'Jacaranda', 'Jacaranda mimosifolia', { h: 12, dbh: 0.55, base: 0.26, width: 0.92, lift: 0.5, a: [0.4, 0.31, 0.66], b: [0.62, 0.52, 0.86], bloom: 0.9 }, { regions: 'south-america', habitats: 'subtropical garden' }),
    tree('royal_poinciana', 'Royal Poinciana', 'Delonix regia', { h: 9, dbh: 0.6, shape: 'table', table: flat, base: 0.36, width: 1.35, limbs: 13, lift: 0.3, density: 1.25, a: [0.7, 0.13, 0.05], b: [0.93, 0.35, 0.1], bloom: 0.84 }, { regions: 'africa madagascar', habitats: 'tropical garden' }),
    tree('golden_trumpet', 'Golden Trumpet Tree', 'Handroanthus chrysotrichus', { h: 8, dbh: 0.36, base: 0.3, width: 0.86, lift: 0.5, atlas: 'round', a: [0.82, 0.58, 0.06], b: [0.98, 0.84, 0.2], bloom: 0.92 }, { regions: 'south-america', habitats: 'tropical garden' }),
    tree('rain_tree', 'Rain Tree', 'Samanea saman', { h: 16, dbh: 0.85, shape: 'table', table: flat, base: 0.36, width: 1.2, leaf: 0.07, limbs: 15, lift: 0.28, density: 1.35, a: [0.15, 0.27, 0.1], b: [0.36, 0.5, 0.2] }, { traits: 'evergreen umbrella', regions: 'south-america', habitats: 'tropical' }),
    palm('pygmy_date_palm', 'Pygmy Date Palm', 'Phoenix roebelenii', 3.2, 0.17, [0.13, 0.25, 0.09], [0.32, 0.47, 0.18], { kind: 'feather', fronds: 30, frondLen: 1.35, high: 82, low: -34, arch: 1.25, leaflets: 34, leafletLen: 0.24, vee: 6, hang: 0.4, stalk: 0.12, skirt: 0 }, { regions: 'asia' }),
  ] };
});
