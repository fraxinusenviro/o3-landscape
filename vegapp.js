/* HRDEM World Explorer — Procedural Vegetation Engine integration.
 *
 * The engine itself (veg/) knows nothing about this renderer. This file is the adapter:
 *  - a TerrainSampler over the explorer's own height function and whatever layers this terrain has
 *    (hydrology WEI and channels, the DSM canopy height model, the demo stream) — and nothing it does not have;
 *  - prototype generation in a worker, uploaded as instanced GPU groups in the same pipeline and shader as the
 *    built-in forest (forestGroups, flagged `pv`), so shadows, wind, fog and LOD buckets come for free;
 *  - chunk streaming by camera distance, selection and editing on the ground, and the Plants tab.
 * It is loaded after app.js and reads its globals (S, gl, forestGroups, heightAt …).
 */
'use strict';
(function () {
  const VE = VegEngine, VT = VegTrees, VF = VegFerns, VC = VegCore, VEC = VegEcology;
  const QUALITY = { low: { proto: 0.5, lod: 0.6, variants: 2 }, medium: { proto: 1, lod: 1, variants: 3 }, high: { proto: 1.5, lod: 1.5, variants: 3 } };
  const SEASON_FERN_STAGE = { spring: 'fiddlehead', summer: 'mature', autumn: 'senescent' };
  const DEFAULT_SETTINGS = { on: false, community: 'demo', density: 1.5, seed: 2026, quality: 'medium', viewDistance: 360, nearLod: 45, wind: true, maxInstances: 60000, season: 'summer', suit: 1, useCanopy: true, composition: {}, regenRadius: 40, debugLod: false };
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } } };
  const V = {
    // Settings saved before the community defaults were raised (density 1 → 1.5, full detail 30 → 45 m) take the new defaults
    // where they still hold the old ones.
    settings: (() => { const o = JSON.parse(store.get('veg.settings') || '{}'); if (!o.rev) { if (o.density === 1) delete o.density; if (o.nearLod === 30) delete o.nearLod; } return Object.assign({}, DEFAULT_SETTINGS, o, { rev: 2 }); })(),
    engine: null, key: null, groups: new Map(), pending: new Set(), worker: null, wseq: 0, wcb: new Map(), queue: [],
    plants: [], lastPack: null, anchor: null, mode: null, selected: null,
    spec: { kind: 'tree', species: 'rspruce', stage: 'mature', form: 'forest', seed: 1, params: {}, plant: null, lod: 0 },
  };
  const saveSettings = () => store.set('veg.settings', JSON.stringify(V.settings));
  const q = () => QUALITY[V.settings.quality] || QUALITY.medium;
  const fernStage = () => SEASON_FERN_STAGE[V.settings.season] || 'mature';

  /* ------------------------------------------------------------ the site, from this terrain */
  function makeSampler() {
    const H = S.hydro, demo = S.source === 'demo', W = S.width / 2 * 0.985, D = S.depth / 2 * 0.985;
    const layers = {}, provenance = {};
    const chan = typeof CHAN !== 'undefined' && CHAN.field;
    if (chan) {
      layers.water = (x, z) => { const zn = chanZone(x, z); return zn === 1 || zn === 2 || (H && H.water[gridIndex(x, z)]) ? 1 : 0; }; provenance.water = 'watercourse channels (channel.js) and open water';
      layers.distWater = (x, z) => Math.max(0, Math.min(chanEdge(x, z), H ? fieldAt(H.chanDist, x, z) : 1e9)); provenance.distWater = 'distance from the cut channels\' active edge';
    }
    if (H) {
      layers.moisture = (x, z) => fieldAt(H.wet, x, z); provenance.moisture = 'Wetland Evidence Index (hydrology model on this DTM)';
      if (!chan) { layers.distWater = (x, z) => (H.water[gridIndex(x, z)] ? 0 : fieldAt(H.chanDist, x, z)); provenance.distWater = 'modelled channels and mapped water'; }
      if (!chan) { layers.water = (x, z) => (H.water[gridIndex(x, z)] ? 1 : 0); provenance.water = 'open water (hydrology model and mapped water)'; }
      if (H.dtw) { layers.dtw = (x, z) => fieldAt(H.dtw, x, z); provenance.dtw = 'depth to water (hydrology model)'; }
    } else if (demo && !chan) {
      layers.distWater = (x, z) => Math.max(0, Math.abs(z - riverZ(x)) - 3.6); provenance.distWater = 'synthetic demonstration stream (illustrative)';
      layers.water = (x, z) => (Math.abs(z - riverZ(x)) < 4.2 ? 1 : 0); provenance.water = 'synthetic demonstration stream (illustrative)';
    }
    // GIS land model (layers.js): the mapped stand under a point, by index into the stands handed to the engine.
    if (typeof landStandIndex === 'function' && LAYERS.land && LAYERS.useVeg) { layers.standIdx = (x, z) => landStandIndex(x, z); provenance.standIdx = 'NS forest inventory stands (species, crown closure, height, land class)'; }
    if (S.chm && V.settings.useCanopy) {
      // Where a biome has been painted (paint.js), the paint decides what stands there, not the LiDAR: no canopy constraint.
      const painted = typeof landAt === 'function' ? (x, z) => { const L = landAt(x, z); return !!(L && L.stand && L.stand.painted); } : () => false;
      layers.canopy = (x, z) => (painted(x, z) ? null : chmAt(x, z)); provenance.canopy = 'HRDEM DSM − DTM canopy height model (not under painted biomes)';
    }
    const sm = new VEC.TerrainSampler({
      bounds: { minX: -W, maxX: W, minZ: -D, maxZ: D }, height: (x, z) => rawHeightAt(x, z), layers, provenance,
      elevationSource: demo ? 'synthetic demonstration terrain (NOT surveyed)' : (S.sourceLabel || 'HRDEM DTM'),
    });
    sm.renderHeight = (x, z) => heightAt(x, z);
    return sm;
  }
  const terrainKey = () => `${S.source}|${S.origin.map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
  function engineConfig() {
    const st = V.settings;
    return {
      seed: st.seed, community: st.community, density: st.density, quality: q().proto, variants: q().variants, viewDistance: st.viewDistance, maxInstances: st.maxInstances,
      season: st.season, fernStage: fernStage(), suitabilityStrength: st.suit, composition: st.composition, useCanopy: st.useCanopy,
      excluded: S.source === 'demo' ? (x, z) => Math.abs(z - trailZ(x)) < 2.2 : (typeof landAt === 'function' && LAYERS.land && LAYERS.useVeg) ? (x, z) => { const L = landAt(x, z); return !!L && (L.road > 0.3 || L.hard > 0.3 || L.built > 0.3); } : null,
      stands: typeof LAYERS !== 'undefined' && LAYERS.land && LAYERS.useVeg ? LAYERS.land.stands : null,
      // Definitions saved to the Asset Library and marked for the distribution stand in for a share of their species (veg/engine.js variantOf).
      definitions: window.OzoneAssets && window.OzoneAssetsUI && OzoneAssets.variantsFor ? OzoneAssets.variantsFor(OzoneAssetsUI.definitions()) : null,
    };
  }
  // A definition saved, changed or deleted in the library: the plants in view are grown again from the definitions as they now stand.
  window.addEventListener('ozone-assets', () => { if (!V.engine) return; try { const cfg = engineConfig(); if (JSON.stringify(cfg.definitions || {}) === JSON.stringify(V.engine.cfg.definitions || {})) return; V.engine.configure(cfg); if (V.settings.on) refresh(true); } catch (e) { console.warn('[vegetation] definitions not applied: ' + (e.message || e)); } });
  function ensureEngine() {
    const key = terrainKey(), sampler = makeSampler();
    if (!V.engine || V.key !== key) {
      if (V.engine) V.engine.library.clear();
      V.engine = new VE.VegetationEngine({ sampler, config: engineConfig(), storage: localStorage, terrainKey: key, maxPrototypes: 140, onEvict: (e) => disposeGroup(e.key) });
      V.key = key; V.selected = null; V.layerSig = Object.keys(sampler.layers).sort().join(','); showInspector();
      return true;
    }
    const sig = Object.keys(sampler.layers).sort().join(',');
    V.engine.sampler = sampler;
    if (sig !== V.layerSig) V.engine.invalidate();
    V.layerSig = sig;
    V.engine.configure(engineConfig());
    return false;
  }

  /* ------------------------------------------------------------ prototypes → GPU groups */
  function material(species) { return VT.presetOf(species) ? VT.treeMaterial(species, V.settings.season) : VF.fernMaterial(species, V.settings.season); }
  function lodLimits(kind) { const s = q().lod, n = V.settings.nearLod; return kind === 'tree' ? [n * s, n * 4 * s, Infinity] : [12 * s, 30 * s, 72 * s]; }
  // The same render description the Forest uses for a species (app.js vegRenderSpec), with this panel's LOD distances.
  function spFor(desc, kind) {
    const sp = vegRenderSpec(desc.species, V.settings.season, { lod: lodLimits(kind), fade: kind === 'tree' ? 0 : 72 * q().lod, wind: V.settings.wind ? null : [0, 0, 0] });
    sp.girth = 0; sp.pv = true; return sp;
  }
  // Season and wind reach the Forest's trees and ferns too: they are the same species.
  function restyleForest() {
    for (const g of forestGroups) if (g.veg && !g.pv) { const r = vegRenderSpec(g.veg.species, V.settings.season, { lod: g.sp.lod, fade: g.sp.fade, wind: V.settings.wind ? null : [0, 0, 0] }); Object.assign(g.sp, { leaf: r.leaf, recolor: r.recolor, wind: r.wind, season: r.season }); }
  }
  function makeGroup(key, desc, plant) {
    if (V.groups.has(key)) return V.groups.get(key);
    const g = { name: 'pv:' + key, sp: spFor(desc, plant.kind), lods: plant.lods.map(createModelVAO), data: new Float32Array(0), n: 0, buckets: [], pv: true, key, desc, kind: plant.kind };
    forestGroups.push(g); V.groups.set(key, g); return g;
  }
  function disposeGroup(key) {
    const g = V.groups.get(key); if (!g) return;
    for (const m of g.lods) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); }
    const i = forestGroups.indexOf(g); if (i >= 0) forestGroups.splice(i, 1);
    V.groups.delete(key);
  }
  function restyleGroups() { for (const g of V.groups.values()) g.sp = spFor(g.desc, g.kind); restyleForest(); updateLOD(true); SHADOW.dirty = true; }

  // Prototype generation in a worker (falls back to the main thread, a prototype at a time, if workers are unavailable).
  function startWorker() {
    if (V.worker !== null) return;
    try {
      V.worker = new Worker('veg/worker.js');
      V.worker.onmessage = (e) => { const cb = V.wcb.get(e.data.id); V.wcb.delete(e.data.id); if (cb) cb(e.data); };
      V.worker.onerror = (e) => { console.warn('[veg] worker unavailable, generating on the main thread', e.message); V.worker = false; for (const [id, cb] of V.wcb) cb({ error: 'worker failed', retry: true }); V.wcb.clear(); };
    } catch (e) { V.worker = false; }
  }
  function requestPrototype(desc) {
    const key = VE.protoKey(desc);
    if (V.groups.has(key) || V.pending.has(key)) return;
    const lib = V.engine.library;
    if (lib.has(key)) { const e = lib.map.get(key); makeGroup(key, desc, e.plant); return; }
    V.pending.add(key);
    const done = (plant) => {
      V.pending.delete(key);
      if (!V.engine) return;
      lib.map.set(key, { key, desc, plant }); lib.evict(new Set(V.lastPack ? V.lastPack.keys() : []));
      makeGroup(key, desc, plant); applyPack(); setStatus();
    };
    startWorker();
    if (V.worker) { const id = ++V.wseq; V.wcb.set(id, (r) => { if (r.error) { V.pending.delete(key); if (r.retry) requestPrototype(desc); else console.warn('[veg] prototype failed', key, r.error); return; } done(r.plant); }); V.worker.postMessage({ id, desc }); }
    else { V.queue.push(() => { try { done(VE.buildPlant(desc)); } catch (e) { V.pending.delete(key); console.warn('[veg] prototype failed', key, e); } }); pumpQueue(); }
  }
  let pumping = false;
  function pumpQueue() { if (pumping) return; pumping = true; const step = () => { const f = V.queue.shift(); if (!f) { pumping = false; return; } f(); setTimeout(step, 0); }; setTimeout(step, 0); }

  /* ------------------------------------------------------------ placement → instances */
  function applyPack() {
    if (!V.lastPack) return;
    for (const g of V.groups.values()) { g.n = 0; g.data = new Float32Array(0); }
    for (const [key, pg] of V.lastPack) {
      const g = V.groups.get(key);
      if (!g) { requestPrototype(pg.desc); continue; }
      g.data = pg.data; g.n = pg.data.length / 8;
    }
    updateLOD(true); SHADOW.dirty = true;
  }
  // Where the plants are wanted: round the viewer — in the Orbit view, round the point looked at, which is what is on screen.
  function focus() { return S.mode === 'orbit' && S.orbit ? { x: S.orbit.x, z: S.orbit.z } : S.camera; }
  function refresh(full) {
    if (!V.engine) return;
    const c = focus(), cloud = S.canopy === 'cloud' && S.cloud;
    let res;
    if (V.settings.on && !cloud) res = V.engine.plantsNear(c.x, c.z, { viewDistance: V.settings.viewDistance, maxChunks: full ? Infinity : 10 });
    else res = { plants: V.engine.applyEdits([]), pending: 0 };
    V.plants = res.plants; V.pendingChunks = res.pending; V.anchor = [c.x, c.z];
    V.lastPack = V.engine.pack(V.plants);
    applyPack(); setStatus();
  }
  // Streaming: re-evaluate when the camera has moved most of a chunk, or while chunks are still waiting to be placed.
  setInterval(() => {
    if (!V.engine || !V.settings.on) return;
    const c = focus(), moved = !V.anchor || Math.hypot(c.x - V.anchor[0], c.z - V.anchor[1]) > V.engine.cfg.chunkSize * 0.75;
    if (moved || V.pendingChunks) refresh(false);
  }, 450);

  /* ------------------------------------------------------------ hooks called by app.js */
  window.VegApp = {
    replacesForest: () => !!V.settings.on && !(S.canopy === 'cloud' && S.cloud),
    communitiesOn: () => !!V.settings.on,
    /** Where the streamed plants end, for the terrain's far canopy (app.js): [x, z, from, to] in metres, or null when nothing is streamed. */
    farCanopy: () => (V.settings.on && V.engine && V.anchor && !(S.canopy === 'cloud' && S.cloud) && !S.bare ? [V.anchor[0], V.anchor[1], V.settings.viewDistance * 0.72, V.settings.viewDistance * 0.98] : null),
    sampler: () => makeSampler(), // the site as the ecology reads it — also used by the community forest (app.js)
    setCommunities(on, community) { V.settings.on = !!on; if (community) { V.settings.community = community; V.settings.composition = {}; } saveSettings(); if (community) syncLandscapeControls(); },
    reseed() { V.settings.seed = (V.settings.seed + 7919) % 1e6; saveSettings(); if ($v('vegLSeed')) $v('vegLSeed').value = V.settings.seed; },
    syncSource(eff) { const box = document.getElementById('vegCommunityBox'); if (box) box.hidden = eff !== 'communities'; if (typeof setStatus === 'function' && V.engine) setStatus(); },
    openStudio: (o) => openStudio(o), closeStudio: () => closeStudio(), isOpen: () => !studio.hidden, preset: () => presetOut(false), loadPreset: (j, def) => { presetIn(j); V.spec.defId = def ? def.id : null; V.spec.defName = def ? def.name : null; },
    afterForest() { ensureEngine(); refresh(true); },
    /** The terrain's edit store (veg/engine.js EditStore), for the Scene Designer's list of what is placed (sceneobjects.js). */
    edits() { if (!VE) return null; try { ensureEngine(); } catch (e) { return null; } return V.engine ? V.engine.edits : null; },
    /** The added plants changed from outside (the Scene Designer; a version brought back): read or draw them again. `reload` reads the store's own key first. */
    refreshEdits(reload) { if (!V.engine) return; if (reload) { V.engine.edits.data = { overrides: {}, added: [], regions: [], seq: 0 }; V.engine.edits.load(); V.engine.invalidate(); } afterEdit(); },
    invalidate() { if (!V.engine) return; ensureEngine(); V.engine.invalidate(); refresh(true); },
    tintFor(g, lod) { if (!V.settings.debugLod) return null; const c = [[1.5, 0.5, 0.45], [1.4, 1.25, 0.35], [0.45, 0.7, 1.5]][lod]; return [c, c]; },
    onCanvasClick(e) {
      if (!V.mode) return false;
      const locked = document.pointerLockElement === canvas, r = canvas.getBoundingClientRect();
      const g = groundAt(locked ? 0 : (e.clientX - r.left) / r.width * 2 - 1, locked ? 0 : 1 - (e.clientY - r.top) / r.height * 2);
      if (!g) { showToast('That point is off the terrain'); return true; }
      if (V.mode === 'place') placeSpecimen(g[0], g[1]);
      else if (V.mode === 'move' && V.selected) { V.engine.edit(V.selected, { x: g[0], z: g[1] }); setVegMode('select'); afterEdit(); showToast('Moved'); }
      else if (V.mode === 'select') { const p = V.engine.pick(V.plants, g[0], g[1], 4); V.selected = p; showInspector(); if (!p) showToast('No plant within 4 m of that point'); }
      return true;
    },
    state: V,
  };

  /* ------------------------------------------------------------ editing */
  function afterEdit() { const sel = V.selected && V.selected.id; refresh(true); if (sel) V.selected = V.plants.find((p) => p.id === sel) || null; showInspector(); }
  function setVegMode(m) {
    V.mode = V.mode === m ? null : m;
    if (V.mode) document.exitPointerLock?.();
    document.querySelectorAll('[data-veg-mode]').forEach((b) => b.classList.toggle('active', b.dataset.vegMode === V.mode));
    studio.querySelector('.veg-head-add').textContent = V.mode === 'place' ? 'STOP ADDING' : 'ADD TO TERRAIN';
    if (!studio.hidden) minimiseStudio(V.mode === 'place');
    if (V.mode === 'place') showToast('Click the ground to add the specimen · click the Plant Studio bar or the button again to stop');
    if (V.mode === 'select') showToast('Click a plant to inspect and edit it');
    if (V.mode === 'move') showToast('Click the ground where the plant should stand');
  }
  function specimenEntry(x, z) {
    const sp = V.spec, p = sp.plant;
    return { species: sp.species, stage: sp.stage, form: sp.kind === 'tree' && sp.form !== 'forest' ? sp.form : undefined, seed: sp.seed, params: Object.keys(sp.params).length ? JSON.parse(JSON.stringify(sp.params)) : undefined, x, z, height: p ? p.stats.heightM : 10, yaw: Math.random() * Math.PI * 2, c1: Math.random(), c2: Math.random(), lean: 0 };
  }
  function placeSpecimen(x, z) { ensureEngine(); V.engine.addPlant(specimenEntry(x, z)); refresh(true); showToast(`${VE.speciesName(V.spec.species)} added · ${V.engine.edits.count} edit${V.engine.edits.count === 1 ? '' : 's'} saved for this terrain`); }

  /* ------------------------------------------------------------ selection marker */
  const marker = document.createElement('div'); marker.className = 'veg-marker'; marker.hidden = true; document.body.appendChild(marker);
  (function track() {
    const p = V.selected;
    if (p && typeof getCameraView === 'function') {
      const v = getCameraView(), aspect = canvas.width / Math.max(1, canvas.height), P = projection(rad(70), aspect, 0.15, Math.max(2000, Math.max(S.width, S.depth) * 4));
      const w = [p.x, heightAt(p.x, p.z) + Math.min(2, p.height * 0.05), p.z, 1], m = (M, a) => [0, 1, 2, 3].map((r) => M[r] * a[0] + M[4 + r] * a[1] + M[8 + r] * a[2] + M[12 + r] * a[3]);
      const cl = m(P, m(v, w));
      if (cl[3] > 0.1) { const r = canvas.getBoundingClientRect(); marker.style.left = (r.left + (cl[0] / cl[3] * 0.5 + 0.5) * r.width) + 'px'; marker.style.top = (r.top + (0.5 - cl[1] / cl[3] * 0.5) * r.height) + 'px'; marker.hidden = false; }
      else marker.hidden = true;
    } else marker.hidden = true;
    requestAnimationFrame(track);
  })();

  /* ------------------------------------------------------------ downloads */
  function download(bytes, name, type) { const url = URL.createObjectURL(new Blob([bytes], { type })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); }
  const fileSafe = (s) => s.replace(/[^a-z0-9._-]+/gi, '-');
  function plantFor(p) { const e = V.engine.prototypeFor(p); return e.plant; }
  // The cards' texture for a .glb: the species' region of the foliage atlas, with the season's colour baked in (as the shader does).
  function atlasPNG(rect, mat) {
    const A = treeAtlas, x0 = Math.round(rect[0] * A.width), y0 = Math.round(rect[1] * A.height), w = Math.round((rect[2] - rect[0]) * A.width), h = Math.round((rect[3] - rect[1]) * A.height);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), d = im.data, rc = mat.recolor || [0, 0, 0, 0], lt = rc[0] * 0.3 + rc[1] * 0.59 + rc[2] * 0.11 + 1e-3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * A.width + x0 + x) * 4, o = (y * w + x) * 4; let r = A.pixels[i], g = A.pixels[i + 1], b = A.pixels[i + 2];
      if (rc[3] > 0) { const l = (r * 0.3 + g * 0.59 + b * 0.11) / lt; r += (rc[0] * l - r) * rc[3]; g += (rc[1] * l - g) * rc[3]; b += (rc[2] * l - b) * rc[3]; }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = A.pixels[i + 3];
    }
    ctx.putImageData(im, 0, 0);
    const bin = atob(cv.toDataURL('image/png').split(',')[1]), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  const glbOpts = { texture: atlasPNG };
  function exportSelectedGLB() {
    const p = V.selected; if (!p) return;
    const plant = plantFor(p), scaled = Object.assign({}, plant, { stats: Object.assign({}, plant.stats, { heightM: p.height }) });
    download(VegGLB.exportPlant(scaled, material(p.species), glbOpts), fileSafe(`${p.species}-${p.stage}-${p.id}.glb`), 'model/gltf-binary');
  }
  function exportAreaGLB(radius) {
    const p = V.selected, c = p ? [p.x, p.z] : (groundAt(0, 0) || [S.camera.x, S.camera.z]);
    const items = V.plants.filter((x) => Math.hypot(x.x - c[0], x.z - c[1]) <= radius).map((x) => ({ plant: plantFor(x), protoKey: VE.protoKey(V.engine.describe(x)), material: material(x.species), x: x.x, y: heightAt(x.x, x.z), z: x.z, yaw: x.yaw, height: x.height, id: x.id }));
    if (!items.length) { showToast('No plants within ' + radius + ' m'); return; }
    try { download(VegGLB.exportSelection(items, Object.assign({ centre: { x: c[0], z: c[1], origin: S.origin, source: S.source } }, glbOpts)), fileSafe(`vegetation-${items.length}-plants.glb`), 'model/gltf-binary'); showToast(`Exported ${items.length} plants within ${radius} m`); }
    catch (e) { showToast(e.message); }
  }

  /* ------------------------------------------------------------ the Vegetation tab and the Plant Studio */
  const sec = document.getElementById('vegSection');
  const H = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), '');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The tree species, grouped: the hand-tuned Acadian ones, then the registered ones by where they grow.
  const TREE_GROUPS = [['north-america', 'North America'], ['europe', 'Europe'], ['asia', 'Asia'], ['', 'Elsewhere']];
  function treeOptions(sel) {
    const all = allTrees(), groups = new Map([['Acadian forest', []], ...TREE_GROUPS.map((g) => [g[1], []])]);
    for (const [k, p] of Object.entries(all)) { const m = VT.speciesMeta ? VT.speciesMeta(k) : { builtin: true }, g = m.builtin ? 'Acadian forest' : (TREE_GROUPS.find((q) => q[0] && (' ' + m.regions + ' ').includes(' ' + q[0] + ' ')) || TREE_GROUPS[TREE_GROUPS.length - 1])[1]; groups.get(g).push([k, p]); }
    return [...groups].filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${esc(g)}">` + (g === 'Acadian forest' ? l : l.sort((a, b) => a[1].name.localeCompare(b[1].name))).map(([k, p]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(p.name)}</option>`).join('') + '</optgroup>').join('');
  }
  function optionList(obj, sel) { return Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v.name || v)}</option>`).join(''); }
  const stageNames = { sapling: 'Sapling', juvenile: 'Juvenile', mature: 'Mature', senescent: 'Senescent', fiddlehead: 'Fiddlehead (spring)' };

  // Community controls: shown when the Vegetation source is "Plant communities".
  document.getElementById('vegCommunityBox').innerHTML = H`
    <div class="veg-com">
    <div class="tab-sub">PLANT COMMUNITIES</div>
    <div class="select-row"><label for="vegCommunity">Community</label><select id="vegCommunity" style="max-width:175px"></select></div>
    <div class="hydro-stats veg-note" id="vegCommunityNote"></div>
    <div class="slider-label"><span>Density</span><output id="vegDensityValue"></output></div><input id="vegDensity" class="range" type="range" min="0.2" max="2.5" step="0.05" />
    <div class="slider-label"><span title="How strongly slope, aspect, terrain position and the available site layers shift species and density (0 = composition only)">Environmental suitability weighting</span><output id="vegSuitValue"></output></div><input id="vegSuit" class="range" type="range" min="0" max="2" step="0.05" />
    <details class="veg-details"><summary>Species composition</summary><div id="vegComposition"></div><button class="hstyle-button veg-wide" id="vegCompReset">RESET COMPOSITION</button></details>
    <div class="switch-row"><label for="vegCanopy" title="Where the HRDEM surface model is loaded, trees stand only where the canopy height model shows canopy, at its measured height">Use LiDAR canopy heights</label><input id="vegCanopy" type="checkbox" role="switch" /></div>
    <div class="select-row"><label for="vegLSeed">Landscape seed</label><span class="veg-seed"><input id="vegLSeed" type="number" min="0" step="1" /><button class="hstyle-button" id="vegLNewSeed" title="Regenerate everything with a new seed">↻</button></span></div>
    <div class="select-row"><label for="vegRegenR" title="Re-draw the vegetation within this distance of the view centre with a new seed; elsewhere stays as it is">Regenerate area</label><span class="veg-seed"><select id="vegRegenR"><option value="20">20 m</option><option value="40">40 m</option><option value="80">80 m</option><option value="150">150 m</option></select><button class="hstyle-button" id="vegRegen">GO</button></span></div>
    <details class="veg-details"><summary>Site inputs used</summary><div class="hydro-stats" id="vegInputs"></div></details>
    <div class="hydro-stats" id="vegLandStats"></div>
    </div>`;
  // Season, demonstration, editing and rendering: common to every source.
  document.getElementById('vegMoreBox').innerHTML = H`
    <div class="select-row" style="margin-top:12px"><label for="vegSeason" title="Leaf colour of every tree and fern, in the landscape and the Plant Studio">Season</label><select id="vegSeason"><option value="spring">Spring</option><option value="summer">Summer</option><option value="autumn">Autumn</option></select></div>
    <button class="outlined-button" id="vegDemo" title="Spruce–fir–yellow birch of all sizes over ostrich and New York fern, then stand among them"><span>✦</span> DEMONSTRATION SCENE</button>
    <details class="veg-details" id="vegEditDetails"><summary>Edit plants</summary>
      <div class="hstyle-row" style="grid-template-columns:1fr 1fr"><button class="hstyle-button" data-veg-mode="select" title="Click a plant in the landscape to inspect it">SELECT ON CLICK</button><button class="hstyle-button" id="vegClearEdits" title="Forget every edit made on this terrain">CLEAR EDITS</button></div>
      <div class="hydro-stats veg-note">Plant communities and plants added from the Plant Studio can be selected, resized, turned, moved, re-seeded, duplicated, deleted and exported. Edits are kept as parameters for this terrain.</div>
      <div id="vegInspector" class="veg-inspector" hidden></div>
      <div class="hydro-stats" id="vegEditStats"></div>
    </details>
    <details class="veg-details"><summary>Rendering and performance</summary>
      <div class="select-row"><label for="vegQuality" title="Geometry per prototype, level-of-detail distances and the number of variations kept (plant communities)">Detail quality</label><select id="vegQuality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div>
      <div class="slider-label"><span title="Plant communities are placed and streamed within this distance of the camera">Community view distance</span><output id="vegViewValue"></output></div><input id="vegView" class="range" type="range" min="80" max="900" step="10" />
      <div class="slider-label"><span title="Community trees closer than this are drawn with full geometry; mid detail to four times as far">Full-detail distance (trees)</span><output id="vegNearValue"></output></div><input id="vegNear" class="range" type="range" min="10" max="80" step="1" />
      <div class="select-row"><label for="vegMax">Maximum community plants</label><input id="vegMax" type="number" min="1000" max="200000" step="1000" class="veg-num" /></div>
      <div class="switch-row"><label for="vegWind" title="Trees and ferns sway in the wind (all sources)">Wind</label><input id="vegWind" type="checkbox" role="switch" /></div>
      <div class="switch-row"><label for="vegDebug" title="Tint community plants by level of detail: red near, yellow mid, blue far">Show level of detail</label><input id="vegDebug" type="checkbox" role="switch" /></div>
      <div class="hydro-stats" id="vegPerf"></div>
    </details>`;

  // The Plant Studio: a large, movable, resizable window over the scene for one plant at a time.
  const studio = document.createElement('div');
  studio.className = 'veg-studio panel'; studio.id = 'vegStudio'; studio.hidden = true; studio.setAttribute('role', 'dialog'); studio.setAttribute('aria-label', 'Plant Studio');
  studio.innerHTML = H`
    <div class="veg-studio-head" id="vegStudioHead"><span class="eyebrow">PLANT STUDIO</span><b id="vegStudioTitle"></b>
      <span class="veg-studio-tools"><button class="veg-head-seed" id="vegHeadSeed" title="New random seed: the next plants you add are a different tree of the same kind">↻ <span id="vegHeadSeedNo"></span></button><button class="veg-head-add" data-veg-mode="place" title="Click the ground to add this plant (repeat clicks add more); click again to stop">ADD TO TERRAIN</button><button class="veg-head-win" id="vegStudioView" title="Reset the view">⌂</button><button class="veg-head-win" id="vegStudioMax" title="Fill the window / restore">⤢</button><button id="vegStudioClose" title="Close (Esc)">✕</button></span></div>
    <div class="veg-studio-body">
      <div class="veg-studio-stage"><canvas id="vegPreview" class="veg-preview" aria-label="Specimen preview: drag to turn, wheel to zoom"></canvas>
        <div class="veg-turn" role="group" aria-label="Turntable"><button id="vegTurnOn" title="Turn the plant slowly">⟳ ROTATE</button><button id="vegTurnOff" class="active" title="Stop turning">❚❚ PAUSE</button></div>
        <div class="veg-lod" role="group" aria-label="Level of detail"><button data-veg-lod="0" class="active" title="Near: full geometry">NEAR</button><button data-veg-lod="1" title="Mid distance">MID</button><button data-veg-lod="2" title="Far">FAR</button></div>
        <div class="veg-studio-stats" id="vegSpecStats"></div></div>
      <div class="veg-studio-side">
        <div class="hstyle-row veg-kind"><button class="hstyle-button" data-veg-kind="tree">TREE</button><button class="hstyle-button" data-veg-kind="shrub">SHRUB</button><button class="hstyle-button" data-veg-kind="fern">FERN</button></div>
        <div class="select-row"><label for="vegSpecies">Species</label><select id="vegSpecies"></select></div>
        <div class="select-row"><label for="vegStage">Growth stage</label><select id="vegStage"></select></div>
        <div class="select-row" id="vegFormRow"><label for="vegForm" title="How the tree grew: in a stand, in the open, suppressed under others…">Growth form</label><select id="vegForm"></select></div>
        <div class="select-row"><label for="vegSeed" title="Identical parameters and seed always give an identical plant">Random seed</label><span class="veg-seed"><input id="vegSeed" type="number" min="0" step="1" /><button class="hstyle-button" id="vegNewSeed" title="New seed">↻</button></span></div>
        <div id="vegParams"></div>
        <div class="hstyle-row" style="grid-template-columns:1fr 1fr"><button class="hstyle-button" id="vegReset">RESET TO SPECIES</button><button class="hstyle-button" data-veg-mode="place" title="Click the ground to add this plant (repeat clicks add more)">ADD TO TERRAIN</button></div>
        <div class="hstyle-row" style="grid-template-columns:1fr 1fr 1fr"><button class="hstyle-button" id="vegGlb" title="Binary glTF of this plant: metres, Y up, origin at the base">EXPORT .GLB</button><button class="hstyle-button" id="vegJson" title="The parameters and seed as JSON">PRESET JSON</button><button class="hstyle-button" id="vegJsonIn" title="Load a preset JSON">LOAD JSON</button></div>
        <div class="hstyle-row" style="grid-template-columns:1fr"><button class="hstyle-button veg-save-lib" id="vegSaveLib" title="Keep this plant as a named definition in the Asset Library, to open and place again in any project">SAVE TO ASSET LIBRARY</button></div>
        <input type="file" id="vegJsonFile" accept=".json,application/json" hidden />
      </div>
    </div>`;
  document.getElementById('app').appendChild(studio);
  const $v = (id) => document.getElementById(id);

  /* ---- studio window: open, close, move, resize, maximise */
  let preview = null, studioMinimised = false;
  window.addEventListener('ozone-atlas', () => { if (preview) preview.setAtlas(treeAtlas); }); // the atlas was repainted with scanned leaves (app.js)
  function openStudio(o) {
    if (o && o.preset) { try { presetIn(o.preset); V.spec.defId = o.def ? o.def.id : null; V.spec.defName = o.def ? o.def.name : null; } catch (e) { showToast('That definition could not be opened: ' + e.message); } }
    studio.hidden = false; studio.classList.remove('veg-studio-min'); studioMinimised = false;
    if (!V.spec.plant) regenerateSpecimen(); else if (preview) preview.render();
    $v('vegStudioOpen').classList.add('active'); syncTurn();
  }
  function closeStudio() { window.dispatchEvent(new Event('ozone-vegstudio-close')); studio.hidden = true; if (V.mode === 'place') setVegMode('place'); syncTurn(); $v('vegStudioOpen').classList.remove('active'); }
  function minimiseStudio(on) { studioMinimised = on; studio.classList.toggle('veg-studio-min', on); syncTurn(); if (!on && preview) requestAnimationFrame(() => preview.render()); }
  /* Turntable: ROTATE turns the plant slowly until PAUSE. The choice is kept while the studio is closed or folded into its bar
   * (the turning itself stops then, as nothing is shown). */
  let turnWanted = false;
  function syncTurn() {
    if (preview) preview.setAutoTurn(turnWanted && !studio.hidden && !studioMinimised);
    $v('vegTurnOn').classList.toggle('active', turnWanted); $v('vegTurnOff').classList.toggle('active', !turnWanted);
  }
  $v('vegTurnOn').addEventListener('click', () => { turnWanted = true; syncTurn(); });
  $v('vegTurnOff').addEventListener('click', () => { turnWanted = false; syncTurn(); });
  $v('vegStudioOpen').addEventListener('click', () => (studio.hidden ? openStudio() : closeStudio()));
  $v('vegStudioClose').addEventListener('click', closeStudio);
  $v('vegStudioView').addEventListener('click', () => preview && preview.resetView());
  $v('vegStudioMax').addEventListener('click', () => { studio.classList.toggle('veg-studio-full'); studio.style.left = studio.style.top = studio.style.width = studio.style.height = ''; if (preview) requestAnimationFrame(() => preview.render()); });
  studio.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeStudio(); } });
  (function dragHead() {
    const head = $v('vegStudioHead'); let d = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (studioMinimised) { minimiseStudio(false); if (V.mode === 'place') setVegMode('place'); return; }
      const r = studio.getBoundingClientRect(); d = [e.clientX - r.left, e.clientY - r.top]; head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => { if (!d) return; studio.classList.remove('veg-studio-full'); studio.style.left = clamp(e.clientX - d[0], 0, innerWidth - 120) + 'px'; studio.style.top = clamp(e.clientY - d[1], 0, innerHeight - 40) + 'px'; });
    head.addEventListener('pointerup', () => { d = null; });
  })();
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (preview && !studio.hidden) preview.render(); }).observe($v('vegPreview'));

  /* ---- individual plant */
  const isShrub = () => V.spec.kind === 'tree' && !!VT.SHRUB_PRESETS[V.spec.species], woody = (id) => VT.presetOf(id), allTrees = () => (VT.allTrees ? VT.allTrees() : VT.TREE_PRESETS); // every tree species: the hand-tuned and the registered (veg/species-world.js)
  function presets() { return V.spec.kind !== 'tree' ? VF.FERN_PRESETS : V.spec.shrub ? VT.SHRUB_PRESETS : allTrees(); }
  function stages() { return V.spec.kind === 'tree' ? VT.STAGES : VF.FERN_STAGES; }
  function fillSpecimenSelectors() {
    V.spec.shrub = isShrub() || (V.spec.kind === 'tree' && !!V.spec.shrub && !allTrees()[V.spec.species]); document.querySelectorAll('[data-veg-kind]').forEach((b) => b.classList.toggle('active', b.dataset.vegKind === (V.spec.kind === 'tree' && V.spec.shrub ? 'shrub' : V.spec.kind)));
    $v('vegSpecies').innerHTML = V.spec.kind === 'tree' && !V.spec.shrub ? treeOptions(V.spec.species) : optionList(presets(), V.spec.species);
    $v('vegStage').innerHTML = stages().map((s) => `<option value="${s}"${s === V.spec.stage ? ' selected' : ''}>${stageNames[s]}</option>`).join('');
    $v('vegSeed').value = V.spec.seed; $v('vegHeadSeedNo').textContent = V.spec.seed;
    const tree = V.spec.kind === 'tree'; $v('vegFormRow').hidden = !tree;
    if (tree) { const fs = VT.formsFor(woody(V.spec.species).type); if (!fs.includes(V.spec.form)) V.spec.form = 'forest'; $v('vegForm').innerHTML = fs.map((f) => `<option value="${f}"${f === V.spec.form ? ' selected' : ''}>${esc(VT.GROWTH_FORMS[f].name)}</option>`).join(''); }
  }
  function schema() {
    if (V.spec.kind === 'fern') return VF.FERN_SCHEMA;
    const type = woody(V.spec.species).type;
    if (VT.schemaFor) return VT.schemaFor(V.spec.species); // by type, and a palm's own controls
    return VT.TREE_SCHEMA.filter((f) => !(f.conifer && type !== 'conifer') && !(f.broadleaf && type !== 'broadleaf'));
  }
  const fmt = (f, v) => (f.step >= 1 ? Math.round(v) : v < 0.1 ? v.toFixed(3) : v.toFixed(2)) + (f.unit ? ' ' + f.unit : '');
  function buildParamControls() {
    const P = V.spec.plant.params, groups = {};
    for (const f of schema()) (groups[f.group] = groups[f.group] || []).push(f);
    $v('vegParams').innerHTML = Object.entries(groups).map(([g, fs]) => `<details class="veg-details"${g === 'Trunk' || g === 'Fronds' ? ' open' : ''}><summary>${g}</summary>${fs.map((f) => {
      const v = VT.getPath(P, f.key); const val = typeof v === 'number' ? v : f.min;
      return `<div class="slider-label"><span>${f.label}</span><output data-veg-out="${f.key}">${fmt(f, val)}</output></div><input class="range" type="range" data-veg-param="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" />`;
    }).join('')}</details>`).join('');
    $v('vegParams').querySelectorAll('input[data-veg-param]').forEach((el) => { setRangeBackground(el); el.addEventListener('input', () => {
      const f = schema().find((x) => x.key === el.dataset.vegParam), v = Number(el.value);
      setRangeBackground(el); $v('vegParams').querySelector(`[data-veg-out="${f.key}"]`).textContent = fmt(f, v);
      VT.setPath(V.spec.params, f.key, v); regenerateSpecimen(false);
    }); });
  }
  let specTimer = null;
  function regenerateSpecimen(rebuildControls) {
    clearTimeout(specTimer);
    specTimer = setTimeout(() => {
      const t0 = performance.now(), sp = V.spec;
      try {
        sp.plant = sp.kind === 'tree' ? VT.generateTree(sp.species, { seed: sp.seed, stage: sp.stage, form: sp.form, params: sp.params, quality: Math.max(1, q().proto) }) : VF.generateFern(sp.species, { seed: sp.seed, stage: sp.stage, params: sp.params, quality: q().proto, season: V.settings.season });
      } catch (e) { showToast('Generation failed: ' + e.message); return; }
      const ms = performance.now() - t0, st = sp.plant.stats;
      if (!preview) { try { preview = new VegPreview($v('vegPreview'), { atlas: treeAtlas }); syncTurn(); } catch (e) { $v('vegSpecStats').textContent = 'Preview unavailable: ' + e.message; } }
      if (preview) { preview.setLod(sp.lod); preview.setPlant(sp.plant, material(sp.species)); }
      const P = sp.plant.params;
      $v('vegStudioTitle').textContent = `${P.name} · ${stageNames[P.stage] || P.stage}${sp.kind === 'tree' && P.form !== 'forest' ? ' · ' + VT.GROWTH_FORMS[P.form].name.toLowerCase() : ''}`;
      $v('vegSpecStats').innerHTML = `<b>${esc(P.name)}</b> <i>${esc(P.latin)}</i><br>` + (sp.kind === 'tree'
        ? `${st.heightM.toFixed(1)} m tall · DBH ${(st.dbhM * 100).toFixed(0)} cm · crown ${st.crownWidthM.toFixed(1)} m wide from ${st.crownBaseM.toFixed(1)} m · ${st.branches} branches · ${st.cards} foliage sprays${st.brokenTop ? ' · broken top' : ''}`
        : `${st.heightM.toFixed(2)} m tall · ${st.spreadM.toFixed(2)} m across · ${st.fronds} fronds · ${st.pinnaPairs} pinna pairs${st.fertile ? ' · fertile fronds' : ''}`)
        + `<br>Triangles near / mid / far: ${sp.plant.triangles.map((t) => Math.round(t).toLocaleString()).join(' / ')} · ${ms.toFixed(0)} ms`;
      if (rebuildControls !== false) buildParamControls();
    }, rebuildControls === false ? 120 : 0);
  }
  document.querySelectorAll('[data-veg-kind]').forEach((b) => b.addEventListener('click', () => { V.spec.shrub = b.dataset.vegKind === 'shrub'; V.spec.kind = V.spec.shrub ? 'tree' : b.dataset.vegKind; V.spec.species = Object.keys(presets())[0]; V.spec.stage = 'mature'; V.spec.params = {}; fillSpecimenSelectors(); regenerateSpecimen(); }));
  $v('vegSpecies').addEventListener('change', (e) => { V.spec.species = e.target.value; V.spec.params = {}; fillSpecimenSelectors(); regenerateSpecimen(); });
  $v('vegStage').addEventListener('change', (e) => { V.spec.stage = e.target.value; V.spec.params = {}; regenerateSpecimen(); });
  $v('vegForm').addEventListener('change', (e) => { V.spec.form = e.target.value; V.spec.params = {}; regenerateSpecimen(); });
  function setSeed(seed) { V.spec.seed = seed; $v('vegSeed').value = seed; $v('vegHeadSeedNo').textContent = seed; regenerateSpecimen(false); }
  $v('vegSeed').addEventListener('change', (e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0))));
  $v('vegNewSeed').addEventListener('click', () => setSeed(Math.floor(Math.random() * 1e6)));
  // In the folded bar while adding to the terrain: a new seed for the next plants, without opening the studio.
  $v('vegHeadSeed').addEventListener('click', () => { setSeed(Math.floor(Math.random() * 1e6)); showToast(`New seed ${V.spec.seed}: the next ${VE.speciesName(V.spec.species)} you add is a different tree`); });
  $v('vegReset').addEventListener('click', () => { V.spec.params = {}; regenerateSpecimen(); });
  document.querySelectorAll('[data-veg-lod]').forEach((b) => b.addEventListener('click', () => { V.spec.lod = +b.dataset.vegLod; document.querySelectorAll('[data-veg-lod]').forEach((x) => x.classList.toggle('active', x === b)); if (preview) preview.setLod(V.spec.lod); }));
  $v('vegGlb').addEventListener('click', () => { const p = V.spec.plant; if (!p) return; download(VegGLB.exportPlant(p, material(V.spec.species), glbOpts), fileSafe(`${V.spec.species}-${V.spec.stage}-seed${V.spec.seed}.glb`), 'model/gltf-binary'); });
  $v('vegJson').addEventListener('click', () => {
    const sp = V.spec, out = presetOut(true);
    download(JSON.stringify(out, null, 2), fileSafe(`${sp.species}-${sp.stage}-seed${sp.seed}.json`), 'application/json');
  });
  /** The plant in the studio as a definition: what is needed to grow it again (`full` adds every resolved parameter, for a file). */
  function presetOut(full) { const sp = V.spec, st = sp.plant && sp.plant.stats; return { generator: 'HRDEM Procedural Vegetation Engine', version: VC.ENGINE_VERSION, kind: sp.kind, species: sp.species, stage: sp.stage, form: sp.kind === 'tree' ? sp.form : undefined, seed: sp.seed, season: V.settings.season, overrides: JSON.parse(JSON.stringify(sp.params || {})), ...(full ? { resolved: sp.plant && sp.plant.params } : { triangles: sp.plant ? sp.plant.triangles.map(Math.round) : undefined, heightM: st ? +st.heightM.toFixed(2) : undefined }) }; }
  /** Put a definition (a preset file, or one kept in the Asset Library) in the studio. */
  function presetIn(j) { if (!j || !VE.kindOf(j.species)) throw new Error('unknown species ' + (j && j.species)); Object.assign(V.spec, { kind: VE.kindOf(j.species), species: j.species, stage: j.stage || 'mature', form: j.form || 'forest', seed: j.seed >>> 0, params: JSON.parse(JSON.stringify(j.overrides || {})) }); V.spec.shrub = isShrub(); fillSpecimenSelectors(); regenerateSpecimen(); }
  // SAVE TO LIBRARY: the definition is kept in the Asset Library (assetlib.js), to open again here or anywhere a plant is chosen.
  $v('vegSaveLib').addEventListener('click', () => { const A = window.OzoneAssetsUI; if (!A || !V.spec.plant) return; const P = V.spec.plant.params, was = V.spec.defName || `${P.name} · ${stageNames[P.stage] || P.stage}`, nm = prompt('Name this plant definition', was); if (!nm || !nm.trim()) return; V.spec.defName = nm.trim(); const d = A.saveDefinition({ name: V.spec.defName, latin: P.latin, lab: 'veglab', preset: presetOut(false) }, V.spec.defId); V.spec.defId = d.id; showToast(`“${d.name}” saved to the Asset Library`); });
  $v('vegJsonIn').addEventListener('click', () => $v('vegJsonFile').click());
  $v('vegJsonFile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      presetIn(j); showToast('Preset loaded: ' + VE.speciesName(j.species));
    } catch (err) { showToast('Preset not loaded: ' + err.message); }
  });

  /* ---- landscape */
  function compositionEditor() {
    const com = VEC.COMMUNITIES[V.settings.community];
    if (!com) { $v('vegComposition').innerHTML = '<div class="hydro-stats">The mosaic chooses a community for each place by its site; edit a single community to change its mix.</div>'; return; }
    const rows = [];
    for (const stratum of ['canopy', 'understorey', 'ground']) {
      rows.push(`<div class="veg-stratum">${stratum === 'ground' ? 'Ground layer' : stratum === 'canopy' ? 'Canopy' : 'Understorey'}</div>`);
      for (const [sp, base] of Object.entries(com[stratum].species)) {
        const mul = V.settings.composition?.[stratum]?.[sp] ?? 1;
        rows.push(`<div class="slider-label"><span>${esc(VE.speciesName(sp))} <small>${Math.round(base * 100)}%</small></span><output data-comp-out="${stratum}.${sp}">${Math.round(mul * 100)}%</output></div><input class="range" type="range" min="0" max="3" step="0.05" value="${mul}" data-comp="${stratum}.${sp}" />`);
      }
    }
    $v('vegComposition').innerHTML = rows.join('');
    $v('vegComposition').querySelectorAll('input[data-comp]').forEach((el) => { setRangeBackground(el); el.addEventListener('input', () => {
      const [stratum, sp] = el.dataset.comp.split('.'), v = Number(el.value); setRangeBackground(el);
      $v('vegComposition').querySelector(`[data-comp-out="${el.dataset.comp}"]`).textContent = Math.round(v * 100) + '%';
      V.settings.composition = JSON.parse(JSON.stringify(V.settings.composition || {}));
      (V.settings.composition[stratum] = V.settings.composition[stratum] || {})[sp] = v; landscapeChanged();
    }); });
  }
  let landTimer = null;
  function landscapeChanged(now) {
    saveSettings(); clearTimeout(landTimer);
    landTimer = setTimeout(() => { if (!V.engine) return; const before = V.settings.on; ensureEngine(); if (before) refresh(true); else refresh(true); }, now ? 0 : 220);
  }
  function syncLandscapeControls() {
    const st = V.settings;
    $v('vegCommunity').innerHTML = optionList(Object.assign({ mosaic: { name: 'Mosaic by site (automatic)' } }, VEC.COMMUNITIES), st.community);
    const com = VEC.COMMUNITIES[st.community];
    $v('vegCommunityNote').textContent = com ? com.description : 'Each place takes the community whose site preferences fit it best: spruce–fir, hardwood, hemlock, swamp, riparian or Acadian mixed. Simplified demonstration rules.';
    const r = (id, out, v, f) => { const el = $v(id); el.value = v; setRangeBackground(el); $v(out).textContent = f(v); };
    r('vegDensity', 'vegDensityValue', st.density, (v) => Math.round(v * 100) + '%');
    r('vegSuit', 'vegSuitValue', st.suit, (v) => v.toFixed(2) + '×');
    r('vegView', 'vegViewValue', st.viewDistance, (v) => v + ' m');
    r('vegNear', 'vegNearValue', st.nearLod, (v) => v + ' m');
    $v('vegCanopy').checked = st.useCanopy; $v('vegCanopy').disabled = !S.chm; $v('vegCanopy').parentElement.style.opacity = S.chm ? '1' : '.45';
    $v('vegLSeed').value = st.seed; $v('vegRegenR').value = String(st.regenRadius);
    $v('vegQuality').value = st.quality; $v('vegSeason').value = st.season; $v('vegMax').value = st.maxInstances; $v('vegWind').checked = st.wind; $v('vegDebug').checked = st.debugLod;
    compositionEditor();
  }
  $v('vegCommunity').addEventListener('change', (e) => { V.settings.community = e.target.value; V.settings.composition = {}; syncLandscapeControls(); landscapeChanged(true); });
  bindLive('vegDensity', 'vegDensityValue', (v) => Math.round(v * 100) + '%', (v) => { V.settings.density = v; landscapeChanged(); });
  bindLive('vegSuit', 'vegSuitValue', (v) => v.toFixed(2) + '×', (v) => { V.settings.suit = v; landscapeChanged(); });
  bindLive('vegView', 'vegViewValue', (v) => v + ' m', (v) => { V.settings.viewDistance = v; landscapeChanged(); });
  bindLive('vegNear', 'vegNearValue', (v) => v + ' m', (v) => { V.settings.nearLod = v; saveSettings(); restyleGroups(); });
  function bindLive(id, out, f, cb) { const el = $v(id); el.addEventListener('input', () => { setRangeBackground(el); $v(out).textContent = f(Number(el.value)); cb(Number(el.value)); }); }
  $v('vegCompReset').addEventListener('click', () => { V.settings.composition = {}; compositionEditor(); landscapeChanged(true); });
  $v('vegCanopy').addEventListener('change', (e) => { V.settings.useCanopy = e.target.checked; landscapeChanged(true); });
  $v('vegLSeed').addEventListener('change', (e) => { V.settings.seed = Math.max(0, Math.floor(Number(e.target.value) || 0)); landscapeChanged(true); });
  $v('vegLNewSeed').addEventListener('click', () => { V.settings.seed = Math.floor(Math.random() * 1e6); $v('vegLSeed').value = V.settings.seed; landscapeChanged(true); });
  $v('vegRegenR').addEventListener('change', (e) => { V.settings.regenRadius = +e.target.value; saveSettings(); });
  $v('vegRegen').addEventListener('click', () => {
    if (!V.engine) return; const c = groundAt(0, 0) || [S.camera.x, S.camera.z], R = V.settings.regenRadius;
    V.engine.regenerateRegion(c[0] - R, c[1] - R, c[0] + R, c[1] + R, Math.floor(Math.random() * 1e9)); refresh(true);
    showToast(`Vegetation regenerated within ${R} m of the view centre · saved with this terrain`);
  });
  $v('vegDemo').addEventListener('click', demoScene);
  $v('vegQuality').addEventListener('change', (e) => { V.settings.quality = e.target.value; saveSettings(); landscapeChanged(true); restyleGroups(); regenerateSpecimen(false); });
  $v('vegSeason').addEventListener('change', (e) => { V.settings.season = e.target.value; saveSettings(); restyleGroups(); landscapeChanged(true); regenerateSpecimen(false); if (window.onVegSeason) window.onVegSeason(); });
  $v('vegMax').addEventListener('change', (e) => { V.settings.maxInstances = clamp(Math.round(Number(e.target.value) || 60000), 1000, 200000); e.target.value = V.settings.maxInstances; landscapeChanged(true); });
  $v('vegWind').addEventListener('change', (e) => { V.settings.wind = e.target.checked; saveSettings(); restyleGroups(); });
  $v('vegDebug').addEventListener('change', (e) => { V.settings.debugLod = e.target.checked; saveSettings(); });
  document.querySelectorAll('[data-veg-mode]').forEach((b) => b.addEventListener('click', () => setVegMode(b.dataset.vegMode)));
  $v('vegClearEdits').addEventListener('click', () => { if (!V.engine) return; V.engine.edits.clear(); V.engine.invalidate(); V.selected = null; showInspector(); refresh(true); showToast('Edits cleared for this terrain'); });

  /* ---- inspector */
  function showInspector() {
    const el = $v('vegInspector'), p = V.selected;
    if (!p) { el.hidden = true; return; }
    el.hidden = false;
    const t = VE.kindOf(p.species) === 'tree';
    el.innerHTML = `<div class="veg-insp-head"><b>${esc(VE.speciesName(p.species))}</b> · ${stageNames[p.stage] || p.stage}${p.user ? ' · added by you' : p.edited ? ' · edited' : ''}</div>
      <div class="hydro-stats">${p.stratum === 'user' ? 'User plant' : 'Community: ' + esc((VEC.COMMUNITIES[p.community] || { name: p.community }).name) + ' · ' + p.stratum}<br>
      ${p.x >= 0 ? '+' : ''}${p.x.toFixed(1)}, ${p.z >= 0 ? '+' : ''}${p.z.toFixed(1)} m · ground ${heightAt(p.x, p.z).toFixed(1)} m${p.suit != null ? ' · site suitability ' + Math.round(p.suit * 100) + '%' : ''}<br>id ${esc(p.id)} · ${p.seed != null ? 'seed ' + p.seed : 'variant ' + p.variant}</div>
      <div class="slider-label"><span>Height</span><output id="vegInspHv">${p.height.toFixed(t ? 1 : 2)} m</output></div><input id="vegInspH" class="range" type="range" min="${t ? 0.5 : 0.08}" max="${t ? 40 : 2.5}" step="${t ? 0.1 : 0.01}" value="${p.height}" />
      <div class="slider-label"><span>Orientation</span><output id="vegInspYv">${Math.round(p.yaw * 180 / Math.PI)}°</output></div><input id="vegInspY" class="range" type="range" min="0" max="${(Math.PI * 2).toFixed(4)}" step="0.01" value="${p.yaw}" />
      <div class="hstyle-row" style="grid-template-columns:1fr 1fr 1fr"><button class="hstyle-button" data-veg-mode="move">MOVE</button><button class="hstyle-button" id="vegInspSeed" title="Regenerate this plant with a new seed">NEW SEED</button><button class="hstyle-button" id="vegInspDup">DUPLICATE</button></div>
      <div class="hstyle-row" style="grid-template-columns:1fr 1fr 1fr"><button class="hstyle-button" id="vegInspDel">DELETE</button><button class="hstyle-button" id="vegInspGlb" title="This plant as a .glb">EXPORT .GLB</button><button class="hstyle-button" id="vegInspArea" title="Every plant within 15 m of this one as one .glb">AREA .GLB</button></div>`;
    for (const [id, out, key, f] of [['vegInspH', 'vegInspHv', 'height', (v) => v.toFixed(t ? 1 : 2) + ' m'], ['vegInspY', 'vegInspYv', 'yaw', (v) => Math.round(v * 180 / Math.PI) + '°']]) {
      const el2 = $v(id); setRangeBackground(el2);
      el2.addEventListener('input', () => { setRangeBackground(el2); $v(out).textContent = f(Number(el2.value)); });
      el2.addEventListener('change', () => { V.engine.edit(p, { [key]: Number(el2.value) }); afterEdit(); });
    }
    el.querySelector('[data-veg-mode="move"]').addEventListener('click', () => setVegMode('move'));
    $v('vegInspSeed').addEventListener('click', () => { V.engine.edit(p, { seed: Math.floor(Math.random() * 1e6) }); afterEdit(); });
    $v('vegInspDup').addEventListener('click', () => { const id = V.engine.duplicate(p, 2.5 + p.height * 0.15, 0); refresh(true); V.selected = V.plants.find((x) => x.id === id) || null; showInspector(); });
    $v('vegInspDel').addEventListener('click', () => { V.engine.remove(p); V.selected = null; afterEdit(); showToast('Deleted · Clear edits brings it back'); });
    $v('vegInspGlb').addEventListener('click', exportSelectedGLB);
    $v('vegInspArea').addEventListener('click', () => exportAreaGLB(15));
  }

  /* ---- status */
  function setStatus() {
    if (!V.engine) return;
    const sum = V.engine.summary(V.plants), st = V.settings;
    const canopy = V.plants.filter((p) => p.kind === 'tree' && p.stratum !== 'understorey').length;
    if (st.on) {
      const trees = Object.entries(sum.bySpecies).filter(([k]) => VE.kindOf(k) === 'tree'), ferns = Object.entries(sum.bySpecies).filter(([k]) => VE.kindOf(k) === 'fern');
      const tt = trees.reduce((s, [, n]) => s + n, 0) || 1, ft = ferns.reduce((s, [, n]) => s + n, 0) || 1;
      $v('vegLandStats').innerHTML = `${sum.total.toLocaleString()} plants within ${st.viewDistance} m${V.pendingChunks ? ' (placing…)' : ''}<br>Trees: ${trees.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(VE.speciesName(k))} ${Math.round(n / tt * 100)}%`).join(' · ') || '—'}<br>Ferns: ${ferns.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(VE.speciesName(k))} ${Math.round(n / ft * 100)}%`).join(' · ') || '—'}`;
      $('treeCount').textContent = canopy.toLocaleString();
      const sp = $('speciesStats'); if (sp) sp.textContent = 'Plant communities: ' + (VEC.COMMUNITIES[st.community] || { name: 'mosaic by site' }).name;
    } else $v('vegLandStats').textContent = 'Plants added from the Plant Studio appear with any source.';
    $v('vegInputs').innerHTML = Object.entries(sum.inputs).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(v)}`).join('<br>') + '<br><i>Species–site rules are simplified demonstrations, not predictive habitat models.</i>';
    let tris = 0; for (const g of V.groups.values()) g.lods.forEach((m, i) => { tris += (m.vis || 0) * g.lods[i].vertexCount / 3; });
    $v('vegPerf').textContent = `${V.groups.size} prototypes on the GPU${V.pending.size ? ` (${V.pending.size} generating)` : ''} · ${Math.round(tris / 1e6 * 10) / 10} M triangles in view`;
    const n = V.engine.edits.count; $v('vegEditStats').textContent = n ? `${n} edit${n === 1 ? '' : 's'} saved for this terrain (this browser)` : '';
  }
  setInterval(() => { if (V.engine && document.querySelector('.control-section[data-tab="forest"]:not([hidden])')) setStatus(); }, 1500);

  /* ---- demonstration */
  function demoScene() {
    Object.assign(V.settings, { on: true, community: 'demo', density: 1, seed: 2026, composition: {}, season: 'summer' });
    saveSettings(); syncLandscapeControls(); if (S.canopy === 'cloud') S.canopy = S.chm ? 'chm' : 'procedural'; updateCanopyPanel(); buildForest();
    const fern = V.plants.filter((p) => p.species === 'ostrich').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    if (fern) { const a = 2.2; S.camera.x = fern.x + Math.cos(a) * 7; S.camera.z = fern.z + Math.sin(a) * 7; S.camera.yaw = Math.atan2(fern.x - S.camera.x, -(fern.z - S.camera.z)); S.camera.pitch = -0.12; }
    setMode('walk');
    updateCameraToGround();
    Object.assign(V.spec, { kind: 'tree', species: 'ybirch', stage: 'mature', seed: 7, params: {} }); fillSpecimenSelectors(); regenerateSpecimen();
    showToast(S.source === 'demo' ? 'Demonstration scene on the synthetic terrain (illustrative, not surveyed)' : 'Demonstration community on this HRDEM terrain');
  }

  // First paint: the studio's selectors, the community controls, and the source selector (which hides what does not apply).
  fillSpecimenSelectors(); syncLandscapeControls(); updateCanopyPanel(); restyleForest();
  window.addEventListener('resize', () => { if (preview && !studio.hidden) preview.render(); });
})();
