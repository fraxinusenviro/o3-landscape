/* OZONE — a planet's star system (starsystem.js).
 *
 * A planet made by planet.js has always stood alone. This gives it neighbours: a star and three to six planets on rings
 * round it, all worked out from the planet's own settings, so the same planet always has the same system and nothing is
 * stored. The planet the system is made FROM is its HOME planet and is in it unchanged, settings and all; the others are
 * ordinary planet.js settings (seed, radius, sea, relief, temperature…), so each of them can be opened, orbited, flown
 * over, walked on and landed like any planet. spaceflight.js flies a ship between them; docs/SPACE_TRAVEL.md says how it
 * plays.
 *
 * THE SCALE       A small planet is 2 to 100 km in radius, so the system is small too: the star 500 km in radius, the
 *                 rings from about 6,000 to 85,000 km out, each about 1.7 times the one inside it. Everything is metres,
 *                 in one frame: the star at the origin, the rings near the plane y = 0.
 * THE CLIMATE     The inner planets are warm and the outer cold. The home planet takes the ring its own temperature
 *                 setting fits, so a cold home has warmer worlds inside it.
 * A SYSTEM HAS ONE HOME   systemOf(B), for a neighbour B, is B's own, different, system. A neighbour is therefore named by
 *                 its system and its ring: { key, index }.
 *
 * Pure (no DOM, no WebGL); tested in test/starsystem.test.js. */
(function (root, factory) { const M = factory(typeof OzonePlanet !== 'undefined' ? OzonePlanet : typeof require === 'function' ? require('./planet.js') : null); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneStarSystem = M; /* global OzonePlanet */
})(typeof self !== 'undefined' ? self : this, function (PL) {
  'use strict';
  const PI = Math.PI, KM = 1000, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function rng(seed) { let s = seed | 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  const STAR_RADIUS = 500 * KM;   // m
  const RING_FIRST = 6000 * KM;   // m, the innermost ring
  const RING_STEP = 1.7;          // each ring is about this many times the one inside it
  const YEAR_FIRST = 2 * 3600;    // s, the innermost ring's year (the others by Kepler's third law)
  /* The stars: name, colour [r, g, b] and brightness beside the home star's kind (the second). */
  const STARS = [['red dwarf', [1, 0.62, 0.42], 0.8], ['yellow star', [1, 0.95, 0.84], 1], ['white star', [0.9, 0.94, 1], 1.15], ['orange star', [1, 0.8, 0.58], 0.9]];
  const STAR_NAMES = ['Aster', 'Bryn', 'Cael', 'Dara', 'Eld', 'Fara', 'Gwyn', 'Hale', 'Ione', 'Kes', 'Lume', 'Mira', 'Nell', 'Oriel', 'Pyr', 'Rhea', 'Sol', 'Tarn', 'Una', 'Vey'];

  /** The system of a home planet: { key, home, star: { name, kind, radius, colour, light }, planets: [{ index, name, p, ring,
   *  phase, tilt, year, home }] }. `p` is the planet's planet.js settings; ring in m; phase and tilt in radians; year in s. */
  function systemOf(home) {
    const p = PL.normalize(home), r = rng(p.seed * 7919 + 17), n = 3 + Math.floor(r() * 4), kind = STARS[Math.floor(r() * STARS.length)];
    const star = { name: STAR_NAMES[Math.floor(r() * STAR_NAMES.length)], kind: kind[0], radius: STAR_RADIUS, colour: kind[1], light: kind[2] };
    const hi = clamp(Math.round((1 - p.temp) / 2 * (n - 1)), 0, n - 1), planets = [];
    for (let i = 0; i < n; i++) {
      // Every draw is made for every ring, the home's too, so the neighbours do not depend on which ring the home took.
      const ring = RING_FIRST * Math.pow(RING_STEP, i) * (0.92 + 0.16 * r()), phase = r() * 2 * PI, tilt = (r() - 0.5) * 0.12;
      const seed = 1 + Math.floor(r() * 999998), radius = PL.RADII[Math.floor(Math.pow(r(), 1.4) * PL.RADII.length)], sea = r() * 2 - 1, relief = 0.6 + r() * 1.2;
      const temp = 1 - 2 * i / (n - 1) + (r() - 0.5) * 0.4, ridge = Math.floor(r() * 3) - 1, sharp = 0.7 + r() * 0.9, open = r() * 0.6, roads = r() < 0.35 ? 1 : 0;
      const q = i === hi ? p : PL.normalize({ seed: seed === p.seed ? seed % 999998 + 1 : seed, radius, sea, relief, temp, ridge, sharp, open, roads, erosion: PL.EROSION_DEFAULT });
      planets.push({ index: i, name: PL.nameFor(q), p: q, ring, phase, tilt, year: YEAR_FIRST * Math.pow(ring / RING_FIRST, 1.5), home: i === hi });
    }
    return { key: 'sys:' + PL.paramKey(p), home: hi, star, planets };
  }

  /** Where a planet is at time t (s): [x, y, z] in m, the star at the origin. At t = 0 the system stands as it was made. */
  function place(sys, index, t) {
    const b = sys.planets[index], a = b.phase + 2 * PI * (t || 0) / b.year, c = Math.cos(b.tilt), s = Math.sin(b.tilt), x = Math.cos(a) * b.ring, z = Math.sin(a) * b.ring;
    return [x, z * s, z * c];
  }
  /** Everything a ship can run into or fly to, at time t: the star first (index −1), then the planets. Each { index, name,
   *  pos, R, star }. */
  function bodies(sys, t) {
    return [{ index: -1, name: sys.star.name, pos: [0, 0, 0], R: sys.star.radius, star: true }].concat(sys.planets.map((b) => ({ index: b.index, name: b.name, pos: place(sys, b.index, t), R: b.p.radius, star: false })));
  }
  /** The direction of the star seen from a planet (a unit vector, the system's frame): where its daylight comes from. */
  function sunFrom(sys, index, t) { const q = place(sys, index, t), l = Math.hypot(q[0], q[1], q[2]) || 1; return [-q[0] / l, -q[1] / l, -q[2] / l]; }
  /** The planets in the order of their distance from one of them (itself left out): [{ index, name, distance }], m between centres. */
  function neighbours(sys, index, t) {
    const o = place(sys, index, t);
    return sys.planets.filter((b) => b.index !== index).map((b) => { const q = place(sys, b.index, t); return { index: b.index, name: b.name, distance: Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) }; }).sort((a, b) => a.distance - b.distance);
  }

  return { STAR_RADIUS, RING_FIRST, RING_STEP, systemOf, place, bodies, sunFrom, neighbours };
});
