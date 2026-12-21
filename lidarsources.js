/* LiDAR sources (1.98): where Studio's real terrain can come from, worldwide.
 *
 * Each source is a national elevation service a browser can read directly (each answers with
 * Access-Control-Allow-Origin: *), with the part of the world it covers drawn as a rough polygon. A square is loaded
 * from the finest source that covers it; where none does, or none answers, the global Terrarium tiles stand in. Those
 * are NOT LiDAR: about 30 m in most of the world, made mostly from SRTM.
 *
 *   hrdem      Canada         NRCan HRDEM 1 m mosaic (2 m where 1 m is absent), where flown   (maploader.js reads it)
 *   3dep       United States  USGS 3DEP best available: 1 m LiDAR in most of the country, 10 m elsewhere
 *   ign-fr     France         IGN RGE ALTI 1 m (LiDAR HD where it has been flown)
 *   ahn        Netherlands    AHN 0.5 m DTM, with its DSM
 *   ea         England        Environment Agency LiDAR composite DTM 1 m
 *   ign-es     Spain          IGN MDT05, 5 m from the PNOA LiDAR flights
 *   kartverket Norway         Kartverket national DTM 1 m (NDH LiDAR)
 *   gsi        Japan          GSI DEM5A, 5 m from airborne laser survey, where flown
 *   terrarium  the world      Mapzen Terrarium tiles on AWS: global, ~30 m, not LiDAR
 *
 * The polygons are deliberately coarse and generous: inside one, the service is asked; a square it has no data for
 * comes back empty and the next source is tried. The URL builders, decoders and coverage tests are pure (tested in
 * node); fetchGrid is the browser part and takes GeoTIFF.js and proj4 from the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OzoneLidar = factory();
})(typeof self === 'object' ? self : this, function () {
  'use strict';
  const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  // Rings of [lon, lat].
  const AREAS = {
    canada: [[[-141, 60], [-141, 69.6], [-125, 70.5], [-110, 72.5], [-95, 72.5], [-80, 73.5], [-61.5, 68], [-63.5, 60], [-55, 52.5], [-52.3, 47.5], [-52.8, 46.4], [-59.2, 47.1], [-59.4, 45.6], [-63.5, 44.2], [-66, 43.3], [-67.8, 45.0], [-67.8, 47.1], [-69.2, 47.45], [-71.5, 45.0], [-74.7, 45.0], [-76.4, 44.2], [-79.2, 43.4], [-79, 42.8], [-82.5, 41.6], [-83.1, 42.1], [-82.4, 43.0], [-84.5, 46.5], [-89.5, 48.0], [-95.2, 49.0], [-123.3, 49.0], [-123.2, 48.2], [-125.8, 48.3], [-133.5, 54.3], [-130, 55.8], [-135, 59.5], [-137.5, 59], [-141, 60]]],
    usa: [[[-124.8, 48.4], [-123.2, 49.0], [-95.2, 49.0], [-89.5, 48.0], [-84.5, 46.5], [-82.4, 43.0], [-83.1, 42.1], [-82.5, 41.6], [-79, 42.8], [-79.2, 43.4], [-76.4, 44.2], [-74.7, 45.0], [-71.5, 45.0], [-69.2, 47.45], [-67.8, 47.1], [-67.8, 45.0], [-66.9, 44.8], [-69.8, 41.2], [-75.3, 38.4], [-75.4, 35.1], [-80.8, 31.2], [-79.9, 25.2], [-81.9, 24.4], [-82.9, 28.9], [-85.5, 29.5], [-89, 30.1], [-89.6, 28.8], [-94, 29.4], [-97.2, 25.8], [-99.5, 27.5], [-101.4, 29.8], [-104.5, 29.5], [-106.5, 31.8], [-111, 31.3], [-114.8, 32.5], [-117.2, 32.5], [-120.7, 34.4], [-124.5, 40.3], [-124.8, 48.4]],
      [[-141, 69.7], [-156, 71.5], [-166.5, 68.9], [-168.3, 65.6], [-165, 60.4], [-162, 58.5], [-158, 58.6], [-164.5, 54.4], [-172, 52], [-179.5, 51.3], [-179.5, 52.6], [-160, 55.6], [-153, 57.2], [-150, 59.5], [-146, 60.5], [-139.5, 59.6], [-136.5, 57.8], [-133.5, 54.8], [-130.4, 54.6], [-130, 55.9], [-135, 59.6], [-137.5, 59.1], [-141, 60.1], [-141, 69.7]],
      box(-160.6, 18.8, -154.6, 22.4), box(-67.4, 17.8, -65.2, 18.6)],
    france: [[[-4.9, 48.6], [-1.9, 49.8], [1.5, 50.15], [2.55, 51.15], [4.2, 50.0], [5.9, 49.55], [8.25, 49.0], [7.6, 47.55], [6.0, 46.15], [7.05, 45.9], [7.05, 44.2], [7.6, 43.8], [6.2, 42.9], [3.2, 43.0], [3.15, 42.4], [1.7, 42.45], [-1.8, 43.35], [-1.3, 44.5], [-1.2, 46.2], [-2.6, 47.2], [-4.85, 47.75], [-4.9, 48.6]], box(8.5, 41.3, 9.6, 43.05)],
    netherlands: [[[3.3, 51.3], [3.4, 51.65], [4.7, 52.95], [4.95, 53.5], [7.2, 53.45], [7.05, 52.4], [6.75, 52.0], [6.1, 51.85], [6.2, 51.1], [5.95, 50.75], [5.6, 50.75], [5.8, 51.2], [4.3, 51.4], [3.3, 51.3]]],
    england: [[[-5.8, 49.9], [-3.0, 50.55], [0.3, 50.7], [1.5, 51.1], [1.8, 52.6], [0.3, 53.5], [-0.1, 54.5], [-1.4, 55.0], [-2.0, 55.8], [-2.7, 55.6], [-3.1, 55.0], [-3.6, 54.6], [-3.2, 53.9], [-3.0, 53.3], [-2.7, 52.9], [-3.1, 52.4], [-2.7, 51.65], [-3.4, 51.4], [-4.3, 51.2], [-5.8, 49.9]]],
    spain: [[[-9.35, 43.2], [-7.9, 43.8], [-1.8, 43.4], [0.7, 42.85], [3.35, 42.4], [3.25, 41.9], [0.9, 41.0], [0.2, 40.0], [-0.4, 39.4], [0.25, 38.75], [-0.7, 37.6], [-2.1, 36.7], [-4.4, 36.7], [-5.6, 36.0], [-6.4, 36.8], [-7.45, 37.15], [-7.0, 38.0], [-7.3, 39.4], [-6.9, 40.2], [-6.8, 41.0], [-6.2, 41.6], [-8.2, 41.8], [-8.9, 42.05], [-9.35, 43.2]], box(1.1, 38.6, 4.4, 40.1)],
    norway: [[[4.6, 58.0], [7.0, 57.9], [10.6, 59.0], [11.2, 58.95], [11.9, 59.8], [12.6, 61.0], [12.2, 61.8], [12.0, 63.3], [14.2, 64.2], [13.7, 64.6], [15.4, 66.0], [16.5, 67.5], [18.1, 68.4], [20.0, 69.0], [21.6, 69.3], [25.0, 68.6], [26.2, 69.9], [28.9, 69.0], [31.2, 70.3], [28.0, 71.2], [24.0, 71.2], [17.0, 70.1], [13.0, 68.6], [11.5, 66.0], [9.5, 64.0], [6.5, 62.8], [4.6, 61.5], [4.6, 58.0]]],
    japan: [[[129.4, 33.1], [130.0, 31.1], [131.0, 30.9], [132.0, 32.9], [132.9, 33.9], [134.8, 33.6], [135.8, 33.4], [137.0, 34.5], [139.0, 34.6], [140.0, 34.85], [140.9, 35.7], [140.6, 36.9], [141.0, 38.3], [142.1, 39.5], [141.6, 41.5], [140.0, 41.4], [139.8, 40.0], [139.5, 38.5], [137.3, 37.6], [136.7, 37.4], [135.5, 35.75], [133.0, 35.65], [131.0, 34.6], [129.4, 33.1]],
      [[139.8, 41.35], [141.5, 41.55], [143.4, 41.9], [145.9, 43.3], [145.4, 44.4], [141.9, 45.6], [141.0, 43.3], [139.8, 42.5], [139.8, 41.35]], box(122.9, 24.0, 131.4, 28.6)],
    world: [box(-180, -85, 180, 85)],
  };

  const EPSG27700 = '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs';
  const SOURCES = [
    { id: 'hrdem', name: 'NRCan HRDEM', country: 'Canada', res: 1, lidar: true, datum: 'CGVD2013', dsm: true, kind: 'hrdem', area: 'canada',
      about: '1 m bare-earth mosaic (2 m where 1 m is absent), only where flown with LiDAR', credit: 'HRDEM © Natural Resources Canada' },
    { id: '3dep', name: 'USGS 3DEP', country: 'United States', res: 1, lidar: true, datum: 'NAVD88', kind: 'arcgis', area: 'usa',
      url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage',
      about: 'best available: 1 m LiDAR across most of the country, 1/3 arc-second (~10 m) elsewhere', credit: 'USGS 3D Elevation Program' },
    { id: 'ign-fr', name: 'IGN RGE ALTI', country: 'France', res: 1, lidar: true, datum: 'NGF-IGN69', kind: 'wmsbil', area: 'france',
      url: 'https://data.geopf.fr/wms-r', layer: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
      about: '1 m, from LiDAR HD where flown, older LiDAR and correlation elsewhere', credit: 'RGE ALTI © IGN' },
    { id: 'ahn', name: 'AHN', country: 'Netherlands', res: 0.5, lidar: true, datum: 'NAP', dsm: true, kind: 'wcs20', area: 'netherlands',
      url: 'https://service.pdok.nl/rws/ahn/wcs/v1_0', coverage: { dtm: 'dtm_05m', dsm: 'dsm_05m' }, axes: ['x', 'y'],
      fill: 'interpolate', about: '0.5 m LiDAR terrain and surface models (Actueel Hoogtebestand Nederland)', credit: 'AHN © Rijkswaterstaat / PDOK' },
    { id: 'ea', name: 'EA LiDAR Composite', country: 'England', res: 1, lidar: true, datum: 'ODN', kind: 'wcs20native', area: 'england',
      url: 'https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs',
      coverage: { dtm: '13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m' }, axes: ['E', 'N'], crs: 'EPSG:27700', proj: EPSG27700,
      about: '1 m composite DTM from the Environment Agency’s LiDAR surveys', credit: '© Environment Agency' },
    { id: 'ign-es', name: 'IGN MDT05', country: 'Spain', res: 5, lidar: true, datum: 'EGM08-REDNAP', kind: 'wcs20asc', area: 'spain',
      url: 'https://servicios.idee.es/wcs-inspire/mdt', coverage: { dtm: 'Elevacion4258_5' }, axes: ['Lat', 'Long'],
      about: '5 m terrain model from the PNOA LiDAR flights', credit: 'MDT05 © Instituto Geográfico Nacional' },
    { id: 'kartverket', name: 'Kartverket DTM', country: 'Norway', res: 1, lidar: true, datum: 'NN2000', kind: 'wcs10', area: 'norway',
      url: 'https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833', coverage: { dtm: 'nhm_dtm_topo_25833' },
      about: '1 m national terrain model from the national LiDAR programme', credit: '© Kartverket' },
    { id: 'gsi', name: 'GSI DEM5A', country: 'Japan', res: 5, lidar: true, datum: 'JGD2011 (TP)', kind: 'tiles', area: 'japan',
      url: 'https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png', zoom: 15, decode: 'gsi',
      about: '5 m from airborne laser survey, where flown', credit: '地理院タイル © GSI Japan' },
    { id: 'terrarium', name: 'Global terrain', country: 'the world', res: 30, lidar: false, datum: 'EGM96', kind: 'tiles', area: 'world',
      url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', zoom: 13, decode: 'terrarium',
      about: 'NOT LiDAR: ~30 m almost everywhere (SRTM and others), finer in a few countries', credit: 'Terrain tiles: Mapzen, SRTM, USGS, others (AWS Open Data)' },
  ];
  const byId = (id) => SOURCES.find((s) => s.id === id) || null;

  /** Even-odd point in ring ([lon, lat] pairs). */
  function inRing(ring, lon, lat) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const covers = (src, lat, lon) => (AREAS[src.area] || []).some((r) => inRing(r, lon, lat));
  /** The sources that cover a point, finest LiDAR first; the global tiles always last. */
  function sourcesAt(lat, lon) {
    return SOURCES.filter((s) => covers(s, lat, lon)).sort((a, b) => (b.lidar - a.lidar) || (a.res - b.res));
  }
  /** The best source at a point: what the map says a square here would be read from. */
  const bestAt = (lat, lon) => sourcesAt(lat, lon)[0];
  /** The coverage as GeoJSON, one feature per source (the global tiles left out), for the map. */
  function coverage() {
    return { type: 'FeatureCollection', features: SOURCES.filter((s) => s.area !== 'world').map((s) => ({ type: 'Feature',
      properties: { id: s.id, name: s.name, country: s.country, res: s.res, about: s.about, credit: s.credit },
      geometry: { type: 'MultiPolygon', coordinates: AREAS[s.area].map((r) => [r]) } })) };
  }
  /** The colour a source is drawn in on the coverage map: finer is greener. */
  const colourFor = (res) => (res <= 0.5 ? '#3ff0c0' : res <= 1 ? '#5fe08a' : res <= 5 ? '#ffc24a' : '#9eaead');

  /* --------------------------------------------------------------------------------------- requests (pure) */
  const f9 = (v) => (+v).toFixed(9).replace(/0+$/, '').replace(/\.$/, '');
  /** The URL that asks a source for a w × h grid over a lon/lat box (bb: west, south, east, north), row 0 north. */
  function requestUrl(src, bb, w, h, surface = 'dtm') {
    const cov = src.coverage && (src.coverage[surface] || src.coverage.dtm);
    if (src.kind === 'arcgis') return `${src.url}?bbox=${f9(bb.west)},${f9(bb.south)},${f9(bb.east)},${f9(bb.north)}&bboxSR=4326&imageSR=4326&size=${w},${h}&format=tiff&pixelType=F32&noData=-99999&interpolation=RSP_BilinearInterpolation&f=image`;
    // WMS 1.3.0 in EPSG:4326 takes the box latitude first.
    if (src.kind === 'wmsbil') return `${src.url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${src.layer}&STYLES=&CRS=EPSG:4326&BBOX=${f9(bb.south)},${f9(bb.west)},${f9(bb.north)},${f9(bb.east)}&WIDTH=${w}&HEIGHT=${h}&FORMAT=${encodeURIComponent('image/x-bil;bits=32')}`;
    if (src.kind === 'wcs20') { const E = encodeURIComponent('http://www.opengis.net/def/crs/EPSG/0/4326'), [ax, ay] = src.axes;
      return `${src.url}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${cov}&FORMAT=image/tiff&SUBSET=${ax}(${f9(bb.west)},${f9(bb.east)})&SUBSET=${ay}(${f9(bb.south)},${f9(bb.north)})&SUBSETTINGCRS=${E}&OUTPUTCRS=${E}&SCALESIZE=${ax}(${w}),${ay}(${h})`; }
    if (src.kind === 'wcs20asc') { const [la, lo] = src.axes;
      return `${src.url}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${cov}&FORMAT=application/asc&SUBSET=${la}(${f9(bb.south)},${f9(bb.north)})&SUBSET=${lo}(${f9(bb.west)},${f9(bb.east)})&SCALESIZE=${la}(${h}),${lo}(${w})`; }
    if (src.kind === 'wcs10') return `${src.url}?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=${cov}&CRS=EPSG:4326&RESPONSE_CRS=EPSG:4326&BBOX=${f9(bb.west)},${f9(bb.south)},${f9(bb.east)},${f9(bb.north)}&WIDTH=${w}&HEIGHT=${h}&FORMAT=GeoTIFF`;
    return null;
  }
  /** A projected service (England): the box in its own metres, and the scale that reads it at about `res` m. */
  function nativeUrl(src, nb, res, surface = 'dtm') {
    const cov = src.coverage[surface] || src.coverage.dtm, [ax, ay] = src.axes, k = Math.min(1, src.res / res);
    return `${src.url}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${cov}&FORMAT=image/tiff&SUBSET=${ax}(${Math.floor(nb.x0)},${Math.ceil(nb.x1)})&SUBSET=${ay}(${Math.floor(nb.y0)},${Math.ceil(nb.y1)})&SCALEFACTOR=${k.toFixed(6)}`;
  }

  /* --------------------------------------------------------------------------------------- tiles (pure) */
  /** Web Mercator tile coordinates (fractional) of a point at zoom z. */
  function tileXY(lat, lon, z) {
    const n = 2 ** z, r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
    return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
  }
  /** The zoom that reads a source at about `res` metres a pixel, no finer than it holds. */
  function zoomFor(src, lat, res) {
    const z = Math.ceil(Math.log2((156543.034 * Math.cos((lat * Math.PI) / 180)) / Math.max(0.5, res)));
    return Math.max(1, Math.min(src.zoom, z));
  }
  /** The tiles that cover a box at zoom z: [x0, x1, y0, y1] inclusive. */
  function tileRange(bb, z) {
    const [x0, y0] = tileXY(bb.north, bb.west, z), [x1, y1] = tileXY(bb.south, bb.east, z);
    return [Math.floor(x0), Math.floor(x1), Math.floor(y0), Math.floor(y1)];
  }
  /** Heights from a tile's pixel: Terrarium (R·256 + G + B/256 − 32768) or GSI (signed 24-bit centimetres, 2²³ is no data). */
  function decodePixel(kind, r, g, b) {
    if (kind === 'terrarium') { const h = r * 256 + g + b / 256 - 32768; return h < -0.5 ? NaN : h; } // the sea floor is water here, not ground
    const x = r * 65536 + g * 256 + b;
    return x === 8388608 ? NaN : x < 8388608 ? x * 0.01 : (x - 16777216) * 0.01;
  }
  /** An ESRI ASCII grid (as Spain's WCS answers, inside a multipart body or not): { values, width, height, nodata }. */
  function parseAsc(text) {
    const at = text.search(/ncols/i); if (at < 0) throw new Error('not an ASCII grid');
    const lines = text.slice(at).split(/\r?\n/), head = {}; let k = 0;
    for (; k < lines.length; k++) { const m = /^\s*([a-z_]+)\s+(\S+)\s*$/i.exec(lines[k]); if (!m || !/^(ncols|nrows|xllcorner|yllcorner|xllcenter|yllcenter|cellsize|nodata_value|dx|dy)$/i.test(m[1])) break; head[m[1].toLowerCase()] = +m[2]; }
    const width = head.ncols, height = head.nrows, values = new Float32Array(width * height); let i = 0;
    for (; k < lines.length && i < values.length; k++) { if (/^--/.test(lines[k])) break; for (const t of lines[k].trim().split(/\s+/)) if (t && i < values.length) values[i++] = +t; }
    if (i < values.length) throw new Error('the ASCII grid is short');
    return { values, width, height, nodata: head.nodata_value ?? null };
  }

  /** Gaps filled from the ground around them (push-pull: averages of the known cells, coarser and coarser, then back down),
   *  for a source whose DTM leaves holes where buildings stood (AHN). Without it they would be filled at the water level
   *  and every house would be a pit. ok(v): whether a value is ground. Changes `values` in place; returns how many it filled. */
  function fillGaps(values, w, h, ok) {
    const levels = []; let cw = w, ch = h, v = new Float64Array(w * h), m = new Float64Array(w * h), holes = 0;
    for (let k = 0; k < w * h; k++) if (ok(values[k])) { v[k] = values[k]; m[k] = 1; } else holes++;
    if (!holes || holes === w * h) return 0;
    levels.push({ v, m, w: cw, h: ch });
    while (cw > 1 || ch > 1) {
      const nw = Math.max(1, Math.ceil(cw / 2)), nh = Math.max(1, Math.ceil(ch / 2)), nv = new Float64Array(nw * nh), nm = new Float64Array(nw * nh), L0 = levels[levels.length - 1];
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i, q = (j >> 1) * nw + (i >> 1); nv[q] += L0.v[k] * L0.m[k]; nm[q] += L0.m[k]; }
      for (let q = 0; q < nv.length; q++) if (nm[q] > 0) { nv[q] /= nm[q]; nm[q] = Math.min(1, nm[q]); }
      levels.push({ v: nv, m: nm, w: nw, h: nh }); cw = nw; ch = nh;
    }
    for (let l = levels.length - 2; l >= 0; l--) { const A = levels[l], B = levels[l + 1];
      for (let j = 0; j < A.h; j++) for (let i = 0; i < A.w; i++) { const k = j * A.w + i; if (A.m[k] >= 1) continue;
        // bilinear from the coarser level, so the fill is smooth rather than blocky
        const fx = Math.min(B.w - 1, Math.max(0, (i - 0.5) / 2)), fy = Math.min(B.h - 1, Math.max(0, (j - 0.5) / 2)), i0 = Math.floor(fx), j0 = Math.floor(fy), i1 = Math.min(B.w - 1, i0 + 1), j1 = Math.min(B.h - 1, j0 + 1), u = fx - i0, t = fy - j0;
        const c = (B.v[j0 * B.w + i0] * (1 - u) + B.v[j0 * B.w + i1] * u) * (1 - t) + (B.v[j1 * B.w + i0] * (1 - u) + B.v[j1 * B.w + i1] * u) * t;
        A.v[k] = A.m[k] > 0 ? A.v[k] * A.m[k] + c * (1 - A.m[k]) : c; A.m[k] = 1; } }
    for (let k = 0; k < w * h; k++) if (!ok(values[k])) values[k] = levels[0].v[k];
    return holes;
  }

  /* --------------------------------------------------------------------------------------- the browser part */
  const isAbort = (e) => e && (e.name === 'AbortError');
  async function get(url, signal, kind) {
    const r = await fetch(url, { signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const ct = r.headers.get('content-type') || '';
    if (/xml|html|json/.test(ct) && kind !== 'text') { const t = await r.text(); throw new Error((t.match(/<(?:ows:)?ExceptionText>([^<]{0,160})/) || t.match(/<p>([^<]{0,160})/) || [, 'the service sent no grid'])[1].trim()); }
    return kind === 'text' ? r.text() : r.arrayBuffer();
  }
  async function readTiff(buf, GeoTIFF) {
    const tiff = await GeoTIFF.fromArrayBuffer(buf), img = await tiff.getImage(), [band] = await img.readRasters({ samples: [0] }), nd = img.getGDALNoData();
    return { values: Float32Array.from(band), width: img.getWidth(), height: img.getHeight(), nodata: nd == null ? null : Number(nd), img };
  }
  async function tileImage(url, signal) {
    const r = await fetch(url, { signal }); if (r.status === 404) return null; if (!r.ok) throw new Error('tile HTTP ' + r.status);
    const bmp = await createImageBitmap(await r.blob()), c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, bmp.width, bmp.height);
  }
  async function readTiles(src, bb, w, h, signal, status, res) {
    const lat = (bb.north + bb.south) / 2, z = zoomFor(src, lat, res), [x0, x1, y0, y1] = tileRange(bb, z), n = 2 ** z, tiles = new Map();
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 160) throw new Error('too many tiles for this square');
    const jobs = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
    let done = 0; status(`Reading ${src.name} tiles (zoom ${z})…`);
    const one = async ([x, y]) => { const img = await tileImage(src.url.replace('{z}', z).replace('{x}', ((x % n) + n) % n).replace('{y}', y), signal); tiles.set(x + ',' + y, img); done++; };
    for (let i = 0; i < jobs.length; i += 8) await Promise.all(jobs.slice(i, i + 8).map(one));
    const at = (px, py) => { // a height at global pixel (px, py) at zoom z
      const tx = Math.floor(px / 256), ty = Math.floor(py / 256), t = tiles.get(tx + ',' + ty); if (!t) return NaN;
      const i = Math.min(255, Math.max(0, Math.floor(px - tx * 256))), j = Math.min(255, Math.max(0, Math.floor(py - ty * 256))), k = (j * t.width + i) * 4, d = t.data;
      return decodePixel(src.decode, d[k], d[k + 1], d[k + 2]);
    };
    const out = new Float32Array(w * h), dLon = (bb.east - bb.west) / w, dLat = (bb.north - bb.south) / h;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [fx, fy] = tileXY(bb.north - (j + 0.5) * dLat, bb.west + (i + 0.5) * dLon, z), px = fx * 256 - 0.5, py = fy * 256 - 0.5, ix = Math.floor(px), iy = Math.floor(py), u = px - ix, v = py - iy;
      const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
      out[j * w + i] = [a, b, c, d].every(Number.isFinite) ? (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v : at(Math.round(px), Math.round(py));
    }
    return { values: out, width: w, height: h, nodata: null };
  }
  /** A projected source: read its own grid over the box, then sample it at the lon/lat cell centres. */
  async function readNative(src, bb, w, h, signal, status, res, libs, surface) {
    const P = libs.proj4; if (!P) throw new Error('proj4 is not loaded');
    const fwd = P('EPSG:4326', src.proj), corners = [[bb.west, bb.south], [bb.east, bb.south], [bb.east, bb.north], [bb.west, bb.north]].map((c) => fwd.forward(c));
    const nb = { x0: Math.min(...corners.map((c) => c[0])) - 2 * res, x1: Math.max(...corners.map((c) => c[0])) + 2 * res, y0: Math.min(...corners.map((c) => c[1])) - 2 * res, y1: Math.max(...corners.map((c) => c[1])) + 2 * res };
    status(`Requesting ${src.name} ${surface.toUpperCase()}…`);
    const g = await readTiff(await get(nativeUrl(src, nb, res, surface), signal), libs.GeoTIFF), [ox, oy] = g.img.getOrigin(), [rx, ry] = g.img.getResolution();
    const out = new Float32Array(w * h), dLon = (bb.east - bb.west) / w, dLat = (bb.north - bb.south) / h, V = g.values, W = g.width, H = g.height;
    const ok = (x) => !((g.nodata != null && x === g.nodata) || x < -1000 || x > 10000 || !Number.isFinite(x));
    const at = (c, r) => (c < 0 || r < 0 || c >= W || r >= H || !ok(V[r * W + c]) ? NaN : V[r * W + c]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, y] = fwd.forward([bb.west + (i + 0.5) * dLon, bb.north - (j + 0.5) * dLat]), c = (x - ox) / rx - 0.5, r = (y - oy) / ry - 0.5, c0 = Math.floor(c), r0 = Math.floor(r), u = c - c0, v = r - r0;
      const a = at(c0, r0), b = at(c0 + 1, r0), cc = at(c0, r0 + 1), d = at(c0 + 1, r0 + 1);
      out[j * w + i] = [a, b, cc, d].every(Number.isFinite) ? (a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + d * u) * v : at(Math.round(c), Math.round(r));
    }
    return { values: out, width: w, height: h, nodata: null };
  }
  /** A w × h grid of heights over a lon/lat box from one source (not HRDEM: maploader.js reads that itself).
   *  libs: { GeoTIFF, proj4 }. Resolves { values, width, height, nodata, source }. */
  async function fetchGrid(src, bb, w, h, o = {}) {
    const signal = o.signal, status = o.status || (() => {}), surface = o.surface || 'dtm', libs = o.libs || {}, res = o.res || src.res;
    if (surface === 'dsm' && !src.dsm) throw new Error(src.name + ' has no surface model');
    let g;
    try {
      if (src.kind === 'tiles') g = await readTiles(src, bb, w, h, signal, status, res);
      else if (src.kind === 'wcs20native') g = await readNative(src, bb, w, h, signal, status, res, libs, surface);
      else {
        status(`Requesting ${src.name} ${surface.toUpperCase()} (${src.country})…`);
        const url = requestUrl(src, bb, w, h, surface);
        if (src.kind === 'wcs20asc') g = parseAsc(await get(url, signal, 'text'));
        else if (src.kind === 'wmsbil') { const buf = await get(url, signal); if (buf.byteLength < w * h * 4) throw new Error('the service sent a short grid'); g = { values: new Float32Array(buf.slice(0, w * h * 4)), width: w, height: h, nodata: -99999 }; }
        else { status('Decoding GeoTIFF…'); g = await readTiff(await get(url, signal), libs.GeoTIFF); delete g.img; }
      }
    } catch (e) { if (signal && signal.aborted) throw e; if (isAbort(e)) throw e; throw new Error(`${src.name}: ${e.message || e}`); }
    if (src.fill === 'interpolate' && surface === 'dtm') { const nd = g.nodata, ok = (x) => !((nd != null && x === nd) || x < -1000 || x > 10000 || !Number.isFinite(x)), V = g.values;
      let valid = 0; for (let k = 0; k < V.length; k++) if (ok(V[k])) valid++;
      if (valid > V.length * 0.08) { g.filled = fillGaps(V, g.width, g.height, ok); } }
    return { ...g, source: src.name };
  }

  return { SOURCES, AREAS, byId, inRing, covers, sourcesAt, bestAt, coverage, colourFor, requestUrl, nativeUrl, fillGaps, tileXY, zoomFor, tileRange, decodePixel, parseAsc, fetchGrid };
});
