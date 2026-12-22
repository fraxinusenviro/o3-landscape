/* OZONE — A FACE FOR THE CONVERSATION CARD (2.4): the head and shoulders of the person being talked to, painted small. It is the
 * same figure that stands on the sidewalk (cityactivity.js person) in the same skin, hair and clothes: dress() follows the rules
 * of the city's shader (islandflight.js, kind 12). No GL: a little depth-buffer painter on a 2D canvas, so that the picture does not
 * depend on where the visitor stands or on the hour.
 *   OzoneCityPortrait.paint(canvas, variant, mesh)     mesh: cityactivity.js person(), 13 floats a vertex
 *   OzoneCityPortrait.dress(v, part, tone, pos, swing, id) → [r, g, b], or null for what this one does not wear */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCityPortrait = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const fract = (x) => x - Math.floor(x), mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), mul = (a, b) => a.map((x, i) => x * (Array.isArray(b) ? b[i] : b));
  const SHIRT = [[.75, .2, .17], [.2, .35, .6], [.85, .83, .78], [.15, .15, .17], [.3, .5, .3], [.85, .62, .2], [.5, .3, .55], [.55, .6, .65]], LIGHT = [.93, .76, .62], DARK = [.38, .25, .17];
  function dress(v, part, tone, pos, swing, id) {
    if (id === 1 && v % 3 !== 1 || id === 2 && v % 3 !== 0 || id === 3 && v % 5 !== 2 || id === 4 && v % 7 !== 4 || id === 5 && v % 9 !== 5 || id === 6 && (v % 8 !== 1 || fract(v * .43) > .57)) return null;
    const i = v % 8, flesh = mix(LIGHT, DARK, fract(v * .618 + .17)); let c = part === 5 ? flesh : part === 6 ? SHIRT[i] : mix([.13, .15, .24], [.34, .3, .24], fract(v * .41)); c = mul(c, tone);
    if (part === 7 && pos[1] > 1.5 && tone[0] < .8) c = mix([.075, .052, .04], [.79, .57, .32], fract(v * .38) ** 2);
    if (part === 6 && id === 1) c = mul(mix([.12, .15, .18], [.49, .29, .12], fract(v * .49)), tone);
    if (part === 6 && id === 2) c = mul(SHIRT[(i + 3) % 8], .78);
    if (part === 6 && swing && pos[1] < 1.2025 && v % 4 === 2 && v % 9 !== 5) c = flesh;
    if (part === 6 && v % 9 === 5 && id !== 1 && id !== 2) c = mul(mix([.34, .27, .2], [.16, .19, .27], fract(v * .29)), id === 5 ? 1 : tone);
    if (id === 9 || id === 4) c = tone.slice();
    return c;
  }
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  /** The picture as RGBA, size × size, looking a little to one side of them. */
  function picture(size, variant, mesh) {
    const N = size, v = Math.max(0, Math.round(variant) || 0), S = 13, px = new Uint8ClampedArray(N * N * 4), depth = new Float32Array(N * N).fill(-1e9), turn = (v % 2 ? 1 : -1) * (.3 + .14 * fract(v * .27)), ct = Math.cos(turn), st = Math.sin(turn), wide = .92 + .18 * fract(v * .61), mid = 1.595, k = N / .56, key = unit([.62, .62, -.48 * Math.sign(turn)]), rim = unit([-.5, .35, .8 * Math.sign(turn)]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, r = Math.hypot(x / N - .5, y / N - .36), t = Math.max(0, 1 - r * 1.5); px[o] = 22 + 34 * t; px[o + 1] = 45 + 48 * t; px[o + 2] = 40 + 40 * t; px[o + 3] = 255; }
    const P = [[], [], []];
    for (let q = 0; q < mesh.length; q += S * 3) {
      let c = null;
      for (let j = 0; j < 3; j++) {
        const o = q + j * S, pos = [mesh[o], mesh[o + 1], mesh[o + 2]], tone = [mesh[o + 3], mesh[o + 4], mesh[o + 5]], n = [mesh[o + 6], mesh[o + 7], mesh[o + 8]], part = mesh[o + 9]; if (pos[1] < 1.16) { c = null; break; }
        c = dress(v, part, tone, pos, mesh[o + 10], mesh[o + 12]); if (!c) break;
        let y = pos[1]; if (part === 7 && pos[1] > 1.5 && tone[0] < .8 && tone[0] > .55) { if (pos[1] < 1.61) y -= fract(v * .43) >= .57 ? .235 : 0; else if (v % 3) y += .044 * fract(v * .73); }
        const X = pos[0], Z = pos[2] * wide, a = X * ct - Z * st, b = X * st + Z * ct, w = 1 / (1.5 - a) * 1.5; // a: toward the painter; b: across
        P[j] = [N / 2 + b * k * w, N * .47 - (y - mid) * k * w, a, unit([n[0] * ct - n[2] * st, n[1], n[0] * st + n[2] * ct]), c];
      }
      if (!c) continue;
      const [A, B, C] = P, area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((C[1] - A[1]) * (x - A[0]) - (C[0] - A[0]) * (y - A[1])) / area, w = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area, t = 1 - u - w; if (u < -1e-4 || w < -1e-4 || t < -1e-4) continue;
        const z = A[2] * t + B[2] * u + C[2] * w, e = y * N + x; if (z <= depth[e]) continue; depth[e] = z;
        let n = unit([0, 1, 2].map((i) => A[3][i] * t + B[3][i] * u + C[3][i] * w)); if (n[0] < 0) n = n.map((q) => -q);
        const l = .44 + .2 * n[1] + .66 * Math.max(0, n[0] * key[0] + n[1] * key[1] + n[2] * key[2]), r = .5 * Math.max(0, n[2] * rim[2] + n[1] * rim[1]) * (1 - n[0]) ** 2;
        for (let i = 0; i < 3; i++) px[e * 4 + i] = 255 * ((A[4][i] * t + B[4][i] * u + C[4][i] * w) * l + r * [.75, .95, .7][i]);
      }
    }
    return px;
  }
  function paint(canvas, variant, mesh) {
    const g = canvas.getContext && canvas.getContext('2d'); if (!g) return false; const N = 288, big = canvas.ownerDocument.createElement('canvas'); big.width = big.height = N;
    const h = big.getContext('2d'), d = h.createImageData(N, N); d.data.set(picture(N, variant, mesh)); h.putImageData(d, 0, 0); g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(big, 0, 0, canvas.width, canvas.height); return true;
  }
  return { paint, picture, dress };
});
