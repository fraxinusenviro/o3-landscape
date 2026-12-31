/* OZONE — WILD THINGS, AND WHAT GROWS ON BARK AND STONE (4.7). The small animals that are simply there, each in its place and at
 * its hour, and the lichens and mosses that take hold of trunks, roofs, old walls and kerbs.
 *
 * The animals. Songbirds hop on the lawns and flit between the trees; sparrows work the ground by the benches; swallows hawk low
 * over water and grass, swifts high over the roofs at dusk; ducks dabble, a heron stands at the margin; a hawk circles on the
 * midday thermals; starlings gather at dusk; an owl sits out the night; a woodpecker and a squirrel keep the trunk between
 * themselves and whoever comes near. Snakes bask on warm paving next to cover and slide into it; frogs sit at the water's edge
 * and jump in; turtles line up on a log. Butterflies and bees keep to flowers in the sun, dragonflies to the margin, moths to
 * the lamps, midges dance over the water at dusk, fireflies blink on warm evenings, ants file along the paving, rats come out
 * at the bins after dark, bats take over the air from the swallows. Rain puts the insects and the baskers away and brings the
 * frogs and the thrushes out. The hours are audio.js's own (ambience()), so what is heard is what is seen.
 *
 *   OzoneWildlife.clock(hour, { rain, wind, season })   the day as the animals take it: day, night, dawn, dusk, midday, sun, warm
 *   OzoneWildlife.SPECIES                               who there is: where, when, how many, how shy
 *   OzoneWildlife.life(world, rnd)                      all of it as numbers (the tests drive it): .update(dt, eye, ctx), .list,
 *                                                       .swarms, .events, .census(), .sites
 *       world: { at(x, z) → { y, k: water | sea | road | paved | turf | meadow | wood | marsh | rock | bare, d: district },
 *                trees(x, z, r) → [{ x, y, z, h }], props(x, z, r) → [{ x, z, kind }], lamps(x, z, r) → [[x, y, z]] }
 *       ctx:   { hour, noise (how far off they mind one, m: a walker little, a car more), rain 0..1, wind 0..1, season, gust [x, z] }
 *   OzoneWildlife.world(g, surface, works)              that world, from the island's surface (islandtravel.js) and the city's works
 *   OzoneWildlife.create(gl)                            → { draw(view) }: every body one instance of a small mesh, the swarms as specks
 *
 * The epiphytes. Drawn in the shaders, from the place alone: moss on the shaded, wetter side (north, the foot of a wall or a
 * trunk, a roof's north pitch, the kerb), grey-green rosettes and pale crusts where the air is clean, and the orange Xanthoria
 * that likes a town's dust and bird lime where it is not: the classic air-quality gradient, falling off from the centre and
 * from industry. More of all of it on what is empty or in ruin. It fades out with distance.
 *   OzoneWildlife.air(g) → { centre, r, industry, r2, uniform, uniform2 }   where the city's air is worst
 *   OzoneWildlife.dirty(A, x, z) → 0 country air … 1 the worst
 *   OzoneWildlife.epiphytes({ dirty, north, damp, old, substrate }) → { moss, foliose, crust, xanthoria, beard }: the same sums as the GLSL
 *   OzoneWildlife.GLSL          vec3 epiphyte(colour, place, normal, part, info, distance) for islandflight.js's buildings and props,
 *                               vec3 kerbMoss(colour, place, edge, distance) for its gutters
 * The trunks, limbs and boulders are naturekit.js's (its EPIPHYTE, epiBark()): the same sums, told the same air by kit.air(). */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneWildlife = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const FX = root.OzoneCityFx || (typeof require === 'function' ? require('./cityfx.js') : null);

  /* ---------------------------------------------------------------------------------------------------- the hours */
  /** The day as the animals take it. The curves are those of audio.js ambience(), so birdsong, crickets, frogs and the owl agree. */
  function clock(hour, o = {}) {
    const h = (((Number.isFinite(hour) ? hour : 12) % 24) + 24) % 24, bell = (m, w) => Math.exp(-Math.pow((h - m) / w, 2));
    const day = ss(4.6, 5.8, h) * (1 - ss(19.6, 21, h)), night = clamp(1 - ss(4.2, 5.4, h) + ss(20.2, 21.4, h), 0, 1), rain = clamp(o.rain || 0, 0, 1), wind = clamp(o.wind == null ? .3 : o.wind, 0, 1), season = o.season || 'summer';
    const sun = day * (1 - rain) * (1 - .5 * clamp(o.cover || 0, 0, 1)), warm = clamp((season === 'summer' ? .62 : season === 'spring' ? .45 : .3) + .38 * bell(14.5, 5.5) - .3 * rain, 0, 1);
    return { h, day, night, dawn: bell(6, 1.3), dusk: bell(19.2, 1.2), midday: bell(13.5, 2.5), sun, warm, rain, wind, season, bell };
  }

  /* ------------------------------------------------------------------------------------------------- who there is */
  // form: the mesh. how: what it does. at: the kinds of site it is found at. when(c): how much of it is about, 0..1. n: how many
  // together. cap: how many such parties near one. shy: how near one comes before it goes (m, for a walker). far: where it turns up.
  const SPECIES = {
    thrush: { form: 'bird', how: 'flit', at: ['lawn'], size: .115, tone: [.3, .27, .23], belly: [.74, .36, .16], n: [1, 2], cap: 3, shy: 6, far: [16, 80], sp: 7, flap: 30, ground: 1, hop: .7, rest: .12, when: (c) => c.day * clamp(.4 + .6 * Math.max(c.dawn, c.dusk) + .35 * c.rain, 0, 1) },
    tit: { form: 'bird', how: 'flit', at: ['tree'], size: .075, tone: [.36, .4, .42], belly: [.86, .82, .62], n: [2, 4], cap: 3, shy: 4, far: [14, 70], sp: 6.5, flap: 38, hop: 0, rest: .75, when: (c) => c.day * (.55 + .45 * c.dawn) * (1 - .5 * c.rain) },
    sparrow: { form: 'bird', how: 'flit', at: ['table'], size: .08, tone: [.45, .33, .22], belly: [.68, .64, .58], n: [4, 8], cap: 2, shy: 3.2, far: [12, 70], sp: 7, flap: 36, ground: 1, hop: .8, rest: .06, when: (c) => c.day * (1 - .45 * c.rain) },
    swallow: { form: 'bird', how: 'hawk', at: ['water', 'lawn', 'flower'], size: .095, wing: 1.12, tone: [.07, .1, .22], belly: [.9, .86, .78], n: [3, 6], cap: 2, far: [20, 110], sp: 11, flap: 16, band: [.6, 7], reach: 26, when: (c) => c.day * (.45 + .55 * c.dusk) * (1 - c.rain) * (1 - .4 * c.wind) },
    swift: { form: 'bird', how: 'hawk', at: ['paved'], size: .1, wing: 1.3, tone: [.09, .08, .08], belly: [.14, .13, .13], n: [4, 8], cap: 1, far: [10, 120], sp: 15, flap: 20, band: [22, 48], reach: 45, when: (c) => c.day * (.25 + .75 * c.dusk) * (1 - c.rain) * (c.season === 'summer' ? 1 : .2) },
    duck: { form: 'bird', how: 'swim', at: ['water'], size: .27, wing: .9, tone: [.42, .34, .26], belly: [.74, .72, .68], n: [2, 5], cap: 2, shy: 8, far: [14, 110], sp: 12, flap: 15, when: (c) => .45 + .55 * c.day },
    heron: { form: 'heron', how: 'wade', at: ['shore'], size: .46, wing: 1.35, tone: [.52, .56, .62], belly: [.86, .86, .84], n: [1, 1], cap: 1, shy: 24, far: [30, 120], sp: 8, flap: 5.5, when: (c) => clamp(.25 + .75 * Math.max(c.dawn, c.dusk, .55 * c.day), 0, 1) },
    hawk: { form: 'bird', how: 'soar', at: ['lawn', 'flower', 'paved'], size: .34, wing: 1.3, tone: [.36, .25, .16], belly: [.82, .74, .62], n: [1, 1], cap: 1, far: [60, 140], sp: 9, flap: 6, when: (c) => c.sun * c.bell(13.5, 3) * (1 - .5 * c.wind) },
    starling: { how: 'swarm', mode: 3, at: ['tree'], n: [260, 260], cap: 1, far: [16, 60], ext: [34, 9, 20], dot: .11, tone: [.05, .05, .06], when: (c) => c.bell(19.5, .75) * (1 - .6 * c.rain) },
    owl: { form: 'bird', how: 'flit', at: ['tree'], size: .2, wing: 1.1, tone: [.42, .34, .24], belly: [.74, .68, .56], n: [1, 1], cap: 1, shy: 9, far: [22, 90], sp: 6, flap: 7, hop: 0, rest: .04, tall: 9, when: (c) => c.night },
    woodpecker: { form: 'bird', how: 'cling', at: ['tree'], size: .12, tone: [.08, .08, .09], belly: [.9, .9, .88], n: [1, 1], cap: 2, shy: 9, far: [16, 80], sp: 7, flap: 24, tall: 8, when: (c) => c.day * (.5 + .5 * c.dawn) * (1 - .5 * c.rain) },
    snake: { form: 'snake', how: 'bask', at: ['bask'], size: .36, tone: [.2, .22, .12], belly: [.72, .68, .3], n: [1, 1], cap: 2, shy: 4.5, far: [10, 60], sp: 1.5, when: (c) => c.sun * c.bell(12.5, 3.6) * (c.warm > .35 ? 1 : 0) },
    frog: { form: 'frog', how: 'hop', at: ['shore'], fresh: 1, size: .085, tone: [.28, .42, .14], belly: [.8, .8, .56], n: [2, 5], cap: 2, shy: 3, far: [8, 60], when: (c) => clamp(.3 * c.day + c.dusk + .8 * c.night + .5 * c.rain, 0, 1) * (c.warm > .2 ? 1 : 0) },
    turtle: { form: 'turtle', how: 'log', at: ['shore'], fresh: 1, size: .13, tone: [.17, .19, .11], belly: [.62, .5, .2], n: [1, 3], cap: 1, shy: 9, far: [14, 70], when: (c) => c.sun * c.bell(13, 4) * (c.warm > .35 ? 1 : 0) },
    butterfly: { form: 'fly2', how: 'flutter', at: ['flower', 'planter'], size: .06, tones: [[.92, .9, .82], [.95, .7, .12], [.85, .4, .08], [.4, .5, .85]], belly: [.1, .09, .08], n: [1, 3], cap: 4, shy: 1.6, far: [6, 45], sp: 1.5, flap: 11, reach: 4.5, band: [.3, 1.7], when: (c) => c.sun * c.bell(13.5, 4) * (1 - .6 * c.wind) * (c.warm > .3 ? 1 : 0) },
    dragonfly: { form: 'dragon', how: 'hawk', at: ['shore'], fresh: 1, size: .055, tones: [[.1, .45, .7], [.6, .14, .1], [.2, .5, .2]], belly: [.1, .1, .1], n: [1, 3], cap: 2, far: [8, 50], sp: 6, flap: 90, band: [.3, 1.6], reach: 7, hover: 1, when: (c) => c.sun * c.bell(14, 4.5) * (c.warm > .35 ? 1 : 0) },
    bee: { form: 'bee', how: 'flutter', at: ['planter', 'flower'], size: .03, tone: [.72, .52, .1], belly: [.1, .08, .05], n: [2, 5], cap: 3, shy: 0, far: [5, 35], sp: 2.6, flap: 120, reach: 1.1, band: [.5, 1], visit: 1, when: (c) => c.sun * c.bell(13, 5) * (1 - .5 * c.wind) },
    firefly: { how: 'swarm', mode: 1, at: ['lawn', 'flower'], n: [26, 26], cap: 3, far: [10, 70], ext: [7, 1.3, 7], dot: .035, tone: [.75, 1, .25], green: 1, when: (c) => c.bell(21.6, 1.5) * (1 - c.rain) * (c.season === 'summer' && c.warm > .3 ? 1 : 0) },
    moth: { form: 'fly2', how: 'flutter', at: ['lamp'], size: .035, tone: [.72, .68, .6], belly: [.4, .36, .3], n: [2, 5], cap: 4, shy: 0, far: [6, 60], sp: 1.9, flap: 28, reach: 1.1, band: [-.7, .15], orbit: 1, glow: .55, when: (c) => c.night * (1 - .7 * c.rain) },
    midge: { how: 'swarm', mode: 0, at: ['shore'], fresh: 1, n: [90, 90], cap: 2, far: [8, 60], ext: [.55, 1.5, .55], dot: .013, tone: [.12, .11, .1], lift: 1.1, when: (c) => Math.max(c.dusk, .6 * c.dawn) * (1 - c.rain) * (1 - .8 * c.wind) },
    ant: { how: 'swarm', mode: 2, at: ['table', 'bin'], n: [40, 40], cap: 2, far: [4, 30], ext: [2.6, 0, .03], dot: .011, tone: [.05, .035, .03], when: (c) => c.sun * c.bell(13, 5) * (c.warm > .3 ? 1 : 0) },
    squirrel: { form: 'squirrel', how: 'cling', at: ['tree'], size: .24, tone: [.42, .38, .34], belly: [.82, .8, .76], n: [1, 1], cap: 3, shy: 7, far: [14, 70], sp: 4.2, runs: 1, green: 1, when: (c) => c.day * clamp(.4 + .6 * Math.max(c.dawn, c.bell(16.5, 2)), 0, 1) * (1 - .5 * c.rain) },
    rat: { form: 'rat', how: 'scurry', at: ['bin'], size: .2, tone: [.24, .2, .17], belly: [.4, .36, .32], n: [1, 2], cap: 2, shy: 7, far: [10, 45], sp: 3.6, when: (c) => clamp(c.night + .6 * c.dusk, 0, 1) },
    bat: { form: 'bird', how: 'hawk', at: ['lamp', 'tree', 'shore'], size: .055, wing: 1.25, tone: [.1, .08, .07], belly: [.16, .13, .11], n: [2, 4], cap: 2, far: [10, 70], sp: 7.5, flap: 62, band: [3, 11], reach: 16, jerky: 1, when: (c) => clamp(c.bell(20.7, 1.1) + .5 * c.night, 0, 1) * (1 - .8 * c.rain) },
  };
  const ORDER = Object.keys(SPECIES), GREEN = new Set(['park', 'residential', 'civic', 'vacant', '']);
  const TABLES = new Set(['bench', 'picnic', 'menu']), BINS = new Set(['dumpster', 'wheelies', 'bags', 'bin', 'litter']);

  /* --------------------------------------------------------------------------------------------- the simulation */
  function life(world, rnd = Math.random) {
    const list = [], swarms = [], groups = [], events = [], S = { tree: [], lawn: [], flower: [], water: [], shore: [], bask: [], paved: [], lamp: [], table: [], bin: [], planter: [] };
    let now = 0, looked = -9, fetched = -9, turnOf = 0, C = clock(12), noise = 3.4, eye = [0, 0, 0], gust = [.4, .2], treesAt = [NaN, NaN];
    const dist = (q, e) => Math.hypot(q.x - e[0], q.z - e[2]), wet = (k) => k === 'water' || k === 'sea', soft = (k) => k === 'turf' || k === 'meadow' || k === 'wood' || k === 'marsh';
    const keep = (L, q, max = 20) => { if (L.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 7)) return; L.push(q); if (L.length > max) L.shift(); };
    /** What is where, a little at a time: a handful of places looked at each time, a line walked in search of a shore. */
    function scan() {
      for (const k in S) if (k !== 'tree' && k !== 'lamp' && k !== 'table' && k !== 'bin' && k !== 'planter') for (let i = S[k].length - 1; i >= 0; i--) if (dist(S[k][i], eye) > 160) S[k].splice(i, 1);
      for (let i = 0; i < 5; i++) {
        const a = rnd() * TAU, r = 8 + 105 * Math.sqrt(rnd()), x = eye[0] + Math.cos(a) * r, z = eye[2] + Math.sin(a) * r, q = world.at(x, z); if (!q) continue; const o = { x, y: q.y, z, d: q.d || '' };
        if (q.k === 'water') keep(S.water, o); else if (q.k === 'turf') { keep(S.lawn, o); if (rnd() < .3) keep(S.flower, o); } else if (q.k === 'meadow' || q.k === 'marsh') { keep(S.flower, o); if (rnd() < .5) keep(S.lawn, o); }
        else if (q.k === 'paved' || q.k === 'rock') { if (q.k === 'paved') keep(S.paved, o);
          // Warm stone a body's length from cover: where a snake lies out.
          const b = rnd() * TAU; for (let j = 0; j < 4; j++) { const cx = x + Math.cos(b + j * 1.571) * 3.2, cz = z + Math.sin(b + j * 1.571) * 3.2, c = world.at(cx, cz); if (c && soft(c.k)) { keep(S.bask, { x, y: q.y, z, d: o.d, cx, cz }, 8); break; } } }
      }
      // A line from somewhere near: where it passes from land to water is a shore; found between the two by halving.
      const a = rnd() * TAU, r0 = 50 * rnd(), b = rnd() * TAU; let px = eye[0] + Math.cos(a) * r0, pz = eye[2] + Math.sin(a) * r0, last = world.at(px, pz);
      for (let i = 0; i < 12 && last; i++) { const x = px + Math.cos(b) * 5, z = pz + Math.sin(b) * 5, q = world.at(x, z); if (!q) break;
        if (wet(q.k) !== wet(last.k)) { let lx = px, lz = pz, wx = x, wz = z; if (wet(last.k)) { lx = x; lz = z; wx = px; wz = pz; } const salt = (wet(q.k) ? q.k : last.k) === 'sea';
          for (let j = 0; j < 5; j++) { const mx = (lx + wx) / 2, mz = (lz + wz) / 2, m = world.at(mx, mz); if (m && wet(m.k)) { wx = mx; wz = mz; } else { lx = mx; lz = mz; } }
          const l = Math.hypot(wx - lx, wz - lz) || 1, g = world.at(lx, lz), w = world.at(wx, wz); if (g && w) keep(S.shore, { x: lx, y: g.y, z: lz, d: g.d || '', wx: (wx - lx) / l, wz: (wz - lz) / l, wy: w.y, salt }, 12); break; }
        px = x; pz = z; last = q; }
    }
    function fetch() {
      if (!(Math.hypot(eye[0] - treesAt[0], eye[2] - treesAt[1]) < 9)) { treesAt = [eye[0], eye[2]]; S.tree = world.trees ? world.trees(eye[0], eye[2], 46).filter((t) => t.h > 4.5) : []; } // the trees are asked for again only when one has moved on
      S.lamp = world.lamps ? world.lamps(eye[0], eye[2], 70).map((q) => ({ x: q[0], y: q[1], z: q[2], d: '' })) : [];
      S.table = []; S.bin = []; S.planter = []; for (const p of world.props ? world.props(eye[0], eye[2], 70) : []) { const L = TABLES.has(p.kind) ? S.table : BINS.has(p.kind) ? S.bin : p.kind === 'planter' ? S.planter : null; if (L) L.push({ x: p.x, y: p.y == null ? world.at(p.x, p.z).y : p.y, z: p.z, d: p.d || '', kind: p.kind }); }
    }
    const treesBy = (x, z, r) => S.tree.filter((t) => Math.hypot(t.x - x, t.z - z) < r), crown = (t, u) => { const a = rnd() * TAU, r = t.h * .16 * Math.sqrt(rnd()); return [t.x + Math.cos(a) * r, t.y + t.h * (u == null ? .5 + .38 * rnd() : u), t.z + Math.sin(a) * r, 0]; };
    function add(g, K, p) { const a = { sp: g.sp, K, g, p, v: [0, 0, 0], h: rnd() * TAU, pitch: 0, bank: 0, phase: rnd() * TAU, open: 0, beat: 0, dip: 0, st: '', t: rnd() * 2, next: 1 + 2 * rnd(), u: rnd(), size: (K.size || .1) * (.9 + .22 * rnd()), tone: K.tones ? K.tones[Math.floor(rnd() * K.tones.length)] : K.tone, belly: K.belly || K.tone, glow: K.glow || 0, fade: 0, hid: false, form: K.form, wing: K.wing || 1, tail: 0 }; list.push(a); g.all.push(a); return a; }
    /** A party of a kind takes up a site, if the site will do for it. */
    function settle(sp, site, kind) {
      const K = SPECIES[sp], g = { sp, K, at: [site.x, site.z], y: site.y, site, kind, all: [], alarm: 0, leave: false, age: 0 }, n = K.n[0] + Math.floor(rnd() * (K.n[1] - K.n[0] + 1));
      if (K.fresh && site.salt) return null; if (K.green && !GREEN.has(site.d)) return null; if (K.tall && !(site.h > K.tall)) return null;
      if (K.how === 'swarm') {
        let y = site.y + (K.lift || 0), at = [site.x, site.z], dir = 0;
        if (K.mode === 0) at = [site.x + site.wx * 1.2, site.z + site.wz * 1.2]; else if (K.mode === 1) { if (!GREEN.has(site.d)) return null; y += .9; } else if (K.mode === 2) { dir = rnd() * TAU; y += .012; } else y = site.y + site.h + 38;
        const s = { sp, K, g, mode: K.mode, p: [at[0], y, at[1]], ext: K.ext.slice(), n, dot: K.dot, tone: K.tone, dir, fade: 0, seed: rnd() * 50, roost: [site.x, site.y + (site.h || 0), site.z], t: rnd() * 9 }; swarms.push(s); g.swarm = s; groups.push(g); return g;
      }
      if (K.how === 'flit') {
        const T = treesBy(site.x, site.z, 34); if (!T.length) return null; g.high = []; for (const t of T.slice(0, 5)) for (let i = 0; i < 3; i++) g.high.push(crown(t)); g.low = [];
        if (K.ground) for (let i = 0; i < 8; i++) { const a = rnd() * TAU, r = .5 + 3 * Math.sqrt(rnd()), x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r, q = world.at(x, z); if (q && !wet(q.k) && q.k !== 'road') g.low.push([x, q.y, z, 1]); }
        if (K.ground && !g.low.length) return null;
        for (let i = 0; i < n; i++) { const P = (K.ground ? g.low : g.high), q = P[Math.floor(rnd() * P.length)], a = add(g, K, q.slice(0, 3)); a.st = 'sit'; a.on = q; }
      } else if (K.how === 'cling') { const a = add(g, K, [site.x, site.y, site.z]); a.tree = site; a.th = rnd() * TAU; a.up = site.h * (K.runs ? .08 + .2 * rnd() : .3 + .25 * rnd()); a.st = 'cling'; a.pitch = 1.5708; }
      else if (K.how === 'hawk') { g.y = site.y; for (let i = 0; i < n; i++) { const a = add(g, K, [site.x + (rnd() - .5) * K.reach, site.y + K.band[0] + rnd() * (K.band[1] - K.band[0]), site.z + (rnd() - .5) * K.reach]); a.st = 'fly'; a.open = 1; a.to = a.p.slice(); } }
      else if (K.how === 'soar') { const a = add(g, K, [site.x + 40, site.y + 70, site.z]); a.st = 'soar'; a.open = 1; g.r = 30 + 22 * rnd(); g.high = 55 + 50 * rnd(); g.turn = rnd() < .5 ? 1 : -1; g.ang = rnd() * TAU; }
      else if (K.how === 'swim') { for (let i = 0; i < n; i++) { const a = add(g, K, [site.x + (rnd() - .5) * 3, site.y, site.z + (rnd() - .5) * 3]); a.st = 'swim'; } }
      else if (K.how === 'wade') { const a = add(g, K, [site.x + site.wx * .5, site.y + K.size * 1.02, site.z + site.wz * .5]); a.st = 'stand'; a.h = Math.atan2(site.wz, site.wx) + (rnd() - .5); a.lift = K.size * 1.02; }
      else if (K.how === 'bask') { const a = add(g, K, [site.x, site.y + .02, site.z]); a.st = 'bask'; a.home = [site.x, site.y + .02, site.z]; }
      else if (K.how === 'hop') { for (let i = 0; i < n; i++) { const o = (rnd() - .5) * 5, x = site.x - site.wz * o - site.wx * .25, z = site.z + site.wx * o - site.wz * .25, q = world.at(x, z); if (!q || wet(q.k)) continue; const a = add(g, K, [x, q.y + .01, z]); a.st = 'sit'; a.home = a.p.slice(); a.h = Math.atan2(site.wz, site.wx) + (rnd() - .5) * 1.2; } if (!g.all.length) return null; }
      else if (K.how === 'log') { const lx = site.x + site.wx * 1.5, lz = site.z + site.wz * 1.5, h = Math.atan2(site.wz, site.wx) + 1.5708 + (rnd() - .5) * .5, L = add(g, { form: 'log', size: 1, tone: [.2, .15, .1], belly: [.16, .12, .08] }, [lx, site.wy + .02, lz]); L.h = h; L.size = .9 + .3 * rnd(); L.st = 'log'; L.sp = 'log';
        for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * .42 * L.size, a = add(g, K, [lx + Math.cos(h) * o, site.wy + .15 * L.size, lz + Math.sin(h) * o]); a.h = h + (rnd() < .5 ? 0 : Math.PI) + (rnd() - .5) * .5; a.st = 'bask'; a.home = a.p.slice(); a.pitch = .2; } }
      else if (K.how === 'flutter') { g.y = site.y + (kind === 'planter' ? .62 : kind === 'lamp' ? 0 : .1); for (let i = 0; i < n; i++) { const a = add(g, K, [site.x + (rnd() - .5) * K.reach, g.y + Math.max(.05, K.band[0] + rnd() * (K.band[1] - K.band[0])), site.z + (rnd() - .5) * K.reach]); a.st = 'fly'; a.open = 1; a.to = a.p.slice(); } }
      else if (K.how === 'scurry') { for (let i = 0; i < n; i++) { const a = add(g, K, [site.x, site.y, site.z]); a.st = 'hid'; a.hid = true; a.t = 0; a.next = 1 + 5 * rnd(); a.home = [site.x, site.y, site.z]; } }
      groups.push(g); return g;
    }
    function drop(g) { for (const a of g.all) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); } if (g.swarm) swarms.splice(swarms.indexOf(g.swarm), 1); groups.splice(groups.indexOf(g), 1); }
    /** Who is about: a few kinds looked at each time; a party far behind, or whose hour has passed, goes. */
    function look() {
      for (const g of groups.slice()) { const d = Math.hypot(g.at[0] - eye[0], g.at[1] - eye[2]), a = g.K.when(C); if (d > (g.K.how === 'soar' ? 520 : 190)) drop(g); else if (a < .06 && !g.leave) g.leave = true; else if (a > .2 && g.leave && !g.gone) g.leave = false; if (g.leave && g.all.every((q) => q.fade <= 0) && (!g.swarm || g.swarm.fade <= 0)) drop(g); }
      for (let i = 0; i < 6; i++) { const sp = ORDER[turnOf++ % ORDER.length], K = SPECIES[sp], a = K.when(C); if (a < .15) continue; const have = groups.filter((g) => g.sp === sp).length; if (have >= Math.max(1, Math.round(K.cap * a))) continue;
        const kind = K.at[Math.floor(rnd() * K.at.length)], L = S[kind].filter((q) => { const d = dist(q, eye); return d >= K.far[0] && d <= K.far[1] && !groups.some((g) => g.sp === sp && Math.hypot(g.at[0] - q.x, g.at[1] - q.z) < 14); }); if (L.length) settle(sp, L[Math.floor(rnd() * L.length)], kind); }
    }
    const steer = (a, tx, ty, tz, dt, speed, hard) => { const dx = tx - a.p[0], dy = ty - a.p[1], dz = tz - a.p[2], l = Math.hypot(dx, dy, dz) || 1, want = Math.min(speed, l * 2.2), k = hard * dt; a.v[0] += clamp(dx / l * want - a.v[0], -k, k); a.v[1] += clamp(dy / l * want - a.v[1], -k, k); a.v[2] += clamp(dz / l * want - a.v[2], -k, k); a.p[0] += a.v[0] * dt; a.p[1] += a.v[1] * dt; a.p[2] += a.v[2] * dt; const f = Math.hypot(a.v[0], a.v[2]); if (f > .3) { const t = turn(Math.atan2(a.v[2], a.v[0]) - a.h); a.h += t * Math.min(1, dt * 7); a.bank += (clamp(t * 1.5, -.9, .9) - a.bank) * Math.min(1, dt * 4); } a.pitch = clamp(Math.atan2(a.v[1], f + .5), -.7, .8); return l; };
    const near = (a) => Math.hypot(a.p[0] - eye[0], a.p[2] - eye[2]) + Math.max(0, Math.abs(eye[1] - a.p[1]) - 6), mind = (K) => K.shy * clamp(noise / 3.4, .75, 3.2);
    const farFrom = (L, min) => { let best = null, bd = min; for (const q of L) { const d = Array.isArray(q) ? Math.hypot(q[0] - eye[0], q[2] - eye[2]) : dist(q, eye); if (d > bd) { bd = d; best = q; } } return best; };
    const tell = (kind, a) => { if (events.length < 24) events.push({ kind, sp: a.sp, x: a.p[0], y: a.p[1], z: a.p[2] }); };

    const DO = {
      flit(a, dt, d) { const g = a.g, K = a.K;
        if (a.st === 'fly') { const l = steer(a, a.on[0], a.on[1] + Math.min(1.2, .12 * Math.hypot(a.on[0] - a.p[0], a.on[2] - a.p[2])), a.on[2], dt, K.sp, 22); a.open += (1 - a.open) * Math.min(1, dt * 14); a.beat = K.flap < 10 ? 1 : Math.sin(now * 5.5 + a.u * 9) > -.25 ? 1 : 0; a.phase += dt * K.flap * a.beat; // a small bird flies in bounds: a burst of beats, then shut
          if (l < .22) { a.st = 'sit'; a.p[0] = a.on[0]; a.p[1] = a.on[1]; a.p[2] = a.on[2]; a.v[0] = a.v[1] = a.v[2] = 0; a.bank = a.pitch = 0; a.t = 0; a.next = (a.on[3] ? .4 + 1.6 * rnd() : 1.5 + 6 * rnd()) * (K.rest < .05 ? 8 : 1); } return; }
        a.open *= Math.exp(-12 * dt); a.beat = 0; a.dip *= Math.exp(-8 * dt); a.pitch = 0;
        if (a.wait > 0) { a.wait -= dt; if (a.wait <= 0) { const P = g.high.filter((q) => Math.hypot(q[0] - eye[0], q[2] - eye[2]) > mind(K) * 1.6); a.on = P.length ? P[Math.floor(rnd() * P.length)] : farFrom(g.high, 0) || a.on; a.st = 'fly'; a.v[1] = 2.5; a.t = 0; } return; }
        if (d < mind(K) && !g.alarm) { g.alarm = 7 + 9 * rnd(); tell('flush', a); for (const b of g.all) if (b.st !== 'fly') b.wait = .02 + .3 * rnd(); return; } // one goes, all go
        if (a.hopT > 0) { a.hopT -= dt; const f = 1 - a.hopT / .16; a.p[0] = a.from[0] + (a.on[0] - a.from[0]) * f; a.p[2] = a.from[2] + (a.on[2] - a.from[2]) * f; a.p[1] = a.on[1] + .06 * Math.sin(f * Math.PI); return; }
        if (a.t > a.next) { a.t = 0; a.next = .35 + 1.8 * rnd(); const r = rnd();
          if (a.on[3] && !g.alarm && r < K.hop) { if (rnd() < .5) a.dip = 1; else { const q = g.low[Math.floor(rnd() * g.low.length)], l = Math.hypot(q[0] - a.p[0], q[2] - a.p[2]); if (l > .05 && l < 2.2) { const k = Math.min(1, .28 / l); a.from = a.p.slice(); a.on = [a.p[0] + (q[0] - a.p[0]) * k, q[1], a.p[2] + (q[2] - a.p[2]) * k, 1]; a.h = Math.atan2(q[2] - a.p[2], q[0] - a.p[0]); a.hopT = .16; } } }
          else if (r > 1 - K.rest || (K.ground && !a.on[3] && !g.alarm) || (g.alarm && a.on[3])) { const P = K.ground && !g.alarm ? (a.on[3] && rnd() < .7 ? g.low : g.low.concat(g.high.slice(0, 2))) : g.high; a.on = P[Math.floor(rnd() * P.length)]; a.st = 'fly'; a.v[1] = 1.5; }
          else a.h += (rnd() - .5) * 1.6; }
      },
      cling(a, dt, d) { const K = a.K, t = a.tree, R = .1 + t.h * .017, shy = mind(K);
        if (a.st === 'fly') { const to = a.to, l = steer(a, to.x + Math.cos(a.th) * R, to.y + a.up, to.z + Math.sin(a.th) * R, dt, K.sp, 20); a.open += (1 - a.open) * Math.min(1, dt * 14); a.beat = Math.sin(now * 5 + a.u * 9) > -.2 ? 1 : 0; a.phase += dt * K.flap * a.beat; if (l < .25) { a.tree = to; a.g.at = [to.x, to.z]; a.st = 'cling'; a.v[0] = a.v[1] = a.v[2] = 0; a.bank = 0; } return; }
        if (a.st === 'run') { // on the ground, to a tree
          const to = a.to, dx = to.x - a.p[0], dz = to.z - a.p[2], l = Math.hypot(dx, dz), s = Math.min(l, (a.flee ? K.sp : 1.3) * dt); a.pitch += (0 - a.pitch) * Math.min(1, dt * 9); a.phase += dt * 22; if (l > R + .05) { a.h = Math.atan2(dz, dx); a.p[0] += dx / l * s; a.p[2] += dz / l * s; const q = world.at(a.p[0], a.p[2]); a.p[1] = q ? q.y + .5 * a.size * Math.abs(Math.sin(a.phase * .5)) * .3 : a.p[1]; } else { a.tree = to; a.g.at = [to.x, to.z]; a.th = Math.atan2(a.p[2] - to.z, a.p[0] - to.x); a.up = .05; a.st = 'cling'; a.flee = false; a.climb = to.h * (.3 + .25 * rnd()); } return; }
        if (a.st === 'forage') { a.pitch += ((a.sit ? .95 : 0) - a.pitch) * Math.min(1, dt * 8); a.tail = a.sit ? 1 : .4; // sits up to look, then on a little way
          if (d < shy) { a.st = 'run'; a.to = t; a.flee = true; tell('flush', a); return; }
          if (a.go) { const dx = a.go[0] - a.p[0], dz = a.go[1] - a.p[2], l = Math.hypot(dx, dz); if (l < .08) a.go = null; else { a.h = Math.atan2(dz, dx); const s = Math.min(l, 1.6 * dt); a.p[0] += dx / l * s; a.p[2] += dz / l * s; const q = world.at(a.p[0], a.p[2]); if (q) a.p[1] = q.y; a.phase += dt * 20; } }
          if (a.t > a.next) { a.t = 0; a.next = .6 + 2.4 * rnd(); a.sit = rnd() < .45; if (!a.sit) { const b = rnd() * TAU, r = 1 + 4.5 * rnd(), x = t.x + Math.cos(b) * r, z = t.z + Math.sin(b) * r, q = world.at(x, z); if (q && soft(q.k)) a.go = [x, z]; } if (rnd() < .12) { a.st = 'run'; a.to = t; } } return; }
        // On the trunk: head up, and round to the far side from whoever comes.
        a.open *= Math.exp(-12 * dt); a.beat = 0; a.pitch += (1.5708 - a.pitch) * Math.min(1, dt * 10); a.tail = .2;
        if (d < shy) { const away = Math.atan2(t.z - eye[2], t.x - eye[0]), e = turn(away - a.th); a.th += clamp(e, -dt * (K.runs ? 5 : 3), dt * (K.runs ? 5 : 3)); if (Math.abs(e) > .1) a.phase += dt * 20;
          if (d < shy * .45) { if (K.runs) a.climb = Math.max(a.climb || 0, t.h * .55); else { const T = S.tree.filter((q) => q !== t && q.h > (K.tall || 0) && dist(q, eye) > shy); if (T.length) { a.to = T[Math.floor(rnd() * T.length)]; a.st = 'fly'; a.up = a.to.h * (.3 + .25 * rnd()); a.v[1] = 2; tell('flush', a); return; } } } }
        if (a.climb != null) { const e = a.climb - a.up; a.up += clamp(e, -dt * 2.4, dt * 2.4); a.phase += dt * 18; if (Math.abs(e) < .03) { if (a.climb <= .06 && K.runs) { a.st = 'forage'; a.t = 0; a.go = null; a.sit = true; const q = world.at(a.p[0], a.p[2]); if (q) a.p[1] = q.y; a.climb = null; return; } a.climb = null; } }
        else if (a.t > a.next) { a.t = 0; a.next = .7 + 2.6 * rnd(); const r = rnd();
          if (K.runs) { if (r < .22 && d > shy * 1.6) a.climb = .05; else if (r < .6) a.climb = clamp(a.up + (rnd() - .4) * 2.5, .4, t.h * .6); else a.th += (rnd() - .5) * 1.4; }
          else if (r < .4) { a.drum = .9; tell('drum', a); } else if (r < .8) a.climb = clamp(a.up + .25 + .5 * rnd(), 1, t.h * .62); else a.th += (rnd() - .5); }
        if (a.drum > 0) { a.drum -= dt; a.dip = .5 + .5 * Math.sin(now * 95); } else a.dip *= Math.exp(-9 * dt);
        a.h = a.th + Math.PI; a.p[0] = t.x + Math.cos(a.th) * (R + a.size * .2); a.p[2] = t.z + Math.sin(a.th) * (R + a.size * .2); a.p[1] = t.y + a.up;
      },
      hawk(a, dt) { const g = a.g, K = a.K; a.open = 1;
        if (K.hover && a.hang > 0) { a.hang -= dt; a.v[0] *= Math.exp(-9 * dt); a.v[1] *= Math.exp(-9 * dt); a.v[2] *= Math.exp(-9 * dt); a.phase += dt * K.flap; a.pitch = 0; return; }
        if (a.t > a.next || Math.hypot(a.to[0] - a.p[0], a.to[1] - a.p[1], a.to[2] - a.p[2]) < 1) { a.t = 0; a.next = K.jerky ? .25 + .5 * rnd() : K.hover ? .5 + rnd() : 1 + 2 * rnd(); if (K.hover && rnd() < .55) a.hang = .4 + 1.6 * rnd();
          const b = rnd() * TAU, r = K.reach * Math.sqrt(rnd()), x = g.at[0] + Math.cos(b) * r, z = g.at[1] + Math.sin(b) * r, q = world.at(x, z); a.to = [x, (q ? q.y : g.y) + K.band[0] + rnd() * (K.band[1] - K.band[0]), z]; }
        steer(a, a.to[0], a.to[1], a.to[2], dt, K.sp, K.jerky ? 40 : K.hover ? 30 : 14); a.beat = K.flap > 40 ? 1 : Math.sin(now * 2.3 + a.u * 20) > .1 ? 1 : .12; a.phase += dt * K.flap * (.3 + .7 * a.beat); // a swallow beats and glides
      },
      soar(a, dt) { const g = a.g; g.ang += dt * g.turn * a.K.sp / g.r; g.at[0] += gust[0] * dt * .5; g.at[1] += gust[1] * dt * .5; const y = g.y + g.high + 14 * Math.sin(now * .05 + a.u * 6);
        steer(a, g.at[0] + Math.cos(g.ang) * g.r, y, g.at[1] + Math.sin(g.ang) * g.r, dt, a.K.sp, 6); a.open = 1; a.beat = Math.sin(now * .21 + a.u * 30) > .93 ? 1 : 0; a.phase += dt * a.K.flap * a.beat; a.bank = .42 * g.turn; a.pitch *= .3; }, // wings held flat, a turn of the tail
      swim(a, dt, d) { const g = a.g, K = a.K, shy = mind(K);
        if (a.st === 'fly') { a.open += (1 - a.open) * Math.min(1, dt * 10); a.beat = 1; a.phase += dt * K.flap; g.alarm -= dt / g.all.length;
          if (g.land) { const l = steer(a, g.land.x + (a.u - .5) * 4, g.land.y + Math.min(6, .25 * Math.hypot(g.land.x - a.p[0], g.land.z - a.p[2])), g.land.z + (a.u * 7 % 1 - .5) * 4, dt, K.sp, 14); if (l < .5) { a.st = 'swim'; a.p[1] = g.land.y; a.v[0] = a.v[1] = a.v[2] = 0; a.bank = a.pitch = 0; tell('plop', a); if (g.all.every((b) => b.st === 'swim')) { g.at = [g.land.x, g.land.z]; g.y = g.land.y; g.land = null; g.alarm = 0; } } }
          else { const b = now * .5 + a.u * 1.2; steer(a, g.at[0] + Math.cos(b) * 26, g.y + 12 + 3 * a.u, g.at[1] + Math.sin(b) * 26, dt, K.sp, 12); if (g.alarm <= 0) { const w = farFrom(S.water, shy * 2.2); if (w) g.land = w; else if (Math.hypot(g.at[0] - eye[0], g.at[1] - eye[2]) > shy * 2.5) g.land = { x: g.at[0], y: g.y, z: g.at[1] }; else { g.leave = g.gone = true; } } } return; }
        a.open *= Math.exp(-10 * dt); a.beat = 0; a.bank = 0;
        if (a.wait > 0) { a.wait -= dt; if (a.wait <= 0) { a.st = 'fly'; a.v[1] = 3.5; a.v[0] = (a.p[0] - eye[0]) / (d + 1) * 4; a.v[2] = (a.p[2] - eye[2]) / (d + 1) * 4; a.dip = 0; a.pitch = 0; } return; }
        if (d < shy * .5 && !g.alarm) { g.alarm = 9 + 6 * rnd(); g.land = null; tell('flush', a); for (const b of g.all) b.wait = .02 + .4 * rnd(); return; }
        let sp = .22; if (d < shy) { a.h += turn(Math.atan2(a.p[2] - eye[2], a.p[0] - eye[0]) - a.h) * Math.min(1, dt * 3); sp = .95; a.up = 0; } // paddles off first
        else if (a.t > a.next) { a.t = 0; a.next = 1.5 + 4 * rnd(); if (rnd() < .3 && C.day > .3) a.up = 1.6; else a.turnTo = a.h + (rnd() - .5) * 2.2; }
        if (a.up > 0) { a.up -= dt; a.pitch += (-1.25 - a.pitch) * Math.min(1, dt * 6); sp = 0; } else a.pitch += (0 - a.pitch) * Math.min(1, dt * 6); // tail up, head down
        if (a.turnTo != null) { const e = turn(a.turnTo - a.h); a.h += clamp(e, -dt * 1.2, dt * 1.2); if (Math.abs(e) < .05) a.turnTo = null; } if (C.night > .7 && d >= shy) sp *= .15;
        const x = a.p[0] + Math.cos(a.h) * sp * dt, z = a.p[2] + Math.sin(a.h) * sp * dt, q = world.at(a.p[0] + Math.cos(a.h) * 1.2, a.p[2] + Math.sin(a.h) * 1.2);
        if (q && q.k === 'water') { a.p[0] = x; a.p[2] = z; a.p[1] = q.y - .03 * a.size / .27 + .012 * Math.sin(now * 2 + a.u * 9); } else a.turnTo = Math.atan2(g.at[1] - a.p[2], g.at[0] - a.p[0]) + (rnd() - .5) * .6;
        a.phase += dt * sp * 9;
      },
      wade(a, dt, d) { const g = a.g, K = a.K, s = g.site;
        if (a.st === 'fly') { a.open += (1 - a.open) * Math.min(1, dt * 5); a.beat = 1; a.phase += dt * K.flap;
          if (g.land) { const L = g.land, l = steer(a, L.x + L.wx * .5, L.y + a.lift + Math.min(8, .2 * Math.hypot(L.x - a.p[0], L.z - a.p[2])), L.z + L.wz * .5, dt, K.sp, 7); if (l < .4) { a.st = 'stand'; g.site = L; g.at = [L.x, L.z]; g.land = null; a.v[0] = a.v[1] = a.v[2] = 0; a.bank = a.pitch = 0; a.p[1] = L.y + a.lift; } }
          else { steer(a, a.to[0], a.to[1], a.to[2], dt, K.sp, 7); a.t2 = (a.t2 || 0) + dt; if (a.t2 > 5) { const L = farFrom(S.shore.filter((q) => q !== s), 55); if (L) g.land = L; else { g.leave = g.gone = true; } } } return; }
        a.open *= Math.exp(-5 * dt); a.beat = 0; a.dip *= Math.exp(-3 * dt);
        if (d < mind(K)) { a.st = 'fly'; a.t2 = 0; const l = d + 1; a.to = [a.p[0] + (a.p[0] - eye[0]) / l * 90, a.p[1] + 16, a.p[2] + (a.p[2] - eye[2]) / l * 90]; a.v[1] = 1.6; tell('flush', a); return; } // it will not be walked up to
        if (a.go != null) { const st = Math.sign(a.go) * Math.min(Math.abs(a.go), .18 * dt), x = a.p[0] - s.wz * st, z = a.p[2] + s.wx * st, q = world.at(x, z); a.go -= st; a.phase += dt * 3; if (q && Math.abs(q.y - s.y) < .35) { a.p[0] = x; a.p[2] = z; a.p[1] = Math.max(q.y, s.wy) + a.lift * (wet(q.k) ? .8 : 1); } else a.go = null; if (a.go != null && Math.abs(a.go) < .01) a.go = null; }
        else if (a.t > a.next) { a.t = 0; a.next = 3 + 9 * rnd(); const r = rnd(); if (r < .3) a.dip = 1; else if (r < .65) a.go = (rnd() - .5) * 4; else a.h += (rnd() - .5) * .8; }
      },
      bask(a, dt, d) { const K = a.K, c = a.g.site;
        if (a.st === 'bask') { a.open = 0; if (d < mind(K)) { a.st = 'flee'; tell('flush', a); } return; }
        if (a.st === 'hid') { a.hid = true; if (a.t > a.next && d > 13 && !a.g.leave) { a.st = 'back'; a.hid = false; } return; }
        const to = a.st === 'flee' ? [c.cx, c.cz] : [a.home[0], a.home[2]], dx = to[0] - a.p[0], dz = to[1] - a.p[2], l = Math.hypot(dx, dz), sp = a.st === 'flee' ? K.sp : .3; a.open = 1; a.phase += dt * sp * 9; // it goes as a wave down its own length
        if (a.st === 'back' && d < mind(K)) { a.st = 'flee'; return; }
        if (l < .12) { if (a.st === 'flee') { a.st = 'hid'; a.hid = true; a.t = 0; a.next = 20 + 30 * rnd(); } else a.st = 'bask'; return; }
        a.h += turn(Math.atan2(dz, dx) - a.h) * Math.min(1, dt * 6); const s = Math.min(l, sp * dt); a.p[0] += dx / l * s; a.p[2] += dz / l * s; const q = world.at(a.p[0], a.p[2]); if (q) a.p[1] = q.y + .02;
      },
      hop(a, dt, d) { const s = a.g.site;
        if (a.st === 'jump') { a.v[1] -= 9.81 * dt; a.p[0] += a.v[0] * dt; a.p[1] += a.v[1] * dt; a.p[2] += a.v[2] * dt; a.open = 1; a.pitch = clamp(a.v[1] * .3, -.9, .9); if (a.v[1] < 0 && a.p[1] <= s.wy) { tell('plop', a); a.st = 'hid'; a.hid = true; a.t = 0; a.next = 14 + 26 * rnd(); } return; }
        if (a.st === 'hid') { if (a.t > a.next && d > 7 && !a.g.leave) { a.st = 'sit'; a.hid = false; a.fade = 0; a.p[0] = a.home[0]; a.p[1] = a.home[1]; a.p[2] = a.home[2]; a.h = Math.atan2(s.wz, s.wx) + (rnd() - .5) * 1.2; } return; }
        a.open = 0; a.pitch = .25; a.beat = C.dusk + C.night > .5 && a.u < .6 ? .5 + .5 * Math.sin(now * 7 + a.u * 40) : 0; // the callers' throats, in the evening
        if (d < mind(a.K)) { a.st = 'jump'; a.h = Math.atan2(s.wz, s.wx) + (rnd() - .5) * .5; a.v[0] = Math.cos(a.h) * 2.4; a.v[2] = Math.sin(a.h) * 2.4; a.v[1] = 2.5; return; }
        if (a.t > a.next) { a.t = 0; a.next = 2 + 6 * rnd(); a.h += (rnd() - .5) * .9; }
      },
      log(a, dt, d) { const s = a.g.site; if (a.st === 'log') return;
        if (a.st === 'slide') { a.p[0] += s.wx * .5 * dt; a.p[2] += s.wz * .5 * dt; a.p[1] -= .35 * dt; a.pitch = -.3; if (a.t > .8) { tell('plop', a); a.st = 'hid'; a.hid = true; a.t = 0; a.next = 25 + 40 * rnd(); } return; }
        if (a.st === 'hid') { if (a.t > a.next && d > 15 && !a.g.leave) { a.st = 'bask'; a.hid = false; a.fade = 0; a.p[0] = a.home[0]; a.p[1] = a.home[1]; a.p[2] = a.home[2]; a.pitch = .2; } return; }
        if (d < mind(a.K)) { a.st = 'slide'; a.t = -a.u * .7; } // one after another, off the log
      },
      flutter(a, dt, d) { const g = a.g, K = a.K;
        if (a.land > 0) { a.land -= dt; a.v[0] = a.v[1] = a.v[2] = 0; a.pitch = 0; a.bank = 0; if (K.visit) { a.open = 1; a.beat = .3; a.phase += dt * K.flap * .3; } else { a.open = .5 + .5 * Math.sin(now * 1.6 + a.u * 9); a.beat = 0; } if (d < 1.5 && K.shy) a.land = 0; return; }
        a.open = 1; a.beat = 1; a.phase += dt * K.flap;
        if (a.t > a.next) { a.t = 0; a.next = K.orbit ? .12 + .3 * rnd() : .3 + .9 * rnd(); let b = rnd() * TAU, r = K.reach * Math.sqrt(rnd()); if (K.orbit) { b = now * 2.2 * (a.u < .5 ? 1 : -1) + a.u * TAU; r = .25 + .8 * rnd(); }
          let x = g.at[0] + Math.cos(b) * r, z = g.at[1] + Math.sin(b) * r; if (K.shy && Math.hypot(x - eye[0], z - eye[2]) < K.shy) { x += (x - eye[0]) * 1.5; z += (z - eye[2]) * 1.5; }
          const v = K.band[0] + rnd() * (K.band[1] - K.band[0]); a.to = [x, g.y + (K.orbit ? v : Math.max(.04, v)), z]; if (!K.orbit && rnd() < (K.visit ? .5 : .16)) { a.to[0] = g.at[0] + (rnd() - .5) * (K.visit ? 1.2 : 3); a.to[2] = g.at[1] + (rnd() - .5) * (K.visit ? .5 : 3); a.to[1] = g.y + .03; a.alight = true; } else a.alight = false; }
        const l = steer(a, a.to[0], a.to[1], a.to[2], dt, K.sp, K.visit ? 16 : 9); a.p[1] += Math.sin(now * (K.visit ? 13 : 7) + a.u * 30) * (K.visit ? .05 : .35) * dt; a.p[0] += gust[0] * dt * .12; a.p[2] += gust[1] * dt * .12; if (a.alight && l < .08) { a.land = (K.visit ? .8 : 2) + 3 * rnd(); a.alight = false; }
      },
      scurry(a, dt, d) { const K = a.K, hm = a.home;
        if (a.st === 'hid') { a.hid = true; if (a.t > a.next && d > mind(K) * 1.3 && !a.g.leave) { for (let i = 0; i < 4; i++) { const b = rnd() * TAU, r = 1.5 + 4 * rnd(), x = hm[0] + Math.cos(b) * r, z = hm[2] + Math.sin(b) * r, q = world.at(x, z); if (q && !wet(q.k) && q.k !== 'road') { a.to = [x, z]; a.st = 'out'; a.hid = false; a.fade = 0; a.p[0] = hm[0] + Math.cos(b) * .9; a.p[2] = hm[2] + Math.sin(b) * .9; a.p[1] = q.y; break; } } a.t = 0; } return; }
        if (d < mind(K) && a.st !== 'bolt') { a.st = 'bolt'; tell('flush', a); }
        if (a.st === 'pause') { a.pitch = .35 * (.5 + .5 * Math.sin(now * 3 + a.u * 9)); if (a.t > a.next) { a.st = rnd() < .5 ? 'home' : 'out'; if (a.st === 'out') { const b = rnd() * TAU, r = 1.5 + 4 * rnd(); a.to = [hm[0] + Math.cos(b) * r, hm[2] + Math.sin(b) * r]; } } return; }
        const to = a.st === 'out' ? a.to : [hm[0], hm[2]], dx = to[0] - a.p[0], dz = to[1] - a.p[2], l = Math.hypot(dx, dz), sp = a.st === 'bolt' ? K.sp : 1.5; a.pitch = 0;
        if (l < (a.st === 'out' ? .1 : .8)) { a.t = 0; if (a.st === 'out') { a.st = 'pause'; a.next = .5 + 2.5 * rnd(); } else { a.next = (a.st === 'bolt' ? 10 : 2) + 12 * rnd(); a.st = 'hid'; a.hid = true; } return; }
        a.h = Math.atan2(dz, dx); const s = Math.min(l, sp * dt); a.p[0] += dx / l * s; a.p[2] += dz / l * s; const q = world.at(a.p[0], a.p[2]); if (q) a.p[1] = q.y; a.phase += dt * sp * 9;
      },
    };
    /** eye: [x, y, z]. ctx: { hour, noise, rain, wind, season, gust }. */
    function update(dt, at, ctx = {}) {
      dt = clamp(dt, 0, .1); now += dt; eye = at; C = clock(ctx.hour, ctx); noise = ctx.noise || 3.4; if (ctx.gust) gust = ctx.gust; events.length = 0;
      if (now - fetched > 2.1) { fetched = now; fetch(); }
      if (now - looked > .5) { looked = now; scan(); look(); }
      for (let i = 0; i < list.length; i++) { const a = list[i], g = a.g; a.t += dt; a.fade = clamp(a.fade + (g.leave ? -dt * .6 : dt * .8), 0, 1); DO[a.K.how || 'log'](a, dt, near(a)); }
      for (const g of groups) { g.age += dt; if (g.alarm > 0 && g.K.how === 'flit') { g.alarm -= dt; if (g.alarm < 0) g.alarm = 0; } }
      for (const s of swarms) { s.t += dt; s.fade = clamp(s.fade + (s.g.leave ? -dt * .4 : dt * .5), 0, 1);
        if (s.mode === 3) { const a = s.K.when(C), t = s.t * .16; s.p[0] = s.roost[0] + Math.sin(t * 1.3 + s.seed) * 46 + Math.sin(t * .47) * 18; s.p[2] = s.roost[2] + Math.cos(t + s.seed) * 40; s.p[1] = s.roost[1] + 6 + 34 * clamp(a * 1.6, 0, 1) + 9 * Math.sin(t * 2.1); s.dir = t; } // down into the roost as the light goes
        else if (s.mode === 0) { s.p[0] += gust[0] * dt * .02 * Math.sin(now * .7); } }
    }
    /** For audio.js (its wings()): the parties whose wings are heard as they go up, and the woodpecker at its drumming. key(group) names one. */
    const LOUD = { flit: [.3, 1.5], swim: [.8, .9], wade: [.6, .6], cling: [.25, 1.4] };
    function heard(key) { const out = []; for (const g of groups) { const L = LOUD[g.K.how]; if (!L || g.K.runs || g.sp === 'owl') continue; const a = g.all[0]; out.push({ key: 'w' + key(g), kind: 'wild', x: a.p[0], z: a.p[2], up: g.all.some((b) => b.st === 'fly') ? 1 : 0, loud: L[0], rate: L[1], drum: a.drum > 0 }); } return out; }
    const census = () => { const o = {}; for (const g of groups) o[g.sp] = (o[g.sp] || 0) + (g.swarm ? 1 : g.all.filter((a) => a.sp === g.sp).length); return o; };
    return { list, swarms, groups, events, sites: S, update, census, heard, settle, drop, get clock() { return C; } };
  }

  /* ------------------------------------------------------------------------------------------ the world they live in */
  const WOODS = new Set(['sprucefir', 'mixedwood', 'hardwood', 'hemlock', 'pine', 'redpine', 'jackpine', 'birch', 'swamp', 'floodplain', 'krummholz', 'orchard', 'thicket', 'regen']), MARSH = new Set(['bog', 'fen', 'marsh', 'sedgemeadow', 'saltmarsh']);
  const ROCKS = new Set(['outcrop', 'wavecut', 'cobblebeach', 'gravelbeach', 'barren', 'bare', 'reg']), HARD = new Set(['centre', 'market', 'port', 'industrial']);
  /** The world of life(), from the island's surface (islandtravel.js), its biome names (island.js) and the city's works (cityworks.js plan). */
  function world(g, surface, works, names) {
    const C = g.city, o = {}, half = g.span / 2, A = C && C.activity, CH = 96;
    const district = (x, z) => { if (!C || !C.zones) return ''; const G = C.G, gc = C.gc; return C.districts[C.zones[clamp(Math.floor((z + half) / gc), 0, G - 1) * G + clamp(Math.floor((x + half) / gc), 0, G - 1)]] || ''; };
    return {
      district,
      at(x, z) { if (Math.abs(x) > half - 3 || Math.abs(z) > half - 3) return null; const a = surface.sample(x, z, o), b = names ? names[a.biome] : '', d = district(x, z); let k;
        if (a.depth > .03 && !(a.deck > -Infinity)) k = a.lake || a.cut || a.river < 0 ? 'water' : 'sea';
        else if (a.road < 0 && a.paved) k = 'road'; else if (a.paved || a.road < 2.6 && C || HARD.has(d)) k = 'paved'; else if (WOODS.has(b)) k = 'wood'; else if (MARSH.has(b)) k = 'marsh'; else if (ROCKS.has(b)) k = 'rock';
        else if (d === 'park' || d === 'residential' || d === 'civic' || b === 'pasture') k = 'turf'; else if (b === 'sandbeach' || b === 'dune' || b === 'mudflat' || b === 'plowed') k = 'bare'; else k = 'meadow';
        return { y: a.y, k, d }; },
      trees(x, z, r) { const out = []; if (!surface.tree) return out; for (let i = Math.floor((x - r) / 6); i <= Math.floor((x + r) / 6); i++) for (let j = Math.floor((z - r) / 6); j <= Math.floor((z + r) / 6); j++) { const t = surface.tree(i, j); if (t && t.h > 4.5 && !t.shrub) out.push({ x: t.x, y: t.y, z: t.z, h: t.h, d: district(t.x, t.z) }); } return out; },
      props(x, z, r) { const out = [], P = works; if (!P || !P.byChunk) return out; for (let i = Math.floor((x - r) / CH); i <= Math.floor((x + r) / CH); i++) for (let j = Math.floor((z - r) / CH); j <= Math.floor((z + r) / CH); j++) for (const q of P.byChunk.get(i + '/' + j) || []) if (!q.off && (TABLES.has(q.kind) || BINS.has(q.kind) || q.kind === 'planter') && Math.hypot(q.x - x, q.z - z) < r) out.push({ x: q.x, z: q.z, kind: q.kind, d: district(q.x, q.z) }); return out; },
      lamps(x, z, r) { const out = [], L = A && A.lamps; if (!L) return out; for (let k = 0; k < L.length && out.length < 40; k += 3) if (Math.abs(L[k] - x) < r && Math.abs(L[k + 1] - z) < r) out.push([L[k] + Math.cos(L[k + 2]) * 1.5, surface.sample(L[k], L[k + 1], o).y + 5.95, L[k + 1] + Math.sin(L[k + 2]) * 1.5]); return out; }, // under the lamp's head (cityactivity.js lamp(), poolOf)
    };
  }

  /* ------------------------------------------------------------------------------------- lichens, mosses and the air */
  /** Where a city's air is worst: its centre, and its industry. { centre: [x, z], r, industry: [x, z] | null, r2 } and the shaders' two uniforms. */
  function air(g) {
    const C = g && g.city, none = { centre: [0, 0], r: 1, industry: null, r2: 1, uniform: [0, 0, 1e-6, 0], uniform2: [0, 0, 1e-6, 0] }; if (!C) return none;
    let cx = 0, cz = 0, n = 0, ix = 0, iz = 0, m = 0, ux = 0, uz = 0, un = 0, r = 0;
    if (C.zones && C.districts) { const G = C.G, gc = C.gc, half = g.span / 2; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const d = C.districts[C.zones[j * G + i]], x = (i + .5) * gc - half, z = (j + .5) * gc - half; if (!d) continue; ux += x; uz += z; un++; if (d === 'centre' || d === 'market') { cx += x; cz += z; n++; } else if (d === 'industrial' || d === 'port') { ix += x; iz += z; m++; } }
      if (!un) return none; if (!n) { cx = ux; cz = uz; n = un; } cx /= n; cz /= n; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (C.districts[C.zones[j * G + i]]) r = Math.max(r, Math.hypot((i + .5) * gc - half - cx, (j + .5) * gc - half - cz)); }
    else { r = 700; }
    r = Math.max(120, r * .8); const A = { centre: [cx, cz], r, industry: m ? [ix / m, iz / m] : null, r2: Math.max(90, r * .55) };
    A.uniform = [cx, cz, 1 / A.r, 1]; A.uniform2 = A.industry ? [A.industry[0], A.industry[1], 1 / A.r2, .85] : [0, 0, 1e-6, 0]; return A;
  }
  /** How foul the air is at a place, 0 country … 1 the city's worst. */
  function dirty(A, x, z) { const a = A.uniform, b = A.uniform2; return clamp(Math.max(a[3] * (1 - clamp(Math.hypot(x - a[0], z - a[1]) * a[2], 0, 1)), b[3] * (1 - clamp(Math.hypot(x - b[0], z - b[1]) * b[2], 0, 1))), 0, 1); }
  /** How much of each takes hold, 0..1 of the surface. dirty 0..1 · north 0..1 (how far it faces away from the sun) · damp 0..1 (the foot
   *  of a wall, a kerb, near water) · old 0..1 (empty, in ruin) · substrate 0..1 (how well the stuff takes growth). The GLSL below does the same sums. */
  function epiphytes(e) {
    const d = clamp(e.dirty || 0, 0, 1), n = clamp(e.north == null ? .5 : e.north, 0, 1), w = clamp(e.damp || 0, 0, 1), o = clamp(e.old || 0, 0, 1), s = clamp(e.substrate == null ? 1 : e.substrate, 0, 1);
    return {
      moss: s * clamp((.06 + .42 * n + .5 * w + .45 * o) * (1 - .35 * d) - .16, 0, .95), // shade and wet; it stands a town better than the lichens do
      foliose: s * clamp((.5 + .25 * o) * (1 - d) * (1 - d) * (.7 + .3 * n), 0, .9), // the grey-green rosettes: gone where the air is bad
      crust: s * clamp((.3 + .3 * o) * (1 - .55 * d), 0, .8), // pale crusts: hardier
      xanthoria: s * clamp((.1 + .42 * d + .15 * o) * (1 - .55 * n), 0, .7), // orange, in the light, fed by dust and bird lime
      beard: s * clamp((w * .6 + .25) * (1 - d) * (1 - d) * (1 - d) - .12, 0, .6), // hanging lichens: the first to go
    };
  }
  // For the host shader of islandflight.js: it supplies float noise(vec2), hash(vec2), and the uniform ruin.
  const GLSL = `
  uniform vec4 uEpi,uEpi2; // where the air is worst: x, z, 1 / how far it reaches (0: nothing grows, the shader is not told), how bad
  float epiAir(vec2 q){return clamp(max(uEpi.w*(1.-clamp(length(q-uEpi.xy)*uEpi.z,0.,1.)),uEpi2.w*(1.-clamp(length(q-uEpi2.xy)*uEpi2.z,0.,1.))),0.,1.);}
  // A rosette in each square of a grid: x how far inside it one is (under 0 outside, 1 at its middle), y a number of its own.
  vec2 epiCell(vec2 q){vec2 i=floor(q),f=fract(q);float a=hash(i),b=hash(i+17.3);vec2 e=f-(vec2(.3)+.4*vec2(a,b));float t=atan(e.y,e.x),r=.1+.19*hash(i+5.1);return vec2(1.-length(e)/(r*(1.+.2*sin(t*5.+a*40.)+.1*sin(t*11.+b*30.))),b);}
  vec3 epiphyte(vec3 c,vec3 p,vec3 n,float part,vec3 info,float d){
    float near=1.-smoothstep(45.,115.,d);if(uEpi.z<=0.||near<=0.||part>27.5)return c;
    float k=part-10.,old=0.,up=9.,sub=0.;
    if(part<.5){old=min(floor(info.z/64.+.01),1.);up=p.y-info.x;sub=.5;}
    else if(part<2.5){old=min(floor(info.z/64.+.01),1.);sub=part<1.5?.55:1.;}
    else if(part>9.5)sub=abs(k-2.)<.5||abs(k-15.)<.5||abs(k-16.)<.5?1.:abs(k-4.)<.5||abs(k-17.)<.5?.75:abs(k-1.)<.5?.65:0.;
    if(sub<=0.)return c;
    old=max(old,ruin);float air=epiAir(p.xz),flat_=max(n.y,0.),north=clamp(.5-.5*n.z/max(length(n.xz),.2),0.,1.)*(1.-flat_*flat_)+.45*flat_*flat_;
    vec2 t2=abs(n.y)>.7?vec2(1.,0.):normalize(vec2(-n.z,n.x)+vec2(1e-6)),at=abs(n.y)>.7?p.xz:vec2(dot(p.xz,t2),p.y);
    float damp=part<.5?1.-smoothstep(.05,1.5,up):part<2.5?.2+.3*north:.3+.4*flat_,wide=noise(at*.23+3.7),fine=noise(at*7.+1.3);
    // Moss: cushions on the shaded, wetter side, in mats where water stands; a wall carries it at its foot.
    float moss=sub*clamp((.06+.42*north+.5*damp+.45*old)*(1.-.35*air)-.16,0.,.95);if(part<.5)moss*=1.-smoothstep(.2,2.2,up)*(1.-.5*old);
    float mm=smoothstep(1.-moss*.95,1.03-moss*.7,wide*.62+fine*.22+.2*noise(at*1.7+9.));
    c=mix(c,mix(vec3(.13,.2,.06),vec3(.34,.4,.13),fine)*(.75+.5*noise(at*23.)),mm*near*.9);
    if(part<.5&&up>2.4&&old<.5)return c;
    // Lichens: the grey-green rosettes go where the air is foul, the pale crusts last longer, the orange one comes in on the town's dust.
    float fol=sub*clamp((.5+.25*old)*(1.-air)*(1.-air)*(.7+.3*north),0.,.9),cru=sub*clamp((.3+.3*old)*(1.-.55*air),0.,.8),xan=sub*clamp((.1+.42*air+.15*old)*(1.-.55*north),0.,.7);
    float fp=max(length(dFdx(at)),length(dFdy(at))),sharp=near*(1.-smoothstep(.03,.12,fp))*(1.-mm);if(sharp<=0.)return c;
    vec2 a=epiCell(at*2.3),b=epiCell(at*4.1+11.),e=epiCell(at*6.3+23.);
    c=mix(c,vec3(.5,.56,.48)*(.8+.3*fine)*(1.-.3*smoothstep(.55,.9,a.x)),smoothstep(0.,.14,a.x)*step(1.-fol,a.y)*.78*sharp);
    c=mix(c,vec3(.74,.74,.68)*(.85+.25*fine),smoothstep(0.,.2,b.x)*step(1.-cru,b.y)*.6*sharp);
    c=mix(c,mix(vec3(.82,.6,.12),vec3(.86,.42,.07),smoothstep(.3,.9,e.x)),smoothstep(0.,.18,e.x)*step(1.-xan,e.y)*(part<.5?.45:.7)*sharp);
    return c;
  }
  // The gutter and the kerb's foot: moss in the joint and against the kerb, in stretches, and less of it where the air is foul and the street is swept.
  vec3 kerbMoss(vec3 c,vec3 p,float edge,float d){
    float near=1.-smoothstep(25.,60.,d);if(uEpi.z<=0.||near<=0.)return c;
    float air=epiAir(p.xz),shade=noise(p.xz*.031+41.),line=max(1.-smoothstep(.0,.07,abs(edge+.45)),1.-smoothstep(0.,.09,abs(edge+.02))),m=line*smoothstep(.72-.3*shade-.4*ruin+.2*air,.9-.3*shade-.4*ruin+.2*air,noise(p.xz*.9+5.)*.6+noise(p.xz*4.3)*.4);
    return mix(c,mix(vec3(.14,.2,.07),vec3(.3,.36,.12),noise(p.xz*11.)),m*near*.85);
  }`;
  /* --------------------------------------------------------------------------------------------------- the meshes */
  // A vertex: [x ahead, y up, z right, normal 3, part, shade]. part: 0 the body · ±1, ±2 a bird's inner and outer wing (cityfx.js) ·
  // 3 a snake's length · 5 a wader's legs · 6 a frog's hind legs · ±7 wings that beat (a butterfly) · ±9 wings that whirr · 8 a tail.
  function shapes() {
    const F = {}, V = []; let first = 0;
    const tri = (a, b, c, part, tone, flat) => { const u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = flat || n.map((q) => q / l); [a, b, c].forEach((p) => V.push(p[0], p[1], p[2], n[0], n[1], n[2], part, tone)); };
    const ball = (c, r, part = 0, tone = 1, n = 6, m = 4) => { const at = (i, j) => { const a = i / n * TAU, b = j / m * Math.PI; return [c[0] + Math.cos(b) * r[0], c[1] + Math.sin(b) * Math.cos(a) * r[1], c[2] + Math.sin(b) * Math.sin(a) * r[2]]; }; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const A = at(i, j), B = at(i, j + 1), Cc = at(i + 1, j + 1), D = at(i + 1, j); if (j < m - 1) tri(A, B, Cc, part, tone); if (j > 0) tri(A, Cc, D, part, tone); } };
    const rod = (a, b, r, part = 0, tone = 1, r2 = r) => { const d = b.map((q, i) => q - a[i]), l = Math.hypot(...d) || 1, u = Math.abs(d[1]) / l > .9 ? [1, 0, 0] : [0, 1, 0], s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], sl = Math.hypot(...s) || 1, S1 = s.map((q) => q / sl), T = [d[1] * S1[2] - d[2] * S1[1], d[2] * S1[0] - d[0] * S1[2], d[0] * S1[1] - d[1] * S1[0]].map((q) => q / l), at = (p, k, rr) => { const an = k / 3 * TAU; return p.map((q, i) => q + (S1[i] * Math.cos(an) + T[i] * Math.sin(an)) * rr); }; for (let k = 0; k < 3; k++) { const A = at(a, k, r), B = at(b, k, r2), Cc = at(b, k + 1, r2), D = at(a, k + 1, r); tri(A, B, Cc, part, tone); tri(A, Cc, D, part, tone); } };
    const end = (name) => { F[name] = [first, V.length / 8 - first]; first = V.length / 8; };
    if (FX) V.push(...FX.birdMesh()); end('bird');
    { // a heron: the long neck drawn back in an S, legs to stand in the shallows on
      const rings = [[-.62, .02, .02], [-.4, .02, .14], [-.05, 0, .24], [.3, .06, .2], [.46, .22, .1], [.42, .46, .065], [.5, .7, .06], [.64, .86, .06], [.78, .9, .075], [.9, .88, .045]], n = 6, at = (r, i) => { const a = i / n * TAU; return [r[0], r[1] + Math.cos(a) * r[2], Math.sin(a) * r[2] * .9]; };
      for (let q = 1; q < rings.length; q++) for (let i = 0; i < n; i++) { const t = q > 4 ? 1.15 : i < 2 || i > 4 ? .92 : 1.08, a = at(rings[q - 1], i), b = at(rings[q], i), c = at(rings[q], i + 1), d = at(rings[q - 1], i + 1); tri(a, b, c, 0, t); tri(a, c, d, 0, t); }
      tri([.88, .92, 0], [1.42, .82, 0], [.88, .85, .035], 0, -1); tri([.88, .92, 0], [.88, .85, -.035], [1.42, .82, 0], 0, -1); tri([.7, .97, 0], [.45, 1.02, .02], [.45, 1.02, -.02], 0, .25);
      for (const s of [-1, 1]) { const A = [.34, .12, s * .16], B = [-.22, .1, s * .16], C = [.4, .14, s * .85], D = [-.26, .12, s * .85], E = [-.04, .13, s * 1.75]; tri(A, B, C, s, .9); tri(C, B, D, s, .9); tri(C, D, E, 2 * s, .55); rod([0, -.1, s * .07], [.02, -.55, s * .07], .022, 5, -1); rod([.02, -.55, s * .07], [-.03, -1.02, s * .07], .018, 5, -1); }
    } end('heron');
    { const N = 18; for (let i = 0; i < N; i++) { const x0 = -1 + 2 * i / N, x1 = -1 + 2 * (i + 1) / N, r = (x) => x > .86 ? .07 - .22 * (x - .86) : .028 + .038 * ss(-1, -.2, x), a = r(x0), b = r(x1), t = i % 3 ? 1 : .62; // a snake: flat below, ridged above, banded
      tri([x0, 0, -a], [x1, 0, -b], [x1, b * 1.25, 0], 3, t); tri([x0, 0, -a], [x1, b * 1.25, 0], [x0, a * 1.25, 0], 3, t); tri([x0, 0, a], [x0, a * 1.25, 0], [x1, b * 1.25, 0], 3, t); tri([x0, 0, a], [x1, b * 1.25, 0], [x1, 0, b], 3, t); } } end('snake');
    ball([0, .26, 0], [.5, .26, .36], 0, 1); ball([.42, .34, 0], [.26, .18, .26], 0, 1.05); for (const s of [-1, 1]) { ball([.52, .5, s * .17], [.08, .08, .08], 0, .3, 4, 3); rod([-.3, .18, s * .26], [-.02, .26, s * .5], .09, 6, .9, .06); rod([-.02, .26, s * .5], [-.42, .04, s * .46], .06, 6, .9, .04); rod([.3, .2, s * .26], [.44, .02, s * .4], .05, 0, .9); } end('frog');
    { const n = 8, m = 3; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const at = (i, j) => { const a = i / n * TAU, b = j / m * 1.5708; return [Math.cos(a) * Math.cos(b) * .62, .14 + Math.sin(b) * .34, Math.sin(a) * Math.cos(b) * .5]; }, A = at(i, j), B = at(i + 1, j), Cc = at(i + 1, j + 1), D = at(i, j + 1), t = (i + j) % 2 ? 1 : .78; tri(A, D, Cc, 0, t); if (j < m - 1) tri(A, Cc, B, 0, t); } // a turtle: the dome of its shell in scutes
      ball([.72, .2, 0], [.16, .1, .1], 0, -1, 5, 3); for (const s of [-1, 1]) for (const x of [-.4, .4]) rod([x, .14, s * .36], [x * 1.3, .02, s * .58], .07, 0, -1, .05); rod([-.6, .14, 0], [-.82, .08, 0], .04, 0, -1, .01); } end('turtle');
    { const n = 7; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, P = (x, an, r) => [x, Math.cos(an) * r, Math.sin(an) * r * 1.1], t = i % 2 ? 1 : .8; tri(P(-1.1, a, .15), P(1.1, a, .17), P(1.1, b, .17), 0, t); tri(P(-1.1, a, .15), P(1.1, b, .17), P(-1.1, b, .15), 0, t); tri([-1.1, 0, 0], P(-1.1, a, .15), P(-1.1, b, .15), 0, 1.5); tri([1.1, 0, 0], P(1.1, b, .17), P(1.1, a, .17), 0, 1.5); } rod([.3, .1, .05], [.5, .42, .2], .035, 0, .8, .015); } end('log');
    rod([-.3, 0, 0], [.32, 0, 0], .05, 0, -1, .035); for (const s of [-1, 1]) { tri([.12, 0, 0], [.5, 0, s * .95], [-.08, 0, s * .8], 7 * s, 1, [0, 1, 0]); tri([.0, 0, 0], [-.12, 0, s * .72], [-.52, 0, s * .42], 7 * s, .82, [0, 1, 0]); } end('fly2');
    ball([0, 0, 0], [.6, .34, .34], 0, 1, 5, 3); ball([.62, .02, 0], [.22, .2, .2], 0, -1, 4, 3); for (const s of [-1, 1]) tri([.15, .25, 0], [.1, .25, s * 1.1], [-.45, .25, s * .8], 9 * s, 2.2, [0, 1, 0]); end('bee');
    rod([-1, 0, 0], [.25, 0, 0], .028, 0, 1, .05); ball([.36, .02, 0], [.12, .1, .13], 0, .6, 4, 3); for (const s of [-1, 1]) { tri([.2, .04, 0], [.3, .04, s * 1.05], [.02, .04, s * 1.0], 9 * s, 2.4, [0, 1, 0]); tri([.02, .04, 0], [-.02, .04, s * .98], [-.26, .04, s * .9], 9 * s, 2.4, [0, 1, 0]); } end('dragon');
    ball([0, .24, 0], [.46, .2, .17], 0, 1); ball([.5, .34, 0], [.19, .15, .14], 0, 1.05, 5, 3); for (const s of [-1, 1]) { tri([.48, .46, s * .08], [.42, .6, s * .1], [.36, .46, s * .1], 0, .8); rod([.26, .16, s * .12], [.34, 0, s * .14], .045, 0, .9); rod([-.28, .16, s * .13], [-.2, 0, s * .16], .055, 0, .9); }
    ball([-.5, .3, 0], [.16, .15, .13], 8, 1.1, 5, 3); ball([-.62, .56, 0], [.17, .2, .15], 8, 1.15, 5, 3); ball([-.5, .82, 0], [.2, .18, .16], 8, 1.2, 5, 3); end('squirrel');
    ball([0, .16, 0], [.44, .15, .15], 0, 1); ball([.46, .16, 0], [.2, .11, .1], 0, 1.05, 5, 3); rod([-.42, .12, 0], [-1.25, .04, 0], .03, 8, 1.3, .008); for (const s of [-1, 1]) { tri([.46, .25, s * .07], [.4, .36, s * .11], [.36, .25, s * .1], 0, 1.3); rod([.24, .1, s * .1], [.3, 0, s * .12], .035, 0, .9); rod([-.26, .1, s * .11], [-.2, 0, s * .13], .04, 0, .9); } end('rat');
    return { data: new Float32Array(V), forms: F };
  }

  /* --------------------------------------------------------------------------------------------------- drawing */
  // uWhat: 0 the bodies, 1 a swarm's specks, 2 a ring on the water.
  const VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 aPos;layout(location=1) in vec4 aN;layout(location=2) in float aShade;
layout(location=3) in vec4 iA;layout(location=4) in vec4 iB;layout(location=5) in vec4 iC;layout(location=6) in vec4 iD;layout(location=7) in vec4 iE;
uniform mat4 uVP;uniform vec3 uEye,uAt,uExt;uniform float uT,uAspect,uSize,uDir,uFade;uniform int uWhat,uMode;
out vec3 vN,vRel,vC;out vec2 vQ;out float vA;
void main(){
  vQ=vec2(0.);vA=1.;vN=vec3(0.,1.,0.);
  if(uWhat==0){
    // iA the place and heading; iB phase, open, beat, size; iC tone, glow; iD the belly's tone, pitch; iE dip, bank, fade, wing (under 0: tail up).
    float w=aN.w,s=sign(w),k=abs(w),open=iB.y,beat=sin(iB.x)*iB.z,span=abs(iE.w);vec3 q=aPos,n=aN.xyz;
    if(k>.5&&k<2.5){ // a bird's wing, as cityfx.js folds it
      float z=abs(q.z)-.16,in_=min(z,.69),out_=max(z-.69,0.),a=(.14+.85*beat)*open,b=a*.4+.75*sin(iB.x-.9)*iB.z*open-.22;
      vec2 e=vec2(cos(a),sin(a))*in_+vec2(cos(b),sin(b))*out_;vec3 spread=vec3(q.x-.18*out_,q.y+e.y*span,s*(.16+e.x*span)),fold=vec3(q.x*.55-.5*z,.12-.1*z,s*(.235-.03*z));
      q=mix(fold,spread,open);n=normalize(vec3(0.,cos(a),-s*sin(a)));
    }else if(k<3.5&&k>2.5){float lie=mix(.85,.45,open),amp=mix(.34,.13,open)*smoothstep(1.,.55,q.x);q.z+=sin(q.x*mix(3.2,6.5,open)-iB.x)*amp;q.x*=lie+.15;} // a snake: loose curves at rest, a quick wave when it goes
    else if(k>4.5&&k<5.5){float a=open*1.35,c=cos(a),d=sin(a);vec2 l=vec2(q.x,q.y+.1);q.x=l.x*c+l.y*d;q.y=-l.x*d+l.y*c-.1;} // legs trailed behind in flight
    else if(k>5.5&&k<6.5){q.x-=open*(.25+abs(q.z)*.9);q.z*=1.-.55*open;q.y+=open*.08;} // a frog's legs thrown out straight
    else if(k>6.5&&k<7.5){float a=mix(1.3,.12+1.15*abs(sin(iB.x)),iB.z)*mix(.08,1.,open),c=cos(a),d=sin(a);q=vec3(q.x,abs(q.z)*d,s*abs(q.z)*c);n=vec3(0.,c,-s*d);}
    else if(k>8.5){float a=.3*sin(iB.x*1.)*iB.z+.06,c=cos(a),d=sin(a);q=vec3(q.x,q.y+abs(q.z)*d,s*abs(q.z)*c);}
    else if(k>7.5){float up=clamp(-iE.w,0.,1.);q.y=mix(.3+(q.y-.3)*.25,q.y,up>0.?up:1.);q.x-=(1.-(up>0.?up:1.))*(q.y-.3)*1.1;q.z+=.05*sin(iB.x+q.x*4.);} // a tail carried up over the back, or streamed out behind
    if(k<.5&&iB.z>.01&&span<.01)q*=1.+.12*iB.z*smoothstep(.2,.5,q.x); // a frog's throat
    float dip=iE.x*1.1,c=cos(-dip),d=sin(-dip);if(k<.5)q.xy=vec2(q.x*c-q.y*d,q.x*d+q.y*c);
    c=cos(iE.y);d=sin(iE.y);q.yz=vec2(q.y*c-q.z*d,q.y*d+q.z*c);n.yz=vec2(n.y*c-n.z*d,n.y*d+n.z*c);
    c=cos(iD.w);d=sin(iD.w);q.xy=vec2(q.x*c-q.y*d,q.x*d+q.y*c);n.xy=vec2(n.x*c-n.y*d,n.x*d+n.y*c);
    c=cos(iA.w);d=sin(iA.w);q=vec3(q.x*c-q.z*d,q.y,q.x*d+q.z*c);n=vec3(n.x*c-n.z*d,n.y,n.x*d+n.z*c);
    vRel=iA.xyz+q*iB.w*iE.z-uEye;vN=n;vec3 tone=mix(iD.rgb,iC.rgb,smoothstep(-.55,.15,aN.y+(k>.5?1.:0.)));
    vC=aShade<0.?vec3(.16,.14,.1)+.5*iD.rgb*step(aShade,-1.5):tone*aShade*(k>1.5&&k<2.5?.8:1.);vA=iC.a;gl_Position=uVP*vec4(vRel,1.);return;
  }
  vec2 kq=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);vQ=kq;
  if(uWhat==2){vRel=uAt+vec3(kq.x,0.,kq.y)*uSize-uEye;vA=uFade;vC=vec3(1.);gl_Position=uVP*vec4(vRel,1.);return;}
  vec4 r=iA;vec3 p;float size=uSize,t=uT;vA=uFade;vC=vec3(1.);
  if(uMode==0){ // midges: a column that dances up and down over one spot
    float a=r.x*6.2831853+t*(.9+r.w),rr=sqrt(r.z)*(.55+.45*sin(t*.6+r.w*20.));p=vec3(cos(a)*rr*uExt.x,uExt.y*(.5+.5*sin(t*(1.6+r.w)+r.y*40.))*(.35+.65*r.y)+.25*sin(t*.5),sin(a)*rr*uExt.z);
  }else if(uMode==1){ // fireflies: each drifts, lights for a moment as it rises, and is dark again
    float ph=fract(t*(.22+.12*r.w)+r.z*7.),f=smoothstep(0.,.05,ph)*smoothstep(.34,.1,ph);p=(r.xyz-.5)*2.*uExt+vec3(sin(t*.31+r.w*30.),0.,cos(t*.27+r.z*30.))*1.2;p.y+=.3*f+.25*sin(t*.4+r.x*20.);vA*=f;size*=.6+.8*f;
  }else if(uMode==2){ // ants: both ways along one line
    float u=fract(r.x+t*.018*(r.y>.5?1.:-1.)*(.7+.6*r.w));vec2 dir=vec2(cos(uDir),sin(uDir));p=vec3(dir*(u-.5)*2.*uExt.x+vec2(-dir.y,dir.x)*(r.z-.5)*2.*uExt.z+vec2(-dir.y,dir.x)*.012*sin(u*90.+r.w*9.),0.).xzy;
  }else{ // starlings: one body that stretches, folds and turns
    vec3 o=(r.xyz-.5)*2.;o*=.35+.65*length(o);float c=cos(uDir),d=sin(uDir);o.x+=.55*sin(t*.7+o.z*2.2);o.y+=.5*sin(t*.9+o.x*2.6);o.z+=.4*sin(t*.5+o.y*3.);o*=1.+.25*sin(t*.33);o.xz=vec2(o.x*c-o.z*d,o.x*d+o.z*c);p=o*uExt;size*=.7+.6*r.w;
  }
  vRel=uAt+p-uEye;vec4 cp=uVP*vec4(vRel,1.);cp.xy+=vec2(kq.x/uAspect,kq.y)*size*1.45;gl_Position=cp;
}`;
  const FS = `#version 300 es
precision highp float;precision highp int;
in vec3 vN,vRel,vC;in vec2 vQ;in float vA;uniform vec3 uLight,uSun,uHaze,uTint;uniform int uWhat,uMode;uniform float uGlow;out vec4 o;
void main(){
  float d=length(vRel);
  if(uWhat==0){vec3 n=normalize(vN);float s=abs(dot(n,uSun))*.5+.5*max(n.y,0.);vec3 c=vC*uLight*(.42+.62*s)+vC*vA*.5;o=vec4(mix(c,uHaze,smoothstep(150.,900.,d)*.6),1.);return;}
  float r=length(vQ);if(r>1.)discard;
  if(uWhat==2){float a=smoothstep(.12,0.,abs(r-.8))*vA;o=vec4(uHaze*.6+uLight*.35,a*.55);return;}
  if(uMode==1){float a=(1.-r)*(1.-r)*vA;o=vec4(uTint*(1.2+2.*(1.-r)),a);return;} // its own light
  o=vec4(uTint*uLight*(.6+.4*uSun.y),vA*(1.-r*r*r)*smoothstep(260.,160.,d));
}`;
  function create(gl) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    const U = {}; for (const k of ['uVP', 'uEye', 'uAt', 'uExt', 'uT', 'uAspect', 'uSize', 'uDir', 'uFade', 'uWhat', 'uMode', 'uLight', 'uSun', 'uHaze', 'uTint', 'uGlow']) U[k] = gl.getUniformLocation(p, k);
    const at = (l, n, st, off, div) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st * 4, off * 4); gl.vertexAttribDivisor(l, div || 0); };
    const M = shapes(), ST = 20, MAX = 160, D = new Float32Array(MAX * ST), bodies = gl.createVertexArray(); gl.bindVertexArray(bodies); const mb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mb); gl.bufferData(gl.ARRAY_BUFFER, M.data, gl.STATIC_DRAW); at(0, 3, 8, 0); at(1, 4, 8, 3); at(2, 1, 8, 7);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); for (let i = 0; i < 5; i++) at(3 + i, 4, ST, i * 4, 1);
    const SEEDS = 320, seeds = new Float32Array(SEEDS * 4); let k = 11; for (let i = 0; i < seeds.length; i++) { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; seeds[i] = k / 4294967296; }
    const specks = gl.createVertexArray(); gl.bindVertexArray(specks); const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW); at(3, 4, 4, 0, 1); gl.bindVertexArray(null);
    const rings = [], order = Object.keys(M.forms), counts = {};
    const api = { forms: M.forms, drawn: 0,
      /** V: { VP (places less the eye to the screen), eye, time, aspect, sky (atmosphere.js, or null), life (of life()) } */
      draw(V) {
        const L = V.life, sky = V.sky; if (!L) return false; for (const e of L.events) if (e.kind === 'plop') { rings.push({ x: e.x, y: e.y + .02, z: e.z, t: 0 }); if (rings.length > 8) rings.shift(); }
        const dt = Math.min(.1, Math.max(0, V.time - (api.at || V.time))); api.at = V.time; for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > 1.6) rings.splice(i, 1); }
        if (!L.list.length && !L.swarms.length && !rings.length) return false;
        const light = sky ? sky.amb.map((v, i) => Math.min(1.2, Math.sqrt(Math.max(.001, v * .66 + sky.sunTint[i] * sky.power * .48)))) : [1, 1, 1];
        gl.useProgram(p); gl.uniformMatrix4fv(U.uVP, false, V.VP); gl.uniform3fv(U.uEye, V.eye); gl.uniform1f(U.uT, V.time % 3600); gl.uniform1f(U.uAspect, V.aspect); gl.uniform3fv(U.uLight, light); gl.uniform3fv(U.uSun, sky?.keyDir || [-.5, .8, .33]); gl.uniform3fv(U.uHaze, sky?.fog || [.77, .845, .87]);
        const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE); let drawn = 0, n = 0;
        // The bodies, sorted by their mesh into one buffer: one call for each mesh.
        for (const f of order) { counts[f] = n; for (const a of L.list) { if (a.form !== f || a.hid || a.fade <= 0 || n >= MAX) continue; const o = n++ * ST;
          D[o] = a.p[0]; D[o + 1] = a.p[1]; D[o + 2] = a.p[2]; D[o + 3] = a.h; D[o + 4] = a.phase; D[o + 5] = a.open; D[o + 6] = a.beat; D[o + 7] = a.size; D[o + 8] = a.tone[0]; D[o + 9] = a.tone[1]; D[o + 10] = a.tone[2]; D[o + 11] = a.glow; D[o + 12] = a.belly[0]; D[o + 13] = a.belly[1]; D[o + 14] = a.belly[2]; D[o + 15] = a.pitch; D[o + 16] = a.dip; D[o + 17] = a.bank * a.open; D[o + 18] = a.fade; D[o + 19] = f === 'squirrel' ? -Math.max(.05, a.tail) : f === 'frog' ? 0 : a.wing; } }
        if (n) { gl.bindVertexArray(bodies); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * ST); gl.uniform1i(U.uWhat, 0);
          for (let i = 0; i < order.length; i++) { const f = order[i], from = counts[f], to = i + 1 < order.length ? counts[order[i + 1]] : n; if (to <= from) continue; for (let q = 0; q < 5; q++) gl.vertexAttribPointer(3 + q, 4, gl.FLOAT, false, ST * 4, from * ST * 4 + q * 16); gl.drawArraysInstanced(gl.TRIANGLES, M.forms[f][0], M.forms[f][1], to - from); } drawn += n; }
        if (L.swarms.length || rings.length) {
          gl.depthMask(false); gl.enable(gl.BLEND); gl.bindVertexArray(specks);
          for (const s of L.swarms) { if (s.fade <= 0 || Math.hypot(s.p[0] - V.eye[0], s.p[2] - V.eye[2]) > (s.mode === 3 ? 420 : s.mode === 2 ? 26 : 110)) continue; if (s.mode === 1) gl.blendFunc(gl.SRC_ALPHA, gl.ONE); else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
            gl.uniform1i(U.uWhat, 1); gl.uniform1i(U.uMode, s.mode); gl.uniform3fv(U.uAt, s.p); gl.uniform3fv(U.uExt, s.ext); gl.uniform1f(U.uSize, s.dot); gl.uniform1f(U.uDir, s.dir); gl.uniform1f(U.uFade, s.fade); gl.uniform3fv(U.uTint, s.tone); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.min(SEEDS, s.n)); drawn += s.n; }
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.uniform1i(U.uWhat, 2); for (const r of rings) { gl.uniform3f(U.uAt, r.x, r.y, r.z); gl.uniform1f(U.uSize, .12 + r.t * .55); gl.uniform1f(U.uFade, 1 - r.t / 1.6); gl.drawArrays(gl.TRIANGLES, 0, 6); }
          gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);
        }
        if (cull) gl.enable(gl.CULL_FACE); gl.bindVertexArray(null); api.drawn = drawn; return true;
      },
    };
    return api;
  }
  return { clock, SPECIES, life, world, air, dirty, epiphytes, GLSL, shapes, create, VS, FS };
});
