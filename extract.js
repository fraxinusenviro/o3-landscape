/* OZONE LANDSCAPE — extraction: a place on an island or a planet, cut out as a Studio project (phase 6).
 *
 * Island Travel's "Open in Studio" and the planet's "LAND HERE" open a dialog here: the area of interest on a small map,
 * how large the square is, what comes with it, what it will cost, and a name. EXTRACT then hands the choice to the builders
 * that were already there (procworld.js go/build for an island, planetview.js land for a planet): nothing is generated
 * here. What was chosen is written on the project (`sourceWorld.extraction`, projectstore.js), and Studio's environment
 * menu reads it back to return to the place. Nothing is ever written back to the source world.
 *
 * What is real, and what is fixed:
 *   EXTENT       100–4000 m on an island; the planet's own sizes (250 m … 4 km, never more than 0.8 of its radius).
 *   RESOLUTION   not a choice. The builder samples the ground at min(1001, max(257, extent + 1)) points a side
 *                (procworld.js nodesFor) and the analyses on the engine's 257 × 257 grid, so the cell follows the extent.
 *   COMPONENTS   terrain always comes. The others are taken off what the builder hands the engine (applyDEM's `info`),
 *                and are kept with the square in this browser so it opens the same way the next time.
 *
 * The first part is a pure core (no DOM), tested in test/extract.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneExtract = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /** The engine's analysis grid (app.js N) and the paint grid (paint.js PAINT.n): both fixed. */
  const ENGINE_N = 257, PAINT_N = 256, DETAIL_MIN = 257, DETAIL_MAX = 1001;
  const SIZES = [250, 500, 1000, 2000, 4000];
  const LIMITS = { island: { min: 100, max: 4000 }, planet: { min: 250, max: 4000, ofRadius: 0.8 } };
  /** Over this the forest is grown round the viewer instead of over the whole square (procworld.js, planetview.js). */
  const STREAM_OVER = 1200;
  const KINDS = { island: 'Island', planet: 'Planet' };

  /* -------------------------------------------------------------------------------------------------- the extent */
  /** The sizes offered: an island takes any whole metre between its limits; a planet only its own list. */
  function sizesFor(kind, ctx) {
    if (kind === 'planet') { const R = Number(ctx && ctx.radius) || 0, L = LIMITS.planet; return SIZES.filter((s) => s >= L.min && s <= L.max && (!R || s <= R * L.ofRadius)); }
    return SIZES.filter((s) => s >= LIMITS.island.min && s <= LIMITS.island.max);
  }
  /** → { extent, clamped, why }: the extent the builder will really be given. */
  function clampExtent(kind, extent, ctx) {
    const want = Math.round(Number(extent)); let got, why = '';
    if (kind === 'planet') {
      const list = sizesFor('planet', ctx); if (!list.length) return { extent: 0, clamped: true, why: 'This planet is too small to cut a square from.' };
      const w = Number.isFinite(want) ? want : 1000; got = list.reduce((b, s) => (Math.abs(s - w) < Math.abs(b - w) ? s : b), list[0]);
      if (got !== want) why = `A planet is cut in its own sizes (${list.map(km).join(', ')}).`;
    } else {
      const L = LIMITS.island; got = clamp(Number.isFinite(want) ? want : 1000, L.min, L.max);
      if (got !== want) why = `An island square is ${L.min} m to ${km(L.max)} a side.`;
    }
    return { extent: got, clamped: got !== want, why };
  }
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m');

  /* ---------------------------------------------------------------------------------------------- the resolution */
  /** Points a side of the drawn ground: the same rule as procworld.js nodesFor (tested against it). */
  const nodesFor = (extent) => clamp(Math.round(extent) + 1, DETAIL_MIN, DETAIL_MAX);
  /** The grids a square of `extent` metres is built on. Nothing here can be chosen: it is what the builder does. */
  function grid(extent) {
    const n = nodesFor(extent), cell = extent / (n - 1), engineCell = extent / (ENGINE_N - 1);
    // The hydrology's window: the square and a halo of 150–600 m round it (procworld.js build).
    const halo = Math.round(clamp(extent * 0.6, 150, 600) / engineCell), hydroN = ENGINE_N + 2 * halo;
    return { extent, nodes: n, cell, engineNodes: ENGINE_N, engineCell, hydroNodes: hydroN, haloM: halo * engineCell, paintNodes: PAINT_N, fixed: true,
      why: `Fixed by the builder: the terrain is sampled at ${n} × ${n} points (${fmtCell(cell)} cells), the analyses on ${ENGINE_N} × ${ENGINE_N} (${fmtCell(engineCell)}). A smaller square is finer; over 1 km it is coarser.` };
  }
  const fmtCell = (c) => (c < 1 ? c.toFixed(2) : +c.toFixed(1)) + ' m';

  /* ---------------------------------------------------------------------------------------------- the components */
  /** What can come with a square. `fixed` always comes; `kinds` are the sources that have it; `needs` a fact of the source. */
  const COMPONENTS = [
    { id: 'terrain', name: 'Terrain', fixed: true, kinds: ['island', 'planet'], about: 'Heights, the sea at its level and the lakes lying flat. Always comes: it is the square.' },
    { id: 'rivers', name: 'Rivers and upstream inflow', kinds: ['island', 'planet'], about: 'The source’s watercourses as mapped ones, with the water that reaches them from beyond the square. Without them Studio models the drainage from the terrain alone.' },
    { id: 'biomes', name: 'Biomes and vegetation', kinds: ['island', 'planet'], about: 'The source’s biomes laid out as land-cover paint, which the plants are grown from. Without them the square takes Studio’s default forest.' },
    { id: 'settlement', name: 'Roads and buildings', kinds: ['island'], about: 'The island’s roads and building footprints as map layers. The terrain stays graded where they ran.' },
    { id: 'geology', name: 'Bedrock', kinds: ['planet'], needs: 'env', about: 'The planet’s lithology under the square: new rock exposures take the planet’s bed where they are placed.' },
    { id: 'sky', name: 'Sky and time of day', kinds: ['island', 'planet'], needs: 'sky', about: 'Studio opens under the sky and the hour you are looking at now.' },
  ];
  /** The components this source really has. ctx: { env: the planet has its environment on, sky: a sky/hour there is to carry }. */
  function componentsFor(kind, ctx) {
    const c = ctx || {}; return COMPONENTS.filter((k) => k.kinds.includes(kind) && (!k.needs || !!c[k.needs]));
  }
  /** A choice made whole: every offered component true or false, the fixed ones true, nothing the source has not got. */
  function normalizeComponents(kind, chosen, ctx) {
    const out = {}; for (const k of componentsFor(kind, ctx)) out[k.id] = k.fixed ? true : !(chosen && chosen[k.id] === false); return out;
  }

  /* ------------------------------------------------------------------------------------------------ the estimate */
  /**
   * What a build holds and how long it takes, roughly. Memory counts the terrain's own arrays and its mesh, not the
   * plants or the textures (those depend on the settings of the view, not on the square). The time is a class, not a
   * promise: 'short' (a few seconds), 'medium' (tens of seconds), 'long' (a minute or more).
   * ctx: { ready: the source's own maps are already made (the island's region; the planet's rivers) }.
   */
  function estimate(kind, extent, components, ctx) {
    const g = grid(extent), c = components || {}, n2 = g.nodes * g.nodes, h2 = g.hydroNodes * g.hydroNodes, e2 = ENGINE_N * ENGINE_N;
    const parts = {
      heights: e2 * 4 * 2, // the engine's grid and its smoothed copy
      detail: n2 * 4, // the drawn surface
      mesh: n2 * 24 + (g.nodes - 1) * (g.nodes - 1) * 6 * 4, // positions and normals, and the triangles, were all of it drawn at once (an upper bound)
      hydrology: h2 * (4 + 1 + (c.rivers ? 1 + 4 : 0)) + h2 * 4 * 4, // the window, its masks, and the fields worked out on it
      paint: c.biomes ? PAINT_N * PAINT_N * 2 : 0,
    };
    const bytes = Object.values(parts).reduce((a, b) => a + b, 0);
    // Samples of the source taken, weighted by what one costs: an island is read off its region's grids, a planet is
    // made from its noise at every point.
    const samples = n2 + e2 + h2 + (c.biomes ? PAINT_N * PAINT_N : 0), per = kind === 'planet' ? 9e-6 : 1.2e-6;
    let seconds = 2.5 + samples * per + h2 * 6e-6; const waits = [];
    if (!(ctx && ctx.ready)) { if (kind === 'planet') { seconds += 45; waits.push('the planet’s rivers and lakes are traced first'); } else { seconds += 8; waits.push('the island’s region is mapped first'); } }
    const timeClass = seconds < 10 ? 'short' : seconds < 30 ? 'medium' : 'long';
    return { bytes, parts, seconds: Math.round(seconds), timeClass, timeLabel: TIME_LABEL[timeClass], waits, vegetation: vegetationFor(kind, extent) };
  }
  const TIME_LABEL = { short: 'a few seconds', medium: 'tens of seconds', long: 'a minute or more' };
  /** How the square is planted: an island's is always grown round the viewer; a planet's is, over 1.2 km. */
  const vegetationFor = (kind, extent) => (kind === 'island' || extent > STREAM_OVER ? 'communities' : 'forest');
  const fmtBytes = (b) => (b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB');

  /* ---------------------------------------------------------------------------------------------------- the place */
  const wrapLon = (l) => { l = ((l + 180) % 360 + 360) % 360 - 180; return l === -180 ? 180 : l; };
  /** The local solar hour at a longitude when the sun stands over `sunLon` (planetview.js: noon is under the sun). */
  const solarHour = (lon, sunLon) => (((12 + (lon - sunLon) / 15) % 24) + 24) % 24;
  /** The point x m east and z m south of (lat, lon) on a planet of radius R, as planet.js patch lays its square out.
   *  PL: planet.js (dirOf, frame, latLon). → [lat, lon]. */
  function offsetLatLon(PL, R, lat, lon, x, z) { const d = planetDir(PL, R, lat, lon)(x, z); return PL.latLon(d); }
  /** → dirAt(x, z): the direction from the planet's centre of a point of the square's plane (azimuthal equidistant). */
  function planetDir(PL, R, lat, lon) {
    const u = PL.dirOf(lat, lon), fr = PL.frame(u), E = fr.e, N = fr.n;
    return (x, z) => { const dd = Math.hypot(x, z); if (dd < 1e-9) return [u[0], u[1], u[2]]; const a = dd / R, ca = Math.cos(a), sa = Math.sin(a) / dd, tx = E[0] * x - N[0] * z, ty = E[1] * x - N[1] * z, tz = E[2] * x - N[2] * z; return [u[0] * ca + tx * sa, u[1] * ca + ty * sa, u[2] * ca + tz * sa]; };
  }
  /** A cheap picture of a planet's ground: → sample(x, z, res) → [r, g, b, elevation] in the square's plane about (lat, lon). */
  function planetSampler(PL, world, lat, lon) {
    const dir = planetDir(PL, world.R, lat, lon), peak = world.peak || 1000;
    return (x, z, res) => { const d = dir(x, z), e = world.elev(d[0], d[1], d[2], res), id = world.biome(d[0], d[1], d[2], e, 0);
      if (id === 'ocean' || !PL.BIOMES[id]) { const k = clamp(-e / (peak * 0.2), 0, 1); return [46 - 30 * k, 104 - 56 * k, 150 - 62 * k, e]; }
      const c = PL.BIOMES[id].rgb; return [c[0], c[1], c[2], e]; };
  }

  /* ----------------------------------------------------------------------------------------------------- the plan */
  const cleanName = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 80);
  /**
   * Everything an extraction is, checked against what the builders can do.
   * req: { kind: 'island' | 'planet', params: the source's settings, at: { x, z } | { lat, lon }, extent (m), components,
   *        name, ctx: { radius (planet), span (island, m across), env, sky, ready } }
   * deps (optional): { island(params, size, at) → source id, planet(params, at) → source id } (procworld.js, planet.js).
   * → { ok, errors, notes, kind, at, extent, resolution, components, name, estimate, vegetation, source }
   */
  function plan(req, deps) {
    const r = req || {}, kind = r.kind === 'planet' ? 'planet' : r.kind === 'island' ? 'island' : null, ctx = r.ctx || {}, errors = [], notes = [];
    if (!kind) return { ok: false, errors: ['Only an island or a planet can be extracted from.'], notes };
    const ex = clampExtent(kind, r.extent, ctx); if (ex.clamped && ex.why) notes.push(ex.why); if (!ex.extent) errors.push(ex.why);
    let at = null; const a = r.at || {};
    if (kind === 'island') {
      const x = Math.round(Number(a.x)), z = Math.round(Number(a.z));
      if (!Number.isFinite(x) || !Number.isFinite(z)) errors.push('The centre of the square is not a place on the island.');
      else { const h = ctx.span ? ctx.span / 2 : Infinity, cx = clamp(x, -h, h), cz = clamp(z, -h, h); if (cx !== x || cz !== z) notes.push('The centre was brought back inside the island’s map.'); at = { x: cx, z: cz, auto: false }; }
    } else {
      const lat = Number(a.lat), lon = Number(a.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) errors.push('The centre of the square is not a place on the planet.');
      else at = { lat: +clamp(lat, -90, 90).toFixed(5), lon: +wrapLon(lon).toFixed(5) };
    }
    const components = normalizeComponents(kind, r.components, ctx), extent = ex.extent || 0, resolution = extent ? grid(extent) : null;
    const est = extent ? estimate(kind, extent, components, ctx) : null;
    let source = ''; if (at && extent && deps && deps[kind]) { try { source = String((kind === 'island' ? deps.island(r.params, extent, at) : deps.planet(r.params, at)) || ''); } catch (e) { errors.push('The source id could not be made: ' + (e.message || e)); } }
    return { ok: !errors.length, errors, notes, kind, params: r.params || null, at, extent, resolution, components, name: cleanName(r.name), estimate: est, vegetation: est ? est.vegetation : null, source };
  }

  /* ----------------------------------------------------------------------------------------- continuity: the sky */
  /**
   * What of the source's sky Studio can take. src: island { id: the look chosen in Island Travel ('' = Studio's own sky) };
   * planet { id: its atmosphere ('natural' = its own air), sunLon, lon }. isStudio(id): the sky is one Studio draws.
   * → { id: a Studio sky or null, hour: the solar hour or null, any } — an island's look brings its own hour.
   */
  function skyCarry(kind, src, isStudio) {
    const s = src || {}, ok = (id) => !!id && id !== 'natural' && (!isStudio || !!isStudio(id)); let id = null, hour = null;
    if (kind === 'planet') { if (ok(s.id)) id = s.id; if (Number.isFinite(s.sunLon) && Number.isFinite(s.lon)) hour = Math.round(solarHour(s.lon, s.sunLon) * 4) / 4 % 24; }
    else if (ok(s.id)) id = s.id;
    return { id, hour, any: id != null || hour != null };
  }

  /* ---------------------------------------------------------------------------- what the project keeps, and reads */
  /** The record of an extraction, as kept on the project (sourceWorld.extraction) and beside the square in this browser. */
  function record(pl, more) {
    const m = more || {}, g = pl.resolution || grid(pl.extent);
    return { v: 1, when: m.when || 0, kind: pl.kind, source: pl.source || '', name: pl.name || '', worldName: m.worldName || '', at: pl.at ? { ...pl.at } : null, extent: pl.extent,
      resolution: { cell: +g.cell.toFixed(4), nodes: g.nodes, engineNodes: g.engineNodes, engineCell: +g.engineCell.toFixed(4), fixed: true },
      components: { ...pl.components }, vegetation: pl.vegetation || null, camera: m.camera ? { ...m.camera } : null, sky: m.sky ? { ...m.sky } : null };
  }
  /** Where the record of a square is kept in this browser (localStorage), so the square opens the same way each time. */
  const storeKey = (source, size) => 'ozone.extract.' + String(source || '') + '|' + Math.round(Number(size) || 0);
  /**
   * What the builder hands the engine (applyDEM's info), less the components left out. Nothing is changed in place.
   * → { info, dropPaint }: dropPaint says the biomes laid out for this build are not to be taken.
   */
  function filterBuild(info, components) {
    const c = components || {}, out = { ...(info || {}) };
    if (c.rivers === false) { out.mapped = null; if (out.hgrid) out.hgrid = { ...out.hgrid, mappedLine: null, inflow: null }; }
    if (c.settlement === false && out.proc && (out.proc.buildings || out.proc.roads)) out.proc = Object.assign({}, out.proc, { buildings: [], roads: [] });
    if (c.geology === false && out.proc && out.proc.env) out.proc = Object.assign({}, out.proc, { env: null });
    return { info: out, dropPaint: c.biomes === false };
  }
  /**
   * The way back to the place a project was cut from. sw: the project's sourceWorld (shell.js), with its extraction if it
   * has one. → { env: 'island', p: the island's settings with the square on them, start: the camera, or null }
   *         | { env: 'planet', params, name, at: { lat, lon, size } } | null
   */
  function returnTarget(sw) {
    if (!sw || !sw.params || !sw.at) return null; const x = sw.extraction || {}, size = Math.round(sw.size || x.extent || 1000);
    if (sw.kind === 'planet') { if (!Number.isFinite(sw.at.lat) || !Number.isFinite(sw.at.lon)) return null; return { env: 'planet', params: sw.params, name: x.worldName || '', at: { lat: sw.at.lat, lon: sw.at.lon, size }, camera: x.camera || null }; }
    if (sw.kind === 'island') {
      if (!sw.params.island) return null; const auto = !!sw.at.auto, c = x.camera, okc = c && [c.x, c.z, c.yaw, c.pitch, c.agl].every(Number.isFinite);
      return { env: 'island', p: { seed: sw.params.seed, relief: sw.params.relief, forest: sw.params.forest, size, island: { ...sw.params.island, x: sw.at.x, z: sw.at.z, auto } },
        start: okc ? { x: c.x, z: c.z, yaw: c.yaw, pitch: c.pitch, agl: Math.max(2, c.agl) } : auto ? null : { x: sw.at.x, z: sw.at.z, yaw: 0, pitch: -0.5, agl: Math.max(60, size * 0.35) } };
    }
    return null;
  }
  /** The view of the preview: how many metres across the little map shows for a square of `extent`. */
  const previewSpan = (extent, max) => { const s = clamp(extent * 3, 600, 12000); return max ? Math.min(s, max) : s; };

  return { ENGINE_N, PAINT_N, SIZES, LIMITS, STREAM_OVER, KINDS, COMPONENTS, TIME_LABEL, sizesFor, clampExtent, nodesFor, grid, componentsFor, normalizeComponents, estimate, vegetationFor,
    solarHour, wrapLon, offsetLatLon, planetDir, planetSampler, plan, skyCarry, record, storeKey, filterBuild, returnTarget, previewSpan, km, fmtBytes, fmtCell, cleanName };
});

/* ====================================================================================================== the browser */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof window === 'undefined' || !window.OzoneExtract) return;
  const X = window.OzoneExtract, $ = (id) => document.getElementById(id);
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const PW = () => window.OzoneProcWorld, PL = () => window.OzonePlanet, AM = () => window.OzoneAtmosphere, TE = () => window.TerrainExplorer;
  const toast = (m) => { const T = TE(); if (T && T.showToast) T.showToast(m); else console.info('[extract]', m); };
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat()) if (c != null) e.append(c); return e;
  }
  const ICON = { island: '<path d="M3 17c3-1 5-1 9 0s6 1 9 0"/><path d="M6 14c1-4 4-6 6-6s5 2 6 6"/><path d="M12 8V4"/>', planet: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>', target: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>' };
  const svg = (k, n) => `<svg viewBox="0 0 24 24" width="${n || 16}" height="${n || 16}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

  /* ----------------------------------------------------------------------------- the record kept beside a square */
  function recordFor(source, size) { if (!source) return null; try { const o = JSON.parse(lsGet(X.storeKey(source, size)) || 'null'); return o && o.v === 1 && o.components ? o : null; } catch (e) { return null; } }
  function keep(rec) { if (rec && rec.source) lsSet(X.storeKey(rec.source, rec.extent), JSON.stringify(rec)); }
  /* The components left out are taken off what the builder hands the engine, every time the square is built: at the
   * extraction and each time its project is opened again (a generated project keeps no heights: it is made anew). */
  function hook() {
    const T = TE(); if (!T || typeof T.applyDEM !== 'function' || T.applyDEM.ozx) return !!(T && T.applyDEM && T.applyDEM.ozx);
    const orig = T.applyDEM;
    T.applyDEM = function (heights, mx, mz, info) {
      try { const rec = info && recordFor(info.source, mx); if (rec) { const f = X.filterBuild(info, rec.components); info = f.info; if (f.dropPaint && typeof PAINT !== 'undefined') PAINT.incoming = null; } } catch (e) { console.warn('[extract] components', e); }
      return orig.call(this, heights, mx, mz, info);
    };
    T.applyDEM.ozx = true; return true;
  }
  if (!hook()) { document.addEventListener('DOMContentLoaded', hook); window.addEventListener('load', hook); }

  /* --------------------------------------------------------------------------------------- continuity: the sky */
  const studioSource = () => { try { return typeof S !== 'undefined' ? S.source : null; } catch (e) { return null; } };
  /** Put Studio under the carried sky and hour. → what was done, in words ('' for nothing). */
  function applySky(sky) {
    if (!sky) return ''; const AS = window.AtmosphereStudio, done = [];
    try {
      if (sky.id && AS && AS.set && AM() && AM().isStudio(sky.id)) { AS.set(sky.id, { instant: true, keepHour: sky.hour != null }); done.push(AM().byId(sky.id).name); }
      if (sky.hour != null) { const sl = $('sunSlider'); if (sl) { sl.value = String(Math.round(sky.hour * 2) / 2 % 24); sl.dispatchEvent(new Event('input', { bubbles: true })); done.push(fmtHour(sky.hour)); } }
    } catch (e) { console.warn('[extract] sky', e); }
    return done.join(', ');
  }
  const fmtHour = (h) => { const m = Math.round(h * 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  /* ------------------------------------------------------------------------------------------------- the dialog */
  let dlg = null;
  /**
   * Open the extraction dialog.
   * o: { kind, params, at, extent, name, worldName, ctx, skySrc, camera, deps, existing(source, extent) → Promise<bool>,
   *      picture: { image: { canvas, span } } | { sampler(at) → sample(x, z, res) }, move(at, x, z) → at | null,
   *      build(plan, record, ui) → Promise<{ ok, message }> }
   */
  function open(o) {
    if (dlg) return false; hook();
    const kind = o.kind, ctx = { ...(o.ctx || {}) }, isStudio = AM() ? AM().isStudio : null;
    const st = { at: { ...o.at }, home: { ...o.at }, extent: o.extent || 1000, comps: {}, name: o.name || '', busy: false, token: 0 };
    const skyOf = () => X.skyCarry(kind, typeof o.skySrc === 'function' ? o.skySrc(st.at) : o.skySrc, isStudio);
    ctx.sky = skyOf().any;
    const offered = X.componentsFor(kind, ctx); for (const c of offered) st.comps[c.id] = true;
    const mk = () => X.plan({ kind, params: o.params, at: st.at, extent: st.extent, components: st.comps, name: st.name, ctx }, o.deps);
    st.extent = X.clampExtent(kind, st.extent, ctx).extent || st.extent;

    const cv = el('canvas', { class: 'ozx-map', width: 300, height: 300, 'aria-label': 'Map of the area of interest: click to move the square', tabindex: '0' });
    const mapNote = el('p', { class: 'ozx-mapnote' }), recentre = el('button', { type: 'button', class: 'ozx-link', html: svg('target', 13) + '<span>Centre on the camera</span>', onclick: () => { st.at = { ...st.home }; refresh(true); } });
    const sizes = X.sizesFor(kind, ctx), sizeRow = el('div', { class: 'ozx-seg', role: 'radiogroup', 'aria-label': 'Extent' });
    const custom = kind === 'island' ? el('input', { type: 'number', class: 'ozx-num', min: X.LIMITS.island.min, max: X.LIMITS.island.max, step: 50, 'aria-label': 'Extent in metres', onchange: (e) => { st.extent = Number(e.target.value); refresh(true); } }) : null;
    const resOut = el('p', { class: 'ozx-fixed' }), resWhy = el('p', { class: 'ozx-hint' });
    const compBox = el('div', { class: 'ozx-comps' }), nameIn = el('input', { type: 'text', class: 'ozx-name', maxlength: 80, placeholder: 'Named after the place if left empty', 'aria-label': 'Project name', value: st.name, oninput: (e) => { st.name = e.target.value; } });
    const est = el('dl', { class: 'ozx-est' }), notes = el('div', { class: 'ozx-notes', role: 'status' }), busyMsg = el('p', { class: 'ozx-busy', role: 'status', hidden: true });
    const go = el('button', { type: 'button', class: 'ozx-btn', text: 'EXTRACT', onclick: () => extract() }), cancel = el('button', { type: 'button', class: 'ozx-btn ozx-ghost', text: 'Cancel', onclick: () => close() });
    for (const c of offered) {
      const i = el('input', { type: 'checkbox', disabled: !!c.fixed }); i.checked = true; i.addEventListener('change', () => { st.comps[c.id] = i.checked; refresh(false); });
      compBox.append(el('label', { class: 'ozx-comp' + (c.fixed ? ' ozx-on' : ''), title: c.about }, i, el('span', {}, el('b', { text: c.name + (c.fixed ? ' · always' : '') }), el('small', { text: c.id === 'sky' ? skyText() : c.about }))));
    }
    function skyText() { const s = skyOf(), A = AM(); return [s.id && A ? A.byId(s.id).name : kind === 'planet' ? 'Studio’s own sky' : null, s.hour != null ? 'solar hour ' + fmtHour(s.hour) : null].filter(Boolean).join(' · ') + ' — set in Studio as it opens.'; }
    const noSky = !offered.some((c) => c.id === 'sky') ? el('p', { class: 'ozx-hint', text: kind === 'island' ? 'Sky: Island Travel is under Studio’s own sky, so there is nothing to carry. Choose a sky in Travel first to bring it.' : 'Sky: nothing to carry from here.' }) : null;

    dlg = el('dialog', { class: 'ozx-dlg', 'data-kind': kind, 'aria-label': 'Extract to Studio' },
      el('header', { class: 'ozx-head' }, el('span', { class: 'ozx-ic', html: svg(kind, 20) }),
        el('div', {}, el('div', { class: 'ozx-eyebrow', text: X.KINDS[kind].toUpperCase() + ' → STUDIO' }), el('h2', { text: 'Extract a Studio project' }), el('p', { text: (o.worldName ? o.worldName + ' · ' : '') + 'A square of this ' + kind + ' becomes a project of its own. Nothing is changed on the ' + kind + '.' })),
        el('button', { type: 'button', class: 'ozx-x', 'aria-label': 'Close', text: '×', onclick: () => close() })),
      el('div', { class: 'ozx-body' },
        el('section', { class: 'ozx-left' }, el('div', { class: 'ozx-mapwrap' }, cv), mapNote, recentre),
        el('section', { class: 'ozx-right' },
          el('h3', { text: 'Extent' }), el('div', { class: 'ozx-row' }, sizeRow, custom ? el('label', { class: 'ozx-custom' }, custom, ' m') : null),
          el('h3', { text: 'Resolution' }), resOut, resWhy,
          el('h3', { text: 'Bring' }), compBox, noSky,
          el('h3', { text: 'Project name' }), nameIn,
          el('h3', { text: 'Estimate' }), est, notes)),
      el('footer', { class: 'ozx-foot' }, busyMsg, cancel, go));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation()); dlg.addEventListener('keyup', (e) => e.stopPropagation());
    document.body.append(dlg); try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }

    /* The little map: the source round the square, the square, and where the camera is. */
    let view = null, pic = null, exists = false;
    function refresh(redraw) {
      const p = mk(); st.extent = p.extent || st.extent; if (p.at) st.at = kind === 'island' ? { x: p.at.x, z: p.at.z } : { lat: p.at.lat, lon: p.at.lon };
      sizeRow.replaceChildren(...sizes.map((s) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(s === st.extent), class: s === st.extent ? 'on' : '', text: X.km(s), onclick: () => { st.extent = s; refresh(true); } })));
      if (custom && document.activeElement !== custom) custom.value = String(st.extent);
      if (p.resolution) { const g = p.resolution; resOut.textContent = `${X.fmtCell(g.cell)} terrain cells · ${g.nodes} × ${g.nodes} points · analyses at ${X.fmtCell(g.engineCell)}`; resWhy.textContent = g.why; }
      const e = p.estimate;
      est.replaceChildren(...(e ? [['Terrain memory', '≈ ' + X.fmtBytes(e.bytes) + ' (ground, mesh and hydrology; plants and textures not counted)'], ['Build time', e.timeLabel + (e.waits.length ? ' — ' + e.waits.join('; ') : '')],
        ['Plants', e.vegetation === 'communities' ? 'grown round you as you move, the forest beyond drawn as canopy' : 'the whole square planted at once'],
        ['Centre', kind === 'island' ? `${p.at ? p.at.x : '—'} m east, ${p.at ? p.at.z : '—'} m south of the island’s centre` : p.at ? `${Math.abs(p.at.lat).toFixed(3)}°${p.at.lat >= 0 ? 'N' : 'S'} ${Math.abs(p.at.lon).toFixed(3)}°${p.at.lon >= 0 ? 'E' : 'W'}` : '—']] : []).flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
      notes.replaceChildren(...[...p.errors.map((m) => el('p', { class: 'ozx-err', text: m })), ...p.notes.map((m) => el('p', { text: m })), exists ? el('p', { text: 'A project of this exact square is already kept in this browser: it is opened again, with its own edits and paint as they are.' }) : null].filter(Boolean));
      go.disabled = !p.ok || st.busy;
      if (o.existing && p.source) { const t = ++st.token; Promise.resolve(o.existing(p.source, p.extent)).then((y) => { if (t === st.token && dlg && !!y !== exists) { exists = !!y; refresh(false); } }, () => {}); }
      if (redraw) picture(); else paint();
    }
    function picture() {
      const span = X.previewSpan(st.extent, o.picture && o.picture.image ? o.picture.image.span : 0); view = { span, at: { ...st.at } }; mapNote.textContent = '';
      if (o.picture && o.picture.sampler) {
        const n = 76, sample = o.picture.sampler(st.at), off = document.createElement('canvas'); off.width = off.height = n; const g = off.getContext('2d'), im = g.createImageData(n, n), cell = span / n, res = Math.max(0.4, cell * 0.5), E = new Float32Array(n * n), token = ++picture.t || (picture.t = 1); picture.t = token;
        let j = 0, land = 0; pic = off;
        (function rows() {
          if (!dlg || picture.t !== token) return; const t0 = performance.now();
          for (; j < n && performance.now() - t0 < 10; j++) for (let i = 0; i < n; i++) { let c; try { c = sample((i + 0.5) * cell - span / 2, (j + 0.5) * cell - span / 2, res); } catch (e) { c = [40, 60, 60, 0]; } const k = j * n + i; E[k] = c[3]; const lit = c[3] > 0 && i > 0 && j > 0 ? clampN(1 + (c[3] - E[k - 1] + c[3] - E[k - n]) * 0.9 / cell, 0.55, 1.5) : 1; im.data[4 * k] = c[0] * lit; im.data[4 * k + 1] = c[1] * lit; im.data[4 * k + 2] = c[2] * lit; im.data[4 * k + 3] = 255;
            if (c[3] > 0.3 && Math.abs((i + 0.5) * cell - span / 2) < st.extent / 2 && Math.abs((j + 0.5) * cell - span / 2) < st.extent / 2) land++; }
          g.putImageData(im, 0, 0); paint();
          if (j < n) requestAnimationFrame(rows); else if (!land) mapNote.textContent = 'This square looks to be all sea: the planet will not cut it. Move it onto some land.';
        })();
      } else pic = null;
      paint();
    }
    const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
    function paint() {
      if (!view) return; const g = cv.getContext('2d'), W = cv.width, f = W / view.span; g.fillStyle = '#0c1d1f'; g.fillRect(0, 0, W, W); g.imageSmoothingEnabled = true;
      let cx = 0, cz = 0; // the view's centre, in the picture's own metres
      if (o.picture && o.picture.image) { const I = o.picture.image, m = I.canvas, k = m.width / I.span; cx = view.at.x; cz = view.at.z; try { g.drawImage(m, (cx - view.span / 2 + I.span / 2) * k, (cz - view.span / 2 + I.span / 2) * k, view.span * k, view.span * k, 0, 0, W, W); } catch (e) { /* the picture is gone */ } }
      else if (pic) g.drawImage(pic, 0, 0, W, W);
      const h = st.extent * f / 2, c = W / 2; g.fillStyle = '#c9ee9d1f'; g.fillRect(c - h, c - h, 2 * h, 2 * h); g.strokeStyle = '#06100f'; g.lineWidth = 3.4; g.strokeRect(c - h, c - h, 2 * h, 2 * h); g.strokeStyle = '#c9ee9d'; g.lineWidth = 1.8; g.strokeRect(c - h, c - h, 2 * h, 2 * h);
      // The camera, where it can be put on this map (the island's plane; on a planet it is the first centre).
      const cam = o.camera; let px = null;
      if (kind === 'island' && cam) px = [c + (cam.x - cx) * f, c + (cam.z - cz) * f]; else if (kind === 'planet' && st.at.lat === st.home.lat && st.at.lon === st.home.lon) px = [c, c];
      if (px && px[0] > 4 && px[1] > 4 && px[0] < W - 4 && px[1] < W - 4) { g.beginPath(); g.arc(px[0], px[1], 4.2, 0, 6.2832); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#06100f'; g.lineWidth = 1.5; g.stroke(); }
      // A scale bar and north.
      const bar = [100, 200, 500, 1000, 2000, 5000].reduce((b, v) => (Math.abs(v - view.span / 4) < Math.abs(b - view.span / 4) ? v : b), 100);
      g.fillStyle = '#06100fcc'; g.fillRect(8, W - 30, bar * f + 12, 22); g.fillStyle = '#e9f2ed'; g.fillRect(14, W - 14, bar * f, 2); g.font = '11px system-ui, sans-serif'; g.fillText(X.km(bar), 14, W - 18);
      g.fillStyle = '#06100fcc'; g.fillRect(W - 26, 8, 18, 22); g.fillStyle = '#e9f2ed'; g.font = '700 11px system-ui, sans-serif'; g.fillText('N', W - 21, 23);
      if (!mapNote.textContent || !/all sea/.test(mapNote.textContent)) mapNote.textContent = `${X.km(view.span)} across · the square is ${X.km(st.extent)} a side · click the map to move it`;
    }
    cv.addEventListener('click', (e) => {
      if (st.busy || !view || !o.move) return; const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * view.span, z = ((e.clientY - r.top) / r.height - 0.5) * view.span;
      const a = o.move(view.at, x, z); if (a) { st.at = a; mapNote.textContent = ''; refresh(true); }
    });

    function close(force) { if (st.busy && !force) return; picture.t = -1; const d = dlg; dlg = null; if (d) { try { d.close(); } catch (e) { /* not open */ } d.remove(); } if (o.closed) o.closed(); }
    async function extract() {
      const p = mk(); if (!p.ok || st.busy) return; hook();
      const rec = X.record(p, { when: Date.now(), worldName: o.worldName || '', camera: o.camera || null, sky: p.components.sky ? skyOf() : null });
      st.busy = true; go.disabled = cancel.disabled = true; dlg.classList.add('ozx-working'); busyMsg.hidden = false; busyMsg.textContent = 'Building the Studio square…';
      const ui = { say: (m) => { if (dlg && m) busyMsg.textContent = m; }, keep: (source) => { rec.source = source || rec.source; keep(rec); return rec; } };
      let out = null; try { out = await o.build(p, rec, ui); } catch (e) { console.error(e); out = { ok: false, message: String(e && e.message || e) }; }
      st.busy = false;
      if (out && out.ok) { const did = rec.sky && studioSource() === rec.source ? applySky(rec.sky) : ''; close(true); if (did) setTimeout(() => toast('Sky carried from the ' + kind + ': ' + did), 4200); return; }
      if (out && out.quiet) { close(true); return; } // the builder has said why itself, where it always does
      dlg.classList.remove('ozx-working'); cancel.disabled = false; cancel.textContent = 'Close'; busyMsg.textContent = (out && out.message) || 'The square could not be made.'; busyMsg.classList.add('ozx-err');
    }
    refresh(true); st.home = { ...st.at }; paint(); go.focus({ preventScroll: true }); return true;
  }

  /* --------------------------------------------------------------------------------------- from Island Travel */
  /** Is a project of this square already kept here? */
  async function existing(source, extent) { const P = window.Project; if (!P || !P.list) return false; try { const all = await P.list(); return all.some((p) => p.terrain && p.terrain.source === source && Math.round(p.terrain.width) === Math.round(extent)); } catch (e) { return false; } }
  /**
   * Island Travel's "Open in Studio". a: { g: the island's region, map: its picture, p: its settings, s: the traveller
   * (x, z, yaw, pitch, agl, mode), sky: the look chosen in Travel ('' = Studio's), centre(patch): put the Studio square
   * somewhere (islandview.js change), close(): leave Travel, direct(): the old way, with no questions }.
   */
  function fromIsland(a) {
    const UI = window.OzoneProcUI, W = PW(), goBtn = $('pwGo'); if (!UI || !W || !goBtn || !a || !a.g || !a.s) { if (a && a.direct) a.direct(); return false; }
    const cur = UI.state(), p0 = cur.island ? cur : a.p, s = a.s, idOf = (params, size, at) => W.sourceId(W.normalize({ ...params, size, island: { ...params.island, auto: false, x: at.x, z: at.z } }));
    return open({ kind: 'island', params: p0, at: { x: Math.round(s.x), z: Math.round(s.z) }, extent: p0.size || 1000, name: '', worldName: W.nameFor ? W.nameFor(p0) : 'Island',
      ctx: { span: a.g.span, ready: true }, skySrc: { id: a.sky || '' }, camera: { x: s.x, z: s.z, yaw: s.yaw, pitch: s.pitch, agl: s.agl, mode: s.mode || 'fly' },
      deps: { island: idOf }, existing, picture: a.map ? { image: { canvas: a.map, span: a.g.span } } : null, move: (at, x, z) => ({ x: Math.round(at.x + x), z: Math.round(at.z + z) }),
      build: (pl, rec, ui) => new Promise((done) => {
        // The same steps as the button always took: the square centred, its size and name set in the island's pane, and that pane's own OPEN pressed.
        a.centre({ auto: false, x: pl.at.x, z: pl.at.z }); UI.set({ size: pl.extent }, pl.name);
        const source = W.sourceId(UI.state()); ui.keep(source); a.close(); const m = $('mapPicker'); if (m) m.dataset.env = 'studio';
        const status = $('pwStatus'); goBtn.click();
        if (!goBtn.disabled) return done({ ok: false, message: 'The builder is busy with another terrain. Close this and try again in a moment.' });
        const mo = new MutationObserver(() => { if (status && status.textContent) ui.say(status.textContent); if (goBtn.disabled) return; mo.disconnect(); clearTimeout(tm);
          const err = status && status.dataset.kind === 'error'; done(err ? { ok: false, message: status.textContent } : { ok: studioSource() === source, quiet: true }); });
        mo.observe(goBtn, { attributes: true, attributeFilter: ['disabled'] }); if (status) mo.observe(status, { childList: true, characterData: true, subtree: true, attributes: true });
        const tm = setTimeout(() => { mo.disconnect(); done({ ok: studioSource() === source, quiet: true }); }, 600000);
      }) });
  }

  /* ------------------------------------------------------------------------------------------ from the planet */
  /**
   * The planet's "LAND HERE". a: { world: the planet (planet.js make), lat, lon, size, name: the planet's name, sunLon,
   * atmosphere: its look ('natural' or a sky's id), weather, camera, ready: its rivers are traced,
   * land(lat, lon, size, aoi) → Promise: planetview.js land, direct(): the old way }.
   */
  function fromPlanet(a) {
    const P = PL(); if (!P || !a || !a.world || !a.land) { if (a && a.direct) a.direct(); return false; }
    const w = a.world, params = w.p, areas = () => { try { return window.HRDEMMapLoader.areas.read(); } catch (e) { return []; } };
    return open({ kind: 'planet', params, at: { lat: a.lat, lon: a.lon }, extent: a.size || 1000, name: '', worldName: a.name || (P.nameFor ? P.nameFor(params) : 'Planet'),
      ctx: { radius: w.R, env: !!w.env, ready: a.ready !== false }, skySrc: (at) => ({ id: a.atmosphere || 'natural', sunLon: a.sunLon, lon: at.lon }), camera: a.camera || null,
      deps: { planet: (pp, at) => P.sourceId(pp, at.lat, at.lon) }, existing, picture: { sampler: (at) => X.planetSampler(P, w, at.lat, at.lon) },
      move: (at, x, z) => { const ll = X.offsetLatLon(P, w.R, at.lat, at.lon, x, z); return { lat: +ll[0].toFixed(5), lon: +ll[1].toFixed(5) }; },
      build: async (pl, rec, ui) => {
        const source = pl.source || P.sourceId(params, pl.at.lat, pl.at.lon); ui.keep(source); ui.say('Cutting the square out of the planet…');
        // The area of the list this square already is, if it is one (as planetview.js openSource finds it), under the name given here.
        const known = areas().find((x) => x.kind === 'planet' && P.sourceId(x.planet, x.lat, x.lon) === source && x.size === pl.extent);
        await a.land(pl.at.lat, pl.at.lon, pl.extent, known ? (pl.name ? { ...known, name: pl.name } : known) : pl.name ? { name: pl.name } : null);
        return { ok: studioSource() === source, quiet: true }; // a refusal (all sea, busy) is said by the planet itself, under the dialog
      } });
  }

  /* --------------------------------------------------------------------------------------------- the way back */
  /** Return to the place a project was cut from (its sourceWorld). The project stays as it is: nothing is synchronised. */
  async function returnToSource(sw) {
    const t = X.returnTarget(sw); if (!t) { toast('This project does not say which world it came from.'); return false; }
    if (t.env === 'planet') {
      const SH = window.OzoneShell, UI = window.OzonePlanetUI; if (!UI) { toast('The planet is not loaded. Reload OZONE and try again.'); return false; }
      if (SH && SH.resumePlanet) SH.resumePlanet(t.params, t.name, t.at); else { UI.set(t.params, t.name); UI.explore(t.at); } return true;
    }
    const UI = window.OzoneProcUI, IU = window.IslandUI; if (!UI || !IU || !IU.travel) { toast('Island Travel is not loaded. Reload OZONE and try again.'); return false; }
    try { if (document.exitPointerLock) document.exitPointerLock(); toast('Mapping the island’s coast, catchments and settlements…'); UI.set(t.p); await IU.travel(UI.state(), t.start || undefined); return true; }
    catch (e) { console.error(e); toast('The island could not be opened: ' + (e.message || e)); return false; }
  }
  /** The label of the way back for a project's sourceWorld, or '' when there is none. */
  const returnLabel = (sw) => { const t = X.returnTarget(sw); return !t ? '' : t.env === 'planet' ? 'Return to the planet…' : 'Return to the island…'; };

  Object.assign(X, { open, fromIsland, fromPlanet, returnToSource, returnLabel, recordFor, applySky, isOpen: () => !!dlg });
})();
