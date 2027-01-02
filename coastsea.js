/* OZONE — THE LIVE SEA (coastsea.js): a made coast's tide and waves, for whoever moves about on it in the Island renderer.
 *
 * islandflight.js draws the sea of an island as a still sheet at 0 m. A region with `coast` (coast.js field()) can have this in its place:
 *
 *   OzoneCoastSea.live(g)   the sea itself, no GL: its level now (set), where it stands at a place (still: coasttide.js levelAt(), so a lagoon is late
 *                           and a pool keeps what the ebb left it), and its waves (coastwaves.js march() over the depth there is now, top). What
 *                           is waded, swum and floated in is this, and so is what is drawn.
 *   OzoneCoastSea.create(gl, live)  draws it after the land: one sheet of rings about the eye, close together near by, out to the horizon;
 *                           then what grows in it near the eye: kelp on rock, eelgrass on sand, cordgrass on the low marsh, which the
 *                           water bends, lifts and lays down.
 *
 * The march is done again as the tide moves, a third of a metre at a time, and eased from the last one over some seconds, so that no crest jumps. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./coastkit'), require('./coastwaves'), root); else root.OzoneCoastSea = factory(root.OzoneCoastKit, root.OzoneCoastWaves, root); })(typeof self !== 'undefined' ? self : this, function (K, W, root) {
  'use strict';
  const { clamp, lerp, sm } = K, EASE = 5, STEP = .3, GROUP = 6.2832;
  const crest = (p) => Math.cos(p) + .22 * Math.cos(2 * p) - .1;

  /* ---------------------------------------------------------------------------------------------- the sea, without a picture */
  /** The sea of a region g with a coast. o: { wave: { height, period, from }, eta }. */
  function live(g, o) {
    const C = g.coast, { n, span, cell, H } = g, half = span / 2, m = n > 700 ? (n + 1) >> 1 : n, ms = (n - 1) / (m - 1), c2 = cell * ms, low = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) low[j * m + i] = H[j * ms * n + i * ms];
    const at = (x, z) => clamp(Math.round((z + half) / cell), 0, n - 1) * n + clamp(Math.round((x + half) / cell), 0, n - 1);
    const L = { g, n, m, span, cell, c2, eta: 0, rate: 0, run: 0, high: 0, time: 0, wind: [0, 4], mud: C.mud || 0, wave: { height: C.hs, period: C.period, from: C.from, ...(o && o.wave) }, old: null, now: null, mix: 1, turn: 0, stamp: 0, set, still, top, tick, at, joins };
    let key = '';
    /** The sea at eta (m from the region's 0), rising at rate (m/h). */
    function set(eta, rate) { L.eta = eta; L.rate = rate || 0; }
    /** Where the water stands at a place, waves apart; NaN where there is none. */
    function still(x, z) { const k = at(x, z), e = (L.eta - L.rate * C.lag[k]) * C.att[k]; return e >= C.join[k] ? e : C.pond[k] > H[k] ? C.pond[k] : NaN; }
    function joins(k) { return (L.eta - L.rate * C.lag[k]) * C.att[k] >= C.join[k]; }
    const bil = (F, x, z) => { const u = clamp((x + half) / c2, 0, m - 1.001), v = clamp((z + half) / c2, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m + i; return (F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + m] * (1 - a) + F[k + m + 1] * a) * b; };
    /** The surface at a place, waves and all: { y, hs, th } or null. h: the bed there, if it is known. */
    function top(x, z, h) {
      const l = still(x, z); if (!(l > -90)) return null; const M = L.now; if (!M || !joins(at(x, z))) return { y: l, hs: 0, th: 0 }; if (h === undefined) h = bil(low, x, z);
      const hs = lerp(L.old ? bil(L.old.hs, x, z) : 0, bil(M.hs, x, z), L.old ? L.mix : 1), p = (L.old ? lerp(bil(L.old.phase, x, z), bil(M.phase, x, z), L.mix) : bil(M.phase, x, z)) - L.turn;
      return { y: l + .5 * hs * crest(p) * sm(1, 4.5, l - h), hs, th: bil(M.th, x, z), p };
    }
    /** On by dt seconds: the waves, and the field they are read from when the tide or the sea has changed. */
    function tick(dt) {
      L.time += dt; if (L.now) L.turn += dt * L.now.omega; L.mix = Math.min(1, L.mix + dt / EASE);
      const w = L.wave, k = Math.round(L.eta / STEP) + '|' + w.height.toFixed(1) + '|' + w.period.toFixed(1) + '|' + Math.round(w.from / 5); if (k === key || L.now && L.mix < 1) return false;
      const first = !L.now, M = W.march(low, m, c2, L.eta, { ...w, from: clamp(w.from, 105, 255) }); M.loss = K.blur(M.loss, m, 1, 2); if (!first && key.split('|')[2] !== k.split('|')[2]) L.old = null; else L.old = L.now; if (L.old && L.old.omega !== M.omega) L.old = null;
      L.now = M; L.mix = L.old ? 0 : 1; key = k; L.stamp++; return true;
    }
    return L;
  }

  /* ------------------------------------------------------------------------------------------------------------- what is drawn */
  const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform mat4 uVP;uniform vec3 uEye;uniform float uN,uHalf,uCell,uEta,uRate,uTurn,uMix,uM,uC2,uTime,uRun;
uniform sampler2D uH,uJ,uW,uO;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec2 node(vec2 x){return clamp((x+uHalf)/uCell,vec2(0.),vec2(uN-1.001));}
float bed(vec2 q){ivec2 c=ivec2(q);vec2 f=q-vec2(c);return mix(mix(texelFetch(uH,c,0).r,texelFetch(uH,c+ivec2(1,0),0).r,f.x),mix(texelFetch(uH,c+ivec2(0,1),0).r,texelFetch(uH,c+ivec2(1,1),0).r,f.x),f.y);}
vec4 B4(sampler2D t,vec2 p){ivec2 c=ivec2(p);vec2 f=p-vec2(c);return mix(mix(texelFetch(t,c,0),texelFetch(t,c+ivec2(1,0),0),f.x),mix(texelFetch(t,c+ivec2(0,1),0),texelFetch(t,c+ivec2(1,1),0),f.x),f.y);}
vec4 wave(vec2 x){vec2 p=clamp((x+uHalf)/uC2,vec2(0.),vec2(uM-1.001));vec4 a=B4(uW,p);if(uMix<1.)a=mix(B4(uO,p),a,uMix);
 float past=max(0.,x.y-uHalf);a.x-=past*.0718*cos(a.w);return a;} // on beyond the map, out to sea, the crests go on at the spacing they have there
float crest(float p){return cos(p)+.22*cos(2.*p)-.1;}
// The water at a place, of the four nodes about it: x how high it stands, y how far it is the open sea's, z how much of it there is.
vec3 stand(vec2 q,float run){ivec2 c=ivec2(q);vec2 f=q-vec2(c);float s=0.,l=0.,o=0.;
 for(int i=0;i<4;i++){ivec2 a=ivec2(i&1,i>>1);vec4 j=texelFetch(uJ,c+a,0);float w=(a.x==1?f.x:1.-f.x)*(a.y==1?f.y:1.-f.y)+1e-4,e=(uEta-uRate*j.a)*j.b;bool in_=j.r<=e+run;float y=in_?e:j.g;if(y<-90.)continue;if(in_)o+=w;s+=w;l+=w*y;}
 return s<.0005?vec3(-99.,0.,0.):vec3(l/s,o/s,s);}
`;
  const SEAV = HEAD + `layout(location=0) in vec2 aP;uniform vec4 uRing;out vec3 vP;out vec2 vQ;
void main(){float r=aP.y<.5?0.:uRing.x*pow(uRing.y,aP.y),a=aP.x+mod(aP.y,2.)*uRing.z;vec2 x=uEye.xz+r*vec2(cos(a),sin(a)),q=node(x);vec3 w=stand(q,0.);float h=bed(q)-max(0.,x.y-uHalf)*.008,y=w.x;
 if(w.x<-90.){ivec2 c=ivec2(q+.5);vec4 j=texelFetch(uJ,c,0);y=(uEta-uRate*j.a)*j.b;}
 else if(w.y>.5){vec4 v=wave(x);float d=y-h,p=v.x-uTurn,far=1.-smoothstep(900.,2600.,r);y+=.5*v.y*crest(p)*smoothstep(1.,4.5,d)*(.55+.9*vn(x*.007+floor(p/6.2832+.5)*3.1))*far*w.y;}
 vP=vec3(x.x,y,x.y);vQ=q;gl_Position=uVP*vec4(vP-uEye,1.);}`;
  const SEAF = HEAD + `in vec3 vP;in vec2 vQ;uniform vec3 uSun,uSunC,uAmb,uFog,uZen;uniform float uDay,uFar,uMud,uHaze,uRain,uWind;uniform vec4 uBoat;uniform vec2 uWd;out vec4 o;
vec3 sky(vec3 d){float y=max(0.,d.y);vec3 c=mix(uFog,uZen,sqrt(clamp(y*1.37,0.,1.)));if(y>.03){vec2 q=d.xz/(y+.04)*1.7+uTime*.0015;c=mix(c,vec3(.985,.968,.945)*uAmb,smoothstep(.49,.74,vn(q)*.6+vn(q*3.8)*.4)*smoothstep(.03,.3,y)*.6);}return c;}
void main(){
 vec2 x=vP.xz,q=node(x);{vec2 b=x-uBoat.xy;float f=dot(b,uBoat.zw),r=abs(dot(b,vec2(-uBoat.w,uBoat.z)));if(f>-2.37&&f<2.6&&r<(.78-.16*smoothstep(-.9,-2.4,f))*(1.-pow(clamp((f-.2)/2.55,0.,1.),1.9)))discard;} // none in the boat
 float past=max(0.,x.y-uHalf),h=bed(q)-past*.008,dist=distance(vP,uEye),far=max(length(dFdx(x)),length(dFdy(x)));vec4 w=wave(x);float p=w.x-uTurn;
 // The swash: at its edge the sea runs up the beach and back with each wave.
 float up=uRun*(.5+.5*cos(p+.6*vn(x*.03)*6.28))*smoothstep(1.6,.2,uEta-h);vec3 s=stand(q,up);if(s.z<.0005||s.x<-90.)discard;float d=s.x+up*s.y-h,open=s.y;if(d<=.004)discard;
 float id=floor(p/6.2832+.5),amp=open*w.y*(.55+.9*vn(x*.007+id*3.1)),per=6.2832/max(uTurn>-1.?.01+length(vec2(dFdx(p),dFdy(p)))/max(far,1e-3):1.,.01);float k=6.2832/clamp(per,8.,400.);vec2 dir=vec2(sin(w.w),-cos(w.w));
 vec2 g=dir*(.5*amp*k*(sin(p)+.44*sin(2.*p)))*(1.-smoothstep(6.,40.,far))*smoothstep(.3,2.,d);
 float sh=mix(.22,1.,smoothstep(.05,.6,w.y)*open)*uWind,a0=1.-smoothstep(.1,.7,far),a1=1.-smoothstep(.7,5.,far),a2=1.-smoothstep(4.,26.,far);vec2 r=vec2(0.);
 r+=a0*.17*(vec2(vn(x*2.3-uWd*uTime*2.1),vn(x*2.3+41.-uWd*uTime*2.1))-.5);r+=a1*.19*(vec2(vn(x*.55-uWd*uTime*1.3),vn(x*.55+31.-uWd*uTime*1.3))-.5);r+=a2*.14*(vec2(vn(x*.13-uWd*uTime*.5),vn(x*.13+17.-uWd*uTime*.5))-.5);
 if(uRain>.02&&a0>.01){for(int i=0;i<2;i++){vec2 q_=x*(i==0?2.3:3.7)+float(i)*17.3,c=floor(q_);float t=fract(uTime*1.5+h21(c)*7.);vec2 f=fract(q_)-.5-.55*(vec2(h21(c+3.1+floor(uTime*1.5+h21(c)*7.)),h21(c+9.7+floor(uTime*1.5+h21(c)*7.)))-.5);float l=length(f);r+=(1.-smoothstep(.02,.16,far))*uRain*.5*f/max(l,.05)*exp(-pow((l-t*.24)*26.,2.))*(1.-t);}}
 g+=r*sh;vec3 n=normalize(vec3(-g.x,1.,-g.y)),v=normalize(uEye-vP);float fr=.02+.98*pow(1.-max(dot(n,v),0.),5.);fr=mix(fr,min(fr,.5),smoothstep(3.,40.,far)*.6);
 float mud=clamp(uMud+.25*smoothstep(1.,.2,d)*smoothstep(8.,60.,w.z),0.,1.);vec3 deep=mix(vec3(.03,.16,.22),vec3(.24,.20,.14),mud),shoal=mix(vec3(.14,.44,.43),vec3(.46,.37,.26),mud),col=mix(shoal,deep,1.-exp(-d*.17))*uAmb;
 // Light through the thin of a crest as it steepens.
 col+=vec3(.05,.17,.13)*(1.-mud)*uDay*smoothstep(.3,1.6,amp)*smoothstep(.2,1.,cos(p))*smoothstep(7.,1.5,d)*smoothstep(40.,5.,far);
 float slant=max(v.y,.12),body=1.-exp(-d/mix(1.,slant,.55)*mix(.30,1.3,mud));
 vec3 rf=reflect(-v,n);rf.y=abs(rf.y);float glint=pow(max(dot(rf,uSun),0.),mix(420.,90.,smoothstep(.3,12.,far)))*1.7*(1.-smoothstep(8.,60.,far)*.6);
 float near=1.-smoothstep(1.5,9.,far),lace=vn(x*.22+dir*uTime*.3)*.5+vn(x*.75+dir*uTime*.2)*.28+.14*vn(x*2.6)+.08*vn(x*7.),ragged=(vn(x*.05)-.5)*1.1+(vn(x*.21)-.5)*.6,tr=mod(-p-ragged,6.2832),br=smoothstep(3.,42.,w.z*(.35+1.3*vn(x*.023+id*1.7)))*open;
 float foam=br*(exp(-tr*.95)*1.2*smoothstep(mix(.1,.24,near),mix(.35,.62,near),lace+.42*exp(-tr*1.7))+.42*exp(-tr*.28)*smoothstep(.46,.66,lace));
 float caps=open*smoothstep(1.6,3.4,amp*mix(.7,1.25,clamp(uWind-.6,0.,1.)))*exp(-tr*2.5)*smoothstep(.55,.8,lace)*.8;
 float edge=open*smoothstep(.06,.4,uRun)*(1.-smoothstep(.0,.05+.5*up,d))*smoothstep(.34,.62,lace+.16);foam=clamp(max(foam,max(caps,edge*.85)),0.,1.);
 float al=clamp(max(body,fr)+.06,0.,1.)*smoothstep(0.,.05,d);vec3 c=mix(col,sky(rf),fr)+uSunC*glint*uDay;
 c=mix(c,vec3(.93,.95,.95)*(.25+.78*uAmb),foam);al=max(al,foam*.95);
 float f=1.-exp(-dist*uHaze);f=max(f,smoothstep(.3,1.,dist/uFar));c=mix(c,uFog,clamp(f,0.,1.));al=mix(al,1.,smoothstep(.2,.9,f));o=vec4(c,al);
}`;
  /* Plants: a tuft of blades to each, five lengths to a blade. aB: which blade, how far up it, which side. */
  const PLANTV = HEAD + `layout(location=0) in vec3 aB;layout(location=1) in vec4 aI;layout(location=2) in vec4 aK;uniform vec2 uWd;uniform float uWind;out vec3 vC,vN;out float vUnder,vT,vDist;
void main(){int kind=int(aK.x+.5);float seed=aK.y,t=aB.y,b=aB.x,a=seed*6.283+b*2.1+(kind==0?h21(vec2(seed,b))*2.:0.),tall=aI.w*(.7+.5*h21(vec2(b,seed*7.)));vec2 q=node(aI.xz);vec3 s=stand(q,0.);vec4 w=wave(aI.xz);float l=s.x<-90.?-99.:s.x,p=w.x-uTurn;
 vec2 dir=vec2(sin(w.w),-cos(w.w)),out_=vec2(cos(a),sin(a));if(s.y>.5&&l>aI.y)l+=.5*w.y*crest(p)*smoothstep(1.,4.5,l-aI.y);
 float root_=aI.y,y,wide;vec2 x=aI.xz+out_*(kind==2?.05+.09*b:.1);vec2 flow=dir*(.35*cos(p)*min(1.,w.y*1.4)+.12*sin(uTime*.7+aI.x*.3))+vec2(.25,.1)*sin(seed*40.);
 if(kind<2){ // in the water it stands as high as there is water, and what is over trails along the top with the flow; out of it, it lies down
  float up=t*tall,room=max(l-root_-(kind==0?.22:.05),0.),arch=kind==0?up*(1.-.42*t):up,stood=min(arch,room),over=up-stood,bend=stood*stood/max(tall,.1)*.35;y=root_+.03+stood+(room<=0.?.02*b+.03*sin(t*9.+seed*9.):0.);vec2 lie=normalize(flow*1.6+vec2(.02,.1)+out_*.8);x+=flow*bend+lie*over+(kind==0?lie*t*t*tall*.25:vec2(0.));wide=kind==0?(.035+.13*smoothstep(.12,.5,t))*(1.-.8*smoothstep(.75,1.,t)):.011;if(kind==0)y+=.07*sin(t*11.+seed*20.-p)*t*min(1.,room);
  vC=kind==0?mix(vec3(.08,.055,.018),vec3(.24,.155,.04),t*.7+.3*h21(vec2(seed,b))):mix(vec3(.10,.20,.07),vec3(.24,.42,.14),t);
 }else{float gust=.5+.5*vn(aI.xz*.06-uWd*uTime*.5),lean=t*t*tall*(.14+.16*h21(vec2(b,seed))+.22*gust*clamp(uWind,.2,2.));y=root_+t*tall*(1.-.25*t*lean);x+=mix(out_,uWd,.4+.3*gust)*lean*.9+flow*t*t*.4*step(root_+.2,l);wide=.014*(1.-.85*t*t);vC=mix(vec3(.20,.21,.09),mix(vec3(.37,.47,.17),vec3(.55,.52,.24),aK.z),t);}
 vec3 P=vec3(x.x,y,x.y),to=P-uEye;float dist=length(to);vec2 sidew=kind==0?vec2(-out_.y,out_.x):normalize(vec2(-to.z,to.x)+1e-4);P.xz+=sidew*wide*aB.z*max(1.,dist*(kind==0?.006:.05));vN=normalize(vec3(out_*.5,1.).xzy);vUnder=max(0.,l-y);vT=t;vDist=dist;
 float fade=smoothstep(aK.w,aK.w*.72,dist);if(fade<.05){gl_Position=vec4(0.,0.,2.,1.);return;}P.y=mix(root_,P.y,fade);gl_Position=uVP*vec4(P-uEye,1.);}`;
  const PLANTF = HEAD + `in vec3 vC,vN;in float vUnder,vT,vDist;uniform vec3 uSun,uSunC,uAmb,uFog;uniform float uMud,uHaze,uDay;out vec4 o;
void main(){vec3 c=pow(vC,vec3(.62))*uAmb*(.55+.45*vT)*(.8+.35*max(uSun.y,0.)*uDay);if(vUnder>0.){float k=exp(-vUnder*mix(.62,1.8,uMud));c=mix(mix(vec3(.05,.24,.27),vec3(.27,.22,.15),uMud)*uAmb,c*mix(vec3(.62,.92,.86),vec3(1.),k),k);o=vec4(c,clamp(k*1.05,0.,.9));if(o.a<.04)discard;}else o=vec4(c,1.);o.rgb=mix(o.rgb,uFog,1.-exp(-vDist*uHaze));}`;

  const KINDS = [{ name: 'kelp', reach: 110, step: 3.4, most: 1500 }, { name: 'eelgrass', reach: 46, step: .85, most: 4200 }, { name: 'cordgrass', reach: 62, step: .95, most: 5200 }];
  /** What grows near (x, z), in the order of KINDS: eight numbers to a plant (x, y, z, height; kind, seed, hue, how far it is seen). ground(x, z): the bed. */
  function plants(L, x0, z0, ground) {
    const g = L.g, C = g.coast, out = []; if (!C.kelp) return out; const marsh = C.low;
    KINDS.forEach((q, kind) => { const v = [], s = q.step, r = q.reach, F = kind === 0 ? C.kelp : kind === 1 ? C.eel : marsh; for (let j = Math.floor((z0 - r) / s); j <= (z0 + r) / s && v.length < q.most * 8; j++) for (let i = Math.floor((x0 - r) / s); i <= (x0 + r) / s; i++) { const a = h3(i, j, kind), b = h3(j, i, kind + 7), x = (i + a) * s, z = (j + b) * s; if (Math.hypot(x - x0, z - z0) > r || Math.abs(x) > L.span / 2 - 2 || Math.abs(z) > L.span / 2 - 2) continue; const k = L.at(x, z), c = h3(i, j, kind + 13), d = F[k] / 255; if (c > d * (kind === 2 ? 1 : .85)) continue;
      const y = ground(x, z), tall = kind === 0 ? 1.1 + 1.5 * b : kind === 1 ? .45 + .6 * a : .35 + 1.15 * d * (.6 + .4 * b); v.push(x, y - .03, z, tall, kind, c * 7.13 % 1, a, r); } out.push(new Float32Array(v.slice(0, q.most * 8))); });
    return out;
  }
  const h3 = (a, b, c) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };

  function create(gl, L, ground) {
    const g = L.g, C = g.coast, n = L.n, m = L.m, prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader'); gl.attachShader(p, sh); gl.deleteShader(sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program'); const U = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i).name; U[u] = gl.getUniformLocation(p, u); } return { p, U }; };
    const sea = prog(SEAV, SEAF), plant = prog(PLANTV, PLANTF), UNIT = 10, tex = { H: gl.createTexture(), J: gl.createTexture(), W: gl.createTexture(), O: gl.createTexture() };
    const load = (k, s, inner, fmt, data) => { gl.activeTexture(gl.TEXTURE0 + UNIT); const was = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, inner, s, s, 0, fmt, gl.FLOAT, data); for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D, was); gl.activeTexture(gl.TEXTURE0); };
    load('H', n, gl.R32F, gl.RED, g.H); { const J = new Float32Array(n * n * 4); for (let k = 0; k < n * n; k++) { J[k * 4] = C.join[k]; J[k * 4 + 1] = C.pond[k] > g.H[k] ? C.pond[k] : -99; J[k * 4 + 2] = C.att[k]; J[k * 4 + 3] = C.lag[k]; } load('J', n, gl.RGBA32F, gl.RGBA, J); }
    // The rings: from a metre and a half about the eye to past the horizon, each 1.03 times the last.
    const A = 224, RATIO = 1.032, R0 = 1.1, RINGS = Math.ceil(Math.log(16000 / R0) / Math.log(RATIO)), vao = gl.createVertexArray(); let count = 0;
    { const v = [0, 0], ix = []; for (let r = 1; r <= RINGS; r++) for (let a = 0; a < A; a++) v.push(a / A * 2 * Math.PI, r); const at = (r, a) => (r ? 1 + (r - 1) * A + (a % A) : 0); for (let a = 0; a < A; a++) ix.push(0, at(1, a), at(1, a + 1)); for (let r = 1; r < RINGS; r++) for (let a = 0; a < A; a++) { const o = r & 1 ? 0 : 1; if (o) ix.push(at(r, a), at(r + 1, a), at(r, a + 1), at(r, a + 1), at(r + 1, a), at(r + 1, a + 1)); else ix.push(at(r, a), at(r + 1, a), at(r + 1, a + 1), at(r, a), at(r + 1, a + 1), at(r, a + 1)); }
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); count = ix.length; gl.bindVertexArray(null); }
    const tuft = [6, 5, 5].map((blades) => { const v = []; for (let b = 0; b < blades; b++) for (let i = 0; i < 5; i++) for (const [t, s] of [[i, -1], [i, 1], [i + 1, -1], [i + 1, -1], [i, 1], [i + 1, 1]]) v.push(b, t / 5, s); const B = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); return { B, n: v.length / 3 }; });
    const beds = tuft.map((t) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, t.B); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [l, o] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); return { a, b, n: t.n, count: 0 }; });
    let stamp = -1, grown = null; const api = { stats: { tris: count / 3, plants: [0, 0, 0] }, draw };
    const upload = (k, M) => { const D = new Float32Array(m * m * 4); for (let i = 0; i < m * m; i++) { D[i * 4] = M.phase[i]; D[i * 4 + 1] = M.hs[i]; D[i * 4 + 2] = M.loss[i]; D[i * 4 + 3] = M.th[i]; } load(k, m, gl.RGBA32F, gl.RGBA, D); };
    /** V: { VP (takes places less the eye to the screen), eye, sky (atmosphere.js), far, agl, W (weather) }. */
    function draw(V) {
      if (gl.isContextLost() || !L.now) return false; const e = V.eye, sky = V.sky, day = sky ? sky.day ?? 1 : 1;
      if (stamp !== L.stamp) { const t = tex.O; tex.O = tex.W; tex.W = t; upload('W', L.now); if (L.old && stamp !== L.stamp - 1) upload('O', L.old); stamp = L.stamp; }
      if (ground && V.agl < 160 && (!grown || Math.hypot(e[0] - grown[0], e[2] - grown[1]) > 9)) { grown = [e[0], e[2]]; plants(L, e[0], e[2], ground).forEach((D, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, beds[i].b); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); beds[i].count = api.stats.plants[i] = D.length / 8; }); }
      const was = []; ['H', 'J', 'W', 'O'].forEach((k, i) => { gl.activeTexture(gl.TEXTURE0 + UNIT + i); was.push(gl.getParameter(gl.TEXTURE_BINDING_2D)); gl.bindTexture(gl.TEXTURE_2D, tex[k]); });
      const amb = sky ? sky.amb.map((v, i) => Math.min(1.2, Math.sqrt(Math.max(.001, v * .66 + sky.sunTint[i] * sky.power * .48)))) : [1, 1, 1], wd = W.heading(L.wave.from);
      const use = (P) => { const U = P.U, f = (k, v) => U[k] && gl.uniform1f(U[k], v), v3 = (k, v) => U[k] && gl.uniform3fv(U[k], v); gl.useProgram(P.p); gl.uniformMatrix4fv(U.uVP, false, V.VP); v3('uEye', e); ['H', 'J', 'W', 'O'].forEach((k, i) => U['u' + k] && gl.uniform1i(U['u' + k], UNIT + i)); f('uN', n); f('uHalf', L.span / 2); f('uCell', L.cell); f('uM', m); f('uC2', L.c2); f('uEta', L.eta); f('uRate', L.rate); f('uTurn', L.turn); f('uMix', L.old ? L.mix : 1); f('uTime', L.time % 7200); f('uRun', L.run); v3('uSun', sky && sky.keyDir || [-.5, .8, .33]); v3('uSunC', sky ? sky.sunTint : [1, .95, .85]); v3('uAmb', amb); v3('uFog', sky && sky.fog || [.77, .845, .87]); v3('uZen', sky && sky.zen || [.19, .43, .69]); f('uDay', day * (1 - .8 * (V.W ? Math.min(1, V.W.cover || 0) : 0))); f('uFar', V.far); f('uMud', L.mud); f('uHaze', .000035 + .012 * (V.W && V.W.fog || 0) ** 2); f('uRain', V.W ? V.W.raining || 0 : 0); f('uWind', clamp(.35 + L.wind[1] / 9, .3, 2)); if (U.uWd) gl.uniform2f(U.uWd, Math.sin(wd), -Math.cos(wd)); return U; };
      const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
      let U = use(sea); { const b = V.boat; gl.uniform4f(U.uBoat, b ? b.x : 1e7, b ? b.z : 1e7, b ? Math.sin(b.yaw) : 0, b ? -Math.cos(b.yaw) : 1); } gl.uniform4f(U.uRing, R0, RATIO, Math.PI / A, 0); gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); gl.depthMask(true);
      if (V.agl < 160 && beds.some((b) => b.count)) { use(plant); for (const b of beds) if (b.count) { gl.bindVertexArray(b.a); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.n, b.count); } }
      gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (cull) gl.enable(gl.CULL_FACE); was.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + UNIT + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0); return true;
    }
    return api;
  }
  return { live, create, plants, crest, KINDS, EASE, STEP };
});
