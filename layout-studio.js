/* OZONE — the LAYOUT STUDIO: branded sheets drawn from the project (classic script after workspace.js). The sheet itself —
 * its pages, templates, frames and the SVG it is drawn as — is sheet.js's (pure); this module reads the project for it,
 * renders the pictures it holds, edits it and exports it.
 *
 *   WHAT A SHEET READS   Nothing is copied onto a sheet. Each time it is drawn it reads the design surface and the source
 *                        (earthworks.js) along the sheet's LINE for its profile and sections, the earthworks' own report
 *                        for its quantities, the project record for its title block, and the plan layers as they are.
 *                        A sheet opened next week shows the design as it is next week.
 *   THE PLAN FRAME       is RE-RENDERED for the page, never a screenshot of the plan view: the ground in metres through one
 *                        transform (centre, scale 1:N, rotation) onto a canvas sized by the output's dots per inch. The
 *                        preview and the export are the same drawing at two resolutions. It is a picture in every output;
 *                        its frame, grid ticks, scale bar and north arrow are vector.
 *   PROFILE AND SECTIONS are sampled from the SURFACES, not from one tool's template: the ground is the source terrain and
 *                        the design is the design surface, read along the line and across it. So a road, a watercourse, a
 *                        channel, a berm or a breakline all make a plan-and-profile sheet, and what is drawn is what was
 *                        built into the surface. A watercourse adds its bankfull and water lines.
 *   STATIONS AND WATER   A plan that follows a line ticks the stations its sheet draws — the cross-sections' own where the
 *                        sheet has them — and hands their places to sheet.js, which labels them as vector type, thinned
 *                        so they never touch. A section or profile shows the water level of a designed waterbody or
 *                        watercourse where it stands above the design surface.
 *   A STRIP SET          lays one line out over as many plan-and-profile sheets as the scale needs, each plan turned to run
 *                        along its stretch, with match lines (sheet.js stripPlan).
 *   EXPORT               PDF (vector type and linework, embedded Lato and Oswald; jsPDF and svg2pdf are loaded when first
 *                        asked for), SVG, PNG. Every export says the dots per inch its pictures were rendered at.
 *
 * Sheets are kept on the project record (project.js) — a list, newest first.
 */
(function () {
  const SH = window.HRDEMSheet, U = window.OzUI, VT = window.ViewTabs, PM = window.HRDEMProject; if (!SH || !U || !VT || !window.Project) return;
  const el = U.el, SC = window.HRDEMSculpt, EW = () => window.Earthworks, P = () => Project.current();
  const L = { cache: new Map(), fonts: null, brand: null, ver: 0, hill: null, hillKey: '', open: new Map() };
  const sheets = () => (P() ? P().sheets : []), find = (id) => sheets().find((s) => s.id === id);
  const bump = () => { L.ver++; }; window.addEventListener('ozone-layers', bump); window.addEventListener('ozone-project', bump);
  const E = () => (EW() ? EW().state : null), ready = () => !!(E() && E().G && E().source && E().design);

  /* ---------------------------------------------------------------- what the project says: lines, surfaces, quantities */
  const KIND = () => (SC ? SC.KIND : {}), label = (op, i) => `${i + 1} · ${(SC && SC.LABEL[op.type]) || op.type}${op.params && op.params.name ? ' — ' + op.params.name : ''}`;
  function designs() { const st = E(); return st ? st.ops.map((op, i) => ({ i, op, type: op.type, label: label(op, i), line: KIND()[op.type] === 'line' || op.type === 'brush' })).filter((d) => !d.op.visual) : []; }
  const lineDesigns = () => designs().filter((d) => d.line && d.op.pts && d.op.pts.length > 1);
  /** The line a sheet follows: the designed centreline where the tool made one (a road's, a watercourse's), else the drawn points, a point a metre. */
  function alignment(i) {
    const st = E(), op = st && st.ops[i]; if (!op || !op.pts || op.pts.length < 2) return null; let line = null;
    const res = op.type === 'road' ? window.HRDEMRoad && HRDEMRoad.result(op) : op.type === 'watercourse' ? window.HRDEMWatercourse && HRDEMWatercourse.result(op) : null;
    if (res && res.A && res.A.n > 1) { line = []; for (let k = 0; k < res.A.n; k++) line.push([res.A.x[k], res.A.z[k]]); }
    else { line = [op.pts[0].slice(0, 2)]; for (let k = 1; k < op.pts.length; k++) { const a = op.pts[k - 1], b = op.pts[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d)); for (let j = 1; j <= n; j++) line.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); } }
    const s = SH.chain(line); return { i, op, res, name: label(op, i), line, s, L: s[s.length - 1] };
  }
  const bounds = (pts) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };
  const datum = () => (EW() && EW().datum ? EW().datum() : '');
  /** The standing water over a ground point: the level of a designed waterbody whose water reaches it, else not a number. */
  function pondLevelAt() {
    const st = E(), WB = window.HRDEMWaterbody, G = st && st.G, rs = []; if (WB && G) for (const op of st.ops) { if (op.type !== 'waterbody' || op.visual) continue; const r = WB.result(op); if (r && r.mask && r.cells && r.cells.length && Number.isFinite(r.level)) rs.push(r); }
    return (x, z) => { if (!rs.length) return NaN; const i = Math.round((x / G.width + 0.5) * (G.w - 1)), j = Math.round((z / G.depth + 0.5) * (G.h - 1)); if (i < 0 || j < 0 || i >= G.w || j >= G.h) return NaN; let L = NaN; for (const r of rs) if (r.mask[j * G.w + i] && !(L >= r.level)) L = r.level; return L; };
  }
  /** A watercourse's water surface at a station (its indicative hydraulics), else not a number. */
  function streamLevelAt(al) {
    let wr = null; if (al && al.op.type === 'watercourse' && al.res && window.HRDEMWatercourse) { try { wr = HRDEMWatercourse.profileRows(al.res, E().G, null).filter((r) => r.wse != null); } catch (e) { wr = null; } }
    return (s) => { if (!wr || wr.length < 2) return NaN; let j = 1; while (j < wr.length - 1 && wr[j].s < s) j++; const a = wr[j - 1], b = wr[j], t = clamp((s - a.s) / ((b.s - a.s) || 1), 0, 1); return a.wse + (b.wse - a.wse) * t; };
  }
  /** The stations a sections frame draws, and so the ones its sheet's plan ticks: every `step` from the frame's start, 80 at most. */
  function sectionStations(al, f) { const s0 = f.s0 != null ? f.s0 : 0, s1 = f.s1 != null ? f.s1 : al.L, step = Math.max(1, f.step || 20), out = []; for (let s = Math.ceil(s0 / step - 1e-9) * step; s <= Math.min(s1, al.L) + 1e-6 && out.length < 80; s += step) out.push(s); return out; }
  /** The stations a plan ticks along the sheet's line: its cross-sections' where the sheet has a sections frame, else every 20 m (100 m on a long line, 10 m or 5 m on a short one). */
  function planStations(sheet, al) { const sf = sheet.frames.find((q) => q.type === 'sections'); if (sf) return sectionStations(al, sf); const every = al.L > 3000 ? 100 : al.L < 60 ? 5 : al.L < 150 ? 10 : 20, out = []; for (let s = 0; s <= al.L + 1e-6; s += every) out.push(s); return out; }
  function profileData(al) {
    if (!al) return { note: lineDesigns().length ? 'Choose the line this sheet follows' : 'No road, watercourse or other line is designed on this terrain yet' }; if (!ready()) return { note: 'The design surface is not ready' };
    const st = E(), step = Math.max(0.5, al.L / 700), rows = [];
    for (let s = 0; ; s += step) { const at = Math.min(s, al.L), p = SH.pointAt(al.line, al.s, at); rows.push({ s: at, ground: SC.sample(st.G, st.source, p[0], p[1]), design: SC.sample(st.G, st.design, p[0], p[1]) }); if (at >= al.L) break; }
    const series = [];
    if (al.op.type === 'watercourse' && al.res && window.HRDEMWatercourse) { try { const wr = HRDEMWatercourse.profileRows(al.res, st.G, null), pick = (k) => { let j = 0; for (const r of rows) { while (j < wr.length - 2 && wr[j + 1].s < r.s) j++; const a = wr[j], b = wr[Math.min(j + 1, wr.length - 1)], t = clamp((r.s - a.s) / ((b.s - a.s) || 1), 0, 1); r[k] = a[k] != null && b[k] != null ? a[k] + (b[k] - a[k]) * t : NaN; } };
        pick('bankfull'); series.push({ key: 'bankfull', label: 'Bankfull', color: '#2f8f5f', dash: true }); if (wr.some((r) => r.wse != null)) { pick('wse'); series.push({ key: 'wse', label: 'Water surface', color: '#2a7fd0' }); } } catch (e) { console.warn('[layout] watercourse profile', e); } }
    if (al.op.type !== 'watercourse') { const pond = pondLevelAt(); let any = false; for (const r of rows) { const p = SH.pointAt(al.line, al.s, r.s), L = pond(p[0], p[1]); r.water = L > r.design ? L : NaN; if (L > r.design) any = true; } if (any) series.push({ key: 'water', label: SH.KEY.water.label, color: SH.KEY.water.color }); }
    return { name: al.name, rows, series, datum: /CGVD2013/.test(datum()) ? 'CGVD2013' : '' };
  }
  function sectionData(al, f) {
    if (!al) return { note: lineDesigns().length ? 'Choose the line this sheet follows' : 'No road, watercourse or other line is designed on this terrain yet' }; if (!ready()) return { note: 'The design surface is not ready' };
    const st = E(), P0 = al.res && al.res.P, half = f.half > 0 ? f.half : al.op.type === 'road' && P0 ? Math.ceil(P0.surfaceWidth / 2 + (P0.shoulderWidth || 0) + 10) : al.op.type === 'watercourse' && P0 ? Math.ceil((P0.bankfullWidth || 4) * 1.5 + 6) : 14;
    // span 'design': each section is read out to `reach` and kept as wide as the design changes the ground there (SH.designSpan)
    const fitted = f.span === 'design', reach = fitted ? (f.half > 0 ? f.half : Math.max(60, Math.min(250, Math.round(Math.max(S.width, S.depth) / 3)))) : half, out = [], dx = fitted ? Math.max(0.25, Math.min(0.5, reach / 60)) : Math.max(0.25, half / 60), pond = pondLevelAt(), stream = streamLevelAt(al);
    for (const s of sectionStations(al, f)) { const a = SH.pointAt(al.line, al.s, Math.max(0, s - 1)), b = SH.pointAt(al.line, al.s, Math.min(al.L, s + 1)), c = SH.pointAt(al.line, al.s, s), tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / tl, nz = -(b[0] - a[0]) / tl, pts = [];
      // offsets are + LEFT of the direction of stationing, as the Road Studio writes them; drawn left to right
      for (let o = -reach; o <= reach + 1e-9; o += dx) { const x = c[0] - nx * o, z = c[1] - nz * o; if (Math.abs(x) > S.width / 2 || Math.abs(z) > S.depth / 2) continue; const design = SC.sample(st.G, st.design, x, z), L = pond(x, z); pts.push({ o, ground: SC.sample(st.G, st.source, x, z), design, water: L > design ? L : NaN }); }
      // a watercourse's water: its surface at this station, over the channel the centreline lies in and no further
      const wse = stream(s); if (Number.isFinite(wse) && pts.length) { let m = 0; for (let q = 1; q < pts.length; q++) if (Math.abs(pts[q].o) < Math.abs(pts[m].o)) m = q; if (pts[m].design < wse) { for (let q = m; q >= 0 && pts[q].design < wse; q--) pts[q].water = wse; for (let q = m + 1; q < pts.length && pts[q].design < wse; q++) pts[q].water = wse; } }
      if (fitted && pts.length) { const [o0, o1] = SH.designSpan(pts, { min: Math.min(5, reach) }); out.push({ s, pts: pts.filter((p) => p.o >= o0 - 1e-9 && p.o <= o1 + 1e-9) }); } else out.push({ s, pts }); }
    return { name: al.name, sections: out };
  }
  const m3 = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-CA') : (+v).toFixed(1));
  function tableData(f, sheet) {
    if (f.kind === 'layers') { const ls = P().layers; return { title: 'Data layers', head: ['Layer', 'Source'], widths: [1.4, 1], rows: ls.map((l) => [l.name, l.credit || { arcgis: 'ArcGIS REST', 'arcgis-image': 'ArcGIS map service', wms: 'WMS', xyz: 'Map tiles', file: l.src.file || 'File', ogc: 'OGC API' }[l.src.type]]), note: ls.length ? '' : 'No data layers in this project' }; }
    if (f.kind === 'pins') { const pins = window.TerrainExplorer && TerrainExplorer.pins ? TerrainExplorer.pins() : []; return { title: 'Pins', head: ['Pin', 'Easting', 'Northing', 'Elev. (m)'], align: ['l', 'r', 'r', 'r'], widths: [1.2, 1, 1.1, 0.8], rows: pins.map((q) => [q.name, q.utm.easting.toFixed(1), q.utm.northing.toFixed(1), q.elev.toFixed(2)]), note: pins.length ? `UTM zone ${pins[0].utm.zone}${pins[0].utm.hemi}, NAD83(CSRS)` : 'No pins dropped' }; }
    let rep = null; try { rep = EW() && E().ops.length ? EW().report() : null; } catch (e) { rep = null; } if (!rep) return { title: 'Earthwork quantities', note: 'No earthworks on this terrain' };
    if (f.kind === 'design' && sheet.design != null && rep.operations[sheet.design]) { const o = rep.operations[sheet.design], m = o.meta || {}, s = o.stats || {}, rows = [];
      const add = (k, v) => { if (v != null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) rows.push([k, String(v)]); };
      add('Length', m.lengthM != null ? Math.round(m.lengthM) + ' m' : null); add('Start elevation', m.startElev != null ? m.startElev.toFixed(2) + ' m' : null); add('End elevation', m.endElev != null ? m.endElev.toFixed(2) + ' m' : null); add('Steepest grade', m.maxGradePct != null ? m.maxGradePct.toFixed(1) + ' %' : null); add('Tightest radius', m.minRadiusM != null && Number.isFinite(m.minRadiusM) ? Math.round(m.minRadiusM) + ' m' : null);
      add('Cut', s.cutM3 != null ? m3(s.cutM3) + ' m³' : null); add('Fill', s.fillM3 != null ? m3(s.fillM3) + ' m³' : null); add('Net (fill − cut)', s.netM3 != null ? m3(s.netM3) + ' m³' : null); add('Surfacing', m.surfacingM3 != null ? m3(m.surfacingM3) + ' m³' : null); add('Base', m.baseM3 != null ? m3(m.baseM3) + ' m³' : null); add('Changed ground', s.areaM2 != null ? U.fmtArea(s.areaM2) : null);
      return { title: o.label + ' — design data', head: ['Item', 'Value'], align: ['l', 'r'], widths: [1.3, 1], rows, note: (o.warnings || []).length ? `${o.warnings.length} check note${o.warnings.length === 1 ? '' : 's'}: ${o.warnings[0]}` : '' }; }
    const T = rep.totals; return { title: 'Earthwork quantities', head: ['Operation', 'Cut m³', 'Fill m³', 'Net m³'], align: ['l', 'r', 'r', 'r'], widths: [1.8, 1, 1, 1],
      rows: rep.operations.map((o) => [`${o.n} ${o.label}`, o.stats ? m3(o.stats.cutM3) : '', o.stats ? m3(o.stats.fillM3) : '', o.stats ? m3(o.stats.netM3) : '']), foot: ['Design surface, total', m3(T.cutM3), m3(T.fillM3), m3(T.netM3)],
      note: `Prism method on the ${rep.terrain.cellM[0].toFixed(2)} m surface grid: design − source. No bulking, shrinkage or compaction. Changed ground ${U.fmtArea(T.changedAreaM2)}; deepest cut ${T.deepestCutM.toFixed(2)} m, deepest fill ${T.deepestFillM.toFixed(2)} m.` };
  }
  function legendItems(sheet) {
    const items = [], plans = sheet.frames.filter((f) => f.type === 'plan'), any = (k) => plans.some((f) => f[k]);
    if (any('contours')) items.push({ label: 'Contour (index heavier)', kind: 'line', color: '#6b5a44', width: 0.3 });
    if (any('cutfill') && E() && E().ops.length) items.push({ label: 'Cut', kind: 'fill', fill: '#d9663a', color: '#a8431c' }, { label: 'Fill', kind: 'fill', fill: '#3a7fd9', color: '#1f5aa8' });
    if (any('designs')) { const ds = designs(), has = (t) => ds.some((d) => d.type === t); if (has('road')) items.push({ label: 'Road: travelled way and shoulders', kind: 'fill', fill: '#8c8577', color: '#4a463d', op: 0.9 }); if (has('watercourse')) items.push({ label: 'Watercourse: bankfull channel', kind: 'fill', fill: '#6fb7e6', color: '#1f6fae' }); if (has('waterbody') || has('pond')) items.push({ label: 'Waterbody', kind: 'fill', fill: '#8ecbf0', color: '#1f6fae' });
      if (ds.some((d) => !['road', 'watercourse', 'waterbody'].includes(d.type))) items.push({ label: 'Earthwork outline or line', kind: 'line', color: '#b3261e', width: 0.4, dash: true }); if (sheet.design != null) items.push({ label: 'Centreline and stations', kind: 'line', color: '#b3261e', width: 0.5 }); }
    if (any('water') && S.hydro) items.push({ label: 'Watercourse (modelled or mapped)', kind: 'line', color: '#2a7fd0', width: 0.4 });
    if (any('data') && window.DataLayers) { const ls = [...DataLayers.list()].reverse().filter((l) => l.visible); if (ls.length) items.push({ kind: 'head', label: 'Data layers' });
      for (const l of ls) { const R = DataLayers.runtime.get(l.id) || {}, t = R.parts && R.parts[0] ? R.parts[0].t : 'line'; if (l.kind === 'raster') { items.push({ label: l.name, kind: 'ramp', colors: ['#7fb0a0', '#c9cbb0', '#d9c49a'] }); continue; }
        const cls = Object.entries(l.style.classes || {}); if (l.style.classField && cls.length) { items.push({ kind: 'head', label: l.name }); for (const [k, col] of cls) items.push({ label: k, kind: t === 'polygon' ? 'fill' : t === 'point' ? 'point' : 'line', color: col, fill: col }); }
        else items.push({ label: l.name, kind: t === 'polygon' ? 'fill' : t === 'point' ? 'point' : 'line', color: l.style.color, fill: l.style.fill, op: Math.max(0.15, l.style.fillOpacity), dash: l.style.dash }); } }
    // what a profile or a section on this sheet draws: existing ground, design, cut and fill, and the water level where there is water
    if (sheet.design != null && sheet.frames.some((f) => f.type === 'profile' || f.type === 'sections')) { const ds = designs(); items.push({ kind: 'head', label: 'Profile and sections' }, ...SH.terrainKey((SH.SCHEMES[sheet.scheme] || SH.SCHEMES.fraxinus).ink, ds.some((d) => d.type === 'waterbody' || d.type === 'watercourse'))); }
    return items;
  }
  function coordInfo() {
    if (!S.georef) return { fn: (x, z) => [x, -z], horizontal: 'Synthetic terrain: positions are metres on a local plane about its centre, not a place', zone: null };
    const Pj = HRDEMGis.projector(S.origin[0], S.origin[1]), z0 = HRDEMGis.toUTM(S.origin[0], S.origin[1]);
    return { fn: (x, z) => { const [lon, lat] = Pj.toLonLat(x, z), u = HRDEMGis.toUTM(lat, lon, z0.zone); return [u.easting, u.northing]; }, horizontal: `Grid ticks are NAD83(CSRS) UTM zone ${z0.zone}${z0.hemi} metres. The plan is drawn on a local plane about ${S.origin[0].toFixed(5)}°, ${S.origin[1].toFixed(5)}°`, zone: z0.zone };
  }

  /* ---------------------------------------------------------------- rendering a plan frame */
  // A hillshade for PAPER: light, grey, lit from the north-west — the screen's is tinted for a dark interface.
  function paperHill() {
    const key = [S.source, S.origin && S.origin.join(','), S.width, S.depth, S.min, S.max, E() ? E().ops.length : 0, PlanView.state.terrainVer].join('|'); if (L.hill && L.hillKey === key) return L.hill;
    const R = clamp(Math.round(Math.max(S.width, S.depth) / 0.5), 512, 1400), h = new Float32Array((R + 2) * (R + 2)), cw = S.width / R, cd = S.depth / R;
    for (let j = -1; j <= R; j++) for (let i = -1; i <= R; i++) h[(j + 1) * (R + 2) + i + 1] = rawHeightAt(clamp((i + 0.5) * cw - S.width / 2, -S.width / 2, S.width / 2), clamp((j + 0.5) * cd - S.depth / 2, -S.depth / 2, S.depth / 2));
    const c = document.createElement('canvas'); c.width = c.height = R; const g = c.getContext('2d'), im = g.createImageData(R, R), Lt = [-0.5, 0.7071, -0.5];
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const at = (a, b) => h[(j + 1 + b) * (R + 2) + i + 1 + a], dx = (at(1, 0) - at(-1, 0)) / (2 * cw) * 1.8, dz = (at(0, 1) - at(0, -1)) / (2 * cd) * 1.8, n = 1 / Math.hypot(dx, 1, dz), sh = Math.max(0, (-dx * Lt[0] + Lt[1] - dz * Lt[2]) * n), v = 150 + 105 * Math.min(1, sh * 1.25), o = (j * R + i) * 4; im.data[o] = v; im.data[o + 1] = v; im.data[o + 2] = v * 0.985; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0); L.hill = c; L.hillKey = key; return c;
  }
  function cutFillCanvas() { const st = E(); if (!st || !st.ops.length || !ready()) return null; const G = st.G, c = document.createElement('canvas'); c.width = G.w; c.height = G.h; const g = c.getContext('2d'), im = g.createImageData(G.w, G.h); let any = false;
    for (let k = 0; k < G.w * G.h; k++) { const dv = st.design[k] - st.source[k]; if (Math.abs(dv) < 0.03) continue; const a = clamp(60 + Math.abs(dv) * 70, 60, 215), o = k * 4; if (dv < 0) { im.data[o] = 217; im.data[o + 1] = 102; im.data[o + 2] = 58; } else { im.data[o] = 58; im.data[o + 1] = 127; im.data[o + 2] = 217; } im.data[o + 3] = a; any = true; } if (!any) return null; g.putImageData(im, 0, 0); return c; }
  /** The view a plan frame takes: its centre, rotation and scale 1:N. */
  function planView(sheet, f) {
    const al = sheet.design != null ? alignment(sheet.design) : null, op = sheet.design != null && E() ? E().ops[sheet.design] : null; let cx = 0, cz = 0, ew = S.width, eh = S.depth, rot = f.rot || 0;
    if (f.focus === 'custom') { cx = f.cx; cz = f.cz; } else if (f.focus === 'design' && op && op.pts) { const b = bounds(al ? al.line : op.pts); cx = (b[0] + b[2]) / 2; cz = (b[1] + b[3]) / 2; ew = (b[2] - b[0]) * 1.25 + 30; eh = (b[3] - b[1]) * 1.25 + 30; }
    let N = f.scale > 0 ? f.scale : 0; if (!N) { const c = Math.abs(Math.cos(rot * Math.PI / 180)), s = Math.abs(Math.sin(rot * Math.PI / 180)); N = SH.fitScale(ew * c + eh * s, ew * s + eh * c, f.w, f.h); }
    return { cx, cz, rot, N, mPerMm: N / 1000, al };
  }
  async function imageryReady(ms = 9000) { PlanView.loadImagery(); const t0 = performance.now(); while (performance.now() - t0 < ms) { const im = PlanView.state.img; if (im && im.total && im.loaded + im.failed >= im.total) return im.loaded > 0; await new Promise((r) => setTimeout(r, 150)); } return !!(PlanView.state.img && PlanView.state.img.loaded); }
  async function renderPlan(sheet, f, dpi) {
    const v = planView(sheet, f), ppm0 = dpi / 25.4, cap = dpi > 150 ? 5200 : 2200, kcap = Math.min(1, cap / (Math.max(f.w, f.h) * ppm0)), ppm = ppm0 * kcap, W = Math.round(f.w * ppm), H = Math.round(f.h * ppm), k = ppm / v.mPerMm; // k: pixels per metre
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), lw = dpi / 96 * kcap; // lw: one CSS pixel of line at this output
    g.fillStyle = '#f4f5f2'; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H / 2); g.rotate(-v.rot * Math.PI / 180); g.scale(k, k); g.translate(-v.cx, -v.cz);
    const hw = S.width / 2, hd = S.depth / 2, parts = PlanView.parts(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.save(); g.beginPath(); g.rect(-hw, -hd, S.width, S.depth); g.clip();
    if (f.base === 'imagery' && S.origin && await imageryReady()) { g.drawImage(PlanView.state.img.canvas, -hw, -hd, S.width, S.depth); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.35; g.drawImage(paperHill(), -hw, -hd, S.width, S.depth); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    else if (f.base !== 'none') g.drawImage(paperHill(), -hw, -hd, S.width, S.depth); else { g.fillStyle = '#ffffff'; g.fillRect(-hw, -hd, S.width, S.depth); }
    if (f.paint && parts.paint) { g.globalAlpha = 0.5; g.imageSmoothingEnabled = false; g.drawImage(parts.paint, -hw, -hd, S.width, S.depth); g.imageSmoothingEnabled = true; g.globalAlpha = 1; }
    if (f.cutfill) { const cf = cutFillCanvas(); if (cf) g.drawImage(cf, -hw, -hd, S.width, S.depth); }
    if (f.water && parts.water) { g.globalAlpha = 0.85; g.drawImage(parts.water, -hw, -hd, S.width, S.depth); g.globalAlpha = 1; }
    let cont = null; if (f.contours) { cont = PlanView.contoursFor(+f.interval || 0); g.strokeStyle = f.base === 'imagery' ? '#fff4d2c8' : '#6b5a44b8'; g.lineWidth = 0.55 * lw / k; g.stroke(cont.minor); g.lineWidth = 1.2 * lw / k; g.stroke(cont.major); }
    if (f.water && S.hydro) { const Hh = S.hydro, stroke = (ls, col, w) => { g.strokeStyle = col; g.lineWidth = w * lw / k; g.lineJoin = 'round'; g.beginPath(); for (const l of ls) { g.moveTo(l[0][0], l[0][1]); for (let q = 1; q < l.length; q++) g.lineTo(l[q][0], l[q][1]); } g.stroke(); }; if (S.hyd && S.hyd.model && Hh.lines) stroke(Hh.lines, '#2a7fd0', 1.1); if (S.hyd && S.hyd.mapped && Hh.mappedLines) stroke(Hh.mappedLines, '#1c55b8', 1.7); }
    if (f.data && window.DataLayers) DataLayers.drawWorld(g, k, { lineScale: lw });
    if (f.designs) drawDesigns(g, k, lw, sheet, f, v);
    g.restore(); g.strokeStyle = '#1a2010'; g.lineWidth = 1.2 * lw / k; g.strokeRect(-hw, -hd, S.width, S.depth); g.restore();
    // type, upright whatever the frame's rotation: positions go through the same transform by hand
    const cr = Math.cos(-v.rot * Math.PI / 180), sr = Math.sin(-v.rot * Math.PI / 180), toPx = (x, z) => { const a = (x - v.cx) * k, b = (z - v.cz) * k; return [W / 2 + a * cr - b * sr, H / 2 + a * sr + b * cr]; }, fs = Math.max(8, 9.5 * lw);
    if (cont && f.labels) { g.font = `600 ${fs * 0.92}px Lato, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [x, z, lev] of cont.labels) { const [a, b] = toPx(x, z); if (a < 20 || b < 20 || a > W - 20 || b > H - 20) continue; const t = String(Math.round(lev * 10) / 10), w = g.measureText(t).width + fs * 0.5; g.fillStyle = '#f4f5f2e6'; g.fillRect(a - w / 2, b - fs * 0.62, w, fs * 1.24); g.fillStyle = '#4a3c2a'; g.fillText(t, a, b); } }
    if (f.data && f.labels && window.DataLayers) DataLayers.drawLabels(g, toPx, W, H, { size: fs, ink: '#14201a', halo: '#ffffffe6', font: 'Lato, system-ui, sans-serif' });
    if (f.designs && f.labels) labelDesigns(g, toPx, W, H, fs, sheet, f, v);
    // the stations along the sheet's line, in the frame's millimetres, for sheet.js to label. A label stands off the line to
    // its left; round a closed outline (a pond's) it stands outside.
    let stations = null; if (f.designs && v.al) { const al = v.al, e0 = al.line[0], e1 = al.line[al.line.length - 1], closed = KIND()[al.op.type] === 'polygon' || Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) < al.L * 0.12; let mx = 0, mz = 0; for (const q of al.line) { mx += q[0]; mz += q[1]; } const mid = toPx(mx / al.line.length, mz / al.line.length);
      stations = planStations(sheet, al).map((s) => { const a = SH.pointAt(al.line, al.s, Math.max(0, s - 0.5)), b = SH.pointAt(al.line, al.s, Math.min(al.L, s + 0.5)), c = SH.pointAt(al.line, al.s, s), pa = toPx(a[0], a[1]), pb = toPx(b[0], b[1]), pc = toPx(c[0], c[1]), d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1; let nx = (pb[1] - pa[1]) / d, ny = -(pb[0] - pa[0]) / d; if (closed && nx * (pc[0] - mid[0]) + ny * (pc[1] - mid[1]) < 0) { nx = -nx; ny = -ny; } return { s, x: pc[0] / ppm, y: pc[1] / ppm, nx, ny }; }); }
    const ci = coordInfo(), span = Math.max(f.w, f.h) * v.mPerMm, ticks = f.grid ? SH.edgeTicks(f, v, ci.fn, SH.niceStep(span, 5)) : [];
    return { href: c.toDataURL('image/jpeg', dpi > 150 ? 0.9 : 0.82), view: { cx: v.cx, cz: v.cz, mPerMm: v.mPerMm, rot: v.rot }, scale: v.N, rot: v.rot, ticks, stations, px: [W, H], dpi: Math.round(dpi * kcap), label: f.strip && f.s0 != null ? `STA ${SH.fmtSta(f.s0)} to ${SH.fmtSta(f.s1)}` : '' };
  }
  const path = (g, pts, close) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); if (close) g.closePath(); };
  function drawDesigns(g, k, lw, sheet, f, v) {
    const px = lw / k; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const d of designs()) { const op = d.op, hot = sheet.design === d.i; if (!op.pts || !op.pts.length) continue;
      if (op.type === 'road' && window.HRDEMRoad) { const r = HRDEMRoad.result(op); if (r) { const Pg = HRDEMRoad.polygons(r); path(g, Pg.roadway, true); g.fillStyle = '#b9b2a2'; g.fill(); path(g, Pg.way, true); g.fillStyle = r.P.surface === 'paved' ? '#55565a' : '#8c8577'; g.fill(); g.strokeStyle = '#3a372f'; g.lineWidth = 0.9 * px; g.stroke(); continue; } }
      if (op.type === 'watercourse' && window.HRDEMWatercourse) { const r = HRDEMWatercourse.result(op); if (r) { try { const Pg = HRDEMWatercourse.polygons(r), ring = Pg.bankfull || Pg.channel; if (ring && ring.length > 2) { path(g, ring, true); g.fillStyle = '#6fb7e6cc'; g.fill(); g.strokeStyle = '#1f6fae'; g.lineWidth = 0.9 * px; g.stroke(); continue; } } catch (e) { /* drawn as a line below */ } } }
      const poly = KIND()[op.type] === 'polygon'; if (op.pts.length < 2) continue; path(g, op.pts, poly); if (op.type === 'waterbody' || op.type === 'pond') { g.fillStyle = '#8ecbf088'; g.fill(); g.strokeStyle = '#1f6fae'; } else g.strokeStyle = '#b3261e';
      g.setLineDash(op.type === 'waterbody' || op.type === 'pond' ? [] : [6 * px, 4 * px]); g.lineWidth = (hot ? 1.8 : 1.2) * px; g.stroke(); g.setLineDash([]); }
    const al = v.al; if (!al) return;
    // the sheet's own line: its centreline, a tick at each station (planStations), and the match lines where this sheet's stretch begins and ends
    path(g, al.line, false); g.strokeStyle = '#b3261e'; g.lineWidth = 1.5 * px; g.stroke();
    const stas = planStations(sheet, al), tickEvery = stas.length > 1 ? stas[1] - stas[0] : 20, tl = 4 * px + 1.2; g.lineWidth = 1 * px; g.beginPath(); for (const s of stas) { const a = SH.pointAt(al.line, al.s, Math.max(0, s - 0.5)), b = SH.pointAt(al.line, al.s, Math.min(al.L, s + 0.5)), c = SH.pointAt(al.line, al.s, s), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / d, nz = -(b[0] - a[0]) / d, m = Math.abs(s / (tickEvery * 5) - Math.round(s / (tickEvery * 5))) < 1e-6 ? 1.8 : 1; g.moveTo(c[0] - nx * tl * m, c[1] - nz * tl * m); g.lineTo(c[0] + nx * tl * m, c[1] + nz * tl * m); } g.stroke();
    if (f.strip && f.s0 != null) for (const s of [f.s0, f.s1]) { if (s <= 0.5 || s >= al.L - 0.5) continue; const a = SH.pointAt(al.line, al.s, s - 0.5), b = SH.pointAt(al.line, al.s, s + 0.5), c = SH.pointAt(al.line, al.s, s), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / d, nz = -(b[0] - a[0]) / d, len = f.h * v.mPerMm * 0.42; g.setLineDash([10 * px, 4 * px, 2 * px, 4 * px]); g.strokeStyle = '#1a2010'; g.lineWidth = 1.4 * px; g.beginPath(); g.moveTo(c[0] - nx * len, c[1] - nz * len); g.lineTo(c[0] + nx * len, c[1] + nz * len); g.stroke(); g.setLineDash([]); }
  }
  function labelDesigns(g, toPx, W, H, fs, sheet, f, v) {
    const al = v.al; if (!al) return; g.font = `700 ${fs}px Lato, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const put = (x, z, t, off) => { const [a, b] = toPx(x, z); if (a < 10 || b < 10 || a > W - 10 || b > H - 10) return; g.strokeStyle = '#ffffffee'; g.lineWidth = fs * 0.32; g.strokeText(t, a + off[0], b + off[1]); g.fillStyle = '#8a1c16'; g.fillText(t, a + off[0], b + off[1]); };
    // station labels are vector type, placed by sheet.js (stationLabels) from the stations renderPlan returns
    if (f.strip && f.s0 != null) { g.font = `700 ${fs * 0.9}px Lato, system-ui, sans-serif`; for (const s of [f.s0, f.s1]) { if (s <= 0.5 || s >= al.L - 0.5) continue; const c = SH.pointAt(al.line, al.s, s); put(c[0], c[1], 'MATCH LINE ' + SH.fmtSta(s), [0, f.h * 0.3 * (W / f.w) * (s === f.s0 ? -1 : -1)]); } }
  }

  /* ---------------------------------------------------------------- everything a sheet draws from */
  async function fonts() { if (L.fonts) return L.fonts; const b64 = async (u) => { const b = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
    const F = [['Lato', 'normal', 'brand/fonts/Lato-Regular.ttf'], ['Lato', 'bold', 'brand/fonts/Lato-Bold.ttf'], ['Oswald', 'normal', 'brand/fonts/Oswald-Regular.ttf'], ['Oswald', 'bold', 'brand/fonts/Oswald-Bold.ttf']];
    try { const data = await Promise.all(F.map((f) => b64(f[2]))); L.fonts = F.map((f, i) => ({ family: f[0], weight: f[1], file: f[2].split('/').pop(), b64: data[i] })); } catch (e) { console.warn('[layout] fonts', e); L.fonts = []; } return L.fonts; }
  const fontCss = (fs) => fs.map((f) => `@font-face{font-family:'${f.family}';font-weight:${f.weight};src:url(data:font/ttf;base64,${f.b64}) format('truetype');}`).join('');
  async function brand() { if (L.brand) return L.brand; try { const b = await (await fetch('brand/wordmark_black.png')).blob(); L.brand = { wordmark: await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }) }; } catch (e) { L.brand = { wordmark: null }; } return L.brand; }
  let mctx = null; const measure = (t, size, font, bold) => { mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = `${bold ? 700 : 400} 100px ${font === 'title' ? 'Oswald' : 'Lato'}, sans-serif`; return mctx.measureText(String(t)).width * size / 100; };
  /** What sheet.js's builder needs for this sheet, with its pictures rendered at `dpi`. Plan pictures are cached by what they depend on. */
  async function content(sheet, dpi, opts = {}) {
    const p = P(), al = sheet.design != null ? alignment(sheet.design) : null, c = { project: p.name, info: p.info, brand: await brand(), measure, date: sheet.date || new Date().toISOString().slice(0, 10), plans: {}, profiles: {}, sections: {}, tables: {}, legends: {}, scenes: {}, rendered: [] };
    const ci = coordInfo(); c.horizontal = ci.horizontal; c.vertical = datum() ? 'Elevations: ' + datum() : ''; let scales = new Set();
    const cred = new Set(S.georef ? ['Terrain: HRDEM © Natural Resources Canada'] : ['Terrain: synthetic demonstration']); if (window.DataLayers && sheet.frames.some((f) => f.type === 'plan' && f.data)) for (const l of DataLayers.list()) if (l.visible && l.credit) cred.add(l.credit); if (sheet.frames.some((f) => f.type === 'plan' && f.base === 'imagery')) cred.add('Imagery © Esri, Maxar, Earthstar Geographics'); c.credits = [...cred].join('. ');
    for (const f of sheet.frames) {
      if (f.type === 'plan') { const sf = sheet.frames.find((q) => q.type === 'sections'), key = JSON.stringify([f, sf ? [sf.step, sf.s0, sf.s1] : 0, sheet.design, dpi, L.ver, PlanView.state.terrainVer, E() ? [E().ops.length, E().totals && E().totals.netM3] : 0, PAINT.cells, S.placed.length]); let r = L.cache.get(f.id); if (!r || r.key !== key) { r = await renderPlan(sheet, f, dpi); r.key = key; L.cache.set(f.id, r); } c.plans[f.id] = r; scales.add(r.scale); c.rendered.push(r.dpi); }
      else if (f.type === 'profile') c.profiles[f.id] = profileData(al); else if (f.type === 'sections') c.sections[f.id] = sectionData(al, f); else if (f.type === 'table') c.tables[f.id] = tableData(f, sheet);
      else if (f.type === 'scene') { const href = await Project.blobGet('scene/' + f.id); if (href) c.scenes[f.id] = { href }; }
    }
    c.legend = legendItems(sheet); c.scaleText = scales.size === 1 ? '1:' + [...scales][0].toLocaleString('en-CA') : 'AS SHOWN'; if (opts.embedFonts) c.fontCss = fontCss(await fonts()); return c;
  }
  const svgOf = async (sheet, dpi, opts) => SH.buildSvg(sheet, await content(sheet, dpi, opts));

  /* ---------------------------------------------------------------- the list */
  function save(sheet, quiet) { sheet.updated = Date.now(); Project.touch(true); if (!quiet) window.dispatchEvent(new CustomEvent('ozone-project', { detail: { reason: 'list' } })); }
  function add(sheet) { const p = P(); if (!p) return null; sheet.name = PM.uniqueName(p.sheets, sheet.name); p.sheets.unshift(sheet); save(sheet); return sheet; }
  function remove(id) { const p = P(); if (!p) return; const s = find(id); if (!s) return; p.sheets = p.sheets.filter((x) => x.id !== id); for (const f of s.frames) if (f.type === 'scene') Project.blobDel('scene/' + f.id); VT.closeDoc('sheet:' + id); Project.touch(); }
  function duplicate(id) { const s = find(id); if (!s) return; const n = SH.normalize(JSON.parse(JSON.stringify({ ...s, id: null, name: s.name + ' copy', thumb: '' }))); n.id = SH.uid('sh'); for (const f of n.frames) f.id = SH.uid('fr'); add(n); open(n.id); }
  /** Ask which template, page and line; then make the sheet and open it. */
  function create(template) {
    if (!P()) return showToast('The project is still opening'); const lines = lineDesigns(), state = { template: template || (lines.length ? 'plan-profile' : 'site'), page: 'ANSI_B', orient: 'landscape', design: lines.length ? lines[lines.length - 1].i : null };
    const cards = el('div', { class: 'ls-tpl' }), sel = (k, opts, on) => { const s = el('select', { onchange: (e) => on(e.target.value) }, opts.map(([v, t]) => el('option', { value: v, text: t, selected: String(v) === String(state[k]) }))); return s; };
    const drawCards = () => { cards.textContent = ''; for (const [id, [name, about]] of Object.entries(SH.TEMPLATES)) cards.append(el('button', { class: 'ls-tpl-card' + (state.template === id ? ' on' : ''), type: 'button', onclick: () => { state.template = id; drawCards(); } }, el('i', { class: 'ls-tpl-pic ' + id }), el('b', { text: name }), el('small', { text: about }))); };
    drawCards();
    const body = el('div', { class: 'ls-new' }, cards, el('div', { class: 'ls-new-row' }, el('label', {}, el('span', { text: 'Page' }), sel('page', Object.entries(SH.PAGES).map(([k, v]) => [k, v[0]]), (v) => { state.page = v; })), el('label', {}, el('span', { text: 'Orientation' }), sel('orient', [['landscape', 'Landscape'], ['portrait', 'Portrait']], (v) => { state.orient = v; })),
        el('label', {}, el('span', { text: 'Follows the line' }), sel('design', [['', lines.length ? 'none' : 'no line is designed yet'], ...lines.map((d) => [d.i, d.label])], (v) => { state.design = v === '' ? null : +v; }))),
      el('p', { class: 'ws-note', text: 'A sheet reads the project each time it is drawn: the design as it is, its quantities, the project’s title-block fields (Workspace ▸ Overview). Nothing is copied onto it.' }),
      el('div', { class: 'ls-new-foot' }, el('button', { class: 'oz-btn primary', type: 'button', text: 'Create the sheet', onclick: () => { const s = SH.create(state.template, { page: state.page, orient: state.orient, design: state.design }); s.of = String(sheets().length + 1); s.number = s.of; dlg.close(); add(s); open(s.id); } })));
    const dlg = U.dialog({ title: 'New layout sheet', sub: P().name, body, wide: true });
  }

  /* ---------------------------------------------------------------- the editor (a tab per sheet) */
  function open(id) {
    const sheet = find(id); if (!sheet) return showToast('That sheet is no longer in this project');
    VT.openDoc({ id: 'sheet:' + id, title: sheet.name, icon: 'sheet', cls: 'ls', mount: (host) => mount(host, id), onShow: () => L.open.get(id)?.refresh(), onClose: () => { L.open.get(id)?.done(); L.open.delete(id); } });
  }
  const openLast = () => { const s = sheets()[0]; if (s) open(s.id); else create(); };
  function mount(host, id) {
    const ED = { sel: null, map: null, tap: null, zoom: 0, timer: 0, token: 0, busy: false }, sheet = () => find(id);
    const stage = el('div', { class: 'ls-stage' }), paper = el('div', { class: 'ls-paper' }), over = el('div', { class: 'ls-over' }), side = el('div', { class: 'ls-side' }), bar = el('div', { class: 'ls-bar' }), status = el('span', { class: 'ls-status' });
    const pic = el('div', { class: 'ls-pic' }); paper.append(pic, over); stage.append(paper); host.append(bar, el('div', { class: 'ls-main' }, stage, side));
    const dim = () => SH.pageDims(sheet().page, sheet().orient);
    const fitZoom = () => { const d = dim(), r = stage.getBoundingClientRect(); return Math.max(0.2, Math.min((r.width - 40) / d.w, (r.height - 40) / d.h)); }; // CSS px per mm
    const zoom = () => ED.zoom || fitZoom();
    function sizePaper() { const d = dim(), z = zoom(); paper.style.width = d.w * z + 'px'; paper.style.height = d.h * z + 'px'; drawOver(); }
    async function draw() {
      const s = sheet(); if (!s || host.hidden) return; const tok = ++ED.token; status.textContent = 'Drawing…'; sizePaper();
      try { const c = await content(s, 110), svg = SH.buildSvg(s, c); if (tok !== ED.token) return; pic.innerHTML = svg; const e = pic.firstElementChild; if (e) { e.removeAttribute('width'); e.removeAttribute('height'); e.style.width = '100%'; e.style.height = '100%'; e.style.display = 'block'; }
        status.textContent = `${SH.describe(s)} · ${c.scaleText}`; thumbSoon(svg); } catch (e) { console.error('[layout]', e); status.textContent = 'Could not draw: ' + e.message; }
      drawOver();
    }
    const soon = (ms = 220) => { clearTimeout(ED.timer); ED.timer = setTimeout(draw, ms); };
    const changed = (ms) => { save(sheet(), true); soon(ms); };
    let tt = 0; function thumbSoon(svg) { clearTimeout(tt); tt = setTimeout(async () => { const s = sheet(); if (!s) return; try { const d = dim(), w = 360, c = await rasterize(svg, w, Math.round(w * d.h / d.w), false); s.thumb = c.toDataURL('image/jpeg', 0.7); Project.touch(true); } catch (e) { /* the picture of a sheet is a nicety */ } }, 1500); }

    /* FRAMES ON THE PAGE: select, move, resize. A LOCKED frame (f.lock) is selected but not moved or resized.
     * A PLAN FRAME'S MAP is panned and zoomed in place: "Pan & zoom" on the selected frame (or a double-tap / double-click
     * on it) turns its map on — drag to pan, the wheel, a pinch or − / + to zoom through the standard scales — and Done,
     * Esc or a tap off the frame turns it off. The map is then held as a centre you set (East, South) at that scale.
     * While it moves, the frame shows the picture last drawn, slid and scaled to match (.ls-live); the sheet is drawn
     * again when the gesture ends. */
    const SCALES = SH.SCALES, sMin = SCALES[0], sMax = SCALES[SCALES.length - 1];
    const stepScale = (N, dir) => { if (dir < 0) { for (let i = SCALES.length - 1; i >= 0; i--) if (SCALES[i] < N - 1e-6) return SCALES[i]; return sMin; } for (const n of SCALES) if (n > N + 1e-6) return n; return sMax; };
    const nearScale = (N) => SCALES.reduce((a, n) => (Math.abs(Math.log(n / N)) < Math.abs(Math.log(a / N)) ? n : a), sMin);
    function mapHold(f) { if (f.focus === 'custom' && f.scale > 0) return; const v = planView(sheet(), f); f.cx = v.cx; f.cz = v.cz; f.scale = v.N; f.focus = 'custom'; }
    const turn = (f) => { const r = (f.rot || 0) * Math.PI / 180; return [Math.cos(r), Math.sin(r)]; };
    // du, dv: the millimetres on the page the map is dragged by
    function mapPan(f, du, dv) { mapHold(f); const m = f.scale / 1000, [c, sn] = turn(f); f.cx = clamp(f.cx - (du * c - dv * sn) * m, -S.width, S.width); f.cz = clamp(f.cz - (du * sn + dv * c) * m, -S.depth, S.depth); }
    // to the scale 1:N about a point u, v millimetres from the frame's middle, which stays where it is
    function mapZoom(f, N, u = 0, v = 0) { mapHold(f); N = clamp(N, sMin, sMax); const m = f.scale / 1000, m2 = N / 1000, [c, sn] = turn(f); f.cx += (u * c - v * sn) * (m - m2); f.cz += (u * sn + v * c) * (m - m2); f.scale = N; }
    function liveSync(f, box) {
      const live = box && box.querySelector('.ls-live'), r = L.cache.get(f.id); if (!live) return; if (!r || !r.view) { live.hidden = true; return; }
      const v = planView(sheet(), f), z = zoom(), k = r.view.mPerMm / v.mPerMm, [c, sn] = turn(f), dx = r.view.cx - v.cx, dz = r.view.cz - v.cz, tx = (dx * c + dz * sn) / v.mPerMm, ty = (-dx * sn + dz * c) / v.mPerMm;
      live.hidden = Math.abs(k - 1) < 1e-6 && Math.abs(tx) < 0.02 && Math.abs(ty) < 0.02; live.firstChild.style.transform = `translate(${tx * z}px, ${ty * z}px) scale(${k})`;
    }
    function setMap(id) { ED.map = id; if (id) ED.sel = id; drawOver(); renderSide(); }
    const tidy = (f) => { if (f.cx != null) f.cx = Math.round(f.cx * 10) / 10; if (f.cz != null) f.cz = Math.round(f.cz * 10) / 10; };
    const mapDone = (f) => { tidy(f); changed(40); renderSide(); };
    const fbtn = (ic, text, title, fn) => { const q = el('button', { class: 'ls-fbtn', type: 'button', title, 'aria-label': title }, U.icon(ic, 13), text ? el('span', { text }) : null); q.addEventListener('pointerdown', (e) => e.stopPropagation()); q.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return q; };
    function drawOver() { if (ED.gest) { ED.stale = true; return; } ED.stale = false; const s = sheet(); if (!s) return; const z = zoom(); over.textContent = ''; if (ED.map && !s.frames.some((q) => q.id === ED.map && q.type === 'plan')) ED.map = null;
      for (const f of s.frames) { const mapOn = ED.map === f.id, plan = f.type === 'plan';
        const b = el('div', { class: 'ls-frame' + (ED.sel === f.id ? ' sel' : '') + (f.lock ? ' locked' : '') + (mapOn ? ' map' : ''), title: mapOn ? 'Drag to pan the map; the wheel, a pinch or − / + to zoom' : SH.FRAME_LABEL[f.type] + ' frame — ' + (f.lock ? 'locked' : 'drag to move') + (plan ? '; double-click to pan and zoom its map' : '') },
          el('span', { class: 'ls-ftag' }, f.lock ? U.icon('lock', 10) : null, el('span', { text: SH.FRAME_LABEL[f.type] })), f.lock ? null : el('i', { class: 'ls-grip' }));
        Object.assign(b.style, { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px' });
        if (plan) { const r = L.cache.get(f.id); if (r && r.href) { const live = el('div', { class: 'ls-live' }, el('img', { src: r.href, alt: '' })); live.hidden = true; b.prepend(live); liveSync(f, b); }
          if (mapOn) b.append(el('div', { class: 'ls-fbar' }, fbtn('minus', '', 'Zoom out: the next smaller scale', () => { mapZoom(f, stepScale(f.scale || planView(s, f).N, 1)); liveSync(f, b); changed(300); renderSide(); }), fbtn('plus', '', 'Zoom in: the next larger scale', () => { mapZoom(f, stepScale(f.scale || planView(s, f).N, -1)); liveSync(f, b); changed(300); renderSide(); }), fbtn('check', 'Done', 'Done: back to moving frames', () => setMap(null))));
          else if (ED.sel === f.id) b.append(el('div', { class: 'ls-fbar' }, fbtn('pan', 'Pan & zoom', 'Pan and zoom this frame’s map on the sheet (or double-click the frame)', () => setMap(f.id)))); }
        // moving, resizing, selecting; a double-tap on a plan frame turns its map on
        b.addEventListener('pointerdown', (e) => { if (e.button || mapOn) return; e.preventDefault();
          if (plan) { const t = performance.now(), T = ED.tap; if (T && T.id === f.id && t - T.t < 400 && Math.hypot(e.clientX - T.x, e.clientY - T.y) < 24) { ED.tap = null; setMap(f.id); return; } ED.tap = { id: f.id, t, x: e.clientX, y: e.clientY }; }
          if (ED.sel !== f.id || ED.map) { ED.sel = f.id; ED.map = null; drawOver(); renderSide(); return; }
          if (f.lock) return;
          const nb = b, grip = e.target.classList.contains('ls-grip'), start = { x: e.clientX, y: e.clientY, fx: f.x, fy: f.y, fw: f.w, fh: f.h }, d = dim(); let moved = false; nb.setPointerCapture(e.pointerId);
          const mv = (ev) => { const dx = (ev.clientX - start.x) / z, dy = (ev.clientY - start.y) / z; if (Math.abs(dx) + Math.abs(dy) > 0.6) moved = true; const snap = (v) => Math.round(v * 2) / 2; if (grip) { f.w = clamp(snap(start.fw + dx), 15, d.w - f.x); f.h = clamp(snap(start.fh + dy), 12, d.h - f.y); } else { f.x = clamp(snap(start.fx + dx), 0, d.w - f.w); f.y = clamp(snap(start.fy + dy), 0, d.h - f.h); } Object.assign(nb.style, { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px' }); };
          const up = () => { nb.removeEventListener('pointermove', mv); nb.removeEventListener('pointerup', up); nb.removeEventListener('pointercancel', up); if (moved) { ED.tap = null; changed(60); } };
          nb.addEventListener('pointermove', mv); nb.addEventListener('pointerup', up); nb.addEventListener('pointercancel', up); });
        if (mapOn) { // the map: one finger or the mouse pans, two fingers pinch
          const pts = new Map(); let pinch = null, moved = false;
          const at = (x, y) => { const r = b.getBoundingClientRect(); return [(x - r.left) / z - f.w / 2, (y - r.top) / z - f.h / 2]; };
          const two = () => { const [p, q] = [...pts.values()]; return { d: Math.hypot(q.x - p.x, q.y - p.y) || 1, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
          b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); ED.gest = true; if (pts.size === 2) { mapHold(f); const t = two(); pinch = { d0: t.d, N0: f.scale }; } });
          b.addEventListener('pointermove', (e) => { const p = pts.get(e.pointerId); if (!p) return; const dx = (e.clientX - p.x) / z, dy = (e.clientY - p.y) / z; p.x = e.clientX; p.y = e.clientY; if (Math.abs(dx) + Math.abs(dy) > 0) moved = true;
            if (pinch && pts.size >= 2) { mapPan(f, dx / 2, dy / 2); const t = two(), [u, v] = at(t.x, t.y); mapZoom(f, pinch.N0 * pinch.d0 / t.d, u, v); } else mapPan(f, dx, dy); liveSync(f, b); });
          const end = (e) => { if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId); pts.delete(e.pointerId);
            if (pinch && pts.size < 2) { const q = [...pts.values()][0] || p, [u, v] = at((q.x + p.x) / 2, (q.y + p.y) / 2); mapZoom(f, nearScale(f.scale), u, v); pinch = null; liveSync(f, b); }
            if (!pts.size) { ED.gest = false; if (moved) { moved = false; mapDone(f); } else if (ED.stale) drawOver(); } };
          b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
          let acc = 0; b.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); acc += e.deltaY; const th = e.ctrlKey ? 14 : 60; if (Math.abs(acc) < th) return; const dir = acc > 0 ? 1 : -1; acc = 0; const [u, v] = at(e.clientX, e.clientY); mapZoom(f, stepScale(f.scale || planView(s, f).N, dir), u, v); liveSync(f, b); tidy(f); changed(350); clearTimeout(ED.sideT); ED.sideT = setTimeout(renderSide, 400); }, { passive: false });
        }
        over.append(b); } }
    stage.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target === paper || e.target === over) { ED.sel = null; ED.map = null; drawOver(); renderSide(); } });
    stage.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); ED.zoom = clamp(zoom() * Math.exp(-e.deltaY * 0.0015), 0.3, 12); sizePaper(); }, { passive: false });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ED.map && !host.hidden) setMap(null); });

    /* the top bar */
    const b = (ic, text, fn, title, cls) => el('button', { class: 'oz-btn' + (cls ? ' ' + cls : ''), type: 'button', title: title || text, onclick: fn }, ic ? U.icon(ic, 14) : null, text);
    function renderBar() { const s = sheet(); bar.textContent = '';
      bar.append(el('input', { class: 'ls-name', type: 'text', value: s.name, 'aria-label': 'Sheet name', onchange: (e) => { s.name = e.target.value.trim().slice(0, 80) || s.name; VT.retitle('sheet:' + id, s.name); save(s); } }),
        b('plus', 'Frame', (e) => OzoneStudio.menu(e.currentTarget, ['Add a frame', ...Object.entries(SH.FRAME_LABEL).map(([t, lab]) => ({ label: lab, icon: 'grid', act: () => addFrame(t) }))]), 'Add a frame to the sheet'),
        s.template === 'plan-profile' || s.frames.some((f) => f.type === 'profile') ? b('road', 'Strip set…', () => stripSet(), 'Lay this line out over as many plan-and-profile sheets as the scale needs') : '',
        el('span', { class: 'ls-sp' }), status,
        b(null, '−', () => { ED.zoom = clamp(zoom() / 1.25, 0.3, 12); sizePaper(); }, 'Zoom out'), b(null, 'Fit', () => { ED.zoom = 0; sizePaper(); }, 'Fit the page in the pane'), b(null, '+', () => { ED.zoom = clamp(zoom() * 1.25, 0.3, 12); sizePaper(); }, 'Zoom in (Ctrl + wheel)'),
        b('download', 'Export', (e) => OzoneStudio.menu(e.currentTarget, ['This sheet', { label: 'PDF — vector type and lines', icon: 'file', act: () => exportSheets([s], 'pdf') }, { label: 'PNG picture', icon: 'image', act: () => exportSheets([s], 'png') }, { label: 'SVG drawing', icon: 'file', act: () => exportSheets([s], 'svg') },
          ...(sheets().length > 1 ? ['-', 'The project', { label: `All ${sheets().length} sheets as one PDF`, icon: 'file', act: () => exportAll() }] : [])]), 'Export the sheet', 'primary')); }

    /* the side panel: the sheet, its frames, the frame in hand */
    const row = (lab, input, title) => el('label', { class: 'ls-row', title: title || null }, el('span', { text: lab }), input);
    const text = (o, k, ph, after) => el('input', { type: 'text', value: o[k] ?? '', placeholder: ph || '', onchange: (e) => { o[k] = e.target.value; changed(); after && after(); } });
    const numIn = (o, k, min, max, step, nul) => el('input', { type: 'number', value: o[k] == null ? '' : (typeof o[k] === 'number' ? Math.round(o[k] * 100) / 100 : o[k]), min, max, step, placeholder: nul || '', onchange: (e) => { const v = e.target.value === '' ? (nul != null ? null : o[k]) : clamp(+e.target.value, min, max); o[k] = v; changed(); } });
    const pick = (o, k, opts, after) => el('select', { onchange: (e) => { const v = e.target.value; o[k] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v === '' ? null : v; changed(); after && after(); } }, opts.map(([v, t]) => el('option', { value: v == null ? '' : v, text: t, selected: String(o[k] ?? '') === String(v ?? '') })));
    const tick = (o, k, lab, title) => el('label', { class: 'ls-tick', title: title || null }, el('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => { o[k] = e.target.checked; changed(); } }), lab);
    function renderSide() { const s = sheet(); if (!s) return; side.textContent = ''; const was = { page: s.page, orient: s.orient, margin: s.margin }, repage = () => { SH.relayout(s, was); L.cache.clear(); ED.zoom = 0; changed(30); renderSide(); }; const f = s.frames.find((x) => x.id === ED.sel), lines = lineDesigns();
      if (f) { side.append(el('div', { class: 'ls-h' }, el('b', { text: SH.FRAME_LABEL[f.type] + ' frame' }), b(f.lock ? 'lock' : 'unlock', f.lock ? 'Locked' : 'Lock', () => { f.lock = !f.lock; if (!f.lock) delete f.lock; save(s, true); drawOver(); renderSide(); }, f.lock ? 'Unlock: the frame can be moved and resized again' : 'Lock the frame where it is: it cannot be moved or resized until it is unlocked', f.lock ? 'on' : ''), b('trash', 'Remove', () => { s.frames = s.frames.filter((x) => x.id !== f.id); if (f.type === 'scene') Project.blobDel('scene/' + f.id); ED.sel = null; changed(60); renderSide(); })));
        const pos = el('div', { class: 'ls-grid4' }, row('X', numIn(f, 'x', 0, 2000, 0.5)), row('Y', numIn(f, 'y', 0, 2000, 0.5)), row('W', numIn(f, 'w', 12, 2000, 0.5)), row('H', numIn(f, 'h', 10, 2000, 0.5))); if (f.lock) for (const q of pos.querySelectorAll('input,select')) q.disabled = true;
        side.append(pos, el('small', { class: 'ls-hint', text: f.lock ? 'Locked: unlock to move or resize it.' : 'Millimetres from the page’s top-left corner.' }));
        if (f.type === 'plan') { const v = planView(s, f);
          side.append(b('pan', ED.map === f.id ? 'Done panning and zooming' : 'Pan & zoom the map on the sheet', () => setMap(ED.map === f.id ? null : f.id), 'Drag the map in the frame to pan it; the wheel, a pinch or − / + zoom through the standard scales. Or double-click the frame', ED.map === f.id ? 'on' : ''));
          side.append(row('Shows', pick(f, 'focus', [['design', 'The sheet’s line or design'], ['square', 'The whole square'], ['custom', 'A centre you set']], renderSide)), row('Scale 1:', pick(f, 'scale', [[0, `Fit (1:${v.N.toLocaleString('en-CA')})`], ...SH.SCALES.map((n) => [n, n.toLocaleString('en-CA')])]), 'The scale is exact: the ground is in metres on a plane'), row('Rotation', numIn(f, 'rot', -180, 180, 1), 'Degrees: the direction that runs across the page, east = 0, clockwise'));
          if (f.focus === 'custom') side.append(el('div', { class: 'ls-grid4' }, row('East', numIn(f, 'cx', -S.width, S.width, 1)), row('South', numIn(f, 'cz', -S.depth, S.depth, 1))), b('target', 'Centre on the 3D view', () => { f.cx = Math.round(S.mode === 'orbit' ? S.orbit.x : S.camera.x); f.cz = Math.round(S.mode === 'orbit' ? S.orbit.z : S.camera.z); changed(); renderSide(); }));
          side.append(row('Base', pick(f, 'base', [['hill', 'Hillshade'], ['imagery', 'Aerial imagery'], ['none', 'Plain']])), row('Contours', pick(f, 'interval', [[0, 'automatic'], [0.5, '0.5 m'], [1, '1 m'], [2, '2 m'], [5, '5 m'], [10, '10 m']])),
            el('div', { class: 'ls-ticks' }, tick(f, 'contours', 'Contours'), tick(f, 'water', 'Water'), tick(f, 'designs', 'Designs'), tick(f, 'cutfill', 'Cut and fill'), tick(f, 'data', 'Data layers'), tick(f, 'paint', 'Biomes'), tick(f, 'labels', 'Labels'), tick(f, 'stations', 'Station labels', 'The chainage at the stations along the sheet’s line, thinned so the labels never touch'), tick(f, 'grid', 'Grid ticks'), tick(f, 'north', 'North arrow'), tick(f, 'bar', 'Scale bar')),
            el('small', { class: 'ls-hint', text: 'Which data layers are drawn, and how, is the project’s: the editor’s Map section, or LAYERS on the plan view.' })); }
        if (f.type === 'profile') side.append(row('Vertical ×', pick(f, 've', [[0, 'automatic'], [1, '1 (true)'], [2, '2'], [5, '5'], [10, '10'], [20, '20']]), 'Vertical exaggeration'), el('div', { class: 'ls-grid4' }, row('From', numIn(f, 's0', 0, 1e6, 1, 'start')), row('To', numIn(f, 's1', 0, 1e6, 1, 'end'))), el('div', { class: 'ls-ticks' }, tick(f, 'band', 'Station band')), el('small', { class: 'ls-hint', text: 'Ground is the source terrain and design is the design surface, read along the sheet’s line.' }));
        if (f.type === 'sections') side.append(row('Every', pick(f, 'step', [[5, '5 m'], [10, '10 m'], [20, '20 m'], [25, '25 m'], [50, '50 m'], [100, '100 m']])), row('Width', pick(f, 'span', [['fixed', 'The same for every section'], ['design', 'As wide as the design at each station']], () => renderSide()), 'One half width for every section, or each section as wide as the design changes the ground there'), row(f.span === 'design' ? 'Widest reach' : 'Half width', numIn(f, 'half', 0, 400, 1, 'auto'), f.span === 'design' ? 'The furthest a section may reach each side of the line, in metres' : 'Metres each side of the line'), el('div', { class: 'ls-grid4' }, row('From', numIn(f, 's0', 0, 1e6, 1, 'start')), row('To', numIn(f, 's1', 0, 1e6, 1, 'end'))));
        if (f.type === 'table') side.append(row('Lists', pick(f, 'kind', [['quantities', 'Earthwork quantities'], ['design', 'This sheet’s design'], ['layers', 'Data layers'], ['pins', 'Pins']])));
        if (f.type === 'text') side.append(row('Heading', text(f, 'title')), el('textarea', { class: 'ls-text', placeholder: 'Notes…', value: f.text || '', oninput: (e) => { f.text = e.target.value; changed(600); } }));
        if (f.type === 'scene') side.append(b('camera', 'Capture the 3D view as it is now', async () => { const href = captureScene(); if (!href) return showToast('The 3D view could not be captured'); await Project.blobPut('scene/' + f.id, href); showToast('Captured into the frame'); soon(30); }, null, 'primary'), b('cube', 'Go to the 3D view to frame it', () => VT.show('scene')), row('Caption', text(f, 'caption')), el('small', { class: 'ls-hint', text: 'Set the view up in the 3D tab (a saved view helps), come back and capture. The capture is at the screen’s resolution.' }));
        side.append(el('hr')); }
      side.append(el('div', { class: 'ls-h' }, el('b', { text: 'Sheet' })), row('Follows', pick(s, 'design', [[null, lines.length ? 'no line' : 'no line is designed yet'], ...designs().map((d) => [d.i, d.label])], () => { for (const q of s.frames) if (q.type === 'profile' || q.type === 'sections' || q.strip) { q.s0 = null; q.s1 = null; } changed(); renderSide(); }), 'The road, watercourse or other design this sheet draws'),
        row('Title', text(s, 'title')), row('Subtitle', text(s, 'subtitle')), el('div', { class: 'ls-grid4' }, row('Sheet', text(s, 'number')), row('of', text(s, 'of')), row('Rev.', text(s, 'revision')), row('Date', text(s, 'date', 'today'))), el('div', { class: 'ls-grid4' }, row('Drawn', text(s, 'drawn')), row('Checked', text(s, 'checked'))),
        row('Page', pick(s, 'page', Object.entries(SH.PAGES).map(([k, v]) => [k, v[0]]), repage)), row('Turn', pick(s, 'orient', [['landscape', 'Landscape'], ['portrait', 'Portrait']], repage)), row('Colours', pick(s, 'scheme', [['fraxinus', 'Fraxinus green'], ['slate', 'Slate'], ['terracotta', 'Terracotta'], ['grey', 'Grey']])),
        el('label', { class: 'ls-row col' }, el('span', { text: 'Disclaimer' }), el('textarea', { class: 'ls-text', value: s.disclaimer, oninput: (e) => { s.disclaimer = e.target.value; changed(700); } })),
        el('small', { class: 'ls-hint', text: 'Project, client, location, number and company come from Workspace ▸ Overview and are the same on every sheet.' }),
        el('div', { class: 'ls-h' }, el('b', { text: 'Frames' })), ...s.frames.map((q) => el('button', { class: 'ls-frow' + (q.id === ED.sel ? ' on' : ''), type: 'button', onclick: () => { ED.sel = q.id; drawOver(); renderSide(); } }, el('span', {}, q.lock ? U.icon('lock', 11) : null, ' ' + SH.FRAME_LABEL[q.type]), el('small', { text: `${Math.round(q.w)} × ${Math.round(q.h)} mm` }))));
    }
    function addFrame(type) { const s = sheet(), C = SH.contentBox(s), f = SH.normFrame({ type, x: C.x + C.w * 0.3, y: C.y + C.h * 0.3, w: C.w * 0.4, h: C.h * 0.4, ...(type === 'table' ? { kind: 'quantities' } : {}) }); s.frames.push(f); ED.sel = f.id; changed(30); renderSide(); }
    /** One line over as many sheets as it needs: this sheet becomes the first, the others are made after it. */
    function stripSet() {
      const s = sheet(), al = s.design != null ? alignment(s.design) : null, pf = s.frames.find((f) => f.type === 'plan'), pr = s.frames.find((f) => f.type === 'profile'); if (!al) return showToast('Choose the line this sheet follows first (Sheet ▸ Follows)'); if (!pf) return showToast('The sheet needs a plan frame');
      const state = { scale: [250, 500, 1000, 2000].find((n) => al.L * 1000 / n < pf.w * 3) || 2000 }, out = el('p', { class: 'ws-note' }), plan = () => SH.stripPlan(al.line, pf.w, pf.h, state.scale), tell = () => { const r = plan(); out.textContent = `${r.pages.length} sheet${r.pages.length === 1 ? '' : 's'} for ${Math.round(al.L)} m at 1:${state.scale}` + (r.warn.length ? ' — ' + r.warn[0] : ''); };
      const selS = el('select', { onchange: (e) => { state.scale = +e.target.value; tell(); } }, SH.SCALES.filter((n) => n <= 10000).map((n) => el('option', { value: n, text: '1:' + n.toLocaleString('en-CA'), selected: n === state.scale }))); tell();
      const dlg = U.dialog({ title: 'Strip set', sub: al.name, body: el('div', { class: 'ls-new' }, el('p', { class: 'ws-note', text: 'The plan of each sheet is turned to run along its stretch of the line, the profile below shows the same stations, and match lines mark where the next sheet takes over. This sheet becomes sheet 1; the others are made after it.' }), el('div', { class: 'ls-new-row' }, el('label', {}, el('span', { text: 'Plan scale' }), selS)), out,
          el('div', { class: 'ls-new-foot' }, el('button', { class: 'oz-btn primary', type: 'button', text: 'Make the set', onclick: () => { const r = plan(); if (!r.pages.length) return; dlg.close(); const p = P(), base = s.name.replace(/ \d+$/, ''), made = [];
            r.pages.forEach((pg, i) => { const t = i === 0 ? s : SH.normalize(JSON.parse(JSON.stringify({ ...s, id: null, thumb: '' }))); if (i) { t.id = SH.uid('sh'); for (const f of t.frames) f.id = SH.uid('fr'); }
              const tp = t.frames.find((f) => f.type === 'plan'), tr = t.frames.find((f) => f.type === 'profile'); Object.assign(tp, { focus: 'custom', cx: pg.cx, cz: pg.cz, rot: pg.rot, scale: state.scale, strip: true, s0: pg.s0, s1: pg.s1 }); if (tr) { tr.s0 = pg.s0; tr.s1 = pg.s1; } for (const q of t.frames) if (q.type === 'sections') { q.s0 = pg.s0; q.s1 = pg.s1; }
              t.number = String(i + 1); t.of = String(r.pages.length); t.subtitle = `Station ${SH.fmtSta(pg.s0)} to ${SH.fmtSta(pg.s1)}`; t.name = `${base} ${i + 1}`; t.updated = Date.now(); if (i) made.push(t); });
            const at = p.sheets.indexOf(s); p.sheets.splice(at + 1, 0, ...made); L.cache.clear(); VT.retitle('sheet:' + id, s.name); save(s); renderBar(); renderSide(); draw(); showToast(`${r.pages.length} sheets made` + (r.warn.length ? ' — ' + r.warn[0] : '')); } }))) });
    }
    const ro = new ResizeObserver(() => { if (!host.hidden && !ED.zoom) sizePaper(); }); ro.observe(stage);
    const onData = () => { if (!host.hidden) soon(400); }; window.addEventListener('ozone-layers', onData);
    L.open.set(id, { refresh: () => { if (!sheet()) return VT.closeDoc('sheet:' + id); renderBar(); renderSide(); draw(); }, done: () => { ro.disconnect(); window.removeEventListener('ozone-layers', onData); clearTimeout(ED.timer); } });
    renderBar(); renderSide(); requestAnimationFrame(draw);
  }
  function captureScene() { try { if (typeof draw !== 'function') return null; draw(performance.now() * 0.001, true); const c = document.createElement('canvas'), k = Math.min(1, 2600 / canvas.width); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.9); } catch (e) { console.warn('[layout] capture', e); return null; } }

  /* ---------------------------------------------------------------- export */
  function rasterize(svg, w, h, white = true) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (white) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); } g.drawImage(im, 0, 0, w, h); ok(c); }; im.onerror = () => no(new Error('The sheet could not be drawn as a picture')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }); }
  const LIBS = { jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', svg2pdf: 'https://cdn.jsdelivr.net/npm/svg2pdf.js@2.2.4/dist/svg2pdf.umd.min.js' };
  async function exportSheets(list, kind, dpi = 200) {
    if (!list.length) return; const stem = PM.fileStem(P().name) + (list.length === 1 ? '-' + PM.fileStem(list[0].name) : '-sheets'); showToast(`Rendering ${list.length === 1 ? 'the sheet' : list.length + ' sheets'} at ${dpi} dots per inch…`);
    try {
      if (kind === 'svg') { const svg = await svgOf(list[0], dpi, { embedFonts: true }); U.download(stem + '.svg', svg, 'image/svg+xml'); return showToast('SVG saved'); }
      if (kind === 'png') { const s = list[0], d = SH.pageDims(s.page, s.orient), k = Math.min(1, 9000 / (Math.max(d.w, d.h) / 25.4 * dpi)), eff = Math.round(dpi * k), svg = await svgOf(s, eff, { embedFonts: true }), c = await rasterize(svg, Math.round(d.w / 25.4 * eff), Math.round(d.h / 25.4 * eff));
        const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); U.download(stem + '.png', blob); return showToast(`PNG saved · ${c.width} × ${c.height} px at ${eff} dots per inch` + (eff < dpi ? ' (the largest this page can be drawn at)' : '')); }
      await U.script(LIBS.jspdf); await U.script(LIBS.svg2pdf); const { jsPDF } = window.jspdf, fs = await fonts(); let doc = null; const used = new Set();
      for (const s of list) { const d = SH.pageDims(s.page, s.orient), c = await content(s, dpi); c.rendered.forEach((v) => used.add(v));
        if (!doc) { doc = new jsPDF({ unit: 'mm', format: [d.w, d.h], orientation: d.w > d.h ? 'landscape' : 'portrait', compress: true }); for (const f of fs) { doc.addFileToVFS(f.file, f.b64); doc.addFont(f.file, f.family, f.weight); } doc.setProperties({ title: `${P().name} — ${list.length === 1 ? s.name : 'sheets'}`, creator: 'OZONE Terrain & Vegetation Engine', author: P().info.company || '' }); } else doc.addPage([d.w, d.h], d.w > d.h ? 'landscape' : 'portrait');
        const holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:10px;height:10px;overflow:hidden'; holder.innerHTML = SH.buildSvg(s, c); document.body.append(holder);
        try { await doc.svg(holder.firstElementChild, { x: 0, y: 0, width: d.w, height: d.h }); } finally { holder.remove(); } }
      doc.save(stem + '.pdf'); const lo = used.size ? Math.min(...used) : dpi; showToast(`PDF saved · ${list.length} page${list.length === 1 ? '' : 's'} · plans at ${lo} dots per inch` + (lo < dpi ? ' (the largest these frames can be drawn at)' : ''));
    } catch (e) { console.error('[layout] export', e); showToast('Export failed: ' + e.message); }
  }
  const exportAll = () => exportSheets([...sheets()].sort((a, b) => (parseFloat(a.number) || 0) - (parseFloat(b.number) || 0)), 'pdf');

  /* ---------------------------------------------------------------- the Profile tab: a line's profile and sections, full pane
   * Drawn by the same frame drawers a sheet uses (sheet.js buildFrames), so the tab and the sheet cannot disagree. */
  const PF = { i: null, ve: 0, step: 20, render: null };
  function openProfile(i) {
    const lines = lineDesigns(); if (!lines.length) return showToast('Nothing to profile yet: design a road, a watercourse or another line first (Road, Watercourse, or Terrain ▸ Earthworks)');
    if (i != null && lines.some((d) => d.i === i)) PF.i = i; else if (!lines.some((d) => d.i === PF.i)) PF.i = lines[lines.length - 1].i;
    VT.openDoc({ id: 'profile', title: 'Profile', icon: 'profile', cls: 'lp', mount: (host) => {
      const bar = el('div', { class: 'ls-bar' }), pane = el('div', { class: 'lp-pane' }); host.append(bar, pane);
      const drawP = () => { const al = alignment(PF.i); pane.textContent = ''; if (!al) { pane.append(el('p', { class: 'ws-empty', text: 'That design is no longer on this terrain.' })); return; }
        const r = pane.getBoundingClientRect(), k = 3.3, w = Math.max(120, (r.width - 16) / k), h = Math.max(90, (r.height - 16) / k), hp = Math.max(50, h * 0.5);
        const fp = SH.normFrame({ type: 'profile', id: 'lpp', x: 0, y: 0, w, h: hp, ve: PF.ve }), fx = SH.normFrame({ type: 'sections', id: 'lps', x: 0, y: hp + 2, w, h: h - hp - 2, step: PF.step });
        pane.innerHTML = SH.buildFrames([fp, fx], { measure, profiles: { lpp: profileData(al) }, sections: { lps: sectionData(al, fx) } }, w, h); };
      const sel = (opts, cur, on) => el('select', { onchange: (e) => { on(e.target.value); drawP(); } }, opts.map(([v, t]) => el('option', { value: v, text: t, selected: String(v) === String(cur) })));
      PF.render = () => { bar.textContent = ''; const ls = lineDesigns(); if (!ls.some((d) => d.i === PF.i) && ls.length) PF.i = ls[ls.length - 1].i;
        bar.append(el('label', { class: 'ls-inl' }, 'Line ', sel(ls.map((d) => [d.i, d.label]), PF.i, (v) => { PF.i = +v; })), el('label', { class: 'ls-inl' }, 'Vertical × ', sel([[0, 'automatic'], [1, '1'], [2, '2'], [5, '5'], [10, '10'], [20, '20']], PF.ve, (v) => { PF.ve = +v; })), el('label', { class: 'ls-inl' }, 'Sections every ', sel([[5, '5 m'], [10, '10 m'], [20, '20 m'], [50, '50 m'], [100, '100 m']], PF.step, (v) => { PF.step = +v; })), el('span', { class: 'ls-sp' }),
          el('button', { class: 'oz-btn', type: 'button', onclick: () => { VT.show('scene'); EW().show(true); EW().select(PF.i); } }, U.icon('edit', 14), 'Edit the design'), el('button', { class: 'oz-btn primary', type: 'button', onclick: () => { const s = SH.create('plan-profile', { design: PF.i }); s.number = s.of = String(sheets().length + 1); add(s); open(s.id); } }, U.icon('sheet', 14), 'Make a sheet')); drawP(); };
      const ro = new ResizeObserver(() => { if (!host.hidden) drawP(); }); ro.observe(pane); PF.done = () => { ro.disconnect(); PF.render = null; };
    }, onShow: () => PF.render && PF.render(), onClose: () => PF.done && PF.done() });
  }

  window.LayoutStudio = { create, open, openLast, remove, duplicate, exportAll, exportSheets, openProfile, describe: SH.describe, svgOf, content, alignment, lineDesigns, designs, state: L };
})();
