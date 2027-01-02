/* OZONE Coastal Systems: what the waves build of what they took (coastforms.js).
 *
 * THE LINE. Waves draw a loose shore out into long curves held between the points that will not move. That curve is found
 * by rolling a disc of open water along the drowned coast: what it cannot reach lies behind the line, where it touches is a
 * headland, and where it hangs free between two touches is a SPAN, a bay waiting to be closed.
 *
 * THE BUDGET. Each span is offered sand: what the sea cut from the land near it, most of it carried the way the waves drive
 * it along the shore, what the river brings, and what the rising sea swept in off the shelf. Against that stands what a
 * barrier there would take, measured on its own sections over the real depth. Enough, and the bay is closed and the rest
 * goes into width and dunes. Short of it, a SPIT stands as far out from the updrift end as the sand goes. Far short, or
 * in a narrow cove, the sand lies at the head as a POCKET BEACH, on a tighter line of its own.
 *
 * THE FORMS follow from the line: a beach to the waves' own section, a berm as high as they run up, dune ridges behind it by
 * how much sand there is and the wind, bars in front with rips through them; an inlet where a closed bay's tide must get
 * out, at the downdrift end, with a delta each side and the hooks of its earlier places behind it; behind, mud and then a marsh
 * as high as the tide, cut by creeks that branch; and sand in the lee of an island, out as far as the shelter reaches.
 *
 * Heights are in metres from mean sea level. L (coastgeology.js) has its H raised in place. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves')); else root.OzoneCoastForms = factory(root.OzoneCoastKit, root.OzoneCoastWaves); })(typeof self !== 'undefined' ? self : this, function (K, W) {
  'use strict';
  const { clamp, lerp, sm } = K;

  /** The disc's line: q, metres seaward of it at every node (landward: negative), and the open water it was rolled from. */
  function roll(land, n, cell, R) {
    // The map is set in a wider one: its sides mirrored, and open sea below, so that a disc wider than the map has room.
    const px = Math.ceil(Math.min(R * .6, n * cell * .5) / cell), pz = Math.ceil(R * 1.15 / cell), w = n + 2 * px, h = n + pz, N = n * n, wide = new Uint8Array(w * h), fold = (i) => (i < 0 ? -i : i >= n ? 2 * (n - 1) - i : i);
    for (let j = 0; j < n; j++) for (let i = 0; i < w; i++) wide[j * w + i] = land[j * n + fold(i - px)];
    const D = K.distance(wide, w, h).d, open = new Uint8Array(w * h); for (let k = 0; k < w * h; k++) open[k] = D[k] * cell > R ? 1 : 0;
    const g = K.groups(open, w, h), ok = new Set(); for (let i = 0; i < w; i++) ok.add(g.id[(h - 1) * w + i]); ok.delete(0); for (let k = 0; k < w * h; k++) if (open[k] && !ok.has(g.id[k])) open[k] = 0;
    const C = K.distance(open, w, h).d, q = new Float32Array(N), d1 = new Float32Array(N); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * w + i + px; q[j * n + i] = clamp(R - C[k] * cell, -1e5, 1e5); d1[j * n + i] = D[k]; } return { q: K.blur(q, n, 1, 2), d1 };
  }
  /** The longest line along which q passes 0, in metres, west to east, a point every `step` m: { x, z, a (m along) }. */
  function trace(G, q, step) {
    const all = K.contours(q, G.n, 0).map((l) => l.map(([i, j]) => [i * G.cell - G.half, j * G.cell - G.half])); return all.filter((l) => K.lengthOf(l) > step * 6).map((l) => {
      let L = K.smooth(l, 2); const closed = Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < G.cell * 2; if (!closed && L[0][0] > L[L.length - 1][0]) L = L.reverse();
      const o = [L[0]]; let need = step; for (let i = 1; i < L.length; i++) { let [ax, az] = L[i - 1]; const [bx, bz] = L[i]; let d = Math.hypot(bx - ax, bz - az); while (d >= need) { const t = need / d; ax += (bx - ax) * t; az += (bz - az) * t; o.push([ax, az]); d -= need; need = step; } need -= d; }
      return { pts: o, closed, len: o.length * step }; }).filter((l) => l.pts.length > 4).sort((a, b) => b.len - a.len);
  }

  function build(s, L, E, T, trains) {
    const { G, H, rock, till, hard, gran } = L, { n, cell, half } = G, N = n * n, step = cell, A2 = cell * cell, R = K.rng(s.seed * 13 + 5), nz = K.noise2(s.seed + 51), nb = K.noise2(s.seed + 52), nc = K.noise2(s.seed + 53), at = (F) => K.sampler(G, F);
    const H1 = H.slice(), sand = new Float32Array(N), coarse = new Float32Array(N), peat = new Float32Array(N), dune = new Float32Array(N), marsh = new Float32Array(N), muddy = new Float32Array(N), back = new Uint8Array(N);
    const key = (x, z) => clamp(Math.round((z + half) / cell), 0, n - 1) * n + clamp(Math.round((x + half) / cell), 0, n - 1);
    // The land that holds the line: all but rocks and small islands.
    const dry = new Uint8Array(N); for (let k = 0; k < N; k++) dry[k] = H[k] > .15 ? 1 : 0; { const g = K.groups(dry, n); for (let k = 0; k < N; k++) if (dry[k] && g.size[g.id[k]] * A2 < 220000) dry[k] = 0; }
    const F = W.field(H, n, cell, 0, trains), big = roll(dry, n, cell, s.sweep), tight = roll(dry, n, cell, clamp(s.sweep * .07, 110, 260)), line = trace(G, big.q, step)[0]; if (!line) return null;
    const hsAt = at(F.hs), thAt = at(F.th), bedAt = at(H1), landAt = at(big.d1), hsOff = trains[0].height;
    /* One point of a line: where it is, its seaward normal, the waves there, and what is to be built (set below). */
    const pointsOf = (l, q, own) => { const qa = at(q); return l.pts.map(([x, z], i) => { let nx = qa(x + cell, z) - qa(x - cell, z), nz_ = qa(x, z + cell) - qa(x, z - cell); const m = Math.hypot(nx, nz_) || 1; nx /= m; nz_ /= m; const ox = x + nx * 60, oz = z + nz_ * 60, hs = hsAt(ox, oz), th = thAt(ox, oz), on = Math.atan2(-nx, nz_); let al = th - on; while (al > Math.PI) al -= 2 * Math.PI; while (al < -Math.PI) al += 2 * Math.PI;
      const q_ = Math.abs(al) > 1.5 ? 0 : hs ** 2.5 * Math.sin(2 * al); return { x, z, nx, nz: nz_, a: i * step, land: landAt(x, z) * cell, bed: bedAt(x, z), hs, angle: al, drift: q_, line: own, b: 0, wide: 0, dune: 0, grain: 0, mud: 0, span: null }; }); };
    const P = pointsOf(line, big.q, 0); { const r = Math.round(250 / step), d = P.map((p) => p.drift); P.forEach((p, i) => { let t = 0, c = 0; for (let q = Math.max(0, i - r); q <= Math.min(P.length - 1, i + r); q++) { t += d[q]; c++; } p.drift = t / c; }); }
    // Spans: runs of the line that hang clear of the land over water.
    const spans = []; { let a = -1; const free = P.map((p) => p.land > cell * 1.7 && p.bed < .1); for (let i = 1; i < free.length - 1; i++) if (!free[i] && free[i - 1]) { let j = i; while (j < free.length && !free[j]) j++; if ((j - i) * step < 90 && j < free.length) for (let q = i; q < j; q++) free[q] = true; }
      for (let i = 0; i <= free.length; i++) { if (i < free.length && free[i]) { if (a < 0) a = i; } else if (a >= 0) { if ((i - a) * step >= 55) spans.push({ a, b: i - 1, len: (i - a) * step }); a = -1; } } }
    // What each column of coast set free, carried to the spans: most of it the way the drift goes.
    const mean = P.reduce((t, p) => t + p.drift, 0) / P.length, dir = s.drift ? Math.sign(s.drift) : mean >= 0 ? 1 : -1;
    for (const q of spans) { q.x0 = P[q.a].x; q.x1 = P[q.b].x; q.mid = (q.x0 + q.x1) / 2; q.sand = 0; q.stone = 0; let d = 0; for (let i = q.a; i <= q.b; i++) d += P[i].drift; q.dir = s.drift ? dir : Math.abs(d) > .02 * (q.b - q.a + 1) ? Math.sign(d) : dir; q.river = L.rivers.find((r) => r.x > q.x0 - 150 && r.x < q.x1 + 150) || null; }
    let lost = 0; for (let i = 0; i < n; i++) { if (!E.sand[i] && !E.stone[i]) continue; const x = i * cell - half; let t = 0; const w = spans.map((q) => { const d = x < q.x0 ? q.x0 - x : x > q.x1 ? x - q.x1 : 0, along = (q.mid - x) * dir >= 0 || !d ? 1 : .3, v = along * Math.exp(-d / 1500); t += v; return v; }); const keep = t / (t + .35); spans.forEach((q, j) => { const f = w[j] / (t || 1) * keep; q.sand += E.sand[i] * f; q.stone += E.stone[i] * f; }); lost += E.sand[i] * (1 - keep); }
    for (const q of spans) { q.cut = q.sand; { let g = 0; for (let i = q.a; i <= q.b; i++) { const k = key(P[i].x + P[i].nx * 150, P[i].z + P[i].nz * 150); g += .85 * gran[k] * (1 - clamp(till[k] / 3, 0, 1)); } q.shelfSand = s.shelfSand * q.len * Math.min(1.2, s.years / 3000) * (1 - g / (q.b - q.a + 1)); } /* bare granite has no sand lying off it */ q.riverSand = q.river ? 70 * s.years : 0; q.sand = (q.sand + q.shelfSand + q.riverSand) * s.sand; q.stone *= s.sand; }

    /* THE SECTION across a beach: y metres landward of the line (seaward: negative), at a point p. → height. */
    const hw = T.mhw, run = .55 + .3 * hsOff, big_ = T.range > 6 ? 1 : 0;
    const slopeOf = (p) => lerp(lerp(.055, .13, p.grain), .0065 + .02 / (1 + T.range), p.mud), bermOf = (p) => lerp(T.hat + run * lerp(.75, 1.25, p.grain) * clamp(p.hs / (.55 * hsOff), .45, 1.2), hw + .05, p.mud);
    function section(y, p, a) {
      const b = p.b; if (b <= 0) return -99; return shape(y - (1 - b) * 85, p, a, p.wide * Math.min(1, b * 1.3)) - (1 - b) ** 5 * 40; }
    function shape(y, p, a, wide) {
      const tb = slopeOf(p), berm = bermOf(p), Ad = lerp(lerp(.105, .19, p.grain), .07, p.mud);
      if (y < 0) { const d = -y; let e = -Math.min(tb * d, Ad * d ** .667 + (p.mud > .5 ? .004 * d : 0)); if (d > 300) e -= (d - 300) * .03;
        if (T.range > 5) e = -Math.min(tb * .32 * d, Ad * d ** .667) - Math.max(0, d - 700) * .022; // a great tide wears the foreshore down flat
        return e; }
      const yb = berm / tb; if (y < yb) { const t = y / yb; return berm * (1 - (1 - t) ** 1.25); }
      let e = berm - Math.min(.45, (y - yb) * .009) + .12 * nz(a / 60, y / 18);
      if (p.dune > .3) { // ridges, each further back older, lower and less regular
        const gap = 44 + 14 * nb(a / 900, 3), base = Math.max(hw + .45, berm - .75); let top = -9;
        for (let i = 0; i < 7; i++) { const c = yb + 24 + i * gap * (1 + .05 * i) + 9 * nz(a / 240, i * 7.3) + 4 * nb(a / 70, i * 3.1), w = 11.5 + 2 * i * .6 + 3 * nb(a / 130, i * 9.7 + 2); if (c > wide - 12) break; const hole = i < 2 ? 1 - .8 * sm(.42, .62, nc(a / 115, i * 2 + 11)) * (i ? .6 : 1) : 1, h = p.dune * [1, .82, .66, .52, .42, .34, .28][i] * (.78 + .5 * nb(a / 190, i * 5.5)) * hole, v = (y - c) / (y < c ? w : w * .85); top = Math.max(top, base + h * Math.exp(-v * v)); }
        if (y > yb + 12) e = Math.max(Math.min(e, lerp(e, base + .12 * nz(a / 45, y / 25), sm(yb + 12, yb + 40, y))), top); else e = Math.max(e, top); }
      const edge = wide + 16 * nb(a / 85, 41) + 9 * nz(a / 31, 42); if (y > edge - 45) { const over = hw + .05; if (y <= edge) e = lerp(e, Math.min(e, over), sm(edge - 45, edge, y)); else e = Math.min(e, over) - (y - edge) * .035; }
      return e;
    }
    /** What a stretch of line would take to build as its points now stand (m³), and a run of it that `amount` would build. */
    const volumeAt = (p) => { let v = 0; for (let y = -460; y < p.wide + 40; y += 10) { const e = section(y, p, p.a), h = bedAt(p.x - p.nx * y, p.z - p.nz * y); if (e > h) v += (e - h) * 10; } return v; };
    const volume = (i0, i1, pts) => { let v = 0; for (let i = i0; i <= i1; i += 4) v += volumeAt((pts || P)[i]); return v * step * 4; };

    /* -------------------------------------------------------------------------------- what each span comes to */
    const lines = [P]; let Q = null; const inlets = [], hooks = [];
    const wind = clamp(s.wind, 0, 2);
    for (const q of spans) {
      q.grain = clamp((q.stone / Math.max(1, q.sand + q.stone)) * 2.1 + s.coarse, 0, 1); q.mud = s.mud; const w0 = q.len < 500 ? 75 : 150 + 50 * R();
      const set = (k) => { for (let i = q.a; i <= q.b; i++) { const p = P[i], a = p.a; p.span = q; p.b = 1; p.grain = q.grain * .85 + .15 * nz(a / 300, 5); p.mud = q.mud; p.wide = w0 * k * (1 + .3 * nb(a / 420, 8)) + (q.dir * (i - (q.a + q.b) / 2) / (q.b - q.a) > .18 ? 45 * k : 0); p.dune = Math.max(0, (1 - p.grain * 1.1) * (1 - p.mud * 1.4)) * wind * clamp(p.hs / hsOff * 1.6, .3, 1.1) * (2.6 + 1.9 * Math.min(2, k) + 1.3 * nz(a / 330, 15)) * (q.len < 300 ? .45 : 1); } };
      set(1); q.need = volume(q.a, q.b); q.share = (q.sand + q.stone) / Math.max(1, q.need); q.deep = 0; for (let i = q.a; i <= q.b; i++) q.deep = Math.max(q.deep, -P[i].bed);
      // How far back from the line the bay goes: a shallow bight is filled to the land, a deep one closed across.
      const bay = (i) => { const p = P[i]; for (let d = 20; d < 2600; d += 20) if (bedAt(p.x - p.nx * d, p.z - p.nz * d) > .2) return d; return 2600; }; q.reach = Math.max(bay((q.a + q.b) >> 1), bay((q.a * 2 + q.b) / 3 | 0), bay((q.a + q.b * 2) / 3 | 0));
      q.kind = q.reach < 130 ? 'beach' : q.share >= .95 ? 'barrier' : q.share < .24 || q.len < 420 ? 'pocket' : 'spit';
      if (q.kind === 'barrier' || q.kind === 'beach') { let lo = .55, hi = 2.3; if (q.share < 1) { lo = .3; hi = 1; } for (let t = 0; t < 6; t++) { const m = (lo + hi) / 2; set(m); if (volume(q.a, q.b) > q.sand + q.stone) hi = m; else lo = m; } set(lo); q.k = lo; }
      if (q.kind === 'beach') for (let i = q.a; i <= q.b; i++) P[i].wide = Math.max(60, Math.min(P[i].wide, 150));
      if (q.kind === 'spit') { const from = q.dir > 0 ? q.a : q.b, to = q.dir > 0 ? q.b : q.a; let v = 0, i = from; for (; i !== to; i += q.dir) { v += volumeAt(P[i]) * step; if (v > q.sand + q.stone) break; } q.tip = i; q.f = Math.abs(i - from) * step / q.len; for (let j = from; ; j += q.dir) { const past = (j - i) * q.dir * step; if (past > -140) P[j].b = clamp(-past / 140, 0, 1) ** .6; if (j === to) break; } }
      if (q.kind === 'pocket') for (let i = q.a; i <= q.b; i++) { P[i].b = 0; P[i].open = true; }
      if (q.kind === 'pocket' || q.kind === 'spit') Q = Q || trace(G, tight.q, step);
    }
    // Where the line lies on the land: a strand at a bluff's foot as wide as what falls from it allows, next to none on rock.
    P.forEach((p) => { if (p.span) return; const k = key(p.x - p.nx * cell * 2, p.z - p.nz * cell * 2), soft = clamp(till[k] / 3, 0, 1), sup = clamp((E.sand[k % n] + E.stone[k % n]) / 2500, 0, 1); p.grain = clamp(.65 + s.coarse * .4 - .5 * s.mud - (s.sand > 1.4 ? .25 : 0), 0, 1); p.mud = s.mud; p.wide = 60; p.b = clamp(soft * (.35 + .4 * sup) + (1 - hard[k]) * .2 + s.mud * .5, 0, .85) * (gran[k] > .5 && soft < .3 ? .25 : 1); });
    for (let t = 0; t < 2; t++) { const r = Math.round(70 / step), b = P.map((p) => p.b); P.forEach((p, i) => { if (p.span) return; let v = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(P.length - 1, i + r); j++) { v += P[j].open ? .2 : b[j]; c++; } p.b = v / c; }); }
    // Those strands have only what the drift left along the way and a share of the shelf's sand.
    const loose = { sand: lost * s.sand, stone: 0 }; { const free = P.filter((p) => !p.span && p.b > 0); for (const p of free) { const k = key(p.x, p.z); p.purse = loose; loose.sand += .25 * s.shelfSand * s.sand * Math.min(1.2, s.years / 3000) * (1 - .9 * gran[k]) * step; } }
    // The tighter line: beaches at the heads of the coves, and inside a bay only part closed.
    if (Q) for (const l of Q) { const pts = pointsOf(l, tight.q, 1); let any = 0; for (const p of pts) { let near = null; let inside = at(big.q)(p.x, p.z) < -25; if (inside) { let b = null, bd = Infinity; for (const o of P) { const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2; if (d < bd) { bd = d; b = o; } } if (b.span && b.span.kind === 'barrier') inside = false; } if (inside) for (const q of spans) if ((q.kind === 'pocket' || q.kind === 'spit') && p.x > q.x0 - 200 && p.x < q.x1 + 200 && (!near || Math.abs(p.x - q.mid) < Math.abs(p.x - near.mid))) near = q; if (!near) { p.b = -1; continue; } any++; p.near = near; const open = clamp(p.hs / (hsOff * .35), 0, 1); p.grain = clamp(near.grain + .25 * (1 - open) * 0 + (near.kind === 'pocket' ? .1 : 0), 0, 1); p.mud = clamp(s.mud + (1 - open) * .5 * (1 - p.grain), 0, 1); p.wide = near.kind === 'pocket' ? 95 : 55; p.dune = near.kind === 'pocket' && p.grain < .5 ? 1.6 * wind * open : 0; const k = key(p.x - p.nx * 16, p.z - p.nz * 16); p.b = open * clamp(.35 + (p.land > cell * 1.6 ? .65 : 0) + .2 * clamp(till[k] / 4, 0, 1), 0, 1) * (near.kind === 'pocket' ? 1 : .6); }
      if (!any) continue; for (let t = 0; t < 3; t++) { const b = pts.map((p) => p.b); for (let i = 2; i < pts.length - 2; i++) if (b[i] >= 0) pts[i].b = Math.max(0, (Math.max(0, b[i - 2]) + Math.max(0, b[i - 1]) + b[i] + Math.max(0, b[i + 1]) + Math.max(0, b[i + 2])) / 5); }
      const use = pts.filter((p) => p.b >= 0); for (const p of use) p.a += 50000; lines.push(use); }
    // Each of these beaches has its own purse; it is held to it below, on the ground itself, since in a cove the two sides share one floor.
    for (const q of spans) if (q.kind === 'pocket') { for (const l of lines.slice(1)) for (const p of l) if (p.near === q) p.purse = q; } else if (q.kind === 'beach') for (let i = q.a; i <= q.b; i++) P[i].purse = q;

    /* ------------------------------------------------------------------------------------------------ inlets */
    // The ground that will stand behind each closed span.
    const behind = new Uint8Array(N); for (let k = 0; k < N; k++) behind[k] = big.q[k] < -cell && H1[k] < hw ? 1 : 0; const bg = K.groups(behind, n), lagoons = [];
    for (const q of spans) { if (q.kind !== 'barrier' && q.kind !== 'spit') continue; const votes = new Map(); for (let i = q.a; i <= q.b; i += 2) { const p = P[i], g = bg.id[key(p.x - p.nx * 45, p.z - p.nz * 45)]; if (g) votes.set(g, (votes.get(g) || 0) + 1); } let id = 0, v = 0; for (const [g, c] of votes) if (c > v) { v = c; id = g; } q.bay = id; q.area = id ? bg.size[id] * A2 : 0; if (id) lagoons.push(q);
      const tideIn = Math.max(0, q.area - q.len * 160) * T.range * .8; q.prism = tideIn; q.inlet = null; if (q.kind === 'barrier' && q.area > 90000 && tideIn > 45000) {
        // Cross-section by the tide that must pass it (O'Brien), at the downdrift end, where the drift has pushed it.
        const sec = clamp(7e-5 * tideIn, 25, 900), depth = clamp(1.1 + sec ** .5 * .11, 1.4, 5), w = clamp(sec / depth, 22, 260), deepBehind = (m) => { const e = P[m]; for (const d of [140, 240, 340]) if (bg.id[key(e.x - e.nx * d, e.z - e.nz * d)] !== id) return false; return true; }; let gap = (w / 2 + 90 + 60 * R()) / step, j = 0; for (let m = 0; m < 60; m++, gap += 1.5) { j = clamp(Math.round(q.dir > 0 ? q.b - gap : q.a + gap), q.a + 4, q.b - 4); if (deepBehind(j)) break; } const p = P[j]; q.inlet = { i: j, w, depth, x: p.x, z: p.z, nx: p.nx, nz: p.nz, dir: q.dir }; inlets.push(q.inlet); q.inlet.span = q;
        for (let m = Math.max(0, j - 60); m <= Math.min(P.length - 1, j + 60); m++) { const d = Math.abs(m - j) * step - w / 2, far = (m - j) * q.dir > 0 ? 55 : 95, t = clamp(d / far, 0, 1); P[m].b = Math.min(P[m].b, t ** .55 * (d <= 0 ? 0 : 1)); P[m].dune *= sm(20, 190, d); } } }
    /* ---------------------------------------------------------------------------- laid on the ground, node by node */
    const pts = lines.flat(), seed = new Uint8Array(N), own = new Int32Array(N).fill(-1); pts.forEach((p, i) => { const k = key(p.x, p.z); if (!seed[k] || pts[own[k]].b < p.b) { seed[k] = 1; own[k] = i; } });
    const near = K.distance(seed, n), y = new Float32Array(N), who = new Int32Array(N).fill(-1); for (let k = 0; k < N; k++) { const i = near.near[k] < 0 ? -1 : own[near.near[k]]; who[k] = i; y[k] = i < 0 ? -9999 : near.d[k] * cell * ((pts[i].line ? tight.q : big.q)[k] >= 0 ? -1 : 1); }
    const put = (k, e, kind) => { const d = e - H[k]; if (d <= 0) return 0; H[k] = e; if (kind === 'peat') peat[k] += d; else sand[k] += d; return d; };
    // Beaches shrink, each all alike, until what they take is no more than what there is for them.
    { const nodes = []; for (let k = 0; k < N; k++) if (who[k] >= 0 && y[k] > -600 && y[k] < 300 && pts[who[k]].purse && pts[who[k]].b > 0) nodes.push(k);
      const all = new Map(); for (const p of pts) if (p.purse) { if (!all.has(p.purse)) all.set(p.purse, { mine: [], need: 0 }); all.get(p.purse).mine.push(p); }
      for (let t = 0; t < 24; t++) { for (const g of all.values()) g.need = 0; for (const k of nodes) { const p = pts[who[k]], d = p.b > 0 ? section(y[k], p, p.a) - H[k] : 0; if (d > 0) all.get(p.purse).need += d * A2; }
        let over = 0; for (const [q, g] of all) { const have = q.sand + q.stone; if (!t) q.share = g.need > 0 ? Math.min(1, have / g.need) : 1; if (g.need <= have * 1.08) continue; over++; const f = clamp((Math.max(1, have) / g.need) ** .25, .86, .98); for (const p of g.mine) { p.b *= f; p.wide *= .5 + .5 * f; p.dune *= f; } } if (!over) break; } }
    const bars = s.bars * (1 - s.mud) * clamp(hsOff / 1.2, .3, 1.4), lam = 300; let built = 0;
    const front = new Float32Array(N); // what is laid seaward of the line: evened out further off, where one part of the shore hands over to the next
    for (let k = 0; k < N; k++) {
      const i = who[k]; if (i < 0 || y[k] < -1900 || y[k] > 700) continue; const p = pts[i], i2 = Math.min(pts.length - 1, i + 1), x = (k % n) * cell - half, z = ((k / n) | 0) * cell - half;
      const a = p.a + clamp((x - p.x) * p.nz * -1 * -1 + (z - p.z) * -p.nx, -step, step) * (p.line ? 1 : 1), yy = y[k]; if (p.b <= 0) continue;
      let e = section(yy, p, a); if (yy < 0) { // bars, with rips through them at a beat along the shore
        const d = -yy - (1 - p.b) * -85 * 0, sandy = (1 - p.grain * .8) * p.b * bars * sm(.25, .8, p.hs / hsOff + .2), ph = a / lam * 2 * Math.PI + 2.2 * nz(a / 1400, 77), cres = Math.cos(ph), rip = sm(.82, .99, Math.cos(ph + .25 * nb(a / 500, 4)));
        if (sandy > .05 && d > 30 && d < 520) { const c1 = 92 + 20 * cres + 8 * nb(a / 200, 1), c2 = 245 + 34 * Math.cos(ph / 2 + 1) + 14 * nb(a / 420, 2), b1 = Math.exp(-(((d - c1) / 19) ** 2)) * 1.05 * (1 - .95 * rip), t1 = Math.exp(-(((d - c1 + 42) / 20) ** 2)) * .5, b2 = Math.exp(-(((d - c2) / 36) ** 2)) * 1.25, t2 = Math.exp(-(((d - c2 + 78) / 38) ** 2)) * .45; e += (b1 - t1 - rip * .55 * sm(25, 60, d) * (1 - sm(c1 + 20, c1 + 90, d)) + b2 - t2) * sandy; } }
      if (yy < 0) front[k] = Math.max(0, e - H[k]); const q = yy < 0 ? front[k] : put(k, e); if (q > 0) { built += q; coarse[k] = p.grain; muddy[k] = p.mud; if (yy > bermOf(p) / slopeOf(p) + 8 && e > hw + .7 && p.dune > .3) dune[k] = clamp(.35 + (e - hw) / 5, 0, 1); }
    }
    // What it is made of changes along the shore by degrees, not where one point's ground ends and the next one's begins.
    { const on = new Float32Array(N), r = Math.max(1, Math.round(70 / cell)); for (let k = 0; k < N; k++) on[k] = front[k] > 0 || sand[k] > 0 ? 1 : 0; const w = K.blur(on, n, r, 2); for (const f of [muddy, coarse]) { const g = K.blur(f, n, r, 2); for (let k = 0; k < N; k++) if (on[k] && w[k] > .01) f[k] = clamp(g[k] / w[k] + (f === muddy ? .14 * nz((k % n) * cell / 90, ((k / n) | 0) * cell / 90) : 0), 0, 1); } }
    { const r1 = Math.max(1, Math.round(42 / cell)), r2 = Math.round(95 / cell), f1 = K.blur(front, n, r1, 2), f2 = K.blur(front, n, r2, 2); for (let k = 0; k < N; k++) if (y[k] < 0 && who[k] >= 0) { const d = -y[k], a = sm(25, 110, d) * (pts[who[k]].b > .97 ? sm(280, 480, d) : 1), b = sm(300, 620, d); put(k, H[k] + lerp(lerp(front[k], f1[k], a), f2[k], b)); } }
    // A bay filled right to the land keeps no slit of water behind its beach.
    { const low = new Uint8Array(N); for (let k = 0; k < N; k++) low[k] = big.q[k] < 0 && H[k] < .3 ? 1 : 0; const g = K.groups(low, n); for (let k = 0; k < N; k++) if (low[k] && g.size[g.id[k]] * A2 < 9000) put(k, hw + .25 + .15 * nz(k % n / 5, k / n / 5), 'peat'); }

    /* ---------------------------------------------------------------- the lee of an island: a tongue, or a tie-bar */
    const ties = []; for (const q of L.isles) { let best = null; for (const p of P) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (!best || d < best.d) best = { d, p }; } if (!best) continue; const p = best.p, gap = best.d - q.r, shade = gap / (2 * q.r); q.gap = gap; if (shade > 3.4 || gap < 40 || p.open) continue; { let d = 0; for (let u = .1; u < .95; u += .1) d = Math.max(d, -bedAt(lerp(p.x, q.x, u), lerp(p.z, q.z, u))); if (d > 7.5) continue; } /* deep water takes the sand and shows nothing for it */ const reach = clamp(1.4 - shade * .28, .3, 1) * clamp(s.sand, .4, 1), top = lerp(T.mlw + .25, Math.min(.1, T.mlw * .25), clamp(1.6 - shade * .6, 0, 1)), line_ = []; // from the shore out
      const bend = 40 * (R() - .5), ex = lerp(p.x, q.x, .97), ez = lerp(p.z, q.z, .97); for (let t = 0; t <= 20; t++) { const u = t / 20 * reach; line_.push([lerp(p.x - p.nx * 20, ex, u) + bend * Math.sin(u * 3.14), lerp(p.z - p.nz * 20, ez, u)]); }
      K.ridge(G, H, line_, (t) => lerp(95, 34, sm(0, .5, t)) + 46 * sm(.72, 1, t) * (reach > .95 ? 1 : 0), (t) => lerp(hw + .5, top, sm(0, .3, t)) + (reach > .95 ? (hw * .6 - top) * sm(.82, 1, t) : -3 * sm(.7, 1, t)), (k, d) => { sand[k] += d; coarse[k] = .45; built += d; }); q.tied = reach > .95; ties.push({ x: q.x, z: q.z, gap, tied: q.tied, top, line: line_ }); }

    /* --------------------------------------------------------------------------- inlets, their deltas and hooks */
    /** The hooked ends the spit had before this one, curling in behind it. c: { i: where it ends now, w, dir, grow }. */
    const hook = (c, q, big2) => { const ds = c.dir; for (let m = c.w ? 1 : 0; m <= 4; m++) { const i = c.i - ds * Math.round((c.w / 2 + 60 + m * (95 + 50 * R())) / step); if (i < q.a + 6 || i > q.b - 6) break; const p = P[i], y0 = bermOf(p) / slopeOf(p) + 25 + (1 - p.b) * 85, len = (150 + 110 * R()) * big2 ** .5, l = []; for (let t = 0; t <= 14; t++) { const u = t / 14, sweep = u * 1.45, r = len; l.push([p.x - p.nx * (y0 + r * (1 - Math.cos(sweep)) * .85) + p.nz * ds * r * Math.sin(sweep) * 1.05, p.z - p.nz * (y0 + r * (1 - Math.cos(sweep)) * .85) - p.nx * ds * r * Math.sin(sweep) * 1.05]); } hooks.push(l); K.ridge(G, H, l, (t) => 17 + 6 * (1 - t), (t) => lerp(m ? hw + .9 : hw + 1.5, hw - .15, t) + .35 * nb(t * 4, m * 3), (k, d) => { sand[k] += d; coarse[k] = q.grain; dune[k] = Math.max(dune[k], H[k] > hw + .8 ? .5 : 0); built += d; }); } };
    for (const q of spans) if (q.kind === 'spit') hook({ i: q.tip - q.dir * Math.round(50 / step), w: 0, dir: q.dir }, q, 1.1);
    for (const c of inlets) { const q = c.span, tx = c.nz, tz = -c.nx, ds = c.dir; // tx, tz: east along the line
      const big2 = clamp((q.prism / 1e6) ** .4, .45, 1.9), wide = P[clamp(c.i - ds * Math.round(170 / step), 0, P.length - 1)].wide, r0 = 150 * big2; c.size = big2; c.reach = wide;
      hook(c, q, big2);
      const ebb = (k, x, z) => { const dx = x - c.x, dz = z - c.z, o = dx * c.nx + dz * c.nz, l = dx * tx + dz * tz; if (o < 10) return; const r = Math.hypot(o, (l - ds * o * .22) * .85), ring = (r - r0) / (62 * big2), e = -1.05 - .25 * T.range * .5 - ring * ring * (ring > 0 ? .9 : .3); put(k, r < r0 ? Math.max(e, -2.3) : e); };
      const fl = [c.x - c.nx * (wide + 105 * big2), c.z - c.nz * (wide + 105 * big2)], flood = (k, x, z) => { const dx = x - fl[0], dz = z - fl[1], r = Math.hypot(dx, dz) / (150 * big2 * (1 + .22 * Math.sin(3 * Math.atan2(dz, dx) + 1))); if (r < 1.3) put(k, lerp(T.mlw + .4, T.mlw - 1, sm(.35, 1.3, r)) + .12 * nz(x / 25, z / 25)); };
      const reach = r0 * 3, i0 = clamp(Math.floor((Math.min(c.x, fl[0]) - reach + half) / cell), 0, n - 1), i1 = clamp(Math.ceil((Math.max(c.x, fl[0]) + reach + half) / cell), 0, n - 1), j0 = clamp(Math.floor((Math.min(c.z, fl[1]) - reach + half) / cell), 0, n - 1), j1 = clamp(Math.ceil((Math.max(c.z, fl[1]) + reach + half) / cell), 0, n - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * n + i, x = i * cell - half, z = j * cell - half; if (big.q[k] > 0) ebb(k, x, z); else if (y[k] > wide * .55) flood(k, x, z); } c.flood = fl; c.out = [c.x + c.nx * r0 * 1.15 + tx * ds * r0 * .3, c.z + c.nz * r0 * 1.15 + tz * ds * r0 * .3]; }

    /* ------------------------------------------------------------------------------------- behind the barriers */
    const F2 = W.field(H, n, cell, 0, trains), calmAt = at(F2.hs), zm = T.mhw - .06, creeks = [], channels = []; for (const q of lagoons) {
      const id = q.bay, shut = q.kind === 'barrier', mask = new Uint8Array(N); let m = 0; for (let k = 0; k < N; k++) if (bg.id[k] === id && H[k] < zm && (who[k] < 0 || (pts[who[k]].line ? -big.q[k] > 45 : y[k] > P[q.a].wide * .3))) { mask[k] = 1; m++; } if (m * A2 < 6000) continue;
      const shore = new Uint8Array(N); for (let k = 0; k < N; k++) shore[k] = mask[k] ? 0 : H[k] > -.5 && (big.q[k] < 0) ? 1 : 0; const dl = K.distance(shore, n).d, riv = q.river && q.river.line.some((e) => bg.id[key(e[0], e[1])] === id) ? q.river : null, ry = riv ? riv.head : 0, rx = riv ? riv.x : 0, grow = s.marsh * clamp(s.years / 3000, .25, 1.4) * (shut ? .55 : .4), floor = Math.min(T.mlw - .55, -.9) - .5;
      q.marshy = 0; const bed = new Float32Array(N);
      for (let k = 0; k < N; k++) { if (!mask[k]) continue; const x = (k % n) * cell - half, z = ((k / n) | 0) * cell - half, d = dl[k] * cell, v = nz(x / 330 + 7, z / 330) + .35 * nb(x / 95, z / 95), rv = riv ? Math.exp(-(Math.hypot(x - rx, (z - ry) * .8) / 620)) : 0, quiet = sm(.75, .18, calmAt(x, z)) * (shut ? 1 : sm(-60, 120, -big.q[k] - 120)), wid = grow * quiet * (45 + 240 * clamp(v + .3, 0, 1.2) + 420 * rv); bed[k] = d - wid;
        const fill = d < wid ? zm + .1 * nz(x / 40, z / 40) + .12 * sm(0, 1, 1 - d / Math.max(30, wid)) : Math.max(floor, zm - .45 - (d - wid) * .0115 - .3 * sm(0, 25, d - wid)) - .25 * (1 - clamp(grow, 0, 1)); const got = put(k, lerp(Math.min(H[k], fill), fill, quiet), 'peat'); if (d < wid && H[k] > zm - .3) { marsh[k] = 1; q.marshy++; } muddy[k] = Math.max(muddy[k], got > .02 ? clamp(.55 + .5 * v + rv, 0, 1) : .4); back[k] = 1; }
      // The channel from the river to the way out, wandering; then the creeks, which find their own way over the marsh.
      let out = shut ? q.inlet : null; const main = []; // a bay not closed lets out past the spit's end
      if (!shut) { const e = q.dir > 0 ? q.b : q.a, p = P[clamp(Math.round((q.tip + e) / 2), q.a, q.b)], w = clamp(Math.abs(e - q.tip) * step * .25, 20, 90); out = { w, depth: 1.5, x: p.x, z: p.z, nx: p.nx, nz: p.nz, flood: [p.x - p.nx * 130, p.z - p.nz * 130], free: true }; } 
      // Water keeps to the low ground and the bay's own floor, and swings about on it.
      const way = (a, b) => K.route(G, (k) => { const x = (k % n) * cell, z = ((k / n) | 0) * cell, v = Math.abs(nz(x / 210 + 20, z / 210)) * 5 + Math.abs(nb(x / 70, z / 70)) * 1.6; return 1 + v + (H1[k] > hw + 1 ? 400 : H1[k] > hw ? 40 : 0) + (y[k] < P[q.a].wide + 20 && who[k] >= 0 && !pts[who[k]].line ? 60 : 0); }, a, b, 500, Math.max(3, Math.round(34 / cell)));
      if (out) { const [fx, fz] = out.flood; let st; if (riv) { const l = riv.line; let c = l[0]; for (const e of l) if (bedAt(e[0], e[1]) < .4 && (big.q[key(e[0], e[1])] < -cell * 3)) { c = e; break; } st = c; const near_ = l.filter((e) => e[1] < c[1] && bedAt(e[0], e[1]) < 1.7); const inn = way(st, [fx, fz]); if (inn) main.push(...near_.slice(-10), ...inn); } else { let bx = fx, bz = fz, bd = 0; for (let k = 0; k < N; k += 7) if (mask[k] && !marsh[k]) { const x = (k % n) * cell - half, z = ((k / n) | 0) * cell - half, d = Math.hypot(x - fx, z - fz); if (d > bd) { bd = d; bx = x; bz = z; } } const inn = way([bx, bz], [fx, fz]); if (inn) main.push(...inn); }
        const loose = (k) => H1[k] < hw + 1.2 || big.q[k] > -cell; if (main.length < 3) main.push(...[[fx, fz + .1], [fx, fz - 20], [fx, fz - 40]].slice(main.length)); const l = K.smooth(main, 3), throat = out.free ? null : [[fx, fz], [out.x - out.nx * out.reach * .6, out.z - out.nz * out.reach * .6], [out.x, out.z], [out.x + out.nx * 60, out.z + out.nz * 60], out.out]; channels.push({ line: l, kind: 'lagoon' }); if (!out.free) channels.push({ line: K.smooth(throat, 2), kind: 'inlet' });
        K.channel(G, H, l, (t) => lerp(7, out.w * .3, t ** 1.5), (t) => lerp(Math.min(.3, T.mlw * .3), T.mlw - .5 - out.depth * .25, sm(.1, .8, t)), 30, loose); if (throat) K.channel(G, H, K.smooth(throat, 2), (t) => out.w * (t < .15 ? .34 : t > .75 ? .36 : .5), (t) => T.mlw * .6 - out.depth * (t > .7 ? lerp(1, .35, (t - .7) / .3) : lerp(.5, 1, sm(0, .35, t))), 26, loose);
        if (throat) for (const g of [-1, 1]) { const e = []; for (let t = 0; t <= 8; t++) { const u = t / 8, ang = g * (.5 + .5 * u); const dx = -(out.nx * Math.cos(ang) - out.nz * Math.sin(ang)), dz = -(out.nz * Math.cos(ang) + out.nx * Math.sin(ang)); e.push([out.x - out.nx * out.reach * .75 + dx * u * 330 * out.size, out.z - out.nz * out.reach * .75 + dz * u * 330 * out.size]); } K.channel(G, H, K.smooth(e, 1), (t) => lerp(out.w * .22, 5, t), (t) => T.mlw - lerp(out.depth * .5, .2, t), 18, loose); }
      }
      if (s.creeks > 0) creeks.push(...cutCreeks(G, H, marsh, mask, s, T, R, zm));
    }
    // Marsh at the head of any other quiet water, and the top of a mud shore.
    if (s.mud > .25) for (let k = 0; k < N; k++) if (!marsh[k] && who[k] >= 0 && muddy[k] > .4 && H[k] > hw - .5 && H[k] < hw + .35 && hsAt((k % n) * cell - half, ((k / n) | 0) * cell - half) < .8) marsh[k] = .8;

    /* ------------------------------------------------------------- the rivers above the tide, in their own beds */
    for (const r of L.rivers) { const up = r.line.filter((e) => e[1] < r.head + 60); if (up.length > 2) { const l = K.smooth(up, 1), ha = at(H); let low = Infinity; const lev = l.map(([x, z]) => (low = Math.min(low, ha(x, z))) - .55); K.channel(G, H, l, (t) => 3 + 4 * t, (t) => Math.max(T.mlw * .5, lev[Math.min(lev.length - 1, Math.round(t * (lev.length - 1)))]), 9); r.bed = l; } }
    return { line: P, pts, who, y, big: big.q, spans, inlets, lagoons, ties, hooks, creeks, channels, dir, lost, built: built * A2, sand, coarse, peat, dune, marsh, muddy, back, section, bermOf, slopeOf, field: F, H1 };
  }

  /** TIDAL CREEKS: a tree grown over the marsh from its edges by the cheapest way over uneven ground, so every part drains
   *  by one channel, and the more marsh a channel drains the wider and deeper it is. → the lines cut. */
  function cutCreeks(G, H, marsh, mask, s, T, R, zm) {
    const { n, cell, half } = G, N = n * n, cost = new Float32Array(N).fill(Infinity), to = new Int32Array(N).fill(-1), order = [], rough = K.noise2(s.seed + 77), Q = K.heap(), push = Q.push;
    const wet = (k) => mask[k] && !marsh[k] && H[k] < zm - .5; for (let k = n; k < N - n; k++) if (marsh[k] && mask[k]) for (const r of [k - 1, k + 1, k - n, k + n]) if (wet(r) && cost[r] === Infinity && rough((r % n) / 7, ((r / n) | 0) / 7) > .12) { cost[r] = 0; push(r, 0); }
    const w = (k) => .25 + 2.2 * Math.abs(rough((k % n) / 3.1 + 40, ((k / n) | 0) / 3.1)) + R() * 1.3;
    const shut = new Uint8Array(N); while (Q.size()) { const k = Q.pop(), c = cost[k]; if (shut[k]) continue; shut[k] = 1; order.push(k); for (const [r, d] of [[k - 1, 1], [k + 1, 1], [k - n, 1], [k + n, 1], [k - n - 1, 1.41], [k - n + 1, 1.41], [k + n - 1, 1.41], [k + n + 1, 1.41]]) { if (r < 0 || r >= N || !marsh[r] || !mask[r]) continue; const e = c + d * w(r); if (e < cost[r]) { cost[r] = e; to[r] = k; push(r, e); } } }
    const A = new Float32Array(N); for (let i = order.length - 1; i >= 0; i--) { const k = order[i]; A[k] += cell * cell; if (to[k] >= 0) A[to[k]] += A[k]; }
    const min = 3600 / s.creeks, child = new Uint8Array(N); for (const k of order) if (A[k] >= min && to[k] >= 0) child[to[k]] = 1;
    const used = new Uint8Array(N), heads = order.filter((k) => A[k] >= min && !child[k] && to[k] >= 0).sort((a, b) => cost[b] - cost[a]), lines = [], P = (k) => [(k % n) * cell - half, ((k / n) | 0) * cell - half];
    for (const h of heads) { const l = [], a = []; let k = h, c = 0; while (k >= 0) { l.push(P(k)); a.push(A[k]); if (used[k]) { c = 1; break; } used[k] = 1; k = to[k]; } if (l.length < 4) continue; if (!c && l.length > 2) { const e = l[l.length - 1], f = l[l.length - 3]; l.push([e[0] + (e[0] - f[0]) * .8, e[1] + (e[1] - f[1]) * .8]); a.push(a[a.length - 1]); }
      const L = K.smooth(l, 2), ar = (t) => a[Math.min(a.length - 1, Math.round(t * (a.length - 1)))]; L.area = a[a.length - 1]; lines.push(L); K.channel(G, H, L, (t) => .9 + .018 * Math.sqrt(ar(t)), (t) => zm - .65 - .9 * Math.min(1, Math.sqrt(ar(t)) / 330) * clamp(T.range / 2, .5, 2.2), 3.5); }
    return lines;
  }
  return { roll, trace, build, cutCreeks };
});
