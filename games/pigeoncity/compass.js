/* PIGEON CITY — THE COMPASS (3.6): a strip of the horizon along the top, which turns as one turns: what lies straight ahead is in the middle,
 * with its bearing in figures, and what one is making for stands on it where it lies. K, or the menu, shows it and puts it away (play.js).
 *   PigeonCompass.rose(look, span)        → [{ deg, u, big, name }] the marks on the strip; u: 0 its left end .. 1 its right. Pure, tested
 *   PigeonCompass.place(a, look, span)    → { u, out }  where a bearing (rad, 0 north, clockwise) comes on it; out: -1 | 1 beyond that end, or 0
 *   PigeonCompass.read(look)              → '047°'
 *   PigeonCompass.course()                → step(x, z, dt) → which way one is really going (rad), or null when standing
 *   PigeonCompass.draw(ctx, w, h, { look, going, marks: [{ a, col }] }) */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonCompass = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const D = Math.PI / 180, SPAN = 120 * D, WINDS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }, INK = '#0a1c22', clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), whole = (deg) => (deg % 360 + 360) % 360;

  function rose(look, span = SPAN) {
    const L = [], mid = look / D, half = span / D / 2; for (let v = Math.ceil((mid - half) / 5) * 5; v <= mid + half; v += 5) { const deg = whole(v); L.push({ deg, u: .5 + (v - mid) / (2 * half), big: deg % 15 === 0, name: WINDS[deg] || (deg % 15 === 0 ? String(deg) : '') }); } return L;
  }
  function place(a, look, span = SPAN) { const off = turn(a - look); return { u: clamp(.5 + off / span, 0, 1), out: Math.abs(off) <= span / 2 ? 0 : off < 0 ? -1 : 1 }; }
  const read = (look) => String(whole(Math.round(look / D))).padStart(3, '0') + '°';

  /** Where one's feet or wheels take one, which need not be where one looks: from where one was. A leap from one place to another (a portal, a door) is no way of going. */
  function course() {
    let x0 = null, z0 = 0, vx = 0, vz = 0; return function step(x, z, dt) {
      if (x0 === null || !(dt > 0)) { if (x0 === null) { x0 = x; z0 = z; } return null; } const ux = (x - x0) / dt, uz = (z - z0) / dt, k = 1 - Math.exp(-dt * 7); x0 = x; z0 = z; if (Math.hypot(ux, uz) > 200) { vx = vz = 0; return null; } vx += (ux - vx) * k; vz += (uz - vz) * k; return Math.hypot(vx, vz) > .6 ? Math.atan2(vx, -vz) : null;
    };
  }

  function draw(x, w, h, { look, going = null, marks = [] }) {
    const base = h - 5, fade = (u) => clamp(Math.min(u, 1 - u) * 7, 0, 1), box = 27; x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    for (const q of rose(look)) { const u = q.u * w, wind = WINDS[q.deg]; x.globalAlpha = fade(q.u); x.fillStyle = wind ? '#fff' : q.big ? '#f2efe6' : '#f2efe688'; x.fillRect(u - (wind ? 1 : .75), h - (q.big ? 7 : 4), wind ? 2 : 1.5, q.big ? 7 : 4); if (!q.name || Math.abs(u - w / 2) < box + 11) continue; x.font = wind ? '700 16px Oswald,sans-serif' : '700 11px Lato,sans-serif'; x.fillStyle = wind ? '#fff' : '#f2efe6b0'; x.fillText(q.name, u, base - 5); }
    x.globalAlpha = 1; for (const m of marks) { const p = place(m.a, look), u = clamp(p.u * w, 9, w - 9), e = p.out; x.beginPath(); if (e) { x.moveTo(u + e * 7, 6.5); x.lineTo(u - e * 4, 0); x.lineTo(u - e * 4, 13); } else { x.moveTo(u, 13); x.lineTo(u - 5.5, 6.5); x.lineTo(u, 0); x.lineTo(u + 5.5, 6.5); } x.closePath(); x.lineJoin = 'round'; x.lineWidth = 3; x.strokeStyle = INK; x.stroke(); x.fillStyle = m.col; x.fill(); }
    if (going != null) { const p = place(going, look), u = p.u * w; if (!p.out && Math.abs(u - w / 2) > 4) { x.beginPath(); x.moveTo(u, h - 10); x.lineTo(u - 6, h); x.lineTo(u + 6, h); x.closePath(); x.lineWidth = 3; x.strokeStyle = INK; x.stroke(); x.fillStyle = '#ffcb1f'; x.fill(); } } // where one is going, if that is not where one looks
    x.fillStyle = '#ffcb1f'; x.font = '700 16px Oswald,sans-serif'; x.fillText(read(look), w / 2 + 2, base - 3); x.fillRect(w / 2 - 1, h - 6, 2, 6);
  }
  return { SPAN, rose, place, read, course, draw };
});
