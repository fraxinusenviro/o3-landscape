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
  /* ---------------------------------------------------------------- building forms
   * A footprint is read for its shape — its area, the oriented rectangle that best holds it (the least-area rectangle over the
   * convex hull's edge directions) and how much of that rectangle it fills — and its height, and given a FORM:
   *   shed       a small outbuilding: one pitched plane (mono-pitch), or a small gable
   *   house      gable, hip (a pyramid on a square plan) or gambrel roof on the rectangle, 26–42° pitch, eaves overhanging
   *              ~0.45 m, a brick chimney on most; an L- or T-shaped plan gets a hipped roof raised from its own outline (an
   *              inset of the outline, so every wall carries a roof plane)
   *   barn       a large low rectangle: a gambrel (mostly barn red) or a low gable in metal, with a ridge ventilator
   *   block      anything else (apartments, shops, schools, plants): a flat roof behind a parapet, with rooftop plant
   * Walls stand on a concrete foundation that shows where the ground falls away; the wall material (clapboard, cedar shakes,
   * brick, stucco or concrete, metal siding) and the roof (asphalt shingles or standing-seam metal) are chosen from the
   * building's id, so the same building always looks the same. OSM's `colour`, where mapped, paints the walls. */
  const HOUSE_WALLS = [[.93, .92, .88], [.90, .87, .76], [.94, .88, .62], [.78, .80, .80], [.66, .72, .62], [.60, .68, .76], [.62, .24, .20], [.30, .40, .33], [.55, .45, .36], [.84, .84, .82], [.47, .53, .60], [.92, .80, .66]];
  const BLOCK_WALLS = [[.62, .33, .25], [.55, .38, .30], [.80, .76, .66], [.70, .70, .68], [.86, .84, .78], [.52, .52, .52], [.74, .66, .54]];
  const SHINGLES = [[.20, .20, .22], [.28, .27, .27], [.33, .25, .20], [.38, .36, .34], [.24, .28, .26], [.17, .17, .18]];
  const METAL = [[.55, .16, .14], [.20, .34, .25], [.56, .58, .60], [.22, .30, .44], [.26, .26, .28]];
  const FLAT = [[.42, .42, .42], [.55, .55, .53], [.80, .81, .80], [.32, .32, .33]];
  // Parts (the shader's materials): 0 wall · 1 flat roof · 2 shingled roof · 3 metal roof · 4 foundation · 5 plain (chimney, plant).
  // 6 stone trim · 7 glass · 8 concrete · 9 planted (4.7, buildforms.js: their info's third number is which of its kind).
  // Wall material codes: 0 clapboard · 1 cedar shakes · 2 brick · 3 stucco or concrete · 4 metal siding.
  function hull(pts) {
    const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  /** The least-area rectangle holding the points: centre c, unit axis u (along the length L), v across it (width W), area A. */
  function orientedRect(pts) {
    const H = hull(pts); let best = null;
    for (let i = 0; i < H.length; i++) {
      const a = H[i], b = H[(i + 1) % H.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]];
      let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity; for (const p of H) { const s = p[0] * u[0] + p[1] * u[1], t = p[0] * v[0] + p[1] * v[1]; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
      const A = (s1 - s0) * (t1 - t0); if (!best || A < best.A) best = { A, u, v, s0, s1, t0, t1 };
    }
    if (!best) return null; let { u, v, s0, s1, t0, t1 } = best;
    if (t1 - t0 > s1 - s0) { const nu = v, nv = [-u[0], -u[1]], ns0 = t0, ns1 = t1, nt0 = -s1, nt1 = -s0; u = nu; v = nv; s0 = ns0; s1 = ns1; t0 = nt0; t1 = nt1; } // u along the long side
    const sc = (s0 + s1) / 2, tc = (t0 + t1) / 2; return { c: [u[0] * sc + v[0] * tc, u[1] * sc + v[1] * tc], u, v, L: s1 - s0, W: t1 - t0, A: (s1 - s0) * (t1 - t0) };
  }
  /** The outline moved inward by d (mitred; negative d moves it out); null if it folds over itself. pts: signedArea > 0. */
  function inset(pts, d) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n], e1 = [c[0] - p[0], c[1] - p[1]], e2 = [q[0] - c[0], q[1] - c[1]], l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
      const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2], k = 1 + n1[0] * n2[0] + n1[1] * n2[1]; if (k < 0.15) return null; // a spike
      out.push([c[0] + (n1[0] + n2[0]) / k * d, c[1] + (n1[1] + n2[1]) / k * d]);
    }
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], c = out[i], e = out[(i + 1) % n]; if ((b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) <= 0) return null; }
    return Math.abs(signedArea(out)) > 0.12 * Math.abs(signedArea(pts)) ? out : null;
  }
  /* buildMesh(buildings, ground(x,z), opts) → { verts: Float32Array (pos3 norm3 colour3 part1 info3 — the ground-floor level,
   * a seed, the wall material), indices, count, forms, roofs (4.7: the newer roof lines and skins, by name), stride }. Each building stands on the LOWEST ground under its outline
   * (sunk a little so a slope never shows a gap); extrude: false lays a flat footprint on the ground instead; opts.simple keeps
   * the old flat-topped boxes. */
  const STRIDE = 13;
  function buildMesh(buildings, ground, opts = {}) {
    const V = [], I = [], scale = opts.scale ?? 1, extrude = opts.extrude !== false, forms = {};
    let info = [0, 0, 0], roofKind = 0; // a pitched roof's covering: 0 asphalt shingles, 1 clay tiles, 2 slates (buildings.js)
    /* (4.9) WALLS LAID OUT. opts.walls: three more numbers a vertex, kept apart from the rest (the mesh's `walls`), which tell the
     * facade shader where a house's wall begins and ends, so its windows stand in bays of the wall's own: clear of its corners,
     * the same on every floor, under its eaves, and one in a gable only where the gable has room (buildings.js bkWall):
     * [where its middle is along it, minus half its length, 50 × its top above the floor + the gable's rise / 64 (+ .5: a door)]. */
    const WL = opts.walls ? [] : null, NOWALL = [0, 0, 0]; let wallD = NOWALL;
    const wallOf = (a, b, ws, top, rise, bd) => { if (!WL) return NOWALL; let nx = b[1] - a[1], nz = -(b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx = nx / L * ws; nz = nz / L * ws;
      const shut = bd.party && bd.party.some((q) => q[0] * nx + q[1] * nz > .9), door = !shut && bd.front && !bd.entry && bd.front[0] * nx + bd.front[1] * nz > .9;
      return [((a[0] + b[0]) * -nz + (a[1] + b[1]) * nx) / 2, -L / 2, Math.floor(Math.max(0, shut ? 0 : top) * 50) + Math.min(.45, Math.max(0, rise) / 64) + (door ? .5 : 0) + .002]; };
    const push = (x, y, z, nx, ny, nz, c, part) => { if (WL) WL.push(wallD[0], wallD[1], wallD[2]); V.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], part, info[0], info[1], part === 2 ? roofKind + 64 * Math.floor(info[2] / 64) : info[2]); return V.length / STRIDE - 1; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    // A flat polygon (3 or 4 corners in order round it) with its face normal, turned up (roofs) or out along `out` (walls).
    // (4.9) Wound the way its normal points, so a host that turns a back face's normal round (Studio, the Building Lab) lights it from outside.
    // (4.10) DETAIL BANDS (roofkit.js). opts.near: only what is drawn from near by, for these buildings (the rest of them is in the city's own mesh).
    let fine = false; const mute = opts.near ? () => !fine : () => false, rdAll = opts.simple ? 0 : opts.near ? 2 : opts.roofDetail | 0, near = (fn) => { if (rdAll < 2) return; const o = fine; fine = true; try { fn(); } finally { fine = o; } };
    const face = (P, c, part, out) => { if (mute()) return; let n = nrm(crs(sub(P[1], P[0]), sub(P[2], P[0]))), back = false; if (out ? n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 : n[1] < 0) { n = n.map((v) => -v); back = true; }
      const ix = P.map((p) => push(p[0], p[1], p[2], n[0], n[1], n[2], c, part)); if (back) { I.push(ix[0], ix[2], ix[1]); if (ix.length > 3) I.push(ix[0], ix[3], ix[2]); } else { I.push(ix[0], ix[1], ix[2]); if (ix.length > 3) I.push(ix[0], ix[2], ix[3]); } };
    // A wall from a to b (plan points), bottom and top at each end; its normal is the edge's right side × wsign.
    const wallQuad = (a, b, y0a, y1a, y0b, y1b, c, part, wsign) => { if (mute()) return; let nx = b[1] - a[1], nz = -(b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx = nx / L * wsign; nz = nz / L * wsign;
      const i0 = push(a[0], y0a, a[1], nx, 0, nz, c, part), i1 = push(b[0], y0b, b[1], nx, 0, nz, c, part), i2 = push(b[0], y1b, b[1], nx, 0, nz, c, part), i3 = push(a[0], y1a, a[1], nx, 0, nz, c, part); if (wsign > 0) I.push(i0, i2, i1, i0, i3, i2); else I.push(i0, i1, i2, i0, i2, i3); };
    const box = (cx, cz, u, hw, hd, y0, y1, c, part) => { const v = [-u[1], u[0]], P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([s, t]) => [cx + u[0] * s + v[0] * t, cz + u[1] * s + v[1] * t]), ws = signedArea(P) > 0 ? 1 : -1;
      for (let i = 0; i < 4; i++) wallQuad(P[i], P[(i + 1) % 4], y0, y1, y0, y1, c, part, ws); face(P.map((p) => [p[0], y1, p[1]]), c, part); };
    const flatTop = (poly, y, c, part) => { if (mute()) return; const t = triangulate(poly), o = V.length / STRIDE; for (const [x, z] of t.pts) push(x, y, z, 0, 1, 0, c, part); for (let i = 0; i < t.tris.length; i += 3) I.push(o + t.tris[i], o + t.tris[i + 1], o + t.tris[i + 2]); };
    /* A city building's trim as real geometry (1.92): a crowning cornice, a string course over the ground floor, a plinth,
     * piers or quoins at the outer corners. Each a band standing proud of the wall by its projection: its face, its top
     * and its underside. Part 6, read by the facade shaders as stone trim. */
    const TRIM = { 1: [.35, .55, .12, .1, .42], 2: [.5, .7, .14, .1, 0], 3: [0, 0, 0, .06, .5], 4: [0, 0, 0, 0, 0], 5: [.55, .45, 0, .12, 0], 6: [.16, .3, .08, 0, 0], 7: [.25, .45, .1, .14, .6] };
    function band(pts, proj, y0, y1, c, under = true) {
      const out = inset(pts, -proj); if (!out) return;
      for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length;
        wallQuad(out[i], out[j], y0, y1, y0, y1, c, 6, 1);
        face([[pts[i][0], y1, pts[i][1]], [pts[j][0], y1, pts[j][1]], [out[j][0], y1, out[j][1]], [out[i][0], y1, out[i][1]]], c, 6, [0, 1, 0]);
        if (under) face([[pts[i][0], y0, pts[i][1]], [pts[j][0], y0, pts[j][1]], [out[j][0], y0, out[j][1]], [out[i][0], y0, out[i][1]]], c, 6, [0, -1, 0]); }
    }
    function trims(fam, pts, wall, floor, base, top, minH) {
      let [cp, ch, sp, pp, pier] = TRIM[fam] || TRIM[4], courses = 1, strg = 0; const lum = wall[0] * .3 + wall[1] * .55 + wall[2] * .15, own = curTrim;
      // A building may ask for its own (4.8, buildgen.js): b.trim { cornice: [projection, height, courses], string, plinth, corner }.
      if (own) { if (own.cornice) { cp = +own.cornice[0] || 0; ch = +own.cornice[1] || .3; courses = Math.max(1, Math.min(4, own.cornice[2] | 0 || 1)); } if (own.string != null) strg = +own.string || 0; if (own.plinth != null) pp = +own.plinth || 0; if (own.corner === 'none') pier = 0; else if (own.corner === 'pier' || own.corner === 'quoins') pier = pier || .42; }
      const stone = fam === 7 ? wall.map((v) => v * .78) : fam === 3 ? wall.map((v) => Math.min(1, v * 1.1)) : lum > .72 ? [.80, .78, .72] : [.88, .86, .80];
      if (cp && top - floor > 4) for (let i = 0; i < courses; i++) band(pts, cp * (i + 1) / courses, top - ch + ch * i / courses, top - ch + ch * (i + 1) / courses, stone, i === 0); // in courses, each standing out past the one below
      if (strg > 0) for (let y = floor + 3.5; y < top - (cp ? ch : 0) - 1.2; y += 3.5) band(pts, strg, y - .1, y + .14, stone);
      // The string course over the ground floor is drawn by the shaders (as are those over the other floors): geometry
      // for it would nearly double a city's walls.
      if (pp && !minH && (top - floor > 9 || own && own.plinth != null)) band(pts, pp, base, floor + 0.42, fam === 7 ? found7 : [.58, .57, .54], false); // on the larger blocks; the shaders darken the rest's base
      if (pier) for (let i = 0; i < pts.length; i++) { // the convex corners only
        const p = pts[(i + pts.length - 1) % pts.length], c = pts[i], q = pts[(i + 1) % pts.length];
        const turn = (c[0] - p[0]) * (q[1] - c[1]) - (c[1] - p[1]) * (q[0] - c[0]); if (turn <= 0) continue;
        const e = [q[0] - c[0], q[1] - c[1]], l = Math.hypot(e[0], e[1]) || 1; if (turn < .5 * l * Math.hypot(c[0] - p[0], c[1] - p[1])) continue; // not where the wall only bends, as round a rounded corner
        const u = [e[0] / l, e[1] / l], v = [-u[1], u[0]], y0 = minH ? floor : floor + 0.42, y1 = top - (cp ? ch : 0);
        const P = [[-pier, -pier], [pier, -pier], [pier, pier], [-pier, pier]].map(([s, t]) => [c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t]), ws = signedArea(P) > 0 ? 1 : -1;
        // Only the two faces outside the walls (the other two are inside the building), and no top: it is under the cornice.
        const d1 = [c[0] - p[0], c[1] - p[1]], l1 = Math.hypot(d1[0], d1[1]) || 1, n1 = [d1[1] / l1, -d1[0] / l1], n2 = [u[1], -u[0]];
        for (let k = 0; k < 4; k++) { const a = P[k], bq = P[(k + 1) % 4], nx = (bq[1] - a[1]) * ws, nz = -(bq[0] - a[0]) * ws, nl = Math.hypot(nx, nz) || 1;
          if ((nx * n1[0] + nz * n1[1]) / nl > .3 || (nx * n2[0] + nz * n2[1]) / nl > .3) wallQuad(a, bq, y0, y1, y0, y1, stone, 6, ws); } }
    }
    const found7 = [.42, .26, .21]; let curTrim = null;
    /** (4.10) The top of a block: its parapet's back and coping, the water's way off it at the wall that looks away from the street, and what carries its cornice. */
    function blockTop(K, pts, y0, y1, b, fam, r) {
      const C = fam === 7 ? [.5, .34, .28] : fam === 4 || fam === 6 ? [.46, .48, .5] : [.72, .7, .65]; K.parapet(pts, y0, y1, C);
      let best = 0, far = -2; const f = b.front || [0, -1]; pts.forEach((a, i) => { const z = pts[(i + 1) % pts.length], l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, d = -((z[1] - a[1]) * f[0] - (z[0] - a[0]) * f[1]) / l + Math.min(1, l / 30); if (l > 5 && d > far) { far = d; best = i; } }); if (far > -2) K.scuppers(pts, y0, best);
      const [cp, ch] = curTrim && curTrim.cornice ? curTrim.cornice : TRIM[fam] || [0, 0]; if (cp > .2 && y1 > 6 && (!curTrim || (curTrim.cornice && (curTrim.cornice[2] | 0) < 2) || cp > .3)) { const stone = fam === 7 ? [.5, .3, .25] : [.84, .82, .76], cn = curTrim && curTrim.cornice ? Math.max(1, curTrim.cornice[2] | 0) : 1; K.modillions(pts, cp / cn, y1 - ch, stone, fam !== 2 && fam !== 3 && r(272) < .5); }
    }
    /* A RUIN (2.4): what is left of the walls, ragged along the top and lowest where a corner has gone, a wall's thickness to
     * them; what was the roof and the floors lies in a heap inside. The windows are holes (buildings.js: 128 in the material). */
    function ruin(pts, floor, base, top, wall, r) {
      const n = pts.length, low = Math.floor(r(30) * n), inn = inset(pts, .32) || pts, H = top - floor, P = pts.map((p, i) => ({ s: 0, i })); let per = 0; for (let i = 0; i < n; i++) { P[i].s = per; per += Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]); }
      const at = (s) => { const d = Math.abs(((s - P[low].s) % per + per * 1.5) % per - per / 2) / (per / 2), q = Math.floor(s / 1.3), j = Math.sin(q * 12.99 + r(31) * 50) * 43758.5; return floor + Math.max(.35, H * Math.min(1, .12 + 1.15 * (1 - Math.abs(1 - d)) + .3 * (j - Math.floor(j)) - .1)); };
      const crest = [.36, .28, .24];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, L = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), m = Math.max(1, Math.round(L / .85)), q = (A, u) => [A[i][0] + (A[j][0] - A[i][0]) * u, A[i][1] + (A[j][1] - A[i][1]) * u];
        for (let k = 0; k < m; k++) {
          const u = k / m, w = (k + 1) / m, y0 = at(P[i].s + L * u), y1 = k + 1 === m && j === 0 ? at(0) : at(P[i].s + L * w), a = q(pts, u), b = q(pts, w), c = q(inn, u), d = q(inn, w);
          wallQuad(a, b, base, y0, base, y1, wall, 0, 1); wallQuad(c, d, base, y0, base, y1, wall.map((v) => v * .7), 0, 1); face([[a[0], y0, a[1]], [b[0], y1, b[1]], [d[0], y1, d[1]], [c[0], y0, c[1]]], crest, 4, [0, 1, 0]);
        }
      }
      // The heap: a crown of rubble highest at the fallen side's back, and the timbers that came down with it.
      const cx = pts.reduce((s, p) => s + p[0], 0) / n, cz = pts.reduce((s, p) => s + p[1], 0) / n, ring = [];
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const j = (i + 1) % n, u = k / 4; ring.push([inn[i][0] + (inn[j][0] - inn[i][0]) * u, inn[i][1] + (inn[j][1] - inn[i][1]) * u]); }
      const step = (f, y, s) => ring.map((p, i) => [cx + (p[0] - cx) * f, y + s * r(50 + i), cz + (p[1] - cz) * f]), rows = [step(1, floor + .1, .5), step(.72, floor + .45, .9), step(.38, floor + .8, 1), step(.08, floor + 1.1, .4)], dust = [[.4, .33, .29], [.46, .41, .36], [.38, .29, .25]];
      for (let q = 1; q < rows.length; q++) for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; face([rows[q - 1][i], rows[q - 1][j], rows[q][i]], dust[(i + q) % 3], 4); face([rows[q - 1][j], rows[q][j], rows[q][i]], dust[(i * 2 + q) % 3], 4); }
      for (let q = 0; q < 7; q++) { const a = r(70 + q) * 6.283, l = 1.4 + r(80 + q) * 2.2, x = cx + (r(90 + q) - .5) * 4, z = cz + (r(100 + q) - .5) * 4, y = floor + .5 + r(110 + q), rise = (r(120 + q) - .2) * 2.2, dx = Math.cos(a) * l, dz = Math.sin(a) * l, w = .09, nx = -Math.sin(a) * w, nz = Math.cos(a) * w, c = [.13, .1, .085]; for (const [e, f] of [[-w, w], [w, w], [w, -w], [-w, -w]].map((p, i, A) => [p, A[(i + 1) % 4]])) face([[x + nx * e[0] / w, y + e[1], z + nz * e[0] / w], [x + dx + nx * e[0] / w, y + rise + e[1], z + dz + nz * e[0] / w], [x + dx + nx * f[0] / w, y + rise + f[1], z + dz + nz * f[0] / w], [x + nx * f[0] / w, y + f[1], z + nz * f[0] / w]], c, 5, [nx * (e[0] + f[0]), e[1] + f[1], nz * (e[0] + f[0])]); }
    }
    /* GLASS, CONCRETE, MORE ROOF LINES AND PLANTED ROOFS (4.7, buildforms.js): what a building is to be of those is a hash of its
     * own id, and its mesh is built there with the tools above. Without that file, or with opts.simple, all is as it was. */
    const BF = opts.simple || !extrude ? null : typeof module === 'object' && module.exports ? require('./buildforms.js') : (typeof self !== 'undefined' ? self : {}).OzoneBuildForms || null, lots = BF && BF.survey(opts.all || buildings), roofs = {};
    const RK = opts.simple || !extrude ? null : typeof module === 'object' && module.exports ? require('./roofkit.js') : (typeof self !== 'undefined' ? self : {}).OzoneRoofKit || null;
    const T = { near, blockTop, get rd() { return rdAll; }, RK, push: (...a) => (mute() ? -1 : push(...a)), face, wallQuad, box, flatTop, trims, inset, signedArea, triangulate, idx: (...ix) => { if (!mute()) I.push(...ix); }, info: (z) => { const o = info[2]; if (z !== undefined) info = [info[0], info[1], z]; return o; }, kind: (n) => { const o = roofKind; roofKind = n; return o; }, note: (n) => { roofs[n] = (roofs[n] || 0) + 1; },
      raw: (x, y, z, nx, ny, nz, c, part, u, v, w) => { if (WL) WL.push(0, 0, 0); V.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], part, u, v, w); return V.length / STRIDE - 1; } }; // a vertex as it is given (ruralkit.js)
    // A country building (4.14): ruralgen.js says what it is, ruralkit.js builds it.
    const country = buildings.reduce((n, b) => n + (b.rural ? 1 : 0), 0); T.rrd = Math.min(rdAll, country > 200 ? 0 : country > 70 ? 1 : 2); // a few thousand triangles each: many of them in one mesh are made plainer
    const RU = opts.simple || !extrude || !country ? null : typeof module === 'object' && module.exports ? require('./ruralkit.js') : (typeof self !== 'undefined' ? self : {}).OzoneRuralKit || null;
    let count = 0;
    for (const b of buildings) {
      const outer = b.rings[0]; if (!outer || outer.length < 4) continue;
      const tri = triangulate(outer); if (!tri.tris || !tri.tris.length) continue;
      const pts = signedArea(tri.pts) > 0 ? tri.pts : tri.pts.slice().reverse(), area = Math.abs(signedArea(pts)); // pts: signedArea > 0, so the edge's right side is outward
      let gmin = Infinity, gmax = -Infinity, gsum = 0; for (const [x, z] of pts) { const g = ground(x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); gsum += g; }
      const gmean = gsum / pts.length, k = hash(String(b.like ?? b.id ?? pts[0][0] + ',' + pts[0][1])), r = (n) => { const x = Math.sin((k * 1000 + 1) * (n + 1) * 12.9898) * 43758.5453; return x - Math.floor(x); }; // stable draws per building
      const hgt = (b.height || nominalHeight(b)) * scale, minH = (b.minHeight || 0) * scale, ob = orientedRect(pts), rect = ob ? area / Math.max(1e-6, ob.A) : 0;
      const colour = b.colour && /^#[0-9a-f]{6}$/i.test(b.colour) ? [parseInt(b.colour.slice(1, 3), 16) / 255, parseInt(b.colour.slice(3, 5), 16) / 255, parseInt(b.colour.slice(5, 7), 16) / 255] : null;
      if (!extrude) { // the flat footprint on the ground
        info = [gmin, k, 0]; const o = V.length / STRIDE, c = (colour || HOUSE_WALLS[Math.floor(k * HOUSE_WALLS.length)]).map((v) => v * 0.8);
        for (const [x, z] of tri.pts) push(x, ground(x, z) + 0.08, z, 0, 1, 0, c, 1); for (let i = 0; i < tri.tris.length; i += 3) I.push(o + tri.tris[i], o + tri.tris[i + 1], o + tri.tris[i + 2]); count++; continue;
      }
      if (b.rural && RU) { if (!opts.near) RU.mesh(T, b, { ground, gmin, gmax, gmean, scale, k }); forms.rural = (forms.rural || 0) + 1; count++; continue; }
      // ---- the form
      let form = 'block';
      if (!opts.simple && !minH && ob) {
        if (area < 45 && hgt <= 6 && rect > 0.85) form = r(1) < 0.45 ? 'shed' : 'gable';
        else if (area < 420 && hgt <= 12) form = rect > 0.88 ? (ob.L / ob.W < 1.25 && r(2) < 0.6 ? 'hip' : ['gable', 'gable', 'hip', 'gable', 'gambrel', 'hip', 'gable', 'hip'][Math.floor(r(2) * 8)]) : 'complex';
        // Barns in the country (and sheds at a city's port); a large low building in a city's streets is a flat-roofed block.
        else if (area < 1600 && hgt <= 10 && rect > 0.9 && ob.W < 26 && (b.source !== 'City' || b.district === 'port')) form = r(3) < 0.4 ? 'gambrel' : 'lowgable';
      }
      if (b.district === 'market') form = 'block';
      if (form === 'gambrel' && area < 70) form = 'gable';
      // A building may say what it is built as (4.8, buildgen.js): b.build, one of the forms above.
      if (b.build && !opts.simple && (b.build === 'block' || ob && !minH && ['shed', 'gable', 'hip', 'gambrel', 'lowgable', 'complex'].includes(b.build))) form = b.build;
      curTrim = b.trim || null;
      const fx = BF ? BF.pick(b, { form, area, hgt, minH, ob, rect, pts }, lots) : null;
      const house = form !== 'block', barn = form === 'lowgable' || (form === 'gambrel' && area >= 420);
      const mat = b.district === 'market' ? 5 : house ? (barn ? (form === 'gambrel' ? 0 : 4) : r(4) < 0.22 ? 1 : 0) : [2, 2, 3, 3, 4][Math.floor(r(4) * 5)];
      const wall = colour || (barn ? (form === 'gambrel' ? (r(5) < 0.7 ? [.58, .17, .14] : [.90, .89, .85]) : METAL[Math.floor(r(5) * METAL.length)]) : house ? (mat === 1 ? [.56, .47, .38] : HOUSE_WALLS[Math.floor(r(5) * HOUSE_WALLS.length)]) : BLOCK_WALLS[Math.floor(r(5) * BLOCK_WALLS.length)]);
      // Clay tiles in a Mediterranean city, slates on much of a classical one; asphalt shingles and metal elsewhere.
      roofKind = house && !barn && b.facade === 5 ? 1 : house && !barn && b.facade === 1 && r(6) < 0.6 ? 2 : 0;
      const metalRoof = barn || (house && !roofKind && r(6) < 0.22), roofC = roofKind ? (roofKind === 1 ? [[.72, .40, .26], [.66, .36, .24], [.74, .47, .32]] : [[.42, .44, .47], [.36, .38, .42]])[Math.floor(r(7) * (roofKind === 1 ? 3 : 2))] : house ? (metalRoof ? METAL[Math.floor(r(7) * METAL.length)] : SHINGLES[Math.floor(r(7) * SHINGLES.length)]) : FLAT[Math.floor(r(7) * FLAT.length)], roofPart = house ? (metalRoof ? 3 : 2) : 1;
      // floor: the ground floor (windows are laid from it); sill: the top of the visible foundation, a band above the lowest
      // ground, so on a slope the downhill side shows a walk-out wall of siding rather than a tall plinth.
      const floor = minH ? gmin - 0.35 + minH : Math.max(gmin, Math.min(gmax, gmean + 0.6)) + (house ? 0.45 : 0.15), base = minH ? floor : gmin - 0.35, sill = minH ? floor : Math.min(floor, gmin + 0.45);
      // City Creator 2.0's facade family (city.js facadeOf) rides in the material: material + 8 × family.
      const fam = !house && b.facade > 0 ? b.facade | 0 : 0, wmat = fam && mat !== 5 ? (fam === 7 || fam === 2 && r(14) < 0.7 ? 2 : fam === 1 && r(14) < 0.35 ? 2 : 3) : mat;
      const gone = b.derelict ? 64 * b.derelict : 0; // an empty building (citywear.js): 64 with its material, 128 a ruin
      info = [floor, k, wmat + 8 * fam + gone];
      if (b.derelict === 2) { ruin(pts, floor, base, gmean + hgt, wall, r); forms.ruin = (forms.ruin || 0) + 1; count++; continue; }
      const found = [.62, .61, .58];
      const G = BF ? { b, ground, pts, tri, area, hgt, minH, ob, rect, floor, base, sill, gmean, wall, roofC, roofPart, found, r, k, fam, wmat, gone } : null;
      const rd = RK ? rdAll : 0;
      const pitched = form === 'shed' || form === 'gable' || form === 'hip' || form === 'gambrel' || form === 'lowgable';
      if (pitched && fx && fx.roof && BF.house(T, fx, G)) ; // a roof line of buildforms.js
      else if (pitched) {
        // ---- the pitched forms, on the oriented rectangle
        const { c, u, v } = ob, L = ob.L, W = ob.W, P = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t];
        const pitch = (form === 'lowgable' ? 14 + r(8) * 8 : form === 'shed' ? 12 + r(8) * 10 : 26 + r(8) * 16) * Math.PI / 180, tn = Math.tan(pitch), ov = form === 'lowgable' ? 0.35 : 0.45;
        /* (4.9) ROOF ANATOMY (opts.roofDetail; 0: none, the roof a sheet as before). 1: the eaves and rakes have depth: a fascia
         * along each eave, its soffit (boxed and level, or open to the decking), bargeboards up each gable, and cornice returns
         * where they meet. Drawn as part 4 (the foundation's plain finish), in the trim's own colour. 2: besides, the soffit under the rakes, a frieze board, ridge and hip caps, gutters and downspouts,
         * rafter tails under an open eave, a chimney's crown and pots. A building's own measures: b.roofTrim
         * { eave, rake, fascia (m), style: 'boxed' | 'open', gutters: true | false }. */
        const RT = b.roofTrim || {}, ovE = rd ? RT.eave ?? (form === 'lowgable' ? .35 : .3 + .35 * r(230)) : ov, ovR = rd ? RT.rake ?? .15 + .25 * r(231) : ov, open = RT.style ? RT.style === 'open' : roofKind === 1 || barn;
        const A_ = rd ? RK.kit(T, { b, r, rd, P, u, v, L, W, roofC, roofPart, wall, base, floor, open, barn }) : null, V3 = (a, k = 1) => [a[0] * k, 0, a[1] * k]; // (4.10) the edges of the roof are given to roofkit.js, which knows what belongs to an eave, a rake, a ridge
        const gr = W * 0.3, gyb = (W / 2 - gr) * Math.tan(62 * Math.PI / 180), gyr = gyb + gr * Math.tan(22 * Math.PI / 180); // gambrel: break and ridge above the eave
        const rise = form === 'shed' ? W * tn : form === 'gambrel' ? gyr : W / 2 * tn, wallH = Math.max(form === 'shed' ? 2.3 : 2.6, Math.min(hgt - rise * 0.55, hgt * 0.8)), e = floor + wallH, ridge = e + rise;
        const cr = [P(-L / 2, -W / 2, 0), P(L / 2, -W / 2, 0), P(L / 2, W / 2, 0), P(-L / 2, W / 2, 0)].map((p) => [p[0], p[2]]), ws = signedArea(cr) > 0 ? 1 : -1;
        const wd = [];
        for (let i = 0; i < 4; i++) { const a = cr[i], bb = cr[(i + 1) % 4]; wallQuad(a, bb, base, sill, base, sill, found, 4, ws);
          let ya = e, yb = e; if (form === 'shed') { ya = e + (i === 2 || i === 3 ? rise : 0); yb = e + (i === 1 || i === 2 ? rise : 0); } // the high side is +v
          const end = i === 1 || i === 3; wd[i] = wallOf(a, bb, ws, (form === 'shed' && i === 2 ? e + rise : e) - floor, end && (form === 'gable' || form === 'lowgable') ? rise : end && form === 'gambrel' ? rise * .8 : 0, b);
          wallD = wd[i]; wallQuad(a, bb, sill, ya, sill, yb, wall, 0, ws); wallD = NOWALL; }
        const eav = e - ovE * tn;
        if (form === 'shed') { const lo = e - ovE * tn, hi = ridge + ovE * tn, A = P(-L / 2 - ovR, -W / 2 - ovE, lo), B = P(L / 2 + ovR, -W / 2 - ovE, lo), C = P(L / 2 + ovR, W / 2 + ovE, hi), D = P(-L / 2 - ovR, W / 2 + ovE, hi), w = [P(-L / 2, -W / 2, 0), P(L / 2, -W / 2, 0), P(L / 2, W / 2, 0), P(-L / 2, W / 2, 0)];
          face([A, B, C, D], roofC, roofPart);
          if (rd) { A_.eave(A, B, V3(v, -1), w[0], w[1], tn); A_.eave(D, C, V3(v), w[3], w[2], -tn, { gutter: false }); A_.rake(B, C, V3(u), w[1], w[2], { purlins: [.06, .5, .94] }); A_.rake(A, D, V3(u, -1), w[0], w[3], { purlins: [.06, .5, .94] }); if (!barn) A_.corners(cr, sill, e); } }
        else if (form === 'gable' || form === 'lowgable') {
          for (const sd of [-1, 1]) { const A = P(-L / 2 - ovR, sd * (W / 2 + ovE), eav), B = P(L / 2 + ovR, sd * (W / 2 + ovE), eav), vo = V3(v, sd);
            face([A, B, P(L / 2 + ovR, 0, ridge), P(-L / 2 - ovR, 0, ridge)], roofC, roofPart);
            wallD = wd[sd > 0 ? 1 : 3]; face([P(sd * L / 2, -W / 2, e), P(sd * L / 2, W / 2, e), P(sd * L / 2, 0, ridge)], wall, 0, [u[0] * sd, 0, u[1] * sd]); wallD = NOWALL; // the gable end
            if (!rd) continue;
            A_.eave(A, B, vo, P(-L / 2, sd * W / 2, 0), P(L / 2, sd * W / 2, 0), tn, { k: sd });
            for (const se of [-1, 1]) { const s1 = se * (L / 2 + ovR), s0 = se * L / 2, uo = V3(u, se), E = P(s1, sd * (W / 2 + ovE), eav); A_.rake(E, P(s1, 0, ridge), uo, P(s0, sd * (W / 2 + ovE), 0), P(s0, 0, 0)); A_.corner(E, vo, uo, P(s0, sd * W / 2, 0), W); } }
          if (rd) { A_.cap(P(-L / 2 - ovR, 0, ridge), P(L / 2 + ovR, 0, ridge), .16, .16 * tn); if (!barn) A_.corners(cr, sill, e); }
          if (rd > 1) for (const se of [-1, 1]) { const q = (t, y) => P(se * (L / 2 + ovR - .04), t, y), uo = V3(u, se); if (open && !barn && rise > 1.5 && r(248) < .6 && ovR > .2) A_.truss(q(-W / 2 - ovE, eav), q(W / 2 + ovE, eav), q(0, ridge), uo); else if (barn && rise > 1.1 || rise > .9 && rise < 1.75) A_.louvre(P(se * L / 2, 0, e + rise * .5), V3(v), uo, barn ? .7 : .4, Math.min(.9, rise * .32)); if (!open && !barn && (b.facade === 3 || b.facade === 2) && r(249) < .5) A_.finial(P(se * (L / 2 + ovR - .05), 0, ridge)); }
        } else if (form === 'hip') {
          const hr = Math.max(0, (L - W) / 2), o = ovE, E = [P(-L / 2 - o, -W / 2 - o, eav), P(L / 2 + o, -W / 2 - o, eav), P(L / 2 + o, W / 2 + o, eav), P(-L / 2 - o, W / 2 + o, eav)], Wc = [P(-L / 2, -W / 2, 0), P(L / 2, -W / 2, 0), P(L / 2, W / 2, 0), P(-L / 2, W / 2, 0)]; // the ridge's half-length; a square plan is a pyramid
          for (const sd of [-1, 1]) {
            face([P(-L / 2 - o, sd * (W / 2 + o), eav), P(L / 2 + o, sd * (W / 2 + o), eav), P(hr, 0, ridge), P(-hr, 0, ridge)], roofC, roofPart);
            face([P(sd * (L / 2 + o), -W / 2 - o, eav), P(sd * (L / 2 + o), W / 2 + o, eav), P(sd * hr, 0, ridge)], roofC, roofPart);
          }
          if (rd) { const OUT = [V3(v, -1), V3(u), V3(v), V3(u, -1)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; A_.eave(E[i], E[j], OUT[i], Wc[i], Wc[j], i % 2 ? rise / Math.max(.1, L / 2 - hr) : tn, { mitre: true, k: i, pipe: i % 2 === 0 }); A_.cap(E[i], P((i === 0 || i === 3 ? -1 : 1) * hr, 0, ridge), .15, .15 * tn * .7); }
            if (hr > .2) A_.cap(P(-hr, 0, ridge), P(hr, 0, ridge), .16, .16 * tn); else if (r(249) < .5) A_.finial(P(0, 0, ridge), .8, [.3, .32, .34]); A_.corners(cr, sill, e); }
        } else { // gambrel: a steep lower slope to a break, a shallow one to the ridge
          const yb = e + gyb, yr = e + gyr;
          for (const sd of [-1, 1]) {
            const A = P(-L / 2 - ovR, sd * (W / 2 + 0.25), e - 0.45), B = P(L / 2 + ovR, sd * (W / 2 + 0.25), e - 0.45);
            face([A, B, P(L / 2 + ovR, sd * gr, yb), P(-L / 2 - ovR, sd * gr, yb)], roofC, roofPart);
            face([P(-L / 2 - ovR, sd * gr, yb), P(L / 2 + ovR, sd * gr, yb), P(L / 2 + ovR, 0, yr), P(-L / 2 - ovR, 0, yr)], roofC, roofPart);
            const out = [u[0] * sd, 0, u[1] * sd]; wallD = wd[sd > 0 ? 1 : 3]; face([P(sd * L / 2, -W / 2, e), P(sd * L / 2, W / 2, e), P(sd * L / 2, gr, yb), P(sd * L / 2, -gr, yb)], wall, 0, out); face([P(sd * L / 2, -gr, yb), P(sd * L / 2, gr, yb), P(sd * L / 2, 0, yr)], wall, 0, out); wallD = NOWALL;
            if (rd) { A_.eave(A, B, V3(v, sd), P(-L / 2, sd * W / 2, 0), P(L / 2, sd * W / 2, 0), 1.2, { k: sd });
              for (const se of [-1, 1]) { const s1 = se * (L / 2 + ovR), uo = V3(u, se), w0 = P(se * L / 2, 0, 0); A_.rake(P(s1, sd * (W / 2 + .25), e - .45), P(s1, sd * gr, yb), uo, P(se * L / 2, sd * (W / 2 + .25), 0), P(se * L / 2, sd * gr, 0), { purlins: [] }); A_.rake(P(s1, sd * gr, yb), P(s1, 0, yr), uo, P(se * L / 2, sd * gr, 0), w0, { purlins: [.04] }); }
              A_.cap(P(-L / 2 - ovR, sd * gr, yb), P(L / 2 + ovR, sd * gr, yb), .12, .1); } }
          if (rd) { A_.cap(P(-L / 2 - ovR, 0, yr), P(L / 2 + ovR, 0, yr), .16, .16 * Math.tan(22 * Math.PI / 180)); if (!barn) A_.corners(cr, sill, e); }
          if (rd > 1 && barn) for (const se of [-1, 1]) A_.near(() => { // a hay hood over the loft's door, and its beam
            const q = (d, t, y) => P(se * (L / 2 + ovR + d), t, y), uo = V3(u, se); for (const k of [-1, 1]) face([q(0, k * .9, yr - .9 * Math.tan(22 * Math.PI / 180)), q(0, 0, yr), q(.9, 0, yr)], roofC, roofPart); A_.beam(q(-.3, 0, yr - .22), q(.75, 0, yr - .2), .14, [.3, .21, .15], .18); const dq = (t, y) => P(se * (L / 2 + .03), t, y); face([dq(-.65, yb - .5), dq(.65, yb - .5), dq(.65, yb + .8), dq(-.65, yb + .8)], wall.map((x) => x * .8), 4, uo); for (const [a, z] of [[[-.65, yb - .5], [.65, yb + .8]], [[.65, yb - .5], [-.65, yb + .8]]]) A_.beam(dq(...a), dq(...z), .1, [.86, .86, .83], .05, 4, false); });
        }
        if (rd > 1) { const st = cr.map((p, i) => [p, cr[(i + 1) % 4]]).find(([a, z]) => { let nx = (z[1] - a[1]) * ws, nz = -(z[0] - a[0]) * ws; const l = Math.hypot(nx, nz) || 1; return b.front && (b.front[0] * nx + b.front[1] * nz) / l > .9; }); if (st && !barn) { const [a, z] = ws > 0 ? st : [st[1], st[0]], l = Math.hypot(z[0] - a[0], z[1] - a[1]); A_.entrance(a, z, [(z[1] - a[1]) / l, 0, -(z[0] - a[0]) / l], floor, ground, wallH); }
          // What stands on its slopes.
          const fur = (a, z, c, d, k) => A_.furnish(A_.plane(a, z, c, d), k, stackAt); const ch = (form === 'gable' || form === 'hip' || form === 'gambrel') && !barn && r(9) < .72, cs = (r(10) - .5) * L * .6, ct = r(12) < .5 ? -1 : 1; var stackAt = null;
          if (form === 'gable' || form === 'hip') for (const sd of [-1, 1]) { const o = form === 'hip' ? ovE : ovR, hr = form === 'hip' ? Math.max(0, (L - W) / 2) : L / 2 + ovR; stackAt = ch && ct === sd ? [cs + L / 2 + o - .5, cs + L / 2 + o + .5] : null; fur(P(-L / 2 - o, sd * (W / 2 + ovE), eav), P(L / 2 + o, sd * (W / 2 + ovE), eav), P(hr, 0, ridge), P(-hr, 0, ridge), sd > 0 ? 1 : 0); }
          else if (form === 'shed') fur(P(-L / 2 - ovR, -W / 2 - ovE, e - ovE * tn), P(L / 2 + ovR, -W / 2 - ovE, e - ovE * tn), P(L / 2 + ovR, W / 2 + ovE, ridge + ovE * tn), P(-L / 2 - ovR, W / 2 + ovE, ridge + ovE * tn), 0); }
        // A chimney on most houses: brick, through the roof near the ridge. A barn: a ventilator on the ridge.
        if ((form === 'gable' || form === 'hip' || form === 'gambrel') && !barn && r(9) < 0.72) { const s = (r(10) - 0.5) * L * 0.6, t = W * (0.08 + r(11) * 0.12) * (r(12) < 0.5 ? -1 : 1), p = P(s, t, 0); if (A_) { const under = form === 'gambrel' ? (Math.abs(t) < gr ? e + gyr - Math.abs(t) * Math.tan(22 * Math.PI / 180) : e + gyb) : ridge - Math.abs(t) * tn; A_.chimney(p[0], p[2], u, e, under, .38 * tn, ridge + .9); } else box(p[0], p[2], u, 0.32, 0.38, e, ridge + 0.9, [.50, .26, .20], 5); }
        if (barn && r(13) < 0.5) { const p = P(0, 0, 0); box(p[0], p[2], u, 0.9, 0.9, ridge - 0.4, ridge + 1.2, [.88, .88, .86], 5);
          if (A_) A_.near(() => { box(p[0], p[2], u, 1.02, 1.02, ridge + 1.2, ridge + 1.28, [.86, .86, .83], 5); const q = [P(-1.02, -1.02, ridge + 1.28), P(1.02, -1.02, ridge + 1.28), P(1.02, 1.02, ridge + 1.28), P(-1.02, 1.02, ridge + 1.28)], top = P(0, 0, ridge + 2); for (let i = 0; i < 4; i++) { const a = q[i], z = q[(i + 1) % 4]; face([a, z, top], roofC, roofPart); } for (const sd of [-1, 1]) { A_.louvre(P(0, sd * .9, ridge + .55), V3(u), V3(v, sd), 1.1, .8); A_.louvre(P(sd * .9, 0, ridge + .55), V3(v), V3(u, sd), 1.1, .8); } A_.beam(top, P(0, 0, ridge + 3), .05, [.2, .21, .23]); A_.beam(P(-.4, 0, ridge + 2.75), P(.45, 0, ridge + 2.75), .05, [.2, .21, .23], .16); }); } // its cupola: slats, a cap, a vane
      } else {
        // ---- the outline's own walls: a house of a complex plan, or a block
        let roofIn = null; const pitchC = (24 + r(8) * 14) * Math.PI / 180, d = form === 'complex' && ob ? Math.min(ob.W * 0.42, 3.4) : 0;
        let dd = d; if (form === 'complex') { while (dd >= 1.1 && !(roofIn = inset(pts, dd))) dd *= 0.8; if (!roofIn) form = 'block'; } // the deepest inset the plan's narrowest wing allows
        const rise = roofIn ? dd * Math.tan(pitchC) : 0, parapet = form !== 'block' || opts.simple ? 0 : Number.isFinite(b.parapet) ? Math.max(0, b.parapet) : minH ? 0 : 0.6 + r(8) * 0.6; // b.parapet: its own (4.8)
        const top = form === 'block' ? Math.max(floor + 2.6, gmean + hgt) : floor + Math.max(2.6, Math.min(hgt - rise * 0.55, hgt * 0.8));
        if (fx && fx.any && form === 'block' && BF.block(T, fx, G, top, parapet, opts.meta)) { forms[form] = (forms[form] || 0) + 1; count++; continue; } // one of buildforms.js
        for (let i = 0; i < pts.length; i++) { const a = pts[i], bb = pts[(i + 1) % pts.length]; if (!minH) wallQuad(a, bb, base, sill, base, sill, found, 4, 1); if (form === 'complex') wallD = wallOf(a, bb, 1, top - floor, 0, b); wallQuad(a, bb, sill, top + parapet, sill, top + parapet, wall, 0, 1); wallD = NOWALL; }
        if ((fam || curTrim) && form === 'block' && !opts.simple) trims(fam, pts, wall, floor, base, top + parapet, minH);
        if (opts.meta) opts.meta.push({ b, pts, floor, top: top + parapet, seed: k, mat: wmat, family: fam });
        if (roofIn) {
          const ovp = inset(pts, -0.4) || pts, ye = top - 0.4 * Math.tan(pitchC), yr = top + rise;
          for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; face([[ovp[i][0], ye, ovp[i][1]], [ovp[j][0], ye, ovp[j][1]], [roofIn[j][0], yr, roofIn[j][1]], [roofIn[i][0], yr, roofIn[i][1]]], roofC, roofPart); }
          flatTop(roofIn, yr, roofC, roofPart);
          if (rd) { const open = (b.roofTrim && b.roofTrim.style) ? b.roofTrim.style === 'open' : roofKind === 1, K2 = RK.kit(T, { b, r, rd, P: null, u: ob.u, v: ob.v, L: ob.L, W: ob.W, roofC, roofPart, wall, base, floor, open, barn: false }), tp = Math.tan(pitchC), n = pts.length; // (4.9) its eaves round the outline, its hips and its valleys
            for (let i = 0; i < n; i++) { const j = (i + 1) % n, h = (i + n - 1) % n, A = [ovp[i][0], ye, ovp[i][1]], B = [ovp[j][0], ye, ovp[j][1]], nx = ovp[j][1] - ovp[i][1], nz = -(ovp[j][0] - ovp[i][0]), l = Math.hypot(nx, nz) || 1, out = [nx / l, 0, nz / l];
              K2.eave(A, B, out, [pts[i][0], 0, pts[i][1]], [pts[j][0], 0, pts[j][1]], tp, { mitre: true, k: i, gutter: l > 2.5 && i % 2 === 0 ? undefined : false });
              const turn = (pts[i][0] - pts[h][0]) * (pts[j][1] - pts[i][1]) - (pts[i][1] - pts[h][1]) * (pts[j][0] - pts[i][0]), I2 = [roofIn[i][0], yr, roofIn[i][1]]; if (turn > 0) K2.cap(A, I2, .15, .1 * tp); else K2.valley(A, I2, .22, .16 * tp); K2.cap(I2, [roofIn[j][0], yr, roofIn[j][1]], .14, .06); }
            K2.corners(pts, sill, top); if (rd > 1 && b.front) { let best = null, bl = 0; for (let i = 0; i < n; i++) { const a = pts[i], z = pts[(i + 1) % n], l = Math.hypot(z[0] - a[0], z[1] - a[1]), o2 = [(z[1] - a[1]) / l, 0, -(z[0] - a[0]) / l]; if (o2[0] * b.front[0] + o2[2] * b.front[1] > .9 && l > bl) { bl = l; best = [a, z, o2]; } } if (best) K2.entrance(...best, floor, ground, top - floor); } }
          if (r(9) < 0.6) { const p = roofIn[Math.floor(r(10) * roofIn.length)]; box(p[0], p[1], ob.u, 0.32, 0.38, top, yr + 0.9, [.50, .26, .20], 5); }
        } else {
          if (rd && parapet > .12) { const K2 = RK.kit(T, { b, r, rd, u: ob && ob.u, v: ob && ob.v, L: 0, W: 0, roofC, roofPart, wall, base, floor, open: false, barn: false }); blockTop(K2, pts, top, top + parapet, b, fam, r); } // (4.10)
          flatTop(tri.pts, top, roofC, 1);
          // Rooftop plant on a large flat roof: boxes kept inside the outline.
          if (BF) BF.rooftop(T, G, top, fx); // those, and a stair head, a tank, stacks (4.7)
          else if (!opts.simple && area > 250 && ob) { const nBox = Math.min(6, 1 + Math.floor(area / 700)), inP = (x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
            for (let q = 0; q < nBox; q++) { const s = (r(20 + q) - 0.5) * ob.L * 0.7, t = (r(40 + q) - 0.5) * ob.W * 0.7, x = ob.c[0] + ob.u[0] * s + ob.v[0] * t, z = ob.c[1] + ob.u[1] * s + ob.v[1] * t, hw = 0.8 + r(60 + q) * 1.6, hd = 0.7 + r(80 + q) * 1.2;
              if (inP(x, z) && inP(x + ob.u[0] * (hw + 1), z + ob.u[1] * (hw + 1)) && inP(x - ob.u[0] * (hw + 1), z - ob.u[1] * (hw + 1)) && inP(x + ob.v[0] * (hd + 1), z + ob.v[1] * (hd + 1)) && inP(x - ob.v[0] * (hd + 1), z - ob.v[1] * (hd + 1)))
                box(x, z, ob.u, hw, hd, top, top + 1 + r(90 + q) * 1.4, q % 3 ? [.66, .67, .66] : [.50, .50, .50], 5); } }
        }
      }
      forms[form] = (forms[form] || 0) + 1; count++;
    }
    return { verts: new Float32Array(V), indices: new Uint32Array(I), count, forms, roofs, stride: STRIDE, roofDetail: opts.simple ? 0 : opts.roofDetail | 0, ...(WL ? { walls: new Float32Array(WL) } : {}) };
  }

  /** How much roof anatomy a mesh of n buildings can afford (buildMesh's opts.roofDetail), and whether its walls are laid out (opts.walls):
   *  a town has all of it, a city the eaves and rakes, a metropolis the plain sheet it had. One mesh is the whole city: there is no nearer and farther yet. */
  /** (4.10) Above what number of buildings the near band is a mesh of its own round the viewer: below it, all of it is in the one mesh. */
  const detailFor = (n) => ({ roofDetail: n <= 900 ? 2 : n <= 6000 ? 1 : 0, walls: n <= 6000 });
  return { TILEJSON, ZOOM, decodeTile, tilesFor, buildingsFromTile, fetchBuildings, clipToSquare, triangulate, nominalHeight, buildMesh, detailFor, STRIDE, orientedRect, inset, signedArea, tile2lon, tile2lat, lon2tile, lat2tile };
});
