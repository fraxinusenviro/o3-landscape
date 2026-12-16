/* OZONE LANDSCAPE — a gamepad, in Studio, on an Island and on a Planet (1.80).
 *
 * One pad, read once a frame by whichever renderer is in front, and turned into the words its own step already uses
 * (forward, side, lift, turn, pitch, fast, brake) by controls.js — so nothing here knows about a square, an island or a
 * sphere, and no key events are made up. The renderer calls
 *
 *     const pad = OzoneGamepad.read(mode, now);      // { forward, side, lift, turn, pitch, fast, brake, jump, step, active }
 *
 * beside its key state, adds the axes to its own, turns the view by pad.turn * OzoneControls.PAD_LOOK * dt, and changes
 * its way of travelling when pad.step is −1 or 1 (a bumper pressed since the last frame).
 *
 *   left stick   move (steer, in a vehicle)          right stick   look
 *   RT / LT      throttle / brake and reverse in a vehicle; climb / descend in flight; rise / sink swimming and in orbit
 *   LB / RB      the previous / next way of travelling
 *   A            Space (brake in flight, the handbrake, jump)          B or L3     Shift (run, boost)
 *
 * The dead zone, the trigger threshold and the look speed are in controls.js. The reader is made by create() so that it
 * can be tested with pads that are not there (test/gamepad.test.js). */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneGamepad = M; })(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  let NAV = root.OzoneControls || (typeof require === 'function' && typeof module === 'object' ? require('./controls') : null); // looked for again at the first read, if controls.js came later
  const IDLE = Object.freeze({ forward: 0, side: 0, lift: 0, turn: 0, pitch: 0, fast: false, brake: false, jump: false, step: 0, active: false });
  /** The pad to listen to: the first connected one with the standard mapping, else the first with two sticks. */
  function choose(pads) { let other = null; for (const p of pads || []) { if (!p || p.connected === false || !p.axes || !p.buttons) continue; if (p.mapping === 'standard') return p; if (!other && p.axes.length >= 4) other = p; } return other; }
  /**
   * A reader over `getPads` (→ the list navigator.getGamepads() gives).
   * read(mode, now) → the pad's input for a way of travelling. Calls with the same `now` share one look at the pad, so
   * a bumper is a step exactly once however many callers there are that frame.
   */
  function create(getPads) {
    let at = null, axes = null, was = { prev: 0, next: 0 }, step = 0, seen = false;
    function poll(now) {
      if (now != null && now === at) return axes; at = now == null ? null : now; if (!NAV) NAV = root.OzoneControls || null; if (!NAV || !NAV.padAxes) { axes = null; step = 0; return null; }
      let pad = null; try { pad = choose(getPads ? getPads() : null); } catch (e) { pad = null; }
      if (!pad) { axes = null; step = 0; was = { prev: 0, next: 0 }; return null; }
      axes = NAV.padAxes(pad); step = (axes.next && !was.next ? 1 : 0) - (axes.prev && !was.prev ? 1 : 0); was = { prev: axes.prev, next: axes.next }; if (axes.any) seen = true;
      return axes;
    }
    function read(mode, now) { const a = poll(now); if (!a) return IDLE; const o = NAV.padInput(mode, a); o.step = step; o.active = a.any; return o; }
    return { poll, read, get connected() { return !!axes; }, /** Whether a pad has been touched this session (a HUD may then show its bindings). */ get used() { return seen; } };
  }
  const pads = () => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null);
  const main = create(pads);
  return { IDLE, choose, create, poll: main.poll, read: main.read, get connected() { return main.connected; }, get used() { return main.used; },
    BINDINGS: 'Left stick move · Right stick look · RT/LT throttle & brake, or climb & descend · LB/RB change mode · A brake/jump · B run/boost' };
});
