/* HRDEM World Explorer — understorey shrubs, ground plants, deadwood and rocks.
 *
 * The TREES and FERNS are no longer built here: one generator, the Procedural Vegetation Engine (veg/trees.js,
 * veg/ferns.js), makes every tree and fern in the explorer, and the foliage atlas they share is veg/atlas.js.
 * What remains: a hobblebush-like understorey shrub, alder and heath, sedge, grass, rush, cattail and forb tufts,
 * standing dead snags, fallen logs, stumps and rocks — generated at load time with no external assets.
 *
 * Shrubs and snags are grown with the branching algorithm of ez-tree by Daniel Greenheck
 * (https://github.com/dgreenheck/ez-tree): a recursive skeleton of branch sections
 * perturbed by "gnarliness", bent by a growth force inversely proportional to
 * branch radius, with stratified child/leaf placement and crossed leaf billboards.
 * This file is an independent, dependency-free re-implementation of that approach
 * (no three.js), extended with species presets, dead lower branches, crown-shaped
 * foliage normals/occlusion and solid crown cores for distant levels of detail.
 *
 *   ez-tree — MIT License — Copyright (c) 2024 Daniel Greenheck
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of
 *   this software and associated documentation files (the "Software"), to deal in
 *   the Software without restriction, including without limitation the rights to
 *   use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 *   the Software, and to permit persons to whom the Software is furnished to do so,
 *   subject to the following conditions: The above copyright notice and this
 *   permission notice shall be included in all copies or substantial portions of
 *   the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 *   EXPRESS OR IMPLIED.
 *
 * Models are built at unit height (y = 0 ground, y = 1 top); instances are scaled
 * by their height in metres. Vertex layout (10 floats): position xyz, normal xyz,
 * uv, part, ambient occlusion. Parts: 0 bark, 1 dead wood, 2 solid foliage mass,
 * 3 alpha-cut foliage card, 4 untextured blade (sedge leaves, small stems).
 */
'use strict';
(function () {
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const PART = { BARK: 0, DEAD: 1, SOLID: 2, CARD: 3, BLADE: 4 };
  // The foliage atlas (layout and painting) is shared with the tree generator: veg/atlas.js.
  const REG = VegAtlas.REG;

  function rng(seed) {
    let s = seed | 0;
    return () => {
      s += 0x6D2B79F5; let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const UP = [0, 1, 0], XAXIS = [1, 0, 0], ZAXIS = [0, 0, 1];
  function randomUnit(r) {
    const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z);
    return [s * Math.cos(a), z, s * Math.sin(a)];
  }
  // quaternions [x, y, z, w]
  const qAxis = (ax, a) => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qNorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  function qRot(q, v) {
    const [x, y, z, w] = q;
    const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w - iw * x - iy * z + iz * y, iy * w - iw * y - iz * x + ix * z, iz * w - iw * z - ix * y + iy * x];
  }
  function qSlerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], bb = b;
    if (d < 0) { d = -d; bb = b.map((v) => -v); }
    if (d > 0.9995) return qNorm(a.map((v, i) => lerp(v, bb[i], t)));
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((v, i) => v * wa + bb[i] * wb);
  }

  /* ---------------------------------------------------------------- mesh builder */
  class Mesh {
    constructor() { this.v = []; }
    // a vertex is {p, n, u, v, part, ao}
    tri(a, b, c) {
      for (const q of [a, b, c]) this.v.push(q.p[0], q.p[1], q.p[2], q.n[0], q.n[1], q.n[2], q.u, q.v, q.part, q.ao);
    }
    quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
    get triangles() { return this.v.length / 30; }
    array() { return new Float32Array(this.v); }
  }

  /* Generalised cylinder, icosphere blob helpers */
  function tube(M, pts, radii, sides, part, aoFn) {
    const n = pts.length; if (n < 2) return;
    const tang = pts.map((p, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let nrm = norm(cross(tang[0], Math.abs(tang[0][1]) < 0.9 ? UP : [1, 0, 0]));
    const rings = []; let vlen = 0;
    for (let i = 0; i < n; i++) {
      const t = tang[i];
      nrm = norm(sub(nrm, mul(t, dot(nrm, t))));
      const bin = cross(t, nrm);
      if (i > 0) vlen += len(sub(pts[i], pts[i - 1]));
      const ao = aoFn ? aoFn(pts[i], i / (n - 1)) : 1;
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * TAU, d = add(mul(nrm, Math.cos(a)), mul(bin, Math.sin(a)));
        ring.push({ p: add(pts[i], mul(d, radii[i])), n: d, u: k / sides, v: vlen * 30, part, ao });
      }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k];
      M.quad(a, d, c, b);
    }
  }

  /* Icosphere with per-vertex smooth normals, displaced by `shape(dir) → point`. */
  const icoCache = {};
  function icosphere(level) {
    if (icoCache[level]) return icoCache[level];
    const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let l = 0; l < level; l++) {
      const mid = {}, nf = [];
      const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mid[k] === undefined) { mid[k] = verts.length; verts.push(norm(add(verts[a], verts[b]))); } return mid[k]; };
      for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      faces = nf;
    }
    return (icoCache[level] = { verts, faces });
  }
  function blob(M, level, shape, normalFn, aoFn, part) {
    const { verts, faces } = icosphere(level);
    const P = verts.map(shape), N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of faces) {
      const fn = cross(sub(P[b], P[a]), sub(P[c], P[a]));
      for (const i of [a, b, c]) { N[i][0] += fn[0]; N[i][1] += fn[1]; N[i][2] += fn[2]; }
    }
    const V = P.map((p, i) => ({ p, n: normalFn(norm(N[i]), verts[i], p), u: 0, v: 0, part, ao: aoFn(verts[i], p) }));
    for (const [a, b, c] of faces) M.tri(V[a], V[c], V[b]);
  }

  /* ================================================================ RED SPRUCE
   * Narrow, straight-sided conical crown (width ≈ 0.3 × height) on a straight bole,
   * live crown over the upper 55–70 % with persistent dead stubs below, whorled
   * branches that droop slightly then turn up at the tips, ragged silhouette, and

  /* ================================================================ SKELETON GROWTH
   * ez-tree style: each branch is a chain of sections; at every section the heading is
   * perturbed (gnarliness, stronger on thin wood) and rotated toward the growth force
   * by strength / radius, so thin twigs bend more than the trunk. Children and leaves
   * are stratified along the parent and around it with a shuffled angular slot. */
  function growSkeleton(O, seed) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r();
    const B = O.branch, evergreen = O.type === 'evergreen', forceDir = norm(B.force.direction);
    const sk = { branches: [], leaves: [] };
    const queue = [{ o: [0, 0, 0], q: [0, 0, 0, 1], length: B.length[0], radius: B.radius[0], level: 0, sections: B.sections[0], segments: B.segments[0] }];
    const shuffled = (n) => { const a = Array.from({ length: n }, (_, k) => k); for (let k = n - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
    const sample = (secs, t) => {
      const f = clamp(t, 0, 1) * (secs.length - 1), i = Math.min(secs.length - 2, Math.floor(f)), a = f - i;
      return { o: lerp3(secs[i].o, secs[i + 1].o, a), q: qSlerp(secs[i].q, secs[i + 1].q, a), r: lerp(secs[i].r, secs[i + 1].r, a) };
    };
    const recordLeaf = (o, q, b, t) => {
      let size = O.leaves.size * (1 + R(-O.leaves.sizeVariance, O.leaves.sizeVariance));
      if (O.leaves.sizeByBranch) size *= O.leaves.sizeByBranch(b, t);
      sk.leaves.push({ o, q, size, pick: r(), level: b.level });
    };
    function children(count, level, secs) {
      const off = r(), start = B.start[level], step = (1 - start) / count, slots = shuffled(count);
      for (let i = 0; i < count; i++) {
        const t = start + (i + r()) * step, s = sample(secs, t);
        const ang = TAU * (off + (slots[i] + R(-0.5, 0.5)) / count);
        const tilt = (B.angle[level] + R(-1, 1) * (B.angleVariance || 0)) * DEG;
        const q = qNorm(qMul(s.q, qMul(qAxis(UP, ang), qAxis(XAXIS, tilt))));
        const length = B.length[level] * (evergreen ? 1 - t : 1) * (1 + R(-1, 1) * (B.lengthVariance || 0));
        queue.push({ o: s.o, q, length, radius: B.radius[level] * s.r, level, sections: B.sections[level], segments: B.segments[level] });
      }
    }
    function leaves(secs, b) {
      const L = O.leaves, off = r(), step = (1 - L.start) / L.count, slots = shuffled(L.count);
      for (let i = 0; i < L.count; i++) {
        const t = L.start + (i + r()) * step, s = sample(secs, t);
        const ang = TAU * (off + (slots[i] + R(-0.5, 0.5)) / L.count);
        recordLeaf(s.o, qNorm(qMul(s.q, qMul(qAxis(UP, ang), qAxis(XAXIS, L.angle * DEG)))), b, t);
      }
    }
    function grow(b) {
      let q = b.q.slice(), o = b.o.slice();
      const secLen = b.length / b.sections, secs = [];
      for (let i = 0; i <= b.sections; i++) {
        let rad = b.radius;
        if (i === b.sections && b.level === B.levels && !evergreen) rad = b.radius * 0.05;
        else if (evergreen && !b.dead) rad *= 1 - (i / b.sections) * (b.level === 0 ? 0.985 : 1);
        else rad *= 1 - B.taper[b.level] * (i / b.sections);
        secs.push({ o: o.slice(), q: q.slice(), r: rad });
        o = add(o, mul(qRot(q, UP), secLen));
        const g = Math.max(1, 1 / Math.sqrt(Math.max(rad, 1e-3) / (O.gnarlRadius || 0.1))) * B.gnarliness[b.level];
        q = qMul(q, qMul(qAxis(XAXIS, R(-g, g)), qAxis(ZAXIS, R(-g, g))));
        if (B.twist[b.level]) q = qMul(q, qAxis(UP, B.twist[b.level]));
        const up = qRot(q, UP), axis = cross(up, forceDir), s = len(axis);
        if (s > 1e-6) {
          const full = Math.atan2(s, dot(up, forceDir)), step = (b.force ?? B.force.strength) / Math.max(rad, 2e-3);
          q = qMul(qAxis(mul(axis, 1 / s), clamp(step, -full, full)), q);
        }
        q = qNorm(q);
      }
      sk.branches.push({ secs, segments: b.segments, level: b.level, dead: !!b.dead, length: b.length });
      if (b.dead) return;
      if (!evergreen) {
        const last = secs[secs.length - 1];
        if (b.level < B.levels) queue.push({ o: last.o, q: last.q, length: B.length[b.level + 1], radius: last.r, level: b.level + 1, sections: b.sections, segments: b.segments });
        else recordLeaf(last.o, last.q, b, 1);
      }
      if (b.level === B.levels) leaves(secs, b);
      else children(B.children[b.level], b.level + 1, secs);
      if (b.level === 0 && O.trunkExtras) O.trunkExtras({ secs, sample, queue, recordLeaf, R, b });
    }
    while (queue.length) grow(queue.shift());
    return sk;
  }

  /* ================================================================ MESHING
   * detail: sectionStride, segmentFactor, maxLevel, leafStride, leafScale,
   *         billboard ('double' | 'single'), noDead, core (crown core scale or 0). */
  function skeletonHeight(sk, O) {
    let h = 0;
    for (const b of sk.branches) for (const s of b.secs) h = Math.max(h, s.o[1]);
    for (const l of sk.leaves) h = Math.max(h, l.o[1] + Math.max(0, qRot(l.q, UP)[1]) * l.size * (O.leafAlong || 1));
    return h;
  }
  function meshBranches(M, sk, O, detail, C) {
    const k = C.scale;
    for (const br of sk.branches) {
      if (br.level > detail.maxLevel || (br.dead && detail.noDead)) continue;
      const segs = Math.max(3, Math.round(br.segments * detail.segmentFactor));
      const stride = br.level === 0 ? Math.max(1, Math.ceil(detail.sectionStride / 2)) : detail.sectionStride;
      const S = [];
      for (let i = 0; i < br.secs.length; i += stride) S.push(br.secs[i]);
      if ((br.secs.length - 1) % stride) S.push(br.secs[br.secs.length - 1]);
      let vlen = 0;
      const rings = S.map((s, i) => {
        if (i) vlen += len(sub(s.o, S[i - 1].o)) * k;
        const flare = br.level === 0 ? 1 + (O.flare || 0.5) * Math.exp(-s.o[1] / (O.flareHeight || 0.7)) : 1;
        const ring = [];
        for (let j = 0; j <= segs; j++) {
          const a = j / segs * TAU, d = qRot(s.q, [Math.cos(a), 0, Math.sin(a)]);
          const p = mul(add(s.o, mul(d, s.r * flare)), k);
          ring.push({ p, n: d, u: j / segs, v: vlen * 30, part: br.dead ? PART.DEAD : PART.BARK, ao: C.barkAO(p, br.level) });
        }
        return ring;
      });
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segs; j++)
        M.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]);
    }
  }
  function meshLeaves(M, sk, O, detail, C) {
    const k = C.scale, rolls = detail.billboard === 'double' ? [0, 1] : [0];
    for (let i = 0; i < sk.leaves.length; i += detail.leafStride) {
      const lf = sk.leaves[i], size = lf.size * detail.leafScale, reg = C.region(lf);
      let Y = qRot(lf.q, UP), X = qRot(lf.q, XAXIS);
      if (O.flatLeaves) { // spruce sprays lie roughly flat, tips turned up
        Y = norm([Y[0], Y[1] * (1 - O.flatLeaves) + O.leafLift, Y[2]]);
        const h = cross(UP, Y); X = len(h) > 1e-3 ? norm(h) : X;
      }
      const L = size * (O.leafAlong || 1), W = size * (O.leafAspect || 1);
      const base = sub(lf.o, mul(Y, L * (O.leafBack || 0)));
      for (const roll of rolls) {
        let Xr = roll ? norm(cross(Y, X)) : X;
        if (!roll && O.flatLeaves) Xr = norm(add(Xr, [0, -0.25, 0])); // shallow roof-like droop
        const w = roll ? W * (O.crossWidth || 1) : W;
        const cardN = norm(cross(Xr, Y)), nUp = cardN[1] < 0 ? mul(cardN, -1) : cardN;
        const corner = (sx, sy) => {
          const p = mul(add(base, add(mul(Xr, sx * w * 0.5), mul(Y, sy * L))), k);
          const across = (sx + 1) / 2;
          const u = reg.alongU ? lerp(reg.u0, reg.u1, sy) : lerp(reg.u0, reg.u1, across);
          const v = reg.alongU ? lerp(reg.v0, reg.v1, across) : lerp(reg.v1, reg.v0, sy);
          return { p, n: C.leafNormal(p, nUp), u, v, part: PART.CARD, ao: C.leafAO(p) };
        };
        M.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1));
      }
    }
  }

  /* ================================================================ RED SPRUCE
   * Narrow conical crown (width ≈ 0.3 × height) on a straight bole; live crown over
   * the upper 60–70 % with persistent dead stubs below; dense, near-horizontal branches
   * that droop slightly and turn up at the tips (growth force on thin wood); short
   * yellow-green needle sprays around each branch; reddish-brown flaky bark. */
  /* Growth FORMS. The same species grows very differently by where it stands:
   *   forest      the stand-grown default
   *   spire       narrow, short drooping branches (dense stands, exposed sites)
   *   open        open-grown: stout stem, long branches, live crown nearly to the ground
   *   suppressed  understorey tree: thin, sparse, short crown high on a wandering stem */
  const SPRUCE_FORMS = {
    forest: {}, spire: { cb: [0.36, 0.48], L1: [2.3, 2.9], angle: [104, 114], kids: [78, 92], rad: 0.165 },
    open: { cb: [0.07, 0.14], L1: [4.7, 5.5], angle: [92, 98], kids: [104, 120], rad: 0.25, flare: 0.95 },
    suppressed: { cb: [0.5, 0.62], L1: [2.8, 3.4], angle: [96, 108], kids: [40, 56], rad: 0.14, wander: 0.014, lenVar: 0.32 },
  };
  /* Conifer SPECIES, as departures from red spruce. */
  const CONIFERS = {
    spruce: {},
    fir: { cb: [0.16, 0.24], L1: [2.8, 3.3], angle: [89, 94], kids: [112, 128], rad: 0.17, flat: 0.95, leafCount: 8 },        // balsam fir: dense symmetrical spire, flat sprays held level
    bspruce: { cb: [0.3, 0.42], L1: [1.7, 2.2], angle: [108, 120], kids: [72, 90], rad: 0.14, wander: 0.008 },                 // black spruce: very narrow, short drooping branches
    wspruce: { cb: [0.13, 0.2], L1: [4.0, 4.6], angle: [94, 100], kids: [98, 114], rad: 0.21 },                               // white spruce: broader, crown low
    tamarack: { cb: [0.3, 0.4], L1: [3.4, 4.2], angle: [84, 96], kids: [44, 58], rad: 0.16, lenVar: 0.34, wander: 0.012, leafCount: 5, leafSize: 1.05, flat: 0.3 }, // open, airy
  };
  const coniferForm = (sp, form) => { const B = CONIFERS[sp] || {}; if (sp === 'spruce' || !sp) return SPRUCE_FORMS[form] || {};
    if (form === 'open') return { ...B, cb: B.cb.map((v) => v * 0.45), L1: B.L1.map((v) => v * 1.22), rad: B.rad * 1.2, flare: 0.9 };
    if (form === 'suppressed') return { ...B, cb: B.cb.map((v) => Math.min(0.7, v + 0.22)), kids: B.kids.map((v) => v * 0.55), wander: 0.014, lenVar: 0.3 };
    return B; };
  function spruceOptions(seed, form, sp) {
    const F = coniferForm(sp, form), pick = (v, a, b) => v ? v[0] + r() * (v[1] - v[0]) : a + r() * b;
    const r = rng(seed), H = 20, cb = pick(F.cb, 0.27, 0.1), L1 = pick(F.L1, 3.5, 0.6);
    return {
      type: 'evergreen', crownBase: cb, gnarlRadius: 0.05,
      flare: F.flare || 0.7, flareHeight: 0.6,
      branch: {
        levels: 1,
        angle: { 1: pick(F.angle, 99, 6) }, angleVariance: 7,
        children: { 0: Math.floor(pick(F.kids, 92, 16)) },
        force: { direction: [0, 1, 0], strength: 0.0011 },
        gnarliness: { 0: F.wander || 0.004, 1: 0.03 },
        length: { 0: H, 1: L1 }, lengthVariance: F.lenVar || 0.18,
        radius: { 0: F.rad || 0.19, 1: 0.3 },
        sections: { 0: 12, 1: 4 }, segments: { 0: 7, 1: 3 },
        start: { 1: cb }, taper: { 0: 1, 1: 1 }, twist: { 0: 0, 1: 0 },
      },
      leaves: {
        count: F.leafCount || 7, start: 0.1, angle: 52, size: F.leafSize || 1.25, sizeVariance: 0.2,
        sizeByBranch: (b) => clamp(0.35 + 0.65 * b.length / L1, 0.35, 1.1),
      },
      flatLeaves: F.flat == null ? 0.55 : F.flat, leafLift: 0.12, leafAlong: 1, leafAspect: 0.5, crossWidth: 0.6, leafBack: 0.05,
      trunkExtras({ secs, sample, queue, recordLeaf, R, b }) {
        // persistent dead lower branches
        for (let t = 0.035; t < cb - 0.01; t += R(0.012, 0.03)) {
          const s = sample(secs, t), ang = R(0, TAU), tilt = R(100, 118) * DEG;
          queue.push({ o: s.o, q: qNorm(qMul(s.q, qMul(qAxis(UP, ang), qAxis(XAXIS, tilt)))), length: R(0.25, 1.2) * (0.4 + t / cb), radius: s.r * 0.12, level: 1, sections: 2, segments: 3, dead: true, force: 0 });
        }
        // leader tuft: short sprays angled steeply up around the tip
        for (let i = 0; i < 6; i++) {
          const t = 0.93 + i * 0.011, s = sample(secs, t);
          recordLeaf(s.o, qNorm(qMul(s.q, qMul(qAxis(UP, R(0, TAU)), qAxis(XAXIS, R(14, 30) * DEG)))), { level: 0, length: 0.6 }, t);
        }
      },
    };
  }
  function spruceContext(sk, O) {
    const scale = 1 / skeletonHeight(sk, O), cb = O.crownBase;
    // crown envelope: max horizontal reach of sprays per height bin (unit space)
    const BINS = 24, env = new Array(BINS).fill(0);
    for (const l of sk.leaves) {
      const tip = add(l.o, mul(qRot(l.q, UP), l.size * 0.8));
      for (const p of [l.o, tip]) {
        const y = p[1] * scale, b = clamp(Math.floor(y * BINS), 0, BINS - 1);
        env[b] = Math.max(env[b], Math.hypot(p[0], p[2]) * scale);
      }
    }
    for (let i = BINS - 2; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] * 0.6);
    const envAt = (y) => { const f = clamp(y * BINS - 0.5, 0, BINS - 1), i = Math.min(BINS - 2, Math.floor(f)); return Math.max(0.004, lerp(env[i], env[i + 1], f - i)); };
    const C = {
      scale, envAt, crownBase: cb,
      region: () => Object.assign({ alongU: true }, REG.spruce),
      leafNormal(p, cardN) {
        const l = Math.hypot(p[0], p[2]), rad = l > 1e-4 ? [p[0] / l, 0, p[2] / l] : [0, 0, 0];
        return norm(add(add(mul(rad, 0.95), [0, 0.55, 0]), mul(cardN, 0.3)));
      },
      leafAO(p) {
        const t = clamp((p[1] - cb) / (1 - cb), 0, 1), rf = clamp(Math.hypot(p[0], p[2]) / envAt(p[1]), 0, 1.1);
        return clamp((0.26 + 0.74 * smoothstep(0, 1, rf)) * (0.6 + 0.4 * t), 0.12, 1);
      },
      barkAO(p, level) { return level === 0 ? 0.5 + 0.4 * smoothstep(0, cb, p[1]) : C.leafAO(p) * 0.8; },
    };
    return C;
  }
  /* ================================================================ SUGAR MAPLE
   * Clear straight bole to ~40–50 % of height, a few steeply ascending limbs, and a
   * dense rounded-ovoid crown (width ≈ 0.55 × height). Grey furrowed bark; clusters
   * of broad five-lobed leaves. */
  /*   forest      tall clear bole, ascending limbs, rounded crown
   *   open        open-grown: short stout bole, wide-spreading limbs, broad crown
   *   slender     pole: long thin bole, small narrow crown high up
   *   forked      two or three co-dominant stems from a low fork
   *   crooked     a wandering, leaning stem with irregular limbs */
  const MAPLE_FORMS = {
    forest: {}, open: { a1: [48, 58], kids: 7, L0: [6.5, 7.5], L1: [8.2, 9.2], rad: 0.37, start: [0.24, 0.32], flare: 0.7 },
    slender: { a1: [20, 27], kids: 4, L0: [11.5, 13], L1: [4.4, 5.2], rad: 0.21, start: [0.62, 0.7] },
    forked: { a1: [16, 23], kids: 3, L0: [5.5, 6.5], L1: [9.5, 10.5], rad: 0.33, start: [0.78, 0.9], wander: 0.02 },
    crooked: { a1: [34, 48], kids: 5, L0: [8.5, 10], L1: [6.2, 7.4], rad: 0.27, start: [0.42, 0.52], wander: 0.05, var: 14 },
  };
  /* Broadleaf SPECIES, as departures from sugar maple. */
  const BROADLEAVES = {
    maple: {},
    redmaple: { a1: [25, 35], kids: 6, L0: [8, 9.5], L1: [6, 7], rad: 0.27, start: [0.4, 0.5] },                                 // ascending limbs, narrower crown
    ybirch: { a1: [40, 52], kids: 5, L0: [7.5, 9], L1: [7, 8], rad: 0.3, start: [0.38, 0.48], wander: 0.03, var: 12, leaf: 1.15 }, // irregular, spreading
    wbirch: { a1: [22, 32], kids: 4, L0: [10, 12], L1: [4.6, 5.6], rad: 0.19, start: [0.5, 0.6], wander: 0.028, leaf: 1.1 },      // slender, light crown high up
  };
  const broadleafForm = (sp, form) => { const B = BROADLEAVES[sp] || {}; if (sp === 'maple' || !sp) return MAPLE_FORMS[form] || {};
    if (form === 'open') return { ...B, a1: B.a1.map((v) => v + 14), L0: B.L0.map((v) => v * 0.75), L1: B.L1.map((v) => v * 1.25), rad: B.rad * 1.25, start: B.start.map((v) => v * 0.6), flare: 0.7 };
    if (form === 'crooked') return { ...B, wander: 0.05, var: 14 };
    return B; };
  function mapleOptions(seed, form, sp) {
    const r = rng(seed), F = broadleafForm(sp, form), pick = (v, a, b) => v ? v[0] + r() * (v[1] - v[0]) : a + r() * b;
    return {
      type: 'deciduous', gnarlRadius: 0.08, flare: F.flare || 0.45, flareHeight: 0.8,
      branch: {
        levels: 3,
        angle: { 1: pick(F.a1, 30, 10), 2: 38 + r() * 8, 3: 42 }, angleVariance: F.var || 6,
        children: { 0: F.kids || 5 + (r() < 0.5 ? 1 : 0), 1: 4, 2: 3 },
        force: { direction: [0, 1, 0], strength: 0.0022 },
        gnarliness: { 0: F.wander || 0.012, 1: 0.04, 2: 0.05, 3: 0.05 },
        length: { 0: pick(F.L0, 9, 2), 1: pick(F.L1, 6.8, 0.8), 2: 4.0, 3: 1.8 }, lengthVariance: 0.15,
        radius: { 0: F.rad || 0.3, 1: 0.62, 2: 0.6, 3: 0.6 },
        sections: { 0: 8, 1: 6, 2: 3, 3: 2 }, segments: { 0: 9, 1: 6, 2: 4, 3: 3 },
        start: { 1: pick(F.start, 0.5, 0.08), 2: 0.25, 3: 0.2 },
        taper: { 0: 0.32, 1: 0.55, 2: 0.6, 3: 0.7 }, twist: { 0: 0, 1: 0.1, 2: 0, 3: 0 },
      },
      leaves: { count: 4, start: 0.15, angle: 40, size: F.leaf || 1.45, sizeVariance: 0.3 },
      leafAlong: 1, leafAspect: 1, crossWidth: 1, leafBack: 0.15,
    };
  }
  function crownEllipsoid(sk, scale) {
    const P = sk.leaves.map((l) => mul(l.o, scale));
    const c = P.reduce((a, p) => add(a, p), [0, 0, 0]).map((v) => v / Math.max(1, P.length));
    const pct = (vals) => { vals.sort((a, b) => a - b); return vals[Math.floor(vals.length * 0.92)] || 0.1; };
    return { c, r: [0, 1, 2].map((i) => Math.max(0.05, pct(P.map((p) => Math.abs(p[i] - c[i]))) * 1.05)), P };
  }
  function broadleafContext(sk, O, reg) {
    const scale = 1 / skeletonHeight(sk, O), E = crownEllipsoid(sk, scale);
    const local = (p) => [(p[0] - E.c[0]) / E.r[0], (p[1] - E.c[1]) / E.r[1], (p[2] - E.c[2]) / E.r[2]];
    const C = {
      scale, E,
      region: (lf) => Array.isArray(reg) ? reg[lf.pick < 0.5 ? 0 : 1] : reg,
      leafNormal(p, cardN) { const q = local(p); return norm(add(mul(norm([q[0], q[1] + 0.25, q[2]]), 0.78), mul(cardN, 0.22))); },
      leafAO(p) {
        const q = local(p), rho = len(q), h = clamp(q[1] * 0.5 + 0.5, 0, 1);
        return clamp((0.2 + 0.8 * smoothstep(0.3, 1.0, rho)) * (0.64 + 0.36 * h), 0.1, 1);
      },
      barkAO(p, level) { return level === 0 && p[1] < E.c[1] - E.r[1] ? 0.55 + 0.35 * clamp(p[1] / Math.max(0.05, E.c[1] - E.r[1]), 0, 1) : C.leafAO(p) * 0.85 + 0.05; },
    };
    return C;
  }
  /* Solid crown core shaped to the actual leaf distribution: for each direction take
   * the reach of the leaves lying near that direction. */
  function broadleafCore(M, C, depth, far, level) {
    const { c, r, P } = C.E;
    const rel = P.map((p) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]]; const l = len(q) || 1e-4; return { d: mul(q, 1 / l), l }; });
    const reach = (d) => {
      let best = 0.35, wsum = 0, acc = 0;
      for (const e of rel) { const cd = dot(d, e.d); if (cd > 0.82) { best = Math.max(best, e.l * cd); const w = (cd - 0.82); acc += e.l * w; wsum += w; } }
      return wsum ? lerp(acc / wsum, best, 0.6) : best;
    };
    blob(M, level,
      (d) => { const s = reach(d) * depth; return [c[0] + d[0] * r[0] * s, c[1] + d[1] * r[1] * s, c[2] + d[2] * r[2] * s]; },
      (n, d, p) => norm(add(mul(n, 0.5), mul(C.leafNormal(p, UP), 0.5))),
      (d) => far ? clamp(0.62 + 0.38 * (d[1] * 0.5 + 0.5), 0.2, 1) * 0.85 : clamp(0.26 + 0.24 * (d[1] * 0.5 + 0.5), 0.2, 0.55),
      PART.SOLID);
  }
  /* ================================================================ UNDERSTOREY SHRUB
   * Hobblebush-like: several arching stems from the base with large, broad leaves. */
  /* Shrub KINDS. hobble: the broad-leaved understorey shrub above. alder: a tall clump of crooked, upright stems
   * (speckled alder, willow) with small leaves carried in the upper half. heath: a low, dense, twiggy mound with
   * small leaves (blueberry, lambkill, huckleberry, Labrador tea). */
  function buildShrub(seed, kind) {
    const r = rng(seed);
    if (kind === 'alder' || kind === 'heath') {
      const A = kind === 'alder';
      const O = {
        type: 'deciduous', gnarlRadius: 0.03, flare: 0, flareHeight: 1,
        branch: {
          levels: 2, angle: { 1: A ? 13 + r() * 9 : 38 + r() * 16, 2: A ? 48 : 58 }, angleVariance: A ? 9 : 16,
          children: { 0: A ? 7 + Math.floor(r() * 3) : 13 + Math.floor(r() * 4), 1: A ? 6 : 5 },
          force: { direction: [0, 1, 0], strength: A ? 0.0012 : -0.0002 },
          gnarliness: { 0: 0.05, 1: A ? 0.11 : 0.14, 2: 0.1 },
          length: { 0: 0.1, 1: A ? 2.7 : 1.25, 2: A ? 0.7 : 0.5 }, lengthVariance: A ? 0.3 : 0.4,
          radius: { 0: A ? 0.06 : 0.035, 1: A ? 0.5 : 0.55, 2: 0.55 }, sections: { 0: 2, 1: A ? 7 : 4, 2: 3 }, segments: { 0: 4, 1: A ? 5 : 3, 2: 3 },
          start: { 1: 0.0, 2: A ? 0.42 : 0.2 }, taper: { 0: 0.2, 1: 0.65, 2: 0.7 }, twist: { 0: 0, 1: A ? 0.15 : 0, 2: 0 },
        },
        leaves: { count: A ? 4 : 5, start: A ? 0.1 : 0.05, angle: 50, size: A ? 0.4 : 0.26, sizeVariance: 0.35 },
        leafAlong: 1, leafAspect: 1, crossWidth: 1, leafBack: 0.2,
      };
      const sk = growSkeleton(O, seed), C = broadleafContext(sk, O, A ? REG.birch : REG.shrub);
      return [
        { sectionStride: 1, segmentFactor: 1, maxLevel: 2, leafStride: 1, leafScale: 1, billboard: 'double', core: A ? 0 : 0.45 },
        { sectionStride: 2, segmentFactor: 0.6, maxLevel: 1, leafStride: 2, leafScale: 1.4, billboard: 'single', core: A ? 0.55 : 0.85, far: true },
      ].map((d) => { const M = new Mesh(); meshBranches(M, sk, O, d, C); if (d.core) broadleafCore(M, C, d.core, !!d.far, 1); meshLeaves(M, sk, O, d, C); return M; });
    }
    const O = {
      type: 'deciduous', gnarlRadius: 0.02, flare: 0, flareHeight: 1,
      branch: {
        levels: 2, angle: { 1: 28 + r() * 10, 2: 55 }, angleVariance: 10,
        children: { 0: 5, 1: 4 }, force: { direction: [0, 1, 0], strength: -0.0004 },
        gnarliness: { 0: 0.05, 1: 0.06, 2: 0.06 },
        length: { 0: 0.12, 1: 2.0, 2: 0.75 }, lengthVariance: 0.25,
        radius: { 0: 0.05, 1: 0.7, 2: 0.6 }, sections: { 0: 2, 1: 5, 2: 3 }, segments: { 0: 4, 1: 4, 2: 3 },
        start: { 1: 0.0, 2: 0.35 }, taper: { 0: 0.2, 1: 0.6, 2: 0.7 }, twist: { 0: 0, 1: 0, 2: 0 },
      },
      leaves: { count: 3, start: 0.2, angle: 55, size: 0.6, sizeVariance: 0.25 },
      leafAlong: 1, leafAspect: 1, crossWidth: 1, leafBack: 0.2,
    };
    const sk = growSkeleton(O, seed), C = broadleafContext(sk, O, REG.shrub);
    return [
      { sectionStride: 1, segmentFactor: 1, maxLevel: 2, leafStride: 1, leafScale: 1, billboard: 'double', core: 0.5 },
      { sectionStride: 2, segmentFactor: 0.6, maxLevel: 1, leafStride: 2, leafScale: 1.35, billboard: 'single', core: 0.85, far: true },
    ].map((d) => { const M = new Mesh(); meshBranches(M, sk, O, d, C); broadleafCore(M, C, d.core, !!d.far, 1); meshLeaves(M, sk, O, d, C); return M; });
  }

  /* ================================================================ GROUND VEGETATION */
  /* Sedge / grass tuft: arching, tapering blades. */
  function buildSedge(seed, fine) {
    const r = rng(seed), M = new Mesh();
    bladeTuft(M, r, { n: 16 + Math.floor(r() * 8), H: [0.6, 1], lean: [0.1, 0.55], curl: [0.3, 1.1], w: [0.014, 0.024], spread: 0.07, seg: 4 }, fine);
    return [M];
  }
  /* Generic blade tuft: n arching, tapering blades. O = {n, H:[a,b], lean:[a,b], curl:[a,b], w:[a,b], spread, seg} */
  function bladeTuft(M, r, O, fine) {
    const R = (a, b) => a + (b - a) * r();
    for (let i = 0; i < O.n; i++) {
      const az = r() * TAU, out = [Math.cos(az), 0, Math.sin(az)], side = [-Math.sin(az), 0, Math.cos(az)];
      const base = mul(out, R(0, O.spread)), H = R(O.H[0], O.H[1]), lean = R(O.lean[0], O.lean[1]), curl = R(O.curl[0], O.curl[1]), w0 = R(O.w[0], O.w[1]), N = O.seg || 4;
      let p = base; const rows = [];
      for (let k = 0; k <= N; k++) {
        const s = k / N, th = lean + curl * s * s;
        if (k) p = add(p, add(mul(out, Math.sin(th) * H / N), [0, Math.cos(th) * H / N, 0]));
        const w = w0 * (1 - s * (O.taper == null ? 0.92 : O.taper)), t = norm(add(mul(out, Math.sin(th)), [0, Math.cos(th), 0]));
        // Roll about the centreline, keeping the same silhouette at both distances.
        const roll = Math.sin(az * 3) * s * (O.round ? 0.18 : 0.85);
        const across = add(mul(side, Math.cos(roll)), mul(cross(side, t), Math.sin(roll)));
        const face = cross(across, t), ridge = O.round ? 0.78 : 0.28;
        rows.push((fine ? [-1, 0, 1] : [-1, 1]).map((u) => ({
          p: add(p, add(mul(across, w * u), mul(face, w * ridge * (1 - Math.abs(u))))),
          n: norm(add(add(face, mul(across, ridge * u)), [0, 0.27, 0])),
          u: 0.5 + u * 0.5, v: s, part: PART.BLADE,
          ao: (0.34 + 0.66 * s) * (u ? 0.9 : 1) * (0.96 + 0.04 * Math.sin(az * 7))
        })));
      }
      for (let k = 0; k < N; k++) for (let j = 1; j < rows[k].length; j++)
        M.quad(rows[k][j - 1], rows[k + 1][j - 1], rows[k + 1][j], rows[k][j]);
    }
  }
  /* Upland grass tuft (hair grass / fescue): many fine, short, spreading blades. */
  function buildGrass(seed, fine) {
    const r = rng(seed), M = new Mesh();
    bladeTuft(M, r, { n: 26 + Math.floor(r() * 10), H: [0.45, 1.0], lean: [0.15, 0.8], curl: [0.4, 1.4], w: [0.008, 0.015], spread: 0.1, seg: 3 }, fine);
    return [M];
  }
  /* Soft rush: a dense clump of stiff, near-vertical, needle-thin stems. */
  function buildRush(seed, fine) {
    const r = rng(seed), M = new Mesh();
    bladeTuft(M, r, { n: 30 + Math.floor(r() * 12), H: [0.6, 1.0], lean: [0.02, 0.28], curl: [0.0, 0.35], w: [0.006, 0.010], spread: 0.09, seg: 2, taper: 0.7, round: true }, fine);
    return [M];
  }
  /* Cattail: tall strap leaves, near vertical, and a few stalks carrying the brown seed spike. */
  function buildCattail(seed, fine) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r(), M = new Mesh();
    bladeTuft(M, r, { n: 9 + Math.floor(r() * 5), H: [0.7, 1.0], lean: [0.03, 0.2], curl: [0.05, 0.5], w: [0.012, 0.02], spread: 0.1, seg: 4, taper: 0.8 }, fine);
    const stalks = 2 + Math.floor(r() * 3);
    for (let i = 0; i < stalks; i++) {
      const a = r() * TAU, d = R(0.01, 0.09), x = Math.cos(a) * d, z = Math.sin(a) * d, h = R(0.72, 0.9), lx = R(-0.04, 0.04), lz = R(-0.04, 0.04);
      const at = (t) => [x + lx * t, h * t, z + lz * t];
      tube(M, [at(0), at(0.78)], [0.006, 0.005], 3, PART.BLADE, () => 0.7);
      tube(M, [at(0.78), at(0.80), at(0.95), at(0.97)], [0.006, 0.02, 0.02, 0.005], 5, 0, () => 0.9); // the spike, drawn as bark
      tube(M, [at(0.97), at(1.06)], [0.004, 0.001], 3, PART.BLADE, () => 0.9);
    }
    return [M];
  }
  /* Bunchberry patch: a few low whorls of leaves on short stems, some flowering. */
  function buildForb(seed, fine) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r(), M = new Mesh(), n = 5 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = R(0, 0.55), c = [Math.cos(a) * d, R(0.55, 1.0), Math.sin(a) * d];
      const reg = REG.forb[Math.floor(r() * 4)], size = R(0.55, 0.8);
      const tiltAx = norm([R(-1, 1), 0, R(-1, 1)]), tilt = R(0, 0.35), q = qMul(qAxis(tiltAx, tilt), qAxis(UP, r() * TAU));
      const X = qRot(q, XAXIS), Z = qRot(q, ZAXIS), nn = qRot(q, UP);
      // Arch each whorl up from its stem, then turn the outer leaf tips down.
      const V = (x, z) => {
        const radial = add(mul(X, x), mul(Z, z)), r = Math.hypot(x, z);
        const h = fine ? r * (0.37 - 0.33 * r) : 0;
        return { p: add(c, mul(add(radial, mul(nn, h)), size * 0.5)),
          n: norm(add(nn, mul(radial, (0.66 * r - 0.37) / (r || 1)))),
          u: reg.u0 + (x + 1) * 0.5 * (reg.u1 - reg.u0), v: reg.v0 + (z + 1) * 0.5 * (reg.v1 - reg.v0),
          part: PART.CARD, ao: 0.73 + 0.23 * Math.min(1, r) };
      };
      const step = fine ? 0.5 : 2;
      for (let x = -1; x < 1; x += step) for (let z = -1; z < 1; z += step)
        M.quad(V(x, z), V(x, z + step), V(x + step, z + step), V(x + step, z));
      tube(M, [[c[0] * 0.8, 0, c[2] * 0.8], c], [0.02, 0.012], 3, PART.BLADE, () => 0.5);
    }
    return [M];
  }

  /* ================================================================ DEADWOOD
   * Standing dead trees (snags), fallen logs and stumps. */
  /* Snag: a spruce or maple skeleton with no foliage, weathered to bare wood, the top
   * snapped off somewhere above mid-height and the finer branches shed. */
  function buildSnag(seed) {
    const r = rng(seed), conifer = seed % 2 === 0;
    const O = conifer ? spruceOptions(seed) : mapleOptions(seed), sk = growSkeleton(O, seed * 7 + 3);
    const C = conifer ? spruceContext(sk, O) : broadleafContext(sk, O, REG.maple);
    const cut = 0.55 + r() * 0.4, keep = 0.35 + r() * 0.4; // break height (unit space); share of side branches still attached
    const levels = [
      { sectionStride: 1, segmentFactor: 1, maxLevel: conifer ? 1 : 2 },
      { sectionStride: 3, segmentFactor: 0.6, maxLevel: conifer ? 0 : 1 },
    ];
    return levels.map((d) => {
      const full = new Mesh(), M = new Mesh();
      meshBranches(full, sk, O, d, C);
      // Keep whole triangles below the break; drop a deterministic share of the branch triangles by position.
      const v = full.v;
      for (let t = 0; t < v.length; t += 30) {
        const y = Math.max(v[t + 1], v[t + 11], v[t + 21]); if (y > cut) continue;
        const rad = Math.hypot(v[t], v[t + 2]), h = Math.sin(Math.floor(v[t + 1] * 23) * 12.9898 + Math.floor(Math.atan2(v[t + 2], v[t]) * 3) * 78.233) * 43758.5453;
        if (rad > 0.035 && (h - Math.floor(h)) > keep) continue;
        for (let q = 0; q < 30; q += 10) { for (let c = 0; c < 10; c++) M.v.push(c === 8 ? PART.DEAD : c === 9 ? Math.max(0.75, v[t + q + c]) : v[t + q + c]); }
      }
      return M;
    });
  }
  /* Fallen log: lies along X, unit length, resting on the ground; a slight sweep, a taper,
   * a few branch stubs. Drawn as bark, which the renderer mosses over on its upper side. */
  function buildLog(seed) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r(), M = new Mesh();
    const r0 = R(0.011, 0.019), r1 = r0 * R(0.55, 0.85), bow = R(-0.03, 0.03), n = 7, pts = [], radii = [];
    for (let i = 0; i <= n; i++) { const t = i / n, rad = lerp(r0, r1, t); pts.push([t - 0.5, rad * 0.8, bow * Math.sin(t * Math.PI)]); radii.push(rad); }
    tube(M, pts, radii, 8, PART.BARK, () => 0.8);
    // end caps
    for (const [i, sgn] of [[0, -1], [n, 1]]) { const c = pts[i], rad = radii[i];
      for (let k = 0; k < 8; k++) { const a0 = k / 8 * TAU, a1 = (k + 1) / 8 * TAU, V = (a) => ({ p: [c[0], c[1] + Math.cos(a) * rad, c[2] + Math.sin(a) * rad], n: [sgn, 0, 0], u: 0.5, v: 0, part: PART.DEAD, ao: 0.7 });
        M.tri({ p: c, n: [sgn, 0, 0], u: 0.5, v: 0, part: PART.DEAD, ao: 0.6 }, V(a0), V(a1)); } }
    const stubs = 2 + Math.floor(r() * 4);
    for (let i = 0; i < stubs; i++) { const t = R(0.15, 0.9), a = R(-0.3, Math.PI + 0.3), rad = lerp(r0, r1, t), b = [t - 0.5, rad * 0.8, bow * Math.sin(t * Math.PI)];
      const d = [R(-0.3, 0.3), Math.sin(a), Math.cos(a)], L = R(0.03, 0.12);
      tube(M, [b, add(b, mul(d, L))], [rad * 0.3, rad * 0.12], 4, PART.DEAD, () => 0.8); }
    return [M];
  }
  /* A metre of boardwalk along x, its walking surface at y = 0: seven planks across, two stringers, a pair of posts and their cap (the
   * posts run down 3 m, into the ground). Drawn at scale 1 by wetlandscene.js, laid end to end along a line. */
  function buildDeck(seed) {
    const r = rng(seed), M = new Mesh();
    const box = (x0, x1, y0, y1, z0, z1, ao, tw) => { const C = (a, b, c) => [a ? x1 : x0, b ? y1 : y0, c ? z1 : z0], f = (n, q) => { const V = q.map((p, i) => ({ p, n, u: 0.2 + (tw || 0) + (i === 1 || i === 2 ? 0.5 : 0), v: (tw || 0) * 9 + (i > 1 ? 1 : 0), part: PART.BARK, ao })); M.tri(V[0], V[1], V[2]); M.tri(V[0], V[2], V[3]); };
      f([0, 1, 0], [C(0, 1, 0), C(0, 1, 1), C(1, 1, 1), C(1, 1, 0)]); f([0, -1, 0], [C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1)]); f([1, 0, 0], [C(1, 0, 0), C(1, 1, 0), C(1, 1, 1), C(1, 0, 1)]); f([-1, 0, 0], [C(0, 0, 0), C(0, 0, 1), C(0, 1, 1), C(0, 1, 0)]); f([0, 0, 1], [C(0, 0, 1), C(1, 0, 1), C(1, 1, 1), C(0, 1, 1)]); f([0, 0, -1], [C(0, 0, 0), C(0, 1, 0), C(1, 1, 0), C(1, 0, 0)]); };
    for (let i = 0; i < 7; i++) { const a = r() * 0.02 - 0.01, y = r() * 0.006; box(i / 7 + 0.006, (i + 1) / 7 - 0.006, -0.042 - y, -y, -0.7 + a, 0.7 + a, 0.8 + 0.2 * r(), r()); }
    for (const z of [-0.5, 0.42]) box(0, 1, -0.19, -0.044, z, z + 0.08, 0.5, r()); if (seed % 2) { box(0.42, 0.52, -0.3, -0.19, -0.66, 0.66, 0.5, r()); for (const z of [-0.6, 0.5]) box(0.42, 0.52, -3, -0.19, z, z + 0.1, 0.6, r()); }
    return [M];
  }
  /* Stump: unit height, flared at the base, with a splintered top. */
  function buildStump(seed) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r(), M = new Mesh(), rb = R(0.28, 0.4);
    tube(M, [[0, -0.05, 0], [0, 0.15, 0], [0, 0.6, 0], [0, 0.92, 0]], [rb * 1.35, rb * 1.05, rb * 0.9, rb * 0.85], 9, PART.BARK, (p, t) => 0.55 + 0.4 * t);
    const top = 0.92, pk = [];
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; pk.push({ p: [Math.cos(a) * rb * 0.85, top + R(0, 0.14), Math.sin(a) * rb * 0.85], n: [0, 1, 0], u: 0.5, v: 0, part: PART.DEAD, ao: 0.9 }); }
    const c = { p: [R(-0.05, 0.05), top + R(-0.03, 0.05), R(-0.05, 0.05)], n: [0, 1, 0], u: 0.5, v: 0, part: PART.DEAD, ao: 0.7 };
    for (let k = 0; k < 9; k++) M.tri(c, pk[(k + 1) % 9], pk[k]);
    return [M];
  }

  /* Rock / boulder: a lumpy, slightly flattened stone about one unit across, sunk a quarter into the ground.
   * Scaled by its diameter in metres; drawn with the rock texture and mossed on top by the renderer. */
  function buildRock(seed) {
    const r = rng(seed), R = (a, b) => a + (b - a) * r(), M = new Mesh();
    const f = [R(1.3, 2.4), R(1.3, 2.4), R(1.3, 2.4)], ph = [R(0, 6), R(0, 6), R(0, 6)], sq = R(0.5, 0.8), ax = R(0.8, 1.25), az = R(0.8, 1.25), facet = R(0.05, 0.16);
    const { verts, faces } = icosphere(2);
    const P = verts.map((d) => {
      const lump = 1 + 0.2 * Math.sin(d[0] * f[0] * 2 + ph[0]) * Math.sin(d[1] * f[1] * 2 + ph[1]) + 0.13 * Math.sin(d[2] * f[2] * 3 + ph[2]) + facet * Math.sin(d[0] * 7 + ph[1]) * Math.sin(d[2] * 6 + ph[0]);
      return [d[0] * 0.5 * ax * lump, (d[1] * 0.5 * sq * lump) + 0.5 * sq - 0.25 * sq, d[2] * 0.5 * az * lump];
    });
    const N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of faces) { const fn = cross(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) { N[i][0] += fn[0]; N[i][1] += fn[1]; N[i][2] += fn[2]; } }
    const V = P.map((p, i) => { let n = norm(N[i]); if (dot(n, verts[i]) < 0) n = mul(n, -1); return { p, n, u: Math.atan2(verts[i][2], verts[i][0]) / TAU + 0.5, v: p[1] * 30, part: PART.BARK, ao: 0.55 + 0.45 * clamp(p[1] / (0.5 * sq) + 0.3, 0, 1) }; });
    for (const [a, b, c] of faces) M.tri(V[a], V[c], V[b]);
    return [M];
  }

  function buildModels() {
    const pack = (meshes) => ({ lods: meshes.map((m) => m.array()), triangles: meshes.map((m) => m.triangles) });
    return {
      shrub: [7703, 7919, 7937].map((s) => pack(buildShrub(s))),
      alder: [7411, 7433, 7451].map((s) => pack(buildShrub(s, 'alder'))),
      heath: [7511, 7523, 7541].map((s) => pack(buildShrub(s, 'heath'))),
      sedge: [9101, 9203].map((s) => pack([...buildSedge(s, true), ...buildSedge(s, false)])),
      forb: [9301, 9402].map((s) => pack([...buildForb(s, true), ...buildForb(s, false)])),
      grass: [9501, 9602].map((s) => pack([...buildGrass(s, true), ...buildGrass(s, false)])),
      rush: [9701, 9802].map((s) => pack([...buildRush(s, true), ...buildRush(s, false)])),
      cattail: [9901, 9952].map((s) => pack([...buildCattail(s, true), ...buildCattail(s, false)])),
      snag: [601, 602, 603, 604].map((s) => pack(buildSnag(s))),
      log: [701, 702, 703].map((s) => pack(buildLog(s))),
      deck: [721, 722].map((s) => pack(buildDeck(s))),
      stump: [801, 802].map((s) => pack(buildStump(s))),
      // Stones from rockgen.js (broken and worn, three levels of detail) where it is loaded; else the lumpy ones below.
      rock: typeof OzoneRockGen !== 'undefined' ? [['boulder', 811], ['block', 823], ['boulder', 839], ['rubble', 853], ['slab', 867], ['shelf', 881], ['cobble', 887]].map(([k, s]) => { const r = OzoneRockGen.make(k, s); return { lods: r.lods, triangles: r.triangles }; }) : [811, 823, 839, 853, 867].map((s) => pack(buildRock(s))),
    };
  }

  window.HRDEMTrees = { buildModels, PART, REG, FLOATS_PER_VERTEX: 10 };
})();
