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
uniform mat4 uMVP;uniform float uScale;uniform float uMode;uniform vec3 uLightV;uniform vec4 uWind;
out vec3 vN;out vec2 vUV;out float vPart;out float vAO;out vec3 vP;
void main(){vec3 p=aPos*uScale;
 // presentation (VegPreview view options): a sway in the wind, the plant laid on the ground along the light as its shadow, and the backdrop's own quad
 if(uWind.y>0.){float k=clamp(aPos.y,0.,1.),ph=uWind.x+p.x*.31+p.z*.23,lf=aPart>1.5?1.:.4;p.x+=(sin(ph)+.45*sin(ph*2.7+1.3)*lf)*uWind.y*k*k*uScale*.014;p.z+=cos(ph*.8+.6)*uWind.y*k*k*uScale*.009;}
 vP=p;vN=aNorm;vUV=aUV;vPart=aPart;vAO=aAO;
 if(uMode>.5&&uMode<1.5){p.xz-=uLightV.xz*(p.y/max(uLightV.y,.15));p.y=0.;}
 gl_Position=uMode>1.5?vec4(aPos.xy,.9999,1.):uMVP*vec4(p,1.);}`;
  const FS = `#version 300 es
precision highp float;
in vec3 vN;in vec2 vUV;in float vPart;in float vAO;in vec3 vP;
uniform vec3 uLeafA;uniform vec3 uLeafB;uniform vec3 uBark;uniform vec3 uDead;uniform vec3 uLight;uniform vec3 uEye;uniform int uGround;
uniform sampler2D uAtlas;uniform int uHasAtlas;uniform sampler2D uBarkTex;uniform int uHasBark;uniform vec3 uBarkTint;uniform vec4 uProj;uniform float uProjScale;uniform vec3 uAvg;uniform vec4 uRecolor;uniform float uHeight;
uniform vec3 uSun;uniform vec3 uBgA;uniform vec3 uBgB;uniform vec3 uFloor;uniform vec4 uOpt;uniform vec2 uRes;uniform vec4 uStyle;uniform vec3 uPal[6];
out vec4 frag;
${VegCore.CROWN_CUT}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h(i.xy+i.z*7.1),b=h(i.xy+vec2(1,0)+i.z*7.1),c=h(i.xy+vec2(0,1)+i.z*7.1),d=h(i.xy+vec2(1,1)+i.z*7.1);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
vec3 recolor(vec3 b){if(uRecolor.a<=0.)return b;float s=uRecolor.a,tn=1.;if(s>1.5){tn=floor(s)*.01;s=fract(s);}float lt=dot(uRecolor.rgb,vec3(.3,.59,.11))+1e-3;return mix(b,uRecolor.rgb*(dot(b,vec3(.3,.59,.11))/lt),s)*tn;}
void main(){
 // presentation: 2 the graded backdrop · 1 the floor (a pool of light, a 1 m / 5 m grid, the dark under the crown, fading into the backdrop)
 // · 3 the plant's shadow · 4 the 1.8 m figure. uOpt = grid, view (0 shaded, 1 wood only, 2 clay), shadow strength, crown radius.
 if(uGround==2){vec2 q=gl_FragCoord.xy/uRes;float d=length((q-vec2(.5,.46))*vec2(1.,1.12));frag=vec4(mix(uBgA,uBgB,smoothstep(.04,.78,d)),1.);return;}
 if(uGround==1){float d=length(vP.xz),R=uDead.x;vec2 fw=fwidth(vP.xz)+1e-4;vec2 g=abs(fract(vP.xz-.5)-.5)/fw,g5=abs(fract(vP.xz/5.-.5)-.5)/(fw/5.);
  float line=1.-clamp(min(g.x,g.y),0.,1.),line5=1.-clamp(min(g5.x,g5.y),0.,1.),pool=1.-smoothstep(.04,.66,d/R),far=1.-smoothstep(.3,.95,d/R),grid=uOpt.x*max(line*.5,line5)*far;
  vec3 c=uFloor*(.84+.3*pool)+vec3(.16)*grid;c*=1.-.42*exp(-d*d/(uOpt.w*uOpt.w*.45+.04));
  frag=vec4(c,max(pool*pool*(3.-2.*pool),grid*.5));return;} // the floor is a pool of light that thins out into the backdrop: there is no horizon
 if(uOpt.y>.5&&uOpt.y<1.5&&vPart>1.5)discard;
 if(uGround==3){if(vPart>2.5&&vPart<3.5&&uHasAtlas==1&&texture(uAtlas,vUV).a<.4)discard;frag=vec4(0.,0.,0.,uOpt.z);return;}
 if(uGround==4){float dl=max(dot(normalize(vN),normalize(uLight)),0.);frag=vec4(uStyle.x>0.?mix(uPal[3],uPal[5],.35+.5*dl):vec3(.60,.65,.62)*(.5+.6*dl),1.);return;}
 vec3 n=normalize(vN);bool leaf=vPart>1.5;vec3 V=normalize(uEye-vP);
 vec3 base;float alpha=1.;
 if(vPart<.5){
  if(uHasBark==1){ // a baked bark tile (VegAtlas.BARK_TILES), wrapped and tinted as the landscape does it: twice round the stem, relief from its height
   vec2 uv=vec2(vUV.x*2.,vUV.y/30.*uHeight*.7);vec4 t=texture(uBarkTex,uv);float e=.006,hu=texture(uBarkTex,uv+vec2(e,0.)).a,hv=texture(uBarkTex,uv+vec2(0.,e)).a;
   vec3 T=normalize(cross(n,cross(vec3(0.,1.,0.),n)+vec3(1e-4,0.,0.))),B=cross(n,T);n=normalize(n-(B*(hu-t.a)+T*(hv-t.a))*5.);base=t.rgb*uBarkTint*(.78+.3*t.a);}
  else{float s=n3(vec3(vUV.x*14.,vUV.y*.35,0.)),f=h(floor(vec2(vUV.x*28.,vUV.y*1.4)));base=uBark*(.62+.38*s+.18*f);}}
 else if(vPart<1.5)base=uDead*(.8+.3*n3(vP*18.));
 else if(vPart<2.5){
  vec3 wp=vP*uProjScale;vec3 an=abs(n);vec2 pc=an.y>max(an.x,an.z)?wp.xz:(an.x>an.z?wp.zy:wp.xy);
  vec4 t=uHasAtlas==1?texture(uAtlas,uProj.xy+fract(pc)*(uProj.zw-uProj.xy)):vec4(uAvg,1.);
  if(uHasAtlas==1&&uOpt.y<1.5&&crownGap(vP,normalize(cross(dFdx(vP),dFdy(vP))),V,t.a,length(uEye-vP)))discard;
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
 else if(vPart>7.5)base=vec3(vUV,clamp((fract(vPart)-.05)/.9,0.,1.));
 else base=mix(uLeafA,uLeafB,clamp(vUV.x,0.,1.))*clamp(vUV.y,.5,1.3);
 if(uOpt.y>1.5)base=vec3(.64,.64,.61); // clay: the form without its colours
 bool back=leaf&&dot(n,V)<0.&&vPart>2.5;if(back)n=-n;
 float ndl=dot(n,normalize(uLight)),diff=leaf?clamp((ndl+.45)/1.45,0.,1.):max(ndl,0.);
 if(back)diff=max(diff,.78*clamp((.45-ndl)/1.45,0.,1.)); // a leaf seen from behind with the sun on its other face is lit through, not black
 vec3 amb=mix(vec3(.30,.29,.22),vec3(.54,.64,.72),n.y*.5+.5)*(.42+.58*vAO);
 vec3 c=base*(amb*.8+uSun*diff*.95*(leaf?mix(.35,1.,smoothstep(.2,.85,vAO)):mix(.55,1.,vAO)));
 if(leaf){float tr=pow(max(dot(-V,normalize(uLight)),0.),4.)*.35;c+=base*vec3(1.,1.05,.6)*tr;}
 c=pow(c,vec3(.9));
 // presentation: a render STYLE (OzoneVegLab.STYLES) maps the lit tone to a three-colour palette, in bands when it is a cel style. uStyle = mix, bands, weight of the lighting over the picture's own tone, midpoint.
 if(uStyle.x>0.){float lt=clamp(diff*(leaf?mix(.35,1.,smoothstep(.2,.85,vAO)):mix(.55,1.,vAO))*.86+(n.y*.5+.5)*.16,0.,1.),lm=smoothstep(.02,.62,dot(c,vec3(.3,.59,.11))),t=mix(lm,lt,uStyle.z);
  if(uStyle.y>1.5)t=min(floor(t*uStyle.y),uStyle.y-1.)/(uStyle.y-1.);
  int o=leaf?0:3;vec3 pc=t<uStyle.w?mix(uPal[o],uPal[o+1],t/uStyle.w):mix(uPal[o+1],uPal[o+2],(t-uStyle.w)/(1.-uStyle.w));c=mix(c,pc,uStyle.x);}
 frag=vec4(c,alpha);}`;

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
      const gl = (this.gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, stencil: true }));
      if (!gl) throw new Error('WebGL 2 unavailable for the preview');
      // atlasScale: a picture for a card (220 px) has no use for the full 2048 × 7680 atlas (63 MB, 84 MB with its mipmaps, on top of the
      // landscape's and the Lab's own copies): 0.5 keeps a quarter of it. maxPixels: the drawing buffer is held under this many pixels
      // (an iPad at 2× fills a big viewport with 4–6 M pixels, each multisampled, with depth, stencil and a preserved copy).
      this.atlasScale = opts.atlasScale || 1; this.maxPixels = opts.maxPixels || 0;
      this.yaw = 0.6; this.pitch = 0.18; this.zoom = 1; this.model = null; this.lod = 0; this.height = 1; this.autoTurn = false; this.lost = false; this.onlost = null; this.onrestored = null; this._gen = 0;
      this._gpu(); // the program, the floor's disc (and, below, the backdrop's quad and the figure)
      this._present(opts); // the view options, the backdrop's quad and the scale figure (below)
      this.atlas = null; this._atlasSrc = null; if (opts.atlas) this.setAtlas(opts.atlas);
      this.barks = new Map(); // bark layer → a texture of its baked tile, 'wait' while it is read, or null where there is none
      this._wire();
      /* The context can be taken away at any moment — by the browser when too many are open or memory runs short (iPad Safari does it
       * when the app is sent to the background, or under pressure), or by a GPU reset. Without this the viewport stays black for good:
       * the loss is accepted (preventDefault, so the browser may give it back), nothing is drawn meanwhile, and on its return everything
       * is put back on the card — the program, the atlas, the plant shown — and drawn again. */
      this._onLost = (e) => { e.preventDefault(); this.lost = true; this._gen++; this.prog = null; this.model = null; this.atlas = null; this.barks = new Map(); this.ground = this.quad = this.figure = null; if (this.onlost) try { this.onlost(this); } catch (x) { /* the caller's */ } };
      this._onRestored = () => { if (this.disposed) return; try { this._restore(); } catch (x) { this.lost = true; return; } if (this.onrestored) try { this.onrestored(this); } catch (x) { /* the caller's */ } };
      canvas.addEventListener('webglcontextlost', this._onLost); canvas.addEventListener('webglcontextrestored', this._onRestored);
    }
    _gpu() {
      const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.isContextLost() ? 'the graphics context was lost' : gl.getShaderInfoLog(o)); return o; };
      const p = (this.prog = gl.createProgram()); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      this.ground = this._upload(this._disc());
    }
    _restore() {
      const gl = this.gl; if (gl.isContextLost()) return;
      this._gpu(); this.quad = this._upload(VegPreview._QUAD); this.figure = this._upload(this._figure());
      this.lost = false; if (this._atlasSrc) this.setAtlas(this._atlasSrc);
      if (this._plant) this.setPlant(this._plant, this.material); else this.render();
      this._animate(); // the turntable and the wind stopped with the loss
    }
    setAtlas(a) {
      this._atlasSrc = a; if (this.lost) return;
      if (this.atlasScale < 1) a = VegPreview.halveAtlas(a); // a quarter of the pixels, for pictures that small
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, a.width, a.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, a.pixels); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (this.atlas) gl.deleteTexture(this.atlas.tex);
      this.atlas = { tex: t, avg: a.avg || {} };
    }
    /* The bark of the plant shown. A species on one of the BAKED layers (VegAtlas.BARK_TILES, textures/bark/) is drawn with its
     * tile, read the first time it is wanted; the explorer's own seven layers, a tile that cannot be read, and the moment before
     * one arrives are drawn with the flat two-tone bark this preview always had. Returns the texture, or null. */
    _bark(layer) {
      const VA = root.VegAtlas, tile = VA && VA.BARK_TILES ? VA.BARK_TILES.find((t) => t.layer === layer) : null; if (!tile || typeof Image === 'undefined') return null;
      const have = this.barks.get(layer); if (have !== undefined) return have === 'wait' ? null : have;
      this.barks.set(layer, 'wait'); const gen = this._gen;
      const read = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
      Promise.all([read(tile.file), read(tile.height)]).then(([img, himg]) => {
        if (!this.prog || this.lost || gen !== this._gen) return; if (!img) { this.barks.set(layer, null); return; } // read for a context since lost: the new one asks again
        const size = 512, cv = document.createElement('canvas'); cv.width = cv.height = size; const px = VA.barkTilePixels(cv.getContext('2d', { willReadFrequently: true }), size, img, himg);
        const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        this.barks.set(layer, t); this.render();
      }).catch(() => { this.barks.set(layer, null); });
      return null;
    }
    _disc() { const v = [], n = 48; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; v.push(0, 0, 0, 0, 1, 0, 0, 0, 0, 1, Math.cos(b), 0, Math.sin(b), 0, 1, 0, 0, 0, 0, 1, Math.cos(a), 0, Math.sin(a), 0, 1, 0, 0, 0, 0, 1); } return new Float32Array(v); }
    _upload(arr) {
      const gl = this.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      [['aPos', 3, 0], ['aNorm', 3, 12], ['aUV', 2, 24], ['aPart', 1, 32], ['aAO', 1, 36]].forEach(([n, c, o]) => { const l = gl.getAttribLocation(this.prog, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 40, o); });
      gl.bindVertexArray(null); return { vao, vb, count: arr.length / 10 };
    }
    _free(m) { if (!m) return; this.gl.deleteVertexArray(m.vao); this.gl.deleteBuffer(m.vb); }
    setPlant(plant, material) {
      // the plant is kept (the caller holds it anyway) so that a context given back after a loss can be filled again
      this._plant = plant; this.material = material; this.height = plant.stats.heightM; this.bounds = this._bounds(plant.lods[0], this.height);
      if (this.lost) return;
      if (this.model) this.model.forEach((m) => this._free(m));
      this.model = plant.lods.map((a) => this._upload(a));
      // the close-look mesh (generateTree's detail: 'hero'), shown by setLod(VegPreview.HERO); a plant without one shows its near level there
      this.hasHero = !!plant.hero; if (plant.hero) this.model[VegPreview.HERO] = this._upload(plant.hero);
      this.render();
    }
    /** Let go of the plant shown (its buffers and the reference kept for a restore): a thumbnail maker between pictures. */
    clearPlant() { if (this.model && !this.lost) this.model.forEach((m) => this._free(m)); this.model = null; this._plant = null; }
    setMaterial(material) { this.material = material; this.render(); }
    setLod(i) { this.lod = i; this.render(); }
    resetView() { this.yaw = 0.6; this.pitch = 0.16; this.zoom = 1; this.panX = this.panY = 0; this.render(); }
    setAutoTurn(on) { this.autoTurn = on; this._animate(); }
    /* ------------------------------------------------------------------------------------------------ presentation
     * What the Vegetation Lab's viewport shows round the plant, and how it is looked at: a graded backdrop, a floor with a
     * pool of light and a 1 m / 5 m grid, the plant's own shadow laid on that floor along the light (the mesh drawn flat, once
     * a pixel by the stencil), a 1.8 m figure for scale, the light, a sway in the wind, a view of the wood alone or of the
     * form in clay, a render style (a three-colour palette, in bands for a cel look), and a camera that frames the plant by
     * its measured bounds and orbits, zooms and pans by mouse and by touch. None of it touches how the plant is built. */
    _present(opts) {
      this.thumb = !!opts.thumb; this.panX = this.panY = 0; this.pitch = 0.16; this.bounds = null; this.draws = 0; this.dist = 1; this.onview = null; this.style = null;
      this.view = { grid: !this.thumb, figure: false, wind: false, mode: 0, light: 0, shadow: true };
      this.quad = this._upload(VegPreview._QUAD);
      this.figure = this._upload(this._figure());
    }
    /** A standing figure 1.8 m tall, in metres, a little to one side of the stem: boxes for the legs, the body, the arms and the head. */
    _figure() {
      const v = [], ox = 1.7, oz = 0.7, quad = (a, b, c, d, n) => { for (const q of [a, b, c, a, c, d]) v.push(q[0] + ox, q[1], q[2] + oz, n[0], n[1], n[2], 0, 0, 1, 1); };
      const box = (cx, y0, y1, cz, sx, sz) => { const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
        quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
        quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
        quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]); };
      box(-0.095, 0, 0.86, 0, 0.14, 0.16); box(0.095, 0, 0.86, 0, 0.14, 0.16); box(0, 0.86, 1.48, 0, 0.38, 0.2); box(-0.25, 0.84, 1.46, 0, 0.09, 0.11); box(0.25, 0.84, 1.46, 0, 0.09, 0.11); box(0, 1.48, 1.56, 0, 0.1, 0.1); box(0, 1.56, 1.8, 0, 0.19, 0.21);
      return new Float32Array(v);
    }
    /** The plant's measured reach, for framing: the widest it gets from its axis and its top, in metres. */
    _bounds(arr, H) {
      let r2 = 0, top = 0; for (let i = 0; i < arr.length; i += 10) { const x = arr[i], y = arr[i + 1], z = arr[i + 2], d = x * x + z * z; if (d > r2) r2 = d; if (y > top) top = y; }
      // the reach is what all but the last hundredth of the mesh stays within: one long root or a stray spray does not push the plant out of the picture
      const N = 64, rm = Math.sqrt(r2) || 1e-6, bins = new Uint32Array(N); let n = 0; for (let i = 0; i < arr.length; i += 10) { bins[Math.min(N - 1, Math.floor(Math.hypot(arr[i], arr[i + 2]) / rm * N))]++; n++; }
      let k = N - 1, out = 0; while (k > 0 && out + bins[k] < n * 0.012) out += bins[k--];
      return { r: Math.max(0.05, (k + 1) / N * rm * H), top: Math.max(0.05, top * H) };
    }
    _light() { return VegPreview.LIGHTS[this.view.light] || VegPreview.LIGHTS[0]; }
    /** View options: { grid, figure, wind, shadow: booleans · mode: 0 shaded, 1 wood only, 2 clay · light: an index of VegPreview.LIGHTS }. */
    setView(o) { Object.assign(this.view, o || {}); this._animate(); this.render(); }
    /** A render style, or null for the plant's own colours: { mix, bands, lit, mid, leaf: [3 × rgb], bark: [3 × rgb], bg: [2 × rgb], floor: rgb, shadow }. */
    setStyle(st) { this.style = st || null; this.render(); }
    /** Frame the plant again without turning it. */
    frame() { this.zoom = 1; this.panX = this.panY = 0; this.render(); }
    _animate() {
      if (this._turning || !(this.autoTurn || this.view.wind)) return; this._turning = true; let last = performance.now();
      const step = (t) => { if (!(this.autoTurn || this.view.wind) || !this.prog || this.lost) { this._turning = false; return; } if (this.autoTurn) this.yaw += (t - last) * 0.00035; last = t; if (this.canvas.clientWidth > 2) this.render(); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
    /* The camera: the plant fills about four fifths of the height of the picture (or of its width, when it is the wider), looked at a little
     * below its middle; `zoom` scales that distance and `panX`, `panY` slide the point looked at across the picture, in metres. */
    _camera(asp) {
      const H = this.height, B = this.bounds || { r: H * 0.3, top: H }, tf = Math.tan(0.35), fill = this.thumb ? 0.97 : 0.8;
      const fit = Math.max(B.top / 2 / tf / fill, B.r / (tf * asp) / Math.min(0.95, fill + 0.1)) + B.r * (this.thumb ? 0.3 : 0.5), dist = fit * this.zoom + 0.05;
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const ty = this.focus != null ? H * this.focus : B.top * (0.48 - 0.3 * Math.max(0, 0.5 - this.zoom)); // focus: an optional height to look at, × H
      const tgt = [cy * this.panX - sp * sy * this.panY, ty + cp * this.panY, -sy * this.panX - sp * cy * this.panY];
      this.dist = dist; return { dist, tgt, eye: [tgt[0] + cp * sy * dist, tgt[1] + sp * dist, tgt[2] + cp * cy * dist] };
    }
    /* Everything drawn after the plant's material is set: the backdrop, the floor, the shadow, the plant, the figure. */
    _scene(U, M, H, w, h) {
      const gl = this.gl, v = this.view, st = this.style, L = this._light(), B = this.bounds || { r: H * 0.3, top: H }, ln = Math.hypot(L.dir[0], L.dir[1], L.dir[2]), m = this.model[this.lod === VegPreview.HERO && !this.hasHero ? 0 : Math.min(this.lod, this.model.length - 1)];
      const bg = st && st.bg ? st.bg : this.thumb ? [[0.2, 0.27, 0.25], [0.07, 0.115, 0.105]] : [[0.31, 0.365, 0.345], [0.07, 0.1, 0.098]], wind = v.wind ? [performance.now() / 1000 * 1.7, 1, 0, 0] : [0, 0, 0, 0];
      gl.uniform3fv(U('uSun'), L.sun); gl.uniform3fv(U('uBgA'), bg[0]); gl.uniform3fv(U('uBgB'), bg[1]); gl.uniform3fv(U('uFloor'), (st && st.floor) || (this.thumb ? [0.22, 0.28, 0.25] : [0.27, 0.315, 0.29])); gl.uniform2f(U('uRes'), w, h);
      gl.uniform3fv(U('uLightV'), [L.dir[0] / ln, L.dir[1] / ln, L.dir[2] / ln]); gl.uniform4f(U('uOpt'), v.grid ? 1 : 0, v.mode || 0, st && st.shadow != null ? st.shadow : L.shadow, Math.max(0.3, B.r));
      gl.uniform4f(U('uStyle'), st ? st.mix : 0, st ? st.bands : 0, st ? st.lit : 0, st ? st.mid : 0.5); if (st) gl.uniform3fv(U('uPal[0]'), new Float32Array([].concat(...st.leaf, ...st.bark)));
      gl.uniform4f(U('uWind'), 0, 0, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.uniform1i(U('uGround'), 2); gl.uniform1f(U('uMode'), 2); gl.uniform1f(U('uScale'), 1); gl.bindVertexArray(this.quad.vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const R = this.thumb ? Math.max(1, H * 0.9 + B.r * 1.6) : Math.max(3, H * 2.2 + B.r); // a picture for a card keeps the pool close under the plant
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(U('uGround'), 1); gl.uniform1f(U('uMode'), 0); gl.uniform1f(U('uScale'), R); gl.uniform3fv(U('uDead'), [R, 0, 0]); gl.bindVertexArray(this.ground.vao); gl.drawArrays(gl.TRIANGLES, 0, this.ground.count);
      let draws = 1;
      if (v.shadow) {
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.NOTEQUAL, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        gl.uniform1i(U('uGround'), 3); gl.uniform1f(U('uMode'), 1); gl.uniform1f(U('uScale'), H); gl.uniform4fv(U('uWind'), wind); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count);
        if (v.figure) { gl.uniform1f(U('uScale'), 1); gl.uniform4f(U('uWind'), 0, 0, 0, 0); gl.bindVertexArray(this.figure.vao); gl.drawArrays(gl.TRIANGLES, 0, this.figure.count); }
        gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); draws++;
      }
      gl.disable(gl.BLEND);
      gl.uniform1i(U('uGround'), 0); gl.uniform1f(U('uMode'), 0); gl.uniform1f(U('uScale'), H); gl.uniform3fv(U('uDead'), M.dead || [0.42, 0.4, 0.37]); gl.uniform4fv(U('uWind'), wind);
      gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count);
      if (v.figure) { gl.uniform1i(U('uGround'), 4); gl.uniform1f(U('uScale'), 1); gl.uniform4f(U('uWind'), 0, 0, 0, 0); gl.bindVertexArray(this.figure.vao); gl.drawArrays(gl.TRIANGLES, 0, this.figure.count); }
      gl.bindVertexArray(null); this.draws = draws; // draw calls the plant itself takes here: one, and one more for its shadow
    }
    _wire() {
      // One pointer turns the plant (with Shift, or the right or middle button: slides it); two pointers pinch to zoom and slide it; the wheel zooms; a double click frames it again.
      const c = this.canvas, pts = new Map(), zc = (z) => Math.max(0.08, Math.min(4, z)); let last = null;
      const gesture = () => { const a = [...pts.values()]; return a.length === 1 ? { n: 1, x: a[0].x, y: a[0].y, d: 0, pan: a[0].pan } : { n: 2, x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), pan: true }; };
      c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 1 || e.button === 2 || e.shiftKey }); try { c.setPointerCapture(e.pointerId); } catch (x) { /* a pointer that cannot be held */ } last = gesture(); });
      c.addEventListener('pointermove', (e) => {
        const p = pts.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; const g = gesture(); if (!last || last.n !== g.n) { last = g; return; }
        const dx = g.x - last.x, dy = g.y - last.y, lim = Math.max(2, this.height * 2);
        if (g.pan) { const k = this.dist * 2 * Math.tan(0.35) / Math.max(1, c.clientHeight); this.panX = Math.max(-lim, Math.min(lim, this.panX - dx * k)); this.panY = Math.max(-lim, Math.min(lim, this.panY + dy * k)); if (g.n === 2 && last.d > 4 && g.d > 4) this.zoom = zc(this.zoom * last.d / g.d); }
        else { this.yaw += dx * 0.01; this.pitch = Math.max(-0.15, Math.min(1.45, this.pitch + dy * 0.008)); }
        last = g; this.render();
      });
      const up = (e) => { pts.delete(e.pointerId); last = pts.size ? gesture() : null; };
      c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = zc(this.zoom * Math.exp(e.deltaY * 0.0015)); this.render(); }, { passive: false });
      c.addEventListener('dblclick', () => this.resetView());
    }
    render() {
      const gl = this.gl, c = this.canvas; if (this.lost || !this.prog || gl.isContextLost()) return; // nothing to draw on until the context is given back
      const [w, h] = VegPreview.bufferSize(c.clientWidth, c.clientHeight, window.devicePixelRatio || 1, this.maxPixels); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0.07, 0.1, 0.1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      if (!this.model) return;
      const H = this.height, cam = this._camera(w / h), dist = cam.dist, tgt = cam.tgt, eye = cam.eye; // the camera: see _camera (presentation)
      const mvp = mul(mat4Persp(0.7, w / h, Math.max(0.01, dist * 0.02), dist * 6 + H * 8), lookAt(eye, tgt));
      const M = this.material || {}, U = (n) => gl.getUniformLocation(this.prog, n);
      gl.useProgram(this.prog); gl.uniformMatrix4fv(U('uMVP'), false, mvp);
      gl.uniform3fv(U('uLeafA'), M.leafA || [0.2, 0.35, 0.15]); gl.uniform3fv(U('uLeafB'), M.leafB || [0.35, 0.5, 0.2]); gl.uniform3fv(U('uBark'), M.bark || [0.3, 0.22, 0.17]);
      gl.uniform3fv(U('uLight'), this._light().dir); gl.uniform3fv(U('uEye'), eye); gl.uniform1f(U('uHeight'), H);
      const has = !!(this.atlas && M.proj);
      gl.uniform1i(U('uHasAtlas'), has ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, has ? this.atlas.tex : null); gl.uniform1i(U('uAtlas'), 0);
      gl.uniform4fv(U('uProj'), M.proj || [0, 0, 1, 1]); gl.uniform1f(U('uProjScale'), M.projScale || 0.4);
      gl.uniform3fv(U('uAvg'), (this.atlas && M.atlas && this.atlas.avg[M.atlas]) || M.leafA || [0.2, 0.32, 0.15]);
      gl.uniform4fv(U('uRecolor'), M.recolor || [0, 0, 0, 0]);
      const bark = M.barkLayer != null ? this._bark(M.barkLayer) : null; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bark); gl.uniform1i(U('uBarkTex'), 1); gl.uniform1i(U('uHasBark'), bark ? 1 : 0); gl.uniform3fv(U('uBarkTint'), M.barkTint || [1, 1, 1]); gl.activeTexture(gl.TEXTURE0);
      this._scene(U, M, H, w, h); // the backdrop, the floor, the shadow, the plant and the figure (presentation)
      if (this.onview) this.onview(this);
    }
    /** Let everything go. `lose`: give the context itself back to the browser too (there are only so many, and each holds its own atlas). */
    dispose(lose) {
      if (this.disposed) return; this.disposed = true; this.autoTurn = false; this.view.wind = false; this.canvas.removeEventListener('webglcontextlost', this._onLost); this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
      if (!this.lost) { try { if (this.model) this.model.forEach((m) => this._free(m)); this._free(this.ground); this._free(this.quad); this._free(this.figure); if (this.atlas) this.gl.deleteTexture(this.atlas.tex); for (const t of this.barks.values()) if (t && t !== 'wait') this.gl.deleteTexture(t); this.gl.deleteProgram(this.prog); } catch (e) { /* gone with the context */ } }
      this.barks.clear(); this.prog = null; this.model = null; this._plant = null; this._atlasSrc = null; this.atlas = null;
      if (lose) { try { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* already gone */ } }
    }
  }
  VegPreview._QUAD = new Float32Array([-1, -1, 0, 0, 0, 1, 0, 0, 0, 1, 3, -1, 0, 0, 0, 1, 0, 0, 0, 1, -1, 3, 0, 0, 0, 1, 0, 0, 0, 1]);
  /** The drawing buffer's size for a canvas shown `cw` × `ch` CSS pixels: at the device's ratio (at most 2), and, with `maxPixels`, scaled
   *  down to stay under that many pixels. Never below 1 × 1. */
  VegPreview.bufferSize = function (cw, ch, dpr, maxPixels) {
    let k = Math.min(2, dpr > 0 ? dpr : 1); const a = Math.max(0, cw) * Math.max(0, ch);
    if (maxPixels > 0 && a * k * k > maxPixels) k = Math.sqrt(maxPixels / a);
    return [Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(ch * k))];
  };
  /** The atlas at half its size each way (a 2 × 2 box, alpha averaged as the mipmaps are). Not kept: made when a context is filled
   *  (some 60–100 ms), the 16 MB copy is let go once it is on the card. */
  VegPreview.halveAtlas = function (a) {
    if (!a || !a.pixels || a.width < 2 || a.height < 2) return a;
    const W = a.width >> 1, H = a.height >> 1, s = a.pixels, o = new Uint8Array(W * H * 4), r = a.width * 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * 2) * r + x * 8, j = (y * W + x) * 4;
      for (let c = 0; c < 4; c++) o[j + c] = (s[i + c] + s[i + 4 + c] + s[i + r + c] + s[i + r + 4 + c] + 2) >> 2;
    }
    return { width: W, height: H, pixels: o, avg: a.avg };
  };
  /** The lights the viewport offers: a direction (towards the sun), the sun's colour, and how dark the shadow falls. */
  VegPreview.LIGHTS = [{ name: 'Midday', dir: [0.5, 0.85, 0.35], sun: [1.14, 1.08, 0.97], shadow: 0.36 }, { name: 'Morning', dir: [0.78, 0.5, 0.38], sun: [1, 0.9, 0.74], shadow: 0.32 }, { name: 'Evening', dir: [-0.74, 0.42, 0.54], sun: [1, 0.8, 0.6], shadow: 0.3 }, { name: 'Overcast', dir: [0.15, 1, 0.1], sun: [0.84, 0.87, 0.92], shadow: 0.16 }];
  VegPreview.HERO = 3; // setLod(VegPreview.HERO): the hero mesh of a plant generated with detail: 'hero'
  root.VegPreview = VegPreview;
})(typeof self !== 'undefined' ? self : this);
