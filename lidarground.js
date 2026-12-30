/* OZONE — refining the ground from LiDAR returns (UMD: a classic script in the page, a module under node for its tests).
 *
 * HRDEM is a 1 m product. A small study area can be drawn finer — 0.5 m or 0.25 m cells — but a finer mesh read from a 1 m
 * raster is only interpolated: smoother, not more detailed. The point cloud (pointcloud.js) carries what the laser measured,
 * and on open ground a survey has several ground returns to the square metre, so the surface can be rebuilt from them:
 *
 *   1. the base is the surface as it is, resampled (Catmull-Rom) onto the finer grid;
 *   2. each GROUND return (class 2) gives a residual: its height less the base there. Outliers (over 2.5 m off) are dropped,
 *      and the median residual — the two surveys' vertical offset, if any — is taken out, so the base's datum is kept;
 *   3. the residuals are shared bilinearly among the fine grid's nodes and averaged, the empty nodes are filled from coarser
 *      averages (pull–push), and a binomial pass, light where a node has many returns, takes the return-to-return noise down;
 *   4. the new surface is the base plus that residual. Where there are no returns (water, dense canopy, outside the survey)
 *      it is the base unchanged.
 *
 * refine(points, detail, width, depth, res) → { values, w, h, res, used, coverage, offset, rms }. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.LidarGround = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** Catmull-Rom sample of a grid laid over width × depth (nodes at its corners), at x, z from the centre. */
  function cubicSampler(g, width, depth) {
    const W = g.w, H = g.h, V = g.values, cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const at = (a, b) => V[Math.min(H - 1, Math.max(0, b)) * W + Math.min(W - 1, Math.max(0, a))];
    return (x, z) => { const fx = Math.min(W - 1, Math.max(0, (x / width + 0.5) * (W - 1))), fy = Math.min(H - 1, Math.max(0, (z / depth + 0.5) * (H - 1))), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const row = (b) => cr(at(i - 1, b), at(i, b), at(i + 1, b), at(i + 2, b), u); return cr(row(j - 1), row(j), row(j + 1), row(j + 2), v); };
  }
  /** Fill the cells with no weight from coarser averages (pull–push), in place. sum and wt are w × h. */
  function pullPush(sum, wt, w, h) {
    const levels = [{ s: sum, c: wt, w, h }];
    while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
      const L = levels[levels.length - 1], w2 = Math.max(1, Math.ceil(L.w / 2)), h2 = Math.max(1, Math.ceil(L.h / 2)), s2 = new Float64Array(w2 * h2), c2 = new Float64Array(w2 * h2);
      for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) { const k = j * L.w + i, k2 = (j >> 1) * w2 + (i >> 1); s2[k2] += L.s[k]; c2[k2] += L.c[k]; }
      levels.push({ s: s2, c: c2, w: w2, h: h2 });
    }
    // push: a cell's value is its own average where it has weight, blended toward its parent's as the weight runs out
    const val = levels.map((L) => new Float64Array(L.w * L.h)), top = levels.length - 1;
    for (let k = 0; k < val[top].length; k++) val[top][k] = levels[top].c[k] > 0 ? levels[top].s[k] / levels[top].c[k] : 0;
    for (let l = top - 1; l >= 0; l--) { const L = levels[l], P = levels[l + 1];
      for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) { const k = j * L.w + i, parent = val[l + 1][(j >> 1) * P.w + (i >> 1)], c = L.c[k], own = c > 0 ? L.s[k] / c : parent, a = Math.min(1, c / 1.5);
        val[l][k] = own * a + parent * (1 - a); } }
    return val[0];
  }
  function refine(P, detail, width, depth, res) {
    const w = Math.min(1001, Math.round(width / res) + 1), h = Math.min(1001, Math.round(depth / res) + 1), base = cubicSampler(detail, width, depth);
    const values = new Float32Array(w * h), X = (i) => (i / (w - 1) - 0.5) * width, Z = (j) => (j / (h - 1) - 0.5) * depth;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) values[j * w + i] = base(X(i), Z(j));
    const n = P.count || (P.x ? P.x.length : 0), cls = P.cls || P.classification, resid = [], idx = [];
    for (let q = 0; q < n; q++) {
      if (cls && cls[q] !== 2) continue; const x = P.x[q], z = P.z[q]; if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2) continue;
      const r = P.y[q] - base(x, z); if (!(Math.abs(r) < 2.5)) continue; // idx: the return's place in grid nodes (row, column)
      resid.push(r); idx.push((z / depth + 0.5) * (h - 1), (x / width + 0.5) * (w - 1));
    }
    const used = resid.length; if (used < 50) return { values, w, h, res: width / (w - 1), used, coverage: 0, offset: 0, rms: 0 };
    const sample = resid.length > 200000 ? resid.filter((_, q) => q % Math.ceil(resid.length / 200000) === 0) : resid.slice();
    sample.sort((a, b) => a - b); const offset = sample[Math.floor(sample.length / 2)];
    const sum = new Float64Array(w * h), wt = new Float64Array(w * h);
    // each return is shared among the four nodes round it (bilinear), so a return between nodes is not moved onto one
    for (let q = 0; q < used; q++) { const fy = idx[2 * q], fx = idx[2 * q + 1], i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fy)), u = fx - i, v = fy - j, r = resid[q] - offset;
      for (const [k, c] of [[j * w + i, (1 - u) * (1 - v)], [j * w + i + 1, u * (1 - v)], [(j + 1) * w + i, (1 - u) * v], [(j + 1) * w + i + 1, u * v]]) { sum[k] += r * c; wt[k] += c; } }
    let covered = 0, ss = 0; for (let k = 0; k < w * h; k++) if (wt[k] > 0.25) { covered++; const m = sum[k] / wt[k]; ss += m * m; }
    const R = pullPush(sum, wt, w, h), S = new Float64Array(w * h);
    // a 3 × 3 binomial pass (1 2 1), taken in full where a node has little support and barely where it has plenty
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let s = 0, t = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue; const k = (2 - Math.abs(a)) * (2 - Math.abs(b)); s += R[jj * w + ii] * k; t += k; }
      const K = j * w + i, keep = Math.min(0.85, wt[K] / 4); S[K] = R[K] * keep + s / t * (1 - keep); }
    for (let k = 0; k < w * h; k++) values[k] += S[k];
    return { values, w, h, res: width / (w - 1), used, coverage: covered / (w * h), offset, rms: Math.sqrt(ss / Math.max(1, covered)) };
  }
  return { refine, cubicSampler, pullPush };
});

/* ---------------------------------------------------------------- in the page: Vegetation ▸ LiDAR point cloud ▸ Refine the ground */
if (typeof document !== 'undefined') (function () {
  const $g = (id) => document.getElementById(id);
  const UI = window.LidarGroundUI = { original: null, busy: false };
  function sync() {
    const row = $g('groundRefineRow'); if (!row) return; const has = typeof S !== 'undefined' && S.cloud && S.detail && S.source !== 'demo'; row.hidden = !has;
    if (!has) return; const cell = S.width / Math.max(1, S.detail.w - 1), sel = $g('groundRefineRes');
    for (const o of sel.options) { const r = +o.value, n = Math.round(Math.max(S.width, S.depth) / r); o.disabled = n > 1000; o.textContent = `${r} m${n > 1000 ? ' (too fine for this square)' : ''}`; }
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) { const ok = [...sel.options].find((o) => !o.disabled); if (ok) sel.value = ok.value; }
    $g('groundRestore').hidden = !UI.original; $g('groundRefineNote').textContent = UI.note || `The surface is drawn at ${cell.toFixed(2)} m cells.`;
  }
  UI.sync = sync;
  UI.refine = async function (res) {
    if (UI.busy || !S.cloud || !S.detail) return null; UI.busy = true; const btn = $g('groundRefineBtn'); if (btn) btn.disabled = true;
    try {
      res = res || +$g('groundRefineRes').value; showToast('Refining the terrain from the LiDAR ground returns…'); await new Promise((r) => setTimeout(r, 30));
      const src = UI.original || S.detail, out = LidarGround.refine(S.cloud, src, S.width, S.depth, res);
      if (out.used < 50) { UI.note = 'Too few ground returns in this square to refine it (dense canopy, water, or outside the survey).'; showToast(UI.note); return out; }
      if (!UI.original) UI.original = S.detail;
      S.detail = { values: out.values, w: out.w, h: out.h, refined: true }; resurface();
      UI.note = `Refined from ${out.used.toLocaleString()} ground returns at ${out.res.toFixed(2)} m · ${Math.round(out.coverage * 100)}% of cells measured, the rest interpolated · LiDAR differs from the surface by ${out.rms.toFixed(2)} m rms` + (Math.abs(out.offset) >= 0.03 ? ` (survey offset ${out.offset.toFixed(2)} m taken out)` : '');
      showToast(`Terrain refined: ${out.w - 1} × ${out.h - 1} cells from ${out.used.toLocaleString()} ground returns`); return out;
    } finally { UI.busy = false; if (btn) btn.disabled = false; sync(); }
  };
  UI.restore = function () { if (!UI.original) return; S.detail = UI.original; UI.original = null; UI.note = 'The HRDEM surface is back.'; resurface(); sync(); };
  // A new terrain forgets the refinement.
  UI.newTerrain = function () { UI.original = null; UI.note = ''; sync(); };
  document.addEventListener('DOMContentLoaded', () => {
    $g('groundRefineBtn')?.addEventListener('click', () => UI.refine());
    $g('groundRestore')?.addEventListener('click', () => UI.restore());
    sync();
  });
})();
