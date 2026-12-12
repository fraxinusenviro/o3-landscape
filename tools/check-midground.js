/* A headless check of the MID-GROUND (midground.js): the same ground cover on the globe and in the studio.
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-midground.js [planet biome, default grassland]
 *
 * It opens planet seed 42, finds a square of the biome, flies over it at 45 m and takes the globe's picture twice: with the
 * mid-ground, the water's reflections, and the gullies and far shadows left out (the ground's developer switch, bits 512,
 * 1024 and 2048) and with them. Then it presses LAND HERE (1 km) and takes the studio's picture of the same square, floods
 * the square 4 m deep and takes its water twice, with its reflections off and on. It passes when no shader failed to
 * compile, the mid-ground changes the globe's picture and its ground varies no less from place to place with it than
 * without, the studio's terrain shader carries the same chunk, and the reflections change the picture of the studio's water.
 * Pictures go to the current directory: midground-globe-before.png, midground-globe-after.png, midground-studio.png,
 * midground-studio-water-before.png, midground-studio-water-after.png. Needs Playwright with Chromium. Off-site requests are answered empty and the page is waited for
 * by its own objects (see check-land.js). Software WebGL is slow: allow about fifteen minutes. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error' || /did not compile|shader|ERROR:/i.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.OzonePlanetView && window.OzonePlanet && window.OzoneMidground && typeof PAINT !== 'undefined' && typeof LAYERS !== 'undefined', null, { timeout: 180000 }); lap('scripts ready');
  const want = process.argv[2] || 'grassland';
  const spot = await page.evaluate((want) => {
    const PL = OzonePlanet, w = PL.make({ seed: 42 }); let s = null;
    for (let i = 0; i < 6000 && !s; i++) { const y = 1 - 2 * (i + 0.5) / 6000, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = w.elev(x, y, z, 20);
      if (e > 20 && w.biome(x, y, z, e, 0) === want) { const ll = PL.latLon([x, y, z]), P = PL.patch(w, ll[0], ll[1], 1000); if ([[-300, -300], [300, -300], [-300, 300], [300, 300]].every(([a, b]) => { const d = P.dirAt(a, b); return w.biome(d[0], d[1], d[2], w.elev(d[0], d[1], d[2], 2), 0) === want; })) s = [ll[0], ll[1], w.elev(x, y, z, 1)]; } }
    return s; }, want);
  if (!spot) throw new Error('no square of ' + want); lap(`${want} at ${spot}`);
  await page.evaluate(([lat, lon, e]) => { localStorage.clear(); const V = OzonePlanetView; V.open({ seed: 42 }); V.flyTo(lat, lon, e + 45, -0.32, 'fly'); V.finish(); V.sun = ((lon + 55) % 360 + 360) % 360; }, spot);
  await page.waitForFunction(() => OzonePlanetView._gl().texOn, null, { timeout: 240000 }).catch(() => lap('the ground photographs did not load')); await page.evaluate(() => { const f = document.getElementById('gvFold'); if (f && f.getAttribute('aria-expanded') === 'true') f.click(); });
  const clip = { x: 200, y: 450, width: 1000, height: 400 }, shots = {};
  for (const [name, off] of [['before', 3584], ['after', 0]]) { await page.evaluate((off) => { OzonePlanetView.ground = { view: 0, off }; OzonePlanetView.finish(); }, off); await page.waitForTimeout(6000); await page.evaluate(() => OzonePlanetView.finish()); await page.waitForTimeout(6000);
    await page.screenshot({ path: `midground-globe-${name}.png`, timeout: 180000 }); shots[name] = (await page.screenshot({ clip, timeout: 180000 })).toString('base64'); lap('globe ' + name); }
  // How much the ground's colour varies from place to place over the lower part of the picture: the mean difference in
  // brightness between each 8-pixel block and the next, over the mean brightness (shadows count the same in both pictures).
  const vary = await page.evaluate(async (shots) => { const out = {}, px = {}; for (const k in shots) { const im = new Image(); im.src = 'data:image/png;base64,' + shots[k]; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; px[k] = d;
      let n = 0, s = 0, df = 0; for (let by = 0; by + 8 <= c.height; by += 8) { let prev = null; for (let bx = 0; bx + 8 <= c.width; bx += 8) { let l = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = ((by + j) * c.width + bx + i) * 4; l += 0.3 * d[p] + 0.59 * d[p + 1] + 0.11 * d[p + 2]; } l /= 64; s += l; if (prev != null) { df += Math.abs(l - prev); n++; } prev = l; } } out[k] = +(df / n / (s / (n + c.height / 8)) * 100).toFixed(2); }
    let df = 0; for (let i = 0; i < px.before.length; i += 4) df += Math.abs(px.before[i] - px.after[i]) + Math.abs(px.before[i + 1] - px.after[i + 1]) + Math.abs(px.before[i + 2] - px.after[i + 2]); out.changed = +(df / (px.before.length / 4) / 3).toFixed(2); return out; }, shots); // changed: the mean difference between the two pictures (0..255)
  lap('ground variation ' + JSON.stringify(vary));
  await page.evaluate(([lat, lon]) => { const V = OzonePlanetView; V.flyTo(lat, lon, 2500); V.finish(); V.mark(lat, lon); V.finish(); const s = document.getElementById('gvSize'); s.value = '1000'; s.dispatchEvent(new Event('change', { bubbles: true })); }, spot); await page.waitForTimeout(2500);
  await page.evaluate(() => document.getElementById('gvLand').click());
  await page.waitForFunction(() => !OzonePlanetView.active && PAINT.cells > 0 && LAYERS.land && LAYERS.land.painted, null, { timeout: 240000 }); lap('landed'); await page.waitForTimeout(4000);
  // The studio from 45 m up, looking north and down, as the globe's picture was taken.
  await page.evaluate(() => { setMode('fly'); S.camera.x = 0; S.camera.z = 150; S.camera.y = heightAt(0, 150) + 45; S.camera.yaw = 0; S.camera.pitch = -0.32; }); await page.waitForTimeout(8000);
  const studio = await page.evaluate(() => ({ chunk: typeof terrainF === 'string' && terrainF.includes(OzoneMidground.GLSL), program: typeof terrainProgram !== 'undefined' && !!terrainProgram, same: OzonePlanetView && true }));
  await page.screenshot({ path: 'midground-studio.png', timeout: 120000 }).catch((e) => console.log('studio picture not taken: ' + String(e).split('\n')[0]));
  // The studio's water reflects what stands over it (water.js, with midground.js's mgMirror, as the planet's lakes do): the
  // square flooded 4 m over its lowest ground and looked across from over the water, with the reflections off and on.
  const view = () => page.evaluate(() => { let b = [0, 0, 1e9]; for (let x = -400; x <= 400; x += 20) for (let z = -400; z <= 400; z += 20) { const h = heightAt(x, z); if (h < b[2]) b = [x, z, h]; }
    const level = b[2] + 4; let c = null; for (let a = 0; a < 16; a++) { const x = b[0] + 60 * Math.cos(a * Math.PI / 8), z = b[1] + 60 * Math.sin(a * Math.PI / 8), h = heightAt(x, z); if (!c || h < c[2]) c = [x, z, h]; }
    if (!WATER.flood.on) TerrainExplorer.water.flood(level); setMode('fly'); S.camera.x = c[0]; S.camera.z = c[1]; S.camera.y = Math.max(level, c[2]) + 5; S.camera.yaw = Math.atan2(b[0] - c[0], -(b[1] - c[1])); S.camera.pitch = -0.1; return WATER.stats.cells; });
  await view(); await page.waitForTimeout(9000); const wshots = {};
  for (const [k, on] of [['before', false], ['after', true]]) { await page.evaluate((on) => { WATER.mirror = on; }, on); studio.water = await view(); await page.waitForTimeout(8000);
    const buf = await page.screenshot({ path: `midground-studio-water-${k}.png`, timeout: 120000 }).catch((e) => (console.log('studio water picture not taken: ' + String(e).split('\n')[0]), null)); if (buf) wshots[k] = buf.toString('base64'); }
  studio.mirror = wshots.before && wshots.after ? await page.evaluate(async (shots) => { const px = {}; for (const k in shots) { const im = new Image(); im.src = 'data:image/png;base64,' + shots[k]; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const x = cv.getContext('2d'); x.drawImage(im, 0, 0); px[k] = x.getImageData(0, 0, cv.width, cv.height).data; }
    let df = 0; for (let i = 0; i < px.before.length; i += 4) df += Math.abs(px.before[i] - px.after[i]) + Math.abs(px.before[i + 1] - px.after[i + 1]) + Math.abs(px.before[i + 2] - px.after[i + 2]); return +(df / (px.before.length / 4) / 3).toFixed(2); }, wshots) : 0; // the mean change of a pixel, of 255
  lap('studio water ' + JSON.stringify(studio));
  const bad = errs.filter((e) => !/L is not defined|404/.test(e)); console.log(JSON.stringify({ vary, studio, errors: bad.slice(0, 8) }, null, 1));
  await browser.close(); process.exit(vary.changed >= 4 && vary.after >= vary.before && studio.chunk && studio.program && studio.water > 0 && studio.mirror >= 0.5 && !bad.length ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
