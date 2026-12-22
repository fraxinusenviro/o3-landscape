/* OZONE — the forest floor (classic script after grass.js; shares the explorer's globals).
 *
 * Merged from the Groundcover Lab (V2.5), a standalone study of one 20 × 20 m woodland plot. What came over is its
 * ecology of the floor and its contact detail, rebuilt on OZONE's own data and renderer; its trees, lighting and atmosphere
 * did not (OZONE has its own), nor its photographic GLBs (the scanned ferns, grasses and stones of library/ stand in for them).
 *
 * THE SUBSTRATE FIELD  A raster over the square (about 0.6 m cells) of what the forest floor is made of at each point:
 *                  needle litter, leaf litter, damp fern ground and moss, as shares that add up to one, and with them how much
 *                  the point is forest floor at all, how far it is from a trail or road edge, how close it is to wood and how
 *                  wet it is. It is worked out from what is really in the scene, as the Lab worked it out from its plot:
 *                   - canopy: every tree's crown shades the ground round its stem and drops its litter there; a conifer drops
 *                     needles, a broadleaf leaves. A stand of spruce has a floor of needles, a stand of maple one of leaves,
 *                     and a mixed stand both, in patches under the trees that made them;
 *                   - wood: moss gathers round stems, along fallen logs, on and round stumps and stones;
 *                   - water: the wetness model (WEI), mapped wet ground and the channels' banks, plus hollows (concave ground
 *                     collects water) and less on slopes (it drains);
 *                   - trails and roads: the floor wears to grit at their edges, the edge wandering a little.
 *                  The weights are the Lab's (floor.js substrateField): dry litter where it is dry and the more so under
 *                  conifers; ferns in a band of moist ground (not wet, not dry) away from wood; moss with wetness, wood and shade.
 * WHAT USES IT     The ground (the terrain shader tints the forest floor by it: needles, leaves, damp duff, moss, grit); the
 *                  ground plants of the forest (app.js buildForest: ferns gather in the damp pockets, in colonies, moss round
 *                  wood and in wet hollows, grass thins on needle litter); and the floor detail below. Show the substrate field
 *                  draws it over the ground: amber needle litter, tan leaf litter, blue damp fern ground, green moss.
 * FLOOR DETAIL     Close to the viewer the floor is drawn in three dimensions: curled fallen leaves, drifts of needles, mats of
 *                  feather moss, twigs and, at trail edges, grit — each a small patch (≈ 30 cm) of a few dozen triangles, made
 *                  here (not loaded), as the Lab's floor meshes were. No geometry is stored. As the painted grass, each frame
 *                  draws rings of cells fixed to the ground round the viewer (≈ 0.3 m cells to 9 m, 0.6 m to 22 m) in tiles;
 *                  the vertex shader decides from a hash of the cell and the substrate field whether a patch of each kind lies
 *                  there, turns it and sizes it, colours it (leaves by the season, older ones darker) and stands it on the
 *                  terrain mesh's own heights, out of still water. They take the sun's shadows and the haze, and do not cast
 *                  shadows of their own (the Lab's choice too: contact shading under them instead).
 *
 * The core (the field, the weights, the patch meshes) is pure and tested (test/groundcover.test.js); the rest needs the explorer. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneGroundcover = m;
})(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // A small hash noise (−1 … 1) for the irregular edges and moss drift: deterministic, no tables.
  const h2 = (i, j) => { let n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  function vnoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }

  /* ---------------------------------------------------------------- the weights (the Lab's substrateField)
   * m: moisture 0..1 · slope: rise over run · hollow: how much the point lies below its surroundings, already in moisture units
   * shade: canopy over it (sum of crowns, ~0..2) · needles: the conifer part of that · wood: closeness to wood 0..1 · drift: −1..1
   * Returns [dry, damp, moss] (adding to 1) and the wetness used. */
  function weights(m, slope, hollow, shade, needles, wood, drift) {
    const wet = clamp(m + 0.20 * Math.min(1, shade) + hollow - 0.41 * slope, 0, 1);
    const dry = Math.pow(0.16 + 1.21 * (1 - wet) * (0.50 + Math.min(1, needles) * 0.65), 1.46);
    const fern = Math.pow(0.13 + 1.05 * Math.exp(-((wet - 0.71) ** 2) / 0.042) * (1 - 0.77 * wood), 1.46);
    const moss = Math.pow(Math.max(0.08, 0.13 + 0.48 * wet + 0.81 * wood + 0.16 * shade + 0.20 * drift), 1.46);
    const t = dry + fern + moss;
    return { dry: dry / t, damp: fern / t, moss: moss / t, wet };
  }
  // The worn edge of a trail or road: 0 on its bed, 1 a metre or so out; `d` is metres from the edge (negative on the bed).
  const shoulderOf = (d, x, z) => smooth(-0.35, 0.75, d + 0.095 * Math.sin(x * 2.1 + z * 1.0) + 0.075 * Math.sin(z * 1.7 - x * 1.3) + 0.13 * Math.sin(z * 0.63));

  /* ---------------------------------------------------------------- the field */
  // Cells about `cell` metres, at most `max` a side.
  function makeField(width, depth, cell = 0.6, max = 1400) {
    const nx = clamp(Math.ceil(width / cell), 16, max), nz = clamp(Math.ceil(depth / cell), 16, max), L = nx * nz;
    return { width, depth, nx, nz, cx: width / nx, cz: depth / nz, shade: new Float32Array(L), needles: new Float32Array(L), broad: new Float32Array(L), wood: new Float32Array(L),
      base: null, a: new Uint8Array(L * 4), b: new Uint8Array(L * 4), trees: 0, logs: 0, rev: 0 };
  }
  const cellX = (F, i) => ((i + 0.5) / F.nx - 0.5) * F.width, cellZ = (F, j) => ((j + 0.5) / F.nz - 0.5) * F.depth;
  // Visit the cells within r of (x, z): f(k, d², x, z).
  function around(F, x, z, r, f) {
    const i0 = Math.max(0, Math.floor((x - r) / F.cx + F.nx / 2)), i1 = Math.min(F.nx - 1, Math.floor((x + r) / F.cx + F.nx / 2));
    const j0 = Math.max(0, Math.floor((z - r) / F.cz + F.nz / 2)), j1 = Math.min(F.nz - 1, Math.floor((z + r) / F.cz + F.nz / 2)), r2 = r * r;
    for (let j = j0; j <= j1; j++) { const cz = cellZ(F, j), dz = cz - z; for (let i = i0; i <= i1; i++) { const cx = cellX(F, i), dx = cx - x, d2 = dx * dx + dz * dz; if (d2 <= r2) f(j * F.nx + i, d2, cx, cz); } }
  }
  /** Trees: a flat list [x, z, height, conifer 0|1, …]. Each crown shades the ground about its stem (a Gaussian a little wider
   *  than the crown) and drops its litter there; the stem's foot gathers moss (wood). Replaces what was splatted before. */
  function splatTrees(F, list) {
    F.shade.fill(0); F.needles.fill(0); F.broad.fill(0); F.wood.fill(0); F.trees = 0;
    const ex = new Float32Array(64), ez = new Float32Array(64);
    for (let q = 0; q + 3 < list.length; q += 4) {
      const x = list[q], z = list[q + 1], h = list[q + 2], con = list[q + 3]; if (!(h > 0.8)) continue;
      const rc = clamp(0.21 * h, 0.7, 5.5), s2 = 1.25 * rc * rc + 0.5, k = 0.52 * clamp(h / 8, 0.25, 1) * 1.4, foot = clamp(0.45 + 0.035 * h, 0.5, 1.4), f2 = foot * foot * 2.2, wk = 0.9 * clamp(h / 6, 0.3, 1);
      const R = Math.sqrt(s2) * 2;
      // the crown's Gaussian is separable: one row of factors across, one down
      const i0 = Math.max(0, Math.floor((x - R) / F.cx + F.nx / 2)), i1 = Math.min(F.nx - 1, Math.floor((x + R) / F.cx + F.nx / 2), i0 + 63);
      const j0 = Math.max(0, Math.floor((z - R) / F.cz + F.nz / 2)), j1 = Math.min(F.nz - 1, Math.floor((z + R) / F.cz + F.nz / 2), j0 + 63);
      for (let i = i0; i <= i1; i++) { const d = cellX(F, i) - x; ex[i - i0] = Math.exp(-d * d / s2); }
      for (let j = j0; j <= j1; j++) { const d = cellZ(F, j) - z; ez[j - j0] = Math.exp(-d * d / s2); }
      const T = con ? F.needles : F.broad;
      for (let j = j0; j <= j1; j++) { const dz = cellZ(F, j) - z, fz = ez[j - j0] * k, row = j * F.nx;
        for (let i = i0; i <= i1; i++) { const c = row + i, s = ex[i - i0] * fz; if (s < 0.004) continue; T[c] += s;
          const dx = cellX(F, i) - x, d2 = dx * dx + dz * dz; if (d2 < f2) { const v = (1 - smooth(0.12, foot, Math.sqrt(d2))) * wk; if (v > F.wood[c]) F.wood[c] = v; } } }
      F.trees++;
    }
    for (let c = 0; c < F.shade.length; c++) F.shade[c] = (F.needles[c] + F.broad[c]) / 1.4;
    F.rev++;
  }
  /** Wood on the ground: a flat list [x, z, kind (0 log, 1 stump, 2 stone, 3 standing dead), size, yaw, …]. A log is its length
   *  (along its yaw, as the vegetation shader turns it), a stump its height, a stone its diameter. Moss gathers along and round it. */
  function splatWood(F, list) {
    F.logs = 0;
    for (let q = 0; q + 4 < list.length; q += 5) {
      const x = list[q], z = list[q + 1], kind = list[q + 2], s = list[q + 3], yaw = list[q + 4]; if (!(s > 0)) continue;
      if (kind === 0) { // a fallen log: the distance from its axis (a capsule), moss to ~0.7 m out from its side
        const half = s / 2, ca = Math.cos(yaw), sa = Math.sin(yaw), rad = clamp(0.015 * s, 0.08, 0.35), reach = rad + 0.55;
        around(F, x, z, half + reach + 0.6, (c, d2, cx, cz) => { const dx = cx - x, dz = cz - z, al = dx * ca + dz * sa, ac = -dx * sa + dz * ca, d = Math.hypot(Math.max(0, Math.abs(al) - half), ac);
          if (d < reach + 0.6) F.wood[c] = Math.max(F.wood[c], 1 - smooth(rad * 0.6, reach, d)); });
      } else { // a stump, a stone (half of it above ground) or a standing dead stem: moss on its skirt, ~0.6 m out
        const r = kind === 1 ? clamp(0.35 * s, 0.15, 0.5) : kind === 2 ? 0.45 * s : clamp(0.012 * s, 0.12, 0.45), reach = r + 0.6;
        around(F, x, z, reach + 0.5, (c, d2) => { F.wood[c] = Math.max(F.wood[c], (1 - smooth(r * 0.9, reach, Math.sqrt(d2))) * (kind === 2 ? 0.85 : 0.95)); }); }
      F.logs++;
    }
    F.rev++;
  }
  /** What does not change with the trees: moisture, slope and hollows, whether a point can be floor at all (not water, not a road
   *  bed or a roof) and how far it is from a trail or road edge. env: { height(x,z), wet(x,z) 0..1, path(x,z) metres from the
   *  nearest trail or road edge (negative on it; omit for none), blocked(x,z) true on water, roofs and hard ground,
   *  canopy(x,z) 0..1 and conifer(x,z) 0..1 — the canopy where no trees are given (a canopy height model, the land model) }. */
  function newBase(F, env) {
    const L = F.nx * F.nz;
    F.base = { env, done: new Uint8Array(L), m: new Float32Array(L), slope: new Float32Array(L), hollow: new Float32Array(L), shoulder: new Float32Array(L), open: new Uint8Array(L), can: new Float32Array(L), con: new Float32Array(L), drift: new Float32Array(L), mix: new Float32Array(L), rows: 0 };
    return F.base;
  }
  // One cell of the base, worked out the first time it is wanted.
  function baseCell(F, k) {
    const B = F.base; if (B.done[k]) return; B.done[k] = 1;
    const env = B.env, i = k % F.nx, j = (k / F.nx) | 0, x = cellX(F, i), z = cellZ(F, j);
    if (env.blocked && env.blocked(x, z)) { B.open[k] = 0; return; } B.open[k] = 1;
    const H = env.height, e = 1.6, far = 4.5, h0 = H(x, z), hx0 = H(x - e, z), hx1 = H(x + e, z), hz0 = H(x, z - e), hz1 = H(x, z + e);
    B.slope[k] = Math.hypot(hx1 - hx0, hz1 - hz0) / (2 * e);
    // hollows: below the mean of the ground 1.6 m and 4.5 m round; 25 cm down reads as about +0.2 of moisture
    const ring = (hx0 + hx1 + hz0 + hz1) / 4, ring2 = (H(x - far, z) + H(x + far, z) + H(x, z - far) + H(x, z + far)) / 4;
    B.hollow[k] = clamp(((ring - h0) * 0.6 + (ring2 - h0) * 0.4) * 0.8, -0.18, 0.26);
    B.m[k] = clamp(env.wet ? env.wet(x, z) : 0.4, 0, 1);
    B.shoulder[k] = env.path ? shoulderOf(env.path(x, z), x, z) : 1;
    if (env.canopy) { B.can[k] = clamp(env.canopy(x, z), 0, 1); B.con[k] = env.conifer ? clamp(env.conifer(x, z), 0, 1) : 0.5; }
    B.drift[k] = Math.sin(x * 0.65 - z * 0.32) * Math.cos(z * 0.59) * 0.6 + vnoise(x * 0.09 + 7.1, z * 0.09 - 3.3) * 0.4;
    B.mix[k] = 0.18 * vnoise(x * 0.35 - 2.1, z * 0.35 + 5.7);
  }
  /** What does not change with the trees: moisture, slope and hollows, whether a point can be floor at all (not water, not a road
   *  bed or a roof) and how far it is from a trail or road edge. env: { height(x,z), wet(x,z) 0..1, path(x,z) metres from the
   *  nearest trail or road edge (negative on it; omit for none), blocked(x,z) true on water, roofs and hard ground,
   *  canopy(x,z) 0..1 and conifer(x,z) 0..1 — the canopy where no trees are given (a canopy height model, the land model) }.
   *  Rows j0..j1 (all by default); a new env starts a new base. Cells already worked out (by probe) are kept. */
  function setBase(F, env, j0 = 0, j1 = F.nz - 1) {
    if (!F.base || F.base.env !== env) newBase(F, env);
    for (let k = j0 * F.nx, k1 = (j1 + 1) * F.nx; k < k1; k++) baseCell(F, k);
    if (j1 >= F.nz - 1) F.rev++;
  }
  // Moisture from the wetness index: upland (WEI ≈ 0.1–0.2) is dry-to-fresh floor (litter), moist ground (≈ 0.4–0.6) the band
  // where ferns peak once the canopy's shade is added, wet ground (> 0.8) moss and sphagnum.
  const moistureOf = (wei) => clamp(0.12 + 0.85 * wei, 0, 1);
  /** The field as two RGBA8 rasters (row 0 to the north, as the square): a = needle litter, leaf litter, damp fern ground, moss
   *  (shares adding to 255); b = forest floor (how much this is forest floor at all), shoulder, wood, wetness. */
  // One cell's substrate: [needle, leaf, damp, moss, floor, wood, wet] (0..1), or null where it cannot be floor.
  function cellSubstrate(F, k, out) {
    const B = F.base; baseCell(F, k); if (!B.open[k]) return null;
    // where no trees are given (plant communities, the LiDAR cloud), the canopy model stands in for their crowns
    let shade = F.shade[k], nd = F.needles[k], bd = F.broad[k];
    if (F.trees === 0 && B.can[k] > 0) { shade = B.can[k] * 0.9; nd = shade * B.con[k] * 1.4; bd = shade * (1 - B.con[k]) * 1.4; }
    const wd = F.wood[k], w = weights(moistureOf(B.m[k]), B.slope[k], B.hollow[k], shade, nd / 1.4, wd, B.drift[k]);
    // the litter's own patchiness: under a mixed canopy, needles and leaves lie in drifts rather than evenly mixed
    const nsh = clamp((nd + bd > 1e-4 ? nd / (nd + bd) : 0.5) + B.mix[k], 0, 1);
    out[0] = w.dry * nsh; out[1] = w.dry - out[0]; out[2] = w.damp; out[3] = w.moss;
    // forest floor: under or near crowns, and thin on steep rock
    out[4] = smooth(0.06, 0.42, shade) * smooth(0.95, 0.55, B.slope[k]); out[5] = clamp(wd, 0, 1); out[6] = w.wet;
    return out;
  }
  /** The field as two RGBA8 rasters (row 0 to the north, as the square): a = needle litter, leaf litter, damp fern ground, moss
   *  (shares adding to 255); b = forest floor (how much this is forest floor at all), shoulder, wood, wetness. Rows j0..j1. */
  function compose(F, j0 = 0, j1 = F.nz - 1) {
    const B = F.base; if (!B) throw new Error('setBase first');
    const a = F.a, b = F.b, s = new Float32Array(7);
    for (let k = j0 * F.nx, k1 = (j1 + 1) * F.nx; k < k1; k++) {
      const o = k * 4;
      if (!cellSubstrate(F, k, s)) { a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0; b[o] = b[o + 1] = b[o + 2] = b[o + 3] = 0; continue; }
      const r = Math.round(s[0] * 255), g = Math.round(s[1] * 255), bl = Math.round(s[2] * 255); a[o] = r; a[o + 1] = g; a[o + 2] = bl; a[o + 3] = Math.max(0, 255 - r - g - bl);
      b[o] = Math.round(s[4] * 255); b[o + 1] = Math.round(B.shoulder[k] * 255); b[o + 2] = Math.round(s[5] * 255); b[o + 3] = Math.round(s[6] * 255);
    }
    if (j1 >= F.nz - 1) F.rev++; return F;
  }
  /** The substrate at the cell holding a point, worked out on the spot (no compose needed): as sample(), or null off the floor. */
  function probe(F, x, z) {
    if (!F.base) return null; const i = clamp(Math.floor((x / F.width + 0.5) * F.nx), 0, F.nx - 1), j = clamp(Math.floor((z / F.depth + 0.5) * F.nz), 0, F.nz - 1), k = j * F.nx + i;
    const s = cellSubstrate(F, k, F.probeOut || (F.probeOut = new Float32Array(7))); if (!s) return null;
    return { needle: s[0], leaf: s[1], damp: s[2], moss: s[3], floor: s[4], shoulder: F.base.shoulder[k], wood: s[5], wet: s[6] };
  }
  /** The field at a point (bilinear): { needle, leaf, damp, moss, floor, shoulder, wood, wet }, all 0..1. */
  function sample(F, x, z) {
    const fx = clamp((x / F.width + 0.5) * F.nx - 0.5, 0, F.nx - 1.0001), fz = clamp((z / F.depth + 0.5) * F.nz - 0.5, 0, F.nz - 1.0001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k00 = (j * F.nx + i) * 4, k10 = k00 + 4, k01 = k00 + F.nx * 4, k11 = k01 + 4, at = (A, c) => ((A[k00 + c] * (1 - u) + A[k10 + c] * u) * (1 - v) + (A[k01 + c] * (1 - u) + A[k11 + c] * u) * v) / 255;
    return { needle: at(F.a, 0), leaf: at(F.a, 1), damp: at(F.a, 2), moss: at(F.a, 3), floor: at(F.b, 0), shoulder: at(F.b, 1), wood: at(F.b, 2), wet: at(F.b, 3) };
  }
  /** How the ground plants of the forest follow the floor (app.js): a multiplier on each one's chance at a point, 1 off the floor. */
  function plantBias(s, name) {
    if (!s || s.floor <= 0.02) return 1; const f = s.floor, mix = (v) => 1 + (v - 1) * f;
    switch (name) {
      case 'fern': return mix(0.25 + 2.6 * s.damp);
      case 'tallfern': return mix(0.35 + 2.2 * s.damp + 0.5 * s.wet);
      case 'moss': return mix(0.25 + 2.4 * s.moss + 0.8 * s.wood);
      case 'grass': return mix(0.35 + 1.1 * s.leaf + 0.5 * s.damp) * (0.4 + 0.6 * s.shoulder);
      case 'forb': return mix(0.5 + 0.9 * (s.leaf + s.moss) + 0.4 * s.needle * (1 - s.wet));
      default: return 1;
    }
  }

  /* ---------------------------------------------------------------- the floor patches (the Lab's build_floor.py, made here)
   * Each kind is a patch about 0.3 m across at unit scale, as indexed triangles. A vertex is 8 floats: position xyz, normal xyz,
   * shade (vertex brightness, 0..1.3), and a per-piece random 0..1 (which leaf, which needle) the shader colours by. */
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function Mesh() { this.v = []; this.i = []; }
  Mesh.prototype.add = function (p, n, shade, piece) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], shade, piece); return this.v.length / 8 - 1; };
  // A blade from start to end, `width` across along `span`, arched off its plane (the Lab's Mesh.frond): 6 vertices, 4 triangles.
  Mesh.prototype.frond = function (s, e, span, width, shade, piece, arch) {
    const ax = [e[0] - s[0], e[1] - s[1], e[2] - s[2]], L = Math.hypot(...ax); let n = norm(cross(ax, span)); if (n[1] < 0) n = n.map((v) => -v);
    const f = this.v.length / 8;
    for (const [t, spread] of [[0, 0.68], [0.51, 1], [1, 0.49]]) {
      const lift = arch * L * Math.sin(Math.PI * t), m = [s[0] + ax[0] * t + n[0] * lift, s[1] + ax[1] * t + n[1] * lift, s[2] + ax[2] * t + n[2] * lift];
      for (const sg of [-1, 1]) this.add([m[0] + span[0] * 0.5 * sg * width * spread, m[1] + span[1] * 0.5 * sg * width * spread, m[2] + span[2] * 0.5 * sg * width * spread], n, shade * (0.85 + 0.15 * t), piece);
    }
    this.i.push(f, f + 1, f + 2, f + 1, f + 3, f + 2, f + 2, f + 3, f + 4, f + 3, f + 5, f + 4);
  };
  // A fallen leaf: an ovate blade, cupped (its edges curl up) and a little twisted — 10 vertices, 8 triangles.
  Mesh.prototype.leaf = function (c, dir, len, wid, cup, shade, piece) {
    const side = [-dir[2], 0, dir[0]], f = this.v.length / 8, up = [0, 1, 0];
    const rows = [[0, 0], [0.18, 0.62], [0.42, 1], [0.7, 0.78], [1, 0]];
    for (const [t, w] of rows) {
      const along = (t - 0.35) * len, mid = [c[0] + dir[0] * along, c[1] + cup * 0.35 * Math.sin(Math.PI * t), c[2] + dir[2] * along];
      for (const sg of [-1, 1]) { const off = sg * w * wid * 0.5, lift = cup * w * w; this.add([mid[0] + side[0] * off, mid[1] + lift, mid[2] + side[2] * off], norm([-side[0] * sg * cup * 2, 1, -side[2] * sg * cup * 2]), shade * (0.8 + 0.2 * w), piece); }
    }
    for (let r = 0; r < rows.length - 1; r++) { const a = f + r * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    void up;
  };
  const TAU = Math.PI * 2, U = (r, a, b) => a + (b - a) * r();
  const PATCHES = {
    // curled broadleaf litter: eleven leaves of 5–12 cm, some on others
    leaves: () => { const r = rng(113), M = new Mesh();
      for (let n = 0; n < 11; n++) { const a = U(r, 0, TAU), dir = [Math.cos(a), 0, Math.sin(a)], len = U(r, 0.05, 0.12);
        M.leaf([U(r, -0.13, 0.13), U(r, 0.004, 0.022) + n * 0.0016, U(r, -0.13, 0.13)], dir, len, len * U(r, 0.55, 0.9), U(r, 0.004, 0.02), U(r, 0.77, 1.09), r()); }
      return M; },
    // a drift of fallen needles: thirty-six fine blades, lying almost flat
    needles: () => { const r = rng(318), M = new Mesh();
      for (let n = 0; n < 36; n++) { const a = U(r, 0, TAU), rad = Math.sqrt(r()) * 0.24, o = [Math.cos(a) * rad, U(r, 0.003, 0.012), Math.sin(a) * rad], yaw = a + U(r, -2.1, 2.1), L = U(r, 0.027, 0.082);
        const e = [o[0] + Math.cos(yaw) * L, o[1] + U(r, 0.0005, 0.01), o[2] + Math.sin(yaw) * L]; M.frond(o, e, [-Math.sin(yaw), 0, Math.cos(yaw)], U(r, 0.0022, 0.0045), U(r, 0.68, 1.26), r(), 0.05); }
      return M; },
    // a mat of feather moss: sprigs with side shoots, a low cushion
    moss: () => { const r = rng(1197), M = new Mesh();
      for (let n = 0; n < 30; n++) { const a = U(r, 0, TAU), rad = Math.sqrt(r()) * 0.2, o = [Math.cos(a) * rad, U(r, 0.004, 0.016) * (1 - rad * 2.5), Math.sin(a) * rad], yaw = a + U(r, -2.1, 2.1), L = U(r, 0.043, 0.1), w = U(r, 0.012, 0.026);
        const e = [o[0] + Math.cos(yaw) * L, o[1] + U(r, 0.008, 0.03) * (1 - rad * 2), o[2] + Math.sin(yaw) * L], bl = [-Math.sin(yaw), 0, Math.cos(yaw)], sh = U(r, 0.68, 1.26), pc = r();
        M.frond(o, e, bl, w, sh, pc, 0.14);
        for (let s = 0; s < 2; s++) { const t = 0.31 + s * 0.28, p = [e[0] * t + o[0] * (1 - t), e[1] * t + o[1] * (1 - t), e[2] * t + o[2] * (1 - t)], sgn = s ? 1 : -1;
          M.frond(p, [p[0] + bl[0] * w * 2.2 * sgn, p[1] + 0.008, p[2] + bl[2] * w * 2.2 * sgn], [Math.cos(a), 0, Math.sin(a)], w * 0.57, sh * U(r, 0.9, 1.19), pc, 0.18); } }
      return M; },
    // twigs: three thin, kinked sticks of 10–30 cm
    twigs: () => { const r = rng(733), M = new Mesh();
      for (let n = 0; n < 3; n++) { const a = U(r, 0, TAU); let p = [U(r, -0.08, 0.08), 0.012, U(r, -0.08, 0.08)]; const segs = 3, L = U(r, 0.1, 0.3) / segs; let yaw = a;
        for (let s = 0; s < segs; s++) { yaw += U(r, -0.5, 0.5); const e = [p[0] + Math.cos(yaw) * L, 0.008 + U(r, 0, 0.012), p[2] + Math.sin(yaw) * L], w = U(r, 0.006, 0.012) * (1 - s * 0.2);
          M.frond(p, e, [-Math.sin(yaw), 0, Math.cos(yaw)], w, U(r, 0.75, 1.1), 0.5 + n * 0.1, 0.02); M.frond(p, e, [0, 1, 0], w, U(r, 0.6, 0.9), 0.5 + n * 0.1, 0); p = e; } }
      return M; },
    // Embedded skirts and chipped shoulders catch light independently of the crown.
    grit: () => {
      const r = rng(942), M = new Mesh();
      for (let n = 0; n < 7; n++) {
        const x = U(r, -.14, .14), z = U(r, -.14, .14), radius = U(r, .016, .056);
        const h = radius * U(r, .42, .82), shade = U(r, .75, 1.23), piece = r();
        const base = [], rim = [], cap = [x + .14 * radius, h, z - .12 * radius];
        for (let i = 0; i < 5; i++) {
          const angle = (i + .23 * piece) * TAU / 5;
          const dx = Math.cos(angle) * radius * U(r, .78, 1.2), dz = Math.sin(angle) * radius * U(r, .68, 1);
          base.push([x + dx, -.009, z + dz]);
          rim.push([x + .72 * dx, h * U(r, .48, .78), z + .72 * dz]);
        }
        function facet(a, b, c) {
          const normal = norm(cross(b.map((v,i) => v-a[i]), c.map((v,i) => v-a[i])));
          for (const point of [a,b,c]) M.i.push(M.add(point, normal, shade * (point[1] < 0 ? .54 : 1), piece));
        }
        for (let i = 0; i < 5; i++) {
          const j = (i + 1) % 5;
          facet(base[i], rim[i], rim[j]); facet(base[i], rim[j], base[j]); facet(rim[i], cap, rim[j]);
        }
      }
      return M;
    },
  };

  /* ---------------------------------------------------------------- the understorey (the Groundcover Lab 1.8's species, made here)
   * Low plants of the Acadian forest floor, each a small patch of several plants: bunchberry, wood sorrel, New York fern, wood fern
   * and sedge. Their vertices' piece is a part (0 leaf or frond, 1 stem, 2 flower or bract, 3 berry) plus a random 0..1, so the
   * shader can colour by part and show flowers and berries only in their season. */
  // A strip through the points `P`, `W[i]` wide across `Sd[i]`: two vertices a point, two triangles a segment.
  Mesh.prototype.strip = function (P, Sd, W, shade, piece) {
    const f = this.v.length / 8, n = P.length;
    for (let q = 0; q < n; q++) {
      const a = P[Math.max(0, q - 1)], b = P[Math.min(n - 1, q + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      let nn = norm(cross(Sd[q], t)); if (nn[1] < 0) nn = nn.map((v) => -v);
      for (const sg of [-1, 1]) this.add([P[q][0] + Sd[q][0] * W[q] * 0.5 * sg, P[q][1] + Sd[q][1] * W[q] * 0.5 * sg, P[q][2] + Sd[q][2] * W[q] * 0.5 * sg], norm(nn.map((x,k)=>x-.28*sg*Sd[q][k])), shade * (0.76 + 0.24 * q / (n - 1)), piece);
    }
    for (let q = 0; q < n - 1; q++) { const a = f + q * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  // Each pinna has a folded ridge, an asymmetric tip and gaps to
  // adjacent pinnae. P follows the parent frond's arch.
  Mesh.prototype.pinnae = function (P, side, n, wid, shade, piece) {
    const at = (t) => { const x = t * (P.length - 1), q = Math.min(P.length - 2, Math.floor(x)), u = x - q; return [0, 1, 2].map((k) => P[q][k] + (P[q + 1][k] - P[q][k]) * u); };
    for (const sg of [-1, 1]) {
      for (let q = 0; q < n; q++) {
        const t0 = (q+.11) / n, t1 = (q+.89) / n, tm = (t0 + t1) / 2, a = at(t0), b = at(t1), m = at(Math.min(1, tm + 0.6 / n)), w = wid(tm);
        if (w < 0.002) continue;
        const tip = [m[0] + side[0] * w * sg, m[1] + side[1] * w * sg - w * 0.18, m[2] + side[2] * w * sg];
        let nn = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [tip[0] - a[0], tip[1] - a[1], tip[2] - a[2]])); if (nn[1] < 0) nn = nn.map((v) => -v);
        const mid = at(tm), rib = mid.map((x,k)=>x+.39*(tip[k]-x)+.07*w*nn[k]);
        const f = this.v.length / 8;
        this.add(a, norm(nn.map((x,k)=>x-.21*side[k]*sg)), shade*.77, piece);
        this.add(tip, norm(nn.map((x,k)=>x+.34*side[k]*sg)), shade*(.98+.1*tm), piece);
        this.add(b, nn, shade*.88, piece);
        this.add(rib, nn, shade*1.13, piece);
        this.i.push(f,f+1,f+3, f+3,f+1,f+2, f+2,f,f+3);
      }
    }
  };
  // A small berry: an octahedron, `r` across.
  Mesh.prototype.berry = function (c, r, shade, piece) {
    const f = this.v.length / 8, D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const d of D) this.add([c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r], d, shade * (0.75 + 0.35 * (d[1] + 1) / 2), piece);
    for (const [a, b] of [[0, 4], [4, 1], [1, 5], [5, 0]]) this.i.push(f + 2, f + a, f + b, f + 3, f + b, f + a);
  };
  // A leaf from its base `o` along `dir` (unit, any direction), `side` across: an outline of [t, width] rows, cupped along the midrib
  // and drooping at the tip.
  Mesh.prototype.blade = function (o, dir, side, len, wid, rows, cup, droop, shade, piece) {
    let up = norm(cross(side, dir)); if (up[1] < 0) up = up.map((v) => -v);
    const f = this.v.length / 8;
    for (const [t, w] of rows) {
      const d = droop * len * t * t, mid = [o[0] + dir[0] * len * t, o[1] + dir[1] * len * t - d, o[2] + dir[2] * len * t];
      for (const sg of [-1,0,1]) {
        const off=sg*w*wid*.5, lift=cup*w*w*wid*Math.abs(sg);
        const p=mid.map((x,k)=>x+side[k]*off+up[k]*lift);
        const n=norm(up.map((x,k)=>x-side[k]*sg*cup*2+dir[k]*droop*t*2));
        this.add(p,n,shade*(.78+.22*w)*(sg?1:1.10),piece);
      }
    }
    for (let r=0;r<rows.length-1;r++) for(let s=0;s<2;s++){
      const a=f+r*3+s;
      if(rows[r][1])this.i.push(a,a+1,a+3);
      if(rows[r+1][1])this.i.push(a+1,a+4,a+3);
    }
  };
  const OVATE = [[0, 0], [0.16, 0.5], [0.42, 1], [0.72, 0.78], [1, 0]], OBCORDATE = [[0, 0], [0.35, 0.62], [0.7, 1], [1, 0.72]], PETAL = [[0, 0], [0.5, 1], [1, 0.4]];
  const dirOf = (a, rise) => norm([Math.cos(a), rise, Math.sin(a)]), sideOf = (a) => [-Math.sin(a), 0, Math.cos(a)];
  // A stem from `o`, `h` high, leaning `lean` towards `a`: a thin cross of two strips, three segments.
  const stem = (M, o, h, lean, a, w, piece) => { const P = [0, 1, 2, 3].map((q) => { const t = q / 3; return [o[0] + Math.cos(a) * lean * h * t * t, o[1] + h * t, o[2] + Math.sin(a) * lean * h * t * t]; });
    M.strip(P, P.map(() => sideOf(a)), P.map(() => w), 0.8, piece); M.strip(P, P.map(() => [Math.cos(a), 0, Math.sin(a)]), P.map(() => w), 0.75, piece); return P[3]; };
  Object.assign(PATCHES, {
    // bunchberry (Cornus canadensis): five shoots 7–15 cm tall, each a whorl of four (sometimes six) leaves held flat; some shoots with
    // the four white bracts of the flower, others with a tight bunch of red berries
    bunchberry: () => { const r = rng(5101), M = new Mesh();
      for (let n = 0; n < 5; n++) { const a0 = U(r, 0, TAU), rad = Math.sqrt(r()) * 0.17, o = [Math.cos(a0) * rad, 0, Math.sin(a0) * rad], h = U(r, 0.07, 0.15), pc = r();
        const top = stem(M, o, h, U(r, 0, 0.25), U(r, 0, TAU), 0.004, 1 + pc * 0.99), six = r() < 0.4 ? 6 : 4, tw = U(r, 0, TAU);
        for (let q = 0; q < six; q++) { const a = tw + q * TAU / six + U(r, -0.15, 0.15), small = six === 6 && q % 3 === 2, L = U(r, 0.045, 0.07) * (small ? 0.6 : 1);
          M.blade(top, dirOf(a, U(r, 0.05, 0.25)), sideOf(a), L, L * U(r, 0.5, 0.62), OVATE, 0.12, 0.25, U(r, 0.85, 1.1), r() * 0.99); }
        const show = r();
        if (show < 0.45) { const c = [top[0], top[1] + 0.012, top[2]]; // the flower: four white bracts round a green-yellow centre
          for (let q = 0; q < 4; q++) { const a = tw + 0.4 + q * TAU / 4; M.blade(c, dirOf(a, 0.15), sideOf(a), 0.017, 0.012, OVATE, 0.15, 0.1, 1.15, 2 + r() * 0.99); }
          M.berry([c[0], c[1] + 0.002, c[2]], 0.004, 0.9, 2.995);
        } else if (show < 0.85) { for (let q = 0; q < 6; q++) { const a = q * TAU / 5, rr = q ? 0.007 : 0; M.berry([top[0] + Math.cos(a) * rr, top[1] + 0.016 + (q ? 0 : 0.004), top[2] + Math.sin(a) * rr], U(r, 0.0035, 0.005), 1, 3 + r() * 0.99); } }
      }
      return M; },
    // wood sorrel (Oxalis montana): a clump of seven to nine leaves 5–11 cm up on slender stalks, each three heart-shaped leaflets
    // folded a little along the midrib; a few white, pink-veined flowers
    sorrel: () => { const r = rng(5203), M = new Mesh();
      const nl = 7 + Math.floor(r() * 3);
      for (let n = 0; n < nl; n++) { const a0 = U(r, 0, TAU), rad = Math.sqrt(r()) * 0.09, o = [Math.cos(a0) * rad, 0, Math.sin(a0) * rad], h = U(r, 0.05, 0.11), pc = r();
        const top = stem(M, o, h, U(r, 0.15, 0.5), a0, 0.0025, 1 + pc * 0.99), tw = U(r, 0, TAU);
        for (let q = 0; q < 3; q++) { const a = tw + q * TAU / 3, L = U(r, 0.017, 0.026); M.blade(top, dirOf(a, -0.1), sideOf(a), L, L * 1.15, OBCORDATE, 0.35, 0.15, U(r, 0.9, 1.1), r() * 0.99); }
      }
      for (let n = 0; n < 2; n++) { const a0 = U(r, 0, TAU), o = [Math.cos(a0) * 0.05, 0, Math.sin(a0) * 0.05], top = stem(M, o, U(r, 0.07, 0.11), 0.3, a0, 0.002, 1.5), tw = U(r, 0, TAU);
        for (let q = 0; q < 5; q++) { const a = tw + q * TAU / 5; M.blade(top, dirOf(a, 0.6), sideOf(a), 0.011, 0.008, PETAL, 0.2, 0, 1.15, 2 + r() * 0.99); } }
      return M; },
    // New York fern (Thelypteris noveboracensis): fronds 28–50 cm arising one by one along a creeping rhizome, yellow-green, the
    // blade tapering to nothing at both ends — its mark
    nyfern: () => { const r = rng(5307), M = new Mesh(), ra = U(r, 0, TAU), along = [Math.cos(ra), 0, Math.sin(ra)];
      for (let n = 0; n < 6; n++) { const s = (n / 5 - 0.5) * 0.55 + U(r, -0.04, 0.04), o = [along[0] * s + U(r, -0.05, 0.05), 0, along[2] * s + U(r, -0.05, 0.05)];
        const a = (n % 2 ? ra + Math.PI / 2 : ra - Math.PI / 2) + U(r, -0.7, 0.7), L = U(r, 0.28, 0.5), lean = U(r, 0.45, 0.85), out = [Math.cos(a), 0, Math.sin(a)];
        const P = [0, 1, 2, 3, 4, 5].map((q) => { const t = q / 5; return [o[0] + out[0] * L * lean * 0.7 * t, o[1] + L * (t * (1 - lean * 0.22) - 0.22 * lean * t * t * t), o[2] + out[2] * L * lean * 0.7 * t]; });
        M.strip(P, P.map(() => sideOf(a)), P.map((_, q) => 0.004 * (1 - q / 6)), 0.8, 1.3);
        M.pinnae(P.slice(1), sideOf(a), 14, (t) => 0.06 * L * 1.6 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 1.3), U(r, 0.9, 1.1), r() * 0.99);
      }
      return M; },
    // a wood fern (Dryopteris intermedia / carthusiana): a vase of eight to ten fronds 35–60 cm, broadest near the base, dark green
    woodfern: () => { const r = rng(5411), M = new Mesh(), nf = 8 + Math.floor(r() * 3), tw = U(r, 0, TAU);
      for (let n = 0; n < nf; n++) { const a = tw + n * TAU / nf + U(r, -0.25, 0.25), L = U(r, 0.35, 0.6), lean = U(r, 0.55, 0.95), out = [Math.cos(a), 0, Math.sin(a)], o = [out[0] * 0.025, 0, out[2] * 0.025];
        const P = [0, 1, 2, 3, 4, 5].map((q) => { const t = q / 5; return [o[0] + out[0] * L * lean * 0.75 * t, o[1] + L * (t * (1 - lean * 0.2) - 0.3 * lean * t * t * t), o[2] + out[2] * L * lean * 0.75 * t]; });
        M.strip(P, P.map(() => sideOf(a)), P.map((_, q) => 0.005 * (1 - q / 6)), 0.75, 1.4);
        M.pinnae(P.slice(1), sideOf(a), 12, (t) => 0.1 * L * Math.pow(1 - t, 0.8) * smooth(0, 0.1, t), U(r, 0.85, 1.05), r() * 0.99);
      }
      return M; },
    // a sedge tuft (Carex): twenty-odd narrow leaves 18–38 cm, rising and arching over
    sedge: () => { const r = rng(5503), M = new Mesh(), nb = 20 + Math.floor(r() * 7);
      for (let n = 0; n < nb; n++) { const a = U(r, 0, TAU), o = [Math.cos(a) * U(r, 0, 0.03), 0, Math.sin(a) * U(r, 0, 0.03)], L = U(r, 0.18, 0.38), el = U(r, 0.85, 1.4), sag = U(r, 0.35, 0.7), w = U(r, 0.004, 0.0065);
        const P = [0, 1, 2, 3, 4].map((q) => { const t = q / 4; return [o[0] + Math.cos(a) * L * Math.cos(el) * t * 1.2, o[1] + L * (Math.sin(el) * t - sag * t * t), o[2] + Math.sin(a) * L * Math.cos(el) * t * 1.2]; });
        M.strip(P, P.map(() => sideOf(a)), P.map((_, q) => w * (1 - 0.85 * q / 4)), U(r, 0.8, 1.1), r() * 0.99);
      }
      return M; },
  });
  /** How well an understorey plant suits a place on the forest floor, 0..1 (before the clumping and the amount): the Lab's moisture
   *  niches (on the field's wetness, which counts the shade) and what each grows in. s: a sample() of the field. The detail
   *  shader holds the same sums (keep the two together). */
  function understorey(kind, s) {
    if (!s) return 0; const g = (x, c, w) => Math.exp(-(((x - c) / w) ** 2)), wet = s.wet;
    const base = s.floor * smooth(0.25, 0.8, s.shoulder) * (1 - 0.8 * smooth(0.75, 1, s.wood)); // not on the tread, not on the logs
    let v;
    switch (kind) {
      case 'bunchberry': v = g(wet, 0.5, 0.2) * (0.35 + 0.9 * (s.needle + s.moss) + 0.3 * s.leaf); break; // dry-moist conifer and mixed floor
      case 'sorrel': v = g(wet, 0.6, 0.19) * (0.3 + 1.0 * s.needle + 0.6 * s.moss + 0.5 * s.damp); break; // moist, under conifers
      case 'nyfern': v = smooth(0.5, 0.78, wet) * (0.3 + 1.2 * s.leaf + 0.9 * s.damp); break; // damp hardwood and mixed floor, in colonies
      case 'woodfern': v = g(wet, 0.66, 0.2) * (0.3 + 1.5 * s.damp + 0.4 * s.moss); break;
      case 'sedge': v = smooth(0.62, 0.9, wet) * (0.45 + 0.9 * s.damp + 0.4 * s.moss); break; // wet hollows and seeps
      default: return 0;
    }
    return clamp(base * v, 0, 1);
  }
  const PLANTS = ['bunchberry', 'sorrel', 'nyfern', 'woodfern', 'sedge'];
  const KINDS = ['leaves', 'needles', 'moss', 'twigs', 'grit', ...PLANTS];
  function patch(kind) { const M = PATCHES[kind](); return { kind, v: new Float32Array(M.v), i: new Uint16Array(M.i), verts: M.v.length / 8, tris: M.i.length / 3 }; }

  // Designed roads sit above the terrain and have their own crossfall.
  // Sample their final triangles after intersections have been cut out.
  // Store in 8 m bins so a long alignment never needs a full per-frame scan.
  function roadGrit(vertices, indices) {
    const bins = new Map(), random = rng(1879);
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t] * 12, b = indices[t+1] * 12, c = indices[t+2] * 12;
      if (vertices[a+9] !== 0) continue; // travelled way, gravel finish
      const ab = [0,1,2].map(k => vertices[b+k]-vertices[a+k]);
      const ac = [0,1,2].map(k => vertices[c+k]-vertices[a+k]);
      const n = cross(ab,ac);
      if (Math.abs(n[1]) < 1e-6) continue;
      const count = Math.floor(Math.abs(n[1]) * 2.6 + random());
      for (let j = 0; j < count; j++) {
        const r = Math.sqrt(random()), u = r * random(), v = r-u;
        const x = vertices[a]+ab[0]*u+ac[0]*v, y = vertices[a+1]+ab[1]*u+ac[1]*v, z = vertices[a+2]+ab[2]*u+ac[2]*v;
        const key = Math.floor(x/8)+','+Math.floor(z/8);
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(x,y,z,.65+.55*random(),-n[0]/n[1],-n[2]/n[1]);
      }
    }
    return bins;
  }

  return { roadGrit, KINDS, PLANTS, understorey, weights, shoulderOf, moistureOf, makeField, splatTrees, splatWood, setBase, compose, sample, probe, plantBias, patch, smooth, clamp };
});

/* ==================================================================== in the explorer
 * Loaded before app.js: everything here reaches the explorer's globals (S, gl, forestGroups, heightAt …) only when called. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneGroundcover) (function () {
  const C = window.OzoneGroundcover, clamp = C.clamp;
  const FLOOR = { detail: true, ground: true, plants: true, herbs: true, herbAmount: 1, overlay: false, amount: 1, quality: 'medium', field: null, key: null, env: null, job: null, built: -1, fed: -1, ready: false, blocks: null, stats: null, drawn: { draws: 0, patches: 0, ms: 0 } };
  try { const o = JSON.parse(localStorage.getItem('ozone.floor.settings') || '{}'); for (const k of ['detail', 'ground', 'plants', 'herbs', 'herbAmount', 'overlay', 'amount', 'quality']) if (o[k] != null) FLOOR[k] = o[k]; } catch (e) { /* first visit */ }
  if (!['low', 'medium', 'high'].includes(FLOOR.quality)) FLOOR.quality = 'medium';
  const keep = () => { try { localStorage.setItem('ozone.floor.settings', JSON.stringify({ detail: FLOOR.detail, ground: FLOOR.ground, plants: FLOOR.plants, herbs: FLOOR.herbs, herbAmount: FLOOR.herbAmount, overlay: FLOOR.overlay, amount: FLOOR.amount, quality: FLOOR.quality })); } catch (e) { /* no storage */ } };
  const CONIFERS = new Set(['spruce', 'fir', 'bspruce', 'wspruce', 'tamarack', 'pine', 'redpine', 'jackpine', 'hemlock']);
  const CONIFER_VEG = new Set(['rspruce', 'bfir', 'bspruce', 'wspruce', 'tamarack', 'wpine', 'rpine', 'jpine', 'hemlock']);
  const BROAD_SHRUBS = { alder: 1, tallshrub: 1, shrub: 0.6 };

  /* ---------------------------------------------------------------- what the field is read from */
  // What the base depends on: the square, the surface, the water and the land model. A change starts a new base.
  function baseKey() {
    return [S.source, (S.origin || []).join(','), S.width, S.depth, S.ve, typeof terrainMesh !== 'undefined' ? terrainMesh : null, S.hydro, typeof WATER !== 'undefined' ? WATER.level : null, typeof WATER !== 'undefined' ? WATER.mask : null,
      typeof CHAN !== 'undefined' ? CHAN.field : null, typeof LAYERS !== 'undefined' && LAYERS.useVeg ? LAYERS.land : null, S.chm, S.canopy];
  }
  const sameKey = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
  function makeEnv() {
    const demo = S.source === 'demo', H = S.hydro, span = Math.max(1, S.max - S.min), chan = typeof CHAN !== 'undefined' && CHAN.field ? CHAN : null;
    const land = typeof landAt === 'function' ? landAt : null, wd = typeof waterDepthAt === 'function' && typeof WATER !== 'undefined' && WATER.level ? waterDepthAt : null, road = typeof onRoadAt === 'function' ? onRoadAt : null;
    const stand = (x, z) => { const L = land ? land(x, z) : null; return L && L.stand ? L.stand : null; };
    return {
      height: (x, z) => heightAt(x, z),
      wet: (x, z) => { let w = H ? fieldAt(H.wet, x, z) : demo ? (chan ? 0 : Math.exp(-Math.pow((z - riverZ(x)) / 16, 2))) : clamp((S.max - heightAt(x, z)) / span, 0, 1) * 0.5;
        if (chan) { const e = chanEdge(x, z); if (e < 1e8) w = Math.max(w, Math.exp(-Math.max(0, e) / 7) * 0.9); }
        const L = land ? land(x, z) : null; if (L) w = Math.max(w, L.stand && L.stand.wet ? (L.stand.wetness ?? 0.75) : L.wet > 0.5 ? 0.75 : 0);
        return w; },
      path: (x, z) => { let d = 3; if (demo) d = Math.abs(z - trailZ(x)) - 1.2;
        if (road) { if (road(x, z, 0)) return -0.5; if (road(x, z, 1.2)) d = Math.min(d, 0.5); }
        if (land) { const L = land(x, z); if (L && L.road > 0.3) return -0.5; }
        return d; },
      blocked: (x, z) => { if (wd && wd(x, z) > 0.02) return true; if (H && H.water && H.water[gridIndex(x, z)]) return true;
        if (chan) { const zn = chanZone(x, z); if (zn === 1 || zn === 2) return true; } else if (demo && Math.abs(z - riverZ(x)) < 3.4) return true;
        if (land) { const L = land(x, z); if (L && (L.built > 0.3 || L.hard > 0.3)) return true; } return false; },
      canopy: (x, z) => { if (S.chm && typeof chmAt === 'function') return clamp((chmAt(x, z) - 1.5) / 8, 0, 1); const st = stand(x, z); return st && st.f ? clamp(st.f.canopy || 0, 0, 1) : 0; },
      conifer: (x, z) => { const st = stand(x, z); if (!st || !st.comp) return st && st.wet ? 0.8 : 0.5; let c = 0, t = 0; for (const k in st.comp) { t += st.comp[k]; if (CONIFER_VEG.has(k)) c += st.comp[k]; } return t ? c / t : 0.5; },
    };
  }
  function ensureField() {
    const F = FLOOR.field;
    if (!F || F.width !== S.width || F.depth !== S.depth) { FLOOR.field = C.makeField(S.width, S.depth); FLOOR.key = null; FLOOR.ready = false; }
    const k = baseKey(); if (!sameKey(k, FLOOR.key)) { FLOOR.key = k; FLOOR.env = makeEnv(); C.setBase(FLOOR.field, FLOOR.env, 0, -1); return true; } // a new, empty base: cells are worked out as they are wanted
    return false;
  }
  // Trees and wood from the forest's instance lists (8 floats an instance, one list per forestGroups entry).
  function treesOf(lists) {
    const out = []; if (!lists) return out;
    forestGroups.forEach((g, i) => { const l = lists[i]; if (!l || !l.length) return; const name = g.name, tree = VEG_TREES.includes(name), sh = BROAD_SHRUBS[name];
      if (!tree && !sh) return; const con = tree && CONIFERS.has(name) ? 1 : 0;
      for (let q = 0; q + 7 < l.length; q += 8) out.push(l[q], l[q + 2], tree ? l[q + 3] : l[q + 3] * sh, con); });
    return out;
  }
  function woodOf(lists) {
    const out = []; if (!lists) return out;
    forestGroups.forEach((g, i) => { const l = lists[i]; if (!l || !l.length) return; const n = g.name, kind = n === 'log' ? 0 : n === 'stump' ? 1 : n === 'snag' ? 3 : n === 'rock' || (g.sp && (g.sp.stone || g.sp.sized)) ? 2 : -1;
      if (kind < 0) return; for (let q = 0; q + 7 < l.length; q += 8) out.push(l[q], l[q + 2], kind, l[q + 3], l[q + 4]); });
    return out;
  }

  /* ---------------------------------------------------------------- the forest asks (app.js buildForest) */
  /** After the trees are placed and before the ground plants: the trees go into the field, and the ground plants get a bias.
   *  Returns null when the ground plants do not follow the floor. */
  function trees(lists) {
    ensureField(); const F = FLOOR.field; C.splatTrees(F, treesOf(lists)); F.logs = 0; FLOOR.fed = S.forestRev || 0;
    if (!FLOOR.plants) return null;
    return {
      bias: (x, z, name) => C.plantBias(C.probe(F, x, z), name),
      // a fern colony: how many more ferns stand round one that has taken in damp ground (0 elsewhere)
      colony: (x, z, r) => { const s = C.probe(F, x, z); if (!s || s.floor < 0.15 || s.damp < 0.3) return 0; return Math.floor(r * (1 + 6 * s.damp * s.floor)); },
      damp: (x, z) => { const s = C.probe(F, x, z); return s ? s.damp * s.floor : 0; },
    };
  }
  /** When the forest is finished: its wood goes in, and the field is worked out in the background. `lists` null: no trees given. */
  function forest(lists) {
    ensureField(); const F = FLOOR.field;
    if (FLOOR.fed !== (S.forestRev || 0) || !lists) C.splatTrees(F, treesOf(lists));
    // splatTrees cleared the wood near stems; logs, stumps and stones add theirs
    C.splatWood(F, woodOf(lists)); FLOOR.fed = -1; start();
  }
  // The field, worked out a few rows at a time (about 8 ms a slice), then uploaded.
  function start() { FLOOR.job = { row: 0, gen: (FLOOR.job ? FLOOR.job.gen : 0) + 1 }; const gen = FLOOR.job.gen; setTimeout(() => step(gen), 0); }
  function step(gen) {
    const J = FLOOR.job, F = FLOOR.field; if (!J || J.gen !== gen || !F) return;
    if (ensureField()) { start(); return; }
    const t0 = performance.now();
    while (J.row < F.nz && performance.now() - t0 < 8) { C.compose(F, J.row, J.row); J.row++; } // a row at a time: a slice stays near its budget
    if (J.row < F.nz) { setTimeout(() => step(gen), 0); return; }
    FLOOR.job = null; FLOOR.ready = true; FLOOR.blocks = blockMax(F); FLOOR.stats = statsOf(F); upload(); syncStats();
    if (window.PlanView && PlanView.state && PlanView.state.open) PlanView.draw();
  }
  // Finish the field now, in one go (for scripts and exports that cannot wait for the background job).
  function settle() {
    const J = FLOOR.job, F = FLOOR.field; if (!J || !F) return FLOOR.ready;
    if (ensureField()) start(); const K = FLOOR.job; C.compose(F, K.row, F.nz - 1); K.row = F.nz; step(K.gen); return FLOOR.ready;
  }
  // Per 16 × 16-cell block, the largest chance of each kind of patch: tiles with none are not drawn.
  const BLK = 16;
  function blockMax(F) {
    const bx = Math.ceil(F.nx / BLK), bz = Math.ceil(F.nz / BLK), out = C.KINDS.map(() => new Uint8Array(bx * bz)), A = F.a, B = F.b, P0 = C.KINDS.indexOf(C.PLANTS[0]);
    const s = { needle: 0, leaf: 0, damp: 0, moss: 0, floor: 0, shoulder: 0, wood: 0, wet: 0 };
    for (let j = 0; j < F.nz; j++) for (let i = 0; i < F.nx; i++) { const o = (j * F.nx + i) * 4, b = ((j / BLK) | 0) * bx + ((i / BLK) | 0), fl = B[o] / 255, open = A[o] + A[o + 1] + A[o + 2] + A[o + 3] > 0;
      const v = [fl * A[o + 1], fl * A[o], fl * Math.min(255, A[o + 3] + B[o + 2]), fl * 255, open ? 255 - B[o + 1] : 0];
      for (let k = 0; k < v.length; k++) if (v[k] > out[k][b]) out[k][b] = Math.ceil(v[k]);
      if (fl < 0.02) continue; // the understorey grows only on the forest floor
      s.needle = A[o] / 255; s.leaf = A[o + 1] / 255; s.damp = A[o + 2] / 255; s.moss = A[o + 3] / 255; s.floor = fl; s.shoulder = B[o + 1] / 255; s.wood = B[o + 2] / 255; s.wet = B[o + 3] / 255;
      C.PLANTS.forEach((name, q) => { const val = Math.ceil(C.understorey(name, s) * 255); if (val > out[P0 + q][b]) out[P0 + q][b] = val; }); }
    return { bx, bz, max: out };
  }
  function statsOf(F) { let fl = 0; const s = [0, 0, 0, 0]; for (let k = 0; k < F.nx * F.nz; k++) { const f = F.b[k * 4] / 255; if (f < 0.25) continue; fl += f; for (let c = 0; c < 4; c++) s[c] += f * F.a[k * 4 + c] / 255; }
    const cell = F.cx * F.cz; return { area: fl * cell, needle: fl ? s[0] / fl : 0, leaf: fl ? s[1] / fl : 0, damp: fl ? s[2] / fl : 0, moss: fl ? s[3] / fl : 0 }; }

  /* ---------------------------------------------------------------- textures (units 22, 23) */
  const T = { a: null, b: null, nx: 0, nz: 0, empty: null };
  function texOf(w, h, data) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT), pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm);
    gl.bindTexture(gl.TEXTURE_2D, null); return t;
  }
  function upload() {
    if (typeof gl === 'undefined') return; const F = FLOOR.field;
    if (T.a) { gl.deleteTexture(T.a); gl.deleteTexture(T.b); }
    T.a = texOf(F.nx, F.nz, F.a); T.b = texOf(F.nx, F.nz, F.b); T.nx = F.nx; T.nz = F.nz; T.width = F.width; T.depth = F.depth;
  }
  const ready = () => FLOOR.ready && T.a && T.width === S.width && T.depth === S.depth;
  function bindTextures() {
    if (!T.empty) T.empty = texOf(1, 1, new Uint8Array(4));
    const ok = ready(); gl.activeTexture(gl.TEXTURE22); gl.bindTexture(gl.TEXTURE_2D, ok ? T.a : T.empty); gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D, ok ? T.b : T.empty); gl.activeTexture(gl.TEXTURE0);
    return ok;
  }
  const seasonName = () => (window.VegApp && VegApp.state && VegApp.state.settings && VegApp.state.settings.season) || 'summer';
  const season = () => { const s = seasonName(); return s === 'autumn' ? 1 : s === 'winter' ? 0.2 : 0; };
  /** The terrain shader's floor (app.js): the substrate tints the forest floor; the overlay shows it. */
  window.floorUniforms = function (program) {
    if (FLOOR.field && FLOOR.key && !FLOOR.job && !sameKey(baseKey(), FLOOR.key)) { ensureField(); start(); } // the water or the land changed
    const ok = bindTextures();
    gl.uniform1i(gl.getUniformLocation(program, 'uFloorA'), 22); gl.uniform1i(gl.getUniformLocation(program, 'uFloorB'), 23);
    gl.uniform4f(gl.getUniformLocation(program, 'uFloorOn'), ok && FLOOR.ground && !S.bare ? 1 : 0, ok && FLOOR.overlay ? 1 : 0, 0.85, season());
  };

  /* ---------------------------------------------------------------- the floor detail */
  const floorV = `#version 300 es
precision highp float;precision highp int;
layout(location=5) in vec4 aRoad;layout(location=6) in vec2 aGrade;
in vec3 aPos;in vec3 aNorm;in vec2 aEx; // aEx: vertex brightness, which piece of the patch (0..1)
uniform mat4 uProjection;uniform mat4 uView;uniform vec3 uCamera;uniform float uTime;
uniform vec4 uTile;  // first cell i, first cell j, cell size (m), cells per side
uniform vec4 uRing;  // fade in from x to y, fade out from z to w (m); y <= 0: no fade in
uniform vec4 uKindP; // kind (0 leaves, 1 needles, 2 moss, 3 twigs, 4 grit; 5 bunchberry, 6 wood sorrel, 7 New York fern, 8 wood fern,
                     // 9 sedge), patch scale, amount, season (0 summer … 1 autumn)
uniform vec4 uSeasonP; // spring, summer, autumn, winter (one of them 1)
uniform vec3 uWind;    // wind direction x, z; on (0/1)
uniform vec2 uExtent;uniform float uSeed;
uniform sampler2D uLand,uLandB,uLandD;uniform float uLandOn;
uniform sampler2D uFA;uniform sampler2D uFB;uniform highp sampler2D uH;uniform highp sampler2D uWL;
out vec3 vWorld;out vec3 vNorm;out vec3 vCol;out float vAO;
uint hsh(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(uint s){return float(hsh(s)&0xffffffu)/16777215.;}
float gs(float x,float c,float w){float d=(x-c)/w;return exp(-d*d);}
// value noise for the clumping of the understorey (clonal mats, fern colonies)
float vn(vec2 p,uint k){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);ivec2 q=ivec2(i);
 #define VH(a,b) h1(hsh(uint(q.x+a+40000)*73856093u^uint(q.y+b+40000)*19349663u^k))
 return mix(mix(VH(0,0),VH(1,0),f.x),mix(VH(0,1),VH(1,1),f.x),f.y);}
float groundY(vec2 p){ivec2 sz=textureSize(uH,0);vec2 g=clamp((p/uExtent+.5)*vec2(sz-1),vec2(0.),vec2(sz-1)-.001);ivec2 i=ivec2(floor(g));vec2 f=g-vec2(i);
 float a=texelFetch(uH,i,0).r,b=texelFetch(uH,i+ivec2(1,0),0).r,c=texelFetch(uH,i+ivec2(0,1),0).r,d=texelFetch(uH,i+ivec2(1,1),0).r;
 return f.x+f.y<=1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}
float waterY(vec2 p){ivec2 sz=textureSize(uWL,0);if(sz.x<2)return -1e9;ivec2 i=clamp(ivec2(floor((p/uExtent+.5)*vec2(sz-1)+.5)),ivec2(0),sz-1);return texelFetch(uWL,i,0).r;}
void main(){
 vWorld=vec3(0.);vNorm=vec3(0.,1.,0.);vCol=vec3(0.);vAO=1.;
 if(uTile.w==0.){
  float fade=1.-smoothstep(7.,12.,distance(aRoad.xyz,uCamera));
  float angle=fract(dot(aRoad.xz,vec2(1.17,2.71)))*6.2831853;
  mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vec3 q=aPos*aRoad.w*fade;
  q.xz=turn*q.xz;q.y+=dot(aGrade,q.xz)+.003;
  vWorld=aRoad.xyz+q;
  vNorm=aNorm;vNorm.xz=turn*aNorm.xz-aGrade*aNorm.y;
  vCol=vec3(.52,.49,.45)*aEx.x*(.73+.5*aEx.y);
  vAO=mix(.55,1.,smoothstep(0.,.02,q.y));
  gl_Position=uProjection*uView*vec4(vWorld,1.);return;
 }
 int K=int(uTile.w),id=gl_InstanceID,ci=int(uTile.x)+id%K,cj=int(uTile.y)+id/K,kind=int(uKindP.x+.5);
 uint cs=hsh(uint(ci+65536)*73856093u^uint(cj+65536)*19349663u^uint(kind+11)*83492791u^uint(uSeed)*2654435761u);
 float sp=uTile.z;vec2 cpos=(vec2(ci,cj)+vec2(h1(cs),h1(cs+1u)))*sp,uv=cpos/uExtent+.5;
 float d=length(cpos-uCamera.xz);
 float keep=(uRing.y>0.?smoothstep(uRing.x,uRing.y,d):1.)*(1.-smoothstep(uRing.z,uRing.w,d));
 vec4 A=texture(uFA,uv),B=texture(uFB,uv);float fl=B.r,open=step(.25,A.r+A.g+A.b+A.a);
 // the chance of a patch of this kind here, from the substrate: leaves on leaf litter (more in autumn), needles on needle
 // litter, moss on moss ground and round wood, twigs anywhere on the floor (more by wood), grit at trail and road edges
 float p=kind==0?fl*min(1.,A.g*1.7+A.r*.12)*(1.+.5*uKindP.w):kind==1?fl*min(1.,A.r*1.6):kind==2?fl*min(1.,A.a*1.5+B.b*.8):kind==3?fl*(.12+.5*B.b)*(1.-.4*B.a):open*(1.-B.g)*.85;
 // Use the same blurred land weights as the terrain. Cobble is coarser,
 // sand carries only occasional chips, slash carries broken twigs.
 float cobble=0.,sand=0.;
 if(uLandOn>.5&&(kind==3||kind==4)){
  vec4 a=texture(uLand,uv),b=texture(uLandB,uv),d4=texture(uLandD,uv);
  cobble=d4.g;sand=d4.r;
  float mineral=max(b.g,max(cobble,.28*a.g+.07*sand));
  p=max(p,kind==4?min(1.,mineral*1.35):.58*a.a)*(1.-smoothstep(.05,.35,b.r));
 }
 // the understorey: each plant's niche on the wetness and what it grows in (groundcover.js understorey(): keep the two together),
 // gathered into clonal mats and colonies by a noise of its own, at most a share of the cells
 if(kind>=5){float w=B.a,base=fl*smoothstep(.25,.8,B.g)*(1.-.8*smoothstep(.75,1.,B.b)),v;
  if(kind==5)v=gs(w,.5,.2)*(.35+.9*(A.r+A.a)+.3*A.g);
  else if(kind==6)v=gs(w,.6,.19)*(.3+A.r+.6*A.a+.5*A.b);
  else if(kind==7)v=smoothstep(.5,.78,w)*(.3+1.2*A.g+.9*A.b);
  else if(kind==8)v=gs(w,.66,.2)*(.3+1.5*A.b+.4*A.a);
  else v=smoothstep(.62,.9,w)*(.45+.9*A.b+.4*A.a);
  int q=kind-5;float sc5[5]=float[5](2.2,1.6,4.5,6.,2.5),st5[5]=float[5](.75,.7,.85,.3,.5),de5[5]=float[5](.85,.8,.6,.45,.55);
  float n=vn(cpos/sc5[q],uint(kind)*2246822519u^uint(uSeed)),clump=mix(1.,smoothstep(.42,.72,n)*2.2,st5[q]);
  p=clamp(base*v,0.,1.)*clump*de5[q]*(uSeasonP.w>.5&&kind!=8?.45:1.);}
 bool dead=uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.||h1(cs+2u)>=p*uKindP.z*keep;
 vec2 at=cpos;float gc=groundY(at);
 if(dead||gc<waterY(at)+.02){gl_Position=vec4(0.,0.,2.,1.);return;}
 float yaw=h1(cs+3u)*6.2832,co=cos(yaw),si=sin(yaw),sc=uKindP.y*mix(.75,1.3,h1(cs+4u))*(.55+.45*keep);
 if(kind==4)sc*=1.+.94*cobble-.38*sand;
 vec2 lp=aPos.xz*sc,wp=cpos+vec2(lp.x*co-lp.y*si,lp.x*si+lp.y*co);
 float part=floor(aEx.y),y=aPos.y*sc;
 if(kind==7&&uSeasonP.w>.5)y*=.3; // New York fern dies back and lies flat over winter
 vec3 pos=vec3(wp.x,groundY(wp)+y+.006,wp.y); // litter lies over the ground
 if(kind>=5){pos.y=groundY(cpos)+y; // a plant stands on its own root
  // flowers and berries only in their season: out of it they go under the ground
  float fp=kind==5?uSeasonP.x+.3*uSeasonP.y:kind==6?.5*uSeasonP.x+uSeasonP.y:0.,bp=kind==5?.6*uSeasonP.y+uSeasonP.z:0.;
  if((part>1.5&&part<2.5&&h1(cs+7u)>=fp)||(part>2.5&&h1(cs+8u)>=bp))pos.y-=2.;
  // the wind: the tips move most
  float amp=kind==9?.9:kind>=7?.55:.3,gust=.6+.4*sin(uTime*.37+cpos.x*.05+cpos.y*.04);
  pos.xz+=uWind.xy*uWind.z*amp*y*y*2.*gust*(.6*sin(uTime*1.7+dot(cpos,uWind.xy)*.6+h1(cs+6u)*6.)+.4*sin(uTime*2.9+aEx.y*9.));}
 vNorm=vec3(aNorm.x*co-aNorm.z*si,aNorm.y,aNorm.x*si+aNorm.z*co);
 float r=fract(aEx.y*7.13+h1(cs+5u)),wet=B.a;vec3 c;
 if(kind==0){vec3 old=r<.3?vec3(.50,.38,.22):r<.55?vec3(.37,.26,.15):r<.8?vec3(.45,.38,.28):vec3(.27,.20,.12);
  vec3 fresh=r<.33?vec3(.80,.42,.10):r<.6?vec3(.66,.18,.07):vec3(.80,.65,.20);
  c=mix(old,fresh,uKindP.w*step(.4,fract(r*3.7+aEx.y)));c*=mix(1.,.7,smoothstep(.5,.9,wet));}
 else if(kind==1)c=mix(vec3(.47,.32,.18),vec3(.31,.24,.14),r)*mix(1.,.78,smoothstep(.5,.9,wet));
 else if(kind==2)c=mix(vec3(.22,.32,.10),vec3(.40,.47,.16),r)*mix(.88,1.12,wet);
 else if(kind==3)c=vec3(.31,.25,.19)*mix(.75,1.1,r);
 else if(kind==4)c=mix(vec3(.48,.46,.43),vec3(.69,.58,.4),sand)*mix(.69,1.27,r)*mix(1.,.7,wet);
 else{float aut=uSeasonP.z,win=uSeasonP.w,rr=fract(aEx.y);
  if(part>2.5)c=mix(vec3(.62,.05,.04),vec3(.78,.10,.06),rr);                                    // bunchberry's berries
  else if(part>1.5)c=kind==6?vec3(.93,.86,.88):rr>.99?vec3(.55,.55,.25):vec3(.92,.92,.84);      // sorrel's flowers; bunchberry's bracts
  else if(part>.5)c=kind==6?vec3(.45,.30,.22):kind==7?vec3(.44,.48,.22):vec3(.28,.32,.15);       // stems and stalks
  else if(kind==5)c=mix(mix(vec3(.15,.29,.08),vec3(.25,.40,.12),r),mix(vec3(.30,.07,.10),vec3(.42,.15,.12),r),.8*max(aut,.7*win)); // dark maroon in autumn
  else if(kind==6)c=mix(mix(vec3(.23,.42,.11),vec3(.34,.50,.15),r),vec3(.32,.30,.15),.5*aut+.3*win);
  else if(kind==7)c=mix(mix(vec3(.34,.48,.13),vec3(.46,.58,.19),r),mix(vec3(.72,.63,.34),vec3(.42,.31,.19),win),max(aut,win));
  else if(kind==8)c=mix(mix(vec3(.13,.27,.07),vec3(.20,.35,.10),r),vec3(.30,.33,.14),.35*aut);
  else c=mix(mix(vec3(.25,.37,.13),vec3(.36,.46,.19),r),vec3(.56,.50,.30),.65*aut+.8*win);
  c*=mix(1.,.85,smoothstep(.6,.95,wet));}
 vCol=c*aEx.x;vAO=kind>=5?mix(.42,1.,smoothstep(0.,.14,y)):mix(.5,1.,smoothstep(0.,.03,aPos.y*sc));
 vWorld=pos;gl_Position=uProjection*uView*vec4(pos,1.);}`;
  const floorF = () => `#version 300 es
${commonFrag}
in vec3 vCol;in float vAO;
void main(){
 vec3 L=normalize(uSunDir),V=normalize(uCamera-vWorld),n=normalize(vNorm);if(dot(n,V)<0.)n=-n;n=normalize(n+vec3(0.,.4,0.));
 float diff=clamp(dot(n,L),0.,1.),sh=sunShadow(vWorld+vec3(0.,.03,0.),.002),warmth=1.-clamp((uHour-6.)/6.,0.,1.)*.30;
 vec3 amb=mix(vec3(.34,.33,.25),vec3(.55,.66,.82),n.y*.5+.5)*.6;
 vec3 c=vCol*vAO*(amb*mix(.3,1.,uSunPower)*mix(.75,1.,sh)*(1.+uAmbTint)+vec3(1.06,1.,warmth)*.95*diff*uSunPower*mix(.18,1.,sh)*(1.+uSunTint));
 c+=vCol*vec3(1.05,1.,.5)*pow(max(dot(-V,L),0.),3.)*.25*vAO*sh*uSunPower; // light through the leaves, against the sun
 frag=vec4(addFog(c),1.);}`;
  let prog = null; const U = {}, VAO = [];
  // Rings round the viewer at medium detail: [cell (m), fade in from, to, fade out from, to, patch scale, kinds drawn]
  // The understorey's own rings, one cell size each: the low herbs out to about 11 m, the New York fern and sedge to 20, the wood fern
  // crowns to 28 (beyond, the forest's own ferns and ground plants carry on).
  const RINGS = [[0.32, 0, 0, 7, 9.5, 1, [0, 1, 2, 3, 4]], [0.62, 7, 9.5, 17, 23, 1.35, [0, 1, 2, 4]],
    [0.45, 0, 0, 8, 11, 1, [5, 6]], [0.8, 0, 0, 15, 20, 1, [7, 9]], [1.1, 0, 0, 22, 28, 1, [8]]];
  const QUALITY = { low: { reach: 0.65, cell: 1.25 }, medium: { reach: 1, cell: 1 }, high: { reach: 1.35, cell: 0.85 } };
  const TILE = 16;
  function init() {
    if (prog) return true; if (prog === false) return false;
    try { prog = makeProgram(floorV, floorF()); } catch (e) { console.warn('[floor] shader', e.message); prog = false; return false; }
    for (const n of ['uTile', 'uRing', 'uKindP', 'uSeasonP', 'uWind', 'uExtent', 'uSeed', 'uFA', 'uFB', 'uH', 'uWL']) U[n] = gl.getUniformLocation(prog, n);
    for (const kind of C.KINDS) { const P = C.patch(kind), vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, P.v, gl.STATIC_DRAW);
      for (const [name, n, off] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aEx', 2, 24]]) { const l = gl.getAttribLocation(prog, name); if (l < 0) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, off); }
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, P.i, gl.STATIC_DRAW); gl.bindVertexArray(null);
      VAO.push({ vao, count: P.i.length, verts: P.verts }); }
    gl.useProgram(prog); gl.uniform1i(U.uFA, 22); gl.uniform1i(U.uFB, 23); gl.uniform1i(U.uH, 20); gl.uniform1i(U.uWL, 21);
    return true;
  }
  let roadBuffer, roadBins, roadKey, roadCount;
  function drawRoadGrit(cam) {
    const bins = window.roadGritBins;
    if (!bins?.size || FLOOR.amount <= 0) return;
    const x = Math.floor(cam.x/8), z = Math.floor(cam.z/8), key = x+','+z;
    if (!roadBuffer) roadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, roadBuffer);
    if (bins !== roadBins || key !== roadKey) {
      roadBins = bins; roadKey = key;
      const points = [];
      for (let i=x-2;i<=x+2;i++) for (let j=z-2;j<=z+2;j++) {
        const batch = bins.get(i+','+j);
        if (batch) for (const value of batch) points.push(value);
      }
      roadCount = points.length/6;
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
    }
    if (!roadCount) return;
    const grit = VAO[4];
    gl.bindVertexArray(grit.vao);
    gl.uniform4f(U.uTile,0,0,0,0);
    for (const loc of [5,6]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,loc===5?4:2,gl.FLOAT,false,24,loc===5?0:16);
      gl.vertexAttribDivisor(loc,1);
    }
    gl.drawElementsInstanced(gl.TRIANGLES,grit.count,gl.UNSIGNED_SHORT,0,roadCount);
    for (const loc of [5,6]) gl.disableVertexAttribArray(loc);
  }
  window.drawFloor = function (proj, view, time) {
    FLOOR.drawn = { draws: 0, patches: 0, ms: 0 };
    if (!FLOOR.detail || (FLOOR.amount <= 0 && !(FLOOR.herbs && FLOOR.herbAmount > 0)) || SHADOW.pass || !ready() || !FLOOR.blocks) return;
    const cam = S.camera; if (cam.y - heightAt(clamp(cam.x, -S.width / 2, S.width / 2), clamp(cam.z, -S.depth / 2, S.depth / 2)) > 45) return; // from high up the patches are below a pixel
    const ground = window.GrassPaint && GrassPaint.groundTextures ? GrassPaint.groundTextures() : null; if (!ground || !init()) return;
    const t0 = performance.now(), Q = QUALITY[FLOOR.quality] || QUALITY.medium, LB = window.PERF ? clamp(PERF.lodBias, 0.6, 1.35) : 1, vp = mul4(proj, view);
    commonUniforms(prog, proj, view, time); bindTextures();
    const mapped = typeof landTexOn === 'function' && landTexOn();
    if (typeof bindLandTextures === 'function') bindLandTextures(prog);
    gl.activeTexture(gl.TEXTURE20); gl.bindTexture(gl.TEXTURE_2D, ground.h); gl.activeTexture(gl.TEXTURE21); gl.bindTexture(gl.TEXTURE_2D, ground.w); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(U.uExtent, S.width, S.depth); gl.uniform1f(U.uSeed, (S.seed || 0) % 9973);
    const sn = seasonName(), wind = !(window.VegApp && VegApp.state && VegApp.state.settings && VegApp.state.settings.wind === false);
    gl.uniform4f(U.uSeasonP, sn === 'spring' ? 1 : 0, sn === 'summer' ? 1 : 0, sn === 'autumn' ? 1 : 0, sn === 'winter' ? 1 : 0); gl.uniform3f(U.uWind, 0.8, 0.6, wind ? 1 : 0);
    gl.disable(gl.CULL_FACE);
    const F = FLOOR.field, Bk = FLOOR.blocks, sw = S.width, sd = S.depth, cbx = F.cx * BLK, cbz = F.cz * BLK, sea = season();
    const any = (k, x0, z0, x1, z1) => { if (x1 < -sw / 2 || x0 > sw / 2 || z1 < -sd / 2 || z0 > sd / 2) return false;
      const a = clamp(Math.floor((x0 + sw / 2) / cbx), 0, Bk.bx - 1), b = clamp(Math.floor((x1 + sw / 2) / cbx), 0, Bk.bx - 1), c = clamp(Math.floor((z0 + sd / 2) / cbz), 0, Bk.bz - 1), e = clamp(Math.floor((z1 + sd / 2) / cbz), 0, Bk.bz - 1), M = Bk.max[k];
      for (let j = c; j <= e; j++) for (let i = a; i <= b; i++) if (M[j * Bk.bx + i] > 6) return true; return false; };
    const inView = (x0, z0, x1, z1, y0, y1) => { const o = [0, 0, 0, 0, 0, 0];
      for (let q = 0; q < 8; q++) { const x = q & 1 ? x1 : x0, y = q & 2 ? y1 : y0, z = q & 4 ? z1 : z0, cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (cx < -cw) o[0]++; if (cx > cw) o[1]++; if (cy < -cw) o[2]++; if (cy > cw) o[3]++; if (cz < -cw) o[4]++; if (cz > cw) o[5]++; }
      return !o.some((v) => v === 8); };
    const hAt = (x, z) => heightAt(clamp(x, -sw / 2, sw / 2), clamp(z, -sd / 2, sd / 2));
    let draws = 0, patches = 0, plants = 0; const P0 = C.KINDS.indexOf(C.PLANTS[0]);
    RINGS.forEach((R) => {
      const s = R[0] * Q.cell, fi0 = R[1] * Q.reach * LB, fi1 = R[2] * Q.reach * LB, fo0 = R[3] * Q.reach * LB, fo1 = R[4] * Q.reach * LB, span = TILE * s;
      gl.uniform4f(U.uRing, fi0, fi1, fo0, fo1);
      const tx0 = Math.floor((cam.x - fo1) / span), tx1 = Math.floor((cam.x + fo1) / span), tz0 = Math.floor((cam.z - fo1) / span), tz1 = Math.floor((cam.z + fo1) / span);
      const tiles = [];
      for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
        const x0 = tx * span, x1 = x0 + span, z0 = tz * span, z1 = z0 + span;
        const nx = clamp(cam.x, x0, x1) - cam.x, nz = clamp(cam.z, z0, z1) - cam.z, fx = Math.max(Math.abs(x0 - cam.x), Math.abs(x1 - cam.x)), fz = Math.max(Math.abs(z0 - cam.z), Math.abs(z1 - cam.z));
        if (Math.hypot(nx, nz) > fo1 || (fi1 > 0 && Math.hypot(fx, fz) < fi0)) continue;
        const hs = [hAt(x0, z0), hAt(x1, z0), hAt(x0, z1), hAt(x1, z1), hAt((x0 + x1) / 2, (z0 + z1) / 2)];
        if (!inView(x0, z0, x1, z1, Math.min(...hs) - 0.5, Math.max(...hs) + 0.5)) continue;
        tiles.push([tx, tz, x0, z0, x1, z1]);
      }
      for (const k of R[6]) { const plant = k >= P0, amt = plant ? (FLOOR.herbs ? FLOOR.herbAmount : 0) : FLOOR.amount; if (amt <= 0) continue;
        const V = VAO[k]; gl.uniform4f(U.uKindP, k, R[5], amt, sea); gl.bindVertexArray(V.vao);
        for (const [tx, tz, x0, z0, x1, z1] of tiles) { if (!(mapped && (k === 3 || k === 4)) && !any(k, x0 - 1, z0 - 1, x1 + 1, z1 + 1)) continue;
          gl.uniform4f(U.uTile, tx * TILE, tz * TILE, s, TILE); gl.drawElementsInstanced(gl.TRIANGLES, V.count, gl.UNSIGNED_SHORT, 0, TILE * TILE); draws++; patches += TILE * TILE; if (plant) plants += TILE * TILE; } }
    });
    drawRoadGrit(cam);
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
    FLOOR.drawn = { draws, patches, plants, ms: +(performance.now() - t0).toFixed(2) };
  };

  /* ---------------------------------------------------------------- the controls (Vegetation tab ▸ Forest floor and site) */
  const $f = (id) => document.getElementById(id);
  function syncStats() {
    const el = $f('floorStats'); if (!el) return; const s = FLOOR.stats;
    if (!s || s.area < 1) { el.textContent = FLOOR.ready ? 'No forest floor under trees here.' : 'Working out the forest floor…'; return; }
    const pc = (v) => Math.round(v * 100) + '%';
    el.textContent = `Forest floor ${(s.area / 1e4).toFixed(2)} ha: needle litter ${pc(s.needle)} · leaf litter ${pc(s.leaf)} · damp fern ground ${pc(s.damp)} · moss ${pc(s.moss)}`;
  }
  function wire() {
    const sw = (id, key, after) => { const e = $f(id); if (!e) return; e.checked = !!FLOOR[key]; e.addEventListener('change', () => { FLOOR[key] = e.checked; keep(); if (after) after(); }); };
    sw('floorDetailToggle', 'detail'); sw('floorGroundToggle', 'ground'); sw('floorOverlayToggle', 'overlay', () => { const l = $f('floorLegend'); if (l) l.hidden = !FLOOR.overlay; });
    sw('floorPlantsToggle', 'plants', () => { if (typeof buildForest === 'function') { buildForest(); if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; } });
    sw('floorHerbsToggle', 'herbs');
    const ha = $f('floorHerbAmount'); if (ha) { const out = $f('floorHerbAmountValue'), show = () => { out.textContent = Math.round(FLOOR.herbAmount * 100) + '%'; if (typeof setRangeBackground === 'function') setRangeBackground(ha); };
      ha.value = String(Math.round(FLOOR.herbAmount * 100)); show(); ha.addEventListener('input', () => { FLOOR.herbAmount = clamp(+ha.value / 100, 0, 1.5); show(); keep(); }); }
    const a = $f('floorAmount'); if (a) { const out = $f('floorAmountValue'), show = () => { out.textContent = Math.round(FLOOR.amount * 100) + '%'; if (typeof setRangeBackground === 'function') setRangeBackground(a); };
      a.value = String(Math.round(FLOOR.amount * 100)); show(); a.addEventListener('input', () => { FLOOR.amount = clamp(+a.value / 100, 0, 1.5); show(); keep(); }); }
    const q = $f('floorQuality'); if (q) { q.value = FLOOR.quality; q.addEventListener('change', () => { FLOOR.quality = q.value; keep(); q.blur(); }); }
    const l = $f('floorLegend'); if (l) l.hidden = !FLOOR.overlay;
    syncStats();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  window.Groundcover = { state: FLOOR, core: C, trees, forest, sample: (x, z) => (FLOOR.ready ? C.sample(FLOOR.field, x, z) : null), rebuild: () => { ensureField(); start(); }, settle };
})();
