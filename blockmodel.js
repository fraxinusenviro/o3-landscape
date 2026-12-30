/* OZONE LANDSCAPE — the block model (blockmodel.js): a scene drawn as a block cut out of the ground.
 *
 * Studio draws a square of terrain in its country: sky over it, coarser ground carrying on to the horizon round it
 * (surround.js), haze between. That is right for a place. A SCENE built by hand in the Scene Editor is an object, and reads
 * better as one: the square lifted out as a block, its cut sides showing the soil and the rock under it, standing on a plain
 * studio backdrop with its shadow under it. That is this file. While the block model is on (S.block, set by sceneeditor.js
 * from the scene's own `meta.block`):
 *
 *   the backdrop   a plain graded ground, drawn over the sky (blockBackdrop, called by app.js before anything with depth)
 *   the sides      four walls from the edge of the terrain down to a level base: humus, subsoil, then bedded rock, lit by the
 *                  scene's own sun (drawBlock, called by app.js where the surrounding ground would be drawn)
 *   water in section  where the scene's water (water.js WATER) reaches the edge, its cut face, from the bed up to its level
 *   the shadow     a soft one on the backdrop, under the block and thrown away from the sun
 *   no country     the surrounding ground is not drawn, and there is no haze (app.js asks blockOn())
 *
 * NOTHING OF THE SCENE CHANGES. The terrain, the water, the plants, the tools, picking, walking and the project are Studio's,
 * as they were; this is a way of drawing the edge of the square. The sides are rebuilt when the ground or the water at the
 * edge changes (a few heights are sampled each frame to notice). They cast no shadow and nothing can be placed on them.
 *
 * The first part is a pure core (no DOM, no GL), tested in test/blockmodel.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneBlockCore = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /** How thick the block is under its lowest edge: a share of the side, within reason (m). */
  const thickness = (size) => clamp(size * 0.11, 5, 60);
  /** The points round the square, once, in order (north side west to east, then east, south, west), `n` steps a side:
   *  [{ x, z, nx, nz }], the normal pointing out. A corner is given twice, once for each side it ends, so each side is flat-shaded. */
  function perimeter(width, depth, n) {
    const hx = width / 2, hz = depth / 2, out = [];
    const side = (x0, z0, x1, z1, nx, nz) => { for (let i = 0; i <= n; i++) { const t = i / n; out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, nx, nz, end: i === n }); } };
    side(-hx, -hz, hx, -hz, 0, -1); side(hx, -hz, hx, hz, 1, 0); side(hx, hz, -hx, hz, 0, 1); side(-hx, hz, -hx, -hz, -1, 0);
    return out;
  }
  /**
   * The sides of the block as triangles.
   *   o.width, o.depth   the square (m)
   *   o.n                steps along a side
   *   o.heightAt(x, z)   the ground, as drawn
   *   o.waterAt(x, z)    the water's level as drawn where there is water over the ground there, else null (optional)
   *   o.base             the level of the block's underside (optional: the lowest edge less thickness())
   * → { verts: Float32Array (8 a vertex: x, y, z, nx, ny, nz, top, kind), indices: Uint32Array, ground: the index count of the
   *     ground's sides (the water's faces follow, to be drawn blended), base, min, max }.
   * `top` is the height of the surface over the vertex (the ground's for the ground, the water's for the water), so a shader
   * knows how far below it a point of the wall lies; kind 0 the ground, 1 water.
   */
  function walls(o) {
    const P = perimeter(o.width, o.depth, Math.max(1, o.n | 0)), h = P.map((p) => o.heightAt(p.x, p.z)); let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const base = o.base != null ? o.base : lo - thickness(Math.max(o.width, o.depth)), w = o.waterAt ? P.map((p, i) => { const v = o.waterAt(p.x, p.z); return v != null && v > h[i] + 0.01 ? v : null; }) : null;
    const verts = [], gi = [], wi = []; let nv = 0;
    const put = (p, y, top, kind) => { verts.push(p.x, y, p.z, p.nx, 0, p.nz, top, kind); return nv++; };
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if (a.end) continue; // a.end: the last point of a side; the next begins another
      const a0 = put(a, h[i], h[i], 0), a1 = put(a, base, h[i], 0), b0 = put(b, h[i + 1], h[i + 1], 0), b1 = put(b, base, h[i + 1], 0); gi.push(a0, b0, a1, b0, b1, a1);
      if (w && (w[i] != null || w[i + 1] != null)) { // water over the ground at one end at least: its face, from the bed to its level (to the bed where it runs out)
        const la = w[i] != null ? w[i] : h[i], lb = w[i + 1] != null ? w[i + 1] : h[i + 1], c0 = put(a, la, la, 1), c1 = put(a, h[i], la, 1), d0 = put(b, lb, lb, 1), d1 = put(b, h[i + 1], lb, 1); wi.push(c0, d0, c1, d0, d1, c1); } }
    return { verts: new Float32Array(verts), indices: new Uint32Array(gi.concat(wi)), ground: gi.length, base, min: lo, max: hi };
  }
  /** A few numbers that change when the edge of the square does: the ground and the water at `k` points round it. */
  function signature(o, k) { const P = perimeter(o.width, o.depth, Math.max(1, k | 0)); let s = 0, t = 0; for (let i = 0; i < P.length; i++) { const p = P[i], h = o.heightAt(p.x, p.z), w = o.waterAt ? o.waterAt(p.x, p.z) : null; s += h * (1 + (i % 7)); t += w != null ? w * (1 + (i % 5)) : 0; } return s.toFixed(3) + '|' + t.toFixed(3); }
  return { thickness, perimeter, walls, signature };
});

/* ========================================================================================================== the page */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof gl !== 'undefined' && window.OzoneBlockCore) (function () {
  'use strict';
  const C = window.OzoneBlockCore, B = { mesh: null, sig: '', at: 0, base: 0, failed: false, wall: null, back: null, floor: null, quad: null };
  const on = () => typeof S !== 'undefined' && !!S.block && !S.hillshade;
  window.blockOn = on;

  const V = `#version 300 es
in vec3 aPos;in vec3 aNorm;in float aTop;in float aKind;uniform mat4 uProjection;uniform mat4 uView;
out vec3 vWorld;out vec3 vNorm;out float vTop;out float vKind;
void main(){vWorld=aPos;vNorm=aNorm;vTop=aTop;vKind=aKind;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
  // The cut face. d is how far below the surface a point is; `along` runs along the face. Thicknesses are for a 250 m site and
  // grow with the side (uScale), so a kilometre block is not a sheet of hair-thin beds.
  const F = `#version 300 es
${typeof commonFrag === 'string' ? commonFrag : ''}
in float vTop;in float vKind;uniform float uScale;
void main(){vec3 n=normalize(vNorm),L=normalize(uSunDir);float diff=max(dot(n,L),0.),d=vTop-vWorld.y,along=dot(vWorld.xz,vec2(-n.z,n.x)),s=uScale;
 if(vKind>.5){float dep=clamp(d/(6.*s),0.,1.);vec3 w=mix(vec3(.17,.44,.50),vec3(.04,.16,.24),dep);
  frag=vec4(w*ozLight(n,diff,1.,1.)*1.1,.58+.3*dep);return;}
 float n1=groundNoise(vec2(along*.03/s,2.7)),n2=groundNoise(vec2(along*.011/s+9.,5.1)),grain=groundNoise(vec2(along*1.7,vWorld.y*2.3)/s);
 float t1=(.45+.7*n1)*s,t2=t1+(1.4+1.9*n2)*s;                        // humus, then subsoil
 float e=vWorld.y+along*.05+(groundNoise(vec2(along*.02/s,vWorld.y*.09/s))-.5)*2.4*s,bed=e/(2.6*s),k=floor(bed),f=fract(bed);
 vec3 rock=mix(vec3(.44,.42,.39),vec3(.63,.59,.52),rand2(vec2(k,3.)))*(.9+.2*grain);rock*=1.-.35*smoothstep(.07,0.,f); // bedding planes
 vec3 sub=mix(vec3(.50,.38,.24),vec3(.60,.47,.31),n2)*(.88+.24*grain),hum=vec3(.19,.14,.10)*(.85+.3*grain);
 vec3 col=mix(hum,sub,smoothstep(t1*.8,t1*1.15,d));col=mix(col,rock,smoothstep(t2*.85,t2*1.2,d));
 frag=vec4(col*ozLight(n,diff*.85,1.,1.),1.);}`;
  const VB = `#version 300 es
out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,1.,1.);}`;
  const FB = `#version 300 es
precision highp float;in vec2 vUv;out vec4 frag;uniform float uDim;
void main(){float v=clamp(vUv.y,0.,1.);vec3 c=mix(vec3(.66,.68,.71),vec3(.88,.89,.90),smoothstep(.05,.95,v));
 c*=1.-.10*dot(vUv-.5,vUv-.5)*2.;frag=vec4(c*uDim,1.);}`;
  const VF = `#version 300 es
in vec3 aPos;uniform mat4 uProjection;uniform mat4 uView;out vec2 vXZ;void main(){vXZ=aPos.xz;gl_Position=uProjection*uView*vec4(aPos,1.);}`;
  const FF = `#version 300 es
precision highp float;in vec2 vXZ;out vec4 frag;uniform vec4 uRect;uniform vec2 uOff;
void main(){vec2 q=abs(vXZ-uOff)-uRect.xy;float dist=length(max(q,0.))+min(max(q.x,q.y),0.),s=1.-smoothstep(-uRect.z*.25,uRect.z,dist);
 frag=vec4(vec3(.16,.17,.19),s*s*uRect.w);}`;
  function programs() {
    if (B.wall || B.failed) return !!B.wall;
    try { B.wall = makeProgram(V, F); B.back = makeProgram(VB, FB); B.floor = makeProgram(VF, FF); } catch (e) { B.failed = true; B.wall = null; console.warn('[block model] shader', e.message); }
    return !!B.wall;
  }
  const free = (m) => { if (!m) return; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); };

  /* ---------------------------------------------------------------- the edge: ground and water as drawn */
  const shown = (y) => (S.ve === 1 ? y : S.min + (y - S.min) * S.ve);
  function waterAt(x, z) {
    const W = typeof WATER !== 'undefined' ? WATER : null; if (!W || !W.level || !W.n) return null;
    const n = W.n, i = clamp(Math.round((x / S.width + 0.5) * (n - 1)), 0, n - 1), j = clamp(Math.round((z / S.depth + 0.5) * (n - 1)), 0, n - 1), v = W.level[j * n + i];
    return v === v && (!W.mask || W.mask[j * n + i]) ? shown(v) : null;
  }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  const edge = () => ({ width: S.width, depth: S.depth, heightAt: (x, z) => heightAt(x, z), waterAt });
  function build() {
    const g = surfaceGrid(), n = clamp((Math.max(g.w, g.h) | 0) - 1, 32, 1000), m = C.walls({ ...edge(), n });
    free(B.mesh); const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    for (const [name, size, off] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aTop', 1, 24], ['aKind', 1, 28]]) { const loc = gl.getAttribLocation(B.wall, name); if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off); } }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW); gl.bindVertexArray(null);
    B.mesh = { vao, vb, ib, ground: m.ground, water: m.indices.length - m.ground }; B.base = m.base;
    // the backdrop's ground under the block: one quad at the base, wide enough for the shadow
    if (!B.quad) { const qv = gl.createVertexArray(); gl.bindVertexArray(qv); const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, 12 * 4, gl.DYNAMIC_DRAW); const loc = gl.getAttribLocation(B.floor, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 12, 0); gl.bindVertexArray(null); B.quad = { vao: qv, vb: qb }; }
    const r = Math.max(S.width, S.depth) * 2.2, y = m.base; gl.bindBuffer(gl.ARRAY_BUFFER, B.quad.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([-r, y, -r, r, y, -r, -r, y, r, r, y, r]));
  }
  function upToDate(time) {
    if (B.mesh && time - B.at < 160) return; B.at = time; // looked at six times a second: a stroke of the brush shows on the side as it is made
    const g = surfaceGrid(), sig = [S.width, S.depth, S.ve, g.w, g.h, C.signature(edge(), 12)].join('|'); if (sig === B.sig && B.mesh) return; B.sig = sig; build();
  }

  /* ---------------------------------------------------------------- drawn by app.js */
  /** The backdrop, over the sky: before anything with depth. */
  window.blockBackdrop = function () {
    if (!on() || !programs()) return false;
    gl.useProgram(B.back); const night = typeof S.hour === 'number' ? clamp(Math.min(S.hour - 4.5, 20.5 - S.hour) / 2.5, 0, 1) : 1; // dimmed after dark, so the scene's own night still reads
    gl.uniform1f(gl.getUniformLocation(B.back, 'uDim'), 0.22 + 0.78 * night); gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
  };
  /** The shadow under the block and its cut sides: after the terrain, where the surrounding ground would be. */
  window.drawBlock = function (proj, view, time) {
    if (!on() || !programs()) return; try { upToDate(performance.now()); /* the clock: the frame's `time` is in seconds */ } catch (e) { console.warn('[block model]', e); return; } const m = B.mesh; if (!m) return;
    const sun = getSunDir(), th = C.thickness(Math.max(S.width, S.depth)), up = Math.max(0.12, sun[1]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.useProgram(B.floor); gl.uniformMatrix4fv(gl.getUniformLocation(B.floor, 'uProjection'), false, proj); gl.uniformMatrix4fv(gl.getUniformLocation(B.floor, 'uView'), false, view);
    gl.uniform4f(gl.getUniformLocation(B.floor, 'uRect'), S.width / 2, S.depth / 2, Math.max(S.width, S.depth) * 0.16, 0.5 * clamp(sun[1] * 3 + 0.35, 0.3, 1));
    gl.uniform2f(gl.getUniformLocation(B.floor, 'uOff'), -sun[0] / up * th * 0.5, -sun[2] / up * th * 0.5);
    gl.bindVertexArray(B.quad.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true); gl.disable(gl.BLEND);
    commonUniforms(B.wall, proj, view, time); gl.uniform1f(gl.getUniformLocation(B.wall, 'uScale'), clamp(Math.max(S.width, S.depth) / 250, 0.4, 4));
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.ground, gl.UNSIGNED_INT, 0);
    if (m.water) { gl.enable(gl.BLEND); gl.depthMask(false); gl.drawElements(gl.TRIANGLES, m.water, gl.UNSIGNED_INT, m.ground * 4); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  };
  window.OzoneBlock = { core: C, on, set: (v) => { S.block = !!v; if (!v) { free(B.mesh); B.mesh = null; B.sig = ''; } }, state: B };
})();
