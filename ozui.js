/* OZONE — small shared UI pieces for the project modules (classic script; drawn by project.css).
 *
 *   el(tag, attrs, ...children)   build a node. Text is always set as TEXT: a layer name, an attribute value or a file
 *                                 name comes from outside the app and never reaches innerHTML.
 *   dialog({ title, sub, body, wide, onClose })   a modal card over the app, closed by its ✕, Esc or a click outside.
 *   download(name, data, type)    save text or a Blob as a file.
 *   pickFile(accept, multiple)    ask for a file.
 */
(function () {
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const svg = (path, s = 16) => { const t = document.createElement('span'); t.className = 'oz-ico'; t.innerHTML = `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return t; };
  const ICON = { close: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 017.5-2"/>', pan: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    table: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 14.500h18M9 5v14"/>', refresh: '<path d="M20 12a8 8 0 11-2.500-5.800"/><path d="M20 4v5h-5"/>', target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><rect x="8" y="13" width="8" height="5" rx=".5"/>', history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>', file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', folder: '<path d="M3 6h6l2 2h10v11H3z"/>', map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>', cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M4 7.500l8 4.500 8-4.500M12 12v9"/>', sheet: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M7 7h10M7 11h10M7 15h6"/>',
    camera: '<path d="M4 7h3l2-2.500h6L17 7h3v12H4z"/><circle cx="12" cy="13" r="3.6"/>', terrain: '<path d="M2 19l6-10 4 6 3-4 7 8z"/>', pin: '<path d="M12 21s6-5.500 6-10.500A6 6 0 006 10.500C6 15.500 12 21 12 21z"/><circle cx="12" cy="10.500" r="2"/>', edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5H4v11h4"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>', profile: '<path d="M3 18c4-8 6 2 9-4s5-6 9-2"/><path d="M3 21h18"/>', split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>', home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>', link: '<path d="M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1"/>', road: '<path d="M8 3L5 21M16 3l3 18"/><path d="M12 4v3M12 10v4M12 17v3"/>' };
  const icon = (k, s) => svg(ICON[k] || '', s);

  let open = [];
  function dialog({ title, sub, body, wide, tall, onClose, cls }) {
    const head = el('div', { class: 'ozd-head' }, el('div', {}, el('b', { text: title }), sub ? el('small', { text: sub }) : null), el('button', { class: 'ozd-x', type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => api.close() }, icon('close', 16)));
    const main = el('div', { class: 'ozd-body' }, body), card = el('div', { class: 'ozd-card' + (wide ? ' wide' : '') + (tall ? ' tall' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, head, main);
    const back = el('div', { class: 'ozd-back', onpointerdown: (e) => { if (e.target === back) api.close(); } }, card);
    for (const ev of ['keydown', 'keyup', 'wheel', 'pointerdown', 'mousedown', 'click', 'dblclick']) back.addEventListener(ev, (e) => { if (ev === 'keydown' && e.key === 'Escape') { api.close(); } e.stopPropagation(); }, ev === 'wheel' ? { passive: true } : undefined);
    const api = { el: card, body: main, setTitle: (t, s) => { head.querySelector('b').textContent = t; const sm = head.querySelector('small'); if (sm) sm.textContent = s || ''; }, close: () => { if (!back.isConnected) return; back.remove(); open = open.filter((d) => d !== api); if (onClose) onClose(); } };
    (document.fullscreenElement || document.body).append(back); open.push(api); document.exitPointerLock?.();
    setTimeout(() => (card.querySelector('input:not([type=hidden]),select,textarea,button.primary') || card.querySelector('.ozd-x'))?.focus({ preventScroll: true }), 30);
    return api;
  }
  function download(name, data, type = 'text/plain') { const a = document.createElement('a'), b = data instanceof Blob ? data : new Blob([data], { type }); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  function pickFile(accept, multiple) { return new Promise((ok) => { const i = el('input', { type: 'file', accept: accept || '', hidden: true }); if (multiple) i.multiple = true; i.addEventListener('change', () => { ok(multiple ? [...i.files] : i.files[0] || null); i.remove(); }); i.addEventListener('cancel', () => { ok(multiple ? [] : null); i.remove(); }); document.body.append(i); i.click(); }); }
  const libs = {};
  /** Load a script once (the libraries only some tools need: PDF writing, shapefile reading). */
  function script(url) { return libs[url] || (libs[url] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => { delete libs[url]; no(new Error('Could not load ' + url.split('/').pop() + ' (offline?)')); }; document.head.append(s); })); }
  const fmtArea = (m2) => (m2 >= 1e4 ? (m2 / 1e4).toFixed(m2 >= 1e5 ? 1 : 2) + ' ha' : Math.round(m2) + ' m²');
  const ago = (t) => { if (!t) return ''; const d = (Date.now() - t) / 1000; return d < 90 ? 'just now' : d < 5400 ? Math.round(d / 60) + ' min ago' : d < 129600 ? Math.round(d / 3600) + ' h ago' : Math.round(d / 86400) + ' days ago'; };
  window.OzUI = { el, icon, ICON, dialog, download, pickFile, script, fmtArea, ago, anyOpen: () => open.length > 0 };
})();
