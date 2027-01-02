/* OZONE Coastal Lab's view (coastview.js): one coast drawn in 3D, with a tide that gets only where it can and waves that bend.
 *
 * One WebGL2 context, made when the lab opens and let go when it closes. What it draws:
 *   the ground     its heights from a texture, so a storm or a step in the history is an upload and not a new mesh; coloured by the
 *                  layer on show, or bare. Sand and mud are dark for as long as it is since the sea last stood there, and the
 *                  drift lines lie at the heights the tides and the last storm reached.
 *   the water      at every node the level coasttide.js levelAt() gives: the sea's where it is joined to the sea, late and smaller
 *                  behind an inlet, a pool's own where the ebb left one. Its waves are coastwaves.js march()'s over the depth there is
 *                  NOW: crests lie along the phase it worked out, so they turn into the bays and break where the bed makes them.
 *   what lies      driftwood, boulders, and small trees for scale; arrows of the longshore drift; the line of the section.
 *
 * view.set(R) takes a coast, view.look({…}) changes what is shown, view.draw(seconds) draws it. Knows nothing of the page round it. */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  const W = window.OzoneCoastWaves, K = window.OzoneCoastKit; if (!W || !K) return;
  const { clamp } = K;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
  // Heights read between nodes by hand: a float texture need not be filterable.
  const GROUND = `uniform sampler2D uH; uniform float uN,uCell,uEx;
float HB(vec2 p){p=clamp(p,vec2(0.),vec2(uN-1.001));ivec2 c=ivec2(p);vec2 f=p-vec2(c);return mix(mix(texelFetch(uH,c,0).r,texelFetch(uH,c+ivec2(1,0),0).r,f.x),mix(texelFetch(uH,c+ivec2(0,1),0).r,texelFetch(uH,c+ivec2(1,1),0).r,f.x),f.y);}
`;
  const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
  const AIR = `uniform vec3 uSun,uEye; uniform float uFog;
vec3 sky(vec3 d){float u=clamp(d.y,0.,1.);vec3 c=mix(vec3(.74,.82,.88),vec3(.30,.50,.74),pow(u,.55));return c+vec3(1.,.82,.55)*pow(max(dot(d,uSun),0.),24.)*.22;}
vec3 air(vec3 c,vec3 p){float d=distance(p,uEye);return mix(c,vec3(.72,.80,.86),clamp(1.-exp(-d*uFog),0.,.8));}
`;
  const SKYV = HEAD + `in vec2 aP; out vec2 v; void main(){v=aP;gl_Position=vec4(aP,.9999,1.);}`;
  const SKYF = HEAD + AIR + `in vec2 v; uniform vec3 uF,uR,uU; uniform vec2 uLens; out vec4 o; void main(){o=vec4(sky(normalize(uF+uR*v.x*uLens.x+uU*v.y*uLens.y)),1.);}`;
  const LANDV = HEAD + GROUND + `in vec2 aP; uniform mat4 uM; out vec3 vP; out vec2 vG;
void main(){float h=texelFetch(uH,ivec2(aP),0).r;vG=aP;vP=vec3((aP.x-(uN-1.)*.5)*uCell,h*uEx,(aP.y-(uN-1.)*.5)*uCell);gl_Position=uM*vec4(vP,1.);}`;
  const LANDF = HEAD + GROUND + NOISE + AIR + `in vec3 vP; in vec2 vG; uniform sampler2D uC,uG,uT,uJ; uniform float uMode,uLines,uEta,uWet; uniform vec4 uTide,uWrack; out vec4 o;
void main(){
 vec2 uv=(vG+.5)/uN; float h=HB(vG); vec2 g=texture(uG,uv).rg*uEx; vec4 c=texture(uC,uv); vec3 col=c.rgb; vec2 w=vP.xz; float far=length(fwidth(w));
 vec3 n=normalize(vec3(-g.x,1.,-g.y));
 if(uMode<.5){ // as it looks: grain by distance, wet ground, drift lines
  float fine=1.-smoothstep(.4,3.,far),mid=1.-smoothstep(3.,16.,far); float a=vn(w*.9),b=vn(w*.16),d=vn(w*.035);
  n=normalize(n+vec3(a-.5,0.,vn(w*.9+7.)-.5)*.35*fine*(1.-c.a*.8)+vec3(b-.5,0.,vn(w*.16+9.)-.5)*.3*mid*(1.-c.a*.85));
  col*=.86+.2*b*mid+.1*d+.1*a*fine;
  float e=(h-uTide.x)/(uTide.y-uTide.x)*63.,t=h<uTide.x?0.:h>uTide.y?30.:mix(texelFetch(uT,ivec2(int(clamp(e,0.,63.)),0),0).r,texelFetch(uT,ivec2(int(clamp(e+1.,0.,63.)),0),0).r,fract(e));
  ivec2 k=ivec2(vG+.5); float join=texelFetch(uJ,k,0).r; if(join<uTide.y+.05||h<uTide.y&&join<50.)col*=mix(.62,1.,clamp(1.-exp(-t/3.2),0.,1.)*.999+.001*uWet);
  if(c.a>.45&&uMode<.5){float s=max(length(g)/uEx,.02),j=(vn(w*.05)-.5)*.35+(vn(w*.3)-.5)*.16,line=0.; // weed and litter at the heights the water has reached
   for(int q=0;q<3;q++){float at=q==0?uWrack.x:q==1?uWrack.y:uWrack.z,wd=(q==2?1.5:.8)*s+fwidth(h)*.6;line=max(line,(1.-smoothstep(0.,wd*1.2,abs(h-at-j)))*smoothstep(.42,.75,vn(w*.11+float(q)*19.)*.6+vn(w*.9)*.4));}
   col=mix(col,vec3(.17,.13,.09),line*.8*clamp(1.6/(1.+far*.25),.0,1.));}
 }
 float dl=max(dot(n,uSun),0.),up=.5+.5*n.y; vec3 lit;
 if(uMode>1.5){float s2=max(dot(n,normalize(vec3(.75,.5,.25))),0.);lit=col*(.20+.86*dl+.20*s2);} // bare: shape and nothing else
 else if(uMode>.5)lit=col*(.42+.66*dl)+.03;
 else lit=pow(col,vec3(1.5))*(vec3(1.,.95,.86)*dl*1.75+vec3(.50,.60,.74)*up*.62);
 if(uMode<.5)lit=pow(lit,vec3(1./1.55));
 if(uLines>.5){float fw=fwidth(h)*1.1+.001,l=0.;for(int q=0;q<6;q++){float at=q==0?0.:q==1?-2.:q==2?-5.:q==3?-10.:q==4?-20.:-30.;l=max(l,(1.-smoothstep(fw*.5,fw,abs(h-at)))*(q==0?.95:.5));}lit=mix(lit,vec3(.95),l);}
 o=vec4(uMode>.5?lit:air(lit,vP),1.);
}`;
  /* The water. Its mesh has the nodes of the wave field (every second one of the ground). */
  const LEVEL = `uniform sampler2D uJ,uW; uniform float uEta,uRate,uMs,uTime,uOmega;
float level(vec4 j){float e=(uEta-uRate*j.a)*j.b;return j.r<=e?e:j.g;} // j: joined at, pool's level (-99 none), share of the tide, hours late
float crest(float p){return cos(p)+.22*cos(2.*p)-.1;}
`;
  const SEAV = HEAD + GROUND + NOISE + LEVEL + `in vec2 aP; uniform mat4 uM; out vec3 vP; out vec2 vG,vQ; out float vL;
void main(){vQ=aP;vG=aP*uMs;ivec2 c=ivec2(min(vG+.5,vec2(uN-1.)));vec4 j=texelFetch(uJ,c,0);float e=(uEta-uRate*j.a)*j.b,l=level(j);if(l<-90.)l=e;vL=l;
 vec4 w=texelFetch(uW,ivec2(aP),0);float h=texelFetch(uH,c,0).r,d=l-h,y=l;
 if(j.r<=e&&d>.1){float p=w.x-uTime*uOmega;y+=.5*w.y*crest(p)*smoothstep(1.,4.5,d)*(.55+.9*vn((vG-(uN-1.)*.5)*uCell*.007+floor(p/6.2832+.5)*3.1));}
 vP=vec3((vG.x-(uN-1.)*.5)*uCell,y*uEx,(vG.y-(uN-1.)*.5)*uCell);gl_Position=uM*vec4(vP,1.);}`;
  const SEAF = HEAD + GROUND + NOISE + LEVEL + AIR + `in vec3 vP; in vec2 vG,vQ; in float vL; uniform float uM2,uMud,uWind,uPlain; uniform vec2 uWd; out vec4 o;
vec4 WB(vec2 p){p=clamp(p,vec2(0.),vec2(uM2-1.001));ivec2 c=ivec2(p);vec2 f=p-vec2(c);return mix(mix(texelFetch(uW,c,0),texelFetch(uW,c+ivec2(1,0),0),f.x),mix(texelFetch(uW,c+ivec2(0,1),0),texelFetch(uW,c+ivec2(1,1),0),f.x),f.y);}
void main(){
 vec2 q=clamp(vG,vec2(0.),vec2(uN-1.001));ivec2 c=ivec2(q);vec2 f=q-vec2(c);float h=HB(vG),s=0.,l=0.,open=0.;
 for(int i=0;i<4;i++){ivec2 a=ivec2(i&1,i>>1);vec4 j=texelFetch(uJ,c+a,0);float w=(a.x==1?f.x:1.-f.x)*(a.y==1?f.y:1.-f.y)+1e-4,e=(uEta-uRate*j.a)*j.b,y=level(j);if(y<-90.)continue;if(j.r<=e)open+=w;s+=w;l+=w*y;}
 if(s<.0005)discard;l/=s;open/=s;float d=l-h;if(d<=0.)discard;
 vec4 w=WB(vQ);vec2 x=vP.xz;float far=length(fwidth(x)),p=w.x-uTime*uOmega,om=uOmega,kh=om*om*max(d,.3)/9.81,k=om*om/9.81/sqrt(tanh(kh));vec2 dir=vec2(sin(w.w),-cos(w.w));
 float id=floor(p/6.2832+.5),amp=open*w.y*(.55+.9*vn(x*.007+id*3.1));
 vec2 g=dir*(-.5*amp*k*(sin(p)+.44*sin(2.*p)))*-1.*(1.-smoothstep(20.,60.,far));
 // The wind's own small waves, and smaller in shelter.
 float sh=mix(.25,1.,smoothstep(.05,.6,w.y)*open)*uWind;vec2 r=vec2(0.);float a1=1.-smoothstep(1.2,7.,far),a2=1.-smoothstep(5.,26.,far);
 r+=a1*.16*(vec2(vn(x*.55-uWd*uTime*1.3),vn(x*.55+31.-uWd*uTime*1.3))-.5);r+=a2*.13*(vec2(vn(x*.13-uWd*uTime*.5),vn(x*.13+17.-uWd*uTime*.5))-.5);g+=r*sh;
 vec3 n=normalize(vec3(-g.x,1.,-g.y)),v=normalize(uEye-vP);float fr=.02+.98*pow(1.-max(dot(n,v),0.),5.);fr=mix(fr,min(fr,.35),smoothstep(3.,40.,far)*.6);
 float mud=clamp(uMud+.25*smoothstep(1.,.2,d)*smoothstep(8.,60.,w.z),0.,1.);vec3 deep=mix(vec3(.025,.13,.19),vec3(.20,.17,.12),mud),shoal=mix(vec3(.10,.40,.42),vec3(.42,.34,.24),mud);
 float body=1.-exp(-d*mix(.34,1.3,mud));vec3 col=mix(shoal,deep,1.-exp(-d*.16));col*=.55+.6*max(uSun.y,.1);
 vec3 rf=reflect(-v,n);rf.y=abs(rf.y);float glint=pow(max(dot(rf,uSun),0.),180.)*1.6*(1.-smoothstep(8.,40.,far));
 // White water: thrown up where the wave field says energy is being lost, and left trailing behind the crest that lost it.
 float near=1.-smoothstep(1.5,9.,far),lace=vn(x*.22+dir*uTime*.3)*.55+vn(x*.75)*.3+.15*vn(x*2.6),ragged=(vn(x*.05)-.5)*1.1+(vn(x*.21)-.5)*.6,tr=mod(-p-ragged,6.2832),br=smoothstep(3.,42.,w.z*(.35+1.3*vn(x*.023+id*1.7)))*open;float foam=br*(exp(-tr*.95)*1.2*smoothstep(mix(.1,.22,near),mix(.35,.62,near),lace+.42*exp(-tr*1.7))+.42*exp(-tr*.28)*smoothstep(.46,.66,lace));
 float caps=open*smoothstep(1.9,3.6,amp)*exp(-tr*2.5)*smoothstep(.55,.8,lace)*.8;
 float edge=open*smoothstep(.1,.5,w.y+.3)*(1.-smoothstep(.0,.16+.12*sin(p*.5+lace*3.),d))*smoothstep(.3,.6,lace+.2);foam=clamp(max(foam,max(caps,edge*.75)),0.,1.);
 float al=clamp(max(body,fr)+.12,0.,1.)*smoothstep(0.,.07,d);vec3 c2=mix(col,sky(rf),fr)+vec3(1.,.9,.7)*glint;
 if(uPlain>.5){c2=vec3(.20,.42,.58);al=.55;foam*=.4;}
 c2=mix(c2,vec3(.93,.95,.95)*(.62+.45*max(uSun.y,0.)),foam);al=max(al,foam*.95);
 o=vec4(air(c2,vP),al);
}`;
  const THINGV = HEAD + `in vec3 aV,aN; in vec4 aO,aS; in vec3 aK; uniform mat4 uM; uniform float uEx; out vec3 vN,vP,vK;
void main(){vec3 q=aV*aS.xyz;float c=cos(aS.w),s=sin(aS.w);q=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c);vec3 n=normalize(aN/max(aS.xyz,vec3(.01)));vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);vP=vec3(aO.x,aO.y*uEx,aO.z)+q;vK=aK*(.72+.28*clamp(aV.y+.4,0.,1.));gl_Position=uM*vec4(vP,1.);}`;
  const THINGF = HEAD + AIR + `in vec3 vN,vP,vK; out vec4 o; void main(){vec3 n=normalize(vN);float d=max(dot(n,uSun),0.);o=vec4(air(pow(pow(vK,vec3(1.5))*(vec3(1.,.95,.86)*d*1.5+vec3(.5,.6,.74)*(.5+.5*n.y)*.66),vec3(1./1.55)),vP),1.);}`;
  const MARKV = HEAD + `in vec3 aV; in vec4 aK; uniform mat4 uM; uniform float uEx; out vec4 vK; void main(){vK=aK;gl_Position=uM*vec4(aV.x,aV.y*uEx+3.,aV.z,1.);}`, MARKF = HEAD + `in vec4 vK; out vec4 o; void main(){o=vK;}`;

  /* The small meshes things are made of, each about a unit in size: [x, y, z, nx, ny, nz] to a vertex. */
  function mesh(kind) {
    const v = [], tri = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) v.push(...p, n[0] / l, n[1] / l, n[2] / l); };
    const ring = (m, r, f) => Array.from({ length: m }, (_, i) => { const a = i / m * 2 * Math.PI; return f(Math.cos(a) * r, Math.sin(a) * r); });
    if (kind === 'tree') for (const [y0, y1, r] of [[.12, .62, .2], [.36, .84, .15], [.62, 1, .1]]) { const b = ring(6, r, (x, z) => [x, y0, z]); b.forEach((p, i) => tri(p, [0, y1, 0], b[(i + 1) % 6])); }
    if (kind === 'log') { const a = ring(6, 1, (x, y) => [x, y * .9 + .7, -.5]), b = ring(6, .62, (x, y) => [x, y * .9 + .7, .5]); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tri(a[i], b[i], a[j]); tri(a[j], b[i], b[j]); tri(a[i], a[j], [0, .7, -.5]); tri(b[j], b[i], [0, .7, .5]); } }
    if (kind === 'root') { const a = ring(6, 1, (x, y) => [x, y * .9 + .7, -.5]), b = ring(6, .7, (x, y) => [x, y * .9 + .7, .5]); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tri(a[i], b[i], a[j]); tri(a[j], b[i], b[j]); const q = (i * 1.05 + .3), e = [Math.cos(q) * 3.1, Math.sin(q) * 2.6 + .9, -.62 - .08 * (i % 3)]; tri(a[i], a[j], e); tri(a[j], a[i], e); } }
    if (kind === 'rock') { const R = K.rng(5), rows = [[-.3, .7], [.15, 1], [.55, .72]].map(([y, r]) => ring(7, r, (x, z) => [x * (.85 + .3 * R()), y + .16 * (R() - .5), z * (.85 + .3 * R())])); for (let q = 0; q < 2; q++) for (let i = 0; i < 7; i++) { const j = (i + 1) % 7; tri(rows[q][i], rows[q + 1][i], rows[q][j]); tri(rows[q][j], rows[q + 1][i], rows[q + 1][j]); } for (let i = 0; i < 7; i++) tri(rows[2][i], [0, .78, 0], rows[2][(i + 1) % 7]); }
    return new Float32Array(v);
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' }); if (!gl) return null;
    const prog = (vs, fs, names, attrs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } (attrs || ['aP']).forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const U = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i).name; U[u] = gl.getUniformLocation(p, u); } return { p, U }; };
    const sky = prog(SKYV, SKYF), land = prog(LANDV, LANDF), sea = prog(SEAV, SEAF), thing = prog(THINGV, THINGF, 0, ['aV', 'aN', 'aO', 'aS', 'aK']), mark = prog(MARKV, MARKF, 0, ['aV', 'aK']);
    const buf = (d, t) => { const b = gl.createBuffer(); gl.bindBuffer(t || gl.ARRAY_BUFFER, b); gl.bufferData(t || gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; }, ptr = (loc, n, stride, off, each) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); if (each) gl.vertexAttribDivisor(loc, 1); };
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad); buf(new Float32Array([-1, -1, 3, -1, -1, 3])); ptr(0, 2, 0, 0);
    const tex = {}; for (const k of ['H', 'C', 'G', 'T', 'J', 'W']) tex[k] = gl.createTexture();
    const load = (k, w, h, inner, fmt, type, data, filter) => { gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, data); const mip = filter === 'mip'; if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
    const grids = {}; const grid = (m) => { if (grids[m]) return grids[m]; const p = new Float32Array(m * m * 2), ix = new Uint32Array((m - 1) * (m - 1) * 6); for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++) { p[k++] = i; p[k++] = j; } for (let j = 0, k = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; ix[k++] = a; ix[k++] = a + m; ix[k++] = a + 1; ix[k++] = a + 1; ix[k++] = a + m; ix[k++] = a + m + 1; } const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buf(p); ptr(0, 2, 0, 0); buf(ix, gl.ELEMENT_ARRAY_BUFFER); return (grids[m] = { vao, count: ix.length }); };
    const cam = { x: 0, z: 0, yaw: 0, pitch: .62, dist: 5200 };
    const L = { eta: 0, rate: 0, hours: 0, mode: 2, water: false, lines: false, things: true, ex: 1, sun: [-.5, .55, .55], waves: null, mark: null, tide: null, wrack: [-99, -99, -99], mud: 0, wind: 1, plain: false, hs: null };
    let R = null, HS = null, ms = 2, m = 0, cellM = 0, HM = null, seaAt = null, waveKey = '', omega = .7, things = [], marks = null, ground = null;

    /** A coast to draw. */
    function set(r) { R = r; HS = null; const n = R.n; ms = 2; m = (n + 1) >> 1; cellM = R.cell * ms; const J = new Float32Array(n * n * 4); for (let k = 0; k < n * n; k++) { J[k * 4] = Math.min(R.join[k], 1e6); J[k * 4 + 1] = R.pond[k] > R.H[k] ? R.pond[k] : -99; J[k * 4 + 2] = R.att[k]; J[k * 4 + 3] = R.lagT[k]; } load('J', n, n, gl.RGBA32F, gl.RGBA, gl.FLOAT, J); heights(R.H); waveKey = ''; }
    /** Other heights over the same square (a stage of the history): n nodes a side. */
    function heights(H, n) { n = n || R.n; HS = { H, n, cell: R.size / (n - 1) }; load('H', n, n, gl.R32F, gl.RED, gl.FLOAT, H); const G = new Float32Array(n * n * 2), c = HS.cell * 2; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { G[k * 2] = (H[i < n - 1 ? k + 1 : k] - H[i ? k - 1 : k]) / c; G[k * 2 + 1] = (H[j < n - 1 ? k + n : k] - H[j ? k - n : k]) / c; } load('G', n, n, gl.RG16F, gl.RG, gl.FLOAT, G, true); ground = K.sampler({ n, cell: HS.cell, half: R.size / 2 }, H); if (n === R.n) { HM = new Float32Array(m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) HM[j * m + i] = H[Math.min(n - 1, j * ms) * n + Math.min(n - 1, i * ms)]; } }
    /** The colours on the ground: RGBA to a node; `sharp` for named things, which do not blend. */
    const colours = (D, n, sharp) => load('C', n, n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, D, sharp ? 0 : 'mip');
    const wetness = (T) => load('T', 64, 1, gl.R32F, gl.RED, gl.FLOAT, T);
    const look = (o) => Object.assign(L, o);
    /** The waves over the depth there is now: worked out again when the sea has moved 12 cm or the waves have changed. */
    function waves() {
      const w = L.waves; if (!w || !HM) return; const key = `${Math.round(L.eta / .12)}|${w.height}|${w.period}|${w.from}`; if (key === waveKey) return; waveKey = key;
      const M = W.march(HM, m, cellM, L.eta, w), loss = K.blur(M.loss, m, 1, 2), D = new Float32Array(m * m * 4); for (let k = 0; k < m * m; k++) { D[k * 4] = M.phase[k]; D[k * 4 + 1] = M.hs[k]; D[k * 4 + 2] = loss[k]; D[k * 4 + 3] = M.th[k]; } seaAt = M; omega = M.omega; load('W', m, m, gl.RGBA32F, gl.RGBA, gl.FLOAT, D);
    }
    /** Things set about: [{ kind, list: [{ x, y, z, sx, sy, sz, yaw, col: [r, g, b] }] }] */
    function place(list) { // solid: a thing's own triangles, [x, y, z, nx, ny, nz, r, g, b] to a vertex, set down once at (x, 0, z) for (const t of things) { gl.deleteVertexArray(t.vao); t.bufs.forEach((b) => gl.deleteBuffer(b)); } things = list.filter((t) => t.list.length).map((t) => { const own = t.solid, v = own || mesh(t.kind), w = own ? 9 : 6, vao = gl.createVertexArray(), D = new Float32Array(t.list.length * 11); t.list.forEach((e, i) => D.set([e.x, e.y, e.z, 1, e.sx, e.sy, e.sz, e.yaw || 0, ...e.col], i * 11)); gl.bindVertexArray(vao); const a = buf(v); ptr(0, 3, w, 0); ptr(1, 3, w, 3); if (own) ptr(4, 3, 9, 6); const b = buf(D); ptr(2, 4, 11, 0, 1); ptr(3, 4, 11, 4, 1); if (!own) ptr(4, 3, 11, 8, 1); return { vao, count: v.length / w, n: t.list.length, bufs: [a, b] }; }); }
    /** Flat marks over the ground: triangles, [x, y, z, r, g, b, a] to a vertex. */
    function marked(list) { if (marks) { gl.deleteVertexArray(marks.vao); gl.deleteBuffer(marks.b); marks = null; } if (!list || !list.length) return; const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = buf(new Float32Array(list)); ptr(0, 3, 7, 0); ptr(1, 4, 7, 3); marks = { vao, b, count: list.length / 7 }; }

    /** Where the camera is, and its matrix. */
    function eye() {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, asp = w / h, f = 1 / Math.tan(.4), near = Math.max(2, cam.dist * .02), far = cam.dist + R.size * 2.4, ty = Math.max(0, ground(cam.x, cam.z)) * L.ex, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
      const z = [cp * sy, sp, cp * cy], x = [cy, 0, -sy], y = [-sp * sy, cp, -sp * cy], e = [cam.x + z[0] * cam.dist, ty + z[1] * cam.dist, cam.z + z[2] * cam.dist]; const low = (Math.max(ground(e[0], e[2]), L.eta) + 2) * L.ex; if (Math.abs(e[0]) < R.size / 2 && Math.abs(e[2]) < R.size / 2 && e[1] < low) e[1] = low;
      const dot = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]), A = (far + near) / (near - far), B = 2 * far * near / (near - far), V = [x, y, z], t = V.map(dot), M = new Float32Array(16); for (let c = 0; c < 4; c++) { const q = c < 3 ? [x[c], y[c], z[c]] : t; M[c * 4] = q[0] * f / asp; M[c * 4 + 1] = q[1] * f; M[c * 4 + 2] = q[2] * A + (c === 3 ? B : 0); M[c * 4 + 3] = -q[2]; } return { e, x, y, z, M, lens: [asp / f, 1 / f] };
    }
    /** The place on the ground (or on the sea, when it shows) under a point of the canvas: { x, y, z } or null. */
    function pick(px, py) { if (!R || !HS) return null; const E = eye(), u = px / canvas.clientWidth * 2 - 1, v = 1 - py / canvas.clientHeight * 2, d = [0, 1, 2].map((i) => -E.z[i] + E.x[i] * u * E.lens[0] + E.y[i] * v * E.lens[1]), half = R.size / 2; let t = cam.dist * .02, last = t; for (let i = 0; i < 700; i++) { const x = E.e[0] + d[0] * t, y = E.e[1] + d[1] * t, z = E.e[2] + d[2] * t, inside = Math.abs(x) < half && Math.abs(z) < half, g = inside ? Math.max(ground(x, z), L.water ? L.eta : -1e9) * L.ex : -1e9; if (inside && y <= g) { let a = last, b = t; for (let q = 0; q < 12; q++) { const c = (a + b) / 2, X = E.e[0] + d[0] * c, Z = E.e[2] + d[2] * c; if (E.e[1] + d[1] * c <= Math.max(ground(X, Z), L.water ? L.eta : -1e9) * L.ex) b = c; else a = c; } return { x: E.e[0] + d[0] * b, z: E.e[2] + d[2] * b, y: ground(E.e[0] + d[0] * b, E.e[2] + d[2] * b) }; } last = t; t += Math.max(3, inside ? (y - g) * .35 : cam.dist * .012); if (y < -400 * L.ex && d[1] < 0) break; } return null; }

    function draw(seconds) {
      if (!R || !HS) return; const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } if (L.water) waves();
      const E = eye(), s = Math.hypot(...L.sun), sun = L.sun.map((v) => v / s), put = (P) => { const U = P.U; gl.useProgram(P.p); if (U.uM) gl.uniformMatrix4fv(U.uM, false, E.M); if (U.uSun) gl.uniform3fv(U.uSun, sun); if (U.uEye) gl.uniform3fv(U.uEye, E.e); if (U.uFog) gl.uniform1f(U.uFog, .22 / (R.size + cam.dist)); if (U.uEx) gl.uniform1f(U.uEx, L.ex); if (U.uN) gl.uniform1f(U.uN, HS.n); if (U.uCell) gl.uniform1f(U.uCell, HS.cell); return U; }, bind = (U, k, i) => { if (!U['u' + k]) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.uniform1i(U['u' + k], i); };
      gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); let U = put(sky); gl.uniform3fv(U.uF, E.z.map((v) => -v)); gl.uniform3fv(U.uR, E.x); gl.uniform3fv(U.uU, E.y); gl.uniform2fv(U.uLens, E.lens); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT); U = put(land); ['H', 'C', 'G', 'T', 'J'].forEach((k, i) => bind(U, k, i)); gl.uniform1f(U.uMode, L.mode); gl.uniform1f(U.uLines, L.lines ? 1 : 0); if (U.uEta) gl.uniform1f(U.uEta, L.eta); gl.uniform1f(U.uWet, 1); const T = R.T; gl.uniform4f(U.uTide, T.lat, T.hat, 0, 0); gl.uniform4f(U.uWrack, ...L.wrack, 0); const g = grid(HS.n); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
      if (L.things && L.mode === 0) { put(thing); for (const t of things) { gl.bindVertexArray(t.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, t.count, t.n); } }
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (L.water && HS.n === R.n && seaAt) { U = put(sea); ['H', 'J', 'W'].forEach((k, i) => bind(U, k, i)); gl.uniform1f(U.uEta, L.eta); gl.uniform1f(U.uRate, L.rate); gl.uniform1f(U.uMs, ms); gl.uniform1f(U.uM2, m); gl.uniform1f(U.uTime, seconds % 36000); gl.uniform1f(U.uOmega, omega); gl.uniform1f(U.uMud, L.mud); gl.uniform1f(U.uWind, L.wind); gl.uniform1f(U.uPlain, L.plain ? 1 : 0); const a = W.heading(L.waves.from); gl.uniform2f(U.uWd, Math.sin(a), -Math.cos(a)); const q = grid(m); gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, 0); }
      if (marks) { put(mark); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(marks.vao); gl.drawArrays(gl.TRIANGLES, 0, marks.count); }
      gl.bindVertexArray(null);
    }
    const drop = () => { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); };
    return { set, heights, colours, wetness, look, place, marked, draw, pick, drop, cam, state: L, ground: (x, z) => ground(x, z), sea: () => (seaAt ? { hs: seaAt.hs, n: m, cell: cellM } : null) };
  }
  window.OzoneCoastView = { create, mesh };
})();
