/* OZONE LANDSCAPE — one tree's own form, in the Scene Editor's inspector (scenetree.js). Loaded after sceneeditor.js.
 *
 * The Vegetation Lab's Shape tab for the tree selected in the scene: its seed (and Randomise), growth stage, growth form, and the
 * species' structure rows — Trunk, Crown, Branches, Wood, Foliage, Variation — from the same schema (veg/trees.js schemaFor,
 * grouped as veglab.js groupFields groups them), each a row that opens to its sliders, and Reset to the preset.
 *
 * AN EDIT IS THAT TREE'S ALONE. A tree of the vegetation engine is a record of its edit store (veg/engine.js EditStore `added`):
 * { species, stage, form, seed, params, height, … }. Its parameters are written on the record, and the engine grows it as a
 * prototype of its own (protoKey hashes the params), built off the main thread by the shared worker pool (app.js VEGPOOL) and
 * drawn at hero detail when near (herotrees.js: a hand-placed tree of the engine is eligible) — the other trees of the species
 * keep theirs. A tree placed as a Models-list model (a `tree:` asset drawn by the forest's groups) becomes such a record at its
 * first edit, where it stands, at its size and turn. Several trees selected take the same edit. Rebuilds wait for a pause in the
 * dragging; each edit is one step of the editor's Undo (sceneobjects.js begin/commit compares the records before and after).
 * The records are the project's (project.js LEGACY plants): saved with it and back on reopening.
 * The pure part (OzoneSceneTreeCore) is tested in test/scenetree.test.js. */
(function (root, factory) {
  const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneSceneTreeCore = M;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const getPath = (o, key) => key.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setPath(o, key, v) { const ks = key.split('.'); let c = o; for (let i = 0; i < ks.length - 1; i++) { if (c[ks[i]] == null || typeof c[ks[i]] !== 'object') c[ks[i]] = {}; c = c[ks[i]]; } c[ks[ks.length - 1]] = v; return o; }
  function delPath(o, key) { const ks = key.split('.'), stack = [o]; let c = o; for (let i = 0; i < ks.length - 1; i++) { c = c && c[ks[i]]; if (!c || typeof c !== 'object') return o; stack.push(c); } delete c[ks[ks.length - 1]];
    for (let i = ks.length - 2; i >= 0; i--) { const parent = stack[i], k = ks[i]; if (parent[k] && typeof parent[k] === 'object' && !Object.keys(parent[k]).length) delete parent[k]; else break; } return o; }
  /** A record's form, as the engine grows it. */
  const formOf = (r) => ({ species: r.species, stage: r.stage || 'mature', form: r.form || 'forest', seed: r.seed != null ? r.seed >>> 0 : 7, params: r.params && typeof r.params === 'object' ? r.params : {} });
  /** Set one parameter on the record (its own copy of params). heightM is also the tree's drawn height. → the record. */
  function setParam(r, key, v) { const p = JSON.parse(JSON.stringify(r.params || {})); setPath(p, key, v); r.params = p; if (key === 'heightM' && Number.isFinite(+v) && +v > 0) r.height = +v; return r; }
  function clearParams(r) { delete r.params; return r; }
  const changedCount = (fields, params) => (fields || []).filter((f) => getPath(params || {}, f.key) !== undefined).length;
  /** The record as a Vegetation Lab preset (vegapp.js presetIn reads it; an Asset Library definition keeps it). */
  const presetOf = (r) => { const f = formOf(r); return { generator: 'HRDEM Procedural Vegetation Engine', kind: 'tree', species: f.species, stage: f.stage, form: f.form, seed: f.seed, overrides: JSON.parse(JSON.stringify(f.params)) }; };
  /** What a preset (back from the Lab) changes on a record. */
  function fromPreset(r, j) {
    if (!j || !j.species) return r; r.species = j.species; r.stage = j.stage || 'mature'; if (j.form && j.form !== 'forest') r.form = j.form; else delete r.form; if (j.seed != null) r.seed = j.seed >>> 0;
    const ov = j.overrides && typeof j.overrides === 'object' ? JSON.parse(JSON.stringify(j.overrides)) : {}; if (Object.keys(ov).length) r.params = ov; else delete r.params; if (ov.heightM > 0) r.height = +ov.heightM; return r;
  }
  /** Another seed, never the same one. */
  const reseed = (s, rand) => { let n; do n = 1 + Math.floor((rand ? rand() : Math.random()) * 99991); while (n === s); return n; };
  return { getPath, setPath, delPath, formOf, setParam, clearParams, changedCount, presetOf, fromPreset, reseed };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.OzoneSceneTreeCore && window.OzoneSceneEditor && !document.documentElement.dataset.kiosk && !window.OZONE_GAME) (function () {
  'use strict';
  const C = window.OzoneSceneTreeCore, SO = () => window.OzoneScene || null, VT = () => window.VegTrees || null, VL = () => window.OzoneVegLab || null, AUI = () => window.OzoneAssetsUI || null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = (m) => (typeof showToast === 'function' ? showToast(m) : console.log(m));
  const store = () => (window.VegApp && VegApp.edits ? VegApp.edits() : null);
  const STAGE_NAME = { sapling: 'Sapling', juvenile: 'Young', mature: 'Mature', senescent: 'Old' };
  const T = { box: null, ids: [], map: new Map(), txn: false, open: new Set(['Crown']), redrawT: 0, sig: '' };

  /* ---------------------------------------------------------------- which trees are selected, and their records */
  const isTree = (sp) => !!(sp && VT() && VT().presetOf(sp));
  function entryOf(id) {
    const so = SO(); id = T.map.get(id) || id; const it = so && so.get(id); if (!it) return null;
    if (it.source === 'veg') { const E = store(), rec = E && (E.data.added || []).find((r) => r.id === id); return rec && isTree(rec.species) ? { id, veg: true, rec, label: it.label } : null; }
    const pr = S.placed.find((r) => r.id === id), V = typeof VEG_FOREST !== 'undefined' && pr ? VEG_FOREST[pr.item] : null; return V && isTree(V.veg) ? { id, veg: false, rec: pr, species: V.veg, label: it.label } : null;
  }
  const trees = (ids) => (ids || []).map(entryOf).filter(Boolean);
  // A Models-list tree becomes a record of the engine's own, where it stands: its first edit is its own variant.
  function ownRecord(e) {
    if (e.veg) return e.rec; const E = store(); if (!E) return null; const r = e.rec, i = S.placed.indexOf(r); if (i < 0) return null;
    const seed = 1 + (Math.abs([...String(r.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 99991);
    const id = E.add({ species: e.species, stage: 'mature', seed, x: r.x, z: r.z, height: r.scale || 12, yaw: r.yaw || 0, c1: r.c1 != null ? r.c1 : Math.random(), c2: r.c2 != null ? r.c2 : Math.random(), lean: 0, ...(r.name ? { name: r.name } : {}), ...(r.hidden ? { hidden: true } : {}) });
    S.placed.splice(i, 1); T.map.set(r.id, id); T.placedGone = true; return E.data.added.find((x) => x.id === id);
  }

  /* ---------------------------------------------------------------- an edit: one step, drawn again once the dragging pauses */
  function edit(fn, label, final) {
    const so = SO(), list = trees(T.ids); if (!so || !list.length) return;
    if (!T.txn) { so.begin(); T.txn = true; T.label = label; }
    for (const e of list) { const r = ownRecord(e); if (r) fn(r); }
    const E = store(); if (E) E.save(); clearTimeout(T.redrawT); T.redrawT = setTimeout(redraw, final ? 0 : 260);
    if (final) done();
  }
  function done() {
    const so = SO(); if (!T.txn || !so) return; T.txn = false; so.commit(T.label || 'Tree'); clearTimeout(T.redrawT); redraw();
    if (T.map.size) { const ids = so.selection().map((id) => T.map.get(id) || id); T.map.clear(); so.select(ids); }
  }
  function redraw() {
    if (T.placedGone && typeof afterPlacing === 'function') { T.placedGone = false; afterPlacing(); }
    if (window.VegApp && VegApp.refreshEdits) VegApp.refreshEdits(); window.dispatchEvent(new CustomEvent('ozone-scene', { detail: 'change' })); syncSummaries();
  }

  /* ---------------------------------------------------------------- the rows */
  function render(box, ids) {
    T.box = box; T.ids = ids || []; const list = trees(T.ids); if (!list.length) { box.innerHTML = ''; box.hidden = true; return; } box.hidden = false;
    const V = VT(), L = VL(), e0 = list[0], f0 = C.formOf(e0.veg ? e0.rec : { species: e0.species }), sp = f0.species, preset = V.presetOf(sp), schema = V.schemaFor(sp), groups = L ? L.groupFields(schema) : [['Shape', schema]];
    let P; try { P = V.resolveTreeParams(sp, { stage: f0.stage, seed: f0.seed, form: f0.form, params: f0.params }); } catch (err) { box.innerHTML = ''; return; }
    const n = list.length, same = list.filter((e) => (e.veg ? e.rec.species : e.species) === sp).length, others = countSpecies(sp) - n;
    const fmt = (f, v) => (L && L.fmtValue ? L.fmtValue(f, v) : (+v).toFixed(2));
    box.innerHTML = `<div class="ozse-tp-h"><b>${n > 1 ? n + ' TREES' : 'THIS TREE'}</b><small>${n > 1 ? 'an edit goes to every one selected' + (same < n ? ' (the rows are ' + esc(V.speciesMeta ? (V.speciesMeta(sp) || {}).name || sp : sp) + '’s)' : '') : others > 0 ? 'its own variant: the ' + others + ' other' + (others === 1 ? '' : 's') + ' of its kind are not changed' : 'its own variant'}${e0.veg ? '' : ' · becomes a tree of its own at the first edit'}</small></div>
      <div class="ozse-tp-shape">
        <label>Seed<div class="ozse-var"><input type="number" data-tp="seed" min="1" step="1" value="${f0.seed}" aria-label="Seed" /><button type="button" data-td="seed" title="Randomise: another tree of the same kind" aria-label="Randomise">${DICE}</button></div></label>
        <label>Growth stage<select data-tp="stage">${V.STAGES.map((s) => `<option value="${s}"${s === f0.stage ? ' selected' : ''}>${STAGE_NAME[s] || s}</option>`).join('')}</select></label>
        <label class="wide">Growth form<select data-tp="form">${V.formsFor(preset.type).map((k) => `<option value="${k}"${k === f0.form ? ' selected' : ''}>${esc((V.GROWTH_FORMS[k] || {}).name || k)}</option>`).join('')}</select></label>
      </div>
      <div class="ozse-tp-rows">${groups.map(([g, fs]) => `<details class="ozse-tp-row" data-group="${esc(g)}"${T.open.has(g) ? ' open' : ''}><summary><b>${esc(g)}</b><span class="ozse-tp-sum" data-sum="${esc(g)}"></span></summary>${fs.map((f) => { const v = C.getPath(P, f.key), val = typeof v === 'number' ? v : f.min;
        return `<label class="ozse-tp-s"><span>${esc(f.label)}<output data-out="${esc(f.key)}">${fmt(f, val)}</output></span><input type="range" data-param="${esc(f.key)}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" aria-label="${esc(f.label)}" /></label>`; }).join('')}</details>`).join('')}</div>
      <div class="ozse-tp-acts"><button type="button" class="ozh-btn ghost" data-td="reset"${Object.keys(f0.params).length || f0.form !== 'forest' || f0.stage !== 'mature' ? '' : ' disabled'}>Reset to preset</button><button type="button" class="ozh-btn ghost" data-td="all"${others > 0 ? '' : ' disabled'} title="Give every other ${esc(e0.label)} in the scene this stage, form and parameters (each keeps its own seed)">Apply to all ${others > 0 ? '(' + (others + n) + ')' : ''}</button><button type="button" class="ozh-btn ghost" data-td="def" title="Keep this form in the Asset Library as a plant definition">Save as definition</button></div>`;
    T.sig = sp; syncSummaries();
  }
  const DICE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/></svg>';
  function syncSummaries() {
    const box = T.box, L = VL(), V = VT(); if (!box || box.hidden || !V) return; const list = trees(T.ids); if (!list.length) return; const e0 = list[0], f = C.formOf(e0.veg ? e0.rec : { species: e0.species });
    let P; try { P = V.resolveTreeParams(f.species, { stage: f.stage, seed: f.seed, form: f.form, params: f.params }); } catch (err) { return; }
    for (const [g, fs] of L ? L.groupFields(V.schemaFor(f.species)) : []) { const s = box.querySelector(`[data-sum="${CSS.escape(g)}"]`); if (!s) continue; const n = C.changedCount(fs, f.params);
      s.textContent = (L.groupSummary ? L.groupSummary(g, fs, (k) => C.getPath(P, k), null) : '') + (n ? ` · ${n} changed` : ''); s.classList.toggle('changed', n > 0); }
  }
  function countSpecies(sp) { const E = store(); let n = 0; if (E) for (const r of E.data.added || []) if (r.species === sp) n++; if (typeof VEG_FOREST !== 'undefined') for (const r of S.placed) { const V = VEG_FOREST[r.item]; if (V && V.veg === sp) n++; } return n; }

  /* ---------------------------------------------------------------- the controls */
  function onInput(e, final) {
    const t = e.target, L = VL(), V = VT();
    if (t.dataset.param) { const key = t.dataset.param, v = +t.value, f = V.schemaFor(T.sig || 'rspruce').find((x) => x.key === key); const o = T.box.querySelector(`[data-out="${CSS.escape(key)}"]`); if (o && f) o.textContent = L && L.fmtValue ? L.fmtValue(f, v) : v;
      edit((r) => C.setParam(r, key, v), (f ? f.label : 'Tree') + ' (tree)', final); return; }
    if (!final) return; const k = t.dataset.tp; if (!k) return;
    if (k === 'seed' && +t.value > 0) edit((r) => { r.seed = +t.value >>> 0; }, 'Tree seed', true);
    else if (k === 'stage') edit((r) => { r.stage = t.value; }, 'Growth stage', true);
    else if (k === 'form') edit((r) => { if (t.value === 'forest') delete r.form; else r.form = t.value; }, 'Growth form', true);
  }
  async function onClick(e) {
    const b = e.target.closest('[data-td]'); if (!b || b.disabled) return; e.stopPropagation(); const so = SO(), what = b.dataset.td;
    if (what === 'seed') { edit((r) => { r.seed = C.reseed(r.seed); }, 'Randomise the tree', true); rerender(); return; }
    if (what === 'reset') { edit((r) => { C.clearParams(r); delete r.form; r.stage = 'mature'; }, 'Reset the tree', true); rerender(); return; }
    if (what === 'all') { const list = trees(T.ids), e0 = list[0]; if (!e0) return; const f = C.formOf(e0.veg ? e0.rec : { species: e0.species }), sp = f.species;
      so.begin(); T.txn = false; const E = store(); for (const r of S.placed.slice()) { const V = typeof VEG_FOREST !== 'undefined' ? VEG_FOREST[r.item] : null; if (V && V.veg === sp) ownRecord({ veg: false, rec: r, species: sp }); }
      let n = 0; for (const r of E.data.added) if (r.species === sp) { r.stage = f.stage; if (f.form !== 'forest') r.form = f.form; else delete r.form; if (Object.keys(f.params).length) r.params = JSON.parse(JSON.stringify(f.params)); else delete r.params; n++; }
      E.save(); so.commit('Apply to every ' + e0.label); T.map.clear(); redraw(); toast(`${n} ${e0.label} now share this stage, form and parameters · each keeps its own seed`); return; }
    if (what === 'def') { const list = trees(T.ids), e0 = list[0], A = AUI(); if (!e0 || !A || !A.saveDefinition) return; const r0 = e0.veg ? e0.rec : { species: e0.species, stage: 'mature', seed: 7 };
      const SE = window.OzoneSceneEditor, base = e0.label + (r0.stage && r0.stage !== 'mature' ? ' · ' + (STAGE_NAME[r0.stage] || r0.stage) : '');
      const name = SE && SE.ask ? await SE.ask('Save as a plant definition', 'The tree’s form, kept in the Asset Library: place more of it from the palette (My definitions), or open it in the Vegetation Lab.', base + ' (scene)', 'Save') : prompt('Name this plant definition', base); if (!name) return;
      const d = A.saveDefinition({ name, latin: ((VT().speciesMeta && VT().speciesMeta(r0.species)) || {}).latin || '', lab: 'veglab', preset: C.presetOf(r0) }); edit((r) => { r.def = d.id; }, 'Save as definition', true); toast(`“${d.name}” saved to the Asset Library`); return; }
  }
  const rerender = () => { if (T.box) render(T.box, SO() ? SO().selection() : T.ids); };
  function wire(box) {
    if (box.dataset.tree) return; box.dataset.tree = '1';
    box.addEventListener('input', (e) => onInput(e, false)); box.addEventListener('change', (e) => { onInput(e, true); if (e.target.dataset.param) done(); });
    box.addEventListener('click', onClick); box.addEventListener('keydown', (e) => e.stopPropagation());
    box.addEventListener('toggle', (e) => { const d = e.target; if (!d.dataset || !d.dataset.group) return; if (d.open) T.open.add(d.dataset.group); else T.open.delete(d.dataset.group); }, true);
  }
  // The Vegetation Lab round trip: the tree's form goes in, and what the Lab has when it closes comes back to it.
  function labPreset(id) { const e = entryOf(id); if (!e) return null; return C.presetOf(e.veg ? e.rec : { species: e.species, stage: 'mature', seed: 7 }); }
  function fromLab(id, preset) { if (!preset || !entryOf(id)) return false; const keep = T.ids; T.ids = [id]; edit((r) => C.fromPreset(r, preset), 'Edited in the Vegetation Lab', true); T.ids = keep; return true; }

  window.OzoneSceneTree = { core: C, render: (box, ids) => { wire(box); if (T.txn && box === T.box) return; render(box, ids); }, editing: () => T.txn, trees: (ids) => trees(ids).map((e) => e.id), labPreset, fromLab,
    set: (key, v, ids) => { if (ids) T.ids = ids; edit((r) => C.setParam(r, key, v), 'Tree', true); }, record: (id) => { const e = entryOf(id); return e && e.veg ? JSON.parse(JSON.stringify(e.rec)) : null; } };
})();
