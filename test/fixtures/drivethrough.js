/* THE COMPARISON DRIVE of docs/DRIVING-ROADS.md, in the story's city: from a narrow street through a junction, over the bridge, on to the gravel of the
 * raceway's lane and out again, past a turning, and back to the goal. The same hands every time: a driver who looks a little ahead along the way the
 * guide shows and brakes for its bends. Used by test/drivethrough.test.js and by tools/measure-roads.js. No assertions here. */
'use strict';
const I = require('../../island'), C = require('../../city'), RN = require('../../roadnet'), RW = require('../../roadworks'), TW = require('../../islandtravel'), PD = require('../../planetdrive'), W = require('../../games/pigeoncity/world'), Play = require('../../games/pigeoncity/play');
function city(gen = 2) { const p = W.params(I, C), g = I.generate(p); Play.ready({ g, mode: 'story', seed: 1, I }); const works = RW.open(g, { seed: 1, gen, urban: (x, z) => C.urbanAt(g, x, z) }), surface = TW.surface(g, p); works.on({ name: 'ground', swap: () => surface.relay() }); return { g, p, works, surface }; }
/** Where it goes: { start, goals: [[x, z] …] } from the city itself: a narrow street near the bridge, its far side, the gravel lane, home. */
function plan(g) {
  const N = RN.of(g), bridge = N.links.find((l) => l.level), lane = N.links.find((l) => l.surface === 'gravel'), b0 = N.nodes[bridge.from].p, near = (p) => N.links.filter((l) => l.cls === 2 && l.kind === 'street' && l.len > 50).sort((a, b) => Math.hypot(a.line[0][0] - p[0], a.line[0][1] - p[1]) - Math.hypot(b.line[0][0] - p[0], b.line[0][1] - p[1]))[0], home = near(b0), beyond = N.nodes[bridge.to], next = N.links[beyond.links.find((i) => i !== bridge.i)];
  return { bridge: bridge.id, lane: lane.id, start: N.at(home, 12), home: N.at(home, home.len * .5).p, goals: [N.at(next, next.len * .6).p, N.at(lane, lane.len * .6).p] };
}
/** From where it stands to each goal in turn. o: { top m/s, limit s, miss: at this turning (its number) it goes straight on for `over` s } → what happened. */
function drive(w, P, goals, o = {}) {
  const { g, surface } = w, N = RN.of(g), c = TW.controller(surface, P.start.p[0], P.start.p[1]), s = c.s, dt = 1 / 60, top = o.top || 13.9, log = { path: [], seconds: 0, metres: 0, off: 0, hits: 0, reached: [], thoughts: 0, status: [], over: new Set(), stuck: 0, missed: false }; s.vehicle = PD.SPECS.wrx; if (!c.mode('drive')) throw Error(s.message); s.tune = 'city'; s.yaw = Math.atan2(P.start.t[0], -P.start.t[1]); s.speed = 0;
  let turns = 0, was = '', back = 0, still = 0, straight = 0;
  for (const goal of goals) {
    const G = N.guide({ use: 'car' }); let t = 0; for (; t < (o.limit || 400); t += dt) {
      const q = G.update({ p: [s.x, s.z] }, { p: goal }, dt); if (q.status !== 'ok' && q.status !== 'here') { log.status.push(q.status); break; } if (q.left != null && q.left < 9 || Math.hypot(goal[0] - s.x, goal[1] - s.z) < 9) { log.status.push(q.end && q.end.short > 2 ? 'short' : 'ok'); log.reached.push(goal); break; }
      const L = q.line; let look = 5 + s.speed * .55, p = L[L.length - 1], far = 0, vmax = top; for (let i = 1; i < L.length; i++) { const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); if (look <= l && look >= 0) { p = [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * look / l, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * look / l]; } look -= l; far += l; if (far < 70 && i + 1 < L.length) { const a = Math.atan2(L[i][0] - L[i - 1][0], -(L[i][1] - L[i - 1][1])), b = Math.atan2(L[i + 1][0] - L[i][0], -(L[i + 1][1] - L[i][1])), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); if (d > .25) vmax = Math.min(vmax, Math.sqrt((d > 1 ? 4.6 : 7.5) ** 2 + 2 * 3.6 * Math.max(0, far - 5))); } if (far > 80) break; }
      if (q.turn && q.turn.turn !== 'on') { const k = q.turn.s.toFixed(0) + G.thought; if (k !== was) { was = k; turns++; } if (o.miss === turns && !log.missed && q.turn.in < 12) { log.missed = true; straight = o.over || 3; log.at = [s.x, s.z]; } }
      let e = Math.atan2(p[0] - s.x, -(p[1] - s.z)) - s.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); if (straight > 0) { straight -= dt; e = 0; vmax = 9; }
      if (Math.abs(e) > 2 && !back && s.speed < 3 && straight <= 0) vmax = 4; if (Math.abs(s.speed) < .25) still += dt; else still = 0; if (still > 1.2) { back = 1.6; still = 0; log.stuck++; }
      let input = back > 0 ? { forward: -1, side: -Math.sign(e) } : { side: Math.max(-1, Math.min(1, e * 2.2)), forward: s.speed < vmax - .4 ? .8 : 0, brake: s.speed > vmax + .8 }; if (back > 0) back = Math.max(0, back - dt);
      const x = s.x, z = s.z, v = s.speed; c.tick(input, dt); if (surface.wallHit && surface.wallHit(s.x, s.z, .95)) { s.x = x; s.z = z; s.speed = -.2 * v; log.hits++; } log.metres += Math.hypot(s.x - x, s.z - z); log.seconds += dt; if (q.off > log.off && straight <= 0 && !log.missed) log.off = q.off; const h = N.project([s.x, s.z], { max: 20 }); if (h) { if (h.link.level) log.over.add('bridge'); if (h.link.surface === 'gravel' && h.d < h.link.half) log.over.add('gravel'); if (h.link.id === o.shut && h.s > h.link.len * .3 && h.s < h.link.len * .7) log.over.add('shut'); } if (Math.round(log.seconds * 60) % 30 === 0) log.path.push([+s.x.toFixed(3), +s.z.toFixed(3), +s.speed.toFixed(3)]);
    } if (t >= (o.limit || 400)) log.status.push('time'); log.thoughts += G.thought;
  } log.over = [...log.over].sort(); log.seconds = +log.seconds.toFixed(2); log.metres = +log.metres.toFixed(1); log.end = [s.x, s.z]; return log;
}
module.exports = { city, plan, drive };
