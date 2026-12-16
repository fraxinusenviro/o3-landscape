/* OZONE LANDSCAPE — one set of controls for moving about, in Studio, on an Island and on a Planet (1.79).
 *
 * The three environments each grew a way of travelling of their own (app.js, islandtravel.js / islandflight.js,
 * planetview.js), and with it keys and speeds of their own: 1 was Walk in Studio and Orbit on a planet, flight climbed on
 * Space in one and braked on it in another, a walker covered 2 m/s on an island and 6 on a planet. This file is the one
 * place those conventions are written down. The three renderers read it — the keys that choose a way of travelling, the
 * walker's eye height and pace, how far a drag turns the view, the flight speeds, and the line of key tips each HUD shows —
 * so a habit learnt in one environment holds in the others, and a change made here is a change in all three.
 *
 * What is NOT here is the travelling itself: a flat square, an island plane and a sphere each keep their own step (ground
 * sampling, collision, the direction of "up"). docs/ARCHITECTURE.md lists what is still different between them and why.
 *
 * Pure (no DOM), tested in test/controls.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneControls = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** The ways of travelling, in the order of their keys: 1 Walk · 2 Fly · 3 Orbit · 4 Drive. (Run is Walk with Shift held.) */
  const MODES = ['walk', 'fly', 'orbit', 'drive'];
  const MODE_KEYS = { 1: 'walk', 2: 'fly', 3: 'orbit', 4: 'drive' };
  const MODE_LABEL = { walk: 'Walk', fly: 'Fly', orbit: 'Orbit', drive: 'Drive' };
  /** The way of travelling a key asks for, if this environment has it: `key` is e.key ('1') or e.code ('Digit1', 'Numpad1'). */
  function modeForKey(key, available) { const m = /^(?:Digit|Numpad)?([1-4])$/.exec(String(key || '')), mode = m ? MODE_KEYS[m[1]] : null; return mode && (!available || available.includes(mode)) ? mode : null; }
  const keyOfMode = (mode) => { const i = MODES.indexOf(mode); return i < 0 ? '' : String(i + 1); };

  /* On foot. */
  const EYE = 1.7;            // m, the walker's eye above the ground (Island and Planet; Studio's figure stands 2.05 — see ARCHITECTURE.md)
  const WALK = 4;             // m/s
  const RUN_FACTOR = 2.5;     // Shift
  const RUN = WALK * RUN_FACTOR;
  const SWIM = 2.2;           // m/s
  /* Looking. */
  const LOOK_DRAG = 0.004;    // rad per CSS px, a drag (Island, Planet, and Studio's orbit)
  const LOOK_LOCK = 0.00225;  // rad per px with the pointer locked (Studio's walk and fly)
  const TURN_KEYS = 1.6;      // rad/s, the arrow keys
  /* Flying (Island and Planet: flight with momentum; V steps through the three). */
  const FLIGHT_SPEEDS = [12, 62, 130], FLIGHT_BOOST = 260, FLIGHT_PROFILES = ['Survey', 'Travel', 'Transit'];

  /* What each HUD's line of key tips says. Where an environment differs it is because the travelling differs (Studio's
   * flight has no momentum to brake, so Space rises; a planet has a map and water to swim in), not because of habit. */
  const COMMON = { fly: 'WASD move · E/Q climb/descend · Shift fast', walk: 'WASD move · Shift run', drive: 'W/S throttle & reverse · A/D steer · Space brake · V camera · N vehicle' };
  const TIPS = {
    studio: { walk: COMMON.walk + ' · Mouse look · Q/E turn · Space jump · R cruise', fly: COMMON.fly + ' · Mouse look · Space/C also climb/descend', orbit: 'WASD pan · Drag orbit · Wheel zoom · N north', drive: COMMON.drive + ' · Shift boost · R right the vehicle' },
    island: { walk: COMMON.walk + ' · Drag / arrows look', fly: COMMON.fly + ' · Drag / arrows look · PgUp/PgDn altitude · H altitude mode · V speed · C cruise · Space brake', drive: COMMON.drive },
    planet: { walk: COMMON.walk + ' · Drag look · E/Q swim up/down · M map', fly: COMMON.fly + ' · Drag / arrows look · PgUp/PgDn altitude · H altitude mode · V speed · C cruise · Space brake', orbit: 'Drag pan · Right-drag look · Wheel zoom · WASD pan · M map', drive: COMMON.drive + ' · R back to the road' },
  };
  /** The modes an environment has, in key order. */
  const modesOf = (env) => MODES.filter((m) => TIPS[env] && TIPS[env][m]);
  /** The key tips for a way of travelling in an environment, ending with the keys that change it. */
  function tips(env, mode) { const T = TIPS[env] || {}, t = T[mode]; if (!t) return ''; return t + ' · ' + modesOf(env).map((m) => keyOfMode(m) + ' ' + MODE_LABEL[m]).join(' · '); }

  return { MODES, MODE_KEYS, MODE_LABEL, modeForKey, keyOfMode, modesOf, EYE, WALK, RUN, RUN_FACTOR, SWIM, LOOK_DRAG, LOOK_LOCK, TURN_KEYS, FLIGHT_SPEEDS, FLIGHT_BOOST, FLIGHT_PROFILES, TIPS, tips };
});
