/* OZONE — the Geological Studio (classic script after geology.js, before studio.js). The panel over Geology (geology.js) and
 * its rules (OzoneLithos, lithos.js):
 *
 *   PANE      A pane of the Studio's editor (OzoneStudio.addPane), a floating panel where there is no Studio shell. It edits
 *             ONE TARGET: the selected exposure, or — with nothing selected — the recipe the next exposure of the tool in hand
 *             is made with (the "brush"). The two are the same controls, so what is set before drawing is what is drawn.
 *   PRESETS   The thirteen LITHOS scenarios as cards by group, each saying what map feature it suits, and the two point
 *             recipes (boulder, glacial erratic). Choosing one keeps the seed: the same rock, read by another recipe.
 *   ROCK      The nine lithologies as swatches; then every LITHOS parameter by section (form, material, structure,
 *             stratigraphy and faulting, process and weathering, terrain, surface material, mesh), drawn from SPECS — a
 *             changed value is marked and can be put back to the preset's. A slider COMMITS on release (one step of Undo);
 *             while it moves only its readout follows.
 *   PLACE     Name, anchor (strike as a compass azimuth, or turning with the rock), scale, heading (points), shown or not,
 *             a new seed, focus, delete. The exposures as a list with each one's state (making, drawn, failed).
 *   RIBBON    A Geology tab (OzoneExt.tabs): the studio, the tools, edit, output, view. CONTENTS: a Geology group
 *             (OzoneExt.toc) listing the exposures with their eye.
 */
(function () {
  'use strict';
  const L = window.OzoneLithos, G0 = () => window.Geology; if (!L || typeof document === 'undefined') return;
  const doc = document, make = (tag, cls, html) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const KIND_NAME = { point: 'Point', line: 'Line', polygon: 'Polygon' }, KIND_ICON = { point: 'pin', line: 'path', polygon: 'cover' };
  const TOOLS = [['select', 'Select', 'tools', 'Select an exposure in the 3D view or on the plan'], ['point', 'Point', 'pin', 'Place a boulder, an erratic or a small outcrop at a click'],
    ['line', 'Line', 'path', 'Draw a cliff, escarpment or ridge along its crest; double-click or Enter to finish'], ['polygon', 'Polygon', 'cover', 'Draw the outline of an outcrop or a pavement; double-click or Enter to close'],
    ['move', 'Move', 'full', 'Drag the selected exposure (arrows: 0.5 m, Shift: 5 m)'], ['rotate', 'Rotate', 'circle', 'Drag to turn the selected exposure (Q / E: 5°, Shift: 45°)']];
  const HINTS = { select: 'Click an exposure to select it.', point: 'Click the terrain to place one.', line: 'Click along the crest. Double-click or press Enter to finish.', polygon: 'Click round the outline. Double-click or press Enter to close it.',
    move: 'Drag the selected exposure, or use the arrow keys.', rotate: 'Drag sideways to turn the selected exposure, or press Q / E.' };
  const SECTIONS = [['form', 'Form', 'formFields'], ['material', 'Material', 'materialFields'], ['structure', 'Structure', 'structureFields'], ['strata', 'Stratigraphy and faulting', 'strataFields'],
    ['weather', 'Process and weathering', 'weatherFields'], ['terrain', 'Terrain', 'terrainFields'], ['pbr', 'Surface material', 'pbrFields'], ['mesh', 'Mesh', 'sceneFields']];
  const SKIP = new Set(['sun', 'exposure', 'terrainExtent', 'terrainSlope', 'terrainRelief']); // LITHOS's own scene: OZONE's sun, camera and ground stand in
  const POINT_RECIPES = [['boulder', 'Boulder', 'A single rounded block, half buried.'], ['erratic', 'Glacial erratic', 'A large ice-carried block, lichen-covered, standing proud of the terrain.']];
  const rgb = (c) => `rgb(${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')})`;
  const fmt = (v, step, unit = '') => { const d = step >= 1 ? 0 : step >= .1 ? 1 : 2; return (+v).toFixed(d) + unit; };
  let icon = (name) => `<span class="geo-glyph" data-i="${name}"></span>`;

  /* ================================================================ state */
  const ST = { open: false, kind: 'point', open_: { form: true }, sig: '', hold: null };
  const GEO = () => G0() && G0().state;
  const selected = () => { const g = GEO(); return g && g.exposures.find((e) => e.id === g.sel) || null; };
  /** What the panel edits: the selected exposure, or the brush for the tool's kind. */
  function target() {
    const e = selected(); if (e) return { kind: e.kind, ex: e, preset: e.preset, settings: e.settings, anchor: e.anchor, scale: e.scale, name: e.name, heading: e.heading, visible: e.visible };
    const g = GEO(), t = g && g.tool, k = t === 'point' || t === 'line' || t === 'polygon' ? t : ST.kind, b = G0() ? G0().brush(k) : { preset: 'granite', settings: {} };
    return { kind: k, ex: null, preset: b.preset, settings: b.settings || {}, anchor: b.anchor || (k === 'point' ? 'rock' : 'world'), scale: b.scale || 1, name: b.name || '' };
  }
  function commit(patch) {
    const t = target(), G = G0(); if (!G) return;
    if (t.ex) { G.update(t.ex.id, patch); return; }
    const b = G.brush(t.kind), next = { preset: b.preset, settings: { ...(b.settings || {}) }, anchor: b.anchor, scale: b.scale, name: b.name, ...patch }; G.setBrush(t.kind, next);
  }
  const setSetting = (k, v) => { const t = target(); commit({ settings: { ...t.settings, [k]: v } }); };
  const resetSetting = (k) => { const t = target(), s = { ...t.settings }; delete s[k]; commit({ settings: s }); };

  /* ================================================================ the panel */
  const panel = make('section', 'geo-panel'); panel.hidden = true; panel.setAttribute('aria-label', 'Geological Studio');
  panel.innerHTML = `<div class="geo-head"><span class="geo-title">${icon('rock')}GEOLOGICAL STUDIO</span>
      <button type="button" class="geo-ic" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${icon('reset')}</button>
      <button type="button" class="geo-ic" data-act="redo" title="Redo (Ctrl+Y)" aria-label="Redo">${icon('chevR')}</button>
      <button type="button" class="geo-ic" id="geoClose" title="Close the Geological Studio" aria-label="Close">${icon('close')}</button></div>
    <div class="geo-tools" role="toolbar" aria-label="Geology tools">${TOOLS.map(([id, label, ic, tip]) => `<button type="button" class="geo-tool" data-tool="${id}" title="${esc(tip)}" aria-pressed="false">${icon(ic)}<span>${label}</span></button>`).join('')}</div>
    <div class="geo-hint" id="geoHint" hidden></div>
    <div class="geo-body">
      <div class="geo-target" id="geoTarget"></div>
      <h4>Presets</h4><div class="geo-presets" id="geoPresets"></div>
      <h4>Lithology</h4><div class="geo-rocks" id="geoRocks" role="radiogroup" aria-label="Lithology"></div>
      <h4>Placement</h4><div id="geoPlace"></div>
      <div id="geoParams"></div>
      <h4>Exposures</h4><div class="geo-list" id="geoList"></div>
      <div class="geo-out"><button type="button" class="geo-tog" data-act="glb" title="Export the shown exposures as one .glb, anchored by longitude, latitude and elevation">${icon('cube')}<span>.glb</span></button>
        <button type="button" class="geo-tog" data-act="recipes" title="Export the recipes and their places as GeoJSON (no meshes: they are made again from the recipe)">${icon('file')}<span>Recipes</span></button>
        <button type="button" class="geo-tog" data-act="import" title="Add exposures from a recipes GeoJSON">${icon('upload')}<span>Import</span></button>
        <input type="file" id="geoFile" accept=".geojson,.json,application/geo+json" hidden /></div>
      <p class="geo-stats" id="geoStats"></p>
    </div>`;
  const Q = (s) => panel.querySelector(s);

  function headUI() {
    const g = GEO(); if (!g) return;
    for (const b of panel.querySelectorAll('.geo-tool')) { const on = g.tool === b.dataset.tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.disabled = (b.dataset.tool === 'move' || b.dataset.tool === 'rotate') && !selected(); }
    Q('[data-act="undo"]').disabled = !G0().canUndo(); Q('[data-act="redo"]').disabled = !G0().canRedo();
    const h = Q('#geoHint'), t = g.tool; h.hidden = !t;
    if (t) { const n = g.draft ? g.draft.pts.length : 0; h.innerHTML = `<span>${esc(HINTS[t] || '')}${n ? ` <b>${n} point${n === 1 ? '' : 's'}</b>` : ''}</span>` + (g.draft && n ? '<button type="button" class="geo-tog on" data-act="finish">Finish</button><button type="button" class="geo-tog" data-act="cancel">Clear</button>' : '<button type="button" class="geo-tog" data-act="stop">Done</button>'); }
  }
  function targetUI(t) {
    const info = L.PRESET_INFO.find((p) => p.id === t.preset), lith = L.LITHOLOGIES[L.recipe(t.preset, t.settings).rock];
    Q('#geoTarget').innerHTML = t.ex
      ? `<b>${icon(KIND_ICON[t.kind])}${esc(t.ex.name || (info ? info.name : t.preset))}</b><small>${KIND_NAME[t.kind]} · ${esc(lith ? lith.name : '')} · editing this exposure</small><button type="button" class="geo-link" data-act="deselect">New exposures instead</button>`
      : `<b>${icon(KIND_ICON[t.kind])}Next ${KIND_NAME[t.kind].toLowerCase()}</b><small>${esc(info ? info.name : t.preset)} · ${esc(lith ? lith.name : '')} · the recipe the next one is drawn with</small>
         <span class="geo-seg">${['point', 'line', 'polygon'].map((k) => `<button type="button" data-kind="${k}" class="${k === t.kind ? 'on' : ''}">${KIND_NAME[k]}</button>`).join('')}</span>`;
  }
  function presetsUI(t) {
    const r = L.recipe(t.preset, t.settings), groups = {};
    for (const p of L.PRESET_INFO) (groups[p.group] = groups[p.group] || []).push(p);
    let html = '';
    if (t.kind === 'point') {
      const which = r.form === 'erratic' ? (Math.abs(r.width - L.BOULDERS.erratic.width) < .01 ? 'erratic' : Math.abs(r.width - L.BOULDERS.boulder.width) < .01 ? 'boulder' : '') : '';
      html += `<div class="geo-pgroup"><span>Boulders</span>${POINT_RECIPES.map(([id, name, desc]) => `<button type="button" class="geo-card${which === id ? ' on' : ''}" data-recipe="${id}" title="${esc(desc)}"><b>${esc(name)}</b><small>${esc(desc)}</small></button>`).join('')}</div>`;
    }
    for (const [grp, list] of Object.entries(groups)) html += `<div class="geo-pgroup"><span>${esc(grp)}</span>${list.map((p) => `<button type="button" class="geo-card${p.id === t.preset && !(t.kind === 'point' && r.form === 'erratic') ? ' on' : ''}${p.fit === t.kind ? ' fit' : ''}" data-preset="${p.id}" title="${esc(p.desc)}"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small>${p.fit === t.kind ? `<i>suits a ${p.fit}</i>` : ''}</button>`).join('')}</div>`;
    Q('#geoPresets').innerHTML = html;
  }
  function rocksUI(t) {
    const rock = L.recipe(t.preset, t.settings).rock;
    Q('#geoRocks').innerHTML = L.LITHOLOGIES.map((l) => `<button type="button" role="radio" aria-checked="${l.id === rock}" class="geo-rock${l.id === rock ? ' on' : ''}" data-rock="${l.id}" title="${esc(l.name + ': ' + l.description)}">
      <span class="geo-sw" style="background:linear-gradient(135deg,${rgb(l.colors.b)} 0 35%,${rgb(l.colors.a)} 35% 70%,${rgb(l.colors.c)} 70%)"></span><span>${esc(l.name)}</span></button>`).join('');
  }
  function placeUI(t) {
    const r = L.recipe(t.preset, t.settings), deg = t.heading == null ? 0 : ((t.heading * 180 / Math.PI) % 360 + 360) % 360;
    Q('#geoPlace').innerHTML = `
      <label class="geo-row"><span>Name</span><input type="text" data-place="name" maxlength="80" value="${esc(t.name || '')}" placeholder="${esc((L.PRESET_INFO.find((p) => p.id === t.preset) || {}).name || '')}" /></label>
      <div class="geo-row"><span>Strike follows</span><span class="geo-seg">${[['world', 'Compass'], ['rock', 'The rock']].map(([v, l]) => `<button type="button" data-anchor="${v}" class="${t.anchor === v ? 'on' : ''}" title="${v === 'world' ? 'Strike and dip are compass bearings: beds line up across every piece and every exposure' : 'Strike turns with the rock when it is rotated'}">${l}</button>`).join('')}</span></div>
      ${row('scale', 'Scale', .2, 5, .05, '×', t.scale, null, 'place')}
      ${t.kind === 'point' ? row('heading', 'Heading', 0, 359, 1, '°', deg, null, 'place') : ''}
      <div class="geo-row"><span>Form</span><select data-key="form" aria-label="Form">${L.FORMS.map((f) => `<option value="${f}"${r.form === f ? ' selected' : ''}>${f === 'cliff' ? 'Cliff / escarpment' : f === 'outcrop' ? 'Outcrop' : 'Boulder / erratic'}</option>`).join('')}</select></div>
      <div class="geo-row"><span>Process</span><select data-key="process" aria-label="Erosion process">${L.PROCESSES.map((p, i) => `<option value="${i}"${r.process === i ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
      ${t.ex ? `<div class="geo-acts"><button type="button" class="geo-tog" data-act="seed" title="The same recipe from a new seed">${icon('refresh')}<span>New seed</span></button><button type="button" class="geo-tog" data-act="focus" title="Fly to it">${icon('search')}<span>Focus</span></button>
        <button type="button" class="geo-tog${t.visible ? ' on' : ''}" data-act="vis" title="Show or hide it">${icon(t.visible ? 'eye' : 'eyeOff')}<span>${t.visible ? 'Shown' : 'Hidden'}</span></button><button type="button" class="geo-tog geo-danger" data-act="delete" title="Delete it (Delete)">${icon('close')}<span>Delete</span></button></div>
        <p class="geo-note">Seed ${r.seed} · the rock is made again from its recipe, so it is the same wherever the project is opened.</p>` : ''}`;
  }
  function row(key, label, min, max, step, unit, value, changed, kind = 'key') {
    return `<label class="geo-row geo-slider${changed ? ' changed' : ''}"><span>${esc(label)}</span><input type="range" class="range" data-${kind}="${key}" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${esc(unit || '')}" aria-label="${esc(label)}" />
      <output>${fmt(value, step, unit || '')}</output>${changed ? `<button type="button" class="geo-reset" data-reset="${key}" title="Back to the preset's ${esc(fmt(changed.base, step, unit || ''))}" aria-label="Reset ${esc(label)}">•</button>` : '<i></i>'}</label>`;
  }
  function paramsUI(t) {
    const r = L.recipe(t.preset, t.settings), base = L.recipe(t.preset, {}); let html = '';
    for (const [id, title, spec] of SECTIONS) {
      const fields = L.SPECS[spec].filter((f) => !SKIP.has(f[0])); if (!fields.length) continue;
      const n = fields.filter((f) => f[0] in t.settings && Math.abs(r[f[0]] - base[f[0]]) > 1e-9).length;
      html += `<details class="geo-sec" data-sec="${id}"${ST.open_[id] ? ' open' : ''}><summary>${esc(title)}${n ? `<em>${n} changed</em>` : ''}</summary>` +
        fields.map(([k, label, min, max, step, unit]) => row(k, label, min, max, step, unit, r[k], k in t.settings && Math.abs(r[k] - base[k]) > 1e-9 ? { base: base[k] } : null)).join('') + '</details>';
    }
    Q('#geoParams').innerHTML = html;
  }
  function listUI() {
    const g = GEO(); if (!g) return; const box = Q('#geoList');
    if (!g.exposures.length) { box.innerHTML = '<p class="geo-note">None yet. Choose Point, Line or Polygon and draw on the terrain or on the plan.</p>'; return; }
    box.innerHTML = g.exposures.map((e) => { const s = G0().stateOf(e.id) || { state: 'none' }, info = L.PRESET_INFO.find((p) => p.id === e.preset), st = s.state === 'making' ? 'making…' : s.state === 'error' ? 'failed' : s.triangles ? (s.triangles / 1000).toFixed(0) + 'k tri' : '';
      return `<div class="geo-item${e.id === g.sel ? ' on' : ''}" data-id="${e.id}" role="button" tabindex="0" title="${esc(s.error || '')}">${icon(KIND_ICON[e.kind])}<span class="geo-iname">${esc(e.name || (info ? info.name : e.preset))}</span><small class="geo-ist ${s.state}">${esc(st)}</small>
        <button type="button" class="geo-ic" data-eye="${e.id}" aria-label="${e.visible ? 'Hide' : 'Show'}" title="${e.visible ? 'Hide' : 'Show'}">${icon(e.visible ? 'eye' : 'eyeOff')}</button></div>`; }).join('');
  }
  function statsUI() {
    const g = GEO(); if (!g) return; const s = g.stats, T = G0().tier;
    Q('#geoStats').textContent = `${g.exposures.length} exposure${g.exposures.length === 1 ? '' : 's'} · ${(s.tris / 1000).toFixed(0)}k triangles drawn · ${s.gpuMB.toFixed(1)} of ${Math.round(T.budget / 1048576)} MB on the GPU${s.jobs ? ' · ' + s.jobs + ' being made' : ''}${T.quality < 1 ? ' · phone quality' : ''}`;
  }
  /** Rebuild what depends on the target only when the target's shape changed; otherwise patch values in place (focus kept). */
  function render() {
    if (!ST.open || !G0()) return; const t = target(), sig = [t.ex ? t.ex.id : 'brush:' + t.kind, t.preset, JSON.stringify(t.settings), t.anchor, t.scale, t.heading, t.visible, t.name].join('|');
    headUI(); listUI(); statsUI();
    if (sig === ST.sig) return; ST.sig = sig;
    targetUI(t); presetsUI(t); rocksUI(t);
    const a = doc.activeElement, keep = a && panel.contains(a) && (a.dataset.key || a.dataset.place), scroll = Q('.geo-body').scrollTop;
    placeUI(t); paramsUI(t);
    if (keep) { const el = panel.querySelector(`[data-key="${keep}"],[data-place="${keep}"]`); if (el) el.focus(); } Q('.geo-body').scrollTop = scroll;
    if (window.OzoneStudio && OzoneStudio.editorHead) OzoneStudio.editorHead();
  }

  /* ================================================================ events */
  panel.addEventListener('click', (ev) => {
    const G = G0(); if (!G) return; const b = ev.target.closest('button,[data-id]'); if (!b || !panel.contains(b)) return;
    if (b.dataset.tool) { G.setTool(b.dataset.tool); if (['point', 'line', 'polygon'].includes(b.dataset.tool)) { ST.kind = b.dataset.tool; if (G.state.tool) G.select(null); } return; }
    if (b.dataset.kind) { ST.kind = b.dataset.kind; ST.sig = ''; render(); return; }
    if (b.dataset.preset) { const t = target(); commit({ preset: b.dataset.preset, settings: t.settings.seed != null ? { seed: t.settings.seed } : {} }); return; }
    if (b.dataset.recipe) { const t = target(); commit({ preset: 'granite', settings: { ...L.BOULDERS[b.dataset.recipe], ...(t.settings.seed != null ? { seed: t.settings.seed } : {}) } }); return; }
    if (b.dataset.rock != null) { setSetting('rock', +b.dataset.rock); return; }
    if (b.dataset.anchor) { commit({ anchor: b.dataset.anchor }); return; }
    if (b.dataset.reset) { resetSetting(b.dataset.reset); return; }
    if (b.dataset.eye) { ev.stopPropagation(); const e = G.state.exposures.find((x) => x.id === b.dataset.eye); if (e) G.update(e.id, { visible: !e.visible }); return; }
    if (b.dataset.id) { G.select(b.dataset.id === G.state.sel ? null : b.dataset.id); return; }
    const t = target(), act = b.dataset.act;
    if (act === 'undo') G.undo(); else if (act === 'redo') G.redo(); else if (act === 'finish') G.finish(); else if (act === 'cancel') G.cancel(); else if (act === 'stop') G.setTool(G.state.tool);
    else if (act === 'deselect') G.select(null); else if (act === 'seed' && t.ex) G.regenerate(t.ex.id); else if (act === 'focus' && t.ex) G.focus(t.ex.id);
    else if (act === 'vis' && t.ex) G.update(t.ex.id, { visible: !t.ex.visible }); else if (act === 'delete' && t.ex) G.remove(t.ex.id);
    else if (act === 'glb') G.exportGLB(G.state.sel ? [G.state.sel] : null); else if (act === 'recipes') G.exportRecipes(); else if (act === 'import') Q('#geoFile').click();
  });
  panel.addEventListener('keydown', (ev) => { const it = ev.target.closest('.geo-item'); if (it && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); it.click(); } });
  panel.addEventListener('toggle', (ev) => { const d = ev.target; if (d.classList && d.classList.contains('geo-sec')) ST.open_[d.dataset.sec] = d.open; }, true);
  // A slider shows its value as it moves and commits once, on release.
  panel.addEventListener('input', (ev) => { const i = ev.target; if (i.type !== 'range') return; const o = i.parentNode.querySelector('output'); if (o) o.textContent = fmt(+i.value, +i.step, i.dataset.unit || ''); });
  panel.addEventListener('change', (ev) => {
    const i = ev.target, G = G0(); if (!G) return;
    if (i.id === 'geoFile') { const f = i.files && i.files[0]; i.value = ''; if (f) G.importRecipes(f).catch((err) => window.showToast && showToast(err.message)); return; }
    if (i.dataset.key === 'form') { setSetting('form', i.value); return; }
    if (i.dataset.key) { setSetting(i.dataset.key, +i.value); return; }
    const p = i.dataset.place; if (!p) return;
    if (p === 'name') commit({ name: i.value.trim().slice(0, 80) }); else if (p === 'scale') commit({ scale: +i.value }); else if (p === 'heading') commit({ heading: +i.value * Math.PI / 180 });
  });
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'touchstart']) panel.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  Q('#geoClose').addEventListener('click', () => show(false));
  window.addEventListener('ozone-geology', (e) => { const r = e.detail && e.detail.reason; if (r === 'select' || r === 'tool') ST.sig = ''; render(); });

  let OS = null, tick = 0;
  function show(on) {
    ST.open = on == null ? !ST.open : !!on; doc.body.classList.toggle('geo-on', ST.open);
    if (OS) OS.showPane('geology', ST.open); else panel.hidden = !ST.open;
    clearInterval(tick); if (ST.open) { ST.sig = ''; render(); tick = setInterval(() => { headUI(); listUI(); statsUI(); }, 1000); }
    else { const G = G0(); if (G && G.state.tool && G.state.tool !== 'select') G.setTool(G.state.tool); }
  }

  /* ================================================================ the ribbon and Contents (studio.js builds them from these) */
  const X = (window.OzoneExt = window.OzoneExt || { tabs: [], toc: [] });
  X.tabs.push(({ fn, nav }) => {
    const G = () => G0(), gf = (label, ic, act, lit, title) => fn(label, ic, () => G() && act(G()), () => !!G() && !!lit(G().state), title), tool = (id, label, ic, tip) => gf(label, ic, (g) => { if (!ST.open) show(true); g.setTool(id); if (['point', 'line', 'polygon'].includes(id)) { ST.kind = id; if (g.state.tool) g.select(null); } render(); }, (s) => s.tool === id, tip);
    return { id: 'geology', label: 'Geology', sec: 'models', groups: [nav,
      { label: 'Studio', items: [fn('Studio', 'rock', () => show(), () => ST.open, 'The Geological Studio: bedrock outcrops, cliffs, escarpments, boulders and erratics from nine lithologies and thirteen scenarios, with their structure, strata and weathering')] },
      { label: 'Create', items: TOOLS.slice(0, 4).map(([id, label, ic, tip]) => tool(id, label, ic, tip)) },
      { label: 'Edit', items: [...TOOLS.slice(4).map(([id, label, ic, tip]) => tool(id, label, ic, tip)),
        gf('New seed', 'refresh', (g) => g.state.sel && g.regenerate(g.state.sel), () => false, 'Make the selected exposure again from a new seed'),
        gf('Delete', 'close', (g) => g.state.sel && g.remove(g.state.sel), () => false, 'Delete the selected exposure'),
        gf('Undo', 'reset', (g) => g.undo(), () => false, 'Undo the last geology change (Ctrl+Z)'), gf('Redo', 'chevR', (g) => g.redo(), () => false, 'Redo (Ctrl+Y)')] },
      { label: 'Output', items: [gf('Export .glb', 'cube', (g) => g.exportGLB(g.state.sel ? [g.state.sel] : null), () => false, 'The selected exposure, or every shown one, as a .glb anchored by longitude, latitude and elevation'),
        gf('Recipes', 'file', (g) => g.exportRecipes(), () => false, 'The recipes and their places as GeoJSON'), gf('Import', 'upload', () => { if (!ST.open) show(true); Q('#geoFile').click(); }, () => false, 'Add exposures from a recipes GeoJSON')] },
      { label: 'View', items: [gf('Show', 'eye', (g) => g.setVisible(!g.visible), (s) => s.visible, 'Show or hide all the geology'), gf('Focus', 'search', (g) => g.state.sel && g.focus(g.state.sel), () => false, 'Fly to the selected exposure')] }] };
  });
  X.toc.push(() => ({ id: 'geology', label: 'Geology', icon: 'rock', tab: 'models', group: true, none: () => 'None drawn. Geology ▸ Point, Line or Polygon.',
    items: () => (GEO() ? GEO().exposures : []).map((e) => { const info = L.PRESET_INFO.find((p) => p.id === e.preset);
      return { id: 'geo-' + e.id, label: e.name || (info ? info.name : e.preset), icon: e.kind === 'line' ? 'path' : 'rock',
        pick: () => { G0().select(e.id); setTimeout(() => show(true), 0); }, vis: { get: () => e.visible, set: (on) => G0().update(e.id, { visible: on }) },
        meta: () => { const s = G0().stateOf(e.id); return KIND_NAME[e.kind] + (s && s.state === 'making' ? ' · making…' : s && s.state === 'error' ? ' · failed' : ''); } }; }) }));

  /* ================================================================ wiring */
  window.GeologyStudio = { state: ST, isOpen: () => ST.open, open: () => show(true), close: () => show(false), toggle: () => show(), render };
  ($('app') || doc.body).append(panel);
  doc.addEventListener('DOMContentLoaded', () => {
    OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null;
    if (OS && OS.icon) { for (const s of panel.querySelectorAll('.geo-glyph')) s.outerHTML = OS.icon(s.dataset.i, 16); icon = (name) => OS.icon(name, 16); }
    if (OS) { panel.classList.add('geo-docked'); OS.addPane('geology', 'Geology', panel, () => { const t = target(); return { title: 'Geological Studio', sub: t.ex ? (t.ex.name || (L.PRESET_INFO.find((p) => p.id === t.ex.preset) || {}).name || '') : 'Next ' + t.kind, icon: 'rock' }; }); }
    else panel.classList.add('geo-float');
  });
})();
