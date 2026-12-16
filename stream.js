/* OZONE — screen-space level of detail and predictive streaming, as pure helpers every renderer shares (OzoneStream).
 * No DOM, no WebGL, nothing allocated a call.
 *
 * SCREEN-SPACE ERROR   A level of detail is wrong by some length on the ground (a tile's cell, a height difference, the
 *                      size of what a coarser model leaves out). What matters is how many PIXELS that is:
 *                        screenError(error, distance, fovY, viewportH)   → pixels
 *                        errorDistance(error, pixels, fovY, viewportH)   → the distance at which it is that many pixels
 *                      so a threshold is said once, in pixels, and holds on a phone and on a 4K screen alike.
 * WHERE YOU ARE GOING  tracker() follows a camera's position and keeps a smoothed velocity and heading. score() is a
 *                      queue priority (lower is made sooner): the distance from where the camera WILL be (its position
 *                      plus velocity × lookahead), weighted by the angle to the direction of travel — what lies ahead
 *                      counts as nearer, what lies behind as further. With no velocity it is the plain distance, so a
 *                      camera at rest loads exactly as it did. radius() widens a loading radius with speed.
 * HOW MUCH A FRAME     budget(frameMs) is the milliseconds of building a frame may spend: the renderer's usual amount
 *                      while frames are on time, less as they run late, never under a minimum.
 * Tested in test/stream.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneStream = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /** Pixels a radian covers at the middle of a view `viewportH` pixels high with a vertical field of view `fovY` (radians). */
  function pixelsPerRadian(fovY, viewportH) { return viewportH / (2 * Math.tan(fovY / 2)); }
  /** How many pixels a length `error` (m) covers at `distance` (m). */
  function screenError(error, distance, fovY, viewportH) { return error / Math.max(distance, 1e-6) * pixelsPerRadian(fovY, viewportH); }
  /** The distance (m) at which `error` (m) covers `pixels`: nearer than this, the finer level is wanted. */
  function errorDistance(error, pixels, fovY, viewportH) { return error * pixelsPerRadian(fovY, viewportH) / Math.max(pixels, 1e-6); }
  /** The same threshold for another view: a distance tuned at a reference height and field of view, kept equal in pixels. */
  function scaleDistance(distance, fovY, viewportH, refFovY, refH) { return distance * pixelsPerRadian(fovY, viewportH) / pixelsPerRadian(refFovY, refH); }

  /** A camera's motion: update(x, y, z, dt[, jump]) each frame (dt in seconds; a move longer than `jump` metres in one frame
   *  is a teleport and clears the velocity). Fields: vx, vy, vz (m/s, smoothed), speed, hx, hy, hz (unit heading, 0 at rest). */
  function tracker(smooth) {
    const T = { vx: 0, vy: 0, vz: 0, speed: 0, hx: 0, hy: 0, hz: 0, x: 0, y: 0, z: 0, has: false, smooth: smooth == null ? 0.25 : smooth };
    T.reset = function () { T.vx = T.vy = T.vz = T.speed = T.hx = T.hy = T.hz = 0; T.has = false; };
    T.update = function (x, y, z, dt, jump) {
      if (!T.has || !(dt > 0) || dt > 0.5) { T.x = x; T.y = y; T.z = z; if (!T.has || dt > 0.5) { T.vx = T.vy = T.vz = T.speed = T.hx = T.hy = T.hz = 0; } T.has = true; return T; }
      const dx = x - T.x, dy = y - T.y, dz = z - T.z; T.x = x; T.y = y; T.z = z;
      if (jump > 0 && dx * dx + dy * dy + dz * dz > jump * jump) { T.vx = T.vy = T.vz = T.speed = T.hx = T.hy = T.hz = 0; return T; }
      const k = T.smooth; T.vx += (dx / dt - T.vx) * k; T.vy += (dy / dt - T.vy) * k; T.vz += (dz / dt - T.vz) * k;
      const s = Math.sqrt(T.vx * T.vx + T.vy * T.vy + T.vz * T.vz); T.speed = s;
      if (s > 1e-4) { T.hx = T.vx / s; T.hy = T.vy / s; T.hz = T.vz / s; } else { T.vx = T.vy = T.vz = T.speed = T.hx = T.hy = T.hz = 0; }
      return T;
    };
    return T;
  }

  const SCORE = { lookahead: 1.5, bias: 0.35, minSpeed: 0.5, fullSpeed: 12, maxAhead: Infinity };
  /** A queue priority (lower first) for something at (dx, dy, dz) from the camera, given its motion T (a tracker, or any
   *  { vx, vy, vz, speed, hx, hy, hz }). o: lookahead (s), bias (0..1: how much the direction of travel counts at
   *  fullSpeed and above), minSpeed (under it, the plain distance), maxAhead (m: the furthest the look-ahead point goes). */
  function score(dx, dy, dz, T, o) {
    const d0 = Math.sqrt(dx * dx + dy * dy + dz * dz); o = o || SCORE;
    const minSpeed = o.minSpeed == null ? SCORE.minSpeed : o.minSpeed; if (!T || !(T.speed >= minSpeed)) return d0;
    let t = o.lookahead == null ? SCORE.lookahead : o.lookahead; const maxAhead = o.maxAhead == null ? SCORE.maxAhead : o.maxAhead; if (T.speed * t > maxAhead) t = maxAhead / T.speed;
    const ax = dx - T.vx * t, ay = dy - T.vy * t, az = dz - T.vz * t, d = Math.sqrt(ax * ax + ay * ay + az * az);
    const cos = d0 > 1e-6 ? (dx * T.hx + dy * T.hy + dz * T.hz) / d0 : 0, full = o.fullSpeed == null ? SCORE.fullSpeed : o.fullSpeed;
    const bias = (o.bias == null ? SCORE.bias : o.bias) * clamp(T.speed / full, 0, 1);
    return d * (1 - bias * cos);
  }
  /** A loading radius widened by speed: base + speed × lookahead, by at most maxExtra. */
  function radius(base, speed, lookahead, maxExtra) { return base + clamp((speed || 0) * (lookahead == null ? SCORE.lookahead : lookahead), 0, maxExtra == null ? base : maxExtra); }
  /** Where the camera will be, written into out ([x, y, z]); the look-ahead is cut at maxAhead metres. */
  function ahead(out, x, y, z, T, lookahead, maxAhead) {
    let t = lookahead == null ? SCORE.lookahead : lookahead; if (T && maxAhead != null && T.speed * t > maxAhead) t = maxAhead / T.speed;
    const on = T && T.speed >= SCORE.minSpeed; out[0] = x + (on ? T.vx * t : 0); out[1] = y + (on ? T.vy * t : 0); out[2] = z + (on ? T.vz * t : 0); return out;
  }

  const BUDGET = { target: 1000 / 60, base: 7, min: 2.5, late: 2 };
  /** Milliseconds of building this frame may spend, from the measured frame time (an average, ms): `base` while frames
   *  take up to 1.15 × target, falling in a line to `min` at `late` × target. Not a number → base. */
  function budget(frameMs, o) {
    o = o || BUDGET; const target = o.target || BUDGET.target, base = o.base == null ? BUDGET.base : o.base, min = Math.min(base, o.min == null ? BUDGET.min : o.min), late = o.late || BUDGET.late;
    if (!(frameMs > 0)) return base; const k = clamp((frameMs / target - 1.15) / (late - 1.15), 0, 1); return base + (min - base) * k;
  }
  return { SCORE, BUDGET, pixelsPerRadian, screenError, errorDistance, scaleDistance, tracker, score, radius, ahead, budget };
});
