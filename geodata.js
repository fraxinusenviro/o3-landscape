/* OZONE Terrain & Vegetation Engine — GIS data sources, as data (HRDEMGeo). Pure: it builds requests and reads answers;
 * datalayers.js does the fetching and the drawing.
 *
 * A project's terrain is one bounded square, and that is what makes sources added afterwards simple: every layer is asked
 * for THE SQUARE, once, and becomes one of two things —
 *
 *   a RASTER   one picture over the square. An ArcGIS map or image service and a WMS are asked for the square's bounds in
 *              EPSG:4326: the explorer's local frame is linear in longitude and latitude (metres per degree fixed at the
 *              square's centre), so that picture lies on the square exactly. XYZ tiles are mosaicked for the bounds.
 *   VECTORS    features in longitude/latitude, projected to local metres (x east, z SOUTH), each a point, a line or an
 *              area. ArcGIS feature queries, an OGC API Features collection, or a file (GeoJSON, KML, GPX, CSV of points).
 *
 * Refuse, don't repair: a URL that is not a service this module knows, or a file it cannot read, is an Error whose message
 * says what was expected. Nothing is guessed into place.
 *
 * UMD: window.HRDEMGeo / require('./geodata.js').
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMGeo = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NS = 'https://nsgiwa.novascotia.ca/arcgis/rest/services/', NB = 'https://geonb.snb.ca/arcgis/rest/services/', ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  const HRDEM_WMS = 'https://datacube.services.geo.ca/wrapper/ogc/elevation-hrdem-mosaic';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------------------------------------------------------- the catalogue: sources known to answer
   * `layer` entries are added as they are; `service` entries open the service so one of its layers can be chosen. */
  const CATALOG = [
    { group: 'Basemaps', name: 'World Imagery (Esri)', kind: 'raster', src: { type: 'xyz', url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}' }, credit: 'Imagery © Esri, Maxar, Earthstar Geographics' },
    { group: 'Basemaps', name: 'World Topographic Map (Esri)', kind: 'raster', src: { type: 'xyz', url: ESRI + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}' }, credit: '© Esri and its data providers' },
    { group: 'Basemaps', name: 'OpenStreetMap', kind: 'raster', src: { type: 'xyz', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' }, credit: '© OpenStreetMap contributors' },
    { group: 'Elevation (NRCan HRDEM)', name: 'HRDEM hillshade — bare earth (DTM)', kind: 'raster', src: { type: 'wms', url: HRDEM_WMS, layers: 'dtm-hillshade' }, credit: 'HRDEM © Natural Resources Canada' },
    { group: 'Elevation (NRCan HRDEM)', name: 'HRDEM hillshade — surface with canopy (DSM)', kind: 'raster', src: { type: 'wms', url: HRDEM_WMS, layers: 'dsm-hillshade' }, credit: 'HRDEM © Natural Resources Canada' },
    { group: 'Nova Scotia', name: 'Property parcels (NSPRD)', kind: 'vector', src: { type: 'arcgis', url: 'https://nsgiwa2.novascotia.ca/arcgis/rest/services/PLAN/PLAN_NSPRD_WM84/MapServer/0' }, style: { color: '#ffe066', fill: '#ffe066', fillOpacity: 0.04, width: 1.6, label: 'PID' }, credit: '© Province of Nova Scotia (NSPRD)' },
    { group: 'Nova Scotia', name: 'Watercourses (NSHN lines)', kind: 'vector', src: { type: 'arcgis', url: NS + 'WTR/WTR_NSHN_UT83/MapServer/1' }, style: { color: '#4fa8ff', width: 2 }, credit: '© Province of Nova Scotia (NSHN)' },
    { group: 'Nova Scotia', name: 'Waterbodies (NSHN polygons)', kind: 'vector', src: { type: 'arcgis', url: NS + 'WTR/WTR_NSHN_UT83/MapServer/2' }, style: { color: '#4fa8ff', fill: '#4fa8ff', fillOpacity: 0.3, width: 1.4 }, credit: '© Province of Nova Scotia (NSHN)' },
    { group: 'Nova Scotia', name: 'Wetlands (NSHN wet features)', kind: 'vector', src: { type: 'arcgis', url: NS + 'WTR/WTR_NSHN_UT83/MapServer/16' }, style: { color: '#5fe0c2', fill: '#5fe0c2', fillOpacity: 0.3, width: 1.4 }, credit: '© Province of Nova Scotia (NSHN)' },
    { group: 'Nova Scotia', name: 'Forest inventory (stands)', kind: 'vector', src: { type: 'arcgis', url: NS + 'FOR/FOR_Forest_WM84/MapServer/0' }, style: { color: '#b6f36a', fill: '#b6f36a', fillOpacity: 0.08, width: 1.2 }, credit: '© Province of Nova Scotia (DNRR Forest Inventory)' },
    { group: 'Nova Scotia', name: 'Roads (NSRN)', kind: 'vector', src: { type: 'arcgis', url: NS + 'TRNS/TRNS_NSRN_Roads_WM84/MapServer/7' }, style: { color: '#ff8a65', width: 2.2, label: 'STREET' }, credit: '© Province of Nova Scotia (NSRN)' },
    { group: 'Nova Scotia', name: 'Buildings (NSTDB 1:10 000)', kind: 'vector', src: { type: 'arcgis', url: NS + 'BASE/BASE_NSTDB_10k_Buildings_WM84/MapServer/4' }, style: { color: '#ff6fae', fill: '#ff6fae', fillOpacity: 0.35, width: 1.2 }, credit: '© Province of Nova Scotia (NSTDB)' },
    { group: 'Nova Scotia', name: 'Hydrographic network — every layer…', service: NS + 'WTR/WTR_NSHN_UT83/MapServer' },
    { group: 'Nova Scotia', name: 'All Nova Scotia services (GeoNOVA)…', service: NS.replace(/\/$/, '') },
    { group: 'New Brunswick', name: 'Property parcels (SNB)', kind: 'vector', src: { type: 'arcgis', url: NB + 'GeoNB_SNB_Parcels/MapServer/0' }, style: { color: '#ffe066', fill: '#ffe066', fillOpacity: 0.04, width: 1.6, label: 'PID' }, credit: '© Service New Brunswick (GeoNB)' },
    { group: 'New Brunswick', name: 'Regulated wetlands…', service: NB + 'GeoNB_ENV_Wetlands/MapServer' },
    { group: 'New Brunswick', name: 'Hydrographic network (NBHN)…', service: NB + 'GeoNB_DNR_NBHN/MapServer' },
    { group: 'New Brunswick', name: 'Forest inventory…', service: NB + 'GeoNB_DNR_Forest/MapServer' },
    { group: 'New Brunswick', name: 'Buildings…', service: NB + 'GeoNB_SNB_Buildings/MapServer' },
    { group: 'New Brunswick', name: 'All New Brunswick services (GeoNB)…', service: NB.replace(/\/$/, '') },
  ];

  /* ---------------------------------------------------------------- ArcGIS REST */
  /** What an ArcGIS REST address points at: the services directory, a folder, a service, or one layer of a service. */
  function parseArcgisUrl(url) {
    const u = String(url || '').trim().split(/[?#]/)[0].replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(u)) throw new Error('An address starting with http:// or https:// is needed');
    const m = u.match(/^(.*\/rest\/services)(?:\/(.*))?$/i); if (!m) throw new Error('This is not an ArcGIS REST address (it has no /rest/services)');
    const rest = m[2] || '', s = rest.match(/^(.*?)\/(MapServer|FeatureServer|ImageServer)(?:\/(\d+))?$/i);
    if (!s) return { level: rest ? 'folder' : 'root', root: m[1], url: u, folder: rest };
    const kind = { mapserver: 'MapServer', featureserver: 'FeatureServer', imageserver: 'ImageServer' }[s[2].toLowerCase()], service = `${m[1]}/${s[1]}/${kind}`;
    return { level: s[3] != null ? 'layer' : 'service', root: m[1], url: u, service, kind, name: s[1].split('/').pop().replace(/_/g, ' '), layerId: s[3] != null ? +s[3] : null };
  }
  const GEOM = { esriGeometryPoint: 'point', esriGeometryMultipoint: 'point', esriGeometryPolyline: 'line', esriGeometryPolygon: 'polygon' };
  /** A directory answer (`?f=json` of the root or a folder) as rows to open. */
  function readDirectory(json, at) {
    if (json && json.error) throw new Error(json.error.message || 'The server refused the request');
    const rows = []; for (const f of (json && json.folders) || []) rows.push({ type: 'folder', name: f, url: `${at.root}/${at.folder ? at.folder + '/' : ''}${String(f).split('/').pop()}` });
    for (const s of (json && json.services) || []) if (/^(MapServer|FeatureServer|ImageServer)$/.test(s.type)) rows.push({ type: 'service', name: String(s.name).split('/').pop().replace(/_/g, ' '), kind: s.type, url: `${at.root}/${s.name}/${s.type}` });
    return rows;
  }
  /** A service answer as its layers: [{ id, name, geom, group, depth, queryable }]. Group layers are kept, marked, to draw the tree. */
  function readService(json, at) {
    if (json && json.error) throw new Error(json.error.message || 'The server refused the request');
    if (at.kind === 'ImageServer') return { name: (json && json.name) || at.name, image: true, layers: [], query: false, map: true };
    const caps = String((json && json.capabilities) || ''), all = (json && json.layers) || [], byId = new Map(all.map((l) => [l.id, l]));
    const depth = (l) => { let d = 0, seen = new Set(); while (l && l.parentLayerId != null && l.parentLayerId >= 0 && !seen.has(l.id)) { seen.add(l.id); l = byId.get(l.parentLayerId); d++; } return d; };
    return { name: (json && (json.mapName || json.name)) || at.name, image: false, query: /Query/i.test(caps) || at.kind === 'FeatureServer', map: at.kind === 'MapServer' && /Map/i.test(caps || 'Map'),
      layers: all.map((l) => ({ id: l.id, name: l.name, geom: GEOM[l.geometryType] || '', group: !!(l.subLayerIds && l.subLayerIds.length) || /group/i.test(l.type || ''), depth: depth(l) })) };
  }
  const bboxParam = (bb) => [bb.west, bb.south, bb.east, bb.north].map((v) => v.toFixed(7)).join(',');
  /** One page of a feature query for the square, as GeoJSON in WGS 84. */
  function arcgisQueryUrl(layerUrl, bb, offset = 0, where = '1=1', page = 1000, token) {
    const q = new URLSearchParams({ where: where || '1=1', geometry: bboxParam(bb), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', outSR: '4326', f: 'geojson', resultOffset: String(offset), resultRecordCount: String(page) });
    if (token) q.set('token', token); return `${layerUrl}/query?${q}`;
  }
  /** A picture of a map service (some or all of its layers) or an image service, for the square. */
  function arcgisImageUrl(src, bb, w, h) {
    const img = /ImageServer$/i.test(src.url), q = new URLSearchParams({ bbox: bboxParam(bb), bboxSR: '4326', imageSR: '4326', size: `${w},${h}`, format: img ? 'png' : 'png32', transparent: 'true', f: 'image' });
    if (!img && src.show && src.show.length) q.set('layers', 'show:' + src.show.join(',')); if (!img) q.set('dpi', '96'); if (src.token) q.set('token', src.token);
    return `${src.url}/${img ? 'exportImage' : 'export'}?${q}`;
  }
  /** Esri JSON (the fallback when a server has no GeoJSON output) to GeoJSON. Polygon rings are grouped by orientation. */
  function esriToGeoJSON(fs) {
    const ringArea = (r) => { let a = 0; for (let i = 0; i + 1 < r.length; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
    const geom = (g) => { if (!g) return null; if (g.x != null) return { type: 'Point', coordinates: [g.x, g.y] }; if (g.points) return { type: 'MultiPoint', coordinates: g.points };
      if (g.paths) return g.paths.length === 1 ? { type: 'LineString', coordinates: g.paths[0] } : { type: 'MultiLineString', coordinates: g.paths };
      if (g.rings) { const polys = []; for (const r of g.rings) { if (ringArea(r) <= 0 || !polys.length) polys.push([r]); else polys[polys.length - 1].push(r); } return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys }; } return null; };
    return { type: 'FeatureCollection', features: ((fs && fs.features) || []).map((f) => ({ type: 'Feature', properties: f.attributes || {}, geometry: geom(f.geometry) })) };
  }

  /* ---------------------------------------------------------------- WMS, XYZ, OGC API */
  /** WMS GetMap for the square. 1.3.0 asks in EPSG:4326 with the axis order that version means (latitude first). */
  function wmsUrl(src, bb, w, h) {
    const base = String(src.url).split('?')[0], keep = new URLSearchParams(String(src.url).split('?')[1] || ''), v = src.version === '1.1.1' ? '1.1.1' : '1.3.0', q = new URLSearchParams();
    for (const [k, val] of keep) if (!/^(service|request|version|layers|styles|crs|srs|bbox|width|height|format|transparent)$/i.test(k)) q.set(k, val);
    q.set('service', 'WMS'); q.set('version', v); q.set('request', 'GetMap'); q.set('layers', src.layers || ''); q.set('styles', src.styles || ''); q.set('format', src.format || 'image/png'); q.set('transparent', 'true'); q.set('width', String(w)); q.set('height', String(h));
    if (v === '1.3.0') { q.set('crs', 'EPSG:4326'); q.set('bbox', [bb.south, bb.west, bb.north, bb.east].map((x) => x.toFixed(7)).join(',')); } else { q.set('srs', 'EPSG:4326'); q.set('bbox', bboxParam(bb)); }
    return `${base}?${q}`;
  }
  /** The named layers of a WMS capabilities document (parsed by the caller's DOMParser), with titles. */
  function readWmsCapabilities(doc) {
    if (!doc || doc.querySelector('parsererror')) throw new Error('The server did not answer with a WMS capabilities document');
    const out = []; for (const l of doc.querySelectorAll('Layer')) { const n = [...l.children].find((c) => c.localName === 'Name'), t = [...l.children].find((c) => c.localName === 'Title'); if (n && n.textContent.trim()) out.push({ name: n.textContent.trim(), title: (t && t.textContent.trim()) || n.textContent.trim() }); }
    if (!out.length) throw new Error('This WMS lists no layers'); const root = doc.documentElement; return { version: root.getAttribute('version') === '1.1.1' ? '1.1.1' : '1.3.0', layers: out };
  }
  const lon2t = (lon, z) => (lon + 180) / 360 * 2 ** z, lat2t = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
  /** The tiles that cover the square at a zoom chosen for `px` pixels across it: { z, x0, y0, cols, rows, tiles: [{x, y, dx, dy}], size: [w, h] } (dx, dy in tile widths from the square's NW corner). */
  function xyzCover(bb, lat, widthM, px = 2048, maxZoom = 19) {
    const mpp = widthM / px, z = clamp(Math.floor(Math.log2(156543.03 * Math.cos(lat * Math.PI / 180) / mpp)), 3, maxZoom);
    const x0 = lon2t(bb.west, z), x1 = lon2t(bb.east, z), y0 = lat2t(bb.north, z), y1 = lat2t(bb.south, z), tiles = [];
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) tiles.push({ x, y, dx: x - x0, dy: y - y0 });
    return { z, tiles, size: [(x1 - x0) * 256, (y1 - y0) * 256] };
  }
  const xyzUrl = (tpl, z, x, y) => String(tpl).replace(/\{z\}/g, z).replace(/\{x\}/g, x).replace(/\{y\}/g, y).replace(/\{-y\}/g, 2 ** z - 1 - y).replace(/\{s\}/g, 'a');
  /** OGC API Features: one page of a collection's items for the square. */
  function ogcItemsUrl(base, collection, bb, limit = 1000, offset = 0) { const b = String(base).split('?')[0].replace(/\/+$/, '').replace(/\/collections(\/.*)?$/, ''); return `${b}/collections/${encodeURIComponent(collection)}/items?${new URLSearchParams({ bbox: bboxParam(bb), limit: String(limit), offset: String(offset), f: 'json' })}`; }
  const ogcCollectionsUrl = (base) => String(base).split('?')[0].replace(/\/+$/, '').replace(/\/collections(\/.*)?$/, '') + '/collections?f=json';

  /* ---------------------------------------------------------------- features */
  /** Any GeoJSON as a flat list of simple parts: [{ t: 'point' | 'line' | 'polygon', c, props, f }] (f = the feature's index). */
  function flatten(gj) {
    const out = [], feats = !gj ? [] : gj.type === 'FeatureCollection' ? gj.features || [] : gj.type === 'Feature' ? [gj] : [{ type: 'Feature', properties: {}, geometry: gj }];
    const add = (g, props, f) => { if (!g) return; const c = g.coordinates;
      if (g.type === 'Point') out.push({ t: 'point', c, props, f }); else if (g.type === 'MultiPoint') for (const p of c) out.push({ t: 'point', c: p, props, f });
      else if (g.type === 'LineString') out.push({ t: 'line', c, props, f }); else if (g.type === 'MultiLineString') for (const l of c) out.push({ t: 'line', c: l, props, f });
      else if (g.type === 'Polygon') out.push({ t: 'polygon', c, props, f }); else if (g.type === 'MultiPolygon') for (const p of c) out.push({ t: 'polygon', c: p, props, f });
      else if (g.type === 'GeometryCollection') for (const q of g.geometries || []) add(q, props, f); };
    feats.forEach((ft, i) => { if (ft && ft.type === 'Feature') add(ft.geometry, ft.properties || {}, i); });
    return out;
  }
  const okPt = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  /** Flattened parts in local metres, each with its box: [{ t, pts | rings, props, f, bb: [x0, z0, x1, z1] }]. Parts wholly outside the square (plus `pad` metres) are dropped; nothing is cut. */
  function toLocal(parts, toXZ, width, depth, pad = 0) {
    const out = [], hw = width / 2 + pad, hd = depth / 2 + pad;
    for (const p of parts) {
      const bb = [Infinity, Infinity, -Infinity, -Infinity], conv = (ring) => { const r = []; for (const q of ring) { if (!okPt(q)) continue; const [x, z] = toXZ(q[0], q[1]); r.push([x, z]); if (x < bb[0]) bb[0] = x; if (z < bb[1]) bb[1] = z; if (x > bb[2]) bb[2] = x; if (z > bb[3]) bb[3] = z; } return r; };
      let o; if (p.t === 'point') { if (!okPt(p.c)) continue; o = { t: 'point', pts: conv([p.c]) }; } else if (p.t === 'line') { o = { t: 'line', pts: conv(p.c) }; if (o.pts.length < 2) continue; } else { o = { t: 'polygon', rings: p.c.map(conv).filter((r) => r.length >= 3) }; if (!o.rings.length) continue; }
      if (bb[2] < -hw || bb[0] > hw || bb[3] < -hd || bb[1] > hd) continue; o.props = p.props; o.f = p.f; o.bb = bb; out.push(o);
    }
    return out;
  }
  /** The attribute names found, most common first, with a guess at the best one to label by. */
  function fieldsOf(parts, limit = 400) {
    const n = new Map(); for (const p of parts.slice(0, limit)) for (const [k, v] of Object.entries(p.props || {})) if (v != null && v !== '' && typeof v !== 'object') n.set(k, (n.get(k) || 0) + 1);
    const names = [...n.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]), label = names.find((k) => /^(name|label|title|street|feat_desc|pid|id)$/i.test(k)) || names.find((k) => /name|desc|label/i.test(k)) || '';
    return { names, label };
  }
  /** Colours for the values of a field: the commonest `max` values get one each, in order; the rest share `other`. */
  function classify(parts, field, palette, max = 10) {
    const n = new Map(); for (const p of parts) { const v = p.props ? p.props[field] : null; if (v == null || v === '') continue; const k = String(v); n.set(k, (n.get(k) || 0) + 1); }
    const out = {}; [...n.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, max).forEach(([k], i) => { out[k] = palette[i % palette.length]; }); return out;
  }
  const colourOf = (style, props) => { if (style.classField && props) { const c = style.classes[String(props[style.classField])]; if (c) return c; } return null; };
  const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z); };
  const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a / 2); };
  const lineLength = (l) => { let d = 0; for (let i = 1; i < l.length; i++) d += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return d; };
  const partArea = (p) => p.rings.reduce((a, r, i) => a + (i ? -1 : 1) * ringArea(r), 0);
  /** What is at (x, z), nearest first by kind: a point within tol, else a line within tol, else the SMALLEST area containing it (so a pond inside a parcel can be reached). */
  function hit(local, x, z, tol) {
    let best = null, bk = 9, bd = Infinity;
    for (const p of local) {
      if (x < p.bb[0] - tol || x > p.bb[2] + tol || z < p.bb[1] - tol || z > p.bb[3] + tol) continue;
      if (p.t === 'point') { const d = Math.hypot(p.pts[0][0] - x, p.pts[0][1] - z); if (d <= tol && (bk > 0 || d < bd)) { best = p; bk = 0; bd = d; } }
      else if (p.t === 'line') { if (bk < 1) continue; let d = Infinity; for (let i = 1; i < p.pts.length; i++) d = Math.min(d, segDist(x, z, p.pts[i - 1], p.pts[i])); if (d <= tol && (bk > 1 || d < bd)) { best = p; bk = 1; bd = d; } }
      else { if (bk < 2) continue; if (!inRing(x, z, p.rings[0]) || p.rings.slice(1).some((r) => inRing(x, z, r))) continue; const a = partArea(p); if (bk > 2 || a < bd) { best = p; bk = 2; bd = a; } }
    }
    return best;
  }

  /* ---------------------------------------------------------------- files */
  const txt = (el, name) => { const c = [...el.getElementsByTagName('*')].find((e) => e.localName === name); return c ? c.textContent.trim() : ''; };
  const coordList = (s) => String(s).trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [p[0], p[1]]);
  /** KML placemarks as GeoJSON (points, lines, polygons with holes, MultiGeometry). Styles are not read. `doc` is a parsed XML document. */
  function kmlToGeoJSON(doc) {
    if (!doc || doc.querySelector('parsererror')) throw new Error('The KML could not be read (it is not well-formed XML)');
    const feats = [], els = (el, name) => [...el.getElementsByTagName('*')].filter((e) => e.localName === name);
    for (const pm of els(doc, 'Placemark')) {
      const props = { name: txt(pm, 'name') }; const d = txt(pm, 'description'); if (d) props.description = d.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
      for (const sd of els(pm, 'SimpleData')) props[sd.getAttribute('name')] = sd.textContent.trim(); for (const dt of els(pm, 'Data')) props[dt.getAttribute('name')] = txt(dt, 'value');
      const geoms = [];
      for (const p of els(pm, 'Point')) { const c = coordList(txt(p, 'coordinates'))[0]; if (c) geoms.push({ type: 'Point', coordinates: c }); }
      for (const l of els(pm, 'LineString')) { const c = coordList(txt(l, 'coordinates')); if (c.length > 1) geoms.push({ type: 'LineString', coordinates: c }); }
      for (const pg of els(pm, 'Polygon')) { const rings = [], ob = els(pg, 'outerBoundaryIs')[0]; if (ob) rings.push(coordList(txt(ob, 'coordinates'))); for (const ib of els(pg, 'innerBoundaryIs')) rings.push(coordList(txt(ib, 'coordinates'))); if (rings.length && rings[0].length > 2) geoms.push({ type: 'Polygon', coordinates: rings }); }
      if (geoms.length) feats.push({ type: 'Feature', properties: props, geometry: geoms.length === 1 ? geoms[0] : { type: 'GeometryCollection', geometries: geoms } });
    }
    if (!feats.length) throw new Error('The KML holds no placemarks with a point, line or polygon'); return { type: 'FeatureCollection', features: feats };
  }
  /** GPX waypoints, routes and tracks as GeoJSON. */
  function gpxToGeoJSON(doc) {
    if (!doc || doc.querySelector('parsererror')) throw new Error('The GPX could not be read (it is not well-formed XML)');
    const feats = [], els = (el, name) => [...el.getElementsByTagName('*')].filter((e) => e.localName === name), pt = (e) => [+e.getAttribute('lon'), +e.getAttribute('lat')];
    for (const w of els(doc, 'wpt')) feats.push({ type: 'Feature', properties: { name: txt(w, 'name'), ele: txt(w, 'ele') }, geometry: { type: 'Point', coordinates: pt(w) } });
    for (const r of els(doc, 'rte')) { const c = els(r, 'rtept').map(pt); if (c.length > 1) feats.push({ type: 'Feature', properties: { name: txt(r, 'name'), kind: 'route' }, geometry: { type: 'LineString', coordinates: c } }); }
    for (const t of els(doc, 'trk')) for (const s of els(t, 'trkseg')) { const c = els(s, 'trkpt').map(pt); if (c.length > 1) feats.push({ type: 'Feature', properties: { name: txt(t, 'name'), kind: 'track' }, geometry: { type: 'LineString', coordinates: c } }); }
    if (!feats.length) throw new Error('The GPX holds no waypoints, routes or tracks'); return { type: 'FeatureCollection', features: feats };
  }
  /** A CSV of points: a header row naming a latitude and a longitude column (lat/latitude/y, lon/long/lng/longitude/x). Quoted fields are read. */
  function csvToGeoJSON(text) {
    const rows = []; let row = [], cell = '', q = false; const s = String(text).replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) { const ch = s[i]; if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; } else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((c) => c !== '')) rows.push(row); row = []; } else cell += ch; }
    row.push(cell); if (row.some((c) => c !== '')) rows.push(row);
    if (rows.length < 2) throw new Error('The CSV has no rows under its header'); const head = rows[0].map((h) => h.trim()), find = (re) => head.findIndex((h) => re.test(h));
    const la = find(/^(lat|latitude|y)$/i), lo = find(/^(lon|long|lng|longitude|x)$/i); if (la < 0 || lo < 0) throw new Error('The CSV needs a latitude and a longitude column (named lat and lon, latitude and longitude, or y and x)');
    const feats = []; let bad = 0; for (const r of rows.slice(1)) { const lat = parseFloat(r[la]), lon = parseFloat(r[lo]); if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { bad++; continue; } feats.push({ type: 'Feature', properties: Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])), geometry: { type: 'Point', coordinates: [lon, lat] } }); }
    if (!feats.length) throw new Error('No row of the CSV has a usable latitude and longitude'); return { type: 'FeatureCollection', features: feats, skipped: bad };
  }
  /** GeoJSON read from text, refused unless it is a FeatureCollection, a Feature or a geometry in longitude/latitude. */
  function readGeoJSON(text) {
    let g; try { g = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('The file is not valid JSON'); }
    if (!g || !/^(FeatureCollection|Feature|Point|MultiPoint|LineString|MultiLineString|Polygon|MultiPolygon|GeometryCollection)$/.test(g.type)) throw new Error('The file is not GeoJSON');
    const crs = g.crs && g.crs.properties && String(g.crs.properties.name || ''); if (crs && !/CRS84|4326|4979|4617|4269/i.test(crs)) throw new Error(`The GeoJSON is in ${crs}: export it in WGS 84 longitude/latitude (EPSG:4326)`);
    const first = flatten(g).find((p) => p.t === 'point' ? okPt(p.c) : true), c = first && (first.t === 'point' ? first.c : first.t === 'line' ? first.c[0] : first.c[0] && first.c[0][0]);
    if (c && (Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90)) throw new Error('The coordinates are not longitude/latitude: export the file in WGS 84 (EPSG:4326)');
    return g.type === 'FeatureCollection' ? g : { type: 'FeatureCollection', features: [g.type === 'Feature' ? g : { type: 'Feature', properties: {}, geometry: g }] };
  }

  return { CATALOG, HRDEM_WMS, parseArcgisUrl, readDirectory, readService, arcgisQueryUrl, arcgisImageUrl, esriToGeoJSON, wmsUrl, readWmsCapabilities, xyzCover, xyzUrl, lon2t, lat2t, ogcItemsUrl, ogcCollectionsUrl,
    flatten, toLocal, fieldsOf, classify, colourOf, hit, ringArea, lineLength, partArea, inRing, kmlToGeoJSON, gpxToGeoJSON, csvToGeoJSON, readGeoJSON };
});
