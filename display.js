/* OZONE — how the terrain is DISPLAYED (classic script after app.js; shares the explorer's globals). Nothing here changes an
 * elevation or a model result: these are ways of looking.
 *
 *   HILLSHADE   a crisp analytical hillshade of the surface in 3D: each facet lit by one light from a chosen azimuth and
 *               altitude, with a z-factor, in grey (or tinted by whatever colours the ground). No texture, no haze, and
 *               nothing standing on the ground, so the landform reads as it does on a shaded-relief map.
 *   ELEVATION   the elevation surface in a colour ramp, continuous or in bands, over the true elevation range.
 *   DEPTH TO WATER   the cartographic depth to water (Murphy et al.) modelled by the hydrology — from the FIRST run, on the
 *               source surface, so it stays the site as surveyed whatever is sculpted since — draped on the ground from 0 m
 *               to a chosen depth, continuous or in classes with a line at each class edge. It is a modelled index of how
 *               close the ground is to water by terrain alone, not a measured water table.
 *   FOREST      the procedural forest's trees hidden on their own (Contents ▸ Vegetation ▸ forest eye).
 */
const DISPLAY = { hill: { on: false, az: 315, alt: 45, z: 1.5, contrast: 1, tint: 0 }, elev: { on: false, ramp: 'terrain', bands: 0, alpha: 0.85 }, dtw: { on: false, ramp: 'blues', max: 2, classes: 0, alpha: 0.85 }, tex: null, texKey: null };
(function () {
  const D = DISPLAY, $d = (id) => document.getElementById(id), hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const ELEV_RAMPS = { terrain: ['Terrain (green to white)', ['#2f6b3a', '#8fb35a', '#e3d58a', '#a8754a', '#f4f1ec']], viridis: ['Viridis', ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']], spectral: ['Spectral (blue low, red high)', ['#2b83ba', '#abdda4', '#ffffbf', '#fdae61', '#d7191c']],
    earth: ['Earth (brown to cream)', ['#3b2a1a', '#7a5630', '#b98c55', '#dcc79a', '#f6f0df']], grey: ['Grey', ['#161616', '#555555', '#8c8c8c', '#c4c4c4', '#fafafa']], magma: ['Magma', ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf']] };
  // Depth to water runs wet (0 m) to dry (the chosen depth): the wet end is the strong colour.
  const DTW_RAMPS = { blues: ['Blues (wet is dark)', ['#08306b', '#2171b5', '#6baed6', '#bdd7e7', '#f7fbff']], wetdry: ['Wet to dry (blue to tan)', ['#0b3c8c', '#2a9df4', '#7fd6c2', '#e8d98a', '#b0793a']], vivid: ['Vivid (magenta at the surface)', ['#ff00c8', '#7a2cff', '#1f6bff', '#19c8d6', '#c8f7d0']], heat: ['Heat (red is wet)', ['#b10026', '#fc4e2a', '#feb24c', '#ffeda0', '#ffffe5']] };
  const flat = (cols) => new Float32Array(cols.flatMap(hex));
  let store = {}; try { store = JSON.parse(localStorage.getItem('ozone.display') || '{}'); } catch (e) { /* first visit */ }
  for (const k of ['hill', 'elev', 'dtw']) Object.assign(D[k], store[k] || {}); D.hill.on = false; // the hillshade view is taken up, not restored
  const keep = () => { try { localStorage.setItem('ozone.display', JSON.stringify({ hill: D.hill, elev: D.elev, dtw: D.dtw })); } catch (e) { /* private window */ } };

  /* ---------------------------------------------------------------- the depth-to-water texture (from the first run) */
  function dtwTexture() {
    const src = S.dtw0 && S.source !== 'demo' ? S.dtw0.v : null; if (!src) return null; if (D.texKey === src && D.tex) return D.tex;
    const f = new Float32Array(N * N); for (let k = 0; k < N * N; k++) f[k] = Number.isFinite(src[k]) ? src[k] : -1;
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE17);
    if (!D.tex) D.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, D.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, f);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al); D.texKey = src; return D.tex;
  }
  let dummy = null;
  window.displayUniforms = function (program) {
    const U = (n) => gl.getUniformLocation(program, n), h = D.hill, e = D.elev, w = D.dtw, shadow = SHADOW.pass;
    gl.uniform4f(U('uElev'), e.on && !shadow ? e.alpha : 0, S.rawMin, S.rawMax, e.bands); if (e.on) gl.uniform3fv(U('uElevCol'), flat((ELEV_RAMPS[e.ramp] || ELEV_RAMPS.terrain)[1]));
    const t = w.on && !shadow ? dtwTexture() : null; gl.activeTexture(gl.TEXTURE17);
    if (!dummy) { dummy = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dummy); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    gl.bindTexture(gl.TEXTURE_2D, t || dummy); gl.uniform1i(U('uDtw'), 17); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(U('uDtwOn'), t ? w.alpha : 0, Math.max(0.05, w.max), w.classes, 0); if (t) gl.uniform3fv(U('uDtwCol'), flat((DTW_RAMPS[w.ramp] || DTW_RAMPS.blues)[1]));
    // the light: azimuth clockwise from north (north is −z), altitude above the horizon
    const az = h.az * Math.PI / 180, al = h.alt * Math.PI / 180; gl.uniform4f(U('uHill'), h.on && !shadow ? 1 : 0, h.z, h.contrast, h.tint); gl.uniform3f(U('uHillDir'), Math.sin(az) * Math.cos(al), Math.sin(al), -Math.cos(az) * Math.cos(al));
  };
  window.displayHydro = function () { D.texKey = null; sync(); };

  /* ---------------------------------------------------------------- the controls, in the editor's own sections */
  const sel = (id, label, opts, title) => `<div class="select-row"><label for="${id}"${title ? ` title="${title}"` : ''}>${label}</label><select id="${id}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
  const sw = (id, label, title) => `<div class="switch-row"><label for="${id}" title="${title}">${label}</label><input id="${id}" type="checkbox" role="switch" /></div>`;
  const rng = (id, label, min, max, step, title) => `<div class="slider-label"><span title="${title || ''}">${label}</span><output id="${id}Value"></output></div><input id="${id}" class="range" type="range" min="${min}" max="${max}" step="${step}" />`;
  const terrain = document.querySelector('section[data-tab="terrain"]'), anchor = $d('resetDemo'), box = document.createElement('div'); box.id = 'displayBox';
  box.innerHTML = `<div class="tab-sub" style="margin-top:14px">ELEVATION COLOURS</div>${sw('elevToggle', 'Colour the surface by elevation', 'Draws the elevation surface in a colour ramp over its true elevation range, lit by the sun')}
    <div id="elevBox">${sel('elevRamp', 'Colour ramp', Object.entries(ELEV_RAMPS).map(([k, v]) => [k, v[0]]))}${sel('elevBands', 'Classes', [[0, 'Continuous'], [5, '5 bands'], [8, '8 bands'], [12, '12 bands'], [20, '20 bands']])}${rng('elevAlpha', 'Opacity', 20, 100, 5)}<div class="hydro-legend" id="elevLegend"></div></div>
    <div class="tab-sub" style="margin-top:14px">HILLSHADE</div>${sw('hillToggle', '3D hillshade view', 'A crisp shaded relief of the surface: one light, no textures, no haze, nothing standing on the terrain')}
    <div id="hillBox">${rng('hillAz', 'Light from (azimuth)', 0, 355, 5, 'Compass direction the light comes from; 315° is the map convention (north-west)')}${rng('hillAlt', 'Light altitude', 10, 85, 5, 'Angle of the light above the horizon; lower throws longer shading')}${rng('hillZ', 'Z-factor', 0.5, 8, 0.5, 'Exaggerates slopes for the shading only; elevations are unchanged')}${rng('hillContrast', 'Contrast', 0.5, 3, 0.1)}${sw('hillTint', 'Keep the terrain colours', 'Shade the elevation colours, the depth to water or the terrain instead of drawing in grey')}</div>`;
  if (terrain && anchor) terrain.insertBefore(box, anchor);
  const water = $d('hydroLegend'), wbox = document.createElement('div'); wbox.id = 'dtwBox';
  wbox.innerHTML = `${sw('dtwToggle', 'Depth to water (first run)', 'The modelled cartographic depth to water from the first hydrology run on the source surface, draped on the terrain')}
    <div id="dtwOpts">${sel('dtwRamp', 'Colour ramp', Object.entries(DTW_RAMPS).map(([k, v]) => [k, v[0]]))}${rng('dtwMax', 'Shown down to', 0.25, 10, 0.25, 'Ground with a modelled depth to water beyond this is left uncoloured')}${sel('dtwClasses', 'Classes', [[0, 'Continuous'], [4, '4 classes'], [5, '5 classes'], [8, '8 classes'], [10, '10 classes']], 'Classes are equal steps of depth, with a line at each class edge')}${rng('dtwAlpha', 'Opacity', 20, 100, 5)}<div class="hydro-legend" id="dtwLegend"></div>
    <div class="source-caption" id="dtwNote"></div></div>`;
  if (water) water.parentElement.insertBefore(wbox, water);
  const grad = (cols) => `linear-gradient(90deg,${cols.join(',')})`, steps = (cols, n) => { const st = []; for (let q = 0; q < n; q++) { const t = (q + 0.5) / n * 4, i = Math.min(3, Math.floor(t)), f = t - i, a = hex(cols[i]), b = hex(cols[i + 1]), c = a.map((v, k) => Math.round((v + (b[k] - v) * f) * 255)); st.push(`rgb(${c}) ${q / n * 100}%`, `rgb(${c}) ${(q + 1) / n * 100}%`); } return `linear-gradient(90deg,${st.join(',')})`; };
  const legend = (el, cols, n, lo, hi) => { if (el) el.innerHTML = `<div style="height:10px;border-radius:3px;background:${n > 1 ? steps(cols, n) : grad(cols)}"></div><div style="display:flex;justify-content:space-between;font-size:10px;opacity:.8;margin-top:2px"><span>${lo}</span><span>${hi}</span></div>`; };
  function sync() {
    const set = (id, v) => { const el = $d(id); if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v); if (el.type === 'range' && typeof setRangeBackground === 'function') setRangeBackground(el); };
    set('elevToggle', D.elev.on); set('elevRamp', D.elev.ramp); set('elevBands', D.elev.bands); set('hillToggle', D.hill.on); set('hillTint', D.hill.tint); set('dtwToggle', D.dtw.on); set('dtwRamp', D.dtw.ramp); set('dtwClasses', D.dtw.classes);
    if ($d('elevBox')) $d('elevBox').style.display = D.elev.on ? '' : 'none'; if ($d('hillBox')) $d('hillBox').style.display = D.hill.on ? '' : 'none'; if ($d('dtwOpts')) $d('dtwOpts').style.display = D.dtw.on ? '' : 'none';
    legend($d('elevLegend'), (ELEV_RAMPS[D.elev.ramp] || ELEV_RAMPS.terrain)[1], D.elev.bands, S.rawMin.toFixed(1) + ' m', S.rawMax.toFixed(1) + ' m'); legend($d('dtwLegend'), (DTW_RAMPS[D.dtw.ramp] || DTW_RAMPS.blues)[1], D.dtw.classes, '0 m (at the water)', D.dtw.max + ' m');
    const have = !!(S.dtw0 && S.source !== 'demo'); if ($d('dtwNote')) $d('dtwNote').textContent = have ? 'Modelled from terrain alone (slope-weighted distance to channels, mapped water and open water) on the SOURCE surface. It is not a measured water table and does not follow earthworks.' : 'Depth to water needs real terrain: load an HRDEM square or import a DTM.';
    if ($d('dtwToggle')) $d('dtwToggle').disabled = !have; document.body.classList.toggle('hillshading', D.hill.on); if (window.TerrainStudioSync) TerrainStudioSync();
  }
  const on = (id, ev, f) => $d(id)?.addEventListener(ev, (e) => { f(e.target); keep(); sync(); SHADOW.dirty = true; });
  on('elevToggle', 'change', (t) => { D.elev.on = t.checked; }); on('elevRamp', 'change', (t) => { D.elev.ramp = t.value; }); on('elevBands', 'change', (t) => { D.elev.bands = +t.value; });
  on('hillToggle', 'change', (t) => { setHillshade(t.checked, true); }); on('hillTint', 'change', (t) => { D.hill.tint = t.checked ? 1 : 0; });
  on('dtwToggle', 'change', (t) => { D.dtw.on = t.checked; }); on('dtwRamp', 'change', (t) => { D.dtw.ramp = t.value; }); on('dtwClasses', 'change', (t) => { D.dtw.classes = +t.value; });
  const range = (id, obj, k, fmtv, scale = 1) => { const el = $d(id); if (!el) return; el.value = obj[k] * scale; const o = $d(id + 'Value'); if (o) o.textContent = fmtv(obj[k] * scale); bindRange(id, id + 'Value', fmtv, (v) => { obj[k] = v / scale; keep(); if (id === 'dtwMax') sync(); }); };
  range('elevAlpha', D.elev, 'alpha', (v) => Math.round(v) + '%', 100); range('hillAz', D.hill, 'az', (v) => Math.round(v) + '°'); range('hillAlt', D.hill, 'alt', (v) => Math.round(v) + '°'); range('hillZ', D.hill, 'z', (v) => v.toFixed(1) + '×'); range('hillContrast', D.hill, 'contrast', (v) => v.toFixed(1));
  range('dtwMax', D.dtw, 'max', (v) => v.toFixed(2) + ' m'); range('dtwAlpha', D.dtw, 'alpha', (v) => Math.round(v) + '%', 100);
  function setHillshade(v, quiet) { D.hill.on = !!v; S.hillshade = D.hill.on; if (!quiet) { keep(); sync(); } if (typeof showToast === 'function') showToast(D.hill.on ? 'Hillshade: the surface alone, lit from ' + Math.round(D.hill.az) + '° at ' + Math.round(D.hill.alt) + '°' : 'Hillshade off'); }
  function setTrees(show) { S.hideTrees = !show; SHADOW.dirty = true; if (window.TerrainStudioSync) TerrainStudioSync(); }
  window.Display = { state: D, sync, setHillshade, toggleHillshade: () => setHillshade(!D.hill.on), setElevation: (v) => { D.elev.on = !!v; keep(); sync(); }, setDtw: (v) => { if (v && !(S.dtw0 && S.source !== 'demo')) { showToast('Depth to water needs real terrain: load an HRDEM square'); return; } D.dtw.on = !!v; keep(); sync(); }, setTrees, treesShown: () => !S.hideTrees };
  sync();
})();
