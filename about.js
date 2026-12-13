/* OZONE — About (a classic script after credits.js): what the app is, its version, and the credits for the models and other
 * works it ships, from credits.js. Opened from the help window, the Studio's settings menu and window.OzoneAbout.open(). */
(function () {
  'use strict';
  const doc = document, make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const link = (text, href) => { if (!href || !/^https:\/\//.test(href)) return doc.createTextNode(text); const a = make('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const box = make('div', 'modal-backdrop about-backdrop'); box.id = 'aboutModal'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'aboutTitle');
  const modal = make('div', 'modal about-modal'), close = make('button', 'modal-close', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
  const eyebrow = make('div', 'eyebrow', 'ABOUT'), title = make('h2', '', 'OZONE'); title.id = 'aboutTitle';
  const intro = make('p', '', 'A terrain and vegetation engine by Fraxinus Environmental: real NRCan HRDEM terrain or procedural worlds, forests, water, geology and design studios, explored in the browser.');
  const ver = make('p', 'subtle-note');
  const h3 = make('h3', 'about-h', 'Model credits'), list = make('div', 'about-credits'), note = make('p', 'subtle-note');
  modal.append(close, eyebrow, title, intro, ver, h3, list, note); box.append(modal);
  function render() {
    ver.textContent = 'Version ' + (self.OZONE_VERSION || '?') + (self.OZONE_BUILT ? ' · built ' + self.OZONE_BUILT : '');
    list.textContent = '';
    for (const c of window.OZONE_CREDITS || []) {
      const row = make('div', 'about-credit'), what = make('div', 'about-what', c.what), line = make('div', 'about-line');
      line.append(c.source ? link('“' + c.title + '”', c.source) : doc.createTextNode(c.title), doc.createTextNode(' by '), link(c.author, c.authorUrl), doc.createTextNode(' · '), link(c.licence, c.licenceUrl));
      row.append(what, line); if (c.changes) row.append(make('div', 'about-changes', 'Changed: ' + c.changes)); list.append(row);
    }
    note.textContent = window.OZONE_CREDITS_NOTE || '';
  }
  function open() { if (doc.pointerLockElement) doc.exitPointerLock?.(); const h = doc.getElementById('helpModal'); if (h) h.hidden = true; render(); box.hidden = false; close.focus(); }
  function shut() { box.hidden = true; }
  close.addEventListener('click', shut); box.addEventListener('click', (e) => { if (e.target === box) shut(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  (doc.getElementById('app') || doc.body).append(box);
  // A way in from the help window.
  const start = doc.getElementById('startExploring');
  if (start) { const b = make('button', 'quiet-button about-link', 'About OZONE and model credits →'); b.type = 'button'; b.id = 'aboutButton'; b.addEventListener('click', open); start.before(b); }
  window.OzoneAbout = { open, close: shut, render };
})();
