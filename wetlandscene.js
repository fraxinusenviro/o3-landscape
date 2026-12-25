/* OZONE LANDSCAPE — Wetland Scene (wetlandscene.js): a finished wetland to play with, as a tool of its own on Home.
 *
 * The Scene Editor starts from an empty site and asks for every plant. This starts from a PLACE — a cattail marsh, a beaver pond —
 * and three controls that act on the whole of it: Water (the level, and the plant bands move with it), Wildness (neat bands →
 * ragged edges, patches and strays) and Openness (closed stands → open water), with Shuffle for another one of the same kind.
 *
 * HOW A PLACE IS MADE
 *   GROUND    one operation of Studio's design surface (sculpt.js register: type 'wetland'), worked out from the template, the
 *             seed and the lodges, over an empty flat site. It is kept, replayed and exported like any other earthwork, and
 *             sculpting done later in the Scene Editor lies on top of it.
 *   WATER     the scene's own water (sceneland.js, project.meta.land): one pond at a level of its own, and for the beaver pond
 *             the stream above it and below its dam. water.js draws it.
 *   PLANTS    ZONES: each is a range of water depth in metres (negative: height above the water), a mix of species and a spacing.
 *             plan() walks a fixed jittered lattice, reads the depth at each point and takes the zone's species there, so the
 *             same settings give the same plants and moving the water moves the bands, not every plant.
 *   KEPT      only the settings (project.meta.wetland), never the automatic plants. They are laid over the site's forest by
 *             app.js placedLists (window.wetlandLayer). What is put down by hand is an ordinary scene object (S.placed), so no
 *             slider and no shuffle ever moves it.
 *
 * It illustrates; it predicts nothing. The water stands where it is put (no water balance, no soils), and the depth ranges below
 * are plausible for Atlantic Canada, written to be checked and changed, not measured.
 *
 * The first part is a pure core (no DOM), tested in test/wetlandscene.test.js; a game page gets that alone. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneWetlandCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (v !== '' && v != null && Number.isFinite(+v) ? +v : d), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* Noise: pure arithmetic on whole numbers, so a place is the same in every browser. */
  const hash = (i, j, s) => { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const noise = (x, z, s) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), a), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b) * 2 - 1; };
  /** Three octaves, about −1…1. */
  const fbm = (x, z, s) => (noise(x, z, s) + 0.5 * noise(x * 2.03 + 11.7, z * 2.03 - 5.3, s + 17) + 0.25 * noise(x * 4.1 - 3.1, z * 4.1 + 8.9, s + 31)) / 1.45;

  /* ------------------------------------------------------------------------------------------------ the plant zones */
  /* depth: [shallow edge, deep edge], metres of water over the ground; a negative depth is ground that high above the water.
   * mix: [item, weight, least and greatest height (m)] — a species of the plant library (lib_…) or of the forest.
   * cover: the share of the lattice's points that take a plant. The herbs' lattice is 1.1 m, the shrubs' 4.6 m, the trees' 4.4 m. */
  const Z = {
    lily: { name: 'Pond-lily', depth: [0.45, 1.5], cover: 0.55, patch: 9, clump: 0.5, wet: true, mix: [['lib_nuphar_variegata_a', 1, 0.17, 0.24], ['lib_nuphar_variegata_b', 1, 0.16, 0.22]] },
    bulrush: { name: 'Bulrush', depth: [0.34, 0.8], cover: 0.5, patch: 10, clump: 0.35, wet: true, mix: [['lib_schoenoplectus_tabernaemontani_a', 1, 1.6, 2.1], ['lib_schoenoplectus_tabernaemontani_b', 1, 1.4, 1.8]] },
    cattail: { name: 'Cattail', depth: [-0.04, 0.46], cover: 0.97, patch: 12, clump: 0, wet: true, mix: [['lib_cattail_cards', 1, 1.5, 2.4]] },
    sedge: { name: 'Sedge and rush', depth: [-0.26, 0.05], cover: 0.8, patch: 6, clump: 0, mix: [['lib_wet_tussock', 3, 0.5, 0.85], ['lib_scirpus_microcarpus', 2, 0.7, 1.3], ['lib_carex_lasiocarpa', 1.6, 0.5, 1], ['lib_juncus_effusus', 1.6, 0.6, 1.1]] },
    pondsedge: { name: 'Pond-edge sedge', depth: [-0.2, 0.24], cover: 0.85, patch: 6, clump: 0.1, mix: [['lib_wet_tussock', 3, 0.5, 0.85], ['lib_scirpus_microcarpus', 2, 0.8, 1.4], ['lib_juncus_effusus', 1.4, 0.6, 1.1], ['lib_cattail_cards', 0.8, 1.4, 2.1]] },
    meadow: { name: 'Wet meadow', depth: [-0.72, -0.18], cover: 0.5, patch: 8, clump: 0.1, mix: [['lib_calamagrostis_canadensis', 3, 0.8, 1.5], ['lib_scirpus_cyperinus', 1.6, 0.9, 1.7], ['lib_juncus_effusus', 1, 0.6, 1.1], ['lib_osmunda_spectabilis_b', 0.5, 0.9, 1.1]] },
    floor: { name: 'Woodland floor', depth: [-9, -0.72], cover: 0.09, patch: 9, clump: 0.3, mix: [['tallfern', 2, 0.7, 1.2], ['fern', 3, 0.45, 0.9]] },
    thicket: { name: 'Shrub thicket', depth: [-1.25, -0.28], cover: 0.62, patch: 15, clump: 0.3, mix: [['alder', 5, 2.4, 4.4], ['lib_ilex_verticillata_a', 1, 1.3, 1.9], ['lib_cornus_sericea_b', 1, 1.6, 1.9], ['lib_myrica_gale_a', 0.8, 1.2, 1.5]] },
    swampwood: { name: 'Swamp trees', depth: [-1.7, -0.75], cover: 0.4, patch: 20, clump: 0.2, mix: [['redmaple', 3, 8, 14], ['tamarack', 1.6, 8, 14], ['bspruce', 1.6, 6, 12]] },
    upland: { name: 'Upland woods', depth: [-20, -1.6], cover: 0.6, patch: 26, clump: 0, mix: [['spruce', 3, 10, 17], ['fir', 2, 7, 14], ['redmaple', 1.6, 10, 16], ['wbirch', 1.2, 9, 15]] },
    drowned: { name: 'Drowned trees', depth: [0.12, 1.6], cover: 0.4, patch: 18, clump: 0.3, wet: true, mix: [['snag', 1, 4, 11]] },
  };
  const TEMPLATES = {
    marsh: { name: 'Cattail marsh', about: 'A shallow bowl: open pools in the middle, cattails standing in the shallows, then sedge, meadow and alder.', water: [-0.9, 0.5], wild: 0.5, open: 0.4, herbs: ['lily', 'bulrush', 'cattail', 'sedge', 'meadow', 'floor'], shrubs: ['thicket'], trees: ['swampwood', 'upland'], view: { yaw: 0.6, pitch: -0.24, dist: 74, x: 4, z: 6 } },
    pond: { name: 'Beaver pond', about: 'A stream held back by a dam of sticks: a lodge, drowned trees and lilies, with sedge crowding the banks.', water: [-1.4, 0.22], wild: 0.65, open: 0.55, herbs: ['lily', 'pondsedge', 'meadow', 'floor'], shrubs: ['thicket'], trees: ['drowned', 'swampwood', 'upland'], lodge: true, view: { yaw: 0.45, pitch: -0.26, dist: 70, x: 0, z: 22 } },
  };
  const DETAIL = { light: { herbs: 3200, shrubs: 150, trees: 230 }, full: { herbs: 7000, shrubs: 300, trees: 420 } };
  const SPACE = { herbs: 1.1, shrubs: 4.6, trees: 4.4 }, BASE_R = 125, MAX_OFF = 80, MAX_LODGES = 6;

  /** Settings made whole. water: metres above (or below) the place's ordinary level; wild, open: 0…1; off: spots kept clear [[x, z, r]];
   *  lodges: null (the template's own) or [[x, z]]. */
  function norm(o) {
    o = o && typeof o === 'object' ? o : {}; const template = TEMPLATES[o.template] ? o.template : 'marsh', T = TEMPLATES[template], r2 = (v) => Math.round(v * 100) / 100;
    const pts = (l, n, max) => (Array.isArray(l) ? l : []).filter((p) => Array.isArray(p) && p.length >= n && p.slice(0, n).every((v) => Number.isFinite(+v))).slice(-max).map((p) => p.slice(0, n).map((v) => r2(+v)));
    return { v: 1, template, seed: (Math.abs(Math.round(num(o.seed, 1))) || 1) % 1000000 || 1, water: r2(clamp(num(o.water, 0), T.water[0], T.water[1])), wild: r2(clamp(num(o.wild, T.wild), 0, 1)), open: r2(clamp(num(o.open, T.open), 0, 1)),
      off: pts(o.off, 3, MAX_OFF).map((p) => [p[0], p[1], clamp(p[2], 1, 30)]), lodges: Array.isArray(o.lodges) ? pts(o.lodges, 2, MAX_LODGES) : null };
  }

  /* ------------------------------------------------------------------------------------------------ the ground */
  const curve = (pts) => (u) => { if (u <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], sstep(pts[i - 1][0], pts[i][0], u)); const a = pts[pts.length - 2], b = pts[pts.length - 1]; return b[1] + (u - b[0]) * (b[1] - a[1]) / (b[0] - a[0]) * 0.5; };
  const BOWL = curve([[0, -1.3], [0.26, -1.05], [0.42, -0.6], [0.66, -0.3], [0.86, -0.1], [0.98, 0.12], [1.12, 0.42], [1.4, 1.3], [1.95, 2.5]]);
  /**
   * A place's shape, in metres from the site's own flat ground, whose height is the ordinary water level.
   * → { h(x, z): ground, level(x, z, water): the water level that a point's plants feel, pond: [x, z] a point always under it,
   *     streams: [{ pts, width, depth }], dam: [[x, z]…] | null, lodges: [[x, z, top]], cover: the lowest ground of the pond }
   */
  function place(s, size) {
    s = norm(s); const k = (num(size, 250) / 2) / BASE_R, sd = s.seed * 13 + 7, U = (v) => v / k; let base, level, pond, streams = [], dam = null, own = [];
    if (s.template === 'pond') {
      const zd = 50, axis = (z) => 13 * noise(z / 62, 0.5, sd) + 4 * noise(z / 23, 7.5, sd + 3), a0 = axis(zd);
      const floor = (z) => (z <= zd ? -1.9 + (zd - z) * 0.0168 : -2 - (z - zd) * 0.013), half = (z) => 33 + 8 * noise(z / 48, 3.5, sd + 5);
      const line = (x) => zd - 0.0055 * (x - a0) * (x - a0) + 1.6 * noise(x / 9, 2.5, sd + 9), crest = (x) => 0.36 + 0.07 * noise(x / 4, 9.5, sd + 11);
      base = (X, Zz) => {
        const x = U(X), z = U(Zz), c = axis(z), v = Math.abs(x - c + 3 * fbm(x / 21, z / 21, sd + 21)), t = v / half(z), rise = t < 1.15 ? 2.9 * t * t : 3.84 + (t - 1.15) * 2.4;
        const inPond = z < zd && floor(z) < 0.02, bank = Math.abs(x - c); let h = floor(z) + rise + 0.13 * fbm(x / 8, z / 8, sd + 23) + (t > 1 ? 0.5 * fbm(x / 34, z / 34, sd + 25) * Math.min(1, t - 1) : 0);
        h -= inPond ? 0.35 * Math.exp(-(bank * bank) / 6) : 0.5 * (1 - sstep(0.75, 2.1, bank)); // the stream's old bed under the pond; its channel elsewhere
        const dz = Math.abs(z - line(x)); if (Math.abs(x - a0) < 52 && dz < 7) h = Math.max(h, crest(x) - Math.max(0, dz - 1.2) * 0.62); return h; };
      level = (X, Zz, water) => { const x = U(X), z = U(Zz), run = floor(z) - 0.2; return z > line(x) ? run : Math.max(water, run); };
      const track = (z0, z1) => { const p = []; for (let i = 0; i <= 24; i++) { const z = lerp(z0, z1, i / 24); p.push([+(axis(z) * k).toFixed(2), +(z * k).toFixed(2)]); } return p; };
      streams = [{ pts: track(-BASE_R + 1, -61), width: 1.6, depth: 0.5 }, { pts: track(zd + 5, BASE_R - 1), width: 1.6, depth: 0.5 }];
      pond = [axis(zd - 12) * k, (zd - 12) * k]; dam = []; for (let x = a0 - 50; x <= a0 + 50; x += 0.5) if (floor(line(x)) + 2.9 * Math.pow(Math.min(1.15, Math.abs(x - axis(line(x))) / half(line(x))), 2) < crest(x) + 0.1) dam.push([x * k, line(x) * k]);
      own = [[(axis(14) + 9) * k, 14 * k]];
    } else {
      base = (X, Zz) => { const x = U(X), z = U(Zz), r = Math.hypot(x / 1.14, z) + 13 * fbm(x / 36, z / 36, sd) + 3 * fbm(x / 11, z / 11, sd + 2), u = r / 54, shelf = sstep(0.3, 0.5, u) * (1 - sstep(0.85, 1.05, u));
        return BOWL(u) + shelf * (0.1 * fbm(x / 6, z / 6, sd + 4) - 0.5 * sstep(0.18, 0.5, fbm(x / 15, z / 15, sd + 6))) + sstep(1, 1.5, u) * 0.55 * fbm(x / 30, z / 30, sd + 8); };
      level = (x, z, water) => water; pond = [0, 0]; let lo = Infinity; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const h = base(i * 3 * k, j * 3 * k); if (h < lo) { lo = h; pond = [i * 3 * k, j * 3 * k]; } }
    }
    const lodges = (s.lodges || (TEMPLATES[s.template].lodge ? own : [])).map(([x, z]) => [x, z, Math.max(0, base(x, z)) + 1.55]);
    const h = (x, z) => { let y = base(x, z); for (const [a, b, top] of lodges) { const d = Math.hypot(x - a, z - b); if (d < 5.5) y = Math.max(y, top - 1.75 * Math.pow(d / 3.3, 1.7)); } return y; };
    return { s, h, level, pond: pond.map((v) => +v.toFixed(2)), streams, dam, lodges };
  }
  /** The ground as one operation of sculpt.js over the whole square; `cell` keeps its corners a cell inside. */
  function op(s, width, depth, cell) {
    s = norm(s); const a = width / 2 - (cell || 1), b = depth / 2 - (cell || 1);
    return { type: 'wetland', pts: [[-a, -b], [a, -b], [a, b], [-a, b]], params: { template: s.template, seed: s.seed, ...(s.lodges ? { lodges: s.lodges } : {}) }, visual: true };
  }
  /** What sculpt.js calls to carry that operation out: the shape added to the ground it is given. */
  function evaluate(G, cur, o) {
    const P = place(o.params, Math.min((G.w - 1) * G.cx, (G.h - 1) * G.cz)), out = new Float32Array(G.w * G.h);
    for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) out[j * G.w + i] = cur[j * G.w + i] + P.h((i - (G.w - 1) / 2) * G.cx, (j - (G.h - 1) / 2) * G.cz);
    return { box: [0, 0, G.w - 1, G.h - 1], out, warnings: [], meta: { template: P.s.template, seed: P.s.seed } };
  }
  /** The operations with the wetland's ground first, in place of any other. */
  const withOp = (ops, o) => [o, ...(ops || []).filter((x) => x && x.type !== 'wetland')];
  /** The scene's water (sceneland.js normLand) for these settings: `sea` is the site's flat ground, a true height. Ponds and streams drawn by hand are kept. */
  function land(s, size, sea, was) {
    const P = place(s, size), w = was || {}, mine = (q) => /^wet/.test(String(q && q.id));
    return { gw: w.gw == null ? null : w.gw, ponds: [{ id: 'wet', x: P.pond[0], z: P.pond[1], level: +(sea + P.s.water).toFixed(3) }, ...(w.ponds || []).filter((q) => !mine(q))], streams: [...P.streams.map((t, i) => ({ id: 'wet' + (i + 1), ...t })), ...(w.streams || []).filter((q) => !mine(q))] };
  }

  /* ------------------------------------------------------------------------------------------------ the plants */
  /** The depth a zone is read at: the true one, wandering by up to a third of a metre with the wildness, so bands lose their ruled edges. */
  const felt = (d, x, z, s) => d + s.wild * (0.34 * fbm(x / 8.5, z / 8.5, s.seed + 101) + 0.1 * noise(x / 1.7, z / 1.7, s.seed + 103)) * (d < -0.8 ? 0.5 : 1);
  /** Is a stand open here (openness)? Water plants give way in patches: none at 0, all but wisps at 1. */
  const opened = (d, x, z, s) => s.open > 0 && 0.5 + 0.62 * fbm(x / 13, z / 13, s.seed + 107) + 0.1 * noise(x / 2.1, z / 2.1, s.seed + 109) - 0.35 * clamp(d - 0.25, -0.3, 0.6) < s.open * 1.12 - 0.08;
  const zoneAt = (ids, d) => { let hit = null, best = Infinity; for (const id of ids) { const q = Z[id].depth; if (d < q[0] || d > q[1]) continue; const w = q[1] - q[0]; if (w < best) { best = w; hit = id; } } return hit; };
  /**
   * The automatic plants. o: { size, ground(x, z) → metres from the site's flat ground (left out: the template's own), detail: 'light' | 'full' }
   * → { items: [{ item, x, z, scale, yaw, c1, c2, lean, zone, float }], counts: { zone: n }, total }. The same settings give the same list.
   */
  function plan(s, o) {
    s = norm(s); o = o || {}; const size = num(o.size, 250), P = o.place || place(s, size), ground = o.ground || P.h, T = TEMPLATES[s.template], cap = DETAIL[o.detail] || DETAIL.light, items = [], counts = {}, half = size / 2 - 1.5;
    const off = (x, z, m) => s.off.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2] + m) || P.lodges.some((q) => Math.hypot(x - q[0], z - q[1]) < 4.2 + m), damNear = (x, z, m) => !!P.dam && P.dam.some((q, i) => i % 4 === 0 && Math.abs(q[0] - x) < m && Math.abs(q[1] - z) < m);
    const course = (x, z) => P.streams.some((t) => t.pts.some((q, i) => { if (!i) return false; const a = t.pts[i - 1], dx = q[0] - a[0], dz = q[1] - a[1], u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z) < 1.3; }));
    ['herbs', 'shrubs', 'trees'].forEach((layer, li) => {
      const step = SPACE[layer], n = Math.floor(half / step), sd = s.seed * 7 + li * 1009, found = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = (i + (hash(i, j, sd) - 0.5) * 0.92) * step, z = (j + (hash(i, j, sd + 1) - 0.5) * 0.92) * step; if (Math.abs(x) > half || Math.abs(z) > half) continue;
        const y = ground(x, z), d = P.level(x, z, s.water) - y; let f = felt(d, x, z, s); if (hash(i, j, sd + 2) < s.wild * 0.07) f += (hash(i, j, sd + 3) - 0.5) * 0.9; // a stray, out of its band
        const id = zoneAt(T[layer], f); if (!id) continue; const q = Z[id];
        if (q.wet ? d < q.depth[0] - 0.35 : d > 0.3 || (layer !== 'herbs' && d > -0.1)) continue; // however wild: no lily on the bank, no alder in the pond
        if (hash(i, j, sd + 4) >= q.cover * (q.clump ? clamp(1.2 + 2.2 * (fbm(x / q.patch, z / q.patch, s.seed + 211 + li) - (q.clump - 0.4)), 0.06, 1.5) : 1)) continue;
        if (d > -0.05 && layer === 'herbs' && opened(d, x, z, s)) continue; if (off(x, z, layer === 'trees' ? 1 : 0.2) || damNear(x, z, layer === 'herbs' ? 1.2 : 3) || (layer !== 'herbs' || !q.wet) && course(x, z)) continue;
        // which species: the mix's own weights, gathered into patches of one kind as the place gets wilder
        let tot = 0; const w = q.mix.map((m, a) => { const g = m[1] * lerp(1, Math.pow(clamp(0.5 + 0.9 * noise(x / q.patch + a * 19.3, z / q.patch - a * 7.7, s.seed + 307), 0.02, 1), 3) * 5, s.wild); tot += g; return g; }); let r = hash(i, j, sd + 5) * tot, a = 0; while (a < w.length - 1 && (r -= w[a]) > 0) a++;
        const m = q.mix[a]; found.push({ item: m[0], x: +x.toFixed(2), z: +z.toFixed(2), scale: +lerp(m[2], m[3], hash(i, j, sd + 6)).toFixed(2), yaw: +(hash(i, j, sd + 7) * TAU).toFixed(2), c1: hash(i, j, sd + 8), c2: hash(i, j, sd + 9), lean: id === 'drowned' ? 0.02 + 0.08 * hash(i, j, sd + 11) : 0, zone: id, float: id === 'lily', k: hash(i, j, sd + 10) });
      }
      // over the limit: thinned evenly, always the same plants first
      // (the woodland floor's ferns go before anything of the wetland)
      const keep = found.length > cap[layer] ? (found.sort((a, b) => (a.zone === 'floor') - (b.zone === 'floor') || a.k - b.k), found.slice(0, cap[layer])) : found; for (const t of keep) { delete t.k; counts[t.zone] = (counts[t.zone] || 0) + 1; items.push(t); }
    });
    const stick = (x, z, len, yaw, n, up) => items.push({ item: 'log', x: +x.toFixed(2), z: +z.toFixed(2), scale: +len.toFixed(2), yaw, c1: hash(n, 1, s.seed), c2: hash(n, 2, s.seed), lean: 0, up: +(up || 0).toFixed(2), zone: 'wood', float: false }); let n = 0;
    // the dam: a heap along the crest, and rows down its outer face, since a log lies level and the face is steep
    if (P.dam) P.dam.forEach((q, i) => { for (let a = 0; a < 3; a++) { const u = (hash(i, a, s.seed + 401) - 0.45) * 3; stick(q[0] + (hash(i, a, s.seed + 402) - 0.5), q[1] + u, 2 + 2.8 * hash(i, a, s.seed + 403), (hash(i, a, s.seed + 404) - 0.5) * 1.1 + (hash(i, a, s.seed + 405) < 0.25 ? 1.4 : 0), n++, 0.02 + 0.16 * hash(i, a, s.seed + 406)); }
      if (hash(i, 9, s.seed + 407) < 0.75) for (let a = 0; a < 3; a++) stick(q[0] + hash(i, a, s.seed + 408) - 0.5, q[1] + 1.5 + 1.5 * a + 1.2 * hash(i, a, s.seed + 409), 1.8 + 2.4 * hash(i, a, s.seed + 410), (hash(i, a, s.seed + 416) - 0.5) * 0.9, n++, 0.03 + 0.1 * hash(i, a, s.seed + 417)); });
    P.lodges.forEach((q, l) => { for (let i = 0; i < 130; i++) { const a = hash(i, l, s.seed + 411) * TAU, r = 0.2 + 3.5 * Math.sqrt(hash(i, l, s.seed + 412)); stick(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r, 1.8 + 2.4 * hash(i, l, s.seed + 413), a + Math.PI / 2 + (hash(i, l, s.seed + 414) - 0.5) * 1.6, n++, 0.03 + 0.24 * hash(i, l, s.seed + 415)); } });
    counts.wood = n; return { items, counts, total: items.length, place: P };
  }

  /* ------------------------------------------------------------------------------------------------ the ground's cover, and the measures */
  /** What covers the ground at a depth: an index into COVERS (the land model's stands: a surface, and the grass that stands on it). */
  const COVERS = [
    { id: 'bed', label: 'Pond bed', cls: 'bog', tex: { mud: 0.45, peat: 0.55 }, grass: null },
    { id: 'mud', label: 'Drawn-down mud', cls: 'bog', tex: { mud: 0.85, peat: 0.15 }, grass: ['sedge', 0.12] },
    { id: 'sedge', label: 'Sedge', cls: 'meadow', tex: { peat: 0.5, field: 0.5 }, grass: ['sedge', 0.95] },
    { id: 'meadow', label: 'Wet meadow', cls: 'meadow', tex: { field: 0.85, peat: 0.15 }, grass: ['sedge', 0.75] },
    { id: 'edge', label: 'Shrub edge', cls: 'brush', tex: { brush: 0.6, floor: 0.4 }, grass: ['meadow', 0.4] },
    { id: 'wood', label: 'Woods', cls: 'forest', tex: { floor: 0.7, brush: 0.3 }, grass: ['meadow', 0.3] },
    { id: 'sticks', label: 'Beaver work', cls: 'harvest', tex: { slash: 0.6, mud: 0.4 }, grass: null }, // a dam's crest, a lodge
  ];
  /** Is a point on a lodge or on the dam? */
  const built = (P, x, z, m) => P.lodges.some((q) => Math.hypot(x - q[0], z - q[1]) < 4 + (m || 0)) || !!P.dam && P.dam.some((q) => Math.abs(q[0] - x) < 0.8 && z - q[1] > -2.2 - (m || 0) && z - q[1] < 5.5 + (m || 0));
  const coverAt = (d, y, x, z, s) => { const f = felt(d, x, z, s); if (d > 0.02) return 0; if (y < -0.42 && s.water < -0.15) return 1; return f > -0.26 ? 2 : f > -0.72 ? 3 : f > -1.35 ? 4 : 5; };
  /** The cover as an n × n raster (row 0 at −z), each cell an index into COVERS. */
  function covers(s, n, size, ground, P) {
    s = norm(s); P = P || place(s, size); ground = ground || P.h; const out = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * size, z = ((j + 0.5) / n - 0.5) * size, y = ground(x, z); out[j * n + i] = built(P, x, z, 0.4) ? 6 : coverAt(P.level(x, z, s.water) - y, y, x, z, s); }
    return out;
  }
  /** Measures in true metres, for the panel (and for designs, later): { waterM2, openM2, deepest, bands: { bed, sedge, … m² } }. */
  function measure(s, size, ground, P) {
    s = norm(s); P = P || place(s, size); ground = ground || P.h; const step = 1.5, n = Math.floor(size / step), a = step * step, out = { waterM2: 0, openM2: 0, deepest: 0, bands: {} };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * step - size / 2, z = (j + 0.5) * step - size / 2, y = ground(x, z), d = P.level(x, z, s.water) - y, c = COVERS[coverAt(d, y, x, z, s)].id; out.bands[c] = (out.bands[c] || 0) + a;
      if (d > 0 && P.level(x, z, s.water) === s.water) { out.waterM2 += a; if (d > out.deepest) out.deepest = d; if (d > 0.8 || opened(d, x, z, s)) out.openM2 += a; } }
    return out;
  }
  const waterText = (w) => (Math.abs(w) < 0.005 ? 'Usual level' : `${Math.round(Math.abs(w) * 100)} cm ${w > 0 ? 'higher' : 'lower'}`);
  const area = (m2) => (m2 >= 10000 ? (m2 / 10000).toFixed(2) + ' ha' : Math.round(m2 / 10) * 10 + ' m²');
  /** A new seed, not the one given. */
  const reseed = (seed, rand) => { let v; do v = 1 + Math.floor((rand ? rand() : Math.random()) * 999983); while (v === seed); return v; };
  const isWetland = (p) => !!(p && p.meta && typeof p.meta === 'object' && p.meta.wetland);
  return { ZONES: Z, TEMPLATES, DETAIL, COVERS, SPACE, norm, place, op, evaluate, withOp, land, plan, covers, measure, waterText, area, reseed, isWetland, felt, opened, zoneAt };
});

// The ground's operation is known wherever a project can be opened, or a wetland's basin would be missing from it.
if (typeof window !== 'undefined' && window.HRDEMSculpt && window.HRDEMSculpt.register && window.OzoneWetlandCore) window.HRDEMSculpt.register('wetland', { kind: 'polygon', label: 'Wetland basin', evaluate: window.OzoneWetlandCore.evaluate, ownSinks: true });

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneWetlandCore && window.OzoneShell && !document.documentElement.dataset.kiosk && !window.OZONE_GAME) (function () {
  'use strict';
  const C = window.OzoneWetlandCore, SH = window.OzoneShell, SO = () => window.OzoneScene || null, SE = () => window.OzoneSceneEditor || null, PJ = () => window.Project || null, EW = () => window.Earthworks || null, TE = () => window.TerrainExplorer || {};
  const $ = (id) => document.getElementById(id), toast = (m) => (typeof showToast === 'function' ? showToast(m) : console.log(m));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  function el(tag, attrs, ...kids) { const n = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v; else if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) n.append(c); return n; }
  const I = (d, n) => `<svg viewBox="0 0 24 24" width="${n || 18}" height="${n || 18}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/>',
    orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/>', walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M12 8l-2 6 4 3v5M10 14l-3 7M12 9l5 3"/>', save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>', tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', places: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>', chev: '<path d="M6 9l6 6 6-6"/>' };
  const W = { on: false, want: null, set: null, key: '', plan: null, place: null, cover: null, coverSig: '', touchAt: 0, tool: 'look', hand: 0, hist: [], redo: [], pending: null, earthRev: -1, land: null, landSrc: null, landSig: '', timers: {}, detail: lsGet('ozone.wetland.detail') || (matchMedia('(pointer:coarse)').matches ? 'light' : 'full'), shut: false };
  // Put down by hand: an asset of the Scene Designer (sceneobjects.js), or a lodge, which is part of the ground.
  const HAND = [{ name: 'Cattails', asset: 'lib:cattail_cards' }, { name: 'Tussock sedge', asset: 'lib:wet_tussock' }, { name: 'Bulrush', asset: 'lib:schoenoplectus_tabernaemontani_a' }, { name: 'Pond-lily', asset: 'lib:nuphar_variegata_a' }, { name: 'Alder', asset: 'alder' }, { name: 'Tamarack', asset: 'tree:tamarack' },
    { name: 'Dead tree', asset: 'snag' }, { name: 'Fallen log', asset: 'log' }, { name: 'Boulder', asset: 'rock' }, { name: 'Beaver lodge', lodge: true }];
  const LIGHTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['golden', 'Golden'], ['overcast', 'Overcast'], ['fog', 'Mist'], ['blue', 'Dusk']];

  /* ---------------------------------------------------------------- the settings, kept with the project */
  const project = () => { const P = PJ(); return P && P.current ? P.current() : null; };
  const siteSize = () => (typeof S !== 'undefined' ? Math.min(S.width, S.depth) : 250);
  const sea = () => { const E = EW(), st = E && E.state; return st && st.source && st.source.length ? st.source[st.source.length >> 1] : 20; }; // an empty site is flat: any cell is its height
  const ground = () => { const y = sea(); return typeof rawHeightAt === 'function' ? (x, z) => rawHeightAt(x, z) - y : undefined; };
  function store() { const p = project(), P = PJ(); if (!p || !W.set) return; p.meta = { ...(p.meta || {}), wetland: W.set, land: C.land(W.set, siteSize(), sea(), p.meta && p.meta.land) }; if (!p.meta.editor) p.meta.editor = 'wetland'; P.touch(true); } // quietly: a project's change event empties the scene objects' undo (sceneobjects.js)

  /* ---------------------------------------------------------------- what follows from them: ground, water, plants, cover */
  /** Work the wetland out again. what: { ground, water, plants }; the ground's cover and grass follow when the hand rests. */
  function rework(what) {
    if (!W.set) return; const size = siteSize(); W.place = C.place(W.set, size);
    if (what.ground) { const E = EW(); if (E && E.setOps) { const now = E.state.ops, next = C.withOp(now, C.op(W.set, S.width, S.depth, E.state.G ? Math.max(E.state.G.cx, E.state.G.cz) : 1)); if (JSON.stringify(next[0].params) !== JSON.stringify((now.find((o) => o.type === 'wetland') || {}).params)) E.setOps(next); W.earthRev = E.state.rev; } }
    if (what.water || what.ground) { clearTimeout(W.timers.water); W.timers.water = setTimeout(() => { if (typeof waterSurfaceChanged === 'function') waterSurfaceChanged(); lay(); }, what.ground ? 120 : 40); }
    clearTimeout(W.timers.plan); W.timers.plan = setTimeout(grow, what.ground ? 160 : 60);
    clearTimeout(W.timers.cover); W.timers.cover = setTimeout(dress, what.ground ? 700 : 450);
  }
  function grow() { if (!W.set) return; const t0 = performance.now(); W.plan = C.plan(W.set, { size: siteSize(), ground: ground(), detail: W.detail, place: W.place }); W.ms = performance.now() - t0; lay(); renderStats(); }
  function lay() { if (typeof applyPlaced === 'function' && typeof forestGroups !== 'undefined') { try { applyPlaced(); S.forestRev = (S.forestRev || 0) + 1; } catch (e) { console.warn('[wetland] plants', e); } } }
  /** The surface under the plants: the land model's stands, and through them the grass (grass.js standGrass). */
  function dress() { W.landSig = ''; if (typeof paintCompose === 'function') { try { paintCompose(); } catch (e) { console.warn('[wetland] cover', e); } } if (W.set) { W.measure = C.measure(W.set, siteSize(), ground(), W.place); renderStats(); } }
  // paint.js paintCompose asks for the land under the paint: the wetland's cover, where the project is one.
  window.wetlandLand = function (base) {
    if (!W.set || typeof HRDEMGis === 'undefined' || !W.place) return base; const n = PAINT.n, sig = JSON.stringify([W.set, W.earthRev]); if (W.landSig === sig && W.land && W.landSrc === base) return W.land;
    const L = HRDEMGis.buildLand({}, { n, width: S.width, depth: S.depth, lat: S.origin[0], lon: S.origin[1] }), G = window.HRDEMGrass, cells = C.covers(W.set, n, siteSize(), ground(), W.place), w = S.width, d = S.depth;
    // no trees, shrubs or herbs of the forest's own: the plan places those
    const stands = C.COVERS.map((c) => ({ wetland: c.id, cls: c.cls, label: 'Wetland · ' + c.label, codes: '', comp: null, kind: null, wet: false, color: [0.4, 0.6, 0.5], plants: null, tex: c.tex, crown: null, height: null, grass: c.grass && G ? { type: G.KEYS.indexOf(c.grass[0]), density: c.grass[1] } : null, f: { canopy: 0, understorey: 0, ground: 0 } }));
    const stand = Int32Array.from(cells), at = (x, z) => { const i = Math.floor((x + w / 2) / w * n), j = Math.floor((z + d / 2) / d * n); return i < 0 || j < 0 || i >= n || j >= n ? null : { stand: stands[stand[j * n + i]], wet: 0, road: 0, hard: 0, built: 0 }; };
    W.landSig = sig; W.landSrc = base; return (W.land = Object.assign({}, L, { stand, stands, at, share: {}, wetland: true }));
  };
  // app.js placedLists asks for the automatic plants: add(item, x, y, z, scale, yaw, c1, c2, lean).
  window.wetlandLayer = function (add) {
    if (!W.set || !W.plan || typeof heightAt !== 'function') return; const y0 = sea(), ve = S.ve || 1;
    for (const t of W.plan.items) { let y = heightAt(t.x, t.z); if (t.float) y += Math.max(0, (W.place.level(t.x, t.z, W.set.water) + y0 - rawHeightAt(t.x, t.z)) * ve); else y += t.up || -0.03; add(t.item, t.x, y, t.z, t.scale, t.yaw, t.c1, t.c2, t.lean); }
  };
  /** The project open now: its wetland, or none. */
  function load() {
    const p = project(), s = C.isWetland(p) ? C.norm(p.meta.wetland) : null, had = !!W.set; W.hist.length = W.redo.length = 0; W.set = s; W.plan = null; W.place = null; W.landSig = '';
    if (s) { rework({ ground: true, water: true, plants: true }); renderAll(); } else if (had) { dress(); lay(); }
  }

  /* ---------------------------------------------------------------- a change, and its undo (with the scene objects' own) */
  const soSteps = () => { const so = SO(); return so && so.history ? so.history().undo : 0; };
  /** Change the settings. live: a slider still in the hand (its step is written when it is let go). */
  function change(o, label, live) {
    if (!W.set) return; if (!W.pending) W.pending = { set: W.set, so: soSteps() }; const was = W.set; W.set = C.norm({ ...W.set, ...o });
    const g = ['template', 'seed', 'lodges'].some((k) => JSON.stringify(was[k]) !== JSON.stringify(W.set[k])), w = was.water !== W.set.water; store(); rework({ ground: g, water: g || w, plants: true });
    if (!live) { const pre = W.pending; W.pending = null; if (JSON.stringify(pre.set) !== JSON.stringify(W.set)) { W.hist.push({ ...pre, label }); if (W.hist.length > 80) W.hist.shift(); W.redo.length = 0; } } renderAll();
  }
  function swap(to) { const g = ['template', 'seed', 'lodges'].some((k) => JSON.stringify(to[k]) !== JSON.stringify(W.set[k])); W.set = to; store(); rework({ ground: g, water: true, plants: true }); renderAll(); }
  // The newest of the two histories goes first: an object placed since the last change here is undone by the Scene Designer.
  function undo() { const so = SO(), h = W.hist[W.hist.length - 1]; for (const q of W.hist) q.so = Math.min(q.so, soSteps()); /* its history is emptied with the terrain */ if (so && soSteps() > (h ? h.so : 0)) { so.undo(); return renderAll(); } if (!h) return toast('Nothing to undo'); W.hist.pop(); W.redo.push({ set: W.set, so: soSteps(), label: h.label }); swap(h.set); toast('Undone: ' + h.label); }
  function redo() { const so = SO(), h = W.redo[W.redo.length - 1]; if (h && soSteps() >= h.so) { W.redo.pop(); W.hist.push({ set: W.set, so: soSteps(), label: h.label }); swap(h.set); return toast('Redone: ' + h.label); } if (so && so.canRedo && so.canRedo()) { so.redo(); return renderAll(); } toast('Nothing to redo'); }

  /* ---------------------------------------------------------------- the frame */
  const btn = (act, ic, label, title) => el('button', { type: 'button', class: 'ozwl-tb', 'data-act': act, title, 'aria-label': label, html: I(IC[ic], 18) + `<span>${label}</span>` });
  const root = el('div', { id: 'ozWetland', class: 'ozwl', hidden: true, role: 'application', 'aria-label': 'Wetland Scene' });
  const top = el('header', { class: 'ozwl-top' }, el('button', { type: 'button', class: 'ozwl-tb', 'data-act': 'home', title: 'OZONE Landscape Home (the scene is kept)', 'aria-label': 'Home', html: I(IC.home, 18) }),
    el('div', { class: 'ozwl-title' }, el('small', { text: 'WETLAND SCENE' }), el('input', { type: 'text', maxlength: '80', 'aria-label': 'Scene name', spellcheck: 'false', onchange: (e) => { const P = PJ(), p = project(), n = e.target.value.trim(); if (p && n) { if (P.rename) P.rename(n); else { p.name = n; P.touch(); } } e.target.blur(); } })),
    el('div', { class: 'ozwl-acts' }, btn('undo', 'undo', 'Undo', 'Undo (Ctrl+Z)'), btn('redo', 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)'), btn('orbit', 'orbit', 'Orbit', 'Look round the scene'), btn('walk', 'walk', 'Walk', 'Walk on the ground: drag to look, the pad or W A S D to move'), btn('places', 'places', 'Places', 'Start another wetland'), btn('save', 'save', 'Save', 'Save now (it is also saved as it changes)'), btn('tune', 'tune', 'Scene Editor', 'Open this scene in the Scene Editor: every asset, the ground brushes, and more')));
  const slider = (k, name, lo, hi, about) => el('label', { class: 'ozwl-slide', 'data-k': k }, el('span', { class: 'ozwl-lab' }, el('b', { text: name }), el('output', {})), el('input', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': name, oninput: (e) => slid(k, +e.target.value, true), onchange: (e) => slid(k, +e.target.value, false) }), el('span', { class: 'ozwl-ends', 'aria-hidden': 'true' }, el('i', { text: lo }), el('i', { text: hi })), about ? el('small', { text: about }) : null);
  const panel = el('aside', { class: 'ozwl-panel', 'aria-label': 'The wetland' }, el('button', { type: 'button', class: 'ozwl-grab', 'data-act': 'fold', 'aria-label': 'Fold the panel', title: 'Fold the panel', html: I(IC.chev, 16) }),
    el('div', { class: 'ozwl-scroll' }, el('div', { class: 'ozwl-head' }, el('h2', {}), el('p', {})),
      slider('water', 'Water', 'Low', 'High'), slider('wild', 'Wildness', 'Neat', 'Wild'), slider('open', 'Openness', 'Dense', 'Open water'),
      el('button', { type: 'button', class: 'ozwl-shuffle', 'data-act': 'shuffle', title: 'Another wetland of this kind, with the same settings. What you placed stays where it is.', html: I(IC.dice, 18) + '<span>Shuffle</span>' }),
      el('section', {}, el('h3', { text: 'Light' }), el('div', { class: 'ozwl-chips', 'data-g': 'light' }, LIGHTS.map(([id, n]) => el('button', { type: 'button', 'data-light': id, text: n })))),
      el('section', {}, el('h3', { text: 'By hand' }), el('div', { class: 'ozwl-chips tools', role: 'radiogroup', 'aria-label': 'What a tap on the scene does' }, [['look', 'Look'], ['place', 'Place'], ['arrange', 'Move'], ['clear', 'Clear']].map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-tool': id, text: n }))),
        el('p', { class: 'ozwl-hint' }), el('div', { class: 'ozwl-chips hand', hidden: true }, HAND.map((h, i) => el('button', { type: 'button', 'data-hand': String(i), text: h.name })))),
      el('section', {}, el('h3', { text: 'Plants' }), el('div', { class: 'ozwl-chips', role: 'radiogroup', 'aria-label': 'How many plants' }, [['light', 'Lighter'], ['full', 'Fuller']].map(([id, n]) => el('button', { type: 'button', role: 'radio', 'data-detail': id, text: n }))), el('dl', { class: 'ozwl-stats' })),
      el('p', { class: 'ozwl-note', text: 'A picture, not a prediction: the water stands where you put it, and the plant depths are typical values to check against your own.' })));
  root.append(top, panel); document.body.append(root); const q = (s) => root.querySelector(s);

  function slid(k, v, live) { const T = C.TEMPLATES[W.set.template], t = v / 100; change({ [k]: k === 'water' ? T.water[0] + (T.water[1] - T.water[0]) * t : t }, { water: 'Water', wild: 'Wildness', open: 'Openness' }[k], live); }
  const HINT = { look: 'Drag to look round. Nothing is changed by a tap.', place: 'Pick something, then tap where it goes. It stays there when the sliders move.', arrange: 'Tap something you placed, then move, turn, resize or delete it from its bar.', clear: 'Tap to open a gap in the planting. Undo brings the plants back.' };
  function renderAll() { if (!W.on || !W.set) return; const T = C.TEMPLATES[W.set.template]; q('.ozwl-head h2').textContent = T.name; q('.ozwl-head p').textContent = T.about;
    for (const k of ['water', 'wild', 'open']) { const box = q(`[data-k=${k}]`), i = box.querySelector('input'), v = k === 'water' ? (W.set.water - T.water[0]) / (T.water[1] - T.water[0]) : W.set[k]; if (document.activeElement !== i || !W.pending) i.value = String(Math.round(v * 100)); const t = k === 'water' ? C.waterText(W.set.water) : Math.round(v * 100) + '%'; box.querySelector('output').textContent = t; i.setAttribute('aria-valuetext', t); }
    const n = top.querySelector('input'), p = project(); if (p && document.activeElement !== n) n.value = p.name || '';
    for (const b of root.querySelectorAll('[data-tool]')) { const on = b.dataset.tool === W.tool; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } for (const b of root.querySelectorAll('[data-detail]')) { const on = b.dataset.detail === W.detail; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    q('.hand').hidden = W.tool !== 'place'; for (const b of root.querySelectorAll('[data-hand]')) b.classList.toggle('on', +b.dataset.hand === W.hand); q('.ozwl-hint').textContent = HINT[W.tool]; root.classList.toggle('shut', W.shut); const m = typeof S !== 'undefined' ? S.mode : ''; for (const a of ['orbit', 'walk']) q(`[data-act=${a}]`).classList.toggle('on', m === a); renderStats(); }
  function renderStats() { if (!W.on) return; const m = W.measure, dl = q('.ozwl-stats'), so = SO(), own = so && so.list ? so.list().length : 0, rows = [['Under water', m ? C.area(m.waterM2) : '…'], ['Open water', m ? C.area(m.openM2) : '…'], ['Deepest', m ? m.deepest.toFixed(1) + ' m' : '…'], ['Plants', W.plan ? W.plan.total.toLocaleString() : '…'], ['Placed by you', String(own)]]; dl.replaceChildren(...rows.flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })])); }

  /* ---------------------------------------------------------------- the view's room (sceneeditor.css insets #app by these) */
  function layout() {
    if (!W.on) return; const phone = innerWidth < 720 || innerHeight < 480 && innerWidth < 960, st = document.documentElement.style; root.dataset.layout = phone ? 'phone' : 'desk'; document.body.dataset.sceneLayout = root.dataset.layout;
    const t = top.getBoundingClientRect().height, r = panel.getBoundingClientRect(); st.setProperty('--ozse-t', Math.round(t) + 'px'); st.setProperty('--ozse-l', '0px'); st.setProperty('--ozse-s', '0px'); st.setProperty('--ozse-r', phone ? '0px' : Math.round(r.width) + 'px'); st.setProperty('--ozse-b', phone ? Math.round(r.height) + 'px' : '0px');
  }
  const relayout = () => { layout(); requestAnimationFrame(() => { layout(); window.dispatchEvent(new Event('ozone-wetland-layout')); }); }; let sizing = false;
  window.addEventListener('resize', () => { if (W.on && !sizing) relayout(); });
  const nudge = () => { sizing = true; try { window.dispatchEvent(new Event('resize')); } finally { sizing = false; } };

  /* ---------------------------------------------------------------- in and out */
  function enter(o) {
    if (!SO() || !project()) { toast('Wetland Scene needs Studio’s scene objects, which did not load'); return false; } const se = SE(); if (se && se.active()) se.leave(null); o = o || {};
    if (SH.closeHome) SH.closeHome(); const m = $('mapPicker'); if (m) m.hidden = true; $('ozEnvChooser')?.remove(); shutPlaces(); if (document.body.classList.contains('oz-explore') && SH.setDesignEnvironment) SH.setDesignEnvironment('objects', { quiet: true, keepTab: true });
    const was = W.on; W.on = true; root.hidden = false; document.body.classList.add('oz-scene', 'oz-wetland'); SH.sync(); const p = project(); if (p) lsSet('ozone.wetlandLast', p.id); layout(); nudge(); requestAnimationFrame(() => { layout(); nudge(); });
    if (!was) { document.exitPointerLock?.(); useTool('look'); } renderAll(); if (!o.keepView) look(); return true;
  }
  /** The project's picture, for Home and the gallery. */
  const picture = () => { const P = PJ(); if (P && P.refreshThumb && W.set) { try { P.refreshThumb(); } catch (e) { /* the last one stays */ } } };
  function leave(to) { if (!W.on) return; useTool('look'); picture(); W.on = false; root.hidden = true; document.body.classList.remove('oz-scene', 'oz-wetland'); delete document.body.dataset.sceneLayout; if (to === 'home') SH.home(); else if (!to) SH.sync(); window.dispatchEvent(new Event('resize')); }
  window.addEventListener('ozone-environment', (e) => { if (W.on && e.detail && /^(planet|island|lab)$/.test(e.detail.env)) leave('gone'); });
  /** The view the place is best seen from. */
  function look() { const v = C.TEMPLATES[W.set ? W.set.template : 'marsh'].view, E = TE(); if (typeof S !== 'undefined' && S.mode !== 'orbit' && typeof navigateStudio === 'function') navigateStudio('orbit'); if (E.setOrbitView) E.setOrbitView(v.pitch, v.dist, v.yaw, v.x, v.z); }
  function busy(msg) { let b = $('ozwlBusy'); if (!msg) { if (b) b.remove(); return; } if (!b) { b = el('div', { id: 'ozwlBusy', class: 'ozse-busy', role: 'status' }); document.body.append(b); } b.textContent = msg; }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------------------------------------------------------- places: new, open */
  /** Another wetland, from a template: a site and a project of its own. */
  async function make(template, name) {
    const U = window.OzoneProcUI; if (!U || !U.emptyScene) { toast('A new place needs the world maker (procworld.js), which did not load'); return null; } if (W.want) return null;
    const T = C.TEMPLATES[template] || C.TEMPLATES.marsh, se = SE(); if (se && se.active()) se.leave(null); shutPlaces(); if (SH.closeHome) SH.closeHome(); W.want = { template }; busy('Laying out the ' + T.name.toLowerCase() + '…');
    try {
      const a = await U.emptyScene({ size: 250, name: name || T.name }); if (!a) return null; await wait(150); const p = project(); if (!p) throw new Error('no project opened');
      p.meta = { ...(p.meta || {}), editor: 'wetland' }; W.hist.length = W.redo.length = 0; W.set = C.norm({ template, seed: C.reseed(0) }); store(); rework({ ground: true, water: true, plants: true }); if (se && se.setLight) se.setLight('afternoon'); enter(); setTimeout(() => { if (W.on) picture(); }, 6000); await wait(900); return a;
    } catch (e) { console.error(e); toast('The wetland could not be made: ' + (e.message || e)); return null; } finally { W.want = null; busy(''); }
  }
  async function openProject(id) {
    const P = PJ(); if (!P) return; const cur = P.current(); if (SH.closeHome) SH.closeHome(); if (cur && cur.id === id) return enter({ keepView: true });
    W.want = { open: id }; busy('Opening the wetland…'); const mine = W.want;
    // straight to its site, not by way of the map page (which needs the network)
    try { const p = await P.get(id), ML = window.HRDEMMapLoader, a = p && p.aoi && ML ? ML.aois().find((q) => q.id === p.aoi) : null; if (a && a.proc && window.OzoneProcUI) await OzoneProcUI.select(a, true); else await P.open(id); }
    catch (e) { console.error(e); toast('The wetland could not be opened: ' + (e.message || e)); } finally { setTimeout(() => { if (W.want === mine) { W.want = null; busy(''); } }, 8000); }
  }
  window.addEventListener('ozone-project', (e) => { if (!e.detail || e.detail.reason !== 'open') return; const w = W.want; if (w && w.template) return; // make() sets it up itself
    setTimeout(() => { load(); if (w && w.open) { W.want = null; busy(''); if (W.set) enter(); } else if (W.on) { if (W.set) renderAll(); else leave(null); } }, 250); });
  let dlg = null;
  function shutPlaces() { if (dlg) { dlg.remove(); dlg = null; } }
  /** The gallery: the places to start from, and the wetlands kept. */
  async function places() {
    shutPlaces(); let list = []; try { list = PJ() ? await PJ().list() : []; } catch (e) { /* none kept */ } const mine = list.filter((p) => C.isWetland(p) && p.meta.editor === 'wetland').sort((a, b) => (b.opened || b.updated || 0) - (a.opened || a.updated || 0)).slice(0, 8);
    dlg = el('div', { class: 'oz-chooser ozwl-places', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Wetland Scene' }, el('div', { class: 'oz-chooser-card' },
      el('div', { class: 'oz-chooser-head' }, el('div', {}, el('div', { class: 'eyebrow', text: 'WETLAND SCENE' }), el('h2', { text: 'Start from a wetland' }), el('p', { text: 'Pick a place, then change the water, the planting and the light.' })), el('button', { type: 'button', class: 'modal-close', 'aria-label': 'Close', text: '×', onclick: shutPlaces })),
      el('div', { class: 'ozwl-cards' }, Object.entries(C.TEMPLATES).map(([id, T]) => el('button', { type: 'button', class: 'ozwl-card', 'data-place': id, onclick: () => make(id) }, el('span', { class: 'ozwl-pic', style: `background-image:url(brand/home/wetland-${id}.webp)` }), el('b', { text: T.name }), el('small', { text: T.about })))),
      mine.length ? el('h3', { text: 'Your wetlands' }) : null, mine.length ? el('div', { class: 'ozwl-mine' }, mine.map((p) => el('button', { type: 'button', onclick: () => { shutPlaces(); openProject(p.id); } }, el('span', { class: 'ozwl-pic', style: p.thumb ? `background-image:url(${p.thumb})` : null }), el('b', { text: p.name || 'Wetland' })))) : null));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) shutPlaces(); }); dlg.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shutPlaces(); }); document.body.append(dlg); dlg.querySelector('.ozwl-card').focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- by hand: a tap on the scene (a drag still looks round) */
  function useTool(t) {
    W.tool = t; const E = TE(), so = SO(); if (so && so.disarm) so.disarm(); const cur = E.activeTool ? E.activeTool() : null; if (t === 'arrange') { if (cur !== 'select' && E.setTool) E.setTool('select'); if (so && so.setMode) so.setMode('select'); } else { if (cur && E.setTool) E.setTool(cur); if (so && so.select) so.select([]); } if (W.on) renderAll();
  }
  function tapAt(x, z) {
    if (W.tool === 'clear') return change({ off: [...W.set.off, [x, z, 4]] }, 'Clear a gap'); if (W.tool !== 'place') return; const h = HAND[W.hand], so = SO();
    if (h.lodge) { const at = W.place.lodges.map((q) => [q[0], q[1]]); return change({ lodges: [...at, [x, z]] }, 'Add a lodge'); }
    const id = so && so.place(h.asset, x, z, { wet: true, jitter: true, select: false }); if (!id) toast(h.name + ' is still loading: try again in a moment'); renderAll();
  }
  { const cv = $('world'); let down = null, many = false; if (cv) {
    cv.addEventListener('pointerdown', (e) => { if (!W.on) return; if (down) { many = true; return; } many = false; down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), b: e.button }; }, true);
    window.addEventListener('pointerup', (e) => { const d = down; if (!d || e.pointerId !== d.id) return; down = null; if (!W.on || many || d.b !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 500 || !W.set || W.tool === 'look' || W.tool === 'arrange') return;
      const r = cv.getBoundingClientRect(), g = typeof groundAt === 'function' ? groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2) : null; if (g) tapAt(+g[0].toFixed(2), +g[1].toFixed(2)); }, true);
    window.addEventListener('pointercancel', () => { down = null; }, true); } }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.light) { const se = SE(), A = window.AtmosphereStudio; if (d.light === 'fog') { if (A && A.set) A.set('fog', { keepHour: false }); } else if (se && se.setLight) se.setLight(d.light); return; } if (d.tool) return useTool(d.tool); if (d.hand) { W.hand = +d.hand; return renderAll(); } if (d.detail) { W.detail = d.detail; lsSet('ozone.wetland.detail', d.detail); grow(); return renderAll(); }
    switch (d.act) { case 'home': return leave('home'); case 'undo': return undo(); case 'redo': return redo(); case 'places': return places(); case 'fold': W.shut = !W.shut; renderAll(); return relayout(), nudge();
      case 'shuffle': return change({ seed: C.reseed(W.set.seed) }, 'Shuffle'); case 'save': { const se = SE(); return se && se.save ? se.save() : null; } case 'orbit': if (S.mode === 'orbit') look(); else navigateStudio('orbit'); return renderAll(); case 'walk': navigateStudio('walk'); return renderAll();
      case 'tune': { leave('tune'); const se = SE(); return se ? se.enter({ keepView: true }) : SH.sync(); } default: }
  });
  for (const ev of ['pointerdown', 'wheel', 'touchstart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  window.addEventListener('keydown', (e) => { if (!W.on || dlg || document.body.dataset.play || !(e.ctrlKey || e.metaKey)) return; const a = document.activeElement; if (a && a.tagName === 'INPUT' && a.type === 'text') return; const k = (e.key || '').toLowerCase(); if (k !== 'z' && k !== 'y') return; e.preventDefault(); e.stopImmediatePropagation(); if (k === 'y' || e.shiftKey) redo(); else undo(); }, true);
  // Ground shaped elsewhere (the Scene Editor's brushes) moves the plants' depths; an object placed changes the count.
  setInterval(() => { if (!W.set || W.pending) return; const E = EW(), r = E && E.state ? E.state.rev : -1; if (r !== W.earthRev) { W.earthRev = r; rework({ plants: true, water: true }); } }, 900); window.addEventListener('ozone-placed', () => renderStats());

  async function home() { const P = PJ(), last = lsGet('ozone.wetlandLast'), cur = P && P.current(); if (cur && cur.id === last && C.isWetland(cur) && W.set) return enter({ keepView: true }); return places(); }
  SH.register({ id: 'wetland', name: 'Wetland Scene', about: 'A finished wetland to change: water, planting and light, with plants and logs placed by hand', group: 'lab', icon: 'scene', open: () => home(), newScene: () => places() });
  window.OzoneWetland = { core: C, state: W, make, places, openProject, enter, leave, change, undo, redo, tapAt, useTool, active: () => W.on, wanted: () => !!W.want, settings: () => W.set };
  if (SH.refresh) SH.refresh(); if (project()) load();
})();
