/* A headless check that the Water Lab's recipes reach the scene, and that LAND HERE brings a planet's lakes and rivers
 * into the studio with them (see README, "Water Lab").
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-water.js
 *
 * It opens the Water Lab in the editor, puts all eight kinds in use, lands a 1 km square of planet seed 7 (radius 10 km)
 * that holds a lake and rivers, and reports the studio's standing water, its channels and the recipe stones laid, against
 * what the planet says of the same square. Exit 0 when the lake has landed as water (within five points of the planet's
 * share), a planet river has landed as a channel and recipe stones are laid. Needs Playwright with Chromium; pictures go
 * to the current directory. As tools/check-land.js: off-site requests are answered empty, and software WebGL is slow. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.OzonePlanetUI && window.OzonePlanet && window.WaterLab && window.OzoneWaterLab && typeof WATER !== 'undefined' && typeof CHAN !== 'undefined', null, { timeout: 180000 }); lap('scripts ready');
  const lab = await page.evaluate(() => { localStorage.clear(); WaterLab.open(); WaterLab.useAll(true); return { pane: !!document.getElementById('waterlabPanel'), used: OzoneWaterLab.KIND_IDS.filter((k) => OzoneWaterLab.inUse(k)) }; });
  lap('lab ' + JSON.stringify(lab));
  const spot = [12.9185, 59.2557], p = { seed: 7, radius: 10000 };
  await page.evaluate(([p, lat, lon]) => { window.__landed = false; OzonePlanetUI.land(p, lat, lon, 1000).then(() => { window.__landed = true; }, (e) => { window.__landed = String(e && e.stack || e); }); }, [p, ...spot]);
  await page.waitForFunction(() => window.__landed, null, { timeout: 420000 }); lap('landed: ' + await page.evaluate(() => String(window.__landed)));
  await page.waitForTimeout(6000);
  const res = await page.evaluate(([p, lat, lon]) => {
    const PL = OzonePlanet, WL = OzoneWaterLab, w = PL.make(PL.normalize(p)); w.enableWater(); const P = PL.patch(w, lat, lon, 1000), n = 64; let lake = 0, wet = 0, deep = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * 1000 - 500, z = (j + 0.5) / n * 1000 - 500, lv = P.waters.level(x, z); if (lv > P.height(x, z)) { lake++; const k = Math.min(WATER.n - 1, Math.floor((z / S.depth + 0.5) * WATER.n)) * WATER.n + Math.min(WATER.n - 1, Math.floor((x / S.width + 0.5) * WATER.n)); if (WATER.level[k] > rawHeightAt(x, z)) wet++; } }
    const sc = WaterLab.state.scene, lines = P.streams(500), net = CHAN.net;
    return { source: S.source, size: S.width, planetLakeShare: +(lake / (n * n)).toFixed(3), lakeCellsWetInStudio: lake ? +(wet / lake).toFixed(3) : null, studioWaterShare: +(WATER.stats.share || 0).toFixed(3), studioWaterHa: +(WATER.stats.areaHa || 0).toFixed(1),
      planetRiverLines: lines.length, studioReaches: net && net.reaches ? net.reaches.length : 0, scene: sc, note: (document.querySelector('#waterlabPanel .wl-use') || {}).textContent };
  }, [p, ...spot]);
  console.log(JSON.stringify(res, null, 1));
  await page.screenshot({ path: 'water-studio.png', timeout: 180000 }).catch((e) => console.log('studio picture not taken: ' + String(e).split('\n')[0]));
  const off = await page.evaluate(() => { WaterLab.useAll(false); return WaterLab.state.scene; }); lap('stopped using all: scene ' + JSON.stringify(off));
  console.log('errors:', JSON.stringify(errs.slice(0, 8), null, 1));
  const ok = res.planetLakeShare > 0.05 && Math.abs(res.studioWaterShare - res.planetLakeShare) < 0.05 && res.lakeCellsWetInStudio > 0.9 && res.studioReaches > 0 && res.scene && res.scene.drawn > 0 && !off;
  await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
