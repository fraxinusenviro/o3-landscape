/* OZONE LANDSCAPE — explore (explore.js): any ground, moved through in the Island renderer.
 *
 * There are three renderers (docs/ARCHITECTURE.md). The Island's (islandflight.js) is the one made for MOVING THROUGH a place:
 * ground streamed round the eye, plants, water, people and traffic where there is a city, and the walk, drive and fly that
 * the games are played with (Pigeon City and Deadfall run on it). Studio's (app.js) is made for WORKING ON a place. Until 4.3
 * only a generated island or city could be handed from one to the other. This file hands over ANY ground:
 *
 *   a Studio terrain    the square as it is drawn (real elevations or generated, with its earthworks), its standing water
 *                       and its canopy (OzoneExplore.openStudio(), the Explore button and the key E)
 *   a wind farm site    the Wind Farm Simulator's site with its machines, roads and pads (OzoneExplore.openSite(site))
 *
 * HOW. The Island renderer reads a world as a REGION (island.js generate: heights on a grid, sea, lakes, a biome to a cell,
 * streams, roads, buildings) and asks one thing of it for the ground, a height at a place. region() below writes such a region
 * round a square of ground it is given:
 *
 *   the square     its own heights, EXACTLY: g.exact.height(x, z) answers from the source, and island.js uses that in place of
 *                  the regional grid and adds none of its own roughness. What is walked on is what was designed.
 *   the country    beyond the square the ground carries on from its edge and eases to the edge's mean over about the square's
 *                  width, with low hills. It is invented, as Studio's own surround is.
 *   water          standing water is a lake at its level; ground below `sea` is sea.
 *   cover          forest where the canopy stands 2 m or more, open ground elsewhere; the country takes the square's share.
 *   the datum      the Island's sea is at 0. Ground with none is lifted to stand at least 3 m above it (`lift`, m).
 *
 * `things` are solid models set down in it (a turbine, a pad): triangles in the prop layout, drawn by islandflight.js.
 *
 * NOT CARRIED YET: a Studio terrain's own placed plants and models (the Island renderer plants by cover), its painted ground,
 * its layers, and its road and watercourse studios' work beyond what they did to the heights.
 *
 * The first part is a pure core (no DOM, no GL), tested in test/explore.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneExploreCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /** Smooth value noise in [-1, 1], its own (the country beyond a square must not depend on what else is loaded). */
  function noise2(seed) {
    const h = (i, j) => { let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
    return (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  }
  /** How wide the region is for a square `side` m across, and how many nodes a side its grid has. */
  function extent(side) { const span = clamp(Math.round(side * 3 / 100) * 100, 1200, 48000), n = Math.min(1025, Math.max(257, 2 ** Math.ceil(Math.log2(span / 3)) + 1)); return { span, n, cell: span / (n - 1) }; }
  /** A region the Island renderer can open, round a square of ground.
   *  o: { width, depth (m), height(x, z) → m, water(x, z) → level (m) or NaN, canopy(x, z) → m, sea (m, the level of the sea,
   *       or null for none), seed, forest (the biome of wooded ground), open (of open ground), biomes (the names, in island.js's order) }
   *  → { g, p, lift, side }: g the region, p what to open it with, lift what was added to every height (m). */
  function region(o) {
    const W = o.width, D = o.depth, side = Math.max(W, D), { span, n, cell } = extent(side), count = n * n, hx = W / 2, hz = D / 2, seed = (o.seed | 0) || 7;
    const names = o.biomes || ['', 'sprucefir', 'mixedwood', 'hardwood'], code = (b) => Math.max(0, names.indexOf(b)), FOREST = code(o.forest || 'mixedwood') || 1, OPEN = code(o.open || 'meadow') || FOREST;
    const hill = noise2(seed), patch = noise2(seed + 91);
    // The edge: its mean, and the square's relief and wooded share.
    let mean = 0, m = 0, lo = Infinity, hi = -Infinity, wooded = 0, all = 0;
    for (let i = 0; i <= 64; i++) { const t = i / 64; for (const [x, z] of [[-hx + W * t, -hz], [-hx + W * t, hz], [-hx, -hz + D * t], [hx, -hz + D * t]]) { const h = o.height(x, z); if (Number.isFinite(h)) { mean += h; m++; } } }
    mean = m ? mean / m : 0;
    for (let j = 0; j <= 48; j++) for (let i = 0; i <= 48; i++) { const x = -hx + W * i / 48, z = -hz + D * j / 48, h = o.height(x, z); if (!Number.isFinite(h)) continue; lo = Math.min(lo, h); hi = Math.max(hi, h); all++; if (o.canopy && o.canopy(x, z) >= 2) wooded++; }
    if (!all) { lo = hi = mean; }
    const relief = hi - lo, share = all ? wooded / all : 0, sea = Number.isFinite(o.sea) ? o.sea : null;
    /** The ground anywhere, before the lift: the square's own, and the country carried on from its edge. */
    function ground(x, z) {
      const cx = clamp(x, -hx, hx), cz = clamp(z, -hz, hz), d = Math.hypot(x - cx, z - cz), h = o.height(cx, cz), base = Number.isFinite(h) ? h : mean;
      if (d <= 0) return base;
      // The edge carried outward is the edge blurred along itself, wider the farther out: no ridge runs on dead straight.
      let near = base; if (d > 1) { const along = cx === x ? 1 : 0, r = d * .7, a1 = o.height(clamp(cx + along * r, -hx, hx), clamp(cz + (1 - along) * r, -hz, hz)), a2 = o.height(clamp(cx - along * r, -hx, hx), clamp(cz - (1 - along) * r, -hz, hz)); near = (2 * base + (Number.isFinite(a1) ? a1 : base) + (Number.isFinite(a2) ? a2 : base)) / 4; }
      const t = sm(0, side * .5, d), far = mean + (relief * .22 + 3) * hill(x / (side * .55 + 180), z / (side * .55 + 180)) + (relief * .05 + .8) * hill(x / 90 + 31, z / 90 - 17);
      return near * (1 - t) + far * t;
    }
    const H = new Float32Array(count), seaAt = new Uint8Array(count), lake = new Float32Array(count), biome = new Uint8Array(count);
    let least = Infinity;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const h = ground(i * cell - span / 2, j * cell - span / 2); H[k] = h; if (h < least) least = h; }
    const lift = sea !== null ? -sea : least < 3 ? 3 - least : 0;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const x = i * cell - span / 2, z = j * cell - span / 2, inside = Math.abs(x) <= hx && Math.abs(z) <= hz; H[k] += lift;
      if (sea !== null && H[k] < 0) { seaAt[k] = 1; continue; }
      const w = inside && o.water ? o.water(x, z) : NaN; if (Number.isFinite(w) && w + lift > H[k] + .02) lake[k] = Math.max(.05, w + lift);
      const can = inside && o.canopy ? o.canopy(x, z) : NaN, woods = inside && o.canopy ? can >= 2 : patch(x / 260, z / 260) * .5 + .5 < share * 1.15 - .05 + .08 * patch(x / 60, z / 60);
      biome[k] = woods ? FOREST : OPEN;
    }
    // Each lake's area (m²) at every one of its cells, as island.js gives it.
    const lakeArea = new Float32Array(count), q = new Int32Array(count);
    for (let k = 0; k < count; k++) { if (!lake[k] || lakeArea[k]) continue; let end = 1; q[0] = k; lakeArea[k] = 1; for (let at = 0; at < end; at++) { const c = q[at], ci = c % n; for (const r of [c - 1, c + 1, c - n, c + n]) { if (r < 0 || r >= count || lakeArea[r] || !lake[r] || Math.abs(r % n - ci) > 1) continue; lakeArea[r] = 1; q[end++] = r; } } for (let at = 0; at < end; at++) lakeArea[q[at]] = end * cell * cell; }
    let top = -Infinity; for (let k = 0; k < count; k++) if (H[k] > top) top = H[k];
    const ix = (v) => clamp((v + span / 2) / cell, 0, n - 1.00001);
    const coarse = (x, z) => { const i = ix(x), j = ix(z), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
    /** The ground as the renderer is to draw and stand on it: the source's own inside the square (and a cell beyond, eased). */
    const exact = { height(x, z) { const ax = Math.abs(x) - hx, az = Math.abs(z) - hz, out = Math.max(ax, az); if (out >= cell) return coarse(x, z); const h = ground(x, z) + lift; if (out <= 0) return h; const t = out / cell; return h * (1 - t) + coarse(x, z) * t; } };
    const g = { n, span, cell, H, sea: seaAt, lake, lakeArea, biome, flow: new Float32Array(count), next: new Int32Array(count), streams: [], threshold: Infinity, area: 0, top, share: {}, natural: {},
      roads: [], buildings: [], centres: [], erosion: null, wear: null, exact, explore: { width: W, depth: D, lift, side, forest: FOREST } };
    for (let k = 0; k < count; k++) g.next[k] = k;
    const p = { seed, size: Math.min(2000, Math.max(500, Math.round(side / 100) * 100)), island: { diameter: span, type: 'maritime', coast: 0, forestCover: Math.round(share * 100), settlement: 0, townSeed: 1, x: 0, z: 0, auto: false, erosion: 0, mix: null, explore: true } };
    return { g, p, lift, side };
  }
  /** Solid things for the renderer: a list of { x, y, z (m, in the region), yaw, scale, parts: [{ v: Float32Array of
   *  [x, y, z, nx, ny, nz, r, g, b] to a vertex, spin: { axis: [x, y, z], at: [x, y, z], rpm } | null }] }
   *  → { fixed: Float32Array in the prop layout (stride), moving: [{ … }] } with the fixed parts set down in the world. */
  function settle(things, stride) {
    let nf = 0; for (const t of things) for (const pt of t.parts) if (!pt.spin) nf += pt.v.length / 9;
    const fixed = new Float32Array(nf * stride), moving = []; let o = 0;
    for (const t of things) { const c = Math.cos(t.yaw || 0), s = Math.sin(t.yaw || 0), k = t.scale || 1;
      for (const pt of t.parts) { if (pt.spin) { moving.push({ thing: t, part: pt, c, s, k }); continue; }
        for (let i = 0; i < pt.v.length; i += 9, o += stride) put(fixed, o, pt.v, i, t, c, s, k); } }
    return { fixed, moving };
  }
  function put(out, o, v, i, t, c, s, k) {
    const x = v[i] * k, y = v[i + 1] * k, z = v[i + 2] * k;
    out[o] = t.x + x * c + z * s; out[o + 1] = t.y + y; out[o + 2] = t.z - x * s + z * c;
    out[o + 3] = v[i + 6]; out[o + 4] = v[i + 7]; out[o + 5] = v[i + 8];
    out[o + 6] = v[i + 3] * c + v[i + 5] * s; out[o + 7] = v[i + 4]; out[o + 8] = -v[i + 3] * s + v[i + 5] * c;
  }
  /** The moving parts as they stand `seconds` in: turned about their own axis, then set down. Into `out` (prop layout). */
  function turn(moving, seconds, stride, out) {
    let o = 0; const q = new Float32Array(9);
    for (const m of moving) { const sp = m.part.spin, a = -(seconds * (sp.rpm || 0) * Math.PI / 30 + (m.thing.phase || 0) * 2 * Math.PI), ca = Math.cos(a), sa = Math.sin(a), [ux, uy, uz] = sp.axis, [px, py, pz] = sp.at, v = m.part.v;
      const rot = (x, y, z) => { const d = ux * x + uy * y + uz * z; return [x * ca + (uy * z - uz * y) * sa + ux * d * (1 - ca), y * ca + (uz * x - ux * z) * sa + uy * d * (1 - ca), z * ca + (ux * y - uy * x) * sa + uz * d * (1 - ca)]; };
      for (let i = 0; i < v.length; i += 9, o += stride) { const a3 = rot(v[i] - px, v[i + 1] - py, v[i + 2] - pz), n3 = rot(v[i + 3], v[i + 4], v[i + 5]); q[0] = a3[0] + px; q[1] = a3[1] + py; q[2] = a3[2] + pz; q[3] = n3[0]; q[4] = n3[1]; q[5] = n3[2]; q[6] = v[i + 6]; q[7] = v[i + 7]; q[8] = v[i + 8]; put(out, o, q, 0, m.thing, m.c, m.s, m.k); } }
    return out;
  }
  /** A site packed for the handover from another page (the Wind Farm Simulator): a header and the grids, in one buffer.
   *  site: { name, n, cell, H, canopy, turbines, machine, windFrom, roads, pads } → ArrayBuffer, and back. */
  function pack(site) {
    const head = { ...site, H: undefined, canopy: undefined, v: 1 }, text = JSON.stringify(head), bytes = new Uint8Array(text.length * 3); let len = 0;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c < 128) bytes[len++] = c; else { const q = encodeURIComponent(text[i]).split('%').slice(1); for (const h of q) bytes[len++] = parseInt(h, 16); } }
    const pad = (4 - (4 + len) % 4) % 4, cells = site.n * site.n, out = new ArrayBuffer(4 + len + pad + cells * 8), dv = new DataView(out);
    dv.setUint32(0, len, true); new Uint8Array(out, 4, len).set(bytes.subarray(0, len)); new Float32Array(out, 4 + len + pad, cells).set(site.H); new Float32Array(out, 4 + len + pad + cells * 4, cells).set(site.canopy || new Float32Array(cells)); return out;
  }
  function unpack(buf) {
    const dv = new DataView(buf), len = dv.getUint32(0, true), b = new Uint8Array(buf, 4, len); let s = ''; for (let i = 0; i < len; i++) s += '%' + (b[i] < 16 ? '0' : '') + b[i].toString(16);
    const head = JSON.parse(decodeURIComponent(s)), pad = (4 - (4 + len) % 4) % 4, cells = head.n * head.n; if (head.v !== 1 || buf.byteLength < 4 + len + pad + cells * 8) throw new Error('not a site this version reads');
    return { ...head, H: new Float32Array(buf.slice(4 + len + pad, 4 + len + pad + cells * 4)), canopy: new Float32Array(buf.slice(4 + len + pad + cells * 4, 4 + len + pad + cells * 8)) };
  }
  /** A packed site's ground as region() reads it: heights and canopy between its nodes, the square centred on 0. */
  function siteSquare(site, biomes) {
    const n = site.n, c = site.cell, half = (n - 1) * c / 2, at = (v, x, z) => { const i = clamp((x + half) / c, 0, n - 1.00001), j = clamp((z + half) / c, 0, n - 1.00001), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + n] * (1 - a) + v[k + n + 1] * a) * b; };
    return { width: half * 2, depth: half * 2, height: (x, z) => at(site.H, x, z), canopy: (x, z) => at(site.canopy, x, z), water: null, sea: null, seed: site.seed | 0 || 11, biomes };
  }
  /** A machine standing at a place, from the model's parts: the tower and nacelle scaled to the hub height, the rotor to its
   *  diameter about its pivot, turning. model: { fixed: [v], moving: [v], pivot, hub, radius } with v as [x, y, z, nx, ny, nz] to a vertex.
   *  → a thing for settle(): { x, y, z, yaw, phase, parts }. */
  function turbine(model, machine, at, yaw, phase) {
    const sT = machine.hub / model.hub, sR = (machine.d / 2) / model.radius, [px, py, pz] = model.pivot, col = [.86, .87, .88], dark = [.74, .76, .78];
    const still = (v, c) => { const o = new Float32Array(v.length / 6 * 9); for (let i = 0, j = 0; i < v.length; i += 6, j += 9) { o[j] = v[i] * sT; o[j + 1] = v[i + 1] * sT; o[j + 2] = v[i + 2] * sT; o[j + 3] = v[i + 3]; o[j + 4] = v[i + 4]; o[j + 5] = v[i + 5]; o[j + 6] = c[0]; o[j + 7] = c[1]; o[j + 8] = c[2]; } return o; };
    const blade = (v) => { const o = new Float32Array(v.length / 6 * 9); for (let i = 0, j = 0; i < v.length; i += 6, j += 9) { o[j] = px * sT + (v[i] - px) * sR; o[j + 1] = py * sT + (v[i + 1] - py) * sR; o[j + 2] = pz * sT + (v[i + 2] - pz) * sT; o[j + 3] = v[i + 3]; o[j + 4] = v[i + 4]; o[j + 5] = v[i + 5]; o[j + 6] = col[0]; o[j + 7] = col[1]; o[j + 8] = col[2]; } return o; };
    return { x: at.x, y: at.y, z: at.z, yaw, phase: phase || 0, scale: 1, parts: [...model.fixed.map((v, i) => ({ v: still(v, i ? dark : col), spin: null })), ...model.moving.map((v) => ({ v: blade(v), spin: { axis: [0, 0, 1], at: [px * sT, py * sT, pz * sT], rpm: machine.rpm || 9 } }))] };
  }
  /** A flat slab on the ground (a crane pad): corners [[x, z] × 4], y(x, z) the ground, lifted a little. → a thing. */
  function slab(corners, y, colour) {
    const nu = 5, nv = 4, v = [], c = colour || [.72, .68, .6], at = (u, w) => { const x = corners[0][0] + (corners[1][0] - corners[0][0]) * u + (corners[3][0] - corners[0][0]) * w, z = corners[0][1] + (corners[1][1] - corners[0][1]) * u + (corners[3][1] - corners[0][1]) * w; return [x, y(x, z) + .12, z]; };
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const q = [at(a / nu, b / nv), at((a + 1) / nu, b / nv), at((a + 1) / nu, (b + 1) / nv), at(a / nu, (b + 1) / nv)]; for (const k of [0, 2, 1, 0, 3, 2]) v.push(q[k][0], q[k][1], q[k][2], 0, 1, 0, c[0], c[1], c[2]); }
    return { x: 0, y: 0, z: 0, yaw: 0, scale: 1, parts: [{ v: new Float32Array(v), spin: null }] };
  }
  const movingCount = (moving) => moving.reduce((n, m) => n + m.part.v.length / 9, 0);
  return { noise2, extent, region, settle, turn, movingCount, pack, unpack, siteSquare, turbine, slab, HANDOVER: 'ozone-handover', KEY: 'handover/site' };
});

/* ---------------------------------------------------------------- the page: Studio's ground handed over, and the button */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const C = window.OzoneExploreCore, toast = (m) => { if (typeof showToast === 'function') showToast(m); };
  const names = () => ['', ...Object.keys(window.OzoneProcWorld ? OzoneProcWorld.BIOMES : {})];
  let busy = false;

  /** The square Studio has open, as region() reads it. Heights are the ground as drawn (earthworks in), at true scale. */
  function studioSquare() {
    if (typeof S === 'undefined' || typeof rawHeightAt !== 'function' || !S.heights) return null;
    const W = S.width, D = S.depth, wn = typeof WATER !== 'undefined' && WATER.level && WATER.n ? WATER.n : 0;
    const water = wn ? (x, z) => { const i = clamp(Math.round((x / W + .5) * (wn - 1)), 0, wn - 1), j = clamp(Math.round((z / D + .5) * (wn - 1)), 0, wn - 1), l = WATER.level[j * wn + i]; return Number.isFinite(l) && l > -1e5 ? l : NaN; } : null;
    const chm = S.chm && S.chm.length ? S.chm : null, cn = chm ? Math.round(Math.sqrt(chm.length)) : 0;
    const canopy = chm && cn * cn === chm.length ? (x, z) => chm[clamp(Math.round((z / D + .5) * (cn - 1)), 0, cn - 1) * cn + clamp(Math.round((x / W + .5) * (cn - 1)), 0, cn - 1)] : null;
    return { width: W, depth: D, height: (x, z) => rawHeightAt(x, z), water, canopy, sea: null, seed: (S.proc && S.proc.seed) | 0 || 7, biomes: names() };
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /** A picture of the region for the small map: land by height and cover, water blue. */
  function chart(g) {
    const c = document.createElement('canvas'); c.width = c.height = g.n; const ctx = c.getContext('2d'), im = ctx.createImageData(g.n, g.n), d = im.data, n = g.n;
    let lo = Infinity, hi = -Infinity; for (let k = 0; k < g.H.length; k++) { if (g.H[k] < lo) lo = g.H[k]; if (g.H[k] > hi) hi = g.H[k]; }
    for (let k = 0; k < g.H.length; k++) { const o = k * 4, t = (g.H[k] - lo) / (hi - lo || 1), sh = k % n && k % n < n - 1 ? clamp(.5 + (g.H[k - 1] - g.H[k + 1]) / (g.cell * 1.2), .2, 1) : .6, wet = g.sea[k] || g.lake[k], wood = g.biome[k] === g.explore.forest ? 1 : 0;
      const rgb = wet ? [38, 92, 128] : [70 + 90 * t - 18 * wood, 104 + 50 * t - 6 * wood, 62 + 40 * t - 14 * wood]; d[o] = rgb[0] * (wet ? 1 : .55 + .6 * sh); d[o + 1] = rgb[1] * (wet ? 1 : .55 + .6 * sh); d[o + 2] = rgb[2] * (wet ? 1 : .55 + .6 * sh); d[o + 3] = 255; }
    ctx.putImageData(im, 0, 0); return c;
  }

  /** Open a region in the Island renderer. start: { x, z, yaw, go: the mode to arrive in }; things: solids set down in it. */
  function open(made, start, things) {
    const F = window.IslandFlight; if (!F) throw new Error('The Island renderer is not loaded');
    if (things && things.length) { const st = window.IslandTravel.PROP_STRIDE, set = C.settle(things, st); made.g.things = { fixed: set.fixed, count: C.movingCount(set.moving), turn: (seconds, out) => C.turn(set.moving, seconds, st, out) }; }
    return F.open(made.g, chart(made.g), made.p, null, start ? { pitch: 0, ...start } : undefined);
  }

  /** The Studio terrain that is open, moved through in the Island renderer, from where the Studio camera is. */
  async function openStudio() {
    if (busy) return false; const sq = studioSquare(); if (!sq) { toast('Open a terrain first'); return false; }
    busy = true; toast('Opening the terrain to explore…');
    try {
      await new Promise((r) => setTimeout(r, 30));
      const made = C.region(sq), cam = typeof S !== 'undefined' && S.camera ? S.camera : { x: 0, z: 0 }, hx = sq.width / 2 - 2, hz = sq.depth / 2 - 2;
      const mode = S.mode === 'drive' ? 'drive' : S.mode === 'fly' ? 'fly' : 'walk'; // from Orbit: on foot, where the orbit was centred
      open(made, { x: clamp(cam.x, -hx, hx), z: clamp(cam.z, -hz, hz), yaw: cam.yaw || 0, go: mode });
      return true;
    } catch (e) { console.error('[explore]', e); toast('This terrain could not be opened to explore: ' + (e.message || e)); return false; } finally { busy = false; }
  }

  /** The turbine's model, read once (structures.js): what stands and what turns, as plain triangles. */
  let modelP = null;
  function turbineModel() {
    if (!modelP) modelP = (async () => { const St = window.OzoneStructures, glb = St.readGLB(await (await fetch('structures/wind_turbine_lod1.glb')).arrayBuffer()), sp = St.split(glb, { node: 'rotor' }), bb = St.bounds(sp.moving);
      const tris = (parts) => parts.map((p) => { const o = new Float32Array(p.idx.length * 6); p.idx.forEach((i, q) => { for (let c = 0; c < 6; c++) o[q * 6 + c] = p.v[i * 9 + c]; }); return o; });
      return { fixed: tris(sp.fixed), moving: tris(sp.moving), pivot: sp.pivot, hub: sp.pivot[1], radius: Math.max(bb[1][0] - sp.pivot[0], bb[1][1] - sp.pivot[1]) }; })();
    return modelP;
  }
  /** A site handed over (core.pack): its ground, its tracks as roads, its machines and pads as things. Opens on the first machine. */
  async function openSite(site) {
    const made = C.region(C.siteSquare(site, names())), L = made.lift, y = (x, z) => made.g.exact.height(x, z), things = [];
    for (const r of site.roads || []) if (r.line && r.line.length > 1) made.g.roads.push({ line: r.line, half: Math.max(2, r.half || 2.5), paved: false });
    for (const p of site.pads || []) things.push(C.slab(p.corners, y, p.colour));
    if (site.turbines && site.turbines.length && site.machine) { try { const model = await turbineModel(), yaw = Math.PI - (site.windFrom || 270) * Math.PI / 180; site.turbines.forEach((t, i) => things.push(C.turbine(model, site.machine, { x: t.x, y: y(t.x, t.z), z: t.z }, yaw, i * .27))); } catch (e) { console.warn('[explore] the machines could not be drawn', e); } }
    const t0 = site.start || (site.turbines && site.turbines[0]) || { x: 0, z: 0 }, half = made.side / 2 - 4;
    if (window.OzoneShell && OzoneShell.quiet) OzoneShell.quiet();
    open(made, { x: clamp(t0.x + (site.start ? 0 : 160), -half, half), z: clamp(t0.z + (site.start ? 0 : 160), -half, half), yaw: site.start ? site.start.yaw || 0 : -Math.PI / 4, go: 'walk', back: 'Close' }, things);
    return { lift: L, things: things.length, roads: made.g.roads.length };
  }
  /** What another page left to be explored (#explore=site): read from the handover cache, then cleared. */
  async function openHandover() {
    if (!window.caches) throw new Error('This browser keeps no handover store');
    const cache = await caches.open(C.HANDOVER), hit = await cache.match(new URL(C.KEY, location.href).href); if (!hit) throw new Error('Nothing was handed over');
    return openSite(C.unpack(await hit.arrayBuffer()));
  }
  if (/[#&]explore=site\b/.test(location.hash)) window.addEventListener('load', () => { let n = 0; const go = () => { if (window.IslandFlight && window.OzoneStructures && window.IslandTravel) { toast('Opening the site to explore…'); openHandover().catch((e) => { console.error('[explore]', e); toast('The site could not be opened: ' + (e.message || e)); }); } else if (n++ < 80) setTimeout(go, 250); }; setTimeout(go, 1500); });

  // The button, beside Studio's own modes, and E (not while typing, and not where a game or an editor has the keys).
  function button() {
    const row = document.querySelector('.mode-row'); if (!row || document.getElementById('exploreGo')) return;
    const b = document.createElement('button'); b.id = 'exploreGo'; b.type = 'button'; b.className = 'outlined-button explore-go'; b.title = 'Move through this terrain on foot, at the wheel or in the air, as the islands and cities are explored (E, from Orbit)';
    b.innerHTML = '<span>➜</span> EXPLORE THIS TERRAIN'; b.onclick = () => openStudio(); row.insertAdjacentElement('afterend', b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', button); else button();
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    if (document.body.dataset.env && document.body.dataset.env !== 'studio') return; if (window.IslandFlight && IslandFlight.active) return; if (document.querySelector('dialog[open]')) return;
    if (typeof S === 'undefined' || S.mode === 'walk' || S.mode === 'drive' || S.mode === 'fly') return; // E climbs and descends there
    openStudio();
  });
  window.OzoneExplore = { core: C, openStudio, openSite, openHandover, open, studioSquare, chart };
})();
