/* OZONE LANDSCAPE — the Asset Library (1.79): one catalogue of everything the three environments draw.
 *
 * Until now each kind of asset was listed where it was first needed: scanned models in library/index.json, tree, shrub and
 * fern species in veg/, plant communities in veg/ecology.js, stones in rockgen.js and lithos.js, structures in
 * structures/index.json, figures in figure.js, vehicles in planetdrive.js, skies in atmosphere.js. This file reads them all
 * into one list of entries of one shape, so they can be searched, filtered, favoured and looked at together, with no
 * project open — and adds the one kind of asset a user makes: a PLANT DEFINITION saved from the Vegetation Lab.
 *
 * It is a catalogue, not a new store: every entry still lives where it did, and the renderers read their own registries as
 * before. What the library owns is the user's definitions and favourites (localStorage: ozone.assetDefs, ozone.assetFavs).
 *
 * An entry:
 *   { id, name, latin, category, sub, type, lab, source, licence, url, triangles, far, height: [min, max] m, file, about, tags }
 *   type      'static' (an imported model) · 'procedural' (grown from a species preset) · 'parametric' (a shape with
 *             settings: stones, formations) · 'preset' (an environmental preset) · 'assemblage' (an ecological community)
 *             · 'definition' (a plant saved from a lab)
 *   lab       the lab that can edit it ('veglab'), when there is one — the Edit in Lab action
 *
 * The first part is a pure core (no DOM), tested in test/assetlib.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneAssets = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** The categories, in the order they are listed. One with nothing in it is not shown. */
  const CATEGORIES = [
    { id: 'trees', name: 'Trees', about: 'Conifers, deciduous trees, standing deadwood' },
    { id: 'shrubs', name: 'Shrubs', about: 'Heath species, woody shrubs, dwarf shrubs' },
    { id: 'herbs', name: 'Herbaceous vegetation', about: 'Ferns, grasses, sedges, forbs' },
    { id: 'bryophytes', name: 'Bryophytes and lichens', about: 'Mosses, hummocks, lichen mats' },
    { id: 'geology', name: 'Geological assets', about: 'Stones, boulders, outcrops, cliffs' },
    { id: 'aquatic', name: 'Aquatic assets', about: 'Emergent and submerged vegetation' },
    { id: 'infrastructure', name: 'Infrastructure', about: 'Built things at their real size' },
    { id: 'vehicles', name: 'Vehicles', about: 'Trucks, ATVs and other vehicles' },
    { id: 'characters', name: 'Characters and fauna', about: 'Animated characters and wildlife' },
    { id: 'materials', name: 'Ground materials', about: 'The photographs the terrain and the roads are surfaced with' },
    { id: 'environment', name: 'Environmental presets', about: 'Atmospheres, weather and lighting' },
    { id: 'assemblies', name: 'Landscape assemblies', about: 'Plant communities and other reusable combinations' },
  ];
  const TYPES = { static: 'Imported model', procedural: 'Procedural species', parametric: 'Parametric shape', preset: 'Preset', assemblage: 'Ecological assemblage', definition: 'Saved definition', material: 'Surface material' };
  /** Where a scanned model's role (library/index.json) is shelved. */
  const ROLE_CATEGORY = { sphagnum: 'bryophytes', moss: 'bryophytes', cladonia: 'bryophytes', rock: 'geology', fern: 'herbs', tallfern: 'herbs', grass: 'herbs', forb: 'herbs', sedge: 'herbs', tussock: 'herbs', cottongrass: 'herbs', rush: 'aquatic', cattail: 'aquatic', heath: 'shrubs', crowberry: 'shrubs' };
  const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
  const span = (v) => (Array.isArray(v) ? [v[0], v[1]] : typeof v === 'number' ? [v, v] : null);

  /**
   * Every asset as one list. `src` holds the registries as their modules export them; any may be missing:
   *   library (library/index.json), trees / shrubs / ferns (VegTrees.TREE_PRESETS, .SHRUB_PRESETS, VegFerns.FERN_PRESETS),
   *   communities (VegEcology.COMMUNITIES), rocks (OzoneRockGen.KINDS), formations / boulders (OzoneLithos.PRESETS, .BOULDERS),
   *   structures (structures/index.json), vehicles (OzonePlanetDrive.SPECS), figures (OzoneFigure.FIGURES),
   *   skies (OzoneAtmosphere.SKIES), definitions (the user's saved plants).
   */
  function catalogue(src) {
    const S = src || {}, out = [], add = (e) => out.push({ latin: '', sub: '', lab: null, source: 'OZONE', licence: '', url: '', triangles: null, far: false, height: null, file: '', about: '', tags: [], ...e });
    for (const m of (S.library && S.library.models) || []) add({ id: 'lib:' + m.id, name: m.name, category: ROLE_CATEGORY[m.role] || 'herbs', sub: cap(m.role), type: 'static', source: m.source || '', licence: m.licence || '', url: m.url || '', triangles: m.triangles || null, far: !!m.far, height: span(m.height || m.size), file: 'library/' + m.file, lodFiles: ['library/' + m.file].concat(m.far ? ['library/' + m.far] : []), variants: m.variants || '', tags: [...(m.tags || ['scanned']), m.role].filter(Boolean) });
    for (const [id, p] of Object.entries(S.trees || {})) { const m = (S.speciesMeta && S.speciesMeta(id)) || {}, world = !!m.source; // a registered species (veg/species-world.js) carries where it grows and whose recipe it was
      add({ id: 'tree:' + id, name: p.name, latin: p.latin || '', category: 'trees', sub: p.palm ? 'Palm' : cap(p.type), type: 'procedural', lab: 'veglab', species: id, kind: 'tree', tags: [p.type, p.palm ? 'palm' : '', 'procedural', ...(m.regions || '').split(' ')].filter(Boolean), ...(world ? { source: m.source, licence: 'MIT' } : {}),
        about: world ? 'Grown from a seed by the vegetation engine, from a recipe translated from ' + m.source + '. ' + [m.habitats, m.traits].filter(Boolean).join('; ') + '.' : 'Grown from a seed by the vegetation engine, at four growth stages and three levels of detail.' }); }
    for (const [id, p] of Object.entries(S.shrubs || {})) add({ id: 'shrub:' + id, name: p.name, latin: p.latin || '', category: 'shrubs', sub: cap(p.type), type: 'procedural', lab: 'veglab', species: id, kind: 'tree', tags: [p.type, 'procedural', 'shrub'].filter(Boolean), about: 'A woody shrub grown by the tree generator from its own preset.' });
    for (const [id, p] of Object.entries(S.gardens || {})) add({
      id: 'tree:' + id, name: p.name, latin: p.latin,
      category: p.garden === 'fruit' ? 'trees' : ['hedge', 'topiary', 'rose', 'standard', 'flowering'].includes(p.garden) ? 'shrubs' : 'herbs',
      sub: p.group === 'crop' ? 'Garden crop' : 'Ornamental',
      type: 'procedural', lab: 'veglab', species: id, kind: 'tree', tags: ['garden', p.group, 'procedural'], height: p.height.mature,
    });
    for (const [id, p] of Object.entries(S.ferns || {})) add({ id: 'fern:' + id, name: p.name, latin: p.latin || '', category: 'herbs', sub: 'Fern', type: 'procedural', lab: 'veglab', species: id, kind: 'fern', tags: ['fern', 'procedural'], about: 'Fronds grown from a seed, with fertile fronds and seasons.' });
    for (const [id, c] of Object.entries(S.communities || {})) { const sp = new Set(); for (const k of ['canopy', 'understorey', 'ground']) for (const s of Object.keys((c[k] && c[k].species) || {})) sp.add(s);
      add({ id: 'community:' + id, name: c.name, category: 'assemblies', sub: 'Plant community', type: 'assemblage', about: c.description || '', species: [...sp], tags: ['community', ...sp] }); }
    for (const id of Object.keys(S.rocks || {})) add({ id: 'rock:' + id, name: cap(id) + ' stone', category: 'geology', sub: 'Stone', type: 'parametric', tags: ['stone', 'procedural'], about: 'A stone shaped from a seed (rockgen.js): cut, chipped, rounded and weathered.' });
    for (const id of Array.isArray(S.formations) ? S.formations : Object.keys(S.formations || {})) add({ id: 'formation:' + id, name: cap(id) + ' formation', category: 'geology', sub: 'Formation', type: 'parametric', tags: ['outcrop', 'procedural'], about: 'A rock formation generated by the Lithos engine, placed and shaped in Studio’s Geology environment.' });
    for (const [id, b] of Object.entries(S.boulders || {})) add({ id: 'boulder:' + id, name: cap(id), category: 'geology', sub: 'Boulder', type: 'parametric', height: b.height ? [b.height, b.height] : null, tags: ['boulder', 'procedural'], about: `A Lithos boulder, about ${b.width} × ${b.depth} × ${b.height} m.` });
    for (const m of (S.structures && S.structures.models) || []) add({ id: 'structure:' + m.id, name: m.name, category: 'infrastructure', sub: m.group || 'Structure', type: 'static', source: m.source || '', licence: m.licence || '', url: m.url || '', triangles: m.lods && m.lods[0] ? m.lods[0].triangles : null, lods: (m.lods || []).map((l) => l.triangles), far: (m.lods || []).length > 1, height: m.height ? [m.height, m.height] : null, file: m.lods && m.lods[0] ? 'structures/' + m.lods[0].file : '', lodFiles: (m.lods || []).map((l) => 'structures/' + l.file), tags: ['structure'] });
    for (const [id, v] of Object.entries(S.vehicles || {})) add({ id: 'vehicle:' + id, name: v.name || cap(id), category: 'vehicles', sub: 'Vehicle', type: 'static', file: v.glb || '', tags: ['vehicle'], about: v.WB ? `Wheelbase ${v.WB} m, track ${v.TR} m.` : '' });
    for (const [id, f] of Object.entries(S.figures || {})) add({ id: 'figure:' + id, name: f.name || cap(id), category: 'characters', sub: f.glb ? 'Rigged character' : 'Built in code', type: 'static', height: f.height ? [f.height, f.height] : null, file: f.glb || '', tags: ['figure', ...Object.keys(f.clips || {})] });
    for (const s of S.skies || []) add({ id: 'sky:' + s.id, name: s.name, category: 'environment', sub: cap(s.group) + ' sky', type: 'preset', about: s.blurb || '', tags: ['sky', s.group].filter(Boolean) });
    for (const d of S.definitions || []) { const k = d.preset && d.preset.kind, shrub = !!(S.shrubs && d.preset && S.shrubs[d.preset.species]);
      add({ id: 'def:' + d.id, name: d.name, latin: d.latin || '', category: k === 'fern' ? 'herbs' : shrub ? 'shrubs' : 'trees', sub: 'Your definition', type: 'definition', lab: d.lab || 'veglab', source: 'Made in the Vegetation Lab', species: d.preset && d.preset.species, kind: k, def: d, triangles: d.preset && d.preset.triangles ? d.preset.triangles[0] : null, lods: (d.preset && d.preset.triangles) || null, far: true, height: d.preset && d.preset.heightM ? [d.preset.heightM, d.preset.heightM] : null, tags: ['definition', 'mine'], mine: true, updated: d.updated || d.created || 0 }); }
    // The user's own models (kept in this browser by the page: IndexedDB `ozone-assets`), each on the shelf it was given.
    for (const r of S.imported || []) { if (!r || !r.id) continue; const h = r.height > 0 ? [r.height, r.height] : null;
      add({ id: 'imp:' + r.id, name: r.name || 'Model', category: CATEGORIES.some((c) => c.id === r.category) ? r.category : guessCategory(r.name), sub: 'Your import', type: 'static', imported: r, mine: true, source: 'Imported in this browser', triangles: r.triangles || null, height: h, file: r.fileName || '', bytes: r.size || 0, tags: ['imported', 'mine'], updated: r.updated || r.added || 0, about: 'A .glb file you brought in. It is kept in this browser and can be placed in Studio from the Models list.' }); }
    for (const m of S.materials || []) add({ id: 'mat:' + m.file, name: m.name, category: 'materials', sub: m.group, type: 'material', source: m.source, licence: m.licence, url: m.url, file: 'textures/' + m.file + '.jpg', resolution: m.resolution, about: m.about, tags: ['material', m.group.split(' ')[0].toLowerCase(), m.generated ? 'generated' : 'photograph'] });
    // In the order of the shelves, the user's own first on each, then by name.
    const order = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i])); out.sort((a, b) => order[a.category] - order[b.category] || (!!b.mine) - (!!a.mine) || (a.type === 'static') - (b.type === 'static') || a.name.localeCompare(b.name));
    return out;
  }

  /** Entries that match: { q (words, all must be found), category, type, favourites (a Set of ids) with onlyFavourites,
   *  userTags ({ id: [tag] }: searched with the rest) with tag (one the entry must carry, its own or the user's), items (a Set of ids: a collection) }. */
  const NONE = [];
  function search(entries, f) {
    const F = f || {}, words = String(F.q || '').toLowerCase().split(/\s+/).filter(Boolean), favs = F.favourites || new Set();
    return entries.filter((e) => {
      if (F.category && e.category !== F.category) return false; if (F.type && e.type !== F.type) return false; if (F.onlyFavourites && !favs.has(e.id)) return false;
      const mine = (F.userTags && F.userTags[e.id]) || NONE; if (F.tag && !mine.includes(F.tag) && !(e.tags || NONE).includes(F.tag)) return false; if (F.items && !F.items.has(e.id)) return false;
      if (!words.length) return true; const hay = [e.name, e.latin, e.sub, e.source, e.about, TYPES[e.type], ...(e.tags || []), ...mine].join(' ').toLowerCase(); return words.every((w) => hay.includes(w));
    });
  }
  /** How many entries each category and type holds: { categories: { id: n }, types: { id: n } }. */
  function counts(entries) { const c = {}, t = {}; for (const e of entries) { c[e.category] = (c[e.category] || 0) + 1; t[e.type] = (t[e.type] || 0) + 1; } return { categories: c, types: t }; }
  /** A rough size on the graphics card for a mesh of so many triangles: positions, normals, texture and wind attributes
   * for three corners each (about 40 bytes a corner), unshared. An estimate to compare assets by, not a measurement. */
  const estimateBytes = (triangles) => (triangles ? Math.round(triangles * 3 * 40) : 0);
  const fmtBytes = (b) => (!b ? '' : b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
  const fmtHeight = (h) => (!h ? '' : h[0] === h[1] ? `${+h[0].toFixed(2)} m` : `${+h[0].toFixed(2)}–${+h[1].toFixed(2)} m`);

  /* The user's plant definitions: a list kept as JSON text by whoever calls (the page keeps it in localStorage). */
  const DEF_KIND = 'ozone-asset-definitions';
  function readDefs(text) { try { const a = JSON.parse(text || '[]'), list = Array.isArray(a) ? a : a && a.kind === DEF_KIND && Array.isArray(a.definitions) ? a.definitions : []; return list.filter((d) => d && d.id && d.name && d.preset && d.preset.species); } catch (e) { return []; } }
  /** Add a definition, or replace the one of `id`: → { list, def }. `now` and `rand` are passed in so this stays pure. */
  function putDef(list, d, id, now, rand) {
    const at = now || 0, i = id ? list.findIndex((x) => x.id === id) : -1;
    if (i >= 0) { const def = { ...list[i], ...d, id, created: list[i].created, updated: at }; return { list: list.map((x, k) => (k === i ? def : x)), def }; }
    const def = { lab: 'veglab', ...d, id: 'd' + at.toString(36) + Math.floor((rand == null ? 0.5 : rand) * 1e6).toString(36), created: at, updated: at }; return { list: [def, ...list], def };
  }
  /** A copy of a definition under a new name, to change without losing the first. */
  const duplicateDef = (list, id, now, rand) => { const d = list.find((x) => x.id === id); if (!d) return { list, def: null }; const { id: _i, created: _c, updated: _u, ...rest } = d; return putDef(list, { ...rest, name: d.name + ' copy', preset: JSON.parse(JSON.stringify(d.preset)) }, null, now, rand); };
  const removeDef = (list, id) => list.filter((x) => x.id !== id);
  /** The definitions as a file, and back: merged by id, the file's copy winning. */
  const packDefs = (list) => JSON.stringify({ kind: DEF_KIND, v: 1, definitions: list }, null, 2);
  function mergeDefs(list, text) { const inc = readDefs(text), ids = new Set(inc.map((d) => d.id)); return { list: [...inc, ...list.filter((d) => !ids.has(d.id))], added: inc.length }; }

  /* Saved definitions in the distribution (veg/engine.js `definitions`): a definition with `distribute` (0–1, the share of its
   * species it stands in for) is a VARIANT of that species wherever a community or a scatter grows it. → { species: [{ id,
   * name, share, params, form }] }, the shares of one species cut down together when they pass 1. */
  function variantsFor(list) {
    const out = {}; for (const d of list || []) { const p = d && d.preset, sh = +(d && d.distribute); if (!p || !p.species || !(sh > 0)) continue; (out[p.species] = out[p.species] || []).push({ id: d.id, name: d.name, share: Math.min(1, sh), params: JSON.parse(JSON.stringify(p.overrides || {})), form: p.form || undefined }); }
    for (const L of Object.values(out)) { const t = L.reduce((a, v) => a + v.share, 0); if (t > 1) for (const v of L) v.share /= t; }
    return out;
  }

  /* The user's imported models. The bytes are kept by the page (IndexedDB); this is the record beside them. */
  const SHELF_WORDS = [['trees', /\b(tree|pine|spruce|fir|oak|maple|birch|palm|snag|trunk)s?\b/], ['shrubs', /\b(shrub|bush|hedge|heath)(es|s)?\b/], ['herbs', /\b(fern|grass|flower|herb|sedge|plant|weed|reed)(es|s)?\b/], ['bryophytes', /\b(moss|lichen|sphagnum)(es|s)?\b/],
    ['geology', /\b(rock|stone|boulder|cliff|outcrop|pebble|cobble)s?\b/], ['aquatic', /\b(cattail|lily|rush|kelp|seaweed|water)(es|s)?\b/], ['vehicles', /\b(car|truck|pickup|atv|vehicle|jeep|tractor|boat|ship|canoe|kayak|plane|bike|bus|van|trailer|excavator)s?\b/],
    ['characters', /\b(man|woman|person|people|figure|character|human|deer|moose|bear|bird|fox|wolf|dog|cat|horse|animal|fish)s?\b/]];
  /** The shelf a model of this name most likely belongs on: by the words in it, else Infrastructure (built things). */
  function guessCategory(name) { const n = String(name || '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\d+/g, ' '); for (const [cat, re] of SHELF_WORDS) if (re.test(n)) return cat; return 'infrastructure'; }
  /** The record of a model brought in: { id, name, fileName, category, size, triangles, height, added, updated }. */
  function modelRecord(fileName, size, info, now, rand) {
    const name = String(fileName || 'model').replace(/\.glb$/i, '').slice(0, 80) || 'model', I = info || {};
    return { id: 'm' + (now || 0).toString(36) + Math.floor((rand == null ? 0.5 : rand) * 1e6).toString(36), name, fileName: String(fileName || name + '.glb'), category: guessCategory(name), size: size || 0, triangles: Math.round(I.triangles || 0), height: +(+I.height || 0).toFixed(3), added: now || 0, updated: now || 0 };
  }
  const editModel = (rec, patch, now) => { const out = { ...rec, updated: now || rec.updated }; if (patch && typeof patch.name === 'string' && patch.name.trim()) out.name = patch.name.trim().slice(0, 80); if (patch && CATEGORIES.some((c) => c.id === patch.category)) out.category = patch.category; return out; };
  const exportName = (rec) => (String(rec.name || 'model').replace(/[^\w-]+/g, '_') || 'model') + '.glb';

  /* The ground's and the roads' photographs (textures/; where each came from is textures/README.md). There was no list of
   * them as assets: the ground's are declared where they are loaded (app.js GROUND_LAYERS: key, file, label, use) and the
   * roads' in design-studios.js. This is that list, with each picture's origin: [file, name, use, Poly Haven asset, group].
   * test/assetlib.test.js holds it to the files in textures/, to GROUND_LAYERS and to the README. */
  const MATERIAL_FILES = [
    ['ground_litter', 'Forest litter', 'under tree canopy', 'forest_leaves_04', 'Ground surface'], ['ground_moss', 'Moss', 'forest floor patches, bog surface', 'forest_leaves_02', 'Ground surface'],
    ['ground_grass', 'Grass and open ground', 'open ground, fields, clearings', 'forrest_ground_01', 'Ground surface'], ['ground_rock', 'Rock and stony soil', 'steep ground, bare mineral soil', 'mossy_rock', 'Ground surface'],
    ['ground_mud', 'Mud and peat', 'wet ground, pools', 'mud_forest', 'Ground surface'], ['ground_needles', 'Needle litter', 'coniferous stands (spruce, fir, pine, hemlock, tamarack)', 'forrest_ground_03', 'Ground surface'],
    ['ground_gravel', 'Gravel', 'unpaved roads, shores and beaches', 'Gravel035', 'Ground surface'], ['ground_asphalt', 'Asphalt', 'paved roads', 'clean_asphalt', 'Ground surface'],
    ['ground_lawn', 'Lawn and field grass', 'agriculture, meadows, old fields, yards, corridors', 'leafy_grass', 'Ground surface'], ['ground_heath', 'Heath', 'blueberry barrens (tinted red-brown)', 'withered_grass', 'Ground surface'],
    ['ground_urban', 'Urban hardstanding', 'urban land, quarries, transport (with lawn patches)', 'ground_grey', 'Ground surface'], ['ground_sand', 'Beach sand', 'sand beaches, dunes; the bed of painted water', 'sand_03', 'Ground surface'],
    ['ground_cobble', 'Cobble and pebbles', 'cobble beaches, rock outcrops', 'dry_river_pebbles', 'Ground surface'], ['ground_burnt', 'Burnt ground', 'burnt forest: char and ash', 'burned_ground_01', 'Ground surface'],
    ['ground_lichen', 'Reindeer lichen (Cladonia)', 'lichen barrens and outcrops', '', 'Ground surface'], ['ground_rockface', 'Rock face', 'steep rock faces and cut banks, laid on the face from the side', 'rock_face_03', 'Ground surface'],
    ['road_asphalt', 'Road asphalt', 'paved road surface (Road Studio), laid along the road at 3 m', 'asphalt_02', 'Road surface'], ['road_chipseal', 'Chip seal', 'chip seal road surface, 2 m', 'gravel_stones', 'Road surface'],
    ['road_gravel', 'Road gravel', 'gravel road surface and shoulders, 2 m', 'gravel_road', 'Road surface'], ['road_dirt', 'Earth track', 'earth tracks, 2 m', 'dirt', 'Road surface'],
    ['road_concrete', 'Curb concrete', 'curb and gutter, 3 m', 'asphalt_06', 'Road surface'], ['road_sidewalk', 'Sidewalk', 'sidewalks, 2.5 m', 'concrete_floor_03', 'Road surface'],
  ];
  /** The surface materials as a registry: [{ file, name, group, about, source, licence, url, resolution, generated, key }].
   *  `layers`: the engine's own list (app.js GROUND_LAYERS) when the page has it — its names and uses are then the engine's. */
  function materials(layers) {
    const live = new Map((layers || []).map((l) => [l.file, l]));
    return MATERIAL_FILES.map(([file, name, use, asset, group]) => { const L = live.get(file);
      return { file, key: L ? L.key : file.replace(/^[a-z]+_/, ''), name: (L && L.label) || name, group, about: 'Used for: ' + ((L && L.use) || use) + '.', generated: !asset,
        source: asset ? (/^[A-Z]/.test(asset) ? 'ambientCG · ' : 'Poly Haven · ') + asset : 'OZONE (generated, not a photograph)', licence: asset ? 'CC0' : '', url: asset ? (/^[A-Z]/.test(asset) ? 'https://ambientcg.com/a/' : 'https://polyhaven.com/a/') + asset : '', resolution: [512, 512] }; });
  }

  /* Tags and collections of the user's own, on any asset. Tags: { assetId: [tag …] }. Collections: [{ id, name, items: [assetId] }].
   * Both are kept as JSON text by whoever calls (the page: localStorage ozone.assetTags, ozone.assetCollections). */
  const cleanTag = (t) => String(t == null ? '' : t).trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 32);
  function readTags(text) { try { const o = JSON.parse(text || '{}'), out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return {}; for (const [k, v] of Object.entries(o)) { if (!Array.isArray(v)) continue; const t = [...new Set(v.map(cleanTag).filter(Boolean))].slice(0, 24); if (t.length) out[k] = t; } return out; } catch (e) { return {}; } }
  /** Add tags to an asset (one, or several separated by commas): a new map. At most 24 an asset. */
  function addTag(map, id, tag) { if (!id) return map; let cur = (map[id] || []).slice(); for (const t of String(tag == null ? '' : tag).split(',').map(cleanTag)) if (t && !cur.includes(t) && cur.length < 24) cur.push(t); return cur.length === (map[id] || []).length ? map : { ...map, [id]: cur }; }
  function removeTag(map, id, tag) { const t = cleanTag(tag), cur = (map[id] || []).filter((x) => x !== t), out = { ...map }; if (cur.length) out[id] = cur; else delete out[id]; return out; }
  /** Every tag of the user's and how many assets carry it, the most used first: [[tag, n] …]. `ids`: count only these assets (a Set). */
  function tagCounts(map, ids) { const n = new Map(); for (const [id, tags] of Object.entries(map || {})) { if (ids && !ids.has(id)) continue; for (const t of tags) n.set(t, (n.get(t) || 0) + 1); } return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); }
  function readCollections(text) { try { const a = JSON.parse(text || '[]'); return (Array.isArray(a) ? a : []).filter((c) => c && c.id && typeof c.name === 'string' && c.name.trim()).map((c) => ({ id: String(c.id), name: c.name.trim().slice(0, 60), items: [...new Set((Array.isArray(c.items) ? c.items : []).filter((x) => typeof x === 'string'))], created: c.created || 0 })); } catch (e) { return []; } }
  /** A new collection, or the one of `id` renamed: → { list, collection } (collection null when the name is empty). */
  function putCollection(list, name, id, now, rand) {
    const nm = String(name == null ? '' : name).trim().slice(0, 60); if (!nm) return { list, collection: null }; const i = id ? list.findIndex((c) => c.id === id) : -1;
    if (i >= 0) { const collection = { ...list[i], name: nm }; return { list: list.map((c, k) => (k === i ? collection : c)), collection }; }
    const collection = { id: 'c' + (now || 0).toString(36) + Math.floor((rand == null ? 0.5 : rand) * 1e6).toString(36), name: nm, items: [], created: now || 0 }; return { list: [...list, collection], collection };
  }
  const removeCollection = (list, id) => list.filter((c) => c.id !== id);
  /** Put an asset in a collection, or take it out. */
  const toggleInCollection = (list, cid, assetId) => list.map((c) => (c.id !== cid ? c : { ...c, items: c.items.includes(assetId) ? c.items.filter((x) => x !== assetId) : [...c.items, assetId] }));
  const collectionsOf = (list, assetId) => list.filter((c) => c.items.includes(assetId)).map((c) => c.id);
  /** An asset is gone (a definition or a model deleted): its tags and its place in every collection go with it. → { tags, collections } */
  const forgetAsset = (map, list, assetId) => { const tags = { ...map }; delete tags[assetId]; return { tags, collections: list.map((c) => (c.items.includes(assetId) ? { ...c, items: c.items.filter((x) => x !== assetId) } : c)) }; };

  return { CATEGORIES, TYPES, ROLE_CATEGORY, catalogue, search, counts, estimateBytes, fmtBytes, fmtHeight, readDefs, putDef, duplicateDef, removeDef, packDefs, mergeDefs, DEF_KIND,
    variantsFor, guessCategory, modelRecord, editModel, exportName, MATERIAL_FILES, materials, cleanTag, readTags, addTag, removeTag, tagCounts, readCollections, putCollection, removeCollection, toggleInCollection, collectionsOf, forgetAsset };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneAssets && window.OzoneShell && OzoneShell.home) (function () {
  'use strict';
  const A = window.OzoneAssets, AV = window.OzoneAssetView || null, VL = window.OzoneVegLab || null, SH = window.OzoneShell, DEFS = 'ozone.assetDefs', FAVS = 'ozone.assetFavs', VIEW = 'ozone.assetView', TAGS = 'ozone.assetTags', COLLS = 'ozone.assetCollections';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const toast = (m) => (window.TerrainExplorer && TerrainExplorer.showToast ? TerrainExplorer.showToast(m) : console.log(m));
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c); return e; };
  const G = (name) => { try { return (0, eval)('typeof ' + name + " !== 'undefined' ? " + name + ' : undefined'); } catch (e) { return undefined; } }; // a script-level const of another file (treeAtlas)
  const GLYPH = {"trees": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3l5 7h-3l4 6H6l4-6H7z\"/><path d=\"M12 16v5\"/></svg>", "shrubs": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 19c-2-5 1-9 4-9 1-3 6-3 7 0 3 0 6 4 3 9z\"/><path d=\"M12 19v-5\"/></svg>", "herbs": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 21V8\"/><path d=\"M12 9c-3 0-5-2-6-5 3 0 5 2 6 5zM12 13c3 0 5-2 6-5-3 0-5 2-6 5zM12 17c-3 0-5-2-6-5 3 0 5 2 6 5z\"/></svg>", "bryophytes": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 18c2-5 5-7 9-7s7 2 9 7z\"/><path d=\"M8 13v-3M12 11V7M16 13v-3\"/></svg>", "geology": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 18l3-8 5-4 5 3 3 9z\"/><path d=\"M12 6l1 6-3 6M13 12l5 2\"/></svg>", "aquatic": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0\"/><path d=\"M9 14V6M12 14V4M15 14V8\"/></svg>", "infrastructure": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 21V9\"/><path d=\"M12 9l-6-4M12 9l7-2M12 9l-1 8\"/><path d=\"M9 21h6\"/></svg>", "vehicles": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 15v-3l3-5h9l4 5h2v3z\"/><circle cx=\"7.5\" cy=\"16\" r=\"2\"/><circle cx=\"17\" cy=\"16\" r=\"2\"/></svg>", "characters": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"5\" r=\"2\"/><path d=\"M12 7v7M8 10l4-1 4 1M12 14l-3 6M12 14l3 6\"/></svg>", "environment": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"8\" cy=\"9\" r=\"3\"/><path d=\"M7 18h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9 1\"/></svg>", "assemblies": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z\"/></svg>"};

  /* ------------------------------------------------------------------------------------ what the user owns */
  let defs = A.readDefs(lsGet(DEFS)), favs = new Set((() => { try { return JSON.parse(lsGet(FAVS) || '[]'); } catch (e) { return []; } })());
  let utags = A.readTags(lsGet(TAGS)), colls = A.readCollections(lsGet(COLLS));
  const keepDefs = () => { if (!lsSet(DEFS, JSON.stringify(defs))) toast('This browser’s storage is full: the definition was not kept'); window.dispatchEvent(new Event('ozone-assets')); };
  const keepUser = () => { if (!lsSet(TAGS, JSON.stringify(utags)) || !lsSet(COLLS, JSON.stringify(colls))) toast('This browser’s storage is full: the change was not kept'); };
  function saveDefinition(d, id) { const r = A.putDef(defs, d, id, Date.now(), Math.random()); defs = r.list; keepDefs(); if (!box.hidden) refresh(); return r.def; }
  function forget(assetId) { const r = A.forgetAsset(utags, colls, assetId); utags = r.tags; colls = r.collections; favs.delete(assetId); lsSet(FAVS, JSON.stringify([...favs])); keepUser(); }

  /* --------------------------------------------------------------------------- this browser's own asset store */
  /* IndexedDB `ozone-assets` (a database of its own: the projects' `ozone-projects` is not touched): `models` the records of
   * imported .glb files, `bytes` the files themselves by the record's id, `thumbs` the pictures made of assets, by key. */
  const DB = { p: null };
  function idb() {
    if (DB.p) return DB.p;
    DB.p = new Promise((ok) => { let r; try { r = indexedDB.open('ozone-assets', 1); } catch (e) { ok(null); return; } setTimeout(() => ok(null), 4000); // a store that never answers is a store that is not there
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('models')) d.createObjectStore('models', { keyPath: 'id' }); for (const s of ['bytes', 'thumbs']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
      r.onsuccess = () => { const d = r.result; d.onversionchange = () => { try { d.close(); } catch (e) { /* closed */ } DB.p = null; }; ok(d); }; r.onerror = () => ok(null); r.onblocked = () => ok(null); });
    return DB.p;
  }
  /** One request on one store: its result, or null when the store cannot be used (private windows, a full disk). */
  async function tx(store, mode, fn) { const d = await idb(); if (!d) return null; return new Promise((ok) => { try { const t = d.transaction(store, mode), rq = fn(t.objectStore(store)); t.oncomplete = () => ok(rq && rq.result !== undefined ? rq.result : true); t.onerror = t.onabort = () => ok(null); } catch (e) { ok(null); } }); }

  /* ------------------------------------------------------------------------------------- imported models */
  /* A .glb brought in (Studio's Models tab, or Import here) is kept: its record in `models`, its bytes in `bytes`. At the
   * start of a session each kept model is given to the engine again (TerrainExplorer.importGLB), so Studio's Models list
   * and asset browser offer it as they offer one imported this session. SESSION: the record's id → the engine's `glb:N`. */
  let models = [], modelsRead = null; const SESSION = new Map();
  const engine = () => (window.TerrainExplorer && typeof TerrainExplorer.importGLB === 'function' ? TerrainExplorer : null);
  const loadModels = () => (modelsRead = modelsRead || tx('models', 'readonly', (s) => s.getAll()).then((list) => { models = (Array.isArray(list) ? list : []).sort((a, b) => (a.added || 0) - (b.added || 0)); return models; }));
  /** Give the engine a model's bytes: → its engine record ({ id: 'glb:N', name, height, triangles }), the Models list left on what it showed. */
  async function toEngine(buf, name) { const T = engine(); if (!T) return null; const sel = document.getElementById('modelItem'), was = sel ? sel.value : ''; await T.importGLB(buf, name); const I = G('IMPORTED'), m = I && I[I.length - 1]; if (sel && was && sel.querySelector('[value="' + was.replace(/"/g, '') + '"]')) sel.value = was; return m || null; }
  async function registerModels() { await loadModels(); for (const r of models.slice()) { if (SESSION.has(r.id)) continue; try { const buf = await tx('bytes', 'readonly', (s) => s.get(r.id)); if (!(buf instanceof ArrayBuffer)) continue; const m = await toEngine(buf, r.name); if (m) SESSION.set(r.id, m.id); } catch (e) { console.warn('[assets] “' + r.name + '” could not be read again: ' + (e.message || e)); } await new Promise((ok) => setTimeout(ok, 30)); } }
  /** Keep a model the engine has read: `m` its engine record. → the stored record, or null when this browser would not keep it. */
  async function keepModel(fileName, buf, m) {
    const rec = A.modelRecord(fileName, buf.byteLength, m || {}, Date.now(), Math.random()); await loadModels();
    const ok = (await tx('bytes', 'readwrite', (s) => s.put(buf, rec.id))) != null && (await tx('models', 'readwrite', (s) => s.put(rec))) != null;
    if (!ok) { tx('bytes', 'readwrite', (s) => s.delete(rec.id)); toast(`“${rec.name}” is here for this session, but this browser would not keep it (its storage is full or closed)`); return null; }
    models.push(rec); if (m && m.id) SESSION.set(rec.id, m.id); window.dispatchEvent(new Event('ozone-assets')); if (!box.hidden) refresh(); return rec;
  }
  /** Bring a .glb file into the library (and the session's Models list). */
  async function importModel(file) {
    try { const buf = await file.arrayBuffer(); let m = null;
      if (engine()) m = await toEngine(buf, file.name.replace(/\.glb$/i, '')); else if (typeof window.parseGLB === 'function') { const f = await window.parseGLB(buf, file.name, { split: true, noTextures: true }); m = { triangles: f.parts.reduce((t, p) => t + p.idx.length / 3, 0) }; } else throw new Error('the model reader is not loaded');
      const rec = await keepModel(file.name, buf, m); if (rec) { F.sel = 'imp:' + rec.id; F.category = ''; F.type = ''; F.q = ''; if (!box.hidden) refresh(); toast(`“${rec.name}” imported and kept in the Asset Library`); } return rec;
    } catch (err) { toast('Model import failed: ' + (err.message || err)); return null; }
  }
  // Studio's own Import button (#glbFile, read by app.js): the file it takes is kept too, once the engine has read it.
  document.addEventListener('change', (ev) => { const t = ev.target; if (!t || t.id !== 'glbFile' || !t.files || !t.files[0]) return; const f = t.files[0], I = G('IMPORTED'), n0 = I ? I.length : -1; if (n0 < 0) return;
    f.arrayBuffer().then(async (buf) => { for (let k = 0; k < 80; k++) { const J = G('IMPORTED'), m = J && J[n0]; if (m) { const rec = await keepModel(f.name, buf, m); if (rec) toast(`“${rec.name}” is kept in the Asset Library`); return; } await new Promise((ok) => setTimeout(ok, 250)); } }).catch(() => { /* not kept: it stays a session import */ }); }, true);
  async function saveModel(rec) { models = models.map((r) => (r.id === rec.id ? rec : r)); await tx('models', 'readwrite', (s) => s.put(rec)); const sid = SESSION.get(rec.id), I = G('IMPORTED'), m = sid && I && I.find((q) => q.id === sid);
    if (m && m.name !== rec.name) { m.name = rec.name; const fill = G('fillModelList'), sel = document.getElementById('modelItem'), was = sel ? sel.value : ''; try { if (typeof fill === 'function') { fill(); if (sel && was) sel.value = was; } } catch (e) { /* the list keeps the old name until it is next filled */ } }
    window.dispatchEvent(new Event('ozone-assets')); }
  async function deleteModel(rec) { models = models.filter((r) => r.id !== rec.id); await tx('models', 'readwrite', (s) => s.delete(rec.id)); await tx('bytes', 'readwrite', (s) => s.delete(rec.id)); forget('imp:' + rec.id); window.dispatchEvent(new Event('ozone-assets')); }
  { const later = () => { const go = () => registerModels().catch(() => { /* the library still lists them */ }); if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 5000 }); else setTimeout(go, 1500); }; if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true }); }

  /* ---------------------------------------------------------------------------------------- the catalogue */
  let fetched = null, entries = [];
  async function load() {
    if (!fetched) { const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null); fetched = Promise.all([get('library/index.json'), get('structures/index.json')]); }
    const [library, structures] = await fetched, VT = window.VegTrees || {}, L = window.OzoneLithos || {}; await loadModels();
    entries = A.catalogue({ library, structures, trees: VT.allTrees ? VT.allTrees() : VT.TREE_PRESETS, speciesMeta: VT.speciesMeta, shrubs: VT.SHRUB_PRESETS, gardens: window.VegGarden?.presets, ferns: (window.VegFerns || {}).FERN_PRESETS, communities: (window.VegEcology || {}).COMMUNITIES, rocks: (window.OzoneRockGen || {}).KINDS,
      formations: L.PRESETS, boulders: L.BOULDERS, vehicles: (window.OzonePlanetDrive || {}).SPECS, figures: (window.OzoneFigure || {}).FIGURES, skies: (window.OzoneAtmosphere || {}).SKIES, definitions: defs, imported: models, materials: A.materials(G('GROUND_LAYERS')) });
  }

  /* ------------------------------------------------------------------------------------ pictures of assets */
  /* Two small renderers, each a context of its own, made when first needed and let go when the library closes: veg/preview.js
   * draws a grown plant, assetview.js every other mesh (scanned models, structures, vehicles, figures, stones, formations,
   * the user's own models). A picture is made once: kept for the session (THUMB) and in this browser (`thumbs`), under a
   * key that changes when the asset does. Only cards in view are pictured (IntersectionObserver), one at a time, when
   * the page is idle, and never within a moment of a key typed in the search box. */
  const THUMB = new Map(), FAILED = new Set(), THUMB_V = 't6|', JOBS = new WeakMap(); let thumbHold = null, thumbGL = null, meshThumb = null, noMeshGL = false, queue = [], busy = false, lastType = -1e9, io = null, thumbsRead = null;
  const thumbLive = () => !box.hidden || !!thumbHold; // the pictures are wanted: the library is open, or the Vegetation Lab's own list is (thumbs.begin, below)
  const season = () => (window.VegApp && VegApp.state && VegApp.state.settings.season) || 'summer';
  function grow(e, quality, hero) { // hero: also the close-look mesh (veg/trees.js THE HERO LEVEL), for a picture or a preview of one tree
    const VT = window.VegTrees, VF = window.VegFerns, p = (e.def && e.def.preset) || { species: e.species, kind: e.kind, stage: 'mature', form: 'open', seed: 7, overrides: {} };
    const plant = p.kind === 'fern' ? VF.generateFern(p.species, { seed: p.seed, stage: p.stage, params: p.overrides, quality, season: season() }) : VT.generateTree(p.species, { seed: p.seed, stage: p.stage, form: p.form, params: p.overrides, quality, detail: hero ? 'hero' : undefined });
    return { plant, material: p.kind === 'fern' ? VF.fernMaterial(p.species, season()) : VT.treeMaterial(p.species, season()) };
  }
  const growable = (e) => (e.type === 'procedural' || e.type === 'definition') && e.species && window.VegPreview && window.VegTrees && window.VegFerns;
  const kindOf = (e) => e.id.slice(0, e.id.indexOf(':')), keyOf = (e) => e.id.slice(e.id.indexOf(':') + 1);
  /** Is there a mesh to show for this entry (and the means to show it)? */
  function meshable(e) {
    if (!AV || !AV.Viewer || noMeshGL) return false; const k = kindOf(e);
    if (k === 'rock') return !!window.OzoneRockGen; if (k === 'formation' || k === 'boulder') return !!window.OzoneLithos; if (k === 'imp') return typeof window.parseGLB === 'function';
    return (k === 'lib' || k === 'structure' || k === 'vehicle' || k === 'figure') && /\.glb$/i.test(e.file || '') && typeof window.parseGLB === 'function';
  }
  const lodNames = (e) => (kindOf(e) === 'rock' ? ['Near', 'Mid', 'Far'] : e.lodFiles && e.lodFiles.length === 2 ? ['Near', 'Far'] : e.lodFiles && e.lodFiles.length > 2 ? e.lodFiles.map((_, i) => (i === 0 ? 'Near' : i === e.lodFiles.length - 1 ? 'Far' : 'Mid' + (e.lodFiles.length > 3 ? ' ' + i : ''))) : []);
  /** The entry's mesh: `q` 'thumb' (the lightest that still looks like it) or 'detail' (level `lod`). */
  async function meshOf(e, q, lod) {
    const k = kindOf(e), id = keyOf(e);
    if (k === 'rock') return AV.rock(id, 7, q === 'thumb' ? 0 : lod || 0);
    if (k === 'formation') return AV.lithos(id, q === 'thumb' ? { quality: 16 } : {});
    if (k === 'boulder') return AV.lithos('granite', { ...((window.OzoneLithos.BOULDERS || {})[id] || {}) });
    if (k === 'imp') { const buf = await tx('bytes', 'readonly', (s) => s.get(e.imported.id)); if (!(buf instanceof ArrayBuffer)) throw new Error('its file is no longer in this browser'); return AV.glb(buf, e.name); }
    const files = e.lodFiles && e.lodFiles.length ? e.lodFiles : [e.file], f = q === 'thumb' ? (k === 'structure' ? files[files.length - 1] : files[0]) : files[Math.max(0, Math.min(files.length - 1, lod || 0))];
    return AV.glb(f, e.name, { variants: e.variants, mainImage: k === 'lib' });
  }
  const thumbKey = (e) => THUMB_V + e.id + '|' + (e.updated || '');
  const loadThumbs = () => (thumbsRead = thumbsRead || (async () => { const d = await idb(); if (!d) return; await new Promise((ok) => { try { const t = d.transaction('thumbs', 'readwrite'), s = t.objectStore('thumbs'), c = s.openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return; if (typeof cur.key === 'string' && cur.key.startsWith(THUMB_V) && typeof cur.value === 'string') THUMB.set(cur.key, cur.value); else cur.delete(); cur.continue(); }; t.oncomplete = t.onerror = t.onabort = () => ok(); } catch (e) { ok(); } }); })());
  /* Pictures of assets that are gone (a definition changed or deleted, a model removed) are cleared out. */
  function pruneThumbs() { const live = new Set(entries.map(thumbKey)), dead = [...THUMB.keys()].filter((k) => !live.has(k)); if (!dead.length) return; for (const k of dead) THUMB.delete(k); tx('thumbs', 'readwrite', (s) => { for (const k of dead) s.delete(k); }); }
  const showThumb = (img, url) => { img.src = url; img.hidden = false; };
  function wantThumb(e, img, pic) {
    const key = thumbKey(e); img.dataset.thumb = key; if (THUMB.has(key)) return showThumb(img, THUMB.get(key)); if (FAILED.has(key)) return;
    const job = { e, img, key, wanted: !io, queued: false }; JOBS.set(pic, job); if (io) io.observe(pic); else enqueue(job);
  }
  function enqueue(job) { if (job.queued || THUMB.has(job.key)) return; job.queued = true; queue.push(job); if (!busy) { busy = true; idle(pump); } }
  const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(() => f(), { timeout: 600 }) : setTimeout(f, 40));
  function watchList() {
    if (io) { try { io.disconnect(); } catch (e) { /* gone */ } io = null; } queue = [];
    if (typeof IntersectionObserver !== 'function') return;
    io = new IntersectionObserver((seen) => { for (const s of seen) { const job = JOBS.get(s.target); if (!job) continue; job.wanted = s.isIntersecting; if (s.isIntersecting) enqueue(job); } }, { rootMargin: '160px' }); // against the window: a card scrolled out of the list is clipped by it, on a wide page and a narrow one alike
  }
  function vegThumb(e) {
    // One context makes every plant picture, offscreen, with the atlas at half size (the cards are 220 px; the full one is 84 MB on the card)
    if (thumbGL && (thumbGL.lost || thumbGL.gl.isContextLost())) dropThumbGL();
    if (!thumbGL) { const c = document.createElement('canvas'); c.width = c.height = 220; c.style.cssText = 'position:fixed;left:-400px;top:0;width:220px;height:220px;pointer-events:none'; document.body.append(c); thumbGL = new VegPreview(c, { atlas: G('treeAtlas'), thumb: true, atlasScale: 0.5 }); }
    const g = grow(e, 1, true); thumbGL.setLod(VegPreview.HERO); thumbGL.setPlant(g.plant, g.material); thumbGL.render();
    // a context lost meanwhile reads back as an empty picture: that is not kept (null: not now), and the next picture makes a new one
    if (thumbGL.lost || thumbGL.gl.isContextLost()) { dropThumbGL(); return null; }
    const url = thumbGL.canvas.toDataURL('image/webp', 0.8); thumbGL.clearPlant(); return url; // the hero mesh's buffers are let go between pictures
  }
  function dropThumbGL() { if (!thumbGL) return; try { thumbGL.dispose(true); } catch (e) { /* already gone */ } thumbGL.canvas.remove(); thumbGL = null; }
  function dropMeshThumb() { if (meshThumb) { try { meshThumb.dispose(); } catch (e) { /* gone */ } meshThumb = null; } }
  /** A picture of a mesh entry: a data URL; '' when it cannot be drawn; null when no list wants pictures any more (the library,
   *  the Lab's list and the Scene Editor's palette all closed meanwhile). */
  async function meshThumbnail(e) {
    if (noMeshGL) return '';
    if (!meshThumb) { const c = document.createElement('canvas'); c.width = c.height = 240; try { meshThumb = new AV.Viewer(c, { snapshot: true, onerror: () => dropMeshThumb() }); } catch (err) { noMeshGL = true; console.warn('[assets] no mesh previews: ' + (err.message || err)); return ''; } }
    const mesh = await meshOf(e, 'thumb'); if (!thumbLive()) return null; if (!meshThumb) return ''; const v = meshThumb;
    await v.setMesh(mesh); if (!thumbLive()) return null; if (v.dead || v.lost) { dropMeshThumb(); return null; } v.view(0.62, 0.3, 1); const url = v.snapshot('image/webp', 0.82); if (v.dead || v.lost) { dropMeshThumb(); return null; } await v.setMesh(null); return url || ''; // lost under it: not now, rather than an empty picture kept for good
  }
  async function pump(t0) {
    if (!thumbLive()) { busy = false; queue = []; return; } const began = typeof t0 === 'number' ? t0 : performance.now();
    if (performance.now() - lastType < 450) { setTimeout(() => idle(pump), 220); return; }
    const job = queue.shift(); if (!job) { busy = false; return; } job.queued = false;
    if (job.wanted && job.img.isConnected && !FAILED.has(job.key)) {
      try {
        let url = THUMB.get(job.key);
        if (!url) { url = growable(job.e) ? vegThumb(job.e) : await meshThumbnail(job.e); if (url) { THUMB.set(job.key, url); tx('thumbs', 'readwrite', (s) => s.put(url, job.key)); } else if (url === '') FAILED.add(job.key); }
        if (url === null && !job.again && thumbLive()) { job.again = true; enqueue(job); } // the context was lost under it: once more, on a new one
        if (url) { const img = job.img.isConnected ? job.img : [...document.querySelectorAll('img[data-thumb]')].find((i) => i.dataset.thumb === job.key); if (img) showThumb(img, url); }
      } catch (err) { FAILED.add(job.key); console.warn('[assets] thumbnail', job.e.id, err && err.message ? err.message : err); }
    }
    if (queue.length && performance.now() - began < 14) return pump(began); // a few pictures in one idle moment, where they are quick to make
    idle(pump);
  }
  function dropDetail() { detailSeq++; detailKey = null; detailNode = null; detailUser = null; if (detailGL) { try { detailGL.dispose(true); } catch (e) { /* already gone */ } detailGL = null; } if (detailView) { try { detailView.dispose(); } catch (e) { /* gone */ } detailView = null; } }
  function dropGL() {
    dropDetail(); dropMeshThumb(); if (io) { try { io.disconnect(); } catch (e) { /* gone */ } io = null; } queue = [];
    dropThumbGL();
    if (AV && AV.release) { try { AV.release(); } catch (e) { /* no worker */ } }
  }

  /* --------------------------------------------------------------------------------------------- the window */
  const F = { q: '', category: '', type: '', tag: '', collection: '', onlyFavourites: false, view: lsGet(VIEW) === 'list' ? 'list' : 'grid', sel: null };
  const box = el('div', { id: 'ozAssets', class: 'oz-assets', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Asset Library' }); document.body.append(box);
  let detailGL = null, detailView = null, detailSeq = 0, detailKey = null, detailNode = null, detailUser = null, back = 'home', typing = 0;
  const filters = () => { const c = F.collection && colls.find((x) => x.id === F.collection); return { q: F.q, category: F.category, type: F.type, onlyFavourites: F.onlyFavourites, favourites: favs, userTags: utags, tag: F.tag, items: c ? new Set(c.items) : null }; };
  function toggleFavourite(id) { if (favs.has(id)) favs.delete(id); else favs.add(id); lsSet(FAVS, JSON.stringify([...favs])); return favs.has(id); }
  function star(e) { toggleFavourite(e.id); refresh(); }
  const metaRow = (k, v) => el('div', { class: 'ozh-meta' }, el('span', { text: k }), el('b', { text: v }));
  function card(e) {
    const img = el('img', { alt: '', hidden: true, decoding: 'async' }), pic = el('span', { class: 'oz-asset-pic', 'data-cat': e.category }, el('span', { class: 'oz-asset-glyph', html: GLYPH[e.category] || '' }), img);
    if (e.type === 'material') { img.loading = 'lazy'; img.addEventListener('error', () => { img.hidden = true; }); img.src = e.file; img.hidden = false; }
    else if (growable(e) || meshable(e)) wantThumb(e, img, pic);
    const mine = utags[e.id] || [];
    return el('div', { class: 'oz-asset' + (F.sel === e.id ? ' on' : ''), role: 'listitem' },
      el('button', { type: 'button', class: 'oz-asset-main', onclick: () => { F.sel = e.id; refresh(); }, 'aria-pressed': String(F.sel === e.id) }, pic,
        el('span', { class: 'oz-asset-text' }, el('b', { text: e.name }), e.latin ? el('i', { text: e.latin }) : null, el('span', { class: 'ozv-chips' }, [e.sub, A.TYPES[e.type], F.view === 'grid' && e.height ? A.fmtHeight(e.height) : ''].filter(Boolean).map((t) => el('span', { class: 'ozv-chip', text: t }))),
          F.view === 'list' ? el('small', { class: 'dim', text: [A.fmtHeight(e.height), e.triangles ? e.triangles.toLocaleString() + ' triangles' : '', e.resolution ? e.resolution.join(' × ') + ' px' : '', e.licence, e.source, mine.length ? 'tags: ' + mine.join(', ') : ''].filter(Boolean).join(' · ') }) : null)),
      el('button', { type: 'button', class: 'oz-asset-star' + (favs.has(e.id) ? ' on' : ''), title: favs.has(e.id) ? 'Remove from favourites' : 'Add to favourites', 'aria-pressed': String(favs.has(e.id)), onclick: () => star(e), html: VL ? VL.ICONS[favs.has(e.id) ? 'starOn' : 'star'] : favs.has(e.id) ? '★' : '☆' }), F.sel === e.id && VL ? el('span', { class: 'ozv-tick', html: VL.ICONS.check }) : null);
  }
  /* What a mesh measures, for the detail panel: counted from the mesh that is drawn, not estimated. */
  function meshRows(e, mesh, tex) {
    const k = kindOf(e), unit = !!mesh.unit, sizes = [...new Set((tex || []).map((t) => t.width + ' × ' + t.height))];
    return [['Triangles (measured)', mesh.triangles.toLocaleString()], ['Vertices', mesh.vertices.toLocaleString()],
      [unit ? 'Proportions (W × H × D)' : k === 'figure' ? 'Bounds as stored (W × H × D)' : 'Bounds (W × H × D)', AV.fmtSize(mesh.bounds.size) + (unit ? ' of its diameter' : k === 'figure' ? ' in the file’s own units, unposed' : ' m')],
      ['On the graphics card', A.fmtBytes(AV.gpuBytes(mesh, unit ? 40 : 32, tex)) + (tex && tex.length ? ` (geometry and ${tex.length} ${tex.length === 1 ? 'picture' : 'pictures'})` : ' (geometry; no pictures of its own)')],
      ['Textures', sizes.length ? sizes.join(', ') + ' px' : k === 'rock' ? 'none: surfaced by each renderer with its own rock' : k === 'formation' || k === 'boulder' ? 'none: coloured point by point by its geology' : 'none: flat colours'],
      ['Variants in the file', mesh.variants > 1 ? mesh.variants + ' (the largest is shown)' : ''], ['File', mesh.fileBytes ? A.fmtBytes(mesh.fileBytes) : '']].filter((r) => r[1]).map(([a, b]) => metaRow(a, b));
  }
  const XSVG = '<svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';
  /* The user's tags and collections for one asset: a block that fills itself again when either changes. */
  function userBlock(e) {
    const tagsBox = el('div', { class: 'oz-asset-chips' }), collBox = el('div', { class: 'oz-asset-chips' });
    const add = el('input', { type: 'text', class: 'oz-asset-addtag', placeholder: 'Add a tag…', maxlength: '32', 'aria-label': 'Add a tag to ' + e.name, onkeydown: (ev) => { if (ev.key !== 'Enter') return; ev.preventDefault(); const v = add.value; add.value = ''; const next = A.addTag(utags, e.id, v); if (next === utags) return; utags = next; keepUser(); refresh().then(() => { const i = box.querySelector('.oz-asset-addtag'); if (i) i.focus(); }); } });
    const fill = () => {
      const mine = utags[e.id] || [];
      tagsBox.replaceChildren(...mine.map((t) => el('span', { class: 'oz-asset-chip on' }, el('button', { type: 'button', title: 'Show everything tagged ' + t, onclick: () => { F.tag = t; F.category = ''; F.collection = ''; refresh(); }, text: t }), el('button', { type: 'button', class: 'x', title: 'Remove the tag ' + t, 'aria-label': 'Remove the tag ' + t, html: XSVG, onclick: () => { utags = A.removeTag(utags, e.id, t); if (F.tag === t && !A.tagCounts(utags).some((r) => r[0] === t)) F.tag = ''; keepUser(); refresh(); } }))), add);
      collBox.replaceChildren(...colls.map((c) => { const inIt = c.items.includes(e.id); return el('button', { type: 'button', class: 'oz-asset-chip' + (inIt ? ' on' : ''), 'aria-pressed': String(inIt), title: inIt ? 'Take out of ' + c.name : 'Put in ' + c.name, onclick: () => { colls = A.toggleInCollection(colls, c.id, e.id); keepUser(); refresh(); }, text: c.name }); }),
        el('button', { type: 'button', class: 'oz-asset-chip new', title: 'Start a collection with this asset in it', onclick: () => { const r = A.putCollection(colls, prompt('Name the collection', ''), null, Date.now(), Math.random()); if (!r.collection) return; colls = A.toggleInCollection(r.list, r.collection.id, e.id); keepUser(); refresh(); }, text: '+ New collection' }));
    };
    fill(); detailUser = fill;
    return el('div', { class: 'oz-asset-user' }, el('small', { text: 'Your tags' }), tagsBox, el('small', { text: 'Collections' }), collBox);
  }
  function detail(e) {
    if (!e) return el('aside', { class: 'oz-asset-detail empty' }, el('p', { text: 'Choose an asset to see what it is, how large and how heavy it is, where it came from, and what can be done with it.' }));
    const rows = [], row = (k, v) => { if (v) rows.push(metaRow(k, v)); };
    row('Category', (A.CATEGORIES.find((c) => c.id === e.category) || {}).name); row('Kind', A.TYPES[e.type]); row('Height', A.fmtHeight(e.height));
    const stage = el('div', { class: 'oz-asset-stage', 'data-cat': e.category }), stats = el('div', { class: 'oz-asset-stats' }), acts = el('div', { class: 'oz-asset-acts' }), seq = detailSeq;
    const noPreview = (err) => { if (seq !== detailSeq) return; if (detailView) { try { detailView.dispose(); } catch (x) { /* gone */ } detailView = null; } stage.replaceChildren(el('span', { class: 'oz-asset-glyph big', html: GLYPH[e.category] || '' }), el('p', { class: 'oz-asset-none', text: 'No preview: ' + ((err && err.message) || err) })); };
    if (growable(e)) {
      const cv = el('canvas', { class: 'oz-asset-canvas', 'aria-label': 'Preview: drag to turn, wheel to zoom' }), lods = el('div', { class: 'oz-asset-lods', role: 'group', 'aria-label': 'Level of detail' });
      stage.append(cv, lods);
      setTimeout(() => { if (seq !== detailSeq || !cv.isConnected) return; try {
        const g = grow(e, 2, true), st = g.plant.stats, hero = g.plant.hero ? VegPreview.HERO : -1; if (detailGL) { try { detailGL.dispose(true); } catch (x) { /* gone */ } } detailGL = new VegPreview(cv, { atlas: G('treeAtlas'), maxPixels: 1.6e6 }); detailGL.setLod(hero < 0 ? 0 : hero); detailGL.setPlant(g.plant, g.material);
        (hero < 0 ? [] : [['Hero', hero, g.plant.heroTriangles]]).concat(['Near', 'Mid', 'Far'].map((n, i) => [n, i, g.plant.triangles[i]])).forEach(([n, i, tris], at) => lods.append(el('button', { type: 'button', class: at ? '' : 'on', onclick: (ev) => { detailGL.setLod(i); for (const b of lods.children) b.classList.toggle('on', b === ev.currentTarget); }, text: `${n} · ${Math.round(tris).toLocaleString()}` })));
        stats.replaceChildren(...[['Height', st.heightM != null ? st.heightM.toFixed(2) + ' m' : ''], ['Crown / spread', st.crownWidthM != null ? st.crownWidthM.toFixed(1) + ' m' : st.spreadM != null ? st.spreadM.toFixed(2) + ' m' : ''], ['Stem (DBH)', st.dbhM ? (st.dbhM * 100).toFixed(0) + ' cm' : ''], ['Triangles near / mid / far', g.plant.triangles.map((t) => Math.round(t).toLocaleString()).join(' / ')], ['Estimated on the graphics card', g.plant.triangles.map((t) => A.fmtBytes(A.estimateBytes(t))).join(' / ')], ['Foliage texture', 'shared atlas (one for every species)']].filter((r) => r[1]).map(([k, v]) => metaRow(k, v)));
      } catch (err) { stage.replaceChildren(el('p', { class: 'oz-asset-none', text: 'No preview: ' + (err.message || err) })); } }, 20);
    } else if (meshable(e)) {
      const cv = el('canvas', { class: 'oz-asset-canvas', 'aria-label': 'Preview of ' + e.name + ': drag or use the arrow keys to turn it, the wheel or + and − to zoom, double-click to set it back' }), lods = el('div', { class: 'oz-asset-lods', role: 'group', 'aria-label': 'Level of detail' }), wait = el('p', { class: 'oz-asset-none oz-asset-wait', text: 'Reading the model…' });
      stage.append(cv, lods, wait); let shown = -1;
      const show = async (lod) => { if (lod === shown) return; shown = lod; for (const b of lods.children) b.classList.toggle('on', +b.dataset.lod === lod);
        try { const mesh = await meshOf(e, 'detail', lod); if (seq !== detailSeq || shown !== lod) return;
          if (!detailView) detailView = new AV.Viewer(cv, { interactive: true, onerror: noPreview });
          const tex = await detailView.setMesh(mesh); if (seq !== detailSeq || shown !== lod) return; wait.remove(); stats.replaceChildren(...meshRows(e, mesh, tex));
          if (mesh.lods) [...lods.children].forEach((b, i) => { if (mesh.lods[i]) b.textContent = `${b.dataset.name} · ${mesh.lods[i].toLocaleString()}`; });
        } catch (err) { noPreview(err); } };
      lodNames(e).forEach((n, i) => lods.append(el('button', { type: 'button', 'data-lod': String(i), 'data-name': n, onclick: () => show(i), text: e.lods && e.lods[i] ? `${n} · ${e.lods[i].toLocaleString()}` : n })));
      setTimeout(() => { if (seq === detailSeq) show(0); }, 20);
      if (!e.imported) row('Triangles (catalogue)', e.lods ? e.lods.map((t) => t.toLocaleString()).join(' / ') : e.triangles ? e.triangles.toLocaleString() : ''); row('Far model', e.type === 'static' && !e.imported && kindOf(e) !== 'vehicle' && kindOf(e) !== 'figure' ? (e.far ? 'yes — a lighter copy is drawn at distance' : 'no') : '');
    } else if (e.type === 'material') {
      const sw = el('div', { class: 'oz-asset-swatch', role: 'img', 'aria-label': e.name + ', repeated two by two', style: `background-image:url("${e.file}")` }); stage.append(sw);
      const res = metaRow('Resolution', e.resolution.join(' × ') + ' px'), im = new Image(); im.onload = () => { res.lastChild.textContent = `${im.naturalWidth} × ${im.naturalHeight} px (measured)`; }; im.onerror = () => { sw.remove(); stage.append(el('p', { class: 'oz-asset-none', text: 'The picture could not be read.' })); }; im.src = e.file;
      rows.push(res); row('Laid', 'repeating: the swatch shows it two by two'); row('Maps', 'colour only; its relief is worked out from its brightness when it is loaded');
      const mat = A.materials(G('GROUND_LAYERS')).find((m) => 'mat:' + m.file === e.id); if (mat && e.sub === 'Ground surface' && lsGet('ozone.groundtex.' + mat.key)) row('In this browser', 'replaced by a picture of your own in Studio (Terrain ▸ ground textures)');
    } else {
      stage.append(el('span', { class: 'oz-asset-glyph big', html: GLYPH[e.category] || '' }));
      row('Triangles', e.lods ? e.lods.map((t) => t.toLocaleString()).join(' / ') : e.triangles ? e.triangles.toLocaleString() : ''); row('Estimated on the graphics card', A.fmtBytes(A.estimateBytes(e.triangles))); row('Far model', e.type === 'static' ? (e.far ? 'yes — a lighter copy is drawn at distance' : 'no') : '');
    }
    row('Source', e.source); row('Licence', e.licence); row('File', e.file); if (e.imported) { row('File size', A.fmtBytes(e.bytes)); row('Brought in', e.imported.added ? new Date(e.imported.added).toLocaleDateString() : ''); row('In Studio', SESSION.has(e.imported.id) ? 'in the Models list (Imported models)' : engine() ? 'not read this session' : ''); }
    if (e.species && Array.isArray(e.species)) row('Species', e.species.length + ' in its canopy, understorey and ground layer');
    if (window.OzoneScene && OzoneScene.placeFromLibrary && OzoneScene.placeable(e.id)) acts.append(el('button', { type: 'button', class: 'ozh-btn', title: 'Close the library and click the terrain in Studio to place this (sceneobjects.js)', onclick: () => OzoneScene.placeFromLibrary(e.id), text: 'Place in Studio' }));
    if (e.lab === 'veglab' && window.VegApp) acts.append(el('button', { type: 'button', class: 'ozh-btn', onclick: () => editInLab(e), text: 'Edit in Lab' }));
    if (e.type === 'procedural') acts.append(el('button', { type: 'button', class: 'ozh-btn ghost', title: 'Keep a copy of this species as a definition of your own, to change in the Lab', onclick: () => { const d = saveDefinition({ name: e.name + ' (mine)', latin: e.latin, lab: 'veglab', preset: { kind: e.kind, species: e.species, stage: 'mature', form: e.kind === 'tree' ? 'forest' : undefined, seed: 7, overrides: {} } }); F.sel = 'def:' + d.id; refresh(); toast(`“${d.name}” added to your definitions`); }, text: 'Duplicate' }));
    let extra = null;
    if (e.type === 'definition') {
      acts.append(
        el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => { const r = A.duplicateDef(defs, e.def.id, Date.now(), Math.random()); defs = r.list; keepDefs(); F.sel = 'def:' + r.def.id; refresh(); }, text: 'Duplicate' }),
        el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => { const n = prompt('Name', e.name); if (n && n.trim()) saveDefinition({ name: n.trim() }, e.def.id); }, text: 'Rename' }),
        el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => download(e.name.replace(/[^\w-]+/g, '_') + '.ozone-plant.json', A.packDefs([e.def])), text: 'Export' }),
        el('button', { type: 'button', class: 'ozh-btn ghost danger', onclick: () => { if (!confirm(`Delete “${e.name}” from your definitions?`)) return; defs = A.removeDef(defs, e.def.id); forget(e.id); keepDefs(); F.sel = null; refresh(); }, text: 'Delete' }));
      // In the distribution: the share of its species this definition stands in for, wherever Plant communities grow it.
      const cur = +e.def.distribute || 0, sel = el('select', { 'aria-label': 'Use in plant communities', onchange: (ev) => { saveDefinition({ distribute: +ev.target.value }, e.def.id); toast(+ev.target.value ? `“${e.name}” now grows as ${Math.round(+ev.target.value * 100)}% of its species in Plant communities` : `“${e.name}” is no longer grown by Plant communities`); } },
        [[0, 'Not used: placed by hand only'], [0.25, 'A quarter of its species'], [0.5, 'Half of its species'], [1, 'All of its species']].map(([v, t]) => { const o = el('option', { value: String(v), text: t }); o.selected = Math.abs(cur - v) < 1e-6; return o; }));
      const grown = !!(window.VegEcology && VegEcology.PLANT_KINDS && VegEcology.PLANT_KINDS[e.species]);
      extra = grown ? el('label', { class: 'oz-asset-field', title: 'Studio ▸ Vegetation ▸ Plant communities: this definition is grown in place of its species for the share chosen' }, el('span', { text: 'In Plant communities' }), sel) : el('p', { class: 'oz-asset-none', text: 'No plant community grows this species, so this definition is placed by hand.' });
    }
    if (e.imported) {
      const rec = e.imported, shelf = el('select', { 'aria-label': 'Shelf', onchange: async (ev) => { await saveModel(A.editModel(rec, { category: ev.target.value }, rec.updated)); refresh(); } }, A.CATEGORIES.filter((c) => !['materials', 'environment', 'assemblies'].includes(c.id)).map((c) => { const o = el('option', { value: c.id, text: c.name }); o.selected = c.id === e.category; return o; }));
      extra = el('label', { class: 'oz-asset-field' }, el('span', { text: 'Shelf' }), shelf);
      acts.append(
        el('button', { type: 'button', class: 'ozh-btn ghost', onclick: async () => { const n = prompt('Name', e.name); if (!n || !n.trim()) return; await saveModel(A.editModel(rec, { name: n }, rec.updated)); refresh(); }, text: 'Rename' }),
        el('button', { type: 'button', class: 'ozh-btn ghost', onclick: async () => { const buf = await tx('bytes', 'readonly', (s) => s.get(rec.id)); if (!(buf instanceof ArrayBuffer)) return toast('Its file is no longer in this browser'); download(A.exportName(rec), buf, 'model/gltf-binary'); }, text: 'Export' }),
        el('button', { type: 'button', class: 'ozh-btn ghost danger', onclick: async () => { if (!confirm(`Delete “${e.name}” from this browser?` + (SESSION.has(rec.id) ? ' Copies already placed in Studio stay until the page is reloaded.' : ''))) return; await deleteModel(rec); F.sel = null; refresh(); }, text: 'Delete' }));
    }
    if (e.url) acts.append(el('a', { class: 'ozh-btn ghost', href: e.url, target: '_blank', rel: 'noopener', text: 'Source page ↗' }));
    return el('aside', { class: 'oz-asset-detail' }, stage, el('h3', { text: e.name }), e.latin ? el('i', { class: 'oz-asset-latin', text: e.latin }) : null, e.about ? el('p', { text: e.about }) : null, el('div', { class: 'ozh-metas' }, rows), stats, extra, acts,
      e.tags && e.tags.length ? el('div', { class: 'oz-asset-tags' }, e.tags.slice(0, 14).map((t) => el('button', { type: 'button', title: 'Find everything tagged ' + t, onclick: () => { F.q = t; F.category = ''; refresh(); }, text: t }))) : null, userBlock(e));
  }
  function download(name, data, type) { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type: type || 'application/json' })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  /* Import: plant definitions from a .json file, or a model from a .glb. */
  function importFile() { const i = el('input', { type: 'file', accept: '.json,application/json,.glb,model/gltf-binary' }); i.addEventListener('change', async () => { const f = i.files && i.files[0]; if (!f) return; if (/\.glb$/i.test(f.name)) { await importModel(f); return; }
    const r = A.mergeDefs(defs, await f.text()); if (!r.added) return toast('No plant definitions were found in that file'); defs = r.list; keepDefs(); await load(); F.category = ''; F.type = 'definition'; refresh(); toast(r.added + (r.added === 1 ? ' definition' : ' definitions') + ' imported'); }); i.click(); }
  async function refresh() {
    await load(); const C = A.counts(entries), shown = A.search(entries, filters()), sel = entries.find((e) => e.id === F.sel) || null, focusSearch = document.activeElement && document.activeElement.id === 'ozAssetSearch', caret = focusSearch ? document.activeElement.selectionStart : 0;
    if (box.hidden) return;
    const ids = new Set(entries.map((e) => e.id)), coll = F.collection ? colls.find((c) => c.id === F.collection) : null; if (F.collection && !coll) F.collection = '';
    const cat = (id, name, n) => el('button', { type: 'button', class: F.category === id && !F.onlyFavourites && !F.collection && !F.tag ? 'on' : '', onclick: () => { F.category = id; F.onlyFavourites = false; F.collection = ''; F.tag = ''; refresh(); } }, el('span', { text: name }), el('small', { text: String(n) }));
    const list = el('div', { class: 'oz-assets-list ' + F.view, role: 'list', 'aria-label': shown.length + ' assets' }); watchList(list);
    if (coll || F.tag) list.append(el('div', { class: 'oz-asset-bar' }, el('span', { text: coll ? 'Collection: ' + coll.name : 'Tagged: ' + F.tag }),
      coll ? el('button', { type: 'button', onclick: () => { const r = A.putCollection(colls, prompt('Name the collection', coll.name), coll.id); if (!r.collection) return; colls = r.list; keepUser(); refresh(); }, text: 'Rename' }) : null,
      coll ? el('button', { type: 'button', onclick: () => { if (!confirm(`Delete the collection “${coll.name}”? The assets in it stay in the library.`)) return; colls = A.removeCollection(colls, coll.id); F.collection = ''; keepUser(); refresh(); }, text: 'Delete' }) : null,
      el('button', { type: 'button', onclick: () => { F.collection = ''; F.tag = ''; refresh(); }, text: 'Show everything' })));
    if (shown.length) list.append(...shown.map(card)); else list.append(el('p', { class: 'oz-empty', text: coll && !coll.items.length ? 'Nothing is in this collection yet. Choose an asset and put it in from its panel.' : 'Nothing matches. Clear the search or choose another category.' }));
    // The panel of the chosen asset is kept while the choice stands, so a key typed in the search box does not make its preview again.
    const dkey = sel ? sel.id + '|' + (sel.updated || '') + '|' + sel.category + '|' + sel.name : '';
    if (dkey !== detailKey || !detailNode) { dropDetail(); detailNode = detail(sel); detailKey = dkey; } else if (detailUser) detailUser();
    const userTags = A.tagCounts(utags, ids);
    box.replaceChildren(
      el('header', { class: 'oz-assets-head' },
        el('button', { type: 'button', class: 'mp-home', title: back === 'home' ? 'Back to OZONE Landscape Home' : 'Close the library', onclick: () => close(), html: back === 'home' ? '⌂ <span>Home</span>' : '✕ <span>Close</span>' }),
        el('div', { class: 'oz-assets-title' }, el('small', { text: 'OZONE LANDSCAPE / RESOURCES' }), el('h2', { text: 'Asset Library' })),
        el('input', { id: 'ozAssetSearch', type: 'search', placeholder: 'Search by name, species, tag or source…', value: F.q, 'aria-label': 'Search the library', oninput: (ev) => { F.q = ev.target.value; lastType = performance.now(); clearTimeout(typing); typing = setTimeout(refresh, 110); } }),
        el('select', { 'aria-label': 'Kind of asset', onchange: (ev) => { F.type = ev.target.value; refresh(); } }, el('option', { value: '', text: 'Every kind' }), Object.entries(A.TYPES).filter(([k]) => C.types[k]).map(([k, v]) => { const o = el('option', { value: k, text: `${v} (${C.types[k]})` }); o.selected = F.type === k; return o; })),
        el('div', { class: 'oz-seg', role: 'radiogroup', 'aria-label': 'View' }, ['grid', 'list'].map((v) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(F.view === v), class: F.view === v ? 'on' : '', onclick: () => { F.view = v; lsSet(VIEW, v); refresh(); }, text: v === 'grid' ? 'Thumbnails' : 'List' }))),
        el('button', { type: 'button', class: 'oz-tool', title: 'Bring in a model (.glb) or plant definitions (.json) from a file', onclick: importFile, text: 'Import' }),
        el('button', { type: 'button', class: 'oz-tool', title: 'Save every plant definition of yours as one file', disabled: !defs.length, onclick: () => download('ozone-plant-definitions.json', A.packDefs(defs)), text: 'Export' })),
      el('div', { class: 'oz-assets-body' },
        el('nav', { class: 'oz-assets-cats', 'aria-label': 'Categories' }, cat('', 'Everything', entries.length),
          el('button', { type: 'button', class: F.onlyFavourites ? 'on' : '', onclick: () => { F.onlyFavourites = !F.onlyFavourites; F.category = ''; F.collection = ''; F.tag = ''; refresh(); } }, el('span', { text: '★ Favourites' }), el('small', { text: String(entries.filter((e) => favs.has(e.id)).length) })),
          el('hr'), A.CATEGORIES.filter((c) => C.categories[c.id]).map((c) => cat(c.id, c.name, C.categories[c.id])),
          el('hr'), el('small', { class: 'oz-asset-navhead', text: 'Collections' }),
          colls.map((c) => el('button', { type: 'button', class: F.collection === c.id ? 'on' : '', 'aria-pressed': String(F.collection === c.id), onclick: () => { F.collection = F.collection === c.id ? '' : c.id; F.category = ''; F.tag = ''; F.onlyFavourites = false; refresh(); } }, el('span', { text: c.name }), el('small', { text: String(c.items.filter((x) => ids.has(x)).length) }))),
          el('button', { type: 'button', class: 'oz-lab-link', onclick: () => { const r = A.putCollection(colls, prompt('Name the collection', ''), null, Date.now(), Math.random()); if (!r.collection) return; colls = r.list; F.collection = r.collection.id; F.category = ''; F.tag = ''; F.onlyFavourites = false; keepUser(); refresh(); }, html: '<span>New collection</span><small>+</small>' }),
          userTags.length ? [el('small', { class: 'oz-asset-navhead', text: 'Your tags' }), el('div', { class: 'oz-asset-navtags' }, userTags.slice(0, 40).map(([t, n]) => el('button', { type: 'button', class: 'oz-asset-chip' + (F.tag === t ? ' on' : ''), 'aria-pressed': String(F.tag === t), title: `${n} tagged ${t}`, onclick: () => { F.tag = F.tag === t ? '' : t; F.category = ''; F.collection = ''; F.onlyFavourites = false; refresh(); }, text: t })))] : null,
          el('hr'), el('button', { type: 'button', class: 'oz-lab-link', onclick: () => openLab(), html: '<span>Vegetation Lab →</span><small>new plant</small>' })),
        list, detailNode));
    if (focusSearch) { const s = document.getElementById('ozAssetSearch'); s.focus(); try { s.setSelectionRange(caret, caret); } catch (e) { /* not a text field */ } }
  }
  /** Open the library. `from`: 'home' (the way back is Home) or 'studio' (it closes to the project in hand). */
  async function open(from) { back = from || (SH.isHome() ? 'home' : 'studio'); box.hidden = false; document.body.dataset.assets = '1'; await loadThumbs(); await refresh(); pruneThumbs(); const s = document.getElementById('ozAssetSearch'); if (s) s.focus({ preventScroll: true }); }
  function close(stay) { box.hidden = true; delete document.body.dataset.assets; clearTimeout(typing); if (thumbHold) { dropDetail(); dropMeshThumb(); } else dropGL(); box.replaceChildren(); if (thumbHold) { try { thumbHold(); } catch (e) { /* the Lab's list is gone */ } } if (stay !== true && back === 'home' && !SH.isHome()) SH.home(); } // stay: the caller goes on into Studio (Place in Studio)
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !(e.target.id === 'ozAssetSearch' && e.target.value)) { e.stopPropagation(); close(); } });

  /* ------------------------------------------------------------------------------------- the Vegetation Lab */
  /* The Plant Studio (vegapp.js) with nothing behind it: the same editor and the same preview, filling the window, opened
   * with no project — a plant is made here and saved to the library; where it grows is Studio's business. */
  let labBack = null;
  function openLab(preset, def) {
    if (!window.VegApp || !VegApp.openStudio) return toast('The Vegetation Lab needs the vegetation engine, which did not load');
    labBack = !box.hidden ? 'assets' : SH.isHome() ? 'home' : 'studio'; const fromAssets = labBack === 'assets', assetsBack = back;
    if (fromAssets) { box.hidden = true; delete document.body.dataset.assets; dropGL(); box.replaceChildren(); labBack = assetsBack === 'home' ? 'assets-home' : 'assets-studio'; }
    if (labBack !== 'studio' && labBack !== 'assets-studio') { SH.closeHome(); document.body.dataset.lab = 'veglab'; SH.sync(); }
    VegApp.openStudio(preset ? { preset, def } : undefined);
    const s = document.getElementById('vegStudio'), eb = s && s.querySelector('.veg-studio-head .eyebrow'); if (eb) eb.textContent = document.body.dataset.lab ? 'VEGETATION LAB' : 'PLANT STUDIO';
    window.dispatchEvent(new Event('resize'));
  }
  window.addEventListener('ozone-vegstudio-close', () => { const was = labBack; labBack = null; if (!was) return; const lab = !!document.body.dataset.lab; delete document.body.dataset.lab; SH.sync();
    const eb = document.querySelector('#vegStudio .veg-studio-head .eyebrow'); if (eb) eb.textContent = 'PLANT STUDIO';
    setTimeout(() => { if (was === 'assets-home') open('home'); else if (was === 'assets-studio') open('studio'); else if (lab) SH.home(); else SH.sync(); }, 0); });
  function editInLab(e) { const p = (e.def && e.def.preset) || { kind: e.kind, species: e.species, stage: 'mature', form: 'open', seed: 7, overrides: {} }; openLab(p, e.def || null); }

  /* The Vegetation Lab's library pane (vegapp.js) shows the same pictures, from the same cache and the same queue: it says when its
   * list is up (`begin`, with what to call when this window has had the queue and gives it back), asks for a picture as a card is made
   * (`want`), and says when its list is gone (`end`). One list has the queue at a time: this window's, while it is open. */
  const thumbs = {
    async begin(again) { thumbHold = typeof again === 'function' ? again : () => {}; await loadThumbs(); if (box.hidden) watchList(); },
    watch() { if (box.hidden) watchList(); },
    want(e, img, pic) { if (e && e.id) wantThumb(e, img, pic); }, // plants and meshes alike (the Scene Editor's palette has stones and structures too)
    typing() { lastType = performance.now(); },
    end() { thumbHold = null; if (box.hidden) dropGL(); },
  };
  SH.register({ id: 'assets', name: 'Asset Library', about: 'Every plant, stone, structure, vehicle, sky and community the engine draws — and the plants you have made', group: 'library', icon: 'assets', open: () => open('home') });
  SH.register({ id: 'veglab', name: 'Vegetation Lab', about: 'Grow a tree, shrub, fern or garden plant: architecture, foliage, growth stage and levels of detail — and save it to the library', group: 'lab', icon: 'veglab', open: () => openLab() });
  window.OzoneAssetsUI = { open, close, openLab, saveDefinition, thumbs, favourites: () => new Set(favs), toggleFavourite, isOpen: () => !box.hidden, definitions: () => defs.slice(), sessionId: (rec) => SESSION.get(rec) || null, recordOf: (glb) => { for (const [r, g] of SESSION) if (g === glb) return r; return null; }, entries: async () => { await load(); return entries.slice(); },
    importModel, models: async () => { await loadModels(); return models.slice(); }, tags: () => JSON.parse(JSON.stringify(utags)), collections: () => JSON.parse(JSON.stringify(colls)) };
})();
