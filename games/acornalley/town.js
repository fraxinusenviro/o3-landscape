/* OZONE Terrain & Vegetation Engine — ACORN ALLEY'S TOWN: the level's mapped roads built as streets, for the view along them.
 *
 * From the road graph acorn.js makes, and what the map says of each road (its width, whether it is paved, its name), this lays out
 * the carriageway with its kerbs and sidewalks, corners rounded from kerb to kerb, the paint, wooden poles with their wires and
 * lamps, what stands along a sidewalk, parked cars, and barriers across every street the maze does not go down. It is in the
 * buildings' vertices (osm.js, cityworks.js: 13 numbers each) and is drawn by the buildings' program (layers.js drawBuildings),
 * so it takes their photographs, light and shadows.
 *
 *   const T = OzoneAcornTown.plan({ g0 (every road), g (the maze), roads (gis.js: line, half, paved, name), buildings (osm.js), width, depth, ground(x, z) })
 *   T.edges    g0's edges with { half, paved, kerb, name, maze }          T.jobs   [{ id, x, z, r, road, make() → { verts, indices } }]
 *   T.cars     [{ x, z, h, model, paint }]                                T.shut   [{ x, z, h }] the barriers
 *   T.lamps    [{ x, y, z }] where the street lamps hang
 *   T.inside(x, z)      in a building?                                    T.nameAt(x, z) the street there
 *   OzoneAcornTown.dress(buildings) → the same buildings in this town's paint, copies: the level's own are left alone
 *
 * Nothing here is random: the same level is the same town. No DOM or GL; test/acorntown.test.js. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports, need = (name, file) => root[name] || (node ? require(file) : null);
  const m = factory(need('OzoneCityWorks', '../../cityworks.js'), need('OzoneBuildings', '../../buildings.js'), need('HRDEMOsm', '../../osm.js'));
  if (node) module.exports = m; else root.OzoneAcornTown = m;
})(typeof self !== 'undefined' ? self : globalThis, function (WK, BK, OSM) {
  'use strict';
  const K = BK.SKIN, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
  const KERB = 0.15, WALK = 1.75, UP = 0.05, PAINT = 0.03, POLE = 8.6;
  const ASPHALT = [0.3, 0.305, 0.305], GRAVEL = [0.46, 0.42, 0.36], STONE = [0.66, 0.65, 0.62], SLAB = [0.6, 0.59, 0.555], WHITE = [0.93, 0.93, 0.9], YELLOW = [0.95, 0.76, 0.2];

  /* ---- finding things by where they are */
  function bins(cell) { const m = new Map(); return {
    add(v, x0, z0, x1, z1) { for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) { const k = i + '/' + j; if (!m.has(k)) m.set(k, []); m.get(k).push(v); } },
    get: (x, z) => m.get(Math.floor(x / cell) + '/' + Math.floor(z / cell)) || [] }; }
  const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  function inRing(x, z, R) { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if (R[i][1] > z !== R[j][1] > z && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; }

  /** Along an edge: [x, z, dx, dz] at s metres from its a end, the heading taken over a few metres so a bend is a curve. */
  function along(e, s) {
    const at = (q) => { q = clamp(q, 0, e.len); let i = 1; while (i < e.cum.length - 1 && e.cum[i] < q) i++; const t = (q - e.cum[i - 1]) / (e.cum[i] - e.cum[i - 1] || 1), a = e.pts[i - 1], b = e.pts[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const p = at(s), u = at(s - 2.5), v = at(s + 2.5), l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [p[0], p[1], (v[0] - u[0]) / l, (v[1] - u[1]) / l];
  }

  /**
   * How two neighbouring arms of a junction meet: a and b are { u: [x, z] outward, half }, b the next round from a (atan2 growing).
   * → { ta, tb } how far out along each the kerb starts, and `corner`, where the two kerb lines cross (null where they run on).
   */
  function meet(a, b, most = 45) {
    let th = Math.atan2(b.u[1], b.u[0]) - Math.atan2(a.u[1], a.u[0]); while (th <= 1e-6) th += Math.PI * 2;
    if (th > 2.85) return { ta: 2, tb: 2, corner: null };
    const s = Math.sin(th), c = Math.cos(th), da = (b.half + a.half * c) / s, db = (a.half + b.half * c) / s, f = Math.min(6, 4.5 / Math.tan(th / 2));
    return { ta: clamp(da + f, 0.5, most), tb: clamp(db + f, 0.5, most), corner: da < most && db < most ? [a.u[0] * da - a.u[1] * a.half, a.u[1] * da + a.u[0] * a.half] : null };
  }

  function plan(o) {
    const { g0, g, roads, ground } = o, hx = (o.width || 1000) / 2, hz = (o.depth || 1000) / 2, seed = o.seed || 7, y = (x, z, up) => ground(clamp(x, -hx, hx), clamp(z, -hz, hz)) + up;
    /* ---- what the map says of each road */
    const roadBins = bins(40); for (const r of roads || []) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i]; roadBins.add({ r, a, b }, Math.min(a[0], b[0]) - 8, Math.min(a[1], b[1]) - 8, Math.max(a[0], b[0]) + 8, Math.max(a[1], b[1]) + 8); }
    const roadAt = (x, z) => { let best = null, bd = 8; for (const q of roadBins.get(x, z)) { const d = segDist(x, z, q.a, q.b); if (d < bd) { bd = d; best = q.r; } } return best; };
    const mazeBins = bins(20); for (const e of g.edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i]; mazeBins.add([a, b], Math.min(a[0], b[0]) - 2, Math.min(a[1], b[1]) - 2, Math.max(a[0], b[0]) + 2, Math.max(a[1], b[1]) + 2); }
    const inMaze = (x, z) => mazeBins.get(x, z).some(([a, b]) => segDist(x, z, a, b) < 1.2);
    const edges = g0.edges.map((e) => {
      const votes = new Map(); for (const f of [0.2, 0.5, 0.8]) { const p = along(e, e.len * f), r = roadAt(p[0], p[1]); if (r) votes.set(r, (votes.get(r) || 0) + 1); }
      const r = [...votes].sort((p, q) => q[1] - p[1])[0], w = r ? r[0] : { half: 3.5, paved: true, name: '' }, m = along(e, e.len / 2);
      return { id: e.id, a: e.a, b: e.b, pts: e.pts, cum: e.cum, len: e.len, half: clamp(w.half || 3.5, 2.4, 6), paved: w.paved !== false, kerb: w.paved !== false && (w.half || 3.5) >= 3.2, name: w.name || '', maze: inMaze(m[0], m[1]) };
    });

    /* ---- the junctions: their arms in order round them, and where each kerb begins */
    const nodes = g0.nodes.map((n) => {
      const arms = []; for (const ei of new Set(n.edges)) { const e = edges[ei]; for (const end of [0, 1]) if ((end ? e.b : e.a) === n.id) { const p = along(e, end ? e.len - Math.min(9, e.len / 2) : Math.min(9, e.len / 2)), d = Math.hypot(p[0] - n.x, p[1] - n.z) || 1; arms.push({ e, end, u: [(p[0] - n.x) / d, (p[1] - n.z) / d], half: e.half, left: 0.5, right: 0.5 }); } }
      arms.sort((p, q) => Math.atan2(p.u[1], p.u[0]) - Math.atan2(q.u[1], q.u[0]));
      const corners = []; if (arms.length > 1) arms.forEach((a, i) => { const b = arms[(i + 1) % arms.length], m = meet(a, b); a.right = Math.min(m.ta, a.e.len * 0.45); b.left = Math.min(m.tb, b.e.len * 0.45); corners.push({ a, b, at: m.corner }); });
      // Who has the way: the pair that goes straightest on; the others stop.
      let main = null, bd = -0.5; for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) { const c = arms[i].u[0] * arms[j].u[0] + arms[i].u[1] * arms[j].u[1]; if (c < bd) { bd = c; main = [arms[i], arms[j]]; } }
      for (const a of arms) { a.open = Math.max(a.left, a.right); a.stop = arms.length > 2 && !(main && main.includes(a)); }
      return { id: n.id, x: n.x, z: n.z, arms, corners };
    });
    for (const n of nodes) for (const a of n.arms) { a.node = n; a.e[a.end ? 'to' : 'from'] = a; }
    // An arm's right (atan2 growing) is the edge's +1 side at its a end, the −1 side at its b end.
    const startOf = (e, side) => { const a = e.from; return a ? (side > 0 ? a.right : a.left) : 0; }, stopOf = (e, side) => { const b = e.to; return e.len - (b ? (side > 0 ? b.left : b.right) : 0); };

    const edgeBins = bins(24); for (const e of edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], r = e.half + 4; edgeBins.add({ e, a, b }, Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r); }
    /** How far a point is from the nearest carriageway's edge (negative on it), leaving out road `not`; 4 or more is far. */
    const off = (x, z, not) => { let d = 4; for (const q of edgeBins.get(x, z)) if (q.e !== not) d = Math.min(d, segDist(x, z, q.a, q.b) - q.e.half); return d; };
    const homes = bins(24); for (const b of o.buildings || []) { const R = b.rings && b.rings[0]; if (!R || R.length < 4) continue; const X = R.map((p) => p[0]), Z = R.map((p) => p[1]); homes.add(R, Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)); }
    const inside = (x, z) => homes.get(x, z).some((R) => inRing(x, z, R));
    const clear = (x, z, r) => !inside(x, z) && !inside(x + r, z) && !inside(x - r, z) && !inside(x, z + r) && !inside(x, z - r);
    const free = (x, z, r) => Math.abs(x) < hx - 6 && Math.abs(z) < hz - 6 && off(x, z) > r && clear(x, z, r);

    /* ---- the ground of a street */
    const put = (M, x, h, z, n, c, k, i0, i1, i2) => { M.V.push(x, h, z, n[0], n[1], n[2], c[0], c[1], c[2], 10 + k, i0, i1, i2); return M.V.length / 13 - 1; };
    const quad = (M, P, n, c, k, info) => { const f = P.map((p) => put(M, p[0], p[1], p[2], n, c, k, ...info)); M.I.push(f[0], f[1], f[2], f[0], f[2], f[3]); };
    const TOP = [0, 1, 0];
    /** A kerb and its sidewalk along a line of { x, z, nx, nz } (outward from the road). */
    function kerbs(M, L, not) {
      let last = null;
      for (const p of L) {
        const at = (d) => [p.x + p.nx * d, p.z + p.nz * d], [wx, wz] = at(WALK); if (off(wx, wz, not) < 0.6 || !not && off(p.x + p.nx * 0.3, p.z + p.nz * 0.3) < 0) { last = null; continue; }
        const q = [[0, UP - 0.03], [0, KERB + UP], [0.2, KERB + UP], [WALK, KERB + UP], [WALK + 0.35, -0.12]].map(([d, h]) => { const [x, z] = at(d); return [x, y(x, z, h), z]; }), n = [-p.nx, 0, -p.nz];
        if (last) { const A = last.q, s = [A, q]; quad(M, [A[0], q[0], q[1], A[1]], n, STONE, K.concrete, [0, 0, 2]); quad(M, [A[1], q[1], q[2], A[2]], TOP, STONE, K.concrete, [0, 0, 2]); quad(M, [A[2], q[2], q[3], A[3]], TOP, SLAB, K.concrete, [0, 0, 2]); quad(M, [s[0][3], s[1][3], s[1][4], s[0][4]], TOP, SLAB, K.concrete, [0, 0, 2]); }
        last = { q };
      }
    }
    const stripe = (M, e, s0, s1, o0, o1, col) => { const n = Math.max(1, Math.ceil((s1 - s0) / 2.5)); let last = null; for (let k = 0; k <= n; k++) { const [x, z, dx, dz] = along(e, s0 + (s1 - s0) * k / n), r = [o0, o1].map((c) => { const px = x - dz * c, pz = z + dx * c; return [px, y(px, pz, UP + PAINT), pz]; }); if (last) quad(M, [last[0], r[0], r[1], last[1]], TOP, col, K.paint, [0, 0, 1]); last = r; } };
    function street(e) {
      const M = WK.maker(), n = Math.max(1, Math.ceil(e.len / 2.5)), across = 4, h = e.half; let last = null;
      const inJunction = (s) => (e.from && e.from.node.arms.length > 1 && s < e.from.open) || (e.to && e.to.node.arms.length > 1 && s > e.len - e.to.open);
      for (let k = 0; k <= n; k++) {
        const s = e.len * k / n, [x, z, dx, dz] = along(e, s), row = [], j = inJunction(s);
        for (let q = 0; q <= across; q++) { const c = (q / across * 2 - 1) * h, px = x - dz * c, pz = z + dx * c; row.push([px, y(px, pz, UP), pz, j ? 9 : h - Math.abs(c), c]); }
        if (last) { const f = (p) => put(M, p[0], p[1], p[2], TOP, e.paved ? ASPHALT : GRAVEL, e.paved ? K.asphalt : K.gravel, p[3], p[4], h), a = last.map(f), b = row.map(f); for (let q = 0; q < across; q++) M.I.push(a[q], b[q], b[q + 1], a[q], b[q + 1], a[q + 1]); }
        last = row;
      }
      if (e.kerb) for (const side of [-1, 1]) {
        const s0 = startOf(e, side), s1 = stopOf(e, side), m = Math.max(1, Math.ceil((s1 - s0) / 2)), L = []; if (s1 - s0 < 0.5) continue;
        for (let k = 0; k <= m; k++) { const [x, z, dx, dz] = along(e, s0 + (s1 - s0) * k / m); L.push({ x: x - dz * h * side, z: z + dx * h * side, nx: -dz * side, nz: dx * side }); } kerbs(M, L, e);
      }
      if (!e.paved || h < 3.2) return M.mesh();
      // The paint: a broken line down the middle; at a junction a crossing, and a bar where one stops.
      const cut = (a) => (a && a.node.arms.length > 2 ? a.open + (e.len > 40 ? 5.4 : 1) : a && a.node.arms.length === 2 ? 0 : 3), f = cut(e.from), t = e.len - cut(e.to);
      for (let s = f; s < t - 0.5; s += 9) stripe(M, e, s, Math.min(t, s + 3), -0.07, 0.07, YELLOW);
      for (const a of [e.from, e.to]) {
        if (!a || a.node.arms.length < 3 || e.len < 40 || !e.kerb) continue; const S = (s0, s1, o0, o1) => (a.end ? stripe(M, e, e.len - s1, e.len - s0, o0, o1, WHITE) : stripe(M, e, s0, s1, -o1, -o0, WHITE)), L = a.open; // o: to the right of one who drives in
        for (let c = -h + 0.45; c < h - 0.4; c += 1.05) S(L + 0.6, L + 3.4, c, c + 0.55); if (a.stop) S(L + 4.3, L + 4.75, 0.15, h - 0.25);
      }
      return M.mesh();
    }
    /** A junction's own ground: what is left between the arms, out to the rounded corners, with the kerb round each; a road's end, rounded. */
    function junction(n) {
      const M = WK.maker(), pave = n.arms.some((a) => a.e.paved), c = pave ? ASPHALT : GRAVEL, k = pave ? K.asphalt : K.gravel, fan = (P) => {
        const R = [0, 0.35, 0.7, 1].map((f) => P.map((p) => { const x = n.x + (p.x - n.x) * f, z = n.z + (p.z - n.z) * f; return [x, y(x, z, UP), z]; })); for (let r = 1; r < R.length; r++) for (let i = 1; i < P.length; i++) quad(M, [R[r - 1][i - 1], R[r][i - 1], R[r][i], R[r - 1][i]], TOP, c, k, [9, 9, 9]); };
      if (n.arms.length === 1) {
        const a = n.arms[0], t = Math.atan2(a.u[1], a.u[0]), L = []; for (let i = 0; i <= 12; i++) { const w = t + Math.PI / 2 + Math.PI * i / 12, v = [Math.cos(w), Math.sin(w)]; L.push({ x: n.x + v[0] * a.half, z: n.z + v[1] * a.half, nx: v[0], nz: v[1] }); } fan(L); if (a.e.kerb) kerbs(M, L, a.e); return M.mesh();
      }
      for (const q of n.corners) {
        const kerbAt = (a, s, way) => { const [x, z, dx, dz] = along(a.e, a.end ? a.e.len - s : s), f = a.end ? -1 : 1, u = [dx * f, dz * f], m = [-u[1] * way, u[0] * way]; return { x: x + m[0] * a.half, z: z + m[1] * a.half, nx: m[0], nz: m[1] }; };
        const A = kerbAt(q.a, q.a.right, 1), B = kerbAt(q.b, q.b.left, -1), C = q.at ? [n.x + q.at[0], n.z + q.at[1]] : [(A.x + B.x) / 2, (A.z + B.z) / 2], L = [];
        for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t, dx = 2 * u * (C[0] - A.x) + 2 * t * (B.x - C[0]), dz = 2 * u * (C[1] - A.z) + 2 * t * (B.z - C[1]), l = Math.hypot(dx, dz) || 1; let nx = -dz / l, nz = dx / l; if (nx * (A.nx + B.nx * 0.5) + nz * (A.nz + B.nz * 0.5) < 0) { nx = -nx; nz = -nz; } if (i === 0) [nx, nz] = [A.nx, A.nz]; if (i === 8) [nx, nz] = [B.nx, B.nz]; L.push({ x: u * u * A.x + 2 * u * t * C[0] + t * t * B.x, z: u * u * A.z + 2 * u * t * C[1] + t * t * B.z, nx, nz }); }
        fan(L); if (q.a.e.kerb && q.b.e.kerb) kerbs(M, L, null);
      }
      return M.mesh();
    }

    /* ---- what stands along it */
    const facing = (fx, fz) => Math.atan2(-fx, fz), props = [], lines = [], cars = [], shut = [];
    const add = (kind, x, z, yaw, h, extra) => props.push({ kind, x, z, yaw, h, extra });
    for (const e of edges) {
      const S = (s, side, d) => { const [x, z, dx, dz] = along(e, s), nx = -dz * side, nz = dx * side; return { x: x + nx * (e.half + d), z: z + nz * (e.half + d), nx, nz, dx, dz }; };
      if (!e.kerb) continue; const side = hash(seed, e.id, 1) < 0.5 ? 1 : -1, s0 = Math.max(startOf(e, -1), startOf(e, 1)) + 7, s1 = Math.min(stopOf(e, -1), stopOf(e, 1)) - 7;
      // Poles down one side, behind the sidewalk.
      const row = []; if (s1 - s0 > 18) { const n = Math.max(1, Math.round((s1 - s0) / 36)); for (let i = 0; i <= n; i++) { const p = S(s0 + (s1 - s0) * i / n, side, WALK + 0.55); if (free(p.x, p.z, 0.5)) row.push({ x: p.x, z: p.z, yaw: facing(-p.nx, -p.nz), i }); } } if (row.length) lines.push({ e, row });
      // Furniture on the kerb side of the sidewalk, one kind to a place.
      for (const d of [-1, 1]) for (let s = s0 + 4 + 6 * hash(seed, e.id, d + 5), i = 0; s < s1 - 3; s += 13 + 9 * hash(e.id, i, d + 9), i++) {
        const r = hash(e.id * 1.7, i, d + 2), h = hash(e.id, i, d + 3), kind = r < 0.16 ? 'hydrant' : r < 0.3 ? 'wheelies' : r < 0.42 ? 'bin' : r < 0.52 ? 'bench' : r < 0.6 ? 'mail' : r < 0.67 ? 'planter' : r < 0.72 ? 'recycle' : r < 0.76 ? 'news' : r < 0.79 ? 'cabinet' : null; if (!kind) continue;
        const back = kind === 'bench' || kind === 'planter' || kind === 'cabinet', p = S(s, d, back ? WALK - 0.45 : 0.62); if (off(p.x, p.z) > 0.3 && clear(p.x, p.z, 0.8) && !row.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.8)) add(kind, p.x, p.z, facing(-p.nx, -p.nz), h);
      }
      // Cars at the kerb, facing the way that side goes; none where the street is narrow or a crossing is near.
      if (e.half >= 4) for (const d of [-1, 1]) for (let s = s0 + 5, i = 0; s < s1 - 4; s += 7.2, i++) { if (hash(e.id * 3.1, i, d + 20) > 0.24) continue; const p = S(s, d, -1.12); if (off(p.x, p.z, e) < 1.5 || Math.abs(p.x) > hx - 8 || Math.abs(p.z) > hz - 8) continue; const v = hash(e.id, i, d + 30); cars.push({ x: p.x, z: p.z, h: [p.dx * d, p.dz * d], model: Math.floor(v * 10), paint: Math.floor(hash(e.id, i, d + 40) * 8) }); }
    }
    for (const n of nodes) {
      const maze = n.arms.some((a) => a.e.maze); if (n.arms.length < 2 && !maze) continue;
      for (const a of n.arms) {
        const across = [-a.u[1], a.u[0]], P = (s, c) => { const [x, z, dx, dz] = along(a.e, a.end ? a.e.len - s : s), f = a.end ? -1 : 1; return { x: x - dz * f * c, z: z + dx * f * c, u: [dx * f, dz * f] }; }; void across;
        // A stop sign on the right of whoever comes in, facing them (their right is this arm's left).
        if (a.stop && a.e.kerb && a.e.len > 30) { const p = P(a.open + 4.6, -(a.half + 0.5)); if (off(p.x, p.z) > 0.2 && clear(p.x, p.z, 0.4)) add('sign', p.x, p.z, facing(p.u[0], p.u[1]), 0, 'stop'); }
        // The way out of the maze is shut: barriers across it, a diamond before them, cones at the kerbs.
        const out = maze && !a.e.maze, edge = a.e.maze && n.arms.length === 1; if (!out && !edge || a.e.len < 6) continue; const s = out ? Math.min(a.open + 6.5, a.e.len * 0.6) : 1.2, f = out ? -1 : 1, k = Math.max(2, Math.round(a.half * 2 / 2.8)), w = a.half * 2 / k;
        for (let i = 0; i < k; i++) { const p = P(s, -a.half + w * (i + 0.5)); add('barrier', p.x, p.z, facing(p.u[0] * f, p.u[1] * f), hash(n.id, i), { l: w - 0.12 }); } for (const c of [-1, 1]) { const p = P(s + f * 1.5, c * (a.half - 0.6)); add('cone', p.x, p.z, 0, 0); }
        const m = P(s + f * 1.7, a.half * 0.3); add('worksign', m.x, m.z, facing(m.u[0] * f, m.u[1] * f), 0.4, 'works'); const q = P(s, 0); shut.push({ x: q.x, z: q.z, h: q.u });
      }
    }
    /** Where the raccoons live: bins and bags heaped at the corner of the den's junction with the most room. */
    const den = o.den != null && nodes.length ? nodes.reduce((p, q) => (Math.hypot(q.x - g.nodes[o.den].x, q.z - g.nodes[o.den].z) < Math.hypot(p.x - g.nodes[o.den].x, p.z - g.nodes[o.den].z) ? q : p)) : null;
    if (den) { let best = null; for (let d = 7; d < 16 && !best; d += 1) for (let i = 0; i < 24; i++) { const w = i / 24 * Math.PI * 2, x = den.x + Math.cos(w) * d, z = den.z + Math.sin(w) * d; if (free(x, z, 1.4)) { best = { x, z }; break; } }
      if (best) { const f = [den.x - best.x, den.z - best.z], l = Math.hypot(...f), yaw = facing(f[0] / l, f[1] / l), c = Math.cos(yaw), s = Math.sin(yaw), at = (x, z) => [best.x + x * c - z * s, best.z + x * s + z * c]; props.push({ kind: 'dumpster', x: best.x, z: best.z, yaw, h: 0.1 }); for (const [kind, x, z] of [['bags', 1.9, 0.3], ['bags', -1.9, 0.5], ['crate', 2.7, -0.3], ['litter', 0.4, 1.5]]) { const [px, pz] = at(x, z); if (off(px, pz) > -0.4 && WK.PROPS.includes(kind)) props.push({ kind, x: px, z: pz, yaw: yaw + x, h: hash(x, z) }); } } }

    const foot = (x, z) => { const d = off(x, z); return y(x, z, d > 0 && d < WALK ? KERB + UP : d <= 0 ? UP : 0); };
    function furniture(L) { const M = WK.maker(); for (const p of L) { M.at(p.x, foot(p.x, p.z), p.z, p.yaw); WK.shape(M, p.kind, p.h, p.extra); } return M.mesh(); }
    /** A row of wooden poles: a crossarm and its insulators, a can on every third, a lamp over the street, four wires to the next. */
    function poles(l) {
      const M = WK.maker(), WOOD = [0.36, 0.27, 0.19], IRON = [0.4, 0.42, 0.43]; let last = null;
      for (const p of l.row) {
        const base = y(p.x, p.z, -0.1); M.at(p.x, base, p.z, p.yaw); M.turned(0, 0, [[0.16, 0], [0.1, POLE]], 8, WOOD, K.wood); M.box(-1.1, 1.1, POLE - 0.75, POLE - 0.6, 0.08, 0.2, WOOD, K.wood); for (const x of [-1, -0.35, 0.35, 1]) M.turned(x, 0.14, [[0.045, POLE - 0.6], [0.06, POLE - 0.5], [0.03, POLE - 0.42]], 6, [0.5, 0.54, 0.52], K.paint, [0, 0.7, 1]);
        if ((p.i + l.e.id) % 3 === 0) M.turned(0.36, 0, [[0.22, POLE - 2.3], [0.24, POLE - 2.25], [0.24, POLE - 1.4], [0.12, POLE - 1.3]], 10, IRON, K.paint, [0, 0.3, 1]);
        M.bar([0, 6.3, 0.1], [0, 6.9, 2.3], 0.07, IRON, K.steel); M.box(-0.14, 0.14, 6.84, 6.98, 2.2, 2.95, [0.55, 0.57, 0.58], K.paint, [0, 0.4, 1]); M.box(-0.1, 0.1, 6.8, 6.84, 2.3, 2.85, [1, 0.86, 0.62], K.lamp, [1.9, 0, 0], true);
        const ends = [[-1, POLE - 0.42], [-0.35, POLE - 0.42], [0.35, POLE - 0.42], [1, POLE - 0.42], [0.1, 5.6]].map(([x, h]) => M.point([x, h, 0.14]));
        if (last && Math.hypot(ends[0][0] - last[0][0], ends[0][2] - last[0][2]) < 60) ends.forEach((q, i) => M.wire(last[i], q, i === 4 ? 0.55 : 0.4, i === 4 ? 0.035 : 0.016, 6)); last = ends;
      }
      return M.mesh();
    }

    /** Where each lamp hangs: what lights the street at night. */
    const lamps = []; { const M = WK.maker(); for (const l of lines) for (const p of l.row) { M.at(p.x, y(p.x, p.z, -0.1), p.z, p.yaw); const q = M.point([0, 6.78, 2.55]); lamps.push({ x: q[0], y: q[1], z: q[2] }); } }

    /* ---- in pieces, to be made nearest first */
    const jobs = [], job = (id, P, road, make) => { const X = P.map((p) => p[0]), Z = P.map((p) => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z); jobs.push({ id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 + 8, road, make }); };
    for (const e of edges) job('e' + e.id, e.pts, true, () => street(e)); for (const n of nodes) if (n.arms.length) job('n' + n.id, [[n.x - 8, n.z - 8], [n.x + 8, n.z + 8]], true, () => junction(n)); for (const l of lines) job('l' + l.e.id, l.row.map((p) => [p.x, p.z]), false, () => poles(l));
    const cells = new Map(); for (const p of props) { const k = Math.floor(p.x / 80) + '/' + Math.floor(p.z / 80); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); } for (const [k, L] of cells) job('p' + k, L.map((p) => [p.x, p.z]), false, () => furniture(L));
    return { edges, nodes, jobs, props, lines, lamps, cars, shut, inside, off, foot, nameAt: (x, z) => { const r = roadAt(x, z); return r ? r.name || '' : ''; } };
  }

  /* ---- the buildings in this town's paint: the wooden houses of the coast in their colours; what is large is a block, not a barn */
  const COLOURS = ['#c8553d', '#e0a83e', '#3f7f8c', '#6d9a72', '#d9c7a3', '#8a5a78', '#4a6fa5', '#e8e2d2', '#b5473f', '#7fb0b5', '#d98a4b', '#f0d58c'];
  function dress(buildings) {
    return (buildings || []).map((b) => {
      const R = b.rings && b.rings[0]; if (!R || R.length < 4) return b; const area = Math.abs(OSM.signedArea(R)), h = hash(+b.id % 9973 || Math.round(R[0][0] * 7 + R[0][1]), 3), h2 = hash(+b.id % 9973 || Math.round(R[0][0] * 7 + R[0][1]), 8);
      if (area >= 420) return { ...b, source: 'City', height: Math.max(b.height || 0, area > 1500 ? 10.5 : 7.5) };
      if (area < 45) return b;
      return { ...b, height: Math.max(b.height || 0, 5.5 + 1.6 * h2), colour: b.colour || (h < 0.8 ? COLOURS[Math.floor(h / 0.8 * COLOURS.length)] : null) };
    });
  }
  return { plan, dress, meet, along, KERB, WALK };
});
