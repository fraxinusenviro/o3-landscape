/* OZONE — ROCKS, made to order (rockgen.js). The explorer's stones (trees.js, Studio) and the globe's (planetview.js) are
 * made here, from a seed, the same every time: no file to load, no texture of their own (each renderer surfaces them with
 * its own photographs of rock, so a stone matches the cliff it fell from).
 *
 * After the method of Rock Generator (github.com/bamyazi/RockGenerator, MIT licence, (c) 2026 Rock Generator
 * Contributors): a simple solid, pushed in and out by noise, then broken (cracks, pits, chipped edges). Taken here in
 * plain code, without its erosion simulation or its textures:
 *   SHAPE    a superellipsoid (exponent p: 2 a pebble's roundness, 6 a brick's corners), its three axes the kind's own.
 *   FRACTURE planes cut across it (a broken block's faces: each a plane some way in from the solid's own surface), and a
 *            few more just under its corners (chipped edges); the flat bed it lies on is one of them. The planes and the
 *            solid meet in a soft minimum, so how ROUND it is (worn by water and weather) is one number, not a re-cut.
 *   SURFACE  noise in three dimensions (lumps), ridged noise as cracks, high noise as pits, and for the layered kinds
 *            (slabs, shelves) grooves along their beds.
 *   MESH     an icosphere, each vertex moved out along its direction to the surface found there: the solid is star-shaped
 *            from its middle, which all these are. The same shape at three subdivisions is the three levels of detail, so
 *            one stone looks the same near and far. Normals from the faces, eased toward the smooth ones by how angular the
 *            kind is (a fresh break has edges; a cobble has none). Each vertex's `ao` darkens hollows (less than its
 *            neighbours' radius), the underside and the foot.
 *
 * A stone is about one unit across (its larger horizontal extent is 1), its bed a quarter of its height below 0 (it is
 * set INTO the ground, as stones lie), scaled by its diameter in metres where it is drawn. Vertices are those of trees.js:
 * ten numbers each (position, normal, u, v, part, ao), three to a triangle, part 0 (the bark's slot, where the renderers
 * put their rock). */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneRockGen = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  function rng(seed) { let s = (seed * 2654435761) ^ 0x5bd1e995; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

  /* Value noise in three dimensions, 0..1 (mean 0.5), smooth; its own lattice for each seed. */
  function noise3(seed) {
    const h = (i, j, k) => { let t = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647) ^ Math.imul(seed, 1274126177); t = Math.imul(t ^ (t >>> 13), 1103515245); t ^= t >>> 16; return (t >>> 0) / 4294967296; };
    const f = (t) => t * t * (3 - 2 * t);
    return (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = f(x - i), v = f(y - j), w = f(z - k), L = (a, b, t) => a + (b - a) * t;
      return L(L(L(h(i, j, k), h(i + 1, j, k), u), L(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), L(L(h(i, j, k + 1), h(i + 1, j, k + 1), u), L(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w); };
  }

  /* THE KINDS. Axes (x, height, z, before the stone's own variation), exponent p, fracture planes (count, how far in: the
   * share of the solid's own reach along the plane's normal), chips, roundness (0 a fresh break, 1 water-worn), lumps,
   * cracks, pits, beds (groove depth, spacing as a share of the height), facet (how much the faces' own normals show),
   * horizontal: the fracture planes stand upright (a slab's or a shelf's sides), sink: how deep the bed lies (share of
   * the height below 0). */
  const KINDS = {
    boulder: { ax: [1, 0.72, 0.88], p: 2.8, cuts: 7, cutIn: [0.7, 0.9], chips: 5, round: 0.32, lump: 0.05, crack: 0.022, pit: 0.01, bed: 0, facet: 0.3, sink: 0.25 },
    block: { ax: [1, 0.78, 0.86], p: 4, cuts: 9, cutIn: [0.56, 0.86], chips: 6, round: 0.1, lump: 0.02, crack: 0.02, pit: 0.008, bed: 0, facet: 0.45, sink: 0.22 },
    slab: { ax: [1, 0.3, 0.78], p: 5, cuts: 6, cutIn: [0.62, 0.9], chips: 4, round: 0.14, lump: 0.015, crack: 0.015, pit: 0.004, bed: [0.014, 0.34], facet: 0.4, sink: 0.3, horizontal: true },
    rubble: { ax: [1, 0.72, 0.86], p: 3, cuts: 12, cutIn: [0.46, 0.8], chips: 6, round: 0.07, lump: 0.025, crack: 0.012, pit: 0.006, bed: 0, facet: 0.55, sink: 0.2 },
    cobble: { ax: [1, 0.55, 0.76], p: 2.2, cuts: 0, cutIn: [0.8, 0.9], chips: 0, round: 1, lump: 0.025, crack: 0, pit: 0.004, bed: 0, facet: 0, sink: 0.28 },
    shelf: { ax: [1, 0.42, 0.6], p: 6, cuts: 5, cutIn: [0.62, 0.88], chips: 3, round: 0.1, lump: 0.02, crack: 0.02, pit: 0.004, bed: [0.03, 0.24], facet: 0.4, sink: 0.38, horizontal: true },
    spire: { ax: [0.62, 1.6, 0.55], p: 3, cuts: 6, cutIn: [0.62, 0.9], chips: 4, round: 0.15, lump: 0.05, crack: 0.03, pit: 0.008, bed: 0, facet: 0.5, sink: 0.2, horizontal: true },
  };

  /** A stone: { lods: [Float32Array × 3] (finest first), triangles, height (its height for a diameter of 1), kind, seed }.
   *  opt.levels: the icosphere's subdivisions for the levels of detail (default [3, 2, 1]: 1280, 320 and 80 triangles). */
  function make(kind, seed, opt) {
    const K = KINDS[kind]; if (!K) throw new Error('rockgen: no kind ' + kind); opt = opt || {};
    const r = rng(seed * 7919 + kind.length * 101), R = (a, b) => a + (b - a) * r(), N = noise3(seed * 31 + 7), Nc = noise3(seed * 31 + 11), Np = noise3(seed * 31 + 13);
    const ax = K.ax.map((v) => v * R(0.85, 1.15)), p = K.p * R(0.85, 1.15), ext = (d) => Math.pow(Math.pow(Math.abs(d[0] / ax[0]), p) + Math.pow(Math.abs(d[1] / ax[1]), p) + Math.pow(Math.abs(d[2] / ax[2]), p), -1 / p);
    // The planes: each a direction and how far out along it (a share of the solid's reach there). The bed first.
    const planes = [[[0, -1, 0], ax[1] * R(0.55, 0.75)]];
    const dir = (up) => { const a = R(0, TAU), z = K.horizontal && !up ? R(-0.18, 0.18) : R(-0.85, 0.95), s = Math.sqrt(1 - z * z); return [Math.cos(a) * s, z, Math.sin(a) * s]; };
    for (let i = 0; i < K.cuts; i++) { const n = dir(false); planes.push([n, ext(n) * R(K.cutIn[0], K.cutIn[1])]); }
    if (K.horizontal) { const n = norm([R(-0.15, 0.15), 1, R(-0.15, 0.15)]); planes.push([n, ext(n) * R(0.8, 0.95)]); } // a flat top
    for (let i = 0; i < K.chips; i++) { const c = norm([R(-1, 1) * ax[0], R(-0.2, 1) * ax[1], R(-1, 1) * ax[2]]), n = norm([c[0] / ax[0], c[1] / ax[1], c[2] / ax[2]]); planes.push([n, ext(n) * R(0.86, 0.97)]); }
    const soft = Math.max(1e-3, K.round * 0.12), bedGap = K.bed ? K.bed[1] * ax[1] * 2 : 0, bedOff = R(0, 1);
    // One dipping set of beds and an oblique joint per stone, held across LODs.
    const dip = norm([R(-.14,.14), 1, R(-.14,.14)]), joint = dir(false), offset = R(-.26,.26);
    // The surface along one direction: the soft minimum of the solid and the planes, then its lumps, cracks, pits and beds.
    const radius = (d) => { const ts = [ext(d)]; for (const [n, h] of planes) { const c = dot(d, n); if (c > 1e-4) ts.push(h / c); }
      let m = Infinity; for (const t of ts) m = Math.min(m, t); let s = 0; for (const t of ts) s += Math.exp(-(t - m) / soft); let rr = m - soft * Math.log(s);
      const q = [d[0] * rr * 2.2, d[1] * rr * 2.2, d[2] * rr * 2.2];
      rr *= 1 + K.lump * 2 * ((N(q[0], q[1], q[2]) - 0.5) + 0.5 * (N(q[0] * 2.1 + 5, q[1] * 2.1, q[2] * 2.1) - 0.5));
      if (K.crack) { const c = 1 - Math.abs(2 * Nc(q[0] * 1.6, q[1] * 1.6, q[2] * 1.6) - 1); rr -= K.crack * sstep(0.9, 0.985, c); }
      if (K.pit) rr -= K.pit * sstep(0.68, 0.8, Np(q[0] * 3, q[1] * 3, q[2] * 3));
      const warp = Np(q[0] + 2, q[1], q[2]) - .5;
      if (bedGap) {
        const y = dot(d, dip) * rr / bedGap + bedOff + .32 * warp;
        const seam = 1 - sstep(0, .31, Math.abs(y - Math.round(y)));
        rr -= K.bed[0] * (1 - Math.abs(dot(d, dip))) * seam * (1 + .65 * warp);
      }
      if (K.crack) {
        // Split out a wedge at the daylighting end of the fracture.
        const seam = dot(joint, d) * rr + offset + .08 * warp;
        rr -= K.crack * (1 - sstep(.008, .10, Math.abs(seam))) * (.6 + 1.4 * sstep(-.2,.75,d[1]));
      } else {
        // A stream-worn cobble retains a broad abraded face and a rounded shoulder.
        rr *= 1 - .065 * sstep(.46, .93, dot(d, joint));
      }
      return Math.max(.06, rr); };
    const levels = opt.levels || [3, 2, 1], out = [], tris = []; let height = 1;
    const fine = ico(levels[0]), Rf = fine.verts.map(radius), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    fine.verts.forEach((d, i) => { for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], d[q] * Rf[i]); hi[q] = Math.max(hi[q], d[q] * Rf[i]); } });
    const scale = 1 / Math.max(hi[0] - lo[0], hi[2] - lo[2]), ymin = lo[1]; height = (hi[1] - lo[1]) * scale; const lift = -ymin * scale - K.sink * height;
    for (const lv of levels) { const S = ico(lv), RR = lv === levels[0] ? Rf : S.verts.map(radius), P = S.verts.map((d, i) => [d[0] * RR[i] * scale, d[1] * RR[i] * scale + lift, d[2] * RR[i] * scale]);
      // Smooth normals and the hollows: each vertex against its neighbours.
      const VN = P.map(() => [0, 0, 0]), nb = P.map(() => [0, 0]);
      for (const [a, b, c] of S.faces) { const fn = cross(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) { VN[i][0] += fn[0]; VN[i][1] += fn[1]; VN[i][2] += fn[2]; } for (const [i, j] of [[a, b], [b, c], [c, a]]) { nb[i][0] += RR[j]; nb[i][1]++; nb[j][0] += RR[i]; nb[j][1]++; } }
      const AO = P.map((pp, i) => { const hol = clamp((nb[i][0] / nb[i][1] - RR[i]) / (0.06 * ax[1]), 0, 1), h = clamp((pp[1] + K.sink * height) / height, 0, 1);
        return clamp((0.5 + 0.5 * Math.pow(h, 0.6)) * (1 - 0.45 * hol) * (1 - 0.25 * sstep(0.2, -0.6, S.verts[i][1])), 0.25, 1); });
      const A = new Float32Array(S.faces.length * 30); let o = 0;
      for (const [a, b, c] of S.faces) { const fn = norm(cross(sub(P[b], P[a]), sub(P[c], P[a])));
        for (const i of [a, b, c]) { const vn = norm(VN[i]);
          const facet = K.facet * (.28 + 1.16 * sstep(.012, .19, 1 - dot(vn, fn)));
          const n = norm([vn[0] + (fn[0] - vn[0]) * facet, vn[1] + (fn[1] - vn[1]) * facet, vn[2] + (fn[2] - vn[2]) * facet]), d = S.verts[i];
          A[o++] = P[i][0]; A[o++] = P[i][1]; A[o++] = P[i][2]; A[o++] = n[0]; A[o++] = n[1]; A[o++] = n[2]; A[o++] = Math.atan2(d[2], d[0]) / TAU + 0.5; A[o++] = P[i][1] * 30; A[o++] = 0; A[o++] = AO[i]; } }
      out.push(A); tris.push(S.faces.length); }
    return { kind, seed, lods: out, triangles: tris, height };
  }

  /* An icosphere's directions and faces (outward winding), kept once made. */
  const icoCache = {};
  function ico(level) {
    if (icoCache[level]) return icoCache[level]; const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let l = 0; l < level; l++) { const mid = {}, nf = []; const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mid[k] === undefined) { mid[k] = verts.length; verts.push(norm(verts[a].map((v, q) => v + verts[b][q]))); } return mid[k]; };
      for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); } faces = nf; }
    // Wound so the faces' normals point out (the renderers cull nothing, but the normals must be right).
    faces = faces.map(([a, b, c]) => (dot(cross(sub(verts[b], verts[a]), sub(verts[c], verts[a])), verts[a]) < 0 ? [a, c, b] : [a, b, c]));
    return (icoCache[level] = { verts, faces });
  }

  /* WHERE STONES LIE. What a place calls for, from what the ground knows of it:
   *   slope      degrees, here;   above: the steepest slope within about 15 m uphill (a cliff over this ground);
   *   hi         the height as a share of the planet's peak;   convex: 0..1, 0.5 flat, more a shoulder or crest;
   *   water      0 none, 1 sea, 2 lake, 3 river (over this place);   depth: m of water over it;
   *   shore      m above the water beside it, or NaN with no water near (seaShore: that water is the sea);
   *   bare       0..1, how much the biome is bare rock;
   *   and, where the ground's own materials are known (planet.js buildTile's bytes, 0..1): cliff, scree, talus (rock
   *   fallen from a cliff, gathered below it), boulder (the ground's patches of boulders).
   * Returns { den (stones a square metre), kinds [[kind, weight]], size [smallest, largest] (m across, the largest
   * rarer), wet (0..1: darker and glossier, its lower part), algae (0..1: green-brown under the water), name }, or null. */
  function site(c) {
    const s = c.slope, sh = Number.isFinite(c.shore) ? c.shore : Infinity, bare = c.bare || 0, cliff = c.cliff || 0, bo = c.boulder || 0;
    if (s > 50 || cliff > 0.75) return null; // a cliff's face: the ground's own rock
    if (c.water && c.depth > 0) { if (c.depth > 6) return null; const d = sstep(6, 1, c.depth);
      return c.water === 3 ? { name: 'riverbed', den: 0.05 * d, kinds: [['cobble', 5], ['boulder', 2]], size: [0.15, 1.6], wet: 1, algae: 0.35 } : { name: 'underwater', den: 0.025 * d, kinds: [['cobble', 3], ['boulder', 3], ['block', 1]], size: [0.2, 2.2], wet: 1, algae: 0.8 }; }
    if (c.biome === 'wavecut') return { name: 'wavecut', den: .085, kinds: [['shelf', 4], ['slab', 3], ['block', 1], ['cobble', 3]], size: [.24, 3.5], wet: .95, algae: .7 };
    if (sh < 1.2) return { name: c.seaShore ? 'beach' : 'bank', den: c.seaShore ? 0.035 : 0.06, kinds: [['cobble', 5], ['boulder', 2]], size: [0.12, c.seaShore ? 1.4 : 1.1], wet: 1 - sstep(0.1, 1.2, sh), algae: c.seaShore ? 0.2 : 0.1 };
    const foot = Math.max(sstep(36, 50, c.above || 0) * (1 - sstep(30, 42, s)), c.talus || 0); // under a cliff: the blocks fallen from it
    if (foot > 0.15) return { name: 'talus', den: 0.06 * foot, kinds: [['block', 4], ['rubble', 3], ['boulder', 2]], size: [0.25, 3.2], wet: 0, algae: 0 };
    if (cliff > 0.3) return { name: 'ledge', den: 0.02 * cliff, kinds: [['shelf', 2], ['slab', 2], ['block', 2]], size: [0.6, 3], wet: 0, algae: 0 }; // a cliff's broken ledges
    const sc = Math.max(sstep(22, 32, s) * (0.4 + 0.6 * Math.max(bare, sstep(0.15, 0.4, c.hi))), c.scree || 0);
    if (sc > 0.15) return { name: 'scree', den: 0.08 * sc, kinds: [['rubble', 5], ['block', 2], ['slab', 1]], size: [0.15, 1.2], wet: 0, algae: 0 };
    if ((c.convex || 0.5) > 0.62 && s > 12) return { name: 'outcrop', den: 0.012 * sstep(0.62, 0.8, c.convex), kinds: [['shelf', 3], ['slab', 2], ['block', 1]], size: [1.2, 5], wet: 0, algae: 0 };
    // Open ground: the biome's own stones, in fields (c.field, a slow patchiness: most of the land has few, some a great many).
    const O = OPEN[c.biome] || OPEN._, fld = c.field == null ? 0.5 : c.field, lo = Math.min(0.035, (0.0015 + 0.01 * bare + 0.004 * sstep(0.25, 0.6, c.hi) + 0.03 * bo) * O.n * (0.25 + 3 * fld * fld)); // at most one in 30 m² (with its cluster about three times that)
    return { name: 'scatter', den: lo, kinds: bo > 0.3 ? O.k.concat([['block', bo * 2]]) : O.k, size: [O.sz[0], O.sz[1] * (0.8 + 0.4 * fld)], wet: 0, algae: 0, cluster: O.cl * (0.6 + 0.8 * fld), sink: O.sink };
  }
  /* OPEN COUNTRY. How the stones of open ground differ by biome: n, how many (× the scatter); k, the kinds; sz, their size
   * (m across); cl, the share of stones with a few smaller ones gathered round them (their fragments, or the pile they are
   * part of); sink, how deep the larger ones are set (a share of their height, at most).
   *   tundra, alpine: glacial erratics (large rounded boulders, alone or in fields) and frost-shattered blocks;
   *   savanna: granite tors, rounded boulders piled in heaps (kopjes);   steppe, chaparral: slabs and blocks of layered rock;
   *   desert, badlands, gold: angular blocks, slabs and spires, wind-cut;   volcanic, glass: rough angular rubble and blocks;
   *   ice: a few erratics and blocks, deep in the snow;   grassland, heath: a few low boulders, half buried;   the forests: fewer still, mossed (as the globe draws them). */
  const OPEN = {
    tundra: { n: 5, k: [['boulder', 5], ['block', 2], ['rubble', 2]], sz: [0.25, 3.4], cl: 0.3, sink: 0.3 },
    alpine: { n: 5, k: [['boulder', 4], ['block', 3], ['rubble', 3], ['slab', 1]], sz: [0.2, 3], cl: 0.35, sink: 0.22 },
    savanna: { n: 3, k: [['boulder', 6], ['block', 1]], sz: [0.3, 3.8], cl: 0.55, sink: 0.18 },
    steppe: { n: 3.5, k: [['slab', 3], ['block', 3], ['boulder', 2], ['rubble', 1]], sz: [0.2, 2.2], cl: 0.3, sink: 0.25 },
    chaparral: { n: 2.5, k: [['block', 3], ['boulder', 2], ['slab', 2]], sz: [0.2, 2.2], cl: 0.3, sink: 0.22 },
    desert: { n: 3, k: [['block', 3], ['slab', 2], ['rubble', 2], ['spire', 0.4]], sz: [0.15, 2.4], cl: 0.4, sink: 0.12 },
    cactus: { n: 2.5, k: [['block', 3], ['rubble', 3], ['slab', 1], ['boulder', 1]], sz: [0.12, 1.8], cl: 0.4, sink: 0.12 },
    badlands: { n: 3, k: [['block', 3], ['slab', 3], ['rubble', 2], ['spire', 0.6]], sz: [0.15, 2.6], cl: 0.45, sink: 0.12 },
    gold: { n: 2.5, k: [['block', 3], ['slab', 2], ['spire', 0.5]], sz: [0.15, 2.4], cl: 0.4, sink: 0.12 },
    volcanic: { n: 4, k: [['rubble', 4], ['block', 3], ['boulder', 1]], sz: [0.15, 2], cl: 0.45, sink: 0.15 },
    glass: { n: 3, k: [['block', 3], ['rubble', 3], ['spire', 0.5]], sz: [0.15, 2], cl: 0.4, sink: 0.12 },
    ice: { n: 1.2, k: [['boulder', 4], ['block', 3], ['rubble', 1]], sz: [0.25, 2.6], cl: 0.3, sink: 0.45 },
    rock: { n: 2, k: [['block', 3], ['boulder', 2], ['rubble', 2]], sz: [0.2, 2.6], cl: 0.35, sink: 0.2 },
    grassland: { n: 1.8, k: [['boulder', 5], ['block', 1]], sz: [0.2, 2], cl: 0.25, sink: 0.35 },
    heath: { n: 3, k: [['boulder', 5], ['block', 2]], sz: [0.2, 2.4], cl: 0.25, sink: 0.35 },
    violet: { n: 1.8, k: [['boulder', 4], ['block', 2]], sz: [0.2, 2.2], cl: 0.3, sink: 0.3 },
    _: { n: 1, k: [['boulder', 4], ['block', 1]], sz: [0.25, 2.4], cl: 0.15, sink: 0.3 },
  };

  /** A size drawn from [a, b] (m), smaller ones far commoner (most stones are small), from a number 0..1. */
  const size = (sz, t) => sz[0] + (sz[1] - sz[0]) * Math.pow(t, 2.6);

  // Filter the veins and mineral speckle by pixel footprint at grazing angles.
  // p is in metres, h is above mean sea level (large positive on dry land).
  const finishGLSL = (noise) => `
vec3 stoneFinish(vec3 base,vec3 p,float h,float wet){
  float scale=length(fwidth(p));
  if(scale>.14)return base;
  float fault=${noise}(p*1.7),grain=${noise}(p*34.);
  float s=dot(p,vec3(1.31,.68,-.74))+.48*fault+.035*grain;
  float thin=1.-smoothstep(.006,.025+scale,abs(fract(s)-.5));
  float detail=1.-smoothstep(.005,.045,scale);
  base*=1.+detail*(grain-.5)*.31;
  base=mix(base,vec3(.79,.77,.71),detail*thin*.42*smoothstep(.38,.74,fault));
  float wrack=1.-smoothstep(-.16,.38,h+.24*(fault-.5));
  base=mix(base,vec3(.12,.15,.065),wet*wrack*smoothstep(.31,.7,grain*.4+fault*.6)*.69);
  float shells=smoothstep(.22,.53,h)*(1.-smoothstep(.64,1.15,h));
  return mix(base,vec3(.74,.72,.63),detail*shells*smoothstep(.73,.87,grain)*.78);
}`;
  return { KINDS, OPEN, make, site, size, noise3, finishGLSL };
});
