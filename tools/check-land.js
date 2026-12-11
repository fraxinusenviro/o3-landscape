/* A headless check that LAND HERE brings the globe's biomes into the studio (see README, "Landing").
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-land.js [planet biome to land on, default desert] [biome to paint on the globe first, default jungle]
 *
 * It opens planet seed 42, finds a square of the first biome, paints a patch of the second on the globe inside it, presses
 * LAND HERE (1 km) and compares every cell of the studio's paint and land model with the planet's biome at that cell.
 * Cells that are a lake or a river on the globe are counted apart (`fresh`): the studio gives them the land beside them.
 * Exit 0 when at least 97% of the cells agree. Needs Playwright with Chromium; pictures go to the current directory.
 * Off-site requests (fonts, the map) are answered empty, and the page is waited for by its own objects, not by the
 * network: waiting for "load" or for the network to go quiet times out. Software WebGL is slow: allow about six minutes.
 * The page then logs "L is not defined" from maploader.js (the map's library was not loaded): that is this check's doing. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); }); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' }))); // off-site fonts and map tiles are not needed, and are slow to fail here
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  // The map tiles and fonts are off-site and may never settle: wait for the app's own objects, not for the network.
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 }); lap('dom ready');
  await page.waitForFunction(() => window.OzonePlanetView && window.OzonePlanet && typeof PAINT !== 'undefined' && typeof LAYERS !== 'undefined', null, { timeout: 120000 }); lap('scripts ready');
  const want = process.argv[2] || 'desert', painted = process.argv[3] || 'jungle';
  const spot = await page.evaluate((want) => {
    const PL = OzonePlanet, w = PL.make({ seed: 42 }); let s = null;
    for (let i = 0; i < 6000 && !s; i++) { const y = 1 - 2 * (i + 0.5) / 6000, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = w.elev(x, y, z, 20);
      if (e > 20 && w.biome(x, y, z, e, 0) === want) { const ll = PL.latLon([x, y, z]), P = PL.patch(w, ll[0], ll[1], 1000); if ([[-300, -300], [300, -300], [-300, 300], [300, 300]].every(([a, b]) => { const d = P.dirAt(a, b); return w.biome(d[0], d[1], d[2], w.elev(d[0], d[1], d[2], 2), 0) === want; })) s = ll; } }
    return s; }, want);
  lap(`${want} at ${spot}`);
  await page.evaluate(([lat, lon]) => { localStorage.clear(); const V = OzonePlanetView; V.open({ seed: 42 }); V.flyTo(lat, lon, 2500); V.finish(); }, spot);
  await page.waitForTimeout(2500);
  // Work on the globe: paint a patch of another biome 250 m north-east of the centre, then mark the spot.
  const stroke = await page.evaluate(([lat, lon, b]) => { const V = OzonePlanetView, PL = OzonePlanet, w = PL.make({ seed: 42 }), P = PL.patch(w, lat, lon, 1000), ll = PL.latLon(P.dirAt(250, -250).slice());
    V.setTool('paint'); const ok = V.stroke(ll[0], ll[1], 140, b); V.setTool('look'); V.mark(lat, lon); V.finish(); return { ok, ll, edits: V.edits() }; }, [...spot, painted]);
  lap('stroke ' + JSON.stringify(stroke)); await page.waitForTimeout(2500);
  const sel = await page.evaluate(() => { const s = document.getElementById('gvSize'); s.value = '1000'; s.dispatchEvent(new Event('change', { bubbles: true })); return { size: s.value, spot: document.getElementById('gvSpot').textContent, disabled: document.getElementById('gvLand').disabled }; });
  lap('globe says: ' + JSON.stringify(sel)); await page.screenshot({ path: `globe-${want}.png` });
  await page.evaluate(() => document.getElementById('gvLand').click());
  await page.waitForFunction(() => !OzonePlanetView.active && PAINT.cells > 0 && LAYERS.land && LAYERS.land.painted, null, { timeout: 240000 }); lap('landed');
  await page.waitForTimeout(4000);
  const res = await page.evaluate(([lat, lon, st, b]) => {
    const PL = OzonePlanet, w = PL.make({ seed: 42 }, [{ t: 'paint', d: PL.dirOf(st[0], st[1]), r: 140, b }]), P = (w.setWater(w.hydroData()), PL.patch(w, lat, lon, 1000)), n = PAINT.n, size = S.width, studio = {}, globe = {}; let same = 0, land = 0, water = 0, fresh = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * size / n - size / 2, z = (j + 0.5) * size / n - size / 2, v = PAINT.grid[j * n + i], L = LAYERS.land.at(x, z), sb = v && L && L.stand ? L.stand.biome : null;
      if (!v) { water++; continue; } land++; studio[sb] = (studio[sb] || 0) + 1; if (sb !== PAINT.brushes[v - 1].b) throw new Error('land model and paint disagree');
      const d = P.dirAt(x, z), e = w.elev(d[0], d[1], d[2], 0.5), id = w.biome(d[0], d[1], d[2], e, 0); globe[id] = (globe[id] || 0) + 1; const Lm = PL.LANDED[id]; if (Lm ? Lm[0] === sb : (fresh++, true)) same++; }
    const pct = (o) => Object.fromEntries(Object.entries(o).sort((a, c) => c[1] - a[1]).map(([k, v]) => [k, +(v / land * 100).toFixed(1)]));
    return { fresh, source: S.source, size, cells: n * n, land, water, match: +(same / land * 100).toFixed(2), globe: pct(globe), studio: pct(studio), brushes: PAINT.brushes, options: [...document.querySelectorAll('#bpBiome option')].map((o) => o.value).filter((v) => ['desert', 'tundra', 'drygrass'].includes(v)) };
  }, [...spot, stroke.ll, painted]);
  console.log(JSON.stringify(res, null, 1)); await page.screenshot({ path: `studio-${want}.png`, timeout: 120000 }).catch((e) => console.log('studio picture not taken: ' + String(e).split('\n')[0]));
  console.log('errors:', JSON.stringify(errs.slice(0, 8), null, 1));
  await browser.close(); process.exit(res.match >= 97 ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
