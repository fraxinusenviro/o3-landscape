/* A headless check of cross-sections that are as wide as the design at each station (see README, "Layout sheets"), and
 * the maker of the demonstration terrain's berm sheets.
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-berm.js             (the berm alone: all fill)
 *   node tools/check-berm.js balanced    (the same berm with its fill borrowed from the hillside beside it)
 *
 * On the terrain the app opens with, it designs a berm (an Earthworks berm, crest by elevation) across the valley in the
 * east of the square, from one valley side to the other, makes a Plan-and-profile sheet (its plan turned to the berm) and a Cross-sections sheet that
 * follow it, the sections every 5 m and as wide as the design, and reads the SVG each is drawn as. Exit 0 when the berm
 * fills the valley and cuts nothing; when the sections differ in width, the widest where the berm is tallest and at least
 * twice the narrowest; when every section holds the whole of the berm at its station with existing ground beyond each toe;
 * when the sheet says the widths follow the design; and when both plans label their stations.
 * `balanced` adds a borrow: a bench (an Earthworks platform) cut into the valley side at the berm's start, level with the
 * crest and 20 m wide with 1 H : 1 V cut slopes (the valley side stands near 2 : 1, so a flatter cut would not daylight), and runs the bench into the hillside until the cut of the whole design matches its fill. The berm's
 * line then starts behind the bench, so the profile and the sections draw the borrow as well as the berm. It also asks that
 * cut and fill balance within 3 % and that the crest is where it was.
 * Needs Playwright with Chromium; each sheet's SVG and a picture of it go to the current directory.
 * As tools/check-land.js: off-site requests are answered empty, and software WebGL is slow. */
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.route('**/*', (r) => (/^http:\/\/localhost:8000\//.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await page.goto('http://localhost:8000/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.LayoutStudio && window.Earthworks && window.HRDEMSculpt && window.Project && Project.current() && Earthworks.state.G && Earthworks.state.source && Earthworks.state.design, null, { timeout: 400000 }); lap('scripts and terrain ready');
  const balanced = process.argv[2] === 'balanced', stem = balanced ? 'berm-balanced' : 'berm';
  const made = await page.evaluate((balanced) => {
    // across the valley: a line from the north side to the south side; the crest stands 8.5 m over the lowest ground on it, and the
    // berm's line is that line between the two points where the valley sides reach the crest, and 3 m into each side
    const E = Earthworks.state, SC = HRDEMSculpt, A = [189, -104], B = [213, -28], len = Math.hypot(B[0] - A[0], B[1] - A[1]), at = (t) => [A[0] + (B[0] - A[0]) * t / len, A[1] + (B[1] - A[1]) * t / len], z = (t) => SC.sample(E.G, E.source, ...at(t));
    let tLow = 0; for (let t = 0; t <= len; t += 0.5) if (z(t) < z(tLow)) tLow = t; const floor = z(tLow), crest = Math.round((floor + 8.5) * 2) / 2;
    let t0 = tLow, t1 = tLow; while (t0 > 0 && z(t0) < crest) t0 -= 0.5; while (t1 < len && z(t1) < crest) t1 += 0.5; const u = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], berm = (line) => ({ type: 'berm', pts: line, params: { mode: 'elevation', crestElev: crest, height: 1, crestWidth: 3, leftHV: 2.5, rightHV: 2.5, ends: 'taper', taper: 2, name: 'Valley berm' } });
    let line = [at(Math.max(0, t0 - 3)), at(Math.min(len, t1 + 3))], bench = null;
    if (balanced) {
      // the borrow: a bench at the crest's elevation, 20 m wide, from where the valley side meets the crest back into the hillside by D metres;
      // D is found by halving until the cut of the whole design is its fill. The line may leave A backwards: at() runs on past it.
      const W = 10, design = (D) => { const p = at(t0), q = at(t0 - D), ring = [[p[0] - u[1] * W, p[1] + u[0] * W], [p[0] + u[1] * W, p[1] - u[0] * W], [q[0] + u[1] * W, q[1] - u[0] * W], [q[0] - u[1] * W, q[1] + u[0] * W]];
        return [berm([at(t0 - D - 6), at(Math.min(len, t1 + 3))]), { type: 'platform', pts: ring, params: { elevation: crest, crossfallPct: 0, bearing: 0, cutHV: 1, fillHV: 2.5, tieLimit: 80, name: 'Borrow bench' } }]; };
      const net = (D) => { Earthworks.setOps(design(D), true); return HRDEMSculpt.stats(E.G, E.source, E.design).netM3; };
      let lo = 1, hi = 45; if (net(hi) > 0) throw new Error('a 45 m bench does not yield the fill'); if (net(lo) < 0) throw new Error('a 1 m bench already yields more than the fill'); for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (net(m) > 0) lo = m; else hi = m; }
      bench = +((lo + hi) / 2).toFixed(2); const ops = design(bench); line = ops[0].pts; Earthworks.setOps(ops);
    } else Earthworks.setOps([berm(line)]);
    const rep = Earthworks.report(), o = rep.operations[0], T = rep.totals, SH = HRDEMSheet, p = Project.current();
    const a = SH.create('plan-profile', { design: 0, title: 'VALLEY BERM — PLAN AND PROFILE' }); a.name = 'Berm plan and profile'; a.number = '1'; a.of = '2'; a.subtitle = `Crest ${crest.toFixed(1)} m, 3 m wide, side slopes 2.5 H : 1 V` + (balanced ? `. Fill borrowed from a bench ${bench.toFixed(0)} m into the hillside at the crest's level, 20 m wide, cut slopes 1 H : 1 V` : '');
    // the plan is turned to run along the berm, as a strip set turns it, at a scale that holds the whole footprint, with the fill shaded
    Object.assign(a.frames.find((f) => f.type === 'plan'), { rot: Math.atan2(line[1][1] - line[0][1], line[1][0] - line[0][0]) * 180 / Math.PI, scale: 400, cutfill: true });
    const b = SH.create('sections', { design: 0, title: 'VALLEY BERM — CROSS-SECTIONS' }); b.name = 'Berm cross-sections'; b.number = '2'; b.of = '2'; b.subtitle = balanced ? 'Sections every 5 m through the borrow bench and the berm, each as wide as the work at its station' : 'Sections every 5 m, each as wide as the berm at its station'; if (balanced) { a.title = 'BALANCED BERM — PLAN AND PROFILE'; b.title = 'BALANCED BERM — CROSS-SECTIONS'; a.name += ' (balanced)'; b.name += ' (balanced)'; } Object.assign(b.frames.find((f) => f.type === 'sections'), { step: 5, span: 'design' }); p.sheets.unshift(a, b);
    return { square: [S.width, S.depth], line: line.map((q) => q.map((v) => +v.toFixed(1))), floor: +floor.toFixed(2), crest, lengthM: +Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]).toFixed(1), bench, totals: { cutM3: Math.round(T.cutM3), fillM3: Math.round(T.fillM3), netM3: Math.round(T.netM3) }, opErrors: rep.operations.map((q) => (q.errors || []).length), errors: o.errors, warnings: (o.warnings || []).map((w) => w.code || w), stats: o.stats && { cutM3: Math.round(o.stats.cutM3), fillM3: Math.round(o.stats.fillM3) }, meta: o.meta, ids: [a.id, b.id] };
  }, balanced); lap('designed ' + JSON.stringify(made));
  const read = (id) => page.evaluate(async (id) => {
    const s = Project.current().sheets.find((q) => q.id === id), c = await LayoutStudio.content(s, 110), svg = HRDEMSheet.buildSvg(s, c), plan = s.frames.find((f) => f.type === 'plan'), P = c.plans[plan.id];
    const labels = HRDEMSheet.stationLabels(P.stations || [], { w: plan.w, h: plan.h, measure: c.measure }), sec = Object.values(c.sections)[0], prof = Object.values(c.profiles)[0];
    const secs = sec && sec.sections ? sec.sections.map((q) => { const ch = q.pts.filter((p) => Math.abs(p.design - p.ground) > 0.02), cl = q.pts.reduce((m, p) => (Math.abs(p.o) < Math.abs(m.o) ? p : m), q.pts[0]);
      return { s: q.s, o0: q.pts[0].o, o1: q.pts[q.pts.length - 1].o, w: +(q.pts[q.pts.length - 1].o - q.pts[0].o).toFixed(1), h: +(cl.design - cl.ground).toFixed(2), toe0: ch.length ? ch[0].o : null, toe1: ch.length ? ch[ch.length - 1].o : null }; }) : [];
    return { scale: P.scale, stations: (P.stations || []).length, labelled: labels.map((q) => q.text), inSvg: labels.filter((q) => svg.includes('>' + q.text + '<')).length, secs, says: svg.includes('each section as wide as the design'), reach: (svg.match(/\d+ m L, \d+ m R/g) || []).length,
      profile: prof && prof.rows ? { n: prof.rows.length, top: +Math.max(...prof.rows.map((r) => r.design)).toFixed(2), tallest: +Math.max(...prof.rows.map((r) => r.design - r.ground)).toFixed(2) } : null };
  }, id);
  const A = await read(made.ids[0]); lap('plan and profile sheet ' + JSON.stringify(A)); const B = await read(made.ids[1]); lap('sections sheet ' + JSON.stringify(B));
  // the pictures: each sheet's own SVG as it is exported (written beside them), drawn by a plain browser with no page around it
  const fs = require('fs'), plain = await chromium.launch();
  for (const [id, name] of [[made.ids[0], stem + '-plan-profile'], [made.ids[1], stem + '-sections']]) { const svg = await page.evaluate((id) => LayoutStudio.svgOf(Project.current().sheets.find((q) => q.id === id), 200), id); fs.writeFileSync(name + '.svg', svg);
    const pic = await plain.newPage({ viewport: { width: 1632, height: 1056 }, deviceScaleFactor: 2 }); await pic.setContent(`<body style="margin:0;background:#fff">${svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="1632" height="1056"')}</body>`); await pic.screenshot({ path: name + '.png' }).catch((e) => console.log(name + ' not taken: ' + String(e).split('\n')[0])); await pic.close(); }
  await plain.close();
  console.log('errors:', JSON.stringify(errs.slice(0, 8), null, 1));
  const W = B.secs.map((q) => q.w), tall = B.secs.reduce((m, q) => (q.h > m.h ? q : m), B.secs[0] || { h: 0 }), held = B.secs.every((q) => q.toe0 == null || (q.toe0 > q.o0 + 1 && q.toe1 < q.o1 - 1));
  const bal = !balanced || (made.totals.cutM3 > 500 && Math.abs(made.totals.netM3) <= 0.03 * made.totals.fillM3 && made.opErrors.every((n) => !n) && B.secs.some((q) => q.h < -1) && made.crest === 136.5);
  const ok = bal && !(made.errors || []).length && made.stats && made.stats.fillM3 > 500 && (balanced || made.stats.cutM3 < 1) && A.profile && Math.abs(A.profile.tallest - made.meta.maxHeightM) < 0.5 && A.profile.tallest > 6 && A.scale === 400 && A.labelled.length >= 3 && A.inSvg === A.labelled.length
    && B.secs.length >= 6 && B.stations === B.secs.length && Math.max(...W) >= 2 * Math.min(...W) && tall.w === Math.max(...W) && held && B.says && B.reach === B.secs.length && B.labelled.length >= 3 && B.inSvg === B.labelled.length;
  console.log(ok ? 'OK' : 'NOT OK'); await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED', e); process.exit(2); });
