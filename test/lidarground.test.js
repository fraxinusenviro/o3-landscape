/* node --test test/*.test.js — the ground refined from LiDAR returns (lidarground.js). */
const test = require('node:test'), assert = require('node:assert'), LG = require('../lidarground.js');
test('ground returns sharpen a coarse surface and keep its datum', () => {
// A 50 m square: the true ground has 0.4 m ripples every 3 m (finer than a 1 m raster resolves well, much finer than 2 m).
const W = 50, truth = (x, z) => 10 + 0.02 * x + 0.4 * Math.sin(x * 2 * Math.PI / 3) * Math.cos(z * 2 * Math.PI / 4);
// The coarse surface: a 2 m grid (26 × 26 nodes) of the smooth trend only.
const n = 26, coarse = { w: n, h: n, values: new Float32Array(n * n) };
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * W; coarse.values[j * n + i] = 10 + 0.02 * x; }
// Ground returns, 8 per m², 0.3 m above the coarse datum (a survey offset), with a little noise; some vegetation returns too.
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = W * W * 8, P = { x: new Float32Array(N + 500), y: new Float32Array(N + 500), z: new Float32Array(N + 500), cls: new Uint8Array(N + 500), count: N + 500 };
for (let q = 0; q < N; q++) { const x = (rnd() - 0.5) * W, z = (rnd() - 0.5) * W; P.x[q] = x; P.z[q] = z; P.y[q] = truth(x, z) + 0.3 + (rnd() - 0.5) * 0.06; P.cls[q] = 2; }
for (let q = N; q < N + 500; q++) { P.x[q] = (rnd() - 0.5) * W; P.z[q] = (rnd() - 0.5) * W; P.y[q] = 25; P.cls[q] = 5; }
const r = LG.refine(P, coarse, W, W, 0.5);
assert.strictEqual(r.w, 101); assert.strictEqual(r.h, 101);
assert(Math.abs(r.offset - 0.3) < 0.08, 'the survey offset is found: ' + r.offset);
let errBase = 0, errRef = 0, m = 0; const base = LG.cubicSampler(coarse, W, W);
for (let j = 5; j < r.h - 5; j++) for (let i = 5; i < r.w - 5; i++) { const x = (i / (r.w - 1) - 0.5) * W, z = (j / (r.h - 1) - 0.5) * W, t = truth(x, z); errBase += (base(x, z) - t) ** 2; errRef += (r.values[j * r.w + i] - t) ** 2; m++; }
errBase = Math.sqrt(errBase / m); errRef = Math.sqrt(errRef / m);
assert(errRef < errBase * 0.4, `refined ${errRef.toFixed(3)} m rms vs base ${errBase.toFixed(3)} m`);
assert(r.coverage > 0.8, 'coverage ' + r.coverage);
});
test('no returns: the surface comes back unchanged', () => {
const n = 26, W = 50, coarse = { w: n, h: n, values: new Float32Array(n * n).map((_, k) => 10 + 0.02 * ((k % n) / (n - 1) - 0.5) * W) }, base = LG.cubicSampler(coarse, W, W);
const e = LG.refine({ x: new Float32Array(0), y: new Float32Array(0), z: new Float32Array(0), cls: new Uint8Array(0), count: 0 }, coarse, W, W, 0.5);
assert.strictEqual(e.used, 0); assert(Math.abs(e.values[50 * 101 + 50] - base(0, 0)) < 1e-4);
});
