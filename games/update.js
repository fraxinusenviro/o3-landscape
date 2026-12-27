/* OZONE games — "Update available", in every game and on the list of them (games/README.md).
 *
 * A page is a copy of one version. The server is asked for version.js, past every cache, soon after the start, every 20 minutes and
 * when the page is looked at again; another version or another build there, and html[data-update] is set. That shows
 *
 *   .oz-update   a button that loads it (in the lobby, the list of games, the level chooser and the pause menu)
 *   .og          the look of them, and of a button that only opens the menu (Deadfall has none on a touch screen); seen only when there is one to load
 *   .oz-due      a mark on the button that opens the menu, and once, for some seconds, a line saying so (while a game is played)
 *
 * Pressing it throws away this app's old files and reads the page again. Nothing that is saved is touched, and a game that keeps itself
 * does so as the page goes (pagehide). Nothing is ever loaded by itself in the middle of a game. Botany Blast and Acorn Alley run on
 * the explorer, whose app.js asks and loads (it sets the same html[data-update]); there this only adds the look of it.
 * The first part is pure, tested in test/gameupdate.test.js. */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else { root.OzoneGameUpdate = M; if (root.document) M.start(root); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const read = (text) => { const v = /OZONE_VERSION\s*=\s*'([^']+)'/.exec(text || ''), b = /OZONE_BUILT\s*=\s*'([^']+)'/.exec(text || ''); return v ? { version: v[1], built: b ? b[1] : '' } : null; };
  /** What the server has, if it is not what runs here: { version, built }; otherwise null. */
  const newer = (text, version, built) => { const q = read(text); return q && (q.version !== version || (q.built && q.built !== built)) ? q : null; };
  /** Which of a browser's caches are this app's and of another version than q. */
  const old = (names, q) => names.filter((n) => n.startsWith('ozone-terrain-') && !(q && n.startsWith('ozone-terrain-' + q.version + '-' + q.built + '-')));

  const CSS = `.oz-update[hidden]{display:none!important}
.og.og.og{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;margin:0;padding:6px 14px;border:0;border-radius:18px;background:#ffd166;color:#14232a;font:700 14px/1.1 system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:.01em;text-transform:none;white-space:nowrap;cursor:pointer}
html[data-update="1"] .og.og.og{display:inline-flex!important}html:not([data-update="1"]) .og.og.og{display:none!important}
.og.og.og::before{content:'';flex:none;width:8px;height:8px;border-radius:50%;background:#14232a}.og.og.og:hover{background:#ffe09a}.og.og.og:focus-visible{outline:3px solid #fff;outline-offset:2px}.og.og.og:disabled{opacity:.75;cursor:progress}
html[data-update="1"] .oz-due::after{content:'';position:absolute;right:-5px;top:-5px;width:13px;height:13px;border:2px solid #0b1d22;border-radius:50%;background:#ffd166;pointer-events:none}
.oz-told{position:absolute;z-index:9;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:calc(100% - 300px);margin:0;padding:7px 14px;border-radius:16px;background:#0b1d22e6;color:#ffd166;font:600 14px/1.25 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center;pointer-events:none}`;

  function start(root) {
    const doc = root.document, html = doc.documentElement, base = new URL('../', doc.currentScript.src).href, at = (f) => new URL(f, base).href, own = !doc.querySelector('script[src="app.js"]');
    doc.head.append(Object.assign(doc.createElement('style'), { textContent: CSS })); let found = null, busy = false;
    const buttons = () => doc.querySelectorAll('.oz-update');
    function offer(q) {
      if (q) found = q; if (html.dataset.update === '1') return; html.dataset.update = '1'; for (const b of buttons()) b.hidden = false;
      const d = doc.querySelector('dialog[open]'); if (d && !doc.hidden) { const p = doc.createElement('p'); p.className = 'oz-told'; p.setAttribute('role', 'status'); p.textContent = 'Update available: it is in the menu'; d.append(p); setTimeout(() => p.remove(), 7000); }
    }
    function check() { if (html.dataset.update === '1' || !root.location.protocol.startsWith('http')) return Promise.resolve(); return root.fetch(at('version.js'), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { const q = newer(t, root.OZONE_VERSION, root.OZONE_BUILT); if (q) offer(q); }).catch(() => { /* no connection: this one goes on */ }); }
    async function load() {
      if (busy) return; busy = true; const say = (t, off) => { for (const b of buttons()) { b.disabled = off; b.lastChild.textContent = t; } }; say('Updating…', true);
      const there = await root.fetch(at('version.js'), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then(read).catch(() => null); // what is kept is all there is, without a connection
      if (!there) { say('Offline', true); setTimeout(() => { busy = false; say('Update available', false); }, 3000); return; }
      try { if (root.caches) for (const k of old(await root.caches.keys(), there)) await root.caches.delete(k); const reg = root.navigator.serviceWorker && await root.navigator.serviceWorker.getRegistration(base); if (reg) reg.update().catch(() => {}); } catch (e) { /* it is read again all the same */ }
      root.location.reload();
    }
    M.offer = offer; M.check = check;
    if (!own) return;
    doc.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.oz-update'); if (b && !b.disabled) load(); });
    setTimeout(check, 4000); setInterval(check, 20 * 60 * 1000); doc.addEventListener('visibilitychange', () => { if (!doc.hidden) check(); });
    const sw = root.navigator.serviceWorker; if (sw && sw.controller) sw.addEventListener('controllerchange', () => setTimeout(check, 1500)); // a newer worker took over in the middle of a game
  }
  /** A button for a menu that is made as it opens; it shows only when there is something to load. text: what else it does there. */
  function button(doc, text, cls = '') { const b = doc.createElement('button'); b.type = 'button'; b.className = 'oz-update og ' + cls; b.title = 'A newer version has been published: load it. Saved games are kept.'; b.append(doc.createTextNode(text || 'Update available')); return b; }
  const M = { read, newer, old, button, start }; return M;
});
