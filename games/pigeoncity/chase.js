/* PIGEON CITY — WHO COMES AFTER YOU. Two kinds: the Civic Wardens, when there has been too much mayhem (cars on the streets, and wardens who get
 * out of them), and those of the Order who follow at a distance when one has been too curious. Rules only: play.js draws them. Pure.
 *   const C = PigeonChase.create({ path(ax, az, bx, bz) → [[x, z] …], nodes: [{ x, z }], blocked(x, z, r), rnd, emit(type, e), cars: a list to keep them in })
 *   C.tick(dt, me: { x, z, up, mode, speed, yaw }, heat 0–100) → heat, as it is afterwards; C.state 'calm' | 'hunt'; C.level 0–4; C.lost 0–1
 *   C.cars: [{ x, z, h, v, spin, model, variant }] (cityactivity.js sent), C.men: [{ x, z, yaw, gait, state }]
 *   C.ease: how much sooner than usual they lose one; C.grip: how fast they take hold (a pet can change both)
 *   emits: 'hunt' (level), 'level', 'lost' (level), 'caught' (level), 'wreck', 'out' (a man)
 *   PigeonChase.heat(hits, by) → what was struck is worth to them; followers(suspicion) → how many follow; follow(f, dt, me, c): one of them */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonChase = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const LEVELS = [25, 45, 65, 85], WORTH = { person: 5, bus: 5, tram: 5, car: 3.5, parked: 3, lamp: 2.5, tree: 1, prop: .5 };
  const SIGHT = 80, HIGH = 45, POLICE = 11, CALM = 14, GRACE = 30;
  /** How much they mind: by what was struck and how hard; less for what was only struck in turn. */
  const heat = (hits, by) => Math.min(14, hits.reduce((a, h) => a + (WORTH[h.kind] || .4) * clamp((h.speed || 5) / 10, .5, 1.6), 0) * ({ chain: .35, punch: .5, power: .25, pet: .15 }[by] || 1));
  const level = (h) => LEVELS.filter((v) => h >= v).length;

  function create(o) {
    const rnd = o.rnd || Math.random, emit = o.emit || (() => {}), cars = o.cars || [], men = [], clear = (ax, az, bx, bz, r) => { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 2.5); for (let i = 1; i < n; i++) if (o.blocked(ax + (bx - ax) * i / n, az + (bz - az) * i / n, r)) return false; return true; };
    const C = { state: 'calm', level: 0, lost: 0, held: 0, time: 0, grace: 0, cars, men, tick, stop, on: true, ease: 1, grip: 1 }; let come = 0, unseen = 0;
    /** A car comes from a corner some way off: not one that is looked at, if there is another. */
    function send(me) {
      let best = null, top = -Infinity; for (const n of o.nodes) { const dx = n.x - me.x, dz = n.z - me.z, l = Math.hypot(dx, dz); if (l < 110 || l > 230 || o.blocked(n.x, n.z, 1.6)) continue; const ahead = (dx * Math.sin(me.yaw || 0) - dz * Math.cos(me.yaw || 0)) / l, v = -Math.max(0, ahead) * 60 - Math.abs(l - 150) * .3 + rnd() * 40 - (cars.some((c) => Math.hypot(c.x - n.x, c.z - n.z) < 14) ? 500 : 0); if (v > top) { top = v; best = n; } }
      if (!best) return; const c = { x: best.x, z: best.z, h: 0, v: 5, spin: 0, model: POLICE, variant: Math.floor(rnd() * 3), think: 0, stuck: 0, aboard: 2, path: null, i: 1 }; think(c, me); if (c.path && c.path[1]) c.h = Math.atan2(c.path[1][1] - c.z, c.path[1][0] - c.x); cars.push(c);
    }
    function think(c, me) { c.think = .8 + rnd() * .5; const d = Math.hypot(me.x - c.x, me.z - c.z); c.straight = d < 45 && clear(c.x, c.z, me.x, me.z, 1.2); c.path = c.straight ? [[c.x, c.z], [me.x, me.z]] : o.path(c.x, c.z, me.x, me.z); c.i = 1; }
    function drive(c, dt, me) {
      const hunt = C.state === 'hunt', d = Math.hypot(me.x - c.x, me.z - c.z); c.d = d; c.think -= dt;
      if (!hunt) { if (!c.home) { c.home = o.nodes.reduce((b, n) => { const l = Math.abs(Math.hypot(n.x - me.x, n.z - me.z) - 300) + rnd() * 60; return l < b[0] ? [l, n] : b; }, [Infinity, null])[1]; c.path = c.home && o.path(c.x, c.z, c.home.x, c.home.z); c.i = 1; } } else { c.home = null; if (c.think <= 0) think(c, me); }
      const P = c.path || [[c.x, c.z], [c.x, c.z]]; while (c.i < P.length - 1 && Math.hypot(P[c.i][0] - c.x, P[c.i][1] - c.z) < 5) c.i++; const to = P[Math.min(c.i, P.length - 1)] || [me.x, me.z], turn = angle(Math.atan2(to[1] - c.z, to[0] - c.x) - c.h);
      // Hard on the heels of who drives; short of who stands.
      const near = me.mode === 'drive' ? 8 : 10, slow = Math.abs(me.speed || 0), top = 15 + 1.7 * C.level; let want = !c.path ? 0 : Math.abs(turn) > .7 ? 5 : top; if (hunt && d < near + 14 && slow < 6 && me.up < 6) want = d < near ? 0 : Math.min(want, 2 + (d - near) * .8); else if (hunt && d < 9) want = Math.min(want, slow);
      c.v += clamp(want - c.v, -11 * dt, 5 * dt); c.h += clamp(turn, -1, 1) * Math.min(1, c.v / 4) * 2.6 * dt; const x = c.x + Math.cos(c.h) * c.v * dt, z = c.z + Math.sin(c.h) * c.v * dt;
      if (c.straight && c.v > .5 && o.blocked(x + Math.cos(c.h) * 2, z + Math.sin(c.h) * 2, .9)) { c.v = 0; c.stuck += dt * 4; c.think = Math.min(c.think, .1); } else { c.x = x; c.z = z; c.spin = (c.spin + c.v * dt / .34) % TAU; if (want > 3 && c.v < 1) c.stuck += dt; else c.stuck = Math.max(0, c.stuck - dt); }
      if (hunt && c.aboard && d < near + 5 && c.v < 2.5 && me.mode === 'walk' && me.up < 6) { for (const e of [-1, 1]) { const m = { x: c.x - Math.sin(c.h) * 1.7 * e, z: c.z + Math.cos(c.h) * 1.7 * e, yaw: c.h + Math.PI / 2, gait: rnd() * 6, state: 'run', t: 0, up: 0, tip: 0, car: c }; men.push(m); emit('out', m); } c.aboard = 0; }
    }
    function run(m, dt, me) {
      m.t += dt; if (m.state === 'down') { m.vy -= 9.8 * dt; m.x += m.vx * dt; m.z += m.vz * dt; m.up += m.vy * dt; m.tip += m.spin * dt; if (m.up <= 0) { m.up = 0; m.vy = 0; m.vx *= .5; m.vz *= .5; m.spin = 0; m.tip = Math.PI / 2 * (1 - clamp((m.t - 6.2) / .8, 0, 1)); } if (m.t > 7) { m.state = 'run'; m.t = 0; m.tip = 0; } return; }
      const c = cars.includes(m.car) ? m.car : null, hunt = C.state === 'hunt', back = !hunt || me.mode !== 'walk' || Math.hypot(me.x - m.x, me.z - m.z) > 60, to = back ? c : me; if (!to) { m.gone = !hunt && m.t > 3 || Math.hypot(me.x - m.x, me.z - m.z) > 90; return; }
      const dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz) || 1e-6; m.d = back ? Infinity : d; if (back && d < 2.6) { m.gone = true; c.aboard = 2; c.think = 0; return; }
      m.yaw += angle(Math.atan2(dx, -dz) - m.yaw) * Math.min(1, dt * 8); const v = d < 1 ? 0 : back ? 4 : 5 + .3 * C.level; let ux = dx / d, uz = dz / d; const x = m.x + ux * v * dt, z = m.z + uz * v * dt; if (!o.blocked(x, z, .3)) { m.x = x; m.z = z; } else if (!o.blocked(x, m.z, .3) && Math.abs(ux) > .2) m.x = x; else if (!o.blocked(m.x, z, .3) && Math.abs(uz) > .2) m.z = z; else { m.x -= uz * v * dt; m.z += ux * v * dt; }
      m.moving = v > 0; if (v) m.gait += v * dt * 2.1;
    }
    function stop() { cars.length = men.length = 0; C.state = 'calm'; C.level = 0; C.lost = C.held = unseen = 0; }
    function tick(dt, me, h) {
      C.grace = Math.max(0, C.grace - dt); for (const c of C.known || []) if (!cars.includes(c) && !c.left) { h = Math.min(100, h + 6); emit('wreck', c); } C.known = cars.slice();
      if (!C.on) { if (C.state !== 'calm' || cars.length) stop(); C.known = []; return h; }
      const lv = level(h); if (C.state === 'calm') { if (lv && !C.grace) { C.state = 'hunt'; C.met = false; C.time = 0; C.level = lv; C.lost = C.held = unseen = 0; come = 1.2; emit('hunt', lv); } } else if (lv > C.level) { C.level = lv; emit('level', lv); }
      const hunt = C.state === 'hunt'; if (hunt) h = Math.max(h, CALM); // it does not blow over while they are at it
      if (hunt && cars.length < C.level && (come -= dt) <= 0) { come = 3.5; send(me); }
      for (const c of cars) drive(c, dt, me); for (const m of men) run(m, dt, me); for (let i = men.length - 1; i >= 0; i--) if (men[i].gone) men.splice(i, 1);
      for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i]; if (c.d > 420 || !hunt && (c.d > 170 || c.home && Math.hypot(c.home.x - c.x, c.home.z - c.z) < 8) || c.stuck > 6 && c.d > 30) { c.left = true; cars.splice(i, 1); } } C.known = cars.slice();
      if (!hunt) return h;
      // Seen by one with nothing in between; from above only when low.
      const sees = (q) => q.state !== 'down' && Math.hypot(q.x - me.x, q.z - me.z) < SIGHT && (Math.hypot(q.x - me.x, q.z - me.z) < 16 || clear(q.x, q.z, me.x, me.z, .05)); C.look = (C.look || 0) - dt; if (C.look <= 0) { C.look = .3; C.seen = me.up < HIGH && (cars.some(sees) || men.some(sees)); if (C.seen) C.met = true; }
      C.time += dt; const need = Math.max(6, 9 + 3 * C.level - Math.max(0, C.time - 60) * .08); // they tire of it
      unseen = C.seen ? Math.max(0, unseen - dt * 3) : unseen + dt * (C.met ? 1 : .18) * C.ease; C.lost = clamp(unseen / need, 0, 1); if (C.lost >= 1) { const l = C.level; C.state = 'calm'; C.level = 0; C.lost = C.held = unseen = 0; C.grace = 8; emit('lost', l); return CALM; }
      const hand = me.up < 4 && (men.some((m) => m.state === 'run' && m.d < 1.6) || me.mode === 'drive' && Math.abs(me.speed || 0) < 1.5 && cars.some((c) => c.d < 11)); C.held = clamp(C.held + (hand ? C.grip * dt / (me.mode === 'drive' ? 3 : 1.1) : -dt * .8), 0, 1);
      if (C.held >= 1) { const l = C.level; stop(); C.known = []; C.grace = GRACE; emit('caught', l); return 0; }
      return h;
    }
    return C;
  }

  /* ---- those who follow */
  const followers = (sus) => (sus >= 70 ? 3 : sus >= 50 ? 2 : sus >= 30 ? 1 : 0);
  /** One who follows: keeps some way off, always looking; near, they are not there. c: { blocked, gone(f) } */
  function follow(f, dt, me, c) {
    f.t = (f.t || 0) + dt; const dx = me.x - f.x, dz = me.z - f.z, d = Math.hypot(dx, dz) || 1e-6; f.d = d; f.yaw = Math.atan2(dx, -dz); if (d < 11 || d > 95 || f.t > 150) { f.away = true; c.gone(f, d < 11); return f; }
    if (d > (f.keep || 32)) { const v = Math.min(6, 1.4 + (d - f.keep) * .3), x = f.x + dx / d * v * dt, z = f.z + dz / d * v * dt; if (!c.blocked(x, z)) { f.x = x; f.z = z; } else { f.x -= dz / d * v * dt * .7; f.z += dx / d * v * dt * .7; if (c.blocked(f.x, f.z)) { f.away = true; c.gone(f, false); } } f.gait = (f.gait || 0) + v * dt * 3; } return f;
  }
  return { create, heat, level, followers, follow, LEVELS };
});
