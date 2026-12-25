/* DEADFALL — WHAT STANDS ABOUT: the things the game puts on the island, as meshes in the street furniture's vertices (cityworks.js
 * maker): what was left behind and can be searched, the Cannery's door, the two camps, the transmitter, the pier's signal, a flare.
 *   DeadfallShapes.crate(kind) · flare() · bottle() → { verts, indices } about the origin, for render.movers
 *   DeadfallShapes.site(q, at) → the mesh of a place in the world: q { x, z, h, kind, colour, posts }, at.y(x, z) the ground */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallShapes = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null), WK = need('OzoneCityWorks', '../../cityworks.js'), K = need('OzoneBuildings', '../../buildings.js').SKIN, TAU = Math.PI * 2;
  const RUST = [.36, .2, .12], WOOD = [.34, .26, .18], OLIVE = [.3, .33, .22], CANVAS = [.5, .47, .38], SAND = [.55, .5, .4], DARK = [.1, .1, .11], STEEL = [.42, .44, .45], RED = [.7, .12, .08], WHITE = [.86, .85, .8];
  const hex = (c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2), I = [0, .5, 1];
  const cache = {};
  /** Something left behind: a crate, a duffel on a pallet, a tool chest, a car's open boot; quest ones carry a red rag on a stick. */
  function crate(kind = 'house', mark = false) {
    const id = kind + (mark ? '!' : ''); if (cache[id]) return cache[id]; const M = WK.maker(); M.at(0, 0, 0, 0);
    if (kind === 'shop' || kind === 'stash') { M.box(-.55, .55, 0, .12, -.4, .4, WOOD, K.wood, I); M.box(-.45, .1, .12, .5, -.3, .3, CANVAS, K.paint, I); M.box(.14, .5, .12, .42, -.25, .22, OLIVE, K.paint, I); M.box(-.4, .05, .5, .74, -.22, .22, SAND, K.paint, I); }
    else if (kind === 'garage' || kind === 'depot' || kind === 'wreck') { M.box(-.5, .5, 0, .46, -.28, .28, RED, K.steel, I); M.box(-.52, .52, .46, .52, -.3, .3, DARK, K.steel, I); M.turned(.72, .1, [[.17, 0], [.17, .42], [.06, .46]], 10, RUST, K.steel, I); }
    else if (kind === 'office' || kind === 'clinic' || kind === 'mast') { M.box(-.42, .42, 0, .5, -.3, .3, OLIVE, K.steel, I); M.box(-.44, .44, .5, .56, -.32, .32, [.2, .22, .15], K.steel, I); M.box(-.1, .1, .22, .36, .3, .32, WHITE, K.paint, I); M.box(-.03, .03, .16, .42, .3, .325, RED, K.paint, I); M.box(-.1, .1, .26, .32, .3, .325, RED, K.paint, I); }
    else { M.box(-.4, .4, 0, .5, -.32, .32, WOOD, K.wood, I); M.box(-.42, .42, .5, .55, -.34, .34, [.26, .2, .14], K.wood, I); M.box(-.42, -.36, 0, .5, -.34, .34, [.26, .2, .14], K.wood, I); M.box(.36, .42, 0, .5, -.34, .34, [.26, .2, .14], K.wood, I); }
    if (mark) { M.bar([.6, 0, -.36], [.66, 1.9, -.36], .05, WOOD, K.wood); M.box(.67, 1.12, 1.5, 1.86, -.37, -.35, RED, K.paint, I, true); }
    return (cache[id] = M.mesh());
  }
  function flare() { if (cache.flare) return cache.flare; const M = WK.maker(); M.at(0, 0, 0, 0); M.bar([-.14, .04, 0], [.14, .04, 0], .05, RED, K.paint); M.box(.13, .2, .01, .08, -.035, .035, [1, .75, .5], K.lamp, [1, 1, 1], true); return (cache.flare = M.mesh()); }
  /** What is carried, about the hand that holds it: +z the way it points, +y up. bar · pistol · shotgun · rifle. */
  function weapon(id) {
    const k = 'w:' + id; if (cache[k]) return cache[k]; const M = WK.maker(); M.at(0, 0, 0, 0);
    if (id === 'pistol') { M.box(-.02, .02, .015, .07, -.06, .17, DARK, K.steel, I); M.box(-.018, .018, -.1, .02, -.06, -.005, [.16, .15, .14], K.steel, I); M.box(-.012, .012, -.02, .015, .0, .06, DARK, K.steel, I); }
    else if (id === 'shotgun') { M.bar([0, .045, .1], [0, .045, .72], .04, STEEL, K.steel); M.bar([0, .0, .12], [0, .0, .56], .04, DARK, K.steel); M.box(-.032, .032, -.03, .03, .26, .46, WOOD, K.wood, I); M.box(-.03, .03, -.03, .08, -.08, .16, DARK, K.steel, I); M.box(-.026, .026, -.1, .055, -.42, -.08, WOOD, K.wood, I); }
    else if (id === 'rifle') { M.bar([0, .04, .1], [0, .04, .86], .03, DARK, K.steel); M.box(-.028, .028, -.035, .03, -.06, .46, WOOD, K.wood, I); M.box(-.026, .026, -.11, .05, -.44, -.06, WOOD, K.wood, I); M.bar([0, .105, .02], [0, .105, .3], .045, DARK, K.steel); M.box(-.012, .012, .05, .09, .06, .09, DARK, K.steel, I); M.box(-.012, .012, .05, .09, .22, .25, DARK, K.steel, I); }
    else { M.bar([0, -.14, 0], [0, .7, 0], .04, [.5, .2, .14], K.steel); M.box(-.02, .02, .64, .7, 0, .13, [.5, .2, .14], K.steel, I); M.box(-.02, .02, -.14, -.1, -.07, 0, [.5, .2, .14], K.steel, I); }
    return (cache[k] = M.mesh());
  }
  /** A round on its way, lit of itself. */
  function tracer() { if (cache.tracer) return cache.tracer; const M = WK.maker(); M.at(0, 0, 0, 0); M.box(-.014, .014, -.014, .014, -2.2, 2.2, [1, .9, .6], K.lamp, [1, 1, 1], true); return (cache.tracer = M.mesh()); }
  /** A spent case on the ground, a bit of what a shot struck, and a bottle in the air. */
  function casing(id) { const k = 'c:' + id; if (cache[k]) return cache[k]; const M = WK.maker(), S = id === 'shotgun'; M.at(0, 0, 0, 0); if (S) { M.bar([0, 0, -.034], [0, 0, -.012], .022, [.72, .55, .25], K.paint); M.bar([0, 0, -.012], [0, 0, .034], .021, [.6, .1, .07], K.paint); } else M.bar([0, 0, id === 'rifle' ? -.027 : -.011], [0, 0, id === 'rifle' ? .027 : .011], id === 'rifle' ? .012 : .011, [.8, .6, .28], K.paint); return (cache[k] = M.mesh()); }
  const CHIP = { wall: [.42, .24, .18], dirt: [.24, .2, .14], flesh: [.26, .03, .025] };
  function chip(kind) { const k = 'p:' + kind; if (cache[k]) return cache[k]; const M = WK.maker(); M.at(0, 0, 0, 0); M.box(-.5, .5, -.35, .35, -.4, .4, CHIP[kind], K.paint, I, true); return (cache[k] = M.mesh()); }
  function bottle() { if (cache.bottle) return cache.bottle; const M = WK.maker(); M.at(0, 0, 0, 0); M.turned(0, 0, [[.034, -.1], [.034, .04], [.014, .075], [.014, .13]], 9, [.16, .26, .14], K.paint, I); M.box(-.02, .02, .13, .19, -.02, .02, [1, .7, .3], K.lamp, [1, 1, 1], true); return (cache.bottle = M.mesh()); }
  const sandbags = (M, x0, x1, z, rows = 3) => { for (let r = 0; r < rows; r++) for (let x = x0 + (r % 2) * .3; x < x1 - .5; x += .62) M.box(x, x + .58, r * .22, r * .22 + .21, z - .2, z + .2, r % 2 ? SAND : [.5, .46, .37], K.paint, I); };
  const tent = (M, w, l, h, col) => { M.face([[-w, 0, -l], [0, h, -l], [0, h, l], [-w, 0, l]], col, K.paint, I, [-1, 1, 0]); M.face([[w, 0, -l], [0, h, -l], [0, h, l], [w, 0, l]], col, K.paint, I, [1, 1, 0]); M.face([[-w, 0, -l], [w, 0, -l], [0, h, -l]], col.map((v) => v * .7), K.paint, I, [0, 0, -1]); };
  const drum = (M, x, z, col = RUST) => M.turned(x, z, [[.3, 0], [.3, .88], [.26, .9]], 10, col, K.steel, I);
  const flag = (M, x, z, h, col) => { M.bar([x, 0, z], [x, h, z], .08, STEEL); M.box(x + .05, x + 1.5, h - .95, h - .05, z - .012, z + .012, col, K.paint, [0, .2, 1], true); };
  /** A place in the world. Each piece stands on its own ground. */
  function site(q, at) {
    const M = WK.maker(), y = (x, z) => at.y(x, z), c = q.colour ? hex(q.colour) : RED, yaw = (q.h || 0) - Math.PI / 2, put = (x, z, a = yaw) => M.at(x, y(x, z), z, a);
    if (q.kind === 'camp') {
      put(q.x, q.z); sandbags(M, -5.2, -1.4, .2, 4); sandbags(M, 1.4, 5.2, .2, 4); M.bar([-1.4, 0, .2], [-1.4, 2.7, .2], .16, WOOD, K.wood); M.bar([1.4, 0, .2], [1.4, 2.7, .2], .16, WOOD, K.wood); M.bar([-1.6, 2.6, .2], [1.6, 2.6, .2], .14, WOOD, K.wood); M.box(-1.1, 1.1, 2.75, 3.3, .16, .24, c, K.paint, [0, .2, 1], true); flag(M, 5.4, .2, 6.2, c); drum(M, -6, .4); drum(M, -6.7, .1, OLIVE); drum(M, 3.2, 1.6);
      (q.posts || []).forEach((p, i) => { put(p.x, p.z, yaw + i * 1.3); if (i % 3 === 0) tent(M, 1.5, 1.9, 1.75, i % 2 ? CANVAS : c.map((v) => v * .45 + .12)); else if (i % 3 === 1) { sandbags(M, -1.6, 1.6, 1.1, 3); M.box(-.5, .5, 0, .5, -.9, -.3, OLIVE, K.steel, I); } else { drum(M, .9, .7); M.box(-1, .2, 0, .14, -.6, .6, WOOD, K.wood, I); M.box(-.8, 0, .14, .6, -.4, .4, CANVAS, K.paint, I); flag(M, -1.2, .9, 3.4, c); } });
    } else if (q.kind === 'home') {
      put(q.x, q.z); sandbags(M, -3.6, -1.1, -.6, 4); sandbags(M, 1.1, 3.6, -.6, 4); M.box(-3.2, -2.6, 0, 1.5, -1.6, -1, RUST, K.corrugated, I); M.box(2.5, 3.3, 0, 1.2, -1.7, -1, WOOD, K.wood, I); M.bar([-1.1, 0, -.6], [-1.1, 3.1, -.6], .14, WOOD, K.wood); M.bar([-1.1, 3, -.6], [.2, 3, -.6], .1, WOOD, K.wood); M.box(-.02, .26, 2.55, 2.95, -.74, -.46, [1, .72, .38], K.lamp, [1, 1, 1], true); M.box(-2.6, -1.3, 1.5, 2.2, -.62, -.58, WHITE, K.paint, I, true); drum(M, 3.9, -.4); flag(M, -3.9, -.6, 5, [.8, .76, .6]);
    } else if (q.kind === 'mast') {
      put(q.x, q.z, 0); const H = 26, w = 2.2; for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) M.bar([sx * w, 0, sz * w], [sx * .25, H, sz * .25], .14, STEEL); for (let i = 1; i < 9; i++) { const u = i / 9, r = w + (.25 - w) * u, r2 = w + (.25 - w) * (u - 1 / 9), hh = H * u, h0 = H * (u - 1 / 9); for (let k = 0; k < 4; k++) { const a = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k], b = [[1, -1], [-1, -1], [-1, 1], [1, 1]][k]; M.bar([a[0] * r, hh, a[1] * r], [b[0] * r, hh, b[1] * r], .07, STEEL); M.bar([a[0] * r2, h0, a[1] * r2], [b[0] * r, hh, b[1] * r], .06, i % 2 ? STEEL : RED.map((v) => v * .8)); } }
      M.bar([0, H, 0], [0, H + 5, 0], .08, RED); M.box(-.12, .12, H + 4.9, H + 5.15, -.12, .12, [1, .2, .1], K.lamp, [1, 1, 1], true);
      M.box(4, 8.4, 0, 2.6, -2, 1.6, [.42, .44, .4], K.concrete, I); M.box(3.8, 8.6, 2.6, 2.8, -2.2, 1.8, RUST, K.corrugated, I); M.box(5.6, 6.6, 0, 2, 1.6, 1.66, DARK, K.steel, I); M.box(9.2, 10.8, 0, 1, -.5, .5, OLIVE, K.steel, I); M.turned(10, 0, [[.1, 1], [.1, 1.9]], 6, DARK, K.steel, I); drum(M, 9.4, 1.4, RED);
    } else if (q.kind === 'pier') {
      put(q.x, q.z); M.box(-1.6, -.4, 0, 1, -.6, .6, WOOD, K.wood, I); M.box(-1.4, -.5, 1, 1.8, -.5, .4, WOOD, K.wood, I); M.box(.2, 1.3, 0, .9, -.5, .5, OLIVE, K.steel, I); M.bar([2.2, 0, 0], [2.2, 5.2, 0], .12, STEEL); M.box(2, 2.4, 5.2, 5.7, -.2, .2, [.4, 1, .6], K.lamp, [1, 1, 1], true); drum(M, -2.4, .3);
    }
    return M.mesh();
  }
  return { weapon, tracer, crate, flare, site, casing, chip, bottle };
});
