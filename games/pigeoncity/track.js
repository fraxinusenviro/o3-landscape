/* PIGEON CITY — THE LOFT RACEWAY: a racing circuit nobody mentions, out past the last houses of every city, and what it does to whoever
 * drives onto it. There one does not run errands: one races pigeons. Rules and shapes only: play.js puts it on the screen. Pure.
 *   PigeonTrack.lay(g, WK)         before the city is opened: finds the place, levels the ground, lays the road (g.roads) and the lane that
 *                                  leads to it, keeps the trees off → T, or null where there is no room; T.sights go into g.city.sights
 *   T.near(x, z, hint)             → { i, s, d, side, dx, dz }: how far round (m), how far from the middle, which way the road runs
 *   T.at(s, off)                   → { x, z, yaw } on the road, off to the right of its middle
 *   PigeonTrack.pace(T, top, grip) → { time, at(t) → s }: a lap as well as the corners let it be driven
 *   PigeonTrack.race(T, { top, grip, state, emit }) → R: R.tick(dt, me), R.on, R.lap, R.t, R.rival() …
 *       emits 'found', 'on', 'off', 'go', 'gate' (behind or ahead of the pigeon, s), 'lap' { time, best, beat, first }, 'void', 'feather' */
(function (root, factory) { const api = factory(typeof module === 'object' && module.exports ? require('../../cityworks.js') : root.OzoneCityWorks, typeof module === 'object' && module.exports ? require('../../buildings.js') : root.OzoneBuildings, typeof module === 'object' && module.exports ? require('./shapes.js') : root.PigeonShapes, typeof module === 'object' && module.exports ? require('./world.js') : root.PigeonWorld); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonTrack = api; })(typeof self === 'object' ? self : this, function (WK, BK, SH, W) {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), K = BK.SKIN, NAME = 'Loft Raceway', LANE = 'Loft Lane', HALF = 5.5, STEP = 3, GATES = 9;
  /** Those one flies against, one after the other: their lap is so many times the one the corners allow. */
  const RIVALS = [{ id: 'biscuit', name: 'Biscuit', k: 1.42, say: 'Biscuit has never been in a hurry in his life.', pays: 400 }, { id: 'pemberton', name: 'Mrs. Pemberton', k: 1.22, say: 'Mrs. Pemberton does not lose. She has it in writing.', pays: 800 }, { id: 'concorde', name: 'Concorde', k: 1.08, say: 'Nobody has seen Concorde land.', pays: 1600 }];
  /** The circuit as it is drawn, about its middle: along the straight, round, through the esses, the hairpin, the back, the chicane, the loop. */
  const PLAN = [[-70, 98], [-10, 99], [60, 98], [122, 88], [156, 52], [140, 12], [98, -4], [74, -34], [98, -62], [142, -76], [160, -112], [126, -138], [74, -126], [24, -104], [-26, -112], [-76, -128], [-126, -112], [-140, -66], [-104, -38], [-60, -46], [-22, -30], [-14, 10], [-46, 34], [-88, 18], [-132, 14], [-164, 44], [-148, 84], [-112, 97]];

  /** The plan as a line of points STEP apart, closed; from the start line on. */
  function curve() {
    const P = PLAN.map((p) => [p[0] * .9, p[1] * .9]), n = P.length, fine = []; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; for (let j = 0; j < 24; j++) { const t = j / 24, f = (k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); fine.push([f(0), f(1)]); } }
    const even = (L, m) => { const cum = [0]; for (let i = 1; i <= L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i % L.length][0] - L[i - 1][0], L[i % L.length][1] - L[i - 1][1])); const all = cum[L.length], N = m || Math.round(all / STEP), out = []; let k = 0; for (let i = 0; i < N; i++) { const s = all * i / N; while (cum[k + 1] < s) k++; const u = (s - cum[k]) / (cum[k + 1] - cum[k]), a = L[k], b = L[(k + 1) % L.length]; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } return out; };
    let L = even(fine); for (let r = 0; r < 10; r++) L = L.map((p, i) => { const a = L[(i + L.length - 1) % L.length], b = L[(i + 1) % L.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; }); // no kinks
    return even(L);
  }

  /** Where it goes: far from any street, on ground that is dry and does not roll about too much, in the woods sooner than in the open. */
  function find(g, G, WK2, C) {
    // How far it is from any street or house, on a grid 20 m wide: two sweeps over it.
    const lim = g.span / 2 - 195, P = g.city.works || { sites: [] }, u0 = 20, M = Math.ceil(g.span / u0), far = new Float32Array(M * M).fill(1e4), cellAt = (x, z) => clamp(Math.floor((z + g.span / 2) / u0), 0, M - 1) * M + clamp(Math.floor((x + g.span / 2) / u0), 0, M - 1); let best = null;
    for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12)); for (let j = 0; j <= n; j++) far[cellAt(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n)] = 0; } for (const b of g.buildings) far[cellAt(b.x, b.z)] = 0; for (const b of P.blocks || []) far[cellAt(b.x, b.z)] = 0; for (const t of P.towers || []) for (const p of t.row || []) { const q = Array.isArray(p) ? p : [p.x, p.z]; far[cellAt(q[0], q[1])] = 0; }
    const sweep = (e) => { for (let q = 0; q < M * M; q++) { const k = e > 0 ? q : M * M - 1 - q, i = k % M, j = (k - i) / M, see = (a, b, d) => { if (i + a >= 0 && i + a < M && j + b >= 0 && j + b < M) far[k] = Math.min(far[k], far[k + b * M + a] + d); }; see(-e, 0, u0); see(0, -e, u0); see(-e, -e, u0 * 1.414); see(e, -e, u0 * 1.414); } }; sweep(1); sweep(-1);
    const R = 160, gap = (x, z) => far[cellAt(x, z)];
    const I = (typeof self === 'object' && self.OzoneIsland) || (typeof require === 'function' ? require('../../island.js') : null), names = I ? I.names : [], thin = C.filter((_, i) => i % 5 === 0), town = (x, z) => Math.min(...g.centres.map((c) => Math.hypot(c.x - x, c.z - z))), wood = (x, z) => { const k = clamp(Math.round((z + g.span / 2) / g.cell), 0, g.n - 1) * g.n + clamp(Math.round((x + g.span / 2) / g.cell), 0, g.n - 1), b = names[g.biome[k]]; return /spruce|wood|hemlock|birch|pine/.test(b || '') ? 1 : /bog|fen|swamp|marsh/.test(b || '') ? -1 : 0; };
    // Out of town, but not so far that nobody would ever come by.
    const by = Math.max(45, g.span / 90); for (let x = -lim; x <= lim; x += by) for (let z = -lim; z <= lim; z += by) {
      if (gap(x, z) < 90 || gap(x, z) > 620 || !G.dry(x, z) || P.sites.some((q) => Math.hypot(q.x - x, q.z - z) < (q.hero ? 190 : 260))) continue;
      for (let a = 0; a < 8; a++) {
        const yaw = a * TAU / 8, c = Math.cos(yaw), n = Math.sin(yaw), Q = []; let ok = true, near = R, sum = 0, w = 0, rough = 0, y0 = Infinity, y1 = -Infinity; for (const p of thin) { const u = x + p[0] * c - p[1] * n, v = z + p[0] * n + p[1] * c; if (!G.dry(u, v) || !G.dry(u + 14, v) || !G.dry(u - 14, v) || !G.dry(u, v + 14) || !G.dry(u, v - 14)) { ok = false; break; } const d = gap(u, v); near = Math.min(near, d); if (d < 48) { ok = false; break; } const y = G.y(u, v); Q.push(y); sum += y; w += wood(u, v); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (!ok || y0 < 1.6) continue; for (let i = 0; i < Q.length; i++) rough += Math.abs(Q[(i + 1) % Q.length] - Q[i]) + Math.abs(Q[(i + 2) % Q.length] - 2 * Q[(i + 1) % Q.length] + Q[i]);
        const score = rough / Q.length * 26 + (y1 - y0) * .9 - w / Q.length * 14 + Math.max(0, town(x, z) - 1300) * .02 + Math.max(0, 80 - near) * .1; if (!best || score < best.score) best = { score, x, z, yaw, near, fall: y1 - y0 };
      }
    } return best;
  }

  /** The way in: from the line (x, z) to the nearest street, round what is wet, steep or built on. → [[x, z] …] or null. */
  function lane(g, G, T) {
    // What is built out there (works, quarries, the stadium), on the same squares the way is looked for on.
    const P = g.city.works, shutAt = new Set(), bar = (x, z, r) => { for (let u = Math.floor((x - r) / 16); u <= Math.floor((x + r) / 16); u++) for (let v = Math.floor((z - r) / 16); v <= Math.floor((z + r) / 16); v++) shutAt.add(u * 4096 + v); }, solid = (x, z) => shutAt.has(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); for (const b of P.blocks) bar(b.x, b.z, Math.hypot(b.w, b.depth) / 2 + 5); for (const q of P.sites) bar(q.x, q.z, Math.hypot(q.w || 60, q.d || 60) / 2 + 8);
    const c = 16, half = g.span / 2 - 30, N = Math.floor(half * 2 / c), id = (x, z) => Math.round((z + half) / c) * (N + 1) + Math.round((x + half) / c), X = (k) => k % (N + 1) * c - half, Z = (k) => Math.floor(k / (N + 1)) * c - half, D = new Map(), from = new Map(), heap = [], push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return t; };
    const inside = (x, z) => Math.hypot(x - T.x, z - T.z) < T.reach + 20 && T.near(x, z).d < HALF + 9, start = new Set(); for (let i = 0; i < T.line.length; i += 4) for (const e of [-1, 1]) { const p = T.at(i * T.step, e * 22), k = id(p.x, p.z); if (T.near(p.x, p.z).d > 16 && T.outside(p.x, p.z) && !start.has(k)) { start.add(k); D.set(k, 0); push(k, 0); } }
    for (let n = 0; heap.length && n < 60000; n++) {
      const [d, k] = pop(); if (d > D.get(k)) continue; const x = X(k), z = Z(k), q = G.street(x, z); if (q && q.r.city && !q.r.bridge && q.gap < 14) { const out = [[q.x, q.z], [x, z]]; let v = k; while (from.has(v)) { v = from.get(v); out.push([X(v), Z(v)]); } const e = out[out.length - 1], j = T.near(e[0], e[1]); out.push([j.x, j.z]); return smooth(out); }
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { if (!i && !j) continue; const u = x + i * c, w = z + j * c; if (Math.abs(u) > half || Math.abs(w) > half) continue; const m = id(u, w); if (!G.dry(u, w) || !G.dry((x + u) / 2, (z + w) / 2) || G.built(u, w, 5) || G.built((x + u) / 2, (z + w) / 2, 4) || inside(u, w) || solid(u, w)) continue; const l = Math.hypot(i, j) * c, up = Math.abs(G.y(u, w) - G.y(x, z)) / l; if (up > .3) continue; const e = d + l * (1 + up * 9); if (!(D.get(m) <= e)) { D.set(m, e); from.set(m, k); push(m, e); } }
    } return null;
  }
  const smooth = (L) => { for (let r = 0; r < 4; r++) L = L.map((p, i) => (i && i < L.length - 1 ? [(L[i - 1][0] + 2 * p[0] + L[i + 1][0]) / 4, (L[i - 1][1] + 2 * p[1] + L[i + 1][1]) / 4] : p)); return L; };

  /** The circuit as a thing one can ask about. */
  function shape(line, x, z, yaw) {
    const n = line.length; let len = 0; const cum = [0]; for (let i = 1; i <= n; i++) { len += Math.hypot(line[i % n][0] - line[i - 1][0], line[i % n][1] - line[i - 1][1]); cum.push(len); } const step = len / n, T = { name: NAME, x, z, yaw, line, len, step, half: HALF, reach: Math.max(...line.map((p) => Math.hypot(p[0] - x, p[1] - z))) };
    const seg = (i, X, Z) => { const a = line[i], b = line[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = clamp(((X - a[0]) * dx + (Z - a[1]) * dz) / (l * l), 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t; return { i, s: (cum[i] + l * t) % len, d: Math.hypot(X - px, Z - pz), side: ((X - px) * -dz + (Z - pz) * dx) >= 0 ? 1 : -1, dx: dx / l, dz: dz / l, x: px, z: pz }; };
    /** hint: the place in the line it was last (one's own stretch of road is looked at first: another may run close by). */
    T.near = (X, Z, hint) => { let b = null; if (hint != null) { for (let k = -14; k <= 14; k++) { const q = seg((hint + k + n) % n, X, Z); if (!b || q.d < b.d) b = q; } if (b.d < HALF + 8) return b; } for (let i = 0; i < n; i++) { const q = seg(i, X, Z); if (!b || q.d < b.d) b = q; } return b; };
    T.at = (s, off = 0) => { s = ((s % len) + len) % len; const i = Math.min(n - 1, Math.floor(s / step)), a = line[i], b = line[(i + 1) % n], u = clamp((s - cum[i]) / (cum[i + 1] - cum[i]), 0, 1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return { x: a[0] + dx * u - dz / l * off, z: a[1] + dz * u + dx / l * off, yaw: Math.atan2(dx, -dz) }; };
    T.outside = (X, Z) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const a = line[i], b = line[j]; if ((a[1] > Z) !== (b[1] > Z) && X < (b[0] - a[0]) * (Z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return !c; };
    /** How sharply it turns at each place, a little smoothed: 1/m, to the right above 0. */
    const h = line.map((p, i) => Math.atan2(line[(i + 1) % n][0] - p[0], -(line[(i + 1) % n][1] - p[1]))); T.bend = h.map((_, i) => { let a = h[(i + 2) % n] - h[(i + n - 3) % n]; a = Math.atan2(Math.sin(a), Math.cos(a)); return a / (5 * step); }); T.gates = Array.from({ length: GATES }, (_, k) => len * (k + 1) / (GATES + 1));
    // Golden feathers, where the road is straight enough to choose: now on one side, now on the other.
    T.feathers = []; let last = -60; for (let i = 14; i < n - 6; i++) if (i * step - last > 95 && Math.abs(T.bend[i]) < .012) { last = i * step; T.feathers.push({ s: last, ...T.at(last, T.feathers.length % 2 ? 2.6 : -2.6) }); } return T;
  }

  /** The ground under the road made to run evenly, and brought back to what it was on either side. */
  function level(g, L, closed, half, soft, most) {
    const n = L.length, at = (i) => (closed ? (i + n * 4) % n : clamp(i, 0, n - 1)), step = Math.hypot(L[1][0] - L[0][0], L[1][1] - L[0][1]), m = Math.max(2, Math.round(26 / step)); let Y = L.map((p) => W.ground.at(g, p[0], p[1])); const e0 = Y[0], e1 = Y[n - 1];
    for (let r = 0; r < 3; r++) Y = Y.map((_, i) => { let s = 0, c = 0; for (let k = -m; k <= m; k++) { s += Y[at(i + k)]; c++; } return s / c; }); if (!closed) { const k = (i) => clamp(1 - Math.min(i, n - 1 - i) * step / 40, 0, 1); Y = Y.map((y, i) => y + ((i * 2 < n ? e0 : e1) - y) * k(i)); }
    for (let r = 0; r < 200; r++) { let moved = false; for (let i = closed ? 0 : 1; i < n; i++) { const j = at(i - 1), d = Y[i] - Y[j], lim = most * step; if (Math.abs(d) > lim) { const e = (Math.abs(d) - lim) / 2 * Math.sign(d); Y[i] -= e; Y[j] += e; moved = true; } } if (!moved) break; }
    const reach = half + soft, { span, cell, H } = g, N = g.n, top = new Map(), idx = (v) => (v + span / 2) / cell;
    L.forEach((p, q) => { for (let j = Math.max(0, Math.floor(idx(p[1] - reach))); j <= Math.min(N - 1, Math.ceil(idx(p[1] + reach))); j++) for (let i = Math.max(0, Math.floor(idx(p[0] - reach))); i <= Math.min(N - 1, Math.ceil(idx(p[0] + reach))); i++) { const d = Math.hypot(i * cell - span / 2 - p[0], j * cell - span / 2 - p[1]); if (d > reach) continue; const k = j * N + i, w = 1 / (d * d + 2) ** 3; let t = top.get(k); if (!t) top.set(k, t = [0, 0, Infinity]); t[0] += w * Y[q]; t[1] += w; t[2] = Math.min(t[2], d); } });
    for (const [k, [s, w, d]] of top) if (H[k] > .5) { const t = clamp((d - half) / soft, 0, 1); H[k] = Math.max(.9, s / w + (H[k] - s / w) * t * t * (3 - 2 * t)); }
  }

  function lay(g, WK2 = WK) {
    const P = WK2.plan(g); if (!P || !g.city) return null; const G = W.ground(g), C = curve(), q = find(g, G, WK2, C); if (!q) return null; const c = Math.cos(q.yaw), n = Math.sin(q.yaw), line = C.map(([a, b]) => [q.x + a * c - b * n, q.z + a * n + b * c]), T = shape(line, q.x, q.z, q.yaw); T.fall = q.fall;
    level(g, line, true, HALF + 5, 20, .055); T.lane = lane(g, G, T); if (T.lane) level(g, T.lane, false, 4, 7, .16);
    g.roads.push({ line: [...line, line[0]], half: HALF, paved: true, city: false, track: true, kind: 'raceway', name: NAME }); if (T.lane) g.roads.push({ line: T.lane, half: 2, paved: false, city: false, track: true, kind: 'lane', name: LANE });
    for (let s = 0; s < T.len; s += 13) { const p = T.at(s); P.camps.push({ x: p.x, z: p.z, r: HALF + 9 }); } T.sights = sights(T); return T;
  }

  /* ------------------------------------------------------------------------------------------------ what stands about it */
  const RED = [.74, .1, .08], WHITE = [.92, .91, .87], BLACK = [.05, .05, .06], STEEL = [.42, .44, .46], GOLD = [1, .7, .2], RUBBER = [.045, .045, .05];
  /** Boxes that follow the road, from s0 to s1, off to one side of it: each on the ground where it lies. */
  function strip(M, T, at, s0, s1, off, w, l, h, col) { const n = Math.max(1, Math.round((s1 - s0) / l)); for (let i = 0; i < n; i++) { const p = T.at(s0 + (i + .5) * l, off), q = T.at(s0 + i * l, off), r = T.at(s0 + (i + 1) * l, off), a = at.y(q.x, q.z) + h, b = at.y(r.x, r.z) + h, L = Math.hypot(r.x - q.x, r.z - q.z) / 2 + .01, C = typeof col === 'function' ? col(i) : col; M.at(p.x, 0, p.z, p.yaw); const F = [[-w / 2, a, L], [w / 2, a, L], [w / 2, b, -L], [-w / 2, b, -L]]; M.face(F, C, K.paint, [0, .1, 1], [0, 1, 0]); if (h > .06) for (const e of [-1, 1]) M.face([[e * w / 2, a - h - .1, L], [e * w / 2, b - h - .1, -L], [e * w / 2, b, -L], [e * w / 2, a, L]], C, K.paint, [0, .1, 1], [e, 0, 0]); } }
  /** The bends worth a sign: [{ s0, s1, turn (+1 right) }]. */
  function bends(T) { const out = [], n = T.line.length; let b = null; for (let i = 0; i < n; i++) { const v = T.bend[i]; if (Math.abs(v) > .017) { const t = Math.sign(v); if (b && b.turn === t && i * T.step - b.s1 < 12) { b.s1 = i * T.step; b.top = Math.max(b.top, Math.abs(v)); } else out.push(b = { s0: i * T.step, s1: i * T.step, turn: t, top: Math.abs(v) }); } } return out.filter((q) => q.s1 - q.s0 > 9); }
  function chequer(M, x0, y0, z, w, h, cols, rows, side = 1) { const a = w / cols, b = h / rows; for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) M.face([[x0 + i * a, y0 + j * b, z], [x0 + (i + 1) * a, y0 + j * b, z], [x0 + (i + 1) * a, y0 + (j + 1) * b, z], [x0 + i * a, y0 + (j + 1) * b, z]], (i + j) % 2 ? BLACK : WHITE, K.paint, [0, .1, 1], [0, 0, side]); }
  function gantry(M, T, at) {
    const p = T.at(0), y = at.y(p.x, p.z), w = HALF + 2.6; M.at(p.x, 0, p.z, p.yaw);
    for (const e of [-1, 1]) { for (const z of [-.45, .45]) M.bar([e * w, y - 1, z], [e * w, y + 6.2, z], .16, STEEL); for (let i = 0; i < 6; i++) M.bar([e * w, y + i, i % 2 ? .45 : -.45], [e * w, y + i + 1, i % 2 ? -.45 : .45], .07, STEEL); M.box(e * w - .7, e * w + .7, y - .6, y + .35, -.9, .9, [.6, .59, .56], K.concrete); }
    M.box(-w - .3, w + .3, y + 5.2, y + 6.5, -.22, .22, [.1, .13, .16], K.paint, [0, .3, 1], true); chequer(M, -w, y + 5.35, .235, w * 2, 1, 26, 2, 1); chequer(M, -w, y + 5.35, -.235, w * 2, 1, 26, 2, -1);
    for (let i = 0; i < 5; i++) for (const z of [.3, -.3]) M.turned((i - 2) * 1.1, z, [[.2, y + 4.75], [.24, y + 4.9], [.2, y + 5.08]], 12, i < 2 ? RED : GOLD, K.lamp, [2, 0, 0]);
    for (const e of [-1, 1]) for (let i = 0; i < 22; i++) for (let j = 0; j < 2; j++) if (e > 0) { const a = -HALF + i * .5, z = -.5 + j * .5; M.face([[a, y + .055, z], [a + .5, y + .055, z], [a + .5, y + .055, z + .5], [a, y + .055, z + .5]], (i + j) % 2 ? BLACK : WHITE, K.paint, [0, .1, 1], [0, 1, 0]); } // the line itself
  }
  const inside = (T) => { const p = T.at(0, 22); return T.outside(p.x, p.z) ? -1 : 1; };
  /** By the line: a stand of benches, the loft the pigeons come from, and a very large pigeon in stone. */
  function paddock(M, T, at) {
    const e = -inside(T); { const p = T.at(-26, e * (HALF + 11)), y = at.y(p.x, p.z); M.at(p.x, 0, p.z, p.yaw + (e > 0 ? Math.PI / 2 : -Math.PI / 2)); for (let i = 0; i < 5; i++) { M.box(-11, 11, y - 1, y + .5 + i * .45, -1.2 - i * .9, -.3 - i * .9, [.62, .61, .58], K.concrete); M.box(-10.8, 10.8, y + .5 + i * .45, y + .62 + i * .45, -.85 - i * .9, -.4 - i * .9, i % 2 ? RED : WHITE, K.wood); } for (const x of [-10.5, 0, 10.5]) { M.bar([x, y, -5], [x, y + 5.4, -5], .2, STEEL); M.bar([x, y + 5.4, -5], [x, y + 5, .4], .16, STEEL); } M.face([[-11.4, y + 5.55, -5.3], [11.4, y + 5.55, -5.3], [11.4, y + 5.1, .8], [-11.4, y + 5.1, .8]], [.35, .12, .1], K.corrugated, [0, .2, 1], [0, 1, 0]); M.face([[-11.4, y + 5.5, -5.3], [11.4, y + 5.5, -5.3], [11.4, y + 5.05, .8], [-11.4, y + 5.05, .8]], [.3, .3, .3], K.corrugated, [0, .2, 1], [0, -1, 0]); }
    { const p = T.at(16, e * (HALF + 9)), y = at.y(p.x, p.z); M.at(p.x, 0, p.z, p.yaw + (e > 0 ? Math.PI / 2 : -Math.PI / 2)); for (const [x, z] of [[-1.7, -1.3], [1.7, -1.3], [-1.7, 1.3], [1.7, 1.3]]) M.box(x - .12, x + .12, y - 1, y + 1.6, z - .12, z + .12, [.36, .24, .15], K.wood); M.box(-2, 2, y + 1.6, y + 3.9, -1.6, 1.6, [.86, .84, .78], K.wood, [0, 0, 1], true); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) M.box(-1.7 + i * .6, -1.3 + i * .6, y + 1.95 + j * .9, y + 2.45 + j * .9, 1.6, 1.63, BLACK, K.paint); M.box(-2.1, 2.1, y + 1.78, y + 1.86, 1.5, 2.1, [.36, .24, .15], K.wood, [0, 0, 1], true); for (const s of [-1, 1]) M.face([[s * 2.3, y + 3.8, -1.9], [s * 2.3, y + 3.8, 1.9], [0, y + 5.1, 1.9], [0, y + 5.1, -1.9]], [.42, .14, .1], K.corrugated, [0, .1, 1], [s, 1, 0]); for (const z of [1.6, -1.6]) M.face([[-2, y + 3.9, z], [2, y + 3.9, z], [0, y + 5.05, z]], [.86, .84, .78], K.wood, [0, 0, 1], [0, 0, z]); chequer(M, -.8, y + 4.1, 1.64, 1.6, .4, 8, 2, 1); }
  }
  /** Where the lane leaves the street: a post with a wing on it, pointing up the hill, that says nothing else. */
  function post(M, T, at) { const L = T.lane, a = L[Math.min(2, L.length - 1)], b = L[Math.min(3, L.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = a[0] - (b[1] - a[1]) / l * 3.6, z = a[1] + (b[0] - a[0]) / l * 3.6, y = at.y(x, z); M.at(x, 0, z, Math.atan2(a[0] - b[0], b[1] - a[1]) + Math.PI); M.bar([0, y - .8, 0], [.05, y + 2.3, 0], .13, [.36, .24, .15], K.wood); M.box(-.75, .75, y + 1.5, y + 2.2, .07, .13, [.8, .76, .66], K.wood, [0, 0, 1], true); chequer(M, -.7, y + 1.56, .135, .56, .58, 4, 4, 1); M.face([[.02, y + 1.7, .14], [.4, y + 1.7, .14], [.4, y + 1.58, .14], [.7, y + 1.85, .14], [.4, y + 2.12, .14], [.4, y + 2, .14], [.02, y + 2, .14]], RED, K.paint, [0, .1, 1], [0, 0, 1]); chequer(M, -.7, y + 1.56, .065, .56, .58, 4, 4, -1); }
  function sights(T) {
    const out = [], add = (id, x, z, far, f) => out.push({ x, z, far, site: { id: 'raceway-' + id }, build(at) { const M = WK.maker(); f(M, at); return M.mesh(); } }), B = bends(T), p0 = T.at(0);
    add('line', p0.x, p0.z, 900, (M, at) => { gantry(M, T, at); paddock(M, T, at); }); const parts = 8; for (let k = 0; k < parts; k++) { const s0 = T.len * k / parts, s1 = T.len * (k + 1) / parts, m = T.at((s0 + s1) / 2); add('road' + k, m.x, m.z, 420, (M, at) => {
      for (const e of [-1, 1]) strip(M, T, at, s0, s1, e * (HALF - .35), .16, 2.4, .05, WHITE);
      for (const b of B) { const a = Math.max(s0, b.s0 - 9), z = Math.min(s1, b.s1 + 9); if (z - a < 2) continue; strip(M, T, at, a, z, b.turn * (HALF + .05), .95, 1.8, .09, (i) => (Math.round(a / 1.8 + i) % 2 ? RED : WHITE)); }
      for (const b of B) if (b.top > .026) for (let s = b.s0 - 4; s <= b.s1 + 4; s += 8.5) { if (s < s0 || s >= s1) continue; const p = T.at(s, -b.turn * (HALF + 6)), y = at.y(p.x, p.z); if (T.near(p.x, p.z).d < HALF + 4) continue; M.at(p.x, 0, p.z, p.yaw); for (const q of [-2.1, -1.4, -.7, 0, .7, 1.4, 2.1]) for (let h = 0; h < 3; h++) M.turned(0, q, [[.24, y + h * .27 - .05], [.35, y + h * .27 + .02], [.35, y + h * .27 + .2], [.24, y + h * .27 + .27]], 9, h === 1 ? WHITE : RUBBER, K.paint); // tyres
        const c = T.at(s, -b.turn * (HALF + 7.4)), Y = at.y(c.x, c.z); M.at(c.x, 0, c.z, p.yaw + Math.PI); for (const x of [-.9, .9]) M.bar([x, Y - .6, 0], [x, Y + 1.5, 0], .09, STEEL); M.box(-1.3, 1.3, Y + 1.2, Y + 2.3, -.04, .04, [.9, .72, .12], K.paint, [0, .2, 1], true); const t = -b.turn; for (const o of [-.75, 0, .75]) M.face([[o - t * .3, Y + 1.32, .05], [o + t * .02, Y + 1.32, .05], [o + t * .34, Y + 1.75, .05], [o + t * .02, Y + 2.18, .05], [o - t * .3, Y + 2.18, .05], [o + t * .02, Y + 1.75, .05]], BLACK, K.paint, [0, .2, 1], [0, 0, 1]); } // which way it goes
    }); }
    if (T.lane) add('post', T.lane[0][0], T.lane[0][1], 260, (M, at) => post(M, T, at)); return out;
  }

  /* ------------------------------------------------------------------------------------------------ a lap, and who is in it */
  /** A lap by the book: no faster than each corner allows, nor than one can brake and pick up in between. top m/s, grip g. */
  function pace(T, top, grip = .95) {
    const n = T.line.length, ds = T.step, v = T.bend.map((b) => Math.min(top * .97, Math.sqrt(grip * 9.81 / Math.max(1e-4, Math.abs(b))))); for (let r = 0; r < 2; r++) { for (let i = 0; i < n; i++) { const a = v[(i + n - 1) % n]; v[i] = Math.min(v[i], Math.sqrt(a * a + 2 * 4.6 * ds)); } for (let i = n - 1; i >= 0; i--) { const a = v[(i + 1) % n]; v[i] = Math.min(v[i], Math.sqrt(a * a + 2 * 7.5 * ds)); } }
    const cum = [0]; for (let i = 0; i < n; i++) cum.push(cum[i] + ds * 2 / (v[i] + v[(i + 1) % n])); const time = cum[n]; return { time, v, at(t) { t = clamp(t, 0, time); let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= t) lo = m; else hi = m; } return (lo + (t - cum[lo]) / (cum[hi] - cum[lo])) * ds; }, when(s) { const i = clamp(Math.floor(s / ds), 0, n - 1); return cum[i] + (cum[i + 1] - cum[i]) * clamp(s / ds - i, 0, 1); } };
  }
  const clock = (t) => (t == null ? '–' : (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') : '') + (t % 60).toFixed(1));

  /** The race. state (kept with the game): { found, beat (how many of them have been), laps, best: { [ride]: s } }. */
  function race(T, o) {
    const P = pace(T, o.top, o.grip), emit = o.emit || (() => {}), st = o.state || {}, ride = o.ride || 'car'; st.beat = st.beat || 0; st.laps = st.laps || 0; st.best = st.best || {};
    const R = { T, P, state: st, on: false, running: false, spoiled: false, t: 0, gate: 0, s: 0, d: Infinity, away: 0, wrong: 0, boost: 0, delta: null, taken: new Set(), perched: 0, tick, leave, rival, foe: () => RIVALS[Math.min(st.beat, RIVALS.length - 1)], par: () => P.time * R.foe().k, best: () => st.best[ride] ?? null, stop() { R.running = false; R.t = 0; R.gate = 0; R.delta = null; R.spoiled = false; R.taken.clear(); hint = null; last = null; } }; let hint = null, last = null;
    const wrap = (d) => ((d + T.len * 1.5) % T.len) - T.len / 2;
    function begin(t) { R.running = true; R.spoiled = false; R.t = t; R.gate = 0; R.delta = null; R.taken.clear(); emit('go', { rival: R.foe() }); }
    /** Over the line: a lap, if all of it was driven. */
    function over(late) {
      if (!R.running) return begin(late); if (R.spoiled || R.gate < T.gates.length) { const v = R.spoiled; begin(late); if (!v) emit('void', {}); return; }
      const time = R.t - late, foe = R.foe(), par = R.par(), was = R.best(), beat = time < par, first = beat && st.beat < RIVALS.length; st.laps++; if (was == null || time < was) st.best[ride] = Math.round(time * 100) / 100; if (first) st.beat++; emit('lap', { time, was, best: was == null || time < was, par, beat, first, rival: foe, all: st.beat >= RIVALS.length }); begin(late);
    }
    function leave(why) { if (!R.on) return; R.on = false; R.stop(); R.boost = 0; emit('off', { why }); }
    function tick(dt, me) {
      const low = !(me.up > 6); if (Math.hypot(me.x - T.x, me.z - T.z) > T.reach + 60) { if (R.on) leave('left'); hint = null; R.d = Infinity; return R; } const q = T.near(me.x, me.z, hint); hint = q.i; R.s = q.s; R.d = q.d; R.i = q.i;
      if (!st.found && low && q.d < HALF + 3) { st.found = 1; emit('found', {}); }
      if (!R.on) { if (me.mode !== 'drive' || q.d > HALF || me.hunted) return R; R.on = true; R.away = R.wrong = 0; R.stop(); hint = q.i; emit('on', { rival: R.foe() }); }
      if (me.mode !== 'drive') { leave('foot'); return R; } R.away = q.d > HALF + 9 ? R.away + dt : 0; if (R.away > 5 || q.d > 70) { leave('left'); return R; }
      const along = (Math.sin(me.yaw) * q.dx - Math.cos(me.yaw) * q.dz) * Math.sign(me.speed || 1); R.wrong = along < -.35 && Math.abs(me.speed) > 3 ? R.wrong + dt : 0; if (R.running) R.t += dt; R.boost = Math.max(0, R.boost - dt);
      for (let i = 0; i < T.feathers.length; i++) { const f = T.feathers[i]; if (!R.taken.has(i) && Math.hypot(f.x - me.x, f.z - me.z) < 2.6) { R.taken.add(i); R.boost = 1.7; emit('feather', { i }); } }
      if (last != null) { const ds = wrap(q.s - last), v = Math.max(6, Math.abs(me.speed)); if (Math.abs(ds) > 30 + v * dt * 2) { if (R.running && !R.spoiled) { R.spoiled = true; emit('void', { cut: true }); } } // across the grass to another stretch of it
        else { const was = last, now = was + ds; if (now >= T.len) over(clamp((now - T.len) / v, 0, dt)); else if (now < 0) { if (R.running) R.stop(); hint = q.i; } else if (R.running && !R.spoiled && R.gate < T.gates.length && was < T.gates[R.gate] && now >= T.gates[R.gate]) { const g = T.gates[R.gate++]; R.delta = R.t - P.when(g) * R.foe().k; emit('gate', { n: R.gate, delta: R.delta }); } } }
      last = q.s; return R;
    }
    /** Where the pigeon is: { x, z, yaw, up, fly, s }. Before the start it waits on the gantry; home first, it goes back up there. */
    function rival() { const p = T.at(0), top = { ...p, up: 6.5, fly: false, s: 0 }; if (!R.running) return top; const k = R.foe().k, t = R.t / k; if (t >= P.time) return { ...top, home: true }; const s = P.at(t), i = Math.floor(s / T.step), q = T.at(s, clamp(T.bend[Math.min(i, T.bend.length - 1)] * 70, -2.4, 2.4)), up = Math.min(1, t / 1.2, (P.time - t) / 1.2); return { ...q, up: 6.5 + (2.1 - 6.5) * up * up * (3 - 2 * up), fly: true, s, bend: T.bend[Math.min(i, T.bend.length - 1)] }; }
    return R;
  }
  return { NAME, LANE, HALF, RIVALS, lay, curve, shape, pace, race, clock, bends };
});
