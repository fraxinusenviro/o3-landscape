/* OZONE LANDSCAPE — road detail: what a road of a city has on it and beside it, from the road itself.
 *
 *   const D = OzoneRoadDetail.make({ N (roadnet.js), seed, height(x, z), water(x, z), urban(x, z) 0..1, wall(x, z) m to the nearest, near(x, z, r) something stands there, streams, zones })
 *   D.arms      by link id + ':0' (where it starts) or ':1': { node, link, end, cross, control, zebra, line, turns, … }     D.junctions   by node id
 *   D.corners   the rounded corners: for the wheels (corner()) and the picture (arc()) alike       D.props   what stands there, for cityworks.js to draw and to knock over
 *   D.paint(link) → [{ kind, s0, s1, o0, o1 }] the patches and the damp places        D.phase(link) → [at, ±1] where its dashes are in their beat
 *   D.bays      the parking bays let into the kerb (3.5): { link, side, s0, s1, half, … }, D.spots the places in them { x, z, h, bay }; D.bayOf(link id, side, s) → how far the kerb stands back there, m
 *   D.keeps(x, z, low) whether a thing may stand there: not in the way of one who turns, nor (unless it is low) of one who looks
 *
 * ONE RULE FOR A JUNCTION, asked by the signs, the paint and the traffic (cityactivity.js) alike: of the roads that meet, the pair that goes
 * straightest on among the widest has the way; the others stop, or, off gravel, give way. Where none goes straight on, or two wide roads cross, all stop.
 *
 * IDS AND NUMBERS are of the road, the feature, the side and the place along it (roadworks.js draw): nothing here depends on another road, but
 * at a junction, on those that meet there. A city begun before 2.21 has none of this.
 *
 * What is drawn never decides what is met: a corner is as round to a wheel as to the eye, and what cannot be driven through has the same place in both.
 * No DOM, tested in test/roaddetail.test.js. */
(function (root, factory) { const node = typeof module === 'object' && module.exports, M = factory(node ? require('./roadworks') : root.OzoneRoadWorks); if (node) module.exports = M; else root.OzoneRoadDetail = M; })(typeof self !== 'undefined' ? self : this, function (RW) {
  'use strict';
  const V = 1, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), BACK = 2.65, LANE = 3.2, draw = RW.draw;
  // How things are measured: widths and ways of looking, in metres.
  const TUNE = { corner: [5.5, 4.4, 3.4], zebra: 3, gap: .6, sight: 7, bend: .4, bendOver: 24, board: 12, drop: 1.6, rail: 4, railOff: .75, walk: 2.95, patch: 14, damp: 26, apron: 7 };

  const at = (l, s) => { s = clamp(s, 0, l.len); let i = 1; while (i < l.cum.length - 1 && l.cum[i] < s) i++; const a = l.line[i - 1], b = l.line[i], d = l.cum[i] - l.cum[i - 1] || 1e-9, u = (s - l.cum[i - 1]) / d; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  /** s metres from an end of a link, looking away from it. */
  const from = (l, end, s) => { const p = at(l, end ? l.len - s : s); return end ? [p[0], p[1], -p[2], -p[3]] : p; };
  const turnOf = (a, b) => { const d = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); return Math.abs(d) < .6 ? 'on' : d > 0 ? 'right' : 'left'; };

  /** The rules of every junction of a network: who has the way, where the others wait, who may turn where. */
  function rules(N, urban = () => 1) {
    const arms = {}, junctions = {}; for (const [ni, n] of N.nodes.entries()) {
      const A = []; for (const i of n.links) { const l = N.links[i]; if (l.kind === 'raceway') continue; for (const end of [0, 1]) if ((end ? l.to : l.from) === ni && !A.some((a) => a.link === l && a.end === end)) { const [x, z] = from(l, end, Math.min(12, l.len)), d = Math.hypot(x - n.p[0], z - n.p[1]) || 1; A.push({ id: l.id + ':' + end, node: n.id, link: l, end, u: [(x - n.p[0]) / d, (z - n.p[1]) / d], half: l.half, cls: l.cls, paved: l.surface === 'paved', city: l.kind === 'street', cross: 0, control: 'on', zebra: false, line: null, turns: [], in: !l.oneway || (l.oneway > 0) === !!end, out: !l.oneway || (l.oneway > 0) === !end }); } }
      if (A.length < 2) continue; A.sort((a, b) => Math.atan2(a.u[1], a.u[0]) - Math.atan2(b.u[1], b.u[0]) || (a.id < b.id ? -1 : 1)); const J = { id: n.id, p: n.p, arms: A, main: null, all: false };
      if (A.length > 2) {
        const rank = (a) => a.cls + (a.paved ? 0 : 3), pairs = []; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const c = -(A[i].u[0] * A[j].u[0] + A[i].u[1] * A[j].u[1]); if (c > .55) pairs.push([rank(A[i]) + rank(A[j]) - c * .9, A[i], A[j]]); } pairs.sort((p, q) => p[0] - q[0] || (p[1].id < q[1].id ? -1 : 1));
        const main = pairs[0], other = pairs.find((p) => main && p[1] !== main[1] && p[1] !== main[2] && p[2] !== main[1] && p[2] !== main[2]); if (main) J.main = [main[1], main[2]]; J.all = !main || !!(other && rank(main[1]) < 2 && rank(other[1]) + rank(other[2]) <= rank(main[1]) + rank(main[2]));
        A.forEach((a, i) => { // as far back as the others are wide, and their corners round
          for (const d of [1, A.length - 1]) { const b = A[(i + d) % A.length], c = a.u[0] * b.u[0] + a.u[1] * b.u[1], s = Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]); if (s < .34) { if (c > 0) a.cross = Math.max(a.cross, 14); continue; } a.cross = Math.max(a.cross, (b.half + a.half * c) / s, 0); }
          a.cross = Math.min(a.cross, Math.max(1, a.link.len / 2 - 4)); a.control = J.all ? 'stop' : J.main.includes(a) ? 'on' : a.paved ? 'stop' : 'yield'; a.zebra = a.paved && a.half >= LANE && a.city && !a.link.level && urban(...n.p) > .3;
          if (a.in) for (const b of A) if (b !== a && b.out && (b.link.access.traffic || b.link.access.car)) a.turns.push({ to: b.link.id, turn: turnOf([-a.u[0], -a.u[1]], b.u) });
        });
      }
      junctions[n.id] = J; for (const a of A) arms[a.id] = a;
    }
    return { arms, junctions };
  }

  /* A ROUND CORNER between two kerbs: how far from the road a place is, as if the kerb ran from one road into the other on a curve of r metres. The
   * same numbers, turned round, are the curve's own line, so what is drawn there is what is driven over. */
  const corner = (c, x, z) => { const X = x - c.p[0], Z = z - c.p[1], a = X * c.na[0] + Z * c.na[1] - c.ha, b = X * c.nb[0] + Z * c.nb[1] - c.hb; return a > c.r || b > c.r || a < -.01 || b < -.01 || X * c.ua[0] + Z * c.ua[1] < 0 || X * c.ub[0] + Z * c.ub[1] < 0 ? Infinity : c.r - Math.hypot(c.r - a, c.r - b); };
  /** The box about all that a corner changes: [x0, z0, x1, z1]. */
  function reach(c) { const D = c.na[0] * c.nb[1] - c.na[1] * c.nb[0], X = [], Z = []; for (const a of [0, c.r]) for (const b of [0, c.r]) { const u = c.ha + a, v = c.hb + b; X.push(c.p[0] + (u * c.nb[1] - v * c.na[1]) / D); Z.push(c.p[1] + (v * c.na[0] - u * c.nb[0]) / D); } return [Math.min(...X) - .1, Math.min(...Z) - .1, Math.max(...X) + .1, Math.max(...Z) + .1]; }
  /** The place on the curve e metres from its kerb, t from 0 (on b's kerb) to 1 (on a's). */
  function arc(c, t, e = 0) { const R = c.r - e, f = t * Math.PI / 2, b = c.hb + c.r - R * Math.cos(f), a = c.ha + c.r - R * Math.sin(f), D = c.na[0] * c.nb[1] - c.na[1] * c.nb[0]; return [c.p[0] + (a * c.nb[1] - b * c.na[1]) / D, c.p[1] + (b * c.na[0] - a * c.nb[0]) / D]; }
  /* A PARKING BAY (3.5): the kerb stands back for the length of two to five cars, on a slant at either end. The same shape for the wheels, the feet, the
   * kerb that is drawn and the cars that stand in it. A bay is { p where the street is at its start, u along it, n out from it, half, L its length } */
  const BAY = { deep: 2.5, slant: 2.2, pitch: 6.4, most: 5, walk: 1.6 }, deepAt = (L, a) => BAY.deep * clamp(Math.min(a, L - a) / BAY.slant, 0, 1);
  /** How far a place is from the edge of the bay: less than nothing in it. */
  function bay(b, x, z) {
    const X = x - b.p[0], Z = z - b.p[1], a = X * b.u[0] + Z * b.u[1], o = X * b.n[0] + Z * b.n[1] - b.half; if (o < -3 || a < 0 && o < 0 || a > b.L && o < 0) return Infinity;
    const P = [[0, 0], [BAY.slant, BAY.deep], [b.L - BAY.slant, BAY.deep], [b.L, 0]]; let d = Infinity; for (let i = 1; i < 4; i++) { const [p, q] = [P[i - 1], P[i]], ex = q[0] - p[0], ez = q[1] - p[1], t = clamp(((a - p[0]) * ex + (o - p[1]) * ez) / (ex * ex + ez * ez), 0, 1); d = Math.min(d, Math.hypot(a - p[0] - ex * t, o - p[1] - ez * t)); }
    return o < deepAt(b.L, a) ? -d : d;
  }
  /** The box about all that a bay changes. */
  function bayReach(b) { const X = [], Z = []; for (const a of [-3, b.L + 3]) for (const o of [b.half - 3, b.half + BAY.deep + 3]) { X.push(b.p[0] + b.u[0] * a + b.n[0] * o); Z.push(b.p[1] + b.u[1] * a + b.n[1] * o); } return [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)]; }
  /** Bays wherever a street of the town has room for them: straight there, clear of its junctions, of the walls and of what cannot be moved, on ground that is level enough. free(x, z): nothing stands there that has to stay */
  function bays(N, R, o) {
    const { seed, height, water, urban, wall, free, bare, streams, zones } = o, out = [];
    for (const l of N.links) {
      if (l.kind !== 'street' || l.level || l.surface !== 'paved' || l.half < 3.2 || l.len < 40 || zones.some((q) => q.link === l.id)) continue;
      const A = R.arms[l.id + ':0'], B = R.arms[l.id + ':1'], from0 = (A ? (A.line || A.cross) : 3) + 6, to = l.len - (B ? (B.line || B.cross) : 3) - 6, wet = streams.map((w) => meets(l, w)).filter(Boolean).map((h) => h.s);
      for (const side of [1, -1]) {
        const good = (s) => { const [x, z, dx, dz] = at(l, s), a = at(l, s - 3), b = at(l, s + 3), P = (e) => [x - dz * (l.half + e) * side, z + dx * (l.half + e) * side], far = P(BAY.deep + BAY.walk), mid = P(BAY.deep / 2), y = height(...P(0)); return Math.abs(a[2] * b[3] - a[3] * b[2]) < .015 && !water(...far) && wall(...far) > .2 && wall(...mid) > .2 && urban(x, z) > .25 && bare(...far) > BAY.deep + BAY.walk - .4 && free(...mid) && Math.abs(height(...P(BAY.deep)) - y) < .3 && !wet.some((w) => Math.abs(w - s) < 6); };
        const closeRun = (s0, s1) => { // as many bays in a clear stretch as go in it, with a piece of the walk between them
          let s = s0; for (let k = 0; ; k++) { const n = 2 + Math.floor(draw(seed, l.id, 'bay', side, Math.round(s)) * (BAY.most - 1)), room = Math.floor((s1 - s - 2 * BAY.slant) / BAY.pitch), m = Math.min(n, room); if (m < 2) break; const L = m * BAY.pitch + 2 * BAY.slant, [x, z, dx, dz] = at(l, s), e = at(l, s + L); if (Math.abs((e[0] - x) * dz - (e[1] - z) * dx) > .12) { s += 2; if (k > 400) break; continue; }
            out.push({ id: 'bay:' + l.id + ':' + side + ':' + Math.round(s), bay: true, link: l.id, side, s0: s, s1: s + L, n: [-dz * side, dx * side], u: [dx, dz], p: [x, z], half: l.half, L, cars: m }); s += L + 3 + 6 * draw(seed, l.id, 'bay', side + 3, Math.round(s)); } };
        let run = null; for (let s = from0; s <= to; s++) { if (good(s)) { if (run == null) run = s; } else { if (run != null) closeRun(run, s - 1); run = null; } } if (run != null) closeRun(run, to);
      }
    }
    return out;
  }
  /** The places in a bay, one behind the other, facing the way the traffic on that side goes. */
  const spotsOf = (b) => Array.from({ length: b.cars }, (_, i) => { const a = BAY.slant + (i + .5) * BAY.pitch, o = b.half + BAY.deep / 2 - .02; return { x: b.p[0] + b.u[0] * a + b.n[0] * o, z: b.p[1] + b.u[1] * a + b.n[1] * o, h: Math.atan2(b.u[1] * b.side, b.u[0] * b.side), bay: b, i }; });
  function round(R, wall) {
    const out = [], straight = (a, far) => { for (let s = 2; s <= Math.min(far, a.link.len); s += 2) { const [x, z] = from(a.link, a.end, s), n = a.at; if (Math.abs((x - n[0]) * a.u[1] - (z - n[1]) * a.u[0]) > .16) return false; } return far < a.link.len / 2; };
    for (const J of Object.values(R.junctions)) if (J.arms.length > 2) J.arms.forEach((a, i) => {
      const b = J.arms[(i + 1) % J.arms.length], c = a.u[0] * b.u[0] + a.u[1] * b.u[1], s = a.u[0] * b.u[1] - a.u[1] * b.u[0]; if (s < .64 || !a.paved || !b.paved || !a.city || !b.city || a.link.level || b.link.level) return; const r = TUNE.corner[Math.max(a.cls, b.cls)] ?? 3.4; a.at = b.at = J.p;
      const far = (o, q) => (q.half + r + o.half * c) / s; if (!straight(a, far(a, b) + 1) || !straight(b, far(b, a) + 1)) return; const q = { id: J.id + ':' + a.id + '|' + b.id, p: J.p, ua: a.u, ub: b.u, na: [-a.u[1], a.u[0]], nb: [b.u[1], -b.u[0]], ha: a.half, hb: b.half, r };
      for (const t of [0, .25, .5, .75, 1]) if (wall(...arc(q, t, BACK - .3)) < .25) return; out.push(q); a.cross = Math.max(a.cross, Math.min(far(a, b), a.link.len / 2 - 4)); b.cross = Math.max(b.cross, Math.min(far(b, a), b.link.len / 2 - 4));
    });
    for (const a of Object.values(R.arms)) if (R.junctions[a.node].arms.length > 2) { // no zebra where there is no room for it before the next junction; and between two that all but touch nobody waits: no line, no sign
      const room = a.link.len / 2 - a.cross; if (room < TUNE.gap + TUNE.zebra + 1.5) a.zebra = false; if (room < 1.8 || a.link.len < 13) { a.tight = true; a.zebra = false; } else a.line = a.cross + (a.zebra ? TUNE.gap + TUNE.zebra : 0) + .9; } return out;
  }

  /** Dashes keep their beat from one street to the next where the one only goes on as the other: for each link where it is in it, and which way it runs. */
  function beats(N) {
    const on = (l, end) => { const n = N.nodes[end ? l.to : l.from]; if (n.links.length !== 2) return null; const m = N.links[n.links.find((i) => i !== l.i) ?? -1]; return m && m.cls === l.cls && m.surface === l.surface && m.level === l.level ? [m, m.from === (end ? l.to : l.from) ? 0 : 1] : null; }, out = new Map();
    for (const l of N.links) { if (out.has(l.id)) continue; let q = l, back = 0; const seen = new Set([l.i]); for (;;) { const p = on(q, back); if (!p || seen.has(p[0].i)) break; q = p[0]; back = p[1] ? 0 : 1; seen.add(q.i); } // to the start of the row
      const row = []; let end = back, s = 0; for (;;) { row.push([q, end]); const p = on(q, end ? 0 : 1); if (!p || row.some((r) => r[0] === p[0])) break; q = p[0]; end = p[1]; }
      const a = row[0], z = row[row.length - 1]; if (z[0].id < a[0].id) { row.reverse(); for (const r of row) r[1] = 1 - r[1]; } for (const [m, e] of row) { out.set(m.id, e ? [s + m.len, -1] : [s, 1]); s += m.len; } }
    return out;
  }

  function make(o) {
    const { N, seed = 1, height, water = () => false, urban = () => 1, wall = () => 99, near = () => false, streams = [], zones = [], stays = null } = o, R = rules(N, urban), corners = round(R, wall), beat = beats(N), props = [], left = [], T = TUNE;
    const put = (id, kind, x, z, yaw, extra, more) => { const p = { id, kind, x, z, yaw, h: draw(seed, id, 'h'), extra, road: true, ...more }; props.push(p); return p; }, busy = (x, z, r) => near(x, z, r) || props.some((p) => Math.abs(p.x - x) < r && Math.abs(p.z - z) < r), open = (x, z, r) => !water(x, z) && wall(x, z) > r && gap(x, z) > .15; let gap = gaps(N, corners);

    /* signs: to the right of one who comes up, at the line he waits at */
    for (const a of Object.values(R.arms)) if (a.control !== 'on' && a.in && a.line != null && (a.link.access.traffic || a.link.access.car)) { let done = false; for (const [ds, dn] of [[0, .75], [1.2, .75], [0, 1.3], [-.8, .6], [2.4, .75], [1.2, 1.4], [0, 1.9], [3.6, .75], [2.4, 1.6], [-.8, 1.7], [4.8, .75], [6, .75]]) { const [x, z, dx, dz] = from(a.link, a.end, a.line + ds), hx = -dx, hz = -dz, n = a.half + dn, X = x - hz * n, Z = z + hx * n; if (!open(X, Z, .3) || busy(X, Z, .45)) continue; put('sign:' + a.id, 'sign', X, Z, Math.atan2(hx, -hz), a.control === 'stop' ? 'stop' : 'yield'); done = true; break; } if (!done) left.push('sign:' + a.id); }

    for (const l of N.links) {
      if (l.kind === 'raceway') continue; const off = l.kind === 'street' ? T.walk : T.railOff, A = R.arms[l.id + ':0'], B = R.arms[l.id + ':1'], s0 = A ? A.cross + 6 : 6, s1 = l.len - (B ? B.cross + 6 : 6), town = (s) => urban(...at(l, s)) > .3;
      /* boards on the outside of a bend, for those who come to it either way */
      if (!l.level) for (let s = s0 + 4; s < s1 - 4;) { const a = at(l, s - T.bendOver / 2), b = at(l, s + T.bendOver / 2), t = Math.atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3]); if (Math.abs(t) < T.bend || town(s)) { s += 4; continue; } const side = t > 0 ? -1 : 1, [x, z, dx, dz] = at(l, s), n = (l.half + Math.max(1.5, off)) * side, X = x - dz * n, Z = z + dx * n; for (const way of [1, -1]) { const k = Math.round(s / 4), e = way * .3; if (open(X + dx * e, Z + dz * e, .4) && !near(X, Z, .5)) put('bend:' + l.id + ':' + k + ':' + way, 'chevron', X + dx * e, Z + dz * e, Math.atan2(dx * way, -dz * way), side * way > 0 ? 'left' : 'right'); } s += T.board; }
      /* rails where the ground falls away, or water is near, in runs worth having */
      if (!l.level) for (const side of [1, -1]) { let run = []; const n = l.half + off, end = () => { if (run.length > 2) for (const q of run) put(...q); run = []; }; for (let s = s0; s + T.rail <= s1; s += T.rail) { const a = at(l, s), b = at(l, s + T.rail), P = [a, b].map(([x, z, dx, dz]) => [x - dz * n * side, z + dx * n * side]), m = at(l, s + T.rail / 2), out = (e) => [m[0] - m[3] * (l.half + e) * side, m[1] + m[2] * (l.half + e) * side], y = height(m[0], m[1]), low = Math.min(...[off + 3, off + 6].map((e) => (water(...out(e)) ? y - 9 : height(...out(e))))); const [X, Z] = [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2]; if (y - low < T.drop || !open(X, Z, .8) || near(X, Z, .8) || !open(...P[0], .4) || !open(...P[1], .4)) { end(); continue; } const L = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); run.push(['rail:' + l.id + ':' + side + ':' + Math.round(s / T.rail), 'rail', X, Z, Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]), { l: L, rise: height(...P[1]) - height(...P[0]), face: side }]); } end(); }
      /* and at a bridge, on the way on to it */
      if (l.level) for (const e of [0, 1]) { const n = N.nodes[e ? l.to : l.from]; for (const i of n.links) { const m = N.links[i]; if (m === l || m.level) continue; const end = N.nodes[m.to] === n ? 1 : 0; if (n.links.length > 2) continue; for (const side of [1, -1]) for (let k = 0; k < 2; k++) { const a = from(m, end, .6 + k * T.rail), b = from(m, end, .6 + (k + 1) * T.rail), P = [a, b].map(([x, z, dx, dz], j) => { const n2 = (m.half + (j + k ? off : .1)) * side; return [x - dz * n2, z + dx * n2]; }), X = (P[0][0] + P[1][0]) / 2, Z = (P[0][1] + P[1][1]) / 2; if (m.len < 20 || wall(X, Z) < .8 || near(X, Z, .8)) continue; put('ramp:' + l.id + ':' + e + ':' + side + ':' + k, 'rail', X, Z, Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]), { l: Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), rise: height(...P[1]) - height(...P[0]), face: side }); } } }
      /* a stream that goes under in a pipe: a wall at each mouth of it. The stream itself is left as it runs */
      if (!l.level) for (const [i, w] of streams.entries()) { const h = meets(l, w); if (!h || h.s < 3 || h.s > l.len - 3 || height(h.p[0], h.p[1]) < .6) continue; const [x, z, dx, dz] = at(l, h.s); for (const side of [1, -1]) { const n = (l.half + 1.1) * side, X = x - dz * n, Z = z + dx * n; if (wall(X, Z) > 1.5) put('pipe:' + l.id + ':' + Math.round(h.s) + ':' + side, 'headwall', X, Z, Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI)); } }
    }
    /* where a road is shut: what stands across it, at each end of what is shut */
    for (const [i, q] of zones.entries()) { const l = N.link(q.link); if (!l) continue; for (const [s, way] of [[q.a * l.len, 1], [q.b * l.len, -1]]) { const [x, z, dx, dz] = at(l, s), m = Math.max(2, Math.ceil((2 * l.half + .4) / 2.5)); for (let k = 0; k < m; k++) { const n = -l.half + (k + .5) * 2 * l.half / m; put('shut:' + q.id + ':' + way + ':' + k, 'barrier', x - dz * n, z + dx * n, Math.atan2(dx, -dz) + (way > 0 ? 0 : Math.PI), { l: 2 * l.half / m }); } put('shut:' + q.id + ':' + way + ':s', 'sign', x - dx * way * 2 - dz * (l.half + .7) * way, z - dz * way * 2 + dx * (l.half + .7) * way, Math.atan2(dx * way, -dz * way), 'works');
      for (let k = 0; k < 4; k++) { const n = l.half * (.8 - k * .42) * way; put('shut:' + q.id + ':' + way + ':c' + k, 'cone', x - dx * way * (3 + k * 1.6) - dz * n, z - dz * way * (3 + k * 1.6) + dx * n, 0); } } }

    /* DIGS (3.5): here and there somebody is at work in the street: on a wide one a trench in the lane at the kerb behind barriers, its spoil and its pipe beside it; on
     * any a sign ahead of it and a row of cones that leads round it. In the way of nobody: the traffic's own lane goes by. */
    const digs = []; if (stays) for (const l of N.links) {
      if (l.kind !== 'street' || l.level || l.surface !== 'paved' || l.half < 4.2 || l.len < 78 || zones.some((q) => q.link === l.id) || draw(seed, l.id, 'dig') > (l.half >= 5.6 ? .3 : .13)) continue;
      const A = R.arms[l.id + ':0'], B = R.arms[l.id + ':1'], a = (A && (A.line || A.cross) || 3) + 24, b = l.len - (B && (B.line || B.cross) || 3) - 24, side = draw(seed, l.id, 'dig', 1) < .5 ? 1 : -1, wide = l.half >= 5.6, s = a + (b - a) * draw(seed, l.id, 'dig', 2); if (b < a || urban(...at(l, s)) < .3) continue;
      const P = (u, e) => { const [x, z, dx, dz] = at(l, s + u * side); return [x - dz * (l.half + e) * side, z + dx * (l.half + e) * side, Math.atan2(dz * side, dx * side)]; }, id = 'dig:' + l.id, set = (n, kind, u, e, turn, extra) => { const [x, z, h] = P(u, e); put(id + ':' + n, kind, x, z, h + turn, extra); }; if (near(...P(0, -1), 5) || water(...P(0, 3))) continue;
      const len = wide ? 3.2 + 2.4 * draw(seed, l.id, 'dig', 3) : 1.6; digs.push({ link: l.id, side, s, l: len, w: wide ? .72 : .5, o: (l.half - (wide ? 1.15 : .8)) * side, wide });
      const [sx, sz] = P(-22, .55); if (!near(sx, sz, .7)) set('sign', 'worksign', -22, .55, Math.PI / 2, 'works'); // it looks back at who comes: he drives along +u on this side
      if (wide) { for (let k = 0, m = Math.ceil((2 * len + 1.6) / 2.5); k < m; k++) set('b' + k, 'barrier', -len - .8 + (k + .5) * (2 * len + 1.6) / m, -2.3, Math.PI, { l: (2 * len + 1.6) / m }); set('e0', 'barrier', -len - 1, -1.15, Math.PI / 2, { l: 1.9 }); set('e1', 'barrier', len + 1, -1.15, -Math.PI / 2, { l: 1.9 });
        set('board', 'arrowboard', -len - 3.4, -1.25, Math.PI / 2); set('heap', 'spoil', len + 3, -1.2, 0); set('pipes', 'pipestack', len + 6.6, -1.2, 0); for (let k = 0; k < 5; k++) set('c' + k, 'cone', -len - 5 - k * 1.9, -2.2 + k * .42, 0); for (let k = 0; k < 3; k++) set('d' + k, 'cone', len + 2 + k * 2.6, -2.35, 0); }
      else { for (let k = 0; k < 4; k++) set('c' + k, 'cone', -len - .8 - k * 1.3, -1.3 + k * .32, 0); set('c4', 'cone', len + .6, -1.3, 0); set('t', 'trestle', -len - .5, -.75, Math.PI / 2); set('u', 'trestle', len + .5, -.75, -Math.PI / 2); }
    }
    /* parking bays, where there is room between what stands there already; and how far the edge of the road is with them */
    const lay = stays ? bays(N, R, { seed, bare: gap, height, water, urban, wall, streams, zones, free: (x, z) => !stays(x, z) && !props.some((p) => Math.abs(p.x - x) < 2.2 && Math.abs(p.z - z) < 2.2) }) : [], spots = lay.flatMap(spotsOf), bare = gap, byLink = new Map(); gap = lay.length ? gaps(N, corners, lay) : gap;
    for (const b of lay) { const k = b.link + ':' + b.side; if (!byLink.has(k)) byLink.set(k, []); byLink.get(k).push(b); } const bayOf = (id, side, s) => { for (const b of byLink.get(id + ':' + (side > 0 ? 1 : -1)) || []) if (s > b.s0 && s < b.s1) return deepAt(b.L, s - b.s0); return 0; }, baysOf = (id, side) => byLink.get(id + ':' + (side > 0 ? 1 : -1)) || [];

    /** The road's own marks of age, by the road alone: patches of newer tar, damp where it dips; and the grit a gravel road leaves on a paved one. */
    function paint(l) {
      const out = []; if (l.surface !== 'paved' || l.kind === 'raceway') return out; for (let k = 0, s = 6; s < l.len - 8; k++, s += T.patch) { if (draw(seed, l.id, 'patch', 0, k) > .2) continue; const side = draw(seed, l.id, 'patch', 1, k) < .5 ? -1 : 1, w = .5 + draw(seed, l.id, 'patch', 2, k) * 1.1, m = l.half * (.25 + .4 * draw(seed, l.id, 'patch', 3, k)) * side, u = s + draw(seed, l.id, 'patch', 4, k) * 5; out.push({ kind: 'patch', s0: u, s1: u + 1 + 2.4 * draw(seed, l.id, 'patch', 5, k), o0: m - w, o1: m + w }); }
      if (!l.level) for (let k = 0, s = 13; s < l.len - 13; k++, s += T.damp) { const y = height(...at(l, s)), a = height(...at(l, s - 12)), b = height(...at(l, s + 12)); if (a - y < .12 || b - y < .12 || draw(seed, l.id, 'damp', 0, k) > .7) continue; const side = draw(seed, l.id, 'damp', 1, k) < .5 ? -1 : 1; out.push({ kind: 'damp', s0: s - 1.6, s1: s + 1.6, o0: side > 0 ? l.half - 1.5 : -l.half + .1, o1: side > 0 ? l.half - .1 : -l.half + 1.5 }); }
      for (const end of [0, 1]) { const n = N.nodes[end ? l.to : l.from], G = n.links.map((i) => N.links[i]).filter((m) => m.surface !== 'paved' && m.kind !== 'raceway'); if (!G.length) continue; for (let k = 0; k < 9; k++) { const s = T.apron * draw(seed, l.id, 'grit', end, k), m = (draw(seed, l.id, 'grit', end + 2, k) * 2 - 1) * (l.half - .8), w = .35 + .5 * draw(seed, l.id, 'grit', end + 4, k), a = end ? l.len - s - 2 * w : s; if (a > 0 && a + 2 * w < l.len) out.push({ kind: 'grit', s0: a, s1: a + 2 * w, o0: m - w, o1: m + w }); } }
      for (const side of [1, -1]) for (const b of baysOf(l.id, side)) { // the lines of a bay: between the cars, and along its mouth
        const put = (kind, s0, s1, o0, o1) => out.push({ kind, s0, s1, o0: side > 0 ? o0 : -o1, o1: side > 0 ? o1 : -o0 }); for (let i = 0; i <= b.cars; i++) { const s = b.s0 + BAY.slant + i * BAY.pitch; put('white', s - .05, s + .05, l.half + .1, l.half + BAY.deep - .2); if (i < b.cars) for (const k of [0, 1]) put('white', s + .3 + k * 3.3, s + 2.9 + k * 3.3, l.half - .02, l.half + .08); }
        if (b.cars > 2 && draw(seed, b.id, 'blue') < .3) { const s = b.s0 + BAY.slant + .55, o = l.half + .45; put('blue', s, s + 1.6, o, o + 1.6); put('white', s + .7, s + .8, o + .35, o + 1.25); put('white', s + .35, s + 1.25, o + .75, o + .85); } }
      return out;
    }
    /* what may stand by a junction */
    const cells = new Map(), CB = 32; for (const J of Object.values(R.junctions)) if (J.arms.length > 2) { const far = 8 + Math.max(...J.arms.map((a) => a.cross + T.sight)); for (let i = Math.floor((J.p[0] - far) / CB); i <= Math.floor((J.p[0] + far) / CB); i++) for (let j = Math.floor((J.p[1] - far) / CB); j <= Math.floor((J.p[1] + far) / CB); j++) { const k = i + '/' + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(J); } }
    function keeps(x, z, low) { if (gap(x, z) < .05) return false; for (const J of cells.get(Math.floor(x / CB) + '/' + Math.floor(z / CB)) || []) for (const a of J.arms) { const X = x - J.p[0], Z = z - J.p[1], s = X * a.u[0] + Z * a.u[1], n = Math.abs(X * a.u[1] - Z * a.u[0]); if (s > 0 && s < a.cross + (low ? 1.2 : T.sight) && n < a.half + (low ? 1 : 2.4)) return low ? n > a.half + .3 && s > a.cross - 1 || s > a.cross + 1.2 : false; } return true; }
    /** One parked at the kerb: not where another turns, waits or looks. */
    function parks(x, z) { for (const J of cells.get(Math.floor(x / CB) + '/' + Math.floor(z / CB)) || []) for (const a of J.arms) { const X = x - J.p[0], Z = z - J.p[1], s = X * a.u[0] + Z * a.u[1]; if (s > 0 && s < (a.line || a.cross) + 5 && Math.abs(X * a.u[1] - Z * a.u[0]) < a.half + .6) return false; } if (digs.some((d) => { const [X, Z] = at(N.link(d.link), d.s); return Math.hypot(X - x, Z - z) < d.l + 14 && (() => { const [, , dx, dz] = at(N.link(d.link), d.s); return ((x - X) * -dz + (z - Z) * dx) * d.side > 0; })(); })) return false; return !zones.some((q) => { const l = N.link(q.link), h = l && N.project([x, z], { max: 12 }); return h && h.link === l && h.s > q.a * l.len - 6 && h.s < q.b * l.len + 6; }); }
    return { v: V, seed, N, arms: R.arms, junctions: R.junctions, corners, props, left, paint, keeps, parks, gap, bare, bays: lay, spots, bayOf, baysOf, zones, phase: (l) => beat.get(l.id) || [0, 1], digs, arm: (id, end) => R.arms[id + ':' + (end ? 1 : 0)] || null, digest: () => ({ topology: digest(Object.values(R.arms).map((a) => [a.id, a.control, a.turns.map((t) => t.to + t.turn).join()].join('|'))), marking: digest(N.links.map((l) => l.id + JSON.stringify(paint(l)))), furniture: digest(props.map((p) => [p.id, p.kind, p.x.toFixed(2), p.z.toFixed(2), p.yaw.toFixed(3), typeof p.extra === 'string' ? p.extra : ''].join('|'))) }) };
  }
  const digest = (L) => RW.key(L.sort().join('\n')).toString(16);
  /** How far a place is from the edge of the nearest road, its corners round. */
  function gaps(N, corners, lay = []) {
    const CB = 40, m = new Map(), add = (x0, z0, x1, z1, v) => { for (let i = Math.floor(x0 / CB); i <= Math.floor(x1 / CB); i++) for (let j = Math.floor(z0 / CB); j <= Math.floor(z1 / CB); j++) { const k = i * 100003 + j; if (!m.has(k)) m.set(k, []); m.get(k).push(v); } };
    for (const l of N.links) for (let i = 1; i < l.line.length; i++) { const [a, b] = [l.line[i - 1], l.line[i]], p = l.half + 12; add(Math.min(a[0], b[0]) - p, Math.min(a[1], b[1]) - p, Math.max(a[0], b[0]) + p, Math.max(a[1], b[1]) + p, [a, b, l.half]); } for (const c of corners) { const q = arc(c, .5), r = c.r + 8; add(q[0] - r, q[1] - r, q[0] + r, q[1] + r, c); } for (const b of lay) add(...bayReach(b), b);
    return (x, z) => { let d = 12; for (const s of m.get(Math.floor(x / CB) * 100003 + Math.floor(z / CB)) || []) { if (s.r) { d = Math.min(d, corner(s, x, z)); continue; } if (s.bay) { d = Math.min(d, bay(s, x, z)); continue; } const [a, b, h] = s, dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - h); } return d; };
  }
  /** Do two parked cars [x, z, heading] stand in one another? */
  const CAR = [2.95, 1.12], meet = (x, z, h, q) => { const dx = q[0] - x, dz = q[1] - z; if (dx * dx + dz * dz > 40) return false; const c = Math.cos(h - q[2]), s = Math.abs(Math.sin(h - q[2])), R = [CAR[0] * Math.abs(c) + CAR[1] * s, CAR[0] * s + CAR[1] * Math.abs(c)]; for (const a of [h, q[2]]) { const u = Math.cos(a), v = Math.sin(a); if (Math.abs(dx * u + dz * v) > CAR[0] + R[0] || Math.abs(dz * u - dx * v) > CAR[1] + R[1]) return false; } return true; };
  function meets(l, w) { for (let i = 1; i < l.line.length; i++) { const [p, q] = [l.line[i - 1], l.line[i]], dx = q[0] - p[0], dz = q[1] - p[1], ex = w[2] - w[0], ez = w[3] - w[1], D = dx * ez - dz * ex; if (Math.abs(D) < .3 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) continue; const t = ((w[0] - p[0]) * ez - (w[1] - p[1]) * ex) / D, u = ((w[0] - p[0]) * dz - (w[1] - p[1]) * dx) / D; if (t >= 0 && t <= 1 && u >= 0 && u < 1) return { s: l.cum[i - 1] + (l.cum[i] - l.cum[i - 1]) * t, p: [p[0] + dx * t, p[1] + dz * t] }; } return null; }

  /** That of a city: of its ground, its houses and what stands on its streets already (cityworks.js); put in its place. base: what stood there without it. */
  function install(g, o = {}) {
    const N = o.N, P = g.city.works, h2 = g.span / 2, cell = g.cell, n = g.n, k = (x, z) => clamp(Math.round((z + h2) / cell), 0, n - 1) * n + clamp(Math.round((x + h2) / cell), 0, n - 1);
    const height = (x, z) => { const u = clamp((x + h2) / cell, 0, n - 1.001), v = clamp((z + h2) / cell, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * n + i; return (g.H[q] * (1 - a) + g.H[q + 1] * a) * (1 - b) + (g.H[q + n] * (1 - a) + g.H[q + n + 1] * a) * b; };
    const grid = (L, r, CB) => { const m = new Map(); for (const b of L) { const R = r(b); for (let i = Math.floor((b.x - R) / CB); i <= Math.floor((b.x + R) / CB); i++) for (let j = Math.floor((b.z - R) / CB); j <= Math.floor((b.z + R) / CB); j++) { const q = i * 100003 + j; if (!m.has(q)) m.set(q, []); m.get(q).push(b); } } return (x, z) => m.get(Math.floor(x / CB) * 100003 + Math.floor(z / CB)) || []; };
    const homes = o.homes || grid(g.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w || 12, d: b.depth || 12, a: b.angle || 0 })), (b) => Math.hypot(b.w, b.d) / 2 + 6, 40), wall = (x, z) => { let d = 6; for (const b of homes(x, z)) d = Math.min(d, RW.toWall(x, z, b)); return d; };
    const A = g.city.activity, base = P ? P.base || (P.base = { props: P.props.slice(), blocks: P.blocks.slice() }) : { props: [], blocks: [] }, mine = (q) => q.kind === 'sign' && (q.extra === 'stop' || q.extra === 'yield') && !q.road, SLIGHT = new Set(['bin', 'recycle', 'hydrant', 'news', 'mail', 'sign', 'litter']), LOW = new Set(['bin', 'recycle', 'hydrant', 'news', 'mail', 'bollards', 'bikes', 'sign', 'bench', 'wheelies', 'drums']), HIGH = new Set(['cabinet', 'planter', 'menu', 'pallets', 'container', 'dumpster', 'billboard', 'shelter', 'sculpture', 'artboard', 'lightbox', 'column', 'pylon', 'giantpole']); // what lives there, or was only dropped, stays
    const stands = base.props.filter((q) => !mine(q)).concat(P ? [].concat(...P.poles) : []), lamps = []; for (let i = 0; i < A.lamps.length; i += 3) lamps.push({ x: A.lamps[i], z: A.lamps[i + 1] }); const things = grid(stands.concat(lamps), () => 4, 16), near = (x, z, r) => things(x, z).some((q) => Math.abs(q.x - x) < r && Math.abs(q.z - z) < r && Math.hypot(q.x - x, q.z - z) < r);
    const streams = []; for (const i of g.streams || []) { const j = g.next && g.next[i]; if (j >= 0) streams.push([i % n * cell - h2, Math.floor(i / n) * cell - h2, j % n * cell - h2, Math.floor(j / n) * cell - h2]); }
    /** What a parking bay has to go round: lamps, poles, shelters and the like, those who sit there, and where a bus stops. */
    function keepsOut() { const L = stands.filter((q) => !SLIGHT.has(q.kind)).concat(lamps, P && P.residents || []).map((q) => ({ x: q.x, z: q.z, r: q.kind === 'shelter' ? 9 : q.kind === 'works' ? 7 : HIGH.has(q.kind) || LOW.has(q.kind) ? 1.9 : 2.2 }));
      for (const r of A.routes || []) { const cum = [0]; for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + Math.hypot(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1])); for (const s of r.stops || []) { const [x, z] = at({ line: r.line, cum, len: cum[cum.length - 1] }, s); L.push({ x, z, r: 15 }); } } const g2 = grid(L, (q) => q.r + 1, 24); return (x, z) => g2(x, z).some((q) => Math.hypot(q.x - x, q.z - z) < q.r); }
    const D = make({ N, seed: o.seed, height, water: (x, z) => !!(g.sea ? g.sea[k(x, z)] : !g.biome[k(x, z)]) || !!g.lake[k(x, z)], urban: o.urban || (() => 1), wall, near, streams, zones: o.zones || [], stays: o.bays === false ? null : keepsOut() }); D.homes = homes;
    if (P) { // what was knocked over stays so
      const was = new Map((g.city.detail ? g.city.detail.props : []).map((q) => [q.id, q])); D.props = D.props.map((q) => { const w = was.get(q.id); return w && w.kind === q.kind && w.x === q.x && w.z === q.z && w.yaw === q.yaw ? w : q; });
      const kept = base.props.filter((q) => !mine(q) && (!LOW.has(q.kind) && !HIGH.has(q.kind) || D.keeps(q.x, q.z, LOW.has(q.kind)))), gone = new Set(base.props.filter((q) => q.block && !kept.includes(q)).map((q) => q.block)), set = (L, v) => { L.length = 0; for (const q of v) L.push(q); }; D.cleared = base.props.length - kept.length; set(P.props, kept.concat(D.props)); set(P.blocks, base.blocks.filter((b) => !gone.has(b)).concat(D.props.map((q) => q.block || (P.stand ? P.stand(q) : null)).filter(Boolean))); P.reindex();
    }
    /* THE PARKED CARS (3.5) keep their places in the list, by which they are known if they have been hit. One at the kerb goes into the nearest free place of a
     * bay; where a street has none, it stays at the kerb if the street is wide enough for the traffic to go by, and is put out of the world if not, or if it
     * would stand in another. What a car can be is at most 5.9 m by 2.4. */
    const FAR_ = 1e7, pk = A.parked = Float32Array.from(A.parked), cells = new Map(), key_ = (x, z) => Math.floor(x / 8) * 100003 + Math.floor(z / 8), clear = (x, z, h) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of cells.get(key_(x + i * 8, z + j * 8)) || []) if (meet(x, z, h, q)) return false; return true; }, take = (x, z, h) => { const k = key_(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z, h]); };
    const spots = grid(D.spots, () => 34, 34), full = new Set(), wide = (x, z) => { const h = N.project([x, z], { max: 12 }); return !!h && h.link.half >= 5.6; }; let moved = 0;
    for (let i = 0; i < pk.length; i += 4) { const x = pk[i], z = pk[i + 1]; let h = pk[i + 2], X = x, Z = z, ok = true;
      if (D.bare(x, z) < .6) { let best = null, bd = 34; for (const q of spots(x, z)) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd && !full.has(q)) { bd = d; best = q; } } if (best) { full.add(best); X = best.x; Z = best.z; h = best.h; } else ok = D.parks(x, z) && D.bare(x, z) < -.5 && wide(x, z) && D.gap(x, z) > -1.3; } else ok = D.gap(x, z) > 1.3;
      if (ok && clear(X, Z, h)) { take(X, Z, h); pk[i] = X; pk[i + 1] = Z; pk[i + 2] = h; } else { pk[i] = pk[i + 1] = FAR_; moved++; } }
    D.unparked = moved; D.inBays = full.size; return (g.city.detail = D);
  }
  return { V, TUNE, BAY, rules, make, install, corner, reach, arc, bay, bayReach, deepAt, meet, beats, from, at, turnOf, draw };
});
