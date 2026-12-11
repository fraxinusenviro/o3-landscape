/* OZONE Terrain & Vegetation Engine — LAYOUT SHEETS, as data and as SVG (HRDEMSheet). Pure: no DOM, no canvas, no storage.
 * layout-studio.js renders the pictures a sheet holds and edits it; this module says what a sheet IS and draws it.
 *
 * The rules are GPS2026felt's Map Sheets (docs/MAP_LAYOUT_REBUILD.md), restated for an engine whose ground is a local
 * square in metres rather than a Web Mercator map:
 *
 *   ONE DESCRIPTION, IN MILLIMETRES   A sheet is a page, a title block and FRAMES, every box in mm from the page's top-left.
 *                                     A template is a function of the page, so the same template lays out on Letter and A1.
 *   SCALE IS AN INPUT                 A plan frame holds 1:N (or "fit", resolved to a scale a person writes). The scale bar,
 *                                     the title block's scale and the grid ticks are derived from that N and nowhere else.
 *                                     The ground is in metres on a plane, so 1:N is exact — there is no projection to solve.
 *   ONE BUILDER                       buildSvg() returns one SVG string in mm. The editor's preview shows it, the PDF replays
 *                                     it as vectors, SVG export writes it, PNG rasterises it. Pictures (a plan frame's map,
 *                                     a 3D capture) arrive as hrefs; lines, type, profiles, sections and tables are vector.
 *   NOTHING TYPED THAT CAN BE READ    The scale, the vertical datum, the stationing, the quantities and the date come from
 *                                     the project; the sheet stores only what a person decides.
 *
 *   SECTIONS AS WIDE AS THE WORK     A sections frame draws every section to one half width (span 'fixed') or each as wide
 *                                     as the design changes the ground at its station, with a margin (span 'design': a berm
 *                                     across a valley is wide where it is tall). All sections of a frame share one scale.
 *
 *   ONE KEY                           Existing ground, design, cut, fill and water level are drawn in the colours of KEY
 *                                     wherever they appear (profile, sections, legend); the sections frame carries its key.
 *
 * FRAMES   plan · profile · sections · scene (a 3D capture) · table · legend · text
 *
 * UMD: window.HRDEMSheet / require('./sheet.js').
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMSheet = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (Number.isFinite(+v) ? +v : d), f1 = (v) => (Math.round(v * 100) / 100).toString();
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------------------------------------------------------- pages, schemes (GPS2026felt's ids and colours) */
  const PAGES = { ANSI_A: ['Letter (8.5 × 11 in)', 215.9, 279.4], ANSI_B: ['Tabloid / ANSI B (11 × 17 in)', 279.4, 431.8], ANSI_C: ['ANSI C (17 × 22 in)', 431.8, 558.8], ANSI_D: ['ANSI D (22 × 34 in)', 558.8, 863.6], ARCH_D: ['ARCH D (24 × 36 in)', 609.6, 914.4],
    A4: ['A4 (210 × 297 mm)', 210, 297], A3: ['A3 (297 × 420 mm)', 297, 420], A2: ['A2 (420 × 594 mm)', 420, 594], A1: ['A1 (594 × 841 mm)', 594, 841] };
  const SCHEMES = { fraxinus: { head: '#2a5010', rule: '#c0d8a0', pale: '#f0f8e8', ink: '#1a2010', muted: '#5b6a4e' }, slate: { head: '#1e375a', rule: '#a0bedc', pale: '#ebf1fa', ink: '#14202e', muted: '#5a7896' },
    terracotta: { head: '#783012', rule: '#d2a287', pale: '#fcf2ea', ink: '#2a1a12', muted: '#a06446' }, grey: { head: '#333333', rule: '#bbbbbb', pale: '#f2f2f2', ink: '#111111', muted: '#666666' } };
  const TITLE_FONT = 'Oswald', BODY_FONT = 'Lato';
  function pageDims(page, orient) { const p = PAGES[page] || PAGES.ANSI_B, a = Math.min(p[1], p[2]), b = Math.max(p[1], p[2]); return orient === 'portrait' ? { w: a, h: b } : { w: b, h: a }; }
  const SCALES = [50, 100, 200, 250, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 4000, 5000, 7500, 10000, 15000, 20000, 25000, 50000];
  /** The largest written scale (smallest N) at which `extentM` metres fit in `frameMm` millimetres. */
  function fitScale(extentWm, extentHm, frameWmm, frameHmm) { const need = Math.max(extentWm * 1000 / frameWmm, extentHm * 1000 / frameHmm); return SCALES.find((s) => s >= need - 1e-9) || Math.ceil(need / 10000) * 10000; }
  const fmtSta = (s) => { const v = Math.round(s), k = Math.floor(Math.abs(v) / 1000), m = Math.abs(v) % 1000; return (v < 0 ? '-' : '') + k + '+' + String(m).padStart(3, '0'); };
  /** A round step that gives about `target` divisions of `range`. */
  function niceStep(range, target) { const raw = range / Math.max(1, target), p = 10 ** Math.floor(Math.log10(raw || 1)), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }

  /* ---------------------------------------------------------------- the sheet */
  const DISCLAIMER = 'Conceptual design drawn from LiDAR terrain (NRCan HRDEM) on a regular grid. Volumes are by the prism method with no bulking or compaction. Not for construction: local design standards, survey and engineering review govern.';
  const FRAME_DEFAULTS = {
    plan: { scale: 0, cx: 0, cz: 0, rot: 0, focus: 'design', base: 'hill', contours: true, interval: 0, water: true, paint: false, data: true, designs: true, cutfill: false, grid: true, north: true, bar: true, labels: true, stations: true },
    profile: { ve: 0, band: true, s0: null, s1: null }, sections: { step: 20, half: 0, span: 'fixed', s0: null, s1: null }, scene: { caption: '' }, table: { kind: 'quantities' }, legend: {}, text: { title: 'NOTES', text: '' } };
  const FRAME_LABEL = { plan: 'Plan', profile: 'Profile', sections: 'Cross-sections', scene: '3D view', table: 'Table', legend: 'Legend', text: 'Notes' };
  function normFrame(f) { if (!f || !FRAME_DEFAULTS[f.type]) return null; return { ...FRAME_DEFAULTS[f.type], ...f, id: f.id || uid('fr'), x: num(f.x, 10), y: num(f.y, 10), w: Math.max(12, num(f.w, 100)), h: Math.max(10, num(f.h, 80)) }; }
  /** The page less its margin and its title block: where frames go. The title block is a strip down the right of a landscape page and along the foot of a portrait one. */
  function contentBox(sheet) { const d = pageDims(sheet.page, sheet.orient), m = sheet.margin, tb = titleBox(sheet); return sheet.orient === 'portrait' ? { x: m, y: m, w: d.w - 2 * m, h: tb.y - m - 3 } : { x: m, y: m, w: tb.x - m - 3, h: d.h - 2 * m }; }
  function titleBox(sheet) { const d = pageDims(sheet.page, sheet.orient), m = sheet.margin, k = clamp(Math.min(d.w, d.h) / 279.4, 0.8, 2.2); return sheet.orient === 'portrait' ? { x: m, y: d.h - m - 38 * k, w: d.w - 2 * m, h: 38 * k, k, across: true } : { x: d.w - m - 62 * k, y: m, w: 62 * k, h: d.h - 2 * m, k, across: false }; }
  const TEMPLATES = {
    'plan-profile': ['Plan and profile', 'A road, a watercourse or any line: the plan above, the profile with its station band below', (C) => [{ type: 'plan', x: C.x, y: C.y, w: C.w, h: C.h * 0.54, focus: 'design', strip: true }, { type: 'profile', x: C.x, y: C.y + C.h * 0.56, w: C.w, h: C.h * 0.44 }]],
    grading: ['Grading plan', 'The design surface with cut and fill, the quantities and a legend', (C) => [{ type: 'plan', x: C.x, y: C.y, w: C.w * 0.7, h: C.h, focus: 'square', cutfill: true }, { type: 'table', kind: 'quantities', x: C.x + C.w * 0.72, y: C.y, w: C.w * 0.28, h: C.h * 0.46 }, { type: 'legend', x: C.x + C.w * 0.72, y: C.y + C.h * 0.48, w: C.w * 0.28, h: C.h * 0.24 }, { type: 'text', x: C.x + C.w * 0.72, y: C.y + C.h * 0.74, w: C.w * 0.28, h: C.h * 0.26 }]],
    sections: ['Cross-sections', 'Sections across a line at a regular interval, with a key plan', (C) => [{ type: 'sections', x: C.x, y: C.y, w: C.w * 0.74, h: C.h }, { type: 'plan', x: C.x + C.w * 0.76, y: C.y, w: C.w * 0.24, h: C.h * 0.4, focus: 'design', contours: false, grid: false, labels: false }, { type: 'table', kind: 'quantities', x: C.x + C.w * 0.76, y: C.y + C.h * 0.42, w: C.w * 0.24, h: C.h * 0.58 }]],
    rendering: ['3D rendering', 'A capture of the 3D view with a key plan and notes', (C) => [{ type: 'scene', x: C.x, y: C.y, w: C.w, h: C.h * 0.72 }, { type: 'plan', x: C.x, y: C.y + C.h * 0.74, w: C.w * 0.32, h: C.h * 0.26, focus: 'square', grid: false, labels: false }, { type: 'text', x: C.x + C.w * 0.34, y: C.y + C.h * 0.74, w: C.w * 0.66, h: C.h * 0.26 }]],
    site: ['Site plan', 'The whole square with its data layers and a legend', (C) => [{ type: 'plan', x: C.x, y: C.y, w: C.w * 0.78, h: C.h, focus: 'square', base: 'imagery' }, { type: 'legend', x: C.x + C.w * 0.8, y: C.y, w: C.w * 0.2, h: C.h * 0.5 }, { type: 'text', x: C.x + C.w * 0.8, y: C.y + C.h * 0.52, w: C.w * 0.2, h: C.h * 0.48 }]],
    blank: ['Blank', 'The title block alone: add frames', () => []],
  };
  function create(template, o = {}) {
    const t = TEMPLATES[template] ? template : 'plan-profile', s = normalize({ id: uid('sh'), name: o.name || TEMPLATES[t][0], template: t, page: o.page || 'ANSI_B', orient: o.orient || 'landscape', title: o.title || TEMPLATES[t][0].toUpperCase(), design: o.design ?? null, frames: [] });
    s.frames = TEMPLATES[t][2](contentBox(s)).map(normFrame); return s;
  }
  function normalize(s) {
    s = s && typeof s === 'object' ? s : {};
    const o = { ...s, id: s.id || uid('sh'), name: String(s.name || 'Sheet').slice(0, 80), template: TEMPLATES[s.template] ? s.template : 'blank', page: PAGES[s.page] ? s.page : 'ANSI_B', orient: s.orient === 'portrait' ? 'portrait' : 'landscape', scheme: SCHEMES[s.scheme] ? s.scheme : 'fraxinus', margin: clamp(num(s.margin, 8), 4, 25),
      title: String(s.title ?? ''), subtitle: String(s.subtitle ?? ''), number: String(s.number ?? '1'), of: String(s.of ?? '1'), revision: String(s.revision ?? ''), drawn: String(s.drawn ?? ''), checked: String(s.checked ?? ''), date: String(s.date ?? ''), disclaimer: s.disclaimer == null ? DISCLAIMER : String(s.disclaimer), design: s.design ?? null, updated: num(s.updated, Date.now()) };
    o.frames = (Array.isArray(s.frames) ? s.frames : []).map(normFrame).filter(Boolean); return o;
  }
  /** Lay the template out again for a changed page: frames keep their kind and settings and take the new boxes, in order. */
  function relayout(sheet, was) { const A = contentBox(was), B = contentBox(sheet); for (const f of sheet.frames) { f.x = B.x + (f.x - A.x) / A.w * B.w; f.y = B.y + (f.y - A.y) / A.h * B.h; f.w = f.w / A.w * B.w; f.h = f.h / A.h * B.h; } return sheet; }
  const describe = (s) => `${TEMPLATES[s.template] ? TEMPLATES[s.template][0] : 'Sheet'} · ${(PAGES[s.page] || PAGES.ANSI_B)[0].split(' (')[0]}`;

  /* ---------------------------------------------------------------- strips along a line (after GPS2026felt's strip atlas) */
  /** Cumulative chainage of a polyline. */
  function chain(line) { const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); return s; }
  function pointAt(line, s, at) { let i = 1; while (i < s.length - 1 && s[i] < at) i++; const t = clamp((at - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; }
  /** The pages a line needs at a scale: each frame turned to run along its stretch, so the line reads left to right.
   *  frame w × h in mm; `along` is the share of the frame's width the line may use. A stretch that bends out of the frame is
   *  shortened until it fits; a line too crooked to fit even 20 % of a frame is reported, never clipped quietly. */
  function stripPlan(line, wMm, hMm, scale, along = 0.9, across = 0.8) {
    const s = chain(line), L = s[s.length - 1], maxLen = wMm * scale / 1000 * along, half = hMm * scale / 1000 * across / 2, out = [], warn = [];
    if (!(L > 0)) return { pages: [], warn: ['The line has no length'] };
    const fits = (a, b) => { const p = pointAt(line, s, a), q = pointAt(line, s, b), dx = q[0] - p[0], dz = q[1] - p[1], d = Math.hypot(dx, dz) || 1; if (d > maxLen + 1e-6) return false; for (let t = a; t <= b + 1e-9; t += Math.max(1, (b - a) / 40)) { const r = pointAt(line, s, Math.min(t, b)); if (Math.abs((r[0] - p[0]) * -dz / d + (r[1] - p[1]) * dx / d) > half) return false; } return true; };
    for (let a = 0; a < L - 1e-6;) {
      let b = Math.min(L, a + maxLen); if (!fits(a, b)) { let lo = a + maxLen * 0.2, hi = b; if (!fits(a, lo)) { warn.push(`Near ${fmtSta(a)} the line bends too sharply for this frame at 1:${scale}: use a smaller scale or a taller frame`); b = lo; } else { for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (fits(a, m)) lo = m; else hi = m; } b = lo; } }
      const p = pointAt(line, s, a), q = pointAt(line, s, b); out.push({ s0: a, s1: b, cx: (p[0] + q[0]) / 2, cz: (p[1] + q[1]) / 2, rot: Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI }); a = b; if (out.length > 200) { warn.push('More than 200 sheets: use a smaller scale'); break; }
    }
    return { pages: out, warn };
  }

  /* ---------------------------------------------------------------- SVG pieces (all in mm) */
  const approx = (t, size, font, bold) => String(t).length * size * (font === 'title' ? 0.43 : 0.5) * (bold ? 1.06 : 1);
  function make(ctx) {
    const sc = SCHEMES[ctx.scheme] || SCHEMES.fraxinus, measure = ctx.measure || approx, out = [];
    const T = (x, y, t, o = {}) => { const size = o.size || 2.6, fam = o.title ? TITLE_FONT : BODY_FONT; out.push(`<text x="${f1(x)}" y="${f1(y)}" font-family="${fam}" font-size="${f1(size)}"${o.bold ? ' font-weight="bold"' : ''} fill="${o.fill || sc.ink}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.rot ? ` transform="rotate(${f1(o.rot)} ${f1(x)} ${f1(y)})"` : ''}>${esc(t)}</text>`); };
    const fit = (t, size, w, o = {}) => { t = String(t == null ? '' : t); if (measure(t, size, o.title ? 'title' : 'body', !!o.bold) <= w) return t; while (t.length > 1 && measure(t + '…', size, o.title ? 'title' : 'body', !!o.bold) > w) t = t.slice(0, -1); return t + '…'; };
    const wrap = (t, size, w, o = {}) => { const lines = []; for (const para of String(t || '').split(/\n/)) { let cur = ''; for (const word of para.split(/\s+/)) { const tryl = cur ? cur + ' ' + word : word; if (cur && measure(tryl, size, o.title ? 'title' : 'body', !!o.bold) > w) { lines.push(cur); cur = word; } else cur = tryl; } lines.push(cur); } return lines; };
    const R = (x, y, w, h, o = {}) => out.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${o.fill || 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${f1(o.sw || 0.25)}"` : ''}${o.op != null ? ` fill-opacity="${o.op}"` : ''}/>`);
    const Ln = (x1, y1, x2, y2, o = {}) => out.push(`<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${o.stroke || sc.ink}" stroke-width="${f1(o.sw || 0.2)}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`);
    const Pa = (pts, o = {}) => { if (pts.length < 2) return; out.push(`<path d="M${pts.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}${o.close ? 'Z' : ''}" fill="${o.fill || 'none'}"${o.op != null ? ` fill-opacity="${o.op}"` : ''} stroke="${o.stroke || 'none'}" stroke-width="${f1(o.sw || 0.25)}" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`); };
    const head = (b, label) => { R(b.x, b.y, b.w, 5, { fill: sc.head }); T(b.x + 1.6, b.y + 3.7, fit(label.toUpperCase(), 2.9, b.w - 3, { title: true }), { size: 2.9, title: true, fill: '#ffffff' }); return { x: b.x, y: b.y + 5, w: b.w, h: b.h - 5 }; };
    return { sc, out, T, fit, wrap, R, Ln, Pa, head, raw: (s) => out.push(s), measure };
  }

  /** A scale bar for 1:N, at most maxMm long: alternating blocks, labelled in metres or kilometres. */
  function scaleBar(d, x, y, N, maxMm) {
    const mPerMm = N / 1000, step = niceStep(maxMm * mPerMm, 4), n = Math.max(1, Math.min(5, Math.floor(maxMm * mPerMm / step))), w = step / mPerMm, km = step * n >= 2000;
    for (let i = 0; i < n; i++) d.R(x + i * w, y, w, 1.3, { fill: i % 2 ? '#ffffff' : d.sc.ink, stroke: d.sc.ink, sw: 0.15 });
    for (let i = 0; i <= n; i++) d.T(x + i * w, y + 4, km ? f1(i * step / 1000) : String(Math.round(i * step * 100) / 100), { size: 2, anchor: 'middle' });
    d.T(x + n * w + 2.5, y + 4, km ? 'km' : 'm', { size: 2 }); d.T(x, y - 1.2, '1:' + N.toLocaleString('en-CA'), { size: 2.2, bold: true }); return n * w;
  }
  function northArrow(d, cx, cy, size, rot) { const r = size / 2; d.raw(`<g transform="translate(${f1(cx)} ${f1(cy)}) rotate(${f1(-rot)})"><circle r="${f1(r * 1.25)}" fill="#ffffff" fill-opacity="0.85" stroke="${d.sc.ink}" stroke-width="0.2"/><path d="M0 ${f1(-r)}L${f1(r * 0.42)} ${f1(r * 0.7)}L0 ${f1(r * 0.36)}L${f1(-r * 0.42)} ${f1(r * 0.7)}Z" fill="${d.sc.ink}"/><text y="${f1(-r * 1.4)}" font-family="${TITLE_FONT}" font-size="${f1(size * 0.42)}" font-weight="bold" text-anchor="middle" fill="${d.sc.ink}">N</text></g>`); }

  /** Where round coordinates cross a plan frame's edges. `coord(x, z)` gives [easting, northing] of a ground point; the frame
   *  is described by `view` { cx, cz, rot, mPerMm }. Returns ticks { edge, at (mm along the edge), value, axis }. */
  function edgeTicks(frame, view, coord, interval) {
    const ticks = [], c = Math.cos(view.rot * Math.PI / 180), s = Math.sin(view.rot * Math.PI / 180), ground = (u, v) => { const a = (u - frame.w / 2) * view.mPerMm, b = (v - frame.h / 2) * view.mPerMm; return [view.cx + a * c - b * s, view.cz + a * s + b * c]; };
    const edges = [['top', (t) => [t, 0], frame.w], ['bottom', (t) => [t, frame.h], frame.w], ['left', (t) => [0, t], frame.h], ['right', (t) => [frame.w, t], frame.h]], N = 80;
    for (const [edge, at, len] of edges) { let prev = null; for (let i = 0; i <= N; i++) { const t = len * i / N, g = ground(...at(t)), en = coord(g[0], g[1]); if (prev) for (const axis of [0, 1]) { const a = prev.en[axis], b = en[axis], lo = Math.min(a, b), hi = Math.max(a, b); for (let v = Math.ceil(lo / interval) * interval; v < hi; v += interval) { if (v === lo) continue; ticks.push({ edge, at: prev.t + (t - prev.t) * (v - a) / (b - a), value: v, axis }); } } prev = { t, en }; } }
    // An edge is labelled by the axis that crosses it most often (eastings along the top of a north-up frame).
    const keep = []; for (const [edge] of edges) { const es = ticks.filter((k) => k.edge === edge), n0 = es.filter((k) => k.axis === 0).length, ax = n0 >= es.length - n0 ? 0 : 1; keep.push(...es.filter((k) => k.axis === ax)); } return keep;
  }
  /* What a profile and a section draw, in one place: the legend, the profile's key and the sections' key all read it. */
  const KEY = { ground: { label: 'Existing ground', color: '#7a5a34', dash: true, width: 0.3 }, design: { label: 'Design surface', color: null, width: 0.5 }, cut: { label: 'Cut', fill: '#d9663a', color: '#a8431c' }, fill: { label: 'Fill', fill: '#3a7fd9', color: '#1f5aa8' }, water: { label: 'Water level', color: '#1b78c2', fill: '#8ecbf0', width: 0.35 } };
  /** The key of a profile or a section as legend items: `water` adds the water level. */
  function terrainKey(ink, water) { const it = [{ label: KEY.ground.label, kind: 'line', color: KEY.ground.color, width: KEY.ground.width, dash: true }, { label: KEY.design.label, kind: 'line', color: ink || '#1a2010', width: KEY.design.width }, { label: KEY.cut.label, kind: 'fill', fill: KEY.cut.fill, color: KEY.cut.color, op: 0.3 }, { label: KEY.fill.label, kind: 'fill', fill: KEY.fill.fill, color: KEY.fill.color, op: 0.3 }]; if (water) it.push({ label: KEY.water.label, kind: 'water', color: KEY.water.color, fill: KEY.water.fill }); return it; }
  const hit = (a, b, pad) => a.x - a.w / 2 - pad < b.x + b.w / 2 && a.x + a.w / 2 + pad > b.x - b.w / 2 && a.y - a.h / 2 - pad < b.y + b.h / 2 && a.y + a.h / 2 + pad > b.y - b.h / 2;
  /** Which stations of a line are labelled on a plan, and where. `stations` are the line's ticks in the frame's millimetres:
   *  { s (chainage, m), x, y, nx, ny (the unit direction the label stands off the line) }. Labels are thinned to ONE regular
   *  interval — the smallest round multiple of the tick spacing at which neighbours do not touch — so the labelled stations
   *  read 0+000, 0+050, 0+100 … and never an uneven pick. A label that would leave the frame or cover one of the `avoid`
   *  boxes ({ x, y, w, h } by centre: the north arrow, the scale bar) is left out, as is one that still meets another (the
   *  two ends of a closed outline). Returns [{ s, text, x, y, w, h }] with x, y the label's centre. */
  function stationLabels(stations, o = {}) {
    const size = o.size || 1.9, measure = o.measure || approx, pad = o.pad == null ? 0.7 : o.pad, off = o.off == null ? 1.6 : o.off, W = o.w, H = o.h, avoid = o.avoid || [];
    const all = (stations || []).filter((q) => [q.s, q.x, q.y].every(Number.isFinite)).sort((a, b) => a.s - b.s).map((q) => { const text = fmtSta(q.s), w = measure(text, size, 'body', true) + 1, h = size * 1.3, nx = Number.isFinite(q.nx) ? q.nx : 0, ny = Number.isFinite(q.ny) ? q.ny : -1, r = off + (w / 2) * Math.abs(nx) + (h / 2) * Math.abs(ny); return { s: q.s, text, x: q.x + nx * r, y: q.y + ny * r, w, h }; });
    if (!all.length) return [];
    const inside = (b) => W == null || (b.x - b.w / 2 >= 0.5 && b.y - b.h / 2 >= 0.5 && b.x + b.w / 2 <= W - 0.5 && b.y + b.h / 2 <= H - 0.5), free = (b) => inside(b) && !avoid.some((a) => hit(b, a, pad));
    let step = Infinity; for (let i = 1; i < all.length; i++) { const dv = all[i].s - all[i - 1].s; if (dv > 1e-6 && dv < step) step = dv; } if (!Number.isFinite(step)) return all.filter(free);
    const span = all[all.length - 1].s - all[0].s, on = (s, I) => { const r = s / I; return Math.abs(r - Math.round(r)) < 1e-6; }, cands = [];
    for (let p = 10 ** Math.floor(Math.log10(step)); p <= span * 10; p *= 10) for (const m of [1, 2, 2.5, 5]) { const I = m * p; if (I >= step - 1e-9 && I <= span + 1e-9 && on(I, step)) cands.push(I); }
    if (!cands.length || Math.abs(cands[0] - step) > 1e-9) cands.unshift(step); cands.push(Infinity); // Infinity: the first station alone
    for (const I of cands) { const pick = (I === Infinity ? all.slice(0, 1) : all.filter((q) => on(q.s, I))).filter(free), kept = []; let clash = 0;
      for (const b of pick) { if (kept.some((k) => hit(b, k, pad))) clash++; else kept.push(b); }
      if (clash <= Math.max(1, Math.floor(pick.length * 0.08)) || I === Infinity) return kept; }
    return [];
  }
  function planFrame(d, f, c) {
    const P = c.plans && c.plans[f.id]; d.R(f.x, f.y, f.w, f.h, { fill: '#f4f5f2' });
    if (P && P.href) d.raw(`<image x="${f1(f.x)}" y="${f1(f.y)}" width="${f1(f.w)}" height="${f1(f.h)}" preserveAspectRatio="none" href="${P.href}"/>`); else d.T(f.x + f.w / 2, f.y + f.h / 2, P && P.note ? P.note : 'Plan', { size: 3, anchor: 'middle', fill: d.sc.muted });
    if (!P) { d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.35 }); return; }
    if (f.grid && P.ticks) for (const k of P.ticks) { const lab = Math.round(k.value).toLocaleString('en-CA') + (k.axis ? ' N' : ' E');
      if (k.edge === 'top') { d.Ln(f.x + k.at, f.y, f.x + k.at, f.y + 1.6, { sw: 0.25 }); d.T(f.x + k.at + 0.6, f.y + 3.4, lab, { size: 1.7 }); } else if (k.edge === 'bottom') d.Ln(f.x + k.at, f.y + f.h - 1.6, f.x + k.at, f.y + f.h, { sw: 0.25 });
      else if (k.edge === 'left') { d.Ln(f.x, f.y + k.at, f.x + 1.6, f.y + k.at, { sw: 0.25 }); d.T(f.x + 2.6, f.y + k.at - 0.6, lab, { size: 1.7, rot: -90 }); } else d.Ln(f.x + f.w - 1.6, f.y + k.at, f.x + f.w, f.y + k.at, { sw: 0.25 }); }
    if (f.stations !== false && P.stations && P.stations.length) { const bw = Math.min(60, f.w * 0.3), ns = Math.min(8, f.h * 0.12), avoid = [];
      if (f.bar && P.scale) avoid.push({ x: 2 + (bw + 14) / 2, y: f.h - 10.5 + 4.25, w: bw + 14, h: 8.5 }); if (f.north) avoid.push({ x: f.w - 8, y: 10 - ns * 0.2, w: ns * 1.3, h: ns * 1.7 }); if (P.label) avoid.push({ x: (d.measure(P.label, 2.3, 'body', true) + 5) / 2, y: 2.3, w: d.measure(P.label, 2.3, 'body', true) + 5, h: 4.6 });
      for (const q of stationLabels(P.stations, { w: f.w, h: f.h, measure: d.measure, avoid })) { d.R(f.x + q.x - q.w / 2, f.y + q.y - q.h / 2, q.w, q.h, { fill: '#ffffff', op: 0.82 }); d.T(f.x + q.x, f.y + q.y + 0.68, q.text, { size: 1.9, bold: true, anchor: 'middle', fill: '#8a1c16' }); } }
    d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.35 });
    if (f.bar && P.scale) { const bw = Math.min(60, f.w * 0.3); d.R(f.x + 2, f.y + f.h - 10.5, bw + 14, 8.5, { fill: '#ffffff', op: 0.85 }); scaleBar(d, f.x + 4, f.y + f.h - 6.6, P.scale, bw); }
    if (f.north) northArrow(d, f.x + f.w - 8, f.y + 10, Math.min(8, f.h * 0.12), P.rot || 0);
    if (P.label) { d.R(f.x, f.y, Math.min(f.w, d.measure(P.label, 2.3, 'body', true) + 5), 4.6, { fill: '#ffffff', op: 0.85 }); d.T(f.x + 2, f.y + 3.3, P.label, { size: 2.3, bold: true }); }
  }
  /* A key in one row: the same swatches the legend frame draws. */
  const KEY_SIZE = 2;
  function swatch(d, x, y, it) { // y: the swatch's middle; 6 mm wide
    if (it.kind === 'fill') d.R(x, y - 1.4, 6, 2.8, { fill: it.fill || it.color, op: it.op == null ? 0.6 : it.op, stroke: it.color || d.sc.ink, sw: 0.25 });
    else if (it.kind === 'water') { d.R(x, y - 0.3, 6, 1.7, { fill: it.fill, op: 0.55 }); d.Ln(x, y - 0.3, x + 6, y - 0.3, { stroke: it.color, sw: KEY.water.width }); }
    else if (it.kind === 'point') d.raw(`<circle cx="${f1(x + 3)}" cy="${f1(y)}" r="1.1" fill="${it.color}" stroke="${d.sc.ink}" stroke-width="0.15"/>`);
    else if (it.kind === 'ramp') (it.colors || []).forEach((col, j, a) => d.R(x + j * 6 / a.length, y - 1.4, 6 / a.length + 0.05, 2.8, { fill: col }));
    else d.Ln(x, y, x + 6, y, { stroke: it.color, sw: it.width || 0.5, dash: it.dash ? '1.4 0.8' : null });
  }
  const keyWidth = (d, items) => items.reduce((a, it) => a + 10 + d.measure(it.label, KEY_SIZE, 'body', false), 0);
  function keyRow(d, x, y, items) { for (const it of items) { swatch(d, x, y, it); d.T(x + 7, y + 0.7, it.label, { size: KEY_SIZE }); x += 10 + d.measure(it.label, KEY_SIZE, 'body', false); } }
  /** The stretches of a section that stand under water. pts: [{ o, design, water }] in order of offset, `water` the level
   *  where water stands and not a number elsewhere. Each run is { level, pts, o0, o1 }: o0 and o1 are where the level meets
   *  the design surface beside the run (the shoreline), or the run's own ends where the section stops in the water. */
  function waterRuns(pts) {
    const out = [], wetAt = (p) => p && Number.isFinite(p.water) && Number.isFinite(p.design) && p.design < p.water;
    for (let i = 0; i < pts.length; i++) { if (!wetAt(pts[i])) continue; let j = i; while (j + 1 < pts.length && wetAt(pts[j + 1])) j++;
      const run = pts.slice(i, j + 1), L = run.reduce((a, p) => a + p.water, 0) / run.length, shore = (a, b) => (b && Number.isFinite(b.design) && b.design > a.design ? a.o + (b.o - a.o) * clamp((L - a.design) / (b.design - a.design), 0, 1) : a.o);
      out.push({ level: L, pts: run, o0: shore(pts[i], pts[i - 1]), o1: shore(pts[j], pts[j + 1]) }); i = j; }
    return out;
  }
  /** The part of a section the design changes, with a margin of existing ground each side. pts: [{ o, ground, design, water }]
   *  in order of offset. Returns [o0, o1] in whole metres: the outermost offsets where the design leaves the ground by more
   *  than `tol` (or water stands), widened by `margin` metres or a share `pad` of the changed width, whichever is more, and
   *  never less than `min` each side of the centreline; kept within the points given. A section the design does not touch
   *  is `min` each side. */
  function designSpan(pts, o = {}) {
    const tol = o.tol == null ? 0.02 : o.tol, min = o.min == null ? 5 : o.min, margin = o.margin == null ? 3 : o.margin, pad = o.pad == null ? 0.12 : o.pad; let lo = Infinity, hi = -Infinity, pl = Infinity, ph = -Infinity;
    for (const p of pts || []) { if (!Number.isFinite(p.o)) continue; pl = Math.min(pl, p.o); ph = Math.max(ph, p.o); if ((Number.isFinite(p.ground) && Number.isFinite(p.design) && Math.abs(p.design - p.ground) > tol) || Number.isFinite(p.water)) { lo = Math.min(lo, p.o); hi = Math.max(hi, p.o); } }
    if (pl > ph) return [-min, min]; if (lo > hi) lo = hi = 0; const m = Math.max(margin, (hi - lo) * pad);
    return [Math.max(pl, Math.min(-min, Math.floor(lo - m + 1e-9))), Math.min(ph, Math.max(min, Math.ceil(hi + m - 1e-9)))];
  }
  /** A longitudinal profile. data: { name, rows: [{ s, ground, design, ...extra }], series?: [{ key, label, color, dash }], datum }.
   *  The vertical exaggeration is an input (frame.ve) or the round figure that fills the frame; both scales are written. */
  function profileFrame(d, f, c) {
    const D = c.profiles && c.profiles[f.id], b = d.head(f, D ? `Profile — ${D.name}` : 'Profile'); d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.3 });
    if (!D || !D.rows || D.rows.length < 2) { d.T(b.x + b.w / 2, b.y + b.h / 2, (D && D.note) || 'Choose a line design for this sheet', { size: 2.8, anchor: 'middle', fill: d.sc.muted }); return; }
    const rows = D.rows, s0 = f.s0 != null ? f.s0 : rows[0].s, s1 = f.s1 != null ? f.s1 : rows[rows.length - 1].s, vis = rows.filter((r) => r.s >= s0 - 1e-6 && r.s <= s1 + 1e-6); if (vis.length < 2) { d.T(b.x + b.w / 2, b.y + b.h / 2, 'No stations in this range', { size: 2.8, anchor: 'middle', fill: d.sc.muted }); return; }
    const series = D.series || [], keys = ['ground', 'design', ...series.map((q) => q.key)]; let lo = Infinity, hi = -Infinity; for (const r of vis) for (const k of keys) { const v = r[k]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    const bandH = f.band ? 15 : 0, ax = 13, g = { x: b.x + ax, y: b.y + 5, w: b.w - ax - 4, h: b.h - 5 - bandH - 6 }; if (g.w < 20 || g.h < 12) return;
    const hN = (s1 - s0) * 1000 / g.w, zStep = niceStep(Math.max(0.5, hi - lo), clamp(g.h / 9, 3, 9)); lo = Math.floor(lo / zStep) * zStep; hi = Math.ceil(hi / zStep) * zStep; if (hi - lo < zStep) hi = lo + zStep;
    // The whole line is always drawn: an exaggeration that would run the profile off the frame gives way to the largest that fits, and the caption states the one used.
    const fill = hN / ((hi - lo) * 1000 / g.h), fit = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 4, 5, 10, 20, 25, 50, 100].filter((v) => v <= fill + 1e-6).pop() || fill; let ve = f.ve > 0 && f.ve <= fill + 1e-6 ? f.ve : fit;
    const vN = hN / ve, zSpan = g.h * vN / 1000, zMid = (lo + hi) / 2, z0 = Math.min(lo, zMid - zSpan / 2), X = (s) => g.x + (s - s0) / (s1 - s0) * g.w, Y = (z) => g.y + g.h - (z - z0) * 1000 / vN;
    const sStep = niceStep(s1 - s0, clamp(g.w / 22, 3, 20)); d.raw(`<clipPath id="cp${f.id}"><rect x="${f1(g.x)}" y="${f1(g.y)}" width="${f1(g.w)}" height="${f1(g.h)}"/></clipPath>`);
    for (let z = Math.ceil(z0 / zStep) * zStep; Y(z) >= g.y - 1e-6; z += zStep) { if (Y(z) > g.y + g.h + 1e-6) continue; d.Ln(g.x, Y(z), g.x + g.w, Y(z), { stroke: d.sc.rule, sw: 0.12 }); d.T(g.x - 1.2, Y(z) + 0.8, (Math.round(z * 100) / 100).toFixed(zStep < 1 ? 1 : 0), { size: 2, anchor: 'end' }); }
    const stas = []; for (let s = Math.ceil(s0 / sStep - 1e-9) * sStep; s <= s1 + 1e-6; s += sStep) stas.push(s);
    for (const s of stas) d.Ln(X(s), g.y, X(s), g.y + g.h, { stroke: d.sc.rule, sw: 0.12 });
    const line = (k) => vis.filter((r) => Number.isFinite(r[k])).map((r) => [X(r.s), Y(r[k])]), gl = line('ground'), dl = line('design');
    d.raw(`<g clip-path="url(#cp${f.id})">`);
    // Cut (the design under the ground) warm, fill cool: the two lines closed against each other, station by station.
    for (let i = 1; i < vis.length; i++) { const a = vis[i - 1], q = vis[i]; if (![a.ground, a.design, q.ground, q.design].every(Number.isFinite)) continue; const cut = (a.design + q.design) / 2 < (a.ground + q.ground) / 2; d.Pa([[X(a.s), Y(a.ground)], [X(q.s), Y(q.ground)], [X(q.s), Y(q.design)], [X(a.s), Y(a.design)]], { close: true, fill: cut ? KEY.cut.fill : KEY.fill.fill, op: 0.28 }); }
    // a series may have gaps (a pond's water level only where it stands above the design): each unbroken run is its own line
    const runs = (k) => { const out = []; let cur = null; for (const r of vis) { if (Number.isFinite(r[k])) { if (!cur) out.push(cur = []); cur.push([X(r.s), Y(r[k])]); } else cur = null; } return out; };
    for (const q of series) for (const run of runs(q.key)) d.Pa(run, { stroke: q.color || '#2a7fbf', sw: 0.3, dash: q.dash ? '1.2 0.8' : null });
    d.Pa(gl, { stroke: KEY.ground.color, sw: 0.3, dash: '1.6 0.8' }); d.Pa(dl, { stroke: d.sc.ink, sw: 0.5 }); d.raw('</g>');
    d.R(g.x, g.y, g.w, g.h, { stroke: d.sc.ink, sw: 0.25 });
    d.T(b.x + 2.4, g.y + g.h / 2, `ELEVATION (m${D.datum ? ', ' + D.datum : ''})`, { size: 1.9, rot: -90, anchor: 'middle', fill: d.sc.muted });
    // the key, and both scales
    const items = [...terrainKey(d.sc.ink, false), ...series.map((q) => ({ label: q.label, kind: 'line', color: q.color || '#2a7fbf', width: 0.3, dash: q.dash }))], kw = keyWidth(d, items);
    if (kw <= g.w - 2) { d.R(g.x + 0.6, g.y + 0.8, kw + 1.4, 4.4, { fill: '#ffffff', op: 0.85 }); keyRow(d, g.x + 2, g.y + 3, items); }
    d.T(g.x + g.w, b.y + 3.6, `H 1:${Math.round(hN).toLocaleString('en-CA')}   V 1:${Math.round(vN).toLocaleString('en-CA')}   (vertical × ${f1(ve)})`, { size: 2, anchor: 'end', fill: d.sc.muted });
    // the station band: station, existing, design and the difference, under each station line
    const at = (s, k) => { let i = 1; while (i < vis.length - 1 && vis[i].s < s) i++; const a = vis[i - 1], q = vis[i], t = clamp((s - a.s) / (q.s - a.s || 1), 0, 1); return Number.isFinite(a[k]) && Number.isFinite(q[k]) ? a[k] + (q[k] - a[k]) * t : NaN; };
    const by = g.y + g.h; if (f.band) { const rowH = bandH / 4, labels = ['STATION', 'EXISTING', 'DESIGN', 'CUT (−) / FILL (+)']; for (let r = 0; r < 4; r++) { d.R(b.x, by + 1 + r * rowH, b.w, rowH, { fill: r % 2 ? '#ffffff' : d.sc.pale }); d.T(b.x + 0.8, by + 1 + r * rowH + rowH * 0.7, labels[r], { size: 1.55, bold: true, fill: d.sc.muted }); }
      const minGap = 9; let last = -Infinity; for (const s of stas) { const x = X(s); if (x - last < minGap || x < g.x + 4) continue; last = x; const gz = at(s, 'ground'), dz = at(s, 'design'), vals = [fmtSta(s), Number.isFinite(gz) ? gz.toFixed(2) : '', Number.isFinite(dz) ? dz.toFixed(2) : '', Number.isFinite(gz) && Number.isFinite(dz) ? (dz - gz >= 0 ? '+' : '') + (dz - gz).toFixed(2) : ''];
        vals.forEach((v, r) => d.T(x, by + 1 + r * rowH + rowH * 0.7, v, { size: 1.9, anchor: 'middle', bold: r === 0 })); } }
    else for (const s of stas) d.T(X(s), by + 3, fmtSta(s), { size: 1.9, anchor: 'middle' });
  }
  /** Cross-sections in a grid, all at one scale. data: { name, sections: [{ s, pts: [{ o, ground, design }] }] }. The
   *  sections need not be one width: each is drawn over its own offsets about its centreline, a narrow one says how far it
   *  reaches each side, and the caption says the widths follow the design. */
  function sectionsFrame(d, f, c) {
    const D = c.sections && c.sections[f.id], b = d.head(f, D ? `Cross-sections — ${D.name}` : 'Cross-sections'); d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.3 });
    const list = D && D.sections ? D.sections.filter((q) => q.pts && q.pts.length > 1) : []; if (!list.length) { d.T(b.x + b.w / 2, b.y + b.h / 2, (D && D.note) || 'Choose a line design for this sheet', { size: 2.8, anchor: 'middle', fill: d.sc.muted }); return; }
    let half = 0, span = 0; for (const q of list) { let lo = Infinity, hi = -Infinity; q.o0 = Infinity; q.o1 = -Infinity; for (const p of q.pts) { half = Math.max(half, Math.abs(p.o)); q.o0 = Math.min(q.o0, p.o); q.o1 = Math.max(q.o1, p.o); for (const v of [p.ground, p.design, p.water]) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } } q.lo = lo; q.hi = hi; span = Math.max(span, hi - lo); }
    const varied = list.some((q) => Math.abs(q.o0 - list[0].o0) > 0.5 || Math.abs(q.o1 - list[0].o1) > 0.5), reach = (v) => (Math.abs(v) >= 10 ? Math.round(Math.abs(v)).toString() : (Math.round(Math.abs(v) * 10) / 10).toString());
    // Choose the grid that gives the largest common scale.
    const wet = list.some((q) => q.pts.some((p) => Number.isFinite(p.water))), items = terrainKey(d.sc.ink, wet), keyH = 5.5; b.y += keyH; b.h -= keyH;
    d.R(b.x, b.y - keyH, b.w, keyH, { fill: d.sc.pale }); d.Ln(b.x, b.y, b.x + b.w, b.y, { stroke: d.sc.rule, sw: 0.2 }); keyRow(d, b.x + 2, b.y - keyH / 2, keyWidth(d, items) <= b.w - 3 ? items : items.slice(0, 2).concat(wet ? items.slice(-1) : []));
    let best = null; for (let cols = 1; cols <= Math.min(list.length, 8); cols++) { const rowsN = Math.ceil(list.length / cols), cw = b.w / cols, ch = (b.h - 2) / rowsN, w = cw - 12, h = ch - 9; if (w < 12 || h < 8) continue; const need = Math.max(2 * half * 1000 / w, (span || 1) * 1000 / h); if (!best || need < best.need) best = { cols, rowsN, cw, ch, need }; }
    if (!best) { d.T(b.x + b.w / 2, b.y + b.h / 2, 'Too many sections for this frame: raise the interval', { size: 2.8, anchor: 'middle', fill: d.sc.muted }); return; }
    const N = SCALES.find((q) => q >= best.need - 1e-9) || Math.ceil(best.need / 1000) * 1000, k = 1000 / N; // mm per metre, the same both ways: sections are drawn true to shape
    list.forEach((q, i) => { const cx = b.x + (i % best.cols + 0.5) * best.cw, cy = b.y + Math.floor(i / best.cols) * best.ch, base = cy + best.ch - 5, zr = (q.lo + q.hi) / 2, X = (o) => cx + o * k, Y = (z) => cy + 4 + (best.ch - 9) / 2 - (z - zr) * k;
      d.Ln(cx, cy + 4.5, cx, base - 0.5, { stroke: d.sc.rule, sw: 0.15, dash: '1 0.8' });
      const gl = q.pts.filter((p) => Number.isFinite(p.ground)).map((p) => [X(p.o), Y(p.ground)]), dl = q.pts.filter((p) => Number.isFinite(p.design)).map((p) => [X(p.o), Y(p.design)]);
      for (let j = 1; j < q.pts.length; j++) { const a = q.pts[j - 1], p = q.pts[j]; if (![a.ground, a.design, p.ground, p.design].every(Number.isFinite)) continue; const dv = (a.design + p.design - a.ground - p.ground) / 2; if (Math.abs(dv) < 0.01) continue; d.Pa([[X(a.o), Y(a.ground)], [X(p.o), Y(p.ground)], [X(p.o), Y(p.design)], [X(a.o), Y(a.design)]], { close: true, fill: dv < 0 ? KEY.cut.fill : KEY.fill.fill, op: 0.3 }); }
      // standing water: each unbroken run of points under water is closed against the design and topped with the level's line, carried out to where the level meets the ground
      for (const run of waterRuns(q.pts)) { const L = run.level, top = [[X(run.o0), Y(L)], [X(run.o1), Y(L)]]; d.Pa([top[0], ...run.pts.map((p) => [X(p.o), Y(p.design)]), top[1]], { close: true, fill: KEY.water.fill, op: 0.55 }); d.Pa(top, { stroke: KEY.water.color, sw: KEY.water.width }); }
      d.Pa(gl, { stroke: KEY.ground.color, sw: 0.25, dash: '1.4 0.7' }); d.Pa(dl, { stroke: d.sc.ink, sw: 0.4 });
      const zc = q.pts.reduce((m, p) => (Math.abs(p.o) < Math.abs(m.o) ? p : m), q.pts[0]); d.T(cx, cy + 3.4, fmtSta(q.s), { size: 2.2, bold: true, anchor: 'middle' }); if (Number.isFinite(zc.design)) d.T(cx, base + 2.6, d.fit(`CL ${zc.design.toFixed(2)} m` + (varied ? ` · ${reach(q.o0)} m L, ${reach(q.o1)} m R` : ''), 1.8, best.cw - 1), { size: 1.8, anchor: 'middle', fill: d.sc.muted });
      // a section narrower than the widest ends in a tick at each side, so its reach reads against the others
      if (varied) for (const o of [q.o0, q.o1]) { const p = q.pts.reduce((m, r) => (Math.abs(r.o - o) < Math.abs(m.o - o) ? r : m), q.pts[0]); if (Number.isFinite(p.ground)) d.Ln(X(o), Y(p.ground) - 1, X(o), Y(p.ground) + 1, { stroke: d.sc.muted, sw: 0.18 }); } });
    d.T(b.x + b.w - 1.5, f.y + 3.7, `1:${N} (horizontal and vertical) · ${varied ? `each section as wide as the design, to ${Math.round(half)} m` : `offsets ±${Math.round(half)} m`} · left is left of the direction of stationing`, { size: 1.9, anchor: 'end', fill: '#ffffff' });
  }
  /** A table. data: { title, head: [...], rows: [[...]], align: ['l' | 'r'...], foot: [...], note }. */
  function tableFrame(d, f, c) {
    const D = c.tables && c.tables[f.id], b = d.head(f, (D && D.title) || 'Table'); d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.3 });
    if (!D || !D.rows || !D.rows.length) { d.T(b.x + b.w / 2, b.y + 8, (D && D.note) || 'Nothing to list', { size: 2.4, anchor: 'middle', fill: d.sc.muted }); return; }
    const cols = D.head.length, size = clamp(b.w / 34, 1.9, 2.5), rowH = size * 1.9, widths = D.widths || D.head.map((_, i) => (i === 0 ? 1.7 : 1)), tw = widths.reduce((a, v) => a + v, 0), xs = []; let x = b.x; for (const w of widths) { xs.push(x); x += w / tw * b.w; } xs.push(b.x + b.w);
    const cell = (r, i, t, o) => { const right = (D.align || [])[i] === 'r', w = xs[i + 1] - xs[i] - 2; d.T(right ? xs[i + 1] - 1 : xs[i] + 1, r, d.fit(t, size, w, o), { size, anchor: right ? 'end' : null, ...o }); };
    let y = b.y + rowH; D.head.forEach((h, i) => cell(y - rowH * 0.3, i, h, { bold: true, fill: d.sc.muted })); d.Ln(b.x, y, b.x + b.w, y, { stroke: d.sc.rule, sw: 0.25 });
    const max = Math.floor((b.y + b.h - y - (D.foot ? rowH : 0) - (D.note ? size * 2.6 : 0)) / rowH), rows = D.rows.slice(0, Math.max(0, max));
    rows.forEach((row, ri) => { if (ri % 2) d.R(b.x, y, b.w, rowH, { fill: d.sc.pale }); for (let i = 0; i < cols; i++) cell(y + rowH * 0.7, i, row[i], {}); y += rowH; });
    if (D.rows.length > rows.length) { d.T(b.x + 1, y + rowH * 0.7, `… ${D.rows.length - rows.length} more (enlarge the frame)`, { size: size * 0.9, fill: d.sc.muted }); y += rowH; }
    if (D.foot) { d.Ln(b.x, y, b.x + b.w, y, { stroke: d.sc.ink, sw: 0.25 }); D.foot.forEach((t, i) => cell(y + rowH * 0.7, i, t, { bold: true })); y += rowH; }
    if (D.note) d.wrap(D.note, size * 0.82, b.w - 2).slice(0, 3).forEach((ln, i) => d.T(b.x + 1, y + size * (1.1 + i * 1.05), ln, { size: size * 0.82, fill: d.sc.muted }));
  }
  /** A legend. items: [{ label, kind: 'head' | 'line' | 'fill' | 'water' | 'point' | 'ramp', color, fill, dash, colors }]. */
  function legendFrame(d, f, c) {
    const items = (c.legends && c.legends[f.id]) || c.legend || [], b = d.head(f, 'Legend'); d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.3 });
    const size = 2.3, rowH = 4.4, colW = Math.max(34, Math.min(b.w, 60)), perCol = Math.max(1, Math.floor((b.h - 2) / rowH)), cols = Math.max(1, Math.floor(b.w / colW));
    items.slice(0, perCol * cols).forEach((it, i) => { const x = b.x + 2 + Math.floor(i / perCol) * (b.w / cols), y = b.y + 2 + (i % perCol) * rowH;
      if (it.kind === 'head') { d.T(x, y + 3, d.fit(it.label.toUpperCase(), 1.9, b.w / cols - 4, { bold: true }), { size: 1.9, bold: true, fill: d.sc.muted }); return; }
      swatch(d, x, y + 2, it);
      d.T(x + 7.5, y + 2.9, d.fit(it.label, size, b.w / cols - 10), { size }); });
    if (!items.length) d.T(b.x + b.w / 2, b.y + 8, 'Nothing drawn needs a key', { size: 2.2, anchor: 'middle', fill: d.sc.muted });
  }
  function textFrame(d, f) { const b = d.head(f, f.title || 'Notes'); d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.3 }); const size = 2.4, lines = d.wrap(f.text || '', size, b.w - 4), max = Math.floor((b.h - 3) / (size * 1.45)); lines.slice(0, max).forEach((ln, i) => d.T(b.x + 2, b.y + 4 + i * size * 1.45, i === max - 1 && lines.length > max ? d.fit(ln + ' …', size, b.w - 4) : ln, { size })); }
  function sceneFrame(d, f, c) { const P = c.scenes && c.scenes[f.id]; d.R(f.x, f.y, f.w, f.h, { fill: '#e6eaea' });
    if (P && P.href) d.raw(`<clipPath id="cs${f.id}"><rect x="${f1(f.x)}" y="${f1(f.y)}" width="${f1(f.w)}" height="${f1(f.h)}"/></clipPath><image clip-path="url(#cs${f.id})" x="${f1(f.x)}" y="${f1(f.y)}" width="${f1(f.w)}" height="${f1(f.h)}" preserveAspectRatio="xMidYMid slice" href="${P.href}"/>`); else d.T(f.x + f.w / 2, f.y + f.h / 2, 'No 3D capture yet — select this frame and capture the view', { size: 3, anchor: 'middle', fill: d.sc.muted });
    if (f.caption) { d.R(f.x, f.y + f.h - 6, f.w, 6, { fill: '#ffffff', op: 0.82 }); d.T(f.x + 2.5, f.y + f.h - 2, d.fit(f.caption, 2.6, f.w - 5), { size: 2.6 }); } d.R(f.x, f.y, f.w, f.h, { stroke: d.sc.ink, sw: 0.35 }); }

  /* ---------------------------------------------------------------- the title block */
  function titleBlock(d, sheet, c) {
    const b = titleBox(sheet), k = b.k, pad = 2.2 * k, info = c.info || {}, sc = d.sc; d.R(b.x, b.y, b.w, b.h, { fill: '#ffffff', stroke: sc.ink, sw: 0.4 });
    const pairs = [['PROJECT No.', info.number], ['DATE', sheet.date || c.date || ''], ['SCALE', c.scaleText || 'AS SHOWN'], ['DRAWN', sheet.drawn || info.author], ['CHECKED', sheet.checked], ['REVISION', sheet.revision || '—']];
    const kv = (x, y, w, label, val) => { d.T(x, y, label, { size: 1.6 * k, fill: sc.muted, bold: true }); d.T(x, y + 3.2 * k, d.fit(val || '—', 2.4 * k, w), { size: 2.4 * k }); };
    if (!b.across) {
      let y = b.y + pad; const w = b.w - 2 * pad, x = b.x + pad;
      if (c.brand && c.brand.wordmark) { const h = Math.min(w * 0.267, 15 * k); d.raw(`<image x="${f1(x)}" y="${f1(y)}" width="${f1(h / 0.267)}" height="${f1(h)}" preserveAspectRatio="xMinYMid meet" href="${c.brand.wordmark}"/>`); y += h + 1.5 * k; } else { d.T(x, y + 4 * k, d.fit(info.company || 'Fraxinus', 4 * k, w, { title: true, bold: true }), { size: 4 * k, title: true, bold: true, fill: sc.head }); y += 6.5 * k; }
      if (info.company && c.brand && c.brand.wordmark) { d.T(x, y + 2 * k, d.fit(info.company, 1.9 * k, w), { size: 1.9 * k, fill: sc.muted }); y += 3.4 * k; }
      d.R(b.x, y, b.w, 0.8 * k, { fill: sc.head }); y += 4.4 * k;
      const block = (label, val, size, lines, title) => { if (!val) return; d.T(x, y, label, { size: 1.6 * k, fill: sc.muted, bold: true }); y += size * k * 1.15; for (const ln of d.wrap(val, size * k, w, { title, bold: !!title }).slice(0, lines)) { d.T(x, y, d.fit(ln, size * k, w, { title, bold: !!title }), { size: size * k, title, bold: !!title }); y += size * k * 1.2; } y += 1.6 * k; };
      block('PROJECT', c.project || 'Untitled', 3.4, 2, true); block('CLIENT', info.client, 2.6, 2); block('LOCATION', info.location, 2.4, 2);
      d.Ln(b.x, y, b.x + b.w, y, { stroke: sc.rule, sw: 0.25 }); y += 4 * k; block('SHEET TITLE', sheet.title, 4.2, 3, true); if (sheet.subtitle) { for (const ln of d.wrap(sheet.subtitle, 2.5 * k, w).slice(0, 3)) { d.T(x, y, ln, { size: 2.5 * k, fill: sc.muted }); y += 3.2 * k; } y += k; }
      // from the foot up: the sheet number, the fields, the datum, the disclaimer
      let fy = b.y + b.h; const numH = 13 * k; fy -= numH; d.R(b.x, fy, b.w, numH, { fill: sc.head }); d.T(x, fy + 4 * k, 'SHEET', { size: 1.8 * k, fill: '#ffffff', bold: true }); d.T(b.x + b.w - pad, fy + 10 * k, `${sheet.number || '1'} of ${sheet.of || '1'}`, { size: 7 * k, title: true, bold: true, fill: '#ffffff', anchor: 'end' });
      const rowH = 7.4 * k; fy -= rowH * 3; pairs.forEach(([l, v], i) => { const cx = x + (i % 2) * (w / 2), cy = fy + Math.floor(i / 2) * rowH; d.Ln(b.x, cy - 2.6 * k, b.x + b.w, cy - 2.6 * k, { stroke: sc.rule, sw: 0.2 }); kv(cx, cy, w / 2 - 2, l, v); }); d.Ln(b.x + b.w / 2 - 1, fy - 2.6 * k, b.x + b.w / 2 - 1, fy + rowH * 3 - 2.6 * k, { stroke: sc.rule, sw: 0.2 });
      const foot = [], push = (label, t, size) => { if (t) foot.push([label, d.wrap(t, size * k, w), size]); }; push('COORDINATES AND ELEVATIONS', [c.horizontal, c.vertical].filter(Boolean).join('. '), 1.75); push('SOURCES', c.credits, 1.65); push('', sheet.disclaimer, 1.65);
      let fh = 0; for (const [l, lines, size] of foot) fh += (l ? 2.6 * k : 0) + lines.length * size * k * 1.25 + 1.4 * k; let ty = Math.max(y + 1, fy - 3.4 * k - fh);
      for (const [l, lines, size] of foot) { if (l) { d.T(x, ty + 1.4 * k, l, { size: 1.5 * k, fill: sc.muted, bold: true }); ty += 2.6 * k; } for (const ln of lines) { if (ty + size * k > fy - 3 * k) break; d.T(x, ty + size * k, ln, { size: size * k, fill: l ? sc.ink : sc.muted }); ty += size * k * 1.25; } ty += 1.4 * k; }
    } else {
      // along the foot of a portrait page: brand | project and title | fields | sheet number
      const w1 = b.w * 0.2, w3 = b.w * 0.3, w4 = b.w * 0.1, w2 = b.w - w1 - w3 - w4, y0 = b.y + pad;
      if (c.brand && c.brand.wordmark) d.raw(`<image x="${f1(b.x + pad)}" y="${f1(y0)}" width="${f1(w1 - 2 * pad)}" height="${f1(Math.min(b.h * 0.42, (w1 - 2 * pad) * 0.267))}" preserveAspectRatio="xMinYMin meet" href="${c.brand.wordmark}"/>`); else d.T(b.x + pad, y0 + 5 * k, d.fit(info.company || 'Fraxinus', 4 * k, w1 - 2 * pad, { title: true }), { size: 4 * k, title: true, bold: true, fill: sc.head });
      d.wrap([c.horizontal, c.vertical].filter(Boolean).join('. '), 1.5 * k, w1 - 2 * pad).slice(0, 5).forEach((ln, i) => d.T(b.x + pad, b.y + b.h * 0.56 + i * 2 * k, ln, { size: 1.5 * k, fill: sc.muted }));
      const x2 = b.x + w1; d.Ln(x2, b.y, x2, b.y + b.h, { stroke: sc.rule, sw: 0.25 }); d.T(x2 + pad, y0 + 1.5 * k, 'PROJECT', { size: 1.6 * k, fill: sc.muted, bold: true }); d.T(x2 + pad, y0 + 6 * k, d.fit(c.project || 'Untitled', 3.6 * k, w2 - 2 * pad, { title: true, bold: true }), { size: 3.6 * k, title: true, bold: true });
      d.T(x2 + pad, y0 + 11.5 * k, 'SHEET TITLE', { size: 1.6 * k, fill: sc.muted, bold: true }); d.T(x2 + pad, y0 + 16.5 * k, d.fit(sheet.title, 4.2 * k, w2 - 2 * pad, { title: true, bold: true }), { size: 4.2 * k, title: true, bold: true }); if (sheet.subtitle) d.T(x2 + pad, y0 + 20.5 * k, d.fit(sheet.subtitle, 2.3 * k, w2 - 2 * pad), { size: 2.3 * k, fill: sc.muted });
      d.wrap(sheet.disclaimer, 1.5 * k, w2 - 2 * pad).slice(0, 4).forEach((ln, i) => d.T(x2 + pad, b.y + b.h - 8 * k + i * 1.95 * k, ln, { size: 1.5 * k, fill: sc.muted }));
      const x3 = x2 + w2; d.Ln(x3, b.y, x3, b.y + b.h, { stroke: sc.rule, sw: 0.25 }); [['CLIENT', info.client], ...pairs].slice(0, 6).forEach(([l, v], i) => kv(x3 + pad + (i % 2) * (w3 / 2), y0 + 1.5 * k + Math.floor(i / 2) * (b.h - 2 * pad) / 3, w3 / 2 - pad - 1, l, v));
      const x4 = x3 + w3; d.R(x4, b.y, w4, b.h, { fill: sc.head }); d.T(x4 + w4 / 2, b.y + 6 * k, 'SHEET', { size: 1.8 * k, fill: '#ffffff', bold: true, anchor: 'middle' }); d.T(x4 + w4 / 2, b.y + b.h * 0.62, sheet.number || '1', { size: 9 * k, title: true, bold: true, fill: '#ffffff', anchor: 'middle' }); d.T(x4 + w4 / 2, b.y + b.h - 4 * k, 'of ' + (sheet.of || '1'), { size: 2.4 * k, fill: '#ffffff', anchor: 'middle' });
    }
  }

  /** The whole sheet as one SVG string, sized in mm. `c` carries what the app reads for it: { project, info, brand: { wordmark },
   *  date, scaleText, horizontal, vertical, credits, plans, profiles, sections, tables, legends, scenes, measure, fontCss }. */
  function buildSvg(sheet, c = {}) {
    const dim = pageDims(sheet.page, sheet.orient), d = make({ scheme: sheet.scheme, measure: c.measure }), m = sheet.margin;
    d.R(0, 0, dim.w, dim.h, { fill: '#ffffff' });
    const DRAW = { plan: planFrame, profile: profileFrame, sections: sectionsFrame, table: tableFrame, legend: legendFrame, text: textFrame, scene: sceneFrame };
    for (const f of sheet.frames) { const fn = DRAW[f.type]; if (fn) fn(d, f, c); }
    titleBlock(d, sheet, c); d.R(m - 2, m - 2, dim.w - 2 * m + 4, dim.h - 2 * m + 4, { stroke: d.sc.ink, sw: 0.5 });
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${f1(dim.w)}mm" height="${f1(dim.h)}mm" viewBox="0 0 ${f1(dim.w)} ${f1(dim.h)}">${c.fontCss ? `<defs><style>${c.fontCss}</style></defs>` : ''}${d.out.join('')}</svg>`;
  }

  /** Frames alone, with no page, border or title block: for a view that is not a sheet (the Profile tab). w × h in mm. */
  function buildFrames(frames, c, w, h, scheme) {
    const d = make({ scheme, measure: c.measure }), DRAW = { plan: planFrame, profile: profileFrame, sections: sectionsFrame, table: tableFrame, legend: legendFrame, text: textFrame, scene: sceneFrame };
    d.R(0, 0, w, h, { fill: '#ffffff' }); for (const f of frames) { const fn = DRAW[f.type]; if (fn) fn(d, f, c); }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(w)} ${f1(h)}" preserveAspectRatio="xMidYMid meet">${d.out.join('')}</svg>`;
  }

  return { PAGES, SCHEMES, SCALES, TEMPLATES, FRAME_DEFAULTS, FRAME_LABEL, DISCLAIMER, TITLE_FONT, BODY_FONT, pageDims, fitScale, fmtSta, niceStep, contentBox, titleBox, create, normalize, normFrame, relayout, describe, chain, pointAt, stripPlan, edgeTicks, KEY, terrainKey, stationLabels, waterRuns, designSpan, buildSvg, buildFrames, uid };
});
