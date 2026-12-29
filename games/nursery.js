/* OZONE games — the nursery: the trees' and shrubs' pictures and models that the plants of an island or a city are drawn from (naturekit.js reads treeAtlas and
 * treeModelData), made as app.js makes them for the explorer: painted first, then with the scanned leaves. OzoneNursery is done
 * when the painted ones are there; the scans follow by themselves. One file for every game on its own stage (games/stage.js). */
window.OzoneNursery = new Promise((done) => setTimeout(async () => {
  try {
    window.treeAtlas = VegAtlas.buildAtlas(); await new Promise((r) => setTimeout(r, 0));
    window.treeModelData = HRDEMTrees.buildModels(); window.treeModelData.tallshrub = window.treeModelData.shrub; done(true);
  } catch (e) { console.warn('[nursery] simple trees', e); done(false); return; }
  try {
    const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; }), { scans, pics, picked } = await VegAtlas.loadScans(image);
    if (!Object.keys(scans).length && !picked.length) return; const A = VegAtlas.buildAtlas(null, scans, pics), T = window.treeAtlas;
    for (const k in A.avg) if (T.avg[k]) T.avg[k] = T.avg[k].map((v, i) => (i < 3 ? A.avg[k][i] : v)); T.pixels = A.pixels; window.dispatchEvent(new Event('ozone-atlas'));
  } catch (e) { console.warn('[nursery] painted leaves', e); }
}, 60));
