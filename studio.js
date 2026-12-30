/* OZONE — the Studio workspace (classic script after builder.js; shares the explorer's globals). Drawn by studio.css.
 *
 * The arrangement of GPS2026felt's Studio mode, for this engine: a compact header, a tabbed RIBBON, a CONTENTS tree of what
 * the scene holds on the left, the viewport in the middle over an ASSET BROWSER, a contextual EDITOR on the right and a thin
 * status bar. On a phone the same pieces are a drawer and three sheets round a full-width viewport.
 *
 * NOTHING HERE IS A SECOND COPY OF A CONTROL. The shell MOVES the nodes the page already has — the canvas and what floats on
 * it, the old side panel's sections (now the editor's Properties), the brush and scatter options and the model preview from
 * the build toolbar (the editor's Tool pane), the model strip (the asset browser) — so every listener and every id survives.
 * A ribbon button PRESSES the control it stands for (a button bar button, a switch, a panel button) and reads its lit state
 * back from it, the way toolbar.js already did; an eye in Contents is the same switch the editor shows. So the ribbon, the
 * tree and the editor cannot disagree: there is one piece of state, and it is the engine's.
 *
 *  LAYOUT      Chosen from the room the app has (not the device): desktop ≥ 1180 px wide, hybrid ≥ 760, else mobile (also any
 *              window under 500 px tall — a phone on its side). body[data-layout] says which; studio.css does the rest.
 *  WORKSPACE   Dock sizes, which docks are open, the ribbon's tab and fold, the plan view and the tree's folds are kept in
 *              this browser (localStorage `ozone.workspace`). They apply to the desktop arrangement only — a phone never
 *              inherits a desk's panels — and are clamped to the window they are restored into. View ▸ Reset puts them back.
 *  SETTINGS    The ribbon's Settings group: solar hour, view distance, vertical exaggeration, forest density and travel speed as
 *              compact sliders, each moving the editor's own slider. WINDOWS: the plan view (planview.js) over the viewport,
 *              and the plan view or the viewport in a window of its own (popout.js).
 *  ASSETS      The asset browser docks at the SIDE (a column between the viewport and the editor) or along the BOTTOM;
 *              View ▸ Workspace ▸ Assets at side switches, and the choice is kept.
 *  THE CANVAS  resizes itself each frame from its own box (app.js resize()), and every pick reads its bounding box, so a dock
 *              opening, closing or being dragged needs nothing more than the box changing. */
(function () {
  const $s = (id) => document.getElementById(id), app = $s('app'), canvas = $s('world');
  if (!app || !canvas) return;
  const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const ICON = {
    terrain: '<path d="M2 19l6-10 4 6 3-4 7 8z"/>', grid: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M4 15h16M10 4v16M15 4v16"/>', image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
    cover: '<path d="M3 17c3-4 6 1 9-3s6-1 9-4"/><path d="M3 21h18"/><path d="M7 14v-3M12 13V9M17 11V8"/>', contours: '<path d="M3 17c3-4 6 1 9-3s6-1 9-4"/><path d="M3 12c3-4 6 1 9-3s6-1 9-4" opacity=".6"/><path d="M3 21c3-3 6 0 9-2s6 0 9-2" opacity=".6"/>',
    veg: '<path d="M12 21V11"/><path d="M12 11c-5 0-7-4-7-7 4 0 7 2 7 7zM12 13c4 0 7-3 7-6-4 0-7 2-7 6z"/>', tree: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>', fern: '<path d="M5 20C9 16 14 10 19 4"/><path d="M8 17l-3-1M10 14.500l-4-1.500M12.500 12l-4-2M15 9l-3-2M9 16l1 3M11.500 13.500l1.500 3.500M14 10.500l2 3M16.500 7.500l2 2"/>',
    log: '<ellipse cx="6" cy="14" rx="3" ry="4"/><path d="M6 10h12a3 4 0 010 8H6"/><path d="M11 6l2 4"/>', brush: '<path d="M15 3l6 6-8.5 8.5-6-6z"/><path d="M6.5 11.5L3 15c-1 2 0 5 0 6 2 0 4 0 6-1l3.5-3.5"/>', cursor: '<path d="M5 3l14 8-6 2-2 6z"/>', points: '<circle cx="6" cy="7" r="1.2"/><circle cx="12" cy="5" r="1.2"/><circle cx="18" cy="8" r="1.2"/><circle cx="8" cy="13" r="1.2"/><circle cx="15" cy="13" r="1.2"/><circle cx="6" cy="19" r="1.2"/><circle cx="12" cy="18" r="1.2"/><circle cx="18" cy="18" r="1.2"/>',
    water: '<path d="M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>', stream: '<path d="M6 3c0 5 6 5 6 9s-6 4-6 9"/><path d="M13 3c0 5 6 5 6 9s-6 4-6 9" opacity=".6"/>', drop: '<path d="M12 3s6 6.500 6 11a6 6 0 01-12 0c0-4.500 6-11 6-11z"/>',
    wet: '<path d="M4 18h16"/><path d="M7 18v-6M7 12l-2-3M7 13l2-3M13 18v-8M13 10l-2-3M13 11l2-3M18 18v-5M18 13l-1.500-2M18 14l1.500-2"/>', dash: '<path d="M4 16c3-8 13-8 16 0" stroke-dasharray="3 2.5"/>', flood: '<path d="M3 10l9-6 9 6"/><path d="M6 9v5M18 9v5"/><path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 21c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 16l9 5 9-5"/>', building: '<path d="M4 21V9l6-3v15M10 21V4l8 3v14M3 21h18"/>', pin: '<path d="M12 21s-6-6.200-6-11a6 6 0 0112 0c0 4.800-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
    cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M4 7.500l8 4.500 8-4.500M12 12v9"/>', rock: '<path d="M4 18l2-8 5-4 6 2 3 7-2 3z"/><path d="M11 6l1 6 8 3M12 12l-6-2"/>', egg: '<path d="M12 3c4 0 7 6 7 10a7 7 0 01-14 0c0-4 3-10 7-10z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', haze: '<path d="M4 9h12M2 13h17M5 17h14"/>', sky: '<path d="M6 18a4 4 0 010-8 6 6 0 0111.500-1.500A4.500 4.500 0 0118 18z"/>',
    camera: '<path d="M4 7h3l2-2.500h6L17 7h3v12H4z"/><circle cx="12" cy="13" r="3.6"/>', person: '<circle cx="12" cy="4.500" r="2"/><path d="M12 7v6l-3 7M12 13l3 7M8 10l4-3 4 3"/>', path: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18c6 0 4-12 10-12"/>', truck: '<path d="M3 16v-4l2-5h9l3 5h3a1 1 0 011 1v3"/><circle cx="7.500" cy="16.500" r="2"/><circle cx="16.500" cy="16.500" r="2"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',     eye: '<path d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="2.800"/>', eyeOff: '<path d="M4 4l16 16"/><path d="M9.500 6A10 10 0 0112 5.500C18.500 5.500 22 12 22 12a17 17 0 01-3 3.800M6.200 7.700A17 17 0 002 12s3.500 6.500 10 6.500a10 10 0 003.700-.700"/>',
    chev: '<path d="M6 9l6 6 6-6"/>', back: '<path d="M15 6l-6 6 6 6"/>', chevUp: '<path d="M6 15l6-6 6 6"/>', chevL: '<path d="M15 6l-6 6 6 6"/>', chevR: '<path d="M9 6l6 6-6 6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>', reset: '<path d="M4 12a8 8 0 108-8H7"/><path d="M10 1L7 4l3 3"/>', refresh: '<path d="M20 12a8 8 0 11-2.500-5.800"/><path d="M20 4v5h-5"/>',
    panelL: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>', panelR: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>', panelB: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', popout: '<path d="M3 7l4-1.5 4 1.5 4-1.5v11l-4 1.5-4-1.5-4 1.5z"/><path d="M16 3h5v5M21 3l-6 6"/>', pop3d: '<path d="M3 17l5-7 3 4 2-3 4 6z"/><path d="M15 3h6v6M21 3l-6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 114 2c-1 .700-1.500 1.200-1.500 2.500"/><circle cx="12" cy="17" r=".8" fill="currentColor"/>', play: '<path d="M7 4l12 8-12 8z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>', circle: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 2.500"/><circle cx="12" cy="12" r="1.500"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><rect x="8" y="13" width="8" height="5" rx=".5"/>', history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>', file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', gauge: '<path d="M4 16a8 8 0 0116 0"/><path d="M12 16l4-5"/>', tools: '<path d="M14 6a4 4 0 005 5l-9 9-3-3 9-9"/><path d="M5 5l4 4"/>', natural: '<path d="M5 12h14M12 5v14" opacity=".001"/><path d="M4 12h6l2-4 2 8 2-4h4"/>',
  };
  const svg = (k, px = 18) => `<svg class="stu-svg" viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;
  const setInput = (id, on) => { const e = $s(id); if (!e || e.checked === on) return; e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); };
  const press = (id) => $s(id)?.click();
  const txt = (id) => ($s(id)?.textContent || '').trim();
  const selText = (id) => { const s = $s(id); return s && s.selectedOptions[0] ? s.selectedOptions[0].textContent : ''; };

  /* ---------------------------------------------------------------- what is kept */
  const KEY = 'ozone.workspace';
  const DEFAULTS = () => ({ left: { open: true, w: 272 }, right: { open: true, w: 320 }, bottom: { open: true, h: 190, side: true, w: 268 }, ribbon: { tab: 'home', collapsed: false }, mini: true, shut: {} });
  let P = DEFAULTS();
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') for (const k of Object.keys(P)) if (s[k] != null && typeof s[k] === typeof P[k]) P[k] = typeof P[k] === 'object' ? Object.assign(P[k], s[k]) : s[k]; } catch (e) { /* a private window: the defaults */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* not kept */ } };

  /* ---------------------------------------------------------------- the shell */
  app.classList.add('stu');
  const topbar = app.querySelector('.topbar'), footer = app.querySelector('.footer'), oldPanel = $s('sidePanel');
  const ribbon = make('div', 'stu-ribbon'); ribbon.id = 'stuRibbon';
  const main = make('div', 'stu-main'), left = make('aside', 'stu-dock stu-left'), right = make('aside', 'stu-dock stu-right'), center = make('div', 'stu-center'), view = make('div', 'stu-view'), bottom = make('section', 'stu-dock stu-bottom');
  left.id = 'stuLeft'; right.id = 'stuRight'; bottom.id = 'stuBottom'; view.id = 'stuView';
  left.setAttribute('aria-label', 'Contents'); right.setAttribute('aria-label', 'Editor'); bottom.setAttribute('aria-label', 'Asset browser');
  const split = (cls, label, vertical) => { const s = make('div', 'stu-split ' + cls); s.setAttribute('role', 'separator'); s.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal'); s.setAttribute('aria-label', label); s.tabIndex = 0; s.title = label + ' (drag, or the arrow keys; double-click resets)'; return s; };
  const splitL = split('v l', 'Resize Contents', true), splitR = split('v r', 'Resize the editor', true), splitB = split('h b', 'Resize the asset browser', false), splitA = split('v a', 'Resize the asset browser', true);
  const scrim = make('div', 'stu-scrim'), ctx = make('div', 'stu-ctx'), mbar = make('nav', 'stu-mbar'); mbar.setAttribute('aria-label', 'Panels');
  // The canvas and everything that floats on it go into the viewport, so they keep to the ground whatever the docks do.
  view.append(canvas);
  for (const sel of ['#pinLayer', '#probeLayer', '.reticle', '#centerPrompt', '#telemetry', '#navKeys', '.minimap-wrap', '#navigator', '.xray-legend', '#driveBar', '#driveHud', '#mobilePad', '#navHint', '#toast']) { const n = app.querySelector(sel); if (n) view.append(n); }
  const edge = (cls, label, icon, text) => { const b = make('button', 'stu-edge ' + cls, svg(icon, 14) + (text ? `<span>${text}</span>` : '')); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); view.append(b); return b; };
  const edgeL = edge('l', 'Open Contents', 'chevR'), edgeR = edge('r', 'Open the editor', 'chevL'), edgeB = edge('b', 'Open the asset browser', 'chevUp', 'Assets');
  center.append(view, ctx, splitB, bottom); main.append(left, splitL, center, splitR, right, scrim);
  topbar.after(ribbon, main); main.after(mbar); app.insertBefore(footer, mbar.nextSibling);

  /* ---------------------------------------------------------------- menus */
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function openMenu(anchor, items) {
    closeMenu(); menu = make('div', 'stu-menu'); menu.setAttribute('role', 'menu');
    for (const it of items) {
      if (!it) continue; if (it === '-') { menu.append(make('hr')); continue; } if (typeof it === 'string') { const h = make('small'); h.textContent = it; menu.append(h); continue; }
      const b = make('button', '', svg(it.icon || 'natural', 16)); b.type = 'button'; b.setAttribute('role', 'menuitem'); const s = make('span'); s.textContent = it.label; b.append(s); if (it.state) { const st = make('b'); st.textContent = it.state; b.append(st); } b.disabled = !!it.disabled;
      b.addEventListener('click', () => { closeMenu(); it.act(); }); menu.append(b);
    }
    document.body.append(menu);
    const r = anchor.getBoundingClientRect(), m = menu.getBoundingClientRect(); let x = Math.min(r.left, innerWidth - m.width - 8), y = r.bottom + 4; if (y + m.height > innerHeight - 8) y = Math.max(8, r.top - m.height - 4);
    menu.style.left = Math.max(8, x) + 'px'; menu.style.top = y + 'px'; menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);

  /* ---------------------------------------------------------------- header */
  const actions = topbar.querySelector('.top-actions');
  const openBtn = make('button', 'stu-open', svg('map', 16) + '<span>Open area</span>'); openBtn.type = 'button'; openBtn.title = 'Open or load an area: the map of projects and HRDEM terrain'; openBtn.setAttribute('aria-label', 'Open an area'); openBtn.addEventListener('click', () => press('mapLoadButton'));
  const gearBtn = make('button', 'stu-ic', svg('gear')); gearBtn.type = 'button'; gearBtn.title = 'Workspace and scene'; gearBtn.setAttribute('aria-label', 'Workspace and scene menu'); gearBtn.setAttribute('aria-haspopup', 'menu');
  $s('helpButton').innerHTML = svg('help'); $s('fullscreenButton').innerHTML = svg('full');
  const wsBtn = make('button', 'stu-open stu-ws', svg('layers', 16) + '<span>Workspace</span>'); wsBtn.type = 'button'; wsBtn.title = 'The project workspace: this project’s terrain, designs, data layers, views and layouts, and your other projects'; wsBtn.setAttribute('aria-label', 'Open the project workspace'); wsBtn.addEventListener('click', () => window.Workspace && Workspace.open());
  $s('helpButton').before(wsBtn, openBtn); actions.append(gearBtn);
  gearBtn.addEventListener('click', () => openMenu(gearBtn, [
    'Scene', { label: 'Open or load an area…', icon: 'map', act: () => press('mapLoadButton') }, { label: 'Import an elevation file…', icon: 'upload', act: () => press('importButton') }, { label: 'Capture the view', icon: 'camera', act: () => press('captureButton') },
    { label: 'Help and controls', icon: 'help', act: () => press('helpButton') }, { label: 'About OZONE and model credits', icon: 'help', act: () => window.OzoneAbout && OzoneAbout.open() }, { label: document.fullscreenElement ? 'Leave full screen' : 'Full screen', icon: 'full', act: () => press('fullscreenButton') }, '-',
    'Workspace', ...(layout === 'desktop' || layout === 'hybrid' ? [{ label: 'Contents', icon: 'panelL', state: isOpen('left') ? 'shown' : '', act: () => toggleDock('left') }, { label: 'Editor', icon: 'panelR', state: isOpen('right') ? 'shown' : '', act: () => toggleDock('right') }, { label: 'Asset browser', icon: 'panelB', state: isOpen('bottom') ? 'shown' : '', act: () => toggleDock('bottom') },
      { label: P.ribbon.collapsed ? 'Show the ribbon' : 'Fold the ribbon to its tabs', icon: 'chevUp', act: () => foldRibbon(!P.ribbon.collapsed) }] : []),
    { label: 'Plan view (full size)', icon: 'map', state: window.PlanView && PlanView.state.open ? 'shown' : '', act: () => planToggle() }, { label: 'Mini map', icon: 'map', state: P.mini ? 'shown' : '', act: () => setMini(!P.mini) },
    { label: P.bottom.side ? 'Asset browser along the bottom' : 'Asset browser at the side', icon: P.bottom.side ? 'panelB' : 'panelR', act: () => assetSide(!P.bottom.side) }, { label: 'Reset workspace', icon: 'reset', act: resetWorkspace },
  ]));

  /* ---------------------------------------------------------------- the editor (right) */
  const SECTIONS = { terrain: ['Terrain', 'terrain'], move: ['Camera and navigation', 'person'], forest: ['Vegetation', 'veg'], water: ['Water', 'water'], map: ['Map layers and pins', 'layers'], models: ['Models', 'cube'], sky: ['Sky and atmosphere', 'sun'] };
  const edHead = make('div', 'stu-dock-head'), edTitle = make('div', 'stu-ed-title'), panes = make('div', 'stu-panes'), toolPane = make('div', 'stu-tool');
  const grabR = make('button', 'stu-grab'); grabR.type = 'button'; grabR.setAttribute('aria-label', 'Make the editor taller or shorter');
  const edClose = make('button', 'stu-ic', svg('panelR', 16)); edClose.type = 'button'; edClose.title = 'Hide the editor'; edClose.setAttribute('aria-label', 'Hide the editor');
  const edBack = make('button', 'stu-ed-back'); edBack.type = 'button'; edBack.hidden = true; edBack.addEventListener('click', () => { edBack.blur(); setPane(inHand()); });
  const edTools = make('div', 'stu-ed-tools');
  // CLEAN VIEW (earthworks.js): while Earthworks is open, one press hides its cut-and-fill colours and its lines, and brings them back
  const edClean = make('button', 'stu-ic stu-ed-clean', svg('eye', 16)); edClean.type = 'button'; edClean.hidden = true;
  edClean.addEventListener('click', () => { const e = window.Earthworks; if (e && e.clean) e.clean(); edClean.blur(); cleanSync(); });
  function cleanSync() { const e = window.Earthworks, open = !!(e && e.clean && e.state.open), on = open && e.isClean(); edClean.hidden = !open; edClean.classList.toggle('on', on); edClean.setAttribute('aria-pressed', String(on));
    const t = on ? 'Show the design again: cut and fill colours, outlines and drainage lines' : 'Clean view: hide the cut and fill colours, outlines and drainage lines (the design stays applied)'; if (edClean.title !== t) { edClean.title = t; edClean.setAttribute('aria-label', t); edClean.innerHTML = svg(on ? 'eyeOff' : 'eye', 16); } }
  window.addEventListener('ozone-earthclean', () => cleanSync());
  edHead.append(edTitle, edBack, edClean, edTools, edClose);
  /* ONE HEAD. A studio's own head row (undo, redo, its charts, close) would sit under the editor's: its icon buttons are
   * shown in the editor's head instead, as stand-ins that press the originals and follow their state, and the studio's
   * row goes when nothing else is left in it (the Watercourse Studio keeps its Design / Sketch switch there). */
  const proxyOf = new Map(); let proxied = [];
  function headTools() {
    const x = extraPanes.get(pane), h = x && x.el.querySelector(':scope > .ew-head, :scope > .geo-head, :scope > .at-head');
    const list = h ? [...h.querySelectorAll('.ew-ic,.geo-ic,.at-ic')].filter((b) => !b.hidden && getComputedStyle(b).display !== 'none' || b.classList.contains('stu-proxied')) : [];
    if (list.length !== proxied.length || list.some((b, i) => b !== proxied[i])) {
      for (const b of proxied) if (!list.includes(b)) b.classList.remove('stu-proxied');
      proxied = list; edTools.textContent = '';
      for (const b of list) { let q = proxyOf.get(b); if (!q) { q = make('button', 'stu-ic'); q.type = 'button'; q.innerHTML = b.innerHTML; q.addEventListener('click', () => { b.click(); q.blur(); setTimeout(headTools, 0); }); proxyOf.set(b, q); } b.classList.add('stu-proxied'); edTools.append(q); }
      if (h) { const rest = [...h.children].filter((c) => !c.classList.contains('stu-proxied') && !c.matches('b,.geo-title,.at-title,.ds-sp') && getComputedStyle(c).display !== 'none'); h.classList.toggle('stu-merged', !rest.length); }
    }
    for (const b of list) { const q = proxyOf.get(b), on = b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true'; q.classList.toggle('on', on); q.disabled = b.disabled; if (q.title !== b.title) { q.title = b.title; q.setAttribute('aria-label', b.getAttribute('aria-label') || b.title); } q.hidden = b.hidden; }
  }
  panes.setAttribute('role', 'tablist');
  const paneBtn = (id, label) => { const b = make('button', 'stu-pane-tab'); b.type = 'button'; b.dataset.pane = id; b.setAttribute('role', 'tab'); b.textContent = label; b.addEventListener('click', () => setPane(id)); panes.append(b); return b; };
  const paneProps = paneBtn('props', 'Properties'), paneTool = paneBtn('tool', 'Tool');
  const content = oldPanel.querySelector('.panel-content'), tabStrip = $s('tabStrip');
  const toolName = make('div', 'stu-tool-name'), toolNote = make('small', 'bb-hint');
  toolPane.append(toolName, $s('bdHint') || make('span'), toolNote, $s('bdOpts') || make('span'), app.querySelector('.bd-preview') || make('span'));
  right.append(grabR, edHead, panes, tabStrip, content, toolPane);
  let pane = 'props', selected = null, selTitle = null;
  // Panes other modules dock here (the Watercourse Studio): a tab beside Properties and Tool, shown while the module is open.
  const extraPanes = new Map();
  function setPane(p) { if (!['props', 'tool'].includes(p) && !extraPanes.has(p)) p = 'props'; pane = p; right.dataset.pane = p; right.toggleAttribute('data-xpane', extraPanes.has(p)); paneProps.classList.toggle('on', p === 'props'); paneTool.classList.toggle('on', p === 'tool'); paneProps.setAttribute('aria-selected', p === 'props'); paneTool.setAttribute('aria-selected', p === 'tool');
    for (const [id, x] of extraPanes) { const on = id === p; x.btn.classList.toggle('on', on); x.btn.setAttribute('aria-selected', on); x.el.hidden = !on; } editorHead(); }
  function addPane(id, label, el, head) { if (extraPanes.has(id)) return; const btn = paneBtn(id, label); btn.hidden = true; el.classList.add('stu-xpane'); el.hidden = true; right.append(el); extraPanes.set(id, { btn, el, head, label }); }
  // quiet: its tab appears, but the pane showing stays (a studio that opens another as its host).
  /* ONE INSPECTOR. The editor shows a single pane — there is no tab strip — chosen by what is in hand: the studio opened
   * last (a studio opened quietly, as another's host, goes beneath), else the tool's options, else the selection's
   * Properties. Choosing something in Contents shows its Properties; the head's back button returns to what is in hand. */
  const opened = [];   // the open studios' panes, the one opened last at the end
  function inHand() { return opened.length ? opened[opened.length - 1] : tool() ? 'tool' : 'props'; }
  function showPane(id, on, opts) { const x = extraPanes.get(id); if (!x) return; x.btn.hidden = !on; const i = opened.indexOf(id); if (i >= 0) opened.splice(i, 1);
    if (on && opts && opts.quiet) { opened.unshift(id); editorHead(); return; }
    if (on) { opened.push(id); setPane(id); if (layout === 'mobile') setSheet('editor'); else reveal('right'); } else if (pane === id) setPane(inHand()); else { x.el.hidden = true; editorHead(); } }
  const section = () => tabStrip.querySelector('button.active')?.dataset.tab || 'terrain';
  function editorHead() {
    headTools(); cleanSync(); const t = tool(); let title, sub, icon;
    if (extraPanes.has(pane)) { const h = extraPanes.get(pane).head(); title = h.title; sub = h.sub; icon = h.icon; }
    else if (pane === 'tool') { title = TOOLS[t]?.[0] || 'No tool in hand'; sub = t ? 'Tool options' : 'Pick one from the ribbon'; icon = TOOLS[t]?.[1] || 'tools'; }
    else { const sec = SECTIONS[section()]; title = selTitle || sec[0]; sub = selTitle && selTitle !== sec[0] ? sec[0] : 'Properties'; icon = sec[1]; }
    const want = inHand(), back = want !== pane ? (extraPanes.has(want) ? { title: extraPanes.get(want).label, icon: extraPanes.get(want).head().icon } : want === 'tool' ? { title: TOOLS[t]?.[0] || 'Tool', icon: TOOLS[t]?.[1] || 'tools' } : null) : null;
    const bsig = back ? back.icon + '|' + back.title : ''; if (edBack.dataset.sig !== bsig) { edBack.dataset.sig = bsig; edBack.hidden = !back;
      if (back) { edBack.innerHTML = svg('back', 14) + '<span></span>'; edBack.lastChild.textContent = back.title; edBack.title = 'Back to ' + back.title; edBack.setAttribute('aria-label', 'Back to ' + back.title); } }
    const sig = icon + '|' + title + '|' + sub; if (edTitle.dataset.sig === sig) return; edTitle.dataset.sig = sig;
    edTitle.innerHTML = svg(icon, 18) + '<div><b></b><small></small></div>'; edTitle.querySelector('b').textContent = title; edTitle.querySelector('small').textContent = sub;
  }
  // Show a section of the editor, optionally scrolled to (and flashing) one control in it.
  function showSection(tab, focus) {
    if (SECTIONS[tab] && section() !== tab) showTab(tab); setPane('props');
    if (focus) requestAnimationFrame(() => { const el = $s(focus); if (!el) return; const d = el.closest('details'); if (d) d.open = true;
      const row = el.closest('.switch-row,.select-row,.cloud-load') || (el.previousElementSibling?.classList.contains('slider-label') ? el.previousElementSibling : el), a = row.getBoundingClientRect(), b = content.getBoundingClientRect(); if (!a.height) return;
      content.scrollTop += a.top - b.top - Math.max(20, b.height / 3); row.classList.remove('stu-flash'); void row.offsetWidth; row.classList.add('stu-flash'); });
  }
  tabStrip.addEventListener('click', () => { selected = null; selTitle = null; editorHead(); tocRender(); });
  edClose.addEventListener('click', () => (layout === 'mobile' ? setSheet(null) : toggleDock('right', false)));

  /* ---------------------------------------------------------------- tools: which is in hand (read from the buttons that own them) */
  const TOOLS = { select: ['Select objects', 'cursor'], paint: ['Biome brush', 'brush'], grass: ['Grass brush', 'brush'], scatter: ['Scatter models', 'points'], place: ['Place a model', 'cube'], identify: ['Identify', 'help'], pin: ['Drop pins', 'pin'] };
  const tbBtn = (k) => document.querySelector('#toolBar [data-tool="' + k + '"]');
  const isOn = (el) => !!el && el.classList.contains('on');
  function tool() { if (typeof PAINT !== 'undefined' && PAINT.active && PAINT.tool === 'grass') return 'grass'; // the grass brush (grass.js): its own options, in the Tool pane
    if (isOn($s('bdSpray')) || (typeof PAINT !== 'undefined' && PAINT.active && PAINT.tool === 'scatter')) return 'scatter'; for (const k of ['paint', 'place', 'identify', 'pin']) if (isOn(tbBtn(k))) return k; return window.OzoneScene && OzoneScene.tool && OzoneScene.tool() === 'select' ? 'select' : null; }
  const setTool = (k) => window.TerrainExplorer?.setTool?.(k);
  const dropTool = () => { const t = tool(); if (t) setTool(t); };

  /* ---------------------------------------------------------------- the ribbon */
  const LABEL = { walk: 'Walk', fly: 'Fly', orbit: 'Orbit', drive: 'Drive', natural: 'Natural', xray: 'X-ray', stands: 'Stands', relief: 'Relief', identify: 'Identify', pin: 'Pins', place: 'Place', paint: 'Biomes', buildings: 'Buildings', contours: 'Contours', shadows: 'Shadows', haze: 'Haze', map: 'Open area', studio: 'Plant Studio', capture: 'Capture' };
  const tb = (k, label) => ({ kind: 'tb', k, label: label || LABEL[k] });                     // a button of the button bar (toolbar.js)
  const bd = (id, label, icon) => ({ kind: 'bd', id, label, icon });                            // a button of the build toolbar (builder.js)
  const sw = (id, label, icon, title) => ({ kind: 'sw', id, label, icon, title });              // a switch in the editor
  const go = (id, label, icon, title) => ({ kind: 'go', id, label, icon, title });              // a button in the editor
  const fn = (label, icon, act, lit, title) => ({ kind: 'fn', label, icon, act, lit, title });  // the shell's own
  const rg = (n) => ({ kind: 'rg', n });                                                         // a compact slider for one of the editor's settings (popout.js)
  const SETTINGS = { label: 'Settings', items: [0, 1, 2, 3, 4].map(rg) };
  const popKind = () => (window.PopOut ? PopOut.state.kind : null);
  const WINDOWS = { label: 'Windows', items: [fn('Plan view', 'map', () => planToggle(), () => !!window.PlanView && PlanView.state.open && popKind() !== 'plan', 'Plan view: a full-size map over the viewport, to paint biomes on (M)'),
    fn('Plan out', 'popout', () => (popKind() === 'plan' ? PopOut.dock() : PopOut.open('plan')), () => popKind() === 'plan', 'The plan view in a window of its own (again to put it back)'),
    fn('Split', 'panelR', () => window.ViewTabs && ViewTabs.show(ViewTabs.state.mode === 'split' ? 'scene' : 'split'), () => !!window.ViewTabs && ViewTabs.state.mode === 'split', 'The 3D view and the plan view side by side'),
    fn('3D out', 'pop3d', () => (popKind() === 'scene' ? PopOut.dock() : PopOut.open('scene')), () => popKind() === 'scene', 'The 3D view in a window of its own, with its own navigation ribbon; the plan view stays here (again to put it back)')] };
  const NAV = (compact) => ({ label: 'Navigate', compact, items: [tb('walk'), tb('fly'), tb('orbit'), tb('drive'), ...(compact ? [] : [fn('Options', 'sliders', () => { select('cam'); reveal('right'); }, null, 'Speed, the walking figure, vehicles and flight paths')])] });
  const VIEWS = { label: 'View', items: [tb('natural'), tb('xray'), tb('stands'), tb('relief'), fn('Hillshade', 'terrain', () => window.Display && Display.toggleHillshade(), () => !!window.Display && Display.state.hill.on, 'A crisp 3D hillshade of the surface alone: one light, no textures, no haze')] };
  const EDIT = { label: 'Edit', items: [bd('bdUndo', 'Undo', 'reset'), bd('bdClear', 'Clear', 'close')] };
  const hstyle = (v, label, icon) => fn(label, icon, () => document.querySelector('[data-hstyle="' + v + '"]')?.click(), () => !!document.querySelector('[data-hstyle="' + v + '"].active') && !$s('hydroSection')?.classList.contains('disabled'), 'Draw drainage and wet areas ' + (v === 'natural' ? 'as they look' : 'by class'));
  // Earthworks (earthworks.js): the panel, and its tools taken up directly.
  const EW = () => window.Earthworks, ewTool = (k, label, icon, title) => fn(label, icon, () => { const e = EW(); if (!e) return; if (e.state.open && e.state.tool === k) e.setTool(null); else { e.show(true); e.setTool(k); } }, () => !!EW() && EW().state.open && EW().state.tool === k, title);
  const EARTHWORKS = { label: 'Earthworks', items: [fn('Earthworks', 'terrain', () => EW() && EW().toggle(), () => !!EW() && EW().state.open, 'Earthworks: sculpt a design surface over the terrain — cut, fill, grade, channels, berms, ponds — and see the drainage follow'),
    ewTool('brush', 'Sculpt', 'brush', 'Raise, lower, smooth or flatten the terrain with a brush'), ewTool('platform', 'Platform', 'grid', 'A level or cross-falling pad with cut and fill slopes'), ewTool('channel', 'Channel', 'stream', 'Cut a channel or trench along a line'), ewTool('berm', 'Berm', 'path', 'Build a berm or ridge along a line'), ewTool('pond', 'Pond', 'drop', 'Dig a basin with a rim and an overflow')] };
  const EW_DRAIN = fn('Drainage', 'water', () => { const e = EW(); if (!e) return; e.show(true); e.state.tab = 'drain'; e.render(); }, () => !!EW() && EW().state.open && EW().state.tab === 'drain', 'Flow routing on the design surface compared with the source: drainage paths, divides, ponding and spill points');
  // display.js (hillshade, elevation colours, depth to water, the forest's trees) and the free sculpting brush.
  const DS = () => window.Display, HILL = fn('Hillshade', 'terrain', () => DS() && DS().toggleHillshade(), () => !!DS() && DS().state.hill.on, 'A crisp 3D hillshade of the surface alone: one light, no textures, no haze');
  const FOREST_EYE = fn('Trees', 'tree', () => DS() && DS().setTrees(!DS().treesShown()), () => !!DS() && DS().treesShown(), 'Show or hide the procedural forest’s trees (ground plants and deadwood stay)');
  const FREE = fn('Sculpt', 'brush', () => EW() && EW().freeSculpt(), () => !!EW() && EW().state.open && !!EW().state.free, 'Free sculpting: raise, lower, smooth or flatten the terrain by brush. Visual only — the hydrology does not follow it');
  const waterBiome = (k, label, icon, title) => fn(label, icon, () => { if (!window.PaintBiomes) return; PaintBiomes.setBiome(k); if (!(typeof PAINT !== 'undefined' && PAINT.active && PAINT.tool === 'biome')) setTool('paint'); }, () => typeof PAINT !== 'undefined' && PAINT.active && PAINT.tool === 'biome' && PAINT.biome === k, title);
  // The Watercourse Studio (watercourse-studio.js): design channels the analysis follows, and visual-only sketches.
  // The Water Lab (waterlab-studio.js): a waterbody's rock, profile and water to a recipe.
  const WLAB = () => window.WaterLab, LAB = { label: 'Water Lab', items: [fn('Water Lab', 'wet', () => WLAB() && WLAB().toggle(), () => !!WLAB() && WLAB().state.open, 'The Water Lab: rivers, streams, lakes, ponds, wetlands, beaches, rocky shores and estuaries to a recipe — profile, bed and bank rock, water — for the scene and the planet')] };
  const WCS = () => window.WatercourseStudio, wcOpen = () => !!WCS() && WCS().state.open, wcFn = (label, icon, act, lit, title) => fn(label, icon, () => WCS() && act(WCS()), () => !!WCS() && lit(WCS().state), title);
  const WATERCOURSE = { id: 'watercourse', label: 'Watercourse', sec: 'water', groups: [NAV(true),
    { label: 'Create', items: [wcFn('Studio', 'stream', (w) => w.toggle(), (s) => s.open && s.mode === 'design', 'The Watercourse Studio: design a channel with its sections, profile, morphology, substrate and indicative hydraulics'), wcFn('Paint', 'brush', (w) => w.paint('design'), (s) => s.open && s.paint === 'design', 'Paint a watercourse centreline in 3D or on the plan'),
      wcFn('Points', 'path', (w) => { w.show(true, 'design'); EW() && ((EW().host || EW().show)(true), EW().setTool('watercourse')); }, () => !!EW() && EW().state.open && EW().state.tool === 'watercourse', 'Click the centreline point by point'), wcFn('Import', 'upload', (w) => { w.show(true, 'design'); document.querySelector('[data-act="import"]')?.click(); }, () => false, 'A centreline from GeoJSON')] },
    { label: 'Channel', items: [wcFn('Section', 'grid', (w) => w.tab('reach'), (s) => s.open && s.tab === 'reach', 'Cross-section template, widths, depths, bank slopes, benches and stops along the reach'), wcFn('Profile', 'contours', (w) => w.dock('profile'), (s) => s.open && s.dock.open && s.dock.tab === 'profile', 'The longitudinal profile: control points, grade, inverts')] },
    { label: 'Morphology', items: [wcFn('Pool', 'drop', (w) => w.place('pool'), (s) => s.placing === 'pool', 'Click the channel to add a pool'), wcFn('Riffle', 'points', (w) => w.place('riffle'), (s) => s.placing === 'riffle', 'Click the channel to add a riffle'), wcFn('Run', 'path', (w) => w.place('run'), (s) => s.placing === 'run', 'Click the channel to add a run'), wcFn('Step–pool', 'grid', (w) => w.place('step'), (s) => s.placing === 'step', 'Click the channel to add a step–pool sequence'), wcFn('Generate', 'refresh', (w) => w.generate(), (s) => s.open && s.tab === 'morph', 'A procedural sequence of units for the reach')] },
    { label: 'Substrate', items: [wcFn('Substrate', 'cover', (w) => w.tab('sub'), (s) => s.open && s.tab === 'sub', 'Bed and bank mixtures by class, patches and units')] },
    { label: 'Hydraulics', items: [wcFn('Flow', 'water', (w) => w.tab('flow'), (s) => s.open && s.tab === 'flow', 'Flow scenario, roughness and the indicative (Level 2) hydraulics'), wcFn('Chart', 'gauge', (w) => w.dock('flow'), (s) => s.open && s.dock.open && s.dock.tab === 'flow', 'Depth, velocity and Froude number along the reach')] },
    { label: 'Analysis', items: [wcFn('Cut / fill', 'terrain', (w) => w.dock('volumes'), (s) => s.open && s.dock.open && s.dock.tab === 'volumes', 'Cut and fill by zone and by unit'), wcFn('Checks', 'help', (w) => w.tab('checks'), (s) => s.open && s.tab === 'checks', 'Geometry errors and advisory notes'), EW_DRAIN, wcFn('Export', 'file', (w) => w.tab('export'), (s) => s.open && s.tab === 'export', 'GeoJSON, CSV profiles and sections, the design file')] },
    { label: 'View', items: [wcFn('Lock view', 'lock', (w) => w.lock(), (s) => s.open && s.lock, 'Lock the 3D view: drags draw, place and move lines instead of turning, panning or zooming the camera (the navigator and the keys still move it)')] },
    { label: 'Sketch (visual)', items: [wcFn('Sketch', 'stream', (w) => w.paint('sketch'), (s) => s.open && s.paint === 'sketch', 'Sketch a stream for its look alone: visual only, not volumed, not read by the drainage'), wcFn('Sketches', 'layers', (w) => w.mode('sketch'), (s) => s.open && s.mode === 'sketch', 'The sketches: width, depth, meander, water level, character')] }, LAB] };
  // The Road Studio and the Waterbody Studio (design-studios.js).
  const RDS = () => window.RoadStudio, WBS = () => window.WaterbodyStudio, dsFn = (get, label, icon, act, lit, title) => fn(label, icon, () => get() && act(get()), () => !!get() && lit(get().state), title);
  const ROAD = { id: 'road', label: 'Road', sec: 'terrain', groups: [NAV(true),
    { label: 'Create', items: [dsFn(RDS, 'Studio', 'path', (w) => w.toggle(), (s) => s.open, 'The Road Studio: alignment, template, vertical profile, quantities and checks'), dsFn(RDS, 'Paint', 'brush', (w) => w.paint(), (s) => s.paint, 'Paint a road centreline from its start, in 3D or on the plan'), dsFn(RDS, 'Points', 'plus', (w) => w.points(), () => !!EW() && EW().state.open && EW().state.tool === 'road', 'Click the centreline point by point')] },
    { label: 'Design', items: [dsFn(RDS, 'Template', 'grid', (w) => w.tab('template'), (s) => s.open && s.tab === 'template', 'Surface, widths, crossfall, shoulders, ditches and side slopes'), dsFn(RDS, 'Profile', 'contours', (w) => w.dock('profile'), (s) => s.open && s.dock === 'profile', 'The vertical alignment: PVIs, grades and vertical curves'), dsFn(RDS, 'Section', 'terrain', (w) => w.dock('section'), (s) => s.open && s.dock === 'section', 'The cross-section at the station')] },
    { label: 'Analysis', items: [dsFn(RDS, 'Quantities', 'file', (w) => w.tab('quant'), (s) => s.open && s.tab === 'quant', 'Cut, fill, surfacing, base and the mass haul'), dsFn(RDS, 'Mass haul', 'gauge', (w) => w.dock('haul'), (s) => s.open && s.dock === 'haul', 'Cut and fill along the road and the cumulative ordinate'), dsFn(RDS, 'Checks', 'help', (w) => w.tab('checks'), (s) => s.open && s.tab === 'checks', 'Grades, curves, ditches, fills and cuts'), EW_DRAIN] }] };
  const WATERBODY = { id: 'waterbody', label: 'Waterbody', sec: 'water', groups: [NAV(true),
    { label: 'Create', items: [dsFn(WBS, 'Studio', 'water', (w) => w.toggle(), (s) => s.open, 'The Waterbody Studio: water held at a level its terrain can hold'), dsFn(WBS, 'Paint', 'brush', (w) => w.paint(), (s) => s.paint, 'Drag round the outline in 3D or on the plan'), dsFn(WBS, 'Points', 'plus', (w) => w.points(), () => !!EW() && EW().state.open && EW().state.tool === 'waterbody', 'Click the corners of the outline')] },
    { label: 'Design', items: [dsFn(WBS, 'Basin', 'drop', (w) => w.tab('basin'), (s) => s.open && s.tab === 'basin', 'Natural hollow or excavated basin: level, shelf, slopes'), dsFn(WBS, 'Water', 'wet', (w) => w.tab('water'), (s) => s.open && s.tab === 'water', 'Level, spill, area, storage and the stage table'), dsFn(WBS, 'Stage', 'gauge', (w) => w.dock('stage'), (s) => s.open && s.dock === 'stage', 'Stage against area and storage')] },
    { label: 'Analysis', items: [dsFn(WBS, 'Checks', 'help', (w) => w.tab('checks'), (s) => s.open && s.tab === 'checks', 'Spill, water beyond the outline, slopes, littoral zone'), EW_DRAIN] }, LAB] };
  // DESIGN: one tab for the design work, in modes (plancad.js; shared with the plan view's mode bar). The first group picks
  // the mode, which opens the plan view in it; the groups after it are that mode's own. Drafting aids are common to all.
  const CADm = () => window.PlanCAD, dmode = () => (CADm() ? CADm().mode : 'biomes'), PVs = () => (window.PlanView ? PlanView.state : null);
  const MODE_IC = { biomes: 'brush', earthworks: 'terrain', watercourse: 'stream', road: 'path', waterbody: 'water', geology: 'rock' };
  const modeBtn = (m) => fn(m.label, MODE_IC[m.id] || 'map', () => { if (!CADm()) return; CADm().setMode(m.id, { by: 'ribbon' }); if (window.planShow && !(PVs() && PVs().open)) planShow(true); }, () => dmode() === m.id, m.title + ' (opens the plan view in this mode)');
  const draftTog = (k, label, icon, title) => fn(label, icon, () => { const C = CADm(); if (!C) return; C.DRAFT[k] = !C.DRAFT[k]; C.keepDraft(); if (window.PlanView) PlanView.draw(); }, () => !!CADm() && !!CADm().DRAFT[k], title);
  const DRAFTING = { label: 'Drafting', planOff: true, items: [fn('Plan view', 'map', () => planToggle(), () => !!PVs() && PVs().open && popKind() !== 'plan', 'The plan view: a full-size map over the viewport (M)'),
    fn('Measure', 'gauge', () => { if (!window.PlanView) return; if (!PVs().open) planShow(true); PlanView.measure(!(CADm() && CADm().DRAFT.measure)); }, () => !!CADm() && CADm().DRAFT.measure, 'Measure lengths, bearings and areas on the plan (U)'),
    draftTog('vertex', 'Snap points', 'points', 'Snap to the points already drawn'), draftTog('gridOn', 'Snap grid', 'grid', 'Snap to a grid (its spacing on the plan view)'), draftTog('angleOn', 'Snap angle', 'path', 'Snap bearings to steps from the last point (Shift at any time)')] };
  const dm = (id, G) => ({ ...G, dm: id });
  const EWfn = (label, icon, act, title) => fn(label, icon, () => EW() && act(EW()), () => false, title);
  const CLEAN = { label: 'Display', items: [fn('Clean view', 'eye', () => { const e = EW(); if (e && e.clean) e.clean(); }, () => !!EW() && !!EW().isClean && EW().isClean(), 'Clean view: hide the earthworks cut and fill colours, outlines and drainage lines; the applied design and its water stay')] };
  const DESIGN = { id: 'design', label: 'Design', groups: [NAV(true), { label: 'Mode', planOff: true, items: CADm() ? CADm().MODES.map(modeBtn) : [] }, DRAFTING, CLEAN,
    dm('biomes', { label: 'Biomes', items: [tb('paint'), bd('bdUndo', 'Undo', 'reset'), bd('bdClear', 'Clear', 'close')] }),
    dm('biomes', { label: 'Water', items: [waterBiome('openwater', 'Open water', 'water', 'Paint open water: the terrain is dug into a pond about 1.8 m deep'), waterBiome('shallows', 'Shallows', 'wet', 'Paint shallow vegetated water, about 0.4 m deep'), sw('floodToggle', 'Flood', 'flood')] }),
    dm('earthworks', { label: 'Earthworks', items: [fn('Panel', 'terrain', () => EW() && EW().toggle(), () => !!EW() && EW().state.open, 'The Earthworks panel: tools, settings, the list of designs, drainage'), ewTool('select', 'Select', 'tools', 'Select a design to edit it'), ewTool('grade', 'Grade', 'terrain', 'Grade an area to an elevation, or by an offset'), ewTool('slope', 'Slope', 'path', 'Grade an area to a slope along a grade line'),
      ewTool('platform', 'Platform', 'grid', 'A level or cross-falling pad with cut and fill slopes'), ewTool('channel', 'Channel', 'stream', 'A channel or trench along a line'), ewTool('berm', 'Berm', 'path', 'A berm or ridge along a line'), ewTool('pond', 'Pond', 'drop', 'A basin with a rim and an overflow'), ewTool('breakline', 'Breakline', 'dash', 'A line the surface is held to'), ewTool('smooth', 'Smooth', 'wet', 'Smooth an area, or restore the source'), ewTool('brush', 'Sculpt', 'brush', 'Raise, lower, smooth or flatten by brush')] }),
    dm('earthworks', { label: 'Read', items: [ewTool('section', 'Section', 'contours', 'Draw a line to see a section of the source and the design'), ewTool('pour', 'Catchment', 'drop', 'Compare what drains to a point'), EW_DRAIN] }),
    dm('earthworks', { label: 'Edit', items: [EWfn('Undo', 'reset', (e) => e.undo(), 'Undo the last earthworks change'), EWfn('Redo', 'chevR', (e) => e.redo(), 'Redo')] }),
    ...WATERCOURSE.groups.slice(1).map((G) => dm('watercourse', G)), ...ROAD.groups.slice(1).map((G) => dm('road', G)), ...WATERBODY.groups.slice(1).map((G) => dm('waterbody', G))] };
  const TABS = [
    { id: 'home', label: 'Home', groups: [NAV(false), VIEWS, { label: 'Tools', items: [bd('bdSelect', 'Select', 'cursor'), tb('identify'), tb('pin'), tb('place'), tb('paint'), bd('bdGrass', 'Grass', 'fern'), bd('bdSpray', 'Scatter', 'points'), fn('Earthworks', 'terrain', () => EW() && EW().toggle(), () => !!EW() && EW().state.open, 'Earthworks: sculpt a design surface over the terrain and see the drainage follow')] }, WINDOWS, SETTINGS, { label: 'Scene', items: [tb('map'), go('importButton', 'Import', 'upload', 'Import an elevation file (GeoTIFF or ESRI ASCII)'), tb('capture'), tb('studio')] }] },
    // VIEW: moving about and looking (was Navigate and View).
    { id: 'view', label: 'View', sec: 'move', groups: [NAV(false), { label: 'Options', items: [sw('avatarToggle', 'Figure', 'person', 'Show the walking figure'), sw('cruiseToggle', 'Cruise', 'play'), sw('toblerToggle', 'Hiking pace', 'gauge')] },
      { label: 'Pace and reach', items: [rg(4), rg(1), rg(2)] }, { label: 'Atmosphere', items: [tb('shadows'), tb('haze')] },
      { label: 'Camera', items: [tb('capture'), go('fullscreenButton', 'Full screen', 'full', 'Full screen'), sw('telemetryToggle', 'Telemetry', 'gauge'), fn('Mini map', 'map', () => setMini(!P.mini), () => P.mini, 'Show or fold the small plan view on the viewport')] },
      { label: 'Flight path', items: [go('tourAddCam', 'Add point', 'plus', 'Add the camera position to the flight path'), go('tourCircle', 'Circle', 'circle', 'A circular path round the view'), go('tourPlay', 'Play', 'play', 'Fly the path'), go('tourStop', 'Stop', 'stop', 'Stop the flight')] },
      { label: 'Game', items: [go('gamesOpen', 'OZONE Games', 'play', 'OZONE Games: every game, each on its own page (opens in a new tab)'), go('botanyStart', 'Botany Blast', 'fern', 'Botany Blast: find the plants of Nova Scotia hidden across this landscape'), go('levelExportButton', 'Export level', 'upload', 'Export this square as a game level')] },
      { label: 'Workspace', items: [fn('Contents', 'panelL', () => reveal('left', true), () => isOpen('left')), fn('Editor', 'panelR', () => reveal('right', true), () => isOpen('right')), fn('Assets', 'panelB', () => reveal('bottom', true), () => isOpen('bottom')), fn('Assets at side', 'panelR', () => assetSide(!P.bottom.side), () => P.bottom.side, 'The asset browser as a column beside the viewport, or along the bottom'), fn('Reset', 'reset', () => resetWorkspace(), null, 'Put every panel back where it started')] }] },
    { id: 'terrain', label: 'Terrain', sec: 'terrain', groups: [NAV(true), { label: 'Display', items: [HILL, sw('elevToggle', 'Elevation', 'grid', 'Colour the surface by elevation'), tb('relief', 'Bare earth'), tb('contours')] }, { label: 'Shape', items: [FREE, fn('Design', 'terrain', () => { if (CADm()) CADm().setMode('earthworks', { by: 'ribbon' }); setTab('design', true); if (window.planShow && !(PVs() && PVs().open)) planShow(true); }, () => false, 'Earthworks, watercourses, roads and waterbodies: the Design tab')] },
      { label: 'Source', items: [tb('map', 'From map'), go('importButton', 'Import file', 'upload', 'Import an elevation file (GeoTIFF or ESRI ASCII)'), go('resetDemo', 'Demo', 'reset', 'Restore the demonstration terrain')] },
      { label: 'Surface', items: [sw('photoGroundToggle', 'Photo ground', 'image'), sw('coverToggle', 'Land cover', 'cover')] }] },
    DESIGN,
    // VEGETATION: what grows and what is placed (was Vegetation, Paint and Models).
    { id: 'vegetation', label: 'Vegetation', sec: 'forest', groups: [NAV(true), { label: 'Paint', items: [bd('bdSelect', 'Select', 'cursor'), tb('paint'), bd('bdSpray', 'Scatter', 'points'), tb('place'), bd('bdGrass', 'Grass', 'fern')] }, EDIT,
      { label: 'Forest', items: [FOREST_EYE, go('regenButton', 'Regenerate', 'refresh', 'Regrow the vegetation from a new seed'), sw('understoreyToggle', 'Ground veg', 'fern'), sw('deadwoodToggle', 'Deadwood', 'log')] },
      { label: 'Models', items: [go('glbButton', 'Import .glb', 'upload', 'Add your own 3D model (.glb)'), sw('wackyToggle', 'Wacky', 'egg'), fn('Browser', 'panelB', () => reveal('bottom', true), () => isOpen('bottom'), 'Show or hide the asset browser')] },
      { label: 'Sources', items: [go('cloudButton', 'LiDAR cloud', 'points', 'Read the classified LiDAR returns for this square'), tb('studio')] }, { label: 'View', items: [tb('xray'), tb('stands')] }] },
    // WATER: the drainage the terrain makes (was Hydrology and Water).
    { id: 'water', label: 'Water', sec: 'water', groups: [NAV(true), { label: 'Watercourses', items: [sw('chanToggle', 'Channels', 'stream'), sw('mappedToggle', 'Mapped', 'map'), sw('channelToggle', 'Modelled', 'water'), rg(['dist', 'channelSlider', 'channelValue', 'Channel initiation'])] },
      { label: 'Channel shape', items: [rg(['ve', 'chanIncision', 'chanIncisionValue', 'Incision depth']), rg(['speed', 'chanMeander', 'chanMeanderValue', 'Meander']), rg(['dist', 'chanUndercut', 'chanUndercutValue', 'Undercut'])] },
      { label: 'Depth to water', items: [sw('dtwToggle', 'Show DTW', 'drop', 'Drape the modelled depth to water (first run, source surface) on the terrain'), rg(['ve', 'dtwMax', 'dtwMaxValue', 'Shown down to']), rg(['sun', 'dtwAlpha', 'dtwAlphaValue', 'DTW opacity'])] },
      { label: 'Wet areas', items: [sw('wetToggle', 'Wet areas', 'wet'), sw('boundaryToggle', 'Boundary', 'dash'), rg(['dist', 'weiSlider', 'weiValue', 'Wetland threshold']), hstyle('natural', 'Natural', 'drop'), hstyle('classified', 'Classified', 'grid')] },
      { label: 'Flood', items: [sw('floodToggle', 'Flood', 'flood'), sw('waterToggle', 'Demo stream', 'stream'), EW_DRAIN] }, LAB] },
    { id: 'analysis', label: 'Analysis', sec: 'map', groups: [NAV(true), { label: 'Inspect', items: [tb('identify'), tb('pin'), fn('Measure', 'gauge', () => { if (!window.PlanView) return; if (!PVs().open) planShow(true); PlanView.measure(!(CADm() && CADm().DRAFT.measure)); }, () => !!CADm() && CADm().DRAFT.measure, 'Measure lengths, bearings and areas on the plan (U)')] }, { label: 'Layers', items: [go('gisLoad', 'Load layers', 'layers', 'Read the ticked GIS layers for this square'), tb('buildings'), tb('contours')] }, { label: 'Read', items: [tb('stands'), tb('xray'), hstyle('classified', 'Wetness', 'wet'), EW_DRAIN] },
      { label: 'Pins', items: [go('pinCsv', 'CSV', 'file', 'Export the pins as CSV'), go('pinGeojson', 'GeoJSON', 'file', 'Export the pins as GeoJSON')] }] },
    ...(window.AtmosphereRibbon ? [AtmosphereRibbon({ fn, rg, nav: NAV(true) })] : []), // the Atmosphere Studio's skies (atmosphere-studio.js)
  ];
  // Tabs other modules add (datalayers.js: Project — the workspace, data layers, views and layouts), after Home. The
  // Geological Studio's tab becomes the Design tab's GEOLOGY mode.
  for (const f of (window.OzoneExt && OzoneExt.tabs) || []) { try { const T = f({ fn, go, sw, tb, rg, nav: NAV(true) }); if (T.id === 'geology') { DESIGN.groups.push(...T.groups.filter((G) => G.label !== 'Navigate').map((G) => dm('geology', G))); continue; } TABS.splice(1, 0, T); } catch (e) { console.warn('[studio] ribbon', e); } }
  // Tabs as they were before they were merged: a kept choice goes to the tab (and the design mode) that holds it now.
  const OLD_TAB = { navigate: ['view'], paint: ['design', 'biomes'], hydrology: ['water'], models: ['vegetation'], watercourse: ['design', 'watercourse'], road: ['design', 'road'], waterbody: ['design', 'waterbody'], geology: ['design', 'geology'] };
  if (OLD_TAB[P.ribbon.tab]) { const [t, m] = OLD_TAB[P.ribbon.tab]; P.ribbon.tab = t; if (m && CADm()) CADm().setMode(m); }
  const tabRow = make('div', 'stu-tabs'), tabList = make('div', 'stu-tablist'), rbody = make('div', 'stu-rbody'); tabList.setAttribute('role', 'tablist'); tabList.setAttribute('aria-label', 'Ribbon');
  const grabT = make('button', 'stu-grab'); grabT.type = 'button'; grabT.setAttribute('aria-label', 'Close the tools');
  const foldBtn = make('button', 'stu-ic stu-fold', svg('chevUp', 16)); foldBtn.type = 'button';
  tabRow.append(tabList, make('div', 'stu-tabs-space'), foldBtn); ribbon.append(grabT, tabRow, rbody);
  const live = [], rgLive = [];   // [button, lit(), disabled(), tab id]; [sync(), tab id]
  const hiddenInPanel = (el) => { for (let n = el; n && !n.classList.contains('control-section'); n = n.parentElement) if (getComputedStyle(n).display === 'none') return true; return false; };
  for (const T of TABS) {
    const t = make('button', 'stu-tab'); t.type = 'button'; t.dataset.tab = T.id; t.setAttribute('role', 'tab'); t.textContent = T.label; t.addEventListener('click', () => { if (peekable()) { const again = P.ribbon.tab === T.id && ribbon.classList.contains('peek'); setTab(T.id); peek(!again); return; } setTab(T.id, true); }); t.addEventListener('dblclick', () => { if (layout !== 'mobile') foldRibbon(!P.ribbon.collapsed); }); tabList.append(t);
    T.tabEl = t; T.groupEls = [];
    for (const G of T.groups) {
      const g = make('div', 'stu-group' + (G.compact ? ' compact' : '')); g.setAttribute('role', 'group'); g.setAttribute('aria-label', G.label); g.dataset.tab = T.id; if (G.dm) g.dataset.dm = G.dm; if (G.planOff) g.dataset.planoff = ''; const row = make('div', 'stu-group-row');
      for (const it of G.items) {
        if (it.kind === 'rg') { const m = window.ozoneSettingSlider && window.OZONE_SETTINGS ? ozoneSettingSlider(document, Array.isArray(it.n) ? it.n : OZONE_SETTINGS[it.n]) : null; if (m) { m[0].classList.add('stu-rg'); row.append(m[0]); rgLive.push([m[1], T.id]); } continue; }
        const src = it.kind === 'tb' ? tbBtn(it.k) : it.id ? $s(it.id) : null; if ((it.kind === 'tb' || it.kind === 'bd' || it.kind === 'go' || it.kind === 'sw') && !src) continue;
        const title = it.title || (it.kind === 'sw' ? (document.querySelector('label[for="' + it.id + '"]')?.title || document.querySelector('label[for="' + it.id + '"]')?.textContent) : src?.title) || it.label;
        const glyph = it.icon ? svg(it.icon, 20) : src?.querySelector('svg')?.outerHTML || svg('natural', 20);
        const b = make('button', 'stu-rb', glyph + '<span></span>'); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.lastChild.textContent = it.label;
        const act = it.kind === 'sw' ? () => setInput(it.id, !src.checked) : it.kind === 'fn' ? it.act : () => src.click();
        const lit = it.kind === 'sw' ? () => src.checked : it.kind === 'tb' || it.kind === 'bd' ? () => isOn(src) : it.lit;
        const inPanel = !!src?.closest('.control-section');
        const dis = it.kind === 'fn' ? null : it.kind === 'tb' ? null : () => src.disabled || (inPanel && (hiddenInPanel(src) || (!!src.closest('#hydroSection.disabled') && !src.closest('#chanBox,#floodBox'))));
        b.addEventListener('click', (e) => { act(); if (e.detail) b.blur(); if (it.kind !== 'sw') peek(false); if (layout === 'mobile' && it.kind !== 'sw' && !(it.kind === 'tb' && ['shadows', 'haze', 'buildings', 'contours'].includes(it.k))) setSheet(null); ribbonSync(); afterTool(); });
        row.append(b); live.push([b, lit, dis, T.id]);
      }
      const cap = make('small'); cap.textContent = G.label; g.append(row, cap); rbody.append(g); T.groupEls.push(g);
    }
  }
  function setTab(id, byUser) {
    const T = TABS.find((x) => x.id === id) || TABS[0]; P.ribbon.tab = T.id; if (byUser && P.ribbon.collapsed && layout !== 'mobile') foldRibbon(false);
    const m = dmode(); for (const X of TABS) { const on = X === T; X.tabEl.classList.toggle('on', on); X.tabEl.setAttribute('aria-selected', on); for (const g of X.groupEls) g.hidden = !on || (!!g.dataset.dm && g.dataset.dm !== m); }
    rbody.scrollLeft = 0; if (byUser) { save(); if (T.sec && pane === 'props' && layout !== 'mobile') { selected = null; selTitle = null; showSection(T.sec); tocRender(); } }
    ribbonSync();
  }
  // The design mode changed (here or on the plan view): the Design tab shows that mode's groups.
  window.addEventListener('ozone-designmode', () => { if (P.ribbon.tab === 'design') setTab('design'); else ribbonSync(); });
  function foldRibbon(on) { P.ribbon.collapsed = !!on; ribbon.classList.toggle('collapsed', P.ribbon.collapsed); foldBtn.title = P.ribbon.collapsed ? 'Show the ribbon' : 'Fold the ribbon to its tabs'; foldBtn.setAttribute('aria-label', foldBtn.title); foldBtn.setAttribute('aria-expanded', !P.ribbon.collapsed); save(); }
  foldBtn.addEventListener('click', () => { if (peekable()) peek(!ribbon.classList.contains('peek')); else foldRibbon(!P.ribbon.collapsed); });
  /* PEEK. While the plan view fills the middle (body.plan-focus) the ribbon folds to its tabs — the plan carries the mode's
   * tools, its drafting bar and its modes — and a tab opens its groups over the plan until one is used or the plan is touched. */
  const peekable = () => layout !== 'mobile' && document.body.classList.contains('plan-focus');
  function peek(on) { ribbon.classList.toggle('peek', !!on && peekable()); }
  document.addEventListener('pointerdown', (e) => { if (ribbon.classList.contains('peek') && !ribbon.contains(e.target) && !e.target.closest('.stu-menu')) peek(false); }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ribbon.classList.contains('peek')) peek(false); });
  new MutationObserver(() => { if (!peekable()) peek(false); if (typeof railSync === 'function') railSync(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.TerrainStudioSync = () => ribbonSync();
  function ribbonSync() { for (const [f, tab] of rgLive) if (tab === P.ribbon.tab) f(); for (const [b, lit, dis, tab] of live) { if (tab !== P.ribbon.tab) continue; if (lit) { const on = !!lit(); if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } } if (dis) { const d = !!dis(); if (b.disabled !== d) b.disabled = d; } } }

  /* ---------------------------------------------------------------- Contents: the scene, as the engine holds it */
  const chk = (id, inverted) => ({ get: () => { const e = $s(id); return e ? e.checked !== !!inverted : null; }, set: (on) => setInput(id, inverted ? !on : on) });
  const hydro = () => !!S.hydro, real = () => S.source !== 'demo';
  const area = (m2) => (m2 >= 10000 ? (m2 / 10000).toFixed(m2 >= 1e5 ? 0 : 1) + ' ha' : Math.round(m2).toLocaleString() + ' m²');
  const pinVis = { get: () => !$s('pinLayer').classList.contains('stu-hidden'), set: (on) => $s('pinLayer').classList.toggle('stu-hidden', !on) };
  const gisItems = () => { const out = []; if (typeof LAYER_DEFS !== 'function') return out; for (const d of LAYER_DEFS()) { const st = LAYERS.status[d.id]; if (!st) continue;
    out.push({ id: 'gis:' + d.id, label: d.name, swatch: d.color, focus: 'gisList', meta: () => (st.state === 'ok' ? st.count.toLocaleString() + ' feature' + (st.count === 1 ? '' : 's') : st.state === 'loading' ? 'reading…' : 'unavailable') }); } return out; };
  const importedItems = () => (typeof IMPORTED === 'undefined' ? [] : IMPORTED.map((m) => ({ id: 'glb:' + m.id, label: m.name, icon: 'cube', focus: 'modelItem', meta: () => 'imported model', pick: () => { const s = $s('modelItem'); if (s.value !== m.id) { s.value = m.id; s.dispatchEvent(new Event('change', { bubbles: true })); } } })));
  const TOC = [
    { id: 'terrain', label: 'Terrain', icon: 'terrain', tab: 'terrain', items: () => [
      { id: 'dem', label: real() ? 'Elevation surface' : 'Demonstration terrain', icon: 'grid', focus: 'sourceName', meta: () => txt('sourceName') },
      { id: 'elev', label: 'Elevation colours', icon: 'grid', focus: 'elevRamp', vis: chk('elevToggle'), meta: () => selText('elevRamp') },
      { id: 'hill', label: '3D hillshade', icon: 'terrain', focus: 'hillAz', vis: chk('hillToggle'), meta: () => (window.Display && Display.state.hill.on ? 'light from ' + Math.round(Display.state.hill.az) + '°' : '') },
      { id: 'photo', label: 'Ground photographs', icon: 'image', focus: 'photoGroundToggle', vis: chk('photoGroundToggle') },
      { id: 'cover', label: 'Ground by land cover', icon: 'cover', focus: 'coverToggle', vis: chk('coverToggle') },
      { id: 'contours', label: 'Elevation contours', icon: 'contours', tab: 'map', focus: 'contourToggle', vis: chk('contourToggle'), meta: () => selText('contourSelect') + ' interval' }] },
    { id: 'veg', label: 'Vegetation', icon: 'veg', tab: 'forest', vis: chk('bareToggle', true), visTitle: 'vegetation and ground cover (off is the bare-earth view)', items: () => [
      S.projectMode !== 'blank' && { id: 'forest', label: selText('canopySelect') || 'Forest', icon: 'tree', focus: 'canopySelect', vis: { get: () => !S.hideTrees, set: (on) => window.Display && Display.setTrees(on) }, meta: () => (S.cloud && S.canopy === 'cloud' ? 'LiDAR returns' : S.trees ? S.trees.toLocaleString() + ' trees' : '') },
      S.projectMode !== 'blank' && { id: 'under', label: 'Ground vegetation', icon: 'fern', focus: 'understoreyToggle', vis: chk('understoreyToggle') },
      { id: 'dead', label: 'Deadwood', icon: 'log', focus: 'deadwoodToggle', vis: chk('deadwoodToggle') },
      { id: 'biomes', label: 'Painted biomes', icon: 'brush', focus: 'paintOpen', meta: () => (typeof PAINT !== 'undefined' && PAINT.cells ? area(PAINT.cells / (PAINT.n * PAINT.n) * S.width * S.depth) + ' painted' : 'none painted') },
      S.cloud && { id: 'cloud', label: 'LiDAR point cloud', icon: 'points', focus: 'cloudColor', meta: () => (S.cloud.count / 1e6).toFixed(2) + ' M returns' }] },
    { id: 'water', label: 'Water', icon: 'water', tab: 'water', group: true, items: () => [
      !real() && { id: 'stream', label: 'Demonstration stream', icon: 'stream', tab: 'forest', focus: 'waterToggle', vis: chk('waterToggle') },
      { id: 'chan', label: 'Watercourse channels', icon: 'stream', focus: 'chanToggle', vis: chk('chanToggle') },
      hydro() && S.mapped && { id: 'mapped', label: 'Mapped water (NSTDB)', icon: 'map', focus: 'mappedToggle', vis: chk('mappedToggle') },
      hydro() && { id: 'modelled', label: 'Modelled watercourses', icon: 'water', focus: 'channelToggle', vis: chk('channelToggle') },
      hydro() && { id: 'wet', label: 'Wet areas', icon: 'wet', focus: 'wetToggle', vis: chk('wetToggle'), meta: () => 'evidence index' },
      hydro() && { id: 'dtw', label: 'Depth to water', icon: 'drop', focus: 'dtwRamp', vis: chk('dtwToggle'), meta: () => 'first run · to ' + (window.Display ? Display.state.dtw.max : 2) + ' m' },
      hydro() && { id: 'boundary', label: 'Potential wetland boundary', icon: 'dash', focus: 'boundaryToggle', vis: chk('boundaryToggle') },
      { id: 'flood', label: 'Flood water', icon: 'flood', focus: 'floodToggle', vis: chk('floodToggle'), meta: () => ($s('floodToggle')?.checked ? 'level ' + txt('floodValue') : '') }] },
    { id: 'gis', label: 'Map layers', icon: 'layers', tab: 'map', none: () => (real() ? 'No GIS layers read for this square yet.' : 'GIS layers need an HRDEM square.'), items: () => [...gisItems(),
      (LAYERS.bmesh || LAYERS.buildings.length) && { id: 'buildings', label: 'Buildings', icon: 'building', focus: 'buildingToggle', vis: chk('buildingToggle'), meta: () => txt('buildingCount') },
      { id: 'pins', label: 'Pins', icon: 'pin', focus: 'pinToggle', vis: pinVis, meta: () => { const n = $s('pinList')?.querySelectorAll('.pin-row').length || 0; return n ? n + ' pin' + (n === 1 ? '' : 's') : 'none dropped'; } }] },
    { id: 'models', label: 'Models', icon: 'cube', tab: 'models', items: () => [
      { id: 'rocks', label: 'Rocks and boulders', icon: 'rock', focus: 'rockSlider', meta: () => txt('rockValue') },
      !(window.OzoneScene && OzoneScene.treeEl) && { id: 'placed', label: 'Placed models', icon: 'cube', focus: 'modelItem', meta: () => (S.placed.length ? S.placed.length.toLocaleString() + ' placed' : 'none placed') }, // with the Scene Designer, each placed object has a row of its own below (sceneobjects.js)
      ...importedItems(),
      { id: 'library', label: 'Plant library', icon: 'fern', focus: 'libraryList', meta: () => { const n = $s('libraryList')?.querySelectorAll('.library-row').length || 0; return n ? n + ' scanned plant' + (n === 1 ? '' : 's') : ''; } },
      $s('wackyToggle') && { id: 'wacky', label: 'Wacky objects', icon: 'egg', focus: 'wackyToggle', vis: chk('wackyToggle') }] },
    { id: 'sky', label: 'Sky and light', icon: 'sun', tab: 'sky', items: () => [
      { id: 'skymodel', label: 'Sky', icon: 'sky', focus: 'atOpenButton', meta: () => { const A = window.AtmosphereStudio, s = A && A.skies().find((k) => k.id === A.state.preset); return (s ? s.name : '') + ' · ' + txt('sunValue'); } },
      { id: 'shadows', label: 'Sun shadows', icon: 'sun', focus: 'shadowToggle', vis: chk('shadowToggle') },
      { id: 'haze', label: 'Atmospheric haze', icon: 'haze', focus: 'hazeToggle', vis: chk('hazeToggle'), meta: () => txt('fogValue') + ' view' }] },
    { id: 'cam', label: 'Camera and navigation', icon: 'person', tab: 'move', items: () => [
      { id: 'figure', label: 'Walking figure', icon: 'person', focus: 'avatarToggle', vis: chk('avatarToggle'), meta: () => selText('avatarFigure') },
      { id: 'vehicle', label: 'Vehicle', icon: 'truck', focus: 'driveVehicle', meta: () => selText('driveVehicle') },
      { id: 'tour', label: 'Flight path', icon: 'path', focus: 'tourAdd', meta: () => (S.tour.pts.length ? S.tour.pts.length + ' point' + (S.tour.pts.length === 1 ? '' : 's') : 'no points') }] },
  ];
  // Groups other modules add to Contents (datalayers.js: the project's data layers), ahead of the site model's layers.
  for (const f of (window.OzoneExt && OzoneExt.toc) || []) { try { TOC.splice(Math.max(0, TOC.findIndex((g) => g.id === 'gis')), 0, f({ chk })); } catch (e) { console.warn('[studio] contents', e); } }
  const lHead = make('div', 'stu-dock-head', '<h3>Contents</h3><span class="stu-sp"></span>'), lClose = make('button', 'stu-ic', svg('panelL', 16)); lClose.type = 'button'; lClose.title = 'Close Contents'; lClose.setAttribute('aria-label', 'Close Contents'); lHead.append(lClose);
  const lSearch = make('label', 'stu-search', svg('search', 14) + '<input type="search" placeholder="Search the scene…" aria-label="Search the scene contents" />'), tocEl = make('div', 'stu-toc'); tocEl.setAttribute('role', 'tree'); tocEl.setAttribute('aria-label', 'Scene contents');
  const lFoot = make('div', 'stu-toc-foot'), addBtn = make('button', 'stu-btn', svg('plus', 14) + '<span>Add data</span>' + svg('chev', 12)); addBtn.type = 'button'; addBtn.setAttribute('aria-haspopup', 'menu'); const lNote = make('small'); lFoot.append(addBtn, lNote);
  left.append(lHead, lSearch, tocEl, lFoot);
  addBtn.addEventListener('click', () => openMenu(addBtn, [
    { label: 'Terrain from the map…', icon: 'map', act: () => press('mapLoadButton') }, { label: 'Elevation file…', icon: 'upload', act: () => press('importButton') }, '-',
    { label: 'Data layer: a service, tiles or a file…', icon: 'layers', act: () => window.DataLayers && DataLayers.openAdd() }, { label: 'Site model layers for this square', icon: 'layers', disabled: !S.georef, act: () => { select('gis'); press('gisLoad'); } }, { label: 'LiDAR point cloud', icon: 'points', disabled: !S.georef || S.projectMode === 'blank', act: () => { select('veg', 'cloudButton'); press('cloudButton'); } }, '-',
    { label: '3D model (.glb)…', icon: 'upload', act: () => press('glbButton') }, { label: 'A pin, by clicking the terrain', icon: 'pin', act: () => { if (tool() !== 'pin') setTool('pin'); afterTool(); } }]));
  let tocSig = '', tocIndex = new Map();
  function tocModel() {
    const q = lSearch.querySelector('input').value.trim().toLowerCase(), out = [];
    for (const G of TOC) {
      const items = G.items().filter(Boolean).map((it) => ({ ...it, tab: it.tab || G.tab, m: it.meta ? it.meta() || '' : '', v: it.vis ? it.vis.get() : null })), hit = (s) => !q || s.toLowerCase().includes(q), gHit = hit(G.label);
      const shown = items.filter((it) => gHit || hit(it.label)); if (q && !shown.length && !gHit) continue;
      let gv = G.vis ? G.vis.get() : null, mixed = false; if (G.group) { const vs = items.filter((i) => i.v != null).map((i) => i.v); gv = vs.length ? vs.some(Boolean) : null; mixed = vs.some(Boolean) && !vs.every(Boolean); }
      out.push({ G, items: shown, all: items, gv, mixed, none: !items.length && G.none ? G.none() : '' });
    }
    return out;
  }
  function tocRender(force) {
    if (window.OzoneScene && OzoneScene.treeFilter) OzoneScene.treeFilter(lSearch.querySelector('input').value);
    const model = tocModel(), sig = JSON.stringify(model.map((g) => [g.G.id, g.gv, g.mixed, !!P.shut[g.G.id], g.none, g.items.map((i) => [i.id, i.label, i.m, i.v])])) + '|' + selected;
    if (!force && sig === tocSig) return; tocSig = sig; tocIndex = new Map(); const keep = tocEl.scrollTop, focus = document.activeElement?.dataset?.toc;
    tocEl.textContent = '';
    const eye = (v, mixed, what, set) => { const b = make('button', 'stu-eye' + (mixed ? ' mixed' : ''), svg(v ? 'eye' : 'eyeOff', 16)); b.type = 'button'; b.setAttribute('aria-pressed', v ? 'true' : 'false'); b.title = (v ? 'Hide ' : 'Show ') + what; b.setAttribute('aria-label', b.title); b.dataset.toc = 'eye:' + what;
      b.addEventListener('click', (e) => { e.stopPropagation(); set(!v); tocRender(); ribbonSync(); }); return b; };
    for (const g of model) {
      const G = g.G, box = make('div', 'stu-tg' + (P.shut[G.id] && !lSearch.querySelector('input').value ? ' shut' : '')), head = make('div', 'stu-row head' + (selected === G.id ? ' sel' : '') + (g.gv === false ? ' off' : ''));
      head.setAttribute('role', 'treeitem'); head.setAttribute('aria-expanded', !P.shut[G.id]); head.setAttribute('aria-selected', selected === G.id); head.tabIndex = 0; head.dataset.toc = G.id;
      const caret = make('button', 'stu-caret', svg('chev', 14)); caret.type = 'button'; caret.tabIndex = -1; caret.setAttribute('aria-label', (P.shut[G.id] ? 'Expand ' : 'Collapse ') + G.label); caret.addEventListener('click', (e) => { e.stopPropagation(); P.shut[G.id] = !P.shut[G.id]; save(); tocRender(); });
      const lab = make('span', 'stu-rl', '<b></b>'); lab.firstChild.textContent = G.label; head.append(caret, make('span', 'stu-ri', svg(G.icon, 16)), lab, make('span'));
      head.append(g.gv == null ? make('span') : eye(g.gv, g.mixed, G.visTitle || 'everything in ' + G.label, (on) => (G.group ? g.all.forEach((i) => i.vis && i.vis.set(on)) : G.vis.set(on))));
      tocIndex.set(G.id, { tab: G.tab, title: G.label }); head.addEventListener('click', () => select(G.id)); box.append(head);
      const kids = make('div', 'stu-kids'); kids.setAttribute('role', 'group');
      for (const it of g.items) {
        const row = make('div', 'stu-row child' + (selected === it.id ? ' sel' : '') + (it.v === false ? ' off' : '')); row.setAttribute('role', 'treeitem'); row.setAttribute('aria-selected', selected === it.id); row.tabIndex = 0; row.dataset.toc = it.id;
        const ic = make('span', 'stu-ri'); if (it.swatch) { const i = make('i'); i.style.background = it.swatch; ic.append(i); } else ic.innerHTML = svg(it.icon || 'layers', 15);
        const l = make('span', 'stu-rl', '<b></b>'); l.firstChild.textContent = it.label; if (it.m) { const s = make('small'); s.textContent = it.m; l.append(s); }
        row.append(make('span'), ic, l, make('span'), it.v == null ? make('span') : eye(it.v, false, it.label, it.vis.set));
        tocIndex.set(it.id, { tab: it.tab, focus: it.focus, title: it.label, pick: it.pick }); row.addEventListener('click', () => select(it.id)); kids.append(row);
      }
      if (g.none) { const n = make('div', 'stu-none'); n.textContent = g.none; kids.append(n); }
      box.append(kids); tocEl.append(box);
    }
    if (!model.length) { const n = make('div', 'stu-none'); n.style.paddingLeft = '10px'; n.textContent = 'Nothing in the scene matches.'; tocEl.append(n); }
    if (window.OzoneScene && OzoneScene.treeEl) tocEl.append(OzoneScene.treeEl(lSearch.querySelector('input').value)); // the placed objects, by asset: the Scene Designer's own rows
    tocEl.scrollTop = keep; if (focus) tocEl.querySelector('[data-toc="' + CSS.escape(focus) + '"]')?.focus({ preventScroll: true });
    lNote.textContent = txt('mapSize').toLowerCase();
  }
  // Selecting names what the editor shows. It never changes what is drawn: that is the eye's job.
  function select(id, focus) {
    const e = tocIndex.get(id) || (tocRender(true), tocIndex.get(id)); if (!e) return; selected = id; selTitle = e.title; if (e.pick) e.pick();
    showSection(e.tab, focus || e.focus); tocRender(); if (layout === 'hybrid') setSheet(null); reveal('right'); if (app.classList.contains('rail-open')) railOpen(false);
  }
  tocEl.addEventListener('keydown', (e) => {
    const row = e.target.closest?.('.stu-row'); if (!row || e.target !== row) return; const rows = [...tocEl.querySelectorAll('.stu-tg:not(.shut) .stu-row, .stu-tg.shut .stu-row.head')], i = rows.indexOf(row), id = row.dataset.toc, head = row.classList.contains('head');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(id); }
    else if (head && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); P.shut[id] = e.key === 'ArrowLeft'; save(); tocRender(); }
  });
  lSearch.querySelector('input').addEventListener('input', () => tocRender());
  lClose.addEventListener('click', () => { if (railed()) return railOpen(!app.classList.contains('rail-open')); if (layout === 'desktop') toggleDock('left', false); else setSheet(null); });
  /* RAIL. While the plan view fills the middle (body.plan-focus) Contents folds to a rail of its groups' icons; the rail's
   * button, or a group's icon, opens it over the plan, and choosing something in it, or touching the plan, folds it again. */
  const railed = () => layout === 'desktop' && P.left.open && document.body.classList.contains('plan-focus');
  function railOpen(on) { app.classList.toggle('rail-open', !!on && railed()); railHead(); }
  function railHead() { const open = app.classList.contains('rail-open'), r = railed(); lClose.title = r ? (open ? 'Fold Contents to its rail' : 'Open Contents') : 'Close Contents'; lClose.setAttribute('aria-label', lClose.title); lClose.setAttribute('aria-expanded', r ? String(open) : 'true'); }
  function railSync() { const r = railed(); if (app.classList.contains('rail') !== r) { app.classList.toggle('rail', r); if (!r) app.classList.remove('rail-open'); railHead(); } }
  tocEl.addEventListener('click', (e) => { if (!railed() || app.classList.contains('rail-open')) return; const row = e.target.closest('.stu-row'); e.preventDefault(); e.stopPropagation(); railOpen(true); if (row) requestAnimationFrame(() => row.scrollIntoView({ block: 'nearest' })); }, true);
  document.addEventListener('pointerdown', (e) => { if (app.classList.contains('rail-open') && !left.contains(e.target) && !e.target.closest('.stu-menu')) railOpen(false); }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.classList.contains('rail-open')) railOpen(false); });

  /* ---------------------------------------------------------------- the asset browser (bottom) */
  const aHead = make('div', 'stu-dock-head', '<h3>Asset browser</h3>'), chips = make('div', 'stu-chips'); chips.setAttribute('role', 'tablist'); chips.setAttribute('aria-label', 'Asset categories');
  const aSearch = make('label', 'stu-search', svg('search', 14) + '<input type="search" placeholder="Search assets…" aria-label="Search the assets shown" />'), aClose = make('button', 'stu-ic', svg('chev', 16)); aClose.type = 'button'; aClose.title = 'Close the asset browser'; aClose.setAttribute('aria-label', 'Close the asset browser');
  const grabB = make('button', 'stu-grab'); grabB.type = 'button'; grabB.setAttribute('aria-label', 'Close the asset browser');
  const assets = make('div', 'stu-assets'), biomeGrid = make('div', 'bd-strip'), aNote = make('div', 'stu-assets-note'), strip = $s('bdStrip'), groupSel = $s('bdGroup'); biomeGrid.setAttribute('role', 'listbox'); biomeGrid.setAttribute('aria-label', 'Biomes');
  aHead.append(chips, aSearch, aClose); assets.append(biomeGrid, strip || make('span'), aNote); bottom.append(grabB, aHead, assets);
  let aMode = 'models', chipSig = '', lastTool = null;
  const rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
  if (window.PaintBiomes) {
    let g = null;
    const add = (id, B) => { const b = make('button', 'bd-item'); b.type = 'button'; b.dataset.biome = id; b.setAttribute('role', 'option'); b.title = B ? B.label + ': ' + B.note : 'Removes paint: the land goes back to what the layers and the site say'; const sw2 = make('i', B ? '' : 'erase'); if (B) sw2.style.background = rgb(B.color); const t = make('span'); t.textContent = B ? B.label : 'Eraser'; b.append(sw2, t);
      b.addEventListener('click', () => { const s = $s('bpBiome'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); if (tool() !== 'paint') setTool('paint'); afterTool(); assetSync(); }); biomeGrid.append(b); };
    const byGroup = Object.entries(PaintBiomes.BIOMES).sort((a, b) => { const o = [...new Set(Object.values(PaintBiomes.BIOMES).map((B) => B.group))]; return o.indexOf(a[1].group) - o.indexOf(b[1].group); }); // a group's biomes together, wherever in the table they were added
    for (const [id, B] of byGroup) { if (B.group !== g) { g = B.group; const h = make('div', 'stu-biome-head'); h.textContent = g || 'Other'; biomeGrid.append(h); } add(id, B); }
    const eraser = [...($s('bpBiome')?.options || [])].find((o) => !PaintBiomes.BIOMES[o.value]); if (eraser) add(eraser.value, null);
  }
  function setAssetMode(m) { aMode = m; assetSync(); }
  function assetSync() {
    const opts = [...(groupSel?.options || [])], sig = opts.map((o) => o.value + o.textContent).join('|');
    if (sig !== chipSig) { chipSig = sig; chips.textContent = '';
      const chip = (id, label, title, act) => { const b = make('button', 'stu-chip'); b.type = 'button'; b.dataset.chip = id; b.setAttribute('role', 'tab'); b.textContent = label; b.title = title; b.addEventListener('click', act); chips.append(b); };
      if (window.PaintBiomes) chip('biomes', 'Biomes', 'Vegetation types to paint onto the land', () => setAssetMode('biomes'));
      for (const o of opts) chip('g:' + o.value, o.textContent.replace(/\s*\(\d+\)$/, ''), o.textContent, () => { if (tool() === 'paint') setTool('paint'); groupSel.value = o.value; groupSel.dispatchEvent(new Event('change', { bubbles: true })); setAssetMode('models'); }); }
    const t = tool(); if (t !== lastTool) { if (t === 'paint') aMode = 'biomes'; else if ((t === 'place' || t === 'scatter') && aMode === 'biomes') aMode = 'models'; lastTool = t; }
    const biomes = aMode === 'biomes' && !!window.PaintBiomes; biomeGrid.hidden = !biomes; if (strip) strip.hidden = biomes;
    for (const c of chips.children) { const on = biomes ? c.dataset.chip === 'biomes' : c.dataset.chip === 'g:' + groupSel?.value; c.classList.toggle('on', on); c.setAttribute('aria-selected', on); }
    const q = aSearch.querySelector('input').value.trim().toLowerCase(); let n = 0, total = 0;
    for (const b of (biomes ? biomeGrid : strip)?.querySelectorAll('.bd-item') || []) { const hit = !q || (b.title || b.textContent).toLowerCase().includes(q); b.classList.toggle('gone', !hit); total++; if (hit) n++;
      if (biomes) { const on = typeof PAINT !== 'undefined' && PAINT.biome === b.dataset.biome; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); } }
    for (const h of biomeGrid.querySelectorAll('.stu-biome-head')) h.hidden = !!q;
    aNote.textContent = total && !n ? 'Nothing here matches “' + q + '”. The search looks through the category shown.' : !total && !biomes ? 'The models are still arriving…' : '';
  }
  aSearch.querySelector('input').addEventListener('input', assetSync);
  if (strip) { new MutationObserver(assetSync).observe(strip, { childList: true }); strip.addEventListener('click', () => setTimeout(() => { afterTool(); assetSync(); }, 0)); }
  aClose.addEventListener('click', () => (layout === 'mobile' ? setSheet(null) : toggleDock('bottom', false)));
  // The build toolbar's own box is not drawn, but its logic runs on: it must believe it is out, in every project mode.
  if (typeof window.builderShow === 'function') { const show = window.builderShow; window.builderShow = () => show(true); show(true); }

  /* ---------------------------------------------------------------- docks: open, closed, resized */
  let layout = 'desktop';
  const LIMIT = { left: [200, 440], right: [260, 500], bottom: [110, 460], side: [180, 460] }, MIN_VIEW = [380, 200];
  // The asset browser docks at the side (between the viewport and the editor) or along the bottom of the viewport.
  const sideAssets = () => P.bottom.side && layout !== 'mobile';
  function placeAssets() {
    const want = sideAssets() ? 'side' : 'bottom'; if (app.dataset.assets === want && bottom.parentNode) return; app.dataset.assets = want;
    if (want === 'side') splitR.before(splitA, bottom); else { splitA.remove(); center.append(splitB, bottom); }
    edgeB.classList.toggle('side', want === 'side'); aClose.innerHTML = svg(want === 'side' ? 'chevR' : 'chev', 16);
  }
  function assetSide(on) { P.bottom.side = !!on; save(); placeAssets(); applyDocks(); ribbonSync(); showToast(on ? 'The asset browser is docked at the side' : 'The asset browser is docked along the bottom'); }
  // The plan view (planview.js): over the viewport, or brought forward if it is in a window of its own.
  function planToggle() { if (!window.PlanView) return; if (window.PopOut && PopOut.state.kind === 'plan') { PopOut.state.win?.focus(); return; } planShow(!PlanView.state.open); ribbonSync(); }
  const isOpen = (d) => (layout === 'mobile' ? document.body.dataset.sheet === { left: 'contents', right: 'editor', bottom: 'assets' }[d] : layout === 'hybrid' && d === 'left' ? document.body.dataset.sheet === 'contents' : P[d].open);
  function applyDocks() {
    const W = main.clientWidth || innerWidth, H = main.clientHeight || innerHeight, hy = layout === 'hybrid';
    let lw = clamp(P.left.w, ...LIMIT.left), rw = clamp(P.right.w, LIMIT.right[0], hy ? 320 : LIMIT.right[1]), bh = clamp(P.bottom.h, ...LIMIT.bottom), aw = clamp(P.bottom.w || 268, ...LIMIT.side);
    const aOn = sideAssets() && P.bottom.open, lOn = P.left.open && !hy, rOn = P.right.open, room = W - MIN_VIEW[0] - (aOn ? aw : 0);
    // a window smaller than the one the sizes were set in: the docks give way, the viewport keeps its minimum (what is stored is not changed)
    if ((lOn ? lw : 0) + (rOn ? rw : 0) > room) { const over = (lOn ? lw : 0) + (rOn ? rw : 0) - room; if (lOn) lw = Math.max(LIMIT.left[0], lw - over * (rOn ? 0.5 : 1)); if (rOn) rw = Math.max(LIMIT.right[0], room - (lOn ? lw : 0)); }
    bh = Math.min(bh, Math.max(LIMIT.bottom[0], H - MIN_VIEW[1]));
    app.style.setProperty('--stu-lw', lw + 'px'); app.style.setProperty('--stu-rw', rw + 'px'); app.style.setProperty('--stu-bh', bh + 'px'); app.style.setProperty('--stu-aw', aw + 'px');
    railSync(); app.dataset.left = P.left.open ? 'open' : 'closed'; app.dataset.right = P.right.open ? 'open' : 'closed'; app.dataset.bottom = P.bottom.open ? 'open' : 'closed';
    for (const [s, v, lim] of [[splitL, lw, LIMIT.left], [splitR, rw, LIMIT.right], [splitB, bh, LIMIT.bottom]]) { s.setAttribute('aria-valuenow', Math.round(v)); s.setAttribute('aria-valuemin', lim[0]); s.setAttribute('aria-valuemax', lim[1]); }
  }
  function toggleDock(d, on) {
    if (layout === 'mobile' || (layout === 'hybrid' && d === 'left')) { const name = { left: 'contents', right: 'editor', bottom: 'assets' }[d]; setSheet(on === false || (on == null && document.body.dataset.sheet === name) ? null : name); return; }
    P[d].open = on == null ? !P[d].open : !!on; save(); applyDocks(); ribbonSync();
  }
  // Bring a panel into view (toggle = true also puts it away again if it is already there).
  function reveal(d, toggle) { if (toggle) return toggleDock(d); if (!isOpen(d)) toggleDock(d, true); }
  edgeL.addEventListener('click', () => toggleDock('left', true)); edgeR.addEventListener('click', () => toggleDock('right', true)); edgeB.addEventListener('click', () => toggleDock('bottom', true));
  function drag(sp, d, axis, sign) {
    const key = axis === 'x' ? 'w' : 'h', def = DEFAULTS()[d][key], cssVar = d === 'left' ? '--stu-lw' : d === 'right' ? '--stu-rw' : axis === 'x' ? '--stu-aw' : '--stu-bh', lim = d === 'bottom' && axis === 'x' ? LIMIT.side : LIMIT[d];
    sp.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('drag'); document.body.classList.add('stu-resizing'); document.body.classList.toggle('h', axis === 'y');
      const from = axis === 'x' ? e.clientX : e.clientY, was = parseFloat(getComputedStyle(app).getPropertyValue(cssVar)) || P[d][key];
      const move = (ev) => { P[d][key] = clamp(was + sign * ((axis === 'x' ? ev.clientX : ev.clientY) - from), ...lim); applyDocks(); };
      const up = () => { sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); sp.classList.remove('drag'); document.body.classList.remove('stu-resizing', 'h'); P[d][key] = parseFloat(getComputedStyle(app).getPropertyValue(cssVar)) || P[d][key]; save(); };
      sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up); });
    sp.addEventListener('dblclick', () => { P[d][key] = def; save(); applyDocks(); });
    sp.addEventListener('keydown', (e) => { const k = e.key, step = (axis === 'x' ? (k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0) : (k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0)) * 16; if (!step) return; e.preventDefault(); P[d][key] = clamp(P[d][key] + sign * step, ...lim); save(); applyDocks(); });
  }
  drag(splitL, 'left', 'x', 1); drag(splitR, 'right', 'x', -1); drag(splitB, 'bottom', 'y', -1); drag(splitA, 'bottom', 'x', -1);
  function resetWorkspace() { P = DEFAULTS(); save(); placeAssets(); setSheet(null); right.classList.remove('full'); foldRibbon(false); setTab('home'); setMini(true); applyDocks(); tocRender(true); showToast('Workspace reset'); }

  /* ---------------------------------------------------------------- the plan view folds */
  const mini = app.querySelector('.minimap-wrap'), miniBtn = make('button', 'stu-mini-btn', svg('chev', 13)); miniBtn.type = 'button';
  function setMini(on) { P.mini = !!on; mini?.classList.toggle('shut', !P.mini); miniBtn.title = P.mini ? 'Fold the plan view' : 'Open the plan view'; miniBtn.setAttribute('aria-label', miniBtn.title); miniBtn.setAttribute('aria-expanded', P.mini); save(); }
  if (mini) { const cap = mini.querySelector('.minimap-top span'); if (cap) cap.textContent = 'MINI MAP'; mini.querySelector('.minimap-top')?.append(miniBtn); miniBtn.addEventListener('click', (e) => { e.stopPropagation(); setMini(!P.mini); }); }

  // Field telemetry is one strip on the viewport; its captions are shortened to fit it (the values are the engine's own nodes).
  { const long = { elevValue: 'Elevation', bearingValue: 'Bearing', posX: 'East', posZ: 'North', treeCount: 'Trees', fpsValue: 'FPS' }, short = { elevValue: 'Elev', bearingValue: 'Brg' };
    // the read-out is one small box in every layout (studio.css, MINIMAL HUD), carrying slope and surface while driving: short captions
    const caption = () => { const m = true; for (const id in long) { const cap = $s(id)?.closest('.instrument-secondary, .two-columns > div, .instrument-primary > div')?.querySelector('small'); if (cap) cap.textContent = (m && short[id]) || long[id]; } };
    caption(); new MutationObserver(caption).observe(document.body, { attributes: true, attributeFilter: ['data-layout'] }); }
  /* ---------------------------------------------------------------- status bar */
  const status = make('div', 'stu-status'); for (const n of [content.querySelector('.panel-bottom .status-pip'), $s('engineStatus')]) if (n) status.append(n);
  footer.prepend(status); const fr = footer.querySelector('.footer-right'); for (const n of [$s('versionTag'), ...content.querySelectorAll('.panel-bottom .render-tag')]) if (n && fr) fr.append(n);
  footer.querySelector('.footer-left')?.before(make('span', 'footer-divider'));

  /* ---------------------------------------------------------------- mobile: sheets, the context strip, the panel bar */
  function setSheet(name) {
    const was = document.body.dataset.sheet || ''; if ((name || '') === was) return; closeMenu();
    if (name) document.body.dataset.sheet = name; else delete document.body.dataset.sheet;
    if (name !== 'editor') right.classList.remove('full');
    for (const b of mbar.children) { const on = b.dataset.sheet === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    if (name === 'tools') { const t = TABS.find((x) => x.id === P.ribbon.tab); if (t) tabList.scrollLeft = t.tabEl.offsetLeft - 24; }
    if (name === 'contents') tocRender(true); if (name === 'assets') assetSync(); ribbonSync();
    if (!name && document.activeElement && (left.contains(document.activeElement) || right.contains(document.activeElement) || bottom.contains(document.activeElement) || ribbon.contains(document.activeElement))) document.activeElement.blur(); // let the keyboard go with the sheet
  }
  for (const [name, label, icon] of [['contents', 'Contents', 'layers'], ['tools', 'Tools', 'tools'], ['editor', 'Editor', 'sliders'], ['assets', 'Assets', 'cube']]) {
    const b = make('button', '', svg(icon, 20) + '<span></span>'); b.type = 'button'; b.dataset.sheet = name; b.lastChild.textContent = label; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => setSheet(document.body.dataset.sheet === name ? null : name)); mbar.append(b);
  }
  scrim.addEventListener('click', () => setSheet(null));
  // A sheet's handle: tap or pull down to close; the editor's also stands tall (tap, or pull up).
  function handle(grab, el, tall) {
    let from = null;
    grab.addEventListener('pointerdown', (e) => { from = e.clientY; grab.setPointerCapture(e.pointerId); e.preventDefault(); });
    grab.addEventListener('pointermove', (e) => { if (from == null) return; const dy = e.clientY - from; el.style.transition = 'none'; el.style.transform = dy > 0 ? `translateY(${dy}px)` : ''; });
    const end = (e) => { if (from == null) return; const dy = e.clientY - from; from = null; el.style.transition = ''; el.style.transform = '';
      if (dy > 70) { if (tall && el.classList.contains('full')) el.classList.remove('full'); else setSheet(null); } else if (tall && (dy < -40 || Math.abs(dy) < 6)) el.classList.toggle('full', dy < -40 ? true : !el.classList.contains('full')); else if (!tall && Math.abs(dy) < 6) setSheet(null); };
    grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  }
  handle(grabR, right, true); handle(grabB, bottom, false); handle(grabT, ribbon, false);
  // The strip: how you are moving, what is in hand (and of what), undo, and putting the tool away.
  const MODES = ['walk', 'fly', 'orbit'];
  const modeChip = make('button', 'stu-ctx-chip'), toolChip = make('button', 'stu-ctx-chip tool'), undoChip = make('button', 'stu-ic', svg('reset', 18)), dropChip = make('button', 'stu-ic', svg('close', 18));
  for (const b of [modeChip, toolChip, undoChip, dropChip]) b.type = 'button';
  modeChip.title = 'How you move: tap for the next'; undoChip.title = 'Undo'; undoChip.setAttribute('aria-label', 'Undo'); dropChip.title = 'Put the tool away'; dropChip.setAttribute('aria-label', 'Put the tool away');
  ctx.append(modeChip, toolChip, undoChip, dropChip);
  modeChip.addEventListener('click', () => { navigateStudio(MODES[(MODES.indexOf(S.mode) + 1) % MODES.length]); ctxSync(); });
  toolChip.addEventListener('click', () => { if (tool()) { setPane('tool'); setSheet('editor'); } else setSheet('tools'); });
  undoChip.addEventListener('click', () => { press('bdUndo'); ctxSync(); });
  dropChip.addEventListener('click', () => { dropTool(); afterTool(); });
  function assetName() { const t = tool(); if (t === 'paint') return selText('bpBiome'); if (t === 'place' || t === 'scatter') return txt('bdName'); return ''; }
  function ctxSync() {
    if (layout !== 'mobile') return; const t = tool(), sig = S.mode + '|' + t + '|' + assetName() + '|' + ($s('bdUndo')?.disabled ? 1 : 0); if (ctx.dataset.sig === sig) return; ctx.dataset.sig = sig;
    const m = tbBtn(S.mode); modeChip.innerHTML = (m?.querySelector('svg')?.outerHTML || svg('person', 18)) + '<span></span>'; modeChip.lastChild.textContent = LABEL[S.mode] || S.mode; modeChip.setAttribute('aria-label', 'Moving by ' + (LABEL[S.mode] || S.mode) + '. Tap for the next');
    toolChip.classList.toggle('on', !!t); toolChip.innerHTML = svg(t ? TOOLS[t][1] : 'tools', 18) + '<span></span><small></small>'; toolChip.children[1].textContent = t ? TOOLS[t][0] : 'Choose a tool'; toolChip.children[2].textContent = assetName(); toolChip.setAttribute('aria-label', t ? TOOLS[t][0] + (assetName() ? ', ' + assetName() : '') + '. Open its options' : 'Choose a tool');
    undoChip.hidden = !(t === 'paint' || t === 'place' || t === 'scatter'); undoChip.disabled = !!$s('bdUndo')?.disabled; dropChip.hidden = !t;
  }

  /* ---------------------------------------------------------------- following the tool in hand */
  let toolWas = null;
  function afterTool() {
    const t = tool(); right.dataset.tool = t === 'paint' ? 'biome' : t || '';
    if (t !== toolWas) {
      toolWas = t;
      if (t === 'paint' || t === 'grass' || t === 'scatter' || t === 'place' || t === 'select') { setPane('tool'); if (layout !== 'mobile') reveal('right'); }   // a tool with options: show them
      else if (t) { if (pane === 'props') setPane('tool'); }   // a tool without options: what it does, and Put away
      else if (pane === 'tool') setPane(inHand());
      paneTool.innerHTML = 'Tool' + (t ? '<i></i>' : '');
    }
    if (toolName.dataset.t !== String(t)) { toolName.dataset.t = String(t);   // only on a change: the button must not be replaced under a press
      toolName.innerHTML = svg(t ? TOOLS[t][1] : 'tools', 18) + '<span></span>'; toolName.lastChild.textContent = t ? TOOLS[t][0] : 'No tool in hand';
      if (t) { const b = make('button', 'stu-btn'); b.type = 'button'; b.textContent = 'Put away'; b.addEventListener('click', () => { dropTool(); afterTool(); }); toolName.append(b); } }
    toolNote.textContent = t === 'identify' ? 'Click the terrain to read what is there: coordinates, elevation, canopy height and what each loaded layer says.' : t === 'pin' ? 'Click the terrain to drop a pin. The pins are listed under Map layers ▸ Pins, where they can be renamed and exported.' : t === 'paint' ? 'Choose the biome here or in the asset browser.' :  t === 'place' || t === 'scatter' ? 'Choose the model in the asset browser.' : t === 'select' ? 'Click an object in the view or in Contents. Drag it to move it; G, R and K make a drag move, turn or resize; the numbers are under Selection.' : '';
    toolNote.hidden = !toolNote.textContent; editorHead(); assetSync(); ctxSync();
  }
  window.addEventListener('ozone-brush', () => setTimeout(afterTool, 0)); window.addEventListener('ozone-placed', () => { tocRender(); ctxSync(); }); window.addEventListener('ozone-mode', () => setTimeout(() => { tocRender(true); ribbonSync(); }, 0));

  /* ---------------------------------------------------------------- which arrangement, from the room there is */
  function arrange() {
    const w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight, next = w < 760 || h < 500 ? 'mobile' : w < 1180 ? 'hybrid' : 'desktop';
    document.body.dataset.orient = w > h ? 'land' : 'port';
    if (next !== layout || !document.body.dataset.layout) {
      const sheet = document.body.dataset.sheet; layout = next; document.body.dataset.layout = next;
      if (next === 'desktop' || (next === 'hybrid' && sheet !== 'contents')) setSheet(null);   // a sheet has no meaning at a desk; the panels themselves stay as they were
      ribbon.classList.toggle('collapsed', next !== 'mobile' && P.ribbon.collapsed); ctx.dataset.sig = ''; tocRender(true);
    }
    placeAssets(); applyDocks(); ctxSync();
  }
  new ResizeObserver(arrange).observe(app);
  // Where the viewport is, for what is laid over the whole app but belongs to it (the Plant Studio).
  new ResizeObserver(() => { const r = view.getBoundingClientRect(), a = app.getBoundingClientRect(); for (const [k, v] of [['vx', r.left - a.left], ['vy', r.top - a.top], ['vw', r.width], ['vh', r.height]]) app.style.setProperty('--stu-' + k, Math.round(v) + 'px'); }).observe(view);
  // The on-screen keyboard: the sheets keep inside what is left of the screen.
  if (window.visualViewport) { const vv = () => app.style.setProperty('--stu-vvh', Math.round(visualViewport.height) + 'px'); visualViewport.addEventListener('resize', vv); vv(); }
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (menu) { closeMenu(); e.stopPropagation(); } else if (document.body.dataset.sheet) setSheet(null); });
  // A press that starts on a panel, a sheet or the ribbon is the panel's: it never reaches the ground beneath.
  for (const n of [left, right, bottom, ribbon, ctx, mbar, scrim, topbar, splitA]) for (const ev of ['pointerdown', 'touchstart', 'wheel']) n.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });

  /* ---------------------------------------------------------------- start */
  foldRibbon(P.ribbon.collapsed); setTab(TABS.some((t) => t.id === P.ribbon.tab) ? P.ribbon.tab : 'home'); setMini(P.mini); setPane('props'); arrange(); tocRender(true); afterTool();
  /* CHART STRIP. A studio's charts (the Watercourse, Road and Waterbody docks: profile, cross-section, mass haul, stage)
   * lie along the bottom of the viewport as a strip, not over the map: the plan view stops above it (--stu-strip), and
   * the strip's top edge drags it taller or shorter (window.OzoneChartH, the charts' height, kept with the workspace). */
  const CH = (h) => Math.round(Math.min(420, Math.max(90, h)));
  window.OzoneChartH = P.chartH ? CH(P.chartH) : null;
  const chartVar = () => { if (window.OzoneChartH) view.style.setProperty('--stu-chart-h', window.OzoneChartH + 'px'); else view.style.removeProperty('--stu-chart-h'); };
  chartVar(); window.addEventListener('ozone-chartsize', chartVar);
  const stripRO = new ResizeObserver(() => stripSync());
  function stripGrip(g, d) {
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId); const cv = d.querySelector('canvas'), y0 = e.clientY, h0 = window.OzoneChartH || (cv && cv.clientHeight) || 170;
      const mv = (ev) => { window.OzoneChartH = CH(h0 + y0 - ev.clientY); window.dispatchEvent(new Event('ozone-chartsize')); };
      const up = () => { g.removeEventListener('pointermove', mv); P.chartH = window.OzoneChartH; save(); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up, { once: true }); g.addEventListener('pointercancel', up, { once: true });
    });
    g.addEventListener('dblclick', () => { window.OzoneChartH = null; delete P.chartH; save(); window.dispatchEvent(new Event('ozone-chartsize')); });
  }
  function stripSync() {
    const docks = [...view.querySelectorAll(':scope > .wc-dock')]; let h = 0;
    for (const d of docks) {
      if (!d.querySelector(':scope > .stu-strip-grip')) { const g = make('div', 'stu-strip-grip'); g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'horizontal'); g.title = 'Drag to make the charts taller or shorter (double-click: as they were)'; d.prepend(g); stripGrip(g, d); stripRO.observe(d); }
      if (!d.hidden && d.offsetParent) h = Math.max(h, Math.round(d.getBoundingClientRect().height));
    }
    if (view.style.getPropertyValue('--stu-strip') !== h + 'px') view.style.setProperty('--stu-strip', h + 'px');
  }
  setInterval(() => { ribbonSync(); tocRender(); afterTool(); stripSync(); }, 450);
  window.addEventListener('ozone-popout', () => setTimeout(ribbonSync, 0));
  window.OzoneStudio = { view, center, icon: svg, menu: openMenu, addPane, showPane, setPane: (p) => { setPane(p); if (layout === 'mobile') setSheet('editor'); }, pane: () => pane, editorHead: () => editorHead(), layout: () => layout, prefs: () => JSON.parse(JSON.stringify(P)), select, setTab, toggleDock, setSheet, reset: resetWorkspace, assetSide, planToggle };
})();
