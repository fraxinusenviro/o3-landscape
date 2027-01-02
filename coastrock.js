/* OZONE — ROCK THE SEA HAS CUT THROUGH (coastrock.js): stacks, arches and sea caves for a made coast.
 *
 * A coast's ground is one height to a place (coast.js), and so has no overhang. These are set down on it where the sea would have cut them: at
 * the foot of a cliff of rock (not of till), where the waves come in, spaced along it.
 *
 *   sites(R) → [{ kind: 'stack' | 'arch' | 'cave', x, z (m), yaw (which way the sea lies), foot, top, bed (m), wide, len, seed, red, turf, notch }]
 *   shape(s) → { d(x, y, z), box, … }  the rock as a distance (m; negative inside), in the coast's own places. Pure.
 *   mesh(s, cell) → { v: Float32Array of [x, y, z, nx, ny, nz, r, g, b] to a vertex } about the site itself (x, z from it; y absolute)
 *   touch(list, x, z, r, y) → what a thing r m across at the height y runs into: { nx, nz, depth } or null. One goes through an arch.
 *   dress(g, stride) · stand(surface, g)  the same drawn, and run into, in the Island renderer
 *
 * A stack is cut in at the height where the waves work, more so in soft rock under a great tide (the flowerpots of the Minas Basin). An arch is a
 * thin headland with a hole through it. A cave is driven in along a joint, in a buttress that stands out from the cliff. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit')); else root.OzoneCoastRock = factory(root.OzoneCoastKit); })(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const { clamp, lerp, sm } = K, MOST = 12;
  const hash = (i, j, k, s) => { let n = (i * 374761393 + j * 668265263 + k * 1274126177 + s * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  function noise(x, y, z, s) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const L = (q) => lerp(lerp(hash(i, j, k + q, s), hash(i + 1, j, k + q, s), a), lerp(hash(i, j + 1, k + q, s), hash(i + 1, j + 1, k + q, s), a), b); return lerp(L(0), L(1), c) * 2 - 1; }

  /** Where the sea has cut them. */
  function sites(R) {
    const { n, cell, H, rock, hard, hs, s, T } = R, half = R.G.half, step = Math.max(1, Math.round(16 / cell)), reach = Math.max(step, Math.round(26 / cell)), list = [], at = (i, j) => clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1), edge = Math.round(90 / cell), big = s.tide > 6;
    for (let j = edge; j < n - edge; j += 2) for (let i = edge; i < n - edge; i += 2) { const k = j * n + i, h = H[k]; if (h > T.mhw + .8 || h < T.mlw - 3.5) continue; const gx = H[at(i + step, j)] - H[at(i - step, j)], gz = H[at(i, j + step)] - H[at(i, j - step)], m = Math.hypot(gx, gz); if (m < 2) continue; const ux = gx / m, uz = gz / m, a = at(i + Math.round(ux * reach), j + Math.round(uz * reach)), b = at(i - Math.round(ux * reach), j - Math.round(uz * reach)), top = H[a], rise = top - Math.max(h, T.mlw); if (rise < 4.2 || H[b] > h + .4) continue;
      if (rock && rock[a] < top - Math.max(2.2, rise * .4)) continue; /* till, or sand */ const sea = Math.max(hs[k], hs[b]) / Math.max(.3, s.hs); if (sea < .22 && !big) continue; list.push({ x: i * cell - half, z: j * cell - half, ux, uz, h, top, bed: H[b], hard: hard ? hard[a] : .5, v: rise * (.5 + sea) * (.8 + .4 * hash(i, j, 3, s.seed)) }); }
    list.sort((p, q) => q.v - p.v); const out = []; let arches = 0, caves = 0;
    for (const p of list) { if (out.length >= MOST) break; if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 75)) continue; const r = (q) => hash(Math.round(p.x), Math.round(p.z), q, s.seed), soft = clamp(1 - p.hard * 1.25, 0, 1), rise = p.top - Math.max(p.h, T.mlw - 1), red = s.preset === 'redshore' || s.preset === 'macrotidal' ? 1 : 0;
      let kind = r(1) < .5 ? 'stack' : r(1) < .76 ? 'cave' : 'arch'; if (kind === 'arch' && (rise < 7.6 || arches > 2)) kind = 'stack'; if (kind === 'cave' && (rise < 6.4 || caves > 3)) kind = 'stack'; if (rise > 8 && !arches) kind = 'arch'; else if (rise > 6.8 && !caves) kind = 'cave';
      const yaw = Math.atan2(-p.ux, p.uz), out_ = kind === 'stack' ? 14 + 20 * r(2) : kind === 'arch' ? 2 : 0, x = p.x - p.ux * out_, z = p.z - p.uz * out_, b = H[at(Math.round((x + half) / cell), Math.round((z + half) / cell))]; if (kind === 'arch') arches++; if (kind === 'cave') caves++;
      out.push({ kind, x, z, yaw, foot: p.h, bed: Math.min(b, p.h, p.bed), top: kind === 'stack' ? Math.max(b + 3.5, lerp(p.h, p.top, .6 + .38 * r(3))) : lerp(Math.max(p.h, T.mlw), p.top, .76), wide: kind === 'stack' ? 2.6 + 3.4 * r(4) + rise * .08 : kind === 'arch' ? 5 + 2.4 * r(4) : 8.5 + 2.5 * r(4), len: kind === 'arch' ? 21 + 8 * r(5) : 9, seed: 1 + Math.floor(r(6) * 9999), red, soft, turf: p.top > T.hat + 3 ? 1 : 0, notch: big ? T.mhw - .5 : T.mhw + .3, hat: T.hat, bite: lerp(.16, big ? .5 : .34, soft) }); }
    return out;
  }

  /** The rock of a site as a distance. f runs out to sea from it, r along the shore. */
  function shape(s) {
    const c = Math.sin(s.yaw), e = -Math.cos(s.yaw), N = s.seed, base = s.bed - 2.5, high = s.top - s.foot, layer = (y, f, r) => { const q = (y + .16 * f + .05 * r) * (s.red ? .95 : .62), i = Math.floor(q), t = q - i; return lerp(hash(i, 1, 2, N), hash(i + 1, 1, 2, N), sm(.25, .75, t)) - .5; };
    const rough = (x, y, z, f, r) => 1.3 * noise(x / 10, y / 8, z / 10, N + 11) + .75 * noise(x / 4.3, y / 3.4, z / 4.3, N) + .32 * noise(x / 1.5, y / 1.2, z / 1.5, N + 7) + (s.red ? .75 : .5) * layer(y, f, r), cut = (y) => Math.exp(-(((y - s.notch) / (1.1 + .18 * Math.abs(s.hat))) ** 2)), smax = (a, b, k) => { const h = clamp(.5 - .5 * (b - a) / k, 0, 1); return lerp(b, a, h) + k * h * (1 - h); }, L = s.len, W = s.wide, hole = s.kind === 'arch' ? { f: L * .46, w: Math.min(5.4, L * .2), h: Math.max(3.4, high * .6), y: s.foot - .5 } : s.kind === 'cave' ? { w: 2.1 + W * .09, h: Math.min(high * .62, 5.2), y: s.foot - .4 } : null;
    const lean = (hash(2, 3, 4, N) - .5) * .12, ax = .78 + .4 * hash(1, 2, 3, N);
    /** In the site's own frame. */
    function local(f, r, y, x, z) {
      const q = rough(x, y, z, f, r), t = clamp((y - s.bed) / Math.max(1, s.top - s.bed), 0, 1);
      if (s.kind === 'stack') { const R_ = W * (1.16 - .30 * t - s.bite * cut(y) + .5 * Math.exp(-Math.max(0, y - s.bed) / 1.3)), d = Math.hypot((f - lean * (y - s.bed)) * ax, r / ax) - R_; return smax(d * .9 - q * .8, y - s.top - .6 * noise(x / 3, 5, z / 3, N), .9); }
      if (s.kind === 'arch') { const w = W * .5 * (1.25 - .35 * t - s.bite * .5 * cut(y)) + 1.4 * sm(4, -6, f), end = L * (1.04 - .16 * t), top = s.top - .22 * high * sm(0, L, f) - .5 * noise(x / 3, 5, z / 3, N), d = smax(smax(Math.abs(r) - w, f - end, 1.6), -20 - f, 1), a = Math.hypot((f - hole.f) / hole.w, Math.max(0, y - hole.y) / hole.h) - 1, g = a * Math.min(hole.w, hole.h) * .8; return smax(smax(d * .9 - q * .7, y - top, .9), -(g + q * .45), .7); }
      const w = W * (1.05 - .16 * t), end = 5.2 * (1.1 - .3 * t) - s.bite * 2 * cut(y) - r * r * .035, d = smax(smax(Math.abs(r) - w, f - end, 2.4), -20 - f, 1), taper = lerp(1, .42, sm(5, -6.5, f)), a = Math.hypot(r / (hole.w * taper), Math.max(0, y - hole.y) / (hole.h * taper)) - 1, g = Math.max(a * hole.w * taper * .8, -7.5 - f); return smax(smax(d * .9 - q * .7, y - s.top - .5 * noise(x / 3, 5, z / 3, N), 1), -(g + q * .4), .6);
    }
    const d = (x, y, z) => { const a = x - s.x, b = z - s.z; return local(a * c + b * e, -a * e + b * c, y, x, z); }, F = s.kind === 'stack' ? [-W * 2, W * 2] : s.kind === 'arch' ? [-21.5, L * 1.1 + 2.5] : [-21.5, 8.5], R_ = s.kind === 'stack' ? W * 2 : s.kind === 'arch' ? W * .8 + 4 : W * 1.1 + 3;
    return { d, local, base, hole, F, R: R_, c, e, reach: Math.max(-F[0], F[1], R_) + 1.5 };
  }

  const ROCK = { grey: [.64, .60, .54], dark: [.43, .41, .39], red: [.66, .36, .24], pale: [.76, .50, .36], weed: [.17, .15, .07], barnacle: [.62, .61, .56], turf: [.30, .40, .15] };
  /** Its surface, by surface nets on a grid of `cell` m. */
  function mesh(s, cell) {
    const q = cell || .62, S = shape(s), y0 = S.base, nf = Math.ceil((S.F[1] - S.F[0]) / q) + 1, nr = Math.ceil(2 * S.R / q) + 1, ny = Math.ceil((s.top + 2.2 - y0) / q) + 1, V = new Float32Array(nf * nr * ny), at = (i, j, k) => (k * nr + j) * nf + i, P = [], cellOf = new Int32Array(nf * nr * ny).fill(-1);
    const world = (f, r) => [s.x + f * S.c - r * S.e, s.z + f * S.e + r * S.c], D = (f, r, y) => { const w = world(f, r); return S.local(f, r, y, w[0], w[1]); };
    for (let k = 0; k < ny; k++) for (let j = 0; j < nr; j++) for (let i = 0; i < nf; i++) V[at(i, j, k)] = D(S.F[0] + i * q, -S.R + j * q, y0 + k * q);
    const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], e = new Float32Array(8);
    for (let k = 0; k < ny - 1; k++) for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nf - 1; i++) { let m = 0; for (let b = 0; b < 8; b++) { e[b] = V[at(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))]; if (e[b] < 0) m |= 1 << b; } if (!m || m === 255) continue; let x = 0, y = 0, z = 0, c = 0; for (const [a, b] of E) { if ((e[a] < 0) === (e[b] < 0)) continue; const t = e[a] / (e[a] - e[b]); x += (a & 1) + t * ((b & 1) - (a & 1)); y += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++; } cellOf[at(i, j, k)] = P.length; P.push([S.F[0] + (i + x / c) * q, -S.R + (j + y / c) * q, y0 + (k + z / c) * q]); }
    const G = P.map(([f, r, y]) => { const h = .22, a = D(f + h, r, y) - D(f - h, r, y), b = D(f, r + h, y) - D(f, r - h, y), c = D(f, r, y + h) - D(f, r, y - h), l = Math.hypot(a, b, c) || 1; return [(a * S.c - b * S.e) / l, c / l, (a * S.e + b * S.c) / l]; }), T = []; // the normals, in the world
    const face = (a, b, c, d, turn) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (turn) T.push(a, b, c, a, c, d); else T.push(a, c, b, a, d, c); };
    for (let k = 1; k < ny - 1; k++) for (let j = 1; j < nr - 1; j++) for (let i = 1; i < nf - 1; i++) { const o = at(i, j, k), a = V[o] < 0; if (a !== V[at(i + 1, j, k)] < 0) face(cellOf[at(i, j - 1, k - 1)], cellOf[at(i, j, k - 1)], cellOf[o], cellOf[at(i, j - 1, k)], !a); if (a !== V[at(i, j + 1, k)] < 0) face(cellOf[at(i - 1, j, k - 1)], cellOf[at(i - 1, j, k)], cellOf[o], cellOf[at(i, j, k - 1)], !a); if (a !== V[at(i, j, k + 1)] < 0) face(cellOf[at(i - 1, j - 1, k)], cellOf[at(i, j - 1, k)], cellOf[o], cellOf[at(i - 1, j, k)], !a); }
    const v = new Float32Array(T.length * 9), red = s.red, tone = (p, n) => { const [f, r, y] = p, w = world(f, r), b = .5 + .5 * noise(w[0] / 2.2, y / .7, w[1] / 2.2, s.seed + 3), g = noise(w[0] / 9, y / 1.6, w[1] / 9, s.seed + 5) * .5 + .5; let c = red ? ROCK.red.map((q_, i) => lerp(q_, ROCK.pale[i], b * .6)) : ROCK.grey.map((q_, i) => lerp(q_, ROCK.dark[i], b * .7)); c = c.map((q_) => q_ * (.82 + .3 * g)); const mix = (to, k) => { c = c.map((q_, i) => lerp(q_, to[i], clamp(k, 0, 1))); }; const up = y - s.hat * .5;
      mix(ROCK.barnacle, .35 * sm(.9, .1, Math.abs(up - .2)) * b); mix(ROCK.weed, .8 * sm(.25, -.5, up + .5 * (g - .5)) * (.45 + .55 * sm(-.2, .5, n[1] + .5))); if (s.turf) mix(ROCK.turf, sm(.72, .9, n[1]) * sm(s.top - 2.6, s.top - 1.1, y)); return c; };
    const C = P.map((p, i) => tone(p, G[i])); T.forEach((i, o) => { const p = P[i], w = world(p[0], p[1]); v.set([w[0] - s.x, p[2], w[1] - s.z, ...G[i], ...C[i]], o * 9); }); return { v, count: T.length };
  }

  const made = new WeakMap(), solid = (s) => { let S = made.get(s); if (!S) made.set(s, S = shape(s)); return S; };
  function touch(list, x, z, r, y) {
    let best = null; for (const s of list || []) { const S = solid(s); if (Math.hypot(x - s.x, z - s.z) > S.reach + r || y > s.top + 1) continue; for (const h of [.5, 1.4]) { const d = S.d(x, y + h, z); if (d >= r) continue; const g = .25, a = S.d(x + g, y + h, z) - S.d(x - g, y + h, z), b = S.d(x, y + h, z + g) - S.d(x, y + h, z - g), l = Math.hypot(a, b) || 1; if (!best || r - d > best.depth) best = { nx: a / l, nz: b / l, depth: r - d }; } } return best;
  }
  /** The rocks of a region with a coast, added to what stands on it already (explore.js things: fixed parts in the prop layout, `stride` floats to a vertex). */
  function dress(g, stride) {
    const L = g.coast && g.coast.rocks; if (!L || !L.length || g.coast.dressed) return g; g.coast.dressed = true; const M = L.map((s) => mesh(s, L.length > 8 ? .7 : .62).v), was = g.things, old = was && was.fixed || new Float32Array(0), out = new Float32Array(old.length + M.reduce((a, v) => a + v.length / 9, 0) * stride); out.set(old); let o = old.length;
    M.forEach((v, q) => { const s = L[q]; for (let i = 0; i < v.length; i += 9, o += stride) { out[o] = v[i] + s.x; out[o + 1] = v[i + 1]; out[o + 2] = v[i + 2] + s.z; for (let c = 0; c < 3; c++) { out[o + 3 + c] = v[i + 6 + c]; out[o + 6 + c] = v[i + 3 + c]; } } });
    g.things = was ? { ...was, fixed: out } : { fixed: out, count: 0, turn() {} }; return g;
  }
  /** What moves on the surface of a region (islandtravel.js surface()) runs into them. */
  function stand(surface, g) { const L = g.coast && g.coast.rocks; if (!L || !L.length) return; const was = surface.solids; surface.solids = (x, z, r, y) => was && was(x, z, r, y) || touch(L, x, z, r, y === undefined ? surface.sample(x, z).y : y); }
  return { sites, shape, mesh, touch, dress, stand, MOST };
});
