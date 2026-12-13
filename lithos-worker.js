/* OZONE — the geology worker: makes LITHOS exposures off the page's thread (lithos.js has the rules; this only runs them).
 * geology.js keeps a small pool of these and gives each ONE job at a time, so a job no longer wanted is simply never sent
 * (cancellation is the queue's, not the worker's).
 *   { id, action: 'generate', exposure, heightfield, lod }   → { id, ok, value: { lods, bounds, ... } }   (buffers handed over)
 *   { id, action: 'glb', exposures, heightfield, geo, referenceOrigin } → { id, ok, value: ArrayBuffer }
 * The heightfield is a window of the terrain grid, true elevations, so a rock is set into exactly the ground it is drawn on. */
/* global importScripts, OzoneLithos */
importScripts('lithos.js');
self.onmessage = (ev) => {
  const m = ev.data, L = OzoneLithos;
  try {
    let value;
    if (m.action === 'generate') {
      const t0 = Date.now(), a = L.generatePlanned(m.exposure, { heightfield: m.heightfield }), lods = L.makeLODs(a, m.lod || {});
      value = { id: a.id, origin: a.origin, heading: a.heading, frame: a.frame, settings: a.settings, bounds: a.bounds, stats: a.stats, ms: Date.now() - t0,
        lods: lods.map((l) => ({ level: l.level, minDistance: l.minDistance, triangles: l.stats.triangles, parts: l.parts, talus: l.talus })) };
    } else if (m.action === 'glb') {
      const assets = m.exposures.map((e) => L.generatePlanned(e, { heightfield: m.heightfields ? m.heightfields[e.id] : m.heightfield }));
      value = L.encodeGLB(assets, { referenceOrigin: m.referenceOrigin, geo: m.geo });
    } else throw new Error('Unknown action ' + m.action);
    const transfer = new Set(), visit = (v) => { if (v instanceof ArrayBuffer) transfer.add(v); else if (ArrayBuffer.isView(v)) transfer.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) visit(v[k]); };
    visit(value); self.postMessage({ id: m.id, ok: true, value }, [...transfer]);
  } catch (e) { self.postMessage({ id: m.id, ok: false, error: String((e && e.message) || e) }); }
};
