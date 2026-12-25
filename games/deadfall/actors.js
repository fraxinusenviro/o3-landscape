/* DEADFALL — THOSE WHO MOVE: the dead, and the men and women of the island's two other groups, each for a moment; what a shot
 * strikes; and who can see whom. Pure: no DOM, no engine; tested in test/deadfall.test.js. Headings are as the street's own people's
 * (cityactivity.js): the way faced is (cos h, sin h).
 *
 *   DeadfallActors.dead(z, dt, me, c)    one of the dead. z { x, z, kind, home, state: idle | seek | chase, h, gait, cool }
 *                                        me { x, z, safe, mode, quiet (how far off one is noticed: 1, less when low, more at a run) }   c { K (its kind), blocked(x, z), night 0..1, lure { x, z } | null, bite(z), call(z), rnd }
 *   DeadfallActors.man(m, dt, me, c)     one of the Cordon or the Tallymen. m { x, z, post, state: post | warn | fight, h, cool, warned }
 *                                        c { mood: hostile | wary | friendly, inside (the player is past the gate), blocked, sees(m), foe(m) → one of the dead near | null,
 *                                            shoot(m, at), say(m, kind), provoke(m), rnd }
 *   rayHit(o, d, list, range) → { who, t, head } | null · sight(blocked, ax, az, bx, bz) · hitChance(d, speed, dark) · noise(list, x, z, far) */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallActors = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  /** A step of v·dt the way (ux, uz), along a wall if there is one in the way. → how far it got. */
  function step(o, ux, uz, v, dt, blocked) {
    const x = o.x + ux * v * dt, z = o.z + uz * v * dt; let went = v * dt;
    if (!blocked(x, z)) { o.x = x; o.z = z; } else if (!blocked(x, o.z)) { o.x = x; went *= Math.abs(ux); } else if (!blocked(o.x, z)) { o.z = z; went *= Math.abs(uz); } else { const s = o.side || (o.side = o.x * 7 % 2 < 1 ? 1 : -1), X = o.x - uz * s * v * dt, Z = o.z + ux * s * v * dt; if (!blocked(X, Z)) { o.x = X; o.z = Z; } else { o.side = -s; went = 0; } }
    o.gait = (o.gait || 0) + went * 3.1; o.moved = went > v * dt * .2; return went;
  }
  const face = (o, to, dt, rate) => { o.h += turn(to - o.h) * Math.min(1, dt * rate); };

  const WIND = .38;
  function dead(z, dt, me, c) {
    const K = c.K, dx = me.x - z.x, dz = me.z - z.z, d = Math.hypot(dx, dz) || 1e-6, sense = K.sense * (1 + .45 * c.night) * (me.mode === 'drive' ? 1.5 : 1) * (me.quiet || 1);
    z.cool = Math.max(0, (z.cool || 0) - dt); z.t = (z.t || 0) + dt; z.moved = false; if (z.hitT > 0) { z.hitT -= dt; z.wind = 0; return z; } // a blow stops it for a moment
    if (c.lure && z.state !== 'chase' && Math.hypot(c.lure.x - z.x, c.lure.z - z.z) < 70) { z.state = 'seek'; z.tx = c.lure.x; z.tz = c.lure.z; z.t = 0; }
    if (!me.safe && d < sense && z.state !== 'chase') { z.state = 'chase'; z.t = 0; if (K.calls && c.call) c.call(z); }
    if (z.state === 'chase') {
      if (me.safe || d > sense * 2.2) { z.state = 'idle'; z.home = [z.x, z.z]; return z; }
      face(z, Math.atan2(dz, dx), dt, 6); const reach = K.r + (me.mode === 'drive' ? 2 : .8);
      // Within reach it gathers itself (WIND) and then goes for one: time to step away, or to strike first.
      if (z.wind > 0) { z.wind -= dt; if (z.wind <= 0) { z.wind = 0; z.cool = K.big ? 1.6 : 1.1; if (d > .7) step(z, dx / d, dz / d, 2.6, .12, c.blocked); if (d < reach + .45) c.bite(z); } return z; }
      if (d > reach) step(z, dx / d, dz / d, K.speed * (1 + .3 * c.night) * (z.pace || 1), dt, c.blocked); else if (z.cool <= 0) { z.wind = K.big ? .6 : WIND; if (c.lunge) c.lunge(z); }
      return z;
    }
    if (z.state === 'seek') { // to a noise or a light
      const tx = z.tx - z.x, tz = z.tz - z.z, l = Math.hypot(tx, tz); if (l < 2.5 || z.t > 26) { z.state = 'idle'; z.home = [z.x, z.z]; z.t = 0; return z; }
      face(z, Math.atan2(tz, tx), dt, 4); step(z, tx / l, tz / l, K.speed * .85, dt, c.blocked); return z;
    }
    // idle: stands, sways, and now and then goes a few steps
    if (z.t > (z.wait || 3)) { z.t = 0; z.wait = 2.5 + 6 * c.rnd(); if (c.rnd() < .55) { const a = c.rnd() * 6.283, r = 2 + 7 * c.rnd(); z.gx = z.home[0] + Math.cos(a) * r; z.gz = z.home[1] + Math.sin(a) * r; } else z.gx = null; }
    if (z.gx != null) { const tx = z.gx - z.x, tz = z.gz - z.z, l = Math.hypot(tx, tz); if (l < .6) z.gx = null; else { face(z, Math.atan2(tz, tx), dt, 2.5); if (!step(z, tx / l, tz / l, Math.min(.7, K.speed * .5), dt, c.blocked)) z.gx = null; } }
    return z;
  }
  /** What is heard: those of the dead within `far` of a noise go to see. → how many did. */
  function noise(list, x, z, far) { let n = 0; for (const q of list) { if (!q.alive || q.state === 'chase') continue; const d = Math.hypot(q.x - x, q.z - z); if (d < far) { q.state = 'seek'; q.tx = x + (q.x - x) / (d || 1) * 1.5; q.tz = z + (q.z - z) / (d || 1) * 1.5; q.t = 0; n++; } } return n; }

  /** How likely a shot from d metres is to strike somebody moving at speed (m/s), in the dark (0..1). */
  const hitChance = (d, speed = 0, dark = 0) => clamp(.72 - d / 95 - Math.min(.3, Math.abs(speed) * .035) - .22 * dark, .05, .8);

  function man(m, dt, me, c) {
    const dx = me.x - m.x, dz = me.z - m.z, d = Math.hypot(dx, dz) || 1e-6; m.cool = Math.max(0, (m.cool || 0) - dt); m.t = (m.t || 0) + dt; m.moved = false; if (m.hitT > 0) m.hitT -= dt;
    const z = c.foe(m); if (z) { face(m, Math.atan2(z.z - m.z, z.x - m.x), dt, 8); m.aim = true; if (m.cool <= 0) { m.cool = 1 + .8 * c.rnd(); c.shoot(m, z); } return m; } // the dead come first
    const hostile = c.mood === 'hostile' || m.angry > 0; if (m.angry > 0) m.angry -= dt;
    if (hostile && d < 85 && !me.safe && (m.state === 'fight' || d < 60 && c.sees(m))) {
      if (m.state !== 'fight') { m.state = 'fight'; m.t = 0; m.cool = .6 + c.rnd(); c.say(m, 'fight'); }
      face(m, Math.atan2(dz, dx), dt, 7); m.aim = true; const sees = d < 70 && c.sees(m);
      if (d > 34 || !sees && d > 6) step(m, dx / d, dz / d, 3.1, dt, c.blocked); else if (d < 9) step(m, -dx / d, -dz / d, 2.2, dt, c.blocked);
      if (sees && m.cool <= 0) { m.cool = 1.1 + 1.3 * c.rnd(); c.shoot(m, null); } if (!sees && m.t > 14 && d > 50) m.state = 'post'; return m;
    }
    if (m.state === 'fight') { m.state = 'post'; m.t = 0; }
    m.aim = false;
    if (c.mood !== 'friendly' && c.inside && d < 40) { // past the gate without leave: told, then counted down
      face(m, Math.atan2(dz, dx), dt, 6); m.aim = true; if (m.state !== 'warn') { m.state = 'warn'; m.t = 0; c.say(m, 'warn'); } else if (m.t > 4.5 && !m.told) { m.told = true; c.say(m, 'warn'); } else if (m.t > 9) { m.told = false; c.provoke(m); } return m;
    }
    if (m.state === 'warn') { m.state = 'post'; m.told = false; m.t = 0; }
    const px = m.post.x - m.x, pz = m.post.z - m.z, l = Math.hypot(px, pz);
    if (l > 1) { face(m, Math.atan2(pz, px), dt, 5); step(m, px / l, pz / l, 1.5, dt, c.blocked); if (m.t > 60) { m.x = m.post.x; m.z = m.post.z; } }
    else { if (d < 14) { face(m, Math.atan2(dz, dx), dt, 3); if (c.mood === 'friendly' && m.t > 12 && d < 8) { m.t = 0; c.say(m, 'calm'); } } else if (m.post.h != null) face(m, m.post.h, dt, 2); }
    return m;
  }

  /** What a shot from o [x, y, z] the way d [x, y, z] (a unit) strikes first within range: list of { x, z, gy (the ground), r, tall, alive }. */
  function rayHit(o, d, list, range, assist = 0) {
    let best = null; const a = d[0] * d[0] + d[2] * d[2]; if (a < 1e-9) return null;
    for (const q of list) {
      if (!q.alive) continue; const rx = q.x - o[0], rz = q.z - o[2], t = (rx * d[0] + rz * d[2]) / a; if (t < .2 || t > range || best && t > best.t) continue;
      const r = (q.r || .4) + .06 + assist * Math.min(1.6, .6 + t * .03), px = rx - d[0] * t, pz = rz - d[2] * t; if (px * px + pz * pz > r * r) continue; const y = o[1] + d[1] * t - (q.gy || 0), tall = q.tall || 1.78; if (y < -.1 || y > tall + .12) continue;
      best = { who: q, t, head: y > tall * .83 };
    }
    return best;
  }
  /** Whether nothing built stands between two points. */
  function sight(blocked, ax, az, bx, bz) { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 1.5); for (let i = 1; i < n; i++) { const u = i / n; if (blocked(ax + (bx - ax) * u, az + (bz - az) * u)) return false; } return true; }
  /** How far along a shot something built stands (or range). */
  function wall(blocked, o, d, range) { for (let t = 1.2; t < range; t += 1.2) if (blocked(o[0] + d[0] * t, o[2] + d[2] * t)) return t; return range; }
  return { step, dead, man, noise, hitChance, rayHit, sight, wall };
});
