/* A headless check that a walking figure is the same character in the studio (the explorer) and on the globe.
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-figure.js [figure id in figure.js's FIGURES, default trooper]
 *
 * In the studio it walks the demonstration terrain with the figure chosen under Move > Figure; on the globe (planet seed 42)
 * it walks a piece of desert with the same figure chosen in the panel. In each it takes a picture standing and one walking
 * (figure-studio*.png, figure-globe*.png, in the current directory), and reports the figure each view says it draws, its
 * size, and how much of the picture changes when the figure is taken away. Exit 0 when both views have read the same
 * file to the same model, both pictures have the figure in them, and it steps when it walks.
 * Needs Playwright with Chromium. As tools/check-land.js: off-site requests are answered empty and the page is waited for
 * by its own objects. Software WebGL is slow: allow about five minutes. */
const { chromium } = require('playwright'), zlib = require('zlib');
// The pixels of a PNG screenshot that differ between two pictures (8-bit RGB or RGBA, not interlaced: what Chromium writes).
function pixels(png) {
  let o = 8, w = 0, h = 0, ch = 4; const idat = [];
  while (o < png.length) { const n = png.readUInt32BE(o), t = png.toString('ascii', o + 4, o + 8); if (t === 'IHDR') { w = png.readUInt32BE(o + 8); h = png.readUInt32BE(o + 12); ch = png[o + 17] === 6 ? 4 : 3; } if (t === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), st = w * ch, out = Buffer.alloc(h * st);
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], r = y * (st + 1) + 1, d = y * st;
    for (let x = 0; x < st; x++) { const a = x >= ch ? out[d + x - ch] : 0, b = y ? out[d - st + x] : 0, c = x >= ch && y ? out[d - st + x - ch] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[d + x] = (raw[r + x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255; } }
  return { w, h, ch, out };
}
// How many pixels differ in the middle of two pictures (the middle third across, the lower two thirds: where a figure stands).
function differ(a, b) { const A = pixels(a), B = pixels(b); let n = 0; for (let y = A.h / 3 | 0; y < A.h; y++) for (let x = A.w / 3 | 0; x < A.w * 2 / 3; x++) { const i = (y * A.w + x) * A.ch; if (Math.abs(A.out[i] - B.out[i]) + Math.abs(A.out[i + 1] - B.out[i + 1]) + Math.abs(A.out[i + 2] - B.out[i + 2]) > 60) n++; } return n; }
(async () => {
  const id = process.argv[2] || 'trooper';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); }); page.on('console', (m) => { if (m.type() === 'error' || /\[figure\]/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`), shot = (name) => page.screenshot({ path: name, timeout: 120000 });
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.OzonePlanetView && window.OzonePlanet && window.OzoneFigure && window.TerrainExplorer && TerrainExplorer.figure && typeof S !== 'undefined', null, { timeout: 180000 }); lap('scripts ready');
  const menu = await page.evaluate(() => ({ studio: [...document.querySelectorAll('#avatarFigure option')].map((o) => o.value), names: Object.fromEntries(Object.entries(OzoneFigure.FIGURES).map(([k, f]) => [k, f.name])) }));
  if (!menu.studio.includes(id)) throw new Error(`"${id}" is not on the studio's Figure menu: ${menu.studio}`);

  // ---- the studio: the demonstration terrain, walking, the figure chosen as the Move tab's Figure menu does
  await page.evaluate(() => { localStorage.clear(); const l = document.getElementById('launch'); if (l) l.hidden = true; document.getElementById('mpDemo').click(); });
  await page.waitForTimeout(8000); await page.evaluate(() => { setMode('walk'); const t = document.getElementById('avatarToggle'); if (t.checked) t.click(); });
  await page.waitForTimeout(3000); const sNone = await shot('figure-studio-none.png');
  await page.evaluate((id) => { const el = document.getElementById('avatarFigure'); el.value = id; el.dispatchEvent(new Event('change', { bubbles: true })); }, id);
  await page.waitForFunction((id) => TerrainExplorer.figure.state.id === id && S.avatar && S.mode === 'walk', id, { timeout: 120000 }); lap('studio: figure read');
  await page.waitForTimeout(3000); const sStand = await shot('figure-studio.png');
  const model = (M) => ({ vertices: M.nv, triangles: M.triangles, joints: M.boneNode.length, height: +(M.tall * M.scale).toFixed(3), shades: M.ranges.map((r) => r.material + ' ' + r.color.slice(0, 3).map((v) => v.toFixed(2)).join('/')) });
  const feet = `(M) => { const k = M.scale, at = (n) => M.world[M.names.indexOf(n) * 16 + 14] * k; return +(at('LeftFoot') - at('RightFoot')).toFixed(3); }`;
  const stride0 = await page.evaluate(() => S.stride); await page.keyboard.down('w'); const split = [];
  for (let q = 0; q < 6; q++) { await page.waitForTimeout(700); split.push(await page.evaluate(`(${feet})(TerrainExplorer.figure.state.models[${JSON.stringify(id)}])`)); if (q === 2) await shot('figure-studio-walk.png'); }
  await page.keyboard.up('w');
  const studio = await page.evaluate(`(() => { const F = TerrainExplorer.figure.state, M = F.models[${JSON.stringify(id)}]; return { figure: F.id, mode: S.mode, avatar: S.avatar, model: (${model})(M) }; })()`);
  studio.walked = +(await page.evaluate((s) => S.stride - s, stride0)).toFixed(2); studio.feetApart = split; studio.pixels = differ(sNone, sStand); lap('studio ' + JSON.stringify(studio));

  // ---- the globe: a piece of desert on planet 42, walking, the figure chosen as the panel's Figure menu does
  const spot = await page.evaluate(() => { const PL = OzonePlanet, w = PL.make({ seed: 42 });
    for (let i = 0; i < 6000; i++) { const y = 1 - 2 * (i + 0.5) / 6000, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = w.elev(x, y, z, 20); if (e > 20 && w.biome(x, y, z, e, 0) === 'desert') return PL.latLon([x, y, z]); } return null; });
  await page.evaluate(([lat, lon]) => { const V = OzonePlanetView; V.open({ seed: 42 }); V.figure = 'none'; V.sun = ((lon - 30) % 360 + 360) % 360; /* two in the afternoon there */ V.travel(lat, lon, 'walk'); V.finish(); }, spot);
  await page.waitForFunction(() => OzonePlanetView.active && OzonePlanetView.stats().mode === 'walk', null, { timeout: 120000 }); await page.waitForTimeout(6000); await page.evaluate(() => OzonePlanetView.finish()); await page.waitForTimeout(3000);
  const gMenu = await page.evaluate(() => [...document.querySelectorAll('#gvFigure option')].map((o) => o.value)); if (!gMenu.includes(id)) throw new Error(`"${id}" is not on the globe's Figure menu: ${gMenu}`);
  const gNone = await shot('figure-globe-none.png');
  await page.evaluate((id) => { const el = document.getElementById('gvFigure'); el.value = id; el.dispatchEvent(new Event('change', { bubbles: true })); }, id);
  await page.waitForFunction((id) => { const s = OzonePlanetView.stats(); return s.figure === id && s.figureReady; }, id, { timeout: 120000 }); lap('globe: figure read');
  await page.waitForTimeout(4000); const gStand = await shot('figure-globe.png');
  await page.keyboard.down('w'); await page.waitForTimeout(2500); await shot('figure-globe-walk.png'); await page.keyboard.up('w');
  const globe = await page.evaluate(`(async () => { const F = OzoneFigure, id = ${JSON.stringify(id)}, s = OzonePlanetView.stats(), M = await F.parse(F.FIGURES[id], await (await fetch(F.FIGURES[id].glb)).arrayBuffer()); return { figure: s.figure, ready: s.figureReady, mode: s.mode, model: (${model})(M) }; })()`);
  globe.pixels = differ(gNone, gStand); lap('globe ' + JSON.stringify(globe));
  console.log('menus: studio ' + menu.studio + ' · globe ' + gMenu); console.log('errors:', JSON.stringify(errs.slice(0, 8), null, 1));
  const same = JSON.stringify(studio.model) === JSON.stringify(globe.model), steps = Math.max(...split) > 0.25 && Math.min(...split) < -0.25;
  const ok = studio.figure === id && globe.figure === id && globe.ready && same && studio.pixels > 1500 && globe.pixels > 1500 && studio.walked > 1 && steps && JSON.stringify(menu.studio) === JSON.stringify(gMenu.filter((v) => v !== 'none'));
  console.log(ok ? 'OK: the same figure in both views, drawn and walking' : `FAILED: same model ${same}, steps ${steps}`);
  await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
