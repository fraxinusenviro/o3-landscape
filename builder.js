/* OZONE — the build toolbar (classic script after toolbar.js; shares the explorer's globals).
 *
 * One toolbar for designing a landscape by hand, docked along the bottom of the view: out by itself in a BLANK project, with
 * the brush (B), and from the Models tab in the others. It has three tools, and what it shows follows the one in hand:
 *
 *   BIOMES    the biome brush (paint.js) — the biome from a DROPDOWN, with the brush's size, hardness and shape, density,
 *             stand age and edges; undo, redo, fill and clear
 *   GRASS     the same brush, painting a dense cover of grass (grass.js): the type, density, natural edges; how much of it
 *             is shown, its height and detail; undo, redo, fill and clear (T)
 *   SCATTER   the same brush, dropping MODELS as it is dragged: the chosen model or a mix of its group, so many per 100 m²,
 *             thinner toward a soft edge; or drop a number round the middle of the view, or seed them over the whole site
 *   PLACE     click (or tap) the ground to place the chosen model
 *   UNDO · CLEAR act on what the tool in hand makes: paint for BIOMES, grass for GRASS, placed models for the other two.
 *
 * Under the tools, for SCATTER and PLACE, the MODEL PICKER: a group dropdown (stones, deadwood, ground plants, shrubs, trees,
 * scanned plants, the wacky library, your imported models) and that group's items as rendered thumbnails; choosing one shows
 * it larger, with its size.
 *
 * Every control drives the same state the Models tab and the brush have, so they cannot disagree. Thumbnails are drawn by
 * the renderer itself (renderThumbnail in app.js, WackyLibrary.thumbnail), lit as the scene is, as each model arrives. */
(function () {
  const $b = (id) => document.getElementById(id);
  const ICON = {
    brush: '<path d="M15 3l6 6-8.5 8.5-6-6z"/><path d="M6.5 11.5L3 15c-1 2 0 5 0 6 2 0 4 0 6-1l3.5-3.5"/>',
    place: '<path d="M12 21s-6-6.2-6-11a6 6 0 0112 0c0 4.8-6 11-6 11z"/><path d="M12 7v6M9 10h6"/>',
    grass: '<path d="M4 21c.5-4 .2-8-1.5-12M8 21c0-5 1.5-9 5-12M12 21c0-6-.8-10-3-14M15.5 21c.3-4 1.8-7 5-9M19 21c-.4-3-1.6-5.5-4-7.5"/>',
    scatter: '<circle cx="6" cy="7" r="1.6"/><circle cx="15" cy="5" r="1.6"/><circle cx="11" cy="12" r="1.6"/><circle cx="18" cy="13" r="1.6"/><circle cx="7" cy="17" r="1.6"/><circle cx="15" cy="19" r="1.6"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
    clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    hide: '<path d="M6 9l6 6 6-6"/>',
    select: '<path d="M5 3l14 8-6 2-2 6z"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const dock = document.createElement('div'); dock.id = 'buildDock'; dock.className = 'build-dock panel'; dock.hidden = true; dock.setAttribute('role', 'toolbar'); dock.setAttribute('aria-label', 'Build tools');
  dock.innerHTML = `
    <div class="bd-main">
      <div class="bd-tools">
        <button type="button" class="bd-tool" id="bdSelect" title="Select placed objects: click one, drag it to move it, drag empty terrain for a box; G move, R turn, K resize">${svg('select')}<span>SELECT</span></button>
        <button type="button" class="bd-tool" id="bdBrush" title="Paint biomes onto the terrain with the brush (B)">${svg('brush')}<span>BIOMES</span></button>
        <button type="button" class="bd-tool" id="bdGrass" title="Paint a dense cover of grass with the brush: lawn, meadow, sedge, hair-grass, dune (T)">${svg('grass')}<span>GRASS</span></button>
        <button type="button" class="bd-tool" id="bdSpray" title="Scatter models with the brush: drag on the terrain">${svg('scatter')}<span>SCATTER</span></button>
        <button type="button" class="bd-tool" id="bdPlace" title="Click or tap the terrain to place the chosen model">${svg('place')}<span>PLACE</span></button>
        <i class="bd-sep"></i>
        <button type="button" class="bd-tool bd-quiet" id="bdUndo" title="Undo: the last brush stroke, or the last model placed">${svg('undo')}<span>UNDO</span></button>
        <button type="button" class="bd-tool bd-quiet" id="bdClear" title="Clear: all the paint, or every model placed">${svg('clear')}<span>CLEAR</span></button>
      </div>
      <div class="bd-opts" id="bdOpts">
        <div class="bb-bar" id="bdScatterBar" role="group" aria-label="Scatter">
          <label class="bb-f" title="How many models the brush drops on each 100 m² it covers"><span>AMOUNT</span><input id="bdAmount" class="range" type="range" min="0.2" max="20" step="0.2" /><output id="bdAmountValue"></output></label>
          <div class="bb-f bb-checks"><label title="Scatter a mix of every model in the group shown, not just the chosen one"><input id="bdMix" type="checkbox" /> Mix the whole group</label></div>
          <div class="bb-f" title="Without the brush: drop this many round the middle of the view, or spread them over the whole square"><span>ALL AT ONCE</span><div class="bb-row"><input id="bdCount" type="number" min="1" max="500" value="20" aria-label="How many" /><button type="button" class="hstyle-button" id="bdScatter" title="Drop them round the middle of the view">DROP</button><button type="button" class="hstyle-button" id="bdSeed" title="Spread them over the whole square, off open water and very steep ground">SEED SITE</button></div></div>
        </div>
      </div>
      <small class="bb-hint" id="bdHint"></small>
      <button type="button" class="bd-hide" id="bdHide" title="Hide the build toolbar (Models tab ▸ Build tools brings it back)" aria-label="Hide the build toolbar">${svg('hide')}</button>
    </div>
    <div class="bd-models" id="bdModels">
      <div class="bd-preview"><div class="bd-big"><img id="bdBig" alt="" /><small id="bdBigWait">preview</small></div>
        <div class="bd-props"><b id="bdName">—</b>
          <label title="Size of the model placed or scattered">Size <input id="bdSize" class="range" type="range" min="0.25" max="4" step="0.05" value="1" /><output id="bdSizeValue">1.00×</output></label>
          <label title="Which models the strip shows (and which Mix scatters)">Group <select id="bdGroup" aria-label="Model group"></select></label>
          <small id="bdPlaced"></small></div></div>
      <div class="bd-strip" id="bdStrip" role="listbox" aria-label="Models"></div>
    </div>`;
  document.getElementById('app').append(dock);
  // The brush's own controls (paint.js made them) live in the dock, ahead of the scatter options.
  { const brush = $b('brushTools'); if (brush) $b('bdOpts').prepend(brush); }
  const thumbs = new Map(); let big = { key: null, url: null }, group = null, autoShown = false;
  const isWacky = (key) => key.startsWith('wk:'), thumbOf = (key, px) => (isWacky(key) ? WackyLibrary.thumbnail(key, px) : key.startsWith('st:') ? OzoneStructures.thumbnail(key, px) : key.startsWith('def:') ? null : renderThumbnail(key, px));
  // Every model there is, as the Models tab lists them: [group label, [[label, item key, nominal size, select value]…]…]
  function items() {
    const out = []; LIBRARY.forEach(([g, list], gi) => out.push([g, list.map((e, i) => [e[0], e[1], e[2], gi + '.' + i])]));
    if (window.WackyLibrary) for (const [g, list] of WackyLibrary.groups()) out.push([g, list.map((e) => [e[0], e[1], 1, e[1]])]);
    if (window.OzoneStructures && OzoneStructures.groups) for (const [g, list] of OzoneStructures.groups()) out.push([g, list.map((e) => [e[0], e[1], 1, e[1]])]); // structures.js: real size at 1×
    if (IMPORTED.length) out.push(['Your models', IMPORTED.map((m) => [m.name, m.id, m.height, m.id])]);
    const defs = window.OzoneScene && OzoneScene.arm && window.OzoneAssetsUI && OzoneAssetsUI.definitions ? OzoneAssetsUI.definitions().filter((d) => OzoneScene.placeable('def:' + d.id)) : []; // the Asset Library's saved plants: placed through the vegetation engine (sceneobjects.js)
    if (defs.length) out.push(['Your definitions', defs.map((d) => [d.name, 'def:' + d.id, 1, 'def:' + d.id])]);
    return out;
  }
  const groupOf = (val) => { for (const [g, list] of items()) if (list.some((e) => e[3] === val)) return g; return null; };
  const shown = () => { const all = items(); return all.find(([g]) => g === group) || all[0]; };
  function renderStrip() {
    const all = items(), cur = $b('modelItem').value, sel = $b('bdGroup'); if (!all.some(([g]) => g === group)) group = groupOf(cur) || all[0][0];
    sel.textContent = ''; for (const [g, list] of all) { const o = document.createElement('option'); o.value = g; o.textContent = g + ' (' + list.length + ')'; sel.append(o); } sel.value = group;
    const strip = $b('bdStrip'); strip.textContent = '';
    for (const [label, key, , val] of shown()[1]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'bd-item' + (val === cur ? ' on' : ''); b.dataset.val = val; b.dataset.key = key; b.title = label; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', val === cur ? 'true' : 'false');
      const im = document.createElement('img'); im.alt = ''; if (thumbs.get(key)) im.src = thumbs.get(key); else if (key.startsWith('glb:')) b.classList.add('glb');
      const t = document.createElement('span'); t.textContent = label; b.append(im, t);
      b.addEventListener('click', () => choose(val)); strip.append(b);
    }
  }
  function markChosen() { const v = (window.OzoneScene && OzoneScene.armed && OzoneScene.armed()) || $b('modelItem').value; for (const b of $b('bdStrip').querySelectorAll('.bd-item')) { const on = b.dataset.val === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); } }
  // Choosing a model takes up PLACE, unless the scatter brush is already in hand.
  function choose(val) {
    if (val.startsWith('def:')) { const R = OzoneScene.arm(val); if (R) { $b('bdName').textContent = R.label; $b('bdBig').removeAttribute('src'); big = { key: val, url: null }; $b('bdBigWait').textContent = 'your definition'; } markChosen(); return; }
    const sel = $b('modelItem'); sel.value = val; sel.dispatchEvent(new Event('change', { bubbles: true })); markChosen(); showChosen();
    if (tool() !== 'scatter' && tool() !== 'place' && window.TerrainExplorer && TerrainExplorer.setTool) TerrainExplorer.setTool('place');
  }
  function chosen() { const v = (window.OzoneScene && OzoneScene.armed && OzoneScene.armed()) || $b('modelItem').value; for (const [, list] of items()) for (const e of list) if (e[3] === v) return e; return null; }
  function showChosen() {
    const e = chosen(); $b('bdName').textContent = e ? e[0] : '—'; if (!e) return;
    if (big.key !== e[1]) { big = { key: e[1], url: null }; $b('bdBig').removeAttribute('src'); }
    if (!big.url && !e[1].startsWith('glb:')) { big.url = thumbOf(e[1], 176); if (big.url) $b('bdBig').src = big.url; }
    $b('bdBigWait').textContent = big.url ? '' : e[1].startsWith('glb:') ? 'your model' : e[1].startsWith('def:') ? 'your definition' : 'preview arriving…';
  }
  // Thumbnails are drawn a few per tick as their models arrive (trees and ferns are grown in workers after start-up).
  function fillThumbs() {
    if (dock.hidden || $b('bdModels').hidden) return; let made = 0;
    for (const b of $b('bdStrip').querySelectorAll('.bd-item')) {
      const key = b.dataset.key; if (key.startsWith('glb:') || key.startsWith('def:') || thumbs.get(key)) continue;
      const url = thumbOf(key, 72); if (!url) continue; thumbs.set(key, url); b.querySelector('img').src = url; if (++made >= (isWacky(key) ? 10 : 4)) break;
    }
    if (!big.url) showChosen();
  }
  // What a scatter stroke drops next (paint.js asks): the chosen model, or with Mix one of the group shown, at the chosen size.
  window.builderScatterItem = function () {
    if (!$b('bdMix').checked) return undefined; const list = shown()[1]; if (!list.length) return undefined;
    const e = list[Math.floor(Math.random() * list.length)], sz = +$b('modelSize').value || 1; return { item: e[1], scale: (e[1].includes(':') ? 1 : e[2]) * sz * (0.85 + Math.random() * 0.3) };
  };
  const tool = () => (typeof PAINT !== 'undefined' && PAINT.active ? (PAINT.tool === 'scatter' ? 'scatter' : PAINT.tool === 'grass' ? 'grass' : 'biome') : $b('placeToggle').checked ? 'place' : window.OzoneScene && OzoneScene.tool && OzoneScene.tool() === 'select' ? 'select' : null);
  function sync() {
    if (dock.hidden) return; const t = tool();
    dock.classList.toggle('driving', S.mode === 'drive'); dock.dataset.tool = t || '';
    $b('bdBrush').classList.toggle('on', t === 'biome'); $b('bdGrass').classList.toggle('on', t === 'grass'); $b('bdSpray').classList.toggle('on', t === 'scatter'); $b('bdPlace').classList.toggle('on', t === 'place'); $b('bdSelect').classList.toggle('on', t === 'select'); $b('bdSelect').hidden = !(window.OzoneScene && OzoneScene.toolSet);
    for (const [id, on] of [['bdSelect', t === 'select'], ['bdBrush', t === 'biome'], ['bdGrass', t === 'grass'], ['bdSpray', t === 'scatter'], ['bdPlace', t === 'place']]) $b(id).setAttribute('aria-pressed', on ? 'true' : 'false');
    $b('bdScatterBar').hidden = t !== 'scatter'; $b('bdOpts').hidden = t !== 'biome' && t !== 'scatter' && t !== 'grass' && t !== 'select'; { const sb = $b('ozsSelectBar'); if (sb) sb.hidden = t !== 'select'; } const models = t !== 'biome' && t !== 'grass'; if ($b('bdModels').hidden === models) { $b('bdModels').hidden = !models; if (models) { renderStrip(); showChosen(); } }
    $b('bdHint').textContent = t === 'select' ? 'Click an object to select it; drag it to move it; drag empty terrain for a box. Right-drag turns the view.' : t === 'place' ? 'Click the terrain to place the chosen model.' : t === 'biome' ? 'Drag on the terrain or the plan view to paint.' : t === 'grass' ? 'Drag on the terrain or the plan view to paint grass.' : t === 'scatter' ? (window.OzoneScene && OzoneScene.erasing() ? 'Drag on the terrain to erase placed objects.' : 'Drag on the terrain to scatter the chosen model.') : 'Pick a tool: SELECT what is placed, paint BIOMES or GRASS, SCATTER models with the brush, or PLACE them one at a time.'; $b('bdHint').hidden = !$b('bdHint').textContent;
    $b('bdPlaced').textContent = S.placed.length ? S.placed.length.toLocaleString() + ' placed' : 'none placed yet';
    const gs = t === 'grass' && window.GrassPaint ? GrassPaint.state : null;
    $b('bdUndo').disabled = gs ? !gs.undo.length : t === 'biome' ? !PAINT.undo.length : window.OzoneScene ? !OzoneScene.canUndo() : !S.placed.length; $b('bdClear').disabled = gs ? !gs.cells : t === 'biome' ? !PAINT.cells : !S.placed.length;
  }
  const mirror = (from, to, ev = 'input') => { const a = $b(from), b = $b(to); a.addEventListener(ev, () => { b.value = a.value; b.dispatchEvent(new Event(ev, { bubbles: true })); if (a.type === 'range') setRangeBackground(a); }); };
  mirror('bdSize', 'modelSize'); mirror('bdCount', 'scatterCount', 'change');
  $b('modelSize').addEventListener('input', () => { const a = $b('bdSize'); a.value = $b('modelSize').value; setRangeBackground(a); $b('bdSizeValue').textContent = (+a.value).toFixed(2) + '×'; });
  $b('bdSize').addEventListener('input', () => { $b('bdSizeValue').textContent = (+$b('bdSize').value).toFixed(2) + '×'; });
  $b('modelItem').addEventListener('change', () => { const g = groupOf($b('modelItem').value); if (g && g !== group) { group = g; if (!dock.hidden) renderStrip(); } markChosen(); showChosen(); });
  $b('bdGroup').addEventListener('change', (e) => { group = e.target.value; e.target.blur(); renderStrip(); const list = shown()[1]; if (list.length && !list[0][3].startsWith('def:') && !list.some((q) => q[3] === $b('modelItem').value)) { const sel = $b('modelItem'); sel.value = list[0][3]; sel.dispatchEvent(new Event('change', { bubbles: true })); } });
  const setAmount = (v) => { PAINT.amount = clamp(+v || 3, 0.2, 20); const a = $b('bdAmount'); a.value = PAINT.amount; setRangeBackground(a); $b('bdAmountValue').textContent = (PAINT.amount < 10 ? PAINT.amount.toFixed(1) : Math.round(PAINT.amount)) + ' / 100 m²'; };
  $b('bdAmount').addEventListener('input', (e) => setAmount(e.target.value));
  $b('bdBrush').addEventListener('click', () => { TerrainExplorer.setTool('paint'); sync(); });
  $b('bdGrass').addEventListener('click', () => { TerrainExplorer.setTool('grass'); sync(); });
  $b('bdSpray').addEventListener('click', () => { TerrainExplorer.setTool('scatter'); sync(); });
  $b('bdPlace').addEventListener('click', () => { TerrainExplorer.setTool('place'); sync(); });
  $b('bdSelect').addEventListener('click', () => { TerrainExplorer.setTool('select'); sync(); });
  // All at once: round the middle of the view (the Models tab's own Scatter), or over the whole square.
  const count = () => { const n = clamp(Math.round(+$b('bdCount').value || 20), 1, 500); $b('bdCount').value = n; $b('scatterCount').value = n; return n; };
  function allAtOnce(site) {
    const n = count(), from = S.placed.length, c = groundAt(0, 0) || [S.camera.x, S.camera.z], R = clamp(25 * Math.sqrt(n / 20), 8, 120); let made = 0;
    for (let tries = 0; made < n && tries < n * 12; tries++) {
      let x, z; if (site) { x = (Math.random() - 0.5) * S.width * 0.96; z = (Math.random() - 0.5) * S.depth * 0.96; if ((typeof waterDepthAt === 'function' && waterDepthAt(x, z) > 0.05) || normalAt(x, z)[1] < 0.8) continue; }
      else { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R; x = clamp(c[0] + Math.cos(a) * r, -S.width * 0.48, S.width * 0.48); z = clamp(c[1] + Math.sin(a) * r, -S.depth * 0.48, S.depth * 0.48); }
      placeItem(x, z, true, builderScatterItem()); made++; }
    if (made) PAINT.drops.push({ from, to: S.placed.length }); afterPlacing(); sync();
    showToast(made + (site ? ' spread over the whole square' : ' scattered within ' + Math.round(R) + ' m of the view centre'));
  }
  $b('bdScatter').addEventListener('click', () => allAtOnce(false));
  $b('bdSeed').addEventListener('click', () => allAtOnce(true));
  $b('bdUndo').addEventListener('click', () => { if (tool() === 'biome') $b('bpUndo').click(); else if (tool() === 'grass') GrassPaint.undo(); else PaintBiomes.undoDrop(); sync(); });
  $b('bdClear').addEventListener('click', () => {
    if (tool() === 'grass') { if (GrassPaint.state.cells && confirm('Remove all the painted grass on this terrain?')) GrassPaint.clear(); }
    else if (tool() === 'biome') { if (PAINT.cells && confirm('Remove all the biome paint on this terrain?')) $b('bpClear').click(); }
    else if (S.placed.length && confirm('Remove all ' + S.placed.length + ' placed models?')) { PAINT.drops.length = 0; $b('clearPlaced').click(); }
    sync(); });
  $b('bdHide').addEventListener('click', () => builderShow(false));
  dock.addEventListener('pointerdown', (e) => e.stopPropagation());
  // The model list changes when the plant library loads or a model is imported: fillModelList rebuilds the select.
  new MutationObserver(() => { if (!dock.hidden) { renderStrip(); showChosen(); } }).observe($b('modelItem'), { childList: true });
  window.addEventListener('ozone-assets', () => { if (!dock.hidden && !$b('bdModels').hidden) renderStrip(); }); // a definition saved or a model imported in the Asset Library: its group appears
  window.addEventListener('ozone-atlas', () => { for (const k of [...thumbs.keys()]) if (!isWacky(k)) thumbs.delete(k); if (!isWacky(big.key || '')) big.url = null; if (!dock.hidden) renderStrip(); });
  // The brush brings the toolbar out with it, and takes it away again if that is all it was out for.
  window.addEventListener('ozone-brush', () => {
    if (PAINT.active && dock.hidden) { builderShow(true); autoShown = true; }
    else if (!PAINT.active && autoShown) setTimeout(() => { if (!tool() && autoShown && S.projectMode !== 'blank') builderShow(false); }, 0);
    sync(); });
  window.addEventListener('ozone-placed', sync);
  window.builderShow = function (on) {
    dock.hidden = !on; autoShown = false; document.body.classList.toggle('building', !!on); const t = $b('buildToolsToggle'); if (t) t.checked = !!on;
    if (on) { $b('bdModels').hidden = true; const a = $b('bdSize'); a.value = $b('modelSize').value; setRangeBackground(a); $b('bdSizeValue').textContent = (+a.value).toFixed(2) + '×'; $b('bdCount').value = $b('scatterCount').value; setAmount(PAINT.amount); sync(); }
  };
  $b('buildToolsToggle')?.addEventListener('change', (e) => builderShow(e.target.checked));
  setInterval(() => { sync(); fillThumbs(); }, 500);
})();
