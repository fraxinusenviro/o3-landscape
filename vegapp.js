/* OZONE Landscape — Procedural Vegetation Engine integration.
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
    settings: (() => { const o = JSON.parse(store.get('veg.settings') || '{}'); if (!o.rev) { if (o.density === 1) delete o.density; if (o.nearLod === 30) delete o.nearLod; } return Object.assign({}, DEFAULT_SETTINGS, o, { rev: 2, debugLod: false }); })(), // (1.87: the level-of-detail tint is never brought back from a saved setting: it was, and a tree read red near, yellow mid and blue far as if it changed season)
    engine: null, key: null, groups: new Map(), pending: new Set(), worker: null, wseq: 0, wcb: new Map(), queue: [],
    plants: [], lastPack: null, anchor: null, mode: null, selected: null,
    spec: { kind: 'tree', species: 'rspruce', stage: 'mature', form: 'open', seed: 1, params: {}, mat: {}, plant: null, lod: 0 },
  };
  const saveSettings = () => { const o = Object.assign({}, V.settings); delete o.debugLod; store.set('veg.settings', JSON.stringify(o)); };
  const LOD_TINT = [[1.5, 0.5, 0.45], [1.4, 1.25, 0.35], [0.45, 0.7, 1.5], [1.45, 0.55, 1.5]]; // near, mid, far, hero
  /* While the level-of-detail tint is on, a chip over the view says so (and what each colour is), with a button to turn it off:
   * the tint reaches every placed tree, the Scene Editor's too, where the switch itself is out of sight. */
  function lodBadge() {
    let b = document.getElementById('vegLodBadge');
    if (!V.settings.debugLod) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement('div'); b.id = 'vegLodBadge'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:60;display:flex;gap:8px;align-items:center;padding:6px 10px;border-radius:8px;background:rgba(14,22,18,.88);color:#e8efe6;font:12px/1.3 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35)';
    const sw = (c, t) => `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c};margin:0 3px 0 6px"></span>${t}`;
    b.innerHTML = `<span>Level-of-detail colours:</span>${sw('#e0604f', 'near')}${sw('#d8c440', 'mid')}${sw('#5f8fe0', 'far')}${sw('#d85fe0', 'hero')}<button type="button" style="margin-left:8px;font:inherit;padding:2px 8px;border-radius:5px;border:1px solid #6b8a72;background:#24352b;color:inherit;cursor:pointer">Turn off</button>`;
    b.querySelector('button').addEventListener('click', () => { V.settings.debugLod = false; const e = $v('vegDebug'); if (e) e.checked = false; lodBadge(); });
    document.body.appendChild(b);
  }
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
  // nothing where a wetland is laid on this ground (wetlandscene.js)
  const inWetland = (f) => (window.OzoneWetland && OzoneWetland.settings() && OzoneWetland.settings().site ? (x, z) => window.wetlandClears(x, z) || !!(f && f(x, z)) : f);
  function engineConfig() {
    const st = V.settings;
    return {
      seed: st.seed, community: st.community, density: st.density, quality: q().proto, variants: q().variants, viewDistance: st.viewDistance, maxInstances: st.maxInstances,
      season: st.season, fernStage: fernStage(), suitabilityStrength: st.suit, composition: st.composition, useCanopy: st.useCanopy,
      excluded: inWetland(S.source === 'demo' ? (x, z) => Math.abs(z - trailZ(x)) < 2.2 : (typeof landAt === 'function' && LAYERS.land && LAYERS.useVeg) ? (x, z) => { const L = landAt(x, z); return !!L && (L.road > 0.3 || L.hard > 0.3 || L.built > 0.3); } : null),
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
    if (typeof releaseHero === 'function') releaseHero(g); // its hero model, if it had one (app.js HERO)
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
      // The plants added by hand go last, after the community's (herotrees.js: the nearest placed trees may be drawn at the hero level).
      let data = pg.data, nu = 0; const it = pg.items || [];
      for (const p of it) if (p.user) nu++;
      if (nu && nu < it.length) { data = new Float32Array(pg.data.length); let a = 0, b = (it.length - nu) * 8; it.forEach((p, i) => { data.set(pg.data.subarray(i * 8, i * 8 + 8), p.user ? b : a); if (p.user) b += 8; else a += 8; }); }
      g.data = data; g.n = data.length / 8; g.placedFrom = g.n - nu; g.placedData = data;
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
    /** The level-of-detail tint ("Show level of detail", a diagnostic): red near, yellow mid, blue far, magenta the hero model (app.js passes lod 3 for it); null when off. */
    tintFor(g, lod) { if (!V.settings.debugLod) return null; const c = LOD_TINT[lod] || LOD_TINT[0]; return [c, c]; },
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
    if (V.mode === 'place') showToast('Click the terrain to add the specimen · click the Plant Studio bar or the button again to stop');
    if (V.mode === 'select') showToast('Click a plant to inspect and edit it');
    if (V.mode === 'move') showToast('Click the terrain where the plant should stand');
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
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), d = im.data, rc0 = mat.recolor || [0, 0, 0, 0], tn = rc0[3] > 1.5 ? Math.floor(rc0[3]) / 100 : 1, rc = [rc0[0], rc0[1], rc0[2], rc0[3] > 1.5 ? rc0[3] % 1 : rc0[3]], lt = rc[0] * 0.3 + rc[1] * 0.59 + rc[2] * 0.11 + 1e-3; // (1.86: a tone above 1.5, as the shaders read it)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * A.width + x0 + x) * 4, o = (y * w + x) * 4; let r = A.pixels[i], g = A.pixels[i + 1], b = A.pixels[i + 2];
      if (rc[3] > 0) { const l = (r * 0.3 + g * 0.59 + b * 0.11) / lt; r += (rc[0] * l - r) * rc[3]; g += (rc[1] * l - g) * rc[3]; b += (rc[2] * l - b) * rc[3]; }
      d[o] = r * tn; d[o + 1] = g * tn; d[o + 2] = b * tn; d[o + 3] = A.pixels[i + 3];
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
    groups.set('Garden plants', Object.entries(window.VegGarden?.presets || {}));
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
      <div class="switch-row"><label for="vegDebug" title="Tint placed and community plants by level of detail: red near, yellow mid, blue far, magenta hero. Not kept between visits">Show level of detail</label><input id="vegDebug" type="checkbox" role="switch" /></div>
      <div class="hydro-stats" id="vegPerf"></div>
    </details>`;

  /* The Plant Studio — in a project, a movable window over the scene for one plant at a time; from Home, the Vegetation Lab, the
   * same window filling the page (assetlib.js openLab). It is a workbench of three panes (veglab.css; the parts that need no page are
   * veglab.js): the species to choose from, the plant, and the Inspector, over a status bar. */
  const VL = window.OzoneVegLab, IC = VL.ICONS, AUI = () => window.OzoneAssetsUI || null;
  const studio = document.createElement('div');
  studio.className = 'veg-studio panel ozv'; studio.id = 'vegStudio'; studio.hidden = true; studio.setAttribute('role', 'dialog'); studio.setAttribute('aria-label', 'Plant Studio');
  studio.innerHTML = H`
    <div class="veg-studio-head" id="vegStudioHead">
      <button class="ozv-ib ozv-head-lib" id="vegLibToggle" title="Show or hide the asset library" aria-pressed="true">${IC.panelLeft}</button>
      <span class="eyebrow">PLANT STUDIO</span><b id="vegStudioTitle"></b>
      <span class="veg-studio-tools"><button class="veg-head-seed" id="vegHeadSeed" title="New random seed: the next plants you add are a different tree of the same kind">${IC.shuffle}<span id="vegHeadSeedNo"></span></button><button class="veg-head-add" data-veg-mode="place" title="Click the ground to add this plant (repeat clicks add more); click again to stop">ADD TO TERRAIN</button><button class="veg-head-win" id="vegInspToggle" title="Show or hide the Inspector" aria-pressed="true">${IC.panelRight}</button><button class="veg-head-win" id="vegStudioView" title="Reset the view">${IC.reset}</button><button class="veg-head-win" id="vegStudioMax" title="Fill the window / restore">${IC.expand}</button><button id="vegStudioClose" title="Close (Esc)">${IC.close}</button></span></div>
    <div class="veg-studio-body ozv-body">
      <aside class="ozv-lib" id="vegLib" aria-label="Asset library">
        <div class="ozv-pane-head"><b>Asset library</b><span class="ozv-count" id="vegLibCount"></span><button class="ozv-ib" id="vegLibClose" title="Hide the asset library">${IC.panelLeft}</button></div>
        <div class="ozv-lib-tools">
          <div class="ozv-search-row"><label class="ozv-search">${IC.search}<input id="vegLibSearch" type="search" placeholder="Search names or tags…" aria-label="Search the asset library by name, Latin name or tag" autocomplete="off" /></label><button class="ozv-ib ozv-sq" id="vegLibFilterBtn" title="Show or hide the filters" aria-pressed="true">${IC.filter}</button></div>
          <div class="ozv-filters" id="vegLibFilters">
            <label><span>Asset type</span><select id="vegLibType"></select></label>
            <label><span>Category</span><select id="vegLibCat"></select></label>
            <label><span>Region</span><select id="vegLibRegion"></select></label>
            <label><span>Habitat</span><select id="vegLibHabitat"></select></label>
            <label class="ozv-wide"><span>Sort</span><span class="ozv-sortrow"><select id="vegLibSort"></select><button class="ozv-ib ozv-sq" id="vegLibFav" title="Show only favourites" aria-pressed="false">${IC.star}</button></span></label>
          </div>
          <div class="ozv-seg ozv-views" role="radiogroup" aria-label="How the list is shown" id="vegLibView"><button data-view="grid" role="radio">${IC.grid}<span>Grid</span></button><button data-view="list" role="radio">${IC.list}<span>List</span></button><button data-view="details" role="radio">${IC.details}<span>Details</span></button></div>
        </div>
        <div class="ozv-lib-list" id="vegLibList" role="list" aria-label="Species"></div>
      </aside>
      <div class="veg-studio-stage ozv-stage"><canvas id="vegPreview" class="veg-preview" aria-label="Specimen preview: drag to turn, wheel or pinch to zoom, Shift-drag or two fingers to slide, double-click to frame"></canvas>
        <div class="ozv-viewbar">
          <div class="veg-lod ozv-seg" role="group" aria-label="Level of detail"><button data-veg-lod="auto" title="Auto: the level the landscape would draw at this distance">AUTO</button><button data-veg-lod="hero" title="Hero: every leaf and shoot, for close looks and thumbnails">HERO</button><button data-veg-lod="0" title="Near: full geometry">NEAR</button><button data-veg-lod="1" title="Mid distance">MID</button><button data-veg-lod="2" title="Far">FAR</button></div>
          <label class="ozv-pill" title="How the plant is drawn">${IC.cube}<select id="vegViewMode" aria-label="How the plant is drawn"><option value="0">Shaded</option><option value="1">Wood only</option><option value="2">Clay</option></select></label>
        </div>
        <div class="ozv-gizmo" id="vegGizmo" role="button" tabindex="0" title="Orientation · click an axis to look along it, the middle to reset the view" aria-label="Orientation: reset the view"></div>
        <div class="ozv-hint" id="vegHint" hidden></div>
        <div class="ozv-toolbar" role="toolbar" aria-label="Viewport">
          <button id="vegFrame" title="Frame the plant">${IC.frame}</button><i></i>
          <button id="vegGridBtn" title="Ground grid: 1 m squares, heavier every 5 m" aria-pressed="true">${IC.floor}</button>
          <button id="vegFigureBtn" title="A 1.8 m figure, for scale" aria-pressed="false">${IC.figure}</button>
          <button id="vegLightBtn" title="Light: midday · click for morning, evening, overcast">${IC.sun}</button>
          <button id="vegWindBtn" title="Sway in the wind" aria-pressed="false">${IC.wind}</button><i></i>
          <span class="veg-turn" role="group" aria-label="Turntable"><button id="vegTurnOn" title="Turn the plant slowly">${IC.rotate}</button><button id="vegTurnOff" class="active" title="Stop turning">${IC.pause}</button></span>
        </div></div>
      <div class="veg-studio-side ozv-insp" id="vegInsp">
        <div class="ozv-pane-head"><b>Inspector</b><button class="ozv-ib" id="vegInspClose" title="Hide the Inspector">${IC.panelRight}</button></div>
        <div class="ozv-insp-scroll">
          <div class="ozv-title"><div><h3 id="vegName"></h3><i id="vegLatin"></i></div><button class="ozv-ib ozv-sq" id="vegFavBtn" title="Add to favourites" aria-pressed="false">${IC.star}</button></div>
          <div class="ozv-chips" id="vegChips"></div>
          <div class="veg-studio-stats ozv-dims" id="vegSpecStats"></div>
          <div class="ozv-pick"><div class="hstyle-row veg-kind"><button class="hstyle-button" data-veg-kind="tree">TREE</button><button class="hstyle-button" data-veg-kind="shrub">SHRUB</button><button class="hstyle-button" data-veg-kind="fern">FERN</button></div>
            <div class="select-row"><label for="vegSpecies">Species</label><select id="vegSpecies"></select></div></div>
          <div class="ozv-tabs" role="tablist" id="vegTabs"><button role="tab" data-tab="shape">Shape</button><button role="tab" data-tab="material">Material</button><button role="tab" data-tab="scene">Scene</button><button role="tab" data-tab="lods">LODs</button></div>
          <section class="ozv-pane" data-pane="shape">
            <div class="ozv-seedrow"><label class="ozv-seed veg-seed" title="Identical parameters and seed always give an identical plant">${IC.hash}<input id="vegSeed" type="number" min="0" step="1" aria-label="Random seed" /></label><button class="ozv-btn tint" id="vegNewSeed" title="A new random seed: a different plant of the same kind">${IC.shuffle}<span>Randomise</span></button></div>
            <div class="select-row"><label for="vegStage">Growth stage</label><select id="vegStage"></select></div>
            <div class="select-row" id="vegFormRow"><label for="vegForm" title="How the tree grew: in a stand, in the open, suppressed under others…">Growth form</label><select id="vegForm"></select></div>
            <div class="ozv-sec"><span>Structure</span><button id="vegExpandAll">Expand all</button></div>
            <div id="vegParams"></div>
            <button class="ozv-btn ghost wide" id="vegReset" title="Every control back to the species’ own value">${IC.reset}<span>Reset to preset</span></button>
          </section>
          <section class="ozv-pane" data-pane="material" hidden><div id="vegMaterial"></div></section>
          <section class="ozv-pane" data-pane="scene" hidden>
            <p class="ozv-note ozv-in-project">Click the ground in the project to plant this specimen. Each click plants another; a new seed between clicks gives a different plant of the same kind. What is planted is kept with the terrain as parameters.</p>
            <button class="ozv-btn primary wide ozv-in-project" data-veg-mode="place" title="Click the ground to add this plant (repeat clicks add more)">${IC.pin}<span>Add to terrain</span></button>
            <button class="ozv-btn ghost wide ozv-in-project" id="vegSceneSelect" title="Close this window and click a plant on the terrain to resize, turn, move, re-seed, duplicate or delete it">${IC.cursor}<span>Select placed plants</span></button>
            <p class="ozv-note ozv-in-lab">The Lab has no terrain behind it. To plant this specimen it is kept as a definition in the Asset Library and taken into Studio, where each click on the ground places it.</p>
            <button class="ozv-btn primary wide ozv-in-lab" id="vegPlaceStudio">${IC.pin}<span>Place in Studio</span></button>
            <div class="ozv-sec"><span>What is placed</span></div>
            <div class="ozv-kv" id="vegSceneFacts"></div>
          </section>
          <section class="ozv-pane" data-pane="lods" hidden><div id="vegLods"></div></section>
        </div>
        <div class="ozv-actions">
          <button class="ozv-btn primary veg-save-lib" id="vegSaveLib" title="Keep this plant as a named definition in the Asset Library, to open and place again in any project">${IC.save}<span>Save to library</span></button>
          <button class="ozv-btn" id="vegGlb" title="Export .glb: binary glTF of this plant, in metres, Y up, origin at the base">${IC.download}<span>GLB</span></button>
          <button class="ozv-btn" id="vegJson" title="Preset JSON: the parameters and seed as a file">${IC.code}<span>JSON</span></button>
          <button class="ozv-btn" id="vegJsonIn" title="Load a preset JSON">${IC.upload}<span>Load</span></button>
          <input type="file" id="vegJsonFile" accept=".json,application/json" hidden />
        </div>
      </div>
      <footer class="ozv-status" id="vegStatus" aria-live="off"></footer>
    </div>`;
  document.getElementById('app').appendChild(studio);
  const $v = (id) => document.getElementById(id);
  /* What the workbench remembers between visits (this browser): how the panes are laid out and how the library is listed. */
  const LAB = Object.assign({ lib: true, insp: true, filters: true, view: 'grid', sort: 'library', tab: 'shape', open: [], lod: 'hero', grid: true, figure: false, wind: false, light: 0, mode: 0 }, (() => { try { return JSON.parse(store.get('veg.lab') || '{}'); } catch (e) { return {}; } })());
  const keepLab = () => store.set('veg.lab', JSON.stringify(LAB));
  const LF = { q: '', type: '', cat: '', region: '', habitat: '', onlyFavourites: false }; // the library pane's filters (for the visit)
  const STYLE = { id: 'realism', custom: {} }; // the viewport's render style and the user's own palettes over it
  let narrow = false, drawer = false, buildMs = 0;

  /* ---- studio window: open, close, move, resize, maximise */
  let preview = null, studioMinimised = false;
  window.addEventListener('ozone-atlas', () => { if (preview) preview.setAtlas(treeAtlas); }); // the atlas was repainted with scanned leaves (app.js)
  function openStudio(o) {
    if (o && o.preset) { try { presetIn(o.preset); V.spec.defId = o.def ? o.def.id : null; V.spec.defName = o.def ? o.def.name : null; } catch (e) { showToast('That definition could not be opened: ' + e.message); } }
    studio.hidden = false; studio.classList.remove('veg-studio-min'); studioMinimised = false;
    if (!V.spec.plant) regenerateSpecimen(); else if (preview) { if (preview.lost) revivePreview(); else preview.render(); } // its context may have gone while the Lab was shut
    $v('vegStudioOpen').classList.add('active'); syncTurn(); syncLayout(); openLibrary();
  }
  function closeStudio() { window.dispatchEvent(new Event('ozone-vegstudio-close')); studio.hidden = true; if (V.mode === 'place') setVegMode('place'); syncTurn(); $v('vegStudioOpen').classList.remove('active'); closeLibrary(); }
  function minimiseStudio(on) { studioMinimised = on; studio.classList.toggle('veg-studio-min', on); syncTurn(); if (!on && preview) requestAnimationFrame(() => preview.render()); }
  /* Turntable: ROTATE turns the plant slowly until PAUSE. The choice is kept while the studio is closed or folded into its bar
   * (the turning itself stops then, as nothing is shown). The wind's sway stops and starts with it. */
  let turnWanted = false;
  function syncTurn() {
    const shown = !studio.hidden && !studioMinimised;
    if (preview) { preview.setAutoTurn(turnWanted && shown); if (preview.view.wind !== (LAB.wind && shown)) preview.setView({ wind: LAB.wind && shown }); }
    $v('vegTurnOn').classList.toggle('active', turnWanted); $v('vegTurnOff').classList.toggle('active', !turnWanted);
  }
  $v('vegTurnOn').addEventListener('click', () => { turnWanted = true; syncTurn(); });
  $v('vegTurnOff').addEventListener('click', () => { turnWanted = false; syncTurn(); });
  $v('vegStudioOpen').addEventListener('click', () => (studio.hidden ? openStudio() : closeStudio()));
  $v('vegStudioClose').addEventListener('click', closeStudio);
  $v('vegStudioView').addEventListener('click', () => preview && preview.resetView());
  $v('vegStudioMax').addEventListener('click', () => { studio.classList.toggle('veg-studio-full'); studio.style.left = studio.style.top = studio.style.width = studio.style.height = ''; if (preview) requestAnimationFrame(() => preview.render()); });
  studio.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (e.target.id === 'vegLibSearch' && e.target.value) { e.target.value = ''; LF.q = ''; renderLibrary(); return; } if (narrow && drawer) { setDrawer(false); return; } closeStudio(); });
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
  let previewRO = null; // re-pointed at a new canvas when the viewport is made again (revivePreview)
  if (typeof ResizeObserver === 'function') { previewRO = new ResizeObserver(() => { if (preview && !studio.hidden) preview.render(); }); previewRO.observe($v('vegPreview')); new ResizeObserver(() => syncLayout()).observe(studio); }

  /* ---- the panes: the library on the left and the Inspector on the right fold away; a narrow window (a phone) stacks the plant over
   * the Inspector and brings the library in as a drawer over them. */
  function syncLayout() {
    if (studio.hidden) return; const w = studio.clientWidth; if (!w) return; const was = narrow; narrow = w < 720; if (narrow && !was) drawer = false;
    studio.classList.toggle('ozv-narrow', narrow); studio.classList.toggle('ozv-mid', !narrow && w < 1080);
    const lib = narrow ? drawer : LAB.lib;
    studio.classList.toggle('ozv-nolib', !lib); studio.classList.toggle('ozv-noinsp', !narrow && !LAB.insp);
    $v('vegLibToggle').setAttribute('aria-pressed', String(lib)); $v('vegInspToggle').setAttribute('aria-pressed', String(narrow || LAB.insp));
  }
  function setDrawer(on) { drawer = on; syncLayout(); }
  const toggleLib = () => { if (narrow) setDrawer(!drawer); else { LAB.lib = !LAB.lib; keepLab(); syncLayout(); } };
  studio.querySelector('.ozv-body').addEventListener('click', (e) => { if (narrow && drawer && e.target === e.currentTarget) setDrawer(false); }); // the dimmed page beside the drawer
  $v('vegLibToggle').addEventListener('click', toggleLib); $v('vegLibClose').addEventListener('click', toggleLib);
  for (const id of ['vegInspToggle', 'vegInspClose']) $v(id).addEventListener('click', () => { LAB.insp = !LAB.insp; keepLab(); syncLayout(); });

  /* ---- the library pane: every species the engine grows and every definition saved, to search, filter and choose from. The list and
   * its pictures are the Asset Library's own (assetlib.js: one catalogue, one cache of thumbnails, one queue that draws them). */
  let libAll = [], libOn = false, thumbsOn = false, libTimer = 0, favs = new Set();
  const metaOf = (id) => { const p = woody(id); if (!p) return null; const m = (VT.speciesMeta && VT.speciesMeta(id)) || {}; return { type: p.type, group: p.group, shrub: !!VT.SHRUB_PRESETS[id], palm: !!p.palm, regions: m.regions, habitats: m.habitats, traits: m.traits, heightM: m.fallbackH || 0 }; };
  const currentId = () => (V.spec.defId ? 'def:' + V.spec.defId : (V.spec.kind === 'fern' ? 'fern:' : VT.SHRUB_PRESETS[V.spec.species] ? 'shrub:' : 'tree:') + V.spec.species);
  const currentEntry = () => libAll.find((e) => e.id === currentId()) || libAll.find((e) => !e.mine && e.species === V.spec.species) || null;
  async function loadLibrary(local) {
    const A = AUI(); let entries;
    if (A && !local) { entries = await A.entries(); favs = A.favourites(); }
    else { entries = window.OzoneAssets ? OzoneAssets.catalogue({ trees: allTrees(), speciesMeta: VT.speciesMeta, shrubs: VT.SHRUB_PRESETS, gardens: window.VegGarden?.presets, ferns: VF.FERN_PRESETS, definitions: A ? A.definitions() : [] }) : []; if (A) favs = A.favourites(); }
    libAll = VL.labEntries(entries, metaOf);
    const fc = VL.facets(libAll), opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`;
    if (LF.region && !fc.regions.some((r) => r[0] === LF.region)) LF.region = ''; if (LF.habitat && !fc.habitats.some((r) => r[0] === LF.habitat)) LF.habitat = '';
    const nKind = { '': libAll.length, tree: (fc.kinds.tree || 0) + (fc.kinds.palm || 0), shrub: fc.kinds.shrub || 0, fern: fc.kinds.fern || 0, palm: fc.kinds.palm || 0, garden: fc.kinds.garden || 0, definition: fc.mine };
    $v('vegLibType').innerHTML = VL.TYPE_FILTERS.filter(([k]) => !k || nKind[k]).map(([k, t]) => opt(k, k ? `${t} (${nKind[k]})` : t, LF.type)).join('');
    $v('vegLibCat').innerHTML = opt('', 'All categories', LF.cat) + fc.cats.map(([k, n]) => opt(k, `${VL.CAT_NAMES[k] || VL.title(k)} (${n})`, LF.cat)).join('');
    $v('vegLibRegion').innerHTML = opt('', 'All regions', LF.region) + fc.regions.map(([k, n]) => opt(k, `${VL.title(k)} (${n})`, LF.region)).join('');
    $v('vegLibHabitat').innerHTML = opt('', 'All habitats', LF.habitat) + fc.habitats.map(([k, n]) => opt(k, `${VL.title(k)} (${n})`, LF.habitat)).join('');
    $v('vegLibSort').innerHTML = VL.SORTS.map(([k, t]) => opt(k, t, LAB.sort)).join('');
  }
  async function openLibrary() {
    if (libOn) { syncSelection(); return; } libOn = true; const A = AUI();
    if (!libAll.length) { try { await loadLibrary(true); renderLibrary(); showHeader(); } catch (e) { /* the full list follows */ } } // the species at once, from what the page holds; the definitions and the pictures as they are read
    try { if (A) { await A.thumbs.begin(() => { if (libOn && !studio.hidden) renderLibrary(); }); thumbsOn = libOn; } if (libOn) await loadLibrary(); } catch (e) { console.warn('[veglab] the library pane could not be filled: ' + (e.message || e)); }
    if (!libOn) return; renderLibrary(); showHeader();
  }
  function closeLibrary() { if (!libOn) return; libOn = false; clearTimeout(libTimer); $v('vegLibList').replaceChildren(); const A = AUI(); thumbsOn = false; if (A) A.thumbs.end(); }
  window.addEventListener('ozone-assets', () => { if (libOn && !studio.hidden) loadLibrary().then(() => { renderLibrary(); showHeader(); }).catch(() => { /* the list stays as it was */ }); });
  function libCard(e) {
    const d = document.createElement('div'), view = LAB.view, fav = favs.has(e.id), ch = view === 'details' ? VL.chips(e, 3) : null;
    d.className = 'ozv-card'; d.dataset.id = e.id; d.setAttribute('role', 'listitem');
    d.innerHTML = `<button type="button" class="ozv-card-main" title="${esc(e.name + (e.latin ? ' · ' + e.latin : ''))}"><span class="ozv-card-pic"><span class="ozv-card-glyph">${IC[e.kind === 'fern' ? 'leaf' : 'crown']}</span><img alt="" hidden decoding="async" /></span>`
      + `<span class="ozv-card-text"><b>${esc(e.name)}</b>${view !== 'grid' && e.latin ? `<i>${esc(e.latin)}</i>` : ''}${ch ? `<span class="ozv-chips">${ch.shown.map((t) => `<span class="ozv-chip">${esc(t)}</span>`).join('')}${ch.more ? `<span class="ozv-chip more">+${ch.more}</span>` : ''}</span>` : ''}</span>`
      + `${view !== 'grid' && e.heightM ? `<span class="ozv-card-h">${e.heightM >= 10 ? Math.round(e.heightM) : +e.heightM.toFixed(1)} m</span>` : ''}</button>`
      + `<span class="ozv-tick">${IC.check}</span><button type="button" class="ozv-card-star${fav ? ' on' : ''}" title="${fav ? 'Remove from favourites' : 'Add to favourites'}" aria-pressed="${fav}">${IC[fav ? 'starOn' : 'star']}</button>`;
    const A = AUI(); if (A && thumbsOn) A.thumbs.want(e.entry, d.querySelector('img'), d.querySelector('.ozv-card-pic'));
    return d;
  }
  function renderLibrary() {
    if (!libOn) return; const list = $v('vegLibList'), A = AUI(), shown = VL.sortEntries(VL.filterEntries(libAll, Object.assign({ favourites: favs }, LF)), LAB.sort, favs);
    if (A && thumbsOn) A.thumbs.watch(); // the queue starts again with the cards about to be made
    list.className = 'ozv-lib-list ' + LAB.view; list.scrollTop = 0;
    if (shown.length) list.replaceChildren(...shown.map(libCard)); else { const p = document.createElement('p'); p.className = 'ozv-empty'; p.textContent = libAll.length ? 'Nothing matches. Clear the search or the filters.' : 'The library is being read…'; list.replaceChildren(p); }
    $v('vegLibCount').textContent = shown.length === libAll.length ? String(libAll.length) : shown.length + ' / ' + libAll.length;
    $v('vegLibView').querySelectorAll('button').forEach((b) => { const on = b.dataset.view === LAB.view; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
    $v('vegLibFav').setAttribute('aria-pressed', String(LF.onlyFavourites)); $v('vegLibFav').innerHTML = IC[LF.onlyFavourites ? 'starOn' : 'star'];
    $v('vegLibFilters').hidden = !LAB.filters; $v('vegLibFilterBtn').setAttribute('aria-pressed', String(LAB.filters));
    $v('vegLibFilterBtn').classList.toggle('dot', !!(LF.type || LF.cat || LF.region || LF.habitat || LF.onlyFavourites));
    syncSelection();
  }
  function syncSelection(scroll) { const id = currentId(); for (const c of $v('vegLibList').children) { const on = c.dataset.id === id; c.classList.toggle('on', on); if (on && scroll && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' }); } }
  /** Put a library entry in the viewport: a species as it comes, or a saved definition as it was kept. */
  function loadEntry(e) {
    if (e.def && e.def.preset) { try { presetIn(e.def.preset); V.spec.defId = e.def.id; V.spec.defName = e.def.name; } catch (err) { showToast('That definition could not be opened: ' + err.message); return; } }
    else { const fern = e.kind === 'fern'; Object.assign(V.spec, { kind: fern ? 'fern' : 'tree', species: e.species, stage: 'mature', form: 'open', params: {}, mat: {}, defId: null, defName: null }); V.spec.shrub = e.kind === 'shrub'; fillSpecimenSelectors(); regenerateSpecimen(); }
    syncSelection(); if (narrow) setDrawer(false);
  }
  $v('vegLibList').addEventListener('click', (ev) => {
    const card = ev.target.closest('.ozv-card'); if (!card) return; const e = libAll.find((x) => x.id === card.dataset.id); if (!e) return;
    if (ev.target.closest('.ozv-card-star')) { toggleFav(e.id); return; }
    loadEntry(e);
  });
  function toggleFav(id) {
    const A = AUI(); if (!A) return; const on = A.toggleFavourite(id); favs = A.favourites();
    if (LF.onlyFavourites || LAB.sort === 'favs') renderLibrary(); else for (const c of $v('vegLibList').children) if (c.dataset.id === id) { const b = c.querySelector('.ozv-card-star'); b.classList.toggle('on', on); b.innerHTML = IC[on ? 'starOn' : 'star']; b.setAttribute('aria-pressed', String(on)); }
    showHeader();
  }
  $v('vegLibSearch').addEventListener('input', (e) => { LF.q = e.target.value; const A = AUI(); if (A) A.thumbs.typing(); clearTimeout(libTimer); libTimer = setTimeout(renderLibrary, 130); });
  for (const [id, key] of [['vegLibType', 'type'], ['vegLibCat', 'cat'], ['vegLibRegion', 'region'], ['vegLibHabitat', 'habitat']]) $v(id).addEventListener('change', (e) => { LF[key] = e.target.value; renderLibrary(); });
  $v('vegLibSort').addEventListener('change', (e) => { LAB.sort = e.target.value; keepLab(); renderLibrary(); });
  $v('vegLibFav').addEventListener('click', () => { LF.onlyFavourites = !LF.onlyFavourites; renderLibrary(); });
  $v('vegLibFilterBtn').addEventListener('click', () => { LAB.filters = !LAB.filters; keepLab(); renderLibrary(); });
  $v('vegLibView').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (!b) return; LAB.view = b.dataset.view; keepLab(); renderLibrary(); });

  /* ---- individual plant */
  const isShrub = () => V.spec.kind === 'tree' && !!VT.SHRUB_PRESETS[V.spec.species], woody = (id) => VT.presetOf(id), allTrees = () => (VT.allTrees ? VT.allTrees() : VT.TREE_PRESETS); // every tree species: the hand-tuned and the registered (veg/species-world.js)
  function presets() { return V.spec.kind !== 'tree' ? VF.FERN_PRESETS : V.spec.shrub ? VT.SHRUB_PRESETS : allTrees(); }
  function stages() { return V.spec.kind === 'tree' ? VT.STAGES : VF.FERN_STAGES; }
  function fillSpecimenSelectors() {
    V.spec.shrub = isShrub() || (V.spec.kind === 'tree' && !!V.spec.shrub && !allTrees()[V.spec.species]); document.querySelectorAll('[data-veg-kind]').forEach((b) => b.classList.toggle('active', b.dataset.vegKind === (V.spec.kind === 'tree' && V.spec.shrub ? 'shrub' : V.spec.kind)));
    $v('vegSpecies').innerHTML = V.spec.kind === 'tree' && !V.spec.shrub ? treeOptions(V.spec.species) : optionList(presets(), V.spec.species);
    $v('vegStage').innerHTML = stages().map((s) => `<option value="${s}"${s === V.spec.stage ? ' selected' : ''}>${stageNames[s]}</option>`).join('');
    $v('vegSeed').value = V.spec.seed; $v('vegHeadSeedNo').textContent = V.spec.seed;
    const tree = V.spec.kind === 'tree' && !woody(V.spec.species).garden;
    if (!tree && V.spec.kind === 'tree') V.spec.form = 'forest';
    $v('vegFormRow').hidden = !tree;
    if (tree) { const fs = VT.formsFor(woody(V.spec.species).type); if (!fs.includes(V.spec.form)) V.spec.form = 'forest'; $v('vegForm').innerHTML = fs.map((f) => `<option value="${f}"${f === V.spec.form ? ' selected' : ''}>${esc(VT.GROWTH_FORMS[f].name)}</option>`).join(''); }
  }
  function schema() {
    if (V.spec.kind === 'fern') return VF.FERN_SCHEMA;
    const type = woody(V.spec.species).type;
    if (VT.schemaFor) return VT.schemaFor(V.spec.species); // by type, and a palm's own controls
    return VT.TREE_SCHEMA.filter((f) => !(f.conifer && type !== 'conifer') && !(f.broadleaf && type !== 'broadleaf'));
  }
  const fmt = VL.fmtValue;
  /* The Shape tab's structure rows: one for each group the generator's schema names (whatever they are), folded to a line that says
   * what the plant has there, opening to the group's sliders. */
  function buildParamControls() {
    const P = V.spec.plant.params, groups = VL.groupFields(schema());
    $v('vegParams').innerHTML = groups.map(([g, fs]) => `<details class="veg-details ozv-row" data-group="${esc(g)}"${LAB.open.includes(g) ? ' open' : ''}><summary><span class="ozv-row-ic">${IC[VL.groupIcon(g)]}</span><b>${esc(g)}</b><span class="ozv-row-sum" data-veg-sum="${esc(g)}"></span><span class="ozv-row-chev">${IC.chevron}</span></summary><div class="ozv-row-body">${fs.map((f) => {
      const v = VT.getPath(P, f.key); const val = typeof v === 'number' ? v : f.min;
      return `<div class="slider-label"><span>${f.label}</span><output data-veg-out="${f.key}">${fmt(f, val)}</output></div><input class="range" type="range" data-veg-param="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" aria-label="${esc(f.label)}" />`;
    }).join('')}</div></details>`).join('');
    $v('vegParams').querySelectorAll('input[data-veg-param]').forEach((el) => { setRangeBackground(el); el.addEventListener('input', () => {
      const f = schema().find((x) => x.key === el.dataset.vegParam), v = Number(el.value);
      setRangeBackground(el); $v('vegParams').querySelector(`[data-veg-out="${f.key}"]`).textContent = fmt(f, v);
      VT.setPath(V.spec.params, f.key, v); regenerateSpecimen(false);
    }); });
    $v('vegParams').querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { const g = d.dataset.group; LAB.open = LAB.open.filter((x) => x !== g); if (d.open) LAB.open.push(g); keepLab(); syncExpand(); }));
    syncExpand(); showSummaries();
  }
  function showSummaries() {
    const pl = V.spec.plant; if (!pl) return; const get = (k) => VT.getPath(pl.params, k);
    for (const [g, fs] of VL.groupFields(schema())) { const el = $v('vegParams').querySelector(`[data-veg-sum="${CSS.escape(g)}"]`); if (!el) continue; const n = VL.changedIn(fs, V.spec.params); el.textContent = VL.groupSummary(g, fs, get, pl.stats); el.classList.toggle('changed', n > 0); el.title = n ? `${n} of ${fs.length} controls changed from the species’ own` : ''; }
  }
  function syncExpand() { const ds = [...$v('vegParams').querySelectorAll('details')]; $v('vegExpandAll').textContent = ds.length && ds.every((d) => d.open) ? 'Collapse all' : 'Expand all'; }
  $v('vegExpandAll').addEventListener('click', () => { const ds = [...$v('vegParams').querySelectorAll('details')], open = !(ds.length && ds.every((d) => d.open)); ds.forEach((d) => { d.open = open; }); });

  /* The plant's material as the viewport and a .glb take it: the species' own for the season, with the colours changed on the Material tab. */
  function labMaterial() {
    const sp = V.spec, M = Object.assign({}, material(sp.species)), o = sp.mat || {}, a = VL.hexToRgb(o.leafA), b = VL.hexToRgb(o.leafB), bk = VL.hexToRgb(o.bark);
    if (a || b) { const A = a || M.leafA, B = b || M.leafB; M.leafA = A; M.leafB = B; if (M.recolor) M.recolor = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, M.recolor[3] > 1.5 ? Math.floor(M.recolor[3]) + Math.max(M.recolor[3] % 1, 0.8) : Math.max(M.recolor[3], 0.8)]; }
    if (bk && M.bark) { const base = M.bark, t = M.barkTint || [1, 1, 1]; M.barkTint = [0, 1, 2].map((i) => t[i] * bk[i] / Math.max(0.04, base[i])); M.bark = bk; }
    return M;
  }
  function applyView() { if (!preview) return; preview.setView({ grid: LAB.grid, figure: LAB.figure, wind: LAB.wind && !studio.hidden && !studioMinimised, light: LAB.light, mode: LAB.mode }); preview.setStyle(VL.styleUniforms(STYLE.id, STYLE.custom)); }
  /* The viewport's WebGL context. A browser takes contexts away (iPad Safari when the app goes to the background or memory runs short,
   * any browser after a GPU reset or with too many open): the preview puts itself back when the context is given back; if it is not given
   * back soon, or the Lab is looked at again with it still gone, a new canvas and context are made and the plant drawn on them. */
  const lowMem = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; // a tablet or a phone: less memory for the drawing buffer
  let lostTimer = 0;
  function makePreview() {
    preview = new VegPreview($v('vegPreview'), { atlas: treeAtlas, maxPixels: lowMem ? 2.2e6 : 4.2e6 }); preview.onview = onView;
    preview.onlost = () => { console.warn('[veglab] the viewport\'s graphics context was lost'); hint('Graphics context lost: restoring the view…'); clearTimeout(lostTimer); lostTimer = setTimeout(reviveSoon, 2500); };
    preview.onrestored = () => { clearTimeout(lostTimer); clearTimeout(hintTimer); $v('vegHint').hidden = true; thumbKey = ''; applyView(); syncTurn(); styleThumbsSoon(); console.info('[veglab] the viewport\'s graphics context was restored'); };
    applyView(); syncTurn();
  }
  function reviveSoon() { if (preview && preview.lost && !studio.hidden && !document.hidden) revivePreview(); }
  function revivePreview() {
    const old = $v('vegPreview'), keep = preview, cv = old.cloneNode(false); clearTimeout(lostTimer);
    try { keep.onlost = keep.onrestored = null; keep.dispose(false); } catch (e) { /* gone */ }
    old.replaceWith(cv); if (previewRO) { previewRO.disconnect(); previewRO.observe(cv); }
    try {
      makePreview(); for (const k of ['yaw', 'pitch', 'zoom', 'panX', 'panY', 'lod']) preview[k] = keep[k];
      if (V.spec.plant) preview.setPlant(V.spec.plant, labMaterial()); thumbKey = ''; styleThumbsSoon(); clearTimeout(hintTimer); $v('vegHint').hidden = true; console.info('[veglab] the viewport was made again on a new graphics context');
    } catch (e) { preview = null; $v('vegSpecStats').textContent = 'Preview unavailable: ' + e.message; }
  }
  // Back to the page (a tablet's app switcher, another tab): draw again, or make the viewport again if its context did not come back.
  const lookAgain = () => { if (document.hidden || !preview || studio.hidden) return; if (preview.lost) { clearTimeout(lostTimer); lostTimer = setTimeout(reviveSoon, 800); } else requestAnimationFrame(() => preview && preview.render()); };
  document.addEventListener('visibilitychange', lookAgain); window.addEventListener('pageshow', lookAgain); window.addEventListener('focus', lookAgain);
  let specTimer = null;
  function regenerateSpecimen(rebuildControls) {
    clearTimeout(specTimer);
    specTimer = setTimeout(() => {
      const t0 = performance.now(), sp = V.spec;
      try {
        sp.plant = sp.kind === 'tree' ? VT.generateTree(sp.species, { seed: sp.seed, stage: sp.stage, form: sp.form, params: sp.params, quality: Math.max(1, q().proto), detail: LAB.lod === 'hero' ? 'hero' : undefined }) : VF.generateFern(sp.species, { seed: sp.seed, stage: sp.stage, params: sp.params, quality: q().proto, season: V.settings.season });
      } catch (e) { showToast('Generation failed: ' + e.message); return; }
      buildMs = performance.now() - t0; const st = sp.plant.stats;
      if (!preview) { try { makePreview(); } catch (e) { $v('vegSpecStats').textContent = 'Preview unavailable: ' + e.message; } }
      readLevels(); if (preview) { if (LAB.lod === 'hero') sp.lod = 0; else if (LAB.lod !== 'auto') sp.lod = +LAB.lod; sp.lod = Math.min(sp.lod, sp.plant.lods.length - 1); preview.lod = heroOn() ? VegPreview.HERO : sp.lod; preview.setPlant(sp.plant, labMaterial()); }
      const P = sp.plant.params;
      $v('vegStudioTitle').textContent = `${P.name} · ${stageNames[P.stage] || P.stage}${sp.kind === 'tree' && P.form !== 'forest' ? ' · ' + VT.GROWTH_FORMS[P.form].name.toLowerCase() : ''}`;
      $v('vegSpecStats').textContent = sp.kind === 'tree' && !P.garden
        ? `${st.heightM.toFixed(1)} m tall · DBH ${(st.dbhM * 100).toFixed(0)} cm · crown ${st.crownWidthM.toFixed(1)} m wide from ${st.crownBaseM.toFixed(1)} m${st.brokenTop ? ' · broken top' : ''}`
        : `${st.heightM.toFixed(2)} m tall · ${st.spreadM.toFixed(2)} m across${st.fertile ? ' · fertile fronds' : ''}`;
      if (rebuildControls !== false) buildParamControls(); else showSummaries();
      showHeader(); showStatus(); showLods(); showScene(); syncLod(); if (rebuildControls !== false) showMaterial(); else styleThumbsSoon();
    }, rebuildControls === false ? 120 : 0);
  }
  document.querySelectorAll('[data-veg-kind]').forEach((b) => b.addEventListener('click', () => { V.spec.shrub = b.dataset.vegKind === 'shrub'; V.spec.kind = V.spec.shrub ? 'tree' : b.dataset.vegKind; V.spec.species = Object.keys(presets())[0]; V.spec.stage = 'mature'; V.spec.params = {}; V.spec.mat = {}; V.spec.defId = V.spec.defName = null; fillSpecimenSelectors(); regenerateSpecimen(); syncSelection(true); }));
  $v('vegSpecies').addEventListener('change', (e) => { V.spec.species = e.target.value; V.spec.params = {}; V.spec.mat = {}; V.spec.defId = V.spec.defName = null; fillSpecimenSelectors(); regenerateSpecimen(); syncSelection(true); });
  $v('vegStage').addEventListener('change', (e) => { V.spec.stage = e.target.value; V.spec.params = {}; regenerateSpecimen(); });
  $v('vegForm').addEventListener('change', (e) => { V.spec.form = e.target.value; V.spec.params = {}; regenerateSpecimen(); });
  function setSeed(seed) { V.spec.seed = seed; $v('vegSeed').value = seed; $v('vegHeadSeedNo').textContent = seed; regenerateSpecimen(false); }
  $v('vegSeed').addEventListener('change', (e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0))));
  $v('vegNewSeed').addEventListener('click', () => setSeed(Math.floor(Math.random() * 1e6)));
  // In the folded bar while adding to the terrain: a new seed for the next plants, without opening the studio.
  $v('vegHeadSeed').addEventListener('click', () => { setSeed(Math.floor(Math.random() * 1e6)); showToast(`New seed ${V.spec.seed}: the next ${VE.speciesName(V.spec.species)} you add is a different tree`); });
  $v('vegReset').addEventListener('click', () => { V.spec.params = {}; regenerateSpecimen(); });

  /* ---- the viewport: level of detail, how the plant is drawn, and the floating toolbar */
  /* The levels are the plant's own, however many the generator made (three today; a closer "hero" level is read the same way): their names
   * from the engine when it gives them, and the three the landscape changes between by distance. */
  let LOD_NAMES = ['Near', 'Mid', 'Far'], LOD_AUTO = [0, 1, 2];
  function readLevels() {
    const pl = V.spec.plant; if (!pl) return; const L = VL.lodLevels(pl.lods.length, pl.lodNames || VT.LOD_NAMES || VegPreview.LOD_NAMES), same = L.names.join('|') === LOD_NAMES.join('|');
    LOD_NAMES = L.names; LOD_AUTO = L.auto; if (LAB.lod !== 'auto' && LAB.lod >= pl.lods.length) LAB.lod = 'auto';
    const bar = studio.querySelector('.ozv-viewbar .veg-lod'); if (same && bar.children.length === LOD_NAMES.length + 2) return;
    bar.innerHTML = '<button data-veg-lod="auto" title="Auto: the level the landscape would draw at this distance">AUTO</button>' + '<button data-veg-lod="hero" title="Hero: every leaf and shoot, for close looks and thumbnails">HERO</button>' + LOD_NAMES.map((n, i) => `<button data-veg-lod="${i}" title="${esc(n)}">${esc(n.toUpperCase())}</button>`).join('');
  }
  /** The level shown: 'auto' follows the distance the plant is looked at from, by the distances the landscape itself changes level at. */
  const heroOn = () => LAB.lod === 'hero' && V.spec.kind === 'tree' && !!(V.spec.plant && V.spec.plant.hero);
  function setLodMode(m) {
    LAB.lod = m === 'auto' || m === 'hero' ? m : +m; keepLab();
    if (LAB.lod === 'hero') { V.spec.lod = 0; if (V.spec.kind === 'tree' && V.spec.plant && !V.spec.plant.hero) { syncLod(); regenerateSpecimen(false); return; } if (preview) preview.setLod(heroOn() ? VegPreview.HERO : 0); }
    else if (LAB.lod !== 'auto') { V.spec.lod = LAB.lod; if (preview) preview.setLod(V.spec.lod); } else if (preview) preview.render(); syncLod(); }
  function onView(p) {
    if (LAB.lod === 'auto' && V.spec.plant) { const l = Math.min(LOD_AUTO[VL.autoLod(p.dist, lodLimits(V.spec.kind))], V.spec.plant.lods.length - 1); if (l !== V.spec.lod) { V.spec.lod = l; p.setLod(l); syncLod(); return; } }
    drawGizmo(p);
  }
  function syncLod() {
    document.querySelectorAll('[data-veg-lod]').forEach((x) => { x.classList.toggle('active', x.dataset.vegLod === String(LAB.lod)); x.classList.toggle('now', LAB.lod === 'auto' && x.dataset.vegLod === String(V.spec.lod)); });
    showStatus(); for (const r of $v('vegLods').querySelectorAll('[data-lod-row]')) r.classList.toggle('on', +r.dataset.lodRow === V.spec.lod);
    const a = $v('vegLods').querySelector('[data-lod-auto]'); if (a) { a.classList.toggle('active', LAB.lod === 'auto'); const d = $v('vegLods').querySelector('[data-lod-dist]'); if (d && preview) d.textContent = `Looked at from ${preview.dist < 10 ? preview.dist.toFixed(1) : Math.round(preview.dist)} m: ${(LOD_NAMES[V.spec.lod] || '').toLowerCase()}`; }
  }
  studio.addEventListener('click', (e) => { const b = e.target.closest('[data-veg-lod]'); if (b) setLodMode(b.dataset.vegLod); });
  $v('vegViewMode').value = String(LAB.mode); $v('vegViewMode').addEventListener('change', (e) => { LAB.mode = +e.target.value; keepLab(); applyView(); });
  let hintTimer = 0; function hint(t) { const h = $v('vegHint'); h.textContent = t; h.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => { h.hidden = true; }, 1600); }
  function syncTools() {
    for (const [id, on] of [['vegGridBtn', LAB.grid], ['vegFigureBtn', LAB.figure], ['vegWindBtn', LAB.wind]]) { $v(id).setAttribute('aria-pressed', String(!!on)); $v(id).classList.toggle('active', !!on); }
    const L = VegPreview.LIGHTS[LAB.light] || VegPreview.LIGHTS[0]; $v('vegLightBtn').title = `Light: ${L.name.toLowerCase()} · click for the next`; $v('vegLightBtn').classList.toggle('active', LAB.light > 0);
  }
  $v('vegFrame').addEventListener('click', () => preview && preview.frame());
  $v('vegGridBtn').addEventListener('click', () => { LAB.grid = !LAB.grid; keepLab(); syncTools(); applyView(); });
  $v('vegFigureBtn').addEventListener('click', () => { LAB.figure = !LAB.figure; keepLab(); syncTools(); applyView(); if (LAB.figure) hint('A figure 1.8 m tall'); });
  $v('vegWindBtn').addEventListener('click', () => { LAB.wind = !LAB.wind; keepLab(); syncTools(); applyView(); });
  $v('vegLightBtn').addEventListener('click', () => { LAB.light = (LAB.light + 1) % VegPreview.LIGHTS.length; keepLab(); syncTools(); applyView(); hint('Light: ' + VegPreview.LIGHTS[LAB.light].name.toLowerCase()); });
  /* The orientation gizmo: the three axes as the camera sees them. A click on an axis looks along it; anywhere else resets the view. */
  let gizmoKey = '';
  function drawGizmo(p) {
    const key = p.yaw.toFixed(2) + '|' + p.pitch.toFixed(2); if (key === gizmoKey) return; gizmoKey = key;
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), R = 21, C = 32;
    const ax = [['X', [1, 0, 0], '#ef9a86'], ['Y', [0, 1, 0], '#c9ee9d'], ['Z', [0, 0, 1], '#8fd6e8']].map(([n, a, col]) => ({ n, col, x: a[0] * cy - a[2] * sy, y: -a[0] * sp * sy + a[1] * cp - a[2] * sp * cy, z: a[0] * cp * sy + a[1] * sp + a[2] * cp * cy })).sort((a, b) => a.z - b.z);
    $v('vegGizmo').innerHTML = `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">${ax.map((a) => { const x = C + a.x * R, y = C - a.y * R, o = (0.55 + 0.45 * (a.z + 1) / 2).toFixed(2); return `<g opacity="${o}" data-axis="${a.n}"><path d="M${C} ${C}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="${a.col}" stroke-width="2" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7.5" fill="${a.col}"/><text x="${x.toFixed(1)}" y="${(y + 3.2).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#0a1716">${a.n}</text></g>`; }).join('')}</svg>`;
  }
  $v('vegGizmo').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && preview) { e.preventDefault(); preview.resetView(); } });
  $v('vegGizmo').addEventListener('click', (e) => { if (!preview) return; const g = e.target.closest('[data-axis]'), a = g && g.dataset.axis; if (a === 'X') { preview.yaw = Math.PI / 2; preview.pitch = 0.05; } else if (a === 'Z') { preview.yaw = 0; preview.pitch = 0.05; } else if (a === 'Y') { preview.pitch = 1.45; } else { preview.resetView(); return; } preview.frame(); });

  /* ---- the Inspector: what the plant is, then four tabs */
  function showHeader() {
    const sp = V.spec, P = sp.plant && sp.plant.params; if (!P) return; const e = currentEntry(), id = currentId(), fav = favs.has(id);
    $v('vegName').textContent = sp.defName || P.name; $v('vegLatin').textContent = P.latin || '';
    const b = $v('vegFavBtn'); b.hidden = !AUI() || !libAll.some((x) => x.id === id); b.innerHTML = IC[fav ? 'starOn' : 'star']; b.classList.toggle('on', fav); b.setAttribute('aria-pressed', String(fav)); b.title = fav ? 'Remove from favourites' : 'Add to favourites';
    const box = $v('vegChips'), ch = e ? VL.chips(e, box.dataset.all ? 99 : 4) : { shown: [VL.KIND_NAMES[sp.kind === 'fern' ? 'fern' : 'tree']], more: 0 };
    box.innerHTML = ch.shown.map((t) => `<span class="ozv-chip">${esc(t)}</span>`).join('') + (ch.more ? `<button type="button" class="ozv-chip more" title="${esc(ch.all.slice(ch.shown.length).join(', '))}">+${ch.more}</button>` : box.dataset.all && e && VL.chips(e, 4).more ? '<button type="button" class="ozv-chip more">less</button>' : '');
  }
  $v('vegChips').addEventListener('click', (e) => { if (!e.target.closest('.more')) return; const b = $v('vegChips'); if (b.dataset.all) delete b.dataset.all; else b.dataset.all = '1'; showHeader(); });
  $v('vegFavBtn').addEventListener('click', () => toggleFav(currentId()));
  function setTab(t) {
    LAB.tab = ['shape', 'material', 'scene', 'lods'].includes(t) ? t : 'shape'; keepLab();
    $v('vegTabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === LAB.tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    studio.querySelectorAll('.ozv-pane').forEach((s) => { s.hidden = s.dataset.pane !== LAB.tab; });
    if (LAB.tab === 'material') styleThumbsSoon();
  }
  $v('vegTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });

  /* The Material tab: the season (every tree and fern, here and in the landscape), a render style for the viewport with its palettes,
   * and the plant's own colours. The style is how this window draws the plant; the landscape draws it in its own colours. */
  const hexOf = (c) => VL.rgbToHex(c || [0.5, 0.5, 0.5]);
  const BARK_NAMES = () => { const out = {}; const t = (window.VegAtlas && VegAtlas.BARK_TILES) || []; for (const b of t) out[b.layer] = b.name || b.id || b.file; return out; };
  function showMaterial() {
    const sp = V.spec; if (!sp.plant) return; const M0 = material(sp.species), st = VL.styleOf(STYLE.id), tree = sp.kind === 'tree', o = sp.mat || {};
    const pal = (k) => st[k].map((h, i) => (STYLE.custom[k] && VL.hexToRgb(STYLE.custom[k][i]) ? STYLE.custom[k][i] : h));
    const row = (k, i, label, hex) => `<div class="ozv-colour"><span>${label}</span><input type="color" value="${hex}" data-pal="${k}.${i}" aria-label="${label}" /><input type="text" class="ozv-hex" value="${hex}" maxlength="7" spellcheck="false" data-pal-hex="${k}.${i}" aria-label="${label} as a hex colour" /></div>`;
    const tile = tree && M0.barkLayer != null ? BARK_NAMES()[M0.barkLayer] : null;
    $v('vegMaterial').innerHTML = `
      <div class="ozv-field" ${sp.plant.params.garden ? 'hidden' : ''}><span>Season</span><div class="ozv-seg ozv-season" role="radiogroup" aria-label="Season">${['spring', 'summer', 'autumn'].map((s) => `<button role="radio" data-season="${s}" class="${V.settings.season === s ? 'active' : ''}" aria-checked="${V.settings.season === s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div></div>
      <div class="ozv-sec"><span>Render style</span><small>this viewport</small></div>
      <div class="ozv-styles" role="radiogroup" aria-label="Render style">${VL.STYLES.map((s) => `<button role="radio" data-style="${s.id}" class="${s.id === STYLE.id ? 'active' : ''}" aria-checked="${s.id === STYLE.id}" title="${esc(s.about)}"><span class="ozv-style-pic" style="${s.leaf ? `background:linear-gradient(135deg,${s.leaf[2]} 0 33%,${s.leaf[1]} 33% 66%,${s.leaf[0]} 66%)` : ''}"><img alt="" data-style-img="${s.id}" hidden /></span><span>${s.name}</span></button>`).join('')}</div>
      ${st.leaf ? `<div class="ozv-palette"><div class="ozv-sec"><span>Foliage palette</span><button id="vegPalReset">Reset</button></div>${row('leaf', 0, 'Shadows', pal('leaf')[0])}${row('leaf', 1, 'Midtones', pal('leaf')[1])}${row('leaf', 2, 'Lights', pal('leaf')[2])}
        <div class="ozv-sec"><span>Bark palette</span></div>${row('bark', 0, 'Shadows', pal('bark')[0])}${row('bark', 1, 'Midtones', pal('bark')[1])}${row('bark', 2, 'Lights', pal('bark')[2])}
        <p class="ozv-note">${esc(st.about)} A style is how this viewport draws the plant, and is kept with a saved definition; the landscape draws the plant in its own colours.</p></div>`
      : sp.plant.params.garden ? `<p class="ozv-note">Fruit, flowers and foliage use the colours of the city garden. These colours are included in the .glb.</p>`
      : `<div class="ozv-sec"><span>Colours</span>${o.leafA || o.leafB || o.bark ? '<button id="vegMatReset">Reset</button>' : '<small>viewport and .glb</small>'}</div>
        <div class="ozv-colour"><span>${tree ? 'Foliage, shaded' : 'Frond, base'}</span><input type="color" value="${o.leafA || hexOf(M0.leafA)}" data-mat="leafA" aria-label="Foliage colour A" /><input type="text" class="ozv-hex" value="${o.leafA || hexOf(M0.leafA)}" maxlength="7" spellcheck="false" data-mat-hex="leafA" aria-label="Foliage colour A as a hex colour" /></div>
        <div class="ozv-colour"><span>${tree ? 'Foliage, lit' : 'Frond, tip'}</span><input type="color" value="${o.leafB || hexOf(M0.leafB)}" data-mat="leafB" aria-label="Foliage colour B" /><input type="text" class="ozv-hex" value="${o.leafB || hexOf(M0.leafB)}" maxlength="7" spellcheck="false" data-mat-hex="leafB" aria-label="Foliage colour B as a hex colour" /></div>
        ${tree ? `<div class="ozv-colour"><span>Bark</span><input type="color" value="${o.bark || hexOf(M0.bark)}" data-mat="bark" aria-label="Bark colour" /><input type="text" class="ozv-hex" value="${o.bark || hexOf(M0.bark)}" maxlength="7" spellcheck="false" data-mat-hex="bark" aria-label="Bark colour as a hex colour" /></div>
        <div class="ozv-kv"><div><span>Bark texture</span><b>${tile ? esc(String(tile)) + ' (baked tile)' : M0.barkLayer != null ? 'layer ' + M0.barkLayer : 'two-tone, drawn'}</b></div><div><span>Foliage texture</span><b>${esc(String(M0.atlas || 'vertex colours'))}</b></div></div>` : ''}
        <p class="ozv-note">The season colours every tree and fern, here and in the landscape. A colour changed here is drawn in this viewport, written into an exported .glb and kept with a saved definition; a plant placed on a terrain keeps its species’ colours.</p>`}`;
    styleThumbsSoon();
  }
  function setPal(k, i, hex) { const st = VL.styleOf(STYLE.id); if (!st.leaf || !VL.hexToRgb(hex)) return; const cur = (STYLE.custom[k] || st[k]).slice(); cur[i] = VL.rgbToHex(VL.hexToRgb(hex)); STYLE.custom = Object.assign({}, STYLE.custom, { [k]: cur }); if (preview) preview.setStyle(VL.styleUniforms(STYLE.id, STYLE.custom)); }
  function setMat(k, hex) { if (!VL.hexToRgb(hex)) return; V.spec.mat = Object.assign({}, V.spec.mat, { [k]: VL.rgbToHex(VL.hexToRgb(hex)) }); if (preview) preview.setMaterial(labMaterial()); }
  $v('vegMaterial').addEventListener('input', (e) => {
    const t = e.target, d = t.dataset, twin = (sel, v) => { const x = $v('vegMaterial').querySelector(sel); if (x && x !== t) x.value = v; };
    if (d.pal) { const [k, i] = d.pal.split('.'); setPal(k, +i, t.value); twin(`[data-pal-hex="${d.pal}"]`, t.value); }
    else if (d.palHex && VL.hexToRgb(t.value)) { const [k, i] = d.palHex.split('.'), h = VL.rgbToHex(VL.hexToRgb(t.value)); setPal(k, +i, h); twin(`[data-pal="${d.palHex}"]`, h); }
    else if (d.mat) { setMat(d.mat, t.value); twin(`[data-mat-hex="${d.mat}"]`, t.value); }
    else if (d.matHex && VL.hexToRgb(t.value)) { const h = VL.rgbToHex(VL.hexToRgb(t.value)); setMat(d.matHex, h); twin(`[data-mat="${d.matHex}"]`, h); }
  });
  $v('vegMaterial').addEventListener('click', (e) => {
    const s = e.target.closest('[data-season]'), y = e.target.closest('[data-style]');
    if (s) { const sel = $v('vegSeason'); sel.value = s.dataset.season; sel.dispatchEvent(new Event('change')); showMaterial(); }
    else if (y) { if (STYLE.id !== y.dataset.style) { STYLE.id = y.dataset.style; STYLE.custom = {}; } if (preview) preview.setStyle(VL.styleUniforms(STYLE.id, STYLE.custom)); showMaterial(); }
    else if (e.target.id === 'vegPalReset') { STYLE.custom = {}; if (preview) preview.setStyle(VL.styleUniforms(STYLE.id, STYLE.custom)); showMaterial(); }
    else if (e.target.id === 'vegMatReset') { V.spec.mat = {}; if (preview) preview.setMaterial(labMaterial()); showMaterial(); }
  });
  /* The style strip's pictures are this plant in each style, drawn by the viewport itself one after another when the Material tab is
   * looked at (and put back as it was before the page is next painted). Until then a button shows its palette. */
  let thumbTimer = 0, thumbKey = '';
  function styleThumbsSoon() { clearTimeout(thumbTimer); if (LAB.tab !== 'material' || studio.hidden) return; thumbTimer = setTimeout(styleThumbs, 260); }
  function styleThumbs() {
    if (!preview || preview.lost || !V.spec.plant || LAB.tab !== 'material' || studio.hidden || studioMinimised) return; const cv = preview.canvas; // (a lost context would give empty pictures) if (cv.width < 8 || cv.height < 8) return;
    const sp = V.spec, key = [sp.species, sp.stage, sp.form, sp.seed, JSON.stringify(sp.params), JSON.stringify(sp.mat || {}), V.settings.season].join('|'), imgs = [...$v('vegMaterial').querySelectorAll('img[data-style-img]')];
    if (key === thumbKey && imgs.every((i) => !i.hidden)) return;
    const c2 = document.createElement('canvas'), S = 132; c2.width = c2.height = S; const ctx = c2.getContext('2d'), keep = { yaw: preview.yaw, pitch: preview.pitch, zoom: preview.zoom, panX: preview.panX, panY: preview.panY, view: Object.assign({}, preview.view), thumb: preview.thumb, onview: preview.onview, lod: preview.lod };
    try {
      preview.onview = null; preview.thumb = true; preview.yaw = 0.6; preview.pitch = 0.14; preview.zoom = 1; preview.panX = preview.panY = 0; Object.assign(preview.view, { grid: false, figure: false, wind: false, mode: 0 }); preview.lod = Math.min(1, sp.plant.lods.length - 1);
      for (const img of imgs) { preview.style = VL.styleUniforms(img.dataset.styleImg, img.dataset.styleImg === STYLE.id ? STYLE.custom : null); preview.render(); const side = Math.min(cv.width, cv.height); ctx.drawImage(cv, (cv.width - side) / 2, (cv.height - side) / 2, side, side, 0, 0, S, S); img.src = c2.toDataURL('image/webp', 0.85); img.hidden = false; }
      thumbKey = key;
    } catch (e) { console.warn('[veglab] style pictures: ' + (e.message || e)); }
    Object.assign(preview, { yaw: keep.yaw, pitch: keep.pitch, zoom: keep.zoom, panX: keep.panX, panY: keep.panY, thumb: keep.thumb, onview: keep.onview, lod: keep.lod }); Object.assign(preview.view, keep.view); preview.style = VL.styleUniforms(STYLE.id, STYLE.custom); preview.render();
  }

  /* The Scene tab: what planting this specimen takes. In a project, ADD TO TERRAIN; in the Lab, where there is no terrain, the way into Studio. */
  function showScene() {
    const sp = V.spec, pl = sp.plant; if (!pl) return; const st = pl.stats, P = pl.params, n = VL.groupFields(schema()).reduce((a, [, fs]) => a + VL.changedIn(fs, sp.params), 0), w = st.crownWidthM != null ? st.crownWidthM : st.spreadM;
    const rows = [['Species', P.name], ['Growth stage', stageNames[P.stage] || P.stage], sp.kind === 'tree' && !P.garden ? ['Growth form', VT.GROWTH_FORMS[P.form] ? VT.GROWTH_FORMS[P.form].name : P.form] : null, ['Seed', String(sp.seed)], ['Controls changed', n ? String(n) : 'none: the species as it comes'],
      ['Height', st.heightM.toFixed(st.heightM < 3 ? 2 : 1) + ' m'], w != null ? ['Footprint', `${w.toFixed(1)} m across · ${(Math.PI * w * w / 4).toFixed(w < 3 ? 2 : 0)} m²`] : null, sp.defName ? ['Definition', sp.defName] : null,
      V.engine && !document.body.dataset.lab ? ['On this terrain', `${V.engine.edits.count} edit${V.engine.edits.count === 1 ? '' : 's'} kept`] : null].filter(Boolean);
    $v('vegSceneFacts').innerHTML = rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  }
  $v('vegSceneSelect').addEventListener('click', () => { closeStudio(); if (V.mode !== 'select') setVegMode('select'); const d = $v('vegEditDetails'); if (d) d.open = true; });
  // PLACE IN STUDIO (the Lab): the specimen is kept as a definition, the Lab is left, and Studio takes the definition in hand (sceneobjects.js).
  $v('vegPlaceStudio').addEventListener('click', () => {
    const A = AUI(), SC = window.OzoneScene; if (!A || !SC || !SC.placeFromLibrary || !V.spec.plant) { showToast('Studio’s scene tools did not load: save the plant to the library and place it from there'); return; }
    const sp = V.spec, plain = !sp.defId && !Object.keys(sp.params || {}).length && sp.stage === 'mature' && (sp.kind !== 'tree' || sp.form === 'forest');
    let asset = plain ? currentId() : null;
    if (!asset || !SC.placeable(asset)) { if (!saveToLibrary()) return; asset = 'def:' + sp.defId; }
    closeStudio(); setTimeout(() => { if (!SC.placeFromLibrary(asset)) showToast('That plant could not be taken into Studio'); }, 60);
  });

  /* The LODs tab: the three levels the generator makes, what each weighs, how far away the landscape draws it, and a button to look at it. */
  function showLods() {
    const sp = V.spec, pl = sp.plant; if (!pl) return; const lim = lodLimits(sp.kind), OA = window.OzoneAssets, t0 = Math.max(...pl.triangles, 1);
    const range = (i) => { const k = LOD_AUTO.indexOf(i); return k < 0 ? 'close views, on request' : k === 0 ? `to ${Math.round(lim[0])} m` : isFinite(lim[k]) ? `${Math.round(lim[k - 1])}–${Math.round(lim[k])} m` : `beyond ${Math.round(lim[k - 1])} m`; };
    $v('vegLods').innerHTML = `<p class="ozv-note">Every plant is grown at ${pl.triangles.length === 3 ? 'three' : pl.triangles.length} levels of detail. The landscape draws the one for the distance; the figures are this plant’s own.</p>`
      + pl.triangles.map((t, i) => `<div class="ozv-lod" data-lod-row="${i}"><div class="ozv-lod-top"><b>${LOD_NAMES[i] || 'Level ' + i}</b><span>${range(i)}</span><button class="ozv-btn sm" data-veg-lod="${i}" title="Look at this level">${IC.eye}<span>View</span></button></div>
        <div class="ozv-lod-bar"><i style="width:${Math.max(2, Math.round(t / t0 * 100))}%"></i></div>
        <div class="ozv-lod-num"><span>${IC.triangle}${Math.round(t).toLocaleString()} triangles</span><span>${Math.round(t / t0 * 100)}% of the fullest</span><span>${OA ? '≈ ' + OA.fmtBytes(OA.estimateBytes(t)) : ''}</span></div></div>`).join('')
      + `<div class="ozv-lod auto"><div class="ozv-lod-top"><b>Auto</b><span data-lod-dist></span><button class="ozv-btn sm" data-veg-lod="auto" data-lod-auto title="Follow the distance the plant is looked at from">${IC.eye}<span>Follow</span></button></div></div>`
      + `<p class="ozv-note">${sp.kind === 'tree' ? 'The far level is geometry too — the stem and a few crown masses — not a baked picture: there is no impostor texture to show. Beyond the community view distance the terrain’s far canopy stands in for the trees.' : 'Ferns fade out beyond their far level.'} Sizes on the graphics card are estimates (about 40 bytes a corner).</p>`;
    syncLod();
  }

  /* The status bar: what the last generation made, and what is on screen. */
  function showStatus() {
    const sp = V.spec, pl = sp.plant; if (!pl) return; const st = pl.stats, lod = Math.min(sp.lod, pl.triangles.length - 1), tree = sp.kind === 'tree', hero = heroOn();
    const cell = (ic, v, label, title) => `<span${title ? ` title="${esc(title)}"` : ''}>${ic ? IC[ic] : ''}<b>${v}</b>${label ? ' ' + label : ''}</span>`;
    $v('vegStatus').innerHTML = `<span class="ozv-live"><i></i>${document.body.dataset.lab ? 'Lab' : 'Plant Studio'}</span>`
      + cell('triangle', Math.round(hero ? pl.heroTriangles : pl.triangles[lod]).toLocaleString(), 'tris', 'Triangles at the level of detail shown')
      + (pl.params.garden ? cell('leaf', st.spreadM.toFixed(2), 'm across') : tree ? (hero ? cell('leaf', (st.leaves || 0).toLocaleString(), 'leaves', 'Individual leaves and shoots at hero detail') : cell('leaf', (st.cards || 0).toLocaleString(), 'sprays', 'Foliage sprays (textured cards) at full detail')) + cell('branch', (st.branches || 0).toLocaleString(), 'branches', 'Branches grown') : cell('leaf', String(st.fronds), 'fronds', 'Fronds') + cell('branch', String(st.pinnaPairs), 'pinna pairs', ''))
      + cell('drawcall', String(preview ? preview.draws : 1), preview && preview.draws === 1 ? 'draw call' : 'draw calls', 'Draw calls this plant takes in the viewport: itself and its shadow. On a terrain every plant of one species and level is one instanced call.')
      + cell('cube', hero ? 'Hero' : LOD_NAMES[lod] || String(lod), LAB.lod === 'auto' ? 'auto' : 'detail', 'Level of detail shown')
      + `<span class="ozv-right">` + cell('clock', buildMs.toFixed(0), 'ms build', 'Time the last generation took') + `<span class="ozv-ver">engine ${esc(String(VC.ENGINE_VERSION))}</span></span>`;
  }

  $v('vegGlb').addEventListener('click', () => { const p = V.spec.plant; if (!p) return; download(VegGLB.exportPlant(p, labMaterial(), glbOpts), fileSafe(`${V.spec.species}-${V.spec.stage}-seed${V.spec.seed}.glb`), 'model/gltf-binary'); });
  $v('vegJson').addEventListener('click', () => {
    const sp = V.spec, out = presetOut(true);
    download(JSON.stringify(out, null, 2), fileSafe(`${sp.species}-${sp.stage}-seed${sp.seed}.json`), 'application/json');
  });
  /** The plant in the studio as a definition: what is needed to grow it again (`full` adds every resolved parameter, for a file). The colours
   * changed on the Material tab (`material`) and the viewport's render style (`style`) go with it; the engine grows the plant without them. */
  function presetOut(full) { const sp = V.spec, st = sp.plant && sp.plant.stats, mat = sp.mat && Object.keys(sp.mat).length ? Object.assign({}, sp.mat) : undefined, style = VL.packStyle(STYLE.id, STYLE.custom) || undefined; return { generator: 'HRDEM Procedural Vegetation Engine', version: VC.ENGINE_VERSION, kind: sp.kind, species: sp.species, stage: sp.stage, form: sp.kind === 'tree' ? sp.form : undefined, seed: sp.seed, season: V.settings.season, overrides: JSON.parse(JSON.stringify(sp.params || {})), material: mat, style, ...(full ? { resolved: sp.plant && sp.plant.params } : { triangles: sp.plant ? sp.plant.triangles.map(Math.round) : undefined, heightM: st ? +st.heightM.toFixed(2) : undefined }) }; }
  /** Put a definition (a preset file, or one kept in the Asset Library) in the studio. */
  function presetIn(j) {
    if (!j || !VE.kindOf(j.species)) throw new Error('unknown species ' + (j && j.species));
    const mat = {}; for (const k of ['leafA', 'leafB', 'bark']) if (j.material && VL.hexToRgb(j.material[k])) mat[k] = VL.rgbToHex(VL.hexToRgb(j.material[k]));
    Object.assign(V.spec, { kind: VE.kindOf(j.species), species: j.species, stage: j.stage || 'mature', form: j.form || 'forest', seed: j.seed >>> 0, params: JSON.parse(JSON.stringify(j.overrides || {})), mat }); V.spec.shrub = isShrub();
    const s = VL.readStyle(j.style); STYLE.id = s.id; STYLE.custom = s.custom; if (preview) preview.setStyle(VL.styleUniforms(STYLE.id, STYLE.custom));
    fillSpecimenSelectors(); regenerateSpecimen();
  }
  // SAVE TO LIBRARY: the definition is kept in the Asset Library (assetlib.js), to open again here or anywhere a plant is chosen.
  function saveToLibrary() { const A = AUI(); if (!A || !V.spec.plant) return null; const P = V.spec.plant.params, was = V.spec.defName || `${P.name} · ${stageNames[P.stage] || P.stage}`, nm = prompt('Name this plant definition', was); if (!nm || !nm.trim()) return null; V.spec.defName = nm.trim(); const d = A.saveDefinition({ name: V.spec.defName, latin: P.latin, lab: 'veglab', preset: presetOut(false) }, V.spec.defId); V.spec.defId = d.id; showToast(`“${d.name}” saved to the Asset Library`); showHeader(); showScene(); return d; }
  $v('vegSaveLib').addEventListener('click', saveToLibrary);
  $v('vegJsonIn').addEventListener('click', () => $v('vegJsonFile').click());
  $v('vegJsonFile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      presetIn(j); V.spec.defId = V.spec.defName = null; syncSelection(true); showToast('Preset loaded: ' + VE.speciesName(j.species));
    } catch (err) { showToast('Preset not loaded: ' + err.message); }
  });
  setTab(LAB.tab); syncTools(); syncLod();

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
  $v('vegDebug').addEventListener('change', (e) => { V.settings.debugLod = e.target.checked; lodBadge(); });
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
    let tris = 0; for (const g of V.groups.values()) { g.lods.forEach((m, i) => { tris += (m.vis || 0) * g.lods[i].vertexCount / 3; }); if (g.hero && g.hero.vis) tris += g.hero.vis * g.hero.vertexCount / 3; } // hero trees count at their own size (app.js HERO)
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
