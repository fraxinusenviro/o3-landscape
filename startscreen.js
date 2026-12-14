/* THE START SCREEN (1.71): the picker's top level, Start · Projects · Library · Settings.
 * Start is the picker as it was (a source chosen, an area placed, a world or a planet set up), with a sidebar of
 * projects, templates and an import menu. Projects lists every saved project and area together; Library shows the
 * models the explorer draws; Settings holds the few switches kept in this browser. maploader.js, procworld.js and
 * planetview.js still own the panes: this file only moves between them and starts them. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), box = $('mapPicker'); if (!box || !box.querySelector('.mp-nav')) return;
  const ML = () => window.HRDEMMapLoader, PJ = () => window.Project, TE = () => window.TerrainExplorer;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  const toast = (m) => (TE() && TE().showToast ? TE().showToast(m) : console.log(m));
  const ago = (t) => { if (!t) return ''; const s = (Date.now() - t) / 1000; return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' h ago' : s < 2592000 ? Math.round(s / 86400) + ' days ago' : new Date(t).toLocaleDateString(); };
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');

  /* ---------------------------------------------------------------- the views */
  let view = 'start';
  function go(v) {
    view = v; box.dataset.view = v;
    for (const b of box.querySelectorAll('.mp-nav-tabs [data-view]')) { const on = b.dataset.view === v; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    box.querySelector('.mp-body').hidden = v !== 'start';
    for (const s of box.querySelectorAll('.mp-view')) s.hidden = s.dataset.view !== v;
    if (v === 'projects') projects(); else if (v === 'library') library(); else if (v === 'settings') settings();
  }
  for (const b of box.querySelectorAll('.mp-nav-tabs [data-view]')) b.addEventListener('click', () => go(b.dataset.view));
  // Each time the picker opens it opens on Start, where the panes are.
  new MutationObserver(() => { if (!box.hidden) { if (view !== 'start') go('start'); thumbs(); } else closeMenus(); }).observe(box, { attributes: true, attributeFilter: ['hidden'] });

  /* ---------------------------------------------------------------- the sidebar */
  const side = box.querySelector('.mp-side');
  function chips(row, val) { for (const b of row.querySelectorAll('[data-pf]')) { const on = b.dataset.pf === val; b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); } }
  const sideFilter = side.querySelector('.mp-filter');
  sideFilter.addEventListener('click', (e) => { const b = e.target.closest('[data-pf]'); if (!b || !ML()) return; chips(sideFilter, ML().areas.filter(b.dataset.pf)); });
  $('mpOpenProj').addEventListener('click', () => go('projects'));

  const menu = $('mpImportMenu');
  function closeMenus() { menu.hidden = true; $('mpImport').setAttribute('aria-expanded', 'false'); for (const m of box.querySelectorAll('.mp-proj .mp-menu')) m.hidden = true; }
  $('mpImport').addEventListener('click', (e) => { e.stopPropagation(); const was = menu.hidden; closeMenus(); menu.hidden = !was; $('mpImport').setAttribute('aria-expanded', was ? 'true' : 'false'); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.mp-menu') && !e.target.closest('[data-more]')) closeMenus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-import]'); if (!b) return; closeMenus();
    if (b.dataset.import === 'project') { $('mpImportFile').value = ''; $('mpImportFile').click(); return; }
    // An elevation file: the engine's own import, with the picker out of the way.
    if (ML() && ML().isBusy && ML().isBusy()) return; ML() && ML().close(); $('demFile') && $('demFile').click();
  });
  $('mpImportFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f || !PJ()) return;
    try { const p = await PJ().importFile(f); if (p) { ML() && ML().areas.render(); if (view === 'projects') projects(); } } catch (err) { console.error(err); toast('That file could not be read as an OZONE project: ' + (err.message || err)); }
  });

  /* TEMPLATES: a place to start from, set up in its pane (nothing is loaded until GENERATE or LOAD). */
  const TEMPLATES = [
    { name: 'Lake country', sub: 'Generated · 1 km', src: 'proc', p: { landform: 'lakes', size: 1000, relief: 1, water: 0 } },
    { name: 'River valley', sub: 'Generated · 500 m', src: 'proc', p: { landform: 'valley', size: 500, relief: 1.1 } },
    { name: 'Coast', sub: 'Generated · 1 km', src: 'proc', p: { landform: 'coast', size: 1000, relief: 1, water: 0 } },
    { name: 'Highland barrens', sub: 'Generated · 2 km', src: 'proc', p: { landform: 'highland', size: 2000, relief: 1.2, water: 0 } },
    { name: 'Dry planet', sub: 'Closed lakes and salt pans', src: 'planet', p: { radius: 10000, temp: 0.6, rain: -0.8, sea: -0.3 } },
    { name: 'Wet planet', sub: 'Rivers, wetlands, forest', src: 'planet', p: { radius: 10000, temp: 0, rain: 0.8, sea: 0.2, perm: 0.7 } },
  ];
  $('mpTemplates').innerHTML = TEMPLATES.map((t, i) => `<button type="button" class="mp-tpl" data-tpl="${i}" title="Set up ${esc(t.name.toLowerCase())}: change anything, then generate it"><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></button>`).join('');
  $('mpTemplates').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]'); if (!b || (ML() && ML().isBusy && ML().isBusy())) return; const t = TEMPLATES[+b.dataset.tpl], UI = window.OzoneProcUI;
    ML() && ML().areas.active(null); ML() && ML().areas.render(); go('start');
    if (t.src === 'proc' && UI && UI.set) { UI.show('proc'); UI.set({ ...t.p, seed: 1 + Math.floor(Math.random() * 999998) }, ''); }
    if (t.src === 'planet' && window.OzonePlanetUI && window.OzonePlanetUI.set) { UI && UI.show('planet'); window.OzonePlanetUI.set({ ...t.p, seed: 1 + Math.floor(Math.random() * 999998) }, ''); }
  });

  /* ---------------------------------------------------------------- the planet's tabs */
  const plTabs = box.querySelector('.pl-tabs');
  if (plTabs) plTabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pltab]'); if (!b) return; const t = b.dataset.pltab;
    for (const x of plTabs.querySelectorAll('[data-pltab]')) { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (const p of box.querySelectorAll('.pl-tab[data-pltab]')) p.hidden = p.dataset.pltab !== t;
  });

  /* ---------------------------------------------------------------- quick presets (the procedural pane) */
  const PRESETS = [
    { name: 'Gentle', title: 'Low relief, high water', p: { relief: 0.6, water: 0.5 } },
    { name: 'Natural', title: "The landform's own relief and water", p: { relief: 1, water: 0 } },
    { name: 'Rugged', title: 'High relief, low water', p: { relief: 1.6, water: -0.4 } },
    { name: 'Flooded', title: 'The water high over the low ground', p: { relief: 0.9, water: 1 } },
    { name: 'Large', title: 'A 2 km square', p: { size: 2000 } },
  ];
  if ($('pwPresets')) {
    $('pwPresets').innerHTML = PRESETS.map((p, i) => `<button type="button" class="mp-chip" data-preset="${i}" title="${esc(p.title)}">${esc(p.name)}</button>`).join('');
    $('pwPresets').addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b && window.OzoneProcUI && window.OzoneProcUI.set) window.OzoneProcUI.set(PRESETS[+b.dataset.preset].p); });
  }

  /* ---------------------------------------------------------------- the source cards' pictures */
  let thumbed = false;
  function paint(cv, px, rgba) {
    const s = document.createElement('canvas'); s.width = s.height = px; s.getContext('2d').putImageData(new ImageData(rgba, px, px), 0, 0);
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, k = Math.max(W, H) / px; g.imageSmoothingEnabled = true; g.drawImage(s, (W - px * k) / 2, (H - px * k) / 2, px * k, px * k);
  }
  function thumbs() {
    if (thumbed) return; thumbed = true;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 120)), cv = (k) => box.querySelector(`[data-thumb="${k}"]`);
    // Real terrain: a hillshade of a LiDAR-like ridge and valley (drawn, not fetched: the start screen works offline).
    idle(() => {
      const c = cv('real'); if (!c) return; const W = c.width, H = c.height, img = new Uint8ClampedArray(W * H * 4), N = window.OzoneProcWorld && window.OzoneProcWorld.makeNoise ? window.OzoneProcWorld.makeNoise(17) : null;
      const h = (x, y) => 40 * Math.sin(x * 0.045 + Math.sin(y * 0.03) * 1.6) + 26 * Math.cos(y * 0.05 - x * 0.012) + (N ? 14 * N(x * 0.06, y * 0.06) + 4 * N(x * 0.3, y * 0.3) : 0) - 30 * Math.exp(-((y - H * 0.55 - 10 * Math.sin(x * 0.05)) ** 2) / 60);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const gx = h(x + 1, y) - h(x - 1, y), gy = h(x, y + 1) - h(x, y - 1), sh = Math.max(0.25, Math.min(1.25, 0.75 - (gx * 0.7 + gy * 0.7) * 0.06)), e = h(x, y), k = (y * W + x) * 4, t = Math.max(0, Math.min(1, (e + 60) / 140));
        img[k] = (70 + 60 * t) * sh; img[k + 1] = (96 + 50 * t) * sh; img[k + 2] = (78 + 34 * t) * sh; img[k + 3] = 255;
      }
      c.getContext('2d').putImageData(new ImageData(img, W, H), 0, 0);
    });
    idle(() => { const c = cv('proc'), PW = window.OzoneProcWorld; if (!c || !PW) return; try { const v = PW.preview(PW.make({ landform: 'lakes', seed: 4211, size: 500 }), 96); paint(c, v.px, v.rgba); } catch (e) { console.warn('[start] world picture', e); } });
    idle(() => {
      const c = cv('planet'), PL = window.OzonePlanet; if (!c || !PL) return;
      try { const v = PL.preview(PL.make({ seed: 3, radius: 10000 }), 112, 18, 40), g = c.getContext('2d'); g.fillStyle = '#05080c'; g.fillRect(0, 0, c.width, c.height); const s = document.createElement('canvas'); s.width = s.height = v.px; s.getContext('2d').putImageData(new ImageData(v.rgba, v.px, v.px), 0, 0); g.drawImage(s, (c.width - c.height * 1.1) / 2, -c.height * 0.05, c.height * 1.1, c.height * 1.1); } catch (e) { console.warn('[start] planet picture', e); }
    });
  }

  /* ---------------------------------------------------------------- Projects */
  const projBox = box.querySelector('.mp-view[data-view="projects"]'), projFilter = projBox.querySelector('.mp-filter');
  let pf = 'all', q = '';
  projFilter.addEventListener('click', (e) => { const b = e.target.closest('[data-pf]'); if (!b) return; pf = b.dataset.pf; chips(projFilter, pf); projects(); });
  $('mpProjSearch').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); projects(); });
  const KIND = { real: 'Real terrain', procedural: 'Generated world', planet: 'Planet square', file: 'Elevation file', demo: 'Demonstration' };
  const kindOfSource = (s) => (!s ? 'file' : s === 'demo' ? 'demo' : /^proc:/.test(s) ? 'procedural' : /^planet:/.test(s) ? 'planet' : /^hrdem|^nrcan|^real|^auto|^dtm|^dsm/i.test(s) ? 'real' : 'file');
  let drawing = 0;
  /** Every project saved in this browser (with its picture, when it was last worked on) and every area in the list that
   *  has no project yet, as one grid. */
  async function projects() {
    const n = ++drawing, grid = $('mpProjGrid'); let recs = [];
    try { recs = PJ() ? await PJ().list() : []; } catch (e) { console.warn('[start] projects', e); }
    if (n !== drawing) return;
    const areas = ML() ? ML().areas.read() : [], used = new Set(recs.map((p) => p.aoi).filter(Boolean)), items = [];
    for (const p of recs) { const a = p.aoi && areas.find((x) => x.id === p.aoi); items.push({ type: 'project', id: p.id, name: p.name, kind: a ? ML().areas.kind(a) : kindOfSource(p.terrain && p.terrain.source), thumb: p.thumb, when: p.opened || p.updated, size: p.terrain && p.terrain.width, aoi: a && a.id }); }
    for (const a of areas) if (!used.has(a.id)) items.push({ type: 'area', id: a.id, name: a.name, kind: ML().areas.kind(a), when: a.opened, size: a.size, aoi: a.id });
    const show = items.filter((it) => (pf === 'all' || it.kind === pf) && (!q || String(it.name).toLowerCase().includes(q))).sort((a, b) => (b.when || 0) - (a.when || 0));
    if (!items.length) { grid.innerHTML = '<div class="mp-empty">No projects yet. Go to <b>Start</b> and begin one: a square of real terrain, a generated world, or a square of a planet.</div>'; return; }
    if (!show.length) { grid.innerHTML = '<div class="mp-empty">Nothing matches.</div>'; return; }
    grid.innerHTML = show.map((it) => `<div class="mp-proj" role="listitem" data-type="${it.type}" data-id="${esc(it.id)}" tabindex="0" title="${esc(it.name)}">
      <div class="mp-proj-pic${it.thumb ? '' : ' none'}">${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy" />` : `<span>${esc((KIND[it.kind] || '').split(' ')[0])}</span>`}</div>
      <b>${esc(it.name)}</b><small>${esc(KIND[it.kind] || '')}${it.size ? ' · ' + km(it.size) : ''}${it.when ? ' · ' + ago(it.when) : ''}${it.type === 'area' ? ' · area only' : ''}</small>
      <button type="button" class="mp-proj-more" data-more title="More" aria-haspopup="menu">…</button>
      <div class="mp-menu" role="menu" hidden><button type="button" role="menuitem" data-act="open">Open</button>${it.type === 'project' ? '<button type="button" role="menuitem" data-act="export">Save a project file</button>' : ''}<button type="button" role="menuitem" data-act="rename">Rename…</button><button type="button" role="menuitem" data-act="del">${it.type === 'project' ? 'Delete project…' : 'Remove from the list'}</button></div></div>`).join('');
  }
  async function act(el, what) {
    const type = el.dataset.type, id = el.dataset.id, areas = ML() ? ML().areas.read() : [];
    if (what === 'open') {
      if (ML() && ML().isBusy && ML().isBusy()) return;
      if (type === 'area') { go('start'); return ML().openAoi(id); }
      const p = await PJ().get(id); if (!p) return; const cur = PJ().current && PJ().current();
      if (cur && cur.id === p.id) { ML().close(); return; }
      go('start'); return PJ().open(id);
    }
    if (what === 'export') return PJ().exportFile(id);
    if (what === 'rename') {
      if (type === 'area') { const a = areas.find((x) => x.id === id); if (!a) return; const n = prompt('Project / area name', a.name); if (n && n.trim()) { a.name = n.trim(); ML().areas.write(areas); ML().areas.render(); } return projects(); }
      const p = await PJ().get(id); if (!p) return; const n = prompt('Project name', p.name); if (!n || !n.trim()) return;
      const cur = PJ().current && PJ().current();
      if (cur && cur.id === id) { cur.name = n.trim(); PJ().touch && PJ().touch(); }
      else { p.name = n.trim(); await PJ().adapters.local.put(p).catch(() => { toast('Renaming is available for the open project, or from the Workspace'); }); }
      return projects();
    }
    if (what === 'del') {
      if (type === 'area') { const a = areas.find((x) => x.id === id); if (a && confirm(`Remove “${a.name}” from the list? (Nothing else is deleted.)`)) { ML().areas.write(areas.filter((x) => x.id !== id)); ML().areas.render(); } return projects(); }
      const p = await PJ().get(id); if (!p) return; const cur = PJ().current && PJ().current();
      if (cur && cur.id === id) { toast('This project is open: open another before deleting it'); return; }
      if (confirm(`Delete the project “${p.name}” — its design, paint, notes and versions? Its area stays in the list.`)) { await PJ().remove(id); projects(); }
    }
  }
  $('mpProjGrid').addEventListener('click', (e) => {
    const el = e.target.closest('.mp-proj'); if (!el) return;
    if (e.target.closest('[data-more]')) { e.stopPropagation(); const m = el.querySelector('.mp-menu'), was = m.hidden; closeMenus(); m.hidden = !was; return; }
    const b = e.target.closest('[data-act]'); if (b) { closeMenus(); act(el, b.dataset.act); return; }
    act(el, 'open');
  });
  $('mpProjGrid').addEventListener('keydown', (e) => { const el = e.target.closest('.mp-proj'); if (el && e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(el, 'open'); } });

  /* ---------------------------------------------------------------- Library */
  let lib = null;
  async function library() {
    const el = $('mpLibrary');
    if (!lib) { el.innerHTML = '<div class="mp-empty">Reading the library…</div>'; try { lib = await (await fetch('library/index.json')).json(); } catch (e) { el.innerHTML = '<div class="mp-empty">The library could not be read (it needs the network the first time).</div>'; return; } }
    const roles = {}; for (const m of lib.models || []) (roles[m.role] = roles[m.role] || []).push(m);
    const BIOMES = window.OzoneProcWorld ? Object.keys(window.OzoneProcWorld.BIOMES || {}).length : 0, PB = window.OzonePlanet ? Object.keys(window.OzonePlanet.BIOMES || {}).length : 0;
    el.innerHTML = `<p class="mp-view-note">The scanned models the explorer draws in place of its own plants and stones, by role. Each is CC0 unless marked. Switch the library on or off in the Models tab once a terrain is open.</p>
      <div class="mp-lib-grid">${Object.entries(roles).sort((a, b) => b[1].length - a[1].length).map(([r, ms]) => `<div class="mp-lib-role"><h3>${esc(r)} <small>${ms.length}</small></h3>${ms.map((m) => `<div class="mp-lib-item"><b>${esc(m.name)}</b><small>${esc(m.source || '')}${m.licence && m.licence !== 'CC0' ? ' · ' + esc(m.licence) : ''}${m.triangles ? ' · ' + (m.triangles / 1000).toFixed(1) + 'k triangles' : ''}</small></div>`).join('')}</div>`).join('')}</div>
      <div class="mp-lib-facts"><span><b>${(lib.models || []).length}</b> scanned models</span>${BIOMES ? `<span><b>${BIOMES}</b> generated-world biomes</span>` : ''}${PB ? `<span><b>${PB}</b> planet biomes</span>` : ''}</div>`;
  }

  /* ---------------------------------------------------------------- Settings */
  // Each is the switch elsewhere in the app, where there is one, so both stay the same.
  const SETTINGS = [
    { key: 'ozone.terrainlod', ctl: 'lodToggle', name: 'Terrain detail by distance', note: 'The ground is drawn finer near you and coarser far off. Off: one level everywhere (slower on large squares).', on: (v) => v !== '0', val: (on) => (on ? '1' : '0') },
    { key: 'ozone.surround', ctl: 'surroundToggle', name: 'Surrounding country', note: 'The land beyond the square, out to the horizon.', on: (v) => v !== '0', val: (on) => (on ? '1' : '0') },
    { key: 'ozone.planetPlants', ctl: 'gvPlants', name: 'Detailed plants on planets', note: 'Trees and plants grown in full around you on a planet. Off: simpler ones, faster on small devices.', on: (v) => v !== 'simple', val: (on) => (on ? 'detailed' : 'simple') },
    { key: 'ozone.planetQuality', ctl: null, name: 'High-quality planet drawing', note: 'Finer ground and longer views on a planet. For a fast graphics card.', on: (v) => v === '1', val: (on) => (on ? '1' : '0') },
  ];
  function settings() {
    const st = PJ() && PJ().storage ? PJ().storage() : null;
    $('mpSettings').innerHTML = SETTINGS.map((s, i) => `<label class="mp-set"><input type="checkbox" data-set="${i}"${s.on(lsGet(s.key)) ? ' checked' : ''} /><span><b>${esc(s.name)}</b><small>${esc(s.note)}</small></span></label>`).join('')
      + `<div class="mp-set mp-set-info"><span><b>Where projects are kept</b><small>${esc(st ? st.label + ' — ' + st.note : 'This browser')}</small></span></div>`
      + `<div class="mp-set mp-set-info"><span><b>Version</b><small>OZONE ${esc(window.OZONE_VERSION || '')}</small></span></div>`;
  }
  $('mpSettings').addEventListener('change', (e) => {
    const i = e.target.dataset.set; if (i == null) return; const s = SETTINGS[+i], on = e.target.checked, c = s.ctl && $(s.ctl);
    if (c && c.type === 'checkbox') { c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); }
    else if (s.key === 'ozone.planetQuality' && $('gvQuality')) { $('gvQuality').value = on ? '1' : '0'; $('gvQuality').dispatchEvent(new Event('change', { bubbles: true })); }
    lsSet(s.key, s.val(on));
  });

  go('start');
  if (!box.hidden) thumbs();
  window.OzoneStart = { go, projects };
})();
