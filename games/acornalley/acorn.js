/* OZONE Terrain & Vegetation Engine — ACORN ALLEY: a maze chase on the roads of a real landscape.
 *
 * THE GAME   The maze is the level's own road network (Nova Scotia Road Network lines, as the level carries them). Acorns lie
 *            along every road; a squirrel gathers them. Four raccoons hunt the squirrel along the same roads, each in its own
 *            way. A golden acorn turns the tables for a few seconds: the raccoons run, and a caught one goes back to its den.
 *            Gather every acorn to clear the round; the next round is faster. Three lives.
 * CONTROLS   Arrow keys or WASD (relative to the screen), a swipe, or the on-screen pad. The squirrel keeps running along the
 *            road and takes the turn you asked for at the next junction where there is one. On a touch screen the stick
 *            (games/stick.js) points the way.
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

  return { buildGraph, rebuild, prune, trimMaze, distances, nearestNode, pointOn, headingOn, leaving, advance, playerChoice, chaseChoice, towards, placeAcorns, RACCOONS, target, scatterAt, POINTS, speeds, frightFor, newGame, eat, catchRaccoon, loseLife, clearRound };
});

/* ===================================================================== the game in the explorer */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneAcorn && typeof S !== 'undefined' && typeof gl !== 'undefined') (function () {
  'use strict';
  const A = window.OzoneAcorn, $a = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAZE_M = 3600, SPACING = 9, GOLDEN = 4, CATCH_M = 3.2, EAT_M = 2.6;
  const G = { on: false, over: false, level: null, best: 0 };
  try { G.best = +localStorage.getItem('ozone.acorn.best') || 0; } catch (e) { /* not kept */ }
  const now = () => performance.now() / 1000;

  /* ---- drawing: billboards for the acorns, the squirrel and the raccoons, and a glow along the maze */
  let prog = null, ribProg = null, vao = null, inst = null, atlas = null, ribVao = null, ribBuf = null, ribN = 0, nInst = 0;
  const V = `#version 300 es
  precision highp float;layout(location=0) in vec2 aCorner;layout(location=1) in vec4 iPos;layout(location=2) in vec4 iInfo;
  uniform mat4 uVP;uniform vec3 uRight;uniform vec3 uUp;uniform vec3 uCam;uniform float uTime;out vec2 vUV;out vec4 vInfo;
  void main(){float k=max(1.,length(iPos.xyz-uCam)/55.);vec3 p=iPos.xyz;float s=iPos.w*k;int g=int(iInfo.x+.5)/8;
   if(g<2)p.y+=.18*sin(uTime*2.2+iPos.x*.7+iPos.z*.3)*k;vUV=aCorner;vInfo=iInfo;
   gl_Position=uVP*vec4(p+uRight*aCorner.x*s+uUp*aCorner.y*s,1.);if(iPos.w<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
  const F = `#version 300 es
  precision highp float;in vec2 vUV;in vec4 vInfo;uniform sampler2D uAtlas;uniform float uTime;out vec4 frag;
  void main(){int code=int(vInfo.x+.5);int g=code/8;vec3 tint=vec3(float(code-g*8)/7.,vInfo.y,vInfo.z);if(code-g*8==7&&vInfo.y==1.&&vInfo.z==1.)tint=vec3(1.);
   vec2 uv=vUV*.5+.5;vec4 t=texture(uAtlas,vec2((float(g)+uv.x)/6.,1.-uv.y));if(t.a<.02)discard;
   vec3 c=t.rgb;if(g==3)c=mix(c,c*vInfo.yzw,step(.6,t.r)*step(.6,t.g));if(g==1)c+=vec3(.25,.18,0.)*pow(max(0.,sin(uTime*4.)),3.);
   frag=vec4(c,t.a);}`;
  const RV = `#version 300 es
  precision highp float;layout(location=0) in vec4 aP;uniform mat4 uVP;out float vA;void main(){vA=aP.w;gl_Position=uVP*vec4(aP.xyz,1.);}`;
  const RF = `#version 300 es
  precision highp float;in float vA;uniform vec3 uCol;out vec4 frag;void main(){frag=vec4(uCol,vA);}`;
  function makeAtlas() { // six 128 px glyphs: acorn, golden acorn, squirrel, raccoon, frightened raccoon, eyes going home
    const c = document.createElement('canvas'); c.width = 768; c.height = 128; const x = c.getContext('2d'); x.lineCap = x.lineJoin = 'round';
    const at = (i, f) => { x.save(); x.translate(i * 128 + 64, 64); f(); x.restore(); };
    const ell = (cx, cy, rx, ry, fill, stroke, w) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.lineWidth = w || 5; x.strokeStyle = stroke; x.stroke(); } };
    const acorn = (nut, cap, edge) => { ell(0, 14, 30, 36, nut, edge, 7); x.beginPath(); x.moveTo(-40, -6); x.quadraticCurveTo(0, -44, 40, -6); x.quadraticCurveTo(0, 4, -40, -6); x.fillStyle = cap; x.fill(); x.lineWidth = 7; x.strokeStyle = edge; x.stroke(); x.beginPath(); x.moveTo(0, -26); x.lineTo(6, -44); x.lineWidth = 8; x.stroke(); ell(-10, 10, 7, 14, 'rgba(255,255,255,.35)'); };
    at(0, () => acorn('#b9772f', '#6b4320', '#2b1a0c'));
    at(1, () => { x.shadowColor = '#ffd84a'; x.shadowBlur = 22; acorn('#ffcf3a', '#c98a12', '#5a3a06'); x.shadowBlur = 0; });
    at(2, () => { // a red squirrel from above-ish: big tail, body, head, ear tufts
      x.beginPath(); x.moveTo(8, 30); x.bezierCurveTo(60, 40, 60, -40, 20, -46); x.bezierCurveTo(44, -20, 36, 16, 8, 14); x.closePath(); x.fillStyle = '#c9612a'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#3a1806'; x.stroke();
      ell(-6, 20, 24, 30, '#d8742f', '#3a1806', 6); ell(-14, -18, 20, 18, '#d8742f', '#3a1806', 6); ell(-8, 26, 13, 16, '#f6e3c6');
      for (const s of [-1, 1]) { x.beginPath(); x.moveTo(-14 + s * 11, -30); x.lineTo(-14 + s * 16, -48); x.lineTo(-14 + s * 4, -34); x.fillStyle = '#d8742f'; x.fill(); x.stroke(); }
      ell(-20, -20, 4, 5, '#111'); ell(-6, -20, 4, 5, '#111'); ell(-13, -11, 4, 3, '#2a1006'); });
    const coon = (fur, mask, eyes) => { // a raccoon face: round head, ears, the mask, eyes; FUR drawn light so the shader can tint it
      for (const s of [-1, 1]) ell(s * 34, -34, 16, 18, fur, '#1b1b1b', 6);
      x.beginPath(); x.moveTo(-50, -10); x.quadraticCurveTo(-52, -44, 0, -46); x.quadraticCurveTo(52, -44, 50, -10); x.quadraticCurveTo(46, 30, 0, 46); x.quadraticCurveTo(-46, 30, -50, -10); x.fillStyle = fur; x.fill(); x.lineWidth = 6; x.strokeStyle = '#1b1b1b'; x.stroke();
      x.beginPath(); x.moveTo(-48, -6); x.quadraticCurveTo(-26, -28, 0, -8); x.quadraticCurveTo(26, -28, 48, -6); x.quadraticCurveTo(26, 14, 0, 2); x.quadraticCurveTo(-26, 14, -48, -6); x.fillStyle = mask; x.fill();
      ell(-20, -8, 8, 8, eyes); ell(20, -8, 8, 8, eyes); ell(-18, -10, 3, 3, '#111'); ell(22, -10, 3, 3, '#111'); ell(0, 22, 10, 7, '#1b1b1b'); };
    at(3, () => coon('#ffffff', '#262626', '#fff'));
    at(4, () => coon('#3d5fe0', '#1b2a7a', '#fff'));
    at(5, () => { ell(-20, -6, 14, 17, '#fff', '#111', 5); ell(20, -6, 14, 17, '#fff', '#111', 5); ell(-16, -2, 6, 7, '#2449d8'); ell(24, -2, 6, 7, '#2449d8'); });
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); return t;
  }
  function initGL() {
    if (prog) return; prog = makeProgram(V, F); ribProg = makeProgram(RV, RF); inst = gl.createBuffer(); atlas = makeAtlas();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao); const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (const [loc, off] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1); }
    ribVao = gl.createVertexArray(); gl.bindVertexArray(ribVao); ribBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ribBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  }
  const ground = (x, z) => { const h = heightAt(x, z), w = typeof window.ozoneWaterDepth === 'function' ? window.ozoneWaterDepth(x, z) : 0; return w > 0 ? Math.max(h, h + w) : h; };
  /** A band along every road of the maze, a little above the ground, so the maze reads from above whatever the scene shows. */
  function buildRibbon() {
    const a = [], half = 2.2;
    for (const e of G.g.edges) for (let i = 0; i + 1 < e.pts.length; i++) {
      const p = e.pts[i], q = e.pts[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * half, nz = dx / l * half;
      const v = (x, z, al) => a.push(x, ground(x, z) + 0.45, z, al);
      v(p[0] + nx, p[1] + nz, 0.0); v(p[0], p[1], 0.42); v(q[0] + nx, q[1] + nz, 0.0); v(q[0] + nx, q[1] + nz, 0.0); v(p[0], p[1], 0.42); v(q[0], q[1], 0.42);
      v(p[0] - nx, p[1] - nz, 0.0); v(p[0], p[1], 0.42); v(q[0] - nx, q[1] - nz, 0.0); v(q[0] - nx, q[1] - nz, 0.0); v(p[0], p[1], 0.42); v(q[0], q[1], 0.42);
    }
    ribN = a.length / 4; gl.bindBuffer(gl.ARRAY_BUFFER, ribBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
  }
  // instance data: [x, y, z, size] [glyph*8 + red tint step, g, b, _]; a raccoon's tint is its colour
  function upload(t) {
    const n = G.acorns.length + 1 + G.coons.length, a = new Float32Array(n * 8); let k = 0;
    const put = (x, y, z, s, code, r, g, b) => { a.set([x, y, z, s, code, r, g, b], k * 8); k++; };
    for (const p of G.acorns) put(p.x, p.y, p.z, G.eaten[p.id] ? 0 : p.gold ? 2.1 : 1.15, (p.gold ? 1 : 0) * 8 + 7, 1, 1, 0);
    const blink = G.dying ? (Math.sin(t * 30) > 0 ? 1 : 0) : 1;
    put(G.me.x, ground(G.me.x, G.me.z) + 2.2, G.me.z, 3.2 * blink, 2 * 8 + 7, 1, 1, 0);
    const ending = G.frightTo - t < 2 && Math.sin(t * 14) > 0;
    for (const c of G.coons) { const sc = c.mode === 'home' ? 5 : c.scared ? 4 : 3, col = c.def.color;
      put(c.x, ground(c.x, c.z) + 2.3, c.z, G.dying && G.dying.coon !== c ? 0 : 3.4, sc * 8 + 7, sc === 3 ? col[0] : 1, sc === 3 ? col[1] : ending && sc === 4 ? 1.8 : 1, sc === 3 ? col[2] : 1); }
    nInst = n; gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
  }
  function drawScene(proj, view, time) {
    const vp = mul4(proj, view), U = (p, n) => gl.getUniformLocation(p, n), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE), depth = gl.isEnabled(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    if (ribN) { gl.useProgram(ribProg); gl.uniformMatrix4fv(U(ribProg, 'uVP'), false, vp); gl.uniform3f(U(ribProg, 'uCol'), 1, 0.86, 0.45); gl.bindVertexArray(ribVao); gl.drawArrays(gl.TRIANGLES, 0, ribN); }
    gl.disable(gl.DEPTH_TEST); // the players are always seen, under the canopy as on the open road
    gl.useProgram(prog); gl.uniformMatrix4fv(U(prog, 'uVP'), false, vp); gl.uniform3f(U(prog, 'uRight'), view[0], view[4], view[8]); gl.uniform3f(U(prog, 'uUp'), view[1], view[5], view[9]);
    const c = S.camera; gl.uniform3f(U(prog, 'uCam'), c.x, c.y, c.z); gl.uniform1f(U(prog, 'uTime'), time);
    gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(U(prog, 'uAtlas'), 23); gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nInst);
    gl.bindVertexArray(null); gl.depthMask(true); if (depth) gl.enable(gl.DEPTH_TEST); if (!blend) gl.disable(gl.BLEND); if (cull) gl.enable(gl.CULL_FACE);
  }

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
    G.acorns = A.placeAcorns(g, SPACING, GOLDEN); for (const p of G.acorns) p.y = ground(p.x, p.z) + 1.1;
    G.cell = new Map(); for (const p of G.acorns) { const k = Math.floor(p.x / 10) + ',' + Math.floor(p.z / 10); if (!G.cell.has(k)) G.cell.set(k, []); G.cell.get(k).push(p); }
    initGL(); buildRibbon(); return true;
  }
  const atNode = (n) => { const e = G.g.nodes[n].edges[0], ed = G.g.edges[e]; return { edge: e, s: ed.a === n ? 0 : ed.len, dir: ed.a === n ? 1 : -1, stopped: true, at: n }; };
  function place() { // the squirrel at its start, the raccoons in the den
    G.me = Object.assign(atNode(G.start), { want: null, head: [0, -1] }); const p = G.g.nodes[G.start]; G.me.x = p.x; G.me.z = p.z;
    const d = G.g.nodes[G.den], t = now(); G.coons = A.RACCOONS.map((def, i) => ({ def, i, m: atNode(G.den), mode: 'den', scared: false, releaseAt: t + def.release * (G.game.round > 2 ? 0.5 : 1), x: d.x + (i - 1.5) * 3, z: d.z, home: G.corners[i] }));
    G.roundT0 = t; G.frightTo = 0; G.dying = null;
  }
  function start() {
    if (!G.g && !setUp()) { showToast('Acorn Alley needs roads: this level has none mapped on it'); return false; }
    G.game = A.newGame(); G.eaten = new Uint8Array(G.acorns.length); G.left = G.acorns.length; G.on = true; G.over = false; G.hold = now() + 1.6;
    place(); buildUI(); $a('aaStart').hidden = true; $a('aaEnd').hidden = true; $a('aaHud').hidden = false; $a('aaPad').hidden = true; if (window.OzoneStick) OzoneStick.show(true, { run: false, onMove: (x, y, mag) => { if (mag > 0.35 && G.on && !G.over) { const up = screenDir('up'), rt = screenDir('right'), l = Math.hypot(x, y) || 1; G.me.want = [(rt[0] * x - up[0] * y) / l, (rt[1] * x - up[1] * y) / l]; } } });
    G.paused = false; if (window.OzonePause) OzonePause.attach({ pause: () => { G.paused = true; }, resume: (d) => { G.paused = false; lastT = 0; if (G.hold) G.hold += d; G.frightTo += d; G.roundT0 += d; for (const c of G.coons) c.releaseAt += d; }, restart: () => start() });
    if (typeof setMode === 'function') setMode('orbit'); S.orbit.dist = G.zoom || 95; S.camera.pitch = -1.12; follow(); syncHud(); banner('Ready!');
    return true;
  }
  function follow() { S.orbit.x = G.me.x; S.orbit.z = G.me.z; S.orbit.y = ground(G.me.x, G.me.z) + 2; }
  function finish() {
    if (!G.on || G.over) return; if (window.OzonePause) OzonePause.detach(); G.over = true; const s = G.game.score, record = s > G.best; if (record) { G.best = s; try { localStorage.setItem('ozone.acorn.best', String(s)); } catch (e) { /* not kept */ } }
    $a('aaEndBody').innerHTML = `<div class="aa-title">${G.game.lives > 0 ? 'Well gathered' : 'Caught!'}</div><div class="aa-big">${s.toLocaleString()}</div><div class="aa-sub">${record ? 'A new best on this device' : 'Best on this device: ' + G.best.toLocaleString()}</div>` +
      `<div class="aa-stats"><span><b>${G.game.acorns}</b> acorns</span><span><b>${G.game.raccoons}</b> raccoons sent home</span><span>round <b>${G.game.round}</b></span></div>`;
    $a('aaEnd').hidden = false; banner('');
  }
  function quit() { if (G.on && window.OzonePause) OzonePause.detach(); if (G.on && window.OzoneStick) OzoneStick.show(false); G.on = false; G.over = false; for (const id of ['aaHud', 'aaStart', 'aaEnd', 'aaPad', 'aaBanner']) if ($a(id)) $a(id).hidden = true; }
  function banner(text) { const b = $a('aaBanner'); if (!b) return; b.textContent = text; b.hidden = !text; }

  const speedsNow = () => A.speeds(G.game.round);
  function stepMe(dt, t) {
    const me = G.me, sp = speedsNow().me, g = G.g;
    if (me.stopped) {
      if (!me.want) return; const n = me.at != null ? me.at : (me.dir > 0 ? g.edges[me.edge].b : g.edges[me.edge].a), pick = A.playerChoice(g, n, -1, me.want, me.want); if (pick == null) return;
      const e = g.edges[pick]; me.edge = pick; if (e.a === n) { me.dir = 1; me.s = 0; } else { me.dir = -1; me.s = e.len; } me.stopped = false; me.at = null;
    } else if (me.want) { const h = A.headingOn(g.edges[me.edge], me.s, me.dir); if (h[0] * me.want[0] + h[1] * me.want[1] < -0.5) me.dir = -me.dir; }
    const passed = A.advance(g, me, sp * dt, (n, inE, head) => A.playerChoice(g, n, inE, head, me.want));
    if (me.stopped) me.at = passed[passed.length - 1];
    const e = g.edges[me.edge], p = A.pointOn(e, me.s); me.x = p[0]; me.z = p[1]; me.head = A.headingOn(e, me.s, me.dir);
    // acorns within reach
    const cx = Math.floor(me.x / 10), cz = Math.floor(me.z / 10);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const ac of G.cell.get((cx + a) + ',' + (cz + b)) || []) {
      if (G.eaten[ac.id] || Math.hypot(ac.x - me.x, ac.z - me.z) > EAT_M) continue; G.eaten[ac.id] = 1; G.left--; A.eat(G.game, ac);
      if (ac.gold) { G.frightTo = t + A.frightFor(G.game.round); for (const c of G.coons) if (c.mode === 'out') { c.scared = true; c.m.dir = -c.m.dir; c.m.stopped = false; } }
      if (window.OzoneAudio && OzoneAudio.chime && ac.gold) OzoneAudio.chime(1);
    }
    if (G.left <= 0) { A.clearRound(G.game); G.eaten.fill(0); G.left = G.acorns.length; G.hold = t + 2.2; banner('Round ' + G.game.round + '!'); place(); }
  }
  function stepCoon(c, dt, t) {
    const g = G.g, sp = speedsNow(), scatter = A.scatterAt(t - G.roundT0);
    if (c.mode === 'den') { const d = g.nodes[G.den]; c.x = d.x + (c.i - 1.5) * 3 + Math.sin(t * 3 + c.i) * 0.8; c.z = d.z; if (t >= c.releaseAt) { c.mode = 'out'; c.m = atNode(G.den); c.m.stopped = false; c.scared = t < G.frightTo; } else return; }
    if (c.scared && t >= G.frightTo) c.scared = false;
    const lead = G.coons[0], choose = (n, inE) => {
      if (c.mode === 'home') { if (n === G.den) return null; let best = null, bd = Infinity; for (const ei of g.nodes[n].edges) { const e = g.edges[ei], v = e.a === n ? e.b : e.a; if (e.len + G.dDen[v] < bd) { bd = e.len + G.dDen[v]; best = ei; } } return best; }
      if (c.scared) return A.chaseChoice(g, n, inE, null, Math.random());
      return A.chaseChoice(g, n, inE, A.target(c.i, G.me, lead, c.home, c, scatter));
    };
    if (c.m.stopped) { const n = c.m.dir > 0 ? g.edges[c.m.edge].b : g.edges[c.m.edge].a, at = c.m.at != null ? c.m.at : n;
      if (c.mode === 'home' && at === G.den) { c.mode = 'out'; c.scared = false; }
      const pick = choose(at, -1); if (pick == null) return; const e = g.edges[pick]; c.m.edge = pick; if (e.a === at) { c.m.dir = 1; c.m.s = 0; } else { c.m.dir = -1; c.m.s = e.len; } c.m.stopped = false; c.m.at = null; }
    const v = c.mode === 'home' ? sp.home : c.scared ? sp.scared : sp.chase, passed = A.advance(g, c.m, v * dt, choose);
    if (c.m.stopped) c.m.at = passed[passed.length - 1];
    const p = A.pointOn(g.edges[c.m.edge], c.m.s); c.x = p[0]; c.z = p[1];
  }
  function collide(t) {
    for (const c of G.coons) {
      if (c.mode !== 'out' || Math.hypot(c.x - G.me.x, c.z - G.me.z) > CATCH_M) continue;
      if (c.scared) { const p = A.catchRaccoon(G.game); c.scared = false; c.mode = 'home'; pop('+' + p, c); if (window.OzoneAudio && OzoneAudio.chime) OzoneAudio.chime(2); continue; }
      G.dying = { coon: c, at: t }; G.hold = t + 1.8; const last = A.loseLife(G.game); banner(last ? 'Caught!' : 'Caught! ' + G.game.lives + (G.game.lives === 1 ? ' life' : ' lives') + ' left');
      G.afterHold = last ? finish : () => { place(); banner('Ready!'); G.hold = now() + 1.2; }; return;
    }
  }
  function pop(text, at) { const b = $a('aaPop'); if (!b) return; b.textContent = text; b.hidden = false; clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 900); }
  let lastT = 0, hudT = 0;
  window.drawAcorn = function (proj, view, time) {
    if (!G.on || !prog) return; const t = now(), dt = Math.min(0.06, lastT ? t - lastT : 0.016); lastT = t;
    if (typeof SHADOW !== 'undefined' && SHADOW.pass) return;
    if (!G.over && G.paused) { follow(); upload(time); drawScene(proj, view, time); return; }
    if (!G.over) {
      if (G.hold && t < G.hold) { /* a pause: getting ready, caught, or a round cleared */ }
      else { if (G.hold) { G.hold = 0; banner(''); const f = G.afterHold; G.afterHold = null; if (f) { f(); } } if (!G.over && !G.hold) { stepMe(dt, t); for (const c of G.coons) stepCoon(c, dt, t); collide(t); } }
      if (S.mode !== 'orbit' && typeof setMode === 'function') setMode('orbit'); follow();
    }
    upload(time); drawScene(proj, view, time);
    if (t - hudT > 0.15) { hudT = t; syncHud(); }
  };

  /* ---- controls: arrows or WASD (relative to the screen), the on-screen pad */
  const touchy = () => matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
  /** The road-plane direction of a screen direction ('up', 'down', 'left', 'right') for the camera as it now looks. */
  function screenDir(d) { const y = S.camera.yaw, up = [-Math.sin(y), -Math.cos(y)], right = [Math.cos(y), -Math.sin(y)]; return d === 'up' ? up : d === 'down' ? [-up[0], -up[1]] : d === 'right' ? right : [-right[0], -right[1]]; }
  const KEYS = { arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
  window.addEventListener('keydown', (e) => {
    if (!G.on || G.over || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const d = KEYS[e.key.toLowerCase()]; if (!d) return; e.preventDefault(); e.stopImmediatePropagation(); G.me.want = screenDir(d);
  }, true);
  window.addEventListener('keyup', (e) => { if (G.on && KEYS[e.key.toLowerCase()]) e.stopImmediatePropagation(); }, true);

  /* ---- the read-out, the cards */
  function buildUI() {
    if ($a('aaHud')) return; const host = ($a('driveHud') && $a('driveHud').parentElement) || $a('app');
    const mk = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls; d.hidden = true; d.innerHTML = html; host.append(d); return d; };
    mk('aaHud', 'aa-hud panel', '<span class="aa-score" id="aaScore">0</span><span class="aa-lives" id="aaLives"></span><span class="aa-mid" id="aaLeft"></span><button type="button" id="aaEndBtn" title="End this game and see the score">End</button>');
    mk('aaBanner', 'aa-banner', ''); mk('aaPop', 'aa-pop', '');
    mk('aaPad', 'aa-pad', ['up', 'left', 'right', 'down'].map((d) => `<button type="button" data-aadir="${d}" aria-label="${d}">${{ up: '▲', down: '▼', left: '◀', right: '▶' }[d]}</button>`).join(''));
    mk('aaStart', 'aa-card panel', '');
    mk('aaEnd', 'aa-card panel', '<div id="aaEndBody"></div><div class="aa-btns"><button type="button" id="aaAgain" class="aa-go">Play again</button><button type="button" id="aaNew" class="aa-play-only">Another level</button><button type="button" id="aaQuit">Close the game</button></div>');
    $a('aaPad').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-aadir]'); if (!b || !G.on) return; e.preventDefault(); G.me.want = screenDir(b.dataset.aadir); });
    let asked = 0; $a('aaEndBtn').addEventListener('click', () => { if (G.over) { $a('aaEnd').hidden = false; return; } if (now() - asked > 3) { asked = now(); $a('aaEndBtn').textContent = 'End?'; setTimeout(() => { $a('aaEndBtn').textContent = 'End'; }, 3000); return; } finish(); });
    $a('aaAgain').addEventListener('click', start);
    $a('aaQuit').addEventListener('click', () => (playing() && window.OzoneLaunchUI ? OzoneLaunchUI.leave() : quit()));
    $a('aaNew').addEventListener('click', () => { quit(); if (window.OzoneLaunchUI) { OzoneLaunchUI.open(); OzoneLaunchUI.levels('acornalley'); } });
  }
  const playing = () => !!document.body.dataset.play;
  function syncHud() {
    if (!$a('aaHud') || !G.game) return; $a('aaScore').textContent = G.game.score.toLocaleString();
    $a('aaLives').innerHTML = '<i></i>'.repeat(Math.max(0, G.game.lives)); $a('aaLives').title = G.game.lives + ' lives';
    $a('aaLeft').textContent = `${G.left} acorns left · round ${G.game.round}` + (G.frightTo > now() ? ' · raccoons on the run!' : '');
  }
  /** The start card. A level (games/levelkit.js) gives its name; with none the square is played as it is. */
  function open(level) {
    G.level = level && level.name ? { name: level.name } : null; G.g = null; buildUI();
    const s = $a('aaStart'), roads = mappedRoads().length;
    s.innerHTML = `<button type="button" class="aa-x" id="aaStartX" aria-label="Close">×</button><img class="aa-logo" src="games/acornalley/logo.webp" alt=""><div class="aa-title">Acorn Alley${G.level ? ' · ' + esc(G.level.name) : ''}</div>` +
      '<p>The roads of this landscape are the maze. Gather every acorn along them before the raccoons catch you. A <b>golden acorn</b> sends them running for a few seconds: catch one then and it goes back to its den.</p>' +
      '<p><b>Arrow keys</b> or <b>WASD</b> point the way (as the screen shows it), or slide a thumb on the lower left of the screen. The squirrel keeps running and takes your turn at the next junction. Q and E turn the view; the wheel zooms.</p>' +
      `<div class="aa-crew">${A.RACCOONS.map((r) => `<span style="--c:rgb(${r.color.map((v) => Math.round(v * 255)).join(',')})"><b>${r.name}</b> ${esc(r.how)}</span>`).join('')}</div>` +
      (roads ? '' : '<p class="aa-warn">This landscape has no mapped roads, so there is no maze. Choose a level with roads.</p>') +
      `<div class="aa-btns"><button type="button" id="aaGo" class="aa-go"${roads ? '' : ' disabled'}>Play</button><button type="button" class="aa-play-only" id="aaStartLeave">Leave the game</button></div>` +
      '<p class="aa-note">The roads are the Nova Scotia Road Network as the level carries them. Acorns and raccoons are the game\'s own.</p>';
    $a('aaStartX').addEventListener('click', () => { s.hidden = true; }); $a('aaGo').addEventListener('click', start);
    $a('aaStartLeave').addEventListener('click', () => { s.hidden = true; if (window.OzoneLaunchUI) OzoneLaunchUI.leave(); });
    s.hidden = false; $a('aaEnd').hidden = true;
  }
  window.AcornAlley = { state: G, open, start, finish, quit };
})();
