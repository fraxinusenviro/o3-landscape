/* OZONE — tyre tracks (2.2). Every wheeled vehicle, on an island, in a city, on a planet or in the Studio, leaves its tracks
 * where it drives off the pavement: pressed grass, ruts in soil and mud, a tread print in sand, a scuffed line in gravel.
 *
 *   trail()               the tracks themselves, as numbers only (no drawing; the tests drive it): a ring of short ribbon pieces
 *                         laid on the ground behind each wheel, the oldest fading as new ones take their place, and a field, a
 *                         small map of the ground round the viewer saying where it has been driven over (the grass lies down
 *                         there, and a second pass over a track darkens it less than the first).
 *   lay(T, car)           one frame of a vehicle: where its wheels are now.
 *   kindOf(biome)         what the ground takes a print like: [kind, how deeply 0…1].
 *   painter(gl)           draws a trail over the ground just drawn: it multiplies the picture, so a track is lit, shaded and
 *                         hazed as the ground it is in.
 *   FIELD, setField()     the field for a grass shader (naturekit.js, grass.js).
 *
 * Positions are metres in the environment's own frame, planar or on a sphere: nothing here knows which way is up. */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneTracks = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PIECES = 6000, FLOATS = 10, STEP = 0.3, FIELD_N = 512, CELL = 0.2, SPAN = FIELD_N * CELL, LAG = 4, WIDE = 1.4;
  const KIND = { grass: 0, soil: 1, mud: 2, gravel: 3, sand: 4, snow: 5 };
  /** The print a biome's ground takes: [kind, depth 0…1]. Bare rock takes next to none. */
  function kindOf(b) {
    b = b || '';
    if (b === 'gravel road') return [KIND.gravel, 0.55];
    if (/ice|snow|glacier|alpine/.test(b)) return [KIND.snow, 0.9];
    if (/^(outcrop|wavecut|lichen|cobblebeach)$|rock|volcanic|glass/.test(b)) return [KIND.gravel, 0.3];
    if (/^(gravelbeach|reg|barren)$|scree|badlands/.test(b)) return [KIND.gravel, 0.8];
    if (/bog|fen|marsh|swamp|mudflat|sedgemeadow|floodplain|mangrove/.test(b)) return [KIND.mud, 1];
    if (/beach|dune|desert|erg|cactus/.test(b)) return [KIND.sand, 0.95];
    if (/meadow|wildflower|pasture|regen|tundra|grass|hay|corn|grain|orchard|vineyard|savanna|steppe|prairie/.test(b)) return [KIND.grass, 0.95];
    return [KIND.soil, 0.9];
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  function trail(pieces) {
    const max = pieces || PIECES;
    return { max, data: new Float32Array(max * 4 * FLOATS), head: 0, count: 0, laid: 0, dirty: [], origin: null, wheels: [],
      field: { n: FIELD_N, span: SPAN, data: new Uint8Array(FIELD_N * FIELD_N), at: null, X: [1, 0, 0], Z: [0, 0, 1], rows: null } };
  }
  function clear(T) { T.head = T.count = T.laid = 0; T.dirty = []; T.origin = null; T.wheels = []; T.field.data.fill(0); T.field.at = null; T.field.rows = [0, FIELD_N]; }

  /* ------------------------------------------------------------------------------------------------ the field */
  function fieldAt(T, p) {
    const F = T.field; if (!F.at) return 0; const q = sub(p, F.at), i = Math.floor(dot(q, F.X) / CELL + FIELD_N / 2), j = Math.floor(dot(q, F.Z) / CELL + FIELD_N / 2);
    return i < 0 || j < 0 || i >= FIELD_N || j >= FIELD_N ? 0 : F.data[j * FIELD_N + i] / 255;
  }
  function stamp(T, p, half, k) {
    const F = T.field; if (!F.at || k <= 0) return; const q = sub(p, F.at), x = dot(q, F.X) / CELL + FIELD_N / 2, z = dot(q, F.Z) / CELL + FIELD_N / 2, r = half / CELL + 0.5;
    if (x < -r || z < -r || x > FIELD_N + r || z > FIELD_N + r) return;
    const j0 = Math.max(0, Math.floor(z - r)), j1 = Math.min(FIELD_N - 1, Math.floor(z + r));
    for (let j = j0; j <= j1; j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(FIELD_N - 1, Math.floor(x + r)); i++) {
      const v = 255 * k * Math.min(1, Math.max(0, r + 0.4 - Math.hypot(i + 0.5 - x, j + 0.5 - z))), o = j * FIELD_N + i; if (v > F.data[o]) F.data[o] = v; }
    if (j1 >= j0) F.rows = F.rows ? [Math.min(F.rows[0], j0), Math.max(F.rows[1], j1 + 1)] : [j0, j1 + 1];
  }
  /** Mark a whole piece, end to end: at speed a wheel covers more than its own width in a frame. */
  function press(T, a, b, half, k) { if (k <= 0) return; const n = Math.max(1, Math.ceil(len(sub(b, a)) / CELL)); for (let i = 0; i <= n; i++) stamp(T, mix(a, b, i / n), half, k); }
  /** Keep the field round the viewer: `X` and `Z` are two level directions there (a planet's change as you go round it). */
  function focus(T, p, X, Z) {
    const F = T.field; if (F.at && len(sub(p, F.at)) < SPAN * 0.25) return false;
    F.at = p.slice(); F.X = X || [1, 0, 0]; F.Z = Z || [0, 0, 1]; F.data.fill(0); F.rows = [0, FIELD_N];
    // The pieces in reach, laid down again.
    const D = T.data, O = T.origin; if (O) for (let q = 0; q < T.count; q++) { const o = q * 4 * FLOATS + 2 * FLOATS, k = D[o + 8]; if (k <= 0) continue;
      const c = (e) => [0, 1, 2].map((i) => (D[e + i] + D[e + FLOATS + i]) / 2 + O[i]), a = c(o - 2 * FLOATS), b = c(o), q0 = sub(b, F.at);
      if (Math.abs(dot(q0, F.X)) < SPAN / 2 + 1 && Math.abs(dot(q0, F.Z)) < SPAN / 2 + 1) press(T, a, b, Math.hypot(D[o + 3], D[o + 4], D[o + 5]), k); }
    return true;
  }

  /* ------------------------------------------------------------------------------------------------ the ribbons */
  // A piece is four corners, each: position from the origin (3), the tyre's half width as a vector to its right (3), then
  // across it (−WIDE … WIDE, in half widths), along it (m), how deep, and the ground's kind.
  function piece(T, a, b) {
    if (!T.origin) T.origin = a.p.slice();
    if (len(sub(b.p, T.origin)) > 2000) { const s = sub(b.p, T.origin); for (let i = 0; i < T.count * 4 * FLOATS; i += FLOATS) for (let q = 0; q < 3; q++) T.data[i + q] -= s[q]; T.origin = b.p.slice(); T.dirty = [[0, T.count]]; }
    const O = T.origin, D = T.data; let o = T.head * 4 * FLOATS;
    for (const e of [a, b]) for (const l of [e.l, e.r]) { D[o++] = l[0] - O[0]; D[o++] = l[1] - O[1]; D[o++] = l[2] - O[2]; D[o++] = e.s[0]; D[o++] = e.s[1]; D[o++] = e.s[2]; D[o++] = l === e.l ? -WIDE : WIDE; D[o++] = e.v; D[o++] = e.k; D[o++] = b.kind; }
    const last = T.dirty[T.dirty.length - 1]; if (last && last[1] === T.head) last[1]++; else T.dirty.push([T.head, T.head + 1]);
    T.head = (T.head + 1) % T.max; T.count = Math.min(T.max, T.count + 1); T.laid++;
  }
  /** One frame of a vehicle. car: { WB, TR, WW (the tyre's width), steer (rad), slip (m/s sideways), grounded, at(right, ahead) }.
   *  at() gives the ground under a point of the car, `right` and `ahead` metres from its middle: { p: [x, y, z], kind, k },
   *  with k 0 where nothing is left (pavement, deck, water). The rear wheels follow the front ones on a straight, so the front
   *  ones leave tracks of their own only in a turn or a slide. */
  function lay(T, car) {
    const half = (car.WW || 0.28) / 2, own = Math.abs(Math.tan(car.steer || 0)) * car.WB / 2 > half * 0.6 || Math.abs(car.slip || 0) > 0.6; let n = 0;
    for (let i = 0; i < 4; i++) {
      const sd = i % 2 ? 1 : -1, end = i < 2 ? -1 : 1, W = T.wheels[i] || (T.wheels[i] = { last: null, v: 0, late: [] });
      if (car.grounded === false || end > 0 && !own) { W.last = null; continue; }
      const x = sd * car.TR / 2, z = end * car.WB / 2, g = car.at(x, z); if (W.last) { const d = len(sub(g.p, W.last.p)); if (d < STEP) continue; if (d > 6) W.last = null; }
      const L = car.at(x - half * WIDE, z).p, R = car.at(x + half * WIDE, z).p, s = mix([0, 0, 0], sub(R, L), 0.5 / WIDE);
      // Ground already driven over takes less: it is pressed as far as it goes.
      const e = { p: g.p, l: L, r: R, s, v: W.v, kind: g.kind || 0, k: (g.k || 0) * (1 - 0.7 * fieldAt(T, g.p)) };
      if (W.last) {
        const a = W.last, d = len(sub(e.p, a.p)), m = car.drop ? Math.max(1, Math.ceil(d / 0.6)) : 1; e.v = W.v + d; W.v = e.v;
        if (a.k > 0.02 || e.k > 0.02) { let prev = a; // over a long step the ribbon is laid in shorter pieces, each on the ground
          for (let q = 1; q <= m; q++) { const t = q / m, c = q === m ? e : { p: car.drop(mix(a.p, e.p, t)), l: car.drop(mix(a.l, e.l, t)), r: car.drop(mix(a.r, e.r, t)), s: mix(a.s, e.s, t), v: a.v + d * t, kind: e.kind, k: a.k + (e.k - a.k) * t }; piece(T, prev, c); n++; W.late.push([prev.p, c.p, half, c.k > 0.02 ? Math.max(c.k, g.k || 0) : 0]); prev = c; } }
        else W.late.push(null);
        // The field is marked a little behind the wheel, so a wheel does not find its own fresh track under it.
        while (W.late.length > LAG) { const q = W.late.shift(); if (q) press(T, ...q); }
      }
      W.last = e;
    }
    return n;
  }
  /** The vehicle has left the ground, been moved, or changed: the next track starts afresh. */
  function lift(T) { for (const W of T.wheels) if (W) { W.last = null; while (W.late.length) { const q = W.late.shift(); if (q) press(T, ...q); } } }

  /* ------------------------------------------------------------------------------------------------ drawing */
  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aSide;layout(location=2) in vec4 aUV;
uniform mat4 uVP;uniform vec3 uOff,uEye,uRing;out vec3 vRel,vSide;out vec2 vUV;out float vK;flat out int vKind;
void main(){vRel=aPos+uOff-uEye;vSide=normalize(aSide);vUV=aUV.xy;float d=length(vRel);
  float age=mod(uRing.x-1.-float(gl_VertexID/4)+uRing.y,uRing.y)/uRing.y; // 0 the piece just laid, 1 the next to go
  vK=aUV.z*(1.-smoothstep(.82,.99,age))*(1.-smoothstep(130.,260.,d));vKind=int(aUV.w+.5);
  // Drawn a little toward the eye, more the farther off: over the ground as it is drawn there, coarser than here.
  gl_Position=uVP*vec4(uEye+vRel*(1.-min(.045,(.03+.004*d+.0005*d*d)/max(d,.5))),1.);}`;
  const FS = `#version 300 es
precision highp float;
in vec3 vRel,vSide;in vec2 vUV;in float vK;flat in int vKind;uniform vec3 uSun;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
const vec3 PRESS[6]=vec3[6](vec3(.71,.66,.52),vec3(.64,.59,.54),vec3(.50,.47,.43),vec3(.77,.76,.74),vec3(.79,.75,.71),vec3(.80,.86,.95));
const vec4 DEEP[6]=vec4[6](vec4(.10,.12,.0,.5),vec4(.24,.30,.07,.3),vec4(.32,.42,.10,.25),vec4(.10,.18,.10,.55),vec4(.24,.38,.13,.22),vec4(.20,.32,.05,.2)); // tread, rut, berm, ragged edge
void main(){int q=clamp(vKind,0,5);vec4 D=DEEP[q];float u=vUV.x,a=abs(u),fv=fwidth(vUV.y),fu=fwidth(u);
  float n=ns(vec2(vUV.y*7.,u*2.3+float(q)*9.)),fine=ns(vec2(vUV.y*31.,u*9.)),near=1.-smoothstep(.02,.07,fv);
  float body=1.-smoothstep(.9-fu*.6,1.02+fu*.6,a+(n-.5)*D.w);
  float berm=smoothstep(.92,1.08,a)*(1.-smoothstep(1.16,1.38,a+(n-.5)*.2));
  float t=vUV.y/.14+a*.9,lug=smoothstep(.24,.34,abs(fract(t)-.5))*(1.-smoothstep(.86,.95,a))*smoothstep(.06,.16,a);
  // The rut's walls and the berm beside it catch the sun or stand in shade by which way they face.
  float lee=dot(vSide,uSun)*sign(u),inner=smoothstep(.6,.88,a)*(1.-smoothstep(1.02,1.12,a)),outer=smoothstep(1.14,1.22,a)*(1.-smoothstep(1.28,1.4,a));
  float relief=(outer-inner)*lee*D.y*(1.-smoothstep(.25,.9,fu));
  vec3 c=mix(vec3(1.),PRESS[q]*(1.+D.x*near*(lug-.4)+(fine-.5)*.16*near),body)*(1.+D.z*berm*near+relief);
  o=vec4(mix(vec3(1.),c,clamp(vK,0.,1.))*.5,1.);}`;
  function painter(gl) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    const U = {}; for (const k of ['uVP', 'uOff', 'uEye', 'uRing', 'uSun']) U[k] = gl.getUniformLocation(p, k);
    let vao = null, vb = null, ib = null, size = 0;
    function room(T) {
      if (size === T.max) return; size = T.max; vao = vao || gl.createVertexArray(); vb = vb || gl.createBuffer(); ib = ib || gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, T.data.byteLength, gl.DYNAMIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([i, n, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, off); });
      const ix = new Uint16Array(T.max * 6); for (let q = 0; q < T.max; q++) ix.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2], q * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); T.dirty = [[0, T.count]];
    }
    /** Draw over the ground: VP takes positions less `from` to the screen; sun the way to it, times how strong it is 0…1; off where
     *  the eye is from `from` (nowhere else, as a rule). */
    function draw(T, VP, from, sun, off) {
      if (!T.count) return false; room(T); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      for (const [a, b] of T.dirty) if (b > a) gl.bufferSubData(gl.ARRAY_BUFFER, a * 4 * FLOATS * 4, T.data, a * 4 * FLOATS, (b - a) * 4 * FLOATS); T.dirty = [];
      const cull = gl.isEnabled(gl.CULL_FACE), O = T.origin; gl.useProgram(p); gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform3f(U.uOff, O[0] - from[0], O[1] - from[1], O[2] - from[2]); gl.uniform3fv(U.uEye, off || [0, 0, 0]); gl.uniform3f(U.uRing, T.head, T.max, 0); gl.uniform3f(U.uSun, sun[0], sun[1], sun[2]);
      gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE); // twice the product: a track can lighten as well as darken
      gl.drawElements(gl.TRIANGLES, T.count * 6, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); if (cull) gl.enable(gl.CULL_FACE); gl.bindVertexArray(null); return true;
    }
    return { draw };
  }
  /* The field in a shader: trod(q), 0…1, with q from the eye. */
  const FIELD = 'uniform sampler2D uTrk;uniform vec3 uTrkO,uTrkX,uTrkZ;uniform float uTrkS;\nfloat trod(vec3 q){if(uTrkS<=0.)return 0.;q-=uTrkO;vec2 t=vec2(dot(q,uTrkX),dot(q,uTrkZ))*uTrkS+.5;if(min(t.x,t.y)<=0.||max(t.x,t.y)>=1.)return 0.;return textureLod(uTrk,t,0.).r;}\n';
  /** Hand a trail's field to the program in use (u: its uniforms' places), on a texture unit of its own. T null: none. */
  function setField(gl, u, T, eye, unit) {
    gl.uniform1i(u.uTrk, unit); if (!T || !T.count || !T.field.at) { gl.uniform1f(u.uTrkS, 0); return; }
    const F = T.field; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, F.tex || null);
    if (!F.tex) { F.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, F.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, FIELD_N, FIELD_N); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); F.rows = [0, FIELD_N]; }
    if (F.rows) { const [a, b] = F.rows, flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, FIELD_N, b - a, gl.RED, gl.UNSIGNED_BYTE, F.data, a * FIELD_N); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al); F.rows = null; }
    gl.activeTexture(gl.TEXTURE0); gl.uniform3f(u.uTrkO, F.at[0] - eye[0], F.at[1] - eye[1], F.at[2] - eye[2]); gl.uniform3fv(u.uTrkX, F.X); gl.uniform3fv(u.uTrkZ, F.Z); gl.uniform1f(u.uTrkS, 1 / SPAN);
  }
  return { KIND, kindOf, trail, clear, lay, lift, focus, fieldAt, painter, FIELD, setField, PIECES, FLOATS, SPAN };
});
