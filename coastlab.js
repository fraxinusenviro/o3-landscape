/* OZONE Coastal Lab (coastlab.js): a coast grown from its history, with the sea on it, on Home's shelf.
 *
 * A full-window workbench over the app, as the Terrain Lab is: the settings of coast.js, a 3D view of its own (coastview.js) with the
 * tide running and the waves bending in, a layer for everything the coast was worked out with (coastread.js), a section
 * across the shore wherever the ground is clicked, storms put through it one by one, and its history played from the day the sea arrived. A
 * change makes the coast again in a worker (coastworker.js); one still running is stopped.
 *
 * WHERE A COAST GOES. Explore opens the same ground in the Island renderer, the sea at the height it stands at in the lab, with its
 * driftwood and boulders, to walk, drive or fly. Open in Studio hands over a square of it through procworld.js's build(), with its
 * id (`proc:coast:…`), so the project opens again by making the same coast again, storms and all. */
(function () {
  'use strict';
  const C = window.OzoneCoast, Q = window.OzoneCoastRead, T_ = window.OzoneCoastTide, K = window.OzoneCoastKit, VW = window.OzoneCoastView, ST = window.OzoneCoastStorm, SH = window.OzoneShell, STORE = 'ozone.coastLab';
  if (!C || !Q || !VW) return;
  const $ = (id) => document.getElementById(id), TE = () => window.TerrainExplorer, { clamp, lerp, sm } = K;
  const toast = (m) => (TE() && TE().showToast ? TE().showToast(m) : console.log(m));
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m'), big = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + ' million' : Math.round(v / 1000).toLocaleString('en-CA') + ' thousand');
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  let S = (() => { try { return C.decode(lsGet(STORE)) || C.settings({}); } catch (e) { return C.settings({}); } })();
  let box = null, R = null, V = null, job = null, timer = 0, back = 'home', layer = 'natural', frame = 0, spot = null, ages = null, want = 0, worker = null, serial = 0;
  /* What the sea is doing now, apart from the coast's own settings: hours into the fortnight, the waves, and the storm if it is being shown. */
  const sea = { ex: null, hours: 3, play: true, rate: .2, hs: null, peak: false, sun: 15, last: 0, clock: 0, wetAt: -99, draw: true };

  const GROUPS = [
    ['Time and sand', true, [['years', 'Years since the sea arrived'], ['attack', 'How fast the land gives way (×)'], ['sand', 'Sand and stone supply (×)'], ['shelfSand', 'Sand swept in off the shelf (m³ a metre)'], ['coarse', 'Cobble in the beaches'], ['mud', 'Mud'], ['sweep', 'Sweep of the bays (m)'], ['bars', 'Offshore bars'], ['marsh', 'Salt marsh'], ['creeks', 'Tidal creeks']],
      'The sea cuts the headlands for these years; what it takes, with the shelf’s, is all there is to build with.'],
    ['Sea and tide', true, [['tide', 'Spring tide range (m)'], ['regime', 'Kind of tide'], ['from', 'Waves come from (°)'], ['hs', 'Usual wave height (m)'], ['period', 'Wave period (s)'], ['spread', 'Spread of directions (°)'], ['wind', 'Onshore wind (dunes)']]],
    ['The ground before it', false, [['relief', 'Relief (m)'], ['rugged', 'Ruggedness'], ['strike', 'Strike of the rock (°)'], ['till', 'Glacial till'], ['drumlins', 'Drumlins'], ['ice', 'Ice moved toward (°)'], ['wear', 'Worn by rivers'], ['drown', 'Drowned deeper (m)'], ['shelf', 'Slope of the sea bed (m a km)']]],
    ['The map', false, [['grid', 'Grid (nodes a side)'], ['size', 'Width (m)']]],
  ];
  const STORM = [['hs', 'Waves (m)'], ['period', 'Period (s)'], ['from', 'From (°)'], ['surge', 'Surge (m)'], ['hours', 'Hours'], ['stage', 'Comes on']];

  /* ------------------------------------------------------------------------------------------------------ the page */
  function field(f, label, get, set) {
    const row = document.createElement('label'); row.className = 'cl-field'; let input; if (Array.isArray(f[2])) { input = document.createElement('select'); for (const v of f[2]) input.add(new Option(String(v), v)); row.append(label, input); }
    else { input = document.createElement('input'); input.type = 'range'; input.min = f[2]; input.max = f[3]; input.step = f[5]; const out = document.createElement('output'); row.append(label, out, input); input.addEventListener('input', () => { out.textContent = show(f[0], input.value); }); input.show = () => { out.textContent = show(f[0], input.value); }; }
    input.addEventListener('change', () => set(input.value)); input.pull = () => { input.value = get(); if (input.show) input.show(); }; input.dataset.key = f[0]; return row;
  }
  const show = (k, v) => (k === 'stage' ? ST.STAGE[+v] : k === 'years' ? (+v).toLocaleString('en-CA') : String(+(+v).toFixed(2)));
  let storm = ST.settings({});
  function build() {
    box = document.createElement('div'); box.id = 'coastLab'; box.className = 'cl'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Coastal Lab');
    box.innerHTML = `
      <aside class="cl-side">
        <header class="cl-head"><div><small class="eyebrow">COASTAL LAB</small><h2>A shore and its history</h2></div><button type="button" class="cl-x" id="clClose" title="Back (Esc)">✕</button></header>
        <div class="cl-row"><select id="clPreset" class="cl-wide" aria-label="Kind of coast"></select></div>
        <p class="cl-sub" id="clAbout"></p>
        <div class="cl-row"><label>Seed <input id="clSeed" type="number" min="1" max="999999"></label><button type="button" class="cl-btn" id="clDice">⚄ New seed</button><button type="button" class="cl-btn" id="clReset" title="Every setting back to this kind of coast's own">Reset</button></div>
        <div id="clGroups"></div>
        <div class="cl-row"><button type="button" class="cl-btn" id="clAges" title="The same coast at thirteen ages, from the sea's arrival to 6000 years">▶ Watch it form</button></div>
        <div class="cl-group"><h4>A storm</h4><div id="clStorm"></div>
          <div class="cl-row"><button type="button" class="cl-btn primary" id="clRun">Run the storm</button><button type="button" class="cl-btn" id="clPeak" disabled title="The sea as it stood at the storm's height">At its height</button><button type="button" class="cl-btn" id="clUndo" disabled>Take it back</button></div>
          <p class="cl-note" id="clStormSaid">A storm changes this coast and stays in its history: another works on what the last one left.</p></div>
        <div class="cl-group"><h4>Use this coast</h4>
          <div class="cl-row"><button type="button" class="cl-btn primary" id="clWalk">Walk it</button><button type="button" class="cl-btn" id="clFly">Fly</button><button type="button" class="cl-btn" id="clDrive">Drive</button></div>
          <p class="cl-note">In the Island renderer, with the sea where it stands now, from the last place you clicked.</p>
          <div class="cl-row"><label>Square <select id="clSquare"></select></label><button type="button" class="cl-btn" id="clStudio">Open in Studio →</button></div>
          <div class="cl-row"><button type="button" class="cl-btn" id="clIsland" title="Villages and roads set down on this coast">Settle it: Island Creator →</button><button type="button" class="cl-btn" id="clTown" title="A town built on this coast, above the highest tide">Build a town on it →</button></div>
          <p class="cl-note">Studio: a square about the last place you clicked becomes a project, and opens again from its settings.</p>
          <div class="cl-row"><button type="button" class="cl-btn" id="clR16" title="16-bit unsigned raw, row 0 north, 0 = lowest, 65535 = highest">Heightmap .r16</button><button type="button" class="cl-btn" id="clAsc" title="ESRI ASCII grid, metres from mean sea level">Grid .asc</button><button type="button" class="cl-btn" id="clPng" title="The layer on show, from above">Layer .png</button></div></div>
        <div class="cl-stats" id="clStats"></div>
      </aside>
      <main class="cl-main">
        <canvas id="clGl" tabindex="0" aria-label="The coast in 3D. Drag to turn, shift-drag or right-drag to move, scroll to zoom, arrow keys to move, click for a section across the shore."></canvas>
        <div class="cl-top"><div class="cl-layers" id="clLayers" role="group" aria-label="Layers"></div><div class="cl-key" id="clKey"></div></div>
        <div class="cl-foot">
          <div class="cl-profile" id="clProfile" hidden><header><span id="clProfileName">Across the shore</span><span><button type="button" id="clCsv" title="The section's numbers">CSV</button><button type="button" id="clProfileX" title="Put the section away">✕</button></span></header><svg id="clSvg" tabindex="0" role="img" aria-label="Section across the shore"></svg><div class="cl-tip" id="clTip" hidden></div></div>
          <div class="cl-status" id="clStatus" role="status">Ready.</div>
          <div class="cl-tide" id="clAgeBar" hidden><button type="button" class="cl-btn" id="clAgePlay">❚❚</button><label>Years since the sea arrived <input id="clAge" type="range" min="0" max="6000" step="20"></label><output id="clAgeOut"></output><button type="button" class="cl-btn" id="clAgeX">Back to the coast</button></div>
          <div class="cl-tide" id="clTideBar"><button type="button" class="cl-btn" id="clPlay" title="Run or hold the tide">❚❚</button>
            <label>Tide <input id="clHour" type="range" min="0" max="360" step="0.1"></label><output id="clLevel"></output><button type="button" class="cl-btn" id="clLow">Low</button><button type="button" class="cl-btn" id="clHigh">High</button>
            <label>Waves <input id="clHs" type="range" min="0.1" max="8" step="0.1"></label><output id="clHsOut"></output>
            <label>Sun <input id="clSun" type="range" min="6" max="20" step="0.25" aria-label="Time of day"></label><label title="Heights drawn this many times as high">Heights × <input id="clEx" type="range" min="1" max="6" step="0.5"><output id="clExOut"></output></label></div>
        </div>
      </main>`;
    document.body.append(box);
    for (const id of C.PRESET_IDS) $('clPreset').add(new Option(C.PRESETS[id].name, id));
    for (const [title, open, rows, note] of GROUPS) { const d = document.createElement('details'); d.open = open; d.innerHTML = `<summary>${title}</summary>`; for (const [k, label] of rows) d.append(field(C.FIELD[k], label, () => S[k], (v) => change({ [k]: v }))); if (note) { const p = document.createElement('p'); p.className = 'cl-note'; p.textContent = note; d.append(p); } $('clGroups').append(d); }
    for (const [k, label] of STORM) $('clStorm').append(field(ST.FIELDS.find((f) => f[0] === k), label, () => storm[k], (v) => { storm = ST.settings({ ...storm, [k]: v }); }));
    for (const L of Q.LAYERS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = L.name; b.title = L.about; b.dataset.layer = L.id; b.onclick = () => choose(L.id); $('clLayers').append(b); }
    const on = (id, f) => { $(id).onclick = f; };
    on('clClose', () => close()); on('clDice', () => change({ seed: 1 + Math.floor(Math.random() * 999998) })); on('clReset', () => change({ ...C.settings({ preset: S.preset, seed: S.seed }) })); $('clSeed').onchange = (e) => change({ seed: e.target.value }); $('clPreset').onchange = (e) => { spot = null; change(C.settings({ preset: e.target.value, seed: S.seed, grid: S.grid }), true); };
    on('clRun', () => { sea.peak = false; change({ storms: [...S.storms, storm] }, true); }); on('clUndo', () => { sea.peak = false; change({ storms: S.storms.slice(0, -1) }, true); }); on('clPeak', () => { sea.peak = !sea.peak; if (sea.peak && layer !== 'natural') choose('natural'); tideNow(); });
    on('clAges', grow); on('clAgeX', endAges); on('clAgePlay', () => { ages.play = !ages.play; if (ages.play && ages.at >= 6000) ages.at = 0; }); $('clAge').oninput = (e) => { ages.play = false; ages.at = +e.target.value; ageNow(); };
    on('clPlay', () => { sea.play = !sea.play; tideNow(); }); $('clHour').oninput = (e) => { sea.hours = +e.target.value; sea.peak = false; sea.wetAt = -99; tideNow(); }; $('clHs').oninput = (e) => { sea.hs = +e.target.value; sea.peak = false; tideNow(); }; $('clSun').value = sea.sun; $('clSun').oninput = (e) => { sea.sun = +e.target.value; sea.draw = true; }; $('clEx').oninput = (e) => { sea.ex = +e.target.value; tall(); };
    on('clLow', () => turnOfTide(-1)); on('clHigh', () => turnOfTide(1)); $('clLow').title = 'On to the next low water'; $('clHigh').title = 'On to the next high water';
    on('clWalk', () => explore('walk')); on('clFly', () => explore('fly')); on('clDrive', () => explore('drive')); on('clStudio', () => openInStudio(+$('clSquare').value)); on('clIsland', () => toCreator('island')); on('clTown', () => toCreator('city')); on('clR16', exportR16); on('clAsc', exportAsc); on('clPng', exportPng);
    on('clProfileX', () => { spot = null; section(); }); on('clCsv', exportSection);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }); hands(); plotHands(); sync();
  }
  function sync() {
    for (const el of box.querySelectorAll('[data-key]')) if (el.pull) el.pull(); $('clSeed').value = S.seed; $('clPreset').value = S.preset; $('clAbout').textContent = C.PRESETS[S.preset].about;
    const sq = $('clSquare'), was = +sq.value || want || 1000; sq.replaceChildren(); for (const s of [250, 500, 1000, 2000, 4000]) if (s <= S.size) sq.add(new Option(km(s), s)); sq.value = [...sq.options].some((o) => +o.value === was) ? was : 1000; $('clUndo').disabled = !S.storms.length; $('clPeak').disabled = !S.storms.length;
  }
  function change(patch, soon) { endAges(); S = C.settings({ ...S, ...patch }); lsSet(STORE, C.encode(S)); if (patch.hs != null || patch.preset) sea.hs = null; if (box) sync(); clearTimeout(timer); timer = setTimeout(generate, soon ? 0 : 250); }
  const status = (m) => { if (box) $('clStatus').textContent = m; };

  /* ------------------------------------------------------------------------------------------------------- making */
  /** Ask the worker for something: on(message) for each thing it sends, resolved by `done`. A newer ask stops one still running. */
  function ask(msg, done, on) {
    if (job) { job.cancel(); job = null; } const id = ++serial, entry = {};
    entry.promise = new Promise((resolve, reject) => {
      const fail = (e) => { if (worker) { worker.terminate(); worker = null; } reject(e); }; entry.cancel = () => fail(Object.assign(new Error('Settings changed'), { cancelled: true }));
      const here = () => { try { if (msg.ages) { for (const years of msg.ages) { const r = C.generate({ ...msg.settings, years, storms: [] }, { bare: true }); on({ type: 'age', years, n: r.n, H: r.H }); } resolve(null); } else resolve(C.light(C.generate(msg.settings, {}))); } catch (e) { reject(e); } }; // no worker to be had: on the page, slowly
      try { if (!worker) worker = new Worker('coastworker.js'); worker.onmessage = ({ data: m }) => { if (m.id !== id) return; if (m.type === 'error') reject(new Error(m.msg)); else if (m.type === done) resolve(m.R || null); else on(m); }; worker.onerror = (e) => { e.preventDefault(); worker = null; here(); }; worker.postMessage({ ...msg, id }); } catch (e) { here(); } });
    job = entry; const over = () => { if (job === entry) job = null; }; entry.promise.then(over, over); return entry.promise;
  }
  const make = (s, say) => ask({ settings: s }, 'done', (m) => { if (m.type === 'progress') say(m.msg); });
  async function generate() {
    if (!box || box.hidden) return; const s = S, more = R && s.storms.length > R.s.storms.length; status('Starting…'); box.classList.add('busy');
    try { const r = await make(s, status); if (s !== S) return; take(r); const x = r.storms[r.storms.length - 1]; if (more && x) { said(x); choose('storm'); } else if (!r.storms.length) { said(null); if (layer === 'storm') choose('natural'); } else said(x);
      status(`Made in ${(r.ms.total / 1000).toFixed(1)} s. Drag to turn, shift-drag to move, scroll to zoom; click the shore for a section across it.`); }
    catch (e) { if (!e.cancelled) { console.error(e); status('It could not be made: ' + (e.message || e)); } } finally { if (!job) box.classList.remove('busy'); }
  }
  function take(r) {
    R = C.ready(r); R.fetch = null; if (!start()) { stats(); return; } V.set(R); const l = Q.litter(R, 1400), wood = (e) => [.46 + .12 * Math.sin(e.x * 7), .42 + .11 * Math.sin(e.x * 7), .37 + .09 * Math.sin(e.x * 7)], root = l.logs.filter((e) => e.root), log = l.logs.filter((e) => !e.root), put = (e) => ({ x: e.x, y: e.y, z: e.z, sx: e.r, sy: e.r, sz: e.len, yaw: e.yaw, col: wood(e) });
    V.place([{ kind: 'log', list: log.map(put) }, { kind: 'root', list: root.map(put) }, { kind: 'rock', list: l.rocks.map((e) => ({ x: e.x, y: e.y, z: e.z, sx: e.r, sy: e.r * .8, sz: e.r, yaw: e.yaw, col: [.47, .46, .44] })) }, { kind: 'tree', list: Q.trees(R, 15000).map((e) => ({ x: e.x, y: e.y - .3, z: e.z, sx: e.h * .95, sy: e.h, sz: e.h * .95, col: [.13 + .07 * e.leaf, .24 + .09 * e.leaf, .15 + .03 * e.leaf] })) }, ...C.rocks(R).map((e) => ({ solid: OzoneCoastRock.mesh(e).v, list: [{ x: e.x, y: 0, z: e.z, sx: 1, sy: 1, sz: 1, yaw: 0, col: [1, 1, 1] }] }))]);
    const T = R.T; V.look({ wrack: [T.mhw + .42, T.hat + .32, R.reach ? Math.min(R.reach, T.hat + 2.4) : -99], mud: clamp(R.s.mud * .9, 0, .8), wind: .5 + .5 * R.s.wind }); sea.wetAt = -99; paint(); arrows(); section(); stats(); tideNow();
  }
  function said(x) {
    $('clStormSaid').textContent = x ? `${x.hs} m waves from ${x.from}° on ${ST.STAGE[x.stage].toLowerCase()} with ${x.surge} m of surge: the sea stood at ${x.level.toFixed(1)} m and ran up to ${x.reach.toFixed(1)} m. It moved ${big(x.taken)} m³ of sand, ${big(x.fans)} of it over the beach, washed over ${km(x.overtopped)} of shore${x.breaches.length ? `, and cut ${x.breaches.length === 1 ? 'a new inlet' : x.breaches.length + ' new inlets'} ${x.breaches.map((b) => Math.round(b.w) + ' m').join(' and ')} wide` : ''}.` : 'A storm changes this coast and stays in its history: another works on what the last one left.';
  }
  function stats() {
    const s = C.summary(R), ha = (a) => (a >= 1e6 ? (a / 1e6).toFixed(1) + ' km²' : Math.round(a / 1e4) + ' ha'), word = { barrier: 'barrier beach', spit: 'spit', pocket: 'pocket beach', beach: 'beach' }, list = s.spans.filter((q) => q.len > 250), e = $('clStats'), line = (...t) => { const d = document.createElement('div'); t.forEach((v, i) => { if (i % 2) { const b = document.createElement('b'); b.textContent = v; d.append(b); } else d.append(v); }); e.append(d); };
    e.replaceChildren(); line('Shore at mean sea level ', km(s.shore), ' · between the tides ', ha(s.intertidal)); line('Lagoon and marsh ', ha(s.lagoon), ' · marsh ', ha(s.marsh), ' · dunes ', ha(s.dune)); line('The sea cut ', big(s.budget.cut) + ' m³', ' from the land; ', big(s.budget.freed + s.budget.stones) + ' m³', ' of it sand and stone'); line('Drift runs ', s.drift);
    for (const q of list) line(`${word[q.kind][0].toUpperCase() + word[q.kind].slice(1)}, ${km(q.len)}: `, Math.round(Math.min(1.5, q.share) * 100) + ' %', ' of the sand it takes to close' + (q.inlet ? `, inlet ${Math.round(q.inlet.w)} m wide` : '')); for (const t of s.ties) line('Island ', km(t.gap), t.tied ? ' off, joined by a bar at low water' : ' off, not joined');
  }

  /* ------------------------------------------------------------------------------------------- colours and the key */
  /* One hue from the panel's dark to light for how much; red, grey, blue for lost and gained. */
  const SEQ = [[30, 36, 42], [14, 61, 126], [27, 100, 190], [51, 140, 237], [132, 185, 243], [204, 227, 253]], LOST = [[236, 70, 71], [176, 98, 98], [122, 124, 126]], GAIN = [[122, 124, 126], [88, 134, 180], [51, 140, 237]], GREY = [[92, 97, 101], [150, 154, 157], [206, 208, 209]], DEEP = [[204, 227, 253], [106, 171, 241], [37, 125, 224], [23, 87, 172], [14, 50, 104]];
  const GROUND = [[86, 112, 62], [122, 118, 112], [104, 103, 102], [150, 143, 134], [222, 205, 160], [124, 108, 90], [128, 148, 74], [168, 166, 98], [196, 190, 132], [164, 128, 92], [104, 140, 108]], HABITAT = [[84, 89, 93], [231, 102, 36], [0, 168, 136], [10, 172, 35], [130, 206, 142], [210, 142, 5], [152, 135, 239]];
  const ramp = (P, t) => { const u = clamp(t, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, u | 0), f = u - i; return [0, 1, 2].map((q) => P[i][q] + (P[i + 1][q] - P[i][q]) * f); }, css = (c) => `rgb(${c.map(Math.round).join()})`, LA = () => Q.LAYERS.find((l) => l.id === layer), topOf = (L) => (typeof L.top === 'function' ? L.top(R) : L.top);
  const heightCol = (h) => (h < 0 ? ramp(DEEP, Math.sqrt(-h / 32)) : ramp(GREY, Math.sqrt(h / 60)));
  const colourOf = (L, v) => (L.kind === 'seq' ? ramp(SEQ, v / topOf(L)) : L.kind === 'div' ? (v < 0 ? ramp(LOST, 1 + v / topOf(L)) : ramp(GAIN, v / topOf(L))) : L.kind === 'depth' ? heightCol(v) : L.id === 'ground' ? GROUND[v] : HABITAT[v]);
  /** The layer's colour at every node, RGBA. */
  function pixels(L) {
    const n = R.n, D = new Uint8ClampedArray(n * n * 4), put = (k, c, a) => { D[k * 4] = c[0]; D[k * 4 + 1] = c[1]; D[k * 4 + 2] = c[2]; D[k * 4 + 3] = a == null ? 255 : a; };
    if (L.value) { for (let k = 0; k < n * n; k++) put(k, colourOf(L, L.value(R, k))); return D; }
    if (L.id === 'bare') { for (let k = 0; k < n * n; k++) put(k, [196, 190, 180]); return D; }
    const B = window.OzoneProcWorld ? OzoneProcWorld.BIOMES : {}, g_ = C.g_, nz = K.noise2(R.s.seed + 33), red = R.s.preset === 'redshore' || R.s.preset === 'macrotidal' ? 1 : 0, gr = R.gran;
    for (let k = 0; k < n * n; k++) { const x = (k % n) * R.cell, z = ((k / n) | 0) * R.cell, h = R.H[k], m = R.ground[k], v = nz(x / 60, z / 60) * .6 + nz(x / 17, z / 17) * .4; let c = GROUND[m], a = 0;
      if (m === g_.SOIL) { const b = B[C.biomeAt(R, k)]; if (b) { const q = b[0], y = (q[0] + q[1] + q[2]) / 3; c = q.map((e) => (e * .68 + y * .26) * .92); } } else if (m === g_.FRESH) c = lerp3([92, 108, 62], [126, 122, 76], .5 + .5 * v); else if (m === g_.TILL) c = lerp3([142, 118, 96], [120, 104, 88], .5 + .6 * v); else if (m === g_.SAND) { c = lerp3([206, 194, 164], [166, 159, 149], clamp(R.B.coarse[k] * 1.6, 0, 1)); a = 230; } else if (m === g_.COBBLE) a = 190; else if (m === g_.MUD) a = 100; else if (m === g_.DUNE) { c = lerp3([206, 194, 162], [132, 142, 92], clamp(.35 + .7 * v + .7 * R.B.dune[k], 0, 1)); a = 90; } else if (m === g_.ROCK) c = lerp3([112, 110, 106], [164, 154, 146], clamp(gr[k] * .8 + .3 * v, 0, 1)); else if (m === g_.LOW) c = lerp3([112, 130, 70], [138, 148, 84], .5 + .5 * v); else if (m === g_.HIGH) c = lerp3([160, 150, 104], [132, 140, 90], .5 + .8 * v);
      if (red && (m === g_.ROCK || m === g_.TILL || m === g_.SAND || m === g_.MUD || m === g_.COBBLE)) c = lerp3(c, [178, 98, 70], m === g_.ROCK || m === g_.TILL ? .7 : .42); if (m === g_.ROCK && h > R.T.mlw - .5 && h < R.T.mhw + .4) c = lerp3(c, [70, 66, 44], .55 * sm(R.T.mhw + .4, R.T.mlw, h)); // rockweed
      if (R.kelp[k]) c = lerp3(c, [58, 46, 20], R.kelp[k] / 300); if (R.eel[k]) c = lerp3(c, [46, 78, 40], R.eel[k] / 320); put(k, c.map((e) => e * (1 + .10 * v)), a); }
    return D;
  }
  const lerp3 = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
  function paint() {
    if (!R || !V) return; const L = LA(); if (L.id === 'fetch' && !R.fetch) R.fetch = Q.exposed(R); if (!ages) V.heights(R.H); V.colours(pixels(L), R.n, L.kind === 'cat'); V.look({ mode: L.id === 'bare' ? 2 : L.value ? 1 : 0, water: !!L.water, lines: !!L.contours, plain: L.id === 'drift' }); tall(); arrows(); key(); sea.draw = true;
  }
  /** How many times as high the heights are drawn: true in the natural view, three times in the others, or as asked. */
  function tall() { const x = sea.ex || (LA().id === 'natural' || LA().arrows ? 1 : 3); $('clEx').value = x; $('clExOut').textContent = x; if (V) V.look({ ex: x }); sea.draw = true; }
  function choose(id) { endAges(); layer = id; sea.ex = null; for (const b of $('clLayers').children) { const on = b.dataset.layer === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } if (R) paint(); }
  function key() {
    const L = LA(), e = $('clKey'), d = (t, c) => { const q = document.createElement(t); if (c) q.className = c; return q; }; e.replaceChildren(L.about);
    if (L.kind === 'cat') { const u = d('ul'); (L.id === 'ground' ? C.GROUND : Q.HABITAT).forEach((n, i) => { const li = d('li'), s = d('i'); s.style.background = css(colourOf(L, i)); li.append(s, n); u.append(li); }); e.append(u); return; } if (!L.value) return;
    const t = L.kind === 'seq' ? topOf(L) : 0, a = L.kind === 'seq' ? 0 : L.kind === 'div' ? -topOf(L) : -32, b = L.kind === 'seq' ? t : L.kind === 'div' ? topOf(L) : 60, bar = d('div', 'bar'), ends = d('div', 'ends'), f = (v) => (L.kind === 'seq' || v <= 0 ? '' : '+') + +v.toFixed(1); bar.style.background = `linear-gradient(90deg,${Array.from({ length: 21 }, (_, i) => css(colourOf(L, a + (b - a) * i / 20 + 1e-6))).join()})`; for (const v of [`${f(a)} ${L.unit}`, L.kind === 'seq' ? '' : '0', `${f(b)} ${L.unit}${L.kind === 'depth' ? '' : ' or more'}`]) { const s = d('span'); s.textContent = v; ends.append(s); } e.append(bar, ends);
  }
  /** Arrows along the shore, as long as the drift is hard, 130 m off it. */
  function arrows() {
    if (!V || !R) return; const out = [], tri = (c, ...p) => { for (const q of p) out.push(q[0], Math.max(V.ground(q[0], q[1]), 0) + 2, q[1], ...c); };
    if (LA().arrows && !ages) { const P = R.B.line, top = [...P].map((p) => Math.abs(p.drift)).sort((a, b) => a - b)[Math.floor(P.length * .9)] || 1, step = Math.max(4, Math.round(170 / R.cell)), c = [.906, .4, .141, 1]; for (let i = step; i < P.length - step; i += step) { const p = P[i], m = Math.min(1.3, Math.abs(p.drift) / top); if (m < .04) continue; const s = Math.sign(p.drift), a = P[i - 2], b = P[i + 2], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l * s, tz = (b.z - a.z) / l * s, len = 40 + 110 * m, w = 5 + 7 * m, x = p.x + p.nx * 130 - tx * len / 2, z = p.z + p.nz * 130 - tz * len / 2, at = (u, v) => [x + tx * u + p.nx * v, z + tz * u + p.nz * v], h = len - 3.2 * w; tri(c, at(0, -w), at(h, -w), at(h, w)); tri(c, at(0, -w), at(h, w), at(0, w)); tri(c, at(h, -2.6 * w), at(len, 0), at(h, 2.6 * w)); } }
    if (spot && !ages) { const p = spot.p, c = [1, 1, 1, .9], w = 2.2 * V.cam.dist / 2600; for (let d = -spot.inland; d < spot.out; d += 12) { const q = (u, v) => [p.x + p.nx * u - p.nz * v, p.z + p.nz * u + p.nx * v]; tri(c, q(d, -w), q(d + 12, -w), q(d + 12, w)); tri(c, q(d, -w), q(d + 12, w), q(d, w)); } }
    V.marked(out);
  }

  /* -------------------------------------------------------------------------------------------------- the sea now */
  const stormNow = () => (sea.peak && R && R.storms.length ? R.storms[R.storms.length - 1] : null), levelNow = () => { const x = stormNow(); return x ? x.level : R ? T_.sea(R.T, sea.hours) : 0; };
  function tideNow() {
    if (!R) return; const x = stormNow(), e = levelNow(), before = T_.sea(R.T, sea.hours - .25), hs = sea.hs == null ? R.s.hs : sea.hs; $('clHour').value = sea.hours; $('clHs').value = hs; $('clHsOut').textContent = (x ? x.hs : hs).toFixed(1) + ' m'; $('clLevel').textContent = `${e >= 0 ? '+' : '−'}${Math.abs(e).toFixed(2)} m ${x ? 'surge' : e > before ? 'rising' : 'falling'}`; $('clPlay').textContent = sea.play && !x ? '❚❚' : '▶'; $('clPlay').setAttribute('aria-label', sea.play && !x ? 'Hold the tide' : 'Run the tide'); $('clPeak').classList.toggle('on', !!x);
    if (!V) return; V.look({ eta: e, rate: x ? 0 : (e - before) / .25, waves: x ? { height: x.hs, period: x.period, from: x.from } : { height: hs, period: R.s.period, from: R.s.from } }); if (Math.abs(sea.hours - sea.wetAt) > .08) { sea.wetAt = sea.hours; V.wetness(Q.tideline(R.T, sea.hours)); } sea.draw = true; if (spot) plotSea();
  }
  /** On to the next low or high water. */
  function turnOfTide(way) { if (!R) return; sea.peak = false; sea.play = false; let best = sea.hours, top = -1e9; for (let t = .5; t < 26; t += .1) { const e = T_.sea(R.T, sea.hours + t) * way; if (e > top + 1e-4) { top = e; best = sea.hours + t; } } sea.hours = best > 360 ? best - 354.4 : best; sea.wetAt = -99; tideNow(); }
  function start() {
    if (V) return true; V = VW.create($('clGl')); if (!V) { status('This browser has no WebGL2, which the lab’s view is drawn with. The coast is made all the same, and can be exported.'); return false; } V.cam.yaw = .32; V.cam.pitch = .5; V.cam.dist = S.size * .92; V.cam.z = S.size * .02;
    sea.last = 0; cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); return true;
  }
  function tick(t) {
    frame = 0; if (!box || box.hidden || !V) return; frame = requestAnimationFrame(tick); if (document.hidden || (window.IslandFlight && IslandFlight.active)) { sea.last = 0; return; }
    const moving = V.state.water && !matchMedia('(prefers-reduced-motion: reduce)').matches; if (sea.last && t - sea.last < (moving || ages ? 30 : 15)) return; const dt = sea.last ? Math.min(.2, (t - sea.last) / 1000) : 0; sea.last = t; sea.clock += dt; if (!R) return;
    if (ages) { if (ages.play && ages.list.length > 1) { const end = ages.list[ages.list.length - 1].years; if (ages.at < end) { ages.at = Math.min(end, ages.at + dt * 520); ageNow(); } } } else if (sea.play && !stormNow()) { sea.hours = (sea.hours + dt * sea.rate) % 360; tideNow(); }
    const a = (sea.sun - 12) / 12 * Math.PI, bare = V.state.mode > .5; V.look({ sun: bare ? [-.72, .5, -.42] : [-Math.sin(a), Math.max(.1, Math.cos(a) * .72 + .12), Math.cos(a) * .5 + .2] }); if (moving || sea.draw || sea.play) { sea.draw = false; V.draw(sea.clock); }
  }

  /* -------------------------------------------------------------------------------------------- its history, played */
  async function grow() {
    endAges(); if (!R || !start()) return; const list = [0, 300, 600, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5200, 6000]; ages = { list: [], at: 0, play: true }; $('clAgeBar').hidden = false; $('clTideBar').hidden = true; box.classList.add('busy'); status('Working out the same coast at thirteen ages…'); const mine = ages;
    try { await ask({ settings: { ...S, grid: 385, storms: [] }, ages: list }, 'aged', (m) => { if (m.type !== 'age' || ages !== mine) return; mine.list.push({ years: m.years, n: m.n, H: m.H }); if (mine.list.length === 1) { V.look({ mode: 1, water: false, lines: true }); V.marked([]); ageNow(); } status(`${m.years.toLocaleString('en-CA')} years…`); }); status('The bare ground, on a coarser grid than the coast itself: grey is land, blue the sea bed. Drag the years to look again.'); }
    catch (e) { if (!e.cancelled) { console.error(e); status('The history could not be worked out: ' + (e.message || e)); endAges(); } } finally { if (!job) box.classList.remove('busy'); }
  }
  function ageNow() {
    if (!ages || !ages.list.length) return; const l = ages.list; ages.at = Math.min(ages.at, l[l.length - 1].years); let i = 0; while (i < l.length - 2 && l[i + 1].years <= ages.at) i++; const a = l[i], b = l[i + 1] || a, t = b === a ? 0 : sm(0, 1, (ages.at - a.years) / (b.years - a.years)), N = a.H.length, H = new Float32Array(N), D = new Uint8ClampedArray(N * 4); for (let k = 0; k < N; k++) { const h = H[k] = a.H[k] + (b.H[k] - a.H[k]) * t, c = heightCol(h); D[k * 4] = c[0]; D[k * 4 + 1] = c[1]; D[k * 4 + 2] = c[2]; D[k * 4 + 3] = 255; }
    V.heights(H, a.n); V.colours(D, a.n); $('clAge').value = ages.at; $('clAgeOut').textContent = Math.round(ages.at).toLocaleString('en-CA'); $('clAgePlay').textContent = ages.play && ages.at < 6000 ? '❚❚' : '▶'; sea.draw = true;
  }
  function endAges() { if (!ages) return; ages = null; if (job) { job.cancel(); job = null; } box.classList.remove('busy'); $('clAgeBar').hidden = true; $('clTideBar').hidden = false; if (R && V) { paint(); tideNow(); } }

  /* ------------------------------------------------------------------------------------------- hands on the picture */
  function hands() {
    const cv = $('clGl'), on = new Map(); let moved = 0, pinch = 0, hover = 0;
    const pan = (dx, dy) => { const c = V.cam, k = c.dist / cv.clientHeight * .85, s = Math.sin(c.yaw), q = Math.cos(c.yaw), h = R ? R.size / 2 : 3000; c.x = clamp(c.x - (dx * q + dy * s) * k, -h, h); c.z = clamp(c.z - (-dx * s + dy * q) * k, -h, h); sea.draw = true; }, zoom = (f) => { V.cam.dist = clamp(V.cam.dist * f, 60, (R ? R.size : 6000) * 2); sea.draw = true; if (spot) arrows(); };
    cv.addEventListener('pointerdown', (e) => { on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size === 1) moved = 0; pinch = 0; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
    cv.addEventListener('pointermove', (e) => { if (!V) return; const was = on.get(e.pointerId); if (!was) { const now = performance.now(); if (now - hover > 90) { hover = now; readout(e); } return; } const dx = e.clientX - was[0], dy = e.clientY - was[1]; moved += Math.abs(dx) + Math.abs(dy); on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size > 1) { const p = [...on.values()], d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); if (pinch) zoom(pinch / Math.max(1, d)); pinch = d; pan(dx / on.size, dy / on.size); } else if (e.shiftKey || e.buttons & 6) pan(dx, dy); else { V.cam.yaw -= dx * .006; V.cam.pitch = clamp(V.cam.pitch + dy * .005, .03, 1.55); sea.draw = true; } });
    const up = (e) => { const one = on.size === 1; on.delete(e.pointerId); pinch = 0; if (!on.size) cv.classList.remove('drag'); if (one && moved < 5 && e.type === 'pointerup' && V && R && !ages) { const r = cv.getBoundingClientRect(), p = V.pick(e.clientX - r.left, e.clientY - r.top); if (p) { spot = { at: [p.x, p.z], p: Q.nearest(R, p.x, p.z) }; section(); } } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (V) zoom(Math.exp(e.deltaY * .001)); }, { passive: false }); window.addEventListener('resize', () => { sea.draw = true; if (box && !box.hidden) plot(); });
    cv.addEventListener('keydown', (e) => { const s = 40, k = { ArrowLeft: [s, 0], ArrowRight: [-s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key]; if (!V) return; if (k) { e.preventDefault(); pan(...k); } else if (e.key === '+' || e.key === '=') zoom(.85); else if (e.key === '-') zoom(1.18); });
  }
  function readout(e) {
    if (!R || job || ages) return; const r = $('clGl').getBoundingClientRect(), p = V.pick(e.clientX - r.left, e.clientY - r.top); if (!p) return; const n = R.n, k = clamp(Math.round((p.z + R.G.half) / R.cell), 0, n - 1) * n + clamp(Math.round((p.x + R.G.half) / R.cell), 0, n - 1), w = T_.levelAt(R.H[k], R.join[k], R.pond[k], R.att[k], levelNow()), L = LA(), v = L.value && L.kind !== 'depth' ? L.value(R, k) : null;
    status(`${C.GROUND[R.ground[k]]} at ${p.y.toFixed(1)} m${w === w ? `, under ${Math.max(0, w - R.H[k]).toFixed(1)} m of water` : ''}` + (v == null ? '' : ` · ${L.name.toLowerCase()} ${L.kind === 'cat' ? (L.id === 'ground' ? C.GROUND : Q.HABITAT)[v].toLowerCase() : +v.toFixed(v < 10 ? 2 : 0) + ' ' + L.unit}`) + ` · ${R.B.sand[k] + R.B.peat[k] > .1 ? (R.B.sand[k] + R.B.peat[k]).toFixed(1) + ' m of loose sediment, ' : ''}flooded ${Math.round(R.wet[k] * 100)} % of the time`);
  }

  /* -------------------------------------------------------------------------------------- the section across the shore */
  let P = null; const NS = 'http://www.w3.org/2000/svg', svg = (t, a, text) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
  function section() { const bar = $('clProfile'); if (spot && R) { spot.p = Q.nearest(R, ...spot.at); spot.inland = 900; spot.out = 900; } bar.hidden = !spot || !R; arrows(); sea.draw = true; if (!bar.hidden) plot(); }
  function plot() {
    if (!spot || !R) return; const el = $('clSvg'), w = el.clientWidth || 520, h = el.clientHeight || 170, D = Q.profile(R, spot.p, spot.inland, spot.out, levelNow(), Math.max(4, R.cell * .7)); if (D.length < 4) return; const ml = 36, mr = 8, mt = 8, mb = 18; let lo = Math.min(-3, R.T.lat - 1), hi = R.T.hat + 3; for (const d of D) { lo = Math.min(lo, d.h); hi = Math.max(hi, d.h); } lo = Math.max(lo, -22) - 1; hi = Math.min(hi, 34) + 1.5;
    const x0 = D[0].d, x1 = D[D.length - 1].d, X = (d) => ml + (d - x0) / (x1 - x0) * (w - ml - mr), Y = (v) => mt + (hi - clamp(v, lo, hi)) / (hi - lo) * (h - mt - mb), area = (top, bot) => 'M' + D.map((d) => `${X(d.d).toFixed(1)},${Y(top(d)).toFixed(1)}`).join('L') + 'L' + [...D].reverse().map((d) => `${X(d.d).toFixed(1)},${Y(bot(d)).toFixed(1)}`).join('L') + 'Z';
    $('clProfileName').textContent = `Across the shore · heights × ${Math.round((h - mt - mb) / (hi - lo) / ((w - ml - mr) / (x1 - x0)))}`; P = { D, X, Y, w, h, ml, mr, mt, mb, x0, x1, lo, hi }; el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.replaceChildren(); const step = hi - lo > 30 ? 10 : hi - lo > 14 ? 5 : 2;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) { el.append(svg('line', { x1: ml, x2: w - mr, y1: Y(v), y2: Y(v), stroke: v ? '#2c3238' : '#5a636b', 'stroke-width': 1 }), svg('text', { x: ml - 5, y: Y(v) + 4, 'text-anchor': 'end' }, v + (v + step > hi ? ' m' : ''))); }
    for (let v = Math.ceil(x0 / 300) * 300; v <= x1; v += 300) el.append(svg('text', { x: clamp(X(v), ml + 10, w - 24), y: h - 4, 'text-anchor': 'middle' }, v ? `${Math.abs(v)} m ${v < 0 ? 'inland' : 'out'}` : 'shore line'));
    const loose = (d) => d.h - Math.min(d.loose, Math.max(0, d.h - d.rock)); el.append(svg('path', { id: 'clWater', fill: '#338ced', opacity: .55 }), svg('path', { d: area((d) => d.rock, () => lo), fill: '#4a5157' }), svg('path', { d: area(loose, (d) => d.rock), fill: '#747c83' }), svg('path', { d: area((d) => d.h, loose), fill: '#e76624' }), svg('path', { d: 'M' + D.map((d) => `${X(d.d).toFixed(1)},${Y(d.h).toFixed(1)}`).join('L'), fill: 'none', stroke: '#e3e6e8', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }), svg('g', { id: 'clNames' }), svg('line', { id: 'clHair', y1: mt, y2: h - mb, stroke: '#e3e6e8', 'stroke-width': 1, visibility: 'hidden' })); plotSea();
  }
  /** The water on the section, and the names, which keep clear of each other. */
  function plotSea() {
    if (!P || !$('clWater')) return; const { D, X, Y, lo } = P, e = levelNow(); for (const d of D) { const k = clamp(Math.round((d.z + R.G.half) / R.cell), 0, R.n - 1) * R.n + clamp(Math.round((d.x + R.G.half) / R.cell), 0, R.n - 1); d.level = T_.levelAt(d.h, R.join[k], R.pond[k], R.att[k], e); }
    let p = ''; for (let i = 0; i < D.length - 1; i++) { const a = D[i], b = D[i + 1], l = a.level === a.level ? a.level : b.level; if (l !== l) continue; p += `M${X(a.d).toFixed(1)},${Y(l).toFixed(1)}H${X(b.d).toFixed(1)}V${Y(Math.min(b.h, l)).toFixed(1)}L${X(a.d).toFixed(1)},${Y(Math.min(a.h, l)).toFixed(1)}Z`; } $('clWater').setAttribute('d', p);
    const g = $('clNames'), taken = [], name = (text, size, mid, least) => { let best = null; for (const d of D) { const t = size(d); if (X(d.d) < P.ml + 45 || X(d.d) > P.w - 60) continue; if (t > least && (!best || t > best.t) && !taken.some(([x, y]) => Math.abs(x - X(d.d)) < 105 && Math.abs(y - Y(mid(d))) < 14)) best = { t, d }; } if (!best) return; const x = X(best.d.d), y = Y(mid(best.d)); taken.push([x, y]); g.append(svg('text', { class: 'name', x, y: y + 4, 'text-anchor': 'middle', stroke: '#1b1f23', 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, text)); }; g.replaceChildren();
    const s = (P.hi - lo) / 11; name('Sand and mud', (d) => Math.min(d.loose, d.h - Math.max(lo, d.rock)), (d) => d.h - Math.min(d.loose, d.h - Math.max(lo, d.rock)) / 2, s * .8); name('Sea', (d) => (d.level === d.level ? d.level - Math.max(lo, d.h) : 0), (d) => (d.level + Math.max(lo, d.h)) / 2, s); name('Bedrock', (d) => d.rock - lo, (d) => (Math.max(lo, d.rock) + lo) / 2, s); name('Till', (d) => d.h - Math.min(d.loose, d.h - d.rock) - Math.max(lo, d.rock), (d) => (d.h - Math.min(d.loose, d.h - d.rock) + Math.max(lo, d.rock)) / 2, s);
  }
  function plotHands() {
    const el = $('clSvg'), tip = $('clTip'); let at = -1; const off = () => { tip.hidden = true; const h = $('clHair'); if (h) h.setAttribute('visibility', 'hidden'); };
    const point = (i) => { if (!P) return; at = clamp(i, 0, P.D.length - 1); const d = P.D[at], x = P.X(d.d), r = (b, t) => { const q = document.createElement('div'), e = document.createElement('b'); e.textContent = b; q.append(e, ' ' + t); return q; }; $('clHair').setAttribute('x1', x); $('clHair').setAttribute('x2', x); $('clHair').setAttribute('visibility', 'visible'); const loose = Math.min(d.loose, d.h - d.rock); tip.replaceChildren(r(`${Math.abs(Math.round(d.d))} m`, d.d < 0 ? 'inland of the shore line' : 'out from the shore line'), r(d.h.toFixed(1) + ' m', C.GROUND[d.ground].toLowerCase()), r(d.level === d.level ? Math.max(0, d.level - d.h).toFixed(1) + ' m' : 'Dry', d.level === d.level ? 'of water now' : 'now'), r(Math.max(0, loose).toFixed(1) + ' m', 'of sand or mud'), r(d.rock.toFixed(1) + ' m', 'top of the bedrock')); tip.hidden = false; const f = el.clientWidth / P.w, px = x * f + 10; tip.style.top = '34px'; tip.style.left = (px > el.clientWidth / 2 ? px - tip.offsetWidth - 12 : px + 12) + 'px'; };
    el.addEventListener('pointermove', (e) => { if (!P) return; const r = el.getBoundingClientRect(), d = P.x0 + ((e.clientX - r.left) / r.width * P.w - P.ml) / (P.w - P.ml - P.mr) * (P.x1 - P.x0); point(Math.round((d - P.x0) / (P.x1 - P.x0) * (P.D.length - 1))); }); el.addEventListener('pointerleave', off); el.addEventListener('blur', off); el.addEventListener('keydown', (e) => { const k = { ArrowLeft: -2, ArrowRight: 2, Home: -1e6, End: 1e6 }[e.key]; if (k) { e.preventDefault(); point((at < 0 ? P.D.length >> 1 : at) + k); } });
  }

  /* ------------------------------------------------------------------------------------------------------- exports */
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
  const fileName = (ext) => `coastal-lab-${R.s.preset}-${R.s.seed}-${R.n}.${ext}`;
  function exportR16() { if (!R) return; let lo = Infinity, hi = -Infinity; for (const v of R.H) { if (v < lo) lo = v; if (v > hi) hi = v; } const u = new Uint16Array(R.H.length), k = 65535 / (hi - lo); for (let i = 0; i < u.length; i++) u[i] = Math.round((R.H[i] - lo) * k); save(new Blob([u.buffer]), fileName('r16')); toast(`Heightmap: ${R.n} × ${R.n}, 0 = ${lo.toFixed(1)} m, 65535 = ${hi.toFixed(1)} m; mean sea level is ${Math.round(-lo * k)}`); }
  function exportAsc() { if (!R) return; const n = R.n, rows = [`ncols ${n}`, `nrows ${n}`, 'xllcenter 0', 'yllcenter 0', `cellsize ${R.cell.toFixed(4)}`, 'nodata_value -9999']; for (let j = 0; j < n; j++) { const r = new Array(n); for (let i = 0; i < n; i++) r[i] = R.H[j * n + i].toFixed(2); rows.push(r.join(' ')); } save(new Blob([rows.join('\n') + '\n'], { type: 'text/plain' }), fileName('asc')); }
  function exportPng() { if (!R) return; if (layer === 'fetch' && !R.fetch) R.fetch = Q.exposed(R); const n = R.n, D = pixels(LA()), c = document.createElement('canvas'); c.width = c.height = n; for (let k = 0; k < n * n; k++) { const i = k % n, gx = (R.H[k + (i < n - 1 ? 1 : 0)] - R.H[k - (i ? 1 : 0)]) / (2 * R.cell), gz = (R.H[Math.min(n * n - 1, k + n)] - R.H[Math.max(0, k - n)]) / (2 * R.cell), s = clamp(.8 + 1.5 * (gx + gz) * .7, .35, 1.25); for (let q = 0; q < 3; q++) D[k * 4 + q] *= s; D[k * 4 + 3] = 255; } c.getContext('2d').putImageData(new ImageData(D, n, n), 0, 0); c.toBlob((b) => save(b, fileName(layer + '.png'))); }
  function exportSection() { if (!P) return; save(new Blob(['metres_seaward,elevation_m,bedrock_m,loose_sediment_m,water_level_m,ground\n' + P.D.map((d) => [d.d.toFixed(1), d.h.toFixed(2), d.rock.toFixed(2), d.loose.toFixed(2), d.level === d.level ? d.level.toFixed(2) : '', C.GROUND[d.ground]].join()).join('\n') + '\n'], { type: 'text/csv' }), fileName('section.csv')); }

  /* ------------------------------------------------------------------------------------ the other two renderers */
  const placeNow = () => { if (spot) return spot.at; const l = C.lookout(R); return [l.x, l.z]; };
  /** Driftwood and boulders near a place, as solid things for the Island renderer (explore.js settle()), the sea at `eta`. */
  function solids(x, z, eta) {
    const l = Q.litter(R, 1400), near = (a, n) => a.map((e) => [e, (e.x - x) ** 2 + (e.z - z) ** 2]).sort((p, q) => p[1] - q[1]).slice(0, n).map((e) => e[0]), unit = { log: VW.mesh('log'), root: VW.mesh('root'), rock: VW.mesh('rock') }, form = (u, sx, sy, sz, c) => { const o = new Float32Array(u.length / 6 * 9); for (let i = 0, j = 0; i < u.length; i += 6, j += 9) { o[j] = u[i] * sx; o[j + 1] = u[i + 1] * sy; o[j + 2] = u[i + 2] * sz; const n = [u[i + 3] / sx, u[i + 4] / sy, u[i + 5] / sz], m = Math.hypot(...n) || 1; o[j + 3] = n[0] / m; o[j + 4] = n[1] / m; o[j + 5] = n[2] / m; o[j + 6] = c[0]; o[j + 7] = c[1]; o[j + 8] = c[2]; } return o; };
    const fine = C.fine(R); return [...near(l.logs, 500).map((e) => ({ x: e.x, y: fine(e.x, e.z) - eta, z: e.z, yaw: e.yaw, parts: [{ v: form(unit[e.root ? 'root' : 'log'], e.r, e.r, e.len, [.56, .53, .48]), spin: null }] })), ...near(l.rocks, 450).map((e) => ({ x: e.x, y: fine(e.x, e.z) - eta, z: e.z, yaw: e.yaw, parts: [{ v: form(unit.rock, e.r, e.r * .8, e.r, [.44, .43, .41]), spin: null }] }))];
  }
  /** The coast in the Island renderer, its tide going on from where it is now (coastplay.js). */
  async function explore(go) {
    if (!R) return; if (!window.OzoneExplore || !window.IslandFlight) { toast('The Island renderer is not loaded'); return; } const was = $('clStatus').textContent, eta = levelNow(); status('Opening the coast to explore…'); await new Promise((r) => setTimeout(r, 30));
    try { let [x, z] = placeNow(), yaw = C.lookout(R).yaw; if (spot) { const p = spot.p; yaw = Math.atan2(p.nx, -p.nz); } const H = (a, b) => V ? V.ground(a, b) : 0; if (go !== 'fly' && V && H(x, z) < eta + .3) { const p = Q.nearest(R, x, z); for (let d = 0; d < 400; d += 5) { const a = p.x - p.nx * d, b = p.z - p.nz * d; if (H(a, b) > eta + .8) { x = a; z = b; break; } } } // ashore, if the place clicked is under water
      const live = !!window.OzoneCoastPlay, made = C.region(R, ['', ...Object.keys(OzoneProcWorld.BIOMES)], eta, { live }); made.g.coast.start = eta; OzoneExplore.open(made, { x, z, yaw, go, back: 'Back to the Coastal Lab' }, solids(x, z, live ? 0 : eta)); status(was); }
    catch (e) { console.error('[coast]', e); status('The coast could not be opened to explore: ' + (e.message || e)); }
  }
  const nameFor = (s) => `${C.PRESETS[s.preset].name} ${s.seed}`;
  /** The coast handed to the Island or the City Creator (island.js reads it from the island's `shore`). */
  async function toCreator(kind) {
    const SH = window.OzoneShell, I = window.OzoneIsland; if (!R || !SH || !SH.picker || !window.OzoneProcUI || !I) return; const code = C.encode(R.s); leave(); await SH.picker('island', 'proc');
    const cur = OzoneProcUI.state().island, { lab, ...rest } = cur || {}; OzoneProcUI.set({ island: I.settings(kind === 'city' ? { ...(cur && cur.city ? rest : { ...I.NEW, city: { preset: 'harbour' } }), shore: code } : { ...(cur && !cur.city ? rest : I.NEW), shore: code }), size: 1000 });
    toast(kind === 'city' ? 'City Creator on this coast' : 'Island Creator on this coast');
  }
  async function toStudio(r, side, nm, where) {
    const UI = window.OzoneProcUI, PW = window.OzoneProcWorld, T = TE(); if (!UI || !UI.build || !T) throw new Error('Studio did not load'); const s = r.s, lim = Math.max(0, (s.size - side) / 2), at = where.at.map((v) => Math.round(clamp(v, -lim, lim))), world = C.world(r, side, PW, { at, level: where.level }); const pk = $('mapPicker'); if (pk) pk.hidden = true; if (SH && SH.closeHome) SH.closeHome();
    await UI.build(world, side, { source: C.sourceId(s, { at, level: where.level }), name: nm, details: `${km(side)} square of a ${km(s.size)} Coastal Lab shore · ${C.PRESETS[s.preset].name.toLowerCase()} · seed ${s.seed} · ${s.years} years${s.storms.length ? ` · ${s.storms.length} storm${s.storms.length > 1 ? 's' : ''}` : ''} · ${r.cell.toFixed(1)} m nodes · generated, NOT surveyed · elevations {min}–{max} m from ${where.level ? 'the tide it was taken at' : 'mean sea level'}`, badge: 'COASTAL LAB', location: nm.toUpperCase(), sub: 'GENERATED · NOT A REAL PLACE', say: (m) => toast(m) }, true);
    if (T.setProject) T.setProject(nm); if (T.setProjectMode) T.setProjectMode('procedural', side > 1200 ? 'communities' : 'forest'); toast(`${nm} · ${km(side)} square of a Coastal Lab shore`);
  }
  async function openInStudio(side) { if (!R) return; const r = R, at = placeNow(); status('Opening in Studio…'); try { leave(); await toStudio(r, side, nameFor(r.s), { at, level: 0 }); } catch (e) { console.error(e); toast('The square could not be opened: ' + (e.message || e)); } }
  /** A project's terrain made again: true when the source is a coast (projectstore.js asks every maker in turn). */
  function openSource(source, size, nm) {
    const s = C.parseSource(source); if (!s) return false;
    (async () => { try { toast('Making the coast again…'); const r = C.ready(await make(s, () => {})); await toStudio(r, Math.round(size), nm || nameFor(s), C.placeOf(source)); } catch (e) { if (!e.cancelled) { console.error(e); toast('The coast could not be made: ' + (e.message || e)); } } })(); return true;
  }

  /* ------------------------------------------------------------------------------------------------ open and close */
  function open(o) {
    if (o && o.settings) { S = C.settings(o.settings); lsSet(STORE, C.encode(S)); } want = (o && +o.side) || 0; if (!box) build(); back = o && typeof o.back === 'function' ? o.back : SH && SH.isHome && SH.isHome() ? 'home' : 'studio';
    if (SH && SH.closeHome) SH.closeHome(); document.body.dataset.lab = 'coast'; if (SH && SH.sync) SH.sync(); box.hidden = false; sync(); choose(layer); $('clClose').focus({ preventScroll: true }); if (R && C.encode(R.s) === C.encode(S)) take(R); else generate();
  }
  /** Hide the lab and let go of its view's graphics (the coast is kept, to show again). */
  function leave() {
    if (!box || box.hidden) return; clearTimeout(timer); ages = null; $('clAgeBar').hidden = true; $('clTideBar').hidden = false; if (job) { job.cancel(); job = null; } if (worker) { worker.terminate(); worker = null; } cancelAnimationFrame(frame); box.classList.remove('busy'); box.hidden = true; if (V) { V.drop(); V = null; const old = $('clGl'), cv = old.cloneNode(false); old.replaceWith(cv); hands(); } delete document.body.dataset.lab; if (SH && SH.sync) SH.sync();
  }
  function close() { const was = back; leave(); if (typeof was === 'function') was(); else if (was === 'home' && SH && SH.home) SH.home(); }

  if (SH && SH.register) SH.register({ id: 'coastlab', name: 'Coastal Lab', about: 'A shore grown from its history: headlands cut back, beaches, barriers and marsh built of what they gave, with the tide, the waves and storms on it', group: 'lab', icon: 'island', open });
  window.OzoneCoastLab = { open, close, openSource, explore, isOpen: () => !!box && !box.hidden, state: () => ({ ...S }), set: (o) => change(o), result: () => R, view: () => V, layer: (id) => choose(id), sea };
})();
