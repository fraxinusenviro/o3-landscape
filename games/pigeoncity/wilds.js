/* PIGEON CITY — THE WILDS (3.2): what stands out in the country round a city, older than the Order and older than the streets. Fourteen
 * great works of stone, one of each to a city; and the seven signs three times over: cut in the turf, on boulders, and in rings of staves.
 * Coming upon one is a find: it pays lore (score.js), and says which way the next one lies. Pure: no DOM, no GL.
 *   PigeonWilds.lay(g, { seed, G, taken, posts, aim })  → [{ id, set, kind, symbol, name, say, x, z, r, yaw, tier, pays }], the same for the same number.
 *                                               G: world.js ground(g); taken: [{ x, z, r }] kept clear of, and posts: [{ x, z }]; aim: what the bearing stones point to
 *   PigeonWilds.settle(g, L, WK)             room for them: no trees, no furniture; what is solid is walled
 *   PigeonWilds.build(w, at)                 → its mesh, in the vertices of cityworks.js; each stone on its own ground, at.y(x, z)
 *   PigeonWilds.solid(w)                     → [[x, z, w, d, yaw]]
 *   PigeonWilds.seen(w, me)                  has one come upon it? me: { x, z, up }. A figure in the turf can be read from the air
 *   PigeonWilds.plate(w)                     → the name of its picture (art/plate-<name>.webp), or '' for the small ones
 *   PigeonWilds.next(L, found, x, z)         → the nearest not yet found, or null
 * A stone's own +z is its front, and looks the way of yaw (0 north). */
(function (root, factory) { const node = typeof module === 'object' && module.exports, api = factory(node ? require('../../cityworks.js') : root.OzoneCityWorks, node ? require('../../buildings.js') : root.OzoneBuildings, node ? require('./shapes.js') : root.PigeonShapes, node ? require('./world.js') : root.PigeonWorld); if (node) module.exports = api; else root.PigeonWilds = api; })(typeof self === 'object' ? self : this, function (WK, BK, SH, W) {
  'use strict';
  const K = BK.SKIN, TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), SIGNS = SH.SIGNS, SEVEN = W.SYMBOLS;
  const GRANITE = [.55, .54, .5], SARSEN = [.6, .57, .5], BASALT = [.2, .2, .22], WHITE = [.9, .89, .84], CHALK = [.95, .94, .88], WOOD = [.38, .28, .19], AMBER = [1, .62, .2], GHOST = [.55, .95, .82], RED = [.55, .16, .12];
  const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); }, glow = (k) => [k, 0, 0];

  /* ------------------------------------------------------------------------------------------------ what there is */
  /** The great works: id → [name, how far it reaches (m), what one thinks on coming upon it]. */
  const GREAT = {
    seven: ['The Seven Sleepers', 13, 'Seven stones, each with a sign. They lean inward a little, as people do when somebody is about to say something.'],
    eight: ['The Ring of Eight', 13, 'Seven of these have stood here since before there was a city. The eighth has a price sticker on it.'],
    table: ['The Table', 9, 'Five legs, one slab, and no chair of the right size anywhere. There are crumbs on it. The crumbs are bread rolls.'],
    avenue: ['The Processional Way', 34, 'Two rows of stones across a field, and between them grass that has never grown. It leads to nothing. It leads there very firmly.'],
    head: ['The One Who Waits', 10, 'A pigeon’s head the size of a chapel, up to its neck in turf. The eye follows you, which you would expect; it is the blinking.'],
    needle: ['The Needle', 7, 'Archie has this on none of his nine maps. All nine have a small hole in the paper, just here.'],
    doorway: ['The Same Doorway', 9, 'Three doorways, one inside another. You have been through it before. You came out taller.'],
    stair: ['The Slow Stair', 12, 'It goes round and up and stops. The last step is worn down the most.'],
    cairns: ['The Five Cities', 17, 'Five heaps of stone in a row: 1684, 1838, 1911, 1938, 1974. Each is a city, streets and all. There is room at the end for one more.'],
    ring: ['The Open Eye', 9, 'A stone ring on its edge, with a ball hung in it on nothing. At noon it throws the shadow of a bird. There is no bird.'],
    egg: ['The Unhatched', 9, 'It is warm. There is a crack in it with a light behind, and somebody has chalked beside it, in your handwriting: NOT YET.'],
    wings: ['The Standing Wings', 12, 'Seven slabs to a wing. When the wind is in the west they hum, and every pigeon in the city stops walking.'],
    claw: ['The Landing', 8, 'Three toes, up out of the ground. The rest of it is presumably attached.'],
    sleeper: ['The Third Witness', 16, 'From the road it is a hill. It is only from here that the hill has a beak. DO NOT WAKE, says the grass, in longer grass.'],
  };
  /** The small ones: a set → [what each is called, how far it reaches, what it pays, what is said of the set]. */
  const SETS = {
    great: { name: 'Great stones', pays: 400 },
    turf: { name: 'Figures in the turf', pays: 250, r: 19, of: (s) => s + ' in the turf' },
    bearing: { name: 'Bearing stones', pays: 150, r: 4, of: (s) => 'Bearing stone of ' + s },
    staves: { name: 'Rings of staves', pays: 150, r: 5, of: (s) => 'Staves of ' + s },
  };
  const NAMES = { eye: 'the Eye', feather: 'the Feather', spiral: 'the Spiral', vessel: 'the Vessel', crown: 'the Crown', mirror: 'the Mirror', wing: 'the Wing' };
  const SAY = {
    turf: { eye: 'Cut down to the chalk, and kept clean. Nobody is ever seen keeping it clean.', feather: 'The quill is a footpath. It is on the oldest map as a footpath to nowhere.', spiral: 'Sheep walk it, inward, in single file. They come out somewhere else.', vessel: 'When it rains the grass inside stays dry.', crown: 'Seven points. You count again and it is seven. You count again.', mirror: 'Two rings, exactly alike. In one of them your watch is slow.', wing: 'It was drawn to be seen from above, by somebody who could.' },
    bearing: { eye: 'A line in the ground, and at the end of the line, a long way off, what everything points at.', feather: 'The arrow has been recut. The old one pointed the same way. So did the one under it.', spiral: 'ALL THINGS RETURN, says the stone, and gives the distance.', vessel: 'Rainwater in the hollow on top. It leans toward the line, like the sea.', crown: 'Your compass agrees with this stone. It has never agreed with anything else.', mirror: 'On the back, the same sign, the wrong way round, and a line the other way. That is not in the ground. It is only drawn on.', wing: 'White streaks down one side of it. Something large sits here, and looks where the line goes.' },
    staves: { eye: 'Seven staves, seven strips of red cloth. They hang still. There is a wind.', feather: 'Each stave has a feather on it, and each feather is a little longer than the last.', spiral: 'The ground inside has been swept, and then walked on, by one person, round and round.', vessel: 'Seven bowls, turned over. You do not turn one back.', crown: 'Put up this morning. The holes they stand in are a great deal older.', mirror: 'Every stave has a shadow. One of them has two.', wing: 'A bell somewhere, once. The staves are all leaning a little toward you.' },
  };
  const FULL = { great: 'Every great stone there is. Seen from above they make a shape. You decide not to draw it.', turf: 'All seven, and all of them facing up.', bearing: 'Seven lines, and one place where they meet.', staves: 'Forty-nine staves. Somebody has a list.' }, SETPAYS = 1000, ALLPAYS = 3000;

  /* ------------------------------------------------------------------------------------------------ where they are */
  function lay(g, { seed = 1, G = W.ground(g), taken = [], posts = [], aim = null } = {}) {
    const rnd = W.seeded(seed * 613 + 91), c = 20, M = Math.ceil(g.span / c), lim = g.span / 2 - 170, id = (x, z) => clamp(Math.floor((z + g.span / 2) / c), 0, M - 1) * M + clamp(Math.floor((x + g.span / 2) / c), 0, M - 1);
    const homes = new Float32Array(M * M).fill(1e4), ways = new Float32Array(M * M).fill(1e4), wet = new Float32Array(M * M).fill(1e4);
    for (const b of g.buildings) homes[id(b.x, b.z)] = Math.min(homes[id(b.x, b.z)], -Math.max(b.w || 8, b.depth || 8) / 2);
    for (const r of g.roads) for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], b = r.line[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); for (let j = 0; j <= n; j++) { const k = id(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n); ways[k] = Math.min(ways[k], -r.half); } }
    for (const p of posts) if (Number.isFinite(p.x)) ways[id(p.x, p.z)] = Math.min(ways[id(p.x, p.z)], 0);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (!G.dry((i + .5) * c - g.span / 2, (j + .5) * c - g.span / 2)) wet[j * M + i] = 0;
    for (const k of g.streams || []) wet[id((k % g.n) * g.cell - g.span / 2, Math.floor(k / g.n) * g.cell - g.span / 2)] = 0;
    for (const F of [homes, ways, wet]) for (const e of [1, -1]) for (let q = 0; q < M * M; q++) { const k = e > 0 ? q : M * M - 1 - q, i = k % M, j = (k - i) / M, see = (a, b, d) => { if (i + a >= 0 && i + a < M && j + b >= 0 && j + b < M) F[k] = Math.min(F[k], F[k + b * M + a] + d); }; see(-e, 0, c); see(0, -e, c); see(-e, -e, c * 1.414); see(e, -e, c * 1.414); }
    const open = []; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = (i + .5) * c - g.span / 2, z = (j + .5) * c - g.span / 2, k = j * M + i; if (Math.abs(x) < lim && Math.abs(z) < lim && homes[k] > 55 && wet[k] > c && ways[k] > c) open.push(k); }
    const L = [], far = (F, k) => F[k] - c * .8, fall = (x, z, r) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < 12; i++) for (const q of [.5, 1]) { const u = x + Math.cos(i / 12 * TAU) * r * q, v = z + Math.sin(i / 12 * TAU) * r * q; if (!G.dry(u, v)) return 1e9; const y = G.y(u, v); lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo; };
    /** The best of a handful of places: level enough, and well away from the others. */
    function spot(r, house, apart, steep) {
      for (const ease of [1, .7, .45, .28]) { let best = null, most = 1e9; for (let i = 0, n = 0; i < 420 && n < 9; i++) {
        const k = open[Math.floor(rnd() * open.length)]; if (k == null) return null; const x = (k % M + rnd()) * c - g.span / 2, z = (Math.floor(k / M) + rnd()) * c - g.span / 2;
        if (far(homes, k) < Math.max(r + 14, house * ease) || far(ways, k) < r + 4 || far(wet, k) < r || Math.abs(x) > lim || Math.abs(z) > lim) continue;
        if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r || 2) + r + 14) || L.some((t) => Math.hypot(t.x - x, t.z - z) < Math.max(t.r + r + 22, apart * ease))) continue;
        const f = fall(x, z, r); if (f > r * steep / Math.sqrt(ease)) continue; n++; const v = f / r + rnd() * .08; if (v < most) { most = v; best = { x, z }; } } if (best) return best; }
      return null;
    }
    const deal = (A) => { A = A.slice(); for (let i = A.length; i-- > 1;) { const j = Math.floor(rnd() * (i + 1)); [A[i], A[j]] = [A[j], A[i]]; } return A; }, add = (p, w) => { if (p) L.push({ ...w, x: +p.x.toFixed(2), z: +p.z.toFixed(2) }); };
    const big = deal(Object.keys(GREAT)).sort((a, b) => (GREAT[b][1] > 15) - (GREAT[a][1] > 15)); // the widest while there is room
    big.forEach((k) => { const [name, r, say] = GREAT[k]; add(spot(r, 130, 330, .3), { id: 'great:' + k, set: 'great', kind: k, symbol: SEVEN[Math.floor(rnd() * 7)], name, say, r, yaw: rnd() * TAU, tier: 4, pays: SETS.great.pays }); });
    for (const set of ['turf', 'bearing', 'staves']) for (const s of deal(SEVEN)) { const S = SETS[set], p = spot(S.r, set === 'turf' ? 80 : 45, set === 'turf' ? 260 : 190, set === 'turf' ? .5 : .45), n = S.of(NAMES[s]); add(p, { id: set + ':' + s, set, kind: set, symbol: s, name: n.charAt(0).toUpperCase() + n.slice(1), say: SAY[set][s], r: S.r, yaw: p && set === 'bearing' && aim ? Math.atan2(aim.x - p.x, -(aim.z - p.z)) : rnd() * TAU, tier: set === 'turf' ? 3 : 2, pays: S.pays }); }
    return L;
  }

  /* ------------------------------------------------------------------------------------------------ how they are made */
  /** A rough standing stone: its foot at (x, z), h high, w across and t thick, turned by a; o: lean (m at the top, along its thickness), top (how much narrower). */
  function stone(M, x, z, h, w, t, a, col, seed = 0, o = {}) {
    const N = 9, y = M.drop(x, z), up = [-1.3, h * .12, h * .42, h * .74, h * .93, h], sc = [1.08, 1.05, .98, 1 - (o.top ?? .2) * .6, 1 - (o.top ?? .2), .5 * (1 - (o.top ?? .2))], ca = Math.cos(a), sa = Math.sin(a), R = [];
    for (let j = 0; j < up.length; j++) R.push(Array.from({ length: N }, (_, i) => { const u = i / N * TAU + .2, c = Math.cos(u), s = Math.sin(u), k = sc[j] * (.9 + .16 * hash(seed, i, j)), X = (o.splay || 0) * Math.max(0, up[j]) / h + Math.sign(c) * Math.pow(Math.abs(c), .6) * w / 2 * k, Z = Math.sign(s) * Math.pow(Math.abs(s), .6) * t / 2 * k + (o.lean || 0) * Math.max(0, up[j]) / h; return [x + X * ca - Z * sa, y + up[j] + (j > 2 ? (hash(seed, i, 9) - .5) * h * .05 + (j === 5 ? c * h * .075 : 0) : 0), z + X * sa + Z * ca]; }));
    skin(M, R, col, seed, [x, y + h * .4, z], h * .09 + y);
  }
  /** Rings of points, one over another, as a faceted hide; closed at both ends. moss: below that height it is green. */
  function skin(M, R, col, seed, mid, moss = -1e9) {
    const N = R[0].length, F = (P, i, j) => { const m = P.reduce((q, p) => [q[0] + p[0] / P.length, q[1] + p[1] / P.length, q[2] + p[2] / P.length], [0, 0, 0]), k = .86 + .24 * hash(seed + 3, i, j), g = clamp((moss - m[1]) / .8 + .3 * hash(i, j, seed), 0, .55); M.face(P, [(col[0] * (1 - g) + .3 * g) * k, (col[1] * (1 - g) + .36 * g) * k, (col[2] * (1 - g) + .18 * g) * k], K.concrete, [0, 0, 1], [m[0] - mid[0], m[1] - mid[1], m[2] - mid[2]]); };
    for (let j = 1; j < R.length; j++) for (let i = 0; i < N; i++) { const n = (i + 1) % N; F([R[j - 1][i], R[j - 1][n], R[j][n]], i, j); F([R[j - 1][i], R[j][n], R[j][i]], i, j + .5); }
    for (const [E, d] of [[R[0], -1], [R[R.length - 1], 1]]) { const m = E.reduce((q, p) => [q[0] + p[0] / N, q[1] + p[1] / N, q[2] + p[2] / N], [0, 0, 0]); for (let i = 0; i < N; i++) M.face([E[i], E[(i + 1) % N], m], col.map((v) => v * (.92 + .14 * hash(seed, i, d))), K.concrete, [0, 0, 1], [0, d, 0]); }
  }
  /** A boulder or a lying slab about (x, y, z), half sizes a b c, turned by yaw; square: how much of a block it is (1 round … .3 boxy). */
  function lump(M, x, y, z, a, b, c, yaw, col, seed = 0, square = .7, moss) {
    const N = 11, J = 7, ca = Math.cos(yaw), sa = Math.sin(yaw), p = (v) => Math.sign(v) * Math.pow(Math.abs(v), square), R = []; for (let j = 0; j <= J; j++) { const v = (j / J - .5) * Math.PI * .96; R.push(Array.from({ length: N }, (_, i) => { const u = i / N * TAU, k = .93 + .13 * hash(seed, i, j), X = p(Math.cos(v)) * p(Math.cos(u)) * a * k, Z = p(Math.cos(v)) * p(Math.sin(u)) * c * k; return [x + X * ca - Z * sa, y + p(Math.sin(v)) * b, z + X * sa + Z * ca]; })); } skin(M, R, col, seed, [x, y, z], moss);
  }
  /** A line through [x, z] laid over the ground as it lies. */
  function trace(M, P, w, lift, col, skin2 = K.paint, info = [0, .1, 1]) {
    for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], l = Math.hypot(bx - ax, bz - az); if (l < 1e-4) continue; const n = Math.max(1, Math.ceil(l / 1.6)), X = -(bz - az) / l * w / 2, Z = (bx - ax) / l * w / 2, e = Math.min(.5, w * .32 / l); // each laps a little over the next
      for (let k = 0; k < n; k++) { const s = k / n - (k ? 0 : e), t = (k + 1) / n + (k < n - 1 ? 0 : e), q = (f, o) => { const x = ax + (bx - ax) * f + o * X, z = az + (bz - az) * f + o * Z; return [x, M.drop(x, z) + lift, z]; }; M.face([q(s, 1), q(t, 1), q(t, -1), q(s, -1)], col, skin2, info, [0, 1, 0]); } }
  }
  /** A sign cut in an upright face: its middle (x, y, z), the face looking along +z turned by a. */
  function carve(M, id, x, y, z, R, a, col = GHOST, k = 1.1, w = .085) {
    const c = Math.cos(a), s = Math.sin(a), q = (u, v) => [x + u * c, y - v, z + u * s]; for (const P of SIGNS[id](R)) for (let i = 1; i < P.length; i++) { const [ax, ay] = P[i - 1], [bx, by] = P[i], l = Math.hypot(bx - ax, by - ay) || 1, X = -(by - ay) / l * w * R / 2, Y = (bx - ax) / l * w * R / 2; M.face([q(ax + X, ay + Y), q(bx + X, by + Y), q(bx - X, by - Y), q(ax - X, ay - Y)], col, K.lamp, glow(k), [-s, 0, c]); }
  }
  /** On a stone's front, as it was given to stone(). */
  const cut = (M, id, x, z, h, t, a, R, col, k) => carve(M, id, x - Math.sin(a) * (t * .56 + .03), M.drop(x, z) + h * .6, z + Math.cos(a) * (t * .56 + .03), R, a, col, k);
  const around = (n, r, f, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; f(r * Math.cos(a), r * Math.sin(a), a, i); } };
  /** Turned so that its front looks at the middle, from the angle a. */
  const inward = (a) => a + Math.PI / 2, TOES = [[-2.6, 1.2, -.62], [0, 2.9, 0], [2.6, 1.2, .62]], DATES = [2.6, 3, 3.5, 4, 4.6];

  // Cross sections [forward, height, half width, half depth] perpendicular
  // to the centreline. Use local radial normals even inside a tight bend.
  function sweep(M, x, yaw, path, colour, grass = false, z = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), N = grass ? 14 : 16;
    const rings = path.map(([f,h,w,r], j) => {
      const a = path[Math.max(0,j-1)], b = path[Math.min(path.length-1,j+1)];
      const t = Math.atan2(b[1]-a[1],b[0]-a[0]);
      return Array.from({length:N}, (_,i) => {
        const u = TAU*i/N, k = .96+.08*hash(i,j,x);
        const dx = w*Math.cos(u)*k, dy = r*Math.sin(u)*k;
        const X = x+dx*c+(f-dy*Math.sin(t))*s, Z = z-dx*s+(f-dy*Math.sin(t))*c;
        return [X, h+dy*Math.cos(t)+M.drop(grass ? X : x, grass ? Z : z), Z];
      });
    });
    for (let j=1; j<rings.length; j++) for (let i=0; i<N; i++) {
      const n = (i+1)%N, A = rings[j-1], B = rings[j];
      const P = [A[i], A[n], B[n], B[i]], k = .91+.17*hash(i,j,x);
      M.face(P, colour.map(v=>v*k), K.concrete);
      if (grass && i<N/2 && hash(i,x,j)>.38) {
        const [a,b,d] = P[0].map((v,l)=>(v+P[1][l]+P[2][l])/3);
        for (const o of [-1,1]) M.face([[a-.1,b-.05,d],[a+.1,b-.05,d],[a+.17*o,b+.23+hash(j,i)*.2,d+.09]], colour,K.paint,[0,0,1],[0,1,0]);
      }
    }
    M.face(rings[0].slice().reverse(),colour,K.concrete);
    M.face(rings[rings.length-1],colour,K.concrete);
  }
  const MAKE = {
    seven(M) { around(7, 10, (x, z, a, i) => { const h = 4.4 + 1.5 * hash(i, 4); stone(M, x, z, h, 3.15, 1.14, inward(a), i % 3 ? GRANITE : SARSEN, i + 1, { lean: .55 }); carve(M, SEVEN[i], x - Math.cos(a) * 1.04, M.drop(x, z) + h * .55, z - Math.sin(a) * 1.04, .94, inward(a), AMBER, .8);
        carve(M, SEVEN[i], x + Math.cos(a)*.38, M.drop(x,z)+h*.55, z + Math.sin(a)*.38, .94, inward(a)+Math.PI, AMBER, .8); }, .2); lump(M, 0, M.drop(0, 0) + .3, 0, 1.9, .55, 1, .5, BASALT, 9, .5); trace(M, ringOf(7.2), .3, .07, CHALK); },
    eight(M) { around(8, 10, (x, z, a, i) => { const own = i === 5, h = own ? 5 : 3.6 + 1.2 * hash(i, 7); stone(M, x, z, h, 2.45, 1.2, inward(a), own ? WHITE : GRANITE, i + 21, { lean: .3 * (hash(i) - .3), splay:.55 }); }); trace(M, SIGNS.crown(4.4)[0], .24, .07, CHALK); },
    table(M) { const y = M.drop(0, 0); for (const [i,x] of [-5.6,-2.8,0,2.8,5.6].entries())
        stone(M,x,0,4.75-M.drop(x,0)+y,1.18,1.55,0,GRANITE,31+i,{top:.25});
      lump(M,0,y+5.18,0,7.5,.82,2.1,0,SARSEN,37,.74);
      for (let i=0;i<6;i++) lump(M,i*.74-1.85,y+6,.35*Math.sin(i*2),.24,.15,.2,i,[.71,.46,.22],i,.9);
      trace(M, SIGNS.vessel(1.5)[0], .16, .07, CHALK); },
    avenue(M) { for (let i = 0; i < 9; i++) for (const e of [-1, 1]) { const z = 30 - i * 7.5, x = e * (4.6 + .5 * hash(i, e)), h = 4.9 - i * .23 + .6 * hash(i, e, 3); stone(M, x, z, h, 1.85, .8, e * Math.PI / 2 + .2 * (hash(i, e) - .5), i % 2 ? GRANITE : SARSEN, i * 2 + e + 50, { lean: .25 * (hash(i, e, 5) - .5) }); if (i % 2 === 0) cut(M, SEVEN[(i / 2 + (e > 0 ? 3 : 0)) % 7], x, z, h, .8, e * Math.PI / 2, .42); }
      for (const x of [-1.6,1.6]) trace(M,[[x,32],[x,-31]],.56,.055,[.46,.38,.23]);
    },
    head(M) { const y = M.drop(0, 0); lump(M, 0, y + .7, -1.2, 5, 3.4, 4.6, 0, GRANITE, 61, .92, y + 1); lump(M, 0, y + 4.8, .5, 3.6, 3.5, 3.9, 0, SARSEN, 62, .95); // neck, and head
      sweep(M,0,0,[[2.6,4.35,2,1.25],[4,4.35,1.58,1.1],[5.3,4.18,1.13,.84],
        [6.4,3.72,.78,.54],[7,3.1,.4,.28],[7.28,2.47,.045,.04]], SARSEN);
      for (const e of [-1,1]) {
        for (let i=0;i<5;i++) {
          const x=e*(3.32-.16*Math.abs(i-2));
          sweep(M,x,e*-.19,[[-3.3,1+i*.65,.12,.09],[-1.7,1.6+i*.67,.61,.83],
            [.3,2.1+i*.65,.58,.74],[1.8,2.5+i*.58,.21,.24]],GRANITE);
        }
      }
      for (const e of [-1, 1]) { const a = -e * 1.18, X = e * 3.38, Z = 1.86; for (const [r, col, k, o] of [[.87, BASALT, 0, 0], [.64, AMBER, 1.5, .05], [.26, [1,.84,.45], 1.8, .1]]) { const P = Array.from({ length: 18 }, (_, i) => { const u = i / 18 * TAU; return [X + r * Math.cos(u) * Math.cos(a) - Math.sin(a) * o, y + 5.5 + r * Math.sin(u), Z + r * Math.cos(u) * Math.sin(a) + Math.cos(a) * o]; }); M.face(P, col, k ? K.lamp : K.paint, k ? glow(k) : [0, .8, 1], [-Math.sin(a), 0, Math.cos(a)]); } } },
    needle(M) { const y = M.drop(0, 0), h = 14.5; const R = [[3.9,-1],[3.65,1],[2.65,7],[1.95,12],[1.55,13.7],[.72,h]].map(([r,u]) =>
        Array.from({length:12},(_,i)=>{const a=i*TAU/12; return [r*Math.cos(a),y+u,1.6*clamp(Math.sin(a)*2,-1,1)];}));
      skin(M,R,SARSEN,71,[0,y+7,0],y+.7);
      SEVEN.forEach((s, i) => { const u = 2 + i * 1.62, d = 1.63;
        carve(M,s,0,y+u,d,.77,0,BASALT,0,.14);
        carve(M,SEVEN[6-i],0,y+u,-d,.77,Math.PI,BASALT,0,.14);
      });
    },
    doorway(M) { for (const [i, k] of [1, .74, .52].entries()) { const z = 2.6 - i * 2.6, w = 3.3 * k, h = 6 * k, y = M.drop(0, z); for (const e of [-1, 1]) stone(M, e * w, z, h + y - M.drop(e * w, z), 1.7 * k, 1.3 * k, 0, i % 2 ? SARSEN : GRANITE, 80 + i * 3 + e, { top: .08 }); lump(M, 0, y + h + .39 * k, z, w + 1.4 * k, .68 * k, .85 * k, 0, i % 2 ? GRANITE : SARSEN, 84 + i, .4); } const z = -2.72, y = M.drop(0, z), w = 3.3 * .52 - .3, h = 3.1; M.face([[-w, y, z], [w, y, z], [w, y + h, z], [-w, y + h, z]], [.3, .73, .72], K.lamp, glow(.55), [0, 0, 1]); M.face([[-w, y, z - .12], [w, y, z - .12], [w, y + h, z - .12], [-w, y + h, z - .12]], [.9, .62, .4], K.lamp, glow(.55), [0, 0, -1]); carve(M, 'mirror', 0, y + 1.75, z + .05, .55, 0, WHITE, 2); trace(M, [[0, 8], [0, -1.6]], .3, .07, CHALK); },
    stair(M) { const n = 39; for (let i = 0; i < n; i++) { const t = i / (n - 1), a = t * TAU * 2.1, r = 10.4 - 8.2 * t, x = r * Math.cos(a), z = r * Math.sin(a), h = .72 + .58*t; stone(M, x, z, h, 3.18 - 2.05*t, 1.1, a + Math.PI / 2 + .1, i % 4 ? GRANITE : SARSEN, 90 + i, { top: .06 }); } stone(M,0,0,3.15,1.95,1.8,0,SARSEN,136); },
    cairns(M) { DATES.forEach((r, i) => { const x = -12.4 + i * 6.1 + i * i * .16, y = M.drop(x, 0), C = i % 2 ? GRANITE : SARSEN, n = 3 + i; let q = r, h = y; for (let k = 0; k < n; k++) { const t = .62 + .12 * hash(i, k); M.turned(x, 0, [[q, h - (k ? 0 : .9)], [q * .96, h + t], [q * .8, h + t + .03]], 11 + i, C.map((v) => v * (.88 + .2 * hash(i, k, 2))), K.concrete); h += t; for (let b = 0; b < 9; b++) { const a = b / 9 * TAU + k + i, d = q * .89, w = .13 + .14 * hash(b, k, i), H = (.25 + .7 * hash(b, i, k)) * (.35 + i * .16); M.box(x + d * Math.cos(a) - w, x + d * Math.cos(a) + w, h, h + H, d * Math.sin(a) - w, d * Math.sin(a) + w, C, K.concrete); } q *= .76; } stone(M,x,0,h-y+.85,.78,.72,0,C,300+i); }); },
    ring(M) { const y = M.drop(0, 0), R = 5.1, n = 44, C = y + 5.5; for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU, d = Math.PI / n * R * 1.13, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]], P = [], k = .98 + .04 * hash(i, 3); for (const z of [-.75 * k, .75 * k]) for (const [s, r] of [[-1, -.78], [1, -.78], [1, .78], [-1, .78]]) P.push([u[0] * (R + r * k) + v[0] * s * d * (1 + r / R), C + u[1] * (R + r * k) + v[1] * s * d * (1 + r / R), z]); const c = (i % 5 ? GRANITE : SARSEN).map((q) => q * (.88 + .22 * hash(i))), mid = [u[0] * R, C + u[1] * R, 0]; for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]]) { const Q = f.map((j) => P[j]), m = [0, 1, 2].map((j) => (Q[0][j] + Q[1][j] + Q[2][j] + Q[3][j]) / 4); M.face(Q, c, K.concrete, [0, 0, 1], [m[0] - mid[0], m[1] - mid[1], m[2] - mid[2]]); } }
      for (const e of [-1,1]) lump(M,e*2.6,y+.14,0,1.6,1.08,1.26,0,GRANITE,130+e);
      const b = 1.04;
      M.bar([0,C,0],[0,C+R,0],.046,BASALT,K.concrete);
      M.turned(0, 0, [[.05, C - b], [b * .5, C - b * .866], [b * .866, C - b * .5], [b, C], [b * .866, C + b * .5], [b * .5, C + b * .866], [.05, C + b]], 24, [.76,.48,.16], K.concrete, [0,.9,1]); },
    egg(M) { const y = M.drop(0, 0), N = 18, J = 12, a = 3, H = 7.4, at = (i, j) => { const v = j / J * Math.PI, u = i / N * TAU, r = a * Math.sin(v) * (1 + .16 * Math.cos(v)); return [r * Math.cos(u), y + .1 + H / 2 - Math.cos(v) * H / 2, r * Math.sin(u)]; }, crack = (i, j) => j > 2 && j < 10 && i === 4, zig = (j) => (j % 2 ? .22 : .6), wide = (j) => .077 * Math.sin((j - 3) / 7 * Math.PI); for (let j = 0; j < J; j++) for (let i = 0; i < N; i++) { const P = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], m = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, (P[0][2] + P[2][2]) / 2], c = crack(i, j); if (c) { const L = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t), A = [L(P[0], P[1], zig(j) - wide(j)), L(P[0], P[1], zig(j) + wide(j)), L(P[3], P[2], zig(j + 1) + wide(j + 1)), L(P[3], P[2], zig(j + 1) - wide(j + 1))]; M.face([P[0], A[0], A[3], P[3]], SARSEN, K.concrete, [0, .3, 1], [m[0], m[1] - y - 3.7, m[2]]); M.face([A[1], P[1], P[2], A[2]], SARSEN, K.concrete, [0, .3, 1], [m[0], m[1] - y - 3.7, m[2]]); M.face(A, AMBER, K.lamp, glow(2.4), [m[0], m[1] - y - 3.7, m[2]]); } else M.face(j === 0 ? P.slice(1) : P, SARSEN.map((v) => v * (.93 + .07 * hash(i, j))), K.concrete, [0, .3, 1], [m[0], m[1] - y - 3.7, m[2]]); }
      around(15, 4.3, (x, z, q, i) => { const w = .9 + .6 * hash(i, 8); lump(M, x, M.drop(x, z) + w * .4, z, w * 1.2, w * 1.42, w * .9, q + 1.5, i % 3 ? GRANITE : BASALT, 140 + i, .8, M.drop(x, z) + .4); }); },
    wings(M) { for (const e of [-1, 1]) for (let i = 0; i < 7; i++) { const t = i / 6, x = e * (1.7 + 8.6 * t), z = 1.6 - 4.6 * t * t, h = 2.8+5.7*t;
        stone(M,x,z,h,1.44,.92,-e*.21,SARSEN,160+i+(e>0?9:0),{top:.38,splay:e*h*.33});
      }
    },
    claw(M) {
      for (const [i, [x,z,a]] of TOES.entries()) {
        const k = i === 1 ? 1.24 : .91;
        const path = [[-1,-1,1.8],[-.7,.6,1.65],[-.85,2,1.3],[-1,3.5,1.12],
          [-.5,4.4,1.14],[.35,4.68,1],[1.15,4.48,.8],[1.95,3.94,.61],
          [2.48,3.1,.42],[2.78,2.25,.22],[2.85,1.48,.035]];
        sweep(M, x, a, path.map(([f,h,r]) => [f*k,h*k,r*k,r*k]), SARSEN, false, z);
      }
    },
    sleeper(M) {
      // Turf follows the hillside. The crown curls back into the mantle.
      const turf = [.54, .55, .27], shade = [.43, .46, .21];
      sweep(M, 0, 0, [[-15,.1,.3,.2],[-12,.2,3.4,1],[-7,.3,5,2.5],[-2,.4,6,4.4],
        [2,.3,5.7,4.6],[6,.1,4.4,3.5],[9,.1,2,1],[10,0,.3,.3]], shade, true);
      sweep(M, 0, 0, [[6,-1,4,3.8],[7,1,4.3,4],[7.4,3,4,3.6],[7.29,3.86,3.87,3.34],[7,4.6,3.6,3],
        [5.7,5.5,3,2.35],[4.3,5.65,2.3,1.7],[3.2,5.3,1.5,1],[2.6,4.6,.5,.4]], turf, true);
      for (const e of [-1, 1]) {
        // Overlapping primaries, then shorter scalloped coverts.
        for (let i = 0; i < 6; i++) {
          const x = e * (.61 + i * .99), end = -15.6 + i * 1.55, h = 3.8 - i * .48;
          sweep(M, x, e * .19, [[end,.12,.1,.12],[end+1.6,.44,.82,.55],
            [-5,h*.65,1.04,1],[-1,h,1.15,1.2],[3,h*.8,1,1.1],[5,.2,.3,.4]], shade, true);
          const z = -6.6 + .78*i, u = 4.95 - .099*i*i;
          sweep(M, x, e*.09, [[z,u-1.45,.18,.14],[z+.8,u-1.1,.91,.55],
            [0,u-.28,1.15,.82],[2.6,u-.56,1.12,.96],[5,u-1.7,.65,.7],[6,.1,.2,.2]], turf, true);
        }
      }
    },
    turf(M, w) { const R = w.r * .84; for (const P of SIGNS[w.symbol](R)) trace(M, P, R * .085, .12, CHALK); },
    bearing(M, w) { const y = M.drop(0, 0); lump(M, 0, y + .75, -.5, 1.35, 1.35, .95, .1, w.symbol === 'mirror' ? BASALT : GRANITE, hash(w.x) * 90, .7, y + .5); carve(M, w.symbol, 0, y + 1.15, .56, .56, 0, AMBER, 1.1, .1); if (w.symbol === 'mirror') carve(M, w.symbol, 0, y + 1.15, -1.56, .56, Math.PI, WHITE, .7, .1); trace(M, [[0, .9], [0, 3.9]], .14, .07, CHALK); trace(M, [[-.5, 3.2], [0, 3.95], [.5, 3.2]], .14, .07, CHALK); trace(M, ringOf(2.4), .1, .07, CHALK); if (w.symbol === 'wing' || w.symbol === 'feather') SH.bird(M, .2, y + 2.05, -.5, .5, WHITE); },
    staves(M, w) { around(7, 3.6, (x, z, a, i) => { const y = M.drop(x, z), h = 2.7 + .5 * hash(i, w.x), k = .16, X = x * (1 - k), Z = z * (1 - k); M.bar([x, y - .4, z], [X, y + h, Z], .1, WOOD, K.wood); const o = .02; M.face([[X, y + h - .1, Z], [X + Math.cos(a + 1.57) * .5, y + h - .2, Z + Math.sin(a + 1.57) * .5], [X + Math.cos(a + 1.57) * .42, y + h - 1.05, Z + Math.sin(a + 1.57) * .42], [X, y + h - .8, Z]], RED, K.paint, [0, 0, 1], [Math.cos(a), 0, Math.sin(a)]); M.face([[X - Math.cos(a) * o, y + h - .1, Z - Math.sin(a) * o], [X + Math.cos(a + 1.57) * .5, y + h - .2, Z + Math.sin(a + 1.57) * .5], [X + Math.cos(a + 1.57) * .42, y + h - 1.05, Z + Math.sin(a + 1.57) * .42], [X, y + h - .8, Z]], RED, K.paint, [0, 0, 1], [-Math.cos(a), 0, -Math.sin(a)]);
      M.turned(X, Z, [[.02, y + h], [.17, y + h + .12], [.17, y + h + .2], [.02, y + h + .32]], 7, i % 2 ? WHITE : AMBER, i % 2 ? K.concrete : K.lamp, i % 2 ? [0, .2, 1] : glow(1.3)); }); for (const P of SIGNS[w.symbol](2)) trace(M, P, .13, .07, CHALK); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 2.6 + .5 * hash(i, 3); lump(M, r * Math.cos(a), M.drop(r * Math.cos(a), r * Math.sin(a)) + .06, r * Math.sin(a), .17, .12, .14, a, GRANITE, i, .8); } },
  };
  const ringOf = (r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [r * Math.cos(i / n * TAU), r * Math.sin(i / n * TAU)]);

  const frame = (w) => (w.yaw || 0) + Math.PI; // as shapes.js: its +z looks the way of yaw
  function build(w, at) { const M = WK.maker().on(at.y); M.at(w.x, at.y(w.x, w.z), w.z, frame(w)); MAKE[w.kind](M, w); return M.mesh(); }

  /** What stands in the way, about its own middle: [x, z, w, d]. */
  const ring = (n, r, w, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * TAU; return [r * Math.cos(a), r * Math.sin(a), w, w]; });
  const SOLID = {
    seven: [...ring(7, 10, 1.5, .2), [0, 0, 3, 1.6]], eight: ring(8, 10, 1.5), table: [-5.6,-2.8,0,2.8,5.6].map(x=>[x,0,1.2,1.55]), avenue: Array.from({ length: 18 }, (_, i) => [(i % 2 ? 1 : -1) * 4.85, 30 - (i >> 1) * 7.5, 1, 1.5]),
    head: [[0, -.6, 8.6, 8.2]], needle: [[0, 0, 4.4, 4.4]], doorway: [1, .74, .52].flatMap((k, i) => [-1, 1].map((e) => [e * 3.3 * k, 2.6 - i * 2.6, 1.6 * k, 1.2 * k])).concat([[0, -2.75, 2.6, .3]]), stair: Array.from({ length: 39 }, (_, i) => { const t = i / 38, a = t * TAU * 2.1, r = 10.4 - 8.2 * t; return [r * Math.cos(a), r * Math.sin(a), 1.3, 1.3]; }).concat([[0, 0, 1.5, 1.5]]),
    cairns: DATES.map((r, i) => [-12.4 + i * 6.1 + i * i * .16, 0, r * 1.75, r * 1.75]), ring: [[-2.6, 0, 1.8, 2.4], [2.6, 0, 1.8, 2.4], [0, 0, 3.6, 1.4]], egg: [[0, 0, 7.6, 7.6]], wings: [-1, 1].flatMap((e) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [e * (1.7 + 8.6 * t), 1.6 - 4.6 * t * t, 1.3, .9]; })),
    claw: [[-2.4, 1.5, 2.6, 3.4], [0, 2, 3.6, 4], [2.4, 1.5, 2.6, 3.4]], sleeper: [[0, -3.4, 13.4, 17], [0, 7.6, 7.7, 7], [0,-13,5,3]], turf: [], bearing: [[0, -.5, 2.3, 1.6]], staves: ring(7, 3.5, .3),
  };
  const solid = (w) => { const a = frame(w), c = Math.cos(a), s = Math.sin(a); return (SOLID[w.kind] || []).map(([x, z, p, d]) => [w.x + x * c - z * s, w.z + x * s + z * c, p, d, a]); };

  /** Room for them. The furniture goes from the plan itself, not only from its squares, so that it stays away when they are dealt out again. */
  function settle(g, L, WK2 = WK) {
    const P = WK2 && WK2.plan(g); if (!P) return null; const on = (q) => L.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < w.r + 1.2);
    for (const w of L) P.camps.push({ x: w.x, z: w.z, r: w.r + (w.set === 'great' ? 8 : 3), floor: w.r * (w.set === 'staves' || w.set === 'bearing' ? .8 : .96), wild: true });
    for (const A of [P.props, P.base && P.base.props]) if (A) for (let i = A.length; i--;) if (on(A[i])) { if (A[i].block) A[i].block.off = true; A.splice(i, 1); }
    for (const w of L) for (const [x, z, p, d, yaw] of solid(w)) { const c = Math.cos(yaw), s = Math.sin(yaw), b = { rings: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, v]) => [x + u * p / 2 * c - v * d / 2 * s, z + u * p / 2 * s + v * d / 2 * c])], works: 'shrine', x, z, w: p, depth: d, height: 3 }; P.blocks.push(b); if (P.base && P.base.blocks) P.base.blocks.push(b); }
    if (P.reindex) P.reindex(); return P;
  }

  /** Come upon: on foot or at the wheel, from beside it; what is drawn in the turf, from the air as well. */
  function seen(w, me) { const d = Math.hypot(w.x - me.x, w.z - me.z), up = me.up || 0; return w.set === 'turf' && up > 12 ? up < 240 && d < w.r + up * .7 : up < 26 && d < w.r + (w.set === 'great' ? 9 : 5); }
  function next(L, found, x, z) { let b = null, m = 1e9; for (const w of L) { if (found.has(w.id)) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < m) { m = d; b = w; } } return b; }
  /** What a find brings: { pays, set: the set it completes, or '', all: whether that was the last of them }. */
  /** The lore radar: what is not found yet, the nearest first. → [{ w, d, a: by compass (0 north, clockwise), near: 0 a long way off .. 1 at hand }] */
  const REACH = 1000; function radar(L, found, x, z) { return L.filter((w) => !found.has(w.id)).map((w) => { const d = Math.max(0, Math.hypot(w.x - x, w.z - z) - w.r); return { w, d, a: (Math.atan2(w.x - x, -(w.z - z)) + TAU) % TAU, near: Math.max(0, Math.min(1, 1 - (d - 20) / (REACH - 20))) }; }).sort((p, q) => p.d - q.d); }
  /** What it says of one: how far, more roughly the further off; and, from where it can tell, what sort of thing. */
  function reading(q) { const s = q.d < 100 ? 5 : q.d < 400 ? 10 : 50, d = Math.round(q.d / s) * s; return { far: q.d < 12 ? 'Right here' : d < 1000 ? d + ' m' : (d / 1000).toFixed(1) + ' km', what: q.d < 450 ? KIND[q.w.set] : 'Something old' }; }
  const KIND = { great: 'Great stone', turf: 'Cut in the turf', bearing: 'Bearing stone', staves: 'Ring of staves' };
  /** Between one ping and the next (s): the nearer, the sooner. */
  const beat = (near) => 3.4 - 2.8 * near;
  function worth(L, found, w) { const left = (f) => L.some((q) => f(q) && !found.has(q.id) && q.id !== w.id); return { pays: w.pays, set: left((q) => q.set === w.set) ? '' : w.set, all: !left(() => true) }; }
  /** The picture of a great work: art/plate-<name>.webp, drawn by Codex. The small ones have none. */
  const plate = (w) => (w.set === 'great' ? 'wild-' + w.kind : ''), PLATES = Object.keys(GREAT).map((k) => 'wild-' + k);
  return { lay, settle, build, solid, seen, next, radar, reading, beat, REACH, worth, plate, PLATES, GREAT, SETS, FULL, SETPAYS, ALLPAYS, MAKE };
});
