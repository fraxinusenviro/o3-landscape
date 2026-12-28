/* OZONE games — two quick taps are two taps, and do not zoom the page (3.4.1).
 *
 * Safari on an iPad takes no notice of the page's user-scalable=no, nor always of touch-action. So the second tap of two, soon after the first and
 * by the same place, is kept from the browser here, and the click that it would have made is made instead: a button pressed twice is pressed twice.
 * Where one writes, two taps choose a word, and that is left alone; so are two fingers spread, which is how one who needs to makes things larger.
 *   OzoneTouch.taps() → T    T.down(id, x, y, t), T.up(id, x, y, t) → { again: the second of two, tap: it did not wander }: pure, tested */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else { root.OzoneTouch = M; if (root.document) M.start(root); } })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const SOON = 500, BY = 80, STILL = 12, LONG = 600; // ms, px, px, ms
  function taps() {
    const at = new Map(); let last = null;
    return {
      down(id, x, y, t) { at.set(id, { x, y, t }); }, lost(id) { at.delete(id); }, forget() { last = null; },
      up(id, x, y, t) { const a = at.get(id); at.delete(id); const tap = !!a && Math.hypot(x - a.x, y - a.y) < STILL && t - a.t < LONG, again = tap && !!last && t - last.t < SOON && Math.hypot(x - last.x, y - last.y) < BY; if (tap) last = { x, y, t }; return { tap, again }; },
    };
  }
  function start(root) {
    const doc = root.document, T = taps(), o = { capture: true, passive: false }, now = (e) => e.timeStamp || Date.now(), each = (e, f) => { for (const c of Array.from(e.changedTouches || [])) f(c); };
    const writes = (n) => !!(n && n.closest && n.closest('textarea,select,[contenteditable],input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio])'));
    doc.documentElement.style.touchAction = 'manipulation';
    doc.addEventListener('touchstart', (e) => each(e, (c) => T.down(c.identifier, c.clientX, c.clientY, now(e))), { capture: true, passive: true });
    doc.addEventListener('touchcancel', (e) => each(e, (c) => T.lost(c.identifier)), { capture: true, passive: true });
    doc.addEventListener('touchend', (e) => each(e, (c) => {
      const n = e.target, q = T.up(c.identifier, c.clientX, c.clientY, now(e)); if (writes(n)) { T.forget(); return; } if (!q.again || !e.cancelable || e.defaultPrevented) return;
      e.preventDefault(); if (e.touches && e.touches.length || !n || !n.isConnected || n.closest && n.closest(':disabled')) return; // with another finger down there would have been no click
      n.dispatchEvent(new root.MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: root, detail: 1, clientX: c.clientX, clientY: c.clientY }));
    }), o);
    doc.addEventListener('dblclick', (e) => { if (!writes(e.target)) e.preventDefault(); }, true);
  }
  return { taps, start };
});
