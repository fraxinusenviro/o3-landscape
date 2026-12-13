/* OZONE — the forest layer's worker: makes the trees of seed cells off the page's own thread (forestlayer.js has the
 * rules; this only runs them). The page says which planet ({ t: 'world', p, edits }) and asks for cells
 * ({ t: 'cell', f, ix, iy, gen }); each answer carries the cell's trees in a buffer handed over, not copied. `gen`
 * counts the worlds told: an answer for an earlier one is dropped by the page. */
/* global importScripts, OzonePlanet, OzoneForest */
importScripts('planet.js', 'forestlayer.js', 'planetenv.js');
let W = null;
self.onmessage = (ev) => {
  const m = ev.data;
  if (m.t === 'world') { const world = OzonePlanet.make(m.p, m.edits); if (m.ho && m.ho.biome) OzonePlanetEnv.attach(world, OzonePlanet, m.ho); if (m.evo) world.setEvolution(m.evo); if (m.water) world.setWater(m.water); const geom = OzoneForest.sphereGeometry(OzonePlanet, world), source = OzoneForest.planetSource(OzonePlanet, world); W = { geom, source, provider: OzoneForest.makeProvider(geom, source, { cache: 64 }), gen: m.gen }; return; }
  if (m.t === 'cell' && W) {
    const t0 = performance.now(), c = OzoneForest.buildCell(W.geom, W.provider, W.source, m.f, m.ix, m.iy), tile = c.tile; delete c.tile;
    self.postMessage({ t: 'cell', gen: m.gen, ms: performance.now() - t0, cell: c, texels: tile.data, valid: tile.valid }, [c.data.buffer]);
  }
};
