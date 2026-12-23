/* PIGEON CITY — MODELS: the Order, its birds and its landmarks as Codex made them (art/, CC0), packed by tools/pack-pigeon.py into
 * art/models.bin, and put into the game's own meshes (cityworks.js maker). Of their pictures only the palette is kept: each of its squares is
 * one of the street furniture's materials here, so that brass shines, stone and wood have their grain, and amber is alight. No DOM or GL.
 *   PigeonModels.load(url)        → a promise of whether they are there; without them shapes.js draws its own, plainer
 *   PigeonModels.parse(buffer)    the same, of bytes at hand; has(name)
 *   PigeonModels.add(M, name, o)  into the mesh M being made: o { x, y, z, yaw, k (or kx, ky, kz), about [x, z], tint, stone, still, bend(p, square) → p } */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(root, node ? require('../../buildings.js') : root.OzoneBuildings); if (node) module.exports = api; else root.PigeonModels = api; })(typeof self === 'object' ? self : this, function (root, BK) {
  'use strict';
  const K = BK.SKIN, S = new Map(); let coming = null;
  const flat = [K.paint, 0, .12, 1], shine = [K.paint, 0, .9, 1], stone = [K.concrete, 0, 0, 1], wood = [K.wood, 0, 0, 1], metal = (g, rust) => [K.steel, 0, g, rust], amber = (g) => [K.lamp, g, 0, 0];
  /** The palette's squares, five by five from the top left: for what stands, and for what moves (whose grain would swim over it). */
  const STILL = [flat, flat, flat, flat, flat, metal(.6, .1), metal(.8, .4), metal(.9, .2), flat, flat, amber(1), shine, wood, wood, metal(.25, .7), stone, stone, flat, shine, flat, stone, stone, stone, wood, wood];
  const MOVES = STILL.map((q, i) => (q === stone || q === wood ? flat : i === 10 ? amber(.7) : i === 14 ? flat : q));

  function parse(buffer) {
    const D = new DataView(buffer), tag = String.fromCharCode(...new Uint8Array(buffer, 0, 4)); if (tag !== 'PGM1') throw new Error('not the models of Pigeon City');
    const len = D.getUint32(4, true), heads = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, len))); let at = 8 + len; const take = (A, n) => { const a = new A(buffer, at, n); at += Math.ceil(n * A.BYTES_PER_ELEMENT / 4) * 4; return a; };
    for (const h of heads) S.set(h.name, { k: h.k, n: h.n, P: take(Int16Array, h.n * 3), N: take(Int8Array, h.n * 3), C: take(Uint8Array, h.n * 3), Q: take(Uint8Array, h.n), I: take(Uint16Array, h.t * 3) });
    return true;
  }
  const load = (url = 'games/pigeoncity/art/models.bin') => coming || (coming = root.fetch(url).then((r) => { if (!r.ok) throw new Error('models: ' + r.status); return r.arrayBuffer(); }).then(parse).catch((e) => { coming = null; console.warn(e); return false; }));

  function add(M, name, o = {}) {
    const m = S.get(name); if (!m) return false; const { x = 0, y = 0, z = 0, yaw = 0, k = 1, kx = k, ky = k, kz = kx, about = null, tint = null, bend = null } = o, c = Math.cos(yaw), s = Math.sin(yaw), V = M.V, base = V.length / 13, O = M.point([0, 0, 0]), T = o.still === false ? MOVES : STILL;
    for (let i = 0; i < m.n; i++) {
      let p = [m.P[i * 3] * m.k, m.P[i * 3 + 1] * m.k, m.P[i * 3 + 2] * m.k], n = [m.N[i * 3] / 127, m.N[i * 3 + 1] / 127, m.N[i * 3 + 2] / 127]; const q = m.Q[i]; if (bend) [p, n] = bend(p, n, q);
      const ax = about ? (p[0] < 0 ? -about[0] : about[0]) : 0, az = about ? about[1] : 0, u = ax + (p[0] - ax) * kx, w = az + (p[2] - az) * kz, at = M.point([x + u * c - w * s, y + p[1] * ky, z + u * s + w * c]); // about: grown each about its own middle, a pair of them either side
      let nx = n[0] / kx, ny = n[1] / ky, nz = n[2] / kz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const d = M.point([nx * c - nz * s, ny, nx * s + nz * c]), t = o.stone && T[q][0] !== K.lamp ? [K.concrete, 0, 0, 1] : T[q], g = t[0] === K.concrete ? 1.3 : 1, e = (tint || [1, 1, 1]).map((v) => v * g);
      V.push(at[0], at[1], at[2], d[0] - O[0], d[1] - O[1], d[2] - O[2], m.C[i * 3] / 255 * e[0], m.C[i * 3 + 1] / 255 * e[1], m.C[i * 3 + 2] / 255 * e[2], 10 + t[0], t[1], t[2], t[3]);
    }
    for (const i of m.I) M.I.push(base + i); return true;
  }
  return { parse, load, add, has: (name) => S.has(name), names: () => [...S.keys()], clear() { S.clear(); coming = null; } };
});
