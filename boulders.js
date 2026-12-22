/* OZONE — big rock (boulders.js): where the large boulders of a planet and an island lie, from a metre and a half across to
 * the size of a house, and how they are heaped. The stones underfoot are rockgen.js's site() and the Water Lab's recipes; these
 * are what is seen from across a valley, so they are laid on their own, coarser lattice and drawn much further out.
 *
 *   OzoneBoulders.site(c)              → what a place calls for ({ name, ha, size, kinds, group, stack, sink }), or null
 *   OzoneBoulders.lay(S, side, rnd, k) → the stones of one square cell of the lattice: [{ x, z, dia, kind, lift, child }]
 *
 * Boulders are not sprinkled evenly. They come as:
 *   erratics   single large rocks a glacier let go of, anywhere, far apart;
 *   fields     a few hundred metres of ground thick with them, each with its fragments round it, and nearly bare ground between;
 *   tors       heaps of great blocks on crests and shoulders, one on another, in bare country;
 *   talus      blocks under a cliff, the largest rolled furthest;
 *   shore      what the sea has left at the foot of a rocky coast, and shelves at a wave-cut one;
 *   river      in and beside running water that is steep or rocky enough to have moved them.
 * One question, the same on a globe and on an island, so the two cannot disagree. Pure; tested in test/boulders.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneBoulders = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const MIN = 1.5, MAX = 12; // metres across: smaller is rockgen's scatter; larger is a landform
  // Open country by biome (the globe's names, and an island's): n, how stony; k, the kinds; big, the largest usual size (m).
  const ROUND = [['boulder', 6], ['block', 1]], BROKEN = [['block', 4], ['boulder', 3], ['slab', 1]], LAYERED = [['slab', 3], ['block', 3], ['shelf', 1]], DESERT = [['block', 4], ['slab', 2], ['spire', .7]];
  const OPEN = { _: [1, ROUND, 5], tundra: [2.4, ROUND, 7], alpine: [2.8, BROKEN, 7], savanna: [1.8, ROUND, 9], steppe: [1.6, LAYERED, 5], chaparral: [1.7, BROKEN, 6], desert: [1.5, DESERT, 7], desertscrub: [1.6, DESERT, 6], reg: [2, DESERT, 5], cactus: [1.6, DESERT, 6], badlands: [2, DESERT, 8], gold: [1.6, DESERT, 7],
    volcanic: [2.4, BROKEN, 6], glass: [1.6, DESERT, 6], ice: [.7, ROUND, 5], rock: [2.6, BROKEN, 7], outcrop: [2.6, BROKEN, 7], heath: [1.7, ROUND, 5], taiga: [1.4, ROUND, 6], grassland: [.8, ROUND, 5], barren: [2.6, ROUND, 7], lichen: [2.4, ROUND, 6], krummholz: [2, BROKEN, 6], blueberry: [1.8, ROUND, 5], burnt: [1.4, ROUND, 5],
    sprucefir: [1.3, ROUND, 6], hemlock: [1.4, ROUND, 6], mixedwood: [1.1, ROUND, 5], hardwood: [1, ROUND, 5], pine: [1.2, ROUND, 5], jackpine: [1.4, BROKEN, 5], drygrass: [1.1, ROUND, 5], pasture: [.45, ROUND, 3.5], meadow: [.6, ROUND, 4] };
  // Ground that swallows a boulder or has been cleared of them.
  const NONE = new Set(['marsh', 'fen', 'bog', 'saltmarsh', 'sedgemeadow', 'swamp', 'mudflat', 'dune', 'erg', 'saltflat', 'plowed', 'rowcrop', 'corn', 'grain', 'hayfield', 'orchard', 'vineyard', 'cranberry', 'seaice', 'mangrove', 'paddy']);

  /** c: { slope (degrees), above (the steepest within ~20 m uphill), convex (0..1, .5 flat), hi (height as a share of the peak),
   *  bare, cliff, talus, boulder (0..1, optional), biome, farm, field (0..1: the slow patchiness), water (0 none, 1 sea, 2 lake,
   *  3 river), depth (m), shore (m above the water beside it, or NaN), seaShore, river (true beside running water), rocky (0..1: the
   *  shore's rock) }. ha: heaps a hectare. */
  function site(c) {
    const s = c.slope || 0, O = OPEN[c.biome] || OPEN._, fld = c.field == null ? .4 : c.field, bare = c.bare || 0, sh = Number.isFinite(c.shore) ? c.shore : Infinity, under = c.water && c.depth > 0;
    if (c.farm || NONE.has(c.biome) || s > 44 || (c.cliff || 0) > .7) return null;
    if (under && c.depth > 2.6) return null;
    if (c.water === 3 || c.river) return { name: 'river', ha: 5 + 26 * sstep(3, 14, s) + 10 * fld, size: [1.5, 3.4], kinds: ROUND, group: [0, 2], stack: 0, sink: .22 };
    if (c.biome === 'wavecut') return { name: 'shore', ha: 12, size: [1.8, 5.5], kinds: [['shelf', 3], ['slab', 3], ['block', 2]], group: [1, 3], stack: .1, sink: .2 };
    const rock = Math.max(c.rocky || 0, sstep(9, 20, s), bare * .8);
    if (under || sh < 1.6) return rock < .15 && fld < .55 ? null : { name: 'shore', ha: (under ? 5 : 9) * (.25 + rock + .6 * fld * fld), size: [1.5, 2.6 + 2.6 * rock], kinds: rock > .5 ? BROKEN : ROUND, group: [0, 3], stack: .06, sink: .26 };
    const foot = Math.max(sstep(34, 48, c.above || 0) * (1 - sstep(30, 42, s)), c.talus || 0);
    if (foot > .15) return { name: 'talus', ha: 42 * foot, size: [1.5, 8], kinds: [['block', 5], ['boulder', 2], ['slab', 1]], group: [1, 4], stack: .18, sink: .16 };
    const crest = sstep(.58, .74, c.convex == null ? .5 : c.convex) * Math.max(bare, sstep(.3, .65, c.hi || 0), O[0] > 1.7 ? .7 : 0);
    if (crest > .3 && fld > .3) return { name: 'tor', ha: 5 * crest * (.4 + fld), size: [2.6, O[2] + 1.5], kinds: O[1], group: [3, 7], stack: .75, sink: .12 };
    if (fld > .62) return { name: 'field', ha: O[0] * (4 + 26 * sstep(.62, .95, fld)) + 14 * (c.boulder || 0), size: [1.5, O[2]], kinds: O[1], group: [1, 5], stack: .12, sink: .28 };
    return { name: 'erratic', ha: O[0] * (.45 + 1.1 * fld) + 6 * (c.boulder || 0), size: [1.7, O[2] + 1], kinds: O[1], group: [0, 2], stack: 0, sink: .3 };
  }
  const pickKind = (K, t) => { let w = 0; for (const k of K) w += k[1]; t *= w; for (const k of K) { t -= k[1]; if (t <= 0) return k[0]; } return K[0][0]; };
  /** The stones of one cell, side × side metres, from the generator rnd (0..1): x, z from the cell's corner (fragments may lie
   *  past its edge); dia across, m; lift, how far it stands above the ground on the stones below it, m; child, a fragment.
   *  k: how many, as a share of the usual (the reader's setting: 0 none, 1 as made, 2 twice). */
  function lay(S, side, rnd, k) {
    const out = []; if (!S || !(k > 0)) return out; let n = S.ha * side * side / 1e4 * k; n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
    while (n-- > 0) {
      const x = rnd() * side, z = rnd() * side, giant = rnd() < .035 ? 1.7 : 1, dia = Math.min(MAX, (S.size[0] + (S.size[1] - S.size[0]) * Math.pow(rnd(), 1.9)) * giant), kind = pickKind(S.kinds, rnd());
      out.push({ x, z, dia, kind, lift: 0, child: false });
      const m = S.group[0] + Math.floor(rnd() * (S.group[1] - S.group[0] + 1)); let up = 0;
      for (let i = 0; i < m; i++) {
        const a = rnd() * 6.2832, sd = dia * (.22 + .42 * rnd() * (S.stack > .5 ? 1.35 : 1)), k2 = kind === 'spire' ? 'block' : rnd() < .75 ? kind : 'block';
        if (rnd() < S.stack && up < 2 && dia > 2.2) { const r = dia * .16 * rnd(); out.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, dia: sd * 1.15, kind: k2, lift: dia * (.42 + .24 * up), child: true }); up++; }
        else { const r = dia * .5 + sd * (.3 + .9 * rnd()); if (sd > .5) out.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, dia: sd, kind: k2, lift: 0, child: true }); }
      }
    }
    return out;
  }
  /* How many, kept in this browser: a share of the usual, the same for planets and islands. */
  const KEY = 'ozone.boulders', AMOUNTS = [[0, 'None'], [.5, 'Few'], [1, 'Natural'], [2, 'Many'], [3.5, 'A great many']];
  function amount(v) { try { if (v != null) { localStorage.setItem(KEY, String(v)); return +v; } const q = localStorage.getItem(KEY), n = q == null ? 1 : +q; return Number.isFinite(n) ? clamp(n, 0, 4) : 1; } catch (e) { return v == null ? 1 : +v; } }
  return { MIN, MAX, OPEN, NONE, AMOUNTS, amount, site, lay };
});
