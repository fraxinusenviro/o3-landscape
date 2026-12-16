/* OZONE Terrain & Vegetation Engine — the PROJECT RECORD (HRDEMProject). Pure: no DOM, no storage. projectstore.js keeps it.
 *
 * Until this module a "project" was a row in `ozone.aois` and a handful of localStorage keys, each keyed by a terrain string
 * its module built for itself. That is enough for what a terrain IS (its paint, its earthworks) and cannot hold what is
 * ADDED to it afterwards: data layers, saved views, layout sheets. Those live here, in one record per terrain.
 *
 *   KEY        one record per TERRAIN, under the same key earthworks, paint and grass already use
 *              (`source|lat,lon|WxD`), so a project and its per-terrain data cannot name different ground.
 *   ABSENCE    is the grandfather rule, as in GPS2026felt: a terrain with no record gets one the first time it is opened,
 *              and a field a record lacks reads as its default. Nothing stored before this needs a migration.
 *   LEGACY     earthworks, paint, grass, pins, sketches and ground textures stay in the localStorage keys their modules
 *              own (LEGACY_KEYS names them). The record does not copy them; the PROJECT FILE gathers them, so a project
 *              can leave this browser and come back whole.
 *   LAYERS     ordered BOTTOM to TOP (the order they are drawn in). A layer is a source, a style and how it is used.
 *   FILE       `.ozone.json`: the record, the legacy keys' values and the layers' stored bytes (as text). Credentials
 *              (a token on a source) are never written to it.
 *
 * UMD: window.HRDEMProject / require('./project.js').
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMProject = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = 1, FILE_KIND = 'ozone-landscape-project';
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const str = (v, d = '') => (typeof v === 'string' ? v : d), num = (v, d) => (Number.isFinite(+v) ? +v : d), arr = (v) => (Array.isArray(v) ? v : []);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** The key every per-terrain store uses: the source, the origin to five places and the size in whole metres. */
  function terrainKey(t) { const o = arr(t && t.origin); return `${t.source}|${[0, 1].map((i) => (+o[i] || 0).toFixed(5)).join(',')}|${Math.round(t.width)}x${Math.round(t.depth)}`; }
  /** The localStorage keys other modules keep for a terrain, by what they hold. */
  const LEGACY = { earthworks: 'ozone.earth.', paint: 'ozone.paint.', grass: 'ozone.grass.', pins: 'ozone.pins.', sketches: 'ozone.wcsketch.', groundtex: 'ozone.groundtex.', plants: 'veg.edits.' }; // plants: the Plant Studio's added and edited plants (veg/engine.js EditStore)
  const legacyKeys = (key) => Object.fromEntries(Object.entries(LEGACY).map(([k, p]) => [k, p + key]));

  /* ---------------------------------------------------------------- layers */
  const KINDS = ['vector', 'raster'], SOURCES = ['arcgis', 'arcgis-image', 'wms', 'xyz', 'file', 'ogc'];
  const PALETTE = ['#ffb347', '#6fd3ff', '#ff6fae', '#b6f36a', '#c9a3ff', '#ffe066', '#5fe0c2', '#ff8a65'];
  const STYLE = () => ({ color: '#ffb347', fill: '#ffb347', fillOpacity: 0.25, width: 2, radius: 5, dash: false, label: '', classField: '', classes: {} });
  /** A layer as the app may rely on it: every field present, anything unusable replaced by its default. Returns null for junk. */
  function normLayer(l, i = 0) {
    if (!l || typeof l !== 'object') return null; const src = l.src && typeof l.src === 'object' ? l.src : {};
    if (!SOURCES.includes(src.type)) return null; const kind = KINDS.includes(l.kind) ? l.kind : (src.type === 'arcgis' || src.type === 'file' || src.type === 'ogc' ? 'vector' : 'raster');
    const st = Object.assign(STYLE(), l.style && typeof l.style === 'object' ? l.style : {}); if (!(l.style && l.style.color)) st.color = st.fill = PALETTE[i % PALETTE.length];
    st.fillOpacity = clamp(num(st.fillOpacity, 0.25), 0, 1); st.width = clamp(num(st.width, 2), 0.5, 12); st.radius = clamp(num(st.radius, 5), 1, 20); st.classes = st.classes && typeof st.classes === 'object' ? st.classes : {};
    return { id: str(l.id) || uid('ly'), name: str(l.name, 'Layer').slice(0, 120) || 'Layer', kind, src: { ...src, type: src.type, url: str(src.url) }, visible: l.visible !== false, opacity: clamp(num(l.opacity, 1), 0, 1),
      drape: l.drape !== false, style: st, added: num(l.added, Date.now()), note: str(l.note).slice(0, 400), credit: str(l.credit).slice(0, 200) };
  }
  const addLayer = (P, l) => { const n = normLayer(l, P.layers.length); if (n) P.layers.push(n); return n; };
  const removeLayer = (P, id) => { const i = P.layers.findIndex((l) => l.id === id); return i < 0 ? null : P.layers.splice(i, 1)[0]; };
  /** Move a layer one place up (toward the top of the drawing) or down; false at an end. */
  function moveLayer(P, id, dir) { const i = P.layers.findIndex((l) => l.id === id), j = i + (dir > 0 ? 1 : -1); if (i < 0 || j < 0 || j >= P.layers.length) return false; [P.layers[i], P.layers[j]] = [P.layers[j], P.layers[i]]; return true; }

  /* ---------------------------------------------------------------- views, sheets */
  function normView(v) { if (!v || typeof v !== 'object' || !v.camera) return null; const c = v.camera;
    return { id: str(v.id) || uid('vw'), name: str(v.name, 'View').slice(0, 80) || 'View', mode: ['walk', 'fly', 'orbit'].includes(v.mode) ? v.mode : 'fly', camera: { x: num(c.x, 0), y: num(c.y, 50), z: num(c.z, 0), yaw: num(c.yaw, 0), pitch: num(c.pitch, 0) },
      orbit: v.orbit && typeof v.orbit === 'object' ? { ...v.orbit } : null, thumb: str(v.thumb), made: num(v.made, Date.now()) }; }
  /** A name not yet used in a list of named things: "Sheet", "Sheet 2", "Sheet 3"… */
  function uniqueName(list, base) { const used = new Set(list.map((x) => x.name)); if (!used.has(base)) return base; for (let n = 2; ; n++) if (!used.has(base + ' ' + n)) return base + ' ' + n; }

  /* ---------------------------------------------------------------- the record */
  function create(t, name) { const now = Date.now(); return normalize({ id: uid('pr'), key: terrainKey(t), name: name || '', created: now, updated: now, terrain: { source: t.source, origin: arr(t.origin).slice(0, 2), width: t.width, depth: t.depth, georef: !!t.georef } }); }
  /** A record with every field present. Unknown fields are KEPT (a newer build's), junk entries in the lists are dropped. */
  function normalize(p) {
    p = p && typeof p === 'object' ? p : {}; const t = p.terrain && typeof p.terrain === 'object' ? p.terrain : {};
    return { ...p, v: VERSION, id: str(p.id) || uid('pr'), key: str(p.key), name: str(p.name).slice(0, 120), aoi: str(p.aoi), created: num(p.created, Date.now()), updated: num(p.updated, Date.now()), opened: num(p.opened, 0),
      terrain: { source: str(t.source, 'demo'), origin: arr(t.origin).slice(0, 2).map((v) => num(v, 0)), width: num(t.width, 500), depth: num(t.depth, 500), georef: !!t.georef },
      info: Object.assign({ client: '', number: '', location: '', author: '', company: 'Fraxinus Environmental & Geomatics', notes: '' }, p.info && typeof p.info === 'object' ? p.info : {}),
      layers: arr(p.layers).map(normLayer).filter(Boolean), views: arr(p.views).map(normView).filter(Boolean), sheets: arr(p.sheets).filter((s) => s && typeof s === 'object' && s.id), thumb: str(p.thumb) };
  }
  /** What a list shows of a record, without its sheets or layers. */
  const summary = (p) => ({ id: p.id, key: p.key, name: p.name, aoi: p.aoi, updated: p.updated, opened: p.opened, terrain: p.terrain, layers: p.layers.length, views: p.views.length, sheets: p.sheets.length, thumb: p.thumb });

  /* ---------------------------------------------------------------- the project file */
  const noSecrets = (l) => { const s = { ...l.src }; delete s.token; return { ...l, src: s }; };
  /** The file: the record (no credentials), the per-terrain values other modules keep, and the layers' stored text. */
  function pack(p, legacy, blobs) { return { kind: FILE_KIND, v: VERSION, exported: new Date().toISOString(), project: { ...normalize(p), layers: p.layers.map(noSecrets), versions: undefined }, legacy: legacy || {}, blobs: blobs || {} }; }
  /** Read a file back. Throws with a plain reason when it is not one of ours or was written by a newer build. */
  function unpack(f) {
    if (typeof f === 'string') { try { f = JSON.parse(f); } catch (e) { throw new Error('This is not a project file (it is not JSON)'); } }
    if (!f || f.kind !== FILE_KIND) throw new Error('This is not an OZONE landscape project file');
    if (num(f.v, 0) > VERSION) throw new Error('This project file was written by a newer version of the app');
    if (!f.project || !f.project.key) throw new Error('The project file names no terrain');
    return { project: normalize(f.project), legacy: f.legacy && typeof f.legacy === 'object' ? f.legacy : {}, blobs: f.blobs && typeof f.blobs === 'object' ? f.blobs : {} };
  }
  /** A file name from a project name. */
  const fileStem = (name) => (String(name || 'project').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'project').slice(0, 60);

  return { VERSION, FILE_KIND, LEGACY, PALETTE, uid, terrainKey, legacyKeys, normLayer, addLayer, removeLayer, moveLayer, normView, uniqueName, create, normalize, summary, pack, unpack, fileStem, defaultStyle: STYLE };
});
