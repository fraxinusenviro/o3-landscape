/* DEADFALL — THE MAP: the island from above, drawn once from what island.js made (land by its height, the sea, roads, every building);
 * the corner chart cut from it round the player; and the same picture large, with what is known marked on it.
 *   DeadfallMap.picture(g) → a canvas · DeadfallMap.create({ g, picture, doc }) → { small(ctx, me, marks), open(d, me, marks, legend, onclose), isOpen, shut() } */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallMap = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const PX = 1400, TAU = Math.PI * 2;
  function picture(g, doc) {
    const { n, H, sea, span } = g, c = doc.createElement('canvas'), low = doc.createElement('canvas'); c.width = c.height = PX; low.width = low.height = n; const lx = low.getContext('2d'), im = lx.createImageData(n, n); let top = 1; for (let k = 0; k < H.length; k++) if (H[k] > top) top = H[k];
    for (let k = 0; k < H.length; k++) { const h = H[k] / top, l = Math.max(.55, Math.min(1.5, 1 + ((H[k + 1] || 0) - (H[k - 1] || 0)) * .35)), q = sea[k] ? [16, 30, 36] : [(58 + 46 * h) * l, (66 + 30 * h) * l, (48 + 22 * h) * l]; im.data[4 * k] = q[0]; im.data[4 * k + 1] = q[1]; im.data[4 * k + 2] = q[2]; im.data[4 * k + 3] = 255; }
    lx.putImageData(im, 0, 0); const x = c.getContext('2d'), s = PX / span, P = (v) => (v + span / 2) * s; x.imageSmoothingQuality = 'high'; x.drawImage(low, 0, 0, PX, PX); x.lineCap = x.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of g.roads) { x.beginPath(); r.line.forEach((p, i) => (i ? x.lineTo(P(p[0]), P(p[1])) : x.moveTo(P(p[0]), P(p[1])))); x.strokeStyle = pass ? (r.city ? '#8d8a7c' : '#7d735f') : '#20241f'; x.lineWidth = Math.max(pass ? .8 : 2, r.half * 2 * s * (pass ? .8 : 1.5)); x.stroke(); }
    x.fillStyle = '#23211f'; for (const b of g.buildings) { const R = b.rings && b.rings[0]; if (!R) continue; x.beginPath(); R.forEach((p, i) => (i ? x.lineTo(P(p[0]), P(p[1])) : x.moveTo(P(p[0]), P(p[1])))); x.fill(); }
    return c;
  }
  const GLYPH = { home: '#f2e2a6', goal: '#ffcf4a', cordon: '#6fa8dc', tally: '#e0903c', truck: '#d8dbd2', nest: '#c33b2e', cache: '#9fb59a', dead: '#e0452f', way: '#ffffff', place: '#cfc8b4' };
  function dot(x, m, px, py, k = 1) {
    const col = m.colour || GLYPH[m.kind] || '#fff'; x.fillStyle = col; x.strokeStyle = '#0b0d0c'; x.lineWidth = 1.5 * k;
    if (m.kind === 'goal') { x.beginPath(); x.moveTo(px, py - 7 * k); x.lineTo(px + 5 * k, py); x.lineTo(px, py + 7 * k); x.lineTo(px - 5 * k, py); x.closePath(); x.fill(); x.stroke(); }
    else if (m.kind === 'home' || m.kind === 'cordon' || m.kind === 'tally') { x.beginPath(); x.rect(px - 4.5 * k, py - 4.5 * k, 9 * k, 9 * k); x.fill(); x.stroke(); }
    else if (m.kind === 'nest') { x.beginPath(); x.moveTo(px, py - 6 * k); x.lineTo(px + 5.5 * k, py + 4 * k); x.lineTo(px - 5.5 * k, py + 4 * k); x.closePath(); x.fill(); x.stroke(); }
    else { x.beginPath(); x.arc(px, py, (m.kind === 'dead' ? 2.2 : m.kind === 'cache' ? 2 : 3.6) * k, 0, TAU); x.fill(); if (m.kind !== 'dead' && m.kind !== 'cache') x.stroke(); }
  }
  function arrow(x, px, py, yaw, k = 1) { x.save(); x.translate(px, py); x.rotate(yaw); x.beginPath(); x.moveTo(0, -8 * k); x.lineTo(5.5 * k, 6 * k); x.lineTo(0, 3 * k); x.lineTo(-5.5 * k, 6 * k); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = '#0b0d0c'; x.lineWidth = 1.5 * k; x.fill(); x.stroke(); x.restore(); }
  function create({ g, picture: pic, doc }) {
    const span = g.span, s = PX / span, P = (v) => (v + span / 2) * s; let box = null, shut = null;
    /** The corner chart: 230 m each way, north up; what is beyond its edge sits on the edge. */
    function small(x, me, marks) {
      const w = x.canvas.width, h = x.canvas.height, R = 230, k = w / (2 * R), sx = P(me.x) - R * s, sy = P(me.z) - R * s; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#10201f'; x.fillRect(0, 0, w, h); x.drawImage(pic, sx, sy, 2 * R * s, 2 * R * s, 0, 0, w, h);
      for (const m of marks) { let dx = (m.x - me.x) * k, dz = (m.z - me.z) * k; const lim = w / 2 - 7, far = Math.max(Math.abs(dx), Math.abs(dz)); if (far > lim) { if (!m.far) continue; dx *= lim / far; dz *= lim / far; } dot(x, m, w / 2 + dx, h / 2 + dz, w / 190); }
      arrow(x, w / 2, h / 2, me.yaw, w / 190); x.strokeStyle = '#0008'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
    }
    function open(d, me, marks, legend, onclose) {
      if (box) return; const el = (t, c, text) => { const e = doc.createElement(t); if (c) e.className = c; if (text != null) e.textContent = text; return e; }; box = el('section', 'df-map'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Map of the island');
      const c = el('canvas'), side = el('div', 'df-legend'), x = el('button', 'go', 'Close'); x.type = 'button'; c.width = c.height = PX; const q = c.getContext('2d'); q.drawImage(pic, 0, 0);
      q.font = '600 17px system-ui, sans-serif'; q.textBaseline = 'middle'; for (const m of marks) { const px = P(m.x), py = P(m.z); dot(q, m, px, py, 1.9); if (m.label) { q.lineWidth = 4; q.strokeStyle = '#0b0d0cd0'; q.strokeText(m.label, px + 13, py); q.fillStyle = '#f0ece0'; q.fillText(m.label, px + 13, py); } } arrow(q, P(me.x), P(me.z), me.yaw, 2);
      side.append(el('h2', '', 'The island')); for (const [kind, text] of legend) { const p = el('p'), i = el('i'); i.style.background = GLYPH[kind]; if (kind === 'nest') i.className = 'tri'; else if (kind === 'goal') i.className = 'dia'; else if (!['home', 'cordon', 'tally'].includes(kind)) i.className = 'round'; p.append(i, text); side.append(p); } side.append(x); box.append(c, side); d.append(box); shut = () => { box.remove(); box = null; shut = null; onclose && onclose(); }; x.onclick = shut; x.focus({ preventScroll: true });
    }
    return { small, open, get isOpen() { return !!box; }, shut: () => shut && shut() };
  }
  return { picture, create, GLYPH };
});
