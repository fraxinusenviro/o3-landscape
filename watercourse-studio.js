/* OZONE — the Watercourse Studio (classic script after earthworks.js; shares the explorer's globals). The arithmetic is
 * watercourse.js (HRDEMWatercourse); this file is the tool round it.
 *
 * TWO WAYS TO WORK
 *   DESIGN   A watercourse is an Earthworks operation. It is drawn (painted freehand in 3D or on the plan, clicked point by
 *            point, imported from GeoJSON, or taken from a mapped or modelled watercourse), previewed with its volumes and
 *            checks, and applied; Undo, History, the drainage comparison, persistence and the operation log are Earthworks'
 *            own. This panel is its inspector: the cross-section and its stops along the reach, the profile (the dock
 *            below the view, with control points to drag), pools, riffles, runs, glides and step–pools, the substrate
 *            mixture, the flow scenario and the indicative hydraulics, the checks, and the exports.
 *   SKETCH   Visual only, for rapid prototyping: paint a stream and it is drawn at once by the channel renderer (bed and
 *            bank materials, water, stones, wood, riparian planting) with a width, a depth, a meander and a character.
 *            Nothing is volumed, and neither the drainage nor the hydrology reads it. A sketch can be promoted to a design.
 *
 * WHAT IS RECOMPUTED WHEN. A change to the centreline, a section, the profile or a unit evaluates the surface again (an
 * Earthworks preview); a change of flow, roughness or substrate only re-runs the hydraulics on the cached evaluation and
 * redraws the water; the drainage is routed again only when a change is applied.
 */
(function () {
  const WC = window.HRDEMWatercourse, SC = window.HRDEMSculpt, EW = window.Earthworks; if (!WC || !SC || !EW) { console.warn('[watercourse] engine or earthworks missing'); return; }
  const E = EW.state, $w = (id) => document.getElementById(id), make = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const vol = (v) => Number.isFinite(v) ? (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : fmt(v, 1)) + ' m³' : '—';
  const clone = (o) => JSON.parse(JSON.stringify(o)), isNum = (v) => typeof v === 'number' && Number.isFinite(v), cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const UNIT_COL = { pool: '#3d8fe0', riffle: '#d9a55b', run: '#9fb3ad', glide: '#4fc2b0', step: '#a8794f' };
  const REGIME = { auto: null, lowland: 0, 'pool-riffle': 1, 'step-pool': 2, cascade: 3 };
  const WS = { open: false, mode: 'design', tab: 'reach', s: 0, half: 10, paint: null, cap: null, placing: null, hover: null,
    sk: [], skSel: -1, skUndo: [], skRedo: [], skP: { width: 2.5, depth: 0.5, meander: 1, stage: 0.4, regime: 'auto', grain: 0 },
    dock: { open: true, tab: 'profile' }, lock: false, drag: null, ghost: null, gen: { kind: 'pool-riffle', spacing: 6, seed: 1, variation: 0.15 }, stretch: true, newUnit: 'pool' };

  /* ================================================================ the design in hand */
  /** The watercourse being edited (a preview: new or an edit of a committed one) or the one selected. */
  function cur() {
    const pv = E.pv; if (pv && pv.op.type === 'watercourse') return { op: pv.op, idx: E.editing, draft: E.editing < 0, editing: E.editing >= 0, P: E.P.watercourse, res: WC.result(pv.op), live: true };
    const op = E.ops[E.selected]; if (op && op.type === 'watercourse') return { op, idx: E.selected, P: op.params, res: WC.result(op), committed: true };
    return null;
  }
  const designs = () => E.ops.map((op, i) => ({ op, i })).filter((d) => d.op.type === 'watercourse');
  /** A change that moves the ground: evaluated again as an Earthworks preview (a committed one is taken into editing first). */
  function setTerrain(changes, now) {
    const c = cur(); if (!c) return; if (c.committed) EW.editOp(c.idx);
    Object.assign(E.P.watercourse, clone(changes)); if (now) EW.preview(); else EW.previewSoon(); renderSoon();
  }
  /** A change that does not move the ground (flow, roughness, substrate, name): hydraulics again on the cached evaluation. */
  function setLight(changes) {
    const c = cur(); if (!c) return; const ch = clone(changes); Object.assign(c.P, ch); if (c.op.params !== c.P) Object.assign(c.op.params, clone(changes));
    if (c.res) WC.hydraulics(c.res, ch); if (c.committed) EW.persist(); refreshWater(true); renderSoon();
  }

  /* ================================================================ what the renderer and the hydrology see */
  const reachCache = new WeakMap(); let corridor = [];
  function reachOf(res) { const k = reachCache.get(res); if (k && k.hyd === res.hyd && k.P === res.P) return k.R; const R = WC.channelReach(res); reachCache.set(res, { hyd: res.hyd, P: res.P, R }); return R; }
  const sketchLines = () => WS.sk.map((k) => ({ pts: k.pts, source: 'sketch', name: k.name || 'Sketch', width: k.width, depth: k.depth, snap: false, meander: k.meander, stage: k.stage, regime: REGIME[k.regime] ?? null, grain: k.grain, order: 2 }));
  /** Lines for channel.js (app.js buildChannels): designed reaches with their own stations, then the sketches. */
  window.watercourseLines = function () {
    const out = []; corridor = [];
    if (!S.viewSource) { const pv = E.pv, ops = pv && pv.full && pv.list ? pv.list : pv && !pv.full ? E.ops.concat([pv.op]) : E.ops;
      for (const op of ops) { if (op.type !== 'watercourse') continue; const res = WC.result(op); if (!res || !res.hyd) continue; const R = reachOf(res); if (!R) continue;
        out.push({ reach: R, source: 'design', name: op.params.name, order: 3 }); corridor.push({ L: SC.lineIndex(res.A.line), half: R.Wmed / 2 + 4, b: SC.bounds(res.A.line) }); } }
    for (const k of WS.sk) corridor.push({ L: SC.lineIndex(k.pts), half: k.width / 2 + 4, b: SC.bounds(k.pts) });
    return out.concat(sketchLines());
  };
  window.watercourseCorridor = function (x, z) { const o = {}; for (const c of corridor) { if (x < c.b[0] - c.half || x > c.b[2] + c.half || z < c.b[1] - c.half || z > c.b[3] + c.half) continue; if (SC.nearLine(c.L, x, z, o).d <= c.half) return true; } return false; };
  let wT = 0, fT = 0;
  /** Rebuild the channels (water, bed, banks) from the designs and sketches; the vegetation after a pause. */
  function refreshWater(forest) {
    clearTimeout(wT); wT = setTimeout(() => { try { if (typeof buildChannels === 'function') { buildChannels(); createTerrainMesh(); buildChannelMeshes(); } } catch (err) { console.error('[watercourse] channels', err); }
      if (forest && E.regrow !== false) { clearTimeout(fT); fT = setTimeout(() => { try { buildForest(); buildMiniBackground(); } catch (err) { console.warn('[watercourse] regrow', err); } }, 1400); } }, 220);
  }

  /* ================================================================ sketches: kept per terrain in this browser */
  const skKey = () => 'ozone.wcsketch.' + `${S.source}|${(S.origin || [0, 0]).map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
  function skSave() { try { if (WS.sk.length) localStorage.setItem(skKey(), JSON.stringify({ v: 1, sketches: WS.sk })); else localStorage.removeItem(skKey()); } catch (err) { showToast('The sketches are too large to keep in this browser — export them'); } }
  function skLoad() { try { const o = JSON.parse(localStorage.getItem(skKey()) || 'null'); WS.sk = o && Array.isArray(o.sketches) ? o.sketches : []; } catch (err) { WS.sk = []; } WS.skSel = -1; WS.skUndo = []; WS.skRedo = []; }
  function skSet(list, msg) { WS.skUndo.push(WS.sk); if (WS.skUndo.length > 60) WS.skUndo.shift(); WS.skRedo = []; WS.sk = list; skSave(); refreshWater(true); if (msg) showToast(msg); render(); }
  const skUndo = () => { if (!WS.skUndo.length) return; WS.skRedo.push(WS.sk); WS.sk = WS.skUndo.pop(); WS.skSel = -1; skSave(); refreshWater(true); render(); };
  const skRedo = () => { if (!WS.skRedo.length) return; WS.skUndo.push(WS.sk); WS.sk = WS.skRedo.pop(); skSave(); refreshWater(true); render(); };
  { const f = window.earthNewTerrain; window.earthNewTerrain = function () { const r = f ? f.apply(this, arguments) : undefined; skLoad(); WS.s = 0; if (WS.sk.length) refreshWater(true); render(); return r; }; }

  /* ================================================================ painting a centreline (3D and plan) */
  const pointGround = (e) => { const r = canvas.getBoundingClientRect(); return groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
  const onTerrain = (p) => p && Math.abs(p[0]) <= S.width / 2 && Math.abs(p[1]) <= S.depth / 2;
  function capAdd(p) { const c = WS.cap; if (!c || !onTerrain(p)) return; const l = c.pts[c.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.6) return; c.pts.push(p); c.dirty = true; planRedraw(); }
  function capFinish() {
    const c = WS.cap; WS.cap = null; destroyMesh(cap3d.m); cap3d.m = null; if (!c) return; const pts = c.pts.filter(onTerrain); if (pts.length < 4 || SC.lineIndex(pts).L < 3) { planRedraw(); return; }
    const simple = SC.simplify(pts, 0.25);
    if (WS.paint === 'sketch') { const k = { id: 'sk-' + Date.now().toString(36), name: 'Sketch ' + (WS.sk.length + 1), pts: WC.smoothLine(simple, 2).map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]), ...WS.skP }; WS.skSel = WS.sk.length; skSet(WS.sk.concat([k]), 'Sketched · visual only'); return; }
    EW.beginLine('watercourse', simple); WS.tab = 'reach'; render();
  }
  /* A press in 3D, in order: on a line drawn here (a design being previewed or selected, or a sketch) it MOVES the line;
   * with painting armed it draws; with the view locked nothing reaches the camera. Touch takes the same path (pointer
   * events), and app.js keeps one finger from turning the view while any of this is going on (viewDrawing). */
  const viewLocked = () => WS.open && WS.lock;
  window.viewLocked = viewLocked; window.viewDrawing = () => WS.open && (WS.lock || !!WS.paint || !!WS.drag || !!WS.cap);
  const capture = (e) => { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } e.preventDefault(); };
  { const prev = window.earthPointerDown; window.earthPointerDown = function (e) {
      if (WS.open && (WS.lock || WS.paint) && e.button === 0 && !e.altKey) { const g = pointGround(e); S.clicked = true;
        const hit = g && grabLine(g); if (hit) { WS.drag = hit; capture(e); return true; }
        if (WS.paint && !e.shiftKey) { if (g) { WS.cap = { pts: [g], where: '3d', dirty: true }; capture(e); } return true; } }
      if (prev && prev(e)) return true;
      if (viewLocked()) { S.clicked = true; return true; } // no turning, panning or zooming: a click still lands
      return false; }; }
  canvas.addEventListener('pointermove', (e) => { if (WS.drag) { const g = pointGround(e); if (g) dragTo(g); return; } if (WS.cap && WS.cap.where === '3d') { const g = pointGround(e); if (g) capAdd(g); } });
  window.addEventListener('pointerup', () => { if (WS.drag) dragEnd(); else if (WS.cap && WS.cap.where === '3d') capFinish(); });
  { const prev = window.earthCancelStroke; window.earthCancelStroke = function () { if (WS.drag) { WS.drag = null; WS.ghost = null; cap3d.dirty = true; } if (WS.cap) { WS.cap = null; } return prev ? prev.apply(this, arguments) : undefined; }; }
  { const prev = window.earthClick; window.earthClick = function (e) {
      if (WS.open && WS.placing) { const g = pointGround(e); if (g) placeAt(g); else showToast('That point is off the terrain'); return true; }
      if (WS.open && WS.paint === 'sketch') return true; if (prev && prev(e)) return true; return viewLocked(); }; } // locked: no pointer lock on a click
  function setLock(on) { WS.lock = on == null ? !WS.lock : !!on; if (WS.lock) { document.exitPointerLock?.(); S.dragging = false; S.panning = false; } showToast(WS.lock ? 'View locked: drags draw and move lines; the navigator and the keys still move the camera' : 'View unlocked'); render(); if (window.TerrainStudioSync) TerrainStudioSync(); }

  /* ---------------------------------------------------------------- moving a drawn line by dragging it */
  // The line nearest the press, if the press is on it: the watercourse being previewed (its draft), the selected one (taken
  // into editing), or a sketch. The drag moves the line softly: fully where it was grabbed, fading to nothing `R` metres along.
  function grabLine(g) {
    const tolBase = Math.max(1.5, (S.mode === 'orbit' ? S.orbit.dist : 60) * 0.015), cands = [], c = cur();
    if (WS.mode === 'design' && c) { const pts = c.live && E.stage === 'ready' ? E.draft.pts : c.op.pts; cands.push({ kind: c.live ? 'draft' : 'commit', idx: c.idx, pts, half: (c.P.bankfullWidth || 2) / 2 }); }
    if (WS.mode === 'sketch') WS.sk.forEach((k, i) => cands.push({ kind: 'sketch', idx: i, pts: k.pts, half: k.width / 2 }));
    let best = null, bd = Infinity; const o = {};
    for (const cd of cands) { if (!cd.pts || cd.pts.length < 2) continue; SC.nearLine(SC.lineIndex(cd.pts), g[0], g[1], o); const tol = cd.half + tolBase; if (o.d <= tol && o.d < bd) { bd = o.d; best = { ...cd, s0: o.s }; } }
    if (!best) return null;
    if (best.kind === 'commit') { EW.editOp(best.idx); best.kind = 'draft'; best.pts = E.draft.pts; }
    const cum = [0]; for (let q = 1; q < best.pts.length; q++) cum.push(cum[q - 1] + Math.hypot(best.pts[q][0] - best.pts[q - 1][0], best.pts[q][1] - best.pts[q - 1][1]));
    if (best.kind === 'sketch') WS.skSel = best.idx;
    return { ...best, base: best.pts.map((p) => p.slice()), cum, g0: g, R: Math.max(6, best.half * 6), moved: false };
  }
  function dragTo(g) {
    const d = WS.drag, dx = g[0] - d.g0[0], dz = g[1] - d.g0[1]; if (Math.hypot(dx, dz) > 0.05) d.moved = true;
    const pts = d.base.map((p, i) => { const t = Math.min(1, Math.abs(d.cum[i] - d.s0) / d.R), w = 0.5 * (1 + Math.cos(Math.PI * t)); return [cl(p[0] + dx * w, -S.width / 2, S.width / 2), cl(p[1] + dz * w, -S.depth / 2, S.depth / 2)]; });
    if (d.kind === 'draft') { E.draft.pts = pts.map((p) => [+p[0].toFixed(3), +p[1].toFixed(3)]); EW.dirtyLines(); EW.previewSoon(); }
    else { WS.ghost = pts; d.last = pts; cap3d.dirty = true; planRedraw(); }
  }
  function dragEnd() {
    const d = WS.drag; WS.drag = null; WS.ghost = null; cap3d.dirty = true; if (!d || !d.moved) { render(); return; }
    if (d.kind === 'draft') { EW.preview(); showToast('Line moved · preview, then Apply'); }
    else if (d.last) skSet(WS.sk.map((k, i) => (i === d.idx ? { ...k, pts: d.last.map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]) } : k)), 'Sketch moved · Undo puts it back');
  }
  // the stroke in 3D, drawn with the terrain program's line colour (as earthworks draws its lines)
  const cap3d = { m: null, dirty: false };
  { const prev = window.earthDraw; window.earthDraw = function () { if (prev) prev.apply(this, arguments); const c = WS.cap && WS.cap.where === '3d' ? WS.cap : WS.ghost ? { pts: WS.ghost, dirty: cap3d.dirty } : null; if (!c) { if (cap3d.m) { destroyMesh(cap3d.m); cap3d.m = null; } return; }
      if (c.dirty) { destroyMesh(cap3d.m); const v = [], ix = []; for (let q = 1; q < c.pts.length; q++) for (const p of [c.pts[q - 1], c.pts[q]]) { ix.push(v.length / 8); v.push(p[0], heightAt(p[0], p[1]) + 0.4, p[1], 0, 1, 0, 0, 0); } cap3d.m = v.length ? makeStaticMesh(v, ix) : null; c.dirty = false; cap3d.dirty = false; if (WS.cap) WS.cap.dirty = false; }
      if (!cap3d.m) return; const loc = gl.getUniformLocation(terrainProgram, 'uLineCol'); gl.uniform1f(gl.getUniformLocation(terrainProgram, 'uAlpha'), 1); gl.uniform4f(loc, 0.55, 0.95, 1, 1); drawMesh(cap3d.m, 3, gl.LINES); gl.uniform4f(loc, 0, 0, 0, 0); }; }
  // the plan view: the studio's own overlay (sketch strokes, placing units) in front of earthworks'
  const planRedraw = () => { if (window.PlanView && PlanView.state.open) PlanView.draw(); };
  if (window.PlanView) { const ew = PlanView.overlay, mine = { active: () => WS.open && (WS.paint === 'sketch' || !!WS.placing),
      down(w) { if (WS.placing) { placeAt(w); return; } WS.cap = { pts: [w], where: 'plan' }; }, move(w, e, dragging, scale) { WS.hover = w; const c = WS.cap; if (c && dragging) { const l = c.pts[c.pts.length - 1]; if (Math.hypot(w[0] - l[0], w[1] - l[1]) * scale > 3 && onTerrain(w)) c.pts.push(w); } },
      up() { if (WS.cap) capFinish(); }, dbl() {}, key: () => false, cancel() { WS.cap = null; },
      hint: (w) => 'WATERCOURSE · ' + (WS.placing ? `Click the channel where the ${WS.placing === 'enhance' ? 'existing watercourse is' : WC.UNITS[WS.placing].label.toLowerCase() + ' goes'}` : 'Drag to sketch a stream (visual only)') + (w ? ` · ${w[0].toFixed(0)}, ${(-w[1]).toFixed(0)} m` : ''),
      draw(c, toScreen, scale) { planDraw(c, toScreen, scale); } };
    const pick = () => (mine.active() ? mine : ew);
    PlanView.overlay = { active: () => mine.active() || !!(ew && ew.active()), down: (...a) => pick().down(...a), move: (...a) => pick().move(...a), up: (...a) => pick().up(...a), dbl: (...a) => pick().dbl(...a), key: (e) => pick().key(e),
      hint: (w) => pick().hint(w), draw: (...a) => (mine.active() ? mine.draw(...a) : ew.draw(...a)), cancel: () => { mine.cancel(); if (ew && ew.cancel) ew.cancel(); } }; }
  window.wcPlanDraw = (c, toScreen, scale) => planDraw(c, toScreen, scale);

  /* ================================================================ placing units and picking existing watercourses */
  function nearestStation(res, p) { const A = res.A, o = SC.nearLine(SC.lineIndex(A.line), p[0], p[1], {}); return { s: cl(o.s, 0, A.L), d: o.d }; }
  function unitAt(type, s, res) {
    const A = res.A, BW = A.bankfullWidth[cl(Math.round(s / A.ds), 0, A.n - 1)], len = { pool: 2.5, riffle: 2, run: 3, glide: 4, step: 10 }[type] * BW, s0 = cl(s - len / 2, 0, A.L - 0.5), s1 = cl(s + len / 2, s0 + 0.5, A.L), D = A.bankfullDepth[0];
    const u = { id: type + '-' + Date.now().toString(36), type, s0: +s0.toFixed(2), s1: +s1.toFixed(2), ...clone(WC.UNITS[type].defaults) };
    if (type === 'pool') u.depth = +(0.6 * D).toFixed(2); if (type === 'riffle') u.crest = +(0.18 * D).toFixed(2); if (type === 'step') { u.spacing = +(2.5 * BW).toFixed(1); u.poolDepth = +(0.35 * D).toFixed(2); }
    return u;
  }
  function addUnit(type, s) { const c = cur(); if (!c || !c.res) { showToast('Select or draw a watercourse first'); return; } const u = unitAt(type, isNum(s) ? s : WS.s, c.res); setTerrain({ units: (c.P.units || []).concat([u]) }, true); WS.tab = 'morph'; WS.openUnit = u.id; showToast(`${WC.UNITS[type].label} at ${fmt((u.s0 + u.s1) / 2, 0)} m · preview, then Apply`); }
  function placeAt(p) {
    const kind = WS.placing; WS.placing = null;
    if (kind === 'enhance') { enhanceAt(p); render(); return; }
    const c = cur(); if (!c || !c.res) { showToast('Select or draw a watercourse first'); render(); return; } const n = nearestStation(c.res, p);
    if (n.d > c.res.A.bankfullWidth[0] * 2 + 6) { showToast('Click closer to the channel'); WS.placing = kind; return; } WS.s = n.s; addUnit(kind, n.s); planRedraw();
  }
  /** Take a mapped or modelled watercourse near the click as the centreline of a design that keeps its existing bed. */
  function enhanceAt(p) {
    const net = window.CHAN && CHAN.net; if (!net) { showToast('No mapped or modelled watercourse is drawn here: turn on Hydrology ▸ Channels'); return; }
    let best = null, bd = 12; net.reaches.forEach((r) => { if (r.designed || r.source === 'sketch') return; for (const q of r.st) { const d = Math.hypot(q.x - p[0], q.z - p[1]); if (d < bd) { bd = d; best = r; } } });
    if (!best) { showToast('No mapped or modelled watercourse within 12 m of that point'); return; }
    const pts = best.st.filter((q, i) => i % 3 === 0 || i === best.st.length - 1).map((q) => [q.x, q.z]), Ws = best.st.map((q) => q.W).sort((a, b) => a - b), Ds = best.st.map((q) => q.D).sort((a, b) => a - b);
    Object.assign(E.P.watercourse, clone(WC.DEFAULTS), { name: (best.name || best.source) + ' (enhanced)', profile: 'existing', bankfullWidth: +Ws[Ws.length >> 1].toFixed(2), bankfullDepth: +Math.max(0.2, Ds[Ds.length >> 1]).toFixed(2), id: null });
    EW.beginLine('watercourse', pts); showToast(`The ${best.source} watercourse taken up (${Math.round(best.st[best.st.length - 1].s)} m): its existing bed is kept; change what you need`);
  }

  /* ================================================================ 3D lines (through earthworks' line builder) */
  window.wcLines = function (B) {
    if (!WS.open) return; const c = cur(); if (!c || !c.res) return; const A = c.res.A, i = cl(Math.round(WS.s / A.ds), 0, A.n - 1), half = (A.bankfullWidth[i] * A.wf[i]) / 2 + 1.5;
    B.line([[A.x[i] - A.nx[i] * half, A.z[i] - A.nz[i] * half], [A.x[i] + A.nx[i] * half, A.z[i] + A.nz[i] * half]], false, 0.6); B.pin([A.x[i], A.z[i]], 2.5);
    for (const sg of [1, -1]) { const pts = []; for (let k = 0; k < A.n; k += Math.max(1, Math.round(2 / A.ds))) { const h = sg * A.bankfullWidth[k] * A.wf[k] / 2; pts.push([A.x[k] + A.nx[k] * h, A.z[k] + A.nz[k] * h]); } B.line(pts, false, 0.25); }
    for (const u of A.units) for (const s of [u.s0, u.s1]) { const k = cl(Math.round(s / A.ds), 0, A.n - 1); B.pin([A.x[k], A.z[k]], 1.2); }
  };
  const lines3d = () => EW.dirtyLines();

  /* ================================================================ the plan view: stations, units, extents, sketches */
  function planDraw(c, toScreen, scale) {
    if (!WS.open && !WS.sk.length) return; const TAU = Math.PI * 2, path = (pts, closed) => { c.beginPath(); pts.forEach((p, i) => { const [a, b] = toScreen(p[0], p[1]); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (closed) c.closePath(); };
    c.save(); c.font = '600 10px DM Sans, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = 0; k < WS.sk.length; k++) { const s = WS.sk[k]; path(s.pts); c.strokeStyle = '#0b1513'; c.lineWidth = Math.max(3, s.width * scale) + 2; c.stroke(); c.strokeStyle = k === WS.skSel ? '#7fe0ffee' : '#7fe0ff99'; c.lineWidth = Math.max(2, s.width * scale); c.setLineDash([]); c.stroke(); }
    for (const pts of [WS.cap && WS.cap.pts, WS.ghost]) if (pts && pts.length > 1) { path(pts); c.strokeStyle = '#7fe0ff'; c.lineWidth = 2.4; c.stroke(); }
    const cc = WS.open ? cur() : null;
    if (cc && cc.res) { const res = cc.res, A = res.A, poly = WC.polygons(res);
      for (const u of poly.units) { path(u.ring, true); c.fillStyle = (UNIT_COL[u.type] || '#fff') + '55'; c.fill(); c.strokeStyle = UNIT_COL[u.type] || '#fff'; c.lineWidth = 1.2; c.stroke(); }
      if (poly.wetted.length > 3) { path(poly.wetted, true); c.fillStyle = '#3fa9ff40'; c.fill(); c.strokeStyle = '#7fd0ff'; c.lineWidth = 1; c.stroke(); }
      if (poly.bankfull.length > 3) { path(poly.bankfull, true); c.strokeStyle = '#ffcf6b'; c.lineWidth = 1; c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]); }
      // station ticks every 10 m, labels every 50 m, flow arrows
      for (let s = 0; s <= A.L; s += 10) { const i = cl(Math.round(s / A.ds), 0, A.n - 1), h = (A.bankfullWidth[i] / 2 + 1.2), [a1, b1] = toScreen(A.x[i] + A.nx[i] * h, A.z[i] + A.nz[i] * h), [a2, b2] = toScreen(A.x[i] - A.nx[i] * h, A.z[i] - A.nz[i] * h);
        c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.strokeStyle = '#e6efe9aa'; c.lineWidth = 1; c.stroke(); if (s % 50 === 0) { c.fillStyle = '#0b1513d0'; c.fillRect(a1 - 14, b1 - 7, 28, 14); c.fillStyle = '#e6efe9'; c.fillText(s + ' m', a1, b1 + 0.5); }
        if (s % 30 === 20) { const [x0, y0] = toScreen(A.x[i], A.z[i]), an = Math.atan2(A.tz[i], A.tx[i]); c.save(); c.translate(x0, y0); c.rotate(an); c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -4); c.lineTo(-4, 4); c.closePath(); c.fillStyle = '#7fe0ff'; c.fill(); c.restore(); } }
      const i = cl(Math.round(WS.s / A.ds), 0, A.n - 1), h = A.bankfullWidth[i] / 2 + 3, [a1, b1] = toScreen(A.x[i] + A.nx[i] * h, A.z[i] + A.nz[i] * h), [a2, b2] = toScreen(A.x[i] - A.nx[i] * h, A.z[i] - A.nz[i] * h);
      c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.strokeStyle = '#ffffff'; c.lineWidth = 2.2; c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(a1, b1, 3.5, 0, TAU); c.fill(); c.fillText('L', a1 + (a1 - a2) * 0.12, b1 + (b1 - b2) * 0.12); c.fillText('R', a2 + (a2 - a1) * 0.12, b2 + (b2 - b1) * 0.12); }
    if (WS.open && WS.placing && WS.hover) { const [a, b] = toScreen(WS.hover[0], WS.hover[1]); c.beginPath(); c.arc(a, b, 7, 0, TAU); c.strokeStyle = UNIT_COL[WS.placing] || '#fff'; c.lineWidth = 2; c.stroke(); }
    c.restore();
  }

  /* ================================================================ the panel */
  const host = document.getElementById('stuView') || document.getElementById('app');
  const panel = make('div', 'ew-panel wc-panel panel'); panel.id = 'wcPanel'; panel.hidden = true; panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Watercourse Studio');
  const IC = { close: '<path d="M6 6l12 12M18 6L6 18"/>', fold: '<path d="M6 9l6 6 6-6"/>', stream: '<path d="M4 4c4 3-2 7 2 10s6 1 8 6"/><path d="M10 4c3 3-1 6 2 9s6 2 7 7"/>', dock: '<path d="M3 5h18v14H3z"/><path d="M3 14h18"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 010 12"/>', redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 000 12"/>' };
  const svg = (k, s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || ''}</svg>`;
  panel.innerHTML = `<div class="ew-head"><b>${svg('stream')} <span>WATERCOURSE STUDIO</span></b>
      <span class="ew-seg" role="group" aria-label="Mode"><button type="button" data-mode="design" title="Design: an analytical channel with volumes, profile, morphology, substrate and indicative hydraulics">Design</button><button type="button" data-mode="sketch" title="Sketch: draw a stream for its look alone — visual only, not volumed, not read by the drainage">Sketch</button></span>
      <button type="button" class="ew-ic" id="wcLock" title="Lock the 3D view: drags draw and move lines instead of moving the camera" aria-label="Lock the view" aria-pressed="false">${svg('lock')}</button><button type="button" class="ew-ic" id="wcDockBtn" title="Profile and analysis dock" aria-label="Show or hide the profile and analysis dock">${svg('dock')}</button><button type="button" class="ew-ic" id="wcFold" title="Fold the panel" aria-label="Fold the panel">${svg('fold')}</button><button type="button" class="ew-ic" id="wcClose" title="Close the Watercourse Studio" aria-label="Close the Watercourse Studio">${svg('close')}</button></div>
    <div class="wc-body ew-body" id="wcBody"></div>`;
  // Docked as a pane of the Studio's editor (right) where the Studio shell is there; otherwise a panel over the viewport.
  const OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null;
  if (OS) { panel.classList.remove('panel'); panel.classList.add('wc-docked'); OS.addPane('wc', 'Watercourse', panel, () => ({ title: 'Watercourse Studio', sub: WS.mode === 'sketch' ? 'Sketch · visual only' : 'Design', icon: 'stream' })); } else host.append(panel);
  const dock = make('div', 'wc-dock'); dock.id = 'wcDock'; dock.hidden = true; dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', 'Watercourse profile and analysis');
  dock.innerHTML = `<div class="wc-dtabs" role="tablist">${[['profile', 'Longitudinal profile'], ['section', 'Cross-section'], ['flow', 'Hydraulics'], ['volumes', 'Cut / fill']].map(([k, l]) => `<button type="button" role="tab" data-dtab="${k}">${l}</button>`).join('')}<span class="wc-dtools" id="wcDTools"></span></div>
    <div class="wc-dbody"><canvas id="wcChart"></canvas><div id="wcDHtml" class="wc-dhtml" hidden></div></div>
    <label class="ew-station wc-st">Station <input type="range" id="wcStation" min="0" max="1000" step="1" aria-label="Station along the reach" /><output id="wcStationLbl"></output></label>`;
  host.append(dock);
  for (const el of [panel, dock]) for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart', 'keydown']) el.addEventListener(ev, (e) => { if (ev !== 'keydown' || !['Escape'].includes(e.key)) e.stopPropagation(); }, ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  dock.classList.toggle('wc-wide', !!OS);
  const fitHost = () => { const r = host.getBoundingClientRect(), sheet = r.width < 720 || r.height < 480; panel.classList.toggle('wc-sheet', sheet && !OS); dock.classList.toggle('wc-dsheet', sheet); if (WS.open) drawDock(); };
  new ResizeObserver(fitHost).observe(host); window.addEventListener('ozone-chartsize', () => { if (WS.open) drawDock(); });

  const numIn = (attrs, v, o = {}) => `<span class="ew-num"><input type="number" inputmode="decimal" ${attrs} value="${v == null || !isNum(+v) ? '' : v}" ${o.min != null ? `min="${o.min}"` : ''} ${o.max != null ? `max="${o.max}"` : ''} step="${o.step || 0.1}" placeholder="${esc(o.blank || '')}" /><i>${o.unit || ''}</i></span>`;
  const row = (label, ctl, title) => `<label class="ew-row"${title ? ` title="${esc(title)}"` : ''}><span>${label}</span>${ctl}</label>`;
  const sel = (attrs, val, opts) => `<select ${attrs}>${opts.map(([v, t]) => `<option value="${esc(v)}"${String(val) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const chk = (attrs, on, label) => `<label class="ew-row ew-chk"><input type="checkbox" ${attrs}${on ? ' checked' : ''} /><span>${label}</span></label>`;
  const M = (min, max, step) => ({ min, max, step, unit: 'm' }), HV = { min: 0.1, max: 20, step: 0.1, unit: ': 1' };

  function explorerHtml() {
    const ds = designs(), c = cur(); let h = '<div class="wc-tree" role="tree" aria-label="Watercourses">';
    if (!ds.length && !(c && c.draft)) h += '<p class="ew-note">No designed watercourse yet. Paint one, draw it point by point, import a line, or take up a mapped or modelled watercourse.</p>';
    for (const { op, i } of ds) { const r = WC.result(op), on = c && c.idx === i, A = r && r.A;
      h += `<div class="wc-node${on ? ' on' : ''}" role="treeitem" aria-selected="${on}"><button type="button" class="wc-nrow" data-act="pick" data-i="${i}"><b>${esc(op.params.name || 'Watercourse')}</b><small>#${i + 1} · ${A ? fmt(A.L, 0) + ' m' : '—'} · ${(op.params.units || []).length} unit${(op.params.units || []).length === 1 ? '' : 's'}${on && c.editing ? ' · <i>editing</i>' : ''}</small></button>`;
      if (on && (c.P.units || []).length) h += '<ul>' + c.P.units.map((u, k) => `<li><button type="button" class="wc-urow" data-act="unitgo" data-k="${k}"><i class="ew-sw" style="background:${UNIT_COL[u.type]}"></i>${esc(WC.UNITS[u.type] ? WC.UNITS[u.type].label : u.type)} <small>${fmt(u.s0, 0)}–${fmt(u.s1, 0)} m</small></button></li>`).join('') + '</ul>';
      h += '</div>'; }
    if (c && c.draft) h += `<div class="wc-node on"><button type="button" class="wc-nrow"><b>${esc(c.P.name || 'New watercourse')}</b><small>new · not applied</small></button></div>`;
    return h + '</div>';
  }
  function createHtml() {
    const paint = WS.paint === 'design';
    return `<div class="wc-create"><button type="button" class="ew-btn${paint ? ' pri' : ''}" data-act="paint" title="Drag along the terrain in 3D or on the plan to paint the centreline">${paint ? 'Painting… (drag)' : 'Paint'}</button><button type="button" class="ew-btn" data-act="points" title="Click the centreline point by point in either view; double-click or Enter to finish">Points</button>
      <button type="button" class="ew-btn" data-act="import" title="A LineString from GeoJSON (WGS 84, or local metres)">Import line</button><button type="button" class="ew-btn${WS.placing === 'enhance' ? ' pri' : ''}" data-act="enhance" title="Click a mapped or modelled watercourse to take it up, keeping its existing bed">Existing…</button><input type="file" id="wcImport" accept=".geojson,.json,application/geo+json,application/json" hidden /></div>
      ${row('Start from', sel('id="wcPreset"', '', [['', 'Current settings'], ...WC.PRESETS.map((p) => [p.id, p.label])]), 'A starting point for the next watercourse (or the one in hand). Not a design standard.')}`;
  }
  function reachHtml(c) {
    const P = c.P, t = P.template, banks = !['v', 'u', 'custom'].includes(t), H = c.res && c.res.hyd;
    let h = `${row('Name', `<input type="text" data-l="name" value="${esc(P.name || '')}" aria-label="Watercourse name" />`)}
      <h4>Cross-section <small>left and right looking downstream</small></h4>
      ${row('Template', sel('data-k="template"', t, Object.entries(WC.TEMPLATES)))}
      ${row('Bankfull width', numIn('data-k="bankfullWidth"', P.bankfullWidth, M(0.3, 80, 0.1)))}${row('Bankfull depth', numIn('data-k="bankfullDepth"', P.bankfullDepth, M(0.05, 8, 0.05)), 'From the thalweg (the lowest point) to the bankfull elevation')}
      ${banks ? row('Left bank (H : V)', numIn('data-k="leftHV"', P.leftHV, HV)) + row('Right bank (H : V)', numIn('data-k="rightHV"', P.rightHV, HV)) : ''}
      ${row('Thalweg offset', `<input type="range" data-k="asym" min="-0.9" max="0.9" step="0.05" value="${P.asym || 0}" aria-label="Thalweg offset toward the left (+) or right (−) bank" />`, 'Moves the deepest line toward the left (+) or right (−) bank: an asymmetric section')}
      ${banks ? row('Bed curvature', `<input type="range" data-k="bedCurve" min="0" max="1" step="0.05" value="${P.bedCurve}" aria-label="Bed curvature" />`, 'Flat bed (0) to a dished bed (1)') : ''}
      ${t === 'compound' || t === 'trapezoid' || t === 'rect' ? row('Low-flow channel width', numIn('data-k="lowFlowWidth"', P.lowFlowWidth, { ...M(0, 20, 0.1), blank: 'none' })) + (P.lowFlowWidth > 0 ? row('Low-flow channel depth', numIn('data-k="lowFlowDepth"', P.lowFlowDepth, M(0.02, 2, 0.02))) : '') : ''}
      ${row('Floodplain bench width', numIn('data-k="benchWidth"', P.benchWidth, { ...M(0, 60, 0.5), blank: 'none' }), 'Each side, excavated at the bench elevation (cut only)')}${P.benchWidth > 0 ? row('Bench above bankfull', numIn('data-k="benchHeight"', P.benchHeight, M(0, 3, 0.05))) : ''}
      ${t === 'custom' ? `<p class="ew-note">User-defined points (offset −1 right … +1 left, height 0 thalweg … 1 bankfull):</p><input type="text" class="wc-wide" data-k="custom" data-json="1" value="${esc(JSON.stringify(P.custom))}" aria-label="Section control points" />` : ''}
      <canvas id="wcXsPrev" class="wc-xs" aria-label="Cross-section preview at the current station"></canvas>
      <h4>Section stops <small>values change linearly between them</small></h4>`;
    h += (P.sections || []).map((q, k) => `<div class="wc-stop"><b>${fmt(q.s, 1)} m</b>${['bankfullWidth', 'bankfullDepth', 'leftHV', 'rightHV'].map((key) => numIn(`data-sec="${k}" data-sk="${key}" aria-label="${key} at ${fmt(q.s, 1)} m"`, q[key], { step: 0.05, unit: { bankfullWidth: 'W', bankfullDepth: 'D', leftHV: 'L', rightHV: 'R' }[key], blank: 'reach' })).join('')}<button type="button" class="ew-ic" data-act="secdel" data-k="${k}" aria-label="Remove the stop">✕</button></div>`).join('');
    h += `<div class="ew-actions"><button type="button" class="ew-btn" data-act="secadd">Add a stop at ${fmt(WS.s, 1)} m</button></div>
      <h4>Profile <small>edit in the dock below</small></h4>
      ${row('Bed profile', sel('data-k="profile"', P.profile, [['depth', 'Bankfull depth below the lower bank'], ['grade', 'A constant grade'], ['controls', 'Control points'], ['existing', 'Keep the existing bed']]))}
      ${P.profile === 'grade' ? row('Grade (falls downstream)', numIn('data-k="gradePct"', P.gradePct, { min: -10, max: 30, step: 0.05, unit: '%' })) + row('Bed at the upstream end', numIn('data-k="zStart"', P.zStart, { step: 0.05, unit: 'm', blank: 'from the depth' })) : ''}
      ${P.profile === 'depth' || P.profile === 'existing' ? chk('data-k="fall"', P.fall !== false, 'Hold a continuous fall (pools and steps may still dip)') : ''}
      ${row('Minimum grade', numIn('data-k="minGradePct"', P.minGradePct, { step: 0.05, unit: '%', blank: 'none' }))}${row('Maximum grade', numIn('data-k="maxGradePct"', P.maxGradePct, { step: 0.05, unit: '%', blank: 'none' }))}
      <h4>Tie-in above bankfull</h4>
      ${row('Banks above bankfull', sel('data-k="tie"', P.tie, [['slope', 'Cut back to the terrain'], ['none', 'Leave a step (no tie-in)']]))}
      ${P.tie !== 'none' ? row('Tie-in slope (H : V)', numIn('data-k="tieHV"', P.tieHV, { ...HV, blank: 'as the bank' })) + row('Tie-in limit', numIn('data-k="tieLimit"', P.tieLimit, M(1, 300, 1))) + row('Blend at daylight', numIn('data-k="blend"', P.blend, M(0, 10, 0.25)), 'Rounds the crease where the cut meets the terrain') : ''}`;
    if (c.res) { const A = c.res.A; h += `<table class="ew-stats"><tr><th>Length</th><td>${fmt(A.L, 1)} m · ${A.n} stations every ${fmt(A.ds, 2)} m</td></tr><tr><th>Thalweg</th><td>${fmt(A.bed[0], 2)} → ${fmt(A.bed[A.n - 1], 2)} m</td></tr><tr><th>Base grade</th><td>${fmt((A.base[0] - A.base[A.n - 1]) / A.L * 100, 2)} %</td></tr>${H ? `<tr><th>Bankfull capacity</th><td>${fmt(H.Qbf, 2)} m³/s (indicative)</td></tr>` : ''}</table>`; }
    return h;
  }
  function morphHtml(c) {
    const P = c.P, units = P.units || []; let h = `<p class="ew-hint">Pick a unit, then click the channel in 3D or on the plan — or add it at the station in the dock (${fmt(WS.s, 1)} m).</p>
      <div class="wc-units">${Object.entries(WC.UNITS).map(([k, u]) => `<button type="button" class="ew-btn${WS.placing === k ? ' pri' : ''}" data-act="place" data-type="${k}"><i class="ew-sw" style="background:${UNIT_COL[k]}"></i>${u.label}</button>`).join('')}</div>
      <div class="ew-actions">${Object.keys(WC.UNITS).map((k) => `<button type="button" class="ew-btn" data-act="addhere" data-type="${k}" title="Add a ${WC.UNITS[k].label.toLowerCase()} centred on the dock's station">+ ${WC.UNITS[k].label} here</button>`).join('')}</div>`;
    const F = { pool: [['depth', 'Max depth'], ['thalwegOffset', 'Thalweg offset (+L)'], ['widen', 'Widen (share)'], ['entry', 'Entrance (share)'], ['exit', 'Exit (share)']], riffle: [['crest', 'Crest above profile'], ['widen', 'Widen (share)'], ['entry', 'Entrance (share)'], ['exit', 'Exit (share)']],
      run: [['depth', 'Depth below profile'], ['entry', 'Entrance (share)'], ['exit', 'Exit (share)']], glide: [['depth', 'Depth below profile'], ['entry', 'Entrance (share)'], ['exit', 'Exit (share)']], step: [['spacing', 'Step spacing'], ['poolDepth', 'Pool depth'], ['poolLength', 'Pool length (share)']] };
    h += units.map((u, k) => { const open = WS.openUnit === u.id, U = WC.UNITS[u.type] || { label: u.type }, mix = u.mix ? 'own mixture' : 'typical mixture';
      return `<details class="wc-unit"${open ? ' open' : ''} data-uid="${esc(u.id)}"><summary><i class="ew-sw" style="background:${UNIT_COL[u.type]}"></i><b>${U.label}</b> <small>${fmt(u.s0, 1)}–${fmt(u.s1, 1)} m</small><button type="button" class="ew-ic" data-act="udel" data-k="${k}" aria-label="Remove this unit">✕</button></summary>
        ${row('Starts at', numIn(`data-u="${k}" data-uk="s0"`, u.s0, M(0, 99999, 0.5)))}${row('Ends at', numIn(`data-u="${k}" data-uk="s1"`, u.s1, M(0, 99999, 0.5)))}
        ${(F[u.type] || []).map(([key, lab]) => row(lab, numIn(`data-u="${k}" data-uk="${key}"`, u[key] ?? WC.UNITS[u.type].defaults[key], { step: 0.01, unit: /share/.test(lab) ? '' : 'm' }))).join('')}
        <p class="ew-note">Substrate: ${mix} <button type="button" class="ew-link" data-act="umix" data-k="${k}">${u.mix ? 'use the typical one' : 'edit on the Substrate tab'}</button></p></details>`; }).join('');
    const res = c.res; if (res && res.hyd) { const pools = units.filter((u) => u.type === 'pool'); if (pools.length) { const A = res.A; h += '<h4>Residual pool depths <small>at zero flow, behind the next control</small></h4><table class="ew-stats">' + pools.map((u) => { let lo = Infinity, kk = -1; for (let i = cl(Math.round(u.s0 / A.ds), 0, A.n - 1); i <= cl(Math.round(u.s1 / A.ds), 0, A.n - 1); i++) if (A.bed[i] < lo) { lo = A.bed[i]; kk = i; } let ctl = -Infinity, mx = A.bed[kk]; for (let i = kk; i < A.n; i++) { mx = Math.max(mx, A.bed[i]); if (A.bed[i] < mx - 0.02) { ctl = mx; break; } } if (ctl === -Infinity) ctl = A.bed[A.n - 1]; return `<tr><th>Pool ${fmt(u.s0, 0)}–${fmt(u.s1, 0)} m</th><td>${fmt(Math.max(0, ctl - lo), 2)} m</td></tr>`; }).join('') + '</table>'; } }
    h += `<h4>Generate a sequence <small>replaces the units</small></h4>
      ${row('Template', sel('data-g="kind"', WS.gen.kind, Object.entries(WC.MORPH_TEMPLATES)))}${row('Spacing', numIn('data-g="spacing"', WS.gen.spacing, { min: 1, max: 20, step: 0.5, unit: '× W' }))}
      ${row('Variation', numIn('data-g="variation"', WS.gen.variation, { min: 0, max: 0.5, step: 0.05 }))}${row('Seed', numIn('data-g="seed"', WS.gen.seed, { min: 1, max: 99999, step: 1 }))}
      <div class="ew-actions"><button type="button" class="ew-btn" data-act="generate">Generate</button><button type="button" class="ew-btn danger" data-act="uclear"${units.length ? '' : ' disabled'}>Remove all units</button></div>
      <p class="ew-note">A generated sequence is a plausible starting point for the reach, deterministic for its seed. It is not a geomorphic design: check it against reference reaches and the site.</p>`;
    return h;
  }
  function mixHtml(mix, tag) {
    const n = WC.normalise(mix || {}), g = WC.grain(mix || {}); let h = '<div class="wc-mix">';
    for (const [k, label] of WC.CLASSES) { const v = (mix && mix[k]) || 0; h += `<label class="wc-mrow"><span>${label}</span><input type="range" min="0" max="100" step="1" value="${v}" data-mix="${tag}" data-cls="${k}" aria-label="${label} share" /><output>${n.mix[k] ? fmt(n.mix[k], 0) + ' %' : '—'}</output></label>`; }
    h += `</div><p class="ew-note">${n.scaled ? `Shares entered sum to ${fmt(n.total, 0)}; shown normalised to 100 %. ` : ''}D16 ${fmt(g.d16, 1)} · <b>D50 ${fmt(g.d50, 1)}</b> · D84 ${fmt(g.d84, 1)} mm${g.bedrock ? ` · bedrock ${fmt(g.bedrock, 0)} %` : ''}${g.organic ? ` · organic ${fmt(g.organic, 0)} %` : ''}. Sizes are <b>derived from the class shares</b> (each class log-uniform), not measured.</p>`;
    return h;
  }
  function substrateHtml(c) {
    const P = c.P, units = P.units || [], ut = WS.mixUnit != null && units[WS.mixUnit] ? WS.mixUnit : null;
    let h = `<h4>Bed of the reach</h4>${mixHtml(P.bedMix, 'bed')}`;
    if (ut != null) h += `<h4>${WC.UNITS[units[ut].type].label} ${fmt(units[ut].s0, 0)}–${fmt(units[ut].s1, 0)} m <small>its own mixture</small></h4>${mixHtml(units[ut].mix || WC.UNIT_MIX[units[ut].type], 'unit:' + ut)}`;
    h += `<h4>Banks</h4>${mixHtml(P.bankMix, 'bank')}<h4>Patches <small>on a station range; the last one wins</small></h4>`;
    h += (P.substrate || []).map((p, k) => `<details class="wc-unit"${WS.openPatch === k ? ' open' : ''}><summary><b>${p.zone === 'banks' ? 'Banks' : 'Bed'}</b> <small>${fmt(p.s0, 1)}–${fmt(p.s1, 1)} m · D50 ${fmt(WC.grain(p.mix).d50, 1)} mm</small><button type="button" class="ew-ic" data-act="pdel" data-k="${k}" aria-label="Remove this patch">✕</button></summary>
      ${row('From', numIn(`data-p="${k}" data-pk="s0"`, p.s0, M(0, 99999, 0.5)))}${row('To', numIn(`data-p="${k}" data-pk="s1"`, p.s1, M(0, 99999, 0.5)))}${row('On', sel(`data-p="${k}" data-pk="zone"`, p.zone || 'bed', [['bed', 'The bed'], ['banks', 'The banks']]))}${mixHtml(p.mix, 'patch:' + k)}</details>`).join('');
    h += `<div class="ew-actions"><button type="button" class="ew-btn" data-act="padd">Add a patch at ${fmt(WS.s, 1)} m</button></div>
      <p class="ew-note">Mixtures drive the bed colours and the stones drawn (finer is sandier, coarser shows cobbles and boulders), the Shields mobility check and, with “grain roughness”, Manning’s n. The <b>density of stones drawn is a rendering choice, not a measure of the composition.</b></p>`;
    return h;
  }
  function flowHtml(c) {
    const P = c.P, H = c.res && c.res.hyd, gN = WC.stricklerN(WC.grain(P.bedMix).d50);
    let h = `<p class="ew-limit"><b>Level 2 — indicative.</b> Normal depth by Manning’s equation at each station, on the section the design leaves. The water drawn follows it. It is not a hydraulic model: no backwater solution, no structures, no unsteady flow, and the discharges are not a hydrologic estimate.</p>
      ${row('Flow', sel('data-l="scenario"', P.scenario, Object.entries(WC.SCENARIOS).map(([k, v]) => [k, v[1]])))}${P.scenario === 'custom' ? row('Discharge', numIn('data-l="Q"', P.Q, { min: 0, max: 5000, step: 0.01, unit: 'm³/s' })) : ''}
      ${row('Roughness', sel('data-l="nMode"', P.nMode, [['manual', "Manning's n as set"], ['grain', 'Grain roughness from the bed D50']]))}${P.nMode !== 'grain' ? row("Manning's n", numIn('data-l="n"', P.n, { min: 0.01, max: 0.25, step: 0.001 })) : ''}
      <p class="ew-note">Grain roughness of the bed mixture (Strickler): n ≈ ${fmt(gN, 3)} — a lower bound; banks, bedforms, wood and vegetation add to it.</p>`;
    if (H) h += `<table class="ew-stats"><tr><th>Design discharge</th><td>${fmt(H.Q, 3)} m³/s</td></tr><tr><th>Bankfull capacity (median)</th><td>${fmt(H.Qbf, 3)} m³/s</td></tr><tr><th>n used</th><td>${fmt(H.n, 3)}</td></tr>
      <tr><th>Depth (median, max)</th><td>${fmt(med(H.rows.map((r) => r.depth)), 2)} · ${fmt(Math.max(...H.rows.map((r) => r.depth)), 2)} m</td></tr><tr><th>Velocity (median, max)</th><td>${fmt(med(H.rows.map((r) => r.V)), 2)} · ${fmt(Math.max(...H.rows.map((r) => r.V)), 2)} m/s</td></tr>
      <tr><th>Wetted width (median)</th><td>${fmt(med(H.rows.map((r) => r.T)), 2)} m</td></tr><tr><th>Max Froude (flowing)</th><td>${fmt(H.maxFr, 2)}</td></tr><tr><th>Max shear stress</th><td>${fmt(H.maxTau, 1)} N/m²</td></tr><tr><th>Max Shields τ*</th><td>${fmt(H.maxShields, 3)}</td></tr>
      <tr><th>Above bankfull</th><td>${fmt(H.overM, 0)} m of the reach</td></tr><tr><th>Pooled stations</th><td>${H.rows.filter((r) => r.pooled).length} of ${H.rows.length}</td></tr></table>
      <h4>Assumptions</h4><ul class="wc-ass">${H.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
      <p class="ew-note">Level 3 (a 1D step-backwater or 2D shallow-water solver) is an interface still to be built: the design’s sections, stations and roughness are what it would be given.</p>`;
    return h;
  }
  const med = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
  function checksHtml(c) {
    const r = c.live ? E.pv.res : E.results[c.idx]; if (!r) return '<p class="ew-note">Not evaluated yet.</p>'; const res = c.res;
    const ws = (r.warnings || []).filter((w) => !WC.HYD_CODES.includes(w.code)).concat(res ? WC.hydraulicWarnings(res) : []), acc = new Set(c.P.accept || []);
    const grp = { geometry: ['Geometry', 'ew-err'], advisory: ['Advisory', 'ew-warn'], info: ['Notes', 'wc-info'], accepted: ['Accepted exceptions', 'wc-acc'] };
    let h = (r.errors || []).map((t) => `<p class="ew-err">${esc(t)}</p>`).join('');
    for (const [lv, [title, cls]] of Object.entries(grp)) { const L = ws.filter((w) => (w.level || 'geometry') === lv); if (!L.length) continue;
      h += `<h4>${title} <small>${L.length}</small></h4>` + L.map((w) => `<div class="${cls} wc-w"><p>${esc(w.text)}</p><div>${isNum(w.s) ? `<button type="button" class="ew-link" data-act="goto-s" data-s="${w.s}">go to ${fmt(w.s, 0)} m</button>` : ''}${lv !== 'info' ? `<label class="ew-chk"><input type="checkbox" data-accept="${esc(w.code)}"${acc.has(w.code) ? ' checked' : ''} /><span>Deliberate</span></label>` : ''}</div></div>`).join(''); }
    if (!h) h = '<p class="ew-note">No warnings.</p>';
    return h + '<p class="ew-note"><b>Geometry</b> is what the surface or the routing cannot do as drawn. <b>Advisory</b> notes compare the design with ranges often reported for natural channels; they are not limits. Tick <b>Deliberate</b> for a wetland, impoundment, backwater, structure or step–pool that is meant: the note stays, marked accepted.</p>';
  }
  function exportHtml(c) {
    return `<div class="ew-actions col"><button type="button" class="ew-btn" data-act="x-geo"${c && c.res ? '' : ' disabled'}>Centreline, extents and units (.geojson)</button><button type="button" class="ew-btn" data-act="x-prof"${c && c.res ? '' : ' disabled'}>Longitudinal profile (.csv)</button>
      <button type="button" class="ew-btn" data-act="x-xs"${c && c.res ? '' : ' disabled'}>Cross-sections every 10 m (.csv)</button><button type="button" class="ew-btn" data-act="x-sub"${c && c.res ? '' : ' disabled'}>Substrate and units (.csv)</button>
      <button type="button" class="ew-btn" data-act="x-json">Watercourse design: designs and sketches (.json)</button><button type="button" class="ew-btn" data-act="x-open">Open a watercourse design…</button><input type="file" id="wcOpen" accept=".json,application/json" hidden />
      <button type="button" class="ew-btn" data-act="x-earth">Design surface and cut/fill rasters (Earthworks ▸ Export)</button></div>
      <p class="ew-note">${S.georef ? 'GeoJSON is in WGS 84 (from the square’s local plane by a simple local projection: about a metre).' : 'This terrain is not georeferenced: GeoJSON coordinates are local metres (x east, y north) about the square’s centre.'} CSV stations are metres from the upstream end; offsets are + to the LEFT bank looking downstream. Elevations: vertical datum ${esc(EW.datum())}. GeoTIFF and GeoPackage are not written here; the ESRI ASCII rasters and GeoJSON load in QGIS and ArcGIS.</p>`;
  }
  function sketchHtml() {
    const P = WS.skP, k = WS.sk[WS.skSel], T = k || P, tag = k ? 'data-ske' : 'data-skp', paint = WS.paint === 'sketch';
    return `<p class="ew-limit"><b>Visual only.</b> A sketch is drawn as a stream — bed, banks, water, stones, wood and bankside planting — for how it looks. It is not volumed, not routed by the drainage and not read by the hydrology; the terrain under it is carved for display only. Use <b>Design</b> for a channel the analysis follows.</p>
      <div class="wc-create"><button type="button" class="ew-btn${paint ? ' pri' : ''}" data-act="skpaint">${paint ? 'Sketching… (drag)' : 'Sketch a stream'}</button><button type="button" class="ew-ic" data-act="skundo"${WS.skUndo.length ? '' : ' disabled'} title="Undo" aria-label="Undo">${svg('undo')}</button><button type="button" class="ew-ic" data-act="skredo"${WS.skRedo.length ? '' : ' disabled'} title="Redo" aria-label="Redo">${svg('redo')}</button><button type="button" class="ew-btn danger" data-act="skclear"${WS.sk.length ? '' : ' disabled'}>Clear all</button></div>
      <h4>${k ? esc(k.name) : 'Next sketch'}</h4>
      ${row('Width', `<input type="range" ${tag}="width" min="0.4" max="25" step="0.1" value="${T.width}" aria-label="Width" /><output>${fmt(T.width, 1)} m</output>`)}${row('Depth', `<input type="range" ${tag}="depth" min="0.1" max="3" step="0.05" value="${T.depth}" aria-label="Depth" /><output>${fmt(T.depth, 2)} m</output>`)}
      ${row('Meander', `<input type="range" ${tag}="meander" min="0" max="2.5" step="0.05" value="${T.meander}" aria-label="Meander" /><output>×${fmt(T.meander, 2)}</output>`)}${row('Water level', `<input type="range" ${tag}="stage" min="0" max="1" step="0.02" value="${T.stage}" aria-label="Water level" /><output>${Math.round(T.stage * 100)} %</output>`)}
      ${row('Bed material', `<input type="range" ${tag}="grain" min="-0.5" max="0.5" step="0.05" value="${T.grain}" aria-label="Bed material, finer to coarser" /><output>${T.grain > 0.05 ? 'coarser' : T.grain < -0.05 ? 'finer' : 'by character'}</output>`)}
      ${row('Character', sel(`${tag}="regime"`, T.regime, [['auto', 'From the slope'], ['lowland', 'Lowland glide'], ['pool-riffle', 'Pool–riffle'], ['step-pool', 'Step–pool'], ['cascade', 'Cascade']]))}
      <h4>Sketches <small>${WS.sk.length}</small></h4><ol class="ew-hist">${WS.sk.map((s, i) => `<li class="${i === WS.skSel ? 'on' : ''}"><button type="button" class="ew-hrow" data-act="sksel" data-i="${i}"><b>${i + 1}</b><span>${esc(s.name)}</span><small>${fmt(SC.lineIndex(s.pts).L, 0)} m · ${fmt(s.width, 1)} m wide</small></button><button type="button" class="ew-ic" data-act="skpromote" data-i="${i}" title="Promote to a design: an analytical watercourse on the same line" aria-label="Promote sketch ${i + 1} to a design">⇪</button><button type="button" class="ew-ic" data-act="skdel" data-i="${i}" aria-label="Delete sketch ${i + 1}">✕</button></li>`).join('')}</ol>
      <p class="ew-note">Sketches are kept with the terrain in this browser and in the watercourse design file (Design ▸ Export). ⇪ promotes one to an analytical design with its width and depth.</p>`;
  }
  let renderT = 0; const renderSoon = () => { if (!renderT) renderT = requestAnimationFrame(() => { renderT = 0; render(); }); };
  function render() {
    if (!WS.open) return; for (const b of panel.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === WS.mode); { const L = $w('wcLock'); L.classList.toggle('on', WS.lock); L.setAttribute('aria-pressed', WS.lock); }
    const body = $w('wcBody'), ae = document.activeElement, focusKey = ae && body.contains(ae) ? ['data-k', 'data-l', 'data-u', 'data-uk', 'data-sec', 'data-sk', 'data-p', 'data-pk', 'data-g', 'data-mix', 'data-cls', 'data-skp', 'data-ske'].map((a) => ae.getAttribute(a)).join('|') : null, keep = body.scrollTop;
    if (focusKey && ae.tagName === 'INPUT' && ['number', 'text'].includes(ae.type)) { drawDock(); drawXsPrev(); return; } // don't rebuild under the caret
    let h; const c = cur();
    if (WS.mode === 'sketch') h = sketchHtml();
    else { h = createHtml() + explorerHtml();
      if (c) { const tabs = [['reach', 'Reach'], ['morph', 'Morphology'], ['sub', 'Substrate'], ['flow', 'Flow'], ['checks', 'Checks'], ['export', 'Export']];
        const pv = E.pv && E.pv.op === c.op ? E.pv : null, ok = pv && !pv.res.errors.length;
        h += pv ? `<div class="ew-card ew-preview wc-apply"><b>${c.draft ? 'New watercourse' : 'Editing #' + (c.idx + 1)} · not applied</b>${pv.res.stats ? `<small>cut ${vol(pv.res.stats.cutM3)} · fill ${vol(pv.res.stats.fillM3)}</small>` : ''}${(pv.res.errors || []).map((t) => `<p class="ew-err">${esc(t)}</p>`).join('')}<div class="ew-actions"><button type="button" class="ew-btn pri" data-act="apply"${ok ? '' : ' disabled'}>Apply</button><button type="button" class="ew-btn" data-act="cancel">Cancel</button></div></div>`
          : `<div class="ew-actions"><button type="button" class="ew-btn" data-act="goto">Go to</button><button type="button" class="ew-btn danger" data-act="delete">Delete</button></div>`;
        h += `<div class="ew-tabs wc-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" class="${WS.tab === k ? 'on' : ''}" aria-selected="${WS.tab === k}">${l}</button>`).join('')}</div>`;
        h += WS.tab === 'morph' ? morphHtml(c) : WS.tab === 'sub' ? substrateHtml(c) : WS.tab === 'flow' ? flowHtml(c) : WS.tab === 'checks' ? checksHtml(c) : WS.tab === 'export' ? exportHtml(c) : reachHtml(c); }
      else h += '<h4>Export and open</h4>' + exportHtml(null); }
    body.innerHTML = h; body.scrollTop = keep;
    if (focusKey) { const el = [...body.querySelectorAll('input,select')].find((x) => ['data-k', 'data-l', 'data-u', 'data-uk', 'data-sec', 'data-sk', 'data-p', 'data-pk', 'data-g', 'data-mix', 'data-cls', 'data-skp', 'data-ske'].map((a) => x.getAttribute(a)).join('|') === focusKey); if (el) el.focus({ preventScroll: true }); }
    dock.hidden = !(WS.dock.open && WS.mode === 'design' && c && c.res); drawDock(); drawXsPrev(); if (window.TerrainStudioSync) TerrainStudioSync();
  }

  /* ---------------------------------------------------------------- form events */
  const val = (t) => (t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? t.value : t.type === 'text' ? t.value : t.value === '' || !Number.isFinite(+t.value) ? null : +t.value);
  let mixT = 0;
  panel.addEventListener('input', (e) => {
    const t = e.target, c = cur(), d = t.dataset;
    if (d.skp || d.ske) { const k = d.skp || d.ske, v = t.tagName === 'SELECT' ? t.value : +t.value, o = t.nextElementSibling; if (o && o.tagName === 'OUTPUT') o.textContent = k === 'width' ? fmt(v, 1) + ' m' : k === 'depth' ? fmt(v, 2) + ' m' : k === 'meander' ? '×' + fmt(v, 2) : k === 'stage' ? Math.round(v * 100) + ' %' : v > 0.05 ? 'coarser' : v < -0.05 ? 'finer' : 'by character';
      if (d.skp) WS.skP[k] = v; else { const s = WS.sk[WS.skSel]; if (s) { s[k] = v; skSave(); refreshWater(true); } } return; }
    if (d.g) { WS.gen[d.g] = val(t); return; }
    if (!c) return;
    if (d.k) { let v = val(t); if (d.json) { try { v = JSON.parse(t.value); } catch (err) { return; } } if (t.tagName === 'SELECT' || t.type === 'checkbox') { setTerrain({ [d.k]: v }, true); render(); } else setTerrain({ [d.k]: v }); return; }
    if (d.l) { const v = val(t); if (d.l === 'name') { c.P.name = v; if (c.op.params !== c.P) c.op.params.name = v; if (c.committed) EW.persist(); return; } setLight({ [d.l]: v }); if (t.tagName === 'SELECT') render(); return; }
    if (d.u != null && d.uk) { const units = clone(c.P.units || []), u = units[+d.u]; if (!u) return; u[d.uk] = val(t); if (u.s1 > u.s0) setTerrain({ units }); return; }
    if (d.sec != null && d.sk) { const sections = clone(c.P.sections || []); sections[+d.sec][d.sk] = val(t); setTerrain({ sections }); return; }
    if (d.p != null && d.pk) { const substrate = clone(c.P.substrate || []); substrate[+d.p][d.pk] = val(t); WS.openPatch = +d.p; setLight({ substrate }); return; }
    if (d.mix) { const v = +t.value, o = t.nextElementSibling; clearTimeout(mixT); const apply = () => { const tag = d.mix; if (tag === 'bed') setLight({ bedMix: { ...(c.P.bedMix || {}), [d.cls]: v } }); else if (tag === 'bank') setLight({ bankMix: { ...(c.P.bankMix || {}), [d.cls]: v } });
        else if (tag.startsWith('patch:')) { const substrate = clone(c.P.substrate || []), p = substrate[+tag.slice(6)]; p.mix = { ...(p.mix || {}), [d.cls]: v }; setLight({ substrate }); }
        else if (tag.startsWith('unit:')) { const units = clone(c.P.units || []), u = units[+tag.slice(5)]; u.mix = { ...(u.mix || WC.UNIT_MIX[u.type]), [d.cls]: v }; setLight({ units }); } };
      if (o) o.textContent = v + ' (…)'; mixT = setTimeout(apply, 180); return; }
    if (d.accept) { const s = new Set(c.P.accept || []); if (t.checked) s.add(d.accept); else s.delete(d.accept); setTerrain({ accept: [...s] }, true); }
  });
  panel.addEventListener('change', async (e) => {
    const t = e.target; if (t.id === 'wcPreset') { const p = WC.PRESETS.find((q) => q.id === t.value); if (!p) return; const c = cur(); if (c) setTerrain(clone(p.params), true); else Object.assign(E.P.watercourse, clone(p.params)); showToast(`${p.label}: ${p.context}. A starting point, not a standard.`); render(); return; }
    if (t.id === 'wcImport') { const f = t.files[0]; t.value = ''; if (f) importLine(await f.text()); return; }
    if (t.id === 'wcOpen') { const f = t.files[0]; t.value = ''; if (f) openDesign(await f.text()); }
  });
  panel.addEventListener('toggle', (e) => { const d = e.target; if (d.classList && d.classList.contains('wc-unit') && d.open && d.dataset.uid) WS.openUnit = d.dataset.uid; }, true);
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act],[data-mode],[data-tab],#wcClose,#wcFold,#wcDockBtn,#wcLock'); if (!b) return; const c = cur(), d = b.dataset;
    if (b.id === 'wcLock') return setLock();
    if (b.id === 'wcClose') return show(false); if (b.id === 'wcFold') { panel.classList.toggle('folded'); return; } if (b.id === 'wcDockBtn') { WS.dock.open = !WS.dock.open; render(); return; }
    if (d.mode) { WS.mode = d.mode; WS.paint = null; WS.placing = null; if (d.mode === 'design') EW.host(true); else EW.host(false); render(); planRedraw(); if (OS) OS.editorHead(); return; }
    if (d.tab) { WS.tab = d.tab; render(); return; }
    switch (d.act) {
      case 'paint': setPaint(WS.paint === 'design' ? null : 'design'); break;
      case 'points': WS.paint = null; EW.host(true); EW.setTool('watercourse'); showToast('Click the centreline point by point (start upstream or down; it is turned to run downstream). Double-click or Enter to finish.'); render(); break;
      case 'import': $w('wcImport').click(); break;
      case 'enhance': WS.placing = WS.placing === 'enhance' ? null : 'enhance'; WS.paint = null; if (WS.placing) showToast('Click a mapped or modelled watercourse in 3D or on the plan'); render(); planRedraw(); break;
      case 'pick': { const i = +d.i; if (E.pv && E.editing !== i) EW.cancel(); EW.select(i); WS.s = cl(WS.s, 0, (WC.result(E.ops[i]) || { A: { L: 0 } }).A.L); render(); lines3d(); break; }
      case 'unitgo': { const u = c && c.P.units[+d.k]; if (u) { WS.s = (u.s0 + u.s1) / 2; WS.openUnit = u.id; WS.tab = 'morph'; render(); lines3d(); planRedraw(); } break; }
      case 'apply': EW.apply(); break; case 'cancel': EW.cancel(); break; case 'goto': if (c) EW.goTo(c.op); break;
      case 'delete': if (c && c.committed) { const was = E.ops.slice(); EW.setOps(E.ops.filter((o, q) => q !== c.idx)); void was; showToast('Watercourse removed · Undo (Ctrl+Z in Earthworks) brings it back'); } break;
      case 'secadd': if (c) setTerrain({ sections: (c.P.sections || []).concat([{ s: +WS.s.toFixed(2), bankfullWidth: c.P.bankfullWidth, bankfullDepth: c.P.bankfullDepth }]).sort((a, b2) => a.s - b2.s) }, true); break;
      case 'secdel': if (c) setTerrain({ sections: c.P.sections.filter((q, k) => k !== +d.k) }, true); break;
      case 'place': WS.placing = WS.placing === d.type ? null : d.type; WS.paint = null; if (WS.placing) showToast(`Click the channel where the ${WC.UNITS[d.type].label.toLowerCase()} goes, in 3D or on the plan`); render(); planRedraw(); break;
      case 'addhere': addUnit(d.type, WS.s); break;
      case 'udel': e.preventDefault(); if (c) setTerrain({ units: c.P.units.filter((q, k) => k !== +d.k) }, true); break;
      case 'uclear': if (c) setTerrain({ units: [] }, true); break;
      case 'umix': if (c) { const units = clone(c.P.units), u = units[+d.k]; if (u.mix) { delete u.mix; WS.mixUnit = null; setLight({ units }); } else { WS.mixUnit = +d.k; WS.tab = 'sub'; render(); } } break;
      case 'generate': if (c && c.res) { const units = WC.generate(c.res, { ...WS.gen, seed: WS.gen.seed }); setTerrain({ units }, true); showToast(`${units.length} units generated (${WC.MORPH_TEMPLATES[WS.gen.kind]}, seed ${WS.gen.seed}) · preview, then Apply`); } break;
      case 'padd': if (c) { const s0 = cl(WS.s - 5, 0, 1e9), substrate = (c.P.substrate || []).concat([{ id: 'sub-' + Date.now().toString(36), s0: +s0.toFixed(1), s1: +(WS.s + 5).toFixed(1), zone: 'bed', mix: { cobble: 50, gravel: 40, sand: 10 } }]); WS.openPatch = substrate.length - 1; setLight({ substrate }); render(); } break;
      case 'pdel': e.preventDefault(); if (c) { setLight({ substrate: c.P.substrate.filter((q, k) => k !== +d.k) }); render(); } break;
      case 'goto-s': WS.s = +d.s; WS.dock.open = true; render(); lines3d(); planRedraw(); break;
      case 'x-geo': exportGeo(c); break; case 'x-prof': exportProfile(c); break; case 'x-xs': exportSections(c); break; case 'x-sub': exportSubstrate(c); break;
      case 'x-json': download(fname('design', 'json'), JSON.stringify(designFile(), null, 1), 'application/json'); break; case 'x-open': $w('wcOpen').click(); break;
      case 'x-earth': EW.show(true); E.tab = 'export'; E.collapsed = false; EW.render(); break;
      case 'skpaint': setPaint(WS.paint === 'sketch' ? null : 'sketch'); break; case 'skundo': skUndo(); break; case 'skredo': skRedo(); break;
      case 'skclear': skSet([], 'Sketches cleared · Undo brings them back'); WS.skSel = -1; break;
      case 'sksel': WS.skSel = WS.skSel === +d.i ? -1 : +d.i; render(); planRedraw(); break;
      case 'skdel': WS.skSel = -1; skSet(WS.sk.filter((s, i) => i !== +d.i)); break;
      case 'skpromote': promote(+d.i); break;
    }
  });
  function setPaint(kind) { WS.paint = kind; WS.placing = null; if (kind === 'design') { EW.host(true); EW.setTool('watercourse'); showToast('Drag along the terrain in 3D or on the plan to paint the centreline'); } else if (kind === 'sketch') showToast('Drag along the terrain in 3D or on the plan to sketch a stream'); render(); planRedraw(); }
  function promote(i) {
    const k = WS.sk[i]; if (!k) return; WS.mode = 'design'; WS.paint = null; Object.assign(E.P.watercourse, clone(WC.DEFAULTS), { name: k.name.replace(/^Sketch/, 'Watercourse'), bankfullWidth: +k.width.toFixed(2), bankfullDepth: +k.depth.toFixed(2), template: 'u', id: null });
    EW.beginLine('watercourse', k.pts); showToast('The sketch, as a design: preview with volumes and checks, then Apply. The sketch stays until you delete it.'); render();
  }
  if (OS) new MutationObserver(() => { if (!panel.hidden && WS.open) render(); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('keydown', (e) => { if (!WS.open || e.defaultPrevented) return; const ae = document.activeElement, tag = (ae?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Escape' && (WS.paint || WS.placing || WS.cap)) { WS.paint = null; WS.placing = null; WS.cap = null; render(); planRedraw(); e.preventDefault(); return; }
    if (WS.mode === 'sketch' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.shiftKey ? skRedo() : skUndo(); e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  /* ---------------------------------------------------------------- the engine's changes come back here */
  let lastSig = '';
  window.addEventListener('ozone-earth', () => {
    const c = cur(); // a centreline lengthened or shortened: features keep their place on the channel (stretched with it)
    if (c && c.live && c.res && WS.stretch) { const L = c.res.A.L, L0 = c.P.L0; if (!isNum(L0)) c.P.L0 = +L.toFixed(3); else if (Math.abs(L - L0) > 0.5) { const f = L / L0, sc = (v) => +(v * f).toFixed(2);
        const ch = { L0: +L.toFixed(3), units: (c.P.units || []).map((u) => ({ ...u, s0: sc(u.s0), s1: sc(u.s1) })), sections: (c.P.sections || []).map((q) => ({ ...q, s: sc(q.s) })), controls: (c.P.controls || []).map((q) => ({ ...q, s: sc(q.s) })), substrate: (c.P.substrate || []).map((q) => ({ ...q, s0: sc(q.s0), s1: sc(q.s1) })) };
        Object.assign(E.P.watercourse, ch); EW.previewSoon(); } }
    if (c && c.res) WS.s = cl(WS.s, 0, c.res.A.L);
    const sig = [E.rev, E.pv ? E.pv.op && E.pv.op.type : '', E.pv && E.pv.res ? E.pv.res.stats && E.pv.res.stats.cutM3 : '', E.selected].join('|');
    if (sig !== lastSig) { lastSig = sig; if (E.pv && E.pv.op && E.pv.op.type === 'watercourse') refreshWater(false); else if (!E.pv && designs().length) refreshWater(false); }
    if (c && c.res && WS.paint === 'design' && E.pv) WS.paint = null; // painted: now previewed
    if (WS.open) { render(); lines3d(); }
  });

  /* ================================================================ the dock: profile, cross-section, hydraulics, volumes */
  const chart = $w('wcChart'), dhtml = $w('wcDHtml'), stIn = $w('wcStation');
  let geo = null; // the last profile chart's mapping, for picking
  dock.addEventListener('click', (e) => { const b = e.target.closest('[data-dtab],[data-dact]'); if (!b) return; if (b.dataset.dtab) { WS.dock.tab = b.dataset.dtab; drawDock(); return; } dockAct(b.dataset.dact); });
  stIn.addEventListener('input', () => { const c = cur(); if (!c || !c.res) return; WS.s = +stIn.value / 1000 * c.res.A.L; drawDock(); drawXsPrev(); lines3d(); planRedraw(); });
  function dockAct(a) {
    const c = cur(); if (!c || !c.res) return; const A = c.res.A;
    if (a === 'controls') { setTerrain({ profile: 'controls', controls: toControls(A) }, true); showToast('The profile as control points: drag them, double-click to add one, right-click to remove one'); }
    else if (a === 'fit') { setTerrain({ profile: 'depth', fall: true }, true); showToast('The bed fitted to the terrain: bankfull depth below the lower bank, holding a continuous fall'); }
    else if (a === 'grade') { const g = +((A.base[0] - A.base[A.n - 1]) / A.L * 100).toFixed(3), v = prompt('Target bed grade (%), falling downstream, from the upstream invert ' + A.base[0].toFixed(2) + ' m', g); if (v == null || !Number.isFinite(+v)) return; setTerrain({ profile: 'grade', gradePct: +v, zStart: +A.base[0].toFixed(3) }, true); }
    else if (a === 'smooth') { const ctl = (c.P.controls || []).length >= 2 ? c.P.controls : toControls(A); setTerrain({ profile: 'controls', controls: simplifyControls(ctl, 0.08) }, true); }
    else if (a === 'inverts') { const ctl = (c.P.controls || []).length >= 2 ? clone(c.P.controls) : toControls(A), u = prompt('Upstream invert (m)', ctl[0].z.toFixed(2)); if (u == null) return; const d = prompt('Downstream invert (m)', ctl[ctl.length - 1].z.toFixed(2)); if (d == null) return;
      if (Number.isFinite(+u)) ctl[0].z = +u; if (Number.isFinite(+d)) ctl[ctl.length - 1].z = +d; setTerrain({ profile: 'controls', controls: ctl }, true); }
  }
  // Douglas–Peucker on the base profile: the grade breaks, at most ~14 points.
  function simplifyControls(pts, tol) { const P2 = pts.map((p) => [p.s, p.z * 50]); let out = SC.simplify(P2, tol * 50); while (out.length > 14) { tol *= 1.5; out = SC.simplify(P2, tol * 50); } return out.map((p) => ({ s: +p[0].toFixed(2), z: +(p[1] / 50).toFixed(3) })); }
  function toControls(A) { const pts = []; for (let i = 0; i < A.n; i += Math.max(1, Math.round(1 / A.ds))) pts.push({ s: A.s[i], z: A.base[i] }); pts.push({ s: A.L, z: A.base[A.n - 1] }); return simplifyControls(pts, 0.02); }
  function drawDock() {
    if (dock.hidden) return; const c = cur(); if (!c || !c.res) return; const res = c.res, A = res.A;
    for (const b of dock.querySelectorAll('[data-dtab]')) { const on = b.dataset.dtab === WS.dock.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    stIn.value = Math.round(WS.s / Math.max(1e-6, A.L) * 1000); $w('wcStationLbl').textContent = `${fmt(WS.s, 1)} m of ${fmt(A.L, 0)} m`;
    const tools = $w('wcDTools'); tools.innerHTML = WS.dock.tab === 'profile' ? `<button type="button" class="ew-btn" data-dact="controls" title="Turn the profile into control points to drag">Edit points</button><button type="button" class="ew-btn" data-dact="fit" title="Fit the bed to the terrain: bankfull depth below the lower bank">Fit to terrain</button><button type="button" class="ew-btn" data-dact="grade" title="A constant target grade">Set grade</button><button type="button" class="ew-btn" data-dact="smooth" title="Fewer, smoother grade changes">Smooth</button><button type="button" class="ew-btn" data-dact="inverts" title="Anchor the upstream and downstream inverts">Inverts</button>` : '';
    const html = WS.dock.tab === 'volumes'; chart.hidden = html; dhtml.hidden = !html;
    if (html) { dhtml.innerHTML = volumesHtml(c); return; }
    if (WS.dock.tab === 'section') drawSection(chart, res, WS.s, 150); else if (WS.dock.tab === 'flow') drawFlow(chart, res); else drawProfile(chart, res, c);
  }
  function setupCanvas(cv, h) { if (window.OzoneChartH && cv.closest('.wc-dock')) h = window.OzoneChartH; const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 600; cv.width = W * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0b1513'; g.fillRect(0, 0, W, h); g.font = '10px DM Sans, system-ui, sans-serif'; return { g, W, H: h }; }
  function drawProfile(cv, res, c) {
    const rows = WC.profileRows(res, E.G, E.source), A = res.A, { g, W, H } = setupCanvas(cv, 168), L0 = 40, R0 = 8, T = 16, B = 18; if (rows.length < 2) return;
    let lo = Infinity, hi = -Infinity; for (const r of rows) for (const v of [r.source, r.existing, r.bed, r.bankfull, r.wse, r.bankTop]) if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const pad = Math.max(0.2, (hi - lo) * 0.08); lo -= pad; hi += pad;
    const X = (s) => L0 + s / Math.max(1e-6, A.L) * (W - L0 - R0), Y = (z) => T + (hi - z) / (hi - lo) * (H - T - B), Sx = (x) => (x - L0) / (W - L0 - R0) * A.L, Zy = (y) => hi - (y - T) / (H - T - B) * (hi - lo); geo = { X, Y, Sx, Zy };
    for (const u of A.units) { g.fillStyle = (UNIT_COL[u.type] || '#fff') + '30'; g.fillRect(X(u.s0), T, X(u.s1) - X(u.s0), H - T - B); g.fillStyle = UNIT_COL[u.type]; g.fillRect(X(u.s0), T - 5, X(u.s1) - X(u.s0), 3); }
    // cut and fill against the source along the thalweg
    for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1], src = (a.source + b.source) / 2, des = (a.bed + b.bed) / 2; if (!isNum(src)) continue; g.fillStyle = des < src ? '#d9643c55' : '#3f7fc455'; g.fillRect(X(a.s), Y(Math.max(src, des)), X(b.s) - X(a.s) + 0.5, Math.abs(Y(des) - Y(src))); }
    // water between bed and surface
    g.beginPath(); rows.forEach((r, q) => q ? g.lineTo(X(r.s), Y(r.wse ?? r.bed)) : g.moveTo(X(r.s), Y(r.wse ?? r.bed))); for (let q = rows.length - 1; q >= 0; q--) g.lineTo(X(rows[q].s), Y(rows[q].bed)); g.closePath(); g.fillStyle = '#3fa9ff55'; g.fill();
    const line = (key, col, w, dash) => { g.beginPath(); let st = false; for (const r of rows) { const v = r[key]; if (!isNum(v)) continue; st ? g.lineTo(X(r.s), Y(v)) : g.moveTo(X(r.s), Y(v)); st = true; } g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    line('source', '#b9c4bf', 1.1, [4, 3]); if (rows.some((r) => Math.abs(r.existing - r.source) > 0.02)) line('existing', '#8fa39b', 1, [1, 2]); line('bankTop', '#c9b48a', 0.8, [2, 3]); line('bankfull', '#ffcf6b', 1.2, [6, 3]); line('base', '#d8f58a66', 1, [2, 2]); line('wse', '#7fd0ff', 1.5); line('bed', '#d8f58a', 2);
    // adverse segments outside units, in red
    g.strokeStyle = '#ff6b5a'; g.lineWidth = 2.5; for (let q = 1; q < rows.length; q++) if (rows[q].bed > rows[q - 1].bed + 0.003 && !rows[q].unit && !rows[q - 1].unit) { g.beginPath(); g.moveTo(X(rows[q - 1].s), Y(rows[q - 1].bed)); g.lineTo(X(rows[q].s), Y(rows[q].bed)); g.stroke(); }
    const P = c.P; if (P.profile === 'controls') { const ctl = (P.controls || []).slice().sort((a, b) => a.s - b.s); g.textAlign = 'center'; for (let q = 0; q < ctl.length; q++) { const p = ctl[q]; g.beginPath(); g.arc(X(p.s), Y(p.z), 5, 0, 6.283); g.fillStyle = WS.drag && WS.drag.k === q ? '#ffffff' : '#d8f58a'; g.fill(); g.strokeStyle = '#0b1513'; g.lineWidth = 1.5; g.stroke();
        if (q) { const pr = ctl[q - 1], gr = (pr.z - p.z) / Math.max(1e-6, p.s - pr.s) * 100; g.fillStyle = gr < 0 ? '#ff9d8a' : '#e6efe9'; g.fillText(fmt(gr, 2) + ' %', (X(pr.s) + X(p.s)) / 2, (Y(pr.z) + Y(p.z)) / 2 - 8); } } }
    g.strokeStyle = '#ffffffaa'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(WS.s), T); g.lineTo(X(WS.s), H - B); g.stroke();
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo + pad, (lo + hi) / 2, hi - pad]) g.fillText(z.toFixed(1), L0 - 4, Y(z)); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let s = 0; s <= A.L; s += niceStep(A.L)) g.fillText(s.toFixed(0), X(s), H - 5);
    const ve = ((H - T - B) / (hi - lo)) / ((W - L0 - R0) / A.L); g.textAlign = 'left'; g.fillStyle = '#e6efe9'; g.fillText(`Profile, upstream → downstream · vertical ×${ve >= 10 ? ve.toFixed(0) : ve.toFixed(1)}`, L0, 11);
    legend(g, W, [['#b9c4bf', 'source', true], ['#ffcf6b', 'bankfull', true], ['#d8f58a', 'thalweg'], ['#7fd0ff', 'water']]);
  }
  const niceStep = (L) => { const r = L / 6, p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= r) || r; };
  function legend(g, W, items) { let x = W - 8; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; for (let k = items.length - 1; k >= 0; k--) { const [col, lab, dash] = items[k]; g.fillStyle = '#cfdcd6'; g.fillText(lab, x, 11); x -= g.measureText(lab).width + 4; g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ? [4, 2] : []); g.beginPath(); g.moveTo(x - 14, 7); g.lineTo(x, 7); g.stroke(); g.setLineDash([]); x -= 24; } }
  function sectionData(res, s, half) {
    const A = res.A, i = cl(Math.round(s / A.ds), 0, A.n - 1), sec = {}, out = [], step = Math.max(0.1, half / 120);
    for (let o = half; o >= -half - 1e-9; o -= step) { const x = A.x[i] + A.nx[i] * o, z = A.z[i] + A.nz[i] * o; WC.section(A, res.P, A.s[i], o, sec); out.push({ o, src: SC.sample(E.G, E.source, x, z), des: SC.sample(E.G, E.display, x, z), zone: sec.zone }); }
    let wse = null; const H = res.hyd; if (H) { let best = H.rows[0]; for (const r of H.rows) if (Math.abs(r.X.s - A.s[i]) < Math.abs(best.X.s - A.s[i])) best = r; wse = best.wse; }
    return { i, rows: out, wse, zBF: A.zBF[i], zT: A.bed[i] };
  }
  function drawSection(cv, res, s, h) {
    const A = res.A, half = cl(A.bankfullWidth[cl(Math.round(s / A.ds), 0, A.n - 1)] * 0.9 + A.benchWidth[0] + 2.5, 3, 80), d = sectionData(res, s, half), { g, W, H } = setupCanvas(cv, h), L0 = 40, R0 = 8, T = 16, B = 18;
    // the height range fits the channel and its banks (the valley side beyond is clipped), so the section reads
    const BWs = A.bankfullWidth[d.i] * A.wf[d.i], inner = d.rows.filter((r) => Math.abs(r.o) <= BWs / 2 + 1.5); let lo = Infinity, hi = -Infinity; for (const r of inner.length ? inner : d.rows) { lo = Math.min(lo, r.src, r.des); hi = Math.max(hi, r.src, r.des); } if (d.wse != null) hi = Math.max(hi, d.wse); hi = Math.max(hi, d.zBF + 0.3); const padZ = Math.max(0.15, (hi - lo) * 0.12); lo -= padZ; hi += padZ;
    g.save(); g.beginPath(); g.rect(L0, T, W - L0 - R0, H - T - B); g.clip();
    // equal scales where they fit; otherwise exaggerated, and said so
    const X = (o) => L0 + (half - o) / (2 * half) * (W - L0 - R0), Y = (z) => T + (hi - z) / (hi - lo) * (H - T - B);
    for (let q = 0; q < d.rows.length - 1; q++) { const a = d.rows[q], b = d.rows[q + 1], dd = (a.des + b.des) / 2 - (a.src + b.src) / 2; if (Math.abs(dd) < 0.01) continue; g.fillStyle = dd < 0 ? '#d9643c66' : '#3f7fc466'; g.fillRect(X(a.o), Y(Math.max(a.src, a.des)), X(b.o) - X(a.o) + 0.5, Math.abs(Y(a.des) - Y(a.src))); }
    if (d.wse != null) { g.beginPath(); let on = false; for (const r of d.rows) { if (r.des < d.wse) { if (!on) { g.moveTo(X(r.o), Y(d.wse)); on = true; } g.lineTo(X(r.o), Y(r.des)); } else if (on) { g.lineTo(X(r.o), Y(d.wse)); g.closePath(); g.fillStyle = '#3fa9ff66'; g.fill(); g.beginPath(); on = false; } } if (on) { g.closePath(); g.fillStyle = '#3fa9ff66'; g.fill(); } }
    const line = (k, col, w, dash) => { g.beginPath(); d.rows.forEach((r, q) => q ? g.lineTo(X(r.o), Y(r[k])) : g.moveTo(X(r.o), Y(r[k]))); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    line('src', '#b9c4bf', 1.1, [4, 3]); line('des', '#d8f58a', 2);
    g.strokeStyle = '#ffcf6b'; g.setLineDash([6, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(L0, Y(d.zBF)); g.lineTo(W - R0, Y(d.zBF)); g.stroke(); g.setLineDash([]); g.restore();
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo + padZ, (lo + hi) / 2, hi - padZ]) g.fillText(z.toFixed(2), L0 - 4, Y(z)); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const o of [half, half / 2, 0, -half / 2, -half]) g.fillText((o > 0 ? '+' : '') + o.toFixed(1), X(o), H - 5);
    const ve = ((H - T - B) / (hi - lo)) / ((W - L0 - R0) / (2 * half)); g.textAlign = 'left'; g.fillStyle = '#e6efe9'; g.fillText(`At ${fmt(s, 1)} m, looking downstream: LEFT bank ← → RIGHT bank · vertical ×${ve >= 10 ? ve.toFixed(0) : ve.toFixed(1)}`, L0, 11);
    legend(g, W, [['#b9c4bf', 'source', true], ['#d8f58a', 'design'], ['#ffcf6b', 'bankfull', true], ['#3fa9ff', 'water']]);
  }
  function drawXsPrev() { const cv = $w('wcXsPrev'), c = cur(); if (!cv || !c || !c.res) return; drawSection(cv, c.res, WS.s, 120); }
  function drawFlow(cv, res) {
    const H = res.hyd, { g, W, H: Hh } = setupCanvas(cv, 168), L0 = 40, R0 = 34, T = 16, B = 18, A = res.A; if (!H) return; const rows = H.rows;
    const ymax = Math.max(0.1, ...rows.map((r) => Math.max(r.depth, r.V))) * 1.1, fmax = Math.max(1.2, ...rows.map((r) => r.Fr)) * 1.1, X = (s) => L0 + s / A.L * (W - L0 - R0), Y = (v) => T + (1 - v / ymax) * (Hh - T - B), Yf = (f) => T + (1 - f / fmax) * (Hh - T - B);
    for (const r of rows) if (r.pooled) { g.fillStyle = '#3d8fe022'; g.fillRect(X(r.X.s) - 1, T, 3, Hh - T - B); }
    g.strokeStyle = '#ffffff33'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(L0, Yf(1)); g.lineTo(W - R0, Yf(1)); g.stroke(); g.setLineDash([]);
    const ln = (f, col, yf) => { g.beginPath(); rows.forEach((r, q) => q ? g.lineTo(X(r.X.s), (yf || Y)(f(r))) : g.moveTo(X(r.X.s), (yf || Y)(f(r)))); g.strokeStyle = col; g.lineWidth = 1.6; g.stroke(); };
    ln((r) => r.depth, '#7fd0ff'); ln((r) => r.V, '#d8f58a'); ln((r) => r.Fr, '#ff9d2e', Yf);
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const v of [0, ymax / 2, ymax]) g.fillText(v.toFixed(2), L0 - 4, Y(v)); g.textAlign = 'left'; for (const f of [0, 1, fmax]) g.fillText('Fr ' + f.toFixed(1), W - R0 + 3, Yf(f));
    g.strokeStyle = '#ffffffaa'; g.beginPath(); g.moveTo(X(WS.s), T); g.lineTo(X(WS.s), Hh - B); g.stroke(); g.textBaseline = 'alphabetic'; g.fillStyle = '#e6efe9'; g.fillText(`Indicative, at ${fmt(H.Q, 2)} m³/s: depth (m), velocity (m/s), Froude · shaded: pooled`, L0, 11);
    legend(g, W - R0 + 30, [['#7fd0ff', 'depth'], ['#d8f58a', 'velocity'], ['#ff9d2e', 'Froude']]);
  }
  function volumesHtml(c) {
    const r = c.live ? E.pv.res : E.results[c.idx], m = r && r.meta; if (!m || !m.byZone) return '<p class="ew-note">Not evaluated yet.</p>'; const T = r.stats || {};
    const z = m.byZone, rowz = (l, o) => `<tr><th>${l}</th><td>${vol(o.cutM3)}</td><td>${vol(o.fillM3)}</td></tr>`;
    let h = `<div class="wc-vols"><table class="ew-stats ew-cmp"><tr><th></th><td>Cut</td><td>Fill</td></tr>${rowz('Bankfull channel (bed and banks)', z.channel)}${rowz('Floodplain benches', z.bench)}${rowz('Banks above bankfull (tie-in)', z.tie)}<tr><th><b>This watercourse</b></th><td><b>${vol(T.cutM3)}</b></td><td><b>${vol(T.fillM3)}</b></td></tr></table>`;
    h += `<table class="ew-stats ew-cmp"><tr><th>By unit</th><td>Cut</td><td>Fill</td></tr>${Object.entries(m.byUnit || {}).map(([k, o]) => `<tr><th><i class="ew-sw" style="background:${UNIT_COL[o.type] || '#888'}"></i>${o.type === 'reach' ? 'Between units' : esc((WC.UNITS[o.type] || {}).label || o.type) + ' ' + esc(k)}</th><td>${vol(o.cutM3)}</td><td>${vol(o.fillM3)}</td></tr>`).join('')}</table></div>
      <p class="ew-note">Prism method on the surface grid (${fmt(E.G.cx * E.G.cz, 2)} m² cells), against the surface this watercourse was applied to — the same arithmetic as every Earthworks operation. Never from the rendered mesh. No bulking, shrinkage or compaction.</p>`;
    return h;
  }
  // the profile chart: click picks a station; control points drag; double-click adds one; right-click removes one
  chart.addEventListener('pointerdown', (e) => {
    if (WS.dock.tab !== 'profile' || !geo) return; const c = cur(); if (!c || !c.res) return; const r = chart.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (c.P.profile === 'controls') { const ctl = (c.P.controls || []).slice().sort((a, b) => a.s - b.s); const k = ctl.findIndex((p) => Math.hypot(geo.X(p.s) - x, geo.Y(p.z) - y) < 8);
      if (k >= 0) { if (e.button === 2) { if (ctl.length > 2) { ctl.splice(k, 1); setTerrain({ controls: ctl }, true); } return; } WS.drag = { k, ctl }; try { chart.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } return; } }
    WS.s = cl(geo.Sx(x), 0, c.res.A.L); drawDock(); drawXsPrev(); lines3d(); planRedraw();
  });
  chart.addEventListener('pointermove', (e) => { const d = WS.drag; if (!d || !geo) return; const r = chart.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = cur(); if (!c) return; const L = c.res.A.L, p = d.ctl[d.k];
    p.z = +geo.Zy(y).toFixed(3); if (d.k > 0 && d.k < d.ctl.length - 1) p.s = +cl(geo.Sx(x), d.ctl[d.k - 1].s + 0.5, d.ctl[d.k + 1].s - 0.5).toFixed(2); else p.s = d.k === 0 ? 0 : +L.toFixed(2); setTerrain({ controls: d.ctl }); });
  chart.addEventListener('pointerup', () => { if (WS.drag) { WS.drag = null; EW.preview(); } });
  chart.addEventListener('dblclick', (e) => { if (WS.dock.tab !== 'profile' || !geo) return; const c = cur(); if (!c || !c.res) return; const r = chart.getBoundingClientRect(), s = cl(geo.Sx(e.clientX - r.left), 0.5, c.res.A.L - 0.5), z = +geo.Zy(e.clientY - r.top).toFixed(3);
    const ctl = c.P.profile === 'controls' && (c.P.controls || []).length >= 2 ? clone(c.P.controls) : toControls(c.res.A); ctl.push({ s: +s.toFixed(2), z }); ctl.sort((a, b) => a.s - b.s); setTerrain({ profile: 'controls', controls: ctl }, true); });
  chart.addEventListener('contextmenu', (e) => { if (WS.dock.tab === 'profile') e.preventDefault(); });

  /* ================================================================ import, export, persistence of the design file */
  const fname = (what, ext) => `ozone-watercourse-${what}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  function download(fn, text, type) { const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = fn; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); showToast('Saved ' + fn); }
  const mPerDeg = (lat) => { const p = lat * Math.PI / 180; return { lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; };
  const toGeo = (p) => (S.georef ? EW.lonLat(p) : [+p[0].toFixed(3), +(-p[1]).toFixed(3)]);
  function fromGeo(c) { if (S.georef && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90) { const m = mPerDeg(S.origin[0]); return [(c[0] - S.origin[1]) * m.lon, -(c[1] - S.origin[0]) * m.lat]; } return [c[0], -c[1]]; }
  function importLine(text) {
    try { const o = JSON.parse(text), feats = o.type === 'FeatureCollection' ? o.features : o.type === 'Feature' ? [o] : [{ geometry: o }], lines = [];
      for (const f of feats) { const g = f && f.geometry; if (!g) continue; if (g.type === 'LineString') lines.push({ c: g.coordinates, p: f.properties || {} }); else if (g.type === 'MultiLineString') for (const c of g.coordinates) lines.push({ c, p: f.properties || {} }); }
      if (!lines.length) throw new Error('no LineString in that file'); const pts = lines[0].c.map(fromGeo).filter(onTerrain); if (pts.length < 2) throw new Error('the line does not lie on this terrain');
      if (lines[0].p.name) E.P.watercourse.name = String(lines[0].p.name); EW.beginLine('watercourse', pts); WS.mode = 'design'; render();
      showToast(`Imported ${lines.length > 1 ? 'the first of ' + lines.length + ' lines' : 'the line'} (${Math.round(SC.lineIndex(pts).L)} m) · preview, then Apply`); } catch (err) { showToast('Could not import that line: ' + err.message); }
  }
  function designFile() { return { format: 'ozone-watercourse/1', engine: 'HRDEMWatercourse ' + WC.VERSION, written: new Date().toISOString(), terrain: { source: S.source, originLatLon: S.georef ? S.origin : null, widthM: S.width, depthM: S.depth, verticalDatum: EW.datum(), horizontal: 'pts are [x east, z SOUTH] metres on the square’s local plane' },
    watercourses: E.ops.map((op, i) => ({ op, i })).filter((d) => d.op.type === 'watercourse').map(({ op, i }) => ({ earthworksIndex: i, type: op.type, pts: op.pts, params: op.params })), sketches: WS.sk, note: 'Designs are Earthworks operations: they replay on the same source in the order of the operation log. Sketches are visual only.' }; }
  function openDesign(text) {
    try { const o = JSON.parse(text); if (!o || o.format !== 'ozone-watercourse/1') throw new Error('not a watercourse design file'); EW.bind(); const add = (o.watercourses || []).map((w) => ({ type: 'watercourse', pts: w.pts, params: w.params }));
      const bad = add.map((x) => SC.validate(E.G, x)).filter((v) => v.length); if (bad.length) throw new Error(bad[0][0]); if (add.length) EW.setOps(E.ops.concat(add)); if (Array.isArray(o.sketches)) skSet(WS.sk.concat(o.sketches));
      showToast(`Opened ${add.length} design${add.length === 1 ? '' : 's'} and ${(o.sketches || []).length} sketch${(o.sketches || []).length === 1 ? '' : 'es'}`); } catch (err) { showToast('Could not open that design: ' + err.message); }
  }
  function exportGeo(c) {
    if (!c || !c.res) return; const res = c.res, A = res.A, P = c.P, poly = WC.polygons(res), ring = (r) => r.map(toGeo), H = res.hyd, base = { watercourse: P.name, vdatum: EW.datum(), crs: S.georef ? 'EPSG:4326 (local projection)' : 'local metres, x east, y north' };
    const f = [{ type: 'Feature', properties: { ...base, layer: 'centreline', length_m: +A.L.toFixed(2), template: P.template, bankfull_w_m: P.bankfullWidth, bankfull_d_m: P.bankfullDepth, left_hv: P.leftHV, right_hv: P.rightHV, profile: P.profile, base_grade_pct: +((A.base[0] - A.base[A.n - 1]) / A.L * 100).toFixed(3), thalweg_up_m: +A.bed[0].toFixed(3), thalweg_down_m: +A.bed[A.n - 1].toFixed(3), design_q_m3s: H ? +H.Q.toFixed(4) : null, bankfull_q_m3s: H ? +H.Qbf.toFixed(4) : null, manning_n: H ? +H.n.toFixed(4) : null, flow_direction: 'upstream to downstream (vertex order)' }, geometry: { type: 'LineString', coordinates: A.line.filter((p, i) => i % 2 === 0 || i === A.n - 1).map(toGeo) } },
      { type: 'Feature', properties: { ...base, layer: 'bankfull extent' }, geometry: { type: 'Polygon', coordinates: [ring(poly.bankfull)] } }];
    if (poly.wetted.length > 3) f.push({ type: 'Feature', properties: { ...base, layer: 'wetted extent', scenario: P.scenario, q_m3s: H ? +H.Q.toFixed(4) : null, basis: 'indicative normal depth (Level 2)' }, geometry: { type: 'Polygon', coordinates: [ring(poly.wetted)] } });
    for (const u of poly.units) { const U = (P.units || []).find((x) => x.id === u.id) || {}; f.push({ type: 'Feature', properties: { ...base, layer: 'morphological unit', unit: u.type, id: u.id, s0_m: U.s0, s1_m: U.s1, ...Object.fromEntries(Object.entries(U).filter(([k, v]) => typeof v === 'number' && !['s0', 's1'].includes(k))), d50_mm: +(WC.grain(WC.mixAt(P, A, (U.s0 + U.s1) / 2, 'bed')).d50 || 0).toFixed(2) }, geometry: { type: 'Polygon', coordinates: [ring(u.ring)] } }); }
    download(fname('features', 'geojson'), JSON.stringify({ type: 'FeatureCollection', features: f }), 'application/geo+json');
  }
  const csv = (rows) => rows.map((r) => r.map((v) => (v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : typeof v === 'number' ? +v.toFixed(4) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)).join(',')).join('\n') + '\n';
  function exportProfile(c) { if (!c || !c.res) return; const rows = WC.profileRows(c.res, E.G, E.source), head = ['station_m', 'x_m', 'y_north_m', ...(S.georef ? ['lon', 'lat'] : []), 'source_ground_m', 'existing_m', 'bank_top_m', 'base_profile_m', 'thalweg_m', 'bankfull_m', 'water_surface_m', 'depth_m', 'velocity_ms', 'froude', 'shear_Nm2', 'shields', 'd50_mm', 'wetted_width_m', 'energy_slope', 'unit', 'pooled'];
    download(fname('profile', 'csv'), csv([head, ...rows.map((r) => [r.s, r.x, -r.z, ...(S.georef ? EW.lonLat([r.x, r.z]) : []), r.source, r.existing, r.bankTop, r.base, r.bed, r.bankfull, r.wse, r.depth, r.velocity, r.froude, r.shear, r.shields, r.d50, r.wetWidth, r.slope, r.unit, r.pooled ? 1 : 0])]), 'text/csv'); }
  function exportSections(c) { if (!c || !c.res) return; const A = c.res.A, out = [['station_m', 'offset_m_left_positive', 'x_m', 'y_north_m', ...(S.georef ? ['lon', 'lat'] : []), 'source_m', 'design_m', 'water_surface_m', 'zone']];
    const stations = []; for (let s = 0; s <= A.L; s += 10) stations.push(s); if (stations[stations.length - 1] < A.L - 1) stations.push(A.L);
    for (const s of stations) { const half = A.bankfullWidth[cl(Math.round(s / A.ds), 0, A.n - 1)] + 6, d = sectionData(c.res, s, half), i = d.i; for (const r of d.rows.slice().reverse()) { const x = A.x[i] + A.nx[i] * r.o, z = A.z[i] + A.nz[i] * r.o; out.push([A.s[i], r.o, x, -z, ...(S.georef ? EW.lonLat([x, z]) : []), r.src, r.des, d.wse, r.zone]); } }
    download(fname('cross-sections', 'csv'), csv(out), 'text/csv'); }
  function exportSubstrate(c) { if (!c || !c.res) return; const P = c.P, A = c.res.A, cls = WC.CLASSES.map(([k]) => k), out = [['what', 'from_m', 'to_m', 'zone', ...cls.map((k) => k + '_pct'), 'd16_mm', 'd50_mm', 'd84_mm', 'basis']];
    const line = (what, s0, s1, zone, mix) => { const n = WC.normalise(mix).mix, g = WC.grain(mix); out.push([what, s0, s1, zone, ...cls.map((k) => n[k] || 0), g.d16, g.d50, g.d84, 'class shares; sizes derived (log-uniform per class), not measured']); };
    line('reach bed', 0, A.L, 'bed', P.bedMix); line('reach banks', 0, A.L, 'banks', P.bankMix); for (const u of P.units || []) line(u.type + ' ' + u.id, u.s0, u.s1, 'bed', u.mix || WC.UNIT_MIX[u.type]); for (const p of P.substrate || []) line('patch ' + (p.id || ''), p.s0, p.s1, p.zone || 'bed', p.mix);
    download(fname('substrate', 'csv'), csv(out), 'text/csv'); }

  /* ================================================================ open and close */
  function show(on, mode) {
    on = on == null ? !WS.open : !!on; if (mode) WS.mode = mode; WS.open = on; if (OS) OS.showPane('wc', on); else panel.hidden = !on; document.body.classList.toggle('wc-on', on);
    if (on) { if (WS.mode === 'design') { EW.host(true); EW.fold(true); } const c = cur(); if (!c) { const d = designs(); if (d.length) EW.select(d[d.length - 1].i); } fitHost(); render(); }
    else { WS.paint = null; WS.placing = null; WS.cap = null; WS.drag = null; WS.ghost = null; WS.lock = false; dock.hidden = true; EW.host(false); }
    lines3d(); planRedraw(); if (window.TerrainStudioSync) TerrainStudioSync();
  }
  window.WatercourseStudio = { state: WS, show, lock: (on) => { show(true); setLock(on); }, toggle: () => show(!WS.open), mode: (m) => { show(true, m); render(); }, paint: (k) => { show(true, k === 'sketch' ? 'sketch' : 'design'); setPaint(WS.paint === k ? null : k); },
    place: (type) => { show(true, 'design'); WS.placing = WS.placing === type ? null : type; WS.paint = null; render(); planRedraw(); }, addUnit, tab: (t) => { show(true, 'design'); WS.tab = t; render(); }, dock: (t) => { show(true, 'design'); WS.dock.open = true; if (t) WS.dock.tab = t; render(); },
    generate: () => { show(true, 'design'); WS.tab = 'morph'; render(); }, cur, refreshWater, render, chartGeo: () => geo, sketches: () => WS.sk, setSketches: (l) => skSet(l), importLine, openDesign, designFile, station: (s) => { WS.s = s; render(); lines3d(); planRedraw(); } };
  // A terrain already up when this loads: its sketches.
  try { if (typeof S !== 'undefined' && S.width) { skLoad(); if (WS.sk.length) refreshWater(true); } } catch (err) { /* first terrain still to come */ }
})();
