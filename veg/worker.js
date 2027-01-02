/* Procedural Vegetation Engine — prototype worker.
 * Generates plant prototypes off the main thread so streaming a forest never stalls the frame. Same code as
 * the main thread (VegEngine.buildPlant), so a prototype is bit-identical wherever it was built. */
/* global importScripts, VegEngine */
importScripts('core.js', 'atlas.js', '../gardens.js', 'garden.js', 'trees.js', 'species-world.js', 'species-city.js', 'ferns.js', 'ecology.js', 'engine.js');
self.onmessage = (e) => {
  const { id, desc } = e.data;
  try {
    const p = VegEngine.buildPlant(desc);
    const plant = { kind: p.kind, species: p.species, params: p.params, lods: p.lods, triangles: p.triangles, stats: p.stats };
    // desc.detail === 'hero': the close-look mesh rides along (veg/trees.js THE HERO LEVEL), transferred like the levels
    if (p.hero) { plant.hero = p.hero; plant.heroTriangles = p.heroTriangles; }
    self.postMessage({ id, plant }, p.lods.concat(p.hero ? [p.hero] : []).map((a) => a.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
