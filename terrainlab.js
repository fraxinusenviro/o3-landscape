/* OZONE Terrain Lab (1.94; glacial till 1.97): an erosion-based landscape generator on Home's shelf.
 *
 * A full-window workbench over the app: the settings of terraingen.js in four groups (the area, base noise, and the three
 * erosion passes), a 3D preview of its own (one WebGL2 context, made when the lab opens and let go when it closes), the four
 * stages to step through, a shaded map, and exports (a 16-bit heightmap, an ESRI ASCII grid, a colour map). Any change makes
 * the landscape again in a worker (terrainlabworker.js); one still running is stopped. **Open in Studio** hands a square of
 * it to Studio through procworld.js's build(), with its id (`proc:terrain:…`), so a project made on it opens again
 * (openSource, from projectstore.js) by making the same landscape again.
 */
(function () {
  'use strict';
  const G = window.OzoneTerrainGen, SH = window.OzoneShell, STORE = 'ozone.terrainLab';
  if (!G) return;
  const $ = (id) => document.getElementById(id), TE = () => window.TerrainExplorer;
  const toast = (m) => (TE() && TE().showToast ? TE().showToast(m) : console.log(m));
  const km = (m) => (m >= 1000 ? +(m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } };
  let S = (() => { try { return G.settings(JSON.parse(lsGet(STORE) || 'null') || {}); } catch (e) { return G.settings({}); } })();
  let box = null, R = null, CUR = 3, job = null, timer = 0, back = 'home', gl = null, V = null;

  const GROUPS = [
    ['Area', [['grid', 'Grid (nodes a side)'], ['extent', 'Extent (km)'], ['relief', 'Relief (m)'], ['shape', 'Shape'], ['sea', 'Sea level (% of relief, 0 = none)']]],
    ['Base noise (the bedrock)', [['scale', 'Feature scale'], ['octaves', 'Octaves'], ['ridge', 'Ridged mix'], ['warp', 'Domain warp'], ['valley', 'Valley exponent']]],
    ['Glacial till', [['till', 'Thickness (m, 0 = none)'], ['cover', 'Where it lies'], ['patch', 'Patches: share of the terrain'], ['psize', 'Patches: size (m)'], ['soft', 'Wears faster than rock (×)'], ['ttalus', 'Repose angle (°)']],
      'Till laid over the bedrock before the erosion: the rivers and rain strip it faster than rock, down to rock in places, and it stands at a lower angle.'],
    ['Stream power', [['stream', 'Strength'], ['steps', 'Iterations']], 'Rivers cut their valleys, routed to the sea or the edge through any hollow.'],
    ['Particles', [['drops', 'Droplets a cell'], ['erode', 'Erosion rate'], ['brush', 'Brush radius (cells)']], 'Rain carves gullies and lays sediment in the valley floors.'],
    ['Thermal', [['talus', 'Talus angle (°)'], ['thermal', 'Iterations']], 'Ground steeper than the talus angle slumps.'],
  ];
  const field = (k) => G.FIELDS.find((f) => f[0] === k);

  /* ------------------------------------------------------------------------------------------------------ the page */
  function build() {
    box = document.createElement('div'); box.id = 'terrainLab'; box.className = 'tl'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Terrain Lab');
    box.innerHTML = `
      <aside class="tl-side">
        <header class="tl-head"><div><small class="eyebrow">TERRAIN LAB</small><h2>Erosion-based landscape</h2></div>
          <button type="button" class="tl-x" id="tlClose" title="Back (Esc)">✕</button></header>
        <p class="tl-sub">Warped noise, then rivers, rain and slumping wear it down. Every change makes it again.</p>
        <div class="tl-row"><label>Seed <input id="tlSeed" type="number" min="1" max="999999"></label><button type="button" class="tl-btn" id="tlDice">⚄ New seed</button></div>
        <div id="tlGroups"></div>
        <div class="tl-group"><h4>Use this landscape</h4>
          <div class="tl-row"><label>Square <select id="tlSquare"></select></label><button type="button" class="tl-btn primary" id="tlStudio">Open in Studio →</button></div>
          <p class="tl-note">Studio: the middle of the landscape becomes a project, with its streams, lakes and sea, and it opens again from its settings.</p>
          <div class="tl-row"><button type="button" class="tl-btn" id="tlIsland" title="Island Creator on this landscape: its coast, rivers, forests and settlements, to walk, drive and fly">Island Creator →</button><button type="button" class="tl-btn" id="tlCity" title="City Creator on this landscape's hills and valleys, with the city's own shore or river">City Creator →</button></div>
          <p class="tl-note">Island Creator takes the whole landscape as the island’s ground (with no sea of its own, the low ground round its edge is drowned). City Creator builds on its relief and keeps the city’s own water.</p></div>
        <div class="tl-group"><h4>Export</h4>
          <div class="tl-row"><button type="button" class="tl-btn" id="tlR16" title="16-bit unsigned raw, row 0 north, 0 = lowest, 65535 = highest">Heightmap .r16</button>
            <button type="button" class="tl-btn" id="tlAsc" title="ESRI ASCII grid in metres: QGIS, or Studio's own DTM import">Grid .asc</button>
            <button type="button" class="tl-btn" id="tlPng">Colour .png</button>
            <button type="button" class="tl-btn" id="tlTill" hidden title="ESRI ASCII grid of the loose ground left over the rock, in metres: the till, and what the rain and slumping laid down">Till and loose cover .asc</button></div></div>
        <div class="tl-stats" id="tlStats"></div>
      </aside>
      <main class="tl-main">
        <canvas id="tlGl"></canvas>
        <div class="tl-stages" id="tlStages"></div>
        <canvas class="tl-mini" id="tlMini" width="256" height="256"></canvas>
        <div class="tl-status" id="tlStatus">Ready.</div>
      </main>`;
    document.body.append(box);
    const groups = $('tlGroups');
    for (const [title, rows, note] of GROUPS) {
      const g = document.createElement('div'); g.className = 'tl-group'; g.innerHTML = `<h4>${title}</h4>`;
      for (const [k, label] of rows) {
        const f = field(k), row = document.createElement('label'); row.className = 'tl-field';
        let input;
        if (Array.isArray(f[2])) { input = document.createElement('select'); for (const v of f[2]) input.add(new Option(k === 'shape' ? G.SHAPE_LABEL[v] : k === 'cover' ? G.COVER_LABEL[v] : String(v), v)); row.append(label, input); }
        else { input = document.createElement('input'); input.type = 'range'; input.min = f[2]; input.max = f[3]; input.step = f[5]; const out = document.createElement('output'); row.append(label, out, input); input.addEventListener('input', () => { out.textContent = input.value; }); }
        input.dataset.key = k; input.addEventListener('change', () => change({ [k]: input.value }));
        g.append(row);
      }
      if (note) { const p = document.createElement('p'); p.className = 'tl-note'; p.textContent = note; g.append(p); }
      groups.append(g);
    }
    $('tlClose').onclick = () => close();
    $('tlSeed').onchange = (e) => change({ seed: e.target.value });
    $('tlDice').onclick = () => change({ seed: 1 + Math.floor(Math.random() * 999998) });
    $('tlStudio').onclick = () => openInStudio(+$('tlSquare').value);
    $('tlIsland').onclick = () => toCreator('island'); $('tlCity').onclick = () => toCreator('city');
    $('tlR16').onclick = exportR16; $('tlAsc').onclick = exportAsc; $('tlPng').onclick = exportPng; $('tlTill').onclick = exportTill;
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    viewer($('tlGl'));
    sync();
  }
  function sync() {
    $('tlSeed').value = S.seed;
    for (const el of box.querySelectorAll('[data-key]')) { const v = S[el.dataset.key]; el.value = v; if (el.type === 'range') el.previousSibling.textContent = v; }
    // The till's own settings mean nothing without till, and the patches' nothing unless it lies in patches.
    for (const k of ['cover', 'patch', 'psize', 'soft', 'ttalus']) { const el = box.querySelector(`[data-key=${k}]`); if (el) el.closest('label').classList.toggle('off', !(S.till > 0) || ((k === 'patch' || k === 'psize') && S.cover !== 'patchy')); }
    // Studio squares: up to 4 km, and no larger than the landscape.
    const sq = $('tlSquare'), was = +sq.value, ext = S.extent * 1000; sq.replaceChildren();
    for (const s of [250, 500, 1000, 2000, 4000]) if (s <= ext) sq.add(new Option(km(s), s));
    if (!sq.options.length) sq.add(new Option(km(ext), ext));
    const pref = want || was; sq.value = [...sq.options].some((o) => +o.value === pref) ? pref : sq.options[Math.min(2, sq.options.length - 1)].value;
  }
  function change(patch) {
    if (patch.shape === 'island' && S.shape !== 'island' && !S.sea && patch.sea == null) patch.sea = 22; // an island needs a sea
    S = G.settings({ ...S, ...patch }); lsSet(STORE, JSON.stringify(S)); if (box) sync();
    clearTimeout(timer); timer = setTimeout(generate, 250);
  }
  const status = (m) => { if (box) $('tlStatus').textContent = m; };

  /* ------------------------------------------------------------------------------------------------------- making */
  /** Make a landscape in a worker (or here, if a worker cannot start). Resolves to the result; a newer call cancels it. */
  function make(s, say) {
    if (job) { job.cancel(); job = null; }
    const entry = {};
    entry.promise = new Promise((resolve, reject) => {
      let w = null; entry.cancel = () => { if (w) w.terminate(); reject(Object.assign(new Error('Settings changed'), { cancelled: true })); };
      const here = () => { try { resolve(G.generate(s, { progress: say })); } catch (e) { reject(e); } };
      try {
        w = new Worker('terrainlabworker.js');
        w.onmessage = (e) => { const m = e.data; if (m.type === 'progress') say(m.msg); else if (m.type === 'error') { w.terminate(); reject(new Error(m.msg)); } else { w.terminate(); resolve(m.R); } };
        w.onerror = (e) => { e.preventDefault(); w.terminate(); w = null; here(); };
        w.postMessage({ settings: s });
      } catch (e) { here(); }
    });
    job = entry; entry.promise.then(() => { if (job === entry) job = null; }, () => { if (job === entry) job = null; });
    return entry.promise;
  }
  async function generate() {
    if (!box || box.hidden) return;
    // A large grid takes a while (about four times as long for each doubling of the side): say so while it is made.
    const s = S, big = s.grid > 1024 ? ` (a ${s.grid} grid: ${s.grid > 1536 ? '10–15 s' : '5–8 s'} on a tablet, longer on a phone)` : '';
    status('Starting…' + big); box.classList.add('busy');
    try {
      const r = await make(s, (m) => status(m + big)); if (s !== S) return;
      R = r; for (const st of R.stages) { st.col = null; st.shade = null; }
      $('tlStages').replaceChildren(...R.stages.map((st, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = st.name; b.onclick = () => show(i); return b; }));
      show(R.stages.length - 1); stats(); $('tlTill').hidden = !R.soft;
      status(`Made in ${(R.ms.total / 1000).toFixed(1)} s. Drag to turn, scroll to zoom; the buttons above show each stage.`);
    } catch (e) { if (!e.cancelled) { console.error(e); status('It could not be made: ' + (e.message || e)); } }
    finally { box.classList.remove('busy'); }
  }
  function stats() {
    const { n, cell, ms, s } = R, f = (v) => (v / 1000).toFixed(2) + ' s';
    let lo = Infinity, hi = -Infinity; for (const v of R.H) { if (v < lo) lo = v; if (v > hi) hi = v; }
    $('tlStats').innerHTML = `<b>${n} × ${n}</b> nodes · <b>${cell.toFixed(1)} m</b> apart · <b>${s.extent} km</b> square<br>` +
      `Heights ${lo.toFixed(0)}–${hi.toFixed(0)} m` + (R.level != null ? ` · sea at ${R.level.toFixed(0)} m` : '') + '<br>' +
      `Base ${f(ms.base)}` + (R.till0 ? ` · till ${f(ms.till)}` : '') + ` · stream ${f(ms.stream)} · particles ${f(ms.particles)} · thermal ${f(ms.thermal)} · <b>${f(ms.total)}</b>` + tillStats();
  }
  /** What became of the till: how much of the land it covered, how much it still covers, and where it was worn to rock. */
  function tillStats() {
    if (!R.till0) return ''; let land = 0, laid = 0, left = 0, bare = 0, top = 0;
    for (let k = 0; k < R.H.length; k++) { if (R.sea && R.sea[k]) continue; land++; const t = R.till0[k]; if (t > top) top = t; if (t > 0.3) { laid++; const l = Math.min(R.soft[k], t); if (l > 0.3) left++; else bare++; } }
    const pc = (v) => (land ? Math.round(v / land * 100) : 0) + ' %';
    return `<br>Till up to <b>${top.toFixed(1)} m</b> on ${pc(laid)} of the land · still on <b>${pc(left)}</b> · worn through to rock on ${pc(bare)}`;
  }

  /* ------------------------------------------------------------------------------------------------------- colours */
  function colourise(st) {
    const { n, cell, A, change, level, size } = R, H = st.H, last = st === R.stages[R.stages.length - 1];
    const col = new Uint8ClampedArray(n * n * 4), shade = new Uint8ClampedArray(n * n * 4);
    let lo = Infinity, hi = -Infinity; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const base = level != null ? level : lo, span = Math.max(1, hi - base);
    let dmax = 1e-6; if (last) for (const v of change) if (Math.abs(v) > dmax) dmax = Math.abs(v);
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const low = [92, 122, 58], mid = [118, 128, 72], high = [140, 128, 98], rock = [136, 128, 118], rock2 = [108, 100, 92], alluv = [172, 158, 112], water = [58, 104, 142], snow = [236, 238, 240], beach = [196, 184, 142];
    const thr = Math.log(size * size * 0.002), sun = [-0.55, 0.62, -0.56], sl = Math.hypot(...sun);
    // Till: drawn where it lies (on its own stage) or where it is left (on the last), a buff over the colours of the ground;
    // where it was worn through to the rock, the rock shows.
    const till = R.till0 && (st.id === 'till' || last) ? R.till0 : null, tillC = [168, 152, 104];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, k = i * 4;
      const gx = (H[y * n + Math.min(n - 1, x + 1)] - H[y * n + Math.max(0, x - 1)]) / (2 * cell), gy = (H[Math.min(n - 1, y + 1) * n + x] - H[Math.max(0, y - 1) * n + x]) / (2 * cell);
      const slope = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI, e = (H[i] - base) / span;
      let c;
      if (level != null && H[i] < level) { // the sea, or a hollow inland below its level (a lake)
        const d = Math.min(1, (level - H[i]) / Math.max(20, span * 0.15)); c = mix([70, 140, 160], [28, 62, 96], d); }
      else {
        c = e < 0.45 ? mix(low, mid, e / 0.45) : mix(mid, high, Math.min(1, (e - 0.45) / 0.4));
        const rk = Math.min(1, Math.max(0, (slope - 33) / 12)); c = mix(c, e > 0.7 ? rock : rock2, rk);
        if (till && till[i] > 0.3) { const t = last ? Math.min(R.soft[i], till[i]) : till[i]; if (t > 0.3) c = mix(c, tillC, Math.min(0.55, 0.2 + t / Math.max(4, R.s.till) * 0.5) * (1 - rk)); else if (last) c = mix(c, rock2, 0.45); }
        if (last) { const d = change[i] / dmax; if (d > 0) c = mix(c, alluv, Math.min(0.75, Math.sqrt(d) * 1.3) * (1 - rk)); else c = mix(c, rock2, Math.min(0.5, Math.sqrt(-d) * 0.9)); }
        c = mix(c, snow, Math.min(1, Math.max(0, (e - 0.86) / 0.06)) * (1 - rk * 0.85));
        if (level != null && H[i] - level < 2.5 && slope < 12) c = mix(c, beach, 0.6);
        if (last) c = mix(c, water, Math.min(1, Math.max(0, (Math.log(Math.max(1, A[i])) - thr) / 1.2)) * 0.9);
      }
      col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2]; col[k + 3] = 255;
      const nl = Math.hypot(gx, 1, gy), d = Math.max(0, (-gx * sun[0] + sun[1] - gy * sun[2]) / (nl * sl)), s = 0.38 + 0.8 * d;
      shade[k] = c[0] * s; shade[k + 1] = c[1] * s; shade[k + 2] = c[2] * s; shade[k + 3] = 255;
    }
    st.col = col; st.shade = shade;
  }
  function show(i) {
    CUR = i; const st = R.stages[i]; if (!st.col) colourise(st);
    upload(st); draw();
    const mc = $('tlMini'), mx = mc.getContext('2d'), tmp = document.createElement('canvas'); tmp.width = tmp.height = R.n;
    tmp.getContext('2d').putImageData(new ImageData(st.shade, R.n, R.n), 0, 0); mx.imageSmoothingQuality = 'high'; mx.drawImage(tmp, 0, 0, mc.width, mc.height);
    [...$('tlStages').children].forEach((b, k) => b.classList.toggle('on', k === i));
  }

  /* -------------------------------------------------------------------------------------------------------- viewer */
  const VS = `#version 300 es
in vec2 aP; uniform sampler2D uH; uniform mat4 uMVP; uniform float uN,uCell,uLevel,uLo;
out vec3 vN; out vec2 vUV; out float vD;
float H(ivec2 c){c=clamp(c,ivec2(0),ivec2(int(uN)-1));return max(texelFetch(uH,c,0).r,uLevel)-uLo;}
void main(){ivec2 c=ivec2(aP);float h=H(c);
 vN=normalize(vec3(H(c-ivec2(1,0))-H(c+ivec2(1,0)),2.0*uCell,H(c-ivec2(0,1))-H(c+ivec2(0,1))));
 vec3 p=vec3((aP.x-uN*.5)*uCell,h,(aP.y-uN*.5)*uCell);vUV=(aP+.5)/uN;gl_Position=uMVP*vec4(p,1.);vD=gl_Position.w;}`;
  const FS = `#version 300 es
precision highp float; in vec3 vN; in vec2 vUV; in float vD; uniform sampler2D uC; uniform vec3 uSun; uniform float uFog; out vec4 o;
void main(){vec3 n=normalize(vN),c=texture(uC,vUV).rgb;float d=max(dot(n,uSun),0.),sky=.5+.5*n.y;
 vec3 l=pow(c*(vec3(1.,.96,.88)*d*1.05+vec3(.42,.5,.62)*sky*.55),vec3(1./1.15));
 o=vec4(mix(l,vec3(.70,.78,.86),clamp(1.-exp(-vD*uFog),0.,.85)),1.);}`;
  const BVS = `#version 300 es
in vec2 aP; out vec2 v; void main(){v=aP;gl_Position=vec4(aP,.999,1.);}`;
  const BFS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; void main(){o=vec4(mix(vec3(.70,.78,.86),vec3(.36,.52,.72),clamp(v.y*.6+.4,0.,1.)),1.);}`;
  function viewer(cv) {
    V = { cv, cam: { yaw: 0.75, pitch: 0.5, dist: 1.35 }, mesh: null };
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; V.cam.yaw -= (e.clientX - drag[0]) * 0.006; V.cam.pitch = Math.min(1.5, Math.max(0.08, V.cam.pitch + (e.clientY - drag[1]) * 0.005)); drag = [e.clientX, e.clientY]; draw(); });
    cv.addEventListener('pointerup', () => { drag = null; cv.classList.remove('drag'); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); V.cam.dist = Math.min(4, Math.max(0.3, V.cam.dist * Math.exp(e.deltaY * 0.001))); draw(); }, { passive: false });
    window.addEventListener('resize', () => { if (box && !box.hidden) draw(); });
  }
  function glInit() {
    if (gl) return true;
    gl = V.cv.getContext('webgl2', { antialias: true }); if (!gl) { status('This browser has no WebGL2: the shaded map (lower right) still shows the landscape.'); return false; }
    const prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
    V.pr = prog(VS, FS); V.bg = prog(BVS, BFS); V.U = {};
    for (const n of ['uH', 'uMVP', 'uN', 'uCell', 'uLevel', 'uLo', 'uC', 'uSun', 'uFog']) V.U[n] = gl.getUniformLocation(V.pr, n);
    V.bgVao = gl.createVertexArray(); gl.bindVertexArray(V.bgVao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(V.bg, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    V.texH = gl.createTexture(); V.texC = gl.createTexture(); V.mesh = null;
    return true;
  }
  function glDrop() { if (!gl) return; const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); gl = null; V.mesh = null; const old = V.cv, cv = old.cloneNode(false); old.replaceWith(cv); viewer(cv); }
  /* The mesh: a vertex at each node up to a 1024 grid; above it, at every second (or third) node, so the preview stays
   * smooth on a tablet. The heights, normals and colours are still read from the full grid (the textures), and the
   * exports and Studio use every node. */
  function meshFor(n) {
    if (V.mesh && V.mesh.n === n) return;
    const step = Math.ceil((n - 1) / 1024), m = Math.ceil((n - 1) / step) + 1, at = (i) => Math.min(i * step, n - 1);
    const pos = new Float32Array(m * m * 2); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { pos[(y * m + x) * 2] = at(x); pos[(y * m + x) * 2 + 1] = at(y); }
    const idx = new Uint32Array((m - 1) * (m - 1) * 6); let k = 0;
    for (let y = 0; y < m - 1; y++) for (let x = 0; x < m - 1; x++) { const i = y * m + x; idx[k++] = i; idx[k++] = i + m; idx[k++] = i + 1; idx[k++] = i + 1; idx[k++] = i + m; idx[k++] = i + m + 1; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(V.pr, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    V.mesh = { n, vao, count: idx.length };
  }
  function upload(st) {
    if (!glInit()) return; meshFor(R.n);
    gl.bindTexture(gl.TEXTURE_2D, V.texH); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, R.n, R.n, 0, gl.RED, gl.FLOAT, st.H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, V.texC); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, R.n, R.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, st.col);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    let lo = Infinity; for (const v of st.H) if (v < lo) lo = v; V.lo = R.level != null ? Math.min(lo, R.level) : lo; V.hi = 0; for (const v of st.H) if (v > V.hi) V.hi = v;
  }
  function matrix() {
    const W = V.cv.clientWidth, H = V.cv.clientHeight, ext = R.size, asp = W / Math.max(1, H), f = 1 / Math.tan(0.42), near = ext * 0.01, far = ext * 8;
    const P = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    const r = ext * V.cam.dist, tgt = [0, (V.hi - V.lo) * 0.25, 0], c = V.cam;
    const eye = [tgt[0] + r * Math.cos(c.pitch) * Math.sin(c.yaw), tgt[1] + r * Math.sin(c.pitch), tgt[2] + r * Math.cos(c.pitch) * Math.cos(c.yaw)];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = nm(sub(eye, tgt)), x = nm(cr([0, 1, 0], z)), y = cr(z, x);
    const Vm = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, eye), -dt(y, eye), -dt(z, eye), 1], M = new Float32Array(16);
    for (let cc = 0; cc < 4; cc++) for (let rr = 0; rr < 4; rr++) { let s = 0; for (let k = 0; k < 4; k++) s += P[k * 4 + rr] * Vm[cc * 4 + k]; M[cc * 4 + rr] = s; }
    return M;
  }
  function draw() {
    if (!gl || !box || box.hidden) return;
    const cv = V.cv, dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.useProgram(V.bg); gl.bindVertexArray(V.bgVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!V.mesh || !R) return;
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(V.pr); gl.bindVertexArray(V.mesh.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, V.texH); gl.uniform1i(V.U.uH, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, V.texC); gl.uniform1i(V.U.uC, 1);
    gl.uniformMatrix4fv(V.U.uMVP, false, matrix()); gl.uniform1f(V.U.uN, V.mesh.n); gl.uniform1f(V.U.uCell, R.cell);
    gl.uniform1f(V.U.uLevel, R.level != null ? R.level : -1e9); gl.uniform1f(V.U.uLo, V.lo);
    const s = [-0.55, 0.55, -0.62], l = Math.hypot(...s); gl.uniform3f(V.U.uSun, s[0] / l, s[1] / l, s[2] / l); gl.uniform1f(V.U.uFog, 0.18 / R.size);
    gl.drawElements(gl.TRIANGLES, V.mesh.count, gl.UNSIGNED_INT, 0);
  }

  /* ------------------------------------------------------------------------------------------------------- exports */
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
  const fileName = (ext) => `terrain-lab-${R.s.seed}-${R.n}.${ext}`;
  function exportR16() {
    if (!R) return; const H = R.stages[CUR].H; let lo = Infinity, hi = -Infinity; for (const v of H) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const u = new Uint16Array(H.length), k = hi > lo ? 65535 / (hi - lo) : 0; for (let i = 0; i < H.length; i++) u[i] = Math.round((H[i] - lo) * k);
    save(new Blob([u.buffer]), fileName('r16')); toast(`Heightmap: ${R.n} × ${R.n}, 0 = ${lo.toFixed(1)} m, 65535 = ${hi.toFixed(1)} m`);
  }
  function exportAsc(e, grid, ext) {
    if (!R) return; const H = grid || R.stages[CUR].H, n = R.n, rows = [`ncols ${n}`, `nrows ${n}`, 'xllcenter 0', 'yllcenter 0', `cellsize ${R.cell.toFixed(4)}`, 'nodata_value -9999'];
    for (let j = 0; j < n; j++) { const r = new Array(n); for (let i = 0; i < n; i++) r[i] = H[j * n + i].toFixed(2); rows.push(r.join(' ')); }
    save(new Blob([rows.join('\n') + '\n'], { type: 'text/plain' }), fileName(ext || 'asc'));
  }
  function exportTill() { if (R && R.soft) exportAsc(null, R.soft, 'till.asc'); }
  function exportPng() {
    if (!R) return; const st = R.stages[CUR]; if (!st.shade) colourise(st); const c = document.createElement('canvas'); c.width = c.height = R.n;
    c.getContext('2d').putImageData(new ImageData(st.shade, R.n, R.n), 0, 0); c.toBlob((b) => save(b, fileName('png')));
  }

  /* ------------------------------------------------------------------------------------------------------- Studio */
  async function toStudio(r, side, nm) {
    const UI = window.OzoneProcUI, PW = window.OzoneProcWorld, T = TE();
    if (!UI || !UI.build || !T) throw new Error('Studio did not load');
    const world = G.world(r, side, PW), s = r.s;
    const pk = $('mapPicker'); if (pk) pk.hidden = true; if (SH && SH.closeHome) SH.closeHome();
    await UI.build(world, side, { source: G.sourceId(s), name: nm,
      details: `${km(side)} square of a ${s.extent} km Terrain Lab landscape · ${G.SHAPE_LABEL[s.shape].toLowerCase()} · seed ${s.seed} · ${r.cell.toFixed(1)} m nodes · eroded, generated, NOT surveyed · elevations {min}–{max} m` + (r.level != null ? ` · sea at ${r.level.toFixed(0)} m` : ''),
      badge: 'TERRAIN LAB', location: nm.toUpperCase(), sub: 'GENERATED · NOT A REAL PLACE', say: (m) => toast(m) }, true);
    if (T.setProject) T.setProject(nm); if (T.setProjectMode) T.setProjectMode('procedural', side > 1200 ? 'communities' : 'forest');
    toast(`${nm} · ${km(side)} square of a Terrain Lab landscape`);
  }
  const nameFor = (s) => 'Terrain Lab · ' + G.SHAPE_LABEL[s.shape].replace(/ \(.*\)/, '') + ' ' + s.seed;
  async function openInStudio(side) {
    if (!R) return; const r = R; status('Opening in Studio…');
    try { leave(); await toStudio(r, side, nameFor(r.s)); }
    catch (e) { console.error(e); toast('The square could not be opened: ' + (e.message || e)); }
  }
  /** The landscape handed to the Island or City Creator (island.js reads it from the island's `lab`: the lab's code). */
  async function toCreator(kind) {
    if (!R || !SH || !SH.picker || !window.OzoneProcUI || !window.OzoneIsland) return; const code = G.encode(R.s); leave();
    await SH.picker('island', 'proc');
    const I = window.OzoneIsland, cur = OzoneProcUI.state().island;
    OzoneProcUI.set({ island: kind === 'city' ? I.settings({ ...(cur && cur.city ? cur : { city: { preset: 'harbour' } }), lab: code }) : I.settings({ ...(cur && !cur.city ? cur : {}), lab: code }), size: 1000 });
    toast(kind === 'city' ? 'City Creator on the Terrain Lab landscape' : 'Island Creator on the Terrain Lab landscape');
  }
  /** RANDOM (Studio's simplified start): a landscape drawn from a seed for a square `side` m across, made and opened in
   *  Studio. It becomes the lab's own landscape too, so opening the lab shows it. */
  async function randomStudio(side, seed, made) {
    const s = G.random(seed || 1 + Math.floor(Math.random() * 999998), side); S = s; lsSet(STORE, JSON.stringify(S)); R = null;
    toast('Making a random landscape…');
    const r = await make(s, () => {}); R = r; if (made) made(s); await toStudio(r, side, nameFor(s)); return s;
  }
  /** A project's terrain made again: true when the source is the lab's (projectstore.js asks every maker in turn). */
  function openSource(source, size, nm) {
    const s = G.parseSource(source); if (!s) return false;
    (async () => {
      try { toast('Making the Terrain Lab landscape again…'); const r = await make(s, () => {}); await toStudio(r, Math.round(size), nm || nameFor(s)); }
      catch (e) { if (!e.cancelled) { console.error(e); toast('The landscape could not be made: ' + (e.message || e)); } }
    })();
    return true;
  }

  /* ------------------------------------------------------------------------------------------------ open and close */
  let want = 0; // the Studio square asked for when the lab was opened from Studio's simplified start
  function open(o) {
    if (o && o.settings) { S = G.settings(o.settings); lsSet(STORE, JSON.stringify(S)); }
    want = (o && +o.side) || 0; if (want && S.extent * 1000 < want * 1.5) { S = G.settings({ ...S, extent: Math.ceil((want * 3) / 500) / 2 }); lsSet(STORE, JSON.stringify(S)); }
    if (!box) build();
    back = o && typeof o.back === 'function' ? o.back : SH && SH.isHome && SH.isHome() ? 'home' : 'studio';
    if (SH && SH.closeHome) SH.closeHome(); document.body.dataset.lab = 'terrain'; if (SH && SH.sync) SH.sync();
    box.hidden = false; sync(); $('tlClose').focus({ preventScroll: true });
    if (R && R.s && G.encode(R.s) === G.encode(S)) { glInit(); show(CUR); } else generate();
  }
  /** Hide the lab and let go of its preview's graphics (the result is kept, to show again). */
  function leave() {
    if (!box || box.hidden) return;
    clearTimeout(timer); if (job) { job.cancel(); job = null; }
    box.hidden = true; glDrop(); delete document.body.dataset.lab; if (SH && SH.sync) SH.sync();
  }
  function close() { const was = back; leave(); if (typeof was === 'function') was(); else if (was === 'home' && SH && SH.home) SH.home(); }

  if (SH && SH.register) SH.register({ id: 'terrainlab', name: 'Terrain Lab', about: 'Erosion-based landscapes: noise worn down by rivers, rain and slumping, previewed in 3D, exported or opened in Studio', group: 'lab', icon: 'terrain', open });
  window.OzoneTerrainLab = { open, close, openSource, randomStudio, toCreator, isOpen: () => !!box && !box.hidden, state: () => ({ ...S }), set: (o) => change(o), result: () => R };
})();
