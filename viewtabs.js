/* OZONE — VIEW TABS: the viewport as a row of tabs (classic script after planview.js and studio.js). Drawn by project.css.
 *
 * After GPS2026felt's view tabs: one strip above the viewport, and what a tab shows takes the viewport's place.
 *
 *   3D       the scene. There is ONE WebGL canvas, so there is one 3D tab; saved views (workspace.js) are cameras for it.
 *   PLAN     the plan view (planview.js) full pane, as a map to look at: the Pan tool, a click reads what is there, and
 *            LAYERS switches the project's data layers. Taking up a brush paints on it as before.
 *   SPLIT    3D and plan side by side: the plan pane is MOVED into a column beside the viewport (never a second map), so a
 *            stroke, a design line or a layer switched in one shows in the other.
 *   documents  tabs other modules open — the Workspace, a layout sheet, a profile, an attribute table. A document fills
 *            the row; it is mounted once and only hidden behind another tab, so what was typed or scrolled is still there.
 *
 * The plan view is still opened and closed by everything that did so before (M, the ribbon, a design tool's map button):
 * the tabs READ whether it is open and follow, they do not own it.
 *
 * NOTHING IS DRAWN THAT CANNOT BE SEEN: while the plan or a document covers the 3D view, its frames are skipped (the
 * explorer keeps moving and loading; a capture asks for a frame by name).
 */
(function () {
  const OS = window.OzoneStudio, U = window.OzUI; if (!OS || !OS.view || !U) return;
  const el = U.el, view = OS.view, center = OS.center;
  const VT = { mode: 'scene', doc: null, docs: [], lastView: 'scene' };
  const row = el('div', { class: 'vt-row' }), planHost = el('div', { class: 'vt-plan', hidden: true }), docHost = el('div', { class: 'vt-docs', hidden: true }), strip = el('div', { class: 'vt-strip', role: 'tablist', 'aria-label': 'Views' });
  view.before(row); row.append(view, planHost, docHost); center.prepend(strip);
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'keydown', 'keyup', 'touchstart', 'contextmenu']) docHost.addEventListener(ev, (e) => { if (ev === 'keydown' && e.key === 'Escape') return; e.stopPropagation(); }, ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  const popped = () => (window.PopOut ? PopOut.state.kind : null), pane = () => window.PlanView && PlanView.pane();
  const planOpen = () => !!window.PlanView && PlanView.state.open;

  /* ---------------------------------------------------------------- showing */
  function placePlan(split) { const p = pane(); if (!p || popped()) return; const want = split ? planHost : (document.getElementById('stuViewHold') || view); if (p.parentNode !== want) { want.append(p); PlanView.rehost(); } }
  function apply() {
    const b = document.body.classList, doc = VT.mode === 'doc';
    b.toggle('vt-split', VT.mode === 'split'); b.toggle('vt-doc', doc); b.toggle('vt-keep-plan', VT.mode === 'plan' || VT.mode === 'split'); planHost.hidden = VT.mode !== 'split'; docHost.hidden = !doc;
    for (const d of VT.docs) { const on = doc && d.id === VT.doc; if (d.el.hidden === on) { d.el.hidden = !on; if (on) d.onShow && d.onShow(); else d.onHide && d.onHide(); } }
    render(); window.dispatchEvent(new Event('resize')); window.dispatchEvent(new CustomEvent('ozone-viewtab', { detail: { mode: VT.mode, doc: VT.doc } }));
  }
  function show(mode, id) {
    if (mode === 'doc') { const d = VT.docs.find((x) => x.id === id); if (!d) return; VT.mode = 'doc'; VT.doc = id; apply(); return; }
    if (!['scene', 'plan', 'split'].includes(mode)) mode = 'scene'; if (popped() && mode !== 'scene') { PopOut.state.win?.focus(); mode = 'scene'; }
    VT.mode = mode; VT.doc = null; VT.lastView = mode; document.body.classList.toggle('vt-keep-plan', mode !== 'scene');
    if (mode === 'scene') { if (planOpen() && !popped()) planShow(false); placePlan(false); }
    else { placePlan(mode === 'split'); if (!planOpen()) planShow(true, { browse: true }); else PlanView.draw(); }
    apply();
  }
  // Something else opened or closed the plan view (M, the ribbon, a design tool, its own close button): follow it.
  function follow() {
    if (VT.mode === 'doc') return; const open = planOpen() && !popped();
    if (open && VT.mode === 'scene') { VT.mode = VT.lastView = 'plan'; apply(); } else if (!open && VT.mode !== 'scene') { VT.mode = VT.lastView = 'scene'; placePlan(false); apply(); }
  }
  if (typeof window.planShow === 'function') { const f = window.planShow; window.planShow = function (on, opts) { const r = f.call(this, on, opts); setTimeout(follow, 0); return r; }; }
  setInterval(follow, 500); window.addEventListener('ozone-popout', () => setTimeout(() => { if (popped() && VT.mode !== 'doc') { VT.mode = 'scene'; apply(); } else follow(); }, 0));

  /* ---------------------------------------------------------------- documents */
  function openDoc(d) {
    let x = VT.docs.find((q) => q.id === d.id);
    if (!x) { x = { closable: true, ...d, el: el('div', { class: 'vt-doc ' + (d.cls || ''), hidden: true, role: 'tabpanel', 'aria-label': d.title }) }; VT.docs.push(x); docHost.append(x.el); try { d.mount(x.el); } catch (e) { console.error('[tabs]', e); x.el.append(el('p', { class: 'vt-fail', text: 'This tab could not be opened: ' + e.message })); } }
    else if (d.title) x.title = d.title;
    show('doc', x.id); return x;
  }
  function closeDoc(id) { const i = VT.docs.findIndex((d) => d.id === id); if (i < 0) return; const d = VT.docs[i]; if (d.onClose && d.onClose() === false) return; VT.docs.splice(i, 1); d.el.remove(); if (VT.doc === id) { const n = VT.docs[Math.min(i, VT.docs.length - 1)]; if (n) show('doc', n.id); else show(VT.lastView); } else render(); }
  const retitle = (id, title) => { const d = VT.docs.find((x) => x.id === id); if (d && d.title !== title) { d.title = title; render(); } };

  /* ---------------------------------------------------------------- the strip */
  const FIXED = [['scene', '3D', 'cube', 'The 3D view'], ['plan', 'Plan', 'map', 'The plan view, full pane: pan and zoom, click to read what is there, LAYERS for the data layers'], ['split', 'Split', 'split', '3D and plan side by side']];
  function render() {
    strip.textContent = '';
    for (const [m, label, icon, title] of FIXED) strip.append(el('button', { class: 'vt-tab' + (VT.mode === m ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': VT.mode === m ? 'true' : 'false', title, onclick: () => show(m) }, U.icon(icon, 14), el('span', { text: label })));
    if (VT.docs.length) strip.append(el('i', { class: 'vt-sep' }));
    for (const d of VT.docs) { const on = VT.mode === 'doc' && VT.doc === d.id;
      strip.append(el('div', { class: 'vt-tab doc' + (on ? ' on' : ''), role: 'tab', 'aria-selected': on ? 'true' : 'false', tabindex: '0', title: d.title, onclick: () => show('doc', d.id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show('doc', d.id); } }, onauxclick: (e) => { if (e.button === 1 && d.closable) closeDoc(d.id); } },
        U.icon(d.icon || 'file', 14), el('span', { text: d.title }), d.closable ? el('button', { class: 'vt-x', type: 'button', title: 'Close this tab', 'aria-label': 'Close ' + d.title, onclick: (e) => { e.stopPropagation(); closeDoc(d.id); } }, U.icon('close', 11)) : null)); }
    const add = el('button', { class: 'vt-add', type: 'button', title: 'Open a tab: the Workspace, a layout sheet, a profile, a table', 'aria-label': 'Open a tab', 'aria-haspopup': 'menu', onclick: () => OS.menu(add, plusMenu()) }, U.icon('plus', 14));
    strip.append(add, el('span', { class: 'vt-sp' }));
    const p = window.Project && Project.current(); if (p) strip.append(el('button', { class: 'vt-proj', type: 'button', title: 'This project — open the Workspace', onclick: () => window.Workspace && Workspace.open() }, U.icon('folder', 13), el('span', { text: p.name })));
  }
  function plusMenu() {
    const LS = window.LayoutStudio, DL = window.DataLayers, sheets = (window.Project && Project.current() ? Project.current().sheets : []);
    return ['Project', { label: 'Workspace', icon: 'layers', act: () => window.Workspace && Workspace.open() }, '-',
      'Layout', { label: 'New layout sheet…', icon: 'file', act: () => LS && LS.create() }, ...sheets.slice(0, 8).map((s) => ({ label: s.name, icon: 'file', act: () => LS && LS.open(s.id) })), '-',
      'Design', { label: 'Profile and sections…', icon: 'contours', act: () => LS && LS.openProfile() }, '-',
      'Data', { label: 'Add a data layer…', icon: 'plus', act: () => DL && DL.openAdd() }, ...(DL ? DL.list().filter((l) => l.kind === 'vector').slice(0, 6).map((l) => ({ label: 'Table: ' + l.name, icon: 'grid', act: () => DL.openTable(l.id) })) : [])];
  }
  window.addEventListener('ozone-project', render);

  /* ---------------------------------------------------------------- frames only while the 3D view can be seen */
  const hidden3d = () => !popped() && (VT.mode === 'plan' || VT.mode === 'doc');
  if (typeof draw === 'function') { const f = draw; draw = function (time, force) { if (!force && hidden3d()) return; return f.call(this, time, force && typeof force === 'object' ? force : undefined); }; /* an object is a capture (captureTopDown, app.js): it goes through */ }
  document.getElementById('captureButton')?.addEventListener('click', (e) => { if (hidden3d()) { e.stopImmediatePropagation(); show('scene'); showToast('The 3D view is shown again: capture it now'); } }, true);

  window.ViewTabs = { state: VT, show, openDoc, closeDoc, retitle, render, docHost, has: (id) => VT.docs.some((d) => d.id === id) };
  render();
})();
