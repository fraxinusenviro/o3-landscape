/* OZONE Terrain Lab's generator (1.94): an erosion-based landscape from a seed and a few dozen numbers.
 *
 *   1 BASE NOISE   domain-warped fBm blended with a ridged multifractal, shaped by a mask (open ground, a massif, a ridge
 *                  line or an island) and a valley exponent, in metres from 0 to the relief.
 *   2 STREAM POWER, 3 PARTICLES, 4 THERMAL   erosion.js, each pass's numbers set here (not from one strength).
 *
 * With a sea level, the sea (the ground below it joined to the edge) is the base level and is never changed; without one
 * the grid's edge is. The same settings always give the same ground, so a Studio square made from it is kept as its id
 * (`proc:terrain:<code>`) and made again when the project is opened.
 * Pure: no DOM. Runs in terrainlabworker.js, in Node for the tests, and on the page if a worker cannot start.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./erosion'));
  else root.OzoneTerrainGen = factory(root.OzoneErosion);
})(typeof self === 'object' ? self : this, function (Ero) {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const now = () => (typeof performance === 'object' ? performance.now() : Date.now());
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const GRIDS = [256, 512, 768, 1024, 1536, 2048], SHAPES = ['open', 'massif', 'ridge', 'island'];
  const SHAPE_LABEL = { open: 'Open terrain', massif: 'Massif (one upland)', ridge: 'Ridge line', island: 'Island (with sea)' };
  const COVERS = ['blanket', 'lowland', 'valleys', 'patchy'];
  const COVER_LABEL = { blanket: 'Blanket (everywhere it can lie)', lowland: 'Lowlands', valleys: 'Valleys and hollows', patchy: 'Patchy' };
  /** [key, code, min, max, default, step]: the settings, how each is written in the id, and its range. Lists are by index. */
  const FIELDS = [
    ['seed', 'sd', 1, 999999, 1337, 1], ['grid', 'gr', GRIDS, null, 512], ['extent', 'ex', 0.5, 72, 3, 0.5], ['relief', 'rl', 50, 2500, 700, 10],
    ['shape', 'sh', SHAPES, null, 'massif'], ['sea', 'se', 0, 60, 0, 1],
    ['scale', 'fs', 1, 8, 2.6, 0.1], ['octaves', 'oc', 3, 10, 8, 1], ['ridge', 'rg', 0, 1, 0.55, 0.01], ['warp', 'wp', 0, 1.5, 0.45, 0.01], ['valley', 'vx', 0.6, 3, 1.6, 0.05],
    ['stream', 'st', 0, 100, 50, 1], ['steps', 'ss', 0, 80, 30, 1],
    ['drops', 'dr', 0, 4, 1.4, 0.1], ['erode', 'er', 0.05, 1, 0.35, 0.01], ['brush', 'br', 1, 6, 3, 1],
    ['talus', 'ta', 15, 50, 34, 1], ['thermal', 'th', 0, 60, 10, 1],
    // GLACIAL TILL (1.97): its greatest thickness (m, 0 none), where it lies, the patches' share of the land and their size
    // (m, for patchy cover), how many times faster than the rock it wears, and the angle it stands at.
    ['till', 'tl', 0, 40, 0, 0.5], ['cover', 'tc', COVERS, null, 'patchy'], ['patch', 'tp', 0.1, 1, 0.5, 0.05], ['psize', 'tz', 50, 2000, 400, 10],
    ['soft', 'tk', 1, 8, 3, 0.1], ['ttalus', 'tt', 15, 40, 30, 1],
  ];
  const round = (v, step) => +(Math.round(v / step) * step).toFixed(4);
  function settings(o) {
    o = o || {}; const s = {};
    for (const [k, , a, b, d, step] of FIELDS) {
      if (Array.isArray(a)) { const v = typeof d === 'number' ? +o[k] : o[k]; s[k] = a.includes(v) ? v : d; continue; }
      const v = Number(o[k]); s[k] = Number.isFinite(v) && o[k] !== '' && o[k] != null ? round(clamp(v, a, b), step) : d;
    }
    return s;
  }
  /** The settings as a short code: each field's code and its value in steps ("sd1337-gr1-ex6-…"). */
  function encode(o) {
    const s = settings(o);
    return FIELDS.map(([k, c, a, , , step]) => c + (Array.isArray(a) ? a.indexOf(s[k]) : Math.round(s[k] / step))).join('-');
  }
  function decode(code) {
    const o = {};
    for (const t of String(code || '').split('-')) {
      const q = /^([a-z]{2})(\d+)$/.exec(t); if (!q) continue; const f = FIELDS.find((f) => f[1] === q[1]); if (!f) continue;
      o[f[0]] = Array.isArray(f[2]) ? f[2][+q[2]] : +q[2] * f[5];
    }
    return settings(o);
  }
  /** RANDOM (1.98): settings drawn from a seed, for a landscape whose middle is a Studio square `side` metres across. The
   *  landscape is about three squares wide, its nodes a metre or two apart, and its relief in proportion to its size, so
   *  the square is a believable hillside, valley or upland rather than a cliff or a plain. Every draw is a valid lab
   *  landscape: it opens in the lab as it is, and its id makes it again. */
  function random(seed, side) {
    const r = rng((seed | 0) * 7919 + 13), U = (a, b) => a + (b - a) * r(), pick = (a) => a[Math.floor(r() * a.length) % a.length];
    side = clamp(+side || 500, 100, 4000);
    const extent = clamp(Math.ceil((side * 3) / 500) / 2, 0.5, 8), grid = side <= 500 ? 768 : 1024; // about 2 m nodes for a small square, and quick to make
    const shape = pick(['open', 'massif', 'massif', 'ridge', 'ridge', 'island']), till = r() < 0.5 ? U(2, 14) : 0;
    return settings({ seed: 1 + Math.floor(r() * 999998), grid, extent, relief: clamp(extent * 1000 * U(0.04, 0.17), 50, 2500), shape, sea: shape === 'island' ? Math.round(U(14, 30)) : 0,
      scale: U(1.8, 4.6), octaves: 7 + Math.floor(r() * 3), ridge: U(0.15, 0.9), warp: U(0.15, 0.9), valley: U(1.1, 2.3),
      stream: Math.round(U(30, 75)), steps: 30, drops: U(0.6, 1.3), erode: U(0.25, 0.5), brush: 3, talus: Math.round(U(30, 38)), thermal: Math.round(U(6, 18)),
      till, cover: pick(COVERS), patch: U(0.3, 0.8), psize: Math.round(U(150, 800)), soft: U(2, 5), ttalus: Math.round(U(26, 34)) });
  }
  const sourceId = (o) => 'proc:terrain:' + encode(o);
  const parseSource = (s) => { const m = /^proc:terrain:([a-z0-9-]+)$/.exec(String(s || '')); return m ? decode(m[1]) : null; };

  /* --------------------------------------------------------------------------------------------------- base noise */
  function makeNoise(seed) {
    const r = rng(seed), a = new Uint8Array(256), p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { a[i] = i; const t = r() * Math.PI * 2; gx[i] = Math.cos(t); gy[i] = Math.sin(t); }
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; }
    for (let i = 0; i < 512; i++) p[i] = a[i & 255];
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
      const h00 = p[p[X] + Y], h10 = p[p[X + 1] + Y], h01 = p[p[X] + Y + 1], h11 = p[p[X + 1] + Y + 1];
      const n00 = gx[h00] * xf + gy[h00] * yf, n10 = gx[h10] * (xf - 1) + gy[h10] * yf, n01 = gx[h01] * xf + gy[h01] * (yf - 1), n11 = gx[h11] * (xf - 1) + gy[h11] * (yf - 1);
      const a0 = n00 + (n10 - n00) * u, a1 = n01 + (n11 - n01) * u; return 1.414 * (a0 + (a1 - a0) * v);
    };
  }
  function fbm(nz, x, y, oct) { let a = 1, f = 1, s = 0, t = 0; for (let o = 0; o < oct; o++) { s += a * nz(x * f + o * 17.3, y * f - o * 9.1); t += a; a *= 0.5; f *= 2.03; } return s / t; }
  function ridged(nz, x, y, oct) { let a = 1, f = 1, s = 0, t = 0, w = 1; for (let o = 0; o < oct; o++) { let v = 1 - Math.abs(nz(x * f - o * 11.7, y * f + o * 23.9)); v *= v; v *= w; w = clamp(v * 1.6, 0, 1); s += a * v; t += a; a *= 0.5; f *= 2.1; } return s / t; }

  /** The ground before erosion: n × n heights in metres, 0 to the relief. */
  function base(s) {
    const n = s.grid, nA = makeNoise(s.seed), nR = makeNoise(s.seed + 101), nW1 = makeNoise(s.seed + 202), nW2 = makeNoise(s.seed + 303), nS = makeNoise(s.seed + 404);
    const H = new Float32Array(n * n), f = s.scale, tilt = s.seed % 628 / 100;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / (n - 1), v = y / (n - 1);
      const wx = fbm(nW1, u * f * 1.1 + 3.1, v * f * 1.1, 4), wy = fbm(nW2, u * f * 1.1, v * f * 1.1 + 7.7, 4);
      const px = u * f + s.warp * wx, py = v * f + s.warp * wy;
      const e = (0.5 + 0.5 * fbm(nA, px, py, s.octaves)) * (1 - s.ridge) + ridged(nR, px * 0.85, py * 0.85, s.octaves) * s.ridge;
      const dx = u - 0.5, dy = v - 0.5;
      let h;
      if (s.shape === 'massif') { const d = Math.hypot(dx, dy) * 2, m = Math.max(0, 1 - d * d * 0.85) + 0.08 * (1 - d); h = e * (0.25 + 0.75 * m) + 0.35 * m; }
      else if (s.shape === 'ridge') { const c = Math.cos(tilt), sn = Math.sin(tilt), a = dx * c + dy * sn, b = -dx * sn + dy * c, d = Math.abs(b + 0.12 * Math.sin(a * 5.3 + s.seed)) * 2, m = Math.max(0, 1 - d * d * 1.4) + 0.1; h = e * (0.25 + 0.75 * m) + 0.35 * m; }
      else if (s.shape === 'island') { const d = Math.hypot(dx, dy) * 2 * (1 + 0.18 * fbm(nS, u * 3 + 9, v * 3, 3)), m = clamp(1 - Math.pow(d, 2.2), 0, 1); h = (e * (0.4 + 0.6 * m) + 0.25 * m) * Math.sqrt(m); }
      else h = e;
      H[y * n + x] = h;
    }
    let lo = Infinity, hi = -Infinity; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = hi > lo ? 1 / (hi - lo) : 1;
    for (let i = 0; i < H.length; i++) H[i] = Math.pow((H[i] - lo) * k, s.valley) * s.relief;
    return H;
  }

  /* ------------------------------------------------------------------------------------------------- glacial till */
  /**
   * GLACIAL TILL: how thick (m) the till lies on each cell of the bedrock B, before anything wears it. Where it lies:
   *   blanket   everywhere it can                     lowland   thinning out from a quarter to three fifths of the relief
   *   valleys   thick in hollows, a veneer elsewhere  patchy    in patches (a share `patch` of the ground it can lie on, `psize` metres across)
   * It does not stay on slopes past 22–38°, nor under the sea; and its top is hummocky (a gentle swell some 40 m across).
   */
  function tillMap(s, B, n, cell, sea, level) {
    const T = new Float32Array(n * n); if (!(s.till > 0)) return T;
    const nP = makeNoise(s.seed + 505), nH = makeNoise(s.seed + 606), sst = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    let lo = Infinity, hi = -Infinity; for (let k = 0; k < n * n; k++) if (!sea || !sea[k]) { if (B[k] < lo) lo = B[k]; if (B[k] > hi) hi = B[k]; } if (level != null) lo = Math.max(lo, level);
    const span = Math.max(1, hi - lo), size = cell * (n - 1);
    let blur = null;
    if (s.cover === 'valleys') { // the ground smoothed over some 300 m: a cell under it lies in a hollow
      const r = Math.max(2, Math.round(150 / cell)), tmp = new Float32Array(n * n); blur = new Float32Array(n * n);
      for (let y = 0; y < n; y++) { let a = 0; for (let x = -r; x <= r; x++) a += B[y * n + clamp(x, 0, n - 1)]; for (let x = 0; x < n; x++) { tmp[y * n + x] = a / (2 * r + 1); a += B[y * n + Math.min(n - 1, x + r + 1)] - B[y * n + Math.max(0, x - r)]; } }
      for (let x = 0; x < n; x++) { let a = 0; for (let y = -r; y <= r; y++) a += tmp[clamp(y, 0, n - 1) * n + x]; for (let y = 0; y < n; y++) { blur[y * n + x] = a / (2 * r + 1); a += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x]; } }
    }
    let P = null, th = 0;
    if (s.cover === 'patchy') { // a noise field, cut at the level that leaves a share `patch` of the land inside the patches
      P = new Float32Array(n * n); const f = size / s.psize, vals = [];
      // The share is of the ground till can lie on (under 30°), so a steep landscape still has the share asked for.
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, v = fbm(nP, x / (n - 1) * f + 5.3, y / (n - 1) * f - 2.9, 4); P[k] = v;
        if ((!sea || !sea[k]) && k % 7 === 0 && x > 0 && y > 0 && x < n - 1 && y < n - 1 && Math.hypot(B[k + 1] - B[k - 1], B[k + n] - B[k - n]) / (2 * cell) < 0.577) vals.push(v); }
      vals.sort((a, b) => a - b); th = vals.length ? vals[Math.min(vals.length - 1, Math.floor((1 - s.patch) * vals.length))] : 0;
    }
    const hf = size / 40;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = y * n + x; if (sea && sea[k]) continue;
      const gx = (B[y * n + Math.min(n - 1, x + 1)] - B[y * n + Math.max(0, x - 1)]) / (2 * cell), gy = (B[Math.min(n - 1, y + 1) * n + x] - B[Math.max(0, y - 1) * n + x]) / (2 * cell);
      const slope = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI; let m = 1 - sst(22, 38, slope); if (m <= 0) continue;
      if (s.cover === 'lowland') m *= 1 - sst(0.25, 0.6, (B[k] - lo) / span);
      else if (s.cover === 'valleys') m *= 0.15 + 0.85 * sst(0, 1, (blur[k] - B[k]) / Math.max(1, s.till));
      else if (s.cover === 'patchy') m *= sst(th - 0.04, th + 0.04, P[k]) * (0.55 + 0.45 * sst(th, th + 0.35, P[k])); // thicker toward a patch's middle
      if (m <= 0) continue;
      T[k] = s.till * m * (0.8 + 0.2 * fbm(nH, x / (n - 1) * hf, y / (n - 1) * hf, 2) * 2);
      if (T[k] < 0) T[k] = 0;
    }
    return T;
  }

  /** The sea: ground below `level` joined (four ways) to the grid's edge. Hollows inland stay land (they hold lakes). */
  function seaMask(H, n, level) {
    const sea = new Uint8Array(n * n), q = new Int32Array(n * n); let end = 0;
    const add = (k) => { if (!sea[k] && H[k] < level) { sea[k] = 1; q[end++] = k; } };
    for (let i = 0; i < n; i++) { add(i); add((n - 1) * n + i); add(i * n); add(i * n + n - 1); }
    for (let t = 0; t < end; t++) { const k = q[t], i = k % n, j = (k / n) | 0; if (i > 0) add(k - 1); if (i < n - 1) add(k + 1); if (j > 0) add(k - n); if (j < n - 1) add(k + n); }
    return sea;
  }

  /**
   * Make the landscape. hooks: { progress(message), stage(name, heights copy) }.
   * → { s, n, cell, size (m), level (m or null), H, base, sea (Uint8Array or null), change, A (m² drained), rcv, stages: [{ id, name, H }], ms,
   *     till0 (the till laid on the bedrock, m), soft (the loose ground left: till and what was laid down, m) — both null without till }
   */
  function generate(o, hooks) {
    hooks = hooks || {}; const s = settings(o), n = s.grid, size = s.extent * 1000, cell = size / (n - 1), say = hooks.progress || (() => {}), t0 = now(), ms = {};
    const stages = [], keep = (id, name, H) => { const c = H.slice(); stages.push({ id, name, H: c }); if (hooks.stage) hooks.stage(id, name, c); };
    say('Base noise…'); let t = now();
    const H = base(s); ms.base = Math.round(now() - t); keep('base', '1 Base noise', H);
    const level = s.sea > 0 ? s.relief * s.sea / 100 : null, sea = level == null ? null : seaMask(H, n, level), floor = level == null ? 0 : level + 0.05;
    // Till, laid on the bedrock (the base noise) before anything wears it; the sea is the bedrock's.
    let till0 = null; if (s.till > 0) { say('Laying the till…'); t = now(); till0 = tillMap(s, H, n, cell, sea, level); for (let k = 0; k < n * n; k++) H[k] += till0[k]; ms.till = Math.round(now() - t); keep('till', '2 + Till', H); }
    const o1 = till0 ? 1 : 0, names = { stream: `${2 + o1} + Stream power`, particles: `${3 + o1} + Particles`, thermal: `${4 + o1} + Thermal` };
    let last = now();
    const plan = { steps: s.steps, K: 0.004 * s.stream / 100, uplift: 0.012 * s.stream / 100, upliftBase: level || 0, drops: s.drops, life: Math.round(30 * Math.sqrt(n / 256)), exaggerate: 1, erodeRate: s.erode, depositRate: 0.3, brush: s.brush, talus: s.talus, thermalSteps: s.thermal, softK: s.soft, softTalus: s.ttalus };
    say('Stream-power erosion…');
    const r = Ero.erode(H, n, cell, { strength: 1, plan, fixed: sea, floor, seed: s.seed + 911, soft: till0,
      stage: (id, Hs) => { ms[id] = Math.round(now() - last); last = now(); keep(id, names[id], Hs); say(id === 'stream' ? 'Particle erosion…' : id === 'particles' ? 'Thermal erosion…' : 'Tracing the drainage…'); } });
    t = now(); const D = Ero.drainage(H, n, cell, { fixed: sea }); ms.drainage = Math.round(now() - t);
    ms.total = Math.round(now() - t0);
    // The change is from the ground as the erosion found it (with its till): what the rivers, rain and slumping did.
    return { s, n, cell, size, level, H, base: stages[0].H, sea, change: r.change, A: D.A, rcv: D.rcv, stages, ms, till0, soft: till0 ? r.soft : null };
  }

  /* ------------------------------------------------------------------------------------------------ Studio's square */
  /**
   * A square of the landscape, `side` metres, at its middle, as procworld.js's build() takes a world: heights, the sea's
   * level, and the larger streams as mapped watercourses. PW: procworld.js (for its landforms).
   */
  function world(R, side, PW) {
    const { n, cell, size, H, A, rcv, level, s } = R, half = size / 2;
    const ix = (x) => clamp((x + half) / cell, 0, n - 1.00001);
    function height(x, z) { const i = ix(x), j = ix(z), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; }
    let lo = Infinity; for (const v of H) if (v < lo) lo = v;
    const point = (k) => [(k % n) * cell - half, Math.floor(k / n) * cell - half];
    // Streams: cells draining more than 0.25 km² (or 2 % of the square), as lines from each head to where they join.
    const threshold = Math.max(250000, side * side * 0.02);
    function streams(reach) {
      const inside = (k) => { const [x, z] = point(k); return Math.max(Math.abs(x), Math.abs(z)) < reach; }, on = (k) => A[k] >= threshold && rcv[k] >= 0, heads = new Map(), links = [];
      for (let k = 0; k < n * n; k++) if (on(k) && inside(k)) { links.push(k); heads.set(rcv[k], (heads.get(rcv[k]) || 0) + 1); }
      const lines = [];
      for (const start of links) {
        if (heads.get(start) === 1) continue;
        const line = [point(start)]; line.area = [A[start]]; let k = start, guard = 0;
        do { k = rcv[k]; if (k < 0) break; line.push(point(k)); line.area.push(Math.max(A[k], line.area[line.area.length - 1])); /* the sea or the edge holds none: it is the river's */ } while (on(k) && heads.get(k) === 1 && ++guard < n * 4);
        if (line.length > 1) lines.push(line);
      }
      return lines;
    }
    const form = PW && PW.LANDFORMS ? PW.LANDFORMS[level != null ? 'coast' : 'hills'] : null;
    return { p: { seed: s.seed, size: side, relief: 1, forest: 'mixed' }, form, level, salt: level != null, height,
      surface: (x, z) => (level != null ? Math.max(height(x, z), level) : height(x, z)), floor: () => lo, stream: () => null, streams };
  }

  return { FIELDS, GRIDS, SHAPES, SHAPE_LABEL, COVERS, COVER_LABEL, tillMap, settings, random, encode, decode, sourceId, parseSource, base, seaMask, generate, world };
});
