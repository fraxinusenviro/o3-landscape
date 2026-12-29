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
 * sampling, collision, the direction of "up"). docs/history/ARCHITECTURE-1.79.md lists what was still different between them and why.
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
  const EYE = 1.7;            // m, the walker's eye above the ground (Island and Planet; Studio's figure stands 2.05 — see docs/history/ARCHITECTURE-1.79.md)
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

  /* The arrow keys, decided once: left and right TURN (they steer a vehicle); up and down MOVE on foot and in orbit, tilt the
   * view in flight (where W and S already move), and are the throttle in a vehicle. `lr` and `ud` are −1, 0 or 1. */
  const ARROWS = { walk: ['turn', 'forward'], fly: ['turn', 'pitch'], orbit: ['turn', 'forward'], drive: ['steer', 'forward'] };
  function arrows(mode, lr, ud) { const A = ARROWS[mode] || ARROWS.walk, o = { turn: 0, pitch: 0, forward: 0, steer: 0 }; o[A[0]] += lr || 0; o[A[1]] += ud || 0; return o; }
  /* Space, decided once: in flight it never climbs — it brakes (to a stop, where flight has no momentum); on foot it jumps or
   * swims up; in a vehicle it is the handbrake. (Orbit has no use for it in Studio; over a planet it still rises.) */
  const JUMP = 5; // off the ground at (m/s): 1.27 m up, over a guardrail (0.8 m) with room to spare, and a second in the air
  const SPACE = { walk: 'jump', fly: 'brake', orbit: '', drive: 'brake' };
  /* STEERING A VEHICLE (2.2), one rule for an island, a city, a planet and the Studio. The front wheels turn up to MAX_LOCK, and
   * not much further than the tyres can hold at the speed (hold: m/s² sideways; past it the caller lets them slip), so at a street's pace the turn is a tight one and at
   * speed it is as tight as there is grip for. And a corner is slowed for: with the stick hard over (corner: 0…1, eased in by the
   * caller so a dab at the wheel is only a dab) the speed comes down to what an ordinary street corner (CORNER_R) can be driven at. */
  const MAX_LOCK = 0.72, CORNER_R = 5.5;
  /** The front wheels' angle at full stick (rad) at v m/s, for a wheelbase of WB metres; ask: how many times the grip it goes for. */
  const steerLock = (v, WB, hold, ask) => Math.min(MAX_LOCK, Math.atan((ask || 1.6) * WB * hold / Math.max(0.01, v * v)));
  /** The speed (m/s) to take a corner at; Infinity while the stick is not well over. */
  const cornerSpeed = (corner, hold, R) => (corner <= 0.6 ? Infinity : Math.sqrt(hold * ((R || CORNER_R) + (1 - Math.min(1, corner)) * 200)));

  /* WHAT THE HANDS ASK OF A VEHICLE, one command whatever they hold: { steer −1…1 (right +), throttle 0…1, brake 0…1, reverse }.
   * throttle pushes the way `reverse` says. The service brake (Space, B, the pedal) only ever slows, and holds at a standstill; it
   * is the pull back (S, the stick down, the left trigger) that also reverses: at once from a standstill, but after a stop it
   * has itself brought about only when a moment in neutral has passed, so that braking to a line does not end in rolling back.
   * latch: { held }, the caller's, one a vehicle. hands: { steer, push −1…1, brake 0…1 or a boolean }. (Studio's handbrake is
   * drive.js's own, SPACE.drive read as ever.) */
  const NEUTRAL = 0.3, STILL = 0.05; // s; m/s
  function driveCommand(hands, latch, v, dt) {
    const h = hands || {}, push = padClamp(Number(h.push) || 0), back = Math.max(0, -push), c = { steer: padClamp(Number(h.steer) || 0), throttle: 0, brake: Math.max(0, Math.min(1, Number(h.brake) || 0)), reverse: false };
    if (!back) latch.held = 0; else if (v > STILL) latch.held = NEUTRAL; else if (latch.held > 0) latch.held = Math.max(0, latch.held - dt);
    if (push > 0) { if (v < -STILL) c.brake = Math.max(c.brake, push); else c.throttle = push; }
    else if (back) { if (latch.held > 0) c.brake = Math.max(c.brake, back); else { c.reverse = true; c.throttle = back; } }
    if (c.brake > 0.02) c.throttle = 0; return c;
  }
  /** A stick for driving, −1…1 each way as it lies (up is −y): → { steer, push }. The dead zone is taken out radially and the round of the
   *  stick let out toward the square it stands in, so that full lock and full throttle can be held together; steering has the finer middle. */
  function driveStick(x, y, dead) {
    x = Number(x) || 0; y = Number(y) || 0; const r = Math.hypot(x, y), dz = dead == null ? 0.12 : dead; if (r <= dz) return { steer: 0, push: 0 };
    const m = Math.min(1, (r - dz) / (1 - dz)), k = m / r * Math.min(1.3, r / Math.max(Math.abs(x), Math.abs(y))), sx = padClamp(x * k), sy = padClamp(-y * k);
    const push = Math.abs(sy) < 0.14 ? 0 : Math.sign(sy) * (Math.abs(sy) - 0.14) / 0.86; // a thumb gone sideways is not a dab at the brake
    return { steer: driveCurve(sx), push };
  }
  const driveCurve = (v) => v * (0.55 + 0.45 * v * v);
  /** How an island's car is tuned, by what one is about: `turn` and `centre` the seconds from straight to full lock and back (×(1 + `heavy`·v/20) going
   *  in), `ask` how far past the tyres' grip full lock goes, `r0` and `bend` the corner a steering of w is taken to be (a radius of r0 / w^bend, m) and `help`
   *  how much the car slows for it by itself, `brake` its stopping (m/s² on dry pavement), `verge` the metres over which a road's edge gives way to the ground. */
  const DRIVE = Object.freeze({
    city: Object.freeze({ turn: 0.2, centre: 0.13, heavy: 0.5, ask: 1.25, r0: 5.5, bend: 3, help: 1, brake: 12, verge: 2.4, soft: 11 }),
    explore: Object.freeze({ turn: 0.22, centre: 0.14, heavy: 0.6, ask: 1.25, r0: 5.5, bend: 3, help: 1, brake: 12, verge: 3, soft: 12 }),
    race: Object.freeze({ turn: 0.15, centre: 0.1, heavy: 0.4, ask: 1.4, r0: 9, bend: 4, help: 0.6, brake: 13, verge: 1.6, soft: 10 }),
  });
  /** The speed (m/s) at which the corner a steering of w (0…1) asks for can be held at `hold` m/s² sideways. */
  const bendSpeed = (w, hold, P) => Math.sqrt(hold * P.r0 / Math.max(1e-4, Math.pow(Math.min(1, w), P.bend)));

  /* A gamepad (the standard mapping). Left stick moves, right stick looks, the triggers are throttle and brake in a vehicle and
   * climb and descend in flight, the bumpers step through the ways of travelling, A is Space, B or a pressed left stick is Shift. */
  const PAD_DEADZONE = 0.16;  // of a stick's travel, radial
  const PAD_TRIGGER = 0.06;   // of a trigger's travel
  const PAD_LOOK = 2.2;       // rad/s, the right stick hard over (yaw); pitch is PAD_LOOK * PAD_PITCH
  const PAD_PITCH = 0.62;
  const PAD = { moveX: 0, moveY: 1, lookX: 2, lookY: 3, space: 0, fast: [1, 10], prev: 4, next: 5, down: 6, up: 7 };
  const padClamp = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  /** A stick with its dead zone taken out radially (so a diagonal is not lost) and the rest rescaled to 0…1, squared for a fine centre. */
  function padStick(x, y, dead) { x = Number(x) || 0; y = Number(y) || 0; const dz = dead == null ? PAD_DEADZONE : dead, r = Math.hypot(x, y); if (r <= dz) return [0, 0]; const m = Math.min(1, (r - dz) / (1 - dz)), k = m * m / r; return [padClamp(x * k), padClamp(y * k)]; }
  const padButton = (b) => (b == null ? 0 : typeof b === 'number' ? b : b.value != null ? Number(b.value) || (b.pressed ? 1 : 0) : b.pressed ? 1 : 0);
  const padTrigger = (b) => { const v = padButton(b); return v <= PAD_TRIGGER ? 0 : Math.min(1, (v - PAD_TRIGGER) / (1 - PAD_TRIGGER)); };
  /** A gamepad's sticks and buttons (navigator.getGamepads()[i], or anything of that shape) as plain axes, each −1…1 or 0/1:
   *  { x, y (forward +), lookX (right +), lookY (up +), up, down (the triggers), space, fast, prev, next, any }. Pure. */
  function padAxes(pad) {
    const a = (pad && pad.axes) || [], b = (pad && pad.buttons) || [], mv = padStick(a[PAD.moveX], a[PAD.moveY]), lk = padStick(a[PAD.lookX], a[PAD.lookY]);
    const o = { x: mv[0], y: -mv[1] || 0, lookX: lk[0], lookY: -lk[1] || 0, up: padTrigger(b[PAD.up]), down: padTrigger(b[PAD.down]), space: padButton(b[PAD.space]) > 0.5 ? 1 : 0, fast: PAD.fast.some((i) => padButton(b[i]) > 0.5) ? 1 : 0, prev: padButton(b[PAD.prev]) > 0.5 ? 1 : 0, next: padButton(b[PAD.next]) > 0.5 ? 1 : 0 };
    o.any = !!(o.x || o.y || o.lookX || o.lookY || o.up || o.down || o.space || o.fast || o.prev || o.next); return o;
  }
  /** What those axes ask of a way of travelling, in the words every renderer's step already uses:
   *  { forward, side, lift, turn, pitch, fast, brake, jump }. In a vehicle the triggers are throttle and brake/reverse and the
   *  left stick steers; in flight they climb and descend; on foot (swimming) and in orbit they rise and sink. Pure. */
  function padInput(mode, a) {
    const o = { forward: 0, side: 0, lift: 0, turn: 0, pitch: 0, fast: false, brake: false, jump: false }; if (!a) return o;
    o.turn = a.lookX || 0; o.pitch = a.lookY || 0; o.fast = !!a.fast; o.side = a.x || 0;
    if (mode === 'drive') { o.forward = padClamp((a.up || 0) - (a.down || 0) + (a.y || 0)); o.brake = !!a.space; }
    else { o.forward = a.y || 0; o.lift = (a.up || 0) - (a.down || 0); if (SPACE[mode] === 'brake') o.brake = !!a.space; else if (SPACE[mode] === 'jump') o.jump = !!a.space; }
    return o;
  }
  /** The next (step 1) or previous (−1) way of travelling among those an environment has. */
  function cycleMode(modes, mode, step) { const M = modes && modes.length ? modes : MODES, i = M.indexOf(mode), n = M.length; return M[(((i < 0 ? 0 : i + (step < 0 ? -1 : 1)) % n) + n) % n]; }

  /* What each HUD's line of key tips says. Where an environment differs it is because the travelling differs (Studio's
   * flight has no momentum to brake, so Space rises; a planet has a map and water to swim in), not because of habit. */
  const COMMON = { fly: 'WASD move · E/Q climb/descend · Shift fast', walk: 'WASD move · Shift run', drive: 'W/S throttle & reverse · A/D steer · B or Space brake · V camera · N vehicle' };
  const TIPS = {
    studio: { walk: COMMON.walk + ' · Mouse look · Q/E or arrows turn · Space jump · R cruise', fly: COMMON.fly + ' · Mouse look · Arrows turn/tilt · C also descends · Space stop', orbit: 'WASD pan · Drag orbit · Wheel zoom · N north', drive: COMMON.drive + ' · Shift boost · R right the vehicle' },
    island: { walk: COMMON.walk + ' · Drag look · Arrows turn · Space jump · L mouse look · V show yourself · E talk', fly: COMMON.fly + ' · Drag / arrows look · L mouse look · PgUp/PgDn altitude · H altitude mode · V speed · C cruise · Space brake', drive: COMMON.drive },
    planet: { walk: COMMON.walk + ' · Drag look · Arrows turn · L mouse look · E/Q swim up/down · M map', fly: COMMON.fly + ' · Drag / arrows look · L mouse look · PgUp/PgDn altitude · H altitude mode · V speed · C cruise · Space brake', orbit: 'Drag pan · Right-drag look · Wheel zoom · WASD pan · M map', drive: COMMON.drive + ' · R back to the road' },
  };
  /** The modes an environment has, in key order. */
  const modesOf = (env) => MODES.filter((m) => TIPS[env] && TIPS[env][m]);
  /** The key tips for a way of travelling in an environment, ending with the keys that change it. */
  function tips(env, mode) { const T = TIPS[env] || {}, t = T[mode]; if (!t) return ''; return t + ' · ' + modesOf(env).map((m) => keyOfMode(m) + ' ' + MODE_LABEL[m]).join(' · '); }

  // Advance by the current step only. Re-dividing total distance by the new
  // stride would change the supporting foot whenever the walker accelerates.
  function advanceGait(g, metres, dt, model) {
    const seconds = dt > 0 && dt <= .25 ? dt : 0;
    const distance = seconds && metres > 0 && metres <= seconds * 25 ? metres : 0;
    const moving = distance > .0001;
    const speed = moving ? distance / seconds : 0;
    const pace = model?.spec?.pace || (model ? 1.46 * model.tall * model.scale / 1.8 : 1.46);
    const t = Math.max(0, Math.min(1, (speed - WALK * .75) / (RUN * .75 - WALK * .75)));
    const blend = t * t * (3 - 2 * t);
    const cycles = Math.min(distance / (pace * (1 + 1.55 * blend)), seconds * (1.48 + .62 * blend));
    g.phase = ((g.phase || 0) + cycles) % 1;
    g.idleT = (g.idleT || 0) + seconds;
    const ease = 1 - Math.exp(-seconds * (moving ? 12 : 10));
    g.amp = (g.amp || 0) * (1 - ease) + (moving ? ease : 0);
    g.run = (g.run || 0) * (1 - ease) + blend * ease;
    return cycles;
  }
  return { advanceGait, MODES, MODE_KEYS, MODE_LABEL, modeForKey, keyOfMode, modesOf, EYE, WALK, RUN, RUN_FACTOR, SWIM, LOOK_DRAG, LOOK_LOCK, TURN_KEYS, FLIGHT_SPEEDS, FLIGHT_BOOST, FLIGHT_PROFILES, TIPS, tips,
    ARROWS, arrows, SPACE, JUMP, MAX_LOCK, CORNER_R, steerLock, cornerSpeed, NEUTRAL, driveCommand, driveStick, driveCurve, DRIVE, bendSpeed, PAD, PAD_DEADZONE, PAD_TRIGGER, PAD_LOOK, PAD_PITCH, padStick, padAxes, padInput, cycleMode };
});
