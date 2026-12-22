/* PIGEON CITY — HOW STRANGE IT GETS. Resonance (quest.js vars, 0–100) goes up with every site looked at and every mission done; here is what the
 * city does about it, a little more at each of five stages. What happens and when, and no more: play.js shows it. Pure.
 *   const X = PigeonStrange.create(rnd); X.tick(dt, resonance, { busy, mode, up }) → the id of what happens now, or null; X.stage */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonStrange = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const STAGES = [0, 20, 40, 60, 80, 100], stage = (r) => STAGES.filter((v) => r >= v).length - 1;
  /** What can happen: from which stage, how likely beside the others, where one must be, how long it lasts (s). */
  const EVENTS = {
    gaze: { from: 0, w: 1.2, on: ['walk'], s: 24 }, //              pigeons come down and look at you
    dusk: { from: 1, w: 1, on: ['walk', 'drive'], s: 11 }, //       the light goes, the lamps cannot decide
    ring: { from: 2, w: 1.1, on: ['walk', 'drive'], s: 26 }, //     a flock overhead in the shape of a sign
    sigil: { from: 2, w: 1.1, on: ['walk'], s: 45 }, //             a sign on the ground
    door: { from: 3, w: 1, on: ['walk'], s: 60 }, //                a door, standing by itself
    night: { from: 3, w: .9, on: ['walk', 'drive'], s: 20 }, //     the wrong hour altogether
    hang: { from: 3, w: 1.2, on: ['walk', 'drive', 'fly'], s: 55 }, // a street, the other way up, in the sky
  };
  const GAP = [100, 80, 62, 50, 38, 70]; // between one thing and the next
  const SAID = ['', 'The pigeons have started to count.', 'Something is drawing on the city, from the inside.', 'The city is not sure where it left everything.', 'There is another city. It is getting closer.', 'It came back.'];
  /** What the names of places say when nobody is reading carefully. */
  const ECHO = ['You have been here before. It was raining.', 'Population: one.', 'Closed until 1838.', 'This district is not here on Thursdays.', 'Please return it when you have finished.', 'Founded tomorrow.'];
  function create(rnd = Math.random) {
    const last = {}; let wait = 30, t = 0; const X = { stage: 0, tick, ECHO };
    function tick(dt, r, c = {}) {
      t += dt; X.stage = stage(r); wait -= dt; if (c.busy || (c.up || 0) > 90) { wait = Math.max(wait, 5); return null; } if (wait > 0) return null;
      const can = Object.entries(EVENTS).filter(([id, e]) => e.from <= X.stage && e.on.includes(c.mode || 'walk')); if (!can.length) { wait = 8; return null; }
      const old = ([id, e]) => e.w * (1 + .25 * (e.from === X.stage || e.from === 3 && X.stage > 3)) * Math.min(3, (t - (last[id] ?? -200)) / 90) * (.6 + .8 * rnd()); const id = can.map((q) => [old(q), q[0]]).sort((a, b) => b[0] - a[0])[0][1]; last[id] = t; wait = GAP[X.stage] * (.75 + .5 * rnd()) + EVENTS[id].s * .5; return id;
    }
    return X;
  }
  /** How bright the lamps are at t of a flicker, 0–1: never more than some two and a half times a second. */
  const lamps = (t) => { const v = .55 + .3 * Math.sin(t * 5.1) + .25 * Math.sin(t * 13.7 + 1.3) * (Math.sin(t * 1.9) > -.2 ? 1 : 0); return Math.min(1, Math.max(.05, v)); };
  /** The hour at u (0–1) of a spell that leaves `day` for `to` and comes back. */
  const hour = (u, day, to) => { const k = Math.min(1, Math.min(u, 1 - u) / .22), e = k * k * (3 - 2 * k); return day + (to - day) * e; };
  return { create, stage, STAGES, EVENTS, SAID, ECHO, lamps, hour };
});
