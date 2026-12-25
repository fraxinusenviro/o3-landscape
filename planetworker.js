/* OZONE — the planet's water worker: works out a planet's rivers and lakes (planet.js's hydrology), and its roads if it has them, off the page's own
 * thread, which takes a second or so on a large world. The page says which planet and what has been done to its ground
 * ({ t: 'water', p, edits, gen, ho }: ho the experimental hydrology options, planet.js setHydroOptions); the answer carries the drainage's arrays in buffers handed over, not copied, and the
 * page hands them to its world (world.setWater). `gen` counts the questions: an answer to an earlier one is dropped. */
/* global importScripts, OzonePlanet */
importScripts('gullies.js', 'bogs.js', 'planet.js', 'planetenv.js');
let KEEP = null;
self.onmessage = (ev) => {
  const m = ev.data; if (m.t === 'tint') { tint(m); return; } if (m.t !== 'water') return;
  // With the experimental options (planetenv.js): the rock's erodibility for the incision and the evolution; the evolution
  // layer first (made from the ground before it), then the rivers over the evolved ground.
  // Made as the page makes it when it must (planet.js's prepareWater): the same steps, so the globe and a square agree.
  const t0 = performance.now(), W = OzonePlanet.make(m.p, m.edits), { D, evo } = OzonePlanet.prepareWater(W, m.ho || OzonePlanet.hydroOptionsFor(W.p), OzonePlanetEnv);
  const T = [D.LK.buffer, D.OC.buffer, D.levels.buffer, D.dry.buffer, D.PCA.buffer, D.PA.buffer, D.PCH.buffer, D.first.buffer, D.VCA.buffer, D.VL.buffer, D.vfirst.buffer]; if (D.AREA) T.push(D.AREA.buffer, D.DRN.buffer, D.HEAD.buffer); if (D.roads) for (const k of ['P', 'H', 'B', 'L', 'K', 'T']) T.push(D.roads[k].buffer);
  // KEEP (the experimental environment is on): this worker keeps the world it made, rivers and all, to answer the diagnostic's
  // colours (TINT below) off the page's thread; so the arrays are copied to the page, not handed over.
  if (m.keep) { W.setWater(D); KEEP = { gen: m.gen, W }; self.postMessage({ t: 'water', gen: m.gen, ms: performance.now() - t0, D, evo, kept: true }); return; }
  KEEP = null; if (evo) T.push(evo.delta.buffer); self.postMessage({ t: 'water', gen: m.gen, ms: performance.now() - t0, D, evo }, T);
};
/* TINT: a tile's land vertices coloured by a diagnostic layer (planetenv.js), for the world kept from water job `gen`: pos the
 * vertices (planet-centred metres), slope theirs (degrees). An answer for a world no longer kept says so (stale) and the page
 * drops it, as it drops an answer for a tile it has since made again. */
function tint(m) {
  if (!KEEP || KEEP.gen !== m.gen) { self.postMessage({ t: 'tint', key: m.key, stale: true }); return; }
  const W = KEEP.W, env = OzonePlanetEnv.of(W, OzonePlanet), n = m.slope.length, rgb = new Uint8Array(n * 4), a = {}, d = [0, 0, 0], R = W.R, t0 = performance.now();
  for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], r = Math.hypot(x, y, z); d[0] = x / r; d[1] = y / r; d[2] = z / r;
    const c = OzonePlanetEnv.colour(m.layer, env.attributes(d, r - R, m.slope[i], 0, a)); if (!c) continue; rgb[i * 4] = Math.round(c[0]); rgb[i * 4 + 1] = Math.round(c[1]); rgb[i * 4 + 2] = Math.round(c[2]); rgb[i * 4 + 3] = 255; }
  self.postMessage({ t: 'tint', key: m.key, tile: m.tile, rgb, ms: performance.now() - t0 }, [rgb.buffer]);
}
