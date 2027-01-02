/* OZONE — WHAT STANDS ABOUT, AND WHAT IS HEAPED UP (4.7): the street's furniture drawn again with its lids, feet and fixings; more of it (parking
 * meters, drinking fountains, chargers, a street clock, café tables, market stalls, scaffolds and hoardings, skips, portable toilets, cable drums);
 * more in the yards behind the houses (a clothes line, a shed, a swing, a trampoline, a raised bed, a wood pile); and STOCKPILES: sand, gravel,
 * crushed rock, topsoil, fill, road salt under its tarpaulin, coal, wood chip, sawdust, compost in windrows, cobbles, rubble and scrap, each lying
 * at its own angle of repose, rilled and slumped, darker and damp at the foot, bitten into by a loader; in bays of concrete blocks, under a radial
 * stacker, with a loader beside them — as aggregate and soil yards in the industrial and port quarters, and as a builder's pile where a street is
 * being mended or a house has come down.
 *
 * A heap is a height over the ground, heapH(spec, x, z): its mesh is cut from that, and one on foot climbs that (over, face: islandflight.js), so
 * what is seen is what is stood on. Plain data and arithmetic: cityworks.js calls place() last, after everything else is where it was, and draws
 * these with its maker as it draws its own. Where this file is not loaded, cityworks.js and citywear.js draw their older shapes.
 *   OzoneCityFurnish.props(H)        → { kind: (M, h, extra) => … }   the shapes; several redraw a kind of cityworks.js or citywear.js
 *   OzoneCityFurnish.BODIES, NAMES   → how each stands, what it weighs and what it is called when it is knocked (cityworks.js)
 *   OzoneCityFurnish.stand(q, corner) → what of it is solid: { rings, works, x, z, w, depth, height, climb } or null
 *   OzoneCityFurnish.place(X)        → { yards }: puts its things into X.props
 *   OzoneCityFurnish.over(plan, x, z) → how high a heap stands over the ground there (0: none); face(plan, x, z, up) → a heap's face too steep
 *                                       to step up, as { nx, nz, depth }, for feet `up` over the ground */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityFurnish = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, STRIDE = 13, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
  const pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))];
  const vnoise = (x, z, s) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };

  /* ------------------------------------------------------------------------------------------------------ stockpiles
   * What each material is: its colour dry (c) and at its damp foot (foot), its angle of repose (rep, degrees), how lumpy it lies (lump, of its
   * height), how deep the rain cuts it (rill), how far its toe runs out (toe). Dry sand lies at 33°, gravel at 37°, crushed rock at 40°, topsoil
   * steeper and in clods; salt is the flattest and coal and chip hold up. */
  const MAT = {
    sand: { c: [.76, .66, .46], foot: [.56, .46, .3], rep: 33, lump: .012, rill: .05, toe: .1, name: 'sand' },
    gravel: { c: [.55, .53, .5], foot: [.4, .39, .37], rep: 37, lump: .03, rill: .03, toe: .12, name: 'gravel' },
    crushed: { c: [.42, .44, .48], foot: [.3, .32, .36], rep: 40, lump: .035, rill: .02, toe: .1, name: 'crushed rock' },
    topsoil: { c: [.25, .18, .12], foot: [.15, .11, .08], rep: 42, lump: .11, rill: .02, toe: .2, name: 'topsoil' },
    fill: { c: [.43, .33, .22], foot: [.29, .22, .15], rep: 38, lump: .08, rill: .045, toe: .18, name: 'earth' },
    salt: { c: [.88, .9, .92], foot: [.62, .7, .78], rep: 32, lump: .02, rill: .04, toe: .1, name: 'road salt' },
    coal: { c: [.15, .15, .165], foot: [.09, .09, .1], rep: 38, lump: .035, rill: .02, toe: .12, name: 'coal' },
    chip: { c: [.52, .36, .2], foot: [.3, .2, .12], rep: 43, lump: .05, rill: .01, toe: .16, name: 'wood chip' },
    sawdust: { c: [.82, .67, .42], foot: [.6, .45, .26], rep: 38, lump: .02, rill: .035, toe: .14, name: 'sawdust' },
    compost: { c: [.16, .12, .08], foot: [.1, .075, .05], rep: 41, lump: .07, rill: .01, toe: .16, name: 'compost' },
    cobble: { c: [.52, .5, .47], foot: [.4, .39, .37], rep: 40, lump: .1, rill: 0, toe: .08, name: 'cobbles' },
    rubble: { c: [.56, .54, .51], foot: [.4, .38, .35], rep: 41, lump: .15, rill: 0, toe: .14, name: 'rubble' },
    scrap: { c: [.25, .19, .16], foot: [.16, .12, .1], rep: 44, lump: .16, rill: 0, toe: .12, name: 'scrap' },
  };
  /** A heap from its hash and what was asked of it (extra: { m: material, H: height, L: the length of its crest (a ridge; 0: a cone), bite: the
   *  way a loader has dug into it (rad, about its +x end), tarp: 1 }): everything heapH needs. With no extra it is a yard's dirt pile. */
  function heapSpec(h, e) {
    e = e || {}; const m = MAT[e.m] ? e.m : pick(['fill', 'fill', 'gravel', 'sand', 'topsoil'], hash(h, 2)), T = MAT[m], tan = Math.tan(T.rep * Math.PI / 180), H = e.H || .62 + .42 * h, a = (e.L || 0) / 2, R0 = H / tan, t = H * T.toe;
    const P = 4 * a + TAU * R0, sd = h * 91.7 + (e.s || 0), rills = [0, 1, 2].map((i) => [Math.max(2, Math.round(P / (R0 * (.3 + .5 * hash(sd, i, 5))))) * TAU / P, hash(sd, i, 6) * TAU, (.45 + .55 * hash(sd, i, 7)) / 2.2]);
    const sp = { m, T, tan, H, a, R0, t, P, sd, rills, r0: R0 * .1, slump: [hash(sd, 8) * P, P * (.035 + .04 * hash(sd, 9)), H * (.05 + .09 * hash(sd, 10))], peaks: a > 2.5 ? TAU / (2.2 + 1.5 * hash(sd, 11)) : 0, tarp: e.tarp ? 1 : 0, bite: null, reach: a + (H + t) / tan * 1.2 + .3 };
    if (e.bite !== undefined && e.bite !== null && e.bite !== false) { const b = +e.bite || 0, r = R0 * (.5 + .14 * hash(sd, 12)), d = R0 * 1.06 + t / tan; sp.bite = { ang: b, x: a + Math.cos(b) * d, z: Math.sin(b) * d, r, half: Math.asin(Math.min(.98, r / d)) }; }
    return sp;
  }
  /** How far round the foot of a heap a point is (m, 0 … sp.P): along its sides and round its ends. */
  function girth(sp, cx, dx, z) {
    const { a, R0 } = sp; if (dx === 0 && a > 0) return z >= 0 ? cx + a : 3 * a + Math.PI * R0 - cx;
    return dx > 0 || dx === 0 && z >= 0 ? 2 * a + (Math.PI / 2 - Math.atan2(z, dx)) * R0 : 4 * a + Math.PI * R0 + (Math.PI / 2 - Math.atan2(-z, -dx)) * R0;
  }
  /** The height of a heap over the ground at a point of its own plan; into `out` (if given): [how far down its slope 0…1, the rills there, bitten]. */
  function heapH(sp, x, z, out) {
    const { a, T, H } = sp, cx = clamp(x, -a, a), dx = x - cx, d = Math.hypot(dx, z), ds = Math.sqrt(d * d + sp.r0 * sp.r0) - sp.r0, s = Math.min(1.3, ds / sp.R0), p = girth(sp, cx, dx, z);
    let Hc = H; if (sp.peaks) Hc *= 1 - .09 * (.5 - .5 * Math.cos(cx * sp.peaks + sp.sd)) - .1 * Math.pow(Math.abs(cx) / a, 6);
    let g = 0; for (const [k, ph, am] of sp.rills) g += am * Math.cos(k * p + ph);
    let dp = Math.abs(p - sp.slump[0]); if (dp > sp.P / 2) dp = sp.P - dp; const w = Math.exp(-dp * dp / (sp.slump[1] * sp.slump[1]));
    let h0 = Hc - sp.tan * ds - H * T.rill * (g + .5) * s * Math.min(1, 3 * (1.15 - s)) + sp.slump[2] * w * (s - .55) * 2 * Math.min(1, s * 3);
    if (T.lump) h0 += H * T.lump * (vnoise(x * 1.3 + 31, z * 1.3 + 17, sp.sd) + vnoise(x * 3.1, z * 3.1, sp.sd + 3) * .5 - .75) * Math.min(1, s * 3 + .3);
    let h = h0 >= sp.t ? h0 : sp.t * Math.pow(Math.max(0, 1 + (h0 - sp.t) / (2 * sp.t)), 2), bit = 0;
    if (sp.bite) { const f = (Math.hypot(x - sp.bite.x, z - sp.bite.z) - sp.bite.r) * 2.6; if (f < h) { h = Math.max(0, f); bit = 1; } }
    if (out) { out[0] = s; out[1] = g; out[2] = bit; } return h;
  }
  /** The rays a heap's mesh is cut along, round it in order: [ox, dx, dz], from its crest outward. More of them where a loader has bitten. */
  function heapRays(sp) {
    const { a, R0 } = sp, rays = [], ns = a > 0 ? clamp(Math.round(2 * a / Math.max(1.5, R0 * .55)), 1, 6) : 0, nb = clamp(Math.round(4 + R0 * 1.1), 5, 9);
    for (let k = 0; k < ns; k++) rays.push([-a + 2 * a * k / ns, 0, 1]);
    let A = Array.from({ length: nb }, (_, k) => Math.PI / 2 - k * Math.PI / nb); if (sp.bite) { const b = sp.bite, E = [-1.25, -1, -.72, -.4, 0, .4, .72, 1, 1.25].map((q) => b.ang + q * b.half).filter((q) => q < Math.PI / 2 - .05 && q > -Math.PI / 2 + .05); A = A.filter((q) => E.every((e) => Math.abs(e - q) > .11)).concat(E).sort((p, q) => q - p); }
    for (const q of A) rays.push([a, Math.cos(q), Math.sin(q)]);
    for (let k = 0; k < ns; k++) rays.push([a - 2 * a * k / ns, 0, -1]);
    for (let k = 0; k < nb; k++) { const q = Math.PI / 2 - k * Math.PI / nb; rays.push([-a, -Math.cos(q), -Math.sin(q)]); }
    return rays;
  }
  /** Where a ray leaves the heap: the first place along it that the heap is not. */
  function heapEnd(sp, [ox, dx, dz]) { const step = sp.reach / 28; let t = 0; while (t < sp.reach * 1.5 && heapH(sp, ox + dx * (t + step), dz * (t + step)) > .004) t += step; let lo = t, hi = t + step; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (heapH(sp, ox + dx * m, dz * m) > .004) lo = m; else hi = m; } return hi; }
  const RING = [0, .09, .28, .5, .72, .88, .97, 1];
  /** The outline of a heap on the ground, in its own plan (for what is solid, cityworks.js blocks). */
  function heapOutline(sp) { return heapRays(sp).map((r) => { const R = heapEnd(sp, r); return [r[0] + r[1] * R, r[2] * R]; }); }

  function props({ K, IRON, GALV, WOOD, CONC, BINS, old }) {
    const BLACK = [.035, .037, .042], RUST = [.36, .19, .1], RUBBER = [.05, .05, .055], WHITE = [.9, .9, .88], tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    /** A point and a direction of the maker's frame, pushed as one vertex. */
    const vert = (M, p, n, c, skin, info) => { const q = M.point(p), o = M.point([0, 0, 0]), e = M.point(n); M.V.push(q[0], q[1], q[2], e[0] - o[0], n[1], e[2] - o[2], c[0], c[1], c[2], 10 + skin, info[0], info[1], info[2]); };
    /** A round bar from a to b, r0 thick at a and r1 at b, smooth round; ends: 1 closes a, 2 closes b. */
    const roll = (M, a, b, r0, r1, n, col, skin = K.paint, info = [0, .4, 1], ends = 3) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t = d.map((q) => q / l); let u = Math.abs(t[1]) > .9 ? [t[1], -t[0], 0] : [-t[2], 0, t[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul); const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], o = M.V.length / STRIDE;
      const at = (p, r, i) => { const A = i / n * TAU, c = Math.cos(A), s = Math.sin(A); return [[p[0] + (u[0] * c + v[0] * s) * r, p[1] + (u[1] * c + v[1] * s) * r, p[2] + (u[2] * c + v[2] * s) * r], [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]]; };
      for (let i = 0; i <= n; i++) { const [p, m] = at(a, r0, i), [q] = at(b, r1, i); vert(M, p, m, col, skin, info); vert(M, q, m, col, skin, info); }
      for (let i = 0; i < n; i++) { const k = o + i * 2; M.I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
      if (ends & 1 && r0 > .004) M.face(Array.from({ length: n }, (_, i) => at(a, r0, i)[0]), col, skin, info, t.map((q) => -q)); if (ends & 2 && r1 > .004) M.face(Array.from({ length: n }, (_, i) => at(b, r1, i)[0]), col, skin, info, t);
    };
    /** A tube bent through points. */
    const tube = (M, P, r, n, col, skin = K.steel, info = [0, .8, 1]) => { for (let i = 1; i < P.length; i++) roll(M, P[i - 1], P[i], r, r, n, col, skin, info, (i === 1 ? 1 : 0) | (i === P.length - 1 ? 2 : 0)); };
    /** A box turned about the upright through its middle (yaw) and tipped (pitch, about its own x): c its middle, w × h × d. */
    const obox = (M, c, yaw, w, h, d, col, skin = K.paint, info = [0, .3, 1], pitch = 0, under = true) => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), X = [cy, 0, sy], Y = [-sp * sy, cp, sp * cy], Z = [-cp * sy, -sp, cp * cy], P = (i, j, k) => [c[0] + X[0] * i * w / 2 + Y[0] * j * h / 2 + Z[0] * k * d / 2, c[1] + X[1] * i * w / 2 + Y[1] * j * h / 2 + Z[1] * k * d / 2, c[2] + X[2] * i * w / 2 + Y[2] * j * h / 2 + Z[2] * k * d / 2];
      for (const [ax, s] of [[0, 1], [0, -1], [2, 1], [2, -1], [1, 1], [1, -1]]) { if (ax === 1 && s < 0 && !under) continue; const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, f]) => (ax === 0 ? P(s, e, f) : ax === 1 ? P(e, s, f) : P(e, f, s))), N = [X, Y, Z][ax].map((v) => v * s); M.face(q, col, skin, info, N); }
    };
    /** A wheel on its edge, its axle along `ax` (a unit vector in plan) through c: a tyre and a hub. */
    const wheel = (M, c, ax, r, w, n = 10, hub = [.6, .6, .58], tyre = RUBBER) => { const a = [c[0] - ax[0] * w / 2, c[1], c[2] - ax[1] * w / 2], b = [c[0] + ax[0] * w / 2, c[1], c[2] + ax[1] * w / 2]; roll(M, a, b, r, r, n, tyre, K.paint, [0, .1, 1], 3);
      for (const s of [-1, 1]) { const e = w / 2 + .004, q = [c[0] + ax[0] * e * s, c[1], c[2] + ax[1] * e * s]; M.face(Array.from({ length: 6 }, (_, i) => { const A = i / 6 * TAU; return [q[0] - ax[1] * Math.cos(A) * r * .55, q[1] + Math.sin(A) * r * .55, q[2] + ax[0] * Math.cos(A) * r * .55]; }), hub, K.paint, [0, .5, 1], [ax[0] * s, 0, ax[1] * s]); } };
    /** A small rock, half in the ground. */
    const rock = (M, x, z, r, col, k) => { const y = M.drop(x, z); M.turned(x, z, [[r, y - .05], [r * (.8 + .2 * hash(k, 1)), y + r * .5], [r * .35, y + r * (.75 + .2 * hash(k, 2))]], 5, col, K.gravel, [0, 0, 1]); };

    /** The mesh of a heap: rings out along its rays, the ground under each point its own (M.drop), smooth as the height runs. */
    function heap(M, sp) {
      const rays = heapRays(sp), n = rays.length, o = M.V.length / STRIDE, m = RING.length, T = sp.T, out = [0, 0, 0], e = .05, P = [0, .02, 1];
      for (let j = 0; j < n; j++) { const r = rays[j], R = heapEnd(sp, r);
        for (let i = 0; i < m; i++) { const f = RING[i] * R, x = r[0] + r[1] * f, z = r[2] * f, hgt = i === m - 1 ? 0 : heapH(sp, x, z, out), s = out[0], xi = r[0] + r[1] * Math.min(f, R - .04), zi = r[2] * Math.min(f, R - .04);
          const gx = (heapH(sp, xi + e, zi) - heapH(sp, xi - e, zi)) / (2 * e), gz = (heapH(sp, xi, zi + e) - heapH(sp, xi, zi - e)) / (2 * e), gl = Math.hypot(gx, 1, gz);
          const k = clamp(1 - hgt / (sp.H * .45), 0, 1); let c = mixc(T.c, T.foot, Math.pow(k, 1.4) * .9); c = tone(c, (1 - .16 * out[1] * Math.min(1, s * 2)) * (.92 + .16 * vnoise(x * 2.3, z * 2.3, sp.sd + 5)) * (1 + .07 * (1 - Math.min(1, s))) * (out[2] ? .74 : 1));
          vert(M, [x, M.drop(x, z) + hgt - (i === m - 1 ? .12 : 0), z], [-gx / gl, 1 / gl, -gz / gl], c, K.gravel, P); } }
      for (let j = 0; j < n; j++) { const a = o + j * m, b = o + ((j + 1) % n) * m, same = rays[j][0] === rays[(j + 1) % n][0]; for (let i = sp.tarp ? TARP : 0; i < m - 1; i++) { if (i || !same) M.I.push(a + i, b + i, b + i + 1); M.I.push(a + i, b + i + 1, a + i + 1); } }
      if (sp.tarp) tarp(M, sp, rays);
      if (sp.bite && sp.H > 1.5) { const b = sp.bite, c = mixc(T.foot, [.2, .18, .15], .55), dx = Math.cos(b.ang), dz = Math.sin(b.ang), bend = (hash(sp.sd, 71) - .5) * .5; // where the loader came and went
        for (const side of [-1, 1]) { let px = b.x - dx * b.r * .5 - dz * side * .95, pz = b.z - dz * b.r * .5 + dx * side * .95, q = null; for (let i = 0; i <= 7; i++) { const a = b.ang + bend * i / 7, ex = Math.cos(a), ez = Math.sin(a), L = [px - ez * .24, pz + ex * .24], R = [px + ez * .24, pz - ex * .24], cur = [[L[0], M.drop(L[0], L[1]) + .035, L[1]], [R[0], M.drop(R[0], R[1]) + .035, R[1]]]; if (q && heapH(sp, px, pz) < .03) M.face([q[0], q[1], cur[1], cur[0]], tone(c, i % 2 ? 1 : .86), K.gravel, [0, 0, 1], [0, 1, 0]); q = cur; px += ex * .95; pz += ez * .95; } } }
      if (sp.m === 'cobble' || sp.m === 'rubble') for (let i = 0; i < 7; i++) { const r = rays[Math.floor(hash(sp.sd, i, 21) * n)], R = heapEnd(sp, r) * (.8 + .3 * hash(sp.sd, i, 22)); rock(M, r[0] + r[1] * R, r[2] * R, .13 + .16 * hash(sp.sd, i, 23), tone(T.c, .85 + .3 * hash(sp.sd, i, 24)), sp.sd + i); }
      if (sp.m === 'rubble') for (let i = 0; i < 5; i++) { const x = (hash(sp.sd, i, 31) - .5) * (sp.a * 2 + sp.R0), z = (hash(sp.sd, i, 32) - .5) * sp.R0, y = M.drop(x, z) + heapH(sp, x, z); obox(M, [x, y + .05, z], hash(sp.sd, i, 33) * TAU, .5 + .7 * hash(sp.sd, i, 34), .09 + .05 * hash(sp.sd, i, 35), .35 + .5 * hash(sp.sd, i, 36), i % 2 ? [.6, .59, .56] : [.55, .3, .22], i % 2 ? K.concrete : K.brick, [0, 0, 1], (hash(sp.sd, i, 37) - .5) * 1.1); }
      if (sp.m === 'scrap') scrapBits(M, sp);
    }
    /** A tarpaulin over the top of a heap, in place of its top rings (TARP of them), its edge held down with sandbags. */
    const TARP = 4;
    function tarp(M, sp, rays) {
      const n = rays.length, o = M.V.length / STRIDE, c0 = pick([[.1, .24, .5], [.07, .08, .09], [.16, .34, .2], [.62, .64, .66]], hash(sp.sd, 41)), e = .05, bags = [];
      for (let j = 0; j < n; j++) { const r = rays[j], R = heapEnd(sp, r), fold = .9 + .2 * vnoise(j * .9, 1, sp.sd);
        for (let i = 0; i <= TARP; i++) { const f = RING[i] * R, x = r[0] + r[1] * f, z = r[2] * f, gx = (heapH(sp, x + e, z) - heapH(sp, x - e, z)) / (2 * e), gz = (heapH(sp, x, z + e) - heapH(sp, x, z - e)) / (2 * e), gl = Math.hypot(gx, 1, gz); vert(M, [x, M.drop(x, z) + heapH(sp, x, z) + .05, z], [-gx / gl, 1 / gl, -gz / gl], tone(c0, fold * (i === TARP ? .8 : 1)), K.paint, [0, .35, 1]); }
        if (j % 3 === 0) { const f = RING[TARP] * R - .2, x = r[0] + r[1] * f, z = r[2] * f; bags.push([[x, M.drop(x, z) + heapH(sp, x, z) + .12, z], Math.atan2(r[1], -r[2])]); } }
      for (const [c, yaw] of bags) obox(M, c, yaw, .5, .13, .26, [.62, .56, .44], K.paint, [0, .05, 1], 0, false);
      for (let j = 0; j < n; j++) { const a = o + j * (TARP + 1), b = o + ((j + 1) % n) * (TARP + 1), same = rays[j][0] === rays[(j + 1) % n][0]; for (let i = 0; i < TARP; i++) { if (i || !same) M.I.push(a + i, b + i, b + i + 1); M.I.push(a + i, b + i + 1, a + i + 1); } }
    }
    /** What a scrap heap is made of, where it can be told: sheet, pipe, a beam, a drum, a door. */
    function scrapBits(M, sp) {
      const C = [RUST, tone(RUST, .7), [.42, .3, .2], GALV, [.2, .3, .45], [.5, .14, .1], [.5, .5, .48]];
      for (let i = 0; i < 9; i++) { const u = hash(sp.sd, i, 51), x = (hash(sp.sd, i, 52) - .5) * (sp.a * 2 + sp.R0 * 1.3), z = (hash(sp.sd, i, 53) - .5) * sp.R0 * 1.3, y = M.drop(x, z) + heapH(sp, x, z), c = pick(C, hash(sp.sd, i, 54)), yaw = hash(sp.sd, i, 55) * TAU, k = hash(sp.sd, i, 56);
        if (u < .4) obox(M, [x, y + .08, z], yaw, .5 + .9 * k, .03, .4 + .6 * hash(sp.sd, i, 57), c, c === GALV ? K.corrugated : K.paint, [0, .2, 1.5], (hash(sp.sd, i, 58) - .5) * 1.4);
        else if (u < .7) { const l = .6 + 1.2 * k; roll(M, [x - Math.cos(yaw) * l, y + .02, z - Math.sin(yaw) * l], [x + Math.cos(yaw) * l, y + .1 + .7 * hash(sp.sd, i, 57), z + Math.sin(yaw) * l], .04 + .05 * k, .04 + .05 * k, 5, c, K.paint, [0, .3, 1], 2); }
        else if (u < .85) obox(M, [x, y + .12, z], yaw, 1.2 + k, .2, .12, c, K.paint, [0, .2, 1], (hash(sp.sd, i, 58) - .5) * .8);
        else M.turned(x, z, [[.28, y - .1], [.29, y + .3], [.27, y + .42]], 8, c, K.paint, [0, .3, 1]); }
    }

    /* A wall of concrete blocks (1.6 × .8 × .8, with their lugs), along x (way 0) or z (way 1) from p0, `rows`: how many in each course. */
    const BLOCK = [1.6, .8, .8];
    function blocks(M, way, p0, q, rows, h, lugs = true) {
      const [L, T, Hb] = BLOCK; rows.forEach((nb, r) => { const off = r % 2 ? L / 2 : 0, y = r * Hb, end = p0 + nb * L, above = rows[r + 1] === undefined ? 0 : rows[r + 1] * L;
        for (let i = 0; i < nb + (off && nb > 1 ? 1 : 0); i++) { let a = p0 + i * L - off, b = a + L; if (off) { a = Math.max(a, p0); b = Math.min(b, end); } if (b - a < .1) continue; const c = tone(CONC, .82 + .26 * hash(h, r * 13 + i, way + q)), g = .012, open = b > p0 + above + .1, y0 = r ? y : -.6, y1 = y + Hb - g, a1 = a + g, b1 = b - g, u = q - T / 2, v = q + T / 2;
          const F = (Q, n) => M.face(way ? Q.map(([e, yy, f]) => [f, yy, e]) : Q, c, K.concrete, [0, 0, 1], way ? [n[2], n[1], n[0]] : n); // a face given along the wall, up, and across it
          F([[a1, y0, v], [b1, y0, v], [b1, y1, v], [a1, y1, v]], [0, 0, 1]); F([[a1, y0, u], [b1, y0, u], [b1, y1, u], [a1, y1, u]], [0, 0, -1]); if (open) F([[a1, y1, u], [b1, y1, u], [b1, y1, v], [a1, y1, v]], [0, 1, 0]);
          if (a <= p0 + .01) F([[a1, y0, u], [a1, y0, v], [a1, y1, v], [a1, y1, u]], [-1, 0, 0]); if (b >= end - .01) F([[b1, y0, u], [b1, y0, v], [b1, y1, v], [b1, y1, u]], [1, 0, 0]);
          if (lugs && open && b - a > 1) { const m = (a + b) / 2; if (way) M.box(q - .16, q + .16, y1, y1 + .07, m - .42, m + .42, c, K.concrete, [0, 0, 1]); else M.box(m - .42, m + .42, y1, y1 + .07, q - .16, q + .16, c, K.concrete, [0, 0, 1]); } } });
    }
    const BAY = { W: 4, D: 6.4 };
    /** The stuff in one bay, pushed up against its back wall: its height over the bay's floor, x from the bay's middle, z from its back wall. */
    function bayH(T, fill, sd, x, z) { const tan = Math.tan(T.rep * Math.PI / 180), Hb = fill * (1 - .2 * Math.pow(2 * x / BAY.W, 2)) + fill * T.lump * 1.5 * (vnoise(x * 1.3, z * 1.3, sd) - .5), h0 = Hb - tan * Math.max(0, z - 1 - .5 * vnoise(x * .7, 3, sd)), t = fill * .12; return Math.abs(x) > BAY.W / 2 || z < 0 ? 0 : h0 >= t ? h0 : t * Math.pow(Math.max(0, 1 + (h0 - t) / (2 * t)), 2); }
    const baySpec = (h, e) => { const n = clamp(e && e.n || 2 + Math.floor(h * 2.2), 1, 4), mats = Array.from({ length: n }, (_, i) => (e && e.m && e.m[i]) || pick(['sand', 'gravel', 'crushed', 'topsoil', 'chip', 'salt', 'cobble', 'fill'], hash(h, i, 61))); return { n, mats, fill: mats.map((_, i) => (hash(h, i, 62) < .14 ? 0 : .9 + 1.3 * hash(h, i, 63))), x0: -(n * (BAY.W + .8) + .8) / 2 }; };

    const P = {
      /* ---- stockpiles: a heap (a cone, or a ridge under a stacker, or a windrow), a row of bays, the stacker, the loader, a dome for the salt */
      heap(M, h, e) { heap(M, heapSpec(h, e)); },
      dirtpile(M, h) { const sp = heapSpec(h); heap(M, sp); if (h > .4) { const x = -.35, z = .3, y = M.drop(x, z) + heapH(sp, x, z); M.bar([x, y - .15, z], [x - .22, y + .95, z + .3], .03, WOOD, K.wood); M.box(x - .34, x - .1, y + .92, y + .98, z + .26, z + .34, WOOD, K.wood); } },
      spoil(M, h) { const sp = heapSpec(h, { m: 'fill', H: .72 + .12 * h, L: .7 }); heap(M, sp); const y = M.drop(.5, .35) + heapH(sp, .5, .35); M.bar([.5, y - .2, .35], [.95, y + 1.05, .7], .03, WOOD, K.wood); M.box(.88, 1.06, y + 1, y + 1.06, .65, .75, WOOD, K.wood); },
      bays(M, h, e) { const S = baySpec(h, e), { W, D } = BAY, n = S.n, zb = -D / 2 - .4, nz = Math.round(D / 1.6);
        blocks(M, 0, S.x0, zb, [Math.round((n * (W + .8) + .8) / 1.6), Math.round((n * (W + .8) + .8) / 1.6), Math.round((n * (W + .8) + .8) / 1.6)], h);
        for (let i = 0; i <= n; i++) blocks(M, 1, -D / 2, S.x0 + .4 + i * (W + .8), [nz, nz - (i % n ? 0 : 1), nz - 1 - (i % n ? 0 : 1)], h + i);
        for (let i = 0; i < n; i++) { if (!S.fill[i]) continue; const T = MAT[S.mats[i]], bx = S.x0 + .8 + W / 2 + i * (W + .8), sd = h * 37 + i, o = M.V.length / STRIDE, nx = 5, Z = [0, .7, 1.4, 0, 0, 0, 0]; let R = 1.4; while (R < D - .2 && bayH(T, S.fill[i], sd, 0, R) > .01) R += .2; [.3, .6, .85, 1].forEach((f, k) => { Z[3 + k] = 1.4 + (R - 1.4) * f; });
          for (let j = 0; j < Z.length; j++) for (let k = 0; k <= nx; k++) { const x = (k / nx - .5) * (W - .02), z = Z[j], hh = j === Z.length - 1 ? 0 : bayH(T, S.fill[i], sd, x, z), gz = (bayH(T, S.fill[i], sd, x, z + .1) - bayH(T, S.fill[i], sd, x, Math.max(0, z - .1))) / .2, gx = (bayH(T, S.fill[i], sd, clamp(x + .1, -W / 2, W / 2), z) - bayH(T, S.fill[i], sd, clamp(x - .1, -W / 2, W / 2), z)) / .2, gl = Math.hypot(gx, 1, gz), kk = clamp(1 - hh / (S.fill[i] * .4), 0, 1);
            vert(M, [bx + x, hh - (j === Z.length - 1 ? .1 : 0), -D / 2 + z], [-gx / gl, 1 / gl, -gz / gl], tone(mixc(T.c, T.foot, kk * kk * .8), .92 + .16 * vnoise(x * 2.3, z * 2.3, sd)), K.gravel, [0, .02, 1]); }
          for (let j = 0; j < Z.length - 1; j++) for (let k = 0; k < nx; k++) { const a = o + j * (nx + 1) + k; M.I.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } } },
      /** A radial stacker: a belt on a lattice boom, its tail on the ground by a hopper, its head over the heap it makes (extra: { H: how high its head }). */
      stacker(M, h, e) { const H = e && e.H || 5.5, L = H / Math.tan(.33), c = pick([[.75, .55, .1], [.2, .34, .5], [.5, .52, .5]], h), dk = tone(c, .7), x0 = -L / 2, x1 = L / 2, y0 = .9, at = (u, dy = 0, z = 0) => [x0 + (x1 - x0) * u, y0 + (H - y0) * u + dy, z];
        for (const z of [-.42, .42]) { M.bar(at(0, 0, z), at(1, 0, z), .09, c, K.paint); M.bar(at(.02, -.55, z), at(.98, -.5, z), .07, c, K.paint); const nd = Math.max(4, Math.round(L / 1.5)); for (let i = 0; i < nd; i++) M.bar(at(i / nd, i % 2 ? 0 : -.55, z), at((i + 1) / nd, i % 2 ? -.52 : 0, z), .045, dk, K.paint); }
        M.face([at(0, .08, -.36), at(1, .08, -.36), at(1, .08, .36), at(0, .08, .36)], [.07, .07, .075], K.paint, [0, .1, 1], [0, 1, 0]); M.face([at(0, -.2, -.36), at(1, -.2, -.36), at(1, -.2, .36), at(0, -.2, .36)], [.05, .05, .055], K.paint, [0, .1, 1], [0, -1, 0]);
        for (let i = 1; i < 6; i++) roll(M, at(i / 6, .03, -.46), at(i / 6, .03, .46), .05, .05, 5, GALV, K.steel, [0, .6, 1], 0);
        roll(M, at(1, -.06, -.44), at(1, -.06, .44), .2, .2, 8, dk, K.paint, [0, .4, 1]); roll(M, at(0, -.06, -.44), at(0, -.06, .44), .16, .16, 8, dk, K.paint, [0, .4, 1]);
        const ux = x0 + (x1 - x0) * .58, uy = y0 + (H - y0) * .58 - .5; for (const z of [-1.5, 1.5]) { M.bar([ux, uy, z * .3], [ux + .5, M.drop(ux + .5, z) + .55, z], .1, c, K.paint); M.bar([ux - L * .3, y0 + (H - y0) * .3 - .5, z * .3], [ux + .5, M.drop(ux + .5, z) + .55, z], .07, c, K.paint); wheel(M, [ux + .5, M.drop(ux + .5, z) + .5, z + Math.sign(z) * .22], [0, 1], .5, .28, 10, c); } M.bar([ux + .5, .55, -1.5], [ux + .5, .55, 1.5], .1, dk, K.paint);
        { const g = M.drop(x0, 0); M.face([[x0 - 1.1, g + 2.3, -1], [x0 + 1.1, g + 2.3, -1], [x0 + .5, g + 1.25, -.4], [x0 - .5, g + 1.25, -.4]], c, K.paint, [0, .3, 1], [0, .4, -1]); M.face([[x0 - 1.1, g + 2.3, 1], [x0 + 1.1, g + 2.3, 1], [x0 + .5, g + 1.25, .4], [x0 - .5, g + 1.25, .4]], c, K.paint, [0, .3, 1], [0, .4, 1]); M.face([[x0 - 1.1, g + 2.3, -1], [x0 - 1.1, g + 2.3, 1], [x0 - .5, g + 1.25, .4], [x0 - .5, g + 1.25, -.4]], dk, K.paint, [0, .3, 1], [-1, .4, 0]); M.face([[x0 + 1.1, g + 2.3, -1], [x0 + 1.1, g + 2.3, 1], [x0 + .5, g + 1.25, .4], [x0 + .5, g + 1.25, -.4]], dk, K.paint, [0, .3, 1], [1, .4, 0]); for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.bar([x0 + sx * 1.05, g, sz * .95], [x0 + sx * 1.05, g + 2.3, sz * .95], .08, dk, K.paint); }
        M.box(x1 - .5, x1 + .35, H + .1, H + .5, -.5, .5, dk, K.paint, [0, .3, 1], true); },
      /** A wheel loader, parked with its bucket down. */
      loader(M, h) { const c = pick([[.86, .62, .08], [.85, .45, .08], [.75, .73, .68], [.2, .36, .25]], h), dk = [.1, .1, .11], g = M.drop(0, 0), R = .72;
        for (const x of [-1.35, 1.25]) for (const z of [-1.02, 1.02]) wheel(M, [x, g + R, z], [0, 1], R, .55, 10, c);
        M.box(-2.45, -.3, g + .75, g + 1.75, -.78, .78, c, K.paint, [0, .35, 1], true); M.box(-2.75, -2.45, g + .8, g + 1.5, -.85, .85, dk, K.paint, [0, .2, 1], true); M.box(-2.3, -1.2, g + 1.75, g + 2.02, -.6, .6, c, K.paint, [0, .35, 1]); roll(M, [-1.9, g + 2.02, .3], [-1.9, g + 2.6, .3], .05, .05, 6, dk, K.paint, [0, .2, 1]);
        M.box(-1.15, -.05, g + 1.75, g + 2.2, -.6, .6, c, K.paint, [0, .35, 1]); M.box(-1.1, -.1, g + 2.2, g + 3.05, -.56, .56, [.12, .16, .18], K.glass, [.1, 1, 1]); M.box(-1.18, -.02, g + 3.05, g + 3.14, -.64, .64, c, K.paint, [0, .35, 1], true); for (const x of [-1.13, -.07]) for (const z of [-.58, .58]) M.bar([x, g + 2.2, z], [x, g + 3.05, z], .07, dk, K.paint);
        M.box(-.3, 1.75, g + .7, g + 1.45, -.5, .5, c, K.paint, [0, .35, 1], true); for (const z of [-.62, .62]) { M.bar([.55, g + 1.5, z], [2.55, g + .55, z], .17, c, K.paint, [0, .35, 1]); roll(M, [.9, g + 1.5, z * .6], [2.2, g + .9, z * .6], .05, .05, 5, GALV, K.steel, [0, .9, 1]); }
        { const A = [[2.5, g + 1.15], [2.45, g + .3], [2.75, g + .04], [3.55, g + .02]], w = 1.35; for (let i = 1; i < A.length; i++) { const [xa, ya] = A[i - 1], [xb, yb] = A[i]; M.face([[xa, ya, -w], [xa, ya, w], [xb, yb, w], [xb, yb, -w]], c, K.paint, [0, .3, 1], [-(yb - ya), xb - xa, 0]); M.face([[xa + .03, ya + .03, -w], [xa + .03, ya + .03, w], [xb, yb + .03, w], [xb, yb + .03, -w]], [.32, .3, .28], K.steel, [0, .5, 1], [yb - ya, -(xb - xa) || 1, 0]); }
          for (const z of [-w, w]) M.face([[2.5, g + 1.15, z], [2.45, g + .3, z], [2.75, g + .04, z], [3.55, g + .02, z], [3.1, g + .75, z]], c, K.paint, [0, .3, 1], [0, 0, Math.sign(z)]); M.box(2.2, 2.5, g + .5, g + 1, -.75, .75, dk, K.paint); }
        M.box(-2.76, -2.74, g + 1.05, g + 1.2, -.7, -.45, [1, .2, .1], K.lamp, [.6, 0, 0]); M.box(-2.76, -2.74, g + 1.05, g + 1.2, .45, .7, [1, .2, .1], K.lamp, [.6, 0, 0]); M.turned(-.6, 0, [[.07, g + 3.14], [.07, g + 3.26], [.03, g + 3.3]], 6, [1, .6, .1], K.lamp, [1.4, 1.3, h]); },
      /** A salt dome: a shingled cone on a low wall, with its door. */
      dome(M, h) { const R = 8.5, c = pick([[.36, .3, .24], [.3, .34, .3], [.42, .42, .4]], h); M.turned(0, 0, [[R, M.drop(0, 0) - 1.2], [R, 1.6]], 20, CONC, K.concrete, [0, 0, 1], false); M.turned(0, 0, [[R + .35, 1.5], [R * .72, 5.4], [R * .4, 8.3], [.5, 10.4], [.5, 11]], 20, [c, tone(c, 1.06), tone(c, 1.12), [.5, .5, .48]], K.slate, [0, 0, 1]);
        M.box(-2.6, 2.6, 0, 5.4, R - 1.2, R + 1.3, CONC, K.concrete); M.box(-2.1, 2.1, 0, 4.6, R + 1.3, R + 1.33, [.05, .05, .055], K.paint); M.face([[-2.9, 5.4, R - 1.4], [2.9, 5.4, R - 1.4], [2.9, 5.75, R + 1.5], [-2.9, 5.75, R + 1.5]], tone(c, .8), K.slate, [0, 0, 1], [0, 1, .1]); },
      /** A site cabin, on its skids: a door, a window with its mesh, steps. */
      cabin(M, h) { const c = pick([[.2, .36, .3], [.76, .74, .68], [.2, .3, .45], [.72, .5, .12]], h), g = M.drop(0, 0), W = 3, D = 1.22; for (const z of [-.9, .9]) M.box(-W, W, g, g + .16, z - .08, z + .08, IRON, K.paint); M.box(-W, W, g + .16, g + 2.62, -D, D, c, K.corrugated, [0, 0, .6]); M.box(-W - .04, W + .04, g + 2.62, g + 2.72, -D - .04, D + .04, tone(c, .7), K.paint);
        M.box(-2.3, -1.45, g + .2, g + 2.25, D, D + .03, tone(c, .78), K.paint, [0, .4, 1]); M.box(-1.6, -1.52, g + 1.15, g + 1.25, D + .03, D + .08, GALV, K.steel); M.box(-.6, 1.9, g + 1.1, g + 2.05, D, D + .02, [.12, .16, .18], K.glass, [.3, 1, 1]); M.face([[-.6, g + 1.1, D + .04], [1.9, g + 1.1, D + .04], [1.9, g + 2.05, D + .04], [-.6, g + 2.05, D + .04]], GALV, K.mesh, [0, 0, 1], [0, 0, 1]);
        M.box(-2.4, -1.35, g, g + .18, D, D + .5, GALV, K.steel); M.sign('works', 2.45, g + 1.55, D + .02, .55, .55); },
      /** A cement silo on its legs, with its filling pipe and a ladder. */
      silo(M, h) { const R = 1.45, c = pick([[.82, .82, .8], [.6, .64, .66], [.78, .72, .58]], h), g = M.drop(0, 0); M.turned(0, 0, [[.25, g + 2.1], [R, g + 4.2], [R, g + 9.6], [.9, g + 10.2], [.25, g + 10.3]], 14, c, K.paint, [0, .3, 1]); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .785, x = Math.cos(a) * R * .96, z = Math.sin(a) * R * .96; M.bar([x, M.drop(x, z), z], [x, g + 5, z], .14, GALV, K.steel); if (i % 2 === 0) M.bar([x, g + 1.2, z], [Math.cos(a + TAU / 4) * R * .96, g + 3.6, Math.sin(a + TAU / 4) * R * .96], .07, GALV, K.steel); }
        tube(M, [[R + .12, g + .4, .3], [R + .12, g + 9.9, .3], [.5, g + 10.45, .2]], .06, 5, GALV); for (const z of [-.2, .2]) M.bar([-R - .1, g + 4.3, z], [-R - .1, g + 10.3, z], .035, GALV); for (let y = 4.6; y < 10.2; y += .5) M.bar([-R - .1, g + y, -.2], [-R - .1, g + y, .2], .025, GALV); M.box(-.4, .4, g + 10.3, g + 10.7, -.4, .4, tone(c, .8), K.paint); },
    };
    /* ---- the street and the yard: what cityworks.js and citywear.js drew, again (O: their older shapes, kept for some of the variants) */
    const O = old || {}, GREEN = [.17, .31, .13], FLOWER = [[.85, .25, .3], [.95, .75, .2], [.8, .45, .75], [.95, .93, .88], [.9, .45, .12]];
    const leafy = (M, x, z, y, r, hgt, c, n = 6) => M.turned(x, z, [[r * .62, y], [r, y + hgt * .42], [r * .68, y + hgt * .8], [r * .12, y + hgt]], n, [tone(c, .72), c, tone(c, 1.28)], K.paint, [0, 0, 1]);
    /** A flat ring on its edge (a bicycle's wheel), its axle along x. */
    const hoop = (M, c, r0, r1, n, col) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; M.face([[c[0], c[1] + Math.sin(a) * r0, c[2] + Math.cos(a) * r0], [c[0], c[1] + Math.sin(a) * r1, c[2] + Math.cos(a) * r1], [c[0], c[1] + Math.sin(b) * r1, c[2] + Math.cos(b) * r1], [c[0], c[1] + Math.sin(b) * r0, c[2] + Math.cos(b) * r0]], col, K.paint, [0, .1, 1], [1, 0, 0]); } };
    /** A bicycle, along z, leaning (lean: how far its saddle is over, m per m up). */
    const bicycle = (M, x, y, z, lean, c) => { const R = .33, Q = (dz, dy) => [x + lean * dy, y + dy, z + dz], r = Q(-.5, R), f = Q(.52, R), bb = Q(-.06, .28), st = Q(-.2, .86), hd = Q(.36, .84);
      for (const q of [r, f]) hoop(M, q, R - .07, R, 9, RUBBER); for (const [a, b] of [[bb, st], [st, hd], [bb, hd], [r, bb], [r, st], [hd, f]]) M.bar(a, b, .03, c, K.paint, [0, .6, 1]);
      M.bar([hd[0] - .24, hd[1] + .12, hd[2]], [hd[0] + .24, hd[1] + .12, hd[2]], .025, IRON, K.paint); M.bar(hd, [hd[0], hd[1] + .12, hd[2]], .025, IRON, K.paint); M.box(st[0] - .06, st[0] + .06, st[1], st[1] + .04, st[2] - .14, st[2] + .1, BLACK, K.paint); };
    // Yard props use the same local axes and seed intervals as citywear.
    // Bake texture coordinates before CityWorks separates the loose bodies.
    const enamel = K.enamel, canvas = K.canvas, rubber = K.rubber;
    function finishYard(M, start, g, h) {
      const o = M.point([0, g, 0]), a = M.point([1, g, 0]), cs = a[0] - o[0], sn = a[2] - o[2];
      for (let i = start; i < M.V.length; i += STRIDE) {
        const v = M.V, k = v[i + 9] - 10;
        if (k !== enamel && k !== canvas && k !== rubber) continue;
        const dx = v[i] - o[0], dz = v[i + 2] - o[2], x = cs * dx + sn * dz, z = cs * dz - sn * dx;
        // An oblique projection gives all three principal faces texture area.
        v[i + 10] = x + (k === canvas ? .57 : .71) * z;
        v[i + 11] = v[i + 1] - o[1] + (k === canvas ? -1 : .46) * z;
        v[i + 12] = h;
      }
    }
    // Rectangular pressing with clipped corners and a bevel at the top.
    function shell(M, g, w, d, height, bevel, col, z = 0) {
      const ring = (y, inset) => {
        const a = w / 2 - inset, b = d / 2 - inset, r = bevel;
        return [[-a+r,b],[a-r,b],[a,b-r],[a,-b+r],[a-r,-b],[-a+r,-b],[-a,-b+r],[-a,b-r]].map(([x,t]) => [x,y,t+z]);
      };
      const A = ring(g,0), B = ring(g+height-bevel*.5,0), C = ring(g+height,bevel*.5);
      for (let i=0; i<8; i++) {
        const j=(i+1)%8;
        M.face([A[i],A[j],B[j],B[i]],col,enamel);
        M.face([B[i],B[j],C[j],C[i]],tone(col,1.04),enamel);
      }
      M.face(C,col,enamel); M.face(A,tone(col,.55),enamel,undefined,[0,-1,0]);
    }
    function deckChair(M,g,c,long) {
      const front = long ? .82 : .22, seat = g+(long ? .31:.43), back = -.21, top = long ? -.69 : -.34;
      const rail = (x,y,z) => [x,seat+y,z];
      for (const s of [-1,1]) {
        const x = s*.242;
        tube(M,[rail(x,.46,top),rail(x,0,back),rail(x,0,front)],.016,6,GALV);
        const foot = long ? .68 : .22;
        for (const sign of [-1,1]) {
          const z = sign<0 ? -.22 : foot;
          const end = long ? z : -z;
          const y = long && sign>0 ? .075 : .016;
          M.bar([x,g+y,z],rail(x,0,end),.026,GALV);
          if (!long && sign>0) roll(M,[x,g+.223,0],[x+s*.024,g+.223,0],.021,.021,6,IRON);
          if (long && sign>0) wheel(M,[x,g+y,z],[1,0],y,.04,8,GALV);
          else M.box(x-.021,x+.021,g,g+.038,z-.026,z+.026,RUBBER,rubber,undefined,true);
        }
        M.bar(rail(x,0,.14),rail(x,.18,.15),.024,GALV);
        obox(M,rail(x,.18,long ? -.112 : -.034),0,.057,.038,long ? .582 : .44,c,enamel);
        roll(M,rail(x-s*.018,0,back),rail(x+s*.025,0,back),.032,.032,7,IRON);
      }
      for(const [y,z] of [[.46,top],[0,front],[0,back]]) M.bar(rail(-.24,y,z),rail(.24,y,z),.025,GALV);
      // Striped webbing follows a shallow sag between the frame rails.
      for(let i=0;i<9;i++){
        const a=(i-4.5)*.052,b=a+.052;
        const point=(x,y,z)=>rail(x,y-.022*(1-x*x/.055),z);
        const col=i%3===1 ? [.9,.855,.71] : i%3===2 ? tone(c,.78) : c;
        for(const [y,z] of [[.46,top],[0,front]]) {
          const q=[point(a,0,back),point(b,0,back),point(b,y,z),point(a,y,z)];
          M.face(q,col,canvas,undefined,[0,1,1]); M.face(q,tone(col,.75),canvas,undefined,[0,-1,-1]);
        }
      }
    }
    function mower(M,g,h) {
      const red=pick([[.74,.105,.06],[.13,.38,.24],[.93,.49,.06]],hash(h,7));
      shell(M,g+.074,.53,.69,.112,.055,red);
      M.turned(0,0,[[.248,g+.18],[.221,g+.218],[.14,g+.224]],12,red,enamel);
      for(const s of [-1,1]) {
        for(const z of [-.245,.25]) {
          const r=z<0 ? .112:.087;
          wheel(M,[s*.282,g+r,z],[1,0],r,.055,10,[.72,.71,.62]);
          roll(M,[s*.31,g+r,z],[s*.319,g+r,z],r*.26,r*.23,6,IRON);
        }
        tube(M,[[s*.21,g+.15,-.27],[s*.22,g+.49,-.57],[s*.206,g+.95,-.92]],.014,5,GALV);
        M.bar([s*.21,g+.15,-.16],[s*.22,g+.31,-.41],.022,IRON);
      }
      roll(M,[-.23,g+.95,-.92],[.23,g+.95,-.92],.023,.023,7,RUBBER,rubber);
      tube(M,[[-.18,g+.95,-.91],[-.18,g+.985,-.87],[.18,g+.985,-.87],[.18,g+.95,-.91]],.007,4,red,enamel);
      tube(M,[[.17,g+.31,0],[.22,g+.45,-.54],[.2,g+.92,-.91]],.005,4,BLACK,rubber);
      shell(M,g+.22,.29,.32,.15,.032,[.085,.09,.102]);
      M.turned(0,0,[[.132,g+.365],[.121,g+.405],[.1,g+.42]],12,BLACK,rubber);
      M.turned(0,0,[[.058,g+.419],[.058,g+.426]],10,red,enamel);
      for(let j=0;j<8;j++){
        const a=j*TAU/8;
        obox(M,[.081*Math.cos(a),g+.421,.081*Math.sin(a)],a,.032,.005,.014,GALV,K.steel,undefined,0,false);
      }
      for(let j=0;j<4;j++) M.box(-.103,.103,g+.246+j*.028,g+.257+j*.028,.16,.17,IRON,K.steel);
      M.turned(-.11,-.12,[[.036,g+.36],[.036,g+.394]],8,red,enamel);
      M.box(-.082,.082,g+.112,g+.147,.345,.35,[.96,.7,.18],enamel);
      for(const x of [-.059,.059]) M.box(x-.009,x+.009,g+.119,g+.14,.35,.354,BLACK,rubber);
    }
    function appliance(M,h) {
      const start=M.V.length, t=Math.floor(h*4), prone=t===2, fridge=t===1||prone, g=M.drop(0,0);
      const c=pick([[.83,.823,.76],[.73,.78,.76],[.84,.78,.62]],hash(h,6)), trim=[.31,.33,.35], screen=[.064,.09,.105];
      // Local coordinates keep the smoked pane and its seal centred when tossed.
      const pane=(cy,z,w,height,round)=>{
        const uv=round ? Array.from({length:20},(_,i)=>[Math.cos(i*TAU/20),Math.sin(i*TAU/20)]) : [[-1,-1],[1,-1],[1,1],[-1,1]];
        M.face(uv.map(([u,v])=>[u*w,g+cy+v*height,z]),screen,K.smoked,[0,0,round?1:0],[0,0,1],uv);
      };
      const box=(x,y,z,w,a,b,col,k=enamel)=>M.box(x-w/2,x+w/2,g+y-a/2,g+y+a/2,z-b/2,z+b/2,col,k,undefined,true);
      const knob=(x,y,z,r)=>roll(M,[x,g+y,z],[x,g+y,z+.026],r,r*.89,9,trim,K.steel);
      const pull=(y,z,w)=>{
        for(const s of [-1,1]) box(w*s,y,z,.021,.024,.065,trim,K.steel);
        roll(M,[-w-.018,g+y,z+.03],[w+.018,g+y,z+.03],.016,.016,7,GALV,K.steel);
      };
      box(0,.042,-.014,fridge ? .635 : .55,.084,.55,IRON,rubber);
      if(fridge){
        shell(M,g+.063,.68,.56,1.617,.022,c,-.04);
        box(0,.87,.249,.654,1.586,.025,BLACK,rubber);
        for(const [y,ht,lo,hi] of [[.596,1.045,.58,1.035],[1.407,.538,1.21,1.555]]){
          shell(M,g+y-ht/2,.675,.068,ht,.014,c,.294);
          for(const yy of [lo,hi]) box(.262,yy,.353,.036,.035,.058,trim,K.steel);
          roll(M,[.262,g+lo-.025,.38],[.262,g+hi+.025,.38],.019,.019,7,GALV,K.steel);
        }
        box(-.214,1.59,.331,.126,.033,.009,trim,K.steel);
        for(let j=0;j<4;j++) box(0,.016+j*.013,.27,.58,.005,.014,trim,K.steel);
        // Rotate the assembled refrigerator around its local X axis.
        if(prone){
          const o=M.point([0,g,0]), a=M.point([1,g,0]), cs=a[0]-o[0], sn=a[2]-o[2], v=M.V;
          for(let i=start;i<v.length;i+=STRIDE) for(const j of [0,3]){
            const p=i+j, x=v[p]-(j?0:o[0]), y=v[p+1]-(j?0:o[1]), z=v[p+2]-(j?0:o[2]);
            const dz=(j?0:.84)-y-(cs*z-sn*x);
            v[p]-=sn*dz; v[p+1]=(j?0:o[1]+.32)+cs*z-sn*x; v[p+2]+=cs*dz;
          }
        }
      } else if(t===0){
        shell(M,g+.07,.6,.59,.8,.017,c);
        box(0,.865,0,.612,.03,.604,tone(c,1.05));
        box(0,.78,.3,.586,.127,.016,tone(c,.88));
        box(-.174,.783,.313,.204,.095,.02,c);
        box(-.174,.805,.325,.15,.022,.006,IRON,rubber);
        knob(0,.78,.312,.047);
        box(0,.805,.34,.006,.025,.004,WHITE);
        box(.172,.797,.313,.162,.053,.014,screen,K.glass);
        for(let i=0;i<4;i++) box(.108+i*.043,.745,.315,.027,.012,.017,trim,K.steel);
        // Concentric stepped bezel, dark seal, smoked glass and latch.
        for(const [z,r,col,k] of [[.294,.235,trim,rubber],[.307,.223,GALV,K.steel],[.33,.193,BLACK,rubber],[.342,.168,BLACK,rubber]])
          roll(M,[0,g+.415,z],[0,g+.415,z+.025],r,r-.005,18,col,k,undefined,2);
        pane(.415,.368,.16,.16,true);
        box(.197,.415,.362,.034,.119,.04,c);
        box(.194,.142,.299,.121,.086,.009,tone(c,.77));
        for(let j=0;j<3;j++) box(0,.112+j*.018,.302,.32,.006,.016,IRON,rubber);
      } else {
        shell(M,g+.068,.6,.59,.821,.021,c);
        box(0,.963,-.263,.6,.19,.072,c);
        box(0,.973,-.222,.167,.066,.014,screen,K.glass);
        for(const x of [-.23,-.14,.14,.23]) knob(x,.96,-.23,.031);
        for(const x of [-.14,.14]) for(const z of [-.12,.14]){
          const r=x*z>0 ? .108 : .086;
          M.turned(x,z,[[r,g+.888],[r*.88,g+.904],[r*.63,g+.906]],10,[GALV,IRON],K.steel);
          M.turned(x,z,[[r*.57,g+.905],[r*.57,g+.915]],9,BLACK,K.paint);
        }
        box(0,.465,.302,.568,.58,.025,BLACK,rubber);
        box(0,.46,.32,.49,.412,.016,trim,K.steel);
        pane(.46,.329,.235,.196,false);
        box(0,.117,.306,.566,.092,.027,c);
        pull(.736,.344,.24);
      }
      finishYard(M,start,g,h);
    }
    function grill(M,g,c) {
      const lid=hash(c[1],8)<.5 ? [.09,.13,.155] : [.46,.073,.044];
      M.turned(0,0,[[.08,g+.565],[.205,g+.627],[.28,g+.73],[.295,g+.81],[.297,g+.83],[.267,g+.925],[.18,g+.992],[.065,g+1.018]],14,
        [BLACK,BLACK,IRON,GALV,lid,lid,lid],enamel);
      tube(M,[[-.08,g+1,0],[-.08,g+1.077,0],[.08,g+1.077,0],[.08,g+1,0]],.014,6,BLACK,rubber);
      M.turned(.15,0,[[.045,g+.98],[.045,g+1.011]],8,GALV,K.steel);
      for(const x of [-.225,.225]){
        wheel(M,[x,g+.082,-.185],[1,0],.082,.042,9,GALV);
        M.bar([x,g+.082,-.185],[x*.62,g+.65,-.113],.029,GALV);
        M.bar([x,g+.082,-.185],[0,g+.082,.255],.016,GALV);
      }
      M.bar([-.23,g+.082,-.185],[.23,g+.082,-.185],.021,GALV);
      M.bar([0,g,.27],[0,g+.65,.17],.031,GALV);
      M.turned(0,0,[[.117,g+.463],[.125,g+.48],[.046,g+.487],[.046,g+.57]],9,GALV,K.steel);
    }
    function patio(M,g,c) {
      M.turned(0,0,[[.26,g],[.23,g+.064],[.055,g+.092],[.045,g+.16]],10,IRON,K.steel);
      roll(M,[0,g,0],[0,g+2.23,0],.021,.018,7,GALV,K.steel);
      M.turned(0,0,[[.5,g+.69],[.52,g+.72],[.505,g+.745]],16,WHITE,enamel);
      for(let j=0;j<4;j++){
        const a=j*TAU/4, p=(r,y)=>[r*Math.cos(a),g+y,r*Math.sin(a)];
        M.bar(p(.41,0),p(.28,.705),.034,GALV);
        M.bar(p(.38,.18),p(.01,.4),.022,GALV);
      }
      // Twelve stitched gores, alternating valance and visible spoke ends.
      const at=(i,r,y)=>[r*Math.cos(i*TAU/12),g+y,r*Math.sin(i*TAU/12)];
      for(let i=0;i<12;i++){
        const col=i%2 ? [.93,.876,.71] : c, a=at(i,1.17,1.86), b=at(i+1,1.17,1.86);
        M.face([a,b,at(i,.0,2.22)],col,canvas,undefined,[0,1,0]);
        M.face([a,b,at(i+1,1.17,1.74),at(i,1.17,1.74)],tone(col,.9),canvas,undefined,[Math.cos((i+.5)*TAU/12),0,Math.sin((i+.5)*TAU/12)]);
        M.bar(at(i,0,2.19),a,.014,GALV);
        if(i%2===0) M.bar(at(i,0,1.69),at(i,.6,2.01),.014,GALV);
      }
      M.turned(0,0,[[.052,g+2.208],[.038,g+2.26]],7,WHITE,enamel);
    }
    function pool(M,g,c) {
      const blue=[.105,.58,.69];
      for(let i=0;i<3;i++){
        const y=g+i*.086;
        M.turned(0,0,[[.799,y],[.864,y+.024],[.862,y+.066],[.802,y+.086],[.758,y+.078],[.752,Math.max(g,y-.011)]],16,i===1 ? WHITE : blue,enamel,undefined,false);
      }
      M.turned(0,0,[[.759,g+.155],[.758,g+.159]],20,[.26,.61,.71],K.water,[0,.8,1]);
      roll(M,[0,g+.119,.86],[0,g+.119,.886],.028,.024,7,c,enamel);
    }
    function garden(M,g,c) {
      const blade=[[-.103,.28],[.103,.28],[.095,.092],[0,0],[-.095,.092]].map(([x,y])=>[x,g+y,-y*.15]);
      M.face(blade,GALV,K.steel,undefined,[0,0,1]);
      tube(M,[[0,g+.15,-.02],[0,g+.35,-.05]],.028,6,IRON);
      roll(M,[0,g+.31,-.045],[0,g+1.17,-.19],.019,.018,6,WOOD,K.wood);
      tube(M,[[0,g+1.14,-.19],[-.07,g+1.26,-.21],[.07,g+1.26,-.21],[0,g+1.14,-.19]],.016,5,c,enamel);
      roll(M,[.4,g+.1,.1],[.42,g+1.4,-.2],.016,.016,6,WOOD,K.wood);
      M.bar([.22,g+.1,.1],[.58,g+.1,.1],.027,IRON);
      for(let i=0;i<10;i++) M.bar([.23+i*.038,g+.1,.1],[.23+i*.038,g,.14],.011,IRON);
      M.turned(-.42,.1,[[.113,g],[.15,g+.268],[.157,g+.28],[.14,g+.284],[.11,g+.025]],10,[c,c,c,tone(c,.56)],enamel,false);
      M.turned(-.42,.1,[[.11,g+.02],[.11,g+.025]],10,tone(c,.43),enamel);
      tube(M,[[-.57,g+.238,.1],[-.54,g+.407,.1],[-.42,g+.464,.1],[-.3,g+.407,.1],[-.27,g+.238,.1]],.006,4,GALV);
      const coil=Array.from({length:27},(_,i)=>[.21*Math.cos(i*TAU/12),g+.015+i*.0025,.41+.164*Math.sin(i*TAU/12)]);
      tube(M,coil,.013,4,[.115,.33,.2],rubber);
    }
    /** A chair at (x, z) on ground g, looking the way (fx, fz). */
    const chair = (M, x, z, g, fx, fz, c, skin = K.paint) => { const yaw = Math.atan2(-fx, fz), s = .18; obox(M, [x, g + .45, z], yaw, .4, .03, .4, c, skin, [0, .4, 1]); obox(M, [x - fx * .2, g + .68, z - fz * .2], yaw, .38, .34, .025, c, skin, [0, .4, 1], -.12);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = x + (-fz) * a * s * -1 + fx * b * s, pz = z + fx * a * s * -1 * -1 + fz * b * s; M.bar([px + fx * b * .03, g, pz + fz * b * .03], [px, b < 0 ? g + .84 : g + .45, pz], .022, c === WHITE ? WHITE : tone(c, .8), skin); } };
    Object.assign(P, {
      /* a bench: slats on cast ends (as it was), a slab of timber on two concrete blocks, or steel mesh on a tube frame */
      bench(M, h) { const t = hash(h, 21); if (t < .5 && O.bench) return O.bench(M, h);
        if (t < .78) { const w = .95; for (const x of [-.62, .62]) { M.box(x - .09, x + .09, 0, .4, -.24, .24, CONC, K.concrete); M.box(x - .12, x + .12, 0, .05, -.27, .27, tone(CONC, .9), K.concrete); } for (let i = 0; i < 4; i++) M.box(-w, w, .4, .47, -.25 + i * .128, -.135 + i * .128, tone(WOOD, .9 + .2 * hash(h, i)), K.wood); for (const x of [-.3, .3]) M.box(x - .02, x + .02, .47, .52, -.26, .26, GALV, K.steel, [0, .7, 1]); return; }
        const w = .9, c = pick([[.12, .24, .2], [.2, .22, .24], [.5, .1, .09]], hash(h, 22)), S = [[-.26, .44, .0], [.22, .44, 0]];
        for (const x of [-w, w]) { tube(M, [[x, 0, .22], [x, .44, .22], [x, .44, -.2], [x, .9, -.3]], .022, 5, c, K.paint, [0, .6, 1]); roll(M, [x, 0, -.24], [x, .44, -.2], .022, .022, 5, c, K.paint, [0, .6, 1], 0); roll(M, [x, .66, -.25], [x, .66, .22], .02, .02, 5, c, K.paint, [0, .6, 1]); roll(M, [x, .44, .2], [x, .66, .2], .02, .02, 5, c, K.paint, [0, .6, 1], 0); }
        M.box(-w, w, .43, .45, -.2, .22, c, K.mesh, [0, 0, 1], true); obox(M, [0, .68, -.255], 0, 2 * w, .42, .012, c, K.mesh, [0, 0, 1], -.22); for (const [y, z] of [[.44, .22], [.44, -.2], [.9, -.3]]) roll(M, [-w, y, z], [w, y, z], .018, .018, 5, c, K.paint, [0, .6, 1], 0); },
      /* a litter bin: slatted and round under a hood, square with a hooded top, or a wire basket with its bag */
      bin(M, h) { const c = pick(BINS || [[.13, .24, .2]], h), t = hash(h, 21);
        if (t < .45) { M.turned(0, 0, [[.25, 0], [.25, .05], [.27, .06], [.3, .8], [.31, .86]], 10, [IRON, IRON, c, IRON], K.paint, [0, .45, 1], false); M.turned(0, 0, [[.31, .86], [.26, .98], [.1, 1.03]], 10, IRON, K.paint, [0, .6, 1]); for (let i = 0; i < 10; i++) { const a = (i + .5) / 10 * TAU, x = Math.cos(a), z = Math.sin(a); M.bar([x * .278, .1, z * .278], [x * .305, .76, z * .305], .03, tone(c, .62), K.paint, [0, .3, 1]); } }
        else if (t < .8) { M.box(-.26, .26, 0, .05, -.24, .24, IRON, K.paint); M.box(-.27, .27, .05, .82, -.25, .25, c, K.paint, [0, .45, 1]); M.box(-.29, .29, .82, .86, -.27, .27, IRON, K.paint, [0, .5, 1]); for (const s of [-1, 1]) M.box(s > 0 ? .2 : -.27, s > 0 ? .27 : -.2, .86, 1.08, -.25, .25, c, K.paint, [0, .45, 1]); M.box(-.27, .27, .86, 1.08, -.25, -.2, c, K.paint, [0, .45, 1]); M.box(-.3, .3, 1.08, 1.13, -.28, .28, IRON, K.paint, [0, .5, 1], true); M.box(-.2, .2, .86, .87, -.2, .25, [.02, .02, .02], K.paint); M.box(-.15, .15, .3, .62, .25, .256, tone(c, 1.5), K.paint, [0, .45, 1]); }
        else { M.turned(0, 0, [[.2, .03], [.27, .82]], 12, GALV, K.mesh, [0, 0, 1], false); M.turned(0, 0, [[.275, .8], [.285, .84], [.265, .86]], 12, GALV, K.steel, [0, .7, 1], false); M.turned(0, 0, [[.19, .02], [.19, .04]], 8, IRON, K.paint); M.turned(0, 0, [[.19, .05], [.255, .8], [.3, .86], [.27, .78]], 8, [.04, .04, .045], K.paint, [0, .5, 1], false); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .5; M.bar([Math.cos(a) * .21, 0, Math.sin(a) * .21], [Math.cos(a) * .2, .1, Math.sin(a) * .2], .025, GALV); } } },
      recycle(M, h) { const C = [[.12, .32, .52], [.16, .4, .22], [.72, .58, .1]]; M.box(-.56, .56, 0, .06, -.26, .26, IRON, K.paint); C.forEach((c, i) => { const x = -.37 + i * .37; M.box(x - .175, x + .175, .06, .98, -.27, .27, c, K.paint, [0, .5, 1]); M.face([[x - .175, .98, .27], [x + .175, .98, .27], [x + .175, 1.16, -.05], [x - .175, 1.16, -.05]], tone(c, .8), K.paint, [0, .5, 1], [0, 1, .5]); M.box(x - .175, x + .175, .98, 1.16, -.27, -.05, tone(c, .8), K.paint, [0, .5, 1]); M.box(x - .11, x + .11, .8, .9, .27, .276, [.02, .02, .02], K.paint); if (i === 0) M.sign('recycle', x, .46, .278, .26, .26); }); },
      /* a planter: concrete with shrubs and flowers, a timber tub with a clipped tree, or a wide bowl of grasses */
      planter(M, h) { const t = hash(h, 21), f = pick(FLOWER, h);
        if (t < .45) { M.box(-.75, .75, 0, .5, -.36, .36, CONC, K.concrete); M.box(-.8, .8, .5, .58, -.41, .41, tone(CONC, 1.07), K.concrete); M.box(-.68, .68, .55, .585, -.3, .3, [.16, .11, .08], K.gravel); for (let i = 0; i < 3; i++) leafy(M, -.48 + i * .48, (hash(h, i) - .5) * .16, .57, .22 + .07 * hash(h, i, 2), .34 + .3 * hash(h, i, 3), tone(GREEN, .8 + .5 * hash(h, i, 4))); for (let i = 0; i < 6; i++) { const x = -.6 + i * .24, z = (i % 2 ? .22 : -.2) + (hash(h, i, 7) - .5) * .08, y = .6; M.turned(x, z, [[.03, y], [.075, y + .1], [.01, y + .15]], 5, [tone(GREEN, 1.2), f], K.paint); } }
        else if (t < .75) { const w = .42, wood = tone(WOOD, .8 + .3 * hash(h, 22)); for (let i = 0; i < 4; i++) M.box(-w, w, .04 + i * .14, .17 + i * .14, -w, w, tone(wood, .9 + .2 * hash(h, i)), K.wood); for (const x of [-w, w]) for (const z of [-w, w]) M.box(x - .04, x + .04, 0, .64, z - .04, z + .04, tone(wood, .7), K.wood); M.box(-w + .03, w - .03, .56, .575, -w + .03, w - .03, [.16, .11, .08], K.gravel); roll(M, [0, .57, 0], [0, 1.35, 0], .035, .028, 5, [.3, .22, .15], K.wood, [0, 0, 1], 0); M.turned(0, 0, [[.2, 1.25], [.42, 1.5], [.42, 1.85], [.2, 2.1]], 7, [tone(GREEN, .7), GREEN, tone(GREEN, 1.25)], K.paint, [0, 0, 1]); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + h; M.turned(Math.cos(a) * .27, Math.sin(a) * .27, [[.03, .575], [.08, .66], [.01, .7]], 5, [tone(GREEN, 1.2), f], K.paint); } }
        else { M.turned(0, 0, [[.26, 0], [.3, .06], [.46, .46], [.5, .5], [.5, .56]], 12, CONC, K.concrete, [0, 0, 1], false); M.turned(0, 0, [[.5, .56], [.44, .56], [.42, .52], [.01, .52]], 12, [CONC, tone(CONC, .8), [.16, .11, .08]], K.gravel, [0, 0, 1], false); const gc = [[.42, .46, .2], [.3, .42, .18], [.55, .5, .28]]; for (let i = 0; i < 7; i++) { const a = hash(h, i, 3) * TAU, d = .28 * Math.sqrt(hash(h, i, 4)), x = Math.cos(a) * d, z = Math.sin(a) * d, b = hash(h, i, 5) * TAU, l = .28 + .3 * hash(h, i, 6), c = pick(gc, hash(h, i, 7)); for (const e of [0, 1.6]) M.face([[x - Math.cos(b + e) * .05, .52, z - Math.sin(b + e) * .05], [x + Math.cos(b + e) * .05, .52, z + Math.sin(b + e) * .05], [x + Math.cos(b + e) * .19, .52 + l, z + Math.sin(b + e) * .19], [x + Math.cos(b + e) * .04, .52 + l * 1.15, z + Math.sin(b + e) * .04], [x - Math.cos(b + e) * .19, .52 + l, z - Math.sin(b + e) * .19]], c, K.paint, [0, 0, 1], [0, 1, 0]); } } },
      /* bollards: cast iron with a band, stainless steel, concrete balls, or striped ones that lift out */
      bollards(M, h) { const t = Math.floor(hash(h, 21) * 4);
        for (const x of [-1.5, 0, 1.5]) { if (t === 0) { M.turned(x, 0, [[.1, 0], [.085, .06], [.085, .82], [.1, .86], [.095, .9], [.03, .97]], 6, IRON, K.paint, [0, .6, 1]); M.turned(x, 0, [[.088, .66], [.088, .74]], 6, [.85, .83, .76], K.paint, [0, .6, 1], false); }
          else if (t === 1) { M.turned(x, 0, [[.057, 0], [.057, .98], [.045, 1]], 6, [.66, .67, .68], K.steel, [0, .9, 1]); M.turned(x, 0, [[.09, 0], [.09, .012]], 6, [.5, .5, .5], K.steel); }
          else if (t === 2) { M.turned(x, 0, [[.2, 0], [.24, .06], [.3, .24], [.27, .42], [.16, .54], [.02, .58]], 7, tone(CONC, 1.05), K.concrete, [0, 0, 1]); }
          else { M.turned(x, 0, [[.07, 0], [.07, .3], [.07, .5], [.07, .7], [.07, .9], [.05, .93]], 6, [[.9, .7, .08], BLACK, [.9, .7, .08], BLACK, IRON], K.paint, [0, .5, 1]); M.turned(x, 0, [[.1, 0], [.1, .03]], 6, GALV, K.steel); } } },
      /* a bike rack: three hoops of tube, and whoever has left a bicycle at them */
      bikes(M, h) { for (const x of [-.8, 0, .8]) tube(M, [[x, 0, -.34], [x, .72, -.34], [x, .82, -.24], [x, .82, .24], [x, .72, .34], [x, 0, .34]], .025, 5, GALV); for (let i = 0; i < 3; i++) if (hash(h, i, 21) < .36) bicycle(M, -.8 + i * .8 + (hash(h, i, 22) < .5 ? .09 : -.09), 0, (hash(h, i, 23) - .5) * .2, hash(h, i, 22) < .5 ? -.07 : .07, pick([[.6, .1, .1], [.1, .3, .55], [.1, .1, .11], [.2, .45, .3], [.8, .8, .78], [.85, .6, .1]], hash(h, i, 24))); },
      news(M, h) { for (let i = 0; i < 3; i++) { if (hash(h, i, 3) < .25) continue; const x = -.5 + i * .5, c = pick([[.62, .1, .1], [.1, .25, .5], [.85, .6, .12], [.15, .4, .28]], hash(h, i)); M.box(x - .16, x + .16, 0, .025, -.16, .16, IRON, K.paint); M.box(x - .045, x + .045, .025, .32, -.045, .045, IRON, K.paint);
          if (hash(h, i, 4) < .6) { M.box(x - .2, x + .2, .32, 1.02, -.2, .2, c, K.paint, [0, .6, 1]); M.box(x - .21, x + .21, 1.02, 1.06, -.21, .22, tone(c, .7), K.paint, [0, .6, 1]); M.box(x - .15, x + .15, .56, .96, .2, .206, [.1, .13, .15], K.glass, [.2, 1, 1]); M.box(x - .13, x + .13, .5, .53, .2, .24, GALV, K.steel, [0, .8, 1]); M.box(x + .09, x + .17, .36, .46, .2, .215, tone(c, .5), K.paint); }
          else { M.box(x - .2, x + .2, .32, .86, -.2, .2, c, K.paint, [0, .5, 1]); M.face([[x - .2, .86, .2], [x + .2, .86, .2], [x + .2, 1.1, -.2], [x - .2, 1.1, -.2]], [.12, .15, .17], K.glass, [.2, 1, 1], [0, 1, .5]); for (const s of [-1, 1]) M.face([[x + s * .2, .86, .2], [x + s * .2, .86, -.2], [x + s * .2, 1.1, -.2]], c, K.paint, [0, .5, 1], [s, 0, 0]); M.box(x - .2, x + .2, .86, 1.1, -.205, -.2, c, K.paint, [0, .5, 1]); } } },
      /* a mail box, with its rounded top and its flap; a pillar box for some */
      mail(M, h) { const c = pick([[.6, .06, .08], [.6, .06, .08], [.1, .2, .5], [.12, .3, .2]], hash(h, 21));
        if (hash(h, 22) < .3) { M.turned(0, 0, [[.25, 0], [.25, .1], [.22, .12], [.22, 1.1], [.26, 1.14], [.26, 1.2], [.06, 1.34]], 8, [BLACK, BLACK, c, c, c, c], K.paint, [0, .7, 1]); M.box(-.12, .12, .95, 1, .2, .235, [.03, .03, .03], K.paint); M.box(-.1, .1, .55, .8, .21, .228, WHITE, K.paint); return; }
        M.box(-.28, .28, .14, 1.02, -.24, .24, c, K.paint, [0, .7, 1]); roll(M, [-.28, 1.02, 0], [.28, 1.02, 0], .24, .24, 8, c, K.paint, [0, .7, 1]); M.box(-.21, .21, .98, 1.04, .2, .27, tone(c, .6), K.paint, [0, .7, 1]); M.box(-.22, .22, .45, .8, .24, .245, WHITE, K.paint); for (const x of [-.22, .22]) M.box(x - .03, x + .03, 0, .14, -.2, .2, IRON, K.paint); },
      hydrant(M, h) { const c = h < .6 ? [.66, .09, .07] : [.85, .62, .1], t = h < .6 ? [.85, .85, .8] : [.16, .3, .5]; M.turned(0, 0, [[.17, 0], [.17, .04], [.11, .06], [.1, .5], [.15, .53]], 7, c, K.paint, [0, .6, 1], false); M.turned(0, 0, [[.15, .53], [.15, .57], [.1, .68], [.035, .71], [.035, .77]], 7, [c, t, t, t], K.paint, [0, .6, 1]);
        for (const s of [-1, 1]) { roll(M, [s * .09, .4, 0], [s * .2, .4, 0], .055, .055, 5, c, K.paint, [0, .6, 1], 0); roll(M, [s * .2, .4, 0], [s * .225, .4, 0], .065, .065, 5, t, K.paint, [0, .6, 1], 2); } roll(M, [0, .36, .08], [0, .36, .19], .075, .075, 6, c, K.paint, [0, .6, 1], 0); roll(M, [0, .36, .19], [0, .36, .22], .085, .085, 6, t, K.paint, [0, .6, 1], 2); },
      /* wheelie bins: tapered, lidded, on their axle, the lid of one left up */
      wheelies(M, h) { [[.12, .28, .18], [.1, .22, .4], [.14, .15, .16]].forEach((c, i) => { if (hash(h, i) < .3) return; const x = -.7 + i * .7, a = .2, b = .27, y0 = .06, y1 = .95, T = [[x - b, y1, -.33], [x + b, y1, -.33], [x + b, y1, .3], [x - b, y1, .3]], B = [[x - a, y0, -.25], [x + a, y0, -.25], [x + a, y0, .2], [x - a, y0, .2]], N = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
          for (let k = 0; k < 4; k++) M.face([B[k], B[(k + 1) % 4], T[(k + 1) % 4], T[k]], c, K.paint, [0, .35, 1], N[k]); const lid = tone(i === 1 && hash(h, 5) < .5 ? [.75, .6, .1] : c, .8);
          if (hash(h, i, 6) < .12) { obox(M, [x, y1 + .32, -.42], 0, .6, .68, .03, lid, K.paint, [0, .35, 1], .25); M.face(T, [.03, .03, .03], K.paint, [0, .1, 1], [0, 1, 0]); } else M.box(x - .3, x + .3, y1, y1 + .06, -.36, .34, lid, K.paint, [0, .35, 1]);
          roll(M, [x - .26, .1, -.22], [x + .26, .1, -.22], .1, .1, 5, [.05, .05, .05], K.paint, [0, .1, 1]); }); },
      pipestack(M, h) { const big = h > .66, c = big ? tone(CONC, .95) : h < .33 ? [.16, .42, .3] : [.72, .4, .2], r = big ? .3 : .18, sk = big ? K.concrete : K.paint, L = big ? 1.25 : 1.6, row = big ? [[-.31, r], [.31, r], [0, r * 2.72]] : [[-.42, r], [0, r], [.42, r], [-.21, r * 2.72], [.21, r * 2.72]];
        for (const [z, y] of row) { roll(M, [-L, y + .03, z], [L, y + .03, z], r, r, 8, c, sk, [0, .4, 1], 0); for (const s of [-1, 1]) { M.face(Array.from({ length: 8 }, (_, i) => [s * L, y + .03 + Math.sin(i / 8 * TAU) * r, z + Math.cos(i / 8 * TAU) * r]), tone(c, .8), sk, [0, .3, 1], [s, 0, 0]); M.face(Array.from({ length: 8 }, (_, i) => [s * (L + .003), y + .03 + Math.sin(i / 8 * TAU) * r * .82, z + Math.cos(i / 8 * TAU) * r * .82]), [.03, .03, .03], K.paint, [0, 0, 1], [s, 0, 0]); } }
        for (const x of [-L * .7, L * .7]) { M.box(x - .06, x + .06, 0, .03, -.72, .72, WOOD, K.wood); for (const s of [-1, 1]) M.face([[x - .05, .03, s * (row[0][0] * -1 * (big ? 1 : 1) + (big ? .28 : .16))], [x + .05, .03, s * (Math.abs(row[0][0]) + (big ? .28 : .16))], [x + .05, .16, s * (Math.abs(row[0][0]) + (big ? .28 : .16))], [x - .05, .16, s * (Math.abs(row[0][0]) + (big ? .28 : .16))]].map((p, k) => (k === 0 ? [x - .05, .03, s * (Math.abs(row[0][0]) + (big ? .28 : .16) + .12)] : k === 1 ? [x + .05, .03, s * (Math.abs(row[0][0]) + (big ? .28 : .16) + .12)] : p)), WOOD, K.wood, [0, 0, 1], [0, .5, s]); } },

      appliance,
      // The older loose items use the same local material coordinates as salvage.
      tires(M,h) {
        const start=M.V.length;
        old.tires(M,h);
        finishYard(M,start,M.drop(0,0),.45+.5*h);
      },
      junkpile(M,h) {
        const start=M.V.length;
        old.junkpile(M,h);
        finishYard(M,start,M.drop(0,0),.68+.3*h);
      },
      lawn(M,h) {
        const start=M.V.length, t=Math.floor(h*5), g=M.drop(0,0);
        const c=pick([[.14,.46,.46],[.16,.42,.3],[.7,.16,.12],[.2,.3,.6],[.86,.62,.2]],hash(h,2));
        if(t===4) pool(M,g,c);
        else if(t===3) grill(M,g,c);
        else if(t===2) patio(M,g,c);
        else deckChair(M,g,c,t===1);
        finishYard(M,start,g,h*.21);
      },
      yardtools(M, h) {
        const t = Math.floor(h * 3);
        if (t > 0) {
          const start=M.V.length, ground=M.drop(0,0);
          if(t===1) mower(M,ground,h); else garden(M,ground,[.15,.33,.54]);
          finishYard(M,start,ground,h);
          return;
        }
        const start=M.V.length, g = M.drop(0, 0), c = hash(h, 2) < .5 ? [.2, .36, .22] : hash(h, 2) < .8 ? RUST : [.15, .25, .5], T = [[-.33, g + .62, -.42], [.33, g + .62, -.42], [.3, g + .62, .42], [-.3, g + .62, .42]], B = [[-.2, g + .36, -.28], [.2, g + .36, -.28], [.16, g + .36, .22], [-.16, g + .36, .22]], N = [[0, .3, -1], [1, .3, 0], [0, .3, 1], [-1, .3, 0]];
        for (let k = 0; k < 4; k++) { M.face([B[k], B[(k + 1) % 4], T[(k + 1) % 4], T[k]], c, K.paint, [0, .3, 1], N[k]); M.face([B[k], B[(k + 1) % 4], T[(k + 1) % 4], T[k]].map((p) => [p[0] * .94, p[1] + .012, p[2] * .94]), tone(c, .7), K.paint, [0, .3, 1], N[k].map((v, j) => (j === 1 ? .6 : -v))); } M.face(B.map((p) => [p[0], p[1] + .015, p[2]]), tone(c, .6), K.paint, [0, .3, 1], [0, 1, 0]); M.face(B, tone(c, .8), K.paint, [0, .3, 1], [0, -1, 0]);
        for (let i=0; i<4; i++) M.bar(T[i],T[(i+1)%4],.022,tone(c,1.15),K.paint);
        for (const x of [-.3,.3]) roll(M,[x,g+.6,-1.05],[x*.95,g+.564,-.89],.028,.023,6,RUBBER,rubber);
        M.bar([-.24,g+.15,-.29],[.24,g+.15,-.29],.023,GALV);
        M.bar([-.12,g+.19,.52],[.12,g+.19,.52],.025,GALV);
        wheel(M, [0, g + .19, .52], [1, 0], .19, .09, 8, c); for (const x of [-.24, .24]) { M.bar([x * .5, g + .19, .52], [x, g + .46, -.2], .03, IRON, K.paint); M.bar([x, g + .46, -.2], [x * 1.25, g + .6, -1.05], .028, WOOD, K.wood); M.bar([x, g, -.3], [x, g + .44, -.26], .025, IRON, K.paint); } if (hash(h, 3) < .5) { const sp = heapSpec(h, { m: hash(h, 4) < .5 ? 'fill' : 'sand', H: .16 }); M.turned(0, -.05, [[.26, g + .6], [.14, g + .68], [.02, g + .72]], 6, sp.T.c, K.gravel, [0, 0, 1]); }
        finishYard(M,start,g,h);
      },
    });

    /* ---- more of the street: what there was none of */
    Object.assign(P, {
      /** A parking meter, one head or two; or the machine that takes the money for a whole street. */
      meter(M, h) { const g = M.drop(0, 0);
        if (h > .72) { const c = pick([[.14, .3, .5], [.2, .22, .24], [.16, .4, .3]], hash(h, 2)); M.box(-.21, .21, g, g + .08, -.17, .17, CONC, K.concrete); M.box(-.17, .17, g + .08, g + 1.45, -.13, .13, c, K.paint, [0, .5, 1]); M.box(-.19, .19, g + 1.45, g + 1.5, -.15, .17, tone(c, .7), K.paint, [0, .5, 1]); M.box(-.12, .12, g + 1.08, g + 1.3, .13, .136, [.1, .22, .18], K.lamp, [.5, 0, 0]); M.box(-.1, .1, g + .84, g + .98, .13, .15, [.6, .6, .6], K.steel, [0, .8, 1]); M.box(-.12, .12, g + .56, g + .66, .13, .17, BLACK, K.paint); M.box(-.14, .14, g + .2, g + .42, .13, .134, [.1, .2, .55], K.paint, [0, .5, 1]); roll(M, [0, g + 1.5, 0], [0, g + 1.86, 0], .02, .02, 5, GALV, K.steel, [0, .6, 1], 0); obox(M, [0, g + 1.9, 0], 0, .46, .02, .32, [.05, .08, .2], K.glass, [0, 1, 1], -.5); return; }
        const two = h < .36, c = pick([[.3, .32, .34], [.12, .12, .13], [.45, .1, .09]], hash(h, 2)); M.turned(0, 0, [[.075, g], [.055, g + .03]], 5, GALV, K.steel); roll(M, [0, g, 0], [0, g + 1.06, 0], .03, .03, 4, GALV, K.steel, [0, .6, 1], 0); M.box(two ? -.15 : -.045, two ? .15 : .045, g + 1.04, g + 1.12, -.035, .035, c, K.paint, [0, .6, 1]);
        for (const x of two ? [-.14, .14] : [0]) { M.box(x - .075, x + .075, g + 1.12, g + 1.36, -.06, .06, c, K.paint, [0, .6, 1]); roll(M, [x, g + 1.36, -.06], [x, g + 1.36, .06], .075, .075, 6, c, K.paint, [0, .6, 1]); M.box(x - .05, x + .05, g + 1.28, g + 1.38, .06, .066, [.78, .82, .74], K.glass, [.3, 1, 1]); } },
      /** A drinking fountain: a pedestal, a bowl, a spout; and for some a bowl at its foot for a dog. */
      fountain(M, h) { const g = M.drop(0, 0), c = pick([[.12, .24, .2], [.62, .63, .64], [.1, .1, .11], [.14, .2, .4]], h), sk = c[0] > .5 ? K.steel : K.paint; M.turned(0, 0, [[.2, g], [.2, g + .04], [.13, g + .08], [.12, g + .78], [.17, g + .84], [.27, g + .9], [.28, g + .96]], 8, c, sk, [0, .6, 1], false); M.turned(0, 0, [[.28, g + .96], [.24, g + .955], [.04, g + .9]], 8, [.56, .57, .58], K.steel, [0, .9, 1]);
        tube(M, [[.16, g + .93, 0], [.16, g + 1.04, 0], [.07, g + 1.05, 0]], .014, 4, GALV); M.box(-.03, .03, g + .62, g + .68, .115, .14, GALV, K.steel, [0, .8, 1]); if (h > .5) { const y = M.drop(.32, .14); M.turned(.32, .14, [[.12, y], [.15, y + .1], [.13, y + .1], [.02, y + .05]], 8, [c, c, [.3, .45, .5]], sk, [0, .7, 1], false); } },
      /** Where an electric car is charged: a post with its screen, its light and its cable. */
      charger(M, h) { const g = M.drop(0, 0), c = h < .5 ? [.88, .89, .88] : [.12, .13, .14], a = pick([[.1, .55, .3], [.1, .4, .7], [.2, .6, .6]], hash(h, 2)); M.box(-.2, .2, g, g + .06, -.15, .15, CONC, K.concrete); M.box(-.15, .15, g + .06, g + 1.5, -.09, .09, c, K.paint, [0, .6, 1]); M.box(-.155, .155, g + 1.5, g + 1.62, -.095, .095, a, K.paint, [0, .6, 1]); M.box(-.09, .09, g + 1.12, g + 1.32, .09, .095, [.1, .3, .2], K.lamp, [.7, 0, 0]);
        M.box(.15, .21, g + .88, g + 1.08, -.05, .05, BLACK, K.paint); M.wire(M.point([.2, g + .96, -.05]), M.point([.19, g + .98, .08]), .52, .014, 4, [.04, .04, .045]); },
      /** A street clock on its iron post, a face to each way along the street. */
      clock(M, h) { const g = M.drop(0, 0), c = pick([[.07, .09, .08], [.1, .2, .16], [.12, .12, .2]], h), y = g + 3.86, R = .43; M.turned(0, 0, [[.22, g], [.22, g + .12], [.14, g + .2], [.11, g + .9], [.13, g + .95], [.075, g + 1.05], [.06, g + 3.3], [.1, g + 3.4]], 8, c, K.paint, [0, .6, 1]); roll(M, [0, y, -.13], [0, y, .13], R, R, 12, c, K.paint, [0, .6, 1], 0); M.turned(0, 0, [[.05, y + R - .02], [.09, y + R + .07], [.02, y + R + .2]], 6, [.72, .6, .25], K.paint, [0, .8, 1]);
        for (const s of [-1, 1]) { M.face(Array.from({ length: 12 }, (_, i) => [Math.cos(i / 12 * TAU) * (R - .035), y + Math.sin(i / 12 * TAU) * (R - .035), s * .125]), [.95, .93, .86], K.lamp, [.45, 0, 0], [0, 0, s]); const hr = (2 + 10 * h) / 12 * TAU, mn = hash(h, 3) * TAU; for (const [a, l, w] of [[hr, .2, .035], [mn, .32, .024]]) M.bar([0, y, s * .132], [Math.sin(a) * l * s, y + Math.cos(a) * l, s * .132], w, BLACK, K.paint); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; M.box(Math.sin(a) * .33 - .02, Math.sin(a) * .33 + .02, y + Math.cos(a) * .33 - .02, y + Math.cos(a) * .33 + .02, s > 0 ? .126 : -.13, s > 0 ? .13 : -.126, BLACK, K.paint); } } },
      /** A café's table on the pavement, its chairs, and for most an umbrella. */
      cafe(M, h) { const g = M.drop(0, 0), c = pick([[.62, .63, .64], [.12, .3, .22], [.6, .12, .1], [.1, .1, .11], [.5, .36, .2]], hash(h, 2)), n = 2 + Math.floor(hash(h, 3) * 2.2), sk = c[0] > .6 ? K.steel : K.paint;
        M.turned(0, 0, [[.24, g], [.24, g + .02], [.03, g + .04], [.03, g + .7], [.36, g + .72], [.36, g + .745]], 10, [c, c, c, c, [.86, .86, .84]], sk, [0, .5, 1]); for (let i = 0; i < n; i++) { const a = i / n * TAU + h * 6, x = Math.cos(a) * .68, z = Math.sin(a) * .68; chair(M, x, z, M.drop(x, z), -Math.cos(a), -Math.sin(a), c, sk); }
        if (h > .35) { const u = pick([[.7, .12, .1], [.12, .35, .2], [.9, .88, .8], [.12, .25, .5], [.85, .6, .1]], hash(h, 4)); roll(M, [0, g + .74, 0], [0, g + 2.36, 0], .02, .02, 5, GALV, K.steel, [0, .6, 1], 2); M.turned(0, 0, [[1.25, g + 1.98], [.04, g + 2.34]], 8, u, K.paint, [0, .05, 1], false); M.turned(0, 0, [[1.25, g + 1.98], [1.25, g + 1.86]], 8, tone(u, .8), K.paint, [0, .05, 1], false); }
        M.turned(.12, .08, [[.03, g + .745], [.04, g + .84]], 5, WHITE, K.paint); },
      /** A market stall: a striped awning on four poles, a table, and what is sold from it. */
      stall(M, h) { const g = M.drop(0, 0), A = pick([[.7, .12, .1], [.12, .35, .2], [.12, .25, .5], [.8, .6, .1]], h), W = 1.3, D = .8, y0 = g + 2.4, y1 = g + 2.02, z0 = -D - .12, z1 = D + .4;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.bar([sx * W, M.drop(sx * W, sz * D), sz * D], [sx * W, sz > 0 ? y1 + .05 : y0, sz * D], .04, GALV);
        for (let i = 0; i < 6; i++) { const xa = -W - .1 + i * (2 * W + .2) / 6, xb = xa + (2 * W + .2) / 6, c = i % 2 ? [.92, .9, .84] : A; M.face([[xa, y0, z0], [xb, y0, z0], [xb, y1, z1], [xa, y1, z1]], c, K.paint, [0, .05, 1], [0, 1, .2]); M.face([[xa, y1, z1], [xb, y1, z1], [xb, y1 - .2, z1 + .02], [xa, y1 - .2, z1 + .02]], tone(c, .85), K.paint, [0, .05, 1], [0, .1, 1]); }
        M.box(-W + .05, W - .05, g + .74, g + .8, -D + .15, D - .05, WOOD, K.wood, undefined, true); for (const x of [-W + .15, W - .15]) for (const z of [-D + .22, D - .12]) M.bar([x, g, z], [x, g + .74, z], .04, WOOD, K.wood); M.face([[-W + .05, g + .1, D - .04], [W - .05, g + .1, D - .04], [W - .05, g + .76, D - .04], [-W + .05, g + .76, D - .04]], tone(A, .75), K.paint, [0, .05, 1], [0, 0, 1]); M.face([[-W, g + .85, -D], [W, g + .85, -D], [W, y0 - .1, -D], [-W, y0 - .1, -D]], tone(A, .6), K.paint, [0, .05, 1], [0, 0, 1]);
        const G = [[.9, .5, .1], [.7, .1, .1], [.2, .5, .15], [.9, .8, .2], [.32, .12, .32], [.75, .2, .15]]; for (let i = 0; i < 4; i++) { const x = -W + .42 + i * .6, c = pick(G, hash(h, i, 2)), t = g + .8 + (i % 2 ? .1 : 0); M.box(x - .25, x + .25, t, t + .14, -.1, .32, tone(WOOD, 1.1), K.wood); M.box(x - .22, x + .22, t + .14, t + .2, -.07, .29, c, K.paint, [0, .3, 1]); M.box(x - .14, x + .14, t + .2, t + .25, 0, .22, tone(c, 1.15), K.paint, [0, .3, 1]); } },
      // UVs are metres from the centre of each moulding, measured before
      // placement so vents, beads and dirt stay put when the cabin tips over.
      toilet(M,h) {
        const g=M.drop(0,0), c=pick([[.075,.32,.55],[.12,.43,.34],[.47,.52,.52],[.79,.39,.08]],h);
        const white=[.89,.89,.81], trim=tone(c,.52);
        const front=(x0,x1,y0,y1,z,col,k=K.paint)=>{
          M.face([[x0,g+y0,z],[x1,g+y0,z],[x1,g+y1,z],[x0,g+y1,z]],col,k,[0,.16,1],[0,0,1]);
        };
        M.box(-.62,.62,g-.05,g+.12,-.62,.62,BLACK,K.paint);
        for(let i=0;i<4;i++){
          const u=[0,1,0,-1][i], v=[1,0,-1,0][i];
          const p=(x,y,r)=>[u*r+v*x,g+y,v*r-u*x];
          const wall=[[-.56,.12],[.56,.12],[.56,2.15],[-.56,2.15]];
          M.face(wall.map(([x,y])=>p(x,y,.56)),c,K.moulded,[0,0,h],[u,0,v],wall);
          M.face([p(-.62,2.12,.62),p(.62,2.12,.62),p(.62,2.2,.62),p(-.62,2.2,.62)],white,K.paint,undefined,[u,0,v]);
          M.face([p(-.62,2.2,.62),p(.62,2.2,.62),p(.44,2.34,.44),p(-.44,2.34,.44)],white,K.paint,undefined,[u,1,v]);
        }
        M.face([[-.44,g+2.34,-.44],[.44,g+2.34,-.44],[.44,g+2.34,.44],[-.44,g+2.34,.44]],white,K.paint,undefined,[0,1,0]);
        front(-.43,.43,.15,2.058,.564,trim);
        M.box(-.405,.405,g+.175,g+2.035,.565,.591,tone(c,1.13),K.paint);
        const door=[[-.39,.19],[.39,.19],[.39,2.02],[-.39,2.02]];
        M.face(door.map(([x,y])=>[x,g+y,.594]),tone(c,1.13),K.moulded,[0,0,h+2],[0,0,1],door);
        for(const y of [.33,1,1.78]) front(-.46,-.354,y,y+.096,.6,GALV,K.steel);
        front(.21,.358,.96,1.29,.598,trim);
        M.box(.261,.309,g+.99,g+1.17,.596,.657,BLACK,K.paint);
        front(.239,.327,1.21,1.262,.602,h<.24?[.84,.07,.04]:[.25,.81,.32]);
        // A white WC plate with a dark pictogram.
        front(-.112,.112,1.49,1.77,.6,white);
        front(-.026,.026,1.683,1.738,.603,IRON);
        front(-.064,.064,1.592,1.67,.603,IRON);
        for(const x of [-.029,.029]) front(x-.018,x+.018,1.52,1.6,.603,IRON);
        roll(M,[-.4,g+1.3,-.605],[-.4,g+2.53,-.605],.045,.056,5,BLACK,K.paint,undefined,2);

      },
      /** A builder's skip, and what has been thrown into it. */
      skip(M, h) { const g = M.drop(0, 0), c = pick([[.85, .65, .08], [.12, .35, .5], [.5, .14, .1], [.2, .4, .25]], h), L = 1.75, l = 1.1, W = .85, T = 1.15, y0 = g + .1, dk = tone(c, .55);
        for (const s of [-1, 1]) { M.face([[-l, y0, s * W], [l, y0, s * W], [L, g + T, s * W], [-L, g + T, s * W]], c, K.paint, [0, .3, 1.5], [0, 0, s]); M.face([[-l, y0, s * (W - .03)], [l, y0, s * (W - .03)], [L, g + T, s * (W - .03)], [-L, g + T, s * (W - .03)]], dk, K.paint, [0, .1, 1], [0, 0, -s]); M.face([[s * l, y0, -W], [s * l, y0, W], [s * L, g + T, W], [s * L, g + T, -W]], c, K.paint, [0, .3, 1], [s, -.5, 0]); M.face([[s * (l - .03), y0, -W], [s * (l - .03), y0, W], [s * (L - .03), g + T, W], [s * (L - .03), g + T, -W]], dk, K.paint, [0, .1, 1], [-s, .5, 0]); M.bar([-L, g + T, s * W], [L, g + T, s * W], .07, tone(c, .8), K.paint); M.bar([s * L, g + T, -W], [s * L, g + T, W], .07, tone(c, .8), K.paint); for (const x of [-.9, .9]) M.box(x - .06, x + .06, g + .62, g + .82, s > 0 ? W : -W - .07, s > 0 ? W + .07 : -W, dk, K.paint); }
        M.face([[-l, y0, -W], [l, y0, -W], [l, y0, W], [-l, y0, W]], dk, K.paint, [0, .1, 1], [0, 1, 0]); for (const x of [-.8, .8]) M.box(x - .08, x + .08, g, g + .1, -W, W, dk, K.paint);
        const f = .35 + .6 * hash(h, 2), yf = y0 + (T - .1) * f, lf = l + (L - l) * f - .04; M.face([[-lf, yf, -W + .04], [lf, yf, -W + .04], [lf * .5, yf + .22 * f, 0]], [.5, .47, .43], K.gravel, [0, 0, 1], [0, 1, -.3]); M.face([[-lf, yf, W - .04], [lf, yf, W - .04], [lf * .5, yf + .22 * f, 0]], [.46, .43, .4], K.gravel, [0, 0, 1], [0, 1, .3]); M.face([[-lf, yf, -W + .04], [-lf, yf, W - .04], [lf * .5, yf + .22 * f, 0]], [.42, .4, .37], K.gravel, [0, 0, 1], [-.3, 1, 0]); M.face([[lf, yf, -W + .04], [lf, yf, W - .04], [lf * .5, yf + .22 * f, 0]], [.52, .49, .45], K.gravel, [0, 0, 1], [.3, 1, 0]);
        for (let i = 0; i < 4; i++) obox(M, [(hash(h, i, 3) - .5) * lf * 1.5, yf + .12, (hash(h, i, 4) - .5) * W], hash(h, i, 5) * TAU, .5 + .8 * hash(h, i, 6), .05 + .1 * hash(h, i, 7), .16 + .4 * hash(h, i, 8), pick([WOOD, [.75, .74, .7], [.55, .3, .22], RUST], hash(h, i, 9)), i % 2 ? K.wood : K.paint, [0, .1, 1], (hash(h, i, 10) - .5) * .9); },
      /** A cable drum: on its edge and chocked, wound or bare; or laid flat, where somebody eats their lunch off it. */
      cabledrum(M, h) { const g = M.drop(0, 0), R = .55 + .35 * hash(h, 2), w = R * .62, c = tone(WOOD, .85 + .3 * hash(h, 3));
        if (h < .22) { M.turned(0, 0, [[R, g], [R, g + .06]], 9, c, K.wood); M.turned(0, 0, [[R * .45, g + .06], [R * .45, g + .06 + w]], 7, tone(c, .8), K.wood, [0, 0, 1], false); M.turned(0, 0, [[R, g + .06 + w], [R, g + .12 + w]], 9, c, K.wood); return; }
        const y = g + R; for (const s of [-1, 1]) { roll(M, [s * w / 2, y, 0], [s * (w / 2 + .06), y, 0], R, R, 9, c, K.wood, [0, 0, 1]); M.face(Array.from({ length: 6 }, (_, i) => [s * (w / 2 + .064), y + Math.sin(i / 6 * TAU) * .07, Math.cos(i / 6 * TAU) * .07]), [.03, .03, .03], K.paint, [0, 0, 1], [s, 0, 0]); M.box(-w / 2 - .1, w / 2 + .1, g, g + .12, s * R * .55 - .1, s * R * .55 + .1, tone(WOOD, .7), K.wood); }
        const wound = h > .5; roll(M, [-w / 2, y, 0], [w / 2, y, 0], wound ? R * .82 : R * .42, wound ? R * .82 : R * .42, 7, wound ? pick([[.05, .05, .055], [.8, .4, .08], [.1, .2, .5]], hash(h, 4)) : tone(c, .8), wound ? K.paint : K.wood, [0, wound ? .3 : 0, 1], 0); },
      /** A cement mixer. */
      mixer(M, h) { const g = M.drop(0, 0), c = pick([[.85, .5, .08], [.8, .7, .1], [.2, .4, .6]], h); for (const z of [-.36, .36]) { wheel(M, [-.35, g + .2, z], [0, 1], .2, .08, 8, c); M.bar([-.35, g + .2, z * .8], [.42, g + .42, z * .7], .04, c, K.paint); M.bar([.42, g, z * .7], [.42, g + .45, z * .7], .04, c, K.paint); M.bar([-.35, g + .2, z * .8], [0, g + .62, z * .9], .04, c, K.paint); M.bar([.42, g + .42, z * .7], [0, g + .62, z * .9], .04, c, K.paint); }
        roll(M, [-.22, g + .52, 0], [0, g + .82, 0], .2, .36, 9, c, K.paint, [0, .4, 1], 1); roll(M, [0, g + .82, 0], [.3, g + 1.22, 0], .36, .23, 9, c, K.paint, [0, .4, 1], 0); M.face(Array.from({ length: 9 }, (_, i) => { const a = i / 9 * TAU; return [.29 - Math.sin(a) * .16 * .8, g + 1.21 + Math.sin(a) * .16 * .6, Math.cos(a) * .2]; }), [.04, .04, .04], K.paint, [0, 0, 1], [.6, .8, 0]);
        M.box(-.72, -.36, g + .35, g + .78, -.2, .2, tone(c, .8), K.paint, [0, .4, 1], true); M.bar([-.72, g + .5, 0], [-1.1, g + .8, 0], .035, IRON, K.paint); M.bar([0, g + .62, -.36], [0, g + .62, .36], .05, IRON, K.paint); },
      /** One-tonne bags of sand or gravel, as a builder's merchant leaves them. */
      bulkbag(M, h) { const n = 1 + Math.floor(h * 2.99), s = .45; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 1.05, g = M.drop(x, 0), T = MAT[pick(['sand', 'gravel', 'crushed', 'topsoil'], hash(h, i, 2))], open = hash(h, i, 3) < .65, b = .05; M.box(x - s, x + s, g, g + .3, -s, s, [.84, .83, .78], K.paint, [0, .05, 1]); M.box(x - s - b, x + s + b, g + .3, g + .62, -s - b, s + b, [.88, .87, .82], K.paint, [0, .05, 1], true); M.box(x - s, x + s, g + .62, g + .86, -s, s, [.84, .83, .78], K.paint, [0, .05, 1]);
          if (open) M.face([[x - s + .03, g + .865, -s + .03], [x + s - .03, g + .865, -s + .03], [x + s - .03, g + .865, s - .03], [x - s + .03, g + .865, s - .03]], T.c, K.gravel, [0, 0, 1], [0, 1, 0]); for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.bar([x + sx * s, g + .86, sz * s], [x + sx * s * .55, g + (open ? 1.02 : .9), sz * s * .55], .035, [.1, .25, .6], K.paint); M.box(x - .2, x + .2, g + .34, g + .56, s + b, s + b + .004, [.1, .2, .5], K.paint); } },
      /** A pallet of bricks, or of blocks, strapped. */
      bricks(M, h) { const g = M.drop(0, 0), red = h < .6, n = hash(h, 2) < .45 ? 2 : 1; for (let k = 0; k < n; k++) { const x = k * 1.2 - (n - 1) * .6, top = (red ? .95 : .8) * (k ? .5 + .5 * hash(h, 3) : 1); for (const z of [-.4, 0, .4]) M.box(x - .55, x + .55, g, g + .1, z - .05, z + .05, WOOD, K.wood); M.box(x - .55, x + .55, g + .1, g + .125, -.5, .5, tone(WOOD, 1.1), K.wood); M.box(x - .5, x + .5, g + .125, g + .125 + top, -.45, .45, red ? [.6, .3, .22] : [.62, .62, .6], red ? K.brick : K.concrete, [0, 0, 1]); for (const e of [-.25, .25]) M.box(x + e - .02, x + e + .02, g + .12, g + .13 + top, -.455, .455, [.05, .05, .05], K.paint); } },
      /** A scaffold against a wall (extra: { w, h }: how long and how high): standards, ledgers, boards, a guard rail and a ladder. */
      scaffold(M, h, e) { const W = e && e.w || 7.2, T = e && e.h || 6, nb = Math.max(1, Math.round(W / 2.4)), bw = W / nb, lifts = Math.max(1, Math.min(5, Math.floor(T / 2))), za = .12, zb = 1.3, top = lifts * 2 + 1.05;
        for (let i = 0; i <= nb; i++) { const x = -W / 2 + i * bw; for (const z of [za, zb]) { const g = M.drop(x, z); roll(M, [x, g, z], [x, top, z], .03, .03, 4, GALV, K.steel, [0, .7, 1], 2); M.box(x - .08, x + .08, g, g + .02, z - .08, z + .08, RUST, K.paint); } for (let k = 1; k <= lifts; k++) M.bar([x, k * 2, za], [x, k * 2, zb], .045, GALV); }
        for (let k = 1; k <= lifts; k++) { const y = k * 2; for (const z of [za, zb]) M.bar([-W / 2, y - .06, z], [W / 2, y - .06, z], .045, GALV); M.bar([-W / 2, y + 1, zb], [W / 2, y + 1, zb], .04, GALV); M.box(-W / 2 + .03, W / 2 - .03, y, y + .04, za + .05, zb - .04, tone(WOOD, .9 + .2 * hash(h, k)), K.wood, [0, 0, 1], true); M.box(-W / 2 + .03, W / 2 - .03, y + .04, y + .2, zb - .03, zb, tone(WOOD, 1.1), K.wood); }
        for (let i = 0; i < nb; i += 2) M.bar([-W / 2 + i * bw, .2, zb], [-W / 2 + (i + 1) * bw, 2, zb], .04, GALV); { const x = W / 2 - bw / 2; for (const s of [-.2, .2]) M.bar([x + s, M.drop(x, zb + .9), zb + .9], [x + s, 2.9, zb + .05], .035, GALV); for (let y = .35; y < 2.8; y += .35) M.bar([x - .2, y, zb + .9 - (.85 * y / 2.9)], [x + .2, y, zb + .9 - (.85 * y / 2.9)], .028, GALV); }
        if (lifts > 1 && hash(h, 2) < .6) { const c = pick([[.12, .4, .2], [.2, .3, .55], [.8, .8, .78]], hash(h, 3)); M.face([[-W / 2, 2.05, zb + .03], [W / 2, 2.05, zb + .03], [W / 2, top, zb + .03], [-W / 2, top, zb + .03]], c, K.mesh, [0, 0, 1], [0, 0, 1]); } },
      /** A hoarding round a site (extra: { l: its length, c: its colour }): painted boards on posts, strutted behind, with what gets pasted on them. */
      hoarding(M, h, e) { const L = e && e.l || 4.8, n = Math.max(1, Math.round(L / 2.4)), c = pick([[.12, .3, .5], [.16, .36, .24], [.8, .8, .76], [.75, .6, .1], [.5, .36, .22]], e && e.c !== undefined ? e.c : h);
        for (let i = 0; i < n; i++) { const x = -L / 2 + i * 2.4, G = M.drop(x + 1.2, 0), u = hash(h, i, 3); M.box(x + .01, x + 2.39, G - .1, G + 2.4, -.02, .02, tone(c, .9 + .2 * hash(h, i)), K.paint, [0, .1, 1]); M.box(x - .04, x + .04, G - .2, G + 2.46, -.1, -.02, WOOD, K.wood); M.bar([x + 1.2, G + 1.7, -.03], [x + 1.2, M.drop(x + 1.2, -1.1), -1.1], .05, WOOD, K.wood); M.box(x, x + 2.4, G + 2.4, G + 2.44, -.05, .05, tone(c, .7), K.paint);
          if (u < .3) M.poster(2, Math.floor(hash(h, i, 4) * 8), x + 1.2, G + 1.35, .026, 1.9, .95); else if (u < .5) M.poster(1, Math.floor(hash(h, i, 4) * 8), x + 1.2, G + 1.15, .026, 2.2, 1.1); else if (u < .62) M.sign('works', x + 1.2, G + 1.5, .03, .62, .62); } },

      /* ---- more of the yard */
      /** Washing on a line: a rotary line, or a line between two posts. */
      clothesline(M, h) { const g = M.drop(0, 0), C = [[.9, .9, .88], [.2, .3, .6], [.7, .16, .14], [.86, .72, .2], [.3, .5, .4], [.1, .1, .12], [.85, .6, .7]], cloth = (a, b, k) => { const len = .35 + .5 * hash(h, k, 2), c = pick(C, hash(h, k, 3)); M.face([a, b, [b[0], b[1] - len, b[2]], [a[0], a[1] - len * (.8 + .3 * hash(h, k, 4)), a[2]]], c, K.paint, [0, .03, 1], [b[2] - a[2], .3, -(b[0] - a[0])]); };
        if (h < .55) { roll(M, [0, g, 0], [0, g + 1.9, 0], .025, .025, 5, GALV, K.steel, [0, .6, 1], 2); const A = [0, 1, 2, 3].map((i) => { const a = i / 4 * TAU + h * 3; return [Math.cos(a), Math.sin(a)]; }); for (const [x, z] of A) M.bar([0, g + 1.55, 0], [x * 1.25, g + 1.95, z * 1.25], .02, GALV);
          for (const t of [.5, .78, 1]) for (let i = 0; i < 4; i++) { const a = A[i], b = A[(i + 1) % 4], p = [a[0] * 1.25 * t, g + 1.55 + .4 * t, a[1] * 1.25 * t], q = [b[0] * 1.25 * t, g + 1.55 + .4 * t, b[1] * 1.25 * t]; M.bar(p, q, .007, WHITE, K.paint); if (t > .6 && hash(h, i, t * 10) < .6) { const u = .15 + .3 * hash(h, i, 5 + t), v = u + .25 + .2 * hash(h, i, 6); cloth([p[0] + (q[0] - p[0]) * u, p[1], p[2] + (q[2] - p[2]) * u], [p[0] + (q[0] - p[0]) * v, p[1], p[2] + (q[2] - p[2]) * v], i + t * 7); } } }
        else { const W = 1.9; for (const x of [-W, W]) { const y = M.drop(x, 0); M.bar([x, y, 0], [x, g + 1.95, 0], .05, WOOD, K.wood); M.bar([x, g + 1.88, -.4], [x, g + 1.88, .4], .04, WOOD, K.wood); } for (const z of [-.36, 0, .36]) { M.bar([-W, g + 1.9, z], [W, g + 1.84, z], .007, WHITE, K.paint); for (let i = 0; i < 3; i++) { if (hash(h, i, z + 2) < .4) continue; const x = -W + .3 + i * 1.15 + .3 * hash(h, i, z + 3); cloth([x, g + 1.87, z], [x + .45 + .4 * hash(h, i, z + 4), g + 1.87, z], i + z * 9); } } M.box(-.3, .3, g, g + .28, .6, 1, [.3, .45, .6], K.paint, [0, .2, 1]); } },
      /** A garden shed, of boards or of tin. */
      shed(M, h) { const g = M.drop(0, 0), tin = h > .62, c = tin ? pick([[.3, .4, .34], [.5, .52, .5], [.36, .3, .24]], hash(h, 2)) : pick([[.5, .34, .2], [.3, .36, .26], [.56, .2, .16], [.42, .44, .46]], hash(h, 2)), W = 1.2, D = .9, e = g + 1.85, r = g + 2.3, sk = tin ? K.corrugated : K.wood, roof = tin ? tone(c, .8) : [.15, .15, .16];
        M.box(-W, W, g - .15, e, -D, D, c, sk, [0, 0, .8]); for (const s of [-1, 1]) { M.face([[-W, e, s * D], [W, e, s * D], [0, r, s * D]], c, sk, [0, 0, .8], [0, 0, s]); M.face([[s * (W + .14), e - .06, -D - .14], [s * (W + .14), e - .06, D + .14], [0, r + .04, D + .14], [0, r + .04, -D - .14]], roof, tin ? K.corrugated : K.paint, [0, .05, 1], [s * .4, 1, 0]); }
        M.box(-.42, .42, g, g + 1.72, D, D + .025, tone(c, .78), sk, [0, 0, .8]); M.box(.3, .36, g + .85, g + .97, D + .025, D + .05, IRON, K.paint); for (const y of [.3, 1.4]) M.box(-.42, -.3, g + y, g + y + .05, D + .025, D + .035, IRON, K.paint); if (hash(h, 3) < .6) M.box(W, W + .02, g + 1, g + 1.5, -.35, .35, [.12, .16, .18], K.glass, [.2, 1, 1]); },
      /** A swing: two seats on their chains under an A frame. */
      swing(M, h) { const g = M.drop(0, 0), c = pick([[.15, .4, .6], [.6, .14, .1], [.2, .45, .25], [.58, .6, .61]], h), W = 1.3, T = g + 2.1; roll(M, [-W, T, 0], [W, T, 0], .035, .035, 5, c, K.paint, [0, .6, 1]); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (W + .18), z = sz * .95; M.bar([sx * W, T, 0], [x, M.drop(x, z), z], .05, c, K.paint, [0, .6, 1]); }
        [-.52, .52].forEach((x, i) => { const s = (hash(h, i, 2) - .5) * .7, y = g + .5 + Math.abs(s) * .25; for (const e of [-.2, .2]) M.bar([x + e, T, 0], [x + e, y, s], .012, [.3, .3, .3]); M.box(x - .23, x + .23, y - .02, y + .02, s - .09, s + .09, i ? [.08, .08, .09] : [.7, .5, .1], K.paint, [0, .2, 1], true); }); },
      /** A trampoline, with its net for some. */
      trampoline(M, h) { const g = M.drop(0, 0), R = 1.45, y = g + .78, c = pick([[.1, .3, .6], [.15, .45, .25], [.1, .1, .12]], h); M.face(Array.from({ length: 12 }, (_, i) => [Math.cos(i / 12 * TAU) * (R - .24), y, Math.sin(i / 12 * TAU) * (R - .24)]), [.04, .04, .045], K.paint, [0, .15, 1], [0, 1, 0]); M.turned(0, 0, [[R, y - .07], [R, y + .012], [R - .26, y + .012]], 12, c, K.paint, [0, .2, 1], false);
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, x = Math.cos(a) * R * .97, z = Math.sin(a) * R * .97, x2 = Math.cos(a + .28) * R * 1.02, z2 = Math.sin(a + .28) * R * 1.02; M.bar([x, y - .04, z], [x2, M.drop(x2, z2), z2], .035, GALV); if (h > .4) { M.bar([x, y, z], [x, y + 1.75, z], .03, c, K.paint); } } if (h > .4) M.turned(0, 0, [[R * .97, y + .02], [R * .97, y + 1.7]], 12, [.1, .1, .1], K.mesh, [0, 0, 1], false); },
      /** A raised bed: boards round good soil, and what is grown in it. */
      raisedbed(M, h) { const g = M.drop(0, 0), W = 1.2, D = .55, t = .3, wood = tone(WOOD, .7 + .3 * hash(h, 2)); for (const s of [-1, 1]) { M.box(-W, W, g - .08, g + t, s > 0 ? D - .04 : -D, s > 0 ? D : -D + .04, wood, K.wood); M.box(s > 0 ? W - .04 : -W, s > 0 ? W : -W + .04, g - .08, g + t, -D, D, tone(wood, .9), K.wood); } M.face([[-W + .04, g + t - .05, -D + .04], [W - .04, g + t - .05, -D + .04], [W - .04, g + t - .05, D - .04], [-W + .04, g + t - .05, D - .04]], [.17, .12, .08], K.gravel, [0, 0, 1], [0, 1, 0]);
        const kind = Math.floor(hash(h, 3) * 3); for (let i = 0; i < 6; i++) { const x = -W + .3 + (i % 3) * .9 + (hash(h, i, 4) - .5) * .15, z = i < 3 ? -.24 : .24, y = g + t - .05; if (kind === 0 || i % 2) { const r = .17 + .06 * hash(h, i, 5), c = pick([[.3, .5, .2], [.2, .4, .2], [.4, .2, .35]], hash(h, i, 7)); M.turned(x, z, [[r * .7, y], [r, y + .12], [r * .2, y + .2 + .12 * hash(h, i, 6)]], 5, [tone(c, .8), tone(c, 1.2)], K.paint, [0, 0, 1]); } else if (kind === 1) { M.bar([x, y, z], [x, y + 1.25, z], .015, WOOD, K.wood); M.turned(x, z, [[.1, y + .15], [.22, y + .6], [.05, y + 1.1]], 5, [tone(GREEN, .9), tone(GREEN, 1.3)], K.paint, [0, 0, 1]); M.turned(x + .13, z + .05, [[.04, y + .5], [.05, y + .55], [.01, y + .6]], 4, [.75, .12, .08], K.paint); } else for (const e of [0, 1.57]) M.face([[x - Math.cos(e) * .1, y, z - Math.sin(e) * .1], [x + Math.cos(e) * .1, y, z + Math.sin(e) * .1], [x + Math.cos(e) * .2, y + .32, z + Math.sin(e) * .2], [x - Math.cos(e) * .2, y + .32, z - Math.sin(e) * .2]], tone(GREEN, 1.3), K.paint, [0, 0, 1], [0, 1, 0]); } },
      /** A stack of split logs under a sheet of tin, and the block they are split on. */
      woodpile(M, h) { const g = M.drop(0, 0), W = .9, T = .75 + .4 * h, D = .2, dk = [.36, .26, .17]; for (const z of [-.12, .12]) M.box(-W, W, g, g + .07, z - .04, z + .04, tone(WOOD, .6), K.wood); M.box(-W, W, g + .07, g + T, -D, D, dk, K.wood, [0, 0, 1]); for (const x of [-W - .03, W + .03]) M.bar([x, M.drop(x, 0), 0], [x, g + T + .1, 0], .05, tone(WOOD, .7), K.wood);
        const rows = Math.max(2, Math.round((T - .07) / .19)); for (let r = 0; r < rows; r++) for (let i = 0; i < 6; i++) { const x = -W + .15 + i * .32 + (r % 2 ? .1 : 0) + (hash(h, r, i) - .5) * .06, y = g + .17 + r * (T - .14) / rows, rr = .065 + .03 * hash(h, r, i + 9), c = tone([.74, .6, .4], .8 + .35 * hash(h, r, i + 20)); if (x > W - .08) continue; for (const s of [-1, 1]) M.face(Array.from({ length: 4 }, (_, k) => [x + Math.cos(k / 4 * TAU + r + i) * rr * 1.1, y + Math.sin(k / 4 * TAU + r + i) * rr * 1.1, s * (D + .004)]), c, K.wood, [0, 0, 1], [0, 0, s]); }
        obox(M, [0, g + T + .05, 0], 0, 2 * W + .2, .02, .62, [.42, .45, .46], K.corrugated, [0, .2, 1.6], .12); M.turned(W + .75, .2, [[.22, M.drop(W + .75, .2)], [.21, M.drop(W + .75, .2) + .42]], 8, [.5, .4, .28], K.wood); M.bar([W + .75, M.drop(W + .75, .2) + .42, .2], [W + 1.05, M.drop(W + .75, .2) + .95, .4], .025, WOOD, K.wood); M.box(W + .7, W + .82, M.drop(W + .75, .2) + .4, M.drop(W + .75, .2) + .52, .15, .25, [.3, .3, .32], K.steel); },
      /** A dog's house and its bowl. */
      doghouse(M, h) { const g = M.drop(0, 0), c = pick([[.5, .34, .2], [.56, .2, .16], [.3, .4, .5], [.8, .8, .76]], h), W = .42, D = .55, e = g + .5, r = g + .84, roof = pick([[.4, .12, .1], [.15, .15, .16], [.2, .32, .22]], hash(h, 2)); M.box(-W, W, g - .08, e, -D, D, c, K.wood); for (const s of [-1, 1]) { M.face([[-W, e, s * D], [W, e, s * D], [0, r, s * D]], c, K.wood, [0, 0, 1], [0, 0, s]); M.face([[s * (W + .1), e - .05, -D - .1], [s * (W + .1), e - .05, D + .1], [0, r + .03, D + .1], [0, r + .03, -D - .1]], roof, K.paint, [0, .1, 1], [s * .5, 1, 0]); }
        M.face([[-.17, g, D + .006], [.17, g, D + .006], [.17, g + .3, D + .006], [.09, g + .42, D + .006], [-.09, g + .42, D + .006], [-.17, g + .3, D + .006]], [.03, .03, .03], K.paint, [0, 0, 1], [0, 0, 1]); const y = M.drop(.62, .6); M.turned(.62, .6, [[.11, y], [.09, y + .07], [.07, y + .07], [.06, y + .03]], 7, [.6, .6, .62], K.steel, [0, .8, 1]); },
      /** A bird bath. */
      birdbath(M, h) { const g = M.drop(0, 0), c = tone(CONC, .9 + .2 * h); M.turned(0, 0, [[.2, g - .04], [.2, g + .04], [.07, g + .1], [.065, g + .62], [.34, g + .74], [.36, g + .8]], 7, c, K.concrete, [0, 0, 1], false); M.turned(0, 0, [[.36, g + .8], [.32, g + .79]], 7, c, K.concrete, [0, 0, 1], false); M.turned(0, 0, [[.32, g + .785], [.01, g + .77]], 7, [.3, .45, .5], K.water, [0, .8, 1], false); },
      /** A sand pit with what was left in it. */
      sandbox(M, h) { const g = M.drop(0, 0), W = .85, wood = tone(WOOD, .75 + .3 * h), S = MAT.sand.c; for (const s of [-1, 1]) { M.box(-W, W, g - .06, g + .2, s > 0 ? W - .05 : -W, s > 0 ? W : -W + .05, wood, K.wood); M.box(s > 0 ? W - .05 : -W, s > 0 ? W : -W + .05, g - .06, g + .2, -W, W, tone(wood, .9), K.wood); } const Cn = [[-W + .05, -W + .05], [W - .05, -W + .05], [W - .05, W - .05], [-W + .05, W - .05]], m = [(hash(h, 2) - .5) * .6, g + .22, (hash(h, 3) - .5) * .6]; for (let k = 0; k < 4; k++) { const a = Cn[k], b = Cn[(k + 1) % 4]; M.face([[a[0], g + .12, a[1]], [b[0], g + .12, b[1]], m], tone(S, .9 + .05 * k), K.gravel, [0, 0, 1], [0, 1, 0]); }
        M.turned(.4, -.3, [[.08, g + .13], [.11, g + .32]], 7, [.75, .15, .12], K.paint, [0, .4, 1], false); M.bar([-.4, g + .15, .3], [-.1, g + .4, .45], .02, [.9, .75, .1], K.paint); M.turned(-.45, -.4, [[.02, g + .14], [.12, g + .2], [.14, g + .3], [.1, g + .4], [.02, g + .44]], 7, pick([[.2, .4, .7], [.8, .2, .2], [.9, .8, .2]], h), K.paint, [0, .5, 1]); },
    });
    // Local metres. Finish all panels before the engine splits off physics bodies.
    function salvage(M,kind,h,extra) {
      const start=M.V.length, g=M.drop(0,0), age=clamp(extra?.age ?? h,0,1);
      const paint=pick([[.65,.16,.09],[.12,.39,.38],[.74,.56,.23],[.32,.43,.59]],hash(h,32));
      const cloth=pick([[.36,.45,.28],[.48,.26,.19],[.22,.33,.43]],hash(h,31));
      const pt=(x,y,z)=>[x,y+g,z], steel=K.steel, timber=K.wood;
      const box=(x,y,z,w,b,d,c=paint,k=enamel,yaw=0,pitch=0)=>obox(M,pt(x,y,z),yaw,w,b,d,c,k,undefined,pitch);
      const bar=(a,b,r=.035,c=IRON,k=steel)=>M.bar(pt(...a),pt(...b),r,c,k);
      const turn=(x,z,rings,c=paint,k=enamel,n=12)=>M.turned(x,z,rings.map(([r,y])=>[r,g+y]),n,c,k);
      const panel=(points,c,k,out)=>M.face(points.map(p=>pt(...p)),c,k,undefined,out);
      const sides=[-1,1], glass=[.105,.16,.18], cream=[.84,.8,.69];
      const ring=(x,y,z,r,w,c,k,n=12)=>tube(M,Array.from({length:n+1},(_,i)=>pt(x+r*Math.cos(i*TAU/n),y,z+r*Math.sin(i*TAU/n))),w,4,c,k);
      switch(kind){
        case 'projectAuto': {
          for(const x of sides) for(const z of sides){
            box(.58*x,.15,z*1.26,.34,.3,.47,CONC,K.concrete);
            roll(M,pt(.72*x,.39,z*1.26),pt(.9*x,.39,z*1.26),.154,.14,10,RUST,steel);
          }
          shell(M,g+.3,1.67,3.99,.46,.14,paint);
          for(const s of sides){
            box(0,.42,s*2,1.68,.125,.11,GALV,steel);
            box(s*.618,.646,2,.342,.135,.047,cream,K.glass);
            box(s*.588,.621,-2,.406,.118,.04,[.63,.06,.04]);
            box(.84*s,.65,.12,.024,.043,.19,GALV,steel);
            for(const z of [-1.26,1.26])box(.79*s,.45,z,.107,.301,.61,BLACK,rubber);
            panel([[s*.79,.76,-1.37],[s*.79,.76,.84],[s*.65,1.34,.32],[s*.65,1.34,-1.04]],glass,K.glass,[s,0,0]);
            for(const [z,a] of [[-1.37,-1.04],[-.32,-.32],[.84,.32]]) bar([s*.79,.76,z],[s*.65,1.34,a],.061,paint,enamel);
          }
          for(const [z,a] of [[-1.37,-1.04],[.84,.32]]) panel([[-.79,.76,z],[.79,.76,z],[.65,1.34,a],[-.65,1.34,a]],glass,K.glass,[0,1,z]);
          shell(M,g+1.33,1.4,1.48,.075,.06,tone(paint,1.14),-.36);
          box(0,.774,1.42,1.33,.027,.95,IRON,rubber);
          box(0,.86,1.41,.62,.18,.65,IRON,steel);
          for(let j=0;j<4;j++) box(-.21+.14*j,.96,1.41,.055,.04,.51,GALV,steel);
          for(const s of sides) {
            bar([s*.53,.79,1.87],[s*.53,1.59,1.38],.023,IRON);
            box(.821*s,.84,-.35,.147,.105,.217,paint);
          }
          box(0,1.239,1.11,1.42,.048,1.04,tone(paint,.81),enamel,0,-1.05);
          for(let i=0;i<4;i++) box(0,.539+i*.045,2.009,.827,.02,.045,IRON,steel);
          break;
        }
        case 'rideOn': case 'snowThrower': {
          const ride=kind==='rideOn';
          for(const s of sides){
            wheel(M,pt(s*.35,.217,ride?-.41:-.16),[1,0],.217,.15,12,cream);
            if(ride) wheel(M,pt(s*.32,.14,.48),[1,0],.14,.105,10,cream);
          }
          shell(M,g+.18,.621,ride?1.29:.68,.192,.06,paint);
          if(ride){
            turn(0,.043,[[.456,.066],[.478,.119],[.42,.175]]);
            shell(M,g+.362,.55,.66,.326,.074,paint,.345);
            for(let j=0;j<6;j++) box(0,.403+j*.038,.678,.433,.019,.021,BLACK,rubber);
            box(0,.428,-.398,.823,.086,.413);
            box(0,.556,-.387,.424,.111,.363,BLACK,rubber);
            box(0,.71,-.566,.426,.331,.082,BLACK,rubber,0,-.2);
            bar([0,.423,.073],[0,.772,-.052],.045);
            ring(0,.781,-.052,.155,.016,BLACK,rubber);
            bar([-.15,.78,-.05],[.15,.78,-.05]);
          }else{
            box(0,.443,-.1,.434,.281,.412,IRON,rubber);
            box(0,.22,.327,.82,.434,.062);
            box(0,.426,.479,.82,.051,.352);
            for(const s of sides){
              box(s*.4,.214,.487,.024,.427,.359);
              bar([s*.22,.317,-.22],[s*.262,.916,-.794]);
            }
            bar([-.323,.916,-.794],[.323,.916,-.794],.055,BLACK,rubber);
            bar([-.4,.211,.5],[.4,.211,.5],.061);
            tube(M,Array.from({length:29},(_,i)=>pt((i-14)*.027,.216+.142*Math.sin(i*.88),.5+.142*Math.cos(i*.88))),.034,4,IRON);
            turn(0,.239,[[.129,.405],[.092,.514],[.086,.757]],BLACK,rubber);
            roll(M,pt(0,.739,.239),pt(.224,.823,.239),.089,.103,8,BLACK,rubber);
          }
          break;
        }
        case 'leanShed': {
          const drift=.08+.23*age;
          for(const s of sides){
            for(const z of [-.88,.88])bar([1.13*s,0,z],[1.13*s+drift,1.84,z],.102,WOOD,timber);
            for(let i=0;i<9;i++) if(hash(h,i,8)>age*.19)
              bar([s*1.16,0,i*.208-.84],[s*1.16+drift,1.8,i*.208-.84],.195,tone(WOOD,.7+.38*hash(h,i)),timber);
            for(const z of [-.91,.91]) bar([drift,2.29,z],[1.26*s+drift,1.798,z],.095,WOOD,timber);
          }
          for(const z of [-.91,.91]){
            for(let i=-5;i<=5;i++) if(z<0||Math.abs(i)>2)
              bar([i*.208,0,z],[i*.208+drift,2.212-.078*Math.abs(i),z],.201,tone(WOOD,.69+hash(h,i)*.34),timber);
            bar([-1.16+drift,1.78,z],[1.16+drift,1.78,z],.106,WOOD,timber);
          }
          for(let i=0;i<10;i++) for(const s of sides) if(hash(h,i,s)>age*.24)
            box(drift+s*.65,2.064,i*.217-.96,.21,.057,1.46,RUST,K.corrugated,Math.PI/2,-s*.36);
          box(-.28,.795,1.27,.8,1.59,.075,cloth,timber,.73);
          break;
        }
        case 'curbSofa': case 'boxSpring': {
          const bed=kind==='boxSpring';
          if(bed){
            box(0,.124,0,1.98,.246,1.29,tone(cream,.62),canvas);
            box(0,.381,.033,2.016,.269,1.326,cream,canvas,.098);
            for(const z of [-.65,.65]) box(0,.473,.033+z,2.01,.016,.017,tone(cream,.64),canvas,.098);
            for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++)
              turn(i*.34,j*.34,[[.031,.514],[.022,.521]],tone(cream,.61),canvas,6);
            for(let i=0;i<7;i++)box(i*.247-.741,.116,.65,.134,.175,.019,WOOD,timber);
          }else{
            box(0,.192,0,1.96,.317,.82,tone(cloth,.68),canvas);
            for(const s of sides) box(.885*s,.438,0,.219,.438,.878,cloth,canvas);
            for(let i=-1;i<=1;i++){
              box(.513*i,.411-.042*age*(1-Math.abs(i)),.124,.5,.192,.611,tone(cloth,.94+.083*i),canvas,i*.048);
              box(.511*i,.643,-.271,.505,.614,.247,cloth,canvas,0,-.196+i*.082);
              const sag=.042*age*(1-Math.abs(i));
              box(.513*i,.476-sag,.432,.49,.016,.018,tone(cloth,1.35),canvas,i*.048);
              for(const s of sides) box(.513*i+s*.114,.691,-.13,.034,.036,.025,tone(cloth,.43),canvas);
              for(const x of [-.114,.114])turn(.513*i+x,.105,[[.019,.507-.042*age*(1-Math.abs(i))],[.016,.51-.042*age*(1-Math.abs(i))]],tone(cloth,.47),canvas,6);
            }
          }
          break;
        }
        case 'skiff': {
          for(const s of sides){
            wheel(M,pt(s*.873,.261,-.431),[1,0],.261,.133,12,GALV);
            bar([s*.656,.325,-1.71],[0,.31,2.51],.092,GALV);
            bar([s*.66,.331,-1.73],[s*.66,.331,1.06],.068,GALV);
          }
          for(const z of [-1.24,.67]){
            bar([-.71,.325,z],[.71,.325,z],.077,GALV);
            for(const s of sides) bar([s*.49,.33,z],[s*.37,.69,z],.093,WOOD,timber);
          }
          bar([0,.31,2.05],[0,1.07,1.91],.076,GALV);
          bar([-.89,.264,-.431],[.89,.264,-.431],.095);
          const stations=[[-1.74,.71,.98],[.38,.813,1.02],[1.32,.561,1.11],[1.93,.042,1.23]];
          for(let i=1;i<stations.length;i++){
            const [z,w,y]=stations[i-1],[Z,W,Y]=stations[i];
            for(const s of sides){
              panel([[0,.362,z],[w*s,y,z],[W*s,Y,Z],[0,.362,Z]],cream,enamel,[s,-1,0]);
              bar([w*s,y,z],[W*s,Y,Z],.058,paint,enamel);
            }
            panel([[-w*.43,.687,z],[w*.43,.687,z],[W*.43,.687,Z],[-W*.43,.687,Z]],cloth,timber,[0,1,0]);
          }
          panel([[-.71,.98,-1.74],[.71,.98,-1.74],[0,.362,-1.74]],cream,enamel,[0,0,-1]);
          for(const z of [-1,.14,.89])box(0,.902,z,z>.5 ? .99:1.28,.056,.257,WOOD,timber);
          break;
        }
        case 'rimStack':
          for(let j=0;j<3;j++){
            const y=j*.188;
            turn(-.266,0,[[.31,y],[.34,y+.043],[.34,y+.147],[.301,y+.192],[.169,y+.19],[.16,y+.023]],BLACK,rubber);
            for(let i=0;i<10;i++){
              const a=i*TAU/10+j*.19;
              const tread=(u,v)=>[-.266+.341*Math.cos(a+u),y+v,.341*Math.sin(a+u)];
              panel([tread(-.065,.045),tread(.012,.045),tread(.065,.143),tread(-.012,.143)],
                tone(BLACK,1.65),rubber,[Math.cos(a),0,Math.sin(a)]);
            }
            turn(-.266,0,[[.16,y+.123],[.163,y+.142],[.077,y+.138]],GALV,steel);
          }
          wheel(M,pt(.373,.328,.127),[.7,.714],.328,.188,14,IRON);
          break;
        case 'scrapWood':
          for(let j=0;j<3;j++){
            const y=j*.14;
            for(const x of [-.49,0,.49])box(x,y+.05,0,.08,.1,.92,WOOD,timber);
            for(let i=0;i<6;i++)if(hash(h,i,j)>.17*age)
              box(0,y+.12,.162*i-.406,1.22,.039,.132,tone(WOOD,.65+.48*hash(i,j)),timber);
          }
          for(let i=0;i<5;i++)box(0,.453+i*.055,hash(i,h)*.44-.22,1.68-.09*i,.054,.121,WOOD,timber,.55*hash(i,h)-.26);
          break;
        case 'fallenTramp': {
          const edge=(i,r)=>[r*Math.cos(i*TAU/16),.465+.33*Math.cos(i*TAU/16),r*Math.sin(i*TAU/16)];
          for(let i=0;i<16;i++){
            bar(edge(i,1.28),edge(i+1,1.28),.071,paint,enamel);
            if(i!==4&&i!==5)panel([edge(i,1.18),edge(i+1,1.18),[0,.156,0]],BLACK,canvas,[0,1,0]);
            bar(edge(i,1.18),edge(i,1.28),.028,GALV);
            const [x,y,z]=edge(i,1.28);
            if(i%4===0)bar([x,0,z],[x,y,z],.048,GALV);
            if(i%4===2)bar([x,y,z],[x*.61,y+.45+hash(i,h),z*.61],.037,GALV);
          }
          break;
        }
        case 'porcelain':
          turn(-.28,0,[[.173,0],[.123,.157],[.229,.368],[.213,.422],[.164,.421],[.123,.273]],cream);
          box(-.28,.55,-.23,.451,.431,.193,cream);
          box(-.28,.786,-.23,.472,.048,.214,WHITE);
          box(.34,.146,0,.513,.273,.437,cream);
          turn(.34,0,[[.188,.28],[.18,.295]],tone(cream,.58));
          turn(.34,0,[[.033,.295],[.033,.303]],IRON,steel);
          tube(M,[pt(.34,.28,-.179),pt(.34,.45,-.179),pt(.34,.45,-.02)],.021,6,GALV);
          break;
        case 'drumPair': {
          turn(-.239,0,[[.29,0],[.29,.87]],paint);
          for(const y of [.012,.285,.581,.866])turn(-.239,0,[[.302,y],[.302,y+.025]],tone(paint,.76));
          // A peeling hazard diamond follows the tangent of the drum.
          const diamond=(r,z,c)=>panel([[-.239,.432+r,z],[-.239+r,.432,z],[-.239,.432-r,z],[-.239-r,.432,z]],c,canvas,[0,0,1]);
          diamond(.125,.293,cream);
          diamond(.103,.296,[.86,.25,.035]);
          box(-.239,.454,.3,.019,.071,.006,BLACK,rubber);
          box(-.239,.389,.3,.02,.02,.006,BLACK,rubber);
          turn(-.08,0,[[.041,.89],[.041,.919]],IRON,steel);
          turn(.355,0,[[.128,0],[.128,.053],[.168,.12],[.168,.354],[.102,.439],[.057,.451]],cream);
          turn(.355,0,[[.026,.449],[.026,.522]],IRON,steel);
          ring(.355,.539,0,.088,.012,cream,enamel);
          for(const s of sides)bar([.355+s*.085,.414,0],[.355+s*.085,.54,0],.019,cream,enamel);
          break;
        }
        case 'blueTarp': {
          box(0,.373,0,1.38,.74,.96,WOOD,timber);
          const fold=(i,j)=>[(i-4)*.229,[.035,.73,.805,.752,.04][j]+.077*hash(h,i,j),[.79,.534,0,-.56,-.78][j]+.045*Math.sin(i*3)];
          for(let i=0;i<8;i++)for(let j=0;j<4;j++)if(!(j===0&&i===5)){
            panel([fold(i,j),fold(i+1,j),fold(i+1,j+1),fold(i,j+1)],tone([.055,.297,.67],.66+.45*hash(h,i)),canvas,[0,1,2-j]);
          }
          for(const i of [1,7]) for(let j=0;j<4;j++){
            const rope=j=>fold(i,j).map((v,k)=>k===1?v+.021:v);
            bar(rope(j),rope(j+1),.021,cream,canvas);
          }
          for(const s of sides)box(s*.721,.071,.78,.31,.14,.165,CONC,K.concrete);
          break;
        }
        case 'bentLink':
          for(const s of sides)bar([1.19*s,0,0],[1.19*s,1.36,s*.13],.065,GALV);
          for(const s of sides){
            const a=[1.19*s,1.34,s*.13], b=[.135*s,.43,.32];
            bar(a,b,.042,GALV);
            panel([[1.19*s,.02,0],[.135*s,.02,.2],b,a],GALV,K.mesh,[0,0,1]);
          }
          break;
        case 'lobsterGear':
          for(const x of [-.65,-.2,.25]){
            const arch=Array.from({length:7},(_,i)=>pt(x,.116+.321*Math.sin(i*Math.PI/6),.332*Math.cos(i*Math.PI/6)));
            tube(M,arch,.023,5,WOOD,timber);
            panel(arch.map(([a,b,c])=>[a,b-g,c]),GREEN,K.mesh,[1,0,0]);
          }
          for(let i=0;i<=8;i++)box(-.2,.116+.321*Math.sin(i*Math.PI/8),.332*Math.cos(i*Math.PI/8),1,.054,.049,WOOD,timber);
          for(const z of [-.31,.31])box(-.2,.061,z,1,.122,.071,WOOD,timber);
          for(let i=0;i<2;i++)ring(.51,.025+.046*i,0,.214,.026,cream,canvas,10);
          turn(.51,0,[[.061,0],[.103,.111],[.085,.272],[.031,.35]], [.93,.266,.074]);
          turn(.51,0,[[.101,.147],[.098,.193]],cream);
          bar([.51,.34,0],[.51,.586,0],.039,WOOD,timber);
          break;
      }
      finishYard(M,start,g,age);
      // Bake ground splash and fading once, in asset space.
      for(let i=start;i<M.V.length;i+=STRIDE){
        const v=M.V, foot=clamp(1-(v[i+1]-M.base()-g)/.32,0,1);
        for(let j=6;j<=8;j++)v[i+j]=v[i+j]*(1-age*(.28*foot+.09))+.066*age*Math.max(0,v[i+4]);
      }
    }
    for(const kind of Object.keys(SALVAGE)) P[kind]=(M,h,e)=>salvage(M,kind,h,e);
    return P;
  }

  const one = (he, m, hold = 0, more) => [{ x: 0, z: 0, he, m, hold, ...more }];
  /* How each stands and what it weighs (cityworks.js BODY): what is not here stands where it is (the heaps, the bays, a loader, a shed). */
  const BODIES = {
    meter: (h) => (h > .72 ? one([.2, .75, .16], 70, 4) : one([.16, .7, .08], 16, 1.6, { hinge: 1.4 })), fountain: () => one([.28, .5, .28], 120, 5, { round: 1 }), charger: () => one([.16, .8, .1], 60, 4), clock: () => one([.43, 2.2, .14], 180, 7, { hinge: 4.3 }),
    cafe: (h) => { if (h > .35) return one([1.25, 1.18, 1.25], 30); const n = 2 + Math.floor(hash(h, 3) * 2.2), L = [{ x: 0, z: 0, he: [.36, .38, .36], m: 14, hold: 0, round: 1 }]; for (let i = 0; i < n; i++) { const a = i / n * TAU + h * 6; L.push({ x: Math.cos(a) * .68, z: Math.sin(a) * .68, he: [.2, .42, .2], m: 4, hold: 0, name: 'chair' }); } return L; },
    stall: () => one([1.45, 1.2, 1.25], 70, .8), toilet: () => one([.62, 1.25, .62], 85, .6), cabledrum: (h) => one(h < .22 ? [.9, .3, .9] : [.45, .8, .9], 110, .4, { round: 1 }), mixer: () => one([.8, .65, .42], 75, .3),
    clothesline: (h) => one(h < .55 ? [1.25, .98, 1.25] : [1.95, .98, .45], 12, .4), swing: () => one([1.5, 1.05, .95], 45, 1), trampoline: () => one([1.5, .45, 1.5], 50, .4), doghouse: () => one([.52, .44, .65], 25, .4), birdbath: () => one([.36, .4, .36], 70, 1.5), sandbox: () => null,
  };
  const NAMES = { meter: 'parking meter', fountain: 'drinking fountain', charger: 'charging post', clock: 'street clock', cafe: 'café table', stall: 'market stall', toilet: 'portable toilet', cabledrum: 'cable drum', mixer: 'cement mixer', clothesline: 'clothes line', swing: 'swing', trampoline: 'trampoline', doghouse: 'dog house', birdbath: 'bird bath' };
  /* What cannot be walked through (w, depth, height); a heap is climbed, and stands as its own outline. */
  const SOLID = { loader: [6.2, 2.7, 3.1], dome: [17, 17, 11], cabin: [6, 2.45, 2.7], silo: [3, 3, 10], fountain: [.5, .5, .95], charger: [.34, .24, 1.6], clock: [.4, .4, 4], toilet: [1.25, 1.25, 2.3], stall: [2.7, 1.7, 2.3], cabledrum: [.9, 1.5, 1.5], skip: [3.5, 1.75, 1.15], bricks: [1.1, 1, 1.05], bulkbag: (q) => [1 + Math.floor(q.h * 2.99) * 1.05, 1, .9],
    hoarding: (q) => [q.extra && q.extra.l || 4.8, .2, 2.4], shed: [2.4, 1.8, 2.3], woodpile: [1.9, .5, 1], raisedbed: [2.4, 1.1, .3], trampoline: [2.9, 2.9, .8], doghouse: [.85, 1.1, .85], birdbath: [.5, .5, .8], mixer: [1.2, .8, 1.3] };
  // Width, depth, height, display name, optional movable mass (kg).
  const SALVAGE={
    projectAuto:[1.84,4.15,1.74,'project car'],rideOn:[.98,1.38,.91,'riding mower',155],
    leanShed:[3.32,2.68,2.4,'leaning shed'],curbSofa:[2,.92,.96,'sofa',65],
    boxSpring:[2.17,1.62,.53,'mattress',47],skiff:[1.94,5.08,1.25,'boat trailer'],
    snowThrower:[.92,1.65,.98,'snowblower',76],rimStack:[1.45,.92,.69,'tyres and rims',53],
    scrapWood:[1.79,1.04,.74,'pallets',84],fallenTramp:[2.67,2.67,1.12,'collapsed trampoline'],
    porcelain:[1.24,.77,.82,'bathroom salvage',55],drumPair:[1.17,.65,.92,'drum and cylinder',43],
    blueTarp:[1.93,1.82,.9,'tarp pile'],bentLink:[2.47,.73,1.4,'broken fence'],lobsterGear:[1.56,.81,.61,'lobster trap',24]
  };
  for(const [k,[w,d,y,label,m]] of Object.entries(SALVAGE)){
    SOLID[k]=[w,d,y]; NAMES[k]=label;
    if(m) BODIES[k]=()=>one([w/2,y/2,d/2],m);
  }
  const HEAPS = new Set(['heap', 'dirtpile']);
  const specOf = (q) => q.spec || (q.spec = heapSpec(q.h, q.kind === 'heap' ? q.extra : undefined));
  /** The outline of a row of bays: its back wall and the walls between, as one ring, the bays open to the front. */
  function bayRing(h, e) { const n = clamp(e && e.n || 2 + Math.floor(h * 2.2), 1, 4), W = 4, D = 6.4, x0 = -(n * (W + .8) + .8) / 2, zb = -D / 2 - .8, zf = D / 2 - 1.2, R = [[x0, zb]]; for (let i = 0; i <= n; i++) { const a = x0 + i * (W + .8); if (i) R.push([a, -D / 2]); R.push([a, zf], [a + .8, zf]); if (i < n) R.push([a + .8, -D / 2]); } R.push([x0 + n * (W + .8) + .8, zb]); return R; }
  function stand(q, corner) {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), W = (P) => { const r = P.map(([x, z]) => [q.x + x * c - z * s, q.z + x * s + z * c]); r.push(r[0].slice()); return r; };
    // A heap is no wall to one on foot (off: islandtravel.js blocked and touch pass it by), who climbs it (over, face); it is one to a car (wallHit).
    if (HEAPS.has(q.kind)) { const sp = specOf(q), r = sp.reach; return { rings: [W(heapOutline(sp))], works: q.kind, x: q.x, z: q.z, w: 2 * r, depth: 2 * (r - sp.a), height: sp.H, climb: true, off: true }; }
    if (q.kind === 'bays') { const R = bayRing(q.h, q.extra); return { rings: [W(R)], works: 'bays', x: q.x, z: q.z, w: -2 * R[0][0], depth: 7.2, height: 2.4 }; }
    if (q.kind === 'stacker') { const L = (q.extra && q.extra.H || 5.5) / Math.tan(.33); return { rings: [W([[-L / 2 - 1.2, -1.1], [-L / 2 + 1.2, -1.1], [-L / 2 + 1.2, 1.1], [-L / 2 - 1.2, 1.1]])], works: 'stacker', x: q.x - c * L / 2, z: q.z - s * L / 2, w: 2.4, depth: 2.2, height: 2.3 }; }
    let S = SOLID[q.kind]; if (!S) return null; if (typeof S === 'function') S = S(q); const r = corner(q.x, q.z, q.yaw, S[0], S[1]); r.push(r[0].slice()); return { rings: [r], works: q.kind, x: q.x, z: q.z, w: S[0], depth: S[1], height: S[2] };
  }
  /* The heaps near a point, by squares of 24 m; made once for a plan and again when things have been added to it. */
  const INDEX = new WeakMap();
  function heapsNear(plan, x, z) { let ix = INDEX.get(plan); if (!ix || ix.n !== plan.props.length) { ix = { n: plan.props.length, m: new Map() }; for (const q of plan.props) if (HEAPS.has(q.kind)) { const r = specOf(q).reach; for (let i = Math.floor((q.x - r) / 24); i <= Math.floor((q.x + r) / 24); i++) for (let j = Math.floor((q.z - r) / 24); j <= Math.floor((q.z + r) / 24); j++) { const k = i * 100003 + j; if (!ix.m.has(k)) ix.m.set(k, []); ix.m.get(k).push(q); } } INDEX.set(plan, ix); } return ix.m.get(Math.floor(x / 24) * 100003 + Math.floor(z / 24)); }
  function over(plan, x, z) { const L = plan && heapsNear(plan, x, z); if (!L) return 0; let best = 0; for (const q of L) { const dx = x - q.x, dz = z - q.z, sp = specOf(q); if (Math.abs(dx) > sp.reach || Math.abs(dz) > sp.reach) continue; const c = Math.cos(q.yaw), s = Math.sin(q.yaw), h = heapH(sp, dx * c + dz * s, dz * c - dx * s); if (h > best) best = h; } return best; }
  const STEP = .8;
  function face(plan, x, z, up) { const h = over(plan, x, z); if (h - up <= STEP) return null; const e = .25, gx = over(plan, x + e, z) - over(plan, x - e, z), gz = over(plan, x, z + e) - over(plan, x, z - e), l = Math.hypot(gx, gz); return l < 1e-6 ? null : { nx: -gx / l, nz: -gz / l, depth: Math.min(.3, (h - up - STEP) / 2.4 + .02) }; }

  /* ---------------------------------------------------------------------------------------------------- where it goes
   * A YARD is rows of things, from its back to the street: what each row holds is laid out along it until there is no more room. Its kinds:
   * aggregates (sand, gravel and crushed rock in bays and under a stacker), soil (topsoil, chip and sawdust, compost in windrows), a depot
   * (coal, and road salt under a tarpaulin or in a dome), scrap. */
  const reachOf = (e) => { const sp = heapSpec(.5, e); return [2 * sp.reach, 2 * (sp.reach - sp.a)]; };
  const H_ = (m, H, more) => { const e = { m, H, ...more }, [w, d] = reachOf(e); return { k: 'heap', w, d, e }; };
  const ROWS = {
    aggregate: (u, big) => [[{ k: 'bays', w: 15.2, d: 9.5, e: { n: 3, m: ['sand', 'gravel', 'crushed'] }, turn: Math.PI }, big ? { k: 'bays', w: 10.4, d: 9.5, e: { n: 2, m: [u(1) < .5 ? 'cobble' : 'topsoil', 'sand'] }, turn: Math.PI } : null, { k: 'silo', w: 4, d: 4 }, { k: 'pipestack', w: 3.6, d: 2 }],
      [big ? { k: 'stack', m: u(2) < .5 ? 'crushed' : 'gravel', H: 3.6 + u(3), L: 7 + 4 * u(4) } : null, H_('sand', 2.4 + u(5), { bite: -1.3 - .5 * u(6) }), H_(u(7) < .5 ? 'gravel' : 'crushed', 2 + u(8))],
      [{ k: 'cabin', w: 6.6, d: 3 }, { k: 'toilet', w: 1.6, d: 1.6 }, { k: 'loader', w: 3.2, d: 6.6, turn: Math.PI / 2 }, { k: 'bulkbag', w: 3.4, d: 1.4 }, H_('cobble', 1.3 + .5 * u(9)), { k: 'bricks', w: 2.6, d: 1.4 }]],
    soil: (u, big) => [[{ k: 'bays', w: 15.2, d: 9.5, e: { n: 3, m: ['topsoil', 'chip', 'compost'] }, turn: Math.PI }, H_('sawdust', 2 + u(1)), big ? H_('chip', 2.6 + u(2), { bite: -1.5 }) : null],
      [H_('compost', 1.5 + .3 * u(3), { L: big ? 15 : 9, s: 1 }), H_('topsoil', 2.2 + u(4), { bite: -1.2 - .6 * u(5) })], [H_('compost', 1.4 + .3 * u(6), { L: big ? 15 : 9, s: 2 }), big ? H_('fill', 1.8 + u(7)) : null],
      [{ k: 'cabin', w: 6.6, d: 3 }, { k: 'loader', w: 3.2, d: 6.6, turn: Math.PI / 2 }, { k: 'bulkbag', w: 3.4, d: 1.4 }, { k: 'bricks', w: 2.6, d: 1.4 }, { k: 'bulkbag', w: 3.4, d: 1.4 }, { k: 'toilet', w: 1.6, d: 1.6 }]],
    depot: (u, big) => [[big && u(1) < .6 ? { k: 'dome', w: 18, d: 18 } : H_('salt', 3 + u(2), { tarp: 1 }), H_('salt', 2 + u(5), { bite: -1.4 - .4 * u(6) }), { k: 'loader', w: 3.2, d: 6.6, turn: Math.PI / 2 }, { k: 'cabin', w: 3, d: 6.6, turn: Math.PI / 2 }, { k: 'toilet', w: 1.6, d: 1.6 }],
      [big ? { k: 'stack', m: 'coal', H: 3.2 + u(3), L: 7 + 4 * u(4) } : H_('coal', 2.8 + u(3), { L: 4 }), H_('coal', 2.2 + u(7), { bite: -1.7 + .4 * u(8) }), H_('gravel', 1.8 + u(9))], [{ k: 'container', w: 6.6, d: 3 }, { k: 'bricks', w: 2.6, d: 1.4 }, { k: 'bulkbag', w: 3.4, d: 1.4 }, { k: 'bricks', w: 2.6, d: 1.4 }]],
    scrap: (u, big) => [[H_('scrap', 2.6 + u(1), { L: big ? 7 : 3 }), H_('scrap', 2 + u(2)), big ? { k: 'container', w: 6.6, d: 3 } : null], [H_('rubble', 1.6 + u(3)), { k: 'skip', w: 3.9, d: 2.2 }, H_('scrap', 1.5 + u(4), { bite: -1.5 }), { k: 'skip', w: 3.9, d: 2.2 }],
      [{ k: 'cabin', w: 6.6, d: 3 }, { k: 'loader', w: 3.2, d: 6.6, turn: Math.PI / 2 }, { k: 'cabledrum', w: 1.9, d: 1.9 }, { k: 'cabledrum', w: 1.9, d: 1.9 }, { k: 'bricks', w: 2.6, d: 1.4 }, { k: 'cabledrum', w: 1.9, d: 1.9 }]],
  };
  function place(X) {
    const { S, seed, zone, roadGap, nearB, near, take, dry, ground, props: list, roads, buildings, sites, fx } = X, amount = Math.min(1.5, (S.furniture ?? 60) / 60), out = { yards: [] }; if (!(amount > 0)) return out;
    const sd = (seed % 9973) * .37, U = (a, b = 0, c = 0) => hash(a + sd, b, c + 500); // these draws are this file's own
    const inSite = (x, z, m) => (sites || []).some((s) => { const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return Math.abs(dx * c + dz * n) < s.w / 2 + m && Math.abs(dz * c - dx * n) < s.d / 2 + m; });
    const set = (kind, x, z, yaw, r, h, extra, gap = .3) => { if (!dry(x, z) || nearB(x, z, gap) || near(x, z, r) || roadGap(x, z) < gap) return null; take(x, z, r); const q = { kind, x, z, yaw, h, extra }; list.push(q); return q; };
    const along = (r, f) => { for (let i = 1, s = 0; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > .01) f(a, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l, s); s += l; } };

    /* YARDS OF STOCKPILES, on open level ground beside a street of the industrial quarter, the port, or ground nobody has built on. */
    const WHERE = { industrial: .42, port: .42, vacant: .14 }, SIZES = [[50, 38], [38, 28], [26, 19]];
    const fits = (x, z, yaw, w, d) => { const c = Math.cos(yaw), n = Math.sin(yaw); let lo = Infinity, hi = -Infinity; for (let u = -w / 2; u <= w / 2 + .01; u += w / 10) for (let v = -d / 2; v <= d / 2 + .01; v += d / 7) { const px = x + u * c - v * n, pz = z + u * n + v * c; if (!dry(px, pz) || roadGap(px, pz) < 3 || nearB(px, pz, 2.5) || near(px, pz, 1.4) || inSite(px, pz, 6)) return false; const y = ground(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo < 1.3 + w / 30; };
    function yard(x, z, yaw, w, d, type, k) {
      const c = Math.cos(yaw), n = Math.sin(yaw), u = (i) => U(k, i, 7), big = w > 40, sc = w > 40 ? 1 : w > 30 ? .85 : .7, rows = ROWS[type](u, big), at = (a, b) => [x + a * c - b * n, z + a * n + b * c], Y = { x, z, yaw, w, d, type, zone: zone(x, z), n: 0 }; let v = d / 2 - .5;
      for (const row of rows) for (const q of row) { if (!q || sc === 1) continue; if (q.k === 'stack') q.H *= sc; else if (q.k === 'heap') { q.e.H *= sc; if (q.e.L) q.e.L *= sc; [q.w, q.d] = reachOf(q.e); } } // a small yard has small heaps
      for (const row of rows) { const room = v + d / 2 + .01, L = row.filter(Boolean).map((q) => (q.k === 'stack' ? { ...q, d: 2 * heapSpec(.5, { m: q.m, H: q.H, L: q.L }).reach - q.L } : q)).filter((q) => q.d <= room); if (!L.length) continue; const deep = Math.max(...L.map((q) => q.d)); let a = -w / 2 + .5 + 2 * u(L.length + rows.indexOf(row));
        for (const q of L) { const hh = u(20 + Y.n + a);
          if (q.k === 'stack') { const e = { m: q.m, H: q.H, L: q.L, bite: (hh - .5) * 1.1 }, sp = heapSpec(hh, e), T = q.H + 1.3, Ls = T / Math.tan(.33), tot = Ls + q.L + (sp.reach - sp.a) - 1; if (a + tot > w / 2) continue; const vv = v - deep / 2; // a stacker, and the ridge under its head
            const [sx, sz] = at(a + Ls / 2, vv), [hx, hz] = at(a + Ls + q.L / 2 - 1, vv); list.push({ kind: 'stacker', x: sx, z: sz, yaw, h: hh, extra: { H: T } }, { kind: 'heap', x: hx, z: hz, yaw, h: hh, extra: e }); for (let t = 0; t <= tot; t += 4) take(...at(a + t, vv), 3.5); Y.n += 2; a += tot + 1.5; continue; }
          if (a + q.w > w / 2 + .01) continue; const [px, pz] = at(a + q.w / 2, v - (q.k === 'heap' ? deep / 2 : q.d / 2)), r = Math.min(q.w, q.d) / 2; if (q.k === 'heap' && q.e.bite !== undefined && q.e.L) q.e.bite = (hh - .5) * 1.1;
          list.push({ kind: q.k, x: px, z: pz, yaw: yaw + (q.turn || 0), h: hh, extra: q.e }); Y.n++; for (let t = r; t <= q.w - r + .01; t += Math.max(2, r)) take(...at(a + t, v - (q.k === 'heap' ? deep / 2 : q.d / 2)), r + .3);
          if (q.k === 'heap' && q.e.m === 'compost' && fx && hh < .6) { const [fx_, fz_] = at(a + q.w / 2, v - deep / 2); fx.push({ kind: 'steam', x: fx_, z: fz_, y: q.e.H * .9 }); }
          a += q.w + 1.2 + 1.5 * u(40 + Y.n); }
        v -= deep + 1.6; }
      out.yards.push(Y);
    }
    roads.forEach((r, ri) => { if (r.bridge) return; let next = 30 + 60 * U(ri, 1), k = 0; along(r, (a, dx, dz, l, s) => { while (next < s + l) {
      const t = next - s, side = U(ri, k, 2) < .5 ? 1 : -1, h = U(ri, k++, 3); next += 46 + 40 * h;
      for (const [w, d] of SIZES) { const o = r.half + 6 + d / 2, x = a[0] + dx * t - dz * o * side, z = a[1] + dz * t + dx * o * side, zn = zone(x, z), p = WHERE[zn]; if (!p || h > p * amount) break;
        if (out.yards.some((y) => Math.hypot(y.x - x, y.z - z) < 150 + 60 * U(ri, k, 5)) || !fits(x, z, Math.atan2(dz, dx), w, d)) continue;
        yard(x, z, Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI), w, d, zn === 'port' ? pick(['depot', 'aggregate', 'depot', 'scrap'], U(ri, k, 4)) : zn === 'vacant' ? pick(['soil', 'aggregate', 'scrap'], U(ri, k, 4)) : pick(['aggregate', 'soil', 'scrap', 'aggregate', 'depot'], U(ri, k, 4)), ri * 31 + k); break; }
    } }); });

    /* A BUILDER'S PILE where a street is being mended (cityworks.js works): sand or stone on the pavement behind it, bags, bricks, a mixer. */
    for (const q of list.slice()) { if (q.kind !== 'works' || U(q.x, q.z, 11) > .85) continue; const bx = Math.sin(q.yaw), bz = -Math.cos(q.yaw), ax = Math.cos(q.yaw), az = Math.sin(q.yaw), h = U(q.x, q.z, 12), at = (a, b) => [q.x + ax * a + bx * b, q.z + az * a + bz * b];
      const m = pick(['sand', 'gravel', 'crushed', 'fill'], h), e = { m, H: .9 + .5 * U(q.x, q.z, 13) }, [px, pz] = at(-1 + 2 * h, 4.6); if (roadGap(px, pz) > heapSpec(.5, e).reach * .8) set('heap', px, pz, q.yaw + h * 6, heapSpec(.5, e).reach, U(q.x, q.z, 14), e, 1);
      [['mixer', 3.4, 3.4, .9], ['bulkbag', -3.6, 3.3, 1.2], ['bricks', 5.6, 3.2, 1], ['toilet', -6.4, 3.4, .9], ['cabledrum', 7.6, 3.3, 1]].forEach(([kind, a, b, r], i) => { if (U(q.x, q.z, 15 + i) < .55) { const [x, z] = at(a, b); if (roadGap(x, z) > 1.3) set(kind, x, z, q.yaw + (kind === 'mixer' ? 1.2 : (U(q.x, i, 16) - .5) * .4), r, U(q.x, q.z, 17 + i), undefined, .5); } }); }

    /* WHERE A BUILDING IS COMING DOWN OR GOING UP: rubble and a skip beside a ruin; a scaffold up the front of some that are shut, and of a few that
     * are being done up, with a hoarding, a skip and a toilet for the men. */
    buildings.forEach((b, n) => { if (!b.w || b.part || b.minHeight || b.w < 6 || b.depth < 5) return; const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), h = U(n, 21), f = roadGap(b.x - uz * (b.depth / 2 + 5), b.z + ux * (b.depth / 2 + 5)) <= roadGap(b.x + uz * (b.depth / 2 + 5), b.z - ux * (b.depth / 2 + 5)) ? 1 : -1, at = (u, v) => [b.x + ux * u - uz * v * f, b.z + uz * u + ux * v * f]; // f: the side the street is on; v: out from the middle, toward it
      if (b.derelict === 2 && h < .7 * amount) { const e = { m: 'rubble', H: 1 + .8 * U(n, 22) }, [x, z] = at((U(n, 23) - .5) * b.w * .5, -(b.depth / 2 + 2.6)); if (roadGap(x, z) > 3.5) set('heap', x, z, A + h * 5, heapSpec(.5, e).reach * .8, U(n, 24), e, .2); const [sx, sz] = at(b.w / 2 + 1.6, 0); if (roadGap(sx, sz) > 2.5) set('skip', sx, sz, A + Math.PI / 2, 1.6, U(n, 25), undefined, .6); return; }
      const p = b.derelict === 1 ? .22 : b.derelict ? 0 : ({ centre: .02, market: .025, residential: .012, civic: .015, industrial: .01 }[b.district] || 0); if (h > p * amount || (b.height || 0) < 5 || (b.height || 0) > 40 || !b.rings || !b.rings[0] || b.rings[0].length !== 5) return;
      const W = Math.min(Math.floor((b.w - .4) / 2.4) * 2.4, 12), [x, z] = at(0, b.depth / 2 + .04), [ox, oz] = at(0, b.depth / 2 + 1.5), yaw = Math.atan2(uz * f, ux * f); if (W < 2.4 || roadGap(ox, oz) < .7) return; for (let t = -W / 2 + .6; t <= W / 2; t += 1.2) if (near(...at(t, b.depth / 2 + .8), .5)) return;
      for (let t = -W / 2 + .6; t <= W / 2; t += 1.2) take(...at(t, b.depth / 2 + .8), .7); list.push({ kind: 'scaffold', x, z, yaw, h: U(n, 26), extra: { w: W, h: Math.min(b.height || 6, 10) } });
      const [sx, sz] = at(-W / 2 - 2.6, b.depth / 2 + 1.3); if (U(n, 27) < .6 && roadGap(sx, sz) > .6) set('skip', sx, sz, yaw, 1.7, U(n, 28), undefined, .5); const [tx, tz] = at(W / 2 + 1.3, b.depth / 2 + 1); if (U(n, 29) < .5 && roadGap(tx, tz) > .6) set('toilet', tx, tz, yaw, .8, U(n, 30), undefined, .4); });

    /* MORE ALONG THE KERB, by the quarter: meters, chargers, a fountain, a clock; tables and stalls against the shop fronts; what a site leaves out. */
    const MORE = { centre: ['meter', 'cafe', 'charger', 'cafe', 'clock', 'fountain', 'cafe', 'meter', 'stall'], market: ['stall', 'cafe', 'stall', 'cafe', 'fountain', 'stall'], civic: ['fountain', 'charger', 'clock', 'meter', 'fountain', 'cafe'], park: ['fountain', 'fountain', 'toilet'], residential: ['charger', 'skip', 'fountain', 'meter'], industrial: ['cabledrum', 'toilet', 'bulkbag', 'skip', 'bricks'], port: ['cabledrum', 'cabledrum', 'toilet', 'skip'] };
    const EVERY = { centre: 44, market: 30, civic: 55, park: 95, residential: 700, industrial: 170, port: 140 }, OFF = { meter: .55, charger: .6, fountain: .7, clock: .7, cafe: 3, stall: 3.2, skip: 1.9, toilet: 1.6, cabledrum: 1.7, bulkbag: 1.7, bricks: 1.6 }, RAD = { meter: .25, charger: .3, fountain: .45, clock: .4, cafe: 1.25, stall: 1.6, skip: 1.8, toilet: .8, cabledrum: .9, bulkbag: 1.6, bricks: 1 };
    roads.forEach((r, ri) => { if (r.bridge) return; let next = (5 + 60 * U(ri, 31)) / amount, k = 0; along(r, (a, dx, dz, l, s) => { while (next < s + l) {
      const t = next - s, side = U(ri, k, 32) < .5 ? 1 : -1, x = a[0] + dx * t, z = a[1] + dz * t, h = U(ri, k++, 33), d = zone(x - dz * (r.half + 4) * side, z + dx * (r.half + 4) * side), L = MORE[d]; next += (EVERY[d] || 120) * (.55 + .9 * h) / amount; if (!L) continue;
      const kind = pick(L, U(ri, k, 34)), o = r.half + OFF[kind], px = x - dz * o * side, pz = z + dx * o * side, front = kind === 'cafe' || kind === 'stall'; if (roadGap(px, pz) < OFF[kind] - .3 || front && (!nearB(px, pz, 7) || nearB(px, pz, 1.3))) continue;
      set(kind, px, pz, Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0), RAD[kind], U(ri, k, 35), undefined, .35);
    } }); });

    /* MORE BEHIND THE HOUSES: a line of washing, a shed, a bed of vegetables, a swing, a trampoline, a stack of logs, somewhere for the dog. */
    const YARD = ['clothesline', 'shed', 'raisedbed', 'swing', 'clothesline', 'trampoline', 'woodpile', 'doghouse', 'birdbath', 'sandbox', 'raisedbed', 'shed'], ROOM = { clothesline: 1.5, shed: 1.7, raisedbed: 1.4, swing: 1.8, trampoline: 1.7, woodpile: 1.5, doghouse: .9, birdbath: .5, sandbox: 1.2 };
    buildings.forEach((b, n) => { if (!b.w || b.part || b.minHeight || (b.height || 0) > 12 || b.w < 5 || b.depth < 5 || b.district !== 'residential' || b.derelict || U(n, 41) > .4 * amount) return;
      const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), f = roadGap(b.x - uz * (b.depth / 2 + 5), b.z + ux * (b.depth / 2 + 5)) <= roadGap(b.x + uz * (b.depth / 2 + 5), b.z - ux * (b.depth / 2 + 5)) ? -1 : 1, many = 1 + Math.floor(U(n, 42) * 1.6);
      for (let k = 0; k < many; k++) { const kind = pick(YARD, U(n, k, 43)), u = (U(n, k, 44) - .5) * Math.max(1, b.w - 1), v = b.depth / 2 + ROOM[kind] + .6 + 3.6 * U(n, k, 45), x = b.x + ux * u - uz * v * f, z = b.z + uz * u + ux * v * f; if (roadGap(x, z) < 4.6) continue; set(kind, x, z, A + (f > 0 ? 0 : Math.PI) + (kind === 'shed' || kind === 'woodpile' || kind === 'raisedbed' ? 0 : (U(n, k, 46) - .5) * 1.2), ROOM[kind], U(n, k, 47), undefined, .5); } });
    return out;
  }
  return { SALVAGE, props, BODIES, NAMES, SOLID, HEAPS, MAT, STEP, stand, place, over, face, heapSpec, heapH, heapOutline, hash };
});
