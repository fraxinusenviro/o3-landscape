/* OZONE — a ship between planets (spaceflight.js). starsystem.js lays a planet's system out; this flies a ship in it, as
 * numbers only (no drawing; the tests fly it), the way planetdrive.js drives a car. docs/SPACE_TRAVEL.md says how it plays.
 *
 *   ship(sys, id, o)   a ship standing on a planet (o.body, o.up: the direction of the place from the planet's centre) or
 *                      anywhere (o.pos). o.ground(body, u) is the height of the land or water over a planet's radius in
 *                      direction u, where the view knows it (the planet that is open); without it the ground is the sphere.
 *   s.step(dt, input)  input: { throttle −1…1, pitch, yaw, roll −1…1, lift −1…1, brake }. Returns the events of the step.
 *   s.go(index)        the autopilot: turn to a planet, fly round whatever is in the way and stop over it. s.go(null) ends it.
 *
 * ASSISTED FLIGHT   Not orbital mechanics: the ship goes where it points, and how fast it may go is set by how far it is
 *                   from the nearest surface (speedLimit), which is the rule Fly already has on a planet ("speed grows
 *                   with height"). Low over the ground it is an aircraft; in open space the limit is the distance to the
 *                   nearest surface each CLOSING seconds, so a crossing of any length takes about the same time (a minute
 *                   or two) and the ship slows by itself as a planet comes up. Nothing can be flown through.
 * WHOSE SKY         s.body is the planet whose reach the ship is in (reach(R) from its centre), or −1 in open space. The
 *                   view opens that planet's world when it changes ('enter' and 'leave' events).
 * LANDING           Touching the ground slowly, the right way up, lands the ship ('land'); otherwise it is pushed back
 *                   up ('bump'). Nothing breaks. A landed ship takes off on throttle or lift ('takeoff').
 *
 * Ship space is drive.js's: x to the pilot's right, y up, z forward. Positions are metres in the system's frame.
 * Pure (no DOM, no WebGL); tested in test/spaceflight.test.js. */
(function (root, factory) { const M = factory(typeof OzoneStarSystem !== 'undefined' ? OzoneStarSystem : typeof require === 'function' ? require('./starsystem.js') : null); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneSpaceflight = M; /* global OzoneStarSystem */
})(typeof self !== 'undefined' ? self : this, function (SYS) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const tangent = (v, u) => { const d = dot(v, u), t = [v[0] - u[0] * d, v[1] - u[1] * d, v[2] - u[2] * d]; return len(t) > 1e-9 ? unit(t) : unit(cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); };
  /** v turned about the unit axis k by angle a. */
  const turn = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };

  const CLOSING = 5;        // s: in space the ship may close a fifth of the distance to the nearest surface each second
  const SPEED_LOW = 60;     // m/s, the limit at the ground
  const SPEED_AIR = 400;    // m/s, the limit at the top of the air, and the least in space
  const SPEED_MAX = 3e6;    // m/s, the most anywhere
  const TOUCH = { sink: 8, slip: 15, lean: 0.5 }; // a landing: no faster than this down and across (m/s), the ship's up within this of the ground's (1 − cos)
  /** The top of a planet's air over its sea (m): 3 km on a 10 km planet, 9.5 km on a 100 km one. */
  const airTop = (R) => 30 * Math.sqrt(R);
  /** How far from a planet's centre its sky reaches (m): inside it the ship is "at" the planet. */
  const reach = (R) => 12 * R;
  /** Where the autopilot stops over a planet, from its centre (m): the height the Orbit view looks from. */
  const parking = (R) => 3 * R;
  /** How fast a ship may go `alt` m over the surface of a body of radius R (m/s). */
  function speedLimit(alt, R, star) {
    const top = star ? 0 : airTop(R); alt = Math.max(0, alt);
    if (alt < top) { const t = alt / top; return SPEED_LOW + (SPEED_AIR - SPEED_LOW) * t * t; }
    return clamp(SPEED_AIR + (alt - top) / CLOSING, SPEED_AIR, SPEED_MAX);
  }

  /* The ships. Each is a model file in vehicles/ made ready as the cars are (see docs/SPACE_TRAVEL.md, "A ship from
   * Sketchfab"), and what the view needs to draw and fly it: length (m, nose to tail), gear (m, the origin over the ground
   * when landed), eye (the pilot's eye, ship space), cam (the chase view: height, distance), engines ([x, y, z, radius] of
   * each exhaust, for the glow), turn (rad/s at full stick: pitch, yaw, roll) and credit (the entry credits.js lists).
   * `glb: null` is the drawn stand-in, used until a model is read and where none is chosen. */
  const SHIPS = {
    standin: { name: 'Survey ship', glb: null, length: 14, gear: 1.6, eye: [0, 1.9, 3.2], cam: [4.5, 26], engines: [[-1.6, 1.4, -6.6, 0.7], [1.6, 1.4, -6.6, 0.7]], turn: [0.9, 0.7, 1.4], credit: null },
  };

  /** A ship in a system. o: { body, up, fwd } to stand it on a planet, or { pos, fwd, up } anywhere; t the system's time
   *  (s; the planets stand where they are at it); ground(body, u) → m. */
  function ship(sys, id, o) {
    o = o || {}; const spec = SHIPS[id] || SHIPS.standin, B = SYS.bodies(sys, o.t || 0), ground = typeof o.ground === 'function' ? o.ground : () => 0;
    const of = (i) => B[i + 1], gnd = (b, u) => (b.star ? 0 : Math.max(0, ground(b.index, u) || 0));
    const S = { id: SHIPS[id] ? id : 'standin', spec, pos: [0, 0, 0], vel: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0], body: -1, near: -1, alt: 0, ground: 0, speed: 0, limit: 0, landed: false, dest: null, range: 0 };
    function frame(f, u) { S.fwd = unit(f); S.up = tangent(u, S.fwd); S.right = cross(S.up, S.fwd); }
    /** The body whose surface is nearest, and the ship's place over it. */
    function look() {
      let best = null, bd = Infinity; for (const b of B) { const d = len(sub(S.pos, b.pos)) - b.R; if (d < bd) { bd = d; best = b; } }
      const rel = sub(S.pos, best.pos), u = unit(rel); S.near = best.index; S.ground = gnd(best, u); S.alt = len(rel) - best.R - S.ground; S.limit = speedLimit(S.alt, best.R, best.star);
      return { b: best, u };
    }
    function sky(events) {
      if (S.body >= 0) { const b = of(S.body); if (len(sub(S.pos, b.pos)) > reach(b.R) * 1.15) { events.push({ type: 'leave', body: S.body }); S.body = -1; } }
      if (S.body < 0) for (const b of B) if (!b.star && len(sub(S.pos, b.pos)) < reach(b.R)) { S.body = b.index; events.push({ type: 'enter', body: b.index }); break; }
    }
    function stand(b, u, f) { S.pos = add(b.pos, u, b.R + gnd(b, u) + spec.gear); S.vel = [0, 0, 0]; S.landed = true; S.body = b.index; frame(tangent(f, u), u); S.up = u; S.right = cross(S.up, S.fwd); }

    /** Where to point to reach `to` without flying through anything: straight at it, or past the edge of what is in the way. */
    function aim(to) {
      const d = sub(to.pos, S.pos), L = len(d), dir = unit(d); let best = null, bt = Infinity;
      for (const b of B) { if (b === to) continue; const rel = sub(b.pos, S.pos), t = dot(rel, dir); if (t < 0 || t > L) continue; // not between us and it
        const keep = b.star ? b.R * 2.5 : b.R + airTop(b.R) * 2, off = sub(add(S.pos, dir, t), b.pos), miss = len(off);
        if (miss < keep && t < bt) { bt = t; best = { b, keep, off: miss > 1 ? unit(off) : tangent(S.up, dir) }; } }
      if (!best) return dir;
      const way = unit(sub(add(best.b.pos, best.off, best.keep * 1.25), S.pos)), u = unit(sub(S.pos, best.b.pos)), into = dot(way, u);
      return len(sub(S.pos, best.b.pos)) < best.keep && into < 0.35 ? unit(add(tangent(way, u), u, 0.6)) : way; // inside its keep-out: climb out first
    }

    S.go = (index) => { const b = index == null ? null : of(index); S.dest = b && !b.star ? index : null; return S.dest != null; };
    S.step = (dt, input) => {
      const events = [], I = input || {}; dt = clamp(dt || 0, 0, 0.1);
      let thr = clamp(I.throttle || 0, -1, 1), lift = clamp(I.lift || 0, -1, 1), pitch = clamp(I.pitch || 0, -1, 1), yaw = clamp(I.yaw || 0, -1, 1), roll = clamp(I.roll || 0, -1, 1), brake = !!I.brake;
      if (S.landed) { if (thr > 0.2 || lift > 0 || S.dest != null) { S.landed = false; S.vel = add([0, 0, 0], S.up, 6); events.push({ type: 'takeoff', body: S.body }); } else { S.speed = 0; look(); return events; } }
      let at = look();
      if (S.dest != null) { // the autopilot flies; a touch of the stick or the brake takes the ship back
        if (brake || pitch || yaw || roll) { S.dest = null; events.push({ type: 'manual' }); }
        else { const to = of(S.dest), d = len(sub(S.pos, to.pos)); S.range = d - parking(to.R);
          if (S.range <= 0) { S.dest = null; brake = true; thr = 0; events.push({ type: 'arrive', body: to.index }); }
          else { const want = aim(to), c = clamp(dot(S.fwd, want), -1, 1), ang = Math.acos(c);
            if (ang > 1e-4) { const k = unit(cross(S.fwd, want)), a = Math.min(ang, 0.9 * dt); frame(turn(S.fwd, len(cross(S.fwd, want)) > 1e-6 ? k : S.up, a), S.up); }
            thr = c > 0 ? c * c : 0; lift = S.alt < 200 ? 1 : 0; } }
      }
      if (S.dest == null) { const T = spec.turn; if (pitch) frame(turn(S.fwd, S.right, -pitch * T[0] * dt), turn(S.up, S.right, -pitch * T[0] * dt));
        if (yaw) frame(turn(S.fwd, S.up, yaw * T[1] * dt), S.up); if (roll) frame(S.fwd, turn(S.up, S.fwd, -roll * T[2] * dt)); } // stick back: nose up; right: nose and wing to the right
      // In the air the ship rights itself when the stick is let go of.
      if (!roll && !at.b.star && S.alt < airTop(at.b.R)) { const lv = tangent(at.u, S.fwd), k = 1 - Math.exp(-dt * 1.5); frame(S.fwd, [S.up[0] + (lv[0] - S.up[0]) * k, S.up[1] + (lv[1] - S.up[1]) * k, S.up[2] + (lv[2] - S.up[2]) * k]); }
      const want = brake ? [0, 0, 0] : add([S.fwd[0] * thr * S.limit, S.fwd[1] * thr * S.limit, S.fwd[2] * thr * S.limit], S.up, lift * Math.min(S.limit * 0.3, 90));
      const e = 1 - Math.exp(-dt * (brake ? 4 : 1.6)); S.vel = [S.vel[0] + (want[0] - S.vel[0]) * e, S.vel[1] + (want[1] - S.vel[1]) * e, S.vel[2] + (want[2] - S.vel[2]) * e];
      let v = len(S.vel); if (v > S.limit) { S.vel = S.vel.map((x) => x * S.limit / v); v = S.limit; }
      S.pos = add(S.pos, S.vel, dt); at = look();
      if (S.alt < spec.gear) { // the ground
        const u = at.u, sink = -dot(S.vel, u), slip = len(sub(S.vel, [u[0] * -sink, u[1] * -sink, u[2] * -sink]));
        if (!at.b.star && sink <= TOUCH.sink && slip <= TOUCH.slip && 1 - dot(S.up, u) <= TOUCH.lean && thr <= 0.2 && lift <= 0) { stand(at.b, u, S.fwd); S.dest = null; events.push({ type: 'land', body: at.b.index }); }
        else { S.pos = add(at.b.pos, u, at.b.R + S.ground + spec.gear); if (sink > 0) S.vel = add(S.vel, u, sink * 1.3); events.push({ type: 'bump', body: at.b.index, speed: Math.hypot(sink, slip) }); }
        at = look();
      }
      S.speed = len(S.vel); sky(events); return events;
    };

    if (o.pos) { S.pos = o.pos.slice(); frame(o.fwd || [0, 0, 1], o.up || [0, 1, 0]); sky([]); look(); }
    else { const b = of(o.body == null ? sys.home : o.body), u = unit(o.up || [0, 1, 0]); stand(b, u, o.fwd || [0, 0, 1]); look(); }
    return S;
  }

  return { CLOSING, SPEED_LOW, SPEED_AIR, SPEED_MAX, TOUCH, SHIPS, airTop, reach, parking, speedLimit, ship };
});
