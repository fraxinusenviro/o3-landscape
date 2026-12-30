/* OZONE LANDSCAPE — the Scene Editor (sceneeditor.js): a scene built by hand, as its own environment (body[data-env=scene]).
 *
 * TreeGen Studio has a Scene Designer: a blank ground plane, every plant it can grow in a palette down one side, a hierarchy
 * and an inspector down the other, and tools to place, brush, select, move, turn, resize, copy and delete. OZONE already has
 * every part of that underneath — the Scene Designer API (sceneobjects.js, window.OzoneScene), the empty flat site
 * (procworld.js OzoneProcUI.emptyScene), the asset catalogue and its thumbnails (assetlib.js), Studio's renderer, camera,
 * project and undo — but only inside Studio, behind its ribbon and its design environments. This file is the FOCUSED
 * WORKBENCH over them, reached from Home:
 *
 *   TOP BAR     Home · the scene's name · Undo · Redo · Duplicate · Delete · Frame · Orbit / Fly / Walk · Surface · Ground ·
 *               Light · Save · Save as · Open · Export · Open in Studio: what acts on the scene as a whole.
 *   TOOL RAIL   floating down the view's left edge (after TreeGen Studio's): Select · Move · Turn · Resize | Place · Scatter ·
 *               Erase | Terrain · Water. A second tap on the tool in hand puts it down; the tool's options open beside the rail.
 *               With Move, the selection wears a gizmo (sceneobjects.js): an X arrow, a Z arrow and a square for the ground plane.
 *   LEFT        the outliner (what is placed, by asset, with hide and select), the full height.
 *   RIGHT       the inspector: the selection in numbers (Edit in Vegetation Lab, Open in Studio), or with nothing selected the
 *               scene's own Terrain, Water and Light, each a section that folds.
 *   SHELF       the asset palette under the view (TreeGen's Asset Library panel): categories, search, a region filter for trees,
 *               big pictures from the Asset Library's one queue (or a list), their size, folded down or dragged taller.
 *               Tap an asset to take it in hand (Place), or drag it onto the view to drop it where the cursor is.
 *   VIEW CORNER an axis gizmo that turns with the camera (a tap looks along an axis), Top and 3D views, and Show grid.
 *   BOTTOM      a status line.
 *   VIEW        Studio's own canvas, in the room left between them: #app is inset, Studio's chrome is put away (as Explore
 *               does), and nothing of the engine is copied or rebuilt. Return to Home or Open in Studio keeps the project, the
 *               camera, the selection and the undo history, which were never this file's.
 *
 * A SCENE IS A PROJECT. It is an ordinary project (projectstore.js) on a flat (or gently rolling) site; `project.meta.editor
 * = 'scene'` says it was made here, so Home lists it as a scene and opens it here again. VERSION stays 1: normalize() keeps a
 * field it does not know. Save as and a change of ground make a new site and carry the objects over (a project is its terrain's).
 *
 * At phone width the asset shelf is a drawer and the outliner and inspector a bottom sheet; a tap on an asset then a tap on the
 * ground places it. A game page (html[data-kiosk], body[data-play]) gets the pure core only.
 *
 * The first part is a pure core (no DOM), tested in test/sceneeditor.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneSceneEditorCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (v !== '' && v != null && Number.isFinite(+v) ? +v : d);

  /* ------------------------------------------------------------------------------------------------ the palette */
  /** The palette's categories, in order. 'all' and 'favs' are views, the rest are where an asset is shelved. */
  const CATS = [
    { id: 'all', name: 'All' }, { id: 'trees', name: 'Trees' }, { id: 'shrubs', name: 'Shrubs' }, { id: 'ferns', name: 'Ferns' },
    { id: 'ground', name: 'Ground plants' }, { id: 'rocks', name: 'Rocks' }, { id: 'structures', name: 'Structures' },
    { id: 'imported', name: 'Imported' }, { id: 'mine', name: 'My definitions' }, { id: 'favs', name: '★ Favourites' },
  ];
  /** The kinds of catalogue id the Scene Designer can put down (sceneobjects.js resolveAsset). */
  const PLACEABLE = ['tree', 'shrub', 'fern', 'lib', 'rock', 'structure', 'imp', 'def'];
  const prefixOf = (id) => { const s = String(id || ''), i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : ''; };
  const words = (s) => String(s || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  /** The shelves an Asset Library entry stands on in the palette: its own first. A definition is also on its plant's shelf. */
  function catsOf(e) {
    const p = prefixOf(e && e.id);
    switch (p) {
      case 'tree': return ['trees']; case 'shrub': return ['shrubs']; case 'fern': return ['ferns']; case 'rock': return ['rocks'];
      case 'lib': return [e.category === 'geology' ? 'rocks' : e.category === 'shrubs' ? 'shrubs' : 'ground'];
      case 'structure': return ['structures']; case 'imp': return ['imported', e.category === 'geology' ? 'rocks' : e.category === 'trees' ? 'trees' : e.category === 'infrastructure' ? 'structures' : null].filter(Boolean);
      case 'def': return ['mine', e.kind === 'fern' ? 'ferns' : e.category === 'shrubs' ? 'shrubs' : 'trees'];
      default: return [];
    }
  }
  /**
   * The Asset Library's entries (OzoneAssetsUI.entries()) as the palette lists them: only what can be placed, each with
   * { id, name, latin, sub, cats, regions, mine, entry }. `metaOf(species)` → { regions } (VegTrees.speciesMeta) or null;
   * `placeable(id)` → whether the Scene Designer can put it down now (OzoneScene.placeable), when known.
   */
  function paletteEntries(entries, metaOf, placeable) {
    const out = [];
    for (const e of entries || []) {
      if (!e || !PLACEABLE.includes(prefixOf(e.id))) continue; if (placeable && !placeable(e.id)) continue;
      const m = metaOf && e.species && typeof e.species === 'string' ? metaOf(e.species) : null;
      out.push({ id: e.id, name: e.name || e.id, latin: e.latin || '', sub: e.sub || '', cats: catsOf(e), regions: m && m.regions ? words(m.regions) : [], mine: !!e.mine, tags: e.tags || [], entry: e });
    }
    return out;
  }
  /** Entries that match { q (words, all must be found), cat (a CATS id), region, favs (a Set of ids) }. */
  function filterPalette(list, f) {
    const F = f || {}, q = words(F.q), cat = F.cat || 'all', favs = F.favs || new Set();
    return (list || []).filter((e) => {
      if (cat === 'favs') { if (!favs.has(e.id)) return false; } else if (cat !== 'all' && !e.cats.includes(cat)) return false;
      if (F.region && !e.regions.includes(F.region)) return false; if (!q.length) return true;
      const hay = [e.name, e.latin, e.sub, ...e.regions, ...(e.tags || [])].join(' ').toLowerCase(); return q.every((w) => hay.includes(w));
    });
  }
  /** How many a category holds: { id: n } (with 'all' and 'favs'). */
  function catCounts(list, favs) { const c = { all: (list || []).length, favs: 0 }; for (const e of list || []) { for (const k of e.cats) c[k] = (c[k] || 0) + 1; if (favs && favs.has(e.id)) c.favs++; } return c; }
  /** The regions the trees of a list grow in, the commonest first: [[region, n]]. */
  function regionsOf(list) { const m = new Map(); for (const e of list || []) for (const r of e.regions) m.set(r, (m.get(r) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); }
  const regionName = (r) => String(r || '').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  /* ------------------------------------------------------------------------------------------------ the brushes */
  /** The scatter brush: radius (m), density (tries per 100 m² a step: paint.js PAINT.amount), and the Scene Designer's rules
   *  it drives (spacing, a size range, a turn range). */
  const BRUSH = { radius: 12, density: 3, spacing: 2, scaleMin: 0.85, scaleMax: 1.15, turn: true };
  function normBrush(b) {
    b = { ...BRUSH, ...(b || {}) }; let s0 = clamp(num(b.scaleMin, 0.85), 0.1, 5), s1 = clamp(num(b.scaleMax, 1.15), 0.1, 5); if (s0 > s1) [s0, s1] = [s1, s0];
    return { radius: clamp(Math.round(num(b.radius, 12) * 2) / 2, 2, 80), density: clamp(num(b.density, 3), 0.2, 20), spacing: clamp(num(b.spacing, 2), 0, 50), scaleMin: s0, scaleMax: s1, turn: b.turn !== false };
  }
  /** The Scene Designer's rules (sceneobjects.js normRules) for a brush, over the rules there are. */
  const rulesOf = (b, palette) => { const B = normBrush(b); return { spacing: B.spacing, scaleMin: B.scaleMin, scaleMax: B.scaleMax, yawMin: 0, yawMax: B.turn ? 360 : 0, ...(palette ? { palette } : {}) }; };

  /* ------------------------------------------------------------------------------------------------ ground and light */
  /** What the open ground is surfaced with: one of the engine's ground pictures (app.js GROUND_LAYERS), laid on its open-ground layer. */
  const GROUNDS = [{ id: 'grid', name: 'Grid only', about: 'No surface: a neutral ground ruled every 1 m and 10 m' }, { id: 'grass', name: 'Grass' }, { id: 'lawn', name: 'Lawn' }, { id: 'moss', name: 'Moss' }, { id: 'litter', name: 'Forest litter' }, { id: 'needles', name: 'Needle litter' },
    { id: 'heath', name: 'Heath' }, { id: 'gravel', name: 'Gravel' }, { id: 'sand', name: 'Sand' }, { id: 'mud', name: 'Mud and peat' }, { id: 'lichen', name: 'Lichen' }, { id: 'rock', name: 'Stony ground' }];
  const groundFile = (id) => 'textures/ground_' + (id !== 'grid' && GROUNDS.some((g) => g.id === id) ? id : 'grass') + '.jpg';
  /** The lie of the land: the empty site's two forms (procworld.js SITES). */
  const RELIEFS = [{ id: 'flat', name: 'Flat', about: 'Level ground at one height' }, { id: 'gentle', name: 'Gentle relief', about: 'Low swells a metre or two high' }];
  /** Light presets: a sky of the Atmosphere Studio and an hour (null: the sky's own). */
  const LIGHTS = [
    { id: 'morning', name: 'Morning', sky: 'clear', hour: 9 }, { id: 'noon', name: 'Midday', sky: 'clear', hour: 12.5 }, { id: 'afternoon', name: 'Afternoon', sky: 'cumulus', hour: 16 },
    { id: 'golden', name: 'Golden hour', sky: 'golden', hour: null }, { id: 'overcast', name: 'Overcast', sky: 'overcast', hour: 13 }, { id: 'blue', name: 'Blue hour', sky: 'blue', hour: null },
  ];
  const hourText = (h) => { h = clamp(num(h, 12), 0, 24); const m = Math.round(h * 60); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  /* ------------------------------------------------------------------------------------------------ scenes as projects */
  const isScene = (p) => !!(p && p.meta && typeof p.meta === 'object' && p.meta.editor === 'scene');
  /** A project record marked as made in the Scene Editor (a copy; what else is in `meta` is kept). */
  const markScene = (p, extra) => ({ ...p, meta: { ...(p && p.meta && typeof p.meta === 'object' ? p.meta : {}), editor: 'scene', ...(extra || {}) } });
  /** Is this terrain source an empty site (procworld.js `proc:flat:…` or `proc:gentle:…`)? */
  const isSiteSource = (s) => /^proc:(flat|gentle):/.test(String(s || ''));
  /** A name not yet used: 'Scene', 'Scene 2', … */
  function nextName(names, base) { base = base || 'Scene'; const used = new Set((names || []).map((n) => String(n || '').trim().toLowerCase())); if (!used.has(base.toLowerCase())) return base; for (let n = 2; ; n++) if (!used.has((base + ' ' + n).toLowerCase())) return base + ' ' + n; }
  /** The scenes among the projects (Project.list()), newest first. */
  const scenesOf = (projects) => (projects || []).filter((p) => isScene(p) || isSiteSource(p && p.terrain && p.terrain.source)).sort((a, b) => (b.opened || b.updated || 0) - (a.opened || a.updated || 0));

  /* ------------------------------------------------------------------------------------------------ layout and status */
  /** Which arrangement the window has room for: 'desk' (three columns), 'tablet' (narrower columns), 'phone' (a drawer and a sheet). */
  const layoutOf = (w, h) => (w < 760 || h < 480 ? 'phone' : w < 1180 ? 'tablet' : 'desk');
  /** The status line: { n, kinds, hidden, sel, tris, size, tool }. */
  function statusText(s) {
    s = s || {}; const n = s.n || 0, parts = [n ? n.toLocaleString('en') + (n === 1 ? ' object' : ' objects') : 'Nothing placed yet'];
    if (s.kinds) parts.push(s.kinds + (s.kinds === 1 ? ' kind' : ' kinds')); if (s.hidden) parts.push(s.hidden + ' hidden'); if (s.sel) parts.push(s.sel + ' selected');
    if (s.tris) parts.push((s.tris >= 1e6 ? (s.tris / 1e6).toFixed(1) + ' M' : s.tris >= 1e3 ? Math.round(s.tris / 1e3) + ' k' : s.tris) + ' triangles drawn');
    if (s.size) parts.push(Math.round(s.size) + ' m site'); if (s.tool) parts.push(s.tool); return parts.join(' · ');
  }
  /** What each tool does, in a line. */
  const TOOL_HINT = {
    select: 'Select: click an object, drag it to move, drag empty terrain for a box · right-drag turns the view',
    move: 'Move: drag the red arrow along X, the blue along Z, or the square or the object freely (G)', rotate: 'Turn: drag sideways to turn the selection (R)', scale: 'Resize: drag up or down (K)',
    place: 'Place: click the terrain to put down the asset in hand · Esc puts it away', scatter: 'Scatter: drag over the terrain to brush the asset in hand · Shift + wheel sizes the brush',
    erase: 'Erase: drag over the terrain to take placed objects away',
    sculpt: 'Terrain: drag over the terrain to shape it · placed objects stay on it · Esc puts the brush down',
    grass: 'Grass: drag over the terrain to paint the grass type in hand · its options are beside the rail · Esc puts the brush down',
    water: 'Water: dig a pond, or click along a stream’s course · the groundwater fills hollows below it · Esc puts it down',
  };

  return { CATS, PLACEABLE, prefixOf, catsOf, paletteEntries, filterPalette, catCounts, regionsOf, regionName, BRUSH, normBrush, rulesOf, GROUNDS, groundFile, RELIEFS, LIGHTS, hourText,
    isScene, markScene, isSiteSource, nextName, scenesOf, layoutOf, statusText, TOOL_HINT };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSceneEditorCore && window.OzoneShell && document.getElementById('world') && document.getElementById('app')
  && !document.documentElement.dataset.kiosk && !window.OZONE_GAME) (function () {
  'use strict';
  const C = window.OzoneSceneEditorCore, SH = window.OzoneShell, $ = (id) => document.getElementById(id);
  const SO = () => window.OzoneScene || null, PJ = () => window.Project || null, TE = () => window.TerrainExplorer || null, AUI = () => window.OzoneAssetsUI || null, PUI = () => window.OzoneProcUI || null;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  const toast = (m) => (TE() && TE().showToast ? TE().showToast(m) : typeof showToast === 'function' ? showToast(m) : console.log(m));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c); return e; };
  const I = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 18}" height="${n || 18}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>', cursor: '<path d="M5 3l14 8-6 2-2 6z"/>',
    move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>', turn: '<path d="M20 12a8 8 0 11-3-6.2"/><path d="M20 4v5h-5"/>', size: '<path d="M4 20L20 4M14 4h6v6M4 14v6h6"/>',
    place: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/>', brush: '<path d="M15 3l6 6-8.5 8.5-6-6z"/><path d="M6.5 11.5L3 15c-1 2 0 5 0 6 2 0 4 0 6-1l3.5-3.5"/>',
    eraser: '<path d="M4 16l9-9 6 6-7 7H8z"/><path d="M9 11l6 6M12 20h8"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>', frame: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><circle cx="12" cy="12" r="2.5"/>',
    orbit: '<ellipse cx="12" cy="12" rx="9" ry="4"/><circle cx="12" cy="12" r="2.2"/>', fly: '<path d="M3 13l18-8-6 16-3-7-9-1z"/>', walk: '<circle cx="12" cy="4.5" r="2"/><path d="M12 7v6l-3 7M12 13l3 7M8 10l4-3 4 3"/>',
    ground: '<path d="M3 17l9 4 9-4-9-4z"/><path d="M3 13l9 4 9-4"/>', surface: '<path d="M3 15l9-5 9 5-9 5z"/><path d="M7.5 12.5l9 5M12 10l9 5M7.5 17.5l9-5M3 15l9-5" opacity=".55"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><rect x="8" y="13" width="8" height="5" rx=".5"/>', saveas: '<path d="M5 3h11l3 3v6"/><path d="M5 3v18h7"/><path d="M8 3v6h8V3"/><path d="M15 21l6-6-2-2-6 6v2z"/>',
    open: '<path d="M3 7h6l2 2h10v10H3z"/>', export: '<path d="M12 4v11M7 9l5-5 5 5"/><path d="M4 15v5h16v-5"/>', studio: '<path d="M3 18l5-9 4 6 3-4 6 7z"/><path d="M15 5l4 4M13 11l6-6"/>',
    eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>', eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.7A10 10 0 0112 5.5c6.5 0 10 6.5 10 6.5a17 17 0 01-3.2 3.9M6.3 7.3A17 17 0 002 12s3.5 6.5 10 6.5a10 10 0 004.2-.9"/>',
    chev: '<path d="M6 9l6 6 6-6"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>', leaf: '<path d="M12 21v-9"/><path d="M12 12c0-4 2-7 6-8 0 5-2 8-6 8zM12 15c0-3-2-5-6-6 0 4 2 6 6 6z"/>',
    tree: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>', rock: '<path d="M4 18l3-8 5-4 5 3 3 9z"/>', cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', grass: '<path d="M4 21c1-5 1-9-1-13M8 21c0-6 1-10 4-14M12 21c0-5 2-9 6-11M16 21c1-4 2-6 5-7"/>', sculpt: '<path d="M2 19c3-6 5-9 8-9s4 4 7 4 3-2 5-3"/><path d="M14 3l3 3-5 5-3-3z"/>', water: '<path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 01-12 0c0-3.4 3-6.5 6-11z"/><path d="M9 15a3 3 0 003 3"/>', scene: '<path d="M3 18h18"/><path d="M6 18v-5M6 13l-2-3h4zM12 18V8M12 8l-3-4h6zM18 18v-4M18 14l-2-3h4z"/>',
  };
  const icon = (k, n) => I(ICON[k] || ICON.cube, n);
  const GLYPH = { trees: 'tree', shrubs: 'leaf', ferns: 'leaf', ground: 'leaf', rocks: 'rock', structures: 'cube', imported: 'cube', mine: 'leaf' };

  /* ---------------------------------------------------------------- state */
  const KEY = 'ozone.sceneEditor';
  const kept = (() => { try { return JSON.parse(lsGet(KEY) || '{}') || {}; } catch (e) { return {}; } })();
  const SE = { on: false, want: false, carry: null, cat: kept.cat || 'all', q: '', region: '', asset: kept.asset || null, brush: C.normBrush(kept.brush), list: [], loaded: false, favs: new Set(), thumbs: false,
    tool: 'select', drawer: false, sheet: false, labBack: false, outQ: '', shut: new Set(), raf: 0, lastSel: '',
    card: Number.isFinite(+kept.card) ? Math.min(180, Math.max(64, +kept.card)) : 96, view: kept.view === 'list' ? 'list' : 'grid', shelfH: +kept.shelfH || 0, shelfShut: !!kept.shelfShut, insp: new Set(Array.isArray(kept.insp) ? kept.insp : ['terrain', 'water', 'light']), outShut: !!kept.outShut, inspShut: !!kept.inspShut };
  const keep = () => lsSet(KEY, JSON.stringify({ cat: SE.cat, asset: SE.asset, brush: SE.brush, card: SE.card, view: SE.view, shelfH: SE.shelfH, shelfShut: SE.shelfShut, insp: [...SE.insp], outShut: SE.outShut, inspShut: SE.inspShut }));

  /* ---------------------------------------------------------------- the frame */
  const root = el('div', { id: 'ozSceneEd', class: 'ozse', hidden: true, role: 'application', 'aria-label': 'Scene Editor' });
  const tb = (id, ic, label, title, extra) => el('button', { type: 'button', class: 'ozse-tb' + (extra && extra.cls ? ' ' + extra.cls : ''), 'data-act': id, title, 'aria-label': label, html: icon(ic, 18) + `<span>${label}</span>` + (extra && extra.kbd ? `<kbd>${extra.kbd}</kbd>` : '') });
  // The top bar keeps what acts on the scene as a whole; the object tools are on the rail down the view's left edge.
  const top = el('header', { class: 'ozse-top' },
    el('div', { class: 'ozse-brand' },
      el('button', { type: 'button', class: 'ozse-home', 'data-act': 'home', title: 'OZONE Landscape Home (the scene is kept)', 'aria-label': 'Home', html: icon('home', 17) }),
      el('button', { type: 'button', class: 'ozse-tb ozse-phone', 'data-act': 'drawer', title: 'Assets', 'aria-label': 'Assets', html: icon('menu', 18) + '<span>Assets</span>' }),
      el('div', { class: 'ozse-title' }, el('small', { text: 'SCENE EDITOR' }), el('input', { id: 'ozseName', type: 'text', maxlength: '80', 'aria-label': 'Scene name', spellcheck: 'false' }))),
    el('div', { class: 'ozse-tools', role: 'toolbar', 'aria-label': 'Scene' },
      el('div', { class: 'ozse-grp', role: 'group', 'aria-label': 'Edit' },
        tb('undo', 'undo', 'Undo', 'Undo (Ctrl+Z)'), tb('redo', 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)'), tb('dup', 'copy', 'Duplicate', 'A copy of the selection 2 m aside (Ctrl+D)'), tb('del', 'trash', 'Delete', 'Delete the selection (Delete)', { cls: 'danger' }), tb('frame', 'frame', 'Frame', 'Bring the view round the selection, or the whole scene (F)')),
      el('div', { class: 'ozse-grp', role: 'group', 'aria-label': 'View' },
        tb('orbit', 'orbit', 'Orbit', 'Orbit round the scene (3)'), tb('fly', 'fly', 'Fly', 'Fly (2)'), tb('walk', 'walk', 'Walk', 'Walk on the terrain (1)')),
      el('div', { class: 'ozse-grp', role: 'group', 'aria-label': 'Site' },
        tb('surface', 'surface', 'Surface', 'The terrain’s surface: grass, moss, gravel, sand… or Grid only, and Show grid', { cls: 'menu' }), tb('ground', 'ground', 'Terrain', 'The lie of the land: flat, rolling or hilly, and Shuffle', { cls: 'menu' }), tb('light', 'sun', 'Light', 'Time of day and lighting', { cls: 'menu' })),
      el('div', { class: 'ozse-grp', role: 'group', 'aria-label': 'Scene' },
        tb('save', 'save', 'Save', 'Save the scene now (it is also saved as it changes) · Ctrl+S'), tb('saveas', 'saveas', 'Save as', 'A copy of the scene under another name'), tb('open', 'open', 'Open', 'Open another scene, or start a new one'), tb('export', 'export', 'Export', 'Export the scene', { cls: 'menu' }),
        tb('studio', 'studio', 'Open in Studio', 'Hand this scene to Studio, with every tool (the project, camera, selection and undo are kept)', { cls: 'accent' }))),
    el('button', { type: 'button', class: 'ozse-tb ozse-phone', 'data-act': 'sheet', title: 'Outliner and inspector', 'aria-label': 'Outliner and inspector', html: icon('panel', 18) + '<span>Outliner</span>' }));

  // The tool rail, floating on the view's left edge (after TreeGen Studio's): what a press on the view does.
  const rail = el('nav', { class: 'ozse-rail', role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': 'Tools' },
    el('div', { class: 'ozse-rgrp', role: 'group', 'aria-label': 'Arrange' },
      tb('select', 'cursor', 'Select', 'Select: tap or box-select objects (V)', { kbd: 'V' }), tb('move', 'move', 'Move', 'Move: drag an arrow along X or Z, or the square or the object freely (G) · tap again to put it down', { kbd: 'G' }),
      tb('rotate', 'turn', 'Turn', 'Turn the selection: drag sideways (R) · tap again to put it down', { kbd: 'R' }), tb('scale', 'size', 'Resize', 'Resize the selection: drag up or down (K) · tap again to put it down', { kbd: 'K' })),
    el('div', { class: 'ozse-rgrp', role: 'group', 'aria-label': 'Put down' },
      tb('place', 'place', 'Place', 'Place: tap the terrain to put down the asset in hand (P)', { kbd: 'P' }), tb('scatter', 'brush', 'Scatter', 'Scatter brush: drag to brush many of the asset in hand (B)', { kbd: 'B' }), tb('erase', 'eraser', 'Erase', 'Erase brush: drag to take placed objects away (N)', { kbd: 'N' }),
      tb('grass', 'grass', 'Grass', 'Grass brush: drag to paint grass, choosing its type, density and height (T) · tap again to put it down', { kbd: 'T' })),
    el('div', { class: 'ozse-rgrp', role: 'group', 'aria-label': 'Shape the terrain' },
      tb('sculpt', 'sculpt', 'Terrain', 'Terrain: raise, lower, smooth, flatten, level or roughen the terrain with a brush'), tb('water', 'water', 'Water', 'Water: dig ponds, draw streams, and set the groundwater')));

  // The asset shelf along the bottom of the view (TreeGen's Asset Library panel): categories, search, big pictures.
  const shelf = el('section', { class: 'ozse-shelf', 'aria-label': 'Assets' },
    el('div', { class: 'ozse-grip', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Drag to resize the asset shelf', title: 'Drag to make the shelf taller or shorter' }),
    el('div', { class: 'ozse-shelf-head' },
      el('h3', { text: 'Assets' }), el('small', { id: 'ozsePalN', class: 'ozse-paln' }),
      el('label', { class: 'ozse-search' }, el('span', { html: icon('search', 15) }), el('input', { id: 'ozseQ', type: 'search', placeholder: 'Search assets', 'aria-label': 'Search assets', autocomplete: 'off' })),
      el('div', { id: 'ozseHand', class: 'ozse-hand' }),
      el('label', { class: 'ozse-csize', title: 'Picture size' }, el('span', { html: icon('cube', 13) }), el('input', { id: 'ozseCard', type: 'range', min: '64', max: '180', step: '4', 'aria-label': 'Picture size' })),
      el('div', { class: 'ozse-vseg', role: 'radiogroup', 'aria-label': 'Show as' },
        el('button', { type: 'button', role: 'radio', 'data-view': 'grid', title: 'Pictures', 'aria-label': 'Pictures', html: I('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>', 15) }),
        el('button', { type: 'button', role: 'radio', 'data-view': 'list', title: 'A list', 'aria-label': 'A list', html: icon('menu', 15) })),
      el('button', { type: 'button', class: 'ozse-shut', 'data-shelf': 'shut', title: 'Fold the shelf down to this row', 'aria-label': 'Fold the shelf', html: icon('chev', 16) }),
      el('button', { type: 'button', class: 'ozse-x ozse-phone', 'data-act': 'drawer', 'aria-label': 'Close the assets', html: icon('x', 16) })),
    el('div', { class: 'ozse-shelf-cats' },
      el('div', { id: 'ozseCats', class: 'ozse-chips', role: 'tablist', 'aria-label': 'Categories' }),
      el('label', { id: 'ozseRegionRow', class: 'ozse-region', hidden: true }, el('span', { text: 'Region' }), el('select', { id: 'ozseRegion', 'aria-label': 'Where the tree grows' }))),
    el('div', { id: 'ozseGrid', class: 'ozse-grid', role: 'listbox', 'aria-label': 'Assets' }));
  const pal = shelf; // the palette is the shelf

  // The outliner down the left, the inspector down the right: each the full height (a tree's form in the inspector is long).
  const outSec = el('section', { class: 'ozse-out' },
    el('div', { class: 'ozse-sec-head' }, el('h3', { text: 'Outliner' }), el('small', { id: 'ozseOutN' }), el('button', { type: 'button', class: 'ozse-fold', 'data-fold': 'out', title: 'Fold the outliner away', 'aria-label': 'Fold the outliner away', html: icon('chev', 15) }), el('button', { type: 'button', class: 'ozse-x ozse-phone', 'data-act': 'sheet', 'aria-label': 'Close', html: icon('x', 16) })),
    el('label', { class: 'ozse-search small' }, el('span', { html: icon('search', 14) }), el('input', { id: 'ozseOutQ', type: 'search', placeholder: 'Find in the scene', 'aria-label': 'Find in the scene', autocomplete: 'off' })),
    el('div', { id: 'ozseTree', class: 'ozse-tree', role: 'tree', 'aria-label': 'Placed objects' }));
  // Each side pane folds to a narrow strip (its button in its heading; the strip's opens it again), giving the view the room.
  const unfold = (k, label) => el('button', { type: 'button', class: 'ozse-unfold', 'data-fold': k, title: 'Show the ' + label.toLowerCase() + (k === 'out' ? '' : ''), 'aria-label': 'Show the ' + label.toLowerCase(), html: icon('chev', 15) + `<span>${label}</span>` });
  const outl = el('aside', { class: 'ozse-outl', 'aria-label': 'Outliner' }, unfold('out', 'Outliner'), outSec);
  const side = el('aside', { class: 'ozse-side', 'aria-label': 'Inspector' }, unfold('insp', 'Inspector'),
    el('section', { id: 'ozseInsp', class: 'ozse-insp', 'aria-label': 'Inspector' }));

  // The view's own corner: an axis gizmo that turns with the camera (a tap looks along an axis), Top and 3D views, the grid.
  const axisCv = el('canvas', { class: 'ozse-axis', width: '96', height: '96', role: 'img', 'aria-label': 'View axes: tap X, Y or Z to look along it', title: 'Tap an axis to look along it: Y from the top, Z from the front, X from the side' });
  const viewctl = el('div', { class: 'ozse-viewctl', role: 'group', 'aria-label': 'View' }, axisCv,
    el('div', { class: 'ozse-vbtns' },
      el('button', { type: 'button', class: 'ozse-vb', 'data-view': 'top', title: 'Look straight down on the scene', text: 'Top' }),
      el('button', { type: 'button', class: 'ozse-vb', 'data-view': 'persp', title: 'A three-quarter view from above', text: '3D' }),
      el('button', { type: 'button', class: 'ozse-vb', 'data-view': 'grid', title: 'Show grid: lines every 1 m and 10 m over the surface', 'aria-pressed': 'false', html: I('<path d="M4 9h16M4 15h16M9 4v16M15 4v16"/>', 15) }),
      el('button', { type: 'button', class: 'ozse-vb', 'data-view': 'block', title: 'Block model: the scene as a block cut out of the terrain, on a plain backdrop', 'aria-pressed': 'false', html: I('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>', 15) })));

  const opts = el('div', { id: 'ozseOpts', class: 'ozse-opts', hidden: true, role: 'group', 'aria-label': 'Brush' });
  const status = el('footer', { class: 'ozse-status', role: 'status' }, el('span', { id: 'ozseStatus' }), el('span', { id: 'ozseHint', class: 'ozse-hint' }));
  const menu = el('div', { class: 'ozse-menu', hidden: true, role: 'menu' });
  root.append(top, outl, side, shelf, rail, viewctl, opts, status, menu); document.body.append(root);
  const q = (id) => root.querySelector('#' + id);

  /* ---------------------------------------------------------------- the view's room: #app is inset between the panes */
  function layout() {
    if (!SE.on) return; const w = window.innerWidth, h = window.innerHeight, L = C.layoutOf(w, h); root.dataset.layout = L; document.body.dataset.sceneLayout = L;
    // On a phone the outliner joins the inspector in the bottom sheet; otherwise it has the left column to itself.
    if (L === 'phone' && outSec.parentNode !== side) side.prepend(outSec); else if (L !== 'phone' && outSec.parentNode !== outl) outl.append(outSec);
    // The toolbar closes up step by step until it fits beside the title (an iPad in landscape is under the room it wants).
    const tools = top.querySelector('.ozse-tools'); root.classList.remove('tight', 'tighter');
    if (L !== 'phone' && tools) { const over = () => tools.scrollWidth > tools.clientWidth + 1; if (over()) { root.classList.add('tight'); if (over()) root.classList.add('tighter'); } }
    shelf.classList.toggle('shut', !!SE.shelfShut); shelf.style.height = L === 'phone' || SE.shelfShut ? '' : Math.round(shelfH()) + 'px';
    const tH = top.getBoundingClientRect().height, sH = status.getBoundingClientRect().height, pW = L === 'phone' ? 0 : outl.getBoundingClientRect().width, rW = L === 'phone' ? 0 : side.getBoundingClientRect().width;
    const s = document.documentElement.style; s.setProperty('--ozse-t', Math.round(tH) + 'px'); s.setProperty('--ozse-s', Math.round(sH) + 'px'); s.setProperty('--ozse-l', Math.round(pW) + 'px'); s.setProperty('--ozse-r', Math.round(rW) + 'px');
    const bH = L === 'phone' ? 0 : shelf.getBoundingClientRect().height; s.setProperty('--ozse-b', Math.round(sH + bH) + 'px'); // the view stops above the shelf
  }
  /** The shelf's height (it is dragged by its top edge): kept, and never more than ~60 % of the window. */
  const shelfH = () => clampN(SE.shelfH || (window.innerHeight < 900 ? 220 : 260), 120, Math.max(140, window.innerHeight * 0.6));
  function clampN(v, a, b) { return Math.min(b, Math.max(a, v)); }
  window.addEventListener('resize', () => { if (SE.on) { layout(); requestAnimationFrame(layout); } });

  /** Fold a side pane to its strip, or open it again (k: 'out' the outliner, 'insp' the inspector; on: true folds). */
  function fold(k, on) {
    const f = k === 'out' ? 'outShut' : 'inspShut'; SE[f] = on == null ? !SE[f] : !!on; foldLook(); keep();
    if (SE.on) { layout(); requestAnimationFrame(() => { layout(); window.dispatchEvent(new Event('resize')); }); }
  }
  function foldLook() { root.classList.toggle('out-shut', !!SE.outShut); root.classList.toggle('insp-shut', !!SE.inspShut); }
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-fold]'); if (!b || !root.contains(b)) return; e.stopPropagation(); fold(b.dataset.fold); });
  foldLook();

  /* ---------------------------------------------------------------- in and out */
  const isActive = () => SE.on;
  /** Come into the Scene Editor over the project that is open. */
  function enter(o) {
    o = o || {}; const so = SO(); if (!so) { toast('The Scene Editor needs Studio’s scene objects, which did not load'); return false; }
    const A = AUI(); if (A && A.isOpen && A.isOpen()) A.close(true); if (SH.closeHome) SH.closeHome(); const m = $('mapPicker'); if (m) m.hidden = true; $('ozEnvChooser')?.remove(); $('ozEmptyScene')?.remove();
    if (document.body.classList.contains('oz-explore') && SH.setDesignEnvironment) SH.setDesignEnvironment(SH.designEnvironment() === 'explore' ? 'objects' : SH.designEnvironment(), { quiet: true, keepTab: true });
    // The Lab's mark left behind once the Lab is shut would keep Studio from drawing the view (app.js loop): the scene would show no ground.
    if (document.body.dataset.lab) { const vs = document.getElementById('vegStudio'); if (!vs || vs.hidden || getComputedStyle(vs).display === 'none') delete document.body.dataset.lab; }
    SE.want = false; const was = SE.on; SE.on = true; root.hidden = false; document.body.classList.add('oz-scene'); SH.sync();
    markProject(); applyGround(); layout(); requestAnimationFrame(() => { layout(); window.dispatchEvent(new Event('resize')); });
    if (!was) { if (typeof S !== 'undefined' && S.mode !== 'orbit' && typeof navigateStudio === 'function') navigateStudio('orbit'); document.exitPointerLock?.(); if (!o.keepTool) useTool(SE.tool === 'place' && !SE.asset ? 'select' : SE.tool || 'select'); }
    if (SE.carry) restoreCarry(); else if (!was && !o.keepView) setTimeout(() => frameAll(true), 60);
    loadPalette(); thumbsOn(); renderAll(); shelfLook(); axisSig = ''; if (!was) requestAnimationFrame(axisLoop); const p = PJ() && PJ().current(); if (p) lsSet('ozone.sceneLast', p.id);
    window.dispatchEvent(new CustomEvent('ozone-sceneeditor', { detail: { on: true } })); return true;
  }
  /** Leave: to Home, or to Studio with the same project. */
  function leave(to) {
    if (!SE.on) return; if (LAND() && LAND().tool()) { LAND().end(); SE.tool = 'select'; } if (SE.tool === 'grass') { const E = T(); if (E.setTool) E.setTool('select'); SE.tool = 'select'; } lendBrush(false); opts.classList.remove('grass'); opts.hidden = true; SE.on = false; SE.drawer = SE.sheet = false; root.hidden = true; menu.hidden = true; document.body.classList.remove('oz-scene'); delete document.body.dataset.sceneLayout; thumbsOff();
    const so = SO(); if (so && so.disarm) so.disarm(); if (typeof S !== 'undefined') S.block = false;
    if (to === 'studio') { if (SH.setDesignEnvironment) SH.setDesignEnvironment('objects', { quiet: true }); toast('Studio · the Objects environment, on the same scene · Home ▸ Scene Editor brings the focused tools back'); }
    if (to === 'home') SH.home(); else SH.sync(); window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new CustomEvent('ozone-sceneeditor', { detail: { on: false, to: to || null } }));
  }
  // Another environment coming to the front (a planet, an island, a lab opened from elsewhere) takes the view away.
  window.addEventListener('ozone-environment', (e) => { if (SE.on && e.detail && /^(planet|island|lab)$/.test(e.detail.env)) leave(null); });

  /** The current project is a scene when it stands on an empty site and came here: marked so Home opens it here again. */
  function markProject() {
    const P = PJ(), p = P && P.current(); if (!p || typeof S === 'undefined') return; const site = C.isSiteSource(S.source); if (!site || C.isScene(p) || p.meta && p.meta.wetland) return; // a Wetland Scene stays one: Home opens it there
    p.meta = C.markScene(p).meta; P.touch(); if (SH.refresh) SH.refresh();
  }
  const siteOf = () => (typeof S !== 'undefined' && window.OzoneProcWorld ? OzoneProcWorld.parseSource(S.source, Math.round(S.width)) : null);

  /* ---------------------------------------------------------------- scenes: new, open, save, save as */
  /** A new scene: an empty site (o: { name, size, relief: 'flat' | 'gentle' }), opened here. */
  function newScene(o) {
    o = o || {}; const U = PUI(); if (!U || !U.emptyScene) { toast('Scenes need the world maker (procworld.js), which did not load'); return null; }
    const tpl = o.template && LAND() && LAND().core.templateOf(o.template) ? { id: o.template, seed: o.seed || 0 } : null;
    SE.want = true; if (SH.closeHome) SH.closeHome(); busy(tpl ? 'Laying out the site…' : 'Laying out an empty site…');
    return U.emptyScene({ size: o.size || 250, name: o.name || 'Scene', landform: o.relief === 'gentle' ? 'gentle' : 'flat' }).then((a) => { busy(''); if (!a) { SE.want = false; SE.carry = null; } else if (tpl) layTemplate(tpl, a); return a; });
  }
  /** Open a scene from the list (Home's recents, the Open dialog). */
  async function openProject(id) {
    const P = PJ(); if (!P) return; const cur = P.current(); if (SH.closeHome) SH.closeHome();
    if (cur && cur.id === id) return enter();
    SE.want = true; busy('Opening the scene…'); try { await P.open(id); } finally { setTimeout(() => busy(''), 400); }
  }
  /** Home's tile: the scene last worked on, or a new one. */
  async function resume() {
    const P = PJ(), last = lsGet('ozone.sceneLast'); let list = []; try { list = P ? await P.list() : []; } catch (e) { /* none */ }
    const cur = P && P.current(); if (cur && C.isScene(cur) && (!last || cur.id === last)) return enter();
    const p = list.find((x) => x.id === last) || C.scenesOf(list)[0]; if (p) return openProject(p.id);
    return newScene({ name: C.nextName(list.map((x) => x.name)) });
  }
  // The project the editor asked for has opened: come in (procworld.js emptyScene leaves Studio's arrangement alone for it).
  window.addEventListener('ozone-project', (e) => { if (!e.detail || e.detail.reason !== 'open') return; if (SE.want) setTimeout(() => enter(), 120); else if (SE.on) setTimeout(() => { markProject(); applyGround(); renderAll(); nameSync(); }, 80); });
  async function save(quiet) {
    const PS = window.ProjectSave, P = PJ(); if (!P || !P.current()) return; try { if (PS && PS.store) PS.store(); if (P.refreshThumb) P.refreshThumb(); await P.flush(); if (!quiet) toast('Saved · ' + P.current().name); } catch (e) { toast('The scene could not be saved: ' + (e.message || e)); }
  }
  /** What is placed, to carry to another site (Save as, a change of ground). */
  function capture() {
    const so = SO(), e = window.VegApp && VegApp.edits ? VegApp.edits() : null, out = { placed: [], veg: [] };
    for (const it of S.placed) { if (it.planet || it.seeded) continue; const o = so.saveItem(it, so.impOf); if (o) out.placed.push(o); }
    if (e && e.data && Array.isArray(e.data.added)) out.veg = JSON.parse(JSON.stringify(e.data.added));
    const p = PJ() && PJ().current(); out.meta = p && p.meta ? { ...p.meta } : {}; return out;
  }
  function restoreCarry() {
    const c = SE.carry; SE.carry = null; if (!c) return;
    // after the new project's own sections are read back (projectsave.js, on the same 'open'), the objects are put in
    setTimeout(() => {
      const so = SO(), e = window.VegApp && VegApp.edits ? VegApp.edits() : null;
      for (const it of c.placed) S.placed.push(so.loadItem(it, so.sessionOf)); so.ensureIds(S.placed); if (so.loaded) so.loaded(); if (typeof afterPlacing === 'function') afterPlacing();
      if (e && e.data && c.veg.length) { e.data.added = (e.data.added || []).concat(c.veg); e.data.seq = Math.max(e.data.seq || 0, c.veg.length + 1); e.save(); if (VegApp.refreshEdits) VegApp.refreshEdits(); }
      const P = PJ(), p = P && P.current(); if (p) { p.meta = { ...(c.meta || {}), ...(p.meta || {}), editor: 'scene', ground: (c.meta && c.meta.ground) || (p.meta && p.meta.ground) }; P.touch(); }
      applyGround(); window.dispatchEvent(new Event('ozone-placed')); setTimeout(() => { save(true); frameAll(true); renderAll(); }, 400);
    }, 500);
  }
  /** A template (sceneland.js TEMPLATES) laid on the site that has just opened: its landform, relief and water in one step of
   *  Undo, then its surface, its light and the block model, and the whole block brought into view. */
  function layTemplate(t, area, tries) {
    // Only once the new scene's own record is the one open and the editor is in on it: another project's 'open' (the one the
    // app starts on, still arriving) must not take the template, nor may the record's read-back come after it.
    const P = PJ(), p = P && P.current(), ready = SE.on && p && P.terrainKey && p.key === P.terrainKey() && (!area || !area.name || p.name === area.name);
    if (!ready) { if ((tries || 0) < 40) setTimeout(() => layTemplate(t, area, (tries || 0) + 1), 250); return; }
    setTimeout(() => { const Ld = LAND(); if (!Ld || !SE.on) return; const plan = Ld.applyTemplate(t.id, t.seed); if (!plan) return;
      const P = PJ(), p = P && P.current(); if (p) { p.meta = { ...(p.meta || {}), ground: plan.ground, block: true, template: plan.id }; P.touch(); }
      applyGround(); setLight(plan.light); renderAll(); renderView(); frameBlock();
      toast((Ld.core.templateOf(plan.id) || { name: 'Template' }).name + ' · a start to build on: Terrain, Water, Surface and Light change any of it');
      setTimeout(() => { save(true); }, 1500);
    }, 500);
  }
  /** The whole square in view, from a little above. */
  function frameBlock() { if (typeof S === 'undefined' || !TE() || !TE().setOrbitView) return; TE().setOrbitView(-0.55, Math.max(S.width, S.depth) * 1.15, 0.7, 0, 0); }
  async function saveAs(o) {
    const P = PJ(), cur = P && P.current(); if (!cur) return; let list = []; try { list = await P.list(); } catch (e) { /* none */ }
    const name = o && o.name ? o.name : await ask('Save the scene as', 'A copy of everything placed, on a site of its own.', C.nextName(list.map((x) => x.name), (cur.name || 'Scene') + ' copy'), 'Save copy'); if (!name) return;
    const site = siteOf(); await save(true); SE.carry = capture();
    return newScene({ name, size: Math.round(S.width), relief: (o && o.relief) || (site && site.landform === 'gentle' ? 'gentle' : 'flat') });
  }
  /** Lay the same objects on flat or gently rolling ground (a site of its own: a project is its terrain's). */
  async function setRelief(r) {
    const site = siteOf(), now = site && site.landform === 'gentle' ? 'gentle' : 'flat'; if (r === now) return;
    if (!site) { toast('The terrain of this project is not an empty site: open it in Studio to shape it'); return; }
    const P = PJ(), cur = P && P.current(); await save(true); SE.carry = capture();
    return newScene({ name: (cur && cur.name ? cur.name : 'Scene') + (r === 'gentle' ? ' (rolling)' : ' (flat)'), size: Math.round(S.width), relief: r });
  }

  /* ---------------------------------------------------------------- the ground's surface */
  const GROUND_LAYER = 2; // app.js GROUND_LAYERS[2]: grass and open ground, what an empty site is surfaced with
  let groundNow = 'grass';
  function applyGround() {
    const p = PJ() && PJ().current(), want = (p && p.meta && p.meta.ground) || 'grass'; if (typeof S !== 'undefined') S.gridLines = !!(p && p.meta && p.meta.grid); // Show grid: the lines over any surface (app.js uGridLines)
    if (typeof S !== 'undefined') S.block = SE.on && !!(p && p.meta && p.meta.block); // the block model (blockmodel.js): here only, never in Studio
    if (want === groundNow || typeof setGroundLayer !== 'function') return;
    const grid = want === 'grid'; if (typeof S !== 'undefined') { S.groundGrid = grid; if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; } // grid only: no texture to lay, the shader rules the ground (app.js uGridOnly)
    const was = groundNow; groundNow = want; if (grid) return; if (was === 'grid' && want === 'grass') { try { setGroundLayer(GROUND_LAYER, null); } catch (e) { /* */ } return; }
    try { setGroundLayer(GROUND_LAYER, want === 'grass' ? null : C.groundFile(want)); } catch (e) { console.warn('[scene editor] ground', e); }
  }
  /** Show grid: the 1 m and 10 m lines over whatever surface the ground has, kept with the scene (project.meta.grid). */
  const gridOn = () => { const p = PJ() && PJ().current(); return !!(p && p.meta && p.meta.grid); };
  function setGrid(on) { const P = PJ(), p = P && P.current(); if (!p) return; on = on == null ? !gridOn() : !!on; p.meta = { ...(p.meta || {}) }; if (on) p.meta.grid = true; else delete p.meta.grid; P.touch(); applyGround(); renderView(); later(); }
  /** Block model: the scene drawn as a block cut out of the ground on a plain backdrop (blockmodel.js), kept with the scene (project.meta.block). */
  const blockOn = () => { const p = PJ() && PJ().current(); return !!(p && p.meta && p.meta.block); };
  function setBlock(on, quiet) { const P = PJ(), p = P && P.current(); if (!p) return; on = on == null ? !blockOn() : !!on; p.meta = { ...(p.meta || {}) }; if (on) p.meta.block = true; else delete p.meta.block; P.touch(); applyGround(); renderView(); later();
    if (!quiet) toast(on ? 'Block model · the scene as a block cut out of the terrain' : 'The scene in its country, under its sky'); }
  function setGround(id) { const P = PJ(), p = P && P.current(); if (!p) return; p.meta = { ...(p.meta || {}), ground: id }; P.touch(); applyGround(); later(); toast('Terrain: ' + (C.GROUNDS.find((g) => g.id === id) || { name: id }).name); }
  // A project that is not a scene gets the engine's own ground back.
  window.addEventListener('ozone-project', (e) => { if (!e.detail || e.detail.reason !== 'open') return; setTimeout(() => { const p = PJ() && PJ().current(); if (typeof S !== 'undefined' && !(p && p.meta && p.meta.grid)) S.gridLines = false; if (!(p && p.meta && p.meta.ground) && groundNow !== 'grass' && typeof setGroundLayer === 'function') { groundNow = 'grass'; if (typeof S !== 'undefined') { S.groundGrid = false; S.gridLines = false; } try { setGroundLayer(GROUND_LAYER, null); } catch (err) { /* */ } } }, 50); });

  /* ---------------------------------------------------------------- light */
  function setLight(id) {
    const L = C.LIGHTS.find((x) => x.id === id), A = window.AtmosphereStudio; if (!L) return;
    if (A && A.set) A.set(L.sky, { keepHour: L.hour != null }); if (L.hour != null) setHour(L.hour); toast('Light: ' + L.name);
  }
  function setHour(h) { const s = $('sunSlider'); if (!s) return; s.value = String(h); s.dispatchEvent(new Event('input', { bubbles: true })); }
  const hourNow = () => (typeof S !== 'undefined' && Number.isFinite(S.hour) ? S.hour : 12);

  /* ---------------------------------------------------------------- tools */
  const T = () => TE() || {};
  const LAND = () => window.OzoneSceneLand || null;
  const landTool = (t) => t === 'sculpt' || t === 'water';
  function toolNow() {
    if (LAND() && landTool(LAND().tool())) return LAND().tool();
    const so = SO(), t = T().activeTool ? T().activeTool() : null;
    if (t === 'scatter') return so && so.erasing && so.erasing() ? 'erase' : 'scatter'; if (t === 'place') return 'place';
    if (t === 'select') { const m = so && so.mode ? so.mode() : 'select'; return m === 'select' ? 'select' : m; } return t || 'none';
  }
  /** Take a tool up: select, move, rotate, scale, place, scatter, erase. */
  function useTool(t) {
    const so = SO(), E = T(); if (!so || !E.setTool) return;
    if (landTool(t)) { if (!LAND()) { toast('Shaping the terrain did not load'); return; } if (so.disarm) so.disarm(); if (so.setErase) so.setErase(false); if (E.activeTool() !== 'select') E.setTool('select'); if (so.setMode) so.setMode('select');
      if (!LAND().begin(t)) return; SE.tool = t; renderTools(); renderOpts(); hint(); return; }
    if (LAND() && LAND().tool()) LAND().end();
    const want = t === 'erase' ? 'scatter' : t === 'move' || t === 'rotate' || t === 'scale' ? 'select' : t;
    if (want === 'place' && !SE.asset) { toast('Pick an asset in the palette first'); t = 'select'; return useTool('select'); }
    if (E.activeTool() !== want) E.setTool(want);
    if (so.setErase) so.setErase(t === 'erase');
    if (t === 'select' || t === 'move' || t === 'rotate' || t === 'scale') { if (so.setMode) so.setMode(t); }
    if (t === 'place' && SE.asset && so.armed && so.armed() !== SE.asset) so.arm(SE.asset);
    if (t === 'scatter') brushApply(true);
    if (t === 'grass') { if (!window.GrassPaint) { toast('The grass brush did not load'); return useTool('select'); } if (typeof S !== 'undefined' && (S.groundGrid || S.bare)) toast('Grass is not drawn on this ground surface: pick one under Surface to see it'); }
    SE.tool = t; renderTools(); renderOpts(); hint();
  }
  /** Take an asset in hand: Place it, or (with the scatter brush in hand) brush it; `add` puts it in the brush's mix. */
  function takeAsset(id, add) {
    const so = SO(); if (!so || !id) return; if (!so.placeable(id)) { toast('That asset cannot be placed yet' + (String(id).startsWith('imp:') ? ': its model is still being read' : '')); return; }
    SE.asset = id; keep();
    if (SE.tool === 'scatter') { brushApply(true, add ? id : null); renderPalSel(); renderOpts(); return; }
    useTool('place'); if (so.armed() !== id) so.arm(id); renderPalSel(); if (SE.drawer && root.dataset.layout === 'phone') { SE.drawer = false; root.classList.remove('drawer'); }
  }
  const labelOf = (id) => { const e = SE.list.find((x) => x.id === id); if (e) return e.name; const R = SO() && SO().resolve(id); return R ? R.label : id; };
  /** The scatter brush's size and density (paint.js) and rules (sceneobjects.js), from SE.brush; the asset in hand (and any `add`) is its mix. */
  function brushApply(withPalette, add) {
    const B = SE.brush, so = SO(); if (typeof PAINT !== 'undefined') { const r = $('bpSize'); if (r) { r.value = B.radius; r.dispatchEvent(new Event('input', { bubbles: true })); } else PAINT.radius = B.radius; const a = $('bdAmount'); if (a) { a.value = B.density; a.dispatchEvent(new Event('input', { bubbles: true })); } else PAINT.amount = B.density; }
    if (!so || !so.setRules) return; let pal = null;
    if (withPalette) { const cur = so.rules().palette, has = (k) => cur.some((p) => p.key === k);
      if (add) pal = has(add) ? cur : cur.concat([{ key: add, weight: 1, label: labelOf(add) }]); else if (SE.asset && !(cur.length === 1 && cur[0].key === SE.asset)) pal = [{ key: SE.asset, weight: 1, label: labelOf(SE.asset) }]; }
    so.setRules(C.rulesOf(B, pal || undefined));
  }

  /* ---------------------------------------------------------------- one Undo for objects and ground */
  // Two histories: the objects' (sceneobjects.js) and the ground's and water's (sceneland.js). Their steps are taken back in the
  // order they were made: each new step notes which history it went to.
  SE.order = []; SE.redoOrder = []; SE.undoing = false;
  const noteStep = (kind) => (e) => { if (e.detail !== 'history' || SE.undoing) return; SE.order.push(kind); if (SE.order.length > 400) SE.order.shift(); SE.redoOrder.length = 0; later(); };
  window.addEventListener('ozone-scene', noteStep('scene')); window.addEventListener('ozone-land', noteStep('land'));
  const hist = (k) => (k === 'land' ? LAND() : SO());
  const canU = (k) => { const h = hist(k); return !!(h && h.canUndo()); }, canR = (k) => { const h = hist(k); return !!(h && h.canRedo()); };
  function stepBack(from, to, can, run) {
    while (from.length) { const k = from.pop(); if (!can(k)) continue; SE.undoing = true; try { run(k); } finally { SE.undoing = false; } to.push(k); later(); return true; }
    for (const k of ['scene', 'land']) if (can(k)) { SE.undoing = true; try { run(k); } finally { SE.undoing = false; } to.push(k); later(); return true; } return false;
  }
  const undoAny = () => stepBack(SE.order, SE.redoOrder, canU, (k) => hist(k).undo());
  const redoAny = () => stepBack(SE.redoOrder, SE.order, canR, (k) => hist(k).redo());
  function nextUndo() { for (let i = SE.order.length - 1; i >= 0; i--) { const k = SE.order[i]; if (canU(k)) return k === 'land' ? LAND().peek() : SO().history().next; } return canU('scene') ? SO().history().next : canU('land') ? LAND().peek() : ''; }
  const canRedoAny = () => canR('scene') || canR('land');

  /* ---------------------------------------------------------------- the top bar */
  function renderTools() {
    const t = toolNow(), so = SO(), n = so ? so.selection().length : 0, mode = typeof S !== 'undefined' ? S.mode : '';
    for (const b of [...top.querySelectorAll('[data-act]'), ...rail.querySelectorAll('[data-act]')]) {
      const a = b.dataset.act, on = a === t || (a === mode && /^(orbit|fly|walk)$/.test(a)); b.classList.toggle('on', on); if (/^(select|move|rotate|scale|place|scatter|erase|sculpt|water|orbit|fly|walk)$/.test(a)) b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (a === 'dup' || a === 'del') b.disabled = !n; if (a === 'undo') { const nx = nextUndo(); b.disabled = !nx; b.title = 'Undo' + (nx ? ': ' + nx : '') + ' (Ctrl+Z)'; } if (a === 'redo') b.disabled = !canRedoAny();
      if (a === 'place') b.disabled = !SE.asset;
    }
  }
  function hint() { const t = toolNow(); q('ozseHint').textContent = C.TOOL_HINT[t] || ''; }
  function onAct(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, so = SO(); e.stopPropagation();
    switch (a) {
      case 'home': leave('home'); break; case 'drawer': toggleDrawer(); break; case 'sheet': toggleSheet(); break;
      case 'select': case 'move': case 'rotate': case 'scale': case 'place': case 'scatter': case 'erase': case 'grass': case 'sculpt': case 'water': useTool(a !== 'select' && toolNow() === a ? 'select' : a); break; // a second click on the tool in use puts it down
      case 'dup': so.duplicate(null, 2, 0); break; case 'del': so.remove(); break; case 'undo': undoAny(); break; case 'redo': redoAny(); break; case 'frame': frameAll(); break;
      case 'orbit': case 'fly': case 'walk': if (typeof navigateStudio === 'function') navigateStudio(a); setTimeout(renderTools, 50); break;
      case 'ground': showMenu(b, groundMenu()); break; case 'surface': showMenu(b, surfaceMenu()); break; case 'light': showMenu(b, lightMenu()); break; case 'export': showMenu(b, exportMenu()); break;
      case 'save': save(); break; case 'saveas': saveAs(); break; case 'open': openDialog(); break; case 'studio': leave('studio'); break;
    }
    renderTools();
  }
  top.addEventListener('click', onAct); rail.addEventListener('click', onAct); shelf.addEventListener('click', (e) => { if (e.target.closest('[data-act=drawer]')) onAct(e); });
  const nameIn = q('ozseName');
  function nameSync() { const p = PJ() && PJ().current(); if (document.activeElement !== nameIn) nameIn.value = p ? p.name : ''; }
  nameIn.addEventListener('change', () => { const P = PJ(); if (P && P.rename && nameIn.value.trim()) { P.rename(nameIn.value.trim()); if (SH.refresh) SH.refresh(); } });
  nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') nameIn.blur(); });
  function frameAll(quiet) {
    const so = SO(); if (!so) return;
    // orbit pitch is negative looking down (app.js keeps it in −1.4…−0.04): a scene reads best from a little above
    const tilt = () => { if (typeof S !== 'undefined' && S.mode === 'orbit' && !(S.camera.pitch <= -0.3)) S.camera.pitch = -0.5; };
    if (so.selection().length) { so.frame(); return tilt(); } if (so.list().length) { so.frame([]); return tilt(); }
    if (TE() && TE().setOrbitView) TE().setOrbitView(-0.5, quiet ? 42 : 48, 0.7, 0, 0); // an empty site: the middle of it, from a little above
  }

  /* ---------------------------------------------------------------- the view's corner: the axes, Top and 3D, the grid */
  // The axis gizmo is the camera's turn drawn small: each world axis as the view sees it (X red, Y green, Z blue, as TreeGen
  // colours them), the nearer end over the farther. A tap on an axis's end swings the orbit round to look along it: Y from the
  // top, X from the side, Z from the front. The view stays perspective: an orthographic camera would mean another projection
  // in app.js's draw, its picking rays (rayDir, surfaceHit), its sky and its culling, and in sceneobjects.js, so it is left out.
  const AXES = [{ k: 'x', col: '#ff5d5d', v: [1, 0, 0] }, { k: 'y', col: '#7ad66b', v: [0, 1, 0] }, { k: 'z', col: '#4d8dff', v: [0, 0, 1] }];
  let axisSig = '', axisEnds = [], glide = 0;
  function axisDraw() {
    if (!SE.on || typeof getCameraView !== 'function') return; let v; try { v = getCameraView(); } catch (e) { return; }
    const sig = [v[0], v[1], v[2], v[4], v[5], v[6], v[8], v[9], v[10]].map((x) => x.toFixed(3)).join(',') + root.dataset.layout; if (sig === axisSig) return; axisSig = sig;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = axisCv.clientWidth || 96, px = Math.round(W * dpr); if (axisCv.width !== px) { axisCv.width = px; axisCv.height = px; }
    const g = axisCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, W); const c = W / 2, R = W * 0.34;
    // the view matrix's columns are the world axes in the camera's frame: x right, y up, z towards the eye
    const ends = []; for (const A of AXES) { const i = A.k === 'x' ? 0 : A.k === 'y' ? 4 : 8, sx = v[i], sy = v[i + 1], sz = v[i + 2];
      ends.push({ k: A.k, pos: true, col: A.col, x: c + sx * R, y: c - sy * R, z: sz }, { k: A.k, pos: false, col: A.col, x: c - sx * R, y: c + sy * R, z: -sz }); }
    ends.sort((a, b) => a.z - b.z); axisEnds = ends;
    for (const e of ends) { if (e.pos) { g.beginPath(); g.moveTo(c, c); g.lineTo(e.x, e.y); g.lineWidth = 2.5; g.strokeStyle = e.col; g.stroke(); } }
    for (const e of ends) { g.beginPath(); g.arc(e.x, e.y, e.pos ? 9 : 6, 0, Math.PI * 2); if (e.pos) { g.fillStyle = e.col; g.fill(); g.font = '700 10px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0b1513'; g.fillText(e.k.toUpperCase(), e.x, e.y + 0.5); } else { g.fillStyle = e.col + '40'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = e.col; g.stroke(); } }
  }
  function axisLoop() { if (!SE.on) return; axisDraw(); requestAnimationFrame(axisLoop); }
  /** Swing the orbit to a yaw and pitch (radians) over a third of a second; the point it turns round stays. */
  function viewTo(yaw, pitch) {
    if (typeof S === 'undefined') return; if (S.mode !== 'orbit' && typeof navigateStudio === 'function') navigateStudio('orbit'); const c = S.camera, y0 = c.yaw, p0 = c.pitch, t0 = performance.now(), my = glide = (glide || 0) + 1;
    const dy = ((yaw - y0) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; // the short way round
    const step = (t) => { if (glide !== my) return; const k = Math.min(1, (t - t0) / 340), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; c.yaw = y0 + dy * e; c.pitch = p0 + (pitch - p0) * e; if (k < 1) requestAnimationFrame(step); else { renderTools(); } };
    requestAnimationFrame(step);
  }
  const TOP_PITCH = -1.55; // straight down, all but: the orbit's look-at needs a horizontal to turn round
  function lookAlong(k, pos) {
    const yaw = typeof S !== 'undefined' ? S.camera.yaw : 0;
    if (k === 'y') return viewTo(yaw, TOP_PITCH); // from below is under the ground: the top, either way
    if (k === 'x') return viewTo(pos ? Math.PI / 2 : -Math.PI / 2, -0.06); return viewTo(pos ? 0 : Math.PI, -0.06);
  }
  axisCv.addEventListener('click', (e) => {
    const r = axisCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 18 * 18;
    for (let i = axisEnds.length - 1; i >= 0; i--) { const a = axisEnds[i], d = (a.x - x) ** 2 + (a.y - y) ** 2; if (d < bd - (a.pos ? 30 : 0)) { bd = d; best = a; } } // the nearer, labelled end wins a close call
    if (best) { lookAlong(best.k, best.pos); toast(best.k === 'y' ? 'Top view' : (best.k === 'x' ? 'Side view, along X' : 'Front view, along Z') + (best.pos ? '' : ' (from the far side)')); }
  });
  viewctl.addEventListener('click', (e) => { const b = e.target.closest('.ozse-vb'); if (!b) return; e.stopPropagation();
    if (b.dataset.view === 'top') viewTo(typeof S !== 'undefined' ? S.camera.yaw : 0, TOP_PITCH); else if (b.dataset.view === 'persp') viewTo(0.7, -0.5); else if (b.dataset.view === 'grid') setGrid(); else if (b.dataset.view === 'block') setBlock(); });
  function renderView() { const b = viewctl.querySelector('[data-view=grid]'), on = gridOn(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    const k = viewctl.querySelector('[data-view=block]'), bo = blockOn(); k.classList.toggle('on', bo); k.setAttribute('aria-pressed', String(bo)); }

  /* ---------------------------------------------------------------- menus */
  function showMenu(anchor, items) {
    menu.replaceChildren(...items.map((it) => (it === '-' ? el('hr') : typeof it === 'string' ? el('div', { class: 'ozse-menu-h', text: it }) : it.node ? it.node
      : el('button', { type: 'button', role: 'menuitem', class: it.on ? 'on' : '', disabled: it.disabled, title: it.title || null, onclick: () => { menu.hidden = true; it.act(); } }, el('span', { text: it.label }), it.note ? el('small', { text: it.note }) : null))));
    menu.hidden = false; const r = anchor.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.max(6, Math.min(window.innerWidth - mw - 6, r.left)) + 'px'; menu.style.top = Math.min(window.innerHeight - mh - 6, r.bottom + 4) + 'px';
    const f = menu.querySelector('button:not([disabled])'); if (f) f.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; }, true);
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); menu.hidden = true; } });
  /** The ground's surface: a picture of each, and Grid only. */
  function surfaceMenu() {
    const p = PJ() && PJ().current(), g = (p && p.meta && p.meta.ground) || 'grass';
    const grid = el('div', { class: 'ozse-surf', role: 'group', 'aria-label': 'Ground surface' }, ...C.GROUNDS.map((x) => el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(x.id === g), class: 'ozse-surf-b' + (x.id === g ? ' on' : ''), title: x.about || x.name,
      onclick: () => { menu.hidden = true; setGround(x.id); } }, x.id === 'grid' ? el('span', { class: 'ozse-surf-pic grid' }) : el('img', { class: 'ozse-surf-pic', src: C.groundFile(x.id), alt: '', loading: 'lazy', draggable: 'false' }), el('span', { text: x.name }))));
    return ['Surface', { node: grid }, '-', { label: (gridOn() ? '✓ ' : '') + 'Show grid', note: 'lines every 1 m and 10 m over the surface', on: gridOn(), act: () => setGrid() }];
  }
  function groundMenu() {
    const Ld = LAND();
    if (!Ld) { const site = siteOf(), rel = site && site.landform === 'gentle' ? 'gentle' : 'flat';
      return ['The lie of the land', ...C.RELIEFS.map((r) => ({ label: r.name, note: r.id === rel ? 'now' : r.about + ' · a new site, with everything placed carried over', on: r.id === rel, disabled: !site, act: () => setRelief(r.id) }))]; }
    // The undulation: a relief laid over the site, under what has been sculpted; everything placed stays, on the new ground.
    const R = Ld.relief(), now = Ld.core.reliefName(R);
    const slider = (label, key, min, max, step, unit, title) => { const i = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label }); i.value = R[key]; const o = el('output', { text: R[key] + unit });
      i.addEventListener('input', () => { o.textContent = (+i.value) + unit; }); i.addEventListener('change', () => { Ld.setRelief({ [key]: +i.value, ...(key === 'amp' && R.amp === 0 ? { size: 140 } : {}) }, label + ' of the relief'); });
      return { node: el('label', { class: 'ozse-hour', title }, el('span', { text: label }), i, o) }; };
    const shuffle = { label: 'Shuffle the undulation', note: 'another lie of the land like this one · what you sculpted and placed stays', act: () => { Ld.shuffle(); toast('A new lie of the land · Undo brings the last one back'); } };
    const F = Ld.form ? Ld.form() : null, FK = Ld.core.FORM_KINDS || [], FN = (window.HRDEMSculpt && HRDEMSculpt.FORMS) || {}, side = typeof S !== 'undefined' ? Math.max(S.width, S.depth) : 250;
    const forms = Ld.setForm ? ['Landform', { label: 'None', note: F ? 'level ground under the relief' : 'now', on: !F, act: () => Ld.setForm(null, 'No landform') },
      ...FK.map((k) => ({ label: (FN[k] && FN[k].name) || k, note: F && F.kind === k ? 'now' : (FN[k] && FN[k].about) || '', on: !!F && F.kind === k, act: () => Ld.setForm({ kind: k, ...(F ? {} : { amp: +(side * 0.09).toFixed(1), depth: +(side * 0.03).toFixed(1), seed: 1 + Math.floor(Math.random() * 99999) }) }, 'Landform: ' + ((FN[k] && FN[k].name) || k)) })),
      ...(F ? [{ label: 'Shuffle the landform', note: 'another like it', act: () => Ld.shuffleForm() }] : []), '-'] : [];
    return [...forms, 'The lie of the land', shuffle, ...Ld.core.RELIEFS.map((r) => ({ label: r.name, note: r.id === now ? 'now' : r.about, on: r.id === now, act: () => Ld.setRelief({ amp: r.amp, size: r.size }, 'Relief: ' + r.name) })),
      slider('Height', 'amp', 0, 30, 0.1, ' m', 'How high the swells rise and how deep the hollows go'), slider('Spacing', 'size', 20, 400, 5, ' m', 'How far apart the swells are')];
  }
  function lightMenu() {
    const A = window.AtmosphereStudio, now = A && A.state ? A.state.preset : '';
    const slider = el('label', { class: 'ozse-hour' }, el('span', { text: 'Hour' }), (() => { const i = el('input', { type: 'range', min: '0', max: '24', step: '0.5', 'aria-label': 'Hour of the day' }); i.value = hourNow(); const o = el('output', { text: C.hourText(hourNow()) }); i.addEventListener('input', () => { setHour(+i.value); o.textContent = C.hourText(+i.value); }); setTimeout(() => i.after(o), 0); return i; })());
    return ['Lighting', ...C.LIGHTS.map((L) => ({ label: L.name, note: L.hour != null ? C.hourText(L.hour) : '', on: now === L.sky && (L.hour == null || Math.abs(hourNow() - L.hour) < 0.3), act: () => setLight(L.id) })), '-', { node: slider },
      { label: 'Atmosphere Studio…', note: 'every sky, weather and its settings', act: () => { leave('studio'); setTimeout(() => window.AtmosphereStudio && AtmosphereStudio.show(true), 100); } }];
  }
  function exportMenu() {
    return ['Export', { label: 'Project file (.ozone.json)', note: 'the whole scene, to open again here or on another device', act: () => { const P = PJ(); if (P && P.exportFile) save(true).then(() => P.exportFile()); } },
      { label: 'Picture of the view (PNG)', note: 'what the viewport shows now', act: () => { const b = $('captureButton'); if (b) b.click(); else toast('Capture is not available'); } },
      { label: '3D model (GLB)', note: 'not yet: a whole scene cannot be written as GLB', disabled: true, act: () => {} }];
  }

  /* ---------------------------------------------------------------- dialogs: a name, the list of scenes */
  function dialog(title, sub, body, cls) {
    $('ozseDlg')?.remove(); const c = el('div', { id: 'ozseDlg', class: 'oz-chooser ozse-dlg ' + (cls || ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const card = el('div', { class: 'oz-chooser-card' }, el('div', { class: 'oz-chooser-head' }, el('div', {}, el('div', { class: 'eyebrow', text: 'SCENE EDITOR' }), el('h2', { text: title }), sub ? el('p', { text: sub }) : null), el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Close', text: '×', onclick: () => c.remove() })), body);
    c.append(card); c.addEventListener('click', (e) => { if (e.target === c) c.remove(); }); c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') c.remove(); }); c.addEventListener('keyup', (e) => e.stopPropagation());
    document.body.append(c); return c;
  }
  function ask(title, sub, value, okText) {
    return new Promise((ok) => {
      const i = el('input', { type: 'text', maxlength: '80', value: value || '', 'aria-label': 'Name' }), go = () => { const v = i.value.trim(); c.remove(); ok(v || null); };
      const c = dialog(title, sub, el('form', { class: 'ozse-ask', onsubmit: (e) => { e.preventDefault(); go(); } }, el('label', { class: 'ozs-empty-name' }, 'Name ', i), el('div', { class: 'ozse-ask-acts' }, el('button', { type: 'button', class: 'ozh-btn ghost', text: 'Cancel', onclick: () => { c.remove(); ok(null); } }), el('button', { type: 'submit', class: 'ozh-btn', text: okText || 'OK' }))));
      new MutationObserver((m, o) => { if (!c.isConnected) { o.disconnect(); ok(null); } }).observe(document.body, { childList: true }); setTimeout(() => { i.focus(); i.select(); }, 0);
    });
  }
  async function openDialog() {
    const P = PJ(); let list = []; try { list = P ? await P.list() : []; } catch (e) { /* none */ } const scenes = C.scenesOf(list), cur = P && P.current();
    const ago = (t) => (t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    let size = 250, relief = 'flat', tpl = 'blank'; const TPL = LAND() ? LAND().core.TEMPLATES : [];
    const cards = TPL.map((t) => { const cv = el('canvas', { class: 'ozse-tpl-pic', width: '320', height: '210', 'aria-hidden': 'true' });
      const b = el('button', { type: 'button', class: 'ozse-tpl' + (t.id === tpl ? ' on' : ''), role: 'radio', 'aria-checked': String(t.id === tpl), 'data-tpl': t.id, onclick: () => { tpl = t.id; for (const x of b.parentNode.children) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); } groundRow.hidden = tpl !== 'blank'; } }, cv, el('b', { text: t.name }), el('small', { text: t.about }));
      requestAnimationFrame(() => templatePicture(cv, t.id)); return b; });
    const nm = el('input', { type: 'text', maxlength: '80', value: C.nextName(list.map((x) => x.name)), 'aria-label': 'Name of the new scene' });
    const seg = (opts, get, set) => el('div', { class: 'oz-seg' }, opts.map(([v, t]) => { const b = el('button', { type: 'button', class: get() === v ? 'on' : '', text: t, onclick: () => { set(v); for (const x of b.parentNode.children) x.classList.toggle('on', x === b); } }); return b; }));
    const groundRow = el('div', { class: 'ozse-new-row' }, el('span', { text: 'Ground' }), seg(C.RELIEFS.map((r) => [r.id, r.name]), () => relief, (v) => { relief = v; }));
    const body = el('div', { class: 'ozse-open' },
      el('div', { class: 'ozse-new' }, el('h3', { text: 'NEW SCENE' }), el('label', { class: 'ozs-empty-name' }, 'Name ', nm),
        el('div', { class: 'ozse-new-row' }, el('span', { text: 'Site' }), seg([[100, '100 m'], [250, '250 m'], [500, '500 m'], [1000, '1 km']], () => size, (v) => { size = v; })),
        cards.length ? el('div', { class: 'ozse-tpls', role: 'radiogroup', 'aria-label': 'Start from' }, cards) : null,
        groundRow,
        el('button', { type: 'button', class: 'ozh-btn', text: 'Create scene', onclick: () => { dlg.remove(); newScene({ name: nm.value.trim() || 'Scene', size, relief: tpl === 'blank' ? relief : 'flat', template: tpl === 'blank' ? null : tpl }); } })),
      el('h3', { text: 'YOUR SCENES' }),
      scenes.length ? el('div', { class: 'ozse-scenes' }, scenes.map((p) => el('button', { type: 'button', class: 'oz-recent' + (cur && cur.id === p.id ? ' on' : ''), onclick: () => { dlg.remove(); openProject(p.id); } },
        el('span', { class: 'oz-recent-pic' }, p.thumb ? el('img', { src: p.thumb, alt: '', loading: 'lazy' }) : el('span', { class: 'oz-recent-ic', html: icon('scene', 26) })), el('b', { text: p.name || 'Untitled' }),
        el('small', { text: (p.terrain ? Math.round(p.terrain.width) + ' m site' : '') + (cur && cur.id === p.id ? ' · open now' : '') }), el('small', { class: 'dim', text: ago(p.opened || p.updated) }))))
        : el('p', { class: 'oz-empty', text: 'No scenes yet: the one you make is kept in this browser and listed here and on Home.' }));
    const dlg = dialog('Open a scene', 'Scenes are projects on an empty site. Each is saved as it changes.', body, 'wide');
  }
  /** A template's picture on a card: its own landform as a small block model (sceneland.js blockPicture), drawn once. */
  function templatePicture(cv, id) {
    const L = LAND(), SCU = window.HRDEMSculpt; if (!L || !SCU || !SCU.formAt) return; const K = L.core, plan = K.templatePlan(id, 250, 7); if (!plan) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = 320, h = 210; cv.width = w * dpr; cv.height = h * dpr; const x = cv.getContext('2d'); if (!x) return; x.scale(dpr, dpr);
    const pic = K.blockPicture(K.templateGrid(plan, 250, 44, SCU), w, h, plan.ground), s = pic.shadow, g = x.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.rx); g.addColorStop(0, 'rgba(20,24,28,.42)'); g.addColorStop(1, 'rgba(20,24,28,0)');
    x.save(); x.translate(0, s.y); x.scale(1, s.ry / s.rx); x.translate(0, -s.y); x.fillStyle = g; x.beginPath(); x.arc(s.x, s.y, s.rx, 0, 7); x.fill(); x.restore();
    for (const q of pic.polys) { const col = 'rgba(' + q.c[0] + ',' + q.c[1] + ',' + q.c[2] + ',' + q.a + ')'; x.fillStyle = col; x.beginPath(); x.moveTo(q.p[0], q.p[1]); for (let i = 2; i < q.p.length; i += 2) x.lineTo(q.p[i], q.p[i + 1]); x.closePath(); x.fill(); if (q.a === 1) { x.strokeStyle = col; x.lineWidth = 0.7; x.stroke(); } }
  }
  function busy(msg) { let b = $('ozseBusy'); if (!msg) { if (b) b.remove(); return; } if (!b) { b = el('div', { id: 'ozseBusy', class: 'ozse-busy', role: 'status' }); document.body.append(b); } b.textContent = msg; }

  /* ---------------------------------------------------------------- the palette */
  async function loadPalette(force) {
    const A = AUI(), so = SO(); if (!A || !so) return; if (SE.loaded && !force) return renderPalette(); SE.loaded = true;
    try {
      const entries = await A.entries(), meta = window.VegTrees && VegTrees.speciesMeta ? (s) => { try { return VegTrees.speciesMeta(s); } catch (e) { return null; } } : null;
      SE.list = C.paletteEntries(entries, meta, (id) => { try { return so.placeable(id); } catch (e) { return false; } });
    } catch (e) { console.warn('[scene editor] palette', e); SE.list = []; SE.loaded = false; }
    renderPalette();
  }
  window.addEventListener('ozone-assets-changed', () => { SE.loaded = false; if (SE.on) loadPalette(true); });
  function renderCats() {
    SE.favs = AUI() && AUI().favourites ? AUI().favourites() : new Set(); const n = C.catCounts(SE.list, SE.favs);
    q('ozseCats').replaceChildren(...C.CATS.filter((c) => c.id === 'all' || c.id === 'favs' || n[c.id]).map((c) => el('button', { type: 'button', role: 'tab', class: 'ozse-chip' + (SE.cat === c.id ? ' on' : ''), 'aria-selected': String(SE.cat === c.id), 'data-cat': c.id, onclick: () => { SE.cat = c.id; SE.region = ''; keep(); renderPalette(); } }, c.name, el('small', { text: String(n[c.id] || 0) }))));
    const showR = SE.cat === 'trees', row = q('ozseRegionRow'); row.hidden = !showR;
    if (showR) { const sel = q('ozseRegion'), R = C.regionsOf(SE.list.filter((e) => e.cats.includes('trees'))); sel.replaceChildren(el('option', { value: '', text: 'Anywhere' }), ...R.map(([r, k]) => el('option', { value: r, text: C.regionName(r) + ' (' + k + ')' }))); sel.value = SE.region; }
  }
  q('ozseRegion').addEventListener('change', (e) => { SE.region = e.target.value; renderPalette(); });
  // The shelf's own controls: the size of the pictures, pictures or a list, folded down to its header, and its height (its top edge).
  function shelfLook() {
    const grid = q('ozseGrid'); grid.style.setProperty('--ozse-card', SE.card + 'px'); grid.classList.toggle('list', SE.view === 'list'); q('ozseCard').value = String(SE.card);
    for (const b of shelf.querySelectorAll('.ozse-vseg [data-view]')) { const on = b.dataset.view === SE.view; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    const sh = shelf.querySelector('[data-shelf=shut]'); sh.title = SE.shelfShut ? 'Open the shelf' : 'Fold the shelf down to this row'; sh.setAttribute('aria-label', SE.shelfShut ? 'Open the shelf' : 'Fold the shelf'); sh.setAttribute('aria-expanded', String(!SE.shelfShut));
  }
  q('ozseCard').addEventListener('input', (e) => { SE.card = +e.target.value; q('ozseGrid').style.setProperty('--ozse-card', SE.card + 'px'); }); q('ozseCard').addEventListener('change', keep);
  shelf.querySelector('.ozse-vseg').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (!b) return; e.stopPropagation(); SE.view = b.dataset.view; keep(); shelfLook(); });
  shelf.querySelector('[data-shelf=shut]').addEventListener('click', (e) => { e.stopPropagation(); if (root.dataset.layout === 'phone') { toggleDrawer(false); return; } SE.shelfShut = !SE.shelfShut; keep(); shelfLook(); layout(); });
  { const grip = shelf.querySelector('.ozse-grip'); let drag = null;
    grip.addEventListener('pointerdown', (e) => { if (root.dataset.layout === 'phone') return; e.preventDefault(); e.stopPropagation(); try { grip.setPointerCapture(e.pointerId); } catch (err) { /* */ } if (SE.shelfShut) { SE.shelfShut = false; shelfLook(); } drag = { y: e.clientY, h: shelf.getBoundingClientRect().height, id: e.pointerId }; grip.classList.add('on'); });
    grip.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; SE.shelfH = clampN(drag.h + (drag.y - e.clientY), 120, Math.max(140, window.innerHeight * 0.6)); layout(); });
    const up = (e) => { if (!drag || e.pointerId !== drag.id) return; drag = null; grip.classList.remove('on'); keep(); layout(); window.dispatchEvent(new Event('resize')); };
    grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    grip.addEventListener('dblclick', () => { SE.shelfShut = !SE.shelfShut; keep(); shelfLook(); layout(); }); }
  let qTimer = 0; q('ozseQ').addEventListener('input', (e) => { SE.q = e.target.value; const A = AUI(); if (A && A.thumbs && A.thumbs.typing) A.thumbs.typing(); clearTimeout(qTimer); qTimer = setTimeout(renderPalette, 120); });
  q('ozseQ').addEventListener('keydown', (e) => e.stopPropagation());
  const MAX_CARDS = 240;
  function renderPalette() {
    renderCats(); const list = C.filterPalette(SE.list, { q: SE.q, cat: SE.cat, region: SE.region, favs: SE.favs }), grid = q('ozseGrid'), A = AUI(); shelfLook();
    q('ozsePalN').textContent = SE.list.length ? list.length + ' of ' + SE.list.length : 'reading…';
    if (A && A.thumbs && SE.thumbs && A.thumbs.watch) A.thumbs.watch(); // a fresh watch first: it drops the queue, so the cards below are asked for after it
    grid.replaceChildren(...list.slice(0, MAX_CARDS).map((e) => {
      const glyph = GLYPH[e.cats[0]] || 'cube', on = e.id === SE.asset;
      const pic = el('span', { class: 'ozse-pic', 'data-cat': e.cats[0] }, el('span', { class: 'ozse-glyph', html: icon(glyph, 30) }), el('img', { alt: '', hidden: true, draggable: 'false' }));
      const card = el('div', { class: 'ozse-card' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on), tabindex: '0', draggable: 'true', 'data-id': e.id, title: e.name + (e.latin ? ' — ' + e.latin : '') + '\nClick to take it in hand · drag it onto the view to drop it there' },
        pic, el('span', { class: 'ozse-card-t' }, el('b', { text: e.name }), el('small', { text: e.latin || e.sub })),
        el('button', { type: 'button', class: 'ozse-star' + (SE.favs.has(e.id) ? ' on' : ''), 'aria-label': SE.favs.has(e.id) ? 'Remove from favourites' : 'Add to favourites', 'aria-pressed': String(SE.favs.has(e.id)), html: icon('star', 13) }));
      if (A && A.thumbs && SE.thumbs) { try { A.thumbs.want(e.entry, pic.querySelector('img'), pic); } catch (err) { /* no picture */ } }
      return card;
    }), ...(list.length > MAX_CARDS ? [el('p', { class: 'ozse-more', text: `${list.length - MAX_CARDS} more: search or pick a category to narrow the list` })] : []), ...(!list.length ? [el('p', { class: 'ozse-more', text: SE.list.length ? 'Nothing matches.' : 'Reading the catalogue…' })] : []));
    renderHand();
  }
  // a picture that arrives shows over the glyph
  new MutationObserver((ms) => { for (const m of ms) if (m.target.tagName === 'IMG' && !m.target.hidden) m.target.parentNode.classList.add('has'); }).observe(pal, { subtree: true, attributes: true, attributeFilter: ['hidden', 'src'] });
  function renderPalSel() { for (const c of q('ozseGrid').querySelectorAll('.ozse-card')) { const on = c.dataset.id === SE.asset; c.classList.toggle('on', on); c.setAttribute('aria-selected', String(on)); } renderHand(); renderTools(); }
  function renderHand() {
    const h = q('ozseHand'); if (!SE.asset) { h.innerHTML = '<small>Tap an asset to take it in hand, or drag it onto the view</small>'; h.classList.remove('has'); return; } h.classList.add('has');
    const so = SO(), mix = SE.tool === 'scatter' && so ? so.rules().palette : [];
    h.innerHTML = `<small>IN HAND</small><b>${esc(labelOf(SE.asset))}</b>` + (mix.length > 1 ? `<small>Brush mix: ${mix.map((p) => esc(p.label || labelOf(p.key))).join(', ')}</small>` : '');
  }
  q('ozseGrid').addEventListener('click', (e) => {
    const star = e.target.closest('.ozse-star'), card = e.target.closest('.ozse-card'); if (!card) return; e.stopPropagation();
    if (star) { const A = AUI(); if (A && A.toggleFavourite) { const on = A.toggleFavourite(card.dataset.id); star.classList.toggle('on', on); star.setAttribute('aria-pressed', String(on)); SE.favs = A.favourites(); if (SE.cat === 'favs') renderPalette(); else renderCats(); } return; }
    takeAsset(card.dataset.id, e.shiftKey || e.ctrlKey || e.metaKey);
  });
  q('ozseGrid').addEventListener('keydown', (e) => { const card = e.target.closest('.ozse-card'); if (!card) return; e.stopPropagation(); if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); takeAsset(card.dataset.id, e.shiftKey); } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); card.nextElementSibling?.focus(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); card.previousElementSibling?.focus(); } });
  // Drag an asset onto the view: it is put down where it is dropped.
  q('ozseGrid').addEventListener('dragstart', (e) => { const card = e.target.closest('.ozse-card'); if (!card) return; e.dataTransfer.setData('text/x-ozone-asset', card.dataset.id); e.dataTransfer.setData('text/plain', card.dataset.id); e.dataTransfer.effectAllowed = 'copy'; });
  const world = $('world');
  world.addEventListener('dragover', (e) => { if (!SE.on) return; const t = e.dataTransfer && e.dataTransfer.types; if (t && [...t].includes('text/x-ozone-asset')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  world.addEventListener('drop', (e) => { if (!SE.on) return; const id = e.dataTransfer.getData('text/x-ozone-asset'); if (!id) return; e.preventDefault(); dropAt(id, e.clientX, e.clientY); });
  /** Put an asset down at a point of the screen (client pixels). → its id, or null off the ground. */
  function dropAt(id, cx, cy) {
    const so = SO(); if (!so || typeof groundAt !== 'function') return null; const r = world.getBoundingClientRect(), g = groundAt((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2);
    if (!g) { toast('Drop it on the terrain'); return null; } SE.asset = id; keep(); const made = so.place(id, g[0], g[1], { jitter: true }); renderPalSel(); return made;
  }

  /* ---------------------------------------------------------------- the brush's options, over the view */
  // The grass brush shows Studio's own brush controls (paint.js #brushTools: size, shape, hardness, and grass.js's
  // #grassBar: type, density, height...), lent to the popover while it is in hand and given back after.
  const brushBox = () => $('brushTools');
  function lendBrush(on) {
    const b = brushBox(); if (!b) return;
    if (on) { if (b.parentNode !== opts) opts.append(b); return; }
    if (b.parentNode === opts) { const home = $('bdOpts'); if (home) home.prepend(b); else (document.getElementById('app') || document.body).append(b); }
  }
  function renderOpts() {
    if (SE.tool === 'grass' && SE.on && brushBox()) { lendBrush(true); opts.hidden = false; opts.classList.add('grass'); opts.classList.remove('land');
      for (const n of [...opts.children]) if (n !== brushBox()) n.remove();
      opts.prepend(el('div', { class: 'ozse-opts-h' }, el('b', { text: 'GRASS BRUSH' }), el('small', { text: 'drag over the terrain · Ctrl+Z undoes a stroke' })));
      return; }
    lendBrush(false); opts.classList.remove('grass');
    if (landTool(SE.tool) && SE.on && LAND()) { opts.hidden = false; opts.classList.add('land'); LAND().render(opts); return; } opts.classList.remove('land');
    const t = SE.tool, show = t === 'scatter' || t === 'erase'; opts.hidden = !show || !SE.on; if (!show) return; const B = SE.brush;
    const row = (label, key, min, max, step, unit, title) => `<label class="ozse-opt" title="${title}"><span>${label}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${B[key]}" /><output>${B[key]}${unit}</output></label>`;
    opts.innerHTML = `<div class="ozse-opts-h"><b>${t === 'erase' ? 'ERASE BRUSH' : 'SCATTER BRUSH'}</b><small>${t === 'erase' ? 'everything under it goes · one undo step a stroke' : esc(SE.asset ? 'brushing ' + labelOf(SE.asset) : 'pick an asset in the palette')}</small></div>` + row('Radius', 'radius', 2, 80, 0.5, ' m', 'The brush’s radius (Shift + wheel, or [ and ])') +
      (t === 'scatter' ? row('Density', 'density', 0.2, 20, 0.2, ' /100 m²', 'How many it tries to drop per 100 m² as it moves') + row('Spacing', 'spacing', 0, 30, 0.5, ' m', 'None nearer than this to another, or to anything already placed') +
        `<label class="ozse-opt two" title="Each one is this many times its size, at random in the range"><span>Size</span><input type="number" data-k="scaleMin" min="0.1" max="5" step="0.05" value="${B.scaleMin}" /><i>to</i><input type="number" data-k="scaleMax" min="0.1" max="5" step="0.05" value="${B.scaleMax}" /><em>×</em></label>` +
        `<label class="ozse-opt check"><input type="checkbox" data-k="turn"${B.turn ? ' checked' : ''} /> Random rotation</label>` : '');
  }
  opts.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; SE.brush = C.normBrush({ ...SE.brush, [k]: v }); const o = e.target.parentNode.querySelector('output'); if (o) o.textContent = SE.brush[k] + (k === 'radius' || k === 'spacing' ? ' m' : k === 'density' ? ' /100 m²' : ''); keep(); brushApply(false); });
  opts.addEventListener('change', (e) => { if (e.target.type === 'number') renderOpts(); });
  for (const ev of ['pointerdown', 'wheel', 'keydown']) opts.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' ? { passive: true } : undefined);
  // the brush resized from the view (Shift + wheel, [ ]) shows here
  setInterval(() => { if (!SE.on || (SE.tool !== 'scatter' && SE.tool !== 'erase') || typeof PAINT === 'undefined') return; if (Math.abs(PAINT.radius - SE.brush.radius) > 0.01) { SE.brush = C.normBrush({ ...SE.brush, radius: PAINT.radius }); keep(); renderOpts(); } }, 600);

  /* ---------------------------------------------------------------- the outliner */
  const PER = 120;
  function renderTree() {
    const so = SO(), core = window.OzoneSceneCore; if (!so || !core) return; const list = so.list(), sel = new Set(so.selection()), groups = core.groupsOf(list, SE.outQ), tree = q('ozseTree');
    q('ozseOutN').textContent = list.length ? list.length.toLocaleString() : '';
    if (!list.length) { tree.innerHTML = '<p class="ozse-none">Nothing placed yet. Tap an asset on the shelf under the view and tap the terrain, drag one onto the view, or brush many with Scatter.</p>'; return; }
    if (!groups.length) { tree.innerHTML = '<p class="ozse-none">Nothing placed matches.</p>'; return; }
    const eye = (hid, what, k) => `<button type="button" class="ozse-eye${hid === 'some' ? ' mixed' : ''}" data-eye="${k}" aria-pressed="${hid === 'all' ? 'false' : 'true'}" title="${hid === 'all' ? 'Show' : 'Hide'} ${esc(what)}" aria-label="${hid === 'all' ? 'Show' : 'Hide'} ${esc(what)}">${icon(hid === 'all' ? 'eyeOff' : 'eye', 15)}</button>`;
    let h = '';
    for (const g of groups) {
      const shut = SE.shut.has(g.key) && !SE.outQ, n = g.items.filter((i) => sel.has(i.id)).length;
      h += `<div class="ozse-g${shut ? ' shut' : ''}" data-key="${esc(g.key)}" role="group"><div class="ozse-row gh${n ? ' has' : ''}${g.hidden === 'all' ? ' off' : ''}" role="treeitem" tabindex="0" aria-expanded="${!shut}" title="Click to select every ${esc(g.label)}"><button type="button" class="ozse-caret" data-fold="1" tabindex="-1" aria-label="${shut ? 'Expand' : 'Collapse'}">${icon('chev', 13)}</button><b>${esc(g.label)}</b><small>${g.items.length}${g.items.length !== g.total ? ' of ' + g.total : ''}</small>${eye(g.hidden, 'every ' + g.label, 'g')}</div>`;
      if (!shut) { g.items.slice(0, PER).forEach((it, k) => { h += `<div class="ozse-row it${sel.has(it.id) ? ' sel' : ''}${it.hidden ? ' off' : ''}" role="treeitem" tabindex="0" aria-selected="${sel.has(it.id)}" data-id="${esc(it.id)}"><span class="ozse-n">${k + 1}</span><span class="ozse-rl">${esc(it.name || it.label)}</span><small>${it.x.toFixed(0)}, ${it.z.toFixed(0)}</small>${eye(it.hidden ? 'all' : 'none', it.name || it.label, 'i')}</div>`; });
        if (g.items.length > PER) h += `<p class="ozse-none small">${g.items.length - PER} more ${esc(g.label)}: find them with the search above, or select them all from the group’s row</p>`; }
      h += '</div>';
    }
    const keepTop = tree.scrollTop; tree.innerHTML = h; tree.scrollTop = keepTop;
  }
  q('ozseTree').addEventListener('click', (e) => {
    const so = SO(); if (!so) return; e.stopPropagation(); const g = e.target.closest('.ozse-g'), key = g && g.dataset.key, items = () => (window.OzoneSceneCore.groupsOf(so.list(), SE.outQ).find((x) => x.key === key) || { items: [] }).items;
    const fold = e.target.closest('[data-fold]'), eyeB = e.target.closest('[data-eye]'), row = e.target.closest('.ozse-row');
    if (fold) { if (SE.shut.has(key)) SE.shut.delete(key); else SE.shut.add(key); return renderTree(); }
    if (eyeB) { const l = eyeB.dataset.eye === 'g' ? items() : [so.get(row.dataset.id)].filter(Boolean); if (l.length) so.hide(l.map((i) => i.id), !l.every((i) => i.hidden)); return; }
    if (!row) return; const how = e.ctrlKey || e.metaKey ? 'toggle' : e.shiftKey ? 'add' : null;
    if (row.dataset.id) { if (!/^(select|move|rotate|scale)$/.test(SE.tool)) useTool('select'); so.select([row.dataset.id], how); } else { if (!/^(select|move|rotate|scale)$/.test(SE.tool)) useTool('select'); so.select(items().map((i) => i.id), how ? 'add' : null); }
  });
  q('ozseTree').addEventListener('dblclick', (e) => { const row = e.target.closest('.ozse-row.it'); if (row && SO()) { SO().select([row.dataset.id]); SO().frame(); } });
  q('ozseTree').addEventListener('keydown', (e) => { const row = e.target.closest('.ozse-row'); if (!row || e.target !== row) return; e.stopPropagation(); if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const rows = [...q('ozseTree').querySelectorAll('.ozse-row')], i = rows.indexOf(row); rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && row.dataset.id) { e.preventDefault(); SO().remove([row.dataset.id]); } });
  let oqT = 0; q('ozseOutQ').addEventListener('input', (e) => { SE.outQ = e.target.value; clearTimeout(oqT); oqT = setTimeout(renderTree, 120); }); q('ozseOutQ').addEventListener('keydown', (e) => e.stopPropagation());

  /* ---------------------------------------------------------------- the inspector */
  const deg = (r) => +((r || 0) * 180 / Math.PI).toFixed(1);
  function speciesOf(it) {
    if (!it) return null; if (it.source === 'veg') { const so = SO(), rec = window.VegApp && VegApp.edits ? (VegApp.edits().data.added || []).find((r) => r.id === it.id) : null; return rec ? { species: rec.species, def: rec.def || null, seed: rec.seed, stage: rec.stage, form: rec.form } : null; void so; }
    if (typeof VEG_FOREST !== 'undefined' && VEG_FOREST[it.key] && VEG_FOREST[it.key].veg) return { species: VEG_FOREST[it.key].veg }; return null;
  }
  function renderInsp() {
    const so = SO(), box = q('ozseInsp'); if (!so) return; const ids = so.selection(), it = ids.length ? so.get(so.state.primary || ids[ids.length - 1]) || so.get(ids[0]) : null;
    if (!it) { renderScene(box); return; }
    delete box.dataset.sig;
    if (window.OzoneSceneTree && OzoneSceneTree.editing()) return; // a tree's slider is being dragged: the inspector stays as it is
    if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && box.dataset.id === it.id && box.dataset.n === String(ids.length)) { fill(box, it); return; }
    const sp = speciesOf(it), TP = window.OzoneSceneTree, treeP = !!(TP && TP.trees(ids).length), y = typeof heightAt === 'function' ? heightAt(it.x, it.z) : 0, rec = it.source === 'placed' ? S.placed.find((r) => r.id === it.id) : null;
    box.dataset.id = it.id; box.dataset.n = String(ids.length);
    box.innerHTML = `<div class="ozse-sec-head"><h3>Inspector</h3><small>${ids.length > 1 ? ids.length + ' selected · the numbers are the last one picked' : esc(it.source === 'veg' ? 'a plant of the vegetation engine' : 'a placed model')}</small><button type="button" class="ozse-fold" data-fold="insp" title="Fold the inspector away" aria-label="Fold the inspector away">${icon('chev', 15)}</button></div>
      <div class="ozse-what"><b>${esc(it.name || it.label)}</b><small>${esc(it.label)}${sp && sp.def ? ' · your definition' : ''}</small></div>
      <div class="ozse-fields">
        <label class="wide">Name <input data-f="name" type="text" maxlength="80" placeholder="${esc(it.label)}" /></label>
        <label>X <span>east, m</span><input data-f="x" type="number" step="0.5" /></label><label>Z <span>south, m</span><input data-f="z" type="number" step="0.5" /></label>
        <label>Y <span>ground, m</span><input data-f="y" type="number" disabled value="${y.toFixed(2)}" /></label>
        <label>Rotation <span>°</span><input data-f="yaw" type="number" step="5" min="0" max="360" /></label>
        <label>${it.source === 'veg' ? 'Height <span>m</span>' : 'Scale <span>' + (it.key.includes(':') ? '× real size' : 'm, about') + '</span>'}<input data-f="scale" type="number" step="0.05" min="0.01" /></label>
        ${treeP ? '' : it.source === 'veg' ? `<label>Seed <span>its form</span><input data-f="seed" type="number" disabled value="${sp && sp.seed != null ? sp.seed : ''}" /></label>` : rec && rec.variant != null ? `<label>Variant <span>its form</span><div class="ozse-var"><input data-f="variant" type="number" disabled value="${rec.variant}" /><button type="button" data-do="reroll" title="Another variant" aria-label="Another variant">${icon('dice', 15)}</button></div></label>` : ''}
        <label class="check wide"><input data-f="hidden" type="checkbox" /> Hidden <small>kept in the scene, not drawn</small></label>
      </div>
      ${treeP ? '<div id="ozseTreeP" class="ozse-treep"></div>' : ''}
      <div class="ozse-acts"><button type="button" class="ozh-btn ghost" data-do="dup">Duplicate</button><button type="button" class="ozh-btn ghost" data-do="frame">Frame</button><button type="button" class="ozh-btn ghost danger" data-do="del">Delete</button></div>
      <div class="ozse-scene-acts">${sp ? '<button type="button" class="ozh-btn" data-do="lab">' + (treeP ? 'Open in Vegetation Lab' : 'Edit in Vegetation Lab') + '</button>' : ''}<button type="button" class="ozh-btn ghost" data-do="studio">Open in Studio</button></div>`;
    fill(box, it); if (treeP) TP.render(box.querySelector('#ozseTreeP'), ids);
  }
  /* With nothing selected the inspector is the scene's: its terrain, its water and its light, each a section that folds. */
  function sceneFacts() {
    const p = PJ() && PJ().current(), Ld = LAND(), land = Ld && Ld.land ? Ld.land() : null, R = Ld && Ld.relief ? Ld.relief() : null, A = window.AtmosphereStudio;
    return { ground: (p && p.meta && p.meta.ground) || 'grass', grid: gridOn(), w: typeof S !== 'undefined' ? Math.round(S.width) : 0, d: typeof S !== 'undefined' ? Math.round(S.depth) : 0,
      relief: R ? { name: Ld.core.reliefName(R), amp: R.amp, size: R.size } : null, site: siteOf(), gw: land ? land.gw : null, ponds: land ? land.ponds.length : 0, streams: land ? land.streams.length : 0, land: !!Ld,
      hour: Math.round(hourNow() * 2) / 2, sky: A && A.state ? A.state.preset : '' };
  }
  function renderScene(box) {
    const f = sceneFacts(), sig = JSON.stringify(f); if (box.dataset.sig === sig && box.dataset.id === '') return; if (SE.inspHold && box.dataset.id === '') return;
    box.dataset.id = ''; box.dataset.n = '0'; box.dataset.sig = sig;
    const sec = (id, title, sub, body) => `<details class="ozse-ss" data-sec="${id}"${SE.insp.has(id) ? ' open' : ''}><summary><h3>${title}</h3><small>${esc(sub)}</small></summary><div class="ozse-ss-b">${body}</div></details>`;
    const opt = (v, t, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(t)}</option>`;
    const reliefTxt = f.relief ? f.relief.name + (f.relief.amp > 0 ? ' · ' + f.relief.amp + ' m swells, ' + f.relief.size + ' m apart' : '') : f.site ? (f.site.landform === 'gentle' ? 'Gentle relief' : 'Flat') : 'Not an empty site';
    const terrain = `<div class="ozse-kv"><span>Site</span><b>${f.w} × ${f.d} m</b></div><div class="ozse-kv"><span>Relief</span><b>${esc(reliefTxt)}</b></div>
      <div class="ozse-ss-acts">${f.land ? '<button type="button" class="ozh-btn ghost" data-do="shuffle">Shuffle</button>' : ''}<button type="button" class="ozh-btn ghost" data-do="relief">Lie of the land…</button><button type="button" class="ozh-btn ghost" data-do="sculpt">Sculpt</button></div>
      <label class="ozse-fld">Surface <select data-s="ground" aria-label="Ground surface">${C.GROUNDS.map((g) => opt(g.id, g.name, g.id === f.ground)).join('')}</select></label>
      <label class="ozse-chk"><input type="checkbox" data-s="grid"${f.grid ? ' checked' : ''} /> Show grid <small>lines every 1 m and 10 m over the surface</small></label>`;
    const gwOn = f.gw != null, GR = f.land ? LAND().core.GW_RANGE : null;
    const water = !f.land ? '<p class="ozse-none">Water needs the terrain tools, which did not load.</p>'
      : `<label class="ozse-chk"><input type="checkbox" data-s="gwon"${gwOn ? ' checked' : ''} /> Groundwater <small>${gwOn ? 'every hollow below the level fills' : 'off: only dug ponds and streams hold water'}</small></label>
      ${gwOn ? `<label class="ozse-opt"><span>Level</span><input type="range" data-s="gw" min="${GR.min}" max="${GR.max}" step="${GR.step}" value="${f.gw}" /><output>${(+f.gw).toFixed(1)} m</output></label>` : ''}
      <div class="ozse-kv"><span>Ponds</span><b>${f.ponds || 'none'}</b></div><div class="ozse-kv"><span>Streams</span><b>${f.streams || 'none'}</b></div>
      <div class="ozse-ss-acts"><button type="button" class="ozh-btn ghost" data-do="water">Dig or draw water</button></div>`;
    const light = `<label class="ozse-opt"><span>Hour</span><input type="range" data-s="hour" min="0" max="24" step="0.5" value="${f.hour}" /><output>${C.hourText(f.hour)}</output></label>
      <div class="ozse-seg">${C.LIGHTS.map((L) => `<button type="button" data-light="${L.id}" class="${f.sky === L.sky && (L.hour == null || Math.abs(f.hour - L.hour) < 0.3) ? 'on' : ''}" title="${esc(L.name + (L.hour != null ? ' · ' + C.hourText(L.hour) : ''))}">${esc(L.name)}</button>`).join('')}</div>`;
    box.innerHTML = `<div class="ozse-sec-head"><h3>Inspector</h3><small>the scene · nothing selected</small><button type="button" class="ozse-fold" data-fold="insp" title="Fold the inspector away" aria-label="Fold the inspector away">${icon('chev', 15)}</button></div>
      <p class="ozse-none">Tap an object in the view or the outliner to inspect it; drag empty terrain for a box; Ctrl+A takes them all.</p>
      ${sec('terrain', 'Terrain', reliefTxt, terrain)}${sec('water', 'Water', gwOn ? 'groundwater ' + (+f.gw).toFixed(1) + ' m' : f.ponds + f.streams ? f.ponds + ' ponds · ' + f.streams + ' streams' : 'none yet', water)}${sec('light', 'Light', C.hourText(f.hour), light)}
      <div class="ozse-scene-acts"><button type="button" class="ozh-btn ghost" data-do="studio">Open in Studio</button></div>`;
  }
  { const box = q('ozseInsp');
    box.addEventListener('toggle', (e) => { const d = e.target.closest && e.target.closest('details[data-sec]'); if (!d) return; if (d.open) SE.insp.add(d.dataset.sec); else SE.insp.delete(d.dataset.sec); keep(); }, true);
    box.addEventListener('pointerdown', (e) => { if (e.target.matches && e.target.matches('input[type=range]')) SE.inspHold = true; });
    window.addEventListener('pointerup', () => { if (SE.inspHold) { SE.inspHold = false; setTimeout(() => renderInsp(), 50); } });
    box.addEventListener('input', (e) => { const k = e.target.dataset.s; if (!k) return; const v = +e.target.value, o = e.target.parentNode.querySelector('output');
      if (k === 'hour') { setHour(v); if (o) o.textContent = C.hourText(v); } else if (k === 'gw' && LAND()) { if (o) o.textContent = v.toFixed(1) + ' m'; LAND().setGroundwater(v); } });
    box.addEventListener('change', (e) => { const k = e.target.dataset.s; if (!k) return;
      if (k === 'ground') setGround(e.target.value); else if (k === 'grid') setGrid(e.target.checked); else if (k === 'gwon' && LAND()) { LAND().setGroundwater(e.target.checked ? -0.5 : null); renderInsp(); } else if (k === 'hour' || k === 'gw') setTimeout(() => renderInsp(), 60); }); }
  function fill(box, it) { const put = (f, v) => { const i = box.querySelector(`[data-f="${f}"]`); if (i && i !== document.activeElement) { if (i.type === 'checkbox') i.checked = !!v; else i.value = v; } }; put('name', it.name); put('x', +it.x.toFixed(2)); put('z', +it.z.toFixed(2)); put('yaw', deg(it.yaw)); put('scale', +it.scale.toFixed(3)); put('hidden', it.hidden); }
  q('ozseInsp').addEventListener('change', (e) => {
    const f = e.target.dataset.f, so = SO(); if (!f || !so) return; const ids = so.selection(), it = so.get(q('ozseInsp').dataset.id); if (!it) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (f === 'name') so.set(it.id, { name: v }); else if (f === 'x' && Number.isFinite(+v)) so.move(null, +v - it.x, 0); else if (f === 'z' && Number.isFinite(+v)) so.move(null, 0, +v - it.z);
    else if (f === 'yaw' && Number.isFinite(+v)) { for (const id of ids) so.set(id, { yaw: +v * Math.PI / 180 }); } else if (f === 'scale' && +v > 0) { const k = +v / it.scale; so.scale(null, k); } else if (f === 'hidden') so.hide(null, !!v);
  });
  q('ozseInsp').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
  q('ozseInsp').addEventListener('click', (e) => {
    const lb = e.target.closest('[data-light]'); if (lb) { e.stopPropagation(); setLight(lb.dataset.light); setTimeout(() => renderInsp(), 300); return; }
    const b = e.target.closest('[data-do]'), so = SO(); if (!b || !so) return; e.stopPropagation();
    switch (b.dataset.do) {
      case 'dup': so.duplicate(null, 2, 0); break; case 'frame': so.frame(); break; case 'del': so.remove(); break; case 'studio': leave('studio'); break; case 'lab': editInLab(); break;
      case 'shuffle': if (LAND()) { LAND().shuffle(); toast('A new lie of the land · Undo brings the last one back'); setTimeout(() => renderInsp(), 400); } break;
      case 'relief': showMenu(b, groundMenu()); break; case 'sculpt': useTool('sculpt'); break; case 'water': useTool('water'); break;
      case 'reroll': { const id = q('ozseInsp').dataset.id, rec = S.placed.find((r) => r.id === id); if (!rec) break; so.begin(); rec.variant = Math.floor(Math.random() * 1000); so.commit('Another variant'); if (typeof afterPlacing === 'function') afterPlacing(); window.dispatchEvent(new Event('ozone-placed')); renderInsp(); break; }
    }
  });
  /** The selected plant in the Vegetation Lab (full window); the editor comes back when the Lab closes. */
  function editInLab() {
    const so = SO(), A = AUI(); if (!so || !A || !A.openLab) return; const it = so.get(q('ozseInsp').dataset.id), sp = speciesOf(it); if (!sp) return;
    const def = sp.def && A.definitions ? A.definitions().find((d) => d.id === sp.def) : null, kind = window.VegEngine && VegEngine.kindOf ? VegEngine.kindOf(sp.species) : 'tree';
    const TP = window.OzoneSceneTree, own = TP ? TP.labPreset(it.id) : null; // a tree goes in with its own form, and comes back with what the Lab has
    const preset = own || (def ? def.preset : { kind: kind || 'tree', species: sp.species, stage: sp.stage || 'mature', form: sp.form || 'forest', seed: sp.seed != null ? sp.seed : 7, overrides: {} });
    SE.labItem = own ? { id: it.id, was: JSON.stringify(own) } : null; leave(null); SE.labBack = true; document.body.dataset.lab = 'veglab'; SH.sync(); A.openLab(preset, def || null);
  }
  window.addEventListener('ozone-vegstudio-close', () => { if (!SE.labBack) return; SE.labBack = false;
    const li = SE.labItem; SE.labItem = null; if (li && window.OzoneSceneTree && window.VegApp && VegApp.preset) { let pr = null; try { pr = VegApp.preset(); } catch (e) { /* none */ }
      if (pr && pr.species && JSON.stringify(OzoneSceneTree.core.presetOf(OzoneSceneTree.core.fromPreset({}, pr))) !== li.was) setTimeout(() => { if (OzoneSceneTree.fromLab(li.id, pr)) toast('The tree has its form from the Vegetation Lab · Undo takes it back'); }, 120); } setTimeout(() => { SE.loaded = false; enter({ keepView: true, keepTool: true }); }, 60); });

  /* ---------------------------------------------------------------- following the scene */
  function renderAll() { if (!SE.on) return; renderTools(); renderTree(); renderInsp(); renderStatus(); nameSync(); hint(); renderHand(); renderView(); }
  function later() { if (SE.raf || !SE.on) return; SE.raf = requestAnimationFrame(() => { SE.raf = 0; renderAll(); }); }
  window.addEventListener('ozone-scene', later); window.addEventListener('ozone-placed', later); window.addEventListener('ozone-project', later);
  function renderStatus() {
    const so = SO(); if (!so) return; const list = so.list(), B = window.OzoneBench, last = B && B.last ? B.last('studio') : null; // triangles only where the bench counts them (?bench)
    q('ozseStatus').textContent = C.statusText({ n: list.length, kinds: new Set(list.map((i) => i.key)).size, hidden: list.filter((i) => i.hidden).length, sel: so.selection().length, tris: last && last.tris, size: typeof S !== 'undefined' ? S.width : 0 });
  }
  // The tool can change outside the bar (keys, Esc, a click of Studio's own); the bar follows.
  setInterval(() => { if (!SE.on || $('ozseDlg')) return; const t = toolNow(); if (landTool(SE.tool) && t !== SE.tool) { SE.tool = t === 'none' ? 'select' : t; if (SE.tool === 'select') useTool('select'); } if (t === 'none') useTool('select'); else if (t !== SE.tool) { SE.tool = t; renderOpts(); hint(); } renderTools(); renderStatus(); if (SO() && !SO().selection().length) renderInsp(); }, 500);

  /* ---------------------------------------------------------------- keys */
  window.addEventListener('keydown', (e) => {
    if (!SE.on || e.altKey || document.body.dataset.play) return; const a = document.activeElement, tag = a && a.tagName ? a.tagName.toLowerCase() : '';
    if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !/^(range|checkbox|radio|button)$/.test(a.type)) || (a && a.isContentEditable) || $('ozseDlg') || document.querySelector('dialog[open]')) return;
    if (document.pointerLockElement) return; const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey, take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (mod && k === 's' && !e.shiftKey) { take(); save(); return; }
    if (mod && (k === 'z' || k === 'y') && SE.tool === 'grass' && window.GrassPaint) { take(); if (k === 'y' || e.shiftKey) GrassPaint.redo(); else GrassPaint.undo(); return; }
    if (mod && (k === 'z' || k === 'y') && !(SO() && SO().state && SO().state.txn)) { take(); if (k === 'y' || e.shiftKey) redoAny(); else undoAny(); return; }
    if (mod) return;
    if (k === 'v') { take(); useTool('select'); } else if (k === 'p') { take(); useTool(SE.asset ? 'place' : 'select'); } else if (k === 'b') { take(); useTool('scatter'); } else if (k === 'n') { take(); useTool('erase'); } else if (k === 't' && window.GrassPaint) { take(); useTool(SE.tool === 'grass' ? 'select' : 'grass'); }
    else if (k === 'f' && !(SO() && SO().selection().length)) { take(); frameAll(); }
    else if (k === 'escape' && !menu.hidden) { take(); menu.hidden = true; }
    else if (k === 'escape' && (SE.tool === 'scatter' || SE.tool === 'erase' || SE.tool === 'grass' || landTool(SE.tool))) { take(); useTool('select'); }
    else if (k === 'g' || k === 'r' || k === 'k') setTimeout(() => { SE.tool = toolNow(); renderTools(); hint(); }, 0);
  }, true);

  /* ---------------------------------------------------------------- phone: a drawer and a sheet */
  function toggleDrawer(on) { SE.drawer = on == null ? !SE.drawer : !!on; root.classList.toggle('drawer', SE.drawer); if (SE.drawer) { SE.sheet = false; root.classList.remove('sheet'); } }
  function toggleSheet(on) { SE.sheet = on == null ? !SE.sheet : !!on; root.classList.toggle('sheet', SE.sheet); if (SE.sheet) { SE.drawer = false; root.classList.remove('drawer'); } }
  // a selection made on a phone brings the inspector up
  window.addEventListener('ozone-scene', (e) => { if (!SE.on || root.dataset.layout !== 'phone' || !e.detail || e.detail !== 'select') return; const s = SO() ? SO().selection().join(',') : ''; if (s && s !== SE.lastSel && SE.tool === 'select') toggleSheet(true); SE.lastSel = s; });
  for (const ev of ['pointerdown', 'wheel', 'touchstart']) for (const n of [top, rail, shelf, outl, side, viewctl, status]) n.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);

  /* ---------------------------------------------------------------- thumbnails: the Asset Library's one queue */
  // begin(again): `again` is called when the Asset Library's own window, which had the queue meanwhile, gives it back.
  function thumbsOn() { const A = AUI(); if (!A || !A.thumbs || SE.thumbs) return; SE.thumbs = true; A.thumbs.begin(() => { if (SE.on) renderPalette(); }).then(() => { if (SE.on) renderPalette(); }).catch(() => { SE.thumbs = false; }); }
  function thumbsOff() { const A = AUI(); if (!A || !A.thumbs || !SE.thumbs) return; SE.thumbs = false; try { A.thumbs.end(); } catch (e) { /* */ } }

  /* ---------------------------------------------------------------- the shell's tile, and the API */
  SH.register({ id: 'scene', name: 'Scene Editor', about: 'Build a scene by hand on an empty site: place, brush, arrange and light plants, stones and structures', group: 'lab', icon: 'scene', open: () => resume(), newScene: () => openDialog() });
  window.OzoneSceneEditor = { enter, leave, ask, undo: undoAny, redo: redoAny, active: isActive, resume, newScene, openProject, openDialog, save, saveAs, setRelief, setGround, setGrid, grid: () => gridOn(), setBlock, block: () => blockOn(), frameBlock, templatePicture, lookAlong, setLight, useTool, tool: () => SE.tool, takeAsset, dropAt, asset: () => SE.asset,
    wanted: () => SE.want, palette: () => C.filterPalette(SE.list, { q: SE.q, cat: SE.cat, region: SE.region, favs: SE.favs }).map((e) => e.id), setCategory: (c) => { SE.cat = c; renderPalette(); }, setBrush: (b) => { SE.brush = C.normBrush({ ...SE.brush, ...b }); keep(); brushApply(false); renderOpts(); return { ...SE.brush }; },
    sheet: toggleSheet, drawer: toggleDrawer, state: SE };
  if (SH.refresh) SH.refresh();
  // Reloaded because the view lost its graphics (app.js) while a scene was open here: back to it.
  try { if (sessionStorage.getItem('ozone.glResume') === 'scene') { sessionStorage.removeItem('ozone.glResume'); const go = () => setTimeout(() => { resume(); }, 800); if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true }); } } catch (e) { /* no storage */ }
})();
