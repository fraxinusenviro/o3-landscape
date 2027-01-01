/* PIGEON CITY — WHO MENDS WHAT YOU DRIVE (4.10). A vehicle that has been run into things keeps its dents, pulls to one side, steams and goes slower
 * (cardamage.js). Two sorts of people put that right:
 *   the GARAGE     a workshop on a street of works, warehouses or shops: blocks, a roller door, a lift, a sign. Licensed. It makes the vehicle as new,
 *                  and is paid in MAYHEM: the more of a wreck it is, the more; and it does not open for one the wardens are after.
 *   the BACKYARD   a tin roof behind somebody's house, a car on blocks beside it, a board that says FIX CARS. Paid in INTEL: what you have heard, and
 *                  from whom. It asks nothing, hunted or not, and costs less. What it does is enough to get you home: it goes again, and looks it.
 * What is paid is a balance (score.js spend): what was earned less what was spent. The points themselves, and the rank they bring, are never taken.
 *   PigeonMechanics.lay(g, { seed, W, G, taken }) → [{ id, kind: 'garage' | 'yard', x, z, r, yaw, name, who }], on ground nothing else has taken
 *   PigeonMechanics.settle(g, L, WK) their walls, and no furniture or trees on them · build(m, at) → the mesh of one
 *   PigeonMechanics.price(D, kind) · words(D) → what is wrong with it, in words · tidy(saved) → damage as it was saved, or null: pure, tested
 *   PigeonMechanics.create(o) → { near(), tick(dt), nearest(kind), pack() } */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../buildings.js') : root.OzoneBuildings, node ? require('../../cardamage.js') : root.OzoneCarDamage); if (node) module.exports = api; else root.PigeonMechanics = api; })(typeof self === 'object' ? self : this, function (root, WK, BK, DMG) {
  'use strict';
  const K = BK.SKIN, TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hash = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return x - Math.floor(x); };
  const R = { garage: 9, yard: 5.6 }, MANY = { garage: 5, yard: 7 }, APART = { garage: 380, yard: 300 }, ZONES = { garage: [5, 3, 4, 2], yard: [1] };
  const NAMES = { garage: ['Baptiste & Daughter', 'Harbour Auto', 'The Straight Axle', 'Orbital Motors', 'Keel Street Garage', 'Second Gear'], yard: ['Dougie’s', 'behind Marlene’s', 'the Cousins', 'Ask for Tiny', 'Uncle Reg’s', 'Lorne’s, mostly', 'the Lean-to', 'Big Ange’s'] };

  /* ------------------------------------------------------------------------------------------------ where they are */
  /** As many as there is room for, in the districts that have them: the streets are gone along in an order of the city's own, each place well away from the last. */
  function lay(g, { seed = 1, W, G, taken = [] }) {
    const C = g.city, out = [], all = taken.slice(); if (!C || !C.zones) return out; const zone = (x, z) => C.zones[Math.floor(z / C.gc + C.G / 2) * C.G + Math.floor(x / C.gc + C.G / 2)] || 0, pts = [];
    for (const r of g.roads) { if (!r.city || r.bridge || r.line.length < 2) continue; for (let i = 1; i < r.line.length; i++) { const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 30)); for (let k = 0; k < n; k++) { const t = (k + .5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; pts.push([x, z, zone(x, z), hash(x + seed, z)]); } } }
    for (const kind of ['garage', 'yard']) {
      let n = 0; for (const [rank, zn] of ZONES[kind].entries()) { let tries = 0; for (const [x, z] of pts.filter((p) => p[2] === zn).sort((a, b) => a[3] - b[3])) {
        if (n >= (rank > 1 ? Math.min(3, MANY[kind]) : MANY[kind]) || tries > 160) break; if (out.some((q) => q.kind === kind && Math.hypot(q.x - x, q.z - z) < APART[kind])) continue; tries++;
        const c = W.clearing(G, all, x, z, R[kind], 34, hash(x, z) * TAU); if (!c || c.high - c.low > (kind === 'garage' ? .9 : 1.1)) continue; const q = G.street(c.x, c.z); if (!q || q.gap > 26) continue; if (out.some((p) => p.kind === kind && Math.hypot(p.x - c.x, p.z - c.z) < APART[kind])) continue;
        const m = { id: kind + n, kind, x: c.x, z: c.z, r: R[kind], yaw: c.yaw, name: NAMES[kind][(n + (seed | 0)) % NAMES[kind].length], h: hash(c.x, c.z), gap: q.gap }; out.push(m); all.push(m); n++;
      } }
    }
    return out;
  }
  /** Their own axes in the world: x to the side, z to the street. */
  const frame = (m) => m.yaw + Math.PI, put = (m, x, z) => { const a = frame(m), c = Math.cos(a), s = Math.sin(a); return [m.x + x * c - z * s, m.z + x * s + z * c]; };
  const SOLID = { garage: [[-2.9, -1.6, 5.6, 6.6], [6.35, -1.6, .3, 6.6], [3.1, -4.75, 6.7, .3]], yard: [[-3.1, -1.2, 1.9, 4.2], [.95, -3.75, 4.6, .3]] };
  const solid = (m) => SOLID[m.kind].map(([x, z, w, d]) => [...put(m, x, z), w, d, frame(m)]);
  function settle(g, L, WKS = WK) {
    const P = WKS && WKS.plan(g); if (!P || !L.length) return; const on = (q) => L.some((m) => Math.hypot(m.x - q.x, m.z - q.z) < m.r + 1);
    for (const m of L) P.camps.push({ x: m.x, z: m.z, r: m.r + 2, floor: m.r, wild: true });
    for (const A of [P.props, P.base && P.base.props]) if (A) for (let i = A.length; i--;) if (on(A[i])) { if (A[i].block) A[i].block.off = true; A.splice(i, 1); }
    for (const m of L) { for (const [x, z, w, d, yaw] of solid(m)) { const c = Math.cos(yaw), s = Math.sin(yaw), b = { rings: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, v]) => [x + u * w / 2 * c - v * d / 2 * s, z + u * w / 2 * s + v * d / 2 * c])], works: 'shrine', x, z, w, depth: d, height: m.kind === 'garage' ? 4.6 : 2.6 }; P.blocks.push(b); if (P.base && P.base.blocks) P.base.blocks.push(b); }
      const [x, z] = m.kind === 'garage' ? put(m, .6, 2.6) : put(m, 1.9, 1.9), [tx, tz] = put(m, 0, 9); (P.residents || (P.residents = [])).push({ x, z, h: Math.atan2(tz - z, tx - x), pose: 'gab', as: m.kind === 'garage' ? 17 : undefined, u: m.h, variant: Math.floor(m.h * 64) }); }
    if (P.reindex) P.reindex();
  }

  /* ------------------------------------------------------------------------------------------------ what they look like */
  // Letters as a sign painter's strokes, on a grid four wide and six high.
  const ABC = { A: '0026 2640 1333', B: '0006 0636 3645 4534 3303 3342 4241 4130 3000', C: '4536 3616 1605 0501 0110 1030 3041', D: '0006 0626 2644 4442 4220 2000', E: '4606 0600 0333 0040', F: '0006 0646 0333', G: '4536 3616 1605 0501 0110 1030 3041 4143 4323', H: '0006 4046 0343', I: '2026', K: '0006 0246 1340', L: '0600 0040', M: '0006 0623 2346 4640', N: '0006 0640 4046', O: '1030 3041 4145 4536 3616 1605 0501 0110', R: '0006 0636 3645 4534 3403 2340', S: '4536 3616 1605 0504 0442 4241 4130 3010 1001', T: '0646 2620', U: '0601 0110 1030 3041 4146', X: '0046 0640', Y: '0623 4623 2320' };
  function word(M, text, x, y, z, h, col, tilt = 0) {
    const u = h / 6, w = u * 4, gap = u * 1.7; let at = x - (text.length * (w + gap) - gap) / 2; for (const ch of text) { for (const s of (ABC[ch] || '').split(' ')) if (s.length === 4) { const q = [0, 2].map((i) => [at + +s[i] * u, y + +s[i + 1] * u + (at + +s[i] * u - x) * tilt, z]); M.bar(q[0], q[1], h * .15, col, K.paint, [0, .6, 1]); } at += w + gap; }
  }
  const STEEL = [.62, .64, .66], DARK = [.07, .07, .075], TYRE = [.045, .045, .048], tone = (c, k) => c.map((v) => v * k);
  /** A floor laid on the ground as it goes: nx by nz pieces. */
  function floor(M, x0, x1, z0, z1, up, col, skin) { const nx = Math.max(1, Math.round((x1 - x0) / 1.3)), nz = Math.max(1, Math.round((z1 - z0) / 1.3)), X = (i) => x0 + (x1 - x0) * i / nx, Z = (j) => z0 + (z1 - z0) * j / nz, p = (x, z) => [x, M.drop(x, z) + up, z]; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) M.face([p(X(i), Z(j)), p(X(i + 1), Z(j)), p(X(i + 1), Z(j + 1)), p(X(i), Z(j + 1))], col, skin, undefined, [0, 1, 0]);
    for (let i = 0; i < nx; i++) for (const z of [z0, z1]) { const a = p(X(i), z), b = p(X(i + 1), z); M.face([a, b, [b[0], b[1] - .4, z], [a[0], a[1] - .4, z]], tone(col, .8), skin, undefined, [0, 0, z === z0 ? -1 : 1]); } for (let j = 0; j < nz; j++) for (const x of [x0, x1]) { const a = p(x, Z(j)), b = p(x, Z(j + 1)); M.face([a, b, [x, b[1] - .4, b[2]], [x, a[1] - .4, a[2]]], tone(col, .8), skin, undefined, [x === x0 ? -1 : 1, 0, 0]); } }
  const tyres = (M, x, z, n) => { const g = M.drop(x, z); for (let i = 0; i < n; i++) M.turned(x + .03 * Math.sin(i * 2.3), z + .03 * Math.cos(i * 1.7), [[.2, g + i * .21 + .19], [.24, g + i * .21 + .02], [.33, g + i * .21 + .03], [.345, g + i * .21 + .1], [.33, g + i * .21 + .18], [.24, g + i * .21 + .2], [.2, g + i * .21 + .06]], 14, TYRE, K.rubber, [0, .3, 1], false); };
  function chest(M, x, z, col) { const g = M.drop(x, z); M.box(x - .42, x + .42, g + .12, g + .98, z - .25, z + .25, col, K.enamel, [0, .6, 1]); for (let i = 0; i < 5; i++) { M.box(x - .38, x + .38, g + .17 + i * .16, g + .3 + i * .16, z + .25, z + .265, tone(col, 1.15), K.enamel, [0, .6, 1]); M.box(x - .2, x + .2, g + .245 + i * .16, g + .262 + i * .16, z + .265, z + .285, STEEL, K.steel); } for (const a of [-.34, .34]) for (const b of [-.18, .18]) M.box(x + a - .04, x + a + .04, g, g + .12, z + b - .04, z + b + .04, TYRE, K.rubber); M.bar([x - .3, g + 1, z - .05], [x + .05, g + 1, z + .08], .03, STEEL, K.steel); M.turned(x + .22, z, [[.05, g + .98], [.05, g + 1.17], [.02, g + 1.2], [.02, g + 1.25]], 8, [.7, .1, .08], K.enamel); }
  const MAKE = {
    garage(M, m) {
      const h = m.h, wall = [[.72, .7, .64], [.5, .58, .6], [.66, .5, .42], [.78, .74, .56]][Math.floor(h * 4) % 4], trim = [[.62, .1, .08], [.08, .24, .44], [.1, .34, .24], [.78, .46, .06]][Math.floor(h * 97) % 4], white = [.9, .89, .84]; let lo = 0, hi = 0; for (const [x, z] of [[-6, -5], [6.5, -5], [-6, 2], [6.5, 2], [0, 0]]) { const d = M.drop(x, z); lo = Math.min(lo, d); hi = Math.max(hi, d); } const T = hi + 4.5, B = lo - .4;
      floor(M, -6.6, 7.4, 1.72, 8.4, .035, [.3, .3, .3], K.asphalt); floor(M, -.1, 6.2, -4.6, 1.72, .05, [.52, .52, .5], K.concrete);
      const W = (x0, x1, z0, z1, y0 = B, y1 = T, c = wall, skin = K.concrete) => M.box(x0, x1, y0, y1, z0, z1, c, skin);
      W(-5.7, -.1, -4.9, 1.7); W(6.2, 6.5, -4.9, 1.7); W(-.1, 6.2, -4.9, -4.6); W(-.1, 6.2, 1.4, 1.7, hi + 3.35); W(-.1, .25, 1.4, 1.7); W(5.85, 6.2, 1.4, 1.7);
      // The roof: a sheet on a fall to the back, its edge, a parapet before it that carries the name, and what stands on it.
      M.face([[-5.9, T + .5, 1.5], [6.7, T + .5, 1.5], [6.7, T + .06, -5.1], [-5.9, T + .06, -5.1]], [.5, .52, .53], K.corrugated, [0, .3, 1.4], [0, 1, 0]); M.face([[-.1, T + .46, 1.45], [6.2, T + .46, 1.45], [6.2, T + .03, -4.9], [-.1, T + .03, -4.9]], [.3, .31, .32], K.corrugated, [0, .2, 1], [0, -1, 0]);
      for (const x of [-5.7, 6.5]) M.face([[x, T, 1.6], [x, T + .49, 1.5], [x, T + .07, -4.9], [x, T, -4.9]], wall, K.concrete, undefined, [x, 0, 0]);
      M.box(-5.9, 6.7, T - .1, T + 1.05, 1.5, 1.84, trim, K.enamel, [0, .5, 1], true); M.box(-5.98, 6.78, T + 1.05, T + 1.13, 1.44, 1.92, white, K.paint, [0, .4, 1]); word(M, 'MECHANIC', .4, T + .2, 1.87, .62, white);
      M.box(-5.9, 6.7, T - .02, T + .1, -5.25, -5.1, STEEL, K.steel); for (const x of [-5.5, 6.3]) M.bar([x, T, -5.18], [x, M.drop(x, -5.18), -5.18], .09, STEEL, K.steel); M.turned(-3.6, -2.6, [[.2, T + .1], [.2, T + .8], [.34, T + .84], [.3, T + 1], [.05, T + 1.14]], 12, STEEL, K.steel); M.box(3, 4.3, T + .2, T + 1, -3.8, -2.9, [.66, .67, .66], K.steel);
      // The closed bay: a roller door in its frame, and the office beside it, with its door, its window and its light.
      const d0 = -3.5; for (let i = 0; i < 9; i++) M.box(d0, -.5, hi + .05 + i * .35, hi + .375 + i * .35, 1.7, 1.75, tone(trim, i % 2 ? 1.05 : .96), K.corrugated, [0, .4, 1]); M.box(d0 - .12, d0, hi, hi + 3.3, 1.7, 1.8, white, K.paint); M.box(-.5, -.38, hi, hi + 3.3, 1.7, 1.8, white, K.paint); M.box(d0 - .12, -.38, hi + 3.2, hi + 3.32, 1.7, 1.82, white, K.paint);
      M.box(-5.35, -4.55, hi + .02, hi + 2.1, 1.7, 1.76, tone(trim, .8), K.enamel, [0, .6, 1]); M.box(-5.25, -4.65, hi + 1.15, hi + 1.95, 1.76, 1.775, [.1, .15, .17], K.glass); M.box(-4.72, -4.64, hi + .98, hi + 1.06, 1.76, 1.83, STEEL, K.steel); M.box(-5.45, -3.72, hi + 2.3, hi + 2.38, 1.7, 2.5, tone(trim, .9), K.corrugated, [0, .3, 1], true); M.box(-5.7, -4.3, M.drop(-5, 2.1) - .1, hi + .06, 1.7, 2.4, [.5, .5, .48], K.concrete);
      for (const x of [-4.1, 3.05]) M.box(x - .18, x + .18, hi + 3.55, hi + 3.68, 1.84, 2.1, [1, .93, .76], K.lamp, [1.6, 0, 0]);
      // The open bay: the door rolled up over it, a two-post lift with somebody's car on it, a bench, tyres along the wall.
      M.box(.25, 5.85, hi + 2.98, hi + 3.4, .96, 1.38, tone(trim, .9), K.corrugated, [0, .3, 1], true);
      const L = hi + 1.5; for (const x of [1.55, 4.75]) { M.box(x - .14, x + .14, hi + .05, hi + 3.2, -2.45, -2.1, [.12, .3, .55], K.enamel, [0, .6, 1]); M.box(x - .3, x + .3, hi + .05, hi + .09, -2.65, -1.9, DARK, K.steel); const s = x < 3 ? 1 : -1; for (const z of [-3.3, -1.2]) M.bar([x, L - .1, -2.28], [x + s * .75, L - .1, z], .09, [.12, .3, .55], K.steel); } M.bar([1.55, hi + 3.2, -2.28], [4.75, hi + 3.2, -2.28], .12, [.12, .3, .55], K.steel);
      { const c = [[.5, .12, .1], [.16, .3, .42], [.66, .64, .58]][Math.floor(h * 31) % 3], y = L, X = 3.15; M.box(X - .82, X + .82, y, y + .5, -4.35, -.25, c, K.enamel, [0, .7, 1], true); M.face([[X - .74, y + .5, -3.9], [X - .74, y + .5, -1.5], [X - .6, y + .98, -2], [X - .6, y + .98, -3.5]], [.09, .13, .15], K.glass, undefined, [-1, .2, 0]); M.face([[X + .74, y + .5, -3.9], [X + .74, y + .5, -1.5], [X + .6, y + .98, -2], [X + .6, y + .98, -3.5]], [.09, .13, .15], K.glass, undefined, [1, .2, 0]); M.face([[X - .74, y + .5, -1.5], [X + .74, y + .5, -1.5], [X + .6, y + .98, -2], [X - .6, y + .98, -2]], [.09, .13, .15], K.glass, undefined, [0, .4, 1]); M.face([[X - .6, y + .98, -3.5], [X + .6, y + .98, -3.5], [X + .6, y + .98, -2], [X - .6, y + .98, -2]], c, K.enamel, [0, .7, 1], [0, 1, 0]);
        for (const s of [-1, 1]) { M.box(X + s * .55 - .14, X + s * .55 + .14, y + .16, y + .28, -.25, -.235, [.95, .92, .8], K.glass); for (const z of [-3.55, -1.05]) { const P = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; P.push([X + s * .84, y - .08 + .31 * Math.cos(a), z + .31 * Math.sin(a)]); } M.face(P, TYRE, K.rubber, undefined, [s, 0, 0]); M.face(P.map((p) => [p[0] + s * .01, y - .08 + (p[1] - y + .08) * .55, z + (p[2] - z) * .55]), STEEL, K.steel, [0, .4, 1], [s, 0, 0]); for (let i = 0; i < 12; i++) { const a = P[i], b = P[(i + 1) % 12]; M.face([a, b, [b[0] - s * .2, b[1], b[2]], [a[0] - s * .2, a[1], a[2]]], TYRE, K.rubber, undefined, [0, a[1] - y + .08, a[2] - z]); } } } }
      M.box(.3, 5.7, hi + .86, hi + .93, -4.6, -4.05, [.5, .38, .24], K.wood, undefined, true); for (const x of [.4, 2.9, 5.5]) M.box(x, x + .08, hi + .05, hi + .86, -4.5, -4.42, STEEL, K.steel); M.box(.5, 2.6, hi + 1.5, hi + 2.5, -4.6, -4.56, [.36, .3, .22], K.wood); for (let i = 0; i < 7; i++) M.bar([.7 + i * .27, hi + 1.7 + .1 * (i % 2), -4.54], [.7 + i * .27, hi + 2.3, -4.54], .035, STEEL, K.steel); chest(M, 5.5, -3.2, [.66, .08, .06]);
      tyres(M, -6.1, 2.5, 5); tyres(M, -5.35, 3.1, 3); for (const [x, z, c] of [[6.9, 2.5, [.1, .25, .45]], [6.95, 3.25, [.55, .14, .09]]]) { const g = M.drop(x, z); M.turned(x, z, [[.29, g], [.29, g + .3], [.31, g + .31], [.29, g + .32], [.29, g + .58], [.31, g + .59], [.29, g + .6], [.29, g + .88]], 14, c, K.enamel, [0, .4, 1]); }
      // A board on legs by the street, for what it does.
      { const x = -5.6, z = 7.4, g = M.drop(x, z); for (const a of [-.75, .75]) M.bar([x + a, g - .2, z], [x + a, g + 2.3, z], .09, STEEL, K.steel); M.box(x - .95, x + .95, g + 1.05, g + 2.35, z - .05, z + .05, white, K.enamel, [0, .5, 1]); for (const s of [1]) { word(M, 'TIRES', x, g + 1.9, z + .07 * s, .28, trim); word(M, 'DENTS', x, g + 1.52, z + .07 * s, .28, DARK); word(M, 'GLASS', x, g + 1.14, z + .07 * s, .28, trim); } }
    },
    yard(M, m) {
      const h = m.h, g0 = M.drop(1, -1), T = g0 + 2.75, rust = [.42, .27, .18], post = [.4, .3, .2];
      floor(M, -1.3, 3.5, -3.8, 2.6, .025, [.34, .31, .27], K.gravel);
      // Four posts that were something else, a roof of odd sheets, a tarpaulin over the gap in it, and a wall of pallet boards at the back.
      for (const [x, z, y] of [[-1.3, -3.6, 2.5], [3.3, -3.6, 2.45], [-1.3, 1.6, 2.95], [3.3, 1.6, 2.9]]) { M.bar([x, M.drop(x, z) - .3, z], [x + .04, g0 + y, z], .13, post, K.wood); M.bar([x, g0 + y - .7, z], [x + (x < 0 ? .6 : -.6), g0 + y - .05, z], .07, post, K.wood); } for (const [z, y] of [[-3.6, 2.5], [1.6, 2.95]]) M.bar([-1.6, g0 + y + .02, z], [3.6, g0 + y - .03, z], .12, post, K.wood);
      for (let i = 0; i < 6; i++) { const x = -1.65 + i * .88, c = [[.5, .52, .5], rust, [.46, .48, .47], [.3, .4, .42], rust, [.55, .56, .54]][(i + Math.floor(h * 6)) % 6], a = .06 * hash(h, i), y0 = g0 + 3.06 + a, y1 = g0 + 2.58 + a, f = 2 + .3 * hash(h, i + 9), P = [[x, y0, f], [x + .93, y0 - .01, f], [x + .93, y1, -3.95], [x, y1, -3.95]]; if (i === 3) continue; M.face(P, c, K.corrugated, [0, .2, 1.3], [0, 1, 0]); M.face(P.map((p) => [p[0], p[1] - .02, p[2]]), tone(c, .5), K.corrugated, [0, .1, 1.3], [0, -1, 0]); }
      M.face([[.85, g0 + 3.14, 2.15], [2, g0 + 3.13, 2.1], [2, g0 + 2.7, -4], [.85, g0 + 2.72, -4]], [.1, .28, .55], K.canvas, undefined, [0, 1, 0]); M.face([[.85, g0 + 3.12, 2.15], [2, g0 + 3.11, 2.1], [2, g0 + 2.68, -4], [.85, g0 + 2.7, -4]], [.06, .16, .32], K.canvas, undefined, [0, -1, 0]); for (let i = 0; i < 4; i++) M.turned(-.9 + i * 1.3, -1 + 1.6 * (i % 2), [[.2, T + .16 + .09 * (i % 2)], [.3, T + .25 + .09 * (i % 2)], [.2, T + .34 + .09 * (i % 2)]], 9, TYRE, K.rubber);
      for (let i = 0; i < 9; i++) { const y = g0 + .1 + i * .26; if (hash(h, i + 20) < .15) continue; M.box(-1.32 + .05 * hash(h, i), 3.34 - .1 * hash(h, i + 3), y, y + .19, -3.72, -3.68, tone([.5, .4, .28], .75 + .4 * hash(h, i + 5)), K.wood); }
      // What hangs and stands under it: a work lamp, an engine on a hoist, the tool chest, a bench of planks on drums.
      M.bar([1, g0 + 2.8, .4], [1, g0 + 2.1, .4], .012, DARK, K.wire); M.turned(1, .4, [[.15, g0 + 1.96], [.05, g0 + 2.1]], 10, [.85, .6, .1], K.enamel); M.turned(1, .4, [[.07, g0 + 1.92], [.07, g0 + 1.99]], 8, [1, .9, .65], K.lamp, [1.8, 0, 0]);
      M.bar([2.5, g0 + 2.65, -2.4], [2.5, g0 + 1.5, -2.4], .03, STEEL, K.steel); M.box(2.22, 2.78, g0 + .9, g0 + 1.4, -2.72, -2.08, [.2, .2, .2], K.steel, [0, .2, 1], true); for (let i = 0; i < 4; i++) M.turned(2.5, -2.62 + i * .15, [[.045, g0 + 1.4], [.045, g0 + 1.5]], 6, rust, K.steel); M.box(2.3, 2.7, g0 + .78, g0 + .9, -2.6, -2.2, [.14, .14, .14], K.steel, undefined, true);
      chest(M, -.75, -3.25, [.16, .3, .2]); for (const x of [.35, 1.7]) { const g = M.drop(x, -3.3); M.turned(x, -3.3, [[.28, g], [.28, g + .84]], 12, x < 1 ? [.55, .14, .09] : [.1, .25, .45], K.enamel, [0, .2, 1]); } M.box(-.05, 2.1, g0 + .85, g0 + .92, -3.6, -3, [.5, .38, .24], K.wood, undefined, true); M.turned(.5, -3.3, [[.06, g0 + .92], [.06, g0 + 1.14], [.02, g0 + 1.2]], 8, [.1, .4, .2], K.enamel); M.turned(1.35, -3.2, [[.12, g0 + .92], [.13, g0 + 1.15]], 9, [.7, .68, .6], K.enamel, undefined, false);
      tyres(M, 3.95, -2.9, 4); tyres(M, 4, -2.1, 2); tyres(M, 2.9, 2.7, 1);
      // The board: a sheet of plywood somebody has painted by hand, not quite level.
      { const x = -1.2, z = 4.4, g = M.drop(x, z), t = .05; for (const a of [-.85, .85]) M.bar([x + a, g - .2, z], [x + a + .03, g + 1.75, z - .1], .08, post, K.wood); M.face([[x - 1.25, g + .75 - 1.25 * t, z + .03], [x + 1.25, g + .75 + 1.25 * t, z + .03], [x + 1.25, g + 1.85 + 1.25 * t, z + .03], [x - 1.25, g + 1.85 - 1.25 * t, z + .03]], [.68, .54, .35], K.wood, undefined, [0, 0, 1]); M.face([[x - 1.25, g + .75 - 1.25 * t, z], [x + 1.25, g + .75 + 1.25 * t, z], [x + 1.25, g + 1.85 + 1.25 * t, z], [x - 1.25, g + 1.85 - 1.25 * t, z]], [.5, .4, .26], K.wood, undefined, [0, 0, -1]); word(M, 'FIX', x, g + 1.36, z + .05, .38, [.62, .07, .05], t); word(M, 'CARS', x, g + .86, z + .05, .38, [.62, .07, .05], t); }
    },
  };
  function build(m, at) {
    const M = WK.maker().on(at.y), y = at.y(m.x, m.z), a = frame(m); M.at(m.x, y, m.z, a); MAKE[m.kind](M, m);
    if (m.kind === 'yard' && WK.shape && WK.PROPS.includes('projectAuto')) { const [x, z] = put(m, -3.1, -1.2); M.at(x, at.y(x, z), z, a); WK.shape(M, 'projectAuto', m.h, { age: .7 }); }
    return M.mesh();
  }

  /* ------------------------------------------------------------------------------------------------ what it costs */
  const five = (n) => Math.round(n / 5) * 5, out = (D) => ({ glass: D.glass.filter((v) => v >= 1).length, lamps: D.lamps.filter(Boolean).length, deep: D.dents.reduce((a, q) => a + q.d, 0) });
  /** What it takes to put it right: in mayhem at a garage, in intel in a backyard. A scratch is next to nothing, a wreck about what an afternoon of it brought. */
  function price(D, kind) { if (!D || !D.hits) return 0; const q = out(D), n = 30 + 700 * D.wear + 320 * q.deep + 30 * q.glass + 15 * q.lamps + (D.steam ? 80 : 0); return Math.max(20, five(kind === 'garage' ? n : n * .3)); }
  function words(D) {
    if (!D || !D.hits) return 'Nothing is wrong with it.'; const q = out(D), L = [], two = (n, a, b) => (n === 1 ? 'one ' + a : ['', '', 'two', 'three', 'four'][n] + ' ' + b); L.push(q.deep > 1 ? 'It has been through something' : q.deep > .4 ? 'It is well dented' : 'It has a knock or two'); if (q.glass) L.push(two(q.glass, 'window', 'windows') + ' gone'); if (q.lamps) L.push(two(q.lamps, 'lamp', 'lamps') + ' out'); if (D.steam) L.push('the radiator is open');
    const E = DMG.drive(D), lost = Math.round((1 - E.top) * 100); let t = L.join(', ') + '.'; if (Math.abs(E.pull) > .002) t += ' It pulls to the ' + (E.pull > 0 ? 'right' : 'left') + '.'; if (lost > 2) t += ' It has lost ' + lost + ' % of its speed.'; return t;
  }
  /** Damage out of a saved game: only what is as it should be. */
  function tidy(q) {
    if (!q || typeof q !== 'object' || !(q.hits > 0) || !Array.isArray(q.dents)) return null; const n = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : a), v3 = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), D = DMG.fresh(); D.hits = Math.round(n(q.hits, 1, 1e5)); D.wear = n(q.wear, 0, 1); D.steam = n(q.steam, 0, 2);
    D.dents = q.dents.filter((e) => e && v3(e.p) && v3(e.n) && e.r > 0 && e.d > 0).slice(0, DMG.DENTS).map((e) => ({ p: e.p.slice(), n: e.n.slice(), r: n(e.r, .1, 3), d: n(e.d, 0, DMG.DEEP + .08) })); for (let i = 0; i < 4; i++) { D.glass[i] = n(q.glass && q.glass[i], 0, 2); D.lamps[i] = q.lamps && q.lamps[i] ? 1 : 0; } return D;
  }
  const keep = (D) => ({ hits: D.hits, wear: +D.wear.toFixed(3), steam: +D.steam.toFixed(2), glass: D.glass.map((v) => +v.toFixed(2)), lamps: D.lamps.slice(), dents: D.dents.map((e) => ({ p: e.p.map((v) => +v.toFixed(2)), n: e.n.map((v) => +v.toFixed(2)), r: +e.r.toFixed(2), d: +e.d.toFixed(3) })) });

  /* ------------------------------------------------------------------------------------------------ in the game */
  const TALK = { garage: ['“Had worse in this week. Not much worse.”', '“I can make it as it was. I cannot make you as you were.”', '“Insurance? No, neither did the last one.”'], yard: ['“Don’t lean on that. Or that.”', '“No receipts. I didn’t see you, you didn’t see the goat.”', '“It’ll drive. I wouldn’t look at it in daylight.”'], clean: ['“Nothing wrong with that. Come back when there is.”', '“What do you want me to do, polish it?”'], shut: ['The door stays down. “Lose them first. I have a licence to think of.”'], short: ['“Come back when you’ve something to pay with.”'] };
  /** o: { L (lay's), S (score), free (no charge), pick, note, choose, chime, save, course(x, z) → how far and which way, saved, get s, render, hunted, busy } */
  function create(o) {
    const L = o.L || []; let restored = false, told = 0;
    const owned = () => o.render && o.render.harm && o.render.harm.owned, mine = () => { const m = owned(), s = o.s; return m && s && o.render.harm.on !== false && m.get(s.vehicleId) || null; }, nameOf = () => (o.s && o.s.vehicle && o.s.vehicle.name) || 'the car';
    const nearest = (kind) => { const s = o.s; let b = null, far = 1e9; for (const m of L) { if (kind && m.kind !== kind) continue; const d = Math.hypot(m.x - s.x, m.z - s.z); if (d < far) { far = d; b = m; } } return b && { m: b, d: far }; };
    function ask(m) {
      const D = mine(), kind = m.kind, side = kind === 'garage' ? 'mayhem' : 'intel', who = kind === 'garage' ? 'Garage' : 'Backyard mechanic'; if (kind === 'garage' && o.hunted) { o.note(o.pick(TALK.shut), true); return; } if (!D || !D.hits) { o.note(o.pick(TALK.clean)); return; }
      const cost = o.free ? 0 : price(D, kind), have = o.S.balance(side), can = have >= cost, fmt = (n) => n.toLocaleString('en-US'), what = kind === 'garage' ? 'Put it right' : 'Get it going';
      o.choose({ title: m.name, text: words(D) + ' ' + (kind === 'garage' ? 'They will make it as new.' : 'It will go again, and keep some of the dents.') + (o.free ? ' Nobody is counting here.' : ' They take ' + side + ': ' + fmt(cost) + ', of the ' + fmt(have) + ' you have to spend.' + (can ? '' : ' That is ' + fmt(cost - have) + ' short.') + ' Your score and your rank stay what they are.'), picks: can ? [what + (cost ? ' (' + fmt(cost) + ' ' + side + ')' : '')] : ['Ask anyway'], who,
        pick() { if (!can || !o.S.spend(cost, side)) { o.note(o.pick(TALK.short)); return; } if (kind === 'garage') owned().delete(o.s.vehicleId); else DMG.patch(D); told = 0; o.chime(1); o.note(o.pick(TALK[kind])); o.save(); } });
    }
    return {
      L, nearest, get damage() { return mine(); }, words: () => words(mine()),
      near() { const s = o.s; if (!s || s.mode === 'fly' || s.down || s.aloft || Math.abs(s.speed || 0) > 4) return null; for (const m of L) if (Math.hypot(m.x - s.x, m.z - s.z) < m.r + 2) { const D = mine(); if (s.mode === 'walk' && !(D && D.hits)) return null; return { label: D && D.hits ? 'Have it mended' : 'Talk to the mechanic', run: () => ask(m) }; } return null; },
      /** What was saved is put back once there is something to put it in; and one is told, once a wreck, where there is somebody. */
      tick() {
        const M = owned(); if (!M) return; if (!restored) { restored = true; for (const [id, q] of Object.entries(o.saved || {})) { const D = tidy(q); if (D && !M.has(id)) M.set(id, D); } } const D = mine(), s = o.s; if (!D || o.busy || !s || s.mode !== 'drive') return;
        const bad = D.wear > .55 || D.steam ? 2 : D.wear > .22 ? 1 : 0; if (bad > told) { told = bad; const n = nearest(o.hunted ? 'yard' : null); if (n) o.note('It does not go as it did. ' + (n.m.kind === 'garage' ? 'There is a garage, ' : 'Somebody mends cars in a backyard, ') + n.m.name + ': ' + o.course(n.m.x, n.m.z) + '.', true); }
      },
      pack() { const M = owned(), q = {}; if (!M) return o.saved || undefined; let n = 0; for (const [id, D] of M) if (D.hits) { q[id] = keep(D); n++; } return n ? q : undefined; },
    };
  }
  return { lay, settle, build, solid, price, words, tidy, keep, create, R, word, ABC };
});
