/* OZONE Wind Farm Simulator — the CIVIL WORKS: crane pads, the access road network, and what they cost in earth (WindCivil).
 *
 * A wind farm's roads are designed for the longest and heaviest things that will ever use them: a blade on an extendable
 * trailer, tower sections, the nacelle, and the main crane. The criteria here are the usual run of what North American
 * projects are built to (turbine suppliers' transport and crane specifications, laid over AASHTO low-volume road
 * practice); the supplier's own specification for the chosen machine governs, and every number can be changed.
 *
 *   criteria()   running width 5 m with 0.75 m shoulders (wider on curves by the trailer's off-tracking); grade no more
 *                than 10 % (to 14 % only with a tow or push vehicle, flagged); centreline radius no less than about 0.85 ×
 *                the blade length; crest curves no sharper than a 500 m radius (K = 5: a low-bed trailer grounds on a
 *                sharper crest), sags no sharper than 300 m (K = 3: the blade tip or tail strikes); 2 % crossfall; a
 *                55 × 35 m crane hardstand, level, beside each tower; a substation and laydown yard at the way in.
 *   pads         each hardstand turned and placed on the side of the tower where it moves the least earth, at the
 *                elevation that balances its own cut and fill.
 *   network      roads found by least cost over the ground (grade along the line, the slope across it, constraints: a
 *                wetland or a dwelling's surrounds are never crossed, a watercourse only at a crossing, soft constraints
 *                at a price), joined as a tree from the site entrance: each pad is reached from the nearest road already
 *                found. Corners are then rounded to the radius and the line is stationed.
 *   profile      a finished grade on each road within the grade limit and the crest and sag radii, held as near the
 *                ground as those allow, fixed at its junction and at its pad.
 *   quantities   cut and fill by average end areas over cross-sections every 10 m (formation, side slopes, a ditch in
 *                cut), aggregate, clearing, watercourse crossings, and a list of every place a criterion is not met.
 *   daylight     where the works end: from each edge of the formation, and round each pad, the side slope is followed
 *                out (down at the fill slope, or up at the cut slope from the back of the ditch) to where it meets the
 *                ground. Those catch points, joined, are the daylight lines: the limit of earthworks and of clearing.
 *   by hand      overrides: { pads: { [turbine id | 'Yard']: finished elevation }, roads: { [the same key, of the pad a
 *                road ends at]: [{ s, z }] } }. A pad is levelled at the elevation given instead of its balance; a road's
 *                grade line is held at each control point (station s, elevation z) and relaxed between them. regrade()
 *                does this on the alignment already found: nothing is routed again, and every road that joins a changed
 *                one, or ends at a changed pad, follows. What a held elevation costs is reported like the rest: the
 *                earth, and any grade or curve limit it breaks.
 *   section      the cross-section at a station: ground, crowned running surface, shoulders, ditch, slopes to daylight.
 *
 * WHAT THIS IS NOT. Preliminary design, for comparing layouts and seeing where the ground is hard. It works on the site's
 * grid (tens of metres), so it sees the shape of the land, not its detail; a road taken further belongs on LiDAR in the
 * Studio's road design (road.js). No geotechnics, pavement design, drainage sizing or swept-path simulation.
 * Pure: no DOM.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('./site.js') : root.WindSite);
  if (node) module.exports = m; else root.WindCivil = m;
})(typeof self !== 'undefined' ? self : this, function (Site) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** The design criteria for a machine. */
  function criteria(t, o) {
    return { runWidth: 5, shoulder: 0.75, maxGradePct: 10, assistGradePct: 14, minRadius: Math.max(45, Math.round(t.blade * 0.85 / 5) * 5), crestRadius: 500, sagRadius: 300, crossfallPct: 2,
      cutHV: 2, fillHV: 2, ditch: 0.6, structure: 0.45, clearing: 6, padL: 55, padW: 35, padGap: 6, yardL: 100, yardW: 80, foundationDia: Math.round(18 + t.mw * 0.9), foundationDepth: 3, concretePerMW: 110,
      ditchW: 1.5, ditchD: 0.5, maxDaylight: 60, shrink: 1, crossingCost: 400, trailer: +(t.blade * 0.45).toFixed(1), overhang: +(t.blade * 0.3).toFixed(1), ds: 10, ...(o || {}) };
  }

  /* ------------------------------------------------------------------------------------------------ pads */
  function rect(cx, cz, ang, L, W) { const c = Math.cos(ang), s = Math.sin(ang), hl = L / 2, hw = W / 2; return [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]); }
  /** A level rectangle on the ground, at the elevation that balances its cut and fill or at `fixed`. → { corners, cx, cz, angle, elev, balanceElev, fixed, cutM3, fillM3, maxCut, maxFill, areaM2, blocked } */
  function platform(dem, cx, cz, ang, L, W, C, block, fixed) {
    const c = Math.cos(ang), s = Math.sin(ang), st = 5, nu = Math.max(2, Math.round(L / st)), nv = Math.max(2, Math.round(W / st)), g = [], dA = (L / nu) * (W / nv); let sum = 0, blocked = false;
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const u = (a + 0.5) / nu * L - L / 2, v = (b + 0.5) / nv * W - W / 2, x = cx + u * c - v * s, z = cz + u * s + v * c; if (!Site.inside(dem, x, z, 10) || (block && block[Site.cellOf(dem, x, z)])) blocked = true; const h = Site.height(dem, x, z); g.push(h); sum += h; }
    const balance = sum / g.length, held = fixed != null && Number.isFinite(+fixed), elev = held ? +fixed : balance; let cut = 0, fill = 0, maxCut = 0, maxFill = 0; for (const h of g) { const d = h - elev; if (d > 0) { cut += d * dA; if (d > maxCut) maxCut = d; } else { fill -= d * dA; if (-d > maxFill) maxFill = -d; } }
    // the slopes around it: half the perimeter in cut, half in fill, each a wedge of its greatest depth
    cut += 0.5 * (L + W) * 0.5 * maxCut * maxCut * C.cutHV * 0.5; fill += 0.5 * (L + W) * 0.5 * maxFill * maxFill * C.fillHV * 0.5;
    return { corners: rect(cx, cz, ang, L, W), cx, cz, angle: ang, L, W, elev, balanceElev: balance, fixed: held, cutM3: cut, fillM3: fill, maxCut, maxFill, areaM2: L * W, blocked };
  }
  /** The hardstand for a tower: sixteen ways of laying it beside the tower, the one that moves least earth. */
  function padFor(dem, tp, C, block) {
    let best = null;
    for (let q = 0; q < 8; q++) for (const side of [1, -1]) { const ang = q * Math.PI / 8, off = side * (C.padW / 2 + C.padGap), p = platform(dem, tp.x - Math.sin(ang) * off, tp.z + Math.cos(ang) * off, ang, C.padL, C.padW, C, block), cost = p.cutM3 + p.fillM3 + (p.blocked ? 1e9 : 0);
      if (!best || cost < best.cost) { best = p; best.cost = cost; } }
    delete best.cost; return best;
  }

  /* ------------------------------------------------------------------------------------------------ daylight */
  /**
   * Where a side slope meets the ground. From (x, z) at elevation y, outward along the unit vector (nx, nz): in fill the
   * slope falls at 1 in fillHV; in cut it rises at 1 in cutHV from the back of the ditch. → { x, z, y, w (m out), cut, open }
   * `open`: the slope has not met the ground within maxDaylight (a wall, or another answer, is wanted there).
   */
  function catchPoint(dem, x, z, y, nx, nz, C) {
    const d0 = Site.height(dem, x, z) - y, cut = d0 > 0; if (Math.abs(d0) < 0.03) return { x, z, y: y + d0, w: 0, cut, open: false };
    const hv = cut ? C.cutHV : C.fillHV, off = cut ? (C.ditchW || 0) : 0, lim = C.maxDaylight || 60, sg = cut ? 1 : -1;
    const over = (t) => sg * (Site.height(dem, x + nx * (off + t), z + nz * (off + t)) - (y + sg * t / hv)); // above zero while the slope is still in the ground (cut) or in the air (fill)
    const at = (w, open) => ({ x: x + nx * w, z: z + nz * w, y: Site.height(dem, x + nx * w, z + nz * w), w, cut, open });
    if (over(0) <= 0) return at(off, false);
    let a = 0, b = -1; for (let t = 1; t <= lim; t += 1) { if (over(t) <= 0) { b = t; break; } a = t; }
    if (b < 0) return at(off + lim, true);
    for (let q = 0; q < 14; q++) { const m = (a + b) / 2; if (over(m) <= 0) b = m; else a = m; }
    return at(off + b, false);
  }
  /** The daylight line round a level pad: a ring of catch points, a few metres apart. → [[x, z, 1 if cut else 0, w], …] */
  function padDaylight(dem, p, C) {
    const c = p.corners, ring = [], Cp = { ...C, ditchW: 0 }, nrm = (k) => { const a = c[k], b = c[(k + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if ((a[0] + b[0]) / 2 * nx + (a[1] + b[1]) / 2 * nz - (p.cx * nx + p.cz * nz) < 0) { nx = -nx; nz = -nz; } return [nx, nz]; };
    for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4], n1 = nrm(k), n0 = nrm((k + 3) % 4), st = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
      for (let q = 0; q < st; q++) { let nx = n1[0], nz = n1[1]; if (q === 0) { nx += n0[0]; nz += n0[1]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; }
        const cp = catchPoint(dem, a[0] + (b[0] - a[0]) * q / st, a[1] + (b[1] - a[1]) * q / st, p.elev, nx, nz, Cp); ring.push([cp.x, cp.z, cp.cut ? 1 : 0, cp.w]); } }
    return ring;
  }

  /* ------------------------------------------------------------------------------------------------ routing */
  const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  /** What the router may not cross, what it pays to cross, and what it would rather keep away from. prep: Site.prepare(dem). */
  function routingFields(dem, prep, C) {
    const n = dem.n, block = new Uint8Array(n * n), cross = new Uint8Array(n * n), soft = new Float32Array(n * n);
    for (const p of prep) { const L = p.layer, mode = L.roads || 'block';
      if (mode === 'free') { if (L.kind === 'soft') for (let k = 0; k < n * n; k++) if (p.dist[k] <= 0) soft[k] = Math.max(soft[k], 1); continue; }
      if (mode === 'cross') { for (let k = 0; k < n * n; k++) { if (p.mask[k]) cross[k] = 1; else if (p.dist[k] <= (L.buffer || 0)) soft[k] = Math.max(soft[k], 1.5); } continue; }
      const rb = L.roadBuffer == null ? Math.min(L.buffer || 0, 30) : L.roadBuffer; for (let k = 0; k < n * n; k++) if (p.dist[k] <= rb) block[k] = 1;
    }
    return { block, cross, soft };
  }
  function Heap(cap) { this.c = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  Heap.prototype.push = function (c, v) { if (this.n >= this.c.length) { const C2 = new Float64Array(this.n * 2), V2 = new Int32Array(this.n * 2); C2.set(this.c); V2.set(this.v); this.c = C2; this.v = V2; } let i = this.n++; const C = this.c, V = this.v; while (i > 0) { const p = (i - 1) >> 1; if (C[p] <= c) break; C[i] = C[p]; V[i] = V[p]; i = p; } C[i] = c; V[i] = v; };
  Heap.prototype.pop = function () { const C = this.c, V = this.v, top = V[0], n = --this.n; this.top = C[0]; if (n > 0) { const c = C[n], v = V[n]; let i = 0; for (;;) { let l = 2 * i + 1; if (l >= n) break; if (l + 1 < n && C[l + 1] < C[l]) l++; if (C[l] >= c) break; C[i] = C[l]; V[i] = V[l]; i = l; } C[i] = c; V[i] = v; } return top; };
  /** The cheapest way from any node of the tree to the nearest of the targets. → [cells, from the tree to the target] or null */
  function cheapest(dem, F, C, tree, targets) {
    const n = dem.n, H = dem.H, cell = dem.cell, gmax = C.maxGradePct / 100, dist = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), heap = new Heap(4096), isT = new Uint8Array(n * n);
    for (const k of targets) isT[k] = 1; for (const k of tree) { dist[k] = 0; heap.push(0, k); }
    while (heap.n) {
      const k = heap.pop(), d = heap.top; if (d > dist[k]) continue;
      if (isT[k]) { const path = []; for (let q = k; q >= 0; q = prev[q]) path.push(q); return path.reverse(); }
      const i = k % n, j = (k - i) / n;
      for (let m = 0; m < 16; m++) { const a = i + MOVES[m][0], b = j + MOVES[m][1]; if (a < 1 || b < 1 || a >= n - 1 || b >= n - 1) continue; const q = a + n * b; if (F.block[q] && !isT[q]) continue;
        const long = m >= 8; if (long) { const mid = ((i + a) >> 1) + n * ((j + b) >> 1); if (F.block[mid]) continue; }
        const L = cell * (m < 4 ? 1 : m < 8 ? 1.41421 : 2.23607), g = Math.abs(H[q] - H[k]) / L, s = dem.slope[q] / 100, side = Math.sqrt(Math.max(0, s * s - g * g));
        const c = L * ((g <= gmax ? 1 + 1.5 * (g / gmax) ** 2 : 2.5 + 60 * (g / gmax - 1)) + 4 * side + 2 * F.soft[q]) + (F.cross[q] && !F.cross[k] ? C.crossingCost : 0), nd = d + c;
        if (nd < dist[q]) { dist[q] = nd; prev[q] = k; heap.push(nd, q); } }
    }
    return null;
  }

  /* ------------------------------------------------------------------------------------------------ alignment */
  function simplify(pts, tol) { if (pts.length < 3) return pts.slice(); const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(), A = pts[a], B = pts[b], dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz || 1e-9; let worst = 0, at = -1;
      for (let i = a + 1; i < b; i++) { const t = clamp(((pts[i][0] - A[0]) * dx + (pts[i][1] - A[1]) * dz) / l2, 0, 1), d = Math.hypot(pts[i][0] - A[0] - dx * t, pts[i][1] - A[1] - dz * t); if (d > worst) { worst = d; at = i; } }
      if (worst > tol) { keep[at] = 1; st.push([a, at], [at, b]); } }
    return pts.filter((_, i) => keep[i]); }
  /** Corners rounded by arcs. → { line, curves: [{ x, z, deflection (deg), radius, ok }] }; an arc that has not the room for `R` is as large as fits and marked. */
  function fillet(pts, R) {
    if (pts.length < 3) return { line: pts.map((p) => p.slice()), curves: [] };
    const out = [pts[0].slice()], curves = [], len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let i = 1; i < pts.length - 1; i++) { const A = pts[i - 1], P = pts[i], B = pts[i + 1], l1 = len(A, P), l2 = len(P, B); if (l1 < 1e-6 || l2 < 1e-6) continue;
      const u1 = [(P[0] - A[0]) / l1, (P[1] - A[1]) / l1], u2 = [(B[0] - P[0]) / l2, (B[1] - P[1]) / l2], dot = clamp(u1[0] * u2[0] + u1[1] * u2[1], -1, 1), dl = Math.acos(dot); if (dl < 0.02) { out.push(P.slice()); continue; }
      const room = Math.min(l1 * (i === 1 ? 0.95 : 0.5), l2 * (i === pts.length - 2 ? 0.95 : 0.5)), tn = Math.tan(dl / 2), r = Math.min(R * 1.6, room / tn), T = r * tn, turn = u1[0] * u2[1] - u1[1] * u2[0] > 0 ? 1 : -1;
      const s = [P[0] - u1[0] * T, P[1] - u1[1] * T], c = [s[0] - u1[1] * turn * r, s[1] + u1[0] * turn * r], a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), steps = Math.max(2, Math.ceil(r * dl / 8));
      for (let q = 0; q <= steps; q++) { const a = a0 + turn * dl * q / steps; out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
      curves.push({ x: P[0], z: P[1], deflection: dl * 180 / Math.PI, radius: r, ok: r >= R * 0.98 }); }
    out.push(pts[pts.length - 1].slice()); return { line: out, curves };
  }
  /** A found path made a road centreline: thinned as far as it takes for every corner to have room for the radius. */
  function align(pts, C, cell) {
    let best = null;
    for (const tol of [0.6, 1, 1.6, 2.4, 3.4]) { const f = fillet(simplify(pts, tol * cell), C.minRadius), bad = f.curves.filter((c) => !c.ok).length; if (!best || bad < best.bad) { best = f; best.bad = bad; best.tol = tol; } if (!bad) break; }
    return best;
  }
  function station(line, ds) { const x = [line[0][0]], z = [line[0][1]]; let carry = 0;
    for (let q = 1; q < line.length; q++) { const a = line[q - 1], b = line[q], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue; let t = ds - carry; while (t <= L + 1e-9) { x.push(a[0] + (b[0] - a[0]) * t / L); z.push(a[1] + (b[1] - a[1]) * t / L); t += ds; } carry = L - (t - ds); }
    const e = line[line.length - 1]; if (Math.hypot(e[0] - x[x.length - 1], e[1] - z[z.length - 1]) > ds * 0.3) { x.push(e[0]); z.push(e[1]); } else { x[x.length - 1] = e[0]; z[z.length - 1] = e[1]; }
    const s = [0]; for (let i = 1; i < x.length; i++) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1])); return { s, x, z }; }

  /* ------------------------------------------------------------------------------------------------ the vertical alignment */
  /**
   * A finished grade along stationed ground: within ±G, crests no sharper than Rc, sags no sharper than Rs, the ends held.
   * Found by relaxation: pulled towards the ground, then pressed back inside the limits, many times over.
   * pins: [{ i, z }], stations whose elevation is given and is not moved. The line without them is found first; each pin
   * then lifts or lowers it by what it asks, eased out either side over the length a crest and a sag of the limiting
   * radii need (two pins close together are joined by one ease), and that is pressed inside the limits again. A pin the
   * limits cannot reach is kept, and the grade or curve it forces shows in the road's measures.
   */
  function gradeLine(s, ground, z0, z1, C, pins) {
    const P = (pins || []).filter((p) => p.i > 0 && p.i < s.length - 1 && Number.isFinite(p.z)).sort((a, b) => a.i - b.i); if (!P.length) return gradeRelax(s, ground, z0, z1, C, null, false);
    const base = gradeRelax(s, ground, z0, z1, C, null, false), n = s.length, T = new Float64Array(n), R = Math.max(C.crestRadius, C.sagRadius), ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
    const K = P.map((p) => ({ s: s[p.i], h: p.z - base[p.i], L: Math.max(40, 1.15 * Math.PI * Math.sqrt(Math.abs(p.z - base[p.i]) * R / 2)) }));
    for (let i = 0; i < n; i++) { let b = 0; while (b < K.length && K[b].s < s[i]) b++; const A = K[b - 1], B = K[b]; let o;
      if (A && B) o = B.s - A.s <= A.L + B.L ? A.h + (B.h - A.h) * ease((s[i] - A.s) / (B.s - A.s)) : A.h * (1 - ease((s[i] - A.s) / A.L)) + B.h * (1 - ease((B.s - s[i]) / B.L));
      else { const k = A || B; o = k.h * (1 - ease(Math.abs(s[i] - k.s) / k.L)); } T[i] = base[i] + o; }
    return gradeRelax(s, T, z0, z1, C, P, true);
  }
  /** The relaxation itself. `exact`: the target is already a grade line, to be kept where the limits allow (no smoothing first). */
  function gradeRelax(s, ground, z0, z1, C, pins, exact) {
    const n = s.length, zd = new Float64Array(n), fix = new Uint8Array(n), G = C.maxGradePct / 100 * 0.985, Rc = C.crestRadius * 1.03, Rs = C.sagRadius * 1.03;
    for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) { a += ground[k]; c++; } zd[i] = exact ? ground[i] : a / c; }
    zd[0] = z0; zd[n - 1] = z1; if (n < 3) return zd;
    for (const p of pins || []) { zd[p.i] = p.z; fix[p.i] = 1; }
    for (let it = 0; it < 400; it++) {
      if (it < 300) for (let i = 1; i < n - 1; i++) if (!fix[i]) zd[i] += 0.06 * (ground[i] - zd[i]);
      for (let i = 1; i < n - 1; i++) { if (fix[i]) continue; const d = G * (s[i] - s[i - 1]); zd[i] = clamp(zd[i], zd[i - 1] - d, zd[i - 1] + d); }
      for (let i = n - 2; i > 0; i--) { if (fix[i]) continue; const d = G * (s[i + 1] - s[i]); zd[i] = clamp(zd[i], zd[i + 1] - d, zd[i + 1] + d); }
      for (let sweep = 0; sweep < 2; sweep++) for (let i = 1; i < n - 1; i++) { if (fix[i]) continue; const h1 = s[i] - s[i - 1], h2 = s[i + 1] - s[i], mid = (zd[i - 1] * h2 + zd[i + 1] * h1) / (h1 + h2), hh = h1 * h2 / 2, lo = mid - hh / Rs, hi = mid + hh / Rc; if (zd[i] < lo) zd[i] = lo; else if (zd[i] > hi) zd[i] = hi; }
    }
    return zd;
  }

  /** One road, designed and measured. o: { z0, z1 (the elevations it must meet at its ends), id, from, to, key, parent, pins: [{ s, z }] } */
  function road(dem, F, line, curves, C, o) {
    o = o || {}; const S = station(line, C.ds), n = S.s.length, ground = S.x.map((x, i) => Site.height(dem, x, S.z[i]));
    const pins = [], taken = new Set(); for (const p of o.pins || []) { if (!p || !Number.isFinite(+p.s) || !Number.isFinite(+p.z)) continue; let b = 1, bd = Infinity; for (let i = 1; i < n - 1; i++) { const d = Math.abs(S.s[i] - p.s); if (d < bd) { bd = d; b = i; } } if (n > 2 && !taken.has(b)) { taken.add(b); pins.push({ i: b, s: S.s[b], z: +p.z }); } }
    pins.sort((a, b) => a.i - b.i);
    const zd = gradeLine(S.s, ground, o.z0 == null ? ground[0] : o.z0, o.z1 == null ? ground[n - 1] : o.z1, C, pins), grade = new Float64Array(n), radius = new Float64Array(n).fill(Infinity), widen = new Float64Array(n), issues = [];
    // horizontal radius at each station, from the stations either side of it
    for (let i = 2; i < n - 2; i++) { const ax = S.x[i - 2], az = S.z[i - 2], bx = S.x[i], bz = S.z[i], cx = S.x[i + 2], cz = S.z[i + 2], a = Math.hypot(bx - ax, bz - az), b = Math.hypot(cx - bx, cz - bz), c = Math.hypot(cx - ax, cz - az), area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
      if (area > 1e-3) radius[i] = a * b * c / (4 * area); if (radius[i] < 2000) widen[i] = Math.min(9, C.trailer * C.trailer / (2 * radius[i])); }
    let maxG = 0, minCrest = Infinity, minSag = Infinity, cut = 0, fill = 0, clear = 0, foot = 0, crossings = 0, over = 0, assist = 0, prevCut = 0, prevFill = 0, wasCross = false;
    const cutA = new Float64Array(n), fillA = new Float64Array(n), HV = [C.cutHV, C.fillHV], half = new Float64Array(n), left = [], right = [], dayL = [], dayR = []; let open = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), dsx = S.s[i1] - S.s[i0] || 1; grade[i] = (zd[i1] - zd[i0]) / dsx * 100; const ag = Math.abs(grade[i]); if (ag > maxG) maxG = ag;
      if (i > 0 && i < n - 1) { const h1 = S.s[i] - S.s[i - 1], h2 = S.s[i + 1] - S.s[i], curv = 2 * ((zd[i - 1] * h2 + zd[i + 1] * h1) / (h1 + h2) - zd[i]) / (h1 * h2); if (curv > 1e-7) minSag = Math.min(minSag, 1 / curv); else if (curv < -1e-7) minCrest = Math.min(minCrest, -1 / curv); }
      const tx = (S.x[i1] - S.x[i0]) / dsx, tz = (S.z[i1] - S.z[i0]) / dsx, hw = C.runWidth / 2 + C.shoulder + widen[i] / 2, steps = Math.max(4, Math.round(hw / 1.5)) * 2, dx = 2 * hw / steps; let ca = 0, fa = 0, dL = 0, dR = 0;
      for (let q = 0; q <= steps; q++) { const off = -hw + q * dx, d = Site.height(dem, S.x[i] - tz * off, S.z[i] + tx * off) - zd[i], w = q === 0 || q === steps ? dx / 2 : dx; if (d > 0) ca += d * w; else fa -= d * w; if (q === 0) dR = d; if (q === steps) dL = d; }
      for (const d of [dL, dR]) { if (d > 0) ca += 0.5 * d * d * HV[0] + C.ditch; else fa += 0.5 * d * d * HV[1]; }
      cutA[i] = ca; fillA[i] = fa; half[i] = hw;
      // the edges of the formation, and where the slope from each meets the ground (left is to the left going up the stations)
      const eL = [S.x[i] - tz * hw, S.z[i] + tx * hw], eR = [S.x[i] + tz * hw, S.z[i] - tx * hw], cL = catchPoint(dem, eL[0], eL[1], zd[i], -tz, tx, C), cR = catchPoint(dem, eR[0], eR[1], zd[i], tz, -tx, C);
      left.push(eL); right.push(eR); dayL.push([cL.x, cL.z, cL.cut ? 1 : 0, cL.w]); dayR.push([cR.x, cR.z, cR.cut ? 1 : 0, cR.w]); if (cL.open || cR.open) open++;
      const width = 2 * hw + cL.w + cR.w + 2 * C.clearing, seg = i ? S.s[i] - S.s[i - 1] : 0;
      if (i) { cut += (ca + prevCut) / 2 * seg; fill += (fa + prevFill) / 2 * seg; foot += width * seg; if (Site.sample(dem, dem.canopy, S.x[i], S.z[i]) > 3) clear += width * seg; }
      prevCut = ca; prevFill = fa;
      const k = Site.cellOf(dem, S.x[i], S.z[i]), isX = !!F.cross[k]; if (isX && !wasCross) { crossings++; issues.push({ s: S.s[i], x: S.x[i], z: S.z[i], type: 'crossing', text: 'Watercourse crossing: a culvert or bridge, sized for the stream and for fish passage' }); } wasCross = isX;
      if (F.block[k] && i > 2 && i < n - 3) issues.push({ s: S.s[i], x: S.x[i], z: S.z[i], type: 'constraint', text: 'The rounded line enters an excluded area' });
      if (ag > C.maxGradePct + 0.15) { if (ag > C.assistGradePct) over += seg; else assist += seg; }
    }
    if (assist > 0) issues.push({ type: 'grade', text: `${Math.round(assist)} m steeper than ${C.maxGradePct} % (to ${Math.min(maxG, C.assistGradePct).toFixed(1)} %): a tow or push vehicle is needed for loaded transports` });
    if (over > 0) issues.push({ type: 'grade', severe: true, text: `${Math.round(over)} m steeper than ${C.assistGradePct} % (${maxG.toFixed(1)} %): not passable for turbine transport; reroute or regrade` });
    if (open) issues.push({ type: 'slope', text: `At ${open} of ${n} sections a side slope does not meet the terrain within ${C.maxDaylight || 60} m: a retaining structure, a steeper slope in rock, or another line` });
    for (const p of pins) { const d = ground[p.i] - p.z; if (Math.abs(d) > 8) issues.push({ s: p.s, x: S.x[p.i], z: S.z[p.i], type: 'pin', text: `The elevation held at ${Math.round(p.s)} m is ${Math.abs(d).toFixed(1)} m ${d > 0 ? 'below' : 'above'} the terrain: a deep ${d > 0 ? 'cut' : 'fill'}` }); }
    if (minCrest < C.crestRadius * 0.9) issues.push({ type: 'crest', text: `A crest curve of ${Math.round(minCrest)} m radius (K ${(minCrest / 100).toFixed(1)}), sharper than ${C.crestRadius} m: a low trailer may ground` });
    if (minSag < C.sagRadius * 0.9) issues.push({ type: 'sag', text: `A sag curve of ${Math.round(minSag)} m radius (K ${(minSag / 100).toFixed(1)}), sharper than ${C.sagRadius} m: a blade or its tail may strike` });
    let minR = Infinity; for (const c of curves) { if (c.radius < minR) minR = c.radius; c.widening = Math.min(9, C.trailer * C.trailer / (2 * c.radius)); c.tailSwing = Math.sqrt(c.radius * c.radius + C.overhang * C.overhang) - c.radius;
      if (!c.ok) issues.push({ x: c.x, z: c.z, type: 'radius', text: `A ${c.deflection.toFixed(0)}° turn with room for only a ${Math.round(c.radius)} m radius (${C.minRadius} m wanted): open the corner out or widen it for the swept path` }); }
    const L = S.s[n - 1];
    return { id: o.id, from: o.from, to: o.to, key: o.key, parent: o.parent == null ? -1 : o.parent, pins, line, curves, s: S.s, x: S.x, z: S.z, ground, half: Array.from(half), left, right, dayL, dayR, grade: Array.from(zd), gradePct: Array.from(grade), widen: Array.from(widen), cutA: Array.from(cutA), fillA: Array.from(fillA),
      lengthM: L, cutM3: cut, fillM3: fill, maxGradePct: maxG, minRadiusM: minR, minCrestM: minCrest, minSagM: minSag, crossings, clearM2: clear, footprintM2: foot, aggregateM3: (C.runWidth + 2 * C.shoulder) * C.structure * L, issues };
  }

  /**
   * The cross-section of a road at station index i, looking up the stations: offsets in metres, left positive.
   * → { s, grade, ground: [[offset, elevation], …], design: [[offset, elevation], …] (catch point to catch point),
   *     left: { w, cut }, right: { w, cut }, cutA, fillA }
   */
  /**
   * The mass haul of a road: the running balance of cut over fill from its start, by average end areas of the sections.
   * Rising: cut is being made; falling: fill is being placed; back at a level it left: the earth between is balanced.
   * C.shrink: the fill that 1 m³ of cut makes (1 = none). → { s, cutA, fillA, cut: [cumulative m³], fill, mass,
   * endM3 (surplus if positive), peakM3, balances: [stations where the line returns to zero], haulM3m (the area under the
   * line: volume × distance), meanHaulM (that over the volume moved along the road) }
   */
  function massHaul(dem, r, C) {
    const n = r.s.length, cutA = new Float64Array(n), fillA = new Float64Array(n), cut = new Float64Array(n), fill = new Float64Array(n), mass = new Float64Array(n), k = C.shrink || 1, balances = []; let haul = 0, peak = 0;
    for (let i = 0; i < n; i++) { const S = section(dem, r, i, C); cutA[i] = S.cutA; fillA[i] = S.fillA; }
    for (let i = 1; i < n; i++) { const ds = r.s[i] - r.s[i - 1]; cut[i] = cut[i - 1] + (cutA[i] + cutA[i - 1]) / 2 * ds; fill[i] = fill[i - 1] + (fillA[i] + fillA[i - 1]) / 2 * ds; mass[i] = cut[i] * k - fill[i]; haul += Math.abs(mass[i] + mass[i - 1]) / 2 * ds; if (Math.abs(mass[i]) > Math.abs(peak)) peak = mass[i];
      if (i > 1 && mass[i - 1] !== 0 && (mass[i] === 0 || mass[i] * mass[i - 1] < 0)) balances.push(r.s[i - 1] + ds * Math.abs(mass[i - 1]) / (Math.abs(mass[i - 1]) + Math.abs(mass[i]))); }
    const moved = Math.min(cut[n - 1] * k, fill[n - 1]);
    return { s: r.s, cutA, fillA, cut, fill, mass, endM3: mass[n - 1], peakM3: peak, balances, haulM3m: haul, meanHaulM: moved > 1 ? haul / moved : 0 };
  }

  function section(dem, r, i, C) {
    const n = r.s.length; i = clamp(i | 0, 0, n - 1); const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), ds = r.s[i1] - r.s[i0] || 1, tx = (r.x[i1] - r.x[i0]) / ds, tz = (r.z[i1] - r.z[i0]) / ds;
    const hw = r.half[i], zd = r.grade[i], cf = C.crossfallPct / 100, run = Math.max(0.5, hw - C.shoulder), yRun = zd - cf * run, yEdge = yRun - 0.04 * C.shoulder, at = (off) => Site.height(dem, r.x[i] - tz * off, r.z[i] + tx * off);
    const side = (sg, day) => { const w = day[3], cut = !!day[2], o = [[sg * run, yRun], [sg * hw, yEdge]]; if (w <= 0) return { pts: o, w, cut };
      if (cut) { o.push([sg * (hw + Math.min(w, C.ditchW) / 2), yEdge - C.ditchD]); if (w > C.ditchW) o.push([sg * (hw + C.ditchW), zd]); } o.push([sg * (hw + w), at(sg * (hw + w))]); return { pts: o, w, cut }; };
    const L = side(1, r.dayL[i]), R = side(-1, r.dayR[i]), lo = -(hw + R.w + 6), hi = hw + L.w + 6, ground = []; for (let o = lo; o <= hi + 1e-6; o += 1) ground.push([o, at(o)]);
    return { s: r.s[i], grade: zd, ground, design: R.pts.slice().reverse().concat([[0, zd]], L.pts), left: { w: L.w, cut: L.cut }, right: { w: R.w, cut: R.cut }, cutA: r.cutA[i], fillA: r.fillA[i] };
  }
  /** A road's finished elevation at a distance along it. */
  function gradeAt(r, s) { const n = r.s.length; if (s <= 0) return r.grade[0]; if (s >= r.s[n - 1]) return r.grade[n - 1]; let i = 1; while (r.s[i] < s) i++; const t = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1); return r.grade[i - 1] + (r.grade[i] - r.grade[i - 1]) * t; }

  /* ------------------------------------------------------------------------------------------------ the whole of it */
  /** The design elevation of a road at the point nearest to (x, z), and that point. */
  function nearestOn(r, x, z) { let b = 0, bd = Infinity; for (let i = 0; i < r.s.length; i++) { const d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return { x: r.x[b], z: r.z[b], y: r.grade[b], s: r.s[b] }; }
  /**
   * The civil works for a layout. ctx: { dem, turbines: [{ id, x, z }], turbine, entrance: { x, z }, criteria, prep,
   * progress(fraction, text) }
   * → { criteria, pads, yard, roads, totals, issues, unreached }
   */
  function design(ctx) {
    const { dem, turbines, turbine: t } = ctx, C = ctx.criteria || criteria(t), prep = ctx.prep || Site.prepare(dem), F = routingFields(dem, prep, C), n = dem.n, say = ctx.progress || (() => {}), O = ctx.overrides;
    const ent = ctx.entrance || dem.entrance || { x: 0, z: dem.half - 100 }, pads = turbines.map((tp, i) => relevel(dem, { ...padFor(dem, tp, C, F.block), id: 'P' + (i + 1), turbine: tp.id || 'T' + (i + 1), tx: tp.x, tz: tp.z }, C, F.block, O));
    // the yard: the flattest unobstructed place a short way in from the entrance
    let yard = null; for (let q = 0; q < 48; q++) { const ang = q / 48 * 6.283, d = 140 + (q % 4) * 70, x = ent.x + Math.cos(ang) * d, z = ent.z + Math.sin(ang) * d; if (!Site.inside(dem, x, z, 120)) continue;
      for (let o = 0; o < 4; o++) { const p = platform(dem, x, z, o * Math.PI / 4, C.yardL, C.yardW, C, F.block); if (p.blocked) continue; if (!yard || p.cutM3 + p.fillM3 < yard.cutM3 + yard.fillM3) yard = p; } }
    if (yard) { yard.id = 'Yard'; yard.name = 'Substation and laydown yard'; yard = relevel(dem, yard, C, F.block, O); }

    const eCell = Site.cellOf(dem, ent.x, ent.z), tree = [eCell], owner = new Int32Array(n * n).fill(-1), roads = [], unreached = [], targets = new Map();
    if (yard) targets.set(Site.cellOf(dem, yard.cx, yard.cz), yard); for (const p of pads) targets.set(Site.cellOf(dem, p.cx, p.cz), p);
    const total = targets.size; F.block[eCell] = 0;
    while (targets.size) {
      const path = cheapest(dem, F, C, tree, [...targets.keys()]); if (!path) { for (const p of targets.values()) unreached.push(p.id); break; }
      const end = path[path.length - 1], pad = targets.get(end); targets.delete(end);
      const pts = path.map((k) => [Site.xOf(dem, k), Site.zOf(dem, k)]), parent = owner[path[0]]; let z0 = Site.height(dem, pts[0][0], pts[0][1]), from = 'Entrance';
      if (parent >= 0) { const j = nearestOn(roads[parent], pts[0][0], pts[0][1]); pts[0] = [j.x, j.z]; z0 = j.y; from = roads[parent].id + ' @ ' + Math.round(j.s) + ' m'; } else { pts[0] = [ent.x, ent.z]; z0 = Site.height(dem, ent.x, ent.z); }
      pts[pts.length - 1] = [pad.cx, pad.cz];
      if (pts.length < 2 || Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) < 1) { say(1 - targets.size / total, 'Roads…'); continue; }
      const A = align(pts, C, dem.cell), key = padKey(pad), r = road(dem, F, A.line, A.curves, C, { z0, z1: pad.elev, id: 'R' + (roads.length + 1), from, to: pad.id, key, parent, pins: O && O.roads && O.roads[key] });
      roads.push(r); for (const k of path) { if (owner[k] < 0) { owner[k] = roads.length - 1; tree.push(k); } }
      say(1 - targets.size / total, 'Roads…');
    }

    return measure(dem, C, t, turbines, pads, yard, roads, unreached, ent);
  }
  const padKey = (p) => p.turbine || 'Yard';
  /** A pad levelled again where it lies: at the elevation held for it, or at its balance; and its daylight line. */
  function relevel(dem, p, C, block, O) {
    const held = O && O.pads ? O.pads[padKey(p)] : null, q = platform(dem, p.cx, p.cz, p.angle, p.L, p.W, C, block, held);
    const out = { ...q, id: p.id, turbine: p.turbine, tx: p.tx, tz: p.tz, name: p.name }; out.daylight = padDaylight(dem, out, C); return out;
  }
  /** The quantities and the issues of pads and roads already designed. */
  function measure(dem, C, t, turbines, pads, yard, roads, unreached, ent) {
    const T = { roadM: 0, cutM3: 0, fillM3: 0, aggregateM3: 0, clearHa: 0, footprintHa: 0, crossings: 0, padCutM3: 0, padFillM3: 0, padHa: 0, curves: 0 }, issues = [];
    for (const r of roads) { T.roadM += r.lengthM; T.cutM3 += r.cutM3; T.fillM3 += r.fillM3; T.aggregateM3 += r.aggregateM3; T.clearHa += r.clearM2 / 1e4; T.footprintHa += r.footprintM2 / 1e4; T.crossings += r.crossings; T.curves += r.curves.length; for (const i of r.issues) issues.push({ ...i, road: r.id }); }
    for (const p of pads.concat(yard ? [yard] : [])) { T.padCutM3 += p.cutM3; T.padFillM3 += p.fillM3; T.padHa += p.areaM2 / 1e4; T.aggregateM3 += p.areaM2 * C.structure; if (Site.sample(dem, dem.canopy, p.cx, p.cz) > 3) T.clearHa += p.areaM2 * 1.3 / 1e4;
      if (p.fixed && Math.abs(p.elev - p.balanceElev) > 0.05) T.padsHeld = (T.padsHeld || 0) + 1;
      if (p.blocked) issues.push({ x: p.cx, z: p.cz, type: 'constraint', pad: p.id, text: p.id + ': no place beside the tower clear of the constraints' });
      if (p.maxCut > 6 || p.maxFill > 6) issues.push({ x: p.cx, z: p.cz, type: 'pad', pad: p.id, text: `${p.id}: ${Math.max(p.maxCut, p.maxFill).toFixed(1)} m of ${p.maxCut > p.maxFill ? 'cut' : 'fill'} to level the hardstand: steep ground for a crane pad` }); }
    for (const id of unreached) issues.push({ type: 'unreached', severe: true, text: id + ': no road can reach it without crossing an excluded area' });
    const fnd = Math.PI * (C.foundationDia / 2) ** 2 * C.foundationDepth * turbines.length;
    T.foundationCutM3 = fnd; T.concreteM3 = C.concretePerMW * t.mw * turbines.length; T.earthCutM3 = T.cutM3 + T.padCutM3 + fnd; T.earthFillM3 = T.fillM3 + T.padFillM3; T.netM3 = T.earthCutM3 - T.earthFillM3; T.cableM = T.roadM * 1.05; T.disturbedHa = T.footprintHa + T.padHa * 1.3;
    T.maxGradePct = roads.reduce((m, r) => Math.max(m, r.maxGradePct), 0); T.minRadiusM = roads.reduce((m, r) => Math.min(m, r.minRadiusM), Infinity);
    return { criteria: C, pads, yard, roads, totals: T, issues, unreached, entrance: ent };
  }


  /**
   * The same alignment, graded again: pads at the elevations held for them (or their balance), each road's grade line
   * through its control points, from its junction (at the level its parent now has there) to its pad. Nothing is routed.
   * ctx: { dem, turbines, turbine, criteria, prep, overrides }
   */
  function regrade(civ, ctx) {
    const { dem, turbine: t } = ctx, C = ctx.criteria || civ.criteria, F = routingFields(dem, ctx.prep || Site.prepare(dem), C), O = ctx.overrides;
    const pads = civ.pads.map((p) => relevel(dem, p, C, F.block, O)), yard = civ.yard ? relevel(dem, civ.yard, C, F.block, O) : null, all = pads.concat(yard ? [yard] : []), roads = [];
    for (const r0 of civ.roads) { const a = r0.line[0], pad = all.find((p) => p.id === r0.to), z0 = r0.parent >= 0 && roads[r0.parent] ? nearestOn(roads[r0.parent], a[0], a[1]).y : Site.height(dem, a[0], a[1]);
      roads.push(road(dem, F, r0.line, r0.curves.map((c) => ({ x: c.x, z: c.z, deflection: c.deflection, radius: c.radius, ok: c.ok })), C, { z0, z1: pad ? pad.elev : null, id: r0.id, from: r0.from, to: r0.to, key: r0.key, parent: r0.parent, pins: O && O.roads && O.roads[r0.key] })); }
    return measure(dem, C, t, ctx.turbines || [], pads, yard, roads, civ.unreached || [], civ.entrance);
  }

  /**
   * Where to come in from the public road. Of the places offered (points on a public road), the one from which a road
   * can reach the most turbines without crossing what roads may not cross (water, wetland, the ground round a dwelling),
   * and among those the nearest to the turbines it reaches. A lake can leave no single entrance that serves every
   * machine: the rest are reported unreached. candidates: [[x, z], …]. → { x, z, reaches, of } or null
   */
  function entranceFor(dem, prep, C, turbines, candidates) {
    const F = routingFields(dem, prep, C), n = dem.n, comp = new Int32Array(n * n).fill(-1); let nc = 0;
    for (let s = 0; s < n * n; s++) { if (comp[s] >= 0 || F.block[s]) continue; const st = [s]; comp[s] = nc; while (st.length) { const k = st.pop(), i = k % n, j = (k / n) | 0; for (let m = 0; m < 8; m++) { const a = i + MOVES[m][0], b = j + MOVES[m][1]; if (a < 1 || b < 1 || a >= n - 1 || b >= n - 1) continue; const q = a + n * b; if (comp[q] < 0 && !F.block[q]) { comp[q] = nc; st.push(q); } } } nc++; }
    // a turbine stands on ground its pad was allowed: take the component of the nearest free cell
    const near = (x, z) => { const k = Site.cellOf(dem, x, z); if (comp[k] >= 0) return comp[k]; const i = k % n, j = (k / n) | 0; for (let r = 1; r <= 4; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < n && q < n && comp[p + n * q] >= 0) return comp[p + n * q]; } return -1; };
    const tc = turbines.map((t) => near(t.x, t.z)); let best = null;
    for (const [x, z] of candidates) { if (!Site.inside(dem, x, z, 160)) continue; const c = comp[Site.cellOf(dem, x, z)]; if (c < 0) continue; let reaches = 0, d = 0; turbines.forEach((t, i) => { if (tc[i] === c) { reaches++; d += Math.hypot(t.x - x, t.z - z); } });
      if (!reaches) continue; if (!best || reaches > best.reaches || (reaches === best.reaches && d < best.d)) best = { x, z, reaches, of: turbines.length, d }; }
    return best;
  }
  return { entranceFor, criteria, design, regrade, measure, padFor, platform, padDaylight, catchPoint, section, massHaul, gradeAt, padKey, routingFields, cheapest, simplify, fillet, align, station, gradeLine, road, nearestOn };
});
