/* Procedural Vegetation Engine — core utilities (VegCore).
 *
 * Deterministic random numbers, small vector maths, and the mesh builder every plant generator
 * writes into. Pure: no DOM, no WebGL. Loads as a classic script (window.VegCore) and as a
 * CommonJS module (the node:test suites).
 *
 * MESH FORMAT. A model is a NON-INDEXED triangle list in the HRDEM explorer's vegetation
 * layout, 10 floats per vertex: position xyz, normal xyz, uv, part, ambient occlusion. Models
 * are built at UNIT HEIGHT (y = 0 at the ground, y = 1 at the top) and scaled per instance
 * by the plant's height in metres. Parts: 0 bark, 1 dead wood, 2 solid foliage mass
 * (atlas-projected crown clump), 3 alpha-cut atlas card, 4 untextured blade, 5 vertex-coloured
 * leaf (uv.x blends the material's colour A → B, uv.y is a brightness factor), and 8 RGB
 * (uv holds red and green, the part's fractional component holds .05 + .9 × blue).
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.VegCore = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const PART = { BARK: 0, DEAD: 1, SOLID: 2, CARD: 3, BLADE: 4, LEAF: 5, RGB: 8 };
  const partId = p => p >= PART.RGB && p < PART.RGB + 1 ? PART.RGB : Math.round(p);
  const FLOATS = 10;
  const ENGINE_VERSION = '1.0.0';

  /* ------------------------------------------------------------ deterministic random */
  // FNV-1a over a canonical string of the parts: a stable 32-bit seed from any mix of numbers and text.
  function hashSeed(...parts) {
    let h = 0x811c9dc5;
    const s = parts.map((p) => (typeof p === 'number' ? (Number.isInteger(p) ? String(p) : p.toFixed(6)) : String(p))).join('|');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  // Integer lattice hash (order-independent placement): the same cell always gives the same numbers.
  function hash2(seed, i, j, k = 0) {
    let h = (seed ^ Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
    return h >>> 0;
  }
  class Rand {
    constructor(seed) { this.s = (seed >>> 0) || 1; }
    next() {
      let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    chance(p) { return this.next() < p; }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    sign() { return this.next() < 0.5 ? -1 : 1; }
    // Standard normal (Box–Muller), clamped to ±3σ so no parameter runs away.
    normal() { const u = Math.max(1e-9, this.next()), v = this.next(); return Math.max(-3, Math.min(3, Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v))); }
    // value ± amount×value×N(0,1)/2: proportional variation
    vary(value, amount) { return value * (1 + amount * this.normal() * 0.5); }
    fork(tag) { return new Rand(hashSeed(this.s, tag)); }
  }

  /* ------------------------------------------------------------ vectors */
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    // Rodrigues rotation of v about unit axis k by angle a
    rot: (v, k, a) => {
      const c = Math.cos(a), s = Math.sin(a), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
      const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
      return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];
    },
    // Any unit vector perpendicular to unit t.
    perp: (t) => { const a = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const c = V.cross(t, a); return V.norm(c); },
  };
  const UP = [0, 1, 0];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // Direction from an azimuth (radians, 0 = +x, counter-clockwise seen from above toward −z… we use x/z plane) and an angle from vertical.
  const dirFrom = (azimuth, fromVertical) => [Math.sin(fromVertical) * Math.cos(azimuth), Math.cos(fromVertical), Math.sin(fromVertical) * Math.sin(azimuth)];

  /* ------------------------------------------------------------ mesh builder */
  class MeshBuilder {
    constructor(capacity = 4096) { this.a = new Float32Array(capacity * FLOATS); this.n = 0; }
    _grow(extra) {
      const need = (this.n + extra) * FLOATS;
      if (need <= this.a.length) return;
      let cap = this.a.length * 2; while (cap < need) cap *= 2;
      const b = new Float32Array(cap); b.set(this.a.subarray(0, this.n * FLOATS)); this.a = b;
    }
    vert(p, nrm, u, v, part, ao) {
      this._grow(1); const o = this.n * FLOATS, a = this.a;
      a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = nrm[0]; a[o + 4] = nrm[1]; a[o + 5] = nrm[2];
      a[o + 6] = u; a[o + 7] = v; a[o + 8] = part; a[o + 9] = ao; this.n++;
    }
    // A vertex object: {p, n, u, v, part, ao}
    tri(A, B, C) { for (const q of [A, B, C]) this.vert(q.p, q.n, q.u, q.v, q.part, q.ao); }
    quad(A, B, C, D) { this.tri(A, B, C); this.tri(A, C, D); }
    /** Room for `count` vertices written straight into `this.a` by the caller (10 floats each): returns the offset of the first. */
    alloc(count) { this._grow(count); const o = this.n * FLOATS; this.n += count; return o; }
    get triangles() { return this.n / 3; }
    array() { return this.a.slice(0, this.n * FLOATS); }
  }

  /* Swept tube along a polyline with parallel-transport frames, so a curving branch is ONE continuous
   * surface with no twisting or gaps between segments. v runs in metres-at-unit-height × 30, the
   * explorer's bark convention. Optional cap closes the far end (broken tops, cut stubs). */
  function tube(M, pts, radii, sides, part, aoFn, opts = {}) {
    const n = pts.length; if (n < 2 || sides < 3) return;
    const tang = pts.map((p, i) => V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let nrm = opts.frame || V.perp(tang[0]);
    const rings = []; let vlen = opts.v0 || 0;
    for (let i = 0; i < n; i++) {
      const t = tang[i];
      nrm = V.norm(V.sub(nrm, V.mul(t, V.dot(nrm, t))));
      const bin = V.cross(t, nrm);
      if (i > 0) vlen += V.len(V.sub(pts[i], pts[i - 1]));
      const ao = aoFn ? aoFn(pts[i], i / (n - 1)) : 1, ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = V.add(V.mul(nrm, Math.cos(a)), V.mul(bin, Math.sin(a)));
        ring.push({ p: V.add(pts[i], V.mul(d, radii[i])), n: d, u: k / sides, v: vlen * 30, part, ao });
      }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k];
      M.quad(a, d, c, b);
    }
    if (opts.cap && radii[n - 1] > 0) {
      const last = rings[n - 1], c = { p: pts[n - 1], n: tang[n - 1], u: 0.5, v: vlen * 30, part: opts.capPart ?? part, ao: last[0].ao };
      for (let k = 0; k < sides; k++) M.tri(c, { ...last[k], n: tang[n - 1], part: c.part }, { ...last[k + 1], n: tang[n - 1], part: c.part });
    }
    return nrm;
  }

  /* Icosphere (cached) displaced by shape(dir) → point; the crown clumps of distant levels of detail. */
  const icoCache = {};
  function icosphere(level) {
    if (icoCache[level]) return icoCache[level];
    const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let l = 0; l < level; l++) {
      const mid = {}, nf = [];
      const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mid[k] === undefined) { mid[k] = verts.length; verts.push(V.norm(V.add(verts[a], verts[b]))); } return mid[k]; };
      for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      faces = nf;
    }
    return (icoCache[level] = { verts, faces });
  }
  function blob(M, level, shape, part, normalFn, aoFn) {
    const { verts, faces } = icosphere(level);
    const P = verts.map(shape), N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of faces) {
      const fn = V.cross(V.sub(P[b], P[a]), V.sub(P[c], P[a]));
      for (const i of [a, b, c]) { N[i][0] += fn[0]; N[i][1] += fn[1]; N[i][2] += fn[2]; }
    }
    const Q = P.map((p, i) => ({ p, n: normalFn ? normalFn(V.norm(N[i]), verts[i], p) : V.norm(N[i]), u: 0, v: 0, part, ao: aoFn ? aoFn(verts[i], p) : 1 }));
    for (const [a, b, c] of faces) M.tri(Q[a], Q[c], Q[b]);
  }

  /* Flat leaf from an outline in its own plane: outline points [x (across), y (along)], y from 0 at
   * the petiole to 1 at the tip, triangulated as a fan from a point on the midrib. `frame` places
   * it: origin, along (unit), across (unit), size. A midrib fold lifts the centre line slightly so a
   * leaf is not a plane. */
  function leafFan(M, outline, frame, color, part = PART.LEAF) {
    const { o, along, across, size, normal, fold = 0.12, ao = 1, bright = 1 } = frame;
    const up = normal || V.norm(V.cross(across, along));
    const at = (x, y, lift) => V.add(o, V.add(V.mul(along, y * size), V.add(V.mul(across, x * size), V.mul(up, lift * size))));
    const c = { p: at(0, 0.45, fold * 0.25), n: up, u: color, v: bright, part, ao };
    const ring = outline.map(([x, y]) => ({ p: at(x, y, -Math.abs(x) * fold), n: V.norm(V.add(up, V.mul(across, -x * fold * 2))), u: color, v: bright * (0.92 + 0.08 * y), part, ao }));
    for (let i = 0; i < ring.length - 1; i++) M.tri(c, ring[i], ring[i + 1]);
  }

  /* ------------------------------------------------------------ validation and measures */
  function measure(arr) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const parts = {};
    for (let o = 0; o < arr.length; o += FLOATS) {
      for (let k = 0; k < 3; k++) { if (arr[o + k] < lo[k]) lo[k] = arr[o + k]; if (arr[o + k] > hi[k]) hi[k] = arr[o + k]; }
      const p = partId(arr[o + 8]); parts[p] = (parts[p] || 0) + 1;
    }
    for (const k in parts) parts[k] /= 3;
    return { min: lo, max: hi, triangles: arr.length / FLOATS / 3, parts };
  }
  // Returns a list of problems (empty = valid): finite numbers, whole triangles, unit-ish normals, known parts.
  function validateMesh(arr) {
    const problems = [];
    if (!(arr instanceof Float32Array)) problems.push('not a Float32Array');
    if (arr.length % (FLOATS * 3)) problems.push('length is not a whole number of triangles');
    let badNum = 0, badN = 0, badPart = 0, degenerate = 0;
    for (let o = 0; o < arr.length; o += FLOATS) {
      for (let k = 0; k < FLOATS; k++) if (!Number.isFinite(arr[o + k])) badNum++;
      const nl = Math.hypot(arr[o + 3], arr[o + 4], arr[o + 5]); if (Math.abs(nl - 1) > 0.02) badN++;
      const p = arr[o + 8], pr = partId(p);
      const card = pr === PART.CARD && p > PART.CARD; // fractional age
      if (!(p >= PART.RGB && p < PART.RGB + 1) && !card && !(p >= 0 && p <= PART.LEAF && p === pr)) badPart++;
    }
    for (let o = 0; o + 3 * FLOATS <= arr.length; o += 3 * FLOATS) {
      const a = [arr[o], arr[o + 1], arr[o + 2]], b = [arr[o + 10], arr[o + 11], arr[o + 12]], c = [arr[o + 20], arr[o + 21], arr[o + 22]];
      if (V.len(V.cross(V.sub(b, a), V.sub(c, a))) < 1e-14) degenerate++;
    }
    if (badNum) problems.push(badNum + ' non-finite values');
    if (badN) problems.push(badN + ' non-unit normals');
    if (badPart) problems.push(badPart + ' unknown part ids');
    if (degenerate > arr.length / FLOATS / 3 * 0.01) problems.push(degenerate + ' degenerate triangles');
    return problems;
  }
  function sameArray(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  /* Seeded 2-D value noise and fBm, for spatially correlated fields (clustering, gaps, procedural proxies). */
  function noise2(seed, x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const h = (a, b) => hash2(seed, a, b) / 4294967296;
    return lerp(lerp(h(i, j), h(i + 1, j), su), lerp(h(i, j + 1), h(i + 1, j + 1), su), sv) * 2 - 1;
  }
  function fbm2(seed, x, y, octaves = 3) { let a = 0.5, f = 1, s = 0, n = 0; for (let o = 0; o < octaves; o++) { s += a * noise2(seed + o * 1013, x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }

  /* THE CROWN MASS, SEEN INTO (2.2.1). The coarser levels of a tree keep a solid mass inside the crown for the leaves on its far
   * side. Drawn whole it showed near as a smooth dark lump, so every tree shader opens it: gaps between the sprays of the
   * foliage picture laid over it, more of them where it turns away from the eye, so it has a ragged edge and no outline. The
   * stem, the boughs and the far side show through. It is cut out as the leaf cards are, not blended: nothing is sorted.
   * p: metres on the tree · n, v: the way its surface truly faces (not the normal it is lit by) and the way to the eye · a: the foliage picture's alpha there · d: metres off. */
  const CROWN_CUT = `
float cutH(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float cutN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(cutH(i),cutH(i+vec3(1,0,0)),f.x),mix(cutH(i+vec3(0,1,0)),cutH(i+vec3(1,1,0)),f.x),f.y),mix(mix(cutH(i+vec3(0,0,1)),cutH(i+vec3(1,0,1)),f.x),mix(cutH(i+vec3(0,1,1)),cutH(i+vec3(1,1,1)),f.x),f.y),f.z);}
bool crownGap(vec3 p,vec3 n,vec3 v,float a,float d){float far=smoothstep(14.,50.,d),face=smoothstep(.12,.72,abs(dot(n,v)));
  float s=mix(a,.75,far)*.55+(cutN(p*2.3)*.55+cutN(p*vec3(7.,9.,7.))*.45)*.45;return s<mix(mix(.9,.74,far),mix(.8,.53,far),face);}
`;
  return { CROWN_CUT, TAU, DEG, PART, partId, FLOATS, ENGINE_VERSION, hashSeed, hash2, Rand, V, UP, clamp, lerp, smoothstep, dirFrom, MeshBuilder, tube, blob, icosphere, leafFan, measure, validateMesh, sameArray, noise2, fbm2 };
});
