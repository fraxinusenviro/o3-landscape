/* OZONE — PROJECT SAVING (classic script after projectstore.js; shares the explorer's globals).
 *
 * The project store (projectstore.js) keeps the record and its blobs; the modules keep their own per-terrain values
 * (earthworks, paint, grass, pins, sketches). This file adds three things on top:
 *
 *   SECTIONS   State that no module kept: the placed models and the flight path (and the camera, for a version).
 *              A module registers { save() → value, load(value, why) } under a name; the values travel in the
 *              record's `state`, so they are in the project file and in every version, and come back when the
 *              terrain is opened again. Project.section(name, def) is open to any module.
 *   SAVE       Everything is written as it changes (autosave). Ctrl+S writes now and says so.
 *   VERSIONS   A version is the whole project as a project file, kept on the device (blob `ver/<id>`), listed in
 *              the record's `versions`: named ones (Save version, Ctrl+Shift+S) until deleted, and automatic ones
 *              (at the start of a session and every 20 minutes of changes) of which the last five are kept.
 *              Restoring one first keeps the project as it is as a version, so a restore can itself be undone.
 *
 * Where it is all kept is the store's adapter (Project.storage()): this device today; a cloud store later takes the
 * same calls (see projectstore.js).
 *
 * Events: `ozone-project-versions` on window when the list of versions or the saved time changes.
 */
(function () {
  'use strict';
  // A game page keeps its level its own way (games/levelkit.js): no sections, versions or keys there.
  if (!window.Project || typeof S === 'undefined' || window.OZONE_GAME) return;
  const PM = Project.model, AUTO_KEEP = 5, AUTO_EVERY = 20 * 60e3, OPEN_GAP = 6 * 3600e3, START_DELAY = 6000;
  const SV = { sections: new Map(), timer: 0, loading: false, applied: '', queue: Promise.resolve(), busy: false, lastAuto: Date.now(), lastSig: '' };
  const toast = (t) => { if (typeof showToast === 'function') showToast(t); };
  const fire = () => window.dispatchEvent(new CustomEvent('ozone-project-versions'));
  const cur = () => Project.current();
  const here = (p) => !!p && p.key === Project.terrainKey();
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  /* ---------------------------------------------------------------- sections */
  function section(name, def) { if (!name || !def || typeof def.save !== 'function' || typeof def.load !== 'function') throw new Error('A section needs save() and load()'); SV.sections.set(name, def); return def; }
  function collect() { const out = {}; for (const [k, d] of SV.sections) { try { const v = d.save(); if (v !== undefined) out[k] = v; } catch (e) { console.warn('[save]', k, e); } } return out; }
  /** The sections into the current record: only once its own sections were read back into the scene (SV.applied), and only
   *  while it is this terrain's — a terrain being replaced, or a record still opening, is never saved over. */
  function store() { clearTimeout(SV.timer); const p = cur(); if (!here(p) || SV.loading || SV.applied !== p.id) return false; p.state = collect(); Project.touch(true); return true; }
  function changed() { if (SV.loading) return; clearTimeout(SV.timer); SV.timer = setTimeout(store, 500); }
  function apply(state, why) {
    SV.loading = true;
    try { for (const [k, d] of SV.sections) { if (why === 'open' && d.onOpen === false) continue; try { d.load(state && typeof state === 'object' ? state[k] : undefined, why); } catch (e) { console.warn('[save] load', k, e); } } } finally { SV.loading = false; }
    const p = cur(); if (p) SV.applied = p.id;
  }

  // Placed models. Those a module made for itself (planet structures, seeded oddities) are its own, and stay; imported
  // GLB models live in the session only (their bytes are not kept), so they are not saved either.
  const generated = (it) => !!(it && (it.planet || it.seeded));
  // A model imported into the Asset Library IS kept (assetlib.js, IndexedDB `ozone-assets`), so its placements are saved under
  // its library id (`imp:<id>`) and found again in the session's models on load (sceneobjects.js saveItem / loadItem); a model
  // imported for the session only still is not. Every item carries a stable id (given on load to one saved before ids).
  const SO = () => window.OzoneScene || null;
  const keepItem = (it) => !!it && typeof it.item === 'string' && !it.item.startsWith('glb:') && !generated(it) && Number.isFinite(it.x) && Number.isFinite(it.z);
  // A new terrain's record is bound a while after the terrain is drawn (the store is read and written first: seconds, and far
  // more on a slow device), and an empty scene (procworld.js) is handed back before that. Models put down on the new terrain
  // in between belong to it, not to the record it replaces: they are noted here (`early`, with the terrain they went onto) and
  // kept when that terrain's record opens, rather than wiped by its saved list. `known`: the ids there were when last bound.
  const unbound = () => { const p = cur(); return !here(p) || SV.applied !== p.id; };
  const EARLY = { known: new Set(), early: new Map() };
  function track() {
    if (SV.loading) return;
    if (!unbound()) { EARLY.early.clear(); EARLY.known = new Set(S.placed.map((it) => it && it.id)); return; }
    const key = Project.terrainKey(); for (const it of S.placed) if (it && it.id && !generated(it) && !EARLY.known.has(it.id) && !EARLY.early.has(it.id)) EARLY.early.set(it.id, { it, key });
  }
  /** The models put down early on this record's terrain that are still in the scene. */
  const earlyFor = (p) => { const live = new Set(S.placed), out = []; for (const { it, key } of EARLY.early.values()) if (key === p.key && live.has(it)) out.push(it); return out; };
  section('placed', {
    label: 'Placed models',
    save: () => { const so = SO(), out = []; for (const it of S.placed) { if (generated(it)) continue; const o = so ? so.saveItem(it, so.impOf) : { ...it }; if (keepItem(o)) out.push(o); } return out; },
    load: (v, why) => { const so = SO(), own = S.placed.filter(generated), p = cur(), carry = why === 'open' && p ? earlyFor(p) : []; S.placed.length = 0; S.placed.push(...own);
      if (carry.length) { const have = new Set((Array.isArray(v) ? v : []).map((it) => it && it.id).filter(Boolean)); S.placed.push(...carry.filter((it) => !have.has(it.id))); setTimeout(changed, 0); } // and written into the record once it is applied
      EARLY.early.clear(); if (Array.isArray(v)) for (const it of v) if (keepItem(it)) S.placed.push(so ? so.loadItem(it, so.sessionOf) : it); if (so) { so.ensureIds(S.placed); if (so.loaded) so.loaded(); } if (typeof afterPlacing === 'function') afterPlacing(); EARLY.known = new Set(S.placed.map((it) => it && it.id)); },
    count: (v) => (Array.isArray(v) ? v.length : 0),
  });
  // The flight path: its points (the speed, the look and the loop are settings of the panel, not of the terrain).
  section('tour', {
    label: 'Flight path',
    save: () => (S.tour.pts.length ? { pts: S.tour.pts.map((q) => ({ x: +q.x.toFixed(2), z: +q.z.toFixed(2), agl: q.agl })) } : undefined),
    load: (v) => { if (typeof tourStop === 'function') tourStop(); S.tour.pts = v && Array.isArray(v.pts) ? v.pts.filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z)).map((q) => ({ x: q.x, z: q.z, agl: Number.isFinite(q.agl) ? q.agl : S.tour.agl })) : []; if (typeof tourBuild === 'function') tourBuild(); },
    count: (v) => (v && Array.isArray(v.pts) ? v.pts.length : 0),
  });
  // Where the camera was: brought back by a version, not on opening (the terrain's own start view is kept for that).
  section('camera', {
    label: 'Camera', onOpen: false,
    save: () => ({ mode: S.mode, camera: { ...S.camera }, orbit: { ...S.orbit } }),
    load: (v, why) => { if (why !== 'restore' || !v || !v.camera) return; if (typeof setMode === 'function' && ['walk', 'fly', 'orbit'].includes(v.mode)) setMode(v.mode); if (v.orbit) Object.assign(S.orbit, v.orbit); Object.assign(S.camera, v.camera); },
  });

  // Follow the changes: models placed or removed, the flight path drawn or cleared.
  window.addEventListener('ozone-placed-changed', () => { track(); changed(); });
  if (typeof window.tourBuild === 'function') { const f = window.tourBuild; window.tourBuild = function () { const r = f.apply(this, arguments); changed(); return r; }; }
  window.addEventListener('ozone-project', (e) => { if (e.detail && e.detail.reason === 'open') { const p = cur(); if (here(p)) apply(p.state, 'open'); fire(); startVersion(); } });
  const last = () => { store(); Project.flush(); };
  window.addEventListener('pagehide', last); document.addEventListener('visibilitychange', () => { if (document.hidden) last(); });

  /* ---------------------------------------------------------------- save */
  async function save(quiet) {
    const p = cur(); if (!p) return false; store(); await Project.flush(); fire();
    if (!quiet) toast(`Saved · ${p.name} · ${Project.storage().label.toLowerCase()} · ${clock(Date.now())}`);
    return true;
  }
  function status() {
    const p = cur(), t = Project.lastSaved() || (p ? p.updated : 0), st = Project.storage();
    return { storage: st, saved: t, text: t ? `Saved ${clock(t)}` : 'Not saved yet', versions: p && Array.isArray(p.versions) ? p.versions.length : 0 };
  }

  /* ---------------------------------------------------------------- versions */
  const list = () => { const p = cur(); return p && Array.isArray(p.versions) ? p.versions : []; };
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + s.length; }
  /** What a version holds, for its row: designs, layers, views, sheets, models, paint. */
  function summarize(pack) {
    const P = pack.project || {}, L = pack.legacy || {}, st = P.state || {};
    let ops = 0; try { const e = JSON.parse(L.earthworks || 'null'); ops = Array.isArray(e) ? e.length : e && Array.isArray(e.ops) ? e.ops.length : 0; } catch (e) { ops = 0; }
    let pins = 0; try { const v = JSON.parse(L.pins || '[]'); pins = Array.isArray(v) ? v.length : 0; } catch (e) { pins = 0; }
    return { ops, layers: (P.layers || []).length, views: (P.views || []).length, sheets: (P.sheets || []).length, placed: Array.isArray(st.placed) ? st.placed.length : 0, path: st.tour && st.tour.pts ? st.tour.pts.length : 0, pins, paint: !!L.paint, grass: !!L.grass, geology: !!(P.geology && (P.geology.exposures || []).length) };
  }
  const hasContent = (s) => s.ops || s.layers || s.views || s.sheets || s.placed || s.path || s.pins || s.paint || s.grass || s.geology;
  // A version's fingerprint leaves out what changes on its own (the times, the picture, the camera).
  const sigOf = (pack) => hash(JSON.stringify([pack.legacy, pack.blobs, { ...pack.project, updated: 0, opened: 0, thumb: '', state: { ...(pack.project.state || {}), camera: undefined } }]));
  function describe(s) {
    const bits = [[s.ops, 'design operation'], [s.layers, 'layer'], [s.views, 'view'], [s.sheets, 'sheet'], [s.placed, 'model'], [s.pins, 'pin']].filter(([n]) => n).map(([n, w]) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`);
    if (s.path) bits.push('a flight path'); if (s.paint) bits.push('painted biomes'); if (s.grass) bits.push('grass'); if (s.geology) bits.push('geology');
    return bits.join(' · ') || 'nothing designed yet';
  }

  /** Keep the project as it is now as a version. auto: one of the kept-five; skipped when nothing changed since the last. */
  // One version is written at a time; a second asked for meanwhile waits its turn (an automatic one that would wait is let go).
  function saveVersion(name, auto) {
    if (auto && SV.busy) return Promise.resolve(null);
    const run = SV.queue.then(() => writeVersion(name, auto)); SV.queue = run.catch(() => null); return run;
  }
  async function writeVersion(name, auto) {
    const p = cur(); if (!here(p)) return null; SV.busy = true;
    try {
      store(); const pack = await Project.packCurrent(); if (!pack || cur() !== p) return null;
      const sum = summarize(pack), sig = sigOf(pack);
      if (auto && (!hasContent(sum) || (list()[0] && list()[0].sig === sig))) return null;
      const text = JSON.stringify(pack), id = PM.uid('v');
      await Project.blobPut('ver/' + id, text, p.id);
      const v = { id, name: String(name || '').trim().slice(0, 80) || (auto ? 'Autosave' : 'Version ' + (list().filter((x) => !x.auto).length + 1)), at: Date.now(), auto: !!auto, size: text.length, sig, sum };
      p.versions = [v, ...list()];
      const autos = p.versions.filter((x) => x.auto), drop = new Set(autos.slice(AUTO_KEEP).map((x) => x.id));
      for (const x of drop) await Project.blobDel('ver/' + x, p.id);
      p.versions = p.versions.filter((x) => !drop.has(x.id)); SV.lastAuto = Date.now();
      Project.touch(true); await Project.flush(); fire();
      if (!auto) toast(`Version “${v.name}” kept · ${describe(sum)}`);
      return v;
    } catch (e) { console.warn('[save] version', e); toast('The version was not kept: ' + (e.message || 'storage refused it')); return null; } finally { SV.busy = false; }
  }
  async function removeVersion(id) {
    const p = cur(); if (!p || !list().some((x) => x.id === id)) return false;
    await Project.blobDel('ver/' + id, p.id); p.versions = list().filter((x) => x.id !== id); Project.touch(true); await Project.flush(); fire(); return true;
  }
  function renameVersion(id, name) { const v = list().find((x) => x.id === id); if (!v || !String(name || '').trim()) return false; v.name = String(name).trim().slice(0, 80); v.auto = false; Project.touch(true); fire(); return true; }

  /** Bring a version back: the project as it is now is kept first, then the version's record, values and blobs are
   *  written and every module reads them again. */
  async function restore(id, ask) {
    const p = cur(), v = list().find((x) => x.id === id); if (!here(p) || !v) return false;
    if (ask !== false && !confirm(`Restore “${v.name}” (${day(v.at)})?\n\nThe project as it is now is kept as a version first, so this can be undone.`)) return false;
    const text = await Project.blobGet('ver/' + id, p.id); if (!text) { toast('This version is missing its saved data'); return false; }
    let f; try { f = PM.unpack(text); } catch (e) { toast(e.message); return false; }
    const before = await saveVersion(`Before restoring “${v.name}”`, false);
    if (!before) return false;
    const now = cur(); if (now !== p) return false;
    for (const k of (await Project.blobKeys(p.id)).filter(Project.fileBlob)) await Project.blobDel(k, p.id);
    for (const [k, val] of Object.entries(f.blobs)) await Project.blobPut(k, val, p.id);
    const failed = Project.writeLegacy(p.key, f.legacy);
    const next = { ...f.project, id: p.id, key: p.key, aoi: p.aoi || f.project.aoi, terrain: p.terrain, created: p.created, opened: p.opened, updated: Date.now(), versions: list(), thumb: f.project.thumb || p.thumb };
    reloadModules();
    await Project.replace(next);
    const cam = SV.sections.get('camera'); if (cam) { try { cam.load(next.state && next.state.camera, 'restore'); } catch (e) { /* the view stays */ } }
    if (window.TerrainExplorer && TerrainExplorer.setProject) TerrainExplorer.setProject(next.name);
    fire(); toast(`“${v.name}” restored` + (failed.length ? ` — ${failed.join(', ')} did not fit in this browser's storage` : ''));
    return true;
  }
  /** The modules that keep their values per terrain read them again: earthworks (and the studios' sketches with it),
   *  the biome paint, the pins, the grass. */
  function reloadModules() {
    try { if (typeof earthNewTerrain === 'function') earthNewTerrain(); } catch (e) { console.warn('[save] earthworks', e); }
    try { if (typeof loadPins === 'function') loadPins(); } catch (e) { console.warn('[save] pins', e); }
    try { if (typeof paintNewTerrain === 'function') paintNewTerrain(); } catch (e) { console.warn('[save] paint', e); }
    try { if (window.GrassPaint) GrassPaint.state.key = ''; } catch (e) { /* read again on its next frame */ }
    try { if (window.VegApp && VegApp.refreshEdits) VegApp.refreshEdits(true); } catch (e) { console.warn('[save] plants', e); }
  }

  // Automatic versions: one at the start of a session on a terrain (if the last is older than six hours), then one every
  // twenty minutes while something changes.
  let startTimer = 0;
  function startVersion() { clearTimeout(startTimer); startTimer = setTimeout(() => { const v = list()[0]; if (!v || Date.now() - v.at > OPEN_GAP) saveVersion('Session start', true); }, START_DELAY); }
  setInterval(() => { if (!document.hidden && Date.now() - SV.lastAuto > AUTO_EVERY) saveVersion('Autosave', true); }, 60e3);

  /* ---------------------------------------------------------------- keys */
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key || '').toLowerCase() !== 's') return;
    e.preventDefault();
    if (e.shiftKey) { const n = prompt('Name this version', ''); if (n !== null) saveVersion(n, false); } else save();
  });

  // Anything already open when this file ran.
  { const p = cur(); if (here(p)) apply(p.state, 'open'); }

  window.ProjectSave = { section, sections: () => [...SV.sections.keys()], collect, store, save, status, versions: list, saveVersion, removeVersion, renameVersion, restore, describe, summarize, day, clock, AUTO_KEEP };
  Project.section = section; Project.save = save; Project.saveVersion = saveVersion; Project.restore = restore;
})();
