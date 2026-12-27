/* THE FREEWAY'S SHAPES (3.1): the road freeway.js lays, as meshes: its decks and what holds them up, lane paint, the barrier down its middle, guardrails
 * with their posts (and the gaps where one has given way), lamps, ramps on their walls, and green signs that name the streets one can leave it for.
 *   OzoneFreewayKit.sights(F, g) → [{ x, z, far, build(at) → { verts, indices }, s, long, rails }], in the vertices of cityworks.js (g.city.sights) */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(node ? require('./cityworks.js') : root.OzoneCityWorks, node ? require('./buildings.js') : root.OzoneBuildings); if (node) module.exports = api; else root.OzoneFreewayKit = api; })(typeof self === 'object' ? self : this, function (WK, BK) {
  'use strict';
  const K = BK.SKIN, PIECE = 96, PANEL = 4, THICK = 1.3, RAMP = 3.1;
  const TAR = [.205, .205, .215], SHOULDER = [.29, .285, .28], CONC = [.62, .61, .58], WALL = [.55, .54, .51], STEEL = [.62, .64, .66], POST = [.45, .46, .48], WHITE = [.86, .86, .83], YELLOW = [.86, .66, .14], GREEN = [.03, .3, .17], TARIN = [9, 9, 9], FLAT = [0, 0, 1];
  // Letters five dots by seven, by columns, the top dot the lowest bit.
  const FONT = { A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '417F41', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543', 0: '3E5149453E', 1: '427F40', 2: '4261514946', 3: '2141454B31', 4: '1814127F10', 5: '2745454539', 6: '3C4A494930', 7: '0171090503', 8: '3649494936', 9: '064949291E', "'": '0503', '.': '60', '-': '080808', '^': '04027F0204', '>': '0808492A1C08' };
  const cols = (t) => { const out = []; for (const c of t.toUpperCase()) { const f = FONT[c]; if (f) for (let i = 0; i < f.length; i += 2) out.push(parseInt(f.slice(i, i + 2), 16)); else out.push(0, 0); out.push(0); } return out; };
  /** Words on a board, about (x, y) on the plane z, h high, no wider than w; to be read from +z. */
  function words(M, t, x, y, z, h, w) { const L = cols(t); let d = h / 7; if (L.length * d > w) d = w / L.length; const x0 = x - L.length * d / 2, y1 = y + 3.5 * d; L.forEach((c, i) => { for (let j = 0; j < 7; j++) if (c >> j & 1) { let k = j; while (k < 6 && c >> (k + 1) & 1) k++; M.face([[x0 + i * d, y1 - (k + 1) * d, z], [x0 + (i + .92) * d, y1 - (k + 1) * d, z], [x0 + (i + .92) * d, y1 - j * d, z], [x0 + i * d, y1 - j * d, z]], [1, 1, .97], K.paint, [.7, 0, 1], [0, 0, 1]); j = k; } }); }

  function sights(F, g) {
    const N = Math.ceil(F.len / PIECE), long = F.len / N, out = [], { HALF, RAIL, LANE, LANES, FIRST, LAST } = F, upTo = (s) => { const p = F.point(s, 0); return { x: p[0], z: p[1] }; };
    for (let k = 0; k < N; k++) { const s0 = k * long, c = upTo(s0 + long / 2); out.push({ ...c, far: 2600, soon: .06, s: s0 + long / 2, long, rails: true, freeway: true, build: (at) => base(s0, s0 + long, at) }, { ...c, far: 430, s: s0 + long / 2, long, rails: true, freeway: true, build: (at) => detail(s0, s0 + long, at) }); }

    /** A ribbon along the road from s0 to s1: across from w0(s) to w1(s), at y0(s) and y1(s). */
    function ribbon(M, s0, s1, step, a, b, col, skin, info, up) {
      const n = Math.max(1, Math.round((s1 - s0) / step)), at = (s, q) => { const p = F.point(s, q[0]); return [p[0], q[1], p[1]]; }; let was = null; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, now = [at(s, a(s)), at(s, b(s))]; if (was) { const p = F.point(s, 0), o = up === 'up' ? [0, 1, 0] : up === 'down' ? [0, -1, 0] : [-p[3] * up, .001, p[2] * up]; M.face([was[0], was[1], now[1], now[0]], col, skin, info, o); } was = now; }
    }
    const ground = (at, s, w) => { const p = F.point(s, w); return at.y(p[0], p[1]); }, stretch = (s0, s1, step, on, f) => { const n = Math.max(1, Math.round((s1 - s0) / step)), d = (s1 - s0) / n; let a = null; for (let i = 0; i <= n; i++) { const yes = i < n && on(s0 + (i + .5) * d); if (yes && a == null) a = s0 + i * d; else if (!yes && a != null) { f(a, s0 + i * d); a = null; } } };
    /** The ramps along here: each with the stretch of s it lies on. */
    const along = (s0, s1, f) => { for (const r of F.ramps) { const d0 = r.end * F.ahead(r.foot, (s0 + s1) / 2) - (s1 - s0) / 2 , d1 = d0 + s1 - s0, a = Math.max(0, d0), b = Math.min(r.L, d1); if (b > a + .01) f(r, a, b); } };

    function base(s0, s1, at) {
      const M = WK.maker().on(at.y); M.at(0, 0, 0, 0); const y = (e) => (s) => F.y(s) + e, st = 6;
      const lie = (w, e = 0) => (s) => [w, F.y(s) + e], bands = [[-HALF, SHOULDER], [-LAST - .16, WHITE], [-LAST, TAR], [-FIRST, YELLOW], [-FIRST + .16, SHOULDER], [FIRST - .16, YELLOW], [FIRST, TAR], [LAST, WHITE], [LAST + .16, SHOULDER], [HALF]]; for (let i = 0; i < bands.length - 1; i++) { const c = bands[i][1]; ribbon(M, s0, s1, st, lie(bands[i][0]), lie(bands[i + 1][0]), c, c === TAR || c === SHOULDER ? K.asphalt : K.paint, c === TAR || c === SHOULDER ? TARIN : [.12, .05, 1], 'up'); }
      // The barrier down the middle.
      for (const e of [-1, 1]) { ribbon(M, s0, s1, st, lie(e * .34), lie(e * .2, .34), CONC, K.concrete, FLAT, e); ribbon(M, s0, s1, st, lie(e * .2, .34), lie(e * .11, .98), CONC, K.concrete, FLAT, e); } ribbon(M, s0, s1, st, lie(-.11, .98), lie(.11, .98), CONC, K.concrete, FLAT, 'up');
      // Its edges, and the under side where it is in the air; walls where there is not the room to go under, or the ground falls away.
      for (const e of [-1, 1]) { ribbon(M, s0, s1, st, lie(e * HALF, 0), lie(e * HALF, -THICK), CONC, K.concrete, FLAT, e); stretch(s0, s1, 4, (s) => F.railed(s, e), (a, b) => { ribbon(M, a, b, st, lie(e * HALF, .16), lie(e * HALF, 0), CONC, K.concrete, FLAT, e); ribbon(M, a, b, st, lie(e * HALF, .16), lie(e * (HALF - .28), .16), CONC, K.concrete, FLAT, 'up'); ribbon(M, a, b, st, lie(e * (HALF - .28), .16), lie(e * (HALF - .28), 0), CONC, K.concrete, FLAT, -e); }); } // no lip across a ramp's mouth
      const step = F.step, shut = (s) => F.shut[Math.round(F.wrap(s) / step) % F.n] === 1; stretch(s0, s1, 6, F.up, (a, b) => { ribbon(M, a, b, st, (s) => [-HALF, F.y(s) - .85], (s) => [HALF, F.y(s) - .85], WALL, K.concrete, FLAT, 'down'); for (const w of [-15, -9, -3, 3, 9, 15]) { for (const e of [-1, 1]) ribbon(M, a, b, st * 2, (s) => [w + e * .55, F.y(s) - .85], (s) => [w + e * .4, F.y(s) - THICK - .25], CONC, K.concrete, FLAT, e); ribbon(M, a, b, st * 2, (s) => [w - .4, F.y(s) - THICK - .25], (s) => [w + .4, F.y(s) - THICK - .25], WALL, K.concrete, FLAT, 'down'); } });
      stretch(s0, s1, 6, shut, (a, b) => { for (const e of [-1, 1]) ribbon(M, a, b, st, (s) => [e * (HALF - .05), F.y(s) - .8], (s) => [e * (HALF - .05), Math.min(F.y(s) - 1, ground(at, s, e * HALF) - 1.2)], WALL, K.concrete, FLAT, e); });
      stretch(s0, s1, 6, (s) => !F.up(s), (a, b) => { for (const e of [-1, 1]) ribbon(M, a, b, st, (s) => [e * (HALF - .05), F.y(s) - .8], (s) => [e * (HALF - .05), Math.min(F.y(s) - 1, ground(at, s, e * HALF) - .6)], WALL, K.concrete, FLAT, e); });
      for (let s = s0; s < s1 - .1; s += 6) if (F.up(s) !== F.up(s + 6) || shut(s) !== shut(s + 6)) { const q = s + 3, p = F.point(q, 0), y0 = F.y(q); M.at(p[0], 0, p[1], Math.atan2(p[3], p[2]) + Math.PI / 2); M.box(-HALF + .1, HALF - .1, Math.min(y0 - 1.2, at.y(p[0], p[1]) - 2), y0 - .8, -.5, .5, WALL, K.concrete, FLAT); M.at(0, 0, 0, 0); } // an abutment
      const beam = new Map(); for (const p of F.piers) { const d = F.ahead(s0, p.s); if (d < 0 || d >= s1 - s0) continue; const y1 = F.y(p.s) - THICK - .25, y0 = Math.min(at.y(p.x, p.z), y1 - 1) - 2; M.at(p.x, 0, p.z, 0); M.turned(0, 0, [[1.25, y0], [1.25, y0 + 2.35], [.85, y0 + 2.36], [.85, y1 - 1]], 12, CONC, K.concrete, FLAT, false); beam.set(p.s, y1); } for (const [s, y1] of beam) { const p = F.point(s, 0); M.at(p[0], 0, p[1], Math.atan2(p[3], p[2]) + Math.PI / 2); M.box(-16.2, 16.2, y1 - 1.15, y1, -.85, .85, CONC, K.concrete, FLAT, true); } M.at(0, 0, 0, 0);
      rails(M, s0, s1, false);
      along(s0, s1, (r, a, b) => {
        const S = (d) => r.foot + r.end * d, W = (d) => [Math.max(HALF, r.w(d) - RAMP), Math.max(HALF, r.w(d) + RAMP)], n = Math.max(1, Math.ceil((b - a) / 4)), e = r.side; let was = null; const pt = (d, w, h) => { const p = F.point(S(d), e * w); return [p[0], r.y(d) + h, p[1]]; };
        for (let i = 0; i <= n; i++) { const d = a + (b - a) * i / n, [w0, w1] = W(d), now = { d, w0, w1 }; if (was && (w1 > w0 + .02 || was.w1 > was.w0 + .02)) { const o = was, q = (d2, w, h) => pt(d2, w, h), col = (x0, x1, c, sk, inf, h = 0) => M.face([q(o.d, x0(o), h), q(o.d, x1(o), h), q(d, x1(now), h), q(d, x0(now), h)], c, sk, inf, [0, 1, 0]);
            const inner = (v) => v.w0, outer = (v) => v.w1, li = (v) => Math.min(v.w1, v.w0 + .75), lo = (v) => Math.max(v.w0, v.w1 - .75), li2 = (v) => Math.min(v.w1, v.w0 + .9), lo2 = (v) => Math.max(v.w0, v.w1 - .9); if (now.w1 - now.w0 > 3) { col(inner, li, SHOULDER, K.asphalt, TARIN); col(li, li2, r.kind === 'on' ? YELLOW : YELLOW, K.paint, [.12, .05, 1]); col(li2, lo2, TAR, K.asphalt, TARIN); col(lo2, lo, WHITE, K.paint, [.12, .05, 1]); col(lo, outer, SHOULDER, K.asphalt, TARIN); } else col(inner, outer, SHOULDER, K.asphalt, TARIN);
            for (const z of [-1, 1]) { const w = z > 0 ? (v) => v.w1 : (v) => v.w0; if (z < 0 && d > r.split) continue; const p = F.point(S(d), 0), nrm = [-p[3] * z * e, 0, p[2] * z * e], foot = (v) => { const u = F.point(S(v.d), e * w(v)); return [u[0], Math.min(at.y(u[0], u[1]) - 1, r.y(v.d) - 1), u[1]]; }; M.face([pt(o.d, w(o), .12), foot(o), foot(now), pt(d, w(now), .12)], WALL, K.concrete, FLAT, nrm); }
          } was = now; }
        if (a === 0) { // from the ramp's foot to the street's edge, over the pavement
          const toe = r.toe.map(([w, d]) => { const u = F.point(S(d), e * w); return [u[0], at.y(u[0], u[1]) + .07, u[1]]; }); for (const k of [0, 1]) M.face([pt(0, r.toe[k][0], 0), pt(0, r.toe[k + 1][0], 0), toe[k + 1], toe[k]], TAR, K.asphalt, TARIN, [0, 1, 0]); const w0 = r.out - RAMP, w1 = r.out + RAMP; if (r.kind === 'off') M.face([pt(1.2, w0 + .9, .02), pt(1.2, w1 - .9, .02), pt(1.7, w1 - .9, .02), pt(1.7, w0 + .9, .02)], WHITE, K.paint, [.12, .05, 1], [0, 1, 0]); }
      });
      // Lamps on the barrier, an arm to either side.
      for (let q = Math.ceil(s0 / 48) * 48; q < s1; q += 48) { const p = F.point(q, 0), h = F.y(q); M.at(p[0], h, p[1], Math.atan2(p[3], p[2]) + Math.PI / 2); M.turned(0, 0, [[.13, .9], [.09, 11.2]], 7, POST, K.steel, [0, .3, 1]); for (const e of [-1, 1]) { M.bar([0, 11, 0], [e * 3.1, 11.7, 0], .09, POST); M.box(e * 3.5 - .5, e * 3.5 + .5, 11.62, 11.78, -.17, .17, POST, K.paint, FLAT); M.face([[e * 3.5 - .42, 11.61, -.13], [e * 3.5 + .42, 11.61, -.13], [e * 3.5 + .42, 11.61, .13], [e * 3.5 - .42, 11.61, .13]], [1, .82, .56], K.lamp, [1.6, 0, 0], [0, -1, 0]); } } M.at(0, 0, 0, 0);
      return M.mesh();
    }

    /** The guardrails, a panel at a time, those that stand; full: with their posts, and what is left of those that do not. */
    function rails(M, s0, s1, full) {
      const beam = (P, Q, side, id) => { // P, Q: [x, y, z] of the rail's foot at its two ends; side: the way its face looks
        if (F.broken.has(id)) { if (full) { const a = P, b = [P[0] + (Q[0] - P[0]) * .3 - side[0] * .9, P[1] + .1, P[2] + (Q[2] - P[2]) * .3 - side[2] * .9]; M.bar([a[0], a[1] - .1, a[2]], [a[0] - side[0] * .4, a[1] + .38, a[2] - side[2] * .4], .12, POST); M.bar([a[0], a[1] + .5, a[2]], b, .16, STEEL); } return; }
        if (full) { M.bar([P[0] - side[0] * .1, P[1] - .1, P[2] - side[2] * .1], [P[0] - side[0] * .1, P[1] + .74, P[2] - side[2] * .1], .13, POST); return; }
        const sh = (p, h, o) => [p[0] + side[0] * o, p[1] + h, p[2] + side[2] * o], B = [[.42, .0], [.5, .06], [.58, .0], [.66, .06], [.76, .0]]; for (let i = 1; i < B.length; i++) { const [h0, o0] = B[i - 1], [h1, o1] = B[i]; M.face([sh(P, h0, o0), sh(Q, h0, o0), sh(Q, h1, o1), sh(P, h1, o1)], STEEL, K.steel, [0, .3, 1], [side[0], (o0 - o1) * -2, side[2]]); } M.face([sh(P, .42, -.03), sh(Q, .42, -.03), sh(Q, .76, -.03), sh(P, .76, -.03)], STEEL, K.steel, [0, .3, 1], [-side[0], 0, -side[2]]); };
      for (const e of [-1, 1]) for (let i = Math.ceil(s0 / PANEL - .001); i * PANEL < s1 - .001; i++) { const a = i * PANEL, b = Math.min(a + PANEL, F.len); if (!F.railed(a + 2, e)) continue; const p = F.point(a, e * RAIL), q = F.point(b, e * RAIL); beam([p[0], F.y(a), p[1]], [q[0], F.y(b), q[1]], [p[3] * e, 0, -p[2] * e], 'm' + e + ':' + i); }
      along(s0, s1, (r, a, b) => { for (let i = Math.max(1, Math.ceil(a / PANEL - .001)); i * PANEL < b - .001; i++) for (const e of [-1, 1]) { const d = i * PANEL; if (e < 0 && d > r.split || d > r.L - 6) continue; const w = (v) => (r.w(v) + e * (RAMP - .2)) * r.side, p = F.point(r.foot + r.end * d, w(d)), q = F.point(r.foot + r.end * (d + PANEL), w(d + PANEL)); beam([p[0], r.y(d), p[1]], [q[0], r.y(d + PANEL), q[1]], [p[3] * e * r.side, 0, -p[2] * e * r.side], 'r' + r.id + (e > 0 ? 'o' : 'i') + ':' + i); } });
    }

    function detail(s0, s1, at) {
      const M = WK.maker().on(at.y); M.at(0, 0, 0, 0); rails(M, s0, s1, true);
      // Between the lanes: three metres of paint in every twelve.
      for (let q = Math.ceil(s0 / 12) * 12; q < s1; q += 12) for (const e of [-1, 1]) for (let k = 1; k < LANES; k++) { const w = e * (FIRST + LANE * k), a = (s, v) => { const p = F.point(s, w + v); return [p[0], F.y(s) + .018, p[1]]; }; M.face([a(q, -.07), a(q, .07), a(q + 3, .07), a(q + 3, -.07)], WHITE, K.paint, [.12, .05, 1], [0, 1, 0]); }
      const stand = (s, w) => { const p = F.point(s, w); return [p[0], F.y(s), p[1], Math.atan2(p[3], p[2]) + (w > 0 ? Math.PI / 2 : -Math.PI / 2)]; }; // facing those who come
      for (const r of F.ramps) if (r.kind === 'off') {
        const name = (r.street.r.name || 'City').slice(0, 22), has = (s) => { const d = F.ahead(s0, s); return d >= 0 && d < s1 - s0; };
        // Over the road, 60 m before the ramp opens: the street's name, and which lane is the one for it.
        const g0 = F.wrap(r.foot + r.end * (r.L + 60)); if (has(g0)) { const e = r.side, [x, y, z, yaw] = stand(g0, e * (LAST + 1.6)); M.at(x, y, z, yaw); const across = LAST + 2.6, dirX = -1; for (const o of [1.3, 1.9]) M.bar([dirX * -1.3 * 0, -.6, -o + 1.6], [0, 7.6, -o + 1.6], .2, POST); const c = Math.cos(yaw), n = Math.sin(yaw), mid = F.point(g0, e * .8), lx = (mid[0] - x) * c + (mid[1] - z) * n; for (const h of [6.1, 7.4]) M.bar([0, h, 0], [lx, h, 0], .16, POST); for (let i = 0; i < 9; i++) M.bar([lx * i / 9, i % 2 ? 6.1 : 7.4, 0], [lx * (i + 1) / 9, i % 2 ? 7.4 : 6.1, 0], .08, POST); M.bar([lx, -.1, 0], [lx, 7.5, 0], .2, POST);
          const bx = lx * .26; M.box(bx - 4.6, bx + 4.6, 5.3, 8.5, .1, .18, WHITE, K.paint, [.3, .1, 1], true); M.box(bx - 4.5, bx + 4.5, 5.4, 8.4, .18, .2, GREEN, K.paint, [.3, .1, 1]); words(M, name, bx, 7.6, .22, .95, 8.4); words(M, 'Exit >', bx, 6.2, .22, .95, 8.4); }
        // Where the ramp parts from the road.
        const g1 = F.wrap(r.foot + r.end * (r.split - 3)); if (has(g1)) { const [x, y, z, yaw] = stand(g1, r.side * (HALF + .15)); M.at(x, y, z, yaw); M.bar([0, 0, 0], [0, 2.2, 0], .1, POST); M.box(-.85, .85, 2.2, 3.3, .02, .08, GREEN, K.paint, [.25, .1, 1], true); words(M, 'Exit', 0, 2.75, .09, .5, 1.4); }
      } M.at(0, 0, 0, 0); return M.mesh();
    }
    return out;
  }
  return { sights, words, PIECE };
});
