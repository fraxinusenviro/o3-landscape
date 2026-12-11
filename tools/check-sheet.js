/* A headless check that a cross-section sheet labels its stations on the key plan and carries its key (see README,
 * "Layout sheets").
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-sheet.js
 *
 * On the terrain the app opens with, it designs a pond (an Earthworks waterbody) and a berm line beside it, makes a
 * Cross-sections sheet that follows the pond and a Plan-and-profile sheet that follows the line, and reads the SVG each is
 * drawn as. Exit 0 when the pond's plan carries station labels that do not touch, at one interval, with the first station
 * among them; when its sections carry the key (existing ground, design surface, cut, fill, water level) and a water line;
 * and when the line's plan is labelled too. Needs Playwright with Chromium; each sheet's SVG and a picture of it go to the current directory.
 * As tools/check-land.js: off-site requests are answered empty, and software WebGL is slow. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.LayoutStudio && window.Earthworks && window.HRDEMWaterbody && window.Project && Project.current() && Earthworks.state.G && Earthworks.state.source && Earthworks.state.design, null, { timeout: 300000 }); lap('scripts and terrain ready');
  const made = await page.evaluate(() => {
    const r = Math.min(S.width, S.depth) * 0.16, ring = []; for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * Math.PI; ring.push([Math.cos(a) * r * (1 + 0.18 * Math.sin(3 * a)), Math.sin(a) * r * (1 + 0.18 * Math.cos(2 * a))]); }
    const x = r * 1.9, line = [[x, -r * 1.5], [x + r * 0.2, 0], [x, r * 1.5]];
    Earthworks.setOps([{ type: 'waterbody', pts: ring, params: { ...HRDEMWaterbody.DEFAULTS, name: 'Pond' } }, { type: 'berm', pts: line, params: {} }]);
    const E = Earthworks.state, wb = HRDEMWaterbody.result(E.ops[0]), SH = HRDEMSheet, p = Project.current();
    const a = SH.create('sections', { design: 0 }); a.name = 'Check sections'; a.frames.find((f) => f.type === 'sections').step = 10; const b = SH.create('plan-profile', { design: 1 }); b.name = 'Check profile'; p.sheets.unshift(a, b);
    return { square: [S.width, S.depth], ops: E.ops.map((o) => o.type), level: wb && wb.level, wetCells: wb && wb.cells.length, ids: [a.id, b.id] };
  }); lap('designed ' + JSON.stringify(made));
  const read = (id) => page.evaluate(async (id) => {
    const s = Project.current().sheets.find((q) => q.id === id), c = await LayoutStudio.content(s, 110), svg = HRDEMSheet.buildSvg(s, c), plan = s.frames.find((f) => f.type === 'plan'), P = c.plans[plan.id];
    const labels = HRDEMSheet.stationLabels(P.stations || [], { w: plan.w, h: plan.h, measure: c.measure }), touch = labels.some((a, i) => labels.some((b, j) => j > i && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2));
    const sec = Object.values(c.sections)[0], wet = sec && sec.sections ? sec.sections.filter((q) => q.pts.some((p) => Number.isFinite(p.water))).length : 0;
    return { stations: (P.stations || []).length, labelled: labels.map((q) => q.text), touch, inSvg: labels.filter((q) => svg.includes('>' + q.text + '<')).length, sections: sec && sec.sections ? sec.sections.length : 0, wetSections: wet,
      key: ['Existing ground', 'Design surface', 'Cut', 'Fill', 'Water level'].filter((t) => svg.includes('>' + t + '<')), waterLine: svg.includes(HRDEMSheet.KEY.water.color), legend: c.legend.map((q) => q.label) };
  }, id);
  const A = await read(made.ids[0]); lap('sections sheet ' + JSON.stringify(A)); const B = await read(made.ids[1]); lap('profile sheet ' + JSON.stringify(B));
  // the pictures: each sheet's own SVG as it is exported (written beside them), drawn by a plain browser with no page around it
  const fs = require('fs'), plain = await chromium.launch();
  for (const [id, name] of [[made.ids[0], 'sheet-sections'], [made.ids[1], 'sheet-profile']]) { const svg = await page.evaluate((id) => LayoutStudio.svgOf(Project.current().sheets.find((q) => q.id === id), 150), id); fs.writeFileSync(name + '.svg', svg);
    const pic = await plain.newPage({ viewport: { width: 1632, height: 1056 }, deviceScaleFactor: 2 }); await pic.setContent(`<body style="margin:0;background:#fff">${svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="1632" height="1056"')}</body>`); await pic.screenshot({ path: name + '.png' }).catch((e) => console.log(name + ' not taken: ' + String(e).split('\n')[0])); await pic.close(); }
  await plain.close();
  console.log('errors:', JSON.stringify(errs.slice(0, 8), null, 1));
  const gaps = (L) => new Set(L.slice(1).map((t, i) => +t.replace('+', '') - +L[i].replace('+', ''))).size;
  const ok = A.stations === A.sections && A.labelled.length >= 3 && A.labelled[0] === '0+000' && !A.touch && gaps(A.labelled) === 1 && A.inSvg === A.labelled.length && A.key.length === 5 && A.waterLine && A.wetSections > 0 && B.labelled.length >= 2 && !B.touch && B.inSvg === B.labelled.length && B.legend.includes('Existing ground');
  console.log(ok ? 'OK' : 'NOT OK'); await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
