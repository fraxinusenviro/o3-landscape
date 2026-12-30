/* OZONE — DATA LAYERS: GIS sources added to a project after it is made, in the plan view and on the 3D ground (classic
 * script after projectstore.js; shares the explorer's globals). The sources and the reading are geodata.js's; the list is
 * the project record's (project.js).
 *
 * TWO KINDS OF LAYER, kept apart on purpose:
 *
 *   SITE MODEL layers (layers.js)  the forest inventory, wetlands, roads and buildings read with the terrain. They are
 *                                  burnt into the land model and DECIDE things: which species grow, where nothing does,
 *                                  which ground photograph applies.
 *   DATA layers (this module)      anything added afterwards. They are DRAWN — on the plan view, in a layout, draped on the
 *                                  3D ground — and can be read with Identify, listed as a table, and handed to a design
 *                                  tool (a line as a road or watercourse centreline, an outline as a pad, a pond or a
 *                                  painted biome). They never change the vegetation by being switched on.
 *
 * ONE DRAWING, EVERY VIEW. drawWorld() draws the visible layers into any 2D context whose units are the square's local
 * metres. The plan view, a layout's plan frame and the 3D DRAPE all call it, so the three cannot disagree. The drape is
 * that drawing on one canvas over the square, uploaded as one texture and bound where the Stands view's is (the terrain
 * shader has no spare texture unit, and the two are never wanted together: Stands wins while it is on).
 *
 * A picture that a server will not share cross-origin cannot be drawn into a canvas that is read back, so it cannot be
 * draped or exported. Such a layer fails to load and says why; it is not drawn in the plan alone, which would make a
 * layout that could not be exported.
 */
(function () {
  const G = window.HRDEMGeo, PM = window.HRDEMProject, U = window.OzUI, el = U.el;
  if (!G || !PM || !window.Project) return;
  const RT = new Map(); // layer id → { state: 'loading' | 'ok' | 'error', msg, parts, fields, img, count, note, abort }
  const D = { canvas: null, tex: null, dirty: true, res: matchMedia('(pointer: coarse)').matches ? 1024 : 2048, on: false, sel: null, marks: [], MAXF: 20000 };
  const cur = () => Project.current(), layers = () => (cur() ? cur().layers : []), rt = (id) => RT.get(id) || {};
  const hasPlace = () => Array.isArray(S.origin) && Number.isFinite(S.origin[0]) && S.source !== undefined;
  const frame = () => { const [lat, lon] = S.origin; return { lat, lon, bb: HRDEMGis.bounds(lat, lon, S.width, S.depth), P: HRDEMGis.projector(lat, lon) }; };
  const fire = () => window.dispatchEvent(new CustomEvent('ozone-layers'));
  function changed(drapeToo = true) { if (drapeToo) D.dirty = true; if (window.PlanView && PlanView.state.open) PlanView.draw(); renderList(); fire(); }

  /* ---------------------------------------------------------------- loading */
  const image = (url, signal) => new Promise((ok, no) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.onload = () => ok(im); im.onerror = () => no(new Error('The picture could not be fetched, or the server does not share it with other sites (no CORS)')); signal?.addEventListener('abort', () => { im.src = ''; no(new DOMException('aborted', 'AbortError')); }); im.src = url; });
  async function json(url, signal, headers) { const r = await fetch(url, { signal, headers }); if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'The server refused the request (sign-in or a token is needed)' : `The server answered ${r.status}`); const j = await r.json(); if (j && j.error) throw new Error(j.error.message || 'The server refused the request'); return j; }
  async function loadRaster(l, R, F) {
    const k = S.depth / S.width, w = D.res, h = Math.max(64, Math.round(D.res * k)), c = document.createElement('canvas'), g = c.getContext('2d');
    if (l.src.type === 'xyz') {
      const cov = G.xyzCover(F.bb, F.lat, S.width, D.res, l.src.maxZoom || 19); c.width = Math.ceil(cov.size[0]); c.height = Math.ceil(cov.size[1]); let ok = 0, bad = 0;
      await Promise.all(cov.tiles.map((t) => image(G.xyzUrl(l.src.url, cov.z, t.x, t.y), R.abort.signal).then((im) => { g.drawImage(im, t.dx * 256, t.dy * 256, 256, 256); ok++; }, (e) => { if (e.name === 'AbortError') throw e; bad++; })));
      if (!ok) throw new Error('No tile could be fetched for this square (offline, or the tiles are not shared with other sites)'); R.note = bad ? `${bad} of ${cov.tiles.length} tiles missing` : `zoom ${cov.z}`;
    } else { c.width = w; c.height = h; const im = await image(l.src.type === 'wms' ? G.wmsUrl(l.src, F.bb, w, h) : G.arcgisImageUrl(l.src, F.bb, w, h), R.abort.signal); g.drawImage(im, 0, 0, w, h); R.note = `${w} × ${h} px`; }
    try { g.getImageData(0, 0, 1, 1); } catch (e) { throw new Error('The server does not share this picture with other sites (no CORS), so it cannot be draped or exported'); }
    R.img = c;
  }
  async function fetchVector(l, R, F) {
    const sig = R.abort.signal, feats = [];
    if (l.src.type === 'file') { const t = await Project.blobGet('layer/' + l.id + '.geojson'); if (t == null) throw new Error('The file’s contents are not in this browser (the project was moved without its project file)'); return JSON.parse(t); }
    if (l.src.type === 'ogc') {
      const headers = l.src.token ? { Authorization: 'Bearer ' + l.src.token } : undefined;
      for (let off = 0; feats.length < D.MAXF; off += 1000) { const j = await json(G.ogcItemsUrl(l.src.url, l.src.collection, F.bb, 1000, off), sig, headers), f = j.features || []; feats.push(...f); if (f.length < 1000) break; }
      return { type: 'FeatureCollection', features: feats };
    }
    for (let off = 0, page = 1000; feats.length < D.MAXF; off += page) {
      let j; try { j = await json(G.arcgisQueryUrl(l.src.url, F.bb, off, l.src.where, page, l.src.token), sig); }
      catch (e) { if (off || e.name === 'AbortError') throw e; const q = G.arcgisQueryUrl(l.src.url, F.bb, 0, l.src.where, page, l.src.token).replace('f=geojson', 'f=json'); j = G.esriToGeoJSON(await json(q, sig)); R.esri = true; }
      if (R.esri && off) j = G.esriToGeoJSON(await json(G.arcgisQueryUrl(l.src.url, F.bb, off, l.src.where, page, l.src.token).replace('f=geojson', 'f=json'), sig));
      const f = j.features || []; feats.push(...f); const more = j.exceededTransferLimit || (j.properties && j.properties.exceededTransferLimit); if (off === 0 && f.length && f.length < page && more) page = f.length; if (!f.length || (f.length < page && !more)) break;
    }
    return { type: 'FeatureCollection', features: feats };
  }
  async function load(l) {
    if (!hasPlace()) return; const old = RT.get(l.id); old?.abort?.abort();
    const R = { state: 'loading', abort: new AbortController(), key: Project.model.terrainKey(S) }; RT.set(l.id, R); renderList();
    try {
      const F = frame();
      if (l.kind === 'raster') await loadRaster(l, R, F);
      else { const gj = await fetchVector(l, R, F), flat = G.flatten(gj); R.gj = gj; R.parts = G.toLocal(flat, F.P.toXZ, S.width, S.depth, 30); R.fields = G.fieldsOf(R.parts); R.count = new Set(R.parts.map((p) => p.f)).size;
        R.note = (gj.features.length >= D.MAXF ? `first ${D.MAXF.toLocaleString()} features` : '') + (flat.length && !R.parts.length ? 'none of it lies on this square' : ''); }
      if (RT.get(l.id) !== R) return; R.state = 'ok';
    } catch (e) { if (e.name === 'AbortError' || RT.get(l.id) !== R) return; R.state = 'error'; R.msg = e.message || String(e); console.warn('[layers]', l.name, e); }
    changed();
  }
  const ensure = (l) => { const R = RT.get(l.id); if (!R || R.key !== Project.model.terrainKey(S)) load(l); };
  function loadAll() { for (const [id, R] of RT) { R.abort?.abort(); if (!layers().some((l) => l.id === id)) RT.delete(id); } RT.clear(); D.sel = null; for (const l of layers()) if (l.visible) load(l); changed(); }

  /* ---------------------------------------------------------------- the list */
  function add(def, opts = {}) {
    const P = cur(); if (!P) return null; const l = PM.addLayer(P, def); if (!l) { showToast('That layer could not be added'); return null; }
    Project.touch(); D.sel = l.id; if (!opts.quiet) showToast(`“${l.name}” added` + (S.georef ? '' : ' — the demonstration terrain is synthetic: real data lies where the place is, not on its made-up relief')); load(l); return l;
  }
  async function addFile(name, gj, extra = {}) { const P = cur(); if (!P) return null; const l = PM.normLayer({ name, kind: 'vector', src: { type: 'file', format: extra.format || 'geojson', file: extra.file || name }, ...extra.def }, P.layers.length); await Project.blobPut('layer/' + l.id + '.geojson', JSON.stringify(gj)); return add(l); }
  function remove(id) { const P = cur(), l = P && PM.removeLayer(P, id); if (!l) return; RT.get(id)?.abort?.abort(); RT.delete(id); if (l.src.type === 'file') Project.blobDel('layer/' + id + '.geojson'); if (D.sel === id) D.sel = null; Project.touch(); changed(); }
  function patch(id, fn, drape = true) { const l = layers().find((x) => x.id === id); if (!l) return; fn(l); Project.touch(true); if (l.visible) ensure(l); changed(drape); }
  const setVisible = (id, on) => patch(id, (l) => { l.visible = !!on; });
  const move = (id, dir) => { if (PM.moveLayer(cur(), id, dir)) { Project.touch(true); changed(); } };

  /* ---------------------------------------------------------------- drawing */
  /** Draw the visible layers into a context whose units are local metres (x east, z south, origin at the square's centre).
   *  pxPerM sizes strokes and points; `only3d` keeps to the layers draped in 3D. */
  function drawWorld(ctx, pxPerM, opts = {}) {
    const hw = S.width / 2, hd = S.depth / 2, u = 1 / pxPerM, k = opts.lineScale || 1;
    for (const l of layers()) {
      if (!l.visible || (opts.only3d && !l.drape)) continue; const R = RT.get(l.id); if (!R || R.state !== 'ok') continue;
      ctx.save(); ctx.globalAlpha = l.opacity;
      if (l.kind === 'raster') { if (R.img) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(R.img, -hw, -hd, S.width, S.depth); } ctx.restore(); continue; }
      const st = l.style, sel = opts.select && D.sel === l.id ? D.selF : -1;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const p of R.parts) {
        const col = G.colourOf(st, p.props), stroke = col || st.color, hot = p.f === sel; ctx.strokeStyle = hot ? '#ffffff' : stroke; ctx.lineWidth = (hot ? st.width + 2 : st.width) * u * k; ctx.setLineDash(st.dash ? [6 * u * k, 4 * u * k] : []);
        if (p.t === 'polygon') { ctx.beginPath(); for (const r of p.rings) { ctx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); ctx.closePath(); } if (st.fillOpacity > 0) { ctx.fillStyle = col || st.fill; ctx.globalAlpha = l.opacity * st.fillOpacity; ctx.fill('evenodd'); ctx.globalAlpha = l.opacity; } ctx.stroke(); }
        else if (p.t === 'line') { ctx.beginPath(); ctx.moveTo(p.pts[0][0], p.pts[0][1]); for (let i = 1; i < p.pts.length; i++) ctx.lineTo(p.pts[i][0], p.pts[i][1]); ctx.stroke(); }
        else { const r = Math.max(st.radius * u * k, opts.minPoint || 0); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(p.pts[0][0], p.pts[0][1], r, 0, Math.PI * 2); ctx.fillStyle = stroke; ctx.fill(); ctx.strokeStyle = hot ? '#ffffff' : '#10201c'; ctx.lineWidth = (hot ? 2.4 : 1.2) * u * k; ctx.stroke(); }
      }
      ctx.restore();
    }
  }
  const centre = (p) => { if (p.t === 'point') return p.pts[0]; if (p.t === 'line') { const L = G.lineLength(p.pts); let d = 0; for (let i = 1; i < p.pts.length; i++) { const s = Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]); if (d + s >= L / 2) { const t = s ? (L / 2 - d) / s : 0; return [p.pts[i - 1][0] + (p.pts[i][0] - p.pts[i - 1][0]) * t, p.pts[i - 1][1] + (p.pts[i][1] - p.pts[i - 1][1]) * t]; } d += s; } return p.pts[0]; } return [(p.bb[0] + p.bb[2]) / 2, (p.bb[1] + p.bb[3]) / 2]; };
  /** The labels of the visible layers, in SCREEN space (so the type is one size whatever the zoom). toPx maps local metres to pixels. */
  function drawLabels(ctx, toPx, W, H, opts = {}) {
    const taken = [], size = opts.size || 11, max = opts.max || 220; let n = 0; ctx.save(); ctx.font = `600 ${size}px ${opts.font || 'system-ui, sans-serif'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const l of [...layers()].reverse()) {
      if (!l.visible || l.kind !== 'vector' || !l.style.label) continue; const R = RT.get(l.id); if (!R || R.state !== 'ok') continue; const seen = new Set();
      for (const p of R.parts) { if (n >= max) break; if (seen.has(p.f)) continue; const v = p.props && p.props[l.style.label]; if (v == null || v === '') continue; const c = centre(p); if (Math.abs(c[0]) > S.width / 2 || Math.abs(c[1]) > S.depth / 2) continue; const [x, y0] = toPx(c[0], c[1]), y = y0 - (p.t === 'point' ? size : 0); if (x < 0 || y < 0 || x > W || y > H) continue;
        const t = String(v).slice(0, 40), w = ctx.measureText(t).width / 2 + 3, box = [x - w, y - size * 0.7, x + w, y + size * 0.7]; if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue; taken.push(box); seen.add(p.f); n++;
        ctx.strokeStyle = opts.halo || '#0b1513e0'; ctx.lineWidth = size * 0.3; ctx.strokeText(t, x, y); ctx.fillStyle = opts.ink || '#f4fbf6'; ctx.fillText(t, x, y); }
    }
    ctx.restore();
  }
  /** For the plan view (planview.js calls this between its base layers and its contours). */
  function planDraw(ctx, dpr, scale, cx, cz, W, H) {
    if (!layers().some((l) => l.visible)) return; for (const l of layers()) if (l.visible) ensure(l);
    ctx.save(); ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (W / 2 - cx * scale), dpr * (H / 2 - cz * scale)); ctx.beginPath(); ctx.rect(-S.width / 2, -S.depth / 2, S.width, S.depth); ctx.clip(); drawWorld(ctx, scale, { select: true }); ctx.restore();
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawLabels(ctx, (x, z) => [W / 2 + (x - cx) * scale, H / 2 + (z - cz) * scale], W, H); ctx.restore();
  }

  /* ---------------------------------------------------------------- the 3D drape */
  const draped = () => layers().some((l) => l.visible && l.drape && rt(l.id).state === 'ok');
  function buildDrape() {
    D.dirty = false; D.on = draped(); if (!D.on) return;
    const k = S.depth / S.width, w = D.res, h = Math.max(64, Math.round(D.res * k)); if (!D.canvas) D.canvas = document.createElement('canvas'); const c = D.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'), s = w / S.width; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(s, 0, 0, s, w / 2, h / 2);
    // On the ground a line has to be read from a distance: strokes are never thinner than about half a metre.
    drawWorld(g, s, { only3d: true, lineScale: Math.max(1.6, 0.5 * s / 2), minPoint: 1.2 });
    D.tex = D.tex || gl.createTexture(); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, D.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); } catch (e) { D.on = false; console.warn('[layers] drape', e); }
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0);
  }
  // Bound where the Stands view's texture is: that view (and the paint overlay) keep the slot while they are on.
  if (typeof bindLandTextures === 'function') { const f = bindLandTextures; bindLandTextures = function (program) { f(program);
    const stands = (S.view === 'stands' || (typeof PAINT !== 'undefined' && PAINT.active && PAINT.overlay && !S.bare)) && !!LAYERS.standTex; if (stands) return; if (D.dirty) buildDrape(); if (!D.on || !D.tex) return;
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, D.tex); gl.uniform1i(gl.getUniformLocation(program, 'uStand'), 8); gl.activeTexture(gl.TEXTURE0); uniform1(program, 'uStandOn', 1); }; }

  /* Point labels in 3D: the names of labelled point features, as the pins are drawn (DOM over the canvas). */
  const markLayer = el('div', { id: 'dlMarks', class: 'dl-marks', 'aria-hidden': 'true' });
  function rebuildMarks() { D.marks = []; markLayer.textContent = ''; for (const l of layers()) { if (!l.visible || !l.drape || l.kind !== 'vector' || !l.style.label) continue; const R = RT.get(l.id); if (!R || R.state !== 'ok') continue;
    for (const p of R.parts) { if (D.marks.length >= 160) break; if (p.t !== 'point') continue; const v = p.props && p.props[l.style.label]; if (v == null || v === '' || Math.abs(p.pts[0][0]) > S.width / 2 || Math.abs(p.pts[0][1]) > S.depth / 2) continue; const e = el('span', { class: 'dl-mark', text: String(v).slice(0, 32) }); e.style.setProperty('--c', G.colourOf(l.style, p.props) || l.style.color); markLayer.append(e); D.marks.push({ x: p.pts[0][0], z: p.pts[0][1], e }); } } }
  if (typeof updatePins === 'function') { const f = updatePins; updatePins = function (proj, view) { f(proj, view); if (!D.marks.length) return; if (!markLayer.isConnected) (document.getElementById('pinLayer') || canvas).after(markLayer);
    const W = canvas.clientWidth, H = canvas.clientHeight, M = mul4(proj, view);
    for (const m of D.marks) { const y = heightAt(m.x, m.z) + 1.5, cw = M[3] * m.x + M[7] * y + M[11] * m.z + M[15]; if (cw <= 0.1) { m.e.style.display = 'none'; continue; } const sx = ((M[0] * m.x + M[4] * y + M[8] * m.z + M[12]) / cw * 0.5 + 0.5) * W, sy = (1 - ((M[1] * m.x + M[5] * y + M[9] * m.z + M[13]) / cw * 0.5 + 0.5)) * H;
      if (sx < -40 || sy < -20 || sx > W + 40 || sy > H + 20 || cw > 900) { m.e.style.display = 'none'; continue; } m.e.style.display = ''; m.e.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; } }; }
  window.addEventListener('ozone-layers', rebuildMarks);

  /* ---------------------------------------------------------------- Identify */
  const describe = (l, p) => { const lab = l.style.label && p.props[l.style.label], ks = Object.entries(p.props || {}).filter(([k, v]) => v != null && v !== '' && typeof v !== 'object' && !/^(objectid|fid|shape[._]|globalid)/i.test(k)).slice(0, 4).map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`); return (lab != null && lab !== '' ? String(lab) + (ks.length ? ' · ' : '') : '') + ks.join(' · ') || (p.t === 'polygon' ? U.fmtArea(G.partArea(p)) : p.t === 'line' ? Math.round(G.lineLength(p.pts)) + ' m line' : 'point'); };
  function hitsAt(x, z, tol) { const out = []; for (const l of [...layers()].reverse()) { if (!l.visible || l.kind !== 'vector') continue; const R = RT.get(l.id); if (!R || R.state !== 'ok') continue; const p = G.hit(R.parts, x, z, tol); if (p) out.push({ layer: l, part: p }); } return out; }
  if (typeof identifyAt === 'function') { const f = identifyAt; identifyAt = function (x, z) { const rows = f(x, z); for (const h of hitsAt(x, z, Math.max(3, S.width / 150))) rows.push([h.layer.name, describe(h.layer, h.part)]); return rows; }; }

  /* ---------------------------------------------------------------- handing a feature to a design tool */
  const inSquare = (pts) => pts.map((p) => [clamp(p[0], -S.width / 2 + 1, S.width / 2 - 1), clamp(p[1], -S.depth / 2 + 1, S.depth / 2 - 1)]).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.5);
  function thin(pts, max = 220) { if (pts.length <= max) return pts; const SC = window.HRDEMSculpt; if (SC && SC.simplify) { for (let tol = 0.5; tol < 60; tol *= 1.6) { const s = SC.simplify(pts, tol); if (s.length <= max) return s; } } const step = Math.ceil(pts.length / max); return pts.filter((_, i) => i % step === 0 || i === pts.length - 1); }
  const USES = { line: [['road', 'Road centreline'], ['watercourse', 'Watercourse centreline'], ['channel', 'Channel or ditch'], ['berm', 'Berm'], ['breakline', 'Breakline']], polygon: [['platform', 'Platform (pad)'], ['grade', 'Grade to an elevation'], ['pond', 'Pond'], ['waterbody', 'Waterbody outline'], ['paint', 'Paint the biome in hand']], point: [['pin', 'Drop a pin'], ['place', 'Place the model in hand']] };
  function useAs(part, as) {
    const EW = window.Earthworks, c = centre(part);
    if (as === 'pin') { dropPin(c[0], c[1]); return showToast('Pin dropped at the feature'); }
    if (as === 'place') { window.TerrainExplorer.place(c[0], c[1]); return showToast('Model placed at the feature'); }
    if (as === 'paint') { if (!window.PaintBiomes) return; const ring = part.rings[0], hole = part.rings.slice(1), inside = (x, z) => G.inRing(x, z, ring) && !hole.some((r) => G.inRing(x, z, r)); const n = PaintBiomes.region(inside, part.bb.slice()); return showToast(n ? 'The outline is painted with the biome in hand (Ctrl+Z undoes it)' : 'Nothing was painted: take up the biome brush and choose a biome first'); }
    if (!EW) return showToast('Earthworks is not loaded');
    let pts = thin(inSquare(part.t === 'polygon' ? part.rings[0].slice(0, -1) : part.pts)); if (pts.length < (part.t === 'polygon' ? 3 : 2)) return showToast('Too little of this feature lies on the square to use');
    if (window.ViewTabs) ViewTabs.show('scene'); EW.beginLine(as, pts); EW.goXZ && EW.goXZ(c, Math.max(60, Math.hypot(part.bb[2] - part.bb[0], part.bb[3] - part.bb[1]) * 1.3));
    showToast(`${USES[part.t].find((u) => u[0] === as)[1]}: previewed from the feature — set it up, then Apply` + (part.t === 'polygon' && part.rings.length > 1 ? ' (holes are not carried)' : ''));
  }
  function zoomTo(l, part) { const R = rt(l.id); if (R.state !== 'ok') return; let bb = part ? part.bb : null; if (!bb && R.parts) { bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of R.parts) { bb[0] = Math.min(bb[0], p.bb[0]); bb[1] = Math.min(bb[1], p.bb[1]); bb[2] = Math.max(bb[2], p.bb[2]); bb[3] = Math.max(bb[3], p.bb[3]); } }
    if (!bb || !Number.isFinite(bb[0])) bb = [-S.width / 2, -S.depth / 2, S.width / 2, S.depth / 2]; const c = [clamp((bb[0] + bb[2]) / 2, -S.width / 2, S.width / 2), clamp((bb[1] + bb[3]) / 2, -S.depth / 2, S.depth / 2)];
    if (window.Earthworks && Earthworks.goXZ) Earthworks.goXZ(c, Math.max(50, Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) * 1.2)); }

  /* ---------------------------------------------------------------- the attribute table */
  function openTable(id) {
    const l = layers().find((x) => x.id === id), R = rt(id); if (!l || R.state !== 'ok' || !R.parts) return showToast('The layer has not been read yet');
    const first = new Map(); for (const p of R.parts) if (!first.has(p.f)) first.set(p.f, p); const feats = [...first.values()], cols = R.fields.names.slice(0, 14);
    const search = el('input', { type: 'search', placeholder: 'Filter the rows…', 'aria-label': 'Filter the rows' }), count = el('small', {}), tbody = el('tbody', {});
    const draw = () => { const q = search.value.trim().toLowerCase(); tbody.textContent = ''; let n = 0, shown = 0; for (const p of feats) { if (q && !Object.values(p.props || {}).some((v) => String(v).toLowerCase().includes(q))) continue; n++; if (shown >= 400) continue; shown++;
        const act = el('select', { 'aria-label': 'Use this feature', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v === 'go') { D.selF = p.f; D.sel = l.id; zoomTo(l, p); changed(false); dlg.close(); } else if (v) { dlg.close(); useAs(p, v); } } }, el('option', { value: '', text: 'Use…' }), el('option', { value: 'go', text: 'Go to it' }), ...USES[p.t].map(([k, t]) => el('option', { value: k, text: t })));
        tbody.append(el('tr', {}, el('td', {}, act), el('td', { text: p.t === 'polygon' ? U.fmtArea(G.partArea(p)) : p.t === 'line' ? Math.round(G.lineLength(p.pts)) + ' m' : 'point' }), ...cols.map((c) => el('td', { text: p.props[c] == null ? '' : String(p.props[c]).slice(0, 80) })))); }
      count.textContent = `${n.toLocaleString()} of ${feats.length.toLocaleString()} features on this square` + (n > shown ? ` · first ${shown} shown` : ''); };
    search.addEventListener('input', draw);
    const csv = el('button', { class: 'oz-btn', type: 'button', text: 'Export GeoJSON', onclick: () => U.download(PM.fileStem(l.name) + '.geojson', JSON.stringify(R.gj), 'application/geo+json') });
    const dlg = U.dialog({ title: l.name, sub: 'Attribute table — features that lie on this square', wide: true, tall: true, body: el('div', { class: 'dl-table' }, el('div', { class: 'dl-tbar' }, search, count, csv), el('div', { class: 'dl-tscroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: '' }), el('th', { text: 'Size' }), ...cols.map((c) => el('th', { text: c })))), tbody))) });
    draw();
  }

  /* ---------------------------------------------------------------- the list in the editor (Map section) */
  let listEl = null;
  const stateText = (l, R) => (!l.visible && !R.state ? 'off' : R.state === 'loading' ? 'reading…' : R.state === 'error' ? 'unavailable' : R.state === 'ok' ? (l.kind === 'raster' ? R.note || 'picture' : `${(R.count || 0).toLocaleString()} feature${R.count === 1 ? '' : 's'}`) : '');
  function renderList() {
    if (!listEl) return; const ls = layers(); listEl.textContent = '';
    if (!ls.length) { listEl.append(el('p', { class: 'gis-note', text: 'No data layers yet. Add a provincial layer, any ArcGIS REST or WMS service, map tiles, a file (GeoJSON, KML, GPX, CSV, zipped shapefile) or a layer from Fraxinus OZONE. They are drawn on the plan view and draped on the 3D terrain.' })); return; }
    for (const l of [...ls].reverse()) { // top of the drawing first, as a layer list reads
      const R = rt(l.id), open = D.sel === l.id, sw = el('i', { class: 'gis-swatch dl-sw ' + l.kind + (R.parts && R.parts[0] ? ' ' + R.parts[0].t : '') }); sw.style.background = l.kind === 'raster' ? '' : l.style.color;
      const row = el('div', { class: 'dl-row' + (open ? ' open' : '') + (R.state === 'error' ? ' bad' : '') },
        el('input', { type: 'checkbox', checked: l.visible, title: 'Draw this layer', 'aria-label': 'Draw ' + l.name, onchange: (e) => setVisible(l.id, e.target.checked) }), sw,
        el('button', { class: 'dl-name', type: 'button', title: (l.src.url || l.src.file || '') + (R.msg ? '\n' + R.msg : ''), text: l.name, onclick: () => { D.sel = open ? null : l.id; renderList(); } }), el('small', { class: 'gis-state ' + (R.state || ''), text: stateText(l, R), title: R.msg || R.note || '' }));
      listEl.append(row); if (open) listEl.append(props(l, R));
    }
  }
  const range = (label, v, min, max, step, fmt, on) => { const out = el('output', { text: fmt(v) }); return el('label', { class: 'dl-rg' }, el('span', { text: label }), el('input', { class: 'range', type: 'range', min, max, step, value: v, oninput: (e) => { out.textContent = fmt(+e.target.value); on(+e.target.value); } }), out); };
  function props(l, R) {
    const box = el('div', { class: 'dl-props' }), pct = (v) => Math.round(v * 100) + '%';
    if (R.state === 'error') box.append(el('p', { class: 'dl-err', text: R.msg }));
    box.append(el('label', { class: 'dl-f' }, el('span', { text: 'Name' }), el('input', { type: 'text', value: l.name, onchange: (e) => patch(l.id, (x) => { x.name = e.target.value.trim().slice(0, 120) || x.name; }, false) })));
    box.append(range('Opacity', l.opacity, 0, 1, 0.05, pct, (v) => patch(l.id, (x) => { x.opacity = v; })));
    box.append(el('label', { class: 'dl-sw-row' }, el('span', { text: 'Drape on the 3D terrain', title: 'Off: the layer is drawn on the plan view and in layouts only' }), el('input', { type: 'checkbox', role: 'switch', checked: l.drape, onchange: (e) => patch(l.id, (x) => { x.drape = e.target.checked; }) })));
    if (l.kind === 'vector') {
      const st = l.style, names = (R.fields && R.fields.names) || [], opt = (sel, none) => [el('option', { value: '', text: none }), ...names.map((n) => el('option', { value: n, text: n, selected: n === sel }))];
      box.append(el('label', { class: 'dl-f' }, el('span', { text: 'Colour' }), el('input', { type: 'color', value: st.color, oninput: (e) => patch(l.id, (x) => { x.style.color = x.style.fill = e.target.value; }) })));
      box.append(range('Line weight', st.width, 0.5, 8, 0.5, (v) => v.toFixed(1) + ' px', (v) => patch(l.id, (x) => { x.style.width = v; })));
      box.append(range('Fill', st.fillOpacity, 0, 1, 0.05, pct, (v) => patch(l.id, (x) => { x.style.fillOpacity = v; })));
      box.append(range('Point size', st.radius, 2, 14, 1, (v) => v + ' px', (v) => patch(l.id, (x) => { x.style.radius = v; })));
      box.append(el('label', { class: 'dl-sw-row' }, el('span', { text: 'Dashed lines' }), el('input', { type: 'checkbox', role: 'switch', checked: st.dash, onchange: (e) => patch(l.id, (x) => { x.style.dash = e.target.checked; }) })));
      box.append(el('label', { class: 'dl-f' }, el('span', { text: 'Label by' }), el('select', { onchange: (e) => patch(l.id, (x) => { x.style.label = e.target.value; }) }, opt(st.label, 'no labels'))));
      box.append(el('label', { class: 'dl-f' }, el('span', { text: 'Colour by', title: 'One colour for each of the commonest values of an attribute' }), el('select', { onchange: (e) => patch(l.id, (x) => { x.style.classField = e.target.value; x.style.classes = e.target.value && R.parts ? G.classify(R.parts, e.target.value, PM.PALETTE) : {}; }) }, opt(st.classField, 'one colour'))));
      if (st.classField && Object.keys(st.classes).length) box.append(el('div', { class: 'dl-legend' }, Object.entries(st.classes).map(([k, c]) => { const i = el('i'); i.style.background = c; return el('span', {}, i, k.slice(0, 28)); })));
    }
    const b = (ic, text, fn, title) => el('button', { class: 'oz-btn', type: 'button', title: title || text, onclick: fn }, U.icon(ic, 13), text);
    box.append(el('div', { class: 'dl-actions' }, b('target', 'Zoom', () => zoomTo(l)), l.kind === 'vector' ? b('table', 'Table', () => openTable(l.id), 'The attribute table: go to a feature, or hand one to a design tool') : null, b('up', 'Up', () => move(l.id, 1), 'Draw above the layer over it'), b('down', 'Down', () => move(l.id, -1), 'Draw under the layer beneath it'), b('refresh', 'Reload', () => load(l)), b('trash', 'Remove', () => { if (confirm(`Remove “${l.name}” from this project?`)) remove(l.id); })));
    if (l.credit) box.append(el('small', { class: 'dl-credit', text: l.credit }));
    return box;
  }
  { const sec = document.querySelector('section[data-tab="map"]'), sub = sec && [...sec.querySelectorAll('.tab-sub')].find((s) => /GIS LAYERS/.test(s.textContent));
    if (sub) { listEl = el('div', { id: 'dlList', class: 'dl-list' }); const addB = el('button', { class: 'outlined-button', id: 'dlAdd', type: 'button', title: 'Add a GIS layer to this project: a catalogue layer, a service, tiles, a file or a layer from Fraxinus OZONE', onclick: () => openAdd() }, el('span', { text: '＋' }), ' ADD DATA LAYER');
      sub.before(el('div', { class: 'tab-sub', title: 'GIS data added to this project. Drawn on the plan view and in layouts, and draped on the 3D terrain; they do not change the vegetation', text: 'DATA LAYERS' }), listEl, addB);
      sub.textContent = 'SITE MODEL LAYERS'; sub.title = 'Read with the terrain and burnt into the land model: they steer where vegetation grows, which species, and which ground textures apply'; } }

  /* ---------------------------------------------------------------- the Add data dialog */
  async function readFile(file) {
    const name = file.name, ext = (name.split('.').pop() || '').toLowerCase(), base = name.replace(/\.[^.]+$/, ''); let gj, note = '';
    if (ext === 'zip' || ext === 'shp') { await U.script('https://cdn.jsdelivr.net/npm/shpjs@6.1.0/dist/shp.min.js'); if (ext === 'shp') throw new Error('A shapefile is several files: zip the .shp, .shx, .dbf and .prj together and add the .zip'); const r = await window.shp(await file.arrayBuffer()); gj = Array.isArray(r) ? { type: 'FeatureCollection', features: r.flatMap((c) => c.features) } : r; }
    else if (ext === 'kml') gj = G.kmlToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else if (ext === 'gpx') gj = G.gpxToGeoJSON(new DOMParser().parseFromString(await file.text(), 'application/xml'));
    else if (ext === 'csv' || ext === 'txt') { gj = G.csvToGeoJSON(await file.text()); if (gj.skipped) note = `${gj.skipped} row${gj.skipped === 1 ? '' : 's'} without a position left out`; }
    else if (ext === 'kmz') throw new Error('A KMZ is a zipped KML: unzip it and add the .kml inside');
    else gj = G.readGeoJSON(await file.text());
    gj = G.readGeoJSON(gj); const flat = G.flatten(gj), F = frame(), on = G.toLocal(flat, F.P.toXZ, S.width, S.depth, 30).length;
    if (!flat.length) throw new Error('The file holds no features');
    return { name: base, gj, ext, note: (note ? note + ' · ' : '') + (on ? '' : 'none of it lies on this square — it is added, and will draw on a terrain it covers') };
  }
  function openAdd(start) {
    if (!cur()) return showToast('The project is still opening'); if (!hasPlace()) return showToast('Data layers need a terrain with a position');
    const body = el('div', { class: 'dl-add' }), tabs = el('div', { class: 'ozd-tabs', role: 'tablist' }), pane = el('div', { class: 'dl-add-pane' }), status = el('p', { class: 'dl-status', 'aria-live': 'polite' }); body.append(tabs, pane, status);
    const say = (t, kind) => { status.textContent = t || ''; status.dataset.kind = kind || ''; }, done = (l) => { if (l) { dlg.close(); if (window.OzoneStudio) { OzoneStudio.select && OzoneStudio.select('gis'); } } };
    const field = (label, input, hint) => el('label', { class: 'dl-f' }, el('span', { text: label }), input, hint ? el('small', { text: hint }) : null);
    const PANES = {
      catalog: ['Catalogue', () => { const q = el('input', { type: 'search', placeholder: 'Search the catalogue…' }), list = el('div', { class: 'dl-cat' });
        const draw = () => { list.textContent = ''; let g = ''; for (const c of G.CATALOG) { if (q.value && !(c.name + ' ' + c.group).toLowerCase().includes(q.value.toLowerCase())) continue; if (c.group !== g) { g = c.group; list.append(el('h4', { text: g })); }
            list.append(el('button', { class: 'dl-cat-row', type: 'button', onclick: () => { if (c.service) { show('arcgis', c.service); } else done(add({ name: c.name, kind: c.kind, src: { ...c.src }, style: c.style ? { ...PM.defaultStyle(), ...c.style } : undefined, credit: c.credit })); } }, U.icon(c.service ? 'folder' : c.kind === 'raster' ? 'map' : 'layers', 15), el('span', { text: c.name }), el('small', { text: c.service ? 'browse' : c.kind === 'raster' ? 'picture' : 'features' }))); } };
        q.addEventListener('input', draw); draw(); return [q, list]; }],
      arcgis: ['ArcGIS REST', (url) => { const inp = el('input', { type: 'url', placeholder: 'https://…/arcgis/rest/services/…', value: url || '' }), tok = el('input', { type: 'password', placeholder: 'optional', autocomplete: 'off' }), list = el('div', { class: 'dl-cat' });
        const go = async (u) => { inp.value = u; list.textContent = ''; say('Reading the service…', 'busy'); try { const at = G.parseArcgisUrl(u), j = await json(at.url + '?f=json' + (tok.value ? '&token=' + encodeURIComponent(tok.value) : ''));
            const up = at.level === 'root' ? null : at.level === 'folder' ? at.root : at.level === 'service' ? at.service.replace(/\/[^/]+\/(Map|Feature|Image)Server$/, '') : at.service; if (up) list.append(el('button', { class: 'dl-cat-row', type: 'button', onclick: () => go(up) }, U.icon('up', 15), el('span', { text: 'Up' })));
            const tk = tok.value ? { token: tok.value } : {};
            if (at.level === 'root' || at.level === 'folder') { for (const r of G.readDirectory(j, at)) list.append(el('button', { class: 'dl-cat-row', type: 'button', onclick: () => go(r.url) }, U.icon(r.type === 'folder' ? 'folder' : 'layers', 15), el('span', { text: r.name }), el('small', { text: r.type === 'folder' ? 'folder' : r.kind }))); say(list.children.length > (up ? 1 : 0) ? 'Open a folder or a service.' : 'Nothing is listed here.'); return; }
            if (at.level === 'layer') { const g = { esriGeometryPoint: 'point', esriGeometryMultipoint: 'point', esriGeometryPolyline: 'line', esriGeometryPolygon: 'polygon' }[j.geometryType], can = !!g && (/Query/i.test(j.capabilities || '') || at.kind === 'FeatureServer');
              list.append(el('div', { class: 'dl-cat-info' }, el('b', { text: j.name || at.name }), el('small', { text: (g ? g + ' features' : 'no geometry to draw') + (j.copyrightText ? ' · ' + j.copyrightText : '') })));
              if (can) list.append(el('button', { class: 'oz-btn primary', type: 'button', text: 'Add as features', onclick: () => done(add({ name: j.name || at.name, kind: 'vector', src: { type: 'arcgis', url: at.url, ...tk }, credit: j.copyrightText || '' })) }));
              if (at.kind === 'MapServer') list.append(el('button', { class: 'oz-btn', type: 'button', text: 'Add as the server draws it', onclick: () => done(add({ name: j.name || at.name, kind: 'raster', src: { type: 'arcgis-image', url: at.service, show: [at.layerId], ...tk }, credit: j.copyrightText || '' })) }));
              say(can || at.kind === 'MapServer' ? '' : 'This layer cannot be drawn: it has no geometry and its service draws no map.', can ? '' : 'warn'); return; }
            const sv = G.readService(j, at);
            if (sv.image) { list.append(el('button', { class: 'oz-btn primary', type: 'button', text: 'Add this image service', onclick: () => done(add({ name: sv.name, kind: 'raster', src: { type: 'arcgis-image', url: at.service, ...tk }, credit: j.copyrightText || '' })) })); say('An image service: it is added as one picture for the square.'); return; }
            if (sv.map) list.append(el('button', { class: 'dl-cat-row', type: 'button', onclick: () => done(add({ name: sv.name, kind: 'raster', src: { type: 'arcgis-image', url: at.service, ...tk }, credit: j.copyrightText || '' })) }, U.icon('map', 15), el('span', { text: 'The whole service, as the server draws it' }), el('small', { text: 'picture' })));
            for (const ly of sv.layers) { const row = el(ly.group ? 'div' : 'button', { class: 'dl-cat-row' + (ly.group ? ' group' : ''), type: ly.group ? null : 'button', onclick: ly.group ? null : () => go(at.service + '/' + ly.id) }, U.icon(ly.group ? 'folder' : 'layers', 15), el('span', { text: ly.name }), el('small', { text: ly.group ? '' : ly.geom || 'layer' })); row.style.paddingLeft = 10 + ly.depth * 14 + 'px'; list.append(row); }
            say(`${sv.layers.filter((x) => !x.group).length} layers. Choose one, or add the whole service as a picture.`);
          } catch (e) { say(e.message, 'error'); } };
        const btn = el('button', { class: 'oz-btn primary', type: 'button', text: 'Open', onclick: () => go(inp.value) }); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(inp.value); });
        if (url) setTimeout(() => go(url), 0); else say('Paste the address of a services directory, a service or one layer. Provincial directories are in the Catalogue.');
        return [el('div', { class: 'dl-urlrow' }, inp, btn), field('Token', tok, 'Only for a secured service. Kept with the layer in this browser; never written to a project file.'), list]; }],
      web: ['WMS and tiles', () => { const type = el('select', {}, el('option', { value: 'wms', text: 'WMS service' }), el('option', { value: 'xyz', text: 'Map tiles (XYZ template)' })), inp = el('input', { type: 'url', placeholder: 'https://…' }), name = el('input', { type: 'text', placeholder: 'Layer name' }), lay = el('select', { disabled: true }, el('option', { value: '', text: 'read the service first' })); let ver = '1.3.0';
        const sync = () => { const w = type.value === 'wms'; layRow.hidden = !w; read.hidden = !w; inp.placeholder = w ? 'https://…/wms' : 'https://…/{z}/{x}/{y}.png'; };
        const read = el('button', { class: 'oz-btn', type: 'button', text: 'Read layers', onclick: async () => { say('Reading the capabilities…', 'busy'); try { const base = inp.value.split('?')[0], keep = new URLSearchParams(inp.value.split('?')[1] || ''); keep.set('service', 'WMS'); keep.set('request', 'GetCapabilities'); const r = await fetch(base + '?' + keep); if (!r.ok) throw new Error(`The server answered ${r.status}`);
              const caps = G.readWmsCapabilities(new DOMParser().parseFromString(await r.text(), 'application/xml')); ver = caps.version; lay.textContent = ''; for (const x of caps.layers) lay.append(el('option', { value: x.name, text: x.title === x.name ? x.name : `${x.title} (${x.name})` })); lay.disabled = false; if (!name.value) name.value = caps.layers[0].title; say(`${caps.layers.length} layers.`); } catch (e) { say(e.message + ' — the layer name can still be typed below.', 'error'); typed.hidden = false; } } });
        const typed = el('input', { type: 'text', placeholder: 'layer name(s), comma-separated', hidden: true }), layRow = field('Layer', el('span', { class: 'dl-stack' }, lay, typed));
        const addB = el('button', { class: 'oz-btn primary', type: 'button', text: 'Add layer', onclick: () => { const u = inp.value.trim(); if (!/^https?:\/\//i.test(u)) return say('An address starting with https:// is needed', 'error');
            if (type.value === 'xyz') { if (!/\{z\}/.test(u) || !/\{x\}/.test(u) || !/\{-?y\}/.test(u)) return say('A tile template names {z}, {x} and {y}', 'error'); return done(add({ name: name.value.trim() || 'Map tiles', kind: 'raster', src: { type: 'xyz', url: u } })); }
            const ln = (!typed.hidden && typed.value.trim()) || lay.value; if (!ln) return say('Choose or type the WMS layer', 'error'); done(add({ name: name.value.trim() || ln, kind: 'raster', src: { type: 'wms', url: u, layers: ln, version: ver } })); } });
        type.addEventListener('change', sync); setTimeout(sync, 0); say('A WMS is asked for one picture of the square; tiles are mosaicked for it. The server has to share its pictures with other sites (CORS) to be draped in 3D.');
        return [field('Kind', type), el('div', { class: 'dl-urlrow' }, inp, read), layRow, field('Name', name), addB]; }],
      file: ['File', () => { const drop = el('button', { class: 'dl-drop', type: 'button', onclick: async () => take(await U.pickFile('.geojson,.json,.kml,.gpx,.csv,.txt,.zip', true)) }, U.icon('upload', 22), el('b', { text: 'Choose files, or drop them here' }), el('small', { text: 'GeoJSON · KML · GPX · CSV of points (lat, lon) · zipped shapefile — in WGS 84 longitude/latitude (a shapefile’s .prj is read)' }));
        const take = async (files) => { let last = null, errs = []; for (const f of files || []) { say(`Reading ${f.name}…`, 'busy'); try { const r = await readFile(f); last = await addFile(r.name, r.gj, { file: f.name, format: r.ext }); if (r.note) errs.push(`${f.name}: ${r.note}`); } catch (e) { errs.push(`${f.name}: ${e.message}`); } } if (errs.length) say(errs.join(' · '), last ? 'warn' : 'error'); else done(last); };
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); }); drop.addEventListener('dragleave', () => drop.classList.remove('over')); drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); });
        say('The file is kept in this browser with the project, and travels in its project file.'); return [drop]; }],
      ogc: ['Fraxinus OZONE', () => { const saved = (() => { try { return JSON.parse(localStorage.getItem('ozone.ogc') || '{}'); } catch (e) { return {}; } })(), inp = el('input', { type: 'url', placeholder: 'https://<your OZONE site>/ogc/v1', value: saved.url || (window.OzoneDeepLink ? OzoneDeepLink.gisBase(location) : '') }), tok = el('input', { type: 'password', placeholder: 'personal access token', autocomplete: 'off' }), list = el('div', { class: 'dl-cat' });
        const go = async () => { list.textContent = ''; say('Reading the collections…', 'busy'); try { const j = await json(G.ogcCollectionsUrl(inp.value.trim()), undefined, tok.value ? { Authorization: 'Bearer ' + tok.value } : undefined), cs = j.collections || []; try { localStorage.setItem('ozone.ogc', JSON.stringify({ url: inp.value.trim() })); } catch (e) { /* not kept */ }
            for (const c of cs) list.append(el('button', { class: 'dl-cat-row', type: 'button', onclick: () => done(add({ name: c.title || c.id, kind: 'vector', src: { type: 'ogc', url: inp.value.trim(), collection: c.id, ...(tok.value ? { token: tok.value } : {}) }, credit: 'Fraxinus OZONE field data' })) }, U.icon('layers', 15), el('span', { text: c.title || c.id }), el('small', { text: c.id })));
            say(cs.length ? `${cs.length} collections: collected field data and editable project layers. Choose one.` : 'The server lists no collections for this token.'); } catch (e) { say(e.message + (/Failed to fetch|NetworkError/i.test(e.message) ? ' — the address may be wrong, or the server may not accept requests from this site' : ''), 'error'); } };
        say('Any OGC API – Features server works here. For Fraxinus OZONE: the site’s address with /ogc/v1, and a personal access token from Settings ▸ API Tokens. The token is kept with the layer in this browser and never written to a project file.');
        return [field('Address', inp), field('Token', tok), el('button', { class: 'oz-btn primary', type: 'button', text: 'List collections', onclick: go }), list]; }],
    };
    function show(id, arg) { say(''); for (const b of tabs.children) { const on = b.dataset.id === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); } pane.textContent = ''; pane.append(...PANES[id][1](arg)); }
    for (const [id, [label]] of Object.entries(PANES)) tabs.append(el('button', { type: 'button', role: 'tab', 'data-id': id, text: label, onclick: () => show(id) }));
    const dlg = U.dialog({ title: 'Add a data layer', sub: `For ${cur().name || 'this project'} — read for the ${Math.round(S.width)} m square`, body, wide: true, tall: true }); show(start || 'catalog');
  }

  /* A click on the plan with the Pan tool: what is there, in a small card where it was clicked. */
  let card = null;
  function planIdentify(x, z, e, host) {
    card?.remove(); const rows = typeof identifyAt === 'function' ? identifyAt(x, z) : [], hits = hitsAt(x, z, Math.max(2, 6 / (window.PlanView ? PlanView.state.scale : 1)));
    if (hits[0]) { D.sel = hits[0].layer.id; D.selF = hits[0].part.f; } else D.selF = -1;
    const r = host.getBoundingClientRect(), tb = el('table', {}, rows.map(([k, v]) => el('tr', {}, el('th', { text: k }), el('td', { text: v }))));
    card = el('div', { class: 'dl-id panel' }, el('button', { class: 'ozd-x', type: 'button', 'aria-label': 'Close', onclick: () => { card.remove(); card = null; D.selF = -1; changed(false); } }, U.icon('close', 13)), tb,
      hits[0] ? el('div', { class: 'dl-actions' }, el('button', { class: 'oz-btn', type: 'button', text: 'Table', onclick: () => openTable(hits[0].layer.id) }), ...USES[hits[0].part.t].slice(0, 3).map(([k, t]) => el('button', { class: 'oz-btn', type: 'button', text: t, onclick: () => { card.remove(); card = null; useAs(hits[0].part, k); } }))) : null);
    card.style.left = Math.min(e.clientX - r.left + 12, r.width - 300) + 'px'; card.style.top = Math.min(e.clientY - r.top + 12, r.height - 220) + 'px'; for (const ev of ['pointerdown', 'wheel', 'click']) card.addEventListener(ev, (v) => v.stopPropagation(), ev === 'wheel' ? { passive: true } : undefined);
    host.append(card); changed(false);
  }

  /* The plan view's LAYERS menu: the same list, as switches, where the map is. */
  let menu = null;
  function planMenu(anchor) {
    if (menu) { menu.remove(); menu = null; return; } const doc = anchor.ownerDocument, r = anchor.getBoundingClientRect();
    const build = () => { menu.textContent = ''; menu.append(el('b', { text: 'DATA LAYERS' })); const ls = [...layers()].reverse();
      if (!ls.length) menu.append(el('small', { text: 'None yet.' }));
      for (const l of ls) { const R = rt(l.id), sw = el('i', { class: 'gis-swatch' }); sw.style.background = l.kind === 'raster' ? 'linear-gradient(135deg,#7fb0a0,#d9c49a)' : l.style.color;
        menu.append(el('label', { class: 'dl-pm-row', title: R.msg || '' }, el('input', { type: 'checkbox', checked: l.visible, onchange: (e) => { setVisible(l.id, e.target.checked); } }), sw, el('span', { text: l.name }), el('small', { class: 'gis-state ' + (R.state || ''), text: stateText(l, R) }),
          el('button', { type: 'button', title: 'Draw above', 'aria-label': 'Draw ' + l.name + ' above', onclick: (e) => { e.preventDefault(); move(l.id, 1); build(); } }, U.icon('up', 12)), el('button', { type: 'button', title: 'Draw under', 'aria-label': 'Draw ' + l.name + ' under', onclick: (e) => { e.preventDefault(); move(l.id, -1); build(); } }, U.icon('down', 12)))); }
      menu.append(el('hr'), el('button', { class: 'oz-btn', type: 'button', onclick: () => { close(); window.focus(); openAdd(); } }, U.icon('plus', 13), 'Add a data layer…'), el('button', { class: 'oz-btn', type: 'button', onclick: () => { close(); window.focus(); if (window.OzoneStudio) { OzoneStudio.select('gis'); OzoneStudio.toggleDock && OzoneStudio.layout() === 'desktop' && OzoneStudio.toggleDock('right', true); } } }, U.icon('edit', 13), 'Styles and order…')); };
    const close = () => { if (!menu) return; menu.remove(); menu = null; doc.removeEventListener('pointerdown', away, true); window.removeEventListener('ozone-layers', build); }, away = (e) => { if (menu && !menu.contains(e.target) && e.target !== anchor) close(); };
    menu = el('div', { class: 'dl-pm panel' }); build(); doc.body.append(menu); menu.style.left = Math.max(8, Math.min(r.left, doc.defaultView.innerWidth - 300)) + 'px'; menu.style.top = r.bottom + 6 + 'px';
    for (const ev of ['pointerdown', 'wheel', 'click']) menu.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' ? { passive: true } : undefined);
    doc.addEventListener('pointerdown', away, true); window.addEventListener('ozone-layers', build);
  }

  /* ---------------------------------------------------------------- the Studio: a Project ribbon tab and a Contents group
   * Registered here because this script loads before studio.js builds its ribbon; the other modules are asked for when a
   * button is pressed, by which time they are loaded. */
  const X = (window.OzoneExt = window.OzoneExt || { tabs: [], toc: [] }), VT = () => window.ViewTabs, mode = (m) => () => !!VT() && VT().state.mode === m;
  X.tabs.push(({ fn, nav }) => ({ id: 'project', label: 'Project', sec: 'map', groups: [nav,
    { label: 'Project', items: [fn('Workspace', 'layers', () => window.Workspace && Workspace.open(), () => !!VT() && VT().state.doc === 'workspace', 'The project workspace: terrain, designs, data layers, saved views and layouts, and your other projects'),
      fn('Save', 'save', () => (window.ProjectSave ? ProjectSave.save() : Project.flush()), null, 'Save the project now (Ctrl+S). It is also saved as it changes'),
      fn('Versions', 'history', () => window.Workspace && Workspace.open('versions'), () => !!VT() && VT().state.doc === 'workspace' && window.Workspace && Workspace.state.sec === 'versions', 'Keep the project as a named version, or go back to one (Ctrl+Shift+S keeps one)'),
      fn('Save view', 'camera', () => window.Workspace && Workspace.saveView(), null, 'Keep the 3D view as it is now, to come back to'), fn('Export', 'file', () => Project.exportFile(), null, 'Save the project as a file: its layers, views, layouts, earthworks, paint and pins'),
      fn('Import', 'upload', async () => { const f = await U.pickFile('.json,.ozone'); if (f) Project.importFile(f).catch((e) => showToast(e.message)); }, null, 'Open a project file')] },
    { label: 'Views', items: [fn('3D', 'cube', () => VT() && VT().show('scene'), mode('scene'), 'The 3D view'), fn('Plan', 'map', () => VT() && VT().show('plan'), mode('plan'), 'The plan view, full pane, with its layers'), fn('Split', 'panelR', () => VT() && VT().show('split'), mode('split'), '3D and plan side by side'),
      fn('Profile', 'contours', () => window.LayoutStudio && LayoutStudio.openProfile(), () => !!VT() && String(VT().state.doc).startsWith('profile'), 'The profile and cross-sections of a road or a watercourse, full pane')] },
    { label: 'Data', items: [fn('Add layer', 'plus', () => openAdd(), null, 'Add a GIS layer: a catalogue layer, an ArcGIS REST or WMS service, tiles, a file, or a layer from Fraxinus OZONE'), fn('Service', 'layers', () => openAdd('arcgis'), null, 'Browse an ArcGIS REST service'), fn('File', 'upload', () => openAdd('file'), null, 'GeoJSON, KML, GPX, CSV or a zipped shapefile'),
      fn('Layers', 'sliders', () => window.OzoneStudio && OzoneStudio.select('gis', 'dlList'), null, 'The data layers: order, style, labels, the attribute table')] },
    { label: 'Layout', items: [fn('New sheet', 'file', () => window.LayoutStudio && LayoutStudio.create(), null, 'A branded sheet: plan and profile, grading plan, cross-sections, a rendering'), fn('Sheets', 'grid', () => window.LayoutStudio && LayoutStudio.openLast(), () => !!VT() && String(VT().state.doc).startsWith('sheet'), 'Open the layout sheets of this project')] }] }));
  X.toc.push(() => ({ id: 'data', label: 'Data layers', icon: 'layers', tab: 'map', group: true, none: () => 'None added. Add data ▸ Data layer…', items: () => [...layers()].reverse().map((l) => ({ id: 'dl-' + l.id, label: l.name, icon: l.kind === 'raster' ? 'image' : 'layers', focus: 'dlList', pick: () => { D.sel = l.id; renderList(); },
    vis: { get: () => l.visible, set: (on) => setVisible(l.id, on) }, meta: () => stateText(l, rt(l.id)) })) }));

  /* ---------------------------------------------------------------- start */
  window.addEventListener('ozone-project', (e) => { if (e.detail.reason === 'open') loadAll(); });
  window.DataLayers = { state: D, runtime: RT, list: layers, add, addFile, remove, setVisible, patch, move, load, drawWorld, drawLabels, planDraw, planMenu, planIdentify, openAdd, openTable, hitsAt, zoomTo, useAs, readFile, select: (id) => { D.sel = id; renderList(); }, ready: () => layers().filter((l) => l.visible).every((l) => ['ok', 'error'].includes(rt(l.id).state)), render: renderList };
  if (cur()) loadAll(); else renderList();
})();
