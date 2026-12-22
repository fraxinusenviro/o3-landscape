/* OZONE — GIS layers for the square (Nova Scotia first).
 *
 * A catalogue of provincial layers (NS GeoNOVA ArcGIS REST), read for the square, projected to the explorer's local metres
 * (x east, z SOUTH from the square's centre) and burnt into a LAND MODEL: a raster over the square that the vegetation and
 * the ground textures read.
 *
 * What each layer is used for:
 *  - Forest inventory (NS DNRR photo-interpreted stands): the strongest evidence there is for what grows where. Each stand
 *    carries its species composition in tenths (SP1..SP4 with SP1P..SP4P), crown closure (CRNCL, %) and height (HEIGHT, m),
 *    or — for non-forest land — a land class (FORNON): harvest, brush, barren, bog, old field, agriculture, urban, corridor…
 *    Stands set the species mix, density and height of the trees, and the land class decides whether trees grow at all and
 *    which ground photograph applies.
 *  - Wetlands (NSHN wet features): peat and moss ground, sparse black spruce and tamarack.
 *  - Roads (NSRN): a cleared, hard or gravel strip; no trees on it.
 *  - Buildings (NSTDB 1:10 000): footprints, as an alternative to OpenStreetMap's.
 *
 * Pure apart from fetchLayer (network). UMD: window.HRDEMGis / require('./gis.js').
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMGis = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NS = 'https://nsgiwa.novascotia.ca/arcgis/rest/services/';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------------------------------------------------------- the catalogue */
  const CATALOG = [
    { id: 'forest', name: 'Forest inventory (stands)', group: 'Nova Scotia', role: 'stands', geom: 'polygon', on: true, color: '#86c26b',
      url: NS + 'FOR/FOR_Forest_WM84/MapServer/0', fields: 'OBJECTID,FORNON,COVER_TYPE,SP1,SP1P,SP2,SP2P,SP3,SP3P,SP4,SP4P,CRNCL,HEIGHT,WETLND,PHOTOYR',
      source: 'NS Department of Natural Resources and Renewables, Forest Inventory',
      use: 'Species mix, crown closure and height of each stand; non-forest land (harvests, brush, barrens, bogs, fields, urban) decides where trees grow and the ground texture.' },
    { id: 'wetlands', name: 'Wetlands (NSHN)', group: 'Nova Scotia', role: 'wetland', geom: 'polygon', on: true, color: '#5fb3a7',
      url: NS + 'WTR/WTR_NSHN_UT83/MapServer/16', fields: 'OBJECTID,FEAT_CODE,FEAT_DESC',
      source: 'NS Topographic Database, hydrographic network (wet features)',
      use: 'Peat and moss ground; sparse black spruce and tamarack; no upland trees.' },
    { id: 'roads', name: 'Roads (NSRN)', group: 'Nova Scotia', role: 'roads', geom: 'line', on: true, color: '#d9c49a',
      url: NS + 'TRNS/TRNS_NSRN_Roads_WM84/MapServer/7', fields: 'OBJECTID,FEAT_DESC,ROADCLASS,STREET',
      source: 'NS Road Network',
      use: 'A cleared strip with a paved or gravel surface; trees kept off it.' },
    { id: 'nsbuildings', name: 'Buildings (NSTDB)', group: 'Nova Scotia', role: 'buildings', geom: 'polygon', on: false, color: '#c9b8a4',
      url: NS + 'BASE/BASE_NSTDB_10k_Buildings_WM84/MapServer/4', fields: 'OBJECTID,FEAT_CODE,FEAT_DESC',
      source: 'NS Topographic Database 1:10 000, buildings',
      use: 'Building footprints (no heights: drawn at a nominal storey count). OpenStreetMap buildings carry heights where mapped.' },
  ];

  /* ---------------------------------------------------------------- projection */
  function metresPerDeg(lat) { const p = lat * Math.PI / 180; return { lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; }
  function bounds(lat, lon, w, d) { const m = metresPerDeg(lat); return { west: lon - w / 2 / m.lon, east: lon + w / 2 / m.lon, south: lat - d / 2 / m.lat, north: lat + d / 2 / m.lat }; }
  function projector(lat0, lon0) { const m = metresPerDeg(lat0); return { toXZ: (lon, lat) => [(lon - lon0) * m.lon, -(lat - lat0) * m.lat], toLonLat: (x, z) => [lon0 + x / m.lon, lat0 - z / m.lat] }; }
  // GeoJSON geometry → local rings / lines.
  function polygonsOf(g, P) { const out = []; if (!g) return out; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; for (const poly of polys) out.push(poly.map((r) => r.map((c) => P.toXZ(c[0], c[1])))); return out; }
  function linesOf(g, P) { const out = []; if (!g) return out; const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []; for (const l of ls) if (l.length > 1) out.push(l.map((c) => P.toXZ(c[0], c[1]))); return out; }

  /* ---------------------------------------------------------------- reading a layer */
  async function fetchLayer(def, bb, opts = {}) {
    const out = [], page = 1000, f = opts.fetch || fetch;
    for (let off = 0; off < 20000; off += page) {
      const q = new URLSearchParams({ where: def.where || '1=1', outFields: def.fields || '*', f: 'geojson', geometry: [bb.west, bb.south, bb.east, bb.north].map((v) => v.toFixed(6)).join(','),
        geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', resultRecordCount: String(page), resultOffset: String(off) });
      // The time limit covers the wait for the server to answer, not the reading of its answer: on a busy page (a large scene
      // building) the body can take a while to be handed over, and abandoning a response that has arrived helps nobody.
      let answered = false; const ctl = new AbortController(), t = setTimeout(() => { if (!answered) ctl.abort(); }, opts.timeout || 45000);
      if (opts.signal) opts.signal.addEventListener('abort', () => ctl.abort(), { once: true });
      let j;
      try { const r = await f(def.url + '/query?' + q, { signal: ctl.signal }); answered = true; if (!r.ok) throw new Error('HTTP ' + r.status); j = await r.json(); }
      catch (e) { throw new Error(def.name + ': ' + (ctl.signal.aborted && !opts.signal?.aborted ? 'timed out' : e.message)); }
      finally { clearTimeout(t); }
      if (j.error) throw new Error(def.name + ': ' + (j.error.message || 'service error')); // a 200 carrying {"error":…} is a failure, not "nothing here"
      const fs = j.features || []; out.push(...fs);
      if (fs.length < page && !j.exceededTransferLimit && !j.properties?.exceededTransferLimit) break;
    }
    return out;
  }

  /* ---------------------------------------------------------------- forest stands */
  // NS forest inventory species codes → the engine's species. Codes the engine has no model for go to the nearest
  // equivalent in form and habitat (beech and tolerant hardwoods to sugar maple, poplar and intolerant hardwoods to white
  // birch, Scots pine to red pine…); the stand still records the code it came from.
  const NS_SPECIES = {
    RS: 'rspruce', BS: 'bspruce', WS: 'wspruce', SP: 'rspruce', NS: 'wspruce', BF: 'bfir', EH: 'hemlock', TH: 'hemlock',
    WP: 'wpine', RP: 'rpine', JP: 'jpine', SC: 'rpine', TL: 'tamarack', EL: 'tamarack', JL: 'tamarack', OS: 'rspruce',
    SM: 'smaple', BE: 'smaple', TH2: 'smaple', WA: 'smaple', IW: 'smaple', BA: 'smaple', OK: 'smaple', RO: 'smaple', AH: 'smaple', TOL: 'smaple',
    RM: 'rmaple', YB: 'ybirch', WB: 'wbirch', GB: 'wbirch', PO: 'wbirch', LA: 'wbirch', TA: 'wbirch', BP: 'wbirch', IH: 'wbirch', OH: 'rmaple', MM: 'rmaple', EC: 'rmaple', AS: 'rmaple',
  };
  /* Land classes, from the inventory's FORNON (non-forest code) and COVER_TYPE. For each: how much of each vegetation layer
   * grows (trees, understorey/shrubs, ground plants, relative to forest), and which GROUND SURFACE it has (weights over:
   * floor — the forest floor, needle litter or leaf litter by the stand's conifer share · slash · brush (regenerating shrubby
   * ground) · field (grass, lawn) · heath (blueberry barren) · rock · gravel · peat (bog: sphagnum and peat) · urban (yards,
   * hardstanding and lawn)). */
  const CLASSES = {
    forest:   { label: 'Forest',                     trees: 1,    shrubs: 1,   ground: 1,   tex: { floor: 1 } },
    harvest:  { label: 'Recent harvest',             trees: 0.12, shrubs: 1.6, ground: 1.3, tex: { slash: 0.6, brush: 0.3, floor: 0.1 }, young: true, slash: true },
    brush:    { label: 'Brush and regeneration',     trees: 0.25, shrubs: 2,   ground: 1.2, tex: { brush: 0.7, field: 0.3 }, young: true },
    dead:     { label: 'Windthrow or dead',          trees: 0.35, shrubs: 1.4, ground: 1,   tex: { floor: 0.6, slash: 0.4 }, dead: true },
    treated:  { label: 'Treated stand',              trees: 0.8,  shrubs: 0.6, ground: 0.8, tex: { floor: 0.7, field: 0.3 }, young: true },
    meadow:   { label: 'Moose meadow',               trees: 0.03, shrubs: 0.5, ground: 1.2, tex: { field: 0.85, peat: 0.15 } },
    barren:   { label: 'Barren or blueberry',        trees: 0.04, shrubs: 1.1, ground: 0.6, tex: { heath: 0.6, rock: 0.4 } },
    bog:      { label: 'Bog or wetland',             trees: 0.12, shrubs: 0.8, ground: 0.6, tex: { peat: 1 }, wet: true },
    oldfield: { label: 'Old field',                  trees: 0.06, shrubs: 0.7, ground: 1.1, tex: { field: 0.6, brush: 0.4 }, young: true },
    agri:     { label: 'Agriculture',                trees: 0,    shrubs: 0.05,ground: 0.3, tex: { field: 1 } },
    water:    { label: 'Water',                      trees: 0,    shrubs: 0,   ground: 0,   tex: { peat: 0.5, gravel: 0.5 } },
    coastal:  { label: 'Coastal',                    trees: 0.02, shrubs: 0.4, ground: 0.4, tex: { rock: 0.5, gravel: 0.5 } },
    urban:    { label: 'Urban, quarry or transport', trees: 0.02, shrubs: 0.1, ground: 0.15,tex: { urban: 1 }, hard: true },
    utility:  { label: 'Utility corridor',           trees: 0,    shrubs: 0.9, ground: 1,   tex: { field: 0.6, brush: 0.4 } },
  };
  const FORNON_CLASS = { 0: 'harvest', 60: 'harvest', 61: 'harvest', 33: 'brush', 38: 'brush', 39: 'brush', 83: 'brush', 88: 'brush', 89: 'brush',
    1: 'treated', 3: 'treated', 10: 'treated', 11: 'treated', 12: 'treated', 20: 'treated', 6: 'dead', 7: 'dead', 8: 'dead', 9: 'dead', 13: 'dead', 14: 'dead', 15: 'dead',
    16: 'meadow', 2: 'barren', 84: 'barren', 85: 'barren', 91: 'barren', 70: 'bog', 71: 'bog', 72: 'bog', 73: 'bog', 90: 'bog', 5: 'oldfield', 86: 'agri',
    74: 'water', 75: 'water', 77: 'water', 78: 'water', 76: 'coastal', 94: 'coastal', 87: 'urban', 92: 'urban', 93: 'urban', 95: 'urban', 98: 'urban', 99: 'urban', 96: 'utility', 97: 'utility' };

  /* One stand from its inventory attributes. comp: engine species → share (0..1, summing to 1) where the stand lists
   * species. A stand with a softwood/mixed/hardwood cover type is forest whatever FORNON says (the inventory carries a
   * FORNON on some forest stands too: treatment, windthrow); a forest stand with no species is forest of unknown make-up. */
  function classifyStand(a) {
    a = a || {};
    const cover = +a.COVER_TYPE || 0, fornon = a.FORNON == null || a.FORNON === '' ? null : +a.FORNON;
    const comp = {}, codes = [];
    for (let k = 1; k <= 4; k++) {
      const c = String(a['SP' + k] || '').trim().toUpperCase(), p = +a['SP' + k + 'P'] || 0;
      if (!c || !p) continue; codes.push(c + p);
      const sp = NS_SPECIES[c] || null; if (sp) comp[sp] = (comp[sp] || 0) + p;
    }
    const tot = Object.values(comp).reduce((s, v) => s + v, 0);
    if (tot > 0) for (const k in comp) comp[k] /= tot;
    let cls;
    if (cover === 2 || cover === 5 || cover === 8) cls = fornon != null && CLASSES[FORNON_CLASS[fornon]]?.dead ? 'dead' : fornon != null && FORNON_CLASS[fornon] === 'treated' ? 'treated' : 'forest';
    else if (fornon != null && FORNON_CLASS[fornon]) cls = FORNON_CLASS[fornon];
    else cls = 'forest'; // a code this table does not know, or nothing stated: left as forest of unknown make-up, never cleared
    const crown = Number.isFinite(+a.CRNCL) && +a.CRNCL > 0 ? clamp(+a.CRNCL / 100, 0.05, 1) : null;
    const height = Number.isFinite(+a.HEIGHT) && +a.HEIGHT > 0 ? +a.HEIGHT : null;
    const kind = cover === 2 ? 'softwood' : cover === 5 ? 'mixedwood' : cover === 8 ? 'hardwood' : null;
    const st = { cls, label: CLASSES[cls].label + (kind ? ' · ' + kind : ''), comp: tot > 0 ? comp : null, codes: codes.join(' '), crown, height, kind, wet: !!CLASSES[cls].wet || String(a.WETLND || '').trim() === 'W' };
    // How much of each vegetation layer grows here, relative to the forest default (the engines' stratum names).
    st.f = { canopy: treeFactor(st), understorey: CLASSES[cls].shrubs, ground: CLASSES[cls].ground };
    return st;
  }
  // Tree density relative to the forest default, from the class and the crown closure.
  function treeFactor(st) { const c = CLASSES[st.cls] || CLASSES.forest; return c.trees * (st.cls === 'forest' || st.cls === 'treated' || st.cls === 'dead' ? (st.crown == null ? 1 : clamp(0.25 + st.crown * 1.05, 0.25, 1.3)) : 1); }

  /* ---------------------------------------------------------------- rasterising */
  // Even–odd scanline fill of polygons (rings in local metres) into an n×n grid over the square; cell (i, j) centre at
  // x = (i + .5)/n·w − w/2, z = (j + .5)/n·d − d/2. fn(k) is called for every covered cell.
  function fillPolygon(rings, n, w, d, fn) {
    let zmin = Infinity, zmax = -Infinity; for (const r of rings) for (const p of r) { if (p[1] < zmin) zmin = p[1]; if (p[1] > zmax) zmax = p[1]; }
    const j0 = Math.max(0, Math.ceil((zmin + d / 2) / d * n - 0.5)), j1 = Math.min(n - 1, Math.floor((zmax + d / 2) / d * n - 0.5));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) / n * d - d / 2; xs.length = 0;
      for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const pa = r[a], pb = r[b]; if ((pa[1] > z) === (pb[1] > z)) continue;
        xs.push(pa[0] + (z - pa[1]) / (pb[1] - pa[1]) * (pb[0] - pa[0]));
      }
      xs.sort((u, v) => u - v);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] + w / 2) / w * n - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[q + 1] + w / 2) / w * n - 0.5));
        for (let i = i0; i <= i1; i++) fn(j * n + i);
      }
    }
  }
  // Lines with a half-width in metres: coverage 0..255, soft at the edges.
  function strokeLine(line, half, n, w, d, out) {
    const cx = w / n, cz = d / n, reach = half + Math.max(cx, cz);
    for (let s = 0; s + 1 < line.length; s++) {
      const [ax, az] = line[s], [bx, bz] = line[s + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + w / 2) / cx)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + reach + w / 2) / cx));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + d / 2) / cz)), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + reach + d / 2) / cz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * cx - w / 2, z = (j + 0.5) * cz - d / 2, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), ex = ax + t * dx - x, ez = az + t * dz - z;
        const e = Math.sqrt(ex * ex + ez * ez), v = Math.round(255 * clamp((half + cx * 0.5 - e) / cx, 0, 1)), k = j * n + i;
        if (v > out[k]) out[k] = v;
      }
    }
  }
  // Road half-widths by NSRN class (metres, carriageway plus shoulders and the cleared margin trees keep off).
  function roadHalfWidth(p) {
    const c = String(p.ROADCLASS || '').toUpperCase(), desc = String(p.FEAT_DESC || '');
    const half = c === 'EX' || c === 'FW' ? 9 : c === 'AR' ? 7 : c === 'CO' ? 5.5 : c === 'LO' ? 4.5 : c === 'DW' || c === 'RA' || /Resource|Dry Weather/i.test(desc) ? 2.6 : 3.5;
    return { half, paved: !/Unpaved/i.test(desc) && !(c === 'DW' || c === 'RA') };
  }

  /* The land model: everything the layers say about the square, on one n×n raster.
   *  stand  : Int32 index into stands (−1 none)        wet  : 0..255 mapped wetland
   *  road   : 0..255 road surface coverage              hard : 0..255 paved road surface
   *  built  : 0..255 building footprint (no trees; drawn as ground when the buildings are hidden)
   * at(x, z) answers for a point: { stand, wet, road } for the vegetation passes. */
  function buildLand(layers, opts) {
    const { n = 256, width: w, depth: d } = opts, P = projector(opts.lat, opts.lon);
    const stand = new Int32Array(n * n).fill(-1), wet = new Uint8Array(n * n), road = new Uint8Array(n * n), hard = new Uint8Array(n * n), built = new Uint8Array(n * n), stands = [];
    for (const f of layers.forest || []) {
      const st = classifyStand(f.properties || f.attributes); st.id = f.id ?? f.properties?.OBJECTID; const idx = stands.push(st) - 1;
      for (const rings of polygonsOf(f.geometry, P)) fillPolygon(rings, n, w, d, (k) => { stand[k] = idx; });
    }
    for (const f of layers.wetlands || []) for (const rings of polygonsOf(f.geometry, P)) fillPolygon(rings, n, w, d, (k) => { wet[k] = 255; });
    const roads = [];
    for (const f of layers.roads || []) {
      const p = f.properties || {}, rw = roadHalfWidth(p);
      for (const l of linesOf(f.geometry, P)) {
        roads.push({ line: l, half: rw.half, paved: rw.paved, name: p.STREET || '', cls: String(p.ROADCLASS || '').toUpperCase(), desc: String(p.FEAT_DESC || '') });
        strokeLine(l, rw.half, n, w, d, road);
        if (rw.paved) strokeLine(l, rw.half * 0.6, n, w, d, hard);
      }
    }
    const nsBuildings = [];
    for (const f of layers.nsbuildings || []) for (const rings of polygonsOf(f.geometry, P)) { nsBuildings.push({ rings, height: null, levels: null, source: 'NSTDB' }); fillPolygon(rings, n, w, d, (k) => { built[k] = 255; }); }
    const cell = (x, z) => { const i = Math.floor((x + w / 2) / w * n), j = Math.floor((z + d / 2) / d * n); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
    const at = (x, z) => { const k = cell(x, z); if (k < 0) return null; const s = stand[k]; return { stand: s >= 0 ? stands[s] : null, wet: wet[k] / 255, road: road[k] / 255, hard: hard[k] / 255, built: built[k] / 255 }; };
    const counts = {}; for (const s of stand) if (s >= 0) counts[stands[s].cls] = (counts[stands[s].cls] || 0) + 1;
    const share = {}; for (const k in counts) share[k] = counts[k] / (n * n);
    return { n, width: w, depth: d, stand, stands, wet, road, hard, built, roads, nsBuildings, at, share };
  }

  /* Ground-surface weights per cell for the shader, in three RGBA rasters (each 0..255):
   *   a: peat (bog, wet) · rock · field (grass, lawn) · slash
   *   b: asphalt (paved roads) · gravel (unpaved roads, beaches, shores) · needle litter · leaf litter
   *   c: heath (blueberry barren) · brush (regenerating shrubby ground) · urban (yards, hardstanding, lawn) · crop drills (green rows)
   *   d: sand · cobble · lichen (Cladonia) · burnt          e: mud · wildflowers · salt-marsh grass · tilled soil   — painted biomes
   * A forest stand's floor is split into needle and leaf litter by its conifer share (by species, or by the inventory's
   * softwood / mixedwood / hardwood cover type when no species are listed). Mapped wetland adds peat; roads are laid on top. */
  const CONIFERS = new Set(['rspruce', 'bspruce', 'wspruce', 'bfir', 'hemlock', 'wpine', 'rpine', 'jpine', 'tamarack']), NS_KNOWN = new Set(Object.values(NS_SPECIES));
  function coniferShare(st) {
    if (st.comp) { let c = 0; for (const k in st.comp) if (CONIFERS.has(k) || (!NS_KNOWN.has(k) && typeof VegTrees !== 'undefined' && VegTrees.isConifer && VegTrees.isConifer(k))) c += st.comp[k]; return c; } // a registered species (veg/trees.js) is a conifer by its preset
    return st.kind === 'softwood' ? 0.9 : st.kind === 'hardwood' ? 0.1 : 0.5;
  }
  function textureRaster(land) {
    const { n, stand, stands, wet, road, hard } = land, A = new Uint8Array(n * n * 4), B = new Uint8Array(n * n * 4), C = new Uint8Array(n * n * 4), Dr = new Uint8Array(n * n * 4), Er = new Uint8Array(n * n * 4);
    const memo = new Map();
    const weights = (st) => { if (memo.has(st)) return memo.get(st); const T = st.tex || CLASSES[st.cls].tex, con = coniferShare(st), f = T.floor || 0; // st.tex: a painted biome's own surface
      const w = { peat: (T.peat || 0) + (st.wet && st.cls !== 'bog' && !st.tex ? 0.5 : 0), rock: T.rock || 0, field: T.field || 0, slash: T.slash || 0, gravel: T.gravel || 0,
        needle: f * con, leaf: f * (1 - con), heath: T.heath || 0, brush: T.brush || 0, urban: T.urban || 0,
        sand: T.sand || 0, cobble: T.cobble || 0, lichen: T.lichen || 0, burnt: T.burnt || 0, mud: T.mud || 0, flowers: T.flowers || 0, saltmarsh: T.saltmarsh || 0, soil: T.soil || 0, crop: T.crop || 0 };
      memo.set(st, w); return w; };
    for (let k = 0; k < n * n; k++) {
      const st = stand[k] >= 0 ? stands[stand[k]] : null, w = st ? weights(st) : {};
      const peat = Math.max(w.peat || 0, wet[k] / 255), r = road[k] / 255, h = hard[k] / 255;
      const slab = land.pave && land.pave[k]; // a city quarter's paved ground (layers.js): slabs, not asphalt
      const o = k * 4, q = (v) => Math.round(clamp(v || 0, 0, 1) * 255);
      if (slab) { C[o + 2] = 255; continue; }
      A[o] = q(peat); A[o + 1] = q(w.rock); A[o + 2] = q(w.field); A[o + 3] = q(w.slash);
      B[o] = q(h); B[o + 1] = q(Math.max(w.gravel || 0, r * (1 - h))); B[o + 2] = q(w.needle); B[o + 3] = q(w.leaf);
      C[o] = q(w.heath); C[o + 1] = q(w.brush); C[o + 2] = q(w.urban); C[o + 3] = q(w.crop);
      Dr[o] = q(w.sand); Dr[o + 1] = q(w.cobble); Dr[o + 2] = q(w.lichen); Dr[o + 3] = q(w.burnt);
      Er[o] = q(w.mud); Er[o + 1] = q(w.flowers); Er[o + 2] = q(w.saltmarsh); Er[o + 3] = q(w.soil);
    }
    // One soft blur pass (radius 1 cell) so stand edges grade over a couple of metres rather than step.
    for (const px of [A, B, C, Dr, Er]) { const src = px.slice();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { let s2 = 0, m = 0; for (let b2 = -1; b2 <= 1; b2++) for (let a2 = -1; a2 <= 1; a2++) { const x = i + a2, y = j + b2; if (x < 0 || y < 0 || x >= n || y >= n) continue; s2 += src[(y * n + x) * 4 + c]; m++; } px[(j * n + i) * 4 + c] = s2 / m; } }
    return { a: A, b: B, c: C, d: Dr, e: Er };
  }

  /* ---------------------------------------------------------------- coordinates for pins */
  /* Latitude/longitude → UTM (transverse Mercator, GRS80 — the NAD83(CSRS) ellipsoid; WGS84 differs by 0.1 mm here). The
   * zone is the standard 6° zone for the longitude unless given. Accurate to millimetres within the zone. */
  function toUTM(lat, lon, zone) {
    const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
    zone = zone || Math.floor((lon + 180) / 6) + 1; const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
    const p = lat * Math.PI / 180, l = lon * Math.PI / 180, sp = Math.sin(p), cp = Math.cos(p), tp = Math.tan(p);
    const N = a / Math.sqrt(1 - e2 * sp * sp), T = tp * tp, C = ep2 * cp * cp, A = cp * (l - lon0), e4 = e2 * e2, e6 = e4 * e2;
    const M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p) + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p) - (35 * e6 / 3072) * Math.sin(6 * p));
    const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    let Nn = k0 * (M + N * tp * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
    if (lat < 0) Nn += 1e7;
    return { zone, hemi: lat >= 0 ? 'N' : 'S', easting: E, northing: Nn };
  }
  function toDMS(v, pos, neg) { const s = v < 0 ? neg : pos, a = Math.abs(v), d = Math.floor(a), mf = (a - d) * 60, m = Math.floor(mf), sec = (mf - m) * 60; return `${d}° ${String(m).padStart(2, '0')}′ ${sec.toFixed(2).padStart(5, '0')}″ ${s}`; }

  return { coniferShare, toUTM, toDMS, CATALOG, NS_SPECIES, CLASSES, FORNON_CLASS, metresPerDeg, bounds, projector, polygonsOf, linesOf, fetchLayer, classifyStand, treeFactor, fillPolygon, strokeLine, roadHalfWidth, buildLand, textureRaster };
});
