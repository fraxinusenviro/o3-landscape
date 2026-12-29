/* OZONE Wind Farm Simulator — the view from ONE PLACE: what a person standing there would see of the wind farm (WindViewpoint).
 *
 * The zone of visibility (impact.js) answers "from where can a turbine be seen"; this answers the question a neighbour
 * or a regulator asks: "what will I see from HERE, looking THAT way". A viewpoint is a place, an eye height, a bearing,
 * a pitch and a horizontal field of view (a 50 mm lens on a 36 mm frame takes in 39.6°, the usual choice for visual
 * assessment; wider for a panorama), projected as a camera projects: rectilinear, to scale, the Earth's curvature and
 * refraction allowed for.
 *
 *   frame()     the camera: the eye, its axes, and project(x, y, z) → where a point in the world falls in the picture
 *               (u, v from −1 to 1, right and up) and how far off it is.
 *   analyse()   each turbine, as seen: its distance and bearing, how far off the centre of the view it stands, whether
 *               the hub and the highest blade tip are visible or hidden by the terrain or by the forest, the share of the
 *               tower and of the rotor disc in view (sampled over both, the disc turned to face the viewer, which is
 *               the most that can ever show), the height it stands in the picture; then the farm together: machines in
 *               view, the arc of the horizon they occupy.
 *   horizon()   the land as a drawing: the ground and the forest canopy in front of the viewer, rings at increasing
 *               distance with the hidden lines removed (a floating horizon), and the skyline with and without the forest.
 *   wire()      each turbine as lines in space (tower, three blades, the swept circle), every piece marked visible,
 *               hidden by terrain or hidden by vegetation: with horizon(), the wireline of a visual assessment.
 *
 * VEGETATION is the canopy height model: a solid at the canopy's height wherever it is more than 3 m. A viewer is taken
 * to stand in a clearing (`clearing`, metres: the forest nearer than this is ignored), since a view from inside a forest
 * is a view of tree trunks. Leaf-off transparency, single trees, hedges and buildings are not in the model.
 * WHAT THIS IS NOT: a photomontage. It is the geometry a photomontage is checked against. Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = node ? factory(require('./site.js'), require('./impact.js')) : factory(root.WindSite, root.WindImpact);
  if (node) module.exports = m; else root.WindViewpoint = m;
})(typeof self !== 'undefined' ? self : this, function (Site, Impact) {
  'use strict';
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), EARTH = Impact.EARTH, wrap = (d) => ((d + 540) % 360) - 180;
  const LENSES = [{ id: '50', name: '50 mm lens · 39.6°', hfov: 39.6 }, { id: '35', name: '35 mm lens · 54.4°', hfov: 54.4 }, { id: '28', name: '28 mm lens · 65.5°', hfov: 65.5 }, { id: '24', name: '24 mm lens · 73.7°', hfov: 73.7 }, { id: 'pano', name: 'Panorama · 90°', hfov: 90 }];

  /** A viewpoint with every field present. */
  function make(o) {
    o = o || {}; const n = (v, d, a, b) => (Number.isFinite(+v) && v !== null && v !== '' ? clamp(+v, a, b) : d);
    return { id: o.id || 'V1', name: o.name || o.id || 'Viewpoint', x: +o.x || 0, z: +o.z || 0, eye: n(o.eye, 1.7, 0.5, 100), bearing: ((n(o.bearing, 0, -720, 720) % 360) + 360) % 360, pitch: n(o.pitch, 0, -30, 45), hfov: n(o.hfov, 39.6, 10, 120), aspect: n(o.aspect, 2, 0.5, 4), clearing: n(o.clearing, 25, 0, 500), canopy: o.canopy !== false, sunAz: o.sunAz == null || o.sunAz === '' ? null : ((n(o.sunAz, 180, -720, 720) % 360) + 360) % 360, sunEl: o.sunAz == null || o.sunAz === '' ? null : n(o.sunEl, 35, 0, 90) };
  }
  /** The camera at a viewpoint. → { ex, ey, ez, f, r, u, tanH, tanV, vfov, project(x, y, z), dir(azRad, tanEl) } */
  function frame(dem, vp) {
    const b = vp.bearing * RAD, p = vp.pitch * RAD, cp = Math.cos(p), sp = Math.sin(p), sb = Math.sin(b), cb = Math.cos(b), ex = vp.x, ez = vp.z, ey = Site.height(dem, ex, ez) + vp.eye;
    const f = [sb * cp, sp, -cb * cp], r = [cb, 0, sb], u = [-sb * sp, cp, cb * sp], tanH = Math.tan(vp.hfov * RAD / 2), tanV = tanH / (vp.aspect || 2);
    const cam = (dx, dy, dz) => { const zf = dx * f[0] + dy * f[1] + dz * f[2]; if (zf <= 1e-6) return null; const uu = (dx * r[0] + dz * r[2]) / zf / tanH, vv = (dx * u[0] + dy * u[1] + dz * u[2]) / zf / tanV; return { u: uu, v: vv, depth: zf, inside: Math.abs(uu) <= 1 && Math.abs(vv) <= 1 }; };
    return { ex, ey, ez, f, r, u, tanH, tanV, vfov: 2 * Math.atan(tanV) / RAD,
      /** A point in the world (y above sea level): lowered by the Earth's curvature at its distance, as the eye sees it. */
      project(x, y, z) { const dx = x - ex, dz = z - ez; return cam(dx, y - (dx * dx + dz * dz) / (2 * EARTH) - ey, dz); },
      /** A direction: azimuth (radians, clockwise from north) and the tangent of its elevation above the eye's horizontal. */
      dir(az, tanEl) { return cam(Math.sin(az), tanEl, -Math.cos(az)); } };
  }
  /** 'visible', or what hides the point: 'terrain', or 'vegetation' (the forest canopy, beyond the viewer's clearing). */
  function seen(dem, vp, ey, x, y, z) {
    if (!Impact.sight(dem, vp.x, ey, vp.z, x, y, z, false).clear) return 'terrain';
    if (vp.canopy !== false && !Impact.sight(dem, vp.x, ey, vp.z, x, y, z, true, vp.clearing).clear) return 'vegetation';
    return 'visible';
  }
  /** The bearing and pitch that centre the turbines in the view, and the field of view that takes them all in. */
  function aim(dem, P, t, vp) {
    if (!P.length) return { bearing: vp.bearing, pitch: vp.pitch, spread: 0 }; const ey = Site.height(dem, vp.x, vp.z) + vp.eye; let sx = 0, sz = 0;
    for (const p of P) { const d = Math.hypot(p.x - vp.x, p.z - vp.z) || 1; sx += (p.x - vp.x) / d; sz += (p.z - vp.z) / d; }
    const bearing = (Math.atan2(sx, -sz) / RAD + 360) % 360; let lo = Infinity, hi = -Infinity, a0 = 0, a1 = 0;
    for (const p of P) { const d = Math.hypot(p.x - vp.x, p.z - vp.z) || 1, g = Site.height(dem, p.x, p.z) - d * d / (2 * EARTH), off = wrap(Math.atan2(p.x - vp.x, -(p.z - vp.z)) / RAD - bearing); lo = Math.min(lo, Math.atan((g - ey) / d) / RAD); hi = Math.max(hi, Math.atan((g + t.tip - ey) / d) / RAD); a0 = Math.min(a0, off); a1 = Math.max(a1, off); }
    return { bearing: +bearing.toFixed(1), pitch: +clamp((lo + hi) / 2, -20, 30).toFixed(1), spread: a1 - a0 };
  }

  /**
   * The wind farm as seen from a viewpoint. → { vp, vfov, eyeElev, inForest, turbines: [{ id, distM, bearing, offAxis,
   * hubAngle, tipAngle, hub, tip ('visible' | 'terrain' | 'vegetation'), towerPct, rotorPct, any, inFrame, u, v,
   * heightDeg, framePct, hiddenBy }], summary: { of, visible, hubs, tips, whole, inFrame, nearestM, arcDeg, fovPct, terrain, vegetation } }
   */
  function analyse(dem, P, t, vp0) {
    const vp = make(vp0), F = frame(dem, vp), ey = F.ey, R = t.d / 2, out = [];
    P.forEach((p, i) => {
      const dx = p.x - vp.x, dz = p.z - vp.z, d = Math.hypot(dx, dz) || 1, y0 = Site.height(dem, p.x, p.z), hubY = y0 + t.hub, drop = d * d / (2 * EARTH), ax = -dz / d, az = dx / d; // (ax, az): level, across the line of sight
      let tv = 0, rv = 0, top = -Infinity, bot = Infinity; const note = (y, st) => { if (st === 'visible') { if (y > top) top = y; if (y < bot) bot = y; } return st; };
      for (let k = 0; k <= 10; k++) if (note(y0 + t.hub * k / 10, seen(dem, vp, ey, p.x, y0 + t.hub * k / 10, p.z)) === 'visible') tv++;
      const hub = note(hubY, seen(dem, vp, ey, p.x, hubY, p.z)), tip = note(hubY + R, seen(dem, vp, ey, p.x, hubY + R, p.z)); let rn = 1; if (hub === 'visible') rv++;
      for (const [rho, m] of [[1 / 3, 6], [2 / 3, 12], [1, 18]]) for (let q = 0; q < m; q++) { const a = q / m * 2 * Math.PI + rho, y = hubY + Math.sin(a) * R * rho, x = p.x + ax * Math.cos(a) * R * rho, z = p.z + az * Math.cos(a) * R * rho; rn++; if (note(y, seen(dem, vp, ey, x, y, z)) === 'visible') rv++; }
      const any = tv > 0 || rv > 0, ang = (y) => Math.atan((y - drop - ey) / d) / RAD, pr = F.project(p.x, hubY, p.z), inFrame = [y0, hubY, hubY + R].some((y) => { const q = F.project(p.x, y, p.z); return q && q.inside; });
      const heightDeg = any ? ang(top) - ang(bot) : 0, bearing = (Math.atan2(dx, -dz) / RAD + 360) % 360;
      out.push({ id: p.id || 'T' + (i + 1), distM: d, bearing, offAxis: wrap(bearing - vp.bearing), hubAngle: ang(hubY), tipAngle: ang(hubY + R), baseAngle: ang(y0), hub, tip, towerPct: tv / 11 * 100, rotorPct: rv / rn * 100, any, inFrame, u: pr ? pr.u : null, v: pr ? pr.v : null,
        heightDeg, framePct: heightDeg / F.vfov * 100, hiddenBy: any ? null : tip });
    });
    const vis = out.filter((q) => q.any), offs = vis.map((q) => q.offAxis), arc = offs.length ? Math.max(...offs) - Math.min(...offs) : 0;
    return { vp, vfov: F.vfov, eyeElev: ey, groundElev: ey - vp.eye, inForest: Site.sample(dem, dem.canopy, vp.x, vp.z) > 3, turbines: out,
      summary: { of: out.length, visible: vis.length, hubs: out.filter((q) => q.hub === 'visible').length, tips: out.filter((q) => q.tip === 'visible').length, whole: out.filter((q) => q.rotorPct > 99 && q.towerPct > 99).length, inFrame: vis.filter((q) => q.inFrame).length,
        nearestM: vis.length ? Math.min(...vis.map((q) => q.distM)) : null, arcDeg: arc, fovPct: Math.min(100, arc / vp.hfov * 100), terrain: out.filter((q) => q.hiddenBy === 'terrain').length, vegetation: out.filter((q) => q.hiddenBy === 'vegetation').length } };
  }

  /**
   * The land in front of the viewer, hidden lines removed. o: { cols (480), rings (110), margin (degrees beyond the view) }
   * → { cols, az0, az1 (radians), runs: [{ d, forest, pts: [[azRad, tanEl], …] }], sky, bare (Float32Array per column: the
   *     tangent of the skyline's elevation with the forest, and of the bare ground's) }
   */
  function horizon(dem, vp0, o) {
    const vp = make(vp0); o = o || {}; const N = o.cols || 480, K = o.rings || 84, ey = Site.height(dem, vp.x, vp.z) + vp.eye, halfW = Math.min(180, vp.hfov / 2 * 1.2 + Math.abs(vp.pitch) * 0.6 + (o.margin == null ? 4 : o.margin)) * RAD;
    const az0 = vp.bearing * RAD - halfW, az1 = vp.bearing * RAD + halfW, dmax = dem.size * 1.42, d0 = Math.max(30, dem.cell * 0.8), sky = new Float32Array(N).fill(-1e9), bare = new Float32Array(N).fill(-1e9), runs = [];
    const gone = new Uint8Array(N), sn = new Float64Array(N), cs = new Float64Array(N); for (let c = 0; c < N; c++) { const a = az0 + (az1 - az0) * c / (N - 1); sn[c] = Math.sin(a); cs[c] = -Math.cos(a); }
    for (let k = 0; k < K; k++) { const d = d0 * Math.pow(dmax / d0, k / (K - 1)); let run = null;
      for (let c = 0; c < N; c++) { const x = vp.x + sn[c] * d, z = vp.z + cs[c] * d; let show = false, forest = false, te = 0;
        if (!gone[c]) { if (!Site.inside(dem, x, z)) gone[c] = 1; else { const g = Site.height(dem, x, z) - d * d / (2 * EARTH), cn = vp.canopy !== false && d > vp.clearing ? Site.sample(dem, dem.canopy, x, z) : 0, tb = (g - ey) / d; te = (g + cn - ey) / d; forest = cn > 3;
          if (tb > bare[c]) bare[c] = tb; if (te > sky[c]) { sky[c] = te; show = true; } } }
        if (show) { if (!run || run.forest !== forest) { const last = run && run.pts[run.pts.length - 1]; run = { d, forest, pts: last ? [last] : [] }; runs.push(run); } run.pts.push([az0 + (az1 - az0) * c / (N - 1), te]); } else run = null; } }
    return { cols: N, az0, az1, runs: runs.filter((r) => r.pts.length > 1), sky, bare };
  }

  /**
   * The turbines as lines in space, each piece marked by what is seen of it. windFrom (degrees): the rotors face into
   * that wind; null: they face the viewer. → [{ id, hub: [x, y, z], segs: [{ a, b, part: 'tower' | 'blade' | 'sweep', state }] }]
   */
  function wire(dem, P, t, vp0, windFrom) {
    const vp = make(vp0), ey = Site.height(dem, vp.x, vp.z) + vp.eye, R = t.d / 2;
    return P.map((p, i) => { const y0 = Site.height(dem, p.x, p.z), hy = y0 + t.hub, segs = []; let ax, az;
      if (windFrom == null) { const d = Math.hypot(p.x - vp.x, p.z - vp.z) || 1; ax = -(p.z - vp.z) / d; az = (p.x - vp.x) / d; } else { ax = Math.cos(windFrom * RAD); az = Math.sin(windFrom * RAD); }
      const put = (a, b, part) => segs.push({ a, b, part, state: seen(dem, vp, ey, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2) }), on = (rad, ang) => [p.x + ax * Math.cos(ang) * rad, hy + Math.sin(ang) * rad, p.z + az * Math.cos(ang) * rad];
      for (let k = 0; k < 10; k++) put([p.x, y0 + t.hub * k / 10, p.z], [p.x, y0 + t.hub * (k + 1) / 10, p.z], 'tower');
      for (let b = 0; b < 3; b++) { const ang = Math.PI / 2 + b * 2 * Math.PI / 3 + i * 0.7; for (let k = 0; k < 6; k++) put(on(R * k / 6, ang), on(R * (k + 1) / 6, ang), 'blade'); }
      for (let k = 0; k < 36; k++) put(on(R, k / 36 * 2 * Math.PI), on(R, (k + 1) / 36 * 2 * Math.PI), 'sweep');
      return { id: p.id || 'T' + (i + 1), hub: [p.x, hy, p.z], segs }; });
  }

  return { LENSES, make, frame, seen, aim, analyse, horizon, wire };
});
