/* OZONE — the plan view pane (classic script after paint.js and builder.js; shares the explorer's globals).
 *
 * A full-size map of the square, north up, for painting biomes from above. In the Studio workspace it lies over the viewport
 * (the ribbon's Plan view, or M); popout.js can move it to a window of its own.
 *
 *   LAYERS   Hillshade (the terrain lit from the north-west over an elevation tint), Contours (interval automatic or
 *            chosen, every fifth one heavier), Aerial imagery (Esri World Imagery, fetched as tiles for the square), Water
 *            (lakes, ponds, flooding and streams), Biomes (the paint, at a chosen opacity) and Models (what has been placed).
 *   TOOLS    Brush · Eraser · Line (the brush dragged straight) · Rectangle · Ellipse · Lasso (freehand outline) · Polygon
 *            (click the corners; double-click, Enter or the first corner closes it) · Fill (the patch of ground painted alike
 *            that you click) · Picker (takes up the biome, density and age painted at a point) · Pan.
 *            ERASE turns every tool into its eraser. The brush bar's size, hardness, shape, natural edges and PAINT OVER
 *            (only unpainted ground, only painted ground, or one biome) apply to all of them; each shape is one Undo step.
 *   MOVING   Wheel zooms about the pointer; right- or middle-drag, Space-drag or the Pan tool moves the map; two fingers
 *            pinch and pan; − + and FIT.
 *   KEYS     B brush · E eraser · L line · R rectangle · O ellipse · A lasso · G polygon · F fill · K picker · H pan ·
 *            X erase on/off · [ ] brush size · Ctrl+Z / Ctrl+Y · Esc cancels a shape, then closes the pane · M closes.
 *
 * Everything here goes through paint.js (PaintBiomes): the pane draws; the brush state and the land model stay there. While the
 * grass tool (grass.js) is in hand, every tool paints grass instead, and the Grass layer shows it. */
(function () {
  let pane = null; const $p = (id) => (pane && pane.querySelector('#' + id)) || document.getElementById(id);
  // The pane can live in another window (popout.js moves it): these follow it there.
  const hostWin = () => (pane && pane.ownerDocument.defaultView) || window, popped = () => hostWin() !== window;
  const PV = { open: false, scale: 1, cx: 0, cz: 0, tool: 'brush', erase: false, layers: { hill: true, terrain: '', contours: false, interval: 0, imagery: false, imgAlpha: 0.85, water: true, paint: true, paintAlpha: 0.6, grass: true, models: true, geology: true, data: true,
      stands: false, standAlpha: 0.6, wet: false, roads: true, bldg: true, chm: false, chmAlpha: 0.85, canopy: false, canopyAlpha: 1, shot: false, shotAlpha: 1, shotGround: true, order: {}, toc: true, legend: {} },
    hill: null, hillKey: '', cont: null, contKey: '', img: null, imgKey: '', imgState: '', pointer: null, op: null, poly: null, pointers: new Map(), pinch: null, space: false, dirty: true, terrainVer: 0 };
  try { Object.assign(PV.layers, JSON.parse(localStorage.getItem('ozone.planview') || '{}')); } catch (e) { /* first visit */ }
  // Before the table of contents, Hillshade off meant the elevation tint alone: now that is a terrain style, and the checkbox shows or hides the ground.
  if (!PV.layers.terrain) { PV.layers.terrain = PV.layers.hill === false ? 'tint' : 'relief'; PV.layers.hill = true; }
  PV.layers.shot = false; // a rendered view is not kept between visits
  const keepLayers = () => { try { localStorage.setItem('ozone.planview', JSON.stringify(PV.layers)); } catch (e) { /* private window */ } };
  const I = {
    brush: '<path d="M15 3l6 6-8.5 8.5-6-6z"/><path d="M6.5 11.5L3 15c-1 2 0 5 0 6 2 0 4 0 6-1l3.5-3.5"/>',
    eraser: '<path d="M8 20h12"/><path d="M4.5 14.5l9-9a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L13 18H8z"/><path d="M9 10l5 5"/>',
    line: '<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>',
    rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6"/>',
    lasso: '<path d="M6 15c-3-3-1.5-9 6-9.5s9 4 6.5 7-8 3-10.5 1"/><path d="M8 13.5c-1 2.5 0 5 2 6.5"/>',
    polygon: '<path d="M5 8l6-4 8 5-2 10H7z"/><circle cx="5" cy="8" r="1.3"/><circle cx="11" cy="4" r="1.3"/><circle cx="19" cy="9" r="1.3"/><circle cx="17" cy="19" r="1.3"/><circle cx="7" cy="19" r="1.3"/>',
    fill: '<path d="M5 11l7-7 7 7-7 7z"/><path d="M5 11h14"/><path d="M20 15s2 2.5 2 4a2 2 0 01-4 0c0-1.5 2-4 2-4z"/>',
    picker: '<path d="M14 4l6 6"/><path d="M17 3l4 4-3 3-4-4z"/><path d="M14 6l-9 9-1 5 5-1 9-9"/>',
    pan: '<path d="M12 3v18M3 12h18"/><path d="M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    erase: '<path d="M7 7l10 10M17 7L7 17"/>',
    plan: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    popout: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".55"/>',
    dock: '<path d="M10 14H4v6"/><path d="M4 20l8-8"/><path d="M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1H9"/>',
  };
  const svg = (k, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const TOOLS = [['brush', 'Brush (B): paint the biome', 'b'], ['eraser', 'Eraser (E): rub paint out with the brush', 'e'], ['line', 'Line (L): drag to paint a straight stroke the width of the brush', 'l'],
    ['rect', 'Rectangle (R): drag to fill a rectangle', 'r'], ['ellipse', 'Ellipse (O): drag to fill an ellipse', 'o'], ['lasso', 'Lasso (A): draw an outline freehand; it is filled when you let go', 'a'],
    ['polygon', 'Polygon (G): click the corners; double-click, Enter or the first corner closes it', 'g'], ['fill', 'Fill (F): fill the patch of ground painted alike (or unpainted) that you click', 'f'],
    ['picker', 'Picker (K): take up the biome, density and age painted where you click', 'k'], ['pan', 'Pan (H): drag to move the map', 'h']];

  /* ---------------------------------------------------------------- the table of contents
   * Groups top to bottom as they stack on the map: what is higher in the list is drawn over what is lower. Rows can be dragged
   * by their grip to reorder them within their group; the order is kept with the other layer settings. */
  const alpha = (id, what) => `<input id="${id}" class="range" type="range" min="10" max="100" step="5" aria-label="${what} opacity" title="${what} opacity" />`;
  const TOC = [
    ['project', 'Project', [
      ['geology', 'pvGeology', 'Geology', 'Bedrock exposures, cliffs, boulders and erratics from the Geological Studio'],
      ['models', 'pvModels', 'Models', 'Models placed or scattered'],
      ['data', 'pvData', 'Data layers', "The project's data layers (GIS sources added to it)", '<button type="button" class="pv-btn pv-datab" id="pvDataBtn" title="Data layers: show, hide, order and add" aria-haspopup="true">SOURCES ▾</button>']]],
    ['ref', 'Reference', [
      ['contours', 'pvCont', 'Contours', 'Contour lines; every fifth is heavier', '<select id="pvInterval" aria-label="Contour interval" title="Contour interval"><option value="0">auto</option><option value="0.5">0.5 m</option><option value="1">1 m</option><option value="2">2 m</option><option value="5">5 m</option><option value="10">10 m</option><option value="20">20 m</option></select>'],
      ['bldg', 'pvBldg', 'Buildings', 'Building footprints (OpenStreetMap and the NS topographic database), with the roof form each is drawn with'],
      ['roads', 'pvRoads', 'Roads', 'Roads at their carriageway width (NS road network): paved grey, unpaved tan']]],
    ['veg', 'Vegetation', [
      ['canopy', 'pvCanopy', 'Canopy plan', 'Every tree and shrub as a crown seen from above, sized by its height and coloured by species', alpha('pvCanopyAlpha', 'Canopy plan'), true],
      ['shot', 'pvShot', 'Rendered view', 'The 3D scene drawn straight down, as the renderer draws it: trees, shrubs, buildings and (optionally) the ground',
        alpha('pvShotAlpha', 'Rendered view') + '<label class="pv-sub" title="Draw the ground under the plants; off, the plants alone over the other layers"><input type="checkbox" id="pvShotGround" /> ground</label><button type="button" class="pv-btn pv-mini" id="pvShotBtn" title="Draw the view from above again">RENDER</button><small class="pv-note" id="pvShotNote"></small>'],
      ['grass', 'pvGrass', 'Grass', 'Grass painted with the grass brush'],
      ['paint', 'pvPaint', 'Biomes', 'The painted biomes', alpha('pvPaintAlpha', 'Biome'), true]]],
    ['gis', 'GIS layers', [
      ['wet', 'pvWet', 'Wetlands', 'Mapped wetlands (NS wetland inventory), hatched'],
      ['stands', 'pvStands', 'Forest & land cover', 'Forest inventory stands by leading species; other land by its class', alpha('pvStandAlpha', 'Land cover'), true],
      ['chm', 'pvChm', 'Canopy height', 'The LiDAR canopy height model (DSM − DTM): how tall the vegetation is', alpha('pvChmAlpha', 'Canopy height'), true]]],
    ['hydro', 'Water', [
      ['water', 'pvWater', 'Water', 'Lakes, ponds, flooding and streams']]],
    ['base', 'Base', [
      ['imagery', 'pvImg', 'Imagery', 'Aerial imagery of the place (Esri World Imagery)', alpha('pvImgAlpha', 'Imagery')],
      ['hill', 'pvHill', 'Terrain', 'The ground: shaded relief over an elevation tint, the tint alone, a grey hillshade, or slope',
        '<select id="pvTerrain" aria-label="Terrain style" title="Terrain style"><option value="relief">shaded relief</option><option value="tint">elevation tint</option><option value="grey">grey hillshade</option><option value="slope">slope</option></select>', true]]]];
  function tocHTML() {
    return `<div class="pv-toc-head"><b>LAYERS</b><small>top draws over bottom</small><button type="button" class="pv-btn pv-mini" id="pvTocHide" title="Hide the layer list" aria-label="Hide the layer list">${svg('close', 13)}</button></div><div class="pv-toc-list">` +
      TOC.map(([g, gl, rows]) => `<section data-group="${g}"><h4>${gl}</h4>` + rows.map(([k, id, label, title, extra = '', leg]) =>
        `<div class="pv-row" data-k="${k}"><span class="pv-grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span><label title="${title}"><input type="checkbox" id="${id}" /> ${label}</label>` +
        (leg ? `<button type="button" class="pv-legb" data-leg="${k}" aria-expanded="false" title="Legend" aria-label="${label} legend">▸</button>` : '') +
        (extra ? `<div class="pv-opts">${extra}</div>` : '') + (leg ? `<div class="pv-leg" id="pvLeg_${k}" hidden></div>` : '') + '</div>').join('') + '</section>').join('') + '</div>';
  }
  pane = document.createElement('div'); pane.id = 'planPane'; pane.className = 'plan-pane panel'; pane.hidden = true; pane.setAttribute('role', 'region'); pane.setAttribute('aria-label', 'Plan view');
  pane.innerHTML = `
    <div class="pv-head">
      <b class="pv-title">${svg('plan', 16)} PLAN VIEW</b>
      <div class="pv-brush" role="group" aria-label="Brush"><i id="pvSwatch"></i><select id="pvBiome" aria-label="Biome to paint" title="The biome every tool paints"></select>
        <label title="Brush size: its radius (Shift + wheel, or [ and ])">SIZE <input id="pvSize" class="range" type="range" min="2" max="80" step="1" /><output id="pvSizeValue"></output></label></div>
      <div class="pv-layers" role="group" aria-label="Map layers"><button type="button" class="pv-btn pv-tocb" id="pvTocBtn" title="Layers: the table of contents (show, hide, order, opacity and legends)" aria-controls="pvToc" aria-expanded="true">${svg('layers', 15)} LAYERS</button><span class="pv-tocsum" id="pvTocSum"></span></div>
      <div class="pv-zoom"><button type="button" class="pv-btn" id="pvOut" title="Zoom out (−)" aria-label="Zoom out">−</button><button type="button" class="pv-zoomval" id="pvZoomValue" title="Zoom (click to fit the square)">100%</button><button type="button" class="pv-btn" id="pvIn" title="Zoom in" aria-label="Zoom in">+</button><button type="button" class="pv-btn pv-fit" id="pvFit" title="Fit the square in the pane">FIT</button>
        <button type="button" class="pv-btn pv-pop" id="pvPop" title="Pop the plan view out into a window of its own" aria-label="Pop the plan view out into its own window">${svg('popout', 15)}</button><button type="button" class="pv-btn" id="pvClose" title="Close the plan view (M)" aria-label="Close the plan view">${svg('close', 16)}</button></div>
    </div>
    <div class="pv-body">
      <div class="pv-tools" role="toolbar" aria-label="Plan view tools" aria-orientation="vertical">
        ${TOOLS.map(([k, t]) => `<button type="button" class="pv-tool" data-tool="${k}" title="${t}" aria-label="${t}" aria-pressed="false">${svg(k)}</button>`).join('')}
        <i class="pv-sep"></i>
        <button type="button" class="pv-tool pv-erase" id="pvErase" title="Erase (X): every tool takes paint away instead of laying it down" aria-label="Erase mode" aria-pressed="false">${svg('erase')}<small>ERASE</small></button>
      </div>
      <div class="pv-map"><canvas id="pvCanvas" aria-label="Plan view map: drag to paint"></canvas>
        <div class="pv-status" id="pvStatus"></div><div class="pv-credit" id="pvCredit"></div><div class="pv-load" id="pvLoad" hidden></div></div>
      <aside class="pv-toc" id="pvToc" aria-label="Layers">${tocHTML()}</aside>
    </div>`;
  // In the Studio workspace the pane lies over the viewport (#stuView), so it takes the viewport's place and size.
  (document.getElementById('stuView') || document.getElementById('app')).append(pane);
  const cv = $p('pvCanvas'), ctx = cv.getContext('2d');
  pane.addEventListener('pointerdown', (e) => e.stopPropagation());
  pane.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

  /* ---------------------------------------------------------------- view transform */
  let W = 300, H = 300, dpr = 1;
  const toScreen = (x, z) => [W / 2 + (x - PV.cx) * PV.scale, H / 2 + (z - PV.cz) * PV.scale];
  const toWorld = (sx, sz) => [PV.cx + (sx - W / 2) / PV.scale, PV.cz + (sz - H / 2) / PV.scale];
  const evWorld = (e) => { const r = cv.getBoundingClientRect(); return toWorld(e.clientX - r.left, e.clientY - r.top); };
  const fitScale = () => Math.min(W, H) * 0.94 / Math.max(S.width, S.depth);
  function fit() { PV.scale = fitScale(); PV.cx = 0; PV.cz = 0; draw(); }
  function clampView() { const m = 0.6; PV.scale = clamp(PV.scale, fitScale() * 0.5, 60); PV.cx = clamp(PV.cx, -S.width * m, S.width * m); PV.cz = clamp(PV.cz, -S.depth * m, S.depth * m); }
  function zoomAt(f, sx = W / 2, sz = H / 2) { const [x, z] = toWorld(sx, sz); PV.scale *= f; clampView(); PV.cx = x - (sx - W / 2) / PV.scale; PV.cz = z - (sz - H / 2) / PV.scale; clampView(); draw(); }
  function onResize() { const r = cv.parentElement.getBoundingClientRect(), wasFit = Math.abs(PV.scale - fitScale()) < 1e-6; dpr = Math.min(2, hostWin().devicePixelRatio || 1); W = Math.max(50, r.width); H = Math.max(50, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; if (wasFit || !PV.seen) { PV.seen = true; PV.scale = fitScale(); } clampView(); draw(); }
  let ro = new ResizeObserver(onResize); ro.observe(cv.parentElement);

  /* ---------------------------------------------------------------- the layers, built once per terrain */
  const terrainKey = () => [S.source, S.origin && S.origin.join(','), S.width, S.depth, S.min, S.max, S.ve, PV.terrainVer].join('|');
  // Hillshade over an elevation tint, from a grid of heights: the light from the north-west, 45° up.
  function buildHill() {
    const R = clamp(Math.round(Math.max(S.width, S.depth) / 0.6), 384, 1024), h = new Float32Array((R + 2) * (R + 2)), cw = S.width / R, cd = S.depth / R;
    for (let j = -1; j <= R; j++) for (let i = -1; i <= R; i++) h[(j + 1) * (R + 2) + i + 1] = rawHeightAt(clamp((i + 0.5) * cw - S.width / 2, -S.width / 2, S.width / 2), clamp((j + 0.5) * cd - S.depth / 2, -S.depth / 2, S.depth / 2));
    let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const mk = () => { const cc = document.createElement('canvas'); cc.width = cc.height = R; return cc; }, c = mk(), c2 = mk(), c3 = mk(), c4 = mk(), g = c.getContext('2d'), g2 = c2.getContext('2d'), g3 = c3.getContext('2d'), g4 = c4.getContext('2d'), im = g.createImageData(R, R), im2 = g2.createImageData(R, R), im3 = g3.createImageData(R, R), im4 = g4.createImageData(R, R), L = [-0.5, 0.7071, -0.5];
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const at = (a, b) => h[(j + 1 + b) * (R + 2) + i + 1 + a], dx = (at(1, 0) - at(-1, 0)) / (2 * cw) * 1.6, dz = (at(0, 1) - at(0, -1)) / (2 * cd) * 1.6, n = 1 / Math.hypot(dx, 1, dz);
      const shade = Math.max(0, (-dx * L[0] + L[1] - dz * L[2]) * n), v = (at(0, 0) - lo) / Math.max(1, hi - lo), o = (j * R + i) * 4;
      const r = 98 + 104 * v, gg = 122 + 72 * v, b = 92 + 66 * v, k = 0.42 + 0.78 * shade;
      im.data[o] = r * k; im.data[o + 1] = gg * k; im.data[o + 2] = b * k; im.data[o + 3] = 255;
      im2.data[o] = r * 0.9; im2.data[o + 1] = gg * 0.9; im2.data[o + 2] = b * 0.9; im2.data[o + 3] = 255;   // the tint alone
      const gv = 40 + 200 * shade; im3.data[o] = im3.data[o + 1] = gv; im3.data[o + 2] = gv + 6; im3.data[o + 3] = 255;   // grey hillshade
      const sc = slopeColor(Math.atan(Math.hypot(dx, dz) / 1.6) * 180 / Math.PI), sk = 0.78 + 0.3 * shade; im4.data[o] = sc[0] * sk; im4.data[o + 1] = sc[1] * sk; im4.data[o + 2] = sc[2] * sk; im4.data[o + 3] = 255;   // slope, lightly shaded
    }
    g.putImageData(im, 0, 0); g2.putImageData(im2, 0, 0); g3.putImageData(im3, 0, 0); g4.putImageData(im4, 0, 0); PV.hill = { shaded: c, flat: c2, grey: c3, slope: c4, lo, hi };
  }
  // Contours by marching squares on a grid of heights, kept as paths in metres; every fifth line is an index contour.
  function niceInterval(relief) { for (const s of [0.5, 1, 2, 5, 10, 20, 25, 50, 100]) if (relief / s <= 28) return s; return 200; }
  function buildContours() { PV.cont = contoursFor(+PV.layers.interval); }
  function contoursFor(interval) {
    const R = clamp(Math.round(Math.max(S.width, S.depth) / 1.5), 160, 480), h = new Float32Array((R + 1) * (R + 1)), X = (i) => (i / R - 0.5) * S.width, Z = (j) => (j / R - 0.5) * S.depth;
    let lo = Infinity, hi = -Infinity; for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) { const v = rawHeightAt(X(i), Z(j)); h[j * (R + 1) + i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const step = interval || niceInterval(hi - lo), minor = new Path2D(), major = new Path2D(), labels = [];
    for (let lev = Math.ceil(lo / step) * step; lev <= hi; lev += step) {
      const idx = Math.abs(Math.round(lev / step) % 5) === 0, P = idx ? major : minor; let longest = null, n = 0;
      for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
        const a = h[j * (R + 1) + i], b = h[j * (R + 1) + i + 1], c = h[(j + 1) * (R + 1) + i + 1], d = h[(j + 1) * (R + 1) + i], code = (a > lev ? 8 : 0) | (b > lev ? 4 : 0) | (c > lev ? 2 : 0) | (d > lev ? 1 : 0); if (code === 0 || code === 15) continue;
        const t = (p, q) => (lev - p) / (q - p), top = [X(i + t(a, b)), Z(j)], right = [X(i + 1), Z(j + t(b, c))], bottom = [X(i + t(d, c)), Z(j + 1)], left = [X(i), Z(j + t(a, d))];
        const segs = { 1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[top, right]], 5: [[left, top], [bottom, right]], 6: [[top, bottom]], 7: [[left, top]], 8: [[left, top]], 9: [[top, bottom]], 10: [[left, bottom], [top, right]], 11: [[top, right]], 12: [[left, right]], 13: [[bottom, right]], 14: [[left, bottom]] }[code];
        for (const [p, q] of segs) { P.moveTo(p[0], p[1]); P.lineTo(q[0], q[1]); if (idx && (++n % 97 === 40)) longest = p; }
      }
      if (idx && longest) labels.push([longest[0], longest[1], lev]);
    }
    return { minor, major, labels, step };
  }
  // Aerial imagery: Esri World Imagery tiles for the square, at a zoom that gives about 2,000 pixels across it.
  const lon2t = (lon, z) => (lon + 180) / 360 * 2 ** z, lat2t = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
  function loadImagery() {
    if (!S.origin || !window.HRDEMGis) return; const [lat, lon] = S.origin, key = [lat, lon, S.width, S.depth].join(','); if (PV.imgKey === key) return; PV.imgKey = key;
    const bb = HRDEMGis.bounds(lat, lon, S.width, S.depth), mpp = Math.max(S.width, S.depth) / 2048, z = clamp(Math.floor(Math.log2(156543.03 * Math.cos(lat * Math.PI / 180) / mpp)), 3, 19);
    const x0 = lon2t(bb.west, z), x1 = lon2t(bb.east, z), y0 = lat2t(bb.north, z), y1 = lat2t(bb.south, z), cw = Math.ceil((x1 - x0) * 256), ch = Math.ceil((y1 - y0) * 256);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); g.fillStyle = '#20302a'; g.fillRect(0, 0, cw, ch);
    const img = { canvas: c, loaded: 0, total: 0, failed: 0, key }; PV.img = img;
    for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
      img.total++; const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; // readable pixels: a layout sheet draws this canvas and exports it
      im.onload = () => { if (PV.img !== img) return; g.drawImage(im, (tx - x0) * 256, (ty - y0) * 256, 256, 256); img.loaded++; status(); draw(); };
      im.onerror = () => { if (PV.img !== img) return; img.failed++; status(); };
      im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
    }
    function status() { const box = $p('pvLoad'), left = img.total - img.loaded - img.failed; box.hidden = !left && !img.failed; box.textContent = left ? `Imagery: ${img.loaded} of ${img.total} tiles` : img.failed ? `Imagery: ${img.failed} of ${img.total} tiles could not be fetched (offline?)` : ''; if (!left && !img.failed) box.hidden = true; }
    status();
  }
  // Water: open water from the water levels (water.js), shaded by depth, on a 512² canvas rebuilt when the water changes.
  let waterCanvas = null;
  function buildWater() {
    waterCanvas = null; if (typeof WATER === 'undefined' || !WATER.level) return; const n = WATER.n, Lv = WATER.level, R = 512, c = document.createElement('canvas'); c.width = c.height = R; const g = c.getContext('2d'), im = g.createImageData(R, R); let any = false;
    for (let py = 0; py < R; py++) for (let px = 0; px < R; px++) { const x = ((px + 0.5) / R - 0.5) * S.width, z = ((py + 0.5) / R - 0.5) * S.depth, i = Math.round((px + 0.5) / R * (n - 1)), j = Math.round((py + 0.5) / R * (n - 1)), lv = Lv[j * n + i], gh = rawHeightAt(x, z);
      if (!(lv > gh) || (WATER.mask && !WATER.mask[j * n + i])) continue; const o = (py * R + px) * 4, dk = clamp((lv - gh) / 2.5, 0, 1); im.data[o] = 52 - 26 * dk; im.data[o + 1] = 128 - 46 * dk; im.data[o + 2] = 188 - 34 * dk; im.data[o + 3] = 225; any = true; }
    if (any) { g.putImageData(im, 0, 0); waterCanvas = c; }
  }
  // The paint, one pixel a cell.
  const paintCanvas = document.createElement('canvas'); paintCanvas.width = paintCanvas.height = PAINT.n;
  function buildPaint() {
    const N = PAINT.n, g = paintCanvas.getContext('2d'), im = g.createImageData(N, N), grid = PAINT.grid; if (!grid || !PAINT.cells) return false;
    for (let k = 0; k < N * N; k++) if (grid[k]) { const c = PaintBiomes.colorOf(grid[k]) || [1, 0, 1]; im.data[k * 4] = c[0] * 255; im.data[k * 4 + 1] = c[1] * 255; im.data[k * 4 + 2] = c[2] * 255; im.data[k * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); return true;
  }
  /* ---------------------------------------------------------------- GIS and vegetation layers (each a canvas over the square, built when its data changes) */
  const ramp = (stops, t) => { let a = stops[0]; for (const b of stops) { if (t <= b[0]) { const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0; return a[1].map((v, q) => v + (b[1][q] - v) * f); } a = b; } return a[1]; };
  const SLOPE_STOPS = [[0, [.80, .90, .70]], [5, [.93, .93, .62]], [12, [.98, .80, .45]], [20, [.95, .58, .32]], [30, [.85, .33, .25]], [45, [.55, .15, .22]]];
  const CHM_STOPS = [[0, [.93, .95, .72]], [3, [.70, .85, .45]], [10, [.36, .65, .30]], [20, [.15, .42, .24]], [32, [.05, .24, .22]]];
  const slopeColor = (deg) => ramp(SLOPE_STOPS, deg).map((v) => v * 255);
  const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
  const SP_NAMES = { rspruce: 'Red spruce', bfir: 'Balsam fir', bspruce: 'Black spruce', wspruce: 'White spruce', hemlock: 'Eastern hemlock', wpine: 'White pine', rpine: 'Red pine', jpine: 'Jack pine', tamarack: 'Tamarack (larch)',
    smaple: 'Sugar maple', rmaple: 'Red maple', ybirch: 'Yellow birch', wbirch: 'White birch', shrub: 'Shrubs', dead: 'Snags', aspen: 'Trembling aspen', beech: 'American beech', oak: 'Red oak', ash: 'White ash', cedar: 'Eastern white cedar' };
  const CLASS_NAMES = { forest: 'Forest', harvest: 'Recent harvest', brush: 'Brush / regeneration', dead: 'Dead or dying forest', treated: 'Treated (thinned, planted)', meadow: 'Meadow', barren: 'Barren / rock', bog: 'Bog and fen',
    oldfield: 'Old field', agri: 'Agriculture', water: 'Water', coastal: 'Coastal (beach, dune, marsh)', urban: 'Developed', utility: 'Utility corridor' };
  const CONIFER = new Set(['rspruce', 'bfir', 'bspruce', 'wspruce', 'hemlock', 'wpine', 'rpine', 'jpine', 'tamarack', 'cedar']);
  const spName = (k) => SP_NAMES[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : '?');
  const gisLand = () => (typeof LAYERS !== 'undefined' && LAYERS.baseLand) || null;
  const ids = new WeakMap(); let idn = 0; const idOf = (o) => (o && typeof o === 'object' ? ids.get(o) || (ids.set(o, ++idn), idn) : 0);
  // A cheap fingerprint of the plants: the counts and a few positions of every group (the arrays are refilled when the forest is built again).
  const vegSig = () => { if (typeof forestGroups === 'undefined') return ''; let s = S.width + ':' + S.depth; for (const g of forestGroups) { const d = g.data; s += '|' + g.n; if (g.n && d.length >= g.n * 8) s += ':' + d[0].toFixed(1) + ',' + d[2].toFixed(1) + ',' + d[g.n * 8 - 8].toFixed(1); } return s; };

  // Forest and land cover from the GIS: forest stands by their leading species, other land by its class.
  let standC = null, standKey = 0, standStats = [];
  function standLabel(st) { if (st.label) return st.label; if (st.cls === 'forest' && st.comp) { const best = Object.entries(st.comp).sort((a, b) => b[1] - a[1])[0]; if (best) return spName(best[0]) + ' forest'; } return CLASS_NAMES[st.cls] || st.cls || 'Unclassed'; }
  function standCanvas() {
    const L = gisLand(); if (!L || !L.stands || !L.stands.length) { standC = null; standKey = 0; standStats = []; return null; }
    if (standKey === idOf(L)) return standC; standKey = idOf(L);
    const n = L.n, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), cols = L.stands.map((st) => (typeof standColor === 'function' ? standColor(st) : [.5, .5, .5])), tally = new Map();
    for (let k = 0; k < n * n; k++) { const s = L.stand[k]; if (s < 0) continue; const col = cols[s], o = k * 4; im.data[o] = col[0] * 255; im.data[o + 1] = col[1] * 255; im.data[o + 2] = col[2] * 255; im.data[o + 3] = 255;
      const lab = standLabel(L.stands[s]), t = tally.get(lab); if (t) t.n++; else tally.set(lab, { n: 1, col }); }
    g.putImageData(im, 0, 0); standStats = [...tally].map(([label, t]) => ({ label, col: t.col, share: t.n / (n * n) })).sort((a, b) => b.share - a.share); standC = c; return c;
  }
  // Mapped wetlands, hatched so the layers under them show.
  let wetC = null, wetKey = 0;
  function wetCanvas() {
    const L = gisLand(); if (!L || !L.wet) { wetC = null; wetKey = 0; return null; } if (wetKey === idOf(L)) return wetC; wetKey = idOf(L); wetC = null;
    const n = L.n, m = document.createElement('canvas'); m.width = m.height = n; const mg = m.getContext('2d'), im = mg.createImageData(n, n); let any = false;
    for (let k = 0; k < n * n; k++) if (L.wet[k]) { any = true; const o = k * 4; im.data[o] = 96; im.data[o + 1] = 190; im.data[o + 2] = 205; im.data[o + 3] = L.wet[k] * 0.45; }
    if (!any) return null; mg.putImageData(im, 0, 0);
    const R = 1024, c = document.createElement('canvas'); c.width = c.height = R; const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(m, 0, 0, R, R);
    g.globalCompositeOperation = 'source-atop'; g.strokeStyle = 'rgba(28,104,138,0.9)'; g.lineWidth = 1.6; g.beginPath(); for (let d = -R; d < R; d += 9) { g.moveTo(d, R); g.lineTo(d + R, 0); } g.stroke();
    wetC = c; return c;
  }
  // The canopy height model from the LiDAR.
  let chmC = null, chmKey = 0, chmMax = 0;
  function chmCanvas() {
    const C = S.chm; if (!C || !C.values) { chmC = null; chmKey = 0; return null; } if (chmKey === idOf(C)) return chmC; chmKey = idOf(C);
    const st = Math.max(1, Math.ceil(Math.max(C.width, C.height) / 1024)), w = Math.ceil(C.width / st), h = Math.ceil(C.height / st), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h); chmMax = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = C.values[Math.min(C.height - 1, j * st) * C.width + Math.min(C.width - 1, i * st)]; if (!(v >= 1)) continue; if (v > chmMax) chmMax = v; const col = ramp(CHM_STOPS, v), o = (j * w + i) * 4;
      im.data[o] = col[0] * 255; im.data[o + 1] = col[1] * 255; im.data[o + 2] = col[2] * 255; im.data[o + 3] = 255 * Math.min(1, (v - 0.5) / 2); }
    g.putImageData(im, 0, 0); chmC = c; return c;
  }
  // The canopy in plan: every tree and shrub as a crown from above, sized by its height, coloured by species, the tall over the short.
  let canopyC = null, canopyKey = '', canopyStats = [];
  function canopyCanvas() {
    if (typeof forestGroups === 'undefined') return null; const key = vegSig(); if (key === canopyKey) return canopyC; canopyKey = key; canopyC = null; canopyStats = [];
    const kinds = typeof XRAY_KIND !== 'undefined' ? XRAY_KIND : {}, groups = [], tally = new Map(); let total = 0;
    for (const g of forestGroups) {
      if (!g.n || g.data.length < g.n * 8) continue; const sp = typeof xraySpecies === 'function' ? xraySpecies(g) : g.name, kind = kinds[sp] || kinds[g.name];
      if (kind === 'fern' || kind === 'ground' || kind === 'rock' || (kind === 'dead' && !/snag/.test(sp + g.name))) continue;
      const col = typeof xrayColor === 'function' ? xrayColor(g) : [.4, .6, .3], shrub = kind === 'shrub', snag = kind === 'dead', con = CONIFER.has(sp);
      const crown = snag ? [0.04, 0.25] : shrub ? [0.42, 0.2] : con ? (/pine/.test(sp) ? [0.22, 0.4] : [0.15, 0.35]) : [0.3, 0.5];
      groups.push({ g, col, crown, con, snag }); total += g.n; const label = shrub ? 'Shrubs' : snag ? 'Snags' : spName(sp), t = tally.get(label); if (t) t.n += g.n; else tally.set(label, { n: g.n, col });
    }
    canopyStats = [...tally].map(([label, t]) => ({ label, col: t.col, n: t.n })).sort((a, b) => b.n - a.n);
    if (!total) return null;
    const X = new Float32Array(total), Z = new Float32Array(total), Rr = new Float32Array(total), Hh = new Float32Array(total), G = new Uint16Array(total); let m = 0;
    groups.forEach((it, gi) => { const d = it.g.data; for (let q = 0; q < it.g.n; q++) { const o = q * 8, h = d[o + 3]; X[m] = d[o]; Z[m] = d[o + 2]; Hh[m] = h; Rr[m] = clamp(it.crown[0] * h + it.crown[1], 0.2, 10); G[m] = gi; m++; } });
    const order = new Uint32Array(m); for (let q = 0; q < m; q++) order[q] = q; order.sort((a, b) => Hh[a] - Hh[b]);
    const px = clamp(Math.round(Math.max(S.width, S.depth) * 3), 1024, 4096), k = px / Math.max(S.width, S.depth), cw = Math.round(S.width * k), ch = Math.round(S.depth * k);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d');
    const fills = groups.map((it) => [0.72, 0.86, 1].map((f) => css(it.col.map((v) => v * f)))), lights = groups.map((it) => css(it.col.map((v) => v + (1 - v) * 0.45), 0.55));
    for (let q = 0; q < m; q++) {
      const t = order[q], gi = G[t], it = groups[gi], x = (X[t] / S.width + 0.5) * cw, z = (Z[t] / S.depth + 0.5) * ch, r = Rr[t] * k, tone = Hh[t] < 6 ? 0 : Hh[t] < 16 ? 1 : 2;
      g.beginPath(); g.arc(x, z, r, 0, TAU); g.fillStyle = fills[gi][tone]; g.fill();
      if (r > 2.2) { g.lineWidth = Math.max(0.6, r * 0.07); g.strokeStyle = 'rgba(8,20,14,0.5)'; g.stroke();
        g.beginPath(); g.arc(x - r * 0.24, z - r * 0.24, r * 0.55, 0, TAU); g.fillStyle = lights[gi]; g.fill();   // lit from the north-west
        if (it.con) { g.beginPath(); g.arc(x, z, Math.max(0.6, r * 0.14), 0, TAU); g.fillStyle = 'rgba(10,26,16,0.6)'; g.fill(); } }   // the leader of a conifer
    }
    canopyC = c; return c;
  }
  // The rendered view: the 3D scene drawn straight down by the renderer itself (captureTopDown, app.js).
  function renderShot() {
    const note = $p('pvShotNote'); if (typeof captureTopDown !== 'function') { note.textContent = 'not available here'; return; }
    note.textContent = 'rendering…';
    setTimeout(() => {
      const px = clamp(Math.round(Math.max(S.width, S.depth) * 2), 1536, 3072), c = captureTopDown({ px, ground: PV.layers.shotGround !== false });
      if (c) { PV.shot = { canvas: c, sig: vegSig() }; PV.layers.shot = true; $p('pvShot').checked = true; } else { note.textContent = 'could not be drawn'; return; }
      tocSync(); draw();
    }, 40);
  }
  // Roads at their carriageway width, and building footprints, in metres on the map.
  function worldCtx() { ctx.save(); ctx.setTransform(dpr * PV.scale, 0, 0, dpr * PV.scale, dpr * (W / 2 - PV.cx * PV.scale), dpr * (H / 2 - PV.cz * PV.scale)); }
  function drawRoads() {
    const L = gisLand(); if (!L || !L.roads || !L.roads.length) return; worldCtx(); ctx.lineCap = ctx.lineJoin = 'round';
    const path = (l) => { ctx.beginPath(); ctx.moveTo(l[0][0], l[0][1]); for (let q = 1; q < l.length; q++) ctx.lineTo(l[q][0], l[q][1]); };
    for (const r of L.roads) { path(r.line); ctx.strokeStyle = 'rgba(30,28,24,0.85)'; ctx.lineWidth = Math.max(r.half * 1.6 + 1.2, 3 / PV.scale); ctx.stroke(); }
    for (const r of L.roads) { path(r.line); ctx.strokeStyle = r.paved ? '#c9c5bb' : '#cfae7c'; ctx.lineWidth = Math.max(r.half * 1.6, 1.6 / PV.scale); ctx.stroke(); }
    ctx.restore();
    if (PV.scale > 1.2) { ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = '600 10px system-ui, sans-serif'; ctx.fillStyle = '#fbf6e9'; ctx.strokeStyle = '#1b1a16'; ctx.lineWidth = 3; ctx.textAlign = 'center'; const seen = new Set();
      for (const r of L.roads) { if (!r.name || seen.has(r.name) || r.line.length < 2) continue; const mid = r.line[Math.floor(r.line.length / 2)], [x, z] = toScreen(mid[0], mid[1]); if (x < 0 || z < 0 || x > W || z > H) continue; seen.add(r.name); ctx.strokeText(r.name, x, z - 6); ctx.fillText(r.name, x, z - 6); }
      ctx.restore(); }
  }
  function drawBuildingPlan() {
    const B = typeof LAYERS !== 'undefined' && LAYERS.buildings; if (!B || !B.length) return; worldCtx(); ctx.beginPath();
    for (const b of B) for (const ring of b.rings || []) { if (!ring || ring.length < 3) continue; ctx.moveTo(ring[0][0], ring[0][1]); for (let q = 1; q < ring.length; q++) ctx.lineTo(ring[q][0], ring[q][1]); ctx.closePath(); }
    ctx.fillStyle = '#e6d9c6'; ctx.fill('evenodd'); ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = Math.max(0.25, 1 / PV.scale); ctx.stroke(); ctx.restore();
  }

  /* ---------------------------------------------------------------- table of contents: order, legends, what is there */
  let ORDER = null;
  function drawOrder() {
    if (ORDER) return ORDER; ORDER = []; const secs = [...pane.querySelectorAll('.pv-toc section')];
    for (let i = secs.length - 1; i >= 0; i--) { const rows = [...secs[i].querySelectorAll('.pv-row')]; for (let j = rows.length - 1; j >= 0; j--) ORDER.push(rows[j].dataset.k); }
    return ORDER;
  }
  function keepOrder() { const o = {}; for (const sec of pane.querySelectorAll('.pv-toc section')) o[sec.dataset.group] = [...sec.querySelectorAll('.pv-row')].map((r) => r.dataset.k); PV.layers.order = o; ORDER = null; keepLayers(); draw(); }
  const li = (col, label, extra) => `<div class="pv-li"><i style="background:${css(col)}"></i><span>${label}</span>${extra ? `<small>${extra}</small>` : ''}</div>`;
  const rampBar = (stops, lo, hi) => `<div class="pv-ramp" style="background:linear-gradient(90deg,${stops.map(([v, c]) => `${css(c)} ${Math.round((v - stops[0][0]) / (stops[stops.length - 1][0] - stops[0][0]) * 100)}%`).join(',')})"></div><div class="pv-rampl"><span>${lo}</span><span>${hi}</span></div>`;
  const pct = (f) => (f >= 0.095 ? Math.round(f * 100) : f >= 0.001 ? (f * 100).toFixed(1) : '<0.1') + '%';
  function legendHTML(k) {
    const Lr = PV.layers;
    if (k === 'paint') {
      const N = PAINT.n, grid = PAINT.grid; if (!grid || !PAINT.cells) return '<em>Nothing painted yet.</em>'; const cnt = new Map();
      for (let q = 0; q < N * N; q++) if (grid[q]) cnt.set(grid[q], (cnt.get(grid[q]) || 0) + 1);
      const B = window.PaintBiomes ? PaintBiomes.BIOMES : {};
      return [...cnt].sort((a, b) => b[1] - a[1]).map(([v, n]) => { const br = PAINT.brushes[v - 1], key = br && typeof br === 'object' ? br.b : br; return li(PaintBiomes.colorOf(v) || [1, 0, 1], (B[key] || {}).label || key || '?', pct(n / (N * N))); }).join('');
    }
    if (k === 'canopy') { canopyCanvas(); if (!canopyStats.length) return '<em>No trees or shrubs in the scene.</em>'; const tot = canopyStats.reduce((a, s) => a + s.n, 0); return canopyStats.slice(0, 16).map((s) => li(s.col, s.label, s.n.toLocaleString() + (tot ? ' · ' + pct(s.n / tot) : ''))).join('') + '<p class="pv-legn">Crowns sized from each plant’s height; conifers show their leader.</p>'; }
    if (k === 'stands') { standCanvas(); if (!standStats.length) return '<em>No forest or land-cover layer for this square. Real places load it with the map (Layers tab).</em>'; return standStats.slice(0, 16).map((s) => li(s.col, s.label, pct(s.share))).join(''); }
    if (k === 'chm') { chmCanvas(); if (!chmC) return '<em>No canopy height model: it comes with LiDAR terrain (DSM and DTM).</em>'; return rampBar(CHM_STOPS, '1 m', Math.round(Math.max(chmMax, 1)) + ' m') + '<p class="pv-legn">Height of the vegetation above the ground.</p>'; }
    if (k === 'hill') {
      if (Lr.terrain === 'slope') return rampBar(SLOPE_STOPS, '0°', '45°+');
      if (Lr.terrain === 'grey') return '<p class="pv-legn">Lit from the north-west, 45° up.</p>';
      const h = PV.hill; if (!h) return ''; const stops = [[0, [98 / 255, 122 / 255, 92 / 255]], [1, [202 / 255, 194 / 255, 158 / 255]]]; return rampBar(stops, h.lo.toFixed(1) + ' m', h.hi.toFixed(1) + ' m');
    }
    return '';
  }
  // Which layers have anything to show for this square (an empty one is dimmed, still switchable).
  function present() {
    const L = gisLand(); let veg = 0; if (typeof forestGroups !== 'undefined') for (const g of forestGroups) veg += g.n;
    return { stands: !!(L && L.stands && L.stands.length), wet: !!(L && L.wet && L.wet.some((v) => v)), roads: !!(L && L.roads && L.roads.length), bldg: !!(typeof LAYERS !== 'undefined' && LAYERS.buildings && LAYERS.buildings.length),
      chm: !!S.chm, canopy: veg > 0, shot: true, paint: !!PAINT.cells, imagery: !!S.origin, models: !!S.placed.length };
  }
  function tocSync() {
    if (!pane) return; const Lr = PV.layers, has = present(); let on = 0, all = 0;
    for (const row of pane.querySelectorAll('.pv-row')) { const k = row.dataset.k, empty = k in has && !has[k]; row.classList.toggle('empty', empty); row.classList.toggle('off', !Lr[k]); all++; if (Lr[k] && !empty) on++; }
    $p('pvTocSum').textContent = `${on} of ${all} shown`;
    const toc = $p('pvToc'), b = $p('pvTocBtn'); toc.hidden = !Lr.toc; b.setAttribute('aria-expanded', String(!!Lr.toc)); b.classList.toggle('on', !!Lr.toc);
    const note = $p('pvShotNote'); if (note && PV.shot) note.textContent = PV.shot.sig !== vegSig() ? 'out of date: render again' : `${PV.shot.canvas.width} × ${PV.shot.canvas.height} px`; else if (note && note.textContent !== 'rendering…') note.textContent = 'not rendered yet';
    for (const bt of pane.querySelectorAll('.pv-legb')) { const k = bt.dataset.leg, open = !!(Lr.legend && Lr.legend[k]), box = $p('pvLeg_' + k); bt.setAttribute('aria-expanded', String(open)); bt.textContent = open ? '▾' : '▸'; box.hidden = !open; if (open) box.innerHTML = legendHTML(k); }
  }
  function tocWire() {
    const toc = $p('pvToc'), Lr = PV.layers; Lr.legend = Lr.legend || {}; Lr.order = Lr.order || {};
    for (const sec of toc.querySelectorAll('section')) { const saved = Lr.order[sec.dataset.group]; if (!Array.isArray(saved)) continue; const rows = [...sec.querySelectorAll('.pv-row')], rank = (r) => { const i = saved.indexOf(r.dataset.k); return i < 0 ? -1 : i; };
      rows.sort((a, b) => rank(a) - rank(b)).forEach((r) => sec.append(r)); }
    $p('pvTocBtn').addEventListener('click', () => { Lr.toc = !Lr.toc; keepLayers(); tocSync(); });
    $p('pvTocHide').addEventListener('click', () => { Lr.toc = false; keepLayers(); tocSync(); });
    toc.addEventListener('click', (e) => { const bt = e.target.closest('.pv-legb'); if (!bt) return; const k = bt.dataset.leg; Lr.legend[k] = !Lr.legend[k]; keepLayers(); tocSync(); });
    // Reordering: drag a row by its grip within its group, or Alt + ↑/↓ on any of its controls.
    let dragging = null;
    toc.addEventListener('pointerdown', (e) => { const grip = e.target.closest('.pv-grip'); if (grip) grip.parentElement.draggable = true; });
    toc.addEventListener('dragstart', (e) => { const row = e.target.closest && e.target.closest('.pv-row'); if (!row || !row.draggable) return; dragging = row; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', row.dataset.k); });
    toc.addEventListener('dragover', (e) => { if (!dragging) return; const sec = e.target.closest && e.target.closest('section'); if (!sec || sec !== dragging.parentElement) return; e.preventDefault();
      const after = [...sec.querySelectorAll('.pv-row:not(.dragging)')].find((r) => { const bb = r.getBoundingClientRect(); return e.clientY < bb.top + bb.height / 2; }); if (after) sec.insertBefore(dragging, after); else sec.append(dragging); });
    toc.addEventListener('drop', (e) => { if (dragging) e.preventDefault(); });
    toc.addEventListener('dragend', () => { if (!dragging) return; dragging.classList.remove('dragging'); dragging.draggable = false; dragging = null; keepOrder(); });
    toc.addEventListener('pointerup', () => { for (const r of toc.querySelectorAll('.pv-row[draggable=true]')) if (r !== dragging) r.draggable = false; });
    toc.addEventListener('keydown', (e) => { if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; const row = e.target.closest('.pv-row'); if (!row) return; e.preventDefault(); e.stopPropagation();
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling; if (!sib || !sib.classList.contains('pv-row')) return; if (e.key === 'ArrowUp') row.parentElement.insertBefore(row, sib); else row.parentElement.insertBefore(sib, row); e.target.focus(); keepOrder(); });
    // Data arrive after the map is drawn (GIS layers, LiDAR, the forest): look now and then while the pane is open.
    let seen = ''; setInterval(() => { if (!PV.open) return; const sig = [idOf(gisLand()), idOf(S.chm), typeof LAYERS !== 'undefined' && LAYERS.buildings ? LAYERS.buildings.length : 0, vegSig(), PAINT.cells].join('#'); if (sig !== seen) { seen = sig; tocSync(); draw(); } }, 1200);
    tocSync();
  }
  function ensureLayers() {
    const key = terrainKey();
    if (PV.hillKey !== key) { PV.hillKey = key; PV.hill = null; PV.cont = null; PV.contKey = ''; buildHill(); buildWater(); PV.waterDirty = false; }
    if (PV.layers.contours && PV.contKey !== key + '|' + PV.layers.interval) { PV.contKey = key + '|' + PV.layers.interval; buildContours(); }
    if (PV.waterDirty) { PV.waterDirty = false; buildWater(); }
    if (PV.layers.imagery) loadImagery();
  }

  /* ---------------------------------------------------------------- drawing */
  let raf = 0;
  function draw() { if (!PV.open || raf) return; raf = hostWin().requestAnimationFrame(() => { raf = 0; render(); }); }
  function render() {
    ensureLayers(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#0e1a19'; ctx.fillRect(0, 0, W, H);
    const [sx0, sz0] = toScreen(-S.width / 2, -S.depth / 2), sw = S.width * PV.scale, sh = S.depth * PV.scale, Lr = PV.layers, crisp = PV.scale * S.width / PAINT.n > 3;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const DRAW = {
      hill: () => { if (PV.hill) ctx.drawImage(PV.hill[{ tint: 'flat', grey: 'grey', slope: 'slope' }[Lr.terrain] || 'shaded'], sx0, sz0, sw, sh); },
      imagery: () => { if (!PV.img) return; ctx.globalAlpha = Lr.imgAlpha; ctx.drawImage(PV.img.canvas, sx0, sz0, sw, sh); ctx.globalAlpha = 1;
        if (Lr.hill && PV.hill && Lr.imgAlpha > 0.5 && (Lr.terrain === 'relief' || Lr.terrain === 'grey')) { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.45; ctx.drawImage(PV.hill.shaded, sx0, sz0, sw, sh); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } },
      water: () => { if (waterCanvas) ctx.drawImage(waterCanvas, sx0, sz0, sw, sh); drawStreams(); },
      chm: () => { const c = chmCanvas(); if (c) { ctx.globalAlpha = Lr.chmAlpha; ctx.drawImage(c, sx0, sz0, sw, sh); ctx.globalAlpha = 1; } },
      stands: () => { const c = standCanvas(); if (c) { ctx.imageSmoothingEnabled = false; ctx.globalAlpha = Lr.standAlpha; ctx.drawImage(c, sx0, sz0, sw, sh); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; } },
      wet: () => { const c = wetCanvas(); if (c) ctx.drawImage(c, sx0, sz0, sw, sh); },
      paint: () => { if (!buildPaint()) return; ctx.imageSmoothingEnabled = !crisp; ctx.globalAlpha = Lr.paintAlpha; ctx.drawImage(paintCanvas, sx0, sz0, sw, sh); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; },
      grass: () => { if (window.GrassPaint) GrassPaint.planDraw(ctx, sx0, sz0, sw, sh, crisp, grassing() ? 0.85 : 0.6); },
      shot: () => { if (PV.shot) { ctx.globalAlpha = Lr.shotAlpha; ctx.drawImage(PV.shot.canvas, sx0, sz0, sw, sh); ctx.globalAlpha = 1; } },
      canopy: () => { const c = canopyCanvas(); if (c) { ctx.globalAlpha = Lr.canopyAlpha; ctx.drawImage(c, sx0, sz0, sw, sh); ctx.globalAlpha = 1; } },
      geology: () => { if (window.Geology) Geology.planDraw(ctx, toScreen, PV.scale, false); }, // the Geological Studio's exposures (geology.js)
      data: () => { if (window.DataLayers) DataLayers.planDraw(ctx, dpr, PV.scale, PV.cx, PV.cz, W, H); }, // the project's data layers (datalayers.js)
      roads: drawRoads, bldg: drawBuildingPlan,
      contours: () => { if (PV.cont) drawContours(); },
      models: () => { if (!S.placed.length) return; ctx.fillStyle = '#f3ffd9'; ctx.strokeStyle = '#132219'; ctx.lineWidth = 0.8; const r = clamp(PV.scale * 0.5, 1.2, 4), n = Math.min(S.placed.length, 30000);
        for (let k = 0; k < n; k++) { const p = S.placed[k], [x, z] = toScreen(p.x, p.z); if (x < -5 || z < -5 || x > W + 5 || z > H + 5) continue; ctx.beginPath(); ctx.arc(x, z, r, 0, TAU); ctx.fill(); if (r > 2) ctx.stroke(); } } };
    for (const k of drawOrder()) if (Lr[k] && DRAW[k]) DRAW[k]();
    ctx.strokeStyle = '#d9f2e2aa'; ctx.lineWidth = 1; ctx.strokeRect(sx0 + 0.5, sz0 + 0.5, sw - 1, sh - 1);
    drawViewer(); { const OV = overlay(); if (OV) { OV.draw(ctx, toScreen, PV.scale, W, H); cv.dataset.overlay = '1'; $p('pvStatus').textContent = OV.hint(PV.pointer); } else { delete cv.dataset.overlay; drawOp(); } } drawScale();
    $p('pvZoomValue').textContent = Math.round(PV.scale / fitScale() * 100) + '%';
  }
  function drawStreams() {
    if (!S.hydro) return; const Hh = S.hydro; ctx.save(); ctx.setTransform(dpr * PV.scale, 0, 0, dpr * PV.scale, dpr * (W / 2 - PV.cx * PV.scale), dpr * (H / 2 - PV.cz * PV.scale));
    const stroke = (ls, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w / PV.scale; ctx.beginPath(); for (const l of ls) { ctx.moveTo(l[0][0], l[0][1]); for (let q = 1; q < l.length; q++) ctx.lineTo(l[q][0], l[q][1]); } ctx.stroke(); };
    if (S.hyd && S.hyd.model && Hh.lines) stroke(Hh.lines, '#8fdcf2', 1.1); if (S.hyd && S.hyd.mapped && Hh.mappedLines) stroke(Hh.mappedLines, '#2f6fd8', 1.8); ctx.restore();
  }
  function drawContours() {
    const C = PV.cont; ctx.save(); ctx.setTransform(dpr * PV.scale, 0, 0, dpr * PV.scale, dpr * (W / 2 - PV.cx * PV.scale), dpr * (H / 2 - PV.cz * PV.scale));
    ctx.strokeStyle = PV.layers.imagery ? '#fff2c8b0' : '#2c2216a8'; ctx.lineWidth = 0.7 / PV.scale; ctx.stroke(C.minor); ctx.lineWidth = 1.5 / PV.scale; ctx.stroke(C.major); ctx.restore();
    if (PV.scale * C.step * 5 < 18) return; ctx.font = '600 10px DM Sans, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [x, z, lev] of C.labels) { const [a, b] = toScreen(x, z); if (a < 0 || b < 0 || a > W || b > H) continue; const t = (Math.round(lev * 10) / 10) + ' m', w = ctx.measureText(t).width + 6; ctx.fillStyle = '#0e1a19cc'; ctx.fillRect(a - w / 2, b - 7, w, 14); ctx.fillStyle = '#f1e6c8'; ctx.fillText(t, a, b); }
  }
  function drawViewer() {
    const veh = S.mode === 'drive' && typeof DRIVE !== 'undefined' ? DRIVE : null, [x, z] = toScreen(veh ? veh.x : S.camera.x, veh ? veh.z : S.camera.z);
    ctx.save(); ctx.translate(x, z); ctx.rotate(veh ? veh.heading : S.camera.yaw); ctx.fillStyle = '#dfffa4'; ctx.strokeStyle = '#10251b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7.5, 8.5); ctx.lineTo(0, 4.5); ctx.lineTo(-7.5, 8.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function brushPath(x, z, r) {
    const [a, b] = toScreen(x, z), R = r * PV.scale; ctx.beginPath();
    if (PAINT.shape === 'square') ctx.rect(a - R, b - R, 2 * R, 2 * R); else if (PAINT.shape === 'diamond') { ctx.moveTo(a, b - R); ctx.lineTo(a + R, b); ctx.lineTo(a, b + R); ctx.lineTo(a - R, b); ctx.closePath(); } else ctx.arc(a, b, R, 0, TAU);
  }
  const grassing = () => PAINT.active && PAINT.tool === 'grass' && !!window.GrassPaint;
  const erasing = () => PV.erase || PV.tool === 'eraser' || (grassing() ? GrassPaint.state.type === 'erase' : PAINT.biome === PaintBiomes.ERASE);
  const inkCol = () => { const c = erasing() ? [1, 0.38, 0.32] : grassing() ? GrassPaint.color() : (PaintBiomes.BIOMES[PAINT.biome] || {}).color || [1, 1, 1]; return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`; };
  function drawOp() {
    const col = inkCol(), p = PV.pointer, op = PV.op; ctx.lineWidth = 1.6; ctx.setLineDash([]);
    if (p && (PV.tool === 'brush' || PV.tool === 'eraser' || PV.tool === 'line') && !PV.pinch) {
      brushPath(p[0], p[1], PAINT.radius); ctx.strokeStyle = '#0b1513'; ctx.lineWidth = 3.2; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
      if (PAINT.hard < 1) { brushPath(p[0], p[1], PAINT.radius * PAINT.hard); ctx.setLineDash([3, 3]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
    }
    const fillShape = (build) => { ctx.beginPath(); build(); ctx.fillStyle = col.replace('rgb', 'rgba').replace(')', ',.28)'); ctx.fill(); ctx.strokeStyle = '#0b1513'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]); };
    if (op && op.kind === 'line' && op.b) { const [a, b] = toScreen(...op.a), [c, d] = toScreen(...op.b); ctx.strokeStyle = col; ctx.globalAlpha = 0.45; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, 2 * PAINT.radius * PV.scale); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineCap = 'butt'; }
    if (op && (op.kind === 'rect' || op.kind === 'ellipse') && op.b) { const [a, b] = toScreen(...op.a), [c, d] = toScreen(...op.b); fillShape(() => op.kind === 'rect' ? ctx.rect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)) : ctx.ellipse((a + c) / 2, (b + d) / 2, Math.abs(c - a) / 2, Math.abs(d - b) / 2, 0, 0, TAU)); }
    if (op && op.kind === 'lasso' && op.pts.length > 1) fillShape(() => { op.pts.forEach((q, i) => { const [a, b] = toScreen(q[0], q[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); });
    if (PV.poly && PV.poly.length) {
      const pts = PV.poly.concat(p ? [p] : []); fillShape(() => { pts.forEach((q, i) => { const [a, b] = toScreen(q[0], q[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); });
      PV.poly.forEach((q, i) => { const [a, b] = toScreen(q[0], q[1]); ctx.beginPath(); ctx.arc(a, b, i ? 3.5 : 5.5, 0, TAU); ctx.fillStyle = i ? col : '#fff'; ctx.fill(); ctx.strokeStyle = '#0b1513'; ctx.lineWidth = 1.5; ctx.stroke(); });
    }
  }
  function drawScale() {
    const want = 110 / PV.scale; let s = 1; for (const v of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000]) if (v <= want) s = v; const px = s * PV.scale, x = 14, y = H - 18;
    ctx.fillStyle = '#0e1a19c0'; ctx.fillRect(x - 6, y - 15, px + 46, 25); ctx.strokeStyle = '#e9f2ed'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 4); ctx.stroke();
    ctx.fillStyle = '#e9f2ed'; ctx.font = '600 10px DM Sans, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(s >= 1000 ? s / 1000 + ' km' : s + ' m', x + px + 6, y + 1);
    ctx.textAlign = 'center'; ctx.fillText('N', W - 18, 22); ctx.beginPath(); ctx.moveTo(W - 18, 27); ctx.lineTo(W - 22, 38); ctx.lineTo(W - 18, 35); ctx.lineTo(W - 14, 38); ctx.closePath(); ctx.fill();
  }

  /* ---------------------------------------------------------------- tools */
  const inPoly = (pts) => (x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const boxOf = (pts) => [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
  // Every change goes through paint.js with the erase switch set for just that call.
  function act(fn) { const was = PAINT.erasing; PAINT.erasing = erasing(); try { return fn(); } finally { PAINT.erasing = was; } }
  let flashT = 0; function flash(msg) { showToast(msg); if (!popped()) return; const b = $p('pvLoad'); b.textContent = msg; b.hidden = false; clearTimeout(flashT); flashT = setTimeout(() => { b.hidden = true; }, 2600); }
  function report(n, what) { flash(n ? `${what}: ${Math.round(n * S.width * S.depth / (PAINT.n * PAINT.n)).toLocaleString()} m² ${erasing() ? 'erased' : 'painted'}` : `${what}: nothing to change there` + (PAINT.over !== 'all' ? ' (Paint over limits it)' : '')); draw(); }
  function polygonDone(pts, what) { if (pts.length < 3) return; const n = act(() => PaintBiomes.region(inPoly(pts), boxOf(pts))); report(n, what); }
  function setTool(t) {
    if (PV.poly) PV.poly = null; PV.op = null; PV.tool = t;
    for (const b of pane.querySelectorAll('.pv-tool[data-tool]')) { const on = b.dataset.tool === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    cv.dataset.tool = t; hint(); draw();
  }
  function setErase(on) { PV.erase = !!on; const b = $p('pvErase'); b.classList.toggle('on', PV.erase); b.setAttribute('aria-pressed', PV.erase ? 'true' : 'false'); hint(); draw(); }
  const HINTS = { brush: 'Drag to paint', eraser: 'Drag to rub paint out', line: 'Drag a straight stroke', rect: 'Drag a rectangle', ellipse: 'Drag an ellipse', lasso: 'Draw round an area; let go to fill it',
    polygon: 'Click the corners; double-click, Enter or the first corner closes it · Backspace takes the last one back', fill: 'Click a patch to fill it', picker: 'Click painted ground to take up its biome', pan: 'Drag to move the map' };
  function hint(extra) {
    const p = PV.pointer, B = PaintBiomes.BIOMES[PAINT.biome], gr = grassing(), what = gr ? GrassPaint.label() : erasing() ? 'ERASING' : B ? B.label : '—'; let at = '';
    if (p && Math.abs(p[0]) <= S.width / 2 && Math.abs(p[1]) <= S.depth / 2) { const v = PaintBiomes.valueAt(p[0], p[1]); at = ` · ${p[0].toFixed(0)}, ${(-p[1]).toFixed(0)} m · ${rawHeightAt(p[0], p[1]).toFixed(1)} m elev · ${!v ? (gr ? 'no grass' : 'unpainted') : gr ? GrassPaint.TYPES.find((t) => t.key === v.type).label + ' ' + Math.round(v.density * 100) + '%' : PaintBiomes.BIOMES[v.b].label}`; }
    $p('pvStatus').textContent = `${what} · ${HINTS[PV.tool]}${at}${extra ? ' · ' + extra : ''}`;
  }
  function credit() { const parts = []; if (PV.layers.imagery) parts.push('Imagery © Esri, Maxar, Earthstar Geographics' + (S.source === 'demo' ? ' (the real place; this terrain is illustrative)' : '')); $p('pvCredit').textContent = parts.join(' · '); $p('pvCredit').hidden = !parts.length; }

  /* ---------------------------------------------------------------- pointer */
  // An OVERLAY is another tool that works on this map (earthworks.js): while it is in hand it takes the pointer and the keys
  // and draws over the layers; panning and zooming stay the pane's. { active(), down, move, up, dbl, key, draw, hint }.
  const overlay = () => (PlanView.overlay && PlanView.overlay.active() ? PlanView.overlay : null);
  function down(e) {
    PV.pointers.set(e.pointerId, [e.clientX, e.clientY]); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
    if (PV.pointers.size === 2) { // a second finger: this is a pinch, not a stroke
      if (PAINT.stroke && typeof paintCancelStroke === 'function') paintCancelStroke(); if (PlanView.overlay && PlanView.overlay.cancel) PlanView.overlay.cancel(); PV.op = null; const [a, b] = [...PV.pointers.values()]; PV.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; draw(); return; }
    const w = evWorld(e); PV.pointer = w;
    { const OV = overlay(); if (OV) { if (e.button === 1 || e.button === 2 || PV.space) { PV.op = { kind: 'pan', last: [e.clientX, e.clientY] }; cv.classList.add('panning'); e.preventDefault(); return; }
      if (e.button !== 0) return; e.preventDefault(); PV.op = { kind: 'overlay' }; OV.down(w, e, PV.scale); draw(); return; } }
    if (!(PAINT.active && (PAINT.tool === 'biome' || PAINT.tool === 'grass')) && window.TerrainExplorer && TerrainExplorer.setTool) TerrainExplorer.setTool('paint');
    if (e.button === 1 || e.button === 2 || PV.space || PV.tool === 'pan') { PV.op = { kind: 'pan', last: [e.clientX, e.clientY], from: e.button === 0 && !PV.space ? [e.clientX, e.clientY] : null }; cv.classList.add('panning'); e.preventDefault(); return; }
    if (e.button !== 0) return; e.preventDefault();
    const t = PV.tool;
    if (t === 'brush' || t === 'eraser') { PV.op = { kind: 'stroke' }; PAINT.erasing = erasing(); PaintBiomes.beginStroke(); PaintBiomes.strokeTo(w[0], w[1]); draw(); return; }
    if (t === 'line' || t === 'rect' || t === 'ellipse') { PV.op = { kind: t, a: w, b: null }; return; }
    if (t === 'lasso') { PV.op = { kind: 'lasso', pts: [w] }; return; }
    if (t === 'polygon') {
      if (PV.poly && PV.poly.length > 2) { const [a, b] = toScreen(...PV.poly[0]), [c, d] = toScreen(...w); if (Math.hypot(a - c, b - d) < 10) { const pts = PV.poly; PV.poly = null; polygonDone(pts, 'Polygon'); return; } }
      (PV.poly = PV.poly || []).push(w); draw(); return; }
    if (t === 'fill') { const n = act(() => PaintBiomes.flood(w[0], w[1])); report(n, 'Fill'); return; }
    if (t === 'picker') { const b = PaintBiomes.pick(w[0], w[1]); if (b) { flash('Picked: ' + (b.type ? GrassPaint.TYPES.find((q) => q.key === b.type).label + ' · ' + Math.round(b.density * 100) : PaintBiomes.BIOMES[b.b].label + ' · ' + Math.round(b.d * 100)) + '%'); setErase(false); setTool(PV.lastTool || 'brush'); } else flash('Nothing is painted there'); return; }
  }
  function move(e) {
    if (PV.pointers.has(e.pointerId)) PV.pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (PV.pinch && PV.pointers.size >= 2) { const [a, b] = [...PV.pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r = cv.getBoundingClientRect();
      PV.cx -= (m[0] - PV.pinch.m[0]) / PV.scale; PV.cz -= (m[1] - PV.pinch.m[1]) / PV.scale; zoomAt(d / Math.max(1, PV.pinch.d), m[0] - r.left, m[1] - r.top); PV.pinch = { d, m }; return; }
    const w = evWorld(e); PV.pointer = w; const op = PV.op;
    if (op && op.kind === 'pan') { PV.cx -= (e.clientX - op.last[0]) / PV.scale; PV.cz -= (e.clientY - op.last[1]) / PV.scale; op.last = [e.clientX, e.clientY]; clampView(); }
    else if (overlay()) { overlay().move(w, e, !!(op && op.kind === 'overlay'), PV.scale); $p('pvStatus').textContent = overlay().hint(w); draw(); return; }
    else if (op && op.kind === 'stroke' && PAINT.stroke) PaintBiomes.strokeTo(w[0], w[1]);
    else if (op && (op.kind === 'line' || op.kind === 'rect' || op.kind === 'ellipse')) { let b = w; if (e.shiftKey && op.kind !== 'line') { const s = Math.max(Math.abs(w[0] - op.a[0]), Math.abs(w[1] - op.a[1])); b = [op.a[0] + Math.sign(w[0] - op.a[0]) * s, op.a[1] + Math.sign(w[1] - op.a[1]) * s]; } op.b = b; }
    else if (op && op.kind === 'lasso') { const l = op.pts[op.pts.length - 1]; if (Math.hypot(w[0] - l[0], w[1] - l[1]) * PV.scale > 3) op.pts.push(w); }
    hint(); draw();
  }
  function up(e) {
    PV.pointers.delete(e.pointerId); if (PV.pinch) { if (PV.pointers.size < 2) PV.pinch = null; return; }
    const op = PV.op; PV.op = null; cv.classList.remove('panning'); if (!op) return;
    if (op.kind === 'overlay') { if (PlanView.overlay) PlanView.overlay.up(evWorld(e), e, PV.scale); draw(); return; }
    // A click with the Pan tool (no drag) reads what is there: the project's data layers and the site model (datalayers.js).
    if (op.kind === 'pan' && op.from && Math.hypot(e.clientX - op.from[0], e.clientY - op.from[1]) < 4 && window.DataLayers) { const [x, z] = evWorld(e); if (Math.abs(x) <= S.width / 2 && Math.abs(z) <= S.depth / 2) DataLayers.planIdentify(x, z, e, pane); return; }
    if (op.kind === 'stroke') { PaintBiomes.endStroke(); PAINT.erasing = false; }
    else if (op.kind === 'line' && op.b) { act(() => { PaintBiomes.beginStroke(); PaintBiomes.strokeTo(op.a[0], op.a[1]); PaintBiomes.strokeTo(op.b[0], op.b[1]); PaintBiomes.endStroke(); }); }
    else if ((op.kind === 'rect' || op.kind === 'ellipse') && op.b) {
      const x0 = Math.min(op.a[0], op.b[0]), x1 = Math.max(op.a[0], op.b[0]), z0 = Math.min(op.a[1], op.b[1]), z1 = Math.max(op.a[1], op.b[1]); if ((x1 - x0) * PV.scale < 3 && (z1 - z0) * PV.scale < 3) { draw(); return; }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = Math.max(1e-3, (x1 - x0) / 2), rz = Math.max(1e-3, (z1 - z0) / 2);
      const n = act(() => PaintBiomes.region(op.kind === 'rect' ? (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 : (x, z) => ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1, [x0, z0, x1, z1]));
      report(n, op.kind === 'rect' ? 'Rectangle' : 'Ellipse'); }
    else if (op.kind === 'lasso') polygonDone(op.pts, 'Lasso');
    draw();
  }
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { PV.pointers.delete(e.pointerId); PV.pinch = null; if (PV.op && PV.op.kind === 'stroke' && typeof paintCancelStroke === 'function') paintCancelStroke(); PV.op = null; draw(); });
  cv.addEventListener('pointerleave', () => { if (!PV.op) { PV.pointer = null; hint(); draw(); } });
  cv.addEventListener('dblclick', (e) => { if (overlay()) { e.preventDefault(); overlay().dbl(evWorld(e), e); draw(); return; } if (PV.tool === 'polygon' && PV.poly) { e.preventDefault(); const pts = PV.poly.slice(0, -1); PV.poly = null; polygonDone(pts, 'Polygon'); } });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); if (e.shiftKey && (PV.tool === 'brush' || PV.tool === 'eraser' || PV.tool === 'line')) { PaintBiomes.setRadius(PAINT.radius * Math.exp(-(e.deltaY || e.deltaX) * 0.0015)); draw(); return; } zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });

  /* ---------------------------------------------------------------- the controls */
  for (const b of pane.querySelectorAll('.pv-tool[data-tool]')) b.addEventListener('click', () => { if (b.dataset.tool !== 'picker') PV.lastTool = b.dataset.tool; else PV.lastTool = PV.tool === 'picker' ? PV.lastTool : PV.tool; setTool(b.dataset.tool); b.blur(); });
  $p('pvErase').addEventListener('click', (e) => { setErase(!PV.erase); e.currentTarget.blur(); });
  const bindCheck = (id, k, after) => { const c = $p(id); c.checked = !!PV.layers[k]; c.addEventListener('change', () => { PV.layers[k] = c.checked; keepLayers(); credit(); tocSync(); if (after) after(c.checked); draw(); }); };
  bindCheck('pvHill', 'hill'); bindCheck('pvCont', 'contours'); bindCheck('pvImg', 'imagery'); bindCheck('pvWater', 'water'); bindCheck('pvPaint', 'paint'); bindCheck('pvGrass', 'grass'); bindCheck('pvModels', 'models'); bindCheck('pvGeology', 'geology'); bindCheck('pvData', 'data');
  bindCheck('pvStands', 'stands'); bindCheck('pvWet', 'wet'); bindCheck('pvRoads', 'roads'); bindCheck('pvBldg', 'bldg'); bindCheck('pvChm', 'chm'); bindCheck('pvCanopy', 'canopy');
  bindCheck('pvShot', 'shot', (on) => { if (on && !PV.shot) renderShot(); });
  { const c = $p('pvShotGround'); c.checked = PV.layers.shotGround !== false; c.addEventListener('change', () => { PV.layers.shotGround = c.checked; keepLayers(); renderShot(); }); }
  $p('pvShotBtn').addEventListener('click', () => renderShot());
  $p('pvTerrain').value = PV.layers.terrain; $p('pvTerrain').addEventListener('change', (e) => { PV.layers.terrain = e.target.value; PV.layers.hill = true; $p('pvHill').checked = true; keepLayers(); tocSync(); e.target.blur(); draw(); });
  $p('pvDataBtn').addEventListener('click', (e) => { if (window.DataLayers) DataLayers.planMenu(e.currentTarget); });
  const bindAlpha = (id, k) => { const r = $p(id); r.value = Math.round(PV.layers[k] * 100); setRangeBackground(r); r.addEventListener('input', () => { PV.layers[k] = +r.value / 100; setRangeBackground(r); keepLayers(); draw(); }); };
  bindAlpha('pvImgAlpha', 'imgAlpha'); bindAlpha('pvPaintAlpha', 'paintAlpha'); bindAlpha('pvStandAlpha', 'standAlpha'); bindAlpha('pvChmAlpha', 'chmAlpha'); bindAlpha('pvCanopyAlpha', 'canopyAlpha'); bindAlpha('pvShotAlpha', 'shotAlpha');
  tocWire();
  $p('pvInterval').value = String(PV.layers.interval || 0); $p('pvInterval').addEventListener('change', (e) => { PV.layers.interval = +e.target.value; if (+e.target.value) { PV.layers.contours = true; $p('pvCont').checked = true; } keepLayers(); e.target.blur(); draw(); });
  // The brush, from the pane: the same biome list and size as the brush bar (paint.js), kept in step with it.
  { const sel = $p('pvBiome'), src = document.getElementById('bpBiome'); if (src) sel.innerHTML = src.innerHTML;
    sel.addEventListener('change', () => { PaintBiomes.setBiome(sel.value); sel.blur(); syncBrush(); draw(); });
    $p('pvSize').addEventListener('input', (e) => { PaintBiomes.setRadius(+e.target.value); syncBrush(); draw(); }); }
  function syncBrush() {
    const sel = $p('pvBiome'), B = PaintBiomes.BIOMES[PAINT.biome]; if (sel.value !== PAINT.biome) sel.value = PAINT.biome; const sw = $p('pvSwatch'); sw.style.background = B ? `rgb(${B.color.map((v) => Math.round(v * 255)).join(',')})` : ''; sw.classList.toggle('bp-erase', !B);
    const r = $p('pvSize'); if (+r.value !== PAINT.radius) { r.value = PAINT.radius; setRangeBackground(r); } $p('pvSizeValue').textContent = PAINT.radius + ' m';
  }
  $p('pvZoomValue').addEventListener('click', fit);
  $p('pvPop').addEventListener('click', (e) => { e.currentTarget.blur(); if (!window.PopOut) return; if (popped()) PopOut.dock(); else PopOut.open('plan'); });
  $p('pvIn').addEventListener('click', () => zoomAt(1.4)); $p('pvOut').addEventListener('click', () => zoomAt(1 / 1.4)); $p('pvFit').addEventListener('click', fit); $p('pvClose').addEventListener('click', () => planShow(false));

  /* ---------------------------------------------------------------- keys */
  const KEYTOOL = Object.fromEntries(TOOLS.map(([k, , key]) => [key, k]));
  function onKey(e) {
    if (!PV.open || e.ozoneForwarded) return; const ae = pane.ownerDocument.activeElement, tag = (ae?.tagName || '').toLowerCase(), typing = (tag === 'input' && !['range', 'checkbox'].includes(ae.type)) || tag === 'textarea' || tag === 'select'; if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(); let used = true;
    if (k !== ' ' && k !== 'm' && k !== '+' && k !== '=' && k !== '-' && overlay()) { if (overlay().key(e)) { e.preventDefault(); e.stopImmediatePropagation(); draw(); } return; }
    if (k === ' ') { PV.space = true; cv.classList.add('pan-ready'); }
    else if (k === 'escape') { if (PV.poly || PV.op) { PV.poly = null; PV.op = null; draw(); } else if (!popped()) planShow(false); }
    else if (k === 'enter' && PV.poly) { const pts = PV.poly; PV.poly = null; polygonDone(pts, 'Polygon'); }
    else if (k === 'backspace' && PV.poly) { PV.poly.pop(); if (!PV.poly.length) PV.poly = null; draw(); }
    else if (k === 'x') setErase(!PV.erase);
    else if (k === 'm') { if (popped()) used = false; else planShow(false); }
    else if (k === '+' || k === '=') zoomAt(1.4); else if (k === '-') zoomAt(1 / 1.4);
    else if (KEYTOOL[k]) { if (KEYTOOL[k] !== 'picker') PV.lastTool = KEYTOOL[k]; else PV.lastTool = PV.tool; setTool(KEYTOOL[k]); }
    else if (k === '[' || k === ']') { used = false; setTimeout(draw, 0); }
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  const onKeyUp = (e) => { if (e.key === ' ') { PV.space = false; cv.classList.remove('pan-ready'); } };
  window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp);
  window.addEventListener('keydown', (e) => { if (PV.open || e.ozoneForwarded || e.key.toLowerCase() !== 'm' || e.ctrlKey || e.metaKey || e.altKey) return; const tag = (document.activeElement?.tagName || '').toLowerCase(); if (tag === 'input' && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox' || tag === 'textarea' || tag === 'select') return; e.preventDefault(); planShow(true); });

  /* ---------------------------------------------------------------- open and close */
  // The pane sits above the build toolbar, whatever its height.
  function fitAboveDock() { const dock = $p('buildDock'); if (!PV.open) return; if (popped() || document.getElementById('app').classList.contains('stu')) { pane.style.top = pane.style.bottom = ''; return; } const top = dock && !dock.hidden ? dock.getBoundingClientRect().top : 0, appR = document.getElementById('app').getBoundingClientRect(); pane.style.bottom = top > 0 ? Math.max(60, appR.bottom - top + 10) + 'px' : '';
    const tb = document.querySelector('#app .tool-bar'), tbR = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect() : null; pane.style.top = tbR && tbR.height ? Math.round(tbR.bottom - appR.top + 8) + 'px' : ''; }
  { const dock = $p('buildDock'); if (dock) new ResizeObserver(fitAboveDock).observe(dock); window.addEventListener('resize', fitAboveDock); }
  // browse: open as a MAP to look at (the Plan tab of viewtabs.js) — the Pan tool, and no brush taken up.
  window.planShow = function (on, opts) {
    on = !!on; const browse = !!(opts && opts.browse); if (on === PV.open) return; PV.open = on; pane.hidden = !on; document.body.classList.toggle('planning', on); const b = $p('bdPlan'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    if (on) {
      if (!browse && !overlay() && typeof builderShow === 'function' && $p('buildDock')?.hidden) builderShow(true);
      if (!browse && !overlay() && window.TerrainExplorer && TerrainExplorer.setTool && !(PAINT.active && (PAINT.tool === 'biome' || PAINT.tool === 'grass'))) TerrainExplorer.setTool('paint');
      fitAboveDock(); setTool(browse && !(PAINT.active && (PAINT.tool === 'biome' || PAINT.tool === 'grass')) ? 'pan' : PV.tool); setErase(PV.erase); credit(); syncBrush(); hostWin().requestAnimationFrame(() => { fitAboveDock(); if (!PV.seen) fit(); draw(); });
    }
    else { PV.op = null; PV.poly = null; if (PAINT.stroke) PaintBiomes.endStroke(); }
  };
  // Keep the map current: the paint as it changes, the viewer as it moves, the water and terrain when they are rebuilt.
  if (typeof buildMiniBackground === 'function') { const f = buildMiniBackground; buildMiniBackground = function () { const r = f.apply(this, arguments); PV.waterDirty = true; draw(); return r; }; }
  if (typeof createTerrainMesh === 'function') { const f = createTerrainMesh; createTerrainMesh = function () { const r = f.apply(this, arguments); PV.terrainVer++; draw(); return r; }; }
  let lastSig = '';
  setInterval(() => { if (!PV.open) return; fitAboveDock(); const c = S.camera, sig = [PAINT.cells, PAINT.undo.length, PAINT.redo.length, S.placed.length, Math.round(c.x), Math.round(c.z), Math.round(c.yaw * 20), PAINT.biome, PAINT.radius].join('|'); if (sig !== lastSig) { lastSig = sig; syncBrush(); hint(); draw(); } }, 250);
  window.addEventListener('ozone-brush', () => { if (overlay()) return; if (PV.open && !popped() && !document.body.classList.contains('scene-popped') && !document.body.classList.contains('vt-keep-plan') && !(PAINT.active && (PAINT.tool === 'biome' || PAINT.tool === 'grass'))) planShow(false); });
  // A way in from the small plan view too.
  { const top = document.querySelector('.minimap-top'); if (top) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pv-open-mini'; b.title = 'Open the full-size plan view (M)'; b.setAttribute('aria-label', b.title); b.innerHTML = svg('plan', 13); b.addEventListener('click', (e) => { e.stopPropagation(); planShow(true); }); top.append(b); } }
  // Moving the pane to another window (popout.js): watch its size and keys there, and draw at its pixel ratio.
  let hostKeys = null;
  function rehost() {
    ro.disconnect(); const w = hostWin(); ro = new w.ResizeObserver(onResize); ro.observe(cv.parentElement);
    if (hostKeys) { hostKeys.removeEventListener('keydown', onKey, true); hostKeys.removeEventListener('keyup', onKeyUp); hostKeys = null; }
    if (w !== window) { w.addEventListener('keydown', onKey, true); w.addEventListener('keyup', onKeyUp); hostKeys = w; }
    pane.style.top = pane.style.bottom = ''; raf = 0; const pb = $p('pvPop'); pb.innerHTML = svg(w !== window ? 'dock' : 'popout', 15); pb.title = w !== window ? 'Put the plan view back in the main window' : 'Pop the plan view out into a window of its own'; pb.setAttribute('aria-label', pb.title);
    $p('pvClose').hidden = w !== window; onResize(); fitAboveDock(); draw();
  }
  window.PlanView = { overlay: (window.PlanView && window.PlanView.overlay) || null, state: PV, rehost, pane: () => pane, draw, show: (on) => planShow(on), setTool, setErase, fit, zoomAt, toScreen, toWorld,
    // for the layout sheets (layout-studio.js): the layers this pane builds, and contours at any interval
    parts: () => { ensureLayers(); return { hill: PV.hill, img: PV.img, water: waterCanvas, paint: buildPaint() ? paintCanvas : null, stands: standCanvas(), wet: wetCanvas(), chm: chmCanvas(), canopy: canopyCanvas(), shot: PV.shot && PV.shot.canvas }; }, renderShot, contoursFor, loadImagery, niceInterval };
})();
