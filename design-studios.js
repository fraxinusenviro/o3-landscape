/* OZONE — the Road Studio and the Waterbody Studio (classic script after watercourse-studio.js; shares the explorer's globals).
 * The arithmetic is road.js (HRDEMRoad) and waterbody.js (HRDEMWaterbody); both are Earthworks operations, so drawing,
 * preview, Apply, Undo, History, the drainage comparison, persistence and the operation log are Earthworks' own. This file
 * is their inspectors (panes of the Studio editor), the plan-and-profile dock along the bottom of the view, the road surface
 * as it is drawn (travelled way, shoulders, markings), designed water in the standing-water surface (water.js), freehand
 * drawing in 3D, exports, and the ribbon's two tabs.
 *
 * WHAT IS RECOMPUTED WHEN. A change to a road's or a waterbody's settings is an Earthworks preview (the surface is evaluated
 * again); the drainage is routed again on Apply. Drawing the road surface and the water follows every preview.
 */
(function () {
  const RD = window.HRDEMRoad, WB = window.HRDEMWaterbody, SC = window.HRDEMSculpt, EW = window.Earthworks; if (!RD || !WB || !SC || !EW) { console.warn('[studios] engine or earthworks missing'); return; }
  const E = EW.state, OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null, $d = (id) => document.getElementById(id);
  const make = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const vol = (v) => Number.isFinite(v) ? (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : fmt(v, 1)) + ' m³' : '—';
  const clone = (o) => JSON.parse(JSON.stringify(o)), isNum = (v) => typeof v === 'number' && Number.isFinite(v), cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const ENG = { road: RD, waterbody: WB };
  const ST = { road: { open: false, tab: 'template', s: 0, dock: 'profile', paint: false }, waterbody: { open: false, tab: 'basin', dock: 'stage', paint: false }, active: null, cap: null };

  /* ================================================================ the design in hand */
  function cur(type) {
    const pv = E.pv; if (pv && pv.op.type === type) return { op: pv.op, idx: E.editing, draft: E.editing < 0, editing: E.editing >= 0, P: E.P[type], res: ENG[type].result(pv.op), live: true };
    const op = E.ops[E.selected]; if (op && op.type === type) return { op, idx: E.selected, P: op.params, res: ENG[type].result(op), committed: true };
    return null;
  }
  const designs = (type) => E.ops.map((op, i) => ({ op, i })).filter((d) => d.op.type === type);
  const liveOps = () => { const pv = E.pv; return pv && pv.full && pv.list ? pv.list : pv && !pv.full ? E.ops.concat([pv.op]) : E.ops; };
  function setTerrain(type, changes, now) { const c = cur(type); if (!c) { Object.assign(E.P[type], clone(changes)); renderSoon(); return; } if (c.committed) EW.editOp(c.idx); Object.assign(E.P[type], clone(changes)); if (now) EW.preview(); else EW.previewSoon(); renderSoon(); }

  /* ================================================================ drawn: the road surface (its own program) */
  const roadV = `#version 300 es
in vec3 aPos;in vec3 aNorm;in vec4 aAttr;in vec2 aMark;uniform mat4 uProjection;uniform mat4 uView;out vec3 vWorld;out vec3 vNorm;out vec4 vAttr;out vec2 vMark;
void main(){vWorld=aPos;vNorm=aNorm;vAttr=aAttr;vMark=aMark;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
  // The road's parts in photographs (textures/road_*.jpg, ground_lawn.jpg: Poly Haven, CC0), laid along the road (u across,
  // v along), each at its own real size, two scales blended so the repeat does not show; markings drawn over them.
  // vAttr: x offset from the centreline (+ left), y chainage, z half the travelled way, w part*4 + surface. vMark: x bits
  // (1 no edge lines, 2 no centre line), y lanes.
  const roadF = `#version 300 es
${commonFrag}
precision highp sampler2DArray;
in vec4 vAttr;in vec2 vMark;uniform sampler2DArray uRoadTex;uniform float uRoadTexOn;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec4 tx(float layer,vec2 uv){vec4 a=texture(uRoadTex,vec3(uv,layer)),b=texture(uRoadTex,vec3(uv*.37+vec2(.31,.17),layer));return mix(a,b,.33);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float line(float d,float w){float aa=fwidth(d)*.75+.002;return 1.-smoothstep(w-aa,w+aa,abs(d));}
void main(){
 float o=vAttr.x,s=vAttr.y,hw=vAttr.z,code=vAttr.w+.5,part=floor(code/4.),surf=floor(mod(code,4.)),ao=abs(o),bits=vMark.x+.5,lanes=floor(vMark.y+.5);
 bool noEdge=mod(floor(bits),2.)>.5,noCentre=mod(floor(bits/2.),2.)>.5;vec2 p=vWorld.xz;float n=vn(p*2.3)*.55+vn(p*9.)*.45,fine=h21(floor(p*38.));vec3 col;float tex=uRoadTexOn;
 // layers: 0 asphalt, 1 chip seal, 2 gravel, 3 dirt, 4 concrete (curb, gutter), 5 sidewalk, 6 grass
 float layer=surf<.5?2.:surf<1.5?0.:surf<2.5?1.:3.,sc=surf<1.5&&surf>.5?3.:2.;vec2 uv=vec2(o,s);
 if(part<.5){ // the travelled way
  if(tex>.5){vec4 t=tx(layer,uv/sc);col=t.rgb;if(layer==2.){col=mix(vec3(lum(col)),col,.18)*vec3(1.,.97,.9)*1.12;}col*=.9+.2*n;}
  else if(surf<.5)col=mix(vec3(.46,.43,.39),vec3(.61,.58,.53),n)*(.84+.32*fine);else if(surf<1.5)col=mix(vec3(.15,.155,.16),vec3(.23,.23,.24),n)*(.92+.16*fine);else if(surf<2.5)col=mix(vec3(.29,.28,.27),vec3(.43,.41,.38),n)*(.78+.44*fine);else col=mix(vec3(.41,.33,.24),vec3(.56,.46,.34),n)*(.85+.25*fine);
  if(surf<.5||surf>2.5){float rut=smoothstep(.45,0.,abs(ao-hw*.45))*.16;col*=1.-rut;}
  if(surf>.5&&surf<1.5){ // painted lines: white edges; a yellow centre (dashed on two lanes, double solid on four or more); white lane lines between lanes
   vec3 white=vec3(.93,.93,.9),yellow=vec3(.93,.76,.2);float wear=.82+.18*vn(p*1.7);
   if(!noEdge)col=mix(col,white,line(ao-(hw-.3),.075)*.9*wear);
   if(!noCentre){if(lanes>3.5){col=mix(col,yellow,max(line(o-.13,.055),line(o+.13,.055))*.9*wear);float lw=2.*hw/lanes;for(float k=1.;k<4.;k++){if(k>=lanes*.5)break;float dash=step(mod(s,12.),3.);col=mix(col,white,(line(ao-lw*k,.06))*dash*.9*wear);}}
    else if(lanes<1.5){}else col=mix(col,yellow,line(o,.06)*step(mod(s,9.),3.)*.9*wear);}
  }
 } else if(part<1.5){ // shoulder
  if(tex>.5){col=tx(2.,uv/2.).rgb;col=mix(vec3(lum(col)),col,.18)*vec3(1.,.97,.9)*1.15;}else col=mix(vec3(.46,.43,.39),vec3(.61,.58,.53),n)*(.84+.32*fine);col*=.93;
 } else if(part<2.5){ // gutter pan: concrete, a joint every 3 m
  col=tex>.5?tx(4.,uv/3.).rgb*.92:vec3(.55,.55,.53)*(.9+.2*n);col*=1.-.45*line(mod(s+1.5,3.)-1.5,.012);
 } else if(part<3.5){ // curb: lighter concrete, the same joints
  col=tex>.5?tx(4.,uv/3.).rgb*1.08:vec3(.66,.65,.62)*(.9+.2*n);col*=1.-.45*line(mod(s+1.5,3.)-1.5,.012);
 } else if(part<4.5){ // grass strip
  col=tex>.5?tx(6.,uv/2.).rgb*vec3(.92,1.,.88):mix(vec3(.25,.36,.16),vec3(.36,.47,.22),n);
 } else { // sidewalk: broom-finished slabs, a joint every 1.5 m, darker at its edges
  col=tex>.5?tx(5.,uv/2.5).rgb*1.05:vec3(.62,.61,.58)*(.9+.2*n);col*=1.-.5*line(mod(s+.75,1.5)-.75,.01);
 }
 // lit as the terrain is: sun, shadow, the atmosphere's cloud shadows and light tints (atmosphere-studio.js; neutral otherwise)
 vec3 N=normalize(vNorm),L=normalize(uSunDir);
 vec3 c=col*ozLight(N,max(dot(N,L),0.),sunShadow(vWorld,.0015)*atSky(vWorld,L),1.);frag=vec4(addFog(c),1.);}`;
  let roadProgram = null, roadTex = null; const roadMesh = { m: null, sig: '' };
  // the road's photographs: a texture array of seven 512² layers on its own unit (22), loaded once, in the background
  const ROAD_LAYERS = ['road_asphalt', 'road_chipseal', 'road_gravel', 'road_dirt', 'road_concrete', 'road_sidewalk', 'ground_lawn'], ROAD_UNIT = 22;
  function loadRoadTextures() {
    if (roadTex || loadRoadTextures.busy || typeof loadImage !== 'function' || typeof layerPixels !== 'function') return; loadRoadTextures.busy = true;
    Promise.all(ROAD_LAYERS.map((n) => loadImage('textures/' + n + '.jpg'))).then((imgs) => {
      const size = 512, cv = document.createElement('canvas'); cv.width = cv.height = size; const ctx = cv.getContext('2d', { willReadFrequently: true }), px = new Uint8Array(size * size * 4 * imgs.length);
      imgs.forEach((im, l) => px.set(layerPixels(ctx, im, size, null), l * size * size * 4));
      const prev = gl.getParameter(gl.ACTIVE_TEXTURE); gl.activeTexture(gl.TEXTURE0 + ROAD_UNIT); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, size, size, imgs.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.activeTexture(prev); roadTex = t; }).catch((err) => console.warn('[studios] road textures', err)).finally(() => { loadRoadTextures.busy = false; });
  }
  const PART = { road: 0, shoulder: 1, gutter: 2, curb: 3, boulevard: 4, sidewalk: 5 };
  function buildRoadMesh() {
    window.roadGritBins = null;
    if (roadMesh.m) { gl.deleteVertexArray(roadMesh.m.vao); gl.deleteBuffer(roadMesh.m.vb); gl.deleteBuffer(roadMesh.m.ib); roadMesh.m = null; }
    if (S.viewSource) return; const v = [], idx = [], ve = S.ve, zr = S.min, SURF = { gravel: 0, paved: 1, chipseal: 2, dirt: 3 };
    const all = liveOps().filter((op) => op.type === 'road').map((op) => RD.result(op)).filter(Boolean);
    all.forEach((res, ri) => {
      const P = res.P, A = res.A, sc = SURF[P.surface] ?? 0, W0 = P.surfaceWidth / 2, curb = RD.isCurb(P), lanes = P.lanes || (P.surfaceWidth >= 12 ? 4 : P.surfaceWidth < 4.5 ? 1 : 2), others = all.filter((q, k) => k !== ri);
      const inOther = (x, z, pad, later) => { for (let k = 0; k < all.length; k++) { if (k === ri || (later && k < ri)) continue; if (RD.covers(all[k], x, z, pad)) return true; } return false; };
      for (const strip of RD.surfaceStrips(res, 1)) {
        const R = strip.rows, base = v.length / 12, part = PART[strip.zone] ?? 1, cols = R.map((r) => r.length), C = Math.max(...cols); if (cols.some((c) => c !== C)) continue;
        for (let r = 0; r < R.length; r++) for (let c = 0; c < C; c++) { const a = R[Math.max(0, r - 1)][c], b = R[Math.min(R.length - 1, r + 1)][c], l = R[r][Math.max(0, c - 1)], rr = R[r][Math.min(C - 1, c + 1)];
          const t1 = [b.x - a.x, b.y - a.y, b.z - a.z], t2 = [rr.x - l.x, rr.y - l.y, rr.z - l.z]; let nx = t1[1] * t2[2] - t1[2] * t2[1], ny = t1[2] * t2[0] - t1[0] * t2[2], nz = t1[0] * t2[1] - t1[1] * t2[0]; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } let ln = Math.hypot(nx, ny, nz); if (ln < 1e-9) { nx = 0; ny = 1; nz = 0; ln = 1; } const e = R[r][c];
          // markings: no edge lines on a street with curbs, on a curb return, or across another road; no centre line on a return or across another road
          let bits = 0; if (part === 0) { const f = RD.flareAt(A, P, e.s); if (curb || f > 0.05 || (others.length && inOther(e.x, e.z, 0.6, false))) bits |= 1; if (f > 0.05 || (P.flareStart && e.s < P.flareStart + 2) || (P.flareEnd && e.s > A.L - P.flareEnd - 2) || (others.length && inOther(e.x, e.z, 0.3, false))) bits |= 2; }
          v.push(e.x, zr + (e.y + 0.03 - zr) * ve, e.z, nx / ln, ny / ln, nz / ln, e.o, e.s, W0, part * 4 + sc, bits, lanes); }
        for (let r = 0; r < R.length - 1; r++) for (let c = 0; c < C - 1; c++) {
          // not drawn: an edge part inside another road's travelled way (the mouth of a junction), or this road's way under a road laid later
          if (others.length) { const q0 = R[r][c], q1 = R[r + 1][c + 1], mx = (q0.x + q1.x) / 2, mz = (q0.z + q1.z) / 2; if (part === 0 ? inOther(mx, mz, -0.05, true) : inOther(mx, mz, 0, false)) continue; }
          const k = base + r * C + c; idx.push(k, k + C, k + 1, k + 1, k + C, k + C + 1); }
      }
    });
    if (!idx.length) return;
    window.roadGritBins = window.OzoneGroundcover?.roadGrit(v, idx);
    if (!roadProgram) roadProgram = makeProgram(roadV, roadF); loadRoadTextures();
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    for (const [nm, c, o] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aAttr', 4, 24], ['aMark', 2, 40]]) { const l = gl.getAttribLocation(roadProgram, nm); if (l < 0) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 48, o); }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); gl.bindVertexArray(null); roadMesh.m = { vao, vb, ib, count: idx.length };
  }
  { const prev = window.earthDraw; window.earthDraw = function (proj, view, time) { if (prev) prev.apply(this, arguments);
      const m = roadMesh.m; if (!m || !roadProgram || S.bare || S.hillshade) return; commonUniforms(roadProgram, proj, view, time); gl.activeTexture(gl.TEXTURE0 + ROAD_UNIT); gl.bindTexture(gl.TEXTURE_2D_ARRAY, roadTex); gl.uniform1i(gl.getUniformLocation(roadProgram, 'uRoadTex'), ROAD_UNIT); gl.uniform1f(gl.getUniformLocation(roadProgram, 'uRoadTexOn'), roadTex ? 1 : 0); gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); gl.disable(gl.CULL_FACE); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE); gl.useProgram(terrainProgram); }; }
  // trees and plants keep off the roadway (app.js placement asks this with its in-water test)
  let roadRes = []; window.onRoadAt = (x, z, pad) => roadRes.length > 0 && RD.onRoad(roadRes, x, z, pad || 0);

  /* ================================================================ drawn: designed water in the standing-water surface */
  window.waterbodyLevels = function (level, kind, mask, n, xOf, zOf) {
    if (S.viewSource || !E.G) return; const G = E.G;
    for (const op of liveOps()) { if (op.type !== 'waterbody') continue; const r = WB.result(op); if (!r || !r.cells || !r.cells.length || !r.mask) continue;
      if (!r.bb) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const k of r.cells) { const i = k % G.w, j = (k / G.w) | 0; if (i < a) a = i; if (i > c) c = i; if (j < b) b = j; if (j > d) d = j; } r.bb = [SC.xOf(G, a), SC.zOf(G, b), SC.xOf(G, c), SC.zOf(G, d)]; }
      const sh = r.P.water === 'shallow' ? 2 : 1;
      for (let j = 0; j < n; j++) { const z = zOf(j); if (z < r.bb[1] - 3 || z > r.bb[3] + 3) continue; for (let i = 0; i < n; i++) { const x = xOf(i); if (x < r.bb[0] - 3 || x > r.bb[2] + 3) continue;
        const gi = Math.round((x / S.width + 0.5) * (G.w - 1)), gj = Math.round((z / S.depth + 0.5) * (G.h - 1)); if (gi < 0 || gj < 0 || gi >= G.w || gj >= G.h || !r.mask[gj * G.w + gi]) continue;
        const k = j * n + i; if (!(level[k] >= r.level)) { level[k] = r.level + 0.005; kind[k] = sh; } mask[k] = 1; } } }
  };
  let rT = 0, lastSig = '';
  function refreshDrawn() { clearTimeout(rT); rT = setTimeout(() => { try { roadRes = liveOps().filter((o) => o.type === 'road').map((o) => RD.result(o)).filter(Boolean); buildRoadMesh(); if (typeof window.waterSurfaceChanged === 'function') window.waterSurfaceChanged(); } catch (err) { console.error('[studios] drawn', err); } planRedraw(); }, 160); }
  window.addEventListener('ozone-earth', () => {
    const sig = [E.rev, E.pv ? E.pv.op.type : '', E.pv && E.pv.res && E.pv.res.stats ? E.pv.res.stats.cutM3 + '|' + E.pv.res.stats.fillM3 : '', E.pv && E.pv.op.params && E.pv.op.params.level, S.ve, S.viewSource, liveOps().length].join('|');
    if (sig !== lastSig) { lastSig = sig; if (liveOps().some((o) => o.type === 'road' || o.type === 'waterbody') || roadMesh.m) refreshDrawn(); }
    for (const t of ['road', 'waterbody']) { const s = ST[t]; if (s.paint && E.pv && E.pv.op.type === t) s.paint = false; const c = cur(t); if (c && c.res && t === 'road') s.s = cl(s.s, 0, c.res.A.L); }
    renderSoon(); EW.dirtyLines(); });
  // after a terrain is (re)loaded, or the vertical exaggeration changes: redraw once the operations have replayed
  { const f = window.earthNewTerrain; window.earthNewTerrain = function () { const r = f ? f.apply(this, arguments) : undefined; lastSig = ''; setTimeout(refreshDrawn, 900); return r; }; }
  { const f = window.earthResurface; window.earthResurface = function () { const r = f ? f.apply(this, arguments) : undefined; lastSig = ''; setTimeout(refreshDrawn, 600); return r; }; }

  /* ================================================================ freehand drawing in 3D */
  const pointGround = (e) => { const r = canvas.getBoundingClientRect(); return groundAt((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
  const onTerrain = (p) => p && Math.abs(p[0]) <= S.width / 2 && Math.abs(p[1]) <= S.depth / 2;
  { const prev = window.earthPointerDown; window.earthPointerDown = function (e) { const t = ST.road.paint ? 'road' : ST.waterbody.paint ? 'waterbody' : null;
      if (t && e.button === 0 && !e.altKey) { const g = pointGround(e); S.clicked = true; if (g) { ST.cap = { type: t, pts: [g], dirty: true }; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } e.preventDefault(); } return true; }
      return prev ? prev(e) : false; }; }
  canvas.addEventListener('pointermove', (e) => { const c = ST.cap; if (!c) return; const g = pointGround(e); if (!g || !onTerrain(g)) return; const l = c.pts[c.pts.length - 1]; if (Math.hypot(g[0] - l[0], g[1] - l[1]) >= 0.8) { c.pts.push(g); c.dirty = true; planRedraw(); } });
  window.addEventListener('pointerup', () => { const c = ST.cap; if (!c) return; ST.cap = null; capMesh.dirty = true; const pts = SC.simplify(c.pts, 0.4);
    if (pts.length < (c.type === 'road' ? 2 : 3) || SC.lineIndex(pts).L < 4) { planRedraw(); return; }
    if (c.type === 'waterbody' && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 3) pts.pop();
    ST[c.type].paint = false; EW.beginLine(c.type, pts); render(); });
  { const prev = window.viewDrawing; window.viewDrawing = () => !!(ST.road.paint || ST.waterbody.paint || ST.cap) || (prev ? prev() : false); }
  { const prev = window.earthClick; window.earthClick = function (e) { if (ST.road.paint || ST.waterbody.paint) return true; return prev ? prev(e) : false; }; }
  const capMesh = { m: null, dirty: false };
  { const prev = window.earthDraw; window.earthDraw = function () { if (prev) prev.apply(this, arguments); const c = ST.cap; if (!c) { if (capMesh.m) { destroyMesh(capMesh.m); capMesh.m = null; } return; }
      if (c.dirty) { destroyMesh(capMesh.m); const v = [], ix = []; for (let q = 1; q < c.pts.length; q++) for (const p of [c.pts[q - 1], c.pts[q]]) { ix.push(v.length / 8); v.push(p[0], heightAt(p[0], p[1]) + 0.4, p[1], 0, 1, 0, 0, 0); } capMesh.m = v.length ? makeStaticMesh(v, ix) : null; c.dirty = false; }
      if (!capMesh.m) return; gl.useProgram(terrainProgram); const loc = gl.getUniformLocation(terrainProgram, 'uLineCol'); gl.uniform1f(gl.getUniformLocation(terrainProgram, 'uAlpha'), 1); gl.uniform4f(loc, 1, 0.85, 0.45, 1); drawMesh(capMesh.m, 3, gl.LINES); gl.uniform4f(loc, 0, 0, 0, 0); }; }
  // station marker in 3D, through earthworks' line builder
  { const prev = window.wcLines; window.wcLines = function (B) { if (prev) prev(B); if (!ST.road.open) return; const c = cur('road'); if (!c || !c.res) return; const A = c.res.A, i = cl(Math.round(ST.road.s / A.ds), 0, A.n - 1), h = c.P.surfaceWidth / 2 + Math.max(RD.hingeOut(c.P, 1), RD.hingeOut(c.P, -1)) + 1.5;
      B.line([[A.x[i] - A.nx[i] * h, A.z[i] - A.nz[i] * h], [A.x[i] + A.nx[i] * h, A.z[i] + A.nz[i] * h]], false, 0.6); B.pin([A.x[i], A.z[i]], 2.5); }; }

  /* ================================================================ the plan view: stationing, roadway, water */
  const planRedraw = () => { if (window.PlanView && PlanView.state.open) PlanView.draw(); };
  { const prev = window.wcPlanDraw; window.wcPlanDraw = function (c, toScreen, scale) { if (prev) prev(c, toScreen, scale); planDraw(c, toScreen, scale); }; }
  function planDraw(c, toScreen, scale) {
    const path = (pts, closed) => { c.beginPath(); pts.forEach((p, i) => { const [a, b] = toScreen(p[0], p[1]); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (closed) c.closePath(); };
    c.save(); c.font = '600 10px DM Sans, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (ST.cap && ST.cap.pts.length > 1) { path(ST.cap.pts); c.strokeStyle = '#ffd98a'; c.lineWidth = 2.4; c.stroke(); }
    for (const op of liveOps()) {
      if (op.type === 'road') { const r = RD.result(op); if (!r) continue; const P = RD.polygons(r), A = r.A, hot = ST.road.open && cur('road') && cur('road').op === op;
        path(P.roadway, true); c.fillStyle = '#b8ad9a55'; c.fill(); path(P.way, true); c.fillStyle = r.P.surface === 'paved' ? '#2b2d30cc' : '#8c7f6acc'; c.fill(); c.strokeStyle = hot ? '#ffd98a' : '#e6d9b8aa'; c.lineWidth = hot ? 1.6 : 1; c.stroke();
        if (hot) { for (let s = 0; s <= A.L; s += 20) { const i = cl(Math.round(s / A.ds), 0, A.n - 1), h = r.P.surfaceWidth / 2 + Math.max(RD.hingeOut(r.P, 1), RD.hingeOut(r.P, -1)) + 1.5, [a1, b1] = toScreen(A.x[i] + A.nx[i] * h, A.z[i] + A.nz[i] * h), [a2, b2] = toScreen(A.x[i] - A.nx[i] * h, A.z[i] - A.nz[i] * h);
            c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.strokeStyle = '#ffffffaa'; c.lineWidth = 1; c.stroke(); if (s % 100 === 0 || (A.L < 300 && s % 40 === 0)) { const lb = RD.fmtSta(s); c.fillStyle = '#0b1513d0'; c.fillRect(a1 - 18, b1 - 7, 36, 14); c.fillStyle = '#ffe7b0'; c.fillText(lb, a1, b1 + 0.5); } }
          const i = cl(Math.round(ST.road.s / A.ds), 0, A.n - 1), h = r.P.surfaceWidth / 2 + Math.max(RD.hingeOut(r.P, 1), RD.hingeOut(r.P, -1)) + 3, [a1, b1] = toScreen(A.x[i] + A.nx[i] * h, A.z[i] + A.nz[i] * h), [a2, b2] = toScreen(A.x[i] - A.nx[i] * h, A.z[i] - A.nz[i] * h); c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.strokeStyle = '#fff'; c.lineWidth = 2.2; c.stroke(); } }
      if (op.type === 'waterbody' && ST.waterbody.open) { const r = WB.result(op); if (!r) continue; path(op.pts, true); c.strokeStyle = '#7fd0ff'; c.setLineDash([5, 3]); c.lineWidth = 1.3; c.stroke(); c.setLineDash([]);
        if (r.pour) { const [a, b] = toScreen(r.pour.x, r.pour.z); c.fillStyle = '#ff5ad0'; c.beginPath(); c.moveTo(a, b - 6); c.lineTo(a + 5, b + 4); c.lineTo(a - 5, b + 4); c.closePath(); c.fill(); c.fillStyle = '#0b1513d0'; c.fillRect(a + 6, b - 7, 64, 14); c.fillStyle = '#ffc6ef'; c.textAlign = 'left'; c.fillText('spills ' + fmt(r.spill, 2) + ' m', a + 9, b + 0.5); c.textAlign = 'center'; } } }
    c.restore();
  }

  /* ================================================================ the panes */
  const svgI = (p, s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = { road: '<path d="M8 3L5 21M16 3l3 18"/><path d="M12 4v3M12 10v4M12 17v3"/>', waterbody: '<path d="M4 12c2-5 14-6 16 0s-14 6-16 0z"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', dock: '<path d="M3 5h18v14H3z"/><path d="M3 14h18"/>' };
  const TITLE = { road: 'ROAD STUDIO', waterbody: 'WATERBODY STUDIO' }, LABEL = { road: 'Road', waterbody: 'Waterbody' };
  const panes = {};
  for (const t of ['road', 'waterbody']) {
    const el = make('div', 'ew-panel wc-panel ds-panel' + (OS ? ' wc-docked' : ' panel')); el.id = t + 'Panel'; el.hidden = true; el.dataset.type = t; el.setAttribute('role', 'region'); el.setAttribute('aria-label', LABEL[t] + ' Studio');
    el.innerHTML = `<div class="ew-head"><b>${svgI(ICON[t])} <span>${TITLE[t]}</span></b><span class="ds-sp"></span><button type="button" class="ew-ic" data-act="dock" title="Show or hide the ${t === 'road' ? 'plan and profile' : 'stage and section'} panel" aria-label="Show or hide the analysis panel">${svgI(ICON.dock)}</button><button type="button" class="ew-ic" data-act="close" title="Close" aria-label="Close the ${LABEL[t]} Studio">${svgI(ICON.close)}</button></div><div class="wc-body ew-body ds-body"></div>`;
    for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
    if (OS) OS.addPane(t, LABEL[t], el, () => ({ title: LABEL[t] + ' Studio', sub: t === 'road' ? 'Alignment, template, profile, quantities' : 'A level the terrain can hold', icon: t === 'road' ? 'path' : 'water' }));
    else (document.getElementById('stuView') || document.getElementById('app')).append(el);
    panes[t] = el; el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange);
    if (OS) new MutationObserver(() => { if (!el.hidden && ST[t].open) render(); }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  }
  const host = document.getElementById('stuView') || document.getElementById('app'), dock = make('div', 'wc-dock wc-wide ds-dock'); dock.hidden = true;
  dock.innerHTML = '<div class="wc-dtabs" role="tablist"></div><div class="wc-dbody"><canvas class="ds-chart"></canvas><div class="wc-dhtml" hidden></div></div><label class="ew-station wc-st ds-st">Station <input type="range" min="0" max="1000" step="1" aria-label="Station along the road" /><output></output></label>';
  host.append(dock); for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart']) dock.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  const chart = dock.querySelector('canvas'), dhtml = dock.querySelector('.wc-dhtml'), stIn = dock.querySelector('input'), stOut = dock.querySelector('output');
  new ResizeObserver(() => { const r = host.getBoundingClientRect(); dock.classList.toggle('wc-dsheet', r.width < 720 || r.height < 480); drawDock(); }).observe(host);
  window.addEventListener('ozone-chartsize', () => drawDock());   // the Studio's chart strip dragged taller or shorter

  const M = (min, max, step) => ({ min, max, step, unit: 'm' }), HV = { min: 0.1, max: 20, step: 0.1, unit: ': 1' }, PCT = (min, max, step = 0.1) => ({ min, max, step, unit: '%' });
  const numIn = (k, v, o = {}) => `<span class="ew-num"><input type="number" inputmode="decimal" data-k="${k}" value="${v == null || !isNum(+v) ? '' : v}" ${o.min != null ? `min="${o.min}"` : ''} ${o.max != null ? `max="${o.max}"` : ''} step="${o.step || 0.1}" placeholder="${esc(o.blank || '')}" /><i>${o.unit || ''}</i></span>`;
  const row = (label, ctl, title) => `<label class="ew-row"${title ? ` title="${esc(title)}"` : ''}><span>${label}</span>${ctl}</label>`;
  const sel = (k, val, opts) => `<select data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}"${String(val) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const chk = (k, on, label) => `<label class="ew-row ew-chk"><input type="checkbox" data-k="${k}"${on ? ' checked' : ''} /><span>${label}</span></label>`;

  /* ---- roads from the provincial road network (NSRN, read with the GIS layers) */
  const mappedRoads = () => (typeof LAYERS !== 'undefined' && LAYERS.land && Array.isArray(LAYERS.land.roads) ? LAYERS.land.roads : null);
  async function openNetwork() {
    if (ST.road.net) { ST.road.net = null; render(); return; }
    if (!S.georef) { showToast('Mapped roads need real terrain: load a place first (Map ▸ Location)'); return; }
    let roads = mappedRoads();
    if (!roads || (typeof LAYERS !== 'undefined' && LAYERS.choices && !LAYERS.choices.roads)) {
      if (typeof loadLayers !== 'function') { showToast('The GIS layers are not available'); return; }
      showToast('Reading the Nova Scotia road network…'); try { await loadLayers({ roads: true }); } catch (err) { showToast('Could not read the road network: ' + err.message); return; } roads = mappedRoads(); }
    if (!roads) { showToast('The road network could not be read for this square (Map ▸ GIS layers says why)'); return; }
    const cands = RD.fromNetwork(roads, S.width, S.depth, { margin: 4, minLength: 20 });
    if (!cands.length) { showToast(roads.length ? 'The mapped roads here are all too short or run along the edge' : 'No mapped roads on this square'); return; }
    EW.bind(); for (const c of cands) { try { c.prism = RD.measurePrism(E.G, E.design, c.line); } catch (err) { c.prism = null; } } // what the elevation already shows of each road
    ST.road.net = { cands, on: new Set(cands.map((c, i) => (c.cls === 'DW' ? -1 : i)).filter((i) => i >= 0)), tpl: 'class', keep: false, replace: true, fit: true, edge: 'shoulder' };
    ST.road.open = true; render();
  }
  function netHtml() {
    const N = ST.road.net, by = {}; N.cands.forEach((c, i) => { (by[c.cls] = by[c.cls] || []).push(i); });
    const old = E.ops.filter((o) => o.type === 'road' && o.params && o.params.source === 'NSRN').length, sel = [...N.on], len = sel.reduce((s, i) => s + N.cands[i].lengthM, 0);
    let h = `<div class="ew-card ds-net"><b>Roads from the map · NSRN</b><p class="ew-note">${N.cands.length} mapped road${N.cands.length === 1 ? '' : 's'} on this square. Each becomes a road design along its mapped line, with a template for its class. Most are already in the terrain, and the elevation shows their prism: the width each row gives is the top measured there.</p>`;
    for (const k of Object.keys(by).sort((a, b) => RD.NETWORK_CLASS[b].rank - RD.NETWORK_CLASS[a].rank)) {
      const ids = by[k], all = ids.every((i) => N.on.has(i)), C = RD.NETWORK_CLASS[k];
      h += `<details class="ds-net-cls"${ids.length <= 4 ? ' open' : ''}><summary><label><input type="checkbox" data-netcls="${k}"${all ? ' checked' : ''} /> ${esc(C.label)} <small>${ids.length} · ${fmt(ids.reduce((s, i) => s + N.cands[i].lengthM, 0) / 1000, 2)} km · ${esc(RD.SURFACES[C.params.surface] || '')}${k === 'DR' || k === 'TR' ? ', ' + fmt(C.params.surfaceWidth, 1) + ' m' : ', width from its lanes'}</small></label></summary>`;
      for (const i of ids) { const c = N.cands[i]; h += `<label class="ds-net-row"><input type="checkbox" data-net="${i}"${N.on.has(i) ? ' checked' : ''} /> ${esc(c.name || c.label)} <small>${fmt(c.lengthM, 0)} m${c.paved ? '' : ' · unpaved'} · ${c.prism && c.prism.topWidth ? 'top ' + fmt(c.prism.topWidth, 1) + ' m' + (c.prism.ditchDepth >= 0.15 ? ', ditches ' + fmt(c.prism.ditchDepth, 1) + ' m' : '') : 'no prism shows'}</small></label>`; }
      h += '</details>';
    }
    h += row('Template', `<select data-netk="tpl"><option value="class"${N.tpl === 'class' ? ' selected' : ''}>By road class</option><option value="current"${N.tpl === 'current' ? ' selected' : ''}>The current settings (one for all)</option></select>`, 'By class: each road its class\'s typical width, surface, ditches and grades. Edit any road afterwards like a drawn one.');
    if (N.tpl === 'class') h += row('Street edge', `<select data-netk="edge"><option value="shoulder"${N.edge !== 'curb' ? ' selected' : ''}>Shoulders, by class</option><option value="curb"${N.edge === 'curb' ? ' selected' : ''}>Curb, grass strip and sidewalks on paved streets</option></select>`, 'Curb and gutter, a grass strip and sidewalks in place of shoulders on paved local, collector and arterial streets (not highways, ramps, driveways or trails).');
    h += `<label class="ds-net-row"><input type="checkbox" data-netk="fit"${N.fit ? ' checked' : ''} /> Fit to the road the elevation already shows</label><p class="ew-note">${N.fit ? 'Each road is held within its measured prism: no wider than its top, ditches only where they show and no deeper, the grade line on the existing surface. Where no prism shows, the template stands.' : 'The templates are laid as they are, raised and graded to their own rules: wider than the road in the terrain, they cut and fill beyond it.'}</p>`;
    h += `<label class="ds-net-row"><input type="checkbox" data-netk="keep"${N.keep ? ' checked' : ''} /> Keep the mapped line exactly (no smoothing)</label>`;
    if (old) h += `<label class="ds-net-row"><input type="checkbox" data-netk="replace"${N.replace ? ' checked' : ''} /> Replace the ${old} road${old === 1 ? '' : 's'} added from the map before</label>`;
    h += `<div class="ew-actions"><button type="button" class="ew-btn pri" data-act="netadd"${sel.length ? '' : ' disabled'}>Design ${sel.length} road${sel.length === 1 ? '' : 's'} · ${fmt(len / 1000, 2)} km</button><button type="button" class="ew-btn" data-act="netclose">Close</button></div>`;
    return h + '<p class="ew-note">Where two roads cross, the bigger one is laid last and sets the junction. One undo takes them all back.</p></div>';
  }
  function netAdd() {
    const N = ST.road.net; if (!N) return; const chosen = [...N.on].sort((a, b) => a - b).map((i) => N.cands[i]); if (!chosen.length) return;
    EW.cancel(); EW.bind(); const base = clone(E.P.road); delete base.id; base.controls = []; base.accept = []; if (base.profile === 'controls') base.profile = 'ground';
    const list = N.tpl === 'current' ? chosen.map((c) => ({ ...c, params: { ...base, name: c.name || c.label } })) : chosen.map((c) => ({ ...c, params: RD.networkParams(c, null, N.edge) }));
    showToast(`Designing ${list.length} road${list.length === 1 ? '' : 's'}…`);
    setTimeout(() => {
      const t0 = performance.now(), { ops, skipped, fitted, joins } = RD.networkOps(E.G, list, { keepLine: N.keep, values: N.fit ? E.design : null });
      const keepOps = N.replace ? E.ops.filter((o) => !(o.type === 'road' && o.params && o.params.source === 'NSRN')) : E.ops;
      if (!ops.length) { showToast('None of those roads could be designed: ' + (skipped[0] ? skipped[0].name + ' — ' + skipped[0].why : 'no line')); return; }
      EW.setOps(keepOps.concat(ops)); EW.persist(); ST.road.net = null; EW.select(E.ops.length - 1);
      const st = E.results.slice(keepOps.length).reduce((a, r) => { a.c += r && r.stats ? r.stats.cutM3 : 0; a.f += r && r.stats ? r.stats.fillM3 : 0; return a; }, { c: 0, f: 0 });
      showToast(`${ops.length} road${ops.length === 1 ? '' : 's'} designed from the map · cut ${vol(st.c)} · fill ${vol(st.f)}${joins && joins.length ? ` · ${joins.length} junction${joins.length === 1 ? '' : 's'} joined` : ''}${fitted.length ? ` · ${fitted.length} fitted to the prism the ground shows` : ''}${skipped.length ? ` · ${skipped.length} skipped (${skipped[0].name}: ${skipped[0].why})` : ''} · ${Math.round(performance.now() - t0)} ms`);
      render(); refreshDrawn();
    }, 30);
  }
  /** What a road does to the ways there are, before it is applied or taken away (roadnet.js): for reading; no operation is changed by it. */
  function waysHtml(c) {
    const RN = window.OzoneRoadNet; if (!RN) return ''; const named = E.ops.map((o, i) => (o.type === 'road' ? { ...o, params: { ...o.params, id: o.params.id || 'road-' + i } } : o)), after = named.slice();
    if (c.draft) after.push({ ...c.op, params: { ...c.op.params, id: c.P.id || 'road-new' } }); else if (c.live) after[c.idx] = { ...c.op, params: { ...c.op.params, id: named[c.idx].params.id } }; else after.splice(c.idx, 1);
    try { const d = RN.compare(RN.studio(named), RN.studio(after)); return d.words && (!d.same || c.live) ? `<p class="ew-note ds-ways">${c.committed ? '<b>If it is deleted</b>: ' : '<b>Ways</b>: '}${esc(d.words)}</p>` : ''; } catch (e) { console.warn('[roads] the ways could not be compared', e); return ''; }
  }
  function headHtml(t) {
    const ds = designs(t), c = cur(t), s = ST[t]; let h = `<div class="wc-create"><button type="button" class="ew-btn${s.paint ? ' pri' : ''}" data-act="paint" title="${t === 'road' ? 'Drag the centreline from its start' : 'Drag round the outline'} in 3D (or draw on the plan view)">${s.paint ? 'Drawing… (drag)' : t === 'road' ? 'Paint centreline' : 'Paint outline'}</button><button type="button" class="ew-btn" data-act="points" title="Click ${t === 'road' ? 'the centreline' : 'the corners'} point by point in either view">Points</button>${t === 'road' ? '<button type="button" class="ew-btn' + (ST.road.net ? ' pri' : '') + '" data-act="network" title="Design the roads the provincial road network (NSRN) maps on this square">From map roads</button><button type="button" class="ew-btn" data-act="import" title="A LineString from GeoJSON">Import</button><input type="file" class="ds-file" accept=".geojson,.json,application/geo+json,application/json" hidden />' : ''}</div>
      ${t === 'road' && ST.road.net ? netHtml() : ''}
      ${row('Start from', `<select class="ds-preset"><option value="">Current settings</option>${ENG[t].PRESETS.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}</select>`, 'A starting point. Not a design standard.')}<div class="wc-tree" role="tree">`;
    if (!ds.length && !(c && c.draft)) h += `<p class="ew-note">No ${t === 'road' ? 'road' : 'waterbody'} yet.</p>`;
    for (const { op, i } of ds) { const r = ENG[t].result(op), on = c && c.idx === i; h += `<div class="wc-node${on ? ' on' : ''}" role="treeitem" aria-selected="${!!on}"><button type="button" class="wc-nrow" data-act="pick" data-i="${i}"><b>${esc(op.params.name || LABEL[t])}</b><small>#${i + 1} · ${r ? (t === 'road' ? fmt(r.A.L, 0) + ' m · ' + esc(RD.SURFACES[r.P.surface]) : fmt(r.area || 0, 0) + ' m² at ' + fmt(r.level, 2) + ' m') : '—'}${on && c.editing ? ' · <i>editing</i>' : ''}</small></button></div>`; }
    if (c && c.draft) h += `<div class="wc-node on"><button type="button" class="wc-nrow"><b>${esc(c.P.name || LABEL[t])}</b><small>new · not applied</small></button></div>`;
    h += '</div>';
    if (c) { const pv = E.pv && E.pv.op === c.op ? E.pv : null, ok = pv && !pv.res.errors.length;
      h += pv ? `<div class="ew-card ew-preview wc-apply"><b>${c.draft ? 'New ' + t : 'Editing #' + (c.idx + 1)} · not applied</b>${pv.res.stats ? `<small>cut ${vol(pv.res.stats.cutM3)} · fill ${vol(pv.res.stats.fillM3)}</small>` : ''}${(pv.res.errors || []).map((e) => `<p class="ew-err">${esc(e)}</p>`).join('')}${t === 'road' ? waysHtml(c) : ''}<div class="ew-actions"><button type="button" class="ew-btn pri" data-act="apply"${ok ? '' : ' disabled'}>Apply</button><button type="button" class="ew-btn" data-act="cancel">Cancel</button></div></div>`
        : (t === 'road' && c.committed ? waysHtml(c) : '') + '<div class="ew-actions"><button type="button" class="ew-btn" data-act="goto">Go to</button><button type="button" class="ew-btn danger" data-act="delete">Delete</button></div>'; }
    return h;
  }
  const tabsHtml = (t, list) => `<div class="ew-tabs wc-tabs" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" class="${ST[t].tab === k ? 'on' : ''}" aria-selected="${ST[t].tab === k}">${l}</button>`).join('')}</div>`;
  function warnHtml(t, c) {
    const r = c.live ? E.pv.res : E.results[c.idx]; if (!r) return ''; const acc = new Set(c.P.accept || []), grp = { geometry: 'ew-err', advisory: 'ew-warn', info: 'wc-info', accepted: 'wc-acc' };
    let h = (r.errors || []).map((x) => `<p class="ew-err">${esc(x)}</p>`).join('');
    for (const w of r.warnings || []) { const lv = w.level || 'geometry'; h += `<div class="${grp[lv] || 'ew-warn'} wc-w"><p>${esc(w.text)}</p><div>${isNum(w.s) && t === 'road' ? `<button type="button" class="ew-link" data-act="goto-s" data-s="${w.s}">go to ${RD.fmtSta(w.s)}</button>` : ''}${lv !== 'info' ? `<label class="ew-chk"><input type="checkbox" data-accept="${esc(w.code)}"${acc.has(w.code) ? ' checked' : ''} /><span>Deliberate</span></label>` : ''}</div></div>`; }
    return (h || '<p class="ew-note">No warnings.</p>') + '<p class="ew-note"><b>Geometry</b>: what the surface cannot do as drawn. <b>Advisory</b>: compared with values often used; not limits — local guidance governs.</p>';
  }
  function roadHtml(c) {
    const P = c.P, s = ST.road, res = c.res; let h = row('Name', `<input type="text" data-k="name" data-light="1" value="${esc(P.name || '')}" aria-label="Road name" />`) + tabsHtml('road', [['template', 'Template'], ['profile', 'Profile'], ['quant', 'Quantities'], ['checks', 'Checks'], ['export', 'Export']]);
    const curbed = P.edge === 'curb';
    if (s.tab === 'template') h += `${row('Surface', sel('surface', P.surface, Object.entries(RD.SURFACES)))}${row('Surface width', numIn('surfaceWidth', P.surfaceWidth, M(1, 30, 0.1)))}
      ${row('Edge', sel('edge', P.edge || 'shoulder', [['shoulder', 'Shoulders (rural: then ditches or slopes)'], ['curb', 'Curb and gutter (urban: a grass strip, sidewalks)']]), 'In place of shoulders, a street: gutter pan, curb, a grass strip and a sidewalk on each side.')}
      ${curbed ? row('Gutter pan width', numIn('gutterWidth', P.gutterWidth, M(0, 1.5, 0.05))) + row('Curb height', numIn('curbHeight', P.curbHeight, M(0, 0.4, 0.01))) + row('Curb top width', numIn('curbWidth', P.curbWidth, M(0.05, 0.6, 0.01))) + row('Grass strip width', numIn('boulevard', P.boulevard, M(0, 10, 0.1)), 'Between the curb and the sidewalk (a boulevard). 0 for a sidewalk at the curb.') + row('Sidewalk width', numIn('sidewalk', P.sidewalk, M(0, 6, 0.1))) + row('Sidewalks', sel('sidewalkSides', P.sidewalkSides || 'both', [['both', 'Both sides'], ['left', 'Left only'], ['right', 'Right only'], ['none', 'None']])) + row('Grass and sidewalk slope (toward the road)', numIn('walkSlopePct', P.walkSlopePct, PCT(0, 8, 0.5))) : row('Shoulder width (each side)', numIn('shoulderWidth', P.shoulderWidth, M(0, 5, 0.1)))}
      ${row('Crossfall', sel('crown', P.crown, [['crown', 'Crowned (falls both ways)'], ['left', 'One way, falling left'], ['right', 'One way, falling right']]))}${row('Crossfall slope', numIn('crossfallPct', P.crossfallPct, PCT(0, 12, 0.5)))}${curbed ? '' : row('Shoulder slope', numIn('shoulderSlopePct', P.shoulderSlopePct, PCT(0, 15, 0.5)))}
      ${(P.flareStart || P.flareEnd) ? row('Curb returns (junctions)', `<span class="ew-note">${[P.flareStart ? 'start ' + fmt(P.flareStart, 1) + ' m' : '', P.flareEnd ? 'end ' + fmt(P.flareEnd, 1) + ' m' : ''].filter(Boolean).join(' · ')}</span>`) + row('Return radius at the start', numIn('flareStart', P.flareStart || 0, M(0, 25, 0.5))) + row('Return radius at the end', numIn('flareEnd', P.flareEnd || 0, M(0, 25, 0.5))) : ''}
      <h4>Beyond the ${curbed ? 'back of the sidewalk' : 'shoulder'} <small>left and right of the direction of stationing</small></h4>${curbed ? '<p class="ew-note">A street drains by its gutters: no ditches.</p>' : chk('ditch', P.ditch !== false, 'Ditches where the road is in cut') + (P.ditch !== false ? row('Ditch depth below the shoulder edge', numIn('ditchDepth', P.ditchDepth, M(0.1, 3, 0.05))) + row('Ditch foreslope (H : V)', numIn('ditchForeHV', P.ditchForeHV, HV)) + row('Ditch bottom width', numIn('ditchWidth', P.ditchWidth, M(0, 5, 0.1))) : '')}
      ${row('Cut backslope (H : V)', numIn('cutHV', P.cutHV, HV))}${row('Fill slope (H : V)', numIn('fillHV', P.fillHV, HV))}${row('Tie-in limit', numIn('tieLimit', P.tieLimit, M(2, 200, 1)))}${row('Blend at daylight', numIn('blend', P.blend, M(0, 5, 0.1)))}
      <h4>Structure <small>for quantities only</small></h4>${row('Surfacing thickness', numIn('surfaceThk', P.surfaceThk, M(0, 1, 0.01)))}${row('Granular base thickness', numIn('baseThk', P.baseThk, M(0, 2, 0.01)))}
      <canvas class="ds-xs wc-xs" aria-label="The cross-section at the station"></canvas>`;
    else if (s.tab === 'profile') { h += `${row('Vertical alignment', sel('profile', P.profile, [['ground', 'Follow the terrain'], ['grade', 'A constant grade'], ['controls', 'PVIs with vertical curves']]))}
      ${P.profile === 'ground' ? row('Raise above the smoothed terrain', numIn('raise', P.raise, M(-3, 5, 0.05))) + row('Smooth the terrain over', numIn('smoothLen', P.smoothLen, M(5, 200, 5))) : ''}${P.profile === 'grade' ? row('Grade (+ rises from the start)', numIn('gradePct', P.gradePct, PCT(-25, 25, 0.1))) + row('Elevation at the start', numIn('zStart', P.zStart, { step: 0.05, unit: 'm', blank: 'the terrain' })) : ''}
      ${row('Maximum grade', numIn('maxGradePct', P.maxGradePct, PCT(0.5, 25, 0.5)))}${row('Vertical curve K (m per % of grade change)', numIn('kValue', P.kValue, { min: 0, max: 200, step: 0.5 }))}${row('Design speed', numIn('designSpeed', P.designSpeed, { min: 10, max: 120, step: 5, unit: 'km/h' }))}`;
      if (P.profile === 'controls') { const ctl = (P.controls || []).slice().sort((a, b) => a.s - b.s), V = res && res.A.vc;
        h += '<h4>PVIs <small>drag them on the profile below; double-click there to add</small></h4><table class="ew-stats ds-pvi"><tr><th>Station</th><td>Elevation</td><td>K</td><td></td></tr>' + ctl.map((p, k) => { const cv = V && V.curves.find((q) => Math.abs(q.s - p.s) < 1e-6); return `<tr><th>${RD.fmtSta(p.s)}</th><td>${numIn('pvi:' + k, +p.z.toFixed(3), { step: 0.05, unit: 'm' })}</td><td>${cv ? fmt(cv.K, 1) + (cv.short ? '*' : '') : '—'}</td><td>${ctl.length > 2 && k > 0 && k < ctl.length - 1 ? `<button type="button" class="ew-ic" data-act="pvidel" data-k="${k}" aria-label="Remove this PVI">✕</button>` : ''}</td></tr>`; }).join('') + `</table><div class="ew-actions"><button type="button" class="ew-btn" data-act="pviadd">Add a PVI at ${RD.fmtSta(s.s)}</button></div>`; }
      else h += '<div class="ew-actions"><button type="button" class="ew-btn" data-act="topvi" title="Turn the present grade line into PVIs with vertical curves, to edit">Edit as PVIs</button></div>';
      if (res) h += `<table class="ew-stats"><tr><th>Length</th><td>${fmt(res.A.L, 1)} m (${RD.fmtSta(0)} → ${RD.fmtSta(res.A.L)})</td></tr><tr><th>Grade line</th><td>${fmt(res.A.zc[0], 2)} → ${fmt(res.A.zc[res.A.n - 1], 2)} m</td></tr><tr><th>Steepest grade</th><td>${fmt(res.maxGrade * 100, 1)} %</td></tr><tr><th>Tightest curve</th><td>${Number.isFinite(res.minR) ? fmt(res.minR, 0) + ' m' : 'straight'} (indicative minimum at ${P.designSpeed} km/h: ${fmt(RD.minRadius(P.designSpeed), 0)} m)</td></tr></table>`; }
    else if (s.tab === 'quant') { const r = c.live ? E.pv.res : E.results[c.idx], m = r && r.meta, q = res && res.q; if (m && m.byZone) { const z = m.byZone;
        h += `<table class="ew-stats ew-cmp"><tr><th></th><td>Cut</td><td>Fill</td></tr><tr><th>Roadway (to the shoulder edge)</th><td>${vol(z.roadway.cutM3)}</td><td>${vol(z.roadway.fillM3)}</td></tr><tr><th>Ditches and cut slopes</th><td>${vol(z.cut.cutM3)}</td><td>—</td></tr><tr><th>Fill slopes</th><td>—</td><td>${vol(z.fill.fillM3)}</td></tr><tr><th><b>This road</b></th><td><b>${vol(r.stats.cutM3)}</b></td><td><b>${vol(r.stats.fillM3)}</b></td></tr></table>
          <h4>From the template</h4><table class="ew-stats"><tr><th>Surfacing (${esc(RD.SURFACES[P.surface])}, ${fmt(P.surfaceThk, 2)} m)</th><td>${vol(q.surfacingM3)}</td></tr><tr><th>Shoulder surfacing</th><td>${vol(q.shoulderM3)}</td></tr><tr><th>Granular base (${fmt(P.baseThk, 2)} m)</th><td>${vol(q.baseM3)}</td></tr></table>
          <h4>Mass haul <small>cut − fill, cumulative from the start; the chart is in the panel below</small></h4><table class="ew-stats ew-cmp"><tr><th>Stations</th><td>Cut</td><td>Fill</td><td>Ordinate</td></tr>${q.haul.slice(0, 40).map((b) => `<tr><th>${RD.fmtSta(b.s0)}–${RD.fmtSta(b.s1)}</th><td>${vol(b.cutM3)}</td><td>${vol(b.fillM3)}</td><td>${(b.ordinateM3 > 0 ? '+' : '') + vol(b.ordinateM3)}</td></tr>`).join('')}</table><p class="ew-note">${esc(q.note)} A rising ordinate is surplus cut carried forward; a falling one is fill drawn from it.</p>`; } }
    else if (s.tab === 'checks') h += warnHtml('road', c);
    else h += `<div class="ew-actions col"><button type="button" class="ew-btn" data-act="x-geo">Alignment, roadway and stations (.geojson)</button><button type="button" class="ew-btn" data-act="x-prof">Profile at every 2 m with grades (.csv)</button><button type="button" class="ew-btn" data-act="x-xs">Cross-sections every 20 m (.csv)</button><button type="button" class="ew-btn" data-act="x-haul">Quantities and mass haul (.csv)</button><button type="button" class="ew-btn" data-act="x-earth">Design surface and cut/fill rasters (Earthworks ▸ Export)</button></div><p class="ew-note">${S.georef ? 'GeoJSON in WGS 84 (a simple local projection, about a metre).' : 'Not georeferenced: GeoJSON in local metres (x east, y north).'} Stations are metres along the centreline from its start; offsets + left. Vertical datum: ${esc(EW.datum())}.</p>`;
    return h;
  }
  function waterHtml(c) {
    const P = c.P, s = ST.waterbody, r = c.res; let h = row('Name', `<input type="text" data-k="name" data-light="1" value="${esc(P.name || '')}" aria-label="Waterbody name" />`) + tabsHtml('waterbody', [['basin', 'Basin'], ['water', 'Water'], ['checks', 'Checks'], ['export', 'Export']]);
    if (s.tab === 'basin') h += `${row('Basin', sel('mode', P.mode, [['excavate', 'Excavate a basin'], ['natural', 'Fill the hollow as it is']]))}${row('Water level', sel('level', P.level, [['auto', P.mode === 'excavate' ? 'The lowest rim less the freeboard' : 'The spill of the hollow']].concat([['elevation', 'An elevation (never above the spill)']])))}
      ${P.level === 'elevation' ? row('Level', numIn('levelElev', P.levelElev, { step: 0.05, unit: 'm' })) : ''}${P.mode === 'excavate' ? row('Freeboard below the rim', numIn('freeboard', P.freeboard, M(0, 3, 0.05))) + row('Deepest depth', numIn('maxDepth', P.maxDepth, M(0.2, 15, 0.1))) + row('Bank slope (H : V)', numIn('edgeHV', P.edgeHV, HV)) + row('Littoral shelf width', numIn('shelfWidth', P.shelfWidth, M(0, 40, 0.5))) + row('Shelf depth', numIn('shelfDepth', P.shelfDepth, M(0, 2, 0.05))) + row('Inside slope (H : V)', numIn('sideHV', P.sideHV, HV)) : ''}
      ${row('Drawn as', sel('water', P.water, [['open', 'Open water'], ['shallow', 'Shallow, vegetated (tea-brown)']]))}`;
    else if (s.tab === 'water') { if (r && isNum(r.level)) { const A = E.hy.des || E.hy.src, outHa = A && r.pour ? A.area[A.idx(r.pour.x, r.pour.z)] / 1e4 : null;
        h += `<table class="ew-stats"><tr><th>Water level</th><td>${fmt(r.level, 2)} m${isNum(r.requested) && r.requested > r.level + 0.005 ? ` (asked ${fmt(r.requested, 2)})` : ''}</td></tr><tr><th>Spill elevation</th><td>${fmt(r.spill, 2)} m${r.pour ? ` at ${fmt(r.pour.x, 0)}, ${fmt(-r.pour.z, 0)} m${r.pour.edge ? ' (the square’s edge)' : ''}` : ''}</td></tr><tr><th>Lowest point</th><td>${fmt(r.lowest, 2)} m</td></tr>
          <tr><th>Water area</th><td>${Math.round(r.area).toLocaleString()} m²</td></tr><tr><th>Storage to the level</th><td>${vol(r.vol)}</td></tr><tr><th>Deepest · mean depth</th><td>${fmt(r.maxD, 2)} · ${fmt(r.area ? r.vol / r.area : 0, 2)} m</td></tr>${outHa != null ? `<tr><th>Draining to the spill point</th><td>${fmt(outHa, 2)} ha (last drainage run)</td></tr>` : ''}</table>
          <h4>Stage, area and storage <small>chart in the panel below</small></h4><table class="ew-stats ew-cmp"><tr><th>Level</th><td>Area</td><td>Storage</td></tr>${r.stage.filter((q, k) => k % Math.ceil(r.stage.length / 12) === 0 || k === r.stage.length - 1).map((q) => `<tr><th>${fmt(q.level, 2)} m</th><td>${Math.round(q.areaM2).toLocaleString()} m²</td><td>${vol(q.volumeM3)}</td></tr>`).join('')}</table>
          <p class="ew-limit"><b>What this is.</b> The water stands where the terrain holds it: its level is never above the spill of its hollow, found by filling the surface over the whole square, and its shore is that level's contour. It is not a water balance — whether it fills, and how it rises in a storm, are not computed.</p>`; } else h += '<p class="ew-note">Not evaluated yet.</p>'; }
    else if (s.tab === 'checks') h += warnHtml('waterbody', c);
    else h += `<div class="ew-actions col"><button type="button" class="ew-btn" data-act="x-shore">Shoreline and outline (.geojson)</button><button type="button" class="ew-btn" data-act="x-stage">Stage–area–storage table (.csv)</button><button type="button" class="ew-btn" data-act="x-earth">Design surface and cut/fill rasters (Earthworks ▸ Export)</button></div><p class="ew-note">Vertical datum: ${esc(EW.datum())}.</p>`;
    return h;
  }
  let rq = 0; const renderSoon = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); };
  const FOCUS = ['data-k', 'data-accept'];
  function render() {
    for (const t of ['road', 'waterbody']) { const el = panes[t], s = ST[t]; if (!s.open || el.hidden && OS) continue; const body = el.querySelector('.ds-body'), ae = document.activeElement;
      if (ae && body.contains(ae) && ae.tagName === 'INPUT' && ['number', 'text'].includes(ae.type)) continue; // not under the caret
      const keep = body.scrollTop, c = cur(t); body.innerHTML = headHtml(t) + (c ? (t === 'road' ? roadHtml(c) : waterHtml(c)) : ''); body.scrollTop = keep; }
    const t = ST.active, c = t && cur(t); dock.hidden = !(t && ST[t].open && ST[t].dockOn !== false && c && c.res && (t !== 'waterbody' || c.res.stage)); drawDock(); drawXs();
  }

  /* ---------------------------------------------------------------- events */
  const val = (el) => (el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' || el.type === 'text' ? el.value : el.value === '' || !Number.isFinite(+el.value) ? null : +el.value);
  function onInput(e) {
    const el = e.target, t = el.closest('.ds-panel').dataset.type, k = el.dataset.k, c = cur(t);
    if (el.dataset.accept) { if (!c) return; const s2 = new Set(c.P.accept || []); if (el.checked) s2.add(el.dataset.accept); else s2.delete(el.dataset.accept); setTerrain(t, { accept: [...s2] }, true); return; }
    if (!k) return; const v = val(el);
    if (el.dataset.light) { if (c) { c.P.name = v; if (c.op.params !== c.P) c.op.params.name = v; if (c.committed) EW.persist(); } else E.P[t].name = v; return; }
    if (k.startsWith('pvi:')) { if (!c || !isNum(v)) return; const ctl = c.P.controls.slice().sort((a, b) => a.s - b.s).map((q) => ({ ...q })); ctl[+k.slice(4)].z = v; setTerrain(t, { controls: ctl }); return; }
    const imm = el.tagName === 'SELECT' || el.type === 'checkbox'; setTerrain(t, { [k]: v }, imm); if (imm) render();
  }
  async function onChange(e) {
    const el = e.target, t = el.closest('.ds-panel').dataset.type;
    if (ST.road.net && (el.dataset.net != null || el.dataset.netcls || el.dataset.netk)) { const N = ST.road.net;
      if (el.dataset.net != null) { if (el.checked) N.on.add(+el.dataset.net); else N.on.delete(+el.dataset.net); }
      else if (el.dataset.netcls) N.cands.forEach((c, i) => { if (c.cls === el.dataset.netcls) { if (el.checked) N.on.add(i); else N.on.delete(i); } });
      else if (el.dataset.netk === 'tpl' || el.dataset.netk === 'edge') N[el.dataset.netk] = el.value; else N[el.dataset.netk] = el.checked;
      render(); return; }
    if (el.classList.contains('ds-preset')) { const p = ENG[t].PRESETS.find((q) => q.id === el.value); if (!p) return; setTerrain(t, clone(p.params), true); showToast(`${p.label}: ${p.context}. A starting point, not a standard.`); return; }
    if (el.classList.contains('ds-file')) { const f = el.files[0]; el.value = ''; if (!f) return; try { const o = JSON.parse(await f.text()), feats = o.type === 'FeatureCollection' ? o.features : [o.type === 'Feature' ? o : { geometry: o }], g = feats.map((x) => x && x.geometry).find((x) => x && /LineString/.test(x.type)); if (!g) throw new Error('no LineString');
        const cs = g.type === 'MultiLineString' ? g.coordinates[0] : g.coordinates, m = mPerDeg(S.origin ? S.origin[0] : 45), pts = cs.map((q) => (S.georef && Math.abs(q[0]) <= 180 ? [(q[0] - S.origin[1]) * m.lon, -(q[1] - S.origin[0]) * m.lat] : [q[0], -q[1]])).filter(onTerrain);
        if (pts.length < 2) throw new Error('the line does not lie on this terrain'); EW.beginLine('road', pts); showToast(`Imported ${Math.round(SC.lineIndex(pts).L)} m of centreline · preview, then Apply`); } catch (err) { showToast('Could not import that line: ' + err.message); } }
  }
  function onClick(e) {
    const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; const t = b.closest('.ds-panel').dataset.type, c = cur(t), d = b.dataset;
    if (d.tab) { ST[t].tab = d.tab; render(); return; }
    switch (d.act) {
      case 'close': show(t, false); break; case 'dock': ST[t].dockOn = ST[t].dockOn === false; render(); break;
      case 'paint': ST[t].paint = !ST[t].paint; ST[t === 'road' ? 'waterbody' : 'road'].paint = false; if (ST[t].paint) { EW.host(true); EW.setTool(t); EW.fold(true); showToast(t === 'road' ? 'Drag the centreline from its start, in 3D (or on the plan view)' : 'Drag round the outline in 3D (or draw it on the plan view)'); } render(); break;
      case 'points': ST[t].paint = false; EW.host(true); EW.setTool(t); EW.fold(true); showToast(t === 'road' ? 'Click the centreline from its start; double-click or Enter to finish' : 'Click the corners; click the first again, double-click or Enter to close'); render(); break;
      case 'import': panes[t].querySelector('.ds-file').click(); break;
      case 'network': openNetwork(); break;
      case 'netadd': netAdd(); break;
      case 'netclose': ST.road.net = null; render(); break;
      case 'pick': { const i = +d.i; if (E.pv && E.editing !== i) EW.cancel(); EW.select(i); render(); break; }
      case 'apply': EW.apply(); break; case 'cancel': EW.cancel(); break; case 'goto': if (c) EW.goTo(c.op); break;
      case 'delete': if (c && c.committed) { EW.setOps(E.ops.filter((o, q) => q !== c.idx)); showToast(LABEL[t] + ' removed · Undo (Ctrl+Z in Earthworks) brings it back'); } break;
      case 'goto-s': ST.road.s = +d.s; ST.road.dock = 'profile'; render(); EW.dirtyLines(); planRedraw(); break;
      case 'topvi': if (c && c.res) setTerrain('road', { profile: 'controls', controls: toPVIs(c.res) }, true); break;
      case 'pviadd': if (c && c.res) { const ctl = (c.P.controls || []).map((q) => ({ ...q })), s = cl(ST.road.s, 1, c.res.A.L - 1); if (ctl.some((q) => Math.abs(q.s - s) < 2)) return; ctl.push({ s: +s.toFixed(2), z: +c.res.A.zc[cl(Math.round(s / c.res.A.ds), 0, c.res.A.n - 1)].toFixed(3) }); ctl.sort((a, b2) => a.s - b2.s); setTerrain('road', { controls: ctl }, true); } break;
      case 'pvidel': if (c) { const ctl = c.P.controls.slice().sort((a, b2) => a.s - b2.s); ctl.splice(+d.k, 1); setTerrain('road', { controls: ctl }, true); } break;
      case 'x-geo': exportRoadGeo(c); break; case 'x-prof': exportRoadProfile(c); break; case 'x-xs': exportRoadSections(c); break; case 'x-haul': exportHaul(c); break;
      case 'x-shore': exportShore(c); break; case 'x-stage': exportStage(c); break; case 'x-earth': EW.show(true); E.tab = 'export'; E.collapsed = false; EW.render(); break;
    }
  }
  // the present grade line as PVIs: Douglas–Peucker on (station, elevation × 50), at most ~12
  // spaced at least max(15 m, length / 12) apart, so each grade and vertical curve has room
  function toPVIs(res) { const A = res.A, pts = [], gap = Math.max(15, A.L / 12); for (let i = 0; i < A.n; i += Math.max(1, Math.round(2 / A.ds))) pts.push([A.s[i], A.zc[i] * 50]); pts.push([A.L, A.zc[A.n - 1] * 50]);
    let tol = 0.1, out = SC.simplify(pts, tol * 50); while (out.length > 12) { tol *= 1.5; out = SC.simplify(pts, tol * 50); }
    const kept = [out[0]]; for (let q = 1; q < out.length - 1; q++) if (out[q][0] - kept[kept.length - 1][0] >= gap && A.L - out[q][0] >= gap) kept.push(out[q]); kept.push(out[out.length - 1]);
    return kept.map((p) => ({ s: +p[0].toFixed(2), z: +(p[1] / 50).toFixed(3) })); }

  /* ================================================================ the dock: plan/profile, section, mass haul; stage–storage */
  dock.addEventListener('click', (e) => { const b = e.target.closest('[data-dtab]'); if (!b || !ST.active) return; ST[ST.active].dock = b.dataset.dtab; drawDock(); });
  stIn.addEventListener('input', () => { const c = cur('road'); if (!c || !c.res) return; ST.road.s = +stIn.value / 1000 * c.res.A.L; drawDock(); drawXs(); EW.dirtyLines(); planRedraw(); });
  function setupCanvas(cv, h) { if (window.OzoneChartH && cv.closest('.wc-dock')) h = window.OzoneChartH; const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 600; cv.width = W * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0b1513'; g.fillRect(0, 0, W, h); g.font = '10px DM Sans, system-ui, sans-serif'; return { g, W, H: h }; }
  const niceStep = (L) => { const r = L / 6, p = 10 ** Math.floor(Math.log10(Math.max(1e-6, r))); return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= r) || r; };
  function legend(g, W, items) { let x = W - 8; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; for (let k = items.length - 1; k >= 0; k--) { const [col, lab, dash] = items[k]; g.fillStyle = '#cfdcd6'; g.fillText(lab, x, 11); x -= g.measureText(lab).width + 4; g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ? [4, 2] : []); g.beginPath(); g.moveTo(x - 14, 7); g.lineTo(x, 7); g.stroke(); g.setLineDash([]); x -= 24; } }
  let geo = null, drag = null;
  function drawDock() {
    if (dock.hidden) return; const t = ST.active, c = cur(t); if (!c || !c.res) return; const tabs = t === 'road' ? [['profile', 'Profile'], ['section', 'Cross-section'], ['haul', 'Mass haul']] : [['stage', 'Stage–storage'], ['section', 'Section']];
    const tl = dock.querySelector('.wc-dtabs'); if (tl.dataset.t !== t) { tl.dataset.t = t; tl.innerHTML = tabs.map(([k, l]) => `<button type="button" role="tab" data-dtab="${k}">${l}</button>`).join(''); }
    if (!tabs.some(([k]) => k === ST[t].dock)) ST[t].dock = tabs[0][0]; for (const b of tl.querySelectorAll('[data-dtab]')) { const on = b.dataset.dtab === ST[t].dock; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    dock.querySelector('.ds-st').hidden = t !== 'road'; chart.hidden = false; dhtml.hidden = true; geo = null;
    if (t === 'road') { const A = c.res.A; stIn.value = Math.round(ST.road.s / Math.max(1e-6, A.L) * 1000); stOut.textContent = `${RD.fmtSta(ST.road.s)} of ${RD.fmtSta(A.L)}`;
      if (ST.road.dock === 'section') drawRoadSection(chart, c, 170); else if (ST.road.dock === 'haul') drawHaul(chart, c.res); else drawRoadProfile(chart, c); }
    else if (ST.waterbody.dock === 'section') drawWaterSection(chart, c); else drawStage(chart, c.res);
  }
  function drawRoadProfile(cv, c) {
    const res = c.res, A = res.A, rows = RD.profileRows(res, E.G, E.source), { g, W, H } = setupCanvas(cv, 170), L0 = 42, R0 = 8, T = 16, B = 18; let lo = Infinity, hi = -Infinity;
    for (const r of rows) for (const v of [r.ground, r.design, r.source]) if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const pad = Math.max(0.5, (hi - lo) * 0.1); lo -= pad; hi += pad;
    const X = (s) => L0 + s / Math.max(1e-6, A.L) * (W - L0 - R0), Y = (z) => T + (hi - z) / (hi - lo) * (H - T - B); geo = { X, Y, Sx: (x) => (x - L0) / (W - L0 - R0) * A.L, Zy: (y) => hi - (y - T) / (H - T - B) * (hi - lo) };
    for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1], gz = (a.ground + b.ground) / 2, dz = (a.design + b.design) / 2; g.fillStyle = dz < gz ? '#d9643c55' : '#3f7fc455'; g.fillRect(X(a.s), Y(Math.max(gz, dz)), X(b.s) - X(a.s) + 0.5, Math.abs(Y(dz) - Y(gz))); }
    const line = (k, col, w, dash) => { g.beginPath(); let st = false; for (const r of rows) { const v = r[k]; if (!isNum(v)) continue; st ? g.lineTo(X(r.s), Y(v)) : g.moveTo(X(r.s), Y(v)); st = true; } g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    line('source', '#b9c4bf', 1, [4, 3]); if (rows.some((r) => Math.abs(r.ground - r.source) > 0.02)) line('ground', '#8fa39b', 1, [1, 2]); line('design', '#ffd98a', 2);
    const V = A.vc; g.textAlign = 'center'; if (V) { for (let k = 0; k < V.pvis.length; k++) { const p = V.pvis[k]; if (k) { const pr = V.pvis[k - 1]; g.strokeStyle = '#ffd98a55'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(pr.s), Y(pr.z)); g.lineTo(X(p.s), Y(p.z)); g.stroke(); g.setLineDash([]); const gr = (p.z - pr.z) / Math.max(1e-6, p.s - pr.s) * 100; g.fillStyle = Math.abs(gr) > c.P.maxGradePct ? '#ff9d8a' : '#e6efe9'; g.fillText((gr > 0 ? '+' : '') + fmt(gr, 2) + ' %', (X(pr.s) + X(p.s)) / 2, (Y(pr.z) + Y(p.z)) / 2 - 9); }
        g.beginPath(); g.arc(X(p.s), Y(p.z), 5, 0, 6.283); g.fillStyle = drag && drag.k === k ? '#fff' : '#ffd98a'; g.fill(); g.strokeStyle = '#0b1513'; g.lineWidth = 1.5; g.stroke(); }
      for (const cu of V.curves) if (cu.L > 0) { g.fillStyle = cu.short ? '#ff9d8a' : '#c9b48a'; g.fillText(`${cu.type} K ${fmt(cu.K, 1)}, L ${fmt(cu.L, 0)} m`, X(cu.s), Y(cu.z) + (cu.type === 'crest' ? -20 : 18)); } }
    g.strokeStyle = '#ffffffaa'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(ST.road.s), T); g.lineTo(X(ST.road.s), H - B); g.stroke();
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo + pad, (lo + hi) / 2, hi - pad]) g.fillText(z.toFixed(1), L0 - 4, Y(z)); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let s = 0; s <= A.L + 1e-6; s += niceStep(A.L)) g.fillText(RD.fmtSta(s), X(s), H - 5);
    const ve = ((H - T - B) / (hi - lo)) / ((W - L0 - R0) / A.L); g.textAlign = 'left'; g.fillStyle = '#e6efe9'; g.fillText(`Profile along the centreline · vertical ×${ve >= 10 ? ve.toFixed(0) : ve.toFixed(1)}`, L0, 11); legend(g, W, [['#b9c4bf', 'ground', true], ['#ffd98a', 'grade line'], ['#d9643c', 'cut'], ['#3f7fc4', 'fill']]);
  }
  function drawRoadSection(cv, c, h) {
    const res = c.res, A = res.A, P = c.P, s = ST.road.s, half = P.surfaceWidth / 2 + Math.max(RD.hingeOut(P, 1), RD.hingeOut(P, -1)) + (P.edge !== 'curb' && P.ditch !== false ? P.ditchDepth * P.ditchForeHV + P.ditchWidth : 0) + 8, rows = RD.sectionAt(res, s, half, Math.max(0.1, half / 120)), { g, W, H } = setupCanvas(cv, h), L0 = 42, R0 = 8, T = 16, B = 18;
    for (const r of rows) { r.src = SC.sample(E.G, E.source, r.x, r.z); r.des = SC.sample(E.G, E.display, r.x, r.z); }
    let lo = Infinity, hi = -Infinity; for (const r of rows) { lo = Math.min(lo, r.src, r.des); hi = Math.max(hi, r.src, r.des); } const pad = Math.max(0.2, (hi - lo) * 0.12); lo -= pad; hi += pad;
    const X = (o) => L0 + (half - o) / (2 * half) * (W - L0 - R0), Y = (z) => T + (hi - z) / (hi - lo) * (H - T - B);
    for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1], dd = (a.des + b.des) / 2 - (a.src + b.src) / 2; if (Math.abs(dd) < 0.01) continue; g.fillStyle = dd < 0 ? '#d9643c66' : '#3f7fc466'; g.fillRect(X(b.o), Y(Math.max(a.src, a.des)), X(a.o) - X(b.o) + 0.5, Math.abs(Y(a.des) - Y(a.src))); }
    const ZC = { road: '#ffd98a', shoulder: '#c9b48a', gutter: '#e6e2d8', curb: '#ffffff', boulevard: '#8fd27a', sidewalk: '#d8d4cc', ditch: '#7fd0ff', cut: '#d8f58a', fill: '#d8f58a' }; for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1]; g.strokeStyle = ZC[a.zone] || '#d8f58a'; g.lineWidth = a.zone === 'road' ? 3 : 2; g.beginPath(); g.moveTo(X(a.o), Y(a.des)); g.lineTo(X(b.o), Y(b.des)); g.stroke(); }
    g.beginPath(); rows.forEach((r, q) => (q ? g.lineTo(X(r.o), Y(r.src)) : g.moveTo(X(r.o), Y(r.src)))); g.strokeStyle = '#b9c4bf'; g.lineWidth = 1.1; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo + pad, (lo + hi) / 2, hi - pad]) g.fillText(z.toFixed(2), L0 - 4, Y(z)); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (const o of [half, half / 2, 0, -half / 2, -half]) g.fillText((o > 0 ? '+' : '') + o.toFixed(1), X(o), H - 5);
    const ve = ((H - T - B) / (hi - lo)) / ((W - L0 - R0) / (2 * half)); g.textAlign = 'left'; g.fillStyle = '#e6efe9'; g.fillText(`At ${RD.fmtSta(s)}, looking up-station: LEFT ← → RIGHT · vertical ×${ve >= 10 ? ve.toFixed(0) : ve.toFixed(1)}`, L0, 11); legend(g, W, [['#b9c4bf', 'source', true], ['#ffd98a', 'travelled way'], ['#c9b48a', 'shoulder'], ['#7fd0ff', 'ditch']]);
  }
  function drawXs() { const cv = panes.road.querySelector('.ds-xs'), c = cur('road'); if (!cv || !c || !c.res) return; drawRoadSection(cv, c, 130); }
  function drawHaul(cv, res) {
    const Q = res.q.haul, A = res.A, { g, W, H } = setupCanvas(cv, 170), L0 = 52, R0 = 8, T = 16, B = 18; let mx = 1, oMin = 0, oMax = 0; for (const b of Q) { mx = Math.max(mx, b.cutM3, b.fillM3); oMin = Math.min(oMin, b.ordinateM3); oMax = Math.max(oMax, b.ordinateM3); }
    const X = (s) => L0 + s / Math.max(1e-6, A.L) * (W - L0 - R0), mid = T + (H - T - B) / 2, Yb = (v) => (H - T - B) / 2 * v / mx, span = Math.max(1, oMax - oMin), Yo = (v) => T + (oMax - v) / span * (H - T - B);
    for (const b of Q) { g.fillStyle = '#d9643caa'; g.fillRect(X(b.s0) + 1, mid - Yb(b.cutM3), X(b.s1) - X(b.s0) - 2, Yb(b.cutM3)); g.fillStyle = '#3f7fc4aa'; g.fillRect(X(b.s0) + 1, mid, X(b.s1) - X(b.s0) - 2, Yb(b.fillM3)); }
    g.strokeStyle = '#ffffff44'; g.beginPath(); g.moveTo(L0, mid); g.lineTo(W - R0, mid); g.stroke();
    g.beginPath(); g.moveTo(X(0), Yo(0)); for (const b of Q) g.lineTo(X(b.s1), Yo(b.ordinateM3)); g.strokeStyle = '#ffd98a'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('+' + Math.round(oMax), L0 - 4, Yo(oMax)); g.fillText(Math.round(oMin), L0 - 4, Yo(oMin)); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let s = 0; s <= A.L + 1e-6; s += niceStep(A.L)) g.fillText(RD.fmtSta(s), X(s), H - 5);
    g.textAlign = 'left'; g.fillStyle = '#e6efe9'; g.fillText('Cut (up) and fill (down) per 20 m; mass-haul ordinate, m³ (line)', L0, 11);
  }
  function drawStage(cv, res) {
    const st = res.stage, { g, W, H } = setupCanvas(cv, 170), L0 = 46, R0 = 46, T = 16, B = 20; if (!st || st.length < 2) return; const lo = res.lowest, hi = st[st.length - 1].level, aMax = Math.max(1, ...st.map((q) => q.areaM2)), vMax = Math.max(1, ...st.map((q) => q.volumeM3));
    const Y = (z) => T + (hi - z) / Math.max(1e-6, hi - lo) * (H - T - B), Xa = (a) => L0 + a / aMax * (W - L0 - R0), Xv = (v) => L0 + v / vMax * (W - L0 - R0);
    const ln = (f, col) => { g.beginPath(); g.moveTo(L0, Y(lo)); for (const q of st) g.lineTo(f(q), Y(q.level)); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); };
    ln((q) => Xa(q.areaM2), '#7fd0ff'); ln((q) => Xv(q.volumeM3), '#d8f58a');
    for (const [z, col, lab] of [[res.level, '#3fa9ff', 'water ' + fmt(res.level, 2)], [res.spill, '#ff5ad0', 'spill ' + fmt(res.spill, 2)]]) { if (!isNum(z) || z > hi + 1e-6) continue; g.strokeStyle = col; g.setLineDash([5, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(L0, Y(z)); g.lineTo(W - R0, Y(z)); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.textAlign = 'left'; g.fillText(lab + ' m', L0 + 6, Y(z) - 4); }
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo, (lo + hi) / 2, hi]) g.fillText(z.toFixed(2), L0 - 4, Y(z)); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText(Math.round(aMax).toLocaleString() + ' m² · ' + Math.round(vMax).toLocaleString() + ' m³', W - R0 - 150, H - 5);
    g.fillStyle = '#e6efe9'; g.fillText('Stage (m) against water area and storage', L0, 11); legend(g, W, [['#7fd0ff', 'area'], ['#d8f58a', 'storage']]);
  }
  function drawWaterSection(cv, c) {
    const res = c.res, G = E.G; if (res.seed < 0) return; const sx = SC.xOf(G, res.seed % G.w), sz = SC.zOf(G, (res.seed / G.w) | 0), b = SC.bounds(c.op.pts), half = Math.max(b[2] - b[0], b[3] - b[1]) * 0.75 + 10, { g, W, H } = setupCanvas(cv, 170), L0 = 46, R0 = 8, T = 16, B = 18, rows = [];
    for (let o = -half; o <= half + 1e-9; o += half / 150) { const x = cl(sx + o, -S.width / 2, S.width / 2); rows.push({ o, src: SC.sample(G, E.source, x, sz), des: SC.sample(G, E.display, x, sz), wet: false }); }
    let lo = Infinity, hi = -Infinity; for (const r of rows) { lo = Math.min(lo, r.src, r.des); hi = Math.max(hi, r.src, r.des); } hi = Math.max(hi, res.level || hi); const pad = Math.max(0.2, (hi - lo) * 0.1); lo -= pad; hi += pad;
    const X = (o) => L0 + (o + half) / (2 * half) * (W - L0 - R0), Y = (z) => T + (hi - z) / (hi - lo) * (H - T - B);
    if (isNum(res.level)) for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], gx = cl(sx + a.o, -S.width / 2, S.width / 2), gi = Math.round((gx / S.width + 0.5) * (G.w - 1)), gj = Math.round((sz / S.depth + 0.5) * (G.h - 1)); if (!res.mask || !res.mask[gj * G.w + gi]) continue; g.fillStyle = '#3fa9ff77'; g.fillRect(X(a.o), Y(res.level), X(rows[q + 1].o) - X(a.o) + 0.5, Y(a.des) - Y(res.level)); }
    const ln = (k, col, w, dash) => { g.beginPath(); rows.forEach((r, q) => (q ? g.lineTo(X(r.o), Y(r[k])) : g.moveTo(X(r.o), Y(r[k])))); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    ln('src', '#b9c4bf', 1.1, [4, 3]); ln('des', '#d8f58a', 2);
    g.fillStyle = '#93a8a0'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const z of [lo + pad, (lo + hi) / 2, hi - pad]) g.fillText(z.toFixed(2), L0 - 4, Y(z)); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#e6efe9'; g.fillText('West → east through the deepest point', L0, 11); legend(g, W, [['#b9c4bf', 'source', true], ['#d8f58a', 'design'], ['#3fa9ff', 'water']]);
  }
  // PVIs dragged on the profile; a click picks the station; a double-click adds a PVI
  chart.addEventListener('pointerdown', (e) => { if (ST.active !== 'road' || ST.road.dock !== 'profile' || !geo) return; const c = cur('road'); if (!c || !c.res) return; const r = chart.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, V = c.res.A.vc;
    if (V && c.P.profile === 'controls') { const k = V.pvis.findIndex((p) => Math.hypot(geo.X(p.s) - x, geo.Y(p.z) - y) < 8); if (k >= 0) { if (e.button === 2) { if (k > 0 && k < V.pvis.length - 1) { const ctl = V.pvis.filter((q, i) => i !== k).map((q) => ({ s: q.s, z: q.z })); setTerrain('road', { controls: ctl }, true); } return; } drag = { k, ctl: V.pvis.map((q) => ({ s: q.s, z: q.z })) }; try { chart.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } return; } }
    ST.road.s = cl(geo.Sx(x), 0, c.res.A.L); drawDock(); drawXs(); EW.dirtyLines(); planRedraw(); });
  chart.addEventListener('pointermove', (e) => { if (!drag || !geo) return; const r = chart.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = cur('road'); if (!c) return; const p = drag.ctl[drag.k], n = drag.ctl.length;
    p.z = +geo.Zy(y).toFixed(3); if (drag.k > 0 && drag.k < n - 1) p.s = +cl(geo.Sx(x), drag.ctl[drag.k - 1].s + 1, drag.ctl[drag.k + 1].s - 1).toFixed(2); setTerrain('road', { controls: drag.ctl.map((q) => ({ ...q })) }); });
  chart.addEventListener('pointerup', () => { if (drag) { drag = null; EW.preview(); } });
  chart.addEventListener('dblclick', (e) => { if (ST.active !== 'road' || ST.road.dock !== 'profile' || !geo) return; const c = cur('road'); if (!c || !c.res) return; const r = chart.getBoundingClientRect(), s = cl(geo.Sx(e.clientX - r.left), 1, c.res.A.L - 1), z = +geo.Zy(e.clientY - r.top).toFixed(3);
    const ctl = c.P.profile === 'controls' && (c.P.controls || []).length >= 2 ? c.P.controls.map((q) => ({ ...q })) : toPVIs(c.res); ctl.push({ s: +s.toFixed(2), z }); ctl.sort((a, b) => a.s - b.s); setTerrain('road', { profile: 'controls', controls: ctl }, true); });
  chart.addEventListener('contextmenu', (e) => { if (ST.active === 'road') e.preventDefault(); });

  /* ================================================================ exports */
  const fname = (t, what, ext) => `ozone-${t}-${what}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  function download(fn, text, type) { const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = fn; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); showToast('Saved ' + fn); }
  const mPerDeg = (lat) => { const p = lat * Math.PI / 180; return { lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; };
  const toGeo = (p) => (S.georef ? EW.lonLat(p) : [+p[0].toFixed(3), +(-p[1]).toFixed(3)]);
  const csv = (rows) => rows.map((r) => r.map((v) => (v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : typeof v === 'number' ? +v.toFixed(4) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)).join(',')).join('\n') + '\n';
  function exportRoadGeo(c) { if (!c || !c.res) return; const r = c.res, A = r.A, P = c.P, poly = RD.polygons(r), base = { road: P.name, surface: P.surface, vdatum: EW.datum() }, f = [];
    f.push({ type: 'Feature', properties: { ...base, layer: 'centreline', length_m: +A.L.toFixed(2), surface_width_m: P.surfaceWidth, shoulder_m: P.edge === 'curb' ? null : P.shoulderWidth, edge: P.edge || 'shoulder', curb_height_m: P.edge === 'curb' ? P.curbHeight : null, grass_strip_m: P.edge === 'curb' ? P.boulevard : null, sidewalk_m: P.edge === 'curb' ? P.sidewalk : null, sidewalks: P.edge === 'curb' ? P.sidewalkSides : null, crossfall_pct: P.crossfallPct, cut_hv: P.cutHV, fill_hv: P.fillHV, ditch_depth_m: P.ditch !== false ? P.ditchDepth : null, profile: A.mode, max_grade_pct: +(r.maxGrade * 100).toFixed(2), design_speed_kmh: P.designSpeed, direction: 'stationing runs in vertex order' }, geometry: { type: 'LineString', coordinates: A.line.filter((p, i) => i % 2 === 0 || i === A.n - 1).map(toGeo) } });
    f.push({ type: 'Feature', properties: { ...base, layer: 'travelled way' }, geometry: { type: 'Polygon', coordinates: [poly.way.map(toGeo)] } }, { type: 'Feature', properties: { ...base, layer: 'roadway to the shoulder edge' }, geometry: { type: 'Polygon', coordinates: [poly.roadway.map(toGeo)] } });
    for (let s = 0; s <= A.L + 1e-6; s += 20) { const i = cl(Math.round(s / A.ds), 0, A.n - 1); f.push({ type: 'Feature', properties: { ...base, layer: 'station', station: RD.fmtSta(s), station_m: +s.toFixed(1), grade_elev_m: +A.zc[i].toFixed(3), ground_m: +A.gnd[i].toFixed(3) }, geometry: { type: 'Point', coordinates: toGeo([A.x[i], A.z[i]]) } }); }
    download(fname('road', 'alignment', 'geojson'), JSON.stringify({ type: 'FeatureCollection', features: f }), 'application/geo+json'); }
  function exportRoadProfile(c) { if (!c || !c.res) return; const rows = RD.profileRows(c.res, E.G, E.source, 2); download(fname('road', 'profile', 'csv'), csv([['station', 'station_m', 'x_m', 'y_north_m', ...(S.georef ? ['lon', 'lat'] : []), 'source_ground_m', 'existing_m', 'grade_line_m', 'grade_pct', 'cut_fill_m'], ...rows.map((r) => [r.sta, r.s, r.x, -r.z, ...(S.georef ? EW.lonLat([r.x, r.z]) : []), r.source, r.ground, r.design, r.gradePct, r.cutFill])]), 'text/csv'); }
  function exportRoadSections(c) { if (!c || !c.res) return; const A = c.res.A, P = c.P, half = P.surfaceWidth / 2 + Math.max(RD.hingeOut(P, 1), RD.hingeOut(P, -1)) + 12, out = [['station', 'station_m', 'offset_m_left_positive', 'x_m', 'y_north_m', ...(S.georef ? ['lon', 'lat'] : []), 'source_m', 'design_m', 'zone']];
    for (let s = 0; s <= A.L + 1e-6; s += 20) for (const r of RD.sectionAt(c.res, s, half, 0.5)) out.push([RD.fmtSta(s), s, r.o, r.x, -r.z, ...(S.georef ? EW.lonLat([r.x, r.z]) : []), SC.sample(E.G, E.source, r.x, r.z), SC.sample(E.G, E.display, r.x, r.z), r.zone]);
    download(fname('road', 'cross-sections', 'csv'), csv(out), 'text/csv'); }
  function exportHaul(c) { if (!c || !c.res) return; const q = c.res.q; download(fname('road', 'quantities', 'csv'), csv([['from', 'to', 'cut_m3', 'fill_m3', 'mass_haul_ordinate_m3'], ...q.haul.map((b) => [RD.fmtSta(b.s0), RD.fmtSta(b.s1), b.cutM3, b.fillM3, b.ordinateM3]), [], ['surfacing_m3', q.surfacingM3], ['shoulder_surfacing_m3', q.shoulderM3], ['base_m3', q.baseM3], ['note', q.note]]), 'text/csv'); }
  function exportShore(c) { if (!c || !c.res || !c.res.mask) return; const r = c.res, G = E.G, f = new Float32Array(G.w * G.h); for (const k of r.cells) f[k] = 1;
    const lines = typeof HRDEMHydro !== 'undefined' && HRDEMHydro.contourLines ? HRDEMHydro.contourLines(f, G.w, 0.5).map((l) => l.map((p) => [SC.xOf(G, 0) + p[0] * G.cx, SC.zOf(G, 0) + p[1] * G.cz])) : [];
    const base = { waterbody: c.P.name, level_m: +r.level.toFixed(3), spill_m: +r.spill.toFixed(3), area_m2: Math.round(r.area), storage_m3: Math.round(r.vol), vdatum: EW.datum() };
    download(fname('waterbody', 'shoreline', 'geojson'), JSON.stringify({ type: 'FeatureCollection', features: [...lines.filter((l) => l.length > 2).map((l) => ({ type: 'Feature', properties: { ...base, layer: 'shoreline at the level' }, geometry: { type: 'LineString', coordinates: l.map(toGeo) } })), { type: 'Feature', properties: { ...base, layer: 'outline drawn' }, geometry: { type: 'Polygon', coordinates: [c.op.pts.concat([c.op.pts[0]]).map(toGeo)] } }] }), 'application/geo+json'); }
  function exportStage(c) { if (!c || !c.res || !c.res.stage) return; download(fname('waterbody', 'stage-storage', 'csv'), csv([['level_m', 'area_m2', 'storage_m3'], ...c.res.stage.map((q) => [q.level, q.areaM2, q.volumeM3]), [], ['water_level_m', c.res.level], ['spill_m', c.res.spill], ['note', 'Storage to each level in the hollow connected to the lowest point; prism method on the surface grid. Not a water balance.']]), 'text/csv'); }

  /* ================================================================ open and close */
  function show(t, on) {
    const s = ST[t]; on = on == null ? !s.open : !!on; s.open = on; if (on) { const o = t === 'road' ? 'waterbody' : 'road'; if (ST[o].open) show(o, false); ST.active = t; EW.host(true); EW.fold(true); if (!cur(t)) { const d = designs(t); if (d.length) EW.select(d[d.length - 1].i); } }
    else { s.paint = false; if (ST.active === t) ST.active = null; EW.host(false); }   // Earthworks, if this studio opened it, closes with it
    if (OS) OS.showPane(t, on); else panes[t].hidden = !on; render(); EW.dirtyLines(); planRedraw(); if (window.TerrainStudioSync) TerrainStudioSync();
  }
  const api = (t) => ({ state: ST[t], show: (on) => show(t, on), toggle: () => show(t, !ST[t].open), paint: () => { show(t, true); ST[t].paint = !ST[t].paint; if (ST[t].paint) { EW.setTool(t); EW.fold(true); } render(); }, points: () => { show(t, true); EW.setTool(t); EW.fold(true); }, tab: (k) => { show(t, true); ST[t].tab = k; render(); }, dock: (k) => { show(t, true); ST[t].dockOn = true; ST[t].dock = k; render(); }, cur: () => cur(t), render });
  window.RoadStudio = { ...api('road'), station: (s) => { ST.road.s = s; render(); } }; window.WaterbodyStudio = api('waterbody');
  window.DesignStudios = { refreshDrawn };
  setTimeout(refreshDrawn, 1200);
})();
