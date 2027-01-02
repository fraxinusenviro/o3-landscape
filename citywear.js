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
    const PLASTIC = [[.9, .9, .88], [.16, .42, .3], [.7, .16, .12], [.2, .3, .6], [.86, .72, .2]], RUST = [.36, .19, .1];
    const tyre = (M,x,z,y) => {
      const dark=[.038,.038,.042], faded=[.086,.081,.078];
      M.turned(x,z,[[.19,y],[.306,y+.018],[.325,y+.056],[.325,y+.148],[.306,y+.181],[.19,y+.2]],
        10,[dark,faded,dark,faded,[.065,.062,.061]],K.rubber,undefined,false);
      M.turned(x,z,[[.19,y+.2],[.19,y]],10,[.019,.019,.022],K.rubber,undefined,false);
    };
    /** A quarter pipe as wide as 2 × half (along x), its foot at z0 and rising toward −dir·z, of radius R, with a deck behind it. */
    const quarter = (M, half, z0, dir, R, g) => { const n = 7, top = 1.2, at = (i) => { const a = i / n * top; return [z0 - dir * R * Math.sin(a), g + R * (1 - Math.cos(a))]; }, [ze, ye] = at(n), zb = ze - dir * .7, dark = WOOD.map((v) => v * .68);
      for (let i = 0; i < n; i++) { const [za, ya] = at(i), [zc, yc] = at(i + 1), a = (i + .5) / n * top, P = [[-half, ya, za], [half, ya, za], [half, yc, zc], [-half, yc, zc]]; M.face(dir > 0 ? P : P.reverse(), WOOD.map((v) => v * (.9 + .15 * hash(i, half))), K.wood, [0, .15, 1], [0, Math.cos(a), dir * Math.sin(a)]);
        for (const x of [-half, half]) { const S = [[x, g, za], [x, ya, za], [x, yc, zc], [x, g, zc]]; M.face((x < 0) === (dir > 0) ? S : S.reverse(), dark, K.wood, [0, .1, 1], [Math.sign(x), 0, 0]); } }
      M.box(-half, half, g, ye, Math.min(ze, zb), Math.max(ze, zb), dark, K.wood); M.box(-half, half, ye, ye + .03, Math.min(ze, zb), Math.max(ze, zb), WOOD, K.wood, [0, .15, 1]); M.bar([-half, ye + .015, ze], [half, ye + .015, ze], .03, GALV); };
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

      /* YARDS AND WHAT IS LEFT IN THEM (4.6): each kind is several things, by h. */
      lawn(M, h) { const g = M.drop(0, 0), c = pick(PLASTIC, hash(h, 2)), t = Math.floor(h * 5), P = [0, .3, 1];
        if (t === 0) { M.box(-.24, .24, g + .4, g + .44, -.22, .22, c, K.paint, P); M.box(-.24, .24, g + .44, g + .86, -.24, -.2, c, K.paint, P); for (const x of [-.21, .21]) { for (const z of [-.19, .19]) M.bar([x, g, z * 1.15], [x, g + .42, z], .022, c, K.paint); M.bar([x * 1.2, g + .62, -.2], [x * 1.2, g + .62, .2], .02, c, K.paint); } } // a plastic chair
        else if (t === 1) { M.box(-.3, .3, g + .28, g + .33, -.2, .9, c, K.paint, P); M.face([[-.3, g + .33, -.2], [.3, g + .33, -.2], [.3, g + .78, -.72], [-.3, g + .78, -.72]], c, K.paint, P, [0, .75, .65]); M.face([[.3, g + .33, -.2], [-.3, g + .33, -.2], [-.3, g + .78, -.72], [.3, g + .78, -.72]], c.map((v) => v * .7), K.paint, P, [0, -.75, -.65]); for (const x of [-.27, .27]) for (const z of [-.1, .8]) M.bar([x, g, z], [x, g + .3, z], .02, GALV); M.bar([0, g, -.7], [0, g + .74, -.68], .02, GALV); } // a lounger
        else if (t === 2) { const u = pick(PLASTIC.slice(1), hash(h, 3)); M.turned(0, 0, [[.52, g + .7], [.52, g + .735]], 10, [.88, .88, .86], K.paint, P); M.bar([0, g, 0], [0, g + 2.15, 0], .022, GALV); M.turned(0, 0, [[1.15, g + 1.86], [.6, g + 2.06], [.03, g + 2.2]], 8, u, K.paint, [0, .05, 1], false); M.turned(0, 0, [[.03, g + 2.19], [.6, g + 2.05], [1.15, g + 1.85]], 8, u.map((v) => v * .6), K.paint, [0, .05, 1], false); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; M.bar([Math.cos(a) * .4, g, Math.sin(a) * .4], [Math.cos(a) * .1, g + .7, Math.sin(a) * .1], .018, GALV); } } // a table under an umbrella
        else if (t === 3) { M.turned(0, 0, [[.05, g + .62], [.26, g + .7], [.3, g + .84], [.26, g + .98], [.06, g + 1.06]], 10, [.06, .06, .065], K.paint, [0, .5, 1]); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; M.bar([Math.cos(a) * .26, g, Math.sin(a) * .26], [Math.cos(a) * .16, g + .68, Math.sin(a) * .16], .014, GALV); } } // a kettle barbecue
        else { M.turned(0, 0, [[.82, g], [.87, g + .12], [.82, g + .25], [.76, g + .25], [.76, g + .17]], 10, c, K.paint, P, false); M.turned(0, 0, [[.76, g + .168], [.01, g + .172]], 10, [.3, .52, .62], K.water, [0, .8, 1]); } // a paddling pool, with what rained into it
      },
      yardtools(M, h) { const g = M.drop(0, 0), t = Math.floor(h * 3), P = [0, .3, 1];
        if (t === 0) { const c = hash(h, 2) < .5 ? [.2, .36, .22] : RUST; M.box(-.3, .3, g + .34, g + .38, -.38, .34, c, K.paint, P); for (const [x0, x1, z0, z1] of [[-.32, -.28, -.4, .36], [.28, .32, -.4, .36], [-.32, .32, .32, .36], [-.32, .32, -.42, -.38]]) M.box(x0, x1, g + .36, g + .58, z0, z1, c, K.paint, P); M.box(-.035, .035, g, g + .34, .36, .7, BLACK, K.paint); for (const x of [-.26, .26]) { M.bar([x, g + .42, -.36], [x * 1.1, g + .56, -1.08], .02, WOOD, K.wood); M.bar([x, g, -.3], [x, g + .36, -.3], .018, GALV); } } // a wheelbarrow
        else if (t === 1) { M.box(-.27, .27, g + .09, g + .23, -.36, .36, [.6, .1, .08], K.paint, [0, .4, 1]); M.box(-.13, .13, g + .23, g + .42, -.16, .12, BLACK, K.paint, P); for (const x of [-.29, .29]) { for (const z of [-.3, .3]) M.box(x - .025, x + .025, g, g + .18, z - .09, z + .09, BLACK, K.paint); M.bar([x * .78, g + .2, -.34], [x * .78, g + .96, -.98], .014, GALV); } M.bar([-.23, g + .96, -.98], [.23, g + .96, -.98], .016, BLACK, K.paint); } // a mower
        else { M.bar([0, g, 0], [.08, g + 1.32, -.22], .016, WOOD, K.wood); M.box(-.1, .1, g, g + .26, -.01, .01, GALV, K.steel); M.bar([.4, g, .1], [.42, g + 1.4, -.2], .015, WOOD, K.wood); M.box(.22, .62, g, g + .05, .08, .12, RUST, K.steel); M.turned(-.45, .2, [[.12, g], [.15, g + .28]], 9, [.2, .3, .5], K.paint, P, false); M.wire([-.6, g + .1, .5], [.9, g + .12, .7], -.02, .022, 6, [.16, .4, .2]); } // a spade, a rake, a bucket and a hose
      },
      appliance(M, h) { const g = M.drop(0, 0), t = Math.floor(h * 4), r = hash(h, 4), c = [.82 - .3 * r, .82 - .42 * r, .8 - .5 * r], P = [0, .35 * (1 - r), 1], disc = (y, z, R, col, skin = K.paint) => M.face(Array.from({ length: 10 }, (_, i) => [R * Math.cos(i / 10 * TAU), y + R * Math.sin(i / 10 * TAU), z]), col, skin, [0, .6, 1], [0, 0, 1]);
        if (t === 0) { M.box(-.3, .3, g, g + .86, -.3, .3, c, K.paint, P); disc(g + .42, .305, .2, [.72, .73, .74], K.steel); disc(g + .42, .31, .15, [.05, .06, .07], K.glass); M.box(-.3, .3, g + .86, g + .98, -.3, -.2, c, K.paint, P); } // a washing machine
        else if (t === 1) { M.box(-.34, .34, g, g + 1.68, -.32, .32, c, K.paint, P); M.box(-.345, .345, g + 1.12, g + 1.135, -.325, .33, BLACK, K.paint); M.box(.26, .29, g + .5, g + 1.05, .32, .35, GALV, K.steel); M.box(.26, .29, g + 1.2, g + 1.55, .32, .35, GALV, K.steel); } // a refrigerator
        else if (t === 2) { M.box(-.34, .34, g, g + .64, -.85, .83, c, K.paint, P); M.box(-.345, .345, g + .2, g + .215, -.3, .84, BLACK, K.paint); } // one on its back
        else { M.box(-.3, .3, g, g + .9, -.3, .3, c, K.paint, P); M.box(-.3, .3, g + .9, g + 1.06, -.3, -.24, c, K.paint, P); for (const x of [-.14, .14]) for (const z of [-.12, .14]) M.turned(x, z, [[.09, g + .9], [.09, g + .915]], 8, BLACK, K.paint); disc(g + .45, .305, .01, BLACK); M.box(-.24, .24, g + .2, g + .68, .3, .31, [.07, .07, .08], K.glass, [0, .6, 1]); } // a cooker
      },
      junkpile(M, h) { const g = M.drop(0, 0), n = 6 + Math.floor(h * 5), COL = [[.55, .1, .1], [.1, .25, .5], [.6, .47, .31], [.2, .22, .22], [.75, .74, .7], [.34, .3, .2], RUST];
        M.turned(0, 0, [[1.25, g - .04], [.95, g + .16], [.5, g + .3], [.05, g + .34]], 9, [.3, .27, .22], K.gravel, [0, 0, 1]); // what it has all sunk into
        let mattress = false;
        for (let i = 0; i < n; i++) { const a = hash(h, i, 1) * TAU, d = .95 * Math.sqrt(hash(h, i, 2)), x = Math.cos(a) * d, z = Math.sin(a) * d, y = M.drop(x, z) + .3 * (1 - d) + .04, w = .14 + .3 * hash(h, i, 3), e = .1 + .28 * hash(h, i, 4), u = .12 + .3 * hash(h, i, 5), k = hash(h, i, 6);
          if (k < .14) bag(M, x, z, .32, pick([BLACK, [.1, .14, .1], [.86, .85, .8]], hash(h, i, 7)), i); else if (k < .24) tyre(M, x, z, y); else if (k < .32) { M.box(x - .3, x + .3, y, y + .42, z - .06, z + .2, [.09, .09, .1], K.paint, [0, .3, 1]); M.face([[x - .26, y + .05, z + .201], [x + .26, y + .05, z + .201], [x + .26, y + .38, z + .201], [x - .26, y + .38, z + .201]], [.04, .06, .07], K.glass, [0, .7, 1], [0, 0, 1]); }
          else if (k < .42 && !mattress) {
            mattress = true;
            // Sagging mattress with contrasting binding and a torn corner.
            const foot=M.drop(0,-1.16)+.09;
            const p=(u,v,r=0)=>[x*.35+u,foot+.62*v+r,-1.16+1.68*v];
            const cloth=[.72,.66,.52], edge=[.45,.39,.28];
            for(const s of [-1,1]){
              M.face([p(0,0),p(s*.5,0,.035),p(s*.5,1,.035),p(0,1)],cloth,K.canvas,undefined,[0,1,-.3]);
              M.face([p(s*.5,0,.035),p(s*.5,0,-.1),p(s*.5,1,-.1),p(s*.5,1,.035)],edge,K.canvas,undefined,[s,0,0]);
              M.bar(p(s*.49,0,.04),p(s*.49,1,.04),.017,edge,K.canvas);
            }
            for(const v of [0,1]) M.face([p(-.5,v,.035),p(0,v),p(.5,v,.035),p(.5,v,-.1),p(-.5,v,-.1)],edge,K.canvas,undefined,[0,0,2*v-1]);
            M.face([p(.18,.81,.016),p(.47,.71,.04),p(.36,.88,.031)],[.19,.16,.11],K.canvas,undefined,[0,1,-.3]);
          } else {
            const c=pick(COL,hash(h,i,8)), wood=hash(h,i,9)<.3, top=y+e*1.6;
            M.box(x-w,x+w,y-.1,top,z-u,z+u,c,wood?K.wood:K.enamel);
            // Broken crates, cases with latches and discarded metal cabinets.
            if(wood) M.bar([x-w,y,z+u],[x+w,top,z+u],.045,WOOD,K.wood);
            else {
              M.face([[x-w,top-.08,z+u+.004],[x+w,top-.08,z+u+.004],[x+w,top-.06,z+u+.004],[x-w,top-.06,z+u+.004]],IRON,K.steel);
              M.box(x-.061,x+.061,top-.102,top-.04,z+u,z+u+.019,GALV,K.steel);
            }
          }
        }
        for (let i = 0; i < 4; i++) { const a = hash(h, i, 11) * TAU; M.bar([Math.cos(a) * .2, g + .2, Math.sin(a) * .2], [Math.cos(a) * 1.1, g + .5 + .7 * hash(h, i, 12), Math.sin(a) * 1.1], .018, i % 2 ? RUST : WOOD, i % 2 ? K.steel : K.wood); }
      },
      tires(M, h) { const g = M.drop(0, 0), n = 2 + Math.floor(h * 6), up = Math.min(n, 2 + Math.floor(hash(h, 2) * 3)); for (let i = 0; i < n; i++) { if (i < up) tyre(M, (hash(h, i) - .5) * .06, (hash(h, i, 1) - .5) * .06, g + i * .2); else { const a = hash(h, i, 3) * TAU, d = .62 + .5 * hash(h, i, 4); tyre(M, Math.cos(a) * d, Math.sin(a) * d, M.drop(Math.cos(a) * d, Math.sin(a) * d)); } } },
      lumber(M, h) { const g = M.drop(0, 0), rows = 2 + Math.floor(h * 5), grey = hash(h, 2); for (const x of [-.8, .8]) M.box(x - .05, x + .05, g, g + .09, -.5, .5, WOOD.map((v) => v * .6), K.wood);
        const tone = (r, i) => WOOD.map((v) => (v * (1 - .5 * grey) + .5 * grey * .5) * (.8 + .4 * hash(h, r, i + 9))); // whole rows below, and the boards of the top one each where it was thrown
        for (let r = 0; r < rows - 1; r++) { const e = (hash(h, r, 3) - .5) * .16; M.box(-1.2 + e, 1.2 + e, g + .09 + r * .05, g + .135 + r * .05, -.47, .47, tone(r, 0), K.wood); }
        for (let i = 0; i < 6; i++) { if (hash(h, rows, i) < .4) continue; const z = -.47 + i * .16, y = g + .09 + (rows - 1) * .05, e = (hash(h, i, 3) - .5) * .3; M.box(-1.2 + e, 1.2 + e, y, y + .045, z, z + .14, tone(rows, i), K.wood); }
        if (h > .5) M.bar([-.9, g, .62], [.9, g + .09 + rows * .05, .56], .05, WOOD, K.wood); },
      dirtpile(M, h) { const g = M.drop(0, 0), s = .7 + .6 * h, c = hash(h, 2) < .6 ? [.33, .26, .18] : [.42, .4, .37], lump = (x, z, k) => M.turned(x, z, [[1.3 * k, M.drop(x, z) - .06], [1.05 * k, g + .3 * k], [.7 * k, g + .62 * k], [.3 * k, g + .82 * k], [.02, g + .88 * k]], 9, c, K.gravel, [0, 0, 1]); lump(0, 0, s); lump(.9 * s, .4 * s, s * .55); if (h > .4) M.bar([-.3, g + .5 * s, .2], [-.5, g + 1.2 * s + .3, .5], .016, WOOD, K.wood); },
      /* A length of fence or wall (extra: [which, how long]): 0 chain link, 1 boards, 2 boards with some gone and some going, 3 a concrete wall coming down. */
      fence(M, h, extra) { const t = extra ? extra[0] : 1, L = extra && extra[1] || 2.4, a = -L / 2, G = (x) => M.drop(x, 0);
        if (t === 0) { const H = 1.8, sag = h > .7 ? .35 * (h - .7) / .3 : 0; for (const x of [a, -a]) M.bar([x, G(x), 0], [x, G(x) + H, 0], .028, GALV); M.bar([a, G(a) + H, 0], [-a, G(-a) + H, 0], .02, GALV); const P = [[a, G(a) + .04, 0], [-a, G(-a) + .04, 0], [-a, G(-a) + H, 0], [0, G(0) + H - sag, 0], [a, G(a) + H, 0]], rust = GALV.map((v, j) => v * (1 - .45 * h) + [.36, .19, .1][j] * .45 * h); M.face(P, rust, K.mesh, [0, 0, 1], [0, 0, 1]); M.face(P.slice().reverse(), rust, K.mesh, [0, 0, 1], [0, 0, -1]); }
        else if (t === 3) { const n = Math.max(2, Math.round(L / .4)), w = L / n, c0 = CONC.map((v) => v * (.8 + .25 * h)); for (let i = 0; i < n; i++) { const x = a + i * w, g = G(x + w / 2), k = hash(h, i, 3), top = k < .16 ? .12 + .3 * hash(h, i, 4) : 1.25 * (.5 + .5 * Math.max(hash(h, i, 5), hash(h, i + 1, 5))), c = c0.map((v) => v * (.9 + .2 * hash(h, i, 6))); M.box(x, x + w + .002, g - .1, g + top, -.1, .1, c, K.concrete);
            if (k < .4) for (let j = 0; j < 2; j++) { const rx = x + w * hash(h, i, 7 + j), rz = (j ? -1 : 1) * (.2 + .5 * hash(h, i, 9 + j)), e = .07 + .1 * hash(h, i, 11 + j); M.box(rx - e, rx + e, g - .03, g + e * 1.2, rz - e, rz + e, c, K.concrete); }
            if (top > .9 && hash(h, i, 13) < .3) M.bar([x + w / 2, g + top - .05, 0], [x + w / 2 + .1, g + top + .3, .06], .008, RUST); } }
        else { const n = Math.round(L / .24), w = L / n, slat = (x0, x1, y0, y1, c) => { const P = [[x0, y0, .02], [x1, y0, .02], [x1, y1, .02], [x0, y1, .02]]; M.face(P, c, K.wood, [0, 0, 1], [0, 0, 1]); M.face(P.slice().reverse(), c.map((v) => v * .8), K.wood, [0, 0, 1], [0, 0, -1]); }, old = t === 2 ? 1 : hash(h, 2) * .6, tone = pick([[.5, .34, .2], [.62, .6, .55], [.3, .22, .15], [.75, .74, .7], [.36, .2, .15]], hash(h, 3)), wood = tone.map((v) => v * (1 - .5 * old) + .42 * .5 * old), H = 1.5;
          for (const y of [.35, 1.15]) M.bar([a, G(a) + y, -.03], [-a, G(-a) + y, -.03], .03, wood.map((v) => v * .8), K.wood); for (const x of [a, -a]) M.bar([x, G(x), -.05], [x, G(x) + H - .08, -.05], .045, wood.map((v) => v * .8), K.wood);
          for (let i = 0; i < n; i++) { const x = a + i * w, g = G(x + w / 2), k = hash(h, i, 4), c = wood.map((v) => v * (.85 + .3 * hash(h, i, 5))); if (t === 2 && k < .22) continue;
            if (t === 2 && k < .36) M.bar([x + w / 2, g, .02], [x + w / 2 + (k - .29) * 5, g + H * .9, .1], w * .42, c, K.wood); else if (t === 2 && k < .5) slat(x + .012, x + w - .012, g, g + H * (.3 + .5 * hash(h, i, 6)), c); else slat(x + .012, x + w - .012, g + .03, g + H + (i % 2 ? 0 : .02), c); } }
      },
      /* Something to skate: a kicker, or a quarter pipe with a deck behind it. halfpipe: two that face each other. */
      ramp(M, h) { const g = M.drop(0, 0); if (h < .4) { const P = [0, .1, 1]; M.face([[-.6, g, .9], [.6, g, .9], [.6, g + .46, -.9], [-.6, g + .46, -.9]], WOOD, K.wood, P, [0, .97, .25]); M.box(-.6, .6, g, g + .46, -.94, -.9, WOOD.map((v) => v * .7), K.wood); for (const x of [-.6, .6]) M.face(x < 0 ? [[x, g, .9], [x, g + .46, -.9], [x, g, -.9]] : [[x, g, .9], [x, g, -.9], [x, g + .46, -.9]], WOOD.map((v) => v * .7), K.wood, P, [Math.sign(x), 0, 0]); } else quarter(M, 1.3, 0, 1, 1.5, g); },
      halfpipe(M) { const g = M.drop(0, 0); quarter(M, 1.9, -1.3, 1, 1.9, g); quarter(M, 1.9, 1.3, -1, 1.9, g); M.box(-1.9, 1.9, g, g + .03, -1.3, 1.3, WOOD, K.wood, [0, .1, 1]); },
      boombox(M) { const g = M.drop(0, 0); M.box(-.28, .28, g, g + .3, -.09, .09, [.08, .08, .09], K.paint, [0, .4, 1]); for (const x of [-.16, .16]) M.face(Array.from({ length: 8 }, (_, i) => [x + .09 * Math.cos(i / 8 * TAU), g + .14 + .09 * Math.sin(i / 8 * TAU), .092]), [.5, .5, .52], K.steel, [0, .5, 1], [0, 0, 1]); M.bar([-.2, g + .36, 0], [.2, g + .36, 0], .012, GALV); for (const x of [-.2, .2]) M.bar([x, g + .3, 0], [x, g + .36, 0], .012, GALV); },
      chess(M, h) { const g = M.drop(0, 0), c = pick([[.55, .1, .1], [.1, .25, .5], [.3, .22, .15]], h); M.box(-.2, .2, g, g + .36, -.2, .2, c, K.paint, [0, .3, 1]); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = -.18 + i * .09, z = -.18 + j * .09, y = g + .362; M.face([[x, y, z], [x, y, z + .09], [x + .09, y, z + .09], [x + .09, y, z]], (i + j) % 2 ? [.1, .09, .08] : [.86, .82, .7], K.paint, [0, .3, 1], [0, 1, 0]); }
        for (let i = 0; i < 7; i++) { const x = -.15 + .3 * hash(h, i, 1), z = -.15 + .3 * hash(h, i, 2); M.turned(x, z, [[.018, g + .363], [.012, g + .4], [.018, g + .42 + .02 * hash(h, i, 3)]], 5, i % 2 ? [.07, .07, .07] : [.9, .88, .8], K.paint); } },
    };
    function bagIn(M, x, z, y, c) { M.turned(x, z, [[.17, y], [.21, y + .2], [.17, y + .42], [.05, y + .52]], 7, c, K.paint, [0, .3, 1]); }
  }

  const one = (he, m, hold = 0, more) => [{ x: 0, z: 0, he, m, hold, ...more }];
  const BODIES = {
    bags: (h) => { const n = 2 + Math.floor(h * 4), L = Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * .46, z: (hash(h, i) - .5) * .4, he: [.27, .22, .27], m: 9, hold: 0, soft: 1 })); if (h > .55) L.push({ x: .05, z: .68, he: [.28, .16, .3], m: 3, hold: 0 }); return L; },
    dump: (h) => [[{ x: 0, z: 0, he: [.95, .43, .42], m: 45, hold: 0 }], [{ x: 0, z: -.1, he: [.95, .65, .2], m: 20, hold: 0, soft: 1 }], [{ x: 0, z: 0, he: [.34, .4, .34], m: 30, hold: 0 }, { x: .72, z: .12, he: [.34, .11, .34], m: 9, hold: 0 }], [{ x: 0, z: -.05, he: [.36, .31, .25], m: 28, hold: 0 }, { x: .65, z: 0, he: [.2, .2, .2], m: 4, hold: 0 }]][Math.floor(h * 4)],
    cart: () => one([.46, .5, .29], 22), tent: () => one([1.1, .56, 1.05], 8, 0, { soft: 1 }), barrel: () => one([.3, .46, .3], 24), crate: () => one([.22, .25, .22], 4),
    bedroll: () => null, card: () => one([.24, .17, .1], 1),
    lawn: (h) => one(h >= .8 ? [.84, .13, .84] : h >= .4 && h < .6 ? [.5, 1.1, .5] : [.3, .44, .4], h >= .8 ? 30 : 5), yardtools: () => one([.34, .4, .6], 14), appliance: (h) => one(h >= .5 && h < .75 ? [.34, .32, .84] : [.32, h >= .25 && h < .5 ? .84 : .46, .32], 60), tires: () => one([.34, .3, .34], 18, 0, { round: 1 }), boombox: () => one([.28, .16, .1], 3), chess: () => one([.2, .2, .2], 5),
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
      b.roofUse = 1; const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), f = roadGap(b.x - uz * (b.depth / 2 + 5), b.z + ux * (b.depth / 2 + 5)) <= roadGap(b.x + uz * (b.depth / 2 + 5), b.z - ux * (b.depth / 2 + 5)) ? 1 : -1, d = b.depth / 2 - 1.5; raw('roofboard', b.x - uz * d * f, b.z + ux * d * f, A + (f > 0 ? 0 : Math.PI), hash(n, 32), { ring: b.rings[0].slice(0, -1), height: b.height });
    }
    const person = (x, z, h, pose, role, u) => out.residents.push({ x, z, h, pose, role, u, variant: Math.floor(hash(u, 61) * 64) });

    /* YARDS (4.6). Behind a house, and round a shed or a works, what its people have put there and not taken in: chairs and a barbecue where it is
     * looked after, a dead washing machine, tyres and a heap where it is not; and along the back of it a fence, of wire or of boards, whole or going,
     * or a wall that is coming down. The less the upkeep (wear), the more of it is junk. */
    const groups = [
      ['projectAuto','rimStack','drumPair','scrapWood'],
      ['skiff','lobsterGear','blueTarp','drumPair'],
      ['leanShed','scrapWood','blueTarp','bentLink'],
      ['curbSofa','boxSpring','porcelain','appliance'],
      ['fallenTramp','curbSofa','bentLink','lawn'],
      ['rideOn','snowThrower','yardtools','drumPair'],
      ['snowThrower','rideOn','scrapWood','rimStack'],
      ['blueTarp','drumPair','porcelain','appliance']
    ];
    const TIDY = ['lawn', 'lawn', 'lawn', 'yardtools', 'lawn', 'lumber', 'lawn'], LEFT = ['junkpile', 'tires', 'appliance', 'yardtools', 'lumber', 'dirtpile', 'appliance', 'tires', 'junkpile'], ROOM = { lawn: .9, yardtools: .85, tires: .8, appliance: .6, junkpile: 1.45, lumber: 1.5, dirtpile: 1.6 };
    n = 0; for (const b of buildings) {
      n++; if (!b.w || b.part || b.minHeight || (b.height || 0) > 12 || b.w < 5 || b.depth < 5 || !['residential', 'industrial', 'port', 'market'].includes(b.district)) continue;
      const home = b.district === 'residential'; if (hash(n, seed % 71, 81) > (home ? .62 : .3 + .4 * w) * Math.min(1.4, amount)) continue;
      const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), f = roadGap(b.x - uz * (b.depth / 2 + 5), b.z + ux * (b.depth / 2 + 5)) <= roadGap(b.x + uz * (b.depth / 2 + 5), b.z - ux * (b.depth / 2 + 5)) ? -1 : 1; // f: the side away from the street
      const at = (u, v) => [b.x + ux * u - uz * (b.depth / 2 + v) * f, b.z + uz * u + ux * (b.depth / 2 + v) * f], rough = !w ? 0 : b.derelict ? 1 : Math.min(1, hash(n, 82) * (.3 + .9 * w) + (home ? 0 : .35)), many = 1 + Math.floor(hash(n, 83) * 2.6 + rough * 2.4);
      const group = b.district === 'port' ? groups[1] : pick(groups,hash(n,seed,572));
      for(let k=0;k<many;k++){
        const u=(hash(n,k,84)-.5)*Math.max(1,b.w-1.6), v=1.5+4.2*hash(n,k,85);
        const [x,z]=at(u,v), h=hash(n,k,89), neglected=hash(n,k,86)<rough;
        if(neglected && X.salvage && (k===0 || hash(n,k,573)<.77)){
          const kind=group[k%group.length], size=X.salvage[kind];
          if(size){
            const r=Math.hypot(size[0],size[1])*.5+.08;
            const [px,pz]=at(u,Math.min(6.98-r,Math.max(v,r+.2)));
            const clear=roadGap(px,pz)>4+r && !nearB(px,pz,r) && !near(px,pz,r);
            const level=clear && [[r,0],[-r,0],[0,r],[0,-r]].every(([a,b])=>
              dry(px+a,pz+b) && Math.abs(ground(px+a,pz+b)-ground(px,pz))<.19);
            const yaw=A+(f<0?Math.PI:0)+(hash(n,k,88)-.5)*.56;
            if(level && put(kind,px,pz,yaw,r,h,{age:Math.min(1,rough*(.72+.48*hash(n,k,574)))})) continue;
          } else if(roadGap(x,z)>4.6 && put(kind,x,z,A,ROOM[kind],h)) continue;
        }
        const kind=pick(neglected ? LEFT : TIDY,hash(n,k,87));
        if(roadGap(x,z)>=4.6)put(kind,x,z,A+(hash(n,k,88)-.5)*(kind==='lumber'?.3:6),ROOM[kind],h);
      }

      if (hash(n, 90) < (home ? .55 : .4)) { const t = !w ? (home ? 1 : 0) : b.derelict || rough > .7 ? (hash(n, 91) < .55 ? 2 : 3) : home ? pick([1, 1, 0, 1, 2], hash(n, 91)) : pick([0, 0, 3, 2], hash(n, 91)), m = Math.max(1, Math.floor((b.w + 3) / 2.4)), d = 7.2 + 1.5 * hash(n, 92);
        for (let i = 0; i < m; i++) { if (t >= 2 && hash(n, i, 93) < .14) continue; const [x, z] = at((i - (m - 1) / 2) * 2.4, d); if (roadGap(x, z) < 2.6 || !dry(x, z) || nearB(x, z, .4) || near(x, z, .3)) continue; take(x, z, .25); list.push({ kind: 'fence', x, z, yaw: A + (f > 0 ? 0 : Math.PI), h: hash(n, i, 94), extra: [t, 2.4] }); } }
    }
    // Somewhere to skate, on open ground a little way off a street: a ramp or two, or a half pipe.
    roads.forEach((r, ri) => { if (r.bridge) return; let next = 120 + 700 * hash(ri, 95), k = 0; along(r, (a, dx, dz, l, s) => { while (next < s + l) {
      const t = next - s, side = hash(ri, k, 96) < .5 ? 1 : -1, o = r.half + 8.5, x = a[0] + dx * t - dz * o * side, z = a[1] + dz * t + dx * o * side, h = hash(ri, k++, 97); next += 520 + 700 * h;
      if (!['park', 'residential', 'civic', 'market'].includes(zone(x, z)) || roadGap(x, z) < 6.5 || nearB(x, z, 4.2) || near(x, z, 4)) continue; const yaw = Math.atan2(dz, dx);
      if (h < .45) put('halfpipe', x, z, yaw, 3.4, h); else { put('ramp', x, z, yaw, 2, .5 + h * .5); put('ramp', x + dx * 4.2, z + dz * 4.2, yaw + Math.PI, 1.6, h * .39); }
    } }); });

    /* WHAT PEOPLE DO IN THE STREET (4.6; citizens.js pose, cityactivity.js POSES). On the pavements, every so often, a few of them who are going
     * nowhere: stood talking, sat along a wall, dancing round a radio, at chess on a crate, three making a fourth one's day worse; and, the
     * less the upkeep, somebody with a hand out, and somebody flat on their back. They are talked to as anybody is. */
    const life = Math.min(1.6, Math.max(.5, (S.pop || 3000) / 3000)) * (.7 + .6 * w);
    roads.forEach((r, ri) => { if (r.bridge) return; let next = 25 + 120 * hash(ri, 101), k = 0; along(r, (a, dx, dz, l, s) => { while (next < s + l) {
      const t = next - s, side = hash(ri, k, 102) < .5 ? 1 : -1, x = a[0] + dx * t, z = a[1] + dz * t, h = hash(ri, k++, 103), o = r.half + 2.5, px = x - dz * o * side, pz = z + dx * o * side, d = zone(px, pz); next += (d === 'industrial' || d === 'port' ? 190 : 105) / life * (.45 + h);
      if (roadGap(px, pz) < 2 || nearB(px, pz, .7) || near(px, pz, 1.7) || !dry(px, pz)) continue; take(px, pz, 1.7);
      const yaw = Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0), face = yaw + Math.PI / 2, U = (i) => hash(ri, k, 110 + i), e = hash(ri, k, 104), ring = (m, R, pose, from = 0) => { for (let i = from; i < m; i++) { const q = U(20) * TAU + i / m * TAU; person(px + Math.cos(q) * R, pz + Math.sin(q) * R, q + Math.PI + (U(30 + i) - .5) * .3, typeof pose === 'function' ? pose(i) : pose, null, U(i)); } };
      const hard = w > 0 && e > 1 - .2 * w - .04;
      if (hard && e > 1 - .09 * w - .02) { person(px, pz, face + (U(1) - .5), 'out', 'street', U(0)); raw('litter', px + Math.cos(yaw) * .7, pz + Math.sin(yaw) * .7, yaw, U(2)); } // passed out
      else if (hard) { person(px, pz, face, 'beg', 'street', U(0)); raw('card', px + Math.cos(face) * .7 + Math.cos(yaw) * .4, pz + Math.sin(face) * .7 + Math.sin(yaw) * .4, yaw, U(2)); } // a hand out
      else if (e < .34) ring(3 + Math.floor(U(9) * 3), .75 + .12 * U(8), (i) => (U(40 + i) < .82 ? 'gab' : 'stand')); // stood talking
      else if (e < .5) { const m = 2 + Math.floor(U(9) * 2.5); for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2) * .95; person(px + Math.cos(yaw) * u, pz + Math.sin(yaw) * u, face + (U(30 + i) - .5) * .5, U(40 + i) < .7 ? 'lounge' : 'sit', null, U(i)); } } // sat along the wall
      else if (e < .63) { raw('boombox', px - Math.cos(face) * .5, pz - Math.sin(face) * .5, face - Math.PI / 2, U(2)); ring(2 + Math.floor(U(9) * 3), 1.15, (i) => (i < 3 ? 'dance' : 'gab')); } // dancing
      else if (e < .76) { raw('chess', px, pz, yaw, U(2)); for (const q of [-1, 1]) person(px + Math.cos(yaw) * .78 * q, pz + Math.sin(yaw) * .78 * q, yaw + (q > 0 ? Math.PI : 0), 'chess', null, U(q + 2)); if (U(9) < .7) person(px - Math.cos(face) * 1.05, pz - Math.sin(face) * 1.05, face, U(8) < .5 ? 'gab' : 'stand', null, U(5)); } // chess, and one who knows better
      else if (e < .87) { person(px, pz, face + Math.PI, 'stand', null, U(0)); const m = 2 + Math.floor(U(9) * 2); for (let i = 0; i < m; i++) { const q = face + (i - (m - 1) / 2) * .8; person(px + Math.cos(q) * 1.35, pz + Math.sin(q) * 1.35, q + Math.PI, 'jeer', null, U(i + 1)); } } // three on one
      else ring(2, .6, 'gab');
    } }); });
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
  /** What is in a yard or on a pavement however well the city is kept: not wear. */
  const EVERYDAY = ['lawn', 'yardtools', 'lumber', 'fence', 'ramp', 'halfpipe', 'boombox', 'chess'];
  return { props, BODIES, place, GRAFFITI, ADS, EVERYDAY, hash };
});
