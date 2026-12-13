/* OZONE — LITHOS, procedural geology (lithos.js; classic script, and importScripts in lithos-worker.js). The engine of the
 * Geological Studio (geology.js, geology-studio.js): bedrock outcrops, cliffs, escarpments, boulders and glacial erratics
 * made from a RECIPE (a preset, a lithology, structure, stratigraphy, erosion and weathering numbers and a seed), the same
 * every time. Ported from the LITHOS 1.0.0 SDK (lithos-core.mjs) and changed where OZONE needed it:
 *
 *   DETERMINISM   The SDK hashed with Math.sin, whose last bits differ between JavaScript engines, so one seed could be two
 *                 rocks in two browsers. The noise here is an integer hash (Math.imul): the same mesh everywhere.
 *   A SHARED      Every field that IS the geology — bedding, folds, the fault, the unconformity, the joint sets, veins and
 *   GEOLOGY FRAME colour — is read in a FRAME (options.frame: an origin and a heading in the world) instead of the asset's
 *                 own coordinates. One exposure that is cut into segments or tiles shares one frame, so a bed or a joint
 *                 runs on across the seam. A world-anchored frame (heading −π/2) reads strike as a compass azimuth.
 *   TERRAIN       The SDK set bedrock down rigidly on one height. Here the mass is SHEARED to the ground (`conform`): the
 *                 base always follows the terrain at the burial depth, the top follows it as much as `conform` says
 *                 (0 a rigid block, 1 draped). Talus is set into the ground and tilted to its slope.
 *   FOOTPRINTS    A polygon is no longer an oriented box: it is cut into convex pieces (trapezoids of its own edges, merged
 *                 back while they stay convex; holes work), each piece a prism the joints and beds then divide. Faces
 *                 between pieces are never drawn, the shoulder is battered by the distance to the real boundary, and no
 *                 vertex lies outside it. A large polygon is cut into tiles (each its own asset, for levels of detail).
 *   TALUS         The fallen blocks are INSTANCES of a few prototype blocks ({protos, inst}), for GPU instancing; bakeTalus
 *                 makes one mesh of them where a file needs it (the .glb export).
 *   SPEED         The SDK built 70 000 – 1 100 000 triangles in 1 – 40 s per preset. Faces are tessellated by their size,
 *                 vertices are shared inside a face, and the hot loops are scalar: a few hundred ms and tens of thousands.
 *
 * Coordinates: right-handed, metres, Y up; X east and Z SOUTH (the explorer's). An asset is placed at `origin` turned by
 * `heading` (local +X toward +Z): X = ox + cos h·x − sin h·z, Z = oz + sin h·x + cos h·z. Every part is
 * { kind, p, n, g, c, i }: positions, normals, GEOLOGY-FRAME positions (what the material shader reads, so the beds it draws
 * are the beds the mesh was cut along), linear RGBA colours (u8) and triangle indices.
 * UMD: window.OzoneLithos / require('./lithos.js'). */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneLithos = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0', ENGINE = 'ozone.1', TAU = Math.PI * 2, RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, fract = (x) => x - Math.floor(x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* ================================================================================================ the catalogue */
  /* Nine lithologies: base colours a (matrix), b (light minerals), c (dark minerals), vein; mode 0 crystalline, 1 bedded
   * sedimentary, 2 foliated metamorphic, 3 volcanic, 4 clastic (conglomerate); and how strongly each character shows. */
  const ROCKS = [
    { name: 'Granite', desc: 'Coarse interlocking quartz, feldspar and dark mica; jointed massive intrusive bedrock.', sub: 'Jointed intrusive bedrock', a: [.48, .46, .43], b: [.73, .68, .61], c: [.24, .25, .25], vein: [.88, .86, .77], mode: 0, bedding: .05, grain: 1.1, fold: 0, fracture: .52, veins: .24, inclusions: .32, rough: .78 },
    { name: 'Sandstone', desc: 'Grain-supported sedimentary rock with bedding, cross-lamination, iron staining and differential erosion.', sub: 'Bedded clastic sedimentary rock', a: [.51, .34, .22], b: [.78, .57, .36], c: [.32, .24, .18], vein: [.78, .72, .59], mode: 1, bedding: .83, grain: .8, fold: .08, fracture: .48, veins: .08, inclusions: .12, rough: .9 },
    { name: 'Limestone', desc: 'Carbonate beds with solution pits, stylolite-like seams, calcite veins and gray weathering.', sub: 'Bedded carbonate rock', a: [.49, .52, .49], b: [.72, .73, .65], c: [.29, .31, .28], vein: [.88, .86, .72], mode: 1, bedding: .65, grain: .7, fold: .1, fracture: .62, veins: .42, inclusions: .13, rough: .8 },
    { name: 'Slate', desc: 'Fine-grained metamorphic rock with strong planar cleavage and thin angular plates.', sub: 'Cleaved low-grade metamorphic rock', a: [.27, .32, .33], b: [.48, .52, .51], c: [.15, .20, .22], vein: [.74, .75, .69], mode: 2, bedding: .91, grain: .5, fold: .13, fracture: .65, veins: .18, inclusions: .05, rough: .62 },
    { name: 'Gneiss', desc: 'Alternating felsic and mafic bands, contorted foliation, quartz-rich lenses and weathering.', sub: 'Foliated high-grade metamorphic rock', a: [.40, .37, .36], b: [.78, .72, .66], c: [.19, .21, .23], vein: [.9, .86, .77], mode: 2, bedding: .92, grain: 1.0, fold: .53, fracture: .43, veins: .32, inclusions: .27, rough: .74 },
    { name: 'Basalt', desc: 'Dark fine-grained volcanic rock with cooling joints and optional vesicular texture.', sub: 'Jointed mafic volcanic rock', a: [.25, .29, .29], b: [.43, .47, .44], c: [.12, .15, .15], vein: [.65, .65, .52], mode: 3, bedding: .12, grain: .65, fold: 0, fracture: .86, veins: .09, inclusions: .23, rough: .72 },
    { name: 'Conglomerate', desc: 'Rounded clasts of varied lithology supported by a finer sedimentary matrix.', sub: 'Clast-rich sedimentary rock', a: [.48, .39, .32], b: [.70, .60, .49], c: [.25, .28, .27], vein: [.74, .67, .55], mode: 4, bedding: .38, grain: 1.4, fold: .04, fracture: .39, veins: .06, inclusions: .85, rough: .88 },
    { name: 'Quartzite', desc: 'Hard recrystallized quartz-rich rock; light, granular fracture surfaces and resistant ledges.', sub: 'Quartz-rich metamorphic rock', a: [.57, .54, .49], b: [.82, .79, .69], c: [.33, .34, .34], vein: [.95, .92, .83], mode: 0, bedding: .25, grain: 1.25, fold: .08, fracture: .56, veins: .38, inclusions: .14, rough: .66 },
    { name: 'Schist', desc: 'Strong mica-rich foliation, platy parting and locally folded quartz-rich bands.', sub: 'Foliated mica-rich metamorphic rock', a: [.36, .39, .34], b: [.63, .61, .52], c: [.20, .25, .22], vein: [.84, .82, .71], mode: 2, bedding: .85, grain: .9, fold: .43, fracture: .53, veins: .36, inclusions: .29, rough: .6 },
  ];
  const LITHOLOGIES = Object.freeze(ROCKS.map((r, id) => Object.freeze({ id, name: r.name, description: r.desc, sub: r.sub, mode: r.mode, colors: { a: r.a, b: r.b, c: r.c, vein: r.vein } })));
  const PROCESSES = Object.freeze(['General differential erosion', 'Carbonate dissolution / karst', 'Granite exfoliation', 'Glacial abrasion & plucking', 'Columnar cooling joints', 'Freeze-thaw cliff retreat']);
  const FORMS = Object.freeze(['cliff', 'outcrop', 'erratic']);
  const DEFAULTS = { terrain: 1, terrainRelief: 4, terrainSlope: 0.06, burial: .12, terrainExtent: 2.4, soilCover: .65, texScale: 1, texBlend: .65, microRelief: .7, roughnessPBR: .82, moisture: .22, skyLight: .85, process: 0, processPower: .72, retreat: 1.5, solutionScale: 1.7, glacialAzimuth: 90, plucking: .72, columnWidth: 1.4, columnTilt: 7, columnBreaks: 3, columnJitter: .24, talusRunout: .7, form: 'cliff', rock: 1, seed: 48271, width: 48, height: 19, depth: 15, roundness: .10, roughness: .47, blocks: 5, talus: .27, grain: .8, contrast: .83, bedding: .92, spacing: 1.25, dip: 9, strike: 0, fold: .62, foldScale: 24, sequence: .90, faultThrow: 0, faultAngle: 0, faultPosition: 0, cover: 0, coverDip: 4, coverSpacing: 1.5, fracture: .40, jointSpacing: 2.1, jointAngle: 20, veins: .24, inclusions: .32, weather: .45, erosion: .34, lichen: .20, stain: .20, quality: 32, sun: 315, exposure: 1.0, conform: 0 };
  /* The numeric settings by section: [key, label, min, max, step, unit]. The studio draws its editor from these. */
  const SPECS = {
    formFields: [['width', 'Width', 2, 220, .5, ' m'], ['height', 'Height', .8, 50, .2, ' m'], ['depth', 'Depth', 1, 80, .5, ' m'], ['roundness', 'Rounding', 0, 1, .01], ['roughness', 'Macro relief', 0, 1, .01], ['blocks', 'Plan-view joint cells', 1, 24, 1], ['talus', 'Talus / satellites', 0, 1, .01]],
    materialFields: [['grain', 'Grain / clast scale', .15, 3, .05, '×'], ['contrast', 'Mineral contrast', 0, 1, .01]],
    structureFields: [['bedding', 'Bedding / foliation', 0, 1, .01], ['spacing', 'Bed thickness', .12, 3, .03, ' m'], ['dip', 'Dip', 0, 89, 1, '°'], ['strike', 'Strike', 0, 180, 1, '°'], ['fold', 'Fold amplitude', 0, 1, .01], ['foldScale', 'Fold wavelength', 2, 60, .5, ' m'], ['fracture', 'Joint intensity', 0, 1, .01], ['jointSpacing', 'Fine fracture spacing', .35, 6, .05, ' m'], ['jointAngle', 'Joint orientation', 0, 180, 1, '°'], ['veins', 'Mineral veins', 0, 1, .01], ['inclusions', 'Inclusions / clasts', 0, 1, .01]],
    strataFields: [['sequence', 'Bed thickness variation', 0, 1, .05], ['faultThrow', 'Fault throw', -12, 12, .25, ' m'], ['faultAngle', 'Fault normal azimuth', 0, 180, 1, '°'], ['faultPosition', 'Fault position', -.8, .8, .05, '×'], ['cover', 'Younger cover fraction', 0, .75, .05], ['coverDip', 'Cover dip', -15, 15, 1, '°'], ['coverSpacing', 'Cover bed thickness', .3, 4, .1, ' m']],
    weatherFields: [['processPower', 'Process intensity', 0, 1, .01], ['retreat', 'Erosion / relief depth', 0, 5, .1, ' m'], ['solutionScale', 'Karst groove spacing', .4, 5, .1, ' m'], ['glacialAzimuth', 'Ice flow azimuth', 0, 360, 1, '°'], ['plucking', 'Lee-side plucking', 0, 1, .01], ['columnWidth', 'Column centre spacing', .4, 4, .1, ' m'], ['columnTilt', 'Column inclination', -25, 25, 1, '°'], ['columnBreaks', 'Column cross-joints', 0, 6, 1], ['columnJitter', 'Cooling cell irregularity', 0, .65, .01], ['talusRunout', 'Talus runout', 0, 1, .01], ['weather', 'Surface weathering', 0, 1, .01], ['erosion', 'Differential erosion', 0, 1, .01], ['lichen', 'Lichen / patina', 0, 1, .01], ['stain', 'Oxide staining', 0, 1, .01]],
    terrainFields: [['terrain', 'Terrain integration', 0, 1, 1], ['terrainRelief', 'Terrain relief', 0, 20, .25, ' m'], ['terrainSlope', 'Grade (rise/run)', -.4, .4, .01], ['burial', 'Bedrock burial fraction', 0, .65, .01], ['conform', 'Terrain conformance (top)', 0, 1, .01], ['terrainExtent', 'Scene footprint', 1.5, 4, .1, '×'], ['soilCover', 'Soil / moss cover', 0, 1, .01]],
    pbrFields: [['texScale', 'Texture repeat', .15, 6, .05, ' m'], ['texBlend', 'Image material blend', 0, 1, .01], ['microRelief', 'Micro surface relief', 0, 1, .01], ['roughnessPBR', 'Dry roughness', .25, 1, .01], ['moisture', 'Moisture', 0, 1, .01], ['skyLight', 'Sky illumination', .2, 1.5, .05]],
    sceneFields: [['quality', 'Mesh resolution', 16, 96, 8], ['sun', 'Sun azimuth', 0, 360, 1, '°'], ['exposure', 'Exposure', .55, 1.65, .05, '×']],
  };
  const SCENARIOS = { ridge: { width: 108, height: 19, depth: 24, blocks: 12, form: 'cliff', rock: 1, fold: .23, foldScale: 48, dip: 8, spacing: 1.8, retreat: 2.1, terrainRelief: 5, terrainSlope: .05, burial: .08, talus: .47 }, coast: { process: 4, rock: 5, width: 65, height: 17, depth: 20, blocks: 10, bedding: 0, fold: 0, columnWidth: 1.8, columnBreaks: 3, columnTilt: 3, terrainRelief: 4, burial: .08, talus: .42 }, fold: {}, fault: { fold: .12, foldScale: 30, dip: 19, faultThrow: 5, faultAngle: 0, faultPosition: .05, cover: 0 }, uncon: { fold: .64, foldScale: 28, dip: 13, faultThrow: 0, cover: .30, coverDip: 3, coverSpacing: 1.35 }, gneiss: { rock: 4, fold: .83, foldScale: 18, dip: 12, spacing: .65, bedding: .95, sequence: .65, grain: 1, veins: .28, width: 42, depth: 13 }, ledge: { process: 0, rock: 1, width: 54, height: 18, depth: 16, fold: .18, dip: 8, spacing: 1.65, retreat: 3, processPower: .94, erosion: .73, talus: .48 }, karst: { process: 1, rock: 2, form: 'outcrop', width: 32, height: 6, depth: 23, bedding: .68, spacing: 1.6, dip: 3, fold: 0, blocks: 15, fracture: .76, retreat: 2.3, solutionScale: 1.8, processPower: .9, talus: .12, quality: 48 }, exfol: { process: 2, rock: 0, form: 'outcrop', width: 42, height: 15, depth: 29, bedding: 0, fold: 0, blocks: 3, roundness: .65, fracture: .42, processPower: .85, retreat: 2.4, talus: .23 }, glacial: { process: 3, rock: 0, form: 'outcrop', width: 39, height: 9, depth: 20, bedding: 0, fold: 0, blocks: 6, fracture: .64, processPower: .85, plucking: .85, retreat: 1.7, talus: .30, glacialAzimuth: 90 }, columns: { process: 4, rock: 5, form: 'cliff', width: 27, height: 13, depth: 10, bedding: 0, fold: 0, fracture: .75, columnWidth: 1.7, columnJitter: .25, columnBreaks: 3, columnTilt: 5, roughness: .25, processPower: .9, talus: .36 }, frost: { process: 5, rock: 3, form: 'cliff', width: 40, height: 17, depth: 13, bedding: .82, spacing: 1.45, dip: 28, fold: .1, blocks: 10, fracture: .85, retreat: 3, processPower: .88, talus: .72 }, granite: { rock: 0, form: 'outcrop', width: 48, height: 15, depth: 26, blocks: 8, bedding: .05, fold: 0, cover: 0, faultThrow: 0, roundness: .22, roughness: .62, talus: .36 } };
  /* The thirteen scenarios as the studio lists them, with what each is and the kind of map feature it suits. */
  const PRESET_INFO = Object.freeze([
    { id: 'fold', name: 'Folded sedimentary ridge', group: 'Bedded', desc: 'Sandstone beds bent into open folds, the cliff cutting across the fold axis.', fit: 'line' },
    { id: 'fault', name: 'Faulted sandstone cliff', group: 'Bedded', desc: 'A normal fault offsets the beds by several metres across the face.', fit: 'line' },
    { id: 'uncon', name: 'Angular unconformity', group: 'Bedded', desc: 'Folded older beds truncated and overlain by gently dipping younger cover.', fit: 'line' },
    { id: 'ledge', name: 'Differentially eroded sandstone', group: 'Bedded', desc: 'Weak beds recessed behind resistant ledges.', fit: 'line' },
    { id: 'ridge', name: 'Long sandstone ridge', group: 'Bedded', desc: 'A long low escarpment with a talus apron, for a ridge drawn as a line.', fit: 'line' },
    { id: 'karst', name: 'Limestone pavement / karst', group: 'Carbonate', desc: 'Flat-lying limestone cut by solution grooves (grikes) and pits.', fit: 'polygon' },
    { id: 'gneiss', name: 'Folded gneiss exposure', group: 'Metamorphic', desc: 'Tightly folded felsic and mafic bands with quartz lenses.', fit: 'polygon' },
    { id: 'frost', name: 'Freeze-thaw rockfall cliff', group: 'Metamorphic', desc: 'Steeply dipping slate shattered by frost, with a broad scree apron.', fit: 'line' },
    { id: 'granite', name: 'Jointed granite massif', group: 'Crystalline', desc: 'Massive granite split into blocks by two joint sets.', fit: 'polygon' },
    { id: 'exfol', name: 'Exfoliating granite dome', group: 'Crystalline', desc: 'A rounded dome peeling in curved sheets.', fit: 'polygon' },
    { id: 'glacial', name: 'Roche moutonnée', group: 'Glacial', desc: 'Ice-smoothed stoss side, plucked steep lee side, striations along the flow.', fit: 'point' },
    { id: 'columns', name: 'Columnar basalt escarpment', group: 'Volcanic', desc: 'Hexagonal cooling columns with cross-joints.', fit: 'line' },
    { id: 'coast', name: 'Coastal basalt escarpment', group: 'Volcanic', desc: 'A wide columnar escarpment with a heavy talus apron.', fit: 'line' },
  ]);
  /* Boulder and erratic recipes: the 'erratic' form on one rock (a point feature). Overrides on the granite preset. */
  const BOULDERS = Object.freeze({ boulder: { form: 'erratic', width: 3, height: 2, depth: 2.4, blocks: 1, talus: 0, quality: 24, roundness: .35 }, erratic: { form: 'erratic', width: 5.5, height: 3.4, depth: 4.2, blocks: 1, talus: .08, quality: 28, roundness: .5, lichen: .45 } });
  const PRESETS = Object.freeze(Object.keys(SCENARIOS));

  /** A full, checked recipe: the defaults, then the preset's own values, then the overrides; numbers clamped to their range. */
  function recipe(preset = 'granite', overrides = {}) {
    if (!has(SCENARIOS, preset)) throw new Error('Unknown preset: ' + preset);
    const input = { ...DEFAULTS, ...SCENARIOS[preset], ...(overrides || {}) }, out = { ...DEFAULTS };
    if (!FORMS.includes(input.form)) throw new Error('Invalid form'); out.form = input.form;
    for (const [k, max] of [['rock', 8], ['process', 5], ['seed', 99999999]]) { const v = Number(input[k]); if (!Number.isInteger(v) || v < 0 || v > max) throw new Error('Invalid ' + k); out[k] = v; }
    for (const fields of Object.values(SPECS)) for (const [k, , min, max] of fields) { const v = Number(input[k]); if (!Number.isFinite(v)) throw new Error('Invalid ' + k); out[k] = clamp(v, min, max); }
    return out;
  }
  /** Elevation from a row-major grid { width, height, origin [x, z], step [dx, dz], values } (X fastest), bilinear, clamped at its edge. */
  function heightSampler(grid) {
    if (!grid) return null; const { width, height, origin, step, values } = grid;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || !origin || origin.length !== 2 || !step || step.length !== 2 || ![...origin].every(Number.isFinite) || ![...step].every((v) => Number.isFinite(v) && v > 0) || !values || values.length !== width * height) throw new Error('Invalid heightfield');
    return (x, z) => { const u = clamp((x - origin[0]) / step[0], 0, width - 1), v = clamp((z - origin[1]) / step[1], 0, height - 1), i = Math.floor(u), j = Math.floor(v), k = Math.min(i + 1, width - 1), l = Math.min(j + 1, height - 1);
      const y = mix(mix(values[j * width + i], values[j * width + k], u - i), mix(values[l * width + i], values[l * width + k], u - i), v - j); if (!Number.isFinite(y)) throw new Error('Non-finite terrain elevation'); return y; };
  }

  /* ================================================================================================ noise */
  /* An integer lattice hash, 0..1: the same in every engine (no Math.sin). */
  function hash3(x, y, z, s) {
    let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(z | 0, 0xcb1ab31f) ^ Math.imul(s | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  }
  function noise3(x, y, z, s) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = mix(hash3(i, j, k, s), hash3(i + 1, j, k, s), u), b = mix(hash3(i, j + 1, k, s), hash3(i + 1, j + 1, k, s), u), c = mix(hash3(i, j, k + 1, s), hash3(i + 1, j, k + 1, s), u), d = mix(hash3(i, j + 1, k + 1, s), hash3(i + 1, j + 1, k + 1, s), u);
    return mix(mix(a, b, v), mix(c, d, v), w);
  }
  function fbm(x, y, z, s) { let v = 0, a = .55; for (let o = 0; o < 4; o++) { v += a * noise3(x, y, z, s); x = x * 2.03 + 11.2; y = y * 2.03 + 7.7; z = z * 2.03 + 3.1; a *= .48; } return v; }
  /** The random stream of the SDK (mulberry32): rng() 0..1. */
  function randGen(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ================================================================================================ plan geometry */
  /* Rings are arrays of [x, z]. Signed area: positive = counter-clockwise in (x, z). */
  function ringArea(r) { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  function cleanRing(r, eps = 1e-6) { const out = []; for (const p of r) { if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue; const l = out[out.length - 1]; if (!l || Math.abs(l[0] - p[0]) > eps || Math.abs(l[1] - p[1]) > eps) out.push([+p[0], +p[1]]); }
    while (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) <= eps && Math.abs(out[0][1] - out[out.length - 1][1]) <= eps) out.pop(); return out; }
  /** Inside a polygon with holes (even–odd over all its rings). */
  function pointInRings(x, z, rings) { let inside = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside; } return inside; }
  /** The nearest point of the rings' boundary to (x, z): [distance, px, pz]. */
  function nearestOnRings(x, z, rings) {
    let best = Infinity, bx = x, bz = z;
    for (const r of rings) for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0; t = clamp(t, 0, 1);
      const px = a[0] + dx * t, pz = a[1] + dz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz); if (d < best) { best = d; bx = px; bz = pz; } }
    return [Math.sqrt(best), bx, bz];
  }
  /** Convex pieces of a polygon with holes: the trapezoids its edges cut each vertical slab into (even–odd), merged back with
   *  their neighbours while the union stays convex. Counter-clockwise rings of [x, z]. */
  function convexPieces(rings, eps = 1e-7) {
    const segs = [], xs = [];
    for (const r of rings) for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; xs.push(a[0]); if (Math.abs(b[0] - a[0]) > eps) segs.push(a[0] < b[0] ? [a, b] : [b, a]); }
    xs.sort((a, b) => a - b); const X = []; for (const x of xs) if (!X.length || x - X[X.length - 1] > eps * 10) X.push(x);
    const at = (s, x) => s[0][1] + (s[1][1] - s[0][1]) * (x - s[0][0]) / (s[1][0] - s[0][0]); let pieces = [];
    for (let k = 0; k + 1 < X.length; k++) {
      const x0 = X[k], x1 = X[k + 1], xm = (x0 + x1) / 2, cut = segs.filter((s) => s[0][0] <= xm && s[1][0] >= xm).map((s) => ({ m: at(s, xm), a: at(s, x0), b: at(s, x1) })).sort((p, q) => p.m - q.m);
      for (let i = 0; i + 1 < cut.length; i += 2) { const lo = cut[i], hi = cut[i + 1], q = cleanRing([[x0, lo.a], [x1, lo.b], [x1, hi.b], [x0, hi.a]], 1e-9); if (q.length >= 3 && ringArea(q) > 1e-9) pieces.push(q); }
    }
    // Merge two pieces that share a whole edge when their union is still convex.
    const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
    const convex = (r) => { let s = 0; for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n], c = r[(i + 2) % n], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(cr) < 1e-10) continue; if (s === 0) s = Math.sign(cr); else if (Math.sign(cr) !== s) return false; } return true; };
    const dropCollinear = (r) => { let out = r.slice(), changed = true; while (changed && out.length > 3) { changed = false; for (let i = 0; i < out.length; i++) { const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length]; if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-9) { out.splice(i, 1); changed = true; break; } } } return out; };
    const union = (A, B) => { for (let i = 0; i < A.length; i++) { const p = A[i], q = A[(i + 1) % A.length]; for (let j = 0; j < B.length; j++) if (same(B[j], q) && same(B[(j + 1) % B.length], p)) {
      const out = []; for (let k = 0; k < A.length; k++) out.push(A[(i + 1 + k) % A.length]); for (let k = 2; k < B.length; k++) out.push(B[(j + k) % B.length]); const r = dropCollinear(cleanRing(out, 1e-9)); return convex(r) ? r : null; } } return null; };
    let merged = true; while (merged && pieces.length > 1) { merged = false; outer: for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) { const u = union(pieces[i], pieces[j]) || union(pieces[j], pieces[i]); if (u) { pieces[i] = u; pieces.splice(j, 1); merged = true; break outer; } } }
    return pieces.map(dropCollinear);
  }
  /** A convex ring clipped to an axis-aligned rectangle (Sutherland–Hodgman). */
  function clipRect(ring, x0, z0, x1, z1) {
    let r = ring; for (const [ax, sg, k] of [[0, 1, x0], [0, -1, -x1], [1, 1, z0], [1, -1, -z1]]) { const out = [], n = r.length; if (!n) break;
      for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], da = sg * a[ax] - k, db = sg * b[ax] - k; if (da >= 0) out.push(a); if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } r = cleanRing(out, 1e-9); }
    return r.length >= 3 && ringArea(r) > 1e-9 ? r : null;
  }

  /* ================================================================================================ polyhedra */
  const FACES = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  function boxPoly(w, h, d) { return FACES.map(([f, a, b]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const q = add(add(f, mul(a, u)), mul(b, v)); return [q[0] * w, q[1] * h, q[2] * d]; })); }
  function centroid(a) { let x = 0, y = 0, z = 0; for (const p of a) { x += p[0]; y += p[1]; z += p[2]; } const n = a.length || 1; return [x / n, y / n, z / n]; }
  function polyVerts(poly) { const v = []; for (const f of poly) for (const p of f) v.push(p); return v; }
  /** The part of a convex polyhedron (a list of faces) where n·p ≤ k, closed by the cut. What the cell carries (its internal
   *  planes) goes with it. */
  function cut(poly, n, k) {
    const out = [], cuts = [], eps = 1e-7; let inside = false, outside = false;
    for (const face of poly) { const q = []; for (let i = 0; i < face.length; i++) { const a = face[i], b = face[(i + 1) % face.length], da = dot(a, n) - k, db = dot(b, n) - k; if (da < -eps) inside = true; if (da > eps) outside = true; if (da <= eps) q.push(a);
      if ((da > eps && db < -eps) || (da < -eps && db > eps)) { const v = add(a, mul(sub(b, a), da / (da - db))); q.push(v); cuts.push(v); } else if (Math.abs(da) <= eps) cuts.push(a); } if (q.length >= 3) out.push(q); }
    if (!inside) return tag([], poly); if (!outside) return poly;
    const u = []; for (const v of cuts) if (!u.some((a) => Math.abs(a[0] - v[0]) + Math.abs(a[1] - v[1]) + Math.abs(a[2] - v[2]) < 1e-6)) u.push(v);
    if (u.length >= 3) { const c = centroid(u), nn = norm(n), x = norm(cross(Math.abs(nn[1]) > .9 ? [1, 0, 0] : [0, 1, 0], nn)), y = cross(nn, x); u.sort((a, b) => Math.atan2(dot(sub(a, c), y), dot(sub(a, c), x)) - Math.atan2(dot(sub(b, c), y), dot(sub(b, c), x))); out.push(u); }
    return tag(out, poly);
  }
  const tag = (out, from) => { if (from.inner) out.inner = from.inner; return out; };
  function extent(poly, n) { let lo = Infinity, hi = -Infinity; for (const f of poly) for (const p of f) { const v = dot(p, n); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  function splitCells(cells, n, positions, gap) {
    for (const k of positions) { const next = []; for (const cell of cells) { const [lo, hi] = extent(cell, n); if (k <= lo + gap || k >= hi - gap) { next.push(cell); continue; }
      const a = cut(cell, n, k - gap * .5), b = cut(cell, mul(n, -1), -k - gap * .5); if (a.length && b.length) next.push(a, b); else next.push(cell); } cells = next; }
    return cells;
  }

  /* ================================================================================================ the generator */
  /** One exposure: { version, engine, settings, origin, heading, frame, parts, talus, bounds, stats }.
   *  options: origin [x, y, z], heading, frame { origin, heading, lattice? [s1, s2], seed?, span? } (default: the asset's own),
   *  sampleTerrain(x, z) or heightfield, includeTerrain, footprint { pieces, rings } (asset-local [x, z]), preset. */
  function generate(settings = {}, options = {}) {
    const s = recipe(options.preset || 'granite', settings); let geology = null;
    const origin = options.origin || [0, 0, 0], heading = options.heading || 0, ch = Math.cos(heading), sh = Math.sin(heading), sample = options.sampleTerrain || heightSampler(options.heightfield);
    if (origin.length !== 3 || !origin.every(Number.isFinite) || !Number.isFinite(heading)) throw new Error('Invalid placement');
    const world = (x, z) => [origin[0] + x * ch - z * sh, origin[2] + x * sh + z * ch];
    const externalTerrain = sample ? (x, z) => { const y = sample(...world(x, z)) - origin[1]; if (!Number.isFinite(y)) throw new Error('Invalid terrain sample'); return y; } : null;
    // THE GEOLOGY FRAME. geo = R(dh)·local + b, with R the turn about Y; a geo plane n·q = k is the local plane (R(−dh) n)·p = k − n·b.
    const F = options.frame || { origin, heading }, fo = F.origin || origin, fh = Number.isFinite(F.heading) ? F.heading : heading, dh = heading - fh, cd = Math.cos(dh), sd = Math.sin(dh);
    const cg = Math.cos(fh), sg = Math.sin(fh), WX = origin[0] - fo[0], WZ = origin[2] - fo[2], B = [cg * WX + sg * WZ, origin[1] - fo[1], -sg * WX + cg * WZ];
    const geo = (x, y, z) => [cd * x - sd * z + B[0], y + B[1], sd * x + cd * z + B[2]], dirL = (n) => [cd * n[0] + sd * n[2], n[1], -sd * n[0] + cd * n[2]];
    const planeL = (nG, kG) => [dirL(nG), kG - dot(nG, B)], extentG = (poly, nG) => { const e = extent(poly, dirL(nG)), o = dot(nG, B); return [e[0] + o, e[1] + o]; };
    const shared = !!options.frame, fseed = (F.seed != null ? F.seed : s.seed) | 0, frng = randGen(fseed * 31 + 7), span = F.span || Math.hypot(s.width, s.depth);
    const sv = [s.seed % 997 * .073, s.seed % 491 * .097, s.seed % 313 * .113], nseed = shared ? fseed : s.seed;
    const ns = (q, k) => fbm(q[0] * k + sv[0], q[1] * k + sv[1], q[2] * k + sv[2], nseed), nn = (x, y, z) => noise3(x + sv[0], y + sv[1], z + sv[2], nseed);
    if (shared) { sv[0] = fseed % 997 * .073; sv[1] = fseed % 491 * .097; sv[2] = fseed % 313 * .113; }
    const FP = options.footprint && options.footprint.pieces && options.footprint.pieces.length ? options.footprint : null;

    // ---------------------------------------------------------------- structure, read in the geology frame
    const BED_PATTERN = [.55, 1.65, .8, 1.35, .65], widths = BED_PATTERN.map((v) => mix(1, v, s.sequence));
    const foldStep = Math.max(s.foldScale / 12, s.width / 72, s.depth / 72);
    const foldFn = (v) => s.fold * s.foldScale * .23 * (Math.sin(TAU * v / s.foldScale) + .16 * Math.sin(2 * TAU * v / s.foldScale + .4));
    const foldAt = (x) => { const i = Math.floor(x / foldStep), a = i * foldStep; return mix(foldFn(a), foldFn(a + foldStep), x / foldStep - i); };
    const fnG = [Math.cos(s.faultAngle * RAD), 0, Math.sin(s.faultAngle * RAD)], faultK = s.faultPosition * .5 * span;
    const cnG = [-Math.sin(s.coverDip * RAD), Math.cos(s.coverDip * RAD), 0], coverK = s.height * (1 - s.cover) * Math.cos(s.coverDip * RAD);
    const isCover = (q) => s.bedding > .4 && s.cover > 0 && dot(q, cnG) >= coverK - 1e-6;
    const strikeDir = [Math.cos(s.strike * RAD), 0, Math.sin(s.strike * RAD)];
    const rawBed = (q) => { const d = s.dip * RAD, h = q[0] * strikeDir[0] + q[2] * strikeDir[2], off = dot(q, fnG) >= faultK ? s.faultThrow : 0; return (q[1] - foldAt(h) - off) * Math.cos(d) + h * Math.sin(d); };
    const seqPhase = (b) => { const qq = b / s.spacing, cy = Math.floor(qq / 5), x = qq - cy * 5; let a = 0; for (let i = 0; i < 5; i++) { if (x < a + widths[i] || i === 4) return cy * 5 + i + (x - a) / widths[i]; a += widths[i]; } return qq; };
    const bedCoord = (q) => (s.bedding <= .4 ? q[1] : isCover(q) ? (dot(q, cnG) - coverK) / s.coverSpacing * s.spacing : seqPhase(rawBed(q)) * s.spacing);
    const bedBoundaries = (lo, hi) => { const out = []; for (let c = Math.floor(lo / s.spacing / 5) - 1; c <= Math.ceil(hi / s.spacing / 5) + 1; c++) { let v = c * 5; for (let i = 0; i < 5; i++) { const k = v * s.spacing; if (k > lo + 1e-6 && k < hi - 1e-6) out.push({ k, id: i }); v += widths[i]; } } return out; };

    // ---------------------------------------------------------------- the footprint (a polygon's convex pieces)
    const fpRings = FP ? FP.rings : null, fpDist = FP ? (x, z) => { const d = nearestOnRings(x, z, fpRings)[0]; return pointInRings(x, z, fpRings) ? d : -d; } : null;
    function footprintCells(w, h, d) {
      const cells = [];
      for (const ring of FP.pieces) {
        let poly = boxPoly(w, h * 1.5, d); poly = cut(poly, [0, -1, 0], .10); poly = cut(poly, [0, 1, 0], h); const inner = [];
        for (let i = 0, n = ring.length; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 1e-9) continue; const nx = dz / l, nz = -dx / l, k = nx * a[0] + nz * a[1];
          poly = cut(poly, [nx, 0, nz], k); const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (nearestOnRings(mx, mz, fpRings)[0] > 1e-4 * Math.max(1, l)) inner.push([nx, nz, k]); }
        if (poly.length) { poly.inner = inner; cells.push(poly); }
      }
      return cells;
    }
    // A face lying in an internal plane of its cell is a seam between pieces: never drawn.
    const onInner = (face, inner) => { if (!inner || !inner.length) return false; for (const [nx, nz, k] of inner) { let all = true; for (const p of face) if (Math.abs(nx * p[0] + nz * p[2] - k) > 1e-5) { all = false; break; } if (all) return true; } return false; };

    // ---------------------------------------------------------------- tessellating a cell
    const E = Math.max(.06, Math.max(s.width, s.depth, s.height * 2) / (s.quality * 2.2));
    function meshPoly(t, poly, res, small = false, folded = false, options = null) {
      if (!poly.length) return; const V = polyVerts(poly), c = centroid(V); let radius = 0; for (const p of V) radius = Math.max(radius, len(sub(p, c)));
      const inner = poly.inner, dipR = s.dip * RAD, stR = s.strike * RAD, bnG = [Math.sin(dipR) * Math.cos(stR), Math.cos(dipR), Math.sin(dipR) * Math.sin(stR)], alongG = [-Math.sin(stR), 0, Math.cos(stR)], acrossG = [Math.cos(stR), 0, Math.sin(stR)], bnL = dirL(bnG);
      const smoothK = options && options.smooth != null ? options.smooth : 1, roundK = Math.min(.23, radius * .10) * s.roundness * (options ? 0 : 1), Ncap = Math.max(2, Math.min(14, Math.round(res / 4 * (small ? .45 : 1))));
      for (let face of poly) {
        if (options && options.skip && options.skip(face)) continue; if (onInner(face, inner)) continue;
        const m = face.length; let nx = 0, ny = 0, nz = 0; for (let i = 0; i < m; i++) { const a = face[i], b = face[(i + 1) % m]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
        let n = [nx, ny, nz]; const nl = len(n); if (nl < 1e-9) continue; n = [nx / nl, ny / nl, nz / nl]; const fc = centroid(face);
        if (dot(n, sub(fc, c)) < 0) { face = face.slice().reverse(); n = mul(n, -1); }
        const en = face.map((p, i) => norm(cross(n, sub(face[(i + 1) % m], p)))), amp = Math.min(small ? .15 : .85, radius * .14) * s.roughness * smoothK, bottom = n[1] < -.9 && fc[1] < 0;
        const fadeLen = Math.max(.025, Math.min(.45, radius * .12)); let Rf = 0; for (const p of face) Rf = Math.max(Rf, len(sub(p, fc))); const N = clamp(Math.ceil(Rf / E), 1, Ncap);
        const deform = (px, py, pz) => {
          let edge = Infinity; for (let i = 0; i < m; i++) { const a = face[i], e = en[i], v = (px - a[0]) * e[0] + (py - a[1]) * e[1] + (pz - a[2]) * e[2]; if (v < edge) edge = v; } edge = Math.max(0, edge);
          let pin = 1; if (inner && inner.length) for (const [ix, iz, k] of inner) pin = Math.min(pin, smooth(0, fadeLen * 1.5, Math.abs(ix * px + iz * pz - k)));
          const fade = smooth(0, fadeLen, edge), q = geo(px, py, pz); let ox = px, oy = py, oz = pz;
          if (!bottom && amp > 0) { const bump = amp * fade * ((ns(q, small ? 4 : .65) - .48) * 2.4 + .5 * (ns(q, small ? 13 : 4.7) - .48)); ox += n[0] * bump; oy += n[1] * bump; oz += n[2] * bump; }
          if (roundK > 0) { const dx = c[0] - ox, dy = c[1] - oy, dz = c[2] - oz, l = Math.hypot(dx, dy, dz) || 1, r = roundK * pin; ox += dx / l * r; oy += dy / l * r; oz += dz / l * r; }
          if (folded) { const g2 = geo(ox, oy, oz), warp = s.fold * s.foldScale * .23 * Math.sin(TAU * dot(g2, alongG) / s.foldScale + .5 * Math.sin(dot(g2, acrossG) * .7)) * smooth(-.10, .8, oy) * pin; ox -= bnL[0] * warp; oy -= bnL[1] * warp; oz -= bnL[2] * warp; }
          return [ox, oy, oz];
        };
        const put = (x, y, z) => { const d = deform(x, y, z), id = t.p.length / 3, g = geo(d[0], d[1], d[2]); t.p.push(d[0], d[1], d[2]); t.n.push(0, 0, 0); t.g.push(g[0], g[1], g[2]); return id; };
        if (N === 1 && m <= 6) { // a small face: its own corners, no centre (half the triangles of a fan)
          const base = t.p.length / 3, start = t.i.length, ids = face.map((a) => put(a[0], a[1], a[2])); for (let k = 1; k + 1 < m; k++) t.i.push(ids[0], ids[k], ids[k + 1]); faceNormals(t, base, start, n); continue; }
        const base = t.p.length / 3, start = t.i.length, centre = put(fc[0], fc[1], fc[2]), spoke = face.map((a) => { const out = [centre]; for (let k = 1; k <= N; k++) out.push(put(fc[0] + (a[0] - fc[0]) * k / N, fc[1] + (a[1] - fc[1]) * k / N, fc[2] + (a[2] - fc[2]) * k / N)); return out; });
        for (let i = 0; i < m; i++) { const a = face[i], b = face[(i + 1) % m], A = spoke[i], Bs = spoke[(i + 1) % m], rows = [];
          for (let j = 0; j <= N; j++) { rows[j] = []; for (let k = 0; k <= N - j; k++) rows[j][k] = k === 0 ? A[j] : j === 0 ? Bs[k] : put(fc[0] + (a[0] - fc[0]) * j / N + (b[0] - fc[0]) * k / N, fc[1] + (a[1] - fc[1]) * j / N + (b[1] - fc[1]) * k / N, fc[2] + (a[2] - fc[2]) * j / N + (b[2] - fc[2]) * k / N); }
          for (let j = 0; j < N; j++) for (let k = 0; k < N - j; k++) { t.i.push(rows[j][k], rows[j + 1][k], rows[j][k + 1]); if (k < N - j - 1) t.i.push(rows[j + 1][k], rows[j + 1][k + 1], rows[j][k + 1]); } }
        faceNormals(t, base, start, n);
      }
    }
    // ---------------------------------------------------------------- joints: per asset, or a lattice shared through the frame
    const jointRng = shared ? frng : null;
    function jointSet(angOff, tiltBase, tiltSpread, setId, rng) { const a = s.jointAngle * RAD + angOff, r = (jointRng || rng)(); return norm(setId === 0 ? [Math.cos(a), tiltBase + (r - .5) * tiltSpread, Math.sin(a)] : [-Math.sin(a), tiltBase + (r - .5) * tiltSpread, Math.cos(a)]); }
    function jointPositions(cells, nG, count, setId, rng) {
      let lo = Infinity, hi = -Infinity; for (const c of cells) { const e = extentG(c, nG); lo = Math.min(lo, e[0]); hi = Math.max(hi, e[1]); } const out = []; if (!(hi > lo)) return out;
      if (shared && F.lattice) { const sp = Math.max(.8, F.lattice[setId] || F.lattice[0]); for (let m = Math.ceil(lo / sp) - 1; m <= Math.floor(hi / sp) + 1; m++) out.push((m + (hash3(m, setId, 17, fseed) - .5) * .48) * sp); }
      else for (let i = 1; i < count; i++) out.push(mix(lo, hi, (i + (rng() - .5) * .48) / count));
      return out;
    }
    const splitG = (cells, nG, positionsG, gap) => { const nL = dirL(nG), o = dot(nG, B); return splitCells(cells, nL, positionsG.map((k) => k - o), gap); };

    function parentMass(w, h, d, rng, form) {
      let poly = boxPoly(w, h * 1.5, d); poly = cut(poly, [0, -1, 0], .10); poly = cut(poly, [0, 1, 0], h); const sides = form === 'erratic' ? 12 : 10;
      for (let i = 0; i < sides; i++) { const a = i * TAU / sides, xx = Math.cos(a), zz = Math.sin(a), n = [xx / (w * .5), 0, zz / (d * .5)]; poly = cut(poly, n, 1 + (rng() - .5) * .15 * s.roughness);
        const slope = form === 'cliff' ? (zz > .25 ? .10 : .58) : form === 'erratic' ? mix(.38, .82, s.roundness) : .32 + (rng() * .26); poly = cut(poly, [n[0] * slope, 1 / h, n[2] * slope], 1.02 + (rng() - .5) * .20 * s.roughness);
        if (form === 'erratic') poly = cut(poly, [n[0] * .42, -1 / h, n[2] * .42], .34); }
      return poly;
    }
    function structuralMesh(t, rng, w, h, d, N, r) {
      if (s.bedding > .4) return stratigraphicMesh(t, rng, w, h, d, N, r);
      const form = FP ? 'outcrop' : s.form, start = FP ? footprintCells(w, h, d) : [parentMass(w, h, d, rng, form)], n1 = jointSet(0, .08, .22, 0, rng), n2 = jointSet(.20, -.12, .25, 1, rng);
      const nx = form === 'erratic' ? Math.max(1, Math.round(Math.sqrt(N))) : Math.max(1, Math.round(Math.sqrt(N * w / d))), nz = Math.max(1, Math.round(N / nx)), gap = s.fracture * (.05 + Math.min(w, d, FP ? 30 : 1e9) * .015);
      let cells = splitG(start, n1, jointPositions(start, n1, nx, 0, rng), gap); cells = splitG(cells, n2, jointPositions(start, n2, nz, 1, rng), gap * .85);
      if (form !== 'erratic' && s.fracture > .15) cells = splitCells(cells, norm([-.14, .98, .12]), [h * .36, h * .70], gap * .52);
      let kept = 0;
      for (let cell of cells) {
        const c = centroid(polyVerts(cell)), [lo, hi] = extent(cell, [0, 1, 0]), top = c[1] > h * .36;
        if (top && form !== 'erratic' && rng() < s.erosion * .48 && lo > h * .3) continue;
        const erode = (rng() - .5) * s.roughness * h * .32; if (top && erode < 0) cell = cut(cell, [.025, 1, -.035], hi + erode);
        if (!FP && form !== 'erratic' && cell.length && lo > h * .26) { const radial = norm([c[0] / w, 0, c[2] / d]); if (len(radial) > .1) { const [a, b] = extent(cell, radial), retreat = Math.min((b - a) * .43, (.25 + rng() * .75) * s.erosion * Math.min(w, d) * .18); cell = cut(cell, radial, b - retreat); } }
        if (cell.length) { meshPoly(t, cell, r); kept++; }
      }
      return kept;
    }
    // Fold strips, fault blocks, beds and younger cover: every plane is a plane of the geology frame.
    function stratigraphicMesh(t, rng, w, h, d, N, r) {
      const start = FP ? footprintCells(w, h, d) : [parentMass(w, h, d, rng, s.form)], n1 = jointSet(0, .07, 0, 0, rng), n2 = jointSet(.2, -.1, 0, 1, rng);
      const nx = Math.max(1, Math.round(Math.sqrt(N * w / d))), nz = Math.max(1, Math.round(N / nx)), gap = s.fracture * (.025 + Math.min(w, d, FP ? 30 : 1e9) * .009);
      let cells = splitG(start, n1, jointPositions(start, n1, nx, 0, rng), gap); cells = splitG(cells, n2, jointPositions(start, n2, nz, 1, rng), gap * .8);
      const activeFault = Math.abs(s.faultThrow) > .001, dRad = s.dip * RAD, axisG = strikeDir, axisL = dirL(axisG), oA = dot(axisG, B); let kept = 0, packages = 0, units = 0; const older = [], younger = [];
      const [cnL, ckL] = planeL(cnG, coverK);
      for (const cell of cells) { if (s.cover > 0) { const old = cut(cell, cnL, ckL - .018), young = cut(cell, mul(cnL, -1), -ckL - .018); if (old.length) older.push(old); if (young.length) younger.push(young); } else older.push(cell); }
      let olderF = older; if (activeFault) { const fgap = Math.max(.035, gap * .75), [fL, fk] = planeL(fnG, faultK); olderF = older.flatMap((cell) => [cut(cell, fL, fk - fgap * .5), cut(cell, mul(fL, -1), -fk - fgap * .5)].filter((q) => q.length)); }
      for (const cell of olderF) {
        const [lo, hi] = extentG(cell, axisG), first = Math.floor(lo / foldStep), last = Math.ceil(hi / foldStep), cc = centroid(polyVerts(cell)), offset = activeFault && dot(geo(...cc), fnG) > faultK ? s.faultThrow : 0;
        for (let j = first; j < last; j++) {
          const a0 = j * foldStep, a1 = (j + 1) * foldStep, strip = cut(cut(cell, axisL, a1 - oA), mul(axisL, -1), -(a0 - oA)); if (!strip.length) continue;
          const f0 = foldAt(a0), f1 = foldAt(a1), slope = (f1 - f0) / foldStep, intercept = f0 - slope * a0, co = Math.cos(dRad), si = Math.sin(dRad), bnG = add([0, co, 0], mul(axisG, si - co * slope)), bnL = dirL(bnG), oB = dot(bnG, B), shift = (intercept + offset) * co;
          const [bl0, bh0] = extent(strip, bnL), bl = bl0 + oB, bh = bh0 + oB, cuts = bedBoundaries(bl - shift, bh - shift), stride = Math.max(1, Math.ceil(cuts.length / 20)), boundaries = cuts.filter((v, i) => i % stride === 0), pieces = []; let st = bl - 1;
          for (const v of [...boundaries, { k: bh - shift + 1, id: 0 }]) { const end = v.k + shift, weak = [1, .15, .65, .28, .9][v.id], seam = Math.min(s.spacing * .035, .065) * s.bedding * s.erosion * weak; const q = cut(cut(strip, bnL, end - seam - oB), mul(bnL, -1), -(st - oB) - seam); if (q.length) pieces.push(q); st = end; }
          const opts = { smooth: .40, skip: (face) => [a0, a1].some((k) => face.every((p) => Math.abs(dot(p, axisL) + oA - k) < 1e-5)) };
          for (const q of pieces) { meshPoly(t, q, Math.max(8, Math.min(20, r * .60)), false, false, opts); kept++; } packages += pieces.length;
        }
      }
      for (const cell of younger) { const [lo, hi] = extentG(cell, cnG), bc = []; for (let k = coverK + s.coverSpacing; k < hi; k += s.coverSpacing) if (k > lo) bc.push(k); const pieces = splitG([cell], cnG, bc, .025 * s.erosion); for (const q of pieces) { meshPoly(t, q, Math.max(12, r * .7), false, false, { smooth: .48 }); kept++; units++; } }
      geology = { foldSegments: Math.ceil(w / foldStep), olderPieces: packages, coverPieces: units, faultThrow: s.faultThrow }; return kept;
    }
    // A roche moutonnée: a closed polar mesh with a low stoss side and a steep, plucked lee. Ice flow is a geology-frame azimuth.
    function glacialMesh(t, rng, w, h, d, r) {
      const a = s.glacialAzimuth * RAD, axis = dirL([Math.sin(a), 0, Math.cos(a)]), side = [-axis[2], 0, axis[0]], Nn = Math.max(36, r * 2), M = Math.max(14, r), base = t.p.length / 3, k = s.processPower;
      const point = (f, ang) => { const l = Math.cos(ang) * f, b = Math.sin(ang) * f, lee = smooth(.05, .92, l), shape = Math.pow(Math.max(0, 1 - f * f), mix(.82, .34, lee * k)), crown = shape * (.78 + .22 * smooth(-.65, .38, l)), stp = Math.floor((l + 1) * 8) / 8;
        const pluck = s.plucking * k * lee * smooth(.20, .82, f) * (.4 + .6 * ns([stp * 7, 0, b * 4], 1.2)), yy = h * crown * (1 - .30 * pluck) + h * .06 * (ns([l * 3, 0, b * 4], 1) - .5) * shape;
        const stri = .018 * s.retreat * k * Math.sin(b * d * TAU / .42 + ns([l, 0, b], 2) * 2) * shape, xx = l * w * .5 - pluck * s.retreat * .55, zz = b * d * .5; return add(add(mul(axis, xx), mul(side, zz)), [0, Math.max(0, yy + stri), 0]); };
      const putv = (p) => { const g = geo(p[0], p[1], p[2]); t.p.push(p[0], p[1], p[2]); t.n.push(0, 0, 0); t.g.push(g[0], g[1], g[2]); };
      putv(point(0, 0)); for (let j = 1; j <= M; j++) for (let i = 0; i < Nn; i++) putv(point(j / M, i * TAU / Nn));
      const ix = (j, i) => base + 1 + (j - 1) * Nn + ((i % Nn) + Nn) % Nn; for (let i = 0; i < Nn; i++) t.i.push(base, ix(1, i + 1), ix(1, i));
      for (let j = 1; j < M; j++) for (let i = 0; i < Nn; i++) { const aa = ix(j, i), bb = ix(j, i + 1), cc = ix(j + 1, i), ee = ix(j + 1, i + 1); t.i.push(aa, bb, cc, bb, ee, cc); }
      const bot = t.p.length / 3; putv([0, -.03, 0]); for (let i = 0; i < Nn; i++) t.i.push(bot, ix(M, i), ix(M, i + 1)); return 1;
    }
    // Near-hexagonal jittered cooling cells, bounded by perpendicular bisector planes; in a footprint, the lattice is the frame's.
    function columnMesh(t, rng, w, h, d, r) {
      const pitch = Math.max(s.columnWidth, Math.sqrt(w * d / 600)), row = pitch * Math.sqrt(3) / 2, pts = [], tilt = Math.tan(s.columnTilt * RAD); let cells = 0, segments = 0;
      if (FP) { // the lattice in the frame: the same columns either side of a tile seam
        const corners = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => geo(x, 0, z)), gx = corners.map((q) => q[0]), gz = corners.map((q) => q[2]), inv = (gxv, gzv) => { const X = gxv - B[0], Z = gzv - B[2]; return [cd * X + sd * Z, -sd * X + cd * Z]; };
        for (let j = Math.floor(Math.min(...gz) / row) - 1; j <= Math.ceil(Math.max(...gz) / row) + 1; j++) for (let i = Math.floor(Math.min(...gx) / pitch) - 1; i <= Math.ceil(Math.max(...gx) / pitch) + 1; i++) {
          const X = (i + (j & 1) * .5) * pitch + (hash3(i, j, 1, fseed) - .5) * pitch * s.columnJitter, Z = j * row + (hash3(i, j, 2, fseed) - .5) * pitch * s.columnJitter; pts.push(inv(X, Z)); } }
      else for (let j = -Math.ceil(d / row / 2) - 2; j <= Math.ceil(d / row / 2) + 2; j++) for (let i = -Math.ceil(w / pitch / 2) - 2; i <= Math.ceil(w / pitch / 2) + 2; i++) pts.push([(i + (j & 1) * .5) * pitch + (rng() - .5) * pitch * s.columnJitter, j * row + (rng() - .5) * pitch * s.columnJitter]);
      const inset = Math.max(.6, h * .2), tiltL = dirL([1, 0, 0]);
      for (const p of pts) {
        const [x, z] = p; let profile;
        if (FP) { const dist = fpDist(x, z); if (dist < pitch * .35) continue; profile = smooth(0, inset * 2, dist) * (.82 + .18 * ns(geo(x, 0, z), .37)); }
        else { if (Math.abs(x) > w * .49 || Math.abs(z) > d * .49) continue; profile = Math.pow(Math.max(0, 1 - (x / (w * .59)) ** 2), .48) * (.78 + .22 * ns(geo(x, 0, z), .37)); }
        const face = FP ? 0 : smooth(-d * .48, d * .4, z), height = h * profile * (.94 - .31 * face * s.processPower + .15 * hash3(Math.round(x * 97), Math.round(z * 97), 3, nseed) * s.processPower); if (height < .4) continue;
        const gap = pitch * (.008 + .032 * s.fracture); let poly = boxPoly(pitch * 1.5, height * .5, pitch * 1.5).map((f) => f.map((v) => add(v, [x, height * .5, z])));
        for (const q of pts) { const dx = q[0] - x, dz = q[1] - z, dist = Math.hypot(dx, dz); if (dist < 1e-5 || dist > pitch * 2.3) continue; const n = [dx / dist, 0, dz / dist], k = (x + dx * .5) * n[0] + (z + dz * .5) * n[2] - gap * .5; poly = cut(poly, n, k); if (!poly.length) break; }
        if (!poly.length) continue; const cuts = []; for (let j = 1; j <= s.columnBreaks; j++) cuts.push(height * (j + (hash3(Math.round(x * 31), j, Math.round(z * 31), nseed) - .5) * .35) / (s.columnBreaks + 1));
        const pieces = splitCells([poly], [0, 1, 0], cuts, Math.min(.075, gap * .55));
        for (const piece of pieces) { const warped = piece.map((f) => f.map((v) => [v[0] + tilt * v[1] * tiltL[0], v[1], v[2] + tilt * v[1] * tiltL[2]])); meshPoly(t, warped, Math.max(8, Math.min(32, r * .55)), false, false, { smooth: .35 }); segments++; }
        cells++;
      }
      geology = { coolingColumns: cells, columnSegments: segments, effectiveColumnSpacing: pitch }; return segments;
    }
    // Metre-scale geomorphic change, continuous across shared vertices: recession of weak beds, karst grooves, exfoliation sheets.
    function geomorphicPoint(p, w, h, d) {
      const [x, y, z] = p, k = s.processPower, rt = s.retreat * k, up = smooth(.12, Math.max(.5, h * .25), y), u = x / (w * .5), v = z / (d * .5), edge = smooth(.25, .92, Math.hypot(u, v)), top = smooth(.30, .95, y / h), q = p.slice(), g = geo(x, y, z); if (k <= 0) return q;
      if ((s.process === 0 || s.process === 5) && !FP) { const axis = s.strike * RAD, dir = dirL([-Math.sin(axis), 0, Math.cos(axis)]), sideS = dot(p, dir) >= 0 ? 1 : -1, rad = Math.abs(dot(p, dir)) / (Math.abs(dir[0]) * w * .5 + Math.abs(dir[2]) * d * .5);
        const phase = s.bedding > .4 ? bedCoord(g) / s.spacing : g[1] / Math.max(.8, s.spacing), weak = .5 + .5 * Math.cos(phase * TAU), unit = [.95, .12, .63, .25, .82][((Math.floor(phase) % 5) + 5) % 5], loss = (.2 + .8 * weak) * unit, irregular = .45 + .55 * ns(g, .25);
        let recession = rt * up * smooth(.28, .96, rad) * (loss * .78 + irregular * .34); if (s.process === 5) recession += rt * .48 * up * edge * smooth(.42, .73, ns([g[0] * .9, g[1] * .65, g[2] * .9], .95)); q[0] -= dir[0] * sideS * recession; q[2] -= dir[2] * sideS * recession; }
      if (s.process === 1) { const a = s.solutionScale, warp = (ns(g, .6) - .5) * .65, gr1 = 1 - smooth(.025, .20, Math.abs(fract(g[0] / a + warp + .5) - .5)), gr2 = 1 - smooth(.025, .16, Math.abs(fract(g[2] / (a * 1.45) - warp + .5) - .5)), pits = 1 - smooth(.19, .43, ns([g[0], 0, g[2]], .52));
        q[1] -= Math.min(Math.max(0, y) * .72, rt * up * (.60 * Math.max(gr1, gr2) + .82 * pits) * (.4 + .6 * top)); if (!FP) { q[0] *= 1 - .11 * k * edge * up * gr2; q[2] *= 1 - .11 * k * edge * up * gr1; } }
      if (s.process === 2 && !FP) { const rr = Math.sqrt(u * u + v * v), dome = Math.sqrt(Math.max(.03, 1 - Math.min(.97, rr * rr * .80))), sheet = .5 + .5 * Math.cos(TAU * (y / Math.max(.8, h * .22) + rr * .8)); q[1] = y * (1 - k * .48 * (1 - dome)); q[0] *= 1 - k * .18 * top * rr; q[2] *= 1 - k * .18 * top * rr; q[1] -= Math.min(y * .45, rt * .24 * up * sheet * edge); }
      return q;
    }
    function applyGeomorphology(t, w, h, d) { if (s.process === 3 || s.process === 4) return; for (let i = 0; i < t.p.length; i += 3) { const p = geomorphicPoint([t.p[i], t.p[i + 1], t.p[i + 2]], w, h, d); t.p[i] = p[0]; t.p[i + 1] = p[1]; t.p[i + 2] = p[2]; } }

    // ---------------------------------------------------------------- the ground under it
    const terrainSize = () => Math.max(s.width, s.depth) * s.terrainExtent * .5;
    function terrainY(x, z) {
      if (externalTerrain) return externalTerrain(x, z); if (!s.terrain) return -.11; const bur = s.height * s.burial, relief = s.terrainRelief, base = bur - .12 + s.terrainSlope * x;
      const edge = smooth(.25, 1.05, Math.hypot(x / (s.width * .68), z / (s.depth * .8))), n = (nn(x * .045, 11, z * .045) - .5) * 1.25 + (nn(x * .15, 4, z * .15) - .5) * .35;
      const back = s.form === 'cliff' ? smooth(s.depth * .20, s.depth * .78, -z) * (1 - smooth(s.width * .48, s.width * .72, Math.abs(x))) : 0;
      return base + relief * n * (.3 + .7 * edge) + back * Math.max(0, s.height - bur - relief * .7) * .86;
    }
    function makeTerrain() {
      const N = s.terrain ? 100 : 1, R = s.terrain ? terrainSize() : 250, t = { p: [], n: [], g: [], i: [] }, eps = Math.max(.1, R / N * .35);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = mix(-R, R, i / N), z = mix(-R, R, j / N), y = terrainY(x, z), n = norm([terrainY(x - eps, z) - terrainY(x + eps, z), 2 * eps, terrainY(x, z - eps) - terrainY(x, z + eps)]), g = geo(x, y, z); t.p.push(x, y, z); t.n.push(...n); t.g.push(...g); }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d2 = c + 1; t.i.push(a, c, b, b, c, d2); }
      return t;
    }
    // ---------------------------------------------------------------- talus: prototypes and instances
    function talusInstances(rng, w, h, d, r) {
      const protos = [], K = 6; for (let k = 0; k < K; k++) { const m = { p: [], n: [], g: [], i: [] }, aspect = [.62 + rng() * .3, .72 + rng() * .35]; meshPoly(m, parentMass(1, aspect[0], aspect[1], rng, 'erratic'), Math.max(8, r * .5), true, false, { smooth: .45 }); m.size = [1, aspect[0], aspect[1]]; protos.push(m); }
      const inst = [], count = Math.round(s.talus * (FP ? Math.min(400, 60 + 2.2 * Math.sqrt(Math.abs(ringArea(FP.rings[0])))) : s.form === 'cliff' ? 135 : 80)), az = s.glacialAzimuth * RAD, gAz = dirL([Math.sin(az), 0, Math.cos(az)]);
      const perim = FP ? fpRings.flatMap((ring) => ring.map((a, i) => { const b = ring[(i + 1) % ring.length]; return { a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) }; })) : null, total = perim ? perim.reduce((t2, e) => t2 + e.l, 0) : 0;
      for (let i = 0; i < count; i++) {
        const k = .009 + Math.pow(rng(), 3) * .075, ww = Math.max(.12, Math.min(w, d, FP ? 40 : 1e9) * k * 1.6), run = Math.pow(rng(), 1.65) * s.talusRunout, ang = s.form === 'cliff' ? mix(.25, Math.PI - .25, rng()) : rng() * TAU; let x, z;
        if (FP) { let pick = rng() * total, e = perim[0]; for (const q of perim) { pick -= q.l; e = q; if (pick <= 0) break; } const tt = rng(), px = e.a[0] + (e.b[0] - e.a[0]) * tt, pz = e.a[1] + (e.b[1] - e.a[1]) * tt, l = e.l || 1, ox = (e.b[1] - e.a[1]) / l, oz = -(e.b[0] - e.a[0]) / l, out = (.3 + run * 1.4) * Math.min(h, 12) * .45;
          x = px + ox * out; z = pz + oz * out; }
        else { x = Math.cos(ang) * w * (.40 + run * .32); z = Math.sin(ang) * d * (.42 + run * .75); if (s.process === 3) { const lx = (.43 + run * .29) * w, lz = (rng() - .5) * d * .9; x = gAz[0] * lx - gAz[2] * lz; z = gAz[2] * lx + gAz[0] * lz; } }
        const size = ww * (.70 + run * .9), proto = Math.floor(rng() * K) % K, P = protos[proto], sy = size * (.28 + rng() * .56) / P.size[1], sz = size * (.65 + rng() * .65) / P.size[2], yaw = rng() * TAU;
        const y0 = terrainY(x, z), e = Math.max(.25, size * .5), nrm = norm([terrainY(x - e, z) - terrainY(x + e, z), 2 * e, terrainY(x, z - e) - terrainY(x, z + e)]), tiltA = Math.min(Math.acos(clamp(nrm[1], -1, 1)), 35 * RAD), ax = norm([nrm[2], 0, -nrm[0]]);
        const qy = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], qt = len([nrm[2], 0, -nrm[0]]) > 1e-6 ? [ax[0] * Math.sin(tiltA / 2), 0, ax[2] * Math.sin(tiltA / 2), Math.cos(tiltA / 2)] : [0, 0, 0, 1], q = qmul(qt, qy);
        inst.push(x, y0 + .03 - sy * P.size[1] * .2, z, q[0], q[1], q[2], q[3], size, sy, sz, proto, 0);
      }
      return { protos, inst };
    }

    // ---------------------------------------------------------------- build
    const t = { p: [], n: [], g: [], i: [] }, rng = randGen(s.seed), { width: w, height: h, depth: d } = s, r = Math.round(s.quality);
    const cells = s.process === 4 ? columnMesh(t, rng, w, h, d, r) : s.process === 3 && !FP && s.form !== 'cliff' ? glacialMesh(t, rng, w, h, d, r) : structuralMesh(t, rng, w, h, d, Math.round(s.blocks), r);
    applyGeomorphology(t, w, h, d);
    const groundC = externalTerrain ? externalTerrain(0, 0) : h * s.burial;
    if (FP) { // the shoulder battered by the distance to the real boundary, and nothing outside it
      const inset = s.form === 'cliff' ? Math.max(.5, h * .15) : Math.max(1, h * .55);
      for (let i = 0; i < t.p.length; i += 3) { let x = t.p[i], z = t.p[i + 2]; const g = [t.g[i], t.g[i + 1], t.g[i + 2]], [dist, bx, bz] = nearestOnRings(x, z, fpRings), inside = pointInRings(x, z, fpRings);
        if (!inside) { x = bx; z = bz; t.p[i] = x; t.p[i + 2] = z; } const sd2 = inside ? dist : 0, top = groundC + sd2 * h / (inset * (.75 + .5 * ns(g, .05))); if (t.p[i + 1] > top) t.p[i + 1] = top; }
    }
    const conform = externalTerrain ? (FP ? Math.max(s.conform, .85) : s.conform) : 0;
    if (externalTerrain) { // the mass sheared to the ground: the base always, the top as much as `conform` says
      for (let i = 0; i < t.p.length; i += 3) { const x = t.p[i], y = t.p[i + 1], z = t.p[i + 2], wgt = mix(conform, 1, 1 - smooth(0, Math.max(h * .45, 1), y + .1)); t.p[i + 1] = y + wgt * (externalTerrain(x, z) - groundC); } }
    recalcNormals(t);
    const talus = s.talus > 0 ? talusInstances(rng, w, h, d, r) : { protos: [], inst: [] };
    const rock = pack(t, 'rock'), ground = options.includeTerrain === true ? pack(makeTerrain(), 'terrain') : null, parts = [rock, ...(ground ? [ground] : [])].filter((m) => m.i.length);
    const T = { protos: talus.protos.map((m) => { recalcNormals(m); const pm = pack(m, 'talus'); pm.size = m.size; return pm; }), inst: new Float32Array(talus.inst), stride: 12 };
    for (const m of parts.concat(T.protos)) validateMesh(m);
    const asset = { version: VERSION, engine: ENGINE, settings: s, origin: [...origin], heading, frame: { origin: [...fo], heading: fh }, parts, talus: T, footprint: FP ? { pieces: FP.pieces.length } : null, stats: { cells, geology, conform, triangles: parts.reduce((a, m) => a + m.i.length / 3, 0), talus: T.inst.length / 12 } };
    asset.bounds = boundsOf(asset); return asset;

    function pack(m, kind) {
      const p = Float32Array.from(m.p), nrm = Float32Array.from(m.n), g = Float32Array.from(m.g), i = Uint32Array.from(m.i), c = new Uint8Array(p.length / 3 * 4);
      for (let j = 0, v = 0; j < p.length; j += 3, v += 4) { const col = kind === 'terrain' ? terrainColor([g[j], g[j + 1], g[j + 2]], [nrm[j], nrm[j + 1], nrm[j + 2]]) : cpuColor([g[j], g[j + 1], g[j + 2]], [nrm[j], nrm[j + 1], nrm[j + 2]]); c[v] = col[0]; c[v + 1] = col[1]; c[v + 2] = col[2]; c[v + 3] = 255; }
      return { kind, p, n: nrm, g, c, i };
    }
    function blend(a, b, t2) { return [mix(a[0], b[0], t2), mix(a[1], b[1], t2), mix(a[2], b[2], t2)]; }
    function cpuColor(q, n) {
      const R = ROCKS[s.rock], lo = ns(q, .42), med = ns(q, 2.4), fine = ns(q, 19 / s.grain), b = bedCoord(q) / s.spacing, w2 = ns(q, 1.5), layer = .5 + .5 * Math.sin(b * TAU + w2 * .35), lam = .5 + .5 * Math.sin(b * 25.132 + w2 * 1.3), seam = Math.pow(1 - Math.abs(Math.sin(b * Math.PI)), 18);
      let col = blend(R.a, R.b, smooth(.22, .77, med) * .63);
      if (R.mode === 1) col = blend(col, blend(R.c, R.b, layer * .72 + lam * .23), s.bedding * .60 * s.contrast);
      if (R.mode === 2) col = blend(col, blend(R.c, R.b, smooth(.32, .64, layer * .76 + lam * .24)), s.bedding * .86 * s.contrast);
      if (R.mode === 0) col = blend(col, fine < .34 ? R.c : fine > .58 ? R.b : R.a, .4 * s.contrast);
      if (R.mode === 4 || R.mode === 3) { const v = ns(q, 2.4 / s.grain); col = blend(col, R.mode === 3 ? R.c : blend(R.c, R.b, fract(v * 9.3)), smooth(.58, .73, v) * s.inclusions * .85); }
      if (s.bedding > .4) { const k = ((Math.floor(b) % 5) + 5) % 5, tints = [blend(R.a, R.c, .60), blend(R.a, R.b, .85), blend(R.a, R.c, .22), blend(R.a, R.b, .48), blend(R.a, R.c, .78)]; col = blend(col, isCover(q) ? blend([.58, .49, .37], [.73, .65, .50], layer) : tints[k], .68 * s.bedding * s.contrast); }
      const a = s.jointAngle * RAD, j1 = (q[0] * Math.cos(a) + q[2] * Math.sin(a)) / s.jointSpacing + .15 * (ns(q, .8) - .5), j2 = (-q[0] * Math.sin(a) + q[2] * Math.cos(a)) / (s.jointSpacing * 1.23) + .16 * (ns(q, .9) - .5);
      const crack = Math.max(1 - smooth(.006, .025, Math.abs(fract(j1 + .5) - .5)), .78 * (1 - smooth(.005, .020, Math.abs(fract(j2 + .5) - .5)))) * s.fracture; col = blend(col, mul(R.c, .47), Math.max(crack, seam * s.bedding * (.25 + .45 * s.erosion)) * .8);
      const vn = norm([.85, .27, .38]), vp = dot(q, vn) / Math.max(.25, s.jointSpacing * .67) + .19 * (ns(q, .8) - .45) + .055 * Math.sin(q[1] * 2.2), vein = (1 - smooth(.01, .041, Math.abs(fract(vp + .5) - .5))) * s.veins * smooth(.24, .65, lo); col = blend(col, R.vein, vein * .89);
      const weather = s.weather * smooth(.22, .68, lo * .6 + med * .4); col = blend(col, blend([col[0] * 1.12, col[1] * 1.04, col[2] * .92], [.51, .49, .43], .28), weather * .74);
      const rust = smooth(.48, .74, fbm(q[0] * 3.5 + sv[0] + 23, q[1] * .37 + sv[1] + 23, q[2] * 3.5 + sv[2] + 23, nseed)) * s.stain * (.4 + .6 * (1 - Math.abs(n[1]))); col = blend(col, [.53, .29, .13], rust * .63);
      const lich = smooth(.54, .67, ns(q, 1.2) * .58 + ns(q, 6.3) * .42) * s.lichen * (.52 + .48 * Math.max(n[1], 0)) * (.75 + .25 * weather); col = blend(col, blend([.31, .36, .23], [.65, .65, .42], fine), lich * .85);
      if (s.process === 3) { const ga = s.glacialAzimuth * RAD, perp = -q[0] * Math.cos(ga) + q[2] * Math.sin(ga), line = 1 - smooth(.025, .12, Math.abs(fract(perp / .28 + (ns(q, .8) - .5) * .19 + .5) - .5)); col = blend(col, mul(col, .58), line * Math.max(0, n[1]) * s.processPower * .55); }
      return [0, 1, 2].map((k) => Math.round(clamp(col[k], 0, 1) ** 2.2 * 255));
    }
    function terrainColor(q, n) { const v = nn(q[0] * .5, 1, q[2] * .5), gg = smooth(.22, .75, v) * s.soilCover; return blend([.42, .35, .25], [.30, .37, .19], gg).map((x) => Math.round(clamp(x * (.85 + .3 * v), 0, 1) ** 2.2 * 255)); }
  }
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qrot = (q, v) => { const x = q[0], y = q[1], z = q[2], w = q[3], ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
  /* Smooth normals over one tessellated face (its vertices are its own: the hard edges between faces stay hard). */
  function faceNormals(t, base, start, fallback) {
    const P = t.p, Nn = t.n, I = t.i;
    for (let j = start; j < I.length; j += 3) { const a = I[j] * 3, b = I[j + 1] * 3, c = I[j + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) { Nn[o] += nx; Nn[o + 1] += ny; Nn[o + 2] += nz; } }
    for (let v = base * 3; v < P.length; v += 3) { const l = Math.hypot(Nn[v], Nn[v + 1], Nn[v + 2]); if (l > 1e-12) { Nn[v] /= l; Nn[v + 1] /= l; Nn[v + 2] /= l; } else { Nn[v] = fallback[0]; Nn[v + 1] = fallback[1]; Nn[v + 2] = fallback[2]; } }
  }
  function recalcNormals(t) {
    const P = t.p, Nn = t.n, I = t.i; for (let k = 0; k < Nn.length; k++) Nn[k] = 0;
    for (let j = 0; j < I.length; j += 3) { const a = I[j] * 3, b = I[j + 1] * 3, c = I[j + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) { Nn[o] += nx; Nn[o + 1] += ny; Nn[o + 2] += nz; } }
    for (let v = 0; v < Nn.length; v += 3) { const l = Math.hypot(Nn[v], Nn[v + 1], Nn[v + 2]); if (l > 1e-12) { Nn[v] /= l; Nn[v + 1] /= l; Nn[v + 2] /= l; } else { Nn[v] = 0; Nn[v + 1] = 1; Nn[v + 2] = 0; } }
  }
  /** The asset's box and bounding sphere in its own coordinates, talus included. */
  function boundsOf(a) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], grow = (x, y, z) => { if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z; if (x > hi[0]) hi[0] = x; if (y > hi[1]) hi[1] = y; if (z > hi[2]) hi[2] = z; };
    for (const m of a.parts) if (m.kind !== 'terrain') for (let i = 0; i < m.p.length; i += 3) grow(m.p[i], m.p[i + 1], m.p[i + 2]);
    const T = a.talus; if (T) for (let i = 0; i < T.inst.length; i += T.stride) { const r = Math.max(T.inst[i + 7], T.inst[i + 8], T.inst[i + 9]); grow(T.inst[i] - r, T.inst[i + 1] - r, T.inst[i + 2] - r); grow(T.inst[i] + r, T.inst[i + 1] + r, T.inst[i + 2] + r); }
    if (!Number.isFinite(lo[0])) { lo.fill(0); hi.fill(0); } const center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]; return { min: lo, max: hi, center, radius: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 };
  }
  function validateMesh(m) {
    if (m.p.length % 3 || m.n.length !== m.p.length || (m.g && m.g.length !== m.p.length) || m.c.length !== m.p.length / 3 * 4 || m.i.length % 3) throw new Error('Invalid mesh attributes');
    for (let k = 0; k < m.p.length; k++) if (!Number.isFinite(m.p[k])) throw new Error('Non-finite position'); for (let k = 0; k < m.n.length; k++) if (!Number.isFinite(m.n[k])) throw new Error('Non-finite normal');
    const nv = m.p.length / 3; for (let k = 0; k < m.i.length; k++) if (m.i[k] >= nv) throw new Error('Invalid index'); return true;
  }

  /* ================================================================================================ levels of detail */
  /** Vertex clustering that keeps sharp normal breaks: vertices merge only within one cell AND one normal bucket. */
  function simplify(m, cell) {
    if (!(cell > 0)) return m; const nv = m.p.length / 3, map = new Map(), remap = new Uint32Array(nv), acc = [], counts = [], G = !!m.g;
    for (let i = 0; i < nv; i++) { const j = i * 3, key = Math.floor(m.p[j] / cell) + ',' + Math.floor(m.p[j + 1] / cell) + ',' + Math.floor(m.p[j + 2] / cell) + ',' + Math.round(m.n[j] * 2) + ',' + Math.round(m.n[j + 1] * 2) + ',' + Math.round(m.n[j + 2] * 2);
      let q = map.get(key); if (q === undefined) { q = counts.length; map.set(key, q); counts.push(0); acc.push(new Float64Array(13)); } remap[i] = q; counts[q]++; const A = acc[q];
      for (let a = 0; a < 3; a++) { A[a] += m.p[j + a]; A[3 + a] += m.n[j + a]; if (G) A[6 + a] += m.g[j + a]; } for (let a = 0; a < 4; a++) A[9 + a] += m.c[i * 4 + a]; }
    const tri = [], seen = new Set();
    for (let j = 0; j < m.i.length; j += 3) { const a = remap[m.i[j]], b = remap[m.i[j + 1]], c = remap[m.i[j + 2]]; if (a === b || b === c || a === c) continue; const k = a < b ? (b < c ? a + ',' + b + ',' + c : a < c ? a + ',' + c + ',' + b : c + ',' + a + ',' + b) : (a < c ? b + ',' + a + ',' + c : b < c ? b + ',' + c + ',' + a : c + ',' + b + ',' + a);
      if (seen.has(k)) continue; seen.add(k); const P = (q) => { const A = acc[q], n = counts[q]; return [A[0] / n, A[1] / n, A[2] / n]; }, pa = P(a); if (len(cross(sub(P(b), pa), sub(P(c), pa))) < 1e-9) continue; tri.push(a, b, c); }
    if (!tri.length) return m; const used = new Map(), pp = [], nn = [], gg = [], cc = [], ii = [];
    for (const old of tri) { let q = used.get(old); if (q === undefined) { q = used.size; used.set(old, q); const A = acc[old], n = counts[old], nr = norm([A[3], A[4], A[5]]); pp.push(A[0] / n, A[1] / n, A[2] / n); nn.push(...nr); if (G) gg.push(A[6] / n, A[7] / n, A[8] / n); cc.push(Math.round(A[9] / n), Math.round(A[10] / n), Math.round(A[11] / n), Math.round(A[12] / n)); } ii.push(q); }
    const out = { kind: m.kind, p: Float32Array.from(pp), n: Float32Array.from(nn), c: Uint8Array.from(cc), i: Uint32Array.from(ii) }; if (G) out.g = Float32Array.from(gg); if (m.size) out.size = m.size; return out;
  }
  /** Three levels: LOD0 as generated, LOD1 and LOD2 clustered (cells `cell` and 3.5 × `cell`, `cell` the bounding radius / 70); the talus prototypes likewise, and
   *  at LOD2 only its larger blocks. Distances default to the asset's bounding radius. */
  function makeLODs(asset, options = {}) {
    const R = asset.bounds ? asset.bounds.radius : asset.settings.width / 2, cell = options.cell ?? Math.max(.15, R / 70); if (!Number.isFinite(cell) || cell <= 0) throw new Error('Invalid LOD cell');
    const distances = options.distances || [0, Math.max(30, R * 3), Math.max(100, R * 8)];
    if (distances.length !== 3 || distances[0] !== 0 || !distances.every(Number.isFinite) || distances[1] <= 0 || distances[2] <= distances[1]) throw new Error('Invalid LOD distances');
    return [0, 1, 2].map((level) => {
      const f = level === 0 ? 0 : level === 1 ? cell : cell * 3.5, parts = asset.parts.map((m) => (level === 0 ? m : simplify(m, f))); parts.forEach(validateMesh);
      const T = asset.talus || { protos: [], inst: new Float32Array(0), stride: 12 }, protos = T.protos.map((m) => (level === 0 ? m : simplify(m, level === 1 ? .12 : .3))); let inst = T.inst;
      if (level === 2 && inst.length) { const keep = []; const minSize = Math.max(.35, cell * 2); for (let i = 0; i < inst.length; i += T.stride) if (inst[i + 7] >= minSize) for (let k = 0; k < T.stride; k++) keep.push(inst[i + k]); inst = Float32Array.from(keep); }
      const talus = { protos, inst, stride: T.stride }, tri = parts.reduce((a, m) => a + m.i.length / 3, 0) + countTalus(talus);
      return { ...asset, parts, talus, level, minDistance: distances[level], stats: { ...asset.stats, triangles: tri } };
    });
  }
  function countTalus(T) { let n = 0; for (let i = 0; i < T.inst.length; i += T.stride) { const P = T.protos[T.inst[i + 10]]; if (P) n += P.i.length / 3; } return n; }
  /** The level for a distance, with 12% hysteresis about the change-over so a level does not flicker. */
  function selectLOD(distance, lods, previous = -1, hysteresis = .12) {
    let k = 0; for (let j = 1; j < lods.length; j++) if (distance >= lods[j].minDistance) k = j;
    if (previous >= 0 && previous < lods.length) { if (k > previous && distance < lods[k].minDistance * (1 + hysteresis)) return previous; if (k < previous && distance > lods[previous].minDistance * (1 - hysteresis)) return previous; }
    return k;
  }
  /** The talus instances as one mesh in the asset's coordinates (for a file, or where instancing is not wanted). */
  function bakeTalus(asset) {
    const T = asset.talus; if (!T || !T.inst.length) return null; const p = [], n = [], g = [], c = [], ix = [], F = asset.frame, fh = F ? F.heading : asset.heading, dh = asset.heading - fh, cd = Math.cos(dh), sd = Math.sin(dh);
    const cg = Math.cos(fh), sg = Math.sin(fh), fo = F ? F.origin : asset.origin, WX = asset.origin[0] - fo[0], WZ = asset.origin[2] - fo[2], B = [cg * WX + sg * WZ, asset.origin[1] - fo[1], -sg * WX + cg * WZ];
    for (let i = 0; i < T.inst.length; i += T.stride) { const P = T.protos[T.inst[i + 10]]; if (!P) continue; const q = [T.inst[i + 3], T.inst[i + 4], T.inst[i + 5], T.inst[i + 6]], sc = [T.inst[i + 7], T.inst[i + 8], T.inst[i + 9]], o = [T.inst[i], T.inst[i + 1], T.inst[i + 2]], base = p.length / 3;
      for (let v = 0; v < P.p.length; v += 3) { const w = qrot(q, [P.p[v] * sc[0], P.p[v + 1] * sc[1], P.p[v + 2] * sc[2]]), nr = norm(qrot(q, [P.n[v] / sc[0], P.n[v + 1] / sc[1], P.n[v + 2] / sc[2]])), x = w[0] + o[0], y = w[1] + o[1], z = w[2] + o[2];
        p.push(x, y, z); n.push(...nr); g.push(cd * x - sd * z + B[0], y + B[1], sd * x + cd * z + B[2]); c.push(P.c[v / 3 * 4], P.c[v / 3 * 4 + 1], P.c[v / 3 * 4 + 2], 255); }
      for (const k of P.i) ix.push(base + k); }
    const m = { kind: 'talus', p: Float32Array.from(p), n: Float32Array.from(n), g: Float32Array.from(g), c: Uint8Array.from(c), i: Uint32Array.from(ix) }; validateMesh(m); return m;
  }

  /* ================================================================================================ map authoring */
  /* Features in LOCAL X/Z metres (NOT longitude/latitude: geology.js projects them). properties: { preset, settings, heading,
   * anchor ('world' — strike is a compass azimuth and the geology runs across every piece; 'rock' — it turns with the rock),
   * tile (largest tile side, m), seed }. A Point is one specimen; a LineString exposures along it, ≤ 160 m a piece; a Polygon its
   * exact footprint, in tiles. Every exposure of one feature shares one geology frame. */
  const MAX_EXPOSURES = 128, WORLD_HEADING = -Math.PI / 2;
  function planFeature(feature, options = {}) {
    const g = feature.geometry || feature, props = feature.properties || {}, preset = props.preset || options.preset || 'granite', base = recipe(preset, props.settings || {}), id = String(feature.id ?? 'feature'), sample = options.sampleTerrain || heightSampler(options.heightfield) || (() => 0), out = [];
    const anchor = props.anchor || (g.type === 'Point' ? 'rock' : 'world'), seedOf = (j) => (base.seed + j * 9973) % 100000000, lattice = (wd) => { const sp = Math.max(1.5, Math.sqrt(wd / Math.max(1, base.blocks))); return [sp, sp * 1.12]; };
    const push = (x, z, heading, overrides, j, extra) => { const y = sample(x, z), settings = { ...base, ...overrides, seed: seedOf(j) }; out.push({ id: id + ':' + j, feature: id, preset, settings, origin: [x, y - settings.height * settings.burial, z], heading, ...extra }); if (out.length > MAX_EXPOSURES) throw new Error('Maximum ' + MAX_EXPOSURES + ' exposures per feature: subdivide it'); };
    const ptsOf = (c) => { if (!Array.isArray(c) || !c.length || c.some((p) => !Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) throw new Error('Invalid feature coordinates'); return c; };
    if (g.type === 'Point') { const p = ptsOf([g.coordinates])[0], heading = Number(props.heading || 0); push(p[0], p[1], heading, {}, 0, { frame: anchor === 'world' ? { origin: [p[0], sample(p[0], p[1]) - base.height * base.burial, p[1]], heading: WORLD_HEADING, seed: base.seed } : null }); return out; }
    if (g.type === 'LineString') {
      const pts = ptsOf(g.coordinates), maxChunk = clamp(Number(props.tile) || 160, 20, 220); let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (total < 2) throw new Error('The line is too short');
      const mid = pts[Math.floor(pts.length / 2)], frame = anchor === 'world' ? { origin: [mid[0], sample(mid[0], mid[1]) - base.height * base.burial, mid[1]], heading: WORLD_HEADING, seed: base.seed, lattice: lattice(base.width * base.depth), span: Math.max(total, base.depth) } : null; let j = 0;
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 2) continue; const count = Math.ceil(l / maxChunk);
        for (let k = 0; k < count; k++) { const t = (k + .5) / count; push(a[0] + dx * t, a[1] + dz * t, Math.atan2(dz, dx), { width: Math.min(220, l / count * 1.08) }, j++, { frame }); } }
      return out;
    }
    if (g.type === 'Polygon') {
      const rings = (g.coordinates || []).map((r) => cleanRing(ptsOf(r))).filter((r) => r.length >= 3); if (!rings.length) throw new Error('The polygon has no ring');
      rings.forEach((r, i) => { if ((ringArea(r) > 0) !== (i === 0)) r.reverse(); }); const area = Math.abs(ringArea(rings[0])) - rings.slice(1).reduce((s2, r) => s2 + Math.abs(ringArea(r)), 0); if (area < 1) throw new Error('The polygon is too small');
      // The orientation of least area over the hull's edges (rotating calipers, brute force): the tiles fit it snugly.
      const hull = convexHull(rings[0]); let best = Infinity, heading = 0; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length], h0 = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(h0), s2 = Math.sin(h0); let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (const p of hull) { const u = p[0] * c + p[1] * s2, v = -p[0] * s2 + p[1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const A = (u1 - u0) * (v1 - v0); if (A < best - 1e-9) { best = A; heading = h0; } }
      if (Number.isFinite(props.heading)) heading = props.heading; const c = Math.cos(heading), s2 = Math.sin(heading), ref = rings[0][0];
      const toUV = (p) => [(p[0] - ref[0]) * c + (p[1] - ref[1]) * s2, -(p[0] - ref[0]) * s2 + (p[1] - ref[1]) * c], toXZ = (u, v) => [ref[0] + u * c - v * s2, ref[1] + u * s2 + v * c];
      const uv = rings.map((r) => r.map(toUV)); uv.forEach((r, i) => { if ((ringArea(r) > 0) !== (i === 0)) r.reverse(); });
      const pieces = convexPieces(uv), all = uv.flat(), u0 = Math.min(...all.map((p) => p[0])), u1 = Math.max(...all.map((p) => p[0])), v0 = Math.min(...all.map((p) => p[1])), v1 = Math.max(...all.map((p) => p[1]));
      const T = clamp(Number(props.tile) || 120, 20, 220), nu = Math.max(1, Math.ceil((u1 - u0) / T)), nv = Math.max(1, Math.ceil((v1 - v0) / T)), tu = (u1 - u0) / nu, tv = (v1 - v0) / nv;
      let cx = 0, cz = 0; for (const p of rings[0]) { cx += p[0]; cz += p[1]; } cx /= rings[0].length; cz /= rings[0].length;
      const [fx, fz] = anchor === 'world' ? [cx, cz] : toXZ((u0 + u1) / 2, (v0 + v1) / 2);
      const frame = { origin: [fx, sample(fx, fz) - base.height * base.burial, fz], heading: anchor === 'world' ? WORLD_HEADING : heading, seed: base.seed, lattice: lattice(area), span: Math.hypot(u1 - u0, v1 - v0) };
      let j = 0;
      for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
        const x0 = u0 + a * tu, x1 = a === nu - 1 ? u1 : x0 + tu, z0 = v0 + b * tv, z1 = b === nv - 1 ? v1 : z0 + tv, tp = pieces.map((p) => clipRect(p, x0, z0, x1, z1)).filter(Boolean); if (!tp.length) continue;
        let pu0 = Infinity, pu1 = -Infinity, pv0 = Infinity, pv1 = -Infinity; for (const r of tp) for (const p of r) { pu0 = Math.min(pu0, p[0]); pu1 = Math.max(pu1, p[0]); pv0 = Math.min(pv0, p[1]); pv1 = Math.max(pv1, p[1]); }
        const mu = (pu0 + pu1) / 2, mv = (pv0 + pv1) / 2, [x, z] = toXZ(mu, mv), loc = (p) => [p[0] - mu, p[1] - mv];
        push(x, z, heading, { width: Math.max(2, pu1 - pu0), depth: Math.max(1, pv1 - pv0), form: base.form === 'erratic' ? 'outcrop' : base.form }, j++, { frame, footprint: { pieces: tp.map((r) => r.map(loc)), rings: uv.map((r) => r.map(loc)) } });
      }
      if (!out.length) throw new Error('The polygon produced no exposure');
      return out;
    }
    throw new Error('Unsupported feature geometry ' + g.type);
  }
  function convexHull(pts) { const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); } for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); } up.pop(); lo.pop(); return lo.concat(up); }
  /** Generate a planned exposure (one item of planFeature's list). */
  function generatePlanned(e, options = {}) {
    const sample = options.sampleTerrain || heightSampler(options.heightfield);
    const a = generate(e.settings, { preset: e.preset, origin: e.origin, heading: e.heading, frame: e.frame || null, footprint: e.footprint || null, sampleTerrain: sample, includeTerrain: false });
    a.id = e.id; a.feature = e.feature; a.preset = e.preset; return a;
  }
  /** Map features → exposures (the SDK's call: kept for its callers). */
  function authorFeatures(features, options = {}) { const assets = []; for (const f of features) for (const e of planFeature(f, options)) { assets.push(generatePlanned(e, options)); if (assets.length > MAX_EXPOSURES) throw new Error('Maximum ' + MAX_EXPOSURES + ' generated exposures per request'); } return assets; }

  /* ================================================================================================ glTF binary */
  /** A .glb of exposures: a node per exposure (its translation relative to referenceOrigin, its heading), a child per part, the
   *  talus baked in. `geo` ({ lon, lat, elevation, crs, note }) is written to the file's extras as its geographic anchor. */
  function encodeGLB(input, { referenceOrigin, geo } = {}) {
    const assets = Array.isArray(input) ? input : [input]; if (!assets.length) throw new Error('Empty scene'); const ref = referenceOrigin || assets[0].origin || [0, 0, 0];
    const views = [], accessors = [], meshes = [], nodes = [], chunks = []; let offset = 0;
    const put = (array, target, type, componentType, count, extra = {}) => { const a = new Uint8Array(array.buffer, array.byteOffset, array.byteLength), b = views.push({ buffer: 0, byteOffset: offset, byteLength: a.length, target }) - 1; chunks.push({ a, offset }); offset = (offset + a.length + 3) & ~3; return accessors.push({ bufferView: b, componentType, count, type, ...extra }) - 1; };
    const materials = [{ name: 'Lithos rock / linear vertex color', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: .88 }, doubleSided: false }, { name: 'Terrain', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }];
    for (const asset of assets) {
      const parent = nodes.length, h = asset.heading || 0; nodes.push({ name: asset.id || 'Lithos exposure', translation: asset.origin.map((v, i) => v - ref[i]), rotation: [0, -Math.sin(h / 2), 0, Math.cos(h / 2)], children: [], extras: { recipe: asset.settings, preset: asset.preset || null, level: asset.level ?? 0, frame: asset.frame || null } });
      const parts = asset.parts.slice(), baked = bakeTalus(asset); if (baked) parts.push(baked);
      for (const m of parts) { validateMesh(m); if (!m.i.length) continue; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], m.p[i]); hi[k] = Math.max(hi[k], m.p[i]); }
        const count = m.p.length / 3, attributes = { POSITION: put(m.p, 34962, 'VEC3', 5126, count, { min: lo, max: hi }), NORMAL: put(m.n, 34962, 'VEC3', 5126, count), COLOR_0: put(m.c, 34962, 'VEC4', 5121, count, { normalized: true }) }, indices = put(m.i, 34963, 'SCALAR', 5125, m.i.length);
        const mesh = meshes.push({ name: m.kind, primitives: [{ attributes, indices, material: m.kind === 'terrain' ? 1 : 0 }] }) - 1; nodes[parent].children.push(nodes.push({ name: m.kind, mesh }) - 1); }
    }
    const roots = nodes.map((n, i) => (n.children ? i : -1)).filter((i) => i >= 0);
    const model = { asset: { version: '2.0', generator: 'LITHOS ' + VERSION + ' (' + ENGINE + ')' }, scene: 0, scenes: [{ nodes: roots }], nodes, meshes, materials, buffers: [{ byteLength: offset }], bufferViews: views, accessors,
      extras: { referenceOrigin: ref, coordinateSystem: 'right-handed local X east / Y up / Z south, metres', geographicAnchor: geo || null, materialNote: 'Vertex colours only; the procedural PBR material is the renderer\'s' } };
    const j = new TextEncoder().encode(JSON.stringify(model)), jp = (j.length + 3) & ~3, buffer = new ArrayBuffer(28 + jp + offset), dv = new DataView(buffer), bytes = new Uint8Array(buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, buffer.byteLength, true); dv.setUint32(12, jp, true); dv.setUint32(16, 0x4e4f534a, true); bytes.fill(32, 20, 20 + jp); bytes.set(j, 20); dv.setUint32(20 + jp, offset, true); dv.setUint32(24 + jp, 0x004e4942, true);
    for (const { a, offset: o } of chunks) bytes.set(a, 28 + jp + o); return buffer;
  }

  return { VERSION, ENGINE, LITHOLOGIES, PROCESSES, FORMS, PRESETS, PRESET_INFO, BOULDERS, SPECS, DEFAULTS, SCENARIOS, MAX_EXPOSURES, WORLD_HEADING,
    recipe, heightSampler, generate, planFeature, generatePlanned, authorFeatures, makeLODs, selectLOD, simplify, bakeTalus, validateMesh, encodeGLB, boundsOf,
    hash3, noise3, fbm, randGen, ringArea, cleanRing, pointInRings, nearestOnRings, convexPieces, clipRect, convexHull, qrot, qmul };
});
