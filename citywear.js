/* OZONE — A CITY'S WEAR (2.4): what use and neglect leave on its streets, and who has to live out on them. Litter in the gutters,
 * bags beside the bins, things dumped in the lanes; graffiti; empty buildings with their windows boarded, and some that are only
 * walls; billboards on the roofs; camps of tents, and people with nowhere else to sleep. One setting, `wear` (city.js), from a
 * town that is swept every morning to one that has been let go; at 0 there is none of it.
 *
 * Plain data and arithmetic: cityworks.js calls place() while it lays out the furniture, and draws these as it draws that;
 * osm.js builds the empty buildings (b.derelict: 1 shut up, 2 a ruin) and buildings.js dresses them; cityactivity.js seats the
 * residents and citypeople.js gives them their words; cityfx.js burns the fires and lets off the steam.
 *   OzoneCityWear.props(H)   → { kind: (M, h, extra) => … }   the shapes, for cityworks.js's maker
 *   OzoneCityWear.BODIES     → { kind: (h) => [{ x, z, he, m, hold }] }   how each stands and what it weighs (cityworks.js)
 *   OzoneCityWear.place(X)   → { residents, camps, fx } */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityWear = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, GRAFFITI = 8, ADS = 8; // the pictures in buildings.js
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
  const pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))];
  const TENT = [[.13, .3, .52], [.72, .33, .1], [.2, .36, .22], [.42, .43, .42], [.5, .13, .13], [.55, .5, .2]];

  function props({ K, IRON, GALV, WOOD, CONC }) {
    const PAPER = [[.86, .85, .8], [.8, .76, .66], [.62, .5, .36], [.88, .88, .87]], BLACK = [.035, .037, .042];
    const bag = (M, x, z, s, c, k) => { const y = M.drop(x, z), a = s * (.9 + .25 * hash(k, 1)); M.turned(x, z, [[a * .55, y], [a, y + s * .35], [a * .86, y + s * .8], [a * .3, y + s * 1.12], [a * .12, y + s * 1.2], [a * .24, y + s * 1.38]], 7, c, K.paint, [0, .8, 1]); };
    const flat = (M, x, z, w, d, a, c, y = .012, curl = .02) => { const g = M.drop(x, z), C = Math.cos(a), S = Math.sin(a), q = (u, v, up) => [x + u * C - v * S, g + y + up, z + u * S + v * C]; M.face([q(-w, -d, 0), q(w, -d, curl), q(w, d, 0), q(-w, d, curl * .6)], c, K.paint, [0, .05, 1], [0, 1, 0]); };
    const cushion = (M, x0, x1, y0, y1, z0, z1, c) => M.box(x0, x1, y0, y1, z0, z1, c, K.paint, [0, .04, 1], true);
    return {
      /** What has blown along the kerb: papers, a flattened carton, cups, cans and a bottle. */
      litter(M, h) {
        const n = 5 + Math.floor(h * 7);
        for (let i = 0; i < n; i++) {
          const a = hash(h, i) * TAU, r = 1.5 * Math.sqrt(hash(h, i, 1)), x = Math.cos(a) * r * 1.3, z = Math.sin(a) * r * .55, t = hash(h, i, 2), y = M.drop(x, z), turn = hash(h, i, 3) * TAU;
          if (t < .45) flat(M, x, z, .06 + .09 * hash(h, i, 4), .05 + .09 * hash(h, i, 5), turn, pick(PAPER, hash(h, i, 6)), .012, .015 + .05 * hash(h, i, 7));
          else if (t < .6) M.bar([x, y + .035, z], [x + .11 * Math.cos(turn), y + .035, z + .11 * Math.sin(turn)], .062, pick([[.7, .08, .08], [.1, .3, .6], [.75, .76, .78], [.12, .42, .2]], hash(h, i, 8)), K.paint, [0, .9, 1]);
          else if (t < .78) { M.turned(x, z, [[.03, y], [.042, y + .1]], 7, [.9, .89, .85], K.paint); M.turned(x, z, [[.045, y + .1], [.04, y + .115]], 7, [.25, .18, .13], K.paint); }
          else if (t < .9) M.bar([x, y + .035, z], [x + .2 * Math.cos(turn), y + .03, z + .2 * Math.sin(turn)], .058, [.12, .24, .13], K.glass, [0, 1, 1]);
          else flat(M, x, z, .28, .2, turn, [.56, .43, .28], .015, .05);
        }
      },
      /** Bags put out, or left. */
      bags(M, h) { const n = 2 + Math.floor(h * 4); for (let i = 0; i < n; i++) bag(M, (i - (n - 1) / 2) * .46, (hash(h, i) - .5) * .4, .27 + .1 * hash(h, i, 1), hash(h, i, 2) < .7 ? BLACK : [.78, .79, .78], h + i); if (h > .55) { M.box(-.2, .3, .0, .3, .42, .78, [.55, .42, .27], K.paint); flat(M, .05, .95, .3, .12, .2, [.6, .46, .3]); } },
      /** Dumped: a sofa, a mattress on its side, tyres, or a dead television. */
      dump(M, h) {
        const t = Math.floor(h * 4), c = pick([[.42, .2, .16], [.24, .3, .34], [.45, .4, .3], [.3, .34, .2]], hash(h, 2));
        if (t === 0) { cushion(M, -.95, .95, .08, .42, -.4, .4, c); cushion(M, -.95, .95, .42, .86, -.4, -.16, c); for (const s of [-1, 1]) cushion(M, s > 0 ? .78 : -.95, s > 0 ? .95 : -.78, .42, .62, -.16, .4, c); cushion(M, -.76, -.02, .42, .55, -.14, .42, c.map((v) => v * 1.2)); M.box(.05, .7, .42, .44, -.1, .36, [.7, .66, .55], K.paint); }
        else if (t === 1) { const m = [.76, .73, .64]; M.face([[-.95, 0, .14], [.95, 0, .14], [.95, 1.3, -.16], [-.95, 1.3, -.16]], m, K.paint, undefined, [0, .2, 1]); M.face([[-.95, 0, -.06], [.95, 0, -.06], [.95, 1.3, -.36], [-.95, 1.3, -.36]], m, K.paint, undefined, [0, -.2, -1]); M.face([[-.95, 1.3, -.16], [.95, 1.3, -.16], [.95, 1.3, -.36], [-.95, 1.3, -.36]], [.6, .6, .62], K.paint, undefined, [0, 1, 0]); for (const s of [-1, 1]) M.face([[s * .95, 0, .14], [s * .95, 0, -.06], [s * .95, 1.3, -.36], [s * .95, 1.3, -.16]], [.6, .6, .62], K.paint, undefined, [s, 0, 0]); M.face([[-.4, .3, .075], [.2, .34, .068], [.1, .7, -.016], [-.35, .66, -.007]], [.52, .44, .28], K.paint, undefined, [0, .2, 1]); }
        else if (t === 2) { const ring = (x, z, y) => M.turned(x, z, [[.19, y + .02], [.3, y], [.335, y + .06], [.335, y + .15], [.3, y + .21], [.19, y + .19], [.18, y + .04]], 14, [.05, .05, .055], K.paint, [0, .15, 1], false); const n = 2 + Math.floor(hash(h, 5) * 3); for (let i = 0; i < n; i++) ring((hash(h, i) - .5) * .1, (hash(h, i, 1) - .5) * .1, i * .2); ring(.72, .12, 0); }
        else { M.box(-.36, .36, .05, .62, -.28, .18, [.1, .1, .105], K.paint, [0, .3, 1]); M.face([[-.3, .12, .185], [.3, .12, .185], [.3, .56, .185], [-.3, .56, .185]], [.05, .07, .07], K.glass, [0, 1, 1], [0, 0, 1]); M.box(.45, .85, 0, .4, -.2, .2, [.6, .47, .31], K.paint); }
      },
      cart(M) { const w = .27; for (const s of [-1, 1]) { for (const y of [.55, .7, .86, .98]) M.bar([-.42, y - .06, s * w * .85], [.42, y, s * w], .014, GALV); for (let i = 0; i < 7; i++) M.bar([-.42 + i * .14, .49, s * w * .85], [-.42 + i * .14, .98, s * w], .01, GALV); M.bar([-.38, .1, s * w], [.46, .3, s * w * .8], .03, GALV); M.bar([.46, .3, s * w * .8], [.42, 1, s * w], .03, GALV); for (const x of [-.36, .4]) M.bar([x, .06, s * w - .02], [x, .06, s * w + .02], .11, [.05, .05, .05], K.paint); }
        for (const x of [-.42, .42]) for (const y of [.55, .75, .95]) M.bar([x, y, -w], [x, y, w], .012, GALV); M.bar([.44, 1.02, -w], [.44, 1.02, w], .035, [.6, .1, .08], K.paint); M.box(-.4, .4, .47, .5, -w * .85, w * .85, [.3, .31, .32], K.paint); bagIn(M, -.16, 0, .5, [.12, .2, .34]); bagIn(M, .2, .04, .52, BLACK); },
      /** Round tents, ridge tents, and a tarpaulin on two poles. */
      tent(M, h) {
        const t = hash(h, 9), c = pick(TENT, h), dark = c.map((v) => v * .55);
        if (t < .5) { const r = 1.12, g = M.drop(0, 0); M.turned(0, 0, [[r, g - .12], [r * .97, g + .3], [r * .78, g + .72], [r * .44, g + 1.02], [.03, g + 1.12]], 8, [c, c, c.map((v) => v * 1.12), c.map((v) => v * 1.2)], K.paint, [0, .12, 1]); M.face([[-.34, g + .04, 1.075], [.34, g + .04, 1.075], [.2, g + .62, .86], [-.2, g + .62, .86]], dark.map((v) => v * .35), K.paint, [0, 0, 1], [0, .3, 1]); for (const s of [-1, 1]) M.bar([s * .36, g + .02, 1.085], [s * .08, g + .98, .52], .022, dark, K.paint); }
        else if (t < .8) { const g = M.drop(0, 0), W = .85, L = 1.1, H = 1.15; for (const s of [-1, 1]) M.face([[s * W, g - .1, -L], [s * W, g - .1, L], [0, g + H, L], [0, g + H, -L]], c, K.paint, [0, .12, 1], [s, .8, 0]); M.face([[-W, g - .1, -L], [W, g - .1, -L], [0, g + H, -L]], dark, K.paint, undefined, [0, 0, -1]); M.face([[-W, g - .1, L - .02], [-.1, g - .1, L - .02], [0, g + H, L - .02]], c.map((v) => v * .8), K.paint, undefined, [0, 0, 1]); M.face([[-.1, g, L - .1], [W, g, L - .1], [0, g + H, L - .1]], dark.map((v) => v * .3), K.paint, undefined, [0, 0, 1]); M.bar([0, g, L + .04], [0, g + H + .05, L + .04], .035, GALV); M.bar([0, g + H, L + .04], [0, g, L + 1], .012, [.7, .7, .65]); }
        else { const g = M.drop(0, 0), b = [.12, .28, .55]; M.face([[-1.4, g + .05, -1.1], [1.4, g + .05, -1.1], [1.4, g + 1.55, .9], [-1.4, g + 1.55, .9]], b, K.paint, [0, .3, 1], [0, 1, -.5]); M.face([[-1.4, g + .04, -1.1], [1.4, g + .04, -1.1], [1.4, g + 1.54, .9], [-1.4, g + 1.54, .9]], b.map((v) => v * .6), K.paint, [0, .1, 1], [0, -1, .5]); for (const x of [-1.36, 1.36]) { M.bar([x, g, .92], [x, g + 1.6, .92], .05, WOOD, K.wood); M.bar([x, g + 1.55, .92], [x * 1.2, g, 1.75], .012, [.75, .75, .7]); } M.box(-1.1, .5, g + .02, g + .2, -.55, .35, [.34, .37, .3], K.paint, [0, .05, 1]); }
      },
      /** A steel drum with holes punched in it and a fire inside. The flames and the smoke are cityfx.js's. */
      barrel(M) { const g = M.drop(0, 0); M.turned(0, 0, [[.29, g], [.29, g + .29], [.305, g + .3], [.29, g + .31], [.29, g + .59], [.305, g + .6], [.29, g + .61], [.29, g + .88]], 12, [.24, .14, .1], K.corrugated, [0, 0, 1.6], false); M.turned(0, 0, [[.27, g + .7], [.01, g + .74]], 10, [1, .42, .12], K.lamp, [1.5, 0, 0]); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; M.bar([Math.cos(a) * .285, g + .2, Math.sin(a) * .285], [Math.cos(a) * .297, g + .2, Math.sin(a) * .297], .06, [1, .4, .1], K.lamp, [1.4, 0, 0]); } for (let i = 0; i < 3; i++) M.bar([(hash(i) - .5) * .3, g + .7, (hash(i, 2) - .5) * .3], [(hash(i, 3) - .5) * .5, g + 1.05, (hash(i, 4) - .5) * .5], .05, [.2, .13, .08], K.wood); },
      crate(M, h) { const g = M.drop(0, 0), c = pick([[.55, .1, .1], [.1, .25, .5], [.2, .22, .22]], h); if (h < .6) { M.box(-.17, .17, g, g + .3, -.17, .17, c, K.paint, [0, .3, 1]); for (const y of [.08, .16, .24]) M.box(-.175, .175, g + y, g + y + .025, -.175, .175, c.map((v) => v * .5), K.paint); } else { cushion(M, -.25, .25, g + .38, g + .43, -.24, .22, c); cushion(M, -.25, .25, g + .43, g + .84, -.27, -.23, c); for (const x of [-.24, .24]) for (const z of [-.22, .2]) M.bar([x, g, z], [x, g + .4, z], .025, GALV); } },
      /** Where someone sleeps: cardboard, a sleeping bag with its owner in it or not, a pack, a cup. */
      bedroll(M, h) {
        const g = M.drop(0, 0), c = pick([[.14, .22, .36], [.3, .13, .13], [.2, .27, .18], [.32, .31, .29]], h), s = h > .5; flat(M, 0, 0, 1.05, .42, 0, [.58, .45, .3], .014, .02); flat(M, .55, .12, .4, .35, .3, [.52, .4, .27], .02, .02);
        const R = s ? [[-.95, .13, .16], [-.7, .22, .24], [-.2, .24, .27], [.3, .2, .24], [.75, .13, .18], [.92, .05, .1]] : [[-.95, .06, .3], [-.5, .09, .34], [0, .07, .32], [.6, .08, .3], [.95, .05, .26]];
        for (let i = 1; i < R.length; i++) { const [x0, y0, w0] = R[i - 1], [x1, y1, w1] = R[i]; for (let k = 0; k < 6; k++) { const a = Math.PI * k / 6, b = Math.PI * (k + 1) / 6, q = (x, y, w, t) => [x, g + .03 + y * Math.sin(t), w * Math.cos(t)]; M.face([q(x0, y0, w0, a), q(x1, y1, w1, a), q(x1, y1, w1, b), q(x0, y0, w0, b)], k % 2 ? c : c.map((v) => v * .92), K.paint, [0, .08, 1], [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)]); } }
        if (s) { M.turned(-1.02, 0, [[.1, g + .03], [.13, g + .12], [.11, g + .2], [.03, g + .25]], 9, [.18, .16, .15], K.paint); } // a wool hat
        M.box(-1.45, -1.15, g, g + .42, -.34, -.08, c.map((v) => v * .7), K.paint, [0, .1, 1]); M.turned(.2, .62, [[.035, g], [.045, g + .11]], 8, [.88, .87, .82], K.paint);
      },
      /** A card on the ground in front of someone sitting. */
      card(M) { const g = M.drop(0, 0); M.face([[-.24, g + .01, .1], [.24, g + .01, .1], [.22, g + .34, -.05], [-.22, g + .34, -.05]], [.62, .48, .32], K.paint, [0, .03, 1], [0, .3, 1]); for (const [y, w] of [[.26, .15], [.2, .17], [.14, .11]]) M.face([[-w, g + y - .012, .108 - y * .44], [w, g + y - .008, .108 - y * .44], [w, g + y + .012, .1 - y * .44], [-w, g + y + .008, .1 - y * .44]], [.08, .07, .07], K.paint, [0, 0, 1], [0, .3, 1]); M.turned(.42, .06, [[.035, g], [.046, g + .11]], 8, [.9, .89, .85], K.paint); },
      /** Paint on a wall, extra: [the picture, how wide]. */
      graffiti(M, h, e) { M.poster(1, e[0], 0, M.drop(0, 0) + .35 + e[1] * .25 + (e[2] || 0), 0, e[1], e[1] / 2); },
      /** A hoarding on a roof, extra: { ring, height }: it stands at the height osm.js gives that roof. */
      roofboard(M, h, e) {
        let y = 0; for (const q of e.ring) y += M.world(q[0], q[1]); y = y / e.ring.length + e.height - M.base() + .2; const W = 3.6, A = [.26, .27, .28];
        for (const x of [-W * .8, 0, W * .8]) { M.bar([x, y - .8, 0], [x, y + 4.6, 0], .16, A, K.steel); M.bar([x, y - .8, -2], [x, y + 3.4, 0], .1, A, K.steel); } for (const q of [1.2, 4.4]) M.bar([-W, y + q, -.02], [W, y + q, -.02], .1, A, K.steel); M.box(-W - .1, W + .1, y + 1.1, y + 4.8, .04, .14, [.2, .21, .22], K.paint, undefined, true); M.poster(2, Math.floor(h * ADS), 0, y + 2.95, .155, W * 2, W);
        for (const x of [-2.2, 0, 2.2]) { M.bar([x, y + 1.05, .1], [x, y + .85, 1], .05, IRON, K.paint); M.box(x - .2, x + .2, y + .86, y + .94, .9, 1.1, [1, .93, .8], K.lamp, [1.2, 0, 0]); }
      },
    };
    function bagIn(M, x, z, y, c) { M.turned(x, z, [[.17, y], [.21, y + .2], [.17, y + .42], [.05, y + .52]], 7, c, K.paint, [0, .3, 1]); }
  }

  const one = (he, m, hold = 0, more) => [{ x: 0, z: 0, he, m, hold, ...more }];
  const BODIES = {
    bags: (h) => { const n = 2 + Math.floor(h * 4), L = Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * .46, z: (hash(h, i) - .5) * .4, he: [.27, .22, .27], m: 9, hold: 0, soft: 1 })); if (h > .55) L.push({ x: .05, z: .68, he: [.28, .16, .3], m: 3, hold: 0 }); return L; },
    dump: (h) => [[{ x: 0, z: 0, he: [.95, .43, .42], m: 45, hold: 0 }], [{ x: 0, z: -.1, he: [.95, .65, .2], m: 20, hold: 0, soft: 1 }], [{ x: 0, z: 0, he: [.34, .4, .34], m: 30, hold: 0 }, { x: .72, z: .12, he: [.34, .11, .34], m: 9, hold: 0 }], [{ x: 0, z: -.05, he: [.36, .31, .25], m: 28, hold: 0 }, { x: .65, z: 0, he: [.2, .2, .2], m: 4, hold: 0 }]][Math.floor(h * 4)],
    cart: () => one([.46, .5, .29], 22), tent: () => one([1.1, .56, 1.05], 8, 0, { soft: 1 }), barrel: () => one([.3, .46, .3], 24), crate: () => one([.22, .25, .22], 4),
    bedroll: () => null, card: () => one([.24, .17, .1], 1),
  };

  /* ---------------------------------------------------------------------------------------------------- where it is */
  const RATE = { centre: 1, market: 1.25, industrial: 1.1, port: 1, residential: .4, civic: .3, park: .45 }, EMPTY = { industrial: .26, port: .22, residential: .08, centre: .06, market: .07 }, PAINT = { industrial: 1, port: .9, centre: .6, market: .65, civic: .12, residential: .16 };
  function place(X) {
    const { g, S, seed, zone, roadGap, nearB, near, take, dry, ground, put, props: list, roads, buildings, clsOf } = X, w = Math.min(1, Math.max(0, (S.wear ?? 35) / 100)), out = { residents: [], camps: [], fx: [] };
    const raw = (kind, x, z, yaw, h, extra) => { if (dry(x, z)) list.push({ kind, x, z, yaw, h, extra }); };
    const along = (r, f) => { for (let i = 1, s = 0; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > .01) f(a, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l, s); s += l; } };
    // Steam from the covers of the centre's streets, and what the works send up, whatever the upkeep.
    roads.forEach((r, ri) => { if (r.bridge || clsOf(r) > 1) return; along(r, (a, dx, dz, l, s) => { for (let t = (220 - s % 220) % 220; t < l; t += 220) { const x = a[0] + dx * t - dz * r.half * .45, z = a[1] + dz * t + dx * r.half * .45; if (zone(x, z) === 'centre' && hash(ri, t, 3) < .4) out.fx.push({ kind: 'steam', x, z, y: .02 }); } }); });

    // EMPTY BUILDINGS: by the parcel, so that a tower's parts go together; more in some quarters than in others.
    const parcels = new Map(); for (const b of buildings) { b.derelict = 0; const k = b.parcel ?? b.id; if (!parcels.has(k)) parcels.set(k, []); parcels.get(k).push(b); }
    let n = 0; if (w > 0) for (const set of parcels.values()) {
      const b = set[0], q = ++n, rough = hash(Math.floor(b.x / 260), Math.floor(b.z / 260), seed % 89), p = (EMPTY[b.district] || 0) * w * (.3 + 1.6 * rough * rough * 1.5); if (!b.w || (b.height || 0) > 45 || hash(q, seed % 83, 5) > p) continue;
      const ruin = set.length === 1 && b.height < 15 && !b.minHeight && b.rings.length === 1 && b.w < 45 && b.w > 6 && b.depth > 6 && hash(q, 7) < .3; for (const c of set) c.derelict = ruin ? 2 : 1;
    }
    // Paint, on walls that can be seen from somewhere: a lane, a yard, the street.
    n = 0; for (const b of buildings) {
      n++; if (!b.w || b.part || b.minHeight || !b.rings[0] || b.rings[0].length < 4) continue; const h = hash(n, seed % 79), p = b.derelict ? .35 + w : (PAINT[b.district] || 0) * w * (b.district === 'residential' && b.height < 9 ? .25 : 1); if (h > p) continue;
      const R = b.rings[0], area = R.reduce((s, q, i) => { const o = R[(i + 1) % R.length]; return s + q[0] * o[1] - o[0] * q[1]; }, 0), many = 1 + Math.floor(hash(n, 2) * (1 + 2 * w));
      for (let k = 0, tries = 0; k < many && tries < 6; tries++) {
        const i = Math.floor(hash(n, tries, 4) * (R.length - 1)), a = R[i], c = R[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]), big = hash(n, tries, 6), wide = big < .55 ? 1.7 : big < .85 ? 2.8 : 5; if (L < wide + 1.4) continue;
        const s = area > 0 ? 1 : -1, nx = (c[1] - a[1]) / L * s, nz = -(c[0] - a[0]) / L * s, t = wide / 2 + .7 + (L - wide - 1.4) * hash(n, tries, 8), x = a[0] + (c[0] - a[0]) * t / L, z = a[1] + (c[1] - a[1]) * t / L, gap = roadGap(x + nx * 2, z + nz * 2); if (nearB(x + nx * 1.6, z + nz * 1.6, 0) || gap > 19.5) continue;
        k++; raw('graffiti', x + nx * .17, z + nz * .17, Math.atan2(-nx, nz), h, [Math.floor(hash(n, tries, 9) * GRAFFITI), wide, wide > 4 ? 0 : .5 * hash(n, tries, 10)]);
      }
    }
    // Billboards on flat roofs that a main street looks at.
    const amount = (S.furniture ?? 60) / 60; n = 0; for (const b of buildings) {
      n++; if (!b.w || b.derelict || b.part || b.minHeight || (parcels.get(b.parcel ?? b.id) || []).length > 1 || !['centre', 'market', 'industrial'].includes(b.district) || b.height < 7 || b.height > 32 || !(b.district === 'market' || b.w * b.depth >= 440 && b.height > 12.5) || b.w < 11 || b.depth < 6 || b.rings[0].length !== 5 || hash(n, 31) > .13 * amount * (b.district === 'market' ? .6 : 1)) continue;
      const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), f = roadGap(b.x - uz * (b.depth / 2 + 5), b.z + ux * (b.depth / 2 + 5)) <= roadGap(b.x + uz * (b.depth / 2 + 5), b.z - ux * (b.depth / 2 + 5)) ? 1 : -1, d = b.depth / 2 - 1.5; raw('roofboard', b.x - uz * d * f, b.z + ux * d * f, A + (f > 0 ? 0 : Math.PI), hash(n, 32), { ring: b.rings[0].slice(0, -1), height: b.height });
    }
    if (!w) return out;

    // LITTER along the gutters, bags where they are put out, and what is dumped where few would see it done.
    roads.forEach((r, ri) => {
      if (r.bridge) return; let next = 6 + 10 * hash(ri, 41), k = 0;
      along(r, (a, dx, dz, l, s) => { while (next < s + l) {
        const t = next - s, side = hash(ri, k, 42) < .5 ? 1 : -1, x = a[0] + dx * t, z = a[1] + dz * t, h = hash(ri, k, 43), d = zone(x - dz * (r.half + 4) * side, z + dx * (r.half + 4) * side), q = RATE[d] || 0; k++; next += 11 / (w * (q || .5)) * (.5 + h); if (!q) continue;
        const o = r.half + (h < .5 ? -.45 : .5 + 1.6 * hash(ri, k, 44)), px = x - dz * o * side, pz = z + dx * o * side, yaw = Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0); if (roadGap(px, pz) < (h < .5 ? -.6 : .2) || nearB(px, pz, .3)) continue;
        const e = hash(ri, k, 45); if (e < .74 || h < .5) raw('litter', px, pz, yaw, hash(ri, k, 46)); else if (e < .93) put('bags', x - dz * (r.half + .75) * side, z + dx * (r.half + .75) * side, yaw, .8, hash(ri, k, 46)); else if (d !== 'centre' && d !== 'civic') put('dump', x - dz * (r.half + 2.6) * side, z + dx * (r.half + 2.6) * side, yaw, 1.1, hash(ri, k, 46));
      } });
    });
    for (const p of list.slice()) if ((p.kind === 'bin' || p.kind === 'wheelies' || p.kind === 'dumpster') && hash(p.h, 51, p.x % 7) < w * (p.kind === 'bin' ? .8 : .5)) { const o = p.kind === 'bin' ? .85 : 1.75, c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = p.x + c * o, z = p.z + s * o; if (roadGap(x, z) > .25 && !near(x, z, .3) && !nearB(x, z, .3)) { take(x, z, .4); raw(hash(p.h, 52) < .5 ? 'bags' : 'litter', x, z, p.yaw, hash(p.h, 53, p.z % 5) * (p.kind === 'bin' ? .4 : 1)); } }

    // PEOPLE WITH NOWHERE TO GO: alone along the centre's walls; and camps, on open ground where they are let be for a while.
    const person = (x, z, h, pose, role, u) => out.residents.push({ x, z, h, pose, role, u, variant: Math.floor(hash(u, 61) * 64) });
    roads.forEach((r, ri) => { if (r.bridge) return; let next = 60 + 200 * hash(ri, 62), k = 0; along(r, (a, dx, dz, l, s) => { while (next < s + l) {
      const t = next - s, side = hash(ri, k, 63) < .5 ? 1 : -1, x = a[0] + dx * t, z = a[1] + dz * t, h = hash(ri, k++, 64); next += 210 / w * (.5 + h); const o = r.half + 2.35, px = x - dz * o * side, pz = z + dx * o * side; if (!['centre', 'market', 'civic', 'port'].includes(zone(px, pz)) || roadGap(px, pz) < 1.9 || nearB(px, pz, .55) || near(px, pz, 1.2)) continue;
      take(px, pz, 1.3); const yaw = Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0), face = yaw + Math.PI / 2; raw('bedroll', px, pz, yaw, h); if (h <= .5) { person(px + Math.cos(yaw) * .15, pz + Math.sin(yaw) * .15, face, 'sit', 'street', hash(ri, k, 65)); raw('card', px + Math.cos(face) * .72 + Math.cos(yaw) * .35, pz + Math.sin(face) * .72 + Math.sin(yaw) * .35, yaw, h); }
    } }); });
    const pop = Math.max(1, (S.pop || 3000) / 1000), want = Math.round(w * (1 + 2.2 * Math.log10(pop))), ends = roads.filter((r) => r.bridge).flatMap((r) => [r.line[0], r.line[r.line.length - 1]]), usable = roads.filter((r) => !r.bridge && r.line.length > 1); let rs = seed * 31 + 7; const rnd = () => hash(++rs, seed % 73, 71);
    for (let c = 0; c < want && usable.length; c++) {
      let best = null, bs = Infinity;
      for (let q = 0; q < 260; q++) {
        let x, z; if (ends.length && q % 3 === 0) { const e = ends[Math.floor(rnd() * ends.length)]; x = e[0] + (rnd() - .5) * 90; z = e[1] + (rnd() - .5) * 90; } else { const r = usable[Math.floor(rnd() * usable.length)], p = r.line[Math.floor(rnd() * r.line.length)], a = rnd() * TAU, d = r.half + 14 + 22 * rnd(); x = p[0] + Math.cos(a) * d; z = p[1] + Math.sin(a) * d; }
        const gap = roadGap(x, z); if (gap < 9.5 || !dry(x, z) || nearB(x, z, 8.5) || near(x, z, 7) || out.camps.some((o) => Math.hypot(o.x - x, o.z - z) < 160) || X.sites().some((o) => Math.hypot(o.x - x, o.z - z) < Math.hypot(o.w, o.d) / 2 + 16)) continue;
        let lo = Infinity, hi = -Infinity, ok = true; for (let i = 0; i < 12; i++) { const px = x + Math.cos(i / 12 * TAU) * 8.5, pz = z + Math.sin(i / 12 * TAU) * 8.5; if (!dry(px, pz)) ok = false; const y = ground(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); } if (!ok || hi - lo > 2.4) continue;
        const d = zone(x, z), sc = (hi - lo) * 3 + gap * .3 + ({ park: 0, industrial: 0, port: 1, centre: 2 }[d] ?? 6) + rnd() * 4; if (sc < bs) { bs = sc; best = [x, z]; }
      }
      if (!best) continue; const [x, z] = best, a0 = rnd() * TAU, m = 5 + Math.floor(rnd() * 5 + 3 * w); out.camps.push({ x, z, r: 11 });
      raw('barrel', x, z, 0, .5); take(x, z, .5); out.fx.push({ kind: 'fire', x, z, y: .84, prop: list[list.length - 1] });
      for (let i = 0; i < m; i++) { const a = a0 + i / m * TAU + (rnd() - .5) * .3, d = 4.6 + 3.2 * rnd(), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (near(px, pz, 1.2) || nearB(px, pz, 1.5)) continue; take(px, pz, 1.25); raw('tent', px, pz, a + Math.PI / 2 + (rnd() - .5) * .8, rnd()); // the door to the fire
        if (i === 0 || rnd() < .5) { const b = a + .32, e = d - .6; raw(i === 0 ? 'cart' : pick(['cart', 'bags', 'crate', 'pallets', 'bags'], rnd()), x + Math.cos(b) * e, z + Math.sin(b) * e, rnd() * TAU, rnd() * .5); } if (rnd() < .55) raw('litter', x + Math.cos(a - .3) * (d - 1.4), z + Math.sin(a - .3) * (d - 1.4), rnd() * TAU, rnd()); }
      const folk = 2 + Math.floor(rnd() * 3.5); for (let i = 0; i < folk; i++) { const a = a0 + (i + .5) / folk * TAU + (rnd() - .5) * .4, d = 1.55 + .5 * rnd(), sit = rnd() < .62; person(x + Math.cos(a) * d, z + Math.sin(a) * d, a + Math.PI, sit ? 'sit' : 'stand', 'camp', rnd()); }
    }
    return out;
  }
  return { props, BODIES, place, GRAFFITI, ADS, hash };
});
