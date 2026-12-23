/* PIGEON CITY — THE PHOTOGRAPHS (2.10): the ones the story speaks of, taken when they are first looked at, with whoever the player is in them.
 * The same doorway stands behind them each time. No GL: a small painter with a depth buffer, then what the years did to it.
 *   PigeonPhoto.IDS                 1838, 1911, 1938, 1974, snapshot, gary; SIZE[id] = [width, height]
 *   PigeonPhoto.take(id, cast)      → a promise of a canvas (kept: ask as often as you like); cast: the player's figure (citizens.js CAST)
 *   PigeonPhoto.ALT[id]             what is to be seen in it, in words */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonPhoto = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const need = (n, f) => root[n] || (typeof require === 'function' ? require(f) : null), WK = need('OzoneCityWorks', '../../cityworks.js'), SH = need('PigeonShapes', './shapes.js');
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const ALT = {
    1838: 'A silvery plate in a brass mount: you, standing before a doorway beside a man in a top hat.', 1911: 'A sepia photograph. A tram with bunting, a small crowd in hats, a great many pigeons, and the mayor. Beside the mayor: you, looking the other way.',
    1938: 'A black and white print. A crowd before a doorway at night, all of them staring up at something bright. You are the only one looking at the camera.',
    1974: 'A faded colour print. You are crossing a street, past the same doorway, in a hat you do not own.', snapshot: 'An instant photograph of you, before the doorway of a building you have never visited. A white pigeon sits on the step.', gary: 'A laminated photograph of Gary, signed: To the one who comes back.',
  }, IDS = Object.keys(ALT), SIZE = { 1838: [880, 1040], 1911: [1272, 912], 1938: [996, 736], 1974: [980, 1002], snapshot: [896, 1038], gary: [848, 988] };
  const GARY = 20, SUN = (() => { const v = [-.48, .72, .55], l = Math.hypot(...v); return v.map((q) => q / l); })();

  /* the painter: x right, y up, z toward the eye; everybody faces +z */
  function painter(w, h, eye) {
    const col = new Float32Array(w * h * 3), dep = new Float32Array(w * h), kind = new Uint8Array(w * h), dark = new Uint8Array(w * h), f = eye.f * w;
    /** → screen x, y and 1 / distance. */
    const see = (x, y, z) => { const q = 1 / Math.max(.05, eye.z - z); return [w / 2 + (x - eye.x) * f * q, h * eye.mid - (y - eye.y) * f * q, q]; };
    function tri(A, B, C, fill) {
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(area) < 1e-7) return;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const b = ((C[1] - A[1]) * (x - A[0]) - (C[0] - A[0]) * (y - A[1])) / area, c = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area, a = 1 - b - c; if (a < -1e-5 || b < -1e-5 || c < -1e-5) continue; const q = a * A[2] + b * B[2] + c * C[2]; fill(y * w + x, a * A[2] / q, b * B[2] / q, c * C[2] / q, q); }
    }
    const light = (n) => .5 + .1 * n[1] + .62 * Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
    /** The shadow on the ground of a triangle in the world. */
    function shadow(P) { const Q = P.map((p) => { const t = p[1] / SUN[1]; return see(p[0] - SUN[0] * t, .001, p[2] - SUN[2] * t); }); tri(...Q, (i) => { dark[i] = 1; }); }
    /** A mesh of the city's works, at a place. o: { x, y, z, yaw, k, grain(x, y, z), ground, cast } */
    function mesh(m, o = {}) {
      const S = WK.STRIDE, V = m.verts, I = m.indices, c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0), k = o.k || 1, at = (i) => { const x = V[i * S] * k, y = V[i * S + 1] * k, z = V[i * S + 2] * k; return [(o.x || 0) + x * c + z * s, (o.y || 0) + y, (o.z || 0) - x * s + z * c]; };
      for (let i = 0; i < I.length; i += 3) {
        const P = [0, 1, 2].map((j) => at(I[i + j])), v = I[i] * S, n = [V[v + 3] * c + V[v + 5] * s, V[v + 4], -V[v + 3] * s + V[v + 5] * c], l = light(n), q = [V[v + 6], V[v + 7], V[v + 8]]; if (P.some((p) => p[2] > eye.z - .3)) continue;
        const [A, B, C] = P.map((p) => see(...p)); if (o.cast) shadow(P);
        tri(A, B, C, (e, a, b, c2, d) => { if (d <= dep[e]) return; dep[e] = d; kind[e] = o.ground ? 1 : 0; const g = o.grain ? o.grain(a * P[0][0] + b * P[1][0] + c2 * P[2][0], a * P[0][1] + b * P[1][1] + c2 * P[2][1], a * P[0][2] + b * P[1][2] + c2 * P[2][2]) : 1; for (let j = 0; j < 3; j++) col[e * 3 + j] = q[j] * l * g; });
      }
    }
    /** One of the citizens. F: citizens.js figure(); o: { x, z, yaw, look, stride, arms: [right, left], out, size } */
    function person(F, o) {
      const p = F.person, L = p.lods[0], V = L.verts, I = L.index, N = V.length / 13, P = new Float32Array(N * 3), Q = new Float32Array(N * 3), c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0), k = o.size || 1, st = o.stride || 0;
      const turn = (q, i, j, a, b, t) => { const u = q[i] - a, v = q[j] - b, C = Math.cos(t), D = Math.sin(t); q[i] = a + C * u - D * v; q[j] = b + D * u + C * v; };
      const bone = (b, q, n) => {
        if (b > 5) { const e = b < 9 ? 1 : -1, t = st * e; if ((b - 6) % 3 && t < 0) { turn(q, 0, 1, ...p.knee, t * 1.1); turn(n, 0, 1, 0, 0, t * 1.1); } turn(q, 0, 1, ...p.hip, t); turn(n, 0, 1, 0, 0, t); }
        else if (b === 1) { turn(q, 0, 2, p.neck[0], 0, o.look || 0); turn(n, 0, 2, 0, 0, o.look || 0); if (o.up) { turn(q, 0, 1, ...p.neck, o.up); turn(n, 0, 1, 0, 0, o.up); } }
        else if (b > 1) { const e = b < 4 ? 0 : 1, side = e ? -1 : 1, A = o.arms && o.arms[e] || [-st * side * .8, .2, .06]; if (b % 2) { turn(q, 0, 1, ...p.elbow, A[1]); turn(n, 0, 1, 0, 0, A[1]); } turn(q, 0, 1, ...p.shoulder, A[0]); turn(n, 0, 1, 0, 0, A[0]); turn(q, 1, 2, p.shoulder[1], side * .102 * p.height, -(A[2] || 0) * side); turn(n, 1, 2, 0, 0, -(A[2] || 0) * side); }
      };
      for (let i = 0; i < N; i++) {
        const v = i * 13, q = [V[v], V[v + 1], V[v + 2]], n = [V[v + 6], V[v + 7], V[v + 8]], t = V[v + 10], w2 = V[v + 11], q2 = q.slice(), n2 = n.slice(); bone(Math.floor(t / 16), q, n); if (w2 > .002) { bone(t % 16, q2, n2); for (let j = 0; j < 3; j++) { q[j] += (q2[j] - q[j]) * w2; n[j] += (n2[j] - n[j]) * w2; } }
        const X = -q[2] * k, Z = q[0] * k, nx = -n[2], nz = n[0]; P[i * 3] = o.x + X * c + Z * s; P[i * 3 + 1] = q[1] * k; P[i * 3 + 2] = o.z - X * s + Z * c; Q[i * 3] = nx * c + nz * s; Q[i * 3 + 1] = n[1]; Q[i * 3 + 2] = -nx * s + nz * c;
      }
      const T = F.px, C2 = F.size;
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, d] = [I[i], I[i + 1], I[i + 2]], W3 = [a, b, d].map((q) => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]); if (!o.ghost) shadow(W3); const [A, B, D] = W3.map((q) => see(...q));
        tri(A, B, D, (e, u, v, w3, z) => { if (z <= dep[e]) return; const U = clamp(u * V[a * 13 + 3] + v * V[b * 13 + 3] + w3 * V[d * 13 + 3]), Y = clamp(u * V[a * 13 + 4] + v * V[b * 13 + 4] + w3 * V[d * 13 + 4]), t = (Math.min(C2 - 1, Math.floor(Y * C2)) * C2 + Math.min(C2 - 1, Math.floor(U * C2))) * 4, n = [0, 1, 2].map((j) => u * Q[a * 3 + j] + v * Q[b * 3 + j] + w3 * Q[d * 3 + j]), l = light(n) * 1.08, g = o.ghost || 0; if (g && hash(e, 7) < g) return; dep[e] = z; kind[e] = 0; for (let j = 0; j < 3; j++) col[e * 3 + j] = (T[t + j] / 255) ** 1.6 * l; });
      }
      if (o.hat) { const at = [p.neck[0] + .012, p.height - .075], e = [at[0], at[1], 0]; mesh(hat(o.hat, o.hue), { x: o.x + e[0] * k * s, y: e[1] * k, z: o.z + e[0] * k * c, yaw: (o.yaw || 0) - (o.look || 0), k, cast: true }); }
    }
    /** What was seen → RGBA. sky: what is behind it all. */
    function done(sky) { const out = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const s = kind[i] && dark[i] ? .52 : 1; for (let j = 0; j < 3; j++) out[i * 4 + j] = 255 * clamp((dep[i] ? col[i * 3 + j] : sky[j]) * s) ** (1 / 1.75); out[i * 4 + 3] = 255; } return out; }
    return { mesh, person, done, see };
  }
  const K = need('OzoneBuildings', '../../buildings.js').SKIN.paint, make = (f) => { const M = WK.maker(); M.at(0, 0, 0, 0); const box = (x0, x1, y0, y1, z0, z1, c) => M.box(x0, x1, y0, y1, z0, z1, c, K, undefined, true); f(M, box); return M.mesh(); };
  function hat(form, hue) {
    const c = hue || [.05, .05, .055], band = [.16, .1, .07]; return make((M) => {
      const P = form === 'top' ? [[.185, 0], [.19, .012], [.118, .022], [.106, .1], [.118, .23], [0, .234]] : form === 'bowler' ? [[.165, .012], [.17, .022], [.12, .02], [.118, .07], [.09, .125], [.04, .145], [0, .148]] : form === 'flat' ? [[.12, 0], [.15, .03], [.14, .055], [.05, .075], [0, .078]] : [[.225, .006], [.23, .018], [.122, .024], [.112, .085], [.09, .125], [.035, .112], [0, .112]];
      M.turned(0, 0, P, 22, c, K); if (form !== 'flat') M.turned(0, 0, [[.1205, .024], [.1185, .052]], 22, band, K, undefined, false);
    });
  }

  /* what is always there: the doorway */
  const STONE = [.46, .42, .35], joint = (x, y) => { const r = Math.floor(y / .42), u = x / .92 + (r % 2) * .5, a = Math.abs(u - Math.round(u)) * .92, b = Math.abs(y / .42 - Math.round(y / .42)) * .42; return (a < .012 || b < .012 ? .66 : 1) * (.86 + .2 * hash(Math.floor(u) + .3, r)) * (.95 + .1 * hash(Math.floor(x * 60), Math.floor(y * 60))); };
  const house = (dirt) => make((M, box) => {
    const c = STONE.map((v) => v * dirt), pale = c.map((v) => v * 1.28), Z = -4;
    box(-12, -.95, 0, 7.4, Z - 1, Z, c); box(.95, 12, 0, 7.4, Z - 1, Z, c); box(-.95, .95, 3.1, 7.4, Z - 1, Z, c); box(-12, 12, 0, .55, Z, Z + .12, pale); box(-12, 12, 4.05, 4.25, Z, Z + .2, pale);
    for (const e of [-1, 1]) { box(e * 1.15 - .2, e * 1.15 + .2, 0, 3, Z, Z + .22, pale); box(e * 1.15 - .26, e * 1.15 + .26, 2.86, 3.04, Z, Z + .3, pale); } box(-1.5, 1.5, 3.04, 3.3, Z, Z + .3, pale); for (let i = 0; i < 7; i++) box(-1.4 + i * .2, 1.4 - i * .2, 3.3 + i * .09, 3.4 + i * .09, Z, Z + .24, pale);
    // The three circles over the door, for anybody who is looking.
    for (const r of [.19, .12, .05]) for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU; M.bar([Math.cos(a) * r, 3.53 + Math.sin(a) * r, Z + .27], [Math.cos(b) * r, 3.53 + Math.sin(b) * r, Z + .27], .022, [.12, .1, .08], K); }
    box(-.95, .95, 0, 3.1, Z - .55, Z - .45, [.1, .065, .04]); for (const e of [-1, 1]) { for (const [a, b] of [[.35, 1.2], [1.4, 2.65]]) box(e * .47 - .32, e * .47 + .32, a, b, Z - .45, Z - .41, [.15, .1, .065]); M.bar([e * .1, 1.2, Z - .38], [e * .1, 1.34, Z - .38], .05, [.6, .46, .2], K); }
    for (let i = 0; i < 3; i++) box(-1.6 - i * .22, 1.6 + i * .22, 0, .48 - i * .16, Z - .4, Z + .45 + i * .3, pale);
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const x = e * (3.3 + i * 2.7); for (const [a, b] of [[1.05, 3.2], [4.8, 6.9]]) { box(x - .72, x + .72, a - .16, a, Z, Z + .22, pale); box(x - .74, x + .74, b, b + .24, Z, Z + .16, pale); box(x - .6, x + .6, a, b, Z - .02, Z + .015, [.05, .06, .07]); box(x - .035, x + .035, a, b, Z, Z + .05, pale); for (let j = 1; j < 3; j++) box(x - .6, x + .6, a + (b - a) * j / 3 - .025, a + (b - a) * j / 3 + .025, Z, Z + .05, pale); } }
  });
  /** Somebody's kitchen. */
  const kitchen = () => make((M, box) => { const Z = -1.3, TEAL = [.16, .36, .35], CREAM = [.66, .6, .45]; box(-4, 4, -.1, 3.4, Z - .2, Z, CREAM); for (let i = -12; i < 12; i++) for (let j = 0; j < 4; j++) box(i * .17 + .008, i * .17 + .162, .97 + j * .17, 1.124 + j * .17, Z, Z + .012, (i + j) % 5 ? [.76, .74, .66] : [.62, .5, .2]); box(-4, 4, .86, .93, Z, Z + .62, [.42, .28, .15]); for (const x of [-1.9, -1.25, 1.02, 1.67]) { box(x - .3, x + .3, 1.78, 2.6, Z, Z + .34, TEAL); box(x - .25, x + .25, 1.83, 2.55, Z + .34, Z + .355, TEAL.map((v) => v * 1.25)); M.bar([x + .19, 2.1, Z + .37], [x + .19, 2.24, Z + .37], .02, [.75, .7, .55], K); } box(-.75, .75, 1.7, 2.75, Z, Z + .06, [.8, .78, .7]); box(-.66, .66, 1.78, 2.67, Z + .04, Z + .07, [.5, .68, .8]); box(-.025, .025, 1.78, 2.67, Z + .06, Z + .09, [.8, .78, .7]); M.turned(.95, Z + .3, [[.12, .93], [.13, .98], [.1, 1.13], [.03, 1.18]], 16, [.7, .12, .08], K); M.bar([.84, 1.1, Z + .3], [.76, 1.17, Z + .3], .03, [.7, .12, .08], K); });
  const ground = (c, to = 4.8) => make((M, box) => box(-14, 14, -.2, 0, -4.2, to, c));
  const setts = (x, y, z) => { const r = Math.floor(z / .16), u = x / .24 + (r % 2) * .5, a = Math.abs(u - Math.round(u)) * .24, b = Math.abs(z / .16 - Math.round(z / .16)) * .16; return (a < .014 || b < .014 ? .58 : 1) * (.8 + .34 * hash(Math.floor(u) + .7, r)); }, tarmac = (x, y, z) => .86 + .26 * hash(Math.floor(x * 70), Math.floor(z * 70));
  const tram = () => make((M, box) => {
    const RED = [.3, .07, .05], CREAM = [.72, .66, .5], GL = [.07, .085, .09]; box(-3.4, 3.4, .5, 1.45, -1.05, 1.05, RED); box(-3.4, 3.4, 1.45, 1.55, -1.08, 1.08, CREAM); box(-3.4, 3.4, 2.5, 2.75, -1.05, 1.05, CREAM); box(-3.55, 3.55, 2.75, 2.9, -1.16, 1.16, [.2, .19, .18]); box(-3.3, 3.3, 1.55, 2.5, -.95, .95, GL); for (let i = 0; i <= 7; i++) { const x = -3.32 + i * .949; box(x - .06, x + .06, 1.5, 2.5, -1.04, 1.04, CREAM); }
    box(-3.2, 3.2, .7, .78, 1.05, 1.07, [.7, .52, .2]); box(-3.2, 3.2, 1.22, 1.3, 1.05, 1.07, [.7, .52, .2]); box(-2.6, 2.6, .2, .5, -.8, .8, [.05, .05, .05]); for (const x of [-1.7, 1.7]) for (const e of [-1, 1]) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = (i + 1) / 12 * TAU; M.bar([x + e * .55 + Math.cos(a) * .3, .33 + Math.sin(a) * .3, .85], [x + e * .55 + Math.cos(b) * .3, .33 + Math.sin(b) * .3, .85], .09, [.09, .09, .09], K); }
  });
  const bunting = () => make((M) => { for (const [x0, x1, y, dip, z] of [[-7, 0, 3.9, .7, -2.6], [0, 7, 3.9, .7, -2.6], [-7, 1, 4.3, .5, -1.6]]) { const n = 13, P = (t) => [x0 + (x1 - x0) * t, y - dip * 4 * t * (1 - t), z]; for (let i = 0; i < n; i++) { const a = P(i / n), b = P((i + 1) / n), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - .3, z], c = i % 2 ? [.75, .72, .62] : [.38, .1, .08]; M.bar(a, b, .018, [.1, .1, .1], K); M.face([a, m, b, b], c, K, undefined, [0, 0, 1]); } } });

  const cloud = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, e = (t) => t * t * (3 - 2 * t), m = (p, q, t) => p + (q - p) * t; return m(m(hash(a, b), hash(a + 1, b), e(u)), m(hash(a, b + 1), hash(a + 1, b + 1), e(u)), e(v)); };
  /* in the bath: what the paper, the light and the years did */
  const canvasOf = (w, h) => { const c = root.document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function develop(px, w, h, o) {
    const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }), im = g.createImageData(w, h); im.data.set(px); g.putImageData(im, 0, 0);
    if (o.soft) { const b = canvasOf(w, h), q = b.getContext('2d'), n = Math.max(1, o.soft); q.imageSmoothingQuality = 'high'; const s = canvasOf(Math.round(w / n), Math.round(h / n)), r = s.getContext('2d'); r.imageSmoothingQuality = 'high'; r.drawImage(c, 0, 0, s.width, s.height); q.drawImage(s, 0, 0, w, h); g.globalAlpha = o.mix || .6; g.drawImage(b, 0, 0); g.globalAlpha = 1; }
    const D = g.getImageData(0, 0, w, h), d = D.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, u = x / w * 2 - 1, v = y / h * 2 - 1, edge = clamp(1 - (o.edge || 0) * Math.max(0, Math.hypot(u, v * .9) - .55) ** 1.5 * 1.6), n = (hash(x + y * 1.31, y) - .5) * (o.grain || 0) + (o.blotch ? (cloud(x / 130, y / 110) - .5) * o.blotch * 2 : 0); const t = o.tone([d[i] / 255, d[i + 1] / 255, d[i + 2] / 255], x / w, y / h).map((q) => q * edge + n); d[i] = 255 * t[0]; d[i + 1] = 255 * t[1]; d[i + 2] = 255 * t[2]; } g.putImageData(D, 0, 0); return c;
  }
  const grey = (c) => c[0] * .25 + c[1] * .55 + c[2] * .2, ramp = (a, b, m) => (t) => a.map((q, i) => (t < .5 ? q + (m[i] - q) * t * 2 : m[i] + (b[i] - m[i]) * (t - .5) * 2));
  const SEPIA = ramp([.13, .075, .045], [.95, .88, .72], [.52, .39, .26]), SILVER = ramp([.09, .1, .125], [.86, .87, .86], [.42, .44, .46]), sharp = (t, k = 1.15) => clamp((t - .5) * k + .5);
  const PEN = '"Snell Roundhand","Segoe Script","Bradley Hand",cursive';
  function crease(g, w, h, n, seed, light) { g.save(); g.lineCap = 'round'; for (let i = 0; i < n; i++) { let x = hash(i, seed) * w, y = hash(i + 5, seed) * h; const a = hash(i + 9, seed) * TAU; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += Math.cos(a + hash(k, i) - .5) * w * .035; y += Math.sin(a + hash(k, i) - .5) * w * .035; g.lineTo(x, y); } g.strokeStyle = light + (.12 + .3 * hash(i, 3)) + ')'; g.lineWidth = 1 + 1.6 * hash(i, 8); g.stroke(); } g.restore(); }
  /** On its card. o: { pad: [top, side, foot], paper, w, h } → canvas and its pen. */
  function mount(pic, o) { const [t, s, f] = o.pad, c = canvasOf(pic.width + s * 2, pic.height + t + f), g = c.getContext('2d'); g.fillStyle = o.paper; g.fillRect(0, 0, c.width, c.height); for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(90,70,40,' + .05 * hash(i, 2) + ')'; g.fillRect(hash(i) * c.width, hash(i, 1) * c.height, 3, 2); } g.drawImage(pic, s, t); return [c, g]; }

  /* the figures: their pictures read once */
  const read = {}; function figure(k) { return read[k] || (read[k] = root.OzoneCitizens.figure(k).then((F) => { const N = Math.min(512, F.cell), c = canvasOf(N, N), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(F.image, F.x, F.y, F.cell, F.cell, 0, 0, N, N); return { person: F.person, size: N, px: g.getImageData(0, 0, N, N).data }; })); }
  const birds = (R, n, seed) => { const grey1 = SH.pigeon(0, [.13, .14, .16]); for (let i = 0; i < n; i++) { const a = hash(i, seed), b = hash(i + 40, seed); R.mesh(grey1, { x: (a - .5) * 6.6, z: 1.3 + b * 1.7, yaw: hash(i + 80, seed) * TAU, k: .66, cast: true }); } };
  const SETS = {
    async 1911(me) {
      const w = 1200, h = 780, R = painter(w, h, { x: .2, y: 1.55, z: 7.2, f: .98, mid: .43 }), all = [[16, 'top', -.4, .38, { arms: [[.35, 1.5, .1], [.05, .2, .06]] }], [0, 'bowler', -1.35, -.1], [49, 'wide', -2.2, .05], [3, 'bowler', 1.4, -.15], [4, 'wide', 2.25, .15], [43, 'flat', 3.05, -.25], [7, 'flat', -3.05, -.3]], who = await Promise.all([figure(me), ...all.map((q) => figure(q[0] === me ? 38 : q[0]))]);
      R.mesh(ground([.4, .37, .32]), { ground: true, grain: setts }); R.mesh(house(1), { grain: joint }); R.mesh(tram(), { x: -4.3, z: -1.9, yaw: -.06, cast: true }); R.mesh(bunting()); R.person(who[0], { x: .52, z: .42, look: .62, yaw: -.06 }); all.forEach((q, i) => R.person(who[i + 1], { x: q[2], z: q[3], yaw: -q[2] * .06, hat: q[1], hue: [.05 + .05 * hash(i), .05 + .04 * hash(i), .05], ...(q[4] || {}) })); birds(R, 22, 3);
      const pic = develop(R.done([.8, .8, .8]), w, h, { soft: 2.2, mix: .6, edge: .75, grain: .075, blotch: .03, tone: (c) => SEPIA(sharp(grey(c), 1.2)) }), [c, g] = mount(pic, { pad: [36, 36, 96], paper: '#d9cba6' }); g.strokeStyle = '#8f7a4c'; g.lineWidth = 2; g.strokeRect(28, 28, w + 16, h + 16); crease(g, c.width, c.height, 5, 4, 'rgba(250,240,215,'); g.fillStyle = '#4a3520'; g.font = '46px ' + PEN; g.textAlign = 'center'; g.fillText('Opening of the Tramway, 1911', c.width / 2, h + 98); return c;
    },
    async 1838(me) {
      const w = 760, h = 920, R = painter(w, h, { x: 0, y: 1.45, z: 5.9, f: 1.5, mid: .5 }), [A, B, G] = await Promise.all([figure(me), figure(me === 3 ? 0 : 3), figure(me === 43 ? 38 : 43)]);
      R.mesh(ground([.34, .32, .29]), { ground: true, grain: setts }); R.mesh(house(.85), { grain: joint }); R.person(A, { x: .34, z: .7, look: .5, yaw: -.05 }); R.person(B, { x: -.5, z: .5, hat: 'top', yaw: .1, arms: [[.3, 1.4, .1], [0, .2, .05]] }); R.person(G, { x: -1.35, z: -1.6, yaw: 1.2, stride: .4, ghost: .72 });
      const pic = develop(R.done([.7, .7, .7]), w, h, { soft: 2.6, mix: .55, edge: 1.15, grain: .05, blotch: .05, tone: (c, x, y) => SILVER(clamp(sharp(grey(c), 1.25) + .12 * Math.max(0, 1 - Math.hypot(x - .85, y - .1) * 2.2))) }), c = canvasOf(w + 120, h + 120), g = c.getContext('2d'), t = g.createLinearGradient(0, 0, c.width, c.height); [[0, '#caa45a'], [.3, '#8a6527'], [.52, '#dcbc74'], [.8, '#7d5a22'], [1, '#b98f48']].forEach((q) => t.addColorStop(...q)); g.fillStyle = '#2b1712'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = t; g.fillRect(24, 24, c.width - 48, c.height - 48);
      g.save(); g.beginPath(); g.ellipse(c.width / 2, c.height / 2, w * .47, h * .48, 0, 0, TAU); g.clip(); g.drawImage(pic, 60, 60); crease(g, c.width, c.height, 7, 9, 'rgba(230,235,240,'); g.restore(); g.strokeStyle = '#5b3f14'; g.lineWidth = 5; g.beginPath(); g.ellipse(c.width / 2, c.height / 2, w * .47, h * .48, 0, 0, TAU); g.stroke(); g.fillStyle = '#4c3410'; g.font = '700 30px Oswald,serif'; g.textAlign = 'right'; g.fillText('1838', c.width - 44, c.height - 40); return c;
    },
    async 1938(me) {
      const w = 940, h = 680, R = painter(w, h, { x: 0, y: 1.6, z: 6.4, f: 1.12, mid: .47 }), all = [[38, 'wide', -.75, .25], [49, 'wide', -1.65, -.2], [7, 'wide', -2.5, .2], [3, 'wide', 1.0, -.1], [47, 'flat', 1.85, .2], [16, 'bowler', 2.75, -.1], [26, '', -.3, 1.0], [0, 'wide', .75, -1.2]], who = await Promise.all([figure(me), ...all.map((q) => figure(q[0] === me ? 43 : q[0]))]);
      R.mesh(ground([.3, .3, .3]), { ground: true, grain: setts }); R.mesh(house(.62), { grain: joint }); all.forEach((q, i) => R.person(who[i + 1], { x: q[2], z: q[3], yaw: -.3 + .5 * hash(i, 4), up: .42 + .12 * hash(i, 6), hat: '', ...(i === 3 ? { arms: [[2.1, .25, .3], [0, .2, .06]] } : {}) })); R.person(who[0], { x: .2, z: .45, yaw: 0 });
      const pic = develop(R.done([.2, .2, .22]), w, h, { soft: 1.8, mix: .55, edge: 1.1, grain: .1, tone: (c, x, y) => { const t = clamp(sharp(grey(c), 1.5) - .04 + .3 * Math.max(0, 1 - Math.hypot(x - .22, y * .8) * 1.7)); return [t * .97 + .02, t * .96 + .02, t * .92 + .02]; } }), [c, g] = mount(pic, { pad: [28, 28, 28], paper: '#efece2' }); crease(g, c.width, c.height, 4, 21, 'rgba(250,250,245,'); g.globalCompositeOperation = 'destination-out'; for (let x = 0; x < c.width; x += 15) for (const y of [0, c.height]) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); } for (let y = 0; y < c.height; y += 15) for (const x of [0, c.width]) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; return c;
    },
    async 1974(me) {
      const w = 900, h = 900, R = painter(w, h, { x: .6, y: 1.6, z: 6.6, f: 1.22, mid: .44 }), [A, B] = await Promise.all([figure(me), figure(me === 7 ? 43 : 7)]);
      R.mesh(ground([.2, .2, .21]), { ground: true, grain: tarmac }); R.mesh(make((M, box) => { for (let i = -5; i < 6; i++) box(i * .95 - .24, i * .95 + .24, 0, .006, -.6, 2.4, [.78, .77, .72]); }), { ground: true, grain: tarmac }); R.mesh(make((M, box) => box(-14, 14, 0, .13, -4.2, -2.1, [.42, .41, .39])), { grain: tarmac }); R.mesh(house(.72), { grain: joint });
      R.mesh(make((M, box) => { M.bar([0, 0, 0], [0, 2.5, 0], .06, [.4, .42, .43], K); box(-.36, .36, 1.95, 2.45, .02, .05, [.8, .78, .7]); box(-.31, .31, 2, 2.4, .05, .06, [.5, .12, .08]); for (const y of [2.1, 2.2, 2.3]) box(-.22, .22, y - .02, y + .02, .06, .066, [.85, .83, .76]); }), { x: 2.75, z: -2.4, cast: true }); R.person(B, { x: -1.15, z: -2.75, yaw: .5, hat: 'wide', arms: [[.4, 1.5, .1], [0, .2, .05]] }); R.person(A, { x: .45, z: .9, yaw: 1.0, stride: .42, look: .35, hat: 'wide', hue: [.36, .24, .12] });
      const pic = develop(R.done([.62, .72, .8]), w, h, { soft: 1.8, mix: .55, edge: .4, grain: .07, blotch: .02, tone: ([r, g, b]) => { const m = grey([r, g, b]), k = .72; return [.13 + .86 * (m + (r - m) * k) * 1.06, .1 + .8 * (m + (g - m) * k), .1 + .66 * (m + (b - m) * k)]; } }), [c, g] = mount(pic, { pad: [40, 40, 62], paper: '#eee7d6' }); crease(g, c.width, c.height, 3, 14, 'rgba(255,250,235,'); g.save(); g.translate(c.width - 18, 150); g.rotate(Math.PI / 2); g.fillStyle = '#8c8272'; g.font = '700 21px Lato,sans-serif'; g.fillText('JUN · 74', 0, 0); g.restore(); return c;
    },
    async snapshot(me) {
      const w = 800, h = 800, R = painter(w, h, { x: -.1, y: 1.6, z: 5.6, f: 1.2, mid: .4 }), A = await figure(me); R.mesh(ground([.36, .35, .33]), { ground: true, grain: setts }); R.mesh(house(.9), { grain: joint }); R.person(A, { x: -.35, z: -.7, yaw: -.05, look: -.12 }); R.mesh(SH.pigeon(0, [.9, .9, .88]), { x: 1.15, y: .32, z: -3.4, yaw: -.6, k: 1.3 });
      const pic = develop(R.done([.62, .74, .86]), w, h, { soft: 1.7, mix: .5, edge: .55, grain: .04, tone: ([r, g, b]) => { const m = grey([r, g, b]), k = .85; return [.1 + .87 * (m + (r - m) * k), .11 + .86 * (m + (g - m) * k), .15 + .76 * (m + (b - m) * k)]; } }), [c] = mount(pic, { pad: [48, 48, 190], paper: '#f1efe8' }); return c;
    },
    async gary() {
      const w = 760, h = 900, R = painter(w, h, { x: .05, y: 1.52, z: 2.7, f: 1.75, mid: .4 }), A = await figure(GARY); R.mesh(kitchen()); R.person(A, { x: 0, z: .4, yaw: -.12, arms: [[.62, 2.15, .42], [.1, .3, .1]] });
      const pic = develop(R.done([.6, .72, .85]), w, h, { soft: 1.6, mix: .5, edge: .3, grain: .035, tone: (c) => c.map((q) => .05 + .95 * q) }), [c, g] = mount(pic, { pad: [44, 44, 44], paper: '#dfe6e6' }); g.fillStyle = '#14233f'; g.font = '50px ' + PEN; g.save(); g.translate(78, h - 74); g.rotate(-.05); g.shadowColor = '#fff'; g.shadowBlur = 9; for (let i = 0; i < 3; i++) { g.fillText('To the one who comes back.', 0, 0, w - 90); g.fillText('Gary', w * .55, 66); } g.restore(); const t = g.createLinearGradient(0, 0, c.width, c.height); [[0, 0], [.3, 0], [.38, .34], [.46, .04], [.52, .2], [.58, 0], [1, 0]].forEach(([a, b]) => t.addColorStop(a, 'rgba(255,255,255,' + b + ')')); g.fillStyle = t; g.fillRect(0, 0, c.width, c.height); return c;
    },
  };
  const kept = {}; function take(id, cast) { const k = id + ':' + (id === 'gary' ? '' : cast); if (!SETS[id]) return Promise.reject(new Error('no such photograph: ' + id)); return kept[k] || (kept[k] = SETS[id](Number.isInteger(cast) && cast >= 0 ? cast : 1).catch((e) => { delete kept[k]; throw e; })); }
  return { IDS, ALT, SIZE, take, painter };
});
