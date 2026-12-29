/* OZONE Wind Farm Simulator — the VIEW: the site in three dimensions (WindView).
 *
 * WebGL2, drawn by hand as the rest of OZONE is. The ground is the site's grid, shaded by the sun, coloured by its slope
 * and its forest, contoured every 10 m, with a picture draped over it (the plan: constraints, the buildable land, wind
 * resource, noise, visibility — drawn by windsim.js on a canvas). On it stand the engine's own wind turbine
 * (structures/wind_turbine_lod1.glb, read by structures.js), scaled to the chosen machine's hub height and rotor, turned
 * into the prevailing wind, its rotor turning; the forest as instanced trees at the canopy model's height, cleared where
 * the works go; roads and pads as ribbons on the ground with their cut (red) and fill (blue) beside them; dwellings and
 * the site entrance.
 *
 *   const V = WindView.create(canvas, labelsElement)
 *   V.setSite(dem)  V.setOverlay(canvas2d, alpha)  V.setTurbines(list, machine, windFromDeg)  V.setCivil(civil)
 *   V.setMarkers({ receptors, entrance, views })  V.setSun(elevationDeg, azimuthDeg)  V.onPick = ({ x, z, y }) => …  V.frame()
 *
 * THE VIEW FROM A PLACE. V.setViewpoint({ x, z, eye, bearing, pitch, hfov, aspect, clearing }) puts the camera at a
 * person's eye: at that spot, that height above the ground, looking along that bearing and pitch, with exactly that
 * horizontal field of view, in a frame of that shape (V.state.rect, set by the page, is where on the canvas the frame
 * sits). Everything is then drawn as from there, lowered by the Earth's curvature and refraction at its distance, as the
 * analysis lowers it (viewpoint.js), and the forest is drawn as what the analysis takes it for: the canopy height model
 * as a solid surface, open within the viewer's clearing, with the trees standing in it. Dragging turns the head, the
 * wheel changes the lens; V.onViewChange hears of it. V.snapshot(w, h) is that picture as an image. V.setViewpoint(null)
 * goes back to the model seen from the air.
 */
(function (root) {
  'use strict';
  const Site = root.WindSite, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180;

  /* ------------------------------------------------------------------------------------------------ matrices (column-major) */
  const M = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    look(e, c, up) { let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l; let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l; const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]); },
    trs(x, y, z, ry, sx, sy, sz) { const c = Math.cos(ry), s = Math.sin(ry); return new Float32Array([c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]); },
    t(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
    rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    inv(m) { const o = new Float32Array(16), a = m, b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
      let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; d = 1 / (d || 1e-20);
      o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
      o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
      o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
      o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d; return o; },
  };

  /* ------------------------------------------------------------------------------------------------ shaders */
  const FOG = `vec3 fog(vec3 c, float d){ float f = 1.0 - exp(-d * uFog); return mix(c, uHaze, clamp(f, 0.0, 0.85)); }`;
  const CURV = `uniform vec3 uCurv; float drop(vec3 p){ vec2 d = p.xz - uCurv.xy; return dot(d, d) * uCurv.z; }`; // the Earth falls away from the eye: (eye x, eye z, 1 / 2R)
  const EARTH = 6371000 / (1 - 0.13);
  const SH = {
    sky: [`#version 300 es
      out vec2 v; void main(){ v = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(v, 0.9999, 1.0); }`, `#version 300 es
      precision highp float; in vec2 v; out vec4 o; uniform mat4 uInv; uniform vec3 uSun, uHaze, uZen;
      void main(){ vec4 a = uInv * vec4(v, -1.0, 1.0), b = uInv * vec4(v, 1.0, 1.0); vec3 d = normalize(b.xyz / b.w - a.xyz / a.w);
        float h = clamp(d.y, -0.2, 1.0); vec3 c = mix(uHaze, uZen, pow(max(h, 0.0), 0.55)); if (h < 0.0) c = mix(uHaze, uHaze * 0.72, -h * 5.0);
        float s = max(dot(d, uSun), 0.0); c += vec3(1.0, 0.9, 0.7) * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.12); o = vec4(c, 1.0); }`],
    land: [`#version 300 es
      layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aC;
      uniform mat4 uVP; uniform float uSize; out vec3 vP, vN; out float vC; out vec2 vUV; ${CURV}
      void main(){ vP = aP; vN = aN; vC = aC; vUV = aP.xz / uSize + 0.5; gl_Position = uVP * vec4(aP.x, aP.y - drop(aP), aP.z, 1.0); }`, `#version 300 es
      precision highp float; in vec3 vP, vN; in float vC; in vec2 vUV; out vec4 o;
      uniform vec3 uSun, uEye, uHaze, uLight; uniform float uFog, uOver, uAmb, uContour; uniform sampler2D uTex;
      ${FOG}
      void main(){ vec3 n = normalize(vN); float sl = 1.0 - n.y;
        vec3 c = mix(vec3(0.46, 0.50, 0.30), vec3(0.17, 0.27, 0.15), clamp(vC / 9.0, 0.0, 1.0)); c = mix(c, vec3(0.47, 0.45, 0.42), smoothstep(0.10, 0.22, sl));
        float w = fwidth(vP.y) * 1.2 + 1e-4, m = abs(fract(vP.y / 10.0 + 0.5) - 0.5) * 10.0, M5 = abs(fract(vP.y / 50.0 + 0.5) - 0.5) * 50.0;
        c *= 1.0 - uContour * (0.16 * (1.0 - smoothstep(0.0, w, m)) + 0.22 * (1.0 - smoothstep(0.0, w * 1.6, M5)));
        vec4 t = texture(uTex, vUV); c = mix(c, t.rgb / max(t.a, 1e-3), t.a * uOver);
        c *= uAmb + uLight * max(dot(n, uSun), 0.0);
        o = vec4(fog(c, distance(vP, uEye)), 1.0); }`],
    solid: [`#version 300 es
      layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP, uM; out vec3 vP, vN; ${CURV}
      void main(){ vec4 p = uM * vec4(aP, 1.0); vP = p.xyz; vN = mat3(uM) * aN; p.y -= drop(p.xyz); gl_Position = uVP * p; }`, `#version 300 es
      precision highp float; in vec3 vP, vN; out vec4 o; uniform vec3 uSun, uEye, uHaze, uLight, uColor; uniform float uFog, uAmb;
      ${FOG}
      void main(){ vec3 n = normalize(vN); vec3 c = uColor * (uAmb + uLight * max(dot(n, uSun), 0.0) + 0.12 * max(n.y, 0.0)); o = vec4(fog(c, distance(vP, uEye)), 1.0); }`],
    tree: [`#version 300 es
      layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aI; layout(location=3) in vec2 aS;
      uniform mat4 uVP; uniform float uClear; out vec3 vP, vN; out float vT, vH; ${CURV}
      void main(){ vec3 p = aI.xyz + vec3(aP.x * aS.x, aP.y * aI.w, aP.z * aS.x); vP = p; vN = aN; vT = aS.y; vH = aP.y; gl_Position = uVP * vec4(p.x, p.y - drop(p), p.z, 1.0);
        if (distance(aI.xz, uCurv.xy) < uClear) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`, `#version 300 es
      precision highp float; in vec3 vP, vN; in float vT, vH; out vec4 o; uniform vec3 uSun, uEye, uHaze, uLight, uA, uB; uniform float uFog, uAmb;
      ${FOG}
      void main(){ vec3 n = normalize(vN); vec3 c = mix(uA, uB, vT) * (0.55 + 0.6 * vH); c *= uAmb + uLight * (0.25 + 0.75 * max(dot(n, uSun), 0.0)); o = vec4(fog(c, distance(vP, uEye)), 1.0); }`],
    flat: [`#version 300 es
      layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform mat4 uVP; uniform vec3 uEye; out vec3 vP; out vec4 vC; ${CURV}
      void main(){ vP = aP; vC = aC; float lift = clamp(distance(aP, uEye) * 0.0016, 0.12, 1.6); gl_Position = uVP * vec4(aP.x, aP.y + lift - drop(aP), aP.z, 1.0); }`, `#version 300 es
      precision highp float; in vec3 vP; in vec4 vC; out vec4 o; uniform vec3 uEye, uHaze; uniform float uFog, uAmb;
      ${FOG}
      void main(){ o = vec4(fog(vC.rgb * (uAmb + 0.55), distance(vP, uEye)), vC.a); }`],
    // the forest as the analysis has it: the canopy height model, a solid, open within the viewer's clearing
    hull: [`#version 300 es
      layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aC; uniform mat4 uVP; out vec3 vP, vN; out float vC; ${CURV}
      void main(){ vP = aP; vN = aN; vC = aC; gl_Position = uVP * vec4(aP.x, aP.y - drop(aP), aP.z, 1.0); }`, `#version 300 es
      precision highp float; in vec3 vP, vN; in float vC; out vec4 o; uniform vec3 uSun, uEye, uHaze, uLight, uCurv; uniform float uFog, uAmb, uClear;
      ${FOG}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){ if (vC < 1.5 || distance(vP.xz, uCurv.xy) < uClear) discard; vec3 n = normalize(vN); float k = 0.55 * vn(vP.xz / 9.0) + 0.45 * vn(vP.xz / 31.0);
        vec3 c = mix(vec3(0.07, 0.17, 0.10), vec3(0.19, 0.31, 0.14), k) * (0.75 + 0.25 * smoothstep(0.3, 0.95, n.y));
        c *= uAmb + uLight * (0.3 + 0.7 * max(dot(n, uSun), 0.0)); o = vec4(fog(c, distance(vP, uEye)), 1.0); }`],
  };

  function create(canvas, labels) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false }); if (!gl) throw new Error('This browser has no WebGL2');
    const prog = {}; for (const k in SH) { const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, SH[k][0]], [gl.FRAGMENT_SHADER, SH[k][1]]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(k + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(k + ': ' + gl.getProgramInfoLog(p)); const U = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < nu; i++) { const u = gl.getActiveUniform(p, i); U[u.name] = gl.getUniformLocation(p, u.name); } prog[k] = { p, U }; }
    const buf = (data, target) => { const b = gl.createBuffer(); gl.bindBuffer(target || gl.ARRAY_BUFFER, b); gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
    /** A vertex array over one interleaved buffer: layout [[location, size], …]. */
    function vao(data, layout, idx) { const v = gl.createVertexArray(); gl.bindVertexArray(v); const b = buf(data), stride = layout.reduce((s, l) => s + l[1], 0) * 4; let off = 0; for (const [loc, size] of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); off += size * 4; }
      let ib = null; if (idx) ib = buf(idx, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); return { v, b, ib, n: idx ? idx.length : data.length / (stride / 4), indexed: !!idx, free() { gl.deleteVertexArray(v); gl.deleteBuffer(b); if (ib) gl.deleteBuffer(ib); } }; }

    const S = { dem: null, land: null, hull: null, showHull: false, vp: null, rect: null, force: null, views: [], tex: gl.createTexture(), over: 0.85, contour: 1, turbines: [], machine: null, windFrom: 270, model: null, civil: null, strips: null, trees: [], markers: null, receptors: [], entrance: null,
      cam: { tx: 0, ty: 0, tz: 0, yaw: 0.6, pitch: 0.55, dist: 6000 }, sun: [0.4, 0.7, 0.5], light: 1, t0: performance.now(), showTrees: true, showLabels: true, selected: -1, cleared: null, spin: true };
    gl.bindTexture(gl.TEXTURE_2D, S.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const api = { state: S, onPick: null, onViewChange: null, gl };

    /* ---------------------------------------------------------------- the ground */
    api.setSite = (dem) => {
      S.dem = dem; const n = dem.n, H = dem.H, c = dem.cell, v = new Float32Array(n * n * 7), idx = new Uint32Array((n - 1) * (n - 1) * 6);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = i + n * j, o = k * 7, i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1), gx = (H[i1 + n * j] - H[i0 + n * j]) / ((i1 - i0) * c), gz = (H[i + n * j1] - H[i + n * j0]) / ((j1 - j0) * c), l = Math.hypot(gx, 1, gz);
        v[o] = i * c - dem.half; v[o + 1] = H[k]; v[o + 2] = j * c - dem.half; v[o + 3] = -gx / l; v[o + 4] = 1 / l; v[o + 5] = -gz / l; v[o + 6] = dem.canopy[k]; }
      let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = i + n * j; idx[q++] = a; idx[q++] = a + n; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + n; idx[q++] = a + n + 1; }
      if (S.land) S.land.free(); S.land = vao(v, [[0, 3], [1, 3], [2, 1]], idx);
      // the canopy as a surface: the ground and the canopy height model together, just under the ground where there is no forest
      const hv = new Float32Array(n * n * 7), T = (i, j) => H[i + n * j] + dem.canopy[i + n * j] - 0.3;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = i + n * j, o = k * 7, i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1), gx = (T(i1, j) - T(i0, j)) / ((i1 - i0) * c), gz = (T(i, j1) - T(i, j0)) / ((j1 - j0) * c), l = Math.hypot(gx, 1, gz);
        hv[o] = i * c - dem.half; hv[o + 1] = T(i, j); hv[o + 2] = j * c - dem.half; hv[o + 3] = -gx / l; hv[o + 4] = 1 / l; hv[o + 5] = -gz / l; hv[o + 6] = dem.canopy[k]; }
      if (S.hull) S.hull.free(); S.hull = vao(hv, [[0, 3], [1, 3], [2, 1]], idx); S.vp = null;
      S.cam = { tx: 0, ty: Site.height(dem, 0, 0), tz: 0, yaw: 0.55, pitch: 0.5, dist: dem.size * 0.95 }; S.cleared = null; buildTrees();
    };
    api.setOverlay = (cv, alpha) => { gl.bindTexture(gl.TEXTURE_2D, S.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (alpha != null) S.over = alpha; };

    /* ---------------------------------------------------------------- trees */
    function treeMesh(kind) { const v = [], sides = 6, put = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (const p of [a, b, c]) v.push(p[0], p[1], p[2], nx, ny, nz); };
      const ring = (y, r) => Array.from({ length: sides }, (_, i) => [Math.cos(i / sides * 6.2832) * r, y, Math.sin(i / sides * 6.2832) * r]);
      const levels = kind ? [[0.28, 0.5], [0.62, 0.5], [1, 0.02]] : [[0.12, 0.5], [1, 0.0]], lo = ring(kind ? 0.28 : 0.12, kind ? 0.32 : 0.5); let prev = lo;
      for (let q = 1; q < levels.length; q++) { const cur = ring(levels[q][0], levels[q][1]); for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; put(prev[i], cur[i], prev[j]); if (levels[q][1] > 0.03) put(prev[j], cur[i], cur[j]); } prev = cur; }
      if (kind) { const mid = ring(0.62, 0.5); for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; put(lo[i], mid[i], lo[j]); put(lo[j], mid[i], mid[j]); } }
      return new Float32Array(v); }
    const TREE = [treeMesh(0), treeMesh(1)];
    function buildTrees() {
      for (const t of S.trees) { gl.deleteVertexArray(t.v); gl.deleteBuffer(t.b); gl.deleteBuffer(t.ib); } S.trees = []; const dem = S.dem; if (!dem) return;
      const sp = Math.max(24, dem.size / 270), r = Site.rng(dem.seed || 11), inst = [[], []], cm = S.cleared, cn = cm ? cm.n : 0;
      for (let z = -dem.half + sp / 2; z < dem.half; z += sp) for (let x = -dem.half + sp / 2; x < dem.half; x += sp) { const px = x + (r() - 0.5) * sp * 0.9, pz = z + (r() - 0.5) * sp * 0.9, h = Site.sample(dem, dem.canopy, px, pz), k = r(), k2 = r(); if (h < 3) continue;
        if (cm && cm.m[clamp(Math.floor((px + dem.half) / dem.size * cn), 0, cn - 1) + cn * clamp(Math.floor((pz + dem.half) / dem.size * cn), 0, cn - 1)]) continue;
        const kind = k < 0.3 + 0.4 * clamp((Site.height(dem, px, pz) - dem.min) / (dem.max - dem.min || 1), 0, 1) ? 0 : 1, hh = h * (0.75 + 0.5 * k2); inst[kind].push(px, Site.height(dem, px, pz) - 0.5, pz, hh, hh * (kind ? 0.75 : 0.42) * (sp / 26), k2); }
      for (let kind = 0; kind < 2; kind++) { if (!inst[kind].length) continue; const v = gl.createVertexArray(); gl.bindVertexArray(v); const b = buf(TREE[kind]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        const ib = buf(new Float32Array(inst[kind])); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(2, 1); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(3, 1); gl.bindVertexArray(null);
        S.trees.push({ v, b, ib, kind, verts: TREE[kind].length / 6, count: inst[kind].length / 6 }); }
    }

    /* ---------------------------------------------------------------- the turbine */
    api.loadModel = async (url, St, colors) => {
      const glb = St.readGLB(await (await fetch(url)).arrayBuffer()), sp = St.split(glb, { node: 'rotor' }), group = (parts) => { const by = new Map(); for (const p of parts) { let g = by.get(p.material); if (!g) by.set(p.material, g = []); for (const i of p.idx) { const k = i * 9; g.push(p.v[k], p.v[k + 1], p.v[k + 2], p.v[k + 3], p.v[k + 4], p.v[k + 5]); } }
        return [...by].map(([mat, v]) => ({ mesh: vao(new Float32Array(v), [[0, 3], [1, 3]]), color: (colors && colors[mat]) || [0.8, 0.8, 0.8] })); };
      const bb = St.bounds(sp.moving); S.model = { fixed: group(sp.fixed), moving: group(sp.moving), pivot: sp.pivot, hub: sp.pivot[1], radius: Math.max(bb[1][0] - sp.pivot[0], bb[1][1] - sp.pivot[1]) };
    };
    const box = (() => { const v = [], f = [[0, 0, 1, [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [0, 0, -1, [1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [1, 0, 0, [1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [-1, 0, 0, [-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [0, 1, 0, [-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]];
      for (const [nx, ny, nz, a, b, c, d] of f) for (const p of [a, b, c, a, c, d]) v.push(p[0] * 0.5, p[1] * 0.5 + 0.5, p[2] * 0.5, nx, ny, nz); return vao(new Float32Array(v), [[0, 3], [1, 3]]); })();
    api.setTurbines = (list, machine, windFrom) => { S.turbines = (list || []).map((p) => ({ ...p, y: Site.height(S.dem, p.x, p.z) })); S.machine = machine; if (windFrom != null) S.windFrom = windFrom; };
    api.setMarkers = (m) => { S.views = (m.views || []).map((v) => ({ ...v, y: Site.height(S.dem, v.x, v.z) })); S.receptors = (m.receptors || []).map((r) => ({ ...r, y: Site.height(S.dem, r.x, r.z) })); S.entrance = m.entrance ? { ...m.entrance, y: Site.height(S.dem, m.entrance.x, m.entrance.z) } : null; };

    /* ---------------------------------------------------------------- roads and pads, on the ground */
    api.setCivil = (civ) => {
      S.civil = civ; if (S.strips) { S.strips.free(); S.strips = null; } const dem = S.dem; if (!dem) return;
      const cn = 1024, m = new Uint8Array(cn * cn), stamp = (x, z, rad) => { const r = Math.max(1, Math.ceil(rad / dem.size * cn)), ci = Math.floor((x + dem.half) / dem.size * cn), cj = Math.floor((z + dem.half) / dem.size * cn); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const i = ci + a, j = cj + b; if (i >= 0 && j >= 0 && i < cn && j < cn && a * a + b * b <= r * r) m[i + cn * j] = 1; } };
      for (const t of S.turbines) stamp(t.x, t.z, 30);
      if (civ) {
        const v = [], C = civ.criteria, Y = (x, z) => Site.height(dem, x, z), quad = (a, b, c, d, col) => { for (const p of [a, b, c, a, c, d]) v.push(p[0], Y(p[0], p[1]), p[1], col[0], col[1], col[2], col[3]); };
        const ROAD = [0.80, 0.74, 0.62, 1], CUT = [0.86, 0.33, 0.22, 0.9], FILL = [0.25, 0.5, 0.92, 0.9], PAD = [0.72, 0.68, 0.6, 1], YARD = [0.62, 0.64, 0.7, 1], HELD = [0.79, 0.93, 0.62, 1];
        // each road: the formation, and beside it the side slopes out to their daylight lines (red in cut, blue in fill)
        for (const r of civ.roads) for (let i = 1; i < r.s.length; i++) { const L = r.left[i], Rr = r.right[i], pl = r.left[i - 1], pr = r.right[i - 1], dl = r.dayL[i], dr = r.dayR[i], pdl = r.dayL[i - 1], pdr = r.dayR[i - 1];
          quad(pr, Rr, L, pl, ROAD); if (dl[3] > 0.5 || pdl[3] > 0.5) quad(pl, L, dl, pdl, dl[2] ? CUT : FILL); if (dr[3] > 0.5 || pdr[3] > 0.5) quad(pdr, dr, Rr, pr, dr[2] ? CUT : FILL);
          stamp(r.x[i], r.z[i], r.half[i] + Math.max(dl[3], dr[3]) + C.clearing); }
        const pad = (p, col) => { const c = p.corners, nu = 6, nv = 4, at = (u, w) => [c[0][0] + (c[1][0] - c[0][0]) * u + (c[3][0] - c[0][0]) * w, c[0][1] + (c[1][1] - c[0][1]) * u + (c[3][1] - c[0][1]) * w];
          for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) quad(at(a / nu, b / nv), at((a + 1) / nu, b / nv), at((a + 1) / nu, (b + 1) / nv), at(a / nu, (b + 1) / nv), col);
          if (p.daylight) { const per = []; for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4], st = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)); for (let q = 0; q < st; q++) per.push([a[0] + (b[0] - a[0]) * q / st, a[1] + (b[1] - a[1]) * q / st]); }
            if (per.length === p.daylight.length) for (let q = 0; q < per.length; q++) { const q1 = (q + 1) % per.length, d0 = p.daylight[q], d1 = p.daylight[q1]; if (d0[3] > 0.5 || d1[3] > 0.5) quad(per[q], per[q1], d1, d0, d1[2] ? CUT : FILL); } }
          stamp(p.cx, p.cz, Math.hypot(p.L, p.W) / 2 + 8 + (p.daylight ? Math.max(...p.daylight.map((q) => q[3])) : 0)); };
        for (const p of civ.pads) pad(p, p.fixed ? HELD : PAD); if (civ.yard) pad(civ.yard, civ.yard.fixed ? HELD : YARD);
        if (v.length) S.strips = vao(new Float32Array(v), [[0, 3], [1, 4]]);
      }
      S.cleared = { n: cn, m }; buildTrees();
    };
    api.setSun = (el, az) => { const e = clamp(el, -5, 90) * RAD, a = az * RAD, c = Math.cos(e); S.sun = [Math.sin(a) * c, Math.max(0.06, Math.sin(e)), -Math.cos(a) * c]; S.light = clamp(0.35 + Math.sin(e) * 1.1, 0.3, 1.05); };

    /* ---------------------------------------------------------------- the camera, and pointing at the ground */
    const eye = () => { const c = S.cam, cp = Math.cos(c.pitch); return [c.tx + Math.sin(c.yaw) * cp * c.dist, c.ty + Math.sin(c.pitch) * c.dist, c.tz + Math.cos(c.yaw) * cp * c.dist]; };
    let VP = null, INV = null;
    /** Where the picture is drawn, in CSS pixels of the canvas: the frame the page gives a viewpoint, or all of it. */
    const area = () => (S.force ? { x: 0, y: 0, w: S.force.w, h: S.force.h } : S.vp && S.rect ? S.rect : { x: 0, y: 0, w: canvas.clientWidth || 2, h: canvas.clientHeight || 2 });
    api.setViewpoint = (v) => { S.vp = v ? { ...v, y: Site.height(S.dem, v.x, v.z) + (v.eye || 1.7) } : null; };
    function matrices() { const A = area();
      if (S.vp) { const v = S.vp, b = v.bearing * RAD, p = v.pitch * RAD, cp = Math.cos(p), e = [v.x, v.y, v.z], asp = A.w / A.h, vf = 2 * Math.atan(Math.tan(v.hfov * RAD / 2) / asp);
        VP = M.mul(M.persp(vf, asp, 1.2, S.dem.size * 3), M.look(e, [e[0] + Math.sin(b) * cp, e[1] + Math.sin(p), e[2] - Math.cos(b) * cp], [0, 1, 0])); INV = M.inv(VP); return e; }
      const c = S.cam, e = eye(), w = A.w, h = A.h; VP = M.mul(M.persp(40 * RAD, w / h, Math.max(4, c.dist * 0.02), Math.max(30000, c.dist * 8 + S.dem.size * 3)), M.look(e, [c.tx, c.ty, c.tz], [0, 1, 0]));
      // vertical exaggeration: heights stretched about the level the camera looks at, so the view does not drift; the ray a click casts is unstretched by the same matrix
      const ex = S.exag || 1; if (ex !== 1) { const X = new Float32Array([1, 0, 0, 0, 0, ex, 0, 0, 0, 0, 1, 0, 0, c.ty * (1 - ex), 0, 1]); VP = M.mul(VP, X); }
      INV = M.inv(VP); return e; }
    function ray(px, py) { const r = canvas.getBoundingClientRect(), A = area(), x = (px - r.left - A.x) / A.w * 2 - 1, y = 1 - (py - r.top - A.y) / A.h * 2, un = (z) => { const v = [x, y, z, 1], o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) o[i] = INV[i] * v[0] + INV[4 + i] * v[1] + INV[8 + i] * v[2] + INV[12 + i] * v[3]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
      const a = un(-1), b = un(1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]); return { o: a, d: [d[0] / l, d[1] / l, d[2] / l] }; }
    api.pick = (px, py) => { const dem = S.dem; if (!dem || !INV) return null; const { o, d } = ray(px, py), step = dem.cell * 0.5; let t0 = 0;
      for (let t = 0; t < dem.size * 6; t += step) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; if (Math.abs(x) <= dem.half && Math.abs(z) <= dem.half && y <= Site.height(dem, x, z)) { let a = t0, b = t; for (let q = 0; q < 20; q++) { const m = (a + b) / 2, mx = o[0] + d[0] * m, mz = o[2] + d[2] * m; if (o[1] + d[1] * m <= Site.height(dem, mx, mz)) b = m; else a = m; } const x1 = o[0] + d[0] * b, z1 = o[2] + d[2] * b; return { x: x1, z: z1, y: Site.height(dem, x1, z1) }; } t0 = t; }
      return null; };
    api.project = (x, y, z) => { const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15]; if (w <= 0) return null; return [(VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w, w]; };
    api.lookAt = (x, z, dist) => { S.cam.tx = x; S.cam.tz = z; S.cam.ty = Site.height(S.dem, x, z); if (dist) S.cam.dist = dist; };
    api.plan = () => { S.cam.pitch = 1.553; S.cam.yaw = 0; S.cam.tx = 0; S.cam.tz = 0; S.cam.dist = S.dem.size * 1.42; };
    api.home = () => { S.cam = { tx: 0, ty: Site.height(S.dem, 0, 0), tz: 0, yaw: 0.55, pitch: 0.5, dist: S.dem.size * 0.95 }; };

    const ptr = new Map(); let moved = 0, pinch = 0;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey }); moved = 0; pinch = 0; });
    canvas.addEventListener('pointermove', (e) => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y, c = S.cam; moved += Math.abs(dx) + Math.abs(dy);
      const pan = (mx, my) => { const k = c.dist / canvas.clientHeight * 1.1, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw); c.tx -= (cy * mx + sy * my) * k; c.tz -= (-sy * mx + cy * my) * k; if (S.dem) { c.tx = clamp(c.tx, -S.dem.half, S.dem.half); c.tz = clamp(c.tz, -S.dem.half, S.dem.half); c.ty = Site.height(S.dem, c.tx, c.tz); } };
      if (ptr.size === 2) { const o = [...ptr.entries()].find(([id]) => id !== e.pointerId)[1], d = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (pinch) c.dist = clamp(c.dist * pinch / d, 120, S.dem.size * 3); pinch = d; pan(dx / 2, dy / 2); }
      else if (S.vp) { const v = S.vp, k = v.hfov / area().w; v.bearing = (((v.bearing - dx * k) % 360) + 360) % 360; v.pitch = clamp(v.pitch + dy * k, -30, 45); if (api.onViewChange) api.onViewChange(v); }
      else if (p.b === 2 || p.b === 1 || p.shift) pan(dx, dy); else { c.yaw -= dx * 0.005; c.pitch = clamp(c.pitch + dy * 0.004, 0.06, 1.553); }
      p.x = e.clientX; p.y = e.clientY; });
    const up = (e) => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (p && moved < 5 && p.b === 0 && api.onPick) { const hit = api.pick(e.clientX, e.clientY); if (hit) api.onPick(hit, e); } };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', (e) => ptr.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (!S.dem) return; if (S.vp) { S.vp.hfov = clamp(S.vp.hfov * Math.exp(e.deltaY * 0.0008), 10, 120); if (api.onViewChange) api.onViewChange(S.vp); return; } S.cam.dist = clamp(S.cam.dist * Math.exp(e.deltaY * 0.0012), 120, S.dem.size * 3); }, { passive: false });

    /* ---------------------------------------------------------------- a frame */
    const HAZE = [0.72, 0.80, 0.86], ZEN = [0.24, 0.46, 0.74];
    function common(P, e) { gl.useProgram(P.p); const U = P.U, k = S.light; if (U.uVP) gl.uniformMatrix4fv(U.uVP, false, VP); if (U.uSun) gl.uniform3fv(U.uSun, S.sun); if (U.uEye) gl.uniform3fv(U.uEye, e); if (U.uHaze) gl.uniform3f(U.uHaze, HAZE[0] * k, HAZE[1] * k, HAZE[2] * k);
      if (U.uLight) gl.uniform3f(U.uLight, 0.95 * k, 0.9 * k, 0.8 * k); if (U.uAmb) gl.uniform1f(U.uAmb, 0.42 * k + 0.05); if (U.uFog) gl.uniform1f(U.uFog, 0.55 / (S.dem.size * 1.6)); if (U.uCurv) { if (S.vp) gl.uniform3f(U.uCurv, S.vp.x, S.vp.z, 1 / (2 * EARTH)); else gl.uniform3f(U.uCurv, 0, 0, 0); } return U; }
    api.frame = () => {
      const dpr = S.force ? 1 : Math.min(2, window.devicePixelRatio || 1), w = S.force ? S.force.w : Math.max(2, Math.round(canvas.clientWidth * dpr)), h = S.force ? S.force.h : Math.max(2, Math.round(canvas.clientHeight * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h); gl.clearColor(0.05, 0.09, 0.1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); if (!S.dem || !S.land) return;
      const A = area(); if (S.vp && S.rect && !S.force) { const x = Math.round(A.x * dpr), y = Math.round(h - (A.y + A.h) * dpr), ww = Math.round(A.w * dpr), hh = Math.round(A.h * dpr); gl.viewport(x, y, ww, hh); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, ww, hh); }
      const e = matrices(), k = S.light, now = (performance.now() - S.t0) / 1000;
      gl.disable(gl.DEPTH_TEST); gl.useProgram(prog.sky.p); gl.uniformMatrix4fv(prog.sky.U.uInv, false, INV); gl.uniform3fv(prog.sky.U.uSun, S.sun); gl.uniform3f(prog.sky.U.uHaze, HAZE[0] * k, HAZE[1] * k, HAZE[2] * k); gl.uniform3f(prog.sky.U.uZen, ZEN[0] * k, ZEN[1] * k, ZEN[2] * k); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      let U = common(prog.land, e); gl.uniform1f(U.uSize, S.dem.size); gl.uniform1f(U.uOver, S.over); gl.uniform1f(U.uContour, S.contour); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.tex); gl.uniform1i(U.uTex, 0);
      gl.bindVertexArray(S.land.v); gl.drawElements(gl.TRIANGLES, S.land.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.CULL_FACE);
      if (S.hull && (S.vp || S.showHull) && S.showTrees) { U = common(prog.hull, e); gl.uniform1f(U.uClear, S.vp ? S.vp.clearing || 0 : 0); gl.bindVertexArray(S.hull.v); gl.drawElements(gl.TRIANGLES, S.hull.n, gl.UNSIGNED_INT, 0); }
      if (S.strips) { U = common(prog.flat, e); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); gl.bindVertexArray(S.strips.v); gl.drawArrays(gl.TRIANGLES, 0, S.strips.n); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); }
      if (S.showTrees && S.trees.length) { U = common(prog.tree, e); gl.uniform1f(U.uClear, S.vp ? (S.vp.clearing || 0) + 8 : -1); for (const t of S.trees) { if (t.kind) { gl.uniform3f(U.uA, 0.20, 0.36, 0.14); gl.uniform3f(U.uB, 0.34, 0.46, 0.16); } else { gl.uniform3f(U.uA, 0.09, 0.22, 0.13); gl.uniform3f(U.uB, 0.15, 0.30, 0.16); } gl.bindVertexArray(t.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, t.verts, t.count); } }
      U = common(prog.solid, e);
      const draw = (mesh, m, col) => { gl.uniformMatrix4fv(U.uM, false, m); gl.uniform3fv(U.uColor, col); gl.bindVertexArray(mesh.v); gl.drawArrays(gl.TRIANGLES, 0, mesh.n); };
      if (S.model && S.machine) { const mo = S.model, sT = S.machine.hub / mo.hub, sR = (S.machine.d / 2) / mo.radius, yaw = Math.PI - S.windFrom * RAD;
        S.turbines.forEach((t, i) => { const base = M.trs(t.x, t.y, t.z, yaw, sT, sT, sT), tint = i === S.selected ? [1, 0.85, 0.35] : null; for (const g of mo.fixed) draw(g.mesh, base, tint || g.color);
          const spin = S.spin ? -(now * 9 / 60 * 6.2832 + i * 1.7) : i * 1.7, rot = M.mul(base, M.mul(M.t(mo.pivot[0], mo.pivot[1], mo.pivot[2]), M.mul(M.rz(spin), M.mul(M.trs(0, 0, 0, 0, sR / sT, sR / sT, 1), M.t(-mo.pivot[0], -mo.pivot[1], -mo.pivot[2]))))); for (const g of mo.moving) draw(g.mesh, rot, tint || g.color); }); }
      // from the air a dwelling is a marker, larger than life; from a viewpoint it is the size of a house, and the one the viewer stands at is left out
      if (S.vp) { for (const r of S.receptors) if (Math.hypot(r.x - S.vp.x, r.z - S.vp.z) > 20) { draw(box, M.trs(r.x, r.y, r.z, 0.3, 11, 5, 8), [0.96, 0.9, 0.78]); draw(box, M.trs(r.x, r.y + 5, r.z, 0.3, 12, 2.4, 6), [0.5, 0.22, 0.18]); } }
      else for (const r of S.receptors) { draw(box, M.trs(r.x, r.y, r.z, 0.3, 22, 11, 16), r.bad ? [0.95, 0.3, 0.25] : [0.96, 0.9, 0.78]); draw(box, M.trs(r.x, r.y + 11, r.z, 0.3, 24, 5, 12), [0.5, 0.22, 0.18]); }
      if (S.entrance && !S.vp) draw(box, M.trs(S.entrance.x, S.entrance.y, S.entrance.z, 0, 6, 70, 6), [1, 0.62, 0.2]);
      if (!S.vp) for (const v of S.views) draw(box, M.trs(v.x, v.y, v.z, 0, 9, 46, 9), v.on ? [0.79, 0.93, 0.62] : [0.3, 0.62, 0.42]);
      gl.bindVertexArray(null); gl.disable(gl.SCISSOR_TEST); if (S.force) return;
      if (labels) { const items = []; if (S.showLabels) { const top = S.machine ? S.machine.tip + 14 : 150; S.turbines.forEach((t, i) => items.push([t.id || 'T' + (i + 1), t.x, t.y + top, t.z, 'wl-t' + (i === S.selected ? ' sel' : '') + (t.bad ? ' bad' : '')])); for (const r of S.receptors) items.push([r.id, r.x, r.y + 26, r.z, 'wl-r' + (r.bad ? ' bad' : '')]); if (S.entrance) items.push(['Entrance', S.entrance.x, S.entrance.y + 78, S.entrance.z, 'wl-e']); if (!S.vp) for (const v of S.views) items.push([v.id, v.x, v.y + 52, v.z, 'wl-v' + (v.on ? ' sel' : '')]); }
        while (labels.children.length > items.length) labels.lastChild.remove(); while (labels.children.length < items.length) labels.appendChild(document.createElement('span'));
        items.forEach((it, i) => { const el = labels.children[i], p = api.project(it[1], it[2], it[3]); if (!p || Math.abs(p[0]) > 1.05 || Math.abs(p[1]) > 1.05) { el.style.display = 'none'; return; } el.style.display = ''; if (el.textContent !== it[0]) el.textContent = it[0]; if (el.className !== it[4]) el.className = it[4]; el.style.transform = `translate(${(A.x + (p[0] + 1) / 2 * A.w).toFixed(1)}px, ${(A.y + (1 - p[1]) / 2 * A.h).toFixed(1)}px) translate(-50%, -100%)`; }); }
    };
    /** The picture as it stands, w × h pixels, as a JPEG data URL: drawn again at that size, with no labels. */
    api.snapshot = (w, h) => { S.force = { w: Math.round(w), h: Math.round(h) }; let url = ''; try { api.frame(); url = canvas.toDataURL('image/jpeg', 0.9); } finally { S.force = null; api.frame(); } return url; };
    let running = false; api.start = () => { if (running) return; running = true; const loop = () => { if (!running) return; try { api.frame(); } catch (err) { running = false; console.error(err); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); };
    return api;
  }
  root.WindView = { create };
})(typeof self !== 'undefined' ? self : this);
