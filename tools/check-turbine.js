/* A headless check that a wind turbine (structures.js) is placed, drawn at its levels of detail and kept in step between
 * the globe and the studio.
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-turbine.js [planet biome to work on, default tundra]
 *
 * It opens planet seed 42, finds a square of open country, stands a turbine on the globe 150 m north of its middle and
 * looks at it from three distances (the level of detail drawn must be 0, 1 and 2); presses LAND HERE (1 km) and checks
 * that the turbine stands in the square at the same place, facing the same way, again at each level by distance; places
 * a second turbine in the square and checks the planet has it at that place; goes back to the globe and checks both stand
 * there; then takes the second away in the studio and checks it is gone from the planet. Exit 0 when every check holds.
 * Needs Playwright with Chromium; pictures go to the current directory. Off-site requests are answered empty and the
 * page is waited for by its own objects (see tools/check-land.js). Software WebGL is slow: allow about eight minutes. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); }); page.on('console', (m) => { if (m.type() === 'error' || /\[structures\]|\[planet\]/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`), checks = [], check = (name, ok, got) => { checks.push([name, !!ok]); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? ' · ' + JSON.stringify(got) : ''}`); };
  const shot = (path) => page.screenshot({ path, timeout: 120000 }).catch((e) => console.log(path + ' not taken: ' + String(e).split('\n')[0]));
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 }); lap('dom ready');
  await page.waitForFunction(() => window.OzonePlanetView && window.OzonePlanet && window.OzoneStructures && OzoneStructures.models.length && typeof PAINT !== 'undefined' && typeof LAYERS !== 'undefined', null, { timeout: 180000 }); lap('scripts ready');
  const want = process.argv[2] || 'tundra';
  const spot = await page.evaluate((want) => {
    const PL = OzonePlanet, w = PL.make({ seed: 42 }); let s = null;
    for (let i = 0; i < 6000 && !s; i++) { const y = 1 - 2 * (i + 0.5) / 6000, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = w.elev(x, y, z, 20);
      if (e > 20 && w.biome(x, y, z, e, 0) === want) { const ll = PL.latLon([x, y, z]), P = PL.patch(w, ll[0], ll[1], 1000); if ([[-300, -300], [300, -300], [-300, 300], [300, 300], [0, -150]].every(([a, b]) => { const d = P.dirAt(a, b); return w.biome(d[0], d[1], d[2], w.elev(d[0], d[1], d[2], 2), 0) === want; })) s = ll; } }
    return s; }, want);
  lap(`${want} at ${spot}`);

  /* ---------------------------------------------------------------- the globe: place one, look from three distances */
  const placed = await page.evaluate(([lat, lon]) => { localStorage.clear(); const V = OzonePlanetView, PL = OzonePlanet; V.open({ seed: 42 }); V.setTool('turbine');
    const P = PL.patch(PL.make({ seed: 42 }), lat, lon, 1000), ll = PL.latLon(P.dirAt(0, -150).slice()), ok = V.things.place(ll[0], ll[1]);
    return { ok, ll, list: V.things.list(), hint: document.getElementById('gvEdits').textContent, stored: localStorage.getItem('ozone.planetThings.' + PL.paramKey({ seed: 42 })) }; }, spot);
  lap('placed on the globe ' + JSON.stringify(placed));
  check('globe: a turbine is placed and kept with the planet', placed.ok && placed.list.length === 1 && /wind_turbine/.test(placed.stored || ''), placed.hint);
  // The eye over a point of the square (x east, z south, metres), `alt` above the ground, looking north and a little up or down.
  const look = async (x, z, alt, pitch, expect) => { await page.evaluate(([lat, lon, x, z, alt, pitch]) => { const V = OzonePlanetView, PL = OzonePlanet, P = PL.patch(PL.make({ seed: 42 }), lat, lon, 1000), d = P.dirAt(x, z).slice(), ll = PL.latLon(d);
      V.flyTo(ll[0], ll[1], alt, pitch, 'fly'); V.finish(); V.cam.h = PL.frame(d).n; V.finish(); }, [...spot, x, z, alt, pitch]); await page.waitForTimeout(6000); await page.waitForFunction((e) => OzonePlanetView.stats().thingLods.join() === e, expect, { timeout: 90000 }).catch(() => {}); /* the files are read the first time one is in view, the coarsest first, and it stands in until the level wanted has come */ return page.evaluate(() => { const s = OzonePlanetView.stats(); return { things: s.things, lods: s.thingLods }; }); };
  const gMid = await look(0, 350, 60, 0.12, '1'); lap('globe, 500 m off: ' + JSON.stringify(gMid)); await shot('turbine-globe-mid.png');
  check('globe: at 500 m the middle level is drawn', gMid.things === 1 && gMid.lods.join() === '1', gMid);
  const gNear = await look(0, 20, 30, 0.45, '0'); lap('globe, 170 m off: ' + JSON.stringify(gNear)); await shot('turbine-globe-near.png');
  const frameA = await page.screenshot({ timeout: 120000 }).catch(() => null); await page.waitForTimeout(1500); const frameB = await page.screenshot({ timeout: 120000 }).catch(() => null);
  check('globe: at 170 m the finest level is drawn', gNear.lods.join() === '0', gNear);
  check('globe: the picture changes from one moment to the next (the rotor turns)', frameA && frameB && !frameA.equals(frameB));
  const gFar = await look(0, 300, 2600, -1.2, '2'); lap('globe, 2.6 km off: ' + JSON.stringify(gFar)); await shot('turbine-globe-far.png');
  check('globe: at 2.6 km the coarsest level is drawn', gFar.lods.join() === '2', gFar);

  /* ---------------------------------------------------------------- land: the same turbine stands in the square */
  await page.evaluate(([lat, lon]) => { const V = OzonePlanetView; V.setTool('look'); V.flyTo(lat, lon, 2500); V.finish(); V.mark(lat, lon); V.finish(); }, spot); await page.waitForTimeout(2500);
  await page.evaluate(() => { const s = document.getElementById('gvSize'); s.value = '1000'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);
  await page.evaluate(() => document.getElementById('gvLand').click());
  await page.waitForFunction(() => !OzonePlanetView.active && PAINT.cells > 0 && LAYERS.land && LAYERS.land.painted, null, { timeout: 300000 }); lap('landed'); await page.waitForTimeout(3000);
  const inSq = await page.evaluate(() => S.placed.filter((it) => OzoneStructures.isStructure(it.item)).map((it) => ({ item: it.item, x: +it.x.toFixed(2), z: +it.z.toFixed(2), yaw: +it.yaw.toFixed(4), scale: it.scale, planet: !!it.planet, bearing: +(((Math.PI - it.yaw) * 180 / Math.PI % 360 + 360) % 360).toFixed(1) })));
  const face = await page.evaluate(() => OzoneStructures.modelOf('wind_turbine').face);
  check('studio: the globe\'s turbine stands in the landed square, 150 m north of the middle', inSq.length === 1 && Math.abs(inSq[0].x) < 0.5 && Math.abs(inSq[0].z + 150) < 0.5 && inSq[0].planet, inSq);
  check('studio: it faces the way it faces on the globe', inSq.length === 1 && Math.abs(inSq[0].bearing - face) < 6, { bearing: inSq[0] && inSq[0].bearing, face });
  // Orbit the turbine at a distance and read the level drawn.
  const orbit = async (dist, pitch) => { await page.evaluate(([dist, pitch]) => { const it = S.placed.find((q) => OzoneStructures.isStructure(q.item)); setMode('orbit'); S.orbit.x = it.x; S.orbit.z = it.z; S.orbit.y = heightAt(it.x, it.z) + 70; S.orbit.dist = dist; S.camera.yaw = 0.5; S.camera.pitch = pitch; }, [dist, pitch]);
    await page.waitForTimeout(5000); return page.evaluate(() => ({ ...OzoneStructures.stats(), cam: [S.camera.x, S.camera.y, S.camera.z].map(Math.round) })); };
  const sNear = await orbit(190, -0.1); lap('studio, 190 m: ' + JSON.stringify(sNear)); await shot('turbine-studio-near.png');
  check('studio: close to, the finest level is drawn', sNear.drawn === 1 && sNear.lods.join() === '0', sNear);
  const sMid = await orbit(600, -0.12); lap('studio, 600 m: ' + JSON.stringify(sMid)); await shot('turbine-studio-mid.png');
  check('studio: at 600 m the middle level is drawn', sMid.lods.join() === '1', sMid);
  const sFar = await orbit(1900, -0.5); lap('studio, 1.9 km: ' + JSON.stringify(sFar));
  check('studio: at 1.9 km the coarsest level is drawn', sFar.lods.join() === '2', sFar);
  const listed = await page.evaluate(() => { const o = [...document.querySelectorAll('#modelItem option')].find((q) => q.value === 'st:wind_turbine'); return { option: o ? o.textContent : null, group: o ? o.parentElement.label : null, thumb: (OzoneStructures.thumbnail('st:wind_turbine', 96) || '').length }; });
  check('studio: the turbine is in the model list, with a picture for the asset browser', listed.option && listed.group === 'Structures' && listed.thumb > 500, listed);

  /* ---------------------------------------------------------------- place a second in the square: the planet has it */
  const second = await page.evaluate(([lat, lon]) => { const PL = OzonePlanet, sel = document.getElementById('modelItem'); sel.value = 'st:wind_turbine'; sel.dispatchEvent(new Event('change', { bubbles: true })); TerrainExplorer.place(220, 180);
    const key = 'ozone.planetThings.' + PL.paramKey({ seed: 42 }), rows = JSON.parse(localStorage.getItem(key) || '[]'), P = PL.patch(PL.make({ seed: 42 }), lat, lon, 1000), d = P.dirAt(220, 180), last = rows[rows.length - 1] || [];
    return { rows: rows.length, off: last.length ? Math.hypot(last[1] - d[0], last[2] - d[1], last[3] - d[2]) * 10000 : null, placed: S.placed.filter((it) => OzoneStructures.isStructure(it.item)).length, stats: document.getElementById('modelStats').textContent }; }, spot);
  check('studio to globe: a turbine placed in the square is on the planet, at that place', second.rows === 2 && second.off != null && second.off < 0.05 && second.placed === 2, second);
  await page.waitForTimeout(1500); await orbit(420, -0.2); await shot('turbine-studio-two.png');
  await page.evaluate(() => document.getElementById('planetButton').click()); await page.waitForFunction(() => OzonePlanetView.active, null, { timeout: 120000 }); await page.waitForTimeout(2000);
  const both = await look(60, 520, 90, 0.08, '1,1'); const onGlobe = await page.evaluate(() => OzonePlanetView.things.list().length); lap('globe again: ' + JSON.stringify(both)); await shot('turbine-globe-two.png');
  check('globe: both turbines stand on the planet', onGlobe === 2 && both.things === 2 && both.lods.length === 2, { onGlobe, ...both });

  /* ---------------------------------------------------------------- take it away on the globe: it leaves the square */
  const undone = await page.evaluate(() => { OzonePlanetView.setTool('turbine'); OzonePlanetView.undo(); OzonePlanetView.setTool('look'); return { globe: OzonePlanetView.things.list().length, studio: S.placed.filter((it) => OzoneStructures.isStructure(it.item)).length }; });
  check('globe to studio: one taken away on the globe is gone from the open square', undone.globe === 1 && undone.studio === 1, undone);
  console.log('errors:', JSON.stringify(errs.filter((e) => !/L is not defined|ground_rock_h|^Failed to load resource/.test(e)) /* each failed request is listed with its address by the response listener */.slice(0, 8), null, 1));
  const failed = checks.filter((c) => !c[1]); console.log(`${checks.length - failed.length} of ${checks.length} checks hold`);
  await browser.close(); process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
