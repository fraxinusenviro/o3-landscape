/* OZONE — RURAL BUILDINGS, BUILT AND DRAWN (4.14): what ruralgen.js describes, as geometry, and the stuff it is made of, as GLSL.
 *
 * osm.js buildMesh hands every building that has `rural` to mesh() here, with its own tools (T), so a country building is in the
 * same mesh as its neighbours and is drawn by the same shader (buildings.js), wherever that is. Unlike a town's wall, whose
 * windows are painted by the shader, these are modelled: a wall is as thick as what it is built of, with its openings cut
 * through and the window set back in the reveal; a timber frame stands proud of its plaster, its studs clear of the windows; logs,
 * poles and bamboo are round. Roofs are of two sorts:
 *
 *   SOFT    thatch, palm, brush, turf: one swelling surface over the whole roof (a height over its plan, its hips and ridge
 *           rounded into each other, lifted over an eyebrow dormer), as thick as it is, with a cut or hanging edge
 *   CRISP   tile, slate, slabs, shakes, iron, boards: flat planes with a little sag, bargeboards, rafter ends, a capped ridge
 *
 * A wall always rises to the underside of its roof, wherever it stands (U below), so gables, half-hips and raised eaves need no case
 * of their own. In here a building is measured from its own floor: s along the front, y up, t away from it.
 *
 *   OzoneRuralKit.mesh(T, b, G)   b: a building of ruralgen.js; G: { ground(x, z), gmin, gmax, gmean, scale, k (its seed, 0–1) }
 *   OzoneRuralKit.GLSL, CALL      the materials (parts 10 + SKIN.thatch … SKIN.pane), and where buildings.js calls them
 * A vertex of these parts carries where it is on its surface in metres (along, up), and its kind + its age (0–0.98).
 * UMD: window.OzoneRuralKit / require('./ruralkit.js'). No DOM. */
(function (root, factory) {
  const B = typeof module === 'object' && module.exports ? require('./buildgen.js') : root.OzoneBuildGen, R = typeof module === 'object' && module.exports ? require('./ruralgen.js') : root.OzoneRuralGen, m = factory(B, R);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneRuralKit = m;
})(typeof self !== 'undefined' ? self : this, function (B, R) {
  'use strict';
  const SKIN = { thatch: 23, daub: 24, masonry: 25, timber: 26, tile: 27, pane: 28 };
  const THATCH = 10 + SKIN.thatch, DAUB = 10 + SKIN.daub, STONE = 10 + SKIN.masonry, TIMBER = 10 + SKIN.timber, TILE = 10 + SKIN.tile, PANE = 10 + SKIN.pane;
  // The kinds of each, as the shader numbers them.
  const TH = { straw: 0, ends: 1, crest: 2, palm: 3, brush: 4, turf: 5, strands: 6 }, MA = { rubble: 0, dry: 1, coursed: 2, brick: 3, dressed: 4, boulder: 5 }, TI = { beam: 0, upright: 1, lap: 2, pole: 3, bamboo: 4, wattle: 5, mat: 6, end: 7, striped: 8 }, RO = { slate: 0, clay: 1, slab: 2, shakes: 3, tin: 4, cap: 5, boards: 6 }, PA = { lead: 0, panes: 1, plain: 2, open: 3 };
  const WOOD = { dark: [.205, .148, .105], brown: [.33, .235, .155], silver: [.44, .405, .35], tar: [.085, .08, .078], pine: [.56, .36, .19], drift: [.55, .5, .43], white: [.9, .9, .87] };
  const ROCK = { grey: [.52, .51, .48], honey: [.72, .61, .42], red: [.56, .34, .26], dark: [.27, .27, .28], pale: [.68, .67, .65] };
  const COVER = { straw: [[.72, .57, .32], [.45, .40, .32]], palm: [[.60, .48, .29], [.46, .41, .34]], brush: [[.40, .30, .19], [.33, .29, .24]], turf: [[.33, .44, .17], [.38, .42, .19]], slate: [[.33, .36, .41], [.37, .38, .38]], clay: [[.64, .33, .20], [.48, .29, .21]], slab: [[.60, .55, .45], [.47, .46, .41]], shakes: [[.52, .38, .25], [.47, .45, .41]], tin: [[.62, .64, .65], [.50, .42, .36]], boards: [[.50, .40, .29], [.47, .45, .41]] };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, mixC = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), dim = (c, k) => c.map((v) => clamp(v * k, 0, 1));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const hash2 = (i, j) => { let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  /** Smooth noise, -1 to 1. */
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return 2 * mix(mix(hash2(i, j), hash2(i + 1, j), a), mix(hash2(i, j + 1), hash2(i + 1, j + 1), a), b) - 1; };
  const smin = (a, b, k) => { if (!Number.isFinite(b)) return a; const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); }, smax = (a, b, k) => -smin(-a, -b, k);
  /** From a to b in steps no longer than d, with every one of `keep` between them in it. */
  function lines(a, b, d, keep = []) { const K = [a, ...keep.filter((v) => v > a + .004 && v < b - .004).sort((x, y) => x - y), b], out = [a]; for (let i = 1; i < K.length; i++) { const w = K[i] - K[i - 1]; if (w < .003) continue; const n = Math.max(1, Math.ceil(w / d - 1e-6)); for (let k = 1; k <= n; k++) out.push(K[i - 1] + w * k / n); } return out; }

  function mesh(T, b, G) {
    const p = b.rural, lv = R.levels(p), r = B.random(Math.round(p.seed * 7907 + 101)), age = p.age / 100, AG = Math.min(.98, age), rd = T.rrd ?? T.rd, lite = rd < 1, fineK = rd > 1 ? 1 : lite ? 2.6 : 1.7, sy = G.scale || 1, sd0 = (p.seed % 977) * 1.37;
    const W = p.width, D = p.depth, hw = W / 2, hd = D / 2, round = p.plan === 'round', across = p.ridge === 'across', two = p.floors > 1, J = two ? p.jetty / 100 : 0, soft = p.soft, { h1, e, tn, tv } = lv, ov = p.eave / 100, raise = p.raise / 100;
    const wood = mixC(WOOD[p.wood], p.wood === 'white' || p.wood === 'tar' ? WOOD[p.wood] : [.43, .41, .37], age * .35), C = hex(b.colour) || [.8, .78, .7], paint = hex(B.hsl(p.phue, p.ptone, p.plight)), stoneWall = (w) => w === 'rubble' || w === 'coursed' || w === 'drystone', rock = stoneWall(p.walls) ? C : ROCK[p.stone];
    const cov = dim(mixC(COVER[p.cover][0], COVER[p.cover][1], clamp(age * 1.15, 0, 1)), .94 + .12 * r());
    // Where its floor is: clear of the ground under all of it. On stilts, clear of the highest; else as osm.js sets a house.
    const floor = (p.base === 'stilts' ? G.gmax : Math.max(G.gmin, Math.min(G.gmax, G.gmean + .5))) + raise, down = G.gmin - .35 - floor;
    const f = b.front || [0, -1], fl = Math.hypot(f[0], f[1]) || 1, ux = -f[1] / fl, uz = f[0] / fl, vx = -f[0] / fl, vz = -f[1] / fl, o = b.at || (() => { const q = b.rings[0]; let x = 0, z = 0; for (let i = 0; i < q.length - 1; i++) { x += q[i][0]; z += q[i][1]; } return [x / (q.length - 1), z / (q.length - 1)]; })();
    const gy = (s, t) => (G.ground(o[0] + ux * s + vx * t, o[1] + uz * s + vz * t) - floor) / sy;

    /* ------------------------------------------------------------ putting it down */
    const put = (P, N, c, part, u, v, w) => T.raw(o[0] + ux * P[0] + vx * P[2], floor + P[1] * sy, o[1] + uz * P[0] + vz * P[2], ux * N[0] + vx * N[2], N[1], uz * N[0] + vz * N[2], c, part, ...(part === 10 ? [0, .3, 0] : [u, v, w])); // on plain paint (part 10) those three are its glow and gloss, not a place
    const tri = (A, B2, C2, N, i, j, k) => { const g = crs(sub(B2, A), sub(C2, A)); if (dot(g, g) < 1e-12) return; if (dot(g, N) >= 0) T.idx(i, j, k); else T.idx(i, k, j); };
    /** A flat face of three or four corners, looking along `out`; uv: a corner's place on the surface (else from its own plane). */
    function flat(P, out, c, part, w, uv) {
      let n = nrm(crs(sub(P[1], P[0]), sub(P[2], P[0]))); if (P.length > 3 && !(Math.abs(dot(n, n) - 1) < .01)) n = nrm(crs(sub(P[2], P[0]), sub(P[3], P[0]))); if (dot(n, out) < 0) n = n.map((v) => -v);
      const t1 = Math.abs(n[1]) > .98 ? [1, 0, 0] : nrm([-n[2], 0, n[0]]), t2 = crs(t1, n), sg = t2[1] < 0 ? -1 : 1, ix = P.map((q, i) => { const a = uv ? uv[i] : [dot(q, t1), dot(q, t2) * sg]; return put(q, n, c, part, a[0], a[1], w); });
      tri(P[0], P[1], P[2], n, ix[0], ix[1], ix[2]); if (P.length > 3) tri(P[0], P[2], P[3], n, ix[0], ix[2], ix[3]);
    }
    /** A squared timber from a to b, wd wide and ht deep (ht along `up`), its grain along it. */
    function beam(a, z, wd, ht, c, up = [0, 1, 0], kind = TI.beam, part = TIMBER, ends = true) {
      const d = nrm(sub(z, a)); let S = crs(d, up); if (dot(S, S) < 1e-6) S = crs(d, [1, 0, .01]); S = nrm(S); const U = nrm(crs(S, d)), L = Math.hypot(...sub(z, a)), w = kind + AG, u0 = r() * 20, q = (P, i, j) => add(add(P, S, i * wd / 2), U, j * ht / 2);
      const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]], N = [U.map((v) => -v), S, U, S.map((v) => -v)];
      for (let i = 0; i < 4; i++) { const A = Q[i], E = Q[(i + 1) % 4], m = i % 2 ? ht : wd; flat([q(a, ...A), q(z, ...A), q(z, ...E), q(a, ...E)], N[i], c, part, w, [[u0, 0], [u0 + L, 0], [u0 + L, m], [u0, m]]); }
      if (ends) { const ew = (part === TIMBER ? TI.end : kind) + AG; flat(Q.map((k) => q(a, ...k)), d.map((v) => -v), c, part, ew); flat(Q.map((k) => q(z, ...k)), d, c, part, ew); }
    }
    /** A round one: a pole, a log, a shaft. cap: its end at b shut. */
    function pole(a, z, r0, r1, n, c, kind, part = TIMBER, caps = 1) {
      const d = nrm(sub(z, a)), S = nrm(Math.abs(d[1]) > .9 ? crs(d, [1, 0, 0]) : crs(d, [0, 1, 0])), U = crs(S, d), L = Math.hypot(...sub(z, a)), w = kind + AG, u0 = r() * 20, ring = (P, rr) => { const q = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI, N = add(S.map((v) => v * Math.cos(t)), U, Math.sin(t)); q.push([add(P, N, rr), N, t * Math.max(r0, r1)]); } return q; };
      const A = ring(a, r0), E = ring(z, r1), ia = A.map((q) => put(q[0], q[1], c, part, u0, q[2], w)), ie = E.map((q) => put(q[0], q[1], c, part, u0 + L, q[2], w));
      for (let i = 0; i < n; i++) { const N = add(A[i][1], A[i + 1][1]); tri(A[i][0], E[i][0], E[i + 1][0], N, ia[i], ie[i], ie[i + 1]); tri(A[i][0], E[i + 1][0], A[i + 1][0], N, ia[i], ie[i + 1], ia[i + 1]); }
      const cap = (P, Q, N) => { const w2 = (part === TIMBER ? TI.end : kind) + AG, m = put(P, N, c, part, 0, 0, w2), ix = Q.slice(0, n).map((q) => { const v = sub(q[0], P); return put(q[0], N, c, part, dot(v, S), dot(v, U), w2); }); for (let i = 0; i < n; i++) tri(P, Q[i][0], Q[(i + 1) % n][0], N, m, ix[i], ix[(i + 1) % n]); };
      if (caps & 1) cap(z, E, d); if (caps & 2) cap(a, A, d.map((v) => -v));
    }
    const rope = (P, rr, c, kind = TI.pole, part = TIMBER, n = 4) => { for (let i = 1; i < P.length; i++) pole(P[i - 1], P[i], rr, rr, n, c, kind, part, i === P.length - 1 ? 1 : 0); };
    /** A stone, or a pot: a lump about P, its three half-measures. */
    function lump(P, a, h, c, part = STONE, kind = MA.boulder, n = 6) { const rows = [[0, -1], [.8, -.55], [1, .1], [.7, .72], [0, 1]], V = rows.map(([q, y], j) => { const R2 = []; for (let i = 0; i <= n; i++) { const t = (i % n) / n * 2 * Math.PI, k = q * (1 + .16 * noise(i % n * 3.1 + P[0] * 9, j * 2.3 + P[2] * 7)), N = nrm([Math.cos(t) * q / a, y / h, Math.sin(t) * q / a]); R2.push([[P[0] + Math.cos(t) * k * a, P[1] + y * h, P[2] + Math.sin(t) * k * a], put([P[0] + Math.cos(t) * k * a, P[1] + y * h, P[2] + Math.sin(t) * k * a], N, c, part, t * a, y * h, kind + AG), N]); } return R2; });
      for (let j = 1; j < V.length; j++) for (let i = 0; i < n; i++) { const [A, E, F, H] = [V[j - 1][i], V[j - 1][i + 1], V[j][i + 1], V[j][i]], N = add(A[2], F[2]); tri(A[0], E[0], F[0], N, A[1], E[1], F[1]); tri(A[0], F[0], H[0], N, A[1], F[1], H[1]); } }
    /** An upright block, narrowing from a rectangle [s0, s1, t0, t1] at y0 to another at y1. */
    function block(q0, q1, y0, y1, c, part, kind, top = true) {
      const K = (q, y) => [[q[0], y, q[2]], [q[1], y, q[2]], [q[1], y, q[3]], [q[0], y, q[3]]], A = K(q0, y0), E = K(q1, y1), N = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]]; let u = 0;
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, l = Math.hypot(A[j][0] - A[i][0], A[j][2] - A[i][2]); flat([A[i], A[j], E[j], E[i]], N[i], c, part, kind + AG, [[u, y0], [u + l, y0], [u + l, y1], [u, y1]]); u += l; }
      if (top) flat(E, [0, 1, 0], c, part, kind + AG);
    }

    /* ------------------------------------------------------------ walls
     * A run of wall: at(x) → where its face is x metres along it, and the way it looks. */
    const line = (side, a, d, n, L) => ({ side, L, x0: 0, x1: L, flat: true, d, n, a, at: (x) => [a[0] + d[0] * x, a[1] + d[1] * x, n[0], n[1]] });
    /** The runs of a rectangle's sides (front, right, back, left, each from the left as seen from outside), its corners rounded to rc. */
    function runs(q, rc, want) {
      const [s0, s1, t0, t1] = q, w = s1 - s0, d = t1 - t0, L = [line('front', [s0, t0], [1, 0], [0, -1], w), line('right', [s1, t0], [0, 1], [1, 0], d), line('back', [s1, t1], [-1, 0], [0, 1], w), line('left', [s0, t1], [0, -1], [-1, 0], d)], out = [];
      for (let i = 0; i < 4; i++) { const a = L[i], z = L[(i + 1) % 4]; if (want && !want.includes(a.side)) continue; out.push(a); const near = !want || want.includes(z.side); if (rc > 0) { const pre = L[(i + 3) % 4]; if (!want || want.includes(pre.side)) a.x0 = rc; if (near) a.x1 = a.L - rc; }
        if (rc > 0 && near) { const c = a.at(a.L - rc), ce = [c[0] - a.n[0] * rc, c[1] - a.n[1] * rc], l = Math.PI / 2 * rc; out.push({ side: 'bend', L: l, x0: 0, x1: l, bend: true, at: (x) => { const t = x / rc, n = [a.n[0] * Math.cos(t) + z.n[0] * Math.sin(t), a.n[1] * Math.cos(t) + z.n[1] * Math.sin(t)]; return [ce[0] + n[0] * rc, ce[1] + n[1] * rc, n[0], n[1]]; } }); } }
      return out;
    }
    /** A round wall: one run that begins behind; the door is half way along it. */
    const ringRun = (R0) => ({ side: 'round', L: 2 * Math.PI * R0, x0: 0, x1: 2 * Math.PI * R0, round: true, at: (x) => { const t = Math.PI / 2 + x / R0; return [Math.cos(t) * R0, Math.sin(t) * R0, Math.cos(t), Math.sin(t)]; } });
    const OF = { // what each wall is of: part, kind, thickness shown in a reveal, corner radius, unevenness, lean-in (m for each m of height)
      lime: [DAUB, 0, .24, .12, .028, 0], cob: [DAUB, 1, .34, .5, .05, .035], frame: [DAUB, 0, .1, 0, 0, 0], rubble: [STONE, MA.rubble, .3, .05, .02, 0], coursed: [STONE, MA.coursed, .28, 0, 0, 0], drystone: [STONE, MA.dry, .5, .55, .05, .07], brick: [STONE, MA.brick, .16, 0, 0, 0], logs: [DAUB, 1, .12, 0, 0, 0],
      boards: [TIMBER, p.stripes === 'stripes' ? TI.striped : TI.upright, .06, 0, 0, 0], weather: [TIMBER, TI.lap, .08, 0, 0, 0], wattle: [TIMBER, TI.wattle, .12, round ? 0 : .2, .02, 0], sticks: [TIMBER, TI.wattle, .08, 0, 0, 0], bamboo: [TIMBER, TI.mat, .07, 0, 0, 0], mat: [TIMBER, TI.mat, .05, 0, 0, 0], turf: [THATCH, TH.turf, .6, .5, .07, .13] };
    const cornerOf = (w) => OF[w] ? OF[w][3] : 0, tone = (w) => (w === 'sticks' ? dim(C, .55) : w === 'bamboo' ? dim(C, .6) : C);
    const swell = (w) => { const [, , , rc, amp, batter] = OF[w]; return (s, y, t, n) => (amp && (rc || round) ? amp * noise(s * .55 + t * .8 + sd0, y * .7 + (s - t) * .2) : 0) + (batter ? batter * Math.max(-.3, h1 - y) - batter * h1 * .35 : 0); };
    /** The face of a run from y0 up to `top` (a height, or U: a roof's underside), less its openings; each opening's reveal goes in by the wall's depth. */
    function face(run, y0, top, w, holes = [], o2 = {}) {
      const [part, kind, dep0] = OF[w], c = o2.c || tone(w), dep = o2.depth ?? dep0, amp = OF[w][4] || OF[w][5], sw = amp && !run.sharp ? swell(w) : () => 0, H = typeof top === 'number' ? () => top : (x) => { const q = run.at(x); return top(q[0], q[1]); };
      const keep = [], rows = []; for (const h of holes) { keep.push(h.x0, h.x1); rows.push(h.y0, h.y1); } for (const k of o2.keep || []) keep.push(k); let hi = -9; const d = (run.bend ? .16 : run.round ? run.L / (lite ? 20 : 40) : amp ? .55 * fineK : 40), X = lines(run.x0, run.x1, d, keep); for (const x of X) hi = Math.max(hi, H(x)); if (hi < y0 + .02) return;
      const Y = lines(y0, hi, amp ? .5 * fineK : 40, rows), P = (x, y) => { const q = run.at(x), k = sw(q[0], y, q[1]) + (o2.out || 0); return [q[0] + q[2] * k, y, q[1] + q[3] * k]; }, N = (x, y) => { const q = run.at(x); if (!amp) return [q[2], 0, q[3]]; const g = .05, a = sw(q[0], y + g, q[1]), b0 = sw(q[0], y - g, q[1]), tx = [-q[3], q[2]], a2 = sw(q[0] + tx[0] * g, y, q[1] + tx[1] * g), b2 = sw(q[0] - tx[0] * g, y, q[1] - tx[1] * g), dy = (a - b0) / (2 * g), dx = (a2 - b2) / (2 * g); return nrm([q[2] - tx[0] * dx, -dy, q[3] - tx[1] * dx]); };
      const made = new Map(), vert = (i, y) => { const key = i + '|' + y.toFixed(4); let v = made.get(key); if (!v) { const Q = P(X[i], y), n = N(X[i], y); v = [Q, put(Q, n, c, part, X[i] + (o2.u || 0), y, kind + AG), n]; made.set(key, v); } return v; };
      for (let i = 1; i < X.length; i++) { const ha = H(X[i - 1]), hb = H(X[i]), xm = (X[i] + X[i - 1]) / 2;
        for (let j = 1; j < Y.length; j++) { const a0 = Math.min(Y[j - 1], ha), b0 = Math.min(Y[j - 1], hb), a1 = Math.min(Y[j], ha), b1 = Math.min(Y[j], hb); if (a1 - a0 < 1e-4 && b1 - b0 < 1e-4) continue; const ym = (Y[j] + Y[j - 1]) / 2; if (holes.some((h) => xm > h.x0 && xm < h.x1 && ym > h.y0 && ym < h.y1)) continue;
          const A = vert(i - 1, a0), E = vert(i, b0), F = vert(i, b1), K = vert(i - 1, a1), n = add(A[2], F[2]); tri(A[0], E[0], F[0], n, A[1], E[1], F[1]); tri(A[0], F[0], K[0], n, A[1], F[1], K[1]); } }
      for (const h of holes) { // the reveal: jambs, head and sill, along the same lines as the face, so nothing shows between them
        const q0 = run.at(h.x0), q1 = run.at(h.x1), tx = nrm([q1[0] - q0[0], 0, q1[1] - q0[1]]), dp = h.depth ?? dep, back = (Q, q) => [Q[0] - q[2] * dp, Q[1], Q[2] - q[3] * dp], rc = h.rc || (part === STONE ? dim(c, .92) : part === DAUB ? dim(c, .97) : dim(c, .8)), yy = Y.filter((y) => y >= h.y0 - 1e-6 && y <= h.y1 + 1e-6), xx = X.filter((x) => x >= h.x0 - 1e-6 && x <= h.x1 + 1e-6);
        for (const [x, q, n] of [[h.x0, q0, tx], [h.x1, q1, tx.map((v) => -v)]]) for (let j = 1; j < yy.length; j++) { const A = P(x, yy[j - 1]), E = P(x, yy[j]); flat([A, back(A, q), back(E, q), E], n, rc, part, kind + AG, [[0, yy[j - 1]], [dp, yy[j - 1]], [dp, yy[j]], [0, yy[j]]]); }
        for (const [y, n] of [[h.y0, [0, 1, 0]], [h.y1, [0, -1, 0]]]) for (let i = 1; i < xx.length; i++) { const qa = run.at(xx[i - 1]), qb = run.at(xx[i]), A = P(xx[i - 1], y), E = P(xx[i], y), flag = part === THATCH && n[1] > 0; flat([A, E, back(E, qb), back(A, qa)], n, flag ? dim(ROCK[p.stone], 1.1) : rc, flag ? STONE : part, (flag ? MA.dressed : kind) + AG, [[xx[i - 1], 0], [xx[i], 0], [xx[i], dp], [xx[i - 1], dp]]); }
      }
    }
    /** What is set out on a run about x: F(dx, y, out) → a place, dx along it from there, `out` in front of its face. */
    function frameAt(run, x, y = 1) { const q = run.at(x), n = [q[2], 0, q[3]], d = [-q[3], 0, q[2]], k0 = OF[run.of] && (OF[run.of][4] || OF[run.of][5]) ? swell(run.of)(q[0], y, q[1]) : 0, sgn = run.flat ? Math.sign(d[0] * run.d[0] + d[2] * run.d[1]) : 1, dd = d.map((v) => v * sgn); const F = (dx, y2, out) => [q[0] + dd[0] * dx + n[0] * (out + k0), y2, q[1] + dd[2] * dx + n[2] * (out + k0)]; F.n = n; F.d = dd; return F; }
    /** A piece laid on a wall: its front and its four edges. grain: 'x' along the wall, 'y' up it. */
    function slab(F, x0, x1, y0, y1, o0, o1, c, part, kind, grain = 'x') {
      if (x1 - x0 < .004 || y1 - y0 < .004) return; const w = kind + AG, u0 = part === TIMBER && kind !== TI.upright ? r() * 20 : 0, q = (x, y, k) => F(x, y, k), uv = (x, y) => (grain === 'y' ? [u0 + y, x - x0] : [u0 + x - x0, y - y0]), dd = F.d, n = F.n, face4 = (P, N, U) => flat(P, N, c, part, w, U), thin = lite && o1 < .08;
      face4([q(x0, y0, o1), q(x1, y0, o1), q(x1, y1, o1), q(x0, y1, o1)], n, [uv(x0, y0), uv(x1, y0), uv(x1, y1), uv(x0, y1)]); if (thin) return; // far off, a board on a wall is its face alone
      const th = o1 - o0, side = (x, N) => face4([q(x, y0, o0), q(x, y1, o0), q(x, y1, o1), q(x, y0, o1)], N, grain === 'y' ? [[u0 + y0, 0], [u0 + y1, 0], [u0 + y1, th], [u0 + y0, th]] : [[0, 0], [0, y1 - y0], [th, y1 - y0], [th, 0]]); side(x0, dd.map((v) => -v)); side(x1, dd);
      const cap = (y, N) => face4([q(x0, y, o0), q(x1, y, o0), q(x1, y, o1), q(x0, y, o1)], N, grain === 'y' ? [[0, 0], [0, x1 - x0], [th, x1 - x0], [th, 0]] : [[u0, 0], [u0 + x1 - x0, 0], [u0 + x1 - x0, th], [u0, th]]); cap(y1, [0, 1, 0]); cap(y0, [0, -1, 0]);
    }
    const voidAt = (F, x0, x1, y0, y1, out, kind, seed) => flat([F(x0, y0, out), F(x1, y0, out), F(x1, y1, out), F(x0, y1, out)], F.n, [.05, .05, .055], PANE, kind + Math.min(.98, seed), [[x0, y0 - (y0 + y1) / 2], [x1, y0 - (y0 + y1) / 2], [x1, y1 - (y0 + y1) / 2], [x0, y1 - (y0 + y1) / 2]]);

    /* ------------------------------------------------------------ doors and windows */
    const trimC = p.walls === 'boards' || p.walls === 'weather' || p.wood === 'white' ? paint : mixC(paint, [.9, .89, .84], p.glazing === 'lead' ? 0 : .8), sillRock = dim(ROCK[p.stone], 1.08);
    function windowIn(run, h) {
      const x = (h.x0 + h.x1) / 2, F = frameAt(run, x, (h.y0 + h.y1) / 2), w = (h.x1 - h.x0) / 2, w0 = run.of, dep = h.depth ?? OF[w0][2], back = -dep * (dep > .2 ? .72 : .85), thick = dep > .2; h.seen = true;
      if (h.slit) { voidAt(F, -w, w, h.y0, h.y1, -dep + .01, PA.open, r()); return; }
      const fw = .055, c = p.glazing === 'lead' ? wood : trimC, kind = PA[p.glazing];
      if (p.glazing === 'open') { voidAt(F, -w, w, h.y0, h.y1, -dep + .005, PA.open, r()); if (!lite) for (let i = 1; i < 4; i++) { const u = -w + 2 * w * i / 4; pole(F(u, h.y0, back * .5), F(u, h.y1, back * .5), .016, .016, 4, dim(wood, 1.05), TI.pole, TIMBER, 0); } }
      else {
        voidAt(F, -w, w, h.y0, h.y1, back - .03, kind, r());
        slab(F, -w, -w + fw, h.y0, h.y1, back - .03, back + .02, c, TIMBER, TI.beam, 'y'); slab(F, w - fw, w, h.y0, h.y1, back - .03, back + .02, c, TIMBER, TI.beam, 'y'); slab(F, -w + fw, w - fw, h.y1 - fw, h.y1, back - .03, back + .02, c, TIMBER, TI.beam); slab(F, -w + fw, w - fw, h.y0, h.y0 + fw * 1.2, back - .03, back + .035, c, TIMBER, TI.beam);
        const nM = Math.max(0, Math.round(2 * w / (p.glazing === 'lead' ? .42 : .55)) - 1); for (let i = 1; i <= nM; i++) { const u = -w + 2 * w * i / (nM + 1); slab(F, u - .025, u + .025, h.y0 + fw, h.y1 - fw, back - .03, back + .018, c, TIMBER, TI.beam, 'y'); }
        if (h.y1 - h.y0 > 1.15 && p.glazing === 'lead') { const y = h.y0 + (h.y1 - h.y0) * .64; slab(F, -w + fw, w - fw, y - .025, y + .025, back - .03, back + .018, c, TIMBER, TI.beam); }
      }
      if (lite) return;
      if (thick || w0 === 'brick') { // a sill that throws the rain off, and what carries the wall over the opening
        slab(F, -w - .07, w + .07, h.y0 - .08, h.y0 + .012, -dep * .8, .07, w0 === 'cob' || w0 === 'turf' ? wood : sillRock, w0 === 'cob' || w0 === 'turf' ? TIMBER : STONE, w0 === 'cob' || w0 === 'turf' ? TI.beam : MA.dressed);
        const ly = Math.min(.2, .12 + w * .06); if (h.top === undefined || h.top > h.y1 + ly + .04) { if (w0 === 'rubble' || w0 === 'drystone' || w0 === 'turf' || w0 === 'cob') slab(F, -w - .17, w + .17, h.y1 - .005, h.y1 + ly, -dep * .9, .018, wood, TIMBER, TI.beam); else if (w0 === 'coursed' || w0 === 'brick') slab(F, -w - .15, w + .15, h.y1 - .005, h.y1 + ly, -dep * .9, .02, sillRock, STONE, MA.dressed); }
      } else if (w0 !== 'frame') { // a casing round it
        const k = .075, c2 = w0 === 'logs' || w0 === 'sticks' || w0 === 'bamboo' ? dim(wood, .95) : trimC, t = w0 === 'logs' ? .14 : w0 === 'sticks' || w0 === 'bamboo' ? .075 : .03; slab(F, -w - k, -w, h.y0 - k, h.y1 + k, -.03, t, c2, TIMBER, TI.beam, 'y'); slab(F, w, w + k, h.y0 - k, h.y1 + k, -.03, t, c2, TIMBER, TI.beam, 'y'); slab(F, -w, w, h.y1, h.y1 + k, -.03, t, c2, TIMBER, TI.beam); slab(F, -w - k - .02, w + k + .02, h.y0 - k, h.y0, -.03, t + .04, c2, TIMBER, TI.beam);
      }
      if (p.shutters === 'board' && !h.small && h.room !== false) { const k = thick ? .0 : .08, t = w0 === 'logs' ? .14 : w0 === 'sticks' || w0 === 'bamboo' ? .08 : .03, sw = Math.min(w * .98, .55); for (const sd of [-1, 1]) { const a = sd < 0 ? -w - k - sw : w + k; slab(F, a, a + sw, h.y0, h.y1, t, t + .03, paint, TIMBER, TI.upright, 'x'); for (const y of [.2, .8]) { const yy = mix(h.y0, h.y1, y); slab(F, a + .03, a + sw - .03, yy - .04, yy + .04, t + .03, t + .052, dim(paint, .93), TIMBER, TI.beam); } } }
    }
    function doorIn(run, h) {
      const x = (h.x0 + h.x1) / 2, F = frameAt(run, x, 1), w = (h.x1 - h.x0) / 2, w0 = run.of, dep = h.depth ?? OF[w0][2], thick = dep > .2, back = -dep * .72, top = h.y1, y0 = h.y0;
      if (p.door === 'open' || h.open) { voidAt(F, -w, w, y0, top, -dep + .005, PA.open, .3); if (!thick && !lite) for (const sd of [-1, 1]) pole(F(sd * (w + .03), y0 - .1, .02), F(sd * (w + .03), top + .12, .02), .05, .045, 6, wood, TI.pole); if (!lite) { if (thick) slab(F, -w - .2, w + .2, top - .01, top + .16, -dep * .9, .02, wood, TIMBER, TI.beam); else pole(F(-w - .2, top + .04, .05), F(w + .2, top + .04, .05), .045, .045, 6, wood, TI.pole, TIMBER, 3); } return; }
      voidAt(F, -w, w, y0, top, -dep + .002, PA.open, .2);
      const fw = .075, c = wood, leaf = (a, z, ya, yb) => slab(F, a, z, ya, yb, back - .03, back + .02, paint, TIMBER, TI.upright, 'x'), iron = [.07, .07, .075], strap = (a, z, y) => slab(F, a, z, y - .022, y + .022, back + .02, back + .03, iron, 10 + 0, 0);
      slab(F, -w, -w + fw, y0, top, back - .03, back + .045, c, TIMBER, TI.beam, 'y'); slab(F, w - fw, w, y0, top, back - .03, back + .045, c, TIMBER, TI.beam, 'y'); slab(F, -w + fw, w - fw, top - fw, top, back - .03, back + .045, c, TIMBER, TI.beam);
      const a = -w + fw + .008, z = w - fw - .008, yt = top - fw - .01;
      if (p.door === 'cart' && w > .9) for (const sd of [-1, 1]) { const a1 = sd < 0 ? a : .008, z1 = sd < 0 ? -.008 : z; leaf(a1, z1, y0 + .05, yt); if (lite) continue; for (const k of [.12, .5, .88]) slab(F, a1 + .03, z1 - .03, mix(y0, yt, k) - .07, mix(y0, yt, k) + .07, back + .02, back + .045, dim(paint, .9), TIMBER, TI.beam); for (const [k0, k1] of [[.12, .5], [.5, .88]]) { const A = F(sd < 0 ? z1 - .08 : a1 + .08, mix(y0, yt, k1) - .09, back + .031), E = F(sd < 0 ? a1 + .08 : z1 - .08, mix(y0, yt, k0) + .09, back + .031); beam(E, A, .022, .11, dim(paint, .86), crs(F.n, nrm(sub(A, E))), TI.beam, TIMBER, false); } }
      else if (p.door === 'stable') { const m = y0 + (yt - y0) * .56; leaf(a, z, y0 + .03, m - .006); leaf(a, z, m + .006, yt); if (!lite) { slab(F, a, z, m - .03, m + .03, back + .02, back + .035, dim(paint, .85), TIMBER, TI.beam); for (const y of [.22, m - y0 - .2, m - y0 + .18, yt - y0 - .18]) strap(a, a + (z - a) * .7, y0 + y); } }
      else { leaf(a, z, y0 + .03, yt); if (!lite) { for (const y of [.3, yt - y0 - .28]) strap(a, a + (z - a) * .78, y0 + y); slab(F, z - .13, z - .09, y0 + .92, y0 + 1.06, back + .02, back + .055, iron, 10 + 0, 0); if (p.glazing !== 'open' && yt - y0 > 1.7) { slab(F, -.15, .15, yt - .48, yt - .18, back + .02, back + .032, dim(paint, .85), TIMBER, TI.beam); voidAt(F, -.115, .115, yt - .445, yt - .215, back + .034, PA[p.glazing], .1); } } }
      if (!lite) { if (thick) { const wl = p.door === 'cart' ? .34 : .18; if (h.top === undefined || h.top > top + .1) slab(F, -w - wl, w + wl, top - .005, top + (p.door === 'cart' ? .3 : .18), -dep * .9, .02, wood, TIMBER, TI.beam); } else if (w0 !== 'frame') { const t = w0 === 'logs' ? .14 : w0 === 'sticks' || w0 === 'bamboo' ? .08 : .03, c2 = w0 === 'boards' || w0 === 'weather' ? trimC : wood; slab(F, -w - .09, -w, y0, top + .09, -.03, t, c2, TIMBER, TI.beam, 'y'); slab(F, w, w + .09, y0, top + .09, -.03, t, c2, TIMBER, TI.beam, 'y'); slab(F, -w, w, top, top + .09, -.03, t, c2, TIMBER, TI.beam); } }
    }

    /* ------------------------------------------------------------ what a wall is made with, on its face */
    const clear = (holes, a, z, key0, key1, lo, hi, pad) => { let L = [[a, z]]; for (const h of holes) { if (h[key1] + pad <= lo || h[key0] - pad >= hi) continue; const k0 = key0 === 'x0' ? 'y0' : 'x0', k1 = key0 === 'x0' ? 'y1' : 'x1', o2 = []; for (const [u, v] of L) { if (h[k0] >= v || h[k1] <= u) { o2.push([u, v]); continue; } if (h[k0] - u > .06) o2.push([u, h[k0]]); if (v - h[k1] > .06) o2.push([h[k1], v]); } L = o2; } return L; };
    /** A timber frame over a flat run: posts, studs, rails and braces clear of the openings; in a gable, its rafters, collar and struts. */
    function timbers(run, y0, yt, U, holes, gable) {
      const F = frameAt(run, 0), L = run.L, c = wood, O = .035, top = (x) => { const q = run.at(clamp(x, 0, L)); return U(q[0], q[1]); }, v = (x, w, a, z) => { for (const [u, q] of clear(holes, a, z, 'x0', 'x1', x - w / 2, x + w / 2, -.005)) slab(F, x - w / 2, x + w / 2, u, q, -.02, O + r() * .012, dim(c, .9 + .22 * r()), TIMBER, TI.beam, 'y'); }, h = (y, w, a, z, k = 0) => { for (const [u, q] of clear(holes, a, z, 'y0', 'y1', y - w / 2, y + w / 2, -.005)) slab(F, u, q, y - w / 2, y + w / 2, -.02, O + .012 + k, dim(c, .9 + .22 * r()), TIMBER, TI.beam); };
      const pat = p.frame, sp = pat === 'close' ? .46 : pat === 'square' ? .86 : pat === 'braced' ? .72 : .95, sw = pat === 'close' ? .17 : .14, mid = (y0 + yt) / 2;
      h(y0 + .1, .2, 0, L, .01); h(yt - .1, .2, 0, L, .012); const xs = [.11, L - .11]; v(.11, .22, y0 + .2, yt - .2); v(L - .11, .22, y0 + .2, yt - .2);
      for (const q of holes) { if (q.y0 > yt || q.y1 < y0) continue; for (const x of [q.x0 - .07, q.x1 + .07]) if (x > .24 && x < L - .24) { xs.push(x); v(x, .14, y0 + .2, yt - .2); } h(q.y1 + .06, .12, Math.max(0, q.x0 - .02), Math.min(L, q.x1 + .02)); if (q.y0 > y0 + .3) h(q.y0 - .06, .12, Math.max(0, q.x0 - .02), Math.min(L, q.x1 + .02)); }
      const n = Math.max(1, Math.round((L - .3) / sp)); for (let i = 1; i < n; i++) { const x = .15 + (L - .3) * i / n; if (xs.every((q) => Math.abs(q - x) > .24)) { xs.push(x); v(x, sw, y0 + .2, yt - .2); } else if (!holes.some((q) => x > q.x0 - .1 && x < q.x1 + .1)) continue; else for (const [u, q] of clear(holes, y0 + .2, yt - .2, 'x0', 'x1', x - .05, x + .05, 0)) if (q - u > .25) slab(F, x - .055, x + .055, u, q, -.02, O, dim(c, .95), TIMBER, TI.beam, 'y'); }
      xs.sort((a, z) => a - z); if (pat !== 'close' || yt - y0 > 2.3) for (let i = 1; i < xs.length; i++) h(mid, .13, xs[i - 1] + .05, xs[i] - .05, -.008);
      const free = (x0, x1, a, z) => !holes.some((q) => q.x0 < x1 && q.x1 > x0 && q.y0 < z && q.y1 > a), N = F.n, diag = (x0, ya, x1, yb, w, bow = 0) => { const m = lite || !bow ? 1 : 4, P = []; for (let i = 0; i <= m; i++) { const k = i / m, s = Math.sin(k * Math.PI) * bow; P.push(F(mix(x0, x1, k) + s * Math.sign(x0 - x1) * -1, mix(ya, yb, k) + s * -1, O / 2)); } for (let i = 1; i <= m; i++) { const d = nrm(sub(P[i], P[i - 1])); beam(add(P[i - 1], d, -.02), P[i], O + .014, w, dim(c, .95), crs(N, d), TI.beam, TIMBER, false); } };
      if (pat === 'braced' || pat === 'square') { const bx = Math.min(1.15, L * .3), by = (yt - y0) * .46; for (const sd of [0, 1]) { const X = (x) => (sd ? L - x : x); const lo = Math.min(X(.2), X(bx + .2)), hi = Math.max(X(.2), X(bx + .2)); if (free(lo, hi, yt - by - .2, yt)) diag(X(.2), yt - .2 - by, X(bx), yt - .2, .17, pat === 'braced' ? .1 : 0); if (pat === 'braced' && free(lo, hi, y0, y0 + by + .2)) diag(X(.2), y0 + .2 + by, X(bx), y0 + .2, .17, -.0); } }
      if (pat === 'herring' && !lite) for (let i = 1; i < xs.length; i++) { const a = xs[i - 1] + .06, z = xs[i] - .06; if (z - a < .3) continue; for (const [ya, yb] of [[y0 + .2, mid - .06], [mid + .06, yt - .2]]) { if (!free(a, z, ya, yb)) continue; const m = Math.max(2, Math.round((yb - ya) / .3)), dh = (yb - ya) / m, cm = (a + z) / 2; for (let k = 0; k < m; k++) { const y = ya + k * dh + .03; if (y + dh > yb) break; diag(a, y, cm, y + dh * .9, .075); diag(z, y, cm, y + dh * .9, .075); } } }
      if (!gable) return; // the gable: rafters under the roof, a collar, and what stands between
      const pk = gable.x, yp = top(pk), R0 = [[gable.a, pk], [pk, gable.z]]; if (yp < yt + .4) return;
      for (const [a, z] of R0) { const m = lines(a, z, 9, gable.keep); for (let i = 1; i < m.length; i++) { const A = F(m[i - 1], top(m[i - 1]) - .1, O / 2 + .004), E = F(m[i], top(m[i]) - .1, O / 2 + .004), d = nrm(sub(E, A)); if (Math.hypot(...sub(E, A)) > .05) beam(A, E, O + .02, .19, dim(c, .98), crs(N, d), TI.beam, TIMBER, false); } }
      const yc = yt + (yp - yt) * .45, span = (y) => { let a = pk, z = pk; while (a > gable.a && top(a - .05) > y) a -= .05; while (z < gable.z && top(z + .05) > y) z += .05; return [a, z]; }, [ca, cz] = span(yc + .2); if (cz - ca > .6) h(yc, .17, ca, cz);
      if (pat === 'herring' || pat === 'braced') { for (const sd of [-1, 1]) { const x1 = pk + sd * (gable.z - gable.a) * .3; if (free(Math.min(pk, x1), Math.max(pk, x1), yt, yc)) diag(pk + sd * .1, yt + .05, x1, Math.min(yc - .08, top(x1) - .2), .15, 0); } v(pk, .17, yt, Math.min(yp - .2, yc - .05)); v(pk, .15, yc + .05, yp - .2); }
      else { const m = Math.max(2, Math.round((gable.z - gable.a) / (pat === 'close' ? .5 : .9))); for (let i = 1; i < m; i++) { const x = mix(gable.a, gable.z, i / m), t0 = top(x) - .18; if (t0 > yt + .15) { v(x, sw * .95, yt, Math.min(t0, yc - .06)); if (t0 > yc + .2) v(x, sw * .95, yc + .07, t0); } } }
    }
    /** Logs laid over a flat run, their ends run past the corners, each wall half a log above the next. */
    function logs(run, y0, U, holes, odd) {
      const F = frameAt(run, 0), L = run.L, h = .25, top = (x) => { const q = run.at(clamp(x, .02, L - .02)); return typeof U === 'number' ? U : U(q[0], q[1]); }; let peak = 0; for (const x of lines(0, L, .4, [L / 2])) peak = Math.max(peak, top(x));
      for (let k = 0, y = y0 + (odd ? 0 : h / 2); y < peak - .05; y += h, k++) { let a = -.3 - .07 * r(), z = L + .3 + .07 * r(); if (top(.1) < y + h * .4) { a = L / 2; while (a > 0 && top(a - .06) > y + h * .45) a -= .06; } if (top(L - .1) < y + h * .4) { z = L / 2; while (z < L && top(z + .06) > y + h * .45) z += .06; } if (typeof U !== 'number') { const over = (x) => { const q = run.at(x); return U(q[0], q[1]) < y + h * .56; }; while (a < -.02 && over(a)) a += .06; while (z > L + .02 && over(z)) z -= .06; } // the ends that stand proud stop short of the eave above them
        if (z - a < .25) continue;
        for (const [u, q] of clear(holes, a, z, 'y0', 'y1', y - .09, y + .09, 0)) { const k2 = dim(wood, .86 + .26 * r()), g = (r() - .5) * .018; pole(F(u, y, g), F(q, y, g), h * .53, h * .53, lite ? 5 : 8, k2, TI.pole, TIMBER, 3); } }
    }
    /** Poles stood side by side over a run, each to its own height, with rails tied across them. */
    function poles(run, y0, U, holes, gap, rad, bamboo) {
      const rails = [.22, .55, .88], L = run.x1 - run.x0, n = Math.max(3, Math.round(L / (gap * (lite ? 2 : 1)))), top = (x) => { if (typeof U === 'number') return U; const q = run.at(x); return U(q[0], q[1]); }, kind = bamboo ? TI.bamboo : TI.pole, base = bamboo ? C : mixC(wood, C, .4), lim = typeof U === 'number' ? U : h1;
      for (let i = 0; i <= n; i++) { const x = run.x0 + L * (i + (bamboo ? 0 : (r() - .5) * .45)) / n, q = run.at(clamp(x, run.x0, run.x1)), t = top(x) + (bamboo ? -.02 : .02), lean = bamboo ? 0 : (r() - .5) * .1, rr = rad * (bamboo ? .94 + .12 * r() : .7 + .6 * r()), c = dim(base, .78 + .42 * r()); for (const [u, v] of clear(holes, y0 - .06, t, 'x0', 'x1', x - rr * .7, x + rr * .7, 0)) { if (v - u < .08) continue; const P = (y) => { const k = lean * (y - y0) / 2; return [q[0] + q[2] * rr * .5 - q[3] * k, y, q[1] + q[3] * rr * .5 + q[2] * k]; }; pole(P(u), P(v), rr, rr * (bamboo ? .97 : .8), lite ? 4 : bamboo ? 6 : 5, c, kind, TIMBER, 1); } }
      if (!lite) for (const k of rails) { const y = mix(y0, lim, k), st = run.round ? L / 24 : L / 2; for (const [u, v] of clear(holes, run.x0, run.x1, 'y0', 'y1', y - .03, y + .03, .01)) { const P = lines(u, v, st).map((x) => { const q = run.at(x), o2 = rad * 1.55; return [q[0] + q[2] * o2, y + (bamboo ? 0 : noise(x * 1.3, k * 9) * .025), q[1] + q[3] * o2]; }); rope(P, rad * .62, dim(base, .8), kind, TIMBER, 5); } }
    }

    /* ------------------------------------------------------------ roofs
     * A body of roof: its ridge runs along s (along) or t, over a rectangle hl × hw about (cs, ct), a along the ridge, q across it.
     * ends: what each end is ('gable' | 'hip' | 'half' | 'none'); over: how far each side and end stands out. */
    function bodyOf(q) {
      const { along, cs, ct, hl, hw: w, e: E } = q, pent = q.pent, t1 = q.tn ?? tn, tH = Math.tan(Math.min(62, Math.atan(t1) * 180 / Math.PI + 8) * Math.PI / 180), rise = (pent ? 2 : 1) * w * t1, og = q.og ?? ov, oe = q.ov ?? ov, ends = q.ends, yh = ends.map((k) => (k === 'hip' ? E : k === 'half' ? E + rise * .52 : Infinity));
      const ogs = ends.map((k, i) => (q.ogs && q.ogs[i] != null ? q.ogs[i] : k === 'hip' ? oe * t1 / tH : k === 'none' ? 0 : og * (k === 'half' ? .8 : 1)));
      const side = (v) => (pent ? E + t1 * (w - v) : E + t1 * (w - Math.abs(v))), endY = (a) => { const i = a < 0 ? 0 : 1; return yh[i] === Infinity ? Infinity : yh[i] + tH * (hl - Math.abs(a)); };
      const lift = (a, v) => { let y = -Infinity; for (const d of q.dorm || []) if (v * d.sd > 0) { const k = Math.abs(a - d.a) / d.b; if (k < 1) y = Math.max(y, d.foot + (d.head - d.foot) * Math.cos(k * Math.PI / 2) ** 2 + .1 * (w - Math.abs(v))); } return y; };
      const under = (a, v) => Math.max(Math.min(side(v), endY(a)), lift(a, v)), map = along ? (a, v, y) => [cs + a, y, ct + v] : (a, v, y) => [cs + v, y, ct + a], inv = along ? (s, t) => [s - cs, t - ct] : (s, t) => [t - ct, s - cs];
      return { ...q, w, t1, tH, rise, yh, ogs, oe, side, endY, lift, under, map, inv, U: (s, t) => under(...inv(s, t)), A0: -hl - ogs[0], A1: hl + ogs[1], Q: w + oe, ridgeAt: (i) => (yh[i] === Infinity ? hl + ogs[i] : Math.min(hl + ogs[i], hl - (E + rise - yh[i]) / tH)) };
    }
    const dirOf = (M, a, q) => { const A = M.map(a, q, 0), Z = M.map(0, 0, 0); return sub(A, Z); };
    /** A soft roof over a body: its swelling top, its edge, its underside (all of it where one can stand beneath). */
    function softRoof(M, o2 = {}) {
      const cover = o2.cover || p.cover, kind = TH[cover], th = o2.tv ?? tv, c = o2.c || cov, step = (o2.step || .36) * fineK, wob = .035 + .05 * age, under0 = M.pent, sagA = M.along && !o2.small ? .1 * age : 0, K0 = cover === 'turf' ? .15 : .36;
      const H = (a, q) => { const e0 = M.endY(a); let y = M.pent ? M.side(q) : M.E0(q); if (e0 !== Infinity) y = smin(y, e0, K0); const l = M.lift(a, q); if (l > -1e8) y = smax(y, l, .34); return y + wob * noise(a * .8 + sd0, q * .9 + 3.1) * (o2.small ? .3 : 1) - sagA * Math.max(0, 1 - (a / M.hl) ** 2) * (1 - Math.abs(q) / M.Q); };
      M.E0 = (q) => M.e + M.t1 * (M.w - Math.sqrt(q * q + .018)); M.H = H; M.th = th;
      const dk = []; for (const d of M.dorm || []) for (const k of [-1, -.6, -.3, 0, .3, .6, 1]) dk.push(d.a + k * d.b);
      const A = lines(M.A0, M.A1, step, dk), half = [.14, .42].filter((v) => v < M.Q - .2), Qs = M.pent ? lines(-M.Q, M.Q, step) : lines(-M.Q, M.Q, step, [0, ...half, ...half.map((v) => -v)]), sec = Math.sqrt(1 + M.t1 * M.t1), V = new Map();
      const nAt = (a, q) => { const g = .07, x = (H(a + g, q) - H(a - g, q)) / (2 * g), z = (H(a, q + g) - H(a, q - g)) / (2 * g), n = nrm([-x, 1, -z]); return M.along ? n : [n[2], n[1], n[0]]; };
      const vert = (i, j, m) => { const k = (i * 4096 + j) * 2 + m; let v = V.get(k); if (!v) { const a = A[i], q = Qs[j], P = M.map(a, q, H(a, q) + th), n = nAt(a, q); v = [P, put(P, n, c, THATCH, m ? q : a, (m ? Math.abs(a) : Math.abs(q)) * sec, kind + AG), n]; V.set(k, v); } return v; };
      for (let i = 1; i < A.length; i++) for (let j = 1; j < Qs.length; j++) { const am = (A[i] + A[i - 1]) / 2, qm = (Qs[j] + Qs[j - 1]) / 2, m = M.endY(am) < M.side(qm) ? 1 : 0, a = vert(i - 1, j - 1, m), b2 = vert(i, j - 1, m), c2 = vert(i, j, m), d = vert(i - 1, j, m), n = add(a[2], c2[2]); // split toward the nearer hip
        if ((am < 0) !== (qm < 0)) { tri(a[0], b2[0], d[0], n, a[1], b2[1], d[1]); tri(b2[0], c2[0], d[0], n, b2[1], c2[1], d[1]); } else { tri(a[0], b2[0], c2[0], n, a[1], b2[1], c2[1]); tri(a[0], c2[0], d[0], n, a[1], c2[1], d[1]); } }
      // The edge, all the way round: rolled over, cut back below, and in to the wall. What hangs from it, on palm and brush.
      const ins = Math.min(.45, M.w * .5), edge = [];
      if (!under0 || true) { for (let i = 0; i < A.length; i++) edge.push([A[i], -M.Q, 0]); for (let j = 1; j < Qs.length; j++) edge.push([M.A1, Qs[j], 1]); for (let i = A.length - 2; i >= 0; i--) edge.push([A[i], M.Q, 2]); for (let j = Qs.length - 2; j > 0; j--) edge.push([M.A0, Qs[j], 3]); }
      const skip = (k) => (k === 1 && M.ends[1] === 'none') || (k === 3 && M.ends[0] === 'none'), cut = cover === 'turf' ? dim(c, .62) : dim(c, .84), ek = (cover === 'turf' ? TH.turf : TH.ends) + AG, n = edge.length, prof = [[0, 0], [.045, .16], [.05, .42], [-.0, .8], [-.1, 1]], rowsV = []; let run = 0;
      for (let i = 0; i <= n; i++) { const [a, q] = edge[i % n], pr = edge[(i + n - 1) % n]; if (i) run += Math.hypot(a - pr[0], q - pr[1]); const ca = a === M.A0 ? -1 : a === M.A1 ? 1 : 0, cq = q === -M.Q ? -1 : q === M.Q ? 1 : 0, O = dirOf(M, ca, cq), y = H(a, q), yu = Math.max(M.under(a, q), y - .1), L0 = []; prof.forEach(([out, dn], k) => { const P = add(M.map(a, q, mix(y + th, y, dn)), O, out * (o2.small ? .6 : 1)), N = nrm(add(O.map((v) => v * (k ? 1 : .6)), [0, [.8, .3, 0, -.25, -.6][k], 0])); L0.push([P, put(P, N, cut, THATCH, run, -dn * th, ek), N]); });
        const ia = clamp(a, -M.hl + ins, M.hl - ins), iq = clamp(q, -M.w + ins, M.w - ins), I = M.map(ia, iq, M.under(ia, iq) - .0), PU = L0[4][0], N = [0, -1, 0]; L0.push([PU, put(PU, N, dim(c, .5), THATCH, run, 0, TH.strands + AG), N], [I, put(I, N, dim(c, .36), THATCH, run, .9, TH.strands + AG), N]); rowsV.push(L0); }
      const quad = (P, N) => { tri(P[0][0], P[1][0], P[2][0], N, P[0][1], P[1][1], P[2][1]); tri(P[0][0], P[2][0], P[3][0], N, P[0][1], P[2][1], P[3][1]); };
      for (let i = 1; i <= n; i++) { const X = rowsV[i - 1], Y = rowsV[i], a = edge[i - 1], b2 = edge[i % n], k = a[0] === b2[0] ? (a[0] > 0 ? 1 : 3) : 0; if (skip(k)) continue; for (let j = 1; j < prof.length; j++) quad([X[j - 1], Y[j - 1], Y[j], X[j]], add(X[j][2], Y[j - 1][2])); if (!o2.open) quad([X[5], Y[5], Y[6], X[6]], [0, -1, 0]);
        if ((cover === 'palm' || cover === 'brush') && !lite) fringe(X[3][0], Y[3][0], X[3][2], c, cover === 'palm' ? .34 : .2); }
      if (o2.open) { const A2 = lines(M.A0 + .05, M.A1 - .05, step * 2), Q2 = lines(-M.Q + .05, M.Q - .05, step * 2, [0]), g = A2.map((a) => Q2.map((q) => { const P = M.map(a, q, M.under(a, q)); return [P, put(P, [0, -1, 0], dim(c, .5), THATCH, a, Math.abs(q) * sec, TH.strands + AG)]; })); for (let i = 1; i < A2.length; i++) for (let j = 1; j < Q2.length; j++) quad([g[i - 1][j - 1], g[i][j - 1], g[i][j], g[i - 1][j]], [0, -1, 0]); }
      if (!o2.small && !M.pent) crest(M, c);
    }
    /** The ragged edge of leaves and twigs hanging from P to Z. */
    function fringe(P, Z, N, c, len) { const L = Math.hypot(...sub(Z, P)), n = Math.max(1, Math.round(L / .1)); for (let i = 0; i < n; i++) { const a = add(P, sub(Z, P), (i - .25) / n), z = add(P, sub(Z, P), (i + 1.25) / n), m = add(add(add(P, sub(Z, P), (i + .5 + (r() - .5) * .9) / n), [0, -len * (.45 + .85 * r()), 0]), [N[0], 0, N[2]], .03 + .05 * r()), k = dim(c, .68 + .4 * r()); flat([a, z, m], [N[0], .1, N[2]], k, THATCH, TH.strands + AG, [[0, 0], [.1, 0], [.05, .3]]); } }
    /** The ridge of a soft roof: a saddle of its own, cut to a pattern and held down with rods; or ropes over the whole, weighted with stones. */
    function crest(M, c) {
      const A = -M.ridgeAt(0) - (M.yh[0] === Infinity ? -.0 : .35), Z = M.ridgeAt(1) + (M.yh[1] === Infinity ? 0 : .35), P = (a, q, k) => M.map(a, q, M.H(a, q) + M.th + k), nAt = (a, q) => { const g = .08, x = (M.H(a + g, q) - M.H(a - g, q)) / (2 * g), z = (M.H(a, q + g) - M.H(a, q - g)) / (2 * g), n = nrm([-x, 1, -z]); return M.along ? n : [n[2], n[1], n[0]]; };
      if (p.crest === 'roped') { if (lite) return; const c2 = [.36, .31, .23], n = Math.max(3, Math.round((M.A1 - M.A0 - .6) / .95)), up = .025, Q = M.Q; for (let i = 0; i <= n; i++) { const a = mix(M.A0 + .35, M.A1 - .35, i / n), pts = lines(-Q, Q, .5, [0]).map((q) => P(a, q, up)); rope(pts, .017, c2, TI.pole, TIMBER, 3); for (const e2 of [0, pts.length - 1]) { const o3 = dirOf(M, 0, e2 ? 1 : -1), E0 = add(add(pts[e2], o3, .09), [0, -M.th * .6 - .16, 0]); rope([pts[e2], add(pts[e2], o3, .08), E0], .017, c2, TI.pole, TIMBER, 3); lump(add(E0, [0, -.08, 0]), .11 + .03 * r(), .1, dim(ROCK[p.stone], .8 + .3 * r()), STONE, MA.boulder, 5); } } for (const q of [-Q * .82, -Q * .45, Q * .45, Q * .82]) rope(lines(M.A0 + .1, M.A1 - .1, .7).map((a) => P(a, q, up + .012)), .014, c2, TI.pole, TIMBER, 3); return; }
      if (Z - A < .4 || p.cover === 'turf') return; const shape = p.crest, cutW = (a) => { if (shape === 'plain' || lite) return .4; const k = ((a + 40) / .62) % 1; return shape === 'points' ? .42 + .2 * (1 - Math.abs(2 * k - 1)) : .44 + .17 * Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)); };
      const X = lines(A, Z, shape === 'plain' || lite ? .5 * fineK : .155), up = .055, K = [-1, -.55, -.16, 0, .16, .55, 1], c2 = dim(mixC(c, COVER[p.cover][0], .25), 1.02), G2 = X.map((a) => { const w = cutW(a); return K.map((k) => { const q = k * w, Q = P(a, q, up), n = nAt(a, q); return [Q, put(Q, n, c2, THATCH, a, Math.abs(q) * 1.35, TH.crest + AG), n]; }); }), quad = (V, N) => { tri(V[0][0], V[1][0], V[2][0], N, V[0][1], V[1][1], V[2][1]); tri(V[0][0], V[2][0], V[3][0], N, V[0][1], V[2][1], V[3][1]); };
      const low = (V, N) => { const Q = add(V[0], V[2], -up - .03); return [Q, put(Q, N, dim(c2, .7), THATCH, 0, 0, TH.ends + AG), N]; }, lip = (V, N) => [V[0], put(V[0], N, dim(c2, .7), THATCH, 0, .06, TH.ends + AG), N];
      for (let i = 1; i < X.length; i++) { for (let k = 1; k < K.length; k++) quad([G2[i - 1][k - 1], G2[i][k - 1], G2[i][k], G2[i - 1][k]], G2[i][k][2]); for (const k of [0, K.length - 1]) { const N = nrm(add(dirOf(M, 0, k ? 1 : -1), [0, -.2, 0])), a = G2[i - 1][k], b2 = G2[i][k]; quad([lip(a, N), lip(b2, N), low(b2, N), low(a, N)], N); } }
      for (const i of [0, X.length - 1]) { const N = dirOf(M, i ? 1 : -1, 0); for (let k = 1; k < K.length; k++) { const a = G2[i][k - 1], b2 = G2[i][k]; quad([lip(a, N), lip(b2, N), low(b2, N), low(a, N)], N); } }
    }
    /** A crisp roof over a body: its planes, thick at the edges, its ridge and hips capped, its bargeboards and the ends of its rafters. */
    function crispRoof(M, o2 = {}) {
      const cover = o2.cover || p.cover, kind = RO[cover] + AG, th = o2.tv ?? tv, c = o2.c || cov, E = M.e, sag = o2.small ? 0 : .09 * age, part = TILE, trim = o2.trim || (p.walls === 'boards' || p.walls === 'weather' ? trimC : wood), H = (a, q) => Math.min(M.side(q), M.endY(a)) + th - sag * Math.max(0, 1 - (a / M.hl) ** 2) * (1 - Math.abs(q) / M.Q) + (o2.small ? 0 : .012 * age * noise(a * 1.1 + sd0, q * 1.3));
      const fc = (p.cover === 'tin' || cover === 'boards') ? c : dim(c, .8), dark = mixC(wood, [.3, .25, .2], .5), sides = M.pent ? [0] : [-1, 1], under = (P) => P.map((q) => [q[0], q[1] - th, q[2]]), sec = Math.sqrt(1 + M.t1 * M.t1), secH = Math.sqrt(1 + M.tH * M.tH); M.H = (a, q) => H(a, q) - th; M.th = th;
      for (const sd of sides) {
        const lim = (q, i) => { const y = M.side(q), m = M.yh[i] === Infinity ? Infinity : M.hl - (y - M.yh[i]) / M.tH; return Math.min(M.hl + M.ogs[i], m); }, kq = []; for (const i of [0, 1]) if (M.yh[i] !== Infinity && M.ends[i] === 'half') kq.push(M.w - (M.yh[i] - M.tH * M.ogs[i] - E) / M.t1);
        const rows = sd ? lines(0, M.Q, sag ? M.Q / 2 : 99, kq).reverse().map((q) => q * sd) : lines(-M.Q, M.Q, 99), nA = sag ? Math.max(2, Math.round(M.hl / 1.1)) : 1, N0 = nrm([0, 1, (sd || 1) * M.t1]), N = M.along ? N0 : [N0[2], 0 + N0[1], 0]; if (!sd) rows.reverse();
        const g = rows.map((q) => { const a0 = -lim(q, 0), a1 = lim(q, 1); return Array.from({ length: nA + 1 }, (_, i) => { const a = mix(a0, a1, i / nA); return [M.map(a, q, H(a, q)), a, (M.Q - q * (sd || 1)) * sec, Math.abs(a0) >= M.hl + M.ogs[0] - .001, a1 >= M.hl + M.ogs[1] - .001]; }); }), ix = g.map((R2) => R2.map((v) => put(v[0], N, c, part, v[1], v[2], kind)));
        for (let j = 1; j < g.length; j++) { for (let i = 1; i <= nA; i++) { const A = g[j - 1][i - 1], B2 = g[j - 1][i], C2 = g[j][i], D2 = g[j][i - 1]; tri(A[0], B2[0], C2[0], N, ix[j - 1][i - 1], ix[j - 1][i], ix[j][i]); tri(A[0], C2[0], D2[0], N, ix[j - 1][i - 1], ix[j][i], ix[j][i - 1]); flat(under([A[0], B2[0], C2[0], D2[0]]), [0, -1, 0], dark, TIMBER, TI.upright + AG); } // the underside sags with the top, or a thin roof would show it through
          const a = g[j - 1][0], z = g[j][0], a2 = g[j - 1][nA], z2 = g[j][nA];
          if (a[3] && M.ends[0] !== 'none') flat([a[0], z[0], ...under([z[0], a[0]])], dirOf(M, -1, 0), fc, part, RO.cap + AG); if (a2[4] && M.ends[1] !== 'none') flat([a2[0], z2[0], ...under([z2[0], a2[0]])], dirOf(M, 1, 0), fc, part, RO.cap + AG); }
        for (const j of sd ? [0] : [0, g.length - 1]) for (let i = 1; i <= nA; i++) { const a = g[j][i - 1][0], z = g[j][i][0]; flat([a, z, ...under([z, a])], dirOf(M, 0, j ? -1 : sd || 1), fc, part, RO.cap + AG); }
        if (!lite && !o2.small && M.oe > .12) { const n = Math.max(2, Math.round(2 * M.hl / .6)); for (const q0 of sd ? [sd] : [-1, 1]) for (let i = 0; i <= n; i++) { const a = mix(-M.hl + .08, M.hl - .08, i / n), q1 = q0 * (M.w - .06), q2 = q0 * (M.Q - .05); if (M.endY(a) < M.side(q2)) continue; beam(M.map(a, q1, M.side(q1) - .07), M.map(a, q2, M.side(q2) - .07), .075, .12, trim); } }
      }
      for (const i of [0, 1]) if (M.yh[i] !== Infinity) { // a hipped end, or the half of one
        const s = i ? 1 : -1, aO = M.hl + M.ogs[i], aI = M.ridgeAt(i), rows = lines(aI, aO, 99).reverse(), wd = (a) => clamp(M.w - (M.endY(s * a) - E) / M.t1, 0, M.Q), n0 = nrm([s * M.tH, 1, 0]), N = M.along ? n0 : [0, n0[1], n0[0]], P = [[aO, -wd(aO)], [aO, wd(aO)], [aI, 0]].map(([a, q]) => M.map(s * a, q, H(s * a, q))); flat(P, N, c, part, kind, [[-wd(aO), 0], [wd(aO), 0], [0, (aO - aI) * secH]]); flat(under(P), [0, -1, 0], dark, TIMBER, TI.upright + AG); flat([P[0], P[1], ...under([P[1], P[0]])], dirOf(M, s, 0), fc, part, RO.cap + AG);
        for (const k of [-1, 1]) rope([M.map(s * aO, k * wd(aO), H(s * aO, k * wd(aO)) + .0), M.map(s * aI, 0, H(s * aI, 0))], .085, fc, RO.cap, TILE, 6);
      }
      if (!M.pent) { const a = -M.ridgeAt(0), z = M.ridgeAt(1), pts = lines(a, z, sag ? M.hl / 3 : 99).map((v) => M.map(v, 0, H(v, 0) - .01)); if (z - a > .1 && M.ends[1] !== 'none') rope(pts, cover === 'tin' || cover === 'boards' ? .06 : o2.small ? .07 : .105, fc, RO.cap, TILE, 6); else if (z - a > .1) rope(pts, .07, fc, RO.cap, TILE, 6); }
      if (!lite) for (const i of [0, 1]) if (M.ends[i] === 'gable' || M.ends[i] === 'half') { const s = i ? 1 : -1, a = s * (M.hl + M.ogs[i] + .018), bd = o2.barge || .2, qk = M.ends[i] === 'half' ? M.w - (M.yh[i] - M.tH * M.ogs[i] - E) / M.t1 : 0, y = (q) => M.side(q) + th * .5 - bd * .32, up = (k) => (M.along ? [0, 1, k * M.t1] : [k * M.t1, 1, 0]); if (M.pent) beam(M.map(a, -M.Q, y(-M.Q)), M.map(a, M.Q, y(M.Q)), .035, bd, trim, up(1)); else for (const k of [-1, 1]) beam(M.map(a, k * M.Q, y(k * M.Q)), M.map(a, k * qk, y(k * qk)), .035, bd, trim, up(k)); if (o2.finial && qk === 0) { const P = M.map(a, 0, M.e + M.rise); pole(add(P, [0, -.3, 0]), add(P, [0, .42, 0]), .035, .02, 5, trim, TI.beam); } }
    }
    const roofOver = (M, o2) => (soft ? softRoof(M, o2) : crispRoof(M, o2));
    /** A round roof: a cone, or a dome, turned about the middle; its covering laid down it. */
    function roundRoof(R0) {
      const dome = p.roof === 'dome', n = lite ? 16 : 36, rise = R0 * tn, RO2 = R0 + ov, kind = soft ? TH[p.cover] : RO[p.cover], part = soft ? THATCH : TILE, c = cov, th = tv, yU = (d) => (dome ? e + rise * (1.0 - Math.pow(d / R0, 2.1)) * (d > R0 ? .55 : 1) : e + tn * (R0 - d)), wob = soft ? .05 : 0, open = p.walls === 'open' || ov > .6, rows = lines(0, RO2, dome ? .28 * fineK : .5 * fineK, [.1, .3]).reverse();
      const at = (d, i, k) => { const t = Math.PI / 2 + i / n * 2 * Math.PI, y = yU(d) + k * th + (soft && d < .12 ? -.05 : 0), x = Math.cos(t), z = Math.sin(t), w = wob * noise(x * 2.2 + d * .6 + sd0, z * 2.2 + d * .4) * Math.min(1, d); return [x * d, y + w * k, z * d, x, z]; }, run = []; { let l = 0; rows.forEach((d, j) => { if (j) l += Math.hypot(d - rows[j - 1], yU(d) - yU(rows[j - 1])); run.push(l); }); } const LT = run[run.length - 1];
      const row = (k, flip) => rows.map((d, j) => Array.from({ length: n + 1 }, (_, i) => { const q = at(d, i, k), g = .05, sl = (yU(d + g) - yU(Math.max(0, d - g))) / (d < g ? d + g : 2 * g), N = nrm([-sl * q[3], 1, -sl * q[4]]).map((v) => (flip ? -v : v)), P = [q[0], q[1], q[2]]; return [P, put(P, N, flip ? dim(c, .5) : c, part, i / n * 2 * Math.PI * Math.max(.6, R0 * .8), LT - run[j], (flip ? soft ? TH.strands : RO.cap : kind) + AG), N]; })), sew = (g) => { for (let j = 1; j < g.length; j++) for (let i = 1; i <= n; i++) { const a = g[j - 1][i - 1], b2 = g[j - 1][i], c2 = g[j][i], d = g[j][i - 1], N = add(a[2], c2[2]); tri(a[0], b2[0], c2[0], N, a[1], b2[1], c2[1]); tri(a[0], c2[0], d[0], N, a[1], c2[1], d[1]); } };
      sew(row(1)); if (open || dome) sew(row(0, true)); else sew(row(0, true).slice(0, 3));
      const pf = soft ? [[0, 0], [.045, .2], [.04, .6], [-.06, 1]] : [[0, 0], [0, 1]], E = Array.from({ length: n + 1 }, (_, i) => { const A = at(RO2, i, 1), Z = at(RO2, i, 0); return pf.map(([o3, dn], k) => { const P = [mix(A[0], Z[0], dn) + A[3] * o3, mix(A[1], Z[1], dn), mix(A[2], Z[2], dn) + A[4] * o3], N = nrm([A[3], [.7, .2, -.1, -.5][k], A[4]]); return [P, put(P, N, dim(c, .84), part, i / n * 2 * Math.PI * RO2, -dn * th, (soft ? p.cover === 'turf' ? TH.turf : TH.ends : RO.cap) + AG), N]; }); });
      for (let i = 1; i <= n; i++) { for (let k = 1; k < pf.length; k++) { const a = E[i - 1][k - 1], b2 = E[i][k - 1], c2 = E[i][k], d = E[i - 1][k], N = add(a[2], c2[2]); tri(a[0], b2[0], c2[0], N, a[1], b2[1], c2[1]); tri(a[0], c2[0], d[0], N, a[1], c2[1], d[1]); } if (!lite && (p.cover === 'palm' || p.cover === 'brush')) { const m = 2, lo = E[i - 1][pf.length - 1], hi = E[i][pf.length - 1]; fringe(lo[0], hi[0], E[i][1][2], c, p.cover === 'palm' ? .42 : .24); if (p.cover === 'palm') for (const dj of [.34, .67]) { const d = RO2 * dj, A = at(d, i - 1, 1), Z = at(d, i, 1); fringe([A[0], A[1] + .05, A[2]], [Z[0], Z[1] + .05, Z[2]], [A[3] * 2.4, 0, A[4] * 2.4], dim(c, 1.06), .3); } } }
      const top = yU(0) + th; if (soft) { // the knot at the top
        if (dome || p.cover === 'brush') { for (let i = 0; i < 9; i++) { const t = i / 9 * 6.283 + r(), l = .3 + .35 * r(); pole([Math.cos(t) * .16, top - .12, Math.sin(t) * .16], [Math.cos(t + 2.6) * .22 * (1 + r()), top + l, Math.sin(t + 2.6) * .22 * (1 + r())], .022, .012, 4, dim(wood, .8 + .4 * r()), TI.pole); } rope(Array.from({ length: 9 }, (_, i) => [Math.cos(i / 8 * 6.283) * .17, top - .03, Math.sin(i / 8 * 6.283) * .17]), .025, [.36, .31, .23]); }
        else { pole([0, top - .22, 0], [0, top + .22, 0], .34, .1, 9, dim(c, .95), TH.straw, THATCH); rope(Array.from({ length: 10 }, (_, i) => [Math.cos(i / 9 * 6.283) * .22, top + .04, Math.sin(i / 9 * 6.283) * .22]), .022, [.36, .31, .23]); pole([0, top + .1, 0], [.02, top + .5, .01], .035, .02, 5, wood, TI.pole); } }
      if (dome && !lite) for (const k of [.45, .74, .95]) { const d = R0 * k; rope(Array.from({ length: 25 }, (_, i) => { const q = at(d, i * n / 24, 1); return [q[0], q[1] + .012, q[2]]; }), .02, dim(wood, .9)); } // the hoops that hold the brush down
      return yU;
    }

    /* ------------------------------------------------------------ what it stands on */
    const inRound = (s, t, k = 0) => !round || Math.hypot(s, t) < hw + k, treadAt = (s, t0, wd, kind) => { const g = gy(s, t0 - .5), dropTo = Math.min(-.02, g); return { drop: -dropTo, kind }; };
    /** Steps down from (s, t0) at floor level toward the front, wd wide: stone, or treads between strings. */
    function steps(s, t0, wd, timber) {
      let drop = -gy(s, t0 - .35); if (drop < .16) return; drop = -Math.min(gy(s, t0 - .35), gy(s, t0 - .25 - drop * 1.3)); if (drop < .16 || drop > 9) return; const n = Math.max(1, Math.ceil(drop / .19) - 1), rise = drop / (n + 1), go = .27;
      if (!timber) { for (let i = 0; i < n; i++) { const y = -(i + 1) * rise; block([s - wd / 2 - i * .05, s + wd / 2 + i * .05, t0 - (i + 1) * .3 - .02, t0], [s - wd / 2 - i * .05, s + wd / 2 + i * .05, t0 - (i + 1) * .3 - .02, t0], -drop - .3, y, dim(sillRock, .9 + .12 * r()), STONE, MA.dressed); } return; }
      const c = dim(p.wood === 'white' ? WOOD.drift : wood, .95); for (let i = 0; i < n; i++) { const y = -(i + 1) * rise, t = t0 - (i + .5) * go; beam([s - wd / 2, y - .02, t], [s + wd / 2, y - .02, t], .25, .04, c); } for (const k of [-1, 1]) { const x = s + k * (wd / 2 + .02); beam([x, -.05, t0 + .02], [x, -drop - .05, t0 - (n + .7) * go], .045, .22, c, [0, 1, 0]); }
      if (drop > .8 && !lite) for (const k of [-1, 1]) { const x = s + k * (wd / 2 + .05), E0 = [x, -drop + .95, t0 - n * go]; pole([x, -drop - .2, t0 - n * go], E0, .035, .035, 6, c, TI.pole); beam([x, .95, t0], E0, .05, .06, c); }
    }
    /** Boards at floor level over a rectangle, on joists and posts that go down to the ground. */
    function platform(s0, s1, t0, t1, posts, c = dim(p.wood === 'white' ? WOOD.drift : wood, 1.05)) {
      const P = [[s0, 0, t0], [s1, 0, t0], [s1, 0, t1], [s0, 0, t1]]; flat(P, [0, 1, 0], c, TIMBER, TI.upright + AG, P.map((q) => [q[2], q[0]])); flat(P.map((q) => [q[0], -.05, q[2]]), [0, -1, 0], dim(c, .6), TIMBER, TI.upright + AG, P.map((q) => [q[2], q[0]])); for (let i = 0; i < 4; i++) { const a = P[i], z = P[(i + 1) % 4], n = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i]; flat([a, z, [z[0], -.05, z[2]], [a[0], -.05, a[2]]], n, dim(c, .8), TIMBER, TI.beam + AG); }
      const nx = Math.max(1, Math.ceil((s1 - s0) / 2.3)), nz = Math.max(1, Math.ceil((t1 - t0) / 2.4)), pr = .085; for (let j = 0; j <= nz; j++) { const t = mix(t0 + .14, t1 - .14, j / nz); beam([s0 + .02, -.14, t], [s1 - .02, -.14, t], .1, .18, dim(c, .8)); if (posts) for (let i = 0; i <= nx; i++) { const s = mix(s0 + .15, s1 - .15, i / nx), g = gy(s, t); if (g < -.2) pole([s, g - .35, t], [s, -.06, t], pr * 1.08, pr, lite ? 5 : 8, dim(wood, .8 + .3 * r()), TI.pole); } }
      if (posts && !lite && -gy((s0 + s1) / 2, t0) > 1.1) for (const t of [t0 + .14, t1 - .14]) for (let i = 0; i < nx; i++) { const a = mix(s0 + .15, s1 - .15, i / nx), z = mix(s0 + .15, s1 - .15, (i + 1) / nx), g0 = gy(a, t), g1 = gy(z, t), u = i % 2; beam([a, u ? -.25 : g0 + .2, t], [z, u ? g1 + .2 : -.25, t], .04, .1, dim(wood, .85)); }
    }
    function rail(a, z, posts = 1.2) { const c = dim(wood, .95), L = Math.hypot(z[0] - a[0], z[1] - a[1]); if (L < .3) return; const n = Math.max(1, Math.round(L / posts)), P = (k, y) => [mix(a[0], z[0], k), y, mix(a[1], z[1], k)]; for (const y of [.95, .5]) pole(P(0, y), P(1, y), .035, .035, 6, c, TI.pole); for (let i = 0; i <= n; i++) pole(P(i / n, -.05), P(i / n, .98), .04, .038, 6, c, TI.pole); if (!lite) { const m = Math.max(1, Math.round(L / .42)); for (let i = 0; i < m; i++) { const k = (i + .5) / m; pole(P(k, .5), P(k, .95), .018, .018, 4, c, TI.pole, TIMBER, 0); } } }

    /* ------------------------------------------------------------ the building */
    const wing = p.wingAt, doorW = p.door === 'cart' ? clamp(W * .2, 1.8, 3.4) : round && p.door === 'open' ? clamp(W * .14, .75, 1.2) : .95, doorH = Math.min(p.door === 'cart' ? 3.5 : 1.98, h1 - (p.walls === 'frame' ? .22 : .14)), nWin = { none: 0, few: .2, some: .33, many: .46 }[p.windows];
    const yBase = p.base === 'ground' ? down : p.base === 'plinth' ? -.02 : -.02, hits = (h, L) => L.some((q) => q.x0 - .22 < h.x1 && q.x1 + .22 > h.x0 && q.y0 - .14 < h.y1 && q.y1 + .14 > h.y0), fits = (run, h, U) => { for (const x of [h.x0 - .06, (h.x0 + h.x1) / 2, h.x1 + .06]) { const q = run.at(x), t = typeof U === 'number' ? U : U(q[0], q[1]); if (t < h.y1 + .1) return false; h.top = Math.min(h.top ?? 99, t); } return true; };
    /** Windows along a run between xa and xb, in even bays; door: at which bay's middle, if any. */
    function layout(run, xa, xb, y, hgt, U, o2 = {}) {
      const L = xb - xa, out = []; if (L < .9) return out; const slit = p.door === 'cart', n = o2.n ?? Math.max(o2.door ? 1 : 0, Math.round(L * nWin * (o2.k ?? 1))), sillY = clamp(hgt * .37, .45, .95), wh = Math.min(slit ? 1 : p.glazing === 'lead' ? 1.05 : 1.12, hgt - sillY - (run.of === 'frame' ? .36 : .26));
      let dx = null; if (o2.door) { const m = Math.max(1, n), i = Math.floor((m - 1) / 2) + (m > 2 && m % 2 === 0 && r() < .5 ? 1 : 0); dx = o2.at ?? xa + L * (i + .5) / m; dx = clamp(dx, xa + doorW / 2 + .2, xb - doorW / 2 - .2); const h = { x0: dx - doorW / 2, x1: dx + doorW / 2, y0: 0, y1: doorH, door: true }; if (L > doorW + .35) { fits(run, h, U); out.push(h); run.door = dx; } }
      if (wh > .3) for (let i = 0; i < n; i++) { const bay = L / n, w = slit ? .2 : clamp(bay * .44, .45, p.glazing === 'lead' && p.windows === 'many' ? 1.6 : 1.02), x = xa + bay * (i + .5); const h = { x0: x - w / 2, x1: x + w / 2, y0: y + sillY, y1: y + sillY + wh, slit }; h.room = bay - w > 1.3; if (x - w / 2 > xa + .25 && x + w / 2 < xb - .25 && !hits(h, out) && !hits(h, o2.keepOff || []) && fits(run, h, U)) out.push(h); }
      return out;
    }
    const dress = (run, w, y0, yt, U, holes, o2 = {}) => { // the face of a run and all that is on it
      run.of = w; const wb = y0 <= .001 ? yBase : y0; face(run, wb, U, w, holes, { keep: o2.keep, u: o2.u }); for (const h of holes) (h.door ? doorIn : windowIn)(run, h); if (w === 'logs' && run.flat) logs(run, Math.max(wb, -.02), U, holes, run.side === 'left' || run.side === 'right'); if ((w === 'sticks' || w === 'bamboo')) poles(run, Math.max(wb, -.02), U, holes, w === 'bamboo' ? .1 : .15, w === 'bamboo' ? .047 : .042, w === 'bamboo');
      if (w === 'frame' && run.flat) timbers(run, y0, yt, typeof U === 'number' ? () => U : U, holes, o2.gable); if ((w === 'boards' || w === 'weather') && run.flat && !lite) { const F = frameAt(run, 0), cr = w === 'boards' && p.wood !== 'white' ? dim(C, .9) : trimC, tp = (x) => { const q = run.at(x); return typeof U === 'number' ? U : U(q[0], q[1]); }; slab(F, -.03, .08, wb, tp(.02), -.02, .03, cr, TIMBER, TI.beam, 'y'); slab(F, run.L - .08, run.L + .03, wb, tp(run.L - .02), -.02, .03, cr, TIMBER, TI.beam, 'y'); }
      if (w === 'mat' && run.flat && !lite) { const F = frameAt(run, 0), t = typeof U === 'number' ? U : h1; for (let i = 0, n = Math.max(2, Math.round(run.L / 1.1)); i <= n; i++) { const x = mix(.04, run.L - .04, i / n), q = run.at(x), y1 = typeof U === 'number' ? U : U(q[0], q[1]); for (const [a, z] of clear(holes, wb, y1, 'x0', 'x1', x - .04, x + .04, 0)) pole(F(x, a, .01), F(x, z, .01), .035, .035, 5, wood, TI.bamboo); } for (const k of [.05, .5, .95]) for (const [a, z] of clear(holes, 0, run.L, 'y0', 'y1', t * k - .03, t * k + .03, .01)) pole(F(a, t * k, .03), F(z, t * k, .03), .028, .028, 5, wood, TI.bamboo); }
    };
    const plinth = (q, sides) => { if (p.base !== 'plinth') return; const g = .06; for (const run of runs([q[0] - g, q[1] + g, q[2] - g, q[3] + g], Math.max(0, cornerOf(p.walls)), sides)) { run.of = 'rubble'; face(run, down, 0, stoneWall(p.walls) ? p.walls : 'rubble', [], { c: dim(rock, .93) }); const X = lines(run.x0, run.x1, run.bend ? .16 : 40); for (let i = 1; i < X.length; i++) { const a = run.at(X[i - 1]), z = run.at(X[i]), k = .12; flat([[a[0], 0, a[1]], [z[0], 0, z[1]], [z[0] - z[2] * k, 0, z[1] - z[3] * k], [a[0] - a[2] * k, 0, a[1] - a[3] * k]], [0, 1, 0], dim(rock, .95), STONE, MA.dressed + AG); } } };
    const deckD = p.frontD / 100, front = p.front; let doorS = 0, main = null, yRound = null;

    if (round) {
      const run = ringRun(hw), wl = p.walls; main = { U: () => e }; const gapHalf = doorW / 2 + .02, x0 = run.L / 2; yRound = roundRoof(hw);
      if (wl === 'open') { const n = Math.max(5, Math.round(run.L / 2.4)); for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 * Math.PI - Math.PI / 2, s = Math.cos(t) * hw * .93, q = Math.sin(t) * hw * .93; pole([s, gy(s, q) - .3, q], [s, e + tn * hw * .07 - .02, q], .095, .08, 8, dim(wood, .85 + .3 * r()), TI.pole); const t2 = (i + 1.5) / n * 2 * Math.PI - Math.PI / 2; pole([s, e - .06, q], [Math.cos(t2) * hw * .93, e - .06, Math.sin(t2) * hw * .93], .06, .06, 6, dim(wood, .9), TI.pole); pole([s, e + tn * hw * .07 - .1, q], [Math.cos(t) * .1, yRound(.1) - .07, Math.sin(t) * .1], .045, .035, 5, dim(wood, .75), TI.pole); } pole([0, gy(0, 0) - .3, 0], [0, yRound(0) - .05, 0], .12, .1, 8, wood, TI.pole);
        pole([0, .74, 0], [0, .8, 0], .62, .62, 12, dim(wood, 1.1), TI.beam, TIMBER, 3); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + .6, s = Math.cos(t) * 1.25, q = Math.sin(t) * 1.25; if (1.5 < hw) { pole([s, gy(s, q), q], [s, .45, q], .17, .18, 8, dim(wood, .95), TI.pole); } } }
      else { const hole = { x0: x0 - gapHalf, x1: x0 + gapHalf, y0: 0, y1: doorH, door: true }, holes = [hole]; run.door = x0; if (nWin && h1 > 1.5) for (const k of [-1, 1]) { const w = .55, x = x0 + k * run.L * .2; holes.push({ x0: x - w / 2, x1: x + w / 2, y0: .75, y1: Math.min(1.45, h1 - .25), small: true }); } if (p.base === 'plinth') face(Object.assign(ringRun(hw + .06), { of: 'rubble' }), down, .02, stoneWall(wl) ? wl : 'rubble', [], { c: dim(rock, .93) }); if (p.base === 'stilts') platform(-hw * .86, hw * .86, -hw * .86, hw * .86, true); dress(run, wl, 0, h1, e, holes);
        if (wl === 'wattle' && !lite) { const n = Math.round(run.L / .75); for (let i = 0; i < n; i++) { const x = run.L * (i + .5) / n; if (Math.abs(x - x0) < gapHalf + .1) continue; const q = run.at(x); pole([q[0] * 1.01, gy(q[0], q[1]) - .1, q[1] * 1.01], [q[0] * 1.01, e + .05, q[1] * 1.01], .055, .05, 6, dim(wood, .85 + .3 * r()), TI.pole); } } }
    } else {
      const q0 = [-hw, hw, -hd, hd], lowW = p.walls, upW = p.upper, pent = p.roof === 'pent', endK = p.roof, qU = [-hw, hw, -hd - J, hd], along = !across, overV = across && front === 'veranda' ? deckD + .15 : 0;
      const spec = along ? { along, cs: 0, ct: -J / 2, hl: hw, hw: hd + J / 2, e, pent, ends: [endK, endK].map((k) => (k === 'pent' ? 'gable' : k)) } : { along, cs: 0, ct: 0, hl: hd, hw, e, ends: [endK, endK], ogs: overV ? [overV, null] : null };
      const fr = wing ? (wing.side < 0 ? [wing.s + wing.w / 2, hw] : [-hw, wing.s - wing.w / 2]) : [-hw, hw], dorm = [], nD = along ? p.dormers : 0, ch = []; // where the front of the main range is free
      if (p.chimney === 'ridge') ch.push((wing ? -wing.side * hw * .12 : (r() < .5 ? -1 : 1) * hw * .22));
      const dSeat = []; for (let i = 0; i < nD; i++) { const a = fr[0] + (fr[1] - fr[0]) * (i + .5) / nD, room = (fr[1] - fr[0]) / nD; if (room < 1.7) continue; dSeat.push(a); if (soft) { const y0 = two ? e - .72 : e - .42, y1 = e + .5; dorm.push({ a, sd: -1, b: Math.min(1.75, room * .52), foot: e - ov * tn - .12, head: y1 + .36, y0, y1, w: .9 }); } }
      if (soft) spec.dorm = dorm; main = bodyOf(spec); const t0W = wing ? -hd - J - wing.reach : 0, WB = wing ? bodyOf({ along: false, cs: wing.s, ct: (t0W + main.ct) / 2, hl: (main.ct - t0W) / 2, hw: wing.w / 2, e, ends: [endK, 'none'] }) : null; // the wing's roof runs from its front back to the main ridge, where it is lost in the larger roof
      const keepsOf = (run, M) => { const K = [], al = M.along ? 0 : 1, crossing = Math.abs(run.d[al]) < .5; const put2 = (q) => { const s = M.along ? [run.at(0)[0], M.ct + q] : [M.cs + q, run.at(0)[1]], x = (s[0] - run.a[0]) * run.d[0] + (s[1] - run.a[1]) * run.d[1]; K.push(x); }; if (crossing) { put2(0); for (const i of [0, 1]) if (M.ends[i] === 'half') { const k = M.w - (M.yh[i] - M.e) / M.t1; put2(k); put2(-k); } } else for (const d of M.dorm || []) for (let k = -1; k <= 1.001; k += .2) { const a = d.a + k * d.b, x = (M.cs + a - run.a[0]) * run.d[0] + (M.ct - run.a[1]) * run.d[1] * 0; K.push(x); } return K; };
      const gableOf = (run, M, kp) => { const al = M.along ? 0 : 1; if (Math.abs(run.d[al]) > .5 || M.pent) return null; const i = run.at(0)[al] < (M.along ? M.cs : M.ct) ? 0 : 1; return M.ends[i] === 'hip' || M.ends[i] === 'none' ? null : { x: kp[0], a: 0, z: run.L, keep: kp.slice(1) }; };
      const open = lowW === 'open', endsN = { none: 0, few: 0, some: 1, many: Math.max(1, Math.round(D * .28)) }[p.windows], stackEnd = (sd) => (along ? p.chimney === 'both' || p.chimney === 'end' && sd === (wing ? -wing.side : endSide) : false), endSide = r() < .5 ? -1 : 1;
      /** One storey of one range: q its rectangle; M the roof over it (the top storey), or the height of the floor above. */
      function storey(q, w, y, yt, M, k, isWing) {
        const sides = isWing ? ['front', wing.side < 0 ? 'right' : 'left', wing.side < 0 ? 'left' : 'right'] : null, rs = runs(q, cornerOf(w), sides), top = M ? M.U : yt;
        for (const run of rs) { run.of = w; if (!run.flat) { dress(run, w, y, yt, top, []); continue; } const kp = M ? keepsOf(run, M) : [], ga = M ? gableOf(run, M, kp) : null; let holes = [], xa = 0, xb = run.L;
          const ht = (M ? M.e : yt) - y - (k && !M ? 0 : 0);
          if (run.side === 'front' && !isWing) { xa = fr[0] + hw; xb = fr[1] + hw; if (M && M.dorm) for (const d of M.dorm) { const x = d.a + hw, h = { x0: x - d.w / 2, x1: x + d.w / 2, y0: d.y0, y1: d.y1, small: true, dormer: true }; if (fits(run, h, top)) holes.push(h); } const wantDoor = k === 0 && !(across && W < 1.6), at = wing ? (wing.side < 0 ? xa + 1.15 : xb - 1.15) : across && xb - xa < 4.5 ? (xa + xb) / 2 : undefined, got = layout(run, xa, xb, y, k ? ht : h1, top, { door: wantDoor, keepOff: holes, at: wing && p.door !== 'cart' ? at : across ? at : undefined }); holes = holes.concat(got); if (run.door != null) doorS = run.door - hw; }
          else if (run.side === 'front') holes = layout(run, 0, run.L, y, k ? ht : h1, top, { n: nWin ? Math.max(1, Math.round(run.L * nWin * .7)) : 0 });
          else if (run.side === 'back') { const lean = p.leanto === 'rear' && k === 0; if (!lean) holes = layout(run, 0, run.L, y, k ? ht : h1, top, { k: .6 }); }
          else if (!isWing) { const sd = run.side === 'right' ? 1 : -1; if (!stackEnd(sd)) holes = layout(run, 0, run.L, y, k ? ht : h1, top, { n: endsN }); }
          else if (run.side === (wing.side < 0 ? 'left' : 'right')) holes = layout(run, 0, run.L, y, k ? ht : h1, top, { n: wing.reach > 2.6 && nWin ? 1 : 0 });
          if (ga && nWin && M.rise > 1.9 && !(stackEnd(run.side === 'right' ? 1 : -1) && !isWing && along)) { const wd = p.door === 'cart' ? .5 : .55, y0 = M.e + .3, h = { x0: ga.x - wd / 2, x1: ga.x + wd / 2, y0, y1: y0 + .68, small: true }; if (!hits(h, holes) && fits(run, h, top)) holes.push(h); }
          dress(run, w, y, M ? M.e : yt, top, holes, { keep: kp, gable: ga }); }
      }
      const qW = wing ? [wing.s - wing.w / 2, wing.s + wing.w / 2, -hd - wing.reach, -hd] : null;
      if (!open) { plinth(q0); if (qW) plinth([qW[0], qW[1], qW[2], qW[3]], ['front', 'left', 'right']); } if (p.base === 'stilts') { platform(-hw - .05, hw + .05, -hd - .05, hd + .05, true); if (qW) platform(qW[0] - .05, qW[1] + .05, qW[2] - .05, qW[3], true); }
      if (open) { // posts, plates and braces: one can stand under it
        const nx = Math.max(1, Math.round(W / 2.6)), nz = Math.max(1, Math.round(D / 3.2)), c = () => dim(wood, .85 + .3 * r()); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { if (i > 0 && i < nx && j > 0 && j < nz) continue; const s = mix(-hw + .1, hw - .1, i / nx), t = mix(-hd + .1, hd - .1, j / nz), y1 = main.U(s, t) - .04; pole([s, p.base === 'stilts' ? -.04 : gy(s, t) - .3, t], [s, y1, t], .09, .08, 8, c(), TI.pole); } for (const t of [-hd + .1, hd - .1]) beam([-hw - .1, e - .02, t], [hw + .1, e - .02, t], .12, .16, c()); for (const s of [-hw + .1, hw - .1]) beam([s, e - .1, -hd], [s, e - .1, hd], .12, .16, c()); if (p.base !== 'stilts' && p.base === 'plinth') platform(-hw, hw, -hd, hd, true);
      } else if (two) {
        const y2 = h1 + .22, belt = (run) => { run.of = upW; face(run, h1 - .001, y2, upW); if (upW === 'frame' && run.flat) slab(frameAt(run, 0), 0, run.L, h1 - .01, y2 + .01, -.02, .05, wood, TIMBER, TI.beam); }; storey(q0, lowW, 0, h1, null, 0); if (qW) storey(qW, lowW, 0, h1, null, 0, true); const jut = (s0, s1, t) => { const z = t - J; if (J > .04) { flat([[s0, h1, z], [s1, h1, z], [s1, h1, t], [s0, h1, t]], [0, -1, 0], dim(wood, .7), TIMBER, TI.upright + AG); const n = Math.max(2, Math.round((s1 - s0) / .5)); if (!lite) for (let i = 0; i <= n; i++) { const s = mix(s0 + .1, s1 - .1, i / n); beam([s, h1 - .07, t + .05], [s, h1 - .07, z - .05], .13, .15, dim(wood, .9 + .2 * r())); } beam([s0, h1 + .1, z - .005], [s1, h1 + .1, z - .005], .14, .24, wood); for (const s of [s0 + .11, s1 - .11]) if (!lite) { beam([s, h1 - .75, t - .04], [s, h1 - .12, z + .08], .15, .16, wood, [0, .5, 1]); } } else if (upW !== lowW) beam([s0 - .02, h1 + .1, t], [s1 + .02, h1 + .1, t], .12, .22, wood); };
        // The floor between: a band of wall in the lower storey's own stuff where nothing juts.
        for (const run of runs(J > .04 ? [-hw, hw, -hd - J, hd] : q0, cornerOf(upW))) { belt(run); } storey(qU, upW, y2, e, main, 1); jut(wing && wing.side < 0 ? fr[0] : -hw, wing && wing.side > 0 ? fr[1] : hw, -hd); if (qW) { const qq = [qW[0], qW[1], qW[2] - J, -hd - J]; for (const run of runs(qq, cornerOf(upW), ['front', 'left', 'right'])) { belt(run); } storey(qq, upW, y2, e, WB, 1, true); jut(qW[0], qW[1], qW[2]); }
      } else { storey(q0, lowW, 0, h1, main, 0); if (qW) storey(qW, lowW, 0, h1, WB, 0, true); }
      const fin = p.cover === 'boards' && across; roofOver(main, { open: open || overV > 0, finial: fin }); if (WB) roofOver(WB, {});
      // Gabled dormers, on a roof of tiles or slates.
      if (!soft) for (const a of dSeat) { const w = .62, t0 = -main.w + .28, E = e + .28 * tn + .92, t2 = Math.min(1.1, tn), rz = E + w * t2, back = Math.min(-.05, -(main.w - (rz - e) / tn)), z0 = main.ct + t0, M = bodyOf({ along: false, cs: a, ct: main.ct + (t0 + back) / 2, hl: (back - t0) / 2, hw: w, e: E, tn: t2, og: .14, ov: .13, ends: ['gable', 'none'] }); const run = line('front', [a - w, z0], [1, 0], [0, -1], 2 * w), y0 = e + .28 * tn - .1, dw = upW === 'frame' || upW === 'boards' || upW === 'weather' ? upW : upW === 'logs' ? 'boards' : upW === 'coursed' || upW === 'rubble' || upW === 'drystone' ? 'lime' : upW, h = { x0: w - .38, x1: w + .38, y0: y0 + .24, y1: E - .03, small: true, depth: .09 }; run.of = dw; face(run, y0, M.U, dw, [h], { keep: [w] }); windowIn(run, h);
        for (const k of [-1, 1]) { const s = a + k * w, P = [[s, y0, z0], [s, E, z0], [s, E, main.ct - main.w + (E - e) / tn + .1]]; flat(P, [k, 0, 0], tone(dw), OF[dw][0], OF[dw][1] + AG); } if (dw === 'frame' && !lite) { const F = frameAt(run, 0); slab(F, 0, .12, y0, E, -.02, .03, wood, TIMBER, TI.beam, 'y'); slab(F, 2 * w - .12, 2 * w, y0, E, -.02, .03, wood, TIMBER, TI.beam, 'y'); slab(F, .12, 2 * w - .12, E, E + .1, -.02, .03, wood, TIMBER, TI.beam); } crispRoof(M, { small: true, tv: Math.min(tv, .08), barge: .14 }); }
      // The lean-to along the back.
      if (p.leanto === 'rear') { const ld = 2.1, sl = Math.min(tn * .7, (h1 - .1 - 1.55) / ld), hi = Math.min(e - ov * tn * .5, h1 + .1) - .05, lw = W * .7 / 2, cs = (r() - .5) * W * .26, top = (s, t) => hi - sl * (t - hd), q = [cs - lw, cs + lw, hd, hd + ld], M = bodyOf({ along: true, cs, ct: hd + ld / 2, hl: lw, hw: ld / 2, e: hi - sl * ld, tn: sl, pent: true, ends: ['gable', 'gable'], og: .15, ov: .22 }), lwall = lowW === 'frame' || lowW === 'cob' ? lowW : lowW; if (p.base === 'plinth') plinth([q[0], q[1], hd + .06, q[3]], ['right', 'back', 'left']);
        for (const run of runs(q, cornerOf(lwall), ['right', 'back', 'left'])) { run.of = lwall; const hs = run.side === 'back' ? [{ x0: run.L * .3 - .42, x1: run.L * .3 + .42, y0: 0, y1: Math.min(1.85, hi - sl * ld - .12), door: true }] : []; const d0 = p.door; if (hs.length && d0 !== 'open') p.door = 'plank'; dress(run, lwall, 0, hi - sl * ld, top, hs.filter((h) => h.y1 > 1.3)); p.door = d0; } roofOver(M, { small: true, tv: Math.min(tv, soft ? .26 : .1) }); }
      // Chimneys.
      const stack = (s, t, yb, end) => { const mat = p.stack === 'stone' ? [STONE, MA.rubble, dim(rock, .97)] : [STONE, MA.brick, [.56, .30, .21]], topY = main.e + main.rise + tv + (p.stack === 'shafts' ? .35 : .75), bk = [mat[2], mat[0], mat[1]], a = .46, d = .36; if (end) { const sd = Math.sign(s), lo = [s - (sd < 0 ? .62 : .1), s + (sd < 0 ? .1 : .62), t - .95, t + .95], ys = e * .62, mid = [s - (sd < 0 ? .55 : .1), s + (sd < 0 ? .1 : .55), t - .42, t + .42]; block(lo, lo, down, ys, ...bk, false); block(lo, mid, ys, ys + .8, ...bk, false); block(mid, mid, ys + .8, topY, ...bk); cap(mid, topY, bk); } else { const q = [s - a, s + a, t - d, t + d]; block(q, q, yb, topY, ...bk); cap(q, topY, bk); } };
      const cap = (q, y, bk) => { const g = (k) => [q[0] - k, q[1] + k, q[2] - k, q[3] + k], cs = (q[0] + q[1]) / 2, ct = (q[2] + q[3]) / 2, longS = q[1] - q[0] > q[3] - q[2]; if (p.stack === 'shafts') { block(g(.05), g(.05), y - .06, y + .1, ...bk); const n = 3, L0 = (longS ? q[1] - q[0] : q[3] - q[2]) + .15; for (let i = 0; i < n; i++) { const k = (i - 1) * L0 / 2.6, P = (v) => (longS ? [cs + k, v, ct] : [cs, v, ct + k]), c = dim(bk[0], .94 + .14 * r()); pole(P(y + .1), P(y + .3), .2, .17, 8, c, MA.brick, STONE, 0); pole(P(y + .3), P(y + 1.45), .135, .135, 8, c, MA.brick, STONE, 0); pole(P(y + 1.45), P(y + 1.6), .15, .215, 8, c, MA.brick, STONE, 0); pole(P(y + 1.6), P(y + 1.72), .215, .2, 8, c, MA.brick, STONE); } return; }
        block(g(.06), g(.06), y - .1, y, ...bk); block(g(.02), g(.02), y, y + .1, ...bk); for (const k of [-1, 1]) { const P = (v) => (longS ? [cs + k * .2, v, ct] : [cs, v, ct + k * .2]); pole(P(y + .1), P(y + .5), .12, .1, lite ? 5 : 8, [.62, .36, .25], RO.cap, TILE, 0); pole(P(y + .46), P(y + .52), .115, .115, lite ? 5 : 8, [.58, .33, .23], RO.cap, TILE); } };
      if (along && p.chimney !== 'none') { if (p.chimney === 'ridge') stack(ch[0], main.ct + (p.stack === 'shafts' ? 0 : .12), e, false); else for (const sd of [-1, 1]) if (stackEnd(sd)) stack(sd * hw, main.ct, 0, true); } else if (p.chimney !== 'none') stack(r() < .5 ? -hw * .4 : hw * .4, hd * .25, e, false);
    }

    /* ------------------------------------------------------------ at the door */
    const tF = round ? -hw : -hd, sand = p.cover === 'palm' || p.walls === 'bamboo' || p.walls === 'mat' || p.base === 'stilts', hasDoor = p.walls !== 'open', dS = round ? 0 : doorS;
    if (front === 'porch' && hasDoor) { const w = doorW / 2 + .32, pe = Math.min(2.12, round ? 1.98 : h1 - .02), t2 = Math.min(tn, two ? .8 : 1.05), dp = deckD, M = bodyOf({ along: false, cs: dS, ct: tF - dp / 2 + (round ? .35 : .1), hl: dp / 2 + (round ? .35 : .1), hw: w, e: pe, tn: t2, og: .22, ov: .2, ends: ['gable', 'none'] }), zf = tF - dp + .1; roofOver(M, { small: true, step: .3, tv: soft ? .22 : Math.min(tv, .09), open: true });
      for (const k of [-1, 1]) { const s = dS + k * (w - .08), g = gy(s, zf); beam([s, g - .2, zf], [s, pe + .04, zf], .13, .13, wood, [0, 0, 1]); beam([s, pe - .03, zf - .08], [s, pe - .03, tF + .05], .11, .14, wood); if (!lite) { beam([s, pe - .55, zf], [s - k * .42, pe - .06, zf], .08, .09, wood, [0, 0, 1]); } } beam([dS - w, pe - .02, zf], [dS + w, pe - .02, zf], .12, .15, wood); const F = (x, y) => [dS + x, y, zf - .03]; flat([F(-w + .05, pe), F(w - .05, pe), F(0, pe + (w - .05) * t2)], [0, 0, -1], soft ? dim(cov, .6) : tone(p.walls === 'frame' ? 'frame' : 'lime'), soft ? THATCH : p.walls === 'frame' ? DAUB : TIMBER, (soft ? TH.strands : p.walls === 'frame' ? 0 : TI.upright) + AG); beam(F(0, pe), F(0, pe + w * t2 - .05), .09, .05, wood, [0, 0, 1]);
      steps(dS, tF + .0, doorW + .2, p.base === 'stilts'); }
    else if ((front === 'veranda' || front === 'deck') && hasDoor) {
      const wd = round ? doorW / 2 + .75 : hw + (p.plan === 'row' ? .0 : .05), s0 = round ? -wd : wingFree(-wd), s1 = round ? wd : wingFree(wd, 1), t0 = tF - deckD, t1 = tF + (round ? .45 : .02), c2 = s1 - s0; platform(s0, s1, t0, t1, true); const dw = clamp(doorW + .15, .9, c2), sS = clamp(dS, s0 + dw / 2, s1 - dw / 2);
      if (front === 'veranda' && !round) { if (across) { for (const k of [-1, 1]) { const s = k * (hw - .1); pole([s, -.05, t0 + .12], [s, main.U(s, -hd - .01) - .03, t0 + .12], .075, .07, 8, wood, TI.pole); beam([s, e - .03, t0], [s, e - .03, -hd], .1, .14, wood); } beam([-hw, e - .08, t0 + .12], [hw, e - .08, t0 + .12], .1, .15, wood); }
        else { const sl = .2, hi = Math.min(h1 - .02, soft ? e - .05 : e - .05, 2.9), eL = hi - sl * deckD, M = bodyOf({ along: true, cs: (s0 + s1) / 2, ct: tF - deckD / 2, hl: c2 / 2, hw: deckD / 2, e: eL, tn: sl, pent: true, ends: ['gable', 'gable'], og: .15, ov: .2 }); // it falls toward the front: the pent's own slope, turned about
          const MM = { ...M, side: (v) => eL + sl * (M.w + v) }; MM.under = (a, v) => MM.side(v); MM.U = (s, t) => MM.under(...M.inv(s, t)); if (soft) softRoof(MM, { small: true, tv: .2, open: true }); else { const th = Math.min(tv, .08), P = (a, v) => M.map(a, v, MM.side(v) + th), a0 = M.A0, a1 = M.A1, Q = M.Q, q = [P(a0, -Q), P(a1, -Q), P(a1, deckD / 2 + .02), P(a0, deckD / 2 + .02)], k = Math.sqrt(1 + sl * sl), lw = q.map((v) => [v[0], v[1] - th, v[2]]); flat(q, [0, 1, 0], cov, TILE, RO[p.cover] + AG, [[a0, 0], [a1, 0], [a1, (Q * 2) * k], [a0, (Q * 2) * k]]); flat(lw, [0, -1, 0], dim(wood, .8), TIMBER, TI.upright + AG); flat([q[0], q[1], lw[1], lw[0]], [0, 0, -1], dim(cov, .8), TILE, RO.cap + AG); flat([q[0], q[3], lw[3], lw[0]], [-1, 0, 0], dim(cov, .8), TILE, RO.cap + AG); flat([q[1], q[2], lw[2], lw[1]], [1, 0, 0], dim(cov, .8), TILE, RO.cap + AG); }
          const n = Math.max(1, Math.round(c2 / 2.3)), y1 = MM.side(-M.w + .1); for (let i = 0; i <= n; i++) { const s = mix(s0 + .1, s1 - .1, i / n); if (Math.abs(s - sS) < .55 && i && i < n) continue; pole([s, -.05, t0 + .1], [s, y1 - .1, t0 + .1], .075, .07, 8, dim(wood, .9 + .2 * r()), TI.pole); if (!lite) for (const k of [-1, 1]) if (s + k * .4 > s0 && s + k * .4 < s1) beam([s, y1 - .6, t0 + .1], [s + k * .42, y1 - .14, t0 + .1], .06, .08, wood, [0, 0, 1]); } beam([s0, y1 - .1, t0 + .1], [s1, y1 - .1, t0 + .1], .11, .16, wood); if (!lite) for (let i = 0, m = Math.round(c2 / .7); i <= m; i++) { const s = mix(s0 + .05, s1 - .05, i / m); beam([s, MM.side(-M.w) - .05, t0 + .02], [s, hi - .06, tF], .06, .09, dim(wood, .9)); } } }
      if (p.base === 'stilts' && raise > .3 || front === 'veranda') if (p.plan !== 'row') { rail([s0 + .08, t0 + .1], [sS - dw / 2 - .05, t0 + .1]); rail([sS + dw / 2 + .05, t0 + .1], [s1 - .08, t0 + .1]); rail([s0 + .08, t0 + .1], [s0 + .08, tF - .12]); rail([s1 - .08, t0 + .1], [s1 - .08, tF - .12]); }
      steps(sS, t0, dw - .1, true);
    } else if (hasDoor) steps(dS, tF, doorW + .25, p.base === 'stilts');
    function wingFree(v, hi) { if (!wing) return v; return hi ? (wing.side > 0 ? Math.min(v, wing.s - wing.w / 2 - .02) : v) : (wing.side < 0 ? Math.max(v, wing.s + wing.w / 2 + .02) : v); }

    /* ------------------------------------------------------------ what stands about it */
    if (p.extras === 'some' && !lite) {
      const hut = round || p.walls === 'sticks' || p.walls === 'wattle', S = (s, t, y = 0) => [s, gy(s, t) + y, t];
      const barrel = (s, t) => { const c = [.36, .25, .16], g = gy(s, t); pole([s, g, t], [s, g + .4, t], .24, .29, 10, c, TI.upright, TIMBER, 0); pole([s, g + .4, t], [s, g + .8, t], .29, .24, 10, c, TI.upright, TIMBER); for (const y of [.12, .4, .7]) pole([s, g + y - .02, t], [s, g + y + .02, t], y === .4 ? .298 : .272, y === .4 ? .298 : .272, 10, [.16, .15, .15], 0, 10, 0); };
      const wall = (k) => (round ? Math.sqrt(Math.max(0, hw * hw - k * k)) : hd), fr = front === 'veranda' || front === 'deck' ? deckD + .3 : 0;
      if (p.walls === 'open') { /* its table and stools stand inside */ }
      else if (hut && !sand) { const c = S(hw * .55 + .6, tF - 2.3 - (front === 'porch' ? .6 : 0)); for (let i = 0; i < 9; i++) { const t = i / 9 * 6.283; const q = S(c[0] + Math.cos(t) * .5, c[2] + Math.sin(t) * .5, .05); lump(q, .12 + .04 * r(), .1, dim(ROCK[p.stone], .8 + .3 * r()), STONE, MA.boulder, 5); } for (let i = 0; i < 4; i++) { const t = i * 1.57 + .4; pole([c[0] + Math.cos(t) * .38, c[1] + .04, c[2] + Math.sin(t) * .38], [c[0] - Math.cos(t) * .05, c[1] + .3, c[2] - Math.sin(t) * .05], .045, .035, 5, [.12, .1, .09], TI.pole); } const q = S(-doorW * .5 - .65, -wall(doorW * .5 + .65) - .35); lump(add(q, [0, .2, 0]), .2, .22, [.55, .33, .22], DAUB, 0, 9); const q2 = S(-doorW * .5 - 1.1, -wall(Math.min(hw * .9, doorW * .5 + 1.1)) - .5); lump(add(q2, [0, .14, 0]), .15, .15, [.48, .30, .21], DAUB, 0, 9); }
      else if (sand) { const s = hw + .35, t = -hd * .4, g = gy(s, t), N = nrm([1, .25, 0]), c = hex(B.hsl((p.hue + 170) % 360, 60, 62)), P = [], n = 14; for (let i = 0; i < n; i++) { const k = i / n * 2 * Math.PI, y = Math.sin(k) * 1.05, w = Math.cos(k) * .27 * (1 - .12 * Math.sin(k)); P.push([s + .33 - (y + 1.05) * .2, g + .02 + (y + 1.05) * .96, t + w]); } for (const [o3, sg] of [[.03, 1], [-.03, -1]]) { const m = add([s + .33 - 1.05 * .2, g + .02 + 1.05 * .96, t], N, o3); for (let i = 0; i < n; i++) flat([m, add(P[i], N, o3 * .3), add(P[(i + 1) % n], N, o3 * .3)], N.map((v) => v * sg), i % 7 === 3 ? [.94, .93, .88] : c, 10, 0, [[0, .6], [0, .6], [0, .6]]); } // a surfboard against the wall
        const b0 = S(-hw - .55, -hd * .3); block([b0[0] - .32, b0[0] + .32, b0[2] - .25, b0[2] + .25], [b0[0] - .32, b0[0] + .32, b0[2] - .25, b0[2] + .25], b0[1] - .05, b0[1] + .42, [.55, .47, .36], TIMBER, TI.lap); rope(Array.from({ length: 13 }, (_, i) => [b0[0] + Math.cos(i / 6 * 6.283) * .17, b0[1] + .44 + i * .006, b0[2] + Math.sin(i / 6 * 6.283) * .17]), .025, [.66, .58, .42]); }
      else { // firewood stacked at the end, a butt under the eaves, a bench by the door
        const sd = wing ? -wing.side : 1, x0 = sd * (hw + .42 + (p.chimney !== 'none' && p.chimney !== 'ridge' ? 0 : 0)), t0 = hd * .25, n = 7; for (let j = 0; j < 5; j++) for (let i = 0; i < n - (j % 2); i++) { const t = t0 + (i + (j % 2) * .5) * .165, g = gy(x0, t), y = g + .08 + j * .145; if (t > hd - .1) continue; const rr = .066 + .018 * r(), c = dim([.47, .35, .23], .85 + .3 * r()); pole([x0 - .22, y, t], [x0 + .22, y, t], rr, rr, 6, c, TI.pole, TIMBER, 3); }
        if (p.plan !== 'row') { barrel(-sd * (hw - .45), tF - .42 - fr); const bs = clamp(dS + (dS > 0 ? -1 : 1) * 1.9, -hw + 1, hw - 1); if (front === 'none' || front === 'porch') if (!wing && p.door !== 'cart') { const t = tF - .42, g = gy(bs, t), c = dim(wood, 1.15); beam([bs - .7, g + .43, t], [bs + .7, g + .43, t], .3, .05, c); for (const k of [-1, 1]) beam([bs + k * .55, g - .05, t], [bs + k * .55, g + .41, t], .24, .07, c, [1, 0, 0]); } }
      }
    }
  }
  function hex(s) { return s && /^#[0-9a-f]{6}$/i.test(s) ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) : null; }

  /* ================================================================ the materials
   * ruSkin(colour, where, normal, view, k, info): k is SKIN's number; info: metres along and up the surface, the kind + the age.
   * The host's own: noise, hash, mgVis, sky, skin (buildings.js's photographs), roomIn, night, glow. */
  const GLSL = `
  vec3 ruBump(vec3 n,vec3 a,vec3 b,float h,float k){ // the normal turned by a height in metres, from how it changes across the screen
    vec3 r1=cross(b,n),r2=cross(n,a);float d=dot(a,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);
    vec3 m=abs(d)*n-k*g;float l=dot(m,m);return l>1e-20?m*inversesqrt(l):n;
  }
  // Field stones: how far to the nearest joint, in metres or nearly; id: which stone.
  float ruStones(vec2 q,vec2 size,out vec2 id){
    q/=size;vec2 i=floor(q),f=q-i;float d1=9.,d2=9.;id=i;
    for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(float(x),float(y)),c=i+g;vec2 o=vec2(hash(c+.3),hash(c*1.7+5.1))*.74+.13;vec2 r=abs(g+o-f);float d=mix(length(r),max(r.x,r.y*1.05),.45);
      if(d<d1){d2=d1;d1=d;id=c;}else if(d<d2)d2=d;}
    return (d2-d1)*min(size.x,size.y)*.5;
  }
  vec3 ruSkin(vec3 c,vec3 p,inout vec3 n,vec3 view,float k,vec3 info){
    float kind=floor(info.z+.001),age=clamp(info.z-kind,0.,1.);vec2 at=info.xy;vec3 wn=n,a=dFdx(p),b=dFdy(p);
    vec2 ux=dFdx(at),uy=dFdy(at);float fp=max(length(ux),length(uy)),det=ux.x*uy.y-uy.x*ux.y;
    vec3 T=normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-5,0.,0.)),U=normalize(cross(n,T));
    if(abs(det)>1e-12){vec3 t=(a*uy.y-b*ux.y)/det,u=(b*ux.x-a*uy.x)/det;if(dot(t,t)>1e-8&&dot(u,u)>1e-8){T=normalize(t);U=normalize(u);}}
    bkRough=.86;bkMetal=0.;float big=noise(at*.55+3.7),mid=noise(at*2.3+11.);
    if(k<23.5){ // ------------------------------------------------ what is laid on soft roofs
      float near=mgVis(.05,fp),soft=mgVis(.5,fp);
      if(kind>4.5&&kind<5.5){ // turf: grass over sods, with what flowers in it
        float t=noise(at*vec2(38.,15.)),t2=noise(at*vec2(13.,7.)+t),fl=step(.965,hash(floor(at*9.)))*near*step(.3,n.y)*step(0.,at.y)*smoothstep(.42,.24,length(fract(at*9.)-.5));
        c*=.62+.5*big+.34*(t2-.5)*soft+.5*(t-.5)*near;c=mix(c,vec3(.47,.42,.2),.45*smoothstep(.45,.8,mid));
        if(n.y<.35){float row=at.y/.17,e=abs(fract(row)-.5);c=mix(c,vec3(.25,.19,.12)*(.7+.6*t2),.55);c*=1.-.45*smoothstep(.36,.5,e)*mgVis(.17,fp);n=ruBump(n,a,b,.02*smoothstep(.5,.3,e),mgVis(.17,fp));}
        c=mix(c,vec3(.86,.82,.52),fl);n=ruBump(n,a,b,.03*t2+.014*t,soft);return c;
      }
      float s1=noise(vec2(at.x*64.,at.y*3.1)),s2=noise(vec2(at.x*23.+2.*big,at.y*1.3+4.)),s3=noise(vec2(at.x*7.5,at.y*.7+9.));
      if(kind>.5&&kind<1.5){ // the cut ends of it, along an eave
        float d=noise(at*vec2(95.,120.)),d2=noise(at*vec2(34.,52.));
        c*=.70+.34*(d2-.5)*soft+.9*(d-.5)*near+.22*big;c*=1.-.22*smoothstep(.0,-.3,at.y);bkAO=.92;return c;
      }
      if(kind>5.5){c*=.72+.55*(s1-.5)*near+.5*(s2-.5)*soft+.3*s3;n=ruBump(n,a,b,.008*s1,near);return c;}
      if(kind>2.5&&kind<3.5){ // palm: broad leaves in courses, each split into fingers
        float row=at.y/.34+.45*abs(fract(at.x*1.9+.5*floor(at.y/.34))-.5),e=fract(row),lf=floor(at.x*3.8+.5*floor(row)),finger=abs(fract(at.x*17.+e*.6+hash(vec2(lf,floor(row)))*3.)-.5);
        c*=.74+.36*hash(vec2(lf,floor(row)))*soft+.22*(big-.5);c*=mix(1.,.62+.5*smoothstep(0.,.45,e),soft);c*=1.-.4*smoothstep(.3,.5,finger)*mgVis(.06,fp);
        n=ruBump(n,a,b,.05*e*.34+.012*(1.-finger),mgVis(.2,fp));c=mix(c,c*vec3(.82,.84,.86),age*.5*mid);return c;
      }
      if(kind>3.5){ // brush: twigs laid down the slope, every which way
        vec2 q=at*vec2(44.,2.3); float t1=noise(q+vec2(at.y*7.,0.)),t2=noise(q*vec2(.8,1.1)-vec2(at.y*9.,5.)),t3=noise(q*1.25+vec2(0.,9.)),w=noise(at*vec2(2.6,1.7)+5.); // three lays of it, each straight, one over another by patches
        float t=max(mix(t1,t2,smoothstep(.42,.58,w)),t3*.92);c*=.42+.85*t*soft+.25*(big-.5)+.35*(1.-soft);c*=mix(1.,.7+.4*fract(at.y/.42+.3*noise(vec2(at.x*3.,1.))),soft);n=ruBump(n,a,b,.022*t,soft);return c;
      }
      // Straw and reed: fine stalks down the slope, in courses just told apart; greyed and mossed with age, darker where it stays wet.
      float cv=at.y/.55+.16*noise(vec2(at.x*2.6,floor(at.y/.55)))+.08*s3,e=fract(cv);
      float lit=.78+.30*(s2-.5)*soft+.55*(s1-.5)*near+.26*(s3-.5)*soft+.24*(big-.5);
      c*=lit;c*=mix(1.,.92+.13*smoothstep(0.,.3,e)-.10*smoothstep(.86,1.,e),soft);
      c=mix(c,vec3(dot(c,vec3(.36,.5,.14)))*vec3(.98,.96,.92),age*.45*smoothstep(.2,.75,mid*.5+big*.5));
      float moss=smoothstep(.62,.86,big*.55+mid*.3+s3*.25+.20*age)*age;c=mix(c,vec3(.27,.31,.13)*(.7+.6*s2),moss*.75*step(kind,.5));
      n=ruBump(n,a,b,.006*s1+.013*s2+.02*s3+.016*e,mix(soft*.7,1.,near));
      if(kind>1.5){ // the ridge: rods along it, and crossed between them, pegged down with spars
        float v=at.y,r0=min(abs(v-.13),abs(v-.47)),x=at.x/.36,z=(v-.13)/.34,cr=min(abs(fract(x+z*.5)-.5),abs(fract(x-z*.5)-.5))*.36,in1=step(.13,v)*step(v,.47),rod=1.-smoothstep(.011,.019+fp,min(r0,mix(9.,cr,in1)));
        rod*=mgVis(.2,fp);c=mix(c,vec3(.36,.25,.14)*(.8+.4*s1),rod);c*=1.-.22*(1.-rod)*(1.-smoothstep(.02,.05,min(r0,mix(9.,cr,in1))))*mgVis(.2,fp);n=ruBump(n,a,b,.02*rod,.6*mgVis(.1,fp));
      }
      return c;
    }
    if(k<24.5){ // ---------------------------------------------- limewash, plaster and earth
      if(bkOn>.5)c=skin(c,3.,at*(kind>.5?.8:1.),T,U,n,kind>.5?.35:.16);float near=mgVis(.06,fp);
      float h=.5*noise(at*vec2(2.1,2.7)+5.)+.25*noise(at*6.3)+.06*noise(at*27.);n=ruBump(n,a,b,h*(kind>.5?.05:.022),mgVis(.5,fp));
      c*=.93+.13*(big-.5)+.06*(mid-.5);float foot=1.-smoothstep(.05,.55+.5*noise(vec2(at.x*1.7,3.)),at.y),streak=smoothstep(.55,.9,noise(vec2(at.x*2.9,at.y*.24+7.)));
      c=mix(c,c*vec3(.72,.67,.55),foot*(.35+.6*age));c*=1.-.15*streak*(.4+age);c=mix(c,c*vec3(.78,.84,.68),foot*age*.7*smoothstep(.5,.7,mid));
      // Where the wash has come off, what it was on.
      float off=smoothstep(.77,.80,noise(at*1.15+19.)*.72+noise(at*5.7)*.28+.13*age-.02)*step(.25,age);c=mix(c,(kind>.5?vec3(.50,.36,.24):vec3(.52,.47,.40))*(.75+.5*mid),off*.75);n=ruBump(n,a,b,-.012*off,mgVis(.1,fp));
      float ck=abs(noise(at*vec2(1.1,.9)+.25*noise(at*4.)+31.)-.5),cw=fwidth(ck);c*=1.-.35*age*(1.-smoothstep(.0015,.005+cw,ck))*mgVis(.2,fp)*smoothstep(.45,.65,mid);
      bkRough=.9;return c;
    }
    if(k<25.5){ // ---------------------------------------------- stone and brick
      if(kind>1.5&&kind<2.5){ // squared stone in courses
        if(bkOn>.5)c=skin(c,5.,at*vec2(.82,.82),T,U,n,.5);else{float row=floor(at.y/.24);c*=.86+.2*hash(vec2(row,floor(at.x/.5+.5*row)));}
        c*=.9+.2*(big-.5);
      }else if(kind>2.5&&kind<3.5){if(bkOn>.5)c=skin(c,2.,at,T,U,n,.55);else c*=1.-.2*seam(at.y,.075,.005);c*=.88+.26*(big-.5);c=mix(c,c*.5,smoothstep(.55,.9,noise(vec2(at.x*2.1,at.y*.3)))*.3*(.5+age));}
      else if(kind>3.5){ // one dressed stone, or a boulder
        float g=noise(at*19.)*.6+noise(at*47.)*.4;c*=.84+.22*mid+.16*(g-.5)*mgVis(.05,fp);n=ruBump(n,a,b,.006*g+(kind>4.5?.03*noise(at*6.):0.),mgVis(.05,fp));c=mix(c,vec3(.55,.56,.42),.35*age*smoothstep(.62,.8,noise(at*7.+4.)));
      }else{
        bool dry=kind>.5;vec2 id,sz=dry?vec2(.46,.20):vec2(.40,.235);float row=floor(at.y/2.1),e=ruStones(at+vec2(.05*noise(at*3.1),.04*noise(at*3.7+8.)),sz,id),near=mgVis(.06,fp),vis=mgVis(.3,fp);
        float h1=hash(id+.7),h2=hash(id*1.3+9.),grain=noise(at*23.+h1*30.)*.55+noise(at*61.)*.45,j=dry?.012:.016,stone=smoothstep(j*.35,j+.006+fp*.6,e),round1=smoothstep(0.,.055,e);
        vec3 s=c*(.74+.5*h1)*mix(vec3(1.),vec3(1.08,.97,.82),h2*.8)*mix(vec3(1.),vec3(.88,.95,1.05),step(.82,h1));s*=.88+.24*grain*near+.12*(1.-near);s*=dry?.72+.36*round1:.86+.16*round1;
        s=mix(s,vec3(.60,.61,.50),.5*age*smoothstep(.66,.80,noise(at*5.3+h1*7.)*.8+.2*grain)*near);
        vec3 m=dry?c*.13:mix(vec3(.66,.62,.54),c,.35)*(.8+.3*mid);vec3 far2=mix(c*.93,m,dry?.16:.14);
        c=mix(far2,mix(m,s,stone),max(vis,.35));bkAO*=mix(1.,dry?.45+.55*stone:.78+.22*stone,vis);
        n=ruBump(n,a,b,(dry?.055:.030)*round1+.022*(h2-.5)*stone+.008*grain*near,vis*(1.-.45*(1.-near)));
      }
      float foot=1.-smoothstep(0.,.9,at.y+.5*mid);if(kind<3.5){c=mix(c,vec3(.26,.30,.15)*(.6+.8*mid),foot*age*.55*smoothstep(.42,.7,noise(at*3.3+2.)));c*=1.-.16*smoothstep(.55,.9,noise(vec2(at.x*1.9,at.y*.2+3.)))*(.4+age);}
      bkRough=.88;return c;
    }
    if(k<26.5){ // ---------------------------------------------- wood, and what is woven
      float near=mgVis(.02,fp),mn=mgVis(.12,fp);
      if(kind>4.5&&kind<5.5){ // wattle: rods woven in and out of stakes
        vec2 q=at/vec2(.30,.046);float row=floor(q.y),ph=q.x*3.14159+row*3.14159+.5*hash(vec2(row,2.)),o=sin(ph),e=abs(fract(q.y)-.5)*2.,rod=sqrt(max(0.,1.-e*e)),v=mgVis(.05,fp);
        float h=hash(vec2(row,floor(q.x*.5+.5*hash(vec2(row,5.)))));c*=mix(.78,(.52+.34*rod+.22*o*rod)*(.7+.6*h),mgVis(.09,fp));c*=.85+.3*(big-.5)+.25*noise(vec2(at.x*9.,at.y*80.))*near;bkAO*=mix(.9,.55+.45*rod,v);n=ruBump(n,a,b,.02*rod+.022*o,v);return c;
      }
      if(kind>5.5&&kind<6.5){ // matting: split palm, two over and two under
        vec2 q=at/.052;vec2 i=floor(q);float over=mod(floor((i.x+i.y)*.5),2.),f=over>.5?fract(q.x):fract(q.y),l=over>.5?fract(q.y):fract(q.x),v=mgVis(.06,fp);
        c*=mix(.9,(.72+.3*sin(f*3.14159))*(.84+.2*over)*(.85+.3*hash(i+over)),v);c*=.9+.22*(big-.5);n=ruBump(n,a,b,.006*sin(f*3.14159)+.004*sin(l*3.14159),v);return c;
      }
      if(kind>6.5&&kind<7.5){float r=length(at),g=sin(r*190.+4.*noise(at*17.));c*=1.18*(.86+.12*g*near+.12*(mid-.5));float ck=abs(noise(vec2(atan(at.y,at.x)*2.,r*3.))-.5);c*=1.-.4*(1.-smoothstep(.01,.05,ck))*near;return c;}
      if(kind>3.5&&kind<4.5){ // bamboo: smooth, pale at each joint
        float s=at.x/.38,f=fract(s),j=min(f,1.-f)*.38;c*=.84+.28*hash(vec2(floor(s),7.))+.14*noise(vec2(at.x*3.,at.y*60.))*near;c=mix(c,c*.45,(1.-smoothstep(.004,.012+fp,j))*mn);c=mix(c,c*1.22,smoothstep(.05,.015,j)*.6*mn);bkRough=.42;n=ruBump(n,a,b,.006*(1.-smoothstep(.0,.02,j)),mn);return c;
      }
      float u=at.x,v=at.y,board=0.,edge=9.;bool across2=kind>.5&&kind<1.5||kind>7.5;
      if(across2){ // upright boards: along is across them
        float w=.16;board=floor(at.x/w);edge=min(fract(at.x/w),1.-fract(at.x/w))*w;u=at.y;v=at.x;
        if(kind>7.5)c=mix(c,vec3(.93,.92,.88),step(.5,fract(at.x/(2.*w))));
      }else if(kind>1.5&&kind<2.5){ // weatherboard: each lapped over the one below
        float w=.17;board=floor(at.y/w);float f=fract(at.y/w);edge=f*w;
        c*=mix(1.,1.-.5*smoothstep(.91,1.,f)-.12*(1.-smoothstep(0.,.1,f)),mgVis(.17,fp));n=ruBump(n,a,b,.022*(1.-f),mgVis(.17,fp));bkSun*=1.-.6*smoothstep(.9,.97,f)*mgVis(.17,fp);
        board+=floor(at.x/3.1+hash(vec2(board,3.)))*17.;edge=9.;
      }
      float hb=hash(vec2(board,kind+2.)),g1=noise(vec2(u*2.3+hb*40.,v*42.)),g2=noise(vec2(u*5.+hb*9.,v*130.));bool painted=dot(c,vec3(.333))>.62||max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b))>.2&&c.r<c.g+.14;
      float str=painted?.35:1.;c*=1.+str*((.34*(g1-.5))*mn+(.30*(g2-.5))*near)+.16*(hb-.5)*(edge<8.||kind>1.5?1.:0.)*(kind>7.5?.3:1.);
      float check=abs(noise(vec2(u*.9+hb*7.,v*17.+hb*30.))-.5);c*=1.-(painted?.1:.5)*(1.-smoothstep(.006,.03,check))*near*(.4+age);
      if(edge<8.){float gap=1.-smoothstep(.004,.008+fp,edge);c*=1.-.62*gap*mgVis(.16,fp);n=ruBump(n,a,b,.008*smoothstep(0.,.012,edge),mgVis(.16,fp)*.8);}
      c=mix(c,painted?c*.9+vec3(.03):vec3(.46,.44,.41),age*(painted?.35:.30)*smoothstep(.35,.8,noise(vec2(u*.8,v*6.)+hb*5.)));
      if(painted&&age>.3){float pl=smoothstep(.74,.78,noise(vec2(u*3.1,v*26.)+hb*11.)*.75+.25*noise(at*19.)+.12*(age-.3));c=mix(c,vec3(.44,.39,.33)*(.8+.4*g1),pl*mn);}
      n=ruBump(n,a,b,(kind>2.5&&kind<3.5?.010:.0045)*g1+.002*g2,mn);bkRough=painted?.55:.8;return c;
    }
    if(k<27.5){ // ---------------------------------------------- tiles, slates, slabs, shakes, sheets
      if(kind>3.5&&kind<4.5){ // corrugated iron, rusting from its laps
        float w=sin(at.x/.076*6.2832),v=mgVis(.076,fp),lap=fract(at.y/2.2),sheet=hash(vec2(floor(at.x/.76),floor(at.y/2.2)));c*=.84+.22*sheet+.12*w*v;
        float rust=smoothstep(.50,.72,noise(vec2(at.x*1.7,at.y*.55)+3.)*.6+mid*.25+.34*age*smoothstep(.55,1.,lap)+.22*age);c=mix(c,vec3(.42,.22,.12)*(.7+.6*noise(at*13.)),rust*min(1.,age*1.5));
        n=ruBump(n,a,b,.011*w,v);c*=1.-.35*smoothstep(.988,.997,lap)*mgVis(.3,fp);bkMetal=.35*(1.-rust);bkRough=mix(.45,.9,rust);return c;
      }
      if(kind>4.5&&kind<5.5){c*=.86+.2*(big-.5)+.16*mid;float s=abs(fract(at.x/.34)-.5)*.34;c*=1.-.45*smoothstep(.155,.166,s)*mgVis(.2,fp);n=ruBump(n,a,b,.008*noise(at*13.),mgVis(.07,fp));c=mix(c,vec3(.33,.35,.2),.4*age*smoothstep(.55,.75,noise(at*4.)));return c;}
      if(kind>5.5){float w=.19,f=fract(at.x/w),e=min(f,1.-f)*w,hb=hash(vec2(floor(at.x/w),4.)),g=noise(vec2(at.y*2.+hb*30.,at.x*55.));c*=.86+.22*hb+.24*(g-.5)*mgVis(.03,fp);float bat=1.-smoothstep(.016,.022+fp,e);c*=1.+.12*bat;c*=1.-.3*smoothstep(.022,.026,e)*(1.-smoothstep(.026,.045,e))*mgVis(.19,fp);n=ruBump(n,a,b,.018*bat+.003*g,mgVis(.1,fp));return c;}
      vec2 sz=kind<.5?vec2(.27,.21):kind<1.5?vec2(.175,.115):kind<2.5?vec2(.44,mix(.34,.2,clamp(at.y/7.,0.,1.))):vec2(.15,.24);
      float row=floor(at.y/sz.y),x=at.x/sz.x+.5*mod(row,2.)+(kind>1.5?.35*hash(vec2(row,1.)):0.);if(kind>1.5){x+=.2*noise(vec2(x*.7,row*3.));}
      vec2 id=vec2(floor(x),row);float f=fract(at.y/sz.y),e=min(fract(x),1.-fract(x))*sz.x,h1=hash(id+.5),h2=hash(id*1.7+3.),vis=mgVis(sz.y,fp);
      float low=(kind>1.5?.10:.045)*h2,cut=smoothstep(low,low+.05,f);f=f<low?1.+f-low:(f-low)/(1.-low); // each its own length
      float grain=noise(kind>2.5?vec2(at.x*70.,at.y*4.)+h1*20.:at*26.+h1*20.);
      c*=mix(1.,(.70+.52*h1)*mix(1.,.86+.28*grain,mgVis(.05,fp)),max(.3,vis));if(kind<1.5)c=mix(c,c*(kind<.5?vec3(.86,.98,1.12):vec3(.72,.62,.62)),step(.72,h2)*.7*vis);else c=mix(c,c*vec3(1.1,1.,.84),h2*.5*vis);
      float joint=1.-smoothstep(.003,.007+fp,e);c*=1.-.55*joint*vis;c*=mix(1.,1.-.42*smoothstep(.86,1.,f),vis);bkAO*=mix(1.,1.-.35*smoothstep(.85,1.,f),vis);
      n=ruBump(n,a,b,(kind>1.5?.030:.014)*(1.-f)*(1.-joint)+.010*(h2-.5)+.004*grain,vis*.9);
      float moss=smoothstep(.60,.84,big*.5+mid*.35+.22*age+.12*h1)*age;c=mix(c,vec3(.28,.33,.15)*(.7+.5*grain),moss*.8);c=mix(c,vec3(.68,.67,.55),.55*age*smoothstep(.74,.8,noise(at*6.1+h1*5.))*mgVis(.1,fp)*step(kind,2.5));
      bkRough=kind<.5?.58:.84;return c;
    }
    // -------------------------------------------------------------- glass, or nothing: at is from the window's middle
    float seed=age;vec3 look=vec3(-dot(view,T)*1.,-view.y,max(.05,dot(view,wn))),dark=vec3(.022,.02,.018);
    if(kind>2.5){vec4 room=roomIn(at,3.2,-1.15,1.45,3.4,look,vec2(seed*31.,3.),0.);c=dark+room.rgb*.10*mgVis(1.,fp);glow+=vec3(1.,.6,.3)*.10*night*step(.45,seed)*(.4+room.a);bkRough=-1.;bkAO=.6;n=wn;return c;}
    float line=0.;vec2 cell=vec2(0.);
    if(kind<.5){vec2 q=vec2(at.x/.12+at.y/.17,at.x/.12-at.y/.17);cell=floor(q);vec2 f=abs(fract(q)-.5);float w=.055+fp*3.;line=smoothstep(.5-w,.5-.03,max(f.x,f.y))*mgVis(.12,fp)+.16*(1.-mgVis(.12,fp));}
    else if(kind<1.5){vec2 q=at/vec2(.27,.31)+.5;cell=floor(q);vec2 f=(.5-abs(fract(q)-.5))*vec2(.27,.31);line=1.-smoothstep(.011,.014+fp,min(f.x,f.y));}
    vec3 lead=kind<.5?vec3(.13,.13,.14):vec3(.84,.83,.78);vec4 room=roomIn(at,3.2,-1.2,1.3,3.6,look,vec2(seed*37.,5.),0.);
    float tilt=(hash(cell+seed*50.)-.5)*(kind<.5?.10:.05),t2=(hash(cell*1.9+seed*20.)-.5)*(kind<.5?.10:.04);vec3 m=reflect(-view,normalize(wn+T*tilt+U*t2)),mir=sky(normalize(vec3(m.x,max(m.y,.03),m.z)))*mix(.36,1.,smoothstep(-.09,.06,m.y));
    float fre=pow(clamp(1.-abs(dot(wn,view)),0.,1.),4.),on=step(.42,seed);vec3 in1=room.rgb*(.10+.34*room.a);c=mix(in1,lead,line);
    glow+=mix(vec3(1.,.66,.32)*.5,room.rgb*vec3(1.5,1.05,.6)*(.35+room.a),mgVis(1.,fp))*night*on*(1.-line);glow+=in1*.25*(1.-line)*(1.-night);
    bkGlass=(1.-line)*(.13+.75*fre);bkRefl=mir;bkRough=-1.;n=wn;return c;
  }
`;
  const CALL = `if(k>22.5)return ruSkin(c,p,n,view,k,info);`;
  return { SKIN, KINDS: { TH, MA, TI, RO, PA }, mesh, GLSL, CALL };
});
