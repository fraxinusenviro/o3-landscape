/* OZONE — GIS layers, buildings and pins in the explorer (classic script after app.js; shares its globals).
 *
 *  GIS LAYERS  Nova Scotia layers (gis.js) read for the square and burnt into a land model. The model steers the vegetation
 *              — species mix, density and height by forest stand; no trees on fields, roads, built land or open water;
 *              shrubs on harvests and brush; black spruce and tamarack on bogs — and the ground photographs (grass on
 *              fields, stony ground on barrens and gravel roads, peat and moss on wetlands, slash on harvests, asphalt on
 *              paved roads). Both are switchable, and the land classes found are listed.
 *  BUILDINGS   OpenStreetMap (osm.js) or NS Topographic Database footprints, extruded from the ground, sunlit and
 *              shadowed with the scene; flat footprints instead if extrusion is off.
 *  PINS        Click the terrain to drop a pin; it reports latitude/longitude (decimal and DMS) and UTM on NAD83(CSRS),
 *              with the ground elevation, and can be copied, renamed, deleted and exported (CSV, GeoJSON).
 */
const LAYERS = { land: null, tex: null, texB: null, buildings: [], bmesh: null, status: {}, loading: null, useVeg: true, useTex: true,
  show: true, extrude: true, bscale: 1, simple: false, choices: { osm: true, forest: true, wetlands: true, roads: true, nsbuildings: false } };
const LAYER_DEFS = () => [{ id: 'osm', name: 'OpenStreetMap buildings (3D)', geom: 'polygon', color: '#e8c79a', source: 'OpenStreetMap contributors, via OpenFreeMap vector tiles', use: 'Building footprints extruded to their mapped height (or levels); a nominal height where none is mapped.' }, ...HRDEMGis.CATALOG];

/* ---------------------------------------------------------------- the land model, as the other modules ask for it */
function landAt(x, z) { return LAYERS.land && LAYERS.useVeg ? LAYERS.land.at(x, z) : null; }
function landStandIndex(x, z) { const L = LAYERS.land; if (!L || !LAYERS.useVeg) return null; const i = Math.floor((x + L.width / 2) / L.width * L.n), j = Math.floor((z + L.depth / 2) / L.depth * L.n); if (i < 0 || j < 0 || i >= L.n || j >= L.n) return null; const s = L.stand[j * L.n + i]; return s >= 0 ? s : null; }
function landReset() { LAYERS.land = null; LAYERS.baseLand = null; LAYERS.standTex && gl.deleteTexture(LAYERS.standTex); LAYERS.standTex = null; LAYERS.buildings = []; LAYERS.status = {}; if (LAYERS.bmesh) { destroyBuildingMesh(); } updateLayersPanel(); }
function landTexOn() { return !!(LAYERS.land && LAYERS.useTex && LAYERS.tex); }
function bindLandTextures(program) {
  const on = landTexOn();
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, on ? LAYERS.tex : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uLand'), 6);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, on ? LAYERS.texB : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uLandB'), 7);
  gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, on ? LAYERS.texC : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uLandC'), 9);
  gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, on && LAYERS.texD ? LAYERS.texD : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uLandD'), 14);
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, on && LAYERS.texE ? LAYERS.texE : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uLandE'), 15);
  const st = (S.view === 'stands' || (typeof PAINT !== 'undefined' && PAINT.active && PAINT.overlay && !S.bare)) && !!LAYERS.standTex; // Stands view, and under the biome brush
  gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, st ? LAYERS.standTex : COVER.tex); gl.uniform1i(gl.getUniformLocation(program, 'uStand'), 8);
  gl.activeTexture(gl.TEXTURE0); uniform1(program, 'uLandOn', on ? 1 : 0); uniform1(program, 'uStandOn', st ? 1 : 0);
}
/* The STANDS view: the forest inventory draped on the ground — forest stands in their leading species' x-ray colour (so the
 * two views agree), other land by class, stand boundaries drawn darker, mapped wetland tinted. */
const CLASS_COLORS = { forest: [.37, .56, .31], harvest: [.79, .64, .42], brush: [.73, .77, .42], dead: [.54, .42, .29], treated: [.50, .68, .42], meadow: [.84, .89, .54],
  barren: [.72, .66, .60], bog: [.31, .60, .54], oldfield: [.81, .85, .54], agri: [.90, .83, .42], water: [.25, .50, .75], coastal: [.85, .79, .63], urban: [.60, .56, .56], utility: [.88, .69, .82] };
function standColor(st) { if (st.color) return st.color; if (st.cls === 'forest' && st.comp) { let best = null, bv = -1; for (const k in st.comp) if (st.comp[k] > bv) { bv = st.comp[k]; best = k; } if (XRAY_COLORS[best]) return XRAY_COLORS[best]; } return CLASS_COLORS[st.cls] || [.5, .5, .5]; }
function leadingSpecies(st) { if (!st.comp) return null; return Object.entries(st.comp).sort((a, b) => b[1] - a[1]); }
function buildStandTexture() {
  const L = LAYERS.land; if (!L) return; const n = L.n, px = new Uint8Array(n * n * 4), S2 = L.stand;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, s = S2[k]; let col = null, a = 0;
    if (s >= 0) { col = standColor(L.stands[s]); a = 0.5;
      const edge = (i + 1 < n && S2[k + 1] !== s) || (j + 1 < n && S2[k + n] !== s) || (i > 0 && S2[k - 1] !== s) || (j > 0 && S2[k - n] !== s);
      if (edge) { col = col.map((v) => v * 0.3); a = 0.92; } }
    else if (L.wet[k] > 127) { col = CLASS_COLORS.bog; a = 0.45; }
    if (col) { px[k * 4] = col[0] * 255; px[k * 4 + 1] = col[1] * 255; px[k * 4 + 2] = col[2] * 255; px[k * 4 + 3] = a * 255; }
  }
  const t = LAYERS.standTex || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  LAYERS.standTex = t;
}
/* What is here: coordinates, elevation, and what each loaded layer says about the point. Rows of [label, value]. */
function identifyAt(x, z) {
  const rows = [], c = pinCoords({ x, z });
  rows.push(['Lat, long', `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`], ['UTM', `${c.utm.zone}${c.utm.hemi} ${c.utm.easting.toFixed(1)} E ${c.utm.northing.toFixed(1)} N`], ['Elevation', `${c.elev.toFixed(2)} m`]);
  if (typeof chmAt === 'function' && S.chm) rows.push(['Canopy (DSM)', `${chmAt(x, z).toFixed(1)} m`]);
  const L = LAYERS.land;
  if (!L) { rows.push(['GIS layers', S.georef ? 'not loaded — Map ▸ GIS layers' : 'none (synthetic terrain)']); return rows; }
  const a = L.at(x, z), st = a && a.stand;
  if (st) {
    rows.push(['Land', st.label]);
    const sp = leadingSpecies(st); if (sp) rows.push(['Species', sp.map(([k, v]) => `${window.VegEngine ? VegEngine.speciesName(k) : k} ${Math.round(v * 100)}%`).join(', ')]);
    if (st.codes) rows.push(['Inventory', st.codes]);
    if (st.height) rows.push(['Stand height', st.height + ' m']); if (st.crown != null) rows.push(['Crown closure', Math.round(st.crown * 100) + '%']);
  } else rows.push(['Land', 'no forest-inventory stand here']);
  if (a && a.wet > 0.5) rows.push(['Wetland', 'mapped (NSHN)']);
  if (a && a.road > 0.3) { let best = null, bd = Infinity; for (const r of L.roads) for (let i = 0; i + 1 < r.line.length; i++) { const [ax, az] = r.line[i], [bx, bz] = r.line[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(ax + t * dx - x, az + t * dz - z); if (d < bd) { bd = d; best = r; } }
    rows.push(['Road', (best && best.name ? best.name + ' · ' : '') + (best && best.paved ? 'paved' : 'gravel')]); }
  return rows;
}
function uploadLandTextures() {
  const L = LAYERS.land; if (!L) return; const n = L.n;
  const mk = (t, px) => { t = t || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const T = HRDEMGis.textureRaster(L);
  LAYERS.tex = mk(LAYERS.tex, T.a); LAYERS.texB = mk(LAYERS.texB, T.b); LAYERS.texC = mk(LAYERS.texC, T.c); LAYERS.texD = mk(LAYERS.texD, T.d); LAYERS.texE = mk(LAYERS.texE, T.e);
  buildStandTexture();
}

/* ---------------------------------------------------------------- reading the layers */
// opts.data: the features already in hand (a game level carries them, games/levelkit.js) — nothing is fetched.
async function loadLayers(choices, opts) {
  if (choices) Object.assign(LAYERS.choices, choices);
  if (!S.georef) { showToast('GIS layers need real terrain: load an HRDEM square first (the demonstration terrain is synthetic)'); updateLayersPanel(); return; }
  if (LAYERS.loading) LAYERS.loading.abort();
  const ctl = new AbortController(); LAYERS.loading = ctl;
  const [lat, lon] = S.origin, bb = HRDEMGis.bounds(lat, lon, S.width, S.depth), P = HRDEMGis.projector(lat, lon), C = LAYERS.choices, got = {};
  LAYERS.status = {}; for (const d of LAYER_DEFS()) if (C[d.id]) LAYERS.status[d.id] = { state: 'loading' };
  updateLayersPanel();
  const pre = opts && opts.data, jobs = pre ? [] : HRDEMGis.CATALOG.filter((d) => C[d.id]).map((d) => HRDEMGis.fetchLayer(d, bb, { signal: ctl.signal })
    .then((fs) => { got[d.id] = fs; LAYERS.status[d.id] = { state: 'ok', count: fs.length }; })
    .catch((e) => { LAYERS.status[d.id] = { state: 'error', msg: e.message }; console.warn('[GIS]', e); })
    .finally(updateLayersPanel));
  if (pre) for (const d of LAYER_DEFS()) if (C[d.id]) { if (pre[d.id]) { got[d.id] = pre[d.id]; LAYERS.status[d.id] = { state: 'ok', count: pre[d.id].length }; } else LAYERS.status[d.id] = { state: 'error', msg: 'not in this level' }; }
  if (C.osm && !pre) jobs.push(HRDEMOsm.fetchBuildings(bb, P.toXZ, { signal: ctl.signal })
    .then((bs) => { got.osm = HRDEMOsm.clipToSquare(bs, S.width, S.depth); LAYERS.status.osm = { state: 'ok', count: got.osm.length }; })
    .catch((e) => { LAYERS.status.osm = { state: 'error', msg: e.message }; console.warn('[OSM]', e); })
    .finally(updateLayersPanel));
  await Promise.all(jobs);
  if (ctl.signal.aborted) return; LAYERS.loading = null; LAYERS.raw = { choices: { ...C }, data: got };
  LAYERS.land = HRDEMGis.buildLand(got, { n: 256, width: S.width, depth: S.depth, lat, lon });
  LAYERS.buildings = [...(got.osm || []), ...LAYERS.land.nsBuildings];
  { const L = LAYERS.land; for (const b of got.osm || []) HRDEMGis.fillPolygon(b.rings, L.n, L.width, L.depth, (k) => { L.built[k] = 255; }); } // footprints: no trees
  // Painted biomes (paint.js) lie over what the layers say: keep the layers' own model, and compose the two.
  LAYERS.baseLand = LAYERS.land; if (typeof paintCompose === 'function') paintCompose(); else uploadLandTextures();
  rebuildBuildings();
  buildForest(); if (window.VegApp && VegApp.invalidate) VegApp.invalidate();
  updateLayersPanel();
  const errs = Object.entries(LAYERS.status).filter(([, s]) => s.state === 'error').length, ok = Object.values(LAYERS.status).filter((s) => s.state === 'ok').length;
  showToast(`GIS layers: ${ok} read${errs ? `, ${errs} unavailable` : ''}` + (LAYERS.buildings.length ? ` · ${LAYERS.buildings.length} buildings` : ''));
}

/* ---------------------------------------------------------------- buildings */
const buildingV = `#version 300 es
in vec3 aPos;in vec3 aNorm;in vec3 aCol;in float aPart;in vec3 aInfo;in vec3 aWall;uniform mat4 uProjection;uniform mat4 uView;
out vec3 vWorld;out vec3 vNorm;out vec3 vCol;out float vPart;out vec3 vInfo;out vec3 vWall;
void main(){vWorld=aPos;vNorm=aNorm;vCol=aCol;vPart=aPart;vInfo=aInfo;vWall=aWall;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
/* Materials by part (osm.js): 0 wall · 1 flat roof · 2 shingled roof · 3 standing-seam metal · 4 foundation · 5 plain · 6 trim.
 * vInfo = (ground-floor level, the building's seed, the wall material: 0 clapboard · 1 cedar shakes · 2 brick · 3 stucco or
 * concrete · 4 metal siding). Windows are laid in storeys from the building's own ground floor, framed in white trim on a house,
 * in bands on a block; some are lit after dusk. */
// The facades, roofs and their photographs are the City Explorer's own (buildings.js), so a street is the same street in both.
const buildingF = `#version 300 es
${commonFrag}
${OzoneMidground.GLSL}
in vec3 vCol;in float vPart;in vec3 vInfo;in vec3 vWall;uniform float uBase;
const bool city=true;float night=0.,commerce=.6;vec3 glow=vec3(0.);
float hash(vec2 q){return rand2(q);}float noise(vec2 q){return groundNoise(q);}
vec3 sky(vec3 r){return mix(uFogColor,uFogColor*vec3(.42,.62,.95),smoothstep(0.,.55,r.y));}
${OzoneBuildings.GLSL}
void main(){vec3 n=normalize(vNorm);if(!gl_FrontFacing&&vPart<9.5)n=-n;vec3 wn=n,L=normalize(uSunDir),V=normalize(uCamera-vWorld);night=1.-smoothstep(.05,.35,uSunPower);
  bkWall=vWall;vec3 c=facade(vCol,vWorld,n,V,vPart,vInfo);float sh=sunShadow(vWorld+wn*.12,.0015)*atSky(vWorld,L)*bkSun;
  c=c*ozLight(n,max(dot(n,L),0.),sh,bkAO);
  if(bkGlass>0.)c=mix(c,bkRefl+vec3(1.,.93,.8)*uSunPower*step(.5,sh)*.9*pow(max(dot(reflect(-V,wn),L),0.),300.),bkGlass);
  frag=vec4(addFog(c+glow),1.);}`;
const buildingProgram = makeProgram(buildingV, buildingF);
function destroyBuildingMesh() { const m = LAYERS.bmesh; if (!m) return; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); if (m.wb) gl.deleteBuffer(m.wb); LAYERS.bmesh = null; }
function buildingAttribs(stride) {
  const P = buildingProgram, st = stride * 4; for (const [name, n, off] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aCol', 3, 24], ['aPart', 1, 36], ['aInfo', 3, 40]]) { const loc = gl.getAttribLocation(P, name); if (loc < 0) continue; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, st, off); }
}
function rebuildBuildings() {
  destroyBuildingMesh(); const own = window.OzoneBuildLab ? OzoneBuildLab.placed() : [], all = own.length ? LAYERS.buildings.concat(own) : LAYERS.buildings; // with those set down from the Building Lab (4.8)
  if (!all.length) return;
  const m = HRDEMOsm.buildMesh(all, (x, z) => heightAt(clamp(x, -S.width / 2, S.width / 2), clamp(z, -S.depth / 2, S.depth / 2)), { extrude: LAYERS.extrude, scale: LAYERS.bscale, simple: LAYERS.simple, ...HRDEMOsm.detailFor(all.length) }); // (4.9) roof anatomy and walls laid out, as the count allows
  if (!m.indices.length) return;
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
  buildingAttribs(m.stride || 10);
  let wb = null; { const loc = gl.getAttribLocation(buildingProgram, 'aWall'); if (m.walls && loc >= 0) { wb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, m.walls, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); } }
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW); gl.bindVertexArray(null);
  LAYERS.bmesh = { vao, vb, ib, wb, count: m.indices.length, buildings: m.count, forms: m.forms };
  { const note = $('bFormsNote'), F = m.forms || {}, NAMES = { gable: 'gable', hip: 'hip', gambrel: 'gambrel', shed: 'shed', lowgable: 'barn', complex: 'hipped plan', block: 'flat' };
    if (note) note.textContent = LAYERS.extrude && !LAYERS.simple ? Object.entries(F).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${NAMES[k] || k}`).join(' · ') : ''; } if (typeof SHADOW !== 'undefined') SHADOW.dirty = true;
}
function drawBuildings(proj, view, time) {
  const pass = typeof SHADOW !== 'undefined' && SHADOW.pass, town = LAYERS.show && window.OzoneStudioCity ? OzoneStudioCity.meshes(S.camera, pass) : [];
  const m = LAYERS.bmesh; if ((!m && !town.length) || !LAYERS.show) return;
  commonUniforms(buildingProgram, proj, view, time); uniform1(buildingProgram, 'uBase', S.min);
  OzoneBuildings.bind(gl, buildingProgram, OzoneBuildings.load(gl, () => { if (typeof SHADOW !== 'undefined') SHADOW.dirty = true; }), 26, time);
  gl.disable(gl.CULL_FACE); if (!LAYERS.extrude) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); }
  if (m) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }
  for (const q of town) { // the city's streets, their furniture and the works (studiocity.js)
    if (pass && q.road) continue; if (!q.vao) { q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); q.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb); gl.bufferData(gl.ARRAY_BUFFER, q.verts, gl.STATIC_DRAW); buildingAttribs(13); q.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, q.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q.indices, gl.STATIC_DRAW); q.verts = q.indices = null; }
    if (q.road) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -3); } gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, 0); if (q.road) gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  gl.bindVertexArray(null);
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE);
}

/* ---------------------------------------------------------------- pins */
const PINS = { list: [], on: false, open: null, seq: 1 };
const pinKey = () => 'ozone.pins.' + `${S.source}|${S.origin.map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
function loadPins() { try { const v = JSON.parse(localStorage.getItem(pinKey()) || '[]'); PINS.list = Array.isArray(v) ? v.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z)) : []; } catch (e) { PINS.list = []; } PINS.seq = PINS.list.reduce((m, p) => Math.max(m, p.n || 0), 0) + 1; renderPins(); }
function savePins() { try { localStorage.setItem(pinKey(), JSON.stringify(PINS.list)); } catch (e) {} }
function pinCoords(p) {
  const [lon, lat] = HRDEMGis.projector(S.origin[0], S.origin[1]).toLonLat(p.x, p.z), u = HRDEMGis.toUTM(lat, lon);
  return { lat, lon, utm: u, elev: rawHeightAt(p.x, p.z), dms: HRDEMGis.toDMS(lat, 'N', 'S') + ', ' + HRDEMGis.toDMS(lon, 'E', 'W') };
}
function pinText(p) { const c = pinCoords(p); return `${p.name}\nLat/Long (NAD83(CSRS)): ${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}\n${c.dms}\nUTM zone ${c.utm.zone}${c.utm.hemi}: ${c.utm.easting.toFixed(1)} E, ${c.utm.northing.toFixed(1)} N\nElevation: ${c.elev.toFixed(2)} m (CGVD2013)`; }
function dropPin(x, z) { const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: PINS.seq, name: 'Pin ' + PINS.seq++, x, z, t: Date.now() }; PINS.list.push(p); PINS.open = p.id; savePins(); renderPins();
  const c = pinCoords(p); showToast(`${p.name} · ${c.lat.toFixed(6)}, ${c.lon.toFixed(6)} · UTM ${c.utm.zone}${c.utm.hemi} ${Math.round(c.utm.easting)} E ${Math.round(c.utm.northing)} N`); }
function pinClick(e) {
  if (!PINS.on) return false;
  const locked = document.pointerLockElement === canvas, r = canvas.getBoundingClientRect(), g = groundAt(locked ? 0 : (e.clientX - r.left) / r.width * 2 - 1, locked ? 0 : 1 - (e.clientY - r.top) / r.height * 2);
  if (g) dropPin(g[0], g[1]); else showToast('That point is off the terrain'); return true;
}
function copyText(t, what) { (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => showToast(what + ' copied'), () => { window.prompt('Copy:', t); }); }
function renderPins() {
  const layer = $('pinLayer'), list = $('pinList'); if (!layer || !list) return;
  layer.innerHTML = ''; list.innerHTML = '';
  if (!PINS.list.length) list.innerHTML = '<div class="gis-empty">No pins yet. Turn on “Drop pins”, then click the terrain.</div>';
  for (const p of PINS.list) {
    const c = pinCoords(p), el = document.createElement('div'); el.className = 'pin' + (PINS.open === p.id ? ' open' : ''); el.dataset.id = p.id;
    const head = document.createElement('button'); head.className = 'pin-head'; head.title = p.name; head.textContent = p.n; head.addEventListener('click', (ev) => { ev.stopPropagation(); PINS.open = PINS.open === p.id ? null : p.id; renderPins(); });
    el.append(head);
    if (PINS.open === p.id) {
      const card = document.createElement('div'); card.className = 'pin-card';
      const rows = [['Lat, long', `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`], ['DMS', c.dms], ['UTM', `${c.utm.zone}${c.utm.hemi} ${c.utm.easting.toFixed(1)} E ${c.utm.northing.toFixed(1)} N`], ['Elevation', `${c.elev.toFixed(2)} m`]];
      const b = document.createElement('b'); b.textContent = p.name; card.append(b);
      for (const [k, v] of rows) { const d = document.createElement('div'); const s1 = document.createElement('span'); s1.textContent = k; const s2 = document.createElement('code'); s2.textContent = v; d.append(s1, s2); card.append(d); }
      const cp = document.createElement('button'); cp.textContent = 'Copy'; cp.className = 'quiet-button'; cp.addEventListener('click', (ev) => { ev.stopPropagation(); copyText(pinText(p), p.name); });
      const x = document.createElement('button'); x.textContent = 'Close'; x.className = 'quiet-button'; x.addEventListener('click', (ev) => { ev.stopPropagation(); PINS.open = null; renderPins(); });
      const a = document.createElement('div'); a.className = 'pin-card-acts'; a.append(cp, x); card.append(a);
      if (!S.georef) { const n = document.createElement('small'); n.textContent = 'Synthetic terrain: coordinates are illustrative.'; card.append(n); }
      el.append(card);
    }
    layer.append(el);
    // The list in the Map tab.
    const row = document.createElement('div'); row.className = 'pin-row';
    const name = document.createElement('input'); name.value = p.name; name.title = 'Rename'; name.addEventListener('change', () => { p.name = name.value.trim() || p.name; savePins(); renderPins(); });
    const co = document.createElement('small'); co.textContent = `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)} · ${c.utm.zone}${c.utm.hemi} ${Math.round(c.utm.easting)} E ${Math.round(c.utm.northing)} N · ${c.elev.toFixed(1)} m`;
    const acts = document.createElement('div'); acts.className = 'pin-acts';
    const go = document.createElement('button'); go.className = 'quiet-button'; go.textContent = 'Go'; go.title = 'Walk to the pin'; go.addEventListener('click', () => { S.camera.x = p.x; S.camera.z = p.z + 6; if (S.mode !== 'fly') S.camera.y = heightAt(p.x, p.z + 6) + 2.05; S.camera.yaw = 0; PINS.open = p.id; renderPins(); });
    const cp = document.createElement('button'); cp.className = 'quiet-button'; cp.textContent = 'Copy'; cp.addEventListener('click', () => copyText(pinText(p), p.name));
    const del = document.createElement('button'); del.className = 'quiet-button'; del.textContent = 'Delete'; del.addEventListener('click', () => { PINS.list = PINS.list.filter((q) => q !== p); savePins(); renderPins(); });
    acts.append(go, cp, del); const t = document.createElement('div'); t.className = 'pin-text'; t.append(name, co); row.append(t, acts); list.append(row);
  }
}
// Each frame: put every pin's marker where its ground point is on screen.
function updatePins(proj, view) {
  const layer = $('pinLayer'); if (!layer || !PINS.list.length) return;
  const W = canvas.clientWidth, H = canvas.clientHeight, M = mul4(proj, view);
  for (const el of layer.children) {
    const p = PINS.list.find((q) => q.id === el.dataset.id); if (!p) continue;
    const y = heightAt(p.x, p.z), cx = M[0] * p.x + M[4] * y + M[8] * p.z + M[12], cy = M[1] * p.x + M[5] * y + M[9] * p.z + M[13], cw = M[3] * p.x + M[7] * y + M[11] * p.z + M[15];
    if (cw <= 0.1) { el.style.display = 'none'; continue; }
    const sx = (cx / cw * 0.5 + 0.5) * W, sy = (1 - (cy / cw * 0.5 + 0.5)) * H;
    if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
  }
}
function exportPins(kind) {
  if (!PINS.list.length) { showToast('No pins to export'); return; }
  const rows = PINS.list.map((p) => ({ p, c: pinCoords(p) })); let text, type, ext;
  if (kind === 'csv') {
    const q = (v) => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
    text = 'name,latitude,longitude,utm_zone,easting,northing,elevation_m,datum,vertical_datum\n' + rows.map(({ p, c }) => [q(p.name), c.lat.toFixed(7), c.lon.toFixed(7), c.utm.zone + c.utm.hemi, c.utm.easting.toFixed(2), c.utm.northing.toFixed(2), c.elev.toFixed(2), 'NAD83(CSRS)', S.georef ? 'CGVD2013' : 'synthetic'].join(',')).join('\n') + '\n';
    type = 'text/csv'; ext = 'csv';
  } else {
    text = JSON.stringify({ type: 'FeatureCollection', features: rows.map(({ p, c }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+c.lon.toFixed(7), +c.lat.toFixed(7), +c.elev.toFixed(2)] }, properties: { name: p.name, utm_zone: c.utm.zone + c.utm.hemi, easting: +c.utm.easting.toFixed(2), northing: +c.utm.northing.toFixed(2), elevation_m: +c.elev.toFixed(2) } })) }, null, 1);
    type = 'application/geo+json'; ext = 'geojson';
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = `pins-${(S.project || 'ozone').replace(/[^\w-]+/g, '_')}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------------------------------------------------------------- the Map tab's panel */
function updateLayersPanel() {
  const el = $('gisList'); if (!el) return; el.innerHTML = '';
  for (const d of LAYER_DEFS()) {
    const st = LAYERS.status[d.id], row = document.createElement('label'); row.className = 'gis-row'; row.title = d.use + '\nSource: ' + d.source;
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!LAYERS.choices[d.id]; cb.addEventListener('change', () => { LAYERS.choices[d.id] = cb.checked; });
    const sw = document.createElement('i'); sw.className = 'gis-swatch' + (d.geom === 'line' ? ' line' : ''); sw.style.background = d.color;
    const t = document.createElement('span'); t.className = 'gis-name'; t.textContent = d.name;
    const s = document.createElement('small'); s.className = 'gis-state ' + (st ? st.state : '');
    s.textContent = !st ? '' : st.state === 'loading' ? 'reading…' : st.state === 'ok' ? `${st.count} feature${st.count === 1 ? '' : 's'}` : 'unavailable';
    if (st && st.state === 'error') s.title = st.msg;
    row.append(cb, sw, t, s); el.append(row);
  }
  const lg = $('gisLegend'); if (lg) {
    lg.innerHTML = ''; const sh = LAYERS.land?.share;
    if (sh && Object.keys(sh).length) {
      const head = document.createElement('div'); head.className = 'gis-legend-head'; head.textContent = 'Land in this square (forest inventory)'; lg.append(head);
      for (const [k, v] of Object.entries(sh).sort((a, b) => b[1] - a[1])) { const r = document.createElement('div'); r.className = 'gis-legend-row'; const a = document.createElement('span'); a.textContent = HRDEMGis.CLASSES[k].label; const b = document.createElement('b'); b.textContent = Math.round(v * 100) + '%'; r.append(a, b); lg.append(r); }
      const sp = {}; let tot = 0; for (const s of LAYERS.land.stands) if (s.comp) for (const [k, v] of Object.entries(s.comp)) { sp[k] = (sp[k] || 0) + v; tot += v; }
      if (tot) { const r = document.createElement('div'); r.className = 'gis-legend-sp'; r.textContent = 'Stand species: ' + Object.entries(sp).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${(window.VegEngine ? VegEngine.speciesName(k) : k)} ${Math.round(v / tot * 100)}%`).join(' · '); lg.append(r); }
    }
  }
  const b = $('buildingCount'); if (b) b.textContent = LAYERS.bmesh ? `${LAYERS.bmesh.buildings} buildings` : LAYERS.buildings.length ? '' : 'none loaded';
}
function wireLayersPanel() {
  $('gisLoad')?.addEventListener('click', () => loadLayers());
  $('gisVegToggle')?.addEventListener('change', (e) => { LAYERS.useVeg = e.target.checked; buildForest(); if (window.VegApp && VegApp.invalidate) VegApp.invalidate(); });
  $('gisTexToggle')?.addEventListener('change', (e) => { LAYERS.useTex = e.target.checked; });
  $('buildingToggle')?.addEventListener('change', (e) => { LAYERS.show = e.target.checked; SHADOW.dirty = true; });
  $('extrudeToggle')?.addEventListener('change', (e) => { LAYERS.extrude = e.target.checked; rebuildBuildings(); });
  $('bFormsToggle')?.addEventListener('change', (e) => { LAYERS.simple = !e.target.checked; rebuildBuildings(); });
  if ($('bScaleSlider')) bindRange('bScaleSlider', 'bScaleValue', (v) => v.toFixed(1) + '×', (v) => { LAYERS.bscale = v; clearTimeout(LAYERS._bt); LAYERS._bt = setTimeout(rebuildBuildings, 120); });
  $('pinToggle')?.addEventListener('change', (e) => { PINS.on = e.target.checked; if (PINS.on) { document.exitPointerLock?.(); showToast('Click the terrain to drop a pin · turn off to look around by click'); } });
  $('pinCsv')?.addEventListener('click', () => exportPins('csv'));
  $('pinGeojson')?.addEventListener('click', () => exportPins('geojson'));
  $('pinClear')?.addEventListener('click', () => { if (PINS.list.length && confirm('Delete all ' + PINS.list.length + ' pins on this terrain?')) { PINS.list = []; savePins(); renderPins(); } });
  updateLayersPanel(); loadPins();
}
// A new terrain: forget the old one's layers, and show its own pins.
function layersNewTerrain() { if (LAYERS.loading) { LAYERS.loading.abort(); LAYERS.loading = null; } landReset();
  if (S.proc?.p?.island) {
    const L = LAYERS.baseLand = HRDEMGis.buildLand({}, {n:256,width:S.width,depth:S.depth,lat:45,lon:-63});
    LAYERS.buildings = S.proc.buildings;
    L.roads = S.proc.roads;
    for (const b of LAYERS.buildings) HRDEMGis.fillPolygon(b.rings,L.n,L.width,L.depth,k=>{ L.built[k]=255; });
    for (const r of L.roads) {
      const walk=S.proc.town&&r.paved&&!r.bridge?2.8:0; // a city street with its sidewalks: nothing grows through them
      HRDEMGis.strokeLine(r.line,r.half+walk,L.n,L.width,L.depth,L.road);
      if (r.paved) HRDEMGis.strokeLine(r.line,walk?r.half+walk:r.half*.7,L.n,L.width,L.depth,L.hard);
    }
    // The ground of the centre, market, port, industry and civic quarters is paved, as the City Explorer paves it.
    const C=S.proc.town?.city;if(C?.zones&&S.proc.seaOrigin){
      const paved=new Set(['centre','market','port','industrial','civic']),[ox,oz]=S.proc.seaOrigin,span=S.proc.town.span;
      for(let j=0,k=0;j<L.n;j++)for(let i=0;i<L.n;i++,k++){const x=(i/(L.n-1)-.5)*L.width+ox,z=(j/(L.n-1)-.5)*L.depth+oz,c=Math.floor((x+span/2)/C.gc),q=Math.floor((z+span/2)/C.gc);
        if(c>=0&&q>=0&&c<C.G&&q<C.G&&paved.has(C.districts[C.zones[q*C.G+c]])&&!L.hard[k])L.hard[k]=(L.pave=L.pave||new Uint8Array(L.n*L.n))[k]=255;}
    }
  }
  PINS.open = null; loadPins(); if (typeof paintNewTerrain === 'function') paintNewTerrain(); }
wireLayersPanel();
if (window.TerrainExplorer) Object.assign(window.TerrainExplorer, { loadLayers, dropPin, pins: () => PINS.list.map((p) => ({ name: p.name, ...pinCoords(p) })), layers: () => ({ status: LAYERS.status, share: LAYERS.land?.share || null, stands: LAYERS.land?.stands.length || 0, buildings: LAYERS.bmesh?.buildings || 0 }) });
