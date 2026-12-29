/* OZONE Terrain & Vegetation Engine — ACORN ALLEY: a maze chase on the roads of a real landscape.
 *
 * THE GAME   The maze is the level's own road network (Nova Scotia Road Network lines, as the level carries them). Acorns lie
 *            along every road; a squirrel gathers them. Four raccoons hunt the squirrel along the same roads, each in its own
 *            way. A golden acorn turns the tables for a few seconds: the raccoons run, and a caught one goes back to its den.
 *            Gather every acorn to clear the round; the next round is faster. Three lives.
 * THE VIEW   Along the street, behind the squirrel, between the houses; or from above (C), as the game was until 3.7. The town is built
 *            from the level's roads and buildings (town.js) and drawn with the bodies and the acorns by stage.js.
 * CONTROLS   Arrow keys or WASD, a flick, the arrows on the screen, or the stick (games/stick.js). The squirrel keeps running along the
 *            road. Along the street, left and right are the turn to take at the next junction that has one, and down turns it round; from
 *            above, each points the way as the screen shows it.
 *
 * The rules — the road graph, where the acorns go, moving along the graph, how each raccoon chooses its way, points — are
 * pure and tested (test/acorn.test.js). The rest needs the explorer. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneAcorn = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---- the maze: a graph of the roads */
  /**
   * The roads as a graph. roads: [{ line: [[x, z], …] }] in metres; opts: { width, depth (the square), step (m between
   * samples, 3), snap (m: points of two roads this close are one junction, 3.2), margin (share of the half-width kept, 0.94),
   * spur (m: dead ends shorter than this are dropped, 8) }. Returns { nodes: [{ id, x, z, edges: [edge id] }], edges:
   * [{ id, a, b, pts: [[x, z]…], cum: [m…], len }] } — the largest connected piece only, so every road can be reached.
   */
  function buildGraph(roads, opts) {
    const o = Object.assign({ width: 1000, depth: 1000, step: 3, snap: 3.2, margin: 0.94, spur: 8 }, opts || {});
    const hx = o.width / 2 * o.margin, hz = o.depth / 2 * o.margin, inside = (p) => Math.abs(p[0]) <= hx && Math.abs(p[1]) <= hz;
    // 1 · each line clipped to the square and sampled every `step` metres
    const runs = [];
    for (const r of roads || []) {
      const L = r && (r.line || r); if (!Array.isArray(L) || L.length < 2) continue; let cur = [];
      const push = () => { if (cur.length > 1) runs.push(cur); cur = []; };
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / o.step));
        for (let k = i === 0 ? 0 : 1; k <= n; k++) { const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (inside(p)) cur.push(p); else push(); }
      }
      push();
    }
    // 2 · points of DIFFERENT runs within `snap` are one place (union-find over a spatial hash)
    const P = [], runOf = [], prev = [];
    runs.forEach((run, ri) => run.forEach((p, k) => { P.push(p); runOf.push(ri); prev.push(k ? P.length - 2 : -1); }));
    const par = P.map((_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const cell = o.snap, hash = new Map(), key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
    P.forEach((p, i) => { const k = key(p[0], p[1]); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); });
    P.forEach((p, i) => {
      const cx = Math.floor(p[0] / cell), cz = Math.floor(p[1] / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of hash.get((cx + dx) + ',' + (cz + dz)) || []) {
        if (j <= i || runOf[j] === runOf[i]) continue; const q = P[j]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= o.snap) par[find(i)] = find(j);
      }
    });
    // 3 · the point graph: one vertex per place, joined along each run
    const vid = new Map(), V = [], adj = [];
    const vOf = (i) => { const r = find(i); if (!vid.has(r)) { vid.set(r, V.length); V.push({ sx: 0, sz: 0, n: 0 }); adj.push(new Set()); } const v = vid.get(r); return v; };
    P.forEach((p, i) => { const v = vOf(i); V[v].sx += p[0]; V[v].sz += p[1]; V[v].n++; });
    P.forEach((_, i) => { if (prev[i] < 0) return; const a = vOf(prev[i]), b = vOf(i); if (a !== b) { adj[a].add(b); adj[b].add(a); } });
    const pos = V.map((v) => [v.sx / v.n, v.sz / v.n]);
    // 4 · the largest connected piece
    const comp = new Array(V.length).fill(-1); let best = -1, bestN = 0;
    for (let s = 0; s < V.length; s++) { if (comp[s] >= 0 || !adj[s].size) continue; const st = [s]; comp[s] = s; let n = 0; while (st.length) { const v = st.pop(); n++; for (const w of adj[v]) if (comp[w] < 0) { comp[w] = s; st.push(w); } } if (n > bestN) { bestN = n; best = s; } }
    const keep = (v) => comp[v] === best;
    // 5 · chains between junctions and ends become edges
    const isNode = (v) => adj[v].size !== 2, nodeId = new Map(), nodes = [], edges = [], seen = new Set();
    const nodeFor = (v) => { if (!nodeId.has(v)) { nodeId.set(v, nodes.length); nodes.push({ id: nodes.length, x: pos[v][0], z: pos[v][1], edges: [] }); } return nodeId.get(v); };
    const walk = (start, next) => {
      const chain = [start, next]; let p = start, c = next; seen.add(start + '>' + next); seen.add(next + '>' + start);
      while (!isNode(c) && c !== start) { const n = [...adj[c]].find((w) => w !== p); seen.add(c + '>' + n); seen.add(n + '>' + c); chain.push(n); p = c; c = n; }
      return chain;
    };
    const addEdge = (chain) => { const pts = chain.map((v) => pos[v].slice()); addEdgePts(nodes, edges, nodeFor(chain[0]), nodeFor(chain[chain.length - 1]), pts); };
    for (let v = 0; v < V.length; v++) if (keep(v) && isNode(v)) for (const w of adj[v]) if (!seen.has(v + '>' + w)) addEdge(walk(v, w));
    // a ring with no junction on it: start it anywhere
    for (let v = 0; v < V.length; v++) if (keep(v) && !isNode(v)) for (const w of adj[v]) if (!seen.has(v + '>' + w)) addEdge(walk(v, w));
    return prune({ nodes, edges }, o.spur);
  }
  function addEdgePts(nodes, edges, a, b, pts) {
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const e = { id: edges.length, a, b, pts, cum, len: cum[cum.length - 1] }; if (e.len < 0.5) return null; edges.push(e); nodes[a].edges.push(e.id); if (b !== a) nodes[b].edges.push(e.id); return e;
  }
  /** Rebuilt without short dead-end spurs (bits a snap left behind), renumbered, nodes of degree 2 merged into one edge. */
  function prune(g, spur) {
    const deg = g.nodes.map((n) => n.edges.length), gone = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of g.edges) {
        if (gone.has(e.id) || e.len >= spur || e.a === e.b) continue;
        if ((deg[e.a] === 1 && deg[e.b] > 2) || (deg[e.b] === 1 && deg[e.a] > 2)) { gone.add(e.id); deg[e.a]--; deg[e.b]--; changed = true; }
      }
    }
    return rebuild(g, (e) => !gone.has(e.id));
  }
  /** The graph with only the edges `keep` accepts, renumbered, and chains through nodes of degree 2 joined back up. */
  function rebuild(g, keep) {
    const es = g.edges.filter(keep), deg = new Map(); for (const e of es) { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); }
    const at = new Map(); for (const e of es) for (const n of [e.a, e.b]) { if (!at.has(n)) at.set(n, []); at.get(n).push(e); }
    const nodes = [], edges = [], nid = new Map(), used = new Set();
    const nodeFor = (n) => { if (!nid.has(n)) { nid.set(n, nodes.length); nodes.push({ id: nodes.length, x: g.nodes[n].x, z: g.nodes[n].z, edges: [] }); } return nid.get(n); };
    const through = (n) => deg.get(n) === 2 && at.get(n)[0] !== at.get(n)[1];
    const oriented = (e, from) => (e.a === from ? e.pts.slice() : e.pts.slice().reverse()), other = (e, n) => (e.a === n ? e.b : e.a);
    const follow = (e, from) => {
      let pts = oriented(e, from), end = other(e, from); used.add(e);
      while (through(end) && end !== from) { const nx = at.get(end).find((f) => f !== e && !used.has(f)); if (!nx) break; pts = pts.concat(oriented(nx, end).slice(1)); used.add(nx); e = nx; end = other(nx, end); }
      return { from, end, pts };
    };
    for (const e of es) { if (used.has(e)) continue; let from = e.a; if (through(e.a) && !through(e.b)) from = e.b; if (through(from)) continue; const c = follow(e, from); addEdgePts(nodes, edges, nodeFor(c.from), nodeFor(c.end), c.pts); }
    for (const e of es) if (!used.has(e)) { const c = follow(e, e.a); addEdgePts(nodes, edges, nodeFor(c.from), nodeFor(c.end), c.pts); } // rings
    return { nodes, edges };
  }
  /** Path distances (m) from node `from` to every node (Dijkstra; Infinity where unreachable). */
  function distances(g, from) {
    const d = new Array(g.nodes.length).fill(Infinity), done = new Uint8Array(g.nodes.length); d[from] = 0;
    for (;;) {
      let u = -1, best = Infinity; for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < best) { best = d[i]; u = i; }
      if (u < 0) return d; done[u] = 1;
      for (const ei of g.nodes[u].edges) { const e = g.edges[ei], v = e.a === u ? e.b : e.a; if (d[u] + e.len < d[v]) d[v] = d[u] + e.len; }
    }
  }
  /** The node nearest a point (x, z). */
  function nearestNode(g, x, z) { let best = 0, bd = Infinity; g.nodes.forEach((n, i) => { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = i; } }); return best; }
  /**
   * The maze for one game: the roads nearest a centre by path distance, whole edges, until `length` metres are in (a 1 km
   * square of roads can hold ten kilometres of them — far too long a round). The centre is the junction of most roads
   * near the middle of the square.
   */
  function trimMaze(g, length) {
    if (!g.edges.length) return g;
    let total = 0; for (const e of g.edges) total += e.len; if (total <= length) return g;
    let centre = 0, score = -Infinity; g.nodes.forEach((n, i) => { const s = n.edges.length * 60 - Math.hypot(n.x, n.z); if (s > score) { score = s; centre = i; } });
    const d = distances(g, centre), order = g.edges.slice().sort((p, q) => Math.min(d[p.a], d[p.b]) - Math.min(d[q.a], d[q.b])), keep = new Set(); let sum = 0;
    for (const e of order) { if (sum >= length || !isFinite(Math.min(d[e.a], d[e.b]))) break; keep.add(e.id); sum += e.len; }
    return prune(rebuild(g, (e) => keep.has(e.id)), 8);
  }

  /* ---- positions on the graph */
  /** The point `s` metres along edge e from its a end. */
  function pointOn(e, s) {
    s = clamp(s, 0, e.len); let i = 1; while (i < e.cum.length - 1 && e.cum[i] < s) i++;
    const t = (s - e.cum[i - 1]) / ((e.cum[i] - e.cum[i - 1]) || 1), a = e.pts[i - 1], b = e.pts[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  /** The unit heading at `s` metres along e, travelling dir (+1 toward b, −1 toward a). */
  function headingOn(e, s, dir) { const p = pointOn(e, s - 1.5), q = pointOn(e, s + 1.5), dx = (q[0] - p[0]) * dir, dz = (q[1] - p[1]) * dir, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  /** The heading of edge e leaving node n (looking a few metres along it). */
  function leaving(e, n) { return e.a === n ? headingOn(e, Math.min(4, e.len / 2), 1) : headingOn(e, Math.max(e.len - 4, e.len / 2), -1); }
  const endOf = (e, dir) => (dir > 0 ? e.b : e.a);

  /**
   * An actor (the squirrel or a raccoon) moved `dist` metres along the graph. m: { edge, s, dir }. At each node `choose(node,
   * incoming edge id, heading arriving)` returns the edge to take (an edge id) or null to stop there. Returns the nodes
   * passed (for the caller: a raccoon re-chooses at each). Mutates m.
   */
  function advance(g, m, dist, choose) {
    const passed = []; let left = dist, guard = 0;
    while (left > 1e-6 && guard++ < 64) {
      const e = g.edges[m.edge], toEnd = m.dir > 0 ? e.len - m.s : m.s;
      if (left < toEnd) { m.s += left * m.dir; return passed; }
      left -= toEnd; const n = endOf(e, m.dir), head = headingOn(e, m.dir > 0 ? e.len : 0, m.dir); passed.push(n);
      const next = choose(n, m.edge, head);
      if (next == null) { m.s = m.dir > 0 ? e.len : 0; m.stopped = true; return passed; }
      const ne = g.edges[next]; m.edge = next; if (ne.a === n && !(ne.b === n && next === e.id && m.dir < 0)) { m.dir = 1; m.s = 0; } else { m.dir = -1; m.s = ne.len; }
    }
    return passed;
  }
  /**
   * The squirrel's choice at a node: the road nearest the wanted direction (a unit [x, z], or null) if one lies within ~70° of
   * it; else straight on if a road continues within ~50°; else stop. Never back the way it came unless asked.
   */
  function playerChoice(g, n, inEdge, head, want) {
    const node = g.nodes[n]; let best = null, bd = -2;
    if (want) for (const ei of node.edges) { const h = leaving(g.edges[ei], n), d = h[0] * want[0] + h[1] * want[1]; if (ei === inEdge && g.edges[ei].a !== g.edges[ei].b && node.edges.length > 1 && d < 0.9) continue; if (d > bd) { bd = d; best = ei; } }
    if (best != null && bd > 0.34) return best;
    best = null; bd = -2;
    for (const ei of node.edges) { if (ei === inEdge && node.edges.length > 1) continue; const h = leaving(g.edges[ei], n), d = h[0] * head[0] + h[1] * head[1]; if (d > bd) { bd = d; best = ei; } }
    return bd > 0.64 ? best : null;
  }
  /**
   * The ways out of node n for one who comes along inEdge (−1: has stopped there) heading `head`: { left, ahead, right }, each an edge id
   * or null. Ahead is what goes on within 60°, the straightest; left and right are what turns off by 20° or more, the squarest of each side.
   */
  function waysAt(g, n, inEdge, head) {
    const out = { left: null, ahead: null, right: null }, best = { left: 9, ahead: 1.05, right: 9 }, node = g.nodes[n], all = [];
    for (const ei of new Set(node.edges)) { const e = g.edges[ei]; if (ei === inEdge && e.a !== e.b) continue; const h = leaving(e, n); all.push([ei, Math.atan2(head[0] * h[1] - head[1] * h[0], head[0] * h[0] + head[1] * h[1])]); }
    const take = (k, ei, d) => { if (d < best[k]) { best[k] = d; out[k] = ei; } };
    for (const [ei, a] of all) take('ahead', ei, Math.abs(a));
    for (const [ei, a] of all) if (ei !== out.ahead && Math.abs(a) > 0.35 && Math.abs(a) < 2.8) take(a < 0 ? 'left' : 'right', ei, Math.abs(Math.abs(a) - Math.PI / 2));
    return out;
  }
  /**
   * The squirrel's choice along the street: the turn asked for (−1 left, 1 right, 0 none) if there is one, else straight on, else the
   * only way there is, else it stops and waits to be told. → { edge, took }; took: the turn has been made, and is not asked for any more.
   */
  function streetChoice(g, n, inEdge, head, turn) {
    const w = waysAt(g, n, inEdge, head), side = turn < 0 ? w.left : turn > 0 ? w.right : null; if (side != null) return { edge: side, took: true };
    if (w.ahead != null) return { edge: w.ahead, took: false }; const rest = [w.left, w.right].filter((e) => e != null); return { edge: rest.length === 1 && g.nodes[n].edges.length === 2 ? rest[0] : null, took: false };
  }
  /** The hour at which a round is played: the level's own first, then on through dusk and night to morning. */
  function hourOf(round, first) { return round <= 1 ? first : [17.5, 19.5, 21.5, 6.5, 9][(round - 2) % 5]; }
  /**
   * A raccoon's choice at a node, as in the classic chase: never straight back (unless the road ends), and of the rest the
   * one whose far end is nearest the target; `rand` (0..1) instead picks at random (a frightened raccoon).
   */
  function chaseChoice(g, n, inEdge, target, rand) {
    const node = g.nodes[n], opts = node.edges.filter((ei) => ei !== inEdge || g.edges[ei].a === g.edges[ei].b); const list = opts.length ? opts : node.edges;
    if (rand != null) return list[Math.min(list.length - 1, Math.floor(rand * list.length))];
    let best = list[0], bd = Infinity;
    for (const ei of list) { const e = g.edges[ei], far = e.a === n ? e.b : e.a, fn = g.nodes[far], h = leaving(e, n), look = [node.x + h[0] * 6, node.z + h[1] * 6];
      // the far junction, and a look a few metres down the road (so two roads to one junction still differ)
      const d = Math.hypot(fn.x - target[0], fn.z - target[1]) + 0.25 * Math.hypot(look[0] - target[0], look[1] - target[1]); if (d < bd) { bd = d; best = ei; } }
    return best;
  }
  /** The first edge of a shortest path from node `from` to node `to` (null if there). */
  function towards(g, from, to) {
    if (from === to) return null; const d = distances(g, to); let best = null, bd = Infinity;
    for (const ei of g.nodes[from].edges) { const e = g.edges[ei], v = e.a === from ? e.b : e.a; if (e.len + d[v] < bd) { bd = e.len + d[v]; best = ei; } } return best;
  }

  /* ---- the acorns */
  /**
   * Acorns along every edge, about `spacing` metres apart, none closer than spacing × 0.6 to another (so a junction holds
   * one, not one per road). Then `golden` of them — those nearest the corners of the maze — become golden acorns.
   * Returns [{ id, x, z, gold }].
   */
  function placeAcorns(g, spacing, golden) {
    spacing = spacing || 9; const out = [], min = spacing * 0.6, cell = min, hash = new Map(), key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
    const free = (x, z) => { const cx = Math.floor(x / cell), cz = Math.floor(z / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of hash.get((cx + a) + ',' + (cz + b)) || []) if (Math.hypot(p.x - x, p.z - z) < min) return false; return true; };
    const put = (x, z) => { if (!free(x, z)) return; const p = { id: out.length, x, z, gold: false }; out.push(p); const k = key(x, z); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(p); };
    for (const n of g.nodes) put(n.x, n.z);
    for (const e of g.edges) { const n = Math.max(1, Math.round(e.len / spacing)); for (let k = 1; k < n; k++) { const p = pointOn(e, e.len * k / n); put(p[0], p[1]); } }
    if (golden && out.length > golden * 4) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of out) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [(x0 + x1) / 2, z0], [(x0 + x1) / 2, z1], [x0, (z0 + z1) / 2], [x1, (z0 + z1) / 2]];
      for (let i = 0; i < golden; i++) { const c = corners[i % corners.length]; let best = null, bd = Infinity; for (const p of out) { if (p.gold) continue; const d = Math.hypot(p.x - c[0], p.z - c[1]); if (d < bd) { bd = d; best = p; } } if (best) best.gold = true; }
    }
    return out;
  }

  /* ---- the raccoons */
  const RACCOONS = [
    { id: 'bandit', name: 'Bandit', color: [0.86, 0.30, 0.26], release: 0, how: 'goes straight for you' },
    { id: 'sly', name: 'Sly', color: [0.95, 0.55, 0.78], release: 3, how: 'heads for where you are going' },
    { id: 'patch', name: 'Patch', color: [0.32, 0.78, 0.86], release: 8, how: 'works with Bandit to cut you off' },
    { id: 'dozy', name: 'Dozy', color: [0.96, 0.66, 0.24], release: 14, how: 'chases when far, wanders off when close' },
  ];
  /**
   * Where raccoon `i` is heading, as in the classic chase. me: the squirrel { x, z, head: [x, z] }; lead: Bandit { x, z };
   * home: this raccoon's corner [x, z]; self: { x, z }; scatter: true in a scatter spell (each goes to its corner).
   */
  function target(i, me, lead, home, self, scatter) {
    if (scatter) return home;
    if (i === 0) return [me.x, me.z];
    if (i === 1) return [me.x + me.head[0] * 40, me.z + me.head[1] * 40];
    if (i === 2) { const p = [me.x + me.head[0] * 20, me.z + me.head[1] * 20]; return [p[0] * 2 - lead.x, p[1] * 2 - lead.z]; }
    return Math.hypot(self.x - me.x, self.z - me.z) > 70 ? [me.x, me.z] : home;
  }
  /** Scatter (true) or chase at `t` seconds into a round: short scatter spells between longer chases, then chase for good. */
  function scatterAt(t) { const plan = [7, 20, 7, 20, 5, 20, 5]; let at = 0; for (let k = 0; k < plan.length; k++) { at += plan[k]; if (t < at) return k % 2 === 0; } return false; }

  /* ---- points */
  const POINTS = { acorn: 10, golden: 50, raccoon: [200, 400, 800, 1600], clear: 1000 };
  /** Speeds (m/s) in round `round` (1, 2, …): the squirrel, a hunting raccoon, a frightened one, one going home. */
  function speeds(round) { const k = 1 + Math.min(round - 1, 6) * 0.06; return { me: 13 * Math.min(k, 1.2), chase: 12 * k, scared: 7, home: 30 }; }
  /** How long a golden acorn frightens them (s), shorter each round. */
  const frightFor = (round) => Math.max(3, 9 - (round - 1) * 1.2);
  function newGame() { return { score: 0, lives: 3, round: 1, eatenChain: 0, acorns: 0, raccoons: 0, best: 0 }; }
  /** Points for eating an acorn (gold or not); a golden one also starts a fright (the caller does that). */
  function eat(game, acorn) { const p = acorn.gold ? POINTS.golden : POINTS.acorn; game.score += p; game.acorns++; if (acorn.gold) game.eatenChain = 0; return p; }
  /** Points for catching a frightened raccoon: 200, 400, 800, 1600 within one fright. */
  function catchRaccoon(game) { const p = POINTS.raccoon[Math.min(game.eatenChain, 3)]; game.eatenChain++; game.score += p; game.raccoons++; return p; }
  /** A life lost; true when that was the last. */
  function loseLife(game) { game.lives--; return game.lives <= 0; }
  /** A round cleared: the bonus, a life back every other round (to five), the next round. */
  function clearRound(game) { game.score += POINTS.clear * game.round; if (game.round % 2 === 0 && game.lives < 5) game.lives++; game.round++; }

  return { buildGraph, rebuild, prune, trimMaze, distances, nearestNode, pointOn, headingOn, leaving, advance, playerChoice, waysAt, streetChoice, hourOf, chaseChoice, towards, placeAcorns, RACCOONS, target, scatterAt, POINTS, speeds, frightFor, newGame, eat, catchRaccoon, loseLife, clearRound };
});

/* ===================================================================== the game in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneAcorn && window.OzoneAcornStage && typeof S !== 'undefined' && typeof gl !== 'undefined') (function () {
  'use strict';
  const A = window.OzoneAcorn, St = window.OzoneAcornStage, $a = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAZE_M = 3600, SPACING = 9, GOLDEN = 4, CATCH_M = 3.2, EAT_M = 2.6, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const G = { on: false, over: false, level: null, best: 0, view: 'street', near: 0 };
  try { G.best = +localStorage.getItem('ozone.acorn.best') || 0; if (localStorage.getItem('ozone.acorn.view') === 'above') G.view = 'above'; } catch (e) { /* not kept */ }
  const now = () => performance.now() / 1000, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, sound = (name, q) => { if (window.OzoneAudio && OzoneAudio.effect) OzoneAudio.effect(name, q); };

  /* ---- the game */
  /** The roads the level carries (lines in metres), or none. */
  const mappedRoads = () => (typeof LAYERS !== 'undefined' && LAYERS.land && Array.isArray(LAYERS.land.roads) ? LAYERS.land.roads : []);
  function setUp() {
    const g0 = A.buildGraph(mappedRoads(), { width: S.width, depth: S.depth }); if (g0.edges.length < 4) return false;
    const g = A.trimMaze(g0, MAZE_M); G.g = g; G.len = g.edges.reduce((s, e) => s + e.len, 0);
    // the den: the busiest junction near the middle of the maze; the squirrel starts a good way from it
    let cx = 0, cz = 0; for (const n of g.nodes) { cx += n.x; cz += n.z; } cx /= g.nodes.length; cz /= g.nodes.length;
    let den = 0, sc = -Infinity; g.nodes.forEach((n, i) => { const s = n.edges.length * 40 - Math.hypot(n.x - cx, n.z - cz); if (s > sc) { sc = s; den = i; } }); G.den = den; G.dDen = A.distances(g, den);
    let start = den, best = Infinity; g.nodes.forEach((n, i) => { const d = Math.abs(G.dDen[i] - 70) - n.edges.length * 4; if (isFinite(G.dDen[i]) && i !== den && d < best) { best = d; start = i; } }); G.start = start;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const n of g.nodes) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); z0 = Math.min(z0, n.z); z1 = Math.max(z1, n.z); }
    G.corners = [[x1, z0], [x0, z0], [x1, z1], [x0, z1]];
    St.open({ g0, g, den });
    G.acorns = A.placeAcorns(g, SPACING, GOLDEN); for (const p of G.acorns) p.y = St.foot(p.x, p.z) + 0.85;
    G.cell = new Map(); for (const p of G.acorns) { const k = Math.floor(p.x / 10) + ',' + Math.floor(p.z / 10); if (!G.cell.has(k)) G.cell.set(k, []); G.cell.get(k).push(p); }
    return true;
  }
  const atNode = (n) => { const e = G.g.nodes[n].edges[0], ed = G.g.edges[e]; return { edge: e, s: ed.a === n ? 0 : ed.len, dir: ed.a === n ? 1 : -1, stopped: true, at: n }; };
  function place() { // the squirrel at its start, the raccoons in the den
    G.me = Object.assign(atNode(G.start), { want: null, turn: 0, phase: null }); const p = G.g.nodes[G.start], e = G.g.edges[G.me.edge]; G.me.x = p.x; G.me.z = p.z; G.me.head = A.leaving(e, G.start); G.me.face = G.me.head.slice();
    const d = G.g.nodes[G.den], t = now(); G.coons = A.RACCOONS.map((def, i) => ({ def, i, m: atNode(G.den), mode: 'den', scared: false, releaseAt: t + def.release * (G.game.round > 2 ? 0.5 : 1), x: d.x + (i - 1.5) * 3, z: d.z, home: G.corners[i], face: [0, 1], phase: null }));
    G.roundT0 = t; G.frightTo = 0; G.dying = null; G.look = { yaw: 0, pitch: 0, t: 0 }; G.yaw = yawOf(G.me.head);
  }
  function start() {
    if (!G.g && !setUp()) { showToast('Acorn Alley needs roads: this level has none mapped on it'); return false; }
    G.game = A.newGame(); G.eaten = new Uint8Array(G.acorns.length); G.left = G.acorns.length; G.on = true; G.over = false; G.hold = now() + 2.6; G.afterHold = null; G.shake = 0; St.acorns(G.acorns, G.eaten); G.near = calm() && G.view === 'street' ? 1 : 0;
    if (G.hour == null) G.hour = S.hour; setHour(A.hourOf(1, G.hour)); document.body.classList.add('aa-on');
    place(); buildUI(); $a('aaStart').hidden = true; $a('aaEnd').hidden = true; for (const id of ['aaHud', 'aaMap', 'aaTurns']) $a(id).hidden = false; showView(); stick();
    G.paused = false; if (window.OzonePause) OzonePause.attach({ pause: () => { G.paused = true; }, resume: (d) => { G.paused = false; lastT = 0; if (G.hold) G.hold += d; G.frightTo += d; G.roundT0 += d; if (G.dying) G.dying.at += d; for (const c of G.coons) c.releaseAt += d; }, restart: () => start() });
    if (typeof setMode === 'function') setMode('orbit'); G.dist = 95; follow(0.016); syncHud(); banner('Ready!');
    return true;
  }
  function finish() {
    if (!G.on || G.over) return; if (window.OzonePause) OzonePause.detach(); G.over = true; const s = G.game.score, record = s > G.best; if (record) { G.best = s; try { localStorage.setItem('ozone.acorn.best', String(s)); } catch (e) { /* not kept */ } }
    $a('aaEndBody').innerHTML = `<div class="aa-title">${G.game.lives > 0 ? 'Well gathered' : 'Caught!'}</div><div class="aa-big">${s.toLocaleString()}</div><div class="aa-sub">${record ? 'A new best on this device' : 'Best on this device: ' + G.best.toLocaleString()}</div>` +
      `<div class="aa-stats"><span><b>${G.game.acorns}</b> acorns</span><span><b>${G.game.raccoons}</b> raccoons sent home</span><span>round <b>${G.game.round}</b></span></div>`;
    $a('aaEnd').hidden = false; for (const id of ['aaMap', 'aaTurns', 'aaDanger', 'aaFright']) $a(id).hidden = true; banner('');
  }
  function quit() {
    if (G.on && window.OzonePause) OzonePause.detach(); if (G.on && window.OzoneStick) OzoneStick.show(false); G.on = false; G.over = false; document.body.classList.remove('aa-on');
    for (const id of ['aaHud', 'aaStart', 'aaEnd', 'aaBanner', 'aaMap', 'aaTurns', 'aaDanger', 'aaFright', 'aaPop']) if ($a(id)) $a(id).hidden = true;
    if (G.g) { St.close(); G.g = null; } if (G.hour != null) { setHour(G.hour); G.hour = null; }
  }
  /** The hour of the day: each round is later than the last, so the lamps come on in the third. */
  function setHour(h) { const s = $a('sunSlider'); if (!s || Math.abs(S.hour - h) < 0.01) return; s.value = String(h); s.dispatchEvent(new Event('input', { bubbles: true })); }
  function banner(text) { const b = $a('aaBanner'); if (!b) return; b.textContent = text; b.hidden = !text; }

  const speedsNow = () => A.speeds(G.game.round), street = () => G.view === 'street';
  /** The way it goes at a junction: along the street, by the turn asked for; from above, by the direction asked for. */
  function choose(n, inE, head) {
    const me = G.me; if (!street()) return A.playerChoice(G.g, n, inE, head, me.want);
    const r = A.streetChoice(G.g, n, inE, head, me.turn); if (r.took) me.turn = 0; return r.edge;
  }
  function take(m, pick, n) { const e = G.g.edges[pick]; m.edge = pick; if (e.a === n) { m.dir = 1; m.s = 0; } else { m.dir = -1; m.s = e.len; } m.stopped = false; m.at = null; }
  function stepMe(dt, t) {
    const me = G.me, sp = speedsNow().me, g = G.g;
    if (me.stopped) {
      const n = me.at != null ? me.at : (me.dir > 0 ? g.edges[me.edge].b : g.edges[me.edge].a); let pick = null;
      if (street()) { if (me.back) pick = A.streetChoice(g, n, -1, [-me.head[0], -me.head[1]], 0).edge; else if (me.turn || me.go) { const r = A.streetChoice(g, n, -1, me.head, me.turn); pick = r.edge; } if (pick != null) me.turn = 0; me.back = me.go = false; }
      else if (me.want) pick = A.playerChoice(g, n, -1, me.want, me.want);
      if (pick == null) { me.phase = null; return; } take(me, pick, n);
    } else if (street()) { if (me.back) me.dir = -me.dir; me.back = me.go = false; }
    else if (me.want && me.fresh) { const h = A.headingOn(g.edges[me.edge], me.s, me.dir); if (h[0] * me.want[0] + h[1] * me.want[1] < -0.5) me.dir = -me.dir; }
    me.fresh = false;
    const passed = A.advance(g, me, sp * dt, choose);
    if (me.stopped) me.at = passed[passed.length - 1];
    const e = g.edges[me.edge], p = A.pointOn(e, me.s), was = me.head; me.x = p[0]; me.z = p[1]; me.head = A.headingOn(e, me.s, me.dir); me.phase = me.stopped ? null : (me.phase || 0) + sp * dt / 6.2; me.lean = clamp(((was[0] * me.head[1] - was[1] * me.head[0]) / Math.max(dt, 0.004)) * 0.1, -0.3, 0.3);
    if (!me.stopped && t > (me.dust || 0)) { me.dust = t + 0.11; St.burst('puff', me.x - me.head[0], St.foot(me.x, me.z) + 0.15, me.z - me.head[1]); }
    // acorns within reach
    const cx = Math.floor(me.x / 10), cz = Math.floor(me.z / 10); let ate = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const ac of G.cell.get((cx + a) + ',' + (cz + b)) || []) {
      if (G.eaten[ac.id] || Math.hypot(ac.x - me.x, ac.z - me.z) > EAT_M) continue; G.eaten[ac.id] = 1; G.left--; A.eat(G.game, ac); ate = true; St.burst(ac.gold ? 'gold' : 'nut', ac.x, ac.y, ac.z);
      if (ac.gold) { G.frightTo = t + A.frightFor(G.game.round); G.frightFor = A.frightFor(G.game.round); for (const c of G.coons) if (c.mode === 'out') { c.scared = true; c.m.dir = -c.m.dir; c.m.stopped = false; } pop('+' + A.POINTS.golden + ' Golden acorn!', 'gold'); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(1); }
      else sound('nut', (G.run = t - (G.ateAt || 0) < 1.1 ? (G.run || 0) + 1 : 0)); G.ateAt = t;
    }
    if (ate) St.acorns(G.acorns, G.eaten);
    if (G.left <= 0) { A.clearRound(G.game); G.eaten.fill(0); G.left = G.acorns.length; St.acorns(G.acorns, G.eaten); G.hold = t + 3; banner('Round ' + G.game.round + '!'); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(2); place(); G.near = calm() ? G.near : 0; setHour(A.hourOf(G.game.round, G.hour)); }
  }
  function stepCoon(c, dt, t) {
    const g = G.g, sp = speedsNow(), scatter = A.scatterAt(t - G.roundT0);
    if (c.mode === 'den') { const d = g.nodes[G.den]; c.x = d.x + (c.i - 1.5) * 3 + Math.sin(t * 3 + c.i) * 0.8; c.z = d.z; c.phase = null; const l = Math.hypot(G.me.x - c.x, G.me.z - c.z) || 1; c.face = [(G.me.x - c.x) / l, (G.me.z - c.z) / l]; if (t >= c.releaseAt) { c.mode = 'out'; c.m = atNode(G.den); c.m.stopped = false; c.scared = t < G.frightTo; } else return; }
    if (c.scared && t >= G.frightTo) c.scared = false;
    const lead = G.coons[0], pickAt = (n, inE) => {
      if (c.mode === 'home') { if (n === G.den) return null; let best = null, bd = Infinity; for (const ei of g.nodes[n].edges) { const e = g.edges[ei], v = e.a === n ? e.b : e.a; if (e.len + G.dDen[v] < bd) { bd = e.len + G.dDen[v]; best = ei; } } return best; }
      if (c.scared) return A.chaseChoice(g, n, inE, null, Math.random());
      return A.chaseChoice(g, n, inE, A.target(c.i, G.me, lead, c.home, c, scatter));
    };
    if (c.m.stopped) { const n = c.m.dir > 0 ? g.edges[c.m.edge].b : g.edges[c.m.edge].a, at = c.m.at != null ? c.m.at : n;
      if (c.mode === 'home' && at === G.den) { c.mode = 'out'; c.scared = false; }
      const pick = pickAt(at, -1); if (pick == null) return; take(c.m, pick, at); }
    const v = c.mode === 'home' ? sp.home : c.scared ? sp.scared : sp.chase, passed = A.advance(g, c.m, v * dt, pickAt);
    if (c.m.stopped) c.m.at = passed[passed.length - 1];
    const e = g.edges[c.m.edge], p = A.pointOn(e, c.m.s); c.x = p[0]; c.z = p[1]; c.head = A.headingOn(e, c.m.s, c.m.dir); c.phase = (c.phase || 0) + v * dt / 5.6;
  }
  function collide(t) {
    for (const c of G.coons) {
      if (c.mode !== 'out' || Math.hypot(c.x - G.me.x, c.z - G.me.z) > CATCH_M) continue;
      if (c.scared) { const p = A.catchRaccoon(G.game); c.scared = false; c.mode = 'home'; pop('+' + p + ' ' + c.def.name + ' sent home', 'coon'); St.burst('catch', c.x, St.foot(c.x, c.z) + 1, c.z, [0.55, 0.7, 1]); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(2); continue; }
      G.dying = { coon: c, at: t }; G.hold = t + 1.9; G.shake = calm() ? 0 : 1; St.burst('catch', G.me.x, St.foot(G.me.x, G.me.z) + 1, G.me.z, c.def.color); sound('caught'); const last = A.loseLife(G.game); banner(last ? 'Caught!' : c.def.name + ' got you! ' + G.game.lives + (G.game.lives === 1 ? ' life' : ' lives') + ' left');
      G.afterHold = last ? finish : () => { place(); banner('Ready!'); G.hold = now() + 1.2; }; return;
    }
  }
  function pop(text, kind) { const b = $a('aaPop'); if (!b) return; b.textContent = text; b.dataset.kind = kind || ''; b.hidden = false; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 1100); }

  /* ---- the view: behind the squirrel along the street, or from above (C); it swings from one to the other */
  const yawOf = (h) => Math.atan2(-h[0], -h[1]);
  /** Turns each body toward the way it goes, and lays it along the slope. */
  function settle(o, dt) { const h = o.head || o.face, a = Math.atan2(o.face[0], o.face[1]), b = Math.atan2(h[0], h[1]), q = o.phase == null && o.mode === 'den' ? b : a + wrap(b - a) * (1 - Math.exp(-dt * 12)); o.face = [Math.sin(q), Math.cos(q)]; o.y = St.foot(o.x, o.z); o.rise = (St.foot(o.x + o.face[0], o.z + o.face[1]) - St.foot(o.x - o.face[0], o.z - o.face[1])) / 2; }
  function follow(dt) {
    const me = G.me, c = S.camera, t = now(), L = G.look, to = street() ? 1 : 0; G.near += (to - G.near) * (calm() ? 1 : 1 - Math.exp(-dt * (G.hold ? 1.7 : 3.4))); if (Math.abs(to - G.near) < 0.002) G.near = to;
    // what the keys and the wheel did to the view since the last frame is the player's own look round
    if (G.set) { const dy = wrap(c.yaw - G.set.yaw); if (Math.abs(dy) > 1e-4) { if (street()) { L.yaw += dy; L.t = t; } else G.yaw += dy; } const z = S.orbit.dist / G.set.dist; if (Math.abs(z - 1) > 1e-3) { if (street()) G.close = clamp((G.close || 1) * z, 0.7, 2.2); else G.dist = clamp(G.dist * z, 45, 190); } }
    if (t - L.t > 0.9 && !L.held) { const k = Math.exp(-dt * 3.5); L.yaw *= k; L.pitch *= k; }
    if (street()) { // the way a few metres on, so the view leads into a bend
      const e = G.g.edges[me.edge], s1 = clamp(me.s + me.dir * 8, 0, e.len), p = A.pointOn(e, s1), d = [p[0] - me.x, p[1] - me.z], l = Math.hypot(...d), h = l > 2 && !me.stopped ? [d[0] / l, d[1] / l] : me.head; G.yaw = wrap(G.yaw + wrap(yawOf(h) - G.yaw) * (1 - Math.exp(-dt * 5)));
    }
    const k = G.near * G.near * (3 - 2 * G.near), yaw = G.yaw + L.yaw * k, pitch = -1.12 + (0.86 + clamp(L.pitch, -0.7, 0.12)) * k, y = St.ground(me.x, me.z); let far = Math.exp(Math.log(G.dist) * (1 - k) + Math.log(8.6 * (G.close || 1)) * k);
    if (k > 0.6) { const dx = Math.sin(yaw) * Math.cos(pitch), dz = Math.cos(yaw) * Math.cos(pitch); for (let q = 3; q <= far; q += 0.7) if (St.inside(me.x + dx * (q + 0.5), me.z + dz * (q + 0.5))) { far = Math.max(3.2, q - 0.6); break; } G.far = G.far == null || far < G.far ? far : G.far + (far - G.far) * (1 - Math.exp(-dt * 3)); far = Math.min(far, G.far); } else G.far = null; // no wall between the eye and the squirrel
    G.shake = Math.max(0, (G.shake || 0) - dt * 1.6); const j = G.shake * G.shake * 0.5;
    c.yaw = yaw; c.pitch = pitch; S.orbit.dist = far; S.orbit.x = me.x + (j ? Math.sin(t * 61) * j : 0); S.orbit.z = me.z + (j ? Math.cos(t * 53) * j : 0); S.orbit.y = y + 2 - 0.1 * k + (j ? Math.sin(t * 71) * j : 0); G.set = { yaw: c.yaw, dist: far };
  }
  function showView() { const b = $a('aaView'); if (b) { b.textContent = street() ? 'From above' : 'Street view'; b.setAttribute('aria-label', street() ? 'See the maze from above (C)' : 'See it from the street (C)'); } }
  function setView(v) { G.view = v || (street() ? 'above' : 'street'); G.me.want = null; G.me.turn = 0; if (G.look) G.look.yaw = G.look.pitch = 0; try { localStorage.setItem('ozone.acorn.view', G.view); } catch (e) { /* not kept */ } showView(); }

  /* ---- a frame. The view is set before it is drawn (stepAcorn), the rest with it */
  let lastT = 0, hudT = 0, mapT = 0, acc = 0.016;
  function step() {
    const t = now(), dt = Math.min(0.06, lastT ? t - lastT : 0.016); lastT = t; acc = G.paused ? 0 : dt; if (G.paused) return;
    if (!G.over) {
      if (G.hold && t < G.hold) { /* a pause: getting ready, caught, or a round cleared */ }
      else { if (G.hold) { G.hold = 0; banner(''); const f = G.afterHold; G.afterHold = null; if (f) { f(); } } if (!G.over && !G.hold) { stepMe(dt, t); for (const c of G.coons) stepCoon(c, dt, t); collide(t); } }
      if (S.mode !== 'orbit' && typeof setMode === 'function') setMode('orbit');
    }
    for (const o of [G.me, ...G.coons]) settle(o, dt); if (G.dying) { const q = clamp((t - G.dying.at) / 0.9, 0, 1); G.me.lift = Math.sin(q * Math.PI) * 2.4; const a = q * 14; G.me.face = [Math.sin(a), Math.cos(a)]; for (const c of G.coons) c.hidden = c !== G.dying.coon; } else { G.me.lift = 0; for (const c of G.coons) c.hidden = false; }
    if (!G.over) follow(dt);
  }
  window.stepAcorn = function () { if (G.on && G.g && G.me) step(); };
  window.drawAcorn = function (proj, view, time) {
    if (!G.on || !G.g || (typeof SHADOW !== 'undefined' && SHADOW.pass)) return; const t = now();
    St.draw(proj, view, time, { me: G.me, coons: G.coons, dt: acc, near: G.near, ending: G.frightTo - t < 2, den: G.g.nodes[G.den] });
    if (G.over) return; if (t - mapT > 0.05) { mapT = t; St.map($a('aaMapC'), { me: G.me, coons: G.coons, acorns: G.acorns, eaten: G.eaten, g: G.g, den: G.g.nodes[G.den], yaw: S.camera.yaw, reach: street() ? 125 : 210, fright: G.frightTo > t }); }
    if (t - hudT > 0.1) { hudT = t; syncHud(); }
  };

  /* ---- controls. Along the street: left and right are turns at the next junction, down turns round. From above: as the screen shows it */
  /** The road-plane direction of a screen direction ('up', 'down', 'left', 'right') for the camera as it now looks. */
  function screenDir(d) { const y = S.camera.yaw, up = [-Math.sin(y), -Math.cos(y)], right = [Math.cos(y), -Math.sin(y)]; return d === 'up' ? up : d === 'down' ? [-up[0], -up[1]] : d === 'right' ? right : [-right[0], -right[1]]; }
  function ask(d) { const me = G.me; if (street()) { if (d === 'left' || d === 'right') me.turn = d === 'left' ? -1 : 1; else { me.turn = 0; if (d === 'down') me.back = true; else me.go = true; } } else { me.want = screenDir(d); me.fresh = true; } }
  function stick() {
    if (!window.OzoneStick) return; let was = ''; OzoneStick.show(true, { run: false, onMove: (x, y, mag) => { if (!G.on || G.over) return; if (mag < 0.35) { was = ''; return; }
      if (street()) { const d = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'; if (d !== was) ask(d); was = d; return; } // once a push, so holding it down does not turn it round and round
      const up = screenDir('up'), rt = screenDir('right'), l = Math.hypot(x, y) || 1; G.me.want = [(rt[0] * x - up[0] * y) / l, (rt[1] * x - up[1] * y) / l]; G.me.fresh = true; } });
  }
  const KEYS = { arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
  window.addEventListener('keydown', (e) => {
    if (!G.on || G.over || G.paused || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase(), d = KEYS[k]; if (!d && k !== 'c') return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (k === 'c') setView(); else ask(d);
  }, true);
  window.addEventListener('keyup', (e) => { if (G.on && (KEYS[e.key.toLowerCase()] || e.key.toLowerCase() === 'c')) e.stopImmediatePropagation(); }, true);
  // On the view itself: a drag looks round, a flick turns. The explorer's own dragging is kept out while the game is on.
  { let drag = null; const cv = typeof canvas !== 'undefined' ? canvas : null, mine = (e) => G.on && !G.over && e.target === cv, stop = (e) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
    window.addEventListener('pointerdown', (e) => { if (!mine(e)) return; stop(e); if (!drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now() }; }, true);
    window.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; stop(e); const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (e.pointerType === 'touch' && now() - drag.t < 0.18) return; if (street()) { G.look.held = true; G.look.t = now(); G.look.yaw -= dx * 0.006; G.look.pitch = clamp(G.look.pitch - dy * 0.004, -0.7, 0.12); } else G.yaw -= dx * 0.005; }, true);
    const up = (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = drag.x - drag.x0, dy = drag.y - drag.y0, quick = now() - drag.t < 0.32; drag = null; if (G.look) G.look.held = false; if (e.type === 'pointerup' && G.on && !G.over && e.pointerType === 'touch' && quick && Math.hypot(dx, dy) > 26) { ask(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'); if (G.look) G.look.yaw = G.look.pitch = 0; } };
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
    if (cv) for (const ev of ['touchstart', 'touchmove', 'mousedown', 'dblclick', 'click']) window.addEventListener(ev, (e) => { if (mine(e)) stop(e); }, { capture: true, passive: false }); }

  /* ---- the read-out, the cards */
  function buildUI() {
    if ($a('aaHud')) return; const host = ($a('driveHud') && $a('driveHud').parentElement) || $a('app');
    const mk = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls; d.hidden = true; d.innerHTML = html; host.append(d); return d; };
    mk('aaDanger', 'aa-danger', '');
    mk('aaHud', 'aa-hud panel', '<span class="aa-score" id="aaScore">0</span><span class="aa-lives" id="aaLives"></span><span class="aa-mid"><span id="aaLeft"></span><i class="aa-bar"><b id="aaBar"></b></i></span><button type="button" id="aaView" title="Street view or from above (C)"></button><button type="button" id="aaEndBtn" title="End this game and see the score">End</button>');
    mk('aaMap', 'aa-map', '<canvas id="aaMapC" role="img" aria-label="Map of the maze: acorns, raccoons and the den"></canvas><div class="aa-street" id="aaStreet"></div>');
    mk('aaTurns', 'aa-turns', ['left', 'up', 'right', 'down'].map((d) => `<button type="button" data-aaturn="${d}" aria-label="${{ left: 'Turn left at the next junction', up: 'Straight on', right: 'Turn right at the next junction', down: 'Turn round' }[d]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${{ left: 'M20 19v-5a5 5 0 0 0-5-5H7m0 0 5-5M7 9l5 5', up: 'M12 20V5m0 0-6 6m6-6 6 6', right: 'M4 19v-5a5 5 0 0 1 5-5h8m0 0-5-5m5 5-5 5', down: 'M7 20V9a5 5 0 0 1 10 0v9m0 0-4-4m4 4 4-4' }[d]}"/></svg></button>`).join(''));
    mk('aaFright', 'aa-fright', '<span>Raccoons on the run</span><i><b id="aaFrightBar"></b></i>');
    mk('aaBanner', 'aa-banner', ''); mk('aaPop', 'aa-pop', ''); $a('aaBanner').setAttribute('role', 'status');
    mk('aaStart', 'aa-card panel', '');
    mk('aaEnd', 'aa-card panel', '<div id="aaEndBody"></div><div class="aa-btns"><button type="button" id="aaAgain" class="aa-go">Play again</button><button type="button" id="aaNew" class="aa-play-only">Another level</button><button type="button" id="aaQuit">Close the game</button></div>');
    $a('aaTurns').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-aaturn]'); if (!b || !G.on) return; e.preventDefault(); ask(b.dataset.aaturn); });
    $a('aaView').addEventListener('click', () => { if (G.on && !G.over) setView(); $a('aaView').blur(); });
    let asked = 0; $a('aaEndBtn').addEventListener('click', () => { if (G.over) { $a('aaEnd').hidden = false; return; } if (now() - asked > 3) { asked = now(); $a('aaEndBtn').textContent = 'End?'; setTimeout(() => { $a('aaEndBtn').textContent = 'End'; }, 3000); return; } finish(); });
    $a('aaAgain').addEventListener('click', start);
    $a('aaQuit').addEventListener('click', () => (playing() && window.OzoneLaunchUI ? OzoneLaunchUI.leave() : quit()));
    $a('aaNew').addEventListener('click', () => { quit(); if (window.OzoneLaunchUI) { OzoneLaunchUI.open(); OzoneLaunchUI.levels('acornalley'); } });
  }
  const playing = () => !!document.body.dataset.play;
  function syncHud() {
    if (!$a('aaHud') || !G.game || !G.g) return; const t = now(), set = (id, v) => { const e = $a(id); if (e.textContent !== v) e.textContent = v; }; set('aaScore', G.game.score.toLocaleString());
    if (G.shown !== G.game.lives) { G.shown = G.game.lives; $a('aaLives').innerHTML = '<i></i>'.repeat(Math.max(0, G.game.lives)); $a('aaLives').title = G.game.lives + ' lives'; }
    set('aaLeft', `${G.left} left · round ${G.game.round}`); $a('aaBar').style.width = (100 * (1 - G.left / G.acorns.length)).toFixed(1) + '%';
    const f = G.frightTo - t; $a('aaFright').hidden = !(f > 0); if (f > 0) { $a('aaFrightBar').style.width = clamp(100 * f / G.frightFor, 0, 100).toFixed(1) + '%'; $a('aaFright').classList.toggle('ending', f < 2); }
    const name = St.nameAt(G.me.x, G.me.z); if (name) set('aaStreet', name);
    // which ways are open at the next junction, and the turn that has been asked for
    const me = G.me, turns = $a('aaTurns'); turns.hidden = !street() || G.over; if (street()) { const e = G.g.edges[me.edge], n = me.stopped && me.at != null ? me.at : me.dir > 0 ? e.b : e.a, d = me.stopped ? 0 : me.dir > 0 ? e.len - me.s : me.s, w = A.waysAt(G.g, n, me.stopped ? -1 : me.edge, me.stopped ? me.head : A.headingOn(e, me.dir > 0 ? e.len : 0, me.dir)); turns.classList.toggle('near', d < 45); for (const b of turns.children) { const k = b.dataset.aaturn; b.classList.toggle('open', k === 'down' ? w.left == null && w.right == null && w.ahead == null : w[k === 'up' ? 'ahead' : k] != null); b.classList.toggle('asked', k === (me.turn < 0 ? 'left' : me.turn > 0 ? 'right' : '')); } }
    // the nearest raccoon that hunts: a warmth at the edge of the picture, on the side it comes from
    let best = null, bd = 46; for (const c of G.coons) { if (c.mode !== 'out' || c.scared) continue; const q = Math.hypot(c.x - me.x, c.z - me.z); if (q < bd) { bd = q; best = c; } } const el = $a('aaDanger'); el.hidden = !best || !!G.dying || G.over;
    if (best) { const y = S.camera.yaw, dx = best.x - me.x, dz = best.z - me.z, l = Math.hypot(dx, dz) || 1, rx = (dx * Math.cos(y) - dz * Math.sin(y)) / l, ry = (dx * Math.sin(y) + dz * Math.cos(y)) / l; el.style.setProperty('--x', (50 + 55 * rx).toFixed(0) + '%'); el.style.setProperty('--y', (50 + 55 * ry).toFixed(0) + '%'); el.style.setProperty('--c', best.def.color.map((v) => Math.round(v * 255)).join()); el.style.opacity = (0.15 + 0.75 * (1 - bd / 46)).toFixed(2); if (t > (G.beat || 0)) { G.beat = t + 0.35 + bd / 46; sound('near', 1 - bd / 46); } }
  }
  /** The start card. A level (games/levelkit.js) gives its name; with none the square is played as it is. */
  function open(level) {
    if (G.g) St.close(); G.level = level && level.name ? { name: level.name } : null; G.g = null; G.hour = null; buildUI();
    const s = $a('aaStart'), roads = mappedRoads().length, built = typeof LAYERS !== 'undefined' && LAYERS.buildings ? LAYERS.buildings.length : 0;
    s.innerHTML = `<button type="button" class="aa-x" id="aaStartX" aria-label="Close">×</button><img class="aa-logo" src="games/acornalley/logo.webp" alt=""><div class="aa-title">Acorn Alley${G.level ? ' · ' + esc(G.level.name) : ''}</div>` +
      '<p>The streets of a real town are the maze. Gather every acorn along them before the raccoons catch you. A <b>golden acorn</b> sends them running for a few seconds: catch one then and it goes back to its den.</p>' +
      '<div class="aa-keys"><span><kbd>←</kbd><kbd>→</kbd> turn at the next junction</span><span><kbd>↓</kbd> turn round</span><span><kbd>C</kbd> from above, or the street</span><span>drag to look round</span></div>' +
      '<p class="aa-touch">On a touch screen, flick left or right to turn and down to turn round, or use the stick at the lower left.</p>' +
      `<div class="aa-crew">${A.RACCOONS.map((r) => `<span style="--c:rgb(${r.color.map((v) => Math.round(v * 255)).join(',')})"><b>${r.name}</b> ${esc(r.how)}</span>`).join('')}</div>` +
      (roads ? '' : '<p class="aa-warn">This landscape has no mapped roads, so there is no maze. Choose a level with roads.</p>') +
      `<div class="aa-btns"><button type="button" id="aaGo" class="aa-go"${roads ? '' : ' disabled'}>Play</button><button type="button" class="aa-play-only" id="aaStartLeave">Leave the game</button></div>` +
      `<p class="aa-note">The streets are the Nova Scotia Road Network${built ? ' and the buildings OpenStreetMap’s' : ''}, as the level carries them. Their paint, what stands along them, the acorns and the raccoons are the game's own. Parked cars: Comrade1280, CC BY 4.0.</p>`;
    $a('aaStartX').addEventListener('click', () => { s.hidden = true; }); $a('aaGo').addEventListener('click', start);
    $a('aaStartLeave').addEventListener('click', () => { s.hidden = true; if (window.OzoneLaunchUI) OzoneLaunchUI.leave(); });
    s.hidden = false; $a('aaEnd').hidden = true;
  }
  window.AcornAlley = { state: G, open, start, finish, quit, setView, ask };
})();
