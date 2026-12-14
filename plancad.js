/* OZONE — design modes and drafting aids for the plan view (plancad.js; before planview.js).
 *
 * DESIGN MODES  The plan view works in one mode at a time, each with its own tools down its side: BIOMES (paint the land
 *               cover: brush, shapes, fill), EARTHWORKS (grade, slope, platform, channel, berm, pond, breakline, smooth,
 *               section, catchment), WATERCOURSE, ROAD and WATERBODY (draw the line or outline; the studio's panel for the
 *               rest) and GEOLOGY (exposures as points, lines and outlines). The mode is kept in this browser and shared
 *               with the Studio ribbon's DESIGN tab (the event 'ozone-designmode').
 * DRAFTING      For every tool that places points (the shapes, the design tools, MEASURE), in every mode:
 *   SNAP        to the points already drawn (vertices of the designs, the draft, the square's corners and middle), to a
 *               grid of a chosen spacing, and to bearings in steps (15° by default; hold Shift for it at any time).
 *   ENTRY       Type the next point instead of clicking it:  25<40  is 25 m at a bearing of 40° (from north, clockwise);
 *               25  is 25 m toward the pointer;  @10,-5  is 10 m east and 5 m south of the last point;  #120,80  (or,
 *               for a first point, 120,80) is the point 120 m east and 80 m north of the square's middle.
 *   MEASURE     Click a line or an outline to read its lengths, bearings and area.
 *   READOUT     While a line is drawn, each side's length, and the last one's length and bearing, are shown on the map.
 *   SHAPES      Draw as a polyline (click by click), a rectangle, a 3-point (rotated) rectangle, a circle or a 3-point arc; the
 *               shape is handed to the tool in hand whole (an outline closed, a line given its points). Snapping and typed
 *               points work for every click of a shape: a circle's centre clicked, then  12  is a 12 m radius toward the pointer.
 *   EDIT        A design selected on the plan can be moved, turned and copied (base point and destination, pivot and two
 *               bearings or a typed angle) or deleted; its points edited (drag them; click the + between two to add one,
 *               Alt-click one to take it away).
 *
 * Plan coordinates are metres from the square's middle: x east, z SOUTH (so north is −z), as the engine has them. Shown, they
 * are east and north. The geometry here is pure (and tested); planview.js does the drawing and the pointer. */
(function (root) {
  'use strict';
  const D2R = Math.PI / 180;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  /** Bearing from a to b, degrees clockwise from north (north is −z), 0 ≤ b < 360. */
  function bearing(a, b) { const t = Math.atan2(b[0] - a[0], -(b[1] - a[1])) / D2R; return ((t % 360) + 360) % 360; }
  /** The point `len` metres from a at bearing `brg`. */
  function polar(a, len, brg) { return [a[0] + len * Math.sin(brg * D2R), a[1] - len * Math.cos(brg * D2R)]; }
  const r3 = (v) => Math.round(v * 1000) / 1000 + 0; // + 0: never −0

  /**
   * Snap a point. o: { verts: [[x,z]...], tol (m, for vertices), grid (m, 0 = off), angle (degrees, 0 = off), anchor ([x,z],
   * the last point: angles and the grid along them are measured from it) }. Returns { p, kind: 'vertex'|'angle'|'grid'|null,
   * ref } — ref the vertex snapped to.
   */
  function snap(p, o) {
    o = o || {}; let best = null, bd = o.tol || 0;
    if (o.verts && bd > 0) for (const v of o.verts) { const d = dist(p, v); if (d <= bd) { bd = d; best = v; } }
    if (best) return { p: [best[0], best[1]], kind: 'vertex', ref: best };
    if (o.angle > 0 && o.anchor) {
      const L = dist(o.anchor, p); if (L > 1e-9) { const b = Math.round(bearing(o.anchor, p) / o.angle) * o.angle, len = o.grid > 0 ? Math.max(o.grid, Math.round(L / o.grid) * o.grid) : L; const q = polar(o.anchor, len, b); return { p: [r3(q[0]), r3(q[1])], kind: 'angle', ref: null, brg: b % 360 }; }
    }
    if (o.grid > 0) return { p: [Math.round(p[0] / o.grid) * o.grid, Math.round(p[1] / o.grid) * o.grid], kind: 'grid', ref: null };
    return { p: [p[0], p[1]], kind: null, ref: null };
  }

  /**
   * A typed point. last: the last point placed (or null); cursor: where the pointer is (for a bare length). Plain numbers are
   * metres and degrees; east and north are positive. Returns { p } or { error }.
   *   25<40  25@40   length and bearing from the last point
   *   25             length toward the pointer
   *   @10,-5         east, north from the last point (also 10,-5 with a last point)
   *   #120,80        east, north from the square's middle (also 120,80 with no last point)
   */
  function parseEntry(text, last, cursor) {
    const s = String(text || '').trim().replace(/\s+/g, ' '); if (!s) return { error: 'Type a length and bearing (25<40), an offset (@10,-5) or a place (#120,80)' };
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
    let m = /^(-?[\d.]+)\s*[<@]\s*(-?[\d.]+)\s*°?$/.exec(s);
    if (m) { if (!last) return { error: 'A length and bearing needs a point to start from: click the first one, or type #east,north' }; const L = num(m[1]), b = num(m[2]); if (!(L > 0) || isNaN(b)) return { error: 'Length and bearing: 25<40' }; const q = polar(last, L, b); return { p: [r3(q[0]), r3(q[1])] }; }
    m = /^([#@])?\s*(-?[\d.]+)\s*[, ]\s*(-?[\d.]+)$/.exec(s);
    if (m) { const e = num(m[2]), n = num(m[3]); if (isNaN(e) || isNaN(n)) return { error: 'East and north: @10,-5 or #120,80' };
      const abs = m[1] === '#' || (!m[1] && !last); if (!abs && !last) return { error: 'An offset needs a point to start from' };
      return { p: abs ? [e, -n] : [r3(last[0] + e), r3(last[1] - n)] }; }
    m = /^(-?[\d.]+)$/.exec(s);
    if (m) { const L = num(m[1]); if (!last) return { error: 'A length needs a point to start from' }; if (!(L > 0)) return { error: 'A length is more than 0' };
      if (!cursor || dist(last, cursor) < 1e-9) return { error: 'Point the way, then type the length' }; const q = polar(last, L, bearing(last, cursor)); return { p: [r3(q[0]), r3(q[1])] }; }
    return { error: 'Not understood: 25<40 (length<bearing), 25 (toward the pointer), @10,-5 (east,north from the last), #120,80 (a place)' };
  }

  /** Area (m², always positive) of a ring of points. */
  function area(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a) / 2; }
  /** Lengths of a line's sides, its total, and (closed, three or more points) its area and perimeter. */
  function measure(pts, closed) {
    const sides = []; for (let i = 1; i < pts.length; i++) sides.push({ len: dist(pts[i - 1], pts[i]), brg: bearing(pts[i - 1], pts[i]) });
    const total = sides.reduce((s, q) => s + q.len, 0), o = { sides, total };
    if (closed && pts.length > 2) { o.area = area(pts); o.perimeter = total + dist(pts[pts.length - 1], pts[0]); }
    return o;
  }
  const fmtLen = (m) => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 1 : 2) + ' km' : m >= 100 ? m.toFixed(0) + ' m' : m >= 10 ? m.toFixed(1) + ' m' : m.toFixed(2) + ' m');
  const fmtBrg = (b) => String(Math.round(((b % 360) + 360) % 360) % 360).padStart(3, '0') + '°';
  const fmtArea = (a) => (a >= 10000 ? (a / 10000).toFixed(a >= 1e6 ? 0 : 2) + ' ha' : Math.round(a).toLocaleString('en') + ' m²');
  /** A place as shown: east and north of the square's middle. */
  const fmtXY = (p) => `E ${p[0].toFixed(1)} · N ${(-p[1]).toFixed(1)}`;

  /* ---------------------------------------------------------------- shapes
   * A design tool takes its points one click at a time (a POLYLINE). The other shapes are built from a few clicks and handed
   * to the tool whole: RECTANGLE (two opposite corners, square to north), 3-POINT RECTANGLE (one side, then the width: any
   * bearing), CIRCLE (the centre, then a point on it) and ARC (start, a point it passes through, end; drawn from the last
   * point of a line already begun, it takes the next two). Curves are broken into straight sides no more than `tol` (0.1 m)
   * from the true curve. */
  const SHAPES = [
    { id: 'poly', label: 'Polyline', closed: false, needs: 0, title: 'Polyline: click point by point (the tool’s own way of drawing)' },
    { id: 'rect', label: 'Rectangle', closed: true, needs: 2, title: 'Rectangle: click two opposite corners (square to north)' },
    { id: 'rect3', label: '3-pt rectangle', closed: true, needs: 3, title: 'Rotated rectangle: click both ends of one side, then a point on the opposite side' },
    { id: 'circle', label: 'Circle', closed: true, needs: 2, title: 'Circle: click the centre, then a point on the circle (or type the radius)' },
    { id: 'arc', label: 'Arc', closed: false, needs: 3, title: 'Arc: click its start, a point it passes through and its end; from a line already begun, the next two' },
  ];
  const SHAPE = Object.fromEntries(SHAPES.map((s) => [s.id, s]));
  const TAU = Math.PI * 2;
  const segsFor = (r, sweep, tol, lo, hi) => { const t = Math.min(tol || 0.1, r * 0.5), step = 2 * Math.acos(Math.max(-1, 1 - t / Math.max(r, 1e-9))); return Math.max(lo, Math.min(hi, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-6)))); };
  /** The circle through three points: { c, r } or null when they lie on a line. */
  function circumcircle(a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); const span = Math.max(dist(a, b), dist(b, c), dist(a, c));
    if (!span || Math.abs(d) < 1e-9 * span * span) return null;
    const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1];
    const ux = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, uz = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
    return { c: [ux, uz], r: dist([ux, uz], a) };
  }
  /** The arc from a through m to b, as points (a and b included). Three points on a line give the straight line a–b. */
  function arc(a, m, b, tol) {
    const cc = circumcircle(a, m, b); if (!cc || cc.r > 1e6) return [a.slice(), b.slice()];
    const ang = (p) => Math.atan2(p[1] - cc.c[1], p[0] - cc.c[0]), ta = ang(a), mod = (v) => ((v % TAU) + TAU) % TAU;
    const s = mod(ang(b) - ta), sm = mod(ang(m) - ta), sweep = sm < s ? s : s - TAU, n = segsFor(cc.r, sweep, tol, 2, 128), out = [a.slice()];
    for (let i = 1; i < n; i++) { const t = ta + sweep * i / n; out.push([r3(cc.c[0] + cc.r * Math.cos(t)), r3(cc.c[1] + cc.r * Math.sin(t))]); }
    out.push(b.slice()); return out;
  }
  /** A circle about c through p, as a ring of points that starts at p. */
  function circle(c, p, tol) {
    const r = dist(c, p); if (!(r > 1e-6)) return null; const t0 = Math.atan2(p[1] - c[1], p[0] - c[0]), n = segsFor(r, TAU, tol, 12, 96), out = [];
    for (let i = 0; i < n; i++) { const t = t0 + TAU * i / n; out.push(i ? [r3(c[0] + r * Math.cos(t)), r3(c[1] + r * Math.sin(t))] : p.slice()); } return out;
  }
  /** A rectangle with a–b as one side and the opposite side through c (its width signed by the side c is on). */
  function rect3(a, b, c) {
    const L = dist(a, b); if (!(L > 1e-9)) return null; const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], w = (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1];
    if (Math.abs(w) < 1e-9) return null; return [a.slice(), b.slice(), [r3(b[0] + n[0] * w), r3(b[1] + n[1] * w)], [r3(a[0] + n[0] * w), r3(a[1] + n[1] * w)]];
  }
  function rect(a, b) { if (Math.abs(a[0] - b[0]) < 1e-9 || Math.abs(a[1] - b[1]) < 1e-9) return null; return [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]; }
  /**
   * The points of a shape from its clicks. Returns { pts, closed } when there are enough clicks (or a preview with the
   * pointer as the last), else null. A ring is given without its first point repeated.
   */
  function shapePoints(id, clicks, tol) {
    const S = SHAPE[id], q = clicks || []; if (!S || id === 'poly') return null;
    if (q.length < S.needs) return null; let pts = null;
    if (id === 'rect') pts = rect(q[0], q[1]); else if (id === 'rect3') pts = rect3(q[0], q[1], q[2]); else if (id === 'circle') pts = circle(q[0], q[1], tol); else if (id === 'arc') pts = arc(q[0], q[1], q[2], tol);
    return pts ? { pts, closed: S.closed } : null;
  }
  /** What a shape tells about itself as it is drawn (for the label by the pointer). */
  function shapeInfo(id, clicks) {
    const q = clicks || []; if (id === 'rect' && q.length >= 2) return fmtLen(Math.abs(q[1][0] - q[0][0])) + ' × ' + fmtLen(Math.abs(q[1][1] - q[0][1]));
    if (id === 'rect3' && q.length >= 3) { const r = rect3(q[0], q[1], q[2]); return r ? fmtLen(dist(q[0], q[1])) + ' × ' + fmtLen(dist(r[1], r[2])) : ''; }
    if (id === 'rect3' && q.length === 2) return fmtLen(dist(q[0], q[1])) + ' at ' + fmtBrg(bearing(q[0], q[1]));
    if (id === 'circle' && q.length >= 2) { const r = dist(q[0], q[1]); return 'r ' + fmtLen(r) + ' · ' + fmtArea(Math.PI * r * r); }
    if (id === 'arc' && q.length >= 3) { const c = circumcircle(q[0], q[1], q[2]); return c ? 'r ' + fmtLen(c.r) : 'straight'; }
    return '';
  }

  /* ---------------------------------------------------------------- moving, turning and editing what is drawn */
  const translate = (pts, dx, dz) => pts.map((p) => [r3(p[0] + dx), r3(p[1] + dz)]);
  /** Turn points about c by deg CLOCKWISE as seen on the plan (north up), as bearings turn. */
  function rotate(pts, c, deg) { const t = deg * D2R, co = Math.cos(t), si = Math.sin(t); return pts.map((p) => { const X = p[0] - c[0], Z = p[1] - c[1]; return [r3(c[0] + co * X - si * Z), r3(c[1] + si * X + co * Z)]; }); }
  /** The middle of a set of points (the mean of the vertices; a ring's first point is not counted twice). */
  function centroid(pts) { const n = pts.length; if (!n) return [0, 0]; let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / n, z / n]; }
  /** The side of a line or ring nearest p: { i (insert after point i), q (the nearest point on it), d (its distance) }. */
  function nearestSide(pts, p, closed) {
    let best = null; const n = pts.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0, q = [a[0] + dx * t, a[1] + dz * t], d = dist(p, q);
      if (!best || d < best.d) best = { i, q, d, t }; }
    return best;
  }

  /* ---------------------------------------------------------------- design modes */
  const MODES = [
    { id: 'biomes', label: 'Biomes', title: 'Paint the land cover: brush, shapes and fill, by biome' },
    { id: 'earthworks', label: 'Earthworks', title: 'Shape the design surface: grade, slope, platforms, channels, berms, ponds, breaklines; sections and catchments' },
    { id: 'watercourse', label: 'Watercourse', title: 'Design watercourses: the centreline here, the section, profile, morphology and hydraulics in the Watercourse Studio' },
    { id: 'road', label: 'Road', title: 'Design roads: the centreline here, the template, profile and quantities in the Road Studio' },
    { id: 'waterbody', label: 'Waterbody', title: 'Design ponds and lakes: the outline here, the basin and water level in the Waterbody Studio' },
    { id: 'geology', label: 'Geology', title: 'Bedrock exposures, cliffs and boulders: points, lines and outlines (Geological Studio)' },
  ];
  const MODE_IDS = MODES.map((m) => m.id);
  /** What each mode's tools do. Asked for lazily: the studios load after this. Each: { k, label, icon, title, act(), on() }. */
  const EW = () => root && root.Earthworks, GEO = () => root && root.Geology, WCS = () => root && root.WatercourseStudio, RDS = () => root && root.RoadStudio, WBS = () => root && root.WaterbodyStudio;
  const ewOn = (k) => () => !!EW() && EW().state.open && EW().state.tool === k;
  const ewTool = (k, label, icon, title) => ({ k, label, icon, title, act: () => { const e = EW(); if (!e) return; e.show(true); e.setTool(k); }, on: ewOn(k) });
  const geoTool = (k, label, icon, title) => ({ k, label, icon, title, act: () => { const g = GEO(); if (!g) return; if (g.state.tool !== k) g.setTool(k); }, on: () => !!GEO() && GEO().state.tool === k });
  const studio = (get, label, icon, title, act, on) => ({ k: label.toLowerCase(), label, icon, title, act: () => { const s = get(); if (s) act(s); }, on: () => !!get() && on(get().state) });
  const TOOLSETS = {
    earthworks: [ewTool('select', 'Select', 'select', 'Select a design (click it) to edit, move its points or delete it'), ewTool('grade', 'Grade', 'grade', 'Grade an area to an elevation or an offset'),
      ewTool('slope', 'Slope', 'slope', 'Grade an area to a slope along a grade line'), ewTool('platform', 'Platform', 'platform', 'A level or cross-falling pad with tie-in slopes'),
      ewTool('channel', 'Channel', 'channel', 'A channel or trench along a centreline'), ewTool('berm', 'Berm', 'berm', 'A berm or ridge along a line'), ewTool('pond', 'Pond', 'pond', 'A basin with a rim and an overflow'),
      ewTool('breakline', 'Breakline', 'breakline', 'A line the surface is held to'), ewTool('smooth', 'Smooth', 'smooth', 'Smooth an area, or restore the source'), ewTool('brush', 'Sculpt', 'brush', 'Raise, lower, smooth or flatten by brush'),
      ewTool('section', 'Section', 'section', 'Draw a line to see a section of the source and the design'), ewTool('pour', 'Catchment', 'pour', 'Click a point to compare what drains to it')],
    watercourse: [ewTool('select', 'Select', 'select', 'Select a watercourse to edit it'), ewTool('watercourse', 'Draw', 'watercourse', 'Click the centreline point by point (or drag it freehand)'),
      studio(WCS, 'Studio', 'panel', 'The Watercourse Studio: section, profile, morphology, substrate, hydraulics', (s) => s.toggle(), (s) => s.open && s.mode === 'design'),
      studio(WCS, 'Profile', 'profile', 'The longitudinal profile', (s) => s.dock('profile'), (s) => s.open && s.dock && s.dock.open && s.dock.tab === 'profile'),
      studio(WCS, 'Sketch', 'sketch', 'Sketch a stream for its look alone (visual only)', (s) => s.paint('sketch'), (s) => s.open && s.paint === 'sketch')],
    road: [ewTool('select', 'Select', 'select', 'Select a road to edit it'), ewTool('road', 'Draw', 'road', 'Click the centreline point by point (or drag it freehand)'),
      studio(RDS, 'Studio', 'panel', 'The Road Studio: template, profile, quantities and checks', (s) => s.toggle(), (s) => s.open),
      studio(RDS, 'Profile', 'profile', 'The vertical alignment', (s) => s.dock('profile'), (s) => s.open && s.dock === 'profile')],
    waterbody: [ewTool('select', 'Select', 'select', 'Select a waterbody to edit it'), ewTool('waterbody', 'Draw', 'waterbody', 'Click the corners of the outline (or drag round it)'),
      studio(WBS, 'Studio', 'panel', 'The Waterbody Studio: basin, water level, stage', (s) => s.toggle(), (s) => s.open),
      studio(WBS, 'Stage', 'profile', 'Stage against area and storage', (s) => s.dock('stage'), (s) => s.open && s.dock === 'stage')],
    geology: [geoTool('select', 'Select', 'select', 'Select an exposure'), geoTool('point', 'Point', 'gpoint', 'A boulder, an erratic or a small outcrop at a click'),
      geoTool('line', 'Line', 'gline', 'A cliff or escarpment along a line'), geoTool('polygon', 'Outline', 'gpoly', 'An outcrop inside an outline'), geoTool('move', 'Move', 'move', 'Drag an exposure'), geoTool('rotate', 'Rotate', 'rotate', 'Turn an exposure')],
  };
  const ICONS = {
    select: '<path d="M5 3l14 8-6 2-2 6z"/>', grade: '<path d="M3 17h5l2-6h4l2 6h5"/><path d="M10 11h4"/>', slope: '<path d="M3 18L21 8"/><path d="M3 18h18"/>', platform: '<path d="M3 18l4-8h10l4 8"/><path d="M7 10h10"/>',
    channel: '<path d="M3 7h5l3 9h2l3-9h5"/>', berm: '<path d="M3 17c4 0 5-8 9-8s5 8 9 8"/>', pond: '<path d="M4 9c2 9 14 9 16 0"/><path d="M7 12h10"/>', breakline: '<path d="M3 18l5-9 5 5 8-9"/><circle cx="8" cy="9" r="1.4"/><circle cx="13" cy="14" r="1.4"/>',
    smooth: '<path d="M3 15c3-6 5 4 9-2s6 3 9-3"/>', brush: '<path d="M4 17c3-1 4-5 8-5s5 4 8 3"/><path d="M12 4v5"/>', section: '<path d="M3 20V8M3 20h18"/><path d="M3 14c4-6 7 3 10-1s5-3 8-5"/>', pour: '<path d="M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z"/>',
    watercourse: '<path d="M4 4c4 3-2 7 2 10s6 1 8 6"/><path d="M10 4c3 3-1 6 2 9s6 2 7 7"/>', road: '<path d="M8 3L5 21M16 3l3 18"/><path d="M12 4v3M12 10v4M12 17v3"/>', waterbody: '<path d="M4 12c0-5 4-8 8-8s8 3 8 8-4 8-8 8-8-3-8-8z"/><path d="M8 13c2 1 6 1 8 0"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M14 4v16"/>', profile: '<path d="M3 20V5M3 20h18"/><path d="M4 16l5-5 4 3 7-7"/>', sketch: '<path d="M4 18c3-6 6 2 9-4s5-2 7-6"/>',
    gpoint: '<circle cx="12" cy="12" r="4"/>', gline: '<path d="M4 18l6-7 4 3 6-8"/>', gpoly: '<path d="M5 8l6-4 8 5-2 10H7z"/>', move: '<path d="M12 3v18M3 12h18"/><path d="M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3"/>', rotate: '<path d="M20 12a8 8 0 11-3-6.3"/><path d="M20 4v5h-5"/>',
    shpoly: '<path d="M4 18l5-9 6 4 5-8"/><circle cx="4" cy="18" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="15" cy="13" r="1.4"/><circle cx="20" cy="5" r="1.4"/>', shrect: '<rect x="4" y="6" width="16" height="12"/><circle cx="4" cy="6" r="1.4"/><circle cx="20" cy="18" r="1.4"/>',
    shrect3: '<path d="M3 14L13 4l8 8-10 10z"/><circle cx="3" cy="14" r="1.4"/><circle cx="13" cy="4" r="1.4"/><circle cx="21" cy="12" r="1.4"/>', shcircle: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.3"/><path d="M12 12h8"/>',
    sharc: '<path d="M4 18A10 10 0 0120 18"/><circle cx="4" cy="18" r="1.4"/><circle cx="12" cy="8" r="1.4"/><circle cx="20" cy="18" r="1.4"/>', finish: '<path d="M5 12l5 5 9-10"/>', back: '<path d="M10 6l-6 6 6 6"/><path d="M4 12h11a5 5 0 010 10h-2"/>',
    cancel: '<path d="M6 6l12 12M18 6L6 18"/>', points: '<path d="M5 17l6-11 8 7"/><rect x="3" y="15" width="4" height="4"/><rect x="9" y="4" width="4" height="4"/><rect x="17" y="11" width="4" height="4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>', del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
    measure: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>', grid: '<path d="M4 4h16v16H4zM4 10h16M4 16h16M10 4v16M16 4v16"/>', vertex: '<rect x="8" y="8" width="8" height="8"/><path d="M3 12h5M16 12h5"/>', angle: '<path d="M4 20h16"/><path d="M4 20L16 6"/><path d="M10 20a6 6 0 00-2-4.5"/>',
  };
  let mode = 'biomes';
  try { const m = root && root.localStorage && root.localStorage.getItem('ozone.designMode'); if (MODE_IDS.includes(m)) mode = m; } catch (e) { /* no storage */ }
  /** The design mode: read, or set (and tell the plan view and the ribbon). Leaving a mode puts its tool down. */
  function setMode(id, opts) {
    if (!MODE_IDS.includes(id)) return mode; const was = mode; mode = id;
    try { root.localStorage.setItem('ozone.designMode', id); } catch (e) { /* no storage */ }
    if (root && root.dispatchEvent && typeof CustomEvent === 'function') root.dispatchEvent(new CustomEvent('ozone-designmode', { detail: { id, was, by: (opts && opts.by) || '' } }));
    return mode;
  }
  /* The drafting settings, kept in this browser. */
  const DRAFT = { grid: 0, gridOn: false, vertex: true, angle: 15, angleOn: false, measure: false };
  try { Object.assign(DRAFT, JSON.parse((root && root.localStorage && root.localStorage.getItem('ozone.plancad')) || '{}'), { measure: false }); } catch (e) { /* first visit */ }
  const keepDraft = () => { try { root.localStorage.setItem('ozone.plancad', JSON.stringify({ grid: DRAFT.grid, gridOn: DRAFT.gridOn, vertex: DRAFT.vertex, angle: DRAFT.angle, angleOn: DRAFT.angleOn })); } catch (e) { /* no storage */ } };
  /** A grid spacing that suits the zoom (px a metre): a round number about 24 px apart. */
  function autoGrid(scale) { const want = 24 / Math.max(scale, 1e-6); for (const v of [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) if (v >= want) return v; return 1000; }

  const API = { MODES, MODE_IDS, TOOLSETS, ICONS, DRAFT, keepDraft, get mode() { return mode; }, setMode, snap, parseEntry, measure, area, bearing, polar, dist, autoGrid, fmtLen, fmtBrg, fmtArea, fmtXY,
    SHAPES, SHAPE, shapePoints, shapeInfo, circumcircle, arc, circle, rect, rect3, translate, rotate, centroid, nearestSide };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.PlanCAD = API;
})(typeof window !== 'undefined' ? window : null);
