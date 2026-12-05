/* OZONE Terrain & Vegetation Engine — the terrain in CHUNKS, each at a level of detail (TerrainLOD). No DOM, no WebGL.
 *
 * The terrain mesh is one grid of vertices, w × h, at the resolution the elevation was delivered (1 m for a 500 m HRDEM
 * square). It used to be drawn as one block of triangles: every cell, every frame, whether it was behind the viewer or a
 * kilometre off. Here the SAME vertices are indexed in chunks (64 × 64 cells; 32 on a small grid), and each chunk at several
 * levels: level 0 uses every vertex, level 1 every second, level 2 every fourth, … Nothing is added to the vertex buffer and
 * nothing in it moves, so the mesh is still patched in place by the sculpting tools and read by the grass.
 *
 * Each frame the renderer (app.js) draws only the chunks in view, and each at the coarsest level whose ERROR on the screen is
 * under a tolerance: a chunk's error at a level is the largest height difference, over all of its full-resolution vertices,
 * between the surface and that level's coarser surface. So flat ground is simplified close by and broken ground stays fine,
 * and what lies on the terrain (a road, a channel's banks, water's shoreline) is never off by more than the tolerance.
 *
 * SEAMS. Two chunks side by side may differ by one level (never more: select() sees to it). The finer one then draws its
 * edge strip toward the coarser neighbour in a second form that uses only the vertices the neighbour has on that edge, so
 * the surface has no cracks and no T-junctions. A chunk at a level is therefore nine index ranges — the interior, and each
 * of its four edge strips in two forms — and the renderer draws the interior and four strips.
 *
 * Indices are the vertex numbers of the whole grid (j·w + i), triangles wound as the single mesh's were. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.TerrainLOD = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SIDES = 4, PARTS = 1 + SIDES * 2; // interior; then for west, east, north, south: the full strip, the stitched strip
  /** Where an axis of `cells` cells is cut into chunks of `C`: the last takes the remainder (half a chunk to one and a half; a grid smaller than that is one chunk). */
  function cuts(cells, C) { const a = [0]; let p = 0; while (cells - p >= C * 1.5) { p += C; a.push(p); } a.push(cells); return a; }
  /** The positions a span of m cells keeps at a step: 0, step, 2·step, … and always its end. */
  function steps(m, step) { const a = []; for (let p = 0; p < m; p += step) a.push(p); a.push(m); return a; }

  /**
   * Index the grid in chunks. Returns
   *   indices      Uint32Array, all ranges end to end
   *   chunks       [{ i0, j0, mi, mj, levels, ci, cj, ymin, ymax, err: Float32Array(levels) }]
   *   ranges       Int32Array: for chunk c, level l, part p → [first index, count] at ((c·L + l)·PARTS + p)·2
   *   nx, nz, L    chunks across and down, and the number of levels (a chunk may have fewer: chunk.levels)
   */
  function build(w, h, opt) {
    opt = opt || {};
    const cells = Math.max(w, h) - 1, C = opt.chunk || (cells >= 384 ? 64 : 32), L = opt.levels || (C >= 64 ? 5 : 4);
    const cx = cuts(w - 1, C), cz = cuts(h - 1, C), nx = cx.length - 1, nz = cz.length - 1, chunks = [];
    let cap = Math.ceil((w - 1) * (h - 1) * 6 * 1.6) + nx * nz * L * 512, out = new Uint32Array(cap), q = 0;
    const need = (n) => { if (q + n <= cap) return; cap = Math.ceil((cap + n) * 1.5); const o = new Uint32Array(cap); o.set(out.subarray(0, q)); out = o; };
    // one triangle, wound like the single mesh's (k, k+w, k+1): in grid coordinates its cross product is negative
    const tri = (a, b, c) => {
      const ai = a % w, aj = (a - ai) / w, bi = b % w, bj = (b - bi) / w, ci = c % w, cj = (c - ci) / w, cr = (bi - ai) * (cj - aj) - (bj - aj) * (ci - ai);
      if (cr === 0) return; need(3); out[q++] = a; if (cr < 0) { out[q++] = b; out[q++] = c; } else { out[q++] = c; out[q++] = b; }
    };
    // triangles between two chains of vertices that run the same way (po, pi: where each vertex is along them)
    const zip = (outer, po, inner, pi) => {
      let a = 0, b = 0; const A = outer.length - 1, B = inner.length - 1; if (B < 0) return;
      while (a < A || b < B) {
        const stepOuter = b >= B ? true : a >= A ? false : po[a + 1] <= pi[b + 1];
        if (stepOuter) { tri(outer[a], inner[b], outer[a + 1]); a++; } else { tri(outer[a], inner[b], inner[b + 1]); b++; }
      }
    };
    const ranges = new Int32Array(nx * nz * L * PARTS * 2);
    for (let cj = 0; cj < nz; cj++) for (let ci = 0; ci < nx; ci++) {
      const i0 = cx[ci], j0 = cz[cj], mi = cx[ci + 1] - i0, mj = cz[cj + 1] - j0, c = chunks.length;
      // a level needs two steps each way at least, so that an edge strip has an inner row to meet
      let levels = 1; while (levels < L && Math.ceil(mi / (1 << levels)) >= 2 && Math.ceil(mj / (1 << levels)) >= 2) levels++;
      chunks.push({ i0, j0, mi, mj, levels, ci, cj, ymin: 0, ymax: 0, err: new Float32Array(levels) });
      for (let l = 0; l < levels; l++) {
        const s = 1 << l, X = steps(mi, s), Z = steps(mj, s), a = X.length - 1, b = Z.length - 1, at = (x, z) => (j0 + z) * w + i0 + x;
        const base = (c * L + l) * PARTS * 2, mark = (p, from) => { ranges[base + p * 2] = from; ranges[base + p * 2 + 1] = q - from; };
        let from = q;
        for (let z = 1; z < b - 1; z++) for (let x = 1; x < a - 1; x++) { const k = at(X[x], Z[z]), kr = at(X[x + 1], Z[z]), kd = at(X[x], Z[z + 1]), kdr = at(X[x + 1], Z[z + 1]); tri(k, kd, kr); tri(kr, kd, kdr); }
        mark(0, from);
        // the four strips: an outer chain on the chunk's edge, an inner chain one step in (without its two ends, so the
        // corner cell is split along its diagonal between the two strips that meet there)
        const X2 = steps(mi, s * 2), Z2 = steps(mj, s * 2), inX = X.slice(1, a), inZ = Z.slice(1, b);
        const strip = (p, outerPos, innerPos, vo, vi) => { const f = q; zip(outerPos.map(vo), outerPos, innerPos.map(vi), innerPos); mark(p, f); };
        strip(1, Z, inZ, (z) => at(0, z), (z) => at(X[1], z)); strip(2, Z2, inZ, (z) => at(0, z), (z) => at(X[1], z));                 // west
        strip(3, Z, inZ, (z) => at(mi, z), (z) => at(X[a - 1], z)); strip(4, Z2, inZ, (z) => at(mi, z), (z) => at(X[a - 1], z));       // east
        strip(5, X, inX, (x) => at(x, 0), (x) => at(x, Z[1])); strip(6, X2, inX, (x) => at(x, 0), (x) => at(x, Z[1]));                 // north (j0)
        strip(7, X, inX, (x) => at(x, mj), (x) => at(x, Z[b - 1])); strip(8, X2, inX, (x) => at(x, mj), (x) => at(x, Z[b - 1]));       // south
      }
    }
    return { indices: out.slice(0, q), chunks, ranges, nx, nz, L, C, w, h };
  }

  /**
   * A chunk's height range and its error at each level, from the vertex heights (`y(k)` for vertex k, as drawn).
   * The error of a level is the largest |height − the level's surface| over the chunk's vertices; the level's surface between
   * its kept vertices is taken as bilinear, which is within a hair of the two triangles that are drawn.
   */
  function measure(T, c, y) {
    const ch = T.chunks[c], w = T.w, { i0, j0, mi, mj } = ch; let lo = Infinity, hi = -Infinity;
    for (let z = 0; z <= mj; z++) for (let x = 0, k = (j0 + z) * w + i0; x <= mi; x++, k++) { const v = y(k); if (v < lo) lo = v; if (v > hi) hi = v; }
    ch.ymin = lo; ch.ymax = hi; ch.err[0] = 0;
    for (let l = 1; l < ch.levels; l++) {
      const s = 1 << l; let e = 0;
      for (let z = 0; z <= mj; z++) {
        const z0 = Math.min(Math.floor(z / s) * s, mj), z1 = Math.min(z0 + s, mj), tz = z1 > z0 ? (z - z0) / (z1 - z0) : 0;
        for (let x = 0; x <= mi; x++) {
          const x0 = Math.min(Math.floor(x / s) * s, mi), x1 = Math.min(x0 + s, mi); if (x === x0 && z === z0) continue;
          const tx = x1 > x0 ? (x - x0) / (x1 - x0) : 0, r0 = (j0 + z0) * w + i0, r1 = (j0 + z1) * w + i0;
          const top = y(r0 + x0) + (y(r0 + x1) - y(r0 + x0)) * tx, bot = y(r1 + x0) + (y(r1 + x1) - y(r1 + x0)) * tx, d = Math.abs(y((j0 + z) * w + i0 + x) - (top + (bot - top) * tz));
          if (d > e) e = d;
        }
      }
      ch.err[l] = Math.max(e, ch.err[l - 1]); // a coarser level is never counted as better than a finer one
    }
  }
  /** The chunks a window of the grid (vertices i0..i1 × j0..j1) touches. */
  function touching(T, i0, j0, i1, j1) { const a = []; T.chunks.forEach((ch, c) => { if (ch.i0 <= i1 && ch.i0 + ch.mi >= i0 && ch.j0 <= j1 && ch.j0 + ch.mj >= j0) a.push(c); }); return a; }

  /**
   * Choose what to draw. `level(chunk, c)` gives the level each chunk would like; `visible(chunk, c)` whether it is drawn at
   * all. Neighbours are first brought within one level of each other — every chunk takes part, drawn or not, so a seam does
   * not change as the view turns — and then the ranges are listed: the interior and four strips of every chunk drawn, each
   * strip in its stitched form where the neighbour on that side is coarser.
   * `out` may be the last result, to reuse its arrays.
   * Returns { n, first: Int32Array (BYTE offsets, for drawElements), count: Int32Array, lod, vis, chunks, triangles }.
   */
  function select(T, level, visible, out) {
    const n = T.chunks.length, lod = (out && out.lod && out.lod.length === n) ? out.lod : new Int8Array(n), vis = (out && out.vis && out.vis.length === n) ? out.vis : new Uint8Array(n);
    for (let c = 0; c < n; c++) { const ch = T.chunks[c]; vis[c] = !visible || visible(ch, c) ? 1 : 0; lod[c] = Math.max(0, Math.min(level(ch, c) | 0, ch.levels - 1)); }
    const nx = T.nx, nz = T.nz;
    for (let again = true, guard = 0; again && guard < 16; guard++) {
      again = false;
      for (let c = 0; c < n; c++) {
        const ci = c % nx, cj = (c - ci) / nx; let m = lod[c];
        if (ci > 0 && lod[c - 1] + 1 < m) m = lod[c - 1] + 1; if (ci < nx - 1 && lod[c + 1] + 1 < m) m = lod[c + 1] + 1;
        if (cj > 0 && lod[c - nx] + 1 < m) m = lod[c - nx] + 1; if (cj < nz - 1 && lod[c + nx] + 1 < m) m = lod[c + nx] + 1;
        if (m < lod[c]) { lod[c] = m; again = true; }
      }
    }
    const cap = n * 5, first = (out && out.first && out.first.length === cap) ? out.first : new Int32Array(cap), count = (out && out.count && out.count.length === cap) ? out.count : new Int32Array(cap);
    let k = 0, drawn = 0, tris = 0; const R = T.ranges;
    for (let c = 0; c < n; c++) {
      if (!vis[c]) continue; drawn++;
      const ci = c % nx, cj = (c - ci) / nx, l = lod[c], base = (c * T.L + l) * PARTS * 2;
      const coarser = [ci > 0 && lod[c - 1] > l, ci < nx - 1 && lod[c + 1] > l, cj > 0 && lod[c - nx] > l, cj < nz - 1 && lod[c + nx] > l];
      const put = (p) => { const cnt = R[base + p * 2 + 1]; if (!cnt) return; first[k] = R[base + p * 2] * 4; count[k] = cnt; k++; tris += cnt / 3; };
      put(0); for (let sd = 0; sd < 4; sd++) put(1 + sd * 2 + (coarser[sd] ? 1 : 0));
    }
    return { n: k, first, count, lod, vis, chunks: drawn, triangles: tris };
  }

  /** The six planes of a view-projection matrix (column-major, as WebGL takes it), each [a, b, c, d] with inside ≥ 0. */
  function planes(m) {
    const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]], x = r(0), y = r(1), z = r(2), w = r(3), add = (a, b, s) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2], a[3] + s * b[3]];
    return [add(w, x, 1), add(w, x, -1), add(w, y, 1), add(w, y, -1), add(w, z, 1), add(w, z, -1)];
  }
  /** Is a box (min and max corners) at least partly inside all six planes? */
  function boxInside(P, x0, y0, z0, x1, y1, z1) {
    for (let i = 0; i < 6; i++) { const p = P[i]; if (p[0] * (p[0] >= 0 ? x1 : x0) + p[1] * (p[1] >= 0 ? y1 : y0) + p[2] * (p[2] >= 0 ? z1 : z0) + p[3] < 0) return false; }
    return true;
  }
  return { PARTS, cuts, steps, build, measure, touching, select, planes, boxInside };
});
