/* OZONE Terrain & Vegetation Engine — "Grab" navigation for the Orbit view (OzoneNav). No DOM, no WebGL.
 *
 * Every gesture is anchored to the point of the scene under the cursor, picked again at each press:
 *
 *   drag            the ground you took hold of stays under the cursor            grabPan
 *   right-drag      the view turns about the point you pressed on                 turn
 *   wheel, pinch    the camera closes on the point under the cursor, and glides   wheelStep, pinchWheel, zoomStep
 *   double-click    a short flight to the point                                   flyDist, ease
 *
 * The camera here is the Orbit view's: it looks along F from C, with no roll. Y is up, north is −z, and yaw and pitch are
 * the Orbit view's own (yaw 0 looks north, a negative pitch looks down; a drag to the right lowers the yaw):
 *
 *   F = (−sin yaw · cos pitch,  sin pitch,  −cos yaw · cos pitch)        R = (cos yaw, 0, −sin yaw)        U = R × F
 *
 * app.js holds the state (S.orbit, the target T = C + F · dist), picks the surface points and listens to the mouse, the
 * keys and the fingers; the arithmetic is here, where it is tested (test/nav.test.js). The feel — the constants in K — is
 * that of the Potree EarthControls as 3Dtrees.earth tunes them. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneNav = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const K = {
    ROT_YAW: 5,            // radians turned by a drag across the whole width of the view
    ROT_PITCH: 2,          // radians tilted by a drag down the whole height of the view
    PITCH_MIN: -1.5,       // looking almost straight down (not −π/2: the view keeps an "up")
    PITCH_MAX: -0.04,      // looking almost level
    WHEEL_MOUSE: 4.8,      // one notch of a mouse wheel
    WHEEL_PAD: 0.55,       // one event of a trackpad scroll
    WHEEL_CLAMP: 2.2,      // the most wheel taken in one frame …
    WHEEL_DAMP: 0.6,       // … and how much of it is used
    ZOOM_FRACTION: 0.2,    // of the distance to the point, per unit of wheel: a notch closes 2.2 × 0.6 × 0.2 ≈ 26 %
    GLIDE_RATE: 20,        // the zoom glides in: half of what is left every 1/20 s
    MIN_DIST: 1,           // a zoom stops this far (m) from the surface
    FLYTO_MS: 600,         // a double-click's flight
    PRESET_MS: 450,        // facing north, and the views from above and from the four sides
    FLY_FRACTION: 0.35,    // a flight ends at this share of the distance it started from …
    FLY_MIN: 3,            // … but no nearer than this (m)
    KEY_PAN: 0.04,         // an arrow-key step, as a share of the distance to the target …
    KEY_PAN_MIN: 0.25,     // … at least this (m) …
    KEY_SHIFT: 2.5,        // … times this with Shift …
    KEY_RATE: 10,          // … and this many steps a second while the key is held
    GRAZE: 0.02,           // a pan ray flatter than this (its |y|) is ignored: it would meet the ground at the horizon
    PAN_REACH: 40,         // a pan ray that meets the plane further than this many times the grab distance is ignored
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /** The Orbit camera's axes for a yaw and a pitch: F forward, R right, U up. */
  function frame(yaw, pitch) {
    const cp = Math.cos(pitch), F = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp], R = [Math.cos(yaw), 0, -Math.sin(yaw)];
    return { F, R, U: [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]] };
  }
  /** The view ray through a point of the screen (nx, ny in −1…1, y up), for a camera's axes; tanHalf is tan(vertical field of view / 2). */
  function ray(fr, nx, ny, tanHalf, aspect) { return unit(add(add(fr.F, fr.R, nx * tanHalf * aspect), fr.U, ny * tanHalf)); }
  /** Where a point shows on the screen (nx, ny in −1…1); null if it is behind the camera. */
  function project(C, fr, P, tanHalf, aspect) { const d = sub(P, C), z = dot(d, fr.F); return z > 1e-6 ? [dot(d, fr.R) / (z * tanHalf * aspect), dot(d, fr.U) / (z * tanHalf)] : null; }

  /** Grab-pan. The camera held the point P when the drag began; dir is the ray through the cursor now, cast with the camera's
   *  axes AS THE DRAG BEGAN (a pan never turns the view). The camera moves level, so that P is under the cursor: where the
   *  ray from the new position meets the level plane through P is P itself. Null when the ray is too flat, or points away
   *  from the plane, or meets it absurdly far off (more than `reach`) — the camera then stays where it is. */
  function grabPan(P, dir, camY, reach) {
    if (Math.abs(dir[1]) < K.GRAZE) return null;
    const t = (P[1] - camY) / dir[1]; if (!(t > 0) || t > reach) return null;
    return [P[0] - dir[0] * t, camY, P[2] - dir[2] * t];
  }

  /** Turn about the point P: a drag of (dx, dy) pixels on a view W × H, and a twist (radians, two fingers). The camera swings
   *  round P as one rigid body, so P keeps its place on the screen. Returns the new position, yaw and pitch. */
  function turn(C, P, yaw, pitch, dx, dy, W, H, twist = 0, pitchMin = K.PITCH_MIN, pitchMax = K.PITCH_MAX) {
    const a = frame(yaw, pitch), v = sub(C, P), x = dot(v, a.R), y = dot(v, a.U), z = dot(v, a.F);
    const yaw2 = yaw - K.ROT_YAW * dx / Math.max(1, W) + twist, pitch2 = clamp(pitch - K.ROT_PITCH * dy / Math.max(1, H), Math.min(pitchMin, pitch), Math.max(pitchMax, pitch));
    const b = frame(yaw2, pitch2);
    return { C: add(add(add(P, b.R, x), b.U, y), b.F, z), yaw: yaw2, pitch: pitch2 };
  }

  /** A wheel event as steps of zoom, + inwards: a mouse notch is a big step, a trackpad's stream of small events small ones. */
  function wheelStep(deltaY, deltaMode) {
    if (!deltaY) return 0;
    const pad = !deltaMode && (Math.abs(deltaY) < 40 || deltaY % 1 !== 0);
    return -Math.sign(deltaY) * (pad ? K.WHEEL_PAD : K.WHEEL_MOUSE);
  }
  /** A pinch as steps of zoom: the wheel that scales the distance to the point by before/after, so the ground follows the fingers. */
  function pinchWheel(spanBefore, spanAfter) { return (1 - spanBefore / Math.max(1, spanAfter)) / (K.ZOOM_FRACTION * K.WHEEL_DAMP); }

  /** One frame of zoom. z = { wheel, delta } is kept by the caller: wheel is what has been asked for since the last frame,
   *  delta the move still to be made (the glide). C is the camera, I the point under the cursor (null: nothing there — the
   *  zoom then runs along the view direction F), radius the distance the view is working at. A zoom in never ends nearer
   *  the point than minDist, a zoom out never further than maxDist. Returns the camera's new place, the new radius, and
   *  whether the glide is still running. */
  function zoomStep(z, C, I, F, radius, dt, minDist = K.MIN_DIST, maxDist = Infinity) {
    const wd = clamp(z.wheel, -K.WHEEL_CLAMP, K.WHEEL_CLAMP) * K.WHEEL_DAMP, fade = Math.pow(0.5, K.GLIDE_RATE * dt); z.wheel = 0;
    const bound = (dist, jump) => (jump > 0 ? Math.min(jump, Math.max(0, dist - minDist)) : Math.max(jump, Math.min(0, dist - maxDist)));
    if (wd) {
      let to = add(C, z.delta);
      if (I) { const dist = len(sub(I, to)), jump = bound(dist, dist * K.ZOOM_FRACTION * wd); to = add(to, unit(sub(I, to)), jump); radius = len(sub(I, to)); }
      else { const dist = Math.max(1, radius), jump = bound(dist, dist * K.ZOOM_FRACTION * wd); to = add(to, F, jump); radius = Math.max(minDist, dist - jump); }
      z.delta = sub(to, C);
    }
    const out = add(C, z.delta, 1 - fade); z.delta = [z.delta[0] * fade, z.delta[1] * fade, z.delta[2] * fade];
    const active = len(z.delta) > Math.max(0.002, radius * 2e-5); if (!active) { out[0] += z.delta[0]; out[1] += z.delta[1]; out[2] += z.delta[2]; z.delta = [0, 0, 0]; }
    return { C: out, radius, active };
  }

  /** How far from the point a double-click's flight ends, from the distance it starts at. */
  function flyDist(dist) { return clamp(dist * K.FLY_FRACTION, Math.min(K.FLY_MIN, dist), dist); }
  /** Quartic ease-out, 0…1. */
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 4); }
  /** From angle a towards b the short way round, by t. */
  function lerpAngle(a, b, t) { const TAU = Math.PI * 2, d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * t; }
  /** Metres a second the arrow keys move the target, at a distance from it. */
  function keySpeed(dist, shift) { return Math.max(K.KEY_PAN_MIN, dist * K.KEY_PAN) * (shift ? K.KEY_SHIFT : 1) * K.KEY_RATE; }
  /** The views of Alt+1…5 — from above (north up), from the south, the north, the west and the east. */
  const PRESETS = [{ name: 'Top', yaw: 0, pitch: K.PITCH_MIN }, { name: 'Front', yaw: 0, pitch: K.PITCH_MAX }, { name: 'Back', yaw: Math.PI, pitch: K.PITCH_MAX }, { name: 'Left', yaw: -Math.PI / 2, pitch: K.PITCH_MAX }, { name: 'Right', yaw: Math.PI / 2, pitch: K.PITCH_MAX }];

  return { K, PRESETS, frame, ray, project, grabPan, turn, wheelStep, pinchWheel, zoomStep, flyDist, ease, lerpAngle, keySpeed };
});
