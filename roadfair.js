/* OZONE LANDSCAPE — roads made fair (3.1): the lines of a city's streets as curves, in place of the straight pieces they were drawn up in.
 *
 *   const L = OzoneRoadFair.lines(q)     q: { links: [{ id, line, half, from, to (node ids), hold }], nodes: [{ id, p }], walls: [{ x, z, w, d, a }], keep: [{ x, z, r }], wet(x, z) }
 *                                        → Map of link id → its new line (only those that have changed)
 *   OzoneRoadFair.of(g, N, o)            the same of a world: o { hold(link): it stays where it is, keep }
 *
 * WHAT HOLDS. Every junction stays where it is, and so does what `hold` says (a bridge, a raceway). Where one road goes on through a junction,
 * its two arms are given one direction there, so that it does not kink in the middle of a crossing; close to a junction of three or more, each arm
 * comes in straight (roaddetail.js rounds the kerbs of straight arms). In between, a line is the smoothing spline of what it was: of all lines
 * the one that bends least for how far it strays. Where straying would bring it to a wall, to water, to something kept or to another road,
 * it is held to the first line there, harder each time, until it is clear. If it never is, the road stays as it was.
 *
 * Pure (no DOM), tested in test/roadfair.test.js. The same line from the same roads, always. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, M = factory(node ? require('./roadworks') : root.OzoneRoadWorks); if (node) module.exports = M; else root.OzoneRoadFair = M; })(typeof self !== 'undefined' ? self : this, function (RW) {
  'use strict';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), STEP = 4, SPAN = 21, FAR = 7, ROOM = 2.4, APART = 4, THROUGH = Math.cos(42 * Math.PI / 180), IN = 15, STUB = 17;
  const { cumOf, along, toWall } = RW, unit = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, round = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
  const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };

  /** A grid of whatever has a box: near(x, z) → those whose box, and `pad` round it, a point is in. */
  function grid(items, box, S = 48) {
    const m = new Map(); for (const it of items) { const [a, b, c, d] = box(it); for (let i = Math.floor(a / S); i <= Math.floor(c / S); i++) for (let j = Math.floor(b / S); j <= Math.floor(d / S); j++) { const k = i * 65536 + j; if (!m.has(k)) m.set(k, []); m.get(k).push(it); } } const none = []; return (x, z) => m.get(Math.floor(x / S) * 65536 + Math.floor(z / S)) || none;
  }
  /** Least bending for least straying: the points p that make Σ w (p − q)² + k Σ (second difference of p)² least. A banded system, once for x and once for z. */
  function spline(Q, w, k) {
    const n = Q.length, A = new Float64Array(n), B = new Float64Array(n), C = new Float64Array(n), X = new Float64Array(n), Z = new Float64Array(n);
    for (let i = 0; i < n; i++) { A[i] = w[i]; X[i] = w[i] * Q[i][0]; Z[i] = w[i] * Q[i][1]; }
    for (let i = 1; i < n - 1; i++) { A[i - 1] += k; A[i] += 4 * k; A[i + 1] += k; B[i - 1] -= 2 * k; B[i] -= 2 * k; C[i - 1] += k; } // B: next to the diagonal, C: one farther
    for (let i = 0; i < n; i++) { for (const [d, E] of [[1, B], [2, C]]) { if (i + d >= n) continue; const f = E[i] / A[i]; A[i + d] -= f * E[i]; if (d === 1) { if (i + 2 < n) B[i + 1] -= f * C[i]; } X[i + d] -= f * X[i]; Z[i + d] -= f * Z[i]; } }
    const out = Array(n); for (let i = n - 1; i >= 0; i--) { let x = X[i], z = Z[i]; if (i + 1 < n) { x -= B[i] * out[i + 1][0]; z -= B[i] * out[i + 1][1]; } if (i + 2 < n) { x -= C[i] * out[i + 2][0]; z -= C[i] * out[i + 2][1]; } out[i] = [x / A[i], z / A[i]]; } return out;
  }
  /** The fewest points that keep a line within `tol` of itself. */
  function thin(P, tol = .035) { const keep = new Uint8Array(P.length), todo = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1; while (todo.length) { const [a, b] = todo.pop(); let best = tol, at = -1; for (let i = a + 1; i < b; i++) { const d = segD(P[i][0], P[i][1], P[a], P[b]); if (d > best) { best = d; at = i; } } if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); } } return P.filter((p, i) => keep[i]); }

  function lines(q) {
    const nodes = new Map(q.nodes.map((n) => [n.id, { ...n, arms: [] }])), out = new Map(), wet = q.wet || (() => false), keep = q.keep || [];
    for (const l of q.links) { l.cum = cumOf(l.line); l.len = l.cum[l.cum.length - 1]; for (const end of [0, 1]) { const n = nodes.get(end ? l.to : l.from), s = Math.min(12, l.len * .45), a = l.len < STUB && !l.hold ? l.line[end ? 0 : l.line.length - 1] : along(l.line, l.cum, end ? l.len - s : s); n.arms.push({ l, end, d: unit(a[0] - n.p[0], a[1] - n.p[1]) }); } }
    // One direction through each junction, for the two arms that go straightest on: that of what is held, if either is.
    for (const n of nodes.values()) {
      const A = n.arms.slice(), pairs = []; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const c = -(A[i].d[0] * A[j].d[0] + A[i].d[1] * A[j].d[1]); if (c > (A.length === 2 ? .2 : THROUGH)) pairs.push([c + Math.min(A[i].l.half, A[j].l.half) * .02, A[i], A[j]]); }
      pairs.sort((a, b) => b[0] - a[0]); const done = new Set(); for (const [, a, b] of pairs) { if (done.has(a) || done.has(b) || a.l === b.l) continue; done.add(a); done.add(b); const t = a.l.hold ? [-a.d[0], -a.d[1]] : b.l.hold ? b.d : unit(b.d[0] - a.d[0], b.d[1] - a.d[1]); b.t = t; a.t = [-t[0], -t[1]]; }
      for (const a of A) { a.t = a.t || a.d; a.free = A.length === 1; a.in = A.length < 3 ? 0 : IN; }
    }
    const wall = grid(q.walls, (b) => { const r = Math.hypot(b.w, b.d) / 2 + 16; return [b.x - r, b.z - r, b.x + r, b.z + r]; }), segs = []; for (const l of q.links) for (let i = 1; i < l.line.length; i++) segs.push({ l, a: l.line[i - 1], b: l.line[i] });
    const beside = grid(segs, ({ a, b }) => [Math.min(a[0], b[0]) - 34, Math.min(a[1], b[1]) - 34, Math.max(a[0], b[0]) + 34, Math.max(a[1], b[1]) + 34]), end = new Map(); for (const n of nodes.values()) for (const a of n.arms) end.set(a.l.id + a.end, a);

    for (const l of q.links) {
      if (l.hold) continue; const n = Math.max(3, Math.round(l.len / STEP)), ds = l.len / n, Q = Array.from({ length: n + 1 }, (_, i) => { const p = along(l.line, l.cum, i * ds); return [p[0], p[1]]; }), arms = [end.get(l.id + 0), end.get(l.id + 1)];
      /** Whether a point is worse off than the first line was there. */
      const bad = (p, o) => {
        const [x, z] = p, [x0, z0] = o, off = Math.hypot(x - x0, z - z0); if (off < .05) return false; if (off > FAR) return true;
        for (const b of wall(x, z)) { const d = toWall(x, z, b); if (d < l.half + ROOM && d < toWall(x0, z0, b) - .02) return true; }
        for (const k of keep) { const d = Math.hypot(x - k.x, z - k.z); if (d < k.r + l.half + 2 && d < Math.hypot(x0 - k.x, z0 - k.z)) return true; }
        const r = l.half + 1; if (wet(x, z) || wet(x + r, z) || wet(x - r, z) || wet(x, z + r) || wet(x, z - r)) return true;
        for (const s of beside(x, z)) { const e = s.l; if (e === l) continue; const meets = e.from === l.from || e.from === l.to || e.to === l.from || e.to === l.to, d = segD(x, z, s.a, s.b); if (meets ? d < e.half + l.half + 1 && d < .8 * segD(x0, z0, s.a, s.b) && Math.min(Math.hypot(x - Q[0][0], z - Q[0][1]), Math.hypot(x - Q[n][0], z - Q[n][1])) > 9 : d < off + l.half + e.half + APART && d < segD(x0, z0, s.a, s.b)) return true; }
        return false;
      };
      // From one junction straight on to the next, a few metres off: with no room for a curve, it is straight.
      if (l.len < STUB) { const A = Q[0], B = Q[n], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L > 3 && l.line.length > 2 && Q.every((o, i) => !bad([A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n], o))) { out.set(l.id, [l.line[0], l.line[l.line.length - 1]]); continue; } if (l.len < 9) continue; }
      // How much of its new direction at the ends it is given: all of it, less, or that of its own first line.
      let best = null; for (const [turn, share] of [[1, 1], [1, .55], [.5, .55], [0, .6]]) {
        const w = new Float64Array(n + 1).fill(1), T = Q.map((p) => p.slice()); w[0] = w[n] = 1e9; let ok = true;
        arms.forEach((a, e) => {
          if (a.free) return; const t = unit(a.d[0] + (a.t[0] - a.d[0]) * turn, a.d[1] + (a.t[1] - a.d[1]) * turn), far = Math.min(a.in * share, l.len * .3), P = Q[e ? n : 0], m = Math.max(1, Math.round(far / ds));
          for (let i = 1; i <= m && i < n / 2; i++) { const k = e ? n - i : i; T[k] = [P[0] + t[0] * i * ds, P[1] + t[1] * i * ds]; w[k] = 1e6; if (a.in && bad(T[k], Q[k])) ok = false; }
        });
        if (!ok) continue; let P = null, left = 1; for (let turnN = 0; turnN < 14 && left; turnN++) { P = spline(T, w, (SPAN / ds) ** 4 / 16); left = 0; for (let i = 1; i < n; i++) if (w[i] < 1e6 && bad(P[i], Q[i])) { left++; for (const [k, f] of [[i, 5], [i - 1, 2.6], [i + 1, 2.6], [i - 2, 1.6], [i + 2, 1.6]]) if (k > 0 && k < n && w[k] < 1e5) w[k] *= f; } }
        if (!left) { best = P; break; }
      }
      if (!best) continue; const L = thin(best).map(round); L[0] = l.line[0]; L[L.length - 1] = l.line[l.line.length - 1]; if (L.some((p, i) => i && p[0] === L[i - 1][0] && p[1] === L[i - 1][1])) continue; out.set(l.id, L);
    }
    return out;
  }
  function of(g, N, o = {}) {
    const h = g.span / 2, at = (x, z) => clamp(Math.round((z + h) / g.cell), 0, g.n - 1) * g.n + clamp(Math.round((x + h) / g.cell), 0, g.n - 1), wet = (x, z) => { const k = at(x, z); return !!((g.sea ? g.sea[k] : !g.biome[k]) || g.lake[k]); };
    return lines({ links: N.links.map((l) => ({ id: l.id, line: l.line, half: l.half, from: l.from, to: l.to, hold: !!o.hold(l) })), nodes: N.nodes.map((n, i) => ({ id: i, p: n.p })), walls: g.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w || 12, d: b.depth || 12, a: b.angle || 0 })), keep: o.keep, wet });
  }
  /** How much a line turns at its sharpest, and how sharply for its length (radians): of those that come and go within `reach` m. */
  function bends(L) { let most = 0; for (let i = 1; i < L.length - 1; i++) { const [a, b, c] = [L[i - 1], L[i], L[i + 1]]; most = Math.max(most, Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])))); } return most; }
  return { lines, of, spline, thin, bends };
});
