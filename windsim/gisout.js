/* OZONE Wind Farm Simulator — the design as GIS LAYERS, for OZONE GIS and any other (WindGIS).
 *
 * The design leaves here as a folder of GeoJSON files, one layer to a file, zipped: what a GIS wants and what OZONE GIS
 * imports. Every file is a FeatureCollection in WGS 84 longitude and latitude (RFC 7946), of ONE geometry type, of
 * single-part geometries only (Point, LineString, Polygon: no Multi-, no collections), with flat attributes (text,
 * numbers, true or false), so that each becomes one layer with one table. Design elevations ride as the third
 * coordinate where there is one (road centrelines, pads) and are repeated as attributes, since not every reader keeps z.
 *
 *   layers(state)   → [{ id, file, name, geometry, group, description, style, features: [GeoJSON Feature] }]
 *   bundle(state)   → [{ name, text }]: every layer that has features, a manifest.json that lists them (name, geometry,
 *                     count, style, fields, and the site's origin), and a README.txt
 *   zip(files)      → Uint8Array: a .zip of them (stored, not compressed: it is text of a few hundred kilobytes)
 *
 * And for CAD and road design software, in metres on the UTM grid (WGS 84) of the site's zone:
 *   utm(lon, lat, zone?) → { zone, south, e, n }
 *   landxml(state)  → text: LandXML 1.2. Each road an Alignment (its centreline, and a Profile of the finished grade and of
 *                     the ground), turbines as CgPoints, pads and daylight lines as PlanFeatures with elevations
 *   dxf(state, o)   → text: an ASCII DXF (R12, read by everything) of 3D polylines on named layers: centrelines at grade,
 *                     road edges, daylight lines, pads, foundations, contours at o.interval (5 m), stations, turbines
 *
 * state: { dem, machine, turbines, energy, spacing, civil, impact, views: [viewpoint], viewResults: { [id]: analysis },
 *          rose, version }
 * On a generated site the coordinates are the site laid on a nominal origin: the manifest says so (`georeferenced: false`).
 * Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = node ? factory(require('./site.js')) : factory(root.WindSite);
  if (node) module.exports = m; else root.WindGIS = m;
})(typeof self !== 'undefined' ? self : this, function (Site) {
  'use strict';
  const RAD = Math.PI / 180, r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null), r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null), r0 = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  const sta = (s) => { const m = Math.round(s); return Math.floor(m / 1000) + '+' + String(m % 1000).padStart(3, '0'); };

  function layers(st) {
    const d = st.dem, P = Site.projector(d.lat, d.lon), t = st.machine, T = st.turbines || [], C = st.civil, I = st.impact, out = [];
    const ll = (x, z, y) => { const c = P.toLonLat(x, z), o = [+c[0].toFixed(7), +c[1].toFixed(7)]; if (y != null && Number.isFinite(y)) o.push(+y.toFixed(2)); return o; };
    const ring = (pts) => { const o = pts.map((p) => ll(p[0], p[1], p[2])); const a = o[0], b = o[o.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) o.push(a.slice()); return o; };
    const circle = (x, z, rad, n) => Array.from({ length: n || 32 }, (_, i) => [x + Math.cos(i / (n || 32) * 2 * Math.PI) * rad, z + Math.sin(i / (n || 32) * 2 * Math.PI) * rad]);
    const add = (id, name, geometry, group, description, style) => { const L = { id, file: id + '.geojson', name, geometry, group, description, style, features: [] }; out.push(L);
      return (coords, props) => { if (geometry === 'LineString' && coords.length < 2) return; if (geometry === 'Polygon' && coords[0].length < 4) return; L.features.push({ type: 'Feature', properties: props, geometry: { type: geometry, coordinates: coords } }); }; };

    add('site_boundary', 'Site boundary', 'Polygon', 'Site', 'The square the design was made on.', { stroke: '#ffffff', fill: 'none', width: 2 })([ring([[-d.half, -d.half], [d.half, -d.half], [d.half, d.half], [-d.half, d.half]])], { name: d.name, size_m: r0(d.size), source: d.source || 'generated terrain', grid_m: r1(d.cell) });

    // ---- the machines
    const tur = add('turbines', 'Turbines', 'Point', 'Wind farm', 'Each machine, with its energy and what was checked of it.', { marker: 'circle', fill: '#ffffff', stroke: '#14271e', size: 9 });
    const sweep = add('rotor_sweep', 'Rotor sweep', 'Polygon', 'Wind farm', 'The circle the blade tips can reach as the nacelle turns: overhang, for setbacks from boundaries and roads.', { stroke: '#ffffff', fill: '#ffffff22', width: 1 });
    const fnd = add('foundations', 'Foundations', 'Polygon', 'Civil works', 'The footing of each tower, at the diameter the civil criteria give.', { stroke: '#8a8f98', fill: '#8a8f9866', width: 1 });
    T.forEach((p, i) => { const e = st.energy && st.energy.per[i], s = st.spacing && st.spacing[i], g = Site.height(d, p.x, p.z);
      tur(ll(p.x, p.z), { id: p.id, machine: t.name, rated_mw: t.mw, hub_height_m: t.hub, rotor_diameter_m: t.d, tip_height_m: t.tip, ground_elev_m: r1(g), hub_elev_m: r1(g + t.hub), tip_elev_m: r1(g + t.tip), wind_ms: e ? r2(e.speed) : null, gross_mwh: e ? r0(e.gross) : null, net_mwh: e ? r0(e.net) : null, wake_loss_pct: e ? r2(e.wakeLossPct) : null, nearest_rotor_diameters: s && Number.isFinite(s.nearestD) ? r2(s.nearestD) : null, checks_ok: !p.bad, local_east_m: r1(p.x), local_north_m: r1(-p.z) });
      sweep([ring(circle(p.x, p.z, t.d / 2, 48))], { turbine: p.id, rotor_diameter_m: t.d });
      if (C) fnd([ring(circle(p.x, p.z, C.criteria.foundationDia / 2, 24))], { turbine: p.id, diameter_m: C.criteria.foundationDia, depth_m: C.criteria.foundationDepth }); });

    // ---- the civil works
    if (C) {
      const cr = C.criteria, all = C.pads.concat(C.yard ? [C.yard] : []);
      const cl = add('road_centrelines', 'Road centrelines', 'LineString', 'Civil works', 'Access road alignments. The third coordinate is the finished grade.', { stroke: '#f4ecd6', width: 3 });
      const sf = add('road_surface', 'Road formation', 'Polygon', 'Civil works', 'Running surface and shoulders, widened on curves.', { stroke: '#b9b09a', fill: '#d8cfb8', width: 1 });
      const sp = add('road_stations', 'Road stations', 'Point', 'Civil works', 'Every 50 m along each road: ground, finished grade, cut or fill at the centreline, grade and widening.', { marker: 'tick', fill: '#f4ecd6', size: 5 });
      const lim = add('earthworks_limits', 'Limits of earthworks', 'Polygon', 'Civil works', 'The terrain disturbed by each road and pad: out to the daylight lines.', { stroke: '#e0a23a', fill: '#e0a23a33', width: 1 });
      const day = add('daylight_lines', 'Daylight lines', 'LineString', 'Civil works', 'Where the side slopes meet the terrain: the top of each cut and the toe of each fill.', { stroke: '#dc5438', width: 1.5, by: 'slope', values: { cut: '#dc5438', fill: '#3f7fea' } });
      const pd = add('crane_pads', 'Crane pads and yard', 'Polygon', 'Civil works', 'Level hardstands, at their finished elevation.', { stroke: '#8d8674', fill: '#b8ad99', width: 1 });
      const xs = add('watercourse_crossings', 'Watercourse crossings', 'Point', 'Civil works', 'Where a road crosses a watercourse: a culvert or bridge, and usually a permit.', { marker: 'square', fill: '#338ced', size: 8 });
      const cb = add('collector_cable', 'Collector cable trench', 'LineString', 'Civil works', 'The cable trench, beside each road on its left.', { stroke: '#f5d53d', width: 1.5, dash: [6, 4] });
      const cp = add('grade_control_points', 'Grade control points', 'Point', 'Civil works', 'Stations where the finished elevation of a road was set by hand.', { marker: 'triangle', fill: '#c9ee9d', size: 8 });
      const runs = (pts, road, side) => { let run = null; const flush = () => { if (run && run.pts.length > 1) day(run.pts.map((q) => ll(q[0], q[1])), { road, side, slope: run.cut ? 'cut' : 'fill', length_m: r0(run.pts.reduce((a, q, k) => a + (k ? Math.hypot(q[0] - run.pts[k - 1][0], q[1] - run.pts[k - 1][1]) : 0), 0)) }); };
        for (const q of pts) { const at = q[3] <= 0.05; if (at) { flush(); run = null; continue; } if (!run || run.cut !== !!q[2]) { const last = run && run.pts[run.pts.length - 1]; flush(); run = { cut: !!q[2], pts: last ? [last] : [] }; } run.pts.push(q); } flush(); };
      for (const r of C.roads) { const n = r.s.length;
        cl(r.x.map((x, i) => ll(x, r.z[i], r.grade[i])), { id: r.id, from: r.from, to: r.to, length_m: r0(r.lengthM), max_grade_pct: r1(r.maxGradePct), min_radius_m: Number.isFinite(r.minRadiusM) ? r0(r.minRadiusM) : null, running_width_m: cr.runWidth, cut_m3: r0(r.cutM3), fill_m3: r0(r.fillM3), aggregate_m3: r0(r.aggregateM3), crossings: r.crossings, control_points: r.pins.length, start_elev_m: r2(r.grade[0]), end_elev_m: r2(r.grade[n - 1]) });
        sf([ring(r.left.concat(r.right.slice().reverse()))], { road: r.id, area_m2: r0(r.half.reduce((a, h, i) => a + (i ? (h + r.half[i - 1]) * (r.s[i] - r.s[i - 1]) : 0), 0)) });
        lim([ring(r.dayL.concat(r.dayR.slice().reverse()))], { kind: 'road', id: r.id, footprint_m2: r0(r.footprintM2), cut_m3: r0(r.cutM3), fill_m3: r0(r.fillM3) });
        runs(r.dayL, r.id, 'left'); runs(r.dayR, r.id, 'right');
        cb(r.left.map((e, i) => { const k = (r.half[i] + 2) / (r.half[i] || 1); return ll(r.x[i] + (e[0] - r.x[i]) * k, r.z[i] + (e[1] - r.z[i]) * k); }), { road: r.id, length_m: r0(r.lengthM) });
        for (let i = 0, next = 0; i < n; i++) { if (r.s[i] + 1e-6 < next && i < n - 1) continue; next = (Math.floor(r.s[i] / 50) + 1) * 50; const dz = r.grade[i] - r.ground[i];
          sp(ll(r.x[i], r.z[i], r.grade[i]), { road: r.id, station: sta(r.s[i]), station_m: r1(r.s[i]), ground_elev_m: r2(r.ground[i]), finished_elev_m: r2(r.grade[i]), cut_fill_m: r2(dz), work: Math.abs(dz) < 0.05 ? 'at grade' : dz < 0 ? 'cut' : 'fill', grade_pct: r2(r.gradePct[i]), widening_m: r2(r.widen[i]), daylight_left_m: r1(r.dayL[i][3]), daylight_right_m: r1(r.dayR[i][3]) }); }
        for (const p of r.pins) cp(ll(r.x[p.i], r.z[p.i], p.z), { road: r.id, station: sta(p.s), station_m: r1(p.s), held_elev_m: r2(p.z), ground_elev_m: r2(r.ground[p.i]) });
        for (const q of r.issues) if (q.type === 'crossing') xs(ll(q.x, q.z), { road: r.id, station: sta(q.s), station_m: r1(q.s), finished_elev_m: r2(Site.height(d, q.x, q.z)) }); }
      for (const p of all) { pd([ring(p.corners.map((c) => [c[0], c[1], p.elev]))], { id: p.id, kind: p.turbine ? 'crane pad' : 'yard', turbine: p.turbine || null, finished_elev_m: r2(p.elev), balance_elev_m: r2(p.balanceElev), set_by_hand: !!p.fixed, length_m: p.L, width_m: p.W, cut_m3: r0(p.cutM3), fill_m3: r0(p.fillM3), deepest_cut_m: r1(p.maxCut), deepest_fill_m: r1(p.maxFill) });
        if (p.daylight) { lim([ring(p.daylight)], { kind: p.turbine ? 'crane pad' : 'yard', id: p.id, footprint_m2: null, cut_m3: r0(p.cutM3), fill_m3: r0(p.fillM3) }); runs(p.daylight.concat([p.daylight[0]]), p.id, 'around'); } }
      const iss = add('design_issues', 'Design issues', 'Point', 'Civil works', 'Places where a criterion is not met.', { marker: 'diamond', fill: '#dc3c3d', size: 9 });
      for (const q of C.issues) if (q.x != null && q.type !== 'crossing') iss(ll(q.x, q.z), { type: q.type, road: q.road || null, pad: q.pad || null, severe: !!q.severe, text: q.text });
    }

    // ---- the neighbours
    const dw = add('dwellings', 'Dwellings', 'Point', 'Assessment', 'Receptors, with the sound level, visibility and shadow flicker assessed at each.', { marker: 'square', fill: '#e76624', size: 8 });
    (d.receptors || []).forEach((r, i) => { const n = I && I.recs[i], f = I && I.flicker[i], v = I && I.visRecs[i];
      dw(ll(r.x, r.z), { id: r.id, name: r.name, ground_elev_m: r1(Site.height(d, r.x, r.z)), noise_dba: n ? r1(n.dB) : null, noise_limit_dba: n ? n.limit : null, noise_ok: n ? n.ok : null, nearest_turbine: n ? n.nearest : null, nearest_turbine_m: n ? r0(n.nearestM) : null, turbines_visible: v ? v.seen : null, flicker_hours_year: f ? r1(f.hours) : null, flicker_max_min_day: f ? r0(f.maxMinutes) : null, flicker_ok: f ? f.ok : null }); });
    if (d.entrance) add('site_entrance', 'Site entrance', 'Point', 'Site', 'Where the site is entered from the public road.', { marker: 'star', fill: '#ffa033', size: 10 })(ll(d.entrance.x, d.entrance.z), { name: 'Site entrance', ground_elev_m: r1(Site.height(d, d.entrance.x, d.entrance.z)) });
    if (I && I.noise) { const nz = add('noise_contours', 'Noise contours', 'LineString', 'Assessment', 'Sound level from the wind farm, ISO 9613-2 broadband, dB(A).', { stroke: '#2370cd', width: 1.5, by: 'level_dba' }), N = I.noise, G = { V: N.L, nx: N.res, nz: N.res, x0: -d.half, z0: -d.half, step: N.grid.cell };
      for (const lv of [...new Set([30, 35, 40, 45, 50, I.limit])].sort((a, b) => a - b)) for (const line of Site.isolines(G, lv)) if (line.length > 2) nz(line.map((p) => ll(p[0], p[1])), { level_dba: lv, is_limit: lv === I.limit }); }
    if (I && I.vis) { const vz = add('visibility_zones', 'Zone of visibility', 'Polygon', 'Assessment', 'How many turbines (' + (I.target === 'hub' ? 'hubs' : 'blade tips') + ') can be seen from each place, over terrain and forest.', { stroke: 'none', fill: '#338ced88', by: 'turbines_visible' }), V = I.vis, n = V.res, c = V.grid.cell;
      for (let j = 0; j < n; j++) { let i = 0; while (i < n) { const v = V.count[i + n * j]; if (!v) { i++; continue; } let e = i; while (e + 1 < n && V.count[e + 1 + n * j] === v) e++;
        const x0 = Math.max(-d.half, (i - 0.5) * c - d.half), x1 = Math.min(d.half, (e + 0.5) * c - d.half), z0 = Math.max(-d.half, (j - 0.5) * c - d.half), z1 = Math.min(d.half, (j + 0.5) * c - d.half);
        vz([ring([[x0, z0], [x1, z0], [x1, z1], [x0, z1]])], { turbines_visible: v, of: T.length, target: I.target === 'hub' ? 'hub' : 'blade tip' }); i = e + 1; } } }

    // ---- viewpoints
    const views = st.views || [];
    if (views.length) { const vp = add('viewpoints', 'Viewpoints', 'Point', 'Assessment', 'Places the wind farm was drawn and assessed from.', { marker: 'triangle', fill: '#c9ee9d', size: 10 }), cone = add('view_cones', 'View cones', 'Polygon', 'Assessment', 'The field of view from each viewpoint, to 3 km.', { stroke: '#c9ee9d', fill: '#c9ee9d22', width: 1 }), sl = add('sightlines', 'Sightlines', 'LineString', 'Assessment', 'From each viewpoint to each turbine, with what is seen of it.', { stroke: '#c9ee9d', width: 1, by: 'seen', values: { visible: '#0aac23', partly: '#fbb315', hidden: '#9aa3a7' } });
      for (const v of views) { const a = (st.viewResults || {})[v.id], s = a && a.summary, g = Site.height(d, v.x, v.z);
        vp(ll(v.x, v.z), { id: v.id, name: v.name, bearing_deg: r1(v.bearing), pitch_deg: r1(v.pitch), field_of_view_deg: r1(v.hfov), eye_height_m: v.eye, ground_elev_m: r1(g), clearing_m: v.clearing, forest_screens: v.canopy !== false, turbines_visible: s ? s.visible : null, hubs_visible: s ? s.hubs : null, tips_visible: s ? s.tips : null, hidden_by_terrain: s ? s.terrain : null, hidden_by_vegetation: s ? s.vegetation : null, nearest_visible_m: s && s.nearestM != null ? r0(s.nearestM) : null, horizon_arc_deg: s ? r1(s.arcDeg) : null });
        const pts = [[v.x, v.z]]; for (let q = 0; q <= 16; q++) { const b = (v.bearing - v.hfov / 2 + v.hfov * q / 16) * RAD; pts.push([v.x + Math.sin(b) * 3000, v.z - Math.cos(b) * 3000]); } cone([ring(pts)], { viewpoint: v.id, bearing_deg: r1(v.bearing), field_of_view_deg: r1(v.hfov) });
        if (a) for (const q of a.turbines) { const p = T.find((k) => k.id === q.id); if (!p) continue; sl([ll(v.x, v.z), ll(p.x, p.z)], { viewpoint: v.id, turbine: q.id, distance_m: r0(q.distM), bearing_deg: r1(q.bearing), seen: !q.any ? 'hidden' : q.rotorPct > 99 && q.towerPct > 99 ? 'visible' : 'partly', hub: q.hub, blade_tip: q.tip, rotor_visible_pct: r0(q.rotorPct), tower_visible_pct: r0(q.towerPct), hidden_by: q.hiddenBy, in_frame: q.inFrame }); } } }

    // ---- the constraints the design was made around
    for (const L of d.constraints || []) { if (L.on === false) continue; const slug = String(L.name || L.cat).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || L.cat, props = { layer: L.name, category: L.cat, kind: L.kind, buffer_m: L.buffer || 0 };
      const by = { Polygon: [], LineString: [], Point: [] }; for (const f of L.features) { if (f.t === 'polygon') by.Polygon.push(f.rings.map((r) => ring(r))); else if (f.t === 'line') by.LineString.push(f.pts.map((p) => ll(p[0], p[1]))); else for (const p of f.pts) by.Point.push(ll(p[0], p[1])); }
      const kinds = Object.keys(by).filter((k) => by[k].length); for (const k of kinds) { const put = add('constraint_' + slug + (kinds.length > 1 ? '_' + k.toLowerCase() : ''), L.name, k, 'Constraints', (L.kind === 'hard' ? 'Hard constraint, kept clear by ' : 'Soft constraint, avoided; buffer ') + (L.buffer || 0) + ' m.', k === 'Polygon' ? { stroke: L.color, fill: L.color + '55', width: 1.5 } : k === 'LineString' ? { stroke: L.color, width: 2 } : { marker: 'circle', fill: L.color, size: 7 }); for (const c of by[k]) put(c, props); } }
    // ---- the land: the parcels the works stand on
    if (st.parcelsHit && st.parcelsHit.length && d.parcels) { const put = add('parcels_under_works', 'Parcels under the works', 'Polygon', 'Land', 'Property parcels touched by a turbine, its rotor sweep, a pad or a road with its earthworks. From ' + (d.parcelSource || 'the parcel index') + ': an index, not a survey.', { stroke: '#ffd21f', fill: '#ffe06633', width: 2 });
      for (const h of st.parcelsHit) { const q = d.parcels.find((p) => p.pid === h.pid); if (q) for (const rings of q.polys) put(rings.map((r) => ring(r)), { pid: q.pid, area_ha: q.ha, works: h.works.join(' '), kinds: h.kinds.join('; '), source: d.parcelSource || '' }); } }
    // two layers of one name would be one file: number them
    const names = new Map(); for (const L of out) { const k = names.get(L.id) || 0; names.set(L.id, k + 1); if (k) { L.id += '_' + (k + 1); L.file = L.id + '.geojson'; } }
    return out.filter((L) => L.features.length);
  }

  /** The files of the package. */
  function bundle(st) {
    const d = st.dem, L = layers(st), files = [], fields = (F) => { const o = {}; for (const f of F) for (const k in f.properties) { const v = f.properties[k]; if (v != null && !o[k]) o[k] = typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'text'; else if (!(k in o)) o[k] = null; } for (const k in o) if (!o[k]) o[k] = 'text'; return o; };
    for (const l of L) files.push({ name: 'layers/' + l.file, text: JSON.stringify({ type: 'FeatureCollection', name: l.name, features: l.features }) });
    const man = { format: 'ozone-windfarm-gis', version: 1, made: new Date().toISOString(), by: 'OZONE Wind Farm Simulator' + (st.version ? ' ' + st.version : ''), site: { name: d.name, source: d.source || 'generated terrain', size_m: d.size, grid_m: +d.cell.toFixed(2), origin: { lat: d.lat, lon: d.lon }, georeferenced: !!d.real },
      crs: 'EPSG:4326 (WGS 84, longitude then latitude); elevations in metres above the datum of the elevation source', machine: st.machine ? { name: st.machine.name, rated_mw: st.machine.mw, hub_height_m: st.machine.hub, rotor_diameter_m: st.machine.d } : null,
      layers: L.map((l) => ({ file: 'layers/' + l.file, name: l.name, group: l.group, geometry: l.geometry, features: l.features.length, description: l.description, style: l.style, fields: fields(l.features) })) };
    files.unshift({ name: 'manifest.json', text: JSON.stringify(man, null, 1) });
    files.push({ name: 'README.txt', text: [`${d.name}: wind farm design layers`, `${man.by}, ${man.made.slice(0, 10)}`, '', 'Each file under layers/ is one GIS layer: GeoJSON, WGS 84 longitude and latitude, one geometry type, single-part',
      'geometries, flat attributes. In OZONE GIS, add them to a project as layers (import GeoJSON); manifest.json lists every', 'layer with its group, geometry, fields and the colours the simulator drew it in.', '',
      d.real ? 'The site is real terrain: coordinates are true positions.' : `THE SITE IS GENERATED TERRAIN. Its coordinates are the site laid on a nominal origin (${d.lat}, ${d.lon}) and do not\ndescribe a real place.`, '',
      'Preliminary design, for comparing layouts. Not for financing, permitting or construction.', '', ...L.map((l) => `${('layers/' + l.file).padEnd(46)} ${l.geometry.padEnd(11)} ${String(l.features.length).padStart(6)}  ${l.name}: ${l.description}`)].join('\n') + '\n' });
    return files;
  }

  /* ------------------------------------------------------------------------------------------------ a zip, stored */
  let CRC = null;
  function crc32(u8) { if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } } let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s); return Uint8Array.from(Buffer.from(s, 'utf8')); }
  /** files: [{ name, text | bytes (Uint8Array) }] → Uint8Array */
  function zip(files, when) {
    const dt = when || new Date(), time = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1), date = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate(), parts = [], central = []; let off = 0;
    const head = (sig, len) => { const b = new Uint8Array(len), v = new DataView(b.buffer); v.setUint32(0, sig, true); return [b, v]; };
    for (const f of files) { const name = utf8(f.name), data = f.bytes || utf8(f.text), crc = crc32(data), [lh, lv] = head(0x04034b50, 30);
      lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true); lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true);
      const [ch, cv] = head(0x02014b50, 46); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, off, true);
      parts.push(lh, name, data); central.push(ch, name); off += 30 + name.length + data.length; }
    const cs = central.reduce((a, b) => a + b.length, 0), [eh, ev] = head(0x06054b50, 22); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cs, true); ev.setUint32(16, off, true);
    const all = parts.concat(central, [eh]), out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of all) { out.set(b, p); p += b.length; } return out;
  }

  /* ------------------------------------------------------------------------------------------------ CAD */
  /** Longitude and latitude to the UTM grid on WGS 84 (Krüger's series: good to a millimetre within the zone). */
  function utm(lon, lat, zone) {
    const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
    const z = zone || Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1)), l = (lon - (z * 6 - 183)) * RAD, ph = lat * RAD, c = 2 * Math.sqrt(n) / (1 + n), t = Math.sinh(Math.atanh(Math.sin(ph)) - c * Math.atanh(c * Math.sin(ph))), xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
    let e = eta, nn = xi; for (let j = 1; j <= 3; j++) { e += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); nn += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
    return { zone: z, south: lat < 0, e: 500000 + k0 * A * e, n: k0 * A * nn + (lat < 0 ? 1e7 : 0) };
  }
  /** The site's own way onto the grid: every point through longitude and latitude, in the zone of the site's centre. */
  function grid(d) { const P = Site.projector(d.lat, d.lon), z0 = utm(d.lon, d.lat); return { zone: z0.zone, south: z0.south, epsg: (z0.south ? 32700 : 32600) + z0.zone, en: (x, z) => { const ll = P.toLonLat(x, z), u = utm(ll[0], ll[1], z0.zone); return [u.e, u.n]; } }; }
  const xe = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), m3 = (v) => v.toFixed(3);

  function landxml(st) {
    const d = st.dem, C = st.civil, G = grid(d), T = st.turbines || [], now = new Date().toISOString(), o = [], ne = (x, z) => { const p = G.en(x, z); return m3(p[1]) + ' ' + m3(p[0]); }; // LandXML writes northing first
    o.push('<?xml version="1.0" encoding="UTF-8"?>', `<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="${now.slice(0, 10)}" time="${now.slice(11, 19)}" language="English" readOnly="false">`,
      '  <Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA" angularUnit="decimal degrees" directionUnit="decimal degrees"/></Units>',
      `  <CoordinateSystem name="WGS 84 / UTM zone ${G.zone}${G.south ? 'S' : 'N'}" epsgCode="${G.epsg}" desc="${d.real ? 'From the site\'s longitude and latitude' : 'A generated site on a nominal origin: not a real place'}"/>`,
      `  <Project name="${xe(d.name || 'Wind farm')}" desc="Preliminary design"/>`, `  <Application name="OZONE Wind Farm Simulator" version="${xe(st.version || '')}" manufacturer="Fraxinus"/>`);
    if (T.length) { o.push('  <CgPoints name="Turbines">'); for (const t of T) o.push(`    <CgPoint name="${xe(t.id)}" code="WTG" desc="${xe(st.machine ? st.machine.name : '')}">${ne(t.x, t.z)} ${m3(Site.height(d, t.x, t.z))}</CgPoint>`); o.push('  </CgPoints>'); }
    if (C) {
      o.push('  <Alignments name="Access roads">');
      for (const r of C.roads) { const n = r.s.length, pts = []; for (let i = 0; i < n; i++) pts.push(ne(r.x[i], r.z[i]));
        o.push(`    <Alignment name="${xe(r.id)}" desc="${xe(r.from + ' to ' + r.to)}" length="${m3(r.lengthM)}" staStart="0.000">`, '      <CoordGeom>', `        <IrregularLine length="${m3(r.lengthM)}"><Start>${pts[0]}</Start><End>${pts[n - 1]}</End><PntList2D>${pts.join(' ')}</PntList2D></IrregularLine>`, '      </CoordGeom>',
          `      <Profile name="${xe(r.id)}">`, `        <ProfSurf name="Ground"><PntList2D>${Array.from(r.s, (s, i) => m3(s) + ' ' + m3(r.ground[i])).join(' ')}</PntList2D></ProfSurf>`, `        <ProfAlign name="${xe(r.id)} finished grade">`);
        for (let i = 0; i < n; i++) o.push(`          <PVI${r.pins.some((p) => p.i === i) ? ' desc="held by hand"' : ''}>${m3(r.s[i])} ${m3(r.grade[i])}</PVI>`);
        o.push('        </ProfAlign>', '      </Profile>', '    </Alignment>'); }
      o.push('  </Alignments>', '  <PlanFeatures name="Platforms and limits of earthworks">');
      const feat = (name, code, pts3, closed) => { const P = pts3.map((p) => ne(p[0], p[1]) + ' ' + m3(p[2])); if (closed) P.push(P[0]); o.push(`    <PlanFeature name="${xe(name)}" desc="${xe(code)}"><CoordGeom><IrregularLine><Start>${P[0]}</Start><End>${P[P.length - 1]}</End><PntList3D>${P.join(' ')}</PntList3D></IrregularLine></CoordGeom></PlanFeature>`); };
      for (const p of C.pads.concat(C.yard ? [C.yard] : [])) { feat(p.id + (p.turbine ? ' ' + p.turbine : ''), 'Platform, finished ' + p.elev.toFixed(2) + ' m' + (p.fixed ? ', set by hand' : ''), p.corners.map((c) => [c[0], c[1], p.elev]), true); if (p.daylight && p.daylight.length > 2) feat(p.id + ' daylight', 'Daylight line', p.daylight.map((q) => [q[0], q[1], Site.height(d, q[0], q[1])]), true); }
      for (const r of C.roads) { feat(r.id + ' left edge', 'Edge of shoulder', r.left.map((e, i) => [e[0], e[1], r.grade[i]]), false); feat(r.id + ' right edge', 'Edge of shoulder', r.right.map((e, i) => [e[0], e[1], r.grade[i]]), false);
        feat(r.id + ' daylight left', 'Daylight line', r.dayL.map((q) => [q[0], q[1], Site.height(d, q[0], q[1])]), false); feat(r.id + ' daylight right', 'Daylight line', r.dayR.map((q) => [q[0], q[1], Site.height(d, q[0], q[1])]), false); }
      o.push('  </PlanFeatures>');
    }
    o.push('</LandXML>'); return o.join('\n') + '\n';
  }

  function dxf(st, opt) {
    const d = st.dem, C = st.civil, G = grid(d), T = st.turbines || [], iv = (opt && opt.interval) || 5, E = [], used = new Map(), n3 = (v) => v.toFixed(3);
    const lay = (name, colour) => { used.set(name, colour); return name; };
    const pline = (layer, pts, closed) => { if (pts.length < 2) return; E.push('0', 'POLYLINE', '8', layer, '66', '1', '70', String(8 + (closed ? 1 : 0)), '10', '0.0', '20', '0.0', '30', '0.0'); for (const p of pts) { const q = G.en(p[0], p[1]); E.push('0', 'VERTEX', '8', layer, '10', n3(q[0]), '20', n3(q[1]), '30', n3(p[2] || 0), '70', '32'); } E.push('0', 'SEQEND', '8', layer); };
    const label = (layer, x, z, y, h, s, rot) => { const q = G.en(x, z); E.push('0', 'TEXT', '8', layer, '10', n3(q[0]), '20', n3(q[1]), '30', n3(y || 0), '40', String(h), '1', String(s).replace(/[^\x20-\x7e]/g, '?'), '50', String(rot || 0)); };
    const point = (layer, x, z, y) => { const q = G.en(x, z); E.push('0', 'POINT', '8', layer, '10', n3(q[0]), '20', n3(q[1]), '30', n3(y || 0)); };
    const ring = (cx, cz, r, y) => { const o = []; for (let k = 0; k < 48; k++) o.push([cx + Math.cos(k / 48 * 2 * Math.PI) * r, cz + Math.sin(k / 48 * 2 * Math.PI) * r, y]); return o; };
    const LB = lay('WF-SITE-BOUNDARY', 8), LC = lay('WF-CONTOUR', 8), LI = lay('WF-CONTOUR-INDEX', 9), LT = lay('WF-TURBINE', 2), LX = lay('WF-TEXT', 7);
    pline(LB, [[-d.half, -d.half, 0], [d.half, -d.half, 0], [d.half, d.half, 0], [-d.half, d.half, 0]], true);
    const L = Site.lattice((x, z) => Site.height(d, x, z), -d.half, -d.half, d.half, d.half, d.cell); let lo = Infinity, hi = -Infinity; for (const h of d.H) { if (h < lo) lo = h; if (h > hi) hi = h; }
    for (let z = Math.ceil(lo / iv) * iv; z <= hi; z += iv) for (const c of Site.isolines(L, z)) pline(Math.round(z / iv) % 5 === 0 ? LI : LC, c.map((p) => [p[0], p[1], z]), false);
    for (const t of T) { const y = Site.height(d, t.x, t.z); point(LT, t.x, t.z, y); label(LX, t.x + 12, t.z - 12, y, 12, t.id, 0); if (st.machine) pline(lay('WF-ROTOR-SWEEP', 4), ring(t.x, t.z, st.machine.d / 2, y), true); }
    if (C) { const cr = C.criteria, LR = lay('WF-ROAD-CL', 1), LE = lay('WF-ROAD-EDGE', 7), LDC = lay('WF-DAYLIGHT-CUT', 1), LDF = lay('WF-DAYLIGHT-FILL', 5), LP = lay('WF-PAD', 3), LS = lay('WF-STATION', 6), LF = lay('WF-FOUNDATION', 2);
      const day = (pts) => { let run = [], kind = -1; const flush = () => { if (run.length > 1) pline(kind ? LDC : LDF, run, false); run = []; }; for (const q of pts) { if (q[3] < 0.05) { flush(); kind = -1; continue; } if (q[2] !== kind) { const last = run[run.length - 1]; flush(); if (last) run.push(last); kind = q[2]; } run.push([q[0], q[1], Site.height(d, q[0], q[1])]); } flush(); };
      for (const r of C.roads) { const n = r.s.length; pline(LR, Array.from(r.s, (s, i) => [r.x[i], r.z[i], r.grade[i]]), false); pline(LE, r.left.map((e, i) => [e[0], e[1], r.grade[i]]), false); pline(LE, r.right.map((e, i) => [e[0], e[1], r.grade[i]]), false); day(r.dayL); day(r.dayR);
        label(LX, r.x[n >> 1] + 8, r.z[n >> 1] - 8, r.grade[n >> 1], 8, r.id, 0); let next = 0; for (let i = 0; i < n; i++) if (r.s[i] >= next - 0.01) { point(LS, r.x[i], r.z[i], r.grade[i]); label(LS, r.x[i] + 4, r.z[i] - 4, r.grade[i], 4, sta(r.s[i]) + ' ' + r.grade[i].toFixed(2), 0); next = (Math.floor(r.s[i] / 100) + 1) * 100; } }
      for (const p of C.pads.concat(C.yard ? [C.yard] : [])) { pline(LP, p.corners.map((c) => [c[0], c[1], p.elev]), true); label(LX, p.cx, p.cz, p.elev, 5, p.id + ' FL ' + p.elev.toFixed(2), 0); if (p.daylight && p.daylight.length > 2) day(p.daylight.concat([p.daylight[0]])); }
      for (const t of T) pline(LF, ring(t.x, t.z, cr.foundationDia / 2, Site.height(d, t.x, t.z)), true); }
    for (const v of st.views || []) { point(lay('WF-VIEWPOINT', 3), v.x, v.z, Site.height(d, v.x, v.z)); label(LX, v.x + 10, v.z - 10, 0, 10, v.id, 0); }
    const H = ['999', `OZONE Wind Farm Simulator ${st.version || ''}: ${d.name || 'wind farm'}. Metres, WGS 84 / UTM zone ${G.zone}${G.south ? 'S' : 'N'} (EPSG:${G.epsg})${d.real ? '' : '. A generated site on a nominal origin'}`, '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(used.size)];
    for (const [name, colour] of used) H.push('0', 'LAYER', '2', name, '70', '0', '62', String(colour), '6', 'CONTINUOUS'); H.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
    return H.concat(E, ['0', 'ENDSEC', '0', 'EOF']).join('\n') + '\n';
  }

  return { layers, bundle, zip, crc32, station: sta, utm, landxml, dxf };
});
