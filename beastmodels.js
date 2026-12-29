/* OZONE — THE BODIES OF THE ODD WILDLIFE (3.0): each animal of citybeasts.js is modelled here as a few round volumes that run into each other
 * (a barrel, a neck, four legs), and a skin is drawn over the whole: one smooth body with its own coat, not a set of sausages. What is too fine
 * for the skin (eyes, horns, whiskers, claws) is laid on after it.
 *   model(kind, h, far)            → { V, I, W, J } its skin and trimmings, along +x, feet at 0: V nine numbers a vertex (place, normal, colour), gloss
 *                                    in G; W which limb moves it and how far (part, weight); J the joints. Made once a kind and coat, then kept.
 *                                    far: a plainer one, for those that stand about the streets by the dozen (a quarter of the triangles)
 *   coats(kind), coatOf(kind, h)   how many coats it comes in, and which one h (0–1) has
 *   frames(kind, h)                → { stand, walk: [8 meshes] } for something that goes about: figures that face +z, in the furniture's vertices
 *   sculpt(prims, cell)            the skin itself: naive surface nets over a smooth union
 * Pure, no DOM or GL; tested in test/beastmodels.test.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneBeastModels = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rough = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  const soft = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c); let s = 0; for (let q = 0; q < 8; q++) s += rough(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)) * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? w : 1 - w); return s; };

  /* ------------------------------------------------------------------------------------------------ the skin */
  /** How far p is from one volume: a limb from a to b, ra and rb thick, squeezed by s (x, y, z) about its own middle line. */
  function away(q, x, y, z) {
    const s = q.s, ax = q.a[0], ay = q.a[1], az = q.a[2], bx = q.b[0] - ax, by = q.b[1] - ay, bz = q.b[2] - az, l = bx * bx + by * by + bz * bz, t = l ? clamp(((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l, 0, 1) : 0;
    const dx = x - ax - bx * t, dy = y - ay - by * t, dz = z - az - bz * t, r = q.ra + (q.rb - q.ra) * t; if (!s) return Math.sqrt(dx * dx + dy * dy + dz * dz) - r; return (Math.sqrt((dx / s[0]) ** 2 + (dy / s[1]) ** 2 + (dz / s[2]) ** 2) - r) * Math.min(s[0], s[1], s[2]);
  }
  /** One skin over all the volumes. → { P places, N normals, I triangles } */
  function sculpt(prims, cell) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], box = prims.map((q) => { const s = q.s || [1, 1, 1], r = Math.max(q.ra, q.rb), m = q.k + cell * 2; return [0, 1, 2].map((i) => [Math.min(q.a[i], q.b[i]) - r * s[i] - m, Math.max(q.a[i], q.b[i]) + r * s[i] + m]); });
    for (const b of box) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b[i][0]); hi[i] = Math.max(hi[i], b[i][1]); }
    const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1e3), at = (i, j, k) => i + nx * (j + ny * k);
    prims.forEach((q, m) => {
      const b = box[m], r = b.map(([a, c], i) => [Math.max(0, Math.floor((a - lo[i]) / cell)), Math.min(n[i] - 1, Math.ceil((c - lo[i]) / cell))]), k = q.k;
      for (let w = r[2][0]; w <= r[2][1]; w++) for (let v = r[1][0]; v <= r[1][1]; v++) for (let u = r[0][0]; u <= r[0][1]; u++) { const c = at(u, v, w), d = away(q, lo[0] + u * cell, lo[1] + v * cell, lo[2] + w * cell), f = F[c], h = k ? Math.max(0, k - Math.abs(f - d)) / k : 0; F[c] = Math.min(f, d) - h * h * k * .25; }
    });
    const P = [], N = [], I = [], id = new Int32Array(F.length).fill(-1), C = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = at(i, j, k); let inn = 0; for (let q = 0; q < 8; q++) if (F[c + C[q]] < 0) inn++; if (!inn || inn === 8) continue; let x = 0, y = 0, z = 0, m = 0;
      for (const [a, b] of E) { const fa = F[c + C[a]], fb = F[c + C[b]]; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++; }
      x /= m; y /= m; z /= m; let gx = 0, gy = 0, gz = 0; for (let q = 0; q < 8; q++) { const f = F[c + C[q]], wx = q & 1 ? x : 1 - x, wy = q & 2 ? y : 1 - y, wz = q & 4 ? z : 1 - z; gx += (q & 1 ? 1 : -1) * f * wy * wz; gy += (q & 2 ? 1 : -1) * f * wx * wz; gz += (q & 4 ? 1 : -1) * f * wx * wy; }
      const l = Math.hypot(gx, gy, gz) || 1; id[c] = P.length / 3; P.push(lo[0] + (i + x) * cell, lo[1] + (j + y) * cell, lo[2] + (k + z) * cell); N.push(gx / l, gy / l, gz / l);
    }
    const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const c = at(i, j, k), f = F[c] < 0;
      if (f !== F[c + 1] < 0) quad(id[c], id[c - nx], id[c - nx - nx * ny], id[c - nx * ny], !f); if (f !== F[c + nx] < 0) quad(id[c], id[c - nx * ny], id[c - 1 - nx * ny], id[c - 1], !f); if (f !== F[c + nx * ny] < 0) quad(id[c], id[c - 1], id[c - 1 - nx], id[c - nx], !f); }
    return { P, N, I };
  }

  /* ------------------------------------------------------------------------------------------------ what an animal is made of */
  /** A sheet to model on. b: volumes under the skin; d: things laid on it. Parts: 0 the trunk, 1–4 the legs (left front, right front, left back, right back), 5 the head, 6 the tail. */
  function clay() {
    const S = { b: [], d: [], J: {}, gloss: .06 };
    S.put = (a, b, ra, rb, c, o = {}) => { S.b.push({ a, b, ra, rb, c, k: o.k ?? .06, s: o.s || null, part: o.part || 0 }); return S; };
    S.lay = (a, b, ra, rb, c, o = {}) => { S.d.push({ a, b, ra, rb, c, part: o.part ?? 5, shine: o.shine ?? .1, s: o.s || null }); return S; };
    /** A leg on each side: hip, knee and foot as [x, y, z], thick there; foot: what it stands on. */
    S.legs = (front, P, R, c, foot, o = {}) => { for (const e of [-1, 1]) { const part = (front ? 1 : 3) + (e > 0 ? 1 : 0), [h, k, f] = P.map(([x, y, z]) => [x, y, z * e]); S.put(h, k, R[0], R[1], c, { k: o.k ?? .05, part, s: o.s }); S.put(k, f, R[1], R[2], o.low || c, { k: .02, part }); if (foot) S.put([f[0] - foot.back, foot.y, f[2]], [f[0] + foot.on, foot.y, f[2] + (foot.out || 0) * e], foot.r, foot.r * (foot.toe ?? .85), foot.c || o.low || c, { k: .015, part, s: foot.s }); S.J[part] = { hip: h, knee: k }; } return S; };
    S.head = (p) => { S.J[5] = { hip: p }; return S; }; S.tail = (p) => { S.J[6] = { hip: p }; return S; };
    /** Both eyes, with the light in them; iris: a coloured ring behind the black. */
    S.eyes = (x, y, z, r, iris) => { for (const e of [-1, 1]) { if (iris) S.lay([x, y, z * e], [x, y, z * e], r, r, iris, { shine: .9 }); const f = iris ? .62 : 1; S.lay([x + r * .42 * (iris ? 1 : 0), y, e * (z + r * (iris ? .42 : 0))], [x + r * .43 * (iris ? 1 : 0), y, e * (z + r * (iris ? .43 : .1))], r * f, r * f, BLACK, { shine: .95 }); S.lay([x + r * .55, y + r * .5, e * (z + r * .72)], [x + r * .56, y + r * .5, e * (z + r * .73)], r * .2, r * .2, [1, 1, 1], { shine: .9 }); } return S; };
    S.pair = (f) => { for (const e of [-1, 1]) f(e); return S; };
    return S;
  }
  const BLACK = [.018, .018, .02], WHITE = [.9, .88, .82], PINK = [.78, .47, .45], HORN = [.46, .4, .31];
  /* Coats: each a set of colours. paint(p, n, c, h) has the last word on a place of the skin. */
  const M = {
    goat: { cell: .027, coats: [{ c: [.84, .81, .74], d: [.7, .64, .55] }, { c: [.42, .27, .17], d: [.1, .08, .07], face: 1 }, { c: [.12, .115, .115], d: [.3, .27, .25], belt: 1 }, { c: [.62, .52, .4], d: [.2, .15, .11], face: 1 }],
      make(S, C) {
        S.put([.24, .63, 0], [-.28, .64, 0], .185, .18, C.c).put([.05, .55, 0], [-.18, .555, 0], .16, .165, C.c, { s: [1, 1, 1.12] }).put([.3, .62, 0], [.31, .56, 0], .12, .1, C.c); S.put([.28, .72, 0], [.5, .95, 0], .125, .08, C.c, { part: 5, k: .09 }).put([.49, .99, 0], [.62, .955, 0], .084, .068, C.c, { part: 5 }).put([.64, .94, 0], [.755, .885, 0], .058, .05, C.c, { part: 5, k: .04 });
        S.legs(true, [[.25, .52, .1], [.265, .28, .1], [.25, .07, .1]], [.075, .038, .03], C.c, { y: .035, r: .036, back: .005, on: .025, c: [.1, .09, .08] }, { low: C.d }).legs(false, [[-.29, .57, .095], [-.36, .3, .1], [-.32, .07, .1]], [.115, .042, .031], C.c, { y: .035, r: .036, back: .005, on: .025, c: [.1, .09, .08] }, { low: C.d });
        S.put([-.44, .74, 0], [-.53, .86, 0], .036, .022, C.d, { part: 6, k: .03 }); S.head([.3, .74, 0]).tail([-.42, .72, 0]).eyes(.605, .99, .066, .017, [.75, .55, .16]);
        S.pair((e) => { const H = [[.5, 1.05, .035], [.44, 1.15, .055], [.35, 1.2, .085], [.25, 1.18, .115], [.19, 1.1, .135]]; for (let i = 1; i < H.length; i++) S.lay([H[i - 1][0], H[i - 1][1], H[i - 1][2] * e], [H[i][0], H[i][1], H[i][2] * e], .034 - i * .0055, .029 - i * .0055, i % 2 ? HORN : HORN.map((v) => v * .8), { shine: .35 }); S.put([.5, 1.0, .07 * e], [.45, .955, .2 * e], .026, .016, C.c, { part: 5, k: .02, s: [1.3, 1.3, 1] }); S.lay([.79, .9, .022 * e], [.795, .898, .024 * e], .009, .008, BLACK); });
        S.put([.7, .84, 0], [.67, .7, 0], .03, .01, C.d, { part: 5, k: .02 }).lay([.745, .855, -.03], [.745, .855, .03], .005, .005, [.12, .08, .07]);
      },
      paint(p, n, c, h, C) { if (C.belt && Math.abs(p[0] + .02) < .13 && p[1] > .3) return WHITE; if (C.face && p[0] > .5 && Math.abs(p[2]) < .03 && p[1] > .85) return mix(c, WHITE, .75); return p[1] < .5 && n[1] < -.2 ? mix(c, C.d, .4) : c; } },
    capybara: { cell: .026, coats: [{ c: [.42, .265, .145], d: [.24, .155, .1] }, { c: [.52, .35, .2], d: [.3, .2, .12] }, { c: [.33, .21, .13], d: [.17, .11, .08] }],
      make(S, C, h) {
        S.put([-.3, .37, 0], [.2, .39, 0], .235, .205, C.c, { s: [1, 1, 1.02] }).put([-.4, .33, 0], [-.42, .32, 0], .18, .17, C.c); S.put([.24, .43, 0], [.44, .5, 0], .175, .135, C.c, { part: 5, k: .1 }).put([.46, .52, 0], [.66, .49, 0], .118, .1, C.c, { part: 5 }).put([.68, .47, 0], [.7, .44, 0], .088, .072, C.d, { part: 5, k: .05 });
        const foot = { y: .035, r: .034, back: .01, on: .07, c: C.d }; S.legs(true, [[.2, .28, .13], [.23, .15, .135], [.22, .06, .135]], [.08, .05, .036], C.c, foot, { low: C.d }).legs(false, [[-.34, .3, .13], [-.4, .15, .15], [-.35, .06, .15]], [.12, .055, .038], C.c, foot, { low: C.d });
        S.head([.25, .42, 0]).eyes(.56, .61, .083, .017); S.pair((e) => { S.put([.44, .62, .085 * e], [.41, .665, .1 * e], .032, .024, C.d, { part: 5, k: .015, s: [1, 1, .7] }); S.lay([.765, .5, .03 * e], [.77, .497, .032 * e], .012, .01, BLACK); for (let i = 0; i < 3; i++) S.lay([.7, .47 + i * .014, .07 * e], [.74, .46 + i * .025, .15 * e], .002, .001, [.1, .08, .06]); }); S.lay([.74, .415, -.045], [.74, .415, .045], .006, .006, [.1, .06, .05]);
        if (h % .1 < .035) S.lay([.47, .685, 0], [.47, .687, 0], .055, .055, [.95, .5, .08], { shine: .4 }).lay([.47, .735, 0], [.48, .76, .01], .011, .006, [.2, .36, .12]); // an orange, balanced
      },
      paint(p, n, c, h, C) { return n[1] < -.3 ? mix(c, [.6, .45, .28], .35) : c; }, fur: .3 },
    platypus: { cell: .0175, coats: [{ c: [.25, .155, .095], d: [.16, .1, .07] }, { c: [.32, .2, .12], d: [.2, .125, .08] }, { c: [.17, .12, .095], d: [.1, .075, .06] }], bill: [.17, .165, .18],
      make(S, C) {
        const B = this.bill; S.gloss = .32; S.put([-.2, .135, 0], [.12, .14, 0], .13, .108, C.c, { s: [1, .82, 1.05] }).put([.14, .15, 0], [.25, .165, 0], .098, .078, C.c, { part: 5, s: [1, .92, 1] }).put([-.3, .11, 0], [-.56, .085, 0], .095, .07, C.d, { part: 6, k: .06, s: [1, .32, 1.1] });
        S.put([.29, .15, 0], [.43, .135, 0], .05, .082, B, { part: 5, k: .02, s: [1, .26, 1] }).put([.285, .165, 0], [.3, .165, 0], .062, .055, B, { part: 5, k: .012, s: [.5, .7, 1.1] });
        S.J[1] = { hip: [.1, .08, -.1], knee: [.13, .05, -.17] }; S.J[2] = { hip: [.1, .08, .1], knee: [.13, .05, .17] }; S.J[3] = { hip: [-.2, .08, -.1], knee: [-.2, .05, -.17] }; S.J[4] = { hip: [-.2, .08, .1], knee: [-.2, .05, .17] };
        S.pair((e) => { for (const [x, q] of [[.1, 1], [-.2, 3]]) { const part = q + (e > 0 ? 1 : 0); S.put([x, .08, .1 * e], [x + .04, .045, .18 * e], .045, .03, C.d, { part, k: .02 }).put([x + .05, .022, .2 * e], [x + .1, .018, .235 * e], .05, .055, B, { part, k: .012, s: [1, .26, 1] }); for (let i = 0; i < 4; i++) S.lay([x + .13 + .01 * i, .02, (.19 + i * .028) * e], [x + .165 + .008 * i, .012, (.195 + i * .034) * e], .006, .002, [.75, .7, .6], { part }); } S.lay([.44, .16, .022 * e], [.442, .161, .022 * e], .007, .007, BLACK); });
        S.head([.12, .14, 0]).tail([-.28, .11, 0]).eyes(.262, .212, .05, .013);
      },
      paint(p, n, c, h, C) { if (p[0] > .28 || c === this.bill) return c; if (Math.hypot(p[0] - .255, p[1] - .19, Math.abs(p[2]) - .062) < .02) return [.75, .62, .42]; return n[1] < -.25 ? mix(c, [.6, .45, .28], .55) : c; }, fur: .22 },
    axolotl: { cell: .0165, coats: [{ c: [.95, .66, .68], g: [.86, .2, .34] }, { c: [.93, .74, .5], g: [.88, .32, .2] }, { c: [.2, .2, .23], g: [.46, .16, .3], spots: 1 }, { c: [.9, .84, .84], g: [.92, .3, .42] }],
      make(S, C) {
        const fin = C.c.map((v) => Math.min(1, v * 1.07)); S.gloss = .72; S.put([-.18, .13, 0], [.14, .14, 0], .095, .1, C.c).put([.24, .155, 0], [.36, .15, 0], .13, .108, C.c, { part: 5, k: .07, s: [1, .74, 1.12] }).put([-.24, .13, 0], [-.6, .1, 0], .075, .018, C.c, { part: 6, k: .06, s: [1, 1.25, .75] }).put([-.1, .22, 0], [-.52, .15, 0], .04, .05, fin, { part: 6, k: .02, s: [1, 1.1, .22] });
        S.J[1] = { hip: [.1, .1, -.08], knee: [.13, .06, -.14] }; S.J[2] = { hip: [.1, .1, .08], knee: [.13, .06, .14] }; S.J[3] = { hip: [-.17, .1, -.08], knee: [-.15, .06, -.14] }; S.J[4] = { hip: [-.17, .1, .08], knee: [-.15, .06, .14] };
        S.pair((e) => { for (const [x, q] of [[.1, 1], [-.17, 3]]) { const part = q + (e > 0 ? 1 : 0); S.put([x, .1, .075 * e], [x + .03, .055, .15 * e], .034, .024, C.c, { part, k: .02 }).put([x + .03, .055, .15 * e], [x + .055, .022, .185 * e], .023, .022, C.c, { part, k: .01 }); for (let i = 0; i < 4; i++) S.lay([x + .055, .02, .185 * e], [x + .075 + .022 * Math.cos(i * .7), .012, (.185 + .018 * i) * e], .009, .006, C.c, { part, shine: .7 }); }
          for (let i = 0; i < 3; i++) { const a = [.23 - i * .035, .215 - i * .03, .115 * e], b = [.13 - i * .06, .39 - i * .1, (.25 + i * .035) * e], q = mix(a, b, .5); q[1] += .02; S.lay(a, q, .017, .013, C.g, { shine: .6 }).lay(q, b, .013, .007, C.g, { shine: .6 }); for (let k = 1; k < 8; k++) { const p = k < 4 ? mix(a, q, k / 4) : mix(q, b, (k - 4) / 4); for (const v of [-1, 1]) S.lay(p, [p[0] - .035 + .02 * v, p[1] + .028 * v, p[2] + .02 * e], .007, .003, C.g, { shine: .6 }); } } });
        S.head([.18, .14, 0]).tail([-.24, .13, 0]).eyes(.375, .195, .112, .016); const m = (t) => [.468 - .05 * t * t * 1.6, .128 + .022 * t * t, t * .088]; for (let i = -4; i < 4; i++) S.lay(m(i / 4), m((i + 1) / 4), .006, .006, C.c.map((v) => v * .45), { shine: .5 });
      },
      paint(p, n, c, h, C) { if (C.spots && soft(p[0] * 26, p[1] * 26, p[2] * 26) > .66) return [.55, .5, .28]; return mix(c, [1, .86, .84], C.spots ? 0 : clamp(-n[1], 0, 1) * .4); }, fur: .04 },
    dog: { cell: .024, coats: [{ c: [.72, .48, .24], d: [.86, .72, .5] }, { c: [.07, .065, .065], d: [.88, .86, .82], collie: 1 }, { c: [.34, .2, .11], d: [.5, .33, .2] }, { c: [.83, .76, .62], d: [.93, .9, .82] }, { c: [.5, .3, .15], d: [.9, .88, .83], collie: 1 }],
      make(S, C) {
        S.put([.2, .47, 0], [-.04, .47, 0], .15, .135, C.c).put([-.04, .48, 0], [-.27, .5, 0], .125, .118, C.c); S.put([.22, .55, 0], [.34, .72, 0], .11, .085, C.c, { part: 5, k: .08 }).put([.35, .77, 0], [.42, .765, 0], .092, .08, C.c, { part: 5 }).put([.45, .735, 0], [.565, .715, 0], .056, .042, C.c, { part: 5, k: .035 });
        const f = { y: .03, r: .034, back: .005, on: .04, s: [1, .85, 1] }; S.legs(true, [[.21, .42, .085], [.2, .23, .09], [.21, .06, .09]], [.065, .036, .028], C.c, f).legs(false, [[-.26, .44, .085], [-.31, .21, .09], [-.28, .06, .09]], [.095, .034, .027], C.c, f);
        S.put([-.37, .54, 0], [-.5, .68, 0], .034, .042, C.c, { part: 6, k: .03 }).put([-.5, .68, 0], [-.57, .82, 0], .044, .014, C.d, { part: 6, k: .02 }); S.head([.22, .55, 0]).tail([-.36, .53, 0]).eyes(.452, .79, .05, .015, [.35, .19, .07]);
        S.pair((e) => S.put([.35, .83, .075 * e], [.36, .7, .115 * e], .034, .03, C.c.map((v) => v * .75), { part: 5, k: .012, s: [1.15, 1, .5] })); S.lay([.602, .73, 0], [.605, .732, 0], .021, .02, BLACK, { shine: .7 }).lay([.52, .672, -.028], [.52, .672, .028], .007, .007, [.12, .06, .05]).lay([.52, .672, 0], [.575, .645, 0], .016, .02, [.86, .4, .42], { shine: .6, s: [1, .35, 1] });
        S.pair((e) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI, b = (i + 1) / 8 * Math.PI, q = (t) => [.27 - .02 * Math.cos(t), .625 + .098 * Math.cos(t) * .9, .096 * Math.sin(t) * e]; S.lay(q(a), q(b), .014, .014, [.7, .1, .1], { shine: .4 }); } }); S.lay([.365, .565, 0], [.367, .56, 0], .02, .02, [.9, .7, .2], { shine: .9 });
      },
      paint(p, n, c, h, C) { if (!C.collie) return n[1] < -.2 || p[0] > .5 ? mix(c, C.d, .6) : c; if (p[0] > .1 && p[0] < .3 && p[1] > .3 && p[1] < .66 && n[0] > -.7) return C.d; if (p[1] < .17 || p[0] > .47 || p[0] > .36 && Math.abs(p[2]) < .018) return C.d; return n[1] < -.4 ? C.d : c; } },
    cat: { cell: .0145, coats: [{ c: [.68, .37, .13], d: [.45, .2, .06], w: [.88, .76, .6], tabby: 1, eye: [.62, .68, .16] }, { c: [.05, .048, .052], d: [.03, .03, .03], w: [.05, .048, .052], eye: [.85, .7, .1] }, { c: [.4, .37, .33], d: [.1, .09, .08], w: [.85, .82, .76], tabby: 1, eye: [.4, .65, .25] }, { c: [.86, .83, .76], d: [.2, .13, .09], w: [.9, .88, .82], points: 1, eye: [.25, .5, .85] }],
      make(S, C) {
        S.put([.12, .25, 0], [-.13, .255, 0], .074, .078, C.c).put([-.02, .235, 0], [-.1, .235, 0], .074, .078, C.c); S.put([.13, .28, 0], [.18, .335, 0], .056, .05, C.c, { part: 5, k: .04 }).put([.195, .365, 0], [.215, .362, 0], .064, .058, C.c, { part: 5, k: .04, s: [1, .92, 1.08] }).put([.255, .345, 0], [.265, .342, 0], .03, .026, C.w, { part: 5, k: .02, s: [1, .8, 1.2] });
        const f = { y: .017, r: .018, back: .002, on: .022, s: [1, .85, 1], c: C.w }; S.legs(true, [[.115, .22, .04], [.11, .12, .042], [.12, .035, .042]], [.034, .02, .017], C.c, f, { k: .03 }).legs(false, [[-.13, .235, .042], [-.165, .115, .046], [-.14, .035, .046]], [.056, .02, .0165], C.c, f, { k: .03 });
        const T = [[-.19, .28], [-.27, .3], [-.32, .38], [-.33, .48], [-.29, .55]]; for (let i = 1; i < T.length; i++) S.put([...T[i - 1], 0], [...T[i], 0], .02, .018, C.points ? C.d : C.c, { part: 6, k: .015 });
        S.head([.13, .28, 0]).tail([-.18, .28, 0]).eyes(.255, .375, .031, .0125, C.eye); S.pair((e) => { S.put([.185, .41, .038 * e], [.18, .452, .05 * e], .024, .006, C.points ? C.d : C.c, { part: 5, k: .008, s: [.6, 1, 1] }); S.lay([.195, .413, .039 * e], [.189, .445, .048 * e], .013, .003, PINK, { s: [.5, 1, 1] }); for (let i = 0; i < 3; i++) S.lay([.275, .341 + i * .005, .018 * e], [.26, .325 + i * .02, .1 * e], .0014, .0008, [.9, .9, .9]); }); S.lay([.29, .352, 0], [.292, .351, 0], .008, .007, PINK, { shine: .5 });
      },
      paint(p, n, c, h, C) { if (C.points && p[1] < .09) return C.d; if (C.points && p[0] > .235) return mix(c, C.d, .6); if (n[1] < -.35 && p[1] > .12 || p[0] > .1 && p[0] < .2 && n[0] > .55 && p[1] < .32) return C.w; if (C.tabby) { const v = Math.sin((p[0] + .25 * p[1]) * 118 + 2.4 * soft(p[0] * 12, p[1] * 12, p[2] * 9)); if (v > .3 && c === C.c) return mix(c, C.d, .8); } return c; } },
    raccoon: { cell: .0185, coats: [{ c: [.36, .34, .32], d: [.07, .065, .065], w: [.84, .81, .75] }, { c: [.45, .37, .28], d: [.09, .07, .06], w: [.86, .8, .7] }],
      make(S, C) {
        S.put([.12, .25, 0], [-.18, .27, 0], .115, .145, C.c).put([-.02, .32, 0], [-.14, .33, 0], .1, .11, C.c); S.put([.15, .28, 0], [.22, .32, 0], .1, .085, C.c, { part: 5, k: .06 }).put([.25, .335, 0], [.275, .33, 0], .096, .082, C.c, { part: 5, s: [1, .86, 1.12] }).put([.32, .305, 0], [.4, .285, 0], .044, .026, C.w, { part: 5, k: .035 });
        const f = { y: .02, r: .02, back: .015, on: .05, s: [1, .8, 1], c: C.d }; S.legs(true, [[.13, .2, .07], [.14, .11, .075], [.14, .04, .078]], [.05, .03, .022], C.c, f, { low: C.d }).legs(false, [[-.19, .22, .08], [-.23, .1, .09], [-.2, .04, .09]], [.085, .034, .024], C.c, f, { low: C.d });
        S.put([-.3, .27, 0], [-.44, .24, 0], .055, .078, C.c, { part: 6, k: .04 }).put([-.44, .24, 0], [-.6, .3, 0], .076, .03, C.c, { part: 6, k: .03 }); S.head([.15, .28, 0]).tail([-.28, .27, 0]).eyes(.33, .345, .046, .0155);
        S.pair((e) => { S.put([.235, .405, .07 * e], [.23, .44, .082 * e], .032, .02, C.c, { part: 5, k: .012, s: [.6, 1, 1] }); S.lay([.248, .408, .07 * e], [.243, .435, .08 * e], .018, .01, C.w, { s: [.5, 1, 1] }); for (let i = 0; i < 3; i++) S.lay([.38, .285 + i * .005, .022 * e], [.37, .262 + i * .02, .11 * e], .0018, .001, [.9, .9, .9]); }); S.lay([.422, .292, 0], [.424, .291, 0], .016, .014, BLACK, { shine: .75 });
      },
      paint(p, n, c, h, C) { if (p[0] < -.3) return Math.sin((p[0] + .3) * 66) < -.05 || p[0] < -.58 ? C.d : mix(c, C.w, .35); if (p[0] > .2 && p[1] > .22) { const y = p[1] - .345, z = Math.abs(p[2]); if (z > .018 && Math.abs(y + (z - .05) * .5) < .026 && n[0] > -.1) return C.d; if (n[0] > .1 && y > .02 && y < .055 || n[0] > .1 && y < -.03) return C.w; } return n[1] < -.3 && p[1] > .1 ? mix(c, C.d, .4) : c; }, fur: .34 },
    goose: { cell: .0205, two: true, coats: [{ c: [.36, .29, .22], d: [.03, .03, .032], w: [.86, .84, .78] }, { c: [.88, .87, .83], d: [.88, .87, .83], w: [.92, .91, .88], bill: [.92, .48, .1] }],
      make(S, C) {
        const B = C.bill || BLACK; S.put([.1, .37, 0], [-.16, .39, 0], .148, .13, C.c, { s: [1, .95, 1] }).put([-.16, .4, 0], [-.36, .44, 0], .1, .03, C.c, { k: .07, s: [1, .75, 1] }); const N = [[.17, .44], [.255, .55], [.25, .68], [.27, .79], [.31, .85]]; for (let i = 1; i < N.length; i++) S.put([...N[i - 1], 0], [...N[i], 0], [.08, .054, .042, .04][i - 1], [.054, .042, .04, .046][i - 1], C.d, { part: 5, k: i === 1 ? .06 : .02 });
        S.put([.315, .855, 0], [.34, .853, 0], .05, .042, C.d, { part: 5, k: .02 }).put([.375, .845, 0], [.44, .83, 0], .026, .017, B, { part: 5, k: .012, s: [1, .75, 1.15] });
        S.pair((e) => { const part = e < 0 ? 1 : 2; S.put([.08, .43, .125 * e], [-.24, .45, .1 * e], .075, .025, C.c.map((v) => v * .86), { k: .02, s: [1, 1, .42] }).put([-.02, .25, .07 * e], [-.01, .03, .075 * e], .042, .0235, C.bill ? B : [.08, .07, .06], { part, k: .03 }).put([-.03, .014, .075 * e], [.06, .02, .085 * e], .022, .05, C.bill ? B : [.08, .07, .06], { part, k: .015, s: [1, .42, 1] }); S.J[part] = { hip: [-.02, .26, .07 * e], knee: [-.015, .14, .075 * e] }; });
        S.head([.17, .44, 0]).eyes(.345, .868, .036, .009, C.bill ? [.2, .3, .6] : null);
      },
      paint(p, n, c, h, C) { if (C.bill) return p[0] < -.2 ? mix(c, [.6, .6, .62], .3) : c; if (p[0] > .27 && p[0] < .345 && p[1] > .79 && Math.abs(p[2]) > .014 && p[1] < .868) return C.w; if (c === C.d || p[1] > .55) return c; if (p[0] < -.24 && n[1] < .2 || p[0] < -.05 && n[1] < -.4) return C.w; if (p[0] > .1 && n[0] > .2) return mix(c, C.w, .5); return Math.sin(p[0] * 95 + Math.abs(p[2]) * 30) > .5 ? mix(c, C.w, .28) : c; }, fur: .12 },
    skunk: { cell: .0175, coats: [{ c: [.035, .034, .038], d: [.92, .91, .88] }, { c: [.06, .045, .04], d: [.93, .89, .78] }],
      make(S, C) {
        S.put([.12, .18, 0], [-.15, .2, 0], .085, .11, C.c); S.put([.14, .2, 0], [.21, .215, 0], .074, .058, C.c, { part: 5, k: .05 }).put([.23, .215, 0], [.33, .19, 0], .05, .022, C.c, { part: 5, k: .035 });
        const f = { y: .016, r: .018, back: .01, on: .035, s: [1, .8, 1] }; S.legs(true, [[.12, .14, .055], [.13, .08, .06], [.13, .03, .062]], [.04, .024, .019], C.c, f, { k: .03 }).legs(false, [[-.16, .15, .065], [-.19, .08, .07], [-.17, .03, .07]], [.062, .027, .02], C.c, f, { k: .03 });
        S.put([-.25, .23, 0], [-.33, .36, 0], .05, .09, C.c, { part: 6, k: .04 }).put([-.33, .36, 0], [-.3, .56, 0], .1, .085, C.c, { part: 6, k: .04 }).put([-.3, .56, 0], [-.18, .66, 0], .085, .045, C.d, { part: 6, k: .04 }); S.head([.13, .2, 0]).tail([-.24, .22, 0]).eyes(.262, .228, .034, .01);
        S.pair((e) => S.put([.195, .262, .045 * e], [.19, .272, .05 * e], .019, .016, C.c, { part: 5, k: .008, s: [.6, 1, 1] })); S.lay([.35, .19, 0], [.352, .19, 0], .012, .011, [.12, .07, .07], { shine: .7 });
      },
      paint(p, n, c, h, C) { const z = Math.abs(p[2]); if (p[0] < -.22) return p[1] > .3 && (z > .03 && z < .075 || p[1] > .62) ? C.d : c; if (p[0] > .2) return z < .009 && n[1] > 0 ? C.d : c; return n[1] > .15 && (p[0] > .08 ? z < .05 : z > .022 && z < .085) ? C.d : c; }, fur: .3 },
    moose: { cell: .052, coats: [{ c: [.21, .135, .085], d: [.4, .33, .25] }, { c: [.14, .095, .07], d: [.34, .28, .22] }], 
      make(S, C) {
        S.put([.5, 1.45, 0], [-.55, 1.38, 0], .34, .29, C.c, { k: .12 }).put([.42, 1.72, 0], [.2, 1.66, 0], .16, .14, C.c, { k: .18 }).put([.05, 1.28, 0], [-.3, 1.3, 0], .3, .27, C.c, { k: .12 }); S.put([.65, 1.58, 0], [.98, 1.78, 0], .22, .16, C.c, { part: 5, k: .16 }).put([1.02, 1.84, 0], [1.24, 1.72, 0], .15, .125, C.c, { part: 5, k: .08 }).put([1.26, 1.7, 0], [1.5, 1.5, 0], .115, .115, C.c, { part: 5, k: .08 }).put([1.52, 1.47, 0], [1.54, 1.43, 0], .11, .1, C.d.map((v) => v * .6), { part: 5, k: .05 }).put([.93, 1.55, 0], [.95, 1.3, 0], .06, .025, C.c, { part: 5, k: .08 });
        const f = { y: .06, r: .062, back: .01, on: .05, c: [.05, .045, .04] }; S.legs(true, [[.45, 1.22, .19], [.47, .66, .19], [.45, .12, .19]], [.16, .07, .058], C.c, f, { low: C.d, k: .1 }).legs(false, [[-.6, 1.25, .18], [-.72, .66, .2], [-.64, .12, .2]], [.21, .075, .058], C.c, f, { low: C.d, k: .1 });
        S.put([-.84, 1.42, 0], [-.9, 1.3, 0], .055, .03, C.c, { part: 6, k: .05 }); S.head([.66, 1.58, 0]).tail([-.82, 1.44, 0]).eyes(1.16, 1.84, .125, .024);
        S.pair((e) => { S.put([.96, 1.94, .1 * e], [.88, 2.04, .24 * e], .058, .028, C.c, { part: 5, k: .03, s: [.7, 1, 1] }); S.lay([1.61, 1.5, .055 * e], [1.615, 1.49, .058 * e], .026, .02, BLACK);
          const O = (x, y, z) => [x, y, z * e], A = [.52, .42, .3], B = [.72, .62, .47]; S.lay(O(1.03, 1.97, .08), O(1.0, 2.05, .3), .042, .04, A, { shine: .25 }).lay(O(1.0, 2.05, .3), O(.93, 2.22, .58), .05, .15, A, { shine: .25, s: [.5, .8, 1] }).lay(O(.93, 2.22, .58), O(.78, 2.42, .74), .15, .17, A, { shine: .25, s: [.4, 1, .9] });
          for (const [a, b] of [[[1.0, 2.12, .4], [1.22, 2.28, .5]], [[1.0, 2.1, .36], [1.24, 2.16, .4]], [[.95, 2.24, .68], [1.05, 2.44, .86]], [[.9, 2.3, .74], [.95, 2.56, .92]], [[.82, 2.44, .78], [.82, 2.7, .92]], [[.76, 2.5, .72], [.68, 2.74, .8]], [[.7, 2.46, .64], [.55, 2.66, .66]]]) S.lay(O(...a), O(...b), .036, .012, B, { shine: .3 }); });
      },
      paint(p, n, c, h, C) { return c; }, fur: .24 },
    llama: { cell: .033, coats: [{ c: [.86, .8, .68], d: [.78, .7, .56] }, { c: [.46, .28, .15], d: [.2, .12, .08], w: 1 }, { c: [.18, .15, .14], d: [.1, .09, .09] }, { c: [.7, .5, .3], d: [.88, .82, .72], w: 1 }],
      make(S, C) {
        S.put([.3, .92, 0], [-.36, .93, 0], .235, .235, C.c, { k: .1 }).put([-.1, 1.0, 0], [-.3, .98, 0], .2, .2, C.c); S.put([.36, 1.02, 0], [.52, 1.32, 0], .165, .125, C.c, { part: 5, k: .12 }).put([.52, 1.32, 0], [.56, 1.6, 0], .125, .105, C.c, { part: 5, k: .06 }).put([.575, 1.7, 0], [.63, 1.7, 0], .105, .085, C.c, { part: 5, k: .05 }).put([.67, 1.675, 0], [.79, 1.64, 0], .062, .05, C.d, { part: 5, k: .035 }).put([.55, 1.79, 0], [.57, 1.8, 0], .07, .055, C.c, { part: 5, k: .03 });
        const f = { y: .04, r: .042, back: .005, on: .045, c: [.12, .1, .09] }; S.legs(true, [[.3, .8, .13], [.31, .42, .13], [.3, .08, .13]], [.125, .05, .042], C.c, f, { low: C.d, k: .07 }).legs(false, [[-.37, .82, .13], [-.44, .42, .14], [-.39, .08, .14]], [.15, .053, .042], C.c, f, { low: C.d, k: .07 });
        S.put([-.58, 1.02, 0], [-.68, .9, 0], .075, .05, C.c, { part: 6, k: .05 }); S.head([.36, 1.04, 0]).tail([-.56, 1.02, 0]).eyes(.655, 1.735, .07, .0185);
        S.pair((e) => { const E = [[.55, 1.78, .06], [.54, 1.88, .085], [.575, 1.965, .07]]; for (let i = 1; i < 3; i++) S.put([E[i - 1][0], E[i - 1][1], E[i - 1][2] * e], [E[i][0], E[i][1], E[i][2] * e], i > 1 ? .032 : .036, i > 1 ? .012 : .032, C.c, { part: 5, k: .015, s: [.8, 1, 1] }); S.lay([.835, 1.655, .018 * e], [.838, 1.652, .02 * e], .009, .008, BLACK); for (let i = 0; i < 3; i++) S.lay([.67 + i * .008, 1.752, .076 * e], [.69 + i * .012, 1.765, .092 * e], .003, .001, BLACK); }); S.lay([.835, 1.62, -.03], [.835, 1.62, .03], .005, .005, [.15, .1, .09]);
      },
      paint(p, n, c, h, C) { const v = soft(p[0] * 17, p[1] * 17, p[2] * 17); if (C.w && p[1] > .45 && soft(p[0] * 2.6 + 3, p[1] * 2.6, p[2] * 2.6) > .56) return mix(WHITE, C.c, .1); return p[1] > .55 && p[1] < 1.6 ? c.map((q) => q * (.8 + .36 * v)) : c; }, wool: .022, fur: .2 },
    penguin: { cell: .0215, two: true, coats: [{ c: [.05, .055, .07], w: [.93, .92, .88], g: [.95, .62, .12] }, { c: [.12, .15, .2], w: [.93, .92, .88], g: [.93, .45, .16] }],
      make(S, C) {
        S.gloss = .2; S.put([0, .3, 0], [.01, .58, 0], .165, .15, C.c, { s: [.95, 1, 1.06] }).put([0, .22, 0], [-.05, .17, 0], .15, .13, C.c).put([.01, .66, 0], [.02, .76, 0], .11, .09, C.c, { part: 5, k: .08 }).put([.03, .83, 0], [.045, .835, 0], .09, .083, C.c, { part: 5, k: .05 }).put([-.12, .14, 0], [-.21, .06, 0], .06, .02, C.c, { k: .05, s: [1, 1, 1.2] });
        S.pair((e) => { const part = e < 0 ? 1 : 2; S.put([.0, .62, .15 * e], [-.03, .32, .235 * e], .052, .028, C.c, { k: .02, s: [1.15, 1, .42] }).put([.02, .1, .075 * e], [.03, .04, .08 * e], .055, .03, [.1, .09, .09], { part, k: .03 }).put([.02, .02, .08 * e], [.12, .018, .095 * e], .032, .048, [.12, .1, .1], { part, k: .012, s: [1, .4, 1] }); S.J[part] = { hip: [.02, .14, .075 * e], knee: [.03, .07, .08 * e] }; for (let i = -1; i < 2; i++) S.lay([.15, .02, (.095 + .028 * i) * e], [.185, .01, (.097 + .034 * i) * e], .009, .003, [.05, .05, .05], { part }); });
        S.lay([.12, .83, 0], [.225, .8, 0], .024, .007, BLACK, { shine: .5 }).lay([.12, .818, 0], [.2, .798, 0], .017, .006, C.g, { shine: .5 }); S.head([.01, .7, 0]).eyes(.098, .858, .056, .0115, [.3, .16, .08]);
      },
      paint(p, n, c, h, C) { const z = Math.abs(p[2]); if (c !== C.c) return c; if (p[1] > .7) return p[0] < .07 && p[0] > -.03 && z > .055 && Math.abs(p[1] - .8) < .045 ? C.g : c; if (z < .15 && n[0] > .12 && p[1] > .1) return p[1] > .58 ? mix(C.w, C.g, step(.58, .68, p[1]) * .85) : C.w; return c; }, fur: .06 },
    tortoise: { cell: .029, coats: [{ c: [.34, .3, .2], s: [.3, .22, .11], e: [.62, .5, .24] }, { c: [.25, .25, .21], s: [.16, .16, .12], e: [.36, .34, .24] }],
      make(S, C) {
        S.gloss = .22; S.put([.12, .32, 0], [-.18, .32, 0], .31, .31, C.s, { k: .02, s: [1.02, .92, .98] }).put([.2, .24, 0], [-.24, .24, 0], .3, .3, C.s, { k: .03, s: [1.05, .22, 1.08] }).put([.12, .2, 0], [-.18, .2, 0], .27, .27, C.e, { k: .02, s: [1, .3, 1] });
        S.put([.4, .27, 0], [.6, .38, 0], .085, .065, C.c, { part: 5, k: .04 }).put([.62, .41, 0], [.72, .4, 0], .078, .06, C.c, { part: 5, k: .04, s: [1, .9, 1] }).put([-.5, .22, 0], [-.6, .16, 0], .05, .015, C.c, { part: 6, k: .03 });
        const f = { y: .05, r: .075, back: .005, on: .03, s: [1, .66, 1] }; S.legs(true, [[.28, .22, .2], [.34, .14, .26], [.34, .07, .27]], [.095, .08, .07], C.c, f, { k: .03 }).legs(false, [[-.32, .22, .2], [-.38, .14, .25], [-.38, .07, .26]], [.1, .085, .075], C.c, f, { k: .03 }); S.head([.4, .27, 0]).tail([-.48, .22, 0]).eyes(.7, .435, .054, .013);
        for (const [x, z] of [[.38, .22], [.38, .27], [.38, .32], [-.33, .22], [-.33, .27], [-.33, .32]]) S.pair((e) => S.lay([x + .02, .03, z * e], [x + .05, .015, z * e], .018, .006, [.55, .5, .38], { part: x > 0 ? (e < 0 ? 1 : 2) : e < 0 ? 3 : 4 })); S.lay([.782, .385, -.03], [.782, .385, .03], .005, .005, [.1, .09, .06]);
      },
      paint(p, n, c, h, C) { if (c !== C.s) return soft(p[0] * 40, p[1] * 40, p[2] * 40) > .55 ? c.map((v) => v * .72) : c; if (p[1] < .27) return Math.sin(Math.atan2(p[2], p[0]) * 22) > .86 ? C.e : c; // its plates: six-sided, ringed
        const R = .235, u = p[0] + .03, w = Math.atan2(p[2], p[1] - .2) * .4, a = [0, 1.0472, 2.0944].map((t) => (u * Math.cos(t) + w * Math.sin(t)) / R), k = a.map(Math.round); let best = 9; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const q = (k[0] + i) * R, v = Math.round(w / (R * .866) + j) * R * .866, o = Math.abs(Math.round(v / (R * .866))) % 2 ? R / 2 : 0, d = Math.hypot(u - (Math.round((u - o) / R) + i) * R - o, w - v); best = Math.min(best, d); } return best > R * .5 ? [.07, .06, .04] : best < R * .17 ? C.e : Math.sin(best * 210) > .4 ? mix(c, C.e, .3) : c; }, fur: .08 },
    // Acorn Alley's own (games/acornalley/): no city has it among its strays, so it is left out of KIN.
    squirrel: { game: true, cell: .0115, coats: [{ c: [.6, .27, .1], d: [.42, .16, .05], w: [.93, .86, .74] }],
      make(S, C) {
        S.put([.075, .135, 0], [-.075, .13, 0], .056, .074, C.c, { k: .04 }).put([-.03, .15, 0], [-.08, .145, 0], .07, .068, C.c); S.put([.09, .15, 0], [.135, .2, 0], .05, .045, C.c, { part: 5, k: .035 }).put([.15, .228, 0], [.17, .224, 0], .052, .045, C.c, { part: 5, k: .025, s: [1, .95, 1] }).put([.2, .208, 0], [.222, .202, 0], .026, .019, C.w, { part: 5, k: .022 });
        const f = { y: .013, r: .014, back: .004, on: .026, s: [1, .75, 1], c: C.d }; S.legs(true, [[.08, .115, .036], [.088, .06, .04], [.09, .024, .04]], [.027, .017, .013], C.c, f, { k: .025 }).legs(false, [[-.07, .12, .045], [-.06, .055, .056], [-.085, .024, .05]], [.05, .022, .015], C.c, { ...f, on: .042 }, { k: .025 });
        const T = [[-.125, .13], [-.19, .16], [-.23, .235], [-.225, .325], [-.185, .395], [-.2, .44], [-.25, .45]], R = [.026, .044, .06, .067, .06, .044, .018]; for (let i = 1; i < T.length; i++) S.put([...T[i - 1], 0], [...T[i], 0], R[i - 1], R[i], i > 4 ? C.d : C.c, { part: 6, k: .035, s: [1, 1, .8] });
        S.head([.085, .15, 0]).tail([-.12, .13, 0]).eyes(.182, .24, .034, .0125);
        S.pair((e) => { S.put([.14, .268, .03 * e], [.132, .306, .037 * e], .017, .008, C.c, { part: 5, k: .012, s: [.65, 1, 1] }); S.lay([.13, .3, .037 * e], [.122, .336, .042 * e], .006, .0012, C.d); for (let i = 0; i < 3; i++) S.lay([.224, .2 + i * .004, .013 * e], [.212, .184 + i * .015, .07 * e], .0012, .0007, [.9, .9, .9]); }); S.lay([.24, .206, 0], [.241, .205, 0], .008, .007, PINK, { shine: .5 });
      },
      paint(p, n, c, h, C) { if (p[0] < -.15) return mix(c, C.d, .35 * soft(p[0] * 60, p[1] * 60, p[2] * 60)); const z = Math.abs(p[2]); if (p[0] > .15 && p[1] > .215 && Math.hypot(p[0] - .182, p[1] - .24) < .021 && z > .02) return C.w; if (n[1] < -.3 && p[1] > .05 || p[0] > .07 && p[0] < .15 && n[0] > .45 && p[1] < .19) return C.w; return p[1] > .17 && z < .02 && p[0] < .08 ? mix(c, C.d, .5) : c; }, fur: .22 },
  };
  const KIN = Object.keys(M).filter((k) => !M[k].game), coats = (kind) => M[kind].coats.length, coatOf = (kind, h) => Math.min(coats(kind) - 1, Math.floor(clamp(h, 0, .9999) * coats(kind)));

  /** A limb of the trimmings: round at both ends, 7 about. */
  function bead(o, q, N, far) {
    const { a, b, ra, rb, s } = q, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), t = l > 1e-6 ? d.map((v) => v / l) : [1, 0, 0]; let u = Math.abs(t[1]) > .92 ? [0, 0, 1] : [-t[2], 0, t[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul); const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], base = o.P.length / 3, R = [], turn = far ? (N < 6 ? [90, 10] : [90, 45, 10]) : N < 6 ? [90, 35] : [90, 55, 22];
    for (const w of turn) R.push([0, -ra * Math.sin(w * TAU / 360), ra * Math.cos(w * TAU / 360), -Math.sin(w * TAU / 360)]); for (const w of turn.slice().reverse()) R.push([1, l + rb * Math.sin(w * TAU / 360), rb * Math.cos(w * TAU / 360), Math.sin(w * TAU / 360)]);
    for (const [end, at, r, along] of R) for (let i = 0; i <= N; i++) { const w = i / N * TAU, c = Math.cos(w), n = Math.sin(w), e = Math.sqrt(Math.max(0, 1 - along * along)), mid = end ? b : a; let p = [0, 1, 2].map((k) => a[k] + t[k] * at + (u[k] * c + v[k] * n) * r), m = [0, 1, 2].map((k) => t[k] * along + (u[k] * c + v[k] * n) * e); if (s) { p = p.map((x, k) => mid[k] + (x - mid[k]) * s[k]); m = m.map((x, k) => x / s[k]); const g = Math.hypot(...m) || 1; m = m.map((x) => x / g); } o.P.push(...p); o.N.push(...m); o.C.push(...q.c); o.G.push(q.shine); o.W.push(q.part, 1); }
    for (let r = 1; r < R.length; r++) for (let i = 0; i < N; i++) { const k = base + (r - 1) * (N + 1) + i, m = k + N + 1; o.I.push(k, m, k + 1, k + 1, m, m + 1); }
  }
  const made = new Map();
  function model(kind, h = 0, far = false) {
    const D = far ? { ...M[kind], cell: M[kind].cell * 2.05 } : M[kind], n = coatOf(kind, h), top = kind === 'capybara' && h % .1 < .035, key = kind + n + top + far; if (made.has(key)) return made.get(key);
    const S = clay(), C = D.coats[n]; D.make(S, C, top ? .03 : .05); if (far) { const t = D.cell * .66; for (const q of S.b) { q.ra = Math.max(q.ra, t); q.rb = Math.max(q.rb, t); if (q.s) q.s = q.s.map((v) => Math.max(v, t / Math.max(q.ra, q.rb))); } } // nothing so thin that it falls between two places of the plain skin
    const skin = sculpt(S.b, D.cell), o = { P: skin.P, N: skin.N, I: skin.I, C: [], G: [], W: [] }, w = new Float64Array(S.b.length), fur = D.fur ?? .18, blend = D.cell * .55;
    for (let i = 0; i < o.P.length; i += 3) {
      const p = [o.P[i], o.P[i + 1], o.P[i + 2]], m = [o.N[i], o.N[i + 1], o.N[i + 2]]; let near = 1e9, who = 0, sum = 0, c = [0, 0, 0]; const part = [0, 0, 0, 0, 0, 0, 0];
      S.b.forEach((q, k) => { const d = w[k] = away(q, ...p); if (d < near) { near = d; who = k; } }); S.b.forEach((q, k) => { const g = Math.exp(-(w[k] - near) / blend); if (g > .02) { sum += g; for (let a = 0; a < 3; a++) c[a] += q.c[a] * g; } part[q.part] += Math.exp(-(w[k] - near) / (D.cell * 1.6)); }); c = c.map((v) => v / sum);
      // Where one colour is much the nearest it is that colour itself, so that paint() can tell whose skin this is.
      const own = S.b[who].c; if (Math.hypot(c[0] - own[0], c[1] - own[1], c[2] - own[2]) < .03) c = own; c = D.paint(p, m, c, h, C); const g = 1 - fur * .5 + fur * soft(p[0] / D.cell * .9, p[1] / D.cell * .45, p[2] / D.cell * .9), shade = (.8 + .2 * step(-.9, .5, m[1])) * g; o.C.push(...c.map((v) => v * shade));
      o.G.push(S.gloss); let best = 0, all = 0; part.forEach((v, k) => { all += v; if (k && v > part[best || 0] * (best ? 1 : 0)) best = k; }); o.W.push(best, best ? part[best] / all : 0);
      if (D.wool && p[1] > .55 && p[1] < 1.62) { const q = (soft(p[0] * 17, p[1] * 17, p[2] * 17) - .5) * 2 * D.wool; for (let a = 0; a < 3; a++) o.P[i + a] += m[a] * q; }
    }
    for (const q of S.d) { const r = Math.max(q.ra, q.rb); if (far && r < .0045 || far && r < .0085 && kind === 'axolotl') continue; bead(o, q, far ? (r < .012 ? 3 : 6) : r < .008 ? 4 : 8, far); } const out = { ...o, J: S.J, two: !!D.two, kind }; made.set(key, out); return out;
  }

  /* ------------------------------------------------------------------------------------------------ in the furniture's vertices */
  /** Into the mesh being made with a maker (cityworks.js), standing at y. skin: the furniture's painted one. */
  function into(K, kind, h, y, skin, far) { const m = model(kind, h, far), base = K.V.length / 13, O = K.point([0, 0, 0]); for (let i = 0, k = 0; i < m.P.length; i += 3, k++) { const p = K.point([m.P[i], y + m.P[i + 1], m.P[i + 2]]), n = K.point([m.N[i], m.N[i + 1], m.N[i + 2]]); K.V.push(p[0], p[1], p[2], n[0] - O[0], n[1] - O[1], n[2] - O[2], m.C[i], m.C[i + 1], m.C[i + 2], 10 + skin, 0, m.G[k], 1); } for (const i of m.I) K.I.push(base + i); }
  /** One moment of it: a: how far each part is turned (rad, forward +), b: how far each knee is bent. A figure, facing +z. */
  function pose(m, a = [], b = [], skin = 0) {
    const n = m.P.length / 3, v = new Float32Array(n * 13), turn = (p, q, r) => { const c = Math.cos(r), s = Math.sin(r), x = p[0] - q[0], y = p[1] - q[1]; p[0] = q[0] + x * c - y * s; p[1] = q[1] + x * s + y * c; };
    for (let i = 0; i < n; i++) {
      const p = [m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]], d = [m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]], k = m.W[i * 2], w = m.W[i * 2 + 1], J = k && m.J[k];
      if (J && w > .02) { if (J.knee && b[k]) { const r = b[k] * w * step(.03, -.03, (p[1] - J.knee[1]) / Math.max(.2, J.hip[1])); if (r) { turn(p, J.knee, r); turn(d, [0, 0, 0], r); } } if (a[k]) { const r = a[k] * w; turn(p, J.hip, r); turn(d, [0, 0, 0], r); } }
      v.set([-p[2], p[1], p[0], -d[2], d[1], d[0], m.C[i * 3], m.C[i * 3 + 1], m.C[i * 3 + 2], 10 + skin, 0, m.G[i], 1], i * 13);
    }
    return { verts: v, indices: new Uint32Array(m.I) };
  }
  const STEPS = 8, walked = new Map();
  /** It standing, and STEPS moments of its walk: across from each other the legs go together (a trot), or by turns on two. Made as they are asked for; far: the street's plain body, for a crowd of them. */
  function frames(kind, h = 0, skin = 0, far = false) {
    const m = model(kind, h, far), key = m; if (walked.has(key)) return walked.get(key); const low = ['platypus', 'axolotl', 'tortoise'].includes(kind), A = low ? .38 : m.two ? .5 : .52, walk = new Array(STEPS); let stand = null, strike = null;
    const at = (i) => { const t = i / STEPS * TAU, a = [], b = []; for (let k = 1; k <= (m.two ? 2 : 4); k++) { const q = t + (m.two ? (k === 1 ? 0 : Math.PI) : k === 1 || k === 4 ? 0 : Math.PI); a[k] = A * Math.sin(q); b[k] = -(low ? .1 : .75) * Math.max(0, Math.cos(q)) * (k < 3 || m.two ? 1 : .8); } a[5] = .05 * Math.sin(t * 2); a[6] = .12 * Math.sin(t * 2 + 1); return pose(m, a, b, skin); };
    const F = { get stand() { return stand || (stand = pose(m, [], [], skin)); }, /** The head down, to butt, bite or look. */ get strike() { return strike || (strike = pose(m, [0, 0, 0, 0, 0, -.5, .3], [], skin)); }, walk: (i) => walk[(i = (i % STEPS + STEPS) % STEPS)] || (walk[i] = at(i)), STEPS }; walked.set(key, F); return F;
  }
  return { KIN, model, coats, coatOf, frames, into, pose, sculpt, away, STEPS };
});
