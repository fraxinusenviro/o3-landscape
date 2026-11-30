/* OZONE — pop-out windows (classic script after planview.js; shares the explorer's globals).
 *
 * Either view can go to a window of its own, for a second screen:
 *
 *   PLAN  →  window   the plan view pane moves to a new window; the main window keeps the 3D view, its ribbon and panels.
 *   3D    →  window   the viewport (the 3D view with everything that floats on it) moves to a new window under a
 *                     navigation ribbon of its own — Navigate, View, the main settings and DOCK; the main window keeps the
 *                     Studio's ribbon and docks, with the plan view where the viewport was.

 * The pattern is GPS2026felt's "Move to new window" (src/ui/popout): a same-origin about:blank window, the element moved
 * into it, never copied, and the window's size and place remembered for next time (localStorage `ozone.popout.<kind>`).
 *
 * Nothing is loaded twice: the new window is opened blank (same origin) and the elements themselves are moved into it, so
 * the one explorer drives both. What the 3D view needs from its own window is passed back: keys, mouse movement, pointer
 * lock and the end of a drag are re-sent to the main document, and the render loop runs on the new window's frames (the
 * main window may be hidden behind it). Closing the new window, or DOCK, puts everything back.
 *
 * Browsers open these only from a click; if pop-ups are blocked for the site, the explorer says so. */
(function () {
  const POP = { kind: null, win: null, moved: [], undo: [], poll: 0 };
  const titles = { plan: 'Plan view', scene: '3D view' };
  function blank(kind) {
    let g = null; try { g = JSON.parse(localStorage.getItem('ozone.popout.' + kind) || 'null'); } catch (e) { /* none kept */ }
    const W = clamp(g?.w || Math.min(1400, screen.availWidth - 60), 420, screen.availWidth), H = clamp(g?.h || Math.min(900, screen.availHeight - 60), 320, screen.availHeight);
    const w = window.open('', 'ozone_' + kind, `popup,width=${W},height=${H}` + (g && g.x != null ? `,left=${g.x},top=${g.y}` : ''));
    if (!w) { showToast('The browser blocked the new window: allow pop-ups for this site, then try again'); return null; }
    const d = w.document; d.open();
    d.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${location.href.replace(/"/g, '%22')}"><title>OZONE · ${titles[kind]}</title></head><body class="popout popout-${kind}"><div id="popApp"${kind === 'scene' ? ' class="stu"' : ''}></div></body></html>`);
    d.close();
    // The page's styles, copied in as rules (they are there at once, and need nothing fetched); a sheet that cannot be read
    // (fonts from another site) goes in as its link.
    if (!d.querySelector('base')) { const b = d.createElement('base'); b.href = location.href; d.head.prepend(b); }
    for (const sh of document.styleSheets) {
      let css = null; try { css = [...sh.cssRules].map((r) => r.cssText).join('\n'); } catch (e) { /* another site's sheet */ }
      if (css != null) { const st = d.createElement('style'); st.textContent = css; d.head.append(st); } else if (sh.ownerNode) d.head.append(d.importNode(sh.ownerNode, true));
    }
    for (const a of ['class', 'style', 'data-theme']) { const v = document.documentElement.getAttribute(a); if (v != null) d.documentElement.setAttribute(a, v); }
    return w;
  }
  // Remember where an element lived, so DOCK can put it back exactly.
  function move(el, to) { if (!el) return; POP.moved.push([el, el.parentNode, el.nextSibling]); to.append(el); }
  function restoreMoved() { for (const [el, parent, next] of POP.moved.reverse()) { try { parent.insertBefore(el, next && next.parentNode === parent ? next : null); } catch (e) { parent.append(el); } } POP.moved = []; }
  function on(target, type, fn, opt) { target.addEventListener(type, fn, opt); POP.undo.push(() => target.removeEventListener(type, fn, opt)); }

  function open(kind) {
    if (POP.kind === kind && POP.win && !POP.win.closed) { POP.win.focus(); return; }
    if (POP.kind) dock();
    POP.planWasOpen = window.PlanView ? PlanView.state.open : false;
    if (kind === 'plan' && typeof planShow === 'function') planShow(true);
    const w = blank(kind); if (!w) return;
    const app = w.document.getElementById('popApp'); POP.kind = kind; POP.win = w;
    if (kind === 'plan') {
      move(PlanView.pane(), app); document.body.classList.remove('planning'); document.body.classList.add('plan-popped'); PlanView.rehost();
      // Keys the pane does not use (undo, brush size) reach the brush as if typed in the main window.
      forwardKeys(w);
    } else if (document.getElementById('stuView')) {
      // The Studio: a stand-in keeps the viewport's place in the main window, and the plan view moves onto it.
      const view = document.getElementById('stuView'), hold = document.createElement('div'); hold.className = 'stu-view stu-view-hold'; hold.id = 'stuViewHold'; view.before(hold); POP.hold = hold;
      if (typeof planShow === 'function') planShow(true);
      move(PlanView.pane(), hold); move(view, app);
      app.id = 'app'; app.prepend(navRibbon(w)); document.body.classList.add('scene-popped'); sceneShims(w); forwardKeys(w); PlanView.rehost();
    } else {
      move(document.getElementById('world'), app); move(document.getElementById('toolBar'), app);
      for (const id of ['centerPrompt', 'driveHud', 'probeLayer']) move(document.getElementById(id), app);
      for (const el of document.querySelectorAll('.pin-layer')) if (el.id !== 'probeLayer') move(el, app);
      document.body.classList.add('scene-popped'); sceneShims(w); forwardKeys(w);
      if (typeof planShow === 'function') { planShow(true); PlanView.rehost(); }
    }
    // Elements that moved are still found by id from the main window's code (a lookup that missed would be a crash there).
    const gid = Document.prototype.getElementById; document.getElementById = function (id) { return gid.call(document, id) || (w.closed ? null : gid.call(w.document, id)); };
    POP.undo.push(() => { delete document.getElementById; });
    on(w, 'pagehide', () => setTimeout(() => { if (POP.win === w) dock(false); }, 0));
    POP.poll = setInterval(() => { if (POP.win !== w) return; if (w.closed) { dock(false); return; } try { localStorage.setItem('ozone.popout.' + kind, JSON.stringify({ x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight })); } catch (e) { /* */ } }, 600);
    on(window, 'pagehide', () => { try { w.close(); } catch (e) { /* gone */ } });
    window.dispatchEvent(new Event('ozone-popout'));
  }
  // keep: whether the plan view stays open in the main window (DOCK) or closes with its window.
  function dock(keep = true) {
    const kind = POP.kind, w = POP.win; if (!kind) return; POP.kind = null; POP.win = null; clearInterval(POP.poll);
    try { if (w && !w.closed) localStorage.setItem('ozone.popout.' + kind, JSON.stringify({ x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight })); } catch (e) { /* not kept */ }
    for (const u of POP.undo.reverse()) { try { u(); } catch (e) { /* the window may be gone */ } } POP.undo = [];
    restoreMoved(); if (POP.hold) { POP.hold.remove(); POP.hold = null; }
    document.body.classList.remove('plan-popped', 'scene-popped');
    PlanView.rehost();
    if (kind === 'plan') { if (keep) document.body.classList.add('planning'); else planShow(false); }
    else if (!POP.planWasOpen) planShow(false);
    try { if (w && !w.closed) w.close(); } catch (e) { /* closed already */ }
    window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('ozone-popout'));
  }
  // Keys typed in the new window are handed to the main document, where every handler listens.
  function forwardKeys(w) {
    for (const type of ['keydown', 'keyup']) on(w, type, (e) => {
      const tag = (e.target?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      const ev = new KeyboardEvent(type, { key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat, bubbles: true, cancelable: true });
      ev.ozoneForwarded = true; if (!document.dispatchEvent(ev)) e.preventDefault();
    });
    on(w, 'blur', () => window.dispatchEvent(new Event('blur')));
  }
  // The 3D view in another window: its mouse, pointer lock, drags and frames, as the explorer expects them.
  function sceneShims(w) {
    const d = w.document;
    on(d, 'mousemove', (e) => document.dispatchEvent(new MouseEvent('mousemove', { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, movementX: e.movementX, movementY: e.movementY, buttons: e.buttons, button: e.button, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true })));
    on(d, 'pointerlockchange', () => document.dispatchEvent(new Event('pointerlockchange')));
    for (const type of ['pointerup', 'pointercancel']) on(w, type, (e) => window.dispatchEvent(new PointerEvent(type, { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY, button: e.button, buttons: e.buttons, bubbles: true })));
    on(w, 'resize', () => window.dispatchEvent(new Event('resize')));
    // document.pointerLockElement and exitPointerLock answer for the new window while the view is there.
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (w.closed ? null : w.document.pointerLockElement) });
    const exit = () => { try { w.document.exitPointerLock(); } catch (e) { /* closed */ } };
    Object.defineProperty(document, 'exitPointerLock', { configurable: true, writable: true, value: exit });
    POP.undo.push(() => { delete document.pointerLockElement; delete document.exitPointerLock; });
    // Frames come from the window the view is in, stamped on the main window's clock.
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => (w.closed ? raf.call(window, cb) : w.requestAnimationFrame(() => cb(performance.now())));
    POP.undo.push(() => { window.requestAnimationFrame = raf; });
  }
  /* The popped-out viewport's own ribbon: how you move, what view, the main settings, and DOCK. Every button presses the
   * main window's own control (the button bar of toolbar.js, the editor's sliders) and reads its state back from it. */
  const NI = {
    dock: '<path d="M10 14H4v6"/><path d="M4 20l8-8"/><path d="M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1H9"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>', dist: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
    ve: '<path d="M3 20l6-12 4 7 2-3 6 8z"/><path d="M18 3v6M16 5l2-2 2 2"/>', forest: '<path d="M8 3l-5 9h3l-3 5h10l-3-5h3z"/><path d="M8 17v4M17 8l-4 7h8z"/><path d="M17 15v6"/>', speed: '<path d="M4 17a8 8 0 1116 0"/><path d="M12 17l4-6"/>',
  };
  const nsvg = (k) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NI[k]}</svg>`;
  window.OZONE_SETTINGS = [['sun', 'sunSlider', 'sunValue', 'Solar hour'], ['dist', 'fogSlider', 'fogValue', 'View distance'], ['ve', 'veSlider', 'veValue', 'Vertical exaggeration'], ['forest', 'densitySlider', 'densityValue', 'Forest density'], ['speed', 'speedSlider', 'speedValue', 'Travel speed']];
  // A compact copy-free slider for one of the editor's settings: [icon] NAME value / slider. Returns [element, sync].
  window.ozoneSettingSlider = function (doc, [icon, id, out, label]) {
    const src = document.getElementById(id); if (!src) return null;
    const f = doc.createElement('label'); f.className = 'rb-set'; f.title = label; f.innerHTML = nsvg(icon);
    const col = doc.createElement('span'); col.className = 'rb-col'; const top = doc.createElement('span'); top.className = 'rb-top'; const nm = doc.createElement('span'); nm.className = 'rb-name'; nm.textContent = label.toUpperCase(); const o = doc.createElement('output'); top.append(nm, o);
    const r = doc.createElement('input'); r.type = 'range'; r.className = 'range'; for (const a of ['min', 'max', 'step']) r.setAttribute(a, src.getAttribute(a)); r.value = src.value; r.setAttribute('aria-label', label); col.append(top, r); f.append(col);
    r.addEventListener('input', () => { src.value = r.value; src.dispatchEvent(new Event('input', { bubbles: true })); setRangeBackground(r); o.textContent = document.getElementById(out)?.textContent || r.value; });
    r.addEventListener('change', () => { src.dispatchEvent(new Event('change', { bubbles: true })); r.blur(); });
    for (const ev of ['keydown', 'pointerdown', 'wheel']) r.addEventListener(ev, (e) => e.stopPropagation());
    const sync = () => { if (doc.activeElement !== r && r.value !== src.value) { r.value = src.value; setRangeBackground(r); } const t = document.getElementById(out)?.textContent; if (t && o.textContent !== t) o.textContent = t; };
    sync(); setRangeBackground(r); return [f, sync];
  };
  function navRibbon(w) {
    const d = w.document, bar = d.createElement('nav'); bar.className = 'pop-ribbon'; bar.setAttribute('aria-label', 'Navigation ribbon'); const syncs = [];
    const group = (label) => { const g = d.createElement('div'); g.className = 'pop-group'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); const row = d.createElement('div'); row.className = 'pop-row'; const cap = d.createElement('small'); cap.textContent = label; g.append(row, cap); bar.append(g); return row; };
    const tbBtn = (k) => document.querySelector('#toolBar [data-tool="' + k + '"]');
    for (const [label, keys] of [['NAVIGATE', ['walk', 'fly', 'orbit', 'drive']], ['VIEW', ['natural', 'xray', 'stands', 'relief']]]) {
      const row = group(label);
      for (const k of keys) { const src = tbBtn(k); if (!src) continue; const b = d.createElement('button'); b.type = 'button'; b.className = 'pop-btn'; b.title = src.title; b.setAttribute('aria-label', src.title); b.innerHTML = src.innerHTML;
        b.addEventListener('click', () => { src.click(); b.blur(); syncAll(); }); row.append(b); syncs.push(() => { const on = src.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
    }
    const srow = group('SETTINGS'); for (const def of window.OZONE_SETTINGS) { const m = ozoneSettingSlider(d, def); if (m) { srow.append(m[0]); syncs.push(m[1]); } }
    const drow = group('WINDOW'), db = d.createElement('button'); db.type = 'button'; db.className = 'pop-btn pop-dock'; db.title = 'Put the 3D view back in the main window'; db.setAttribute('aria-label', db.title); db.innerHTML = nsvg('dock') + '<span>DOCK</span>'; db.addEventListener('click', () => dock(true)); drow.append(db);
    const syncAll = () => { for (const f of syncs) f(); }; syncAll(); const t = setInterval(() => { if (w.closed) clearInterval(t); else syncAll(); }, 450); POP.undo.push(() => clearInterval(t));
    return bar;
  }
  window.PopOut = { open, dock, state: POP };
})();
