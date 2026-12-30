/* OZONE Wind Farm Simulator — the page: the steps down the left, the site in the middle, the results on the right.
 *
 *   1 site  →  2 wind  →  3 machine and capacity  →  4 constraints  →  5 layout  →  6 roads and pads  →  7 assessment  →  8 viewpoints
 *
 * Each step is a pure module (site.js, wind.js, layout.js, civil.js, impact.js); this file reads the inputs, runs them,
 * draws the plan that is draped on the ground (view.js), fills the tables and writes the files. A change upstream marks
 * what follows it as out of date rather than silently leaving old numbers on the screen.
 *
 * By hand, after step 6: a finished elevation for any pad and control points on any road's grade line (st.over, the
 * overrides civil.js takes); the works are graded again on the same alignment at once. Step 8 keeps viewpoints
 * (viewpoint.js): each is analysed as it is changed, drawn as a wireline, and can be looked from in the 3D view. The
 * design leaves as drawings (drawings.js: SVG sheets, printed to PDF) and as GIS layers for OZONE GIS (gisout.js).
 */
(function () {
  'use strict';
  const Site = self.WindSite, Wind = self.WindModel, Layout = self.WindLayout, Civil = self.WindCivil, Impact = self.WindImpact, Viewpoint = self.WindViewpoint, GIS = self.WindGIS, Drawings = self.WindDrawings, Geo = self.HRDEMGeo, Lidar = self.OzoneLidar, St = self.OzoneStructures;
  const $ = (id) => document.getElementById(id), num = (id) => parseFloat($(id).value);
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f0 = (v) => Math.round(v).toLocaleString('en-CA'), f1 = (v) => (+v).toFixed(1), f2 = (v) => (+v).toFixed(2), fin = (v) => Number.isFinite(v);
  const SEQ = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'], rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], SEQ_RGB = SEQ.map(rgb);
  const ramp = (t) => { const q = Math.max(0, Math.min(0.9999, t)) * (SEQ_RGB.length - 1), i = Math.floor(q), a = SEQ_RGB[i], b = SEQ_RGB[i + 1], u = q - i; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };

  const st = { dem: null, rose: null, sp: null, res: null, machine: null, build: null, turbines: [], energy: null, audit: null, spacing: null, civil: null, impact: null, overlay: 'plan', tool: 'orbit', tab: 'summary', road: -1, layoutInfo: null, stale: { civil: false, impact: false }, src: 'syn', busy: false,
    over: { pads: {}, roads: {} }, profS: null, profZoom: false, views: [], vpi: -1, viewRes: {}, looking: false, shots: {}, photos: {}, masks: {}, shaded: true, behind: true };
  self.WindSim = st; // for the console, and the tests that drive the page

  const view = self.WindView.create($('view'), $('labels'));
  const ov = document.createElement('canvas'); ov.width = ov.height = 2048;

  /* ------------------------------------------------------------------------------------------------ status */
  const status = (text) => { $('status').hidden = !text; $('status').textContent = text || ''; };
  /** The site handed to the Island renderer (explore.js): its ground and canopy, the machines, the tracks and the pads, left in
   *  the handover cache for the application's own page, which opens it to be walked, driven and flown through. */
  async function exploreSite() {
    const X = self.OzoneExploreCore, d = st.dem, civ = st.civil; if (!d) { toast('Make or read a site first'); return; } if (!X || !self.caches) { toast('This browser cannot hand the site over'); return; }
    const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    const site = { name: d.name || 'Wind farm site', n: d.n, cell: d.cell, H: d.H, canopy: d.canopy, seed: d.seed | 0, windFrom: st.rose ? st.rose.prevailing : 270,
      machine: st.machine ? { hub: st.machine.hub, d: st.machine.d } : null, turbines: st.turbines.map((t, i) => ({ id: t.id || 'T' + (i + 1), x: t.x, z: t.z })),
      roads: civ ? civ.roads.map((r) => ({ line: Array.from(r.x, (x, i) => [x, r.z[i]]), half: mean(Array.from(r.half)) })) : [],
      pads: civ ? [...civ.pads, civ.yard].filter((p) => p && p.corners).map((p) => ({ corners: p.corners.map((c) => [c[0], c[1]]) })) : [] };
    // In a tab of its own, opened now (while the press still counts): this page keeps the design, which is not saved anywhere else.
    const tab = window.open('about:blank', 'ozone-explore');
    try { const cache = await caches.open(X.HANDOVER); await cache.put(new URL('../' + X.KEY, location.href).href, new Response(X.pack(site))); const to = new URL('../index.html#explore=site', location.href).href; if (tab) tab.location.href = to; else toast('Allow this page to open a tab, then press Explore again'); }
    catch (e) { console.error(e); if (tab) tab.close(); toast('The site could not be handed over: ' + (e.message || e)); }
  }
  let toastT = 0; const toast = (text) => { $('toast').hidden = false; $('toast').textContent = text; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, 7000); };
  const tick = () => new Promise((r) => setTimeout(r, 30));
  async function step(text, fn) { status(text); await tick(); try { return await fn(); } finally { status(''); } }
  async function guard(fn) { if (st.busy) return; st.busy = true; for (const b of document.querySelectorAll('#left button')) b.disabled = true; try { await fn(); } catch (e) { console.error(e); toast(e.message || String(e)); } finally { st.busy = false; for (const b of document.querySelectorAll('#left button')) b.disabled = false; status(''); } }

  /* ------------------------------------------------------------------------------------------------ inputs */
  const cfg = () => ({ targetMW: num('target'), maxSlopePct: num('maxSlope'), spacingAlong: num('spA'), spacingAcross: num('spC'), avoidWeight: num('avoid'), noiseLimit: num('noiseLimit'), seed: st.dem ? st.dem.seed || 1 : 1 });
  const crit = () => Civil.criteria(st.machine, { maxGradePct: num('cGrade'), minRadius: num('cRadius'), crestRadius: num('cCrest'), sagRadius: num('cSag'), runWidth: num('cWidth'), padL: num('cPadL'), padW: num('cPadW') });
  function machineChanged() { st.machine = Wind.turbine($('machine').value); const t = st.machine, n = Math.ceil(num('target') / t.mw - 1e-9);
    $('machineNote').textContent = `${n} machines for ${f1(n * t.mw)} MW · hub ${t.hub} m, tip ${f0(t.tip)} m, blade ${f0(t.blade)} m · rated at ${f1(t.rated)} m/s · ${f1(t.lw)} dB(A)`;
    $('cRadius').value = Civil.criteria(t).minRadius; }

  /* ------------------------------------------------------------------------------------------------ the steps */
  function invalidate(from) { // from: 'site' | 'wind' | 'layout' | 'civil'
    if (from === 'site') { st.turbines = []; st.energy = null; st.layoutInfo = null; }
    if (from === 'site' || from === 'wind' || from === 'layout') { if (st.civil) st.stale.civil = true; if (st.impact) st.stale.impact = true; }
    if (from === 'site') { st.civil = null; st.impact = null; st.stale = { civil: false, impact: false }; view.setCivil(null); st.over = { pads: {}, roads: {} }; st.views = []; st.vpi = -1; st.shots = {}; st.photos = {}; st.masks = {}; st.profS = null; look(false); }
    st.viewRes = {};
  }
  function computeWind() {
    if (!st.dem) return; machineChanged();
    st.rose = Wind.rose({ prevailing: num('prev'), mean: num('mean'), k: num('wk'), spread: num('spread'), secondary: num('second') });
    st.sp = Wind.speedups(st.dem, st.rose); st.res = Wind.resource(st.dem, st.rose, st.sp, st.machine); st.build = Layout.buildable(st.dem, cfg(), st.machine);
    drawRose(); evaluate();
  }
  /** The layout as it stands, measured again: after a move by hand, or a change of wind or machine. */
  function evaluate() {
    const P = st.turbines; st.viewRes = {}; markers();
    if (P.length) { st.energy = Wind.energy(st.dem, P, st.machine, st.rose, st.sp, { losses: 0.08 }); st.audit = Layout.audit({ dem: st.dem, rose: st.rose, turbine: st.machine, cfg: cfg(), build: st.build }, P); st.spacing = Wind.spacing(P, st.machine, st.rose.prevailing); P.forEach((p, i) => { p.bad = !st.audit[i].ok; }); }
    else { st.energy = null; st.audit = null; st.spacing = null; }
    view.setTurbines(P, st.machine, st.rose.prevailing); drawOverlay(); vpFill(); render();
  }
  const markers = () => view.setMarkers({ receptors: st.dem.receptors, entrance: st.dem.entrance, views: st.views.map((v, i) => ({ id: v.id, x: v.x, z: v.z, on: i === st.vpi })) });
  async function makeSite() {
    if (st.src === 'syn') await step('Making the terrain: noise, rivers, rain and slumping…', () => { st.dem = Site.synthetic({ seed: num('seed'), sizeKm: num('sizeKm'), relief: num('relief'), shape: $('shape').value }); });
    else { await loadLibs(); st.dem = await Site.fetchReal({ lat: num('lat'), lon: num('lon'), sizeKm: num('realKm'), lidar: Lidar, libs: { GeoTIFF: self.GeoTIFF, proj4: self.proj4 }, status });
      st.dem.entrance = { x: 0, z: st.dem.half - 150 };
      if (st.dem.skipped.length) toast('Read from ' + st.dem.source + '. Finer sources did not answer: ' + st.dem.skipped.join(' · ')); }
    siteReady();
  }
  /** A site asked for at the panel: where the water is mapped, it is read as the first constraints. A project being opened brings its own. */
  async function newSite() { await makeSite(); if (mapped()) try { await fetchWater(true); } catch (e) { console.warn(e); toast('The mapped water could not be read (' + (e.message || e) + '). Try again in step 4, or import it.'); } }
  function siteReady() { invalidate('site'); view.setSite(st.dem); $('siteName').textContent = st.dem.name + (st.dem.source ? ' · ' + st.dem.source : '') + ' · ' + f1(st.dem.size / 1000) + ' km · ' + f0(st.dem.min) + '–' + f0(st.dem.max) + ' m'; drawLayers(); computeWind(); }
  async function runLayout() {
    await step('Placing turbines for energy…', () => { st.build = Layout.buildable(st.dem, cfg(), st.machine);
      const o = Layout.optimise({ dem: st.dem, rose: st.rose, sp: st.sp, turbine: st.machine, cfg: cfg(), build: st.build, resource: st.res }); st.turbines = o.turbines; st.layoutInfo = o; });
    invalidate('layout'); evaluate();
    if (st.layoutInfo.shortfallMW > 0.01) toast(`Only ${st.layoutInfo.placed} of ${st.layoutInfo.wanted} machines fit under these rules: ${f1(st.layoutInfo.shortfallMW)} MW short. Loosen the spacing, the slope limit or the buffers, choose a larger machine, or take a larger site.`);
  }
  async function runCivil() {
    if (!st.turbines.length) return toast('Place turbines first (step 5).');
    // the entrance, unless it was put somewhere by hand, is where a mapped public road best serves the machines
    const pubs = st.dem.constraints.filter((L) => L.mapped && L.cat === 'road' && L.on !== false); if (pubs.length && !(st.dem.entrance && st.dem.entrance.byHand)) { const e = Civil.entranceFor(st.dem, st.build.prep, crit(), st.turbines, Site.along(pubs.flatMap((L) => L.features.map((f) => f.pts)), 60)); if (e) { st.dem.entrance = { x: e.x, z: e.z, auto: true, reaches: e.reaches }; markers(); } }
    await step('Routing roads and levelling pads…', () => { st.civil = Civil.design({ dem: st.dem, turbines: st.turbines, turbine: st.machine, entrance: st.dem.entrance, criteria: crit(), prep: st.build.prep, overrides: st.over }); });
    // what was set by hand belongs to a turbine's pad and to the road that ends there: kept where that still exists
    const keys = new Set(st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : []).map(Civil.padKey)); let lost = 0;
    for (const k of Object.keys(st.over.pads)) if (!keys.has(k)) { delete st.over.pads[k]; lost++; }
    for (const k of Object.keys(st.over.roads)) { const r = st.civil.roads.find((q) => q.key === k), before = st.over.roads[k].length; st.over.roads[k] = r ? st.over.roads[k].filter((p) => p.s > 5 && p.s < r.lengthM - 5) : []; lost += before - st.over.roads[k].length; if (!st.over.roads[k].length) delete st.over.roads[k]; }
    if (lost) { toast(lost + ' elevation' + (lost === 1 ? '' : 's') + ' set by hand no longer had a pad or a station to belong to, and ' + (lost === 1 ? 'was' : 'were') + ' dropped.'); st.civil = Civil.regrade(st.civil, gradeCtx()); }
    else if (Object.keys(st.over.roads).length) toast('The roads were routed again: check the control points set by hand against the new profiles.');
    st.stale.civil = false; st.road = -1; st.profS = null; view.setCivil(st.civil); drawOverlay(); render();
  }
  const gradeCtx = () => ({ dem: st.dem, turbines: st.turbines, turbine: st.machine, criteria: st.civil.criteria, prep: st.build.prep, overrides: st.over });
  /** The works graded again where they lie, after an elevation was set or cleared by hand. */
  function regrade() { if (!st.civil) return; st.civil = Civil.regrade(st.civil, gradeCtx()); view.setCivil(st.civil); drawOverlay(); render(); }
  function setPad(key, v) { if (v == null || !Number.isFinite(v)) delete st.over.pads[key]; else st.over.pads[key] = Math.round(v * 100) / 100; regrade(); }
  function setPins(key, pins) { const list = pins.filter((p) => Number.isFinite(p.s) && Number.isFinite(p.z)).sort((a, b) => a.s - b.s); if (list.length) st.over.roads[key] = list; else delete st.over.roads[key]; regrade(); }
  async function runImpact() {
    if (!st.turbines.length) return toast('Place turbines first (step 5).');
    await step('Noise, visibility and shadow flicker…', () => { const d = st.dem, P = st.turbines, t = st.machine, o = { limit: num('noiseLimit') }, vo = { target: $('visTarget').value, canopy: $('visCanopy').checked };
      st.impact = { noise: Impact.noiseGrid(d, P, t, 112, o), recs: Impact.noiseAtReceptors(d, P, t, d.receptors, o), vis: Impact.visibility(d, P, t, { ...vo, res: 112 }), visRecs: Impact.visibilityAtReceptors(d, P, t, d.receptors, vo), flicker: Impact.flicker(d, P, t, d.receptors, {}), limit: o.limit, target: vo.target }; });
    st.stale.impact = false; st.dem.receptors.forEach((r, i) => { r.bad = !st.impact.recs[i].ok || !st.impact.flicker[i].ok; }); markers();
    if (st.overlay === 'plan') { st.overlay = 'noise'; $('overlay').value = 'noise'; } drawOverlay(); render();
  }
  async function runAll() { if (!st.dem) await makeSite(); await runLayout(); await runCivil(); await runImpact(); st.tab = 'summary'; render(); }

  /* ------------------------------------------------------------------------------------------------ the plan, draped on the ground */
  function raster(ctx, grid, A, colour) { // colour(value) → [r, g, b, a 0…255] or null
    const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), d = st.dem;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = Site.sample(grid, A, (i + 0.5) / n * d.size - d.half, (j + 0.5) / n * d.size - d.half), col = colour(v); if (!col) continue; const k = (i + n * j) * 4; im.data[k] = col[0]; im.data[k + 1] = col[1]; im.data[k + 2] = col[2]; im.data[k + 3] = col[3]; }
    x.putImageData(im, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(c, 0, 0, ov.width, ov.height);
  }
  function drawOverlay() {
    const d = st.dem; if (!d) return; const ctx = ov.getContext('2d'), W = ov.width, k = W / d.size, X = (x) => (x + d.half) * k, mode = st.overlay, t = st.machine, legend = [];
    ctx.clearRect(0, 0, W, W);
    if (mode === 'plan' && st.build) { const B = st.build; raster(ctx, d, B.avoid, (v) => (v > 0.04 ? [210, 142, 5, 150 * v] : null)); raster(ctx, d, B.ok, (v) => (v < 0.5 ? [8, 12, 14, 130] : null));
      legend.push(['Constraints and buildable land'], [['#0b0f11', 'Not buildable'], ['#d28e05', 'Buildable, but nearer a constraint than preferred']]); }
    if (mode === 'resource' && st.res) { const R = st.res, lo = R.min, hi = R.max; raster(ctx, R.grid, R.cf, (v) => { const c = ramp((v - lo) / (hi - lo || 1)); return [c[0], c[1], c[2], 205]; });
      legend.push([`Gross capacity factor, ${t.name.replace('Generic ', '')}`], SEQ.map((c, i) => [c, i === 0 ? f0(lo * 100) + ' %' : i === SEQ.length - 1 ? f0(hi * 100) + ' %' : ''])); }
    if (mode === 'wakes' && st.turbines.length) { const F = Wind.wakeField(d, st.turbines, t, st.rose.prevailing, Math.min(t.rated - 1, 9)); raster(ctx, F.grid, F.V, (v) => (v < 0.995 ? [231, 102, 36, Math.min(235, (1 - v) * 1100)] : null));
      legend.push([`Wakes: wind from ${f0(st.rose.prevailing)}° at ${f0(Math.min(t.rated - 1, 9))} m/s`], [['#e76624', 'Slower air behind a rotor (stronger colour, greater deficit)']]); }
    if (mode === 'noise' && st.impact) { const N = st.impact.noise, lim = st.impact.limit, bands = [30, 35, 40, 45, 50], cols = [0, 1, 3, 5, 6].map((i) => SEQ_RGB[i]);
      raster(ctx, N.grid, N.L, (v) => { if (Math.abs(v - lim) < 0.3) return [220, 60, 61, 255]; let b = -1; for (let q = 0; q < bands.length; q++) if (v >= bands[q]) b = q; return b < 0 ? null : [cols[b][0], cols[b][1], cols[b][2], 190]; });
      legend.push(['Sound level, dB(A)' + (st.stale.impact ? ' — out of date' : '')], bands.map((b, i) => [SEQ[[0, 1, 3, 5, 6][i]], i === bands.length - 1 ? '≥ ' + b : b + '–' + (b + 5)]).concat([['line:#dc3c3d', lim + ' dB(A) limit']])); }
    if (mode === 'vis' && st.impact) { const V = st.impact.vis, n = Math.max(1, st.turbines.length), F = Float32Array.from(V.count); raster(ctx, V.grid, F, (v) => { if (v < 0.5) return null; const c = ramp(v / n); return [c[0], c[1], c[2], 200]; });
      legend.push([`Turbines visible (${st.impact.target === 'hub' ? 'hub' : 'blade tip'})` + (st.stale.impact ? ' — out of date' : '')], SEQ.map((c, i) => [c, i === 0 ? '1' : i === SEQ.length - 1 ? String(n) : '']).concat([['#00000000', 'None: hidden by terrain or forest']])); }
    if (mode === 'slope') { raster(ctx, d, d.slope, (v) => { const c = ramp(v / 30); return [c[0], c[1], c[2], 60 + Math.min(150, v * 5)]; }); legend.push(['Slope'], SEQ.map((c, i) => [c, i === 0 ? '0 %' : i === SEQ.length - 1 ? '≥ 30 %' : ''])); }
    if (mode !== 'none') {
      // the constraints themselves
      ctx.lineJoin = 'round'; const names = [];
      for (const L of d.constraints) { if (L.on === false) continue; const col = L.color || '#eb6263'; names.push([L.features.some((f) => f.t !== 'line') ? col : 'line:' + col, L.name]); ctx.strokeStyle = col; ctx.fillStyle = col;
        for (const f of L.features) { if (f.t === 'polygon') { ctx.beginPath(); for (const r of f.rings) { r.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), X(p[1])) : ctx.moveTo(X(p[0]), X(p[1])))); ctx.closePath(); } ctx.globalAlpha = 0.32; ctx.fill('evenodd'); ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.stroke(); }
          else if (f.t === 'line') { ctx.beginPath(); f.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), X(p[1])) : ctx.moveTo(X(p[0]), X(p[1])))); ctx.lineWidth = L.cat === 'road' ? 5 : 3.5; ctx.stroke(); }
          else for (const p of f.pts) { const many = L.features.length > 60; ctx.beginPath(); ctx.arc(X(p[0]), X(p[1]), many ? 4 : 7, 0, 6.3); ctx.fill(); if (L.buffer > 0 && !many) { ctx.beginPath(); ctx.arc(X(p[0]), X(p[1]), L.buffer * k, 0, 6.3); ctx.setLineDash([10, 8]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } } } }
      if (st.showParcels && d.parcels) { const hit = new Set(parcelsHit().map((h) => h.pid)), ring = (q) => { ctx.beginPath(); for (const rings of q.polys) for (const r of rings) { r.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), X(p[1])) : ctx.moveTo(X(p[0]), X(p[1])))); ctx.closePath(); } };
        ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.75; for (const q of d.parcels) if (!hit.has(q.pid)) { ring(q); ctx.stroke(); } ctx.globalAlpha = 1;
        ctx.font = `600 ${Math.max(11, W / 150)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const q of d.parcels) if (hit.has(q.pid)) { ring(q); ctx.fillStyle = '#ffe06633'; ctx.fill('evenodd'); ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffd21f'; ctx.stroke(); const x = X(Site.clamp((q.bb[0] + q.bb[2]) / 2, -d.half * 0.96, d.half * 0.96)), z = X(Site.clamp((q.bb[1] + q.bb[3]) / 2, -d.half * 0.96, d.half * 0.96)); ctx.lineWidth = 4; ctx.strokeStyle = '#000000b0'; ctx.strokeText(q.pid, x, z); ctx.fillStyle = '#ffe066'; ctx.fillText(q.pid, x, z); }
        names.push(['line:#ffe066', 'Property parcels (' + d.parcelSource + ')'], ['#ffd21f', 'Parcel under the works, with its PID']); }
      if (mode === 'plan') legend.push(null, names);
      // the works, and the turbines
      if (st.civil) { ctx.strokeStyle = '#f4ecd6'; ctx.lineWidth = Math.max(3, 8 * k); for (const r of st.civil.roads) { ctx.beginPath(); r.x.forEach((x, i) => (i ? ctx.lineTo(X(x), X(r.z[i])) : ctx.moveTo(X(x), X(r.z[i])))); ctx.stroke(); }
        for (const p of st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : [])) { ctx.fillStyle = p.fixed ? '#c9ee9d' : '#f4ecd6'; ctx.beginPath(); p.corners.forEach((c, i) => (i ? ctx.lineTo(X(c[0]), X(c[1])) : ctx.moveTo(X(c[0]), X(c[1])))); ctx.closePath(); ctx.fill(); }
        // daylight lines: the top of each cut (red) and the toe of each fill (blue)
        const day = (pts) => { ctx.lineWidth = 1.5; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (a[3] < 0.3 && b[3] < 0.3) continue; ctx.strokeStyle = b[2] ? '#ff7a5c' : '#6fa8ff'; ctx.beginPath(); ctx.moveTo(X(a[0]), X(a[1])); ctx.lineTo(X(b[0]), X(b[1])); ctx.stroke(); } };
        for (const r of st.civil.roads) { day(r.dayL); day(r.dayR); } for (const p of st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : [])) if (p.daylight) day(p.daylight.concat([p.daylight[0]])); }
      for (const v of st.views) { const b0 = (v.bearing - v.hfov / 2) * Math.PI / 180, b1 = (v.bearing + v.hfov / 2) * Math.PI / 180, R = 900; ctx.beginPath(); ctx.moveTo(X(v.x), X(v.z)); for (let q = 0; q <= 10; q++) { const b = b0 + (b1 - b0) * q / 10; ctx.lineTo(X(v.x + Math.sin(b) * R), X(v.z - Math.cos(b) * R)); } ctx.closePath(); ctx.fillStyle = '#7fdc8f44'; ctx.fill(); ctx.strokeStyle = '#7fdc8f'; ctx.lineWidth = 2; ctx.stroke(); }
      for (const p of st.turbines) { ctx.beginPath(); ctx.arc(X(p.x), X(p.z), t.d / 2 * k, 0, 6.3); ctx.strokeStyle = p.bad ? '#dc3c3d' : '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.beginPath(); ctx.arc(X(p.x), X(p.z), 6, 0, 6.3); ctx.fillStyle = '#ffffff'; ctx.fill(); }
      ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, W - 6, W - 6);
    }
    view.setOverlay(ov, st.looking ? 0 : 1);
    const L = $('legend'); L.replaceChildren();
    for (let i = 0; i < legend.length; i += 2) { if (legend[i]) L.append(el('b', { text: legend[i][0] })); L.append(el('div', { class: 'row' }, (legend[i + 1] || []).filter((s) => s[1] !== '' || true).map(([c, label]) => el('span', { class: 'sw' }, c.startsWith('line:') ? el('i', { class: 'ln', style: 'border-color:' + c.slice(5) }) : el('i', { style: 'background:' + c }), label)))); }
  }

  /* ------------------------------------------------------------------------------------------------ the wind rose */
  function drawRose() {
    const c = $('rose'), g = c.getContext('2d'), R = st.rose, cx = 120, cy = 86, rad = 62, fm = Math.max(...R.f); g.clearRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(210,232,226,.16)'; g.fillStyle = '#9eaead'; g.font = '10px DM Sans, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const q of [0.5, 1]) { g.beginPath(); g.arc(cx, cy, rad * q, 0, 6.3); g.stroke(); }
    [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]].forEach(([s, x, y]) => g.fillText(s, cx + x * (rad + 10), cy + y * (rad + 10)));
    const half = Math.PI / R.dirs.length * 0.82;
    R.dirs.forEach((deg, i) => { const a = deg * Math.PI / 180 - Math.PI / 2, r = rad * R.f[i] / fm; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a - half, a + half); g.closePath(); g.fillStyle = Math.abs(((deg - R.prevailing + 540) % 360) - 180) < 16 ? '#6aabf1' : '#338ced'; g.fill(); g.strokeStyle = '#0f2021'; g.lineWidth = 2; g.stroke(); });
    g.fillStyle = '#9eaead'; g.textAlign = 'left'; g.fillText(f0(fm * 100) + ' % of the time', cx + rad * 0.72, cy - rad * 0.86);
    c.title = R.dirs.map((d, i) => `${d}°: ${f1(R.f[i] * 100)} %, A ${f1(R.A[i])} m/s`).join('\n');
  }

  /* ------------------------------------------------------------------------------------------------ constraint layers */
  function drawLayers() {
    const box = $('layers'); box.replaceChildren(el('div', { class: 'layer head' }, el('span'), el('span', { text: 'Layer' }), el('span', { text: 'Kind' }), el('span', { text: 'Buffer m' })));
    if (!st.dem.constraints.length) box.append(el('p', { class: 'hint', text: 'No constraints yet. Read or import the mapped ones for this place below.' }));
    const changed = (L) => { L.rev = (L.rev || 0) + 1; st.build = Layout.buildable(st.dem, cfg(), st.machine); invalidate('layout'); evaluate(); };
    const M = mapped(); $('mapBox').hidden = !M; if (M) { $('getWater').textContent = (st.dem.constraints.some((L) => L.mapped) ? 'Read again: ' : 'Read ') + 'mapped water, buildings and public roads'; $('getParcels').textContent = st.dem.parcels ? `Property parcels (${M.parcels.name}): ${st.dem.parcels.length} read. Read again` : `Read property parcels (${M.parcels.name})`; $('showParcelsBox').hidden = !st.dem.parcels; $('showParcels').checked = !!st.showParcels; }
    for (const L of st.dem.constraints) box.append(el('div', { class: 'layer', style: '--c:' + (L.color || '#eb6263') },
      el('input', { type: 'checkbox', checked: L.on !== false, 'aria-label': 'Use ' + L.name, onchange: (e) => { L.on = e.target.checked; changed(L); } }), el('b', { text: L.name, title: L.name + ' · ' + L.features.length + ' features' }),
      el('select', { 'aria-label': 'Kind', onchange: (e) => { L.kind = e.target.value; changed(L); } }, ['hard', 'soft'].map((k) => el('option', { value: k, selected: L.kind === k, text: k === 'hard' ? 'Hard' : 'Soft' }))),
      el('input', { type: 'number', value: L.buffer || 0, min: 0, max: 3000, step: 10, 'aria-label': 'Buffer, metres', onchange: (e) => { L.buffer = Math.max(0, +e.target.value || 0); L.prefer = Math.max(L.prefer || 0, L.buffer); changed(L); } })));
  }
  async function importFile(file) {
    const cat = $('impCat').value, d = st.dem, gj = await readSpatial(file);
    const parts = Geo.flatten(gj); if (!parts.length) throw new Error('No features were found in ' + file.name);
    return importParts(file, parts, cat, d);
  }
  /** A spatial file as GeoJSON: GeoJSON, KML, GPX, a zipped shapefile, or a CSV of points. */
  async function readSpatial(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase(); let gj;
    if (ext === 'csv') return Geo.csvToGeoJSON(await file.text());
    if (ext === 'zip') { await script('https://cdn.jsdelivr.net/npm/shpjs@6.1.0/dist/shp.min.js'); const r = await self.shp(await file.arrayBuffer()); gj = Array.isArray(r) ? { type: 'FeatureCollection', features: r.flatMap((c) => c.features) } : r; }
    else if (ext === 'kml') gj = Geo.kmlToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else if (ext === 'gpx') gj = Geo.gpxToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else gj = JSON.parse(await file.text());
    return gj;
  }
  function importParts(file, parts, cat, d) {
    const first = parts[0], c0 = first.t === 'point' ? first.c : first.t === 'line' ? first.c[0] : first.c[0][0], lonlat = Math.abs(c0[0]) <= 180 && Math.abs(c0[1]) <= 90, P = Site.projector(d.lat, d.lon);
    const local = Geo.toLocal(parts, lonlat ? P.toXZ : (x, y) => [x, -y], d.size, d.size, 200); if (!local.length) throw new Error('None of the ' + parts.length + ' features fall on this site' + (lonlat ? ' (the site is centred on ' + d.lat.toFixed(3) + ', ' + d.lon.toFixed(3) + ')' : ''));
    const L = Site.layerFrom(file.name.replace(/\.[^.]+$/, ''), cat, local); d.constraints.push(L);
    if (cat === 'dwelling') for (const f of L.features) if (f.t === 'point') d.receptors.push({ id: 'R' + (d.receptors.length + 1), name: 'Dwelling ' + (d.receptors.length + 1), x: f.pts[0][0], z: f.pts[0][1] });
    drawLayers(); st.build = Layout.buildable(d, cfg(), st.machine); invalidate('layout'); evaluate(); toast(`${local.length} features added as ${L.name}.`);
  }
  /* --------------------------------------------------------------------------- what is mapped of the place (site.js)
   * A real site in a province whose layers are known starts from them: watercourses, wetlands and waterbodies as
   * constraints, and the property parcels, from which the Land tab lists those the works stand on. */
  const siteBox = () => { const d = st.dem, P = Site.projector(d.lat, d.lon), a = P.toLonLat(-d.half, d.half), b = P.toLonLat(d.half, -d.half); return { west: a[0], south: a[1], east: b[0], north: b[1] }; };
  async function features(url, say) {
    const d = st.dem, P = Site.projector(d.lat, d.lon), bb = siteBox(), all = [];
    for (let off = 0, page = 1000; off < 20000; off += page) { say(all.length); const r = await fetch(Geo.arcgisQueryUrl(url, bb, off, '1=1', page)); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'the service refused the request');
      const f = j.features || []; all.push(...f); if (f.length < page && !(j.exceededTransferLimit || (j.properties && j.properties.exceededTransferLimit))) break; if (!f.length) break; }
    return Geo.toLocal(Geo.flatten({ type: 'FeatureCollection', features: all }), P.toXZ, d.size, d.size, 0);
  }
  const mapped = () => (st.dem && st.dem.real ? Site.mappedAt(st.dem.lat, st.dem.lon) : null);
  async function fetchWater(quiet) {
    const d = st.dem, M = mapped(); if (!M) { if (!quiet) toast('Mapped water is read for real sites in Nova Scotia. Elsewhere, import the layers below.'); return; }
    const parts = []; for (const w of M.water) parts.push(...await step(`Reading ${w.name} (${M.name})…`, () => features(w.url, () => {})));
    const W = Site.sortWater(parts); d.constraints = d.constraints.filter((L) => !L.mapped); let n = 0;
    for (const cat of ['watercourse', 'wetland', 'waterbody']) { if (!W[cat].length) continue; const L = Site.layer(cat, W[cat], { mapped: true, imported: true, credit: M.credit }); L.name += ' (' + M.water[0].name.split(' ')[0] + ')'; d.constraints.push(L); n += W[cat].length; }
    // buildings, each taken as a dwelling (the map does not say which are); the public roads, which the entrance is put on
    let nb = 0, nr = 0; d.receptors = d.receptors.filter((r) => !r.mapped);
    if (M.buildings) { const bp = []; for (const u of M.buildings.urls) bp.push(...await step(`Reading buildings (${M.buildings.name})…`, () => features(u, () => {}))); const pts = Site.buildingPts(bp); nb = pts.length;
      if (nb) { const L = Site.layer('dwelling', pts.map((p) => ({ t: 'point', pts: [p] })), { mapped: true, imported: true }); L.name = `Buildings (${M.buildings.name}), taken as dwellings`; d.constraints.push(L); const rep = Site.thin(pts, nb > 150 ? 250 : 1); for (const p of rep) d.receptors.push({ id: 'R' + (d.receptors.length + 1), name: (rep.length < nb ? 'Buildings near ' : 'Building ') + (d.receptors.length + 1), x: p[0], z: p[1], mapped: true }); } }
    if (M.roads) { const rp = []; for (const u of M.roads.urls) rp.push(...await step(`Reading roads (${M.roads.name})…`, () => features(u, () => {}))); const pub = rp.filter((p) => p.t === 'line' && !M.roads.isPrivate(p.props || {})); nr = pub.length;
      if (nr) { const L = Site.layer('road', pub.map((p) => ({ t: 'line', pts: p.pts, name: (p.props || {}).STREET || null })), { mapped: true, imported: true }); L.name = `Public roads (${M.roads.name})`; d.constraints.push(L); } }
    drawLayers(); markers(); st.build = Layout.buildable(d, cfg(), st.machine); invalidate('layout'); evaluate();
    toast(n + nb + nr ? `Read as constraints: ${W.watercourse.length} watercourses, ${W.wetland.length} wetlands, ${W.waterbody.length} waterbodies, ${nb} buildings (taken as dwellings) and ${nr} public road segments. ${M.credit}` : 'Nothing mapped falls on this site.');
  }
  async function fetchParcels() {
    const d = st.dem, M = mapped(); if (!M) return toast('Property parcels are read for real sites in Nova Scotia (NSPRD).');
    const parts = await step(`Reading property parcels (${M.parcels.name})…`, () => features(M.parcels.url, (n) => status(`Reading property parcels (${M.parcels.name})… ${n || ''}`)));
    d.parcels = Site.parcelsFrom(parts, M.parcels.id); d.parcelSource = M.parcels.name; st.showParcels = true; drawLayers(); drawOverlay(); st.tab = 'land'; render(); toast(`${d.parcels.length} parcels read. ${M.credit}`);
  }
  /** What the works cover, as points to test against the parcels. */
  function worksPts() {
    const out = [], t = st.machine, C = st.civil;
    for (const p of st.turbines) { const pts = [[p.x, p.z]]; for (let q = 0; q < 24; q++) pts.push([p.x + Math.cos(q / 24 * 6.2832) * t.d / 2, p.z + Math.sin(q / 24 * 6.2832) * t.d / 2]); out.push({ id: p.id, kind: 'turbine and rotor sweep', pts }); }
    if (C) { for (const p of C.pads.concat(C.yard ? [C.yard] : [])) { const c = p.corners, pts = [[p.cx, p.cz]]; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; for (let q = 0; q < 6; q++) pts.push([a[0] + (b[0] - a[0]) * q / 6, a[1] + (b[1] - a[1]) * q / 6]); } out.push({ id: p.id, kind: p.id === 'Yard' ? 'yard' : 'crane pad', pts }); }
      for (const r of C.roads) { const pts = []; for (let i = 0; i < r.x.length; i++) { pts.push([r.x[i], r.z[i]]); for (const e of [r.dayL, r.dayR]) if (e && e[i]) pts.push([e[i][0], e[i][1]]); } out.push({ id: r.id, kind: 'road', pts }); } }
    return out;
  }
  const parcelsHit = () => (st.dem && st.dem.parcels ? Site.parcelsUnder(st.dem.parcels, worksPts()) : []);
  function parcelCSV() { const d = st.dem, P = Site.projector(d.lat, d.lon), H = parcelsHit(), row = (a) => a.map((v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)).join(',');
    return [row(['PID', 'area_ha', 'works', 'kinds', 'source'])].concat(H.map((h) => row([h.pid == null ? '(no parcel mapped)' : h.pid, h.ha == null ? '' : h.ha, h.works.join(' '), h.kinds.join('; '), d.parcelSource || '']))).join('\n') + '\n'; }
  function landTab(T) {
    const d = st.dem, M = mapped(); T.append(el('h3', { text: 'Property parcels' }));
    if (!d.parcels) return T.append(el('p', { class: 'note', text: M ? 'Read the property parcels (' + M.parcels.name + ') in step 4 to list the parcel numbers the works stand on.' : 'Parcels are read for real sites in Nova Scotia (NSPRD).' }));
    const H = parcelsHit(), real = H.filter((h) => h.pid != null);
    if (!st.turbines.length) return T.append(el('p', { class: 'note', text: d.parcels.length + ' parcels on the site. Run the layout, then the roads, to list those the works stand on.' }));
    T.append(table(['PID', 'ha', 'What stands on it'], H.map((h) => [h.pid == null ? 'No parcel mapped' : h.pid, h.ha == null ? '' : f1(h.ha), h.works.join(', ')]), { left: [0, 2] }),
      el('p', { class: 'note', text: `${real.length} of ${d.parcels.length} parcels (${d.parcelSource}) are touched by a turbine, the circle of its blade tips, a pad or a road with its earthworks${st.civil && !st.stale.civil ? '' : ' (roads and pads not yet run, or out of date)'}. Areas are of the part of each parcel on the site square. The parcel fabric is an index, not a survey.` }),
      el('a', { class: 'dl', href: '#', text: 'Download the parcel numbers (CSV)', onclick: (e) => { e.preventDefault(); download('parcels.csv', parcelCSV(), 'text/csv'); } }));
  }
  /* ------------------------------------------------------------------------------------------------ a new project
   * Three steps in one card. (1) The study area: for a real place, a map with the HRDEM hillshade on it, and the area
   * taken from the map's extent, a drawn rectangle, a drawn outline or a spatial file. The model works on the square
   * that holds the area; ground of the square outside an outline is excluded from siting. (2) The terrain, read and
   * drawn in three dimensions behind the card, which moves aside; heights can be exaggerated. (3) How to go on. */
  const np = { map: null, area: null, shape: null, square: null, draft: null, mode: null, pts: [], kind: 'real', base: null, shade: null };
  const npStep = (k) => { ['npA', 'npB', 'npC'].forEach((id, i) => { $(id).hidden = i !== k; }); [...$('npSteps').children].forEach((li, i) => li.classList.toggle('on', i === k)); $('np').classList.toggle('dock', k > 0); };
  const npKind = (k) => { np.kind = k; $('npReal').classList.toggle('on', k === 'real'); $('npSyn').classList.toggle('on', k === 'syn'); $('npRealBox').hidden = k !== 'real'; $('npSynBox').hidden = k !== 'syn'; $('npRead').textContent = k === 'real' ? 'Read the terrain' : 'Make the terrain'; $('npRead').disabled = k === 'real' && !np.area; if (k === 'real') npMap(); };
  async function npMap() {
    if (np.map) return setTimeout(() => np.map.invalidateSize(), 0);
    if (![...document.styleSheets].some((s) => /leaflet/.test(s.href || ''))) document.head.append(el('link', { rel: 'stylesheet', href: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css' }));
    await script('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'); const L = self.L, ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
    const m = np.map = L.map('npMap', { zoomControl: true, attributionControl: true, doubleClickZoom: false }).setView([num('lat') || 45, num('lon') || -63.3], 11);
    const bases = { topo: L.tileLayer(ESRI + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: '© Esri' }), image: L.tileLayer(ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Imagery © Esri, Maxar' }) };
    np.base = bases.topo.addTo(m); np.shade = L.tileLayer.wms(Geo.HRDEM_WMS, { layers: 'dtm-hillshade', format: 'image/png', transparent: true, version: '1.3.0', opacity: 0.6, attribution: 'HRDEM © Natural Resources Canada' }).addTo(m);
    $('npBase').onchange = (e) => { m.removeLayer(np.base); np.base = bases[e.target.value].addTo(m); np.base.bringToBack(); }; $('npShade').onchange = (e) => (e.target.checked ? np.shade.addTo(m) : m.removeLayer(np.shade));
    const ll = (e) => [e.latlng.lng, e.latlng.lat], rect = (a, b) => [[Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])], [Math.min(a[0], b[0]), Math.max(a[1], b[1])]];
    const draft = (ring) => { if (np.draft) m.removeLayer(np.draft); np.draft = ring.length > 1 ? L.polyline(ring.map((p) => [p[1], p[0]]), { color: '#ffd21f', weight: 2, dashArray: '5 5', interactive: false }).addTo(m) : null; };
    m.on('mousedown', (e) => { if (np.mode === 'rect') { np.pts = [ll(e)]; } });
    m.on('mousemove', (e) => { if (np.mode === 'rect' && np.pts.length) { const r = rect(np.pts[0], ll(e)); draft(r.concat([r[0]])); } else if (np.mode === 'poly' && np.pts.length) draft(np.pts.concat([ll(e)])); });
    m.on('mouseup', (e) => { if (np.mode !== 'rect' || !np.pts.length) return; const a = np.pts[0], b = ll(e); np.pts = []; draft([]); if (Math.abs(a[0] - b[0]) < 1e-5 || Math.abs(a[1] - b[1]) < 1e-5) return; npMode(null); npArea([rect(a, b)], 'a drawn rectangle'); });
    // an outline ends on a double-click, or on a click on its last or its first corner
    const endPoly = () => { if (np.mode !== 'poly') return; const r = np.pts.filter((p, i) => !i || Math.hypot(p[0] - np.pts[i - 1][0], p[1] - np.pts[i - 1][1]) > 1e-7); np.pts = []; draft([]); npMode(null); if (r.length >= 3) npArea([r], 'a drawn outline'); else toast('An area needs at least three corners.'); };
    const nearPx = (a, e) => { const q = m.latLngToContainerPoint([a[1], a[0]]); return Math.hypot(q.x - e.containerPoint.x, q.y - e.containerPoint.y) < 9; };
    m.on('click', (e) => { if (np.mode !== 'poly') return; const n = np.pts.length; if (n >= 3 && (nearPx(np.pts[n - 1], e) || nearPx(np.pts[0], e))) return endPoly(); if (n && nearPx(np.pts[n - 1], e)) return; np.pts.push(ll(e)); draft(np.pts); });
    m.on('dblclick', endPoly);
  }
  function npMode(mode) { np.mode = mode; np.pts = []; const m = np.map; if (!m) return; $('npRect').classList.toggle('on', mode === 'rect'); $('npPoly').classList.toggle('on', mode === 'poly'); $('npMap').classList.toggle('draw', !!mode); if (mode === 'rect') m.dragging.disable(); else m.dragging.enable();
    if (mode) $('npArea').textContent = mode === 'rect' ? 'Drag a rectangle over the study area.' : 'Click each corner of the study area; double-click the last one, or click the first again.'; }
  /** The study area is set: rings of [lon, lat]. Drawn on the map with the square the model will work on. */
  function npArea(rings, how) {
    const L = self.L, m = np.map, S = Site.areaToSite(Site.boxOf(rings)), mp = Site.metresPerDeg(S.lat), dLat = S.sizeKm * 500 / mp.lat, dLon = S.sizeKm * 500 / mp.lon; np.area = { rings, how, site: S };
    if (np.shape) m.removeLayer(np.shape); if (np.square) m.removeLayer(np.square);
    np.shape = L.polygon(rings.map((r) => r.map((p) => [p[1], p[0]])), { color: '#ffd21f', weight: 2.5, fillOpacity: 0.12 }).addTo(m); np.square = L.rectangle([[S.lat - dLat, S.lon - dLon], [S.lat + dLat, S.lon + dLon]], { color: '#ffffff', weight: 1.5, dashArray: '6 6', fill: false }).addTo(m);
    m.fitBounds(np.square.getBounds().pad(0.15)); const canada = S.lat > 41.5 && S.lat < 84 && S.lon > -141.1 && S.lon < -52;
    $('npArea').replaceChildren(el('b', { text: `Study area from ${how}: ${f1(S.wKm)} × ${f1(S.hKm)} km. ` }), `The model works on the ${f1(S.sizeKm)} km square round it (white dashes), centred ${S.lat.toFixed(4)}, ${S.lon.toFixed(4)}.` + (S.clipped ? ' The area is larger than the 16 km the model takes: only the middle of it is read.' : '') + (canada ? '' : ' Outside Canada there is no HRDEM: the best source that answers is used, which may be about 30 m and without a canopy model.'));
    $('npRead').disabled = false;
  }
  async function npLoad(file) { const parts = Geo.flatten(await readSpatial(file)); if (!parts.length) throw new Error('No features were found in ' + file.name); const ok = (c) => Array.isArray(c) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
    const polys = parts.filter((p) => p.t === 'polygon').map((p) => p.c[0].filter(ok)).filter((r) => r.length >= 3); if (polys.length) return npArea(polys.slice(0, 200), file.name);
    const pts = parts.flatMap((p) => (p.t === 'point' ? [p.c] : p.t === 'line' ? p.c : [])).filter(ok); if (pts.length < 2) throw new Error(file.name + ' holds no area, line or set of points in longitude and latitude (WGS 84)'); const b = Site.boxOf([pts]); npArea([[[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north]]], 'the extent of ' + file.name); }
  function newProject() { $('np').hidden = false; npStep(0); npKind(np.kind); $('fileMenu').hidden = true; }
  const setExag = (v) => { view.state.exag = v; $('npExag').value = v; $('npExagV').textContent = v + '×'; const s = $('tExag'); if (![...s.options].some((o) => +o.value === v)) s.append(el('option', { value: v, text: v + '×' })); s.value = String(v); };
  async function npRead() {
    if (st.busy) return; const A = np.kind === 'real' ? np.area : null;
    if (A) { setSource('real'); $('lat').value = A.site.lat; $('lon').value = A.site.lon; $('realKm').value = A.site.sizeKm; } else setSource('syn');
    npStep(1); $('npFacts').replaceChildren(el('dt', { text: 'Reading the terrain…' }), el('dd', { text: A ? 'HRDEM ground and canopy, then the mapped constraints. A minute or two.' : '' })); $('npNext').disabled = true;
    await guard(async () => { await newSite(); const d = st.dem; d.area = null;
      if (A && d.real) { const P = Site.projector(d.lat, d.lon), rings = A.rings.map((r) => r.map((p) => P.toXZ(p[0], p[1]))), out = Site.outside(d, rings); d.area = { rings: A.rings, how: A.how }; if (out) { d.constraints.push(out); drawLayers(); st.build = Layout.buildable(d, cfg(), st.machine); invalidate('layout'); evaluate(); } } });
    const d = st.dem; if (!d || (A && !d.real)) { npStep(0); return; } let forest = 0; if (d.canopy) for (const v of d.canopy) if (v > 3) forest++;
    const rows = [['Terrain', d.source || 'generated'], ['Site', `${f1(d.size / 1000)} km square, ${f0(d.cell)} m grid`], ['Elevation', `${f0(d.min)} to ${f0(d.max)} m`], ['Forest', d.canopy ? f0(forest / d.canopy.length * 100) + ' % of the terrain' : 'no canopy model'], ['Buildable', st.build ? f0(st.build.areaHa) + ' ha' : '—']].concat(d.constraints.map((L) => [L.name, L.features.length + (L.studyArea ? '' : ' features')]));
    $('npFacts').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])); $('npNext').disabled = false; view.home();
  }
  async function npStart() {
    const way = document.querySelector('input[name=npWay]:checked').value, steps = document.querySelectorAll('#left details');
    if (way === 'own') return $('npTurFile').click();
    $('np').hidden = true;
    if (way === 'auto') { $('target').value = num('npMW'); await guard(runAll); }
    else if (way === 'land') { steps[3].open = true; steps[3].scrollIntoView({ block: 'nearest' }); if (mapped()) await guard(fetchParcels); else { st.tab = 'land'; render(); } }
    else { steps[1].open = true; toast('Work down the steps on the left. "Design the wind farm" runs them all.'); }
  }
  async function npTurbines(file) {
    const d = st.dem, P = Site.projector(d.lat, d.lon), parts = Geo.flatten(await readSpatial(file)).filter((p) => p.t === 'point'); if (!parts.length) throw new Error(file.name + ' holds no points');
    const lonlat = Math.abs(parts[0].c[0]) <= 180 && Math.abs(parts[0].c[1]) <= 90, all = parts.map((p, i) => { const q = lonlat ? P.toXZ(p.c[0], p.c[1]) : [p.c[0], -p.c[1]], a = p.props || {}; return { id: String(a.id || a.ID || a.name || a.Name || a.NAME || 'T' + (i + 1)).slice(0, 12), x: q[0], z: q[1] }; }), on = all.filter((t) => Site.inside(d, t.x, t.z, 20));
    if (!on.length) throw new Error('None of the ' + all.length + ' points fall on this site'); st.turbines = on; st.layoutInfo = null; invalidate('layout'); evaluate(); $('np').hidden = true;
    await runCivil(); await runImpact(); st.tab = 'summary'; render(); toast(`${on.length} turbines placed from ${file.name}` + (on.length < all.length ? ` (${all.length - on.length} were off the site)` : '') + '. Roads and the assessment were run round them.');
  }
  const script = (src) => new Promise((ok, no) => { if ([...document.scripts].some((s) => s.src === src)) return ok(); const s = el('script', { src }); s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
  const loadLibs = () => Promise.all([script('https://cdn.jsdelivr.net/npm/proj4@2.11.0/dist/proj4.js'), script('https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js')]);

  /* ------------------------------------------------------------------------------------------------ results */
  const TABS = [['summary', 'Summary'], ['turbines', 'Turbines'], ['civil', 'Civil'], ['impact', 'Neighbours'], ['views', 'Views'], ['issues', 'Issues'], ['land', 'Land']];
  const kpi = (label, value, unit, sub, cls) => el('div', { class: 'kpi ' + (cls || '') }, el('small', { text: label }), el('b', { text: value }), unit ? el('span', { text: unit }) : null, sub ? el('em', { text: sub }) : null);
  const table = (head, rows, o) => el('table', {}, el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { text: h, class: o && o.left && o.left.includes(i) ? 'l' : '' })))), el('tbody', {}, rows.map((r, ri) => el('tr', { class: (o && o.click ? 'click ' : '') + (o && o.sel === ri ? 'sel' : ''), onclick: o && o.click ? () => o.click(ri) : null }, r.map((c, i) => (c instanceof Node ? el('td', { class: o && o.left && o.left.includes(i) ? 'l' : '' }, c) : el('td', { text: c, class: o && o.left && o.left.includes(i) ? 'l' : '' })))))));
  const badge = (ok, text, warn) => el('span', { class: 'st ' + (ok ? '' : warn ? 'warn' : 'bad'), text });
  function allIssues() {
    const out = []; if (st.audit) st.audit.forEach((a, i) => a.issues.forEach((t) => out.push({ severe: true, text: a.id + ': ' + t, x: st.turbines[i].x, z: st.turbines[i].z })));
    if (st.layoutInfo && st.layoutInfo.shortfallMW > 0.01) out.push({ severe: true, text: `The layout is ${f1(st.layoutInfo.shortfallMW)} MW short of the capacity asked for` });
    if (st.spacing) st.spacing.forEach((s, i) => { if (s.ti > 0.18) out.push({ text: `${st.turbines[i].id}: effective turbulence ${f0(s.ti * 100)} % with its nearest neighbour at ${f1(s.nearestD)} D, above IEC class A (16 %): wider spacing, or sector management, and the supplier's site check`, x: st.turbines[i].x, z: st.turbines[i].z }); });
    if (st.civil) for (const i of st.civil.issues) if (i.type !== 'crossing') out.push({ ...i, text: (i.road ? i.road + ': ' : '') + i.text });
    if (st.impact) { st.impact.recs.forEach((r, i) => { const rc = st.dem.receptors[i]; if (!r.ok) out.push({ severe: true, text: `${r.name}: ${f1(r.dB)} dB(A), over the ${r.limit} dB(A) limit (nearest machine ${r.nearest}, ${f0(r.nearestM)} m)`, x: rc.x, z: rc.z }); });
      st.impact.flicker.forEach((r, i) => { const rc = st.dem.receptors[i]; if (!r.ok) out.push({ text: `${r.name}: shadow flicker up to ${f0(r.hours)} h a year, ${f0(r.maxMinutes)} min in a day, worst case (from ${r.by.join(', ')}): a shutdown timer on those machines is the usual remedy`, x: rc.x, z: rc.z }); }); }
    return out;
  }
  function render() {
    const d = st.dem; if (!d) return; const t = st.machine, E = st.energy, C = st.civil, I = st.impact, issues = allIssues(), K = $('kpis'); K.replaceChildren();
    K.append(kpi('Capacity', E ? f1(E.capacityMW) : '—', 'MW', st.turbines.length ? st.turbines.length + ' × ' + f1(t.mw) + ' MW' : 'no layout yet', st.layoutInfo && st.layoutInfo.shortfallMW > 0.01 ? 'bad' : ''),
      kpi('Net energy', E ? f1(E.netMWh / 1000) : '—', 'GWh/yr', E ? 'capacity factor ' + f0(E.cfNet * 100) + ' %' : ''), kpi('Wake loss', E ? f1(E.wakeLossPct) : '—', '%', E ? 'gross ' + f1(E.grossMWh / 1000) + ' GWh' : ''),
      kpi('Roads', C ? f1(C.totals.roadM / 1000) : '—', 'km', C ? (st.stale.civil ? 'out of date' : 'max ' + f1(C.totals.maxGradePct) + ' % · ' + C.totals.crossings + ' crossings') : 'not designed', st.stale.civil ? 'warn' : ''),
      kpi('Earthworks', C ? f0((C.totals.earthCutM3) / 1000) : '—', C ? 'k m³ cut' : '', C ? f0(C.totals.earthFillM3 / 1000) + ' k m³ fill' : '', st.stale.civil ? 'warn' : ''),
      kpi('Loudest dwelling', I && I.recs.length ? f1(Math.max(...I.recs.map((r) => r.dB))) : '—', I && I.recs.length ? 'dB(A)' : '', I ? (st.stale.impact ? 'out of date' : 'limit ' + I.limit) : 'not assessed', I && I.recs.some((r) => !r.ok) ? 'bad' : st.stale.impact ? 'warn' : ''));
    const nav = $('tabs'); nav.replaceChildren(...TABS.map(([id, name]) => el('button', { type: 'button', role: 'tab', class: st.tab === id ? 'on' : '', text: name + (id === 'issues' && issues.length ? ' (' + issues.length + ')' : ''), onclick: () => { st.tab = id; render(); } })));
    const T0 = $('tab'); T0.replaceChildren(); const T = { append: (...k) => T0.append(...k.flat().filter((c) => c != null)) }; const stale = (which) => (st.stale[which] ? el('p', { class: 'note', text: 'Out of date: the layout has changed since this was run. Run the step again.' }) : null);
    if (st.tab === 'summary') {
      if (!E) T.append(el('p', { text: 'Press “Design the wind farm” to place machines for the capacity asked, design the roads and pads to reach them, and check noise, visibility and shadow flicker at the dwellings. Then change anything, or move a machine by hand, and run the steps again.' }));
      else { const L = st.layoutInfo; T.append(el('h3', { text: 'Energy' }), el('dl', { class: 'tot' }, [['Machines', st.turbines.length + ' × ' + t.name.replace('Generic ', '')], ['Gross energy (no wakes)', f1(E.grossMWh / 1000) + ' GWh/yr'], ['Wake loss', f1(E.wakeLossPct) + ' %'], ['Other losses (availability, electrical, curtailment)', f1(E.lossesPct) + ' %'], ['Net energy', f1(E.netMWh / 1000) + ' GWh/yr'], ['Net capacity factor', f1(E.cfNet * 100) + ' %'], ['Homes supplied (at 11 MWh a year)', f0(E.netMWh / 11)]].flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })])));
        if (L && L.start) T.append(el('p', { class: 'note', text: `Refinement moved machines ${L.moves} times in ${f0(L.tries)} trials: net energy ${f1(L.start.netMWh / 1000)} → ${f1(L.energy.netMWh / 1000)} GWh, wake loss ${f1(L.start.wakeLossPct)} → ${f1(L.energy.wakeLossPct)} %.` }));
        T.append(el('p', { class: 'note', text: 'Energy is from a screening wind model and generic power curves: use it to compare layouts on this site, not as a yield assessment.' })); }
      if (issues.length) T.append(el('h3', { text: 'To resolve' }), issueList(issues.slice(0, 6)), issues.length > 6 ? el('p', { class: 'note', text: (issues.length - 6) + ' more under Issues.' }) : null);
      else if (E && C && I && !st.stale.civil && !st.stale.impact) T.append(el('p', {}, badge(true, 'Every check passes: constraints, spacing, transport criteria, noise and flicker.')));
    }
    if (st.tab === 'turbines') {
      if (!E) T.append(el('p', { text: 'No layout yet.' }));
      else T.append(table(['', 'Elev m', 'Wind m/s', 'Net GWh', 'Wake %', 'Nearest D', 'Check'], st.turbines.map((p, i) => [p.id, f0(E.per[i].elev), f1(E.per[i].speed), f2(E.per[i].net / 1000), f1(E.per[i].wakeLossPct), fin(st.spacing[i].nearestD) ? f1(st.spacing[i].nearestD) : '—', badge(st.audit[i].ok, st.audit[i].ok ? 'OK' : 'See issues')]), { click: (i) => { view.state.selected = i; view.lookAt(st.turbines[i].x, st.turbines[i].z, 1500); render(); }, sel: view.state.selected }),
        el('p', { class: 'note', text: 'Click a row to go to the machine. With the Move tool, click a machine and then where it should stand.' }));
    }
    if (st.tab === 'civil') {
      if (!C) T.append(el('p', { text: 'Roads and pads have not been designed.' }));
      else { const q = C.totals, cr = C.criteria; T.append(stale('civil'), el('dl', { class: 'tot' }, [['Access roads', f2(q.roadM / 1000) + ' km'], ['Horizontal curves', q.curves + ', tightest ' + (fin(q.minRadiusM) ? f0(q.minRadiusM) + ' m' : '—')], ['Steepest grade', f1(q.maxGradePct) + ' % (limit ' + cr.maxGradePct + ' %)'], ['Watercourse crossings', String(q.crossings)], ['Cut: roads / pads / foundations', f0(q.cutM3) + ' / ' + f0(q.padCutM3) + ' / ' + f0(q.foundationCutM3) + ' m³'], ['Fill: roads / pads', f0(q.fillM3) + ' / ' + f0(q.padFillM3) + ' m³'], ['Balance (cut less fill)', (q.netM3 >= 0 ? '+' : '') + f0(q.netM3) + ' m³ ' + (q.netM3 >= 0 ? 'surplus' : 'to import')], ['Aggregate (roads and pads, ' + cr.structure + ' m)', f0(q.aggregateM3) + ' m³'], ['Foundation concrete', f0(q.concreteM3) + ' m³'], ['Forest cleared', f1(q.clearHa) + ' ha'], ['Ground disturbed', f1(q.disturbedHa) + ' ha'], ['Collector cable trench (beside the roads)', f2(q.cableM / 1000) + ' km']].flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })])),
          el('h3', { text: 'Roads' }), table(['', 'To', 'Length m', 'Max %', 'Min R m', 'Cut m³', 'Fill m³'], C.roads.map((r) => [r.id, r.to, f0(r.lengthM), f1(r.maxGradePct), fin(r.minRadiusM) ? f0(r.minRadiusM) : '—', f0(r.cutM3), f0(r.fillM3)]), { left: [1], click: (i) => { st.road = i; const r = C.roads[i], m = Math.floor(r.x.length / 2); view.lookAt(r.x[m], r.z[m], Math.max(900, r.lengthM * 1.3)); render(); }, sel: st.road }));
        if (st.road >= 0 && C.roads[st.road]) T.append(profileChart(C.roads[st.road], cr), haulChart(C.roads[st.road], cr), gradeEditor(C.roads[st.road], cr)); else T.append(el('p', { class: 'note', text: 'Click a road for its profile, its cross-sections, and to set its finished grade by hand.' }));
        const pads = C.pads.concat(C.yard ? [C.yard] : []), held = pads.filter((p) => p.fixed).length + C.roads.reduce((a, r) => a + r.pins.length, 0);
        T.append(el('h3', { text: 'Pads' }), table(['', 'Finished m', 'Balance m', 'Cut m³', 'Fill m³', 'Deepest m', ''], pads.map((p) => { const key = Civil.padKey(p);
            return [p.id + (p.turbine ? ' · ' + p.turbine : ''), el('input', { type: 'number', step: 0.1, value: f2(p.elev), class: p.fixed ? 'held' : '', 'data-pad': key, 'aria-label': 'Finished elevation of ' + p.id + ', metres', title: p.fixed ? 'Set by hand' : 'The elevation that balances its cut and fill. Type another to hold it there.', onclick: (e) => e.stopPropagation(), onchange: (e) => setPad(key, e.target.value === '' ? null : +e.target.value) }),
              f2(p.balanceElev), f0(p.cutM3), f0(p.fillM3), f1(Math.max(p.maxCut, p.maxFill)), p.fixed ? el('button', { type: 'button', class: 'mini', text: '↺', title: 'Back to the balance elevation', 'aria-label': 'Back to the balance elevation', onclick: (e) => { e.stopPropagation(); setPad(key, null); } }) : '']; }), { click: (i) => { const p = pads[i]; if (!st.looking) view.lookAt(p.cx, p.cz, 700); } }),
          el('p', { class: 'note', text: 'Type a finished elevation to hold a pad there: its road follows, and every road that joins that one.' + (held ? ' ' + held + ' elevation' + (held === 1 ? ' is' : 's are') + ' set by hand.' : '') }),
          el('p', { class: 'note', text: `Criteria: ${cr.runWidth} m running width with ${cr.shoulder} m shoulders, widened on curves; grade to ${cr.maxGradePct} % (to ${cr.assistGradePct} % with a tow vehicle); radius ≥ ${cr.minRadius} m; crest ≥ ${cr.crestRadius} m and sag ≥ ${cr.sagRadius} m radius; ${cr.padL} × ${cr.padW} m level hardstands. Typical of turbine suppliers’ transport specifications; the supplier’s own governs. In the 3D view, red beside a road is cut and blue is fill, out to the daylight lines; a pad held by hand is green.` }),
          el('div', { class: 'links' }, el('a', { class: 'dl', href: '#', text: 'Plan and profile sheets', onclick: (e) => { e.preventDefault(); drawings('dwgProfiles'); } }), el('a', { class: 'dl', href: '#', text: 'Plan view series', onclick: (e) => { e.preventDefault(); drawings('dwgPlan'); } }), el('a', { class: 'dl', href: '#', text: 'Export to OZONE GIS', onclick: (e) => { e.preventDefault(); exportGIS(); } }))); }
    }
    if (st.tab === 'impact') {
      if (!I) T.append(el('p', { text: 'The assessment has not been run.' }));
      else if (!I.recs.length) T.append(stale('impact'), el('p', { text: 'There are no dwellings on this site. Add them with the Dwelling tool (step 5) or import them as a constraint layer (step 4). The maps are under Map ▸ Noise and Visibility.' }));
      else T.append(stale('impact'), table(['', 'Nearest m', 'dB(A)', 'Sees', 'Flicker h/yr', 'min/day', 'Check'], I.recs.map((r, i) => [r.id, f0(r.nearestM), f1(r.dB), I.visRecs[i].seen + '/' + I.visRecs[i].of, f0(I.flicker[i].hours), f0(I.flicker[i].maxMinutes), badge(r.ok && I.flicker[i].ok, !r.ok ? 'Noise' : !I.flicker[i].ok ? 'Flicker' : 'OK', r.ok)]), { click: (i) => view.lookAt(st.dem.receptors[i].x, st.dem.receptors[i].z, 2500) }),
        el('p', { class: 'note', text: `Noise by ISO 9613-2 (broadband; ground effect and terrain screening) at 4.5 m, against ${I.limit} dB(A). Visibility of the ${I.target === 'hub' ? 'hub' : 'blade tip'}: ${f0(I.vis.seenPct)} % of the site sees at least one machine. Flicker is the astronomical worst case (no cloud, rotor always turning and facing the dwelling) within 10 rotor diameters; the usual limits are 30 hours a year and 30 minutes a day.` }));
    }
    if (st.tab === 'views') viewsTab(T);
    if (st.tab === 'issues') T.append(issues.length ? issueList(issues) : el('p', { text: 'Nothing to resolve in what has been run.' }), C && C.totals.crossings ? el('p', { class: 'note', text: C.totals.crossings + ' watercourse crossings are listed on the roads, not here: each needs a culvert or bridge and, usually, a permit.' }) : null);
    if (st.tab === 'land') landTab(T);
    if (st.tab === 'land' && st.build) T.append(el('h3', { text: 'Buildable land' }), table(['Land', 'ha', '%'], st.build.reasons.filter((r) => r.cells > 0).map((r) => [r.name, f0(r.ha), f1(r.ha / (d.size * d.size / 1e4) * 100)]), {}), el('p', { class: 'note', text: 'Each hectare is counted once, under the first rule that excludes it, in the order shown.' }));
  }
  const issueList = (list) => el('ul', { class: 'issues' }, list.map((i) => el('li', { class: i.severe ? 'severe' : '', 'data-x': i.x != null ? i.x : null, text: i.text, onclick: i.x != null ? () => view.lookAt(i.x, i.z, 1400) : null })));

  /** A road's profile: the ground and the finished grade against the distance along it; the pointer reads both. */
  function profileChart(r, C) {
    const W = 366, H = 170, m = { l: 34, r: 8, t: 8, b: 20 }, n = r.s.length, zoom = st.profZoom && st.profS != null && r.lengthM > 420, sA = zoom ? Math.max(0, Math.min(r.lengthM - 400, st.profS - 200)) : 0, sB = zoom ? sA + 400 : r.lengthM, win = r.s.map((s, i) => i).filter((i) => r.s[i] >= sA - 12 && r.s[i] <= sB + 12),
      lo = Math.min(...win.map((i) => Math.min(r.ground[i], r.grade[i]))), hi = Math.max(...win.map((i) => Math.max(r.ground[i], r.grade[i]))), pad = Math.max(zoom ? 1 : 2, (hi - lo) * 0.08), y0 = lo - pad, y1 = hi + pad, X = (s) => m.l + (s - sA) / (sB - sA) * (W - m.l - m.r), Sof = (px) => sA + (px - m.l) / (W - m.l - m.r) * (sB - sA), Y = (z) => H - m.b - (z - y0) / (y1 - y0) * (H - m.t - m.b);
    const path = (A) => win.map((i, k) => (k ? 'L' : 'M') + X(r.s[i]).toFixed(1) + ' ' + Y(A[i]).toFixed(1)).join(''), tick = (y1 - y0) > 60 ? 20 : (y1 - y0) > 25 ? 10 : (y1 - y0) > 10 ? 5 : (y1 - y0) > 4 ? 2 : 1; let grid = '';
    for (let z = Math.ceil(y0 / tick) * tick; z <= y1; z += tick) grid += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(z)}" y2="${Y(z)}" stroke="rgba(210,232,226,.1)"/><text x="${m.l - 5}" y="${Y(z) + 3}" text-anchor="end" fill="#9eaead" font-size="9">${z}</text>`;
    const sx = sB - sA > 1500 ? 500 : sB - sA > 600 ? 200 : 100; for (let s = Math.ceil(sA / sx) * sx; s <= sB; s += sx) grid += `<text x="${X(s)}" y="${H - 6}" text-anchor="middle" fill="#9eaead" font-size="9">${s}</text>`;
    const box = el('div', { class: 'chart' }); box.innerHTML = `<h3>${esc(r.id)}: ${esc(r.from)} → ${esc(r.to)}</h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profile of ${esc(r.id)}: ground and finished grade, metres above sea level against metres along the road"><clipPath id="pc"><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}"/></clipPath>${grid}<g clip-path="url(#pc)"><path d="${path(r.ground)}" fill="none" stroke="#9eaead" stroke-width="2"/><path d="${path(r.grade)}" fill="none" stroke="#338ced" stroke-width="2"/></g>${st.profS != null && st.profS >= sA && st.profS <= sB ? `<line class="mark" x1="${X(st.profS)}" x2="${X(st.profS)}" y1="${m.t}" y2="${H - m.b}"/>` : ''}<line class="x" y1="${m.t}" y2="${H - m.b}" stroke="#e9f2ed" stroke-width="1" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/></svg><div class="key"><span><i style="border-color:#9eaead"></i>Terrain</span><span><i style="border-color:#338ced"></i>Finished grade</span><span>m above sea level · m along the road</span></div><div class="tip" hidden></div>`;
    // control points: drag one up or down to hold the grade line there
    const pins = (st.over.roads[r.key] || []), Zof = (py) => y0 + (H - m.b - py) / (H - m.t - m.b) * (y1 - y0), ns = 'http://www.w3.org/2000/svg';
    const svg = box.querySelector('svg'), tip = box.querySelector('.tip'), line = box.querySelector('line.x');
    svg.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(), s = Math.max(sA, Math.min(sB, Sof((e.clientX - b.left) / b.width * W))); let i = 0; while (i < n - 1 && r.s[i] < s) i++; const d = r.ground[i] - r.grade[i];
      line.setAttribute('x1', X(r.s[i])); line.setAttribute('x2', X(r.s[i])); line.setAttribute('visibility', 'visible'); tip.hidden = false; tip.style.left = (X(r.s[i]) / W * b.width) + 'px'; tip.style.top = (svg.offsetTop + Y(Math.max(r.ground[i], r.grade[i])) / H * b.height) + 'px';
      tip.innerHTML = `${f0(r.s[i])} m · grade ${f1(r.gradePct[i])} %<br>ground ${f1(r.ground[i])} m · road ${f1(r.grade[i])} m<br>${Math.abs(d) < 0.05 ? 'at grade' : d > 0 ? f1(d) + ' m cut' : f1(-d) + ' m fill'}`; });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; line.setAttribute('visibility', 'hidden'); });
    svg.addEventListener('click', (e) => { if (e.target.classList.contains('pin')) return; const b = svg.getBoundingClientRect(), s = Math.max(sA, Math.min(sB, Sof((e.clientX - b.left) / b.width * W))); st.profS = Math.round(s / 10) * 10; render(); });
    if (r.lengthM > 420 && st.profS != null) box.querySelector('.key').after(el('a', { class: 'dl', href: '#', text: zoom ? 'Show the whole road' : 'Zoom to 400 m round ' + f0(st.profS) + ' m', title: zoom ? 'Show the whole profile' : 'Show 400 m round the chosen station, to set an elevation finely', onclick: (e) => { e.preventDefault(); st.profZoom = !zoom; render(); } }));
    pins.forEach((p, k) => { if (p.s < sA || p.s > sB) return; const c = document.createElementNS(ns, 'circle'); c.setAttribute('class', 'pin'); c.setAttribute('cx', X(p.s)); c.setAttribute('cy', Y(p.z)); c.setAttribute('r', 5); c.setAttribute('tabindex', 0); c.setAttribute('role', 'slider'); c.setAttribute('aria-label', `Control point at ${f0(p.s)} m: ${f2(p.z)} m. Arrow keys move it 0.1 m.`); svg.append(c); let drag = false, z = p.z;
      c.addEventListener('pointerdown', (e) => { drag = true; c.setPointerCapture(e.pointerId); e.stopPropagation(); });
      c.addEventListener('pointermove', (e) => { if (!drag) return; const b = svg.getBoundingClientRect(); z = Math.round(Zof((e.clientY - b.top) / b.height * H) * 10) / 10; c.setAttribute('cy', Y(z)); tip.hidden = false; tip.style.left = (X(p.s) / W * b.width) + 'px'; tip.style.top = (svg.offsetTop + Y(z) / H * b.height) + 'px'; tip.textContent = `${f0(p.s)} m: hold at ${f1(z)} m`; e.stopPropagation(); });
      c.addEventListener('pointerup', () => { if (!drag) return; drag = false; if (z !== p.z) setPins(r.key, pins.map((q, i) => (i === k ? { s: q.s, z } : q))); });
      c.addEventListener('keydown', (e) => { const d = e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0; if (!d) return; e.preventDefault(); setPins(r.key, pins.map((q, i) => (i === k ? { s: q.s, z: Math.round((q.z + d) * 10) / 10 } : q))); }); });
    box.append(el('a', { class: 'dl', href: '#', text: 'Download this profile as a table (CSV)', onclick: (e) => { e.preventDefault(); download(r.id + '-profile.csv', 'station_m,x_m,z_m,ground_m,grade_m,grade_pct,widening_m,cut_area_m2,fill_area_m2\n' + r.s.map((s, i) => [f1(s), f1(r.x[i]), f1(r.z[i]), f2(r.ground[i]), f2(r.grade[i]), f2(r.gradePct[i]), f2(r.widen[i]), f2(r.cutA[i]), f2(r.fillA[i])].join(',')).join('\n'), 'text/csv'); } }));
    void C; return box;
  }

  /** The mass haul of a road: where its cut and its fill balance, and what is left over. */
  function haulChart(r, C) {
    const M = Civil.massHaul(st.dem, r, C), W = 366, H = 96, m = { l: 34, r: 8, t: 8, b: 6 }, n = r.s.length, lo = Math.min(0, ...M.mass), hi = Math.max(0, ...M.mass), sp = (hi - lo) || 1, X = (s) => m.l + s / r.lengthM * (W - m.l - m.r), Y = (v) => H - m.b - (v - lo) / sp * (H - m.t - m.b), k = (v) => (Math.abs(v) >= 10000 ? f0(v / 1000) + 'k' : Math.abs(v) >= 1000 ? f1(v / 1000) + 'k' : f0(v));
    let d = `M${X(0)} ${Y(0)}`; for (let i = 0; i < n; i++) d += `L${X(r.s[i]).toFixed(1)} ${Y(M.mass[i]).toFixed(1)}`; const box = el('div', { class: 'chart' }), end = M.endM3;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mass haul of ${esc(r.id)}: the running balance of cut over fill along the road"><path d="${d}L${X(r.lengthM)} ${Y(0)}Z" fill="#338ced" fill-opacity="0.18"/><path d="${d}" fill="none" stroke="#c9ee9d" stroke-width="1.8"/><line x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="#9eaead" stroke-width="1"/>${M.balances.map((s) => `<circle cx="${X(s)}" cy="${Y(0)}" r="2.6" fill="#e9f2ed"/>`).join('')}<text x="${m.l - 5}" y="${Y(hi) + 3}" text-anchor="end" fill="#9eaead" font-size="9">${k(hi)}</text><text x="${m.l - 5}" y="${Y(lo) + 3}" text-anchor="end" fill="#9eaead" font-size="9">${lo < 0 ? k(lo) : ''}</text>${st.profS != null ? `<line class="mark" x1="${X(st.profS)}" x2="${X(st.profS)}" y1="${m.t}" y2="${H - m.b}"/>` : ''}</svg>
      <small>Mass haul, m³: cut less fill from the start of the road. Rising where cut is made, falling where fill is placed. ${M.balances.length ? 'Balanced at ' + M.balances.slice(0, 6).map((s) => f0(s) + ' m').join(', ') + (M.balances.length > 6 ? ' and ' + (M.balances.length - 6) + ' more' : '') + '. ' : ''}At the end: ${Math.abs(end) < 5 ? 'in balance' : f0(Math.abs(end)) + ' m³ ' + (end > 0 ? 'to carry away or use on the pads' : 'to bring in')}. The most carried past one point: ${f0(Math.abs(M.peakM3))} m³.</small>`;
    return box;
  }
  /** A road's finished grade by hand: its control points, a length held between two stations, and the cross-section at the chosen station. */
  function gradeEditor(r, C) {
    const key = r.key, pins = st.over.roads[key] || [], s0 = st.profS == null ? Math.round(r.lengthM / 20) * 10 : Math.min(st.profS, Math.floor(r.lengthM / 10) * 10), box = el('div', { class: 'cps' }), nearI = (s) => { let b = 0; r.s.forEach((v, i) => { if (Math.abs(v - s) < Math.abs(r.s[b] - s)) b = i; }); return b; }, i0 = nearI(s0);
    const numIn = (v, step, label, on) => el('input', { type: 'number', value: v, step, 'aria-label': label, onchange: on });
    box.append(el('h3', { text: `Finished grade by hand: ${r.id}` }));
    if (!pins.length) box.append(el('p', { class: 'note', text: 'No control points: the grade line is the one found for the criteria. Click the profile to choose a station, then hold the grade there; or hold a whole length between two stations.' }));
    pins.forEach((p, k) => { const i = nearI(p.s); box.append(el('div', { class: 'row' }, el('span', { text: 'at' }), numIn(Math.round(p.s), 10, 'Station, metres', (e) => setPins(key, pins.map((q, j) => (j === k ? { s: Math.max(10, Math.min(r.lengthM - 10, +e.target.value)), z: q.z } : q)))), el('span', { text: 'm hold' }), numIn(f2(p.z), 0.1, 'Elevation, metres', (e) => setPins(key, pins.map((q, j) => (j === k ? { s: q.s, z: +e.target.value } : q)))), el('span', { text: `m · ground ${f1(r.ground[i])}` }),
      el('button', { type: 'button', class: 'mini', text: '✕', title: 'Remove this control point', 'aria-label': 'Remove the control point at ' + f0(p.s) + ' m', onclick: () => setPins(key, pins.filter((_, j) => j !== k)) }))); });
    box.append(el('div', { class: 'row' }, el('button', { type: 'button', text: `Hold the grade at ${f0(r.s[i0])} m`, disabled: i0 < 1 || i0 > r.s.length - 2, onclick: () => setPins(key, pins.filter((q) => Math.abs(q.s - r.s[i0]) > 5).concat([{ s: r.s[i0], z: Math.round(r.grade[i0] * 10) / 10 }])) }), pins.length ? el('button', { type: 'button', text: 'Clear all', onclick: () => setPins(key, []) }) : null));
    // a length of road held on a straight grade between two elevations
    const a = el('input', { type: 'number', value: Math.round(Math.max(10, r.s[i0] - 50)), step: 10, 'aria-label': 'From station, metres' }), b = el('input', { type: 'number', value: Math.round(Math.min(r.lengthM - 10, r.s[i0] + 50)), step: 10, 'aria-label': 'To station, metres' }), za = el('input', { type: 'number', value: f1(Civil.gradeAt(r, Math.max(10, r.s[i0] - 50))), step: 0.1, 'aria-label': 'Elevation at the first station, metres' }), zb = el('input', { type: 'number', value: f1(Civil.gradeAt(r, Math.min(r.lengthM - 10, r.s[i0] + 50))), step: 0.1, 'aria-label': 'Elevation at the second station, metres' });
    box.append(el('div', { class: 'row' }, el('span', { text: 'Hold from' }), a, el('span', { text: 'm at' }), za, el('span', { text: 'm to' }), b, el('span', { text: 'm at' }), zb, el('span', { text: 'm' }), el('button', { type: 'button', text: 'Hold this length', onclick: () => { const u0 = Math.max(10, Math.min(+a.value, +b.value)), u1 = Math.min(r.lengthM - 10, Math.max(+a.value, +b.value)), z0 = +a.value <= +b.value ? +za.value : +zb.value, z1 = +a.value <= +b.value ? +zb.value : +za.value; if (!(u1 > u0) || ![z0, z1].every(Number.isFinite)) return toast('Give two stations on this road, and an elevation at each.');
      const add = []; for (let s = u0; s < u1 - 1; s += 20) add.push({ s, z: Math.round((z0 + (z1 - z0) * (s - u0) / (u1 - u0)) * 100) / 100 }); add.push({ s: u1, z: z1 }); setPins(key, pins.filter((q) => q.s < u0 - 5 || q.s > u1 + 5).concat(add)); } })));
    box.append(sectionChart(r, i0, C));
    return box;
  }
  /** The cross-section of a road at a station, looking up the stations. */
  function sectionChart(r, i, C) {
    const S = Civil.section(st.dem, r, i, C), W = 366, H = 150, m = { l: 34, r: 8, t: 10, b: 18 }, all = S.ground.concat(S.design), x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), lo = Math.min(...all.map((p) => p[1])), hi = Math.max(...all.map((p) => p[1]));
    // one scale both ways where it fits, so that a 1 in 2 slope looks like one
    const kx = (W - m.l - m.r) / (x1 - x0 || 1), ky = Math.min(kx, (H - m.t - m.b) / ((hi - lo) + 1.5)), zc = (lo + hi) / 2, X = (o) => m.l + (x1 - o) * kx, Y = (z) => (m.t + H - m.b) / 2 - (z - zc) * ky, path = (A) => A.map((p, k) => (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
    const box = el('div', { class: 'sect' }), d = S.grade - Site.height(st.dem, r.x[i], r.z[i]), side = (q) => (q.w < 0.05 ? 'at grade' : (q.cut ? 'cut' : 'fill') + ' to ' + f1(q.w) + ' m');
    let ticks = ''; const tz = (hi - lo) > 12 ? 5 : (hi - lo) > 5 ? 2 : 1; for (let z = Math.ceil((zc - (H - m.t - m.b) / 2 / ky) / tz) * tz; Y(z) > m.t; z += tz) ticks += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(z)}" y2="${Y(z)}" stroke="rgba(210,232,226,.1)"/><text x="${m.l - 5}" y="${Y(z) + 3}" text-anchor="end" fill="#9eaead" font-size="9">${z}</text>`;
    for (const o of [x0, 0, x1]) ticks += `<text x="${X(o)}" y="${H - 5}" text-anchor="middle" fill="#9eaead" font-size="9">${o === 0 ? 'CL' : (o > 0 ? 'L ' : 'R ') + Math.abs(o).toFixed(0) + ' m'}</text>`;
    box.innerHTML = `<h3>Cross-section at ${f0(S.s)} m</h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section of ${esc(r.id)} at ${f0(S.s)} metres: ground, running surface, ditches and side slopes">${ticks}<path d="${path(S.ground)}" fill="none" stroke="#9eaead" stroke-width="2"/><path d="${path(S.design)}" fill="none" stroke="#338ced" stroke-width="2.5"/><line x1="${X(0)}" x2="${X(0)}" y1="${m.t}" y2="${H - m.b}" stroke="#e9f2ed" stroke-width="1" stroke-dasharray="2 4"/></svg><small>Looking up the stations. Finished grade ${f2(S.grade)} m, ${Math.abs(d) < 0.05 ? 'at the terrain' : f1(Math.abs(d)) + ' m ' + (d < 0 ? 'below' : 'above') + ' the terrain'} at the centreline; left ${side(S.left)}, right ${side(S.right)}; ${f1(S.cutA)} m² of cut, ${f1(S.fillA)} m² of fill. Vertical ${ky < kx * 0.999 ? 'compressed ×' + (kx / ky).toFixed(1) : 'true to scale'}.</small>`;
    return box;
  }

  /* ------------------------------------------------------------------------------------------------ viewpoints */
  const curVp = () => st.views[st.vpi] || null;
  const resOf = (v) => st.viewRes[v.id] || (st.viewRes[v.id] = Viewpoint.analyse(st.dem, st.turbines, st.machine, v));
  const dctx = () => ({ dem: st.dem, machine: st.machine, turbines: st.turbines, civil: st.civil, views: st.views, viewResults: Object.fromEntries(st.views.map((v) => [v.id, resOf(v)])), rose: st.rose, version: self.OZONE_VERSION || '' });
  /** The Viewpoints step's own fields, from the viewpoint chosen. */
  function vpFill() {
    if (!st.dem) return; const sel = $('vpSel'), from = $('vpFrom'), v = curVp();
    sel.replaceChildren(...(st.views.length ? st.views.map((q, i) => el('option', { value: i, text: q.id + ' · ' + q.name, selected: i === st.vpi })) : [el('option', { value: -1, text: 'None yet' })]));
    from.replaceChildren(el('option', { value: '', text: st.dem.receptors.length ? 'Choose…' : 'No dwellings on this site' }), ...st.dem.receptors.map((r, i) => el('option', { value: i, text: r.id + ' · ' + r.name })));
    $('vpBox').hidden = !v; if (!v) return; const act = document.activeElement, put = (id, val) => { if ($(id) !== act) $(id).value = val; };
    put('vpName', v.name); put('vpEye', v.eye); put('vpBearing', f1(v.bearing)); put('vpPitch', f1(v.pitch)); put('vpFov', f1(v.hfov)); put('vpClear', v.clearing); $('vpCanopy').checked = v.canopy !== false; { const A = $('vpAspect'); for (const o of [...A.options]) if (o.dataset.own) o.remove(); if (![...A.options].some((o) => Math.abs(+o.value - v.aspect) < 0.002)) A.append(el('option', { value: v.aspect, text: 'As the photograph (' + (+v.aspect).toFixed(2) + ' : 1)', 'data-own': 1 })); A.value = String([...A.options].find((o) => Math.abs(+o.value - v.aspect) < 0.002).value); } $('vpPhotoDel').hidden = !st.photos[v.id]; $('vpSunBox').hidden = !st.photos[v.id]; put('vpSunAz', v.sunAz == null ? '' : f0(v.sunAz)); put('vpSunEl', v.sunAz == null ? '' : f0(v.sunEl)); $('vpPhoto').textContent = st.photos[v.id] ? 'Another photograph…' : 'Photograph taken from here…';
    const lens = Viewpoint.LENSES.find((l) => Math.abs(l.hfov - v.hfov) < 0.06); $('vpLens').value = lens ? lens.id : ''; $('vpLook').textContent = st.looking ? 'Leave the view' : 'Look from here';
  }
  let vpRaf = 0;
  /** A viewpoint has changed (or another is chosen): analysed again, shown again. */
  function vpChanged() { const v = curVp(); if (v) { delete st.viewRes[v.id]; delete st.shots[v.id]; } markers(); vpFill(); if (st.looking) { if (v) { view.setViewpoint(v); frameRect(); } else look(false); }
    cancelAnimationFrame(vpRaf); vpRaf = requestAnimationFrame(() => { drawOverlay(); if (st.tab === 'views') render(); }); }
  function addView(x, z, name) { const n = st.views.reduce((m, v) => Math.max(m, parseInt(String(v.id).slice(1), 10) || 0), 0) + 1, v = Viewpoint.make({ id: 'V' + n, name: name || 'Viewpoint ' + n, x, z, canopy: $('visCanopy').checked }); if (st.turbines.length) { const a = Viewpoint.aim(st.dem, st.turbines, st.machine, v); v.bearing = a.bearing; v.pitch = a.pitch; }
    st.views.push(v); st.vpi = st.views.length - 1; st.tab = 'views'; if (st.tool === 'viewpoint') document.querySelector('[data-tool="orbit"]').click(); vpChanged(); render(); }
  /** Where the picture from a viewpoint sits on the screen: the largest frame of its shape between the panels. */
  function frameRect() { const v = curVp(), F = $('vpFrame'); if (!st.looking || !v) { F.hidden = true; view.state.rect = null; return; }
    const L = $('left').getBoundingClientRect(), R = $('right').getBoundingClientRect(), wide = R.left - L.right > 260, x0 = wide ? L.right + 12 : 12, x1 = wide ? R.left - 12 : innerWidth - 12, y0 = 58, y1 = wide ? innerHeight - 12 : Math.max(y0 + 120, L.top - 12), w = Math.min(x1 - x0, (y1 - y0) * v.aspect), h = w / v.aspect, r = { x: Math.round(x0 + (x1 - x0 - w) / 2), y: Math.round(y0 + (y1 - y0 - h) / 2), w: Math.round(w), h: Math.round(h) };
    view.state.rect = r; F.hidden = false; F.style.left = r.x + 'px'; F.style.top = r.y + 'px'; F.style.width = r.w + 'px'; F.style.height = r.h + 'px'; const a = resOf(v);
    $('vpCaption').textContent = `${v.id} · ${v.name} · looking ${String(Math.round(v.bearing)).padStart(3, '0')}°, ${f1(v.hfov)}° × ${f1(a.vfov)}° · eye ${v.eye} m · ${a.summary.visible} of ${a.summary.of} turbines in view`; }
  /** Stand at the viewpoint (or go back to the model seen from the air). */
  function look(on) { const v = curVp(); on = !!(on && v && st.dem); st.looking = on; document.body.classList.toggle('looking', on); view.setViewpoint(on ? v : null); view.state.over = on ? 0 : 1; view.state.contour = on ? 0 : ($('tContours').checked ? 1 : 0);
    if (on && st.tool !== 'orbit') document.querySelector('[data-tool="orbit"]').click(); frameRect(); $('vpLook').textContent = on ? 'Leave the view' : 'Look from here'; }
  /** The rendering from a viewpoint, as an image: the camera is put there for one frame. */
  function capture(v, w) { const S = view.state, keep = { vp: S.vp, over: S.over, contour: S.contour }; view.setViewpoint(v); S.over = 0; S.contour = 0; let url = ''; try { url = view.snapshot(w || 2000, (w || 2000) / v.aspect); } finally { S.vp = keep.vp; S.over = keep.over; S.contour = keep.contour; } st.shots[v.id] = url; return url; }
  view.onViewChange = (cam) => { const v = curVp(); if (!v) return; v.bearing = +cam.bearing.toFixed(2); v.pitch = +cam.pitch.toFixed(2); v.hfov = +cam.hfov.toFixed(2); delete st.viewRes[v.id]; delete st.shots[v.id]; vpFill(); frameRect(); cancelAnimationFrame(vpRaf); vpRaf = requestAnimationFrame(() => { drawOverlay(); if (st.tab === 'views') render(); }); };
  const SEEN = { visible: 'seen', terrain: 'terrain', vegetation: 'forest' };
  function viewsTab(T) {
    const v = curVp(); if (!st.views.length || !v) return T.append(el('p', { text: 'No viewpoints yet. In step 8, choose “Add one” and click where the viewer stands, or place one at a dwelling. Each is the view of one person: a place, an eye height, a direction and a lens.' }));
    if (!st.turbines.length) return T.append(el('p', { text: 'Place turbines first (step 5): there is nothing to see yet.' }));
    const A = resOf(v), s = A.summary, wire = el('div', { class: 'wire' }), photo = st.photos[v.id]; wire.innerHTML = Drawings.wirelineSVG(dctx(), v, A, { theme: 'dark', windFrom: st.rose.prevailing, w: 250, cols: 360 });
    // a photograph taken from the spot: the machines are drawn on it, and the camera is turned until the model's skyline lies on the photograph's
    let montage = null; if (photo) { const pic = el('div', { class: 'wire' }); const mo = () => ({ windFrom: st.rose.prevailing, w: 250, photo, shaded: st.shaded, mask: st.behind ? st.masks[v.id] : null }); pic.innerHTML = Drawings.wirelineSVG(dctx(), v, A, { ...mo(), cols: 360, skyline: st.skyline !== false, labels: st.skyline !== false });
      const tick = (key, label, title) => el('label', { class: 'check', title }, el('input', { type: 'checkbox', checked: st[key] !== false, onchange: (e) => { st[key] = e.target.checked; render(); } }), ' ' + label);
      const nudge = (label, title, f) => el('button', { type: 'button', class: 'mini', text: label, title, 'aria-label': title, onclick: () => { f(v); Object.assign(v, Viewpoint.make(v)); vpChanged(); } });
      montage = [el('h3', { text: 'Photomontage' }), pic, el('div', { class: 'row nudge' }, nudge('◀', 'Turn 0.2° left', (q) => { q.bearing = (q.bearing - 0.2 + 360) % 360; }), nudge('▶', 'Turn 0.2° right', (q) => { q.bearing = (q.bearing + 0.2) % 360; }), nudge('▲', 'Tilt 0.1° up', (q) => { q.pitch += 0.1; }), nudge('▼', 'Tilt 0.1° down', (q) => { q.pitch -= 0.1; }), nudge('−', 'Narrow the field of view by 0.2°', (q) => { q.hfov -= 0.2; }), nudge('+', 'Widen the field of view by 0.2°', (q) => { q.hfov += 0.2; }),
          tick('skyline', 'Guide', 'The model’s skyline and the machines’ names, for matching the camera')),
        el('div', { class: 'row nudge' }, tick('shaded', 'Solid, sunlit machines', 'Towers, nacelles and blades as lit solids; off: plain lines'), tick('behind', 'Behind what stands in the photograph', 'Trees, roofs and anything else that stands against the sky in the photograph hide the machines behind them. Turn this off where machines stand in front of a hillside, not the sky.')),
        el('p', { class: 'note', text: 'Match the camera to the photograph: set the field of view of the lens it was taken with, then turn and tilt until the yellow line (the model’s skyline of ground and forest) lies on the photograph’s. The machines are then where they would be seen, at their true size, lit from where the sun stood (step 8), and hidden by the terrain, by the forest of the model, and by whatever stands against the sky in the photograph.' }),
        el('div', { class: 'links' }, el('a', { class: 'dl', href: '#', text: 'Save the photomontage (JPEG)', onclick: (e) => { e.preventDefault(); savePicture(v.id + '-photomontage.jpg', Drawings.wirelineSVG(dctx(), v, A, { ...mo(), skyline: false, labels: false, bare: true }), photo); } }), el('a', { class: 'dl', href: '#', text: 'As SVG', onclick: (e) => { e.preventDefault(); download(v.id + '-photomontage.svg', Drawings.wirelineSVG(dctx(), v, A, { ...mo(), skyline: false, labels: false }), 'image/svg+xml'); } }))]; }
    T.append(st.views.length > 1 ? el('div', { class: 'links' }, st.views.map((q, i) => el('a', { class: 'dl', href: '#', text: (i === st.vpi ? '▸ ' : '') + q.id, title: q.name, onclick: (e) => { e.preventDefault(); st.vpi = i; vpChanged(); render(); } }))) : null,
      el('h3', { text: `${v.id} · ${v.name}` }), montage, photo ? el('h3', { text: 'Wireline' }) : null, wire,
      el('p', { class: 'note', text: 'Wireline, in true perspective. Solid: seen. Broken red: hidden by terrain. Broken green: hidden by forest. Green lines are the canopy; the dashed grey line is the bare ground’s skyline.' }),
      el('dl', { class: 'tot' }, [['Looking', `${String(Math.round(v.bearing)).padStart(3, '0')}° from north, pitch ${f1(v.pitch)}°`], ['Field of view', `${f1(v.hfov)}° × ${f1(A.vfov)}°`], ['Eye', `${f1(A.eyeElev)} m (${v.eye} m above ${f1(A.groundElev)} m)`], ['Turbines in view', `${s.visible} of ${s.of}, ${s.inFrame} within the frame`], ['Hubs / blade tips seen', `${s.hubs} / ${s.tips}`], ['Wholly hidden', `${s.terrain} by terrain, ${s.vegetation} by forest`], ['Nearest in view', s.nearestM == null ? '—' : f0(s.nearestM) + ' m'], ['Arc of horizon occupied', s.visible ? f1(s.arcDeg) + '°' : '—']].flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })])),
      A.inForest && v.canopy !== false ? el('p', { class: 'note', text: `This spot is in forest. The view is taken from a clearing ${v.clearing} m across: forest nearer than that is not counted.` }) : null,
      table(['', 'Dist. m', 'Bearing', 'Hub', 'Tip', 'Rotor %', 'Tower %', 'Height °'], A.turbines.map((q) => [q.id, f0(q.distM), String(Math.round(q.bearing)).padStart(3, '0') + '°', badge(q.hub === 'visible', SEEN[q.hub], q.hub === 'vegetation'), badge(q.tip === 'visible', SEEN[q.tip], q.tip === 'vegetation'), f0(q.rotorPct), f0(q.towerPct), q.any ? f2(q.heightDeg) : '—']), { click: (i) => { if (!st.looking) view.lookAt(st.turbines[i].x, st.turbines[i].z, 1500); } }),
      el('div', { class: 'links' }, el('a', { class: 'dl', href: '#', text: st.looking ? 'Leave the view' : 'Look from here', onclick: (e) => { e.preventDefault(); look(!st.looking); render(); } }),
        el('a', { class: 'dl', href: '#', text: 'Save the rendering (JPEG)', onclick: (e) => { e.preventDefault(); downloadURL(v.id + '-rendering.jpg', capture(v, 2400)); } }),
        el('a', { class: 'dl', href: '#', text: 'Save the wireline (SVG)', onclick: (e) => { e.preventDefault(); download(v.id + '-wireline.svg', Drawings.wirelineSVG(dctx(), v, A, { windFrom: st.rose.prevailing, w: 250 }), 'image/svg+xml'); } }),
        el('a', { class: 'dl', href: '#', text: 'Figure sheet', onclick: (e) => { e.preventDefault(); capture(v); showSheets(Drawings.viewFigure(dctx(), v, A, { image: st.shots[v.id], photo, mask: st.behind ? st.masks[v.id] : null, shaded: st.shaded, windFrom: st.rose.prevailing }), 'Viewpoint ' + v.id); } })),
      el('p', { class: 'note', text: 'Rotor: the share of the swept disc in view, turned to face the viewer (the most that can show). Height: the angle the visible part stands in the view. The forest is the canopy height model taken as solid; the Earth’s curvature and refraction are allowed for. This is the geometry a photomontage is checked against, not a photomontage.' }));
  }

  /* ------------------------------------------------------------------------------------------------ photographs */
  /** What a JPEG says of itself (EXIF): { lat, lon, dir (° the camera faced), f35 (focal length as on 35 mm film), utc (ms) or local ('YYYY:MM:DD HH:MM:SS') }, or null. */
  function exif(buf) {
    try { const d = new DataView(buf); if (d.getUint16(0) !== 0xFFD8) return null; let p = 2;
      while (p + 4 < d.byteLength) { const m = d.getUint16(p), len = d.getUint16(p + 2); if (m === 0xFFE1 && d.getUint32(p + 4) === 0x45786966) { p += 10; break; } if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) return null; p += 2 + len; } if (p + 8 >= d.byteLength) return null;
      const T = p, le = d.getUint16(T) === 0x4949, u16 = (o) => d.getUint16(o, le), u32 = (o) => d.getUint32(o, le), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8];
      const ifd = (off) => { const o = {}; if (!off || T + off + 2 > d.byteLength) return o; const n = u16(T + off); for (let i = 0; i < n; i++) { const e = T + off + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), at = (size[type] || 1) * cnt > 4 ? T + u32(e + 8) : e + 8; if (at + (size[type] || 1) * cnt > d.byteLength) continue;
        if (type === 2) { let s = ''; for (let k = 0; k < cnt - 1; k++) s += String.fromCharCode(d.getUint8(at + k)); o[tag] = s; } else if (type === 3) o[tag] = u16(at); else if (type === 4) o[tag] = u32(at); else if (type === 5) { const a = []; for (let k = 0; k < cnt; k++) a.push(u32(at + k * 8) / (u32(at + k * 8 + 4) || 1)); o[tag] = cnt === 1 ? a[0] : a; } } return o; };
      const I0 = ifd(u32(T + 4)), E = ifd(I0[0x8769]), G = ifd(I0[0x8825]), out = {}, dms = (a, ref, neg) => (Array.isArray(a) && a.length === 3 ? (a[0] + a[1] / 60 + a[2] / 3600) * (ref === neg ? -1 : 1) : null);
      out.lat = dms(G[2], G[1], 'S'); out.lon = dms(G[4], G[3], 'W'); if (Number.isFinite(G[17])) out.dir = G[17]; if (E[0xA405] > 0) out.f35 = E[0xA405]; const loc = E[0x9003] || I0[0x0132];
      if (G[29] && Array.isArray(G[7])) { const q = G[29].split(':').map(Number); out.utc = Date.UTC(q[0], q[1] - 1, q[2], G[7][0], G[7][1], G[7][2]); }
      else if (loc && /^[+-]\d\d:\d\d/.test(E[0x9011] || '')) { const q = loc.split(/[: ]/).map(Number), z = E[0x9011], off = (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(4, 6)); out.utc = Date.UTC(q[0], q[1] - 1, q[2], q[3], q[4], q[5]) - off * 60000; }
      else if (loc) out.local = loc;
      return out.lat == null && out.dir == null && !out.f35 && !out.utc && !out.local ? null : out;
    } catch (e) { return null; }
  }
  /** A viewpoint takes from its photograph what the photograph knows: lens, direction, place (on a real site), and the sun of that hour. → what to tell the person, or '' */
  function fromPhoto(v, m, w, h) {
    if (!m) return ''; const said = [], d = st.dem;
    if (m.f35) { v.hfov = +(2 * Math.atan(43.27 / 2 / m.f35 * w / Math.hypot(w, h)) / Math.PI * 180).toFixed(1); said.push(`a ${f0(m.f35)} mm lens (${f1(v.hfov)}° across)`); }
    if (m.dir != null) { v.bearing = m.dir; said.push(`facing ${String(Math.round(m.dir)).padStart(3, '0')}° by the camera’s compass`); }
    let lat = d.lat, lon = d.lon;
    if (m.lat != null && m.lon != null) { const q = Site.projector(d.lat, d.lon).toXZ(m.lon, m.lat); if (d.real && Site.inside(d, q[0], q[1])) { v.x = q[0]; v.z = q[1]; lat = m.lat; lon = m.lon; said.push('taken at ' + m.lat.toFixed(5) + ', ' + m.lon.toFixed(5) + ': the viewpoint is moved there'); } else said.push('taken at ' + m.lat.toFixed(5) + ', ' + m.lon.toFixed(5) + (d.real ? ', which is outside this site' : ': read real elevations for that place (step 1) to stand there')); }
    let hour = null, day = null; if (m.utc != null) { const t = new Date(m.utc); day = Math.floor((m.utc - Date.UTC(t.getUTCFullYear(), 0, 0)) / 864e5); hour = ((t.getUTCHours() + t.getUTCMinutes() / 60 + lon / 15) % 24 + 24) % 24; }
    else if (m.local) { const q = m.local.split(/[: ]/).map(Number); day = Math.floor((Date.UTC(q[0], q[1] - 1, q[2]) - Date.UTC(q[0], 0, 0)) / 864e5); hour = q[3] + q[4] / 60 - 1; } // clock time, taken as an hour ahead of the sun (summer time): rough
    if (hour != null) { const s = Impact.sun(lat, day, hour); if (s.el > 0) { v.sunAz = Math.round(s.az); v.sunEl = Math.round(s.el); said.push(`the sun then stood at ${String(v.sunAz).padStart(3, '0')}°, ${v.sunEl}° up` + (m.utc == null ? ' (from the clock time: check it)' : '')); } }
    return said.length ? 'From the photograph: ' + said.join('; ') + '.' : '';
  }
  /**
   * Where the sky is in a photograph, as a picture (white: sky): grown down from the top edge through whatever is like its
   * neighbour and is not dark. What stands against the sky (trees, roofs, poles) is left black, and hides a machine behind it.
   */
  function skyMask(src) {
    const W = Math.min(900, src.width), H = Math.round(src.height * W / src.width), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(src, 0, 0, W, H); const im = g.getImageData(0, 0, W, H), D = im.data, sky = new Uint8Array(W * H), Q = new Int32Array(W * H); let a = 0, b = 0;
    const lum = (k) => 0.3 * D[k * 4] + 0.59 * D[k * 4 + 1] + 0.11 * D[k * 4 + 2], like = (p, q) => Math.abs(D[p * 4] - D[q * 4]) + Math.abs(D[p * 4 + 1] - D[q * 4 + 1]) + Math.abs(D[p * 4 + 2] - D[q * 4 + 2]) < 20;
    // the top row is sky where it is bright or blue; if none of it is, there is no sky to find
    for (let x = 0; x < W; x++) if (lum(x) > 90 || D[x * 4 + 2] > D[x * 4] + 20) { sky[x] = 1; Q[b++] = x; }
    while (a < b) { const p = Q[a++], x = p % W, y = (p / W) | 0; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && !sky[q] && like(p, q) && (lum(q) > 70) && D[q * 4 + 2] >= D[q * 4 + 1] - 12) { sky[q] = 1; Q[b++] = q; } }
    for (let k = 0; k < W * H; k++) { const v = sky[k] ? 255 : 0; D[k * 4] = D[k * 4 + 1] = D[k * 4 + 2] = v; D[k * 4 + 3] = 255; } g.putImageData(im, 0, 0);
    // a little softness at the edge, so that a machine does not end on a saw-tooth
    const o = document.createElement('canvas'); o.width = W; o.height = H; const og = o.getContext('2d'); og.filter = 'blur(0.7px)'; og.drawImage(c, 0, 0); return o.toDataURL('image/png');
  }
  /** A drawing with a photograph in it, saved as a picture of the photograph's own size. */
  function savePicture(name, svg, photo) {
    const ph = new Image(); ph.onload = () => { const im = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); im.onload = () => { const c = document.createElement('canvas'); c.width = ph.naturalWidth; c.height = ph.naturalHeight; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); downloadURL(name, c.toDataURL('image/jpeg', 0.92)); }; im.onerror = () => { URL.revokeObjectURL(url); toast('The picture could not be drawn: save it as SVG.'); }; im.src = url; }; ph.src = photo;
  }

  /* ------------------------------------------------------------------------------------------------ drawings, and layers for OZONE GIS */
  function showSheets(sheets, title) {
    if (!sheets.length) return toast('There is nothing to draw yet.'); const html = Drawings.document(sheets, dctx(), title), w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); } else { download('wind-farm-drawings.html', html, 'text/html'); toast('The browser blocked the new window, so the drawings were saved as a file: open it and print to PDF.'); }
  }
  function drawings(kind) {
    if (!st.dem) return toast('There is no site yet.'); if (kind !== 'dwgViews' && !st.civil) return toast('Design the roads and pads first (step 6).'); if (st.stale.civil && kind !== 'dwgViews') toast('The layout has changed since the roads were designed: these drawings show the roads as they were.');
    const ctx = dctx(), scale = +$('dwgScale').value || 5000, wf = st.rose.prevailing;
    if (kind === 'dwgViews' || kind === 'dwgAll') for (const v of st.views) if (st.turbines.length) capture(v);
    if (kind === 'dwgViews') { if (!st.views.length) return toast('Add a viewpoint first (step 8).'); return showSheets(st.views.flatMap((v) => Drawings.viewFigure(ctx, v, resOf(v), { image: st.shots[v.id], photo: st.photos[v.id], mask: st.behind ? st.masks[v.id] : null, shaded: st.shaded, windFrom: wf })), 'Viewpoint figures'); }
    if (kind === 'dwgPlan') return showSheets(Drawings.general(ctx, { tiles: Drawings.tiles(ctx, scale, { w: 396, h: 250 }) }).concat(Drawings.planSeries(ctx, { scale })), 'Plan view series');
    if (kind === 'dwgProfiles') return showSheets(Drawings.planProfile(ctx, {}), 'Plan and profile');
    showSheets(Drawings.set(ctx, { scale, images: st.shots, photos: st.photos, masks: st.behind ? st.masks : null, windFrom: wf }), 'Drawing set');
  }
  function exportGIS() {
    if (!st.dem) return toast('There is no site yet.'); const files = GIS.bundle({ parcelsHit: parcelsHit(), dem: st.dem, machine: st.machine, turbines: st.turbines, energy: st.energy, spacing: st.spacing, civil: st.civil, impact: st.impact, views: st.views, viewResults: Object.fromEntries(st.views.map((v) => [v.id, resOf(v)])), rose: st.rose, version: self.OZONE_VERSION || '' });
    download('wind-farm-ozone-gis.zip', GIS.zip(files), 'application/zip'); toast(`${files.length - 2} layers written as GeoJSON (WGS 84), one to a file, with a manifest.` + (st.dem.real ? '' : ' This is a generated site: its coordinates are nominal, not a real place.') + (st.civil ? '' : ' Roads and pads are not in it: they have not been designed.'));
  }

  function exportCAD(kind) {
    if (!st.civil && !st.turbines.length) return toast('There is nothing to export yet: place turbines and design the roads.'); const state = { dem: st.dem, machine: st.machine, turbines: st.turbines, civil: st.civil, views: st.views, version: self.OZONE_VERSION || '' }, u = GIS.utm(st.dem.lon, st.dem.lat);
    if (kind === 'landxml') download('wind-farm.xml', GIS.landxml(state), 'application/xml'); else download('wind-farm.dxf', GIS.dxf(state, { interval: 5 }), 'application/dxf');
    toast((kind === 'landxml' ? 'LandXML 1.2: each road an alignment with its profile, the pads and daylight lines as features.' : 'DXF: 3D polylines on named layers, with 5 m contours.') + ` Metres on UTM zone ${u.zone}${u.south ? 'S' : 'N'} (WGS 84).` + (st.dem.real ? '' : ' This is a generated site: its coordinates are nominal.') + (st.civil ? '' : ' Roads and pads are not in it: they have not been designed.'));
  }

  /* ------------------------------------------------------------------------------------------------ files */
  function download(name, data, type) { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type: type || 'application/json' })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  function downloadURL(name, url) { const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); }
  const inputs = () => Object.fromEntries([...document.querySelectorAll('#left input[id], #left select[id]')].filter((i) => i.type !== 'file').map((i) => [i.id, i.type === 'checkbox' ? i.checked : i.value]));
  function project() { const d = st.dem; return { app: 'ozone-windsim', version: 1, saved: new Date().toISOString(), source: st.src, site: d.real ? { lat: d.lat, lon: d.lon, sizeKm: d.size / 1000 } : d.synthetic, inputs: inputs(), constraints: d.constraints, receptors: d.receptors.map(({ id, name, x, z }) => ({ id, name, x, z })), entrance: d.entrance, turbines: st.turbines.map(({ id, x, z }) => ({ id, x, z })), overrides: st.over, views: st.views, photos: st.photos, parcels: d.parcels || null, parcelSource: d.parcelSource || null, area: d.area || null }; }
  async function openProject(file) {
    const p = JSON.parse(await file.text()); if (p.app !== 'ozone-windsim') throw new Error('Not a Wind Farm Simulator project');
    for (const id in p.inputs || {}) { const i = $(id); if (!i) continue; if (i.type === 'checkbox') i.checked = !!p.inputs[id]; else i.value = p.inputs[id]; }
    setSource(p.source === 'real' ? 'real' : 'syn'); await makeSite(); const d = st.dem; d.constraints = p.constraints || []; d.receptors = p.receptors || []; d.entrance = p.entrance || d.entrance; d.area = p.area || null; d.parcels = p.parcels || null; d.parcelSource = p.parcelSource || null; st.showParcels = !!d.parcels; st.turbines = p.turbines || [];
    st.over = { pads: { ...((p.overrides || {}).pads || {}) }, roads: { ...((p.overrides || {}).roads || {}) } }; st.views = (p.views || []).map((v) => Viewpoint.make(v)); st.vpi = st.views.length ? 0 : -1; st.photos = { ...(p.photos || {}) }; st.masks = {}; for (const id of Object.keys(st.photos)) { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); st.masks[id] = skyMask(c); if (st.tab === 'views') render(); }; im.src = st.photos[id]; }
    drawLayers(); computeWind(); toast('Project opened. The roads and the assessment are run again from steps 6 and 7' + (Object.keys(st.over.pads).length + Object.keys(st.over.roads).length ? ', with the elevations that were set by hand.' : '.'));
  }
  function geojson() {
    const d = st.dem, P = Site.projector(d.lat, d.lon), pt = (x, z) => { const c = P.toLonLat(x, z); return [+c[0].toFixed(7), +c[1].toFixed(7)]; }, F = [], t = st.machine, feat = (geometry, properties) => F.push({ type: 'Feature', properties, geometry });
    st.turbines.forEach((p, i) => feat({ type: 'Point', coordinates: pt(p.x, p.z) }, { kind: 'turbine', id: p.id, machine: t.name, mw: t.mw, hub_m: t.hub, rotor_m: t.d, ground_m: +Site.height(d, p.x, p.z).toFixed(1), net_mwh: st.energy ? Math.round(st.energy.per[i].net) : null, wake_loss_pct: st.energy ? +st.energy.per[i].wakeLossPct.toFixed(2) : null, local_x: +p.x.toFixed(1), local_z: +p.z.toFixed(1) }));
    if (st.civil) { for (const r of st.civil.roads) feat({ type: 'LineString', coordinates: r.x.map((x, i) => pt(x, r.z[i]).concat(+r.grade[i].toFixed(2))) }, { kind: 'road', id: r.id, from: r.from, to: r.to, length_m: Math.round(r.lengthM), max_grade_pct: +r.maxGradePct.toFixed(1), cut_m3: Math.round(r.cutM3), fill_m3: Math.round(r.fillM3), crossings: r.crossings });
      for (const p of st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : [])) feat({ type: 'Polygon', coordinates: [p.corners.concat([p.corners[0]]).map((c) => pt(c[0], c[1]))] }, { kind: p.turbine ? 'crane_pad' : 'yard', id: p.id, turbine: p.turbine || null, elevation_m: +p.elev.toFixed(2), set_by_hand: !!p.fixed, cut_m3: Math.round(p.cutM3), fill_m3: Math.round(p.fillM3) }); }
    d.receptors.forEach((r, i) => feat({ type: 'Point', coordinates: pt(r.x, r.z) }, { kind: 'dwelling', id: r.id, noise_dba: st.impact && st.impact.recs[i] ? +st.impact.recs[i].dB.toFixed(1) : null, flicker_h_yr: st.impact && st.impact.flicker[i] ? +st.impact.flicker[i].hours.toFixed(1) : null }));
    if (d.entrance) feat({ type: 'Point', coordinates: pt(d.entrance.x, d.entrance.z) }, { kind: 'entrance' });
    return { type: 'FeatureCollection', name: 'OZONE wind farm design', note: d.real ? 'WGS 84' : 'A generated site: coordinates are the site laid on a nominal origin (' + d.lat + ', ' + d.lon + '); local_x and local_z are metres east and south of the site centre.', features: F };
  }
  function csv() { const d = st.dem, P = Site.projector(d.lat, d.lon); return 'id,lon,lat,x_east_m,z_south_m,ground_m,hub_m,wind_ms,gross_mwh,net_mwh,wake_loss_pct,nearest_D\n' + st.turbines.map((p, i) => { const c = P.toLonLat(p.x, p.z), e = st.energy.per[i]; return [p.id, c[0].toFixed(7), c[1].toFixed(7), f1(p.x), f1(p.z), f1(e.elev), st.machine.hub, f2(e.speed), f0(e.gross).replace(/\D/g, ''), f0(e.net).replace(/\D/g, ''), f2(e.wakeLossPct), fin(st.spacing[i].nearestD) ? f2(st.spacing[i].nearestD) : ''].join(','); }).join('\n'); }
  function report() {
    const d = st.dem, E = st.energy, C = st.civil, I = st.impact, t = st.machine, w = window.open('', '_blank'); if (!w) return toast('The browser blocked the report window.');
    const rows = (a) => a.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join(''), tb = (head, body) => `<table><thead><tr>${head.map((h) => '<th>' + esc(h) + '</th>').join('')}</tr></thead><tbody>${rows(body)}</tbody></table>`;
    let h = `<!doctype html><meta charset="utf-8"><title>Wind farm design · ${esc(d.name)}</title><style>body{font:13px/1.5 system-ui,sans-serif;max-width:860px;margin:30px auto;padding:0 20px;color:#14211d}h1{font-size:22px}h2{font-size:15px;margin-top:26px;border-bottom:1px solid #ccc;padding-bottom:3px}table{border-collapse:collapse;width:100%;font-size:12px;margin:8px 0}th,td{border-bottom:1px solid #ddd;padding:3px 6px;text-align:right}th:first-child,td:first-child{text-align:left}small,.n{color:#567}img{width:100%;border:1px solid #ccc}</style>
      <h1>Wind farm design: ${esc(d.name)}</h1><p class="n">OZONE Wind Farm Simulator ${esc(self.OZONE_VERSION || '')} · ${new Date().toISOString().slice(0, 10)} · ${esc(d.source || 'generated terrain')} · ${f1(d.size / 1000)} km square · preliminary, for comparison of layouts</p><img src="${ov.toDataURL('image/jpeg', 0.8)}" alt="Plan" style="background:#3b4a3a">`;
    if (E) h += `<h2>Energy</h2>${tb(['Machines', 'Capacity MW', 'Gross GWh/yr', 'Wake loss %', 'Net GWh/yr', 'Net capacity factor %'], [[st.turbines.length + ' × ' + t.name, f1(E.capacityMW), f1(E.grossMWh / 1000), f1(E.wakeLossPct), f1(E.netMWh / 1000), f1(E.cfNet * 100)]])}<p class="n">Wind from ${f0(st.rose.prevailing)}° prevailing, ${f1(st.rose.mean)} m/s mean at hub height, Weibull k ${f1(st.rose.k)}. N.O. Jensen wake model, k = 0.075.</p>${tb(['Turbine', 'Ground m', 'Wind m/s', 'Net GWh', 'Wake %', 'Nearest D'], st.turbines.map((p, i) => [p.id, f0(E.per[i].elev), f1(E.per[i].speed), f2(E.per[i].net / 1000), f1(E.per[i].wakeLossPct), fin(st.spacing[i].nearestD) ? f1(st.spacing[i].nearestD) : '—']))}`;
    if (C) { const q = C.totals; h += `<h2>Roads and pads${st.stale.civil ? ' (out of date)' : ''}</h2>${tb(['Roads km', 'Max grade %', 'Tightest radius m', 'Crossings', 'Cut m³', 'Fill m³', 'Aggregate m³', 'Cleared ha'], [[f2(q.roadM / 1000), f1(q.maxGradePct), fin(q.minRadiusM) ? f0(q.minRadiusM) : '—', q.crossings, f0(q.earthCutM3), f0(q.earthFillM3), f0(q.aggregateM3), f1(q.clearHa)]])}${tb(['Road', 'From', 'To', 'Length m', 'Max %', 'Cut m³', 'Fill m³'], C.roads.map((r) => [r.id, r.from, r.to, f0(r.lengthM), f1(r.maxGradePct), f0(r.cutM3), f0(r.fillM3)]))}`; }
    if (I && I.recs.length) h += `<h2>Neighbours${st.stale.impact ? ' (out of date)' : ''}</h2>${tb(['Dwelling', 'Nearest machine m', 'dB(A)', 'Limit', 'Machines visible', 'Flicker h/yr', 'Flicker min/day'], I.recs.map((r, i) => [r.name, f0(r.nearestM), f1(r.dB), r.limit, I.visRecs[i].seen + ' of ' + I.visRecs[i].of, f0(I.flicker[i].hours), f0(I.flicker[i].maxMinutes)]))}`;
    const iss = allIssues(); h += `<h2>To resolve</h2>${iss.length ? '<ul>' + iss.map((i) => '<li>' + esc(i.text) + '</li>').join('') + '</ul>' : '<p>Nothing in what has been run.</p>'}<h2>Land</h2>${tb(['Land', 'ha'], st.build.reasons.filter((r) => r.cells).map((r) => [r.name, f0(r.ha)]))}
      <p class="n">Generic machines and power curves; a terrain-exposure wind model, not a flow model or measurements; typical transport criteria, not a supplier's specification; ISO 9613-2 broadband noise; worst-case flicker. Not for financing, permitting or construction.</p>`;
    w.document.write(h); w.document.close();
  }

  /* ------------------------------------------------------------------------------------------------ by hand */
  const TOOL_NOTE = { orbit: 'Drag to turn, right-drag or Shift-drag to pan, wheel to zoom.', move: 'Click a machine, then click where it should stand.', add: 'Click the terrain to stand a machine there.', remove: 'Click a machine to take it away.', dwelling: 'Click the terrain to add a dwelling: it is given the dwelling setback and assessed for noise and flicker.', entrance: 'Click where the site is entered from the public road.', grade: 'Click a pad to set its finished elevation, or a road to choose a station on it.', viewpoint: 'Click where the viewer stands.' };
  const nearest = (x, z) => { let b = -1, bd = 300; st.turbines.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = i; } }); return b; };
  view.onPick = (hit) => {
    const tool = st.tool, d = st.dem; if (!d || tool === 'orbit' || st.busy) return;
    if (tool === 'viewpoint') return addView(hit.x, hit.z);
    if (tool === 'grade') { const C = st.civil; if (!C) return toast('Design the roads and pads first (step 6).');
      const pad = C.pads.concat(C.yard ? [C.yard] : []).find((p) => Site.inRing(p.corners, hit.x, hit.z)); st.tab = 'civil';
      if (pad) { render(); const i = document.querySelector(`input[data-pad="${Civil.padKey(pad)}"]`); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); } return; }
      let best = -1, bs = 0, bd = 80; C.roads.forEach((r, ri) => { for (let i = 0; i < r.s.length; i++) { const q = Math.hypot(r.x[i] - hit.x, r.z[i] - hit.z); if (q < bd) { bd = q; best = ri; bs = r.s[i]; } } });
      if (best < 0) return toast('Click on a pad or on a road.'); st.road = best; st.profS = bs; render(); const c = document.querySelector('#tab .cps'); if (c) c.scrollIntoView({ block: 'center' }); return; }
    if (tool === 'move') { if (view.state.selected < 0) { view.state.selected = nearest(hit.x, hit.z); return render(); } const p = st.turbines[view.state.selected]; p.x = hit.x; p.z = hit.z; view.state.selected = -1; }
    else if (tool === 'add') st.turbines.push({ id: 'T' + (st.turbines.reduce((m, p) => Math.max(m, parseInt(String(p.id).slice(1), 10) || 0), 0) + 1), x: hit.x, z: hit.z });
    else if (tool === 'remove') { const i = nearest(hit.x, hit.z); if (i < 0) return; st.turbines.splice(i, 1); }
    else if (tool === 'dwelling') { const r = { id: 'R' + (d.receptors.length + 1), name: 'Dwelling ' + (d.receptors.length + 1), x: hit.x, z: hit.z }; d.receptors.push(r); let L = d.constraints.find((l) => l.cat === 'dwelling'); if (!L) { L = Site.layer('dwelling', []); d.constraints.push(L); drawLayers(); } L.features.push({ t: 'point', pts: [[hit.x, hit.z]] }); L.rev = (L.rev || 0) + 1; st.build = Layout.buildable(d, cfg(), st.machine); }
    else if (tool === 'entrance') d.entrance = { x: hit.x, z: hit.z, byHand: true };
    st.layoutInfo = null; invalidate('layout'); evaluate();
  };

  /* ------------------------------------------------------------------------------------------------ wiring */
  function setSource(s) { st.src = s; $('srcSyn').classList.toggle('on', s === 'syn'); $('srcReal').classList.toggle('on', s === 'real'); $('synBox').hidden = s !== 'syn'; $('realBox').hidden = s !== 'real'; }
  function init() {
    $('version').textContent = self.OZONE_VERSION ? 'v' + self.OZONE_VERSION : '';
    $('machine').append(...Wind.TURBINES.map((t) => el('option', { value: t.id, text: t.name, selected: t.id === 'g50-145' })));
    $('impCat').append(...Object.entries(Site.CATS).filter(([k]) => k !== 'road').map(([k, c]) => el('option', { value: k, text: c.name + (c.kind === 'soft' ? ' (soft)' : '') })));
    $('srcSyn').onclick = () => setSource('syn'); $('srcReal').onclick = () => setSource('real');
    $('npClose').onclick = () => { $('np').hidden = true; npMode(null); }; $('npReal').onclick = () => npKind('real'); $('npSyn').onclick = () => npKind('syn'); $('npOpen').onclick = () => { $('np').hidden = true; $('projFile').click(); };
    $('npExtent').onclick = () => { if (!np.map) return; npMode(null); const b = np.map.getBounds(); npArea([[[b.getWest(), b.getSouth()], [b.getEast(), b.getSouth()], [b.getEast(), b.getNorth()], [b.getWest(), b.getNorth()]]], "the map's extent"); };
    $('npRect').onclick = () => npMode(np.mode === 'rect' ? null : 'rect'); $('npPoly').onclick = () => npMode(np.mode === 'poly' ? null : 'poly'); $('npFile').onclick = () => $('npFileIn').click();
    $('npFileIn').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) npLoad(f).catch((x) => toast(x.message || String(x))); };
    const go = () => { const m = $('npGoto').value.match(/(-?\d+(?:\.\d+)?)[^\d-]+(-?\d+(?:\.\d+)?)/); if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return toast('Give a latitude and a longitude, as 44.954, -63.590.'); if (np.map) np.map.setView([+m[1], +m[2]], 13); }; $('npGo').onclick = go; $('npGoto').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    $('npRead').onclick = () => npRead(); $('npBack').onclick = () => { npStep(0); npKind(np.kind); }; $('npNext').onclick = () => npStep(2); $('npBack2').onclick = () => npStep(1); $('npStart').onclick = () => npStart().catch((x) => toast(x.message || String(x)));
    $('npTurFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) guard(() => npTurbines(f)); };
    $('npExag').oninput = (e) => setExag(+e.target.value); $('tExag').onchange = (e) => setExag(+e.target.value);
    document.querySelectorAll('input[name=npWay]').forEach((r) => { r.onchange = () => { $('npMWBox').hidden = r.value !== 'auto'; $('npStart').textContent = r.value === 'own' ? 'Choose the file…' : 'Start'; }; });
    $('genSite').onclick = () => guard(newSite); $('getSite').onclick = () => guard(newSite); $('getWater').onclick = () => guard(() => fetchWater()); $('getParcels').onclick = () => guard(fetchParcels); $('showParcels').onchange = (e) => { st.showParcels = e.target.checked; drawOverlay(); }; $('runAll').onclick = () => guard(runAll); $('runLayout').onclick = () => guard(runLayout); $('runCivil').onclick = () => guard(runCivil); $('runImpact').onclick = () => guard(runImpact);
    for (const id of ['prev', 'mean', 'wk', 'spread', 'second', 'machine', 'target']) $(id).addEventListener('change', () => { if (!st.dem) return machineChanged(); invalidate('wind'); computeWind(); });
    for (const id of ['maxSlope', 'spA', 'spC', 'avoid', 'noiseLimit']) $(id).addEventListener('change', () => { if (!st.dem) return; st.build = Layout.buildable(st.dem, cfg(), st.machine); evaluate(); });
    $('overlay').onchange = (e) => { st.overlay = e.target.value; drawOverlay(); if ((st.overlay === 'noise' || st.overlay === 'vis') && !st.impact) toast('Run the assessment (step 7) to see this map.'); };
    $('vHome').onclick = () => view.home(); $('vPlan').onclick = () => view.plan();
    $('vExplore').onclick = () => exploreSite();
    $('tTrees').onchange = (e) => { view.state.showTrees = e.target.checked; }; $('tLabels').onchange = (e) => { view.state.showLabels = e.target.checked; }; $('tContours').onchange = (e) => { view.state.contour = e.target.checked && !st.looking ? 1 : 0; }; $('tHull').onchange = (e) => { view.state.showHull = e.target.checked; };
    $('vHome').addEventListener('click', () => look(false)); $('vPlan').addEventListener('click', () => look(false));
    $('clearGrades').onclick = () => { if (!Object.keys(st.over.pads).length && !Object.keys(st.over.roads).length) return toast('No elevation is set by hand.'); st.over = { pads: {}, roads: {} }; regrade(); };
    // viewpoints
    $('vpLens').append(el('option', { value: '', text: 'Other' }), ...Viewpoint.LENSES.map((l) => el('option', { value: l.id, text: l.name })));
    $('vpSel').onchange = (e) => { st.vpi = +e.target.value; vpChanged(); render(); };
    $('vpFrom').onchange = (e) => { const r = st.dem && st.dem.receptors[+e.target.value]; if (e.target.value === '' || !r) return; addView(r.x, r.z, r.name); };
    const vpSet = (id, key, read) => $(id).addEventListener('change', (e) => { const v = curVp(); if (!v) return; Object.assign(v, Viewpoint.make({ ...v, [key]: read(e.target) })); vpChanged(); });
    vpSet('vpName', 'name', (i) => i.value.trim() || 'Viewpoint'); vpSet('vpEye', 'eye', (i) => +i.value); vpSet('vpBearing', 'bearing', (i) => +i.value); vpSet('vpPitch', 'pitch', (i) => +i.value); vpSet('vpFov', 'hfov', (i) => +i.value); vpSet('vpAspect', 'aspect', (i) => +i.value); vpSet('vpClear', 'clearing', (i) => +i.value); vpSet('vpCanopy', 'canopy', (i) => i.checked);
    $('vpLens').onchange = (e) => { const l = Viewpoint.LENSES.find((q) => q.id === e.target.value), v = curVp(); if (!l || !v) return; v.hfov = l.hfov; vpChanged(); };
    $('vpAim').onclick = () => { const v = curVp(); if (!v) return; if (!st.turbines.length) return toast('Place turbines first (step 5).'); const a = Viewpoint.aim(st.dem, st.turbines, st.machine, v); v.bearing = a.bearing; v.pitch = a.pitch; if (a.spread + 8 > v.hfov) toast(`The turbines span ${f0(a.spread)}° from here: wider than this ${f0(v.hfov)}° view. Choose a wider lens to take them all in.`); vpChanged(); };
    $('vpLook').onclick = () => { look(!st.looking); if (st.tab === 'views') render(); }; $('vpExit').onclick = () => { look(false); if (st.tab === 'views') render(); };
    $('vpShot').onclick = () => { const v = curVp(); if (v) downloadURL(v.id + '-rendering.jpg', capture(v, 2400)); };
    $('vpPhoto').onclick = () => $('vpPhotoFile').click(); $('vpPhotoDel').onclick = () => { const v = curVp(); if (!v) return; delete st.photos[v.id]; delete st.masks[v.id]; vpFill(); render(); };
    vpSet('vpSunAz', 'sunAz', (i) => (i.value === '' ? null : +i.value)); vpSet('vpSunEl', 'sunEl', (i) => (i.value === '' ? 35 : +i.value));
    $('vpPhotoFile').onchange = (e) => { const f = e.target.files[0], v = curVp(); e.target.value = ''; if (!f || !v) return; const img = new Image(), url = URL.createObjectURL(f); let meta = null; f.arrayBuffer().then((b) => { meta = exif(b); }).catch(() => {});
      img.onerror = () => { URL.revokeObjectURL(url); toast('That file could not be read as a picture.'); };
      img.onload = () => { const k = Math.min(1, 2400 / img.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        st.photos[v.id] = c.toDataURL('image/jpeg', 0.86); st.masks[v.id] = skyMask(c); v.aspect = +(c.width / c.height).toFixed(4); const said = fromPhoto(v, meta, c.width, c.height); Object.assign(v, Viewpoint.make(v)); st.tab = 'views'; vpChanged(); render(); toast('The frame now has the photograph’s shape. ' + (said || 'It carries no record of its lens, place or time: set the field of view of the lens it was taken with (a phone’s main camera is about 69° across), and where the sun stood.') + ' Then turn the camera until the skylines agree.'); };
      img.src = url; };
    $('vpDel').onclick = () => { const v = curVp(); if (!v) return; st.views.splice(st.vpi, 1); delete st.viewRes[v.id]; delete st.shots[v.id]; delete st.photos[v.id]; st.vpi = Math.min(st.vpi, st.views.length - 1); look(false); vpChanged(); render(); };
    addEventListener('resize', frameRect);
    for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => { st.tool = st.tool === b.dataset.tool ? 'orbit' : b.dataset.tool; view.state.selected = -1; for (const o of document.querySelectorAll('[data-tool]')) o.classList.toggle('on', o.dataset.tool === st.tool); $('toolNote').textContent = TOOL_NOTE[st.tool]; $('view').style.cursor = st.tool === 'orbit' ? '' : 'crosshair'; };
    $('impBtn').onclick = () => (st.dem ? $('impFile').click() : toast('Make or read a site first.')); $('impFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) guard(() => importFile(f)); };
    $('fileBtn').onclick = () => { $('fileMenu').hidden = !$('fileMenu').hidden; }; document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu')) $('fileMenu').hidden = true; });
    $('projFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) guard(() => openProject(f)); };
    $('fileMenu').onclick = (e) => { const a = e.target.dataset.act; if (!a) return; $('fileMenu').hidden = true; if (a === 'open') return $('projFile').click(); if (a === 'new') return newProject(); if (!st.dem) return toast('There is no site yet.');
      if (a === 'save') download('wind-farm.o3wind', JSON.stringify(project())); else if (a === 'gis') exportGIS(); else if (a === 'landxml' || a === 'dxf') exportCAD(a); else if (a.startsWith('dwg')) drawings(a); else if (a === 'geojson') download('wind-farm-design.geojson', JSON.stringify(geojson(), null, 1), 'application/geo+json'); else if (a === 'csv') { if (!st.energy) return toast('There is no layout yet.'); download('turbines.csv', csv(), 'text/csv'); } else if (a === 'report') report(); };
    machineChanged(); view.setSun(48, 215); view.start();
    fetch('structures/index.json').then((r) => r.json()).then((j) => { const def = (j.models || []).find((s) => s.id === 'wind_turbine'); return view.loadModel('structures/wind_turbine_lod1.glb', St, def && def.colors); }).catch((e) => { console.error(e); toast('The turbine model could not be read: ' + (e.message || e)); });
    guard(makeSite).then(() => { if (!/[?&]nonew\b/.test(location.search)) newProject(); });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  st.api = { np, newProject, npArea, npRead, npStep, npStart, setExag, overlay: ov, fetchWater, fetchParcels, parcelsHit, parcelCSV, newSite, makeSite, runAll, runLayout, runCivil, runImpact, regrade, setPad, setPins, addView, look, capture, drawings, exportGIS, dctx, exif, fromPhoto, skyMask, project, geojson, csv, view, drawOverlay, render };
  init();
})();
