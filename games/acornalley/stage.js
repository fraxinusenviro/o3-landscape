/* OZONE Terrain & Vegetation Engine — ACORN ALLEY'S STAGE: everything the game itself draws in the level, and the town round it.
 *
 *   OzoneAcornStage.open({ g0, g, den })    builds the town (town.js) and paints its houses; `close()` puts the level back as it was
 *   OzoneAcornStage.acorns(list, eaten)     which acorns there are; again when one has been eaten
 *   OzoneAcornStage.draw(proj, view, time, scene)   scene: { me, coons, dt, near (0 above … 1 on the street), fright, … }
 *   OzoneAcornStage.burst(kind, x, y, z, colour)     nut · gold · puff · catch
 *   OzoneAcornStage.map(canvas, scene)      the small map
 *
 * The squirrel and the raccoons are bodies (beastmodels.js) that trot, lit by the engine's own sun, sky and shadows. What stands between
 * them and the eye does not hide them: they show through it as a flat shape in their colour. Needs the explorer's globals. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof S !== 'undefined' && typeof gl !== 'undefined') (function () {
  'use strict';
  const T = window.OzoneAcornTown, BM = window.OzoneBeastModels; if (!T || !BM) return;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2, UNIT = 6;
  const St = { town: null, pieces: new Map(), was: null };
  let bed = null; // the ground as it was before it was sunk under the paving
  const ground = (x, z) => bed ? S.min + (sampleGrid(bed, x, z) - S.min) * S.ve : heightAt(clamp(x, -S.width / 2, S.width / 2), clamp(z, -S.depth / 2, S.depth / 2));
  const foot = (x, z) => { const h = St.town ? St.town.foot(x, z) : ground(x, z), w = typeof window.ozoneWaterDepth === 'function' ? window.ozoneWaterDepth(x, z) : 0; return w > 0 ? Math.max(h, ground(x, z) + w) : h; };

  /* ================================================================ the town: its pieces, made nearest first, and the level's own things put by */
  function open(o) {
    close();
    const buildings = LAYERS.buildings || [], plan = () => T.plan({ g0: o.g0, g: o.g, den: o.den, roads: (LAYERS.land && LAYERS.land.roads) || [], buildings, width: S.width, depth: S.depth, ground });
    St.was = { buildings, hyd: { wet: S.hyd.wet, boundary: S.hyd.boundary, model: S.hyd.model } }; St.town = plan();
    // The wet areas and modelled streams are an analysis laid over the ground: not what one sees on a street. A mapped stream goes under the streets it meets.
    Object.assign(S.hyd, { wet: false, boundary: false, model: false }); St.culvert = true; buildChannels(); bed = surfaceGrid(); St.town = plan(); S.carved = sunk(bed, St.town); S.ponded = null; createTerrainMesh(); buildChannelMeshes();
    if (buildings.length) { LAYERS.buildings = T.dress(buildings); rebuildBuildings(); }
    cars(); if (typeof SHADOW !== 'undefined') SHADOW.dirty = true;
  }
  /** The ground drawn while the town stands: 0.35 m lower under the paving, so that no part of its coarser mesh comes through. */
  function sunk(g, town) {
    const v = Float32Array.from(g.values), cx = S.width / (g.w - 1), cz = S.depth / (g.h - 1);
    for (let j = 0, k = 0; j < g.h; j++) for (let i = 0; i < g.w; i++, k++) if (town.off(i * cx - S.width / 2, j * cz - S.depth / 2) < T.WALK - 0.4) v[k] -= 0.35;
    return { values: v, w: g.w, h: g.h };
  }
  { const lines = window.channelLines; if (typeof lines === 'function') window.channelLines = function () { const L = lines(); return St.culvert && St.town ? L.flatMap((l) => splitWhere(l.pts, (p) => St.town.off(p[0], p[1]) < T.WALK + 1).filter((run) => run.length > 3).map((run) => ({ ...l, pts: run }))) : L; }; }
  /* The trees and the grass of a level that is opened to be played keep off the sidewalks too (app.js and groundcover.js ask onRoadAt as they plant). */
  { const was = window.onRoadAt; let of = null, off = null;
    window.onRoadAt = function (x, z, pad) {
      if (was && was(x, z, pad)) return true; const roads = document.body.dataset.play === 'acornalley' && LAYERS.land && LAYERS.land.roads; if (!Array.isArray(roads) || !roads.length) return false;
      if (of !== roads) { of = roads; const g0 = window.OzoneAcorn.buildGraph(roads, { width: S.width, depth: S.depth }); off = g0.edges.length ? T.plan({ g0, g: g0, roads, buildings: [], width: S.width, depth: S.depth, ground: () => 0, den: 0 }).off : () => 9; }
      return off(x, z) < Math.min(3.9, T.WALK + 0.5 + (pad || 0));
    }; }
  function close() {
    for (const m of St.pieces.values()) if (m.vao) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); } St.pieces.clear(); St.town = null; bits.length = 0;
    if (carDraw) for (const v of carDraw) { gl.deleteVertexArray(v.vao); gl.deleteBuffer(v.ib); } carDraw = null;
    if (!St.was) return; const w = St.was; St.was = null; Object.assign(S.hyd, w.hyd); St.culvert = false; bed = null; buildChannels(); createTerrainMesh(); buildChannelMeshes(); if (LAYERS.land) { LAYERS.buildings = w.buildings; rebuildBuildings(); }
  }
  /** What layers.js draws with the buildings: the pieces of the town near the camera. */
  window.ozoneLevelTown = function (cam, pass) {
    if (!St.town) return []; const out = [], want = [], t0 = performance.now(); let made = 0;
    for (const j of St.town.jobs) { const d = Math.hypot(j.x - cam.x, j.z - cam.z) - j.r; if (d < (j.road ? 420 : 260)) want.push([d, j]); } want.sort((a, b) => a[0] - b[0]);
    for (const [, j] of want) {
      let m = St.pieces.get(j.id);
      if (!m) { if (pass || (made && performance.now() - t0 > 8)) continue; made++; const v = j.make(); m = { count: v.indices.length, verts: v.verts, indices: v.indices, road: j.road }; St.pieces.set(j.id, m); if (!j.road && typeof SHADOW !== 'undefined') SHADOW.soft = true; }
      if (m.count) out.push(m);
    }
    return out;
  };

  /* ================================================================ programs */
  let ready = false; const P = {}; const U = (p, n) => gl.getUniformLocation(p, n);
  const LIT = `vec3 body(vec3 c,vec3 n,float gloss){vec3 L=normalize(uSunDir),V=normalize(uCamera-vWorld);float sh=sunShadow(vWorld+n*.12,.0015)*atSky(vWorld,L);
   c*=ozLight(n,max(dot(n,L),0.),sh,1.);float rim=pow(1.-max(dot(n,V),0.),3.);c+=rim*uFogColor*.22+gloss*uSunPower*sh*pow(max(dot(reflect(-V,n),L),0.),40.);return c;}`;
  function init() {
    if (ready) return; ready = true;
    P.beast = makeProgram(`#version 300 es
    layout(location=0) in vec3 aA;layout(location=1) in vec3 aNA;layout(location=2) in vec3 aB;layout(location=3) in vec3 aNB;layout(location=4) in vec3 aCol;layout(location=5) in vec3 aRest;
    uniform mat4 uProjection;uniform mat4 uView;uniform vec4 uAt;uniform vec4 uWay;uniform float uMix;uniform float uFat;out vec3 vWorld;out vec3 vNorm;out vec3 vCol;out vec3 vRest;
    void main(){vec3 n=normalize(mix(aNA,aNB,uMix)),p=mix(aA,aB,uMix)*uAt.w+n*uFat;p.y+=p.z*uWay.z+p.x*uWay.w;
     vWorld=uAt.xyz+vec3(p.x*uWay.y+p.z*uWay.x,p.y,-p.x*uWay.x+p.z*uWay.y);vNorm=vec3(n.x*uWay.y+n.z*uWay.x,n.y,-n.x*uWay.x+n.z*uWay.y);vCol=aCol;vRest=aRest;gl_Position=uProjection*uView*vec4(vWorld,1.);}`, `#version 300 es
    ${commonFrag}
    in vec3 vCol;in vec3 vRest;uniform vec4 uTint;uniform vec4 uLook;uniform float uScarf;${LIT}
    void main(){ // uTint: a colour and how far the fur takes it; uLook: x flat shape, y how solid, z self-lit
     if(uLook.x>.5){frag=vec4(uTint.rgb,uLook.y);return;}
     vec3 n=normalize(vNorm),c=vCol;float l=dot(c,vec3(.3,.55,.15));c=mix(c,uTint.rgb*(l*1.7+.03),uTint.a*smoothstep(.05,.2,l));
     if(uScarf>.5&&vRest.z>.15&&vRest.z<.2&&vRest.y>.14)c=uTint.rgb*(.85+.15*sin(vRest.y*150.));
     vec3 k=body(c,n,.05);k=mix(k,c*1.25+uTint.rgb*.2,uLook.z);frag=vec4(addFog(k),uLook.y);}`);
    P.nut = makeProgram(`#version 300 es
    layout(location=0) in vec3 aPos;layout(location=1) in vec3 aN;layout(location=2) in vec3 aC;layout(location=3) in vec4 iAt;layout(location=4) in float iGold;
    uniform mat4 uProjection;uniform mat4 uView;uniform float uTime;uniform float uBig;uniform vec3 uCam;out vec3 vWorld;out vec3 vNorm;out vec3 vCol;out float vGold;
    void main(){float a=uTime*(iGold>.5?1.9:1.1)+iAt.w,c=cos(a),s=sin(a),k=(iGold>.5?1.7:1.)*uBig*clamp(length(iAt.xyz-uCam)/60.,1.,1.9),t=.2;vec3 q=vec3(aPos.x,aPos.y*cos(t)-aPos.z*sin(t),aPos.y*sin(t)+aPos.z*cos(t)),m=vec3(aN.x,aN.y*cos(t)-aN.z*sin(t),aN.y*sin(t)+aN.z*cos(t));
     q=vec3(q.x*c-q.z*s,q.y,q.x*s+q.z*c);vNorm=vec3(m.x*c-m.z*s,m.y,m.x*s+m.z*c);vWorld=iAt.xyz+q*k+vec3(0.,.12*sin(uTime*2.4+iAt.w*3.)+(iGold>.5?.35:0.)+(k-1.)*.3,0.);vCol=aC;vGold=iGold;gl_Position=uProjection*uView*vec4(vWorld,1.);}`, `#version 300 es
    ${commonFrag}
    in vec3 vCol;in float vGold;uniform float uTime;${LIT}
    void main(){vec3 n=normalize(vNorm),c=vGold>.5?mix(vec3(1.,.72,.12),vec3(.85,.45,.05),step(vCol.r,.4)):vCol;vec3 k=body(c,n,vGold>.5?.9:.3);k=max(k,c*(vGold>.5?.95+.25*sin(uTime*4.):.62));frag=vec4(addFog(k),1.);}`);
    P.glow = makeProgram(`#version 300 es
    layout(location=0) in vec2 aQ;layout(location=1) in vec4 iAt;layout(location=2) in vec4 iCol;layout(location=3) in vec2 iKind;
    uniform mat4 uProjection;uniform mat4 uView;uniform vec3 uRight;uniform vec3 uUp;out vec2 vQ;out vec4 vC;out float vK;
    void main(){vQ=aQ;vC=iCol;vK=iKind.x;vec3 p=iAt.xyz;float s=iAt.w;
     if(iKind.x>1.5&&iKind.x<2.5){vec2 r=normalize(uRight.xz+1e-5);p+=vec3(r.x*aQ.x*s,(aQ.y*.5+.5)*iKind.y,r.y*aQ.x*s);} // a shaft of light, standing
     else if(iKind.x>.5&&iKind.x<1.5||iKind.x>2.5)p+=vec3(aQ.x*s,0.,aQ.y*s); // flat on the ground
     else p+=uRight*aQ.x*s+uUp*aQ.y*s;gl_Position=uProjection*uView*vec4(p,1.);if(iKind.x>.5&&iKind.x<1.5||iKind.x>2.5)gl_Position.z-=.0006*gl_Position.w;}`, `#version 300 es
    precision highp float;in vec2 vQ;in vec4 vC;in float vK;out vec4 frag;
    void main(){float r=length(vQ),a;if(vK>1.5&&vK<2.5)a=(1.-vQ.y)*.5*exp(-vQ.x*vQ.x*7.)*(1.-smoothstep(.7,1.,abs(vQ.x)));else if(vK>2.5)a=smoothstep(.72,.86,r)*(1.-smoothstep(.9,1.,r))+.18*(1.-smoothstep(.0,.9,r));else a=1.-smoothstep(.2,1.,r);frag=vec4(vC.rgb,vC.a*a);}`);
    P.car = makeProgram(`#version 300 es
    layout(location=0) in vec3 aPos;layout(location=1) in vec3 aUV;layout(location=2) in vec3 aN;layout(location=3) in float aPart;layout(location=4) in vec4 iAt;layout(location=5) in vec4 iWay;
    uniform mat4 uProjection;uniform mat4 uView;out vec3 vWorld;out vec3 vNorm;out vec3 vUV;out float vPart;flat out int vPaint;
    void main(){vec3 p=aPos;p.y+=p.x*iWay.z;vWorld=iAt.xyz+vec3(p.x*iWay.x-p.z*iWay.y,p.y,p.x*iWay.y+p.z*iWay.x);vNorm=vec3(aN.x*iWay.x-aN.z*iWay.y,aN.y,aN.x*iWay.y+aN.z*iWay.x);vUV=aUV;vPart=aPart;vPaint=int(iAt.w+.5);gl_Position=uProjection*uView*vec4(vWorld,1.);}`, `#version 300 es
    ${commonFrag}
    in vec3 vUV;in float vPart;flat in int vPaint;uniform highp sampler2DArray uCarT;${LIT}
    const vec3 PAINT[8]=vec3[8](vec3(.70,.71,.72),vec3(.06,.065,.07),vec3(.86,.86,.84),vec3(.62,.09,.07),vec3(.12,.25,.5),vec3(.35,.36,.37),vec3(.14,.32,.22),vec3(.72,.58,.32));
    void main(){vec3 n=normalize(vNorm),V=normalize(uCamera-vWorld),c;if(dot(n,V)<0.)n=-n;float g=.1;
     if(vPart<1.5){c=vUV;g=.9;}else{vec4 t=texture(uCarT,vUV);if(vPart>23.5&&vPart<24.5&&t.a<.45)discard;c=mix(t.rgb,PAINT[vPaint]*t.r*1.12,vPart>23.5&&vPart<24.5?0.:t.a);g=vPart<20.5?.5*t.a:.05;}
     vec3 k=body(c,n,g),r=reflect(-V,n);float f=.04+.55*pow(1.-max(dot(n,V),0.),4.);k=mix(k,mix(uFogColor*.45,uFogColor,smoothstep(-.1,.5,r.y)),f*min(1.,g*1.6));frag=vec4(addFog(k),1.);}`);
    for (const kind of ['squirrel', 'raccoon']) beasts[kind] = beast(kind);
    nut(); glowVao();
  }
  const buf = (data, target = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return b; };
  const attr = (loc, n, stride, off, div) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div ? 1 : 0); };

  /* ---- a body: it standing, and the moments of its trot, one after the other in one buffer; two of them are blended a frame */
  const beasts = {};
  function beast(kind) {
    const F = BM.frames(kind, 0), all = [F.stand]; for (let i = 0; i < F.STEPS; i++) all.push(F.walk(i)); const n = F.stand.verts.length / 13, v = new Float32Array(all.length * n * 6), fixed = new Float32Array(n * 6);
    all.forEach((m, k) => { for (let i = 0; i < n; i++) for (let q = 0; q < 6; q++) v[(k * n + i) * 6 + q] = m.verts[i * 13 + q]; }); for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { fixed[i * 6 + q] = F.stand.verts[i * 13 + 6 + q]; fixed[i * 6 + 3 + q] = F.stand.verts[i * 13 + q]; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = buf(v), fb = buf(fixed); attr(4, 3, 6, 0); attr(5, 3, 6, 3); buf(F.stand.indices, gl.ELEMENT_ARRAY_BUFFER); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const l of [0, 1, 2, 3]) gl.enableVertexAttribArray(l); gl.bindVertexArray(null); void fb;
    return { vao, vb, n, count: F.stand.indices.length, steps: F.STEPS };
  }
  /** phase: turns of the trot (null: standing). */
  function pose(b, phase) {
    let a = 0, c = 0, t = 0; if (phase != null) { const q = ((phase % 1) + 1) % 1 * b.steps, i = Math.floor(q); a = 1 + i % b.steps; c = 1 + (i + 1) % b.steps; t = q - i; }
    gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.vb); const at = (l, k, o) => gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, (k * b.n * 6 + o) * 4); at(0, a, 0); at(1, a, 3); at(2, c, 0); at(3, c, 3); gl.uniform1f(U(P.beast, 'uMix'), t);
  }

  /* ---- an acorn, turned */
  let nutV = null, nutI = null, nutN = 0, nutCount = 0;
  function nut() {
    const V = [], I = [], NUT = [0.72, 0.42, 0.15], TIP = [0.5, 0.27, 0.09], CAP = [0.34, 0.2, 0.09], turn = (rings, col, n = 14) => { const o = V.length / 9; rings.forEach(([r, y], k) => { const p = rings[Math.max(0, k - 1)], q = rings[Math.min(rings.length - 1, k + 1)], nr = q[1] - p[1], ny = -(q[0] - p[0]), l = Math.hypot(nr, ny) || 1; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), w = typeof col === 'function' ? col(k, i) : col; V.push(r * c, y, r * s, nr / l * c, ny / l, nr / l * s, ...w); } });
      for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) { const a = o + (k - 1) * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } };
    turn([[0.005, -0.46], [0.03, -0.42], [0.13, -0.34], [0.23, -0.2], [0.27, -0.04], [0.265, 0.08], [0.24, 0.14]], (k) => (k < 2 ? TIP : NUT));
    turn([[0.24, 0.05], [0.315, 0.06], [0.335, 0.12], [0.3, 0.22], [0.2, 0.3], [0.05, 0.335], [0.035, 0.36], [0.045, 0.47], [0.005, 0.475]], (k, i) => (k > 5 ? [0.25, 0.15, 0.07] : (k + i) % 2 ? CAP : CAP.map((v) => v * 1.35)));
    nutV = gl.createVertexArray(); gl.bindVertexArray(nutV); buf(new Float32Array(V)); attr(0, 3, 9, 0); attr(1, 3, 9, 3); attr(2, 3, 9, 6); nutI = buf(new Float32Array(5), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); attr(3, 4, 5, 0, 1); attr(4, 1, 5, 4, 1); buf(new Uint16Array(I), gl.ELEMENT_ARRAY_BUFFER); nutCount = I.length; gl.bindVertexArray(null);
  }
  let golds = [];
  function acorns(list, eaten) { init(); const a = []; golds = []; for (const p of list) if (!eaten[p.id]) { a.push(p.x, p.y, p.z, p.id * 0.7 % TAU, p.gold ? 1 : 0); if (p.gold) golds.push(p); } nutN = a.length / 5; gl.bindBuffer(gl.ARRAY_BUFFER, nutI); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW); }

  /* ---- light and dust: soft discs facing the eye (0), shade on the ground (1), a standing shaft (2), a ring on the ground (3) */
  let glowV = null, glowI = null; const bits = [], G = [];
  function glowVao() { glowV = gl.createVertexArray(); gl.bindVertexArray(glowV); buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); attr(0, 2, 2, 0); glowI = buf(new Float32Array(10), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); attr(1, 4, 10, 0, 1); attr(2, 4, 10, 4, 1); attr(3, 2, 10, 8, 1); gl.bindVertexArray(null); }
  const glow = (x, y, z, s, c, a, kind = 0, h = 0) => G.push(x, y, z, s, c[0], c[1], c[2], a, kind, h);
  function flush(view, add) { const n = G.length / 10; if (!n) return; gl.useProgram(P.glow); gl.uniform3f(U(P.glow, 'uRight'), view[0], view[4], view[8]); gl.uniform3f(U(P.glow, 'uUp'), view[1], view[5], view[9]); gl.blendFunc(gl.SRC_ALPHA, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(glowV); gl.bindBuffer(gl.ARRAY_BUFFER, glowI); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(G), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); G.length = 0; }
  const rnd = (a, b) => a + Math.random() * (b - a), KINDS = { nut: { n: 6, v: 3.2, up: 3.4, s: [0.05, 0.13], life: 0.5, g: 11, c: [[0.95, 0.68, 0.3], [0.7, 0.4, 0.15]] }, gold: { n: 34, v: 7, up: 8, s: [0.1, 0.26], life: 1.1, g: 9, add: true, c: [[1, 0.85, 0.3], [1, 0.62, 0.1]] }, puff: { n: 1, v: 0.5, up: 0.7, s: [0.16, 0.3], life: 0.55, g: -0.6, grow: 1.6, a: 0.28, c: [[0.75, 0.7, 0.62]] }, catch: { n: 26, v: 6, up: 6, s: [0.1, 0.24], life: 0.8, g: 8, add: true } };
  function burst(kind, x, y, z, colour) { const K = KINDS[kind]; for (let i = 0; i < K.n && bits.length < 260; i++) { const a = rnd(0, TAU), v = rnd(0.3, 1) * K.v, c = colour || K.c[Math.floor(Math.random() * K.c.length)]; bits.push({ x, y, z, vx: Math.cos(a) * v, vy: rnd(0.4, 1) * K.up, vz: Math.sin(a) * v, s: rnd(...K.s), c, t: 0, life: K.life * rnd(0.7, 1.2), K }); } }

  /* ---- the parked cars (carpack.js: the city's own, read once) */
  let pack = null, carDraw = null;
  function cars() {
    if (!window.OzoneCars || pack) return; const make = (verts, index) => ({ vb: buf(verts), index, count: index.length }); gl.bindVertexArray(null); pack = OzoneCars.load(gl, make);
  }
  function carBatches() {
    const by = new Map(); for (const c of St.town.cars) { if (!by.has(c.model)) by.set(c.model, []); const m = pack.cars[c.model % pack.cars.length], L = m.length / 2, y0 = foot(c.x - c.h[0] * L, c.z - c.h[1] * L), y1 = foot(c.x + c.h[0] * L, c.z + c.h[1] * L); by.get(c.model).push(c.x, (y0 + y1) / 2, c.z, c.paint, c.h[0], c.h[1], (y1 - y0) / (2 * L), 0); }
    carDraw = []; for (const [model, a] of by) { const l = pack.cars[model % pack.cars.length].lods[1], vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, l.vb); attr(0, 3, 13, 0); attr(1, 3, 13, 3); attr(2, 3, 13, 6); attr(3, 1, 13, 9); const ib = buf(new Float32Array(a)); attr(4, 4, 8, 0, 1); attr(5, 4, 8, 4, 1); if (!l.eb) l.eb = buf(l.index, gl.ELEMENT_ARRAY_BUFFER); else gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.eb); carDraw.push({ vao, ib, count: l.count, n: a.length / 8 }); } gl.bindVertexArray(null);
  }

  /* ================================================================ a frame of it */
  const SCARED = [0.25, 0.42, 1], PALE = [1, 1, 1], GHOST = [0.75, 0.88, 1], LAMP = [1, 0.74, 0.42], WARM = [1, 0.72, 0.2];
  function draw(proj, view, time, Q) {
    init(); const was = { blend: gl.isEnabled(gl.BLEND), cull: gl.isEnabled(gl.CULL_FACE), depth: gl.isEnabled(gl.DEPTH_TEST) }, near = Q.near, big = 1 + 1.5 * (1 - near), me = Q.me; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // cars
    if (pack && pack.on && St.town) { if (!carDraw) carBatches(); commonUniforms(P.car, proj, view, time); gl.activeTexture(gl.TEXTURE23); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pack.tex); gl.uniform1i(U(P.car, 'uCarT'), 23); gl.activeTexture(gl.TEXTURE0); for (const c of carDraw) { gl.bindVertexArray(c.vao); gl.drawElementsInstanced(gl.TRIANGLES, c.count, gl.UNSIGNED_SHORT, 0, c.n); } }
    // acorns
    commonUniforms(P.nut, proj, view, time); gl.uniform1f(U(P.nut, 'uTime'), time); gl.uniform1f(U(P.nut, 'uBig'), 1 + 0.9 * (1 - near)); gl.uniform3f(U(P.nut, 'uCam'), S.camera.x, S.camera.y, S.camera.z); gl.bindVertexArray(nutV); if (nutN) gl.drawElementsInstanced(gl.TRIANGLES, nutCount, gl.UNSIGNED_SHORT, 0, nutN);
    // the bodies, and their shapes through whatever hides them
    const all = []; if (!me.hidden) all.push({ b: beasts.squirrel, k: UNIT * 0.6 * big, o: me, tint: [0.98, 0.52, 0.18], mix: 0, scarf: 0, solid: 1, lit: 0.12, show: 0.5 });
    for (const c of Q.coons) { if (c.hidden) continue; const blink = c.scared && Q.ending && Math.sin(time * 14) > 0; all.push(c.mode === 'home' ? { b: beasts.raccoon, k: UNIT * 0.36 * big, o: c, tint: GHOST, mix: 0.9, scarf: 0, solid: 0.42, lit: 0.8, show: 0 } : { b: beasts.raccoon, k: UNIT * (c.scared ? 0.42 : 0.5) * big, o: c, tint: blink ? PALE : c.scared ? SCARED : c.def.color, mix: c.scared ? 0.92 : 0.36, scarf: c.scared ? 0 : 1, solid: 1, lit: c.scared ? 0.45 : 0.18, show: 0.55 }); }
    commonUniforms(P.beast, proj, view, time); const B = P.beast, put = (a, flat) => {
      const o = a.o, h = o.face || [0, 1], step = o.phase != null ? Math.abs(Math.sin(o.phase * TAU)) * 0.05 * a.k : Math.sin(time * 3) * 0.012 * a.k; pose(a.b, o.phase); gl.uniform4f(U(B, 'uAt'), o.x, (o.y != null ? o.y : foot(o.x, o.z)) + step + (o.lift || 0), o.z, a.k); gl.uniform4f(U(B, 'uWay'), h[0], h[1], clamp(o.rise || 0, -0.6, 0.6), clamp(o.lean || 0, -0.4, 0.4));
      gl.uniform1f(U(B, 'uFat'), flat && near < 0.5 ? 0.05 * big : 0); gl.uniform4f(U(B, 'uTint'), a.tint[0], a.tint[1], a.tint[2], a.mix); gl.uniform4f(U(B, 'uLook'), flat ? 1 : 0, flat ? a.show : a.solid, a.lit, 0); gl.uniform1f(U(B, 'uScarf'), a.scarf); gl.drawElements(gl.TRIANGLES, a.b.count, gl.UNSIGNED_INT, 0); };
    gl.enable(gl.CULL_FACE); gl.frontFace(gl.CW); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.depthFunc(gl.GREATER); for (const a of all) if (a.show) put(a, true);
    gl.depthFunc(gl.LEQUAL); gl.depthMask(true); for (const a of all) put(a, false); gl.frontFace(gl.CCW); gl.disable(gl.CULL_FACE); gl.depthMask(false);
    // shade under them, and a ring in a raccoon's colour
    gl.useProgram(P.glow); gl.uniformMatrix4fv(U(P.glow, 'uProjection'), false, proj); gl.uniformMatrix4fv(U(P.glow, 'uView'), false, view);
    for (const a of all) { const o = a.o, y = (o.y != null ? o.y : foot(o.x, o.z)) + 0.05; if (a.solid === 1) glow(o.x, y, o.z, a.k * 0.42, [0, 0, 0], 0.5, 1); if (o.def && a.solid === 1) glow(o.x, y + 0.02, o.z, a.k * 0.55, a.tint, 0.75, 3); if (o === me) glow(o.x, y + 0.02, o.z, a.k * 0.62, [1, 0.86, 0.4], 0.55 * (1 - near), 3); }
    flush(view, false);
    const dt = Q.dt, eye = (b) => clamp((Math.hypot(b.x - S.camera.x, b.y - S.camera.y, b.z - S.camera.z) - 3) / 5, 0, 1); // none in one's face
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.vy -= b.K.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.K.add) continue; const k = b.t / b.life; glow(b.x, b.y, b.z, b.s * (1 + (b.K.grow || 0) * k) * big, b.c, (1 - k) * (b.K.a || 0.95) * eye(b)); } flush(view, false);
    for (const b of bits) if (b.K.add) glow(b.x, b.y, b.z, b.s * big * (1 - 0.5 * b.t / b.life), b.c, (1 - b.t / b.life) * eye(b));
    for (const p of golds) { const w = 0.75 + 0.25 * Math.sin(time * 3 + p.id); glow(p.x, p.y - 0.8, p.z, 0.9 * big, WARM, 0.42 * w, 2, 16); glow(p.x, p.y + 0.3, p.z, 1.7 * big, WARM, 0.32 * w); glow(p.x, foot(p.x, p.z) + 0.07, p.z, 1.5 * big, WARM, 0.5 * w, 3); }
    // the street lamps, once the sun is low: each a halo, a shaft and a pool on the road
    const low = window.OzoneAtmosphere ? OzoneAtmosphere.sunDir(S.hour)[1] : Math.sin((S.hour - 6) / 14 * Math.PI), dusk = clamp((0.14 - low) / 0.16, 0, 1); if (dusk > 0 && St.town) for (const l of St.town.lamps) { const d = Math.hypot(l.x - S.camera.x, l.z - S.camera.z); if (d > 260) continue; const g = foot(l.x, l.z); glow(l.x, l.y, l.z, 0.9 + d * 0.004, LAMP, 0.85 * dusk); glow(l.x, g, l.z, 2.6, LAMP, 0.16 * dusk, 2, l.y - g); glow(l.x, g + 0.27, l.z, 6.5, LAMP, 0.3 * dusk, 1); }
    if (Q.den) { const y = foot(Q.den.x, Q.den.z); glow(Q.den.x, y + 0.08, Q.den.z, 2.6, [0.62, 0.35, 1], 0.5 + 0.2 * Math.sin(time * 2), 3); }
    flush(view, true);
    gl.bindVertexArray(null); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); (was.depth ? gl.enable : gl.disable).call(gl, gl.DEPTH_TEST); (was.blend ? gl.enable : gl.disable).call(gl, gl.BLEND); (was.cull ? gl.enable : gl.disable).call(gl, gl.CULL_FACE);
  }

  /* ================================================================ the small map: the maze round the squirrel, the way it looks upward */
  function map(cv, Q) {
    const px = Math.round((cv.clientWidth || 150) * Math.min(2, window.devicePixelRatio || 1)); if (cv.width !== px) cv.width = cv.height = px; const x = cv.getContext('2d'), R = px / 2, k = R / Q.reach, c = Math.cos(Q.yaw), s = Math.sin(Q.yaw), at = (X, Z) => { const dx = X - Q.me.x, dz = Z - Q.me.z; return [R + (dx * c - dz * s) * k, R + (dx * s + dz * c) * k]; };
    x.clearRect(0, 0, px, px); x.save(); x.beginPath(); x.arc(R, R, R - 1, 0, TAU); x.clip(); x.fillStyle = 'rgba(18,24,18,.82)'; x.fillRect(0, 0, px, px); x.lineCap = x.lineJoin = 'round';
    const near = Q.reach * 1.5; for (const [w, col] of [[9, '#0c0f0c'], [6.4, '#6d6a62']]) { x.strokeStyle = col; x.lineWidth = Math.max(w * k, w > 7 ? px / 26 : px / 38); x.beginPath(); for (const e of Q.g.edges) { let on = false; for (let i = 0, last = e.pts.length - 1; i <= last; i = i < last ? Math.min(last, i + 3) : last + 1) { const p = e.pts[i]; if (Math.abs(p[0] - Q.me.x) > near || Math.abs(p[1] - Q.me.z) > near) { on = false; continue; } const q = at(p[0], p[1]); if (on) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); on = true; } } x.stroke(); }
    const dot = Math.max(1.6, px / 90); x.fillStyle = '#ffcf6b'; for (const p of Q.acorns) { if (Q.eaten[p.id] || Math.abs(p.x - Q.me.x) > near || Math.abs(p.z - Q.me.z) > near) continue; const q = at(p.x, p.z); if (p.gold) { x.beginPath(); x.arc(q[0], q[1], dot * 2.6, 0, TAU); x.fill(); } else x.fillRect(q[0] - dot / 2, q[1] - dot / 2, dot, dot); }
    const rim = (X, Z) => { const q = at(X, Z), dx = q[0] - R, dy = q[1] - R, l = Math.hypot(dx, dy), m = R - px / 16; return l > m ? [R + dx / l * m, R + dy / l * m, true] : [q[0], q[1], false]; };
    { const q = rim(Q.den.x, Q.den.z); if (!q[2]) { x.strokeStyle = '#b08cff'; x.lineWidth = px / 70; x.strokeRect(q[0] - px / 34, q[1] - px / 34, px / 17, px / 17); } }
    for (const m of Q.coons) { const q = rim(m.x, m.z); x.beginPath(); x.arc(q[0], q[1], px / (q[2] ? 34 : 24), 0, TAU); x.fillStyle = m.mode === 'home' ? '#dfeaff' : m.scared ? '#5a7dff' : `rgb(${m.def.color.map((v) => Math.round(v * 255)).join()})`; x.fill(); x.lineWidth = px / 90; x.strokeStyle = '#111'; x.stroke(); }
    x.translate(R, R); { const f = Q.me.face || [0, -1], a = Math.atan2(f[0] * c - f[1] * s, -(f[0] * s + f[1] * c)); x.rotate(a); } x.beginPath(); x.moveTo(0, -px / 17); x.lineTo(px / 24, px / 22); x.lineTo(0, px / 40); x.lineTo(-px / 24, px / 22); x.closePath(); x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#3a1806'; x.lineWidth = px / 90; x.stroke(); x.restore();
    x.beginPath(); x.arc(R, R, R - px / 90, 0, TAU); x.lineWidth = px / 60; x.strokeStyle = Q.fright ? '#5a7dff' : 'rgba(255,211,90,.85)'; x.stroke();
  }
  window.OzoneAcornStage = { open, close, acorns, draw, burst, map, foot, ground, state: St, inside: (x, z) => !!St.town && St.town.inside(x, z), nameAt: (x, z) => (St.town ? St.town.nameAt(x, z) : '') };
})();
