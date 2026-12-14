/* A headless check of the Geological Studio (geology.js, geology-studio.js, lithos.js, lithos-worker.js).
 *
 *   python3 -m http.server 8000 &        (in the repository's root)
 *   node tools/check-geology.js [port, default 8000] [folder for pictures, default .]
 *
 * On the synthetic terrain: draws a boulder (point), a cliff (line) and an outcrop (polygon) through the tools, waits for the
 * workers to make them, checks each stands on the ground, looks at them from near and far (the level of detail must change),
 * picks one with a click, moves and rotates it, undoes and redoes, switches a preset and a lithology from the studio, saves
 * and reloads (the same rock from the recipe), exports a .glb (a valid glTF with its geographic anchor). Exit 0 when every
 * check holds. Needs Playwright with Chromium. Off-site requests are answered empty. */
const { chromium } = require('playwright');
(async () => {
  const port = process.argv[2] || '8000', dir = (process.argv[3] || '.') + '/';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 400)); });
  await page.route('**/*', (r) => (new RegExp('^http://localhost:' + port + '/').test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/plain', body: '' })));
  const t0 = Date.now(), lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`), checks = [], check = (name, ok, got) => { checks.push([name, !!ok]); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? ' · ' + JSON.stringify(got).slice(0, 300) : ''}`); };
  const shot = (p) => page.screenshot({ path: dir + p, timeout: 120000 }).catch((e) => console.log(p + ' not taken: ' + String(e).split('\n')[0]));
  await page.goto(`http://localhost:${port}/index.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.Geology && window.GeologyStudio && window.OzoneStudio && typeof S !== 'undefined' && S.width > 0 && typeof heightAt === 'function', null, { timeout: 180000 }); lap('ready');
  await page.evaluate(() => { const c = document.getElementById('mpClose'); if (c && !document.getElementById('mapPicker').hidden) c.click(); }); await page.waitForTimeout(500);
  await page.evaluate(() => { localStorage.removeItem('ozone.geology.' + 'x'); for (const e of Geology.state.exposures.slice()) Geology.remove(e.id); });
  const ribbon = await page.evaluate(() => !![...document.querySelectorAll('.stu-group[data-tab=design] .stu-rb')].find((t) => /Geology/.test(t.textContent)) && !![...document.querySelectorAll('.stu-group[data-dm=geology]')].length);
  check('the ribbon has a Geology mode in its Design tab, with its own groups', ribbon);
  await page.evaluate(() => GeologyStudio.open()); await page.waitForTimeout(400);
  const pane = await page.evaluate(() => { const p = document.querySelector('.geo-panel'); return { shown: !!p && !p.hidden && p.offsetHeight > 100, presets: p.querySelectorAll('.geo-card').length, rocks: p.querySelectorAll('.geo-rock').length, sliders: p.querySelectorAll('input[type=range]').length, docked: p.classList.contains('geo-docked') }; });
  check('the studio pane opens docked, with 13 presets + 2 boulder recipes, 9 lithologies and the parameter sliders', pane.shown && pane.docked && pane.presets === 15 && pane.rocks === 9 && pane.sliders > 40, pane);
  await shot('geology-studio.png');

  /* draw through the tools, as a click on the canvas does */
  const made = await page.evaluate(() => {
    const G = Geology; G.setTool('point'); G.add('point', [-20, -40]); G.setTool('point');
    G.setTool('line'); G.state.draft.pts.push([10, -60], [60, -50], [95, -70]); G.finish();
    G.setTool('polygon'); G.state.draft.pts.push([-90, 10], [-40, 5], [-35, 50], [-70, 60], [-95, 40]); G.finish(); if (G.state.tool) G.setTool(G.state.tool);
    return G.state.exposures.map((e) => e.kind); });
  check('a point, a line and a polygon are drawn', made.join() === 'point,line,polygon', made);
  await page.waitForFunction(() => Geology.state.exposures.every((e) => { const s = Geology.stateOf(e.id); return s && (s.state === 'ready' || s.state === 'error'); }), null, { timeout: 240000 }); lap('made');
  const states = await page.evaluate(() => Geology.state.exposures.map((e) => ({ kind: e.kind, ...Geology.stateOf(e.id) })));
  check('every exposure is made by the workers without error', states.every((s) => s.state === 'ready' && s.triangles > 500), states);
  const ground = await page.evaluate(() => Geology.state.exposures.map((e) => { const g = e.kind === 'point' ? [e.geometry] : e.kind === 'line' ? [e.geometry[1]] : e.geometry[0]; const c = g.reduce((a, p) => [a[0] + p[0] / g.length, a[1] + p[1] / g.length], [0, 0]); let top = null; for (let r = 0; r <= 8 && top == null; r += 2) for (let a = 0; a < 8 && top == null; a++) top = Geology.rockTop(c[0] + r * Math.cos(a * .785), c[1] + r * Math.sin(a * .785)); return { kind: e.kind, top: top == null ? null : +(top - rawHeightAt(c[0], c[1])).toFixed(2) }; }));
  check('each stands on the ground: the rock top is above the terrain at its middle (within 8 m of a line\'s crest)', ground.every((g) => g.top != null && g.top > 0.2 && g.top < 40), ground);

  /* look: near and far (levels) */
  await page.evaluate(() => window.Display && Display.setTrees(false)); // the rock, not the forest in front of it
  const look = async (x, z, dist) => { await page.evaluate(([x, z, dist]) => { setMode('orbit'); S.orbit.x = x; S.orbit.z = z; S.orbit.y = heightAt(x, z) + 6; S.orbit.dist = dist; S.orbit.pitch = 0.35; }, [x, z, dist]); await page.waitForTimeout(3500); return page.evaluate(() => ({ ...Geology.state.stats, budget: Geology.tier.budget / 1048576 })); };
  const near = await look(50, -60, 45); await shot('geology-near.png');
  const far = await look(0, 0, 900); await shot('geology-far.png');
  check('nearer draws more triangles than far (distance levels switch)', near.tris > far.tris && near.drawn > 0, { near: near.tris, far: far.tris });
  check('GPU memory is within the budget', near.gpuMB > 0 && near.gpuMB < near.budget, near.gpuMB);

  /* pick, move, rotate, undo, redo */
  await look(-20, -40, 30);
  const picked = await page.evaluate(() => { const e = Geology.state.exposures[2], c = e.geometry[0].reduce((a, p, _, g) => [a[0] + p[0] / g.length, a[1] + p[1] / g.length], [0, 0]), h = Geology.pick([c[0], heightAt(c[0], c[1]) + 200, c[1]], [0, -1, 0]); return { want: e.id, got: h && h.id }; });
  check('a ray straight down onto the outcrop picks it', picked.got === picked.want, picked);
  const ed = await page.evaluate(() => { const G = Geology, id = G.state.exposures[1].id; G.select(id); const before = JSON.stringify(G.state.exposures[1].geometry); G.update(id, (e) => G.model.translate(e, 5, -3)); const moved = JSON.stringify(G.state.exposures[1].geometry);
    G.update(id, (e) => G.model.rotate(e, Math.PI / 6)); G.undo(); G.undo(); const undone = JSON.stringify(G.state.exposures[1].geometry); G.redo(); const redone = JSON.stringify(G.state.exposures[1].geometry); return { changed: before !== moved, undone: undone === before, redone: redone === moved }; });
  check('move, rotate, undo and redo', ed.changed && ed.undone && ed.redone, ed);

  /* the studio edits the selected exposure */
  const st = await page.evaluate(async () => { const G = Geology, id = G.state.exposures[2].id; G.select(id); await new Promise((r) => setTimeout(r, 200));
    const p = document.querySelector('.geo-panel'); p.querySelector('[data-preset="karst"]').click(); await new Promise((r) => setTimeout(r, 200)); p.querySelector('[data-rock="2"]').click(); await new Promise((r) => setTimeout(r, 200));
    const dip = p.querySelector('input[data-key="dip"]'); dip.value = '24'; dip.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 200));
    const e = G.state.exposures.find((x) => x.id === id); return { preset: e.preset, rock: e.settings.rock, dip: e.settings.dip, changedMark: !!p.querySelector('.geo-row.changed input[data-key="dip"]'), title: p.querySelector('#geoTarget').textContent }; });
  check('choosing a preset, a lithology and a dip in the studio changes the selected exposure', st.preset === 'karst' && st.rock === 2 && st.dip === 24 && st.changedMark, st);
  await page.waitForFunction(() => Geology.state.exposures.every((e) => Geology.stateOf(e.id).state === 'ready'), null, { timeout: 240000 });
  await look(-60, 30, 90); await shot('geology-karst.png');

  /* persistence: the recipe comes back and makes the same rock */
  const sig1 = await page.evaluate(() => Geology.state.exposures.map((e) => Geology.stateOf(e.id).triangles).join());
  await page.evaluate(() => Geology.load()); await page.waitForFunction(() => Geology.state.exposures.length === 3 && Geology.state.exposures.every((e) => { const s = Geology.stateOf(e.id); return s && s.state === 'ready'; }), null, { timeout: 240000 });
  const sig2 = await page.evaluate(() => Geology.state.exposures.map((e) => Geology.stateOf(e.id).triangles).join());
  check('saved and loaded again, the same rock is made from the recipe', sig1 === sig2, { sig1, sig2 });

  /* export a .glb through the worker */
  const glb = await page.evaluate(async () => { let got = null; const keep = OzUI.download; OzUI.download = (n, b) => { got = b; }; const buf = await Geology.exportGLB(); OzUI.download = keep;
    const dv = new DataView(buf), jl = dv.getUint32(12, true), js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))); return { magic: dv.getUint32(0, true) === 0x46546c67, bytes: buf.byteLength, meshes: js.meshes.length, anchor: js.extras && js.extras.geographicAnchor, blob: !!got }; });
  check('a .glb is exported with its geographic anchor', glb.magic && glb.meshes >= 3 && glb.anchor && glb.blob, { ...glb, anchor: !!glb.anchor });

  // The launch map picker reads Leaflet from a CDN, which this check answers empty: its error is not ours.
  const ours = errs.filter((e) => !/maploader\.js/.test(e)); check('no page errors', ours.length === 0, ours.slice(0, 6));
  await browser.close();
  const bad = checks.filter((c) => !c[1]); console.log(bad.length ? `${bad.length} of ${checks.length} checks failed` : `all ${checks.length} checks hold`); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
