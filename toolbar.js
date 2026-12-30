/* OZONE — the button bar (classic script after layers.js; shares the explorer's globals).
 *
 * The common tools and settings in one row under the header, in distinct groups:
 *   MOVE    walk · fly · orbit · drive
 *   VIEW    natural · x-ray · stands · relief      (a view mode: exactly one is on)
 *   TOOLS   identify · drop pin · place model · paint biomes   (a click tool: at most one is on; the build toolbar's
 *           SCATTER brush, builder.js, is one of them too)
 *   SHOW    buildings · contours · shadows · haze
 *   and     load an area · Plant Studio · capture view · side panel
 * Every button drives the SAME control the side panel has (or the same function), so the two cannot disagree; the bar's
 * lit state is re-read from the scene a few times a second rather than kept separately.
 * Keys: 1 2 3 4 move · 5 6 7 8 view · X x-ray · I identify · P pins · B biome brush · T grass brush.
 */
(function () {
  const ICON = {
    drive: '<path d="M3 16v-4l2-5h9l3 5h3a1 1 0 011 1v3"/><path d="M5.5 12h11"/><circle cx="7.5" cy="16.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/><path d="M9.5 16.5h5"/>',
    paint: '<path d="M15 3l6 6-8.5 8.5-6-6z"/><path d="M6.5 11.5L3 15c-1 2 0 5 0 6 2 0 4 0 6-1l3.500-3.500"/><path d="M13 5l6 6"/>',
    walk: '<circle cx="12" cy="4.5" r="2"/><path d="M12 7v6l-3 7M12 13l3 7M8 10l4-3 4 3"/>',
    fly: '<path d="M3 13l18-8-6 16-3-7-9-1z"/><path d="M12 14l3-3"/>',
    orbit: '<ellipse cx="12" cy="12" rx="9" ry="4"/><circle cx="12" cy="12" r="2.2"/><path d="M19 9.5l2 0 0-2"/>',
    natural: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>',
    xray: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z" stroke-dasharray="2 2"/><path d="M12 9v12"/><circle cx="12" cy="12" r="1.3"/>',
    stands: '<path d="M3 5l6 2 6-2 6 2v13l-6-2-6 2-6-2z"/><path d="M9 7v13M15 5v13"/><path d="M3 12l6 1 6-2 6 1" stroke-dasharray="1.5 1.5"/>',
    relief: '<path d="M2 19l6-9 4 5 3-4 7 8z"/><path d="M8 10l1.5 2"/>',
    identify: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".9" fill="currentColor"/>',
    pin: '<path d="M12 21s-6-6.2-6-11a6 6 0 0112 0c0 4.8-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
    place: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/>',
    buildings: '<path d="M4 21V9l6-3v15M10 21V4l8 3v14M3 21h18"/><path d="M13 9h2M13 12h2M13 15h2"/>',
    contours: '<path d="M3 17c3-4 6 1 9-3s6-1 9-4"/><path d="M3 12c3-4 6 1 9-3s6-1 9-4" opacity=".6"/><path d="M3 21c3-3 6 0 9-2s6 0 9-2" opacity=".6"/>',
    shadows: '<circle cx="8" cy="8" r="3.5"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5"/><path d="M9 21l11-6v4l-7 3z" fill="currentColor" opacity=".45"/>',
    haze: '<path d="M4 9h12M2 13h17M5 17h14"/><path d="M17 6a3 3 0 015 2"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    studio: '<path d="M12 21V11"/><path d="M12 11c-5 0-7-4-7-7 4 0 7 2 7 7zM12 13c4 0 7-3 7-6-4 0-7 2-7 6z"/>',
    capture: '<path d="M4 7h3l2-2.5h6L17 7h3v12H4z"/><circle cx="12" cy="13" r="3.6"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const input = (id) => document.getElementById(id);
  const setInput = (id, on) => { const el = input(id); if (!el || el.checked === on) return; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };

  /* ---------------------------------------------------------------- view modes */
  S.view = S.view || 'natural';
  function setView(v) {
    if (v === 'stands' && !LAYERS.standTex) {
      if (S.georef) { showToast('Reading the forest inventory for this square…'); LAYERS.choices.forest = true; loadLayers().then(() => { if (LAYERS.standTex) setView('stands'); else showToast('The forest inventory could not be read here (Map ▸ GIS layers shows why)'); }); }
      else showToast('The Stands view shows the NS forest inventory: load an HRDEM square first (the demonstration terrain is synthetic)');
      return;
    }
    S.view = v; S.xray = v === 'xray'; setInput('bareToggle', v === 'relief');
    renderLegend(); sync();
    showToast({ natural: 'Natural view', xray: 'X-ray: foliage thinned, every plant in its species colour', stands: 'Stands: the forest inventory on the terrain — click with Identify to read a stand', relief: 'Relief: bare earth, no vegetation' }[v]);
  }
  /* ---------------------------------------------------------------- click tools */
  const TOOL_INPUT = { pin: 'pinToggle', place: 'placeToggle' };
  function setTool(t) {
    const cur = activeTool(), next = cur === t ? null : t;
    S.identify = next === 'identify'; if (typeof paintSetActive === 'function') paintSetActive(next === 'paint' || next === 'scatter' || next === 'grass', next === 'scatter' || next === 'grass' ? next : 'biome'); for (const [k, id] of Object.entries(TOOL_INPUT)) setInput(id, next === k);
    if (window.OzoneScene && OzoneScene.toolSet) OzoneScene.toolSet(next === 'select' ? 'select' : null); // the Scene Designer's Select tool (sceneobjects.js)
    if (next === 'identify') { document.exitPointerLock?.(); showToast('Identify: click the terrain to read what is there'); }
    if (!S.identify) hideProbe(); sync();
  }
  function activeTool() { return typeof PAINT !== 'undefined' && PAINT.active ? (PAINT.tool === 'scatter' || PAINT.tool === 'grass' ? PAINT.tool : 'paint') : S.identify ? 'identify' : input('pinToggle')?.checked ? 'pin' : input('placeToggle')?.checked ? 'place' : window.OzoneScene && OzoneScene.tool && OzoneScene.tool() === 'select' ? 'select' : null; }

  /* ---------------------------------------------------------------- the identify probe */
  const probe = document.createElement('div'); probe.className = 'probe'; probe.hidden = true;
  const probeLayer = document.createElement('div'); probeLayer.id = 'probeLayer'; probeLayer.className = 'pin-layer'; probeLayer.append(probe); document.getElementById('app').append(probeLayer);
  let probeAt = null;
  function hideProbe() { probe.hidden = true; probeAt = null; }
  window.identifyClick = function (e) {
    if (!S.identify) return false;
    const locked = document.pointerLockElement === canvas, r = canvas.getBoundingClientRect(), g = groundAt(locked ? 0 : (e.clientX - r.left) / r.width * 2 - 1, locked ? 0 : 1 - (e.clientY - r.top) / r.height * 2);
    if (!g) { showToast('That point is off the terrain'); return true; }
    probeAt = g; probe.innerHTML = ''; probe.hidden = false;
    const card = document.createElement('div'); card.className = 'pin-card probe-card';
    const b = document.createElement('b'); b.textContent = 'Here'; card.append(b);
    for (const [k, v] of identifyAt(g[0], g[1])) { const d = document.createElement('div'); const a = document.createElement('span'); a.textContent = k; const c = document.createElement('code'); c.textContent = v; d.append(a, c); card.append(d); }
    const acts = document.createElement('div'); acts.className = 'pin-card-acts';
    const pin = document.createElement('button'); pin.className = 'quiet-button'; pin.textContent = 'Drop a pin here'; pin.addEventListener('click', (ev) => { ev.stopPropagation(); dropPin(g[0], g[1]); });
    const x = document.createElement('button'); x.className = 'quiet-button'; x.textContent = 'Close'; x.addEventListener('click', (ev) => { ev.stopPropagation(); hideProbe(); });
    acts.append(pin, x); card.append(acts);
    const dot = document.createElement('i'); dot.className = 'probe-dot'; probe.append(dot, card);
    return true;
  };
  window.updateToolbarOverlays = function (proj, view) {
    if (!probeAt || probe.hidden) return;
    const M = mul4(proj, view), [x, z] = probeAt, y = heightAt(x, z), cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (cw <= 0.1) { probe.style.display = 'none'; return; }
    probe.style.display = ''; probe.style.transform = `translate(${((cx / cw * 0.5 + 0.5) * canvas.clientWidth).toFixed(1)}px,${((1 - (cy / cw * 0.5 + 0.5)) * canvas.clientHeight).toFixed(1)}px)`;
  };

  /* ---------------------------------------------------------------- the x-ray legend */
  const legend = document.createElement('div'); legend.className = 'xray-legend panel'; legend.hidden = true; document.getElementById('app').append(legend);
  function renderLegend() {
    legend.hidden = !S.xray; if (!S.xray) return;
    const by = {}; for (const g of forestGroups) { if (!g.n) continue; const k = xraySpecies(g), col = xrayColor(g), kind = XRAY_KIND[k] || XRAY_KIND[g.name]; const key = kind || k; (by[key] = by[key] || { n: 0, col: XRAY_COLORS[key] || col, tree: !kind }).n += g.n; }
    const name = (k) => ({ fern: 'Ferns', shrub: 'Shrubs and saplings', ground: 'Grasses, sedges, forbs', dead: 'Snags, logs, stumps', rock: 'Rocks' })[k] || (window.VegEngine ? VegEngine.speciesName(k) : k);
    const rows = Object.entries(by).sort((a, b) => (b[1].tree - a[1].tree) || b[1].n - a[1].n);
    legend.innerHTML = '<div class="eyebrow">X-RAY · SPECIES</div>';
    if (!rows.length) { const p = document.createElement('small'); p.textContent = 'No plants in view yet.'; legend.append(p); }
    for (const [k, v] of rows) { const r = document.createElement('div'); r.className = 'xl-row' + (v.tree ? '' : ' minor'); const sw = document.createElement('i'); sw.style.background = `rgb(${v.col.map((c) => Math.round(c * 255)).join(',')})`; const t = document.createElement('span'); t.textContent = name(k); const n = document.createElement('b'); n.textContent = v.n.toLocaleString(); r.append(sw, t, n); legend.append(r); }
    const sl = document.createElement('label'); sl.className = 'xl-keep'; sl.textContent = 'Foliage shown'; const rg = document.createElement('input'); rg.type = 'range'; rg.min = '0'; rg.max = '0.7'; rg.step = '0.02'; rg.value = String(S.xrayKeep); rg.addEventListener('input', () => { S.xrayKeep = +rg.value; }); sl.append(rg); legend.append(sl);
  }

  /* ---------------------------------------------------------------- the bar */
  const GROUPS = [
    { label: 'MOVE', items: [['walk', 'Walk (1)', () => navigateStudio('walk'), () => S.mode === 'walk'], ['fly', 'Fly (2)', () => navigateStudio('fly'), () => S.mode === 'fly'], ['orbit', 'Orbit (3)', () => navigateStudio('orbit'), () => S.mode === 'orbit'], ['drive', 'Drive the field truck (4)', () => navigateStudio('drive'), () => S.mode === 'drive']] },
    { label: 'VIEW', cls: 'tb-view', items: [['natural', 'Natural view (5)', () => setView('natural'), () => S.view === 'natural'], ['xray', 'X-ray: see through the foliage, plants coloured by species (6 or X)', () => setView(S.view === 'xray' ? 'natural' : 'xray'), () => S.view === 'xray'],
      ['stands', 'Stands: the forest inventory draped on the terrain (7)', () => setView(S.view === 'stands' ? 'natural' : 'stands'), () => S.view === 'stands'], ['relief', 'Relief: bare earth (8)', () => setView(S.view === 'relief' ? 'natural' : 'relief'), () => S.view === 'relief']] },
    { label: 'TOOLS', items: [['identify', 'Identify: click the terrain to read what is there (I)', () => setTool('identify'), () => activeTool() === 'identify'], ['pin', 'Drop pins: lat/long, UTM, elevation (P)', () => setTool('pin'), () => activeTool() === 'pin'], ['place', 'Place a model from the library', () => setTool('place'), () => activeTool() === 'place'], ['paint', 'Paint biomes: brush vegetation types onto the land (B)', () => setTool('paint'), () => activeTool() === 'paint']] },
    { label: 'SHOW', items: [['buildings', 'Buildings', () => setInput('buildingToggle', !input('buildingToggle').checked), () => input('buildingToggle')?.checked && LAYERS.bmesh], ['contours', 'Elevation contours', () => setInput('contourToggle', !input('contourToggle').checked), () => input('contourToggle')?.checked],
      ['shadows', 'Sun shadows', () => setInput('shadowToggle', !input('shadowToggle').checked), () => input('shadowToggle')?.checked], ['haze', 'Atmospheric haze', () => setInput('hazeToggle', !input('hazeToggle').checked), () => input('hazeToggle')?.checked]] },
    { label: '', items: [['map', 'Load an area (the map)', () => input('mapLoadButton')?.click()], ['studio', 'Plant Studio', () => input('vegStudioOpen')?.click()], ['capture', 'Capture view', () => input('captureButton')?.click()],
      ['panel', 'Show or hide the side panel', () => (input('sidePanel').classList.contains('collapsed') ? input('expandPanel') : input('collapsePanel')).click(), () => !input('sidePanel').classList.contains('collapsed')]] },
  ];
  const bar = document.createElement('nav'); bar.id = 'toolBar'; bar.className = 'tool-bar'; bar.setAttribute('aria-label', 'Tools');
  const buttons = [];
  for (const g of GROUPS) {
    const grp = document.createElement('div'); grp.className = 'tb-group ' + (g.cls || ''); grp.setAttribute('role', 'group'); if (g.label) grp.setAttribute('aria-label', g.label);
    const row = document.createElement('div'); row.className = 'tb-row';
    for (const [k, title, act, lit] of g.items) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tb-btn'; b.dataset.tool = k; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = svg(k);
      b.addEventListener('click', (e) => { e.stopPropagation(); act(); sync(); }); row.append(b); buttons.push([b, lit]);
    }
    grp.append(row); if (g.label) { const l = document.createElement('small'); l.textContent = g.label; grp.append(l); }
    bar.append(grp);
  }
  document.getElementById('app').append(bar);
  function sync() { for (const [b, lit] of buttons) { if (!lit) continue; const on = !!lit(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } }
  setInterval(() => { sync(); if (S.xray) renderLegend(); }, 400); sync();
  // The bare-earth switch in the Terrain tab is the Relief view; keep the bar's view in step when it is used there.
  input('bareToggle')?.addEventListener('change', (e) => { if (e.target.checked) { S.view = 'relief'; S.xray = false; } else if (S.view === 'relief') S.view = 'natural'; renderLegend(); sync(); });

  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase(); if (document.body.dataset.play || window.IslandFlight?.active) return; if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase(); if (e.altKey && /^Digit/.test(e.code || '')) return; // Alt+digit is the Orbit view's (app.js)
    if (k === '5') setView('natural'); else if (k === '6' || k === 'x') setView(S.view === 'xray' ? 'natural' : 'xray'); else if (k === '7') setView(S.view === 'stands' ? 'natural' : 'stands'); else if (k === '8') setView(S.view === 'relief' ? 'natural' : 'relief');
    else if (k === 'i') setTool('identify'); else if (k === 'p') setTool('pin'); else if (k === 'b' && !e.ctrlKey && !e.metaKey && S.mode !== 'drive') setTool('paint'); /* in a vehicle B is the brake */ else if (k === 't' && !e.ctrlKey && !e.metaKey && !e.altKey && window.GrassPaint) setTool('grass');
  });
  window.TerrainExplorer && Object.assign(window.TerrainExplorer, { setView, setTool, activeTool, identifyAt: (x, z) => identifyAt(x, z) });
})();
