/* Procedural Vegetation Engine — fern generator (VegFerns).
 *
 * A fern is built as the plant is built:
 *
 *   Fern
 *    └── crown / rhizome  (one vase-shaped crown, a creeping rhizome with tufts, or fronds scattered singly)
 *         └── frond       (stipe → rachis, an arching curve)
 *              └── pinna  (placed along the rachis by the blade outline; opposite or alternate)
 *                   └── pinnule / lobe   (deeply lobed, or a further division for bi- and tri-pinnate blades)
 *
 * Every lobe is real geometry. What makes one species look like itself is in the GEOMETRY RULES —
 * the blade outline (oblanceolate ostrich fern, a blade tapering to both ends in New York fern,
 * the broad triangle of bracken held flat on a tall stipe), the division (pinnatifid, once-pinnate
 * with wavy margins and a winged rachis, tri-pinnate), the crown (a shuttlecock, a creeping line,
 * scattered single fronds) and the fertile fronds (cinnamon spikes, the brown "interruption", beaded
 * sensitive-fern fronds) — not in colour or size alone.
 *
 * Geometry is built in METRES, then normalised to unit height like every other model; the plant's
 * height in metres is reported as stats.heightM, which is the instance scale that reproduces it.
 */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./core.js') : root.VegCore);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.VegFerns = m;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const { V, PART, Rand, hashSeed, clamp, lerp, smoothstep, dirFrom, MeshBuilder, blob, DEG, TAU } = C;
  const FERN_STAGES = ['fiddlehead', 'juvenile', 'mature', 'senescent'];

  /* Blade outlines: relative pinna length at position v along the blade (0 = lowest pinna, 1 = tip). */
  const OUTLINES = {
    // Ostrich fern: widest well above the middle, the pinnae dwindling gradually to the base, an abrupt tip.
    oblanceolate: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62) * 0.98), 1.1) * (0.25 + 0.75 * smoothstep(0, 0.75, v)) * (v > 0.9 ? 1 - (v - 0.9) * 6 : 1),
    // New York fern: tapering to BOTH ends, the lowest pinnae tiny.
    bothEnds: (v) => Math.pow(Math.sin(Math.PI * v), 1.6),
    // Cinnamon / interrupted: lanceolate, widest near the middle, an acute tip.
    lanceolate: (v) => Math.pow(Math.sin(Math.PI * (0.08 + 0.92 * v)), 0.85) * (1 - 0.35 * v),
    // Sensitive fern: broadly triangular-ovate, widest at the base.
    deltoid: (v) => Math.pow(1 - v, 0.75) * (0.75 + 0.25 * Math.sin(Math.PI * v)),
    // Bracken: broad triangle, the lowest pair longest.
    triangle: (v) => Math.pow(1 - v, 1.05),
  };

  const FERN_PRESETS = {
    ostrich: {
      name: 'Ostrich Fern', latin: 'Matteuccia struthiopteris',
      frond: { count: 8, length: 1.25, width: 0.3, stipe: 0.12, arch: 0.55, incl: 26, inclSpread: 10, outline: 'oblanceolate', twist: 0.1 },
      pinna: { pairs: 34, angle: 74, arrangement: 'alternate', division: 'pinnatifid', lobes: 18, lobeShape: 'oblong', lobeAngle: 72, curl: 0.12 },
      crown: { kind: 'crown', radius: 0.05 },
      fertile: { kind: 'ostrich', count: 2, length: 0.5, seasons: ['summer', 'autumn', 'winter'] },
      colors: { summer: [[0.20, 0.38, 0.12], [0.30, 0.20, 0.10]], spring: [[0.30, 0.48, 0.14], [0.36, 0.26, 0.12]], autumn: [[0.48, 0.42, 0.14], [0.30, 0.19, 0.09]] },
      render: { wind: [0.03, 0.035, 3.1], trans: 0.6 },
    },
    nyfern: {
      name: 'New York Fern', latin: 'Parathelypteris noveboracensis',
      frond: { count: 12, length: 0.5, width: 0.24, stipe: 0.12, arch: 0.45, incl: 44, inclSpread: 14, outline: 'bothEnds', twist: 0.15 },
      pinna: { pairs: 24, angle: 82, arrangement: 'alternate', division: 'pinnatifid', lobes: 11, lobeShape: 'oblong', lobeAngle: 70, curl: 0.06 },
      crown: { kind: 'creeping', tufts: 3, spread: 0.45, radius: 0.03 },
      fertile: null,
      colors: { summer: [[0.36, 0.52, 0.16], [0.52, 0.48, 0.20]], spring: [[0.40, 0.58, 0.18], [0.52, 0.50, 0.22]], autumn: [[0.66, 0.58, 0.28], [0.56, 0.42, 0.20]] },
      render: { wind: [0.035, 0.04, 3.3], trans: 0.65 },
    },
    cinnamon: {
      name: 'Cinnamon Fern', latin: 'Osmundastrum cinnamomeum',
      frond: { count: 9, length: 1.0, width: 0.24, stipe: 0.3, arch: 0.35, incl: 24, inclSpread: 9, outline: 'lanceolate', twist: 0.1 },
      pinna: { pairs: 22, angle: 70, arrangement: 'alternate', division: 'pinnatifid', lobes: 15, lobeShape: 'round', lobeAngle: 78, curl: 0.08, tuft: true },
      crown: { kind: 'crown', radius: 0.07 },
      fertile: { kind: 'spike', count: 3, length: 0.85, seasons: ['spring', 'summer'] },
      colors: { summer: [[0.21, 0.38, 0.13], [0.55, 0.30, 0.12]], spring: [[0.30, 0.48, 0.15], [0.60, 0.34, 0.12]], autumn: [[0.70, 0.50, 0.14], [0.52, 0.30, 0.12]] },
      render: { wind: [0.025, 0.03, 3.0], trans: 0.55 },
    },
    sensitive: {
      name: 'Sensitive Fern', latin: 'Onoclea sensibilis',
      frond: { count: 6, length: 0.62, width: 0.62, stipe: 0.5, arch: 0.25, incl: 18, inclSpread: 12, outline: 'deltoid', twist: 0.25, bladeTilt: 38 },
      pinna: { pairs: 10, angle: 64, arrangement: 'opposite', division: 'lobed', lobes: 7, lobeShape: 'wavy', lobeAngle: 0, curl: 0.04, winged: true },
      crown: { kind: 'scattered', spread: 0.55, radius: 0.02 },
      fertile: { kind: 'beaded', count: 1, length: 0.4, seasons: ['summer', 'autumn', 'winter'] },
      colors: { summer: [[0.30, 0.48, 0.17], [0.32, 0.22, 0.12]], spring: [[0.36, 0.55, 0.19], [0.34, 0.24, 0.13]], autumn: [[0.56, 0.48, 0.20], [0.30, 0.20, 0.11]] },
      render: { wind: [0.02, 0.03, 2.8], trans: 0.55 },
    },
    bracken: {
      name: 'Bracken', latin: 'Pteridium aquilinum',
      frond: { count: 3, length: 1.15, width: 0.95, stipe: 0.46, arch: 0.12, incl: 9, inclSpread: 6, outline: 'triangle', twist: 0.2, bladeTilt: 62 },
      pinna: { pairs: 9, angle: 58, arrangement: 'opposite', division: 'tripinnate', lobes: 12, lobeShape: 'narrow', lobeAngle: 62, curl: 0.05 },
      crown: { kind: 'scattered', spread: 0.9, radius: 0.02 },
      fertile: null,
      colors: { summer: [[0.24, 0.40, 0.12], [0.50, 0.36, 0.16]], spring: [[0.32, 0.50, 0.14], [0.50, 0.38, 0.17]], autumn: [[0.66, 0.44, 0.16], [0.48, 0.28, 0.12]] },
      render: { wind: [0.02, 0.025, 2.6], trans: 0.45 },
    },
    interrupted: {
      name: 'Interrupted Fern', latin: 'Claytosmunda claytoniana',
      frond: { count: 9, length: 0.95, width: 0.26, stipe: 0.25, arch: 0.6, incl: 30, inclSpread: 10, outline: 'lanceolate', twist: 0.12 },
      pinna: { pairs: 20, angle: 72, arrangement: 'opposite', division: 'pinnatifid', lobes: 13, lobeShape: 'round', lobeAngle: 80, curl: 0.08 },
      crown: { kind: 'crown', radius: 0.07 },
      fertile: { kind: 'interrupted', count: 3, pairs: [0.28, 0.46], seasons: ['spring', 'summer', 'autumn'] },
      colors: { summer: [[0.22, 0.40, 0.14], [0.22, 0.16, 0.10]], spring: [[0.30, 0.50, 0.16], [0.24, 0.18, 0.10]], autumn: [[0.62, 0.52, 0.18], [0.26, 0.18, 0.10]] },
      render: { wind: [0.03, 0.035, 3.1], trans: 0.6 },
    },
  };

  const FERN_STAGE_MODS = {
    fiddlehead: { size: 0.45, fronds: 0.6, croziers: 1, arch: 0.6, unfurl: 0.45, fertile: 0 },
    juvenile: { size: 0.6, fronds: 0.7, croziers: 0, arch: 0.85, unfurl: 1, fertile: 0 },
    mature: { size: 1, fronds: 1, croziers: 0, arch: 1, unfurl: 1, fertile: 1 },
    senescent: { size: 1, fronds: 0.9, croziers: 0, arch: 1.7, unfurl: 1, fertile: 1, flop: 0.3 },
  };

  const FERN_SCHEMA = [
    { key: 'frond.count', label: 'Number of fronds', min: 1, max: 24, step: 1, group: 'Fronds' },
    { key: 'frond.length', label: 'Frond length', unit: 'm', min: 0.1, max: 2.2, step: 0.01, group: 'Fronds' },
    { key: 'frond.width', label: 'Frond width', unit: '× L', min: 0.08, max: 1.2, step: 0.01, group: 'Fronds' },
    { key: 'frond.stipe', label: 'Stipe length', unit: '× L', min: 0.02, max: 0.7, step: 0.01, group: 'Fronds' },
    { key: 'frond.arch', label: 'Rachis curvature', min: 0, max: 1.5, step: 0.02, group: 'Fronds' },
    { key: 'frond.incl', label: 'Frond inclination', unit: '°', min: 0, max: 80, step: 1, group: 'Fronds' },
    { key: 'frond.inclSpread', label: 'Frond spread', unit: '°', min: 0, max: 35, step: 1, group: 'Fronds' },
    { key: 'pinna.pairs', label: 'Pinna count (pairs)', min: 3, max: 50, step: 1, group: 'Pinnae' },
    { key: 'pinna.angle', label: 'Pinna angle', unit: '°', min: 30, max: 95, step: 1, group: 'Pinnae' },
    { key: 'pinna.lobes', label: 'Pinnule count', min: 2, max: 30, step: 1, group: 'Pinnae' },
    { key: 'pinna.curl', label: 'Pinna curl', min: 0, max: 0.5, step: 0.01, group: 'Pinnae' },
    { key: 'detail', label: 'Pinnule detail', min: 0.3, max: 2, step: 0.05, group: 'Pinnae' },
    { key: 'symmetry', label: 'Crown symmetry', min: 0, max: 1, step: 0.05, group: 'Crown' },
    { key: 'scale', label: 'Overall scale', min: 0.3, max: 2, step: 0.05, group: 'Crown' },
    { key: 'variation', label: 'Randomization strength', min: 0, max: 1, step: 0.05, group: 'Variation' },
  ];

  const deepCopy = (o) => JSON.parse(JSON.stringify(o));
  function getPath(o, key) { return key.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o); }
  function mergeDeep(a, b) { for (const k of Object.keys(b || {})) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') mergeDeep(a[k], b[k]); else a[k] = deepCopy(b[k]); } return a; }

  function resolveFernParams(speciesId, opts = {}) {
    const preset = FERN_PRESETS[speciesId]; if (!preset) throw new Error('Unknown fern species ' + speciesId);
    const stage = opts.stage || 'mature', M = FERN_STAGE_MODS[stage]; if (!M) throw new Error('Unknown fern stage ' + stage);
    const P = deepCopy(preset); P.id = speciesId; P.stage = stage; P.seed = opts.seed >>> 0;
    P.season = opts.season || (stage === 'fiddlehead' ? 'spring' : stage === 'senescent' ? 'autumn' : 'summer');
    P.variation = 0.5; P.detail = 1; P.symmetry = 0.5; P.scale = 1;
    P.frond.count = Math.max(1, Math.round(preset.frond.count * M.fronds));
    P.frond.length *= M.size; P.frond.arch *= M.arch;
    const ov = opts.params || {};
    mergeDeep(P, ov);
    const r = new Rand(hashSeed('fern-envelope', speciesId, stage, P.seed)), v = P.variation;
    const jit = (key, amt) => { if (getPath(ov, key) != null) return; const ks = key.split('.'); const o = ks.slice(0, -1).reduce((a, k) => a[k], P); o[ks[ks.length - 1]] *= 1 + amt * v * r.normal() * 0.5; };
    jit('frond.length', 0.25); jit('frond.width', 0.15); jit('frond.arch', 0.3); jit('frond.incl', 0.3);
    if (getPath(ov, 'frond.count') == null) P.frond.count = Math.max(1, Math.round(P.frond.count * (1 + 0.3 * v * r.normal() * 0.5)));
    P.frond.length *= P.scale;
    P.stageMods = M;
    return P;
  }

  /* ---------------------------------------------------------------- geometry helpers */
  const leafVert = (p, n, col, bright, ao) => ({ p, n, u: col, v: bright, part: PART.LEAF, ao });
  // Thin coloured tube (stipe, rachis, crozier): LEAF part so it takes the material's colours.
  function stalk(M, pts, radii, sides, col, ao) {
    const start = M.n;
    C.tube(M, pts, radii, sides, PART.LEAF, () => ao);
    for (let o = start * 10; o < M.n * 10; o += 10) { M.a[o + 6] = col; M.a[o + 7] = 0.85; }
  }
  // Lobe polygon in a local frame: base at o, pointing along `dir`, width across `side`, lying in the plane with normal `nrm`.
  function lobe(M, o, dir, side, nrm, len, wid, shape, col, ao, detail) {
    // A slightly keeled pinnule. Keep the vein lit and vary the
    // normal across the two faces, even on a two-triangle leaflet.
    const vertex = (x, y) => {
      const crown = wid * (0.12 * Math.sin(Math.PI * y) - 0.32 * x * x) - 0.052 * len * y * y;
      const point = V.add(o, V.add(V.mul(dir, y * len), V.add(V.mul(side, x * wid), V.mul(nrm, crown))));
      const normal = V.norm(V.add(nrm, V.add(V.mul(side, x * .62), V.mul(dir, (y - .4) * .22))));
      return leafVert(point, normal, col, 1.03 + .09 * y - .28 * Math.abs(x), ao * (.9 + .1 * y));
    };
    if (detail < .8) {
      const root = vertex(0, 0), tip = vertex(.04, 1), broad = shape === 'narrow' ? .37 : .51;
      M.tri(root, vertex(-broad, .43), tip);
      M.tri(root, tip, vertex(broad, .53));
      return;
    }
    let outline;
    if (shape === 'round') outline = [[-0.5, 0], [-0.52, 0.45], [-0.3, 0.85], [0, 1], [0.3, 0.85], [0.52, 0.45], [0.5, 0]];
    else if (shape === 'narrow') outline = [[-0.5, 0], [-0.4, 0.55], [0, 1], [0.4, 0.55], [0.5, 0]];
    else outline = [[-0.5, 0], [-0.48, 0.6], [-0.25, 0.92], [0.05, 1], [0.32, 0.86], [0.5, 0.5], [0.5, 0]];
    const c = vertex(0, .35);
    for (let i = 0; i < outline.length; i++) M.tri(c, vertex(...outline[i]), vertex(...outline[(i+1)%outline.length]));
  }
  // A strip along a polyline of centres with half-widths: lamina along a midrib (pinna wing, winged rachis, LOD silhouettes).
  function strip(M, centres, halfW, side, nrm, col, ao, serrate = 0) {
    // Share both edge positions and their normals along the rachis.
    let prev;
    for (let i = 0; i < centres.length; i++) {
      const t = i / (centres.length-1), roll = Math.sin(4.3*t + col*7) * .12;
      const edge = sign => {
        const w = halfW[i]*(1+(i%2 ? serrate : 0));
        const p = V.add(centres[i],V.add(V.mul(side[i], w*sign),V.mul(nrm[i],w*(roll*sign-.08))));
        const n = V.norm(V.add(nrm[i],V.mul(side[i],.29*sign-roll)));
        return leafVert(p,n,col,.87+.17*t+.05*sign,ao*(.85+.15*t));
      };
      const row = [edge(-1),edge(1)];
      if(prev) M.quad(prev[0],prev[1],row[1],row[0]);
      prev=row;
    }
  }

  /* An arching rachis: integrated heading bent down (arch) more toward the tip. Returns points and frames. */
  function rachisCurve(base, azimuth, incl, length, arch, twist, n, rng, flop) {
    const pts = [base], tans = [];
    let d = dirFrom(azimuth, incl * DEG), p = base;
    const out = [Math.cos(azimuth), 0, Math.sin(azimuth)], step = length / n;
    for (let i = 1; i <= n; i++) {
      const s = i / n;
      d = V.norm(V.add(d, V.add(V.mul([0, -1, 0], arch * step / length * 2.6 * Math.pow(s, 0.9) * (1 + flop)), V.mul(out, arch * 0.4 * step / length))));
      d = V.norm(V.add(d, [rng.normal() * 0.01, 0, rng.normal() * 0.01]));
      let np = V.add(p, V.mul(d, step));
      if (np[1] < 0.015) { np = [np[0], 0.015, np[2]]; d = V.norm([d[0], 0.02, d[2]]); }
      pts.push(np); p = np;
    }
    for (let i = 0; i < pts.length; i++) tans.push(V.norm(V.sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])));
    // Blade frame: side is horizontal-ish across the rachis, the blade normal faces up, turned by a slow twist.
    const sides = [], norms = [];
    for (let i = 0; i < pts.length; i++) {
      const t = tans[i]; let s = V.cross(t, [0, 1, 0]); if (V.len(s) < 1e-4) s = [Math.sin(azimuth), 0, -Math.cos(azimuth)]; s = V.norm(s);
      let nb = V.norm(V.cross(s, t)); if (nb[1] < 0) nb = V.mul(nb, -1);
      const tw = twist * (i / pts.length) * 0.6; s = V.norm(V.rot(s, t, tw)); nb = V.norm(V.rot(nb, t, tw));
      sides.push(s); norms.push(nb);
    }
    return { pts, tans, sides, norms };
  }
  const sampleAt = (arr, f) => { const x = clamp(f, 0, 1) * (arr.length - 1), i = Math.min(arr.length - 2, Math.floor(x)), k = x - i; return V.lerp(arr[i], arr[i + 1], k); };

  /* ---------------------------------------------------------------- pinnae */
  function pinnaGeometry(M, P, o, dirP, nrm, len, wid, rng, lod, fertile, col, ao) {
    const pin = P.pinna, detail = P.detail;
    const side = V.norm(V.cross(nrm, dirP));
    // The pinna curls: its tip lifts slightly out of the blade plane and droops.
    const curl = (s) => V.add(V.mul(nrm, pin.curl * len * s * s * 0.6), [0, -pin.curl * len * s * s * 0.4, 0]);
    const at = (s) => V.add(V.add(o, V.mul(dirP, s * len)), curl(s));
    if (fertile) {
      // Fertile pinnae: contracted, dark, bead-like — short ascending segments along the axis.
      const k = lod === 0 ? 5 : 2;
      for (let i = 0; i < k; i++) { const s = (i + 0.5) / k, c = at(s); lobe(M, c, V.norm(V.add(dirP, V.mul(nrm, 0.5))), side, nrm, wid * 0.9, wid * 0.55, 'round', 1, ao * 0.9, lod === 0 ? 1 : 0.5); }
      return;
    }
    if (lod >= 2) return;
    if (lod === 1 || pin.division === 'lobed') {
      // A lamina with a lobed margin: the whole pinna as one strip (LOD 1 for every fern; LOD 0 for once-pinnate blades).
      const n = lod === 1 ? 5 : clamp(Math.round(pin.lobes * Math.max(0.6, detail)), 4, 18);
      const cs = [], hw = [], sd = [], nr = [];
      for (let i = 0; i <= n; i++) {
        const s = i / n, prof = pin.division === 'lobed' ? Math.sin(Math.PI * Math.min(1, 0.2 + s * 0.85)) * (1 - 0.3 * s) : Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * s)), 0.7) * (1 - 0.6 * s);
        const wave = pin.lobeShape === 'wavy' ? 0.22 * Math.sin(s * Math.PI * pin.lobes) : 0;
        cs.push(at(s)); hw.push(wid * Math.max(0.05, prof + wave)); sd.push(side); nr.push(nrm);
      }
      strip(M, cs, hw, sd, nr, col, ao, lod === 1 ? 0.25 : 0);
      return;
    }
    // LOD 0, pinnatifid or further divided: a narrow wing along the costa and lobes (pinnules) along it.
    const nL = clamp(Math.round(pin.lobes * Math.min(1.5, detail)), 3, 32);
    const deep = pin.division === 'bipinnate' || pin.division === 'tripinnate';
    { // Even fully divided blades need a continuous costa between pinnules.
      const wingN = Math.max(2, Math.round(nL / 3)), cs = [], hw = [], sd = [], nr = [];
      for (let i = 0; i <= wingN; i++) { const s = i / wingN; cs.push(at(s)); hw.push((deep ? .025 : .16) * wid * (1 - .7 * s) + .00045); sd.push(side); nr.push(nrm); }
      strip(M, cs, hw, sd, nr, col, ao);
    }
    for (let i = 0; i < nL; i++) {
      const s = (i + 0.5) / nL, taper = Math.pow(1 - s, 0.55) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, s + 0.35)));
      const base = at(s);
      for (const sgn of [-1, 1]) {
        const ang = (pin.lobeAngle || 70) * DEG, ld = V.norm(V.add(V.mul(dirP, Math.cos(ang)), V.mul(side, sgn * Math.sin(ang))));
        const lsd = V.norm(V.cross(nrm, ld)), lLen = wid * 0.98 * taper, lW = (len / nL) * (deep ? 0.9 : 1.15);
        if (deep && lLen > 0.012) {
          // Bracken: each pinnule is itself pinnatifid — a midrib carrying small lobes.
          const k = clamp(Math.round(5 * detail * Math.min(1, lLen / 0.06)), 2, 8);
          { const cs = [], hw = [], sd = [], nr = []; for (let q = 0; q <= 2; q++) { cs.push(V.add(base, V.mul(ld, q / 2 * lLen))); hw.push(lLen * 0.09 * (1 - 0.6 * q / 2)); sd.push(lsd); nr.push(nrm); } strip(M, cs, hw, sd, nr, col, ao); }
          for (let q = 0; q < k; q++) { const t2 = (q + 0.5) / k, b2 = V.add(base, V.mul(ld, t2 * lLen)), tp = 1 - 0.75 * t2;
            for (const s2 of [-1, 1]) { const ld2 = V.norm(V.add(V.mul(ld, 0.55), V.mul(lsd, s2 * 0.83))); lobe(M, b2, ld2, V.norm(V.cross(nrm, ld2)), nrm, lLen / k * 1.5 * tp, lLen / k * 0.9, 'narrow', col, ao, detail); } }
        } else lobe(M, base, ld, lsd, nrm, lLen, lW, pin.lobeShape, col, ao, detail);
      }
    }
    if (pin.tuft) { // cinnamon fern: a woolly cinnamon tuft at the base of each pinna
      lobe(M, o, V.norm(V.sub(V.mul(nrm, 0.6), V.mul(dirP, 0.3))), side, nrm, wid * 0.22, wid * 0.18, 'round', 0.85, ao * 0.8, 0.5);
    }
  }

  function crozier(M, base, azimuth, size, col, ao) {
    // Fiddlehead: a stalk rising into a tight logarithmic coil, lying in the vertical plane of its azimuth.
    const out = [Math.cos(azimuth), 0, Math.sin(azimuth)], pts = [], rad = [];
    const stalkH = size * 0.75;
    for (let i = 0; i <= 6; i++) { pts.push(V.add(base, [out[0] * size * 0.04 * i / 6, stalkH * i / 6, out[2] * size * 0.04 * i / 6])); rad.push(size * 0.035); }
    const top = pts[pts.length - 1], R0 = size * 0.16;
    for (let i = 1; i <= 22; i++) {
      const a = (i / 22) * TAU * 1.6, r = R0 * Math.exp(-a * 0.32);
      const cx = Math.sin(a) * r, cy = (1 - Math.cos(a)) * r;
      pts.push(V.add(top, [out[0] * cx, cy * 0.9, out[2] * cx])); rad.push(size * 0.035 * Math.exp(-a * 0.18) + 0.0015);
    }
    stalk(M, pts, rad, 5, col, ao);
  }

  /* ---------------------------------------------------------------- the plant */
  function frondBases(P, rng) {
    const n = P.frond.count, cr = P.crown, out = [];
    if (cr.kind === 'crown') {
      for (let i = 0; i < n; i++) { const a = i * 2.399963 + (1 - P.symmetry) * rng.normal() * 0.6; out.push({ p: [Math.cos(a) * cr.radius, 0.02, Math.sin(a) * cr.radius], az: a }); }
    } else if (cr.kind === 'creeping') {
      // Tufts along a creeping rhizome: each tuft is a little crown of its own.
      const tufts = Math.max(1, cr.tufts), dir = rng.range(0, TAU), per = Math.ceil(n / tufts);
      for (let t = 0; t < tufts; t++) {
        const d = (t / Math.max(1, tufts - 1) - 0.5) * cr.spread * P.scale, c = [Math.cos(dir) * d + rng.normal() * 0.04, 0.02, Math.sin(dir) * d + rng.normal() * 0.04];
        for (let i = 0; i < per && out.length < n; i++) { const a = i * 2.399963 + t * 1.3 + rng.normal() * 0.5; out.push({ p: V.add(c, [Math.cos(a) * cr.radius, 0, Math.sin(a) * cr.radius]), az: a }); }
      }
    } else {
      // Fronds arising singly from a deep rhizome, scattered over a patch.
      for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.5) / n) * cr.spread * 0.5 * P.scale, a = i * 2.399963 + rng.normal() * 0.4; out.push({ p: [Math.cos(a) * r, 0.02, Math.sin(a) * r], az: rng.range(0, TAU) }); }
    }
    return out;
  }

  function buildFern(P, lod) {
    const M = new MeshBuilder(lod === 0 ? 1 << 15 : 1 << 11), rng = new Rand(hashSeed('fern', P.id, P.stage, P.seed));
    const F = P.frond, pin = P.pinna, SM = P.stageMods, fert = P.fertile;
    const bases = frondBases(P, rng);
    const fertileNow = fert && SM.fertile && fert.seasons.includes(P.season);
    const fertileSet = new Set();
    if (fertileNow && fert.kind === 'interrupted') for (let i = 0; i < Math.min(fert.count, bases.length); i++) fertileSet.add(i);
    const ringN = lod === 0 ? 26 : lod === 1 ? 12 : 8;
    bases.forEach((b, fi) => {
      const fr = rng.fork('frond' + fi);
      const isInterrupted = fertileSet.has(fi);
      const inner = isInterrupted || (P.crown.kind === 'crown' && fi < 2);
      const L = F.length * (0.78 + 0.35 * fr.next()) * (isInterrupted ? 1.12 : 1) * (SM.unfurl < 1 ? SM.unfurl : 1);
      const incl = clamp(F.incl + (fr.next() * 2 - 1) * F.inclSpread - (inner ? 8 : 0), 0, 85);
      if (SM.croziers && fr.next() < 0.55) { if (lod <= 1) crozier(M, b.p, b.az, F.length * 0.35 * (0.7 + 0.5 * fr.next()), 0.1, 0.8); return; }
      const curve = rachisCurve(b.p, b.az, incl, L, F.arch * (inner ? 0.75 : 1), F.twist + (F.bladeTilt ? 0 : 0), ringN, fr, SM.flop ? SM.flop * fr.next() : 0);
      const stipeF = F.stipe;
      // Blade tilt (bracken, sensitive fern): above the stipe the blade turns toward horizontal.
      if (F.bladeTilt) {
        const k0 = Math.round(stipeF * ringN), out = [Math.cos(b.az), 0, Math.sin(b.az)], tilt = F.bladeTilt * DEG;
        let d = V.norm(V.add(V.mul([0, 1, 0], Math.cos(tilt)), V.mul(out, Math.sin(tilt)))), p = curve.pts[k0];
        const step = L / ringN;
        for (let i = k0 + 1; i < curve.pts.length; i++) { d = V.norm(V.add(d, [0, -F.arch * 0.08, 0])); p = V.add(p, V.mul(d, step)); curve.pts[i] = p; curve.tans[i] = d; }
        for (let i = k0; i < curve.pts.length; i++) { let s = V.norm(V.cross(curve.tans[i], [0, 1, 0])); let nb = V.norm(V.cross(s, curve.tans[i])); if (nb[1] < 0) nb = V.mul(nb, -1); curve.sides[i] = s; curve.norms[i] = nb; }
      }
      const ao = 0.55 + 0.45 * (inner ? 0.6 : 1);
      // stipe + rachis
      if (lod <= 1) {
        const rad = curve.pts.map((_, i) => Math.max(.00038, (.0014 + .0027 * L) * (1 - .88 * i / ringN)));
        stalk(M, curve.pts, rad, lod === 0 ? 4 : 3, P.id === 'cinnamon' ? 0.3 : 0.12, ao);
      }
      const wMax = F.width * L * 0.5;
      if (lod === 2) {
        // Far: the blade outline as one strip.
        const cs = [], hw = [], sd = [], nr = [], n = 8;
        for (let i = 0; i <= n; i++) { const v = i / n, f = stipeF + v * (1 - stipeF); cs.push(sampleAt(curve.pts, f)); hw.push(Math.max(0.002, wMax * OUTLINES[F.outline](v) * 0.85)); sd.push(sampleAt(curve.sides, f)); nr.push(V.norm(V.add(sampleAt(curve.norms, f), [0, 0.6, 0]))); }
        cs.unshift(curve.pts[0]); hw.unshift(0.003); sd.unshift(curve.sides[0]); nr.unshift(curve.norms[0]);
        strip(M, cs, hw, sd, nr, isInterrupted ? 0.3 : 0.08, ao);
        return;
      }
      const pairs = Math.max(2, Math.round(pin.pairs * (lod === 1 ? 0.5 : 1)));
      const opposite = pin.arrangement === 'opposite';
      for (let k = 0; k < pairs; k++) {
        for (const sgn of [-1, 1]) {
          const v = (k + 0.5 + (opposite ? 0 : sgn * 0.22)) / pairs; if (v <= 0 || v >= 1) continue;
          const f = stipeF + v * (1 - stipeF), o = sampleAt(curve.pts, f), t = V.norm(sampleAt(curve.tans, f)), s = V.norm(sampleAt(curve.sides, f)), nb = V.norm(sampleAt(curve.norms, f));
          let rel = OUTLINES[F.outline](v); if (rel < 0.02) continue;
          // Bracken: the lowest pair is much larger (the three-part triangle), the next pairs scaled down.
          if (pin.division === 'tripinnate') rel *= k === 0 ? 1.25 : 0.9;
          const asym = Math.sin(2.41*k + fi*4.6 + sgn);
          const plen = wMax * rel * (1 + .061*asym), ang = pin.angle * DEG * (1 - .15*v) + .052*asym;
          const dirP = V.norm(V.add(V.mul(t, Math.cos(ang)), V.mul(s, sgn * Math.sin(ang))));
          const fertilePinna = isInterrupted && fertileNow && v >= fert.pairs[0] && v <= fert.pairs[1];
          const col = fertilePinna ? 1 : clamp(0.05 + 0.15 * fr.next() + 0.12 * v, 0, 0.35);
          const pw = Math.max(0.004, (pin.division === 'lobed' ? plen * 0.32 : pin.division === 'tripinnate' ? plen * 0.42 : (L * (1 - stipeF) / pairs) * 1.1));
          pinnaGeometry(M, P, o, dirP, V.rot(nb, dirP, sgn*(.14+.09*asym)), plen * (fertilePinna ? 0.55 : 1), fertilePinna ? pw * 0.6 : pw, fr, lod, fertilePinna, col, ao*(.84+.16*v));
        }
      }
      if (pin.winged && lod <= 1) {
        // Sensitive fern: the rachis is winged with leafy tissue, widest toward the tip.
        const cs = [], hw = [], sd = [], nr = [], n = lod === 0 ? 14 : 6;
        for (let i = 0; i <= n; i++) { const v = i / n, f = stipeF + v * (1 - stipeF); cs.push(sampleAt(curve.pts, f)); hw.push(wMax * 0.09 * (0.3 + v)); sd.push(sampleAt(curve.sides, f)); nr.push(sampleAt(curve.norms, f)); }
        strip(M, cs, hw, sd, nr, 0.08, ao);
      }
    });
    // Separate fertile fronds: ostrich (stiff, brown, pinnae rolled into pods), cinnamon spikes, sensitive-fern bead sticks.
    if (fertileNow && fert.kind !== 'interrupted' && lod <= 2) {
      for (let i = 0; i < fert.count; i++) {
        const fr = rng.fork('fertile' + i), a = fr.range(0, TAU), p0 = [Math.cos(a) * 0.02, 0.02, Math.sin(a) * 0.02];
        const L = fert.length * (0.85 + 0.3 * fr.next()) * P.scale, n = lod === 0 ? 12 : 5;
        const curve = rachisCurve(p0, a, fr.range(3, 12), L, 0.02, 0, n, fr, 0);
        stalk(M, curve.pts, curve.pts.map((_, k) => 0.004 * (1 - 0.6 * k / n) + 0.001), lod === 0 ? 4 : 3, 0.85, 0.8);
        const start = fert.kind === 'spike' ? 0.35 : fert.kind === 'ostrich' ? 0.25 : 0.3, clusters = lod === 0 ? (fert.kind === 'spike' ? 16 : 12) : 4;
        for (let k = 0; k < clusters; k++) {
          const f = start + (1 - start) * (k + 0.5) / clusters, o = sampleAt(curve.pts, f), t = V.norm(sampleAt(curve.tans, f)), s = V.norm(sampleAt(curve.sides, f)), nb = V.norm(sampleAt(curve.norms, f));
          const sz = (fert.kind === 'spike' ? 0.035 : fert.kind === 'ostrich' ? 0.05 : 0.03) * P.scale * (1 - 0.4 * (f - start) / (1 - start));
          for (const sgn of [-1, 1]) {
            const d = V.norm(V.add(V.mul(t, 0.75), V.mul(s, sgn * 0.6)));
            if (fert.kind === 'beaded' || fert.kind === 'spike') {
              const c = V.add(o, V.mul(d, sz * 0.6));
              blob(M, 0, (q) => [c[0] + q[0] * sz * 0.45, c[1] + q[1] * sz * 0.6, c[2] + q[2] * sz * 0.45], PART.LEAF, (n2) => n2, () => 0.75);
            } else lobe(M, o, d, V.norm(V.cross(nb, d)), nb, sz * 1.6, sz * 0.5, 'narrow', 1, 0.75, 0.6);
          }
        }
      }
    }
    // Brown fertile colour on the bead blobs (blob() writes u = 0).
    if (fertileNow && (fert.kind === 'beaded' || fert.kind === 'spike')) for (let o = 0; o < M.n * 10; o += 10) if (M.a[o + 6] === 0 && M.a[o + 7] === 0) { M.a[o + 6] = 1; M.a[o + 7] = 0.9; }
    if (SM.croziers && lod === 2) { // a fiddlehead clump far away is a small green tuft
      blob(M, 0, (q) => [q[0] * F.length * 0.15, (q[1] * 0.5 + 0.5) * F.length * 0.3, q[2] * F.length * 0.15], PART.LEAF, (n2) => n2, () => 0.8);
    }
    return M;
  }

  /* ---------------------------------------------------------------- public API */
  const FERN_BUDGET = 11000;
  function generateFern(speciesId, opts = {}) {
    const P = resolveFernParams(speciesId, opts);
    // Fit the pinnule detail to the triangle budget: lobe count and lobe outline both scale with detail,
    // so triangles go roughly with its square. At most three builds, all deterministic.
    const budget = (P.foliageBudget || FERN_BUDGET) * clamp(opts.quality ?? 1, 0.2, 3), want = P.detail;
    let m0 = buildFern(P, 0);
    for (let i = 0; i < 2 && m0.triangles > budget * 1.2; i++) { P.detail = Math.max(0.12, P.detail * Math.sqrt(budget / m0.triangles) * 0.95); m0 = buildFern(P, 0); }
    P.effectiveDetail = P.detail; P.detail = want;
    const meshes = [m0, buildFern(P, 1), buildFern(P, 2)], lods = meshes.map((m) => m.array());
    let top = 0, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let o = 0; o < lods[0].length; o += 10) { top = Math.max(top, lods[0][o + 1]); lo[0] = Math.min(lo[0], lods[0][o]); hi[0] = Math.max(hi[0], lods[0][o]); lo[1] = Math.min(lo[1], lods[0][o + 2]); hi[1] = Math.max(hi[1], lods[0][o + 2]); }
    top = Math.max(top, 0.05);
    for (const a of lods) for (let o = 0; o < a.length; o += 10) { a[o] /= top; a[o + 1] /= top; a[o + 2] /= top; }
    return {
      kind: 'fern', species: speciesId, params: P, lods, triangles: meshes.map((m) => m.triangles),
      stats: { heightM: top, spreadM: Math.max(hi[0] - lo[0], hi[1] - lo[1]), fronds: P.frond.count, pinnaPairs: P.pinna.pairs, stage: P.stage, season: P.season, fertile: !!(P.fertile && P.stageMods.fertile && P.fertile.seasons.includes(P.season)) },
    };
  }
  function fernMaterial(speciesId, season = 'summer') {
    const p = FERN_PRESETS[speciesId], col = p.colors[season] || p.colors.summer;
    return { leafA: col[0], leafB: col[1], bark: col[1], barkLayer: -1, barkTint: [1, 1, 1], dead: [0.4, 0.33, 0.25], wind: p.render.wind, trans: p.render.trans, atlas: 'fern', type: 'fern' };
  }

  return { FERN_PRESETS, FERN_STAGES, FERN_STAGE_MODS, FERN_SCHEMA, OUTLINES, resolveFernParams, generateFern, fernMaterial };
});
