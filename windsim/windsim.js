/* OZONE Wind Farm Simulator — the page: the steps down the left, the site in the middle, the results on the right.
 *
 *   1 site  →  2 wind  →  3 machine and capacity  →  4 constraints  →  5 layout  →  6 roads and pads  →  7 assessment
 *
 * Each step is a pure module (site.js, wind.js, layout.js, civil.js, impact.js); this file reads the inputs, runs them,
 * draws the plan that is draped on the ground (view.js), fills the tables and writes the files. A change upstream marks
 * what follows it as out of date rather than silently leaving old numbers on the screen.
 */
(function () {
  'use strict';
  const Site = self.WindSite, Wind = self.WindModel, Layout = self.WindLayout, Civil = self.WindCivil, Impact = self.WindImpact, Geo = self.HRDEMGeo, Lidar = self.OzoneLidar, St = self.OzoneStructures;
  const $ = (id) => document.getElementById(id), num = (id) => parseFloat($(id).value);
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f0 = (v) => Math.round(v).toLocaleString('en-CA'), f1 = (v) => (+v).toFixed(1), f2 = (v) => (+v).toFixed(2), fin = (v) => Number.isFinite(v);
  const SEQ = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'], rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], SEQ_RGB = SEQ.map(rgb);
  const ramp = (t) => { const q = Math.max(0, Math.min(0.9999, t)) * (SEQ_RGB.length - 1), i = Math.floor(q), a = SEQ_RGB[i], b = SEQ_RGB[i + 1], u = q - i; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };

  const st = { dem: null, rose: null, sp: null, res: null, machine: null, build: null, turbines: [], energy: null, audit: null, spacing: null, civil: null, impact: null, overlay: 'plan', tool: 'orbit', tab: 'summary', road: -1, layoutInfo: null, stale: { civil: false, impact: false }, src: 'syn', busy: false };
  self.WindSim = st; // for the console, and the tests that drive the page

  const view = self.WindView.create($('view'), $('labels'));
  const ov = document.createElement('canvas'); ov.width = ov.height = 2048;

  /* ------------------------------------------------------------------------------------------------ status */
  const status = (text) => { $('status').hidden = !text; $('status').textContent = text || ''; };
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
    if (from === 'site') { st.civil = null; st.impact = null; st.stale = { civil: false, impact: false }; view.setCivil(null); }
  }
  function computeWind() {
    if (!st.dem) return; machineChanged();
    st.rose = Wind.rose({ prevailing: num('prev'), mean: num('mean'), k: num('wk'), spread: num('spread'), secondary: num('second') });
    st.sp = Wind.speedups(st.dem, st.rose); st.res = Wind.resource(st.dem, st.rose, st.sp, st.machine); st.build = Layout.buildable(st.dem, cfg(), st.machine);
    drawRose(); evaluate();
  }
  /** The layout as it stands, measured again: after a move by hand, or a change of wind or machine. */
  function evaluate() {
    const P = st.turbines; view.setMarkers({ receptors: st.dem.receptors, entrance: st.dem.entrance });
    if (P.length) { st.energy = Wind.energy(st.dem, P, st.machine, st.rose, st.sp, { losses: 0.08 }); st.audit = Layout.audit({ dem: st.dem, rose: st.rose, turbine: st.machine, cfg: cfg(), build: st.build }, P); st.spacing = Wind.spacing(P, st.machine, st.rose.prevailing); P.forEach((p, i) => { p.bad = !st.audit[i].ok; }); }
    else { st.energy = null; st.audit = null; st.spacing = null; }
    view.setTurbines(P, st.machine, st.rose.prevailing); drawOverlay(); render();
  }
  async function makeSite() {
    if (st.src === 'syn') await step('Making the ground: noise, rivers, rain and slumping…', () => { st.dem = Site.synthetic({ seed: num('seed'), sizeKm: num('sizeKm'), relief: num('relief'), shape: $('shape').value }); });
    else { await loadLibs(); st.dem = await Site.fetchReal({ lat: num('lat'), lon: num('lon'), sizeKm: num('realKm'), lidar: Lidar, libs: { GeoTIFF: self.GeoTIFF, proj4: self.proj4 }, status });
      st.dem.entrance = { x: 0, z: st.dem.half - 150 };
      if (st.dem.skipped.length) toast('Read from ' + st.dem.source + '. Finer sources did not answer: ' + st.dem.skipped.join(' · ')); }
    siteReady();
  }
  function siteReady() { invalidate('site'); view.setSite(st.dem); $('siteName').textContent = st.dem.name + (st.dem.source ? ' · ' + st.dem.source : '') + ' · ' + f1(st.dem.size / 1000) + ' km · ' + f0(st.dem.min) + '–' + f0(st.dem.max) + ' m'; drawLayers(); computeWind(); }
  async function runLayout() {
    await step('Placing turbines for energy…', () => { st.build = Layout.buildable(st.dem, cfg(), st.machine);
      const o = Layout.optimise({ dem: st.dem, rose: st.rose, sp: st.sp, turbine: st.machine, cfg: cfg(), build: st.build, resource: st.res }); st.turbines = o.turbines; st.layoutInfo = o; });
    invalidate('layout'); evaluate();
    if (st.layoutInfo.shortfallMW > 0.01) toast(`Only ${st.layoutInfo.placed} of ${st.layoutInfo.wanted} machines fit under these rules: ${f1(st.layoutInfo.shortfallMW)} MW short. Loosen the spacing, the slope limit or the buffers, choose a larger machine, or take a larger site.`);
  }
  async function runCivil() {
    if (!st.turbines.length) return toast('Place turbines first (step 5).');
    await step('Routing roads and levelling pads…', () => { st.civil = Civil.design({ dem: st.dem, turbines: st.turbines, turbine: st.machine, entrance: st.dem.entrance, criteria: crit(), prep: st.build.prep }); });
    st.stale.civil = false; st.road = -1; view.setCivil(st.civil); drawOverlay(); render();
  }
  async function runImpact() {
    if (!st.turbines.length) return toast('Place turbines first (step 5).');
    await step('Noise, visibility and shadow flicker…', () => { const d = st.dem, P = st.turbines, t = st.machine, o = { limit: num('noiseLimit') }, vo = { target: $('visTarget').value, canopy: $('visCanopy').checked };
      st.impact = { noise: Impact.noiseGrid(d, P, t, 112, o), recs: Impact.noiseAtReceptors(d, P, t, d.receptors, o), vis: Impact.visibility(d, P, t, { ...vo, res: 112 }), visRecs: Impact.visibilityAtReceptors(d, P, t, d.receptors, vo), flicker: Impact.flicker(d, P, t, d.receptors, {}), limit: o.limit, target: vo.target }; });
    st.stale.impact = false; st.dem.receptors.forEach((r, i) => { r.bad = !st.impact.recs[i].ok || !st.impact.flicker[i].ok; }); view.setMarkers({ receptors: st.dem.receptors, entrance: st.dem.entrance });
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
          else for (const p of f.pts) { ctx.beginPath(); ctx.arc(X(p[0]), X(p[1]), 7, 0, 6.3); ctx.fill(); if (L.buffer > 0) { ctx.beginPath(); ctx.arc(X(p[0]), X(p[1]), L.buffer * k, 0, 6.3); ctx.setLineDash([10, 8]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } } } }
      if (mode === 'plan') legend.push(null, names);
      // the works, and the turbines
      if (st.civil) { ctx.strokeStyle = '#f4ecd6'; ctx.lineWidth = Math.max(3, 8 * k); for (const r of st.civil.roads) { ctx.beginPath(); r.x.forEach((x, i) => (i ? ctx.lineTo(X(x), X(r.z[i])) : ctx.moveTo(X(x), X(r.z[i])))); ctx.stroke(); }
        ctx.fillStyle = '#f4ecd6'; for (const p of st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : [])) { ctx.beginPath(); p.corners.forEach((c, i) => (i ? ctx.lineTo(X(c[0]), X(c[1])) : ctx.moveTo(X(c[0]), X(c[1])))); ctx.closePath(); ctx.fill(); } }
      for (const p of st.turbines) { ctx.beginPath(); ctx.arc(X(p.x), X(p.z), t.d / 2 * k, 0, 6.3); ctx.strokeStyle = p.bad ? '#dc3c3d' : '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.beginPath(); ctx.arc(X(p.x), X(p.z), 6, 0, 6.3); ctx.fillStyle = '#ffffff'; ctx.fill(); }
      ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, W - 6, W - 6);
    }
    view.setOverlay(ov, 1);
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
    if (!st.dem.constraints.length) box.append(el('p', { class: 'hint', text: 'No constraints yet. Import the mapped ones for this place below.' }));
    const changed = (L) => { L.rev = (L.rev || 0) + 1; st.build = Layout.buildable(st.dem, cfg(), st.machine); invalidate('layout'); evaluate(); };
    for (const L of st.dem.constraints) box.append(el('div', { class: 'layer', style: '--c:' + (L.color || '#eb6263') },
      el('input', { type: 'checkbox', checked: L.on !== false, 'aria-label': 'Use ' + L.name, onchange: (e) => { L.on = e.target.checked; changed(L); } }), el('b', { text: L.name, title: L.name + ' · ' + L.features.length + ' features' }),
      el('select', { 'aria-label': 'Kind', onchange: (e) => { L.kind = e.target.value; changed(L); } }, ['hard', 'soft'].map((k) => el('option', { value: k, selected: L.kind === k, text: k === 'hard' ? 'Hard' : 'Soft' }))),
      el('input', { type: 'number', value: L.buffer || 0, min: 0, max: 3000, step: 10, 'aria-label': 'Buffer, metres', onchange: (e) => { L.buffer = Math.max(0, +e.target.value || 0); L.prefer = Math.max(L.prefer || 0, L.buffer); changed(L); } })));
  }
  async function importFile(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase(), cat = $('impCat').value, d = st.dem; let gj;
    if (ext === 'zip') { await script('https://cdn.jsdelivr.net/npm/shpjs@6.1.0/dist/shp.min.js'); const r = await self.shp(await file.arrayBuffer()); gj = Array.isArray(r) ? { type: 'FeatureCollection', features: r.flatMap((c) => c.features) } : r; }
    else if (ext === 'kml') gj = Geo.kmlToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else if (ext === 'gpx') gj = Geo.gpxToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else gj = JSON.parse(await file.text());
    const parts = Geo.flatten(gj); if (!parts.length) throw new Error('No features were found in ' + file.name);
    const first = parts[0], c0 = first.t === 'point' ? first.c : first.t === 'line' ? first.c[0] : first.c[0][0], lonlat = Math.abs(c0[0]) <= 180 && Math.abs(c0[1]) <= 90, P = Site.projector(d.lat, d.lon);
    const local = Geo.toLocal(parts, lonlat ? P.toXZ : (x, y) => [x, -y], d.size, d.size, 200); if (!local.length) throw new Error('None of the ' + parts.length + ' features fall on this site' + (lonlat ? ' (the site is centred on ' + d.lat.toFixed(3) + ', ' + d.lon.toFixed(3) + ')' : ''));
    const L = Site.layerFrom(file.name.replace(/\.[^.]+$/, ''), cat, local); d.constraints.push(L);
    if (cat === 'dwelling') for (const f of L.features) if (f.t === 'point') d.receptors.push({ id: 'R' + (d.receptors.length + 1), name: 'Dwelling ' + (d.receptors.length + 1), x: f.pts[0][0], z: f.pts[0][1] });
    drawLayers(); st.build = Layout.buildable(d, cfg(), st.machine); invalidate('layout'); evaluate(); toast(`${local.length} features added as ${L.name}.`);
  }
  const script = (src) => new Promise((ok, no) => { if ([...document.scripts].some((s) => s.src === src)) return ok(); const s = el('script', { src }); s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
  const loadLibs = () => Promise.all([script('https://cdn.jsdelivr.net/npm/proj4@2.11.0/dist/proj4.js'), script('https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js')]);

  /* ------------------------------------------------------------------------------------------------ results */
  const TABS = [['summary', 'Summary'], ['turbines', 'Turbines'], ['civil', 'Civil'], ['impact', 'Neighbours'], ['issues', 'Issues'], ['land', 'Land']];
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
        if (st.road >= 0 && C.roads[st.road]) T.append(profileChart(C.roads[st.road], cr)); else T.append(el('p', { class: 'note', text: 'Click a road for its profile.' }));
        T.append(el('h3', { text: 'Pads' }), table(['', 'Elev m', 'Cut m³', 'Fill m³', 'Deepest m'], C.pads.concat(C.yard ? [C.yard] : []).map((p) => [p.id + (p.turbine ? ' · ' + p.turbine : ''), f1(p.elev), f0(p.cutM3), f0(p.fillM3), f1(Math.max(p.maxCut, p.maxFill))]), { click: (i) => { const p = C.pads.concat(C.yard ? [C.yard] : [])[i]; view.lookAt(p.cx, p.cz, 700); } }),
          el('p', { class: 'note', text: `Criteria: ${cr.runWidth} m running width with ${cr.shoulder} m shoulders, widened on curves; grade to ${cr.maxGradePct} % (to ${cr.assistGradePct} % with a tow vehicle); radius ≥ ${cr.minRadius} m; crest ≥ ${cr.crestRadius} m and sag ≥ ${cr.sagRadius} m radius; ${cr.padL} × ${cr.padW} m level hardstands. Typical of turbine suppliers’ transport specifications; the supplier’s own governs. In the 3D view, red beside a road is cut and blue is fill.` })); }
    }
    if (st.tab === 'impact') {
      if (!I) T.append(el('p', { text: 'The assessment has not been run.' }));
      else if (!I.recs.length) T.append(stale('impact'), el('p', { text: 'There are no dwellings on this site. Add them with the Dwelling tool (step 5) or import them as a constraint layer (step 4). The maps are under Map ▸ Noise and Visibility.' }));
      else T.append(stale('impact'), table(['', 'Nearest m', 'dB(A)', 'Sees', 'Flicker h/yr', 'min/day', 'Check'], I.recs.map((r, i) => [r.id, f0(r.nearestM), f1(r.dB), I.visRecs[i].seen + '/' + I.visRecs[i].of, f0(I.flicker[i].hours), f0(I.flicker[i].maxMinutes), badge(r.ok && I.flicker[i].ok, !r.ok ? 'Noise' : !I.flicker[i].ok ? 'Flicker' : 'OK', r.ok)]), { click: (i) => view.lookAt(st.dem.receptors[i].x, st.dem.receptors[i].z, 2500) }),
        el('p', { class: 'note', text: `Noise by ISO 9613-2 (broadband; ground effect and terrain screening) at 4.5 m, against ${I.limit} dB(A). Visibility of the ${I.target === 'hub' ? 'hub' : 'blade tip'}: ${f0(I.vis.seenPct)} % of the site sees at least one machine. Flicker is the astronomical worst case (no cloud, rotor always turning and facing the dwelling) within 10 rotor diameters; the usual limits are 30 hours a year and 30 minutes a day.` }));
    }
    if (st.tab === 'issues') T.append(issues.length ? issueList(issues) : el('p', { text: 'Nothing to resolve in what has been run.' }), C && C.totals.crossings ? el('p', { class: 'note', text: C.totals.crossings + ' watercourse crossings are listed on the roads, not here: each needs a culvert or bridge and, usually, a permit.' }) : null);
    if (st.tab === 'land' && st.build) T.append(table(['Land', 'ha', '%'], st.build.reasons.filter((r) => r.cells > 0).map((r) => [r.name, f0(r.ha), f1(r.ha / (d.size * d.size / 1e4) * 100)]), {}), el('p', { class: 'note', text: 'Each hectare is counted once, under the first rule that excludes it, in the order shown.' }));
  }
  const issueList = (list) => el('ul', { class: 'issues' }, list.map((i) => el('li', { class: i.severe ? 'severe' : '', 'data-x': i.x != null ? i.x : null, text: i.text, onclick: i.x != null ? () => view.lookAt(i.x, i.z, 1400) : null })));

  /** A road's profile: the ground and the finished grade against the distance along it; the pointer reads both. */
  function profileChart(r, C) {
    const W = 366, H = 170, m = { l: 34, r: 8, t: 8, b: 20 }, n = r.s.length, lo = Math.min(...r.ground, ...r.grade), hi = Math.max(...r.ground, ...r.grade), pad = Math.max(2, (hi - lo) * 0.08), y0 = lo - pad, y1 = hi + pad, X = (s) => m.l + s / r.lengthM * (W - m.l - m.r), Y = (z) => H - m.b - (z - y0) / (y1 - y0) * (H - m.t - m.b);
    const path = (A) => A.map((z, i) => (i ? 'L' : 'M') + X(r.s[i]).toFixed(1) + ' ' + Y(z).toFixed(1)).join(''), tick = (y1 - y0) > 60 ? 20 : (y1 - y0) > 25 ? 10 : 5; let grid = '';
    for (let z = Math.ceil(y0 / tick) * tick; z <= y1; z += tick) grid += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(z)}" y2="${Y(z)}" stroke="rgba(210,232,226,.1)"/><text x="${m.l - 5}" y="${Y(z) + 3}" text-anchor="end" fill="#9eaead" font-size="9">${z}</text>`;
    const sx = r.lengthM > 1500 ? 500 : r.lengthM > 600 ? 200 : 100; for (let s = 0; s <= r.lengthM; s += sx) grid += `<text x="${X(s)}" y="${H - 6}" text-anchor="middle" fill="#9eaead" font-size="9">${s}</text>`;
    const box = el('div', { class: 'chart' }); box.innerHTML = `<h3>${esc(r.id)}: ${esc(r.from)} → ${esc(r.to)}</h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profile of ${esc(r.id)}: ground and finished grade, metres above sea level against metres along the road">${grid}<path d="${path(r.ground)}" fill="none" stroke="#9eaead" stroke-width="2"/><path d="${path(r.grade)}" fill="none" stroke="#338ced" stroke-width="2"/><line class="x" y1="${m.t}" y2="${H - m.b}" stroke="#e9f2ed" stroke-width="1" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/></svg><div class="key"><span><i style="border-color:#9eaead"></i>Ground</span><span><i style="border-color:#338ced"></i>Finished grade</span><span>m above sea level · m along the road</span></div><div class="tip" hidden></div>`;
    const svg = box.querySelector('svg'), tip = box.querySelector('.tip'), line = box.querySelector('line.x');
    svg.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(), s = Math.max(0, Math.min(r.lengthM, ((e.clientX - b.left) / b.width * W - m.l) / (W - m.l - m.r) * r.lengthM)); let i = 0; while (i < n - 1 && r.s[i] < s) i++; const d = r.ground[i] - r.grade[i];
      line.setAttribute('x1', X(r.s[i])); line.setAttribute('x2', X(r.s[i])); line.setAttribute('visibility', 'visible'); tip.hidden = false; tip.style.left = (X(r.s[i]) / W * b.width) + 'px'; tip.style.top = (svg.offsetTop + Y(Math.max(r.ground[i], r.grade[i])) / H * b.height) + 'px';
      tip.innerHTML = `${f0(r.s[i])} m · grade ${f1(r.gradePct[i])} %<br>ground ${f1(r.ground[i])} m · road ${f1(r.grade[i])} m<br>${Math.abs(d) < 0.05 ? 'at grade' : d > 0 ? f1(d) + ' m cut' : f1(-d) + ' m fill'}`; });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; line.setAttribute('visibility', 'hidden'); });
    box.append(el('a', { class: 'dl', href: '#', text: 'Download this profile as a table (CSV)', onclick: (e) => { e.preventDefault(); download(r.id + '-profile.csv', 'station_m,x_m,z_m,ground_m,grade_m,grade_pct,widening_m,cut_area_m2,fill_area_m2\n' + r.s.map((s, i) => [f1(s), f1(r.x[i]), f1(r.z[i]), f2(r.ground[i]), f2(r.grade[i]), f2(r.gradePct[i]), f2(r.widen[i]), f2(r.cutA[i]), f2(r.fillA[i])].join(',')).join('\n'), 'text/csv'); } }));
    void C; return box;
  }

  /* ------------------------------------------------------------------------------------------------ files */
  function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: type || 'application/json' })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  const inputs = () => Object.fromEntries([...document.querySelectorAll('#left input[id], #left select[id]')].filter((i) => i.type !== 'file').map((i) => [i.id, i.type === 'checkbox' ? i.checked : i.value]));
  function project() { const d = st.dem; return { app: 'ozone-windsim', version: 1, saved: new Date().toISOString(), source: st.src, site: d.real ? { lat: d.lat, lon: d.lon, sizeKm: d.size / 1000 } : d.synthetic, inputs: inputs(), constraints: d.constraints, receptors: d.receptors.map(({ id, name, x, z }) => ({ id, name, x, z })), entrance: d.entrance, turbines: st.turbines.map(({ id, x, z }) => ({ id, x, z })) }; }
  async function openProject(file) {
    const p = JSON.parse(await file.text()); if (p.app !== 'ozone-windsim') throw new Error('Not a Wind Farm Simulator project');
    for (const id in p.inputs || {}) { const i = $(id); if (!i) continue; if (i.type === 'checkbox') i.checked = !!p.inputs[id]; else i.value = p.inputs[id]; }
    setSource(p.source === 'real' ? 'real' : 'syn'); await makeSite(); const d = st.dem; d.constraints = p.constraints || []; d.receptors = p.receptors || []; d.entrance = p.entrance || d.entrance; st.turbines = p.turbines || [];
    drawLayers(); computeWind(); toast('Project opened. The roads and the assessment are run again from steps 6 and 7.');
  }
  function geojson() {
    const d = st.dem, P = Site.projector(d.lat, d.lon), pt = (x, z) => { const c = P.toLonLat(x, z); return [+c[0].toFixed(7), +c[1].toFixed(7)]; }, F = [], t = st.machine, feat = (geometry, properties) => F.push({ type: 'Feature', properties, geometry });
    st.turbines.forEach((p, i) => feat({ type: 'Point', coordinates: pt(p.x, p.z) }, { kind: 'turbine', id: p.id, machine: t.name, mw: t.mw, hub_m: t.hub, rotor_m: t.d, ground_m: +Site.height(d, p.x, p.z).toFixed(1), net_mwh: st.energy ? Math.round(st.energy.per[i].net) : null, wake_loss_pct: st.energy ? +st.energy.per[i].wakeLossPct.toFixed(2) : null, local_x: +p.x.toFixed(1), local_z: +p.z.toFixed(1) }));
    if (st.civil) { for (const r of st.civil.roads) feat({ type: 'LineString', coordinates: r.x.map((x, i) => pt(x, r.z[i]).concat(+r.grade[i].toFixed(2))) }, { kind: 'road', id: r.id, from: r.from, to: r.to, length_m: Math.round(r.lengthM), max_grade_pct: +r.maxGradePct.toFixed(1), cut_m3: Math.round(r.cutM3), fill_m3: Math.round(r.fillM3), crossings: r.crossings });
      for (const p of st.civil.pads.concat(st.civil.yard ? [st.civil.yard] : [])) feat({ type: 'Polygon', coordinates: [p.corners.concat([p.corners[0]]).map((c) => pt(c[0], c[1]))] }, { kind: p.turbine ? 'crane_pad' : 'yard', id: p.id, turbine: p.turbine || null, elevation_m: +p.elev.toFixed(2), cut_m3: Math.round(p.cutM3), fill_m3: Math.round(p.fillM3) }); }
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
  const TOOL_NOTE = { orbit: 'Drag to turn, right-drag or Shift-drag to pan, wheel to zoom.', move: 'Click a machine, then click where it should stand.', add: 'Click the ground to stand a machine there.', remove: 'Click a machine to take it away.', dwelling: 'Click the ground to add a dwelling: it is given the dwelling setback and assessed for noise and flicker.', entrance: 'Click where the site is entered from the public road.' };
  const nearest = (x, z) => { let b = -1, bd = 300; st.turbines.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = i; } }); return b; };
  view.onPick = (hit) => {
    const tool = st.tool, d = st.dem; if (!d || tool === 'orbit' || st.busy) return;
    if (tool === 'move') { if (view.state.selected < 0) { view.state.selected = nearest(hit.x, hit.z); return render(); } const p = st.turbines[view.state.selected]; p.x = hit.x; p.z = hit.z; view.state.selected = -1; }
    else if (tool === 'add') st.turbines.push({ id: 'T' + (st.turbines.reduce((m, p) => Math.max(m, parseInt(String(p.id).slice(1), 10) || 0), 0) + 1), x: hit.x, z: hit.z });
    else if (tool === 'remove') { const i = nearest(hit.x, hit.z); if (i < 0) return; st.turbines.splice(i, 1); }
    else if (tool === 'dwelling') { const r = { id: 'R' + (d.receptors.length + 1), name: 'Dwelling ' + (d.receptors.length + 1), x: hit.x, z: hit.z }; d.receptors.push(r); let L = d.constraints.find((l) => l.cat === 'dwelling'); if (!L) { L = Site.layer('dwelling', []); d.constraints.push(L); drawLayers(); } L.features.push({ t: 'point', pts: [[hit.x, hit.z]] }); L.rev = (L.rev || 0) + 1; st.build = Layout.buildable(d, cfg(), st.machine); }
    else if (tool === 'entrance') d.entrance = { x: hit.x, z: hit.z };
    st.layoutInfo = null; invalidate('layout'); evaluate();
  };

  /* ------------------------------------------------------------------------------------------------ wiring */
  function setSource(s) { st.src = s; $('srcSyn').classList.toggle('on', s === 'syn'); $('srcReal').classList.toggle('on', s === 'real'); $('synBox').hidden = s !== 'syn'; $('realBox').hidden = s !== 'real'; }
  function init() {
    $('version').textContent = self.OZONE_VERSION ? 'v' + self.OZONE_VERSION : '';
    $('machine').append(...Wind.TURBINES.map((t) => el('option', { value: t.id, text: t.name, selected: t.id === 'g50-145' })));
    $('impCat').append(...Object.entries(Site.CATS).filter(([k]) => k !== 'road').map(([k, c]) => el('option', { value: k, text: c.name + (c.kind === 'soft' ? ' (soft)' : '') })));
    $('srcSyn').onclick = () => setSource('syn'); $('srcReal').onclick = () => setSource('real');
    $('genSite').onclick = () => guard(makeSite); $('getSite').onclick = () => guard(makeSite); $('runAll').onclick = () => guard(runAll); $('runLayout').onclick = () => guard(runLayout); $('runCivil').onclick = () => guard(runCivil); $('runImpact').onclick = () => guard(runImpact);
    for (const id of ['prev', 'mean', 'wk', 'spread', 'second', 'machine', 'target']) $(id).addEventListener('change', () => { if (!st.dem) return machineChanged(); invalidate('wind'); computeWind(); });
    for (const id of ['maxSlope', 'spA', 'spC', 'avoid', 'noiseLimit']) $(id).addEventListener('change', () => { if (!st.dem) return; st.build = Layout.buildable(st.dem, cfg(), st.machine); evaluate(); });
    $('overlay').onchange = (e) => { st.overlay = e.target.value; drawOverlay(); if ((st.overlay === 'noise' || st.overlay === 'vis') && !st.impact) toast('Run the assessment (step 7) to see this map.'); };
    $('vHome').onclick = () => view.home(); $('vPlan').onclick = () => view.plan();
    $('tTrees').onchange = (e) => { view.state.showTrees = e.target.checked; }; $('tLabels').onchange = (e) => { view.state.showLabels = e.target.checked; }; $('tContours').onchange = (e) => { view.state.contour = e.target.checked ? 1 : 0; };
    for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => { st.tool = b.dataset.tool; view.state.selected = -1; for (const o of document.querySelectorAll('[data-tool]')) o.classList.toggle('on', o === b); $('toolNote').textContent = TOOL_NOTE[st.tool]; $('view').style.cursor = st.tool === 'orbit' ? '' : 'crosshair'; };
    $('impBtn').onclick = () => (st.dem ? $('impFile').click() : toast('Make or read a site first.')); $('impFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) guard(() => importFile(f)); };
    $('fileBtn').onclick = () => { $('fileMenu').hidden = !$('fileMenu').hidden; }; document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu')) $('fileMenu').hidden = true; });
    $('projFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) guard(() => openProject(f)); };
    $('fileMenu').onclick = (e) => { const a = e.target.dataset.act; if (!a) return; $('fileMenu').hidden = true; if (a === 'open') return $('projFile').click(); if (!st.dem) return toast('There is no site yet.');
      if (a === 'save') download('wind-farm.o3wind', JSON.stringify(project())); else if (a === 'geojson') download('wind-farm-design.geojson', JSON.stringify(geojson(), null, 1), 'application/geo+json'); else if (a === 'csv') { if (!st.energy) return toast('There is no layout yet.'); download('turbines.csv', csv(), 'text/csv'); } else if (a === 'report') report(); };
    machineChanged(); view.setSun(48, 215); view.start();
    fetch('structures/index.json').then((r) => r.json()).then((j) => { const def = (j.models || []).find((s) => s.id === 'wind_turbine'); return view.loadModel('structures/wind_turbine_lod1.glb', St, def && def.colors); }).catch((e) => { console.error(e); toast('The turbine model could not be read: ' + (e.message || e)); });
    guard(makeSite);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  st.api = { makeSite, runAll, runLayout, runCivil, runImpact, project, geojson, csv, view, drawOverlay, render };
  init();
})();
