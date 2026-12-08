/* node --test test/*.test.js — Grab navigation: the point in hand stays under the cursor, the view turns about it, and the zoom closes on it. */
const test = require('node:test'), assert = require('node:assert');
const N = require('../nav.js');
const T = Math.tan(35 * Math.PI / 180), A = 16 / 9, near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const R0 = (v) => Math.round(v) + 0;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the camera axes: yaw 0 looks north (−z), a drag to the right lowers the yaw, the axes are square', () => {
  const f = N.frame(0, 0); assert.deepStrictEqual(f.F.map(R0), [0, 0, -1]); assert.deepStrictEqual(f.R.map(R0), [1, 0, 0]); assert.deepStrictEqual(f.U.map(R0), [0, 1, 0]);
  const g = N.frame(0.7, -0.5), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [a, b] of [[g.F, g.R], [g.F, g.U], [g.R, g.U]]) assert.ok(near(dot(a, b), 0)); for (const a of [g.F, g.R, g.U]) assert.ok(near(dot(a, a), 1));
  assert.ok(g.F[1] < 0 && g.U[1] > 0);
  const p = N.project([0, 0, 0], f, [0, 0, -10], T, A); assert.ok(near(p[0], 0) && near(p[1], 0)); assert.strictEqual(N.project([0, 0, 0], f, [0, 0, 10], T, A), null);
});

test('grab-pan: the point taken hold of stays under the cursor, near and far', () => {
  for (const [range, yaw, pitch] of [[50, 0.4, -0.6], [2000, -2.1, -0.25], [400, 3, -1.2]]) {
    const f = N.frame(yaw, pitch), C0 = [10, 300, -20], d0 = N.ray(f, -0.3, -0.2, T, A), P = [C0[0] + d0[0] * range, C0[1] + d0[1] * range, C0[2] + d0[2] * range];
    for (const [nx, ny] of [[0, 0], [0.6, -0.5], [-0.8, 0.1]]) {
      const C = N.grabPan(P, N.ray(f, nx, ny, T, A), C0[1], range * 40); assert.ok(C, 'the ray meets the plane');
      assert.strictEqual(C[1], C0[1], 'the camera moves level'); const s = N.project(C, f, P, T, A);
      assert.ok(near(s[0], nx, 1e-9) && near(s[1], ny, 1e-9), `P under the cursor at ${nx}, ${ny}`);
    }
  }
});

test('grab-pan near the horizon never flings the camera away', () => {
  const f = N.frame(0, -0.05), C0 = [0, 30, 0], P = [0, 0, -200];
  assert.strictEqual(N.grabPan(P, N.ray(f, 0, 0.07, T, A), C0[1], 8000), null, 'a ray along the horizon is ignored');
  assert.strictEqual(N.grabPan(P, N.ray(f, 0, 0.5, T, A), C0[1], 8000), null, 'a ray into the sky is ignored');
  assert.strictEqual(N.grabPan(P, [0, -0.03, -Math.sqrt(1 - 0.0009)], C0[1], 500), null, 'a ray that lands too far off is ignored');
  for (let ny = -1; ny <= 1; ny += 0.05) { const C = N.grabPan(P, N.ray(f, 0.3, ny, T, A), C0[1], 8000); if (C) assert.ok(dist(C, P) <= 8000 + 1e-6); }
});

test('turning about a point: it keeps its place on the screen and its distance; the pitch stops at its limits', () => {
  let C = [40, 120, 90], yaw = 0.3, pitch = -0.5; const P = [-15, 20, -60], d0 = dist(C, P), s0 = N.project(C, N.frame(yaw, pitch), P, T, A);
  for (const [dx, dy, tw] of [[30, 0, 0], [0, -22, 0], [-80, 40, 0.1], [200, 300, 0], [5, -900, -0.3]]) {
    const o = N.turn(C, P, yaw, pitch, dx, dy, 1280, 720, tw); C = o.C; yaw = o.yaw; pitch = o.pitch;
    const s = N.project(C, N.frame(yaw, pitch), P, T, A); assert.ok(near(s[0], s0[0], 1e-9) && near(s[1], s0[1], 1e-9)); assert.ok(near(dist(C, P), d0, 1e-9));
    assert.ok(pitch >= N.K.PITCH_MIN && pitch <= N.K.PITCH_MAX);
  }
  const a = N.turn([0, 10, 10], [0, 0, 0], 0, -0.6, 128, 0, 1280, 720); assert.ok(near(a.yaw, -0.5) && a.C[0] < 0, 'a drag to the right carries the camera to its left: the scene swings right');
  const b = N.turn([0, 10, 10], [0, 0, 0], 0, -0.6, 0, 72, 1280, 720); assert.ok(near(b.pitch, -0.8) && b.C[1] > 10, 'a drag down lifts the camera');
});

test('the wheel: a mouse notch is a big step, a trackpad event a small one, up is in', () => {
  assert.strictEqual(N.wheelStep(-100, 0), 4.8); assert.strictEqual(N.wheelStep(120, 0), -4.8); assert.strictEqual(N.wheelStep(-3, 1), 4.8, 'a notch counted in lines');
  assert.strictEqual(N.wheelStep(-12, 0), 0.55); assert.strictEqual(N.wheelStep(66.5, 0), -0.55, 'a fraction of a pixel is a trackpad'); assert.strictEqual(N.wheelStep(0, 0), 0);
});

const run = (z, C, I, F, radius, seconds, maxDist) => { let r = { C, radius }; for (let i = 0; i < seconds * 60; i++) r = N.zoomStep(z, r.C, I, F, r.radius, 1 / 60, N.K.MIN_DIST, maxDist); return r; };

test('one notch over a point 400 m away ends about 295 m from it, on the line to it, after a short glide', () => {
  const I = [0, 0, -400], z = { wheel: N.wheelStep(-100, 0), delta: [0, 0, 0] }, F = [0, 0, -1];
  const first = N.zoomStep(z, [0, 0, 0], I, F, 400, 1 / 60); assert.ok(first.active && dist(first.C, I) > 340, 'the first frame only starts the move');
  const r = run(z, first.C, I, F, first.radius, 1); assert.ok(near(dist(r.C, I), 400 * (1 - 2.2 * 0.6 * 0.2), 0.05), String(dist(r.C, I)));
  assert.ok(near(r.C[0], 0) && near(r.C[1], 0) && !r.active && near(r.radius, dist(r.C, I), 0.05));
  const half = { wheel: 4.8, delta: [0, 0, 0] }; let h = { C: [0, 0, 0], radius: 400 }; for (let i = 0; i < 3; i++) h = N.zoomStep(half, h.C, I, F, h.radius, 1 / 60);
  assert.ok(near((400 - dist(h.C, I)) / 105.6, 0.5, 0.01), 'half of the move is made in a twentieth of a second');
});

test('ten notches, or a burst of them, never reach the surface; zooming out stops at the far limit', () => {
  const I = [3, 0, -40], F = [0, 0, -1]; let r = { C: [0, 12, 0], radius: 42 }; const z = { wheel: 0, delta: [0, 0, 0] };
  for (let n = 0; n < 10; n++) { z.wheel += 4.8; r = run(z, r.C, I, F, r.radius, 0.1); assert.ok(dist(r.C, I) >= N.K.MIN_DIST - 1e-6); }
  for (let i = 0; i < 300; i++) { z.wheel += 4.8 * 5; r = N.zoomStep(z, r.C, I, F, r.radius, 1 / 60); assert.ok(dist(r.C, I) >= N.K.MIN_DIST - 1e-6, `frame ${i}`); }
  z.wheel = 0; z.delta = [0, 0, 0]; r = { C: [0, 100, 0], radius: 100 }; for (let n = 0; n < 60; n++) { z.wheel -= 4.8; r = run(z, r.C, I, F, r.radius, 0.1, 1100); }
  assert.ok(dist(r.C, I) <= 1100 + 1e-6 && dist(r.C, I) > 1000);
});

test('a trackpad scroll is a run of small steps, and with nothing under the cursor the zoom runs along the view', () => {
  const I = [0, 0, -400], F = [0, 0, -1], z = { wheel: N.wheelStep(-4, 0), delta: [0, 0, 0] }, r = run(z, [0, 0, 0], I, F, 400, 1);
  assert.ok(near(dist(r.C, I), 400 * (1 - 0.55 * 0.6 * 0.2), 0.05));
  const s = { wheel: 4.8, delta: [0, 0, 0] }, q = run(s, [0, 50, 0], null, [0, -0.6, -0.8], 200, 1); assert.ok(near(q.radius, 200 * 0.736, 0.05) && near(q.C[1], 50 - 0.6 * 200 * 0.264, 0.05));
});

test('a pinch scales the distance by the spread of the fingers', () => {
  const I = [0, 0, -100], z = { wheel: N.pinchWheel(200, 220), delta: [0, 0, 0] }, r = run(z, [0, 0, 0], I, [0, 0, -1], 100, 1);
  assert.ok(near(dist(r.C, I), 100 * 200 / 220, 0.05)); assert.ok(N.pinchWheel(220, 200) < 0);
});

test('flights, the short way round, and the arrow keys', () => {
  assert.strictEqual(N.flyDist(400), 140); assert.strictEqual(N.flyDist(5), 3); assert.strictEqual(N.flyDist(2), 2);
  assert.strictEqual(N.ease(0), 0); assert.strictEqual(N.ease(1), 1); assert.ok(near(N.ease(0.5), 1 - 1 / 16) && N.ease(2) === 1);
  assert.ok(near(N.lerpAngle(3, -3, 1), 3 + (2 * Math.PI - 6)) && near(N.lerpAngle(0.2, 0, 0.5), 0.1) && near(N.lerpAngle(-5 * Math.PI, 0, 1) % (2 * Math.PI), 0, 1e-9));
  assert.ok(near(N.keySpeed(100, false), 40) && near(N.keySpeed(100, true), 100) && near(N.keySpeed(1, false), 2.5));
  assert.strictEqual(N.PRESETS.length, 5); assert.strictEqual(N.PRESETS[0].pitch, N.K.PITCH_MIN);
});
