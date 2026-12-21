/* The Terrain Lab's worker (terrainlab.js): makes a landscape (terraingen.js) off the page and sends it back, its arrays
 * handed over rather than copied. Progress messages come first: { type: 'progress', msg }, then { type: 'done', R }. */
importScripts('erosion.js', 'terraingen.js');
onmessage = ({ data }) => {
  try {
    const R = OzoneTerrainGen.generate(data.settings, { progress: (msg) => postMessage({ type: 'progress', msg }) });
    const bufs = new Set();
    for (const v of [R.H, R.base, R.sea, R.change, R.A, R.rcv, R.till0, R.soft, ...R.stages.map((s) => s.H)]) if (v && v.buffer) bufs.add(v.buffer);
    postMessage({ type: 'done', R }, [...bufs]);
  } catch (e) { postMessage({ type: 'error', msg: e && e.message || String(e) }); }
};
