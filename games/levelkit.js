/* OZONE — game LEVELS: a square designed in the engine, packed into one file a game can be played on (games/README.md).
 *
 * WHAT A LEVEL IS  The terrain as the engine was given it (the height grids, the hydrology margin, the mapped water, the
 *                  canopy heights), the GIS layers' features as they were read, the project's design (paint, grass,
 *                  earthworks, pins, sketches, ground photos, data layers: the project file, project.js), the models placed
 *                  by hand, the sky and hour, where the player starts, and the game's own settings. The forest is NOT in
 *                  it: the engine grows the same forest from the same ground every time.
 * ITS OWN GROUND   A level's terrain is keyed `level:<id>` rather than by where it came from, so playing a level never
 *                  overwrites anyone's design of the same square, and the level's design never mixes with theirs.
 * THE FILE         `<name>.o3level`: the level as JSON, gzipped. Grids are stored at 1 cm (16 bits) where the range allows,
 *                  coarser where it does not, with the step written beside them; masks as bytes. A plain .json is read too.
 * PUBLISHING       Put the file in games/<game>/levels/ and add a line for it to that folder's index.json; it is then offered
 *                  in Play. A file can also be opened in Play from the device without publishing it.
 * WHAT IS PUBLIC   A published level is on the games' public site, so a level never carries what belongs to a client's
 *                  job: the project's own details (client, number, location, author, notes), its named area, its link to
 *                  an OZONE GIS project and any credential are left out of every level (publicProject). The project's OWN
 *                  data layers (an imported file, an OZONE GIS layer) are left out too unless the export dialog's box is
 *                  ticked, and the level's line in index.json then says `"ownData": true`. tools/check-levels.mjs holds the
 *                  published files to this (privateFindings), in the tests and before the site is built.
 *
 * The first part is a pure core (no DOM), tested in test/levelkit.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneLevel = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KIND = 'ozone-game-level', VERSION = 1, NAN16 = 65535;
  const toB64 = (u8) => { if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64'); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b) => { if (typeof Buffer !== 'undefined') { const x = Buffer.from(b, 'base64'); return new Uint8Array(x.buffer, x.byteOffset, x.length); } const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  /** A float grid as 16-bit steps from its minimum: 1 cm where the range is under 655 m, the range over 65,534 otherwise. */
  function encodeGrid(a) {
    if (!a) return null; let lo = Infinity, hi = -Infinity; for (const v of a) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo === Infinity) { lo = 0; hi = 0; } const step = hi - lo <= 655.34 ? 0.01 : (hi - lo) / 65534, q = new Uint16Array(a.length);
    for (let i = 0; i < a.length; i++) { const v = a[i]; q[i] = Number.isFinite(v) ? Math.min(65534, Math.round((v - lo) / step)) : NAN16; }
    return { t: 'q16', n: a.length, min: lo, step, b64: toB64(new Uint8Array(q.buffer)) };
  }
  function decodeGrid(o) {
    if (!o) return null; if (o.t !== 'q16') throw new Error('Unknown grid encoding in this level'); const u = fromB64(o.b64), q = new Uint16Array(u.buffer.slice(u.byteOffset, u.byteOffset + o.n * 2)), a = new Float32Array(o.n);
    for (let i = 0; i < o.n; i++) a[i] = q[i] === NAN16 ? NaN : o.min + q[i] * o.step; return a;
  }
  const encodeBytes = (u8) => (u8 ? { t: 'u8', n: u8.length, b64: toB64(u8) } : null);
  const decodeBytes = (o) => (o ? fromB64(o.b64).slice(0, o.n) : null);
  const str = (v, d = '') => (typeof v === 'string' ? v : d), num = (v, d) => (Number.isFinite(+v) ? +v : d), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /** An id from a name: lower case, words joined by hyphens. */
  const slug = (s) => (String(s || 'level').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'level').slice(0, 48);
  /** The settings a game reads, kept within range. */
  function normSettings(s) { s = s && typeof s === 'object' ? s : {}; return { mode: s.mode === 'survey' ? 'survey' : 'blitz', minutes: clamp(Math.round(num(s.minutes, 10)), 1, 60), count: s.count == null ? null : clamp(Math.round(num(s.count, 0)), 8, 400), seed: s.seed == null ? null : num(s.seed, 0) >>> 0 }; }
  /** Check a level read from a file. Throws with a plain reason. */
  function validate(L) {
    if (typeof L === 'string') { try { L = JSON.parse(L); } catch (e) { throw new Error('This is not a level file (it is not JSON)'); } }
    if (!L || L.kind !== KIND) throw new Error('This is not an OZONE game level');
    if (num(L.v, 0) > VERSION) throw new Error('This level was made by a newer version of the app');
    const T = L.terrain; if (!T || !T.heights || !(num(T.width, 0) > 0) || !Array.isArray(T.origin)) throw new Error('This level has no terrain');
    return { ...L, id: slug(L.id || L.name), name: str(L.name, 'Level').slice(0, 80), game: str(L.game), settings: normSettings(L.settings) };
  }
  /** The terrain key a level's ground is stored under (project.js's terrainKey with the level's own source). */
  const terrainOf = (L) => ({ source: 'level:' + L.id, origin: L.terrain.origin.slice(0, 2), width: L.terrain.width, depth: L.terrain.depth || L.terrain.width, georef: true });
  /* ---- what a level may carry of the project it was made from (WHAT IS PUBLIC, above) */
  const OWN_SOURCES = ['file', 'ogc'], PRIVATE_INFO = ['client', 'number', 'location', 'author', 'notes'];
  const ownLayers = (pack) => ((pack && pack.project && Array.isArray(pack.project.layers) ? pack.project.layers : []).filter((l) => l && l.src && OWN_SOURCES.includes(l.src.type)));
  /** A project file as a level may hold it: a copy with the job's details, its named area, its OZONE GIS link and every
   *  credential gone, and (unless o.ownData) its own data layers and their stored text gone. Returns { pack, left } where
   *  left = { info: [fields that held something], layers: [names left out], kept: [names kept at the author's word] }. */
  function publicProject(pack, o) {
    if (!pack || typeof pack !== 'object' || !pack.project) return { pack: pack || null, left: { info: [], layers: [], kept: [] } };
    const keep = !!(o && o.ownData), P = pack.project, own = ownLayers(pack), drop = new Set(keep ? [] : own.map((l) => l.id));
    const info = { ...(P.info || {}) }, had = PRIVATE_INFO.filter((k) => str(info[k]).trim()); for (const k of PRIVATE_INFO) info[k] = '';
    const layers = (P.layers || []).filter((l) => !drop.has(l.id)).map((l) => { const src = { ...l.src }; delete src.token; return { ...l, src, note: '' }; });
    const project = { ...P, info, layers, aoi: '' }; delete project.gis; delete project.versions;
    const legacy = { ...(pack.legacy || {}) }; delete legacy.aoi;
    const blobs = {}; for (const [k, v] of Object.entries(pack.blobs || {})) { const m = /^layer\/(.+)\.geojson$/.exec(k); if (!(m && drop.has(m[1]))) blobs[k] = v; }
    return { pack: { ...pack, project, legacy, blobs }, left: { info: had, layers: keep ? [] : own.map((l) => l.name), kept: keep ? own.map((l) => l.name) : [] } };
  }
  /** What a level holds that a public file must not, as plain sentences (none = fit to publish). Own data layers are named
   *  apart, in `own`: they are allowed where the level's index line says "ownData": true. */
  function privateFindings(L) {
    const pack = L && L.project, P = pack && pack.project, out = { never: [], own: [] }; if (!P) return out;
    for (const k of PRIVATE_INFO) if (str(P.info && P.info[k]).trim()) out.never.push(`the project's ${k}`);
    if (P.gis) out.never.push('a link to an OZONE GIS project');
    if (str(P.aoi) || (pack.legacy && pack.legacy.aoi)) out.never.push("the project's named area");
    for (const l of P.layers || []) { if (l && l.src && l.src.token) out.never.push(`a credential on the layer "${l.name}"`); if (l && str(l.note).trim()) out.never.push(`a note on the layer "${l.name}"`); }
    out.own = ownLayers(pack).map((l) => l.name);
    return out;
  }
  /** The line a game's levels/index.json needs for a level file. `ownData: true` only when the level carries the author's own data layers. */
  const indexEntry = (L, file) => ({ id: L.id, name: L.name, file, size: Math.round(L.terrain.width), place: str(L.place), about: str(L.about), ...(privateFindings(L).own.length ? { ownData: true } : {}) });
  /** Rough size of a level's grids in bytes before compression (for the export dialog). */
  const rawSize = (L) => JSON.stringify(L).length;
  /* ---- shapes trimmed to the ground a level uses: the services answer with whole features that only touch the square — a
   * wetland or a lake can be tens of kilometres of outline — written to fifteen decimal places. A polygon is clipped to the
   * box (Sutherland–Hodgman, ring by ring, holes too: what is inside the box is unchanged), a line keeps the runs that come
   * into it, and coordinates are rounded (6 places of a degree is about 10 cm). */
  function clipRing(ring, b) {
    let pts = ring; const edges = [[(p) => p[0] >= b[0], (p, q) => [b[0], p[1] + (q[1] - p[1]) * (b[0] - p[0]) / (q[0] - p[0])]], [(p) => p[0] <= b[2], (p, q) => [b[2], p[1] + (q[1] - p[1]) * (b[2] - p[0]) / (q[0] - p[0])]],
      [(p) => p[1] >= b[1], (p, q) => [p[0] + (q[0] - p[0]) * (b[1] - p[1]) / (q[1] - p[1]), b[1]]], [(p) => p[1] <= b[3], (p, q) => [p[0] + (q[0] - p[0]) * (b[3] - p[1]) / (q[1] - p[1]), b[3]]]];
    for (const [inside, cross] of edges) { if (!pts.length) break; const out = []; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], pi = inside(p), qi = inside(q); if (pi) out.push(p); if (pi !== qi) out.push(cross(p, q)); } pts = out; }
    if (pts.length < 3) return null; const f = pts[0], l = pts[pts.length - 1]; if (f[0] !== l[0] || f[1] !== l[1]) pts.push([f[0], f[1]]); return pts;
  }
  function clipLine(line, b) {
    const runs = []; let cur = null; const inB = (p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
    for (let i = 0; i < line.length; i++) { const keep = inB(line[i]) || (i > 0 && inB(line[i - 1])) || (i < line.length - 1 && inB(line[i + 1])); if (keep) { if (!cur) runs.push(cur = []); cur.push(line[i]); } else cur = null; }
    return runs.filter((r) => r.length > 1);
  }
  const round = (k) => { const m = Math.pow(10, k); return (p) => [Math.round(p[0] * m) / m, Math.round(p[1] * m) / m]; };
  /** GeoJSON features trimmed to a box [west, south, east, north]; features left with nothing inside are dropped. */
  function trimFeatures(fs, b, places = 6) {
    const r = round(places), out = [];
    for (const f of fs || []) {
      const g = f && f.geometry; if (!g) { out.push(f); continue; } let geometry = null;
      if (g.type === 'Polygon') { const rings = g.coordinates.map((x) => clipRing(x, b)).filter(Boolean); if (rings.length && clipRing(g.coordinates[0], b)) geometry = { type: 'Polygon', coordinates: rings.map((x) => x.map(r)) }; }
      else if (g.type === 'MultiPolygon') { const ps = g.coordinates.map((pg) => (clipRing(pg[0], b) ? pg.map((x) => clipRing(x, b)).filter(Boolean).map((x) => x.map(r)) : null)).filter(Boolean); if (ps.length) geometry = { type: 'MultiPolygon', coordinates: ps }; }
      else if (g.type === 'LineString') { const rs = clipLine(g.coordinates, b); if (rs.length) geometry = rs.length === 1 ? { type: 'LineString', coordinates: rs[0].map(r) } : { type: 'MultiLineString', coordinates: rs.map((x) => x.map(r)) }; }
      else if (g.type === 'MultiLineString') { const rs = g.coordinates.flatMap((l) => clipLine(l, b)); if (rs.length) geometry = { type: 'MultiLineString', coordinates: rs.map((x) => x.map(r)) }; }
      else if (g.type === 'Point') { const c = g.coordinates; if (c[0] >= b[0] && c[0] <= b[2] && c[1] >= b[1] && c[1] <= b[3]) geometry = { type: 'Point', coordinates: r(c) }; }
      else geometry = g;
      if (geometry) out.push({ ...f, geometry });
    }
    return out;
  }
  /** The mapped water (metres from the centre) trimmed to ±half metres, to 0.1 m. */
  function trimMapped(m, half) {
    if (!m) return m; const b = [-half, -half, half, half], r = round(1);
    return { ...m, lines: (m.lines || []).flatMap((l) => clipLine(l, b)).map((l) => l.map(r)), polys: (m.polys || []).map((pg) => (clipRing(pg[0], b) ? pg.map((x) => clipRing(x, b)).filter(Boolean).map((x) => x.map(r)) : null)).filter(Boolean) };
  }
  return { KIND, VERSION, clipRing, clipLine, trimFeatures, trimMapped, encodeGrid, decodeGrid, encodeBytes, decodeBytes, validate, normSettings, slug, terrainOf, indexEntry, rawSize, toB64, fromB64, publicProject, privateFindings, ownLayers };
});

/* ---------------------------------------------------------------------------------------------------- in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneLevel && typeof S !== 'undefined') (function () {
  'use strict';
  const LV = window.OzoneLevel, $g = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let GAMES = null; const games = () => GAMES || (GAMES = fetch('games/index.json').then((r) => r.json()).then((j) => j.games || []).catch(() => [{ id: 'botanyblast', name: 'Botany Blast' }]));

  /* ---- gzip, where the browser has it (it is in every current browser); plain JSON otherwise */
  async function gzip(text) { if (typeof CompressionStream === 'undefined') return new Blob([text], { type: 'application/json' }); return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
  async function readBytes(buf) {
    const u = new Uint8Array(buf); if (u[0] === 0x1f && u[1] === 0x8b) { if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open a compressed level'); return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
    return new TextDecoder().decode(u);
  }

  /* ---- what is on screen, as a level */
  async function capture(o) {
    const D = S.demInput; if (!S.georef || !D) throw new Error('A level needs real terrain: load an HRDEM square first (the demonstration terrain is made up)');
    const I = D.info || {}, H = I.hgrid || {}, chm = I.chm || null, id = LV.slug(o.id || o.name);
    const pack = window.Project && Project.packCurrent ? await Project.packCurrent() : null;
    const AT = window.AtmosphereStudio && AtmosphereStudio.state, c = S.camera;
    return {
      kind: LV.KIND, v: LV.VERSION, id, name: o.name || 'Level', game: o.game, place: o.place || '', about: o.about || '', made: new Date().toISOString(),
      app: typeof OZONE_VERSION !== 'undefined' ? OZONE_VERSION : (self.OZONE_VERSION || ''),
      settings: LV.normSettings(o.settings),
      start: o.start === 'here' ? { x: c.x, z: c.z, yaw: c.yaw, pitch: c.pitch, mode: S.mode === 'drive' ? 'drive' : 'walk' } : null,
      sky: AT ? { preset: AT.preset, hour: S.hour, params: AT.params[AT.preset] || null } : { hour: S.hour },
      vegetation: { mode: S.projectMode || 'procedural', veg: S.vegMode || null },
      terrain: { origin: S.origin.slice(0, 2), width: D.metersX, depth: D.metersZ, name: I.name || '', details: I.details || '', badge: I.badge || '', location: I.location || '', sub: I.sub || '',
        heights: LV.encodeGrid(D.heights),
        detail: I.detail ? { w: I.detail.w, h: I.detail.h, values: LV.encodeGrid(I.detail.values) } : null,
        chm: chm ? { width: chm.width, height: chm.height, validPct: chm.validPct, max: chm.max, values: LV.encodeGrid(chm.values) } : null,
        hgrid: I.hgrid ? { n: H.n, hc: H.hc, haloM: H.haloM, z: LV.encodeGrid(H.z), nodata: LV.encodeBytes(H.nodata), mappedLine: LV.encodeBytes(H.mappedLine), mappedWater: LV.encodeBytes(H.mappedWater) } : null,
        mapped: LV.trimMapped(I.mapped || null, Math.max(D.metersX, D.metersZ) / 2 + ((I.hgrid && I.hgrid.haloM) || 0) + 20) },
      gis: typeof LAYERS !== 'undefined' && LAYERS.raw ? trimGis(LAYERS.raw) : null,
      placed: S.placed.filter((p) => p && typeof p.item === 'string' && !/^(glb|imp):/.test(p.item) && !p.hidden).map((p) => ({ ...p })), // imported models (session `glb:`, kept `imp:`) and hidden items stay out of a level
      project: LV.publicProject(pack, { ownData: !!o.ownData }).pack, // never the job's details; its own data layers only when asked (WHAT IS PUBLIC)
    };
  }
  // the GIS layers trimmed to the square and a margin (OSM buildings are already in metres and clipped to the square)
  function trimGis(raw) {
    const bb = HRDEMGis.bounds(S.origin[0], S.origin[1], S.width * 1.1, S.depth * 1.1), box = [bb.west, bb.south, bb.east, bb.north], data = {};
    for (const [k, v] of Object.entries(raw.data || {})) data[k] = k === 'osm' ? v : LV.trimFeatures(v, box);
    return { choices: raw.choices, data };
  }
  async function exportFile(o) {
    const L = await capture(o), text = JSON.stringify(L), blob = await gzip(text), a = document.createElement('a'), file = L.id + '.o3level' + (blob.type === 'application/json' ? '.json' : '');
    a.href = URL.createObjectURL(blob); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return { file, bytes: blob.size, raw: text.length, entry: LV.indexEntry(L, file), level: L };
  }

  /* ---- a level, played: its ground, its design, its layers, its models, its sky, its start */
  async function load(input, status) {
    status = status || (() => {}); let L = input;
    if (input instanceof ArrayBuffer || input instanceof Uint8Array) L = await readBytes(input);
    L = LV.validate(L); const T = L.terrain, terrain = LV.terrainOf(L), pid = 'lvl-' + L.id;
    status('Laying out the terrain…');
    if (L.project && window.Project && Project.importPacked) { try { await Project.importPacked(L.project, terrain, pid, L.name); } catch (e) { console.warn('[level] design not read', e); } }
    const hg = T.hgrid ? { n: T.hgrid.n, hc: T.hgrid.hc, haloM: T.hgrid.haloM, z: LV.decodeGrid(T.hgrid.z), nodata: LV.decodeBytes(T.hgrid.nodata), mappedLine: LV.decodeBytes(T.hgrid.mappedLine), mappedWater: LV.decodeBytes(T.hgrid.mappedWater) } : null;
    const chm = T.chm ? { width: T.chm.width, height: T.chm.height, validPct: T.chm.validPct, max: T.chm.max, values: LV.decodeGrid(T.chm.values) } : null;
    status('Modelling the water…'); await new Promise((r) => setTimeout(r, 30));
    applyDEM(LV.decodeGrid(T.heights), T.width, T.depth || T.width, { source: terrain.source, origin: terrain.origin, name: T.name || L.name, details: T.details || '', badge: 'LEVEL · ' + L.name.toUpperCase(), location: T.location || L.name, sub: T.sub || 'GAME LEVEL',
      detail: T.detail ? { w: T.detail.w, h: T.detail.h, values: LV.decodeGrid(T.detail.values) } : null, chm, hgrid: hg, mapped: T.mapped || null });
    if (typeof setProject === 'function') setProject(L.name);
    if (typeof setProjectMode === 'function') setProjectMode((L.vegetation && L.vegetation.mode) || 'procedural', L.vegetation && L.vegetation.veg);
    if (L.gis && L.gis.data && typeof loadLayers === 'function') { status('Laying the roads, wetlands and forest stands…'); await loadLayers(L.gis.choices, { data: L.gis.data }); }
    if (Array.isArray(L.placed) && L.placed.length) { S.placed = L.placed.filter((p) => p && typeof p.item === 'string' && !/^(glb|imp):/.test(p.item)); if (typeof afterPlacing === 'function') afterPlacing(); }
    if (L.sky && window.AtmosphereStudio && L.sky.preset) { const A = AtmosphereStudio; if (L.sky.params) { A.state.params[L.sky.preset] = L.sky.params; } A.set(L.sky.preset, { instant: true, keepHour: true }); }
    if (L.sky && Number.isFinite(L.sky.hour)) { const el = $g('sunSlider'); if (el) { el.value = L.sky.hour; el.dispatchEvent(new Event('input')); } }
    if (L.start) { Object.assign(S.camera, { x: L.start.x, z: L.start.z, yaw: L.start.yaw, pitch: L.start.pitch }); S.camera.y = heightAt(L.start.x, L.start.z) + 2.05; }
    if (typeof setMode === 'function') setMode(L.start && L.start.mode === 'drive' ? 'drive' : 'walk');
    return L;
  }

  /* ---- the export dialog (Move ▸ Game, Navigate ▸ Game) */
  function dialog() {
    let d = $g('levelExport'); if (d) return d;
    d = document.createElement('div'); d.id = 'levelExport'; d.className = 'modal-backdrop launch lvx'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lvxTitle');
    d.innerHTML = `<div class="modal"><button type="button" class="modal-close" id="lvxClose" aria-label="Close">×</button><div class="eyebrow">OZONE / GAME LEVEL</div><h2 id="lvxTitle">Export this square as a game level</h2>
      <p>The level is this terrain as it is now: its shape and water, the GIS layers, everything painted, sculpted and placed, the sky and the hour. The forest grows from it the same way every time.</p>
      <div class="lvx-grid">
        <label for="lvxGame">Game</label><select id="lvxGame"></select>
        <label for="lvxName">Name</label><input id="lvxName" type="text" maxlength="80" placeholder="Level 2 · Long Lake" />
        <label for="lvxPlace">Place</label><input id="lvxPlace" type="text" maxlength="80" placeholder="Halifax, Nova Scotia" />
        <label for="lvxAbout">About</label><input id="lvxAbout" type="text" maxlength="160" placeholder="One line shown in Play" />
        <label for="lvxMode">Game</label><select id="lvxMode"><option value="blitz">Blitz (timed)</option><option value="survey">Survey (no clock)</option></select>
        <label for="lvxMinutes">Minutes</label><select id="lvxMinutes"><option>5</option><option selected>10</option><option>15</option><option>20</option><option>30</option></select>
        <label for="lvxCount">Plants</label><select id="lvxCount"><option value="">By the size of the square</option><option>40</option><option>60</option><option>90</option><option>125</option><option>180</option><option>260</option></select>
        <label for="lvxSeed">Placements</label><select id="lvxSeed"><option value="new">New each game</option><option value="fixed">The same every game</option></select>
        <label for="lvxStart">Start</label><select id="lvxStart"><option value="here">Where I am now, facing this way</option><option value="default">The square's usual start</option></select>
      </div>
      <label class="lvx-own" id="lvxOwnRow" hidden><input type="checkbox" id="lvxOwn" /> <span id="lvxOwnText"></span></label>
      <p class="subtle-note" id="lvxPublic">A level is made to be published with a game, so the project's own details (client, number, location, author, notes) and its link to OZONE GIS are never put in it.</p>
      <p class="subtle-note" id="lvxNote"></p>
      <div class="launch-row"><button type="button" class="launch-card" id="lvxExport"><b>Export level</b><small>Download the level file</small></button><button type="button" class="launch-card" id="lvxPlay"><b>Play it now</b><small>Try it as it would be played</small></button></div>
      <div id="lvxDone" hidden><p class="subtle-note">To publish it: put <b id="lvxFile"></b> in <code id="lvxDir"></code> and add this line to that folder's <code>index.json</code> (in its <code>levels</code> list):</p><pre class="lvx-entry" id="lvxEntry"></pre><button type="button" class="outlined-button" id="lvxCopy">Copy the line</button></div>
    </div>`;
    (($g('stuView') && document.getElementById('app')) || document.body).append(d);
    const read = () => ({ game: $g('lvxGame').value, name: $g('lvxName').value.trim() || 'Level', place: $g('lvxPlace').value.trim(), about: $g('lvxAbout').value.trim(), start: $g('lvxStart').value, ownData: $g('lvxOwn').checked,
      settings: { mode: $g('lvxMode').value, minutes: +$g('lvxMinutes').value, count: $g('lvxCount').value ? +$g('lvxCount').value : null, seed: $g('lvxSeed').value === 'fixed' ? (Math.random() * 1e9) >>> 0 : null } });
    $g('lvxClose').addEventListener('click', () => { d.hidden = true; });
    $g('lvxExport').addEventListener('click', async () => {
      const b = $g('lvxExport'); b.disabled = true; $g('lvxNote').textContent = 'Packing the level…';
      try { const r = await exportFile(read()); $g('lvxNote').textContent = `Saved ${r.file} · ${(r.bytes / 1048576).toFixed(2)} MB`; $g('lvxFile').textContent = r.file; $g('lvxDir').textContent = 'games/' + r.level.game + '/levels/'; $g('lvxEntry').textContent = JSON.stringify(r.entry) + ','; $g('lvxDone').hidden = false; }
      catch (e) { $g('lvxNote').textContent = e.message; } finally { b.disabled = false; }
    });
    $g('lvxCopy').addEventListener('click', () => { navigator.clipboard?.writeText($g('lvxEntry').textContent).then(() => showToast('Copied'), () => showToast('Select the line and copy it')); });
    $g('lvxPlay').addEventListener('click', async () => {
      $g('lvxNote').textContent = 'Packing and opening the level…';
      try { const L = JSON.parse(JSON.stringify(await capture(read()))); d.hidden = true; if (window.OzoneLaunchUI && OzoneLaunchUI.playLevel) OzoneLaunchUI.playLevel(L); else await load(L); }
      catch (e) { $g('lvxNote').textContent = e.message; }
    });
    return d;
  }
  async function openExport() {
    const d = dialog(), gs = await games(); $g('lvxGame').innerHTML = gs.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
    if (!$g('lvxName').value) $g('lvxName').value = (window.Project && Project.current() && Project.current().name) || '';
    // The project's own data layers: left out unless asked for, and named so the choice is an informed one.
    const cur = window.Project && Project.current(), own = cur ? LV.ownLayers({ project: cur }).map((l) => l.name) : [];
    $g('lvxOwn').checked = false; $g('lvxOwnRow').hidden = !own.length; $g('lvxOwnText').textContent = own.length ? `Include my own data ${own.length === 1 ? 'layer' : 'layers'} (${own.slice(0, 4).join(', ')}${own.length > 4 ? ', …' : ''}). Left out unless ticked: in a published level ${own.length === 1 ? 'it becomes' : 'they become'} public.` : '';
    $g('lvxDone').hidden = true; $g('lvxNote').textContent = S.georef ? `This square: ${Math.round(S.width)} m · ${S.placed.length} models placed · the design of “${(window.Project && Project.current() && Project.current().name) || 'this project'}”.` : 'Load an HRDEM square first: the demonstration terrain cannot be a level.';
    $g('lvxExport').disabled = $g('lvxPlay').disabled = !S.georef; d.hidden = false;
  }
  const b = $g('levelExportButton'); if (b) b.addEventListener('click', openExport);
  window.OzoneLevelUI = { capture, exportFile, load, openExport, readBytes, games };
})();
