/* OZONE Terrain & Vegetation Engine — the waterbody design engine (HRDEMWaterbody). Dependency: sculpt.js. No DOM.
 *
 * A WATERBODY is one Earthworks operation (type 'waterbody'): an outline and a water level that the terrain can actually
 * hold. Where the painted-water biome takes the median ground as its level (so on a slope its water can stand above the
 * ground it covers), here the level is set by the ground itself:
 *
 *   SPILL        the surface (after any excavation) is filled by Priority-Flood over the whole square; the lowest point
 *                inside the outline fills to its depression's SPILL ELEVATION and no higher — above it the water leaves
 *                over the POUR POINT. A level asked for above the spill is lowered to it, and says so.
 *   EXTENT       the water is every cell connected to that lowest point that lies below the level — the shoreline is the
 *                level's contour on the ground, wherever it falls, not the outline drawn. Water that reaches beyond the
 *                outline (because the ground there is lower) is reported with its area.
 *   NATURAL      the hollow as it is fills to its spill (or to a lower level given). Nothing is dug.
 *   EXCAVATE     a basin is dug inside the outline: a bank from the rim (the level plus a freeboard) down to a littoral
 *                shelf, the shelf, then an inside slope to the floor. Cut only. The level is then checked against the spill
 *                of the dug surface like any other.
 *   STORAGE      a stage–area–storage table from the lowest point to the level; area, volume, depths, the littoral share.
 *
 * Elevations metres; storage m³; prism method on the surface grid. This says what a hollow holds to its spill: it is not a
 * water balance (no inflow, evaporation, seepage or outflow), and it does not say the basin will be full.
 */
(function (root, factory) {
  const SC = typeof module === 'object' && module.exports ? require('./sculpt.js') : root.HRDEMSculpt;
  const m = factory(SC);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.HRDEMWaterbody = m;
})(typeof self !== 'undefined' ? self : this, function (SC) {
  'use strict';
  const VERSION = '1.0.0';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v) => typeof v === 'number' && Number.isFinite(v);
  const DEFAULTS = { name: 'Pond', mode: 'excavate', level: 'auto', levelElev: null, freeboard: 0.3, maxDepth: 2, shelfDepth: 0.3, shelfWidth: 3, sideHV: 3, edgeHV: 4, water: 'open', accept: [] };
  const PRESETS = [
    { id: 'wildlife-pond', label: 'Wildlife pond', context: 'Wide shallow shelf for emergent plants, gentle banks', params: { mode: 'excavate', maxDepth: 1.5, shelfDepth: 0.3, shelfWidth: 5, sideHV: 4, edgeHV: 6, water: 'shallow' } },
    { id: 'stormwater', label: 'Stormwater wet pond', context: 'Permanent pool with a safety shelf (illustrative)', params: { mode: 'excavate', maxDepth: 2.5, shelfDepth: 0.3, shelfWidth: 3, sideHV: 3, edgeHV: 4, freeboard: 0.5 } },
    { id: 'farm-pond', label: 'Dugout / farm pond', context: 'Deep, steeper sides, small shelf', params: { mode: 'excavate', maxDepth: 3.5, shelfDepth: 0.4, shelfWidth: 1.5, sideHV: 2.5, edgeHV: 3 } },
    { id: 'natural', label: 'Natural hollow', context: 'Fill the existing depression to its spill; nothing dug', params: { mode: 'natural', level: 'auto' } },
  ];
  const norm = (p) => ({ ...DEFAULTS, ...(p || {}) });

  function validate(G, op) {
    const P = norm(op.params), e = [];
    if (!['natural', 'excavate'].includes(P.mode)) e.push('Unknown mode: ' + P.mode);
    if (P.level === 'elevation' && !num(P.levelElev)) e.push('Give the water level');
    if (P.mode === 'excavate') { if (!(P.maxDepth > 0)) e.push('Give the deepest depth'); if (!(P.sideHV > 0) || !(P.edgeHV > 0)) e.push('Slopes are horizontal : vertical and must be greater than 0'); if (P.shelfDepth < 0 || P.shelfWidth < 0 || P.freeboard < 0) e.push('Shelf and freeboard cannot be negative'); if (P.shelfDepth >= P.maxDepth) e.push('The shelf must be shallower than the deepest depth'); }
    return e;
  }

  /* ================================================================ the basin */
  // Height of the dug basin at distance d inside the outline, for water level L: bank from the rim, shelf, inside slope, floor.
  function basinZ(P, L, d) {
    const fb = Math.max(0, P.freeboard), sd = Math.max(0, P.shelfDepth), wb = (fb + sd) * P.edgeHV;
    if (d <= wb) return L + fb - d / P.edgeHV; if (d <= wb + P.shelfWidth) return L - sd;
    return Math.max(L - P.maxDepth, L - sd - (d - wb - P.shelfWidth) / P.sideHV);
  }
  // Priority-Flood (Barnes et al. 2014) over a whole grid, edges open: each cell's spill elevation.
  function flood(z, w, h) {
    const n = w * h, F = new Float32Array(n), done = new Uint8Array(n); let hk = new Float64Array(4096), hv = new Int32Array(4096), hn = 0;
    const push = (k, v) => { if (hn === hk.length) { const K = new Float64Array(hn * 2), V = new Int32Array(hn * 2); K.set(hk); V.set(hv); hk = K; hv = V; } let i = hn++; while (i > 0) { const q = (i - 1) >> 1; if (hk[q] <= k) break; hk[i] = hk[q]; hv[i] = hv[q]; i = q; } hk[i] = k; hv[i] = v; };
    const pop = () => { const v = hv[0], k = hk[--hn], wv = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = wv; return v; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!i || !j || i === w - 1 || j === h - 1) { const k = j * w + i; F[k] = z[k]; done[k] = 1; push(z[k], k); }
    while (hn) { const k = pop(), i = k % w, j = (k / w) | 0, f = F[k];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= w || y >= h) continue; const m = y * w + x; if (done[m]) continue; done[m] = 1; F[m] = z[m] <= f ? f : z[m]; push(F[m], m); } }
    return F;
  }
  // The cells connected (8-way) to `seed` lying below level L: a list, and a mask over the grid.
  function region(z, w, h, seed, L, mask) {
    if (!(z[seed] < L)) return []; const list = [seed], st = [seed]; mask[seed] = 1;
    while (st.length) { const k = st.pop(), i = k % w, j = (k / w) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= w || y >= h) continue; const m = y * w + x; if (!mask[m] && z[m] < L) { mask[m] = 1; list.push(m); st.push(m); } } }
    return list;
  }

  /* ================================================================ evaluation */
  const CACHE = typeof WeakMap === 'function' ? new WeakMap() : null, result = (op) => (CACHE && CACHE.get(op)) || null;
  function evaluate(G, cur, op, ctx) {
    const P = norm(op.params), pts = op.pts, warnings = [], b = SC.bounds(pts), cell = Math.max(G.cx, G.cz), rn = {}, cA = G.cx * G.cz, acc = new Set(P.accept || []);
    const add = (level, code, text) => warnings.push({ level: acc.has(code) ? 'accepted' : level, code, text });
    const ring = SC.densify(pts.concat([pts[0]]), Math.min(G.cx, G.cz)); let rimMin = Infinity, rimAt = null; for (const q of ring) { const v = SC.sample(G, cur, q[0], q[1]); if (v < rimMin) { rimMin = v; rimAt = q; } }
    const Lreq = P.level === 'elevation' && num(P.levelElev) ? P.levelElev : P.mode === 'excavate' ? rimMin - Math.max(0, P.freeboard) : null;
    // the basin (excavate) — cut only, inside the outline
    // Outside the outline the bank goes on rising at its slope until it meets the ground (cut only), as an Earthworks pond's
    // does: a basin on a slope is not left with a vertical wall on its high side. Inside, the basin is cut to its shape.
    const lim = 40; let rimMax = -Infinity; for (const q of ring) rimMax = Math.max(rimMax, SC.sample(G, cur, q[0], q[1]));
    const dig = P.mode === 'excavate' && num(Lreq), rim = dig ? Lreq + Math.max(0, P.freeboard) : 0;
    const R = SC.grow(G, cur, dig ? lim : 0, dig ? Math.max(0, rimMax - rim) * P.edgeHV * 1.3 + 3 * cell : 0, (reach) => {
      const bx = SC.boxOf(G, b[0], b[1], b[2], b[3], reach + 2 * cell); if (!bx) return null; const [a0, c0, a1, c1] = bx, w0 = a1 - a0 + 1, o2 = SC.copyBox(G, cur, bx), rg = new Uint8Array(o2.length);
      if (dig) for (let j = c0; j <= c1; j++) for (let i = a0; i <= a1; i++) { SC.nearRing(pts, SC.xOf(G, i), SC.zOf(G, j), rn); const o = (j - c0) * w0 + i - a0;
        const t = rn.inside ? basinZ(P, Lreq, rn.d) : rn.d <= reach ? rim + rn.d / P.edgeHV : Infinity; if (t < o2[o] - 1e-4) { o2[o] = t; if (!rn.inside && rn.d > reach - 1.5 * cell) rg[o] = 1; } }
      return { box: bx, out: o2, ring: rg }; });
    if (!R) return { box: null, warnings: [{ level: 'geometry', code: 'outside', text: 'The outline does not touch the terrain.' }] };
    const box = R.box, out = R.out, [i0, j0, i1, j1] = box, bw = i1 - i0 + 1;
    if (dig) { SC.daylightCheck(G, box, cur, out, lim, R.ring, warnings, 'The bank above the water'); for (const w0 of warnings) w0.level = 'geometry'; }
    // the surface as left, the lowest point inside the outline, and its spill
    const w = G.w, h = G.h, M = Float32Array.from(cur); SC.writeBox(G, M, box, out); let seed = -1, lo = Infinity;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * w + i; if (M[k] < lo && SC.nearRing(pts, SC.xOf(G, i), SC.zOf(G, j), rn).inside) { lo = M[k]; seed = k; } }
    const res = { P, box, G, seed, mask: null, cells: [], level: null };
    if (seed < 0) { add('geometry', 'thin', 'The outline is too small to cover a terrain cell.'); if (CACHE) CACHE.set(op, res); return { box, out, warnings, meta: {} }; }
    const F = flood(M, w, h), spill = F[seed];
    let L = num(Lreq) ? Math.min(Lreq, spill) : spill; const clamped = num(Lreq) && Lreq > spill + 0.005;
    const mask = new Uint8Array(w * h), cells = region(M, w, h, seed, L, mask);
    // the pour point: the lowest ground bordering the depression filled to its spill
    let pour = null; { const m2 = new Uint8Array(w * h), reg = region(M, w, h, seed, spill - 1e-4, m2); let pb = Infinity; for (const k of reg) { const i = k % w, j = (k / w) | 0; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + c; if (x < 0 || y < 0 || x >= w || y >= h) { pour = { x: SC.xOf(G, i), z: SC.zOf(G, j), edge: true }; pb = -Infinity; continue; } const m = y * w + x; if (!m2[m] && M[m] < pb) { pb = M[m]; pour = { x: SC.xOf(G, x), z: SC.zOf(G, y), edge: x === 0 || y === 0 || x === w - 1 || y === h - 1 }; } } } }
    // measures
    let vol = 0, maxD = 0, shallow = 0, deep = 0, outside = 0, edge = false, perim = 0;
    for (const k of cells) { const d = L - M[k], i = k % w, j = (k / w) | 0; vol += d; if (d > maxD) maxD = d; if (d < 0.5) shallow++; if (d > 2) deep++; if (!SC.nearRing(pts, SC.xOf(G, i), SC.zOf(G, j), rn).inside) outside++; if (!i || !j || i === w - 1 || j === h - 1) edge = true;
      for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + c; if (x < 0 || y < 0 || x >= w || y >= h || !mask[y * w + x]) perim += a ? G.cz : G.cx; } }
    const area = cells.length * cA; vol *= cA;
    // the dig, above and below the water level
    let cutAbove = 0, cutBelow = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const ex = cur[j * w + i], o = out[(j - j0) * bw + i - i0]; if (o >= ex - 1e-4) continue; cutBelow += Math.max(0, Math.min(ex, L) - o); cutAbove += Math.max(0, ex - Math.max(o, L)); } cutAbove *= cA; cutBelow *= cA;
    // stage–area–storage, from the lowest point to the level (and on to the spill when the level is below it)
    const top = Math.max(L, spill), steps = clamp(Math.ceil((top - lo) / 0.1), 2, 40), stage = [];
    for (let q = 1; q <= steps; q++) { const hh = lo + (top - lo) * q / steps, m3 = new Uint8Array(w * h), rg = region(M, w, h, seed, hh, m3); let v = 0; for (const k of rg) v += hh - M[k]; stage.push({ level: hh, areaM2: rg.length * cA, volumeM3: v * cA }); }
    Object.assign(res, { mask, cells, cutAbove, cutBelow, level: L, spill, lowest: lo, pour, requested: Lreq, area, vol, maxD, stage, rimMin, rimAt });
    if (!cells.length || L - lo < 0.02) add('geometry', 'dry', `No hollow holds water here: the lowest point inside the outline (${lo.toFixed(2)} m) spills at once${P.mode === 'natural' ? '. Excavate a basin, or close the hollow with a berm' : ''}.`);
    if (clamped) add('geometry', 'clamped', `The level asked for (${Lreq.toFixed(2)} m) is above the spill elevation (${spill.toFixed(2)} m): water would overflow at the pour point${pour ? ` (${pour.x.toFixed(0)}, ${(-pour.z).toFixed(0)} m)` : ''}. The level is held at the spill. Raise the rim there (a berm) to hold more.`);
    if (outside * cA >= 2 * cA) add('geometry', 'beyond', `At ${L.toFixed(2)} m the water reaches ${Math.round(outside * cA).toLocaleString()} m² beyond the outline drawn, where the ground is lower: the shoreline is the level's contour, not the outline. Lower the level or raise the ground there.`);
    if (edge || (pour && pour.edge)) add('advisory', 'edge', 'The depression reaches the edge of the terrain: its true spill may lie beyond the square. The level shown is a lower bound — load a wider area.');
    if (P.mode === 'excavate' && P.sideHV < 3) add('advisory', 'steep', `Inside slopes of ${P.sideHV}:1 are steep for a pond; 3:1 or flatter is common where people or animals may enter. Stability is not assessed.`);
    if (area > 0 && shallow * cA / area < 0.25) add('advisory', 'littoral', `Only ${Math.round(shallow * cA / area * 100)} % of the water is shallower than 0.5 m: little room for emergent plants. A wider shelf adds it.`);
    if (cutAbove > 50 && cutAbove > cutBelow) add('advisory', 'side-cut', `${Math.round(cutAbove / (cutAbove + cutBelow) * 100)} % of the excavation (${Math.round(cutAbove).toLocaleString()} m³) is above the water: the basin is cut into a slope and holds only ${Math.round(vol).toLocaleString()} m³. Lower, flatter ground holds more for less; or hold the water higher with a berm on the low side.`);
    if (maxD > 3) add('advisory', 'deep', `The water is up to ${maxD.toFixed(1)} m deep: a pond this deep may stratify in summer.`);
    add('info', 'balance', 'Storage is to the level shown. Whether the pond fills, and how it rises in a storm, needs a water balance (inflow, evaporation, seepage, outlet), which is not computed.');
    if (CACHE) CACHE.set(op, res);
    return { box, out, warnings, meta: { level: L, spill, requested: Lreq, cutAboveM3: cutAbove, cutBelowM3: cutBelow, lowest: lo, areaM2: area, storageM3: vol, maxDepthM: maxD, meanDepthM: area ? vol / area : 0, shallowM2: shallow * cA, deepM2: deep * cA, outsideM2: outside * cA, shorelineM: perim, pour } };
  }
  if (SC && SC.register) SC.register('waterbody', { kind: 'polygon', label: 'Waterbody', validate, evaluate, ownSinks: true });
  return { VERSION, DEFAULTS, PRESETS, norm, basinZ, flood, region, validate, evaluate, result };
});
