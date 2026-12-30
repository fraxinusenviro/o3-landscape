/* OZONE LANDSCAPE — the Island Creator's pane (procworldui.js; classic script, straight after procworld.js): the start screen's
 * pane for a world made from scratch, and what opens one as a project (OzoneProcUI).
 *
 * It was the second half of procworld.js until 4.0. The world itself (OzoneProcWorld) is numbers and is used by a worker, by the
 * games and under Node; this half needs the page, the picker, the shell and the project store, and is loaded only where the
 * application is. A page without #pwPane (a game on a stage) does not load it. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneProcWorld && document.getElementById('pwPane')) (function () {
  'use strict';
  const PW = window.OzoneProcWorld, $p = (id) => document.getElementById(id), box = $p('mapPicker'), STORE = 'ozone.procPick', SRC = 'ozone.startSource';
  const ML = () => window.HRDEMMapLoader, TE = () => window.TerrainExplorer, tick = () => new Promise((r) => setTimeout(r, 16));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const newSeed = () => 1 + Math.floor(Math.random() * 999998);
  // How a new world is planted: 'forest' (the whole square at once), 'communities' (streamed round the viewer), or 'auto',
  // which streams once the square is too large for the whole-square forest's budget of trees to fill.
  const STREAM_OVER = 1200, vegFor = (size) => (plant === 'auto' ? (size > STREAM_OVER ? 'communities' : 'forest') : plant);
  let plant = ['forest', 'communities'].includes(lsGet('ozone.procPlants')) ? lsGet('ozone.procPlants') : 'auto';
  // A pick kept from before 1.93 has no erosion: the picker makes new islands, so it is given the default (an island already
  // saved keeps its own ground: its id has no erosion).
  let pick = (() => { let o = null; try { o = JSON.parse(lsGet(STORE) || 'null'); } catch (e) { /* not there */ } if (o && o.island && !o.island.city && o.island.erosion == null && typeof OzoneIsland !== 'undefined') o.island.erosion = OzoneIsland.EROSION_DEFAULT; return PW.normalize(o || { seed: newSeed(), size: 1000 }); })(), name = '', busy = false, drawTimer = 0;
  const status = (m, kind) => { const e = $p('pwStatus'); e.textContent = m || ''; e.dataset.kind = kind || ''; }, say = status;
  const km = (s) => (s >= 1000 ? s / 1000 + ' km' : s + ' m');

  /* Which source the start screen shows: the map, or this pane. */
  function show(src) {
    src = src === 'proc' || (src === 'planet' && $p('plPane')) ? src : 'real'; box.dataset.src = src; $p('pwPane').hidden = src !== 'proc'; if ($p('plPane')) $p('plPane').hidden = src !== 'planet'; lsSet(SRC, src);
    for (const b of box.querySelectorAll('[data-src]')) { const on = b.dataset.src === src; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    if (src === 'proc') { $p('pwCancel').textContent = $p('mpCancel').textContent; sync(); } else window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new CustomEvent('ozone:startsource', { detail: src }));
  }
  function sync() {
    for (const b of $p('pwForms').children) { const on = b.dataset.form === pick.landform; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    const custom = !PW.SIZES.includes(pick.size); $p('pwSize').value = custom ? 'custom' : String(pick.size); $p('pwSizeCustomRow').hidden = !custom; if (custom) $p('pwSizeCustom').value = pick.size;
    $p('pwSeed').value = pick.seed; $p('pwForest').value = pick.forest; $p('pwName').value = name; $p('pwName').placeholder = PW.nameFor(pick);
    const r = $p('pwRelief'), w = $p('pwWater'), F = PW.LANDFORMS[pick.landform]; r.value = pick.relief; w.value = pick.water; $p('pwReliefValue').textContent = pick.relief.toFixed(2) + '×';
    $p('pwWaterRow').style.visibility = F.water == null ? 'hidden' : ''; $p('pwWaterValue').textContent = (pick.water > 0 ? '+' : '') + (pick.water * F.span).toFixed(1) + ' m';
    if (typeof setRangeBackground === 'function') { setRangeBackground(r); setRangeBackground(w); }
    const c = PW.cellFor(pick.size), a = pick.size / 256;
    $p('pwSizeNote').textContent = `${c < 1 ? c.toFixed(2) : +c.toFixed(1)} m terrain cells · ${a < 10 ? a.toFixed(1) : Math.round(a)} m biome and hydrology cells` + (vegFor(pick.size) === 'communities' ? ' · plants grown around you as you move, the forest beyond drawn as canopy' : pick.size > STREAM_OVER ? ` · the forest's 24,000 trees are spread over the whole square: about ${Math.round(24000 / (pick.size * pick.size / 1e4) / 5) * 5} to the hectare here` : '');
    $p('pwVeg').value = plant; $p('pwVeg').options[0].textContent = 'Auto · ' + (pick.size > STREAM_OVER ? 'around you' : 'whole square');
    window.IslandUI?.sync(pick); lsSet(STORE, JSON.stringify(pick)); clearTimeout(drawTimer); drawTimer = setTimeout(draw, 90);
  }
  /* The preview: the square from above, and what it holds. */
  function draw() {
    if ($p('pwPane').hidden) return; if (pick.island) return IslandUI.draw(pick); const cv = $p('pwCanvas'), world = PW.make(pick), pv = PW.preview(world, 192), B = pv.biomes;
    const small = document.createElement('canvas'); small.width = small.height = pv.px; small.getContext('2d').putImageData(new ImageData(pv.rgba, pv.px, pv.px), 0, 0);
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, cv.width, cv.height);
    // A scale bar: a round length near a quarter of the side.
    const target = pick.size / 4, bar = [50, 100, 200, 250, 500, 1000].reduce((b, v) => (Math.abs(v - target) < Math.abs(b - target) ? v : b), 50), len = bar / pick.size * cv.width;
    g.fillStyle = '#0d1a1bb8'; g.fillRect(10, cv.height - 30, len + 12, 22); g.fillStyle = '#e9f2ed'; g.fillRect(16, cv.height - 14, len, 2); g.font = '11px system-ui, sans-serif'; g.fillText(km(bar), 16, cv.height - 18);
    $p('pwFacts').textContent = `${PW.LANDFORMS[pick.landform].name} · ${km(pick.size)} square · ground ${Math.round(B.min)}–${Math.round(B.max)} m` + (B.water > 0.005 ? ` · ${Math.round(B.water * 100)}% water` : '') + ` · ${Object.keys(B.share).length} biomes`;
    const top = Object.entries(B.share).sort((a, b) => b[1] - a[1]).slice(0, 9);
    $p('pwLegend').innerHTML = top.map(([b, v]) => `<span><i style="background:rgb(${PW.BIOMES[b][0].join(',')})"></i>${PW.LABELS[b]} ${v >= 0.01 ? Math.round(v * 100) : '<1'}%</span>`).join('');
  }

  /* The areas list (maploader.js keeps it): a generated world is an area of kind 'procedural'. */
  function remember(p, nm, id, veg) {
    const A = ML().areas, list = A.read(), now = Date.now(); let a = id && list.find((x) => x.id === id && x.kind === 'procedural');
    if (a && PW.sourceId(a.proc) + '|' + a.size !== PW.sourceId(p) + '|' + p.size) a = null; // changed settings are another world
    const modeFor = (v) => (v === 'communities' ? 'ecological' : v === 'blank' ? 'blank' : 'procedural'); // an empty scene (emptyScene, below) is a blank project
    if (!a) { a = { id: 'aoi' + now.toString(36) + Math.random().toString(36).slice(2, 6), created: now, kind: 'procedural', lat: 45, lon: -63, mode: modeFor(veg), veg: veg || 'forest' }; list.unshift(a); }
    if (veg) { a.veg = veg; a.mode = modeFor(veg); } // the pane's choice; an area opened from the list keeps its own
    Object.assign(a, { name: nm, size: p.size, proc: { ...p }, opened: now }); A.active(a.id); A.write(list); A.render(); return a;
  }
  /** Make the world and hand it to the engine as a terrain. `fresh`: lay out its biomes (the first time; afterwards the
   *  paint kept for the terrain is used, with whatever was repainted). */
  async function generate(p, nm, fresh) {
    p = PW.normalize(p);
    if (p.island) {
      const cityName=p.island.city?(p.island.city.v===2?((typeof OzoneCity!=='undefined'&&OzoneCity.PRESETS[p.island.city.preset]?.name)||'Custom city'):'Atlantic Harbour'):'';
      status(p.island.city?'Building '+cityName+'…':'Tracing the island watersheds…', 'busy');
      const g = await IslandUI.region(p), world = OzoneIsland.windowFor(g,p);
      return build(world,p.size,{source:PW.sourceId(p),name:p.island.city?'City · '+cityName:'Island · '+OzoneIsland.types[p.island.type],
        details:`${g.area.toFixed(1)} km² mainland · ${p.size} m Studio square · ${world.buildings.length} buildings · seed ${p.seed}`,
        badge:p.island.city?'CITY':'ISLAND',location:nm.toUpperCase(),sub:p.island.city?cityName.toUpperCase():'GENERATED ISLAND'},fresh);
    }
    const world = PW.make(p), F = world.form, L = world.level, size = p.size;
    if (F.flat) return build(world, size, { source: PW.sourceId(p), name: 'Empty scene · ' + (F.swell ? 'rolling' : 'flat') + ' site', details: `${km(size)} × ${km(size)} · ${F.swell ? 'gently rolling ground' : 'level ground at {min} m'} · ${+PW.cellFor(size).toFixed(2)} m cells · nothing on it yet`, badge: 'EMPTY SCENE', location: nm.toUpperCase(), sub: 'EMPTY SCENE · BUILT BY HAND' }, false); // no biomes are laid out
    return build(world, size, { source: PW.sourceId(p), name: 'Procedural world · ' + F.name,
      details: `${km(size)} × ${km(size)} · ${F.name.toLowerCase()} · seed ${p.seed} · ${+PW.cellFor(size).toFixed(2)} m cells · generated, NOT surveyed · elevations {min}–{max} m` + (L != null ? ` · water at ${L.toFixed(1)} m` : ' · one stream, as a mapped watercourse'),
      badge: 'PROCEDURAL WORLD', location: nm.toUpperCase(), sub: 'GENERATED · NOT A REAL PLACE' }, fresh);
  }
  /** Hand a world — anything with procworld's shape: { p, form, level, salt, height, surface, floor, stream } — to the
   *  engine as a terrain `size` metres a side. `info` is what applyDEM is told of it (source, name, details, badge, …; `say`
   *  takes the progress messages instead of this pane). planetview.js lands its squares through here. */
  async function build(world, size, info, fresh) {
    const T = TE(), N = T.N, L = world.level, status = info.say || say; info = { ...info }; delete info.say;
    status('Shaping the terrain…', 'busy'); await tick();
    const heights = PW.grid(world.height, N, size);
    // The drawn surface, in slices so the page stays alive.
    const w = PW.nodesFor(size), dv = new Float32Array(w * w), c = size / (w - 1);
    for (let j = 0; j < w; j++) { const z = j * c - size / 2; for (let i = 0; i < w; i++) dv[j * w + i] = world.height(i * c - size / 2, z); if (j % 100 === 99) { status(`Shaping the terrain… ${Math.round(j / w * 100)}%`, 'busy'); await tick(); } }
    // The hydrology's window: the square and a halo, the water lying flat on it and marked as water.
    status('Filling the lakes and tracing the drainage…', 'busy'); await tick();
    const cell = size / (N - 1), hc = Math.round(Math.min(600, Math.max(150, size * 0.6)) / cell), NH = N + 2 * hc, hz = new Float32Array(NH * NH), W = world.waters || null, mask = L == null && !W ? null : new Uint8Array(NH * NH); let any = 0;
    // A square of a planet brings the planet's lakes (world.waters, planet.js): each lies flat at the planet's own level.
    for (let j = 0; j < NH; j++) for (let i = 0; i < NH; i++) { const x = (i - hc) * cell - size / 2, z = (j - hc) * cell - size / 2, h = world.height(x, z), k = j * NH + i; let lv = W && W.inLake ? W.inLake(x, z) : NaN; if (!(h < lv - 0.03)) lv = NaN; // a lake's bed below the sea's level is the lake's
      if (lv !== lv && L != null && h < L - 0.03) lv = L;
      if (W && lv !== lv) { const wl = W.level(x, z); if (h < wl - 0.03) lv = wl; } if (lv === lv) { mask[k] = 1; any++; hz[k] = lv; } else hz[k] = h; }
    const hgrid = { z: hz, n: NH, hc, haloM: hc * cell, nodata: null, mappedLine: null, mappedWater: any ? mask : null };
    // The watercourses handed over as mapped ones: the river valley's stream, or a planet's own rivers (world.streams).
    let mapped = null; const reach = size * 0.75 + hc * cell * 1.5, line = world.stream(reach), lines = (line ? [line] : []).concat(world.streams ? world.streams(reach) : []).filter((l) => l.length > 1);
    if (lines.length && window.HRDEMHydro) { mapped = { lines, polys: [] }; hgrid.mappedLine = HRDEMHydro.rasterizeLines(lines.map((ln) => ln.map((q) => [q[0] / cell + (NH - 1) / 2, q[1] / cell + (NH - 1) / 2])), NH);
      // A planet's river that comes in from beyond the window brings the globe's drained area with it (its line's area where it
      // enters), so the square's drainage carries the same river, not only what falls on the square and its halo.
      hgrid.inflow = PW.inflowFor ? PW.inflowFor(lines, NH, cell, world.wetWeight) : null; }
    let B = null; if (fresh && typeof PAINT !== 'undefined') { status('Laying out the biomes…', 'busy'); await tick(); B = world.layout ? world.layout(PAINT.n) : PW.biomes(world, PAINT.n); /* a square of a planet brings the globe's own biomes (planet.js) */ PAINT.incoming = { grid: B.grid, brushes: B.brushes }; }
    status('Growing the forest…', 'busy'); await tick();
    T.applyDEM(heights, size, size, { origin: [45, -63], georef: false, proc: world, detail: { values: dv, w, h: w }, hgrid, mapped, ...info });
    // A large world is looked at from far off: the view distance (750 m as the app starts) is let out to take it in.
    { const fs = $p('fogSlider'); if (fs && size > 1250 && Number(fs.value) < size * 0.6) { fs.value = String(Math.round(size * 0.6)); fs.dispatchEvent(new Event('input', { bubbles: true })); } }
    // Stand on dry, gentle ground, looking at the middle.
    if (typeof S !== 'undefined' && typeof heightAt === 'function') {
      const dry = (x, z) => (!world.buildings || !world.buildings.some(b => Math.hypot(b.x-x,b.z-z)<12)) && (L == null || world.height(x, z) > L + 0.6) && !(world.waters && world.height(x, z) < world.waters.level(x, z) + 0.6) && Math.abs(world.height(x + 3, z) - world.height(x - 3, z)) < 2.2;
      let at = null; for (let r = 0; r < size * 0.45 && !at; r += size / 40) for (let q = 0; q < 12 && !at; q++) { const x = -size * 0.18 + r * Math.cos(q * 0.524), z = size * 0.29 + r * Math.sin(q * 0.524); if (Math.abs(x) < size * 0.47 && Math.abs(z) < size * 0.47 && dry(x, z)) at = [x, z]; }
      if (world.p?.island?.auto && world.buildings?.length && dry(0,0)) at = [0,0];
      if (at) { S.camera.x = at[0]; S.camera.z = at[1]; S.camera.y = heightAt(at[0], at[1]) + 2.05; S.camera.yaw = Math.atan2(-at[0], at[1]) || 0; }
    }
    return { world, biomes: B };
  }
  async function go(aoi) {
    if (busy || (ML().isBusy && ML().isBusy())) return; busy = true; box.classList.add('busy'); $p('pwGo').disabled = true;
    try {
      const p = PW.normalize(aoi ? { ...aoi.proc, size: aoi.size } : pick), nm = (aoi ? aoi.name : name.trim()) || PW.nameFor(p), known = aoi || ML().areas.read().find((x) => x.kind === 'procedural' && x.id === ML().areas.active() && PW.sourceId(x.proc) + '|' + x.size === PW.sourceId(p) + '|' + p.size);
      // Biomes are laid out for a new world, and for one whose paint is no longer kept in this browser.
      const stored = !!lsGet('ozone.paint.' + `${PW.sourceId(p)}|${(45).toFixed(5)},${(-63).toFixed(5)}|${p.size}x${p.size}`);
      const made = await generate(p, nm, !(known && known.painted && stored));
      const a = remember(p, nm, known && known.id, aoi ? null : p.island ? 'communities' : vegFor(p.size)); if (!a.painted) { a.painted = true; const A = ML().areas; A.write(A.read().map((x) => (x.id === a.id ? a : x))); }
      if (window.Project) Project.adopt(a); const T = TE(); if (T.setProject) T.setProject(a.name); if (T.setProjectMode) T.setProjectMode(a.mode || 'procedural', a.veg || 'forest'); if (T.wacky) T.wacky.setProject(!!a.wacky, a.id);
      name = a.name; status(''); box.hidden = true;
      T.showToast(`${a.name} · a generated world · ${km(p.size)} square` + (made.biomes ? ` · ${Object.keys(made.biomes.share).length} biomes` : ''));
    } catch (e) { console.error(e); status('The world could not be made: ' + (e.message || e), 'error'); }
    finally { busy = false; box.classList.remove('busy'); $p('pwGo').disabled = false; }
  }
  /* THE EMPTY SCENE (the Scene Designer, sceneobjects.js): a flat site of one of the SIZES, opened as a BLANK project — nothing
   * grows unpainted, no biomes are laid out — in Studio's Objects environment, with the asset browser out. It never passes
   * through this pane: Home's Studio card and the picker's own button come here. o: { size, name, seed } or { aoi }. */
  /** Listens for the new terrain's project record opening (projectstore.js bind → 'ozone-project' open); `wait(ms)` → when it
   *  has (true), or after ms more at most (false). Listening starts before the terrain is made: the record can open meanwhile. */
  function boundSoon() {
    const P = window.Project; let seen = !P, wake = null;
    const on = (e) => { if (e.detail && e.detail.reason === 'open' && P.current() && P.current().key === P.terrainKey()) setTimeout(() => { seen = true; if (wake) wake(); }, 0); };
    if (P) window.addEventListener('ozone-project', on);
    return { wait: (ms) => new Promise((ok) => { const end = (v) => { window.removeEventListener('ozone-project', on); ok(v); }; if (seen) return end(true); const t = setTimeout(() => end(false), ms); wake = () => { clearTimeout(t); end(true); }; }) };
  }
  async function emptyScene(o) {
    o = o || {}; if (busy || (ML().isBusy && ML().isBusy())) return null; busy = true; box.classList.add('busy');
    try {
      const a0 = o.aoi || null, p = PW.normalize(a0 ? { ...a0.proc, size: a0.size } : { landform: o.landform === 'gentle' ? 'gentle' : 'flat', seed: o.seed || newSeed(), size: o.size || 500 }), nm = String((a0 ? a0.name : o.name) || '').trim() || 'Empty scene';
      const known = a0 || ML().areas.read().find((x) => x.kind === 'procedural' && PW.sourceId(x.proc) + '|' + x.size === PW.sourceId(p) + '|' + p.size);
      const bound = boundSoon(); await generate(p, nm, false);
      const a = remember(p, nm, known && known.id, 'blank'); if (!a.painted) { a.painted = true; const A = ML().areas; A.write(A.read().map((x) => (x.id === a.id ? a : x))); }
      if (window.Project) Project.adopt(a); const T = TE(); if (T.setProject) T.setProject(a.name); if (T.setProjectMode) T.setProjectMode('blank', 'blank'); if (T.wacky) T.wacky.setProject(!!a.wacky, a.id);
      // The Scene Editor (sceneeditor.js) asked for this scene: it comes in on the project's 'open' and keeps Studio's arrangement as it was.
      const SE = window.OzoneSceneEditor, WL = window.OzoneWetland, wetland = !!(WL && WL.wanted()), editor = wetland || !!(SE && (SE.wanted() || SE.active()));
      status(''); box.hidden = true; const SH = window.OzoneShell; if (SH) { if (SH.closeHome) SH.closeHome(); if (SH.setDesignEnvironment && !editor) SH.setDesignEnvironment('objects', { quiet: true }); }
      await bound.wait(15000); // its record has opened (and been read back) before anything is put down on it: see projectsave.js
      if (!wetland) T.showToast(`${a.name} · an empty ${PW.SITES[p.landform] && PW.SITES[p.landform].swell ? 'rolling' : 'flat'} scene, ${km(p.size)} a side · ` + (editor ? 'pick an asset in the palette and click the terrain' : 'pick an asset below and click the terrain'));
      return a;
    } catch (e) { console.error(e); status('The empty scene could not be made: ' + (e.message || e), 'error'); if (TE() && TE().showToast) TE().showToast('The empty scene could not be made: ' + (e.message || e)); return null; }
    finally { busy = false; box.classList.remove('busy'); }
  }
  /** Ask how large (one of the SIZES) and what to call it, then make it. */
  function emptySceneDialog() {
    document.getElementById('ozEmptyScene')?.remove();
    const c = document.createElement('div'); c.id = 'ozEmptyScene'; c.className = 'oz-chooser ozs-empty'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', 'New empty scene');
    c.innerHTML = `<div class="oz-chooser-card"><div class="oz-chooser-head"><div><div class="eyebrow">STUDIO / SCENE DESIGNER</div><h2>Start from an empty scene</h2><p>A flat site with nothing on it. Pick plants, stones, structures and your own models from the asset browser and click or brush them in; select, move, turn, resize, duplicate, hide and delete them from the Contents list.</p></div><button class="modal-close" type="button" aria-label="Close">×</button></div>
      <label class="ozs-empty-name">Name <input type="text" maxlength="60" placeholder="Empty scene" /></label>
      <div class="oz-chooser-grid">${PW.SIZES.map((s) => `<button type="button" class="oz-chooser-item" data-size="${s}"><span class="oz-chooser-ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l9 4 9-4-9-4z"/><path d="M12 13V5M9 8l3-3 3 3"/></svg></span><b>${km(s)} × ${km(s)}</b><small>${+PW.cellFor(s).toFixed(2)} m ground cells${s > 1000 ? ' · a large site: far terrain is coarser' : ''}</small></button>`).join('')}</div></div>`;
    const shut = () => c.remove();
    c.addEventListener('click', (e) => { if (e.target === c || e.target.closest('.modal-close')) return shut(); const b = e.target.closest('[data-size]'); if (!b) return; const name = c.querySelector('input').value; shut(); emptyScene({ size: +b.dataset.size, name }); });
    c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shut(); }); c.addEventListener('keyup', (e) => e.stopPropagation());
    document.body.append(c); (c.querySelector('[data-size="500"]') || c.querySelector('[data-size]')).focus({ preventScroll: true });
  }
  { const b = $p('mpEmpty'); if (b) b.addEventListener('click', () => { if (!busy) emptySceneDialog(); }); }
  /** An area of the list picked: its settings in the pane, and opened if asked. */
  async function select(a, open) {
    if (PW.isFlat(a.proc)) { if (open) return emptyScene({ aoi: a }); if (box.hidden && ML().open) await ML().open(); status(`“${a.name}” — an empty flat scene.`); return; }
    if (box.hidden && ML().open) await ML().open(); show('proc'); pick = PW.normalize({ ...a.proc, size: a.size }); name = a.name || ''; sync();
    status(open ? '' : `“${a.name}” — open it, or change a setting to make another world.`); if (open) return go(a);
  }
  /** A project whose area is no longer listed: its terrain's source id still says how the world is made. */
  function openSource(source, size, nm) {
    const p = PW.parseSource(source, Math.round(size)); if (!p) return false;
    if (PW.isFlat(p)) { emptyScene({ seed: p.seed, size: p.size, name: nm }); return true; }
    (async () => { if (ML().open) await ML().open(); show('proc'); pick = p; name = nm || ''; sync(); ML().areas.active(null); await go(); })(); return true;
  }

  // The pane's controls.
  $p('pwForms').innerHTML = Object.entries(PW.LANDFORMS).map(([k, f]) => `<button type="button" class="pw-formcard" role="radio" data-form="${k}"><b>${f.name}</b><small>${f.blurb}</small></button>`).join('');
  $p('pwForest').innerHTML = Object.entries(PW.FORESTS).map(([k, f]) => `<option value="${k}">${f[0]}</option>`).join('');
  // Every world made here is an island (islandview.js): a change to one without its island settings gives it the defaults.
  const set = (o) => { pick = PW.normalize({ ...pick, ...o }); if (!pick.island && typeof OzoneIsland !== 'undefined') pick = PW.normalize({ ...pick, island: OzoneIsland.settings({ ...OzoneIsland.NEW }) }); status(''); sync(); };
  $p('pwForms').addEventListener('click', (e) => { const b = e.target.closest('[data-form]'); if (b) set({ landform: b.dataset.form }); });
  $p('pwSeed').addEventListener('change', (e) => set({ seed: e.target.value }));
  $p('pwDice').addEventListener('click', () => set({ seed: newSeed(), ...(pick.island ? {island:{...pick.island,auto:true}} : {}) }));
  $p('pwSize').addEventListener('change', (e) => set({ size: e.target.value === 'custom' ? $p('pwSizeCustom').value : e.target.value }));
  $p('pwSizeCustom').addEventListener('change', (e) => set({ size: e.target.value }));
  $p('pwForest').addEventListener('change', (e) => set({ forest: e.target.value }));
  $p('pwVeg').addEventListener('change', (e) => { plant = e.target.value; lsSet('ozone.procPlants', plant); sync(); });
  $p('pwRelief').addEventListener('input', (e) => set({ relief: e.target.value }));
  $p('pwWater').addEventListener('input', (e) => set({ water: e.target.value }));
  $p('pwName').addEventListener('input', (e) => { name = e.target.value; });
  $p('pwGo').addEventListener('click', () => go());
  $p('pwCancel').addEventListener('click', () => { if (!busy) $p('mpCancel').click(); });
  for (const b of box.querySelectorAll('[data-src]')) b.addEventListener('click', () => { if (!busy && !(ML().isBusy && ML().isBusy())) show(b.dataset.src); });
  // NEW PROJECT while this pane is up: another seed, no name.
  $p('mpNew').addEventListener('click', () => { if (box.dataset.src !== 'proc' || busy) return; ML().areas.active(null); ML().areas.render(); name = ''; set({ seed: newSeed(), ...(pick.island ? {island:{...pick.island,auto:true}} : {}) }); status(pick.island?.city?'Choose a street plan and building density.':'A new island: choose its type and size, then open a studio square.'); $p('pwName').focus(); });
  // The picker shows the pane's own source each time it opens (the last one used).
  new MutationObserver(() => { if (!box.hidden && box.dataset.src === 'proc') { $p('pwCancel').textContent = $p('mpCancel').textContent; clearTimeout(drawTimer); drawTimer = setTimeout(draw, 60); } }).observe(box, { attributes: true, attributeFilter: ['hidden'] });
  show(lsGet(SRC));
  window.OzoneProcUI = { show, select, openSource, build, emptyScene, emptySceneDialog, set: (o, nm) => { if (nm != null) { name = nm; $p('pwName').value = nm; } set(o); }, generate: (p, nm) => generate(p, nm || PW.nameFor(p), true), state: () => ({ ...pick }) };
})();
