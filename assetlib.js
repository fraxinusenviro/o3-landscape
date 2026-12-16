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
    { id: 'environment', name: 'Environmental presets', about: 'Atmospheres, weather and lighting' },
    { id: 'assemblies', name: 'Landscape assemblies', about: 'Plant communities and other reusable combinations' },
  ];
  const TYPES = { static: 'Imported model', procedural: 'Procedural species', parametric: 'Parametric shape', preset: 'Preset', assemblage: 'Ecological assemblage', definition: 'Saved definition' };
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
    for (const m of (S.library && S.library.models) || []) add({ id: 'lib:' + m.id, name: m.name, category: ROLE_CATEGORY[m.role] || 'herbs', sub: cap(m.role), type: 'static', source: m.source || '', licence: m.licence || '', url: m.url || '', triangles: m.triangles || null, far: !!m.far, height: span(m.height || m.size), file: 'library/' + m.file, tags: ['scanned', m.role].filter(Boolean) });
    for (const [id, p] of Object.entries(S.trees || {})) add({ id: 'tree:' + id, name: p.name, latin: p.latin || '', category: 'trees', sub: cap(p.type), type: 'procedural', lab: 'veglab', species: id, kind: 'tree', tags: [p.type, 'procedural'].filter(Boolean), about: 'Grown from a seed by the vegetation engine, at four growth stages and three levels of detail.' });
    for (const [id, p] of Object.entries(S.shrubs || {})) add({ id: 'shrub:' + id, name: p.name, latin: p.latin || '', category: 'shrubs', sub: cap(p.type), type: 'procedural', lab: 'veglab', species: id, kind: 'tree', tags: [p.type, 'procedural', 'shrub'].filter(Boolean), about: 'A woody shrub grown by the tree generator from its own preset.' });
    for (const [id, p] of Object.entries(S.ferns || {})) add({ id: 'fern:' + id, name: p.name, latin: p.latin || '', category: 'herbs', sub: 'Fern', type: 'procedural', lab: 'veglab', species: id, kind: 'fern', tags: ['fern', 'procedural'], about: 'Fronds grown from a seed, with fertile fronds and seasons.' });
    for (const [id, c] of Object.entries(S.communities || {})) { const sp = new Set(); for (const k of ['canopy', 'understorey', 'ground']) for (const s of Object.keys((c[k] && c[k].species) || {})) sp.add(s);
      add({ id: 'community:' + id, name: c.name, category: 'assemblies', sub: 'Plant community', type: 'assemblage', about: c.description || '', species: [...sp], tags: ['community', ...sp] }); }
    for (const id of Object.keys(S.rocks || {})) add({ id: 'rock:' + id, name: cap(id) + ' stone', category: 'geology', sub: 'Stone', type: 'parametric', tags: ['stone', 'procedural'], about: 'A stone shaped from a seed (rockgen.js): cut, chipped, rounded and weathered.' });
    for (const id of Array.isArray(S.formations) ? S.formations : Object.keys(S.formations || {})) add({ id: 'formation:' + id, name: cap(id) + ' formation', category: 'geology', sub: 'Formation', type: 'parametric', tags: ['outcrop', 'procedural'], about: 'A rock formation generated by the Lithos engine, placed and shaped in Studio’s Geology environment.' });
    for (const [id, b] of Object.entries(S.boulders || {})) add({ id: 'boulder:' + id, name: cap(id), category: 'geology', sub: 'Boulder', type: 'parametric', height: b.height ? [b.height, b.height] : null, tags: ['boulder', 'procedural'], about: `A Lithos boulder, about ${b.width} × ${b.depth} × ${b.height} m.` });
    for (const m of (S.structures && S.structures.models) || []) add({ id: 'structure:' + m.id, name: m.name, category: 'infrastructure', sub: m.group || 'Structure', type: 'static', source: m.source || '', licence: m.licence || '', url: m.url || '', triangles: m.lods && m.lods[0] ? m.lods[0].triangles : null, lods: (m.lods || []).map((l) => l.triangles), far: (m.lods || []).length > 1, height: m.height ? [m.height, m.height] : null, file: m.lods && m.lods[0] ? 'structures/' + m.lods[0].file : '', tags: ['structure'] });
    for (const [id, v] of Object.entries(S.vehicles || {})) add({ id: 'vehicle:' + id, name: v.name || cap(id), category: 'vehicles', sub: 'Vehicle', type: 'static', file: v.glb || '', tags: ['vehicle'], about: v.WB ? `Wheelbase ${v.WB} m, track ${v.TR} m.` : '' });
    for (const [id, f] of Object.entries(S.figures || {})) add({ id: 'figure:' + id, name: f.name || cap(id), category: 'characters', sub: f.glb ? 'Rigged character' : 'Built in code', type: 'static', height: f.height ? [f.height, f.height] : null, file: f.glb || '', tags: ['figure', ...Object.keys(f.clips || {})] });
    for (const s of S.skies || []) add({ id: 'sky:' + s.id, name: s.name, category: 'environment', sub: cap(s.group) + ' sky', type: 'preset', about: s.blurb || '', tags: ['sky', s.group].filter(Boolean) });
    for (const d of S.definitions || []) { const k = d.preset && d.preset.kind, shrub = !!(S.shrubs && d.preset && S.shrubs[d.preset.species]);
      add({ id: 'def:' + d.id, name: d.name, latin: d.latin || '', category: k === 'fern' ? 'herbs' : shrub ? 'shrubs' : 'trees', sub: 'Your definition', type: 'definition', lab: d.lab || 'veglab', source: 'Made in the Vegetation Lab', species: d.preset && d.preset.species, kind: k, def: d, triangles: d.preset && d.preset.triangles ? d.preset.triangles[0] : null, lods: (d.preset && d.preset.triangles) || null, far: true, height: d.preset && d.preset.heightM ? [d.preset.heightM, d.preset.heightM] : null, tags: ['definition', 'mine'], updated: d.updated || d.created || 0 }); }
    // In the order of the shelves, the user's own first on each, then by name.
    const order = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i])); out.sort((a, b) => order[a.category] - order[b.category] || (b.type === 'definition') - (a.type === 'definition') || (a.type === 'static') - (b.type === 'static') || a.name.localeCompare(b.name));
    return out;
  }

  /** Entries that match: { q (words, all must be found), category, type, favourites (a Set of ids) with onlyFavourites }. */
  function search(entries, f) {
    const F = f || {}, words = String(F.q || '').toLowerCase().split(/\s+/).filter(Boolean), favs = F.favourites || new Set();
    return entries.filter((e) => {
      if (F.category && e.category !== F.category) return false; if (F.type && e.type !== F.type) return false; if (F.onlyFavourites && !favs.has(e.id)) return false;
      if (!words.length) return true; const hay = [e.name, e.latin, e.sub, e.source, e.about, TYPES[e.type], ...(e.tags || [])].join(' ').toLowerCase(); return words.every((w) => hay.includes(w));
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

  return { CATEGORIES, TYPES, ROLE_CATEGORY, catalogue, search, counts, estimateBytes, fmtBytes, fmtHeight, readDefs, putDef, duplicateDef, removeDef, packDefs, mergeDefs, DEF_KIND };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneAssets && window.OzoneShell && OzoneShell.home) (function () {
  'use strict';
  const A = window.OzoneAssets, SH = window.OzoneShell, DEFS = 'ozone.assetDefs', FAVS = 'ozone.assetFavs', VIEW = 'ozone.assetView';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const toast = (m) => (window.TerrainExplorer && TerrainExplorer.showToast ? TerrainExplorer.showToast(m) : console.log(m));
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c); return e; };
  const G = (name) => { try { return (0, eval)('typeof ' + name + " !== 'undefined' ? " + name + ' : undefined'); } catch (e) { return undefined; } }; // a script-level const of another file (treeAtlas)
  const GLYPH = {"trees": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3l5 7h-3l4 6H6l4-6H7z\"/><path d=\"M12 16v5\"/></svg>", "shrubs": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 19c-2-5 1-9 4-9 1-3 6-3 7 0 3 0 6 4 3 9z\"/><path d=\"M12 19v-5\"/></svg>", "herbs": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 21V8\"/><path d=\"M12 9c-3 0-5-2-6-5 3 0 5 2 6 5zM12 13c3 0 5-2 6-5-3 0-5 2-6 5zM12 17c-3 0-5-2-6-5 3 0 5 2 6 5z\"/></svg>", "bryophytes": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 18c2-5 5-7 9-7s7 2 9 7z\"/><path d=\"M8 13v-3M12 11V7M16 13v-3\"/></svg>", "geology": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 18l3-8 5-4 5 3 3 9z\"/><path d=\"M12 6l1 6-3 6M13 12l5 2\"/></svg>", "aquatic": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0\"/><path d=\"M9 14V6M12 14V4M15 14V8\"/></svg>", "infrastructure": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 21V9\"/><path d=\"M12 9l-6-4M12 9l7-2M12 9l-1 8\"/><path d=\"M9 21h6\"/></svg>", "vehicles": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 15v-3l3-5h9l4 5h2v3z\"/><circle cx=\"7.5\" cy=\"16\" r=\"2\"/><circle cx=\"17\" cy=\"16\" r=\"2\"/></svg>", "characters": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"5\" r=\"2\"/><path d=\"M12 7v7M8 10l4-1 4 1M12 14l-3 6M12 14l3 6\"/></svg>", "environment": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"8\" cy=\"9\" r=\"3\"/><path d=\"M7 18h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9 1\"/></svg>", "assemblies": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z\"/></svg>"};

  /* ------------------------------------------------------------------------------------ what the user owns */
  let defs = A.readDefs(lsGet(DEFS)), favs = new Set((() => { try { return JSON.parse(lsGet(FAVS) || '[]'); } catch (e) { return []; } })());
  const keepDefs = () => { if (!lsSet(DEFS, JSON.stringify(defs))) toast('This browser’s storage is full: the definition was not kept'); window.dispatchEvent(new Event('ozone-assets')); };
  function saveDefinition(d, id) { const r = A.putDef(defs, d, id, Date.now(), Math.random()); defs = r.list; keepDefs(); if (!box.hidden) refresh(); return r.def; }

  /* ---------------------------------------------------------------------------------------- the catalogue */
  let fetched = null, entries = [];
  async function load() {
    if (!fetched) { const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null); fetched = Promise.all([get('library/index.json'), get('structures/index.json')]); }
    const [library, structures] = await fetched, VT = window.VegTrees || {}, L = window.OzoneLithos || {};
    entries = A.catalogue({ library, structures, trees: VT.TREE_PRESETS, shrubs: VT.SHRUB_PRESETS, ferns: (window.VegFerns || {}).FERN_PRESETS, communities: (window.VegEcology || {}).COMMUNITIES, rocks: (window.OzoneRockGen || {}).KINDS,
      formations: L.PRESETS, boulders: L.BOULDERS, vehicles: (window.OzonePlanetDrive || {}).SPECS, figures: (window.OzoneFigure || {}).FIGURES, skies: (window.OzoneAtmosphere || {}).SKIES, definitions: defs });
  }

  /* ------------------------------------------------------------------------------- pictures of grown plants */
  /* One small renderer (veg/preview.js, a context of its own) draws each procedural plant once; the picture is kept for
   * the session. It is made when the library opens and let go when it closes. */
  const THUMB = new Map(); let thumbGL = null, thumbQueue = [], thumbBusy = false;
  const season = () => (window.VegApp && VegApp.state && VegApp.state.settings.season) || 'summer';
  function grow(e, quality) {
    const VT = window.VegTrees, VF = window.VegFerns, p = (e.def && e.def.preset) || { species: e.species, kind: e.kind, stage: 'mature', form: 'forest', seed: 7, overrides: {} };
    const plant = p.kind === 'fern' ? VF.generateFern(p.species, { seed: p.seed, stage: p.stage, params: p.overrides, quality, season: season() }) : VT.generateTree(p.species, { seed: p.seed, stage: p.stage, form: p.form, params: p.overrides, quality });
    return { plant, material: p.kind === 'fern' ? VF.fernMaterial(p.species, season()) : VT.treeMaterial(p.species, season()) };
  }
  const growable = (e) => (e.type === 'procedural' || e.type === 'definition') && e.species && window.VegPreview && window.VegTrees && window.VegFerns;
  function thumbFor(e, img) {
    const key = e.id + (e.updated || ''); if (THUMB.has(key)) { img.src = THUMB.get(key); img.hidden = false; return; }
    thumbQueue.push([e, img, key]); if (!thumbBusy) { thumbBusy = true; setTimeout(pump, 30); }
  }
  function pump() {
    const job = thumbQueue.shift(); if (!job || box.hidden) { thumbBusy = false; thumbQueue = []; return; } const [e, img, key] = job;
    try {
      if (!thumbGL) { const c = document.createElement('canvas'); c.width = c.height = 220; c.style.cssText = 'position:fixed;left:-400px;top:0;width:220px;height:220px;pointer-events:none'; document.body.append(c); thumbGL = new VegPreview(c, { atlas: G('treeAtlas') }); }
      if (!THUMB.has(key)) { const g = grow(e, 1); thumbGL.setLod(1); thumbGL.setPlant(g.plant, g.material); thumbGL.render(); THUMB.set(key, thumbGL.canvas.toDataURL('image/webp', 0.8)); }
      if (img.isConnected) { img.src = THUMB.get(key); img.hidden = false; }
    } catch (err) { console.warn('[assets] thumbnail', e.id, err); }
    setTimeout(pump, 12);
  }
  function dropGL() { for (const k of ['thumbGL', 'detailGL']) { const p = k === 'thumbGL' ? thumbGL : detailGL; if (!p) continue; try { p.dispose(); const x = p.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* already gone */ } if (k === 'thumbGL') { p.canvas.remove(); thumbGL = null; } else detailGL = null; } }

  /* --------------------------------------------------------------------------------------------- the window */
  const F = { q: '', category: '', type: '', onlyFavourites: false, view: lsGet(VIEW) === 'list' ? 'list' : 'grid', sel: null };
  const box = el('div', { id: 'ozAssets', class: 'oz-assets', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Asset Library' }); document.body.append(box);
  let detailGL = null, back = 'home';
  const filters = () => ({ q: F.q, category: F.category, type: F.type, onlyFavourites: F.onlyFavourites, favourites: favs });
  function star(e) { if (favs.has(e.id)) favs.delete(e.id); else favs.add(e.id); lsSet(FAVS, JSON.stringify([...favs])); refresh(); }
  function card(e) {
    const img = el('img', { alt: '', hidden: true }), pic = el('span', { class: 'oz-asset-pic', 'data-cat': e.category }, el('span', { class: 'oz-asset-glyph', html: GLYPH[e.category] || '' }), img);
    if (growable(e)) thumbFor(e, img);
    return el('div', { class: 'oz-asset' + (F.sel === e.id ? ' on' : ''), role: 'listitem' },
      el('button', { type: 'button', class: 'oz-asset-main', onclick: () => { F.sel = e.id; refresh(); }, 'aria-pressed': String(F.sel === e.id) }, pic,
        el('span', { class: 'oz-asset-text' }, el('b', { text: e.name }), e.latin ? el('i', { text: e.latin }) : null, el('small', { text: [e.sub, A.TYPES[e.type]].filter(Boolean).join(' · ') }),
          F.view === 'list' ? el('small', { class: 'dim', text: [A.fmtHeight(e.height), e.triangles ? e.triangles.toLocaleString() + ' triangles' : '', e.licence, e.source].filter(Boolean).join(' · ') }) : null)),
      el('button', { type: 'button', class: 'oz-asset-star' + (favs.has(e.id) ? ' on' : ''), title: favs.has(e.id) ? 'Remove from favourites' : 'Add to favourites', 'aria-pressed': String(favs.has(e.id)), onclick: () => star(e), text: favs.has(e.id) ? '★' : '☆' }));
  }
  function detail(e) {
    if (!e) return el('aside', { class: 'oz-asset-detail empty' }, el('p', { text: 'Choose an asset to see what it is, how large and how heavy it is, where it came from, and what can be done with it.' }));
    const rows = [], row = (k, v) => { if (v) rows.push(el('div', { class: 'ozh-meta' }, el('span', { text: k }), el('b', { text: v }))); };
    row('Category', (A.CATEGORIES.find((c) => c.id === e.category) || {}).name); row('Kind', A.TYPES[e.type]); row('Height', A.fmtHeight(e.height));
    const stage = el('div', { class: 'oz-asset-stage', 'data-cat': e.category }), stats = el('div', { class: 'oz-asset-stats' }), acts = el('div', { class: 'oz-asset-acts' });
    if (growable(e)) {
      const cv = el('canvas', { class: 'oz-asset-canvas', 'aria-label': 'Preview: drag to turn, wheel to zoom' }), lods = el('div', { class: 'oz-asset-lods', role: 'group', 'aria-label': 'Level of detail' });
      stage.append(cv, lods);
      setTimeout(() => { if (!cv.isConnected) return; try {
        const g = grow(e, 2), st = g.plant.stats; if (detailGL) { try { detailGL.dispose(); } catch (x) { /* gone */ } } detailGL = new VegPreview(cv, { atlas: G('treeAtlas') }); detailGL.setLod(0); detailGL.setPlant(g.plant, g.material);
        ['Near', 'Mid', 'Far'].forEach((n, i) => lods.append(el('button', { type: 'button', class: i ? '' : 'on', onclick: (ev) => { detailGL.setLod(i); for (const b of lods.children) b.classList.toggle('on', b === ev.currentTarget); }, text: `${n} · ${Math.round(g.plant.triangles[i]).toLocaleString()}` })));
        stats.replaceChildren(...[['Height', st.heightM != null ? st.heightM.toFixed(2) + ' m' : ''], ['Crown / spread', st.crownWidthM != null ? st.crownWidthM.toFixed(1) + ' m' : st.spreadM != null ? st.spreadM.toFixed(2) + ' m' : ''], ['Stem (DBH)', st.dbhM ? (st.dbhM * 100).toFixed(0) + ' cm' : ''], ['Triangles near / mid / far', g.plant.triangles.map((t) => Math.round(t).toLocaleString()).join(' / ')], ['Estimated on the graphics card', g.plant.triangles.map((t) => A.fmtBytes(A.estimateBytes(t))).join(' / ')], ['Foliage texture', 'shared atlas (one for every species)']].filter((r) => r[1]).map(([k, v]) => el('div', { class: 'ozh-meta' }, el('span', { text: k }), el('b', { text: v }))));
      } catch (err) { stage.replaceChildren(el('p', { class: 'oz-asset-none', text: 'No preview: ' + (err.message || err) })); } }, 20);
    } else {
      stage.append(el('span', { class: 'oz-asset-glyph big', html: GLYPH[e.category] || '' }));
      row('Triangles', e.lods ? e.lods.map((t) => t.toLocaleString()).join(' / ') : e.triangles ? e.triangles.toLocaleString() : ''); row('Estimated on the graphics card', A.fmtBytes(A.estimateBytes(e.triangles))); row('Far model', e.type === 'static' ? (e.far ? 'yes — a lighter copy is drawn at distance' : 'no') : '');
    }
    row('Source', e.source); row('Licence', e.licence); row('File', e.file);
    if (e.species && Array.isArray(e.species)) row('Species', e.species.length + ' in its canopy, understorey and ground layer');
    if (e.lab === 'veglab' && window.VegApp) acts.append(el('button', { type: 'button', class: 'ozh-btn', onclick: () => editInLab(e), text: 'Edit in Lab' }));
    if (e.type === 'procedural') acts.append(el('button', { type: 'button', class: 'ozh-btn ghost', title: 'Keep a copy of this species as a definition of your own, to change in the Lab', onclick: () => { const d = saveDefinition({ name: e.name + ' (mine)', latin: e.latin, lab: 'veglab', preset: { kind: e.kind, species: e.species, stage: 'mature', form: e.kind === 'tree' ? 'forest' : undefined, seed: 7, overrides: {} } }); F.sel = 'def:' + d.id; refresh(); toast(`“${d.name}” added to your definitions`); }, text: 'Duplicate' }));
    if (e.type === 'definition') acts.append(
      el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => { const r = A.duplicateDef(defs, e.def.id, Date.now(), Math.random()); defs = r.list; keepDefs(); F.sel = 'def:' + r.def.id; refresh(); }, text: 'Duplicate' }),
      el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => { const n = prompt('Name', e.name); if (n && n.trim()) saveDefinition({ name: n.trim() }, e.def.id); }, text: 'Rename' }),
      el('button', { type: 'button', class: 'ozh-btn ghost', onclick: () => download(e.name.replace(/[^\w-]+/g, '_') + '.ozone-plant.json', A.packDefs([e.def])), text: 'Export' }),
      el('button', { type: 'button', class: 'ozh-btn ghost danger', onclick: () => { if (!confirm(`Delete “${e.name}” from your definitions?`)) return; defs = A.removeDef(defs, e.def.id); favs.delete(e.id); keepDefs(); F.sel = null; refresh(); }, text: 'Delete' }));
    if (e.url) acts.append(el('a', { class: 'ozh-btn ghost', href: e.url, target: '_blank', rel: 'noopener', text: 'Source page ↗' }));
    return el('aside', { class: 'oz-asset-detail' }, stage, el('h3', { text: e.name }), e.latin ? el('i', { class: 'oz-asset-latin', text: e.latin }) : null, e.about ? el('p', { text: e.about }) : null, el('div', { class: 'ozh-metas' }, rows), stats, acts,
      e.tags && e.tags.length ? el('div', { class: 'oz-asset-tags' }, e.tags.slice(0, 14).map((t) => el('button', { type: 'button', title: 'Find everything tagged ' + t, onclick: () => { F.q = t; F.category = ''; refresh(); }, text: t }))) : null);
  }
  function download(name, text) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function importDefs() { const i = el('input', { type: 'file', accept: '.json,application/json' }); i.addEventListener('change', async () => { const f = i.files && i.files[0]; if (!f) return; const r = A.mergeDefs(defs, await f.text()); if (!r.added) return toast('No plant definitions were found in that file'); defs = r.list; keepDefs(); await load(); F.category = ''; F.type = 'definition'; refresh(); toast(r.added + (r.added === 1 ? ' definition' : ' definitions') + ' imported'); }); i.click(); }
  async function refresh() {
    await load(); const C = A.counts(entries), shown = A.search(entries, filters()), sel = entries.find((e) => e.id === F.sel) || null, focusSearch = document.activeElement && document.activeElement.id === 'ozAssetSearch', caret = focusSearch ? document.activeElement.selectionStart : 0;
    thumbQueue = [];
    const cat = (id, name, n) => el('button', { type: 'button', class: F.category === id && !F.onlyFavourites ? 'on' : '', onclick: () => { F.category = id; F.onlyFavourites = false; refresh(); } }, el('span', { text: name }), el('small', { text: String(n) }));
    box.replaceChildren(
      el('header', { class: 'oz-assets-head' },
        el('button', { type: 'button', class: 'mp-home', title: back === 'home' ? 'Back to OZONE Landscape Home' : 'Close the library', onclick: () => close(), html: back === 'home' ? '⌂ <span>Home</span>' : '✕ <span>Close</span>' }),
        el('div', { class: 'oz-assets-title' }, el('small', { text: 'OZONE LANDSCAPE / RESOURCES' }), el('h2', { text: 'Asset Library' })),
        el('input', { id: 'ozAssetSearch', type: 'search', placeholder: 'Search by name, species, tag or source…', value: F.q, 'aria-label': 'Search the library', oninput: (ev) => { F.q = ev.target.value; refresh(); } }),
        el('select', { 'aria-label': 'Kind of asset', onchange: (ev) => { F.type = ev.target.value; refresh(); } }, el('option', { value: '', text: 'Every kind' }), Object.entries(A.TYPES).filter(([k]) => C.types[k]).map(([k, v]) => { const o = el('option', { value: k, text: `${v} (${C.types[k]})` }); o.selected = F.type === k; return o; })),
        el('div', { class: 'oz-seg', role: 'radiogroup', 'aria-label': 'View' }, ['grid', 'list'].map((v) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(F.view === v), class: F.view === v ? 'on' : '', onclick: () => { F.view = v; lsSet(VIEW, v); refresh(); }, text: v === 'grid' ? 'Thumbnails' : 'List' }))),
        el('button', { type: 'button', class: 'oz-tool', title: 'Bring in plant definitions from a file', onclick: importDefs, text: 'Import' }),
        el('button', { type: 'button', class: 'oz-tool', title: 'Save every definition of yours as one file', disabled: !defs.length, onclick: () => download('ozone-plant-definitions.json', A.packDefs(defs)), text: 'Export' })),
      el('div', { class: 'oz-assets-body' },
        el('nav', { class: 'oz-assets-cats', 'aria-label': 'Categories' }, cat('', 'Everything', entries.length),
          el('button', { type: 'button', class: F.onlyFavourites ? 'on' : '', onclick: () => { F.onlyFavourites = !F.onlyFavourites; F.category = ''; refresh(); } }, el('span', { text: '★ Favourites' }), el('small', { text: String(entries.filter((e) => favs.has(e.id)).length) })),
          el('hr'), A.CATEGORIES.filter((c) => C.categories[c.id]).map((c) => cat(c.id, c.name, C.categories[c.id])),
          el('hr'), el('button', { type: 'button', class: 'oz-lab-link', onclick: () => openLab(), html: '<span>Vegetation Lab →</span><small>new plant</small>' })),
        el('div', { class: 'oz-assets-list ' + F.view, role: 'list', 'aria-label': shown.length + ' assets' }, shown.length ? shown.map(card) : el('p', { class: 'oz-empty', text: 'Nothing matches. Clear the search or choose another category.' })),
        detail(sel)));
    if (focusSearch) { const s = document.getElementById('ozAssetSearch'); s.focus(); try { s.setSelectionRange(caret, caret); } catch (e) { /* not a text field */ } }
  }
  /** Open the library. `from`: 'home' (the way back is Home) or 'studio' (it closes to the project in hand). */
  async function open(from) { back = from || (SH.isHome() ? 'home' : 'studio'); box.hidden = false; document.body.dataset.assets = '1'; await refresh(); const s = document.getElementById('ozAssetSearch'); if (s) s.focus({ preventScroll: true }); }
  function close() { box.hidden = true; delete document.body.dataset.assets; dropGL(); box.replaceChildren(); if (back === 'home' && !SH.isHome()) SH.home(); }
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
  function editInLab(e) { const p = (e.def && e.def.preset) || { kind: e.kind, species: e.species, stage: 'mature', form: 'forest', seed: 7, overrides: {} }; openLab(p, e.def || null); }

  SH.register({ id: 'assets', name: 'Asset Library', about: 'Every plant, stone, structure, vehicle, sky and community the engine draws — and the plants you have made', group: 'library', icon: 'assets', open: () => open('home') });
  SH.register({ id: 'veglab', name: 'Vegetation Lab', about: 'Grow a tree, shrub or fern: architecture, foliage, growth stage and levels of detail — and save it to the library', group: 'lab', icon: 'veglab', open: () => openLab() });
  window.OzoneAssetsUI = { open, close, openLab, saveDefinition, definitions: () => defs.slice(), entries: async () => { await load(); return entries.slice(); } };
})();
