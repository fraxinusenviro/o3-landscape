/* The Coastal Lab's worker (coastlab.js): makes a coast (coast.js) off the page and sends it back.
 *
 * It keeps the coast it made last, so a storm added to that coast is run on it in a fraction of the time a new one takes. Messages
 * in: { id, settings } for a coast, { id, ages: [years…], settings } for the heights of one coast at several ages. Out: { id, type:
 * 'progress', msg }, then { type: 'done', R }, or { type: 'age', years, n, H } for each age and { type: 'aged' } at the end. */
importScripts('coastkit.js', 'coastwaves.js', 'erosion.js', 'coastgeology.js', 'coastforms.js', 'coasttide.js', 'coaststorm.js', 'coastrock.js', 'coast.js');
let kept = null;
onmessage = ({ data }) => {
  const C = OzoneCoast, { id } = data, progress = (msg) => postMessage({ id, type: 'progress', msg });
  try {
    const s = C.settings(data.settings);
    if (data.ages) { let ground = null; for (const years of data.ages) { progress(`${years} years…`); const R = C.generate({ ...s, years, storms: [] }, { bare: true, ground, keep: ground ? null : (g) => { ground = g; } }); postMessage({ id, type: 'age', years, n: R.n, H: R.H }); } postMessage({ id, type: 'aged' }); return; }
    const t = Date.now(), bare = C.encode({ ...s, storms: [] }), had = kept ? kept.s.storms.map((x) => JSON.stringify(x)) : []; // the same coast with more storms than it had: only the new ones are run
    if (kept && C.encode({ ...kept.s, storms: [] }) === bare && had.length < s.storms.length && had.every((x, i) => x === JSON.stringify(s.storms[i]))) { C.weather(kept, s.storms.slice(had.length), progress); kept.ms.total = Date.now() - t; }
    else { kept = null; kept = C.generate(s, { progress }); }
    postMessage({ id, type: 'done', R: C.light(kept) });
  } catch (e) { kept = null; postMessage({ id, type: 'error', msg: e && e.message || String(e) }); }
};
