/* OZONE Landscape — terrain sculpting and earthworks (HRDEMSculpt). Dependency-free, no DOM, no WebGL.
 *
 * The cut/fill model is Fraxinus OZONE's (GPS2026felt, lib/cutFillEngine.ts), restated for this engine's square grid and
 * extended: a footprint is brought to a TARGET SURFACE and tied back to the ground around it by side slopes given as a
 * horizontal : vertical ratio, a cut shoulder rising or a fill embankment falling until it DAYLIGHTS on existing grade.
 * OZONE's engine knew one footprint (a polygon pad, flat or graded). Here the same tie-in serves a family of operations:
 *
 *   brush      raise · lower · smooth · flatten, as recorded dabs (so a stroke replays exactly)
 *   grade      a polygon to an elevation, or by an offset from the ground it has
 *   slope      a polygon to a plane: a slope and direction, or between a start and an end elevation, along a grade line
 *   platform   a level or cross-falling pad with separate cut and fill tie-in slopes (and a balanced elevation search)
 *   channel    a centreline cut to a bed profile: width (variable), depth or grade, shape, a bank slope each side
 *   berm       a centreline filled to a crest: height or elevation, crest width, a side slope each side, end treatment
 *   pond       a basin: floor elevation, inside slopes, a rim, an overflow elevation and a spillway cut to daylight
 *   breakline  a line the surface is held to (divide, crest, drain, edge), which later smoothing may not move
 *   smooth     soften a polygon · blend it (interpolated from its edges and its breaklines) · restore the source
 *
 * WHAT IS KEPT APART. The SOURCE grid is never written. A design is the source plus a list of operations, applied in order:
 * `replay(source, ops)` gives the same design every time, so the list IS the design and can be exported, edited and undone.
 *
 * UNITS AND ASSUMPTIONS, stated once. The grid is w × h samples spanning width × depth METRES about the origin (x east,
 * z south, row 0 north); elevations are in the source's own vertical unit, taken to be metres. Volumes are the prism
 * method: Σ |Δz| × cell area, with cell area = (width/(w−1)) × (depth/(h−1)). Nothing is assumed about bulking, shrinkage,
 * compaction, soil suitability or how the work is built. Slopes are H:V (2 = 2 m across per 1 m up).
 *
 * NOTHING IS CLIPPED SILENTLY. Where a side slope cannot reach existing grade inside the tie-in limit or the terrain, where
 * a basin's slopes meet above its floor, where a channel bed lies above the ground, each result says so in `warnings`.
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMSculpt = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const EPS = 0.001;        // 1 mm: a change smaller than this is no change
  const TOUCH = 0.02;       // 2 cm: what counts as "meets existing grade"

  /* ------------------------------------------------------------------ the grid */
  function makeGrid(values, w, h, width, depth) { return { v: values, w, h, width, depth, cx: width / (w - 1), cz: depth / (h - 1) }; }
  const xOf = (G, i) => (i / (G.w - 1) - 0.5) * G.width, zOf = (G, j) => (j / (G.h - 1) - 0.5) * G.depth;
  const fi = (G, x) => (x / G.width + 0.5) * (G.w - 1), fj = (G, z) => (z / G.depth + 0.5) * (G.h - 1);
  function sample(G, v, x, z) {
    const sx = clamp(fi(G, x), 0, G.w - 1.00001), sz = clamp(fj(G, z), 0, G.h - 1.00001), i = Math.floor(sx), j = Math.floor(sz), u = sx - i, t = sz - j, k = j * G.w + i;
    return lerp(lerp(v[k], v[k + 1], u), lerp(v[k + G.w], v[k + G.w + 1], u), t);
  }
  const inside = (G, x, z) => Math.abs(x) <= G.width / 2 + 1e-6 && Math.abs(z) <= G.depth / 2 + 1e-6;
  // The cells covering a rectangle in metres, grown by a margin and kept on the grid. Null when it misses the grid.
  function boxOf(G, x0, z0, x1, z1, margin) {
    const i0 = Math.max(0, Math.floor(fi(G, x0 - margin))), i1 = Math.min(G.w - 1, Math.ceil(fi(G, x1 + margin))), j0 = Math.max(0, Math.floor(fj(G, z0 - margin))), j1 = Math.min(G.h - 1, Math.ceil(fj(G, z1 + margin)));
    return i1 < i0 || j1 < j0 ? null : [i0, j0, i1, j1];
  }
  const bounds = (pts) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; } return [x0, z0, x1, z1]; };
  function copyBox(G, v, box) { const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, bh = j1 - j0 + 1, o = new Float32Array(bw * bh); for (let j = 0; j < bh; j++) o.set(v.subarray((j + j0) * G.w + i0, (j + j0) * G.w + i0 + bw), j * bw); return o; }
  function writeBox(G, v, box, win) { const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1; for (let j = j0; j <= j1; j++) v.set(win.subarray((j - j0) * bw, (j - j0 + 1) * bw), j * G.w + i0); }

  /* ------------------------------------------------------------------ geometry */
  // Nearest point of a polyline to (x, z): distance, chainage, the side (+ left of travel, − right; x east, z south) and
  // whether the nearest point is an END of the line (so the cell lies beyond it).
  function lineIndex(pts) { const cum = [0]; for (let q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1])); return { pts, cum, L: cum[cum.length - 1] }; }
  function nearLine(Lx, x, z, out) {
    const pts = Lx.pts; let best = Infinity, bs = 0, bside = 1, bend = 0, bx = pts[0][0], bz = pts[0][1];
    for (let q = 0; q < pts.length - 1; q++) {
      const ax = pts[q][0], az = pts[q][1], dx = pts[q + 1][0] - ax, dz = pts[q + 1][1] - az, l2 = dx * dx + dz * dz; if (l2 < 1e-12) continue;
      const tr = ((x - ax) * dx + (z - az) * dz) / l2, t = clamp(tr, 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; bs = Lx.cum[q] + Math.sqrt(l2) * t; bside = dz * (x - ax) - dx * (z - az) >= 0 ? 1 : -1; bx = px; bz = pz;
        bend = q === 0 && tr < 0 ? -1 : q === pts.length - 2 && tr > 1 ? 1 : 0; }
    }
    out.d = Math.sqrt(best); out.s = bs; out.side = bside; out.end = bend; out.x = bx; out.z = bz; return out;
  }
  function pointAt(Lx, s) { const c = Lx.cum, p = Lx.pts; s = clamp(s, 0, Lx.L); let q = 1; while (q < c.length - 1 && c[q] < s) q++; const t = (s - c[q - 1]) / Math.max(1e-9, c[q] - c[q - 1]); return [lerp(p[q - 1][0], p[q][0], t), lerp(p[q - 1][1], p[q][1], t)]; }
  // Nearest point of a closed ring's boundary, and whether (x, z) is inside it (even-odd).
  function nearRing(pts, x, z, out) {
    let best = Infinity, bx = 0, bz = 0, c = false; const n = pts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = pts[j][0], az = pts[j][1], bx2 = pts[i][0], bz2 = pts[i][1], dx = bx2 - ax, dz = bz2 - az, l2 = dx * dx + dz * dz;
      const t = l2 < 1e-12 ? 0 : clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; bx = px; bz = pz; }
      if ((bz2 > z) !== (az > z) && x < (ax - bx2) * (z - bz2) / (az - bz2) + bx2) c = !c;
    }
    out.d = Math.sqrt(best); out.inside = c; out.x = bx; out.z = bz; return out;
  }
  function ringArea(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return a / 2; }
  const segCross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  function selfIntersects(pts, closed) {
    const n = pts.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) { if (closed && i === 0 && j === n - 1) continue; if (segCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true; }
    return false;
  }
  // Douglas–Peucker, for a freehand outline: the engine measures to every edge, so a lasso is thinned to what it says.
  function simplify(pts, tol) {
    if (pts.length < 4) return pts.slice(); const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const ax = pts[a][0], az = pts[a][1], dx = pts[b][0] - ax, dz = pts[b][1] - az, l = Math.hypot(dx, dz) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs(dz * (pts[i][0] - ax) - dx * (pts[i][1] - az)) / l; if (d > md) { md = d; mi = i; } }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
    return pts.filter((p, i) => keep[i]);
  }
  function densify(pts, ds) { const o = [pts[0].slice(0, 2)]; for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / ds)); for (let s = 1; s <= n; s++) o.push([lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n)]); } return o; }

  /* ------------------------------------------------------------------ validation */
  const KIND = { form: 'polygon', relief: 'polygon', brush: 'path', grade: 'polygon', slope: 'polygon', platform: 'polygon', pond: 'polygon', smooth: 'polygon', channel: 'line', berm: 'line', breakline: 'line' };
  const LABEL = { form: 'Landform', relief: 'Relief', brush: 'Brush', grade: 'Grade to elevation', slope: 'Grade to slope', platform: 'Platform', channel: 'Channel', berm: 'Berm', pond: 'Pond', breakline: 'Breakline', smooth: 'Smooth / blend' };
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const hvOk = (v) => v === null || v === undefined || (num(v) && v > 0);
  /** Errors that stop an operation outright. Warnings come from evaluating it. */
  function validate(G, op) {
    const e = [], p = op.params || {}, pts = op.pts || [], kind = KIND[op.type];
    if (!kind) return ['Unknown operation: ' + op.type];
    for (const q of pts) if (!num(q[0]) || !num(q[1])) return ['The geometry holds a point that is not a number'];
    if (kind === 'polygon') { if (pts.length < 3) e.push('An area needs at least three corners'); else { if (Math.abs(ringArea(pts)) < G.cx * G.cz) e.push('The area is smaller than one terrain cell'); if (selfIntersects(pts, true)) e.push('The outline crosses itself: redraw it so its edges do not cross'); } }
    if (kind === 'line') { if (pts.length < 2 || lineIndex(pts).L < Math.min(G.cx, G.cz)) e.push('A line needs two points at least one terrain cell apart'); }
    if (kind === 'path' && !pts.length) e.push('The brush stroke is empty');
    if (kind !== 'path' && pts.some((q) => !inside(G, q[0], q[1]))) e.push('Part of the geometry lies outside the terrain: move it inside the square, or load a wider area');
    for (const k of ['tieHV', 'cutHV', 'fillHV', 'leftHV', 'rightHV', 'sideHV', 'outerHV']) if (k in p && !hvOk(p[k])) e.push('Side slopes are horizontal : vertical and must be greater than 0 (' + k + ')');
    const need = (k, lo, what) => { if (!num(p[k]) || p[k] < lo) e.push(what); };
    if (op.type === 'brush') { need('radius', 0.01, 'The brush needs a size'); if (p.mode === 'flatten' && !num(p.target)) e.push('Flatten needs a target elevation'); }
    if (op.type === 'grade' && !num(p.value)) e.push(p.mode === 'offset' ? 'Give the offset in metres' : 'Give the target elevation');
    if (op.type === 'slope') { if (!op.line || op.line.length < 2 || Math.hypot(op.line[1][0] - op.line[0][0], op.line[1][1] - op.line[0][1]) < 0.01) e.push('Grade to slope needs a grade line: two points giving the direction of fall');
      if (p.mode === 'between' ? !num(p.zStart) || !num(p.zEnd) : !num(p.slopePct)) e.push(p.mode === 'between' ? 'Give the start and end elevations' : 'Give the slope in percent');
      if (p.mode !== 'between' && num(p.slopePct) && Math.abs(p.slopePct) > 100) e.push('A slope steeper than 100 % (1:1) is not a grading slope'); }
    if (op.type === 'platform') { if (!num(p.elevation)) e.push('Give the pad elevation'); if (num(p.crossfallPct) && Math.abs(p.crossfallPct) > 25) e.push('A pad crossfall above 25 % is not a pad'); }
    if (op.type === 'channel') { need('width', 0, 'Channel width cannot be negative'); if (p.profile === 'grade') { if (!num(p.gradePct)) e.push('Give the longitudinal grade in percent'); } else if (p.profile === 'ends') { if (!num(p.zStart) || !num(p.zEnd)) e.push('Give the bed elevation at both ends'); } else need('depth', 0.01, 'Give the channel depth'); if (p.shape === 'v' || p.shape === 'trapezoid' || !p.shape) { if (p.leftHV == null || p.rightHV == null) e.push('This channel shape needs a bank slope on each side'); } }
    if (op.type === 'berm') { need('crestWidth', 0, 'Crest width cannot be negative'); if (p.mode === 'elevation') { if (!num(p.crestElev)) e.push('Give the crest elevation'); } else need('height', 0.01, 'Give the crest height'); if (p.leftHV == null || p.rightHV == null) e.push('A berm needs a side slope on each side'); }
    if (op.type === 'pond') { if (!num(p.bottomElev) || !num(p.overflowElev)) e.push('Give the floor and overflow elevations'); else if (p.bottomElev >= p.overflowElev) e.push('The overflow must be above the floor'); if (p.sideHV == null) e.push('A pond needs an inside slope'); if (num(p.freeboard) && p.freeboard < 0) e.push('Freeboard cannot be negative'); }
    if (op.type === 'breakline') { if (p.elev === 'ends' && (!num(p.zStart) || !num(p.zEnd))) e.push('Give the elevation at both ends'); need('blend', 0, 'The blend width cannot be negative'); }
    if (op.type === 'smooth' && p.mode !== 'restore' && p.mode !== 'blend') need('radius', 0.01, 'Give the smoothing radius');
    if (EXT[op.type] && EXT[op.type].validate) e.push(...EXT[op.type].validate(G, op));
    return e;
  }

  /* ------------------------------------------------------------------ shared: tie-in */
  // A cell beside a footprint, `d` metres from its edge, where the footprint's surface stands at `t`: the side slope from
  // there. `ex` is the ground. Returns the new height; a cell the slope has not yet reached grade at stays on the slope.
  function tie(ex, t, d, cutHV, fillHV) {
    if (ex >= t) { if (cutHV == null) return ex; return Math.min(ex, t + d / cutHV); }
    if (fillHV == null) return ex; return Math.max(ex, t - d / fillHV);
  }
  // After a window is evaluated: where is it still off the ground at its rim? Those slopes did not daylight.
  function daylightCheck(G, box, cur, out, lim, ring, warnings, what) {
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1; let off = 0, step = 0, edge = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = (j - j0) * bw + i - i0, dz = Math.abs(out[o] - cur[j * G.w + i]); if (dz <= TOUCH) continue;
      const onGrid = i === 0 || j === 0 || i === G.w - 1 || j === G.h - 1, onRim = ring ? ring[o] : (i === i0 || j === j0 || i === i1 || j === j1);
      if (onGrid) { edge++; if (dz > step) step = dz; } else if (onRim) { off++; if (dz > step) step = dz; }
    }
    if (edge) warnings.push({ code: 'edge', text: `${what} reaches the edge of the terrain before meeting existing grade (${(edge * Math.max(G.cx, G.cz)).toFixed(0)} m of edge, up to ${step.toFixed(2)} m off grade). Nothing beyond the square is changed: move the work inward or load a wider area.` });
    if (off) warnings.push({ code: 'no-daylight', text: `${what} does not meet existing grade within the ${lim.toFixed(0)} m tie-in limit (about ${(off * Math.max(G.cx, G.cz)).toFixed(0)} m of its outer edge, leaving a step of up to ${step.toFixed(2)} m). Steepen the slope, raise the limit, or change the target.` });
  }

  // The reach of a side slope is not known until it is run: on a hillside a cut bank chases the slope uphill. Start from an
  // estimate and double it until nothing is left off grade at the rim, or the limit is reached (which is then reported).
  function grow(G, cur, lim, reach0, run) {
    let reach = Math.min(lim, reach0), r;
    for (;;) { r = run(reach); if (!r || !r.box || reach >= lim - 1e-9) return r; const [i0, j0, i1] = r.box, bw = i1 - i0 + 1; let off = false;
      for (let o = 0; o < r.out.length && !off; o++) if (r.ring[o] && Math.abs(r.out[o] - cur[(j0 + ((o / bw) | 0)) * G.w + i0 + o % bw]) > TOUCH) off = true;
      if (!off) return r; reach = Math.min(lim, reach * 2); }
  }

  /* ------------------------------------------------------------------ pads: grade · slope · platform */
  function padTarget(G, cur, op) {
    const p = op.params, pts = op.pts;
    if (op.type === 'grade') return p.mode === 'offset' ? (x, z) => sample(G, cur, x, z) + p.value : () => p.value;
    if (op.type === 'slope') { const a = op.line[0], b = op.line[1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
      if (p.mode === 'between') { const g = (p.zEnd - p.zStart) / L; return (x, z) => p.zStart + g * ((x - a[0]) * ux + (z - a[1]) * uz); }
      const z0 = num(p.zStart) ? p.zStart : sample(G, cur, a[0], a[1]), g = -p.slopePct / 100; return (x, z) => z0 + g * ((x - a[0]) * ux + (z - a[1]) * uz); } // + slope = falling from start to end
    // platform: level, or with a crossfall along a bearing (degrees clockwise from north, the direction it FALLS)
    const cf = num(p.crossfallPct) ? p.crossfallPct / 100 : 0; if (!cf) return () => p.elevation;
    const b = bounds(pts), mx = (b[0] + b[2]) / 2, mz = (b[1] + b[3]) / 2, br = (p.bearing || 0) * Math.PI / 180, ux = Math.sin(br), uz = -Math.cos(br);
    return (x, z) => p.elevation - cf * ((x - mx) * ux + (z - mz) * uz);
  }
  function evalPad(G, cur, op) {
    const p = op.params, pts = op.pts, warnings = [], target = padTarget(G, cur, op), rn = {};
    const cutHV = op.type === 'platform' ? p.cutHV : p.tieHV, fillHV = op.type === 'platform' ? p.fillHV : p.tieHV, lim = num(p.tieLimit) ? p.tieLimit : 60, only = p.only || 'both';
    const b = bounds(pts);
    // How far the tie-in can run: the largest difference at the footprint, times the flatter slope (bounded by the limit).
    let maxD = 0; { const bb = boxOf(G, b[0], b[1], b[2], b[3], 0); if (bb) for (let j = bb[1]; j <= bb[3]; j++) for (let i = bb[0]; i <= bb[2]; i++) { const x = xOf(G, i), z = zOf(G, j); if (!nearRing(pts, x, z, rn).inside) continue; const d = Math.abs(cur[j * G.w + i] - target(x, z)); if (d > maxD) maxD = d; } }
    const flat = Math.max(cutHV || 0, fillHV || 0); let cells = 0, reach = 0;
    const R = grow(G, cur, flat ? lim : 0, flat ? maxD * flat * 1.25 + 4 * Math.max(G.cx, G.cz) : 0, (rc) => { reach = rc; cells = 0;
    const box = boxOf(G, b[0], b[1], b[2], b[3], reach + Math.max(G.cx, G.cz)); if (!box) return null;
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = copyBox(G, cur, box), ring = new Uint8Array(out.length);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = xOf(G, i), z = zOf(G, j), o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i]; nearRing(pts, x, z, rn);
      if (rn.inside) { const t = target(x, z); cells++; if (only === 'cut' ? t < ex : only === 'fill' ? t > ex : true) out[o] = t; continue; }
      if (rn.d > reach) continue; const tb = target(rn.x, rn.z);
      if (only === 'cut' && tb >= ex) continue; if (only === 'fill' && tb <= ex) continue;
      out[o] = tie(ex, tb, rn.d, cutHV, fillHV); if (rn.d > reach - 1.5 * Math.max(G.cx, G.cz)) ring[o] = 1;
    }
    return { box, out, ring }; });
    if (!R) return { box: null, warnings: [{ code: 'outside', text: 'The area does not touch the terrain.' }] }; const { box, out, ring } = R;
    if (!cells) warnings.push({ code: 'thin', text: 'The area is too thin to cover a terrain cell: nothing changes inside it.' });
    if (flat) daylightCheck(G, box, cur, out, lim, ring, warnings, 'The tie-in slope'); else if (maxD > 0.3) warnings.push({ code: 'vertical', text: `No tie-in slope is set: the edge of the area is a vertical face up to ${maxD.toFixed(2)} m high.` });
    for (const [k, v] of [['cut', cutHV], ['fill', fillHV]]) if (num(v) && v < 1) warnings.push({ code: 'steep', text: `The ${k} slope ${v}:1 is steeper than 1:1. It is drawn as asked; whether ground can stand that steep is not assessed here.` });
    return { box, out, warnings, meta: { footprintM2: Math.abs(ringArea(pts)), tieReachM: reach } };
  }
  /** The pad elevation at which cut equals fill (inside the footprint and its tie-in), by bisection — OZONE's `findBalancedElevation`. */
  function balancedElevation(G, cur, op) {
    const b = bounds(op.pts), bb = boxOf(G, b[0], b[1], b[2], b[3], 0); if (!bb) return null; let lo = Infinity, hi = -Infinity; const rn = {};
    for (let j = bb[1]; j <= bb[3]; j++) for (let i = bb[0]; i <= bb[2]; i++) if (nearRing(op.pts, xOf(G, i), zOf(G, j), rn).inside) { const v = cur[j * G.w + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!(hi > lo)) return Number.isFinite(lo) ? lo : null;
    const net = (e) => { const r = evalPad(G, cur, { ...op, params: { ...op.params, elevation: e } }); if (!r.box) return 0; const s = stats(G, cur, r.out, r.box); return s.fillM3 - s.cutM3; };
    for (let it = 0; it < 26; it++) { const mid = (lo + hi) / 2, n = net(mid); if (Math.abs(n) < 0.5) return mid; if (n > 0) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  }

  /* ------------------------------------------------------------------ lines: profiles along a centreline */
  // Ground along a line at ~one-cell stations, smoothed over `win` metres (so a profile does not follow every hummock).
  function stations(G, cur, pts, win) {
    const ds = Math.min(G.cx, G.cz), dense = densify(pts, ds), Lx = lineIndex(dense), n = dense.length, g = new Float64Array(n);
    for (let q = 0; q < n; q++) g[q] = sample(G, cur, dense[q][0], dense[q][1]);
    const r = Math.max(0, Math.round(win / ds / 2)), sm = new Float64Array(n);
    for (let q = 0; q < n; q++) { let s = 0, c = 0; for (let k = Math.max(0, q - r); k <= Math.min(n - 1, q + r); k++) { s += g[k]; c++; } sm[q] = s / c; }
    return { Lx, n, ground: g, smooth: sm, ds };
  }
  const atS = (St, arr, s) => { const f = clamp(s / Math.max(1e-9, St.Lx.L), 0, 1) * (St.n - 1), q = Math.min(St.n - 2, Math.floor(f)); return St.n < 2 ? arr[0] : lerp(arr[q], arr[q + 1], f - q); };
  // Width along a line: a single width, a start and an end, or stops [[fraction 0–1, width], …].
  function widthFn(p, key) {
    const stops = Array.isArray(p.widths) && p.widths.length ? p.widths.slice().sort((a, b) => a[0] - b[0]) : [[0, p[key]], [1, num(p[key + 'End']) ? p[key + 'End'] : p[key]]];
    return (f) => { if (f <= stops[0][0]) return stops[0][1]; for (let q = 1; q < stops.length; q++) if (f <= stops[q][0]) return lerp(stops[q - 1][1], stops[q][1], (f - stops[q - 1][0]) / Math.max(1e-9, stops[q][0] - stops[q - 1][0])); return stops[stops.length - 1][1]; };
  }

  /* ------------------------------------------------------------------ channel / trench */
  function channelProfile(G, cur, op) {
    const p = op.params, St = stations(G, cur, op.pts, Math.max(3, 2 * (p.width || 0) + 2)), bed = new Float64Array(St.n), L = St.Lx.L;
    for (let q = 0; q < St.n; q++) { const s = L * q / Math.max(1, St.n - 1);
      bed[q] = p.profile === 'grade' ? (num(p.zStart) ? p.zStart : St.smooth[0] - (p.depth || 0)) - p.gradePct / 100 * s : p.profile === 'ends' ? lerp(p.zStart, p.zEnd, s / Math.max(1e-9, L)) : St.smooth[q] - p.depth; }
    // A bed that follows the ground can rise downstream over a hummock. With `fall` on, it is held to a continuous fall
    // toward its lower end (never raised), so the channel carries water rather than holding it.
    let adverse = 0; const down = bed[St.n - 1] <= bed[0];
    if (p.profile !== 'grade' && p.profile !== 'ends') { if (p.fall !== false) { if (down) for (let q = 1; q < St.n; q++) { if (bed[q] > bed[q - 1]) bed[q] = bed[q - 1]; } else for (let q = St.n - 2; q >= 0; q--) { if (bed[q] > bed[q + 1]) bed[q] = bed[q + 1]; } }
      else for (let q = 1; q < St.n; q++) if (down ? bed[q] > bed[q - 1] + EPS : bed[q] < bed[q - 1] - EPS) adverse += St.ds; }
    return { St, bed, down, adverse };
  }
  function sectionZ(shape, bedZ, d, half, hv, depth) {
    if (shape === 'rect') return d <= half ? bedZ : Infinity;
    if (shape === 'v') return bedZ + d / hv;
    if (shape === 'parabolic') { const top = half + depth * (hv || 2); return bedZ + depth * (d / Math.max(0.05, top)) ** 2; }
    return d <= half ? bedZ : bedZ + (d - half) / hv; // trapezoid
  }
  function evalChannel(G, cur, op) {
    const p = op.params, warnings = [], { St, bed, down, adverse } = channelProfile(G, cur, op), L = St.Lx.L, wf = widthFn(p, 'width'), shape = p.shape || 'trapezoid', lim = num(p.tieLimit) ? p.tieLimit : 60;
    let maxCut = 0, perched = 0, maxW = 0; for (let q = 0; q < St.n; q++) { const c = St.ground[q] - bed[q]; if (c > maxCut) maxCut = c; if (c < TOUCH) perched += St.ds; const w = wf(q / Math.max(1, St.n - 1)); if (w > maxW) maxW = w; }
    const hvMax = shape === 'rect' ? 0 : Math.max(p.leftHV || 2, p.rightHV || 2), b = bounds(op.pts), nl = {}, hvEnd = ((p.leftHV || 2) + (p.rightHV || 2)) / 2;
    // A bed narrower than a terrain cell would fall between the samples and vanish: it is cut one cell wide, and says so.
    const minHalf = shape === 'v' || shape === 'parabolic' ? 0 : 0.5 * Math.max(G.cx, G.cz);
    const R = grow(G, cur, shape === 'rect' ? maxW / 2 + 2 * Math.max(G.cx, G.cz) : lim, maxW / 2 + maxCut * hvMax * 1.6 + 3 * Math.max(G.cx, G.cz), (reach) => {
    const box = boxOf(G, b[0], b[1], b[2], b[3], reach + Math.max(G.cx, G.cz)); if (!box) return null;
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = copyBox(G, cur, box), ring = new Uint8Array(out.length);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = xOf(G, i), z = zOf(G, j); nearLine(St.Lx, x, z, nl); if (nl.d > reach) continue;
      const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i], f = nl.s / Math.max(1e-9, L), half = Math.max(wf(f) / 2, minHalf), bz = atS(St, bed, nl.s), dep = Math.max(0.01, atS(St, St.smooth, nl.s) - bz);
      const hv = nl.end ? hvEnd : nl.side > 0 ? p.leftHV : p.rightHV, zs = nl.end && shape === 'rect' ? Infinity : sectionZ(shape, bz, nl.d, half, hv, dep);
      if (zs < ex) { out[o] = zs; if (nl.d > reach - 1.5 * Math.max(G.cx, G.cz)) ring[o] = 1; }
    }
    return { box, out, ring }; });
    if (!R) return { box: null, warnings }; const { box, out, ring } = R;
    if (minHalf && maxW < 2 * minHalf - 1e-6) warnings.push({ code: 'narrow', text: `The bed (${maxW.toFixed(2)} m) is narrower than a terrain cell (${(2 * minHalf).toFixed(2)} m): it is cut one cell wide, the finest this surface can hold. Volumes are for that width.` });
    if (shape !== 'rect') daylightCheck(G, box, cur, out, lim, ring, warnings, 'The channel bank'); else if (maxCut > 0.3) warnings.push({ code: 'vertical', text: `A rectangular trench has vertical walls, here up to ${maxCut.toFixed(2)} m high.` });
    if (perched > 2 * St.ds) warnings.push({ code: 'perched', text: `Along ${perched.toFixed(0)} m of the line the bed is at or above the existing terrain, so nothing is cut there. Lower the bed or shorten the line.` });
    if (adverse > 0) warnings.push({ code: 'adverse', text: `The bed rises in the direction of flow along about ${adverse.toFixed(0)} m: water will stand there. Turn on "hold a continuous fall" or set a grade.` });
    if (p.profile === 'grade' && p.gradePct < 0) warnings.push({ code: 'uphill', text: 'The grade is negative: the bed rises from the start of the line to its end.' });
    for (const [k, v] of [['left', p.leftHV], ['right', p.rightHV]]) if (shape !== 'rect' && num(v) && v < 1) warnings.push({ code: 'steep', text: `The ${k} bank ${v}:1 is steeper than 1:1. It is drawn as asked; bank stability is not assessed here.` });
    return { box, out, warnings, meta: { lengthM: L, maxCutM: maxCut, bedStart: bed[0], bedEnd: bed[St.n - 1], fallsToward: down ? 'end' : 'start', gradePct: L > 0 ? (bed[0] - bed[St.n - 1]) / L * 100 : 0 } };
  }

  /* ------------------------------------------------------------------ berm / ridge */
  function bermProfile(G, cur, op) {
    const p = op.params, St = stations(G, cur, op.pts, Math.max(3, 2 * (p.crestWidth || 0) + 2)), crest = new Float64Array(St.n), L = St.Lx.L, tl = p.ends === 'taper' ? Math.max(St.ds, num(p.taper) ? p.taper : 3 * (p.height || 1)) : 0;
    for (let q = 0; q < St.n; q++) { const s = L * q / Math.max(1, St.n - 1), ramp = tl ? sstep(Math.min(s, L - s) / tl) : 1; crest[q] = p.mode === 'elevation' ? lerp(St.smooth[q], Math.max(St.smooth[q], p.crestElev), ramp) : St.smooth[q] + p.height * ramp; }
    return { St, crest };
  }
  function evalBerm(G, cur, op) {
    const p = op.params, warnings = [], { St, crest } = bermProfile(G, cur, op), L = St.Lx.L, lim = num(p.tieLimit) ? p.tieLimit : 60, half = (p.crestWidth || 0) / 2;
    let maxH = 0, low = 0; for (let q = 0; q < St.n; q++) { const h = crest[q] - St.ground[q]; if (h > maxH) maxH = h; if (p.mode === 'elevation' && p.crestElev < St.ground[q] + TOUCH) low += St.ds; }
    const hvMax = Math.max(p.leftHV, p.rightHV), b = bounds(op.pts), nl = {}, hvEnd = (p.leftHV + p.rightHV) / 2, round = p.ends === 'round';
    const R = grow(G, cur, lim, half + maxH * hvMax * 1.6 + 3 * Math.max(G.cx, G.cz), (reach) => {
    const box = boxOf(G, b[0], b[1], b[2], b[3], reach + Math.max(G.cx, G.cz)); if (!box) return null;
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = copyBox(G, cur, box), ring = new Uint8Array(out.length);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = xOf(G, i), z = zOf(G, j); nearLine(St.Lx, x, z, nl); if (nl.d > reach || (nl.end && !round)) continue; // taper and blunt ends stop square at the last station
      const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i], cz = atS(St, crest, nl.s), hv = nl.end ? hvEnd : nl.side > 0 ? p.leftHV : p.rightHV, zs = nl.d <= half ? cz : cz - (nl.d - half) / hv;
      if (zs > ex) { out[o] = zs; if (nl.d > reach - 1.5 * Math.max(G.cx, G.cz)) ring[o] = 1; }
    }
    return { box, out, ring }; });
    if (!R) return { box: null, warnings }; const { box, out, ring } = R;
    daylightCheck(G, box, cur, out, lim, ring, warnings, 'The berm slope');
    if (p.ends === 'blunt' && maxH > 0.3) warnings.push({ code: 'vertical', text: `Blunt ends stop the berm square: each end is a vertical face up to ${maxH.toFixed(2)} m high. Tapered or rounded ends meet the terrain.` });
    if (low > 2 * St.ds) warnings.push({ code: 'low', text: `Along ${low.toFixed(0)} m of the line the terrain is already at or above the crest elevation, so nothing is built there.` });
    for (const [k, v] of [['left', p.leftHV], ['right', p.rightHV]]) if (v < 1) warnings.push({ code: 'steep', text: `The ${k} slope ${v}:1 is steeper than 1:1. It is drawn as asked; slope stability is not assessed here.` });
    return { box, out, warnings, meta: { lengthM: L, maxHeightM: maxH, baseWidthM: 2 * half + maxH * (p.leftHV + p.rightHV) } };
  }

  /* ------------------------------------------------------------------ pond / depression */
  function evalPond(G, cur, op) {
    const p = op.params, pts = op.pts, warnings = [], rn = {}, embank = p.embank !== false, O = p.overflowElev, crest = O + (embank ? (num(p.freeboard) ? p.freeboard : 0.3) : 0), hv = p.sideHV, outerHV = num(p.outerHV) ? p.outerHV : 3, lim = num(p.tieLimit) ? p.tieLimit : 60;
    const b = bounds(pts), cell = Math.max(G.cx, G.cz);
    // Lowest ground on the outline: where the embankment is tallest, and where a spillway goes if none is placed.
    const edge = densify(pts.concat([pts[0]]), Math.min(G.cx, G.cz)); let lowE = Infinity, lowP = edge[0], maxFill = 0;
    let maxBank = 0; for (const q of edge) { const v = sample(G, cur, q[0], q[1]); if (v < lowE) { lowE = v; lowP = q; } if (crest - v > maxFill) maxFill = crest - v; if (v - crest > maxBank) maxBank = v - crest; }
    const spillLen = embank ? Math.min(lim, 80) : 0; let deepest = Infinity, maxIn = 0, din = null;
    const R = grow(G, cur, lim, Math.max(embank ? maxFill : 0, maxBank) * outerHV * 1.3 + 4 * cell, (reach) => { deepest = Infinity; maxIn = 0;
    const box = boxOf(G, b[0], b[1], b[2], b[3], Math.max(reach, spillLen) + cell); if (!box) return null;
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = copyBox(G, cur, box), ring = new Uint8Array(out.length); din = new Float32Array(out.length).fill(-1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = xOf(G, i), z = zOf(G, j), o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i]; nearRing(pts, x, z, rn);
      if (rn.inside) { const t = Math.max(p.bottomElev, crest - rn.d / hv); din[o] = rn.d; if (rn.d > maxIn) maxIn = rn.d; if (t < ex || embank) { out[o] = t; } if (out[o] < deepest) deepest = out[o]; continue; }
      if (rn.d > reach) continue;
      // Beside the basin: an embankment falling away where the ground is below the rim, a cut bank rising where it is above.
      if (ex >= crest) { const zs = crest + rn.d / outerHV; if (zs < ex) { out[o] = zs; if (rn.d > reach - 1.5 * cell) ring[o] = 1; } }
      else if (embank) { const zs = crest - rn.d / outerHV; if (zs > ex) { out[o] = zs; if (rn.d > reach - 1.5 * cell) ring[o] = 1; } }
    }
    return { box, out, ring }; });
    if (!R) return { box: null, warnings }; const { box, out, ring } = R, [i0, j0, i1, j1] = box, bw = i1 - i0 + 1;
    if (maxBank > 1) warnings.push({ code: 'bank', text: `The terrain on the outline stands up to ${maxBank.toFixed(1)} m above the rim: the basin is cut into the slope, with a cut bank at ${outerHV}:1 behind it. Raise the overflow, or move the basin to flatter ground, if that is not intended.` });
    // The spillway: a notch through the rim at the overflow elevation, falling 2 % outward until it meets the ground.
    let spill = null;
    if (embank) {
      const want = op.spill && num(op.spill[0]) ? op.spill : lowP; nearRing(pts, want[0], want[1], rn); const Q = [rn.x, rn.z];
      // outward normal at Q: step off the outline both ways along the offset from the centroid and keep the outside one
      let cxm = 0, czm = 0; for (const q of pts) { cxm += q[0]; czm += q[1]; } cxm /= pts.length; czm /= pts.length;
      let nx = Q[0] - cxm, nz = Q[1] - czm; { // refine with the local edge normal
        let bd = Infinity, ex2 = 0, ez2 = 0; for (let a = 0, c = pts.length - 1; a < pts.length; c = a++) { const dx = pts[a][0] - pts[c][0], dz = pts[a][1] - pts[c][1], l2 = dx * dx + dz * dz || 1, t = clamp(((Q[0] - pts[c][0]) * dx + (Q[1] - pts[c][1]) * dz) / l2, 0, 1), d = Math.hypot(Q[0] - pts[c][0] - dx * t, Q[1] - pts[c][1] - dz * t); if (d < bd) { bd = d; ex2 = dx; ez2 = dz; } }
        let ax = ez2, az = -ex2; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; if (nearRing(pts, Q[0] + ax * cell * 0.6, Q[1] + az * cell * 0.6, {}).inside) { ax = -ax; az = -az; } nx = ax; nz = az; }
      const sw = Math.max(cell, num(p.spillWidth) ? p.spillWidth : 2), inL = (crest - O) * hv + cell; let endAt = -1;
      // how far out until the ground is below the sill line
      for (let a = 0; a <= spillLen; a += cell * 0.5) { if (!inside(G, Q[0] + nx * a, Q[1] + nz * a)) break; if (sample(G, cur, Q[0] + nx * a, Q[1] + nz * a) <= O - 0.02 * a + TOUCH && a > 0) { endAt = a; break; } }
      const outL = endAt < 0 ? spillLen : endAt;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = xOf(G, i), z = zOf(G, j), ax = (x - Q[0]) * nx + (z - Q[1]) * nz; if (ax < -inL || ax > outL) continue; const lat = Math.abs((x - Q[0]) * nz - (z - Q[1]) * nx), o = (j - j0) * bw + i - i0;
        const sill = O - 0.02 * Math.max(0, ax) + Math.max(0, lat - sw / 2) / 2; if (sill < out[o] && lat < sw / 2 + (crest - O) * 2 + cell) out[o] = sill;
      }
      spill = { at: Q, dir: [nx, nz], lengthM: outL, daylights: endAt >= 0 };
      if (endAt < 0) warnings.push({ code: 'spill', text: `The spillway does not reach ground below the overflow elevation within ${spillLen.toFixed(0)} m: overflow would pond at its end. Move the spill point toward lower ground or lower the overflow.` });
    }
    // Storage to the overflow elevation, by the cells the basin actually has.
    let stor = 0, area = 0; for (let o = 0; o < out.length; o++) if (din[o] >= 0 && out[o] < O) { stor += O - out[o]; area++; } stor *= G.cx * G.cz; area *= G.cx * G.cz;
    if (deepest > p.bottomElev + 0.05 && Number.isFinite(deepest)) warnings.push({ code: 'no-floor', text: `The inside slopes (${hv}:1) meet before reaching the floor: the basin is ${(deepest - p.bottomElev).toFixed(2)} m shallower than asked (deepest point ${deepest.toFixed(2)} m). Widen the outline, steepen the slopes or raise the floor.` });
    if (!embank && lowE < O - TOUCH) warnings.push({ code: 'low-rim', text: `Without a rim, the outline's lowest ground (${lowE.toFixed(2)} m) is below the overflow elevation (${O.toFixed(2)} m): the basin will spill there, lower than asked. Turn on the rim embankment or lower the overflow.` });
    daylightCheck(G, box, cur, out, lim, ring, warnings, 'The slope outside the rim');
    if (hv < 2) warnings.push({ code: 'steep', text: `Inside slopes of ${hv}:1 are steep for a basin. They are drawn as asked; stability and safety are not assessed here.` });
    return { box, out, warnings, meta: { storageM3: stor, surfaceM2: area, maxDepthM: O - (Number.isFinite(deepest) ? Math.min(deepest, O) : O), crestElev: crest, overflowElev: O, spill, basin: true } };
  }

  /* ------------------------------------------------------------------ breaklines */
  const BREAK_KINDS = { divide: ['Drainage divide', 'raise'], crest: ['Berm crest', 'raise'], drain: ['Drain line / thalweg', 'lower'], 'channel-edge': ['Channel edge', 'both'], 'road-edge': ['Road edge', 'both'], generic: ['Breakline', 'both'] };
  function breakProfile(G, cur, op) {
    const p = op.params, St = stations(G, cur, op.pts, num(p.smoothLen) ? p.smoothLen : 4), zl = new Float64Array(St.n), L = St.Lx.L, off = num(p.offset) ? p.offset : 0;
    for (let q = 0; q < St.n; q++) zl[q] = (p.elev === 'ends' ? lerp(p.zStart, p.zEnd, q / Math.max(1, St.n - 1)) : St.smooth[q]) + off;
    if ((p.kind === 'drain') && p.fall !== false && p.elev !== 'ends') { if (zl[St.n - 1] <= zl[0]) for (let q = 1; q < St.n; q++) { if (zl[q] > zl[q - 1]) zl[q] = zl[q - 1]; } else for (let q = St.n - 2; q >= 0; q--) if (zl[q] > zl[q + 1]) zl[q] = zl[q + 1]; }
    return { St, zl };
  }
  function evalBreakline(G, cur, op, ctx) {
    const p = op.params, { St, zl } = breakProfile(G, cur, op), mode = (BREAK_KINDS[p.kind] || BREAK_KINDS.generic)[1], cell = Math.max(G.cx, G.cz), r = Math.max(cell * 0.75, p.blend || 0);
    const b = bounds(op.pts), box = boxOf(G, b[0], b[1], b[2], b[3], r + cell); if (!box) return { box: null, warnings: [] };
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, out = copyBox(G, cur, box), nl = {}, protect = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = xOf(G, i), z = zOf(G, j); nearLine(St.Lx, x, z, nl); if (nl.d > r || (nl.end && nl.d > cell * 0.75)) continue;
      const o = (j - j0) * bw + i - i0, ex = cur[j * G.w + i], t = atS(St, zl, nl.s), on = nl.d <= cell * 0.75, w = on ? 1 : 0.5 * (1 + Math.cos(Math.PI * nl.d / r));
      if (mode === 'raise' ? t > ex : mode === 'lower' ? t < ex : true) out[o] = ex + (t - ex) * w;
      if (on && p.protect !== false) protect.push(j * G.w + i);
    }
    return { box, out, warnings: [], protect, meta: { lengthM: St.Lx.L, kind: p.kind || 'generic' } };
  }

  /* ------------------------------------------------------------------ smooth · blend · restore */
  function blurBox(src, bw, bh, r) {
    const pass = (a, horiz) => { const o = new Float32Array(a.length), n = horiz ? bw : bh, m = horiz ? bh : bw;
      for (let l = 0; l < m; l++) { let s = 0; const at = (q) => horiz ? a[l * bw + clamp(q, 0, bw - 1)] : a[clamp(q, 0, bh - 1) * bw + l]; for (let q = -r; q <= r; q++) s += at(q);
        for (let q = 0; q < n; q++) { o[horiz ? l * bw + q : q * bw + l] = s / (2 * r + 1); s += at(q + r + 1) - at(q - r); } } return o; };
    let a = src; for (let k = 0; k < 3; k++) { a = pass(a, true); a = pass(a, false); } return a;
  }
  function evalSmooth(G, cur, op, ctx) {
    const p = op.params, pts = op.pts, mode = p.mode || 'smooth', strength = num(p.strength) ? clamp(p.strength, 0, 1) : 1, cell = Math.max(G.cx, G.cz), feather = Math.max(0, num(p.feather) ? p.feather : 2), rad = mode === 'smooth' ? p.radius : 0;
    const b = bounds(pts), box = boxOf(G, b[0], b[1], b[2], b[3], rad * 2 + 2 * cell); if (!box) return { box: null, warnings: [] };
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, bh = j1 - j0 + 1, out = copyBox(G, cur, box), rn = {}, wgt = new Float32Array(out.length), prot = ctx && ctx.protect, warnings = []; let held = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { nearRing(pts, xOf(G, i), zOf(G, j), rn); if (!rn.inside) continue; const o = (j - j0) * bw + i - i0; if (prot && prot[j * G.w + i] === 1) { held++; continue; } wgt[o] = strength * (feather > 0 ? sstep(rn.d / feather) : 1); }
    if (mode === 'restore') { const src = ctx && ctx.source; if (!src) return { box: null, warnings: [{ code: 'no-source', text: 'The source surface is not available to restore from.' }] }; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = (j - j0) * bw + i - i0; if (wgt[o]) out[o] = lerp(out[o], src[j * G.w + i], wgt[o]); } }
    else if (mode === 'blend') {
      // Interpolate the area from what bounds it: the ground outside and any protected breakline inside are held, and the
      // rest relaxes to the smooth (harmonic) surface between them. Gauss–Seidel with over-relaxation.
      const free = new Uint8Array(out.length); let n = 0; for (let o = 0; o < out.length; o++) { const i = o % bw, j = (o / bw) | 0; if (wgt[o] > 0 && i > 0 && j > 0 && i < bw - 1 && j < bh - 1) { free[o] = 1; n++; } }
      const relaxed = Float32Array.from(out), sweeps = clamp(Math.round(Math.sqrt(n) * 6), 40, 600), wr = 1.7;
      for (let it = 0; it < sweeps; it++) { let move = 0; for (let o = 0; o < relaxed.length; o++) { if (!free[o]) continue; const v = (relaxed[o - 1] + relaxed[o + 1] + relaxed[o - bw] + relaxed[o + bw]) / 4, d = (v - relaxed[o]) * wr; relaxed[o] += d; if (Math.abs(d) > move) move = Math.abs(d); } if (move < 2e-4) break; }
      for (let o = 0; o < out.length; o++) if (free[o]) out[o] = lerp(out[o], relaxed[o], strength);
    } else { const r = Math.max(1, Math.round(rad / cell / 1.7)), bl = blurBox(out, bw, bh, r); for (let o = 0; o < out.length; o++) if (wgt[o]) out[o] = lerp(out[o], bl[o], wgt[o]); }
    if (held) warnings.push({ code: 'held', text: `${held} cell${held === 1 ? '' : 's'} on protected breaklines were held as they are.` });
    return { box, out, warnings, meta: { areaM2: Math.abs(ringArea(pts)), mode } };
  }

  /* ------------------------------------------------------------------ relief: the lie of the land, re-seeded */
  /* A smooth value noise in [0, 1] (integer lattice, smoothstep between), and fBm of it. Pure arithmetic on the coordinates and a
   * seed, so an operation replays to the same surface everywhere. */
  function hash2(i, j, seed) { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  function valueNoise(x, z, seed) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
    const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed); return lerp(lerp(a, b, u), lerp(c, d, u), w); }
  function fbm2(x, z, seed, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let o = 0; o < (oct || 4); o++) { s += a * (valueNoise(x * f, z * f, seed + o * 101) - 0.5) * 2; n += a; a *= 0.5; f *= 2.03; } return s / n; }
  /** The RELIEF operation (the Scene Editor's Terrain ▸ Shuffle): low hills and hollows over the whole square, `amp` metres either
   *  way at most, of about `size` metres across, from `seed`. It ADDS to the surface it is given, so it sits under (before) the
   *  sculpting that follows it in the list and a shuffle changes only the swells. params: { seed, amp, size }. */
  function reliefAt(x, z, p) { const s = Math.max(5, num(p.size) ? p.size : 120); return (num(p.amp) ? p.amp : 0) * (fbm2(x / s + 17.3, z / s - 4.1, (p.seed >>> 0) || 1, 4) * 0.85 + 0.15 * fbm2(x / (s * 0.31), z / (s * 0.31), ((p.seed >>> 0) || 1) + 7, 2)); }
  function evalRelief(G, cur, op) {
    const p = op.params || {}, box = [0, 0, G.w - 1, G.h - 1], out = new Float32Array(G.w * G.h); if (!(Math.abs(p.amp) > 0)) { out.set(cur); return { box, out, warnings: [], meta: { amp: 0 } }; }
    for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) out[j * G.w + i] = cur[j * G.w + i] + reliefAt(xOf(G, i), zOf(G, j), p);
    return { box, out, warnings: [], meta: { amp: p.amp, size: p.size, seed: p.seed } };
  }

  /* ------------------------------------------------------------------ form: a whole landform under the scene */
  /* The Scene Editor's templates (sceneland.js TEMPLATES) start a scene on a LANDFORM rather than a level site: an island in
   * its sea, a cove under cliffs, a lake in a ring of hills, a ridge, dunes, terraces. Each is one operation over the whole
   * square, pure arithmetic on the coordinates and a seed like the relief, and it ADDS to the surface it is given, so it sits
   * under the relief and the sculpting. params: { kind, seed, amp (m, the high ground above the site's level), depth (m, the
   * low ground below it: what the scene's water then fills), half (m, half the square's side: the form is laid out on it) }.
   * u, v run -1 … 1 across the square; `d` is the distance from the middle with the outline pushed in and out by noise. */
  const FORMS = {
    island: { name: 'Island', about: 'High ground in the middle, falling to a shore all round' },
    islet: { name: 'Islet', about: 'A small round rise in a wide shallow' },
    cove: { name: 'Cove', about: 'A cliffed headland wrapped round a sheltered bay' },
    lake: { name: 'Lake basin', about: 'A hollow in the middle, ringed by hills' },
    range: { name: 'Mountain range', about: 'Sharp ridges and the valleys between them' },
    terraces: { name: 'Terraces', about: 'Stepped benches of weathered rock' },
    dunes: { name: 'Dunes', about: 'Long wind-laid ridges and dry hollows' },
    valley: { name: 'Valley', about: 'A flat floor winding between two sides' },
  };
  const sm = (a, b, v) => sstep(clamp((v - a) / (b - a), 0, 1));
  function formAt(x, z, p) {
    const half = Math.max(10, num(p.half) ? p.half : 125), A = num(p.amp) ? p.amp : 0, D = num(p.depth) ? p.depth : 0, seed = (p.seed >>> 0) || 1;
    const u = x / half, v = z / half, n1 = fbm2(u * 1.3 + 9.1, v * 1.3 - 3.7, seed, 4), n2 = fbm2(u * 3.1 - 5.3, v * 3.1 + 8.9, seed + 31, 3), d = Math.hypot(u, v) * (1 + 0.22 * n1) + 0.05 * n2;
    switch (p.kind) {
      case 'island': { const t = 1 - sm(0.4, 1.02, d); return -D + (D + A * (0.72 + 0.5 * n2)) * Math.pow(t, 1.25); }
      case 'islet': { const t = 1 - sm(0.12, 0.42, d), shelf = 1 - sm(0.3, 0.95, d); return -D + D * 0.55 * shelf + (D * 0.45 + A) * t * t; }
      case 'cove': { // a plateau over the far side and both arms; a round bay bitten out of the near side, behind a narrow mouth
        const bay = Math.hypot(u * 1.05, v - 0.32) * (1 + 0.16 * n1), back = sm(-0.05, 0.12, 0.5 - v + 0.2 * n1) , land = Math.min(sm(0.5, 0.6, bay), Math.max(back, sm(0.34, 0.44, Math.abs(u) + 0.1 * n2)));
        return -D + (D + A * (0.82 + 0.3 * n2)) * land + D * 0.5 * (1 - land) * sm(0.5, 0.1, bay); }
      case 'lake': { const bowl = sm(0.3, 0.72, d), far = sm(1.25, 0.8, d); return -D * (1 - bowl) + A * bowl * (0.55 + 0.45 * far) * (0.7 + 0.6 * Math.abs(n2)); }
      case 'range': { let r = 0, a = 0.5, f = 1.1, w = 0; for (let o = 0; o < 4; o++) { const q = 1 - Math.abs(fbm2(u * f + o * 13.1, v * f - o * 7.7, seed + o * 17, 2) * 2); r += a * q * q; w += a; a *= 0.5; f *= 2.1; }
        r /= w; return -D * 0.4 + (A + D * 0.4) * Math.pow(clamp(r * 1.25 - 0.08, 0, 1), 1.6) * (0.75 + 0.5 * (n1 * 0.5 + 0.5)); }
      case 'terraces': { const h = clamp(0.5 + 0.62 * n1 + 0.16 * n2, 0, 1), steps = 5, k = h * steps, fl = Math.floor(k), fr = k - fl; return -D * 0.3 + (A + D * 0.3) * (fl + sm(0.62, 0.96, fr)) / steps; }
      case 'dunes': { const ang = 0.55 + ((seed % 7) - 3) * 0.08, s = u * Math.cos(ang) + v * Math.sin(ang), c = -u * Math.sin(ang) + v * Math.cos(ang), ph = s * 9 + 1.6 * Math.sin(c * 2.3 + n1 * 3) + n1 * 2.2, saw = ph / (2 * Math.PI) - Math.floor(ph / (2 * Math.PI));
        const ridge = saw < 0.72 ? sm(0, 0.72, saw) : 1 - sm(0.72, 1, saw); return A * (ridge * (0.55 + 0.45 * (n2 * 0.5 + 0.5)) - 0.35) + A * 0.5 * n1; }
      case 'valley': { const axis = 0.34 * Math.sin(v * 2.4 + seed % 5) + 0.12 * n1, off = Math.abs(u - axis), side = sm(0.1, 0.62, off); return -D * (1 - sm(0, 0.16, off)) * 0.35 + A * side * (0.7 + 0.5 * (n2 * 0.5 + 0.5)) - D * 0.3 * (1 - side); }
      default: return 0;
    }
  }
  let formKept = null;
  function evalForm(G, cur, op) {
    const p = op.params || {}, box = [0, 0, G.w - 1, G.h - 1], out = new Float32Array(G.w * G.h); if (!FORMS[p.kind]) { out.set(cur); return { box, out, warnings: [], meta: {} }; }
    // Every stroke replays the list from the source, and the landform is the same each time: its field is kept (one, the last).
    const key = [G.w, G.h, xOf(G, 0), zOf(G, 0), xOf(G, G.w - 1), zOf(G, G.h - 1), p.kind, p.seed, p.amp, p.depth, p.half].join('|');
    if (!formKept || formKept.key !== key) { const f = new Float32Array(G.w * G.h); for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) f[j * G.w + i] = formAt(xOf(G, i), zOf(G, j), p); formKept = { key, f }; }
    const f = formKept.f; for (let k = 0; k < out.length; k++) out[k] = cur[k] + f[k];
    return { box, out, warnings: [], meta: { kind: p.kind, amp: p.amp, depth: p.depth, seed: p.seed } };
  }

  /* ------------------------------------------------------------------ the brush */
  const dabSpacing = (G, r) => Math.max(0.25 * r, Math.min(G.cx, G.cz) * 0.5);
  const dabFalloff = (d, r, hard) => d >= r ? 0 : d <= hard * r ? 1 : 1 - sstep((d - hard * r) / Math.max(1e-6, r - hard * r));
  /** One dab of the brush, written straight into `v` (the live stroke and the replay share this). */
  function applyDab(G, v, x, z, p, protect) {
    const r = p.radius, hard = clamp(num(p.hardness) ? p.hardness : 0.3, 0, 0.98), box = boxOf(G, x - r, z - r, x + r, z + r, 0); if (!box) return null;
    const amt = (p.depth || 0) * dabSpacing(G, r) / (r * (1 + hard)), k = clamp(num(p.strength) ? p.strength : 0.5, 0, 1), mode = p.mode || 'raise', [i0, j0, i1, j1] = box;
    const snap = mode === 'smooth' ? copyBox(G, v, [Math.max(0, i0 - 1), Math.max(0, j0 - 1), Math.min(G.w - 1, i1 + 1), Math.min(G.h - 1, j1 + 1)]) : null, si0 = Math.max(0, i0 - 1), sj0 = Math.max(0, j0 - 1), sw = Math.min(G.w - 1, i1 + 1) - si0 + 1, sh = Math.min(G.h - 1, j1 + 1) - sj0 + 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const f = dabFalloff(Math.hypot(xOf(G, i) - x, zOf(G, j) - z), r, hard); if (!f) continue; const q = j * G.w + i;
      if (mode === 'raise') v[q] += amt * f; else if (mode === 'lower') v[q] -= amt * f; else if (mode === 'flatten') v[q] += (p.target - v[q]) * Math.min(1, k * f);
      else if (mode === 'noise') v[q] += amt * f * 2 * (valueNoise((xOf(G, i) + (p.wx || 0)) / Math.max(1.2, r * 0.3), (zOf(G, j) + (p.wz || 0)) / Math.max(1.2, r * 0.3), 977) - 0.5); // roughen: a fixed field, so a replay is the same
      else { if (protect && protect[q] === 1) continue; let s = 0, c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a - si0, jj = j + b - sj0; if (ii < 0 || jj < 0 || ii >= sw || jj >= sh) continue; s += snap[jj * sw + ii]; c++; } v[q] += (s / c - v[q]) * k * f; }
    }
    return box;
  }
  function evalBrush(G, cur, op, ctx) {
    const p = op.params, r = p.radius, b = bounds(op.pts), cell = Math.max(G.cx, G.cz), box = boxOf(G, b[0], b[1], b[2], b[3], r + 2 * cell); if (!box) return { box: null, warnings: [] };
    // Dabs run on a full-size scratch only inside the stroke's box: copy the box out, run, copy the result back out.
    const [i0, j0, i1, j1] = box, bw = i1 - i0 + 1, bh = j1 - j0 + 1, L = makeGrid(copyBox(G, cur, box), bw, bh, (bw - 1) * G.cx, (bh - 1) * G.cz), ox = xOf(G, i0) + L.width / 2, oz = zOf(G, j0) + L.depth / 2;
    let lp = null; if (ctx && ctx.protect) { lp = new Uint8Array(bw * bh); for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) lp[j * bw + i] = ctx.protect[(j + j0) * G.w + i + i0] === 1 ? 1 : 0; }
    const pw = p.mode === 'noise' ? { ...p, wx: ox, wz: oz } : p; // the roughening field is the world's, wherever the scratch box lies
    for (const q of op.pts) applyDab(L, L.v, q[0] - ox, q[1] - oz, pw, lp);
    let out = L.v;
    if ((p.mode === 'raise' || p.mode === 'lower') && p.smooth > 0) { // optional: soften what the stroke changed
      const before = copyBox(G, cur, box), bl = blurBox(out, bw, bh, Math.max(1, Math.round(p.smooth * r * 0.35 / cell))), res = Float32Array.from(out);
      for (let o = 0; o < out.length; o++) { const ch = Math.abs(out[o] - before[o]); if (ch > EPS && !(lp && lp[o])) res[o] = lerp(out[o], bl[o], clamp(p.smooth, 0, 1) * Math.min(1, ch / 0.05)); } out = res; }
    return { box, out, warnings: [], meta: { dabs: op.pts.length } };
  }

  /* ------------------------------------------------------------------ evaluate · apply · replay */
  const EVAL = { form: evalForm, relief: evalRelief, brush: evalBrush, grade: evalPad, slope: evalPad, platform: evalPad, channel: evalChannel, berm: evalBerm, pond: evalPond, breakline: evalBreakline, smooth: evalSmooth };
  /**
   * Operations defined by other modules (watercourse.js): { kind: 'line'|'polygon'|'path', label, validate(G, op) → [errors],
   * evaluate(G, cur, op, ctx) → { box, out, warnings, meta, protect }, ownSinks (true when the module classifies the closed
   * depressions it makes itself, e.g. a pool that is meant to hold water) }. They then replay, undo and export like the rest.
   */
  const EXT = {};
  function register(type, def) { EXT[type] = def; KIND[type] = def.kind || 'line'; LABEL[type] = def.label || type; EVAL[type] = def.evaluate; }
  /**
   * What an operation would do to the surface `cur` (never written). Returns { box, out (the new heights of the box),
   * warnings, errors, stats, meta, protect }. `ctx`: { source (the source heights), protect (Uint8Array: 1 a held cell, kept by every operation; 2 a road's carriageway (an evaluation's `ways`), which only a later road reads, to keep its curbs, sidewalks, ditches and slopes off it),
   * nodata(x, z) → true where the source is filled rather than measured }.
   */
  function evaluate(G, cur, op, ctx) {
    const errors = validate(G, op); if (errors.length) return { box: null, out: null, warnings: [], errors, stats: null, meta: {} };
    const r = EVAL[op.type](G, cur, op, ctx || {}); r.errors = []; r.meta = r.meta || {};
    if (!r.box) { r.stats = null; return r; }
    r.stats = stats(G, cur, r.out, r.box);
    // Guard: an operation may not produce a height that is not a number.
    for (let o = 0; o < r.out.length; o++) if (!Number.isFinite(r.out[o])) { r.errors.push('The operation produced an invalid elevation; nothing was changed.'); r.box = null; r.out = null; return r; }
    if (ctx && ctx.nodata && r.stats.areaM2 > 0) { const [i0, j0, i1, j1] = r.box, bw = i1 - i0 + 1; let nd = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(r.out[(j - j0) * bw + i - i0] - cur[j * G.w + i]) > EPS && ctx.nodata(xOf(G, i), zOf(G, j))) nd++;
      if (nd) r.warnings.push({ code: 'nodata', text: `${Math.round(nd * G.cx * G.cz).toLocaleString()} m² of this edit lies where the source has no measured elevation (water or NoData, filled at a level). Volumes there are against that fill, not against real terrain.` }); }
    if (op.type !== 'pond' && op.type !== 'brush' && op.type !== 'relief' && op.type !== 'form' && !(EXT[op.type] && EXT[op.type].ownSinks)) { const s = newSinks(G, cur, r.out, r.box); r.meta.sinks = s; if (s.cells) r.warnings.push({ code: 'sink', text: `This creates ${s.count} closed depression${s.count === 1 ? '' : 's'} that did not exist (${Math.round(s.areaM2).toLocaleString()} m², up to ${s.maxDepthM.toFixed(2)} m deep, about ${Math.round(s.storageM3).toLocaleString()} m³ to spill): water reaching it has no way out by gravity. If that is not intended, give it an outlet.` }); }
    return r;
  }
  /** Area, depths and volumes of a change: before → after over a box. Prism method (see the header). */
  function stats(G, before, after, box) {
    const A = G.cx * G.cz; let cut = 0, fill = 0, cells = 0, maxCut = 0, maxFill = 0;
    const [i0, j0, i1, j1] = box || [0, 0, G.w - 1, G.h - 1], bw = i1 - i0 + 1, win = box && after.length === bw * (j1 - j0 + 1) && after.length !== before.length;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = (win ? after[(j - j0) * bw + i - i0] : after[j * G.w + i]) - before[j * G.w + i]; if (Math.abs(d) <= EPS) continue; cells++; if (d < 0) { cut -= d; if (-d > maxCut) maxCut = -d; } else { fill += d; if (d > maxFill) maxFill = d; } }
    return { areaM2: cells * A, cutM3: cut * A, fillM3: fill * A, netM3: (fill - cut) * A, maxCutM: maxCut, maxFillM: maxFill, cellAreaM2: A };
  }
  /**
   * A design: the source plus operations, in order. `replay` is the whole definition of a design surface — the same source and
   * list give the same grid. Returns { values, protect, results } (results[i] = the i-th operation's evaluation, less `out`).
   */
  function replay(G, source, ops, ctx) {
    const values = Float32Array.from(source), protect = new Uint8Array(source.length), results = [], c = { ...(ctx || {}), source, protect };
    for (const op of ops) { const r = evaluate(G, values, op, c); if (r.box) { writeBox(G, values, r.box, r.out); if (r.protect) for (const k of r.protect) protect[k] = 1; if (r.ways) for (const k of r.ways) if (!protect[k]) protect[k] = 2; } results.push({ box: r.box, warnings: r.warnings, errors: r.errors, stats: r.stats, meta: r.meta }); }
    return { values, protect, results };
  }

  /* ------------------------------------------------------------------ depressions made by an edit */
  // Priority-Flood (Barnes et al. 2014) on a small window whose edge is open: what would have to fill before water left.
  function floodWindow(z, bw, bh) {
    const n = bw * bh, filled = new Float32Array(n), done = new Uint8Array(n); let hk = new Float64Array(1024), hv = new Int32Array(1024), hn = 0;
    const push = (k, v) => { if (hn === hk.length) { const K = new Float64Array(hn * 2), V = new Int32Array(hn * 2); K.set(hk); V.set(hv); hk = K; hv = V; } let i = hn++; while (i > 0) { const q = (i - 1) >> 1; if (hk[q] <= k) break; hk[i] = hk[q]; hv[i] = hv[q]; i = q; } hk[i] = k; hv[i] = v; };
    const pop = () => { const v = hv[0], k = hk[--hn], w = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = w; return v; };
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) if (i === 0 || j === 0 || i === bw - 1 || j === bh - 1) { const k = j * bw + i; filled[k] = z[k]; done[k] = 1; push(z[k], k); }
    while (hn) { const k = pop(), i = k % bw, j = (k / bw) | 0, fz = filled[k];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= bw || y >= bh) continue; const m = y * bw + x; if (done[m]) continue; done[m] = 1; filled[m] = z[m] <= fz ? fz : z[m]; push(filled[m], m); } }
    return filled;
  }
  /** Closed depressions present after an edit that were not there before (≥ 0.10 m deep, ≥ 4 m²), in the edit's window. */
  function newSinks(G, before, after, box, minDepth = 0.1, minAreaM2 = 4) {
    const pad = 6, i0 = Math.max(0, box[0] - pad), j0 = Math.max(0, box[1] - pad), i1 = Math.min(G.w - 1, box[2] + pad), j1 = Math.min(G.h - 1, box[3] + pad), wb = [i0, j0, i1, j1], bw = i1 - i0 + 1, bh = j1 - j0 + 1;
    const zb = copyBox(G, before, wb), za = Float32Array.from(zb), ow = box[2] - box[0] + 1; for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) za[(j - j0) * bw + i - i0] = after[(j - box[1]) * ow + i - box[0]];
    const fb = floodWindow(zb, bw, bh), fa = floodWindow(za, bw, bh), n = bw * bh, hit = new Uint8Array(n), A = G.cx * G.cz;
    for (let k = 0; k < n; k++) if (fa[k] - za[k] >= minDepth && fb[k] - zb[k] < minDepth * 0.5) hit[k] = 1;
    let count = 0, cells = 0, maxD = 0, stor = 0; const seen = new Uint8Array(n), st = [];
    for (let s = 0; s < n; s++) { if (!hit[s] || seen[s]) continue; let c = 0, d = 0, v = 0; st.push(s); seen[s] = 1;
      while (st.length) { const k = st.pop(), i = k % bw, j = (k / bw) | 0, dd = fa[k] - za[k]; c++; v += dd; if (dd > d) d = dd; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= bw || y >= bh) continue; const m = y * bw + x; if (hit[m] && !seen[m]) { seen[m] = 1; st.push(m); } } }
      if (c * A >= minAreaM2) { count++; cells += c; stor += v * A; if (d > maxD) maxD = d; } }
    return { count, cells, areaM2: cells * A, maxDepthM: maxD, storageM3: stor };
  }

  /* ------------------------------------------------------------------ layers: lifts and conceptual material layers */
  /**
   * Volumes by layer between the source and the design. CONCEPTUAL: a way to read the earthwork in slices, not a
   * construction or geotechnical specification.
   *   lifts     fill sliced from the existing ground up, cut sliced from the existing ground down, every `lift` metres
   *   layers    [{ name, thickness }] counted DOWN from the finished design surface, within fill only (a 0.15 m "topsoil"
   *             layer exists where there is fill, to the depth of the fill); what is left of the fill is `rest`
   */
  function layerVolumes(G, source, design, opt) {
    const A = G.cx * G.cz, lift = opt && opt.lift > 0 ? opt.lift : 0, layers = (opt && opt.layers) || [], fillL = [], cutL = [], lay = layers.map(() => 0); let rest = 0, total = 0; const sumT = layers.reduce((s, l) => s + Math.max(0, +l.thickness || 0), 0);
    for (let k = 0; k < design.length; k++) { const d = design[k] - source[k]; if (Math.abs(d) <= EPS) continue; const a = Math.abs(d), into = d > 0 ? fillL : cutL;
      if (lift) for (let q = 0, lo = 0; lo < a; q++, lo += lift) into[q] = (into[q] || 0) + Math.min(lift, a - lo) * A;
      if (d > 0) { total += d * A; let top = 0; for (let q = 0; q < layers.length; q++) { const t = Math.max(0, +layers[q].thickness || 0); lay[q] += clamp(d - top, 0, t) * A; top += t; } rest += Math.max(0, d - sumT) * A; } }
    return { lift, fillLifts: fillL, cutLifts: cutL, layers: layers.map((l, q) => ({ name: l.name, thickness: +l.thickness || 0, color: l.color, volumeM3: lay[q] })), restM3: rest, fillM3: total };
  }

  /* ------------------------------------------------------------------ sections and profiles */
  /** Heights of one or more surfaces along a line, every `ds` metres: [{ s, x, z, v: [h per surface] }]. */
  function profile(G, surfaces, pts, ds) {
    const Lx = lineIndex(pts), n = Math.max(2, Math.ceil(Lx.L / (ds || Math.min(G.cx, G.cz))) + 1), out = [];
    for (let q = 0; q < n; q++) { const s = Lx.L * q / (n - 1), [x, z] = pointAt(Lx, s); out.push({ s, x, z, v: surfaces.map((sv) => sample(G, sv, x, z)) }); }
    return out;
  }
  /** A cross-section at chainage `s` of a line, `half` metres each side (negative offsets are its right). */
  function crossSection(G, surfaces, pts, s, half, ds) {
    const Lx = lineIndex(pts), a = pointAt(Lx, Math.max(0, s - 0.5)), b = pointAt(Lx, Math.min(Lx.L, s + 0.5)), [x, z] = pointAt(Lx, s); let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = tz, nz = -tx; return profile(G, surfaces, [[x - nx * half, z - nz * half], [x + nx * half, z + nz * half]], ds).map((q) => ({ ...q, s: q.s - half }));
  }
  /** The design profile a line operation intends (bed, crest or breakline height) at its stations: [{ s, z }]. */
  function designProfile(G, cur, op) {
    const pr = op.type === 'channel' ? channelProfile(G, cur, op) : op.type === 'berm' ? bermProfile(G, cur, op) : op.type === 'breakline' ? breakProfile(G, cur, op) : null; if (!pr) return null;
    const arr = pr.bed || pr.crest || pr.zl, St = pr.St; return Array.from(arr, (z, q) => ({ s: St.Lx.L * q / Math.max(1, St.n - 1), z, ground: St.ground[q] }));
  }

  /* ------------------------------------------------------------------ flow routing on a surface, and what it means */
  const D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  /**
   * D8 flow routing on the surface AS IT IS: nothing filled, nothing breached. A cell with no lower neighbour is a pit and
   * its flow stops there (dir −1); cells on the window's edge drain off it (dir −2). Flat cells drain nowhere. This is the
   * "preserve depressions" answer: a pond, a wetland basin or a closed hollow keeps the water that reaches it.
   */
  function routeRaw(z, N, cx, cz) {
    const n = N * N, dir = new Int32Array(n), area = new Float64Array(n).fill(cx * cz), order = new Int32Array(n); let pits = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let best = 0, bk = -1;
      for (const [a, b] of D8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const s = (z[k] - z[y * N + x]) / Math.hypot(a * cx, b * cz); if (s > best) { best = s; bk = y * N + x; } }
      if (bk < 0) { if (i === 0 || j === 0 || i === N - 1 || j === N - 1) bk = -2; else pits++; } dir[k] = bk; }
    for (let k = 0; k < n; k++) order[k] = k; order.sort((a, b) => z[b] - z[a]); // high to low: donors before receivers
    for (let t = 0; t < n; t++) { const k = order[t], r = dir[k]; if (r >= 0) area[r] += area[k]; }
    return { dir, area, pits };
  }
  /**
   * The depressions of a surface, from its Priority-Flood fill: every connected patch the fill would raise by ≥ minDepth.
   * For each: area, deepest point, storage to the spill elevation (a GEOMETRIC capacity — how much the hollow holds before
   * it overflows — not a predicted water level), the spill elevation, and the overflow path from the spill onward.
   * `dirFilled` is the D8 receiver on the filled surface (hydrology.js `dir`).
   */
  function depressions(z, filled, dirFilled, N, cx, cz, opt) {
    const n = N * N, minDepth = (opt && opt.minDepth) || 0.1, minArea = (opt && opt.minAreaM2) || 20, A = cx * cz, label = new Int32Array(n).fill(-1), list = [], st = [];
    for (let s = 0; s < n; s++) { if (label[s] !== -1 || !(filled[s] - z[s] >= minDepth)) continue; const cells = []; let deep = 0, pit = s, vol = 0, lvl = -Infinity; st.push(s); label[s] = -2;
      while (st.length) { const k = st.pop(), d = filled[k] - z[k], i = k % N, j = (k / N) | 0; cells.push(k); vol += d; if (d > deep) { deep = d; pit = k; } if (filled[k] > lvl) lvl = filled[k];
        for (const [a, b] of D8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const m = y * N + x; if (label[m] === -1 && filled[m] - z[m] >= minDepth) { label[m] = -2; st.push(m); } } }
      if (cells.length * A < minArea) continue; const id = list.length; for (const k of cells) label[k] = id;
      // The spill: follow the filled surface's flow from the pit until it leaves this depression.
      let k = pit, guard = 0, spill = -1; while (k >= 0 && guard++ < n) { const r = dirFilled[k]; if (r < 0) break; if (label[r] !== id) { spill = r; break; } k = r; }
      const path = []; k = spill; guard = 0; while (k >= 0 && guard++ < 4 * N) { path.push(k); k = dirFilled[k]; }
      list.push({ id, cells: cells.length, areaM2: cells.length * A, maxDepthM: deep, storageM3: vol * A, spillElev: lvl, pit, spill, path }); }
    for (let k = 0; k < n; k++) if (label[k] === -2) label[k] = -1;
    return { list, label };
  }
  /** Everything that drains to cell `k` (a pour point): a 0/1 mask and its area. */
  function catchment(dir, N, k, cellArea) {
    const n = N * N, st = new Uint8Array(n), mask = new Uint8Array(n), chain = []; let cells = 0; st[k] = 1;
    for (let s = 0; s < n; s++) { if (st[s]) continue; let c = s; chain.length = 0; while (c >= 0 && !st[c]) { chain.push(c); st[c] = 3; c = dir[c]; } const v = c >= 0 && st[c] === 1 ? 1 : 2; for (const q of chain) st[q] = v; }
    for (let q = 0; q < n; q++) if (st[q] === 1) { mask[q] = 1; cells++; }
    return { mask, cells, areaM2: cells * cellArea };
  }
  /** Each cell's terminal (where its water ends up in the window): basin labels, with each basin's area. */
  function basins(dir, N, cellArea) {
    const n = N * N, label = new Int32Array(n).fill(-1), chain = [], areas = [];
    for (let s = 0; s < n; s++) { if (label[s] >= 0) continue; let c = s; chain.length = 0; while (c >= 0 && label[c] === -1) { chain.push(c); label[c] = -3; c = dir[c]; }
      let id; if (c >= 0 && label[c] >= 0) id = label[c]; else { id = areas.length; areas.push(0); } for (const q of chain) label[q] = id; areas[id] += chain.length * cellArea; }
    return { label, areas };
  }
  /** Divides: the edges between basins that are both at least `minM2`, as segments [x0, z0, x1, z1] in grid coordinates. */
  function divides(B, N, minM2) {
    const segs = [], big = (k) => B.areas[B.label[k]] >= minM2;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (!big(k)) continue;
      if (i < N - 1 && B.label[k + 1] !== B.label[k] && big(k + 1)) segs.push(i + 0.5, j - 0.5, i + 0.5, j + 0.5);
      if (j < N - 1 && B.label[k + N] !== B.label[k] && big(k + N)) segs.push(i - 0.5, j + 0.5, i + 0.5, j + 0.5); }
    return segs;
  }
  /** D8 receivers on a surface that already drains (a Priority-Flood + ε fill): −1 where nothing is lower (the window's outlets). */
  function d8(z, N, cx, cz) { const dir = new Int32Array(N * N).fill(-1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let best = 0, bk = -1; for (const [a, b] of D8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= N || y >= N) continue; const s = (z[k] - z[y * N + x]) / Math.hypot(a * cx, b * cz); if (s > best) { best = s; bk = y * N + x; } } dir[k] = bk; }
    return dir; }
  /** Drainage paths: every cell carrying at least `minM2`, joined to its receiver. Segments in grid indices [k, receiver]. */
  function flowPaths(dir, area, N, minM2) { const segs = []; for (let k = 0; k < N * N; k++) if (area[k] >= minM2 && dir[k] >= 0) segs.push(k, dir[k]); return segs; }
  function pathFrom(dir, k, max) { const p = []; let g = 0; while (k >= 0 && g++ < max) { p.push(k); k = dir[k]; } return p; }
  /**
   * Bring a change made on the surface grid down to a coarser analysis grid. Each analysis node takes the change of LARGEST
   * MAGNITUDE within three-quarters of a cell of it, not the average: a ditch narrower than an analysis cell is still a
   * ditch to the flow routing, and a berm is still a barrier. (An average would thin both away.)
   */
  function deltaToAnalysis(G, source, design, N) {
    const out = new Float32Array(N * N), fx = (G.w - 1) / (N - 1), fz = (G.h - 1) / (N - 1), rx = fx <= 1 ? 0 : Math.ceil(0.75 * fx), rz = fz <= 1 ? 0 : Math.ceil(0.75 * fz); let any = false; // a surface no finer than the analysis grid is taken node for node
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const ci = Math.round(i / (N - 1) * (G.w - 1)), cj = Math.round(j / (N - 1) * (G.h - 1)); let best = 0;
      for (let b = Math.max(0, cj - rz); b <= Math.min(G.h - 1, cj + rz); b++) for (let a = Math.max(0, ci - rx); a <= Math.min(G.w - 1, ci + rx); a++) { const d = design[b * G.w + a] - source[b * G.w + a]; if (Math.abs(d) > Math.abs(best)) best = d; }
      if (Math.abs(best) > EPS) { out[j * N + i] = best; any = true; } }
    return any ? out : null;
  }

  return { VERSION, KIND, LABEL, BREAK_KINDS, EPS, TOUCH, register, makeGrid, sample, xOf, zOf, boxOf, copyBox, writeBox, bounds, lineIndex, nearLine, nearRing, pointAt, ringArea, selfIntersects, simplify, densify,
    validate, evaluate, replay, stats, balancedElevation, applyDab, valueNoise, reliefAt, FORMS, formAt, dabSpacing, newSinks, layerVolumes, profile, crossSection, designProfile,
    routeRaw, d8, depressions, catchment, basins, divides, flowPaths, pathFrom, deltaToAnalysis, grow, daylightCheck, floodWindow };
});
