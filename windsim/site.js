/* OZONE Wind Farm Simulator — the SITE: the ground a wind farm is designed on, and what stands in its way (WindSite).
 *
 * A site is a square of terrain, `size` metres across, n × n heights with samples at the nodes (as every OZONE grid:
 * x east, z SOUTH, origin at the middle, row 0 the north edge), with a canopy height model over it and the mapped
 * constraints: watercourses, wetlands, habitat, dwellings, the public road.
 *
 *   synthetic()   a generated landscape (terraingen.js, the Terrain Lab's eroded ground) with its own streams (from the
 *                 drainage the erosion traced), forest, wetlands, a habitat patch, dwellings and a public road: everything
 *                 a real site brings, so the whole workflow can be run with no data.
 *   fromGrid()    the same structure from any heights: LiDAR read by fetchReal(), or a file.
 *   fetchReal()   real elevations for a place, from the sources the engine already reads (lidarsources.js; NRCan HRDEM
 *                 for Canada), with the canopy as the surface model less the terrain model where the source has both.
 *
 * Constraints are vector features in local metres, each layer with what it means:
 *   { id, name, cat, kind: 'hard' | 'soft', buffer (m, kept clear), prefer (m, the distance a siting tries to keep),
 *     roads: 'block' | 'cross' | 'free', features: [{ t: 'point' | 'line' | 'polygon', pts | rings }] }
 * rasterise() burns a layer into the site's grid and distance() measures the distance to it everywhere (an exact
 * Euclidean distance transform), which is what the siting, the routing and the setbacks are computed from.
 * Pure: no DOM. Runs in Node for the tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const m = factory(node ? require('../terraingen.js') : root.OzoneTerrainGen);
  if (node) module.exports = m; else root.WindSite = m;
})(typeof self !== 'undefined' ? self : this, function (TG) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ------------------------------------------------------------------------------------------------ the grid */
  /** A site from heights. o: { canopy (Float32Array, m), name, lat, lon, source }. */
  function fromGrid(H, n, size, o) {
    o = o || {};
    const dem = { n, size, cell: size / (n - 1), half: size / 2, H, canopy: o.canopy || new Float32Array(n * n), name: o.name || 'Site', lat: o.lat == null ? 45 : o.lat, lon: o.lon == null ? -63 : o.lon,
      real: !!o.real, source: o.source || '', constraints: o.constraints || [], receptors: o.receptors || [], entrance: o.entrance || null };
    let lo = Infinity, hi = -Infinity; for (let k = 0; k < H.length; k++) { if (H[k] < lo) lo = H[k]; if (H[k] > hi) hi = H[k]; } dem.min = lo; dem.max = hi;
    dem.slope = slopeGrid(dem);
    return dem;
  }
  /** A grid's value at a point, bilinear; outside the square the edge's value. */
  function sample(dem, A, x, z) {
    const n = dem.n, i = clamp((x + dem.half) / dem.cell, 0, n - 1.0001), j = clamp((z + dem.half) / dem.cell, 0, n - 1.0001), i0 = Math.floor(i), j0 = Math.floor(j), a = i - i0, b = j - j0, k = i0 + n * j0;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + n] * (1 - a) + A[k + n + 1] * a) * b;
  }
  const height = (dem, x, z) => sample(dem, dem.H, x, z);
  const inside = (dem, x, z, margin) => Math.abs(x) <= dem.half - (margin || 0) && Math.abs(z) <= dem.half - (margin || 0);
  const cellOf = (dem, x, z) => clamp(Math.round((x + dem.half) / dem.cell), 0, dem.n - 1) + dem.n * clamp(Math.round((z + dem.half) / dem.cell), 0, dem.n - 1);
  const xOf = (dem, k) => (k % dem.n) * dem.cell - dem.half, zOf = (dem, k) => Math.floor(k / dem.n) * dem.cell - dem.half;
  /** The ground's slope at every node, percent (central differences). */
  function slopeGrid(dem) {
    const { n, cell, H } = dem, S = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1);
      const gx = (H[i1 + n * j] - H[i0 + n * j]) / ((i1 - i0) * cell), gz = (H[i + n * j1] - H[i + n * j0]) / ((j1 - j0) * cell);
      S[i + n * j] = Math.hypot(gx, gz) * 100;
    }
    return S;
  }
  /** The gradient at a point: [dz/dx, dz/dz] (rise per metre east, and south). */
  function gradient(dem, x, z) { const d = dem.cell; return [(height(dem, x + d, z) - height(dem, x - d, z)) / (2 * d), (height(dem, x, z + d) - height(dem, x, z - d)) / (2 * d)]; }

  /* ------------------------------------------------------------------------------------------------ rasters */
  const inRing = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  /** A layer's features burnt into the site's grid: 1 where a point, a line or the inside of a polygon (less its holes) is. */
  function rasterise(dem, features, into) {
    const n = dem.n, c = dem.cell, h = dem.half, M = into || new Uint8Array(n * n);
    const put = (x, z) => { const i = Math.round((x + h) / c), j = Math.round((z + h) / c); if (i >= 0 && j >= 0 && i < n && j < n) M[i + n * j] = 1; };
    const line = (pts) => { for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), st = Math.max(1, Math.ceil(L / (c * 0.5))); for (let s = 0; s <= st; s++) put(a[0] + (b[0] - a[0]) * s / st, a[1] + (b[1] - a[1]) * s / st); } };
    for (const f of features || []) {
      if (f.t === 'point') for (const p of f.pts) put(p[0], p[1]);
      else if (f.t === 'line') line(f.pts);
      else if (f.t === 'polygon') {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of f.rings[0]) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
        const i0 = Math.max(0, Math.floor((x0 + h) / c)), i1 = Math.min(n - 1, Math.ceil((x1 + h) / c)), j0 = Math.max(0, Math.floor((z0 + h) / c)), j1 = Math.min(n - 1, Math.ceil((z1 + h) / c));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * c - h, z = j * c - h; if (!inRing(f.rings[0], x, z)) continue; let hole = false; for (let r = 1; r < f.rings.length; r++) if (inRing(f.rings[r], x, z)) { hole = true; break; } if (!hole) M[i + n * j] = 1; }
        for (const r of f.rings) line(r.concat([r[0]])); // a polygon thinner than a cell still marks the cells it passes through
      }
    }
    return M;
  }
  /** The distance, in metres, from every node to the nearest marked node (0 on one): Felzenszwalb's exact transform. */
  function distance(dem, M) {
    const n = dem.n, INF = 1e20, D = new Float64Array(n * n), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), zz = new Float64Array(n + 1);
    const pass = () => { let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF;
      for (let q = 1; q < n; q++) { let s; for (;;) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= zz[k] && k > 0) k--; else break; } k++; v[k] = q; zz[k] = s; zz[k + 1] = INF; }
      k = 0; for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; } };
    for (let i = 0; i < n * n; i++) D[i] = M[i] ? 0 : INF;
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) f[j] = D[i + n * j]; pass(); for (let j = 0; j < n; j++) D[i + n * j] = d[j]; }
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) f[i] = D[i + n * j]; pass(); for (let i = 0; i < n; i++) D[i + n * j] = d[i]; }
    const out = new Float32Array(n * n); for (let i = 0; i < n * n; i++) out[i] = D[i] >= INF ? 1e9 : Math.sqrt(D[i]) * dem.cell;
    return out;
  }
  /** Every constraint layer with its raster and its distance grid: [{ layer, mask, dist }]. Cached on the layer until its features change. */
  function prepare(dem) {
    return dem.constraints.filter((L) => L.on !== false).map((L) => {
      const key = dem.n + ':' + dem.size + ':' + L.features.length + ':' + (L.rev || 0);
      if (!L._r || L._r.key !== key) { const mask = rasterise(dem, L.features); Object.defineProperty(L, '_r', { value: { key, mask, dist: distance(dem, mask) }, enumerable: false, writable: true, configurable: true }); }
      return { layer: L, mask: L._r.mask, dist: L._r.dist };
    });
  }

  /* ------------------------------------------------------------------------------------------------ a generated site */
  const CATS = {
    watercourse: { name: 'Watercourses', kind: 'hard', buffer: 30, prefer: 100, roads: 'cross', color: '#338ced' },
    wetland: { name: 'Wetlands', kind: 'hard', buffer: 30, prefer: 120, roads: 'block', color: '#00a888' },
    waterbody: { name: 'Waterbodies', kind: 'hard', buffer: 30, prefer: 100, roads: 'block', color: '#1f6fd0' },
    habitat: { name: 'Sensitive habitat', kind: 'soft', buffer: 0, prefer: 200, roads: 'free', color: '#9887ef' },
    dwelling: { name: 'Dwellings', kind: 'hard', buffer: 600, prefer: 1000, roads: 'block', roadBuffer: 60, color: '#e76624' },
    road: { name: 'Public road', kind: 'hard', buffer: 220, prefer: 300, roads: 'free', color: '#d9d4c6' },
    exclusion: { name: 'Exclusion area', kind: 'hard', buffer: 0, prefer: 100, roads: 'block', color: '#eb6263' },
    avoid: { name: 'Avoid where possible', kind: 'soft', buffer: 0, prefer: 150, roads: 'free', color: '#d28e05' },
  };
  const layer = (cat, features, extra) => ({ id: cat + '-' + Math.random().toString(36).slice(2, 7), cat, ...CATS[cat], features, on: true, ...(extra || {}) });

  function vnoise(seed) { const r = rng(seed), P = new Float32Array(4096); for (let i = 0; i < 4096; i++) P[i] = r();
    const at = (i, j) => P[((i * 73856093) ^ (j * 19349663)) & 4095], sm = (t) => t * t * (3 - 2 * t);
    return (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = sm(x - i), b = sm(z - j); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; }
  const blob = (r, cx, cz, R, wob) => { const k = 14, ph = r() * 6.28, out = []; for (let q = 0; q < k; q++) { const a = q / k * Math.PI * 2, rr = R * (1 + wob * Math.sin(a * 2 + ph) + wob * 0.6 * Math.sin(a * 3 + ph * 2)); out.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]); } return out; };

  /**
   * A generated site. o: { seed, sizeKm (4–16), relief (m), shape ('ridge' | 'massif' | 'open'), grid (256 | 512), baseElev }.
   * The forest thins on steep ground and with height; streams are the cells draining more than a threshold; wetlands lie
   * where flat ground gathers water; dwellings and the public road keep to the low ground on the south side.
   */
  function synthetic(o, hooks) {
    o = o || {}; const seed = (o.seed | 0) || 7, sizeKm = clamp(+o.sizeKm || 8, 3, 20), grid = o.grid === 512 ? 512 : 256, base = o.baseElev == null ? 120 : +o.baseElev;
    const R = TG.generate({ seed, grid, extent: sizeKm, relief: clamp(+o.relief || 240, 50, 1200), shape: ['ridge', 'massif', 'open'].includes(o.shape) ? o.shape : 'ridge', sea: 0,
      scale: 2.2, octaves: 7, ridge: 0.45, warp: 0.4, valley: 1.5, stream: 45, steps: 18, drops: 0.7, erode: 0.3, thermal: 8, talus: 30 }, hooks);
    const n = R.n, H = R.H; for (let k = 0; k < H.length; k++) H[k] += base;
    const dem = fromGrid(H, n, R.size, { name: 'Generated site ' + seed, lat: o.lat, lon: o.lon });
    dem.seed = seed; dem.synthetic = { seed, sizeKm, relief: +o.relief || 240, shape: o.shape || 'ridge', grid };
    const r = rng(seed * 31 + 5), half = dem.half, cell = dem.cell, S = dem.slope, span = dem.max - dem.min || 1;

    // canopy: forest nearly everywhere but the steepest ground, the highest crests and some clearings
    const nz = vnoise(seed + 77), nz2 = vnoise(seed + 311), C = dem.canopy;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = i + n * j, x = i * cell, z = j * cell, e = (H[k] - dem.min) / span;
      const cover = nz(x / 900, z / 900) * 0.65 + nz2(x / 260, z / 260) * 0.35, open = cover < 0.4 || S[k] > 70 || e > 0.93;
      C[k] = open ? 0 : clamp((8 + 16 * cover) * (1 - 0.45 * e) * (1 - clamp((S[k] - 35) / 60, 0, 0.7)), 2, 26); }

    // streams: where more than a threshold drains through, followed down the receivers the erosion left
    const A = R.A, rcv = R.rcv, T = Math.max(0.35e6, (R.size * R.size) / 180), isS = new Uint8Array(n * n), donors = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) if (A[k] > T) isS[k] = 1;
    for (let k = 0; k < n * n; k++) if (isS[k] && rcv[k] >= 0 && rcv[k] !== k && isS[rcv[k]]) donors[rcv[k]]++;
    const seen = new Uint8Array(n * n), streams = [];
    for (let k0 = 0; k0 < n * n; k0++) { if (!isS[k0] || donors[k0]) continue; const pts = []; let k = k0, guard = 0;
      while (k >= 0 && guard++ < n * 4) { pts.push([xOf(dem, k), zOf(dem, k)]); if (seen[k]) break; seen[k] = 1; const d = rcv[k]; if (d == null || d < 0 || d === k) break; k = d; }
      if (pts.length > 3) streams.push({ t: 'line', pts }); }

    // wetlands: flat ground that gathers water
    const wet = [], cand = []; for (let k = 0; k < n * n; k++) if (S[k] < 4 && A[k] > T * 0.12 && A[k] < T * 3 && inside(dem, xOf(dem, k), zOf(dem, k), 300)) cand.push(k);
    for (let q = 0; q < 400 && wet.length < 6 && cand.length; q++) { const k = cand[Math.floor(r() * cand.length)], x = xOf(dem, k), z = zOf(dem, k);
      if (wet.every((w) => Math.hypot(w.c[0] - x, w.c[1] - z) > 700)) wet.push({ t: 'polygon', rings: [blob(r, x, z, 90 + r() * 130, 0.22)], c: [x, z] }); }

    // habitat: a patch or two of older forest on the mid slopes (to avoid where possible, not a prohibition)
    const hab = []; for (let q = 0; q < 300 && hab.length < 2; q++) { const x = (r() - 0.5) * (R.size - 1600), z = (r() - 0.5) * (R.size - 1600), e = (height(dem, x, z) - dem.min) / span;
      if (e > 0.45 && e < 0.85 && sample(dem, C, x, z) > 10 && hab.every((b) => Math.hypot(b.c[0] - x, b.c[1] - z) > 1500)) hab.push({ t: 'polygon', rings: [blob(r, x, z, 260 + r() * 220, 0.25)], c: [x, z] }); }

    // the public road along the lower of the north and south edges, and dwellings on gentle low ground near it
    let sN = 0, sS = 0; for (let i = 0; i < n; i++) { sN += H[i + n * Math.round(n * 0.06)]; sS += H[i + n * Math.round(n * 0.94)]; }
    const side = sS <= sN ? 1 : -1, road = []; for (let q = 0; q <= 24; q++) { const x = -half + R.size * q / 24; road.push([x, side * (half - 260 - 120 * nz(x / 1500, 3.3))]); }
    const homes = []; for (let q = 0; q < 4000 && homes.length < 9; q++) { const x = (r() - 0.5) * (R.size - 300), z = side * (half - 150 - r() * R.size * 0.24);
      if (sample(dem, S, x, z) < 9 && !isS[cellOf(dem, x, z)] && homes.every((p) => Math.hypot(p[0] - x, p[1] - z) > 450)) homes.push([x, z]); }
    // dwellings stand in clearings, and the public road in its own
    const clearAt = (x, z, rad) => { const c0 = Math.ceil(rad / cell); const ci = Math.round((x + half) / cell), cj = Math.round((z + half) / cell); for (let b = -c0; b <= c0; b++) for (let a = -c0; a <= c0; a++) { const i = ci + a, j = cj + b; if (i >= 0 && j >= 0 && i < n && j < n && Math.hypot(a, b) * cell <= rad) C[i + n * j] = 0; } };
    for (const p of homes) clearAt(p[0], p[1], 170); for (let q = 0; q < road.length - 1; q++) for (let s = 0; s <= 10; s++) clearAt(road[q][0] + (road[q + 1][0] - road[q][0]) * s / 10, road[q][1] + (road[q + 1][1] - road[q][1]) * s / 10, 45);
    dem.constraints = [layer('watercourse', streams), layer('wetland', wet), layer('habitat', hab), layer('dwelling', homes.map((p) => ({ t: 'point', pts: [p] }))), layer('road', [{ t: 'line', pts: road }])];
    dem.receptors = homes.map((p, i) => ({ id: 'R' + (i + 1), name: 'Dwelling ' + (i + 1), x: p[0], z: p[1] }));
    // the way in: off the public road where it is nearest the middle of the site
    let best = road[0]; for (const p of road) if (Math.abs(p[0]) < Math.abs(best[0])) best = p; dem.entrance = { x: best[0], z: best[1] };
    return dem;
  }

  /* ------------------------------------------------------------------------------------------------ real ground */
  const HRDEM_WCS = 'https://datacube.services.geo.ca/wrapper/ogc/elevation-hrdem-mosaic';
  function metresPerDeg(lat) { const p = lat * Math.PI / 180; return { lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; }
  const projector = (lat0, lon0) => { const m = metresPerDeg(lat0); return { toXZ: (lon, lat) => [(lon - lon0) * m.lon, -(lat - lat0) * m.lat], toLonLat: (x, z) => [lon0 + x / m.lon, lat0 - z / m.lat] }; };
  function multipart(buf, ct) { const m = ct.match(/boundary=["']?([^"';\s]+)["']?/i); if (!m) return buf; const b = '--' + m[1], s = new TextDecoder('latin1').decode(buf); let from = 0;
    while (from < s.length) { const p = s.indexOf(b, from); if (p < 0) break; const le = s.indexOf('\r\n', p); if (le < 0) break; const he = s.indexOf('\r\n\r\n', le + 2); if (he < 0) break;
      const hdr = s.slice(le + 2, he).toLowerCase(), ds = he + 4; if (hdr.includes('image/') || hdr.includes('octet-stream')) { const nb = s.indexOf('\r\n' + b, ds); return buf.slice(ds, nb < 0 ? s.length : nb); } from = ds; }
    return buf; }
  /** NRCan's HRDEM mosaic over a box (the request maploader.js makes: longitude step first and negative). */
  async function hrdem(bb, w, h, surface, libs, signal) {
    const lonStep = ((bb.east - bb.west) / w).toFixed(9), latStep = ((bb.north - bb.south) / h).toFixed(9);
    const url = `${HRDEM_WCS}?SERVICE=WCS&VERSION=1.1.1&REQUEST=GetCoverage&IDENTIFIER=${surface}&BOUNDINGBOX=${bb.south},${bb.west},${bb.north},${bb.east},urn:ogc:def:crs:EPSG::4326` +
      `&GRIDBASECRS=urn:ogc:def:crs:EPSG::4326&GRIDCS=urn:ogc:def:crs:OGC::CS0002&GRIDTYPE=urn:ogc:def:method:WCS:1.1:2dSimpleGrid&GRIDOFFSETS=-${lonStep},${latStep}&FORMAT=image/geotiff`;
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(url, { signal }), ct = r.headers.get('content-type') || ''; if (!r.ok) throw new Error('HRDEM WCS HTTP ' + r.status);
      let buf = await r.arrayBuffer(); if (ct.includes('json') || buf.byteLength < 256) { if (attempt < 2) continue; throw new Error('HRDEM has no coverage here'); }
      if (ct.includes('multipart')) buf = multipart(buf, ct);
      const tiff = await libs.GeoTIFF.fromArrayBuffer(buf), img = await tiff.getImage(), [band] = await img.readRasters({ samples: [0] }), nd = img.getGDALNoData();
      return { values: Float32Array.from(band), width: img.getWidth(), height: img.getHeight(), nodata: nd == null ? null : Number(nd), source: 'NRCan HRDEM' };
    }
  }
  /**
   * NRCan's HRDEM mosaic from its cloud-optimised GeoTIFFs, found through the STAC catalogue: what replaces the WCS above
   * (to be withdrawn on 1 April 2027, and refusing requests on some days before). Only the part of the file over the box
   * is read, by range request, from the overview whose cells are just finer than the grid asked for; each node of the
   * grid is then interpolated at its own place on the file's projection (EPSG:3979), which is turned from north.
   */
  const HRDEM_STAC = 'https://datacube.services.geo.ca/stac/api', HRDEM_SETS = ['hrdem-mosaic-1m', 'hrdem-mosaic-2m'], EPSG3979 = '+proj=lcc +lat_0=49 +lon_0=-95 +lat_1=49 +lat_2=77 +x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
  async function hrdemCog(bb, w, h, surface, libs, signal) {
    if (!libs.proj4 || !libs.GeoTIFF.fromUrl) throw new Error('HRDEM by range request needs proj4 and GeoTIFF.fromUrl');
    const r = await fetch(`${HRDEM_STAC}/search?collections=${HRDEM_SETS.join(',')}&bbox=${[bb.west, bb.south, bb.east, bb.north].map((v) => v.toFixed(6)).join(',')}&limit=20`, { signal }); if (!r.ok) throw new Error('HRDEM catalogue HTTP ' + r.status);
    const items = ((await r.json()).features || []).filter((f) => f.assets && f.assets[surface] && f.assets[surface].href && HRDEM_SETS.includes(f.collection)).sort((a, b) => HRDEM_SETS.indexOf(a.collection) - HRDEM_SETS.indexOf(b.collection)); if (!items.length) throw new Error('HRDEM has no coverage here');
    const to = libs.proj4('EPSG:4326', EPSG3979), px = new Float64Array(w * h * 2), out = new Float32Array(w * h).fill(NaN), m = metresPerDeg((bb.north + bb.south) / 2), want = Math.min((bb.east - bb.west) * m.lon / (w - 1), (bb.north - bb.south) * m.lat / (h - 1)); let left0 = w * h, used = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = to.forward([bb.west + (bb.east - bb.west) * i / (w - 1), bb.north - (bb.north - bb.south) * j / (h - 1)]); px[(j * w + i) * 2] = q[0]; px[(j * w + i) * 2 + 1] = q[1]; }
    for (const item of items) { if (!left0) break;
      const tiff = await libs.GeoTIFF.fromUrl(item.assets[surface].href, { allowFullFile: false }), img0 = await tiff.getImage(0), [ox, oy] = img0.getOrigin(), [rx0, ry0] = img0.getResolution(), W0 = img0.getWidth(), count = await tiff.getImageCount();
      // the coarsest overview still finer than the grid (masks, which a file may carry between them, are passed over)
      let img = img0, k = 1; for (let i = 1; i < count; i++) { const im = await tiff.getImage(i); if ((im.fileDirectory.NewSubfileType || 0) & 4) continue; const s = W0 / im.getWidth(); if (Math.abs(rx0) * s <= want * 0.75 && s > k) { img = im; k = s; } }
      const rx = rx0 * k, ry = ry0 * k, iw = img.getWidth(), ih = img.getHeight(); let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
      for (let q = 0; q < w * h; q++) { const c = (px[q * 2] - ox) / rx - 0.5, rr = (px[q * 2 + 1] - oy) / ry - 0.5; if (c < c0) c0 = c; if (c > c1) c1 = c; if (rr < r0) r0 = rr; if (rr > r1) r1 = rr; }
      const L = Math.max(0, Math.floor(c0) - 1), T = Math.max(0, Math.floor(r0) - 1), R = Math.min(iw, Math.ceil(c1) + 2), B = Math.min(ih, Math.ceil(r1) + 2); if (R <= L || B <= T) continue;
      const [band] = await img.readRasters({ window: [L, T, R, B], samples: [0], signal }), ww = R - L, nd = img0.getGDALNoData(), ndv = nd == null ? null : Number(nd), at = (c, rr) => { if (c < 0 || rr < 0 || c >= ww || rr >= B - T) return NaN; const v = band[rr * ww + c]; return (ndv != null && v === ndv) || v < -1000 || !Number.isFinite(v) ? NaN : v; };
      let got = 0; for (let q = 0; q < w * h; q++) { if (!Number.isNaN(out[q])) continue; const c = (px[q * 2] - ox) / rx - 0.5 - L, rr = (px[q * 2 + 1] - oy) / ry - 0.5 - T, ci = Math.floor(c), ri = Math.floor(rr), u = c - ci, v = rr - ri, a = at(ci, ri), b = at(ci + 1, ri), cc = at(ci, ri + 1), d = at(ci + 1, ri + 1);
        const val = [a, b, cc, d].every(Number.isFinite) ? (a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + d * u) * v : [a, b, cc, d].find(Number.isFinite); if (Number.isFinite(val)) { out[q] = val; got++; left0--; } }
      if (got) used.push(item.collection.replace('hrdem-mosaic-', '') + ' at ' + Math.abs(rx).toFixed(0) + ' m'); }
    if (left0 > w * h * 0.5) throw new Error('HRDEM has no coverage here');
    return { values: out, width: w, height: h, nodata: null, source: 'NRCan HRDEM', detail: used.join(', ') };
  }
  /** A fetched raster as n × n heights, its gaps filled from their neighbours. Returns null if most of it is missing. */
  function tidy(g, n) {
    const ok = (v) => Number.isFinite(v) && v > -1000 && v < 10000 && (g.nodata == null || v !== g.nodata), W = g.width, Hh = g.height, out = new Float32Array(n * n); let bad = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = g.values[Math.min(W - 1, Math.round(i * (W - 1) / (n - 1))) + W * Math.min(Hh - 1, Math.round(j * (Hh - 1) / (n - 1)))]; if (ok(v)) out[i + n * j] = v; else { out[i + n * j] = NaN; bad++; } }
    if (bad > n * n * 0.5) return null;
    for (let pass = 0; bad && pass < n; pass++) { const src = out.slice(); bad = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = i + n * j; if (!Number.isNaN(src[k])) continue; let s = 0, c = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < n && b < n && !Number.isNaN(src[a + n * b])) { s += src[a + n * b]; c++; } }
        if (c) out[k] = s / c; else bad++; } }
    return out;
  }
  /**
   * Real elevations for a square centred on a place. o: { lat, lon, sizeKm, grid, lidar (lidarsources.js), libs: { GeoTIFF,
   * proj4 }, status(text), signal }. The finest source that covers the place is tried first, then the next, down to the
   * global tiles. The canopy is the surface model less the terrain where the source has a surface model; otherwise none.
   */
  async function fetchReal(o) {
    const LS = o.lidar, n = o.grid === 512 ? 512 : 256, size = clamp(+o.sizeKm || 8, 2, 20) * 1000, m = metresPerDeg(o.lat), say = o.status || (() => {});
    const bb = { west: o.lon - size / 2 / m.lon, east: o.lon + size / 2 / m.lon, south: o.lat - size / 2 / m.lat, north: o.lat + size / 2 / m.lat };
    const res = size / (n - 1), errors = [];
    for (const src of LS.sourcesAt(o.lat, o.lon)) {
      try {
        say(`Reading ${src.name} elevations…`);
        const get = (surface) => (src.kind === 'hrdem' ? hrdemCog(bb, n, n, surface, o.libs, o.signal).catch((e) => { if (/no coverage/.test(e.message || '')) throw e; return hrdem(bb, n, n, surface, o.libs, o.signal); }) : LS.fetchGrid(src, bb, n, n, { signal: o.signal, status: say, surface, res: Math.max(src.res, res), libs: o.libs }));
        const g = await get('dtm'), H = tidy(g.filled ? { ...g, values: g.filled } : g, n); if (!H) throw new Error('no data over most of the square');
        let canopy = null;
        if (src.dsm) { try { say(`Reading ${src.name} surface model for the canopy…`); const s = tidy(await get('dsm'), n); if (s) { canopy = new Float32Array(n * n); for (let k = 0; k < n * n; k++) canopy[k] = clamp(s[k] - H[k], 0, 45); } } catch (e) { errors.push('canopy: ' + (e.message || e)); } }
        const dem = fromGrid(H, n, size, { canopy, name: o.name || `${o.lat.toFixed(4)}, ${o.lon.toFixed(4)}`, lat: o.lat, lon: o.lon, real: true, source: src.name + (src.lidar ? ' (LiDAR, resampled to ' + res.toFixed(0) + ' m)' : ' (about 30 m; not LiDAR)') + (canopy ? '' : ' · no canopy model') });
        dem.skipped = errors.slice(); return dem;
      } catch (e) { if (o.signal && o.signal.aborted) throw e; errors.push(src.name + ': ' + (e.message || e)); }
    }
    throw new Error('No elevation source answered. ' + errors.join(' · '));
  }

  /* ------------------------------------------------------------------------------------------------ isolines */
  /** A function of the ground sampled on a lattice of its own, for isolines(): f(x, z) at every `step` metres over a box. */
  function lattice(f, x0, z0, x1, z1, step) {
    const nx = Math.max(2, Math.ceil((x1 - x0) / step) + 1), nz = Math.max(2, Math.ceil((z1 - z0) / step) + 1), V = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) V[i + nx * j] = f(x0 + i * step, z0 + j * step);
    return { V, nx, nz, x0, z0, step };
  }
  /** The lines along which a lattice has the value `level` (marching squares, the pieces joined end to end). → [[[x, z], …], …] */
  function isolines(G, level) {
    const { V, nx, nz, x0, z0, step } = G, pt = new Map(), adj = new Map();
    const edge = (i, j, vert) => { const id = (i + nx * j) * 2 + vert; if (!pt.has(id)) { const a = V[i + nx * j], b = vert ? V[i + nx * (j + 1)] : V[i + 1 + nx * j], t = clamp((level - a) / ((b - a) || 1e-9), 0, 1); pt.set(id, vert ? [x0 + i * step, z0 + (j + t) * step] : [x0 + (i + t) * step, z0 + j * step]); } return id; };
    const link = (a, b) => { let l = adj.get(a); if (!l) adj.set(a, l = []); l.push(b); l = adj.get(b); if (!l) adj.set(b, l = []); l.push(a); };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = (V[i + nx * j] > level ? 1 : 0) | (V[i + 1 + nx * j] > level ? 2 : 0) | (V[i + 1 + nx * (j + 1)] > level ? 4 : 0) | (V[i + nx * (j + 1)] > level ? 8 : 0); if (c === 0 || c === 15) continue;
      const T = () => edge(i, j, 0), R = () => edge(i + 1, j, 1), B = () => edge(i, j + 1, 0), L = () => edge(i, j, 1);
      switch (c) { case 1: case 14: link(L(), T()); break; case 2: case 13: link(T(), R()); break; case 3: case 12: link(L(), R()); break; case 4: case 11: link(R(), B()); break; case 6: case 9: link(T(), B()); break; case 7: case 8: link(L(), B()); break;
        case 5: link(L(), T()); link(R(), B()); break; case 10: link(T(), R()); link(L(), B()); break; }
    }
    const seen = new Set(), out = [], walk = (from) => { const line = [pt.get(from)]; seen.add(from); let cur = from; for (;;) { const nx2 = (adj.get(cur) || []).find((q) => !seen.has(q)); if (nx2 == null) break; seen.add(nx2); line.push(pt.get(nx2)); cur = nx2; } return line; };
    for (const [id, l] of adj) if (l.length === 1 && !seen.has(id)) out.push(walk(id));
    for (const id of adj.keys()) if (!seen.has(id)) { const line = walk(id); line.push(line[0].slice()); out.push(line); } // what is left has no end: closed rings
    return out.filter((l) => l.length > 1);
  }

  /** Imported GeoJSON as a constraint layer: `local` are the parts geodata.js's toLocal() returns ([{ t, pts | rings }]). */
  function layerFrom(name, cat, local) { const L = layer(CATS[cat] ? cat : 'exclusion', local.map((p) => (p.t === 'polygon' ? { t: 'polygon', rings: p.rings } : { t: p.t, pts: p.pts }))); L.name = name || L.name; L.imported = true; return L; }

  /* ------------------------------------------------------------------------------------- what is mapped of a place
   * The published map layers a real site starts from: water (as constraints) and property parcels (for the land the
   * works stand on). Nova Scotia so far: the Hydrographic Network (NSHN) and the Property Records Database (NSPRD). */
  const NSHN = 'https://nsgiwa.novascotia.ca/arcgis/rest/services/WTR/WTR_NSHN_UT83/MapServer/';
  const MAPPED = [{ id: 'ns', name: 'Nova Scotia', box: [-66.5, 43.3, -59.6, 47.1], water: [{ url: NSHN + '1', name: 'NSHN lines' }, { url: NSHN + '16', name: 'NSHN wet features' }],
    buildings: { urls: [2, 3, 4].map((i) => 'https://nsgiwa.novascotia.ca/arcgis/rest/services/BASE/BASE_NSTDB_10k_Buildings_WM84/MapServer/' + i), name: 'NSTDB' }, roads: { urls: [6, 7].map((i) => 'https://nsgiwa.novascotia.ca/arcgis/rest/services/TRNS/TRNS_NSRN_Roads_WM84/MapServer/' + i), name: 'NSRN', isPrivate: (a) => a.OWNER === 'P' }, parcels: { url: 'https://nsgiwa2.novascotia.ca/arcgis/rest/services/PLAN/PLAN_NSPRD_WM84/MapServer/0', id: 'PID', name: 'NSPRD' }, credit: '© Province of Nova Scotia (NSHN, NSPRD)' }];
  const mappedAt = (lat, lon) => MAPPED.find((m) => lon >= m.box[0] && lon <= m.box[2] && lat >= m.box[1] && lat <= m.box[3]) || null;
  /**
   * Hydrography sorted into the three constraints. An area is a wetland if its description says swamp, bog, marsh or fen,
   * and a waterbody otherwise; a line is a watercourse unless it is the bank of an area already drawn (NSHN LINE_CLASS 2:
   * the shore of a lake or of a two-line river). parts: geodata.js toLocal() output. Returns { watercourse, wetland, waterbody }.
   */
  function sortWater(parts) {
    const out = { watercourse: [], wetland: [], waterbody: [] };
    for (const p of parts) { const a = p.props || {}, desc = String(a.FEAT_DESC || a.feat_desc || a.TYPE || ''), name = a.RIVNAME_1 || a.NAME_1 || a.LAKENAME_1 || null;
      if (p.t === 'polygon') out[/swamp|bog|marsh|fen\b|wetland/i.test(desc) ? 'wetland' : 'waterbody'].push({ t: 'polygon', rings: p.rings, name, desc });
      else if (p.t === 'line' && String(a.LINE_CLASS == null ? 1 : a.LINE_CLASS) !== '2') out.watercourse.push({ t: 'line', pts: p.pts, name, desc }); }
    return out;
  }
  /** Mapped buildings as points: a footprint by the middle of its ring. parts: toLocal() output. → [[x, z], …] */
  const buildingPts = (parts) => parts.map((p) => (p.t === 'point' ? p.pts[0] : p.t === 'polygon' ? [p.rings[0].reduce((s, c) => s + c[0], 0) / p.rings[0].length, p.rings[0].reduce((s, c) => s + c[1], 0) / p.rings[0].length] : null)).filter(Boolean);
  /** One point for each `cell`-metre square that holds any: the places noise and flicker are worked out at when every building would be too many. */
  function thin(pts, cell) { const seen = new Map(); for (const p of pts) { const k = Math.floor(p[0] / cell) + ':' + Math.floor(p[1] / cell); if (!seen.has(k)) seen.set(k, p); } return [...seen.values()]; }
  /** Points every `step` metres along lines. */
  function along(lines, step) { const out = []; for (const pts of lines) { let carry = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!i || !L) continue; for (let s = carry; s < L; s += step) out.push([a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L]); carry = (carry - L) % step; if (carry < 0) carry += step; } } return out; }
  /**
   * A study area as the site the model works on: the square that holds it. box: { west, south, east, north } in degrees.
   * The square is centred on the box and as wide as its longer side (to the next half kilometre), within what the
   * model takes (2 to 16 km). → { lat, lon, sizeKm, wKm, hKm, clipped: the area is larger than the largest site }
   */
  function areaToSite(box) {
    const lat = (box.north + box.south) / 2, lon = (box.east + box.west) / 2, m = metresPerDeg(lat), wKm = (box.east - box.west) * m.lon / 1000, hKm = (box.north - box.south) * m.lat / 1000, need = Math.max(wKm, hKm);
    return { lat: +lat.toFixed(5), lon: +lon.toFixed(5), sizeKm: clamp(Math.ceil(need * 2 - 1e-6) / 2, 2, 16), wKm, hKm, clipped: need > 16 };
  }
  /** The bounds of rings of [lon, lat]. */
  const boxOf = (rings) => { const b = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity }; for (const r of rings) for (const p of r) { if (p[0] < b.west) b.west = p[0]; if (p[0] > b.east) b.east = p[0]; if (p[1] < b.south) b.south = p[1]; if (p[1] > b.north) b.north = p[1]; } return b; };
  /**
   * The ground of the site square that is outside the study area, as a constraint layer: no turbine there, though a road
   * may come through it from the public road. rings: the area's outlines in local metres. Returns null when the area
   * covers the square (all but 2 % of it).
   */
  function outside(dem, rings) {
    const h = dem.half + dem.cell, f = { t: 'polygon', rings: [[[-h, -h], [h, -h], [h, h], [-h, h]]].concat(rings) };
    const inside = (x, z) => rings.some((r) => inRing(r, x, z)); let out = 0, tot = 0; for (let j = 0; j < dem.n; j += 2) for (let i = 0; i < dem.n; i += 2) { tot++; if (!inside(i * dem.cell - dem.half, j * dem.cell - dem.half)) out++; }
    if (out < tot * 0.02) return null; const L = layer('exclusion', [f], { roads: 'free', studyArea: true, imported: true }); L.name = 'Outside the study area'; return L;
  }
  const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a) / 2; };
  /** Parcels from toLocal() parts: one entry per parcel number, its pieces together. [{ pid, rings: [[ring, …holes], …], bb, ha }] */
  function parcelsFrom(parts, idField) {
    const by = new Map();
    for (const p of parts) { if (p.t !== 'polygon') continue; const pid = String((p.props || {})[idField] == null ? '' : (p.props || {})[idField]).trim() || '(no number)'; let q = by.get(pid); if (!q) by.set(pid, q = { pid, polys: [], bb: [Infinity, Infinity, -Infinity, -Infinity], ha: 0 });
      q.polys.push(p.rings.map((r) => r.map((c) => [+c[0].toFixed(1), +c[1].toFixed(1)]))); q.ha += (ringArea(p.rings[0]) - p.rings.slice(1).reduce((s, r) => s + ringArea(r), 0)) / 1e4; q.bb = [Math.min(q.bb[0], p.bb[0]), Math.min(q.bb[1], p.bb[1]), Math.max(q.bb[2], p.bb[2]), Math.max(q.bb[3], p.bb[3])]; }
    return [...by.values()].map((q) => ({ ...q, ha: +q.ha.toFixed(2) }));
  }
  const inParcel = (q, x, z) => x >= q.bb[0] && x <= q.bb[2] && z >= q.bb[1] && z <= q.bb[3] && q.polys.some((rings) => inRing(rings[0], x, z) && !rings.slice(1).some((h) => inRing(h, x, z)));
  /**
   * The parcels the works stand on. works: [{ id, kind, pts: [[x, z], …] }], each a set of points that covers the thing
   * (a turbine's base and the circle of its blade tips, a pad's corners and centre, a road every few metres).
   * Returns [{ pid, ha, works: [id, …], kinds: [kind, …] }], most works first; a point on no parcel counts under pid null.
   */
  function parcelsUnder(parcels, works) {
    const hit = new Map(), note = (pid, w) => { let h = hit.get(pid); if (!h) hit.set(pid, h = { pid, ha: null, works: [], kinds: [] }); if (!h.works.includes(w.id)) h.works.push(w.id); if (!h.kinds.includes(w.kind)) h.kinds.push(w.kind); return h; };
    for (const w of works) for (const [x, z] of w.pts) { let found = false; for (const q of parcels) if (inParcel(q, x, z)) { note(q.pid, w).ha = q.ha; found = true; } if (!found) note(null, w); }
    return [...hit.values()].sort((a, b) => (a.pid == null) - (b.pid == null) || b.works.length - a.works.length || String(a.pid).localeCompare(String(b.pid)));
  }

  return { areaToSite, boxOf, outside, buildingPts, thin, along, mappedAt, sortWater, parcelsFrom, parcelsUnder, fromGrid, synthetic, fetchReal, sample, height, inside, cellOf, xOf, zOf, slopeGrid, gradient, rasterise, distance, prepare, inRing, lattice, isolines, CATS, layer, layerFrom, projector, metresPerDeg, rng, clamp };
});
