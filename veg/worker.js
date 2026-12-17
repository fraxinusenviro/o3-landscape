/* Procedural Vegetation Engine — prototype worker.
 * Generates plant prototypes off the main thread so streaming a forest never stalls the frame. Same code as
 * the main thread (VegEngine.buildPlant), so a prototype is bit-identical wherever it was built. */
/* global importScripts, VegEngine */
importScripts('core.js', 'atlas.js', 'trees.js', 'species-world.js', 'ferns.js', 'ecology.js', 'engine.js');
self.onmessage = (e) => {
  const { id, desc } = e.data;
  try {
    const p = VegEngine.buildPlant(desc);
    const plant = { kind: p.kind, species: p.species, params: p.params, lods: p.lods, triangles: p.triangles, stats: p.stats };
    self.postMessage({ id, plant }, p.lods.map((a) => a.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
