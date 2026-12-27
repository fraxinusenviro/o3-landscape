/* OZONE LANDSCAPE — the roads as a network: one way of asking where the roads go, over whatever made them (city.js, island.js, a game's raceway,
 * planet.js on its sphere, the Studio's authored alignments). It reads their roads and keeps nothing of its own in them.
 *
 *   const N = OzoneRoadNet.build(g)            a city or an island (g.roads), plan metres, points [x, z]
 *             OzoneRoadNet.sphere(data, R)     a planet's roads (planet.js roadNet), points unit vectors, lengths metres on the sphere
 *             OzoneRoadNet.authored(list)      read only: alignments [{ id, name, line: [[x, z] …], from (station), width, surface, s, z (its grade line) }]
 *             OzoneRoadNet.studio(ops, RD)     the same of the Studio's road operations (road.js); link.height(s) is the design height
 *   N.links [{ id, road (its index), name, kind, from, to (nodes), line, cum, len (m), half, width, cls, surface, level, spans, access, oneway, at0
 *             (station of its start on its road), source }]     N.nodes [{ id, p, links, level }]
 *   N.project(p, { max, use, level })          the nearest road: { link, s, p, d, side } or null; side −1 left, 1 right of its direction
 *   N.at(link, s)                              { p, t (unit tangent), link, s }      N.surface(p)   { link, s, d, on, surface } or null
 *   N.route(a, b, { use })                     { status 'ok' | 'here' | 'unreachable' | 'off-network', metres, line, legs, turns, start, end, walk }
 *   N.close(link, a, b, why) → id, N.open(id)  shut for a while, from station a to b of a link (all of it without); N.rev goes up with either
 *   N.guide({ use, off, wait })                a route kept to: update(a, b, dt) → what is left of it, the next turn, and when it was thought again
 *   N.hash()                                   of what the roads are, the same for the same roads in whatever order they come
 *
 * ROADS MEET WHERE THEIR MAKER SAYS SO: where they share a point, to the centimetre. A road that crosses another in plan and shares no
 * point with it goes over or under; a bridge joins only at its two ends. The one exception is a game's own lane, whose maker ends it on the
 * middle of a street (r.track): it is joined there, the street divided, and the node says so (by: 'touch'). Ids come of the road (r.id, or its
 * ends) and not of its place in the list, so that a road added or taken away leaves the others' alone.
 *
 * WHO MAY USE A ROAD (access) comes of its kind, not of the name on its sign: use 'car' (whoever drives), 'traffic' (the city's own),
 * 'race', 'walk', 'tour' (an island's guided drives: its streets and trunk roads). A driveway is for whoever is going to it ('end'): never a way through.
 *
 * Pure (no DOM), tested in test/roadnet.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneRoadNet = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const V = 1, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ACCESS = {
    street: { car: 1, traffic: 1, race: 1, walk: 1, tour: 1 }, harbour: { car: 1, traffic: 1, race: 1, walk: 1 }, trunk: { car: 1, traffic: 1, race: 1, walk: 1, tour: 1 },
    driveway: { car: 'end', traffic: 0, race: 0, walk: 1 }, lane: { car: 1, traffic: 0, race: 1, walk: 1 }, raceway: { car: 0, traffic: 0, race: 1, walk: 0 }, authored: { car: 1, traffic: 0, race: 0, walk: 1 },
  };
  /** What a road is. Its maker says (r.kind); worlds from before it did are told by their flags, and an island's by the few words its maker used. */
  const kindOf = (r) => r.kind || (r.track ? (r.line && r.line.length > 3 && r.line[0].join() === r.line[r.line.length - 1].join() ? 'raceway' : 'lane') : r.city ? 'street' : /^Driveway/.test(r.name || '') ? 'driveway' : /^Harbour/.test(r.name || '') ? 'harbour' : 'trunk');

  /* The two worlds a road can lie in: how far, part of the way, and where on a piece a point is nearest. */
  const PLANE = {
    size: 64, dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    key: (p) => Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100),
    side: (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]),
    turn: (a, b, c, d) => { const ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1]; return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz); }, // right +
  };
  const SPHERE = (R) => {
    const unit = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], D = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return { size: 400 / R, dist: (a, b) => R * 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2)), mix: (a, b, t) => unit([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t)), key: (p) => p.map((v) => Math.round(v * 1e7)).join(','),
      side: (p, a, b) => -D(p, X(a, b)), turn: (a, b, c, d) => { const flat = (u, v) => { const w = [0, 1, 2].map((i) => v[i] - u[i]), k = D(w, b); return [0, 1, 2].map((i) => w[i] - b[i] * k); }, u = flat(a, b), v = flat(c, d); return -Math.atan2(D(X(u, v), b), D(u, v)); } };
  };
  const nearOn = (p, a, b) => { let n = 0, d = 0; for (let i = 0; i < a.length; i++) { n += (p[i] - a[i]) * (b[i] - a[i]); d += (b[i] - a[i]) ** 2; } return d ? clamp(n / d, 0, 1) : 0; };

  /** Two 32-bit sums of a text, in hex: enough to tell one network from another. */
  function digest(s) { let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); }
  /** The ids of a list of roads: each its own (r.id), or of its two ends; two that share both are told apart by where their middles lie. */
  function ids(roads, M = PLANE) {
    const out = roads.map((r) => (r.id != null ? String(r.id) : null)), same = new Map();
    roads.forEach((r, i) => { if (out[i] != null || !r.line || r.line.length < 2) return; const a = M.key(r.line[0]), b = M.key(r.line[r.line.length - 1]), k = kindOf(r)[0] + ':' + a + '>' + b; if (!same.has(k)) same.set(k, []); same.get(k).push(i); });
    for (const [k, L] of same) { if (L.length > 1) L.sort((i, j) => { const m = (r) => M.key(r.line[r.line.length >> 1]); return m(roads[i]) < m(roads[j]) ? -1 : m(roads[i]) > m(roads[j]) ? 1 : 0; }); L.forEach((i, n) => { out[i] = n ? k + '#' + (n + 1) : k; }); }
    return out;
  }

  /** A link is known by its road and the node it starts at (not by how far along that is: a road laid again keeps its links); twice from one node, by its turn. */
  const linkId = (road, k, used) => { const n = (used.get(k) || 0) + 1; used.set(k, n); return road + '@' + k + (n > 1 ? '#' + n : ''); };

  /** The network of a list of roads. o: { metric, touch(r): may be joined to the middle of another, bans: [{ from, to (road ids), at }] } */
  function make(roads, o = {}) {
    const M = o.metric || PLANE, RID = ids(roads, M), nodes = [], links = [], byKey = new Map(), key = M.key, G = M.size, dims = (roads.find((r) => r.line && r.line.length) || { line: [[0, 0]] }).line[0].length;
    const node = (k, p, by) => { let i = byKey.get(k); if (i == null) { byKey.set(k, i = nodes.length); nodes.push({ id: 'n' + k, p, links: [], level: 0, by: by || 'shared' }); } return i; };
    /* 1 where roads meet: a point two roads have, or one road twice */
    const seen = new Map(), good = roads.map((r) => !!(r.line && r.line.length > 1)); roads.forEach((r, i) => { if (!good[i]) return; r.line.forEach((p, j) => { if (r.bridge && j && j < r.line.length - 1) return; const k = key(p); seen.set(k, (seen.get(k) || 0) + 1); }); });
    /* 2 a lane that ends on the middle of a street: the street is divided there */
    const cuts = new Map(), touch = o.touch || ((r) => !!r.track);
    roads.forEach((r, i) => { if (!good[i] || !touch(r)) return; for (const end of [0, r.line.length - 1]) { const p = r.line[end]; if (seen.get(key(p)) > 1) continue; let best = null; roads.forEach((q, j) => { if (j === i || !good[j] || q.bridge) return; for (let n = 1; n < q.line.length; n++) { const a = q.line[n - 1], b = q.line[n], t = nearOn(p, a, b), c = M.mix(a, b, t), d = M.dist(p, c); if (d < 1 && (!best || d < best.d)) best = { d, j, n, t, c }; } }); if (best) { if (!cuts.has(best.j)) cuts.set(best.j, []); cuts.get(best.j).push({ n: best.n, t: best.t, p: best.c, k: key(p) }); byKey.has(key(p)) || node(key(p), p, 'touch'); seen.set(key(p), 2); } } });
    /* 3 the links between them */
    roads.forEach((r, i) => {
      if (!good[i]) return; const kind = kindOf(r), pts = []; r.line.forEach((p, j) => { if (j) for (const c of (cuts.get(i) || []).filter((q) => q.n === j).sort((a, b) => a.t - b.t)) if (M.dist(c.p, r.line[j - 1]) > .01 && M.dist(c.p, p) > .01) pts.push({ p: c.p, k: c.k, stop: true }); else seen.set(key(M.dist(c.p, p) > .01 ? r.line[j - 1] : p), 2); pts.push({ p, k: key(p), stop: j === 0 || j === r.line.length - 1 || !r.bridge && seen.get(key(p)) > 1 }); });
      let run = [pts[0]], s0 = 0; const used = new Map(), put = () => {
        const line = run.map((q) => q.p), cum = [0]; for (let j = 1; j < line.length; j++) cum.push(cum[j - 1] + M.dist(line[j - 1], line[j])); const len = cum[cum.length - 1]; if (!(len > 0)) return; const from = node(run[0].k, line[0]), to = node(run[run.length - 1].k, line[line.length - 1]), id = links.length, half = r.half || 3;
        links.push({ i: id, id: linkId(RID[i], run[0].k, used), road: i, roadId: RID[i], name: r.name || '', kind, from, to, line, cum, len, half, width: 2 * half, cls: r.cls ?? (half >= 6 ? 0 : half >= 4.4 ? 1 : 2), surface: r.surface || (r.paved ? 'paved' : 'gravel'), level: r.bridge ? 1 : r.level || 0, spans: r.bridge ? [{ kind: 'bridge', a: 0, b: len }] : [], access: r.access || ACCESS[kind] || ACCESS.trunk, oneway: r.oneway || 0, at0: s0 + (r.from || 0), source: { by: r.by || (r.track ? 'game' : r.city ? 'city' : 'island'), road: RID[i] } });
        nodes[from].links.push(id); if (to !== from) nodes[to].links.push(id); s0 += len;
      };
      for (let j = 1; j < pts.length; j++) { run.push(pts[j]); if (pts[j].stop) { put(); run = [pts[j]]; } }
    });
    const byId = new Map(links.map((l) => [l.id, l])), linkOf = (l) => (typeof l === 'object' && l ? l : typeof l === 'number' ? links[l] : byId.get(l));

    /* where they are */
    const cells = new Map(), cellOf = (p) => { const c = []; for (let i = 0; i < dims; i++) c.push(Math.floor(p[i] / G)); return c; };
    for (const l of links) for (let j = 1; j < l.line.length; j++) { const a = cellOf(l.line[j - 1].map((v, i) => Math.min(v, l.line[j][i]))), b = cellOf(l.line[j - 1].map((v, i) => Math.max(v, l.line[j][i]))), at = a.slice(); for (;;) { const k = at.join(); let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(l.i, j); let d = 0; while (d < dims && ++at[d] > b[d]) at[d] = a[d++]; if (d === dims) break; } }
    const unit = M === PLANE ? G : M.dist([1, 0, 0], M.mix([1, 0, 0], [0, 1, 0], 0)) + 400; // metres across a cell
    const may = (l, use) => (use == null ? 1 : typeof use === 'function' ? use(l) : l.access[use] ?? 0);
    const rank = (l, use) => (typeof use === 'string' && l.access[use] === 'end' ? 1 : 0), lo = Array(dims).fill(Infinity), hi = Array(dims).fill(-Infinity); for (const k of cells.keys()) k.split(',').forEach((v, i) => { lo[i] = Math.min(lo[i], +v); hi[i] = Math.max(hi[i], +v); });
    function project(p, q = {}) {
      const max = q.max ?? 1200, c = cellOf(p); if (!links.length || !c.every(Number.isFinite)) return null; let best = null; const first = Math.max(0, ...c.map((v, i) => Math.max(lo[i] - v, v - hi[i]))), last = Math.min(Math.ceil(max / unit) + 1, Math.max(...c.map((v, i) => Math.max(v - lo[i], hi[i] - v)))); // no farther than there are roads
      for (let r = first; r <= last; r++) {
        if (best && best.d <= (r - 1) * unit) break; const at = c.map((v) => v - r);
        for (;;) {
          let d = 0; if (at.some((v, i) => Math.abs(v - c[i]) === r)) { const L = cells.get(at.join()); if (L) for (let n = 0; n < L.length; n += 2) { const l = links[L[n]], j = L[n + 1]; if (!may(l, q.use) || q.link != null && l.i !== q.link) continue; const a = l.line[j - 1], b = l.line[j], t = nearOn(p, a, b), m = M.mix(a, b, t), far = M.dist(p, m), felt = far + (q.level != null && l.level !== q.level ? 6 : 0); if (far <= max && (!best || felt < best.felt - 1e-9 || Math.abs(felt - best.felt) <= 1e-9 && (rank(l, q.use) - rank(best.link, q.use) || (l.id < best.link.id ? -1 : 1)) < 0)) best = { link: l, s: l.cum[j - 1] + (l.cum[j] - l.cum[j - 1]) * t, p: m, d: far, felt, j }; } }
          while (d < dims && ++at[d] > c[d] + r) at[d] = c[d++] - r; if (d === dims) break;
        }
      }
      if (best) { const l = best.link; for (const j of [best.j - 1, best.j]) if (Math.abs(l.cum[j] - best.s) < .005) { best.s = l.cum[j]; best.p = l.line[j]; } best.side = Math.sign(M.side(p, best.link.line[best.j - 1], best.link.line[best.j])) || 1; delete best.felt; } return best;
    }
    function at(link, s) { const l = linkOf(link); s = clamp(s, 0, l.len); let j = 1; while (j < l.cum.length - 1 && l.cum[j] < s) j++; const a = l.line[j - 1], b = l.line[j], d = l.cum[j] - l.cum[j - 1] || 1; return { p: M.mix(a, b, (s - l.cum[j - 1]) / d), t: b.map((v, i) => (v - a[i]) / (Math.hypot(...b.map((w, n) => w - a[n])) || 1)), link: l, s }; }
    /** What one stands on: the road under a point, if there is one within its edge and `verge` m. */
    function surface(p, q = {}) { const h = project(p, { max: 30, ...q }); return h ? { link: h.link, s: h.s, d: h.d, on: h.d <= h.link.half + (q.verge || 0), surface: h.link.surface, level: h.link.level } : null; }
    /** The points of a link from station a to b, either way. */
    function piece(link, a, b) { const l = linkOf(link), back = a > b, lo = Math.min(a, b), hi = Math.max(a, b), out = [at(l, lo).p]; for (let j = 0; j < l.line.length; j++) if (l.cum[j] > lo + 1e-6 && l.cum[j] < hi - 1e-6) out.push(l.line[j]); out.push(at(l, hi).p); return back ? out.reverse() : out; }

    /* what is shut for now */
    const N = { v: V, rev: 1, nodes, links, metric: M, project, at, surface, piece, link: linkOf, close, open, route, guide, hash, closed: new Map() }, shut = new Map(), cache = new Map(); let nth = 0;
    function changed() { N.rev++; cache.clear(); shut.clear(); for (const c of N.closed.values()) { if (!shut.has(c.link)) shut.set(c.link, []); shut.get(c.link).push(c); } }
    function close(link, a, b, why = '') { const l = linkOf(link); if (!l) return null; const id = 'c' + ++nth; N.closed.set(id, { id, link: l.i, a: Math.max(0, a ?? 0), b: Math.min(l.len, b ?? l.len), why }); changed(); return id; }
    function open(id) { if (id == null ? !N.closed.size : !N.closed.delete(id)) return false; if (id == null) N.closed.clear(); changed(); return true; }
    const barred = (i, a, b) => (shut.get(i) || []).some((c) => Math.min(a, b) < c.b && Math.max(a, b) > c.a);
    const banned = new Set((o.bans || []).map((q) => q.from + '|' + q.to)), turnOk = (a, b) => !banned.size || !banned.has(links[a].roadId + '|' + links[b].roadId);

    /* THE WAY FROM ONE PLACE TO ANOTHER. Each link is two, one each way (2i forward, 2i + 1 back), so that one-way streets and turns not
     * allowed are kept to; the first and the last are gone along in part. A* by the straight line left, which is never more than the road's. */
    function route(a, b, q = {}) {
      const use = q.use || 'car', pa = a.p || a, pb = b.p || b, S = a.link ? a : project(pa, { use, max: q.max ?? 1200, level: a.level ?? q.level }), E = b.link ? b : project(pb, { use, max: q.max ?? 1200, level: b.level });
      const walked = (from) => ({ from, to: pb, metres: M.dist(from, pb) });
      if (!S || !E) return { status: 'off-network', metres: null, line: [], legs: [], turns: [], start: S, end: E, walk: null };
      const ck = typeof use === 'string' ? [use, S.link.i, S.s, E.link.i, E.s, pb].join() : null; if (ck && cache.has(ck)) return cache.get(ck);
      const L = links.length * 2, cost = new Float64Array(L).fill(Infinity), prev = new Int32Array(L).fill(-1), heap = [], h = (i) => M.dist(nodes[i].p, E.p), head = (d) => (d & 1 ? links[d >> 1].from : links[d >> 1].to), can = (d) => { const l = links[d >> 1]; return !(l.oneway && (l.oneway > 0) === !!(d & 1)); };
      const push = (f, d) => { let c = heap.push([f, d]) - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } }, pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let c = 0; for (;;) { let k = 2 * c + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= heap[c][0]) break; [heap[k], heap[c]] = [heap[c], heap[k]]; c = k; } } return top; };
      // The ends: each way onto the last link, and how far along it one gets; short of what is shut, if that is where one is going.
      const ends = new Map(), eL = E.link; for (const d of [2 * eL.i, 2 * eL.i + 1]) { if (!can(d)) continue; const back = d & 1, into = back ? eL.len : 0; let to = E.s; for (const c of shut.get(eL.i) || []) { if (!back && c.a < to) to = c.a; if (back && c.b > to) to = c.b; } if (Math.abs(to - into) > 1e-9 || !(shut.get(eL.i) || []).length) ends.set(d, { to, cost: Math.abs(to - into), short: Math.abs(E.s - to) }); }
      let done = null; const far = (e) => (e.short > .5 ? 1e9 + e.short * 3 : 0), finish = (total, last, s0, e) => { const f = total + far(e); if (!done || f < done.f) done = { f, metres: total, last, s0, e }; };
      for (const d of [2 * S.link.i, 2 * S.link.i + 1]) {
        if (!can(d)) continue; const back = d & 1, out = back ? 0 : S.link.len;
        if (S.link === eL && (back ? E.s <= S.s : E.s >= S.s)) { let to = E.s; for (const c of shut.get(eL.i) || []) { if (!back && c.b > S.s && c.a < to) to = Math.max(S.s, c.a); if (back && c.a < S.s && c.b > to) to = Math.min(S.s, c.b); } finish(Math.abs(to - S.s), -1, S.s, { to, short: Math.abs(E.s - to), d }); }
        if (barred(S.link.i, S.s, out)) continue; const c = Math.abs(out - S.s); if (c < cost[d]) { cost[d] = c; prev[d] = -2; push(c + h(head(d)), d); }
      }
      while (heap.length) {
        const [f, d] = pop(), g = cost[d], n = head(d); if (f > g + h(n) + 1e-6) continue; if (done && f >= done.f) break;
        const N2 = nodes[n].links; for (const i of N2) for (const w of [2 * i, 2 * i + 1]) {
          const l = links[i]; if ((w & 1 ? l.to : l.from) !== n || !can(w)) continue; if (i === d >> 1 && l.from !== l.to && N2.length > 1) continue; if (!turnOk(d >> 1, i)) continue;
          if (ends.has(w)) { const e = ends.get(w), t = g + e.cost; if (!done || t + far(e) < done.f) finish(t, d, null, { ...e, d: w }); }
          if (may(l, use) !== 1 && l !== eL && may(l, use) !== true || barred(i, 0, l.len)) continue; const t = g + l.len; if (t < cost[w] - 1e-9) { cost[w] = t; prev[w] = d; push(t + h(head(w)), w); }
        }
      }
      let out;
      if (!done) out = { status: 'unreachable', metres: null, line: [], legs: [], turns: [], start: S, end: E, walk: null };
      else {
        const legs = [], e = done.e, l = links[e.d >> 1]; if (done.last === -1) legs.push({ link: l, a: S.s, b: e.to }); else { legs.push({ link: l, a: e.d & 1 ? l.len : 0, b: e.to }); for (let d = done.last; d >= 0; d = prev[d]) { const k = links[d >> 1], first = prev[d] === -2; legs.push({ link: k, a: first ? S.s : d & 1 ? k.len : 0, b: d & 1 ? 0 : k.len }); if (first) break; } legs.reverse(); }
        const line = [], turns = []; let s = 0, was = null; for (const g of legs) { const P = piece(g.link, g.a, g.b); if (was && P.length > 1 && was.length > 1) { const v = M.turn(was[was.length - 2], was[was.length - 1], P[0], P[1]), n = nodes[g.a < g.b || g.a === 0 ? g.link.from : g.link.to], A = Math.abs(v), kind = A > 2.6 ? 'back' : A < .42 ? 'on' : (A > 1.95 ? 'sharp ' : A < .85 ? 'slight ' : '') + (v > 0 ? 'right' : 'left'); if (n.links.length > 2 || A > .85) turns.push({ s, p: P[0], kind, angle: v, name: g.link.name, node: n.id }); } if (Math.abs(g.b - g.a) > 1e-9) was = P; for (const p of P) if (!line.length || M.dist(line[line.length - 1], p) > 1e-6) line.push(p); g.s = s; s += Math.abs(g.b - g.a); }
        const last = line[line.length - 1] || E.p, foot = M.dist(last, pb), from = M.dist(pa, S.p), shutOut = e.short > .5;
        out = { status: s < .5 && !shutOut ? 'here' : 'ok', metres: s, line: line.length > 1 ? line : [S.p, last], legs: legs.filter((g) => g.a !== g.b || legs.length === 1), turns: turns.filter((t) => t.kind !== 'on' || t.name && legs.some((g) => g.s < t.s && g.link.name !== t.name)), start: { ...S, gap: from }, end: { ...E, p: last, gap: foot, short: shutOut ? e.short : 0 }, walk: foot > eL.half + 1 ? walked(last) : null };
      }
      out.rev = N.rev; if (ck) { if (cache.size > 64) cache.delete(cache.keys().next().value); cache.set(ck, out); } return out;
    }

    /** One who is shown the way keeps to a route until it is no longer theirs: `off` m from it for `wait` s, or somewhere else to go, or a road shut on it. */
    function guide(q = {}) {
      const off = q.off ?? 22, wait = q.wait ?? 2.5; let R = null, to = null, away = 0, rev = 0, cum = [], s = 0, n = 0;
      const find = (p, lo, hi) => { let best = Infinity, w = s; for (let j = 1; j < R.line.length; j++) { if (cum[j] < lo || cum[j - 1] > hi) continue; const t = nearOn(p, R.line[j - 1], R.line[j]), d = M.dist(p, M.mix(R.line[j - 1], R.line[j], t)); if (d < best - 1e-9) { best = d; w = cum[j - 1] + (cum[j] - cum[j - 1]) * t; } } return [best, w]; };
      function think(a, b) { R = route(a, b, q); to = b.p || b; rev = N.rev; away = 0; s = 0; n++; cum = [0]; for (let j = 1; j < R.line.length; j++) cum.push(cum[j - 1] + M.dist(R.line[j - 1], R.line[j])); }
      return {
        get route() { return R; }, get thought() { return n; }, forget() { R = null; },
        update(a, b, dt = 0) {
          const p = a.p || a, d2 = b.p || b; let again = !R || rev !== N.rev || M.dist(to, d2) > (q.move ?? 6), d = 0;
          if (!again && R.line.length > 1) { let w; [d, w] = find(p, s - 30, s + 90); if (d > off) [d, w] = find(p, 0, Infinity); if (d > off) { away += dt; again = away > wait; } else { away = 0; s = w; } }
          else if (!again) { away += dt; again = away > wait; } // no way was found: asked again now and then
          if (again) { think(a, b); if (R.line.length > 1) [d, s] = find(p, 0, Infinity); }
          const ok = R.status === 'ok' || R.status === 'here', turn = ok ? R.turns.find((t) => t.s > s + 3) : null, left = ok ? Math.max(0, R.metres - s) : null; let line = R.line; if (ok && line.length > 1) { let j = 1; while (j < cum.length - 1 && cum[j] <= s) j++; const u = (s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1); line = [M.mix(R.line[j - 1], R.line[j], clamp(u, 0, 1)), ...R.line.slice(j)]; }
          return { status: R.status, left, line, turn: turn ? { ...turn, in: turn.s - s } : null, walk: R.walk, end: R.end, off: d, again, s };
        },
      };
    }
    function hash() { const n2 = (v) => (M === PLANE ? v.toFixed(2) : v.toFixed(7)); return digest(links.map((l) => [l.id, l.kind, n2(l.half), l.surface, l.level, l.oneway, nodes[l.from].id, nodes[l.to].id, l.line.map((p) => p.map(n2).join()).join(' ')].join('|')).sort().join('\n')); }
    return N;
  }

  /** A city's or an island's. */
  const nets = typeof WeakMap === 'function' ? new WeakMap() : null;
  function build(g, o = {}) { return make(g.roads || [], { bans: g.bans, ...o }); }
  /** The one every part of a world shares, made when first asked for and again when its roads are others (g.roadRev, or how many there are).
   *  peek(g): that one, if anybody has asked for it. */
  function of(g) { const N0 = peek(g); if (N0) return N0; const N = build(g); if (nets) nets.set(g.roads, { k: rev(g), N }); return N; }
  const rev = (g) => (g.roadRev || 0) + '/' + g.roads.length; function peek(g) { const had = nets && g.roads && nets.get(g.roads); return had && had.k === rev(g) ? had.N : null; }
  /** A planet's: data.P the points (x, y, z on the unit sphere), data.L where each road's points begin (and the last ends), data.B 1 where a point
   *  is on a bridge, data.K the kind (0 a road, 1 a lane). Its bridges are parts of roads: spans, and no links of their own. */
  function sphere(data, R) {
    const { P, L, B, K } = data, M = SPHERE(R), roads = []; for (let l = 0; l + 1 < L.length; l++) { const line = []; for (let i = L[l]; i < L[l + 1]; i++) line.push([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); roads.push({ line, kind: 'trunk', paved: !(K && K[l]), half: K && K[l] ? 2.25 : 3.5, cls: K && K[l] ? 2 : 0, by: 'planet' }); }
    const N = make(roads, { metric: M, touch: () => false }); if (B) for (const l of N.links) { const o = L[l.road] + Math.max(0, roads[l.road].line.indexOf(l.line[0])); let a = null; for (let j = 0; j <= l.line.length; j++) { const on = j < l.line.length && B[o + j]; if (on && a == null) a = l.cum[Math.max(0, j - 1)]; else if (!on && a != null) { l.spans.push({ kind: 'bridge', a, b: l.cum[Math.min(j, l.line.length - 1)] }); a = null; } } } return N;
  }
  /** The Studio's alignments, to be read and not written: where a station is, and which way it goes there. Two that share an end are joined. */
  function authored(list) {
    const roads = (list || []).map((a) => ({ id: a.id, name: a.name, line: a.line.map((p) => [p[0], p[1]]), half: (a.width || 7) / 2, surface: a.surface || 'paved', from: a.from || 0, kind: 'authored', by: 'studio', bridge: !!a.bridge, s: a.s, z: a.z, joins: a.joins || [] })), given = roads.map((r) => r.line.slice()), touch = new Set();
    // Where the Studio cut one back to another's edge (joinRoads), the way goes on to the other's centreline.
    roads.forEach((r, i) => { for (const end of r.joins) { const p = given[i][end ? given[i].length - 1 : 0]; let best = null; given.forEach((L, j) => { if (j === i) return; for (let n = 1; n < L.length; n++) { const c = PLANE.mix(L[n - 1], L[n], nearOn(p, L[n - 1], L[n])), d = PLANE.dist(p, c); if (d < roads[j].half + 9 && (!best || d < best.d)) best = { d, c }; } }); if (!best) continue; touch.add(r); if (best.d < .01) continue; if (end) r.line.push(best.c); else { r.line.unshift(best.c); r.from -= best.d; } } });
    const N = make(roads, { touch: (r) => touch.has(r) }); for (const l of N.links) { const r = roads[l.road]; if (r.s && r.z) l.height = (s) => { const q = clamp(l.at0 + s, r.s[0], r.s[r.s.length - 1]); let a = 0, b = r.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (r.s[m] < q) a = m; else b = m; } return r.z[a] + (r.z[b] - r.z[a]) * (q - r.s[a]) / (r.s[b] - r.s[a] || 1); }; } return N;
  }
  /** The same of the Studio's road operations (road.js): their centrelines, and once they have been worked out (RD.result) their grade lines. */
  function studio(ops, RD) { return authored((ops || []).filter((o) => o.type === 'road' && o.pts && o.pts.length > 1).map((o, i) => { const P = o.params || {}, r = RD && RD.result(o); return { id: P.id || 'road-' + i, name: P.name, line: o.pts, width: P.surfaceWidth, surface: P.surface, joins: [P.joinStart ? 0 : null, P.joinEnd ? 1 : null].filter((v) => v != null), s: r && Array.from(r.A.s), z: r && Array.from(r.A.zc) }; })); }

  /** Streets that cross in plan without a junction and with neither of them a bridge: what a generator ought not to leave. → [[a, b, point]] of link ids. */
  function crossings(N) {
    const out = [], L = N.links, box = L.map((l) => [Math.min(...l.line.map((p) => p[0])), Math.min(...l.line.map((p) => p[1])), Math.max(...l.line.map((p) => p[0])), Math.max(...l.line.map((p) => p[1]))]), order = L.map((_, i) => i).sort((a, b) => box[a][0] - box[b][0]);
    for (let u = 0; u < order.length; u++) for (let v = u + 1; v < order.length; v++) {
      const i = order[u], j = order[v], A = box[i], B = box[j]; if (B[0] > A[2]) break; if (B[1] > A[3] || B[3] < A[1] || L[i].level || L[j].level) continue; const ends = [L[i].from, L[i].to];
      for (let a = 1; a < L[i].line.length; a++) for (let b = 1; b < L[j].line.length; b++) { const [p, q] = [L[i].line[a - 1], L[i].line[a]], [r, s] = [L[j].line[b - 1], L[j].line[b]], dx = q[0] - p[0], dz = q[1] - p[1], ex = s[0] - r[0], ez = s[1] - r[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-9) continue; const t = ((r[0] - p[0]) * ez - (r[1] - p[1]) * ex) / D, w = ((r[0] - p[0]) * dz - (r[1] - p[1]) * dx) / D; if (t < 0 || t > 1 || w < 0 || w > 1) continue; const x = [p[0] + dx * t, p[1] + dz * t]; if ((ends.includes(L[j].from) || ends.includes(L[j].to)) && [L[j].from, L[j].to].some((n) => ends.includes(n) && Math.hypot(N.nodes[n].p[0] - x[0], N.nodes[n].p[1] - x[1]) < .05)) continue; out.push([L[i].id, L[j].id, x]); }
    } return out;
  }
  /** What a change does to the ways, to be seen before it is made: → { added, gone (roads), joined, parted ([name, name] pairs), pieces: [before, after] (how
   *  many networks that do not reach one another), cross: pairs that would now cross with no junction, loose: a road's end that is on another road but not joined to
   *  it, same: none of it, words: all that in a sentence or two }. */
  function compare(A, B) {
    const name = (N) => { const m = new Map(); for (const l of N.links) if (!m.has(l.roadId)) m.set(l.roadId, l.name || l.roadId); return m; }, a = name(A), b = name(B), pairs = (N) => { const m = new Map(); for (const n of N.nodes) { const r = [...new Set(n.links.map((q) => N.links[q.i ?? q].roadId))].sort(); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) m.set(r[i] + '\n' + r[j], [r[i], r[j]]); } return m; };
    const pieces = (N) => { const up = N.nodes.map((_, i) => i), f = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const l of N.links) up[f(l.from)] = f(l.to); return new Set(N.links.map((l) => f(l.from))).size; };
    const p = pairs(A), q = pairs(B), say = (m, [x, y]) => [m.get(x), m.get(y)], cr = (N) => new Map(crossings(N).map((c) => { const r = [N.link(c[0]).roadId, N.link(c[1]).roadId].sort(); return [r.join('\n'), r]; })), x0 = cr(A), x1 = cr(B), loose = [];
    for (const n of B.nodes) if (n.links.length === 1) { const l = B.links[n.links[0].i ?? n.links[0]], was = A.nodes.find((m) => m.id === n.id); for (const o of B.links) if (o.roadId !== l.roadId && !q.has([o.roadId, l.roadId].sort().join('\n'))) { let d = Infinity; for (let i = 1; i < o.line.length; i++) d = Math.min(d, PLANE.dist(n.p, PLANE.mix(o.line[i - 1], o.line[i], nearOn(n.p, o.line[i - 1], o.line[i])))); if (d < o.half + 3 && !(was && was.links.length === 1 && a.has(o.roadId))) { loose.push([b.get(l.roadId), b.get(o.roadId)]); break; } } }
    const out = { added: [...b.keys()].filter((k) => !a.has(k)).map((k) => b.get(k)), gone: [...a.keys()].filter((k) => !b.has(k)).map((k) => a.get(k)), joined: [...q].filter(([k]) => !p.has(k)).map(([, v]) => say(b, v)), parted: [...p].filter(([k, v]) => !q.has(k) && v.every((r) => b.has(r))).map(([, v]) => say(a, v)), pieces: [pieces(A), pieces(B)], cross: [...x1].filter(([k]) => !x0.has(k)).map(([, v]) => say(b, v)), loose };
    const two = (l, w) => (l.length ? l.slice(0, 3).map((v) => v.join(' ' + w + ' ')).join('; ') + (l.length > 3 ? '; and ' + (l.length - 3) + ' more' : '') + '.' : ''), [m, n] = out.pieces; out.same = !out.added.length && !out.gone.length && !out.joined.length && !out.parted.length && !out.cross.length && !out.loose.length && m === n;
    out.words = [out.joined.length && 'Joins ' + two(out.joined, 'to'), out.parted.length && 'Parts ' + two(out.parted, 'from'), out.cross.length && 'Crosses with no junction: ' + two(out.cross, 'and'), out.loose.length && 'Ends on a road without joining it: ' + two(out.loose, 'on'), n > m && m && 'The roads fall into ' + n + ' networks that do not reach one another (' + m + ' before).', n < m && n && 'The roads become ' + n + ' network' + (n > 1 ? 's' : '') + ' (' + m + ' before).'].filter(Boolean).join(' ') || (out.added.length && !a.size ? '' : 'The ways between the roads stay as they are.'); return out;
  }
  return { V, build, of, peek, sphere, authored, studio, make, ids, kindOf, digest, crossings, compare, ACCESS };
});
