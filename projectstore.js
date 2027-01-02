/* OZONE — the PROJECT STORE (classic script after layers.js; shares the explorer's globals). The record is project.js's.
 *
 * One IndexedDB database, `ozone-projects`, with two stores:
 *
 *   projects   the records, by id, indexed by terrain key (one record per terrain).
 *   blobs      bytes and long text a record points at — an imported layer's GeoJSON, a 3D capture placed on a sheet —
 *              under `<project id>/<name>`. localStorage (about 5 MB for everything) could not hold one imported layer.
 *
 * The CURRENT project follows the terrain: every new terrain (rebuildWorld → layersNewTerrain) binds the record of that
 * terrain, making it the first time. The map loader says which named area it was (adopt), so the record carries the name
 * and the area's id. Everything that changes a record calls touch(); the write is debounced.
 *
 * If IndexedDB is not there (a private window in some browsers), the record lives in memory for the session and the app
 * says so once: nothing else changes.
 *
 * Events: `ozone-project` on window, detail { reason: 'open' | 'change' | 'list' }.
 */
(function () {
  const PM = window.HRDEMProject, DB = 'ozone-projects', ST = { cur: null, db: null, mem: new Map(), memBlobs: new Map(), pending: null, timer: 0, warned: false, binding: null };
  const fire = (reason) => window.dispatchEvent(new CustomEvent('ozone-project', { detail: { reason } }));
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  function open() {
    if (ST.db) return Promise.resolve(ST.db); if (ST.opening) return ST.opening;
    ST.opening = new Promise((ok) => {
      let r; try { r = indexedDB.open(DB, 1); } catch (e) { ok(null); return; }
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' }).createIndex('key', 'key', { unique: false }); if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs'); };
      r.onsuccess = () => { ST.db = r.result; ST.db.onversionchange = () => { ST.db.close(); ST.db = null; ST.opening = null; }; ok(ST.db); };
      r.onerror = r.onblocked = () => ok(null);
    }).then((d) => { if (!d && !ST.warned) { ST.warned = true; console.warn('[project] IndexedDB is not available: projects are kept for this session only'); } return d; });
    return ST.opening;
  }
  const tx = async (store, mode, fn) => { const d = await open(); if (!d) return undefined; try { return await fn(d.transaction(store, mode).objectStore(store)); } catch (e) { console.warn('[project]', e); return undefined; } };
  /* ---------------------------------------------------------------- where projects are kept: the STORAGE ADAPTER
   * Everything below reads and writes through ST.ad. LOCAL is this device (IndexedDB, or memory when that is missing).
   * A cloud store is another object with the same methods, passed to Project.useAdapter: nothing else changes.
   *   byKey(terrainKey) → record | null     put(record)      list() → records      get(id) → record | null      del(id)
   *   blobPut(key, value)    blobGet(key) → value | null    blobDel(key)    blobKeys(prefix) → keys (whole, with the prefix)
   * A blob's key is `<project id>/<name>`. Records come back as stored: the store normalizes them. */
  const LOCAL = {
    id: 'local', label: 'This device', note: "This browser's storage on this device (IndexedDB). Export a project file to keep a copy elsewhere.",
    async byKey(key) { const d = await open(); if (!d) return [...ST.mem.values()].find((p) => p.key === key) || null; const r = await tx('projects', 'readonly', (s) => req(s.index('key').getAll(key))); return r && r.length ? r.sort((a, b) => b.updated - a.updated)[0] : null; },
    async put(p) { ST.mem.set(p.id, p); await tx('projects', 'readwrite', (s) => req(s.put(p))); },
    async list() { const d = await open(); return d ? (await tx('projects', 'readonly', (s) => req(s.getAll()))) || [] : [...ST.mem.values()]; },
    async get(id) { const d = await open(); return d ? (await tx('projects', 'readonly', (s) => req(s.get(id)))) || null : ST.mem.get(id) || null; },
    async del(id) { ST.mem.delete(id); await tx('projects', 'readwrite', (s) => req(s.delete(id))); },
    async blobPut(k, value) { ST.memBlobs.set(k, value); const d = await open(); if (d) { await tx('blobs', 'readwrite', (s) => req(s.put(value, k))); ST.memBlobs.delete(k); } },
    async blobGet(k) { if (ST.memBlobs.has(k)) return ST.memBlobs.get(k); return (await tx('blobs', 'readonly', (s) => req(s.get(k)))) ?? null; },
    async blobDel(k) { ST.memBlobs.delete(k); await tx('blobs', 'readwrite', (s) => req(s.delete(k))); },
    async blobKeys(pre) { const d = await open(); if (!d) return [...ST.memBlobs.keys()].filter((k) => k.startsWith(pre)); const ks = (await tx('blobs', 'readonly', (s) => req(s.getAllKeys(IDBKeyRange.bound(pre, pre + '\uffff'))))) || []; return ks.map(String); },
  };
  const NEED = ['byKey', 'put', 'list', 'get', 'del', 'blobPut', 'blobGet', 'blobDel', 'blobKeys'];
  ST.ad = LOCAL; ST.saved = 0;
  const byKey = (key) => ST.ad.byKey(key);
  async function put(p) { await ST.ad.put(p); ST.saved = Date.now(); window.dispatchEvent(new CustomEvent('ozone-project-saved', { detail: { id: p.id, at: ST.saved } })); }
  async function list() { return ((await ST.ad.list()) || []).map(PM.normalize).sort((a, b) => (b.opened || b.updated) - (a.opened || a.updated)); }
  async function get(id) { const p = await ST.ad.get(id); return p ? PM.normalize(p) : null; }
  const bkey = (id, name) => id + '/' + name;
  const blobPut = (name, value, id) => ST.ad.blobPut(bkey(id || ST.cur.id, name), value);
  const blobGet = (name, id) => ST.ad.blobGet(bkey(id || ST.cur.id, name));
  const blobDel = (name, id) => ST.ad.blobDel(bkey(id || ST.cur.id, name));
  async function blobKeys(id) { const pre = id + '/'; return ((await ST.ad.blobKeys(pre)) || []).map((k) => String(k).slice(pre.length)); }
  /** Keep projects somewhere else from now on (a cloud store, one day). The current terrain's project is bound again from it. */
  function useAdapter(a) {
    if (!a || NEED.some((m) => typeof a[m] !== 'function')) throw new Error('A project store needs ' + NEED.join(', '));
    if (ST.ad === a) return; flush(); ST.ad = a; ST.cur = null; fire('list'); return bind();
  }
  /** Version blobs (`ver/…`) belong to the device's history of a project, not to its file. */
  const fileBlob = (k) => !k.startsWith('ver/');

  /* ---------------------------------------------------------------- the current project */
  const terrain = () => ({ source: S.source, origin: S.origin, width: S.width, depth: S.depth, georef: !!S.georef });
  const sceneName = () => { const t = (document.getElementById('locationName')?.textContent || '').trim(); return t ? t.replace(/\w\S*/g, (w) => w[0] + w.slice(1).toLowerCase()) : ''; };
  async function bind() {
    const t = terrain(), key = PM.terrainKey(t), run = (ST.binding = {});
    let p = await byKey(key); if (ST.binding !== run) return ST.cur;
    if (!p) p = PM.create(t, S.source === 'demo' ? 'Demonstration terrain' : ''); else p = PM.normalize(p);
    p.terrain = { ...p.terrain, ...t, origin: t.origin.slice(0, 2) }; p.opened = Date.now();
    if (ST.pending && ST.pending.key === key) { p.name = ST.pending.name || p.name; p.aoi = ST.pending.aoi || p.aoi; ST.pending = null; }
    if (!p.name) p.name = sceneName() || (S.source === 'demo' ? 'Demonstration terrain' : 'Untitled terrain');
    // A square cut from an island or a planet remembers the world it came from (shell.js sourceWorld): where on it, how
    // large, and every setting that makes that world again. The project is its own from here on; this is only the way back.
    if (!p.sourceWorld && window.OzoneShell && OzoneShell.sourceWorld) { try { const o = OzoneShell.sourceWorld(p.terrain, { island: (s, n) => (window.OzoneProcWorld ? OzoneProcWorld.parseSource(s, n) : null), planet: (s) => (window.OzonePlanet ? OzonePlanet.parseSource(s) : null) }, Date.now()); if (o) p.sourceWorld = { ...o, engine: self.OZONE_VERSION || '' }; } catch (e) { console.warn('[project] source world', e); } }
    // What was chosen when it was cut (extract.js): extent, resolution, components, the camera and the sky there. The latest extraction of this square is the one kept.
    if (p.sourceWorld && window.OzoneExtract && OzoneExtract.recordFor) { try { const x = OzoneExtract.recordFor(p.terrain.source, p.terrain.width); if (x && (!p.sourceWorld.extraction || p.sourceWorld.extraction.when !== x.when)) p.sourceWorld = { ...p.sourceWorld, extraction: x }; } catch (e) { console.warn('[project] extraction', e); } }
    ST.cur = p; await put(p); fire('open'); return p;
  }
  /** The map loader's word on which named area the terrain just loaded is. */
  function adopt(a) {
    if (!a) return; const info = { name: a.name || '', aoi: a.id || '', key: PM.terrainKey(terrain()) };
    if (ST.cur && ST.cur.key === info.key) { let ch = false; if (info.name && ST.cur.name !== info.name) { ST.cur.name = info.name; ch = true; } if (info.aoi && ST.cur.aoi !== info.aoi) { ST.cur.aoi = info.aoi; ch = true; } if (ch) touch(); }
    ST.pending = info;
  }
  function touch(quiet) { const p = ST.cur; if (!p) return; p.updated = Date.now(); clearTimeout(ST.timer); ST.timer = setTimeout(() => put(p), 400); if (!quiet) fire('change'); }
  const flush = () => { if (ST.cur) { clearTimeout(ST.timer); return put(ST.cur); } };
  window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  /** A small picture of the 3D view, for the Workspace. Drawn in the same task as the frame, or the buffer is already gone. */
  function snapshot(w = 360) {
    try { if (typeof draw !== 'function') return ''; draw(performance.now() * 0.001, true); const c = document.createElement('canvas'), k = canvas.height / canvas.width; c.width = w; c.height = Math.round(w * k); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.72); } catch (e) { return ''; }
  }
  function refreshThumb() { const p = ST.cur; if (!p || document.hidden) return; const t = snapshot(); if (t && t.length > 2000) { p.thumb = t; touch(true); fire('list'); } }

  async function remove(id) { const p = await get(id); if (!p) return; for (const k of await blobKeys(id)) await blobDel(k, id); await ST.ad.del(id);
    if (!ST.cur || ST.cur.key !== p.key) for (const key of Object.values(PM.legacyKeys(p.key))) { try { localStorage.removeItem(key); } catch (e) { /* nothing kept */ } }
    fire('list'); }

  /* ---------------------------------------------------------------- the project file */
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const aoiOf = (p) => { try { return (JSON.parse(lsGet('ozone.aois') || '[]') || []).find((a) => a.id === p.aoi) || null; } catch (e) { return null; } };
  /** A project as its file's contents: the record, the per-terrain values, the named area and the layers' stored text. */
  async function packFile(id) {
    await flush(); const p = id && (!ST.cur || id !== ST.cur.id) ? await get(id) : ST.cur; if (!p) return null;
    const legacy = {}; for (const [k, key] of Object.entries(PM.legacyKeys(p.key))) { const v = lsGet(key); if (v != null) legacy[k] = v; }
    const a = aoiOf(p); if (a) legacy.aoi = JSON.stringify(a);
    const blobs = {}; for (const k of (await blobKeys(p.id)).filter(fileBlob)) { const v = await blobGet(k, p.id); if (typeof v === 'string') blobs[k] = v; }
    return PM.pack(p, legacy, blobs);
  }
  async function exportFile(id) {
    const f = await packFile(id); if (!f) return; const p = f.project;
    const text = JSON.stringify(f), el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); el.download = PM.fileStem(p.name) + '.ozone.json'; el.click(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
    showToast(`Project file saved · ${(text.length / 1048576).toFixed(text.length > 1048576 ? 1 : 2)} MB`);
  }
  /** The current project as a file's contents (no download): for a game level (games/levelkit.js). */
  async function packCurrent() {
    await flush(); const p = ST.cur; if (!p) return null;
    const legacy = {}; for (const [k, key] of Object.entries(PM.legacyKeys(p.key))) { const v = lsGet(key); if (v != null) legacy[k] = v; }
    const blobs = {}; for (const k of (await blobKeys(p.id)).filter(fileBlob)) { const v = await blobGet(k, p.id); if (typeof v === 'string') blobs[k] = v; }
    return PM.pack(p, legacy, blobs);
  }
  /** A pack brought in under another terrain (a game level's own key), replacing whatever that terrain had, without asking:
   *  a level's terrain belongs to the level alone, so nobody's design is overwritten. */
  async function importPacked(pack, terrain, id, name) {
    const f = PM.unpack(pack), p = f.project; p.terrain = { ...p.terrain, ...terrain }; p.key = PM.terrainKey(p.terrain); p.id = id; if (name) p.name = name; p.aoi = '';
    const old = await get(id); if (old) { for (const k of (await blobKeys(id)).filter(fileBlob)) await blobDel(k, id); p.versions = old.versions || []; }
    const keys = PM.legacyKeys(p.key); for (const k of Object.keys(keys)) { try { if (f.legacy[k] != null) localStorage.setItem(keys[k], f.legacy[k]); else localStorage.removeItem(keys[k]); } catch (e) { console.warn('[level] stored', k, 'did not fit'); } }
    for (const [k, v] of Object.entries(f.blobs)) await blobPut(k, v, id);
    p.updated = Date.now(); await put(p); return p;
  }
  /** Bring a project file in. The terrain itself is not in the file: it is loaded again from where it came from.
   *  opts.quiet (a copy fetched from OZONE GIS, gisstore.js): replace what is here without asking and say nothing;
   *  opts.keep: fields of the record to set on the way in (its `updated`, so a fetched copy is not made newer than its source). */
  async function importFile(file, opts = {}) {
    const f = PM.unpack(typeof file === 'string' ? file : await file.text()), p = f.project, old = await byKey(p.key);
    if (old && !opts.quiet && !confirm(`“${old.name}” is already here for this terrain. Replace it with the file's project?`)) return null;
    if (old && opts.quiet && old.id !== p.id) { for (const k of await blobKeys(old.id)) await blobDel(k, old.id); await ST.ad.del(old.id); } // another record on this ground: the caller asked first (its versions go with it)
    else if (old) { p.id = old.id; p.versions = old.versions || []; for (const k of (await blobKeys(old.id)).filter(fileBlob)) await blobDel(k, old.id); }
    const keys = PM.legacyKeys(p.key), failed = [];
    for (const [k, v] of Object.entries(f.legacy)) { if (k === 'aoi' || !keys[k]) continue; try { localStorage.setItem(keys[k], v); } catch (e) { failed.push(k); } }
    if (f.legacy.aoi) { try { const a = JSON.parse(f.legacy.aoi), all = JSON.parse(lsGet('ozone.aois') || '[]') || []; if (a && a.id && !all.some((x) => x.id === a.id)) { all.unshift(a); localStorage.setItem('ozone.aois', JSON.stringify(all)); } } catch (e) { failed.push('area'); } }
    for (const [k, v] of Object.entries(f.blobs)) await blobPut(k, v, p.id);
    p.updated = Date.now(); Object.assign(p, opts.keep || {}); await put(p);
    if (ST.cur && ST.cur.key === p.key) { ST.cur = p; fire('open'); } else fire('list');
    if (!opts.quiet) showToast(`“${p.name}” imported` + (failed.length ? ` — ${failed.join(', ')} did not fit in this browser's storage` : '') + (ST.cur && ST.cur.key === p.key ? '' : ' · open it from the Workspace'));
    return p;
  }
  /** Open a project that is not the current one: its terrain is loaded again from the map loader's area. */
  async function openProject(id) {
    const p = await get(id); if (!p) return; if (ST.cur && p.id === ST.cur.id) return;
    if (p.terrain.source === 'demo') { document.getElementById('resetDemo')?.click(); return; }
    if (p.aoi && window.HRDEMMapLoader && HRDEMMapLoader.openAoi && HRDEMMapLoader.aois().some((a) => a.id === p.aoi)) { HRDEMMapLoader.openAoi(p.aoi); return; }
    if (window.OzoneProcUI && OzoneProcUI.openSource(p.terrain.source, p.terrain.width, p.name)) return;
    if (window.OzonePlanetUI && OzonePlanetUI.openSource(p.terrain.source, p.terrain.width, p.name)) return;
    if (window.OzoneTerrainLab && OzoneTerrainLab.openSource(p.terrain.source, p.terrain.width, p.name)) return;
    if (window.OzoneCoastLab && OzoneCoastLab.openSource(p.terrain.source, p.terrain.width, p.name)) return;
    if (p.terrain.georef && window.HRDEMMapLoader && HRDEMMapLoader.openAt) { HRDEMMapLoader.openAt(p.terrain.origin[0], p.terrain.origin[1], Math.round(p.terrain.width), p.name); return; }
    showToast('This project stands on an imported elevation file: import that file again and the project opens with it');
  }

  /** Write a terrain's per-module values (a file's or a version's `legacy`): each one there is set, each one missing is
   *  removed. Returns the names that did not fit. */
  function writeLegacy(key, legacy) {
    const keys = PM.legacyKeys(key), failed = [];
    for (const k of Object.keys(keys)) { try { if (legacy[k] != null) localStorage.setItem(keys[k], legacy[k]); else localStorage.removeItem(keys[k]); } catch (e) { failed.push(k); } }
    return failed;
  }
  /** Put a record in the current one's place (a version brought back) and tell everything it was opened. */
  async function replace(p) { clearTimeout(ST.timer); ST.cur = PM.normalize(p); await put(ST.cur); fire('open'); return ST.cur; }

  // Follow the terrain. layersNewTerrain is called by rebuildWorld for every new terrain.
  if (typeof layersNewTerrain === 'function') { const f = layersNewTerrain; layersNewTerrain = function () { const r = f.apply(this, arguments); bind(); return r; }; }
  window.Project = { packCurrent, packFile, importPacked, useAdapter, adapters: { local: LOCAL }, storage: () => ({ id: ST.ad.id, label: ST.ad.label || ST.ad.id, note: ST.ad.note || '' }), lastSaved: () => ST.saved,
    terrainKey: () => PM.terrainKey(terrain()), blobKeys, fileBlob, writeLegacy, replace, model: PM, current: () => ST.cur, ready: () => (ST.cur ? Promise.resolve(ST.cur) : bind()), bind, adopt, touch, flush, list, get, remove, open: openProject, exportFile, importFile, blobPut, blobGet, blobDel, snapshot, refreshThumb,
    rename: (name) => { if (ST.cur && name && name.trim()) { ST.cur.name = name.trim().slice(0, 120); if (window.TerrainExplorer && TerrainExplorer.setProject) TerrainExplorer.setProject(ST.cur.name); touch(); fire('list'); } } };
  if (typeof S !== 'undefined' && S.source) bind();
  setTimeout(() => { if (ST.cur && !ST.cur.thumb) refreshThumb(); }, 9000);
})();
