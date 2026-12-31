/* OZONE — A WIND FARM (4.7.3; classic script and node module, no dependencies; structures.js reads the model in the page).
 *
 * The turbine of the Structures library (structures/wind_turbine_*.glb, 139 m to the tip, CC0) set down in a generated country where one would
 * be built: a handful along the highest open ground outside the town, each on a gravel crane pad at the end of an access track that leaves the
 * nearest road or the turbine before it; and a row out in the shallow sea, each on an engineered knoll of rock armour with a concrete plinth.
 *
 *   OzoneWindFarm.lay(g, { seed, keep })   → { turbines: [{ x, y, z, sea, yaw, phase }], tracks: [{ line }], wind }, kept as g.windfarm.
 *                                            The tracks are added to g.roads (unpaved, farm: true); pads keep the trees off (g.city.works.camps).
 *   OzoneWindFarm.pad(M, t, land)          a turbine's foot as a shape (cityworks.js maker): the pad and its foundation, or the knoll in the sea
 *   OzoneWindFarm.meshes(parts, K)         a level of the model (structures.js readGLB + split) as two movers' meshes: { tower, rotor, pivot }
 *   OzoneWindFarm.pose(t, seconds, pivot)  → { yaw, rotor: { x, y, z, axes } }: where the rotor is and how it has turned
 *   OzoneWindFarm.attach({ g, movers, read, fetch, eye })   the page's part: reads the model, puts the movers in; → { tick(seconds) }
 */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneWindFarm = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hash = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const SPACE = 330, PAD = [26, 17], KNOLL = { top: 3.1, r: 15, foot: 30, plinth: 1.3 }, RPM = 11, HEIGHT = 139;
  const COLORS = { paint: [.84, .85, .84], steel: [.58, .59, .58], concrete: [.58, .58, .56], grey: [.38, .39, .4], dark: [.13, .13, .14], lamp: [.95, .93, .85], red: [.85, .1, .08] };

  /* ------------------------------------------------------------------------------------------------------ where they stand */
  function lay(g, o = {}) {
    if (!g || !g.city || g.windfarm !== undefined) return g && g.windfarm || null;
    const { n, span, cell, H, sea, lake } = g, seed = (o.seed | 0) * 37 + 5, keep = o.keep || [], C = g.city;
    const kOf = (x, z) => clamp(Math.round((z + span / 2) / cell), 0, n - 1) * n + clamp(Math.round((x + span / 2) / cell), 0, n - 1), lim = span / 2 - 90;
    const h = (x, z) => H[kOf(x, z)], wet = (x, z) => { const k = kOf(x, z); return !!(sea[k] || lake && lake[k]) || H[k] < .9; }, salt = (x, z) => !!sea[kOf(x, z)];
    const zone = (x, z) => { if (!C.zones) return ''; const i = Math.floor((x + span / 2) / C.gc), j = Math.floor((z + span / 2) / C.gc); return i < 0 || j < 0 || i >= C.G || j >= C.G ? '' : C.districts[C.zones[j * C.G + i]] || ''; };
    const DN = 120, dens = new Map(); for (const b of g.buildings || []) { const k = Math.floor(b.x / DN) * 8192 + Math.floor(b.z / DN); dens.set(k, (dens.get(k) || 0) + 1); }
    const homes = (x, z) => { let c = 0; const i = Math.floor(x / DN), j = Math.floor(z / DN); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) c += dens.get((i + a) * 8192 + j + b) || 0; return c; };
    const segs = []; for (const r of g.roads || []) { if (r.bridge || r.rail || r.track || r.farm) continue; for (let i = 1; i < r.line.length; i++) segs.push([r.line[i - 1][0], r.line[i - 1][1], r.line[i][0], r.line[i][1], r.half || 3]); }
    const toRoad = (x, z) => { let best = null, bd = 1e9; for (const s of segs) { if (Math.min(Math.abs(s[0] - x), Math.abs(s[2] - x)) > bd + 400 || Math.min(Math.abs(s[1] - z), Math.abs(s[3] - z)) > bd + 400) continue; const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = s[0] + dx * t, pz = s[1] + dz * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = [px, pz, d, s[4]]; } } return best; };
    const kept = (x, z, m) => keep.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r || 4) + m) || !!(g.freeway && g.freeway.strip && g.freeway.strip(x, z, m));
    const wind = hash(seed, 3, 9) * TAU, T = [], tracks = [];
    // On land: open, level, high and bare of houses; the windiest ground is what stands above its surroundings.
    const why = { zone: 0, homes: 0, kept: 0, low: 0, shore: 0, steep: 0, road: 0 }, land = []; for (let z = -lim; z <= lim; z += 45) for (let x = -lim; x <= lim; x += 45) {
      if (wet(x, z)) continue; if (zone(x, z)) { why.zone++; continue; } if (homes(x, z) > 0) { why.homes++; continue; } if (kept(x, z, 40)) { why.kept++; continue; } const y = h(x, z); if (y < 5) { why.low++; continue; } let lo = y, hi = y, round = 0, dry = true;
      for (let a = 0; a < 8; a++) { const u = Math.cos(a / 8 * TAU), v = Math.sin(a / 8 * TAU), e = h(x + u * 22, z + v * 22); lo = Math.min(lo, e); hi = Math.max(hi, e); if (wet(x + u * 40, z + v * 40)) dry = false; round += h(clamp(x + u * 320, -lim, lim), clamp(z + v * 320, -lim, lim)) / 8; }
      if (!dry) { why.shore++; continue; } if (hi - lo > 5.5) { why.steep++; continue; } const rd = toRoad(x, z); if (!rd || rd[2] < 45 || rd[2] > 900) { why.road++; continue; } land.push([y - round + y * .15 - rd[2] * .004 + hash(x, z, seed) * 1.5, x, z, y, rd]); }
    land.sort((a, b) => b[0] - a[0]); const want = o.max || 6;
    for (const c of land) { if (T.length >= want) break; if (T.some((t) => Math.hypot(t.x - c[1], t.z - c[2]) < SPACE)) continue; if (T.length && Math.hypot(T[0].x - c[1], T[0].z - c[2]) > 1500) continue; T.push({ x: c[1], z: c[2], y: c[3], sea: false, rd: c[4] }); }
    // A track to each: from the nearest road, or from the turbine before it where that is nearer; never across water.
    const linked = []; for (const t of T) { let from = [t.rd[0], t.rd[1]], d = t.rd[2]; for (const q of linked) { const l = Math.hypot(q.x - t.x, q.z - t.z); if (l < d * .8) { d = l; from = [q.x, q.z]; } }
      const m = Math.max(2, Math.ceil(d / 22)), nx = -(t.z - from[1]) / (d || 1), nz = (t.x - from[0]) / (d || 1), bow0 = (hash(t.x, t.z, seed + 1) - .5) * Math.min(40, d * .18); let line = [], ok = false;
      for (const bow of [bow0, 0, -bow0, bow0 * 3, -bow0 * 3]) { if (ok) break; ok = true; line = []; for (let i = 0; i <= m; i++) { const u = i / m, e = Math.sin(Math.PI * u) * bow, x = from[0] + (t.x - from[0]) * u + nx * e, z = from[1] + (t.z - from[1]) * u + nz * e; if (wet(x, z)) ok = false; line.push([x, z]); } }
      if (ok) { tracks.push({ line, half: 2.4 }); linked.push(t); t.track = tracks.length - 1; } delete t.rd; }
    for (let i = T.length; i--;) if (T[i].track === undefined) T.splice(i, 1); /* none stands where no track can reach it */
    // In the sea: a row on the shelf, a few hundred metres off the shore, each on a knoll of its own.
    const off = []; for (let z = -lim; z <= lim; z += 60) for (let x = -lim; x <= lim; x += 60) { if (!salt(x, z) || kept(x, z, 120)) continue; let near = 1e9, clear = true;
      for (let a = 0; a < 12; a++) { const u = Math.cos(a / 12 * TAU), v = Math.sin(a / 12 * TAU); if (!salt(x + u * 70, z + v * 70)) clear = false; for (const r of [180, 300, 450, 620, 800]) if (r < near && !salt(clamp(x + u * r, -lim, lim), clamp(z + v * r, -lim, lim))) near = r; }
      if (!clear || near > 800 || near < 300) continue; const rd = toRoad(x, z); off.push([Math.abs(near - 450) * .01 + (rd ? rd[2] * .0006 : 1) + hash(x, z, seed + 2), x, z]); }
    off.sort((a, b) => a[0] - b[0]); const S = []; for (const c of off) { if (S.length >= (o.maxSea || 4)) break; if (S.some((t) => Math.hypot(t.x - c[1], t.z - c[2]) < SPACE + 60) || T.some((t) => Math.hypot(t.x - c[1], t.z - c[2]) < SPACE)) continue; if (S.length && Math.hypot(S[0].x - c[1], S[0].z - c[2]) > 1300) continue; S.push({ x: c[1], z: c[2], y: KNOLL.top + KNOLL.plinth, sea: true, bed: Math.min(-1.5, h(c[1], c[2])) }); }
    const all = T.concat(S); all.forEach((t, i) => { t.yaw = wind; t.phase = hash(i, seed, 4); t.id = i; });
    for (const k of tracks) (g.roads || (g.roads = [])).push({ line: k.line, half: k.half, paved: false, farm: true, name: 'Wind Farm Road' });
    const P = C.works; if (P) { if (!P.camps) P.camps = []; for (const t of T) P.camps.push({ x: t.x, z: t.z, r: 19, farm: true }); }
    return (g.windfarm = all.length ? { turbines: all, tracks, wind, why, open: land.length } : null);
  }

  /* -------------------------------------------------------------------------------------------------------- what it stands on */
  /** A turbine's foot. On land: a gravel crane pad beside it, a round concrete foundation with its bolt ring, a transformer kiosk. In the sea: a knoll of
   *  rock armour from the bed to three metres over the water, a gravel top, a concrete plinth, a landing with a ladder and a navigation light. */
  function pad(M, t, K) {
    const GRAVEL = [.5, .47, .42], CONC = [.6, .6, .57], ROCK = [.36, .35, .34], st = [0, 0, 1];
    if (t.sea) { M.at(t.x, 0, t.z, t.yaw);
      M.turned(0, 0, [[KNOLL.foot, t.bed - .5], [KNOLL.foot - 5, t.bed * .45], [KNOLL.r + 4, .4], [KNOLL.r + .6, KNOLL.top - .3], [KNOLL.r, KNOLL.top]], 18, [ROCK.map((v) => v * .8), ROCK.map((v) => v * .9), ROCK, ROCK.map((v) => v * 1.12), ROCK.map((v) => v * 1.05)], K.stone, st, false);
      M.turned(0, 0, [[KNOLL.r, KNOLL.top], [.01, KNOLL.top + .05]], 18, GRAVEL, K.gravel, st, false);
      M.turned(0, 0, [[5.2, KNOLL.top], [5.2, KNOLL.top + KNOLL.plinth], [.01, KNOLL.top + KNOLL.plinth + .02]], 20, CONC, K.concrete, st, false);
      M.box(-1.6, 1.6, KNOLL.top - 2.6, KNOLL.top + .12, KNOLL.r - 1, KNOLL.r + 5.5, CONC, K.concrete); for (const x of [-1.5, 1.5]) for (const z of [KNOLL.r + .2, KNOLL.r + 5.3]) M.bar([x, KNOLL.top - 3.4, z], [x, KNOLL.top + 1.2, z], .09, [.75, .6, .1], K.paint);
      for (const x of [-1.5, 1.5]) M.bar([x, KNOLL.top + 1.15, KNOLL.r + .2], [x, KNOLL.top + 1.15, KNOLL.r + 5.3], .05, [.75, .6, .1], K.paint);
      M.bar([KNOLL.r - 2.5, KNOLL.top, 0], [KNOLL.r - 2.5, KNOLL.top + 4.2, 0], .07, [.3, .3, .32], K.steel); M.turned(KNOLL.r - 2.5, 0, [[.16, KNOLL.top + 4.2], [.22, KNOLL.top + 4.35], [.16, KNOLL.top + 4.6], [.02, KNOLL.top + 4.7]], 8, [1, .82, .3], K.lamp, [2.2, 0, 0]);
      return M; }
    M.at(t.x, t.y, t.z, t.yaw); const lift = (x, z) => M.drop(x, z) + .1, slab = (x0, x1, z0, z1, col, skin, nx = 4, nz = 3) => { for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const xa = x0 + (x1 - x0) * a / nx, xb = x0 + (x1 - x0) * (a + 1) / nx, za = z0 + (z1 - z0) * b / nz, zb = z0 + (z1 - z0) * (b + 1) / nz; M.face([[xa, lift(xa, za), za], [xb, lift(xb, za), za], [xb, lift(xb, zb), zb], [xa, lift(xa, zb), zb]], col, skin, st, [0, 1, 0]); } };
    slab(6, 6 + PAD[0], -PAD[1] / 2, PAD[1] / 2, GRAVEL, K.gravel, 5, 4); slab(-7.5, 7.5, -7.5, 7.5, GRAVEL.map((v) => v * .93), K.gravel, 3, 3);
    M.turned(0, 0, [[5.4, -1.2], [5.4, .45], [2.6, .6], [.01, .62]], 20, CONC, K.concrete, st, false);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; M.bar([Math.cos(a) * 2.75, .58, Math.sin(a) * 2.75], [Math.cos(a) * 2.75, .78, Math.sin(a) * 2.75], .05, [.25, .25, .27], K.steel); }
    M.box(-6.6, -4.4, 0, 2.3, 6.2, 8.6, [.33, .4, .34], K.paint); M.box(-6.75, -4.25, 2.3, 2.42, 6.05, 8.75, [.26, .3, .27], K.paint); M.box(-6.9, -4.1, -.3, .14, 5.9, 8.9, CONC, K.concrete);
    return M;
  }

  /* ------------------------------------------------------------------------------------------------------------ the machine */
  /** Parts of the model (structures.js: 9 floats a vertex, idx) as one mesh in the furniture's vertices (13 floats: where, facing, colour, part, info 3),
   *  about `origin`. */
  function mesh(parts, K, origin = [0, 0, 0], colors = COLORS) {
    let nv = 0, ni = 0; for (const p of parts) { nv += p.v.length / 9; ni += p.idx.length; } const V = new Float32Array(nv * 13), I = new Uint32Array(ni); let o = 0, q = 0, base = 0;
    for (const p of parts) { const c = colors[p.material] || (p.color ? p.color.slice(0, 3) : COLORS.paint), skin = p.material === 'concrete' ? K.concrete : p.material === 'steel' || p.material === 'grey' || p.material === 'dark' ? K.steel : p.lit || p.material === 'lamp' || p.material === 'red' ? K.lamp : K.paint, lit = skin === K.lamp;
      for (let k = 0; k < p.v.length; k += 9, o += 13) { const sh = .72 + .28 * (p.v[k + 8] ?? 1); V[o] = p.v[k] - origin[0]; V[o + 1] = p.v[k + 1] - origin[1]; V[o + 2] = p.v[k + 2] - origin[2]; V[o + 3] = p.v[k + 3]; V[o + 4] = p.v[k + 4]; V[o + 5] = p.v[k + 5]; V[o + 6] = c[0] * sh; V[o + 7] = c[1] * sh; V[o + 8] = c[2] * sh; V[o + 9] = 10 + skin; V[o + 10] = lit ? 2 : 0; V[o + 11] = 0; V[o + 12] = 1; }
      for (let k = 0; k < p.idx.length; k++) I[q++] = base + p.idx[k]; base += p.v.length / 9; }
    return { verts: V, indices: I };
  }
  /** One level of the model as the two things that are moved: what stands, and what turns (about its pivot, which is the mesh's own origin). */
  const meshes = (sp, K) => ({ tower: mesh(sp.fixed, K), rotor: mesh(sp.moving, K, sp.pivot), pivot: sp.pivot.slice() });
  /** A mover's frame at a yaw (islandflight.js drawMovers: where its x, y and z go). */
  const frame = (yaw) => { const c = Math.cos(yaw), n = Math.sin(yaw); return [[-c, 0, -n], [0, 1, 0], [n, 0, -c]]; };
  /** Where the rotor of t is, and how it has turned, `seconds` in: { x, y, z, axes } for a mover. */
  function pose(t, seconds, pivot, rpm = RPM, out = {}) {
    const [X, Y, Z] = frame(t.yaw), a = seconds * rpm * TAU / 60 + t.phase * TAU, ca = Math.cos(a), sa = Math.sin(a);
    out.x = t.x + pivot[0] * X[0] + pivot[1] * Y[0] + pivot[2] * Z[0]; out.y = t.y + pivot[0] * X[1] + pivot[1] * Y[1] + pivot[2] * Z[1]; out.z = t.z + pivot[0] * X[2] + pivot[1] * Y[2] + pivot[2] * Z[2];
    const A = out.axes || (out.axes = new Float32Array(9)); for (let i = 0; i < 3; i++) { A[i] = ca * X[i] + sa * Y[i]; A[3 + i] = -sa * X[i] + ca * Y[i]; A[6 + i] = Z[i]; } return out;
  }

  /* ---------------------------------------------------------------------------------------------------------- in the page */
  /** Puts the farm's machines among what a game moves. o: { g, movers, read (structures.js), fetch, base ('../../structures/'), K (skins), eye() → [x, y, z] }.
   *  Far ones are drawn from the coarse level, near ones from the finer. → { tick(seconds), ready } */
  function attach(o) {
    API.last = null;
    const F = o.g && o.g.windfarm, out = { ready: false, tick() {} }; if (!F || !o.read || !o.fetch) return out;
    const load = (f) => o.fetch((o.base || 'structures/') + f).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((buf) => meshes(o.read.split(o.read.readGLB(buf), { node: 'rotor' }), o.K));
    let far = null, near = null; const list = []; out.list = list;
    load('wind_turbine_lod2.glb').then((m) => { far = m; for (const t of F.turbines) { const tower = { mesh: m.tower, x: t.x, y: t.y, z: t.z, yaw: t.yaw, scale: 1, clean: true }, rotor = { mesh: m.rotor, x: t.x, y: t.y, z: t.z, yaw: t.yaw, scale: 1, clean: true, axes: new Float32Array(9) }; o.movers.push(tower, rotor); list.push({ t, tower, rotor }); } out.ready = true; return load('wind_turbine_lod1.glb'); }).then((m) => { near = m; }).catch((e) => { if (root.console) root.console.warn('[windfarm]', e); });
    out.tick = (seconds) => { if (!far) return; const e = o.eye ? o.eye() : null; for (const q of list) { const close = near && e && Math.hypot(e[0] - q.t.x, e[2] - q.t.z) < 520, m = close ? near : far; q.tower.mesh = m.tower; q.rotor.mesh = m.rotor; pose(q.t, seconds, m.pivot, RPM, q.rotor); } };
    return (API.last = out);
  }
  const API = { lay, pad, mesh, meshes, pose, frame, attach, SPACE, KNOLL, PAD, RPM, HEIGHT, COLORS, last: null };
  return API;
});
