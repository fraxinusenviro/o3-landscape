/* OZONE — WHERE WATER RUNS AND STANDS IN A CITY (cityhydro.js, 4.7): its streams, its ponds and its lakes, worked out from the ground a city
 * already stands on. A city of city.js has the sea, and a river if its setting has one; nothing else was wet. This reads the finished city
 * (its heights, streets and buildings) and adds the water the land would hold, without moving a street or a wall.
 *
 * THE GROUND IS FILLED (Priority-Flood, Barnes et al. 2014) from the sea inward. Where the filled surface stands above the ground there is a
 *   hollow; a hollow with no street or building in it is a LAKE, level at the height it spills at. A hollow in town has a street drain in it,
 *   as real ones have, and holds nothing.
 * PONDS are dug where there is room: in the parks, and out of town on a drainage line or in flat ground. A pond is a basin cut below one
 *   level datum, the lowest point of its rim, so that it fills to its rim and no further: a shelf under a hand of water round the edge
 *   (the littoral margin, where reeds stand), then deeper to the middle. On a slope the upper bank is cut back at 1 in 2.5. It is filled by
 *   the same flood as any hollow, so it is level and spills where its rim is lowest.
 * WATER RUNS down the filled surface by the steepest way (D8), through a lake to its outlet, and every cell passes on the ground that
 *   drains to it. A STREAM begins where enough ground drains through one place (THRESHOLD), or at a lake's outlet, and from there it does
 *   not stop before a lake or the sea. It is as wide as the island's streams are for what drains to them, so it widens down its course and
 *   at every joining.
 * A REACH is a stream between two joinings, a lake or the sea, as a line of points 2.5 m apart: smoothed; where the fall is slight and there
 *   is room it MEANDERS (a wave some twelve widths long, the wider the flatter the ground); where a building or a paved district is over it,
 *   it is in a pipe (open 0) and comes out again beyond. Streets are not looked at here: the ground lets a stream under any street it meets
 *   in a culvert (islandtravel.js openAt), wherever the street lies by then.
 * THE WATER'S LEVEL along a reach (profile) is taken from the ground as it is drawn, banks and all, and never rises downstream: a hump in
 *   the way is cut through, not climbed. Along it pools and riffles alternate every six widths or so: a pool is level and up to a forearm
 *   deep, held by the crest of the riffle below it; a riffle is a hand deep, takes all the fall, and breaks white. A steep reach is all
 *   riffle. A reach ends at the level of the water it runs into.
 *
 *   OzoneCityHydro.lay(g, { seed, keep: [{ x, z, r }], ponds: true }) → g.hydro = { reaches, lakes, ponds, threshold, calm, stats }
 *       also: g.H lowered in the ponds' basins, g.lake / g.lakeArea (the level, on the water and one cell round it), g.flow (m² draining
 *       through), g.next, g.streams (the cells of open channel), g.biome (marsh at the margins, wet meadow and thicket by a stream)
 *       a reach: { x, z, half, area, open, s (m along), lev, fill, riffle, speed (after profile), from, to: { sea | lake: id | reach: id }, order }
 *       a lake:  { id, level, cells, area (m²), x, z, depth (deepest, m), pond (dug) | natural, outlet: { x, z, area } | null }
 *   OzoneCityHydro.profile(hy, height(x, z), gap?(x, z))   the levels (cut down towards a street where gap gives the metres to one), from the ground as drawn; lay() does it once from the grid, the explorer again
 *   OzoneCityHydro.flood(S, n, outlet) → { filled, parent, order }       route(filled, parent, order, n, cell, outlet) → { next, area }
 *   OzoneCityHydro.culverts(hy, gap(x, z)) → where a stream goes under a street, both ends      headwall(M, hy, q)   one of them, as a shape (cityworks.js maker)
 *   OzoneCityHydro.calm(hy, x, z) → 0..1      how much of the country's roughness the ground keeps here (none at a lake's edge)
 * Numbers are of the seed and the place: nothing is drawn from a shared stream, so a city stays the city it was. No DOM; test/hydro.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneCityHydro = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
  const hash = (a, b, c) => { let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791); h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const THRESHOLD = 60000, OUTLET = 5000, STEP = 2.5, WET = .12; // m² draining to where a stream begins; the same below a lake; a reach's points; the least water that is a lake, m
  /** How far under a street's level the water of a stream half as wide as `half` lies where it goes under: its pipe (headwall) and .3 m over it. */
  const ENTRENCH = (half) => 2 * clamp(.3 + .42 * half, .42, .85) + .2, APPROACH = 30;
  const halfOf = (area) => .55 + 1.1 * Math.sqrt(area / 1e6); // as island.js: half a stream's bed, m
  const NB = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

  /** Priority-Flood from the outlets inward: filled (no cell lower than the way out of it), parent (whom it was reached from), order (as reached). */
  function flood(S, n, outlet) {
    const N = n * n, F = new Float32Array(N), par = new Int32Array(N).fill(-1), ord = new Int32Array(N), st = new Uint8Array(N), heap = new Int32Array(N); let hn = 0, oi = 0;
    const less = (a, b) => F[a] < F[b] || F[a] === F[b] && a < b;
    const push = (k) => { let i = hn++; while (i) { const p = (i - 1) >> 1; if (!less(k, heap[p])) break; heap[i] = heap[p]; i = p; } heap[i] = k; };
    const pop = () => { const top = heap[0], k = heap[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], k)) break; heap[i] = heap[c]; i = c; } heap[i] = k; return top; };
    // An outlet with only outlets round it (the open sea) has nothing to pass on: it is not queued.
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) if (outlet[k] || !i || !j || i === n - 1 || j === n - 1) { F[k] = S[k]; st[k] = 1; let shore = !outlet[k]; for (let l = 0; l < 8 && !shore; l++) { const a = i + NB[l][0], b = j + NB[l][1]; if (a >= 0 && b >= 0 && a < n && b < n && !outlet[b * n + a]) shore = true; } if (shore) push(k); else ord[oi++] = k; }
    while (hn) { const k = pop(), i = k % n, j = (k - i) / n; ord[oi++] = k; for (let l = 0; l < 8; l++) { const a = i + NB[l][0], b = j + NB[l][1]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const r = b * n + a; if (st[r]) continue; st[r] = 1; F[r] = Math.max(S[r], F[k]); par[r] = k; push(r); } }
    return { filled: F, parent: par, order: ord };
  }
  /** Down the filled surface: next (the steepest neighbour lower than a cell; on the level, whom the flood reached it from), area (m² draining through). */
  function route(F, par, ord, n, cell, outlet) {
    const N = n * n, next = new Int32Array(N).fill(-1), area = new Float32Array(N), a0 = cell * cell;
    for (let k = 0; k < N; k++) { if (outlet[k]) continue; const i = k % n, j = (k - i) / n; let best = -1, drop = 0; for (let l = 0; l < 8; l++) { const a = i + NB[l][0], b = j + NB[l][1]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const r = b * n + a, d = (F[k] - F[r]) * (l < 4 ? 1 : .7071); if (d > drop) { drop = d; best = r; } } next[k] = best >= 0 ? best : par[k]; }
    for (let t = N - 1; t >= 0; t--) { const k = ord[t]; if (outlet[k]) continue; area[k] += a0; if (next[k] >= 0) area[next[k]] += area[k]; }
    return { next, area };
  }

  /** All of it, for a city g (city.js generate2, or any world with n, span, cell, H, sea, lake, roads, buildings). */
  function lay(g, o = {}) {
    const { n, span, cell, H, sea } = g, N = n * n, h2 = span / 2, seed = (o.seed | 0) || 1, city = g.city && g.city.zones ? g.city : null, a0 = cell * cell;
    const ci = (x) => clamp(Math.round((x + h2) / cell), 0, n - 1), key = (x, z) => ci(z) * n + ci(x), X = (k) => (k % n) * cell - h2, Z = (k) => Math.floor(k / n) * cell - h2;
    const hAt = (x, z) => { const i = clamp((x + h2) / cell, 0, n - 1.0001), j = clamp((z + h2) / cell, 0, n - 1.0001), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * n + a; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v; };
    const zoneAt = (x, z) => { if (!city) return 0; const G = city.G, i = clamp(Math.floor((x + h2) / city.gc), 0, G - 1), j = clamp(Math.floor((z + h2) / city.gc), 0, G - 1); return city.zones[j * G + i]; };
    const urbanAt = (x, z) => { if (!city || !city.mask) return 0; const G = city.G, i = clamp(Math.floor((x + h2) / city.gc), 0, G - 1), j = clamp(Math.floor((z + h2) / city.gc), 0, G - 1); return city.mask[j * G + i] / 255; };
    const old = g.lake || (g.lake = new Float32Array(N)), had = new Uint8Array(N); for (let k = 0; k < N; k++) if (old[k] > 0) had[k] = 1; // a river or a lake the city was made with: water already, and a stream ends in it
    /* What stands: the buildings exactly (for a reach), and on the grid how far the nearest street, wall or kept place is (for a pond). */
    const BIN = 32, bins = new Map(), bk = (i, j) => i * 100003 + j, rings = [];
    for (const b of g.buildings || []) { const r0 = b.rings && b.rings[0], ring = r0 && Array.isArray(r0[0]) && Array.isArray(r0[0][0]) ? r0[0] : r0; if (!ring || ring.length < 3) continue; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } const q = { ring, x0, z0, x1, z1 }; rings.push(q);
      for (let i = Math.floor((x0 - 12) / BIN); i <= Math.floor((x1 + 12) / BIN); i++) for (let j = Math.floor((z0 - 12) / BIN); j <= Math.floor((z1 + 12) / BIN); j++) { const k = bk(i, j); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(q); } }
    const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const keep = (o.keep || []).filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z));
    /** Metres from (x, z) to the nearest wall or kept place, up to 12: 0 inside one. */
    function wall(x, z) {
      let best = 12; for (const q of bins.get(bk(Math.floor(x / BIN), Math.floor(z / BIN))) || []) { if (x < q.x0 - best || x > q.x1 + best || z < q.z0 - best || z > q.z1 + best) continue; if (inRing(q.ring, x, z)) return 0; const R = q.ring; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const ax = R[j][0], az = R[j][1], dx = R[i][0] - ax, dz = R[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) best = d; } }
      for (const q of keep) { const d = Math.hypot(x - q.x, z - q.z) - (q.r || 2); if (d < best) best = Math.max(0, d); } return best;
    }
    const PAVED = { 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 }; // centre, market, port, industrial, civic: no open ground for a stream
    const D = new Float32Array(N).fill(1e6), roofed = new Uint8Array(N);
    for (const q of rings) for (let j = ci(q.z0 - cell); j <= ci(q.z1 + cell); j++) for (let i = ci(q.x0 - cell); i <= ci(q.x1 + cell); i++) { const x = i * cell - h2, z = j * cell - h2; if (inRing(q.ring, x, z)) { D[j * n + i] = 0; roofed[j * n + i] = 1; } else if (x > q.x0 - 2 && x < q.x1 + 2 && z > q.z0 - 2 && z < q.z1 + 2) D[j * n + i] = Math.min(D[j * n + i], 2); }
    for (const r of g.roads || []) for (let i = 1; i < r.line.length; i++) { const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * .5))); for (let t = 0; t <= m; t++) { const x = ax + (bx - ax) * t / m, z = az + (bz - az) * t / m, w = (r.half || 4) + 3; for (let j = ci(z - w); j <= ci(z + w); j++) for (let i2 = ci(x - w); i2 <= ci(x + w); i2++) if (Math.hypot(i2 * cell - h2 - x, j * cell - h2 - z) <= w) D[j * n + i2] = 0; } } // a street, its sidewalks and a little more
    for (const q of keep) { const r = (q.r || 2) + cell * .5; for (let j = ci(q.z - r); j <= ci(q.z + r); j++) for (let i = ci(q.x - r); i <= ci(q.x + r); i++) if (Math.hypot(i * cell - h2 - q.x, j * cell - h2 - q.z) <= r) D[j * n + i] = 0; }
    { const d1 = cell, d2 = cell * Math.SQRT2;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; let d = D[k]; if (i) d = Math.min(d, D[k - 1] + d1); if (j) { d = Math.min(d, D[k - n] + d1); if (i) d = Math.min(d, D[k - n - 1] + d2); if (i < n - 1) d = Math.min(d, D[k - n + 1] + d2); } D[k] = d; }
      for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; let d = D[k]; if (i < n - 1) d = Math.min(d, D[k + 1] + d1); if (j < n - 1) { d = Math.min(d, D[k + n] + d1); if (i < n - 1) d = Math.min(d, D[k + n + 1] + d2); if (i) d = Math.min(d, D[k + n - 1] + d2); } D[k] = d; } }
    /* The outlets: the sea, and water the city was made with. */
    const out = new Uint8Array(N), S = new Float32Array(N); for (let k = 0; k < N; k++) { out[k] = sea[k] || had[k] ? 1 : 0; S[k] = had[k] ? Math.max(H[k], old[k]) : H[k]; }

    /* ---------------------------------------------------------------------------------------------- ponds */
    const ponds = [], undo = [];
    /** A basin at (x, z) of radius R, cut below the lowest point of its rim. → the pond, or null where the ground will not hold one. */
    function dig(x, z, R, kind, id) {
      const ph = [hash(seed, id, 11) * TAU, hash(seed, id, 12) * TAU, hash(seed, id, 13) * TAU], out_ = (a) => R * (1 + .17 * Math.sin(2 * a + ph[0]) + .1 * Math.sin(3 * a + ph[1]) + .05 * Math.sin(5 * a + ph[2]));
      let lo = Infinity, hi = -Infinity; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, r = out_(a), h = hAt(x + Math.cos(a) * r, z + Math.sin(a) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (lo < 1.6 || hi - lo > (kind === 'park' ? 1.5 : 2.4)) return null; const datum = lo, deep = Math.min(2.6, .7 + R * .055), cut = [], reach = R * 1.3 + 8;
      for (let j = ci(z - reach); j <= ci(z + reach); j++) for (let i = ci(x - reach); i <= ci(x + reach); i++) {
        const k = j * n + i, px = i * cell - h2 - x, pz = j * cell - h2 - z, d = Math.hypot(px, pz), r = out_(Math.atan2(pz, px)), q = d / r; if (sea[k] || had[k]) return null;
        // The shelf: a hand of water at most over the outer third. Then down to the middle. Beyond the rim, the bank cut back.
        const to = q <= 1 ? datum - (q > .64 ? .5 * (1 - q) / .36 : .5 + (deep - .5) * sstep(0, 1, (.64 - q) / .64)) : datum + (d - r) * .4; if (to >= H[k]) continue; if (D[k] < 6) return null; cut.push(k, H[k], to);
      }
      for (let i = 0; i < cut.length; i += 3) { undo.push(id, cut[i], cut[i + 1]); H[cut[i]] = cut[i + 2]; S[cut[i]] = cut[i + 2]; }
      return { id, x, z, r: R, kind, datum };
    }
    if (o.ponds !== false) {
      const P0 = flood(S, n, out), A0 = route(P0.filled, P0.parent, P0.order, n, cell, out).area, C = [];
      const stride = 3; for (let j = 8; j < n - 8; j += stride) for (let i = 8; i < n - 8; i += stride) {
        const k = j * n + i; if (sea[k] || had[k] || H[k] < 2.4 || D[k] < 22) continue; const x = i * cell - h2, z = j * cell - h2, zone = zoneAt(x, z), rnd = hash(seed, i, j);
        if (zone === 7) C.push({ x, z, kind: 'park', room: D[k], score: Math.min(D[k], 60) * (.55 + .9 * rnd) });
        else if (!zone && urbanAt(x, z) < .1 && D[k] >= 34) { const slope = Math.hypot(H[k + 2] - H[k - 2], H[k + 2 * n] - H[k - 2 * n]) / (4 * cell); if (slope < .06) C.push({ x, z, kind: 'country', room: D[k], on: A0[k], score: (1 - slope / .06) * .8 + rnd + (A0[k] > 12000 && A0[k] < 5e5 ? 1.1 : 0) }); }
      }
      C.sort((a, b) => b.score - a.score || a.x - b.x || a.z - b.z);
      const most = { park: clamp(Math.round(C.filter((c) => c.kind === 'park').length * stride * stride * a0 / 26000), 2, 9), country: clamp(Math.round(C.filter((c) => c.kind === 'country').length * stride * stride * a0 / 90000), 1, 7) }, got = { park: 0, country: 0 };
      for (const c of C) {
        if (got[c.kind] >= most[c.kind]) continue; const apart = c.kind === 'park' ? 150 : 240; if (ponds.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < apart)) continue;
        const id = ponds.length + 1, big = c.kind === 'country' ? clamp(18 + Math.sqrt(c.on || 0) / 14, 18, 58) : 34, R = Math.min(c.room - 12, big) * (.72 + .28 * hash(seed, id, 7)); if (R < 8) continue;
        const p = dig(c.x, c.z, R, c.kind, id); if (p) { ponds.push(p); got[c.kind]++; }
      }
    }

    /* ---------------------------------------------------------------------------------------------- lakes */
    const lake = new Float32Array(N), lid = new Int32Array(N), lakes = []; let F1 = null;
    for (let pass = 0; pass < 4; pass++) {
      lake.fill(0); lid.fill(0); lakes.length = 0; F1 = flood(S, n, out).filled; const q = new Int32Array(N), bad = new Set();
      for (let k0 = 0; k0 < N; k0++) {
        if (lid[k0] || out[k0] || F1[k0] - S[k0] <= WET || F1[k0] < .4) continue; const id = lakes.length + 1, level = F1[k0]; let end = 1, built = false, sx = 0, sz = 0, deep = 0; q[0] = k0; lid[k0] = id;
        for (let t = 0; t < end; t++) { const k = q[t], i = k % n, j = (k - i) / n; sx += i; sz += j; deep = Math.max(deep, level - S[k]); if (D[k] < 2.5) built = true; for (let l = 0; l < 8; l++) { const a = i + NB[l][0], b = j + NB[l][1]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const r = b * n + a; if (!lid[r] && !out[r] && F1[r] - S[r] > WET && Math.abs(F1[r] - level) < .03) { lid[r] = id; q[end++] = r; } } }
        const x = sx / end * cell - h2, z = sz / end * cell - h2, pond = ponds.find((p) => Math.hypot(p.x - x, p.z - z) < p.r * 1.2) || null, L = { id, level: Math.round(level * 100) / 100, cells: end, area: end * a0, x, z, depth: deep, pond: !!pond, kind: pond ? pond.kind : 'natural', r: pond ? pond.r : Math.sqrt(end * a0 / Math.PI), outlet: null };
        // A hollow with a street or a house in it is drained. One of two cells is a puddle. A pond that floods more than it was dug for is filled in again.
        const keepIt = !built && end >= (pond ? 3 : 5) && !(pond && level > pond.datum + .45); lakes.push(L); L.ok = keepIt; if (!keepIt && pond) bad.add(pond.id);
        if (keepIt) for (let t = 0; t < end; t++) lake[q[t]] = L.level; else for (let t = 0; t < end; t++) lid[q[t]] = -id;
      }
      for (const p of ponds) if (!lakes.some((L) => L.ok && L.pond && Math.hypot(L.x - p.x, L.z - p.z) < p.r * 1.2)) bad.add(p.id); // a basin that holds no water is no pond
      if (!bad.size) break;
      for (let i = undo.length - 3; i >= 0; i -= 3) if (bad.has(undo[i])) { H[undo[i + 1]] = S[undo[i + 1]] = undo[i + 2]; } for (let i = ponds.length - 1; i >= 0; i--) if (bad.has(ponds[i].id)) ponds.splice(i, 1);
    }
    for (let i = lakes.length - 1; i >= 0; i--) if (!lakes[i].ok) lakes.splice(i, 1); const lakeOf = new Map(lakes.map((L) => [L.id, L]));

    /* ---------------------------------------------------------------------------------------------- where it runs */
    // The surface water runs on: the lakes at their levels, and a house is in the way (a stream goes round one where it can).
    const Rt = new Float32Array(N); for (let k = 0; k < N; k++) Rt[k] = lake[k] ? lake[k] : S[k] + (roofed[k] ? 2 : 0);
    const P2 = flood(Rt, n, out), { next, area } = route(P2.filled, P2.parent, P2.order, n, cell, out), F2 = P2.filled;
    const chan = new Uint8Array(N); let T = o.threshold || THRESHOLD;
    for (let k = 0; k < N; k++) if (!out[k] && !lake[k] && area[k] >= T) chan[k] = 1;
    for (let k = 0; k < N; k++) { if (!lake[k]) continue; const r = next[k]; if (r < 0 || lake[r]) continue; const L = lakeOf.get(lid[k]); if (!L.outlet || area[k] > L.outlet.area) L.outlet = { k, x: X(k), z: Z(k), area: area[k] }; }
    for (const L of lakes) { if (!L.outlet || L.outlet.area < OUTLET) continue; let k = next[L.outlet.k]; while (k >= 0 && !out[k] && !lake[k] && !chan[k]) { chan[k] = 2; k = next[k]; } }
    // A head of a few paces that only reaches a pond or a larger stream is not a stream: the ground there is wet, no more.
    { const dn = new Uint8Array(N); for (let k = 0; k < N; k++) if (chan[k] && next[k] >= 0 && chan[next[k]]) dn[next[k]]++;
      for (let k0 = 0; k0 < N; k0++) { if (!chan[k0] || dn[k0] || chan[k0] === 2) continue; let k = k0, len = 0; const run = [k0]; for (;;) { const r = next[k]; if (r < 0 || out[r] || lake[r] || !chan[r] || dn[r] > 1) { if (r >= 0 && out[r] && !had[r]) len = 99; break; } len += cell; run.push(r); k = r; if (len > 28) break; } if (len <= 28) for (const q of run) chan[q] = 0; } }
    const dons = new Uint8Array(N), fromLake = new Int32Array(N);
    for (let k = 0; k < N; k++) { const r = next[k]; if (r < 0 || !chan[r]) continue; if (chan[k]) dons[r]++; else if (lake[k] && lakeOf.get(lid[k]).outlet && lakeOf.get(lid[k]).outlet.k === k) { fromLake[r] = lid[k]; dons[r] += 2; } }
    const reaches = [], startOf = new Map();
    for (let k = 0; k < N; k++) if (chan[k] && dons[k] !== 1) startOf.set(k, -1);
    for (const k0 of startOf.keys()) {
      const cells = [k0]; let k = k0, to = null;
      for (;;) { const r = next[k]; if (r < 0) { to = { sea: true }; break; } if (out[r]) { cells.push(r); to = had[r] ? { water: true, level: old[r] } : { sea: true }; break; } if (lake[r]) { cells.push(r); to = { lake: lid[r] }; break; } if (startOf.has(r)) { cells.push(r); to = { cell: r }; break; } cells.push(r); k = r; }
      if (cells.length < 2) cells.push(k0 % n ? k0 - 1 : k0 + 1); // (4.15) one that rises at the very side of the map, where the land of a made coast goes on: off it, in a step
      const R = { id: reaches.length, cells, to, from: fromLake[k0] ? { lake: fromLake[k0] } : dons[k0] ? { join: true } : { head: true } }; if (fromLake[k0]) cells.unshift(lakeOf.get(fromLake[k0]).outlet.k); startOf.set(k0, R.id); reaches.push(R);
    }
    for (const R of reaches) if (R.to.cell !== undefined) R.to = { reach: startOf.get(R.to.cell) };

    /* ---------------------------------------------------------------------------------------------- the line of a reach */
    const free = (x, z, room) => { const k = key(x, z); return !sea[k] && !had[k] && !lake[k] && wall(x, z) >= room; };
    for (const R of reaches) {
      let P = R.cells.map((k) => [X(k), Z(k)]), A = R.cells.map((k) => (lake[k] || out[k] ? 0 : area[k])); if (!A[0]) A[0] = A[1] || 0; if (!A[A.length - 1]) A[A.length - 1] = A[A.length - 2] || 0;
      for (let pass = 0; pass < 2 && P.length > 2; pass++) { const Q = [P[0]], B = [A[0]]; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); B.push(A[i] * .75 + A[i + 1] * .25, A[i] * .25 + A[i + 1] * .75); } Q.push(P[P.length - 1]); B.push(A[A.length - 1]); P = Q; A = B; }
      // Points every STEP metres along it.
      const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = cum[cum.length - 1], m = Math.max(2, Math.round(len / STEP) + 1);
      const x = new Float32Array(m), z = new Float32Array(m), ar = new Float32Array(m), half = new Float32Array(m), open = new Float32Array(m), s = new Float32Array(m);
      for (let i = 0, q = 0; i < m; i++) { const d = len * i / (m - 1); while (q < P.length - 2 && cum[q + 1] < d) q++; const t = cum[q + 1] > cum[q] ? clamp((d - cum[q]) / (cum[q + 1] - cum[q]), 0, 1) : 0; x[i] = P[q][0] + (P[q + 1][0] - P[q][0]) * t; z[i] = P[q][1] + (P[q + 1][1] - P[q][1]) * t; ar[i] = A[q] + (A[q + 1] - A[q]) * t; s[i] = d; }
      for (let i = 1; i < m; i++) ar[i] = Math.max(ar[i], ar[i - 1]); for (let i = 0; i < m; i++) half[i] = halfOf(ar[i]);
      // Where it meanders: the flatter, the wider; not at its ends (a joining stays where it is), and not into a wall.
      const ds = len / (m - 1), win = Math.max(2, Math.round(18 / ds)), off = new Float32Array(m); let phase = hash(seed, R.cells[0], 3) * TAU; const phase0 = hash(seed, R.cells[0], 4) * TAU; R.sinuous = 0;
      for (let i = 1; i < m - 1; i++) {
        const a = Math.max(0, i - win), b = Math.min(m - 1, i + win), fall = Math.max(0, hAt(x[a], z[a]) - hAt(x[b], z[b])) / ((b - a) * ds), lam = clamp(24 * half[i], 18, 64) * (.85 + .3 * hash(seed, R.cells[0], 5)); phase += TAU * ds / lam;
        const ends = Math.min(1, s[i] / (lam * .8), (len - s[i]) / (lam * .8)), amp = Math.min(lam * .24, 13) * (1 - sstep(.006, .03, fall)) * ends * ends * (3 - 2 * ends); off[i] = amp * Math.sin(phase);
        // And no stream runs ruler-straight, however steep: it is turned a pace or two by what lies in its way.
        off[i] += Math.min(2.4, .8 + 1.3 * half[i]) * Math.min(1, s[i] / 14, (len - s[i]) / 14) * (Math.sin(TAU * s[i] / 27 + phase0) + .5 * Math.sin(TAU * s[i] / 11.5 + 2.3 * phase0));
      }
      const nx = new Float32Array(m), nz = new Float32Array(m); for (let i = 0; i < m; i++) { const a = Math.max(0, i - 2), b = Math.min(m - 1, i + 2), dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1; nx[i] = -dz / l; nz[i] = dx / l; }
      for (let i = 1; i < m - 1; i++) { let v = off[i]; const h0 = hAt(x[i], z[i]); for (let t = 0; t < 3 && v; t++) { const px = x[i] + nx[i] * v, pz = z[i] + nz[i] * v; if (free(px, pz, half[i] + 6) && D[key(px, pz)] >= 3 && Math.abs(hAt(px, pz) - h0) < .45) break; v = t < 2 ? v * .5 : 0; } off[i] = v; }
      for (let pass = 0; pass < 3; pass++) { let prev = off[0]; for (let i = 1; i < m - 1; i++) { const v = (prev + 2 * off[i] + off[i + 1]) / 4; prev = off[i]; off[i] = Math.abs(v) < Math.abs(off[i]) ? v : off[i]; } }
      for (let i = 1; i < m - 1; i++) { x[i] += nx[i] * off[i]; z[i] += nz[i] * off[i]; R.sinuous = Math.max(R.sinuous, Math.abs(off[i])); }
      s[0] = 0; for (let i = 1; i < m; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
      // Open, or in a pipe: under a house, in a paved district, at a kept place.
      for (let i = 0; i < m; i++) open[i] = PAVED[zoneAt(x[i], z[i])] ? 0 : sstep(half[i] + 1.6, half[i] + 5.5, wall(x[i], z[i]));
      for (let pass = 0; pass < 2; pass++) for (let i = 1; i < m - 1; i++) open[i] = Math.min(open[i], Math.max(open[i - 1], open[i + 1]) + .34); // no window of a pace or two
      { let a = -1; for (let i = 0; i <= m; i++) { const on = i < m && open[i] > 0; if (on && a < 0) a = i; if (!on && a >= 0) { if (s[i - 1] - s[a] < 9 && a > 0 && i < m) for (let q = a; q < i; q++) open[q] = 0; a = -1; } } }
      Object.assign(R, { x, z, area: ar, half, open, s, len: s[m - 1], lev: new Float32Array(m), fill: new Float32Array(m), riffle: new Float32Array(m), speed: new Float32Array(m), bank: new Float32Array(m) });
    }
    // Upstream first.
    { const ins = reaches.map(() => 0); for (const R of reaches) if (R.to.reach !== undefined) ins[R.to.reach]++; const Q = reaches.filter((R) => !ins[R.id]).map((R) => R.id), ord = []; while (Q.length) { const id = Q.shift(); ord.push(id); const t = reaches[id].to.reach; if (t !== undefined && !--ins[t]) Q.push(t); } ord.forEach((id, i) => { reaches[id].order = i; }); }

    /* ---------------------------------------------------------------------------------------------- what the world is told */
    // The lake's level on its water and one cell round it, so that its shore is drawn where the ground meets it between two cells.
    const lakeArea = g.lakeArea || (g.lakeArea = new Float32Array(N)), shore = new Uint8Array(N);
    for (let k = 0; k < N; k++) { if (!lake[k]) continue; const i = k % n, j = (k - i) / n; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= n || v >= n) continue; const r = v * n + u; if (lake[r] || out[r]) continue; if (Math.max(Math.abs(a), Math.abs(b)) === 1 && !old[r]) { old[r] = lake[k]; lakeArea[r] = lakeOf.get(lid[k]).area; } if (shore[r] < 2) shore[r] = Math.max(shore[r], Math.max(Math.abs(a), Math.abs(b)) === 1 ? 2 : 1); } }
    for (let k = 0; k < N; k++) if (lake[k]) { old[k] = lake[k]; lakeArea[k] = lakeOf.get(lid[k]).area; }
    // Calm ground at a lake: the country's roughness (island.js natural) would put its shore somewhere else.
    const calm = new Uint8Array(N).fill(255); { const d = new Float32Array(N).fill(1e6); for (let k = 0; k < N; k++) if (lake[k] || shore[k]) d[k] = 0; const d1 = cell, d2 = cell * Math.SQRT2;
      for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; d[k] = Math.min(d[k], d[k - 1] + d1, d[k - n] + d1, d[k - n - 1] + d2, d[k - n + 1] + d2); }
      for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; d[k] = Math.min(d[k], d[k + 1] + d1, d[k + n] + d1, d[k + n + 1] + d2, d[k + n - 1] + d2); calm[k] = Math.round(255 * sstep(4, 34, d[k])); } }
    g.flow = area; g.next = next; g.threshold = T; g.streams = [];
    const hy = { v: 1, n, span, cell, reaches, lakes, ponds, threshold: T, calm, stats: null };
    hy.lakeAt = (x, z) => { const k = key(x, z); return lid[k] > 0 ? lakeOf.get(lid[k]) : null; };
    profile(hy, hAt);
    // The cells of open channel (what is heard, islandflight.js), and the cover: reed and sedge at a lake's edge, wet meadow and alder by a stream out of town.
    const B = g.biome, names = o.names || null, code = (b) => (names ? Math.max(0, names.indexOf(b)) : 0), MARSH = code('marsh'), FLOOD = code('floodplain'), THICK = code('thicket'), FEN = code('fen');
    const wetAt = new Uint8Array(N);
    for (const R of reaches) for (let i = 0; i < R.x.length; i++) { if (R.open[i] < .5) continue; const k = key(R.x[i], R.z[i]); if (out[k] || lake[k]) continue; if (!wetAt[k]) { wetAt[k] = 1; if (next[k] >= 0) g.streams.push(k); }
      if (B && names && !zoneAt(R.x[i], R.z[i]) && urbanAt(R.x[i], R.z[i]) < .1) { const w = R.half[i] + 5; for (let b = ci(R.z[i] - w); b <= ci(R.z[i] + w); b++) for (let a = ci(R.x[i] - w); a <= ci(R.x[i] + w); a++) { const r = b * n + a; if (B[r] && !sea[r] && H[r] > 1.2 && D[r] > 6) B[r] = hash(seed, a >> 2, b >> 2) < .4 ? THICK : FLOOD; } } }
    if (B && names) for (let k = 0; k < N; k++) if (B[k] && (shore[k] || lake[k]) && D[k] > 4) { const L = lake[k] || old[k]; if (lake[k] ? L - H[k] < .5 : H[k] - L < (shore[k] === 2 ? .5 : .25)) B[k] = hash(seed, k % n >> 1, Math.floor(k / n) >> 1) < .3 && !zoneAt(X(k), Z(k)) ? FEN : MARSH; }
    let open = 0, piped = 0; for (const R of reaches) for (let i = 1; i < R.x.length; i++) { const d = R.s[i] - R.s[i - 1]; if (R.open[i] > .5) open += d; else piped += d; }
    hy.stats = { reaches: reaches.length, open: Math.round(open), piped: Math.round(piped), lakes: lakes.length, ponds: lakes.filter((L) => L.pond).length, water: Math.round(lakes.reduce((a, L) => a + L.area, 0)) };
    g.hydro = hy; return hy;
  }

  /** The water's level along every reach, from the ground as height(x, z) gives it: never rising downstream, level in the pools, falling at the riffles. */
  function profile(hy, height, gap) {
    const { reaches, lakes } = hy, lakeOf = new Map(lakes.map((L) => [L.id, L])), into = reaches.map(() => Infinity), sorted = reaches.slice().sort((a, b) => a.order - b.order);
    for (const R of sorted) {
      const m = R.x.length, lev = R.lev, base = R.to.lake ? lakeOf.get(R.to.lake).level : R.to.water ? R.to.level : R.to.sea ? 0 : -Infinity, nat = new Float32Array(m);
      for (let i = 0; i < m; i++) { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1), dx = R.x[b] - R.x[a], dz = R.z[b] - R.z[a], l = Math.hypot(dx, dz) || 1, w = R.half[i], px = -dz / l * w, pz = dx / l * w;
        const bank = Math.min(height(R.x[i], R.z[i]), height(R.x[i] + px, R.z[i] + pz), height(R.x[i] - px, R.z[i] - pz)); R.bank[i] = bank; let low = .26 + .1 * w; // the water lies this far below the lower bank
        // (4.7.2) Towards a street it is cut down, to go under it: the crown of the pipe, and a cover over it, below the road. gap(x, z): metres to a street's edge.
        if (gap) { const gp = gap(R.x[i], R.z[i]); if (gp < APPROACH) low += (ENTRENCH(w) - low) * (1 - sstep(2, APPROACH, gp)); if (R.open[i] < 1) low = Math.max(low, low + (ENTRENCH(w) - low) * (1 - R.open[i])); } nat[i] = bank - low; } // and so it is at any other mouth of a pipe
      let top = R.from.lake ? lakeOf.get(R.from.lake).level : Math.min(nat[0], into[R.id]);
      // Out of a lake the water stands at the lake's level as far as its rim: the crest of the first riffle is what holds the lake.
      for (let i = 0; i < m; i++) { if (!(R.from.lake && R.s[i] < hy.cell * 1.7 && (R.bank[i] > top - .13 || hy.lakeAt(R.x[i], R.z[i])))) top = Math.min(top, nat[i]); lev[i] = Math.max(top, base); }
      // Pools and riffles.
      const fall = (lev[0] - lev[m - 1]) / Math.max(1, R.len), steep = sstep(.035, .07, fall), P = new Float32Array(m), kind = new Uint8Array(m); let i = 0, pool = false, salt = 0;
      while (i < m - 1) { const w = 2 * R.half[i], L = clamp(6 * w, 7, 30) * (.75 + .5 * hash(R.cells[0], salt++, 9)) * (pool ? .6 : .4); let j = i + 1; while (j < m - 1 && R.s[j] - R.s[i] < L) j++;
        const isPool = pool && steep < .5 && j < m - 1 && R.open[i] > 0; for (let q = i; q < j; q++) { kind[q] = isPool ? 1 : 0; P[q] = isPool ? lev[j - 1] : NaN; } i = j; pool = !pool; }
      P[m - 1] = NaN;
      for (let a = 0; a < m;) { if (kind[a]) { a++; continue; } let b = a; while (b < m && !kind[b]) b++; const from = a > 0 ? P[a - 1] : lev[a], to = b < m ? P[b] : lev[m - 1]; for (let q = a; q < b; q++) { const e = a > 0 ? 1 : 0, t = (q - a + e) / (b - a + e); P[q] = Math.min(lev[q], from + (to - from) * t); } a = b; }
      let was = Infinity; for (let q = 0; q < m; q++) { const v = Math.max(base, Math.min(was, P[q] === P[q] ? P[q] : lev[q])); was = v; lev[q] = v; }
      for (let q = 0; q < m; q++) { const w = 2 * R.half[q]; let a = q, b = q; while (a > 0 && kind[a - 1] === kind[q]) a--; while (b < m - 1 && kind[b + 1] === kind[q]) b++; const u = b > a ? (q - a) / (b - a) : .5, bell = Math.sin(Math.PI * u), local = q < m - 1 ? (lev[q] - lev[q + 1]) / Math.max(.5, R.s[q + 1] - R.s[q]) : 0;
        R.riffle[q] = kind[q] ? 0 : clamp(.28 + local * 9 + steep * .3, 0, 1) * (.55 + .45 * bell); R.fill[q] = kind[q] ? .12 + (Math.min(.46, .2 + .09 * w) - .12) * Math.pow(bell, .7) : .1; R.speed[q] = kind[q] ? .3 + .25 * (1 - bell) : .75 + .25 * R.riffle[q]; }
      if (base > -Infinity) { const q = m - 1; R.fill[q] = Math.max(R.fill[q], .12); }
      if (R.to.reach !== undefined) into[R.to.reach] = Math.min(into[R.to.reach], lev[m - 1]);
    }
    // A joining: every stream that comes in ends at the level of the one that goes on.
    for (const R of sorted) if (R.to.reach !== undefined) { const t = reaches[R.to.reach], m = R.x.length; if (t.lev[0] < R.lev[m - 1]) { R.lev[m - 1] = t.lev[0]; R.riffle[m - 1] = Math.max(R.riffle[m - 1], .8); } }
    return hy;
  }
  /** Where an open stream goes under a street: both ends of each culvert. gap(x, z): metres to the nearest street's edge. → [{ x, z, dx, dz (out of the pipe, along the
   *  stream), reach, i, t (where on the reach) }], none where the stream runs along the street rather than under it. */
  function culverts(hy, gap, at = 3.5) {
    const out = []; for (const R of hy.reaches) { let last = -1e9, g0 = gap(R.x[0], R.z[0]); for (let i = 1; i < R.x.length; i++) { const g1 = gap(R.x[i], R.z[i]), a = g0; g0 = g1; if (!(R.open[i] > .5 && R.open[i - 1] > .5) || (a - at) * (g1 - at) >= 0 || Math.abs(g1 - a) < .8 || R.s[i] - last < 5) continue;
      const t = (at - a) / (g1 - a), e = g1 > a ? 1 : -1, dx = R.x[i] - R.x[i - 1], dz = R.z[i] - R.z[i - 1], l = Math.hypot(dx, dz) || 1; last = R.s[i]; out.push({ x: R.x[i - 1] + dx * t, z: R.z[i - 1] + dz * t, dx: e * dx / l, dz: e * dz / l, reach: R.id, i, t }); } }
    // (4.7.2) And wherever else the open water stops or starts (under a house, at the edge of a paved district): no stream ends at nothing. portal: true.
    for (const R of hy.reaches) for (let i = 1; i < R.x.length; i++) { const a = R.open[i - 1], b = R.open[i]; if ((a > .5) === (b > .5)) continue;
      const t = clamp((.5 - a) / (b - a), 0, 1), dx = R.x[i] - R.x[i - 1], dz = R.z[i] - R.z[i - 1], l = Math.hypot(dx, dz) || 1, e = b > a ? 1 : -1, x = R.x[i - 1] + dx * t, z = R.z[i - 1] + dz * t;
      if (!out.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) out.push({ x, z, dx: e * dx / l, dz: e * dz / l, reach: R.id, i, t, portal: true }); }
    return out;
  }
  /** A culvert's end, into a maker of cityworks.js: a concrete headwall across the stream with the pipe's mouth in it, two wing walls and an apron under the water.
   *  q: of culverts(); skin: the maker's number for concrete. Its levels are the reach's as they are when it is built. */
  function headwall(M, hy, q, skin = 2) {
    const R = hy.reaches[q.reach], f = (A) => A[q.i - 1] + (A[q.i] - A[q.i - 1]) * q.t, half = f(R.half), lev = f(R.lev), fill = f(R.fill), r = clamp(.3 + .42 * half, .42, .85), W = 2 * half + 2.3, C = [.6, .59, .56], D = [.5, .49, .47];
    M.at(q.x, lev, q.z, Math.atan2(-q.dx, q.dz)); const y0 = -fill - .4, top = clamp(Math.max(2 * r - fill + .28, M.drop(0, -.9) + .14), .5, 2.6), ring = (rad, z, col) => M.face(Array.from({ length: 14 }, (_, k) => [Math.cos(k / 14 * TAU) * rad, r - fill - .03 + Math.sin(k / 14 * TAU) * rad, z]), col, 0, [0, 0, 1], [0, 0, 1]);
    M.box(-W / 2, W / 2, y0, top, -.36, 0, C, skin); M.box(-W / 2 - .06, W / 2 + .06, top, top + .1, -.42, .06, D, skin); ring(r + .1, .012, D); ring(r, .024, [.03, .035, .04]);
    for (const e of [-1, 1]) { const xa = e * W / 2, xb = e * (W / 2 + .95), zb = 1.15, P = [[xa, y0, 0], [xb, y0, zb], [xb, top * .4, zb], [xa, top, 0]]; M.face(P, C, skin, [0, 0, 1], [-e * .75, 0, .66]); M.face(P.map((v) => [v[0] + e * .16, v[1], v[2] - .12]), C, skin, [0, 0, 1], [e * .75, 0, -.66]); M.face([P[3], P[2], [P[2][0] + e * .16, P[2][1], P[2][2] - .12], [P[3][0] + e * .16, P[3][1], P[3][2] - .12]], D, skin, [0, 0, 1], [0, 1, 0]); }
    M.box(-half - .35, half + .35, y0, -fill + .015, 0, 1.1, D, skin); return M;
  }
  /** How rough the country's ground may be at (x, z): 0 at a lake and its shore, 1 from 34 m off. */
  function calm(hy, x, z) { const { n, span, cell, calm: C } = hy, i = clamp((x + span / 2) / cell, 0, n - 1.0001), j = clamp((z + span / 2) / cell, 0, n - 1.0001), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * n + a; return ((C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + n] * (1 - u) + C[k + n + 1] * u) * v) / 255; }
  return { THRESHOLD, OUTLET, STEP, halfOf, flood, route, lay, profile, calm, culverts, headwall, ENTRENCH, APPROACH };
});
