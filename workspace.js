/* OZONE — the PROJECT WORKSPACE (classic script after viewtabs.js). Drawn by project.css.
 *
 * After GPS2026felt's Workspace: ONE browser for the project in hand and for every other project, opened as a tab of the
 * viewport (viewtabs.js). The navigation on the left and the page on the right are drawn from ONE description of the
 * sections, each reading the app as it is now — the project record (project.js), the earthworks' own operation list, the
 * data layers' own runtime — so the Workspace cannot hold a second copy of anything.
 *
 *   THIS PROJECT   Overview (name, the fields a layout's title block prints, the terrain's facts)
 *                  Designs (the earthworks operations: roads, watercourses, waterbodies, pads… with their volumes)
 *                  Data layers · Saved views · Layout sheets · Pins and models
 *   ALL PROJECTS   every project record in this browser, and the map loader's areas that have none yet.
 *                  A project is OPENED by loading its terrain again from where it came; its record, layers, views,
 *                  sheets, earthworks and paint are then the ones kept for that terrain.
 *
 * A SAVED VIEW is a camera for the one 3D view: where it stands, how it moves, and a picture of what it saw.
 */
(function () {
  const U = window.OzUI, VT = window.ViewTabs, PM = window.HRDEMProject; if (!U || !VT || !window.Project) return;
  const el = U.el, W = { el: null, sec: 'overview', all: [], q: '' }, P = () => Project.current(), EW = () => window.Earthworks;
  const btn = (icon, text, fn, title, cls) => el('button', { class: 'oz-btn' + (cls ? ' ' + cls : ''), type: 'button', title: title || text, onclick: fn }, icon ? U.icon(icon, 14) : null, text);
  const fact = (k, v) => el('div', { class: 'ws-fact' }, el('small', { text: k }), el('b', { text: v }));
  const m3 = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : (+v).toFixed(1)) + ' m³';
  const ops = () => { try { return EW() && EW().state.ops.length ? EW().report().operations : []; } catch (e) { return []; } };
  const text = (id) => (document.getElementById(id)?.textContent || '').trim();

  /* ---------------------------------------------------------------- saved views */
  function saveView(name) {
    const p = P(); if (!p) return; if (VT.state.mode !== 'scene' && VT.state.mode !== 'split') VT.show('scene');
    const v = PM.normView({ name: name || PM.uniqueName(p.views, 'View'), mode: ['walk', 'fly', 'orbit'].includes(S.mode) ? S.mode : 'fly', camera: { ...S.camera }, orbit: { ...S.orbit }, thumb: Project.snapshot(320) });
    p.views.unshift(v); Project.touch(); showToast(`“${v.name}” saved — Workspace ▸ Saved views`); render(); return v;
  }
  function goView(id) { const v = P() && P().views.find((x) => x.id === id); if (!v) return; VT.show('scene'); if (typeof setMode === 'function') setMode(v.mode); if (v.orbit) Object.assign(S.orbit, v.orbit); Object.assign(S.camera, v.camera); showToast(v.name); }

  /* ---------------------------------------------------------------- the sections of this project */
  const SECTIONS = [
    ['overview', 'Overview', 'home', () => '', (p) => {
      const field = (k, label, ph, area) => el('label', { class: 'ws-field' + (area ? ' area' : '') }, el('span', { text: label }), el(area ? 'textarea' : 'input', { type: area ? null : 'text', placeholder: ph || '', value: p.info[k] || '', onchange: (e) => { p.info[k] = e.target.value.trim(); Project.touch(true); } }));
      const t = p.terrain, real = !!S.georef;
      return [el('div', { class: 'ws-hero' }, p.thumb ? el('img', { src: p.thumb, alt: '' }) : el('div', { class: 'ws-nothumb' }, U.icon('terrain', 34)),
        el('div', { class: 'ws-hero-main' }, el('label', { class: 'ws-field big' }, el('span', { text: 'Project name' }), el('input', { type: 'text', value: p.name, onchange: (e) => { Project.rename(e.target.value); VT.render(); } })),
          el('div', { class: 'ws-facts' }, fact('Terrain', text('sourceName') || t.source), fact('Square', `${Math.round(t.width)} × ${Math.round(t.depth)} m`), fact('Centre', real ? `${t.origin[0].toFixed(5)}, ${t.origin[1].toFixed(5)}` : 'synthetic'), fact('Elevations', EW() && EW().datum ? EW().datum() : '—'),
            fact('Relief', Number.isFinite(S.min) ? `${S.min.toFixed(1)} – ${S.max.toFixed(1)} m` : '—'), fact('Mode', (S.projectMode || 'procedural').replace(/^./, (c) => c.toUpperCase()))),
          el('div', { class: 'ws-actions' }, btn('camera', 'Update picture', () => { Project.refreshThumb(); setTimeout(render, 80); }, 'Take the picture of this project from the 3D view as it is now'), btn('download', 'Export project file', () => Project.exportFile(), 'One file with the layers, views, sheets, earthworks, paint, grass and pins of this project'), btn('map', 'Change area…', () => document.getElementById('mapLoadButton')?.click())))),
        el('h3', { text: 'Title block' }), el('p', { class: 'ws-note', text: 'Printed on every layout sheet of this project.' }),
        el('div', { class: 'ws-form' }, field('client', 'Client'), field('number', 'Project number'), field('location', 'Location', real ? '' : 'e.g. Wentworth Valley, NS'), field('author', 'Prepared by'), field('company', 'Company'), field('notes', 'Notes', 'Anything worth keeping with the project', true)),
        el('h3', { text: 'In this project' }), el('div', { class: 'ws-tiles' }, SECTIONS.slice(1).map(([id, label, icon, count]) => el('button', { class: 'ws-tile', type: 'button', onclick: () => go(id) }, U.icon(icon, 20), el('b', { text: label }), el('small', { text: count(p) || '—' }))))];
    }],
    ['designs', 'Designs', 'road', () => { const n = EW() ? EW().state.ops.length : 0; return n ? n + ' operation' + (n === 1 ? '' : 's') : ''; }, () => {
      const list = ops(), E = EW(); if (!E) return [el('p', { class: 'ws-note', text: 'Earthworks is not loaded.' })];
      const T = (() => { try { return E.report().totals; } catch (e) { return null; } })(), linear = (o) => o.type === 'road' || o.type === 'watercourse';
      return [el('p', { class: 'ws-note', text: 'The design surface is the terrain plus these operations, applied in order. Roads, watercourses and waterbodies are operations like the rest.' }),
        el('div', { class: 'ws-actions' }, btn('terrain', 'Earthworks', () => { VT.show('scene'); E.show(true); }), btn('road', 'Road Studio', () => { VT.show('scene'); window.RoadStudio && RoadStudio.toggle(); }), btn('profile', 'Watercourse Studio', () => { VT.show('scene'); window.WatercourseStudio && WatercourseStudio.show(true, 'design'); }), btn('sheet', 'Plan and profile sheet', () => window.LayoutStudio && LayoutStudio.create('plan-profile'), 'A layout sheet for a road or a watercourse')),
        T && list.length ? el('div', { class: 'ws-facts' }, fact('Cut', m3(T.cutM3)), fact('Fill', m3(T.fillM3)), fact('Net', m3(T.netM3)), fact('Changed', U.fmtArea(T.changedAreaM2)), fact('Deepest cut', T.deepestCutM.toFixed(2) + ' m'), fact('Deepest fill', T.deepestFillM.toFixed(2) + ' m')) : null,
        list.length ? el('table', { class: 'ws-table' }, el('thead', {}, el('tr', {}, ['#', 'Operation', 'Cut', 'Fill', 'Notes', ''].map((h) => el('th', { text: h })))), el('tbody', {}, list.map((o, i) => el('tr', {}, el('td', { text: o.n }), el('td', {}, el('b', { text: o.label || o.type }), o.params && o.params.name ? el('small', { text: ' ' + o.params.name }) : null), el('td', { text: o.stats ? m3(o.stats.cutM3) : '' }), el('td', { text: o.stats ? m3(o.stats.fillM3) : '' }),
            el('td', { class: 'ws-warn', text: o.warnings && o.warnings.length ? o.warnings.length + ' note' + (o.warnings.length === 1 ? '' : 's') : '', title: (o.warnings || []).join('\n') }),
            el('td', { class: 'ws-rowact' }, btn('target', 'Go to', () => { VT.show('scene'); E.goTo && E.goTo(E.state.ops[i]); }), btn('edit', 'Select', () => { VT.show('scene'); E.show(true); E.select(i); }), linear(o) ? btn('profile', 'Profile', () => window.LayoutStudio && LayoutStudio.openProfile(i)) : null)))))
          : el('p', { class: 'ws-empty', text: 'Nothing is designed on this terrain yet. Earthworks, the Road Studio, the Watercourse Studio and the Waterbody Studio add operations here.' })];
    }],
    ['layers', 'Data layers', 'layers', (p) => (p.layers.length ? p.layers.length + ' layer' + (p.layers.length === 1 ? '' : 's') : ''), (p) => {
      const DL = window.DataLayers, site = typeof LAYERS !== 'undefined' ? Object.entries(LAYERS.status) : [];
      return [el('p', { class: 'ws-note', text: 'GIS sources added to this project. They are drawn on the plan view and in layouts, draped on the 3D terrain, read by Identify, and can hand a feature to a design tool.' }),
        el('div', { class: 'ws-actions' }, btn('plus', 'Add a data layer…', () => DL.openAdd(), null, 'primary'), btn('edit', 'Styles and order', () => { VT.show('scene'); OzoneStudio.select('gis', 'dlList'); })),
        p.layers.length ? el('table', { class: 'ws-table' }, el('thead', {}, el('tr', {}, ['', 'Layer', 'Kind', 'Source', 'On this square', ''].map((h) => el('th', { text: h })))), el('tbody', {}, [...p.layers].reverse().map((l) => { const R = DL.runtime.get(l.id) || {};
            return el('tr', { class: R.state === 'error' ? 'bad' : '' }, el('td', {}, el('input', { type: 'checkbox', checked: l.visible, 'aria-label': 'Draw ' + l.name, onchange: (e) => DL.setVisible(l.id, e.target.checked) })), el('td', {}, el('b', { text: l.name })), el('td', { text: l.kind === 'raster' ? 'picture' : 'features' }),
              el('td', { text: { arcgis: 'ArcGIS REST', 'arcgis-image': 'ArcGIS map service', wms: 'WMS', xyz: 'Map tiles', file: 'File' + (l.src.file ? ' · ' + l.src.file : ''), ogc: 'OGC API' }[l.src.type], title: l.src.url || '' }),
              el('td', { text: R.state === 'error' ? 'unavailable' : R.state === 'loading' ? 'reading…' : R.state === 'ok' ? (l.kind === 'raster' ? R.note || 'read' : (R.count || 0).toLocaleString() + ' features') : l.visible ? '' : 'off', title: R.msg || '' }),
              el('td', { class: 'ws-rowact' }, l.kind === 'vector' ? btn('table', 'Table', () => DL.openTable(l.id)) : null, btn('target', 'Zoom', () => { VT.show('scene'); DL.zoomTo(l); }), btn('trash', 'Remove', () => { if (confirm(`Remove “${l.name}” from this project?`)) DL.remove(l.id); }))); })))
          : el('p', { class: 'ws-empty', text: 'No data layers yet.' }),
        el('h3', { text: 'Site model layers' }), el('p', { class: 'ws-note', text: 'Read with the terrain and burnt into the land model: they decide where vegetation grows and which ground is drawn. Changed in the editor’s Map section.' }),
        site.length ? el('div', { class: 'ws-facts' }, site.map(([k, s]) => fact(k, s.state === 'ok' ? s.count + ' features' : s.state === 'loading' ? 'reading…' : 'unavailable'))) : el('p', { class: 'ws-empty', text: S.georef ? 'None read for this square.' : 'The demonstration terrain has none.' })];
    }],
    ['views', 'Saved views', 'camera', (p) => (p.views.length ? p.views.length + ' view' + (p.views.length === 1 ? '' : 's') : ''), (p) => [
      el('p', { class: 'ws-note', text: 'A saved view is a camera for the 3D view: where it stands and how it moves. Open one to stand there again.' }),
      el('div', { class: 'ws-actions' }, btn('camera', 'Save the view as it is now', () => saveView(), null, 'primary')),
      p.views.length ? el('div', { class: 'ws-cards' }, p.views.map((v) => el('div', { class: 'ws-card' }, el('button', { class: 'ws-card-pic', type: 'button', title: 'Go to this view', onclick: () => goView(v.id) }, v.thumb ? el('img', { src: v.thumb, alt: '' }) : U.icon('camera', 26)),
          el('input', { class: 'ws-card-name', type: 'text', value: v.name, 'aria-label': 'View name', onchange: (e) => { v.name = e.target.value.trim().slice(0, 80) || v.name; Project.touch(true); } }), el('small', { text: `${v.mode} · ${U.ago(v.made)}` }),
          el('div', { class: 'ws-rowact' }, btn('target', 'Go', () => goView(v.id)), btn('trash', 'Delete', () => { p.views = p.views.filter((x) => x.id !== v.id); Project.touch(); render(); })))))
        : el('p', { class: 'ws-empty', text: 'No views saved yet.' })]],
    ['sheets', 'Layout sheets', 'sheet', (p) => (p.sheets.length ? p.sheets.length + ' sheet' + (p.sheets.length === 1 ? '' : 's') : ''), (p) => { const LS = window.LayoutStudio;
      return [el('p', { class: 'ws-note', text: 'Branded sheets drawn from this project: a plan and profile of a road or a watercourse, a grading plan with volumes, cross-sections, a rendering. Exported as PDF, SVG or PNG.' }),
        el('div', { class: 'ws-actions' }, btn('plus', 'New sheet…', () => LS && LS.create(), null, 'primary'), p.sheets.length > 1 ? btn('download', 'Export all as one PDF', () => LS && LS.exportAll()) : null),
        p.sheets.length ? el('div', { class: 'ws-cards' }, p.sheets.map((s) => el('div', { class: 'ws-card' }, el('button', { class: 'ws-card-pic sheet', type: 'button', title: 'Open this sheet', onclick: () => LS && LS.open(s.id) }, s.thumb ? el('img', { src: s.thumb, alt: '' }) : U.icon('sheet', 30)),
            el('b', { class: 'ws-card-name', text: s.name }), el('small', { text: `${LS ? LS.describe(s) : ''} · ${U.ago(s.updated)}` }),
            el('div', { class: 'ws-rowact' }, btn('edit', 'Open', () => LS && LS.open(s.id)), btn('copy', 'Duplicate', () => LS && LS.duplicate(s.id)), btn('trash', 'Delete', () => { if (confirm(`Delete the sheet “${s.name}”?`)) LS && LS.remove(s.id); })))))
          : el('p', { class: 'ws-empty', text: 'No sheets yet.' })]; }],
    ['things', 'Pins and models', 'pin', () => { const n = document.querySelectorAll('#pinList .pin-row').length, m = S.placed ? S.placed.length : 0; return [n ? n + ' pins' : '', m ? m.toLocaleString() + ' models' : ''].filter(Boolean).join(' · '); }, () => {
      const pins = window.TerrainExplorer && TerrainExplorer.pins ? TerrainExplorer.pins() : [];
      return [el('div', { class: 'ws-facts' }, fact('Pins', String(pins.length)), fact('Placed models', (S.placed ? S.placed.length : 0).toLocaleString()), fact('Painted biomes', typeof PAINT !== 'undefined' && PAINT.cells ? U.fmtArea(PAINT.cells / (PAINT.n * PAINT.n) * S.width * S.depth) : 'none'), fact('Trees', S.trees ? S.trees.toLocaleString() : '—')),
        el('div', { class: 'ws-actions' }, btn('download', 'Pins as CSV', () => document.getElementById('pinCsv')?.click()), btn('download', 'Pins as GeoJSON', () => document.getElementById('pinGeojson')?.click()), btn('pin', 'Drop pins', () => { VT.show('scene'); OzoneStudio.select('pins'); })),
        pins.length ? el('table', { class: 'ws-table' }, el('thead', {}, el('tr', {}, ['Pin', 'Latitude', 'Longitude', 'Elevation'].map((h) => el('th', { text: h })))), el('tbody', {}, pins.map((q) => el('tr', {}, el('td', { text: q.name }), el('td', { text: q.lat.toFixed(6) }), el('td', { text: q.lon.toFixed(6) }), el('td', { text: q.elev.toFixed(2) + ' m' })))))
          : el('p', { class: 'ws-empty', text: 'No pins dropped on this terrain.' })]; }],
    ['versions', 'Saving and versions', 'history', (p) => (Array.isArray(p.versions) && p.versions.length ? p.versions.length + ' version' + (p.versions.length === 1 ? '' : 's') : ''), (p) => {
      const SV = window.ProjectSave; if (!SV) return [el('p', { class: 'ws-note', text: 'Saving is not loaded.' })];
      const st = SV.status(), list = SV.versions(), kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB');
      let name = null;
      return [el('p', { class: 'ws-note', text: 'Everything in the project is saved as it changes: designs, paint, grass, pins, layers, views, sheets, geology, the placed models and the flight path. A version keeps the whole project as it is at that moment, to come back to.' }),
        el('div', { class: 'ws-facts' }, fact('Kept on', st.storage.label), fact('Last saved', st.saved ? SV.clock(st.saved) : '—'), fact('Versions', String(list.length)), fact('Automatic', `the last ${SV.AUTO_KEEP}`)),
        el('p', { class: 'ws-note', text: st.storage.note }),
        el('div', { class: 'ws-actions' }, btn('save', 'Save now', () => SV.save(), 'Write the project now (Ctrl+S)'),
          (name = el('input', { class: 'ws-search', type: 'text', placeholder: 'Name of the version, e.g. Option B — wider road', 'aria-label': 'Version name', onkeydown: (e) => { if (e.key === 'Enter') e.target.nextSibling.click(); } })),
          btn('history', 'Keep a version', async () => { await SV.saveVersion(name.value, false); render(); }, 'Keep the project as it is now as a named version (Ctrl+Shift+S)', 'primary'),
          btn('download', 'Export file', () => Project.exportFile(), 'Save the project as a file, to keep elsewhere or to send')),
        list.length ? el('table', { class: 'ws-table' }, el('thead', {}, el('tr', {}, ['Version', 'Kept', 'What it holds', 'Size', ''].map((h) => el('th', { text: h })))),
          el('tbody', {}, list.map((v) => el('tr', {},
            el('td', {}, el('input', { class: 'ws-card-name', type: 'text', value: v.name, 'aria-label': 'Version name', title: v.auto ? 'Kept automatically; renaming it keeps it for good' : '', onchange: (e) => { SV.renameVersion(v.id, e.target.value); render(); } }), v.auto ? el('small', { class: 'ws-note', text: ' automatic' }) : null),
            el('td', { text: SV.day(v.at) }), el('td', { text: SV.describe(v.sum || {}) }), el('td', { text: kb(v.size || 0) }),
            el('td', { class: 'ws-rowact' }, btn('refresh', 'Restore', async () => { if (await SV.restore(v.id)) render(); }, 'Bring the project back to this version (the project as it is now is kept first)'),
              btn('trash', 'Delete', async () => { if (confirm(`Delete the version “${v.name}”?`)) { await SV.removeVersion(v.id); render(); } }))))))
          : el('p', { class: 'ws-empty', text: 'No versions yet. One is kept at the start of each session and every twenty minutes of changes; keep your own with a name at any time.' })];
    }],
  ];

  /* ---------------------------------------------------------------- all projects */
  function allProjects() {
    const cur = P(), q = W.q.toLowerCase(), aois = window.HRDEMMapLoader ? HRDEMMapLoader.aois() : [], have = new Set(W.all.map((p) => p.aoi).filter(Boolean));
    const rows = W.all.filter((p) => !q || p.name.toLowerCase().includes(q)), bare = aois.filter((a) => !have.has(a.id) && (!q || a.name.toLowerCase().includes(q)));
    const card = (p) => { const here = cur && p.id === cur.id;
      return el('div', { class: 'ws-card proj' + (here ? ' here' : '') }, el('button', { class: 'ws-card-pic', type: 'button', title: here ? 'This project' : 'Open this project', onclick: () => (here ? go('overview') : openProject(p.id)) }, p.thumb ? el('img', { src: p.thumb, alt: '' }) : U.icon('terrain', 28)),
        el('b', { class: 'ws-card-name', text: p.name || 'Untitled' }), el('small', { text: `${Math.round(p.terrain.width)} m · ${p.terrain.source === 'demo' ? 'demonstration' : /^proc:/.test(p.terrain.source) ? 'generated world' : /^planet:/.test(p.terrain.source) ? 'square of a planet' : p.terrain.georef ? 'HRDEM' : 'imported file'} · ${U.ago(p.opened || p.updated)}` }),
        el('small', { text: [[p.layers.length, 'layer'], [p.views.length, 'view'], [p.sheets.length, 'sheet']].filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(' · ') || 'nothing added yet' }),
        el('div', { class: 'ws-rowact' }, here ? el('span', { class: 'ws-here', text: 'OPEN' }) : btn('map', 'Open', () => openProject(p.id)), btn('download', 'File', () => Project.exportFile(p.id), 'Export this project as a file'),
          here ? null : btn('trash', 'Delete', async () => { if (confirm(`Delete the project record “${p.name}”? Its layers, views and sheets go with it; its earthworks and paint stay with the terrain.`)) { await Project.remove(p.id); refresh(); } }))); };
    return [el('div', { class: 'ws-actions' }, (W.searchEl = W.searchEl || el('input', { class: 'ws-search', type: 'search', placeholder: 'Search projects…', 'aria-label': 'Search projects', oninput: (e) => { W.q = e.target.value; renderPage(); W.searchEl.focus(); } })), btn('plus', 'New project…', () => window.HRDEMMapLoader && HRDEMMapLoader.open(), 'Place a square on the map', 'primary'),
        btn('upload', 'Import a project file…', async () => { const f = await U.pickFile('.json,.ozone'); if (!f) return; try { await Project.importFile(f); refresh(); } catch (e) { showToast(e.message); } })),
      rows.length ? el('div', { class: 'ws-cards' }, rows.map(card)) : el('p', { class: 'ws-empty', text: 'No project matches.' }),
      bare.length ? el('h3', { text: 'Areas without a project record yet' }) : null, bare.length ? el('p', { class: 'ws-note', text: 'Loaded before projects were kept. Opening one makes its record; its earthworks, paint and pins are already kept with the terrain.' }) : null,
      bare.length ? el('div', { class: 'ws-cards' }, bare.map((a) => el('div', { class: 'ws-card proj' }, el('div', { class: 'ws-card-pic' }, U.icon('map', 28)), el('b', { class: 'ws-card-name', text: a.name }), el('small', { text: `${a.size} m · ${U.ago(a.opened || a.created)}` }), el('div', { class: 'ws-rowact' }, btn('map', 'Open', () => { VT.show('scene'); HRDEMMapLoader.openAoi(a.id); }))))) : null];
  }
  function openProject(id) { VT.show('scene'); Project.open(id); }

  /* ---------------------------------------------------------------- drawing */
  let page = null, nav = null;
  function go(sec) { W.sec = sec; render(); if (page) page.scrollTop = 0; }
  function renderPage() { if (!page) return; const p = P(); page.textContent = ''; if (!p) { page.append(el('p', { class: 'ws-empty', text: 'The project is opening…' })); return; }
    const S1 = SECTIONS.find((s) => s[0] === W.sec), title = W.sec === 'all' ? 'All projects' : S1 ? S1[1] : '';
    page.append(el('div', { class: 'ws-head' }, el('h2', { text: title }), el('small', { text: W.sec === 'all' ? `${W.all.length} kept in this browser` : p.name })));
    try { page.append(...(W.sec === 'all' ? allProjects() : S1[4](p)).flat().filter(Boolean)); } catch (e) { console.error('[workspace]', e); page.append(el('p', { class: 'ws-empty', text: 'This section could not be drawn: ' + e.message })); } }
  function render() {
    if (!W.el || W.el.hidden) return; const p = P(); nav.textContent = '';
    nav.append(el('small', { class: 'ws-cap', text: 'THIS PROJECT' }), el('b', { class: 'ws-pname', text: p ? p.name : '…' }));
    for (const [id, label, icon, count] of SECTIONS) nav.append(el('button', { class: 'ws-nav' + (W.sec === id ? ' on' : ''), type: 'button', onclick: () => go(id) }, U.icon(icon, 15), el('span', { text: label }), el('small', { text: p ? count(p) : '' })));
    nav.append(el('small', { class: 'ws-cap', text: 'LIBRARY' }), el('button', { class: 'ws-nav' + (W.sec === 'all' ? ' on' : ''), type: 'button', onclick: () => go('all') }, U.icon('folder', 15), el('span', { text: 'All projects' }), el('small', { text: String(W.all.length || '') })));
    renderPage();
  }
  async function refresh() { W.all = await Project.list(); render(); }
  function open(sec) {
    if (sec) W.sec = sec;
    VT.openDoc({ id: 'workspace', title: 'Workspace', icon: 'layers', cls: 'ws', mount: (host) => { W.el = host; nav = el('nav', { class: 'ws-side', 'aria-label': 'Workspace sections' }); page = el('div', { class: 'ws-page' }); host.append(nav, page); }, onShow: () => { refresh(); }, onClose: () => { W.el = null; page = nav = null; } });
    refresh();
  }
  let t = 0; const soon = () => { clearTimeout(t); t = setTimeout(() => { if (W.el && !W.el.hidden && !W.el.contains(document.activeElement?.matches?.('input,textarea') ? document.activeElement : null)) refresh(); }, 250); };
  window.addEventListener('ozone-project', soon); window.addEventListener('ozone-layers', soon); window.addEventListener('ozone-project-versions', soon);
  window.Workspace = { open, saveView, goView, refresh, state: W };
})();
