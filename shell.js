/* OZONE LANDSCAPE — the application shell (1.79).
 *
 * One application, three environments and a shelf of shared resources:
 *
 *   STUDIO   where landscapes are authored      (app.js and the Studio workspace, on a project's terrain)
 *   ISLAND   where regional landscapes are explored  (the Island Creator and Island Travel: procworld.js, island*.js)
 *   PLANET   where whole worlds are discovered  (planet.js, planetview.js)
 *   RESOURCES & LABS   the Asset Library and the labs that make what it holds (assetlib.js, vegapp.js)
 *
 * This file owns what is common to them and belongs to none: which environment is in front (body[data-env]), the HOME
 * screen every session opens on, the way back to it from anywhere, and — inside Studio — the DESIGN ENVIRONMENTS, which
 * arrange the one project's tools by activity (Explore, Terrain, Hydrology, …) without reopening or rebuilding anything.
 * The panes themselves stay with their modules: this file only chooses between them and starts them.
 *
 * The first part is a pure core (no DOM), tested in test/shell.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneShell = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** The three primary environments, in the order the Home screen shows them. */
  const ENVIRONMENTS = [
    { id: 'studio', name: 'Studio', tag: 'Design and create', about: 'Landscape editing and simulation on real LiDAR terrain, generated terrain, or a place brought in from an island or a planet.', actions: [['new', 'New Project'], ['open', 'Open Project']] },
    { id: 'island', name: 'Island', tag: 'Generate and explore', about: 'Islands and archipelagos made from a seed: coasts, rivers, forests and settlements to walk, drive and fly.', actions: [['new', 'New Island'], ['resume', 'Resume']], },
    { id: 'planet', name: 'Planet', tag: 'Discover entire worlds', about: 'Procedural planets, from orbit down to the terrain underfoot — then land anywhere and open that place in Studio.', actions: [['new', 'New Planet'], ['resume', 'Resume']] },
  ];
  /** The second tier of Home: the tools that make and arrange what the three environments draw. Each is a resource that
   *  registers itself (register(), below: assetlib.js, sceneeditor.js, wetlandscene.js); this is how Home shows it — a picture of the tool
   *  (brand/home/*.webp, captured from the engine), a line, and its action. One that is not registered is shown unavailable. */
  const HOME_TOOLS = [
    { id: 'veglab', name: 'Vegetation Lab', tag: 'Grow and tune plants', about: 'Trees, shrubs and ferns: architecture, foliage, growth stage and levels of detail — saved to the library.', action: 'Open Lab', pic: 'brand/home/lab.webp' },
    { id: 'terrainlab', name: 'Terrain Lab', tag: 'Erosion-based landscapes', about: 'Noise worn down by rivers, rain and slumping: previewed in 3D, exported as heightmaps or opened in Studio.', action: 'Open Lab', pic: 'brand/home/terrainlab.webp' },
    { id: 'city', name: 'City Creator', tag: 'Streets, periods and land use', about: 'A city on its own terrain: six starting cities, street plans, architecture periods and land use — then walk, drive or fly it.', action: 'Open City Creator', act: 'island:city', pic: 'brand/home/city.webp' },
    { id: 'assets', name: 'Asset Library', tag: 'Everything the engine draws', about: 'Plants, stones, structures, vehicles, skies and your own models, with previews and details.', action: 'Browse', pic: 'brand/home/assets.webp' },
    { id: 'scene', name: 'Scene Editor', tag: 'Arrange a scene by hand', about: 'An empty site and every asset in a palette: place, brush, move, turn, resize, light and save.', action: 'Open Scene Editor', more: 'New scene', pic: 'brand/home/scene.webp' },
    { id: 'wetland', name: 'Wetland Scene', tag: 'Shape a marsh, a bog or a pond', about: 'A finished wetland to play with: raise the water and the plants follow, from neat to wild and dense to open.', action: 'Open Wetland Scene', more: 'New wetland', pic: 'brand/home/wetland.webp' },
  ];
  /** Which environment is in front, from what is on screen: { home, lab, planet, flight, scene }. Studio is what is left. */
  const environmentOf = (s) => (s && s.home ? 'home' : s && s.lab ? 'lab' : s && s.planet ? 'planet' : s && s.flight ? 'island' : s && s.scene ? 'scene' : 'studio');

  /* ------------------------------------------------------------------------------------------ shared resources */
  /* The shelf under the three environments. A lab or a library registers itself here (register()), so another one —
   * a Geology Lab, a Biome Lab — is one more entry and one more module, with nothing in the shell rearranged. */
  const RESOURCES = [];
  /** Add a resource: { id, name, about, group: 'library' | 'lab' | 'app', open() }. A second call with the same id replaces it. */
  function register(r) { if (!r || !r.id || !r.name) return null; const i = RESOURCES.findIndex((x) => x.id === r.id), R = { group: 'lab', about: '', ...r }; if (i >= 0) RESOURCES[i] = R; else RESOURCES.push(R); return R; }
  const resource = (id) => RESOURCES.find((r) => r.id === id) || null;

  /* ---------------------------------------------------------------------------------------- recents and worlds */
  /** What a project's terrain is, from its source id: 'demo', 'island', 'generated', 'planet', 'real' or 'file'. */
  const kindOfSource = (s) => (!s ? 'file' : s === 'demo' ? 'demo' : /^proc:island:/.test(s) ? 'island' : /^proc:/.test(s) ? 'generated' : /^planet:/.test(s) ? 'planet' : /^hrdem|^nrcan|^real|^auto|^dtm|^dsm/i.test(s) ? 'real' : 'file');
  const KIND_LABEL = { demo: 'Demonstration terrain', island: 'Square of an island', generated: 'Generated terrain', planet: 'Square of a planet', real: 'LiDAR terrain', file: 'Imported terrain' };
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
  const stable = (o) => JSON.stringify(o, Object.keys(o || {}).sort());
  /** An island without the Studio square placed on it: two squares of one island are the same world. */
  function islandKey(proc) { if (!proc || !proc.island) return null; const { x, z, auto, ...isl } = proc.island; return stable({ seed: String(proc.seed), relief: proc.relief, forest: proc.forest, ...isl }); }
  /**
   * The worlds this browser has been to, newest first: every island and planet behind the areas the map loader remembers
   * (HRDEMMapLoader.aois()), each once however many squares were opened on it.
   * → [{ env: 'island' | 'planet', key, name, when, squares, params, at }]   `at`: the newest square on it.
   */
  function worlds(aois) {
    const seen = new Map();
    for (const a of aois || []) {
      const env = a.kind === 'planet' && a.planet ? 'planet' : a.kind === 'procedural' && a.proc && a.proc.island ? 'island' : null; if (!env) continue;
      const key = env + ':' + (env === 'planet' ? stable(a.planet) : islandKey(a.proc)), when = a.opened || a.created || 0, w = seen.get(key);
      const at = env === 'planet' ? { lat: a.lat, lon: a.lon, size: a.size } : { x: a.proc.island.x, z: a.proc.island.z, size: a.size };
      if (!w) seen.set(key, { env, key, name: (env === 'planet' ? a.pname : '') || a.name || (env === 'planet' ? 'Planet' : 'Island'), when, squares: 1, params: env === 'planet' ? a.planet : a.proc, at });
      else { w.squares++; if (when > w.when) { w.when = when; w.at = at; if (env === 'island' && a.name) w.name = a.name; } }
    }
    return [...seen.values()].sort((a, b) => b.when - a.when);
  }
  /**
   * Home's recent list: Studio projects and explored worlds together, newest first.
   * `projects`: Project.list() records; `aois`: HRDEMMapLoader.aois(). An area with no project yet is listed as one.
   * → [{ env, type: 'project' | 'area' | 'world', id, name, kind, sub, thumb, when, where }]
   */
  function recents(projects, aois, limit) {
    const out = [], held = new Set();
    for (const p of projects || []) {
      const t = p.terrain || {}, kind = kindOfSource(t.source), wetland = !!(p.meta && p.meta.editor === 'wetland'), scene = wetland || !!(p.meta && p.meta.editor === 'scene'); if (p.aoi) held.add(p.aoi);
      out.push({ env: scene ? 'scene' : 'studio', type: 'project', id: p.id, name: p.name || 'Untitled', kind, sub: [t.width ? km(t.width) : '', wetland ? 'Wetland' : scene ? 'Scene' : KIND_LABEL[kind]].filter(Boolean).join(' · '), thumb: p.thumb || '', when: p.opened || p.updated || 0, ...(wetland ? { wetland: true } : {}),
        where: t.georef && t.origin ? t.origin[0].toFixed(3) + '°, ' + t.origin[1].toFixed(3) + '°' : '' });
    }
    for (const a of aois || []) {
      if (held.has(a.id)) continue; const kind = a.kind === 'planet' ? 'planet' : a.kind === 'procedural' ? (a.proc && a.proc.island ? 'island' : 'generated') : 'real';
      out.push({ env: 'studio', type: 'area', id: a.id, name: a.name || 'Area', kind, sub: [a.size ? km(a.size) : '', KIND_LABEL[kind]].filter(Boolean).join(' · '), thumb: '', when: a.opened || a.created || 0, where: kind === 'real' && a.lat != null ? a.lat.toFixed(3) + '°, ' + a.lon.toFixed(3) + '°' : '' });
    }
    for (const w of worlds(aois)) out.push({ env: w.env, type: 'world', id: w.key, name: w.name, kind: w.env, sub: w.env === 'planet' ? 'Planet · radius ' + km((w.params.radius || 0) * 1000 || 0) : 'Island · ' + km((w.params.island && w.params.island.diameter) || 0) + ' across', thumb: '', when: w.when, where: w.squares + (w.squares === 1 ? ' place opened' : ' places opened'), world: w });
    out.sort((a, b) => b.when - a.when); return limit ? out.slice(0, limit) : out;
  }

  /* -------------------------------------------------------------------------------- where a project came from */
  /**
   * The world a Studio terrain was cut from, kept on the project (project.origin) so that the place can be found again,
   * cut again, widened or compared later. Nothing here is acted on yet: the project is its own from the moment it opens.
   * `parsers`: { island(source, size) → settings | null, planet(source) → { p, lat, lon } | null } (procworld.js, planet.js).
   * → null for terrain that has no source world (LiDAR, a file, the demonstration).
   */
  function sourceWorld(terrain, parsers, when) {
    const t = terrain || {}, s = String(t.source || ''), size = Math.round(t.width || 0), P = parsers || {};
    if (/^planet:/.test(s)) { const q = P.planet && P.planet(s); if (!q) return null;
      return { v: 1, kind: 'planet', source: s, params: q.p, at: { lat: q.lat, lon: q.lon }, size, frame: 'azimuthal equidistant about (lat, lon): x east, z south, metres', extracted: when || 0 }; }
    if (/^proc:island:/.test(s)) { const p = P.island && P.island(s, size); if (!p || !p.island) return null; const { x, z, auto, ...isl } = p.island;
      return { v: 1, kind: 'island', source: s, params: { seed: p.seed, relief: p.relief, forest: p.forest, island: isl }, at: { x, z, auto: !!auto }, size, frame: 'island plane: x east, z south, metres from the island centre', extracted: when || 0 }; }
    return null;
  }

  /* ------------------------------------------------------------------------------ Studio's design environments */
  /* One project, one landscape, eleven kinds of work. A design environment is a way of ARRANGING Studio — which ribbon
   * tabs are offered, which is in front, which design mode the plan view drafts in — and nothing else: the camera, the
   * project, the layers, the selection, the simulation and the undo history are the engine's and are not touched by a
   * change of environment. `tabs` are ribbon tab ids (studio.js TABS); 'design:<mode>' is the Design tab in a PlanCAD mode.
   * Home and Project are always offered, so the project's layers are never out of reach. Materials is part of Terrain
   * until there is more to it than the ground's surface. */
  const ALWAYS = ['home', 'project'];
  const DESIGN_ENVS = [
    { id: 'explore', name: 'Explore', about: 'The landscape alone: walk, drive, fly and look, with the tools put away.', tabs: [], icon: 'compass' },
    { id: 'terrain', name: 'Terrain', about: 'Sculpting, grading and earthworks, relief display, the terrain’s surface and materials.', tabs: ['terrain', 'design:earthworks'], icon: 'terrain' },
    { id: 'hydrology', name: 'Hydrology', about: 'Drainage, watercourses, lakes and ponds, wet areas, flooding and the Water Lab.', tabs: ['water', 'design:watercourse', 'design:waterbody'], icon: 'water' },
    { id: 'vegetation', name: 'Vegetation', about: 'Forests, plant communities, biomes, grass and ground cover.', tabs: ['vegetation', 'design:biomes'], icon: 'fern' },
    { id: 'geology', name: 'Geology', about: 'Outcrops, cliffs, boulders and formations, placed and shaped on the terrain.', tabs: ['design:geology'], icon: 'rock' },
    { id: 'atmosphere', name: 'Atmosphere', about: 'Skies, light, weather, clouds, haze and the time of day.', tabs: ['atmosphere'], icon: 'sun' },
    { id: 'infrastructure', name: 'Infrastructure', about: 'Roads and trails, with their cut and fill, and mapped buildings.', tabs: ['design:road'], icon: 'road' },
    { id: 'objects', name: 'Objects', about: 'Placing, scattering and arranging individual models from the asset browser.', tabs: ['vegetation'], icon: 'cube', dock: 'bottom', tab: 'home' },
    { id: 'analysis', name: 'Analysis', about: 'Identify, measure, sections and catchments, pins and GIS layers.', tabs: ['analysis'], icon: 'gauge' },
    { id: 'presentation', name: 'Presentation', about: 'Cameras and flight paths, captures, saved views and layout sheets.', tabs: ['view'], icon: 'camera', tab: 'view' },
    { id: 'all', name: 'All tools', about: 'The whole ribbon, as it was before design environments.', tabs: null, icon: 'grid' },
  ];
  const designEnv = (id) => DESIGN_ENVS.find((e) => e.id === id) || null;
  const split = (t) => { const i = t.indexOf(':'); return i < 0 ? [t, null] : [t.slice(0, i), t.slice(i + 1)]; };
  /** The ribbon tab ids a design environment offers, of `all` (every tab id there is); null = every tab. */
  function tabsFor(id, all) { const e = designEnv(id); if (!e || !e.tabs) return null; const want = new Set([...ALWAYS, ...e.tabs.map((t) => split(t)[0]), ...(e.tab ? [e.tab] : [])]); return (all || [...want]).filter((t) => want.has(t)); }
  /** Where a design environment opens: { tab, mode } (mode: the PlanCAD design mode, when the tab is Design). */
  function landing(id) { const e = designEnv(id); if (!e || !e.tabs || !e.tabs.length) return { tab: e && e.tab ? e.tab : 'home', mode: null }; if (e.tab) return { tab: e.tab, mode: null }; const [tab, mode] = split(e.tabs[0]); return { tab, mode }; }
  /** The design environment a ribbon tab (and design mode) belongs to — what the selector shows when a tab is picked by hand.
   * `now` is kept when it already offers that tab (Home and Project belong to every environment). */
  function envForTab(tab, mode, now) {
    const cur = designEnv(now); if (cur && (!cur.tabs || ALWAYS.includes(tab))) return cur.id;
    const has = (e) => e.tabs && e.tabs.some((t) => { const [T, M] = split(t); return T === tab && (!M || !mode || M === mode); }) || e.tab === tab;
    if (cur && has(cur)) return cur.id; const e = DESIGN_ENVS.find((x) => x.id !== 'explore' && has(x)); return e ? e.id : 'all';
  }

  return { ENVIRONMENTS, HOME_TOOLS, RESOURCES, DESIGN_ENVS, ALWAYS, KIND_LABEL, environmentOf, register, resource, kindOfSource, islandKey, worlds, recents, sourceWorld, designEnv, tabsFor, landing, envForTab, km };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneShell && document.getElementById('app') && !(window.OzoneLaunchUI && OzoneLaunchUI.kiosk) && !window.OZONE_GAME) (function () {
  'use strict';
  const SH = window.OzoneShell, $ = (id) => document.getElementById(id);
  const ML = () => window.HRDEMMapLoader, PJ = () => window.Project, TE = () => window.TerrainExplorer, ST = () => window.OzoneStudio;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const toast = (m) => (TE() && TE().showToast ? TE().showToast(m) : console.log(m));
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c); return e; };
  const ago = (t) => { if (!t) return ''; const s = (Date.now() - t) / 1000; return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' h ago' : s < 2592000 ? Math.round(s / 86400) + ' days ago' : new Date(t).toLocaleDateString(); };
  const I = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 18}" height="${n || 18}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>', studio: '<path d="M3 18l5-9 4 6 3-4 6 7z"/><path d="M15 5l4 4M13 11l6-6"/>', island: '<path d="M3 17c3-1 4 1 6 0s3-1 6 0 3 1 6 0"/><path d="M7 14c1-4 4-6 6-6s4 2 5 6"/><path d="M13 8V4m0 0c-1 0-2 1-2 2m2-2c1 0 2 1 2 2"/>',
    planet: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>', assets: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>', veglab: '<path d="M12 21v-9"/><path d="M12 12c0-4 2-7 6-8 0 5-2 8-6 8zM12 15c0-3-2-5-6-6 0 4 2 6 6 6z"/>',
    update: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/><path d="M12 8v5l3 2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/>', perf: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-6"/>',
    city: '<path d="M3 21h18M5 21V10l5-3v14M10 21V4h6v17M16 21v-9h3v9"/><path d="M12.5 8h1M12.5 11h1M12.5 14h1M7 13h1M7 16h1"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-2 4-4 2 2-4z"/>', terrain: '<path d="M3 18l6-10 4 6 2-3 6 7z"/>', water: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>', fern: '<path d="M12 21V8"/><path d="M12 9c-3 0-5-2-6-5 3 0 5 2 6 5zM12 13c3 0 5-2 6-5-3 0-5 2-6 5zM12 17c-3 0-5-2-6-5 3 0 5 2 6 5z"/>',
    rock: '<path d="M4 18l3-8 5-4 5 3 3 9z"/><path d="M12 6l1 6-3 6M13 12l5 2"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>', road: '<path d="M8 21L10 3M16 21L14 3M12 5v3M12 11v3M12 17v3"/>', cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    scene: '<path d="M3 18h18"/><path d="M6 18v-5M6 13l-2-3h4zM12 18V8M12 8l-3-4h6zM18 18v-4M18 14l-2-3h4z"/>',
    gauge: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', chev: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const icon = (k, n) => I(ICON[k] || ICON.grid, n);

  /* ---------------------------------------------------------------------------------- which environment is in front */
  const state = { home: false };
  const live = () => ({ home: state.home, lab: !!document.body.dataset.lab, scene: document.body.classList.contains('oz-scene'), planet: !!(window.OzonePlanetView && OzonePlanetView.active), flight: !!(window.IslandFlight && IslandFlight.active) });
  function sync() {
    const env = SH.environmentOf(live()), was = document.body.dataset.env; document.body.dataset.env = env;
    if (env !== was) window.dispatchEvent(new CustomEvent('ozone-environment', { detail: { env, was: was || null } }));
    if (chip) { const e = SH.designEnv(DE.id); chip.querySelector('span').textContent = e ? e.name : 'All tools'; }
  }
  // The planet and Island Travel say when they open and close ('ozone-env'); the class is watched as well, for a build of
  // one of them from before they did.
  window.addEventListener('ozone-env', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  /* ------------------------------------------------------------------------------------------------- the Home screen */
  const home = el('div', { id: 'ozHome', class: 'oz-home', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'OZONE Landscape — Home' });
  document.body.append(home);
  let lastWorlds = [];
  function closePicker() { const m = $('mapPicker'); if (m) m.hidden = true; }
  /** The picker, opened inside an environment: Studio offers its three terrain sources; Island and Planet are their own pane alone. */
  async function picker(env, src, opts) {
    const m = $('mapPicker'); if (!m || !ML()) return; m.dataset.env = env; hideHome(); if (env === 'studio') chooserDue = true;
    await ML().open({ start: true, ...(opts || {}) }); if (window.OzoneProcUI) OzoneProcUI.show(src);
    const t = $('mpTitle'), e = $('mpEyebrow');
    if (e) e.textContent = 'OZONE / ' + env.toUpperCase(); if (t) t.textContent = env === 'island' ? 'Generate an island or coastal city' : env === 'planet' ? 'Make a planet, then explore it' : 'New project: choose the terrain';
  }
  const ACT = {
    'studio:new': () => studioStart(),
    'studio:all': () => picker('studio', lsGet('ozone.studioSource') || 'real'),
    'studio:open': async () => { await picker('studio', 'real'); if (window.OzoneStart) OzoneStart.go('projects'); },
    // The Scene Designer's empty flat site (procworld.js emptySceneDialog; sceneobjects.js): no picker, straight into Objects.
    'studio:empty': () => { const SE = window.OzoneSceneEditor, UI = window.OzoneProcUI; if (SE) SE.openDialog(); else if (UI && UI.emptySceneDialog) UI.emptySceneDialog(); else picker('studio', 'real'); },
    'island:new': async () => {
      await picker('island','proc');
      const cur=OzoneProcUI.state().island;if(!cur||cur.city||cur.g!==2||cur.lab)OzoneProcUI.set({island:OzoneIsland.settings({...OzoneIsland.NEW})});
    },
    'island:city': async () => {
      await picker('island','proc');
      const current=OzoneProcUI.state().island;
      OzoneProcUI.set({island:current?.city&&current.g===2?current:OzoneIsland.settings({city:{preset:'harbour'},g:2}),size:1000});
    },
    'island:resume': () => resumeIsland(),
    'planet:new': () => picker('planet', 'planet'),
    'planet:resume': () => resumePlanet(),
  };
  /* STUDIO'S SIMPLE START (1.98). New Project from Home asks two things: how big the area is, and whether its ground is
   * real or made. Real terrain opens the LiDAR coverage map to place the square; synthetic opens the Terrain Lab to design
   * a landscape, or makes a random one (a seed and settings drawn by terraingen.js random()) and opens it straight in
   * Studio. Everything else the full start screen offers is one link away. */
  const AOI_SIZES = [[250, '250 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km']];
  let startBox = null;
  function studioStart() {
    hideHome(); closePicker();
    const size = () => +(lsGet('ozone.studioSize') || 500);
    if (!startBox) {
      const sizeRow = el('div', { class: 'oz-ss-sizes', role: 'radiogroup', 'aria-label': 'Area of interest' }, AOI_SIZES.map(([v, t]) => el('button', { type: 'button', role: 'radio', 'data-size': v, text: t, onclick: () => { lsSet('ozone.studioSize', String(v)); mark(); } })));
      const mark = () => { for (const b of sizeRow.children) { const on = +b.dataset.size === size(); b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } };
      const say = el('p', { class: 'oz-ss-busy', hidden: true, role: 'status' });
      const go = async (fn) => { try { await fn(); } catch (e) { console.error(e); say.hidden = false; say.textContent = 'That did not work: ' + (e.message || e); startBox.classList.remove('busy'); } };
      const shut = () => { startBox.hidden = true; startBox.classList.remove('busy'); say.hidden = true; };
      const real = () => go(async () => { shut(); lsSet('ozone.studioSource', 'real'); await picker('studio', 'real', { size: size(), focus: true }); const t = $('mpTitle'); if (t) t.textContent = 'Real terrain: place the square on the LiDAR map'; });
      const lab = () => go(async () => { shut(); const TL = window.OzoneTerrainLab; if (!TL) throw new Error('the Terrain Lab did not load'); TL.open({ side: size() }); });
      const random = () => go(async () => {
        const TL = window.OzoneTerrainLab; if (!TL || !TL.randomStudio) throw new Error('the Terrain Lab did not load');
        startBox.classList.add('busy'); say.hidden = false; say.textContent = `Drawing a random landscape for a ${SH.km(size())} square and wearing it down: a few seconds, up to a minute on a phone…`;
        await TL.randomStudio(size(), 0, shut); shut();
      });
      startBox = el('div', { id: 'ozStudioStart', class: 'oz-ss', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ozSsTitle', hidden: true },
        el('div', { class: 'oz-ss-card' },
          el('div', { class: 'oz-ss-head' }, el('div', {}, el('div', { class: 'oz-ss-eyebrow', text: 'OZONE / STUDIO · NEW PROJECT' }), el('h2', { id: 'ozSsTitle', text: 'Where does the terrain come from?' })),
            el('button', { type: 'button', class: 'oz-ss-x', 'aria-label': 'Back to Home', title: 'Back to Home', text: '×', onclick: () => { shut(); showHome(); } })),
          el('div', { class: 'oz-ss-size' }, el('span', { text: 'Area of interest' }), sizeRow, el('small', { text: 'A square this many metres a side, for either kind of ground.' })),
          el('div', { class: 'oz-ss-choices' },
            el('section', { class: 'oz-ss-choice', 'data-kind': 'real' }, el('span', { class: 'oz-ss-ic', html: icon('studio', 26) }), el('h3', { text: 'Real terrain' }),
              el('p', { text: 'Surveyed ground from national LiDAR — Canada, the United States, France, the Netherlands, England, Spain, Norway and Japan — or global terrain (about 30 m) anywhere else. Place the square on the coverage map.' }),
              el('div', { class: 'oz-ss-acts' }, el('button', { type: 'button', class: 'ozh-btn', onclick: real, text: 'Open the LiDAR map →' }))),
            el('section', { class: 'oz-ss-choice', 'data-kind': 'synthetic' }, el('span', { class: 'oz-ss-ic', html: icon('terrain', 26) }), el('h3', { text: 'Synthetic terrain' }),
              el('p', { text: 'An erosion-worn landscape from the Terrain Lab: design it yourself and open its middle in Studio, or let a random seed and settings choose one.' }),
              el('div', { class: 'oz-ss-acts' }, el('button', { type: 'button', class: 'ozh-btn', onclick: lab, text: 'Design in Terrain Lab →' }), el('button', { type: 'button', class: 'ozh-btn ghost', onclick: random, text: '⚄ Random' })))),
          say,
          el('div', { class: 'oz-ss-foot' }, el('button', { type: 'button', class: 'oz-link', onclick: () => { shut(); ACT['studio:all'](); }, text: 'All the ways in: projects, templates, island or planet squares, the demonstration terrain →' }))));
      startBox.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !startBox.classList.contains('busy')) { e.stopPropagation(); shut(); showHome(); } });
      document.body.append(startBox); startBox._mark = mark;
    }
    startBox._mark(); startBox.hidden = false; startBox.querySelector('.oz-ss-size .active, .oz-ss-size button')?.focus({ preventScroll: true });
  }
  /** The island last worked on, straight into Island Travel (its region is made again from its seed, in a worker). */
  async function resumeIsland(params) {
    const UI = window.OzoneProcUI, IU = window.IslandUI; if (!UI || !IU || !IU.travel) return picker('island', 'proc');
    if (params) UI.set(params); const p = UI.state(); if (!p.island) return picker('island', 'proc');
    busy('Mapping the island’s coast, catchments and settlements…');
    try { await IU.travel(p); hideHome(); closePicker(); } catch (e) { console.error(e); toast('The island could not be opened: ' + (e.message || e)); picker('island', 'proc'); } finally { busy(''); }
  }
  /** The planet last explored (or one of the list), where it was left. */
  function resumePlanet(params, name, at) {
    const UI = window.OzonePlanetUI; if (!UI) return; if (params) UI.set(params, name || '');
    hideHome(); closePicker(); UI.explore(at || undefined);
  }
  function busy(msg) { let b = home.querySelector('.oz-home-busy'); if (!b) return; b.textContent = msg || ''; b.hidden = !msg; home.classList.toggle('busy', !!msg); }
  async function openRecent(r) {
    if (r.type === 'world') { if (r.env === 'planet') return resumePlanet(r.world.params, r.world.name); return resumeIsland(r.world.params); }
    if (r.wetland && window.OzoneWetland) return OzoneWetland.openProject(r.id);
    if (r.env === 'scene' && window.OzoneSceneEditor) return OzoneSceneEditor.openProject(r.id); // a scene made in the Scene Editor opens there again
    hideHome(); const m = $('mapPicker'); if (m) m.dataset.env = 'studio'; chooserDue = true;
    if (r.type === 'project' && PJ()) { const cur = PJ().current(); if (cur && cur.id === r.id) { closePicker(); maybeChooser(); return; } await PJ().open(r.id); return; }
    if (r.type === 'area' && ML()) { const a = ML().aois().find((x) => x.id === r.id); if (!a) return; if (a.kind === 'planet' && window.OzonePlanetUI) return OzonePlanetUI.select(a, true); if (a.kind === 'procedural' && window.OzoneProcUI) return OzoneProcUI.select(a, true); ML().openAoi(a.id); }
  }
  const KIND_ICON = { island: 'island', planet: 'planet', generated: 'terrain', real: 'studio', demo: 'studio', file: 'studio' }, ENV_NAME = { studio: 'Studio', island: 'Island', planet: 'Planet', scene: 'Scene' };
  function recentCard(r) {
    return el('button', { class: 'oz-recent', type: 'button', 'data-env': r.env, title: `${r.name} — ${r.sub}`, onclick: () => openRecent(r) },
      el('span', { class: 'oz-recent-pic' }, r.thumb ? el('img', { src: r.thumb, alt: '', loading: 'lazy' }) : el('span', { class: 'oz-recent-ic', html: icon(r.env === 'scene' ? 'scene' : KIND_ICON[r.kind] || 'studio', 26) })),
      el('span', { class: 'oz-recent-env', html: icon(r.env, 12) + '<i></i>' }, ENV_NAME[r.env] || 'Studio'),
      el('b', { text: r.name }), el('small', { text: r.sub }), el('small', { class: 'dim', text: [r.where, ago(r.when)].filter(Boolean).join(' · ') }));
  }
  async function renderHome() {
    let projects = []; try { if (PJ()) projects = await PJ().list(); } catch (e) { /* no storage: the list is empty */ }
    const aois = ML() ? ML().aois() : [], all = SH.recents(projects, aois), filt = home.dataset.filter || 'all', shown = all.filter((r) => filt === 'all' || r.env === filt);
    lastWorlds = SH.worlds(aois);
    const has = (env) => (env === 'island' ? !!(window.OzoneProcUI && OzoneProcUI.state().island) : env === 'planet' ? !!lsGet('ozone.planetPick') || lastWorlds.some((w) => w.env === 'planet') : projects.length > 0 || aois.length > 0);
    const card = (E) => el('section', { class: 'oz-env', 'data-env': E.id, 'aria-labelledby': 'ozEnv_' + E.id },
      el('div', { class: 'oz-env-pic', 'aria-hidden': 'true' }), el('div', { class: 'oz-env-body' },
        el('div', { class: 'oz-env-ic', html: icon(E.id, 22) }), el('h2', { id: 'ozEnv_' + E.id, text: E.name.toUpperCase() }), el('p', { class: 'oz-env-tag', text: E.tag }), el('p', { class: 'oz-env-about', text: E.about }),
        el('div', { class: 'oz-env-acts' }, E.actions.map(([k, label], i) => el('button', { type: 'button', class: i ? 'ozh-btn ghost' : 'ozh-btn', disabled: (k === 'resume' || k === 'open') && !has(E.id), title: (k === 'resume' || k === 'open') && !has(E.id) ? 'Nothing kept in this browser yet' : null, onclick: () => ACT[E.id + ':' + k](), text: label }))),
        E.more ? el('div', { class: 'oz-env-more' }, E.more.map(([k, label, title]) => el('button', { type: 'button', class: 'oz-link', title, onclick: () => ACT[E.id + ':' + k](), text: label }))) : null));
    // The second tier: the Vegetation Lab, the Terrain Lab, the City Creator, the Asset Library, the Scene Editor and Wetland Scene — smaller than the three environments, each with its picture and action.
    const tool = (T) => { const r = T.act ? { open: () => ACT[T.act](), about: T.about } : SH.resource(T.id);
      return el('section', { class: 'oz-tool-card', 'data-tool': T.id, 'aria-labelledby': 'ozTool_' + T.id },
        el('button', { type: 'button', class: 'oz-tool-pic', tabindex: '-1', 'aria-hidden': 'true', disabled: !r, onclick: () => r && r.open() }, el('span', { style: `background-image:url(${T.pic})` })),
        el('div', { class: 'oz-tool-body' },
          el('div', { class: 'oz-tool-head' }, el('span', { class: 'oz-tool-ic', html: icon({ assets: 'assets', veglab: 'veglab', terrainlab: 'terrain', city: 'city' }[T.id] || 'scene', 17) }), el('div', {}, el('h3', { id: 'ozTool_' + T.id, text: T.name }), el('small', { text: T.tag }))),
          el('p', { text: T.about }),
          el('div', { class: 'oz-tool-acts' }, el('button', { type: 'button', class: 'ozh-btn', disabled: !r, title: r ? r.about : 'Not available in this build', onclick: () => r.open(), text: T.action }),
            T.more && r && r.newScene ? el('button', { type: 'button', class: 'oz-link', onclick: () => r.newScene(), text: T.more + ' →' }) : null))); };
    const res = (r) => el('button', { class: 'oz-res', type: 'button', 'data-res': r.id, title: r.about, onclick: () => { r.open(); } }, el('span', { class: 'oz-res-ic', html: icon(r.icon || r.id, 20) }), el('span', {}, el('b', { text: r.name }), el('small', { text: r.about })));
    const tier2 = new Set(SH.HOME_TOOLS.map((t) => t.id)), libs = SH.RESOURCES.filter((r) => r.group !== 'app' && !tier2.has(r.id)), apps = SH.RESOURCES.filter((r) => r.group === 'app');
    const tabs = [['all', 'All'], ['studio', 'Studio'], ['scene', 'Scenes'], ['island', 'Island'], ['planet', 'Planet']];
    /* UPDATE: always on the Home bar. It asks the server for version.js uncached; reachable, it drops this app's cached
     * files and reloads, so the newest published build is what opens (an installed iPad app included). Unreachable
     * (offline), it keeps the cached files, so the app still opens. Projects and settings in this browser are not touched.
     * When a newer build is already known (html[data-update], set by app.js's checker), the button says so. */
    function updateButton() {
      const known = document.documentElement.dataset.update === '1';
      const b = el('button', { class: 'oz-tool ozh-update' + (known ? ' due' : ''), type: 'button', title: known ? 'A newer version has been published: load it' : 'Load the newest published version of OZONE Landscape', html: icon('update', 16) + '<span></span>' });
      b.querySelector('span').textContent = known ? 'Update available' : 'Update';
      b.addEventListener('click', async () => {
        if (b.disabled) return; b.disabled = true; const sp = b.querySelector('span'); sp.textContent = 'Checking…';
        let txt = '';
        try { const r = await fetch('version.js', { cache: 'no-store' }); if (r.ok) txt = await r.text(); } catch (e) { /* offline */ }
        if (!txt) { sp.textContent = 'Offline'; b.title = 'The server could not be reached: this version stays in use'; setTimeout(() => { b.disabled = false; sp.textContent = 'Update'; }, 3000); return; }
        const v = /OZONE_VERSION\s*=\s*'([^']+)'/.exec(txt); sp.textContent = v && v[1] !== self.OZONE_VERSION ? 'Updating to v' + v[1] + '…' : 'Refreshing…';
        try { if (self.caches) for (const k of await caches.keys()) if (k.startsWith('ozone-terrain-')) await caches.delete(k);
          if (navigator.serviceWorker) { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } } catch (e) { /* reload regardless */ }
        location.reload();
      });
      // a newer build noticed while Home is open (app.js sets html[data-update]) lights the button up
      if (!known && window.MutationObserver) { const mo = new MutationObserver(() => { if (document.documentElement.dataset.update !== '1') return; mo.disconnect(); b.classList.add('due'); b.title = 'A newer version has been published: load it'; if (!b.disabled) b.querySelector('span').textContent = 'Update available'; }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-update'] }); }
      return b;
    }
    home.replaceChildren(
      el('header', { class: 'oz-home-head' },
        el('div', { class: 'oz-home-brand' }, el('img', { src: 'brand/ozone_logo_96.png', alt: '', width: 38, height: 38 }), el('div', {}, el('img', { src: 'brand/ozone_word_light.png', alt: 'OZONE', width: 104, height: 27 }), el('small', { text: 'LANDSCAPE' }))),
        el('div', { class: 'oz-home-tools' }, apps.map((r) => el('button', { class: 'oz-tool', type: 'button', title: r.about, onclick: () => r.open(), html: icon(r.icon || r.id, 16) + '<span></span>' })).map((b, i) => { b.querySelector('span').textContent = apps[i].name; return b; }),
          updateButton(),
          el('span', { class: 'oz-home-ver', text: 'v' + (self.OZONE_VERSION || '') }))),
      el('main', { class: 'oz-home-main' },
        el('div', { class: 'oz-envs' }, SH.ENVIRONMENTS.map(card)),
        el('div', { class: 'oz-home-busy', hidden: true, role: 'status' }),
        el('section', { class: 'oz-shelf', 'aria-label': 'Labs, library and scenes' }, el('h3', { text: 'LABS, LIBRARY & SCENES' }), el('div', { class: 'oz-tools' }, SH.HOME_TOOLS.map(tool)), libs.length ? el('div', { class: 'oz-res-row' }, libs.map(res)) : null),
        el('section', { class: 'oz-recents', 'aria-label': 'Recent projects and worlds' },
          el('div', { class: 'oz-recents-head' }, el('h3', { text: 'RECENT' }), el('div', { class: 'oz-seg', role: 'radiogroup', 'aria-label': 'Show one environment' }, tabs.map(([k, t]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(filt === k), class: filt === k ? 'on' : '', onclick: () => { home.dataset.filter = k; renderHome(); }, text: t }))),
            el('button', { class: 'oz-link', type: 'button', onclick: ACT['studio:open'], text: 'All projects →' })),
          shown.length ? el('div', { class: 'oz-recent-row' }, shown.slice(0, 12).map(recentCard))
            : el('p', { class: 'oz-empty', text: all.length ? 'Nothing here yet in this environment.' : 'Nothing yet. Start a Studio project, make an island or generate a planet — what you open is kept in this browser and listed here.' }))),
      el('footer', { class: 'oz-home-foot' }, el('button', { class: 'oz-link', type: 'button', onclick: () => { hideHome(); closePicker(); const d = $('mpDemo'); if (d) d.click(); }, text: 'Explore the demonstration terrain →' }),
        el('span', { text: 'Studio is where landscapes are authored · Island is where regional landscapes are explored · Planet is where entire worlds are discovered' })));
  }
  function showHome() {
    if (window.OzonePlanetView) { if (OzonePlanetView.active) OzonePlanetView.hide(); if (OzonePlanetView.release) OzonePlanetView.release(); } // the globe's tiles and plants are let go while Home is up
    const d = document.querySelector('dialog.is-trip[open]'); if (d) d.close();
    closePicker(); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    state.home = true; home.hidden = false; renderHome(); sync(); const f = home.querySelector('.oz-env .ozh-btn'); if (f) f.focus({ preventScroll: true });
  }
  function hideHome() { if (!state.home) return; state.home = false; home.hidden = true; sync(); }
  // Esc on Home goes back to what was underneath, once there is something there to go back to (a session's first Home has only the demonstration terrain behind it).
  home.addEventListener('keydown', (e) => { if (e.key === 'Escape' && entered) { e.stopPropagation(); hideHome(); } });
  let entered = false; window.addEventListener('ozone-project', (e) => { if (e.detail && e.detail.reason === 'open') { entered = true; maybeChooser(); } });
  window.addEventListener('ozone-environment', (e) => { if (e.detail.env === 'planet' || e.detail.env === 'island') entered = true; });

  /* The picker, inside an environment: a way Home, and Island's own primary action. */
  (function wirePicker() {
    const m = $('mapPicker'); if (!m) return; const nav = m.querySelector('.mp-nav');
    if (nav) { const b = el('button', { type: 'button', class: 'mp-home', title: 'Back to OZONE Landscape Home: Studio, Island, Planet', onclick: () => showHome(), html: icon('home', 16) + '<span>Home</span>' }); (nav.querySelector('.mp-nav-tabs') || nav.firstChild).before(b); }
    const go = $('pwGo'); if (go) { const b = el('button', { type: 'button', id: 'ozIslandExplore', class: 'primary-button mp-load oz-island-go', title: 'Walk, drive and fly this island', onclick: () => resumeIsland(), html: 'EXPLORE ISLAND <span class="button-arrow">→</span>' }); go.before(b); }
    // The picker's Library tab is the Asset Library now: one catalogue, the same from Home and from a project.
    const lib = m.querySelector('.mp-nav-tabs [data-view=library]'); if (lib) lib.addEventListener('click', (e) => { if (!window.OzoneAssetsUI) return; e.stopImmediatePropagation(); e.preventDefault(); OzoneAssetsUI.open('studio'); }, true);
    // A source chosen in Studio's picker is where its next New Project starts.
    window.addEventListener('ozone:startsource', (e) => { if (m.dataset.env === 'studio' && typeof e.detail === 'string') lsSet('ozone.studioSource', e.detail); });
  })();

  /* ------------------------------------------------------------------------------------ Studio: design environments */
  const DE = { id: lsGet('ozone.designEnv') || 'all', before: null };
  if (!SH.designEnv(DE.id)) DE.id = 'all';
  let chip = null, chooserDue = false; const tabStyle = el('style', { id: 'ozDesignEnvTabs' }); document.head.append(tabStyle);
  const allTabs = () => [...document.querySelectorAll('#app .stu-tab[data-tab]')].map((t) => t.dataset.tab);
  const tabNow = () => (ST() && ST().prefs ? ST().prefs().ribbon.tab : 'home'), modeNow = () => (window.PlanCAD && PlanCAD.mode ? (typeof PlanCAD.mode === 'function' ? PlanCAD.mode() : PlanCAD.mode) : null);
  /** Arrange Studio for an activity. Nothing of the project, the camera or the scene is touched. */
  function setDesignEnv(id, opts) {
    const e = SH.designEnv(id); if (!e) return; const o = opts || {}, was = DE.id; if (id !== 'explore') DE.before = null; else if (was !== 'explore') DE.before = was;
    DE.id = id; if (id !== 'explore') lsSet('ozone.designEnv', id); document.body.dataset.denv = id; document.body.classList.toggle('oz-explore', id === 'explore');
    const offer = SH.tabsFor(id, allTabs()); tabStyle.textContent = offer ? allTabs().filter((t) => !offer.includes(t)).map((t) => `#app .stu-tab[data-tab="${t}"]{display:none}`).join('') : '';
    if (id !== 'explore' && id !== 'all' && !o.keepTab && ST()) { const L = SH.landing(id); if (L.mode && window.PlanCAD && PlanCAD.setMode) { try { PlanCAD.setMode(L.mode); } catch (err) { console.warn('[shell] design mode', err); } } ST().setTab(L.tab, true); if (e.dock && ST().toggleDock && document.getElementById('app').dataset[e.dock] === 'closed') ST().toggleDock(e.dock); }
    if (was === 'explore' || id === 'explore') window.dispatchEvent(new Event('resize'));
    sync(); if (!o.quiet && was !== id) toast(id === 'explore' ? 'Explore · the tools are put away — press ` (the key under Esc) to bring them back' : e.name + (id === 'all' ? '' : ' environment'));
    window.dispatchEvent(new CustomEvent('ozone-designenv', { detail: { id, was } }));
  }
  /** In and out of Explore, from any design environment, coming back to the one that was left. */
  const toggleExplore = () => setDesignEnv(DE.id === 'explore' ? DE.before || lsGet('ozone.designEnv') || 'all' : 'explore');
  function envMenu(anchor) {
    const items = ['Design environment', ...SH.DESIGN_ENVS.map((e) => (e.id === 'all' ? ['-', { label: e.name, state: DE.id === e.id ? 'now' : '', act: () => setDesignEnv(e.id) }] : [{ label: e.name + (e.id === 'explore' ? '   `' : ''), state: DE.id === e.id ? 'now' : '', act: () => setDesignEnv(e.id) }])).flat(), '-', { label: 'Choose with descriptions…', act: () => chooser(true) },
      ...(window.OzoneAssetsUI ? ['Resources', { label: 'Asset Library…', act: () => OzoneAssetsUI.open('studio') }, { label: 'Vegetation Lab…', act: () => OzoneAssetsUI.openLab() }] : []),
      ...(window.OzoneSceneEditor ? [{ label: 'Scene Editor', act: () => OzoneSceneEditor.enter() }] : []),
      ...(window.OzoneBuildLab ? [{ label: 'Building Lab…', act: () => OzoneBuildLab.open() }] : []),
      ...(window.OzoneCoastLab ? [{ label: 'Coastal Lab…', act: () => OzoneCoastLab.open() }] : [])];
    // A project cut from an island or a planet can go back to the place (extract.js). The project stays as it is.
    const sw = PJ() && PJ().current && PJ().current() ? PJ().current().sourceWorld : null, back = sw && window.OzoneExtract && OzoneExtract.returnLabel ? OzoneExtract.returnLabel(sw) : '';
    if (back) items.push('Source world', { label: back, act: () => OzoneExtract.returnToSource(sw) });
    if (ST() && ST().menu) ST().menu(anchor, items); else chooser(true);
  }
  /** The design environments as cards: shown when a project is opened from Home, and from the selector. */
  function chooser(force) {
    let c = $('ozEnvChooser'); if (c) c.remove(); if (!force && lsGet('ozone.designEnvAsk') === '0') return;
    const pick = (id) => { c.remove(); setDesignEnv(id); };
    c = el('div', { id: 'ozEnvChooser', class: 'oz-chooser', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose a design environment', onclick: (ev) => { if (ev.target === c) c.remove(); }, onkeydown: (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); c.remove(); } } },
      el('div', { class: 'oz-chooser-card' },
        el('div', { class: 'oz-chooser-head' }, el('div', {}, el('div', { class: 'eyebrow', text: 'STUDIO / DESIGN ENVIRONMENT' }), el('h2', { text: 'What are you working on?' }), el('p', { text: 'Each environment arranges the same project for one kind of work. Switch at any time from the selector in the top bar: the camera, the project and everything in it stay as they are.' })),
          el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Close', onclick: () => c.remove(), text: '×' })),
        el('div', { class: 'oz-chooser-grid' }, SH.DESIGN_ENVS.map((e) => el('button', { type: 'button', class: 'oz-chooser-item' + (DE.id === e.id ? ' on' : ''), 'data-denv': e.id, onclick: () => pick(e.id) }, el('span', { class: 'oz-chooser-ic', html: icon(e.icon, 22) }), el('b', { text: e.name }), el('small', { text: e.about })))),
        el('label', { class: 'oz-chooser-ask' }, (() => { const i = el('input', { type: 'checkbox' }); i.checked = lsGet('ozone.designEnvAsk') !== '0'; i.addEventListener('change', () => lsSet('ozone.designEnvAsk', i.checked ? '1' : '0')); return i; })(), ' Ask when a project is opened from Home')));
    document.body.append(c); const f = c.querySelector('.oz-chooser-item.on') || c.querySelector('.oz-chooser-item'); if (f) f.focus({ preventScroll: true });
  }
  function maybeChooser() { if (!chooserDue) return; chooserDue = false; setTimeout(() => { if (!state.home && document.body.dataset.env === 'studio' && $('mapPicker').hidden) chooser(false); }, 600); }
  (function wireStudio() {
    const actions = document.querySelector('#app .topbar .top-actions'), loc = document.querySelector('#app .topbar .location') || actions; if (!actions) return;
    const homeBtn = el('button', { type: 'button', id: 'ozHomeBtn', class: 'stu-open oz-homebtn', title: 'OZONE Landscape Home: Studio, Island, Planet, the Asset Library and the labs', 'aria-label': 'Home', onclick: () => showHome(), html: icon('home', 16) + '<span>Home</span>' });
    chip = el('button', { type: 'button', id: 'ozEnvChip', class: 'stu-open oz-envchip', title: 'Design environment: arrange Studio for one kind of work (` enters and leaves Explore)', 'aria-haspopup': 'menu', onclick: () => envMenu(chip), html: '<b>STUDIO</b><i></i><span></span>' + icon('chev', 12) });
    const brand = document.querySelector('#app .topbar .brand'); if (brand) brand.after(homeBtn, chip); else actions.prepend(homeBtn, chip);
    const back = el('div', { id: 'ozExploreBack', class: 'oz-explore-back', role: 'group', 'aria-label': 'Explore' },
      el('button', { type: 'button', title: 'OZONE Landscape Home', 'aria-label': 'Home', onclick: () => showHome(), html: icon('home', 14) }),
      el('button', { type: 'button', title: 'Bring the tools back (`)', onclick: () => toggleExplore(), html: icon('grid', 14) + '<span>Tools</span><kbd>`</kbd>' })); document.getElementById('app').append(back);
    // A tab picked by hand says which environment the work is in.
    document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('#app .stu-tab[data-tab]'); if (!t || DE.id === 'all' || DE.id === 'explore') return; const id = SH.envForTab(t.dataset.tab, modeNow(), DE.id); if (id !== DE.id) setDesignEnv(id, { keepTab: true, quiet: true }); });
    window.addEventListener('ozone-designmode', () => { if (DE.id === 'all' || DE.id === 'explore' || tabNow() !== 'design') return; const id = SH.envForTab('design', modeNow(), null); if (id !== DE.id) setDesignEnv(id, { keepTab: true, quiet: true }); });
    // ` : in and out of Explore, from anywhere in Studio (not while typing, in a game, on Home, or in another environment).
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Backquote' || e.ctrlKey || e.metaKey || e.altKey) return; const a = document.activeElement, tag = a && a.tagName ? a.tagName.toLowerCase() : '';
      if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !/^(range|checkbox|radio|button)$/.test(a.type)) || (a && a.isContentEditable)) return;
      if (document.body.dataset.env !== 'studio' || document.body.dataset.play || document.querySelector('dialog[open]')) return; e.preventDefault(); toggleExplore();
    });
    setDesignEnv(DE.id, { quiet: true, keepTab: true });
  })();

  /* -------------------------------------------------------------------------------------------- resources on Home */
  // The few things that belong to the application and not to a project: they open the start screen's own views.
  const startView = (v) => async () => { await picker('studio', 'real'); if (window.OzoneStart) OzoneStart.go(v); };
  SH.register({ id: 'settings', name: 'Settings', about: 'Graphics, performance and what this browser keeps', group: 'app', icon: 'gear', open: startView('settings') });
  SH.register({ id: 'help', name: 'Help', about: 'Controls, documentation and credits', group: 'app', icon: 'help', open: () => { hideHome(); if (window.OzoneAbout && OzoneAbout.open) OzoneAbout.open(); else { const h = $('helpButton'); if (h) h.click(); } } });

  Object.assign(SH, { home: showHome, closeHome: hideHome, isHome: () => state.home, environment: () => document.body.dataset.env, sync, picker, studioStart, resumeIsland, resumePlanet,
    designEnvironment: () => DE.id, setDesignEnvironment: setDesignEnv, toggleExplore, chooseDesignEnvironment: () => chooser(true), refresh: () => { if (state.home) renderHome(); } });
  sync();
})();
