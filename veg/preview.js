/* Procedural Vegetation Engine — specimen preview (VegPreview).
 *
 * A small, self-contained WebGL2 renderer for ONE plant: orbit by drag, zoom by wheel or pinch, a ground disc
 * with a 1 m grid so size reads, and the plant's own materials — bark, dead wood, the textured foliage cards
 * and crown masses from the shared foliage atlas (veg/atlas.js), and vertex-coloured fronds. It shares no GL
 * state with the landscape renderer, so a preview never disturbs the scene. Used by the Plant Studio.
 *
 *   new VegPreview(canvas, { atlas })   atlas = { width, height, pixels } from VegAtlas.buildAtlas()
 */
(function (root) {
  'use strict';
  const VS = `#version 300 es
in vec3 aPos;in vec3 aNorm;in vec2 aUV;in float aPart;in float aAO;
uniform mat4 uMVP;uniform float uScale;
out vec3 vN;out vec2 vUV;out float vPart;out float vAO;out vec3 vP;
void main(){vec3 p=aPos*uScale;vP=p;vN=aNorm;vUV=aUV;vPart=aPart;vAO=aAO;gl_Position=uMVP*vec4(p,1.);}`;
  const FS = `#version 300 es
precision highp float;
in vec3 vN;in vec2 vUV;in float vPart;in float vAO;in vec3 vP;
uniform vec3 uLeafA;uniform vec3 uLeafB;uniform vec3 uBark;uniform vec3 uDead;uniform vec3 uLight;uniform vec3 uEye;uniform int uGround;
uniform sampler2D uAtlas;uniform int uHasAtlas;uniform vec4 uProj;uniform float uProjScale;uniform vec3 uAvg;uniform vec4 uRecolor;uniform float uHeight;
out vec4 frag;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h(i.xy+i.z*7.1),b=h(i.xy+vec2(1,0)+i.z*7.1),c=h(i.xy+vec2(0,1)+i.z*7.1),d=h(i.xy+vec2(1,1)+i.z*7.1);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
vec3 recolor(vec3 b){if(uRecolor.a<=0.)return b;float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;return mix(b,uRecolor.rgb*(dot(b,vec3(.3,.59,.11))/lt),uRecolor.a);}
void main(){
 if(uGround==1){float d=length(vP.xz);vec2 g=abs(fract(vP.xz)-.5);float line=step(.485,max(g.x,g.y));
  vec3 c=mix(vec3(.17,.20,.15),vec3(.25,.29,.22),line*.6)*(1.-smoothstep(.6,1.,d/uDead.x))*(.85+.15*n3(vec3(vP.xz*3.,0.)));frag=vec4(c,1.);return;}
 vec3 n=normalize(vN);bool leaf=vPart>1.5;vec3 V=normalize(uEye-vP);
 vec3 base;float alpha=1.;
 if(vPart<.5){float s=n3(vec3(vUV.x*14.,vUV.y*.35,0.)),f=h(floor(vec2(vUV.x*28.,vUV.y*1.4)));base=uBark*(.62+.38*s+.18*f);}
 else if(vPart<1.5)base=uDead*(.8+.3*n3(vP*18.));
 else if(vPart<2.5){
  vec3 wp=vP*uProjScale;vec3 an=abs(n);vec2 pc=an.y>max(an.x,an.z)?wp.xz:(an.x>an.z?wp.zy:wp.xy);
  vec4 t=uHasAtlas==1?texture(uAtlas,uProj.xy+fract(pc)*(uProj.zw-uProj.xy)):vec4(uAvg,1.);
  base=mix(uAvg*.7,t.rgb,t.a*.85)*mix(.78,1.12,n3(vP*1.6));base=recolor(base);}
 else if(vPart<3.5){
  vec4 t=uHasAtlas==1?texture(uAtlas,vUV):vec4(uAvg,1.);
  // as the landscape: alpha held up in the coarser mipmaps (fine needles would vanish), and a card faded as it turns edge-on
  vec2 sz=vUV*vec2(textureSize(uAtlas,0));float lod=max(0.,.5*log2(max(dot(dFdx(sz),dFdx(sz)),dot(dFdy(sz),dFdy(sz)))));
  vec3 fn=normalize(cross(dFdx(vP),dFdy(vP)));if(t.a*(1.+lod*.28)*smoothstep(.06,.32,abs(dot(fn,V)))<.5)discard;
  base=t.rgb;float v1=n3(vP*1.7),v2=n3(vP*.38+7.3);base*=mix(.8,1.15,v1);base=mix(base,base*vec3(1.12,1.04,.74),smoothstep(.55,.9,v2)*.45);
  base=mix(base*vec3(.74,.84,.88),base,smoothstep(.15,.7,vAO));
  float age=clamp(fract(vPart)/.45,0.,1.);base=mix(base,base*vec3(1.02,.9,.52),age*.55)*(1.-.18*age);base=recolor(base);}
 else if(vPart<4.5)base=uLeafA*(.85+.25*h(floor(vP.xz*8.)));
 else base=mix(uLeafA,uLeafB,clamp(vUV.x,0.,1.))*clamp(vUV.y,.5,1.3);
 if(leaf&&dot(n,V)<0.&&vPart>2.5)n=-n;
 float ndl=dot(n,normalize(uLight)),diff=leaf?clamp((ndl+.45)/1.45,0.,1.):max(ndl,0.);
 vec3 amb=mix(vec3(.30,.29,.22),vec3(.54,.64,.72),n.y*.5+.5)*(.42+.58*vAO);
 vec3 c=base*(amb*.8+vec3(1.,.96,.88)*diff*.95*(leaf?mix(.35,1.,smoothstep(.2,.85,vAO)):mix(.55,1.,vAO)));
 if(leaf){float tr=pow(max(dot(-V,normalize(uLight)),0.),4.)*.35;c+=base*vec3(1.,1.05,.6)*tr;}
 frag=vec4(pow(c,vec3(.9)),alpha);}`;

  function mat4Persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / a; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; }
  function lookAt(e, c) {
    let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], l = Math.hypot(...z); z = z.map((v) => v / l);
    let x = [z[2], 0, -z[0]]; l = Math.hypot(...x) || 1; x = x.map((v) => v / l);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
  }
  function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }

  class VegPreview {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      const gl = (this.gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }));
      if (!gl) throw new Error('WebGL 2 unavailable for the preview');
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const p = (this.prog = gl.createProgram()); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      this.yaw = 0.6; this.pitch = 0.18; this.zoom = 1; this.model = null; this.lod = 0; this.height = 1; this.autoTurn = false;
      this.ground = this._upload(this._disc());
      this.atlas = null; if (opts.atlas) this.setAtlas(opts.atlas);
      this._wire();
    }
    setAtlas(a) {
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, a.width, a.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, a.pixels); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (this.atlas) gl.deleteTexture(this.atlas.tex);
      this.atlas = { tex: t, avg: a.avg || {} };
    }
    _disc() { const v = [], n = 48; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; v.push(0, 0, 0, 0, 1, 0, 0, 0, 0, 1, Math.cos(b), 0, Math.sin(b), 0, 1, 0, 0, 0, 0, 1, Math.cos(a), 0, Math.sin(a), 0, 1, 0, 0, 0, 0, 1); } return new Float32Array(v); }
    _upload(arr) {
      const gl = this.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      [['aPos', 3, 0], ['aNorm', 3, 12], ['aUV', 2, 24], ['aPart', 1, 32], ['aAO', 1, 36]].forEach(([n, c, o]) => { const l = gl.getAttribLocation(this.prog, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 40, o); });
      gl.bindVertexArray(null); return { vao, vb, count: arr.length / 10 };
    }
    _free(m) { if (!m) return; this.gl.deleteVertexArray(m.vao); this.gl.deleteBuffer(m.vb); }
    setPlant(plant, material) {
      if (this.model) this.model.forEach((m) => this._free(m));
      this.model = plant.lods.map((a) => this._upload(a));
      this.height = plant.stats.heightM; this.material = material; this.render();
    }
    setMaterial(material) { this.material = material; this.render(); }
    setLod(i) { this.lod = i; this.render(); }
    resetView() { this.yaw = 0.6; this.pitch = 0.18; this.zoom = 1; this.render(); }
    setAutoTurn(on) {
      this.autoTurn = on; if (!on || this._turning) return; this._turning = true;
      let last = performance.now();
      const step = (t) => { if (!this.autoTurn || !this.prog) { this._turning = false; return; } this.yaw += (t - last) * 0.00035; last = t; this.render(); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
    _wire() {
      const c = this.canvas; let drag = null, pinch = null;
      c.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', (e) => { if (!drag) return; this.yaw += (e.clientX - drag[0]) * 0.01; this.pitch = Math.max(-0.15, Math.min(1.45, this.pitch + (e.clientY - drag[1]) * 0.008)); drag = [e.clientX, e.clientY]; this.render(); });
      c.addEventListener('pointerup', () => { drag = null; });
      c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.08, Math.min(4, this.zoom * Math.exp(e.deltaY * 0.0015))); this.render(); }, { passive: false });
      c.addEventListener('touchmove', (e) => { if (e.touches.length !== 2) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) this.zoom = Math.max(0.08, Math.min(4, this.zoom * pinch / d)); pinch = d; this.render(); }, { passive: true });
      c.addEventListener('touchend', () => { pinch = null; });
    }
    render() {
      const gl = this.gl, c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0.07, 0.1, 0.1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      if (!this.model) return;
      const H = this.height, dist = H * 1.75 * this.zoom + 0.4, tgt = [0, H * (this.focus != null ? this.focus : 0.45 - 0.3 * Math.max(0, 0.5 - this.zoom)), 0]; // focus: an optional height to look at, × H
      const eye = [tgt[0] + Math.cos(this.pitch) * Math.sin(this.yaw) * dist, tgt[1] + Math.sin(this.pitch) * dist, tgt[2] + Math.cos(this.pitch) * Math.cos(this.yaw) * dist];
      const mvp = mul(mat4Persp(0.7, w / h, Math.max(0.01, dist * 0.02), dist * 6 + H * 2), lookAt(eye, tgt));
      const M = this.material || {}, U = (n) => gl.getUniformLocation(this.prog, n);
      gl.useProgram(this.prog); gl.uniformMatrix4fv(U('uMVP'), false, mvp);
      gl.uniform3fv(U('uLeafA'), M.leafA || [0.2, 0.35, 0.15]); gl.uniform3fv(U('uLeafB'), M.leafB || [0.35, 0.5, 0.2]); gl.uniform3fv(U('uBark'), M.bark || [0.3, 0.22, 0.17]);
      gl.uniform3fv(U('uLight'), [0.5, 0.85, 0.35]); gl.uniform3fv(U('uEye'), eye); gl.uniform1f(U('uHeight'), H);
      const has = !!(this.atlas && M.proj);
      gl.uniform1i(U('uHasAtlas'), has ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, has ? this.atlas.tex : null); gl.uniform1i(U('uAtlas'), 0);
      gl.uniform4fv(U('uProj'), M.proj || [0, 0, 1, 1]); gl.uniform1f(U('uProjScale'), M.projScale || 0.4);
      gl.uniform3fv(U('uAvg'), (this.atlas && M.atlas && this.atlas.avg[M.atlas]) || M.leafA || [0.2, 0.32, 0.15]);
      gl.uniform4fv(U('uRecolor'), M.recolor || [0, 0, 0, 0]);
      // ground disc, radius ~ crown + margin
      const R = Math.max(1.5, H * 0.6);
      gl.uniform1i(U('uGround'), 1); gl.uniform1f(U('uScale'), R); gl.uniform3fv(U('uDead'), [R, 0, 0]);
      gl.bindVertexArray(this.ground.vao); gl.drawArrays(gl.TRIANGLES, 0, this.ground.count);
      gl.uniform1i(U('uGround'), 0); gl.uniform1f(U('uScale'), H); gl.uniform3fv(U('uDead'), M.dead || [0.42, 0.4, 0.37]);
      const m = this.model[Math.min(this.lod, this.model.length - 1)]; gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); gl.bindVertexArray(null);
    }
    dispose() { this.autoTurn = false; if (this.model) this.model.forEach((m) => this._free(m)); this._free(this.ground); if (this.atlas) this.gl.deleteTexture(this.atlas.tex); this.gl.deleteProgram(this.prog); this.prog = null; this.model = null; }
  }
  root.VegPreview = VegPreview;
})(typeof self !== 'undefined' ? self : this);
