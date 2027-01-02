/* OZONE Coastal Systems: the ground the sea came up over, and what it has worn away since (coastgeology.js).
 *
 * INHERIT makes the land as the ice left it, with no sea in it: bedrock of two characters (jointed granite, and folded beds
 * in ridges along a strike) under glacial till, which lies as a thin sheet and in drumlins drawn out along the ice's way.
 * Rivers then cut it down to a sea that stood lower. It is ONE surface from the hills out over the shelf, so a ridge that
 * makes a headland goes on under the water as a reef, and a valley as a channel.
 *
 * ERODE lets the sea at it. The waves are brought in over the bed as it is (coastwaves.js), the land at the water's edge is
 * cut back by how strong they are and how weak it is, and a platform is left just under the water, which then takes the
 * strength out of the waves that made it. What comes off is counted: it is the sand and the stones the beaches are made of.
 *
 * A coast is laid out as a row of SLOTS from west to east (a headland, a cove, a drumlin shore, a bay), each drawn out of
 * true by the seed. North is inland; the open sea is to the south. No DOM. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves'), require('./erosion')); else root.OzoneCoastGeology = factory(root.OzoneCoastKit, root.OzoneCoastWaves, root.OzoneErosion); })(typeof self !== 'undefined' ? self : this, function (K, W, Ero) {
  'use strict';
  const { clamp, lerp, sm, fbm } = K;
  /* A slot: w its share of the coast; out how far its shore stands seaward of the mean (m); hard 0 (loose) .. 1 (granite); gran:
   * granite, not folded beds; till its sheet (m); up how fast the land rises; low the land kept low behind (m inland); drum: a
   * drumlin stands at the shore; isle: an island off it. */
  const SLOT = {
    granite: { out: 560, hard: 1, gran: 1, till: .4, up: 1 },
    rock: { out: 300, hard: .85, gran: 0, till: 1, up: 1 },
    drumlin: { out: 170, hard: .5, gran: 0, till: 3, up: .5, drum: 1 },
    till: { out: 60, hard: .4, gran: 0, till: 7, up: .55 },
    sandstone: { out: 120, hard: .3, gran: 0, till: 1.5, up: .6, cliff: 1 },
    cove: { out: -230, hard: .8, gran: .5, till: 1.5, up: .8 },
    bay: { out: -1050, hard: .5, gran: 0, till: 2.5, up: .25, low: 700, river: 1 },
    estuary: { out: -1500, hard: .5, gran: 0, till: 3, up: .35, low: 300, river: 1 },
    flat: { out: -60, hard: .35, gran: 0, till: 5, up: .22, low: 500 },
  };

  function inherit(s, n) {
    const size = s.size, cell = size / (n - 1), half = size / 2, N = n * n, G = { n, cell, half }, R = K.rng(s.seed * 7 + 11), nz = K.noise2(s.seed), n2 = K.noise2(s.seed + 101), n3 = K.noise2(s.seed + 202), n4 = K.noise2(s.seed + 303);
    // The slots, their widths drawn out of true; the ends run on past the map.
    const list = s.slots.map((e) => { const [kind, w, o] = Array.isArray(e) ? e : [e, 1]; return { kind, ...SLOT[kind], ...(o || {}), w: w * (.82 + .36 * R()), jig: .8 + .4 * R() }; });
    const total = list.reduce((t, q) => t + q.w, 0), blend = size * .035; let at = -half; for (const q of list) { q.a = at; at += q.w / total * size; q.b = at; q.mid = (q.a + q.b) / 2; } list[0].a = -1e6; list[list.length - 1].b = 1e6;
    const mixAt = (x, key) => { let t = 0, v = 0; for (const q of list) { const w = sm(q.a - blend, q.a + blend, x) * (1 - sm(q.b - blend, q.b + blend, x)); if (w > 0) { t += w; v += w * (key === 'out' ? q.out * q.jig : q[key] || 0); } } return t ? v / t : 0; };
    const LUT = {}, M = 1024; for (const key of ['out', 'hard', 'gran', 'till', 'up', 'low', 'cliff']) { const a = LUT[key] = new Float32Array(M + 1); for (let i = 0; i <= M; i++) a[i] = mixAt(-half * 1.15 + i / M * size * 1.15, key); }
    const wide = {}; for (const key of ['hard', 'gran', 'till', 'up', 'low']) { const a = LUT[key], w = wide[key] = new Float32Array(M + 1), r = Math.round(M * .17); for (let i = 0; i <= M; i++) { let t = 0; for (let q = i - r; q <= i + r; q += 4) t += a[clamp(q, 0, M)]; w[i] = t / (Math.floor(2 * r / 4) + 1); } } // inland one shore's character runs into the next's
    const read = (T, x) => { const u = clamp((x + half * 1.15) / (size * 1.15) * M, 0, M - .001), i = u | 0; return lerp(T[i], T[i + 1], u - i); }, look = (key, x) => read(LUT[key], x), far = (key, x, t) => (t <= 0 ? read(LUT[key], x) : lerp(read(LUT[key], x), read(wide[key], x), t));
    const strike = s.strike * Math.PI / 180, ca = Math.sin(strike), sa = -Math.cos(strike), zMean = s.shore * half, rel = s.relief;
    const rock = new Float32Array(N), till = new Float32Array(N), hard = new Float32Array(N), gran = new Float32Array(N);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const x = i * cell - half, z = j * cell - half, wx = x + 170 * nz(x / 900, z / 900 + 7) + 50 * n2(x / 260, z / 260), out = look('out', wx), zs = zMean + out, back = .8 * sm(100, 1500, zs - z), vx = wx + back * 420 * n3(x / 1300 + 4, z / 1000), hd = far('hard', vx, back), gr = far('gran', vx, back), low = far('low', vx, back * .6), up = far('up', vx, back);
      const rough = 60 + 110 * hd, y = zs - z + rough * fbm(nz, x / 620 + 3, z / 620, 3) * 1.5 + hd * 26 * n3(x / 120, z / 120); // metres inland of the drowned shore, as the ground was
      let h;
      if (y >= 0) { const q = Math.max(0, y - low), lowland = Math.min(y, low) * .0035; h = lowland + rel * (.2 + .8 * up) * (1 - Math.exp(-q / (520 + 700 * (1 - up)))) + hd * 7 * (1 - Math.exp(-y / 70)); }
      else { const d = -y, sea = Math.max(0, z - zMean - 260); h = -(hd * 4.5 * (1 - Math.exp(-d / 110)) + .0025 * d + s.shelf * .001 * sea * (1 - .35 * (1 - Math.exp(-sea / 900)))); }
      // Folded beds: ridges along the strike, steep on one side. They go on under the sea as they do on land.
      const a = x * ca + z * sa, b = -x * sa + z * ca, fold = b / 250 + .55 * n2(x / 700, z / 700) + .05 * n3(x / 90, z / 90), f = fold - Math.floor(fold), bed = f < .62 ? f / .62 : (1 - f) / .38, run = .5 + .5 * n4(a / 1300 + 5, fold * .35), strong = clamp(.45 + .55 * n4(Math.floor(fold) * 1.7 + 30, a / 2600) * 1.6, .1, 1);
      const beds = (bed * bed - .33) * 17 * run * strong * (.3 + .9 * hd) * (y < 0 ? 1.15 : .8);
      // Granite: whalebacks and knolls scoured smooth, cut by two sets of joints.
      const kn = Math.abs(n3(x / 250 + 9, z / 210)) + .42 * Math.abs(n4(x / 92, z / 80)), j1 = Math.abs(n2(b / 105, a / 900 + 40)), j2 = Math.abs(n3(a / 130 + 60, b / 1100)), joint = Math.max(1 - j1 / .055, 1 - j2 / .045, 0);
      const knolls = (.52 - kn) * 19 * hd + fbm(n4, x / 380, z / 380, 3) * 9 - joint * (3.2 + 2 * n2(x / 300, z / 300));
      h += lerp(beds, knolls, gr) * s.rugged;
      // Hills inland, and a shelf that is not a table.
      h += y > 0 ? fbm(n2, x / 800 + 20, z / 800, 4) * rel * .42 * sm(low * .7 + 30, low + 600, y) * (.5 + .5 * up) : fbm(n2, x / 1100 + 20, z / 1100, 4) * 2.6;
      hard[k] = clamp(hd + (gr > .5 ? .12 * n3(x / 80, z / 80) - .3 * joint : (strong - .5) * .5 - (1 - bed) * .12), .03, 1); gran[k] = gr;
      const lie = clamp(.5 + .9 * fbm(nz, x / 420 + 50, z / 420, 3) - .35 * hd * sm(.5, .9, bed * (1 - gr) + gr * kn), 0, 1.5);
      till[k] = Math.max(0, look('till', wx) * s.till * lie * (y < 0 ? .8 : 1)); rock[k] = h - till[k] * .35;
    }
    // Drumlins, drawn out along the ice's way: the ones at the shore, a field of them inland, some drowned.
    const ice = s.ice * Math.PI / 180, ix = Math.sin(ice), iz = -Math.cos(ice), drums = [], zAt = (x) => zMean + look('out', x);
    const lay = (x, z, len, wid, hgt) => drums.push({ x, z, len, wid, hgt, a: ice + (R() - .5) * .22 });
    for (const q of list) if (q.drum && s.drumlins > 0) { const a = Math.max(q.a, -half), b = Math.min(q.b, half), m = Math.max(1, Math.round((b - a) / 900)); for (let i = 0; i < m; i++) { const x = lerp(a, b, (i + .5) / m) + (R() - .5) * 120; lay(x, zAt(x) - 60 - 120 * R(), 760 + 240 * R(), 330 + 90 * R(), (23 + 10 * R()) * s.drumlins); } }
    const soft = (x) => 1 - look('gran', x) * .85, wild = Math.round(size * size / 1e6 * 1.5 * s.drumlins * 1.6);
    for (let i = 0; i < wild; i++) { const x = (R() - .5) * size, z = lerp(-half, half * .92, R()), inland = zAt(x) - z; if (R() > soft(x) || drums.some((d) => Math.hypot(d.x - x, d.z - z) < 560) || (inland > -200 && inland < 320)) continue; if (inland > 0 && inland < look('low', x) + 200) continue; lay(x, z, 620 + 380 * R(), 260 + 130 * R(), (15 + 13 * R()) * s.drumlins * (inland < 0 ? .75 : 1)); }
    // Islands: a knob of rock with a cap of till, close enough in for the waves to bring sand in behind it.
    const isles = []; for (const q of list) if (q.isle) { const x = lerp(Math.max(q.a, -half), Math.min(q.b, half), q.isle.at || .5), z = zAt(x) + (q.isle.off || 430); isles.push({ x, z, r: q.isle.r || 95, h: q.isle.h || 11, long: 1 }); }
    for (let i = 0, tries = 0; i < (s.isles || 0) && tries < 400; tries++) { const x = (R() - .5) * size * .96, r = 70 + 170 * R() ** 1.5, z = zAt(x) + 260 + r * 1.5 + 1500 * R() ** 1.3; if (z > half * .86 || isles.some((e) => Math.hypot(e.x - x, e.z - z) < (e.r + r) * 1.7)) continue; isles.push({ x, z, r, h: s.drown + 1.5 + r * .07 * (.5 + .9 * R()), long: 1.4 + 1.5 * R() }); i++; }
    const R0 = new Float32Array(rock);
    for (let k = 0; k < N; k++) {
      const x = (k % n) * cell - half, z = ((k / n) | 0) * cell - half;
      for (const d of drums) { const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz > d.len * d.len) continue; const c = Math.sin(d.a), e = -Math.cos(d.a), u = (dx * c + dz * e) / (d.len / 2), v = (-dx * e + dz * c) / (d.wid / 2), us = u < 0 ? u * 1.28 : u * .88, r2 = us * us + v * v; if (r2 < 1) { const q = (1 - r2) ** 1.25 * d.hgt * (1 + .08 * n3(x / 60, z / 60)); till[k] += q; hard[k] = Math.min(hard[k], lerp(hard[k], .35, sm(0, .3, 1 - r2))); } }
      for (const q of isles) { const dx = x - q.x, dz = z - q.z, r = (q.long > 1 ? Math.hypot((dx * ca + dz * sa) / q.long, (-dx * sa + dz * ca) * 1.15) : Math.hypot(dx * 1.25, dz)) / (q.r * (1 + .28 * n3(x / 90 + 4, z / 90))); if (r < 2.6) { const top = q.h * (1 - sm(.15, 1.15, r)) + (r < 1 ? 1.5 : 0) - 7.5 * sm(.85, 2.6, r); const b = Math.max(rock[k], lerp(top, rock[k], sm(1.5, 2.6, r))); if (b > rock[k]) { rock[k] = b; hard[k] = lerp(.95, hard[k], sm(1, 2.4, r)); till[k] *= sm(1, 2.2, r); } if (r < .8) till[k] += 2.2 * (1 - r); } }
    }
    // Rivers: a main valley down through each bay, going on over the shelf as it did when the shelf was land.
    const rivers = []; for (const q of list) if (q.river) { const x0 = lerp(Math.max(q.a, -half), Math.min(q.b, half), .42 + .2 * R()), ph = R() * 9, line = []; for (let t = 0; t <= 60; t++) { const z = -half + t / 60 * size, w = 210 * Math.sin(z / 620 + ph) + 90 * Math.sin(z / 270 + ph * 2), x = x0 + w * (z < zAt(x0) ? 1 : .55); line.push([x, z]); } const head = zAt(x0), L = K.smooth(line, 1), zt = (t) => -half + t * size;
      const bed = (t) => { const y = head - zt(t); return y > 0 ? 1.1 + Math.min(y * .0045, rel * .3) - 2.6 * sm(600, 0, y) : -1.6 - 1.2 * sm(0, 900, -y) + Math.min(0, (y + 700) * s.shelf * .00085) - .6; }; const H = new Float32Array(N); for (let k = 0; k < N; k++) H[k] = rock[k] + till[k];
      K.along(G, L, (t) => 260 + 120 * sm(.25, .6, t), (k, d, t) => { const w = 30 + 60 * sm(.25, .62, t), v = bed(t), e = d < w ? v : lerp(v, H[k], sm(w, 260 + 120 * sm(.25, .6, t), d)); if (e < H[k]) { const cut = H[k] - e, c1 = Math.min(cut, till[k] * .85); till[k] -= c1; rock[k] -= cut - c1; } });
      rivers.push({ line: L, head, x: x0, slot: q }); }
    // The lower sea's rivers and rain: the land, and the shelf down to where that sea stood, worn as land is.
    const H = new Float32Array(N), fixed = new Uint8Array(N); for (let k = 0; k < N; k++) { H[k] = rock[k] + till[k]; fixed[k] = H[k] < -s.lowstand ? 1 : 0; }
    if (s.wear > 0 && Ero) { const m = Math.min(n, 385), h = m === n ? H.slice() : K.resample(H, n, m), h0 = h.slice(), fx = new Uint8Array(m * m), so = m === n ? till.slice() : K.resample(till, n, m); for (let k = 0; k < m * m; k++) fx[k] = h[k] < -s.lowstand ? 1 : 0;
      Ero.erode(h, m, size / (m - 1), { strength: s.wear, fixed: fx, soft: so, floor: -s.lowstand + .05, seed: s.seed + 5 }); for (let k = 0; k < m * m; k++) h[k] -= h0[k]; const D = m === n ? h : K.resample(h, m, n);
      for (let k = 0; k < N; k++) { const d = clamp(D[k], -9, 4) * (1 - .45 * gran[k]); H[k] += d; if (d < 0) { const c = Math.min(-d, till[k]); till[k] -= c; rock[k] += d + c; } else till[k] += d; } }
    if (s.drown) for (let k = 0; k < N; k++) { rock[k] -= s.drown; H[k] -= s.drown; }
    for (let k = 0; k < N; k++) rock[k] = H[k] - till[k];
    return { G, H, rock, till, hard, gran, drums, isles, rivers, slots: list, zMean, ice: [ix, iz], R0 };
  }

  /** What a cubic metre of each ground breaks down to: [sand, gravel and cobble, boulders left behind, mud carried off]. */
  const YIELD = { till: [.42, .22, .06, .3], beds: [.25, .35, .2, .2], granite: [.3, .2, .5, 0], cliff: [.68, .06, .01, .25] };
  /**
   * The sea at the land for `years`, in `steps` rounds. L: what inherit() made; its H, rock and till are changed.
   * → { lag: boulders left on the bed (0..1), retreat: metres of height lost, sand / stone: volumes set free by column (m³), cut: total cut (m³), bluff: cut ground a cell, still standing at the shore }
   */
  function erode(s, L, level, trains) {
    const { G: { n, cell }, H, rock, till, hard, gran } = L, N = n * n, steps = clamp(Math.round(s.years / 110), s.years > 0 ? 4 : 0, 34), dt = steps ? s.years / steps : 0, lag = new Float32Array(N), worn = new Float32Array(N), sand = new Float64Array(n), stone = new Float64Array(n), jag = K.noise2(s.seed + 909), cliff = L.slots.some((q) => q.cliff); let cutAll = 0, mud = 0;
    const H0 = H.slice(), give = (k, v, y) => { const i = k % n; sand[i] += v * y[0]; stone[i] += v * y[1]; lag[k] = Math.min(1, lag[k] + v * y[2] / (cell * cell) * .5); mud += v * y[3]; cutAll += v; };
    let F = null; const vary = new Float32Array(N); for (let k = 0; k < N; k++) vary[k] = clamp(1 + 1.1 * jag((k % n) * cell / 130, ((k / n) | 0) * cell / 130) + .5 * jag((k % n) * cell / 34 + 9, ((k / n) | 0) * cell / 34), .15, 2.4);
    const hsRef = trains[0].height;
    for (let t = 0; t < steps; t++) {
      if (t % 3 === 0) F = W.field(H, n, cell, level, trains);
      const P = F.power, hit = [];
      for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
        const k = j * n + i, h = H[k] - level;
        if (h > -.35) { // at the edge: is it open to the sea, and how hard is it struck?
          let sides = 0, p = 0; for (const r of [k - 1, k + 1, k - n, k + n]) if (H[r] - level < -.3) { sides++; p = Math.max(p, P[r], P[k]); } for (const r of [k - n - 1, k - n + 1, k + n - 1, k + n + 1]) if (H[r] - level < -.3) { sides += .5; p = Math.max(p, P[r] * .7); }
          if (!sides || p < .4) continue;
          const soft = till[k] > .5 * Math.min(6, h + 2) ? 1 : 0, ke = soft ? 1 : .012 + .16 * (1 - hard[k]) ** 2 * (cliff ? 3.4 : 1), armour = 1 - .5 * lag[k];
          const rate = .2 * s.attack * ke * vary[k] * Math.min(2.2, p / 34) * armour * (.4 + .25 * sides) / (1 + Math.max(0, h - 6) * .035); // m a year
          worn[k] += rate * dt / cell; if (worn[k] >= 1) hit.push(k);
        } else if (h > -11) { // under water: soft ground planed down toward the depth the waves no longer stir, until stones cover it
          const want = -11, d = Math.max(0, .00052 * dt * s.attack * Math.min(1.8, F.hs[k] / hsRef * 1.6) * Math.exp(h / 4) * (1 - lag[k]) * (h - want) * .45), c = Math.min(d, till[k]); if (c > 0) { till[k] -= c; H[k] -= c; give(k, c * cell * cell, YIELD.till); }
        }
      }
      for (const k of hit) { worn[k] = 0; const to = level - .55 - .25 * vary[k], v = H[k] - to; if (v <= 0) continue; const c = Math.min(v, till[k]), r = v - c; till[k] -= c; rock[k] -= r; H[k] = to; if (c > 0) give(k, c * cell * cell, YIELD.till); if (r > 0) give(k, r * cell * cell, cliff && gran[k] < .5 ? YIELD.cliff : gran[k] > .5 ? YIELD.granite : YIELD.beds); }
    }
    // What is left standing at the edge comes down to the angle it can hold: till about 38°, rock far steeper.
    for (let t = 0; t < 14; t++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (H[k] < level - 2) continue; const hold = (till[k] > 1 ? .78 : 1.1 + 2.4 * hard[k]) * cell; for (const r of [k - 1, k + 1, k - n, k + n]) { const d = H[k] - H[r] - hold; if (d > .05 && H[r] < level + 30) { const m = d * .28, c = Math.min(m, till[k]); H[k] -= m; till[k] -= c; rock[k] -= m - c; H[r] += m * .8; till[r] += m * .8; } } }
    const retreat = new Float32Array(N); for (let k = 0; k < N; k++) retreat[k] = H[k] - H0[k];
    return { lag, retreat, sand, stone, cut: cutAll, mud, steps, field: F };
  }
  return { SLOT, YIELD, inherit, erode };
});
