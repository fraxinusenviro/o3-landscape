/* OZONE LANDSCAPE — the asset viewer (assetview.js; classic script, before assetlib.js).
 *
 * A small picture-maker for everything in the Asset Library that is a mesh and is not a grown plant (those have
 * veg/preview.js): scanned .glb models, structures, vehicles and figures (read by app.js's parseGLB, asked for the
 * geometry itself), stones (rockgen.js) and formations and boulders (lithos.js, made in a worker of its own so a
 * large exposure never holds the page). One mesh at a time, in a WebGL2 context of its own that shares nothing with
 * the landscape: orbit by drag, zoom by wheel, lit by one key light that follows the eye and a sky above.
 *
 * A MESH here is { prims: [{ data, idx, image, color, cutout }], image(k), bounds, triangles, vertices, bytes }:
 *   data    twelve floats a vertex: position 3, normal 3, texture coordinate 2, colour 4 (as the screen shows it)
 *   idx     Uint32Array, or null when every three vertices are a triangle
 *   image   the key of its base-colour picture (image(k) gives the file's own bytes as a Blob), or null
 *   color   its base colour (as the screen shows it), multiplied in
 * The first part (the converters and the measures) is pure and tested in test/assetview.test.js; the second (Viewer,
 * the loaders) needs a page. Nothing here throws into the page that asks: a context that cannot be made, a shader
 * that will not compile and a context lost are errors the caller is told of, to show the asset's sign instead. */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneAssetView = M; })(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const STRIDE = 12;
  /* Colours kept as light (glTF's factors and vertex colours, Lithos's) are turned to what a screen shows. */
  const toScreen = (v) => Math.pow(Math.min(1, Math.max(0, v || 0)), 1 / 2.2);

  /** Measure a mesh: its box, its triangles and vertices, and the bytes of its vertex and index data as held here. */
  function finish(m) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let tri = 0, vert = 0, bytes = 0, indices = 0;
    for (const p of m.prims) { const d = p.data, n = d.length / STRIDE; vert += n; indices += p.idx ? p.idx.length : 0; tri += (p.idx ? p.idx.length : n) / 3; bytes += d.byteLength + (p.idx ? p.idx.byteLength : 0);
      for (let k = 0; k < d.length; k += STRIDE) for (let q = 0; q < 3; q++) { const v = d[k + q]; if (!(v === v) || v === Infinity || v === -Infinity) continue; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; } }
    if (!(lo[0] <= hi[0])) { lo.fill(0); hi.fill(0); }
    const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    m.bounds = { min: lo, max: hi, size, center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], radius: Math.hypot(size[0], size[1], size[2]) / 2 };
    m.triangles = Math.floor(tri); m.vertices = vert; m.indices = indices; m.bytes = bytes; if (!m.image) m.image = null; return m;
  }

  /** From parseGLB's own geometry (its { split: true } answer): parts of { v (8 floats a vertex: position, normal, uv), idx,
   *  color (the material's base colour, as light), image (the picture's number), col / colN (COLOR_0), root }.
   *  opts: image (k → Blob), root (keep one root of the file: one variant of several), mainImage (keep only the parts
   *  on the picture most triangles use, as the plant library does). */
  function fromParts(parts, opts) {
    const O = opts || {}; let list = (parts || []).filter((r) => r && r.v && r.v.length >= 24);
    if (O.root != null) list = list.filter((r) => r.root === O.root);
    if (O.mainImage && list.length > 1) { const by = new Map(); for (const r of list) by.set(r.image, (by.get(r.image) || 0) + (r.idx ? r.idx.length : r.v.length / 8)); const main = [...by].sort((a, b) => b[1] - a[1])[0][0]; list = list.filter((r) => r.image === main); }
    const prims = [];
    for (const r of list) {
      const n = Math.floor(r.v.length / 8), d = new Float32Array(n * STRIDE), C = r.col, cn = r.colN || 0, shade = C && cn >= 3 && C.length >= n * cn;
      for (let k = 0; k < n; k++) { const a = k * 8, b = k * STRIDE; for (let q = 0; q < 8; q++) d[b + q] = r.v[a + q];
        if (shade) { d[b + 8] = toScreen(C[k * cn]); d[b + 9] = toScreen(C[k * cn + 1]); d[b + 10] = toScreen(C[k * cn + 2]); } else { d[b + 8] = 1; d[b + 9] = 1; d[b + 10] = 1; } d[b + 11] = 1; }
      const c = r.color || [1, 1, 1, 1], img = r.image == null ? null : r.image;
      prims.push({ data: d, idx: r.idx ? (r.idx instanceof Uint32Array ? r.idx : Uint32Array.from(r.idx)) : null, image: img, color: [toScreen(c[0]), toScreen(c[1]), toScreen(c[2]), c[3] == null ? 1 : c[3]], cutout: img != null });
    }
    return finish({ prims, image: O.image || null });
  }
  /** The roots of a file's parts and how many triangles each holds, the largest first: [[root, triangles] …]. */
  function roots(parts) { const by = new Map(); for (const r of parts || []) by.set(r.root, (by.get(r.root) || 0) + (r.idx ? r.idx.length : r.v.length / 8) / 3); return [...by].sort((a, b) => b[1] - a[1]); }

  /** From one level of a rockgen.js stone: ten floats a vertex (position, normal, u, v, part, ao), three to a triangle.
   *  It has no picture of its own (each renderer puts its own rock on it), so it is shown in one stone grey, its hollows darker. */
  function fromRock(A, tone) {
    const n = Math.floor((A ? A.length : 0) / 10), d = new Float32Array(n * STRIDE), t = tone || [0.60, 0.585, 0.55];
    for (let k = 0; k < n; k++) { const a = k * 10, b = k * STRIDE, ao = A[a + 9]; for (let q = 0; q < 8; q++) d[b + q] = A[a + q]; d[b + 8] = t[0] * ao; d[b + 9] = t[1] * ao; d[b + 10] = t[2] * ao; d[b + 11] = 1; }
    return finish({ prims: [{ data: d, idx: null, image: null, color: [1, 1, 1, 1], cutout: false }] });
  }
  /** From the parts of a Lithos exposure: { kind, p, n, c (RGBA bytes, as light), i }. The ground patch is left out. */
  function fromLithos(parts) {
    const prims = [];
    for (const m of parts || []) { if (!m || m.kind === 'terrain' || !m.p || !m.p.length) continue; const n = m.p.length / 3, d = new Float32Array(n * STRIDE);
      for (let k = 0; k < n; k++) { const b = k * STRIDE; d[b] = m.p[k * 3]; d[b + 1] = m.p[k * 3 + 1]; d[b + 2] = m.p[k * 3 + 2]; d[b + 3] = m.n[k * 3]; d[b + 4] = m.n[k * 3 + 1]; d[b + 5] = m.n[k * 3 + 2];
        if (m.c) { d[b + 8] = toScreen(m.c[k * 4] / 255); d[b + 9] = toScreen(m.c[k * 4 + 1] / 255); d[b + 10] = toScreen(m.c[k * 4 + 2] / 255); } else { d[b + 8] = 0.6; d[b + 9] = 0.58; d[b + 10] = 0.55; } d[b + 11] = 1; }
      prims.push({ data: d, idx: m.i ? (m.i instanceof Uint32Array ? m.i : Uint32Array.from(m.i)) : null, image: null, color: [1, 1, 1, 1], cutout: false }); }
    return finish({ prims });
  }
  /** What a mesh takes on the graphics card: its vertices at `vertexBytes` each (32 as the model shader keeps a .glb:
   *  position, normal, uv; 40 for a stone), its indices at four, and its pictures with their smaller copies.
   *  `textures`: [{ width, height }] as they were read. A count, not a guess from the triangles. */
  function gpuBytes(mesh, vertexBytes, textures) { let t = 0; for (const x of textures || []) t += Math.round((x.width || 0) * (x.height || 0) * 4 * 4 / 3); return (mesh ? mesh.vertices * (vertexBytes || 32) + (mesh.indices || 0) * 4 : 0) + t; }
  const fmtSize = (s) => (s && s.some((v) => v > 0) ? s.map((v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2))).join(' × ') : '');

  /* --------------------------------------------------------------------------------------------- the camera */
  function perspective(fovy, aspect, near, far) { const f = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far); return o; }
  function lookAt(e, c) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; const zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    let xx = zz, xy = 0, xz = -zx; const xl = Math.hypot(xx, xz) || 1; xx /= xl; xz /= xl; // up × z, up = +y
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  }
  function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
  const FOV = 30 * Math.PI / 180;
  /** Where the eye stands to see the whole of a box from a turn (yaw), a tilt (pitch) and a zoom: { eye, center, mvp, near, far }. */
  function camera(bounds, yaw, pitch, zoom, aspect) {
    const R = Math.max(bounds.radius, 1e-6), c = bounds.center, a = aspect > 0 ? aspect : 1; let dist = R / Math.sin(FOV / 2) * 1.04 * (zoom || 1); if (a < 1) dist /= a;
    const cp = Math.cos(pitch), d = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp], eye = [c[0] + d[0] * dist, c[1] + d[1] * dist, c[2] + d[2] * dist];
    const near = Math.max(dist - R * 1.15, dist * 0.01), far = dist + R * 1.25;
    return { eye, center: c, dir: d, near, far, mvp: mul(perspective(FOV, a, near, far), lookAt(eye, c)) };
  }

  const pure = { STRIDE, toScreen, finish, fromParts, fromRock, fromLithos, roots, gpuBytes, fmtSize, camera, perspective, lookAt, mul };
  if (typeof document === 'undefined' || typeof root.addEventListener !== 'function') return pure;

  /* ================================================================================================= the viewer */
  const VS = `#version 300 es
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNrm;layout(location=2) in vec2 aUV;layout(location=3) in vec4 aCol;
uniform mat4 uMVP;out vec3 vN;out vec2 vUV;out vec4 vCol;out vec3 vP;
void main(){vN=aNrm;vUV=aUV;vCol=aCol;vP=aPos;gl_Position=uMVP*vec4(aPos,1.);}`;
  const FS = `#version 300 es
precision highp float;
in vec3 vN;in vec2 vUV;in vec4 vCol;in vec3 vP;
uniform sampler2D uTex;uniform float uHasTex;uniform vec4 uColor;uniform vec3 uLight;uniform vec3 uEye;uniform float uCut;
out vec4 frag;
void main(){
 vec4 b=uColor*vCol;if(uHasTex>.5)b*=texture(uTex,vUV);
 if(b.a<uCut)discard;
 float l=length(vN);vec3 n=l>1e-6?vN/l:vec3(0.,1.,0.);
 vec3 V=normalize(uEye-vP);if(dot(n,V)<0.)n=-n;
 vec3 L=normalize(uLight);float d=max(dot(n,L),0.),f=max(dot(n,normalize(vec3(-L.x,.3,-L.z))),0.);
 vec3 amb=mix(vec3(.26,.25,.23),vec3(.46,.50,.56),.5+.5*n.y);
 vec3 c=b.rgb*(amb+vec3(1.,.96,.9)*d*.72+vec3(.6,.7,.8)*f*.14);
 frag=vec4(min(c,vec3(1.)),1.);}`;

  /** new Viewer(canvas, { interactive, snapshot, onerror })
   *    interactive  drag turns it, the wheel and + / − bring it nearer, the arrow keys turn it, a double click sets it back
   *    snapshot     the picture is kept after it is drawn (for toDataURL): the thumbnail maker's
   *    onerror      told (once) when the context is lost or cannot be used; the viewer draws nothing after
   *  It throws only here, when WebGL2 or the shader is not to be had; every later call is safe. */
  class Viewer {
    constructor(canvas, opts) {
      this.canvas = canvas; this.opts = opts || {}; this.yaw = 0.62; this.pitch = 0.3; this.zoom = 1; this.mesh = null; this.gpu = []; this.tex = new Map(); this.texInfo = []; this.gen = 0; this.lost = false; this.dead = false; this.raf = 0; this.prog = null; this.told = false; this.off = [];
      let gl = null; try { gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: !!this.opts.snapshot, powerPreference: 'low-power' }); } catch (e) { gl = null; }
      if (!gl) throw new Error('WebGL2 is not available for the preview');
      this.gl = gl;
      this.on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.gpu = []; this.tex = new Map(); this.prog = null; this.fail(new Error('the preview’s graphics context was lost')); });
      this.on(canvas, 'webglcontextrestored', () => { if (this.dead) return; try { this.lost = false; this.told = false; this.init(); const m = this.mesh; if (m) { this.upload(m); const g = this.gen; this.pictures(m, g).then(() => this.request()); } this.request(); } catch (err) { this.fail(err); } });
      this.init(); if (this.opts.interactive) this.interact();
    }
    on(t, n, f, o) { t.addEventListener(n, f, o); this.off.push(() => t.removeEventListener(n, f, o)); }
    fail(err) { if (this.told) return; this.told = true; try { if (this.opts.onerror) this.opts.onerror(err); } catch (e) { /* the caller's own trouble */ } }
    init() {
      const gl = this.gl, sh = (type, src) => { const s = gl.createShader(type); if (!s) throw new Error('the preview’s shader could not be made'); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { const log = gl.getShaderInfoLog(s) || ''; gl.deleteShader(s); throw new Error('the preview’s shader did not compile: ' + log.slice(0, 200)); } return s; };
      const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS), p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); gl.deleteShader(v); gl.deleteShader(f);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) { const log = gl.getProgramInfoLog(p) || ''; gl.deleteProgram(p); throw new Error('the preview’s shader did not link: ' + log.slice(0, 200)); }
      this.prog = p; this.U = {}; for (const n of ['uMVP', 'uTex', 'uHasTex', 'uColor', 'uLight', 'uEye', 'uCut']) this.U[n] = gl.getUniformLocation(p, n);
    }
    free() { const gl = this.gl; try { for (const g of this.gpu) { gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.vb); if (g.ib) gl.deleteBuffer(g.ib); } for (const t of this.tex.values()) if (t) gl.deleteTexture(t); } catch (e) { /* the context is gone, and its things with it */ } this.gpu = []; this.tex = new Map(); this.texInfo = []; }
    upload(mesh) {
      const gl = this.gl; this.gpu = [];
      for (const p of mesh.prims) { if (!p.data.length) continue; const vao = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, p.data, gl.STATIC_DRAW);
        [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 4, 32]].forEach(([loc, n, o]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE * 4, o); });
        let ib = null; if (p.idx) { ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW); }
        gl.bindVertexArray(null); this.gpu.push({ vao, vb, ib, count: p.idx ? p.idx.length : p.data.length / STRIDE, image: p.image, color: p.color, cutout: p.cutout }); }
    }
    /* The pictures a mesh's parts use, read from the file's own bytes: one that cannot be read leaves its part its colour. */
    async pictures(mesh, gen) {
      if (!mesh.image) return; const keys = [...new Set(mesh.prims.map((p) => p.image).filter((k) => k != null))];
      for (const k of keys) {
        if (gen !== this.gen || this.dead || this.lost) return;
        try { const blob = mesh.image(k); if (!blob) continue; let bmp; try { bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { bmp = await createImageBitmap(blob); }
          if (gen !== this.gen || this.dead || this.lost) { if (bmp.close) bmp.close(); return; }
          const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
          this.tex.set(k, t); this.texInfo.push({ width: bmp.width, height: bmp.height }); if (bmp.close) bmp.close();
        } catch (e) { /* no picture: the part keeps its own colour */ }
      }
    }
    /** Show a mesh (null: nothing). Resolves once its pictures are read, with the pictures' sizes: [{ width, height }]. */
    async setMesh(mesh) {
      const gen = ++this.gen; if (this.dead) return [];
      try { this.free(); this.mesh = mesh || null; if (!mesh || this.lost) { this.request(); return []; } this.upload(mesh); this.request(); await this.pictures(mesh, gen); if (gen === this.gen) this.request(); }
      catch (err) { this.fail(err); }
      return this.texInfo.slice();
    }
    view(yaw, pitch, zoom) { if (yaw != null) this.yaw = yaw; if (pitch != null) this.pitch = Math.max(-1.45, Math.min(1.45, pitch)); if (zoom != null) this.zoom = Math.max(0.3, Math.min(5, zoom)); this.request(); }
    request() { if (this.dead || this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }
    /** Draw now. False when there was nothing to draw on. */
    draw() {
      if (this.dead || this.lost || !this.prog) return false; const gl = this.gl, c = this.canvas;
      try {
        if (gl.isContextLost()) return false;
        const dpr = Math.min(2, root.devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); if (w > 0 && h > 0 && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, c.width, c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        const m = this.mesh; if (!m || !this.gpu.length) return true;
        const cam = camera(m.bounds, this.yaw, this.pitch, this.zoom, c.width / Math.max(1, c.height)), d = cam.dir, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
        gl.useProgram(this.prog); gl.uniformMatrix4fv(this.U.uMVP, false, cam.mvp); gl.uniform3f(this.U.uEye, cam.eye[0], cam.eye[1], cam.eye[2]); gl.uniform3f(this.U.uLight, d[0] * 0.5 - rx * 0.5, 0.78, d[2] * 0.5 - rz * 0.5); gl.uniform1i(this.U.uTex, 0); gl.activeTexture(gl.TEXTURE0);
        for (const g of this.gpu) { const t = g.image != null ? this.tex.get(g.image) : null; gl.uniform1f(this.U.uHasTex, t ? 1 : 0); if (t) gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1f(this.U.uCut, t && g.cutout ? 0.5 : 0.02); gl.uniform4f(this.U.uColor, g.color[0], g.color[1], g.color[2], g.color[3]);
          gl.bindVertexArray(g.vao); if (g.ib) gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0); else gl.drawArrays(gl.TRIANGLES, 0, g.count); }
        gl.bindVertexArray(null); return true;
      } catch (err) { this.fail(err); return false; }
    }
    /** The picture as it stands, as a data URL ('' when it could not be drawn). */
    snapshot(type, quality) { try { if (!this.draw()) return ''; return this.canvas.toDataURL(type || 'image/webp', quality == null ? 0.82 : quality); } catch (e) { return ''; } }
    interact() {
      const c = this.canvas; let drag = null; if (!c.hasAttribute('tabindex')) c.tabIndex = 0;
      this.on(c, 'pointerdown', (e) => { if (e.button > 0) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { c.setPointerCapture(e.pointerId); } catch (x) { /* not capturable */ } c.style.cursor = 'grabbing'; });
      this.on(c, 'pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; this.view(this.yaw - (e.clientX - drag.x) * 0.011, this.pitch + (e.clientY - drag.y) * 0.009); drag.x = e.clientX; drag.y = e.clientY; });
      const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; c.style.cursor = ''; } }; this.on(c, 'pointerup', end); this.on(c, 'pointercancel', end);
      this.on(c, 'wheel', (e) => { e.preventDefault(); this.view(null, null, this.zoom * Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0022)); }, { passive: false });
      this.on(c, 'dblclick', () => this.view(0.62, 0.3, 1));
      this.on(c, 'keydown', (e) => { const k = e.key; if (k === 'ArrowLeft') this.view(this.yaw - 0.15); else if (k === 'ArrowRight') this.view(this.yaw + 0.15); else if (k === 'ArrowUp') this.view(null, this.pitch + 0.1); else if (k === 'ArrowDown') this.view(null, this.pitch - 0.1); else if (k === '+' || k === '=') this.view(null, null, this.zoom / 1.15); else if (k === '-') this.view(null, null, this.zoom * 1.15); else return; e.preventDefault(); e.stopPropagation(); });
    }
    /** Let everything go. `lose`: give the context itself back to the browser (there are only so many). */
    dispose(lose) {
      if (this.dead) return; this.dead = true; this.gen++; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; for (const f of this.off) { try { f(); } catch (e) { /* gone */ } } this.off = [];
      this.free(); try { if (this.prog) this.gl.deleteProgram(this.prog); if (lose !== false) { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } catch (e) { /* already gone */ } this.prog = null; this.mesh = null;
    }
  }

  /* ================================================================================================ the loaders */
  /** A .glb as a mesh: `src` its address or its bytes. Read by app.js's parseGLB, asked for the geometry and no textures
   *  (so nothing is put on the landscape's own context). opts: variants 'roots' (show the largest of the file's variants),
   *  mainImage (see fromParts), signal. */
  async function glb(src, name, opts) {
    const O = opts || {}, parse = root.parseGLB; if (typeof parse !== 'function') throw new Error('the model reader is not loaded');
    let buf = src; if (typeof src === 'string') { const r = await fetch(src, O.signal ? { signal: O.signal } : undefined); if (!r.ok) throw new Error('HTTP ' + r.status + ' reading ' + src); buf = await r.arrayBuffer(); }
    const file = await parse(buf, name || 'model', { split: true, noTextures: true }), rs = roots(file.parts);
    const mesh = fromParts(file.parts, { image: (k) => { try { return file.image(k); } catch (e) { return null; } }, root: O.variants === 'roots' && rs.length > 1 ? rs[0][0] : null, mainImage: !!O.mainImage });
    mesh.variants = O.variants === 'roots' ? rs.length : 1; mesh.fileBytes = buf.byteLength; return mesh;
  }
  /** A rockgen.js stone at one of its three levels (0 the finest). */
  function rock(kind, seed, level) { const R = root.OzoneRockGen; if (!R) throw new Error('the stone maker is not loaded'); const s = R.make(kind, seed == null ? 7 : seed), k = Math.max(0, Math.min(s.lods.length - 1, level || 0)), m = fromRock(s.lods[k]); m.lods = s.triangles.slice(); m.unit = true; return m; }

  /* Lithos in a worker of this file's own: lithos.js is a classic script that also runs by importScripts, so the worker
   * is four lines made here. Where a worker cannot be had the exposure is made on the page, at a low mesh resolution. */
  const LW = { w: null, seq: 0, wait: new Map(), none: false };
  const LSRC = "self.onmessage=function(ev){var m=ev.data;try{if(!self.OzoneLithos)importScripts(m.lib);var L=self.OzoneLithos,a=L.generate(m.settings||{},{preset:m.preset}),parts=a.parts.filter(function(p){return p.kind!=='terrain';}).map(function(p){return{kind:p.kind,p:p.p,n:p.n,c:p.c,i:p.i};}),t=L.bakeTalus(a);if(t)parts.push({kind:'talus',p:t.p,n:t.n,c:t.c,i:t.i});var tr=[];parts.forEach(function(p){tr.push(p.p.buffer,p.n.buffer,p.c.buffer,p.i.buffer);});self.postMessage({id:m.id,ok:true,parts:parts,stats:a.stats},tr.filter(function(b,i,s){return b instanceof ArrayBuffer&&s.indexOf(b)===i;}));}catch(e){self.postMessage({id:m.id,ok:false,error:String(e&&e.message||e)});}};";
  function lithosWorker() {
    if (LW.w || LW.none) return LW.w;
    try { const url = URL.createObjectURL(new Blob([LSRC], { type: 'text/javascript' })), w = new Worker(url); URL.revokeObjectURL(url);
      w.onmessage = (ev) => { const d = ev.data, j = LW.wait.get(d.id); if (!j) return; LW.wait.delete(d.id); if (d.ok) j.ok(d); else j.no(new Error(d.error)); };
      w.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); LW.none = true; LW.w = null; try { w.terminate(); } catch (e) { /* gone */ } for (const j of LW.wait.values()) j.no(new Error('the geology worker stopped')); LW.wait.clear(); };
      LW.w = w; } catch (e) { LW.none = true; LW.w = null; }
    return LW.w;
  }
  /** A Lithos exposure as a mesh: lithos(preset, settings). Its talus is part of it. */
  async function lithos(preset, settings) {
    const L = root.OzoneLithos; if (!L) throw new Error('the geology engine is not loaded');
    const done = (parts, stats) => { const m = fromLithos(parts); m.stats = stats || null; return m; }, w = lithosWorker();
    if (w) { try { const id = ++LW.seq, d = await new Promise((ok, no) => { LW.wait.set(id, { ok, no }); w.postMessage({ id, preset, settings: settings || {}, lib: new URL('lithos.js', document.baseURI).href }); }); return done(d.parts, d.stats); } catch (e) { if (e && e.message === 'closed') throw e; /* otherwise: made on the page instead */ } }
    await new Promise((r) => setTimeout(r, 0)); const a = L.generate({ ...(settings || {}), quality: Math.min(16, (settings && settings.quality) || 16) }, { preset }), t = L.bakeTalus(a); return done(t ? a.parts.concat([t]) : a.parts, a.stats);
  }
  /** Stop the worker (the library closed). */
  function release() { if (LW.w) { try { LW.w.terminate(); } catch (e) { /* gone */ } } LW.w = null; for (const j of LW.wait.values()) j.no(new Error('closed')); LW.wait.clear(); }

  return Object.assign(pure, { Viewer, glb, rock, lithos, release });
});
