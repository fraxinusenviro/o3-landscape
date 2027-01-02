/* OZONE Coastal Systems: the raster and line tools the coast is worked out with (coastkit.js).
 *
 * Seeded noise, an exact distance transform that also says WHICH cell was nearest, the lowest level at which each cell is
 * joined to the sea, contour lines of a grid, and ridges and channels drawn into a heightmap along a line. No DOM.
 * A grid is n × n nodes, row 0 north; a place is x east, z south, in metres from the middle. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneCoastKit = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /** A generator of numbers in [0, 1) from a seed. */
  function rng(seed) { let s = (seed | 0) ^ 0x9e3779b9; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /** Smooth gradient noise, about −1 to 1, features about one unit across. */
  function noise2(seed) {
    const P = new Uint8Array(512), r = rng(seed), q = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; } for (let i = 0; i < 512; i++) P[i] = q[i & 255];
    const GX = new Float32Array(256), GY = new Float32Array(256); for (let i = 0; i < 256; i++) { const a = i / 256 * 2 * Math.PI; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
    return (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = i & 255, b = j & 255, fu = u * u * u * (u * (u * 6 - 15) + 10), fv = v * v * v * (v * (v * 6 - 15) + 10);
      const g = (ii, jj, du, dv) => { const h = P[P[ii] + jj]; return GX[h] * du + GY[h] * dv; };
      const A = g(a, b, u, v), B = g(a + 1 & 255, b, u - 1, v), C = g(a, b + 1 & 255, u, v - 1), D = g(a + 1 & 255, b + 1 & 255, u - 1, v - 1);
      return ((A + (B - A) * fu) * (1 - fv) + (C + (D - C) * fu) * fv) * 1.5;
    };
  }
  function fbm(noise, x, y, oct, gain) { let s = 0, a = 1, t = 0; for (let o = 0; o < oct; o++) { s += a * noise(x, y); t += a; a *= gain || 0.5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / t; }

  /** Distance (in cells) from every node to the nearest node where mask is set, and that node's index (Felzenszwalb and
   *  Huttenlocher 2012). `reflect` nodes: none; a mask with nothing set gives Infinity and −1. */
  function distance(mask, n, rows) { // rows: for a grid that is not square
    const m_ = rows || n, N = n * m_, INF = 1e12, g = new Float64Array(N).fill(INF), at = new Int32Array(N).fill(-1), d = new Float32Array(N), near = new Int32Array(N).fill(-1);
    for (let i = 0; i < n; i++) { // down each column: the nearest set node in the column
      let last = -1; for (let j = 0; j < m_; j++) { const k = j * n + i; if (mask[k]) last = j; if (last >= 0) { g[k] = (j - last) * (j - last); at[k] = last * n + i; } }
      last = -1; for (let j = m_ - 1; j >= 0; j--) { const k = j * n + i; if (mask[k]) last = j; if (last >= 0) { const q = (last - j) * (last - j); if (q < g[k]) { g[k] = q; at[k] = last * n + i; } } }
    }
    const v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let j = 0; j < m_; j++) { // along each row: the lower envelope of the parabolas
      const o = j * n; let m = -1;
      for (let q = 0; q < n; q++) { const f = g[o + q]; if (f >= INF) continue; let s = -INF;
        while (m >= 0) { const p = v[m]; s = ((f + q * q) - (g[o + p] + p * p)) / (2 * q - 2 * p); if (s <= z[m]) m--; else break; }
        if (m < 0) s = -INF; m++; v[m] = q; z[m] = s; z[m + 1] = INF; }
      if (m < 0) { for (let q = 0; q < n; q++) d[o + q] = Infinity; continue; }
      let k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[o + q] = Math.sqrt((q - p) * (q - p) + g[o + p]); near[o + q] = at[o + p]; }
    }
    return { d, near };
  }

  /** The lowest level the sea must reach for its water to come to each node, by any way round (a priority flood from the
   *  seeds). On open ground it is the ground's own height; in a hollow it is the height of the lip. 1 cm steps in a bucket
   *  queue. seeds: node indexes that are open sea. */
  function joinLevel(H, n, seeds) {
    const N = n * n, L = new Float32Array(N).fill(NaN); let lo = Infinity, hi = -Infinity; for (let k = 0; k < N; k++) { if (H[k] < lo) lo = H[k]; if (H[k] > hi) hi = H[k]; }
    const Q = 0.01, nb = Math.ceil((hi - lo) / Q) + 2, head = new Int32Array(nb).fill(-1), next = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const put = (k, l) => { L[k] = l; done[k] = 1; const b = Math.floor((l - lo) / Q); next[k] = head[b]; head[b] = k; };
    for (const k of seeds) if (!done[k]) put(k, H[k]);
    for (let b = 0; b < nb; b++) while (head[b] >= 0) {
      const k = head[b]; head[b] = next[k]; const i = k % n, j = (k / n) | 0, l = L[k];
      for (let q = 0; q < 8; q++) { const a = i + (q === 0 || q === 4 || q === 6 ? 1 : q === 1 || q === 5 || q === 7 ? -1 : 0), c = j + (q === 2 || q === 4 || q === 5 ? 1 : q === 3 || q === 6 || q === 7 ? -1 : 0); if (a < 0 || c < 0 || a >= n || c >= n) continue;
        const r = c * n + a; if (done[r]) continue; if (q > 3 && Math.min(H[k - i + a], H[c * n + i]) > Math.max(l, H[r])) continue; // water does not pass between two corners
        put(r, H[r] > l ? H[r] : l); }
    }
    for (let k = 0; k < N; k++) if (!done[k]) L[k] = Infinity;
    return L;
  }

  /** Connected groups of the nodes where `mask` is set (4-way): a label a node (0: none) and each group's size in nodes. */
  function groups(mask, n, rows) {
    const N = n * (rows || n), id = new Int32Array(N), q = new Int32Array(N), size = [0]; let m = 0;
    for (let s = 0; s < N; s++) { if (!mask[s] || id[s]) continue; m++; let end = 1; q[0] = s; id[s] = m;
      for (let t = 0; t < end; t++) { const k = q[t], i = k % n; if (i > 0 && mask[k - 1] && !id[k - 1]) { id[k - 1] = m; q[end++] = k - 1; } if (i < n - 1 && mask[k + 1] && !id[k + 1]) { id[k + 1] = m; q[end++] = k + 1; }
        if (k >= n && mask[k - n] && !id[k - n]) { id[k - n] = m; q[end++] = k - n; } if (k < N - n && mask[k + n] && !id[k + n]) { id[k + n] = m; q[end++] = k + n; } }
      size.push(end); }
    return { id, size, count: m };
  }

  /** Lines along which a grid passes `level` (marching squares), in node units: [[i, j], …] each, the higher side on the left. */
  function contours(F, n, level) {
    const next = new Map(), pt = new Map(), key = (k, v) => k * 2 + v; // a crossing on the edge from node k to the right (0) or down (1)
    const cross = (k, v) => { const id = key(k, v); if (!pt.has(id)) { const a = F[k], b = F[v ? k + n : k + 1], t = clamp((level - a) / (b - a), 0, 1), i = k % n, j = (k / n) | 0; pt.set(id, v ? [i, j + t] : [i + t, j]); } return id; };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const k = j * n + i, a = F[k] > level, b = F[k + 1] > level, c = F[k + n + 1] > level, d = F[k + n] > level, s = a | b << 1 | c << 2 | d << 3; if (!s || s === 15) continue;
      const T = () => cross(k, 0), R = () => cross(k + 1, 1), B = () => cross(k + n, 0), L = () => cross(k, 1), put = (x, y) => next.set(x, y);
      switch (s) { case 1: put(T(), L()); break; case 2: put(R(), T()); break; case 3: put(R(), L()); break; case 4: put(B(), R()); break; case 5: put(T(), L()); put(B(), R()); break; case 6: put(B(), T()); break; case 7: put(B(), L()); break;
        case 8: put(L(), B()); break; case 9: put(T(), B()); break; case 10: put(R(), T()); put(L(), B()); break; case 11: put(R(), B()); break; case 12: put(L(), R()); break; case 13: put(T(), R()); break; case 14: put(L(), T()); break; }
    }
    const into = new Set(next.values()), lines = [], used = new Set();
    const walk = (s) => { const l = [pt.get(s)]; let k = s; used.add(k); for (;;) { const m = next.get(k); if (m === undefined) break; l.push(pt.get(m)); if (used.has(m)) break; used.add(m); k = m; } if (l.length > 1) lines.push(l); };
    for (const s of next.keys()) if (!into.has(s)) walk(s);
    for (const s of next.keys()) if (!used.has(s)) walk(s);
    return lines;
  }

  /** A line smoothed by cutting its corners (Chaikin), its ends kept. */
  function smooth(line, times) { let l = line; for (let t = 0; t < (times || 2); t++) { const o = [l[0]]; for (let i = 0; i < l.length - 1; i++) { const a = l[i], b = l[i + 1]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(l[l.length - 1]); l = o; } return l; }
  const lengthOf = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };

  /** Visit every node within reach(t) metres of a line: f(k, d, t) with d its distance (m) and t how far along (0..1). Each
   *  node is visited once, at its nearest point. G: { n, cell, half }. */
  function along(G, line, reach, f) {
    const { n, cell, half } = G, total = lengthOf(line) || 1, best = new Map(); let run = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, l = Math.sqrt(l2); if (!l) continue;
      const R = Math.max(reach(run / total), reach((run + l) / total)) + cell, i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R + half) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R + half) / cell)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - R + half) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + R + half) / cell));
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) { const x = q * cell - half, z = j * cell - half, u = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), d = Math.hypot(x - ax - u * dx, z - az - u * dz); if (d > R) continue; const k = j * n + q, b = best.get(k); if (!b || d < b[0]) best.set(k, [d, (run + u * l) / total]); }
      run += l;
    }
    for (const [k, [d, t]] of best) if (d <= reach(t)) f(k, d, t);
  }
  /** A channel cut along a line: half its width and its bed's level (m) as functions of t; banks sloping up over `bank` m. */
  function channel(G, H, line, half, bed, bank, may) { // may(k): whether a node may be cut
    const c = G.cell; along(G, line, (t) => half(t) + bank, (k, d, t) => { if (may && !may(k)) return; const w = half(t), b = bed(t), y = d <= w ? b + (d / Math.max(w, .1)) ** 2 * Math.min(.35, Math.abs(b) * .2) : null, e = y !== null ? y : lerp(b, H[k], sm(w, w + bank, d)); if (e < H[k]) { const thin = Math.min(1, (w * 2 + c * .35) / c); H[k] = lerp(H[k], e, thin); } });
  }
  /** The cheapest way over the grid from one place to another: cost(k) a node (Infinity: no way), found by Dijkstra inside the box
   *  round both with `room` m to spare. → its points, thinned to one every `every` nodes, or null. */
  function route(G, cost, from, to, room, every) {
    const { n, cell, half } = G, I = (v) => clamp(Math.round((v + half) / cell), 0, n - 1), a = [I(from[0]), I(from[1])], b = [I(to[0]), I(to[1])], r = Math.ceil(room / cell), i0 = Math.max(0, Math.min(a[0], b[0]) - r), i1 = Math.min(n - 1, Math.max(a[0], b[0]) + r), j0 = Math.max(0, Math.min(a[1], b[1]) - r), j1 = Math.min(n - 1, Math.max(a[1], b[1]) + r), w = i1 - i0 + 1, h = j1 - j0 + 1;
    const D = new Float64Array(w * h).fill(Infinity), up = new Int32Array(w * h).fill(-1), shut = new Uint8Array(w * h), Q = heap(), s = (a[1] - j0) * w + a[0] - i0, e = (b[1] - j0) * w + b[0] - i0; D[s] = 0; Q.push(s, 0);
    while (Q.size()) { const k = Q.pop(); if (shut[k]) continue; shut[k] = 1; if (k === e) break; const i = k % w, j = (k / w) | 0; for (let q = 0; q < 8; q++) { const di = [1, -1, 0, 0, 1, 1, -1, -1][q], dj = [0, 0, 1, -1, 1, -1, 1, -1][q], x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= w || y >= h) continue; const m = y * w + x; if (shut[m]) continue; const v = D[k] + cost((y + j0) * n + x + i0) * (q > 3 ? 1.41421 : 1); if (v < D[m]) { D[m] = v; up[m] = k; Q.push(m, v); } } }
    if (!(D[e] < Infinity)) return null; const o = []; for (let k = e; k >= 0; k = up[k]) o.push([(k % w + i0) * cell - half, (((k / w) | 0) + j0) * cell - half]); o.reverse(); const last = o[o.length - 1], l = o.filter((_, i) => i % every === 0); if (l[l.length - 1] !== last) l.push(last); return l;
  }
  /** A queue that gives back the node with the least cost. */
  function heap() {
    const C = [], V = []; return { size: () => V.length,
      push(v, c) { let i = V.length; V.push(v); C.push(c); while (i) { const p = (i - 1) >> 1; if (C[p] <= c) break; C[i] = C[p]; V[i] = V[p]; i = p; } C[i] = c; V[i] = v; },
      pop() { const top = V[0], c = C.pop(), v = V.pop(), m = V.length; if (m) { let i = 0; for (;;) { let a = 2 * i + 1; if (a >= m) break; if (a + 1 < m && C[a + 1] < C[a]) a++; if (C[a] >= c) break; C[i] = C[a]; V[i] = V[a]; i = a; } C[i] = c; V[i] = v; } return top; } };
  }
  /** A ridge laid along a line: its crest's level and its half width (m) as functions of t. Ground already higher is left. */
  function ridge(G, H, line, half, crest, out) {
    along(G, line, (t) => half(t) * 2.4, (k, d, t) => { const w = half(t), y = crest(t) - (d / w) ** 2 * Math.max(.4, Math.min(3, w * .05)); if (y > H[k]) { if (out) out(k, y - H[k], t); H[k] = y; } });
  }
  /** A grid read between its nodes at a place (m). */
  const sampler = (G, F) => { const { n, cell, half } = G; return (x, z) => { const i = clamp((x + half) / cell, 0, n - 1.0001), j = clamp((z + half) / cell, 0, n - 1.0001), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * n + a; return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + n] * (1 - u) + F[k + n + 1] * u) * v; }; };
  /** A grid blurred `times` over with a box `r` nodes each way. */
  function blur(F, n, r, times) { let A = Float32Array.from(F), B = new Float32Array(A.length); for (let t = 0; t < (times || 1); t++) for (const [s, l] of [[1, n], [n, 1]]) { for (let q = 0; q < n; q++) { let sum = 0, c = 0; const o = q * l; for (let i = 0; i < Math.min(r, n); i++) { sum += A[o + i * s]; c++; } for (let i = 0; i < n; i++) { if (i + r < n) { sum += A[o + (i + r) * s]; c++; } if (i - r - 1 >= 0) { sum -= A[o + (i - r - 1) * s]; c--; } B[o + i * s] = sum / c; } } [A, B] = [B, A]; } return A; }
  /** A grid on another number of nodes over the same square. */
  function resample(F, n, m) { const o = new Float32Array(m * m), q = (n - 1) / (m - 1); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = Math.min(n - 1.0001, i * q), y = Math.min(n - 1.0001, j * q), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, k = b * n + a; o[j * m + i] = (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + n] * (1 - u) + F[k + n + 1] * u) * v; } return o; }

  return { clamp, lerp, sm, rng, noise2, fbm, distance, joinLevel, groups, contours, smooth, lengthOf, along, channel, route, heap, ridge, sampler, blur, resample };
});
