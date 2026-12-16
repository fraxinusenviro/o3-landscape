/* OZONE — the frame pipeline (classic script after app.js; shares the explorer's globals: gl, canvas, S, makeProgram, $).
 *
 * The scene used to be drawn straight to the canvas, eight bits a channel, clipped at white. Here it is drawn into an
 * off-screen HALF-FLOAT target (multisampled, so alpha-to-coverage foliage and the edges are as they were), and a short
 * chain of full-screen passes makes the picture from it:
 *
 *   resolve      the multisampled colour and depth, into textures
 *   occlusion    ambient occlusion from the depth alone (half size, then a depth-aware blur): creases, the foot of a stem,
 *                the ground under a crown. It fades with distance and is never applied to the sky
 *   bloom        what is brighter than white — the sun, its glint on water, lightning — spread down and back up a chain of
 *                half-size textures, in linear light
 *   composite    exposure, the tone curve, a vignette, and a dither against banding; written to the canvas
 *
 * The shaders' lighting is untouched: they still write display-referred colour, and the composite reads it as such (decoded
 * to linear light, worked on, encoded again). What changes is that a value above white is KEPT instead of clipped, so the
 * tone curve can roll it off and the bloom can find it. With HDR on, the sun's disc and its glint on water are written
 * well above white (uHdr in the shaders) — those are the surfaces that are in fact that bright.
 *
 * The views read against a legend (hillshade, elevation colours, depth to water, classified wet areas, Stands, x-ray, bare
 * earth) skip all of it but the resolve: their colours reach the screen as drawn.
 *
 * Tone curves: FILMIC (the ACES fit, scaled so middle grey stays where it was), NEUTRAL (Khronos PBR Neutral: colours below
 * 0.8 unchanged, highlights compressed) and CLASSIC (none: the picture as it always was, clipped at white).
 *
 * Where the browser cannot draw to a half-float multisampled target (no EXT_color_buffer_float), or a target cannot be
 * made, POST.ok is false and the explorer draws straight to the canvas as before. Thumbnails and the shadow maps are
 * drawn outside this pipeline and are unchanged. */
/* THE SHARED POST KIT. The pipeline is a factory, OzonePost.create(gl, canvas, options), so any WebGL2 context can have it:
 * the Studio's own (POST, below) and Island Travel's (islandflight.js) are two instances of the same code, with the same
 * tone curves. Options: key (where the settings are kept in this browser; none: not kept), cfg (settings over the
 * defaults — or, with `share: true`, the very object to read, so one instance follows another's controls), samples
 * (antialiasing), plain() (true for a frame that must reach the screen as drawn), torch() (night.js's torch, or null),
 * aoFar / aoRadius (metres), restore() (called after the composite, to put back the GL state the renderer expects; the
 * default re-enables depth testing and back-face culling, which is what the Studio's renderer assumes). */
function ozonePostKit(gl, canvas, O) {
  O = O || {};
  const KEY = O.key || '', coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const DEF = { on: true, tone: 'filmic', exposure: 1, bloom: 0.35, ao: !coarse, aoStrength: 0.7, vignette: 0.22 };
  const cfg = O.share && O.cfg ? O.cfg : Object.assign({}, DEF, O.cfg || {});
  if (KEY) try { const k = JSON.parse(localStorage.getItem(KEY) || 'null'); if (k && typeof k === 'object') for (const n in DEF) if (typeof k[n] === typeof DEF[n]) cfg[n] = k[n]; } catch (e) { /* no storage */ }
  const P = { cfg, DEF, ok: false, active: false, w: 0, h: 0, ms: null, res: null, mips: [], ao: null, why: '' };
  const keep = () => { if (KEY) try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* no storage */ } };
  // Programs are compiled on THIS context (the Studio's makeProgram is bound to its own).
  const makeProgram = (v, f) => { const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || 'shader'); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Shader link failed: ' + gl.getProgramInfoLog(p)); return p; };
  const plainOf = typeof O.plain === 'function' ? O.plain : () => false, torchOf = typeof O.torch === 'function' ? O.torch : () => null, AO_FAR = O.aoFar || 140, AO_RADIUS = O.aoRadius || 0.9;
  P.keep = keep;
  if (!gl.getExtension('EXT_color_buffer_float')) { P.why = 'this browser cannot draw to a floating-point target'; return P; }
  const maxSamples = Math.min(8, gl.getParameter(gl.MAX_SAMPLES) || 0);
  let samples = Math.max(2, Math.min(O.samples || 4, maxSamples));
  if (samples < 2) { P.why = 'no multisampled targets'; return P; }
  // Antialiasing samples (perf.js): 2 is cheaper, 4 the default; the targets are made again at the next frame.
  P.maxSamples = maxSamples; P.samples = () => samples;
  P.setSamples = (n) => { const v = Math.max(2, Math.min(maxSamples, Math.round(n) || 4)); if (v !== samples) { samples = v; P.w = 0; } };

  /* ------------------------------------------------------------------ programs */
  const V = `#version 300 es
out vec2 vUV;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const HEAD = `#version 300 es
precision highp float;in vec2 vUV;out vec4 frag;
`;
  // View-space depth (positive, metres) from the depth buffer; uProj = (P[0], P[5], P[10], P[14]) of the frame's projection.
  const DEPTH = `uniform highp sampler2D uDepth;uniform vec4 uProj;
float viewZ(float d){return uProj.w/(d*2.-1.+uProj.z);}
vec3 viewPos(vec2 uv){float z=viewZ(texture(uDepth,uv).r);return vec3((uv*2.-1.)/uProj.xy*z,-z);}
`;
  // Ambient occlusion (after McGuire's "Alchemy" estimator): how much of the hemisphere above a point is filled by nearby
  // geometry, from a spiral of depth samples whose radius is fixed on the GROUND (uRadius metres), not on the screen.
  const AO_F = HEAD + DEPTH + `uniform vec2 uPx;uniform float uRadius;uniform float uFar;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){float d=texture(uDepth,vUV).r;if(d>=.999999){frag=vec4(1.);return;}
 vec3 p=viewPos(vUV);float z=-p.z;if(z>uFar){frag=vec4(1.);return;}
 // the surface normal from the nearer of each pair of neighbours, so an edge does not bend it
 vec3 l=viewPos(vUV-vec2(uPx.x,0.)),r=viewPos(vUV+vec2(uPx.x,0.)),b=viewPos(vUV-vec2(0.,uPx.y)),t=viewPos(vUV+vec2(0.,uPx.y));
 vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l,dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;vec3 n=normalize(cross(dx,dy));
 float rad=clamp(uRadius*uProj.y*.5/z,2.*uPx.y,.12),a0=ign(gl_FragCoord.xy)*6.2831853,sum=0.;
 const int N=10;
 for(int i=0;i<N;i++){float k=(float(i)+.5)/float(N),a=a0+k*6.2831853*2.6;vec2 o=vec2(cos(a),sin(a))*rad*sqrt(k);o.x*=uProj.x/uProj.y;
  vec3 v=viewPos(vUV+o)-p;float vv=dot(v,v),len=sqrt(vv)+1e-4;
  // only what rises well above the surface's own plane counts (0.22 is about 13 degrees), so the facets of the terrain
  // mesh and a gentle hollow are not read as occluders; and it counts less the further away it is
  sum+=max(dot(v,n)/len-.22,0.)*max(1.-vv/(uRadius*uRadius*1.6),0.);}
 float ao=clamp(1.-sum*(2.4/float(N)),0.,1.);
 frag=vec4(mix(ao,1.,smoothstep(uFar*.55,uFar,z)),z/uFar,0.,1.);}`;
  // A 4×4 blur of the occlusion that does not cross a step in depth (the red channel is the occlusion, green the depth).
  const AOB_F = HEAD + `uniform sampler2D uTex;uniform vec2 uPx;
void main(){vec2 c=texture(uTex,vUV).rg;float s=0.,w=0.;
 for(int j=-2;j<2;j++)for(int i=-2;i<2;i++){vec2 q=texture(uTex,vUV+(vec2(float(i),float(j))+.5)*uPx).rg;float k=1./(1.+abs(q.g-c.g)*900.);s+=q.r*k;w+=k;}
 frag=vec4(s/w,c.g,0.,1.);}`;
  // Bloom, first step: what is above white, in linear light, at half size. The knee is soft so nothing switches on.
  const PRE_F = HEAD + `uniform sampler2D uTex;uniform vec2 uPx;
vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
vec3 bright(vec2 uv){vec3 c=min(lin(texture(uTex,uv).rgb),vec3(5.));float m=max(c.r,max(c.g,c.b)),k=clamp((m-.82)/.5,0.,1.);return c*k*k*max(m-.82,0.)/max(m,1e-4);}
// The four samples are averaged by 1 / (1 + brightness) (Karis): one very bright pixel among dark ones — a glint a pixel wide,
// there one frame and gone the next — counts for little, so it does not flash across the picture as a bloom.
void main(){vec2 o=uPx*.5;vec3 s=vec3(0.);float w=0.;for(int i=0;i<4;i++){vec3 c=bright(vUV+vec2(i==0||i==2?-o.x:o.x,i<2?-o.y:o.y));float k=1./(1.+max(c.r,max(c.g,c.b)));s+=c*k;w+=k;}frag=vec4(s/w,1.);}`;
  // Down a level (a 13-tap filter that does not flicker on a small bright thing) and back up (a 3×3 tent, added).
  const DOWN_F = HEAD + `uniform sampler2D uTex;uniform vec2 uPx;
void main(){vec2 p=uPx;vec3 a=texture(uTex,vUV+p*vec2(-2,-2)).rgb,b=texture(uTex,vUV+p*vec2(0,-2)).rgb,c=texture(uTex,vUV+p*vec2(2,-2)).rgb,d=texture(uTex,vUV+p*vec2(-2,0)).rgb,e=texture(uTex,vUV).rgb,f=texture(uTex,vUV+p*vec2(2,0)).rgb,g=texture(uTex,vUV+p*vec2(-2,2)).rgb,h=texture(uTex,vUV+p*vec2(0,2)).rgb,i=texture(uTex,vUV+p*vec2(2,2)).rgb,j=texture(uTex,vUV+p*vec2(-1,-1)).rgb,k=texture(uTex,vUV+p*vec2(1,-1)).rgb,l=texture(uTex,vUV+p*vec2(-1,1)).rgb,m=texture(uTex,vUV+p*vec2(1,1)).rgb;
 frag=vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.);}`;
  const UP_F = HEAD + `uniform sampler2D uTex;uniform vec2 uPx;
void main(){vec2 p=uPx;vec3 s=texture(uTex,vUV).rgb*4.;s+=(texture(uTex,vUV+vec2(p.x,0.)).rgb+texture(uTex,vUV-vec2(p.x,0.)).rgb+texture(uTex,vUV+vec2(0.,p.y)).rgb+texture(uTex,vUV-vec2(0.,p.y)).rgb)*2.;
 s+=texture(uTex,vUV+p).rgb+texture(uTex,vUV-p).rgb+texture(uTex,vUV+vec2(p.x,-p.y)).rgb+texture(uTex,vUV+vec2(-p.x,p.y)).rgb;frag=vec4(s/16.,1.);}`;
  // The picture: the scene decoded to linear light, occluded, bloomed, exposed, through the tone curve, encoded, dithered.
  const OUT_F = HEAD + DEPTH + `uniform sampler2D uTex;uniform sampler2D uBloom;uniform sampler2D uAO;
uniform float uTorch;uniform float uTorchLight;uniform float uTorchRange;uniform vec2 uPx;
uniform float uExposure;uniform float uBloomK;uniform float uAOK;uniform float uVignette;uniform int uTone;
vec3 aces(vec3 x){x*=.78;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 neutral(vec3 c){float x=min(c.r,min(c.g,c.b)),off=x<.08?x-6.25*x*x:.04;c-=off;float pk=max(c.r,max(c.g,c.b));if(pk<.76)return c;
 float d=.24,np=1.-d*d/(pk+d-.76);c*=np/pk;float g=1.-1./(.15*(pk-np)+1.);return mix(c,vec3(np),g);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec3 c=pow(max(texture(uTex,vUV).rgb,0.),vec3(2.2));
 if(uAOK>0.){float ao=texture(uAO,vUV).r;c*=mix(1.,ao,uAOK);}
 // The torch (night.js): a cone of warm light from just below the eye. A surface's own colour is recovered from what the
 // scene's light made of it (its colour over that light), so the torch shows dark bark dark and pale grass pale; the beam
 // falls off with distance and with the angle the surface turns from it. It casts no shadows of its own.
 if(uTorch>0.){float d=texture(uDepth,vUV).r;if(d<.999999){vec3 p=viewPos(vUV);float r=length(p);
  if(r<uTorchRange){vec3 dir=p/r;float cs=dot(dir,normalize(vec3(0.,-.07,-1.)));
   float cone=smoothstep(.935,.99,cs)*.75+smoothstep(.74,.95,cs)*.25;
   float att=(1./(1.+r*r/(uTorchRange*uTorchRange*.035)))*(1.-smoothstep(uTorchRange*.55,uTorchRange,r));
   vec3 l=viewPos(vUV-vec2(uPx.x,0.)),rr=viewPos(vUV+vec2(uPx.x,0.)),b=viewPos(vUV-vec2(0.,uPx.y)),t=viewPos(vUV+vec2(0.,uPx.y));
   vec3 dx=abs(rr.z-p.z)<abs(p.z-l.z)?rr-p:p-l,dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b;vec3 n=normalize(cross(dx,dy));if(dot(n,dir)>0.)n=-n;
   float ndl=max(dot(n,-dir),0.)*.8+.2;vec3 alb=min(c/uTorchLight,vec3(.8));
   c+=alb*vec3(1.,.88,.7)*uTorch*cone*att*ndl*2.4;}}}
 c+=texture(uBloom,vUV).rgb*uBloomK;c*=uExposure;
 // filmic: the full curve from the midtones up; below them it is eased toward the colour as drawn, so shade is not crushed to black
 if(uTone==1){float l=dot(c,vec3(.2126,.7152,.0722));c=mix(c,aces(c),.45+.55*smoothstep(0.,.35,l));}else if(uTone==2)c=neutral(c);
 vec2 q=vUV-.5;c*=1.-uVignette*smoothstep(.25,.95,dot(q,q)*2.);
 c=pow(clamp(c,0.,1.),vec3(1./2.2));c+=(ign(gl_FragCoord.xy)-.5)/255.;frag=vec4(c,1.);}`;
  let prog;
  try { prog = { ao: makeProgram(V, AO_F), aob: makeProgram(V, AOB_F), pre: makeProgram(V, PRE_F), down: makeProgram(V, DOWN_F), up: makeProgram(V, UP_F), out: makeProgram(V, OUT_F) }; }
  catch (e) { console.warn('[post] shaders', e.message); P.why = 'its shaders did not compile'; return P; }
  const UL = new Map(), U = (p, n) => { let m = UL.get(p); if (!m) { m = new Map(); UL.set(p, m); } let l = m.get(n); if (l === undefined) { l = gl.getUniformLocation(p, n); m.set(n, l); } return l; }; // looked up once (perf.js does the same for the Studio's context)

  /* ------------------------------------------------------------------ targets */
  const tex = (w, h, internal, format, type, filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  };
  const target = (w, h, internal, filter) => {
    const t = tex(w, h, internal, 0, 0, filter), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { tex: t, fbo, w, h };
  };
  const complete = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  function dispose() {
    const kill = (t) => { if (!t) return; if (t.fbo) gl.deleteFramebuffer(t.fbo); if (t.tex) gl.deleteTexture(t.tex); if (t.depth) gl.deleteTexture(t.depth); if (t.rbc) gl.deleteRenderbuffer(t.rbc); if (t.rbd) gl.deleteRenderbuffer(t.rbd); };
    kill(P.ms); kill(P.res); P.mips.forEach(kill); if (P.ao) { kill(P.ao.a); kill(P.ao.b); } P.ms = P.res = P.ao = null; P.mips = [];
  }
  function build(w, h) {
    dispose(); P.w = w; P.h = h; let good = true;
    // the scene: multisampled half-float colour and 24-bit depth
    const ms = { fbo: gl.createFramebuffer(), rbc: gl.createRenderbuffer(), rbd: gl.createRenderbuffer() };
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.rbc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.rbd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.rbc);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.rbd); good = good && complete(); P.ms = ms;
    // its resolve
    const res = target(w, h, gl.RGBA16F, gl.LINEAR); res.depth = tex(w, h, gl.DEPTH_COMPONENT24, 0, 0, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, res.depth, 0); good = good && complete(); P.res = res;
    // the bloom chain: halves, down to about 24 px, six at most
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    for (let i = 0; i < 6 && (i < 2 || Math.min(bw, bh) >= 24); i++) { const m = target(bw, bh, gl.RGBA16F, gl.LINEAR); good = good && complete(); P.mips.push(m); bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); }
    // occlusion, half size
    const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1); P.ao = { a: target(aw, ah, gl.RG8, gl.LINEAR), b: null }; good = good && complete(); P.ao.b = target(aw, ah, gl.RG8, gl.LINEAR); good = good && complete();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    if (!good) { dispose(); P.ok = false; P.why = 'a render target could not be made at ' + w + ' × ' + h; console.warn('[post] ' + P.why + '; drawing straight to the canvas'); }
    return good;
  }
  P.ok = true;

  /* ------------------------------------------------------------------ the frame */
  /** Before the scene is drawn: point it at the off-screen target. False = draw to the canvas as before. */
  P.begin = function () {
    P.active = false; if (!P.ok || !cfg.on) return false;
    const w = canvas.width, h = canvas.height; if ((w !== P.w || h !== P.h || !P.ms) && !build(w, h)) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.ms.fbo); gl.viewport(0, 0, w, h); P.active = true; return true;
  };
  /** The views that are read against a legend — hillshade, bare earth, elevation colours, depth to water, classified wet
   *  areas, the Stands view, x-ray — are shown as they are drawn: no tone curve, exposure, bloom, occlusion or vignette, so a
   *  colour on the ground is the colour in its legend. */
  P.plain = () => !!plainOf();
  /** May a surface write above white this frame? Only while the frame is in the target AND the tone curve will bring it back. */
  P.bright = () => P.active && !P.plain();
  /** True for the frame's own target (the atmosphere asks, to tell the scene from a thumbnail). */
  P.isMain = (fbo) => !!P.ms && fbo === P.ms.fbo;
  const pass = (p, t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); gl.useProgram(p); };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  /** Mid-frame, for the water (water.js): the picture drawn so far, copied out of the multisampled target so it can be
   *  looked up (what stands over the water is reflected in it). Returns { tex, depth }, or null where there is no target
   *  or the view is one read against a legend. The frame's target is bound again afterwards. */
  P.mirror = function () {
    if (!P.active || P.plain()) return null; const w = P.w, h = P.h;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, P.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.res.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.ms.fbo); return { tex: P.res.tex, depth: P.res.depth };
  };
  /** After the scene: resolve it and make the picture on the canvas. proj is the frame's projection matrix. */
  P.end = function (proj) {
    if (!P.active) return; P.active = false; const w = P.w, h = P.h, plain = P.plain();
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, P.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.res.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    const ao = O.ao !== false && cfg.ao && cfg.aoStrength > 0 && !plain; // O.ao === false: an instance that never occludes, whatever the shared settings say
    if (ao) {
      const A = P.ao; pass(prog.ao, A.a); bind(0, P.res.depth); gl.uniform1i(U(prog.ao, 'uDepth'), 0);
      gl.uniform4f(U(prog.ao, 'uProj'), proj[0], proj[5], proj[10], proj[14]); gl.uniform2f(U(prog.ao, 'uPx'), 1 / w, 1 / h); gl.uniform1f(U(prog.ao, 'uRadius'), AO_RADIUS); gl.uniform1f(U(prog.ao, 'uFar'), AO_FAR); tri();
      pass(prog.aob, A.b); bind(0, A.a.tex); gl.uniform1i(U(prog.aob, 'uTex'), 0); gl.uniform2f(U(prog.aob, 'uPx'), 1 / A.a.w, 1 / A.a.h); tri();
    }
    const bloom = cfg.bloom > 0 && P.mips.length > 1 && !plain, M = P.mips;
    if (bloom) {
      pass(prog.pre, M[0]); bind(0, P.res.tex); gl.uniform1i(U(prog.pre, 'uTex'), 0); gl.uniform2f(U(prog.pre, 'uPx'), 1 / w, 1 / h); tri();
      gl.useProgram(prog.down); gl.uniform1i(U(prog.down, 'uTex'), 0);
      for (let i = 1; i < M.length; i++) { pass(prog.down, M[i]); bind(0, M[i - 1].tex); gl.uniform2f(U(prog.down, 'uPx'), 1 / M[i - 1].w, 1 / M[i - 1].h); tri(); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(prog.up); gl.uniform1i(U(prog.up, 'uTex'), 0);
      for (let i = M.length - 2; i >= 0; i--) { pass(prog.up, M[i]); bind(0, M[i + 1].tex); gl.uniform2f(U(prog.up, 'uPx'), 1 / M[i + 1].w, 1 / M[i + 1].h); tri(); }
      gl.disable(gl.BLEND);
    }
    pass(prog.out, null); bind(0, P.res.tex); bind(1, bloom ? M[0].tex : P.res.tex); bind(2, ao ? P.ao.b.tex : P.res.tex);
    gl.uniform1i(U(prog.out, 'uTex'), 0); gl.uniform1i(U(prog.out, 'uBloom'), 1); gl.uniform1i(U(prog.out, 'uAO'), 2);
    gl.uniform1f(U(prog.out, 'uExposure'), plain ? 1 : cfg.exposure); gl.uniform1f(U(prog.out, 'uBloomK'), bloom ? cfg.bloom / Math.max(1, M.length - 1) * 2.2 : 0);
    gl.uniform1f(U(prog.out, 'uAOK'), ao ? cfg.aoStrength : 0); gl.uniform1f(U(prog.out, 'uVignette'), plain ? 0 : cfg.vignette);
    const T = !plain ? torchOf() : null; bind(3, P.res.depth);
    gl.uniform1i(U(prog.out, 'uDepth'), 3); gl.uniform4f(U(prog.out, 'uProj'), proj[0], proj[5], proj[10], proj[14]); gl.uniform2f(U(prog.out, 'uPx'), 1 / w, 1 / h);
    gl.uniform1f(U(prog.out, 'uTorch'), T ? T.k : 0); gl.uniform1f(U(prog.out, 'uTorchLight'), T ? T.light : 1); gl.uniform1f(U(prog.out, 'uTorchRange'), T ? T.range : 1);
    gl.uniform1i(U(prog.out, 'uTone'), plain ? 0 : cfg.tone === 'filmic' ? 1 : cfg.tone === 'neutral' ? 2 : 0); tri();
    bind(3, null);
    bind(2, null); bind(1, null); bind(0, null); gl.activeTexture(gl.TEXTURE0);
    if (typeof O.restore === 'function') O.restore(); else { gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); }
  };
  /** Let go of the targets and programs (a renderer that is closing its context need not call it). */
  P.dispose = function () { dispose(); for (const k in prog) gl.deleteProgram(prog[k]); P.ok = false; P.active = false; };
  return P;
}
window.OzonePost = { create: ozonePostKit };
/* The Studio's instance: its settings kept in this browser, its legend views drawn plain, its night torch. */
const POST = ozonePostKit(gl, canvas, { key: 'ozone.post',
  plain: () => !!(S.hillshade || S.bare || S.xray || (typeof DISPLAY !== 'undefined' && (DISPLAY.elev.on || DISPLAY.dtw.on)) || (S.source !== 'demo' && S.hydro && S.hyd && S.hyd.style === 'classified') || S.view === 'stands'),
  torch: () => (typeof window.nightTorch === 'function' ? window.nightTorch() : null) });

/* ---------------------------------------------------------------------- the controls (Atmosphere ▸ Rendering) */
(function () {
  const g = (id) => document.getElementById(id), c = POST.cfg;
  const note = g('postNote');
  if (!POST.ok) {
    if (note) note.textContent = 'High dynamic range is off: ' + (POST.why || 'not supported here') + '. The scene is drawn as before.';
    ['postToggle', 'toneSelect', 'exposureSlider', 'bloomSlider', 'aoToggle'].forEach((id) => { const e = g(id); if (e) e.disabled = true; });
    if (g('postToggle')) g('postToggle').checked = false; return;
  }
  const sync = () => { ['toneSelect', 'exposureSlider', 'bloomSlider', 'aoToggle'].forEach((id) => { const e = g(id); if (e) e.disabled = !c.on; }); if (typeof window.TerrainStudioSync === 'function') window.TerrainStudioSync(); };
  const stops = (v) => (v >= 1 ? '+' : '−') + Math.abs(Math.log2(v)).toFixed(1) + ' EV';
  if (g('postToggle')) { g('postToggle').checked = c.on; g('postToggle').addEventListener('change', (e) => { c.on = e.target.checked; POST.keep(); sync(); }); }
  if (g('toneSelect')) { g('toneSelect').value = c.tone; g('toneSelect').addEventListener('change', (e) => { c.tone = e.target.value; POST.keep(); }); }
  if (g('aoToggle')) { g('aoToggle').checked = c.ao; g('aoToggle').addEventListener('change', (e) => { c.ao = e.target.checked; POST.keep(); }); }
  if (g('exposureSlider')) { g('exposureSlider').value = Math.log2(c.exposure); g('exposureValue').textContent = stops(c.exposure); bindRange('exposureSlider', 'exposureValue', (v) => stops(Math.pow(2, v)), (v) => { c.exposure = Math.pow(2, v); POST.keep(); }); }
  if (g('bloomSlider')) { g('bloomSlider').value = Math.round(c.bloom * 100); g('bloomValue').textContent = Math.round(c.bloom * 100) + '%'; bindRange('bloomSlider', 'bloomValue', '%', (v) => { c.bloom = v / 100; POST.keep(); }); }
  sync();
})();
