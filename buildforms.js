/* OZONE — BUILDING FORMS (4.7): glass and concrete, more roof lines, and roofs that are planted.
 *
 * osm.js buildMesh reads a footprint for its form and builds it; this file is what it builds when a building is one of the
 * newer kinds, and buildings.js draws those with the GLSL here. Nothing is asked of the city generator: every choice is a hash
 * of the building's own id (its lot's, where a podium and its tower must agree), so a city is the same city it was, lot for
 * lot, and a building is always the same building.
 *
 *   GLASS (part 7)      a curtain wall (mullions, spandrels at each floor, every pane a hair out of true so no two mirror the
 *                       same sky, whole floors lit after dark), a steel frame with its bracing, fins, flush glazing; the north
 *                       lights of a saw-tooth roof, a dormer's window and a skylight are glass too
 *   CONCRETE (part 8)   board-marked (formwork lines, pour joints, tie holes, windows deep in their recesses), ribbed precast
 *                       panels, an egg-crate of fins, a slab block with strip windows; on pilotis; streaked by the weather
 *   PLANTED (part 9)    a sedum mat, a meadow, a lawn, the leaves of a roof garden's shrubs and trees
 *
 *   ROOF LINES          on a house: saltbox, butterfly, half-hip, mono-pitch, mansard, dormers, crow-stepped gables
 *                       on a block: saw-tooth, barrel vault, dome on a drum, mansard with dormers, a low tiled hip
 *                       on a tower's top: a slanted or a tapered crown, a ziggurat and its spire, a mast
 *                       on any flat roof: the plant it had, and stair heads, water tanks, chimney stacks, skylights, masts
 *   GREEN ROOFS         a gravel margin inside the parapet and the planting raised within it; some are gardens, with paths,
 *                       planters, shrubs, small trees, a pergola and benches
 *
 * A flat roof keeps its height whatever is put on it, and a roof something already stands on (b.roofUse: a goat, a hoarding)
 * stays flat. A building may ask for what it wants: b.skin 'glass' | 'concrete', b.variant, b.roof (a name below, or 'flat'),
 * b.green 0–3.
 *
 *   OzoneBuildForms.family(b, tallest)      → { skin: 7 | 8, variant, mixed } or null: which of the new walls, if any
 *   OzoneBuildForms.pick(b, shape, survey)  → { skin, variant, roof, green, any }
 *   OzoneBuildForms.survey(buildings)       → what pick needs to know of a lot: its tallest part, how many parts
 *   OzoneBuildForms.block / house / rooftop   the meshes, built with osm.js's own tools
 *   OzoneBuildForms.GLSL, HEAD, HOOK        the shaders, and where buildings.js puts them
 * UMD: window.OzoneBuildForms / require('./buildforms.js'). No DOM. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneBuildForms = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const RAD = Math.PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), key = (b) => String(b.parcel ?? b.id);
  const ROOFS = { house: ['saltbox', 'butterfly', 'halfhip', 'monopitch', 'dormer', 'crowstep', 'mansard'], block: ['sawtooth', 'barrel', 'dome', 'mansard', 'hipped'], crown: ['slant', 'taper', 'ziggurat', 'mast'] };
  const SKINS = { glass: ['curtain wall', 'steel frame', 'fins', 'flush glazing'], concrete: ['board-marked', 'ribbed precast', 'egg-crate', 'slab block'] };
  const GLASS = [[.38, .5, .58], [.3, .44, .42], [.48, .42, .34], [.52, .57, .61], [.2, .27, .34], [.4, .5, .5]], GRAVEL = [.63, .61, .57], STONE = [.84, .82, .76], BRICK = [.5, .26, .2];
  const inP = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const within = (pts, x, z, m) => inP(pts, x, z) && inP(pts, x + m, z) && inP(pts, x - m, z) && inP(pts, x, z + m) && inP(pts, x, z - m);

  /** What pick needs to know of a lot (a podium and the tiers on it are one lot): its tallest part, and how many parts. */
  function survey(buildings) { const top = new Map(), n = new Map(); for (const b of buildings) { if (b.source !== 'City') continue; const k = key(b), h = b.height || 0; if (!(top.get(k) >= h)) top.set(k, h); n.set(k, (n.get(k) || 0) + 1); } return { top, n }; }

  /* ---------------------------------------------------------------- the choices
   * Glass and concrete are a city's own (City Creator 2.0): towers downtown first, then its offices, its civic buildings, the
   * newer sheds of its port and its slab blocks of flats. The share of each is by district; which building, by its lot. */
  function family(b, tallest) {
    if (b.skin === 'glass' || b.skin === 'concrete') return { skin: b.skin === 'glass' ? 7 : 8, variant: clamp(b.variant | 0, 0, 3), mixed: false };
    if (b.skin !== undefined || b.source !== 'City' || !(b.facade > 0) || b.derelict === 2) return null;
    const K = key(b), k = hash('skin/' + K), k2 = hash('kind/' + K), d = b.district, modern = b.facade === 4, hmax = tallest ?? b.height ?? 0, tall = hmax > 28; let pg = 0, pc = 0;
    if (d === 'centre') { if (tall) { pg = .46; pc = .14; } else { pg = modern ? .3 : .16; pc = modern ? .2 : .08; } }
    else if (d === 'civic') { pg = modern ? .2 : .05; pc = modern ? .4 : .08; }
    else if (d === 'market') { pg = modern ? .15 : .08; pc = modern ? .12 : .05; }
    else if (d === 'port') { pg = modern ? .06 : 0; pc = modern ? .3 : 0; }
    else if (d === 'residential' && hmax >= 10) { pg = b.period === '2010' ? .22 : .04; pc = b.period === '1945' ? .3 : .1; }
    if (k < pg) return { skin: 7, variant: tall ? [0, 0, 3, 2, 0, 3][Math.floor(k2 * 6)] : [1, 1, 0, 3][Math.floor(k2 * 4)], mixed: tall && hash('mix/' + K) < .35 };
    if (k < pg + pc) return { skin: 8, variant: d === 'port' ? 1 : tall ? [0, 2, 3, 0][Math.floor(k2 * 4)] : d === 'residential' ? [3, 3, 1, 2][Math.floor(k2 * 4)] : [0, 0, 2, 1][Math.floor(k2 * 4)], mixed: false };
    return null;
  }
  // A house's roof line by its facade family (city.js FACADES; 0 where there is none): [up to this share, the line].
  const HOUSE = { 0: [[.05, 'saltbox'], [.11, 'halfhip'], [.27, 'dormer'], [.3, 'mansard']], 1: [[.1, 'mansard'], [.18, 'halfhip'], [.34, 'dormer'], [.4, 'crowstep']], 2: [[.3, 'dormer'], [.4, 'halfhip'], [.48, 'mansard']], 3: [[.1, 'mansard'], [.3, 'dormer']],
    4: [[.14, 'butterfly'], [.36, 'monopitch']], 5: [[.06, 'halfhip']], 6: [[.1, 'saltbox'], [.3, 'dormer'], [.38, 'monopitch'], [.44, 'crowstep']], 7: [[.15, 'dormer'], [.25, 'halfhip']] };
  function roofLine(b, o, tallest, skin) {
    const { form, area, hgt, minH, ob, rect, pts } = o, block = form === 'block', house = form === 'gable' || form === 'hip';
    if (b.roof !== undefined) return ob && (!block && form !== 'complex' && ROOFS.house.includes(b.roof) || block && (ROOFS.block.includes(b.roof) || ROOFS.crown.includes(b.roof))) ? b.roof : null;
    if (!ob || b.derelict || !(house || block)) return null;
    const city = b.source === 'City', f = city ? b.facade | 0 : 0, k = hash('roof/' + String(b.id ?? pts[0][0] + ',' + pts[0][1])), d = b.district;
    if (house) {
      if (ob.W < 5 || area < 40) return null;
      for (const [p, name] of HOUSE[f] || HOUSE[0]) if (k < p) return (name === 'dormer' && ob.W < 6.6) || (name === 'mansard' && ob.W < 6) || (name === 'crowstep' && ob.W > 11) ? null : name;
      return null;
    }
    if (minH) { // the top of a tower
      if (!city || !b.part || !(tallest > 40) || Math.abs((b.height || 0) - tallest) > .01) return null;
      if (skin === 7) return k < .28 ? 'slant' : k < .5 ? 'taper' : k < .62 ? 'mast' : null;
      if (skin === 8) return k < .2 ? 'mast' : null;
      return f === 3 ? (k < .5 ? 'ziggurat' : null) : k < .25 ? 'mast' : null;
    }
    if (b.roofUse) return null; // something stands on it
    if ((d === 'port' || !city && area > 500 && hgt <= 12) && rect > .9 && ob.W >= 12 && hgt <= 16) { if (k < (city ? .3 : .08)) return 'sawtooth'; if (k < (city ? .5 : .13) && ob.W <= 36) return 'barrel'; }
    if (!city) return null;
    if (d === 'market' && rect > .9 && area > 260 && hgt <= 12 && ob.W <= 30 && k < .07) return 'barrel';
    if (d === 'civic' && area > 350 && hgt >= 9 && k < .3 && within(pts, ob.c[0], ob.c[1], Math.min(ob.W * .3, 7.5) + 1.2)) return 'dome';
    if ((f === 1 || f === 2) && !skin && hgt >= 9 && hgt <= 28 && k >= .3 && k < .54) return 'mansard';
    if (!skin && (f === 5 && hgt <= 15 && area < 900 && k < .45 || f === 6 && hgt <= 13 && area < 700 && k < .2)) return 'hipped';
    return null;
  }
  /** 0 not planted · 1 a sedum mat · 2 a meadow · 3 a roof garden. */
  function greenRoof(b, o, lots, skin) {
    if (b.green !== undefined) return clamp(b.green | 0, 0, 3);
    const { area, hgt, minH, rect } = o, city = b.source === 'City', d = b.district; if (b.derelict || area < 90) return 0;
    let p = city ? ({ centre: .12, civic: .2, market: .07, residential: hgt >= 10 ? .12 : 0, port: .04 })[d] || 0 : area > 400 ? .04 : 0; if (!p) return 0;
    p *= (b.period === '2010' ? 2 : b.period === '1980' ? 1.3 : 1) * (skin ? 1.6 : 1); const id = String(b.id ?? o.pts[0][0] + ',' + o.pts[0][1]), k = hash('green/' + id);
    if (k < p * .3 && area >= 220 && hgt <= 45 && !b.roofUse && rect > .6 && lots === 1 && !minH) return 3;
    return k < p ? (hash('sedum/' + id) < .6 ? 1 : 2) : 0;
  }
  /** What a building is to be, of all this: shape is { form, area, hgt, minH, ob, rect, pts } as osm.js reads its footprint. */
  function pick(b, o, ctx) {
    const city = b.source === 'City', K = key(b), tallest = city && ctx ? ctx.top.get(K) : b.height, lots = city && ctx ? ctx.n.get(K) || 1 : 1, fx = { skin: 0, variant: 0, roof: null, green: 0, any: false };
    if (o.form === 'block') { const s = family(b, tallest); if (s) { const podium = s.mixed && !b.part; fx.skin = podium ? 8 : s.skin; fx.variant = podium ? 1 : s.variant; } }
    fx.roof = roofLine(b, o, tallest, fx.skin);
    if (o.form === 'block' && !fx.roof) fx.green = greenRoof(b, o, lots, fx.skin);
    fx.any = !!(fx.skin || fx.roof || fx.green); return fx;
  }

  /* ---------------------------------------------------------------- shapes
   * T is osm.js buildMesh's own kit: push (a vertex), idx (a triangle or more), face, wallQuad, box, flatTop, trims, inset,
   * signedArea, triangulate, info(z) (the material that rides in a vertex: → what it was), kind(n) (a pitched roof's covering:
   * → what it was), note(name). */
  // A flat polygon of any number of corners, as a fan; out: which way it faces (up, if not said).
  const fan = (T, P, c, part, out) => { const Q = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-4; });
    for (let i = 1; i + 1 < Q.length; i++) { const a = Q[0], p = Q[i], q = Q[i + 1], x = (p[1] - a[1]) * (q[2] - a[2]) - (p[2] - a[2]) * (q[1] - a[1]), y = (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2]), z = (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0]); if (Math.hypot(x, y, z) > 1e-6) T.face([a, p, q], c, part, out); } };
  // A round thing about a vertical axis, r0 wide at y0 and r1 at y1, smooth round it.
  const tube = (T, x, z, y0, y1, r0, r1, N, c, part) => { const o = [], sl = (r0 - r1) / Math.max(1e-6, y1 - y0), nl = Math.hypot(1, sl);
    for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI, cx = Math.cos(a), sz = Math.sin(a); o.push(T.push(x + cx * r0, y0, z + sz * r0, cx / nl, sl / nl, sz / nl, c, part), T.push(x + cx * r1, y1, z + sz * r1, cx / nl, sl / nl, sz / nl, c, part)); }
    for (let i = 0; i < N; i++) T.idx(o[2 * i], o[2 * i + 2], o[2 * i + 3], o[2 * i], o[2 * i + 3], o[2 * i + 1]); };
  // The upper part of a ball from the angle a0 up (−90° the whole of it), rx wide and ry high, in M rings of N.
  const dome = (T, x, y, z, rx, ry, N, M, c, part, a0 = 0) => { const o = [];
    for (let j = 0; j <= M; j++) { const f = a0 + (Math.PI / 2 - a0) * j / M, cf = Math.cos(f), sf = Math.sin(f); for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI, nx = Math.cos(a) * cf / rx, ny = sf / ry, nz = Math.sin(a) * cf / rx, l = Math.hypot(nx, ny, nz) || 1; o.push(T.push(x + Math.cos(a) * cf * rx, y + sf * ry, z + Math.sin(a) * cf * rx, nx / l, ny / l, nz / l, c, part)); } }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, e = a + N + 1; T.idx(o[a], o[a + 1], o[e + 1], o[a], o[e + 1], o[e]); } };
  // The slopes between an outline at y0 and another within it at y1.
  const skirt = (T, lo, y0, hi, y1, c, part) => { for (let i = 0; i < lo.length; i++) { const j = (i + 1) % lo.length; T.face([[lo[i][0], y0, lo[i][1]], [lo[j][0], y0, lo[j][1]], [hi[j][0], y1, hi[j][1]], [hi[i][0], y1, hi[i][1]]], c, part); } };
  // A polygon lying on a slope: y(p) its height at each corner.
  const slab = (T, pts, y, c, part) => { const t = T.triangulate(pts), a = t.pts[0], p = t.pts[1], q = t.pts[2] || t.pts[1], A = [p[0] - a[0], y(p) - y(a), p[1] - a[1]], B = [q[0] - a[0], y(q) - y(a), q[1] - a[1]]; let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((v) => v / l * (n[1] < 0 ? -1 : 1)); if (!(Math.abs(n[1]) > 1e-3)) n = [0, 1, 0];
    const ix = t.pts.map((s) => T.push(s[0], y(s), s[1], n[0], n[1], n[2], c, part)); for (let i = 0; i < t.tris.length; i += 3) T.idx(ix[t.tris[i]], ix[t.tris[i + 1]], ix[t.tris[i + 2]]); };
  const mast = (T, x, z, u, y, H) => { T.box(x, z, u, .1, .1, y, y + H, [.74, .75, .76], 5); for (const [f, w] of [[.66, .9], [.8, .6]]) T.box(x, z, u, w, .04, y + H * f, y + H * f + .09, [.7, .7, .72], 5); T.box(x, z, u, .14, .14, y + H, y + H + .22, [.78, .12, .09], 5); };
  // A dormer on a roof that is all slope here: a little house, w wide and d deep, y0 to y1, its window out along the edge's right side.
  const dormerBox = (T, a, q, t, inwards, w, d, y0, y1, gone) => { const L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, e = [(q[0] - a[0]) / L, (q[1] - a[1]) / L], o = [e[1], -e[0]], cx = a[0] + (q[0] - a[0]) * t - o[0] * inwards, cz = a[1] + (q[1] - a[1]) * t - o[1] * inwards;
    const g = d + .02, was = T.info(5 + gone), G = (s, y, f = g) => [cx + e[0] * s + o[0] * f, y, cz + e[1] * s + o[1] * f], trim = [.86, .85, .8];
    T.face([G(-w, y0, d), G(w, y0, d), G(w, y1, d), G(-w, y1, d)], trim, 6, [o[0], 0, o[1]]); T.face([G(-w, y1, d), G(w, y1, d), G(w, y1, -d), G(-w, y1, -d)], [.3, .31, .34], 6);
    for (const sd of [-1, 1]) T.face([G(sd * w, y0, d), G(sd * w, y1, d), G(sd * w, y1, -d)], trim, 6, [e[0] * sd, 0, e[1] * sd]);
    T.face([G(-w + .14, y0 + .22), G(w - .14, y0 + .22), G(w - .14, y1 - .14), G(-w + .14, y1 - .14)], [.1, .12, .14], 7, [o[0], 0, o[1]]); T.info(was); };

  /* ---------------------------------------------------------------- a flat roof's plant
   * What stood there (grey boxes of plant, by the same draws as ever), and with it a stair head, a timber water tank on the
   * older blocks, brick stacks behind their parapets, skylights on the sheds, a mast on the tallest. taken: [x, z, r] to keep off. */
  function rooftop(T, G, top, fx, taken = []) {
    const { pts, ob, area, r, b, hgt, minH, fam } = G; if (!ob) return;
    const free = (x, z, rad) => taken.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2] + rad), at = (s, t) => [ob.c[0] + ob.u[0] * s + ob.v[0] * t, ob.c[1] + ob.u[1] * s + ob.v[1] * t];
    const spot = (i, rad, spread = .7) => { for (let t = 0; t < 3; t++) { const [x, z] = at((r(300 + i * 7 + t) - .5) * ob.L * spread, (r(340 + i * 7 + t) - .5) * ob.W * spread); if (within(pts, x, z, rad + .9) && free(x, z, rad)) { taken.push([x, z, rad]); return [x, z]; } } return null; };
    const garden = fx && fx.green === 3, planted = fx && fx.green > 0, old = fam === 1 || fam === 2 || fam === 3 || fam === 7, d = b.district; if (garden) return;
    if (area > 250) { const nBox = Math.min(6, 1 + Math.floor(area / 700));
      for (let q = 0; q < nBox; q++) { const [x, z] = at((r(20 + q) - .5) * ob.L * .7, (r(40 + q) - .5) * ob.W * .7), hw = .8 + r(60 + q) * 1.6, hd = .7 + r(80 + q) * 1.2;
        if (inP(pts, x, z) && inP(pts, x + ob.u[0] * (hw + 1), z + ob.u[1] * (hw + 1)) && inP(pts, x - ob.u[0] * (hw + 1), z - ob.u[1] * (hw + 1)) && inP(pts, x + ob.v[0] * (hd + 1), z + ob.v[1] * (hd + 1)) && inP(pts, x - ob.v[0] * (hd + 1), z - ob.v[1] * (hd + 1)) && free(x, z, Math.max(hw, hd)))
          { T.box(x, z, ob.u, hw, hd, top, top + 1 + r(90 + q) * 1.4, q % 3 ? [.66, .67, .66] : [.50, .50, .50], 5); taken.push([x, z, Math.max(hw, hd) + .3]); } } }
    else if (area > 90 && !minH && r(386) < .22) { const p = spot(6, .7); if (p) T.box(p[0], p[1], ob.u, .55, .4, top, top + .75, [.7, .71, .7], 5); }
    if (area > 160 && hgt > 9 && !minH && r(380) < .16) { const p = spot(0, 1.7); // the stair head, and its door
      if (p) { const c = G.wall.map((v) => v * .5 + .32), sd = r(387) < .5 ? 1 : -1; T.box(p[0], p[1], ob.u, 1.25, 1.55, top, top + 2.45, c, 4);
        const D = (s, y) => [p[0] + ob.u[0] * s + ob.v[0] * 1.57 * sd, y, p[1] + ob.u[1] * s + ob.v[1] * 1.57 * sd]; T.face([D(-.45, top + .05), D(.45, top + .05), D(.45, top + 2.05), D(-.45, top + 2.05)], [.2, .23, .27], 5, [ob.v[0] * sd, 0, ob.v[1] * sd]); } }
    if (!planted && (old || b.source !== 'City' && r(388) < .3) && hgt >= 11 && area > 180 && r(381) < .42) { const R = 1.25 + r(389) * .45, p = spot(1, R + .3); // a water tank on its legs
      if (p) { const y = top + 1.5, wood = [.42, .3, .2]; T.box(p[0], p[1], ob.u, R * .72, R * .72, top, y, [.24, .22, .21], 5); tube(T, p[0], p[1], y, y + R * 1.7, R, R, 8, wood, 4); tube(T, p[0], p[1], y + R * 1.7, y + R * 2.25, R * 1.06, 0, 8, [.3, .28, .27], 3); } }
    if (old && hgt <= 22 && !minH && r(379) < .45) { const n = pts.length, m = 1 + Math.floor(r(383) * 1.7); // brick stacks behind the parapet
      for (let q = 0; q < m; q++) { const i = Math.floor(r(390 + q) * n), a = pts[i], e = pts[(i + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 4) continue; const t = .2 + .6 * r(394 + q), u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], x = a[0] + (e[0] - a[0]) * t - u[1] * .6, z = a[1] + (e[1] - a[1]) * t + u[0] * .6;
        if (within(pts, x, z, .35) && free(x, z, .5)) { T.box(x, z, u, .46, .3, top, top + 1.9 + r(398 + q) * .5, BRICK, 5); if (T.rd > 1 && T.RK) T.RK.kit(T, { b, r, rd: T.rd, roofC: BRICK, roofPart: 1 }).crown(x, z, u, .46, .3, top + 1.9 + r(398 + q) * .5); taken.push([x, z, .5]); } } }
    if (!planted && (d === 'port' || d === 'market') && area > 450 && r(385) < .5) { const m = clamp(Math.floor(ob.L / 9), 2, 4), was = T.info(5 + G.gone); // skylights in a row
      for (let q = 0; q < m; q++) { const s = (q + .5 - m / 2) * ob.L * .7 / m, [x, z] = at(s, 0); if (!within(pts, x, z, 2.3) || !free(x, z, 1.9)) continue; taken.push([x, z, 1.9]);
        const P = (ds, dt, y) => { const [px, pz] = at(s + ds, dt); return [px, y, pz]; }; for (const sd of [-1, 1]) { T.face([P(-1.5, sd * .9, top + .25), P(1.5, sd * .9, top + .25), P(1.5, 0, top + .85), P(-1.5, 0, top + .85)], [.1, .12, .14], 7); T.face([P(sd * 1.5, -.9, top + .25), P(sd * 1.5, .9, top + .25), P(sd * 1.5, 0, top + .85)], [.1, .12, .14], 7, [ob.u[0] * sd, 0, ob.u[1] * sd]); } }
      T.info(was); }
    if (!(fx && ROOFS.crown.includes(fx.roof)) && (minH && hgt >= 45 || area > 200 && hgt > 14) && r(382) < (minH && hgt >= 45 ? .4 : .07)) { const p = spot(4, .8, .5); if (p) mast(T, p[0], p[1], ob.u, top, 5 + r(384) * 7); }
  }

  /* ---------------------------------------------------------------- a planted roof
   * The roof itself is gravel (the margin the drains want); the planting is raised a hand's breadth within it. A garden has a
   * path each way through it and, in its quarters, a tree in its tub, shrubs in a planter, a pergola, a bench. */
  function green(T, G, top, kind) {
    const { pts, r } = G, inn = T.inset(pts, .7) || T.inset(pts, .35), y = top + .1, v = kind === 1 ? 0 : kind === 2 ? 1 : 2, was = T.info(v), col = v === 0 ? [.36, .42, .22] : v === 1 ? [.4, .46, .22] : [.3, .46, .2];
    if (inn) { T.flatTop(inn, y, col, 9); T.info(was); for (let i = 0; i < inn.length; i++) T.wallQuad(inn[i], inn[(i + 1) % inn.length], top, y, top, y, [.5, .5, .48], 4, 1); } else { T.flatTop(pts, top + .03, col, 9); T.info(was); }
    if (kind !== 3 || !G.ob) return;
    const { u, v: w, c, L, W } = G.ob, hl = L / 2 - 1.7, hw = W / 2 - 1.7; if (hl < 3 || hw < 2.6) return;
    const at = (s, t) => [c[0] + u[0] * s + w[0] * t, c[1] + u[1] * s + w[1] * t], ok = (s, t, m) => { const [x, z] = at(s, t); return within(pts, x, z, m); }, P = (s, t, yy) => { const [x, z] = at(s, t); return [x, yy, z]; }, pave = [.74, .71, .64], tub = [.6, .58, .54], timber = [.45, .32, .2];
    const leaf = (x, yy, z, rx, ry, N, M, c0, a0) => { const o = T.info(3); dome(T, x, yy, z, rx, ry, N, M, c0, 9, a0); T.info(o); }, greens = [[.25, .42, .16], [.3, .46, .18], [.21, .37, .17], [.37, .47, .19]];
    if (ok(-hl, 0, .9) && ok(hl, 0, .9)) T.face([P(-hl, -.7, y + .03), P(hl, -.7, y + .03), P(hl, .7, y + .03), P(-hl, .7, y + .03)], pave, 1);
    if (ok(0, -hw, .9) && ok(0, hw, .9)) T.face([P(-.7, -hw, y + .035), P(.7, -hw, y + .035), P(.7, hw, y + .035), P(-.7, hw, y + .035)], pave, 1);
    for (const sd of [-1, 1]) if (hl > 5 && ok(-hl + .5, sd * (hw + .55), .5) && ok(hl - .5, sd * (hw + .55), .5) && r(398 + sd) < .7) { const [x, z] = at(0, sd * (hw + .55)), o = T.info(3); T.box(x, z, u, hl - .4, .38, y, y + .95, greens[sd + 1], 9); T.info(o); } // a clipped hedge
    let q = 0; for (const [ss, st] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const s = ss * Math.max(2.4, hl * .55), t = st * Math.max(2, hw * .55), [x, z] = at(s, t), what = Math.floor(r(400 + q) * 5), g = greens[Math.floor(r(410 + q) * 4)]; q++; if (!ok(s, t, 1.7)) continue;
      if (what < 2) { T.box(x, z, u, .6, .6, y, y + .5, what ? timber : tub, 4); T.box(x, z, u, .07, .07, y + .5, y + 2.1, [.27, .2, .15], 5); leaf(x, y + 2.7, z, 1.1 + r(420 + q) * .4, 1 + r(430 + q) * .3, 6, 3, g, -1.1); }
      else if (what === 2 && hl > 4) { T.box(x, z, u, 1.7, .45, y, y + .5, tub, 4); for (const e of [-1, 0, 1]) { const [sx, sz] = at(s + e * 1.1, t); leaf(sx, y + .45, sz, .55 + .15 * r(440 + q + e), .5 + .25 * r(450 + q + e), 5, 2, greens[(q + e + 4) % 4]); } }
      else if (what === 3 && hl > 4.5 && hw > 3.6) { for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [px, pz] = at(s + a * 1.5, t + e * 1.1); T.box(px, pz, u, .07, .07, y, y + 2.3, timber, 4); } // a pergola
        for (const e of [-1, 1]) { const [px, pz] = at(s, t + e * 1.1); T.box(px, pz, u, 1.85, .06, y + 2.3, y + 2.42, timber, 4); } for (const a of [-1.2, -.4, .4, 1.2]) { const [px, pz] = at(s + a, t); T.box(px, pz, u, .05, 1.4, y + 2.42, y + 2.5, timber, 4); }
        T.box(x, z, u, .8, .22, y, y + .44, timber, 4); }
      else { const [bx, bz] = at(s, t - st * .8); T.box(bx, bz, u, .85, .24, y, y + .42, tub, 4); T.box(bx, bz, u, .85, .2, y + .42, y + .47, timber, 4); const [sx, sz] = at(s, t + st * .5); leaf(sx, y, sz, .8, .7, 5, 2, g); } }
  }

  /* ---------------------------------------------------------------- a block
   * All of a block that is one of the new kinds, above its foundation line: its walls in their skin, its trim, its roof, what
   * stands on the roof. → false where the plan will not take the roof asked of it (osm.js then builds it as it would have). */
  function block(T, fx, G, top, parapet, meta) {
    const { pts, floor, base, sill, minH, r, ob, wall, found, k, fam, b } = G, n = pts.length, skin = fx.skin; let roof = fx.roof, inn = null, wallTop = top + parapet, yT = null, rise = 0, mh = 0, dHip = 1;
    const tinted = GLASS[Math.floor(r(201) * GLASS.length)], grey = .56 + r(202) * .14, wallC = skin === 7 ? wall.map((v, i) => v * .4 + tinted[i] * .6) : skin === 8 ? [grey + .02 + wall[0] * .06, grey + wall[1] * .06, grey - .03 + wall[2] * .06] : wall, part = skin || 0, vz = fx.variant + (minH ? 8 : 0) + G.gone; // 8 more on a tier: it has no ground floor
    if (roof && !ob) roof = null;
    if (roof === 'mansard') { mh = Math.min(3.2, (top - floor) * .3); inn = T.inset(pts, .9); if (inn && mh > 1.4) wallTop = top - mh; else roof = null; }
    else if (roof === 'taper') { mh = Math.min(9, (top - floor) * .16); let d = Math.min(ob.W * .18, 3.5); while (d > .8 && !(inn = T.inset(pts, d))) d *= .8; if (inn && mh > 2) wallTop = top - mh; else roof = null; }
    else if (roof === 'slant') { const drop = Math.min(8, (top - floor) * .14, ob.L * .5), sg = r(203) < .5 ? 1 : -1; yT = (p) => top - drop * clamp(((p[0] - ob.c[0]) * ob.u[0] + (p[1] - ob.c[1]) * ob.u[1]) / ob.L * sg + .5, 0, 1); }
    else if (roof === 'hipped') { let d = Math.min(ob.W * .42, 4.5); while (d >= 1.1 && !(inn = T.inset(pts, d))) d *= .8; dHip = d; rise = inn ? d * Math.tan((19 + r(204) * 6) * RAD) : 0; if (inn && top - rise * .45 > floor + 2.6) wallTop = top - rise * .45; else roof = null; }
    else if (roof === 'sawtooth' || roof === 'barrel') wallTop = top;
    else if (roof === 'ziggurat') { inn = T.inset(pts, Math.min(ob.W * .14, 2.5)); if (!inn) roof = 'mast'; }
    const A_ = T.rd && T.RK ? T.RK.kit(T, { b, r, rd: T.rd, u: ob && ob.u, v: ob && ob.v, L: 0, W: 0, roofC: G.roofC, roofPart: 1, wall: wallC, base, floor, open: false, barn: false, trimC: skin ? [.62, .63, .64] : [.84, .82, .76] }) : null, V = (p, y) => [p[0], y, p[1]], oEdge = (a, q) => { const l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1; return [(q[1] - a[1]) / l, 0, -(q[0] - a[0]) / l]; }; // (4.10) what belongs at this roof's edges (roofkit.js)
    const y1 = yT || (() => wallTop), was = T.info(skin ? vz : undefined);
    for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n]; if (!minH) T.wallQuad(a, q, base, sill, base, sill, found, 4, 1); T.wallQuad(a, q, sill, y1(a), sill, y1(q), wallC, part, 1); }
    if (roof === 'taper') for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], q = pts[j]; T.face([[a[0], wallTop, a[1]], [q[0], wallTop, q[1]], [inn[j][0], top, inn[j][1]], [inn[i][0], top, inn[i][1]]], wallC, part, [q[1] - a[1], 0, -(q[0] - a[0])]); }
    if (roof === 'slant' && skin === 7) slab(T, pts, yT, wallC, 7);
    T.info(was);
    if (!skin && (fam || b.trim)) T.trims(fam, pts, wall, floor, base, wallTop, minH);
    if (meta) meta.push({ b, pts, floor, top: yT ? top : wallTop, seed: k, mat: G.wmat, family: skin ? 0 : fam });
    const metal = [[.3, .32, .34], [.46, .5, .52], [.25, .33, .3], [.5, .3, .22]][Math.floor(r(205) * 4)], taken = [];
    if (roof === 'mansard') { const o = T.kind(2), slate = r(206) < .6 ? [.36, .38, .42] : [.3, .31, .34]; skirt(T, T.inset(pts, -.12) || pts, wallTop - .05, inn, top, slate, 2); T.kind(o); T.flatTop(inn, top, [.4, .41, .43], 1);
      // Dormers on its longest sides.
      let left = 6; for (const [L, i] of pts.map((a, i) => [Math.hypot(pts[(i + 1) % n][0] - a[0], pts[(i + 1) % n][1] - a[1]), i]).sort((a, c) => c[0] - a[0] || a[1] - c[1])) { if (left <= 0) break; const a = pts[i], q = pts[(i + 1) % n], m = Math.min(left, 3, Math.floor(L / 4.2)); for (let j = 0; j < m; j++) dormerBox(T, a, q, (j + .5) / m, .5, .55, .42, wallTop + .3, wallTop + mh * .78, G.gone); left -= m; }
      if (A_) { const ou = T.inset(pts, -.12) || pts, rail = r(206) >= .3; A_.near(() => { for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = V(ou[i], wallTop - .05), q = V(ou[j], wallTop - .05), e = oEdge(pts[i], pts[j]), ia = V(inn[i], top), iq = V(inn[j], top), up = (p, h) => [p[0], p[1] + h, p[2]], L = Math.hypot(iq[0] - ia[0], iq[2] - ia[2]);
        A_.gutters(up(a, .06), up(q, .06), e, V(pts[i], 0), V(pts[j], 0), i); A_.cap(a, ia, .1, .05); A_.beam(up(ia, .06), up(iq, .06), .2, [.36, .38, .4], .14, 3, false); // its gutter, its hips in lead, the roll along the curb
        if (rail && L > 1.5) { const m = Math.round(L / .55), iron = [.1, .1, .11]; for (const h of [.18, .5]) A_.beam(up(ia, h), up(iq, h), .03, iron, .03, 5, false); for (let k = 0; k <= m; k++) { const p = [ia[0] + (iq[0] - ia[0]) * k / m, top, ia[2] + (iq[2] - ia[2]) * k / m]; A_.beam(up(p, .1), up(p, k % 2 ? .62 : .78), .03, iron, .03, 5, false); } } } }); } // and iron cresting
      for (let q = 0, m = 1 + Math.floor(r(207) * 2.6); q < m; q++) { const i = Math.floor(r(208 + q) * n), a = inn[i], e = inn[(i + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, t = .2 + .6 * r(212 + q), u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], x = a[0] + (e[0] - a[0]) * t - u[1] * .5, z = a[1] + (e[1] - a[1]) * t + u[0] * .5; if (within(inn, x, z, .3)) { T.box(x, z, u, .46, .3, top, top + 1.5 + r(216 + q) * .5, BRICK, 5); if (A_) A_.crown(x, z, u, .46, .3, top + 1.5 + r(216 + q) * .5); } } }
    else if (roof === 'hipped') { const clay = b.facade === 5, o = T.kind(clay ? 1 : 0), c = clay ? [[.72, .4, .26], [.66, .36, .24], [.74, .47, .32]][Math.floor(r(7) * 3)] : [[.2, .2, .22], [.33, .25, .2], [.24, .28, .26]][Math.floor(r(7) * 3)], tn = rise / dHip;
      skirt(T, T.inset(pts, -.45) || pts, wallTop - .45 * tn, inn, wallTop + rise, c, 2); T.flatTop(inn, wallTop + rise, c, 2); T.kind(o);
      if (A_) { const K = T.RK.kit(T, { b, r, rd: T.rd, roofC: c, roofPart: 2, wall: wallC, base, floor, open: false, barn: false }), ou = T.inset(pts, -.45) || pts, ye = wallTop - .45 * tn; for (let i = 0; i < n; i++) { const j = (i + 1) % n, h = (i + n - 1) % n, turn = (pts[i][0] - pts[h][0]) * (pts[j][1] - pts[i][1]) - (pts[i][1] - pts[h][1]) * (pts[j][0] - pts[i][0]); K.eave(V(ou[i], ye), V(ou[j], ye), oEdge(pts[i], pts[j]), V(pts[i], 0), V(pts[j], 0), tn, { mitre: true, k: i, gutter: i % 2 || b.trim && b.trim.cornice && b.trim.cornice[0] > .2 || fam && !b.trim ? false : undefined }); if (turn > 0) K.cap(V(ou[i], ye), V(inn[i], wallTop + rise), .16, .1 * tn); else K.valley(V(ou[i], ye), V(inn[i], wallTop + rise), .22, .16 * tn); K.cap(V(inn[i], wallTop + rise), V(inn[j], wallTop + rise), .15, .07); } } }
    else if (roof === 'barrel') barrel(T, G, top, wallC, part, vz, metal);
    else if (roof === 'sawtooth') sawtooth(T, G, top, wallC, part, vz, metal);
    else if (roof === 'taper') { T.flatTop(inn, top, G.roofC, 1); if (A_) A_.near(() => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; A_.beam(V(inn[i], top + .05), V(inn[j], top + .05), .3, [.6, .61, .62], .18, 3, false); A_.beam(V(pts[i], wallTop), V(inn[i], top), .16, [.6, .61, .62], .16, 3, false); } }); if (r(209) < .5 && within(inn, ob.c[0], ob.c[1], .6)) mast(T, ob.c[0], ob.c[1], ob.u, top, 6 + r(210) * 8); }
    else if (roof === 'slant') { if (skin !== 7) slab(T, pts, yT, G.roofC, 1); if (A_) for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n], e = oEdge(a, q), A = [a[0] + e[0] * .06, yT(a) + .12, a[1] + e[2] * .06], B = [q[0] + e[0] * .06, yT(q) + .12, q[1] + e[2] * .06]; A_.board(A, B, e, .5, [.5, .52, .54]); A_.near(() => { const in_ = (p) => [p[0] - e[0] * .5, p[1], p[2] - e[2] * .5]; A_.face([A, B, in_(B), in_(A)], [.6, .62, .64], [0, 1, 0]); A_.face([in_(A), in_(B), [in_(B)[0], B[1] - .14, in_(B)[2]], [in_(A)[0], A[1] - .14, in_(A)[2]]], [.5, .52, .54], [-e[0], 0, -e[2]]); }); } }
    else { // flat, and what is on it
      T.flatTop(G.tri.pts, top, fx.green ? GRAVEL : G.roofC, 1);
      if (A_ && parapet > .12 && roof !== 'dome' || A_ && roof === 'dome' && parapet > .12) T.blockTop(A_, pts, top, wallTop, b, skin ? 0 : fam, r);
      if (roof === 'dome') { const R = Math.min(ob.W * .3, 7.5, ob.L * .3), x = ob.c[0], z = ob.c[1], dh = R * .55, lead = r(206) < .55 ? [.38, .58, .5] : r(206) < .9 ? [.42, .44, .47] : [.78, .62, .22];
        tube(T, x, z, top, top + dh, R, R, 12, STONE, 6); tube(T, x, z, top + dh, top + dh + .25, R + .22, R + .22, 12, STONE, 6); tube(T, x, z, top + dh + .25, top + dh + .25, R + .22, R * .6, 12, STONE, 6); dome(T, x, top + dh + .25, z, R, R * 1.06, 12, 4, lead, 3);
        const yl = top + dh + .25 + R * 1.03; tube(T, x, z, yl, yl + R * .34, R * .17, R * .17, 6, STONE, 6); tube(T, x, z, yl + R * .34, yl + R * .62, R * .22, 0, 6, lead, 3); T.box(x, z, ob.u, .05, .05, yl + R * .6, yl + R * .95, [.8, .66, .26], 5); taken.push([x, z, R + 1]);
        if (A_) A_.near(() => { const y0 = top + dh + .25; for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI; let p = null; for (let j = 0; j <= 5; j++) { const f = Math.PI / 2 * j / 5.6, q = [x + Math.cos(a) * Math.cos(f) * R * 1.005, y0 + Math.sin(f) * R * 1.065, z + Math.sin(a) * Math.cos(f) * R * 1.005]; if (p) A_.beam(p, q, .14, lead.map((v) => v * .86), .09, 3, false); p = q; } const w = a + Math.PI / 12, c = Math.cos(w), d = Math.sin(w), F = (s, h, o = .03) => [x + c * (R * .966 + o) - d * s, top + h, z + d * (R * .966 + o) + c * s], ww = Math.min(.5, R * .16), was2 = T.info(5 + G.gone); T.face([F(-ww, dh * .22), F(ww, dh * .22), F(ww, dh * .82), F(-ww, dh * .82)], [.1, .12, .14], 7, [c, 0, d]); T.info(was2); A_.beam(F(-ww - .1, dh * .18, .06), F(ww + .1, dh * .18, .06), .12, STONE, .1, 6); A_.beam(F(-ww - .1, dh * .87, .06), F(ww + .1, dh * .87, .06), .14, STONE, .12, 6); A_.beam([x + Math.cos(a) * (R + .06), top, z + Math.sin(a) * (R + .06)], [x + Math.cos(a) * (R + .06), top + dh, z + Math.sin(a) * (R + .06)], .26, STONE, .26, 6, false); } }); // the drum's windows between pilasters, the ribs of the shell
      }
      else if (roof === 'ziggurat') { const d = Math.min(ob.W * .14, 2.5), in2 = T.inset(pts, d * 2), o = T.info(undefined), step = (P, y0, y1) => { for (let i = 0; i < P.length; i++) T.wallQuad(P[i], P[(i + 1) % P.length], y0, y1, y0, y1, wallC, part, 1); T.flatTop(P, y1, G.roofC, 1); };
        if (skin) T.info(vz); step(inn, top, top + 3.3); if (in2) step(in2, top + 3.3, top + 6.2); T.info(o); if (A_) { A_.parapet(inn, top + 3.3, top + 3.75, [.72, .7, .65]); if (in2) A_.parapet(in2, top + 6.2, top + 6.7, [.72, .7, .65]); for (const [Q, y] of in2 ? [[inn, top + 3.3], [in2, top + 6.2]] : [[inn, top + 3.3]]) { const h = y === top + 3.3 ? .45 : .5; for (let i = 0; i < Q.length; i++) T.wallQuad(Q[i], Q[(i + 1) % Q.length], y, y + h, y, y + h, wallC, skin ? part : 6, 1); A_.near(() => { Q.forEach((a, i) => { const q = Q[(i + 1) % Q.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]), e = oEdge(a, q), m = Math.floor(l / 2.2); for (let k = 1; k < m; k++) { const x = a[0] + (q[0] - a[0]) * k / m + e[0] * .1, z = a[1] + (q[1] - a[1]) * k / m + e[2] * .1; A_.beam([x, y - 2.4, z], [x, y + h + .55, z], .3, [.72, .7, .65], .22, 6); } }); }); } } // each step has its coping, and fins that run up past it
        const P = in2 || inn; if (within(P, ob.c[0], ob.c[1], .8)) { const y = top + (in2 ? 6.2 : 3.3), H = 7 + r(210) * 5; tube(T, ob.c[0], ob.c[1], y, y + H, .55, .04, 6, [.7, .71, .72], 3); } taken.push([ob.c[0], ob.c[1], Math.max(ob.L, ob.W)]); }
      else if (roof === 'mast' && within(pts, ob.c[0], ob.c[1], .8)) { mast(T, ob.c[0], ob.c[1], ob.u, top, 9 + r(210) * 9); if (A_) A_.near(() => { const H = (9 + r(210) * 9) * .66; T.box(ob.c[0], ob.c[1], ob.u, .6, .6, top, top + .5, [.6, .6, .58], 4); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5, d = Math.min(4, ob.W * .35), x = ob.c[0] + Math.cos(a) * d, z = ob.c[1] + Math.sin(a) * d; if (within(pts, x, z, .2)) { A_.beam([x, top, z], [ob.c[0], top + H, ob.c[1]], .025, [.3, .31, .32], .025, 5, false); T.box(x, z, ob.u, .18, .18, top, top + .2, [.6, .6, .58], 4); } } }); /* its stays */ taken.push([ob.c[0], ob.c[1], 1]); }
      if (fx.green) green(T, G, top, fx.green);
      rooftop(T, G, top, fx, taken);
    }
    if (roof) T.note(roof); if (skin) T.note(skin === 7 ? 'glass' : 'concrete'); if (fx.green) T.note(fx.green === 3 ? 'garden' : 'green');
    return true;
  }
  // A barrel vault across the width of the rectangle, a ring of standing-seam metal; the walls' ends rise under it.
  function barrel(T, G, top, wallC, part, vz, metal) {
    const { c, u, v, L, W } = G.ob, h = Math.min(W * .22, 4), R = (W * W / 4 + h * h) / (2 * h), a0 = Math.asin(Math.min(1, W / 2 / R)), M = 8, P = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t], ring = [], o = [];
    for (let j = 0; j <= M; j++) { const a = -a0 + 2 * a0 * j / M, t = R * Math.sin(a), y = top + h - R * (1 - Math.cos(a)), nx = v[0] * Math.sin(a), nz = v[1] * Math.sin(a); ring.push([t, y]); for (const s of [-L / 2 - .3, L / 2 + .3]) { const p = P(s, t, y); o.push(T.push(p[0], p[1], p[2], nx, Math.cos(a), nz, metal, 3)); } }
    for (let j = 0; j < M; j++) T.idx(o[2 * j], o[2 * j + 1], o[2 * j + 3], o[2 * j], o[2 * j + 3], o[2 * j + 2]);
    const was = T.info(part ? vz : undefined); for (const sd of [-1, 1]) for (let j = 0; j < M; j++) fan(T, [P(sd * L / 2, 0, top), P(sd * L / 2, ring[j][0], ring[j][1]), P(sd * L / 2, ring[j + 1][0], ring[j + 1][1])], wallC, part, [u[0] * sd, 0, u[1] * sd]); T.info(was);
    if (!T.rd || !T.RK) return; const A_ = T.RK.kit(T, { b: G.b, r: G.r, rd: T.rd, roofC: metal, roofPart: 3, wall: wallC, base: G.base, floor: G.floor, open: false, barn: false, trimC: metal.map((v) => v * .8) }); // (4.10) a rim round each end, a gutter along each side, a ventilator along the crown, its seams
    for (const sd of [-1, 1]) { const uo = [u[0] * sd, 0, u[1] * sd]; for (let j = 0; j < M; j++) A_.board(P(sd * (L / 2 + .3), ring[j][0], ring[j][1] + .03), P(sd * (L / 2 + .3), ring[j + 1][0], ring[j + 1][1] + .03), uo, .3); }
    A_.near(() => { for (const sd of [-1, 1]) A_.gutters(P(-L / 2 - .3, sd * W / 2, top + .06), P(L / 2 + .3, sd * W / 2, top + .06), [v[0] * sd, 0, v[1] * sd], P(-L / 2, sd * W / 2, 0), P(L / 2, sd * W / 2, 0), sd); const q = P(0, 0, 0); T.box(q[0], q[2], u, L * .36, .55, top + h - .15, top + h + .6, [.62, .63, .62], 3); T.box(q[0], q[2], u, L * .36 + .15, .8, top + h + .6, top + h + .68, metal, 3); for (const sd of [-1, 1]) for (let i = 0, m = Math.floor(L * .72 / 1.2); i < m; i++) A_.louvre(P(-L * .36 + (i + .5) * L * .72 / m, sd * .55, top + h + .24), [u[0], 0, u[1]], [v[0] * sd, 0, v[1] * sd], .95, .5); for (let s = -L / 2; s <= L / 2 + .01; s += L / Math.round(L / 1.8)) for (let j = 0; j < M; j++) A_.beam(P(s, ring[j][0], ring[j][1] + .02), P(s, ring[j + 1][0], ring[j + 1][1] + .02), .05, metal.map((x) => x * .88), .06, 3, false); });
  }
  // A saw-tooth: each tooth a glazed face that looks one way and a slope of metal down to the foot of the next.
  function sawtooth(T, G, top, wallC, part, vz, metal) {
    const { c, u, v, L, W } = G.ob, nt = Math.max(2, Math.round(L / 7)), tl = L / nt, th = Math.min(2.6, tl * .42), P = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t], A_ = T.rd && T.RK ? T.RK.kit(T, { b: G.b, r: G.r, rd: T.rd, roofC: metal, roofPart: 3, wall: wallC, base: G.base, floor: G.floor, open: false, barn: false }) : null;
    for (let i = 0; i < nt; i++) { const s0 = -L / 2 + i * tl, s1 = s0 + tl, was = T.info(4 + G.gone);
      T.face([P(s0, -W / 2, top), P(s0, W / 2, top), P(s0, W / 2, top + th), P(s0, -W / 2, top + th)], [.4, .46, .46], 7, [-u[0], 0, -u[1]]); T.info(part ? vz : was);
      for (const sd of [-1, 1]) T.face([P(s0, sd * W / 2, top), P(s0, sd * W / 2, top + th), P(s1, sd * W / 2, top)], wallC, part, [v[0] * sd, 0, v[1] * sd]); T.info(was);
      T.face([P(s0, -W / 2 - .2, top + th), P(s0, W / 2 + .2, top + th), P(s1, W / 2 + .2, top), P(s1, -W / 2 - .2, top)], metal, 3);
      if (A_) { const uo = [-u[0], 0, -u[1]], lo = metal.map((x) => x * .82); A_.board(P(s0 - .08, -W / 2 - .2, top + th + .04), P(s0 - .08, W / 2 + .2, top + th + .04), uo, .24, lo); for (const sd of [-1, 1]) A_.board(P(s0 - .08, sd * (W / 2 + .2), top + th + .04), P(s1, sd * (W / 2 + .2), top + .04), [v[0] * sd, 0, v[1] * sd], .22, lo); // (4.10) the crest's hood, the verges, and what the panes stand in
        A_.near(() => { A_.face([P(s0 - .08, -W / 2 - .2, top + th + .04), P(s0 - .08, W / 2 + .2, top + th + .04), P(s0 + .2, W / 2 + .2, top + th - .03), P(s0 + .2, -W / 2 - .2, top + th - .03)], lo, [0, 1, 0], 3); A_.beam(P(s0 - .1, -W / 2, top + .1), P(s0 - .1, W / 2, top + .1), .2, [.4, .41, .42], .2, 3, false); for (let t = -W / 2, m = Math.max(2, Math.round(W / 2.2)), k = 0; k <= m; k++, t = -W / 2 + W * k / m) A_.beam(P(s0 - .04, t, top + .1), P(s0 - .04, t, top + th - .15), .09, [.24, .26, .27], .1, 3, false); for (const f of [.36, .68]) A_.beam(P(s0 - .03, -W / 2, top + th * f), P(s0 - .03, W / 2, top + th * f), .05, [.24, .26, .27], .05, 3, false); for (let t = -W / 2 + .6; t < W / 2; t += 1.3) A_.beam(P(s0 + .2, t, top + th - .02), P(s1 - .05, t, top + .05), .04, metal.map((x) => x * .9), .05, 3, false); }); } }
  }

  /* ---------------------------------------------------------------- a house
   * On the rectangle that holds its plan, as osm.js builds a gable or a hip: the walls to their eaves, the ends up under the
   * roof, the roof, a chimney on most. */
  function house(T, fx, G) {
    const { ob, floor, base, sill, hgt, wall, found, r } = G, { c, u, v, L, W } = ob, roof = fx.roof; let roofC = G.roofC, roofPart = G.roofPart;
    const P = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t], cr = [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]].map(([s, t]) => { const p = P(s, t, 0); return [p[0], p[2]]; }), ws = T.signedArea(cr) > 0 ? 1 : -1;
    // (4.10) The edges of each of these roofs, and what belongs there (roofkit.js). Overhangs are the building's own where it says so (b.roofTrim).
    const RT = G.b.roofTrim || {}, rd = T.rd && T.RK ? T.rd : 0, open = RT.style ? RT.style === 'open' : false; let K_ = null; const kit = () => K_ || (K_ = T.RK.kit(T, { b: G.b, r, rd, P, u, v, L, W, roofC, roofPart, wall, base, floor, open, barn: false })), V3 = (a, k = 1) => [a[0] * k, 0, a[1] * k];
    const foundation = () => { for (let i = 0; i < 4; i++) T.wallQuad(cr[i], cr[(i + 1) % 4], base, sill, base, sill, found, 4, ws); }, side = (i, ya, yb) => T.wallQuad(cr[i], cr[(i + 1) % 4], sill, ya, sill, yb, wall, 0, ws);
    // Two planes that meet over t = tr at ym, from eaves at yF (the −v side) and yB: a gable, a saltbox, or a butterfly's valley.
    const twoPlane = (tr, yF, yB, ym, ov, ovL) => { foundation(); side(0, yF, yF); side(2, yB, yB);
      for (const sd of [-1, 1]) { const out = [u[0] * sd, 0, u[1] * sd], s = sd * L / 2; fan(T, [P(s, -W / 2, sill), P(s, tr, sill), P(s, tr, ym), P(s, -W / 2, yF)], wall, 0, out); fan(T, [P(s, tr, sill), P(s, W / 2, sill), P(s, W / 2, yB), P(s, tr, ym)], wall, 0, out); }
      const kF = (ym - yF) / (tr + W / 2), kB = (ym - yB) / (W / 2 - tr), Wl = [P(-L / 2, 0, 0), P(L / 2, 0, 0)];
      if (rd) { const K = kit(), valley = ym < yF; for (const [sg2, y, k] of [[-1, yF, kF], [1, yB, kB]]) { const t0 = sg2 * (W / 2 + ov), ye = y - ov * k, vo = V3(v, sg2), A = P(-L / 2 - ovL, t0, ye), B = P(L / 2 + ovL, t0, ye); K.eave(A, B, vo, P(-L / 2, sg2 * W / 2, 0), P(L / 2, sg2 * W / 2, 0), k, { k: sg2, gutter: valley ? false : undefined }); if (ovL > .05) for (const se of [-1, 1]) { const E = P(se * (L / 2 + ovL), t0, ye), uo = V3(u, se); K.rake(E, P(se * (L / 2 + ovL), tr, ym), uo, P(se * L / 2, t0, 0), P(se * L / 2, tr, 0)); if (!valley) K.corner(E, vo, uo, P(se * L / 2, sg2 * W / 2, 0), W); } if (!valley) K.near(() => K.furnish(K.plane(A, B, P(L / 2 + ovL, tr, ym), P(-L / 2 - ovL, tr, ym)), sg2 > 0 ? 1 : 0)); }
        if (valley) { K.valley(P(-L / 2 - ovL, tr, ym), P(L / 2 + ovL, tr, ym), .35, .05); K.near(() => { for (const se of [1]) { const uo = V3(u, se), q = P(se * (L / 2 + ovL), tr, ym - .05); K.beam(q, [q[0] + uo[0] * .25, q[1] - .04, q[2] + uo[2] * .25], .3, [.2, .21, .23], .16, 3); const d = [q[0] + uo[0] * .2, ym - .1, q[2] + uo[2] * .2]; K.beam(d, [d[0], base + .1, d[2]], .05, [.3, .31, .33], .05, 3, false); } }); } // the rain runs off the valley's end, down a chain
        else K.cap(P(-L / 2 - ovL, tr, ym), P(L / 2 + ovL, tr, ym), .16, .16 * Math.max(.1, Math.min(kF, kB))); K.corners(cr, sill, Math.min(yF, yB)); } void Wl;
      T.face([P(-L / 2 - ovL, -W / 2 - ov, yF - ov * kF), P(L / 2 + ovL, -W / 2 - ov, yF - ov * kF), P(L / 2 + ovL, tr, ym), P(-L / 2 - ovL, tr, ym)], roofC, roofPart);
      T.face([P(-L / 2 - ovL, W / 2 + ov, yB - ov * kB), P(L / 2 + ovL, W / 2 + ov, yB - ov * kB), P(L / 2 + ovL, tr, ym), P(-L / 2 - ovL, tr, ym)], roofC, roofPart); };
    let tn = Math.tan((26 + r(8) * 16) * RAD), high = 0, e = 0, mh = 0, stack = true; const ov = .45, sg = r(220) < .5 ? 1 : -1, wallOf = (rise) => Math.max(2.6, Math.min(hgt - rise * .55, hgt * .8));
    if (roof === 'saltbox') { tn = Math.min(tn, .62); const tr = sg * .2 * W, short = .3 * W, long = .7 * W; let wh = Math.max(wallOf(short * tn), 2.1 + (long - short) * tn); if (wh > hgt * .95 + .5) { tn = Math.max(.2, (hgt * .95 + .5 - 2.1) / (long - short)); wh = Math.max(2.5, 2.1 + (long - short) * tn); }
      high = floor + wh + short * tn; e = floor + wh; twoPlane(tr, high - (tr + W / 2) * tn, high - (W / 2 - tr) * tn, high, ov, ov); }
    else if (roof === 'butterfly') { const tb = Math.tan((8 + r(221) * 5) * RAD), tr = sg * .12 * W; e = floor + Math.max(2.5, hgt * .75); roofC = [.26, .26, .28]; roofPart = 3; high = e + (W / 2 + Math.abs(tr)) * tb; twoPlane(tr, e + (tr + W / 2) * tb, e + (W / 2 - tr) * tb, e, .5, .3); stack = false; }
    else if (roof === 'monopitch') { const tm = Math.tan((9 + r(221) * 6) * RAD); e = floor + Math.max(2.5, Math.min(hgt * .8, hgt - W * tm * .5)); high = e + W * tm; roofC = [[.26, .26, .28], [.2, .34, .25], [.56, .58, .6]][Math.floor(r(222) * 3)]; roofPart = 3; stack = false;
      const yF = sg > 0 ? e : high, yB = sg > 0 ? high : e, k = (yB - yF) / W; foundation(); side(0, yF, yF); side(1, yF, yB); side(2, yB, yB); side(3, yB, yF);
      T.face([P(-L / 2 - ov, -W / 2 - ov, yF - ov * k), P(L / 2 + ov, -W / 2 - ov, yF - ov * k), P(L / 2 + ov, W / 2 + ov, yB + ov * k), P(-L / 2 - ov, W / 2 + ov, yB + ov * k)], roofC, roofPart);
      if (rd) { const K = kit(); for (const [s2, y] of [[-1, yF - ov * k], [1, yB + ov * k]]) { const k2 = -s2 * k; K.eave(P(-L / 2 - ov, s2 * (W / 2 + ov), y), P(L / 2 + ov, s2 * (W / 2 + ov), y), V3(v, s2), P(-L / 2, s2 * W / 2, 0), P(L / 2, s2 * W / 2, 0), k2, { k: s2, gutter: k2 > 0 ? undefined : false }); } for (const se of [-1, 1]) K.rake(P(se * (L / 2 + ov), -W / 2 - ov, yF - ov * k), P(se * (L / 2 + ov), W / 2 + ov, yB + ov * k), V3(u, se), P(se * L / 2, -W / 2 - ov, 0), P(se * L / 2, W / 2 + ov, 0), { purlins: [.06, .5, .94] }); K.corners(cr, sill, e); K.near(() => { const lo = yF < yB ? -1 : 1; K.furnish(K.plane(P(-L / 2 - ov, lo * (W / 2 + ov), Math.min(yF, yB) - ov * Math.abs(k)), P(L / 2 + ov, lo * (W / 2 + ov), Math.min(yF, yB) - ov * Math.abs(k)), P(L / 2 + ov, -lo * (W / 2 + ov), Math.max(yF, yB) + ov * Math.abs(k)), P(-L / 2 - ov, -lo * (W / 2 + ov), Math.max(yF, yB) + ov * Math.abs(k))), 0); }); } }
    else if (roof === 'halfhip') { const rise = W / 2 * tn, cl = .42, hr = Math.min(cl * W / 2, L * .3); e = floor + wallOf(rise); high = e + rise; const yc = e + (1 - cl) * rise, eav = e - ov * tn; foundation(); side(0, e, e); side(2, e, e);
      for (const sd of [-1, 1]) { const s = sd * L / 2; fan(T, [P(s, -W / 2, sill), P(s, W / 2, sill), P(s, W / 2, e), P(s, cl * W / 2, yc), P(s, -cl * W / 2, yc), P(s, -W / 2, e)], wall, 0, [u[0] * sd, 0, u[1] * sd]);
        T.face([P(sd * (L / 2 + ov), -cl * W / 2, yc), P(sd * (L / 2 + ov), cl * W / 2, yc), P(sd * (L / 2 - hr), 0, high)], roofC, roofPart);
        fan(T, [P(-L / 2 - ov, sd * (W / 2 + ov), eav), P(L / 2 + ov, sd * (W / 2 + ov), eav), P(L / 2 + ov, sd * cl * W / 2, yc), P(L / 2 - hr, 0, high), P(-L / 2 + hr, 0, high), P(-L / 2 - ov, sd * cl * W / 2, yc)], roofC, roofPart); }
      if (rd) { const K = kit(); for (const sd of [-1, 1]) { K.eave(P(-L / 2 - ov, sd * (W / 2 + ov), eav), P(L / 2 + ov, sd * (W / 2 + ov), eav), V3(v, sd), P(-L / 2, sd * W / 2, 0), P(L / 2, sd * W / 2, 0), tn, { k: sd }); const uo = V3(u, sd), s1 = sd * (L / 2 + ov); for (const se of [-1, 1]) { const E = P(s1, se * (W / 2 + ov), eav); K.rake(E, P(s1, se * cl * W / 2, yc), uo, P(sd * L / 2, se * (W / 2 + ov), 0), P(sd * L / 2, se * cl * W / 2, 0)); K.corner(E, V3(v, se), uo, P(sd * L / 2, se * W / 2, 0), W); K.cap(P(s1, se * cl * W / 2, yc), P(sd * (L / 2 - hr), 0, high), .15, .08); } K.eave(P(s1, -cl * W / 2, yc), P(s1, cl * W / 2, yc), uo, P(sd * L / 2, -cl * W / 2, 0), P(sd * L / 2, cl * W / 2, 0), (high - yc) / hr, { gutter: false }); } K.cap(P(-L / 2 + hr, 0, high), P(L / 2 - hr, 0, high), .16, .16 * tn); K.corners(cr, sill, e); } }
    else if (roof === 'dormer' || roof === 'crowstep') { if (roof === 'dormer') tn = Math.max(tn, Math.tan(34 * RAD)); const rise = W / 2 * tn; e = floor + wallOf(rise); high = e + rise; twoPlane(0, e, e, high, ov, roof === 'crowstep' ? 0 : ov);
      if (roof === 'crowstep') { const ns = clamp(Math.round(W / 2 / .85), 3, 4), stone = wall.map((x) => Math.min(1, x * .9 + .1)); // the gable ends rise in steps above the roof
        for (const sd of [-1, 1]) { const out = [u[0] * sd, 0, u[1] * sd], s = sd * L / 2, s1 = sd * (L / 2 - .3), step = (t0, t1, y0, y1) => { T.face([P(s, t0, y0), P(s, t1, y0), P(s, t1, y1), P(s, t0, y1)], stone, 6, out); T.face([P(s, t0, y1), P(s, t1, y1), P(s1, t1, y1), P(s1, t0, y1)], stone, 6); };
          for (const hs of [-1, 1]) for (let j = 0; j < ns; j++) step(hs * W / 2 * (1 - j / ns), hs * W / 2 * (1 - (j + 1) / ns), e + j / ns * rise - .15, e + (j + 1) / ns * rise + .28); step(-.3, .3, high - .1, high + .6);
          if (rd) kit().near(() => { const slab2 = (t0, t1, y) => { const q = P(sd * (L / 2 - .14), (t0 + t1) / 2, 0); T.box(q[0], q[2], u, .22, Math.abs(t1 - t0) / 2 + .05, y, y + .09, stone.map((x) => Math.min(1, x * 1.12)), 6); }; for (const hs of [-1, 1]) for (let j = 0; j < ns; j++) slab2(hs * W / 2 * (1 - j / ns), hs * W / 2 * (1 - (j + 1) / ns), e + (j + 1) / ns * rise + .28); slab2(-.3, .3, high + .6); for (const hs of [-1, 1]) kit().flash(P(sd * (L / 2 - .31), hs * W / 2, e + .03), P(sd * (L / 2 - .31), 0, high + .03), [-u[0] * sd, 0, -u[1] * sd]); }); } high += .6; } // each step under a slab of its own, and lead where the roof runs into it
      else { const hD = Math.min(1.15, W * .15), wD = .65, q0 = .55, yb = e + q0 * tn, yw = yb + hD, yr = yw + .4, qw = (yw - .07 - e) / tn, qr = (yr - e) / tn, nd = L > 10 ? 2 : 1, trim = [.88, .87, .82];
        if (qr < W / 2 - .15) for (const sd of r(223) < .5 ? [-1, 1] : [sg]) for (let d = 0; d < nd; d++) { const s0 = (nd === 1 ? (r(224) - .5) * L * .3 : (d - .5) * L * .46), t = (q) => sd * (W / 2 - q), out = [v[0] * sd, 0, v[1] * sd];
          T.face([P(s0 - wD, t(q0), yb), P(s0 + wD, t(q0), yb), P(s0 + wD, t(q0), yw), P(s0 - wD, t(q0), yw)], trim, 6, out); T.face([P(s0 - wD, t(q0), yw), P(s0 + wD, t(q0), yw), P(s0, t(q0), yr)], trim, 6, out);
          const was = T.info(5 + G.gone); T.face([P(s0 - wD + .13, t(q0 - .02), yb + .2), P(s0 + wD - .13, t(q0 - .02), yb + .2), P(s0 + wD - .13, t(q0 - .02), yw - .08), P(s0 - wD + .13, t(q0 - .02), yw - .08)], [.1, .12, .14], 7, out); T.info(was);
          for (const a of [-1, 1]) { fan(T, [P(s0 + a * wD, t(q0), yb), P(s0 + a * wD, t(q0), yw), P(s0 + a * wD, t((yw - e) / tn), yw)], wall, 6, [u[0] * a, 0, u[1] * a]);
            T.face([P(s0 + a * (wD + .12), t(q0 - .15), yw - .07), P(s0, t(q0 - .15), yr), P(s0, t(qr), yr), P(s0 + a * (wD + .12), t(qw), yw - .07)], roofC, roofPart); }
          if (rd) { const K = kit(); for (const a of [-1, 1]) { K.board(P(s0 + a * (wD + .12), t(q0 - .15), yw - .07), P(s0, t(q0 - .15), yr), out, .12); K.near(() => { const uo = V3(u, a); K.board(P(s0 + a * (wD + .12), t(q0 - .15), yw - .07), P(s0 + a * (wD + .12), t(qw), yw - .07), uo, .1); K.valley(P(s0 + a * (wD + .12), t(qw), yw - .07), P(s0, t(qr), yr), .14, .05); K.flash(P(s0 + a * wD, t(q0), yb + .02), P(s0 + a * wD, t((yw - e) / tn), yw), uo, .12); K.beam(P(s0 + a * (wD - .1), t(q0 - .04), yb + .14), P(s0 + a * (wD - .1), t(q0 - .04), yw - .04), .1, K.trimC, .05); }); } K.near(() => { K.cap(P(s0, t(q0 - .15), yr), P(s0, t(qr), yr), .1, .06); K.beam(P(s0 - wD - .02, t(q0 - .06), yb + .16), P(s0 + wD + .02, t(q0 - .06), yb + .16), .12, K.trimC, .06); K.beam(P(s0, t(q0 - .03), yb + .2), P(s0, t(q0 - .03), yw - .08), .04, K.trimC, .03); K.beam(P(s0 - wD + .1, t(q0 - .03), (yb + yw) / 2 + .1), P(s0 + wD - .1, t(q0 - .03), (yb + yw) / 2 + .1), .05, K.trimC, .03); K.flash(P(s0 - wD, t(q0 - .01), yb), P(s0 + wD, t(q0 - .01), yb), out, .1); }); } } } }
    else if (roof === 'mansard') { mh = Math.min(2.3, Math.max(1.6, hgt * .32)); e = floor + Math.max(2.6, Math.min(hgt * .8, hgt - mh * .6)); const d = .75, pts = ws > 0 ? cr : cr.slice().reverse(), inn = T.inset(pts, d), out = T.inset(pts, -.25) || pts; if (!inn) return false;
      foundation(); for (let i = 0; i < 4; i++) side(i, e, e); const o = T.kind(roofPart === 2 ? 2 : 0), slate = roofPart === 2 ? [.34, .36, .4] : roofC; skirt(T, out, e - .1, inn, e + mh, slate, roofPart);
      const hl = L / 2 - d, hw = W / 2 - d, hr = Math.max(0, hl - hw), yr = e + mh + hw * .3; high = yr; // a low hip closes it
      for (const sd of [-1, 1]) { T.face([P(-hl, sd * hw, e + mh), P(hl, sd * hw, e + mh), P(hr, 0, yr), P(-hr, 0, yr)], slate, roofPart); T.face([P(sd * hl, -hw, e + mh), P(sd * hl, hw, e + mh), P(sd * hr, 0, yr)], slate, roofPart); } T.kind(o);
      if (rd) { const K = T.RK.kit(T, { b: G.b, r, rd, P, u, v, L, W, roofC: slate, roofPart, wall, base, floor, open: false, barn: false }), Y = (p, y) => [p[0], y, p[1]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), oe = [(pts[j][1] - pts[i][1]) / l, 0, -(pts[j][0] - pts[i][0]) / l]; K.eave(Y(out[i], e - .1), Y(out[j], e - .1), oe, Y(pts[i], 0), Y(pts[j], 0), 0, { mitre: true, k: i }); K.cap(Y(out[i], e - .1), Y(inn[i], e + mh), .12, .06); K.near(() => K.beam(Y(inn[i], e + mh + .02), Y(inn[j], e + mh + .02), .2, K.trimC, .16, 4, false)); } for (const [a, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.cap(P(a * hl, q * hw, e + mh), P(a * hr, 0, yr), .13, .04); if (hr > .2) K.cap(P(-hr, 0, yr), P(hr, 0, yr), .14, .04); K.corners(pts, sill, e); } // (4.10) a bracketed eave, lead on its hips, a curb where it turns
      for (const i of r(223) < .5 ? [0, 2] : [sg > 0 ? 0 : 2]) { const a = pts[i], q = pts[i + 1], m = L > 10 ? 2 : 1; for (let j = 0; j < m; j++) dormerBox(T, a, q, (j + .5) / m, .42, .5, .36, e + .22, e + mh * .8, G.gone); } }
    else return false;
    if (stack && r(9) < .72) { const p = P((r(10) - .5) * L * .6, W * (.08 + r(11) * .12) * (r(12) < .5 ? -1 : 1), 0); if (rd) kit().chimney(p[0], p[2], u, e, high - .5, .2, high + .9); else T.box(p[0], p[2], u, .32, .38, e, high + .9, BRICK, 5); }
    if (rd > 1 && G.b.front) for (let i = 0; i < 4; i++) { const a = cr[i], q = cr[(i + 1) % 4], l = Math.hypot(q[0] - a[0], q[1] - a[1]), n = [(q[1] - a[1]) / l * ws, 0, -(q[0] - a[0]) / l * ws]; if (n[0] * G.b.front[0] + n[2] * G.b.front[1] > .9) { const [A, B] = ws > 0 ? [a, q] : [q, a]; kit().entrance(A, B, n, floor, G.ground, 2.7); } } // its door is drawn by the walls' shader only where they are laid out
    T.note(roof); return true;
  }

  /* ---------------------------------------------------------------- the shaders
   * Three more parts for buildings.js facade(): put in before it, and called at its head (HOOK). They use what facade uses of
   * its host: noise, hash, sky, mgVis, seam, skin, glow, night, commerce, city, uSunDir. */
  const GLSL = `
  // GLASS, CONCRETE, AND WHAT IS PLANTED ON A ROOF (4.7, buildforms.js): parts 7, 8 and 9 of osm.js buildMesh. info: the ground
  // floor's level, the building's seed, and which of its kind it is (64 more on an empty building).
  vec3 bfSky(vec3 view,vec3 wn,vec3 tilt){
    vec3 m=reflect(-view,normalize(wn+tilt));
    return sky(vec3(m.x,max(m.y,.03),m.z))*mix(.42,1.,smoothstep(-.07,.03,m.y));
  }
  vec3 bfGlass(vec3 c,vec3 p,inout vec3 n,vec3 view,vec3 wn,vec2 tan2,float along,float up,float seed,float v,float gone,float tier){
    float fp=max(fwidth(along),fwidth(up)),facing=max(.25,abs(dot(wn,view))),fre=pow(1.-abs(dot(wn,view)),3.);
    vec3 T=vec3(tan2.x,0.,tan2.y);
    if(v>4.5){
      // One pane: a dormer's window, a skylight.
      float lit=step(.62,hash(floor(p.xz*.45)+seed*17.));
      bkGlass=.3+.55*fre;bkRefl=bfSky(view,wn,vec3(0.));
      if(city)glow+=vec3(1.,.78,.5)*.55*lit*night*(1.-gone);
      return vec3(.07,.085,.1);
    }
    bool shed=v>3.5,flush=v>2.5&&v<3.5;
    float bay=v<1.5?1.5:v<2.5?.9:v<3.5?2.4:.62,storey=shed?.95:3.9;
    vec2 q=vec2(along/bay+seed*7.,up/storey),cell=floor(q),f=fract(q);
    float dm=min(f.x,1.-f.x)*bay,dt=min(f.y,1.-f.y)*storey,fy=f.y*storey;
    float visX=mgVis(bay,fp),visY=mgVis(storey,fp),mw=v<1.5?.034:v<2.5?.022:v<3.5?.01:.024;
    // Mullions and transoms; too far off to be told apart, their share of the wall.
    float mull=mix(2.*mw/bay,1.-smoothstep(mw-fp*.5,mw+fp*.6,dm),visX),tran=mix(2.*mw/storey,1.-smoothstep(mw-fp*.5,mw+fp*.6,dt),visY);
    float lobby=shed||tier>.5?0.:1.-step(storey,up);
    // Spandrels: the slab's edge and the ceiling void, behind glass one cannot see through.
    float sill=flush?.3:.78,head=flush?.14:.42;
    float sp=shed?0.:mix((sill+head)/storey,max(1.-smoothstep(sill-fp,sill+fp,fy),smoothstep(storey-head-fp,storey-head+fp,fy)),visY)*(1.-lobby);
    float h1=hash(cell+seed),h2=hash(cell*1.7+seed*3.+5.);
    vec3 frameC=mix(vec3(.62,.64,.66),vec3(.1,.11,.12),step(.55,hash(vec2(seed*13.,2.))));
    vec3 body=mix(vec3(.05,.07,.09),c,.42)*(.9+.14*h1);
    vec3 span=mix(c*.62,vec3(.16,.18,.2),.3+.3*hash(vec2(seed*5.,7.)))*(.9+.16*h2);
    // Blinds drawn part of the way down in some.
    float blind=step(.84,h2)*step(storey-head-(storey-head-sill)*(.25+.75*hash(cell*2.3+seed)),fy)*(1.-sp)*(1.-lobby)*visX*(shed?0.:1.);
    body=mix(body,vec3(.4,.4,.38)*(.85+.3*h1),blind*.4);
    vec3 col=mix(body,span,sp);
    float frame=max(mull,tran*(v<2.5?1.:.4)),steel=0.,fin=0.;
    if(v>.5&&v<1.5){
      // A steel frame: a column every fourth mullion, a beam at each floor, and bracing up some of the bays.
      float sf=fract(q.x/4.),dc=min(sf,1.-sf)*bay*4.;
      steel=max(1.-smoothstep(.15-fp,.15+fp,dc),1.-smoothstep(.2-fp,.2+fp,dt));
      float br=step(.8,hash(vec2(floor(q.x/4.),seed*13.))),dd=min(abs(sf-f.y),abs(sf+f.y-1.))*3.2;
      steel=max(steel,br*(1.-smoothstep(.09-fp,.09+fp,dd)))*mgVis(1.2,fp)*(1.-lobby*.5);
    }
    if(v>1.5&&v<2.5){
      // Fins stand out from each mullion: the one between the eye and the glass hides a strip of it.
      float sh=dot(view.xz,tan2)/facing*.34,sx=f.x*bay;
      fin=(sh>0.?step(bay-sh,sx):step(sx,-sh))*visX*(1.-lobby);
      if(fin>.5)n=normalize(T*sign(sh)+wn*.2);
    }
    vec3 steelC=hash(vec2(seed,31.))<.3?vec3(.42,.17,.11):hash(vec2(seed,32.))<.5?vec3(.13,.14,.16):vec3(.8,.8,.78);
    col=mix(col,frameC,frame);col=mix(col,steelC,steel);col=mix(col,frameC*1.1,fin);
    float glassK=(1.-frame)*(1.-steel)*(1.-fin);
    // The ground floor: a lobby behind clear glass, a dark fascia over it.
    float fas=lobby*smoothstep(storey-.55,storey-.5,up);
    col=mix(col,vec3(.09,.085,.075),lobby*glassK*.5);col=mix(col,frameC*.55,fas);glassK*=1.-fas;
    if(shed){
      // A works' north lights: small panes in steel, grimed, a few of them out and a few boarded.
      col=mix(col,vec3(.3,.31,.28),(.25+.3*noise(vec2(along,up)*1.3))*glassK);
      float out_=step(.93,h1),board=step(h1,.05);
      col=mix(col,vec3(.03),out_*glassK);col=mix(col,vec3(.42,.33,.22),board*glassK);glassK*=(1.-out_)*(1.-board);
    }
    col*=.93+.12*noise(vec2(along*.7,up*.2));
    float wav=(h1-.5)*(flush?.09:.05)*visX;
    bkRefl=bfSky(view,wn,wav*vec3(tan2.x,.6,tan2.y));
    bkGlass=glassK*(.36+.2*hash(vec2(seed,9.))+.42*fre)*mix(1.,.72,sp)*(1.-.3*blind)*(shed?.45:1.);
    if(gone>.5){
      float brk=step(h1,.3)*glassK;
      col=mix(col,h2>.5?vec3(.02):vec3(.46,.36,.24)*(.8+.3*h2),brk)*.8;bkGlass*=1.-brk;
    }else if(city&&night>0.){
      if(shed)glow+=vec3(1.,.8,.5)*.3*glassK*night*step(hash(vec2(seed,3.)),.5);
      else{
        // After dark an office is lit a floor at a time, and along a floor a suite at a time.
        float fl=hash(vec2(cell.y,seed*91.)),zone=floor(cell.x/5.+fl*7.);
        float on=step(fl,.58)*step(hash(vec2(zone,cell.y)+seed*3.),.66),top_=.5+.5*smoothstep(storey-head-1.5,storey-head,fy);
        vec3 lamp=mix(vec3(1.,.82,.58),vec3(.8,.9,1.),step(.6,hash(vec2(cell.y*3.,seed*7.))));
        glow+=lamp*on*glassK*(1.-sp)*(1.-lobby)*night*(.34+.3*top_)*(.75+.5*h1)*(1.-.4*blind);
        glow+=vec3(1.,.84,.6)*lobby*glassK*night*(.16+.3*commerce)*(.6+.4*h1)*(.5+.5*smoothstep(0.,2.6,up));
      }
    }
    return col;
  }
  vec3 bfConcrete(vec3 c,vec3 p,inout vec3 n,vec3 view,vec3 wn,vec2 tan2,float along,float up,float seed,float v,float gone,float tier){
    float fp=max(fwidth(along),fwidth(up)),facing=max(.3,dot(wn,view)),storey=3.6,nr=mgVis(.5,fp);
    vec3 T=vec3(tan2.x,0.,tan2.y);vec2 at=vec2(along+seed*37.,up+seed*3.);
    bool ribbed=v>.5&&v<1.5,crate=v>1.5&&v<2.5,slabs=v>2.5;
    if(bkOn>.5)c=skin(c,4.,at,T,vec3(0.,1.,0.),n,.3);
    if(!ribbed){
      // Cast in place: the boards of its formwork, each a little its own tone; the joint between one day's pour and the next; the
      // holes the ties left.
      c*=1.-.1*seam(up,.16,.007);
      c*=1.+(.1*hash(vec2(floor(up/.16),floor(at.x/2.4)))-.05)*nr;
      c*=1.-.22*max(seam(up,storey,.014),seam(at.x,4.8,.012));
      vec2 tf=(fract(vec2(at.x,up)/vec2(1.2,.9))-.5)*vec2(1.2,.9);
      c*=1.-.5*(1.-smoothstep(.02,.032+fp,length(tf)))*mgVis(.2,fp);
    }
    // The weather on it: dark runs from the top and from every ledge, rust from a tie here and there, damp green at the foot.
    float st=noise(vec2(at.x*2.3,up*.06+seed*9.)),st2=noise(vec2(at.x*.5,up*.33));
    c*=1.-.3*smoothstep(.5,.85,st)*(.35+.65*st2);
    c=mix(c,c*vec3(.86,.72,.55),smoothstep(.72,.9,noise(vec2(at.x*4.7,floor(up/storey)*3.1)))*smoothstep(0.,.8,fract(up/storey))*.35*mgVis(1.5,fp));
    c=mix(c,c*vec3(.7,.8,.62),smoothstep(1.6,.1,up)*smoothstep(.45,.8,noise(vec2(at.x*1.1,up*.9)))*.5);
    c*=.9+.16*noise(at*.23);
    // The openings, each in its cell of the wall: lo to hi, metres.
    float bay=v<.5?4.8:ribbed?3.2:crate?1.8:3.6,cy=crate?1.8:storey,depth=v<.5?.55:ribbed?.3:crate?.7:.14;
    vec2 m=vec2(bay,cy),q=vec2(at.x,up)/m,cell=floor(q),w=fract(q)*m;
    vec2 lo=v<.5?vec2(.6,1.15):ribbed?vec2(.8,.95):crate?vec2(.12):vec2(0.,1.),hi=v<.5?vec2(bay-.6,2.35):ribbed?vec2(bay-.8,2.75):crate?m-vec2(.12):vec2(bay,2.7);
    float omit=v<.5?step(.28,hash(cell+seed)):ribbed?step(.1,hash(cell+seed)):1.;
    bool pil=!ribbed&&tier<.5&&hash(vec2(seed,21.))<.6;
    float open=step(lo.x,w.x)*step(w.x,hi.x)*step(lo.y,w.y)*step(w.y,hi.y)*omit*step(.05,up)*(pil?step(3.3,up):1.);
    if(ribbed){
      // Precast: panels with their joints, ribbed up and down but for a plain surround to each window.
      float fr=step(lo.x-.3,w.x)*step(w.x,hi.x+.3)*step(lo.y-.3,w.y)*step(w.y,hi.y+.3)*omit,rb=fract(at.x/.16),rv=(1.-fr)*mgVis(.16,fp);
      n=normalize(n+T*(rb<.5?-.55:.55)*rv);c*=1.-.1*rv*step(.5,rb);
      c*=1.-.35*max(seam(at.x,bay,.012),seam(up,storey,.012));
    }
    if(slabs){
      // A slab block: the floors' edges, and between them a band of panels under a strip of windows.
      vec3 pc=hash(vec2(seed,4.))<.3?vec3(.72,.56,.25):hash(vec2(seed,5.))<.4?vec3(.25,.42,.45):hash(vec2(seed,6.))<.5?vec3(.6,.3,.22):vec3(.8,.79,.74);
      float band=step(.3,w.y)*step(w.y,1.)*(pil?step(3.3,up):1.);
      c=mix(c,pc*(.85+.2*hash(cell+3.))*(.9+.14*noise(at*1.7)),band*.85);c*=1.+.08*step(w.y,.3);
    }
    // Set deep in the wall: the glass is seen shifted by the depth of the recess, and between them its head, jambs and sill.
    vec2 g=w-vec2(dot(view.xz,tan2),view.y)*depth/facing;
    float glass=open*step(lo.x,g.x)*step(g.x,hi.x)*step(lo.y,g.y)*step(g.y,hi.y),rev=open*(1.-glass);
    if(rev>.5){n=g.x<lo.x?normalize(T+wn*.15):g.x>hi.x?normalize(-T+wn*.15):g.y>hi.y?normalize(vec3(0.,-1.,0.)+wn*.15):normalize(vec3(0.,1.,0.)+wn*.15);c*=.84;bkAO*=.62;}
    float per=crate?bay:ribbed?(hi.x-lo.x)*.5:1.2,gm=fract((g.x-lo.x)/per),bar=crate?0.:(1.-smoothstep(.025,.035+fp,min(gm,1.-gm)*per))*mgVis(per,fp);
    if(ribbed)bar=max(bar,(1.-smoothstep(.025,.035+fp,abs(g.y-2.1)))*mgVis(1.,fp));
    float pane=glass*(1.-bar);
    vec3 inside=vec3(.07,.085,.1)+.28*step(.62,hash(cell+seed*2.))*vec3(1.,.95,.84)*step(hi.y-(hi.y-lo.y)*(.2+.6*hash(cell*3.+seed)),g.y);
    if(glass>.5)n=wn;
    c=mix(c,vec3(.2,.21,.22),glass*bar);c=mix(c,inside,pane);
    bkGlass=pane*(.3+.5*pow(1.-abs(dot(wn,view)),3.));bkRefl=bfSky(view,wn,(hash(cell+seed*7.)-.5)*.05*vec3(tan2.x,.6,tan2.y));
    // The sun reaches the glass only where the recess lets it.
    vec3 L=normalize(uSunDir);float ln=dot(L,wn);
    if(ln>0.){vec2 hit=g+vec2(dot(L.xz,tan2),L.y)/max(ln,.06)*depth,bl=max(fwidth(hit),vec2(.01));
      bkSun=mix(bkSun,smoothstep(lo.x-bl.x,lo.x+bl.x,hit.x)*smoothstep(hi.x+bl.x,hi.x-bl.x,hit.x)*smoothstep(lo.y-bl.y,lo.y+bl.y,hit.y)*smoothstep(hi.y+bl.y,hi.y-bl.y,hit.y),glass);}
    float lit=gone>.5?0.:step(hash(cell+seed*3.1+17.),.3)*pane;
    if(gone>.5){float h=hash(cell*1.7+seed*11.);c=mix(c,h<.5?vec3(.48,.37,.24)*(.75+.3*noise(at*3.)):vec3(.02),glass);bkGlass=0.;c*=.86;}
    else if(city&&night>0.)glow+=vec3(1.,.76,.45)*.7*lit*night*(.55+.45*hash(vec2(seed,cell.y)));
    if(pil&&up<3.3){
      // On pilotis: columns, a beam over them, and between them the shade under the building, a glass wall some way back in it.
      float pb=crate?3.6:bay,px=fract(at.x/pb)*pb,col_=1.-smoothstep(.3-fp,.3+fp,min(px,pb-px)),hole=(1.-col_)*(1.-smoothstep(3.,3.05,up))*step(0.,up);
      float gx=at.x-dot(view.xz,tan2)/facing*2.6,gy=up-view.y/facing*2.6,gb=min(fract(gx/1.5),1.-fract(gx/1.5))*1.5;
      vec3 back=gy>3.05?c*.42:gy<0.?vec3(.26,.26,.25):mix(vec3(.1,.12,.14),vec3(.24,.25,.26),(1.-smoothstep(.03,.05+fp,gb))*mgVis(1.5,fp));
      c=mix(c,back,hole);bkAO*=1.-.3*hole;bkSun=mix(bkSun,.12,hole);if(hole>.5)n=wn;
      if(city&&gone<.5)glow+=vec3(1.,.85,.62)*hole*step(0.,gy)*step(gy,3.05)*night*.2;
    }
    c*=1.-.14*(1.-smoothstep(0.,.5,up));
    return c;
  }
  vec3 bfGreen(vec3 c,vec3 p,inout vec3 n,float seed,float v){
    vec2 q=p.xz+seed*53.;float fp=max(length(dFdx(p.xz)),length(dFdy(p.xz))),a=noise(q*.31),b=noise(q*1.3+7.),d=noise(q*5.1+3.),nr=mgVis(.35,fp);
    if(v>2.5){
      // Leaves: a shrub, a small tree's crown.
      float l=noise(p.xz*6.+p.y*5.),l2=noise(p.xy*14.+p.z*9.);
      c*=(.62+.55*l)*(1.+(.5*l2-.25)*nr)*(.7+.3*smoothstep(-.4,.6,n.y));bkAO*=.75+.25*smoothstep(-.3,.5,n.y);
      n=normalize(n+vec3(l-.5,0.,l2-.5)*.7*nr);return c;
    }
    if(v<.5){
      // Sedum: a mat of greens, drifts of the red kinds, some of it in flower, some thin and dry.
      vec3 s=mix(vec3(.3,.4,.16),vec3(.42,.43,.18),smoothstep(.35,.65,b));
      s=mix(s,vec3(.46,.25,.17),smoothstep(.6,.74,a)*(.4+.5*b));
      s=mix(s,vec3(.7,.63,.22),smoothstep(.62,.78,noise(q*.9+31.))*.8);
      s=mix(s,vec3(.52,.47,.36),smoothstep(.66,.8,noise(q*.5+11.))*.6);
      c=s*(.78+.4*d)*(1.+(.5*noise(q*23.)-.25)*nr);
    }else if(v<1.5){
      // A meadow: grasses green and gone to straw, and flowers in it close by.
      float blade=noise(vec2(q.x*11.,q.y*3.))*.6+noise(vec2(q.x*3.,q.y*13.))*.4;
      c=mix(vec3(.27,.4,.15),vec3(.5,.5,.24),smoothstep(.3,.75,a*.6+b*.4))*(.7+.5*d)*(1.+(.6*blade-.3)*nr);
      float fh=hash(floor(q*7.)),fl=step(.955,fh)*(1.-smoothstep(.1,.22,length(fract(q*7.)-.5)))*mgVis(.08,fp);
      c=mix(c,fh>.985?vec3(.86,.78,.2):fh>.97?vec3(.9,.9,.86):vec3(.62,.4,.74),fl);
    }else c=vec3(.26,.43,.15)*(.82+.3*d)*(.94+.1*step(.5,fract((q.x+q.y)*.35)))*(1.+(.4*noise(q*19.)-.2)*nr);
    n=normalize(n+vec3(d-.5,0.,b-.5)*.25*nr);
    return c;
  }
  vec3 bfSkin(vec3 c,vec3 p,inout vec3 n,vec3 view,float part,vec3 info){
    float gone=floor(info.z/64.+.01),v=info.z-64.*gone,tier=floor(v/8.+.01),seed=floor(info.y*4096.+.5)/4096.;vec3 wn=n;v-=8.*tier;
    if(part>8.5)return bfGreen(c,p,n,seed,v);
    vec2 tan2=length(n.xz)>.05?normalize(vec2(-n.z,n.x)):vec2(1.,0.);
    float along=dot(p.xz,tan2),up=p.y-info.x;
    // Glass that lies more than it stands (a slanted crown, a skylight) is laid out on the plan.
    if(abs(n.y)>.55)up=dot(p.xz,vec2(-tan2.y,tan2.x));
    if(part>7.5)return bfConcrete(c,p,n,view,wn,tan2,along,up,seed,v,gone,tier);
    return bfGlass(c,p,n,view,wn,tan2,along,up,seed,v,gone,tier);
  }
`;
  const HEAD = 'vec3 facade(vec3 c,vec3 p,inout vec3 n,vec3 view,float part,vec3 info){', HOOK = '\n    if(part>6.5&&part<9.5){bkAO=1.;bkSun=1.;bkGlass=0.;bkRefl=vec3(0.);return bfSkin(c,p,n,view,part,info);}';
  /** buildings.js's shaders with these put in: before facade(), and called at its head. */
  const dress = (glsl) => glsl.includes(HEAD) ? glsl.replace(HEAD, GLSL + '  ' + HEAD + HOOK) : glsl;

  return { ROOFS, SKINS, survey, family, roofLine, greenRoof, pick, block, house, rooftop, green, GLSL, HEAD, HOOK, dress };
});
