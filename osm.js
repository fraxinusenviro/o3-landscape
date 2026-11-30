/* OZONE — OpenStreetMap buildings for the square.
 *
 * Read from OpenFreeMap's vector tiles (OpenMapTiles schema, built from OSM): no API key, no rate limit, cacheable. Each
 * building carries render_height and render_min_height — OSM's height or building:levels where mapped (levels × ~3.7 m),
 * otherwise a nominal height — so the footprints extrude to a believable massing. Tiles cut buildings at their edges; the
 * pieces are kept apart (the cut faces sit inside the building and are not seen).
 *
 * Pure apart from fetchBuildings (network): the Mapbox Vector Tile decoder, the footprint extraction, a polygon
 * triangulator and the extrusion mesh are all testable in Node. UMD: window.HRDEMOsm / require('./osm.js').
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMOsm = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TILEJSON = 'https://tiles.openfreemap.org/planet';
  const ZOOM = 14; // the deepest zoom OpenMapTiles carries buildings at (later zooms are overzoomed copies)

  /* ---------------------------------------------------------------- a minimal protobuf reader */
  function Reader(buf) { this.b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); this.p = 0; }
  Reader.prototype.varint = function () { let r = 0, s = 0, b; do { b = this.b[this.p++]; if (s < 28) r |= (b & 0x7f) << s; else r += (b & 0x7f) * Math.pow(2, s); s += 7; } while (b & 0x80); return r >>> 0 === r ? r : r; };
  Reader.prototype.skip = function (wt) { if (wt === 0) this.varint(); else if (wt === 1) this.p += 8; else if (wt === 2) { const n = this.varint(); this.p += n; } else if (wt === 5) this.p += 4; else throw new Error('protobuf: wire type ' + wt); };
  Reader.prototype.bytes = function () { const n = this.varint(), s = this.b.subarray(this.p, this.p + n); this.p += n; return s; };
  Reader.prototype.string = function () { return new TextDecoder().decode(this.bytes()); };
  Reader.prototype.packed = function () { const end = this.varint() + this.p, out = []; while (this.p < end) out.push(this.varint()); return out; };
  const zz = (n) => (n >>> 1) ^ -(n & 1);

  function readValue(r) {
    const end = r.varint() + r.p; let v = null;
    while (r.p < end) {
      const t = r.varint(), f = t >> 3, wt = t & 7;
      if (f === 1) v = r.string();
      else if (f === 2) { v = new DataView(r.b.buffer, r.b.byteOffset + r.p, 4).getFloat32(0, true); r.p += 4; }
      else if (f === 3) { v = new DataView(r.b.buffer, r.b.byteOffset + r.p, 8).getFloat64(0, true); r.p += 8; }
      else if (f === 4 || f === 5) v = r.varint();
      else if (f === 6) v = zz(r.varint());
      else if (f === 7) v = !!r.varint();
      else r.skip(wt);
    }
    return v;
  }
  /* decodeTile(bytes, only?) → { layerName: { extent, features: [{ id, type, props, geometry: [[ [x,y], … ], …] }] } }
   * Geometry is in tile units (0..extent, y down), one array per MoveTo. */
  function decodeTile(buf, only) {
    const r = new Reader(buf), layers = {};
    while (r.p < r.b.length) {
      const t = r.varint();
      if ((t >> 3) !== 3 || (t & 7) !== 2) { r.skip(t & 7); continue; }
      const end = r.varint() + r.p, keys = [], values = [], raw = []; let name = '', extent = 4096;
      while (r.p < end) {
        const u = r.varint(), f = u >> 3, wt = u & 7;
        if (f === 1) name = r.string();
        else if (f === 2) raw.push(r.bytes());
        else if (f === 3) keys.push(r.string());
        else if (f === 4) values.push(readValue(r));
        else if (f === 5) extent = r.varint();
        else r.skip(wt);
      }
      if (only && !only.includes(name)) continue;
      const features = raw.map((fb) => {
        const fr = new Reader(fb); let id = null, type = 0, tags = [], geom = [];
        while (fr.p < fr.b.length) { const u = fr.varint(), f = u >> 3, wt = u & 7; if (f === 1) id = fr.varint(); else if (f === 2) tags = fr.packed(); else if (f === 3) type = fr.varint(); else if (f === 4) geom = fr.packed(); else fr.skip(wt); }
        const props = {}; for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = values[tags[i + 1]];
        const rings = []; let x = 0, y = 0, cur = null;
        for (let i = 0; i < geom.length;) {
          const c = geom[i++], cmd = c & 7, cnt = c >> 3;
          if (cmd === 7) { if (cur && cur.length) cur.push(cur[0].slice()); continue; }
          for (let k = 0; k < cnt; k++) { x += zz(geom[i++]); y += zz(geom[i++]); if (cmd === 1) { cur = []; rings.push(cur); } cur.push([x, y]); }
        }
        return { id, type, props, geometry: rings };
      });
      layers[name] = { extent, features };
    }
    return layers;
  }

  /* ---------------------------------------------------------------- tiles and footprints */
  const lon2tile = (lon, z) => (lon + 180) / 360 * Math.pow(2, z);
  const lat2tile = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); };
  const tile2lon = (x, z) => x / Math.pow(2, z) * 360 - 180;
  const tile2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(Math.sinh(n)); };
  function tilesFor(bb, z = ZOOM) { const out = []; for (let x = Math.floor(lon2tile(bb.west, z)); x <= Math.floor(lon2tile(bb.east, z)); x++) for (let y = Math.floor(lat2tile(bb.north, z)); y <= Math.floor(lat2tile(bb.south, z)); y++) out.push({ x, y, z }); return out; }
  const signedArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; };

  /* The building layer of one decoded tile → buildings in local metres: { rings: [outer, ...holes], height, minHeight, colour }.
   * MVT exterior rings wind clockwise on screen (positive surveyor area with y down); each starts a new polygon. */
  function buildingsFromTile(layers, tile, toXZ) {
    const L = layers.building; if (!L) return [];
    const out = [], E = L.extent;
    for (const f of L.features) {
      if (f.type !== 3 || f.props.hide_3d) continue;
      let cur = null;
      for (const ring of f.geometry) {
        if (ring.length < 4) continue;
        const ll = ring.map(([px, py]) => toXZ(tile2lon(tile.x + px / E, tile.z), tile2lat(tile.y + py / E, tile.z)));
        if (signedArea(ring) > 0 || !cur) { cur = { rings: [ll], height: +f.props.render_height || null, minHeight: +f.props.render_min_height || 0, colour: f.props.colour || null, id: f.id, source: 'OpenStreetMap' }; out.push(cur); }
        else cur.rings.push(ll);
      }
    }
    return out;
  }
  async function fetchBuildings(bb, toXZ, opts = {}) {
    const f = opts.fetch || fetch;
    const tj = await (await f(opts.tilejson || TILEJSON)).json(), url = tj.tiles[0];
    const tiles = tilesFor(bb), out = [];
    await Promise.all(tiles.map(async (t) => {
      const r = await f(url.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y), { signal: opts.signal });
      if (r.status === 404 || r.status === 204) return; if (!r.ok) throw new Error('OpenStreetMap tiles: HTTP ' + r.status);
      out.push(...buildingsFromTile(decodeTile(new Uint8Array(await r.arrayBuffer()), ['building']), t, toXZ));
    }));
    return out;
  }
  // Keep only buildings that touch the square (a tile reaches well beyond it).
  function clipToSquare(bs, w, d) { return bs.filter((b) => b.rings[0].some(([x, z]) => Math.abs(x) <= w / 2 && Math.abs(z) <= d / 2)); }

  /* ---------------------------------------------------------------- triangulation (ear clipping, outer ring) */
  function triangulate(ring) {
    const pts = ring.slice(); if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    const n = pts.length; if (n < 3) return { pts, tris: [] };
    let A = 0; for (let i = 0, j = n - 1; i < n; j = i++) A += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    let idx = pts.map((_, i) => i); if (A < 0) idx.reverse(); // counter-clockwise in (x, z)
    const cross = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
    const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    const tris = [];
    while (idx.length > 3) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
        if (cross(a, b, c) <= 0) continue; // reflex or straight
        let ok = true; for (const q of idx) if (q !== a && q !== b && q !== c && inside(q, a, b, c)) { ok = false; break; }
        if (!ok) continue; tris.push(a, b, c); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) { for (let i = 1; i + 1 < idx.length; i++) tris.push(idx[0], idx[i], idx[i + 1]); idx = []; break; } // degenerate: fan the rest
    }
    if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
    return { pts, tris };
  }

  /* ---------------------------------------------------------------- the extrusion mesh */
  // Height for a footprint with none recorded: by floor area, one to three storeys.
  function nominalHeight(b) { const r = b.rings[0]; const A = Math.abs(signedArea(r)); return A < 60 ? 3.2 : A < 250 ? 6.5 : A < 1200 ? 9 : 12; }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  /* buildMesh(buildings, ground(x,z), opts) → { verts: Float32Array (pos3 norm3 colour3 + 1 part: 0 wall, 1 roof), indices, count }.
   * Each building stands on the LOWEST ground under its outline (sunk a little so a slope never shows a gap) and rises to the
   * ground's mean plus its height; extrude: false lays a flat footprint on the ground instead. */
  function buildMesh(buildings, ground, opts = {}) {
    const V = [], I = [], scale = opts.scale ?? 1, extrude = opts.extrude !== false;
    const push = (x, y, z, nx, ny, nz, c, part) => { V.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], part); return V.length / 10 - 1; };
    let count = 0;
    for (const b of buildings) {
      const outer = b.rings[0]; if (!outer || outer.length < 4) continue;
      const tri = triangulate(outer); if (!tri.tris || !tri.tris.length) continue;
      const pts = tri.pts; let gmin = Infinity, gsum = 0, A2 = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) A2 += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      const wsign = A2 > 0 ? 1 : -1; // the edge normal (dz, −dx) points out of a counter-clockwise ring
      for (const [x, z] of pts) { const g = ground(x, z); gmin = Math.min(gmin, g); gsum += g; }
      const gmean = gsum / pts.length, hgt = (b.height || nominalHeight(b)) * scale, base = (extrude ? gmin - 0.35 : 0) + (extrude ? (b.minHeight || 0) * scale : 0);
      const top = extrude ? gmean + hgt : 0, k = hash(String(b.id ?? pts[0][0] + ',' + pts[0][1]));
      const wall = b.colour && /^#[0-9a-f]{6}$/i.test(b.colour) ? [parseInt(b.colour.slice(1, 3), 16) / 255, parseInt(b.colour.slice(3, 5), 16) / 255, parseInt(b.colour.slice(5, 7), 16) / 255]
        : [[.80, .77, .71], [.72, .70, .66], [.84, .82, .78], [.66, .58, .50], [.78, .74, .64]][Math.floor(k * 5)];
      const roof = [[.30, .30, .32], [.36, .27, .24], [.42, .40, .38], [.26, .29, .30]][Math.floor((k * 7 % 1) * 4)];
      if (extrude) {
        // Walls: one quad per edge, outward normal.
        for (let i = 0; i < pts.length; i++) {
          const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length]; let nx = bz - az, nz = -(bx - ax); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
          nx *= wsign; nz *= wsign;
          const a = push(ax, base, az, nx, 0, nz, wall, 0), bb = push(bx, base, bz, nx, 0, nz, wall, 0), c = push(bx, top, bz, nx, 0, nz, wall, 0), d = push(ax, top, az, nx, 0, nz, wall, 0);
          I.push(a, bb, c, a, c, d);
        }
      }
      // Roof (or the flat footprint).
      const o = V.length / 10;
      for (const [x, z] of pts) push(x, extrude ? top : ground(x, z) + 0.08, z, 0, 1, 0, extrude ? roof : wall.map((v) => v * 0.8), 1);
      for (let i = 0; i < tri.tris.length; i += 3) I.push(o + tri.tris[i], o + tri.tris[i + 1], o + tri.tris[i + 2]);
      count++;
    }
    return { verts: new Float32Array(V), indices: new Uint32Array(I), count };
  }

  return { TILEJSON, ZOOM, decodeTile, tilesFor, buildingsFromTile, fetchBuildings, clipToSquare, triangulate, nominalHeight, buildMesh, signedArea, tile2lon, tile2lat, lon2tile, lat2tile };
});
