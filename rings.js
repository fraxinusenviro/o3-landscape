/* OZONE Terrain & Vegetation Engine — the ground BEYOND the square, as rings of tiles (TerrainRings). No DOM, no WebGL.
 *
 * The square is the terrain that is analysed, grown on and designed in. Round it, out to the horizon, the ground is only
 * LOOKED at, so it is held far more coarsely, as tiles in nested rings:
 *
 *   level 0   tiles the size of the square itself; the square is tile (0, 0) of this level and is never one of these
 *   level 1   tiles three squares on a side
 *   level 2   tiles nine squares on a side …
 *
 * Every level's tile (0, 0) is centred on the square, so a level's tile is exactly the 3 × 3 block of the level below it.
 * At each level the 3 × 3 block of tiles round the one the VIEWER is over is wanted; as the viewer moves the blocks move
 * with it, new tiles are asked for and those left behind are dropped (surround.js does the asking and the drawing).
 * A coarser tile is not drawn where a finer block lies over it — once every tile of that block has arrived, its rectangle
 * is cut out of the coarser level, less a margin so the two overlap rather than gap — nor over the square.
 *
 * A tile is n × n heights on a lattice that spans it edge to edge, row 0 at its north (−z) edge. Its mesh has a SKIRT —
 * its rim repeated lower down — so that where two tiles, or a tile and the square, do not agree to the centimetre along
 * their shared edge, what shows through is ground and not sky.
 *
 * Coordinates are the scene's: metres from the square's centre, x east, z south. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.TerrainRings = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const key = (k, ix, iz) => k + ':' + ix + ':' + iz;
  /** A tile's rectangle: level k, index (ix, iz), for a square tx × tz metres. */
  function rect(k, ix, iz, tx, tz) { const f = Math.pow(3, k), sx = tx * f, sz = tz * f; return { k, ix, iz, x0: (ix - 0.5) * sx, z0: (iz - 0.5) * sz, sx, sz, key: key(k, ix, iz) }; }
  /** The tile of level k the point is over. */
  function over(k, x, z, tx, tz) { const f = Math.pow(3, k); return [Math.round(x / (tx * f)) + 0, Math.round(z / (tz * f)) + 0]; } // + 0: never −0
  /** The 3 × 3 block of level k round the point: { x0, z0, x1, z1 }. */
  function block(k, x, z, tx, tz) { const f = Math.pow(3, k), sx = tx * f, sz = tz * f, [ix, iz] = over(k, x, z, tx, tz); return { x0: (ix - 1.5) * sx, z0: (iz - 1.5) * sz, x1: (ix + 1.5) * sx, z1: (iz + 1.5) * sz }; }
  /**
   * The tiles wanted for a viewer at (x, z): each level's 3 × 3 block, without the square itself. A tile that the level below
   * covers entirely is still wanted: it is what shows there until the finer tiles have arrived. Coarsest level first (the
   * horizon comes up before the detail), nearest first within a level.
   */
  function wanted(x, z, tx, tz, levels) {
    const out = [];
    for (let k = 0; k < levels; k++) {
      const [cx, cz] = over(k, x, z, tx, tz);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx, iz = cz + dz; if (k === 0 && ix === 0 && iz === 0) continue;
        const r = rect(k, ix, iz, tx, tz);
        r.dist = Math.hypot(Math.max(r.x0 - x, 0, x - (r.x0 + r.sx)), Math.max(r.z0 - z, 0, z - (r.z0 + r.sz))); out.push(r);
      }
    }
    return out.sort((a, b) => b.k - a.k || a.dist - b.dist);
  }
  /** How far the outermost level reaches from the square's centre when the viewer is over the square (metres, the larger axis). */
  function reach(tx, tz, levels) { return Math.max(tx, tz) * Math.pow(3, levels - 1) * 1.5; }
  /** How many levels a square of this size is given: the rings stop at roughly 5 to 9 km. */
  function levelsFor(tx, tz) { const t = Math.max(tx, tz); return t <= 700 ? 3 : t <= 2200 ? 2 : 1; }

  /**
   * A tile's mesh from its heights (Float32Array n × n, row 0 north). Vertices are x, y, z, nx, ny, nz (y the height as given;
   * the normal from the lattice, unexaggerated). The skirt is the rim again, `drop` metres lower, with the rim's normals.
   * Returns { verts: Float32Array, indices: Uint32Array, n, ymin, ymax }.
   */
  function mesh(h, n, r, drop) {
    const cx = r.sx / (n - 1), cz = r.sz / (n - 1), rim = 4 * (n - 1), verts = new Float32Array((n * n + rim) * 6), idx = new Uint32Array(((n - 1) * (n - 1) + rim) * 6);
    let o = 0, q = 0, lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, y = h[k], i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1);
      const nx = (h[j * n + i0] - h[j * n + i1]) / ((i1 - i0) * cx), nz = (h[j0 * n + i] - h[j1 * n + i]) / ((j1 - j0) * cz), inv = 1 / Math.hypot(nx, 1, nz);
      verts[o++] = r.x0 + i * cx; verts[o++] = y; verts[o++] = r.z0 + j * cz; verts[o++] = nx * inv; verts[o++] = inv; verts[o++] = nz * inv;
      if (y < lo) lo = y; if (y > hi) hi = y;
      if (i < n - 1 && j < n - 1) { idx[q++] = k; idx[q++] = k + n; idx[q++] = k + 1; idx[q++] = k + 1; idx[q++] = k + n; idx[q++] = k + n + 1; }
    }
    // the rim, clockwise from the north-west corner, and a wall down from it (both faces are drawn: culling is off for it)
    const ring = []; for (let i = 0; i < n - 1; i++) ring.push(i); for (let j = 0; j < n - 1; j++) ring.push(j * n + n - 1); for (let i = n - 1; i > 0; i--) ring.push((n - 1) * n + i); for (let j = n - 1; j > 0; j--) ring.push(j * n);
    const base = n * n;
    for (let t = 0; t < rim; t++) { const s = ring[t] * 6; verts[o++] = verts[s]; verts[o++] = verts[s + 1] - drop; verts[o++] = verts[s + 2]; verts[o++] = verts[s + 3]; verts[o++] = verts[s + 4]; verts[o++] = verts[s + 5]; }
    for (let t = 0; t < rim; t++) { const a = ring[t], b = ring[(t + 1) % rim], a2 = base + t, b2 = base + (t + 1) % rim; idx[q++] = a; idx[q++] = a2; idx[q++] = b; idx[q++] = b; idx[q++] = a2; idx[q++] = b2; }
    return { verts, indices: idx, n, ymin: lo, ymax: hi, top: (n - 1) * (n - 1) * 6 };
  }
  /** The height a tile gives at a point inside it (bilinear), or null outside. */
  function heightIn(h, n, r, x, z) {
    const fx = (x - r.x0) / r.sx * (n - 1), fz = (z - r.z0) / r.sz * (n - 1); if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return null;
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * n + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
  }
  /** The lattice positions of a tile, for a source that is asked point by point: calls f(x, z) → height. */
  function sample(n, r, f) { const h = new Float32Array(n * n), cx = r.sx / (n - 1), cz = r.sz / (n - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = f(r.x0 + i * cx, r.z0 + j * cz); return h; }
  /**
   * The geographic box to ask a raster service for, so that an nx × nz raster's PIXEL CENTRES fall on the lattice of the
   * rectangle r: r grown by half a cell on every side. `origin` is [lat, lon] of the square's centre; `mpd` metres per degree there.
   */
  function geoBox(r, nx, origin, mpd, nz) {
    const hx = r.sx / (nx - 1) / 2, hz = r.sz / ((nz || nx) - 1) / 2;
    return { west: origin[1] + (r.x0 - hx) / mpd.lon, east: origin[1] + (r.x0 + r.sx + hx) / mpd.lon, north: origin[0] - (r.z0 - hz) / mpd.lat, south: origin[0] - (r.z0 + r.sz + hz) / mpd.lat };
  }
  /**
   * Tiles of ONE level asked for together: the rectangle that holds them all, and its lattice (tiles share their edge rows, so
   * c tiles across are c·(n − 1) + 1 heights). One request to a slow service instead of one a tile.
   */
  function group(tiles, n) {
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity; for (const t of tiles) { i0 = Math.min(i0, t.ix); i1 = Math.max(i1, t.ix); j0 = Math.min(j0, t.iz); j1 = Math.max(j1, t.iz); }
    const a = tiles[0], cols = i1 - i0 + 1, rows = j1 - j0 + 1;
    return { r: { x0: (i0 - 0.5) * a.sx, z0: (j0 - 0.5) * a.sz, sx: cols * a.sx, sz: rows * a.sz }, nx: cols * (n - 1) + 1, nz: rows * (n - 1) + 1, i0, j0 };
  }
  /** One tile's n × n heights out of its group's raster; null if the raster has no height anywhere in it (NaN = no data, filled at the tile's lowest). */
  function cut(big, g, t, n) {
    const h = new Float32Array(n * n), ox = (t.ix - g.i0) * (n - 1), oz = (t.iz - g.j0) * (n - 1); let lo = Infinity, any = false, gaps = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = big[(oz + j) * g.nx + ox + i]; h[j * n + i] = v; if (v === v) { any = true; if (v < lo) lo = v; } else gaps = true; }
    if (!any) return null; if (gaps) for (let k = 0; k < h.length; k++) if (h[k] !== h[k]) h[k] = lo; return h;
  }
  return { key, rect, over, block, wanted, reach, levelsFor, mesh, heightIn, sample, geoBox, group, cut };
});
