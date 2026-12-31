/* OZONE — THE ROCK OF AN ISLAND (islandrock.js): its water's edges, made to the Water Lab's recipes, and its big boulders.
 *
 * THE WATER'S EDGE. Every stream, river and estuary of an island has a cross-section, as the lab gives one: a bed cut into the
 * ground, water to the recipe's height in it, and a bank that climbs out over the recipe's run (the lab's rise: even, or flat for
 * an estuary's). Its stones are the lab's reach(): the bed's across the bed, the bank's gathered at its toe. Lakes, ponds, wetlands,
 * beaches and rocky shores take the lab's site(). The recipe is the one in use for that kind of water, or else the kind as the
 * lab opens it, so what is set in the Water Lab is what an island shows.
 * The ground's mesh is 1.3 m between points close by, so a bank is never steeper than that can show (BAND_MIN).
 *
 * BOULDERS. boulders.js says what a place calls for; here they are laid on a 16 m lattice, in blocks of BLOCK metres.
 *
 *   OzoneIslandRock.make(X) → { bank, dig, reaches, shore, boulderBlock, boulderHit, boulderTop, clear }     X: see islandtravel.js surface()
 * Pure; tested in test/islandrock.test.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./waterlab.js'), require('./boulders.js'));
  else root.OzoneIslandRock = factory(root.OzoneWaterLab, root.OzoneBoulders);
})(typeof self !== 'undefined' ? self : this, function (WL, BL) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const BLOCK = 64, LATTICE = 16, BAND_MIN = 2.2, BAND_MAX = 5, DEEP = .34; // DEEP: the most water over a stream's bed, m, so that a car can still ford one
  const SHAPES = ['cobble', 'block', 'boulder', 'slab', 'shelf', 'spire'], SHAPE_OF = { cobble: 0, block: 1, rubble: 1, boulder: 2, slab: 3, shelf: 4, spire: 5 };
  const rng = (seed) => { let x = seed | 0; return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const mixSeed = (a, b, c) => (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) | 0;

  /** The section of a stream w metres across: { kind, P (its recipe), depth, band, fill (water over the bed, m), rise }. */
  function section(w, tidal) {
    const kind = WL.classify({ water: 3, width: w, tidal }), P = WL.recipeFor(kind), depth = Math.min(P.depth, .35 + .13 * w, 1.15);
    return { kind, P, depth, band: clamp(depth * P.slope, BAND_MIN, BAND_MAX), fill: Math.min(DEEP, depth * P.water), rise: WL.RISE[WL.KINDS[kind].rise] };
  }
  /** Where the water's edge lies up a section's bank, m from the bed's edge. */
  function wetEdge(S) { let lo = 0, hi = 1; const w = S.fill / S.depth; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (S.rise(m) < w) lo = m; else hi = m; } return hi * S.band; }

  function make(X) {
    const { seed, streams, height, sample, offset, names, amount = 1 } = X;
    /* ---------------------------------------------------------------------------------------------- the section */
    /* No stream runs ruler-straight between two points of the island's grid: its course is bent by a slow noise and its edges by a
     * quick one, the more the wider it is. bend() is how far a point is moved before the distance to the line is taken. */
    const wander = (x, z, half, o) => { const a = Math.min(1.5, .35 + .4 * half), b = Math.min(.5, .16 + .1 * half); o[0] = offset(x / 19 + 7, z / 19) * a + offset(x / 5.3, z / 5.3 + 3) * b; o[1] = offset(x / 19 - 5, z / 19 + 11) * a + offset(x / 5.3 + 9, z / 5.3) * b; return o; }, W = [0, 0];
    /** The stream whose bed or bank a point is on: { s (its segment), r (m from the bed's edge, < 0 in the bed) }, or null. */
    function bank(x, z) {
      let best = null, br = Infinity, bt = 0; for (const s of streams.get(x, z) || []) { if (!s.section) continue; wander(x, z, s.half, W); const a = x + W[0] - s.x, b = z + W[1] - s.z, t = clamp((a * s.dx + b * s.dz) / s.len2, 0, 1), r = Math.hypot(a - s.dx * t, b - s.dz * t) - s.half; if (r < s.section.band && r < br) { br = r; best = s; bt = t; } }
      return best && { s: best, r: br, t: bt };
    }
    /** The ground cut away at a point of height h: { ground, level (of the water, over the bed and the foot of the bank) }, or null.
     *  open: 0..1, how much of the cut there is here (none beside a road, where the stream is in a pipe). */
    function dig(x, z, h, open) {
      if (!(open > 0) || h < .05) return null; const q = bank(x, z); if (!q) return null; if (q.s.lev) return digLevel(q, h, open);
      const S = q.s.section, k = open * sstep(.05, 1.4, h), D = S.depth * k;
      return { r: q.r, section: S, ground: h - D * (q.r <= 0 ? 1 : 1 - S.rise(q.r / S.band)), level: h - D + S.fill * k };
    }
    /** (4.7) The cut of a stream that has a water level of its own along it (cityhydro.js: s.lev, s.fill, s.open, each [at its start, at its end]):
     *  the bed lies under that level, not under the ground's, so the water never climbs with the land. flow: the segment, t: how far along it. */
    function digLevel(q, h, open) {
      const s = q.s, S = s.section, t = q.t, o = open * (s.open[0] + (s.open[1] - s.open[0]) * t) * sstep(.05, 1.2, h); if (!(o > .01)) return null;
      const lev = Math.min(s.lev[0] + (s.lev[1] - s.lev[0]) * t, h - .18), bed = Math.min(lev - (s.fill[0] + (s.fill[1] - s.fill[0]) * t), h - .3), up = q.r <= 0 ? 0 : S.rise(q.r / S.band);
      return { r: q.r, section: S, ground: h - (h - bed) * (1 - up) * o, level: h - (h - lev) * o, flow: s, t };
    }
    /* ----------------------------------------------------------------------------------------- the stones by water */
    const laid = new Map(), a = {};
    /** The stones of one segment of a stream, as the lab lays a reach: [x, z, dia, shape, bed (1) or bank (0)] … */
    function reach(s) {
      let L = laid.get(s); if (L) return L; L = []; const S = s.section, len = Math.sqrt(s.len2), R = WL.reach(S.kind, S.P, s.half * 2, len, mixSeed(seed, Math.round(s.x), Math.round(s.z)));
      for (const q of R.stones) { const n = q.zone === 'bed' ? q.n : Math.sign(q.n) * (s.half + q.up * S.band), x0 = s.x + s.dx * q.t - s.dz / len * n, z0 = s.z + s.dz * q.t + s.dx / len * n; wander(x0, z0, s.half, W); wander(x0 - W[0], z0 - W[1], s.half, W); const x = x0 - W[0], z = z0 - W[1]; L.push(x, z, Math.min(q.dia, 2.2), SHAPE_OF[q.kind] ?? 2, q.zone === 'bed' ? 1 : 0); }
      laid.set(s, L); return L;
    }
    /** Into groups (a list a shape: x, y, z, size, in the sea's reach, turn): the reaches' stones in a square. */
    function reaches(groups, x0, z0, side) {
      const seen = new Set(); for (let x = x0; x <= x0 + side; x += side / 2) for (let z = z0; z <= z0 + side; z += side / 2) for (const s of streams.get(x, z) || []) if (s.section) seen.add(s);
      for (const s of seen) { const L = reach(s); for (let i = 0; i < L.length; i += 5) { const x = L[i], z = L[i + 1], dia = L[i + 2]; if (x < x0 || z < z0 || x >= x0 + side || z >= z0 + side) continue; sample(x, z, a); if (a.road < .6 + dia / 2 || a.deck > -Infinity || a.lake || X.blocked(x, z, dia / 2 + .3) || a.ground < -.4) continue;
        const own = bank(x, z); if (!own || !L[i + 4] && own.s !== s && own.r < 0) continue; // another stream's bed, at a joining
        const t = (x * 12.9898 + z * 78.233) % 1; groups[L[i + 3]].push(x, a.ground - dia * (L[i + 4] ? .1 : .14), z, dia, 0, Math.abs(t)); } }
    }
    /** What the lab lays at a point by standing water or the sea, or null: rockgen's own is not asked where the lab answers. */
    function shoreSite(x, z, s) {
      const at = X.water(x, z, s); if (!at) return null; const name = names[s.biome];
      return WL.site({ ...at, wet: at.water === 2 || at.beside === 2 ? X.wetland(name) : 0 }, .3, true, name === 'sandbeach' || name === 'dune' ? 'sand' : name === 'cobblebeach' || name === 'gravelbeach' ? 'cobble' : null);
    }
    /** The stones of a 2 m square whose jittered point (x, z) is s: into groups. True if the lab had this ground. */
    function shore(groups, x, z, s, rnd) {
      const S = shoreSite(x, z, s); if (!S) return false; let n = S.den * 4; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
      while (n-- > 0) { const p = S.pick(rnd), px = x + (rnd() - .5) * 2, pz = z + (rnd() - .5) * 2, dia = Math.min(p.dia, 2.6); sample(px, pz, a); if (a.depth > dia * .5 || a.road < .7 + dia / 2 || X.blocked(px, pz, dia / 2 + .3)) continue; groups[SHAPE_OF[p.kind] ?? 2].push(px, a.ground - dia * .12, pz, dia, a.ground < 3.5 && !a.lake ? 1 : 0, rnd()); }
      return true;
    }
    /* -------------------------------------------------------------------------------------------------- boulders */
    const blocks = new Map(), field = (x, z) => sstep(-.35, .75, offset(x / 210 + 31, z / 210 - 17) * .85 + offset(x / 62 - 9, z / 62 + 5) * .4);
    /** The boulders of a BLOCK-metre square: [{ x, y (their middle's foot), z, dia, kind, shape, yaw, r, top }], the same every time. */
    function boulderBlock(bi, bj) {
      const id = bi + '/' + bj; let out = blocks.get(id); if (out) return out; out = []; blocks.set(id, out); if (blocks.size > 1500) blocks.delete(blocks.keys().next().value); if (!(amount > 0) || !BL) return out;
      const n = BLOCK / LATTICE;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x0 = bi * BLOCK + i * LATTICE, z0 = bj * BLOCK + j * LATTICE, x = x0 + LATTICE / 2, z = z0 + LATTICE / 2; sample(x, z, a); if (a.ground < -2.6 || X.urban(x, z)) continue;
        const h = a.ground, H = [height(x + 9, z), height(x - 9, z), height(x, z + 9), height(x, z - 9)], gx = (H[0] - H[1]) / 18, gz = (H[2] - H[3]) / 18, g = Math.hypot(gx, gz), slope = Math.atan(g) * 57.3, name = names[a.biome];
        let above = 0; if (g > .12) { const u = 16 / g, up = height(x + gx * u, z + gz * u), up2 = height(x + gx * u * 2, z + gz * u * 2); above = Math.atan(Math.max(up - h, up2 - up) / 16) * 57.3; }
        const mean = (height(x + 26, z) + height(x - 26, z) + height(x, z + 26) + height(x, z - 26)) / 4, wt = X.water(x, z, a) || {};
        const S = BL.site({ slope, above, convex: clamp(.5 + (h - mean) / 26 * 2.4, 0, 1), hi: h / X.top, bare: X.rock(a.biome), biome: name, field: field(x, z), water: wt.water, depth: wt.depth, shore: wt.shore, seaShore: wt.seaShore, rocky: wt.seaShore || wt.water === 1 ? sstep(8, 16, wt.slope || 0) : 0, river: a.river < 6 });
        if (!S) continue; const r = rng(mixSeed(x0, z0, seed));
        for (const q of BL.lay(S, LATTICE, r, amount)) {
          const px = x0 + q.x, pz = z0 + q.z, yaw = r(), sq = r(); sample(px, pz, a); const rad = q.dia * .43;
          if (a.road < rad + 1.4 || a.deck > -Infinity || X.blocked(px, pz, rad + 1.2) || X.home(px, pz) || a.depth > q.dia * .55 || a.river < 0 && q.dia > 2.6) continue;
          const y = a.ground - q.dia * (S.sink * (.5 + .6 * sq) * (q.lift ? .3 : 1) + Math.min(.32, g * .4)) + q.lift; out.push({ x: px, y, z: pz, dia: q.dia, kind: q.kind, shape: SHAPE_OF[q.kind], yaw, r: rad, top: y + q.dia * .6, lift: q.lift, salt: !!(wt.seaShore || wt.water === 1), name: S.name });
        }
      }
      return out;
    }
    const around = (x, z, r, f) => { for (let i = Math.floor((x - r) / BLOCK); i <= Math.floor((x + r) / BLOCK); i++) for (let j = Math.floor((z - r) / BLOCK); j <= Math.floor((z + r) / BLOCK); j++) for (const q of boulderBlock(i, j)) f(q); };
    /** The boulder a circle is deepest in: { nx, nz, depth, boulder }, or null. Only those standing on the ground. */
    function boulderHit(x, z, radius) { let best = null; around(x, z, 9, (q) => { if (q.lift) return; const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), depth = q.r + radius - d; if (depth > 0 && (!best || depth > best.depth)) best = { nx: d ? dx / d : 1, nz: d ? dz / d : 0, depth, boulder: q }; }); return best; }
    /** The top of whatever boulder is over a point, or -Infinity. */
    function boulderTop(x, z, r = 0) { let top = -Infinity; around(x, z, 9, (q) => { if (Math.hypot(x - q.x, z - q.z) < q.r + r) top = Math.max(top, q.top); }); return top; }
    /** Calls gone(i, j) for each lattice tree (6 m) that would grow out of a boulder of the square. */
    function clear(x0, z0, side, tree, gone) { for (let i = Math.floor((x0 - 9) / BLOCK); i <= Math.floor((x0 + side + 9) / BLOCK); i++) for (let j = Math.floor((z0 - 9) / BLOCK); j <= Math.floor((z0 + side + 9) / BLOCK); j++) for (const q of boulderBlock(i, j)) { if (q.cleared) continue; q.cleared = true; for (let u = Math.floor((q.x - q.r) / 6) - 1; u <= Math.floor((q.x + q.r) / 6) + 1; u++) for (let v = Math.floor((q.z - q.r) / 6) - 1; v <= Math.floor((q.z + q.r) / 6) + 1; v++) { const t = tree(u, v); if (t && Math.hypot(t.x - q.x, t.z - q.z) < q.r + .5) gone(t); } } }
    return { bank, dig, reach, reaches, shoreSite, shore, field, boulderBlock, boulderHit, boulderTop, clear };
  }
  return { BLOCK, SHAPES, SHAPE_OF, DEEP, section, wetEdge, make };
});
