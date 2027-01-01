/* OZONE — BUILDING GENERATOR (4.8): a building from explicit rules, editable parameters and a repeatable seed.
 *
 * One set of plan tools and one description of a building, used in two places:
 *
 *   THE CITY     city.js massing() asks articulate() for more shape on a lot it has already laid out: rounded and cut corners,
 *                pavilions along the street face, upper floors stepped back in terraces, a rear wing that closes a U into a
 *                court, towers with eight-sided or round-cornered shafts and a crown, houses with an ell. Every draw is from a
 *                stream of the lot's own, apart from the one that laid the lot out, and nothing is asked for when the city's
 *                `massing` is 0: such a city is the city it was, corner for corner.
 *   THE LAB      buildlab.js shows one building, made by generate() from the settings in FIELDS: the plan (eight kinds), the
 *                storeys, corners, set-backs, the facade family and skin, the ornament, the roof. A building type (TYPES) is
 *                only a starting set of those settings. encode() writes them as a short string and decode() reads it back, so
 *                a building placed in a Studio scene is kept as its string and made again.
 *
 * What comes out is what osm.js buildMesh already builds: footprints with a height, upper parts with a minHeight, a facade
 * family, a skin, a roof line. Plans are in local metres, s along the street and t away from it (t = -depth/2 is the street face).
 *
 *   OzoneBuildGen.chamfer / round / inset / clip / front / ell     plan tools, on open rings of [s, t]
 *   OzoneBuildGen.articulate(lot, ctx, r, amount)   → records to add to a city lot (and it may change lot.b's ring and height)
 *   OzoneBuildGen.FIELDS, TYPES, normalize, encode, decode, shuffle(seed, type)
 *   OzoneBuildGen.generate(settings)   → { buildings, stats: { area, floorArea, height, floors, parts }, half: [x, z] }
 * UMD: window.OzoneBuildGen / require('./buildgen.js'). No DOM. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneBuildGen = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), r2 = (v) => Math.round(v * 100) / 100, r1 = (v) => Math.round(v * 10) / 10;
  function random(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  const hashS = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------------------------------------------------------------- plan tools */
  const area = (P) => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] - P[i][0]) * (P[j][1] + P[i][1]); return a / 2; };
  const turn = (p, c, q) => (c[0] - p[0]) * (q[1] - c[1]) - (c[1] - p[1]) * (q[0] - c[0]);
  /** Which corners of an outline turn outward (the ones a corner can be cut or rounded at). */
  function convex(P) { const sg = Math.sign(area(P)) || 1, out = []; for (let i = 0; i < P.length; i++) { const p = P[(i + P.length - 1) % P.length], c = P[i], q = P[(i + 1) % P.length]; if (turn(p, c, q) * sg > 1e-6) out.push(i); } return out; }
  /** n of the outward corners, by where they are: 'front' (nearest the street first), 'rear', 'even' (spread round) or 'random'. */
  function corners(P, n, place, r) {
    const C = convex(P); n = Math.min(n | 0, C.length); if (n <= 0) return [];
    if (place === 'front' || place === 'rear') { const k = place === 'front' ? 1 : -1; return C.slice().sort((a, b) => (P[a][1] - P[b][1]) * k || P[a][0] - P[b][0]).slice(0, n); }
    if (place === 'random' && r) { const L = C.slice(); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L.slice(0, n); }
    const out = []; for (let i = 0; i < n; i++) out.push(C[Math.floor(i * C.length / n)]); return out;
  }
  /** The outline with the corners `at` cut off, `size` metres back along each wall (less where a wall is short). */
  function chamfer(P, at, size) {
    const S = new Set(at), out = [];
    for (let i = 0; i < P.length; i++) { const c = P[i]; if (!S.has(i)) { out.push(c); continue; }
      const p = P[(i + P.length - 1) % P.length], q = P[(i + 1) % P.length], l1 = Math.hypot(p[0] - c[0], p[1] - c[1]), l2 = Math.hypot(q[0] - c[0], q[1] - c[1]), d = Math.min(size, l1 * .45, l2 * .45);
      if (d < .2) { out.push(c); continue; }
      out.push([c[0] + (p[0] - c[0]) / l1 * d, c[1] + (p[1] - c[1]) / l1 * d], [c[0] + (q[0] - c[0]) / l2 * d, c[1] + (q[1] - c[1]) / l2 * d]); }
    return out;
  }
  /** The outline with the corners `at` rounded to `radius`, each arc in `seg` straight pieces. */
  function round(P, at, radius, seg = 5) {
    const S = new Set(at), out = []; seg = clamp(seg | 0, 2, 12);
    for (let i = 0; i < P.length; i++) { const c = P[i]; if (!S.has(i)) { out.push(c); continue; }
      const p = P[(i + P.length - 1) % P.length], q = P[(i + 1) % P.length], l1 = Math.hypot(p[0] - c[0], p[1] - c[1]), l2 = Math.hypot(q[0] - c[0], q[1] - c[1]);
      const a = [(p[0] - c[0]) / l1, (p[1] - c[1]) / l1], b = [(q[0] - c[0]) / l2, (q[1] - c[1]) / l2], cos = clamp(a[0] * b[0] + a[1] * b[1], -1, 1), half = Math.acos(cos) / 2, tn = Math.tan(half);
      if (!(tn > .05) || half > 1.5) { out.push(c); continue; }
      const tl = Math.min(radius / tn, l1 * .45, l2 * .45), R = tl * tn; if (R < .25) { out.push(c); continue; }
      const bx = a[0] + b[0], bz = a[1] + b[1], bl = Math.hypot(bx, bz) || 1, o = [c[0] + bx / bl * R / Math.sin(half), c[1] + bz / bl * R / Math.sin(half)];
      const A = [c[0] + a[0] * tl, c[1] + a[1] * tl], B = [c[0] + b[0] * tl, c[1] + b[1] * tl], a0 = Math.atan2(A[1] - o[1], A[0] - o[0]); let da = Math.atan2(B[1] - o[1], B[0] - o[0]) - a0;
      while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      for (let k = 0; k <= seg; k++) out.push(k === 0 ? A : k === seg ? B : [o[0] + Math.cos(a0 + da * k / seg) * R, o[1] + Math.sin(a0 + da * k / seg) * R]); }
    return out;
  }
  /** The outline moved inward by d (mitred), whichever way round it runs; null where it would fold over itself. */
  function inset(P, d) {
    const n = P.length, sg = Math.sign(area(P)) || 1, out = [];
    for (let i = 0; i < n; i++) { const p = P[(i + n - 1) % n], c = P[i], q = P[(i + 1) % n], e1 = [c[0] - p[0], c[1] - p[1]], e2 = [q[0] - c[0], q[1] - c[1]], l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
      const n1 = [-e1[1] / l1 * sg, e1[0] / l1 * sg], n2 = [-e2[1] / l2 * sg, e2[0] / l2 * sg], k = 1 + n1[0] * n2[0] + n1[1] * n2[1]; if (k < .15) return null;
      out.push([c[0] + (n1[0] + n2[0]) / k * d, c[1] + (n1[1] + n2[1]) / k * d]); }
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], c = out[i], e = out[(i + 1) % n]; if ((b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) <= 0) return null; }
    return Math.abs(area(out)) > .1 * Math.abs(area(P)) && Math.sign(area(out)) === sg ? out : null;
  }
  /** What of the outline lies where a·s + b·t >= c. */
  function clip(P, a, b, c) {
    const out = [], f = (p) => a * p[0] + b * p[1] - c;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], fp = f(p), fq = f(q); if (fp >= 0) out.push(p); if ((fp >= 0) !== (fq >= 0)) { const u = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); } }
    return out.length >= 3 ? out : null;
  }
  /** A rectangle w × d about the middle whose street face steps: `spans` are [s0, s1, e], each a stretch standing e metres
   *  behind the street face (e < 0: in front of it). */
  function front(w, d, spans) {
    const hw = w / 2, hd = d / 2, S = [], P = []; let last = -hw, s = -hw;
    for (const [s0, s1, e] of spans.slice().sort((a, b) => a[0] - b[0])) { const a = Math.max(clamp(s0, -hw, hw), last), b = clamp(s1, -hw, hw); if (b - a < .5 || !e) continue; S.push([a, b, e]); last = b; }
    const put = (x, t) => { const l = P[P.length - 1]; if (!l || Math.abs(l[0] - x) > 1e-6 || Math.abs(l[1] - t) > 1e-6) P.push([x, t]); };
    for (const [a, b, e] of S) { if (a > s + 1e-6) { put(s, -hd); put(a, -hd); } put(a, -hd + e); put(b, -hd + e); s = b; }
    if (s < hw - 1e-6) { put(s, -hd); put(hw, -hd); }
    put(hw, hd); put(-hw, hd); return P;
  }
  /** Pavilions on a street face w wide: the ends and the middle stand at the face, what is between stands e back. The middle
   *  is always at the face, where the door is. kind: 'ends' | 'middle' | 'both'. null where the face is too short. */
  function pavilions(w, d, e, kind) {
    const hw = w / 2, pw = clamp(w * .2, 3.2, 6.5), cw = clamp(w * .26, 4.2, 9.5);
    if (kind === 'middle') return hw - cw / 2 >= 2.4 ? front(w, d, [[-hw, -cw / 2, e], [cw / 2, hw, e]]) : null;
    if (kind === 'ends') return w - 2 * pw >= 6 ? front(w, d, [[-hw + pw, -1.4, e], [1.4, hw - pw, e]]) : null;
    return hw - pw - cw / 2 >= 2.4 ? front(w, d, [[-hw + pw, -cw / 2, e], [cw / 2, hw - pw, e]]) : null;
  }
  /** Bays: n stretches of the street face, each bw wide at most, standing e metres forward of it. */
  function bays(w, d, n, e, bw) { n = clamp(n | 0, 1, 8); const b = Math.min(bw || 3.2, w / n * .62), spans = []; for (let i = 0; i < n; i++) { const c = -w / 2 + (i + .5) * w / n; spans.push([c - b / 2, c + b / 2, -e]); } return b >= 1.2 ? front(w, d, spans) : null; }
  /** An L: the rectangle with a rear corner taken out, fs of its width by ft of its depth; sd which corner (1: +s). */
  function ell(w, d, fs, ft, sd) { const hw = w / 2, hd = d / 2, s0 = sd * (hw - w * fs), t0 = hd - d * ft; return sd > 0 ? [[-hw, -hd], [hw, -hd], [hw, t0], [s0, t0], [s0, hd], [-hw, hd]] : [[-hw, -hd], [hw, -hd], [hw, hd], [s0, hd], [s0, t0], [-hw, t0]]; }
  const within = (P, s, t) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [si, ti] = P[i], [sj, tj] = P[j]; if ((ti > t) !== (tj > t) && s < (sj - si) * (t - ti) / (tj - ti) + si) c = !c; } return c; };
  /** A point well inside an outline: the middle of its bounds where that is inside (it is not, in the notch of an L or a U). */
  function middle(P) {
    const q = box(P), ok = (s, t) => within(P, s, t) && within(P, s + .4, t) && within(P, s - .4, t) && within(P, s, t + .4) && within(P, s, t - .4); if (ok(q.cs, q.ct)) return [q.cs, q.ct];
    let best = null; for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { const s = q.s0 + q.w * (i + .5) / 7, t = q.t0 + q.d * (j + .5) / 7; if (!ok(s, t)) continue; const d = Math.hypot(s - q.cs, t - q.ct); if (!best || d < best[2]) best = [s, t, d]; }
    return best ? [best[0], best[1]] : [q.cs, q.ct];
  }
  const rect = (w, d, cs = 0, ct = 0) => [[cs - w / 2, ct - d / 2], [cs + w / 2, ct - d / 2], [cs + w / 2, ct + d / 2], [cs - w / 2, ct + d / 2]];
  function box(P) { let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity; for (const [s, t] of P) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); } return { s0, s1, t0, t1, w: s1 - s0, d: t1 - t0, cs: (s0 + s1) / 2, ct: (t0 + t1) / 2 }; }

  /* ---------------------------------------------------------------- the city
   * lot: { b, parts, plan, w, depth } — the lot's building, the tiers city.js has put on it, its plan in local metres (null: the
   * rectangle w × depth) and that rectangle. ctx: { district, family, tower, home, apt, deep, per, style, ht, world(P) → a closed
   * ring in the city's metres, local([x, z]) → [s, t] }. r: the lot's own stream for this. amount: 0 to 1.
   * → the records to add, each marked `more`. The lot's own building may be given a new ring (b.rings), b.shape and b.court, and a
   * lower height with tiers above it: b.lotHeight is then the height the lot's building had, for whatever weighs a lot by its size. */
  const SOFT = { 3: 1, 4: 1, 6: .6 }, CUT = { 1: 1, 2: 1, 5: .7, 7: .5 }; // which facade families round a corner, and which cut one
  function articulate(lot, ctx, r, amount) {
    const { b, parts } = lot, add = [], f = ctx.family | 0, a = clamp(amount, 0, 1), W = lot.w, D = lot.depth; if (!(a > 0)) return add;
    const want = (p) => r() < p * a, set = (P, shape) => { lot.plan = P; b.rings = ctx.world(P); b.shape = shape; };
    const tierOf = (P, k, lo, hi, shape) => { const q = box(P), [x, z] = ctx.at(middle(P)); return { ...b, id: b.id + '-' + k, x, z, w: r2(q.w), depth: r2(q.d), rings: ctx.world(P), minHeight: r1(lo), height: r1(hi), form: 'tier', part: true, more: true, like: b.id, shape, ...(shape === 'terrace' ? { parapet: .8 } : {}) }; };
    if (ctx.tower) {
      // The shaft: eight-sided where the city is Art Deco, round-cornered or cut where it is of glass; the tallest get a crown.
      const soft = SOFT[f] || 0, deco = f === 3, how = want(deco ? .7 : .5) ? (deco || r() < .3 ? 'cut' : 'round') : null, size = .16 + .1 * r(), n = how === 'round' && r() < .45 ? 2 : 4, place = r() < .5 ? 'front' : 'even';
      for (const t of parts) { if (!how || !soft) break; const P = rect(t.w, t.depth, ...ctx.local([t.x, t.z])), m = Math.min(t.w, t.depth), at = corners(P, n, place);
        const Q = how === 'cut' ? chamfer(P, at, clamp(m * size, 1.6, 5)) : round(P, at, clamp(m * (size + .08), 2, 7), 4); if (Q.length > 4) { t.rings = ctx.world(Q); t.shape = how; } }
      const top = parts[parts.length - 1];
      if (top && ctx.ht > 55 && want(.6)) { const span = top.height - top.minHeight, ch = Math.min(clamp(span * (.14 + .1 * r()), 5, 14), span * .5), P = rect(top.w, top.depth, ...ctx.local([top.x, top.z])), Q = inset(P, clamp(Math.min(top.w, top.depth) * .14, 1.4, 4));
        if (Q) { const H = top.height; top.lotHeight = H; top.height = r1(H - ch); const c = tierOf(top.shape === 'cut' ? chamfer(Q, corners(Q, 4, 'even'), Math.min(top.w, top.depth) * .12) : Q, parts.length + 1, top.height - 1.2, H, 'crown'); c.like = top.id; add.push(c); } }
      if (!lot.plan && W >= 16 && want(.3)) { const P = rect(W, D), at = corners(P, 1 + (r() < .4 ? 1 : 0), 'front'); set(soft ? round(P, at, clamp(W * .16, 2.5, 6), 4) : chamfer(P, at, clamp(W * .14, 2, 4.5)), soft ? 'round' : 'chamfer'); }
      return add;
    }
    if (ctx.home) {
      // A house with an ell: a rear corner left out, so its roof is hipped from its own outline.
      if (!lot.plan && ctx.per >= 2 && W >= 9 && D >= 8.5 && ctx.ht <= 10 && want(.34)) set(ell(W, D, .36 + .08 * r(), .38 + .06 * r(), r() < .5 ? 1 : -1), 'ell'); // the lot's middle stays inside the house
      return add;
    }
    const block = ctx.district === 'centre' || ctx.district === 'market' || ctx.district === 'civic' || ctx.apt; if (!block) return add;
    // A U whose arms are long enough is closed at the back by a lower wing: a court.
    if (b.form === 'U' && lot.notch && parts.length === 0 && want(.5)) { const { a: arm, t0 } = lot.notch, hd = D / 2, wd = clamp(D * .2, 6, 9);
      if (hd - wd - t0 >= 6 && W - 2 * arm >= 7 && ctx.ht >= 10) { const P = rect(W - 2 * arm, wd, 0, hd - wd / 2), [x, z] = ctx.at([0, hd - wd / 2]);
        add.push({ ...b, id: b.id + '-w', x, z, w: r2(W - 2 * arm), depth: r2(wd), rings: ctx.world(P), height: r1(Math.max(6, b.height - 3.3)), form: 'wing', like: b.id, wing: true, more: true }); b.court = true; } }
    if (!lot.plan) {
      const civic = ctx.district === 'civic', soft = SOFT[f] || 0, cut = CUT[f] || 0;
      if (W >= 18 && D >= 10 && (cut || civic) && want(civic ? .55 : .3)) { const P = pavilions(W, D, .55 + .45 * r(), civic || r() < .4 ? 'both' : r() < .5 ? 'ends' : 'middle'); if (P) set(P, 'pavilion'); }
      else if (W >= 12 && soft && parts.length === 0 && want(.34 * soft)) { const P = rect(W, D); set(round(P, corners(P, r() < .3 ? 2 : 1, r() < .8 ? 'front' : 'random', r), clamp(Math.min(W, D) * (.18 + .1 * r()), 2.2, 6), 4), 'round'); }
    }
    // The upper floors stepped back in one terrace or two, where nothing stands on the building yet.
    if (parts.length === 0 && !b.court && ctx.ht >= 14 && ctx.per >= 2 && want(f === 3 ? .55 : .3)) {
      const P0 = lot.plan || rect(W, D), H = b.height, want2 = ctx.ht >= 21 && r() < .5 ? 2 : 1, st = 3.5, all = r() < .45, dpt = 1.1 + 1.3 * r(), steps = []; let P = P0;
      for (let k = 1; k <= want2; k++) { const I = all ? null : inset(P, k === 1 ? .8 : .3), Q = all ? inset(P, dpt) : I && clip(I, 0, 1, -D / 2 + k * (dpt + .6)); if (!Q || Math.abs(area(Q)) < 45 || box(Q).d < 6 || box(Q).w < 6) break; steps.push(Q); P = Q; }
      const lo = H - steps.length * st; steps.forEach((Q, i) => add.push(tierOf(Q, i + 1, lo + i * st - 1.2, lo + (i + 1) * st, 'terrace')));
      if (steps.length) { b.lotHeight = H; b.height = r1(lo); } }
    return add;
  }

  /* ---------------------------------------------------------------- the lab: settings
   * [key, code, low, high, step, default] for a number; [key, code, list, default] for a choice. */
  const FOOTPRINTS = ['rect', 'row', 'bays', 'pavilions', 'L', 'U', 'T', 'court', 'irregular'];
  const FOOT_LABEL = { rect: 'Simple rectangle', row: 'Row housing', bays: 'Projected bays', pavilions: 'Pavilions', L: 'L footprint', U: 'U footprint', T: 'T footprint', court: 'Enclosed court', irregular: 'Articulated / irregular' };
  const FAMILIES = ['plain', 'classical', 'victorian', 'deco', 'modern', 'mediterranean', 'nordic', 'industrial'];
  const SKINS = ['masonry', 'glass: curtain wall', 'glass: steel frame', 'glass: fins', 'glass: flush glazing', 'concrete: board-marked', 'concrete: ribbed precast', 'concrete: egg-crate', 'concrete: slab block'];
  const ROOFS = ['auto', 'flat', 'gable', 'hip', 'gambrel', 'shed', 'saltbox', 'butterfly', 'halfhip', 'monopitch', 'dormer', 'crowstep', 'mansard', 'hipped', 'sawtooth', 'barrel', 'dome', 'slant', 'taper', 'ziggurat', 'mast'];
  const ROOF_LABEL = { auto: 'As the engine chooses', flat: 'Flat', gable: 'Gable', hip: 'Hip', gambrel: 'Gambrel', shed: 'Shed', saltbox: 'Saltbox', butterfly: 'Butterfly', halfhip: 'Half-hip', monopitch: 'Mono-pitch', dormer: 'Gable with dormers', crowstep: 'Crow-stepped gable', mansard: 'Mansard', hipped: 'Low tiled hip', sawtooth: 'Saw-tooth', barrel: 'Barrel vault', dome: 'Dome on a drum', slant: 'Slanted crown', taper: 'Tapered crown', ziggurat: 'Ziggurat and spire', mast: 'Mast' };
  const PITCHED = ['gable', 'hip', 'gambrel', 'shed'], LINES = ['saltbox', 'butterfly', 'halfhip', 'monopitch', 'dormer', 'crowstep'];
  const PLACES = ['even', 'front', 'rear', 'random'], PLACE_LABEL = { even: 'Distributed evenly', front: 'Front corners first', rear: 'Rear corners first', random: 'Random by seed' };
  const SIDES = ['all', 'street', 'three'], SIDE_LABEL = { all: 'All sides', street: 'Street side only', three: 'Street and both sides' };
  const GROUNDS = ['homes', 'shops'], GROUND_LABEL = { homes: 'Residential', shops: 'Shop fronts' };
  const CORNERS = ['family', 'none', 'pier'], CORNER_LABEL = { family: 'As the facade family has it', none: 'None', pier: 'Corner piers (quoins on a classical facade)' };
  const GREENS = ['none', 'sedum mat', 'meadow', 'roof garden'];
  const EAVES = ['boxed', 'open'], EAVE_LABEL = { boxed: 'Boxed: painted fascia, soffit and returns', open: 'Open: timber, rafter tails showing' }, GUTTERS = ['gutters', 'none'], GUTTER_LABEL = { gutters: 'Gutters and downspouts', none: 'None' }, TAILS = ['square', 'curved', 'notched'], TAIL_LABEL = { square: 'Cut square', curved: 'Curved', notched: 'Notched' }, BARGES = ['plain', 'scalloped', 'pointed'], BARGE_LABEL = { plain: 'Plain', scalloped: 'Scalloped edge', pointed: 'Pointed edge' }, TIMBERS = ['timbers', 'none'], TIMBER_LABEL = { timbers: 'Purlin ends and knee braces', none: 'None' }, EXTRAS = ['none', 'some', 'many'], EXTRA_LABEL = { none: 'None', some: 'A few, as it happens', many: 'Skylights, vents, snow guards, panels' }, DOORS = ['door', 'none'], DOOR_LABEL = { door: 'A door on the street wall', none: 'None' };
  const FIELDS = [
    ['seed', 'sd', 1, 999999, 1, 1],
    // the mass
    ['footprint', 'fp', FOOTPRINTS, 'rect'], ['width', 'wd', 6, 80, .5, 18], ['depth', 'dp', 6, 60, .5, 12], ['floors', 'fl', 1, 60, 1, 3], ['wing', 'wg', 25, 60, 1, 40], ['units', 'un', 2, 8, 1, 4], ['stagger', 'sg', 0, 30, 1, 8],
    ['bays', 'by', 1, 8, 1, 2], ['bayDepth', 'bd', 3, 20, 1, 8],
    // corners (tenths of a metre)
    ['chamfers', 'ch', 0, 4, 1, 0], ['chamferSize', 'cs', 5, 60, 1, 12], ['rounded', 'rn', 0, 4, 1, 0], ['radius', 'ra', 6, 90, 1, 20], ['smooth', 'sm', 2, 10, 1, 5], ['place', 'pl', PLACES, 'even'],
    // set-backs
    ['tiers', 'ti', 0, 5, 1, 0], ['setFrom', 'sf', 20, 90, 1, 66], ['setback', 'sb', 5, 80, 1, 12], ['sides', 'si', SIDES, 'all'],
    // the facade
    ['family', 'fa', FAMILIES, 'classical'], ['skin', 'sk', SKINS, 'masonry'], ['ground', 'gr', GROUNDS, 'homes'], ['hue', 'hu', 0, 359, 1, 38], ['tone', 'tn', 0, 100, 1, 22], ['light', 'li', 20, 95, 1, 74],
    // ornament (centimetres)
    ['cornice', 'co', 0, 90, 1, 32], ['corniceH', 'cn', 10, 90, 1, 28], ['courses', 'cu', 1, 3, 1, 2], ['string', 'st', 0, 40, 1, 0], ['plinth', 'pn', 0, 30, 1, 10], ['corner', 'cr', CORNERS, 'family'], ['parapet', 'pp', 0, 200, 5, 90],
    // the roof
    ['roof', 'rf', ROOFS, 'auto'], ['green', 'gn', GREENS, 'none'],
    // (4.9) a pitched roof's anatomy (centimetres), and the house's door
    ['eave', 'ev', 30, 65, 1, 45], ['rake', 'rk', 15, 40, 1, 25], ['fascia', 'fs', 15, 25, 1, 20], ['eaveStyle', 'es', EAVES, 'boxed'], ['gutters', 'gt', GUTTERS, 'gutters'], ['door', 'dr', DOORS, 'door'],
    ['tails', 'rt', TAILS, 'square'], ['barge', 'bg', BARGES, 'plain'], ['timber', 'tm', TIMBERS, 'timbers'], ['extras', 'ex', EXTRAS, 'some']];
  const FIELD = Object.fromEntries(FIELDS.map((f) => [f[0], f])), isList = (f) => Array.isArray(f[2]), def = (f) => (isList(f) ? f[3] : f[5]);
  /** Building types: a construction and its characteristic shape, as settings. A type sets what it names and leaves the rest. */
  const TYPES = {
    townhouse: { name: 'Town houses', footprint: 'row', width: 26, depth: 11, floors: 3, units: 4, stagger: 6, family: 'victorian', hue: 12, tone: 38, light: 52, cornice: 30, corniceH: 26, string: 8, roof: 'gable', eaveStyle: 'boxed', eave: 40, rake: 25 },
    tenement: { name: 'Perimeter block', footprint: 'court', width: 34, depth: 30, floors: 5, wing: 34, family: 'classical', hue: 40, tone: 24, light: 76, cornice: 45, corniceH: 40, courses: 3, string: 12, plinth: 12, corner: 'pier', ground: 'shops', roof: 'mansard' },
    deco: { name: 'Art Deco tower', footprint: 'rect', width: 34, depth: 30, floors: 26, chamfers: 4, chamferSize: 34, tiers: 3, setFrom: 34, setback: 22, family: 'deco', hue: 36, tone: 18, light: 80, cornice: 0, roof: 'ziggurat' },
    office: { name: 'Glass office tower', footprint: 'rect', width: 34, depth: 28, floors: 30, rounded: 2, radius: 60, place: 'front', tiers: 1, setFrom: 20, setback: 40, family: 'modern', skin: 'glass: curtain wall', hue: 200, tone: 20, light: 60, cornice: 0, roof: 'taper' },
    slab: { name: 'Concrete slab block', footprint: 'rect', width: 48, depth: 13, floors: 11, family: 'modern', skin: 'concrete: egg-crate', hue: 40, tone: 5, light: 66, cornice: 0, roof: 'flat', green: 'sedum mat' },
    warehouse: { name: 'Brick warehouse', footprint: 'rect', width: 42, depth: 24, floors: 3, family: 'industrial', hue: 14, tone: 42, light: 44, cornice: 25, corniceH: 45, corner: 'pier', roof: 'sawtooth' },
    civic: { name: 'Civic hall', footprint: 'pavilions', width: 44, depth: 26, floors: 4, bayDepth: 10, family: 'classical', hue: 42, tone: 14, light: 84, cornice: 55, corniceH: 50, courses: 3, string: 14, plinth: 14, corner: 'pier', roof: 'dome' },
    villa: { name: 'Mediterranean villa', footprint: 'L', width: 17, depth: 13, floors: 2, wing: 42, family: 'mediterranean', hue: 34, tone: 40, light: 82, cornice: 55, corniceH: 45, roof: 'hipped' },
    house: { name: 'Timber house', footprint: 'rect', width: 11, depth: 8, floors: 2, family: 'plain', hue: 205, tone: 16, light: 78, cornice: 0, roof: 'gable', eaveStyle: 'open', eave: 60, rake: 35, gutters: 'none' },
    market: { name: 'Market hall', footprint: 'rect', width: 28, depth: 16, floors: 2, family: 'industrial', ground: 'shops', hue: 20, tone: 30, light: 60, cornice: 20, corniceH: 30, roof: 'barrel' },
    flats: { name: 'Stepped apartments', footprint: 'bays', width: 30, depth: 15, floors: 7, bays: 4, bayDepth: 9, tiers: 2, setFrom: 70, setback: 16, sides: 'street', family: 'nordic', hue: 28, tone: 12, light: 88, cornice: 16, corniceH: 30, roof: 'flat', green: 'roof garden' },
  };
  /** A complete set of settings from a partial one; `type` (a key of TYPES) fills what is not given. */
  function normalize(s = {}) {
    const t = TYPES[s.type] ? s.type : '', src = { ...(t ? TYPES[t] : {}), ...s }, out = { type: t };
    for (const f of FIELDS) { const v = src[f[0]]; if (isList(f)) out[f[0]] = f[2].includes(v) ? v : Number.isInteger(+v) && v !== '' && v != null && f[2][+v] ? f[2][+v] : def(f); else { const n = +v; out[f[0]] = Number.isFinite(n) && v !== '' && v != null ? clamp(Math.round(n / f[4]) * f[4], f[2], f[3]) : def(f); if (f[4] < 1) out[f[0]] = Math.round(out[f[0]] * 100) / 100; } }
    return out;
  }
  const encode = (s) => { s = normalize(s); return 'b1-' + FIELDS.map((f) => f[1] + (isList(f) ? f[2].indexOf(s[f[0]]) : Math.round(s[f[0]] * (f[4] < 1 ? 10 : 1)))).join('-') + (s.type ? '-ty' + Object.keys(TYPES).indexOf(s.type) : ''); };
  function decode(str) {
    const m = /^b1-([a-z0-9-]+)$/.exec(String(str || '')); if (!m) return null; const o = {};
    for (const t of m[1].split('-')) { const q = /^([a-z]{2})(\d+)$/.exec(t); if (!q) continue; if (q[1] === 'ty') { o.type = Object.keys(TYPES)[+q[2]] || ''; continue; } const f = FIELDS.find((f) => f[1] === q[1]); if (f) o[f[0]] = isList(f) ? f[2][+q[2]] : +q[2] / (f[4] < 1 ? 10 : 1); }
    const type = o.type; delete o.type; const out = normalize(o); out.type = TYPES[type] ? type : ''; return out;
  }
  /** Another variant of a type: the type's own construction, its measures and colour drawn afresh from the seed. */
  function shuffle(seed, type) {
    const r = random(seed * 7919 + 17), T = TYPES[type] || {}, v = (x, k) => (x == null ? undefined : x * (1 - k + 2 * k * r())), out = { ...T, type: TYPES[type] ? type : '', seed };
    for (const k of ['width', 'depth']) if (T[k] != null) out[k] = v(T[k], .22);
    if (T.floors != null) out.floors = Math.max(1, Math.round(v(T.floors, T.floors > 8 ? .3 : .22)));
    out.hue = ((T.hue ?? 38) + Math.round((r() - .5) * 28) + 360) % 360; out.tone = clamp((T.tone ?? 22) + (r() - .5) * 14, 0, 100); out.light = clamp((T.light ?? 74) + (r() - .5) * 14, 20, 95);
    if (T.tiers) out.tiers = clamp(T.tiers + Math.round((r() - .5) * 2), 1, 5); if (T.units) out.units = clamp(T.units + Math.round((r() - .5) * 3), 2, 8);
    if (T.wing) out.wing = v(T.wing, .15); if (T.setback) out.setback = v(T.setback, .25); if (T.bays) out.bays = clamp(T.bays + Math.round((r() - .5) * 2.4), 1, 8);
    out.tails = TAILS[Math.floor(r() * 3)]; out.barge = r() < .55 ? 'plain' : BARGES[1 + Math.floor(r() * 2)]; out.extras = r() < .25 ? 'many' : 'some'; // (4.10)
    return normalize(out);
  }
  const hsl = (h, s, l) => { s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return '#' + [f(0), f(8), f(4)].map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join(''); };

  /* ---------------------------------------------------------------- the lab: a building
   * In metres about the middle of its plan, x along the street and z away from it (the street face is at z = -depth/2). */
  function generate(settings) {
    const p = normalize(settings), r = random(p.seed * 2654435761 + 97), id = 'lab-' + p.seed, W = p.width, D = p.depth, fam = FAMILIES.indexOf(p.family);
    const roof = p.roof, pitched = PITCHED.includes(roof) || LINES.includes(roof), storey = pitched ? 2.8 : 3.5, H = Math.max(3, p.floors * storey + (pitched ? 1.6 : .3));
    const sk = SKINS.indexOf(p.skin), skin = sk >= 5 ? 'concrete' : sk >= 1 ? 'glass' : 'masonry', variant = sk >= 5 ? sk - 5 : sk >= 1 ? sk - 1 : 0;
    const colour = hsl(p.hue, p.tone, p.light), close = (P) => { const q = P.map(([s, t]) => [r2(s), r2(t)]); q.push(q[0].slice()); return [q]; };
    const trim = { cornice: [p.cornice / 100, p.corniceH / 100, p.courses], string: p.string / 100, plinth: p.plinth / 100, corner: p.corner };
    const base = { parcel: id, source: 'City', district: p.ground === 'shops' ? 'market' : 'centre', period: fam === 4 ? '1980' : '1900', facade: fam, colour, skin, variant, trim, parapet: p.parapet / 100,
      roofTrim: { eave: p.eave / 100, rake: p.rake / 100, fascia: p.fascia / 100, style: p.eaveStyle, gutters: p.gutters === 'gutters', tails: p.tails, barge: p.barge, timber: p.timber === 'timbers', extras: p.extras }, ...(p.door === 'door' ? { front: [0, -1] } : {}) };
    const out = [], stats = { area: 0, floorArea: 0, height: 0, floors: p.floors, parts: 0 };
    const roofOf = (o, P) => { // the roof asked for, on the part that carries it; a pitched roof on a plan that is no rectangle is hipped from its outline
      if (roof === 'auto') return; o.green = GREENS.indexOf(p.green);
      if (PITCHED.includes(roof)) { o.build = P.length === 4 ? roof : 'complex'; o.roof = 'plain'; } else if (LINES.includes(roof)) { o.build = P.length === 4 ? 'gable' : 'complex'; o.roof = P.length === 4 ? roof : 'plain'; } else { o.build = 'block'; o.roof = roof; }
    };
    const flat = (o) => { if (roof !== 'auto') { o.build = 'block'; o.roof = 'flat'; o.green = GREENS.indexOf(p.green); } };
    const corner = (P, k = 1) => { let Q = P; if (p.rounded > 0) Q = round(Q, corners(Q, p.rounded, p.place, random(p.seed + 5)), p.radius / 10 * k, p.smooth); else if (p.chamfers > 0) Q = chamfer(Q, corners(Q, p.chamfers, p.place, random(p.seed + 5)), p.chamferSize / 10 * k); return Q; };
    /* One mass: its plan from the ground, and the tiers stepped back above it. */
    function mass(P, key, hgt, o = {}) {
      const F = Math.max(1, Math.round(hgt / storey)), from = clamp(Math.round(F * p.setFrom / 100), 1, Math.max(1, F - 1)), n = pitched ? 0 : Math.min(p.tiers, F - from), steps = []; // a tier is a floor at least
      // A tier's foot is sunk in the one below, so no wall of it may stand in the plane of a wall under it: where it is not stepped, it is 0.3 m in.
      let Q = P; for (let k = 1; k <= n; k++) { const d = p.setback / 10; let N = inset(Q, p.sides === 'all' ? d : .3); if (N && p.sides !== 'all') N = clip(N, 0, 1, -D / 2 + k * d); if (N && p.sides === 'three') { const q = box(P); N = clip(N, 1, 0, q.s0 + k * d); N = N && clip(N, -1, 0, -(q.s1 - k * d)); } if (!N || Math.abs(area(N)) < 16 || box(N).w < 4 || box(N).d < 4) break; steps.push(N); Q = N; }
      const m0 = Math.min(box(P).w, box(P).d); P = corner(P); for (let k = 0; k < steps.length; k++) steps[k] = corner(steps[k], Math.max(.35, Math.min(box(steps[k]).w, box(steps[k]).d) / m0)); // each tier's corners are its own, so a cut corner is as wide on the last as on the first
      const m = steps.length, f0 = m ? from : F, lows = [f0]; for (let k = 1; k < m; k++) lows.push(f0 + Math.round((F - f0) * k / m)); const yOf = (fl) => (fl >= F ? hgt : fl * storey + .3);
      const b = { ...base, ...o, id: key, rings: close(P), height: r1(m ? yOf(f0) : hgt) }; if (m) flat(b); else roofOf(b, P);
      out.push(b); stats.area += Math.abs(area(P)); stats.floorArea += Math.abs(area(P)) * (m ? f0 : F); stats.height = Math.max(stats.height, hgt);
      steps.forEach((S, k) => { const top = k === m - 1, t = { ...base, ...o, id: key + '-' + (k + 1), like: key, part: true, rings: close(S), minHeight: r1(yOf(lows[k]) - 1.2), height: r1(top ? hgt : yOf(lows[k + 1])) };
        if (top) roofOf(t, S); else flat(t); out.push(t); stats.floorArea += Math.abs(area(S)) * ((top ? F : lows[k + 1]) - lows[k]); });
    }
    const fs = p.wing / 100, e = p.bayDepth / 10;
    switch (p.footprint) {
      case 'row': { const n = p.units, uw = W / n; // each house its own colour, every other one standing a little back, some a storey taller
        for (let i = 0; i < n; i++) { const off = i % 2 ? p.stagger / 10 * (.7 + .6 * r()) : 0, tall = p.floors > 1 && r() < .3 ? H + storey * (r() < .5 ? 1 : -1) : H;
          mass(rect(uw - .06, D - off, -W / 2 + (i + .5) * uw, off / 2), id + '-u' + i, tall, { party: [...(i > 0 ? [[-1, 0]] : []), ...(i < n - 1 ? [[1, 0]] : [])], colour: hsl((p.hue + Math.round((r() - .5) * 26) + 360) % 360, p.tone, clamp(p.light + (r() - .5) * 16, 20, 95)) }); } break; }
      case 'bays': mass(bays(W, D, p.bays, e, 3.2) || rect(W, D), id, H); break;
      case 'pavilions': mass(pavilions(W, D, e, 'both') || pavilions(W, D, e, 'middle') || rect(W, D), id, H); break;
      case 'L': mass(ell(W, D, 1 - fs, clamp(1 - fs, .25, .7), r() < .5 ? 1 : -1), id, H); break;
      case 'U': case 'court': { const a = clamp(W * fs * .5, 3, W / 2 - 2), t0 = clamp(-D / 2 + D * fs, -D / 2 + 3, D / 2 - 3), hw = W / 2, hd = D / 2, court = p.footprint === 'court', wd = court ? clamp(D * fs * .5, 3, hd - t0 - 3) : 0;
        mass([[-hw, -hd], [hw, -hd], [hw, hd], [hw - a, hd], [hw - a, t0], [-hw + a, t0], [-hw + a, hd], [-hw, hd]], id, H);
        if (court && wd >= 3) { const was = out.length, T = p.tiers; p.tiers = 0; mass(rect(W - 2 * a, wd, 0, hd - wd / 2), id + '-w', Math.max(storey + .3, H - storey), { like: id }); p.tiers = T; for (let i = was; i < out.length; i++) { out[i].roof = 'flat'; out[i].build = 'block'; } }
        break; }
      case 'T': { const bar = clamp(D * (1 - fs), 4, D - 3), sw = clamp(W * fs, 4, W - 2), hw = W / 2, hd = D / 2, t0 = -hd + bar; mass([[-hw, -hd], [hw, -hd], [hw, t0], [sw / 2, t0], [sw / 2, hd], [-sw / 2, hd], [-sw / 2, t0], [-hw, t0]], id, H); break; }
      case 'irregular': { const spans = [], n = 2 + Math.floor(r() * 3); let s = -W / 2 + 1.5 + r() * 3; // steps along the street face, and a rear corner cut away
        for (let i = 0; i < n && s < W / 2 - 4; i++) { const s1 = Math.min(W / 2, s + 2.6 + r() * Math.max(1, W * .16)); spans.push([s, s1, (r() < .5 ? 1 : -.6) * e * (.5 + r() * .7)]); s = s1 + 2.4 + r() * W * .12; }
        let P = front(W, D, spans); if (r() < .7) P = chamfer(P, corners(P, 1, 'rear'), Math.min(W, D) * (.2 + .2 * r())); mass(P, id, H); break; }
      default: mass(rect(W, D), id, H);
    }
    stats.parts = out.length; stats.area = Math.round(stats.area); stats.floorArea = Math.round(stats.floorArea); stats.height = r1(stats.height);
    let hx = 0, hz = 0; for (const b of out) for (const [x, z] of b.rings[0]) { hx = Math.max(hx, Math.abs(x)); hz = Math.max(hz, Math.abs(z)); }
    return { buildings: out, stats, half: [hx, hz], settings: p };
  }
  /** The buildings of generate() turned by yaw (radians) and set down at (x, z), each with `tag` before its id. */
  function place(buildings, x, z, yaw, tag) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), t = tag ? tag + ':' : '';
    const turn = (q) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
    return buildings.map((b) => ({ ...b, id: t + b.id, parcel: t + b.parcel, ...(b.like ? { like: t + b.like } : {}), ...(b.front ? { front: turn(b.front) } : {}), ...(b.party ? { party: b.party.map(turn) } : {}), rings: b.rings.map((R) => R.map(([px, pz]) => [r2(x + px * c - pz * s), r2(z + px * s + pz * c)])) }));
  }

  return { random, hashS, area, within, middle, convex, corners, chamfer, round, inset, clip, front, pavilions, bays, ell, rect, box, articulate,
    FIELDS, FIELD, TYPES, FOOTPRINTS, FOOT_LABEL, FAMILIES, SKINS, ROOFS, ROOF_LABEL, PLACES, PLACE_LABEL, SIDES, SIDE_LABEL, GROUNDS, GROUND_LABEL, CORNERS, CORNER_LABEL, GREENS, TAIL_LABEL, BARGE_LABEL, TIMBER_LABEL, EXTRA_LABEL, EAVE_LABEL, GUTTER_LABEL, DOOR_LABEL, normalize, encode, decode, shuffle, generate, place, hsl };
});
