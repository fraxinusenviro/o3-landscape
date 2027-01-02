/* OZONE Coastal Systems: a stretch of coast made from its history (coast.js).
 *
 * generate(settings) runs the history in order, each part working on what the last one left:
 *   inherit   the ground under ice and the lower sea's rivers                     coastgeology.js
 *   erode     the sea come up over it, the headlands cut back, the cut counted     coastgeology.js, coastwaves.js
 *   build     that sand and stone, and the shelf's, laid out along the shore      coastforms.js
 *   storms    any storms the coast has had, one after another                     coaststorm.js
 *   finish    where the tide gets to, ponds, what the ground is, what lives there  coasttide.js, here
 * The same settings always make the same coast, storms included, so a coast is kept as a short code.
 *
 * It is landscape with the logic of a coast, not a prediction of one: no rate, height or volume here has been fitted to a place.
 * The presets are ARCHETYPES: each has the habits of the coast it is named after and none of its geography.
 *
 * Heights are metres from mean sea level; x east, z south, the open sea to the south. world() is a square of it as Studio takes one,
 * region() the whole of it as the Island renderer does. No DOM; runs in coastworker.js. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves'), require('./coastgeology'), require('./coastforms'), require('./coasttide'), require('./coaststorm'), require('./coastrock')); else root.OzoneCoast = factory(root.OzoneCoastKit, root.OzoneCoastWaves, root.OzoneCoastGeology, root.OzoneCoastForms, root.OzoneCoastTide, root.OzoneCoastStorm, root.OzoneCoastRock); })(typeof self !== 'undefined' ? self : this, function (K, W, Geo, Forms, Tide, Storm, Rock) {
  'use strict';
  const { clamp, lerp, sm } = K;
  /* The settings: [key, code, least, most, as it comes, step]; a list in place of least: a choice. */
  const PRESET_IDS = ['atlantic', 'granite', 'archipelago', 'cobble', 'barrier', 'spits', 'macrotidal', 'redshore'];
  const FIELDS = [
    ['preset', 'ps', PRESET_IDS, null, 'atlantic'], ['seed', 'sd', 1, 999999, 4211, 1], ['grid', 'gr', [385, 513, 769, 1025], null, 769], ['size', 'ex', 3000, 9000, 6000, 500],
    ['relief', 'rl', 5, 300, 48, 1], ['rugged', 'ru', 0, 2, 1, .05], ['strike', 'st', 0, 175, 62, 1], ['till', 'tl', 0, 3, 1, .05], ['drumlins', 'dr', 0, 2, 1, .05], ['ice', 'ic', 90, 270, 155, 5], ['wear', 'we', 0, 1, .5, .05], ['drown', 'dn', -6, 15, 0, .5], ['shelf', 'sh', 2, 20, 8, .5],
    ['tide', 'td', 0, 16, 2, .1], ['regime', 'rg', ['semidiurnal', 'mixed', 'diurnal'], null, 'semidiurnal'],
    ['from', 'fr', 110, 250, 200, 5], ['hs', 'hs', .3, 4, 1.6, .1], ['period', 'pd', 4, 16, 9, .5], ['spread', 'sp', 4, 35, 16, 1], ['wind', 'wi', 0, 2, 1, .05],
    ['years', 'yr', 0, 6000, 3000, 100], ['attack', 'at', 0, 3, 1, .05], ['sand', 'sa', 0, 3, 1, .05], ['shelfSand', 'ss', 0, 4000, 2400, 50], ['coarse', 'co', 0, 1, 0, .05], ['mud', 'mu', 0, 1, 0, .05], ['sweep', 'sw', 400, 6000, 3000, 100], ['bars', 'ba', 0, 2, 1, .05], ['marsh', 'ma', 0, 2, 1, .05], ['creeks', 'cr', 0, 2, 1, .05],
  ];
  const FIELD = Object.fromEntries(FIELDS.map((f) => [f[0], f]));
  /* A coast's row of slots from west to east (coastgeology.js SLOT: [kind, share of the width, changes]) and its settings. */
  const PRESETS = {
    atlantic: { name: 'Atlantic shore', about: 'A granite headland, a cove, a wasting drumlin, and a barrier beach across a drowned valley with a lagoon and marsh behind it.', slots: [['granite', 1.15], ['cove', .5], ['drumlin', .75], ['bay', 2.3], ['drumlin', .9, { isle: { at: .42, off: 430, r: 150 } }]], set: {} },
    granite: { name: 'Granite coast', about: 'Scoured whalebacks, joints worn into gulches, reefs offshore and a few small beaches in the coves. After the shore about Peggy’s Cove.', slots: [['granite', 1.4], ['cove', .4], ['granite', 1], ['cove', .55], ['granite', 1.5]], set: { relief: 42, rugged: 1.25, till: .3, drumlins: .1, hs: 2, period: 11, sand: .6, shelfSand: 500, coarse: .35, sweep: 1500, from: 190, tide: 1.9 } },
    archipelago: { name: 'Drowned archipelago', about: 'Folded rock and till sunk deep: skerries, drowned ridges, sheltered channels and low islands. After the Eastern Shore.', slots: [['rock', 1, { out: 650 }], ['estuary', .6], ['rock', .7, { out: 500, isle: { at: .5, off: 520, r: 130 } }], ['cove', .5], ['rock', .9, { out: 700 }], ['estuary', .6], ['rock', 1, { out: 450 }]], set: { relief: 30, rugged: 1.9, strike: 74, drown: 7, drumlins: .8, hs: 1.3, sand: .6, shelfSand: 500, sweep: 900, wear: .7, shelf: 4.5, marsh: 1.2 }, isles: 22 },
    cobble: { name: 'Drumlin and cobble shore', about: 'Drumlins cut to bluffs, their stones thrown up in steep cobble ridges between them, with ponds and marsh behind. After Lawrencetown.', slots: [['drumlin', .8], ['bay', 1, { out: -520 }], ['drumlin', .8], ['bay', 1.2, { out: -700 }], ['drumlin', .9]], set: { relief: 26, drumlins: 1.25, till: 1.5, hs: 1.8, coarse: .5, attack: 1.3, wind: .5, sweep: 2200, shelfSand: 1000, bars: .7 } },
    barrier: { name: 'Barrier beach and lagoon', about: 'One long sand barrier with several lines of dunes, a wide shallow lagoon and a great deal of marsh. After Martinique Beach.', slots: [['rock', .7], ['bay', 4, { out: -1250, low: 900 }], ['drumlin', .8]], set: { relief: 30, sand: 1.35, shelfSand: 2300, wind: 1.35, sweep: 4500, marsh: 1.35, till: 1.2 } },
    spits: { name: 'Spits and tidal flats', about: 'Not enough sand to close its bays: spits with hooked ends, wide flats and low dunes. After Conrad’s Beach.', slots: [['drumlin', .8], ['bay', 1.9, { out: -900 }], ['till', .5], ['bay', 1.7, { out: -800 }], ['drumlin', .7]], set: { relief: 22, sand: .6, shelfSand: 800, sweep: 2400, drumlins: 1, wind: .8, mud: .05, from: 205, years: 2500 } },
    macrotidal: { name: 'Great tides', about: 'A tide of twelve metres over mud and sandstone: flats a kilometre wide at low water, tidal rivers, cliffs cut at the top of the tide. After the Minas Basin.', slots: [['sandstone', 1.3], ['estuary', 1.1, { out: -1300 }], ['flat', 1], ['sandstone', .9], ['estuary', .8, { out: -900 }], ['sandstone', .8]], set: { relief: 42, rugged: .6, drumlins: 0, till: .6, tide: 12, hs: .8, period: 5, mud: .85, attack: 2, sand: .7, shelfSand: 500, bars: 0, wind: .15, sweep: 1500, marsh: 1.5, creeks: 1.3, shelf: 5, lowstand: 20 } },
    redshore: { name: 'Sandstone strait', about: 'Low cliffs of soft red sandstone, warm shallow water with bars, thin barriers and broad bays. After the Northumberland Strait.', slots: [['sandstone', 1.2], ['bay', 1.5, { out: -800 }], ['sandstone', .9], ['cove', .4, { hard: .3, gran: 0 }], ['sandstone', .8], ['bay', 1, { out: -600 }]], set: { relief: 18, rugged: .5, drumlins: 0, till: .8, tide: 1.8, regime: 'mixed', hs: 1, period: 6, attack: 2.4, sand: 1, shelfSand: 1300, bars: 1.7, sweep: 2400, shelf: 3, wind: .8 } },
  };

  function settings(o) {
    o = o || {}; const id = PRESET_IDS.includes(o.preset) ? o.preset : 'atlantic', P = PRESETS[id], s = {};
    for (const [k, , lo, hi, d, step] of FIELDS) { const v = o[k] != null ? o[k] : P.set[k] != null ? P.set[k] : d; if (Array.isArray(lo)) s[k] = lo.includes(v) ? v : lo.find((e) => String(e) === String(v)) ?? d; else { const q = Number.isFinite(+v) ? clamp(+v, lo, hi) : d; s[k] = +(Math.round(q / step) * step).toFixed(3); } }
    s.preset = id; s.storms = (Array.isArray(o.storms) ? o.storms : []).slice(-8).map(Storm.settings); return s;
  }
  /** Only what differs from the preset is written: `atlantic-sd4211-td25…`; storms follow as `x…`. */
  function encode(o) { const s = settings(o), d = settings({ preset: s.preset }), out = [s.preset, 'sd' + s.seed]; for (const [k, c, a, , , step] of FIELDS) if (k !== 'preset' && k !== 'seed' && s[k] !== d[k]) { const v = Array.isArray(a) ? a.indexOf(s[k]) : Math.round(s[k] / step); out.push(c + (v < 0 ? 'n' + -v : v)); } for (const x of s.storms) out.push('x' + Storm.encode(x)); return out.join('-'); }
  function decode(code) { const t = String(code || '').split('-'), o = { preset: t[0], storms: [] }; if (!PRESET_IDS.includes(t[0])) return null; for (const q of t.slice(1)) { if (q[0] === 'x') { const x = Storm.decode(q.slice(1)); if (x) o.storms.push(x); continue; } const m = /^([a-z]{2})(n?)(\d+)$/.exec(q); if (!m) return null; const f = FIELDS.find((e) => e[1] === m[1]); if (!f) return null; const v = (m[2] ? -1 : 1) * +m[3]; o[f[0]] = Array.isArray(f[2]) ? f[2][v] : v * f[5]; } return settings(o); }
  /** A square of a coast, as a project names it: the coast's code, then where its middle is (m east, m south) and the tide it was taken
   *  at (cm), when they are not 0. */
  const sourceId = (s, at) => 'proc:coast:' + encode(s) + (at && (at.at || at.level) ? ':' + [(at.at || [0, 0])[0], (at.at || [0, 0])[1], (at.level || 0) * 100].map(Math.round).join(':') : '');
  const SOURCE = /^proc:coast:([a-z0-9-]+)(?::(-?\d+):(-?\d+):(-?\d+))?$/, parseSource = (v) => { const m = SOURCE.exec(String(v || '')); return m ? decode(m[1]) : null; }, placeOf = (v) => { const m = SOURCE.exec(String(v || '')); return m && m[2] != null ? { at: [+m[2], +m[3]], level: +m[4] / 100 } : { at: [0, 0], level: 0 }; };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** What a place is made of (R.ground) and the words for it. */
  const GROUND = ['Soil', 'Bedrock', 'Boulders', 'Cobble and gravel', 'Sand', 'Mud', 'Low marsh', 'High marsh', 'Dune', 'Till bluff', 'Fresh wetland'], g_ = { SOIL: 0, ROCK: 1, BOULDER: 2, COBBLE: 3, SAND: 4, MUD: 5, LOW: 6, HIGH: 7, DUNE: 8, TILL: 9, FRESH: 10 };

  /** opts: progress(message); bare: stop at the heights, before the storms and the tide; keep(ground), ground: the ground the ice left, given out
   *  and taken back, for one coast made at several ages. */
  function generate(o, opts) {
    const s = settings(o), say = (opts && opts.progress) || (() => {}), t0 = now(), P = PRESETS[s.preset], ms = {}, n = s.grid; let t = t0; const lap = (k) => { ms[k] = Math.round(now() - t); t = now(); };
    const full = { ...s, slots: P.slots, shore: P.shore == null ? .02 : P.shore, lowstand: P.set.lowstand || 16, isles: P.isles || 0 }, T = Tide.of(s), trains = W.climate({ from: s.from, spread: s.spread, height: s.hs, period: s.period });
    say('The ground the ice left…'); const old = opts && opts.ground, L = old ? structuredClone(old) : Geo.inherit(full, n); lap('inherit'); if (opts && opts.keep) opts.keep(structuredClone(L));  const first = L.H.slice();
    say(`${s.years} years of the sea…`); const E = Geo.erode(full, L, 0, trains); lap('erode'); const worn = L.H.slice();
    say('Sharing out the sand…'); const B = Forms.build(full, L, E, T, trains); lap('build'); if (!B) throw new Error('These settings leave no coast on the map');
    const R = { s, n, cell: L.G.cell, size: s.size, G: L.G, T, trains, H: L.H, first, worn, rock: L.rock, till: L.till, hard: L.hard, gran: L.gran, lag: E.lag, retreat: E.retreat, B, L, ms, storms: [], budget: { cut: E.cut, freed: E.sand.reduce((a, b) => a + b, 0), stones: E.stone.reduce((a, b) => a + b, 0), mud: E.mud, built: B.built } };
    if (opts && opts.bare) return R;
    weather(R, s.storms, say); lap('weather'); ms.total = Math.round(now() - t0); return R;
  }
  /** Storms put through a coast, one after another, and the coast finished again. On one already finished it goes on from the ground
   *  as the last storm left it, so adding a storm to a coast and making it with that storm in its settings come to the same. */
  function weather(R, list, say) {
    if (R.raw) { R.H.set(R.raw.H); R.B.peat.set(R.raw.peat); } for (const x of list) { if (say) say('A storm…'); R.storms.push(Storm.run(R, x)); }
    R.s = { ...R.s, storms: R.storms.map((x) => Storm.settings(x)) }; Object.defineProperty(R, 'raw', { value: { H: R.H.slice(), peat: R.B.peat.slice() }, configurable: true, enumerable: false }); if (say) say('Letting in the tide…'); return finish(R);
  }
  /** What of a coast is sent from the worker to the page: everything world(), region(), summary() and coastread.js ask for, and nothing
   *  that cannot be copied. */
  function light(R) {
    const { B, L } = R, pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]])), span = (q) => ({ ...q, river: q.river ? { x: q.river.x, head: q.river.head } : null, inlet: q.inlet ? { ...q.inlet, span: null } : null });
    return { ...R, rock: R.rock, L: { rivers: L.rivers.map((r) => ({ line: r.line, bed: r.bed, x: r.x, head: r.head })), isles: L.isles, drums: L.drums }, B: { ...pick(B, ['y', 'big', 'dir', 'lost', 'built', 'sand', 'coarse', 'peat', 'dune', 'marsh', 'back', 'ties', 'hooks', 'creeks', 'channels']), line: B.line.map((p) => pick(p, ['x', 'z', 'nx', 'nz', 'a', 'b', 'wide', 'drift', 'hs', 'grain', 'angle'])), spans: B.spans.map(span) } };
  }

  /** Where the tide gets to, what stands where it does not, what the ground is and what lives there: all from the heights. */
  function finish(R) {
    const { n, cell, H, T, B, G, s, rock, till } = R, N = n * n, A2 = cell * cell, half = G.half, { sand, peat, coarse, dune, marsh, muddy } = B;
    const seeds = []; for (let i = 0; i < n; i++) if (H[(n - 1) * n + i] < -1) seeds.push((n - 1) * n + i); for (let j = n - 1; j > 0 && H[j * n] < -3; j--) seeds.push(j * n); for (let j = n - 1; j > 0 && H[j * n + n - 1] < -3; j--) seeds.push(j * n + n - 1);
    let join = K.joinLevel(H, n, seeds); const pond = new Float32Array(N).fill(NaN), att = new Float32Array(N).fill(1), lag = new Float32Array(N), fresh = new Uint8Array(N);
    // Hollows above the tide: a lake where one is large, a groundwater pool in sand, a bog (filled) where it is small.
    const hole = new Uint8Array(N); for (let k = 0; k < N; k++) hole[k] = join[k] - H[k] > .04 && join[k] < 1e9 ? 1 : 0; const g = K.groups(hole, n), sum = new Float64Array(g.count + 1), deep = new Float64Array(g.count + 1), lip = new Float64Array(g.count + 1); for (let k = 0; k < N; k++) { const q = g.id[k]; if (q) { sum[q] += sand[k] > .5 ? 1 : 0; deep[q] = Math.max(deep[q], join[k] - H[k]); lip[q] = join[k]; } }
    const FILLED = .6 + 1.1 * Math.min(1, s.years / 6000); // metres of hollow that peat has filled in the time there has been
    const gw = T.mhw * .35 + .35, kept = new Uint8Array(g.count + 1);
    for (let k = 0; k < N; k++) { const q = g.id[k]; if (!q) continue; const area = g.size[q] * A2, sandy = sum[q] / g.size[q] > .5;
      if (lip[q] <= T.hat) { pond[k] = join[k]; kept[q] = 1; } // filled by the tide and left to its lip
      else if (B.big[k] < 0 && B.y[k] > 0 && B.y[k] < 2200 && area > 2500 && H[k] < gw + .5 && !sandy) { pond[k] = Math.min(join[k], gw + .35); fresh[k] = 1; } // cut off behind a barrier
      else if (sandy || sand[k] > .5) { const w = gw + .1 * Math.min(6, B.y[k] / 60); pond[k] = w > H[k] ? Math.min(w, join[k]) : NaN; fresh[k] = 1; }
      else if (area > 9000 && deep[q] > 2 && join[k] - H[k] > FILLED) { pond[k] = join[k]; fresh[k] = 1; } // and its shallow edge a fen
      else { peat[k] += join[k] - H[k]; H[k] = join[k] + .02; fresh[k] = 2; } }
    join = K.joinLevel(H, n, seeds);
    // Behind each inlet: how much of the tide gets through, and how late.
    const tides = []; for (const q of B.lagoons) { const c = q.inlet, area = Math.max(1, q.area - q.len * 160), sec = (c ? c.w * (c.depth + .4) : q.kind === 'spit' ? 1e5 : 0) + (q.breach || 0); q.sec = sec; if (!sec) { q.att = 0; q.lag = 0; continue; } const th = Tide.through(T, area, sec); q.att = th.att; q.lag = th.lag; tides.push(q); }
    for (let k = 0; k < N; k++) if (B.back[k]) { const i = B.who[k], q = i >= 0 ? B.pts[i].span || B.pts[i].near : null, p = q && q.att ? q : tides[0]; if (!p) continue; const c = p.inlet; let u = 1; if (c) { const x = (k % n) * cell - half, z = ((k / n) | 0) * cell - half; u = sm(20, 260, Math.hypot(x - c.x, z - c.z)); } att[k] = lerp(1, p.att, u); lag[k] = p.lag * u; }
    { const a = K.blur(att, n, 2, 2), b = K.blur(lag, n, 2, 2); att.set(a); lag.set(b); }
    // The sea as it usually is, over the finished bed.
    const F = W.field(H, n, cell, 0, R.trains), hsMax = R.s.hs, share = Tide.drownedShare(T), wet = new Float32Array(N), ground = new Uint8Array(N), salt = new Float32Array(N), kelp = new Uint8Array(N), eel = new Uint8Array(N);
    const mean = K.blur(H, n, Math.max(2, Math.round(45 / cell)), 4), sharp = (k) => H[k] - mean[k]; const rv = B.pts.length ? R.L.rivers : [];
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const h = H[k], a = Math.max(.05, att[k]), in_ = join[k] <= T.hat * a + .02; wet[k] = in_ ? share(Math.max(h, join[k] > h + .05 && join[k] < T.hat ? T.lat : h) / a) : pond[k] > h ? 1 : 0;
      const gx = (H[k + (i < n - 1 ? 1 : 0)] - H[k - (i > 0 ? 1 : 0)]) / (2 * cell), gz = (H[j < n - 1 ? k + n : k] - H[j > 0 ? k - n : k]) / (2 * cell), slope = Math.hypot(gx, gz), loose = sand[k] + peat[k], x = i * cell - half, z = j * cell - half;
      let m;
      if (h > T.hat + .35) { // dry land
        m = fresh[k] ? g_.FRESH : sand[k] > .25 && B.y[k] > -50 ? (dune[k] > .1 ? g_.DUNE : coarse[k] > .48 ? g_.COBBLE : g_.SAND) : slope > .5 && till[k] > 1 ? g_.TILL : slope > .62 || till[k] < .12 && R.hard[k] > .5 && sharp(k) > .8 ? g_.ROCK : g_.SOIL;
        if (m === g_.SOIL && h < T.hat + 1.2 + F.power[k] * 0 && slope > .2 && F.hs[Math.min(N - 1, k + n)] > .2) m = R.hard[k] > .55 && till[k] < 1.2 ? g_.ROCK : g_.COBBLE;
      } else if (marsh[k] && h > T.mhw - .75) m = h > T.mhw * a - .08 ? g_.HIGH : g_.LOW;
      else if (fresh[k] && pond[k] !== pond[k]) m = g_.FRESH;
      else if (loose > .12) m = peat[k] > sand[k] || muddy[k] > .5 ? g_.MUD : coarse[k] > .48 ? g_.COBBLE : g_.SAND;
      else if (R.lag[k] > .3) m = g_.BOULDER; else if (till[k] > .5 && h > T.mlw) m = R.lag[k] > .08 ? g_.BOULDER : g_.COBBLE;
      else if (R.hard[k] > .42 && sharp(k) > -.25 - (R.gran[k] > .5 ? .9 : 0)) m = g_.ROCK; else if (h < -26 || F.hs[k] < .12) m = g_.MUD; else m = h > -5 && R.hard[k] > .5 ? g_.BOULDER : s.mud > .2 && s.mud + .45 * ready(R).veg(x / 210 + 40, z / 210) > .62 ? g_.MUD : g_.SAND;
      ground[k] = m;
      const dp = T.mlw - h; if (dp > -.4 && dp < 13 && (m === g_.ROCK || m === g_.BOULDER) && F.hs[k] > .25 * hsMax * .8) kelp[k] = Math.round(255 * sm(-.4, 1, dp) * (1 - sm(8, 13, dp)) * clamp(.75 + .6 * Math.sin(x / 31 + 2 * Math.sin(z / 47)) * Math.sin(z / 27), 0, 1));
      if (dp > -.15 && dp < 2.8 && (m === g_.SAND || m === g_.MUD) && F.hs[k] < .3 && in_) eel[k] = Math.round(255 * sm(-.15, .35, dp) * (1 - sm(1.8, 2.8, dp)) * clamp(.6 + .9 * Math.sin(x / 53 + 3 * Math.sin(z / 61)) * Math.cos(z / 39), 0, 1));
      let sl = in_ || h < T.hat && B.y[k] < 0 ? 31 : 0; if (sl && B.back[k]) { let r = 0; for (const q of rv) r = Math.max(r, Math.exp(-Math.hypot(x - q.x, z - q.head) / 700)); sl *= (1 - .75 * r) * (.55 + .45 * a); } else if (pond[k] > h) sl = lip[g.id[k]] && B.back[k] ? 4 : sl && lip[g.id[k]] <= T.hat ? 30 : .5; salt[k] = sl;
    }
    R.rocks = null; Object.assign(R, { join, pond, att, lagT: lag, wet, ground, salt, kelp, eel, hs: F.hs, th: F.th, power: F.power, gw, fresh, sharp: null });
    R.line = B.line.map((p) => ({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, a: p.a, drift: p.drift, hs: p.hs, b: p.b, grain: p.grain })); return R;
  }

  /** The length of shore at mean sea level, and its lines (m), for the map and the numbers. */
  function shoreline(R, level) { const { n, cell, H, join, G } = R, F = new Float32Array(n * n); const e = level || 0; for (let k = 0; k < F.length; k++) F[k] = join[k] <= e ? H[k] - e : Math.max(.02, H[k] - e, join[k] - e); return K.contours(F, n, 0).map((l) => l.map(([i, j]) => [i * cell - G.half, j * cell - G.half])); }
  /** What a coast came to, in numbers. */
  function summary(R) { const A2 = R.cell * R.cell, c = new Float64Array(GROUND.length); let flat = 0, lagoon = 0; for (let k = 0; k < R.H.length; k++) { c[R.ground[k]] += A2; if (R.wet[k] > .01 && R.wet[k] < .99 && R.join[k] < R.T.hat) flat += A2; if (R.B.back[k] && R.H[k] < R.T.mhw) lagoon += A2; }
    return { shore: shoreline(R).reduce((t, l) => t + K.lengthOf(l), 0), intertidal: flat, lagoon, marsh: c[g_.LOW] + c[g_.HIGH], dune: c[g_.DUNE], budget: R.budget, drift: R.B.dir > 0 ? 'east' : 'west', spans: R.B.spans.map((q) => ({ kind: q.kind, len: q.len, x: q.mid, sand: q.sand + q.stone, cut: q.cut, shelf: q.shelfSand * R.s.sand, river: q.riverSand * R.s.sand, need: q.need, share: q.share, grain: q.grain, inlet: q.inlet ? { w: q.inlet.w, depth: q.inlet.depth } : null, att: q.att, lag: q.lag, prism: q.prism })), ties: R.B.ties.map((t) => ({ gap: t.gap, tied: t.tied, top: t.top })), storms: R.storms }; }

  /* ------------------------------------------------------------------------------ the biomes the other renderers know */
  /** A node's biome, by its name in procworld.js. */
  function biomeAt(R, k) {
    const { H, T, ground, n, s } = R, h = H[k], m = ground[k]; if (h < T.mlw) return m === g_.MUD ? 'mudflat' : m === g_.SAND ? 'sandbeach' : 'wavecut';
    switch (m) { case g_.ROCK: return h < T.hat + 2.5 ? 'wavecut' : h < 14 ? 'outcrop' : 'barren'; case g_.BOULDER: return 'cobblebeach'; case g_.COBBLE: return 'cobblebeach'; case g_.SAND: return R.B.coarse[k] > .3 ? 'gravelbeach' : 'sandbeach'; case g_.MUD: return 'mudflat'; case g_.LOW: case g_.HIGH: return 'saltmarsh'; case g_.DUNE: return 'dune'; case g_.TILL: return 'bare'; case g_.FRESH: return R.B.y[k] < 900 && R.B.sand[k] > .3 ? 'sedgemeadow' : R.pond[k] === R.pond[k] ? 'marsh' : h % .7 > .35 ? 'fen' : 'bog'; }
    const d = R.B.y[k], x = k % n, z = (k / n) | 0, v = R.veg(x * R.cell / 260, z * R.cell / 260) + .3 * R.veg(x * R.cell / 70 + 9, z * R.cell / 70) - .05, w = R.veg(x * R.cell / 75 + 30, z * R.cell / 75), bare = R.hard[k] > .7 && R.till[k] < 1.2;
    if (d < 130 && d > -900) return bare ? (v > .1 ? 'lichen' : 'barren') : v > .25 ? 'krummholz' : 'meadow'; if (d < 330 && d > 0) return bare && v > -.1 ? 'barren' : 'krummholz';
    if (bare) return v > .28 ? 'barren' : v > 0 ? 'jackpine' : w > .1 ? 'krummholz' : 'sprucefir'; return h < 6 && R.till[k] > 1.5 && v > .3 ? 'pasture' : v > .5 ? 'meadow' : v > .1 ? 'mixedwood' : w < -.45 ? 'birch' : 'sprucefir';
  }
  const ready = (R) => { if (!R.veg) Object.defineProperty(R, 'veg', { value: K.noise2(R.s.seed + 400), enumerable: false }); return R; };

  /** The fine ground between the nodes: rock's ledges, ripples, cobbles' ridges; nothing where the water's edge would move far. */
  function fine(R) {
    const a = K.noise2(R.s.seed + 501), b = K.noise2(R.s.seed + 502), { n, cell, G, ground, H } = R, hAt = K.sampler(G, H), N = n * n, rough = new Float32Array(N); for (let k = 0; k < N; k++) rough[k] = [.35, 1, .6, .2, .05, .03, .1, .1, .2, .3, .15][ground[k]]; const rAt = K.sampler(G, rough);
    return (x, z) => { const h = hAt(x, z), r = rAt(x, z); if (r < .02) return h; return h + r * (.55 * a(x / 21, z / 21) + .28 * b(x / 7.5, z / 7.5) + (r > .5 ? .16 * a(x / 2.8 + 9, z / 2.8) : 0)); };
  }

  /* --------------------------------------------------------------------------------------- a square for Studio */
  /** A square `side` m across about (ox, oz), at a tide, as procworld.js's build() takes a world. PW: procworld.js. */
  function world(R, side, PW, at) {
    ready(R); const { n, cell, G, s, T } = R, [ox, oz] = at && at.at || [0, 0], eta = at && at.level || 0, h = fine(R), key = (x, z) => clamp(Math.round((z + oz + G.half) / cell), 0, n - 1) * n + clamp(Math.round((x + ox + G.half) / cell), 0, n - 1);
    const height = (x, z) => h(x + ox, z + oz) - eta, level = (x, z) => { const k = key(x, z), v = Tide.levelAt(-1e9, R.join[k], R.pond[k], 1, eta); return v === v && v > -1e8 ? v - eta : NaN; };
    const layout = (m) => { const grid = new Uint8Array(m * m), brushes = [], ids = new Map(), share = {}; for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++, k++) { const x = ((i + .5) / m - .5) * side, z = ((j + .5) / m - .5) * side, q = key(x, z); if (height(x, z) < -.3 && !(R.pond[q] > R.H[q] && R.fresh[q])) continue; const b = biomeAt(R, q), B = PW.BIOMES[b]; if (!B) continue; if (!ids.has(b)) ids.set(b, brushes.push({ b, a: 'mature', d: B[2] })); grid[k] = ids.get(b); share[b] = (share[b] || 0) + 1 / grid.length; } return { n: m, grid, brushes, share }; };
    const lines = R.L.rivers.map((r) => { const l = (r.bed || r.line).map(([x, z]) => [x - ox, z - oz]); l.area = l.map((_, i) => 3e6 + i * 2e4); return l; }).filter((l) => l.length > 1);
    return { p: { seed: s.seed, size: side, relief: 1, forest: 'mixed' }, form: PW && PW.LANDFORMS ? PW.LANDFORMS.coast : null, level: 0, salt: true, height, surface: (x, z) => Math.max(height(x, z), level(x, z) || -1e9, 0), floor: () => -60, stream: () => null, streams: () => lines, layout,
      waters: { inLake: (x, z) => { const k = key(x, z); return R.pond[k] > R.H[k] && !(eta >= R.join[k]) ? R.pond[k] - eta : NaN; }, level: (x, z) => level(x, z), marine: (x, z) => { const k = key(x, z); return eta >= R.join[k] && R.H[k] < eta; } } };
  }

  /* -------------------------------------------------------------------------------- the whole of it for the Island renderer */
  /** A coast read onto a grid of n × n nodes `span` m across about (at.x, at.z) on it, the sea standing at at.eta: what island.js and city.js lay
   *  their country and towns on, and what region() hands the Island renderer. Past the coast's own sides its shore goes on as its mirror image, as
   *  often as it takes; inland the country rises to hills, and out to sea the shelf goes on down.
   *  → { n, span, cell, height(x, z), H, sea, lake, biome (0 in the sea), bed (everywhere), own (1: the shore has made this ground), exposure,
   *      coast: what the live sea goes by (coastsea.js): { level, join, pond, att, lag, … }, top } */
  function field(R, n, span, names, at) {
    ready(R); const e0 = at && at.eta || 0, ox = at && at.x || 0, oz = at && at.z || 0, { s, T } = R, size = s.size, hs = size / 2, m = hs - 1, cell = span / (n - 1), N = n * n, h = fine(R), code = (b) => Math.max(0, names.indexOf(b)), hill = K.noise2(s.seed + 600), wood = code('mixedwood'), fir = code('sprucefir');
    const fold = (x) => { let q = (x + m) % (4 * m); if (q < 0) q += 4 * m; return (q > 2 * m ? 4 * m - q : q) - m; }, key = (x, z) => clamp(Math.round((z + hs) / R.cell), 0, R.n - 1) * R.n + clamp(Math.round((fold(x) + hs) / R.cell), 0, R.n - 1);
    const height = (X, Z) => { const x = X + ox, z = Z + oz, q = z < -hs ? Math.min(0, -2 * hs - z) : Math.min(z, hs); let y = h(fold(x), q) - e0; if (z < -hs) { const d = -hs - z; y = lerp(y, 12 + s.relief * (.6 + .5 * hill(x / 900, z / 900)), sm(0, 1100, d)); } else if (z > hs) y -= (z - hs) * s.shelf * .0011; return y; };
    const f32 = () => new Float32Array(N), u8 = () => new Uint8Array(N), H = f32(), sea = u8(), lake = f32(), biome = u8(), bed = u8(), own = u8(), exposure = u8(), join = f32(), pond = f32(), att = f32(), lag = f32(), kelp = u8(), eel = u8(), low = u8(); let top = -1e9;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = i * cell - span / 2, z = j * cell - span / 2, y = height(x, z), q = key(x + ox, z + oz), south = z + oz > hs, out = south || z + oz < -hs, in_ = out ? south : e0 >= R.join[q]; H[k] = y; top = Math.max(top, y);
      join[k] = south ? Math.min(y, -1) : out ? 1e6 : Math.min(R.join[q], 1e6) - e0; att[k] = out ? 1 : R.att[q]; lag[k] = out ? 0 : R.lagT[q]; const stands = !out && R.pond[q] > R.H[q], fresh = stands && R.join[q] > T.hat; pond[k] = stands && !fresh ? R.pond[q] - e0 : -99;
      if (y < 0 && in_) sea[k] = 1; else if (stands && R.pond[q] - e0 > y + .02 && (fresh || R.pond[q] > e0)) lake[k] = R.pond[q] - e0;
      if (!out) { kelp[k] = R.kelp[q]; eel[k] = R.eel[q]; low[k] = R.ground[q] === g_.LOW ? 255 : R.ground[q] === g_.HIGH ? 60 : 0; }
      own[k] = !out && (R.ground[q] !== g_.SOIL || Math.abs(R.B.y[q]) < 130) ? 1 : 0; bed[k] = code(out && !south ? (hill((x + ox) / 300, (z + oz) / 300) > .25 ? 'mixedwood' : 'sprucefir') : biomeAt(R, q)); biome[k] = sea[k] ? 0 : bed[k];
      exposure[k] = Math.round(255 * clamp(out ? (south ? 1 : 0) : Math.max(R.hs[q], R.hs[Math.min(R.H.length - 1, q + R.n)]) / Math.max(.3, s.hs) * 1.15, 0, 1)); }
    // For building on: the ground that is not the shore's own, eased over at.ease metres (a town's streets are not laid on every ledge).
    if (at && at.ease) { const w = Math.max(1, Math.round(at.ease / cell)), E = K.blur(H, n, w, 2), D = new Float32Array(N).fill(1); for (let k = 0; k < N; k++) if (sea[k] || lake[k] || own[k] && H[k] < 3) D[k] = 0; const q = K.blur(D, n, Math.max(1, Math.round(22 / cell)), 2); for (let k = 0; k < N; k++) if (D[k]) H[k] = Math.max(.4, lerp(H[k], E[k], sm(.55, .98, q[k]))); }
    const rocks_ = rocks(R).filter((e) => Math.max(Math.abs(e.x - ox), Math.abs(e.z - oz)) < span / 2 - 40).map((e) => ({ ...e, x: e.x - ox, z: e.z - oz, foot: e.foot - e0, bed: e.bed - e0, top: e.top - e0, notch: e.notch - e0, hat: e.hat - e0 }));
    return { n, span, cell, height, key, H, sea, lake, biome, bed, own, exposure, top, woods: [wood, fir], coast: { level: e0, code: encode(s), at: [ox, oz], n, span, join, pond, att, lag, bed, kelp, eel, low, rocks: rocks_, tide: s.tide, regime: s.regime, hs: s.hs, period: s.period, from: s.from, mud: s.mud, hat: T.hat, lat: T.lat } };
  }
  /** The stacks, arches and caves the sea has cut in it (coastrock.js). */
  const rocks = (R) => R.rocks || (R.rocks = Rock.sites(ready(R)));
  /** Where on a coast a town of radius r m would be put: some way in from the water, on dry ground that is not steep, where the sea is
   *  quiet. → [x, z], the middle of its map. */
  function townSite(R, r) {
    const { n, cell, H, G, pond } = R, half = G.half, P = R.B.line, at = (x, z) => clamp(Math.round((z + half) / cell), 0, n - 1) * n + clamp(Math.round((x + half) / cell), 0, n - 1); let best = null, top = -1e9;
    for (let i = 0; i < P.length; i += Math.max(1, P.length >> 6)) for (const back of [.2, .45, .75, 1.1]) { const p = P[i], x = p.x - p.nx * r * back, z = p.z - p.nz * r * back; if (Math.abs(x) > half - Math.min(half * .6, r * .7) || z < -half + Math.min(half * .5, r * .6)) continue; let dry = 0, wet = 0, q = 0;
      for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) { if (a * a + b * b > 50) continue; q++; const X = x + a * r / 7, Z = z + b * r / 7, k = at(X, Z), h = H[k]; if (Math.abs(X) > half || Math.abs(Z) > half) continue; if (h < .5 || pond[k] > h) { wet++; continue; } const d = Math.max(3, Math.round(30 / cell)), e = clamp(k + d, 0, H.length - 1), f = clamp(k + d * n, 0, H.length - 1); if (Math.hypot(H[e] - h, H[f] - h) / (d * cell) < .11 && h > 2.2 && h < 45) dry++; }
      const v = dry / q - Math.abs(wet / q - .28) * .5 - .22 * clamp((p.hs || 0) / Math.max(.3, R.s.hs), 0, 1) - .1 * Math.abs(x) / half; if (v > top) { top = v; best = [Math.round(x), Math.round(z)]; } }
    return best || [0, 0];
  }
  /** The code of a coast drawn for a seed: one of `list` (presets; else any). For a game, or a button that says Another. */
  const drawn = (seed, list) => { const L = list && list.length ? list : PRESET_IDS, r = K.rng((seed | 0) * 7919 + 17); r(); return encode(settings({ preset: L[Math.floor(r() * L.length) % L.length], seed: 1 + Math.floor(r() * 99998) })); };
  /* The code of a coast as an island's settings carry it (island.js `shore`), and the coast it stands for, made once and kept for the next to ask. */
  const SHORE = /^[a-z]+-sd\d+(-[a-z]{2}n?\d+|-x[a-z]{2}\d[a-z0-9]*)*$/; let land = { code: null, R: null };
  function shore(code) { const s = decode(code); if (!s) throw new Error('No coast has the code ' + code); const c = encode(s); if (land.code !== c) land = { code: c, R: generate(s) }; return land.R; }

  /** The coast as a region islandflight.js opens (see explore.js), the sea standing at `eta`. o.live: for the live sea (coastsea.js), the ground as
   *  it is under it. → { g, p, lift } */
  function region(R, names, eta, o) {
    const live = !!(o && o.live), { s } = R, size = s.size, span = Math.round(size * 1.5), n = 1025, N = n * n, F = field(R, n, span, names, { eta: live ? 0 : eta || 0 }), e0 = F.coast.level, { cell, H, sea, lake, height, key } = F, hs = size / 2;
    for (let k = 0; k < N; k++) if (!live && H[k] < 0 && !sea[k] && !lake[k]) H[k] = .05; // low ground the tide is shut out of: dry, and the renderer has no dry ground below a still sea
    const lakeArea = new Float32Array(N); { const wet = new Uint8Array(N); for (let k = 0; k < N; k++) wet[k] = lake[k] ? 1 : 0; const g = K.groups(wet, n); for (let k = 0; k < N; k++) if (wet[k]) lakeArea[k] = g.size[g.id[k]] * cell * cell; }
    const exact = { height: live ? height : (x, z) => { const y = height(x, z); if (y >= .04 || Math.abs(z) > hs) return y; const q = key(x, z); return e0 >= R.join[q] || R.pond[q] > R.H[q] ? y : Math.max(y, .05); } };
    const next = new Int32Array(N); for (let k = 0; k < N; k++) next[k] = k;
    const g = { n, span, cell, H, sea, exposure: F.exposure, lake, lakeArea, biome: F.biome, flow: new Float32Array(N), next, streams: [], threshold: Infinity, area: 0, top: F.top, share: {}, natural: {}, roads: [], buildings: [], centres: [], erosion: null, wear: null, exact, explore: { width: size, depth: size, lift: -e0, side: size, forest: F.woods[1] }, coast: F.coast };
    const p = { seed: s.seed, size: 2000, island: { diameter: span, type: 'maritime', coast: 0, forestCover: 60, settlement: 0, townSeed: 1, x: 0, z: 0, auto: false, erosion: 0, mix: null, explore: true } };
    return { g, p, lift: -e0, side: size };
  }

  /** Somewhere worth standing: on the crest of the longest beach, looking along it. */
  function lookout(R) { const q = R.B.spans.filter((e) => e.kind !== 'pocket').sort((a, b) => b.len - a.len)[0], P = R.B.line, i = q ? Math.round(lerp(q.a, q.b, q.dir > 0 ? .25 : .75)) : P.length >> 1, p = P[i], f = P[clamp(i + 12 * (R.B.dir || 1), 0, P.length - 1)], up = 38, x = p.x - p.nx * up, z = p.z - p.nz * up; return { x, z, yaw: Math.atan2(f.x - p.x, -(f.z - p.z)) }; }

  return { FIELDS, FIELD, PRESETS, PRESET_IDS, GROUND, g_, settings, encode, decode, sourceId, parseSource, placeOf, generate, weather, light, finish, shoreline, summary, biomeAt, ready, fine, world, field, rocks, drawn, townSite, SHORE, shore, region, lookout };
});
