/* OZONE — the planet's water worker: works out a planet's rivers and lakes (planet.js's hydrology) off the page's own
 * thread, which takes a second or so on a large world. The page says which planet and what has been done to its ground
 * ({ t: 'water', p, edits, gen }); the answer carries the drainage's arrays in buffers handed over, not copied, and the
 * page hands them to its world (world.setWater). `gen` counts the questions: an answer to an earlier one is dropped. */
/* global importScripts, OzonePlanet */
importScripts('planet.js');
self.onmessage = (ev) => {
  const m = ev.data; if (m.t !== 'water') return;
  const t0 = performance.now(), D = OzonePlanet.make(m.p, m.edits).hydroData();
  self.postMessage({ t: 'water', gen: m.gen, ms: performance.now() - t0, D }, [D.LK.buffer, D.levels.buffer, D.dry.buffer, D.PCA.buffer, D.first.buffer]);
};
