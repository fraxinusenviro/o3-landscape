/* OZONE Coastal Systems: one storm, and what it does to a made coast (coaststorm.js).
 *
 * The sea is raised by the tide it came on and its surge, the storm's waves are brought in over that depth (coastwaves.js), and at
 * each point along the shore the reach of the water up the beach (Stockdon and others 2006) is set against what stands
 * there, in Sallenger's (2000) four steps:
 *   below the dune's foot   the beach is combed down and its sand goes off to the bar
 *   against the dune        the dune is cut back to a scarp
 *   over the crest          the crest is lowered and sand is washed across in fans
 *   the crest drowned       at the lowest place the barrier is cut through, if there is a lagoon to cut through to
 * and bluffs of till and soft rock give way. All the sand is accounted for: what is taken is laid down again, behind in the
 * fans or in front as a bar, and only sand that is there is taken. A scenario, not a forecast. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves'), require('./coasttide')); else root.OzoneCoastStorm = factory(root.OzoneCoastKit, root.OzoneCoastWaves, root.OzoneCoastTide); })(typeof self !== 'undefined' ? self : this, function (K, W) {
  'use strict';
  const { clamp, sm } = K;
  const FIELDS = [['hs', 'h', 1, 14, 6, .1], ['period', 'p', 5, 20, 12, .5], ['from', 'f', 90, 270, 150, 5], ['surge', 's', 0, 6, 1.8, .1], ['hours', 'd', 1, 72, 18, 1], ['stage', 't', 0, 3, 3, 1]];
  const STAGE = ['Low water', 'Mean sea level', 'High water', 'Spring high tide'];
  const settings = (o) => { const s = {}; for (const [k, , a, b, d, step] of FIELDS) { const v = o && o[k] != null && Number.isFinite(+o[k]) ? clamp(+o[k], a, b) : d; s[k] = +(Math.round(v / step) * step).toFixed(3); } return s; };
  const encode = (o) => { const s = settings(o); return FIELDS.map(([k, c, , , , step]) => c + Math.round(s[k] / step)).join(''); };
  const decode = (t) => { const o = {}; for (const m of String(t).matchAll(/([a-z])(\d+)/g)) { const f = FIELDS.find((e) => e[1] === m[1]); if (f) o[f[0]] = +m[2] * f[5]; } return Object.keys(o).length ? settings(o) : null; };
  const levelOf = (T, x) => [T.mlw, 0, T.mhw, T.hat][x.stage] + x.surge;

  function run(R, o) {
    const x = settings(o), { n, cell, H, B, T, G, till, hard } = R, N = n * n, A2 = cell * cell, half = G.half, { sand, dune, coarse, pts, y, who } = B, eta = levelOf(T, x), before = H.slice(), nz = K.noise2(R.s.seed + 700 + R.storms.length * 17), nb = K.noise2(R.s.seed + 701 + R.storms.length * 17), hold = 1 - Math.exp(-x.hours / 12);
    const M = W.march(H, n, cell, eta, { height: x.hs, period: x.period, from: x.from }), hs = K.sampler(G, M.hs), bed = K.sampler(G, H), L0 = 1.56 * x.period * x.period;
    /* Along the shore: how high the water reaches, how high the crest stands, and what follows. */
    let reachTop = -9, over = 0, collided = 0;
    const A = pts.map((p) => { if (!(p.b > .05)) return null; let hb = 0; for (const d of [40, 90, 160]) hb = Math.max(hb, hs(p.x + p.nx * d, p.z + p.nz * d)); const slope = B.slopeOf(p), q = Math.sqrt(hb * L0), run2 = 1.1 * (.35 * slope * q + .5 * Math.sqrt(hb * L0 * (.563 * slope * slope + .004))), top = eta + run2, berm = B.bermOf(p); let crest = -9, at = 0; for (let d = 6; d < p.wide; d += cell * .8) { const h = bed(p.x - p.nx * d, p.z - p.nz * d); if (h > crest) { crest = h; at = d; } }
      const cut = clamp((top - berm * .7) * 5.5 * hold, 0, 38) * clamp(hb / 1.2, 0, 1) * p.b, flow = top - crest; reachTop = Math.max(reachTop, top); if (cut > 2) collided += cell; if (flow > 0) over += cell; return { top, berm, crest, at, cut, flow, hb, slope, foot: berm / slope }; });
    let taken = 0, bluffs = 0; const fan = new Float32Array(N), bar = new Float32Array(N), give = (k, want) => { const d = Math.min(want, sand[k]); if (d <= 0) return 0; H[k] -= d; sand[k] -= d; taken += d; if (dune[k] && H[k] < T.hat + .7) dune[k] = 0; return d; };
    let fanned = 0, barred = 0;
    for (let k = 0; k < N; k++) {
      const a = who[k] >= 0 ? A[who[k]] : null; if (!a || y[k] < -420 || y[k] > 620) continue; const p = pts[who[k]], d = y[k] - (1 - p.b) * 85, s = p.a + 7 * nz((k % n) / 3, k / n / 3);
      if (a.cut > 1 && d > -30) { const scarp = a.foot + a.cut * (1 + .35 * nz(s / 60, 3)), low = -.5 + Math.max(0, d + 30) * .026; if (d < scarp && H[k] > low) give(k, (H[k] - low) * (.35 + .65 * hold)); else if (d < scarp + cell && H[k] > low + 1) give(k, (H[k] - low) * .35); } // the scarp's own face is narrower than a cell
      if (a.flow > 0) { const lobe = clamp(.5 + 1.5 * nb(s / 75, 9), 0, 1), deep = clamp(a.flow, 0, 2.2) * lobe; if (d >= a.foot * .8 && d < p.wide && H[k] > T.mhw + .3) give(k, (H[k] - T.mhw - .3) * clamp(deep * .45 * hold, 0, .85)); const far = 60 + 150 * deep, e = d - p.wide * .72; if (e > 0 && e < far && H[k] < eta) fan[k] = (.25 + .6 * deep) * (1 - (e / far) ** 2) * lobe; }
      if (d < -45 && d > -330 && p.grain < .8) { const c = -clamp(x.hs * 26, 90, 210) + 22 * Math.cos(s / 48), v = Math.exp(-(((d - c) / 46) ** 2)); bar[k] = v * (a.cut > 1 ? 1 : .2); } fanned += fan[k]; barred += bar[k];
    }
    // Bluffs: the faces the raised sea gets at.
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (before[k] < eta + .1 || before[k] > eta + 45) continue; let p = 0; for (const r of [k - 1, k + 1, k - n, k + n]) if (before[r] < eta - .1) p = Math.max(p, M.hs[r]); if (p < .35) continue; const loose = till[k] > 1.5 ? 1 : .22 * (1 - hard[k]) ** 2, back = 1.6 * loose * p * hold * clamp((eta - T.mhw + 1.2) / 2, .2, 1.4); if (sand[k] > .3 || back < .1) continue; const d = (before[k] - eta + 1.2) * Math.min(.9, back / cell), c = Math.min(d, till[k]); H[k] -= d; till[k] -= c; R.rock[k] -= d - c; bluffs += d; }
    const stone = bluffs * .6; let left = taken + stone; // of what falls from a bluff, that much is sand and stone; the rest is carried off as mud
    const toFan = fanned > 0 ? Math.min(left * .48, fanned) : 0, kf = fanned > 0 ? toFan / fanned : 0, toBar = left - toFan, kb = barred > 0 ? toBar / barred : 0; let laid = 0;
    if (fanned > 0 || barred > 0) for (let k = 0; k < N; k++) { const d = fan[k] * kf + bar[k] * kb; if (d > 0) { H[k] += d; sand[k] += d; laid += d; if (fan[k] * kf > .05) { B.marsh[k] = 0; coarse[k] = Math.min(coarse[k], .4); } } }
    /* A breach: where the crest is drowned over a lagoon, at the lowest place of each barrier. */
    const breaches = []; for (const q of B.spans) { if (!(q.area > 60000) || q.kind === 'pocket') continue; let worst = null; for (let i = q.a + 6; i < q.b - 6; i++) { const a = A[i]; if (!a || (q.inlet && Math.abs(i - q.inlet.i) * cell < q.inlet.w + 160)) continue; const v = a.flow + .25 * nz(i * cell / 130, 50) - pts[i].wide / 700; if (!worst || v > worst.v) worst = { v, i, a }; } if (!worst || worst.a.flow < .55 || eta < T.mhw + .6) continue;
      const p = pts[worst.i], w = clamp(28 + 55 * worst.a.flow * hold, 30, 150), deep = clamp(.7 + worst.a.flow * .9, .8, 3), line = K.smooth([[p.x + p.nx * 110, p.z + p.nz * 110], [p.x + p.nx * 20, p.z + p.nz * 20], [p.x - p.nx * p.wide * .5 + 14, p.z - p.nz * p.wide * .5], [p.x - p.nx * (p.wide + 60), p.z - p.nz * (p.wide + 60)], [p.x - p.nx * (p.wide + 190), p.z - p.nz * (p.wide + 190)]], 2), h0 = H.slice(); K.channel(G, H, line, (t) => w * (.5 - .18 * t), (t) => T.mlw * .5 - deep * (1 - .5 * Math.abs(t - .4)), 20);
      let v = 0; for (let k = 0; k < N; k++) if (H[k] < h0[k]) { const c = h0[k] - H[k]; v += c; sand[k] = Math.max(0, sand[k] - c); dune[k] = 0; } // its sand goes in and out on the new deltas
      // Each mouth's share is laid as a low fan, no higher than water still covers it, as wide as it takes to hold it.
      const mouths = [[p.x - p.nx * (p.wide + 190), p.z - p.nz * (p.wide + 190), .6, T.mlw + .45, -1], [p.x + p.nx * 200, p.z + p.nz * 200, .4, T.mlw - .7, 1]]; let owed = 0;
      for (const [mx, mz, f, cap, side] of mouths) { let need = v * f + owed; owed = 0; for (let r = 120 + w * .5; need > .01 && r < 700; r *= 1.3) { const list = []; let room = 0; for (let j = Math.max(0, Math.floor((mz - r + half) / cell)); j <= Math.min(n - 1, (mz + r + half) / cell); j++) for (let i = Math.max(0, Math.floor((mx - r + half) / cell)); i <= Math.min(n - 1, (mx + r + half) / cell); i++) { const dx = i * cell - half - mx, dz = j * cell - half - mz, k = j * n + i, a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / (r * (1 + .2 * nb(a * 1.3 + 9, 3))); if (d >= 1 || h0[k] - H[k] > .1 || (side > 0 ? y[k] > -30 : y[k] < p.wide + 10)) continue; const e = Math.max(0, cap - 1.6 * d * d + .1 * nz(i / 3, j / 3) - H[k]) * .8; if (e > 0) { list.push([k, e]); room += e; } } const g = room > need ? need / room : 1; for (const [k, e] of list) { H[k] += e * g; sand[k] += e * g; } need -= room * g; } owed = need; }
      q.breach = (q.breach || 0) + w * (deep + .4); breaches.push({ x: p.x, z: p.z, w, depth: deep }); taken += v; laid += v - owed; }
    // What the raised sea stood over, for the salt it leaves.
    const seeds = []; for (let i = 0; i < n; i++) if (H[(n - 1) * n + i] < -1) seeds.push((n - 1) * n + i); const J = K.joinLevel(H, n, seeds); R.surged = R.surged || new Uint8Array(N); let flooded = 0; for (let k = 0; k < N; k++) if (J[k] <= eta && before[k] > T.hat) { flooded++; R.surged[k] = 1; }
    R.change = R.change || new Float32Array(N); let most = 0; for (let k = 0; k < N; k++) { const d = H[k] - before[k]; R.change[k] += d; if (sand[k] > .01 || d < 0) most = Math.min(most, d); }
    R.reach = Math.max(R.reach || -99, reachTop);
    return { ...x, level: eta, reach: reachTop, taken: taken * A2, laid: laid * A2, fans: toFan * A2, bar: toBar * A2, bluffs: bluffs * A2, scarped: collided, overtopped: over, flooded: flooded * A2, lowered: -most, breaches };
  }
  return { FIELDS, STAGE, settings, encode, decode, levelOf, run };
});
