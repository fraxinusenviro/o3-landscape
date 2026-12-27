/* OZONE LANDSCAPE — the ground a road is built on (3.1): cut into the hill on the one side, filled up on the other, level across, and with a grade of its own.
 *
 *   const G = OzoneRoadGrade.of(g, ground)     of a city's roads as they are now (kept until they change); ground(x, z) is the land before anybody built on it.
 *                                              Null for a world without a city of the second generation: its roads lie as they always lay
 *   G.at(x, z, h)                              the height of the ground there, where it was h
 *   G.on(x, z)                                 the height of the nearest road's own grade line, or NaN
 *   OzoneRoadGrade.make({ links, ground, limit(x, z), platforms })     the same of plain lines
 *
 * THE GRADE LINE. Each street's is first the land under its middle; then it is evened out over some 40 m each way, and made no steeper than its kind
 * may be (GRADE), all junctions together, so that whoever comes to one from three sides comes to one height. It may leave the land by no more than
 * `limit`: 5 m in the country, two in town, a metre or so by a house, whose doors stay where they are.
 *
 * ACROSS IT the road, its walks and a shoulder (FLAT) are level. From their edge the bank goes up to the land in a cutting, 1 up on 1.5, or down to it on
 * a fill, 1 down on 2, and where bank and land meet the land goes on as it was. Between two roads close by, the ground is shared out by how near each is.
 *
 * A bridge's road is left to its deck; a raceway was graded by whoever laid it. A freeway (freeway.js) brings its own grade line and widths: a platform,
 * where it runs on the ground, in a cutting or on a bank.
 *
 * Pure (no DOM), tested in test/roadgrade.test.js. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, M = factory(node ? require('./roadnet') : root.OzoneRoadNet, node ? require('./city') : root.OzoneCity); if (node) module.exports = M; else root.OzoneRoadGrade = M; })(typeof self !== 'undefined' ? self : this, function (RN, City) {
  'use strict';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), FLAT = 3.3, CUT = 1 / 1.5, FILL = .5, REACH = 13, STEP = 6, CELL = 24, GRADE = [.075, .1, .14], EVEN = 26;

  /** links: [{ line, half, cls, from, to (any keys), hold (its grade line is the land's) }]; platforms: [{ line: [[x, z, y]…], half, reach }], graded already. */
  function make(q) {
    const { ground } = q, limit = q.limit || (() => 5), X = [], Z = [], Y = [], raw = [], room = [], next = [], ends = new Map(), segs = [];
    const put = (x, z, y, r) => { X.push(x); Z.push(z); Y.push(y); raw.push(y); room.push(r); next.push([]); return X.length - 1; };
    const tie = (a, b, g) => { const d = Math.hypot(X[a] - X[b], Z[a] - Z[b]); if (d < .01) return; next[a].push(b, d, g); next[b].push(a, d, g); };
    let owner = 0; for (const l of q.links) {
      const id = owner++, L = l.line; let prev = -1; const end = (k, p) => { if (k == null) return put(p[0], p[1], ground(p[0], p[1]), l.hold ? 0 : limit(p[0], p[1])); let i = ends.get(k); if (i == null) ends.set(k, i = put(p[0], p[1], ground(p[0], p[1]), limit(p[0], p[1]))); if (l.hold) room[i] = 0; return i; };
      const list = [end(l.from, L[0])]; for (let i = 1; i < L.length; i++) { const [a, b] = [L[i - 1], L[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / STEP)); for (let k = 1; k <= n; k++) { if (i === L.length - 1 && k === n) { list.push(end(l.to, b)); break; } const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; list.push(put(x, z, ground(x, z), l.hold ? 0 : limit(x, z))); } }
      for (const i of list) { if (prev >= 0) { tie(prev, i, GRADE[l.cls ?? 1] || .1); segs.push({ a: prev, b: i, half: l.half, id, reach: REACH }); } prev = i; }
    }
    // Evened out: each point a little toward its neighbours, over and over; then no steeper than it may be; then even again. Never farther from the land than there is room for.
    const n = Y.length, keep = (i) => { Y[i] = clamp(Y[i], raw[i] - room[i], raw[i] + room[i]); }, even = (times) => { const W = new Float64Array(n); for (let t = 0; t < times; t++) { for (let i = 0; i < n; i++) { const m = next[i]; let s = 0, w = 0; for (let k = 0; k < m.length; k += 3) { const v = 1 / Math.max(1, m[k + 1]); s += Y[m[k]] * v; w += v; } W[i] = w ? Y[i] * .5 + s / w * .5 : Y[i]; } for (let i = 0; i < n; i++) { Y[i] = W[i]; keep(i); } } };
    const steep = (times) => { for (let t = 0; t < times; t++) { let most = 0; for (let i = 0; i < n; i++) for (let m = next[i], k = 0; k < m.length; k += 3) { const j = m[k]; if (j < i) continue; const d = Y[j] - Y[i], over = Math.abs(d) - m[k + 1] * m[k + 2]; if (over > .005) { const c = over / 2 * Math.sign(d); Y[i] += c; Y[j] -= c; keep(i); keep(j); most = Math.max(most, over); } } if (most < .01) break; } };
    even(Math.round((EVEN / STEP) ** 2)); steep(120); even(4);
    for (const p of q.platforms || []) { const id = owner++; let prev = -1; for (const [x, z, y] of p.line) { const i = put(x, z, y, 0); if (prev >= 0) segs.push({ a: prev, b: i, half: p.half, id, reach: p.reach || 24, firm: true }); prev = i; } }

    const S = segs.map((s) => { const x = X[s.a], z = Z[s.a], dx = X[s.b] - x, dz = Z[s.b] - z; return [x, z, dx, dz, dx * dx + dz * dz || 1, s.half + FLAT, Y[s.a], Y[s.b] - Y[s.a], s.id, s.reach, s.firm ? 1 : 0]; }), cells = new Map();
    S.forEach((s) => { const r = s[5] + s[9]; for (let i = Math.floor((Math.min(s[0], s[0] + s[2]) - r) / CELL); i <= Math.floor((Math.max(s[0], s[0] + s[2]) + r) / CELL); i++) for (let j = Math.floor((Math.min(s[1], s[1] + s[3]) - r) / CELL); j <= Math.floor((Math.max(s[1], s[1] + s[3]) + r) / CELL); j++) { const k = i * 65536 + j; let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(s); } });
    for (const L of cells.values()) L.sort((a, b) => a[8] - b[8]); // a road's pieces one after another: of each road only the nearest counts
    function at(x, z, h) {
      const L = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); if (!L) return h; let sum = 0, W = 0, near = Infinity, id = -1, d2 = Infinity, y = 0, wide = 0, reach = 0, firm = 0;
      // On a road's middle the ground is that road's; where two are one, it goes over from the one to the other.
      const take = () => { if (id < 0) return; const d = Math.sqrt(d2), e = Math.max(0, d - wide); if (e >= reach) return; const f = (1 - (e / reach) ** 2) / (1 + e * e * .7), w = f * f / (d + 1) ** 2 * (firm ? 40 : 1); sum += y * w; W += w; if (e < near) near = e; };
      for (const s of L) { if (s[8] !== id) { take(); id = s[8]; d2 = Infinity; wide = s[5]; reach = s[9]; firm = s[10]; } const a = x - s[0], b = z - s[1], t = clamp((a * s[2] + b * s[3]) / s[4], 0, 1), c = (a - s[2] * t) ** 2 + (b - s[3] * t) ** 2; if (c < d2) { d2 = c; y = s[6] + s[7] * t; } } take();
      if (!W) return h; const T = sum / W; return clamp(h, T - FILL * near, T + CUT * near);
    }
    function on(x, z) { const L = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); let best = Infinity, y = NaN; if (L) for (const s of L) { const a = x - s[0], b = z - s[1], t = clamp((a * s[2] + b * s[3]) / s[4], 0, 1), c = (a - s[2] * t) ** 2 + (b - s[3] * t) ** 2; if (c < best) { best = c; y = s[6] + s[7] * t; } } return y; }
    return { at, on, stations: n, X, Z, Y, raw, next };
  }

  const kept = new WeakMap();
  function of(g, ground) {
    if (!g.city || g.city.v !== 2 || g.grading === false) return null; const was = kept.get(g); if (was && was.roads === g.roads && was.way === g.freeway) return was.G;
    const N = RN.of(g), wall = new Map(), B = 32; for (const b of g.buildings) { const r = Math.hypot(b.w || 9, b.depth || 9) / 2 + 9; for (let i = Math.floor((b.x - r) / B); i <= Math.floor((b.x + r) / B); i++) for (let j = Math.floor((b.z - r) / B); j <= Math.floor((b.z + r) / B); j++) { const k = i * 65536 + j; if (!wall.has(k)) wall.set(k, []); wall.get(k).push([b.x, b.z, r]); } }
    const h = g.span / 2, idx = (x, z) => clamp(Math.round((z + h) / g.cell), 0, g.n - 1) * g.n + clamp(Math.round((x + h) / g.cell), 0, g.n - 1);
    // By a house a metre or so; toward open country more; at the water's edge none.
    const limit = (x, z) => { const y = ground(x, z), k = idx(x, z); if (y < 1 || g.lake[k] || g.sea && g.sea[k]) return 0; const L = wall.get(Math.floor(x / B) * 65536 + Math.floor(z / B)), close = L && L.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2]), u = City.urbanAt(g, x, z); return Math.min((close ? 1.3 : 2.2 + 3 * (1 - u)), (y - .8) * .6); };
    const links = N.links.filter((l) => !l.level).map((l) => ({ line: l.line, half: l.half, cls: l.cls, from: l.from, to: l.to, hold: l.kind === 'raceway' || l.kind === 'lane' }));
    const G = make({ links, ground, limit, platforms: g.freeway ? g.freeway.platforms : [] }); kept.set(g, { roads: g.roads, way: g.freeway, G }); return G;
  }
  return { of, make, FLAT, CUT, FILL };
});
