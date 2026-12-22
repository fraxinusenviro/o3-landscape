/* OZONE — GEOLOGY: LITHOS exposures in the scene (classic script after structures.js; shares the explorer's globals). The rules
 * are lithos.js (OzoneLithos); the Geological Studio (geology-studio.js) is the panel. This file is what lies between them:
 *
 *   THE RECORD    An EXPOSURE is a recipe and a place, never a mesh: { id, name, kind point | line | polygon, geometry (local
 *                 X/Z metres), ll (the same in longitude/latitude where the terrain is georeferenced), preset, settings (the
 *                 overrides on the preset), heading, anchor (world: strike is a compass azimuth; rock: it turns with the
 *                 rock), scale, visible }. They are kept on the PROJECT RECORD (`record.geology`, project.js keeps a field it
 *                 does not know), so they travel in the project file; with no project store, in this browser per terrain
 *                 (`ozone.geology.<terrain key>`). Opened again, a georeferenced exposure is put back from its longitude
 *                 and latitude, and its meshes are made again from the recipe — the same rock, by construction.
 *   MAKING        planFeature (lithos.js) runs here, on the TRUE elevation (rawHeightAt); each planned exposure goes to a pool
 *                 of workers (lithos-worker.js) with a window of the terrain grid, one job per worker at a time, the newest
 *                 wanted first; a job for something since changed is dropped before it is sent, or its answer ignored. The old
 *                 meshes stay on screen until the new ones are all in (no flicker while a slider moves).
 *   DRAWING       One shader for rock and talus: lit, shadowed and hazed as the scene is (commonFrag), with the LITHOS
 *                 material ported from its fs.glsl — the beds, folds, fault, cover, joints, veins, crystals, clasts, vesicles,
 *                 weathering, oxide, lichen and striations computed from the GEOLOGY-FRAME position the mesh carries, so the
 *                 bands drawn are the beds the mesh was cut along — a triplanar photograph of rock face as fine detail, and
 *                 GGX highlights by roughness and moisture. Beyond a distance (and on a phone) the baked vertex colours.
 *                 Talus is drawn INSTANCED: a few prototype blocks, one draw each. The shadow pass uses a depth-only program.
 *   LEVELS        Three per asset (an exposure is one or more assets: a line's pieces, a polygon's tiles), chosen by the
 *                 distance to its bounding sphere with hysteresis, culled to the view frustum. GPU buffers are made for a
 *                 level when it is first drawn and given up when the budget is exceeded and it has not been drawn for a
 *                 while; the CPU copy of LOD0 and LOD1 is dropped once on the GPU, LOD2's kept (picking, collision). A level
 *                 wanted again after that is made again by a worker.
 *   SOLID         Rock tops in a coarse grid per asset (from LOD2): the walker stands on outcrops and cannot step up a cliff,
 *                 and the vehicle's obstacles include the rock (drive.js).
 *   TOOLS         Select · Point (boulder, erratic, specimen) · Line (cliff, escarpment, ridge) · Polygon (outcrop, pavement) ·
 *                 Move · Rotate, in the 3D view and on the plan view. Every change is one step of Undo (Ctrl+Z / Ctrl+Y).
 *
 * UMD for the pure part (the exposure model, the history): window.OzoneGeologyModel / require('./geology.js'). */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneGeologyModel = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const L = typeof OzoneLithos !== 'undefined' ? OzoneLithos : typeof require === 'function' ? require('./lithos.js') : null;
  const KINDS = ['point', 'line', 'polygon'], TAU = Math.PI * 2;
  const num = (v, d) => (Number.isFinite(+v) ? +v : d), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), str = (v, d = '') => (typeof v === 'string' ? v : d);
  const uid = () => 'gx' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isPt = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]), pt = (p) => [+p[0], +p[1]];
  /* What a new exposure of each kind starts as. */
  const STARTS = { point: { preset: 'granite', settings: { ...L.BOULDERS.boulder } }, line: { preset: 'ridge', settings: { height: 12, depth: 14, quality: 24 } }, polygon: { preset: 'granite', settings: { height: 6, quality: 24 } } };
  /** The settings an exposure may carry: the recipe's own keys, numbers in range, the form a known one. */
  function cleanSettings(preset, s) {
    const out = {}; if (!s || typeof s !== 'object') return out;
    for (const k of Object.keys(L.DEFAULTS)) { if (!(k in s)) continue; if (k === 'form') { if (L.FORMS.includes(s.form)) out.form = s.form; continue; } const v = +s[k]; if (Number.isFinite(v)) out[k] = v; }
    try { const r = L.recipe(preset, out); for (const k of Object.keys(out)) out[k] = r[k]; } catch (e) { for (const k of ['rock', 'process', 'seed']) if (k in out) delete out[k]; }
    return out;
  }
  /** An exposure as the app may rely on it, or null for junk. */
  function normExposure(e) {
    if (!e || typeof e !== 'object' || !KINDS.includes(e.kind)) return null; let g = e.geometry;
    if (e.kind === 'point') { if (!isPt(g)) return null; g = pt(g); }
    else if (e.kind === 'line') { if (!Array.isArray(g)) return null; g = g.filter(isPt).map(pt); if (g.length < 2) return null; }
    else { if (!Array.isArray(g) || !Array.isArray(g[0])) return null; g = g.map((r) => (Array.isArray(r) ? r.filter(isPt).map(pt) : [])).filter((r) => r.length >= 3); if (!g.length) return null; }
    const preset = L.PRESETS.includes(e.preset) ? e.preset : STARTS[e.kind].preset, now = Date.now();
    return { id: str(e.id) || uid(), name: str(e.name).slice(0, 80), kind: e.kind, geometry: g, ll: e.ll && typeof e.ll === 'object' ? e.ll : null, preset, settings: cleanSettings(preset, e.settings),
      heading: Number.isFinite(+e.heading) && e.heading !== null ? +e.heading : null, anchor: e.anchor === 'world' || e.anchor === 'rock' ? e.anchor : e.kind === 'point' ? 'rock' : 'world',
      scale: clamp(num(e.scale, 1), .2, 5), visible: e.visible !== false, made: num(e.made, now), updated: num(e.updated, now) };
  }
  /** The settings after the exposure's scale: a point grows whole, a line or polygon in height (and a line in depth). */
  function scaledSettings(e) {
    const r = L.recipe(e.preset, e.settings), k = e.scale || 1, out = { ...e.settings }; if (k === 1) return out;
    if (e.kind === 'point') { out.width = r.width * k; out.height = r.height * k; out.depth = r.depth * k; } else { out.height = r.height * k; if (e.kind === 'line') out.depth = r.depth * k; }
    return out;
  }
  /** The exposure as a lithos.js feature (local metres). */
  function toFeature(e) {
    const type = e.kind === 'point' ? 'Point' : e.kind === 'line' ? 'LineString' : 'Polygon', props = { preset: e.preset, settings: scaledSettings(e), anchor: e.anchor };
    if (e.heading != null) props.heading = e.heading; return { id: e.id, geometry: { type, coordinates: e.geometry }, properties: props };
  }
  const vertices = (e) => (e.kind === 'point' ? [e.geometry] : e.kind === 'line' ? e.geometry : e.geometry.flat());
  function centroidOf(e) { const v = vertices(e); let x = 0, z = 0; for (const p of v) { x += p[0]; z += p[1]; } return [x / v.length, z / v.length]; }
  const mapGeom = (e, f) => (e.kind === 'point' ? f(e.geometry) : e.kind === 'line' ? e.geometry.map(f) : e.geometry.map((r) => r.map(f)));
  /** Moved by (dx, dz) metres. */
  function translate(e, dx, dz) { return { ...e, geometry: mapGeom(e, (p) => [p[0] + dx, p[1] + dz]), ll: null, updated: Date.now() }; }
  /** Turned by `a` radians (+X toward +Z) about its centroid; a point (and a polygon with a fixed heading) turns its heading. */
  function rotate(e, a) {
    const [cx, cz] = centroidOf(e), c = Math.cos(a), s = Math.sin(a), turn = (p) => [cx + (p[0] - cx) * c - (p[1] - cz) * s, cz + (p[0] - cx) * s + (p[1] - cz) * c];
    const out = { ...e, geometry: mapGeom(e, turn), ll: null, updated: Date.now() }; if (e.kind === 'point' || e.heading != null) out.heading = (((e.heading || 0) + a) % TAU + TAU) % TAU; return out;
  }
  /** What the meshes depend on: change any of it and they are made again. */
  function signature(e, extra) { return JSON.stringify([e.kind, e.geometry, e.preset, e.settings, e.heading, e.anchor, e.scale, extra || '']); }
  /** Longitude/latitude for every vertex (proj: { toLonLat, toXZ }). */
  function anchor(e, proj) { if (!proj) return { ...e, ll: null }; return { ...e, ll: mapGeom(e, (p) => proj.toLonLat(p[0], p[1]).map((v) => +v.toFixed(8))) }; }
  /** Local metres again from longitude/latitude, where the exposure has them. */
  function reanchor(e, proj) { if (!proj || !e.ll) return e; try { const g = e.kind === 'point' ? proj.toXZ(...e.ll) : e.kind === 'line' ? e.ll.map((q) => proj.toXZ(...q)) : e.ll.map((r) => r.map((q) => proj.toXZ(...q))); return normExposure({ ...e, geometry: g }) || e; } catch (err) { return e; } }
  /** GeoJSON of the recipes (longitude/latitude where known, else local metres with a note). */
  function toGeoJSON(list, proj, meta) {
    const feats = list.map((e) => { const a = proj ? anchor(e, proj) : e, c = a.ll || e.geometry; return { type: 'Feature', id: e.id, geometry: { type: e.kind === 'point' ? 'Point' : e.kind === 'line' ? 'LineString' : 'Polygon', coordinates: e.kind === 'polygon' ? c.map((r) => r.concat([r[0]])) : c },
      properties: { name: e.name, preset: e.preset, settings: e.settings, heading: e.heading, anchor: e.anchor, scale: e.scale, lithology: L.LITHOLOGIES[L.recipe(e.preset, e.settings).rock].name, engine: 'LITHOS ' + L.VERSION + ' (' + L.ENGINE + ')' } }; });
    return { type: 'FeatureCollection', name: 'OZONE geology', schema: 'lithos.features/1', crs: proj ? 'EPSG:4326 (longitude, latitude)' : 'local metres: X east, Z south', meta: meta || {}, features: feats };
  }
  /** Read recipes back (ours, or the SDK's lithos.features/1 in local metres). */
  function fromGeoJSON(fc, proj) {
    const out = []; if (!fc || !Array.isArray(fc.features)) throw new Error('This is not a GeoJSON feature collection');
    const geographic = !!proj && /4326|longitude/i.test(String(fc.crs || '')); for (const f of fc.features) { const g = f.geometry || {}, p = f.properties || {}, kind = g.type === 'Point' ? 'point' : g.type === 'LineString' ? 'line' : g.type === 'Polygon' ? 'polygon' : null; if (!kind) continue;
      let geom = g.coordinates; if (kind === 'polygon') geom = geom.map((r) => (r.length > 3 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r));
      const ll = geographic ? geom : null; if (geographic) geom = kind === 'point' ? proj.toXZ(...geom) : kind === 'line' ? geom.map((q) => proj.toXZ(...q)) : geom.map((r) => r.map((q) => proj.toXZ(...q)));
      const e = normExposure({ id: f.id ? String(f.id) + '-' + uid().slice(-4) : undefined, name: p.name, kind, geometry: geom, ll, preset: p.preset, settings: p.settings, heading: p.heading, anchor: p.anchor, scale: p.scale }); if (e) out.push(e); }
    return out;
  }
  /* ---------------------------------------------------------------- history: snapshots of the list, newest last */
  function history(limit = 60) {
    const H = { past: [], future: [] };
    return { push(state) { H.past.push(JSON.stringify(state)); if (H.past.length > limit) H.past.shift(); H.future.length = 0; },
      undo(now) { if (!H.past.length) return null; H.future.push(JSON.stringify(now)); return JSON.parse(H.past.pop()); },
      redo(now) { if (!H.future.length) return null; H.past.push(JSON.stringify(now)); return JSON.parse(H.future.pop()); },
      get canUndo() { return H.past.length > 0; }, get canRedo() { return H.future.length > 0; }, clear() { H.past.length = 0; H.future.length = 0; } };
  }
  const API = { KINDS, STARTS, cleanSettings, normExposure, scaledSettings, toFeature, centroidOf, translate, rotate, signature, anchor, reanchor, toGeoJSON, fromGeoJSON, history, vertices };
  if (typeof document === 'undefined' || typeof gl === 'undefined' || typeof S === 'undefined' || typeof commonFrag === 'undefined') return API;

  /* ================================================================================================ in the explorer */
  const GEO = { exposures: [], sel: null, tool: null, draft: null, hover: null, drag: null, rev: 0, visible: true, key: '', brush: { point: null, line: null, polygon: null }, stats: { drawn: 0, tris: 0, gpuMB: 0, cpuMB: 0, jobs: 0 }, note: '' };
  const HIST = history(), RT = new Map(), mobile = matchMedia('(pointer:coarse)').matches || Math.min(screen.width, screen.height) < 760;
  const TIER = { quality: mobile ? .62 : 1, detail: mobile ? .55 : 1, far: mobile ? 90 : 220, budget: (mobile ? 64 : 256) * 1048576, lodScale: mobile ? 1.6 : 1 };
  const fire = (reason) => window.dispatchEvent(new CustomEvent('ozone-geology', { detail: { reason } }));
  const proj = () => (S.georef && window.HRDEMGis && S.origin ? HRDEMGis.projector(S.origin[0], S.origin[1]) : null);
  const disp = (y) => (S.ve === 1 ? y : S.min + (y - S.min) * S.ve), trueY = (y) => (S.ve === 1 ? y : S.min + (y - S.min) / S.ve);
  const trueH = (x, z) => rawHeightAt(clamp(x, -S.width / 2, S.width / 2), clamp(z, -S.depth / 2, S.depth / 2));
  const say = (t) => { if (typeof showToast === 'function') showToast(t); };

  /* ---------------------------------------------------------------- the worker pool */
  const POOL = { workers: [], idle: [], queue: [], cb: new Map(), seq: 0, none: false };
  (function startPool() { const n = mobile ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    for (let k = 0; k < n; k++) { try { const w = new Worker('lithos-worker.js'); w.onmessage = (ev) => done(w, ev.data); w.onerror = (ev) => { console.warn('[geology] worker', ev.message); POOL.none = POOL.workers.length <= 1; }; POOL.workers.push(w); POOL.idle.push(w); } catch (e) { POOL.none = true; } } })();
  function done(w, m) { const c = POOL.cb.get(m.id); POOL.cb.delete(m.id); POOL.idle.push(w); GEO.stats.jobs = POOL.cb.size + POOL.queue.length; if (c) (m.ok ? c.ok(m.value) : c.no(new Error(m.error))); pump(); }
  function pump() { while (POOL.idle.length && POOL.queue.length) { const j = POOL.queue.shift(); if (j.dead && j.dead()) { j.no(new Error('superseded')); continue; } const w = POOL.idle.pop(); POOL.cb.set(j.msg.id, j); w.postMessage(j.msg); } GEO.stats.jobs = POOL.cb.size + POOL.queue.length; }
  /** A job for a worker (or, with none, run here in a later task). `dead()`: true once nobody wants it. Front of the queue if `urgent`. */
  function job(msg, dead, urgent) {
    return new Promise((ok, no) => { msg.id = ++POOL.seq; const j = { msg, ok, no, dead };
      if (POOL.none || !POOL.workers.length) { setTimeout(() => { if (dead && dead()) { no(new Error('superseded')); return; } try { ok(runHere(msg)); } catch (e) { no(e); } }, 0); return; }
      if (urgent) POOL.queue.unshift(j); else POOL.queue.push(j); pump(); });
  }
  function runHere(m) { const Lx = OzoneLithos; if (m.action === 'glb') return Lx.encodeGLB(m.exposures.map((e) => Lx.generatePlanned(e, { heightfield: m.heightfields[e.id] })), { referenceOrigin: m.referenceOrigin, geo: m.geo });
    const a = Lx.generatePlanned(m.exposure, { heightfield: m.heightfield }), lods = Lx.makeLODs(a, m.lod || {}); return { id: a.id, origin: a.origin, heading: a.heading, frame: a.frame, settings: a.settings, bounds: a.bounds, stats: a.stats, lods: lods.map((l) => ({ level: l.level, minDistance: l.minDistance, triangles: l.stats.triangles, parts: l.parts, talus: l.talus })) }; }
  /** A window of the terrain grid round a planned exposure: true elevations, for its worker. */
  function heightWindow(pe) {
    const g = surfaceGrid(), w = g.w, h = g.h, cx = S.width / (w - 1), cz = S.depth / (h - 1), s = pe.settings, R = Math.max(s.width || 20, s.depth || 10) * .8 + (s.height || 10) * 1.6 + 8;
    let x0 = pe.origin[0] - R, x1 = pe.origin[0] + R, z0 = pe.origin[2] - R, z1 = pe.origin[2] + R; if (pe.footprint) { const c = Math.cos(pe.heading), sn = Math.sin(pe.heading); for (const r of pe.footprint.pieces) for (const p of r) { const X = pe.origin[0] + c * p[0] - sn * p[1], Z = pe.origin[2] + sn * p[0] + c * p[1]; x0 = Math.min(x0, X - 20); x1 = Math.max(x1, X + 20); z0 = Math.min(z0, Z - 20); z1 = Math.max(z1, Z + 20); } }
    const i0 = clamp(Math.floor((x0 + S.width / 2) / cx), 0, w - 2), i1 = clamp(Math.ceil((x1 + S.width / 2) / cx), i0 + 1, w - 1), j0 = clamp(Math.floor((z0 + S.depth / 2) / cz), 0, h - 2), j1 = clamp(Math.ceil((z1 + S.depth / 2) / cz), j0 + 1, h - 1);
    const W = i1 - i0 + 1, H = j1 - j0 + 1, values = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = g.values[(j0 + j) * w + i0 + i]; values[j * W + i] = Number.isFinite(v) ? v : S.min; }
    return { width: W, height: H, origin: [-S.width / 2 + i0 * cx, -S.depth / 2 + j0 * cz], step: [cx, cz], values };
  }
  const tierSettings = (pe) => ({ ...pe, settings: { ...pe.settings, quality: Math.max(16, Math.round((pe.settings.quality || 32) * TIER.quality / 8) * 8) } });

  /* ---------------------------------------------------------------- the runtime of each exposure */
  let terrainTick = 0; const gridIds = new WeakMap(); let gridSeq = 0;
  function terrainSig() { const g = surfaceGrid(); if (!gridIds.has(g)) gridIds.set(g, ++gridSeq); return gridIds.get(g) + ':' + (window.Earthworks && Earthworks.state ? Earthworks.state.rev : 0) + ':' + S.width + 'x' + S.depth; }
  function sync() { // every exposure's meshes as its recipe says; the rest given up
    const want = new Set(); for (const e of GEO.exposures) { want.add(e.id); const sig = signature(e, GEO.tsig + ':' + TIER.quality); let rt = RT.get(e.id); if (!rt) RT.set(e.id, rt = { gen: 0, sig: '', assets: [], state: 'none', error: '', prog: 0 }); if (rt.sig !== sig) { rt.sig = sig; build(e, rt); } }
    for (const [id, rt] of RT) if (!want.has(id)) { dispose(rt.assets); RT.delete(id); } if (typeof SHADOW !== 'undefined') SHADOW.dirty = true;
  }
  function build(e, rt) {
    const gen = ++rt.gen, dead = () => rt.gen !== gen || !RT.has(e.id); let plan;
    try { plan = OzoneLithos.planFeature(toFeature(e), { sampleTerrain: trueH }); } catch (err) { rt.state = 'error'; rt.error = err.message; fire('state'); return; }
    rt.state = 'making'; rt.error = ''; rt.plan = plan; rt.prog = 0; fire('state'); const next = new Array(plan.length); let left = plan.length, failed = '';
    plan.forEach((pe, i) => {
      const tp = tierSettings(pe); job({ action: 'generate', exposure: tp, heightfield: heightWindow(tp), lod: lodOptions() }, dead, e.id === GEO.sel).then((v) => { if (dead()) return; next[i] = makeAsset(v, tp); rt.prog = (plan.length - left + 1) / plan.length; })
        .catch((err) => { if (err.message !== 'superseded') failed = err.message; })
        .finally(() => { if (dead()) return; if (--left) { fire('progress'); return; } dispose(rt.assets); rt.assets = next.filter(Boolean); rt.state = failed ? 'error' : 'ready'; rt.error = failed; GEO.rev++; if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; solidDirty(); fire('state'); });
    });
  }
  const lodOptions = () => ({});
  function makeAsset(v, pe) {
    const a = { id: v.id, pe, origin: v.origin, heading: v.heading, frame: v.frame, settings: v.settings, bounds: v.bounds, stats: v.stats, level: -1, solid: null,
      levels: v.lods.map((l) => ({ minDistance: l.minDistance * TIER.lodScale, triangles: l.triangles, cpu: { parts: l.parts, talus: l.talus }, gpu: null, used: 0, bytes: 0, wanted: false })) };
    a.lodRef = a.levels; const dh = a.heading - a.frame.heading, cg = Math.cos(a.frame.heading), sg = Math.sin(a.frame.heading), WX = a.origin[0] - a.frame.origin[0], WZ = a.origin[2] - a.frame.origin[2];
    a.geoCS = [Math.cos(dh), Math.sin(dh)]; a.geoB = [cg * WX + sg * WZ, a.origin[1] - a.frame.origin[1], -sg * WX + cg * WZ]; a.uni = uniformsFor(a.settings);
    return a;
  }
  function dispose(assets) { for (const a of assets || []) for (const l of a.levels) freeGPU(l); }

  /* ---------------------------------------------------------------- GPU buffers */
  let bytesOnGPU = 0;
  function buffer(target, data) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }
  const LOC = { aPos: 0, aNorm: 1, aGeo: 2, aCol: 3, iA: 4, iB: 5, iC: 6 };
  function attr(loc, buf, size, type, norm, stride = 0, off = 0, div = 0) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, stride, off); gl.vertexAttribDivisor(loc, div); }
  function upload(l) {
    const c = l.cpu, out = { parts: [], talus: [], bufs: [] }; let bytes = 0;
    const mesh = (m) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bp = buffer(gl.ARRAY_BUFFER, m.p), bn = buffer(gl.ARRAY_BUFFER, m.n), bg = buffer(gl.ARRAY_BUFFER, m.g || m.p), bc = buffer(gl.ARRAY_BUFFER, m.c);
      attr(LOC.aPos, bp, 3, gl.FLOAT, false); attr(LOC.aNorm, bn, 3, gl.FLOAT, false); attr(LOC.aGeo, bg, 3, gl.FLOAT, false); attr(LOC.aCol, bc, 4, gl.UNSIGNED_BYTE, true); const bi = buffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
      out.bufs.push(bp, bn, bg, bc, bi); bytes += m.p.byteLength * 3 + m.c.byteLength + m.i.byteLength; return { vao, count: m.i.length, bufs: [bp, bn, bg, bc] }; };
    for (const m of c.parts) if (m.kind !== 'terrain') { const r = mesh(m); gl.bindVertexArray(null); out.parts.push({ vao: r.vao, count: r.count }); }
    const T = c.talus; if (T && T.inst.length) { // instances sorted by prototype; one VAO per prototype pointing at its run of instances
      const byP = T.protos.map(() => []); for (let i = 0; i < T.inst.length; i += T.stride) { const p = T.inst[i + 10]; if (byP[p]) byP[p].push(i); }
      const sorted = new Float32Array(T.inst.length); let o = 0; const runs = byP.map((list) => { const first = o / T.stride; for (const i of list) { sorted.set(T.inst.subarray(i, i + T.stride), o); o += T.stride; } return [first, list.length]; });
      const ib = buffer(gl.ARRAY_BUFFER, sorted); out.bufs.push(ib); bytes += sorted.byteLength;
      T.protos.forEach((m, k) => { if (!runs[k][1]) return; const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bp = buffer(gl.ARRAY_BUFFER, m.p), bn = buffer(gl.ARRAY_BUFFER, m.n), bc = buffer(gl.ARRAY_BUFFER, m.c);
        attr(LOC.aPos, bp, 3, gl.FLOAT, false); attr(LOC.aNorm, bn, 3, gl.FLOAT, false); gl.disableVertexAttribArray(LOC.aGeo); attr(LOC.aCol, bc, 4, gl.UNSIGNED_BYTE, true); const st = T.stride * 4, base = runs[k][0] * st;
        attr(LOC.iA, ib, 3, gl.FLOAT, false, st, base, 1); attr(LOC.iB, ib, 4, gl.FLOAT, false, st, base + 12, 1); attr(LOC.iC, ib, 3, gl.FLOAT, false, st, base + 28, 1); // position 0..2, quaternion 3..6, scale 7..9
        const bi = buffer(gl.ELEMENT_ARRAY_BUFFER, m.i); out.bufs.push(bp, bn, bc, bi); bytes += m.p.byteLength * 2 + m.c.byteLength + m.i.byteLength; gl.bindVertexArray(null); out.talus.push({ vao, count: m.i.length, inst: runs[k][1] }); });
    }
    gl.bindVertexArray(null); l.gpu = out; l.bytes = bytes; bytesOnGPU += bytes; GEO.stats.gpuMB = bytesOnGPU / 1048576;
  }
  function freeGPU(l) { if (!l.gpu) return; for (const p of l.gpu.parts.concat(l.gpu.talus)) gl.deleteVertexArray(p.vao); for (const b of l.gpu.bufs) gl.deleteBuffer(b); l.gpu = null; bytesOnGPU -= l.bytes; l.bytes = 0; GEO.stats.gpuMB = bytesOnGPU / 1048576; }
  /** Over the budget: give up the GPU copies drawn longest ago (never LOD2, never one drawn in the last two seconds). */
  function enforceBudget(now) {
    if (bytesOnGPU <= TIER.budget) return; const cand = []; for (const rt of RT.values()) for (const a of rt.assets) a.levels.forEach((l, k) => { if (l.gpu && k < 2 && now - l.used > 2000) cand.push(l); });
    cand.sort((p, q) => p.used - q.used); for (const l of cand) { if (bytesOnGPU <= TIER.budget * .85) break; freeGPU(l); }
  }
  /** A level wanted whose CPU copy was given up: made again by a worker (the same recipe makes the same mesh). */
  function remake(a) {
    if (a.remaking) return; a.remaking = true; job({ action: 'generate', exposure: a.pe, heightfield: heightWindow(a.pe), lod: lodOptions() }, () => false, true)
      .then((v) => { v.lods.forEach((l, k) => { if (!a.levels[k].gpu && !a.levels[k].cpu) a.levels[k].cpu = { parts: l.parts, talus: l.talus }; }); }).catch(() => {}).finally(() => { a.remaking = false; });
  }

  /* ---------------------------------------------------------------- the shader */
  const VS = `#version 300 es
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;layout(location=2) in vec3 aGeo;layout(location=3) in vec4 aCol;layout(location=4) in vec3 iA;layout(location=5) in vec4 iB;layout(location=6) in vec3 iC;
uniform mat4 uProjection;uniform mat4 uView;uniform mat4 uModel;uniform float uInst;uniform vec2 uGeoCS;uniform vec3 uGeoB;
out vec3 vWorld;out vec3 vNorm;out vec3 vGeo;out vec4 vCol;
vec3 qrot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){vec3 lp=aPos,ln=aNorm,g=aGeo;
 if(uInst>.5){vec3 sc=max(iC,vec3(.001));lp=qrot(iB,aPos*sc)+iA;ln=qrot(iB,aNorm/sc);g=vec3(uGeoCS.x*lp.x-uGeoCS.y*lp.z,lp.y,uGeoCS.y*lp.x+uGeoCS.x*lp.z)+uGeoB;}
 vec4 w=uModel*vec4(lp,1.);vWorld=w.xyz;mat3 m=mat3(uModel);vNorm=m*(ln/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));vGeo=g;vCol=aCol;gl_Position=uProjection*uView*w;}`;
  const FS = `#version 300 es
${commonFrag}
in vec3 vGeo;in vec4 vCol;
uniform vec3 uA,uB,uC,uVein,uSeed;uniform float uGrain,uContrast,uBed,uSpacing,uDip,uStrike,uFold,uFoldScale,uFoldStep,uFaultThrow,uFaultAngle,uFaultK,uCover,uCoverK,uCoverDip,uCoverSpacing,uSequence,uJoint,uJointSpace,uJointAngle,uVeins,uInclusions,uWeather,uErosion,uLichen,uStain,uProcessPower,uGlacialAzimuth;
uniform int uMode,uProcess;uniform float uDetail,uFar,uTexScale,uTexBlend,uMicroRelief,uRough,uMoisture,uSkyLight,uSel,uHasTex;uniform sampler2D uRockTex;
float hsh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x),mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x),mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float a=.55,v=0.;for(int i=0;i<4;i++){v+=a*vnoise(p);p=p*2.03+vec3(11.2,7.7,3.1);a*=.48;}return v;}
float ns(vec3 p,float k){return fb(p*k+uSeed);}
float foldFn(float x){return uFold*uFoldScale*.23*(sin(6.2831853*x/uFoldScale)+.16*sin(12.5663706*x/uFoldScale+.4));}
float foldAt(float x){float j=floor(x/uFoldStep);return mix(foldFn(j*uFoldStep),foldFn((j+1.)*uFoldStep),fract(x/uFoldStep));}
float coverCoord(vec3 p){return -p.x*sin(uCoverDip)+p.y*cos(uCoverDip)-uCoverK;}
bool isCover(vec3 p){return uBed>.4&&uCover>0.&&coverCoord(p)>=-1e-6;}
float bed(vec3 p){if(uBed<=.4)return p.y;if(isCover(p))return coverCoord(p)/uCoverSpacing*uSpacing;float h=dot(p.xz,vec2(cos(uStrike),sin(uStrike)));float off=dot(p.xz,vec2(cos(uFaultAngle),sin(uFaultAngle)))>=uFaultK?uFaultThrow:0.;
 float q=((p.y-foldAt(h)-off)*cos(uDip)+h*sin(uDip))/uSpacing;float c=floor(q/5.),x=q-c*5.,a=0.;float wd[5]=float[5](.55,1.65,.8,1.35,.65);for(int i=0;i<5;i++){float w=mix(1.,wd[i],uSequence);if(x<a+w||i==4)return (c*5.+float(i)+(x-a)/w)*uSpacing;a+=w;}return q*uSpacing;}
vec3 bedTint(float b){int k=int(mod(floor(b),5.));if(k==0)return mix(uA,uC,.60);if(k==1)return mix(uA,uB,.85);if(k==2)return mix(uA,uC,.22);if(k==3)return mix(uA,uB,.48);return mix(uA,uC,.78);}
vec3 vor(vec3 p){vec3 ip=floor(p),fp=fract(p);float d=10.,s2=10.,id=0.;for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z),c=ip+g,r=g+vec3(hsh(c),hsh(c+19.3),hsh(c+47.7))*.83+.085-fp;float k=dot(r,r);if(k<d){s2=d;d=k;id=hsh(c+8.3);}else if(k<s2)s2=k;}return vec3(sqrt(d),sqrt(s2)-sqrt(d),id);}
vec3 triMap(vec3 p,vec3 n){vec3 w=pow(abs(n),vec3(5.));w/=max(dot(w,vec3(1.)),1e-4);p/=uTexScale;return texture(uRockTex,p.zy).rgb*w.x+texture(uRockTex,p.xz).rgb*w.y+texture(uRockTex,p.xy).rgb*w.z;}
vec3 bumpNormal(vec3 n,float h){vec3 dx=dFdx(vWorld),dy=dFdy(vWorld),r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);if(abs(det)<1e-9)return n;return normalize(abs(det)*n-sign(det)*(dFdx(h)*r1+dFdy(h)*r2));}
float Dggx(float nh,float a){float a2=a*a,d=nh*nh*(a2-1.)+1.;return a2/max(3.14159*d*d,1e-5);}
float Gsmith(float nv,float nl,float r){float k=(r+1.)*(r+1.)*.125;return nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);}
void main(){
 vec3 p=vGeo,n=normalize(vNorm),V=normalize(uCamera-vWorld);float dist=length(uCamera-vWorld);
 vec3 col=pow(max(vCol.rgb,vec3(0.)),vec3(1./2.2));float height=0.,ao=1.,rough=uRough;
 float det=uDetail*(1.-smoothstep(uFar*.55,uFar,dist));
 if(det>.01){
  float low=ns(p,.42),med=ns(p,2.4),fine=ns(p,19./uGrain),micro=vnoise(p*(81./uGrain)+uSeed);float b=bed(p)/uSpacing,warp=ns(p,1.5),layer=.5+.5*sin(b*6.283+warp*.35),lam=.5+.5*sin(b*25.13+warp*1.3),lam2=.5+.5*sin(b*56.55+warp*2.),seam=pow(1.-abs(sin(b*3.14159)),18.);
  vec3 c=mix(uA,uB,smoothstep(.22,.77,med)*.63);float h=.055*(med-.5)+.020*(fine-.5)+.004*(micro-.5);
  if(uMode==0){vec3 g=vor(p*(18./max(uGrain,.1))+uSeed);vec3 mineral=g.z<.19?uC:(g.z<.57?uA:uB);float mask=smoothstep(.04,.16,g.y);c=mix(c,mineral,.52*uContrast*mask);c=mix(c,uB,.22*smoothstep(.52,.78,fine));h+=.009*(g.z-.5)*mask;}
  if(uMode==1){c=mix(c,mix(uC,uB,layer*.72+lam*.23),uBed*.60*uContrast);c+=.035*(fine-.5);h+=uBed*uErosion*(.04*layer+.017*lam+.007*lam2)-seam*uBed*.026;}
  if(uMode==2){float f=smoothstep(.32,.64,layer*.76+lam*.24);c=mix(c,mix(uC,uB,f),uBed*.86*uContrast);float mica=smoothstep(.67,.84,vnoise(vec3(p.x*40.,b*90.,p.z*40.)+uSeed));c+=mica*.085*uContrast;h+=uBed*(.037*layer+.013*lam)-seam*.025*uBed;}
  if(uMode==3){vec3 v=vor(p*(5./uGrain)+uSeed);float pore=(1.-smoothstep(.08,.24,v.x))*smoothstep(.34,.74,v.z)*uInclusions;c=mix(c,uC,pore*.8);h-=pore*.07;c+=.04*(fine-.5);}
  if(uMode==4){vec3 v=vor(p*(2.4/uGrain)+uSeed+vec3(ns(p,3.)*.27));float clast=(1.-smoothstep(.30,.45,v.x))*smoothstep(.05,.20,v.z)*uInclusions;c=mix(c,mix(uC,uB,fract(v.z*9.3)),clast*.97);h+=clast*.10;}
  if(uMode!=3&&uMode!=4){vec3 iv=vor(p*(2./uGrain)+uSeed+vec3(13.,4.,1.));float inc=(1.-smoothstep(.18,.33,iv.x))*smoothstep(.43,.78,iv.z)*uInclusions;c=mix(c,mix(uC,uB,fract(iv.z*7.)),inc*.85);h+=inc*.025;}
  if(uBed>.4)c=mix(c,isCover(p)?mix(vec3(.58,.49,.37),vec3(.73,.65,.50),layer):bedTint(b),.68*uBed*uContrast);
  float j=dot(p.xz,vec2(cos(uJointAngle),sin(uJointAngle)))/uJointSpace+.15*(ns(p,.8)-.5),j2=dot(p.xz,vec2(-sin(uJointAngle),cos(uJointAngle)))/(uJointSpace*1.23)+.16*(ns(p,.9)-.5),jd=abs(fract(j+.5)-.5),jd2=abs(fract(j2+.5)-.5);
  float crack=max(1.-smoothstep(.006,.025,jd),.78*(1.-smoothstep(.005,.020,jd2)))*uJoint*(.5+.5*smoothstep(.23,.65,low)),jedge=max(1.-smoothstep(.018,.060,jd),1.-smoothstep(.014,.049,jd2))*uJoint,bcrack=seam*uBed*(.25+.45*uErosion),fr=max(crack,bcrack);
  c=mix(c,uC*.47,fr*.80);h-=crack*.105+bcrack*.046+jedge*.018;ao*=1.-.52*fr;
  float vp=dot(p,normalize(vec3(.85,.27,.38)))/max(.25,uJointSpace*.67)+.19*(ns(p,.8)-.45)+.055*sin(p.y*2.2),vein=(1.-smoothstep(.010,.041,abs(fract(vp+.5)-.5)))*uVeins*smoothstep(.24,.65,low);c=mix(c,uVein,vein*.89);h+=vein*.017;
  float pit=(1.-smoothstep(.15,.43,med))*uErosion;c=mix(c,uC,pit*.26);h-=pit*.045;float weather=uWeather*smoothstep(.22,.68,low*.6+med*.4);c=mix(c,mix(c*vec3(1.12,1.04,.92),vec3(.51,.49,.43),.28),weather*.74);
  float rust=smoothstep(.48,.74,fb(vec3(p.x*3.5,p.y*.37,p.z*3.5)+uSeed+23.))*uStain*(.4+.6*(1.-abs(n.y)));c=mix(c,vec3(.53,.29,.13),rust*.63);
  float lich=smoothstep(.54,.67,ns(p,1.2)*.58+ns(p,6.3)*.42)*uLichen*(.52+.48*max(n.y,0.))*(.75+.25*weather);c=mix(c,mix(vec3(.31,.36,.23),vec3(.65,.65,.42),fine),lich*.85);h+=lich*.018;
  if(uProcess==3){float perp=dot(p.xz,vec2(-cos(uGlacialAzimuth),sin(uGlacialAzimuth))),st=(1.-smoothstep(.025,.12,abs(fract(perp/.28+(ns(p,.8)-.5)*.19+.5)-.5)))*max(n.y,0.)*uProcessPower;c=mix(c,c*.58,st*.55);h-=st*.015;}
  float near=1.-smoothstep(20.,180.,dist),coarse=ns(p,5.5),gn=vnoise(p*max(12.,60./uGrain)+uSeed),patina=smoothstep(.25,.75,low*.7+med*.3)*uWeather,wet=uMoisture*smoothstep(.28,.72,med*.7+low*.3)*(.65+.35*(1.-max(n.y,0.)));
  c*=mix(1.,.64,wet);rough=clamp(mix(rough,.29,wet)+.12*(coarse-.5)+.12*patina,.22,1.);h+=uMicroRelief*near*(.013*(coarse-.5)+.004*(gn-.5));c*=1.+near*.15*(gn-.5);
  col=mix(col,c,det);height=h*det;}
 if(uHasTex>.5&&uTexBlend>0.){vec3 tx=triMap(p,n),mean=textureLod(uRockTex,vec2(.5),12.).rgb;col*=mix(vec3(1.),tx/max(mean,vec3(.05)),uTexBlend*.55*(1.-smoothstep(uFar*.6,uFar*1.4,dist)));height+=uMicroRelief*.02*(dot(tx-mean,vec3(.333)));}
 vec3 bn=height!=0.?bumpNormal(n,height*1.4):n,L=normalize(uSunDir),H=normalize(L+V);float sh=sunShadow(vWorld+n*.08,.0015),ndl=max(dot(bn,L),0.),nv=max(dot(bn,V),.001),nh=max(dot(bn,H),0.),vh=max(dot(V,H),0.),a=rough*rough;
 vec3 F=vec3(.04)+.96*pow(1.-vh,5.),spec=Dggx(nh,a)*Gsmith(nv,ndl,rough)*F/max(4.*nv*ndl,.001);
 // the rock's diffuse light is the one light (ozLight); its shine is added to it
 vec3 c2=col*(1.-F*.5)*ozLight(bn,ndl,sh*atSky(vWorld,L),ao*(uSkyLight/.85))+spec*.7*ndl*sh*atSky(vWorld,L)*uSunPower*(1.+uSunTint);c2=mix(c2,vec3(1.,.86,.42),uSel*(.18+.22*pow(1.-nv,2.)));frag=vec4(addFog(c2),1.);}`;
  const DVS = `#version 300 es
layout(location=0) in vec3 aPos;layout(location=4) in vec3 iA;layout(location=5) in vec4 iB;layout(location=6) in vec3 iC;uniform mat4 uProjection;uniform mat4 uView;uniform mat4 uModel;uniform float uInst;
vec3 qrot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){vec3 lp=aPos;if(uInst>.5)lp=qrot(iB,aPos*max(iC,vec3(.001)))+iA;gl_Position=uProjection*uView*(uModel*vec4(lp,1.));}`;
  const DFS = '#version 300 es\nprecision mediump float;out vec4 frag;void main(){frag=vec4(1.);}';
  let PROG = null, DPROG = null, U = {}, DU = {}, rockTex = null;
  function programs() {
    if (PROG) return; PROG = makeProgram(VS, FS); DPROG = makeProgram(DVS, DFS);
    for (const n of ['uModel', 'uInst', 'uGeoCS', 'uGeoB', 'uA', 'uB', 'uC', 'uVein', 'uSeed', 'uGrain', 'uContrast', 'uBed', 'uSpacing', 'uDip', 'uStrike', 'uFold', 'uFoldScale', 'uFoldStep', 'uFaultThrow', 'uFaultAngle', 'uFaultK', 'uCover', 'uCoverK', 'uCoverDip', 'uCoverSpacing', 'uSequence', 'uJoint', 'uJointSpace', 'uJointAngle', 'uVeins', 'uInclusions', 'uWeather', 'uErosion', 'uLichen', 'uStain', 'uProcessPower', 'uGlacialAzimuth', 'uMode', 'uProcess', 'uDetail', 'uFar', 'uTexScale', 'uTexBlend', 'uMicroRelief', 'uRough', 'uMoisture', 'uSkyLight', 'uSel', 'uHasTex', 'uRockTex']) U[n] = gl.getUniformLocation(PROG, n);
    for (const n of ['uModel', 'uInst']) DU[n] = gl.getUniformLocation(DPROG, n);
    rockTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, rockTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255])); rockTex.ready = false;
    const im = new Image(); im.onload = () => { gl.bindTexture(gl.TEXTURE_2D, rockTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); rockTex.ready = true; }; im.src = 'textures/ground_rockface.jpg';
  }
  /** The material uniforms of a recipe (the SDK's fs.glsl names, angles in radians, the bed pattern's numbers as the mesh used them). */
  function uniformsFor(s) {
    const R = OzoneLithos.LITHOLOGIES[s.rock], rad = Math.PI / 180, frameSeed = s.seed;
    return { uA: R.colors.a, uB: R.colors.b, uC: R.colors.c, uVein: R.colors.vein, uSeed: [frameSeed % 997 * .073, frameSeed % 491 * .097, frameSeed % 313 * .113], uMode: R.mode, uProcess: s.process,
      f: { uGrain: s.grain, uContrast: s.contrast, uBed: s.bedding, uSpacing: s.spacing, uDip: s.dip * rad, uStrike: s.strike * rad, uFold: s.fold, uFoldScale: s.foldScale, uFoldStep: Math.max(s.foldScale / 12, s.width / 72, s.depth / 72), uFaultThrow: s.faultThrow, uFaultAngle: s.faultAngle * rad,
        uFaultK: s.faultPosition * .5 * Math.hypot(s.width, s.depth), uCover: s.cover, uCoverK: s.height * (1 - s.cover) * Math.cos(s.coverDip * rad), uCoverDip: s.coverDip * rad, uCoverSpacing: s.coverSpacing, uSequence: s.sequence, uJoint: s.fracture, uJointSpace: s.jointSpacing, uJointAngle: s.jointAngle * rad,
        uVeins: s.veins, uInclusions: s.inclusions, uWeather: s.weather, uErosion: s.erosion, uLichen: s.lichen, uStain: s.stain, uProcessPower: s.processPower, uGlacialAzimuth: s.glacialAzimuth * rad, uTexScale: s.texScale * 2, uTexBlend: s.texBlend, uMicroRelief: s.microRelief, uRough: s.roughnessPBR, uMoisture: s.moisture, uSkyLight: s.skyLight } };
  }
  function setMaterial(a) {
    const u = a.uni; if (a.frame && a.pe && a.pe.frame) { /* a shared frame: the fault and the fold span the feature */ }
    gl.uniform3fv(U.uA, u.uA); gl.uniform3fv(U.uB, u.uB); gl.uniform3fv(U.uC, u.uC); gl.uniform3fv(U.uVein, u.uVein); gl.uniform3fv(U.uSeed, u.uSeed); gl.uniform1i(U.uMode, u.uMode); gl.uniform1i(U.uProcess, u.uProcess);
    for (const k in u.f) gl.uniform1f(U[k], u.f[k]);
  }

  /* ---------------------------------------------------------------- drawing */
  const sel = (e) => GEO.sel === e.id;
  function modelOf(a, pv) {
    let ox = a.origin[0], oy = a.origin[1], oz = a.origin[2], h = a.heading;
    if (pv) { const c = Math.cos(pv.rot), s = Math.sin(pv.rot), X = ox - pv.px, Z = oz - pv.pz; ox = pv.px + c * X - s * Z + pv.dx; oz = pv.pz + s * X + c * Z + pv.dz; h += pv.rot; }
    const c = Math.cos(h), s = Math.sin(h), ve = S.ve; return new Float32Array([c, 0, s, 0, 0, ve, 0, 0, -s, 0, c, 0, ox, disp(oy), oz, 1]);
  }
  function frustum(m) { const P = []; for (const [a, b] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const x = m[3] + b * m[a], y = m[7] + b * m[4 + a], z = m[11] + b * m[8 + a], w = m[15] + b * m[12 + a], l = Math.hypot(x, y, z) || 1; P.push([x / l, y / l, z / l, w / l]); } return P; }
  const inside = (P, c, r) => P.every((p) => p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] > -r);
  function centreOf(a, M) { const b = a.bounds.center; return [M[0] * b[0] + M[8] * b[2] + M[12], M[5] * b[1] + M[13], M[2] * b[0] + M[10] * b[2] + M[14]]; }
  /** Every visible exposure, at its level for the eye's distance (app.js draw() and the shadow pass call this). */
  function draw(proj, view, time, shot) {
    if (!GEO.visible || S.hillshade || !RT.size) { if (!SHADOW.pass && !shot) overlays(proj, view, time); return; }
    programs(); const shadow = typeof SHADOW !== 'undefined' && SHADOW.pass, P = frustum(mul4(proj, view)), cam = S.camera, now = performance.now(); let drawn = 0, tris = 0, set = false;
    const prog = shadow ? DPROG : PROG, Uq = shadow ? DU : U;
    for (const e of GEO.exposures) {
      if (!e.visible) continue; const rt = RT.get(e.id); if (!rt || !rt.assets.length) continue; const pv = GEO.drag && GEO.drag.id === e.id ? GEO.drag.pv : null; let mat = false;
      for (const a of rt.assets) {
        const M = modelOf(a, pv), c = centreOf(a, M), r = a.bounds.radius * Math.max(1, S.ve); if (!inside(P, c, r)) continue;
        const d = Math.max(0, Math.hypot(c[0] - cam.x, c[1] - cam.y, c[2] - cam.z) - r * .5); if (!shadow) a.level = OzoneLithos.selectLOD(d, a.levels, a.level); let k = shadow ? Math.max(1, a.level < 0 ? 2 : a.level) : a.level;
        let l = a.levels[k]; if (!l.gpu && l.cpu) { upload(l); if (k < 2) l.cpu = null; } if (!l.gpu) { if (!l.cpu) remake(a); for (const j of [2, 1, 0]) if (a.levels[j].gpu) { k = j; l = a.levels[j]; break; } } if (!l.gpu) continue;
        l.used = now; if (!set) { set = true; commonUniforms(prog, proj, view, time); if (!shadow) { gl.uniform1f(U.uDetail, TIER.detail); gl.uniform1f(U.uFar, TIER.far); gl.uniform1i(U.uRockTex, 6); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, rockTex); gl.activeTexture(gl.TEXTURE0); gl.uniform1f(U.uHasTex, rockTex.ready ? 1 : 0); } }
        if (!shadow && !mat) { mat = true; setMaterial(a); gl.uniform1f(U.uSel, sel(e) ? 1 : 0); }
        gl.uniformMatrix4fv(Uq.uModel, false, M); gl.uniform1f(Uq.uInst, 0); if (!shadow) { gl.uniform2fv(U.uGeoCS, a.geoCS); gl.uniform3fv(U.uGeoB, a.geoB); }
        for (const p of l.gpu.parts) { gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0); tris += p.count / 3; }
        if (l.gpu.talus.length) { gl.uniform1f(Uq.uInst, 1); for (const t of l.gpu.talus) { gl.bindVertexArray(t.vao); gl.drawElementsInstanced(gl.TRIANGLES, t.count, gl.UNSIGNED_INT, 0, t.inst); tris += t.count / 3 * t.inst; } }
        drawn++;
      }
    }
    gl.bindVertexArray(null); if (!shadow) { GEO.stats.drawn = drawn; GEO.stats.tris = tris; enforceBudget(now); if (!shot) overlays(proj, view, time); }
  }
  /* The drafts and the selection, as lines on the ground (the terrain shader's line kind, as the watercourse studio draws). */
  let lineMesh = null, lineSig = '';
  function overlays(proj, view, time) {
    const lines = []; const add = (pts, closed, lift) => { for (let q = 1; q < pts.length + (closed ? 1 : 0); q++) { const a = pts[q - 1], b = pts[q % pts.length]; lines.push([a, b, lift]); } };
    const d = GEO.draft; if (d && d.pts.length) { const pts = GEO.hover && GEO.tool !== 'point' ? d.pts.concat([GEO.hover]) : d.pts; add(pts, d.kind === 'polygon' && pts.length > 2, .5); }
    const e = GEO.exposures.find((x) => x.id === GEO.sel); if (e && e.kind !== 'point') { const pv = GEO.drag && GEO.drag.id === e.id ? GEO.drag.pv : null, f = pv ? (p) => { const c = Math.cos(pv.rot), s = Math.sin(pv.rot), X = p[0] - pv.px, Z = p[1] - pv.pz; return [pv.px + c * X - s * Z + pv.dx, pv.pz + s * X + c * Z + pv.dz]; } : (p) => p;
      if (e.kind === 'line') add(e.geometry.map(f), false, .35); else for (const r of e.geometry) add(r.map(f), true, .35); }
    const sig = JSON.stringify(lines) + S.ve; if (sig !== lineSig) { lineSig = sig; if (lineMesh) destroyMesh(lineMesh); lineMesh = null; const v = [], ix = [];
      for (const [a, b, lift] of lines) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], q = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]; for (const r of [p, q]) { ix.push(v.length / 8); v.push(r[0], heightAt(clamp(r[0], -S.width / 2, S.width / 2), clamp(r[1], -S.depth / 2, S.depth / 2)) + lift, r[1], 0, 1, 0, 0, 0); } } }
      if (v.length) lineMesh = makeStaticMesh(v, ix); }
    if (!lineMesh) return; commonUniforms(terrainProgram, proj, view, time); const loc = gl.getUniformLocation(terrainProgram, 'uLineCol'); gl.uniform1f(gl.getUniformLocation(terrainProgram, 'uAlpha'), 1); gl.uniform4f(loc, 1, .82, .35, 1); gl.disable(gl.DEPTH_TEST); drawMesh(lineMesh, 3, gl.LINES); gl.enable(gl.DEPTH_TEST); gl.uniform4f(loc, 0, 0, 0, 0);
  }

  /* ---------------------------------------------------------------- solid rock: picking, standing, driving */
  function solidOf(a) {
    if (a.solid) return a.solid; const l = a.levels[2], m = l.cpu && l.cpu.parts.find((p) => p.kind === 'rock'); if (!m) return null; const b = a.bounds, cell = clamp(b.radius / 40, .5, 2), c = Math.cos(a.heading), s = Math.sin(a.heading);
    const W = (x, z) => [a.origin[0] + c * x - s * z, a.origin[2] + s * x + c * z], pts = []; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < m.p.length; i += 3) { const w = W(m.p[i], m.p[i + 2]); pts.push(w[0], a.origin[1] + m.p[i + 1], w[1]); x0 = Math.min(x0, w[0]); x1 = Math.max(x1, w[0]); z0 = Math.min(z0, w[1]); z1 = Math.max(z1, w[1]); }
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), nz = Math.max(1, Math.ceil((z1 - z0) / cell)), top = new Float32Array(nx * nz).fill(-Infinity);
    for (let j = 0; j < m.i.length; j += 3) { const A = m.i[j] * 3, B = m.i[j + 1] * 3, C = m.i[j + 2] * 3, ys = Math.max(pts[A + 1], pts[B + 1], pts[C + 1]);
      const i0 = Math.max(0, Math.floor((Math.min(pts[A], pts[B], pts[C]) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(pts[A], pts[B], pts[C]) - x0) / cell)), k0 = Math.max(0, Math.floor((Math.min(pts[A + 2], pts[B + 2], pts[C + 2]) - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((Math.max(pts[A + 2], pts[B + 2], pts[C + 2]) - z0) / cell));
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const q = k * nx + i; if (ys > top[q]) top[q] = ys; } }
    return (a.solid = { x0, z0, cell, nx, nz, top });
  }
  let solidList = null; function solidDirty() { solidList = null; if (typeof DRIVE !== 'undefined') DRIVE.obstSig = ''; }
  function solids() { if (solidList) return solidList; solidList = []; for (const e of GEO.exposures) { if (!e.visible) continue; const rt = RT.get(e.id); if (rt) for (const a of rt.assets) { const sd = solidOf(a); if (sd) solidList.push(sd); } } return solidList; }
  /** The top of the rock at (x, z), TRUE elevation, or null where there is none. */
  function rockTop(x, z) { let best = null; if (!GEO.visible) return null; for (const sd of solids()) { const i = Math.floor((x - sd.x0) / sd.cell), k = Math.floor((z - sd.z0) / sd.cell); if (i < 0 || k < 0 || i >= sd.nx || k >= sd.nz) continue; const v = sd.top[k * sd.nx + i]; if (v > -Infinity && (best == null || v > best)) best = v; } return best; }
  /** For the walker (app.js update): the display height of the rock under (x, z) where it stands proud of the ground. */
  window.geologyGround = (x, z) => { const t = rockTop(x, z); if (t == null) return null; const g = trueH(x, z); return t > g + .05 ? disp(t) : null; };
  /** For the vehicle (drive.js): circles round the cells where rock stands more than 0.9 m proud of the ground. */
  function obstacles() { const out = []; for (const sd of solids()) { const step = Math.max(1, Math.round(2 / sd.cell)); for (let k = 0; k < sd.nz; k += step) for (let i = 0; i < sd.nx; i += step) { let t = -Infinity; for (let kk = k; kk < Math.min(sd.nz, k + step); kk++) for (let ii = i; ii < Math.min(sd.nx, i + step); ii++) t = Math.max(t, sd.top[kk * sd.nx + ii]); if (t === -Infinity) continue; const x = sd.x0 + (i + step / 2) * sd.cell, z = sd.z0 + (k + step / 2) * sd.cell; if (t - trueH(x, z) > .9) out.push([x, z, sd.cell * step * .62]); } } return out; }
  /** The exposure a view ray meets first (display-space ray), with the point: { id, at: [x, y, z] } or null. */
  function pick(o, d) {
    let best = null, bt = Infinity;
    for (const e of GEO.exposures) { if (!e.visible) continue; const rt = RT.get(e.id); if (!rt) continue;
      for (const a of rt.assets) { const l = a.levels[2], m = l.cpu && l.cpu.parts.find((p) => p.kind === 'rock'); if (!m) continue; const c = Math.cos(a.heading), s = Math.sin(a.heading);
        // into the asset's own coordinates: undo the exaggeration, the translation and the turn
        const oy = trueY(o[1]) - a.origin[1], dy = d[1] / S.ve, X = o[0] - a.origin[0], Z = o[2] - a.origin[2], lo = [c * X + s * Z, oy, -s * X + c * Z], ld = [c * d[0] + s * d[2], dy, -s * d[0] + c * d[2]];
        const bc = a.bounds.center, oc = [lo[0] - bc[0], lo[1] - bc[1], lo[2] - bc[2]], dd = ld[0] * ld[0] + ld[1] * ld[1] + ld[2] * ld[2], bq = oc[0] * ld[0] + oc[1] * ld[1] + oc[2] * ld[2], cq = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - a.bounds.radius ** 2; if (bq * bq - dd * cq < 0) continue;
        for (let j = 0; j < m.i.length; j += 3) { const t = triHit(lo, ld, m.p, m.i[j] * 3, m.i[j + 1] * 3, m.i[j + 2] * 3); if (t > 0 && t < bt) { bt = t; best = { id: e.id, at: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] }; } } } }
    return best;
  }
  function triHit(o, d, P, a, b, c) { const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-12) return -1;
    const f = 1 / det, s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]], u = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]); if (u < 0 || u > 1) return -1; const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = f * (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]); if (v < 0 || u + v > 1) return -1; return f * (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]); }
  const ndc = (e) => { const r = canvas.getBoundingClientRect(), locked = document.pointerLockElement === canvas; return locked ? [0, 0] : [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; };
  function pickAt(e) { const [nx, ny] = ndc(e), v = getCameraView(), d = rayDir(nx, ny, v), c = S.camera; return pick([c.x, c.y, c.z], d); }

  /* ---------------------------------------------------------------- the list, kept */
  function terrainKey() { return window.HRDEMProject && S.source ? HRDEMProject.terrainKey({ source: S.source, origin: S.origin || [0, 0], width: S.width, depth: S.depth }) : 'none'; }
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { const data = { v: 1, engine: OzoneLithos.ENGINE, exposures: GEO.exposures.map((e) => anchor(e, proj())) }, p = window.Project && Project.current && Project.current();
    if (p) { p.geology = data; Project.touch(); } else { try { if (data.exposures.length) localStorage.setItem('ozone.geology.' + GEO.key, JSON.stringify(data)); else localStorage.removeItem('ozone.geology.' + GEO.key); } catch (e) { /* not kept */ } } }, 400); }
  function load() {
    const was = GEO.key; GEO.key = terrainKey(); const p = window.Project && Project.current && Project.current(); let data = p && p.geology; if (!data) { try { data = JSON.parse(localStorage.getItem('ozone.geology.' + GEO.key) || 'null'); } catch (e) { data = null; } }
    // The terrain only now named (the page still starting): what was drawn meanwhile is on this terrain, so it stays.
    if (!data && (!was || was === 'none') && GEO.exposures.length) { save(); return; }
    const P = proj(); GEO.exposures = (data && Array.isArray(data.exposures) ? data.exposures : []).map(normExposure).filter(Boolean).map((e) => reanchor(e, P)); GEO.sel = null; GEO.draft = null; HIST.clear(); GEO.tsig = terrainSig(); sync(); fire('load');
  }
  /** Every change: one step of Undo, kept, made. */
  function change(fn, keepHistory) { if (!keepHistory) HIST.push(GEO.exposures); fn(); GEO.exposures = GEO.exposures.map(normExposure).filter(Boolean); if (GEO.sel && !GEO.exposures.some((e) => e.id === GEO.sel)) GEO.sel = null; save(); sync(); solidDirty(); fire('change'); }
  function undo() { const s = HIST.undo(GEO.exposures); if (s) { GEO.exposures = s; change(() => {}, true); } }
  function redo() { const s = HIST.redo(GEO.exposures); if (s) { GEO.exposures = s; change(() => {}, true); } }

  /* ---------------------------------------------------------------- authoring */
  const brush = (kind) => GEO.brush[kind] || STARTS[kind];
  /* On a square landed from a planet with its environment on (planetenv.js, planet.js patch env), a new exposure's rock is
   * the planet's bed where it is placed (experimental): the globe's strata carried into the square. Not where the brush
   * or the caller chose a rock. */
  function planetRock(geometry) { const env = typeof S !== 'undefined' && S.proc && S.proc.env; if (!env || !geometry) return null; const c = Array.isArray(geometry[0]) ? (Array.isArray(geometry[0][0]) ? geometry[0][0] : geometry[0]) : geometry; return Number.isFinite(c[0]) && Number.isFinite(c[1]) ? env.rockAt(c[0], c[1]) : null; }
  function add(kind, geometry, extra) { const b = brush(kind), pr = b.settings && b.settings.rock != null ? null : planetRock(geometry), e = normExposure({ kind, geometry, preset: b.preset, settings: { ...b.settings, ...(pr != null ? { rock: pr } : {}), seed: Math.floor(Math.random() * 99999999) }, anchor: b.anchor, scale: b.scale, heading: kind === 'point' ? Math.random() * TAU : null, name: b.name, ...(extra || {}) }); if (!e) return null; change(() => GEO.exposures.push(e)); GEO.sel = e.id; fire('select'); return e; }
  function update(id, patch) { change(() => { GEO.exposures = GEO.exposures.map((e) => (e.id === id ? { ...e, ...(typeof patch === 'function' ? patch(e) : patch), updated: Date.now() } : e)); }); }
  function remove(id) { change(() => { GEO.exposures = GEO.exposures.filter((e) => e.id !== id); }); }
  function setTool(t) { GEO.tool = GEO.tool === t ? null : t; GEO.draft = null; GEO.hover = null; if (GEO.tool && GEO.tool !== 'select' && GEO.tool !== 'move' && GEO.tool !== 'rotate') GEO.draft = { kind: GEO.tool, pts: [] }; if (window.PlanView && PlanView.state.open) PlanView.draw(); fire('tool'); }
  function finish() { const d = GEO.draft; if (!d) return; const need = d.kind === 'line' ? 2 : 3; if (d.pts.length < need) { say(d.kind === 'line' ? 'A line needs two points' : 'A polygon needs three corners'); return; }
    const pts = d.pts.slice(); GEO.draft = { kind: d.kind, pts: [] }; GEO.hover = null; add(d.kind, d.kind === 'line' ? pts : [pts]); }
  function cancel() { if (GEO.draft && GEO.draft.pts.length) { GEO.draft.pts = []; fire('tool'); return true; } if (GEO.tool) { setTool(GEO.tool); return true; } return false; }
  function placeAt(w) { // a point of the ground in the tool in hand
    if (!w || Math.abs(w[0]) > S.width / 2 || Math.abs(w[1]) > S.depth / 2) { say('That point is off the terrain'); return; }
    const t = GEO.tool; if (t === 'point') { add('point', w); return; } if (GEO.draft) { const d = GEO.draft, f = d.pts[0]; if (d.kind === 'polygon' && d.pts.length > 2 && Math.hypot(w[0] - f[0], w[1] - f[1]) < Math.max(1.5, S.orbit.dist * .015)) { finish(); return; } d.pts.push(w); fire('tool'); }
  }
  const drawingTool = () => !!GEO.tool && ['point', 'line', 'polygon', 'move', 'rotate'].includes(GEO.tool);
  { const prev = window.viewDrawing; window.viewDrawing = () => drawingTool() || (typeof prev === 'function' && prev()); }
  /** A click on the 3D view (app.js canvasTapTool). */
  window.geologyClick = function (e) {
    if (!GEO.tool) return false; if (GEO.tool === 'select') { const h = pickAt(e); GEO.sel = h ? h.id : null; fire('select'); return true; }
    if (GEO.tool === 'move' || GEO.tool === 'rotate') return true; const [nx, ny] = ndc(e), g = groundAt(nx, ny); placeAt(g); return true;
  };
  /** A press on the 3D view (app.js pointerdown): Move and Rotate drag the exposure under it. */
  window.geologyPointerDown = function (e) {
    if (GEO.tool !== 'move' && GEO.tool !== 'rotate') return false; if (e.button !== 0) { S.dragging = true; return true; } const h = pickAt(e); if (!h) return false;
    const ex = GEO.exposures.find((x) => x.id === h.id); GEO.sel = h.id; const [px, pz] = centroidOf(ex), [nx, ny] = ndc(e); GEO.drag = { id: h.id, start: groundAt(nx, ny) || [h.at[0], h.at[2]], x0: e.clientX, pv: { dx: 0, dz: 0, rot: 0, px, pz } };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } e.preventDefault(); fire('select'); return true;
  };
  canvas.addEventListener('pointermove', (e) => { const D = GEO.drag; if (D && !D.plan) { if (GEO.tool === 'rotate') D.pv.rot = (e.clientX - D.x0) * .01; else { const [nx, ny] = ndc(e), g = groundAt(nx, ny); if (g) { D.pv.dx = g[0] - D.start[0]; D.pv.dz = g[1] - D.start[1]; } } return; }
    if (GEO.draft && GEO.draft.pts.length) { const [nx, ny] = ndc(e), g = groundAt(nx, ny); GEO.hover = g; } });
  window.addEventListener('pointerup', () => { const D = GEO.drag; if (!D || D.plan) return; commitDrag(); });
  function commitDrag() { const D = GEO.drag; GEO.drag = null; if (!D) return; const pv = D.pv; if (Math.abs(pv.dx) + Math.abs(pv.dz) < 1e-3 && Math.abs(pv.rot) < 1e-4) return; update(D.id, (e) => { let x = pv.rot ? rotate(e, pv.rot) : e; if (pv.dx || pv.dz) x = translate(x, pv.dx, pv.dz); return x; }); }
  canvas.addEventListener('dblclick', (e) => { if (GEO.draft && GEO.draft.pts.length) { e.preventDefault(); finish(); } });
  window.addEventListener('keydown', (e) => {
    const ae = document.activeElement, tag = (ae && ae.tagName || '').toLowerCase(); if (tag === 'input' && !['range', 'checkbox', 'radio'].includes(ae.type) || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, open = window.GeologyStudio && GeologyStudio.isOpen();
    if (!mod && ae && ae.closest && ae.closest('.geo-panel')) return; // a slider in the studio keeps its own arrow keys
    if (!open && !GEO.tool) return;
    if (mod && k === 'z') { e.preventDefault(); e.stopImmediatePropagation(); e.shiftKey ? redo() : undo(); return; } if (mod && k === 'y') { e.preventDefault(); e.stopImmediatePropagation(); redo(); return; }
    if (k === 'enter' && GEO.draft && GEO.draft.pts.length) { e.preventDefault(); e.stopImmediatePropagation(); finish(); return; } if (k === 'escape' && cancel()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const ex = GEO.exposures.find((x) => x.id === GEO.sel); if (!ex || mod) return;
    if (k === 'delete') { e.preventDefault(); e.stopImmediatePropagation(); remove(ex.id); return; }
    if (GEO.tool === 'move' || GEO.tool === 'rotate') { const st = e.shiftKey ? 5 : .5, mv = { arrowleft: [-st, 0], arrowright: [st, 0], arrowup: [0, -st], arrowdown: [0, st] }[k]; if (mv) { e.preventDefault(); e.stopImmediatePropagation(); update(ex.id, (x) => translate(x, mv[0], mv[1])); return; }
      if (k === 'r' || k === 'q' || k === 'e') { e.preventDefault(); e.stopImmediatePropagation(); update(ex.id, (x) => rotate(x, (k === 'q' ? -1 : 1) * (e.shiftKey ? Math.PI / 4 : Math.PI / 36))); } }
  }, true);

  /* ---------------------------------------------------------------- the plan view: an overlay in front of the others */
  function planOverlay(prev) {
    const mine = { active: () => !!GEO.tool,
      down(w, e, scale) { if (GEO.tool === 'select' || GEO.tool === 'move' || GEO.tool === 'rotate') { const h = planPick(w, scale); GEO.sel = h; fire('select'); if (h && GEO.tool !== 'select') { const ex = GEO.exposures.find((x) => x.id === h), [px, pz] = centroidOf(ex); GEO.drag = { id: h, plan: true, start: w, sx: w, pv: { dx: 0, dz: 0, rot: 0, px, pz } }; } return; } placeAt(w); },
      move(w, e, dragging) { const D = GEO.drag; if (D && D.plan && dragging) { if (GEO.tool === 'rotate') D.pv.rot = Math.atan2(w[1] - D.pv.pz, w[0] - D.pv.px) - Math.atan2(D.sx[1] - D.pv.pz, D.sx[0] - D.pv.px); else { D.pv.dx = w[0] - D.start[0]; D.pv.dz = w[1] - D.start[1]; } return; } GEO.hover = w; },
      up() { if (GEO.drag && GEO.drag.plan) commitDrag(); }, dbl() { finish(); }, key: (e) => { if (e.key === 'Enter') { finish(); return true; } if (e.key === 'Escape') return cancel(); return false; }, cancel() { GEO.drag = null; },
      hint: (w) => 'GEOLOGY · ' + ({ select: 'Click an exposure to select it', point: 'Click to place a boulder or erratic', line: 'Click the line of the cliff; double-click or Enter to finish', polygon: 'Click the outline of the exposure; double-click, Enter or the first corner closes it', move: 'Drag an exposure to move it', rotate: 'Drag round an exposure to turn it' }[GEO.tool] || '') + (w ? ` · ${w[0].toFixed(0)}, ${(-w[1]).toFixed(0)} m` : ''),
      draw(c, toScreen, scale) { planDraw(c, toScreen, scale, true); } };
    const pickOv = () => (mine.active() ? mine : prev);
    return { active: () => mine.active() || !!(prev && prev.active()), down: (...a) => pickOv().down(...a), move: (...a) => pickOv().move(...a), up: (...a) => pickOv().up(...a), dbl: (...a) => pickOv().dbl(...a), key: (e) => pickOv().key(e), hint: (w) => pickOv().hint(w),
      draw: (...a) => { if (mine.active()) mine.draw(...a); else { prev.draw(...a); } }, cancel: () => { mine.cancel(); if (prev && prev.cancel) prev.cancel(); } };
  }
  /** The exposures on the plan view: footprints filled, lines thick, points as rings; the selection and the draft in gold. */
  function planDraw(c, toScreen, scale, tool) {
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    for (const e of GEO.exposures) { if (!e.visible) continue; const on = e.id === GEO.sel, pv = GEO.drag && GEO.drag.id === e.id ? GEO.drag.pv : null, f = (p) => { if (pv) { const cc = Math.cos(pv.rot), s = Math.sin(pv.rot), X = p[0] - pv.px, Z = p[1] - pv.pz; p = [pv.px + cc * X - s * Z + pv.dx, pv.pz + s * X + cc * Z + pv.dz]; } return toScreen(p[0], p[1]); };
      const col = rgb(OzoneLithos.LITHOLOGIES[OzoneLithos.recipe(e.preset, e.settings).rock].colors.b); c.strokeStyle = on ? '#ffd166' : col; c.fillStyle = col.replace('rgb', 'rgba').replace(')', ',.35)');
      if (e.kind === 'point') { const [x, y] = f(e.geometry), r = Math.max(3, OzoneLithos.recipe(e.preset, scaledSettings(e)).width * .5 * scale); c.lineWidth = on ? 2.5 : 1.5; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke(); }
      else if (e.kind === 'line') { c.lineWidth = Math.max(on ? 4 : 3, OzoneLithos.recipe(e.preset, scaledSettings(e)).depth * scale * .5); c.globalAlpha = .7; c.beginPath(); e.geometry.forEach((p, i) => { const [x, y] = f(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.globalAlpha = 1; if (on) { c.lineWidth = 1.5; c.strokeStyle = '#ffd166'; c.stroke(); } }
      else { c.lineWidth = on ? 2.5 : 1.5; c.beginPath(); for (const r of e.geometry) r.forEach((p, i) => { const [x, y] = f(p); i ? c.lineTo(x, y) : c.moveTo(x, y); if (i === r.length - 1) c.closePath(); }); c.fill('evenodd'); c.stroke(); } }
    const d = GEO.draft; if (tool && d && d.pts.length) { const pts = GEO.hover ? d.pts.concat([GEO.hover]) : d.pts; c.strokeStyle = '#ffd166'; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); pts.forEach((p, i) => { const [x, y] = toScreen(p[0], p[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (d.kind === 'polygon' && pts.length > 2) c.closePath(); c.stroke(); c.setLineDash([]); for (const p of d.pts) { const [x, y] = toScreen(p[0], p[1]); c.fillStyle = '#ffd166'; c.fillRect(x - 3, y - 3, 6, 6); } }
    c.restore();
  }
  const rgb = (a) => 'rgb(' + a.map((v) => Math.round(v * 255)).join(',') + ')';
  function planPick(w, scale) {
    let best = null, bd = 12 / scale; for (const e of GEO.exposures) { if (!e.visible) continue; let d;
      if (e.kind === 'point') d = Math.hypot(w[0] - e.geometry[0], w[1] - e.geometry[1]) - OzoneLithos.recipe(e.preset, scaledSettings(e)).width * .5;
      else if (e.kind === 'line') d = OzoneLithos.nearestOnRings(w[0], w[1], e.geometry.slice(0, -1).map((p, i) => [p, e.geometry[i + 1]]))[0];
      else d = OzoneLithos.pointInRings(w[0], w[1], e.geometry) ? 0 : OzoneLithos.nearestOnRings(w[0], w[1], e.geometry)[0];
      if (d < bd) { bd = d; best = e.id; } } return best;
  }

  /* ---------------------------------------------------------------- export */
  function exportGLB(ids) {
    const list = GEO.exposures.filter((e) => (!ids || ids.includes(e.id)) && e.visible); if (!list.length) { say('No exposure to export'); return Promise.resolve(null); }
    const planned = []; for (const e of list) try { planned.push(...OzoneLithos.planFeature(toFeature(e), { sampleTerrain: trueH })); } catch (err) { say(err.message); }
    const hf = {}; for (const pe of planned) hf[pe.id] = heightWindow(pe); const ref = planned[0].origin, P = proj(), ll = P ? P.toLonLat(ref[0], ref[2]) : null;
    const geo = ll ? { lon: +ll[0].toFixed(8), lat: +ll[1].toFixed(8), elevation: +ref[1].toFixed(3), crs: 'local tangent plane at the anchor: X east, Y up, Z south, metres (WGS 84 / NAD83(CSRS) anchor, elevation CGVD2013 where the terrain is HRDEM)', terrain: S.source } : { note: 'The terrain is not georeferenced: positions are local metres', terrain: S.source };
    say('Making the .glb…'); return job({ action: 'glb', exposures: planned, heightfields: hf, referenceOrigin: ref, geo }, null, true).then((buf) => { if (window.OzUI) OzUI.download('ozone-geology.glb', new Blob([buf], { type: 'model/gltf-binary' })); return buf; }).catch((err) => say('Export failed: ' + err.message));
  }
  function exportRecipes() { const fc = toGeoJSON(GEO.exposures, proj(), { terrain: S.source, origin: S.origin, width: S.width, depth: S.depth }); if (window.OzUI) OzUI.download('ozone-geology.geojson', JSON.stringify(fc, null, 1), 'application/geo+json'); }
  async function importRecipes(file) { const fc = JSON.parse(await file.text()), list = fromGeoJSON(fc, proj()); if (!list.length) throw new Error('No geology features in that file'); change(() => { GEO.exposures = GEO.exposures.concat(list); }); say(list.length + ' exposure' + (list.length === 1 ? '' : 's') + ' added'); }
  function focus(id) {
    const e = GEO.exposures.find((x) => x.id === id); if (!e) return; const [x, z] = centroidOf(e), r = OzoneLithos.recipe(e.preset, scaledSettings(e)), span = e.kind === 'point' ? r.width * 3 : Math.max(30, ...vertices(e).map((p) => Math.hypot(p[0] - x, p[1] - z))) * 2.2;
    if (S.mode !== 'orbit' && typeof setMode === 'function') setMode('orbit'); S.orbit.x = clamp(x, -S.width * .48, S.width * .48); S.orbit.z = clamp(z, -S.depth * .48, S.depth * .48); S.orbit.y = heightAt(S.orbit.x, S.orbit.z) + r.height * .5; S.orbit.dist = clamp(span, 12, 2000);
  }

  /* ---------------------------------------------------------------- start */
  window.addEventListener('DOMContentLoaded', () => { if (window.PlanView) PlanView.overlay = planOverlay(PlanView.overlay); });
  window.addEventListener('ozone-project', (e) => { if (e.detail && e.detail.reason === 'open') load(); });
  setInterval(() => { if (!S.width) return; const k = terrainKey(); if (k !== GEO.key) { load(); return; } const t = terrainSig(); if (t !== GEO.tsig) { GEO.tsig = t; clearTimeout(terrainTick); terrainTick = setTimeout(() => { for (const rt of RT.values()) rt.sig = ''; sync(); }, 700); } }, 1000);
  window.drawGeology = draw;
  window.Geology = { state: GEO, model: API, runtime: RT, tier: TIER, add, update, remove, select: (id) => { GEO.sel = id; fire('select'); }, setTool, finish, cancel, undo, redo, canUndo: () => HIST.canUndo, canRedo: () => HIST.canRedo, focus, exportGLB, exportRecipes, importRecipes, obstacles, rockTop, pick, planDraw,
    regenerate: (id) => update(id, (e) => ({ settings: { ...e.settings, seed: Math.floor(Math.random() * 99999999) } })), setVisible: (on) => { GEO.visible = on; solidDirty(); if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; fire('change'); }, setBrush: (kind, b) => { GEO.brush[kind] = b; fire('tool'); }, brush, load,
    stateOf: (id) => { const rt = RT.get(id); return rt ? { state: rt.state, error: rt.error, prog: rt.prog, assets: rt.assets.length, triangles: rt.assets.reduce((t, a) => t + a.levels[0].triangles, 0) } : null } };
  if (S.width) load();
  return API;
});
