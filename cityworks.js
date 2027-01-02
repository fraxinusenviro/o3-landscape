/* OZONE — STREET FURNITURE AND WORKS (2.3): what a town puts out on its streets, and what keeps it running.
 *
 * The furniture: benches, bins, recycling, planters, bollards, bike racks, news boxes, mail boxes, hydrants, cabinets, bus
 * shelters, traffic and parking signs, menu boards, wheelie bins, dumpsters, drums, pallets, containers, billboards, and road
 * works with their cones and barriers — each where its district would have it. The works: utility poles and their lines along
 * the streets, a power plant with its stacks and cooling tower, a substation, transmission towers and their conductors
 * between the two and away over the country, and the sewage lagoons, on open ground at the edge of town, each in its fence.
 *
 * plan(g) is worked out from the generated city alone (streets, buildings, land use, ground), always the same for the same
 * city, and changes nothing in it: city ids and layouts are what they were. The shapes are in osm.js buildMesh's vertex layout
 * (13 floats: position, normal, colour, part, info 3), dressed by buildings.js propSkin (part = 10 + SKIN), so the City Explorer
 * and the Studio draw them with the program that draws their buildings. Local metres, x east, z south, y up. No DOM, no GL.
 *
 *   OzoneCityWorks.plan(g)                 → { props, poles, sites, towers, blocks } (kept on g.city)
 *   OzoneCityWorks.chunk(g, i, j, at)      → { verts, indices } of the furniture in a CHUNK-metre square; at: { y(x, z), foot(x, z) }
 *   OzoneCityWorks.tall(g, i, j, at)       → what is seen from far, in a LINES-metre square: chunk() leaves it out where at.apart
 *   OzoneCityWorks.lines(g, i, j, at)      → the poles and wires of a LINES-metre square
 *   OzoneCityWorks.near(g, x, z, r, foot)  → what can be knocked there (cityphysics.js); remove(g, ref) takes a piece away; pieces(p) its meshes
 *   OzoneCityWorks.site(g, k, at)          → one of the works; OzoneCityWorks.grid(g, at) → the towers and conductors */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./buildings.js'), require('./citywear.js'), require('./citybeasts.js'), require('./cityart.js'), require('./places.js'));
  else root.OzoneCityWorks = factory(root.OzoneBuildings, root.OzoneCityWear, root.OzoneCityBeasts, root.OzoneCityArt, root.OzonePlaces);
})(typeof self === 'object' ? self : this, function (BK, WEAR, BEASTS, ART, PL) {
  'use strict';
  const POLE = 9.6, STRIDE = 13, CHUNK = 96, LINES = 384, K = BK.SKIN;
  const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
  // (4.7) cityfurnish.js: the furniture drawn again, more of it, and the stockpiles. Without it, what is below is what is drawn.
  const FURN = typeof module === 'object' && module.exports ? require('./cityfurnish.js') : (typeof self === 'object' ? self : globalThis).OzoneCityFurnish || null;

  // (4.10) gardens.js: what people grow, before the house and behind it, on allotments and in the parks.
  const GARD = typeof module === 'object' && module.exports ? require('./gardens.js') : (typeof self === 'object' ? self : globalThis).OzoneGardens || null;

  /* ------------------------------------------------------------------------------------------------ building shapes */
  /** A mesh being made: everything is given in the frame of the last at(x, y, z, yaw) (x along, z out to the front). */
  function maker() {
    const V = [], I = []; let ox = 0, oy = 0, oz = 0, c = 1, s = 0, land = null;
    const M = {
      V, I, at(x, y, z, yaw = 0) { ox = x; oy = y; oz = z; c = Math.cos(yaw); s = Math.sin(yaw); return M; },
      /** The ground these stand on, for what lies spread over it: land(x, z) in the world. */
      on(f) { land = f; return M; }, base: () => oy, world: (x, z) => (land ? land(x, z) : oy),
      /** The ground at a local point, over (or under) the height given to at(). */
      drop: (x, z) => (land ? land(ox + x * c - z * s, oz + x * s + z * c) - oy : 0),
      point: (p) => [ox + p[0] * c - p[2] * s, oy + p[1], oz + p[0] * s + p[2] * c],
      /** A flat face, its corners in order round it; out: roughly which way it looks (else as they turn). uv: per corner. */
      face(P, col, skin, info = [0, 0, 1], out, uv) {
        const Q = P.map(M.point), a = Q[0], b = Q[1], d = Q[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
        if (out) { const o = [out[0] * c - out[2] * s, out[1], out[0] * s + out[2] * c]; if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = n.map((q) => -q); }
        const o = V.length / STRIDE; Q.forEach((q, i) => V.push(q[0], q[1], q[2], n[0], n[1], n[2], col[0], col[1], col[2], 10 + skin, uv ? uv[i][0] : info[0], uv ? uv[i][1] : info[1], info[2]));
        for (let i = 2; i < Q.length; i++) I.push(o, o + i - 1, o + i);
      },
      box(x0, x1, y0, y1, z0, z1, col, skin, info, under) {
        const f = (P, o) => M.face(P, col, skin, info, o);
        f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]); f([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
        f([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]); f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
        f([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]); if (under) f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
      },
      /** A turned shape about an upright axis at (x, z): rings [radius, height]; smooth round, creased between rings. */
      turned(x, z, rings, n, col, skin, info = [0, 0, 1], cap = true) {
        for (let r = 1; r < rings.length; r++) {
          const [r0, y0] = rings[r - 1], [r1, y1] = rings[r], sl = Math.atan2(r0 - r1, y1 - y0), cs = Math.cos(sl), sn = Math.sin(sl), o = V.length / STRIDE, C = typeof col[0] === 'number' ? col : col[r - 1];
          for (let i = 0; i <= n; i++) { const a = i / n * TAU, ca = Math.cos(a), sa = Math.sin(a), nx = ca * cs, nz = sa * cs;
            for (const [R, y] of [[r0, y0], [r1, y1]]) { const q = M.point([x + R * ca, y, z + R * sa]); V.push(q[0], q[1], q[2], nx * c - nz * s, sn, nx * s + nz * c, C[0], C[1], C[2], 10 + skin, info[0], info[1], info[2]); } }
          for (let i = 0; i < n; i++) { const k = o + i * 2; I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
        }
        const [R, y] = rings[rings.length - 1]; if (cap && R > .01) M.face(Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [x + R * Math.cos(a), y, z + R * Math.sin(a)]; }), typeof col[0] === 'number' ? col : col[rings.length - 2], skin, info, [0, 1, 0]);
      },
      /** A square bar from a to b (local points), w thick. */
      bar(a, b, w, col, skin = K.steel, info = [0, .3, 1]) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t = d.map((q) => q / l); let u = Math.abs(t[1]) > .9 ? [1, 0, 0] : [-t[2], 0, t[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul * w / 2);
        const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        const at = (p, i, j) => [p[0] + u[0] * i + v[0] * j, p[1] + u[1] * i + v[1] * j, p[2] + u[2] * i + v[2] * j];
        for (const [i, j, k, m] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) M.face([at(a, i, j), at(b, i, j), at(b, k, m), at(a, k, m)], col, skin, info, [(u[0] * (i + k) + v[0] * (j + m)), (u[1] * (i + k) + v[1] * (j + m)), (u[2] * (i + k) + v[2] * (j + m))]);
      },
      /** A wire hung between two world points: as two crossed ribbons, so it is seen from any side. */
      wire(a, b, sag, w = .03, n = 8, col = [.07, .07, .08]) {
        const keep = [ox, oy, oz, c, s]; M.at(0, 0, 0, 0); const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / L * w, sz = (b[0] - a[0]) / L * w;
        const p = (i) => { const u = i / n; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]; };
        for (let i = 0; i < n; i++) { const q = p(i), r = p(i + 1); M.face([[q[0], q[1] - w, q[2]], [r[0], r[1] - w, r[2]], [r[0], r[1] + w, r[2]], [q[0], q[1] + w, q[2]]], col, K.wire); M.face([[q[0] - sx, q[1], q[2] - sz], [r[0] - sx, r[1], r[2] - sz], [r[0] + sx, r[1], r[2] + sz], [q[0] + sx, q[1], q[2] + sz]], col, K.wire); }
        [ox, oy, oz, c, s] = keep;
      },
      /** A sign's face, w × h about (x, y, z), looking along +z, with its bare back. */
      sign(name, x, y, z, w, h) {
        const [u0, v0, u1, v1] = BK.signUV(name), P = [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], uv = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
        M.face(P, [1, 1, 1], K.sign, [0, 0, 1], [0, 0, 1], uv); M.face(P.map((p) => [p[0], p[1], p[2] - .012]), [.6, .61, .62], K.sign, [0, 0, -1], [0, 0, -1], uv);
      },
      /** One of the pictures of a sheet (buildings.js: 1 graffiti, 2 advertisements), w × h about (x, y, z), looking along +z. */
      poster(sheet, i, x, y, z, w, h) {
        const [u0, v0, u1, v1] = BK.posterUV(i); M.face([[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], [1, 1, 1], K.poster, [0, 0, sheet], [0, 0, 1], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
      },
      mesh: () => ({ verts: new Float32Array(V), indices: new Uint32Array(I) }),
    };
    return M;
  }

  /* ---------------------------------------------------------------------------------------------- the furniture itself */
  const IRON = [.09, .1, .11], GALV = [.58, .6, .61], CONC = [.6, .59, .56], WOOD = [.5, .34, .2], BINS = [[.13, .24, .2], [.16, .18, .2], [.2, .27, .36]];
  const pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))];
  const leaves = (M, x, z, y, r, h, tone) => { M.turned(x, z, [[r * .7, y], [r, y + h * .35], [r * .82, y + h * .7], [r * .25, y + h]], 7, [[.13, .25, .1], [.18, .33, .13], [.25, .41, .17]].map((q) => q.map((v) => v * tone)), K.paint, [0, 0, 1]); };
  const post = (M, h, r = .032) => M.turned(0, 0, [[r, 0], [r, h]], 6, GALV, K.steel, [0, .4, 1]);
  const PROPS = {
    bench(M, h) { const w = .92, wood = h < .6 ? WOOD : [.36, .24, .16]; for (const z of [-.14, .02, .18]) M.box(-w, w, .43, .47, z - .065, z + .065, wood, K.wood); for (const y of [.62, .8]) M.box(-w, w, y - .06, y + .06, -.29, -.255, wood, K.wood);
      for (const x of [-.72, .72]) { M.bar([x, 0, .2], [x, .43, .17], .05, IRON, K.paint, [0, .5, 1]); M.bar([x, 0, -.26], [x, .9, -.3], .05, IRON, K.paint, [0, .5, 1]); M.bar([x, .41, -.25], [x, .41, .24], .05, IRON, K.paint, [0, .5, 1]); M.bar([x, .64, -.26], [x, .64, .2], .045, IRON, K.paint, [0, .5, 1]); M.bar([x, .42, .19], [x, .64, .19], .04, IRON, K.paint, [0, .5, 1]); } },
    bin(M, h) { const c = pick(BINS, h); M.turned(0, 0, [[.25, .04], [.29, .78], [.31, .8], [.31, .86]], 14, [c, c.map((v) => v * 1.3), IRON], K.paint, [0, .45, 1], false); M.turned(0, 0, [[.31, .86], [.25, .98], [.1, 1.02]], 14, IRON, K.paint, [0, .6, 1]); M.turned(0, 0, [[.26, 0], [.26, .05]], 10, IRON, K.paint); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, x = Math.cos(a), z = Math.sin(a); M.bar([x * .27, .1, z * .27], [x * .302, .74, z * .302], .022, c.map((v) => v * .6), K.paint, [0, .3, 1]); } },
    recycle(M) { M.box(-.5, .5, .06, 1.06, -.28, .28, [.12, .32, .5], K.paint, [0, .5, 1]); M.box(-.53, .53, 1.06, 1.14, -.31, .31, [.08, .2, .32], K.paint, [0, .5, 1]); for (const x of [-.25, .25]) { M.box(x - .12, x + .12, .84, .94, .28, .285, [.02, .02, .02], K.paint); M.sign('recycle', x, .5, .292, .34, .34); } M.box(-.46, .46, 0, .06, -.24, .24, IRON, K.paint); },
    planter(M, h) { M.box(-.75, .75, 0, .5, -.36, .36, CONC, K.concrete); M.box(-.8, .8, .5, .58, -.41, .41, CONC.map((v) => v * 1.07), K.concrete); M.box(-.68, .68, .55, .585, -.3, .3, [.16, .11, .08], K.gravel); for (let i = 0; i < 5; i++) leaves(M, -.55 + i * .275, (hash(h, i) - .5) * .2, .56, .17 + .06 * hash(h, i, 2), .3 + .28 * hash(h, i, 3), .8 + .5 * hash(h, i, 4));
      const c = pick([[.85, .25, .3], [.95, .75, .2], [.8, .45, .75], [.95, .93, .88]], h); for (let i = 0; i < 9; i++) { const x = -.6 + i * .15, z = (hash(h, i, 7) - .5) * .44, y = .82 + .16 * hash(h, i, 8); M.turned(x, z, [[.03, y - .02], [.055, y], [.01, y + .035]], 5, c, K.paint); } },
    bollards(M) { for (const x of [-1.5, 0, 1.5]) { M.turned(x, 0, [[.085, 0], [.085, .82], [.095, .84], [.095, .9], [.03, .97]], 10, IRON, K.paint, [0, .6, 1]); M.turned(x, 0, [[.088, .66], [.088, .74]], 10, [.85, .83, .76], K.paint, [0, .6, 1], false); } },
    bikes(M) { for (const x of [-.8, 0, .8]) { const n = 8; let a = [x, 0, -.35]; for (let i = 0; i <= n; i++) { const t = Math.PI * (1 - i / n), b = [x, .5 + .35 * Math.sin(t), .35 * Math.cos(t)]; M.bar(a, b, .05, GALV, K.steel, [0, .8, 1]); a = b; } M.bar(a, [x, 0, .35], .05, GALV, K.steel, [0, .8, 1]); } },
    news(M, h) { ['#', 1, 2].forEach((_, i) => { if (hash(h, i, 3) < .25) return; const x = -.5 + i * .5, c = pick([[.62, .1, .1], [.1, .25, .5], [.85, .6, .12], [.15, .4, .28]], hash(h, i)); M.box(x - .2, x + .2, .3, 1.05, -.2, .2, c, K.paint, [0, .6, 1]); M.box(x - .15, x + .15, .62, .98, .2, .206, [.1, .13, .15], K.glass, [.2, 1, 1]); M.box(x - .05, x + .05, 0, .3, -.05, .05, IRON, K.paint); }); },
    mail(M) { M.box(-.28, .28, .14, 1.12, -.26, .26, [.6, .06, .08], K.paint, [0, .7, 1]); M.face([[-.28, 1.12, .26], [.28, 1.12, .26], [.28, 1.3, -.05], [-.28, 1.3, -.05]], [.6, .06, .08], K.paint, [0, .7, 1], [0, 1, .5]); M.box(-.28, .28, 1.12, 1.3, -.26, -.05, [.6, .06, .08], K.paint, [0, .7, 1]); M.box(-.2, .2, 1.02, 1.07, .26, .275, [.05, .05, .05], K.paint); M.box(-.22, .22, .45, .8, .26, .265, [.9, .9, .88], K.paint); for (const x of [-.22, .22]) M.box(x - .03, x + .03, 0, .14, -.2, .2, IRON, K.paint); },
    hydrant(M, h) { const c = h < .6 ? [.66, .09, .07] : [.85, .62, .1], t = h < .6 ? [.85, .85, .8] : [.16, .3, .5]; M.turned(0, 0, [[.17, 0], [.17, .05], [.11, .06], [.105, .5], [.15, .52], [.15, .56]], 10, c, K.paint, [0, .6, 1]); M.turned(0, 0, [[.14, .56], [.1, .68], [.03, .72], [.03, .77]], 10, t, K.paint, [0, .6, 1]); for (const [a, b] of [[[-.21, .4, 0], [.21, .4, 0]], [[0, .36, 0], [0, .36, .21]]]) M.bar(a, b, .12, c, K.paint, [0, .6, 1]); },
    cabinet(M) { M.box(-.55, .55, 0, .1, -.3, .3, CONC, K.concrete); M.box(-.5, .5, .1, 1.35, -.25, .25, [.34, .4, .36], K.paint, [0, .35, 1]); M.box(-.53, .53, 1.35, 1.4, -.28, .28, [.3, .35, .32], K.paint); M.box(-.008, .008, .16, 1.3, .25, .256, [.1, .12, .11], K.paint); for (const y of [.9, 1, 1.1]) M.box(.1, .4, y, y + .03, .25, .257, [.15, .18, .16], K.paint); M.sign('volts', -.25, .95, .262, .24, .28); },
    menu(M) { for (const d of [1, -1]) { const b = .3 * d, P = [[-.32, .02, b], [.32, .02, b], [.32, 1, .03 * d], [-.32, 1, .03 * d]], [u0, v0, u1, v1] = BK.signUV('menu'); M.face(P, [1, 1, 1], K.sign, [0, 0, 0], [0, .2, d], d > 0 ? [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] : [[u1, v1], [u0, v1], [u0, v0], [u1, v0]]); } },
    sign(M, h, name) { const S = { stop: [2.35, .75, .75], yield: [2.3, .8, .8], parking: [2.2, .42, .56], noparking: [2.2, .42, .56], crossing: [2.4, .7, .7], speed: [2.3, .6, .78], oneway: [2.4, .95, .95], bus: [2.4, .5, .72] }[name] || [2.3, .6, .6]; post(M, S[0] + S[2] * .45); M.sign(name, 0, S[0], .045, S[1], S[2]); },
    shelter(M, h) { const f = [.16, .18, .2]; for (const x of [-1.9, 1.9]) for (const z of [-.7, .55]) M.bar([x, 0, z], [x, 2.35, z], .07, f, K.paint, [0, .6, 1]); M.box(-2.1, 2.1, 2.35, 2.47, -.85, .85, f, K.paint, [0, .6, 1], true); M.box(-1.8, 1.8, 2.33, 2.35, -.1, .1, [1, .95, .82], K.lamp, [1.4, 0, 0], true);
      for (const [a, b] of [[-1.86, -.03], [.03, 1.86]]) M.box(a, b, .25, 2.2, -.72, -.705, [.36, .45, .46], K.glass, [.12, 1, 1]); for (const x of [-1.9, 1.9]) M.box(x - .008, x + .008, .25, 2.2, -.66, .5, [.36, .45, .46], K.glass, [.12, 1, 1]);
      M.box(-1.2, 1.2, .44, .49, -.55, -.2, WOOD, K.wood); for (const x of [-1, 1]) M.bar([x, 0, -.38], [x, .44, -.38], .06, f, K.paint); M.at2 && 0; const [u0, v0, u1, v1] = BK.signUV(h < .5 ? 'billA' : 'billB'); M.face([[1.9 + .012, .6, .45], [1.9 + .012, .6, -.6], [1.9 + .012, 1.9, -.6], [1.9 + .012, 1.9, .45]], [1, 1, 1], K.sign, [0, 0, 0], [1, 0, 0], [[u0, v1], [u0 + (u1 - u0) * .45, v1], [u0 + (u1 - u0) * .45, v0], [u0, v0]]);
      M.turned(2.45, .5, [[.035, 0], [.035, 2.75]], 6, GALV, K.steel); M.sign('bus', 2.45, 2.45, .545, .46, .66); },
    wheelies(M, h) { [[.12, .28, .18], [.1, .22, .4], [.14, .15, .16]].forEach((c, i) => { if (hash(h, i) < .3) return; const x = -.7 + i * .7; M.box(x - .27, x + .27, .1, .98, -.3, .3, c, K.paint, [0, .35, 1]); M.box(x - .3, x + .3, .98, 1.05, -.35, .33, c.map((v) => v * .75), K.paint, [0, .35, 1]); for (const s of [-1, 1]) M.bar([x + s * .24, .1, -.28], [x + s * .3, .1, -.28], .2, [.05, .05, .05], K.paint); }); },
    dumpster(M, h) { const c = pick([[.13, .3, .2], [.12, .24, .42], [.45, .16, .1], [.35, .36, .35]], h); M.face([[-1.1, .12, .75], [1.1, .12, .75], [1.1, 1.25, .95], [-1.1, 1.25, .95]], c, K.corrugated, [0, 0, 1], [0, 0, 1]); M.face([[-1.1, .12, -.75], [1.1, .12, -.75], [1.1, 1.55, -.8], [-1.1, 1.55, -.8]], c, K.corrugated, [0, 0, 1], [0, 0, -1]);
      for (const s of [-1, 1]) { M.face([[s * 1.1, .12, -.75], [s * 1.1, .12, .75], [s * 1.1, 1.25, .95], [s * 1.1, 1.55, -.8]], c, K.corrugated, [0, 0, 1], [s, 0, 0]); M.box(s > 0 ? 1.1 : -1.22, s > 0 ? 1.22 : -1.1, .75, .95, -.45, .5, c.map((v) => v * .8), K.paint); M.face([[s * .03, 1.57, -.82], [s * 1.12, 1.57, -.82], [s * 1.12, 1.29, .99], [s * .03, 1.29, .99]], [.07, .075, .08], K.paint, [0, .5, 1], [0, 1, 0]); }
      for (const x of [-.9, .9]) for (const z of [-.6, .6]) M.bar([x - .05, .08, z], [x + .05, .08, z], .15, [.05, .05, .05], K.paint); M.box(-1.12, 1.12, .1, .14, -.78, .78, c.map((v) => v * .5), K.paint); },
    drums(M, h) { for (let i = 0; i < 5; i++) { if (hash(h, i, 5) < .25) continue; const x = -.65 + (i % 3) * .64, z = i < 3 ? 0 : .6, c = pick([[.1, .25, .45], [.55, .14, .09], [.2, .22, .22], [.6, .5, .12]], hash(h, i)); M.turned(x + (i > 2 ? .32 : 0), z, [[.29, 0], [.29, .29], [.305, .3], [.29, .31], [.29, .59], [.305, .6], [.29, .61], [.29, .88]], 12, c, K.paint, [0, .45, 1]); } },
    pallets(M, h) { const n = 2 + Math.floor(h * 5); for (let k = 0; k < n; k++) { const y = k * .145, a = (hash(h, k) - .5) * .06; for (const z of [-.5, 0, .5]) M.box(-.6 + a, .6 + a, y, y + .1, z - .05, z + .05, [.52, .4, .26], K.wood); for (let i = 0; i < 6; i++) M.box(-.6 + a + i * .213, -.47 + a + i * .213, y + .1, y + .125, -.55, .55, [.58, .45, .29], K.wood); } if (h > .5) M.box(-.5, .5, n * .145, n * .145 + .8, -.45, .45, [.55, .43, .28], K.wood); },
    container(M, h) { const c = pick([[.5, .16, .1], [.1, .27, .42], [.2, .36, .25], [.62, .4, .12], [.5, .5, .48]], h), two = hash(h, 3) < .35 ? 2 : 1; for (let k = 0; k < two; k++) { const y = .1 + k * 2.62, q = k ? pick([[.1, .27, .42], [.5, .5, .48], [.5, .16, .1]], hash(h, 9)) : c; M.box(-3.03, 3.03, y, y + 2.55, -1.2, 1.2, q, K.corrugated, [0, 0, 1]); for (const x of [-3.03, 3.03]) for (const z of [-1.2, 1.2]) M.bar([x, y, z], [x, y + 2.59, z], .14, q.map((v) => v * .75), K.paint); for (const z of [-1.2, 1.2]) for (const yy of [y + .05, y + 2.53]) M.bar([-3.03, yy, z], [3.03, yy, z], .13, q.map((v) => v * .75), K.paint); for (const z of [-.8, -.25, .25, .8]) M.bar([3.06, y + .1, z], [3.06, y + 2.4, z], .04, GALV, K.steel); } },
    works(M, h) { const cone = (x, z) => { M.box(x - .19, x + .19, 0, .035, z - .19, z + .19, [.06, .06, .06], K.paint); M.turned(x, z, [[.145, .035], [.108, .26], [.075, .45], [.035, .7]], 10, [[.9, .32, .08], [.93, .92, .88], [.9, .32, .08]], K.paint, [0, .3, 1]); };
      for (let i = 0; i < 5; i++) cone(-4 + i * 1.6, .55 + .5 * hash(h, i)); M.box(-3.2, -.9, 0, .82, -.35, -.05, CONC, K.concrete); M.box(-3.3, -.8, 0, .22, -.5, .1, CONC, K.concrete); // a barrier behind
      for (const x of [.4, 2]) for (const s of [-1, 1]) M.bar([x, 0, s * .3], [x, 1.05, 0], .045, GALV, K.steel); for (const y of [.62, .92]) for (let i = 0; i < 8; i++) M.box(.3 + i * .225, .3 + (i + 1) * .225, y - .1, y + .1, -.02, .02, i % 2 ? [.93, .92, .88] : [.88, .34, .08], K.paint, [0, .4, 1]); for (const x of [.4, 2]) M.turned(x, 0, [[.05, 1.05], [.07, 1.12], [.03, 1.2]], 8, [1, .55, .1], K.lamp, [1.6, 1.1, h]);
      M.turned(3.4, 0, [[.03, 0], [.03, 1.4]], 6, GALV, K.steel); M.sign('works', 3.4, 1.5, .04, .95, .95); M.box(-2.6, -1.2, 0, .5, -1.5, -.7, [.34, .3, .25], K.gravel); },
    // What roaddetail.js puts by a road: a board on a bend (its arrow the way the road goes), a rail (e.l long, rising e.rise), the mouth of a pipe, and what shuts a road.
    chevron(M, h, way) { post(M, 1.75); const s = way === 'left' ? -1 : 1, Y = [.93, .72, .1]; M.box(-.36, .36, .95, 1.75, .035, .05, Y, K.paint, [0, .3, 1]); for (const d of [1, -1]) M.face([[-.2 * s, 1.35 + .33 * d, .053], [.02 * s, 1.35 + .33 * d, .053], [.26 * s, 1.35, .053], [.04 * s, 1.35, .053]], [.05, .05, .05], K.paint, [0, .3, 1], [0, 0, 1]); M.box(-.36, .36, .95, 1.75, .02, .034, GALV, K.steel); },
    rail(M, h, e) { const l = (e && e.l) / 2 || 2, y = (x) => (e && e.rise || 0) * x / (2 * l); for (const x of [-l, 0]) M.bar([x + .1, y(x) - .5, 0], [x + .1, y(x) + .72, 0], .1, GALV, K.steel); const f = (e && e.face || 1) * -.07; for (const [a, b, z] of [[.42, .54, 0], [.54, .6, 1], [.6, .72, 0]]) M.face([[-l, y(-l) + a, f * (1 + z * .4)], [l, y(l) + a, f * (1 + z * .4)], [l, y(l) + b, f * (1 + z * .4)], [-l, y(-l) + b, f * (1 + z * .4)]], GALV, K.steel, [0, .6, 1]), M.face([[l, y(l) + a, f * .5], [-l, y(-l) + a, f * .5], [-l, y(-l) + b, f * .5], [l, y(l) + b, f * .5]], GALV, K.steel, [0, .6, 1]); },
    headwall(M) { M.box(-1.5, 1.5, -1.4, .42, -.14, .14, CONC, K.concrete); for (const s of [-1, 1]) M.bar([s * 1.5, -.55, 0], [s * 2.1, -.75, 1.1], .28, CONC, K.concrete); M.turned(0, .15, [[.42, -1], [.42, -.99]], 14, [.05, .05, .05], K.paint); },
    barrier(M, h, e) { const l = (e && e.l) / 2 || 1.25, f = l - .04; M.box(-f, f, 0, .22, -.3, .3, CONC, K.concrete); M.box(-f, f, .22, .82, -.13, .13, CONC, K.concrete); for (let i = 0; i < 6; i++) M.box(-f + i * f / 3, -f + (i + 1) * f / 3, .5, .68, .131, .14, i % 2 ? [.93, .92, .88] : [.88, .34, .08], K.paint, [0, .4, 1]); },
    cone(M) { M.box(-.19, .19, 0, .035, -.19, .19, [.06, .06, .06], K.paint); M.turned(0, 0, [[.145, .035], [.108, .26], [.075, .45], [.035, .7]], 10, [[.9, .32, .08], [.93, .92, .88], [.9, .32, .08]], K.paint, [0, .3, 1]); },
    // Road works (3.5, roaddetail.js digs): the diamond ahead of them, a trestle, a board of lamps that points the way round, what was dug out, and what is to go in.
    worksign(M, h, name) { const O = [.93, .42, .07]; for (const x of [-.28, .28]) M.bar([x, 0, -.35], [x * .35, 1.1, 0], .035, GALV, K.steel); M.bar([0, 0, .4], [0, 1.1, 0], .035, GALV, K.steel); M.sign(name || 'works', 0, 1.42, .05, 1.05, 1.05); for (const s of [-1, 1]) { M.bar([s * .3, 1.75, 0], [s * .62, 2.3, 0], .018, WOOD, K.wood); M.face([[s * .62, 2.3, .01], [s * .98, 2.14, .06], [s * .86, 1.86, .1], [s * .5, 2.02, .02]], O, K.paint, [0, .1, 1], [0, 0, 1]); M.face([[s * .62, 2.3, .0], [s * .98, 2.14, .05], [s * .86, 1.86, .09], [s * .5, 2.02, .01]], O, K.paint, [0, .1, 1], [0, 0, -1]); } for (const [x, z] of [[-.28, -.35], [.28, -.35], [0, .4]]) M.box(x - .2, x + .2, 0, .13, z - .12, z + .12, [.42, .37, .27], K.gravel); },
    trestle(M, h) { for (const x of [-.62, .62]) for (const s of [-1, 1]) M.bar([x, 0, s * .28], [x, 1.02, 0], .045, GALV, K.steel); for (const y of [.6, .9]) for (let i = 0; i < 6; i++) M.box(-.75 + i * .25, -.5 + i * .25, y - .1, y + .1, -.02, .02, i % 2 ? [.93, .92, .88] : [.88, .34, .08], K.paint, [0, .4, 1]); M.turned(.6, 0, [[.05, 1.02], [.07, 1.1], [.03, 1.17]], 8, [1, .55, .1], K.lamp, [1.6, 1.1, h]); },
    arrowboard(M, h) { const D = [.1, .1, .09]; M.box(-.9, .9, .34, .5, -.5, .5, [.85, .55, .1], K.paint, [0, .4, 1]); for (const x of [-.98, .98]) M.bar([x - .07, .3, 0], [x + .07, .3, 0], .6, [.05, .05, .05], K.paint); M.bar([0, .42, .5], [0, .36, 1.35], .08, GALV, K.steel); for (const x of [-.7, .7]) M.bar([x, .5, 0], [x, 1.5, 0], .07, GALV, K.steel); M.box(-1.2, 1.2, 1.4, 2.6, -.06, .04, D, K.paint, [0, .3, 1]); M.box(-.55, .55, 2.62, 2.66, -.4, .4, [.05, .07, .15], K.glass, [0, 1, 1]);
      const L = (x, y) => M.box(x - .065, x + .065, y - .065, y + .065, .041, .07, [1, .62, .12], K.lamp, [2.2, 1.1, 0]); for (let i = 0; i < 6; i++) L(-.55 + i * .29, 2); for (const [x, y] of [[-.73, 2.16], [-.55, 2.34], [-.73, 1.84], [-.55, 1.66], [-.92, 2]]) L(x, y); },
    spoil(M, h) { const n = 13, R = [[1.25, 0], [.95, .3], [.5, .68], [.12, .86]], C = [[.3, .235, .165], [.36, .285, .2], [.4, .32, .23]]; for (let r = 1; r < R.length; r++) for (let i = 0; i < n; i++) { const P = (k, j) => { const a = (j % n) / n * TAU, q = R[k][0] * (1 + .28 * (hash(h, j % n, k) - .5)); return [Math.cos(a) * q * 1.25, R[k][1] * (1 + .3 * (hash(h, j % n, k + 7) - .5)), Math.sin(a) * q * .85]; }; M.face([P(r - 1, i), P(r - 1, i + 1), P(r, i + 1), P(r, i)], C[(i + r) % 3], K.gravel, [0, 0, 1], [0, 1, 0]); } M.turned(0, 0, [[.17, .8], [.03, .9]], 6, C[1], K.gravel); M.bar([.6, .25, .4], [1.05, 1.35, .75], .03, WOOD, K.wood); M.box(.98, 1.16, 1.3, 1.36, .7, .8, WOOD, K.wood); },
    pipestack(M, h) { const c = h < .5 ? [.16, .42, .3] : [.62, .36, .22]; for (const [z, y] of [[-.42, .2], [0, .2], [.42, .2], [-.21, .55], [.21, .55]]) { M.bar([-1.6, y, z], [1.6, y, z], .36, c, K.paint, [0, .4, 1]); for (const s of [-1, 1]) M.bar([s * 1.602, y, z], [s * 1.606, y, z], .27, [.03, .03, .03], K.paint); } for (const x of [-1.1, 1.1]) M.box(x - .06, x + .06, 0, .03, -.7, .7, WOOD, K.wood); },
    picnic(M) { for (let i = 0; i < 5; i++) M.box(-.95, .95, .72, .76, -.38 + i * .155, -.25 + i * .155, WOOD, K.wood); for (const s of [-1, 1]) { M.box(-.95, .95, .42, .46, s * .72 - .13, s * .72 + .13, WOOD, K.wood); for (const x of [-.7, .7]) { M.bar([x, 0, s * .62], [x, .72, s * .22], .08, WOOD, K.wood); M.bar([x, .4, 0], [x, .4, s * .84], .07, WOOD, K.wood); } } },
    billboard(M, h) { for (const x of [-2.2, 2.2]) M.bar([x, 0, 0], [x, 6.4, 0], .26, [.3, .31, .32], K.steel); M.box(-3.3, 3.3, 3, 6.5, -.16, .12, [.2, .21, .22], K.paint); { const k = Math.floor(hash(h, 3) * 10); if (k < 8) M.poster(2, k, 0, 4.75, .135, 6.4, 3.25); else M.sign(k === 8 ? 'billA' : 'billB', 0, 4.75, .135, 6.4, 3.25); } M.box(-3.3, 3.3, 2.75, 2.8, .1, .9, GALV, K.steel, undefined, true); for (const x of [-2.2, 0, 2.2]) { M.bar([x, 2.8, .85], [x, 2.95, 1.1], .05, IRON, K.paint); M.box(x - .2, x + .2, 2.92, 3, 1, 1.2, [1, .93, .8], K.lamp, [1.2, 0, 0]); } },
  };

  Object.assign(PROPS, WEAR.props({ K, IRON, GALV, WOOD, CONC }), BEASTS.props(K.paint), ART.props, PL ? PL.PROPS : {});
  if (GARD) Object.assign(PROPS, GARD.props({ K }));
  if (FURN) Object.assign(PROPS, FURN.props({ K, IRON, GALV, WOOD, CONC, BINS, old: { ...PROPS } })); // (4.7) these redraw some of the above
  // (4.7) What is ridden (skate.js): the skate park's shape, and the tops of the ramps; a page that has not read it has its ramps as they were.
  const SK = typeof module === 'object' && module.exports ? require('./skate.js') : (typeof self === 'object' && self.OzoneSkate) || null; if (SK) Object.assign(PROPS, SK.props({ K, IRON, GALV, WOOD, CONC }));
  /** What is seen from far off, and so is drawn by larger squares, where the caller asks for it apart (at.apart, tall()). */
  const TALL_KINDS = new Set(['pylon', 'giantpole', 'rooftop', 'roofboard', 'billboard', 'mural']);
  const WORN = new Set(Object.keys(WEAR.props({ K, IRON, GALV, WOOD, CONC })));

  /* ----------------------------------------------------------------------------------- what it weighs, and how it stands (2.4)
   * What a vehicle meets (cityphysics.js): each separate piece of a thing — a cone, one of three wheelie bins — its middle
   * in the thing's own plan, its half sizes, its mass (kg), and `hold`, the closing speed (m/s) that tears it from the ground;
   * below that it stands and the vehicle comes off it. hinge: a post this tall, that falls about its foot. */
  const P1 = (he, m, hold = 0, more) => [{ x: 0, z: 0, he, m, hold, ...more }], row = (xs, he, m, hold = 0, more) => xs.map((x) => ({ x, z: 0, he, m, hold, ...more }));
  const BODY = {
    bench: () => P1([.94, .45, .3], 65, 3), bin: () => P1([.3, .5, .3], 28, 1.2, { round: 1 }), recycle: () => P1([.53, .57, .31], 60, 1), planter: () => P1([.8, .45, .41], 620, 2),
    bollards: () => row([-1.5, 0, 1.5], [.1, .48, .1], 38, 8, { round: 1 }), bikes: () => row([-.8, 0, .8], [.05, .43, .36], 14, 4), news: () => row([-.5, 0, .5], [.2, .52, .2], 32, .8), mail: () => P1([.28, .65, .26], 85, 4),
    hydrant: () => P1([.21, .38, .21], 75, 5), cabinet: () => P1([.55, .7, .3], 210, 5), menu: () => P1([.32, .5, .3], 8), sign: (h, n) => P1([.4, 1.3, .05], 18, 1.6, { hinge: n === 'speed' ? 2.7 : 2.55 }),
    chevron: () => P1([.36, .9, .05], 14, 1.6, { hinge: 1.75 }), cone: () => P1([.19, .35, .19], 4), worksign: () => P1([.5, 1, .3], 16), trestle: () => P1([.75, .55, .28], 14), arrowboard: () => P1([1.2, 1.3, .5], 420, .6), pipestack: () => P1([1.6, .38, .62], 380, 1.5), shelter: () => P1([2.4, 1.24, .85], 520, 9), wheelies: () => row([-.7, 0, .7], [.3, .52, .34], 18), dumpster: () => P1([1.15, .78, .92], 480, 1.2),
    drums: () => [0, 1, 2, 3, 4].map((i) => ({ x: -.65 + (i % 3) * .64 + (i > 2 ? .32 : 0), z: i < 3 ? 0 : .6, he: [.3, .44, .3], m: 26, hold: 0, round: 1 })), pallets: (h) => P1([.62, (2 + Math.floor(h * 5)) * .0725 + (h > .5 ? .4 : 0), .56], 24 * (2 + Math.floor(h * 5))),
    works: (h) => [...[0, 1, 2, 3, 4].map((i) => ({ x: -4 + i * 1.6, z: .55 + .5 * hash(h, i), he: [.19, .35, .19], m: 4, hold: 0, name: 'cone' })), { x: -2.05, z: -.2, he: [1.25, .41, .3], m: 1300, hold: 2.5, name: 'barrier' }, { x: 1.2, z: 0, he: [.95, .6, .3], m: 20, hold: 0, name: 'barricade' }, { x: 3.4, z: 0, he: [.48, .98, .07], m: 14, hold: 0, name: 'sign' }],
    picnic: () => P1([.95, .38, .86], 75, 1.5), ...WEAR.BODIES, ...BEASTS.BODIES, ...ART.BODIES,
  };
  if (FURN) Object.assign(BODY, FURN.BODIES);
  const bodies = (p) => { if (p.bodies === undefined) { const f = BODY[p.kind]; p.bodies = (f && f(p.h, p.extra)) || null; } return p.bodies; };
  /** A thing's mesh in its own frame, apart by its pieces: each triangle goes to the piece it is nearest; `rest` stays put. */
  const cut = new WeakMap();
  function pieces(p) {
    let c = cut.get(p); if (c) return c; const L = bodies(p) || [], M = maker(); M.at(0, 0, 0, 0); if (p.pole) poleShape(M, p); else PROPS[p.kind](M, p.h, p.extra);
    const V = M.V, out = [...L, null].map((b) => ({ b, v: [], i: [] }));
    for (let t = 0; t < M.I.length; t += 3) {
      const q = [M.I[t], M.I[t + 1], M.I[t + 2]], x = (V[q[0] * STRIDE] + V[q[1] * STRIDE] + V[q[2] * STRIDE]) / 3, z = (V[q[0] * STRIDE + 2] + V[q[1] * STRIDE + 2] + V[q[2] * STRIDE + 2]) / 3; let k = L.length, near = L.length > 1 ? 1.5 : Infinity;
      L.forEach((b, i) => { const d = Math.max(Math.abs(x - b.x) / Math.max(b.he[0], .12), Math.abs(z - b.z) / Math.max(b.he[2], .12)); if (d < near) { near = d; k = i; } });
      const o = out[k], bx = o.b ? o.b.x : 0, bz = o.b ? o.b.z : 0; for (const e of q) { o.i.push(o.v.length / STRIDE); for (let n = 0; n < STRIDE; n++) o.v.push(V[e * STRIDE + n] - (n === 0 ? bx : n === 2 ? bz : 0)); }
    }
    c = { list: out.slice(0, -1).map((o) => (o.i.length ? { ...o.b, verts: new Float32Array(o.v), indices: new Uint32Array(o.i) } : null)), rest: out[L.length] }; cut.set(p, c); return c;
  }
  const NEAR_NAMES = { ...Object.fromEntries(BEASTS.IDS.map((k) => [k, k])), bench: 'bench', bin: 'litter bin', recycle: 'recycling bin', planter: 'planter', bollards: 'bollard', bikes: 'bike rack', news: 'news box', mail: 'mail box', hydrant: 'fire hydrant', cabinet: 'power cabinet', menu: 'menu board', sign: 'road sign', shelter: 'bus shelter', wheelies: 'wheelie bin', dumpster: 'dumpster', drums: 'steel drum', pallets: 'stack of pallets', works: 'barrier', worksign: 'road sign', trestle: 'barricade', arrowboard: 'arrow board', pipestack: 'stack of pipes', picnic: 'picnic table', bags: 'garbage bag', dump: 'heap of junk', cart: 'shopping cart', tent: 'tent', barrel: 'fire barrel', crate: 'crate', card: 'cardboard sign', pole: 'power pole', sculpture: 'sculpture', artboard: 'painting', lightbox: 'poster panel', column: 'poster pillar' };
  if (FURN) Object.assign(NEAR_NAMES, FURN.NAMES);
  /** What stands within r of (x, z) and can be knocked, for cityphysics.js collide(); foot(x, z): the ground. */
  function near(g, x, z, r, foot) {
    const P = plan(g), out = []; if (!P) return out;
    const add = (p, x0, z0, L, list) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); L.forEach((b, i) => { if (p.off && p.off.has(i)) return; const px = x0 + b.x * c - b.z * s, pz = z0 + b.x * s + b.z * c; if (Math.abs(px - x) > r || Math.abs(pz - z) > r) return; if (list && !pieces(p).list[i]) return; out.push({ kind: 'prop', name: b.name || NEAR_NAMES[p.kind || 'pole'], x: px, y: foot(px, pz), z: pz, h: p.yaw, he: b.he, m: b.m, hold: b.hold, hinge: b.hinge || 0, round: b.round, soft: b.soft, len: Math.max(b.he[0], b.he[2]), ref: { prop: p, i } }); }); };
    for (let i = Math.floor((x - r - 5) / CHUNK); i <= Math.floor((x + r + 5) / CHUNK); i++) for (let j = Math.floor((z - r - 5) / CHUNK); j <= Math.floor((z + r + 5) / CHUNK); j++) for (const p of P.byChunk.get(i + '/' + j) || []) { if (Math.abs(p.x - x) > r + 5 || Math.abs(p.z - z) > r + 5) continue; const L = bodies(p); if (L) add(p, p.x, p.z, L, true); }
    for (const q of P.polesNear(x, z, r)) add(q, q.x, q.z, q.bodies, false);
    return out;
  }
  /** A piece is knocked away: it is left out of its square from now on. Returns the key of the square to be made again. */
  function remove(g, ref) { const p = ref.prop; (p.off = p.off || new Set()).add(ref.i); if (p.block) p.block.off = true; return p.pole ? 'l' + p.line : 'p' + Math.floor(p.x / CHUNK) + '/' + Math.floor(p.z / CHUNK); }

  /* ---------------------------------------------------------------------------------------------------- where it goes */
  function plan(g, O) {
    if (!g || !g.city || g.city.v !== 2 || !g.city.settings) return null;
    if (g.city.works) return g.city.works;
    const { n, span, cell, H, sea, lake, buildings } = g, C = g.city, A = C.activity || {}, S = C.settings;
    // (4.15) A farm in the fields is stood clear of, and so is its lane, but neither is dressed as the town is.
    const roads = g.roads.filter((r) => r.kind !== 'driveway'), seed = (S.arch || 1) * 13 + roads.length * 7 + buildings.reduce((k, b) => k + (b.farm ? 0 : 1), 0);
    let rs = (seed * 2654435761) >>> 0; const rnd = () => ((rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0) / 4294967296);
    const fine = (x, z) => clamp(Math.round((z + span / 2) / cell), 0, n - 1) * n + clamp(Math.round((x + span / 2) / cell), 0, n - 1);
    const ground = (x, z) => { const i = clamp((x + span / 2) / cell, 0, n - 1.001), j = clamp((z + span / 2) / cell, 0, n - 1.001), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
    const dry = (x, z) => { if (Math.abs(x) > span / 2 - 8 || Math.abs(z) > span / 2 - 8) return false; const k = fine(x, z); return !sea[k] && !lake[k] && H[k] > 1; };
    let farmless = false; // while the works look for their ground: they come before the farms, and a farm in their way goes (evict)
    const hk = (i, j) => i * 100003 + j, RB = 40, rh = new Map();
    for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], q = [a[0], a[1], b[0], b[1], r.half, r.farm]; for (let x = Math.floor((Math.min(a[0], b[0]) - 24) / RB); x <= Math.floor((Math.max(a[0], b[0]) + 24) / RB); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - 24) / RB); z <= Math.floor((Math.max(a[1], b[1]) + 24) / RB); z++) { const k = hk(x, z); if (!rh.has(k)) rh.set(k, []); rh.get(k).push(q); } }
    const roadGap = (x, z) => { let best = 20; for (const [ax, az, bx, bz, h, farm] of rh.get(hk(Math.floor(x / RB), Math.floor(z / RB))) || []) { if (farm && farmless) continue; const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - h); } return best; };
    const BB = 30, bh = new Map(); for (const b of buildings) { const r = Math.hypot(b.w, b.depth) / 2 + 12; for (let i = Math.floor((b.x - r) / BB); i <= Math.floor((b.x + r) / BB); i++) for (let j = Math.floor((b.z - r) / BB); j <= Math.floor((b.z + r) / BB); j++) { const k = hk(i, j); if (!bh.has(k)) bh.set(k, []); bh.get(k).push(b); } }
    const nearB = (x, z, m) => { for (const b of bh.get(hk(Math.floor(x / BB), Math.floor(z / BB))) || []) { if (b.farm && farmless) continue; const dx = x - b.x, dz = z - b.z, ux = Math.cos(b.angle || 0), uz = Math.sin(b.angle || 0); if (Math.abs(dx * ux + dz * uz) < b.w / 2 + m && Math.abs(dz * ux - dx * uz) < b.depth / 2 + m) return true; } return false; };
    const zone = (x, z) => { const i = Math.floor((x + span / 2) / C.gc), j = Math.floor((z + span / 2) / C.gc); return i < 0 || j < 0 || i >= C.G || j >= C.G ? '' : C.districts[C.zones[j * C.G + i]] || ''; };
    // What stands by the kerb already, so nothing is set down on top of it: the lamps, then each thing as it is placed.
    const taken = new Map(), near = (x, z, r) => { const i = Math.floor(x / 8), j = Math.floor(z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [u, v, w] of taken.get(hk(i + a, j + b)) || []) if (Math.hypot(u - x, v - z) < r + w) return true; return false; }, take = (x, z, r) => { const k = hk(Math.floor(x / 8), Math.floor(z / 8)); if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, z, r]); };
    for (let k = 0; k < (A.lamps || []).length; k += 3) take(A.lamps[k], A.lamps[k + 1], .35);
    let room = 90000; const props = [], put = (kind, x, z, yaw, r, h, extra) => { if (props.length > room || !dry(x, z) || nearB(x, z, .25) || near(x, z, r)) return false; take(x, z, r); props.push({ kind, x, z, yaw, h, extra }); return true; };
    const poles = [], amount = (S.furniture ?? 60) / 60;
    const clsOf = (r) => r.cls ?? (r.half >= 6 ? 0 : r.half >= 4.4 ? 1 : 2);
    const KERB = { centre: ['bench', 'bin', 'recycle', 'planter', 'bollards', 'bikes', 'news', 'mail', 'hydrant', 'cabinet', 'menu', 'planter', 'bench', 'parking', 'noparking'], market: ['menu', 'bench', 'planter', 'bin', 'news', 'bikes', 'menu', 'hydrant', 'planter', 'parking'], civic: ['bench', 'planter', 'bin', 'bollards', 'bikes', 'bench', 'hydrant', 'recycle', 'crossing'],
      port: ['bollards', 'drums', 'pallets', 'bin', 'bench', 'hydrant', 'cabinet'], industrial: ['hydrant', 'cabinet', 'drums', 'pallets', 'noparking', 'works', 'bin'], residential: ['wheelies', 'wheelies', 'hydrant', 'mail', 'bench', 'speed', 'wheelies', 'cabinet'], park: ['bench', 'bin', 'bench', 'picnic', 'recycle', 'bikes'] };
    const SPAN = { bench: 1, bin: .4, recycle: .6, planter: .9, bollards: 1.7, bikes: 1, news: .8, mail: .4, hydrant: .3, cabinet: .7, menu: .4, wheelies: 1, drums: 1, pallets: .8, picnic: 1.2, works: 4.4, sign: .2 }, SIGN = new Set(['parking', 'noparking', 'crossing', 'speed', 'oneway']), every = { centre: 9, market: 8, civic: 11, port: 15, industrial: 24, residential: 27, park: 17 };
    roads.forEach((r, ri) => {
      if (r.bridge) return; const L = [0]; for (let i = 1; i < r.line.length; i++) L.push(L[i - 1] + Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1])); const len = L[L.length - 1], cls = clsOf(r);
      const at = (t) => { let i = 1; while (i < L.length - 1 && L[i] < t) i++; const a = r.line[i - 1], b = r.line[i], l = Math.max(1e-6, L[i] - L[i - 1]), u = (t - L[i - 1]) / l; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      // A stop sign where a lane meets a wider street; its face to whoever drives up to it.
      if (cls === 2 && len > 40) for (const end of [0, 1]) { const [x, z, dx, dz] = at(end ? len - 5 : 5), s = end ? 1 : -1, hx = dx * s, hz = dz * s, o = r.half + .5; if (roadGap(end ? r.line[r.line.length - 1][0] + hx * 2 : r.line[0][0] + hx * 2, end ? r.line[r.line.length - 1][1] + hz * 2 : r.line[0][1] + hz * 2) < 0) put('sign', x - hz * o, z + hx * o, Math.atan2(hx, -hz), .3, .5, hash(ri, end) < .85 ? 'stop' : 'yield'); }
      // Along the kerb, a third of a metre in from it: people walk behind (cityactivity.js: 1.35 m from the road).
      for (const side of [1, -1]) { let t = 8 + 6 * hash(ri, side, 1), k = 0; while (t < len - 8) { const [x, z, dx, dz] = at(t), d = zone(x - dz * (r.half + 4) * side, z + dx * (r.half + 4) * side), L_ = KERB[d], h = hash(ri * 3 + side, k++, seed % 97); let step = (every[d] || 30) * (.7 + .8 * h) / Math.max(.15, amount);
        if (L_ && amount > 0) { const kind = pick(L_, hash(ri, k, side + seed % 89)), sg = SIGN.has(kind), o = r.half + (kind === 'works' ? -1.15 : .52), px = x - dz * o * side, pz = z + dx * o * side, yaw = Math.atan2(dx, -dz) + (side > 0 ? 0 : Math.PI) - Math.PI / 2;
          // local +z looks to the street; a sign looks back down it
          const toStreet = Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0); if (roadGap(px, pz) > .25 || kind === 'works' && cls < 2 && t > 16 && t < len - 16) put(sg ? 'sign' : kind, px, pz, sg ? Math.atan2(dx * side, -dz * side) + (side > 0 ? 0 : 0) : toStreet, sg ? .2 : SPAN[kind] || .5, h, sg ? kind : undefined); }
        t += step; } }
      // Utility poles down one side of the streets that are not the centre's (its lines are under the road).
      const mid = at(len / 2), dz0 = zone(mid[0], mid[1]); if (len > 45 && !['centre', 'market', 'civic', 'park'].includes(dz0) && hash(ri, 7) < (cls === 2 ? .8 : .95)) { const side = hash(ri, 11) < .5 ? 1 : -1, m = Math.max(1, Math.round((len - 10) / 36)), row = []; for (let i = 0; i <= m; i++) { const [x, z, dx, dz] = at(5 + (len - 10) * i / m), o = r.half + 2.25, px = x - dz * o * side, pz = z + dx * o * side; if (dry(px, pz) && !nearB(px, pz, .5) && roadGap(px, pz) > .6 && !near(px, pz, .3)) { take(px, pz, .3); row.push({ x: px, z: pz, yaw: Math.atan2(dz, dx), can: hash(ri, i, 5) < .3, i }); } else if (row.length) { poles.push(row.splice(0)); } } if (row.length) poles.push(row); }
    });
    // Bus and tram stops have their shelters (cityactivity.js stops).
    for (const [k, r] of (A.routes || []).entries()) { const cum = [0]; for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1])); for (const [j, s] of r.stops.entries()) { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const a = r.line[i - 1], b = r.line[i], l = Math.max(1e-6, cum[i] - cum[i - 1]), u = clamp((s - cum[i - 1]) / l, 0, 1), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, o = r.half[i] + 2.1, x = a[0] + (b[0] - a[0]) * u - dz * o, z = a[1] + (b[1] - a[1]) * u + dx * o; if (roadGap(x, z) > 1 && !nearB(x, z, 1)) put('shelter', x, z, Math.atan2(dz, dx) + Math.PI, 2.2, hash(k, j)); } }
    // Behind the shops and round the sheds: dumpsters against the back wall, containers, drums and pallets in the yards.
    buildings.forEach((b, i) => { if (b.part || !b.w) return; const d = b.district, h = hash(i, seed % 101), p = d === 'industrial' || d === 'port' ? .75 : d === 'centre' || d === 'market' ? .5 : d === 'residential' && b.w > 16 ? .4 : 0; if (h > p * Math.min(1.3, amount)) return;
      const ux = Math.cos(b.angle || 0), uz = Math.sin(b.angle || 0); for (const sd of [1, -1]) { const heavy = (d === 'industrial' || d === 'port') && hash(i, 2) < .5, t = b.depth / 2 + (heavy ? 2.1 : 1.35), s = (hash(i, 3) - .5) * b.w * .6, x = b.x + ux * s - uz * t * sd, z = b.z + uz * s + ux * t * sd; if (roadGap(x, z) < (heavy ? 5 : 3)) continue; if (put(heavy ? 'container' : pick(d === 'industrial' || d === 'port' ? ['dumpster', 'drums', 'pallets'] : ['dumpster'], hash(i, 4)), x, z, Math.atan2(uz, ux) + (sd > 0 ? 0 : Math.PI), heavy ? 3.1 : 1.3, hash(i, 6))) break; } });
    // A few billboards by the main roads out of the centre.
    roads.forEach((r, ri) => { if (r.bridge || clsOf(r) > 0 || hash(ri, 21) > .22 * amount) return; const m = Math.floor(r.line.length / 2), a = r.line[Math.max(0, m - 1)], b = r.line[m], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; for (const side of [1, -1]) { const o = r.half + 7.5, x = a[0] - dz * o * side, z = a[1] + dx * o * side; if (['centre', 'market', 'civic', 'park'].includes(zone(x, z)) || roadGap(x, z) < 5 || nearB(x, z, 4)) continue; if (put('billboard', x, z, Math.atan2(dx * side, -dz * side) + .5 * side, 3.4, hash(ri, 5))) break; } });

    /* ---- the works, on open level ground at the edge of town */
    const sites = [], towers = [], B = C.bounds || [-300, -300, 300, 300], mid = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2], reach = Math.hypot(B[2] - B[0], B[3] - B[1]) / 2; let ind = null, bi = Infinity;
    for (let c = 0; c < C.G * C.G; c++) if (C.districts[C.zones[c]] === 'industrial') { const x = (c % C.G + .5) * C.gc - span / 2, z = (Math.floor(c / C.G) + .5) * C.gc - span / 2, d = Math.hypot(x - mid[0], z - mid[1]); if (d < bi) { bi = d; ind = [x, z]; } }
    const corner = (x, z, yaw, w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * Math.cos(yaw) - b * Math.sin(yaw), z + a * Math.sin(yaw) + b * Math.cos(yaw)]);
    function free(w, d, want, steep, tries = 900) {
      let best = null, bs = Infinity;
      for (let q = 0; q < tries; q++) {
        const a = rnd() * TAU, R = reach * (.25 + 1.5 * rnd()), x = (q % 2 && ind ? ind[0] : mid[0]) + Math.cos(a) * R, z = (q % 2 && ind ? ind[1] : mid[1]) + Math.sin(a) * R, yaw = rnd() * Math.PI; let lo = Infinity, hi = -Infinity, ok = true;
        for (let u = -.5; ok && u <= .501; u += .125) for (let v = -.5; v <= .501; v += .125) { const px = x + u * (w + 8) * Math.cos(yaw) - v * (d + 8) * Math.sin(yaw), pz = z + u * (w + 8) * Math.sin(yaw) + v * (d + 8) * Math.cos(yaw); if (!dry(px, pz) || roadGap(px, pz) < 5 || nearB(px, pz, 9)) { ok = false; break; } const y = ground(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        if (!ok || hi - lo > steep || sites.some((s) => Math.hypot(s.x - x, s.z - z) < (Math.hypot(s.w, s.d) + Math.hypot(w, d)) / 2 + 10)) continue;
        const sc = want(x, z) + (hi - lo) * 25; if (sc < bs) { bs = sc; best = { x, z, yaw, w, d, y: hi + .12, low: lo }; }
      }
      // The pad stands over every rise under it and just beyond (the ground is drawn in coarser pieces from afar).
      if (best) { const c = Math.cos(best.yaw), n = Math.sin(best.yaw), W = w / 2 + 14, D = d / 2 + 14; let hi = -Infinity; for (let u = -W; u <= W; u += 3) for (let v = -D; v <= D; v += 3) { const y = ground(best.x + u * c - v * n, best.z + u * n + v * c); if (y > hi) hi = y; if (y < best.low && Math.abs(u) < W - 8 && Math.abs(v) < D - 8) best.low = y; } best.y = hi + .3; }
      return best;
    }
    /* (4.7.3) IN TOWN. A cathedral, a city hall, a colosseum stand among the streets, not out in the woods: where no such ground is free they take a
     * block, and what stood on it is gone (plan(g, { town: true }): asked for once, by a game, before anything else has looked at the buildings).
     * The plot keeps clear of every street, lies in a built district, and is turned as the houses it replaces were. */
    const URBAN = /centre|civic|market|residential/;
    function town(kind, w0, d0, want, steep) {
      if (!O || !O.town) return null; const lots = A.lots || [];
      for (const k of [1, .8, .62, .5]) { const w = w0 * k, d = d0 * k; let best = null, bs = Infinity;
        for (let q = 0; q < 1400; q++) { const a = rnd() * TAU, R = reach * .62 * Math.sqrt(rnd()), x = mid[0] + Math.cos(a) * R, z = mid[1] + Math.sin(a) * R; if (!URBAN.test(zone(x, z))) continue;
          let nb = null, nd = 70; for (const b of bh.get(hk(Math.floor(x / BB), Math.floor(z / BB))) || []) { const l = Math.hypot(b.x - x, b.z - z); if (l < nd) { nd = l; nb = b; } } if (!nb) continue; // among houses
          const yaw = (nb.angle || 0) + (q % 2 ? Math.PI / 2 : 0), c = Math.cos(yaw), sn = Math.sin(yaw); let lo = Infinity, hi = -Infinity, ok = true, front = 99;
          for (let u = -.5; ok && u <= .501; u += .125) for (let v = -.5; v <= .501; v += .125) { const px = x + u * (w + 5) * c - v * (d + 5) * sn, pz = z + u * (w + 5) * sn + v * (d + 5) * c, rg = roadGap(px, pz); if (!dry(px, pz) || rg < 3.2 || !URBAN.test(zone(px, pz))) { ok = false; break; } front = Math.min(front, rg); const y = ground(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
          if (!ok || front > 12 || hi - lo > steep / k || lots.some((l) => Math.hypot(l.x - x, l.z - z) < l.side * .7 + Math.hypot(w, d) / 2) || sites.some((s) => Math.hypot(s.x - x, s.z - z) < (Math.hypot(s.w, s.d) + Math.hypot(w, d)) / 2 + 10)) continue;
          let gone = 0; for (const b of buildings) { const dx = b.x - x, dz = b.z - z; if (Math.abs(dx) < 90 && Math.abs(dz) < 90 && Math.abs(dx * c + dz * sn) < w / 2 + b.w / 2 + 3 && Math.abs(dz * c - dx * sn) < d / 2 + b.depth / 2 + 3) gone += b.landmark || b.hero ? 99 : 1; }
          const sc = want(x, z) + (hi - lo) * 25 + gone * 4; if (sc < bs) { bs = sc; best = { x, z, yaw, w, d, y: hi + .12, low: lo }; } }
        if (!best) continue; const { x, z, yaw } = best, c = Math.cos(yaw), sn = Math.sin(yaw), out = new Set(), inside = (px, pz, m) => Math.abs((px - x) * c + (pz - z) * sn) < w / 2 + m && Math.abs((pz - z) * c - (px - x) * sn) < d / 2 + m;
        for (const b of buildings) { const dx = b.x - x, dz = b.z - z; if (Math.abs(dx) < 90 && Math.abs(dz) < 90 && Math.abs(dx * c + dz * sn) < w / 2 + b.w / 2 + 3 && Math.abs(dz * c - dx * sn) < d / 2 + b.depth / 2 + 3) out.add(b); }
        const parcels = new Set([...out].map((b) => b.parcel).filter((v) => v != null)); if (parcels.size) for (const b of buildings) if (b.part && parcels.has(b.parcel)) out.add(b);
        for (let i = buildings.length; i--;) if (out.has(buildings[i])) buildings.splice(i, 1); for (let i = props.length; i--;) if (inside(props[i].x, props[i].z, 4)) { if (props[i].block) props[i].block.off = true; props.splice(i, 1); }
        { let hi = -Infinity; const W = w / 2 + 14, D = d / 2 + 14; for (let u = -W; u <= W; u += 3) for (let v = -D; v <= D; v += 3) { const y = ground(x + u * c - v * sn, z + u * sn + v * c); if (y > hi) hi = y; if (y < best.low && Math.abs(u) < W - 8 && Math.abs(v) < D - 8) best.low = y; } best.y = hi + .3; }
        best.kind = kind; best.k = k; best.town = true; best.cleared = out.size; best.ring = corner(x, z, yaw, w, d); best.ring.push(best.ring[0].slice()); sites.push(best); (W0.cleared || (W0.cleared = [])).push(...out); return best; }
      return null;
    }
    const W0 = {};
    /** The farms on a place x, z, turned yaw, w by d, are gone, each with its barns and its lane. */
    const evict = (x, z, yaw, w, d, m) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw), at = (px, pz) => Math.abs((px - x) * c + (pz - z) * sn) < w / 2 + m && Math.abs((pz - z) * c - (px - x) * sn) < d / 2 + m, out = new Set();
      for (const b of buildings) if (b.farm && (at(b.x, b.z) || b.rings[0].some((p) => at(p[0], p[1])))) out.add(b.parcel);
      for (const r of g.roads) if (r.farm) { const [a, b] = r.line, l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t <= l; t += 3) if (at(a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l)) { out.add(r.farm); break; } }
      if (out.size) { for (let i = buildings.length; i--;) if (buildings[i].farm && out.has(buildings[i].parcel)) buildings.splice(i, 1); for (let i = g.roads.length; i--;) if (out.has(g.roads[i].farm)) g.roads.splice(i, 1); } };
    const add = (kind, w, d, want, steep) => { for (const k of [1, .8, .62]) { farmless = true; const s = free(w * k, d * k, want, steep / k); farmless = false; if (s) { evict(s.x, s.z, s.yaw, s.w, s.d, 9); s.kind = kind; s.k = k; s.ring = corner(s.x, s.z, s.yaw, s.w, s.d); s.ring.push(s.ring[0].slice()); sites.push(s); return s; } } return null; };
    if (S.works !== false && S.works !== 0 && buildings.length > 40) {
      const far = (o) => (x, z) => Math.abs(Math.hypot(x - mid[0], z - mid[1]) - o) * .5 + (ind ? Math.hypot(x - ind[0], z - ind[1]) * .35 : 0);
      const plant = add('plant', 132, 92, far(reach * .85), 6), sub = add('substation', 54, 40, (x, z) => Math.hypot(x - (ind || mid)[0], z - (ind || mid)[1]) + (plant ? Math.abs(Math.hypot(x - plant.x, z - plant.z) - 380) * .3 : 0), 3.5);
      add('lagoons', 128, 92, (x, z) => ground(x, z) * 14 + Math.abs(Math.hypot(x - mid[0], z - mid[1]) - reach) * .4, 4.5);
      // Transmission: from the plant to the town's substation, and from the plant away to the edge of the map, over the least built-up ground.
      const run = (a, b, last) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / 125)), row = [], yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i <= m; i++) { let hit = null; for (const e of i === 0 || i === m && !last ? [0] : [0, 12, -12, 24, -24, 36, -36, 48]) { const u = i * L / m + e, x = a[0] + (b[0] - a[0]) * u / L, z = a[1] + (b[1] - a[1]) * u / L; if (dry(x, z) && roadGap(x, z) > 4.5 && !nearB(x, z, 7) && !sites.some((s) => { const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw), n_ = Math.sin(s.yaw); return Math.abs(dx * c + dz * n_) < s.w / 2 + 4 && Math.abs(dz * c - dx * n_) < s.d / 2 + 4; })) { hit = { x, z, yaw }; break; } } if (hit) row.push(hit); else if (last && row.length) break; } return row; };
      const over = (a, b) => { let c = 0; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let u = 0; u < L; u += 9) if (nearB(a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L, 4)) c++; return c; };
      const off = (s, t, m) => { const dx = t[0] - s.x, dz = t[1] - s.z, l = Math.hypot(dx, dz) || 1, r = Math.hypot(s.w, s.d) / 2 + m; return [s.x + dx / l * r, s.z + dz / l * r]; };
      farmless = true; if (plant && sub) { const a = off(plant, [sub.x, sub.z], 8), b = off(sub, [plant.x, plant.z], 8); if (over(a, b) < 14) { const row = run(a, b, false); if (row.length > 1) towers.push({ row, from: sites.indexOf(plant), to: sites.indexOf(sub) }); } }
      const src = plant || sub; if (src) { let best = null, bc = Infinity; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, e = [src.x + Math.cos(a) * 1100, src.z + Math.sin(a) * 1100]; let wet = 0; for (let u = 100; u <= 1100; u += 100) if (!dry(src.x + Math.cos(a) * u, src.z + Math.sin(a) * u)) wet++; const sc = over([src.x, src.z], e) * 2 + wet * 3 - Math.hypot(e[0] - mid[0], e[1] - mid[1]) / 500 + (sub && plant ? Math.max(0, Math.cos(a - Math.atan2(sub.z - src.z, sub.x - src.x))) * 6 : 0); if (sc < bc) { bc = sc; best = e; } } if (best) { const row = run(off(src, best, 8), best, true); if (row.length > 1) towers.push({ row, from: sites.indexOf(src), to: -1 }); } }
    }
    farmless = false; for (const t of towers) for (const q of t.row) evict(q.x, q.z, 0, 8, 8, 3);
    room = Infinity; const wear = WEAR.place({ salvage: FURN && FURN.SALVAGE, g, S, seed, zone, roadGap, nearB, near, take, dry, ground, put, props, roads, buildings, clsOf, sites: () => sites }); BEASTS.place({ S, seed, put, props, roads, buildings }); ART.place({ S, seed, zone, roadGap, nearB, near, take, dry, ground, props, roads, buildings, clsOf });
    // The landmarks, and the doors that open (places.js): last of all, so that everything else is where it was.
    const places = PL && g.places && S.works !== false && S.works !== 0 && buildings.length > 40 ? PL.place({ g, S, seed, zone, roadGap, nearB, near, take, dry, ground, props, roads, buildings, sites, towers, add, town, mid, reach, ind }) : null;
    // (4.7) The yards of stockpiles, the builders' piles and the rest of cityfurnish.js: after all of that, with its own draws.
    if (FURN) wear.yards = FURN.place({ g, S, seed, zone, roadGap, nearB, near, take, dry, ground, props, roads, buildings, clsOf, sites, fx: wear.fx }).yards;
    if (SK && S.works !== false && S.works !== 0 && amount > 0) SK.place({ seed, zone, roadGap, nearB, near, take, dry, ground, props, sites, mid, reach, buildings }); // (4.7) a skate park, after all else: nothing is moved by it
    if (GARD) { const q = GARD.place({ S, seed, zone, roadGap, nearB, near, take, dry, ground, props, roads, buildings }); wear.gardens = q.gardens; for (const c of q.camps) (wear.camps || (wear.camps = [])).push(c); } // (4.10) the last thing laid in a city: nothing moves for it
    const flue = (s, x, z, y, kind, size) => { const c = Math.cos(s.yaw), n_ = Math.sin(s.yaw); wear.fx.push({ kind, size, x: s.x + x * s.k * c - z * s.k * n_, z: s.z + x * s.k * n_ + z * s.k * c, at: s.y + y }); };
    for (const s of sites) if (s.kind === 'plant') { flue(s, -20, -37, 78 * s.k, 'plume', 1); flue(s, 2, -37, 78 * s.k, 'plume', 1); flue(s, 44, -18, 3 + 46 * s.k, 'cloud', 1.6); }
    const byChunk = new Map(), byTall = new Map(), poleAt = new Map(), put2 = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    // Where each thing is, by squares; again once things have been moved (roadworks.js).
    function reindex() { byChunk.clear(); byTall.clear(); poleAt.clear(); for (const p of props) { put2(byChunk, Math.floor(p.x / CHUNK) + '/' + Math.floor(p.z / CHUNK), p); if (TALL_KINDS.has(p.kind)) put2(byTall, Math.floor(p.x / LINES) + '/' + Math.floor(p.z / LINES), p); } for (const row of poles) for (const q of row) put2(poleAt, Math.floor(q.x / 32) + '/' + Math.floor(q.z / 32), q); } reindex();
    const byLine = new Map(); poles.forEach((row) => { const m = row[Math.floor(row.length / 2)], k = Math.floor(m.x / LINES) + '/' + Math.floor(m.z / LINES); if (!byLine.has(k)) byLine.set(k, []); byLine.get(k).push(row); for (const q of row) { q.pole = 1; q.line = k; q.bodies = [{ x: 0, z: 0, he: [.16, POLE / 2, .16], m: 340, hold: 8, hinge: POLE }]; } });
    const polesNear = (x, z, r) => { const out = []; for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) out.push(...(poleAt.get(i + '/' + j) || [])); return out; };
    // What a walker, a driver or a tree is kept off (islandtravel.js): the fenced works, and a tower's legs.
    const TALL = { plant: 80, substation: 12, lagoons: 4, ...PL && PL.TALL }, blocks = sites.map((s) => ({ rings: [s.ring], works: s.kind, x: s.x, z: s.z, w: s.w, depth: s.d, height: TALL[s.kind] * s.k })); for (const t of towers) for (const q of t.row) { const r = corner(q.x, q.z, q.yaw, 6.6, 6.6); r.push(r[0].slice()); blocks.push({ rings: [r], works: 'tower', x: q.x, z: q.z, w: 7, depth: 7, height: 32 }); }
    // The heavy things on the street, and the poles.
    const SOLID = { gardenGlass: [2.6, 1.95, 2.2], gardenCompost: [2.2, 1, .9], gardenButt: [.6, .6, 1.25], bench: [1.9, .6, .9], recycle: [1, .6, 1.1], hydrant: [.4, .4, .8], mail: [.5, .5, 1.3], picnic: [1.9, 1.7, .8], barrel: [.6, .6, .9], tent: [2.1, 2, 1.1], container: [6.2, 2.5, 2.7], dumpster: [2.3, 1.8, 1.5], planter: [1.6, .8, 1], cabinet: [1.1, .6, 1.4], shelter: [4, .3, 2.5], rail: [4, .3, .72], headwall: [3, .3, .42], barrier: [2.5, .6, .82], arrowboard: [2.3, 1, 2.4], pipestack: [3.2, 1.2, .75], spoil: [2.6, 1.8, .8], lawn: [.7, .7, .8], yardtools: [.7, 1.2, .7], appliance: [.66, .66, .9], tires: [.7, .7, .6], junkpile: [1.9, 1.9, .7], lumber: [2.5, 1.1, .4], dirtpile: [1.8, 1.8, .7], fence: (e) => [e && e[1] || 2.4, .16, [1.8, 1.5, 1.2, 1.1][e ? e[0] : 1]], ramp: [2.4, 2, 1.1], halfpipe: [3.8, 5.6, 1.3], chess: [.42, .42, .4], ...ART.SOLID, ...PL && PL.SOLID };
    if (SK) for (const k in SK.RIDES) delete SOLID[k]; // (4.7) what is ridden has its own footprint and a top (ride): below
    /** The solid part of a thing of the street, or null. */
    function stand(q) { const own = FURN && FURN.stand(q, corner); if (own) { if (BODY[q.kind]) { q.block = own; own.loose = true; } return own; } // (4.7) a heap by its outline, and climbed
      if (!SOLID[q.kind]) return null; const [w0, d, h] = typeof SOLID[q.kind] === 'function' ? SOLID[q.kind](q.extra) : SOLID[q.kind], w = q.extra && q.extra.l || w0, o = q.kind === 'shelter' ? -.7 : PL && PL.BACK[q.kind] ? -PL.BACK[q.kind] : 0, x = q.x - o * Math.sin(q.yaw), z = q.z + o * Math.cos(q.yaw), r = corner(x, z, q.yaw, w, d); r.push(r[0].slice()); const b = { rings: [r], works: q.kind, x, z, w, depth: d, height: h }; if (BODY[q.kind]) { q.block = b; b.loose = true; } else if (q.road) q.block = b; return b; }
    for (const q of props) { const b = stand(q); if (b) blocks.push(b); } // loose: a vehicle knocks it instead (islandflight.js collide)
    if (SK) for (const q of props) { const r = SK.ride(q); if (r) blocks.push({ rings: [r.ring], works: q.kind, x: r.x, z: r.z, w: r.w, depth: r.depth, height: r.height, ride: r }); } // a wall to a car; to one on foot, a slope (islandtravel.js ramp)
    for (const row of poles) for (const q of row) { const r = corner(q.x, q.z, q.yaw, .3, .3); r.push(r[0].slice()); blocks.push(q.block = { rings: [r], works: 'pole', x: q.x, z: q.z, w: .3, depth: .3, height: 10, loose: true }); }
    for (const q of props) if (q.kind === 'billboard') for (const e of [-2.2, 2.2]) { const x = q.x + e * Math.cos(q.yaw), z = q.z + e * Math.sin(q.yaw), r = corner(x, z, q.yaw, .3, .3); r.push(r[0].slice()); blocks.push({ rings: [r], works: 'post', x, z, w: .3, depth: .3, height: 6.4 }); }
    return (C.works = { props, poles, sites, towers, blocks, byChunk, byTall, byLine, polesNear, reindex, stand, ...wear, doors: places ? places.doors : [] });
  }

  /* -------------------------------------------------------------------------------------------------- the meshes of it */
  // A yard's history stays on the land. Only the contact channel depends on
  // whether the object is still there. Half extents follow the local axes.
  function yardSite(p,wear){
    const size=FURN?.SALVAGE?.[p.kind];
    const age=Math.max(0,Math.min(1,p.extra?.age ?? wear));
    let a,b;
    if(size){a=size[0]*.5;b=size[1]*.5;}
    else if(['lawn','yardtools','appliance','tires','junkpile','lumber'].includes(p.kind)){
      const body=bodies(p)?.[0];
      a=body?.he[0]??.72;b=body?.he[2]??.65;
    }else return null;
    const oily=['projectAuto','rideOn','snowThrower','drumPair','rimStack'].includes(p.kind);
    const open=['fallenTramp','bentLink','lawn','yardtools'].includes(p.kind);
    return {a,b,age,oily,open};
  }

  // Sprays of blades and seed stalks in broken patches outside the footprint.
  // Draw in the static chunk, never in the detachable mesh.
  function fringe(M,p,site){
    const {a,b,age}=site;
    if(age<.23)return;
    const rand=i=>FURN.hash(p.h*773,i,132);
    const count=Math.ceil(Math.min(13,(a+b)*5)*age);
    for(let j=0;j<count;j++){
      const side=rand(j*71)<a/(a+b), sign=rand(j*71+1)<.5?-1:1;
      const t=rand(j*71+2)*2-1, gap=.025+rand(j*71+3)*.135;
      const x=side?a*t:sign*(a+gap), z=side?sign*(b+gap):b*t;
      const y=M.drop(x,z)-.023, H=(.12+.38*age)*(.55+.55*rand(j*71+4));
      const dry=rand(j*71+5)<.32;
      for(let i=0;i<8;i++){
        const r=rand(71*j+9+i), ang=i*2.4+t*6, dx=Math.cos(ang),dz=Math.sin(ang);
        const h=H*(.45+.55*r),w=.009+.016*r;
        const X=x+.048*dx,Z=z+.048*dz,tip=[X+dx*.58*h,y+h,Z+dz*.58*h];
        const col=dry?[.45+.21*r,.38+.19*r,.18]:[.22+.16*r,.31+.19*r,.092+.05*r];
        const left=[X-w*dz,y,Z+w*dx],right=[X+w*dz,y,Z-w*dx];
        const bend=t=>[X+.16*h*dx-t*w*dz,y+.62*h,Z+.16*h*dz+t*w*dx];
        const l=bend(.58),b=bend(-.58);
        M.face([left,right,b,l],col,K.paint,[0,0,1],[dx,.45,dz]);
        M.face([l,b,tip],col,K.paint,[0,0,1],[dx,.6,dz]);
        if(i===0&&age>.57&&r>.52){
          M.bar([x,y,z],[x+.046,y+H*1.18,z],.008,col,K.paint,[0,0,1]);
          M.bar([x+.046,y+H*1.18,z],[x+.067,y+H*1.36,z],.013,[.71,.61,.34],K.paint,[0,0,1]);
        }
      }
    }
  }

  // 8 cm texels, in increasing world X/Z. R contact, G exposed soil,
  // B oily residue, A accumulated organic matter along the edge.
  const PATCH=512,SPAN=40;
  function yardMask(plan,cx,cz,wear,data,ready){
    data.fill(0);
    const step=SPAN/PATCH,half=SPAN/2;
    for(let i=Math.floor((cx-half-4)/CHUNK);i<=Math.floor((cx+half+4)/CHUNK);i++)
    for(let j=Math.floor((cz-half-4)/CHUNK);j<=Math.floor((cz+half+4)/CHUNK);j++){
      const key=i+'/'+j;
      if(!ready(key))continue;
      for(const p of plan.byChunk.get(key)||[]){
        const dx=p.x-cx,dz=p.z-cz;
        if(Math.max(Math.abs(dx),Math.abs(dz))>half+4)continue;
        const f=yardSite(p,wear);if(!f)continue;
        const {a,b,age,oily,open}=f, r=Math.hypot(a,b)+.68;
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw),present=!p.off?.has(0);
        const ix=(dx+half)/step-.5,iz=(dz+half)/step-.5;
        for(let v=Math.max(0,Math.floor(iz-r/step));v<=Math.min(PATCH-1,iz+r/step);v++)
        for(let u=Math.max(0,Math.floor(ix-r/step));u<=Math.min(PATCH-1,ix+r/step);u++){
          const x=(u-ix)*step,z=(v-iz)*step,X=c*x+s*z,Z=c*z-s*x;
          const A=Math.abs(X)-a,B=Math.abs(Z)-b;
          const d=Math.hypot(Math.max(A,0),Math.max(B,0))+Math.min(0,Math.max(A,B));
          if(d>.61)continue;
          const k=4*(v*PATCH+u),edge=Math.max(0,1-Math.abs(d-.09)/.31);
          if(present){
            const shade=open?Math.max(.12,1-Math.hypot(A+.054,B+.054)*4):1;
            data[k]=Math.max(data[k],255*shade*Math.min(1,Math.max(0,(.27-d)/.46)));
          }
          data[k+1]=Math.max(data[k+1],255*age*Math.min(1,(.58-Math.min(.58,d))/.68));
          if(oily)data[k+2]=Math.max(data[k+2],255*age*Math.max(0,1-Math.hypot(X-.09,Z-b*.33)/(.43+.33*a)));
          data[k+3]=Math.max(data[k+3],255*edge*age);
        }
      }
    }
  }
  const PLOT = (p) => p.kind.startsWith('garden');
  /** (4.10) The gardens of a square alone, for a view that draws them only from near by (and gives chunk() at.plots, so that it leaves them out). */
  const plots = (g, i, j, at) => chunk(g, i, j, { ...at, plots: false, only: true });
  function chunk(g, i, j, at) { const P = plan(g), L = P && P.byChunk.get(i + '/' + j); if (!L) return null; const M = maker().on(at.foot || at.y);
    for (const p of L) {
      if (at.plots && PLOT(p) || at.only && !PLOT(p)) continue;
      if (at.in && !at.in(p.x, p.z) || at.apart && TALL_KINDS.has(p.kind)) continue; const y = (at.foot || at.y)(p.x, p.z) - .01; M.at(p.x, y, p.z, p.yaw); const yard=FURN && yardSite(p,(g.city.settings.wear??35)/100);
      if(yard) fringe(M,p,yard);
      if (!p.off) { PROPS[p.kind](M, p.h, p.extra); continue; }
      const c = pieces(p), put = (v, idx, bx, bz) => { const o = M.V.length / STRIDE, C = Math.cos(p.yaw), S = Math.sin(p.yaw); for (let i = 0; i < v.length; i += STRIDE) { const q = M.point([v[i] + bx, v[i + 1], v[i + 2] + bz]); M.V.push(q[0], q[1], q[2], v[i + 3] * C - v[i + 5] * S, v[i + 4], v[i + 3] * S + v[i + 5] * C, ...v.slice(i + 6, i + STRIDE)); } for (const e of idx) M.I.push(o + e); };
      c.list.forEach((q, i) => { if (q && !p.off.has(i)) put(q.verts, q.indices, q.x, q.z); }); put(c.rest.v, c.rest.i, 0, 0); if (p.kind === 'hydrant') M.turned(0, 0, [[.17, 0], [.17, .05], [.08, .055], [.07, .11]], 10, [.3, .16, .1], K.steel); // the flange and the broken pipe
    }
    return M.mesh();
  }
  function tall(g, i, j, at) { const P = plan(g), L = P && P.byTall.get(i + '/' + j); if (!L) return null; const M = maker().on(at.foot || at.y); for (const p of L) { M.at(p.x, (at.foot || at.y)(p.x, p.z) - .01, p.z, p.yaw); PROPS[p.kind](M, p.h, p.extra); } return M.mesh(); }
  function lines(g, i, j, at) {
    const P = plan(g), L = P && P.byLine.get(i + '/' + j); if (!L) return null; const M = maker();
    for (const row of L) { let last = null; for (const p of row) { if (at.in && !at.in(p.x, p.z)) { last = null; continue; } const y = at.y(p.x, p.z); M.at(p.x, y, p.z, p.yaw);
      // A pole knocked down: its stump, and the wires from the pole before it down on the ground.
      if (p.off) { M.turned(0, 0, [[.16, -.4], [.15, .5], [.05, .72]], 7, [.42, .31, .21], K.wood); if (last && !last.fell) fallen(last, p); last = { p, fell: true }; continue; }
      poleShape(M, p);
      const tops = [-1, 0, 1].map((z) => M.point([0, z ? POLE - .46 : POLE + .16, z])), low = [M.point([0, 7.3, .14]), M.point([0, 6.7, .14])], now = { p, tops, low }; if (last && last.fell) fallen(now, last.p); else if (last && Math.hypot(p.x - last.p.x, p.z - last.p.z) < 60) { tops.forEach((t, k) => M.wire(last.tops[k], t, .55, .011, 6)); low.forEach((t, k) => M.wire(last.low[k], t, .75, k ? .022 : .028, 6)); } last = now; } }
    function fallen(a, b) { const l = Math.hypot(b.x - a.p.x, b.z - a.p.z) || 1; [...a.tops, ...a.low].forEach((t, k) => { const f = (4.5 + k * 1.3) / l, x = t[0] + (b.x - a.p.x) * f + (k - 2) * .35, z = t[2] + (b.z - a.p.z) * f, e = [x, at.y(x, z) + .05, z], x2 = x + (b.x - a.p.x) * 3.5 / l, z2 = z + (b.z - a.p.z) * 3.5 / l + (k - 2) * .4; M.wire(t, e, -.6, .013, 7); M.wire(e, [x2, at.y(x2, z2) + .05, z2], 0, .013, 3); }); }
    return M.mesh();
  }
  /** One pole with its cross-arm, insulators and transformer, in the frame of the last at(). */
  function poleShape(M, p) {
    const wood = [.36, .27, .19];
    M.turned(0, 0, [[.16, -.4], [.105, POLE]], 7, wood, K.wood); M.box(-.05, .05, POLE - .75, POLE - .62, -1.15, 1.15, wood, K.wood, undefined, true); for (const z of [-1, 0, 1]) M.turned(0, z, [[.035, z ? POLE - .62 : POLE], [.055, (z ? POLE - .62 : POLE) + .1], [.03, (z ? POLE - .62 : POLE) + .17]], 6, [.5, .52, .5], K.paint, [0, .8, 1]);
      M.bar([0, POLE - 1.45, 0], [0, POLE - .7, .8], .04, GALV); if (p.can) { M.turned(.02, .36, [[.21, POLE - 2.4], [.23, POLE - 2.35], [.23, POLE - 1.55], [.19, POLE - 1.48]], 12, [.5, .52, .52], K.paint, [0, .4, 1]); M.turned(.02, .36, [[.03, POLE - 1.48], [.045, POLE - 1.38], [.03, POLE - 1.28]], 6, [.35, .2, .14], K.paint); }
  }
  function fence(M, w, d, y = 0, h = 2.3, gate = 4) { const X = w / 2, Z = d / 2; for (const [a, b] of [[[-X, -Z], [X, -Z]], [[X, -Z], [X, Z]], [[X, Z], [gate / 2, Z]], [[-gate / 2, Z], [-X, Z]], [[-X, Z], [-X, -Z]]]) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / 3)); M.face([[a[0], y + .05, a[1]], [b[0], y + .05, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]]], GALV, K.mesh); M.bar([a[0], y + h, a[1]], [b[0], y + h, b[1]], .05, GALV); for (let i = 0; i <= m; i++) { const u = i / m, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u; M.bar([x, y - .3, z], [x, y + h + .02, z], .07, GALV); } } M.sign('volts', X * .6, y + 1.5, Z + .06, .55, .62); }
  /** A levelled pad, its top at y = 0, with banks down to the ground under it. */
  function pad(M, s, col, skin) { const X = s.w / 2 + 2, Z = s.d / 2 + 2, deep = s.y - s.low + 1.2, b = deep * 1.6; M.box(-X, X, -.02, 0, -Z, Z, col, skin); const T = [[-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z]], U = [[-X - b, -deep, -Z - b], [X + b, -deep, -Z - b], [X + b, -deep, Z + b], [-X - b, -deep, Z + b]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.face([U[i], U[j], T[j], T[i]], [.33, .34, .2], K.gravel, undefined, [0, 1, 0]); } }
  const strobe = (M, x, y, z, k = 0) => M.turned(x, z, [[.12, y], [.2, y + .2], [.1, y + .42]], 8, [1, .1, .07], K.lamp, [2.4, .55, k]);
  function stack(M, x, z, h, r, band) { const c = [.66, .63, .58], w = [.88, .87, .83], red = [.62, .14, .1], R = (y) => r * (1 - .42 * y / h), ys = [0, h * .6, h * .7, h * .8, h * .9, h]; M.turned(x, z, ys.map((y) => [R(y), y]), 20, band ? [c, red, w, red, w] : [c, c, c, c, [.3, .29, .28]], band ? K.concrete : K.brick, [0, 0, 1], false); M.turned(x, z, [[R(h) + .12, h - .5], [R(h) + .12, h]], 20, [.2, .2, .2], K.steel, undefined, false); M.turned(x, z, [[R(h) * .8, h - .3], [R(h) * .8, h - .29]], 16, [.03, .03, .03], K.paint); for (const y of [h * .5, h - 1]) { M.turned(x, z, [[R(y) + .9, y], [R(y) + .9, y + .08]], 16, GALV, K.steel); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, q = R(y) + .88; M.bar([x + Math.cos(a) * q, y, z + Math.sin(a) * q], [x + Math.cos(a) * q, y + 1.1, z + Math.sin(a) * q], .05, GALV); } } strobe(M, x + R(h) + .1, h, z, x); strobe(M, x - R(h) - .1, h, z, x); }
  function gantry(M, x, w, h, bays) { for (const z of [-w / 2, w / 2]) { for (const e of [-.35, .35]) M.bar([x + e, 0, z], [x + e * .4, h, z], .12, GALV); for (let y = .8; y < h - 1; y += 1.3) M.bar([x - .32, y, z], [x + .3, y + 1.2, z], .06, GALV); } for (const e of [-.22, .22]) M.bar([x + e, h, -w / 2], [x + e, h, w / 2], .12, GALV); for (let i = 0; i < 10; i++) M.bar([x - .22, h, -w / 2 + i * w / 10], [x + .22, h, -w / 2 + (i + 1) * w / 10], .06, GALV); for (let b = 0; b < bays; b++) for (let p = -1; p <= 1; p++) { const z = -w / 2 + (b + .5) * w / bays + p * w / bays / 3.6; M.turned(x, z, [[.05, h - 1.3], [.13, h - 1.2], [.05, h - 1], [.13, h - .85], [.05, h - .6], [.13, h - .45], [.05, h - .1]], 7, [.42, .25, .18], K.paint, [0, .8, 1]); } }
  function transformer(M, x, z) { const c = [.42, .47, .45]; M.box(x - 2.6, x + 2.6, 0, .3, z - 1.9, z + 1.9, CONC, K.concrete); M.box(x - 2, x + 2, .3, 3, z - 1.1, z + 1.1, c, K.paint, [0, .3, 1]); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) M.box(x - 1.8 + i * .42, x - 1.72 + i * .42, .6, 2.7, z + s * 1.1, z + s * 1.75, c.map((v) => v * .9), K.paint, [0, .3, 1]); M.turned(x, z, [[.0, 0], [0, 0]], 3, c, K.paint, undefined, false); M.bar([x - 1.7, 3.75, z + .6], [x + 1.4, 3.75, z + .6], .7, c, K.paint, [0, .3, 1]); for (const p of [-1.2, 0, 1.2]) M.turned(x + p, z - .4, [[.16, 3], [.09, 3.2], [.17, 3.35], [.09, 3.5], [.16, 3.7], [.08, 3.9], [.13, 4.1], [.03, 4.5]], 9, [.45, .27, .2], K.paint, [0, .8, 1]); }
  const WORKS = {
    substation(M, s) { const k = s.k; pad(M, s, [.42, .41, .385], K.gravel); fence(M, s.w, s.d); const w = s.d * .72; gantry(M, -s.w * .34, w, 9, 2); gantry(M, s.w * .02, w, 9, 2); for (const z of [-w * .26, w * .26]) { transformer(M, -s.w * .16, z); for (let p = -1; p <= 1; p++) { const zz = z + p * w / 7.2; M.turned(s.w * .1, zz, [[.12, 0], [.12, 2.2]], 7, GALV, K.steel); M.turned(s.w * .1, zz, [[.13, 2.2], [.07, 2.4], [.14, 2.6], [.07, 2.8], [.14, 3], [.05, 3.3]], 8, [.45, .27, .2], K.paint, [0, .8, 1]); const a = M.point([-s.w * .34, 7.7, zz]), b = M.point([s.w * .02, 7.7, zz]), c = M.point([s.w * .1, 3.35, zz]); M.wire(a, b, .5, .025, 6); M.wire(b, c, .2, .025, 4); M.bar([s.w * .1, 3.35, zz], [s.w * .2, 3.35, zz], .07, GALV); } }
      M.box(s.w * .26, s.w * .26 + 9 * k, 0, 3.4, -s.d * .3, -s.d * .3 + 14 * k, [.62, .42, .34], K.brick); M.box(s.w * .26 - .25, s.w * .26 + 9 * k + .25, 3.4, 3.75, -s.d * .3 - .25, -s.d * .3 + 14 * k + .25, [.42, .42, .41], K.concrete); M.box(s.w * .26 - .04, s.w * .26, 0, 2.2, -s.d * .1, -s.d * .1 + 1.1, [.22, .3, .28], K.paint); M.sign('volts', 0, 1.6, 0, .01, .01); },
    plant(M, s) { const k = s.k, W = (x) => x * k; pad(M, s, [.38, .37, .345], K.gravel); fence(M, s.w, s.d, 0, 2.4, 8);
      // Turbine hall and boiler house, the stacks behind them, a cooling tower, tanks and a coal heap on its belt.
      const hall = [W(-34), W(18), 0, 15 * k, W(-6), W(18)]; M.box(...hall, [.56, .36, .29], K.brick); M.box(hall[0] - .5, hall[1] + .5, hall[3], hall[3] + 1, hall[4] - .5, hall[5] + .5, [.5, .5, .48], K.concrete); for (let i = 0; i < 9; i++) { const x = hall[0] + (i + .5) * (hall[1] - hall[0]) / 9; M.box(x - 1.5 * k, x + 1.5 * k, 3 * k, 12.4 * k, hall[5], hall[5] + .12, [.35, .42, .44], K.glass, [.5, 1, 1]); for (let y = 4.6; y < 12; y += 1.6) M.box(x - 1.5 * k, x + 1.5 * k, y * k, y * k + .1, hall[5] + .12, hall[5] + .2, IRON, K.paint); M.box(x + 1.5 * k + .6, x + 1.5 * k + 1.7, 0, 15 * k, hall[5], hall[5] + .35, [.52, .33, .27], K.brick); }
      M.box(W(-26), W(14), 0, 27 * k, W(-26), W(-6), [.5, .54, .55], K.corrugated, [0, 0, .5]); M.box(W(-27), W(15), 27 * k, 28 * k, W(-27), W(-5), [.3, .32, .33], K.paint); M.box(W(-18), W(6), 28 * k, 33 * k, W(-22), W(-10), [.44, .48, .5], K.corrugated, [0, 0, .5]); for (const x of [-22, -10, 2]) { M.bar([W(x), 24 * k, W(-26)], [W(x), 20 * k, W(-35)], 3 * k, [.45, .46, .46], K.corrugated, [0, 0, 1]); }
      stack(M, W(-20), W(-37), 78 * k, 3.6 * k, true); stack(M, W(2), W(-37), 78 * k, 3.6 * k, true); if (k > .7) stack(M, W(-42), W(10), 34, 1.7, false);
      { const h = 46 * k, r = 17 * k, R = []; for (let i = 0; i <= 12; i++) { const y = i / 12; R.push([r * Math.sqrt(1 + Math.pow((y - .72) / .62, 2)) * .82, 3 + y * h]); } M.turned(W(44), W(-18), R, 32, [.66, .65, .62], K.concrete, undefined, false); M.turned(W(44), W(-18), [[R[12][0] - .4, 3 + h], [R[9][0] - .4, 3 + h * .75]], 32, [.34, .33, .32], K.concrete, undefined, false); M.turned(W(44), W(-18), [[R[9][0] - 1, 3 + h * .76], [.01, 3 + h * .77]], 24, [.5, .52, .54], K.paint); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = a + TAU / 48; M.bar([W(44) + Math.cos(a) * R[0][0] * 1.03, 0, W(-18) + Math.sin(a) * R[0][0] * 1.03], [W(44) + Math.cos(b) * R[0][0], 3.1, W(-18) + Math.sin(b) * R[0][0]], .5, CONC, K.concrete); } M.turned(W(44), W(-18), [[R[0][0] * 1.1, 0], [R[0][0] * 1.1, .8]], 32, CONC, K.concrete); }
      for (const [x, z] of [[34, 28], [50, 28]]) { M.turned(W(x), W(z), [[6.4 * k, 0], [6.4 * k, 9 * k], [.3, 10.4 * k]], 24, [.78, .77, .72], K.paint, [0, .3, 1]); for (let i = 0; i < 14; i++) { const a = i * .23, b = a + .23, y = i * .64 * k; M.bar([W(x) + Math.cos(a) * 6.7 * k, y, W(z) + Math.sin(a) * 6.7 * k], [W(x) + Math.cos(b) * 6.7 * k, y + .64 * k, W(z) + Math.sin(b) * 6.7 * k], .3, GALV); } }
      M.turned(W(-48), W(-18), [[14 * k, 0], [6 * k, 5 * k], [.5, 8 * k]], 18, [.07, .07, .075], K.gravel); M.bar([W(-48), 8.8 * k, W(-18)], [W(-26), 22 * k, W(-16)], 2.2 * k, [.5, .48, .42], K.corrugated, [0, 0, 1]); for (const u of [.35, .7]) { const x = W(-48 + 22 * u), y = (8.8 + 13.2 * u) * k, z = W(-18 + 2 * u); for (const e of [-1, 1]) M.bar([x, 0, z + e * 1.8], [x, y, z + e * .6], .3, GALV); }
      M.box(W(-52), W(-38), 0, 6.5, W(24), W(36), [.62, .42, .34], K.brick); M.box(W(-52) - .3, W(-38) + .3, 6.5, 7, W(24) - .3, W(36) + .3, CONC, K.concrete); for (const x of [-49, -45, -41]) M.box(W(x) - .7, W(x) + .7, 1.2, 2.8, W(36), W(36) + .06, [.2, .25, .28], K.glass, [.8, 1, 1]); gantry(M, W(0), 24 * k, 12, 2); transformer(M, W(-8), W(29)); transformer(M, W(8), W(29)); },
    lagoons(M, s) { const k = s.k; pad(M, s, [.42, .42, .27], K.gravel); fence(M, s.w, s.d); const X = s.w / 2 - 8, Z = s.d / 2 - 8, pond = (x0, x1, z0, z1, col, air) => { const h = 1.9, b = 3.2; // a berm round each, and the water low inside it
        const A = [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], T = [[x0 + b, h, z0 + b], [x1 - b, h, z0 + b], [x1 - b, h, z1 - b], [x0 + b, h, z1 - b]], U = [[x0 + b + 2, h, z0 + b + 2], [x1 - b - 2, h, z0 + b + 2], [x1 - b - 2, h, z1 - b - 2], [x0 + b + 2, h, z1 - b - 2]], D = [[x0 + b + 4.6, h - 1.3, z0 + b + 4.6], [x1 - b - 4.6, h - 1.3, z0 + b + 4.6], [x1 - b - 4.6, h - 1.3, z1 - b - 4.6], [x0 + b + 4.6, h - 1.3, z1 - b - 4.6]];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.face([A[i], A[j], T[j], T[i]], [.35, .4, .2], K.gravel, undefined, [0, 1, 0]); M.face([T[i], T[j], U[j], U[i]], [.5, .47, .4], K.gravel, undefined, [0, 1, 0]); M.face([U[i], U[j], D[j], D[i]], [.12, .125, .13], K.paint, [0, .4, 1], [0, 1, 0]); } M.face(D, col, K.water, [air ? 3 : 0, 0, 1], [0, 1, 0]);
        if (air) for (let i = 0; i < air; i++) { const x = x0 + (x1 - x0) * (i + .5) / air, z = (z0 + z1) / 2; M.turned(x, z, [[1.3, h - 1.35], [1.3, h - 1.05], [.5, h - .95], [.45, h - .3], [.2, h - .15]], 12, [.75, .62, .15], K.paint, [0, .4, 1]); for (let q = 0; q < 7; q++) { const a = q / 7 * TAU; M.turned(x + Math.cos(a) * 1.9, z + Math.sin(a) * 1.9, [[.6, h - 1.31], [.35, h - 1.1], [.05, h - 1.02]], 7, [.75, .78, .72], K.paint); } M.wire(M.point([x, h - .2, z]), M.point([x, h + .1, z1 - b - 1]), .2, .02, 4); } };
      pond(-X, -X * .02, -Z, Z * .02, [.16, .15, .07], 3); pond(X * .02, X, -Z, Z * .02, [.12, .16, .08], 2); pond(-X, X * .45, Z * .06, Z, [.1, .19, .13], 0);
      M.box(X * .6, X * .6 + 8 * k, 0, 3.2, Z * .3, Z * .3 + 6 * k, [.66, .64, .58], K.concrete); M.box(X * .6 - .3, X * .6 + 8 * k + .3, 3.2, 3.45, Z * .3 - .3, Z * .3 + 6 * k + .3, [.3, .38, .34], K.corrugated); M.turned(X * .9, Z * .75, [[3.6 * k, 0], [3.6 * k, 2.6], [3.5 * k, 2.6], [3.5 * k, 2]], 20, CONC, K.concrete, undefined, false); M.turned(X * .9, Z * .75, [[3.5 * k, 2], [.01, 2]], 20, [.15, .14, .08], K.water); M.bar([X * .9 - 3.7 * k, 2.9, Z * .75], [X * .9 + 3.7 * k, 2.9, Z * .75], .5, GALV); },
  };
  function site(g, k, at) { const s = plan(g).sites[k], M = maker(); M.at(s.x, s.y, s.z, s.yaw); (WORKS[s.kind] || PL.WORKS[s.kind])(M, s); return M.mesh(); }
  const TOWER = 31;
  /** Every lattice tower and the conductors slung between them. */
  function grid(g, at) {
    const P = plan(g), M = maker(); if (!P) return null; const ARMS = [[19, 5.6], [23.2, 6.6], [27.4, 4.8]];
    for (const T of P.towers) { let last = null;
      T.row.forEach((q, i) => { const y = at.y(q.x, q.z); M.at(q.x, y, q.z, q.yaw); const c = [.55, .57, .58], half = (h) => h < 17 ? 3.1 - 2.1 * h / 17 : 1 - .55 * (h - 17) / (TOWER - 17), lv = [0, 4.6, 8.8, 12.6, 16, 19, 23.2, 27.4, TOWER];
        for (let k = 1; k < lv.length; k++) { const a = half(lv[k - 1]), b = half(lv[k]), A = [[-a, -a], [a, -a], [a, a], [-a, a]], B = [[-b, -b], [b, -b], [b, b], [-b, b]]; for (let e = 0; e < 4; e++) { const f = (e + 1) % 4, p = (Q, y_) => [Q[0], y_, Q[1]]; M.bar(p(A[e], lv[k - 1] - (k === 1 ? .8 : 0)), p(B[e], lv[k]), .19, c); M.bar(p(A[e], lv[k - 1]), p(B[f], lv[k]), .09, c); M.bar(p(A[f], lv[k - 1]), p(B[e], lv[k]), .09, c); M.bar(p(B[e], lv[k]), p(B[f], lv[k]), .09, c); } }
        const ends = []; for (const [h, w] of ARMS) for (const s of [-1, 1]) { const b = half(h); for (const e of [-b, b]) { M.bar([e, h, s * b], [0, h + .25, s * w], .11, c); M.bar([e, h + 1.7, s * b * .9], [0, h + .25, s * w], .09, c); } M.turned(0, s * w, [[.05, h - 2.1], [.15, h - 1.9], [.06, h - 1.6], [.15, h - 1.3], [.06, h - 1], [.15, h - .7], [.05, h - .4], [.05, h + .2]], 7, [.35, .42, .42], K.paint, [0, .9, 1]); ends.push(M.point([0, h - 2.1, s * w])); }
        ends.push(M.point([0, TOWER, 0])); strobe(M, 0, TOWER, 0, i); if (last) ends.forEach((e, k) => { const L = Math.hypot(e[0] - last[k][0], e[2] - last[k][2]); if (L < 380) M.wire(last[k], e, k === 6 ? L * .018 : L * .035, k === 6 ? .02 : .032, 12); }); last = ends; });
      // Down to the works' gantries at the ends.
      const drop = (k, q) => { const s = P.sites[k]; if (!s || !q) return; M.at(s.x, s.y, s.z, s.yaw); const h = s.kind === 'plant' ? 12 : 9, x = s.kind === 'plant' ? 0 : -s.w * .34, w = s.kind === 'plant' ? 24 * s.k : s.d * .72, y = at.y(q.x, q.z), ends = [-.3, 0, .3].map((u) => M.point([x, h, u * w])); M.at(q.x, y, q.z, q.yaw); [0, 2, 4].forEach((a, i) => M.wire(M.point([0, ARMS[i][0] - 2.1, -ARMS[i][1]]), ends[i], 1.5, .03, 8)); };
      drop(T.from, T.row[0]); drop(T.to, T.row[T.row.length - 1]); }
    return M.V.length ? M.mesh() : null;
  }
  return { plots, yardMask, PATCH, SPAN, plan, chunk, tall, lines, site, grid, maker, shape: (M, kind, h, extra) => PROPS[kind](M, h, extra), near, remove, pieces, bodies, WORN, PROPS: Object.keys(PROPS), STRIDE, CHUNK, LINES };
});
