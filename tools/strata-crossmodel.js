/* OZONE — STRATA integration: cross-model consistency of the globe's environmental proxies (planetenv.js) against the explorer's
 * own hydrology (hydrology.js) on landed squares. Run: node tools/strata-crossmodel.js ['[[seed, radius, lat, lon, size], …]']
 * NOT a calibration: both sides are models of a generated planet; no real reference data are read. */
// Cross-model consistency (not calibration): the globe's proxies on a landed square against the explorer's own hydrology.js
// on the square's height grid. Spearman rank correlations over land cells.
const path = require('path').join(__dirname, '..') + '/';
const PL = require(path + 'planet.js'), EV = require(path + 'planetenv.js'), H = require(path + 'hydrology.js');
const rank = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length); let i = 0; while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
const spearman = (a, b) => { const ra = rank(a), rb = rank(b), n = a.length, ma = ra.reduce((s, v) => s + v, 0) / n, mb = rb.reduce((s, v) => s + v, 0) / n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (ra[i] - ma) * (rb[i] - mb); saa += (ra[i] - ma) ** 2; sbb += (rb[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb); };
const out = [];
for (const [seed, R, lat, lon, size] of JSON.parse(process.argv[2] || '[[42,10000,-12,-105,2000],[42,10000,46.2,140.6,2000],[882744,10000,10,20,2000]]')) {
  const w = PL.make({ seed, radius: R }); w.setHydroOptions({ fields: true }); w.enableWater(); EV.attach(w, PL, {}); const P = PL.patch(w, lat, lon, size), N = 96, cell = size / N;
  const z = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) z[j * N + i] = P.height(((i + 0.5) / N - 0.5) * size, ((j + 0.5) / N - 0.5) * size);
  const h = H.compute(z, N, cell, cell), keys = ['dtw', 'hand', 'twi', 'wetland'], g = {}; for (const k of keys) g[k] = P.env.grid(N, k);
  const pairs = { 'dtw (globe proxy) vs dtw (explorer)': ['dtw', 'dtw'], 'hand (globe) vs hand (explorer)': ['hand', 'hand'], 'twi (globe) vs twi (explorer)': ['twi', 'twi'], 'wetland potential (globe) vs WEI (explorer)': ['wetland', 'wei'] };
  const res = { seed, R, lat, lon, size, cells: 0 };
  for (const [name, [a, b]] of Object.entries(pairs)) { const A = [], B = []; for (let k = 0; k < N * N; k++) { if (z[k] <= 0.5 || h.water[k]) continue; const va = g[a][k], vb = h[b][k]; if (Number.isFinite(va) && Number.isFinite(vb)) { A.push(va); B.push(vb); } } res[name] = A.length > 30 ? +spearman(A, B).toFixed(3) : null; res.cells = Math.max(res.cells, A.length); }
  out.push(res);
}
console.log(JSON.stringify(out, null, 1));
