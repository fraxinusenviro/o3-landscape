/* OZONE Wind Farm Simulator — the DRAWINGS: the design on sheets, as an engineer would hand it on (WindDrawings).
 *
 * Every sheet is an SVG, A3 landscape (420 × 297 mm, drawn in millimetres, so a scale on the sheet is a true scale on
 * paper), with a border and a title block. Text is text and lines are lines: the sheets print sharp at any size, and
 * open in a drawing program or a CAD package that reads SVG.
 *
 *   general(ctx)        G-01: the whole site, the works, a turbine schedule, and the index of the plan sheets.
 *   planSeries(ctx)     C-01…: the works at one scale (1:5000 unless asked), cut into sheets that meet edge to edge, north
 *                       up, with a coordinate grid, contours, constraints, roads with their stations and daylight lines,
 *                       pads with their finished elevations, turbines, and the name of the sheet beyond each edge.
 *   planProfile(ctx)    PP-R1-01…: each road in lengths of up to 700 m at 1:2000. Above, the plan, turned so the road runs
 *                       across the sheet: contours, the formation, cut and fill slopes out to their daylight lines,
 *                       stations, match lines. Below, on the same horizontal scale, the profile: existing ground and
 *                       finished grade, cut and fill between them, held elevations, junctions and crossings, and a band
 *                       of figures every 50 m (ground, finished grade, cut or fill, grade, offsets to daylight).
 *   quantities(ctx)     Q-01: the schedules of roads and pads, the totals, and the criteria they were designed to.
 *   viewFigure(ctx, …)  V-01…: a viewpoint: the wireline (and the rendering, where the page has captured one), the
 *                       viewpoint's data and what is seen of each turbine.
 *   wireline(ctx, …)    the wireline alone: the land with hidden lines removed, the forest canopy, and every turbine
 *                       drawn to scale in true perspective, solid where it is seen, broken where terrain or forest hides it.
 *   svg(sheet, …)       one sheet as a standalone SVG;  document(sheets, …)  all of them as one page to print (PDF).
 *
 * ctx: { dem, machine, turbines, civil, views, viewResults, rose, version, date }
 * The ground on these sheets is the site's grid (tens of metres on a generated or resampled site): contours and
 * daylight lines are as good as that. PRELIMINARY is printed on every sheet, and meant. Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = node ? factory(require('./site.js'), require('./civil.js'), require('./viewpoint.js')) : factory(root.WindSite, root.WindCivil, root.WindViewpoint);
  if (node) module.exports = m; else root.WindDrawings = m;
})(typeof self !== 'undefined' ? self : this, function (Site, Civil, View) {
  'use strict';
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f = (v) => (Math.round(v * 100) / 100).toString(), f1 = (v) => (+v).toFixed(1), f2 = (v) => (+v).toFixed(2), f0 = (v) => Math.round(v).toLocaleString('en-CA');
  const sta = (s) => { const m = Math.round(s); return Math.floor(m / 1000) + '+' + String(m % 1000).padStart(3, '0'); };
  const SHEET = { w: 420, h: 297, m: 8, tb: 20 }, FONT = 'Arial, Helvetica, sans-serif';
  const INK = { cut: '#c0392b', fill: '#2c6fbb', road: '#ece6d6', pad: '#ddd6c4', contour: '#a08a6c', index: '#7c684c', tree: '#5d9a5a', grid: '#9aa7b0' };
  const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('');
  const text = (x, y, s, o) => { o = o || {}; const halo = o.halo ? `<text x="${f(x)}" y="${f(y)}" font-size="${o.size || 2.4}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.bold ? ' font-weight="700"' : ''} fill="#fff" stroke="#fff" stroke-width="${o.halo === true ? 0.9 : o.halo}" stroke-linejoin="round"${o.rot ? ` transform="rotate(${f(o.rot)} ${f(x)} ${f(y)})"` : ''}>${esc(s)}</text>` : ''; return halo + `<text x="${f(x)}" y="${f(y)}" font-size="${o.size || 2.4}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.bold ? ' font-weight="700"' : ''} fill="${o.fill || '#111'}" stroke="none"${o.rot ? ` transform="rotate(${f(o.rot)} ${f(x)} ${f(y)})"` : ''}>${esc(s)}</text>`; };
  const line = (x1, y1, x2, y2, o) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${(o && o.stroke) || '#111'}" stroke-width="${(o && o.w) || 0.18}"${o && o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`;
  const at = (A, S, s) => { const n = S.length; if (s <= S[0]) return A[0]; if (s >= S[n - 1]) return A[n - 1]; let i = 1; while (S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1); return A[i - 1] + (A[i] - A[i - 1]) * t; };
  const nice = (v, list) => list.find((q) => q >= v) || list[list.length - 1];
  let UID = 0;

  /* ------------------------------------------------------------------------------------------------ world to sheet */
  /** World (x east, z south, metres) to sheet millimetres: (cx, cz) lands on (ox, oy), the world direction `rot` (radians from east towards south) runs to the right, at 1:scale. */
  function transform(cx, cz, ox, oy, scale, rot) {
    const k = 1000 / scale, c = Math.cos(rot || 0), s = Math.sin(rot || 0);
    return { k, scale, rot: rot || 0, p: (x, z) => [ox + k * ((x - cx) * c + (z - cz) * s), oy + k * (-(x - cx) * s + (z - cz) * c)], inv: (X, Y) => { const u = (X - ox) / k, v = (Y - oy) / k; return [cx + u * c - v * s, cz + u * s + v * c]; } };
  }
  const worldBox = (T, b) => { const c = [T.inv(b.x, b.y), T.inv(b.x + b.w, b.y), T.inv(b.x + b.w, b.y + b.h), T.inv(b.x, b.y + b.h)]; return { x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])), z0: Math.min(...c.map((p) => p[1])), z1: Math.max(...c.map((p) => p[1])) }; };
  const inBox = (b, p, m) => p[0] >= b.x + (m || 0) && p[0] <= b.x + b.w - (m || 0) && p[1] >= b.y + (m || 0) && p[1] <= b.y + b.h - (m || 0);

  /* ------------------------------------------------------------------------------------------------ the plan, on any sheet */
  /**
   * The site and the works inside a box of the sheet. o: { focus (index of the road the sheet is about, −1), stations
   * (label them), detail (slope ticks, pad elevations), rects: [{ x0, z0, x1, z1, label }] (sheet outlines, on a key plan),
   * cone: viewpoint (draw its field of view) }
   */
  function plan(ctx, T, box, o) {
    o = o || {}; const d = ctx.dem, C = ctx.civil, t = ctx.machine, scale = T.scale, id = 'pc' + (++UID), g = [], P = (x, z) => T.p(x, z), W = worldBox(T, box);
    const x0 = Math.max(-d.half, W.x0), x1 = Math.min(d.half, W.x1), z0 = Math.max(-d.half, W.z0), z1 = Math.min(d.half, W.z1), detail = o.detail !== false && scale <= 7500;
    g.push(`<clipPath id="${id}"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath><g clip-path="url(#${id})" fill="none" stroke-linejoin="round" stroke-linecap="round">`);
    // the site's edge
    g.push(`<path d="${path([P(-d.half, -d.half), P(d.half, -d.half), P(d.half, d.half), P(-d.half, d.half)])}Z" fill="#fbfaf6" stroke="#444" stroke-width="0.25" stroke-dasharray="3 1 0.6 1"/>`);
    if (x1 > x0 && z1 > z0) {
      // contours, and the edge of the forest
      const iv = scale <= 2500 ? 2 : scale <= 7500 ? 5 : scale <= 20000 ? 10 : 20, step = clamp(scale / 1000 * 1.6, 4, d.cell), G = Site.lattice((x, z) => Site.height(d, x, z), x0, z0, x1, z1, step); let lo = Infinity, hi = -Infinity; for (const v of G.V) { if (v < lo) lo = v; if (v > hi) hi = v; }
      const thin = [], bold = [], labels = [];
      for (let lv = Math.ceil(lo / iv) * iv; lv <= hi; lv += iv) { const idx = Math.round(lv / iv) % 5 === 0; for (const ln of Site.isolines(G, lv + 1e-4)) { const q = ln.map((p) => P(p[0], p[1])); (idx ? bold : thin).push(path(q));
        if (idx && q.length > 6) { let L = 0; for (let i = 1; i < q.length; i++) L += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); if (L > 55) { const m = q.length >> 1, a = q[m - 1], b = q[Math.min(q.length - 1, m + 1)]; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; if (inBox(box, q[m], 6)) labels.push(text(q[m][0], q[m][1] + 0.7, String(Math.round(lv)), { size: 1.9, anchor: 'middle', fill: INK.index, rot: ang, halo: 1.1 })); } } } }
      g.push(`<path d="${thin.join('')}" stroke="${INK.contour}" stroke-width="0.07"/><path d="${bold.join('')}" stroke="${INK.index}" stroke-width="0.16"/>`);
      if (scale <= 12000) { const GC = Site.lattice((x, z) => Site.sample(d, d.canopy, x, z), x0, z0, x1, z1, Math.max(step, d.cell / 2)); g.push(`<path d="${Site.isolines(GC, 3).map((ln) => path(ln.map((p) => P(p[0], p[1])))).join('')}" stroke="${INK.tree}" stroke-width="0.12" stroke-dasharray="0.8 0.6"/>`); }
      g.push(labels.join(''));
    }
    // constraints
    for (const L of d.constraints || []) { if (L.on === false) continue; const col = L.color || '#eb6263';
      for (const ft of L.features) { if (ft.t === 'polygon') g.push(`<path d="${ft.rings.map((r) => path(r.map((p) => P(p[0], p[1]))) + 'Z').join('')}" fill="${col}" fill-opacity="0.16" fill-rule="evenodd" stroke="${col}" stroke-width="0.2"/>`);
        else if (ft.t === 'line') g.push(`<path d="${path(ft.pts.map((p) => P(p[0], p[1])))}" stroke="${col}" stroke-width="${L.cat === 'road' ? 0.6 : 0.3}"/>`);
        else if (L.cat !== 'dwelling') for (const p of ft.pts) { const q = P(p[0], p[1]); g.push(`<circle cx="${f(q[0])}" cy="${f(q[1])}" r="0.8" fill="${col}"/>`); } } }
    // sheet outlines (a key plan)
    for (const r of o.rects || []) { const a = P(r.x0, r.z0), b = P(r.x1, r.z1); g.push(`<rect x="${f(a[0])}" y="${f(a[1])}" width="${f(b[0] - a[0])}" height="${f(b[1] - a[1])}" stroke="#1a5fb4" stroke-width="0.3"/>` + text(a[0] + 1.2, a[1] + 3.6, r.label, { size: 2.8, bold: true, fill: '#1a5fb4', halo: true })); }
    // the works
    const late = [];
    if (C) {
      const runs = (pts) => { const out = []; let run = null; for (const q of pts) { if (q[3] <= 0.05) { run = null; continue; } if (!run || run.cut !== !!q[2]) { const last = run && run.pts[run.pts.length - 1]; run = { cut: !!q[2], pts: last ? [last] : [] }; out.push(run); } run.pts.push(P(q[0], q[1])); } return out.filter((r) => r.pts.length > 1); };
      const day = (pts) => runs(pts).map((r) => `<path d="${path(r.pts)}" stroke="${r.cut ? INK.cut : INK.fill}" stroke-width="0.2"/>`).join('');
      C.roads.forEach((r, ri) => { const n = r.s.length, focus = o.focus === ri, dim = o.focus >= 0 && !focus;
        if (!r.x.some((x, i) => x >= W.x0 - 60 && x <= W.x1 + 60 && r.z[i] >= W.z0 - 60 && r.z[i] <= W.z1 + 60)) return;
        const L = r.left.map((p) => P(p[0], p[1])), R = r.right.map((p) => P(p[0], p[1])), CL = r.x.map((x, i) => P(x, r.z[i]));
        g.push(`<path d="${path(r.dayL.map((p) => P(p[0], p[1])).concat(r.dayR.map((p) => P(p[0], p[1])).reverse()))}Z" fill="#f3e9cf" fill-opacity="0.55" stroke="none"/>`);
        if (detail && !dim) { const tk = []; for (let i = 0; i < n; i += 2) for (const [e, dd] of [[r.left[i], r.dayL[i]], [r.right[i], r.dayR[i]]]) { if (dd[3] < 2) continue; const a = P(e[0], e[1]), b = P(dd[0], dd[1]), top = dd[2] ? b : a, bot = dd[2] ? a : b, k = i % 4 ? 0.35 : 0.7; tk.push(`<path d="M${f(top[0])} ${f(top[1])}L${f(top[0] + (bot[0] - top[0]) * k)} ${f(top[1] + (bot[1] - top[1]) * k)}" stroke="${dd[2] ? INK.cut : INK.fill}"/>`); } g.push(`<g stroke-width="0.08">${tk.join('')}</g>`); }
        g.push(day(r.dayL) + day(r.dayR));
        g.push(`<path d="${path(L.concat(R.slice().reverse()))}Z" fill="${INK.road}" stroke="#333" stroke-width="${dim ? 0.1 : 0.18}"/><path d="${path(CL)}" stroke="#111" stroke-width="${focus ? 0.3 : 0.15}" stroke-dasharray="${focus ? '4 1 0.6 1' : '2 0.8 0.4 0.8'}"/>`);
        if (!dim) { const lab = scale <= 5000 ? 100 : scale <= 15000 ? 500 : 0, tick = scale <= 5000 ? (scale <= 2500 ? 20 : 50) : 0;
          for (let i = 1; i < n - 1; i++) { const s = Math.round(r.s[i]); if (!tick || s % tick) continue; const big = lab && s % lab === 0, a = CL[i], b = L[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, h = big ? 2.2 : 1.1;
            g.push(line(a[0] - ux * h, a[1] - uy * h, a[0] + ux * h, a[1] + uy * h, { w: big ? 0.2 : 0.1 })); if (big && o.stations !== false && inBox(box, a, 5)) late.push(text(a[0] + ux * (h + 3.6), a[1] + uy * (h + 3.6) + 0.8, sta(s), { size: 2, anchor: 'middle', halo: true })); }
          if (!tick && lab) for (let i = 1; i < n - 1; i++) { const s = Math.round(r.s[i]); if (s % lab === 0 && s) { const a = CL[i]; g.push(`<circle cx="${f(a[0])}" cy="${f(a[1])}" r="0.35" fill="#111"/>`); } }
          const m = n >> 1; if (inBox(box, CL[m], 5) && !focus) late.push(text(CL[m][0], CL[m][1] - 2, r.id, { size: 2.6, bold: true, anchor: 'middle', halo: true }));
          if (detail) for (const q of r.issues) if (q.type === 'crossing') { const a = P(q.x, q.z); if (inBox(box, a, 5)) { g.push(`<circle cx="${f(a[0])}" cy="${f(a[1])}" r="1.5" fill="#fff" stroke="#1a5fb4" stroke-width="0.3"/><path d="M${f(a[0] - 1)} ${f(a[1] - 1)}l2 2m0 -2l-2 2" stroke="#1a5fb4" stroke-width="0.25"/>`); late.push(text(a[0] + 2.4, a[1] + 3.4, 'CULVERT ' + sta(q.s), { size: 1.8, fill: '#1a5fb4', halo: true })); } }
          if (detail) for (const p of r.pins) { const a = CL[p.i]; g.push(`<path d="M${f(a[0])} ${f(a[1] - 1.6)}l1.4 2.4h-2.8Z" fill="#111"/>`); } } });
      for (const p of C.pads.concat(C.yard ? [C.yard] : [])) { const c = p.corners.map((q) => P(q[0], q[1])), ctr = P(p.cx, p.cz);
        if (p.daylight) g.push(`<path d="${path(p.daylight.map((q) => P(q[0], q[1])))}Z" fill="#f3e9cf" fill-opacity="0.55" stroke="none"/>` + day(p.daylight.concat([p.daylight[0]])));
        g.push(`<path d="${path(c)}Z" fill="${INK.pad}" stroke="#333" stroke-width="0.2"/>`);
        if (inBox(box, ctr, 4)) { if (scale <= 12000) late.push(text(ctr[0], ctr[1] - (detail ? 0.2 : -0.8), p.turbine ? p.id : 'YARD', { size: detail ? 2.3 : 1.9, bold: true, anchor: 'middle', halo: true })); if (detail) late.push(text(ctr[0], ctr[1] + 2.6, 'FG ' + f2(p.elev) + (p.fixed ? ' (held)' : ''), { size: 1.9, anchor: 'middle', halo: true })); } }
    }
    for (const p of ctx.turbines || []) { const a = P(p.x, p.z), rr = T.k * t.d / 2, fr = C ? T.k * C.criteria.foundationDia / 2 : 1; if (a[0] < box.x - rr || a[0] > box.x + box.w + rr || a[1] < box.y - rr || a[1] > box.y + box.h + rr) continue;
      g.push(`<circle cx="${f(a[0])}" cy="${f(a[1])}" r="${f(rr)}" stroke="#555" stroke-width="0.1" stroke-dasharray="1.2 0.8"/><circle cx="${f(a[0])}" cy="${f(a[1])}" r="${f(Math.max(0.9, fr))}" fill="#fff" stroke="#111" stroke-width="0.3"/><path d="M${f(a[0] - 1.6)} ${f(a[1])}h3.2M${f(a[0])} ${f(a[1] - 1.6)}v3.2" stroke="#111" stroke-width="0.2"/>`);
      if (inBox(box, a, 4)) late.push(text(a[0] + Math.max(1.6, fr) + 0.8, a[1] - 1.4, p.id, { size: 2.6, bold: true, halo: true })); }
    for (const r of d.receptors || []) { const a = P(r.x, r.z); if (!inBox(box, a, 3)) continue; g.push(`<rect x="${f(a[0] - 0.9)}" y="${f(a[1] - 0.9)}" width="1.8" height="1.8" fill="#e76624" stroke="#111" stroke-width="0.15"/>`); late.push(text(a[0] + 1.6, a[1] + 0.8, r.id, { size: 1.9, halo: true })); }
    if (d.entrance) { const a = P(d.entrance.x, d.entrance.z); if (inBox(box, a, 3)) { g.push(`<path d="M${f(a[0])} ${f(a[1] - 2)}l1.7 3.2h-3.4Z" fill="#ffa033" stroke="#111" stroke-width="0.2"/>`); late.push(text(a[0] + 2.4, a[1] + 0.6, 'SITE ENTRANCE', { size: 2, bold: true, halo: true })); } }
    for (const v of ctx.views || []) { const a = P(v.x, v.z), cone = o.cone && o.cone.id === v.id, len = cone ? 3000 : Math.min(1200, 14 / T.k), pts = [a]; for (let q = 0; q <= 12; q++) { const b = (v.bearing - v.hfov / 2 + v.hfov * q / 12) * RAD; pts.push(P(v.x + Math.sin(b) * len, v.z - Math.cos(b) * len)); }
      if (a[0] < box.x - 20 || a[0] > box.x + box.w + 20 || a[1] < box.y - 20 || a[1] > box.y + box.h + 20) continue;
      g.push(`<path d="${path(pts)}Z" fill="#2e8b57" fill-opacity="${cone ? 0.12 : 0.18}" stroke="#2e8b57" stroke-width="0.2"/><circle cx="${f(a[0])}" cy="${f(a[1])}" r="1" fill="#2e8b57" stroke="#111" stroke-width="0.15"/>`); if (inBox(box, a, 3)) late.push(text(a[0] + 1.6, a[1] - 1.2, v.id, { size: 2.2, bold: true, fill: '#1d6b3f', halo: true })); }
    g.push(late.join('') + '</g>');
    return g.join('');
  }
  /** A north arrow and a scale bar for a plan. */
  function furniture(T, x, y, barM) {
    const n = T.p(0, -1), o = T.p(0, 0), dx = n[0] - o[0], dy = n[1] - o[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, L = 9, w = barM * T.k, bx = x - 16 - w, by = y + 3;
    let s = `<g><circle cx="${x}" cy="${y}" r="6.5" fill="#fff" fill-opacity="0.85" stroke="#111" stroke-width="0.15"/><path d="M${f(x + ux * L * 0.62)} ${f(y + uy * L * 0.62)}L${f(x - ux * 3.5 - uy * 2.6)} ${f(y - uy * 3.5 + ux * 2.6)}L${f(x - ux * 1.6)} ${f(y - uy * 1.6)}L${f(x - ux * 3.5 + uy * 2.6)} ${f(y - uy * 3.5 - ux * 2.6)}Z" fill="#111"/>${text(x + ux * 8.6, y + uy * 8.6 + 1, 'N', { size: 3, bold: true, anchor: 'middle', halo: true })}`;
    s += `<rect x="${f(bx - 3)}" y="${f(by - 6)}" width="${f(w + 11)}" height="9.8" fill="#fff" fill-opacity="0.85"/><rect x="${f(bx)}" y="${f(by - 1.2)}" width="${f(w / 2)}" height="1.2" fill="#111"/><rect x="${f(bx)}" y="${f(by - 1.2)}" width="${f(w)}" height="1.2" fill="none" stroke="#111" stroke-width="0.15"/>${text(bx, by + 2.6, '0', { size: 2, anchor: 'middle' })}${text(bx + w / 2, by + 2.6, String(barM / 2), { size: 2, anchor: 'middle' })}${text(bx + w, by + 2.6, barM + ' m', { size: 2, anchor: 'middle' })}${text(bx, by - 2.6, '1:' + f0(T.scale), { size: 2.2, bold: true })}</g>`;
    return s;
  }
  const frame = (b, w) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="#111" stroke-width="${w || 0.35}"/>`;
  const legend = (x, y, items) => { let s = `<rect x="${x}" y="${y}" width="58" height="${items.length * 3.6 + 3}" fill="#fff" fill-opacity="0.9" stroke="#111" stroke-width="0.12"/>`; items.forEach((it, i) => { const yy = y + 4 + i * 3.6; s += (it[2] === 'box' ? `<rect x="${x + 2}" y="${yy - 2}" width="9" height="2.4" fill="${it[1]}" stroke="#333" stroke-width="0.1"/>` : `<line x1="${x + 2}" y1="${yy - 0.8}" x2="${x + 11}" y2="${yy - 0.8}" stroke="${it[1]}" stroke-width="${it[3] || 0.3}"${it[2] ? ` stroke-dasharray="${it[2]}"` : ''}/>`) + text(x + 13, yy, it[0], { size: 2 }); }); return s; };
  const PLAN_KEY = [['Existing terrain contour', INK.index, '', 0.16], ['Edge of forest canopy', INK.tree, '0.8 0.6', 0.2], ['Road formation', INK.road, 'box'], ['Top of cut (daylight line)', INK.cut, '', 0.3], ['Toe of fill (daylight line)', INK.fill, '', 0.3], ['Rotor sweep', '#555', '1.2 0.8', 0.15]];

  /* ------------------------------------------------------------------------------------------------ plan series */
  /** The sheets a plan series at 1:scale is cut into: only those the works fall on. → [{ no, x0, z0, x1, z1, col, row }] */
  function tiles(ctx, scale, box) {
    const d = ctx.dem, C = ctx.civil, w = box.w * scale / 1000, h = box.h * scale / 1000, pts = []; for (const p of ctx.turbines || []) pts.push([p.x, p.z]);
    if (C) { for (const r of C.roads) for (let i = 0; i < r.s.length; i++) pts.push([r.x[i], r.z[i]]); for (const p of C.pads.concat(C.yard ? [C.yard] : [])) for (const c of p.corners) pts.push(c); }
    if (d.entrance) pts.push([d.entrance.x, d.entrance.z]); if (!pts.length) pts.push([0, 0]);
    const x0 = Math.min(...pts.map((p) => p[0])) - 40, x1 = Math.max(...pts.map((p) => p[0])) + 40, z0 = Math.min(...pts.map((p) => p[1])) - 40, z1 = Math.max(...pts.map((p) => p[1])) + 40, nx = Math.max(1, Math.ceil((x1 - x0) / w)), nz = Math.max(1, Math.ceil((z1 - z0) / h)), ox = (x0 + x1) / 2 - nx * w / 2, oz = (z0 + z1) / 2 - nz * h / 2, out = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = ox + i * w, b = oz + j * h; if (pts.some((p) => p[0] >= a && p[0] <= a + w && p[1] >= b && p[1] <= b + h)) out.push({ x0: a, z0: b, x1: a + w, z1: b + h, col: i, row: j }); }
    out.forEach((t, i) => { t.no = 'C-' + String(i + 1).padStart(2, '0'); }); return out;
  }
  const SERIES_BOX = { x: 12, y: 12, w: 396, h: 250 };
  function planSeries(ctx, o) {
    o = o || {}; const scale = o.scale || 5000, box = SERIES_BOX, T0 = tiles(ctx, scale, box), d = ctx.dem;
    return T0.map((t) => { const T = transform((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, box.x + box.w / 2, box.y + box.h / 2, scale, 0), g = [plan(ctx, T, box, {})], gs = scale <= 2500 ? 100 : scale <= 5000 ? 250 : 500;
      // the coordinate grid: crosses, and figures round the edge (metres east and north of the site's centre)
      for (let x = Math.ceil(t.x0 / gs) * gs; x <= t.x1; x += gs) { const X = T.p(x, 0)[0]; g.push(line(X, box.y, X, box.y + 1.8, { w: 0.15 }) + line(X, box.y + box.h, X, box.y + box.h - 1.8, { w: 0.15 }) + text(X, box.y + 4.4, 'E ' + x, { size: 1.8, anchor: 'middle', fill: '#445', halo: true }));
        for (let z = Math.ceil(t.z0 / gs) * gs; z <= t.z1; z += gs) { const Y = T.p(0, z)[1]; g.push(`<path d="M${f(X - 1.2)} ${f(Y)}h2.4M${f(X)} ${f(Y - 1.2)}v2.4" stroke="${INK.grid}" stroke-width="0.12"/>`); } }
      for (let z = Math.ceil(t.z0 / gs) * gs; z <= t.z1; z += gs) { const Y = T.p(0, z)[1]; g.push(line(box.x, Y, box.x + 1.8, Y, { w: 0.15 }) + line(box.x + box.w, Y, box.x + box.w - 1.8, Y, { w: 0.15 }) + text(box.x + 2.4, Y - 0.6, 'N ' + (-z), { size: 1.8, fill: '#445', halo: true })); }
      const nb = (dc, dr) => T0.find((q) => q.col === t.col + dc && q.row === t.row + dr), tag = (q, x, y, rot) => (q ? text(x, y, '◂ SHEET ' + q.no + ' ▸', { size: 2.2, bold: true, anchor: 'middle', fill: '#1a5fb4', rot, halo: true }) : '');
      g.push(tag(nb(0, -1), box.x + box.w / 2, box.y + 8.5, 0) + tag(nb(0, 1), box.x + box.w / 2, box.y + box.h - 2.6, 0) + tag(nb(-1, 0), box.x + 8.5, box.y + box.h / 2, -90) + tag(nb(1, 0), box.x + box.w - 2.6, box.y + box.h / 2, 90));
      g.push(frame(box) + furniture(T, box.x + box.w - 14, box.y + 16, scale <= 2500 ? 100 : scale <= 5000 ? 200 : 500) + legend(box.x + 3, box.y + box.h - PLAN_KEY.length * 3.6 - 6, PLAN_KEY));
      return { no: t.no, title: ['SITE PLAN', `Sheet ${t.no.slice(2)} of ${String(T0.length).padStart(2, '0')} · E ${f0(t.x0)} to ${f0(t.x1)}, N ${f0(-t.z1)} to ${f0(-t.z0)}`], scale: '1:' + f0(scale), body: g.join(''), note: `Grid: metres east and north of the site centre (${(+d.lat).toFixed(5)}, ${(+d.lon).toFixed(5)})` }; });
  }

  /* ------------------------------------------------------------------------------------------------ general arrangement */
  function table(x, y, cols, rows, o) {
    o = o || {}; const rh = o.rh || 3.9, fs = o.size || 2.1, W = cols.reduce((a, c) => a + c.w, 0); let s = `<rect x="${x}" y="${y}" width="${W}" height="${rh + 0.6}" fill="#e8ecef"/>`, cx = x;
    for (const c of cols) { s += text(c.right ? cx + c.w - 1 : cx + 1, y + rh - 0.7, c.h, { size: fs, bold: true, anchor: c.right ? 'end' : null }); cx += c.w; }
    rows.forEach((r, i) => { const yy = y + (i + 2) * rh - 0.5; cx = x; r.forEach((v, k) => { const c = cols[k]; s += text(c.right ? cx + c.w - 1 : cx + 1, yy, v, { size: fs, anchor: c.right ? 'end' : null, bold: r.bold }); cx += c.w; }); s += line(x, yy + 1.1, x + W, yy + 1.1, { w: 0.05, stroke: '#9aa' }); });
    return s + `<rect x="${x}" y="${y}" width="${W}" height="${(rows.length + 1) * rh + 1}" fill="none" stroke="#111" stroke-width="0.15"/>`;
  }
  function general(ctx, o) {
    o = o || {}; const d = ctx.dem, box = { x: 12, y: 12, w: 250, h: 250 }, scale = nice(d.size / (box.w - 6) * 1000, [5000, 10000, 20000, 25000, 40000, 50000, 80000, 100000]), T = transform(0, 0, box.x + box.w / 2, box.y + box.h / 2, scale, 0), t = ctx.machine, P = Site.projector(d.lat, d.lon), C = ctx.civil;
    const rects = (o.tiles || []).map((q) => ({ ...q, label: q.no })), g = [plan(ctx, T, box, { rects, detail: false }), frame(box), furniture(T, box.x + box.w - 14, box.y + 16, nice(d.size / 8, [200, 500, 1000, 2000]))];
    const x = 270; let y = 16; g.push(text(x, y, 'GENERAL ARRANGEMENT', { size: 4.2, bold: true })); y += 5.5;
    for (const ln of [d.name + (d.source ? ' · ' + d.source : ''), `${(ctx.turbines || []).length} × ${t.name} · ${f1((ctx.turbines || []).length * t.mw)} MW`, `Hub ${t.hub} m · rotor ${t.d} m · tip ${f0(t.tip)} m`, C ? `Access roads ${f2(C.totals.roadM / 1000)} km · cut ${f0(C.totals.earthCutM3)} m³ · fill ${f0(C.totals.earthFillM3)} m³` : 'Roads and pads not designed']) { g.push(text(x, y, ln, { size: 2.4 })); y += 3.8; }
    y += 2; g.push(text(x, y, 'TURBINE SCHEDULE', { size: 2.8, bold: true })); y += 1.5; const maxRows = 28, rows = (ctx.turbines || []).slice(0, maxRows).map((p) => { const c = P.toLonLat(p.x, p.z); return [p.id, f1(p.x), f1(-p.z), f1(Site.height(d, p.x, p.z)), c[1].toFixed(5), c[0].toFixed(5)]; });
    g.push(table(x, y, [{ h: 'No.', w: 12 }, { h: 'East m', w: 22, right: true }, { h: 'North m', w: 22, right: true }, { h: 'Ground m', w: 22, right: true }, { h: 'Latitude', w: 30, right: true }, { h: 'Longitude', w: 30, right: true }], rows)); y += (rows.length + 1) * 3.9 + 5;
    if ((ctx.turbines || []).length > maxRows) { g.push(text(x, y, `and ${(ctx.turbines || []).length - maxRows} more: see the turbine table (CSV)`, { size: 2 })); y += 4; }
    g.push(legend(x, y, PLAN_KEY.concat([['Constraint (colour by layer)', '#eb6263', '', 0.3], ['Sheet of the site plan', '#1a5fb4', '', 0.3]]))); y += (PLAN_KEY.length + 2) * 3.6 + 8;
    for (const ln of [`East and north are metres from the site centre, ${(+d.lat).toFixed(5)}, ${(+d.lon).toFixed(5)}.`, d.real ? 'Elevations from ' + (d.source || 'the elevation source') + '.' : 'A generated site: positions are nominal, not a real place.', 'Ground from the site grid (' + f0(d.cell) + ' m). Contours and daylight lines are to that detail.']) { g.push(text(x, y, ln, { size: 2 })); y += 3.2; }
    return [{ no: 'G-01', title: ['GENERAL ARRANGEMENT', 'Site, turbines, access roads and index of sheets'], scale: '1:' + f0(scale), body: g.join('') }];
  }

  /* ------------------------------------------------------------------------------------------------ plan and profile */
  /** A road cut into lengths that fit a sheet: no longer than `len`, and no further than `lateral` from the chord. → [[i0, i1], …] */
  function lengths(r, len, lateral) {
    const n = r.s.length, out = []; let a = 0;
    while (a < n - 1) { let best = a + 1;
      for (let b = a + 2; b < n && r.s[b] - r.s[a] <= len + 1e-6; b++) { const dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], L = Math.hypot(dx, dz) || 1; let ok = true; for (let k = a + 1; k < b; k++) { const u = ((r.x[k] - r.x[a]) * dx + (r.z[k] - r.z[a]) * dz) / L; if (Math.abs((r.x[k] - r.x[a]) * dz - (r.z[k] - r.z[a]) * dx) / L > lateral || u < -30 || u > L + 30) { ok = false; break; } } if (ok) best = b; }
      out.push([a, best]); a = best; }
    if (out.length > 1) { const l = out[out.length - 1]; if (r.s[l[1]] - r.s[l[0]] < 60 && r.s[l[1]] - r.s[out[out.length - 2][0]] <= len * 1.12) { out[out.length - 2][1] = l[1]; out.pop(); } }
    return out;
  }
  const PP = { plan: { x: 12, y: 12, w: 396, h: 110 }, px: 36, py: 130, ph: 82, band: 7.6 };
  /** The plan and profile sheets of one road (ri), or of every road. o: { scale (2000), roads: [indices] } */
  function planProfile(ctx, o) {
    o = o || {}; const C = ctx.civil, d = ctx.dem; if (!C) return []; const scale = o.scale || 2000, k = 1000 / scale, cr = C.criteria, out = [], which = o.roads || C.roads.map((_, i) => i), maxLen = (SHEET.w - PP.px - 22) / k;
    for (const ri of which) { const r = C.roads[ri]; if (!r) continue; const segs = lengths(r, Math.min(700 * scale / 2000, maxLen), PP.plan.h / 2 / k - 22 * scale / 2000), n = r.s.length;
      segs.forEach(([a, b], si) => {
        const s0 = r.s[a], s1 = r.s[b], g = [], no = `PP-${r.id}-${String(si + 1).padStart(2, '0')}`, name = (q) => `PP-${r.id}-${String(q + 1).padStart(2, '0')}`;
        // ---- the plan, turned so the road runs across the sheet
        const rot = Math.atan2(r.z[b] - r.z[a], r.x[b] - r.x[a]), T = transform((r.x[a] + r.x[b]) / 2, (r.z[a] + r.z[b]) / 2, PP.plan.x + PP.plan.w / 2, PP.plan.y + PP.plan.h / 2, scale, rot);
        g.push(plan(ctx, T, PP.plan, { focus: ri }));
        for (const [i, other] of [[a, si - 1], [b, si + 1]]) { if (other < 0 || other >= segs.length) continue; const c = T.p(r.x[i], r.z[i]), e = T.p(r.left[i][0], r.left[i][1]), l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1, ux = (e[0] - c[0]) / l, uy = (e[1] - c[1]) / l;
          g.push(line(c[0] - ux * 24, c[1] - uy * 24, c[0] + ux * 24, c[1] + uy * 24, { w: 0.4, dash: '5 1.5 1 1.5' }) + text(c[0] + ux * 26 + (i === a ? 1.5 : -1.5), c[1] + uy * 26, `MATCH LINE STA ${sta(r.s[i])} · SEE ${name(other)}`, { size: 2, bold: true, anchor: i === a ? null : 'end', halo: true })); }
        g.push(frame(PP.plan) + furniture(T, PP.plan.x + PP.plan.w - 14, PP.plan.y + 15, 100) + legend(PP.plan.x + 3, PP.plan.y + PP.plan.h - PLAN_KEY.length * 3.6 - 6, PLAN_KEY) + text(PP.plan.x + 3, PP.plan.y + 5.5, `PLAN · ${r.id} · ${r.from} to ${r.to}`, { size: 3, bold: true, halo: true }));
        // ---- the profile, on the same horizontal scale
        const X = (s) => PP.px + (s - s0) * k, xe = X(s1); let lo = Infinity, hi = -Infinity; for (let i = a; i <= b; i++) { lo = Math.min(lo, r.ground[i], r.grade[i]); hi = Math.max(hi, r.ground[i], r.grade[i]); }
        const vs = [100, 200, 500, 1000, 2000].find((v) => (hi - lo + v / 100 * 1.5) * 1000 / v <= PP.ph) || 2000, gm = vs / 100, kv = 1000 / vs, datum = Math.floor((lo - gm * 0.4) / gm) * gm, top = datum + Math.floor(PP.ph / 10) * gm, yb = PP.py + PP.ph, Y = (z) => yb - (z - datum) * kv;
        g.push(`<rect x="${PP.px}" y="${f(Y(top))}" width="${f(xe - PP.px)}" height="${f(yb - Y(top))}" fill="#fff" stroke="none"/>`);
        for (let z = datum; z <= top + 1e-6; z += gm) g.push(line(PP.px, Y(z), xe, Y(z), { w: Math.round(z / gm) % 5 === 0 ? 0.14 : 0.06, stroke: INK.grid }) + text(PP.px - 1.5, Y(z) + 0.8, f(z), { size: 2, anchor: 'end' }));
        for (let s = Math.ceil(s0 / 20 - 1e-6) * 20; s <= s1 + 1e-6; s += 20) g.push(line(X(s), Y(top), X(s), yb, { w: s % 100 === 0 ? 0.14 : 0.05, stroke: INK.grid }));
        const idx = []; for (let i = a; i <= b; i++) idx.push(i);
        let run = null; const areas = []; for (const i of idx) { const dz = r.grade[i] - r.ground[i], sign = Math.abs(dz) < 0.02 ? 0 : dz < 0 ? -1 : 1; if (!run || (sign && run.sign && sign !== run.sign)) { const last = run && run.i[run.i.length - 1]; run = { sign, i: last != null ? [last] : [] }; areas.push(run); } if (sign && !run.sign) run.sign = sign; run.i.push(i); }
        for (const q of areas) if (q.sign && q.i.length > 1) g.push(`<path d="${path(q.i.map((i) => [X(r.s[i]), Y(r.grade[i])]).concat(q.i.slice().reverse().map((i) => [X(r.s[i]), Y(r.ground[i])])))}Z" fill="${q.sign < 0 ? INK.cut : INK.fill}" fill-opacity="0.16" stroke="none"/>`);
        g.push(`<path d="${path(idx.map((i) => [X(r.s[i]), Y(r.ground[i])]))}" fill="none" stroke="#6b5a3e" stroke-width="0.22" stroke-dasharray="1.6 0.7"/><path d="${path(idx.map((i) => [X(r.s[i]), Y(r.grade[i])]))}" fill="none" stroke="#111" stroke-width="0.45"/>`);
        // grades, by the hundred metres
        for (let s = Math.floor(s0 / 100) * 100; s < s1; s += 100) { const u0 = Math.max(s, s0), u1 = Math.min(s + 100, s1); if (u1 - u0 < 45) continue; const g0 = at(r.grade, r.s, u0), g1 = at(r.grade, r.s, u1), pc = (g1 - g0) / (u1 - u0) * 100, mx = X((u0 + u1) / 2), my = Y((g0 + g1) / 2), ang = -Math.atan2((g1 - g0) * kv, (u1 - u0) * k) / RAD;
          g.push(text(mx, my - 1.6, (pc >= 0 ? '+' : '−') + Math.abs(pc).toFixed(1) + ' %', { size: 2.1, anchor: 'middle', rot: ang, halo: true, fill: Math.abs(pc) > cr.maxGradePct + 0.15 ? INK.cut : '#111' })); }
        // what meets the road along the way
        const flag = (s, label, col) => { const x = X(s), y = Y(at(r.grade, r.s, s)); const end = x > xe - 45; return line(x, y, x, Y(top) + 5, { w: 0.15, stroke: col || '#111', dash: '0.8 0.6' }) + text(x + (end ? -0.9 : 0.9), Y(top) + 4.4, label, { size: 1.9, fill: col || '#111', bold: true, anchor: end ? 'end' : null, halo: true }); };
        for (const p of r.pins) if (p.s >= s0 - 1e-6 && p.s <= s1 + 1e-6) g.push(`<path d="M${f(X(p.s))} ${f(Y(p.z) + 0.4)}l1.5 2.6h-3Z" fill="#111"/>` + text(X(p.s), Y(p.z) + 5.4, 'HELD ' + f2(p.z), { size: 1.9, anchor: 'middle', bold: true, halo: true }));
        for (const q of r.issues) if (q.type === 'crossing' && q.s >= s0 && q.s <= s1) g.push(flag(q.s, 'WATERCOURSE · CULVERT', '#1a5fb4'));
        C.roads.forEach((c, ci) => { if (c.parent !== ri) return; const j = Civil.nearestOn(r, c.line[0][0], c.line[0][1]); if (j.s >= s0 - 1e-6 && j.s <= s1 + 1e-6 && j.s > 1) g.push(flag(j.s, 'JUNCTION ' + c.id, '#7a3ea8')); void ci; });
        if (a === 0) g.push(text(X(s0) + 1, yb - 1.5, r.parent >= 0 ? 'FROM ' + r.from.toUpperCase() : 'SITE ENTRANCE', { size: 2, bold: true, halo: true }));
        if (b === n - 1) g.push(text(xe - 1, yb - 1.5, `${r.to.toUpperCase()} · FG ${f2(r.grade[n - 1])}`, { size: 2, bold: true, anchor: 'end', halo: true }));
        g.push(`<rect x="${PP.px}" y="${f(Y(top))}" width="${f(xe - PP.px)}" height="${f(yb - Y(top))}" fill="none" stroke="#111" stroke-width="0.3"/>` + text(PP.plan.x, PP.py - 2.4, `PROFILE · horizontal 1:${f0(scale)} · vertical 1:${f0(vs)} (×${f(scale / vs)})`, { size: 2.6, bold: true })
          + text(PP.plan.x + 130, PP.py - 2.4, 'existing terrain', { size: 2.1 }) + line(PP.plan.x + 118, PP.py - 3.2, PP.plan.x + 128, PP.py - 3.2, { stroke: '#6b5a3e', w: 0.22, dash: '1.6 0.7' }) + text(PP.plan.x + 168, PP.py - 2.4, 'finished grade (centreline)', { size: 2.1 }) + line(PP.plan.x + 156, PP.py - 3.2, PP.plan.x + 166, PP.py - 3.2, { w: 0.45 })
          + `<rect x="${PP.plan.x + 212}" y="${PP.py - 4.6}" width="6" height="2.4" fill="${INK.cut}" fill-opacity="0.25"/>` + text(PP.plan.x + 220, PP.py - 2.4, 'cut', { size: 2.1 }) + `<rect x="${PP.plan.x + 230}" y="${PP.py - 4.6}" width="6" height="2.4" fill="${INK.fill}" fill-opacity="0.25"/>` + text(PP.plan.x + 238, PP.py - 2.4, 'fill', { size: 2.1 }));
        // ---- the band of figures
        const rowsB = ['STATION', 'EXISTING m', 'FINISHED m', 'CUT − FILL + m', 'GRADE %', 'DAYLIGHT L / R m'], by = yb + 2;
        rowsB.forEach((h, q) => g.push(`<rect x="${PP.plan.x}" y="${f(by + q * PP.band)}" width="${f(xe - PP.plan.x)}" height="${PP.band}" fill="${q % 2 ? '#fff' : '#f4f6f7'}" stroke="#111" stroke-width="0.12"/>` + text(PP.plan.x + 1, by + q * PP.band + 4.8, h, { size: 1.9, bold: true })));
        const marks = []; for (let s = Math.ceil(s0 / 50 - 1e-6) * 50; s <= s1 + 1e-6; s += 50) marks.push(s); if (!marks.length || s1 - marks[marks.length - 1] > 22) marks.push(s1); if (marks[0] - s0 > 22) marks.unshift(s0);
        for (const s of marks) { let i = a; for (let q = a; q <= b; q++) if (Math.abs(r.s[q] - s) < Math.abs(r.s[i] - s)) i = q; const x = X(s), zg = at(r.ground, r.s, s), zf = at(r.grade, r.s, s), dz = zf - zg;
          g.push(line(x, yb, x, by, { w: 0.12 })); [sta(s), f2(zg), f2(zf), (Math.abs(dz) < 0.005 ? '0.00' : (dz > 0 ? '+' : '−') + Math.abs(dz).toFixed(2)), (r.gradePct[i] >= 0 ? '+' : '−') + Math.abs(r.gradePct[i]).toFixed(1), f1(r.dayL[i][3]) + ' / ' + f1(r.dayR[i][3])].forEach((v, q) => g.push(text(x, by + q * PP.band + 4.8, v, { size: q === 5 ? 1.8 : 2.1, anchor: 'middle', bold: q === 0 || q === 2, fill: q === 3 ? (dz < -0.005 ? INK.cut : dz > 0.005 ? INK.fill : '#111') : '#111' }))); }
        out.push({ no, title: [`ACCESS ROAD ${r.id} · PLAN AND PROFILE`, `STA ${sta(s0)} to ${sta(s1)} · ${r.from} to ${r.to} · ${f0(r.lengthM)} m in all`], scale: `H 1:${f0(scale)} · V 1:${f0(vs)}`, body: g.join(''), note: `Design: ${cr.runWidth} m running width, ${cr.shoulder} m shoulders, ${cr.crossfallPct} % crossfall, cut 1:${cr.cutHV}, fill 1:${cr.fillHV}, grade ≤ ${cr.maxGradePct} %` });
      }); }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------ quantities */
  function quantities(ctx) {
    const C = ctx.civil; if (!C) return []; const q = C.totals, cr = C.criteria, g = [], fin = Number.isFinite; let y = 16;
    g.push(text(12, y, 'ACCESS ROADS', { size: 3.2, bold: true })); const maxR = 52, R = C.roads.slice(0, maxR).map((r) => [r.id, r.from, r.to, f0(r.lengthM), f1(r.maxGradePct), fin(r.minRadiusM) ? f0(r.minRadiusM) : '—', f2(r.grade[0]), f2(r.grade[r.grade.length - 1]), f0(r.cutM3), f0(r.fillM3), f0(r.aggregateM3), String(r.crossings), String(r.pins.length)]);
    const tot = ['Total', '', '', f0(q.roadM), f1(q.maxGradePct), fin(q.minRadiusM) ? f0(q.minRadiusM) : '—', '', '', f0(q.cutM3), f0(q.fillM3), '', String(q.crossings), String(C.roads.reduce((a, r) => a + r.pins.length, 0))]; tot.bold = true; R.push(tot);
    g.push(table(12, y + 2, [{ h: 'Road', w: 11 }, { h: 'From', w: 30 }, { h: 'To', w: 13 }, { h: 'Length m', w: 16, right: true }, { h: 'Max %', w: 13, right: true }, { h: 'Min R m', w: 14, right: true }, { h: 'Start FG', w: 17, right: true }, { h: 'End FG', w: 17, right: true }, { h: 'Cut m³', w: 18, right: true }, { h: 'Fill m³', w: 18, right: true }, { h: 'Aggregate m³', w: 21, right: true }, { h: 'Culverts', w: 14, right: true }, { h: 'Held pts', w: 14, right: true }], R));
    if (C.roads.length > maxR) g.push(text(12, y + 8 + (R.length + 1) * 3.9, `and ${C.roads.length - maxR} more roads, in the totals`, { size: 2 }));
    const x = 236; g.push(text(x, y, 'CRANE PADS AND YARD', { size: 3.2, bold: true })); const pads = C.pads.concat(C.yard ? [C.yard] : []), maxP = 36, Pr = pads.slice(0, maxP).map((p) => [p.id, p.turbine || '', f2(p.elev) + (p.fixed ? ' H' : ''), f2(p.balanceElev), f0(p.cutM3), f0(p.fillM3), f1(Math.max(p.maxCut, p.maxFill))]); const pt = ['Total', '', '', '', f0(q.padCutM3), f0(q.padFillM3), '']; pt.bold = true; Pr.push(pt);
    g.push(table(x, y + 2, [{ h: 'Pad', w: 13 }, { h: 'Turbine', w: 16 }, { h: 'Finished m', w: 24, right: true }, { h: 'Balance m', w: 22, right: true }, { h: 'Cut m³', w: 20, right: true }, { h: 'Fill m³', w: 20, right: true }, { h: 'Deepest m', w: 20, right: true }], Pr));
    let yy = y + 8 + (Pr.length + 1) * 3.9; g.push(text(x, yy, 'H: finished elevation set by hand (the balance is what it would otherwise be).', { size: 1.9 })); yy += 8;
    g.push(text(x, yy, 'TOTALS', { size: 3.2, bold: true })); yy += 2;
    g.push(table(x, yy, [{ h: 'Item', w: 95 }, { h: 'Quantity', w: 40, right: true }], [['Access roads', f2(q.roadM / 1000) + ' km'], ['Cut: roads / pads / foundations', `${f0(q.cutM3)} / ${f0(q.padCutM3)} / ${f0(q.foundationCutM3)} m³`], ['Fill: roads / pads', `${f0(q.fillM3)} / ${f0(q.padFillM3)} m³`], ['Balance (cut less fill)', (q.netM3 >= 0 ? '+' : '−') + f0(Math.abs(q.netM3)) + ' m³ ' + (q.netM3 >= 0 ? 'surplus' : 'to import')], [`Aggregate (${cr.structure} m on roads and pads)`, f0(q.aggregateM3) + ' m³'], ['Foundation concrete', f0(q.concreteM3) + ' m³'], ['Forest cleared', f1(q.clearHa) + ' ha'], ['Ground disturbed (to daylight lines)', f1(q.disturbedHa) + ' ha'], ['Watercourse crossings', String(q.crossings)], ['Collector cable trench', f2(q.cableM / 1000) + ' km']])); yy += 12 * 3.9 + 8;
    g.push(text(x, yy, 'DESIGN CRITERIA', { size: 3.2, bold: true })); yy += 4.4;
    for (const ln of [`Running width ${cr.runWidth} m, shoulders ${cr.shoulder} m, crossfall ${cr.crossfallPct} %; widened on curves by the trailer's off-tracking`, `Grade to ${cr.maxGradePct} % (to ${cr.assistGradePct} % with a tow vehicle); centreline radius ≥ ${cr.minRadius} m`, `Crest curves ≥ ${cr.crestRadius} m radius, sag curves ≥ ${cr.sagRadius} m`, `Side slopes: cut 1:${cr.cutHV}, fill 1:${cr.fillHV} (vertical : horizontal); ditch ${cr.ditchW} m wide, ${cr.ditchD} m deep in cut`, `Crane pads ${cr.padL} × ${cr.padW} m, level; yard ${cr.yardL} × ${cr.yardW} m`, 'Volumes by average end areas at ' + cr.ds + ' m sections; no bulking or shrinkage factor.']) { g.push(text(x, yy, ln, { size: 2 })); yy += 3.3; }
    return [{ no: 'Q-01', title: ['SCHEDULE OF QUANTITIES', 'Access roads, crane pads and earthworks'], scale: 'Not to scale', body: g.join('') }];
  }

  /* ------------------------------------------------------------------------------------------------ the view from a place */
  const STATE = { light: { visible: '#111', terrain: '#b5532f', vegetation: '#2e8b57', sky: '#f4f8fb', land: '#e7ebdd', forest: '#3d7a3a', bare: '#7a7468', ink: '#111', soft: '#667' }, dark: { visible: '#f2f6f3', terrain: '#ff8f66', vegetation: '#7fdc8f', sky: '#14262b', land: '#1e3230', forest: '#5fae62', bare: '#9a9588', ink: '#e9f2ed', soft: '#9eaead' } };
  /**
   * The wireline of a viewpoint inside a box w wide (its height is w / the view's aspect). o: { w, theme: 'light' | 'dark',
   * windFrom (rotors face that wind; omitted, they face the viewer), labels, x, y } → an SVG group
   */
  function wireline(ctx, vp0, A, o) {
    o = { ...(o || {}), machine: ctx.machine }; if (o.sunAz == null && vp0.sunAz != null) { o.sunAz = vp0.sunAz; o.sunEl = vp0.sunEl; } const d = ctx.dem, vp = View.make(vp0), F = View.frame(d, vp), w = o.w || 250, h = w / vp.aspect, ox = o.x || 0, oy = o.y || 0, K = STATE[o.theme === 'dark' ? 'dark' : 'light'], u = w / 250, id = 'wl' + (++UID), g = [];
    const XY = (q) => [ox + (q.u + 1) / 2 * w, oy + (1 - q.v) / 2 * h], H = View.horizon(d, vp, { cols: o.cols || 480 }), azOf = (c) => H.az0 + (H.az1 - H.az0) * c / (H.cols - 1);
    g.push(`<clipPath id="${id}"><rect x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}"/></clipPath><g clip-path="url(#${id})" fill="none" stroke-linecap="round" stroke-linejoin="round">${o.photo ? `<image href="${o.photo}" x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="xMidYMid slice"/>` : `<rect x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}" fill="${K.sky}"/>`}`);
    // over a photograph: only what is seen of each machine, and the model's skyline to lay on the photograph's
    const ph = !!o.photo;
    // the land: everything below the skyline
    const sky = []; for (let c = 0; c < H.cols; c++) { if (H.sky[c] < -1e8) continue; const q = F.dir(azOf(c), H.sky[c]); if (q && Math.abs(q.u) < 3) sky.push(XY(q)); }
    if (sky.length > 1 && !ph) g.push(`<path d="${path(sky)}L${f(sky[sky.length - 1][0])} ${f(oy + h + 5)}L${f(sky[0][0])} ${f(oy + h + 5)}Z" fill="${K.land}"/>`);
    const bare = []; for (let c = 0; c < H.cols; c++) { if (H.bare[c] < -1e8) continue; const q = F.dir(azOf(c), H.bare[c]); if (q && Math.abs(q.u) < 3) bare.push(XY(q)); }
    if (!ph) for (const r of H.runs) { const pts = []; for (const p of r.pts) { const q = F.dir(p[0], p[1]); if (q && Math.abs(q.u) < 3 && Math.abs(q.v) < 6) pts.push(XY(q)); } if (pts.length > 1) g.push(`<path d="${path(pts)}" stroke="${r.forest ? K.forest : K.bare}" stroke-width="${f(clamp(0.34 - 0.04 * Math.log2(r.d / 60), 0.1, 0.34) * u)}" stroke-opacity="${r.forest ? 0.85 : 0.7}"/>`); }
    if (bare.length > 1 && vp.canopy !== false && !ph) g.push(`<path d="${path(bare)}" stroke="${K.bare}" stroke-width="${f(0.16 * u)}" stroke-dasharray="${f(1.2 * u)} ${f(0.9 * u)}"/>`);
    if (sky.length > 1 && !ph) g.push(`<path d="${path(sky)}" stroke="${K.ink}" stroke-width="${f(0.3 * u)}" stroke-opacity="0.75"/>`);
    if (sky.length > 1 && ph && o.skyline !== false) g.push(`<path d="${path(sky)}" stroke="#000" stroke-width="${f(0.5 * u)}" stroke-opacity="0.45"/><path d="${path(sky)}" stroke="#ffe14d" stroke-width="${f(0.22 * u)}" stroke-dasharray="${f(1.6 * u)} ${f(1 * u)}"/>`);
    // eye level
    const eye = []; for (let c = 0; c < H.cols; c += 8) { const q = F.dir(azOf(c), 0); if (q && Math.abs(q.u) < 2) eye.push(XY(q)); } if (eye.length > 1 && !ph) g.push(`<path d="${path(eye)}" stroke="${K.soft}" stroke-width="${f(0.1 * u)}" stroke-dasharray="${f(0.5 * u)} ${f(1.2 * u)}"/>`);
    // the turbines
    const res = new Map((A ? A.turbines : []).map((q) => [q.id, q])), labels = [], mach = [];
    for (const tb of View.wire(d, ctx.turbines || [], ctx.machine, vp, o.windFrom == null ? null : o.windFrom)) { const by = { visible: { tower: [], blade: [], sweep: [] }, terrain: { tower: [], blade: [], sweep: [] }, vegetation: { tower: [], blade: [], sweep: [] } }; let topY = Infinity, topX = 0, any = false;
      for (const s of tb.segs) { const a = F.project(s.a[0], s.a[1], s.a[2]), b = F.project(s.b[0], s.b[1], s.b[2]); if (!a || !b || Math.abs(a.u) > 4 || Math.abs(b.u) > 4) continue; const A2 = XY(a), B2 = XY(b); by[s.state][s.part].push(`M${f(A2[0])} ${f(A2[1])}L${f(B2[0])} ${f(B2[1])}`); any = true; if (s.part !== 'sweep' || true) for (const p of [A2, B2]) if (p[1] < topY) { topY = p[1]; topX = p[0]; } }
      if (!any) continue; const dist = Math.hypot(tb.hub[0] - vp.x, tb.hub[2] - vp.z), th = clamp(F.project(tb.hub[0], tb.hub[1], tb.hub[2]) ? ctx.machine.d * 0.022 / dist / F.tanH * w / 2 : 0.3, 0.14 * u, 0.9 * u);
      if (ph) { if (o.shaded === false) { const S = by.visible, tw = Math.max(th * 1.5, 0.12 * u), bw = Math.max(th, 0.09 * u); // a pale line with a dark edge, to read against sky and hill alike
          if (S.tower.length) mach.push(`<path d="${S.tower.join('')}" stroke="#20282c" stroke-opacity="0.55" stroke-width="${f(tw + 0.12 * u)}"/><path d="${S.tower.join('')}" stroke="#f1f3f2" stroke-width="${f(tw)}"/>`);
          if (S.blade.length) mach.push(`<path d="${S.blade.join('')}" stroke="#20282c" stroke-opacity="0.55" stroke-width="${f(bw + 0.12 * u)}"/><path d="${S.blade.join('')}" stroke="#f7f8f7" stroke-width="${f(bw)}"/>`); }
        else mach.push(solid(tb, F, XY, w, vp, o, u, res.get(tb.id))); }
      else for (const stt of ['terrain', 'vegetation', 'visible']) { const S = by[stt], hid = stt !== 'visible', dash = hid ? ` stroke-dasharray="${f(0.9 * u)} ${f(0.7 * u)}"` : '';
        if (S.sweep.length) g.push(`<path d="${S.sweep.join('')}" stroke="${K[stt]}" stroke-width="${f(0.1 * u)}" stroke-opacity="${hid ? 0.7 : 0.55}" stroke-dasharray="${f(0.6 * u)} ${f(0.6 * u)}"/>`);
        if (S.tower.length) g.push(`<path d="${S.tower.join('')}" stroke="${K[stt]}" stroke-width="${f(hid ? Math.min(th, 0.25 * u) : th * 1.5)}"${dash}/>`);
        if (S.blade.length) g.push(`<path d="${S.blade.join('')}" stroke="${K[stt]}" stroke-width="${f(hid ? Math.min(th, 0.22 * u) : th)}"${dash}/>`); }
      const q = res.get(tb.id); if (ph && !by.visible.tower.length && !by.visible.blade.length) continue; if (o.labels !== false && topX > ox + 4 * u && topX < ox + w - 4 * u && topY > oy - 2 * u && topY < oy + h) labels.push(text(topX, Math.max(oy + 3 * u, topY - 1.2 * u), tb.id, { size: 2.3 * u, bold: true, anchor: 'middle', fill: q && !q.any ? K[q.hiddenBy] || K.soft : K.ink, halo: o.theme === 'dark' ? false : 0.7 * u })); }
    // what stands in the photograph in front of a machine (a tree, a roof) hides it: o.mask is a picture, white where the sky is
    if (mach.length) g.push((o.mask ? `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}"><image href="${o.mask}" x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="none"/></mask>` : '') + `<filter id="${id}f" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${f(0.035 * u)}"/></filter><g${o.mask ? ` mask="url(#${id}m)"` : ''}><g${o.shaded === false ? '' : ` filter="url(#${id}f)"`}>${mach.join('')}</g></g>`);
    g.push(labels.join(''));
    // bearings along the top
    const stepDeg = vp.hfov > 70 ? 10 : 5; if (!(ph && o.labels === false)) for (let b = Math.ceil((vp.bearing - vp.hfov / 2 - 5) / stepDeg) * stepDeg; b <= vp.bearing + vp.hfov / 2 + 5; b += stepDeg) { const q = F.dir(b * RAD, Math.tan(vp.pitch * RAD)); if (!q || Math.abs(q.u) > 1) continue; const x = ox + (q.u + 1) / 2 * w, bb = ((b % 360) + 360) % 360; g.push(line(x, oy, x, oy + 2 * u, { w: 0.15 * u, stroke: K.ink }) + text(x, oy + 4.6 * u, String(bb).padStart(3, '0') + '°', { size: 1.9 * u, anchor: 'middle', fill: K.soft })); }
    g.push('</g>' + (o.bare ? '' : `<rect x="${ox}" y="${oy}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${K.ink}" stroke-width="${f(0.3 * u)}"/>`)); // o.bare: a picture to keep, with nothing drawn on it but the machines
    return g.join('');
  }
  /** The wireline as a drawing of its own. */
  /**
   * A machine as a solid in the photograph: the tower a tapered cylinder with a lit and a shaded side, the nacelle, the
   * hub and three blades of a true plan form, each only where it is seen; paled towards the sky with distance.
   * o.sunAz, o.sunEl (degrees): where the sun stood. Towards the sun a machine is dark against the sky; with the sun
   * behind the viewer it is bright; from the side, one side of the tower is lit.
   */
  function solid(tb, F, XY, w, vp, o, u, q) {
    const t = o.machine, R = t.d / 2, dx = tb.hub[0] - vp.x, dz = tb.hub[2] - vp.z, dist = Math.hypot(dx, dz) || 1, per = (w / 2) / (dist * F.tanH), brg = Math.atan2(dx, -dz), out = [];
    const saz = o.sunAz == null ? brg + 2.2 : o.sunAz * Math.PI / 180, sel = (o.sunEl == null ? 35 : o.sunEl) * Math.PI / 180, rel = saz - brg, toward = Math.cos(rel) * Math.cos(sel), side = Math.sin(rel) >= 0 ? 1 : -1; // toward 1: looking into the sun
    const haze = 1 - Math.exp(-dist / (o.visibilityM || 45000)), hz = o.haze || [196, 212, 232], lum = 0.96 - 0.3 * Math.max(0, toward) + 0.04 * Math.max(0, -toward), col = (k) => { const v = 255 * clamp(lum * k, 0, 1); return 'rgb(' + [0, 1, 2].map((c) => Math.round(Math.min(255, v * (c === 2 ? 1.01 : 1)) * (1 - haze) + hz[c] * haze)).join(',') + ')'; };
    const lit = col(1), mid = col(0.86), dark = col(0.68), minW = 0.07 * u, round = Math.abs(Math.sin(rel)) > 0.25;
    const quad = (A, B, wa, wb, fill, half) => { const ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey) || 1, nx = -ey / L, ny = ex / L, a0 = half > 0 ? 0 : -wa, a1 = half < 0 ? 0 : wa, b0 = half > 0 ? 0 : -wb, b1 = half < 0 ? 0 : wb; return `<path d="M${f(A[0] + nx * a0)} ${f(A[1] + ny * a0)}L${f(A[0] + nx * a1)} ${f(A[1] + ny * a1)}L${f(B[0] + nx * b1)} ${f(B[1] + ny * b1)}L${f(B[0] + nx * b0)} ${f(B[1] + ny * b0)}Z" fill="${fill}" stroke="${fill}" stroke-width="${f(0.02 * u)}"/>`; };
    const base = tb.hub[1] - t.hub, dBase = Math.max(3.6, t.hub * 0.046), dTop = dBase * 0.62, chord = (fr) => R * (fr < 0.2 ? 0.03 + 0.125 * fr : 0.055 - 0.043 * (fr - 0.2) / 0.8) * 0.85, tower = [], blades = [];
    for (const sg of tb.segs) { if (sg.state !== 'visible' || sg.part === 'sweep') continue; const a = F.project(sg.a[0], sg.a[1], sg.a[2]), b = F.project(sg.b[0], sg.b[1], sg.b[2]); if (!a || !b || Math.abs(a.u) > 4 || Math.abs(b.u) > 4) continue; const A = XY(a), B = XY(b);
      if (sg.part === 'tower') { const fa = (sg.a[1] - base) / t.hub, fb = (sg.b[1] - base) / t.hub, wa = Math.max(minW, (dBase + (dTop - dBase) * fa) * per) / 2, wb = Math.max(minW, (dBase + (dTop - dBase) * fb) * per) / 2;
        // going up the picture, the normal of the edge points to the left: the lit half is on the side the sun is
        tower.push(quad(A, B, wa, wb, round ? dark : mid, 0), round ? quad(A, B, wa * 0.62, wb * 0.62, mid, 0) + quad(A, B, wa, wb, lit, B[1] < A[1] ? -side : side) : ''); }
      else { const ra = Math.hypot(sg.a[0] - tb.hub[0], sg.a[1] - tb.hub[1], sg.a[2] - tb.hub[2]) / R, rb = Math.hypot(sg.b[0] - tb.hub[0], sg.b[1] - tb.hub[1], sg.b[2] - tb.hub[2]) / R; blades.push(quad(A, B, Math.max(minW * 0.8, chord(ra) * per) / 2, Math.max(minW * 0.5, chord(rb) * per) / 2, sg.a[1] + sg.b[1] > 2 * tb.hub[1] ? lit : mid, 0)); } }
    out.push(tower.join(''));
    const hp = !q || q.hub === 'visible' ? F.project(tb.hub[0], tb.hub[1], tb.hub[2]) : null;
    if (hp) { const H = XY(hp), wf = o.windFrom == null ? null : o.windFrom * Math.PI / 180, along = wf == null ? 0 : Math.abs(Math.sin(wf - brg)), nl = Math.max(4.4, t.d * 0.085 * along + 4.4) * per, nh = Math.max(3.8, t.d * 0.028) * per, dir = wf == null ? 0 : (Math.sin(wf - brg) > 0 ? 1 : -1); // the nacelle trails downwind of the rotor
      out.push(`<rect x="${f(H[0] - nl / 2 - dir * nl * 0.3)}" y="${f(H[1] - nh * 0.55)}" width="${f(nl)}" height="${f(nh)}" rx="${f(nh * 0.3)}" fill="${mid}"/><rect x="${f(H[0] - nl / 2 - dir * nl * 0.3)}" y="${f(H[1] - nh * 0.55)}" width="${f(nl)}" height="${f(nh * 0.5)}" rx="${f(nh * 0.25)}" fill="${lit}"/>`, blades.join(''), `<circle cx="${f(H[0])}" cy="${f(H[1])}" r="${f(Math.max(minW, t.d * 0.014 * per))}" fill="${lit}"/>`); }
    else out.push(blades.join(''));
    return out.join('');
  }

  function wirelineSVG(ctx, vp, A, o) { o = o || {}; const w = o.w || 250, v = View.make(vp), h = w / v.aspect; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${f(h)}" font-family="${FONT}">${wireline(ctx, vp, A, { ...o, w })}</svg>`; }
  const WORD = { visible: 'visible', terrain: 'terrain', vegetation: 'forest' };
  /** The figure sheet of a viewpoint. o: { image (a data URL of the rendering from the same camera), photo (a photograph taken from it: the first panel is then the photomontage), windFrom, no } */
  function viewFigure(ctx, vp0, A, o) {
    o = o || {}; const d = ctx.dem, vp = View.make(vp0), g = [], h = Math.min(250 / vp.aspect, 122), w = h * vp.aspect, x = 12, P = Site.projector(d.lat, d.lon), ll = P.toLonLat(vp.x, vp.z), s = A.summary; let y1 = 14, y2 = y1 + h + 6;
    const cap = (yy, s2) => `<rect x="${x}" y="${yy}" width="${s2.length * 1.25 + 4}" height="4.4" fill="#fff" fill-opacity="0.85"/>` + text(x + 1.5, yy + 3.2, s2, { size: 2.2, bold: true });
    // where the viewer stands and what the frame takes in, on the plan of the layout
    const loc = (box) => { const pts = [[vp.x, vp.z]].concat((ctx.turbines || []).map((p) => [p.x, p.z])), bx0 = Math.min(...pts.map((p) => p[0])), bx1 = Math.max(...pts.map((p) => p[0])), bz0 = Math.min(...pts.map((p) => p[1])), bz1 = Math.max(...pts.map((p) => p[1])), sc = nice(Math.max((bx1 - bx0 + 600) / box.w, (bz1 - bz0 + 600) / box.h) * 1000, [5000, 10000, 20000, 25000, 40000, 50000, 80000, 100000]), T = transform((bx0 + bx1) / 2, (bz0 + bz1) / 2, box.x + box.w / 2, box.y + box.h / 2, sc, 0);
      return plan({ ...ctx, views: [vp] }, T, box, { detail: false, cone: vp }) + frame(box, 0.3) + furniture(T, box.x + box.w - 14, box.y + 15, nice(sc / 10, [200, 500, 1000, 2000])) + `<rect x="${box.x}" y="${box.y}" width="${('LOCATION · the layout, the viewpoint and its field of view · 1:' + sc).length * 1.25 + 4}" height="4.4" fill="#fff" fill-opacity="0.85"/>` + text(box.x + 1.5, box.y + 3.2, 'LOCATION · the layout, the viewpoint and its field of view · 1:' + sc, { size: 2.2, bold: true }); };
    if (o.photo) { g.push(wireline(ctx, vp, A, { w, x, y: y1, windFrom: o.windFrom, photo: o.photo, mask: o.mask, shaded: o.shaded, skyline: false, labels: false }) + frame({ x, y: y1, w, h }, 0.3) + cap(y1, 'PHOTOMONTAGE · the machines as seen, drawn on a photograph taken from the viewpoint')); g.push(wireline(ctx, vp, A, { w, x, y: y2, windFrom: o.windFrom }) + cap(y2 + h - 4.4, 'WIRELINE · solid: seen · broken red: hidden by terrain · broken green: hidden by forest')); }
    else if (o.image) { g.push(`<image href="${o.image}" x="${x}" y="${y1}" width="${w}" height="${f(h)}" preserveAspectRatio="xMidYMid slice"/>` + frame({ x, y: y1, w, h }, 0.3) + cap(y1, 'RENDERING · terrain, forest canopy and turbines from the viewpoint')); g.push(wireline(ctx, vp, A, { w, x, y: y2, windFrom: o.windFrom }) + cap(y2 + h - 4.4, 'WIRELINE · solid: seen · broken red: hidden by terrain · broken green: hidden by forest')); }
    else { g.push(wireline(ctx, vp, A, { w, x, y: y1, windFrom: o.windFrom }) + cap(y1 + h - 4.4, 'WIRELINE · solid: seen · broken red: hidden by terrain · broken green: hidden by forest'));
      g.push(loc({ x, y: y2, w, h: Math.min(h, 262 - y2) })); }
    const rx = 270; let y = 17; g.push(text(rx, y, vp.name.toUpperCase(), { size: 3.6, bold: true })); y += 6;
    const rows = [['Position', `${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`], ['East, north of site centre', `${f1(vp.x)} m, ${f1(-vp.z)} m`], ['Ground / eye elevation', `${f1(A.groundElev)} m / ${f1(A.eyeElev)} m (eye ${vp.eye} m)`], ['Looking', `${String(Math.round(vp.bearing)).padStart(3, '0')}° from north, ${vp.pitch >= 0 ? '+' : '−'}${Math.abs(vp.pitch).toFixed(1)}° pitch`], ['Field of view', `${f1(vp.hfov)}° × ${f1(A.vfov)}° (rectilinear)`], ['Vegetation', vp.canopy !== false ? `canopy model screens; ${vp.clearing} m clearing at the viewer` : 'not counted: bare terrain only'],
      ['Turbines in view', `${s.visible} of ${s.of} (${s.inFrame} within the frame)`], ['Hubs / blade tips seen', `${s.hubs} / ${s.tips}`], ['Wholly hidden', `${s.terrain} by terrain, ${s.vegetation} by forest`], ['Nearest in view', s.nearestM == null ? '—' : f0(s.nearestM) + ' m'], ['Arc of horizon occupied', s.visible ? f1(s.arcDeg) + '°' : '—']];
    for (const [a, b] of rows) { g.push(text(rx, y, a, { size: 2.1, fill: '#445' }) + text(rx + 138, y, b, { size: 2.1, anchor: 'end', bold: true })); y += 3.7; }
    if (A.inForest && vp.canopy !== false) { g.push(text(rx, y, 'The viewpoint stands in forest: the view is from a clearing of the radius above.', { size: 1.9, fill: INK.cut })); y += 3.7; }
    y += 2; const maxT = Math.floor((262 - y - 22) / 3.5), list = A.turbines.slice().sort((a, b) => a.distM - b.distM), T2 = list.slice(0, maxT).map((q) => [q.id, f0(q.distM), String(Math.round(q.bearing)).padStart(3, '0') + '°', WORD[q.hub], WORD[q.tip], f0(q.rotorPct) + ' %', f0(q.towerPct) + ' %', q.any ? f2(q.heightDeg) + '°' : '—']);
    g.push(table(rx, y, [{ h: 'No.', w: 11 }, { h: 'Dist. m', w: 17, right: true }, { h: 'Bearing', w: 16, right: true }, { h: 'Hub', w: 18 }, { h: 'Tip', w: 18 }, { h: 'Rotor', w: 17, right: true }, { h: 'Tower', w: 17, right: true }, { h: 'Height', w: 24, right: true }], T2, { rh: 3.5, size: 2 })); y += (T2.length + 1) * 3.5 + 5;
    if (list.length > maxT) { g.push(text(rx, y, `and ${list.length - maxT} farther machines`, { size: 1.9 })); y += 3.4; }
    for (const ln of ['Rotor: share of the swept disc in view, turned to face the viewer (the most', 'that can show). Height: the angle the visible part stands in the view.', 'Vegetation is the canopy height model, taken as solid. Earth curvature and', 'refraction (k = 0.13) are allowed for.' + (o.photo ? ' The photomontage sets the machines in the' : ' Not a photomontage.')].concat(o.photo ? ['photograph in position, at size, lit from where the sun stood, and behind', 'the terrain and whatever stands against the sky in the photograph.'] : [])) { g.push(text(rx, y, ln, { size: 1.85, fill: '#445' })); y += 3; }
    if ((o.image || o.photo) && 262 - (y + 3) > 55) g.push(loc({ x: rx, y: y + 3, w: 138, h: 262 - (y + 3) }));
    return [{ no: o.no || 'V-' + String(vp.id).replace(/\D/g, '').padStart(2, '0'), title: [`VIEWPOINT ${vp.id} · ${vp.name}`, `Looking ${String(Math.round(vp.bearing)).padStart(3, '0')}°, field of view ${f1(vp.hfov)}°: ${s.visible} of ${s.of} turbines in view`], scale: 'True perspective', body: g.join('') }];
  }

  /* ------------------------------------------------------------------------------------------------ sheets */
  /** One sheet as an SVG document. i, N: its place in the set. */
  function svg(sheet, ctx, i, N) {
    const d = ctx.dem, m = SHEET.m, W = SHEET.w, H = SHEET.h, ty = H - m - SHEET.tb, th = SHEET.tb, cells = [[m, 92], [m + 92, 148], [m + 240, 56], [m + 296, 44], [m + 340, W - 2 * m - 340]], date = ctx.date || new Date().toISOString().slice(0, 10);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" font-family="${FONT}" fill="#111"><rect width="${W}" height="${H}" fill="#fff"/>${sheet.body}`;
    s += `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="#111" stroke-width="0.5"/><rect x="${m}" y="${ty}" width="${W - 2 * m}" height="${th}" fill="#fff" stroke="#111" stroke-width="0.35"/>`;
    for (const c of cells.slice(1)) s += line(c[0], ty, c[0], ty + th, { w: 0.25 });
    const lab = (c, t2) => text(cells[c][0] + 2, ty + 3.4, t2, { size: 1.7, fill: '#556' });
    s += lab(0, 'PROJECT') + text(cells[0][0] + 2, ty + 9, d.name, { size: 3.3, bold: true }) + text(cells[0][0] + 2, ty + 13.4, (ctx.turbines || []).length + ' × ' + ctx.machine.name.replace('Generic ', ''), { size: 2.1 }) + text(cells[0][0] + 2, ty + 17.2, (d.source || 'Generated terrain').slice(0, 62), { size: 1.8, fill: '#556' });
    s += lab(1, 'DRAWING') + text(cells[1][0] + 2, ty + 9, sheet.title[0], { size: 3.5, bold: true }) + text(cells[1][0] + 2, ty + 13.4, sheet.title[1] || '', { size: 2.2 }) + text(cells[1][0] + 2, ty + 17.2, sheet.note || '', { size: 1.8, fill: '#556' });
    s += lab(2, 'SCALE (A3)') + text(cells[2][0] + 2, ty + 9, sheet.scale || '', { size: 2.8, bold: true }) + text(cells[2][0] + 2, ty + 13.4, 'Date ' + date, { size: 2.1 }) + text(cells[2][0] + 2, ty + 17.2, 'OZONE Wind Farm Simulator ' + (ctx.version || ''), { size: 1.8, fill: '#556' });
    s += lab(3, 'DRAWING No.') + text(cells[3][0] + 2, ty + 10, sheet.no, { size: 4.2, bold: true }) + text(cells[3][0] + 2, ty + 16.6, i != null ? `Sheet ${i + 1} of ${N}` : '', { size: 2.2 });
    s += lab(4, 'STATUS') + text(cells[4][0] + 2, ty + 9, 'PRELIMINARY', { size: 3.3, bold: true, fill: INK.cut }) + text(cells[4][0] + 2, ty + 13.2, 'Not for construction', { size: 2.1 }) + text(cells[4][0] + 2, ty + 17.2, 'For comparing layouts', { size: 1.8, fill: '#556' });
    return s + '</svg>';
  }
  /** Every sheet on one page, to print (A3 landscape) or save as a PDF. */
  function document(sheets, ctx, title) {
    const N = sheets.length;
    return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(title || 'Drawings')} · ${esc(ctx.dem.name)}</title><style>@page{size:A3 landscape;margin:0}html,body{margin:0;background:#5b6468;font:13px ${FONT}}.bar{position:sticky;top:0;background:#14262b;color:#e9f2ed;padding:9px 14px;display:flex;gap:14px;align-items:center;z-index:2}.bar button{font:inherit;padding:6px 12px;cursor:pointer}.bar a{color:#c9ee9d}.sheet{width:420mm;height:297mm;max-width:calc(100vw - 24px);max-height:calc((100vw - 24px) * 0.7071);background:#fff;margin:12px auto;box-shadow:0 4px 24px #0006;break-after:page;page-break-after:always}.sheet svg{width:100%;height:100%;display:block}@media print{html,body{background:none}.bar{display:none}.sheet{margin:0;box-shadow:none;max-width:none;max-height:none}}</style>
<div class="bar"><b>${esc(title || 'Drawings')}</b><span>${N} sheet${N === 1 ? '' : 's'}: ${esc(sheets.map((s) => s.no).join(' · ').slice(0, 220))}</span><button onclick="print()">Print, or save as PDF (A3 landscape)</button></div>
${sheets.map((s, i) => `<div class="sheet" id="${esc(s.no)}">${svg(s, ctx, i, N)}</div>`).join('\n')}</html>`;
  }
  /** The whole set, in order. o: { general, series, profiles, quantities, views (true), scale, profileScale, images: { [viewpoint id]: data URL }, windFrom } */
  function set(ctx, o) {
    o = o || {}; const out = [], on = (k) => o[k] !== false, T0 = on('series') && ctx.civil ? tiles(ctx, o.scale || 5000, SERIES_BOX) : [];
    if (on('general')) out.push(...general(ctx, { tiles: T0 })); if (on('series') && ctx.civil) out.push(...planSeries(ctx, { scale: o.scale })); if (on('profiles')) out.push(...planProfile(ctx, { scale: o.profileScale, roads: o.roads })); if (on('quantities')) out.push(...quantities(ctx));
    if (on('views')) for (const v of ctx.views || []) { const A = (ctx.viewResults || {})[v.id] || View.analyse(ctx.dem, ctx.turbines || [], ctx.machine, v); out.push(...viewFigure(ctx, v, A, { image: o.images && o.images[v.id], photo: o.photos && o.photos[v.id], mask: o.masks && o.masks[v.id], windFrom: o.windFrom })); }
    return out;
  }

  return { SHEET, transform, plan, tiles, lengths, general, planSeries, planProfile, quantities, wireline, wirelineSVG, viewFigure, svg, document, set, station: sta };
});
