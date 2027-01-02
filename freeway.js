/* THE FREEWAY (3.1): a ring road round the middle of a city, four lanes and two shoulders each way, a concrete barrier down its median and
 * steel guardrails along its edges; over the streets on viaducts, through the hills in cuttings, with ramps on and off at its interchanges.
 * It is laid over a finished city and changes none of its roads. Pure: no DOM, no GL.
 *   OzoneFreeway.lay(g, { keep })          → F, kept as g.freeway; null where there is no room for one. keep: [{ x, z, r }] left alone
 *   F.deck(x, z, from, out)                → what a wheel or a foot at the height `from` stands on there: { y, w, s, part, … }; null: not on it
 *   F.rail(x, z, r, from, over)            → the rail or barrier a circle runs into there: { nx, nz, depth, kind: 'guardrail' | 'median' | 'pier', … }; over: one who jumps, and is clear of what is lower than their feet
 *   F.burst(hit, along)                    a guardrail given way there; F.breaks(mass) → the speed square on (m/s) it gives way at
 *   F.traffic(options)                     → what goes along it (tick, list)
 *   F.sights                               → its meshes, piece by piece, for g.city.sights (freewaykit.js)
 * The way round: s in metres, clockwise as the map is seen (east of north first); w metres to the right of the middle as s goes. Traffic keeps to the
 * right: with s on the side w > 0 (dir 1), against it where w < 0 (dir -1). */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneFreeway = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (n, f) => root[n] || (typeof require === 'function' ? require(f) : null), TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  /* Across: the barrier's middle at 0, the inner shoulder, four lanes, the outer shoulder and its rail. */
  const LANES = 4, LANE = 3.6, INNER = 1.7, FIRST = INNER, LAST = INNER + LANES * LANE, RAIL = LAST + 2.9, HALF = RAIL + .5;
  const STEP = 6, CLEAR = 6.7, THICK = 1.3, GRADE = .045, BANKED = 4.2; // over a street (m, road to road); how thick a deck; how steep; how high on a bank before it is a viaduct
  const RAMP = 3.1, RAMPL = 210, RAMPG = .075;                         // half a ramp, how long, how steep

  /* ---------------------------------------------------------------------------------------------- the ground it is laid over */
  /** What may be pulled down to make room: low, of no great size, and nobody's landmark. */
  // (4.8) A lot is weighed as the building it was given: by its whole height where its upper floors are now tiers (b.lotHeight), and
  // without the wings, terraces and crowns buildgen.js has added to it (b.more), which go where their building goes.
  const tall = (b) => b.lotHeight || b.height || 9, plain = (b) => tall(b) < 17 && Math.max(b.w || 8, b.depth || 8) < 46 && !b.landmark && !b.keep;
  function land(g, keep) {
    const { n, span, cell, H } = g, c = 12, M = Math.ceil(span / c), far = new Float32Array(M * M).fill(1e3), id = (x, z) => clamp(Math.floor((z + span / 2) / c), 0, M - 1) * M + clamp(Math.floor((x + span / 2) / c), 0, M - 1);
    const y = (x, z) => { const i = clamp((x + span / 2) / cell, 0, n - 1.001), j = clamp((z + span / 2) / cell, 0, n - 1.001), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
    const bar = (x, z, r) => { for (let u = x - r; u <= x + r; u += c) for (let v = z - r; v <= z + r; v += c) far[id(u, v)] = 0; };
    const soft = new Map(), S = 40, lots = g.buildings.filter((b) => !b.more && !b.farm); /* (4.15) a farm in the fields does not turn it aside: one in its way goes */ for (const b of lots) if (plain(b)) { const k = Math.floor(b.x / S) * 4096 + Math.floor(b.z / S); if (!soft.has(k)) soft.set(k, []); soft.get(k).push(b); }
    const homes = (x, z, R) => { let n = 0; for (let u = Math.floor((x - R) / S); u <= Math.floor((x + R) / S); u++) for (let v = Math.floor((z - R) / S); v <= Math.floor((z + R) / S); v++) for (const b of soft.get(u * 4096 + v) || []) if (Math.hypot(b.x - x, b.z - z) < R) n += .5 + tall(b) * (b.w || 8) * (b.depth || 8) / 1400; return n; };
    const near = (x, z, R) => { for (let u = Math.floor((x - R - 30) / S); u <= Math.floor((x + R + 30) / S); u++) for (let v = Math.floor((z - R - 30) / S); v <= Math.floor((z + R + 30) / S); v++) for (const b of every.get(u * 4096 + v) || []) { const d = Math.hypot(b.x - x, b.z - z) - Math.max(b.w || 8, b.depth || 8) / 2; if (d < R && d > HALF - 2) return true; } return false; }; // beside it: what is under it goes
    const every = new Map(); for (const b of lots) { const k = Math.floor(b.x / S) * 4096 + Math.floor(b.z / S); if (!every.has(k)) every.set(k, []); every.get(k).push(b); }
    for (const b of lots) { if (plain(b)) continue; const w = (b.w || 8) / 2, d = (b.depth || 8) / 2, a = b.angle || 0, cs = Math.cos(a), sn = Math.sin(a); for (let u = -w; u <= w + .1; u += Math.max(4, w)) for (let v = -d; v <= d + .1; v += Math.max(4, d)) far[id(b.x + u * cs - v * sn, b.z + u * sn + v * cs)] = 0; }
    for (const q of keep) bar(q.x, q.z, q.r);
    for (const r of g.roads) if (r.track) for (const p of r.line) bar(p[0], p[1], r.half);
    for (const e of [1, -1]) for (let q = 0; q < M * M; q++) { const k = e > 0 ? q : M * M - 1 - q, i = k % M, j = (k - i) / M, see = (a, b, d) => { if (i + a >= 0 && i + a < M && j + b >= 0 && j + b < M) far[k] = Math.min(far[k], far[k + b * M + a] + d); }; see(-e, 0, c); see(0, -e, c); see(-e, -e, c * 1.414); see(e, -e, c * 1.414); }
    // Streets, by the square they pass through.
    const B = 60, at = new Map(); for (const r of g.roads) if (r.kind !== 'driveway') for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], q = { a, b, r, i }; for (let u = Math.floor(Math.min(a[0], b[0]) / B); u <= Math.floor(Math.max(a[0], b[0]) / B); u++) for (let v = Math.floor(Math.min(a[1], b[1]) / B); v <= Math.floor(Math.max(a[1], b[1]) / B); v++) { const k = u * 4096 + v; if (!at.has(k)) at.set(k, []); at.get(k).push(q); } }
    const streets = (x, z, R, f) => { const seen = new Set(); for (let u = Math.floor((x - R) / B); u <= Math.floor((x + R) / B); u++) for (let v = Math.floor((z - R) / B); v <= Math.floor((z + R) / B); v++) for (const q of at.get(u * 4096 + v) || []) if (!seen.has(q)) { seen.add(q); f(q); } };
    const wet = (x, z) => { const k = clamp(Math.round((z + span / 2) / cell), 0, n - 1) * n + clamp(Math.round((x + span / 2) / cell), 0, n - 1); return !!(g.sea[k] || g.lake && g.lake[k]) || H[k] < .9; };
    return { y, wet, streets, homes, near, gap: (x, z) => far[id(x, z)] };
  }

  /* ------------------------------------------------------------------------------------------------------- the way round */
  const even = (L, step) => { const cum = [0]; for (let i = 1; i <= L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i % L.length][0] - L[i - 1][0], L[i % L.length][1] - L[i - 1][1])); const all = cum[L.length], n = Math.round(all / step), out = []; let k = 0; for (let i = 0; i < n; i++) { const s = all * i / n; while (cum[k + 1] < s) k++; const u = (s - cum[k]) / (cum[k + 1] - cum[k] || 1), a = L[k], b = L[(k + 1) % L.length]; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } return out; };
  /** (4.7.3) What a metre over water costs it, against one over open land: it is a road of the land, and crosses water only where it must. */
  const WET = 11;
  /** (4.7.3) Where the ring is drawn round: not the middle of town, if that is by the sea, but as far inland of it as lets a ring of `near` lie on land. */
  function inland(g, G, C, near) {
    const lim = g.span / 2 - 140, sea = (x, z) => { let w = 0; for (let a = 0; a < 40; a++) { const t = a / 40 * TAU, px = x + Math.sin(t) * near, pz = z - Math.cos(t) * near; if (Math.abs(px) > lim || Math.abs(pz) > lim || G.wet(px, pz)) w++; } return w / 40; };
    let best = C, bs = sea(C.x, C.z); if (bs < .04) return C;
    for (let r = 150; r <= Math.min(1500, near * 1.25); r += 150) for (let a = 0; a < 16; a++) { const x = C.x + Math.sin(a / 16 * TAU) * r, z = C.z - Math.cos(a / 16 * TAU) * r; if (Math.abs(x) > lim || Math.abs(z) > lim || G.wet(x, z)) continue; const v = sea(x, z) + r / 6000; if (v < bs - 1e-9) { bs = v; best = { x, z }; } }
    return best;
  }
  function round(g, G, C, near) {
    const K = 120, R0 = 600, DR = 24, lim = g.span / 2 - 120, N = Math.floor((Math.min(lim * 1.2, 2600) - R0) / DR), cost = new Float32Array(K * N), bad = 1e4;
    for (let a = 0; a < K; a++) for (let r = 0; r < N; r++) {
      const R = R0 + r * DR; let c = 0; for (const e of [-.33, 0, .33]) { const t = (a + e) / K * TAU, x = C.x + Math.sin(t) * R, z = C.z - Math.cos(t) * R; if (Math.abs(x) > lim || Math.abs(z) > lim) { c += bad; continue; }
        const q = G.gap(x, z), w = R * TAU / K / 3; if (q < HALF + 9) c += bad * (1.3 - q / (HALF + 9)); else if (q < 60) c += (60 - q) * .02 * w; if (G.wet(x, z)) c += WET * w; c += G.homes(x, z, HALF + 9) * 13;
        let s = 0; G.streets(x, z, 20, (e2) => { const u = e2.b[0] - e2.a[0], v = e2.b[1] - e2.a[1], l = Math.hypot(u, v) || 1, k = clamp(((x - e2.a[0]) * u + (z - e2.a[1]) * v) / (l * l), 0, 1); if (Math.hypot(x - e2.a[0] - u * k, z - e2.a[1] - v * k) < 20 + e2.r.half) s = Math.max(s, .25 + 1.6 * Math.abs(Math.cos(t) * u / l + Math.sin(t) * v / l) ** 4); }); c += s * w;
        const h = G.y(x, z); c += Math.abs(G.y(x + 30 * Math.sin(t), z - 30 * Math.cos(t)) - h) * .06 * w; }
      cost[a * N + r] = c + Math.abs(R - near) * .035 * TAU * R / K / 10 + R * .035;
    }
    // Twice round, so that where it is begun leaves no mark; what it turns out and in costs, and more the more sharply.
    const T = K * 2 + 8, best = new Float32Array(T * N).fill(1e9), from = new Int32Array(T * N); for (let r = 0; r < N; r++) best[r] = cost[r];
    for (let t = 1; t < T; t++) for (let r = 0; r < N; r++) for (let d = -2; d <= 2; d++) { const q = r + d; if (q < 0 || q >= N) continue; const was = from[(t - 1) * N + q] - q, bend = t > 1 ? -was - -d : 0, v = best[(t - 1) * N + q] + cost[t % K * N + r] + Math.abs(d) * 5 + bend * bend * 14; if (v < best[t * N + r]) { best[t * N + r] = v; from[t * N + r] = q; } }
    let r = 0; for (let q = 1; q < N; q++) if (best[(T - 1) * N + q] < best[(T - 1) * N + r]) r = q; const P = []; for (let t = T - 1; t > 0; t--) { if (t <= K + 4 && t > 4) P[t % K] = r; r = from[t * N + r]; }
    let L = P.map((q, a) => { const t = a / K * TAU, R = R0 + q * DR; return [C.x + Math.sin(t) * R, C.z - Math.cos(t) * R]; });
    // Drawn as one curve: smoothed, and pushed off again from what it came too near.
    L = even(L, 24); const turn = (i) => { const n = L.length, a = L[(i + n - 2) % n], b = L[i], c = L[(i + 2) % n], v = Math.atan2(b[0] - a[0], b[1] - a[1]), w = Math.atan2(c[0] - b[0], c[1] - b[1]); return Math.abs(Math.atan2(Math.sin(w - v), Math.cos(w - v))) / 48; };
    for (let k = 0; k < 90; k++) { L = L.map((p, i) => { const n = L.length, a = L[(i + n - 1) % n], b = L[(i + 1) % n], c = L[(i + n - 2) % n], d = L[(i + 2) % n]; let x = (c[0] + 2 * a[0] + 3 * p[0] + 2 * b[0] + d[0]) / 9, z = (c[1] + 2 * a[1] + 3 * p[1] + 2 * b[1] + d[1]) / 9; const q = G.gap(x, z), want = HALF + 14; if (q < want && k < 60) { const e = 14, u = G.gap(x + e, z) - G.gap(x - e, z), v = G.gap(x, z + e) - G.gap(x, z - e), l = Math.hypot(u, v) || 1, m = (want - q) * .5; x += u / l * m; z += v / l * m; } return k < 60 || turn(i) > 1 / 210 ? [x, z] : p; }); }
    return even(L, STEP);
  }
  /** How near the middle of the road a building comes (its corners and the middles of its sides). */
  const edges = (b) => { const w = (b.w || 8) / 2, d = (b.depth || 8) / 2, c = Math.cos(b.angle || 0), s = Math.sin(b.angle || 0); return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [0, 0]].map(([u, v]) => [b.x + u * w * c - v * d * s, b.z + u * w * s + v * d * c]); };

  /* ------------------------------------------------------------------------------------------------------- the road itself */
  function shape(line) {
    const n = line.length, cum = [0]; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(line[i % n][0] - line[i - 1][0], line[i % n][1] - line[i - 1][1]));
    const len = cum[n], step = len / n, F = { line, n, len, step, HALF, RAIL, LANE, LANES, FIRST, LAST }, B = 48, at = new Map(), wrap = (s) => ((s % len) + len) % len;
    line.forEach((p, i) => { const R = HALF + 14 + step; for (let u = Math.floor((p[0] - R) / B); u <= Math.floor((p[0] + R) / B); u++) for (let v = Math.floor((p[1] - R) / B); v <= Math.floor((p[1] + R) / B); v++) { const k = u * 65536 + v; if (!at.has(k)) at.set(k, []); at.get(k).push(i); } });
    const dir = line.map((p, i) => { const a = line[(i + n - 1) % n], b = line[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    F.wrap = wrap; F.ahead = (a, b) => { const d = wrap(b - a); return d > len / 2 ? d - len : d; };
    /** The place on the road nearest (x, z), if it is on it or by it: { s, w, dx, dz } (dx, dz: the way s goes). One object, used again. */
    const Q = { s: 0, w: 0, dx: 1, dz: 0, i: 0, t: 0 };
    F.near = (x, z) => {
      const L = at.get(Math.floor(x / B) * 65536 + Math.floor(z / B)); if (!L) return null; let bi = -1, bd = 1e9; for (const i of L) { const p = line[i], d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; bi = i; } } if (bd > (HALF + 14 + step) ** 2) return null;
      const p = line[bi], fwd = (x - p[0]) * dir[bi][0] + (z - p[1]) * dir[bi][1] >= 0, i = fwd ? bi : (bi + n - 1) % n, j = (i + 1) % n, a = line[i], b = line[j], da = dir[i], db = dir[j];
      // Between two stations by the lines square to them, so that s runs on evenly round a bend and w is the same on both sides of a station.
      const ua = (x - a[0]) * da[0] + (z - a[1]) * da[1], ub = (b[0] - x) * db[0] + (b[1] - z) * db[1], t = clamp(ua / (ua + ub || 1), 0, 1), px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t; let dx = da[0] + (db[0] - da[0]) * t, dz = da[1] + (db[1] - da[1]) * t; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      Q.i = i; Q.t = t; Q.s = (i + t) * step; Q.dx = dx; Q.dz = dz; Q.w = (x - px) * -dz + (z - pz) * dx; return Q;
    };
    /** The point w to the right of the middle at s → [x, z, dx, dz]. */
    F.point = (s, w = 0) => { s = wrap(s) / step; const i = Math.floor(s) % n, j = (i + 1) % n, t = s - Math.floor(s), a = line[i], b = line[j]; let dx = dir[i][0] + (dir[j][0] - dir[i][0]) * t, dz = dir[i][1] + (dir[j][1] - dir[i][1]) * t; const l = Math.hypot(dx, dz); dx /= l; dz /= l; return [a[0] + (b[0] - a[0]) * t - dz * w, a[1] + (b[1] - a[1]) * t + dx * w, dx, dz]; };
    return F;
  }

  /** How high it runs, station by station: over what it must clear, by the lie of the land elsewhere, never steeper than GRADE. */
  function level(F, g, G) {
    const { n, line, step } = F, base = new Float32Array(n), low = new Float32Array(n), over = new Uint8Array(n), wet = new Uint8Array(n), m = (r) => Math.round(r / step), at = (i) => ((i % n) + n) % n;
    for (let i = 0; i < n; i++) { let s = 0, w = 0; for (const o of [-15, -7, 0, 7, 15]) { const p = F.point(i * step, o); s += Math.max(0, G.y(p[0], p[1])); if (G.wet(p[0], p[1])) w++; } base[i] = s / 5; wet[i] = w > 0 ? 1 : 0; }
    const mean = (A, r) => { const out = new Float32Array(n), k = m(r); let s = 0; for (let i = -k; i <= k; i++) s += A[at(i)]; for (let i = 0; i < n; i++) { out[i] = s / (2 * k + 1); s += A[at(i + k + 1)] - A[at(i - k)]; } return out; };
    let free = mean(mean(base, 60), 60); for (let i = 0; i < n; i++) low[i] = wet[i] ? base[i] + 8 : Math.max(free[i], base[i] - 5) + .3;
    F.streets = []; const seen = new Set();
    for (const r of g.roads) { if (r.track) continue; let was = null; for (let k = 1; k < r.line.length; k++) { const a = r.line[k - 1], b = r.line[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = Math.max(1, Math.ceil(l / 4)); for (let j = 0; j <= c; j++) {
      const x = a[0] + (b[0] - a[0]) * j / c, z = a[1] + (b[1] - a[1]) * j / c, q = F.near(x, z); if (!q || Math.abs(q.w) > HALF + 14) { was = null; continue; } const h = Math.max(G.y(x, z), r.bridge ? 2.5 : 0);
      if (Math.abs(q.w) < HALF + r.half + 3) for (let e = -m(r.half + 5); e <= m(r.half + 5); e++) { const i = at(Math.round(q.s / step) + e); low[i] = Math.max(low[i], h + CLEAR); over[i] = 1; }
      if (was && was.w * q.w <= 0 && was.w !== q.w && Math.abs(F.ahead(was.s, q.s)) < 40) { const cr = Math.abs(q.dx * (b[1] - a[1]) - q.dz * (b[0] - a[0])) / (l || 1), id = r + '/' + Math.round(q.s); if (!seen.has(id)) { seen.add(id); F.streets.push({ r, s: F.wrap(was.s + F.ahead(was.s, q.s) * Math.abs(was.w) / (Math.abs(was.w) + Math.abs(q.w) || 1)), square: cr, y: h, half: r.half, lean: (q.dx * (b[0] - a[0]) + q.dz * (b[1] - a[1])) / ((q.dx * (b[1] - a[1]) - q.dz * (b[0] - a[0])) || 1e-6) }); } }
      was = { s: q.s, w: q.w }; } } }
    // Up to every one of them at the grade, and rounded over their tops: the highest within 54 m either way, then its mean over as much.
    const Y = Float32Array.from(low); for (let r = 0; r < 2; r++) { for (let i = 0; i < n * 2; i++) Y[at(i)] = Math.max(Y[at(i)], Y[at(i - 1)] - GRADE * step); for (let i = n * 2; i > 0; i--) Y[at(i)] = Math.max(Y[at(i)], Y[at(i + 1)] - GRADE * step); }
    const k = m(54), top = new Float32Array(n); for (let i = 0; i < n; i++) { let v = -1e9; for (let e = -k; e <= k; e++) v = Math.max(v, Y[at(i + e)]); top[i] = v; } F.Y = mean(mean(top, 26), 26);
    // On the ground, or in the air: by turns, none of them short.
    const air = new Uint8Array(n); for (let i = 0; i < n; i++) { const h = F.Y[i] - base[i]; air[i] = wet[i] || over[i] || h > BANKED ? 1 : 0; if (!air[i] && h > .8) { const p = F.point(i * step, 0); if (G.near(p[0], p[1], HALF + 4 + h * 2)) air[i] = 1; } } const runs = (want, least) => { let i0 = -1; for (let i = 0; i < n; i++) if (air[i] !== want && air[at(i + 1)] === want) { i0 = i + 1; break; } if (i0 < 0) return; for (let i = i0; i < i0 + n;) { if (air[at(i)] !== want) { i++; continue; } let j = i; while (air[at(j)] === want && j < i + n) j++; if ((j - i) * step < least) for (let q = i; q < j; q++) air[at(q)] = 1 - want; i = j; } }; runs(0, 60);
    F.base = base; F.air = air; F.wet = wet;
    const lerp = (A) => (s) => { s = F.wrap(s) / step; const i = Math.floor(s) % n, t = s - Math.floor(s); return A[i] + (A[(i + 1) % n] - A[i]) * t; }; F.y = lerp(F.Y); F.under = lerp(base); F.up = (s) => air[Math.round(F.wrap(s) / step) % n] === 1;
    // Where there is not the room to go under it, it is walled up to its deck.
    F.shut = new Uint8Array(n); for (let i = 0; i < n; i++) F.shut[i] = air[i] && !wet[i] && !over[i] && F.Y[i] - THICK - base[i] < 2.5 ? 1 : 0;
  }

  /* --------------------------------------------------------------------------------------------------------- on and off */
  /** Every ramp there is room for, and of these the best, well apart. A ramp is told as the road is: by s, how far out (w) and how high (y). side 1: on the
   *  right of the middle; end -1: before its street as s goes, 1: beyond it. */
  function ramps(F, g, G, homes) {
    const all = [], MOST = .088;
    for (const c of F.streets) {
      if (c.square < .8 || c.half < 3.4 || c.r.paved === false || c.r.bridge || c.r.track) continue;
      for (const side of [1, -1]) for (const end of [-1, 1]) {
        const out = RAIL + RAMP + 1.6, lean = c.lean * out * side, foot = toStreet(F, G, c, F.wrap(c.s + lean + end * (c.half + 1.2 + Math.abs(c.lean) * RAMP)), side, end, out), [x, z] = F.point(foot, side * out), y0 = G.y(x, z) + .12, drop = F.y(foot + end * 120) - y0; if (drop < 2 || drop > 12 || G.wet(x, z)) continue;
        const slope = Math.max(70, drop / MOST + 34), L = slope + 96, top = F.wrap(foot + end * L); let ok = true, cost = 0;
        // No other street in its way while it is not high enough to pass over it, and dry ground to stand on.
        for (let d = 0; ok && d < L; d += 6) { const s = foot + end * d, h = y0 + drop * smooth(d / slope); for (const w of [out - RAMP, out + RAMP]) { const p = F.point(s, side * w); if (G.wet(p[0], p[1])) cost += 1; if (d > 5 && h - G.y(p[0], p[1]) < 5.9) G.streets(p[0], p[1], 14, (e) => { const u = e.b[0] - e.a[0], v = e.b[1] - e.a[1], l = Math.hypot(u, v) || 1, k = clamp(((p[0] - e.a[0]) * u + (p[1] - e.a[1]) * v) / (l * l), 0, 1); if (Math.hypot(p[0] - e.a[0] - u * k, p[1] - e.a[1] - v * k) < e.r.half + 1.5 && !(e.r === c.r && d < 16)) ok = false; }); if (G.gap(p[0], p[1]) < 13) cost += 6; } }
        if (!ok) continue; const p = F.point(foot + end * L * .4, side * (out + 2)); cost += G.homes(p[0], p[1], 45) * .4;
        all.push({ side, end, dir: side, kind: side * end < 0 ? 'off' : 'on', foot, top, L, slope, y0, out, street: c, score: cost - c.half * 1.5 + (c.r.cls || 0) * 2 });
      }
    }
    all.sort((a, b) => a.score - b.score); const take = [], apart = Math.min(1500, F.len / 4.2), clash = (a, b) => a.side === b.side && Math.abs(F.ahead(F.wrap(a.foot + a.end * a.L / 2), F.wrap(b.foot + b.end * b.L / 2))) < (a.L + b.L) / 2 + 20;
    // First those that keep a street already taken company: an interchange before a single ramp.
    for (const pass of [1, 0]) for (const r of all) { if (take.includes(r)) continue; const kin = take.some((q) => q.street === r.street); if (take.some((q) => clash(q, r)) || take.some((q) => q.side === r.side && q.end === r.end && Math.abs(F.ahead(q.foot, r.foot)) < (kin && !pass ? apart * .5 : apart))) continue; if (pass && !kin && !all.some((q) => q !== r && q.street === r.street && !clash(q, r) && !take.some((t) => clash(t, q)))) continue; take.push(r); }
    // A short ring with few streets under it: a few more, not so far apart (3.5).
    for (const near of [.6, .4]) for (const r of all) { if (take.length >= 6) break; if (!take.includes(r) && !take.some((q) => clash(q, r)) && !take.some((q) => q.side === r.side && q.end === r.end && Math.abs(F.ahead(q.foot, r.foot)) < apart * near)) take.push(r); }
    take.forEach((r, id) => {
      r.id = id; r.toe = [-RAMP, 0, RAMP].map((w) => { let d = 0; while (d > -9 && gapTo(F, G, r.street.r, r.foot + r.end * d, r.side * (r.out + w)) > -.35) d -= .4; return [r.out + w, d]; }); const yTop = F.y(F.wrap(r.foot + r.end * r.slope));
      /** d: how far from its foot (m). */
      r.d = (s) => r.end * F.ahead(r.foot, s); r.w = (d) => (d < r.slope ? r.out : r.out - (r.out - (RAIL - RAMP)) * smooth((d - r.slope) / (r.L - r.slope - 8)));
      r.y = (d) => { if (d <= 0) return r.y0; const free = r.y0 + (yTop - r.y0) * ramp(d / r.slope); return r.w(d) - RAMP < HALF ? F.y(F.wrap(r.foot + r.end * d)) : d < r.slope ? free : F.y(F.wrap(r.foot + r.end * d)); };
      r.split = 0; while (r.split < r.L && r.w(r.split) - RAMP > HALF - .1) r.split += 2; // from here on up it is one with the road
    }); F.ramps = take;
  }
  /** How far the point w out at s is from the edge of a street (below 0: on it). */
  const gapTo = (F, G, r, s, w) => { const p = F.point(s, w); let d = 60; G.streets(p[0], p[1], 40, (e) => { if (e.r !== r) return; const u = e.b[0] - e.a[0], v = e.b[1] - e.a[1], l = Math.hypot(u, v) || 1, k = clamp(((p[0] - e.a[0]) * u + (p[1] - e.a[1]) * v) / (l * l), 0, 1); d = Math.min(d, Math.hypot(p[0] - e.a[0] - u * k, p[1] - e.a[1] - v * k) - r.half); }); return d; };
  /** A ramp's foot, moved on or back until its nearer corner is by the edge of the street, wherever that runs just there. */
  const toStreet = (F, G, c, foot, side, end, out) => { const near = (s) => Math.min(...[-RAMP, 0, RAMP].map((w) => gapTo(F, G, c.r, s, side * (out + w)))); for (let k = 0; k < 40; k++) { const d = near(foot); if (d > 1.1) foot = F.wrap(foot - end * Math.min(1, d - .8)); else if (d < .5) foot = F.wrap(foot + end * .5); else break; } return foot; };
  /** Even between two rounded ends: 0 → 1. */
  const ramp = (t) => { t = clamp(t, 0, 1); const e = .16, k = 1 / (1 - e); return t < e ? k * t * t / (2 * e) : t > 1 - e ? 1 - k * (1 - t) * (1 - t) / (2 * e) : k * (t - e / 2); };

  /* ------------------------------------------------------------------------------------------ what it is to what is on it */
  const RAILTOP = .76, PANEL = 4, HOLDS = 156e3; // a length of rail between two posts (m); what it holds (J, square to it): a 2270 kg pickup at 100 km/h and 25°, the crash test it is built to
  function solid(F) {
    const broken = new Set(), PIER = 30, S = { y: 0, w: 0, s: 0, part: '', dx: 0, dz: 0, up: 0 }; F.broken = broken; F.piers = []; F.breaks = (mass) => Math.sqrt(2 * HOLDS / Math.max(60, mass || 1500));
    const N = Math.floor(F.len / PIER), gap = F.len / N, bySt = new Map(); for (let k = 0; k < N; k++) { const s = k * gap; let at = null; for (const e of [0, 6, -6, 11, -11, 15]) { const q = F.wrap(s + e); if (!F.up(q) || F.shut[Math.round(q / F.step) % F.n]) continue; if (!F.streets.some((c) => Math.abs(F.ahead(c.s, q)) < c.half + 2.4 + 11 * Math.min(1.5, Math.abs(c.lean)))) { at = q; break; } } if (at == null) continue; for (const w of [-10.5, 10.5]) { const p = F.point(at, w), P = { s: at, w, x: p[0], z: p[1], r: .95 }; F.piers.push(P); const j = Math.floor(at / 40); if (!bySt.has(j)) bySt.set(j, []); bySt.get(j).push(P); } }
    const on = (r, s) => { const d = r.d(s); return d >= -3 && d <= r.L ? d : -9; };
    /** On the way in and out of a ramp there is no rail along the road: does it have one there, on that side? */
    F.railed = (s, side) => !F.ramps.some((r) => { if (r.side !== side) return false; const d = on(r, s); return d > -9 && d >= r.split - 1 && d <= r.L; });
    F.deck = (x, z, from, o = S) => {
      const q = F.near(x, z); if (!q) return null; const a = Math.abs(q.w), side = q.w < 0 ? -1 : 1; if (a <= HALF) { const y = F.y(q.s); if (y > from + .9) return null; o.y = y; o.part = 'road'; o.ramp = null; }
      else { let R = null, y = 0; for (const r of F.ramps) if (r.side === side) { const d = on(r, q.s); if (d > -9 && Math.abs(a - r.w(d)) <= RAMP) { y = r.y(d); if (y <= from + .9) { R = r; break; } } } if (!R) return null; o.y = y; o.part = 'ramp'; o.ramp = R; }
      o.s = q.s; o.w = q.w; o.dx = q.dx; o.dz = q.dz; return o;
    };
    /** How high the lowest thing over one's head there is: Infinity under the sky. */
    F.over = (x, z, from) => { const q = F.near(x, z); if (!q || Math.abs(q.w) > HALF) return Infinity; const y = F.y(q.s) - THICK; return y > from + .5 ? y : Infinity; };
    F.rail = (x, z, r, from, over = false) => {
      const q = F.near(x, z); if (!q) return null; const a = Math.abs(q.w), side = q.w < 0 ? -1 : 1, rx = -q.dz * side, rz = q.dx * side, y = F.y(q.s), hit = (e, depth, kind, id, s, sense = 1) => ({ nx: rx * e, nz: rz * e, depth, kind, id, s, sense, y: from, dx: q.dx, dz: q.dz }); let best = null; const see = (h) => { if (!best || h.depth > best.depth) best = h; };
      if (Math.abs(y - from) < 1.7) { if (a < .34 + r && !(over && from - y > 1)) see(hit(1, .34 + r - a, 'median')); const e = a - RAIL, id = 'm' + side + ':' + Math.floor(q.s / PANEL) % Math.ceil(F.len / PANEL); if (Math.abs(e) < r + .12 && !broken.has(id) && !(over && from - y > RAILTOP) && F.railed(q.s, side)) see(hit(e < 0 ? -1 : 1, r + .12 - Math.abs(e), 'guardrail', id, q.s)); }
      for (const k of F.ramps) if (k.side === side) { const d = on(k, q.s); if (d === -9) continue; const w = k.w(d), h = k.y(d); if (Math.abs(h - from) < 1.7 && d > 4) { for (const e of d < k.split ? [-1, 1] : [1]) { if (d > k.L - 6) continue; const u = a - (w + e * (RAMP - .2)), id = 'r' + k.id + (e > 0 ? 'o' : 'i') + ':' + Math.floor(d / PANEL); if (Math.abs(u) < r + .12 && !broken.has(id) && !(over && from - h > RAILTOP)) see(hit(u < 0 ? -1 : 1, r + .12 - Math.abs(u), 'guardrail', id, d, k.end)); } }
        else if (h > from + .9 && h - 7.4 < from && Math.abs(a - w) < RAMP + r && d < k.split) see(hit(a < w ? -1 : 1, RAMP + r - Math.abs(a - w), 'pier')); }
      if (y - from > .9) {
        if (F.shut[Math.round(q.s / F.step) % F.n] && a < HALF + r) { let fore = 1, back = 1; const i = Math.round(q.s / F.step); while (fore < 9 && F.shut[(i + fore) % F.n]) fore++; while (back < 9 && F.shut[(i - back + F.n) % F.n]) back++; const out = HALF + r - a, along = Math.min(fore, back) * F.step - F.step / 2 + r; if (F.up(q.s) && along < out) { const e = fore < back ? 1 : -1; see({ nx: q.dx * e, nz: q.dz * e, depth: along, kind: 'pier' }); } else see(hit(1, out, 'pier')); }
        for (const j of [Math.floor(q.s / 40), Math.floor(q.s / 40) - 1, Math.floor(q.s / 40) + 1]) for (const p of bySt.get(j) || []) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + r) see({ nx: (x - p.x) / (d || 1), nz: (z - p.z) / (d || 1), depth: p.r + r - d, kind: 'pier' }); }
      }
      return best;
    };
    /** The rail gives way where it was hit: a panel to either side, and as many on as one scrapes along (fore: panels, below 0 the other way). */
    F.burst = (hit, fore = 1) => { const [k, i] = hit.id.split(':'), out = [], r = k[0] === 'r' ? F.ramps[+k.slice(1, -1)] : null, max = Math.ceil(F.len / PANEL), a = Math.min(-1, clamp(fore, -12, 12)), b = Math.max(1, clamp(fore, -12, 12)); for (let e = a; e <= b; e++) { const j = r ? +i + e : (((+i + e) % max) + max) % max, id = k + ':' + j; if (!broken.has(id)) { broken.add(id); out.push(id); } } const s = r ? F.wrap(r.foot + r.end * hit.s) : hit.s; for (const q of F.sights || []) if (q.rails && Math.abs(F.ahead(q.s, s)) < q.long / 2 + 52) q.changed = true; return out; };
  }

  /* --------------------------------------------------------------------------------------------------------- what drives on it */
  /** o: { random, model(u) → which car (cityactivity.js), length(model), busy(hour) → 0–1 }. tick(dt, me, hour, wrecks): me { x, z, y, v, on }, wrecks [{ x, z, y }]. list: what cityactivity.js seats. */
  function traffic(F, o = {}) {
    const rnd = o.random || Math.random, SEE = 460, list = [], laneW = (k) => FIRST + LANE * (k + .5), T = { list, tick, clear() { list.length = 0; } };
    function put(c) { const d = c.dir; if (c.ramp) { const r = c.ramp, y = r.y(c.d), p = F.point(r.foot + r.end * c.d, d * r.w(c.d)), q = c.kind === 'off' ? -r.end : r.end; c.x = p[0]; c.z = p[1]; c.y = y; c.h = Math.atan2(p[3] * q, p[2] * q); c.tip = clamp((r.y(c.d + (c.kind === 'off' ? -3 : 3)) - r.y(c.d - (c.kind === 'off' ? -3 : 3))) / 6, -.2, .2); c.s = F.wrap(r.foot + r.end * c.d); c.w = d * r.w(c.d); } else { const p = F.point(c.s, c.w); c.x = p[0]; c.z = p[1]; c.y = F.y(c.s); c.h = Math.atan2(p[3] * d, p[2] * d) + clamp(c.side || 0, -.12, .12); c.tip = (F.y(F.wrap(c.s + 3 * d)) - F.y(F.wrap(c.s - 3 * d))) / 6; } }
    function add(dir, s, lane) { const model = o.model ? o.model(rnd()) : 0, v = 23 + (LANES - 1 - lane) * 2.6 + rnd() * 3, c = { deck: true, dir, lane, s: F.wrap(s), w: dir * laneW(lane), v, want: v, model, variant: Math.floor(rnd() * 8), len: o.length ? o.length(model) : 4.7, spin: 0, wait: 0 }; put(c); list.push(c); return c; }
    const clear = (dir, lane, s, fore, back, but) => { for (const q of list) if (q !== but && !q.ramp && q.dir === dir && Math.abs(Math.abs(q.w) - laneW(lane)) < 2.4) { const d = F.ahead(s, q.s) * dir; if (d < fore && d > -back) return false; } return true; };
    let fill = true, last = null; const merging = (c) => c.ramp && c.kind === 'on' && c.d > c.ramp.split - 25;
    function tick(dt, me, hour = 12, wrecks = []) {
      const here = F.near(me.x, me.z) ? { ...F.near(me.x, me.z) } : null; let s0 = here ? here.s : null; if (s0 == null) { let b = 1e9; for (let i = 0; i < F.n; i += 6) { const d = Math.hypot(F.line[i][0] - me.x, F.line[i][1] - me.z); if (d < b) { b = d; s0 = i * F.step; } } if (b > 620) { list.length = 0; fill = true; return; } }
      if (last != null && Math.abs(F.ahead(last, s0)) > 300) { list.length = 0; fill = true; } last = s0; // set down elsewhere
      const busy = clamp(o.busy ? o.busy(hour) : .6, .08, 1), want = Math.round(SEE * 2 / 1000 * LANES * 2 * (3 + 10 * busy)); 
      for (let i = list.length; i--;) { const c = list[i]; if (Math.abs(F.ahead(s0, c.s)) > SEE + 30 || c.gone) list.splice(i, 1); }
      if (fill) { for (let k = 0; k < want * 2 && list.length < want; k++) { const dir = rnd() < .5 ? 1 : -1, lane = Math.floor(rnd() * LANES), s = s0 + (rnd() * 2 - 1) * SEE; if (Math.abs(F.ahead(s, s0)) > 45 && clear(dir, lane, F.wrap(s), 24, 24)) add(dir, s, lane); } fill = false; }
      else for (let k = 0; k < 3 && list.length < want; k++) { const dir = rnd() < .5 ? 1 : -1, lane = Math.floor(rnd() * LANES), r = rnd() < .22 && F.ramps.filter((q) => q.kind === 'on' && Math.abs(F.ahead(q.foot, s0)) < SEE && Math.hypot(...F.point(q.foot, q.side * q.out).slice(0, 2).map((v, i) => v - (i ? me.z : me.x))) > 85)[0];
        if (r) { if (!list.some((c) => c.ramp === r && c.d < 16)) { const c = add(r.dir, r.foot, LANES - 1); c.ramp = r; c.kind = 'on'; c.d = 1; c.v = 7; put(c); } }
        else { const s = s0 + (rnd() < .5 ? 1 : -1) * SEE; if (clear(dir, lane, F.wrap(s), 26, 26)) add(dir, s, lane); } } // from both ends of what is seen, whichever way it goes
      const mine = me.on && here ? { s: here.s, w: here.w, v: me.v } : null, bodies = wrecks.map((q) => { const p = F.near(q.x, q.z); return p && Math.abs(F.y(p.s) - q.y) < 3 ? { s: p.s, w: p.w, v: 0 } : null; }).filter(Boolean); if (mine) bodies.push(mine);
      for (const c of list) {
        const d = c.dir; let room = 1e9, vf = c.want, seen = null; const look = (gap, v, who) => { if (gap > 0 && gap < room) { room = gap; vf = v; seen = who; } };
        for (const q of list) if (q !== c && q.dir === d && Math.abs(q.w - c.w) < (merging(q) || merging(c) ? 3.7 : 2.2)) look(F.ahead(c.s, q.s) * d - (q.len + c.len) / 2, q.v, q); for (const q of bodies) if (q.w * d > -1 && Math.abs(q.w - c.w) < 2.5) look(F.ahead(c.s, q.s) * d - 2.4 - c.len / 2, q.v * (q === mine ? 1 : 0), q);
        let goal = c.want; if (c.kind === 'off' && c.ramp) goal = Math.min(goal, 7 + c.d * .11); else if (c.ramp) goal = Math.min(goal, 9 + c.d * .12);
        // The intelligent driver: what the way ahead allows, and the gap a second and a third long.
        const dv = c.v - vf, need2 = 3 + Math.max(0, c.v * 1.3 + c.v * dv / (2 * Math.sqrt(2.2 * 3))), a = 2.2 * (1 - (c.v / goal) ** 4 - (room < 1e8 ? (need2 / Math.max(.5, room)) ** 2 : 0)); c.v = Math.max(0, c.v + clamp(a, -9, 2.2) * dt); c.spin += c.v * dt / .34; c.brake = a < -1.5; c.wait -= dt;
        if (c.ramp) {
          const r = c.ramp; c.d += (c.kind === 'off' ? -1 : 1) * c.v * dt; if (c.kind === 'on' && c.d > r.L - 4) { c.ramp = null; c.s = F.wrap(r.foot + r.end * c.d); c.w = d * r.w(c.d); c.lane = LANES - 1; c.wait = 3; } else if (c.kind === 'off' && c.d < 3) { c.d = 3; c.v = 0; c.stood = (c.stood || 0) + dt; const p = F.point(r.foot, r.side * r.out); if (c.stood > 14 || Math.hypot(p[0] - me.x, p[1] - me.z) > 80) c.gone = true; } put(c); continue;
        }
        c.s = F.wrap(c.s + c.v * dt * d);
        if (c.wait < 0) { c.wait = .8 + rnd(); let to = c.lane; const held = room < 40 && c.v < c.want * .85; if (c.lane === LANES - 1 && c.off == null) c.off = rnd() < .4; if (held) { for (const k of [c.lane - 1, c.lane + 1]) if (k >= 0 && k < LANES && clear(d, k, c.s, 22, 16, c) && !bodies.some((q) => Math.abs(Math.abs(q.w) - laneW(k)) < 2.4 && q.w * d > 0 && Math.abs(F.ahead(c.s, q.s)) < 30)) { to = k; break; } } else if (rnd() < .05 && c.lane < LANES - 1 && clear(d, c.lane + 1, c.s, 26, 26, c)) to = c.lane + 1; c.lane = to; }
        const goalW = d * laneW(c.lane), e = goalW - c.w, m = clamp(e, -1.5 * dt, 1.5 * dt); c.w += m; c.side = Math.abs(e) > .05 ? Math.sign(e) * d * 1.5 / Math.max(8, c.v) : 0;
        if (c.off && c.lane === LANES - 1 && Math.abs(e) < .3) for (const r of F.ramps) if (r.kind === 'off' && r.dir === d) { const q = r.d(c.s); if (q > r.L - 14 && q < r.L - 2) { c.ramp = r; c.kind = 'off'; c.d = q; } }
        if (c.ramp && Math.abs(Math.abs(c.w) - c.ramp.w(c.d)) > .1) { c.ease = Math.abs(c.w) - c.ramp.w(c.d); } put(c);
      }
    }
    return T;
  }

  /* ----------------------------------------------------------------------------------------------------------- laid over a city */
  /** How far a site's banks reach beyond its fence (cityworks.js pad): on sloping ground a long way, and the road keeps off them too (4.7). */
  const bank = (q) => (Number.isFinite(q.y) && Number.isFinite(q.low) ? Math.min(60, (q.y - q.low + 1.2) * 1.6 + 2) : 0);
  function lay(g, o = {}) {
    if (!g.city || !g.centres || !g.centres.length || !g.buildings.length) return null; const C = g.centres[0], works = g.city.works, keep = [...(o.keep || []), ...(works ? works.sites.map((q) => ({ x: q.x, z: q.z, r: Math.hypot((q.w || 60) + 2 * bank(q), (q.d || 60) + 2 * bank(q)) / 2 + 6 })) : []), ...(works ? works.towers.flatMap((t) => t.row.map((q) => ({ x: q.x, z: q.z, r: 7 }))) : [])], G = land(g, keep), far = g.buildings.filter((b) => !b.farm).map((b) => Math.hypot(b.x - C.x, b.z - C.z)).sort((a, b) => a - b), near = far[Math.floor(far.length * .8)] * .8;
    let F = null; for (const [k, own] of [[1], [.78], [1.25], [.6], [1.5], [1.8], [.9], [1.12], [1.38], [.69], [1, 1], [.78, 1], [1.25, 1], [1.5, 1]]) { const line = round(g, G, own ? C : inland(g, G, C, Math.max(620, near * k)), near * k); /* (4.7.3) round a middle inland of the town's; round the town's own only where nothing else will do */ if (line.length < 300) continue; const f = shape(line); if (!keep.some((q) => { const p = f.near(q.x, q.z); return p && Math.abs(p.w) < HALF + q.r * .8; }) && !bent(line)) { F = f; break; } } if (!F) return null;
    level(F, g, G); ramps(F, g, G); solid(F); clearAway(F, g, G, o); const P = []; // where it lies on the ground, the ground is made for it (roadgrade.js)
    for (let i = 0; i < F.n; i++) if (!F.air[i] && F.air[(i + F.n - 1) % F.n]) { const L = []; for (let j = i; j < i + F.n && !F.air[j % F.n]; j++) L.push([F.line[j % F.n][0], F.line[j % F.n][1], F.Y[j % F.n] - .3]); if (L.length > 2) P.push({ line: L, half: HALF + .6, reach: 34 }); } if (F.air.every((v) => !v)) P.push({ line: F.line.concat([F.line[0]]).map((p, i) => [p[0], p[1], F.Y[i % F.n] - .3]), half: HALF + .6, reach: 34 }); F.platforms = P;
    g.freeway = F; const K = need('OzoneFreewayKit', './freewaykit.js'); F.sights = K ? K.sights(F, g) : []; F.traffic = (q) => traffic(F, q); return F;
  }
  /** Does it turn more sharply anywhere than one can drive at speed? */
  const bent = (L) => L.some((p, i) => { const n = L.length, a = L[(i + n - 6) % n], b = L[(i + 6) % n], v = Math.atan2(p[0] - a[0], p[1] - a[1]), w = Math.atan2(b[0] - p[0], b[1] - p[1]); return Math.abs(Math.atan2(Math.sin(w - v), Math.cos(w - v))) > 36 / 125; });
  /** What stood where it runs is taken down: houses, and by them what hung on them; lamps, poles and the like that would come up through its deck. */
  function clearAway(F, g, G, o = {}) {
    const strip = (x, z, m) => { const q = F.near(x, z); if (!q) return false; const a = Math.abs(q.w); if (a < HALF + m) return true; return F.ramps.some((r) => { const d = r.d(q.s); return r.side === (q.w < 0 ? -1 : 1) && d > -2 && d < r.L && Math.abs(a - r.w(d)) < RAMP + m; }); }; F.strip = strip;
    /** Does it lie on the ground there, or so low over it that nothing has the room to grow? */
    F.low = (x, z, y) => { const q = F.near(x, z); if (!q) return false; const a = Math.abs(q.w); if (a < HALF + .8) return F.y(q.s) - y < 2.4; for (const r of F.ramps) if (r.side === (q.w < 0 ? -1 : 1)) { const d = r.d(q.s); if (d > -2 && d < r.split && Math.abs(a - r.w(d)) < RAMP + .4) return true; } return false; };
    const gone = g.buildings.filter((b) => edges(b).some((e) => strip(e[0], e[1], 2.2))); const parcels = new Set(gone.map((b) => b.parcel).filter((v) => v != null)), out = new Set(gone); if (parcels.size) for (const b of g.buildings) if ((b.part || b.more) && parcels.has(b.parcel)) out.add(b); F.gone = [...out]; g.buildings = g.buildings.filter((b) => !out.has(b));
    const P = g.city.works, A = g.city.activity, lost = (x, z) => F.gone.some((b) => Math.abs(b.x - x) < 40 && Math.abs(b.z - z) < 40 && Math.hypot(b.x - x, b.z - z) < Math.max(b.w || 8, b.depth || 8) * .72 + 1);
    if (P) {
      const tall = /tree|sign|signal|billboard|light|shelter|sculpture|column|pylon|giant|roof|blade|mural/, take = (q) => { const p = F.near(q.x, q.z), under = p && Math.abs(p.w) < HALF && F.up(p.s) && !F.shut[Math.round(p.s / F.step) % F.n]; return strip(q.x, q.z, .8) && !(under && !tall.test(q.kind)) || lost(q.x, q.z); };
      for (const L of [P.props, P.base && P.base.props]) if (L) for (let i = L.length; i--;) if (take(L[i])) { if (L[i].block) L[i].block.off = true; L.splice(i, 1); }
      // A line of poles is cut where the road goes through it: no wire hangs over the deck.
      const cut = (row) => { const L = [[]]; let was = null; for (const q of row) { if (strip(q.x, q.z, 4)) { if (q.block) q.block.off = true; L.push([]); was = null; continue; } if (was && F.near(q.x, q.z) && F.near(was.x, was.z)) { const a = F.near(was.x, was.z).w, b = F.near(q.x, q.z).w; if (a * b < 0) L.push([]); } L[L.length - 1].push(q); was = q; } return L.filter((v) => v.length > 1 || v.length === row.length); };
      const rows = P.poles.flatMap(cut); P.poles.splice(0, P.poles.length, ...rows); for (const [k, v] of P.byLine) P.byLine.set(k, v.flatMap(cut));
      // Tall boards beside it (cityart.js), to be read from the deck: on free ground, clear of houses, streets, ramps and lamps.
      const ART = need('OzoneCityArt', './cityart.js'); if (ART && P.stand && (g.city.settings.furniture ?? 60) > 0) {
        const wall = (x, z, r) => g.buildings.some((b) => { const u = x - b.x, v = z - b.z; if (Math.abs(u) > 90 || Math.abs(v) > 90) return false; const c = Math.cos(b.angle || 0), s = Math.sin(b.angle || 0); return Math.hypot(Math.max(0, Math.abs(u * c + v * s) - (b.w || 8) / 2), Math.max(0, Math.abs(v * c - u * s) - (b.depth || 8) / 2)) < r; });
        const road = (x, z) => { let d = 99; G.streets(x, z, 12, ({ a, b, r }) => { const X = b[0] - a[0], Z = b[1] - a[1], t = clamp(((x - a[0]) * X + (z - a[1]) * Z) / (X * X + Z * Z || 1), 0, 1); d = Math.min(d, Math.hypot(a[0] + X * t - x, a[1] + Z * t - z) - r.half); }); return d; }, keep = (o.keep || []).concat(P.sites.map((q) => ({ x: q.x, z: q.z, r: Math.hypot(q.w, q.d) / 2 + 3 })), P.poles.flat().map((q) => ({ x: q.x, z: q.z, r: 5 })), P.props.filter((q) => P.stand && q.block).map((q) => ({ x: q.x, z: q.z, r: 1.6 })));
        for (const q of ART.beside(F, { HALF, wall: (x, z, r) => wall(x, z, r) || keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + .6), road, dry: (x, z) => !G.wet(x, z), y: G.y, seed: g.roads.length })) { const b = P.stand(q); for (const L of [P, P.base]) if (L) { L.props.push(q); if (b) L.blocks.push(b); } }
      }
      P.reindex();
      P.camps = (P.camps || []).filter((q) => !strip(q.x, q.z, q.r)); for (const L of [P.residents, P.fx]) if (L) for (let i = L.length; i--;) if (Number.isFinite(L[i].x) && L[i].at == null && strip(L[i].x, L[i].z, 2)) L.splice(i, 1);
    }
    if (A) { const keepOnly = (L, k, f) => { const v = []; for (let i = 0; i < (L || []).length; i += k) if (f(L[i], L[i + 1])) for (let j = 0; j < k; j++) v.push(L[i + j]); return L && new L.constructor(v); }; if (A.lamps) A.lamps = keepOnly(A.lamps, 3, (x, z) => !strip(x, z, 1.6)); const lots = (A.lots || []).filter((l) => strip(l.x, l.z, l.side * .7)); if (A.lots) A.lots = A.lots.filter((l) => !lots.includes(l)); if (A.parked) A.parked = keepOnly(A.parked, 4, (x, z) => !lots.some((l) => Math.abs(l.x - x) < l.side / 2 + 1 && Math.abs(l.z - z) < l.side / 2 + 1) && !F.ramps.some((r) => { const p = F.point(r.foot, r.side * r.out); return Math.hypot(p[0] - x, p[1] - z) < 9; })); }
  }
  return { lay, shape, level, ramps, solid, traffic, PANEL, HOLDS, plain, edges, land, round, even, HALF, LANES, LANE, FIRST, LAST, RAIL, STEP, CLEAR, THICK, GRADE, BANKED, RAMP, RAMPL, RAMPG };
});
