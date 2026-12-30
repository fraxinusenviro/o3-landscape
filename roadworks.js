/* OZONE LANDSCAPE — road works: a road laid again, in a world that is there already, with nothing lost and nothing else moved.
 *
 *   const W = OzoneRoadWorks.open(g, { seed, gen, keep: [{ x, z, r }], locked: (road) => bool, fair: true (the streets are made curves first: roadfair.js) })   for a world of island.js / city.js (g.roads)
 *   W.stage({ roads: [id], seed: n } | { roads, back: true }, run) → { id, done, cancel() }        works out the new lines; changes nothing. done
 *             gives a stage { ok, base, lines, why: { road: reason } }.   run(input) → Promise of compute(input): here, or in islandworker.js
 *   W.apply(stage) → { ok, why, change }      all of it at once, or none: the roads, what stands by them, and everybody who has asked to be told
 *   W.undo()   W.full()   the last one taken back; every road worked out again from the start (the same roads, or something is wrong)
 *   W.refresh()                               only what is drawn on and beside the roads, again: no road, no way, no ground is touched
 *   W.shut(link id, { a, b, why }) → { ok, why, id }      W.open(id)      a street shut for a while, with what stands across it: only if everything can still be reached
 *   W.works(n) → the streets being mended: n of them by the world's seed (0: all are done and open again)
 *   W.on({ name, swap(change) })              who keeps something of the roads for themselves. change: { kind 'roads' | 'detail' | 'shut', roads: [ids], bounds,
 *             old, now (their networks), carry(p) }. If one of them throws, all are given the old roads back
 *   W.hashes()                                { topology, section, furniture, ground }: to tell what has changed from what has not
 *   W.save() / W.restore(d)                   { v, gen, edits: { road: n } }
 *
 * A NEW LINE COMES OF THE FIRST ONE: of the road as it was generated, never of the last time it was laid again, so that ten times over is the
 * same as once. It keeps its ends, its junctions, its name and its id; between them it winds a little, as its own stream of numbers says, where
 * there is room: clear of walls, of water, of its neighbours and of what a game has put there. Where there is none it stays, and says why.
 *
 * NUMBERS (draw, stream) are of the world's seed, the road's id, what they are for, the side and the place along the road: no count of roads,
 * no place in a list. What is put by one road is the same whatever happens to another.
 *
 * gen: 1, a world begun before 2.21 (its roads as they were, none of roaddetail.js); 2, one begun since.
 * No DOM, tested in test/roadworks.test.js. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, M = factory(node ? require('./roadnet') : root.OzoneRoadNet, () => (node ? require('./roaddetail') : root.OzoneRoadDetail)); if (node) module.exports = M; else root.OzoneRoadWorks = M; })(typeof self !== 'undefined' ? self : this, function (RN, detailOf) {
  'use strict';
  const GEN = 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TAU = Math.PI * 2, sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  /* numbers of their own */
  function key(...parts) { let h = 2166136261; const s = parts.join('|'); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; }
  const draw = (seed, id, type, side = 0, slot = 0, n = 0) => key(seed, id, type, side, slot, n) / 4294967296;
  function stream(...parts) { let s = key(...parts) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* lines */
  const cumOf = (L) => { const c = [0]; for (let i = 1; i < L.length; i++) c.push(c[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); return c; };
  function along(L, C, s) { s = clamp(s, 0, C[C.length - 1]); let i = 1; while (i < C.length - 1 && C[i] < s) i++; const a = L[i - 1], b = L[i], l = C[i] - C[i - 1] || 1e-9, t = (s - C[i - 1]) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
  function toSeg(x, z, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); }
  const toLine = (x, z, L) => { let d = Infinity; for (let i = 1; i < L.length; i++) d = Math.min(d, toSeg(x, z, L[i - 1], L[i])); return d; };
  function boxOf(L, pad = 0) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of L) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a - pad, b - pad, c + pad, d + pad]; }
  const meet = (A, B) => A[0] <= B[2] && B[0] <= A[2] && A[1] <= B[3] && B[1] <= A[3];
  /** Distance from a point to a building's walls, less than 0 inside. */
  function toWall(x, z, w) { const c = Math.cos(w.a), s = Math.sin(w.a), dx = x - w.x, dz = z - w.z, u = Math.abs(dx * c + dz * s) - w.w / 2, v = Math.abs(dz * c - dx * s) - w.d / 2; return u > 0 || v > 0 ? Math.hypot(Math.max(0, u), Math.max(0, v)) : Math.max(u, v); }

  const MOST = 14, ROOM = 2.4, APART = 4;
  /** The new lines, of plain data (it can be sent to a worker): { seed, n: variant by road, roads: [{ id, half, links: [{ id, line }] }], walls, others, keep, ground }.
   *  → { lines: { road: [links' lines] | null }, why } */
  function compute(q) {
    const out = { lines: {}, why: {}, most: {} };
    const G = q.ground, at = (x, z) => { const i = clamp(Math.round((x - G.x) / G.cell), 0, G.n - 1), j = clamp(Math.round((z - G.z) / G.cell), 0, G.m - 1); return j * G.n + i; }, height = (x, z) => { const u = clamp((x - G.x) / G.cell, 0, G.n - 1.001), v = clamp((z - G.z) / G.cell, 0, G.m - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * G.n + i; return (G.H[k] * (1 - a) + G.H[k + 1] * a) * (1 - b) + (G.H[k + G.n] * (1 - a) + G.H[k + G.n + 1] * a) * b; };
    for (const r of q.roads) {
      const n = q.variant[r.id] | 0; if (!n) { out.lines[r.id] = null; continue; }
      const parts = []; let any = 0; const said = new Map(), no = (w) => { said.set(w, (said.get(w) || 0) + 1); return false; };
      r.links.forEach((l) => {
        const C = cumOf(l.line), len = C[C.length - 1], end = 10 + r.half, free = len - 2 * end; let best = null; if (free < 24) no('too short between its junctions');
        else {
          const rnd = stream(q.seed, l.id, 'align', 0, n), waves = [1, 2, 3].map((k) => [k, (rnd() * 2 - 1) / k, rnd() * TAU]), most = Math.min(MOST, len * .07), N = Math.max(4, Math.round(len / 8)), base = [], w = []; let top = 0;
          for (let i = 0; i <= N; i++) { const s = len * i / N, p = along(l.line, C, s), a = along(l.line, C, s - 5), b = along(l.line, C, s + 5), tx = a[2] + p[2] + b[2], tz = a[3] + p[3] + b[3], t = Math.hypot(tx, tz) || 1; base.push([p[0], p[1], -tz / t, tx / t, s]); let v = 0; for (const [k, amp, ph] of waves) v += amp * Math.sin(k * Math.PI * 1.6 * s / len + ph); v *= sm((s - end) / Math.min(30, free / 2)) * sm((len - end - s) / Math.min(30, free / 2)); w.push(v); top = Math.max(top, Math.abs(v)); }
          const pts = (A) => base.map(([x, z, nx, nz], i) => (i === 0 ? l.line[0] : i === N ? l.line[l.line.length - 1] : [x + nx * w[i] / top * A, z + nz * w[i] / top * A]));
          const bend = (L, i) => { const [a, b, c] = [L[i - 1], L[i], L[i + 1]]; return Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); }, was = pts(0);
          const ok = (L) => {
            for (let i = 1; i < L.length; i++) {
              const [x, z] = L[i], [x0, z0] = was[i], o = Math.hypot(x - x0, z - z0), step = Math.hypot(x - L[i - 1][0], z - L[i - 1][1]); if (i < L.length - 1 && bend(L, i) > Math.max(.3, bend(was, i) + .06)) return no('it would bend too sharply');
              if (Math.abs(height(x, z) - height(...L[i - 1])) / step > Math.max(.16, Math.abs(height(x0, z0) - height(was[i - 1][0], was[i - 1][1])) / step + .02)) return no('the terrain is too steep');
              for (const [u, v] of [[x, z], [(x + L[i - 1][0]) / 2, (z + L[i - 1][1]) / 2]]) {
                for (const b of q.walls) if (toWall(u, v, b) < r.half + ROOM && toWall(u, v, b) < toWall(x0, z0, b)) return no('a building is in the way');
                for (const k of q.keep) { const d = Math.hypot(u - k.x, v - k.z); if (d < k.r + r.half + 2 && d < Math.hypot(x0 - k.x, z0 - k.z)) return no('something is kept there'); }
              }
              if (o < .05) continue; for (const [u, v] of [[0, 0], [r.half + 1, 0], [-r.half - 1, 0], [0, r.half + 1], [0, -r.half - 1]]) if (G.wet[at(x + u, z + v)]) return no('there is water');
              // Each keeps to its own side of the middle between them, so that two laid again at once still pass clear of each other.
              for (const e of q.others) { if (e.id === l.id) continue; if (x < e.box[0] || z < e.box[1] || x > e.box[2] || z > e.box[3]) continue; const d = toLine(x, z, e.line); if (e.nodes.includes(l.from) || e.nodes.includes(l.to)) { if (d < .8 * toLine(x0, z0, e.line)) return no('it would run into the road it meets'); } else if (d < o + r.half + e.half + APART && d < toLine(x0, z0, e.line)) return no('another road is too near'); }
            }
            return true;
          };
          if (top > 1e-6) for (const k of [1, .7, .45, .3, .2, .12]) { const A = most * k; if (A < .6) break; const L = pts(A).map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]); L[0] = l.line[0]; L[L.length - 1] = l.line[l.line.length - 1]; if (ok(L)) { best = L; any = Math.max(any, A); break; } }
        }
        parts.push(best || l.line);
      });
      if (any) { out.lines[r.id] = parts; out.most[r.id] = any; } else { out.lines[r.id] = null; out.why[r.id] = [...said].sort((a, b) => b[1] - a[1]).map((v) => v[0])[0] || 'there is no room'; }
    }
    return out;
  }

  /** A line of a road's links, one after another. */
  const joined = (parts) => { const L = []; for (const p of parts) for (const [i, q] of p.entries()) if (!L.length || i) L.push(q); return L; };

  /** (3.1) The streets made fair (roadfair.js) before anything else is done to them, with what stands by them, for good: what comes out is what this world's
   *  roads are. A road that would lose a junction or cross another by it stays as it was. → how many links have a new line. */
  function fairFirst(g, o, N0, first, ids, lines, laid, check, beside, settle) {
    const F = typeof OzoneRoadFair !== 'undefined' ? OzoneRoadFair : typeof require === 'function' ? require('./roadfair') : null; if (!F || g.roadsFair) return 0;
    const by = new Map(ids.map((id) => [id, []])); for (const l of N0.links) by.get(l.roadId).push(l); const own = (l) => first[l.road], hold = (l) => { const r = own(l); return !!(r.bridge || r.track || r.locked || o.locked && o.locked(r, l.roadId)); }, S = F.of(g, N0, { hold, keep: o.keep });
    for (const [id, L] of by) if (L.some((l) => S.has(l.id))) lines.set(id, L.map((l) => S.get(l.id) || l.line));
    let roads = null; for (let turn = 0; turn < 6; turn++) { roads = laid(lines); const [why, N] = check(roads, [...lines.keys()]); if (!why) break; const was = new Set(RN.crossings(N0).map((c) => c[0] + c[1])), back = turn < 5 && why === 'it would cross another road' ? RN.crossings(N).filter((c) => !was.has(c[0] + c[1])).flatMap((c) => [N.link(c[0]).roadId, N.link(c[1]).roadId]) : [...lines.keys()]; for (const id of back) lines.delete(id); }
    const n = lines.size; if (!n) return 0; settle(beside(roads)); g.roads = roads; g.roadRev = (g.roadRev || 0) + 1; g.roadsFair = true;
    const P = g.city && g.city.works; if (P) for (const q of (P.base ? P.base.props : P.props).concat(...P.poles)) { delete q.src; if (q.block) delete q.block.src; } return n;
  }

  function open(g, o = {}) {
    const seed = o.seed ?? 1, first = g.roads.slice(), ids = RN.ids(first), source = new Map(first.map((r, i) => [ids[i], r])), N0 = RN.build({ roads: first, bans: g.bans }), before = g.city && g.city.activity ? { lamps: g.city.activity.lamps, parked: g.city.activity.parked, routes: g.city.activity.routes.map((r) => ({ line: r.line, half: r.half, length: r.length, stops: r.stops })) } : null;
    const of = new Map(ids.map((id) => [id, []])); for (const l of N0.links) of.get(l.roadId).push(l); const edits = new Map(), lines = new Map(), told = [], past = [], nodes0 = new Set(N0.nodes.map((n) => n.id)); let latest = 0, detail = 1, walls = null;
    const W = { g, gen: o.gen || GEN, seed, rev: 1, get detail() { return detail; }, source: first, ids, edits, stage, apply, undo, full, refresh, shut, open: reopen, works, zones: [], hashes, on: (c) => { told.push(c); return () => told.splice(told.indexOf(c), 1); }, save, restore, roadId: (i) => ids[i], road: (id) => g.roads[ids.indexOf(id)], linkAt: (x, z) => RN.of(g).project([x, z], { use: 'traffic', max: 60 }), why: '' };
    const locked = (id) => { const r = source.get(id); return !r ? 'there is no such road' : r.bridge ? 'a bridge stays where it is' : r.track ? 'the game laid it' : r.locked || o.locked && o.locked(r, id) ? 'it is locked' : ''; };

    /** The detail of a city of the second generation: of its roads as they are now. An older one has none, and nothing of it is touched. */
    let urban = null, homes = null; function derive() { const DT = detailOf(); if (W.gen < 2 || !DT || !before) return null; if (!urban) urban = o.urban || (typeof OzoneCity !== 'undefined' && OzoneCity.urbanAt ? (x, z) => OzoneCity.urbanAt(g, x, z) : () => 1); if (!W.edits.size) { g.city.activity.parked = before.parked; g.city.activity.lamps = before.lamps; } const D = DT.install(g, { N: RN.of(g), seed, zones: W.zones, urban, homes }); homes = D.homes; return D; }
    /** What is shut stays shut on the roads as they are after it: the same share of the way between the same junctions. */
    function carryShut(old, now) { if (old === now) return; for (const c of [...old.closed.values()]) { const l = old.links[c.link], m = now.link(l.id); if (!m) continue; const id = now.close(m, c.a / l.len * m.len, c.b / l.len * m.len, c.why), z = W.zones.find((q) => q.shut === c.id); if (z) z.shut = id; } }
    /** Everything that is kept, and both ends of what is shut, can still be driven to from one another. */
    function shut(id, q = {}) {
      const N = RN.of(g), l = N.link(id); if (!l) return { ok: false, why: 'there is no such street' }; if (W.zones.some((z) => z.link === l.id)) return { ok: false, why: 'it is shut already' }; const a = clamp(q.a ?? Math.min(.3, 14 / l.len), 0, 1), b = clamp(q.b ?? 1 - a, a, 1); if ((b - a) * l.len < 3) return { ok: false, why: 'it is too short' };
      if (q.here && (() => { const h = N.project(q.here, { max: 30 }); return h && h.link === l && h.s > a * l.len - 7 && h.s < b * l.len + 7; })()) return { ok: false, why: 'somebody is on it' };
      const goals = (o.keep || []).map((k) => N.project([k.x, k.z], { use: 'car', max: 200 })).filter((h) => h && !(h.link === l && h.s > a * l.len && h.s < b * l.len)).map((h) => h.p), ends = [N.nodes[l.from].p, N.nodes[l.to].p], there = (p) => { const r = N.route(ends[0], p, { use: 'car' }); return (r.status === 'ok' || r.status === 'here') && !((r.end && r.end.short || 0) > 2); /* as far as a barrier is not there */ }, before2 = goals.concat([ends[1]]).map(there), c = N.close(l, a * l.len, b * l.len, q.why || 'works');
      const lost = goals.concat([ends[1]]).findIndex((p, i) => before2[i] && !there(p)); if (lost >= 0 && !q.force) { N.open(c); return { ok: false, why: lost < goals.length ? 'a place of the game could not be reached any more' : 'there is no way round it' }; }
      const z = { id: q.id || 'z' + ++latest, link: l.id, a, b, why: q.why || 'works', shut: c }; W.zones.push(z); return tellShut(l, () => { N.open(c); W.zones.splice(W.zones.indexOf(z), 1); }, z.id);
    }
    function reopen(id) { const i = W.zones.findIndex((z) => z.id === id); if (i < 0) return { ok: false, why: 'it is not shut' }; const N = RN.of(g), [z] = W.zones.splice(i, 1), l = N.link(z.link); N.open(z.shut); return tellShut(l, () => { z.shut = N.close(l, z.a * l.len, z.b * l.len, z.why); W.zones.splice(i, 0, z); }, z.id); }
    /** Works in n streets: those the seed draws first of all that can be gone round. The same for a seed whatever else is asked; one more leaves the others. */
    function works(n = 1) {
      const mine = () => W.zones.filter((z) => z.id.startsWith('w:')), N = RN.of(g); while (mine().length > n) { const r = reopen(mine().pop().id); if (!r.ok) return { ok: false, why: r.why, ids: mine().map((z) => z.link) }; }
      if (mine().length < n && W.gen >= 2) for (const [, l] of N.links.filter((l) => l.kind === 'street' && !l.level && l.len > 60 && l.access.car).map((l) => [draw(seed, l.id, 'works'), l]).sort((a, b) => a[0] - b[0]).slice(0, 40)) { if (mine().length >= n) break; if (!W.zones.some((z) => z.link === l.id)) shut(l.id, { id: 'w:' + l.id, a: .35, b: .65 }); }
      return { ok: mine().length === n, why: mine().length === n ? '' : 'no more streets that can be gone round', ids: mine().map((z) => z.link) };
    }
    function tellShut(l, back, id) { const change = { kind: 'shut', roads: [l.roadId], bounds: boxOf(l.line, 16), rev: W.rev }, done = []; try { derive(); for (const c of told.slice()) { done.push(c); c.swap(change); } return { ok: true, id, change }; } catch (e) { back(); derive(); for (const c of done.reverse()) try { c.swap({ ...change, undone: true }); } catch (e2) { /* it is told what it can take */ } return { ok: false, why: 'put back: ' + e.message, error: e }; } }

    /** What the working out needs, and no more: copies, of the ground, the walls and the roads within reach of these. */
    function extract(want) {
      const roads = Object.keys(want).map((id) => ({ id, half: source.get(id).half, links: of.get(id).map((l) => ({ id: l.id, line: l.line, from: N0.nodes[l.from].id, to: N0.nodes[l.to].id })) })), B = boxOf(roads.flatMap((r) => r.links.flatMap((l) => l.line)), 60);
      const others = N0.links.map((l) => ({ id: l.id, half: l.half, line: l.line, box: boxOf(l.line, 2 * MOST + 24), nodes: [N0.nodes[l.from].id, N0.nodes[l.to].id] })).filter((e) => meet(e.box, B));
      if (!walls) walls = g.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w || 12, d: b.depth || 12, a: b.angle || 0 })); const near = walls.filter((b) => { const r = Math.hypot(b.w, b.d) / 2 + 30; return b.x > B[0] - r && b.x < B[2] + r && b.z > B[1] - r && b.z < B[3] + r; });
      const h = g.span / 2, i0 = clamp(Math.floor((B[0] + h) / g.cell), 0, g.n - 2), j0 = clamp(Math.floor((B[1] + h) / g.cell), 0, g.n - 2), i1 = clamp(Math.ceil((B[2] + h) / g.cell), i0 + 1, g.n - 1), j1 = clamp(Math.ceil((B[3] + h) / g.cell), j0 + 1, g.n - 1), n = i1 - i0 + 1, m = j1 - j0 + 1, H = new Float32Array(n * m), wet = new Uint8Array(n * m);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = (j + j0) * g.n + i + i0; H[j * n + i] = g.H[k]; wet[j * n + i] = (g.sea ? g.sea[k] : !g.biome[k]) || g.lake[k] ? 1 : 0; } for (const k of g.streams || []) { const i = k % g.n - i0, j = Math.floor(k / g.n) - j0; if (i >= 0 && j >= 0 && i < n && j < m) wet[j * n + i] = 1; }
      return { seed, variant: want, roads, others, walls: near, keep: (o.keep || []).filter((k) => k.x > B[0] - k.r && k.x < B[2] + k.r && k.z > B[1] - k.r && k.z < B[3] + k.r), ground: { x: i0 * g.cell - h, z: j0 * g.cell - h, cell: g.cell, n, m, H, wet } };
    }

    function stage(job = {}, run) {
      const id = ++latest, base = W.rev, S = { id, base, ok: false, lines: {}, why: {}, want: {}, cancelled: false }, list = job.roads || [...source.keys()];
      for (const r of list) { const w = locked(r); if (w) S.why[r] = w; else S.want[r] = job.back ? 0 : job.seed ?? (edits.get(r) || 0) + 1; }
      const take = (q) => { if (!q || !q.lines) throw Error('nothing came back'); Object.assign(S.lines, q.lines); Object.assign(S.why, q.why); S.most = q.most; for (const r in S.want) if (!(r in q.lines)) throw Error('a road is missing from what came back'); S.ok = !S.cancelled && Object.keys(S.want).some((r) => S.lines[r] || edits.has(r)); return S; };
      const input = Object.keys(S.want).length ? extract(S.want) : null, fail = (e) => { S.ok = false; S.error = e; S.why.all = 'the work failed: ' + (e && e.message || e); return S; };
      if (!run) { try { if (input) take(compute(input)); } catch (e) { fail(e); } S.done = Promise.resolve(S); } else S.done = Promise.resolve().then(() => (input ? run(input) : null)).then((q) => (input ? take(q) : S)).catch(fail);
      S.cancel = () => { S.cancelled = true; S.ok = false; }; return S;
    }

    /** The roads as these lines make them; the others are the same objects as before. */
    const laid = (L) => g.roads.map((r, i) => { const id = ids[i], src = first[i], p = L.get(id); if (!p) return r === src || same(r.line, src.line) ? r : { ...r, line: src.line }; const line = joined(p); return same(line, r.line) ? r : { ...r, line }; });
    const same = (a, b) => a === b || a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
    function check(roads, touched) {
      const N = RN.build({ roads, bans: g.bans }); if (N.nodes.length !== N0.nodes.length || N.nodes.some((n) => !nodes0.has(n.id))) return ['a junction would be lost', N]; const have = new Set(N0.links.map((l) => l.id)); if (N.links.length !== N0.links.length || N.links.some((l) => !have.has(l.id))) return ['a road would be cut', N];
      if (N.links.some((l) => !(l.len > 0) || l.line.some((p) => !Number.isFinite(p[0] + p[1])))) return ['a line has no length', N]; const T = new Set(touched), was = new Set(RN.crossings(N0).map((c) => c[0] + c[1])); if (RN.crossings(N).some((c) => !was.has(c[0] + c[1]) && (T.has(N.link(c[0]).roadId) || T.has(N.link(c[1]).roadId)))) return ['it would cross another road', N]; return ['', N];
    }

    /** What stood by a road goes with it: worked out each time from where it was first put. */
    function beside(roads) {
      if (!before) return null; const A = g.city.activity, moved = ids.map((id, i) => ({ id, i })).filter(({ id }) => lines.get(id)); if (!moved.length) return { lamps: before.lamps, parked: before.parked, routes: before.routes, props: [] };
      const R = moved.map(({ id, i }) => { const a = first[i], b = roads[i]; return { id, half: a.half, a: a.line, ca: cumOf(a.line), b: b.line, cb: cumOf(b.line), box: boxOf(a.line, a.half + 6), links: of.get(id) }; });
      const put = (x, z, reach) => { let best = null; for (const r of R) { if (x < r.box[0] || z < r.box[1] || x > r.box[2] || z > r.box[3]) continue; for (let i = 1; i < r.a.length; i++) { const d = toSeg(x, z, r.a[i - 1], r.a[i]); if (d < r.half + reach && (!best || d < best.d)) best = { r, d, i }; } } if (!best) return null; const N = N0.project([x, z], { max: 40 }); if (N && N.link.roadId !== best.r.id) return null; // another road's, that is nearer
        const { r, i } = best, [p, q] = [r.a[i - 1], r.a[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, s = r.ca[i - 1] + clamp(((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / l, 0, l), k = across(r, s), n = along(r.b, r.cb, k), e = ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0])) / l; return [n[0] - n[3] * e, n[1] + n[2] * e, Math.atan2(n[3], n[2]) - Math.atan2(q[1] - p[1], q[0] - p[0])]; };
      const move = (list, step, reach) => { const v = Float32Array.from(list); for (let i = 0; i < v.length; i += step) { const p = put(list[i], list[i + 1], reach); if (p) { v[i] = Math.round(p[0] * 10) / 10; v[i + 1] = Math.round(p[1] * 10) / 10; v[i + 2] = Math.atan2(Math.sin(list[i + 2] + p[2]), Math.cos(list[i + 2] + p[2])); } } return v; };
      const by = new Map(); R.forEach((r) => by.set(r.a[0].join() + '>' + r.a[r.a.length - 1].join(), r)); const routes = before.routes.map((q) => reroute(q, R));
      const props = []; const P = g.city.works; if (P) for (const q of standing(P)) { const s = q.src || q, p = put(s.x, s.z, 4.5); if (p) props.push([q, p[0], p[1], s.yaw + p[2]]); }
      return { lamps: move(before.lamps, 3, 2.2), parked: move(before.parked, 4, 1), routes, props };
    }
    /** A station of the first line on the new one: between two junctions, the same share of the way. */
    function across(r, s) { let a = 0, b = 0; for (const l of r.links) { const n = lines.get(r.id)[r.links.indexOf(l)], m = cumOf(n).pop(); if (s <= a + l.len + 1e-6 || l === r.links[r.links.length - 1]) return b + clamp((s - a) / l.len, 0, 1) * m; a += l.len; b += m; } return s; }
    function reroute(q, R) {
      let L = q.line, H = q.half; for (const r of R) for (const back of [false, true]) { const a = back ? r.a.slice().reverse() : r.a, b = back ? r.b.slice().reverse() : r.b; for (let i = 0; i + a.length <= L.length; i++) if (a.every((p, k) => p[0] === L[i + k][0] && p[1] === L[i + k][1])) { L = [...L.slice(0, i), ...b, ...L.slice(i + a.length)]; H = [...H.slice(0, i), H[i], ...Array(b.length - 1).fill(H[i + 1]), ...H.slice(i + a.length)]; i += b.length - 1; } }
      if (L === q.line) return q; const c0 = cumOf(q.line), c = cumOf(L); return { line: L, half: H, length: Math.round(c[c.length - 1]), stops: q.stops.map((s) => { const [x, z] = along(q.line, c0, s), w = s / c0[c0.length - 1] * c[c.length - 1]; let best = w, d = Infinity; for (let u = Math.max(0, w - 60); u <= Math.min(c[c.length - 1], w + 60); u += 2) { const p = along(L, c, u), e = Math.hypot(p[0] - x, p[1] - z); if (e < d) { d = e; best = u; } } return Math.round(best); }) };
    }
    const ON = new Set(['graffiti', 'roofboard', 'rooftop', 'blade', 'mural']), standing = (P) => (P.base ? P.base.props : P.props).filter((q) => !ON.has(q.kind)).concat(...P.poles); // what is on a building stays on it // what the city put there, without what the detail has added
    function turnRing(b, x, z, da) { const c = Math.cos(da), s = Math.sin(da), k = b.src || (b.src = { x: b.x, z: b.z, ring: b.rings[0] }); b.rings = [k.ring.map(([u, v]) => [x + (u - k.x) * c - (v - k.z) * s, z + (u - k.x) * s + (v - k.z) * c])]; b.x = x; b.z = z; }
    function settle(S) {
      if (!S) return; const A = g.city.activity; A.lamps = S.lamps; A.parked = S.parked; S.routes.forEach((r, i) => Object.assign(A.routes[i], { line: r.line, half: r.half, length: r.length, stops: r.stops })); const P = g.city.works; if (!P) return; const now = new Set(S.props.map((p) => p[0]));
      for (const q of standing(P)) if (q.src && !now.has(q)) { q.x = q.src.x; q.z = q.src.z; q.yaw = q.src.yaw; if (q.block && q.block.src) { const b = q.block, o = b.src; b.rings = [o.ring]; b.x = o.x; b.z = o.z; delete b.src; } delete q.src; } for (const [q, x, z, yaw] of S.props) { const s = q.src || (q.src = { x: q.x, z: q.z, yaw: q.yaw }); q.x = x; q.z = z; q.yaw = yaw; if (q.block) { const b = q.block.src || q.block, d = yaw - s.yaw, c = Math.cos(d), n = Math.sin(d), u = b.x - s.x, v = b.z - s.z; turnRing(q.block, x + u * c - v * n, z + u * n + v * c, d); } } if (P.reindex) P.reindex();
    }

    /** Where what was on or beside a road is after it has been laid again: the same share of the way between the same junctions, as far to the side. */
    function carrier(old, now, T) { return (p, q = {}) => { const h = old.project(p, { max: 30, level: q.level }); if (!h || !T.has(h.link.roadId) || h.d > h.link.half + 6) return null; const l = now.link(h.link.id); if (!l) return null; const a = now.at(l, h.s / h.link.len * l.len), b = old.at(h.link, h.s), e = h.d * h.side; return { x: a.p[0] - a.t[1] * e, z: a.p[1] + a.t[0] * e, turn: Math.atan2(b.t[0] * a.t[1] - b.t[1] * a.t[0], b.t[0] * a.t[0] + b.t[1] * a.t[1]), link: l.id, s: a.s }; }; }

    /** Everything at once. L: the lines by road; on a throw from anybody, back to what was. */
    function swap(L, E, touched, keepPast) {
      const was = { roads: g.roads, lines: new Map(lines), edits: new Map(edits) }, old = RN.of(g), roads = laid(L), [why, now] = check(roads, touched); if (why) return { ok: false, why };
      const box = boxOf(touched.flatMap((id) => { const i = ids.indexOf(id); return [...g.roads[i].line, ...roads[i].line]; }), 12), T = new Set(touched), change = { kind: 'roads', roads: touched, bounds: box, old, now, rev: W.rev + 1, carry: carrier(old, now, T) };
      const set = (r, l, e) => { lines.clear(); for (const [k, v] of l) lines.set(k, v); edits.clear(); for (const [k, v] of e) edits.set(k, v); g.roads = r; g.roadRev = (g.roadRev || 0) + 1; if (old.closed.size) carryShut(old, RN.of(g)); settle(beside(r)); derive(); }, done = [];
      try { set(roads, L, E); for (const c of told.slice()) { done.push(c); c.swap(change); } } catch (e) {
        set(was.roads, was.lines, was.edits); const back = { ...change, old: now, now: old, carry: carrier(now, old, T), undone: true }; for (const c of done.reverse()) try { c.swap(back); } catch (e2) { back.broken = c.name; } W.why = 'put back: ' + (e && e.message || e); return { ok: false, why: W.why, error: e, broken: back.broken };
      }
      W.rev++; if (keepPast) { past.push({ lines: was.lines, edits: was.edits, roads: touched }); if (past.length > 64) past.shift(); } W.why = ''; return { ok: true, change };
    }
    function apply(S) {
      if (!S || S.cancelled) return { ok: false, why: 'it was called off' }; if (S.base !== W.rev || S.id !== latest) return { ok: false, why: 'the roads have changed since' }; if (!S.ok) return { ok: false, why: S.why.all || Object.values(S.why)[0] || 'nothing to change' };
      const L = new Map(lines), E = new Map(edits), touched = []; for (const r in S.want) { const p = S.lines[r]; if (!p && S.want[r]) continue; if (!p && !E.has(r)) continue; touched.push(r); if (p) { L.set(r, p); E.set(r, S.want[r]); } else { L.delete(r); E.delete(r); } } return touched.length ? swap(L, E, touched, true) : { ok: false, why: 'nothing to change' };
    }
    function undo() { const p = past.pop(); return p ? swap(p.lines, p.edits, p.roads, false) : { ok: false, why: 'nothing to take back' }; }
    /** Every road that has been laid again, from the beginning: what to fall back on, and what the small way is measured against. */
    function full() { const want = Object.fromEntries(edits), L = new Map(); try { if (edits.size) { const q = compute(extract(want)); for (const r in q.lines) if (q.lines[r]) L.set(r, q.lines[r]); } } catch (e) { return { ok: false, why: 'the work failed: ' + e.message, error: e }; } const r = swap(L, new Map([...edits].filter(([k]) => L.has(k))), [...edits.keys()].concat(edits.size ? [] : [ids[0]]), false); return r; }
    function refresh() { detail++; derive(); const change = { kind: 'detail', roads: [], bounds: null, rev: W.rev }; try { for (const c of told.slice()) c.swap(change); return { ok: true, change }; } catch (e) { return { ok: false, why: e.message, error: e }; } }

    function hashes() {
      const N = RN.of(g), D = RN.digest, A = g.city && g.city.activity, f2 = (v) => v.toFixed(2); let h = 0; for (let i = 0; i < g.H.length; i += 7) h = Math.imul(h ^ Math.round(g.H[i] * 1000), 16777619) >>> 0;
      return { topology: D(N.links.map((l) => [l.id, l.kind, l.level, l.oneway, N.nodes[l.from].id, N.nodes[l.to].id].join('|')).sort().join('\n')), section: N.hash(), furniture: A ? D([...A.lamps].map(f2).join() + '/' + [...A.parked].map(f2).join() + '/' + A.routes.map((r) => r.line.join(' ')).join()) : '', ground: h.toString(16) };
    }
    function save() { return { v: 1, gen: W.gen, edits: Object.fromEntries(edits) }; }
    /** As it was saved. A road that is no longer there, or can no longer be laid so, stays as generated and is named. */
    function restore(d) { const left = []; if (!d || !d.edits) return left; const want = {}; for (const [r, n] of Object.entries(d.edits)) if (Number.isInteger(n) && n > 0 && !locked(r)) want[r] = n; else left.push(r); if (!Object.keys(want).length) return left; const q = compute(extract(want)), L = new Map(), E = new Map(); for (const r in want) if (q.lines[r]) { L.set(r, q.lines[r]); E.set(r, want[r]); } else left.push(r); if (L.size) { const r = swap(L, E, [...L.keys()], false); if (!r.ok) return Object.keys(d.edits); } return left; }
    if (o.fair && fairFirst(g, o, N0, first, ids, lines, laid, check, beside, settle)) { const again = open(g, { ...o, fair: false }); again.fair = lines.size; return again; }
    derive(); return W;
  }

  /** compute() in the worker that makes the islands; run(input) for stage(). After `ms` without an answer it has failed. here: one that cannot start or does not answer is no reason to do without: it is worked out on the page then. */
  function worker(make, ms = 8000, here = false) { let w = null, n = 0; const wait = new Map(), end = (e) => { for (const f of wait.values()) f[1](e); wait.clear(); if (w) { w.terminate(); w = null; } }; const ask = (input) => new Promise((ok, no) => { if (!w) { w = make(); w.onmessage = ({ data }) => { const f = wait.get(data.id); if (!f) return; wait.delete(data.id); if (data.error) f[1](Error(data.error)); else f[0](data.out); }; w.onerror = (e) => end(Error(e.message || 'the worker stopped')); } const id = ++n, t = setTimeout(() => end(Error('no answer')), ms); wait.set(id, [(v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }]); w.postMessage({ op: 'roadworks', id, input }); }); return here ? (input) => ask(input).catch((e) => { if (input.fail) throw e; return compute(input); }) : ask; }
  return { GEN, draw, stream, key, open, compute, worker, cumOf, along, toWall };
});
